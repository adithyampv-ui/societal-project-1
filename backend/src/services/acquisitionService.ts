import type { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma.ts';
import {
  canUserAccessPlot,
  isPlotEditableByLandowner,
  matchesDistrictScope,
  ROLES,
  sanitizeUser,
  STAFF_ROLES,
  type Role,
} from '../utils/rbac.ts';
import {
  encryptField,
  getLast4,
  hashPassword,
  validatePasswordStrength,
} from '../utils/crypto.ts';
import {
  buildPolygonFromPoint,
  calculateCompensationAward,
  computePlotValuation,
  type AreaUnit,
} from '../utils/plotValuation.ts';
import {
  buildLandRecordPdf,
  resolveSafeUploadPath,
  validateAndSavePlotDocument,
} from '../utils/documentStorage.ts';
import { recordAudit, recordSecurityEvent } from './auditService.ts';
import { realtimeHub } from './realtimeService.ts';

export class DomainError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export interface ServiceAuthContext {
  userId: string;
  role: Role;
  districtScope?: string;
  isDemo?: boolean;
  email?: string;
  name?: string;
  ipAddress?: string;
  userAgent?: string;
}

export function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export async function listUsers(auth?: { isDemo?: boolean }) {
  const where: Prisma.UserWhereInput = auth?.isDemo !== undefined ? { isDemo: auth.isDemo } : {};
  const users = await prisma.user.findMany({ where, orderBy: { createdAt: 'asc' } });
  return users.map(sanitizeUser);
}

export async function createStaffUser(
  payload: {
    name: string;
    email: string;
    mobile?: string;
    role: string;
    district: string;
    districtScope?: string;
    password: string;
  },
  actor: {
    userId: string;
    email: string;
    role: string;
    isDemo?: boolean;
    ipAddress?: string;
    userAgent?: string;
  },
) {
  if (!(STAFF_ROLES as readonly string[]).includes(payload.role)) {
    throw new DomainError(400, 'Invalid officer role');
  }
  const email = payload.email.trim().toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    throw new DomainError(409, 'A user with this email already exists');
  }
  const strength = validatePasswordStrength(payload.password);
  if (!strength.valid) {
    throw new DomainError(400, strength.errors.join('. '));
  }

  const passwordHash = await hashPassword(payload.password);
  const normalizedMobile = payload.mobile
    ? `+91${payload.mobile.replace(/\D/g, '').slice(-10)}`
    : null;
  const scope =
    payload.role === ROLES.SUPER_ADMIN
      ? 'ALL'
      : payload.districtScope?.trim() || payload.district.trim();

  const created = await prisma.user.create({
    data: {
      email,
      name: payload.name.trim(),
      role: payload.role,
      isDemo: Boolean(actor.isDemo),
      isActive: true,
      emailVerified: true,
      phoneVerified: Boolean(normalizedMobile),
      passwordHash,
      phoneEnc: normalizedMobile ? encryptField(normalizedMobile) : null,
      phoneLast4: getLast4(normalizedMobile),
      district: payload.district.trim(),
      districtScope: scope,
    },
  });

  await recordAudit({
    userId: actor.userId,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'STAFF_USER_CREATED',
    resourceType: 'User',
    resourceId: created.id,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    afterValue: {
      email: created.email,
      role: created.role,
      district: created.district,
      districtScope: created.districtScope,
      summary: `Created ${created.role.replace(/_/g, ' ')} account for ${created.name} (${created.email})`,
    },
    severity: 'WARNING',
  });

  await realtimeHub.broadcast({
    type: 'audit.logged',
    isDemo: Boolean(actor.isDemo),
    data: { action: 'STAFF_USER_CREATED', summary: `Created ${created.role} (${created.email})` },
  });

  return sanitizeUser(created);
}

export async function updateUserRole(
  targetUserId: string,
  payload: { role: string; isActive?: boolean; districtScope?: string },
  actor: {
    userId: string;
    email: string;
    role: string;
    isDemo?: boolean;
    ipAddress?: string;
    userAgent?: string;
  },
) {
  const target = await prisma.user.findUnique({ where: { id: targetUserId } });
  if (!target) throw new DomainError(404, 'User not found');
  if (actor.isDemo !== undefined && target.isDemo !== actor.isDemo) {
    throw new DomainError(403, 'Forbidden: cannot modify user outside your tenant');
  }

  const updated = await prisma.user.update({
    where: { id: targetUserId },
    data: {
      role: payload.role,
      ...(payload.isActive !== undefined ? { isActive: payload.isActive } : {}),
      ...(payload.districtScope !== undefined ? { districtScope: payload.districtScope } : {}),
    },
  });

  if (payload.isActive === false) {
    await prisma.session.deleteMany({ where: { userId: targetUserId } });
    realtimeHub.closeByUser(targetUserId);
  }

  await recordAudit({
    userId: actor.userId,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'ROLE_CHANGED',
    resourceType: 'User',
    resourceId: targetUserId,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    beforeValue: { role: target.role, isActive: target.isActive, districtScope: target.districtScope },
    afterValue: {
      role: updated.role,
      isActive: updated.isActive,
      districtScope: updated.districtScope,
      summary: `Updated ${updated.email} role from ${target.role} to ${updated.role}`,
    },
    severity: 'WARNING',
  });

  await realtimeHub.broadcast({
    type: 'audit.logged',
    isDemo: Boolean(actor.isDemo),
    data: { action: 'ROLE_CHANGED', summary: `Changed role for ${updated.email}` },
  });

  return sanitizeUser(updated);
}

export async function listProjects() {
  return prisma.project.findMany({
    include: {
      _count: { select: { plots: true } },
    },
    orderBy: { createdAt: 'asc' },
  });
}

export async function createProject(
  input: {
    code: string;
    name: string;
    corridorType: string;
    district: string;
    state: string;
    totalTargetAreaSqm: number;
    alignmentGeoJson: unknown;
  },
  actor: { userId: string; email: string; role: string; ipAddress?: string },
) {
  const project = await prisma.project.create({
    data: {
      code: input.code,
      name: input.name,
      corridorType: input.corridorType,
      district: input.district,
      state: input.state,
      totalTargetAreaSqm: input.totalTargetAreaSqm,
      alignmentGeoJson: input.alignmentGeoJson as Prisma.InputJsonValue,
    },
  });

  await recordAudit({
    userId: actor.userId,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'PROJECT_CREATED',
    resourceType: 'Project',
    resourceId: project.id,
    ipAddress: actor.ipAddress,
    afterValue: {
      code: project.code,
      name: project.name,
      summary: `Created corridor project ${project.code} (${project.name})`,
    },
  });

  await realtimeHub.broadcast({
    type: 'audit.logged',
    data: { action: 'PROJECT_CREATED', summary: `Created project ${project.code}` },
  });

  return project;
}

function buildPlotScopeWhere(auth: ServiceAuthContext): Prisma.PlotWhereInput {
  const andConditions: Prisma.PlotWhereInput[] = [];
  if (auth.isDemo !== undefined) {
    andConditions.push({ isDemo: auth.isDemo });
  }

  if (auth.role === ROLES.LANDOWNER) {
    andConditions.push({
      OR: [{ ownerId: auth.userId }, { owners: { some: { userId: auth.userId } } }],
    });
  } else {
    // Officers never see landowner private unfinished Drafts
    andConditions.push({ isDraft: false });
    if (auth.role !== ROLES.SUPER_ADMIN && auth.districtScope && auth.districtScope !== 'ALL') {
      andConditions.push({
        OR: [{ district: auth.districtScope }, { project: { district: auth.districtScope } }],
      });
    } else if (auth.role === ROLES.SURVEY_OFFICER) {
      andConditions.push({ assignedSurveyorId: auth.userId });
    }
  }

  return andConditions.length > 0 ? { AND: andConditions } : {};
}

export async function listPlotsForUser(
  auth: ServiceAuthContext,
  filters: { projectId?: string; stage?: string; statusLabel?: string; village?: string; search?: string } = {},
) {
  const andFilters: Prisma.PlotWhereInput[] = [buildPlotScopeWhere(auth)];

  if (filters.projectId) andFilters.push({ projectId: filters.projectId });
  if (filters.stage) andFilters.push({ acquisitionStage: filters.stage });
  if (filters.statusLabel) andFilters.push({ statusLabel: filters.statusLabel });
  if (filters.village) andFilters.push({ village: filters.village });
  if (filters.search) {
    andFilters.push({
      OR: [
        { plotCode: { contains: filters.search } },
        { village: { contains: filters.search } },
        { surveyNumber: { contains: filters.search } },
      ],
    });
  }

  const plots = await prisma.plot.findMany({
    where: { AND: andFilters },
    include: {
      project: { select: { id: true, code: true, name: true, district: true } },
      owners: {
        include: {
          user: { select: { id: true, name: true, email: true, phoneLast4: true, aadhaarLast4: true } },
        },
      },
      plotDocuments: {
        select: {
          id: true,
          docType: true,
          fileName: true,
          mimeType: true,
          sizeBytes: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
      },
      surveys: { orderBy: { createdAt: 'desc' }, take: 1 },
      externalRecords: { orderBy: { fetchedAt: 'desc' } },
      landRevenueRecords: { orderBy: { financialYear: 'desc' }, take: 1 },
      stageHistory: { orderBy: { createdAt: 'desc' }, take: 5 },
      compensations: { orderBy: { createdAt: 'desc' }, take: 3 },
    },
    orderBy: [{ createdAt: 'desc' }, { plotCode: 'asc' }],
  });

  return plots.map((p) => ({
    ...p,
    owners: p.owners.map((o) => ({
      id: o.id,
      userId: o.userId,
      ownershipSharePct: o.ownershipSharePct,
      isPrimary: o.isPrimary,
      khataReference: o.khataReference,
      ownerName: o.user.name,
      ownerEmail: o.user.email,
      aadhaarMasked: o.user.aadhaarLast4 ? `XXXX-XXXX-${o.user.aadhaarLast4}` : null,
    })),
  }));
}

export async function checkDuplicateSurveyNumber(
  auth: { isDemo?: boolean },
  params: { village: string; surveyNumber: string; subDivision?: string; excludePlotId?: string },
) {
  const matches = await prisma.plot.findMany({
    where: {
      ...(auth.isDemo !== undefined ? { isDemo: auth.isDemo } : {}),
      village: params.village.trim(),
      surveyNumber: params.surveyNumber.trim(),
      ...(params.subDivision ? { subDivision: params.subDivision.trim() } : {}),
      ...(params.excludePlotId ? { id: { not: params.excludePlotId } } : {}),
    },
    select: { id: true, plotCode: true, surveyNumber: true, subDivision: true, village: true, statusLabel: true },
    take: 5,
  });

  return {
    duplicate: matches.length > 0,
    matches,
  };
}

export interface CreateLandownerPlotInput {
  mode?: 'DRAFT' | 'SUBMIT';
  district: string;
  taluk: string;
  village: string;
  projectId?: string;
  surveyNumber: string;
  subDivision?: string;
  areaValue?: number;
  areaUnit?: AreaUnit;
  areaAcres?: number;
  landType: 'AGRICULTURAL' | 'RESIDENTIAL' | 'COMMERCIAL' | 'FOREST' | 'BARREN';
  soilType?: string;
  irrigationSource?: string;
  currentCrop?: string;
  ownershipSharePct: number;
  estimatedMarketValueInr?: number;
  annualCropRevenueInr: number;
  hasLoan?: boolean;
  loanBank?: string;
  loanAmountInr?: number;
  encumbranceNotes?: string;
  latitude: number;
  longitude: number;
  geometryGeoJson?: unknown;
  khataReference?: string;
  documents?: Array<{
    name: string;
    mimeType: string;
    sizeBytes: number;
    docType?: 'RTC_PAHANI' | 'SALE_DEED' | 'TAX_RECEIPT';
    category?: string;
    uploadedAt?: string;
    contentBase64?: string;
  }>;
}

export async function createLandownerPlot(
  input: CreateLandownerPlotInput,
  actor: { userId: string; email: string; role: Role; isDemo?: boolean; ipAddress?: string; userAgent?: string },
) {
  const projects = await prisma.project.findMany({ orderBy: { createdAt: 'asc' } });
  if (projects.length === 0) {
    throw new DomainError(400, 'No acquisition corridor project is available');
  }

  let project = input.projectId ? projects.find((p) => p.id === input.projectId) : undefined;
  if (input.projectId && !project) {
    throw new DomainError(404, 'Selected acquisition project not found');
  }
  if (!project) {
    const normalizedDistrict = input.district.trim().toLowerCase();
    project =
      projects.find((p) => p.district.toLowerCase() === normalizedDistrict) ??
      projects.find((p) => p.status === 'ACTIVE') ??
      projects[0];
  }

  const isDraft = input.mode === 'DRAFT';
  const tenantIsDemo = Boolean(actor.isDemo);

  const surveyor =
    (await prisma.user.findFirst({
      where: {
        role: ROLES.SURVEY_OFFICER,
        isActive: true,
        isDemo: tenantIsDemo,
        OR: [{ district: input.district.trim() }, { districtScope: input.district.trim() }, { districtScope: 'ALL' }],
      },
      orderBy: { createdAt: 'asc' },
    })) ??
    (await prisma.user.findFirst({
      where: { role: ROLES.SURVEY_OFFICER, isActive: true, isDemo: tenantIsDemo },
      orderBy: { createdAt: 'asc' },
    })) ??
    null;

  const existingPlotCodes = await prisma.plot.findMany({ select: { plotCode: true } });
  let maxNum = 100;
  for (const row of existingPlotCodes) {
    const match = /^PLT-(\d+)$/i.exec(row.plotCode);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  const plotCode = `PLT-${maxNum + 1}`;

  const valuation = computePlotValuation({
    areaAcres: input.areaAcres,
    areaValue: input.areaValue,
    areaUnit: input.areaUnit ?? 'ACRES',
    landType: input.landType,
    ownershipSharePct: input.ownershipSharePct,
    annualCropRevenueInr: input.annualCropRevenueInr,
    estimatedMarketValueInr: input.estimatedMarketValueInr,
  });

  const geometryGeoJson =
    input.geometryGeoJson && typeof input.geometryGeoJson === 'object'
      ? input.geometryGeoJson
      : buildPolygonFromPoint(input.latitude, input.longitude, valuation.areaSqm);

  // Validate and store uploaded files before DB commit
  const preparedDocs: Array<{
    docType: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    storagePath: string;
    category: string;
    uploadedAt: string;
  }> = [];

  for (const doc of input.documents ?? []) {
    try {
      const saved = validateAndSavePlotDocument({
        name: doc.name,
        mimeType: doc.mimeType,
        sizeBytes: doc.sizeBytes,
        contentBase64: doc.contentBase64,
      });
      preparedDocs.push({
        docType: doc.docType || 'RTC_PAHANI',
        fileName: saved.safeFileName,
        mimeType: doc.mimeType,
        sizeBytes: saved.sizeBytes,
        storagePath: saved.storagePath,
        category: doc.category || doc.docType || 'RTC_PAHANI',
        uploadedAt: doc.uploadedAt || new Date().toISOString(),
      });
    } catch (err) {
      throw new DomainError(400, err instanceof Error ? err.message : 'Invalid document upload');
    }
  }

  const documentsMeta = preparedDocs.map((d) => ({
    name: d.fileName,
    mimeType: d.mimeType,
    sizeBytes: d.sizeBytes,
    docType: d.docType,
    category: d.category,
    uploadedAt: d.uploadedAt,
  }));

  const khataNo = input.khataReference?.trim() || `KH-${maxNum + 1}`;
  const revenueAssessment = Math.max(450, Math.round(valuation.areaAcres * 1250));
  const cessAmount = Math.round(revenueAssessment * 0.14);

  const created = await prisma.$transaction(async (tx) => {
    const plot = await tx.plot.create({
      data: {
        plotCode,
        projectId: project.id,
        ownerId: actor.userId,
        district: input.district.trim(),
        village: input.village.trim(),
        taluk: input.taluk.trim(),
        surveyNumber: input.surveyNumber.trim(),
        subDivision: input.subDivision?.trim() ?? '',
        areaSqm: valuation.areaSqm,
        areaAcres: valuation.areaAcres,
        areaGuntas: valuation.areaGuntas,
        areaInputUnit: input.areaUnit ?? 'ACRES',
        landType: input.landType,
        soilType: input.soilType?.trim() ?? '',
        irrigationSource: input.irrigationSource?.trim() ?? '',
        currentCrop: input.currentCrop?.trim() ?? '',
        hasLoan: Boolean(input.hasLoan),
        loanBank: input.hasLoan ? (input.loanBank?.trim() ?? '') : '',
        loanAmountInr: input.hasLoan ? Number(input.loanAmountInr || 0) : 0,
        encumbranceNotes: input.encumbranceNotes?.trim() ?? '',
        isDraft,
        isDemo: tenantIsDemo,
        acquisitionStage: 'IDENTIFIED',
        statusLabel: isDraft ? 'Draft' : 'Submitted',
        annualCropRevenueInr: input.annualCropRevenueInr,
        documentsJson: documentsMeta as Prisma.InputJsonValue,
        marketValueInr: valuation.marketValueInr,
        compensationAmountInr: valuation.compensationAmountInr,
        compensationStatus: 'PENDING',
        latitude: input.latitude,
        longitude: input.longitude,
        geometryGeoJson: geometryGeoJson as Prisma.InputJsonValue,
        assignedSurveyorId: isDraft ? null : (surveyor?.id ?? null),
      },
    });

    await tx.plotOwner.create({
      data: {
        plotId: plot.id,
        userId: actor.userId,
        ownershipSharePct: input.ownershipSharePct,
        isPrimary: true,
        khataReference: khataNo,
      },
    });

    if (preparedDocs.length > 0) {
      await tx.plotDocument.createMany({
        data: preparedDocs.map((d) => ({
          plotId: plot.id,
          ownerId: actor.userId,
          docType: d.docType,
          fileName: d.fileName,
          mimeType: d.mimeType,
          sizeBytes: d.sizeBytes,
          storagePath: d.storagePath,
          isDemo: tenantIsDemo,
        })),
      });
    }

    await tx.workflowStageHistory.create({
      data: {
        plotId: plot.id,
        fromStage: null,
        toStage: 'IDENTIFIED',
        changedById: actor.userId,
        remarks: isDraft
          ? `Parcel saved as Draft by landowner (${input.village}, ${input.district})`
          : `Land plot submitted by landowner (${input.village}, ${input.taluk}, ${input.district})`,
      },
    });

    if (!isDraft && surveyor) {
      await tx.cadastralSurvey.create({
        data: {
          plotId: plot.id,
          surveyorId: surveyor.id,
          status: 'ASSIGNED',
          isDemo: tenantIsDemo,
        },
      });
    }

    await tx.compensationPayment.create({
      data: {
        plotId: plot.id,
        beneficiaryUserId: actor.userId,
        ownerId: actor.userId,
        amountInr: valuation.ownerCompensationInr,
        paymentMode: 'PFMS_DBT',
        status: 'PENDING',
        statusLabel: 'Pending',
        financialYear: '2026-27',
        remarks: 'Estimated RFCTLARR entitlement awaiting survey verification',
        isDemo: tenantIsDemo,
      },
    });

    await tx.landRevenueRecord.create({
      data: {
        plotId: plot.id,
        ownerId: actor.userId,
        khataNo,
        khasraNo: `KS-${input.surveyNumber.trim()}`,
        surveyNo: input.surveyNumber.trim(),
        rorRef: `ROR-${plotCode}`,
        landUse: input.landType,
        revenueAssessment,
        cessAmount,
        arrears: 0,
        financialYear: '2026-27',
        source: 'STATE_LAND_RECORDS',
        isSimulated: true,
        isDemo: tenantIsDemo,
      },
    });

    return plot;
  });

  await recordAudit({
    userId: actor.userId,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: isDraft ? 'PLOT_DRAFT_SAVED' : 'PLOT_CREATED',
    resourceType: 'Plot',
    resourceId: created.id,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    afterValue: {
      plotCode: created.plotCode,
      district: created.district,
      taluk: created.taluk,
      village: created.village,
      surveyNumber: created.surveyNumber,
      isDraft,
      areaAcres: created.areaAcres,
      marketValueInr: created.marketValueInr,
      compensationAmountInr: created.compensationAmountInr,
      documentCount: preparedDocs.length,
    },
  });

  if (!isDraft) {
    await realtimeHub.broadcast({
      type: 'plot.created',
      plotId: created.id,
      projectId: created.projectId,
      isDemo: tenantIsDemo,
      data: {
        plotId: created.id,
        plotCode: created.plotCode,
        district: created.district,
        taluk: created.taluk,
        village: created.village,
        surveyNumber: created.surveyNumber,
        areaSqm: created.areaSqm,
        areaAcres: created.areaAcres,
        statusLabel: created.statusLabel,
      },
    });
  }

  return getPlotByIdForUser(created.id, {
    userId: actor.userId,
    email: actor.email,
    role: actor.role,
    isDemo: actor.isDemo,
    ipAddress: actor.ipAddress,
  });
}

export async function updateLandownerPlot(
  plotId: string,
  input: CreateLandownerPlotInput,
  actor: {
    userId: string;
    email: string;
    role: Role;
    isDemo?: boolean;
    ipAddress?: string;
    userAgent?: string;
  },
) {
  const existing = await prisma.plot.findUnique({
    where: { id: plotId },
    include: {
      owners: { select: { id: true, userId: true } },
      surveys: { orderBy: { createdAt: 'desc' }, take: 1 },
      compensations: true,
    },
  });
  if (!existing) throw new DomainError(404, 'Plot not found');

  if (
    (actor.isDemo !== undefined && existing.isDemo !== actor.isDemo) ||
    (actor.role === ROLES.LANDOWNER &&
      existing.ownerId !== actor.userId &&
      !existing.owners.some((o) => o.userId === actor.userId))
  ) {
    await recordSecurityEvent({
      eventType: 'IDOR_ATTEMPT',
      severity: 'HIGH',
      userId: actor.userId,
      ipAddress: actor.ipAddress,
      details: { action: 'UPDATE_PLOT', plotId },
    });
    throw new DomainError(403, 'Forbidden: you do not own this plot');
  }

  if (actor.role === ROLES.LANDOWNER && !isPlotEditableByLandowner(existing)) {
    throw new DomainError(
      403,
      `Plot ${existing.plotCode} is locked (${existing.statusLabel}) and can no longer be edited. Please raise a grievance for corrections.`,
    );
  }

  const nextIsDraft = input.mode === 'DRAFT';
  const wasDraft = existing.isDraft;

  const valuation = computePlotValuation({
    areaAcres: input.areaAcres,
    areaValue: input.areaValue,
    areaUnit: input.areaUnit ?? 'ACRES',
    landType: input.landType,
    ownershipSharePct: input.ownershipSharePct,
    annualCropRevenueInr: input.annualCropRevenueInr,
    estimatedMarketValueInr: input.estimatedMarketValueInr,
  });

  const geometryGeoJson =
    input.geometryGeoJson && typeof input.geometryGeoJson === 'object'
      ? input.geometryGeoJson
      : buildPolygonFromPoint(input.latitude, input.longitude, valuation.areaSqm);

  const preparedDocs: Array<{
    docType: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    storagePath: string;
    category: string;
    uploadedAt: string;
  }> = [];

  for (const doc of input.documents ?? []) {
    if (!doc.contentBase64) continue;
    try {
      const saved = validateAndSavePlotDocument({
        name: doc.name,
        mimeType: doc.mimeType,
        sizeBytes: doc.sizeBytes,
        contentBase64: doc.contentBase64,
      });
      preparedDocs.push({
        docType: doc.docType || 'RTC_PAHANI',
        fileName: saved.safeFileName,
        mimeType: doc.mimeType,
        sizeBytes: saved.sizeBytes,
        storagePath: saved.storagePath,
        category: doc.category || doc.docType || 'RTC_PAHANI',
        uploadedAt: doc.uploadedAt || new Date().toISOString(),
      });
    } catch (err) {
      throw new DomainError(400, err instanceof Error ? err.message : 'Invalid document upload');
    }
  }

  const surveyor =
    !nextIsDraft && !existing.assignedSurveyorId
      ? (await prisma.user.findFirst({
          where: { role: ROLES.SURVEY_OFFICER, isActive: true, isDemo: existing.isDemo },
          orderBy: { createdAt: 'asc' },
        })) ?? null
      : null;

  await prisma.$transaction(async (tx) => {
    await tx.plot.update({
      where: { id: plotId },
      data: {
        district: input.district.trim(),
        taluk: input.taluk.trim(),
        village: input.village.trim(),
        surveyNumber: input.surveyNumber.trim(),
        subDivision: input.subDivision?.trim() ?? '',
        areaSqm: valuation.areaSqm,
        areaAcres: valuation.areaAcres,
        areaGuntas: valuation.areaGuntas,
        areaInputUnit: input.areaUnit ?? 'ACRES',
        landType: input.landType,
        soilType: input.soilType?.trim() ?? '',
        irrigationSource: input.irrigationSource?.trim() ?? '',
        currentCrop: input.currentCrop?.trim() ?? '',
        hasLoan: Boolean(input.hasLoan),
        loanBank: input.hasLoan ? (input.loanBank?.trim() ?? '') : '',
        loanAmountInr: input.hasLoan ? Number(input.loanAmountInr || 0) : 0,
        encumbranceNotes: input.encumbranceNotes?.trim() ?? '',
        isDraft: nextIsDraft,
        statusLabel: nextIsDraft ? 'Draft' : 'Submitted',
        annualCropRevenueInr: input.annualCropRevenueInr,
        marketValueInr: valuation.marketValueInr,
        compensationAmountInr: valuation.compensationAmountInr,
        latitude: input.latitude,
        longitude: input.longitude,
        geometryGeoJson: geometryGeoJson as Prisma.InputJsonValue,
        ...(surveyor ? { assignedSurveyorId: surveyor.id } : {}),
      },
    });

    await tx.plotOwner.updateMany({
      where: { plotId, userId: actor.userId },
      data: { ownershipSharePct: input.ownershipSharePct },
    });

    if (existing.compensations.length > 0) {
      await tx.compensationPayment.updateMany({
        where: { plotId, beneficiaryUserId: actor.userId, status: 'PENDING' },
        data: { amountInr: valuation.ownerCompensationInr },
      });
    }

    if (preparedDocs.length > 0) {
      await tx.plotDocument.createMany({
        data: preparedDocs.map((d) => ({
          plotId,
          ownerId: actor.userId,
          docType: d.docType,
          fileName: d.fileName,
          mimeType: d.mimeType,
          sizeBytes: d.sizeBytes,
          storagePath: d.storagePath,
          isDemo: existing.isDemo,
        })),
      });
    }

    if (wasDraft && !nextIsDraft && surveyor && existing.surveys.length === 0) {
      await tx.cadastralSurvey.create({
        data: {
          plotId,
          surveyorId: surveyor.id,
          status: 'ASSIGNED',
          isDemo: existing.isDemo,
        },
      });
      await tx.workflowStageHistory.create({
        data: {
          plotId,
          fromStage: 'IDENTIFIED',
          toStage: 'IDENTIFIED',
          changedById: actor.userId,
          remarks: 'Draft submitted by landowner for cadastral survey',
        },
      });
    }
  });

  await recordAudit({
    userId: actor.userId,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: wasDraft && !nextIsDraft ? 'PLOT_SUBMITTED_FROM_DRAFT' : 'PLOT_UPDATED',
    resourceType: 'Plot',
    resourceId: plotId,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
  });

  if (wasDraft && !nextIsDraft) {
    await realtimeHub.broadcast({
      type: 'plot.created',
      plotId,
      projectId: existing.projectId,
      isDemo: existing.isDemo,
      data: { plotId, plotCode: existing.plotCode, statusLabel: 'Submitted' },
    });
  }

  return getPlotByIdForUser(plotId, {
    userId: actor.userId,
    email: actor.email,
    role: actor.role,
    isDemo: actor.isDemo,
    ipAddress: actor.ipAddress,
  });
}

export async function deleteLandownerPlot(
  plotId: string,
  actor: { userId: string; email: string; role: Role; isDemo?: boolean; ipAddress?: string; userAgent?: string },
) {
  const existing = await prisma.plot.findUnique({
    where: { id: plotId },
    include: { owners: { select: { userId: true } } },
  });
  if (!existing) throw new DomainError(404, 'Plot not found');

  if (
    (actor.isDemo !== undefined && existing.isDemo !== actor.isDemo) ||
    (actor.role === ROLES.LANDOWNER &&
      existing.ownerId !== actor.userId &&
      !existing.owners.some((o) => o.userId === actor.userId))
  ) {
    await recordSecurityEvent({
      eventType: 'IDOR_ATTEMPT',
      severity: 'HIGH',
      userId: actor.userId,
      ipAddress: actor.ipAddress,
      details: { action: 'DELETE_PLOT', plotId },
    });
    throw new DomainError(403, 'Forbidden: you do not own this plot');
  }

  if (actor.role === ROLES.LANDOWNER && !isPlotEditableByLandowner(existing)) {
    throw new DomainError(
      403,
      `Plot ${existing.plotCode} cannot be deleted after entering ${existing.statusLabel} stage.`,
    );
  }

  await prisma.plot.delete({ where: { id: plotId } });

  await recordAudit({
    userId: actor.userId,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'PLOT_DELETED',
    resourceType: 'Plot',
    resourceId: plotId,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    beforeValue: { plotCode: existing.plotCode, statusLabel: existing.statusLabel },
    severity: 'WARNING',
  });
}

export async function getPlotDocumentForUser(
  docId: string,
  auth: ServiceAuthContext,
) {
  const doc = await prisma.plotDocument.findUnique({
    where: { id: docId },
    include: {
      plot: {
        include: {
          project: { select: { district: true } },
          owners: { select: { userId: true } },
        },
      },
    },
  });
  if (!doc) throw new DomainError(404, 'Document not found');

  if (
    !canUserAccessPlot({
      userId: auth.userId,
      role: auth.role,
      districtScope: auth.districtScope,
      isDemo: auth.isDemo,
      plot: doc.plot,
    })
  ) {
    await recordSecurityEvent({
      eventType: 'IDOR_ATTEMPT',
      severity: 'HIGH',
      userId: auth.userId,
      ipAddress: auth.ipAddress,
      details: { resource: 'PlotDocument', docId, plotId: doc.plotId },
    });
    throw new DomainError(403, 'Forbidden: you do not have access to this document');
  }

  const fullPath = resolveSafeUploadPath(doc.storagePath);
  return { doc, fullPath };
}

export async function getPlotByIdForUser(
  plotId: string,
  auth: {
    userId: string;
    email: string;
    role: Role;
    districtScope?: string;
    isDemo?: boolean;
    ipAddress?: string;
  },
) {
  const plot = await prisma.plot.findUnique({
    where: { id: plotId },
    include: {
      project: true,
      owners: {
        include: {
          user: { select: { id: true, name: true, email: true, aadhaarLast4: true } },
        },
      },
      plotDocuments: {
        select: {
          id: true,
          docType: true,
          fileName: true,
          mimeType: true,
          sizeBytes: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
      },
      stageHistory: {
        include: { changedBy: { select: { id: true, name: true, role: true } } },
        orderBy: { createdAt: 'desc' },
      },
      surveys: {
        include: { surveyor: { select: { id: true, name: true } } },
        orderBy: { createdAt: 'desc' },
      },
      compensations: {
        include: { beneficiary: { select: { id: true, name: true, bankAccountLast4: true } } },
      },
      landRevenueRecords: { orderBy: { financialYear: 'desc' } },
      externalRecords: { orderBy: { fetchedAt: 'desc' } },
      grievances: { orderBy: { createdAt: 'desc' } },
    },
  });

  if (!plot) throw new DomainError(404, 'Plot not found');

  if (
    !canUserAccessPlot({
      userId: auth.userId,
      role: auth.role,
      districtScope: auth.districtScope,
      isDemo: auth.isDemo,
      plot,
    })
  ) {
    await recordSecurityEvent({
      eventType: 'IDOR_ATTEMPT',
      severity: 'HIGH',
      userId: auth.userId,
      ipAddress: auth.ipAddress,
      details: { resource: 'Plot', plotId, role: auth.role },
    });
    throw new DomainError(403, 'Forbidden: you do not have access to this plot');
  }

  return plot;
}

export async function updatePlotStage(
  plotId: string,
  input: { toStage: string; remarks?: string; gazetteRef?: string },
  actor: {
    userId: string;
    email: string;
    role: Role;
    districtScope?: string;
    isDemo?: boolean;
    ipAddress?: string;
    userAgent?: string;
  },
) {
  const existing = await prisma.plot.findUnique({
    where: { id: plotId },
    include: { project: { select: { district: true } } },
  });
  if (!existing) throw new DomainError(404, 'Plot not found');

  if (
    (actor.isDemo !== undefined && existing.isDemo !== actor.isDemo) ||
    !matchesDistrictScope(actor.role, actor.districtScope, existing.district, existing.project?.district)
  ) {
    throw new DomainError(403, 'Forbidden: plot is outside your authorized jurisdiction');
  }

  const stageToStatusLabel: Record<string, string> = {
    IDENTIFIED: 'Submitted',
    SECTION_4_NOTICE: 'Notified',
    SECTION_11_PRELIM: 'Notified',
    SURVEY_COMPLETED: 'Surveyed',
    AWARD_DECLARED: 'Approved',
    COMPENSATION_PAID: 'Compensation Paid',
    POSSESSION_TAKEN: 'Compensation Paid',
  };

  const updated = await prisma.$transaction(async (tx) => {
    const plot = await tx.plot.update({
      where: { id: plotId },
      data: {
        isDraft: false,
        acquisitionStage: input.toStage,
        statusLabel: stageToStatusLabel[input.toStage] ?? existing.statusLabel,
      },
    });
    await tx.workflowStageHistory.create({
      data: {
        plotId,
        fromStage: existing.acquisitionStage,
        toStage: input.toStage,
        changedById: actor.userId,
        remarks: input.remarks ?? null,
        gazetteRef: input.gazetteRef ?? null,
      },
    });
    return plot;
  });

  await recordAudit({
    userId: actor.userId,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'PLOT_STAGE_CHANGED',
    resourceType: 'Plot',
    resourceId: plotId,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    beforeValue: { plotCode: existing.plotCode, stage: existing.acquisitionStage, statusLabel: existing.statusLabel },
    afterValue: {
      plotCode: existing.plotCode,
      stage: input.toStage,
      statusLabel: updated.statusLabel,
      gazetteRef: input.gazetteRef,
      remarks: input.remarks,
      summary: `Moved ${existing.plotCode} to ${input.toStage.replace(/_/g, ' ')}${input.gazetteRef ? ` (${input.gazetteRef})` : ''}`,
    },
  });

  await realtimeHub.broadcast({
    type: 'plot.stage_changed',
    plotId,
    projectId: existing.projectId,
    isDemo: existing.isDemo,
    data: {
      plotId,
      plotCode: existing.plotCode,
      fromStage: existing.acquisitionStage,
      toStage: input.toStage,
      statusLabel: updated.statusLabel,
    },
  });

  return updated;
}

export async function linkPlotToProject(
  plotId: string,
  input: { projectId: string; remarks?: string },
  actor: {
    userId: string;
    email: string;
    role: Role;
    districtScope?: string;
    isDemo?: boolean;
    ipAddress?: string;
    userAgent?: string;
  },
) {
  const existing = await prisma.plot.findUnique({
    where: { id: plotId },
    include: { project: { select: { id: true, code: true, name: true, district: true } } },
  });
  if (!existing) throw new DomainError(404, 'Plot not found');

  if (
    (actor.isDemo !== undefined && existing.isDemo !== actor.isDemo) ||
    !matchesDistrictScope(actor.role, actor.districtScope, existing.district, existing.project?.district)
  ) {
    throw new DomainError(403, 'Forbidden: plot is outside your authorized jurisdiction');
  }

  const targetProject = await prisma.project.findUnique({ where: { id: input.projectId } });
  if (!targetProject) throw new DomainError(404, 'Target project corridor not found');

  const updated = await prisma.$transaction(async (tx) => {
    const plot = await tx.plot.update({
      where: { id: plotId },
      data: { projectId: targetProject.id },
      include: { project: { select: { id: true, code: true, name: true, district: true } } },
    });
    await tx.workflowStageHistory.create({
      data: {
        plotId,
        fromStage: existing.acquisitionStage,
        toStage: existing.acquisitionStage,
        changedById: actor.userId,
        remarks:
          input.remarks?.trim() ||
          `Linked parcel ${existing.plotCode} from ${existing.project?.code ?? 'Unassigned'} to ${targetProject.code}`,
      },
    });
    return plot;
  });

  await recordAudit({
    userId: actor.userId,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'PLOT_PROJECT_LINKED',
    resourceType: 'Plot',
    resourceId: plotId,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    beforeValue: {
      plotCode: existing.plotCode,
      projectId: existing.projectId,
      projectCode: existing.project?.code,
    },
    afterValue: {
      plotCode: existing.plotCode,
      projectId: targetProject.id,
      projectCode: targetProject.code,
      projectName: targetProject.name,
      remarks: input.remarks,
      summary: `Linked ${existing.plotCode} to corridor ${targetProject.code} (${targetProject.name})`,
    },
  });

  await realtimeHub.broadcast({
    type: 'plot.updated',
    plotId,
    projectId: targetProject.id,
    isDemo: existing.isDemo,
    data: {
      plotId,
      plotCode: existing.plotCode,
      projectId: targetProject.id,
      projectCode: targetProject.code,
      projectName: targetProject.name,
    },
  });

  return updated;
}

export async function listSurveysForUser(auth: ServiceAuthContext) {
  const where: Prisma.CadastralSurveyWhereInput = {
    ...(auth.isDemo !== undefined ? { isDemo: auth.isDemo } : {}),
    plot: buildPlotScopeWhere(auth),
  };

  if (auth.role === ROLES.SURVEY_OFFICER && (!auth.districtScope || auth.districtScope === 'ALL')) {
    where.surveyorId = auth.userId;
  }

  return prisma.cadastralSurvey.findMany({
    where,
    include: {
      plot: {
        select: {
          id: true,
          plotCode: true,
          district: true,
          taluk: true,
          village: true,
          surveyNumber: true,
          subDivision: true,
          areaSqm: true,
          areaAcres: true,
          landType: true,
          statusLabel: true,
          acquisitionStage: true,
          latitude: true,
          longitude: true,
          projectId: true,
          project: { select: { code: true, name: true } },
          owners: {
            select: { user: { select: { name: true } } },
            take: 2,
          },
        },
      },
      surveyor: { select: { id: true, name: true, email: true } },
      reviewedBy: { select: { id: true, name: true } },
    },
    orderBy: { updatedAt: 'desc' },
  });
}

export async function submitSurvey(
  surveyId: string,
  input: {
    measuredAreaSqm: number;
    boundaryMismatchPct: number;
    encroachmentNotes: string;
    areaVerified?: boolean;
    boundaryVerified?: boolean;
    outcome?: 'SURVEYED' | 'MISMATCH_FOUND';
  },
  actor: {
    userId: string;
    email: string;
    role: Role;
    districtScope?: string;
    isDemo?: boolean;
    ipAddress?: string;
    userAgent?: string;
  },
) {
  const survey = await prisma.cadastralSurvey.findUnique({
    where: { id: surveyId },
    include: { plot: { include: { project: { select: { district: true } } } } },
  });
  if (!survey) throw new DomainError(404, 'Survey not found');

  if (
    (actor.isDemo !== undefined && survey.isDemo !== actor.isDemo) ||
    !matchesDistrictScope(actor.role, actor.districtScope, survey.plot.district, survey.plot.project?.district)
  ) {
    throw new DomainError(403, 'Forbidden: survey is outside your authorized jurisdiction');
  }

  if (
    actor.role === ROLES.SURVEY_OFFICER &&
    (!actor.districtScope || actor.districtScope === 'ALL') &&
    survey.surveyorId !== actor.userId
  ) {
    throw new DomainError(403, 'Forbidden: survey is not assigned to you');
  }

  const isMismatch = input.outcome === 'MISMATCH_FOUND';
  const nextSurveyStatus = isMismatch ? 'MISMATCH_FOUND' : 'SUBMITTED';
  const nextPlotStatusLabel = isMismatch ? 'Mismatch Found' : 'Surveyed';
  const areaVerified = input.areaVerified ?? !isMismatch;
  const boundaryVerified = input.boundaryVerified ?? !isMismatch;

  const updated = await prisma.$transaction(async (tx) => {
    const updatedSurvey = await tx.cadastralSurvey.update({
      where: { id: surveyId },
      data: {
        status: nextSurveyStatus,
        measuredAreaSqm: input.measuredAreaSqm,
        boundaryMismatchPct: input.boundaryMismatchPct,
        areaVerified,
        boundaryVerified,
        encroachmentNotes: input.encroachmentNotes,
        revisionNotes: isMismatch ? input.encroachmentNotes : survey.revisionNotes,
        submittedAt: new Date(),
      },
    });
    await tx.plot.update({
      where: { id: survey.plotId },
      data: {
        statusLabel:
          isMismatch ||
          survey.plot.statusLabel === 'Submitted' ||
          survey.plot.statusLabel === 'Survey Pending' ||
          survey.plot.statusLabel === 'Mismatch Found'
            ? nextPlotStatusLabel
            : survey.plot.statusLabel,
      },
    });
    return updatedSurvey;
  });

  await recordAudit({
    userId: actor.userId,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: isMismatch ? 'SURVEY_MISMATCH_FOUND' : 'SURVEY_SUBMITTED',
    resourceType: 'CadastralSurvey',
    resourceId: surveyId,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    severity: isMismatch ? 'WARNING' : 'INFO',
    beforeValue: { status: survey.status, plotCode: survey.plot.plotCode },
    afterValue: {
      plotCode: survey.plot.plotCode,
      status: nextSurveyStatus,
      measuredAreaSqm: input.measuredAreaSqm,
      boundaryMismatchPct: input.boundaryMismatchPct,
      areaVerified,
      boundaryVerified,
      remarks: input.encroachmentNotes,
      summary: isMismatch
        ? `Flagged mismatch on ${survey.plot.plotCode} (${input.boundaryMismatchPct}%): ${input.encroachmentNotes}`
        : `Verified area & boundary on ${survey.plot.plotCode}; marked Surveyed`,
    },
  });

  await realtimeHub.broadcast({
    type: isMismatch ? 'survey.returned' : 'survey.submitted',
    plotId: survey.plotId,
    projectId: survey.plot.projectId,
    isDemo: survey.plot.isDemo,
    data: {
      surveyId,
      plotId: survey.plotId,
      plotCode: survey.plot.plotCode,
      status: nextSurveyStatus,
      statusLabel: nextPlotStatusLabel,
      remarks: input.encroachmentNotes,
    },
  });

  return updated;
}

export async function reviewSurvey(
  surveyId: string,
  input: { decision: 'APPROVED' | 'RETURNED'; revisionNotes?: string },
  actor: {
    userId: string;
    email: string;
    role: Role;
    districtScope?: string;
    isDemo?: boolean;
    ipAddress?: string;
    userAgent?: string;
  },
) {
  const survey = await prisma.cadastralSurvey.findUnique({
    where: { id: surveyId },
    include: { plot: { include: { project: { select: { district: true } } } } },
  });
  if (!survey) throw new DomainError(404, 'Survey not found');

  if (
    (actor.isDemo !== undefined && survey.isDemo !== actor.isDemo) ||
    !matchesDistrictScope(actor.role, actor.districtScope, survey.plot.district, survey.plot.project?.district)
  ) {
    throw new DomainError(403, 'Forbidden: survey is outside your authorized jurisdiction');
  }

  const updated = await prisma.$transaction(async (tx) => {
    const reviewed = await tx.cadastralSurvey.update({
      where: { id: surveyId },
      data: {
        status: input.decision,
        revisionNotes: input.revisionNotes ?? null,
        reviewedById: actor.userId,
        reviewedAt: new Date(),
      },
    });
    if (input.decision === 'APPROVED') {
      await tx.plot.update({
        where: { id: survey.plotId },
        data: {
          statusLabel: 'Surveyed',
          ...(survey.plot.acquisitionStage === 'IDENTIFIED' ? { acquisitionStage: 'SURVEY_COMPLETED' } : {}),
        },
      });
    }
    return reviewed;
  });

  await recordAudit({
    userId: actor.userId,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'SURVEY_REVIEWED',
    resourceType: 'CadastralSurvey',
    resourceId: surveyId,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    beforeValue: { status: survey.status, plotCode: survey.plot.plotCode },
    afterValue: {
      plotCode: survey.plot.plotCode,
      status: input.decision,
      revisionNotes: input.revisionNotes,
      summary: `${input.decision === 'APPROVED' ? 'Approved' : 'Returned'} survey for ${survey.plot.plotCode}`,
    },
  });

  await realtimeHub.broadcast({
    type: input.decision === 'APPROVED' ? 'survey.approved' : 'survey.returned',
    plotId: survey.plotId,
    projectId: survey.plot.projectId,
    isDemo: survey.plot.isDemo,
    data: {
      surveyId,
      plotId: survey.plotId,
      plotCode: survey.plot.plotCode,
      status: input.decision,
      revisionNotes: input.revisionNotes,
    },
  });

  return updated;
}

export async function listCompensationsForUser(auth: ServiceAuthContext) {
  const where: Prisma.CompensationPaymentWhereInput = {
    ...(auth.isDemo !== undefined ? { isDemo: auth.isDemo } : {}),
  };

  if (auth.role === ROLES.LANDOWNER) {
    where.OR = [{ ownerId: auth.userId }, { beneficiaryUserId: auth.userId }];
  } else if (auth.role !== ROLES.SUPER_ADMIN && auth.districtScope && auth.districtScope !== 'ALL') {
    where.plot = {
      isDraft: false,
      OR: [{ district: auth.districtScope }, { project: { district: auth.districtScope } }],
    };
  } else {
    where.plot = { isDraft: false };
  }

  const rows = await prisma.compensationPayment.findMany({
    where,
    include: {
      plot: {
        select: {
          id: true,
          plotCode: true,
          district: true,
          village: true,
          areaSqm: true,
          areaAcres: true,
          marketValueInr: true,
          compensationAmountInr: true,
          acquisitionStage: true,
          statusLabel: true,
          projectId: true,
          project: { select: { code: true, name: true } },
          owners: { select: { userId: true, ownershipSharePct: true } },
        },
      },
      beneficiary: {
        select: { id: true, name: true, email: true, bankAccountLast4: true, ifscCode: true },
      },
    },
    orderBy: { updatedAt: 'desc' },
  });

  return rows.map((r) => ({
    ...r,
    beneficiary: {
      id: r.beneficiary.id,
      name: r.beneficiary.name,
      email: r.beneficiary.email,
      bankAccountMasked: r.beneficiary.bankAccountLast4 ? `XXXXXX${r.beneficiary.bankAccountLast4}` : null,
      ifscCode: r.beneficiary.ifscCode,
    },
  }));
}

export async function calculateCompensation(
  paymentId: string,
  input: {
    marketValueInr: number;
    multiplier: number;
    solatiumPct?: number;
    solatiumInr?: number;
    remarks?: string;
  },
  actor: {
    userId: string;
    email: string;
    role: Role;
    districtScope?: string;
    isDemo?: boolean;
    ipAddress?: string;
    userAgent?: string;
  },
) {
  const existing = await prisma.compensationPayment.findUnique({
    where: { id: paymentId },
    include: {
      plot: {
        include: {
          project: { select: { district: true } },
          owners: { select: { userId: true, ownershipSharePct: true } },
        },
      },
    },
  });
  if (!existing) throw new DomainError(404, 'Compensation record not found');

  if (
    (actor.isDemo !== undefined && existing.isDemo !== actor.isDemo) ||
    !matchesDistrictScope(actor.role, actor.districtScope, existing.plot.district, existing.plot.project?.district)
  ) {
    throw new DomainError(403, 'Forbidden: compensation record is outside your authorized jurisdiction');
  }

  const ownerRow = existing.plot.owners.find((o) => o.userId === existing.beneficiaryUserId);
  const calc = calculateCompensationAward({
    marketValueInr: input.marketValueInr,
    multiplier: input.multiplier,
    solatiumPct: input.solatiumPct,
    solatiumInr: input.solatiumInr,
    ownershipSharePct: ownerRow?.ownershipSharePct ?? 100,
  });

  const calcRemark =
    input.remarks?.trim() ||
    `Calculated award: Market ₹${calc.marketValueInr.toLocaleString('en-IN')} × ${calc.multiplier} + Solatium ₹${calc.solatiumInr.toLocaleString('en-IN')} (${calc.solatiumPct}%)`;

  const updated = await prisma.$transaction(async (tx) => {
    const payment = await tx.compensationPayment.update({
      where: { id: paymentId },
      data: {
        amountInr: calc.ownerPayableInr,
        marketValueInr: calc.marketValueInr,
        multiplier: calc.multiplier,
        solatiumPct: calc.solatiumPct,
        solatiumInr: calc.solatiumInr,
        remarks: calcRemark,
      },
    });
    await tx.plot.update({
      where: { id: existing.plotId },
      data: {
        marketValueInr: calc.marketValueInr,
        compensationAmountInr: calc.totalCompensationInr,
      },
    });
    return payment;
  });

  await recordAudit({
    userId: actor.userId,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'COMPENSATION_CALCULATED',
    resourceType: 'CompensationPayment',
    resourceId: paymentId,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    beforeValue: {
      plotCode: existing.plot.plotCode,
      amountInr: existing.amountInr,
      marketValueInr: existing.plot.marketValueInr,
    },
    afterValue: {
      plotCode: existing.plot.plotCode,
      marketValueInr: calc.marketValueInr,
      multiplier: calc.multiplier,
      solatiumPct: calc.solatiumPct,
      solatiumInr: calc.solatiumInr,
      totalCompensationInr: calc.totalCompensationInr,
      amountInr: calc.ownerPayableInr,
      summary: `Calculated compensation for ${existing.plot.plotCode}: ₹${calc.ownerPayableInr.toLocaleString('en-IN')}`,
    },
  });

  await realtimeHub.broadcast({
    type: 'compensation.status_changed',
    plotId: existing.plotId,
    projectId: existing.plot.projectId,
    isDemo: existing.plot.isDemo,
    data: {
      paymentId,
      plotId: existing.plotId,
      plotCode: existing.plot.plotCode,
      status: updated.status,
      amountInr: updated.amountInr,
    },
  });

  return { payment: updated, calculation: calc };
}

export async function updateCompensationStatus(
  paymentId: string,
  input: { status: string; paymentMode?: string; pfmsRef?: string; remarks?: string },
  actor: {
    userId: string;
    email: string;
    role: Role;
    districtScope?: string;
    isDemo?: boolean;
    ipAddress?: string;
    userAgent?: string;
  },
) {
  const existing = await prisma.compensationPayment.findUnique({
    where: { id: paymentId },
    include: { plot: { include: { project: { select: { district: true } } } } },
  });
  if (!existing) throw new DomainError(404, 'Compensation record not found');

  if (
    (actor.isDemo !== undefined && existing.isDemo !== actor.isDemo) ||
    !matchesDistrictScope(actor.role, actor.districtScope, existing.plot.district, existing.plot.project?.district)
  ) {
    throw new DomainError(403, 'Forbidden: compensation record is outside your authorized jurisdiction');
  }

  const labelMap: Record<string, string> = {
    PENDING: 'Pending',
    SANCTIONED: 'Processed',
    DISBURSED: 'Paid',
    FAILED: 'Delayed',
    DISPUTED: 'Delayed',
  };

  const updated = await prisma.$transaction(async (tx) => {
    const payment = await tx.compensationPayment.update({
      where: { id: paymentId },
      data: {
        status: input.status,
        statusLabel: labelMap[input.status] ?? existing.statusLabel,
        paymentMode: input.paymentMode ?? existing.paymentMode,
        pfmsRef: input.pfmsRef ?? existing.pfmsRef,
        remarks: input.remarks ?? existing.remarks,
        approvedAt: input.status === 'SANCTIONED' ? new Date() : existing.approvedAt,
        disbursedAt: input.status === 'DISBURSED' ? new Date() : existing.disbursedAt,
      },
    });
    await tx.plot.update({
      where: { id: existing.plotId },
      data: {
        compensationStatus: input.status,
        ...(input.status === 'DISBURSED'
          ? { acquisitionStage: 'COMPENSATION_PAID', statusLabel: 'Compensation Paid' }
          : {}),
      },
    });
    if (input.status === 'DISBURSED' && existing.plot.acquisitionStage !== 'COMPENSATION_PAID') {
      await tx.workflowStageHistory.create({
        data: {
          plotId: existing.plotId,
          fromStage: existing.plot.acquisitionStage,
          toStage: 'COMPENSATION_PAID',
          changedById: actor.userId,
          remarks: input.remarks || `Compensation marked Paid (${payment.pfmsRef || payment.paymentMode})`,
          gazetteRef: payment.pfmsRef ?? null,
        },
      });
    }
    return payment;
  });

  const auditAction =
    input.status === 'SANCTIONED'
      ? 'COMPENSATION_APPROVED'
      : input.status === 'DISBURSED'
        ? 'COMPENSATION_PAID'
        : 'COMPENSATION_UPDATED';

  await recordAudit({
    userId: actor.userId,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: auditAction,
    resourceType: 'CompensationPayment',
    resourceId: paymentId,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    beforeValue: { plotCode: existing.plot.plotCode, status: existing.status, pfmsRef: existing.pfmsRef },
    afterValue: {
      plotCode: existing.plot.plotCode,
      status: input.status,
      paymentMode: updated.paymentMode,
      pfmsRef: updated.pfmsRef,
      amountInr: updated.amountInr,
      summary:
        input.status === 'SANCTIONED'
          ? `Approved compensation for ${existing.plot.plotCode} (₹${updated.amountInr.toLocaleString('en-IN')})`
          : input.status === 'DISBURSED'
            ? `Marked compensation Paid for ${existing.plot.plotCode} via ${updated.paymentMode}`
            : `Updated compensation ${existing.plot.plotCode} to ${input.status}`,
    },
    severity: input.status === 'DISBURSED' ? 'WARNING' : 'INFO',
  });

  await realtimeHub.broadcast({
    type: 'compensation.status_changed',
    plotId: existing.plotId,
    projectId: existing.plot.projectId,
    isDemo: existing.plot.isDemo,
    data: {
      paymentId,
      plotId: existing.plotId,
      plotCode: existing.plot.plotCode,
      status: input.status,
      pfmsRef: updated.pfmsRef,
    },
  });

  return updated;
}

export async function listGrievancesForUser(auth: ServiceAuthContext) {
  const where: Prisma.GrievanceWhereInput = {
    ...(auth.isDemo !== undefined ? { isDemo: auth.isDemo } : {}),
  };
  if (auth.role === ROLES.LANDOWNER) {
    where.OR = [{ ownerId: auth.userId }, { submittedById: auth.userId }];
  } else if (auth.role !== ROLES.SUPER_ADMIN && auth.districtScope && auth.districtScope !== 'ALL') {
    where.plot = {
      OR: [{ district: auth.districtScope }, { project: { district: auth.districtScope } }],
    };
  }

  return prisma.grievance.findMany({
    where,
    include: {
      plot: { select: { id: true, plotCode: true, village: true, district: true } },
      submittedBy: { select: { id: true, name: true, email: true } },
      assignedTo: { select: { id: true, name: true, role: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
}

export async function createGrievance(
  input: {
    plotId: string;
    category: string;
    subCategory?: string;
    priority?: string;
    subject: string;
    description: string;
  },
  actor: { userId: string; email: string; role: Role; isDemo?: boolean; ipAddress?: string },
) {
  const plot = await prisma.plot.findUnique({
    where: { id: input.plotId },
    include: { owners: { select: { userId: true } } },
  });
  if (!plot) throw new DomainError(404, 'Plot not found');

  if (
    (actor.isDemo !== undefined && plot.isDemo !== actor.isDemo) ||
    (actor.role === ROLES.LANDOWNER &&
      plot.ownerId !== actor.userId &&
      !plot.owners.some((o) => o.userId === actor.userId))
  ) {
    await recordSecurityEvent({
      eventType: 'IDOR_ATTEMPT',
      severity: 'HIGH',
      userId: actor.userId,
      ipAddress: actor.ipAddress,
      details: { action: 'CREATE_GRIEVANCE', plotId: input.plotId },
    });
    throw new DomainError(403, 'Forbidden: you can only submit grievances for your own plots');
  }

  const existingTickets = await prisma.grievance.findMany({ select: { ticketNo: true } });
  let maxTicketNum = 0;
  for (const row of existingTickets) {
    const match = /^GRV-\d{4}-(\d+)$/i.exec(row.ticketNo);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxTicketNum) maxTicketNum = n;
    }
  }
  const ticketNo = `GRV-2026-${String(maxTicketNum + 1).padStart(3, '0')}`;

  const grievance = await prisma.grievance.create({
    data: {
      ticketNo,
      plotId: input.plotId,
      submittedById: actor.userId,
      ownerId: plot.ownerId ?? actor.userId,
      category: input.category,
      subCategory: input.subCategory ?? null,
      priority: input.priority ?? 'MEDIUM',
      subject: input.subject,
      description: input.description,
      status: 'OPEN',
      isDemo: plot.isDemo,
    },
    include: {
      plot: { select: { id: true, plotCode: true, village: true } },
      submittedBy: { select: { id: true, name: true, email: true } },
      assignedTo: { select: { id: true, name: true, role: true } },
    },
  });

  await recordAudit({
    userId: actor.userId,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'GRIEVANCE_CREATED',
    resourceType: 'Grievance',
    resourceId: grievance.id,
    ipAddress: actor.ipAddress,
    afterValue: {
      ticketNo,
      plotId: input.plotId,
      plotCode: plot.plotCode,
      priority: grievance.priority,
      summary: `Filed grievance ${ticketNo} for ${plot.plotCode}`,
    },
  });

  await realtimeHub.broadcast({
    type: 'grievance.created',
    plotId: input.plotId,
    projectId: plot.projectId,
    isDemo: plot.isDemo,
    data: {
      grievanceId: grievance.id,
      ticketNo: grievance.ticketNo,
      plotId: input.plotId,
      plotCode: plot.plotCode,
      status: grievance.status,
      priority: grievance.priority,
    },
  });

  return grievance;
}

export async function updateGrievanceStatus(
  grievanceId: string,
  input: {
    status?: string;
    assignedToId?: string | null;
    priority?: string;
    resolutionNotes?: string;
    resolvedAt?: string;
  },
  actor: {
    userId: string;
    email: string;
    role: Role;
    districtScope?: string;
    isDemo?: boolean;
    ipAddress?: string;
  },
) {
  const existing = await prisma.grievance.findUnique({
    where: { id: grievanceId },
    include: {
      plot: { include: { project: { select: { district: true } } } },
      assignedTo: { select: { id: true, name: true } },
    },
  });
  if (!existing) throw new DomainError(404, 'Grievance not found');

  if (
    (actor.isDemo !== undefined && existing.isDemo !== actor.isDemo) ||
    !matchesDistrictScope(actor.role, actor.districtScope, existing.plot.district, existing.plot.project?.district)
  ) {
    throw new DomainError(403, 'Forbidden: grievance is outside your authorized jurisdiction');
  }

  let resolvedAssigneeId = existing.assignedToId ?? actor.userId;
  let assigneeName = existing.assignedTo?.name ?? null;
  if (input.assignedToId !== undefined) {
    if (input.assignedToId === null) {
      resolvedAssigneeId = actor.userId;
    } else {
      const targetOfficer = await prisma.user.findUnique({
        where: { id: input.assignedToId },
        select: { id: true, name: true, role: true, isActive: true, isDemo: true },
      });
      if (!targetOfficer || !targetOfficer.isActive || targetOfficer.role === ROLES.LANDOWNER) {
        throw new DomainError(400, 'Selected assignee is not an active officer');
      }
      if (actor.isDemo !== undefined && targetOfficer.isDemo !== actor.isDemo) {
        throw new DomainError(403, 'Forbidden: cannot assign outside tenant');
      }
      resolvedAssigneeId = targetOfficer.id;
      assigneeName = targetOfficer.name;
    }
  }

  const nextStatus = input.status ?? existing.status;
  const nextNotes = input.resolutionNotes !== undefined ? input.resolutionNotes.trim() : existing.resolutionNotes;
  if (nextStatus === 'RESOLVED' && (!nextNotes || nextNotes.length < 3)) {
    throw new DomainError(400, 'Resolution note is required when resolving a grievance');
  }

  let resolvedAtDate = existing.resolvedAt;
  let resolutionDays = existing.resolutionDays;
  if (nextStatus === 'RESOLVED') {
    resolvedAtDate = input.resolvedAt ? new Date(input.resolvedAt) : new Date();
    resolutionDays = Math.max(0, Math.round((resolvedAtDate.getTime() - existing.createdAt.getTime()) / 86_400_000));
  }

  const nextPriority =
    input.priority ??
    (nextStatus === 'ESCALATED' && (existing.priority === 'LOW' || existing.priority === 'MEDIUM')
      ? 'HIGH'
      : existing.priority);

  const escalatedAtDate = nextStatus === 'ESCALATED' ? existing.escalatedAt ?? new Date() : existing.escalatedAt;

  const updated = await prisma.grievance.update({
    where: { id: grievanceId },
    data: {
      status: nextStatus,
      priority: nextPriority,
      resolutionNotes: nextNotes,
      assignedToId: resolvedAssigneeId,
      escalatedAt: escalatedAtDate,
      resolvedAt: resolvedAtDate,
      resolutionDays,
    },
    include: {
      plot: { select: { id: true, plotCode: true, village: true, district: true } },
      submittedBy: { select: { id: true, name: true, email: true } },
      assignedTo: { select: { id: true, name: true, role: true } },
    },
  });

  const action =
    nextStatus === 'ESCALATED' && existing.status !== 'ESCALATED'
      ? 'GRIEVANCE_ESCALATED'
      : nextStatus === 'RESOLVED' && existing.status !== 'RESOLVED'
        ? 'GRIEVANCE_RESOLVED'
        : input.assignedToId && input.assignedToId !== existing.assignedToId
          ? 'GRIEVANCE_ASSIGNED'
          : 'GRIEVANCE_UPDATED';

  const summary =
    action === 'GRIEVANCE_ESCALATED'
      ? `Escalated ${existing.ticketNo} (${existing.plot.plotCode}) to ${nextPriority} priority`
      : action === 'GRIEVANCE_RESOLVED'
        ? `Resolved ${existing.ticketNo} (${existing.plot.plotCode}) on ${resolvedAtDate?.toISOString().slice(0, 10)}`
        : action === 'GRIEVANCE_ASSIGNED'
          ? `Assigned ${existing.ticketNo} (${existing.plot.plotCode}) to ${assigneeName ?? 'Officer'}`
          : `Updated ${existing.ticketNo} (${existing.plot.plotCode}) to ${nextStatus}`;

  await recordAudit({
    userId: actor.userId,
    actorEmail: actor.email,
    actorRole: actor.role,
    action,
    resourceType: 'Grievance',
    resourceId: grievanceId,
    ipAddress: actor.ipAddress,
    severity: nextStatus === 'ESCALATED' ? 'WARNING' : 'INFO',
    beforeValue: {
      ticketNo: existing.ticketNo,
      status: existing.status,
      priority: existing.priority,
      assignedToId: existing.assignedToId,
    },
    afterValue: {
      ticketNo: existing.ticketNo,
      plotCode: existing.plot.plotCode,
      status: updated.status,
      priority: updated.priority,
      assignedToId: updated.assignedToId,
      assignedToName: updated.assignedTo?.name,
      resolvedAt: updated.resolvedAt?.toISOString() ?? null,
      resolutionNotes: updated.resolutionNotes,
      summary,
    },
  });

  await realtimeHub.broadcast({
    type: 'grievance.updated',
    plotId: existing.plotId,
    projectId: existing.plot.projectId,
    isDemo: existing.plot.isDemo,
    data: {
      grievanceId,
      ticketNo: existing.ticketNo,
      plotCode: existing.plot.plotCode,
      status: updated.status,
      priority: updated.priority,
    },
  });

  return updated;
}

export async function exportPlotsCsv(actor: {
  userId: string;
  email: string;
  role: Role;
  districtScope?: string;
  isDemo?: boolean;
  ipAddress?: string;
}) {
  const plots = await listPlotsForUser({
    userId: actor.userId,
    role: actor.role,
    districtScope: actor.districtScope,
    isDemo: actor.isDemo,
  });

  await recordAudit({
    userId: actor.userId,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'DATA_EXPORTED',
    resourceType: 'PlotCSV',
    ipAddress: actor.ipAddress,
    afterValue: { rowCount: plots.length },
    severity: 'INFO',
  });

  const headers = [
    'PlotCode',
    'ProjectCode',
    'Village',
    'Taluk',
    'SurveyNumber',
    'AreaSqm',
    'LandType',
    'AcquisitionStage',
    'CompensationInr',
    'CompensationStatus',
    'SurveyStatus',
  ];
  const lines = [headers.join(',')];
  for (const p of plots) {
    lines.push(
      [
        p.plotCode,
        p.project.code,
        p.village,
        p.taluk,
        p.surveyNumber,
        p.areaSqm,
        p.landType,
        p.acquisitionStage,
        p.compensationAmountInr,
        p.compensationStatus,
        p.surveys[0]?.status ?? 'NONE',
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  return lines.join('\n');
}

export async function exportLandownerRecordPdf(actor: {
  userId: string;
  name: string;
  email: string;
  role: Role;
  districtScope?: string;
  isDemo?: boolean;
  ipAddress?: string;
}) {
  const plots = await listPlotsForUser({
    userId: actor.userId,
    role: actor.role,
    districtScope: actor.districtScope,
    isDemo: actor.isDemo,
  });

  await recordAudit({
    userId: actor.userId,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'DATA_EXPORTED',
    resourceType: 'LandRecordPDF',
    ipAddress: actor.ipAddress,
    afterValue: { rowCount: plots.length },
    severity: 'INFO',
  });

  return buildLandRecordPdf({
    ownerName: actor.name,
    ownerEmail: actor.email,
    generatedAtIso: new Date().toISOString(),
    plots: plots.map((p) => ({
      plotCode: p.plotCode,
      surveyNumber: p.surveyNumber,
      subDivision: p.subDivision,
      village: p.village,
      taluk: p.taluk,
      district: p.district,
      areaAcres: p.areaAcres,
      areaSqm: p.areaSqm,
      landType: p.landType,
      statusLabel: p.statusLabel,
      marketValueInr: p.marketValueInr,
      compensationAmountInr: p.compensationAmountInr,
    })),
  });
}

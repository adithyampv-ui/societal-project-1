import type { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma.ts';
import { canUserAccessPlot, ROLES, sanitizeUser, type Role } from '../utils/rbac.ts';
import { recordAudit, recordSecurityEvent } from './auditService.ts';
import { realtimeHub } from './realtimeService.ts';

export class DomainError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export async function listUsers() {
  const users = await prisma.user.findMany({ orderBy: { createdAt: 'asc' } });
  return users.map(sanitizeUser);
}

export async function updateUserRole(
  targetUserId: string,
  payload: { role: string; isActive?: boolean },
  actor: { userId: string; email: string; role: string; ipAddress?: string; userAgent?: string },
) {
  const target = await prisma.user.findUnique({ where: { id: targetUserId } });
  if (!target) throw new DomainError(404, 'User not found');

  const updated = await prisma.user.update({
    where: { id: targetUserId },
    data: {
      role: payload.role,
      ...(payload.isActive !== undefined ? { isActive: payload.isActive } : {}),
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
    beforeValue: { role: target.role, isActive: target.isActive },
    afterValue: { role: updated.role, isActive: updated.isActive },
    severity: 'WARNING',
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
    afterValue: { code: project.code, name: project.name },
  });

  return project;
}

export async function listPlotsForUser(
  auth: { userId: string; role: Role },
  filters: { projectId?: string; stage?: string; search?: string } = {},
) {
  const where: Prisma.PlotWhereInput = {};
  if (filters.projectId) where.projectId = filters.projectId;
  if (filters.stage) where.acquisitionStage = filters.stage;
  if (filters.search) {
    where.OR = [
      { plotCode: { contains: filters.search } },
      { village: { contains: filters.search } },
      { surveyNumber: { contains: filters.search } },
    ];
  }

  if (auth.role === ROLES.LANDOWNER) {
    where.owners = { some: { userId: auth.userId } };
  } else if (auth.role === ROLES.SURVEY_OFFICER) {
    where.assignedSurveyorId = auth.userId;
  }

  const plots = await prisma.plot.findMany({
    where,
    include: {
      project: { select: { id: true, code: true, name: true } },
      owners: {
        include: {
          user: { select: { id: true, name: true, email: true, phoneLast4: true, aadhaarLast4: true } },
        },
      },
      surveys: { orderBy: { createdAt: 'desc' }, take: 1 },
      externalRecords: { orderBy: { fetchedAt: 'desc' } },
      landRevenueRecords: { orderBy: { financialYear: 'desc' }, take: 1 },
    },
    orderBy: { plotCode: 'asc' },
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

export async function getPlotByIdForUser(
  plotId: string,
  auth: { userId: string; email: string; role: Role; ipAddress?: string },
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

  if (!canUserAccessPlot({ userId: auth.userId, role: auth.role, plot })) {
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
  actor: { userId: string; email: string; role: Role; ipAddress?: string; userAgent?: string },
) {
  const existing = await prisma.plot.findUnique({ where: { id: plotId } });
  if (!existing) throw new DomainError(404, 'Plot not found');

  const updated = await prisma.$transaction(async (tx) => {
    const plot = await tx.plot.update({
      where: { id: plotId },
      data: { acquisitionStage: input.toStage },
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
    beforeValue: { stage: existing.acquisitionStage },
    afterValue: { stage: input.toStage, gazetteRef: input.gazetteRef },
  });

  await realtimeHub.broadcast({
    type: 'plot.stage_changed',
    plotId,
    projectId: existing.projectId,
    data: {
      plotId,
      plotCode: existing.plotCode,
      fromStage: existing.acquisitionStage,
      toStage: input.toStage,
    },
  });

  return updated;
}

export async function listSurveysForUser(auth: { userId: string; role: Role }) {
  const where: Prisma.CadastralSurveyWhereInput = {};
  if (auth.role === ROLES.SURVEY_OFFICER) {
    where.surveyorId = auth.userId;
  } else if (auth.role === ROLES.LANDOWNER) {
    where.plot = { owners: { some: { userId: auth.userId } } };
  }

  return prisma.cadastralSurvey.findMany({
    where,
    include: {
      plot: { select: { id: true, plotCode: true, village: true, surveyNumber: true, areaSqm: true, projectId: true } },
      surveyor: { select: { id: true, name: true, email: true } },
      reviewedBy: { select: { id: true, name: true } },
    },
    orderBy: { updatedAt: 'desc' },
  });
}

export async function submitSurvey(
  surveyId: string,
  input: { measuredAreaSqm: number; boundaryMismatchPct: number; encroachmentNotes: string },
  actor: { userId: string; email: string; role: Role; ipAddress?: string; userAgent?: string },
) {
  const survey = await prisma.cadastralSurvey.findUnique({
    where: { id: surveyId },
    include: { plot: true },
  });
  if (!survey) throw new DomainError(404, 'Survey not found');

  if (actor.role === ROLES.SURVEY_OFFICER && survey.surveyorId !== actor.userId) {
    throw new DomainError(403, 'Forbidden: survey is not assigned to you');
  }

  const updated = await prisma.cadastralSurvey.update({
    where: { id: surveyId },
    data: {
      status: 'SUBMITTED',
      measuredAreaSqm: input.measuredAreaSqm,
      boundaryMismatchPct: input.boundaryMismatchPct,
      encroachmentNotes: input.encroachmentNotes,
      submittedAt: new Date(),
    },
  });

  await recordAudit({
    userId: actor.userId,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'SURVEY_SUBMITTED',
    resourceType: 'CadastralSurvey',
    resourceId: surveyId,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    beforeValue: { status: survey.status },
    afterValue: { status: 'SUBMITTED', measuredAreaSqm: input.measuredAreaSqm },
  });

  await realtimeHub.broadcast({
    type: 'survey.submitted',
    plotId: survey.plotId,
    projectId: survey.plot.projectId,
    data: { surveyId, plotId: survey.plotId, plotCode: survey.plot.plotCode, status: 'SUBMITTED' },
  });

  return updated;
}

export async function reviewSurvey(
  surveyId: string,
  input: { decision: 'APPROVED' | 'RETURNED'; revisionNotes?: string },
  actor: { userId: string; email: string; role: Role; ipAddress?: string; userAgent?: string },
) {
  const survey = await prisma.cadastralSurvey.findUnique({
    where: { id: surveyId },
    include: { plot: true },
  });
  if (!survey) throw new DomainError(404, 'Survey not found');

  const updated = await prisma.cadastralSurvey.update({
    where: { id: surveyId },
    data: {
      status: input.decision,
      revisionNotes: input.revisionNotes ?? null,
      reviewedById: actor.userId,
      reviewedAt: new Date(),
    },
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
    beforeValue: { status: survey.status },
    afterValue: { status: input.decision, revisionNotes: input.revisionNotes },
  });

  await realtimeHub.broadcast({
    type: input.decision === 'APPROVED' ? 'survey.approved' : 'survey.returned',
    plotId: survey.plotId,
    projectId: survey.plot.projectId,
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

export async function listCompensationsForUser(auth: { userId: string; role: Role }) {
  const where: Prisma.CompensationPaymentWhereInput = {};
  if (auth.role === ROLES.LANDOWNER) {
    where.beneficiaryUserId = auth.userId;
  }

  const rows = await prisma.compensationPayment.findMany({
    where,
    include: {
      plot: {
        select: {
          id: true,
          plotCode: true,
          village: true,
          projectId: true,
          project: { select: { code: true, name: true } },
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

export async function updateCompensationStatus(
  paymentId: string,
  input: { status: string; pfmsRef?: string; remarks?: string },
  actor: { userId: string; email: string; role: Role; ipAddress?: string; userAgent?: string },
) {
  const existing = await prisma.compensationPayment.findUnique({
    where: { id: paymentId },
    include: { plot: true },
  });
  if (!existing) throw new DomainError(404, 'Compensation record not found');

  const updated = await prisma.$transaction(async (tx) => {
    const payment = await tx.compensationPayment.update({
      where: { id: paymentId },
      data: {
        status: input.status,
        pfmsRef: input.pfmsRef ?? existing.pfmsRef,
        remarks: input.remarks ?? existing.remarks,
        disbursedAt: input.status === 'DISBURSED' ? new Date() : existing.disbursedAt,
      },
    });
    await tx.plot.update({
      where: { id: existing.plotId },
      data: {
        compensationStatus: input.status,
        ...(input.status === 'DISBURSED' ? { acquisitionStage: 'COMPENSATION_PAID' } : {}),
      },
    });
    return payment;
  });

  await recordAudit({
    userId: actor.userId,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'COMPENSATION_UPDATED',
    resourceType: 'CompensationPayment',
    resourceId: paymentId,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    beforeValue: { status: existing.status, pfmsRef: existing.pfmsRef },
    afterValue: { status: input.status, pfmsRef: updated.pfmsRef },
    severity: input.status === 'DISBURSED' ? 'WARNING' : 'INFO',
  });

  await realtimeHub.broadcast({
    type: 'compensation.status_changed',
    plotId: existing.plotId,
    projectId: existing.plot.projectId,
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

export async function listGrievancesForUser(auth: { userId: string; role: Role }) {
  const where: Prisma.GrievanceWhereInput = {};
  if (auth.role === ROLES.LANDOWNER) {
    where.submittedById = auth.userId;
  }

  return prisma.grievance.findMany({
    where,
    include: {
      plot: { select: { id: true, plotCode: true, village: true } },
      submittedBy: { select: { id: true, name: true, email: true } },
      assignedTo: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
}

export async function createGrievance(
  input: { plotId: string; category: string; subject: string; description: string },
  actor: { userId: string; email: string; role: Role; ipAddress?: string },
) {
  const plot = await prisma.plot.findUnique({
    where: { id: input.plotId },
    include: { owners: { select: { userId: true } } },
  });
  if (!plot) throw new DomainError(404, 'Plot not found');

  if (actor.role === ROLES.LANDOWNER && !plot.owners.some((o) => o.userId === actor.userId)) {
    await recordSecurityEvent({
      eventType: 'IDOR_ATTEMPT',
      severity: 'HIGH',
      userId: actor.userId,
      ipAddress: actor.ipAddress,
      details: { action: 'CREATE_GRIEVANCE', plotId: input.plotId },
    });
    throw new DomainError(403, 'Forbidden: you can only submit grievances for your own plots');
  }

  const count = await prisma.grievance.count();
  const ticketNo = `GRV-2026-${String(count + 1).padStart(3, '0')}`;

  const grievance = await prisma.grievance.create({
    data: {
      ticketNo,
      plotId: input.plotId,
      submittedById: actor.userId,
      category: input.category,
      subject: input.subject,
      description: input.description,
      status: 'OPEN',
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
    afterValue: { ticketNo, plotId: input.plotId },
  });

  return grievance;
}

export async function updateGrievanceStatus(
  grievanceId: string,
  input: { status: string; resolutionNotes?: string },
  actor: { userId: string; email: string; role: Role; ipAddress?: string },
) {
  const existing = await prisma.grievance.findUnique({
    where: { id: grievanceId },
    include: { plot: true },
  });
  if (!existing) throw new DomainError(404, 'Grievance not found');

  const updated = await prisma.grievance.update({
    where: { id: grievanceId },
    data: {
      status: input.status,
      resolutionNotes: input.resolutionNotes ?? existing.resolutionNotes,
      assignedToId: actor.userId,
    },
  });

  await recordAudit({
    userId: actor.userId,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'GRIEVANCE_UPDATED',
    resourceType: 'Grievance',
    resourceId: grievanceId,
    ipAddress: actor.ipAddress,
    beforeValue: { status: existing.status },
    afterValue: { status: input.status },
  });

  await realtimeHub.broadcast({
    type: 'grievance.updated',
    plotId: existing.plotId,
    projectId: existing.plot.projectId,
    data: { grievanceId, ticketNo: existing.ticketNo, status: input.status },
  });

  return updated;
}

export async function exportPlotsCsv(actor: { userId: string; email: string; role: Role; ipAddress?: string }) {
  const plots = await listPlotsForUser({ userId: actor.userId, role: actor.role });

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

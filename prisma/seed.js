import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import * as OTPAuth from 'otpauth';
import {
  DEMO_REFERENCE_DATE,
  DEMO_SEED_NUMBER,
  createSeededRng,
  generateDemoDataset,
} from './demoDataGenerator.js';

let defaultPrisma = null;
function getDefaultPrisma() {
  if (!defaultPrisma) {
    defaultPrisma = new PrismaClient();
  }
  return defaultPrisma;
}

function getDevEncryptionKey() {
  const raw = process.env.FIELD_ENCRYPTION_KEY;
  if (raw && raw.length >= 32) {
    if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, 'hex');
    return crypto.createHash('sha256').update(raw).digest();
  }
  const dbUrl = process.env.DATABASE_URL || 'file:./dev.db';
  return crypto.createHash('sha256').update(`dev-preview-encryption:${dbUrl}`).digest();
}

function encryptField(plaintext, keyBuf) {
  if (!plaintext) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', keyBuf, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

async function createManyChunked(modelDelegate, rows, chunkSize = 50) {
  for (let i = 0; i < rows.length; i += chunkSize) {
    await modelDelegate.createMany({ data: rows.slice(i, i + chunkSize) });
  }
}

async function populateFreshDemoData(tx, { actor } = {}) {
  const demoPass =
    process.env.DEMO_SEED_PASSWORD ||
    (process.env.NODE_ENV === 'production'
      ? (() => {
          throw new Error('DEMO_SEED_PASSWORD environment variable is required when seeding in production');
        })()
      : `${crypto.randomBytes(16).toString('base64url')}!Aa1`);
  const passwordHash = await bcrypt.hash(demoPass, 10);
  const encKey = getDevEncryptionKey();
  const rng = createSeededRng(DEMO_SEED_NUMBER + 99);
  const dataset = generateDemoDataset(DEMO_SEED_NUMBER);

  const makeMfa = (label) => {
    const secret = new OTPAuth.Secret({ size: 20 });
    const recoveryCodes = [
      `REC-${label}-1101`,
      `REC-${label}-2202`,
      `REC-${label}-3303`,
      `REC-${label}-4404`,
    ];
    return {
      mfaSecretEnc: encryptField(secret.base32, encKey),
      mfaRecoveryHashes: recoveryCodes.map((c) => hashToken(c)),
    };
  };

  const adminMfa = makeMfa('ADM');
  const acqMfa = makeMfa('ACQ');
  const finMfa = makeMfa('FIN');

  const superAdminId = 'usr-super-admin';
  const acqOfficerId = 'usr-acq-officer';
  const surveyOfficerId = 'usr-survey-officer';
  const financeOfficerId = 'usr-finance-officer';
  const grievanceOfficerId = 'usr-grievance-officer';

  const staffUsers = [
    {
      id: superAdminId,
      email: 'admin@laportal.gov.in',
      name: 'Meenakshi Deshmukh',
      role: 'SUPER_ADMIN',
      passwordHash,
      phoneEnc: encryptField('+919845001122', encKey),
      phoneLast4: '1122',
      mfaEnabled: true,
      mfaSecretEnc: adminMfa.mfaSecretEnc,
      mfaRecoveryHashes: adminMfa.mfaRecoveryHashes,
      isDemo: true,
      emailVerified: true,
      phoneVerified: true,
      village: 'Bengaluru',
      taluk: 'Bengaluru North',
      district: 'Bengaluru Urban',
      districtScope: 'ALL',
      createdAt: new Date('2026-06-01T08:00:00.000Z'),
    },
    {
      id: acqOfficerId,
      email: 'cala.officer@laportal.gov.in',
      name: 'Rajeshwar Kulkarni',
      role: 'ACQUISITION_OFFICER',
      passwordHash,
      phoneEnc: encryptField('+919845003344', encKey),
      phoneLast4: '3344',
      mfaEnabled: true,
      mfaSecretEnc: acqMfa.mfaSecretEnc,
      mfaRecoveryHashes: acqMfa.mfaRecoveryHashes,
      isDemo: true,
      emailVerified: true,
      phoneVerified: true,
      village: 'Nelamangala',
      taluk: 'Nelamangala',
      district: 'Bengaluru Rural',
      districtScope: 'ALL',
      createdAt: new Date('2026-06-01T08:05:00.000Z'),
    },
    {
      id: surveyOfficerId,
      email: 'surveyor.kiran@laportal.gov.in',
      name: 'Kiran Gowda',
      role: 'SURVEY_OFFICER',
      passwordHash,
      phoneEnc: encryptField('+919845005566', encKey),
      phoneLast4: '5566',
      mfaEnabled: false,
      isDemo: true,
      emailVerified: true,
      phoneVerified: true,
      village: 'Tumakuru',
      taluk: 'Tumakuru',
      district: 'Tumakuru',
      districtScope: 'ALL',
      createdAt: new Date('2026-06-01T08:10:00.000Z'),
    },
    {
      id: financeOfficerId,
      email: 'finance.nair@laportal.gov.in',
      name: 'Ananya Nair',
      role: 'FINANCE_OFFICER',
      passwordHash,
      phoneEnc: encryptField('+919845007788', encKey),
      phoneLast4: '7788',
      mfaEnabled: true,
      mfaSecretEnc: finMfa.mfaSecretEnc,
      mfaRecoveryHashes: finMfa.mfaRecoveryHashes,
      isDemo: true,
      emailVerified: true,
      phoneVerified: true,
      village: 'Bengaluru',
      taluk: 'Bengaluru South',
      district: 'Bengaluru Urban',
      districtScope: 'ALL',
      createdAt: new Date('2026-06-01T08:15:00.000Z'),
    },
    {
      id: grievanceOfficerId,
      email: 'grievance.verma@laportal.gov.in',
      name: 'Sandeep Verma',
      role: 'GRIEVANCE_OFFICER',
      passwordHash,
      phoneEnc: encryptField('+919845009900', encKey),
      phoneLast4: '9900',
      mfaEnabled: false,
      isDemo: true,
      emailVerified: true,
      phoneVerified: true,
      village: 'Ramanagara',
      taluk: 'Ramanagara',
      district: 'Ramanagara',
      districtScope: 'ALL',
      createdAt: new Date('2026-06-01T08:20:00.000Z'),
    },
  ];

  const landownerUsers = dataset.landowners.map((lo, idx) => ({
    id: `usr-${lo.key}`,
    email: lo.email,
    name: lo.name,
    role: 'LANDOWNER',
    passwordHash,
    phoneEnc: encryptField(lo.phone, encKey),
    phoneLast4: lo.phoneLast4,
    aadhaarEnc: encryptField(lo.aadhaar, encKey),
    aadhaarLast4: lo.aadhaarLast4,
    bankAccountEnc: encryptField(lo.bankAccount, encKey),
    bankAccountLast4: lo.bankAccountLast4,
    ifscCode: lo.ifscCode,
    mfaEnabled: false,
    isDemo: true,
    emailVerified: true,
    phoneVerified: true,
    consentAcceptedAt: DEMO_REFERENCE_DATE,
    consentVersion: '1.0',
    village: lo.village,
    taluk: lo.taluk,
    district: lo.district,
    districtScope: 'ALL',
    createdAt: new Date(Date.UTC(2026, 5, 1 + (idx % 20), 9, 0, 0)),
  }));

  await createManyChunked(tx.user, [...staffUsers, ...landownerUsers], 25);

  const projectIdByCode = {};
  const projectRows = [];
  for (let idx = 0; idx < dataset.projects.length; idx++) {
    const p = dataset.projects[idx];
    const id = `proj-${String(idx + 1).padStart(2, '0')}`;
    projectIdByCode[p.code] = id;
    const row = {
      id,
      code: p.code,
      name: p.name,
      corridorType: p.corridorType,
      district: p.district,
      state: p.state,
      status: p.status,
      totalTargetAreaSqm: p.totalTargetAreaSqm,
      targetLandAcres: p.targetLandAcres,
      budgetInr: p.budgetInr,
      alignmentGeoJson: {
        type: 'LineString',
        coordinates: p.coordinates,
      },
      isDemo: false,
      createdAt: new Date('2026-06-15T06:00:00.000Z'),
    };
    projectRows.push(row);
    await tx.project.upsert({
      where: { code: p.code },
      update: {
        name: row.name,
        corridorType: row.corridorType,
        district: row.district,
        state: row.state,
        status: row.status,
        totalTargetAreaSqm: row.totalTargetAreaSqm,
        targetLandAcres: row.targetLandAcres,
        budgetInr: row.budgetInr,
        alignmentGeoJson: row.alignmentGeoJson,
      },
      create: row,
    });
  }

  const plotRows = [];
  const plotOwnerRows = [];
  const stageHistoryRows = [];
  const surveyRows = [];
  const compensationRows = [];
  const landRevenueRows = [];
  const externalRecordRows = [];
  const plotIdByCode = {};

  for (let i = 0; i < dataset.plots.length; i++) {
    const spec = dataset.plots[i];
    const plotId = `plt-${String(i + 1).padStart(3, '0')}`;
    plotIdByCode[spec.plotCode] = plotId;
    const projectId = projectIdByCode[spec.projectCode];

    const primaryOwnerEntry = spec.owners.find((o) => o.primary) || spec.owners[0];
    const primaryOwnerUserId = landownerUsers[primaryOwnerEntry.ownerIndex].id;

    plotRows.push({
      id: plotId,
      plotCode: spec.plotCode,
      projectId,
      ownerId: primaryOwnerUserId,
      district: spec.district,
      village: spec.village,
      taluk: spec.taluk,
      surveyNumber: spec.surveyNumber,
      subDivision: '',
      areaSqm: spec.areaSqm,
      areaAcres: spec.areaAcres,
      areaGuntas: spec.areaGuntas,
      areaInputUnit: 'ACRES',
      landType: spec.landType,
      soilType: spec.landType === 'AGRICULTURAL' ? 'Red Loam' : 'Urban Mixed',
      irrigationSource: spec.landType === 'AGRICULTURAL' ? 'Borewell' : 'Not Applicable',
      currentCrop: spec.landType === 'AGRICULTURAL' ? 'Ragi / Mulberry' : '',
      isDraft: false,
      isDemo: true,
      acquisitionStage: spec.acquisitionStage,
      statusLabel: spec.statusLabel,
      annualCropRevenueInr: spec.landType === 'AGRICULTURAL' ? Math.round(spec.areaAcres * 42000) : 0,
      marketValueInr: spec.marketValueInr,
      compensationAmountInr: spec.compensationAmountInr,
      compensationStatus: spec.compensationStatus,
      latitude: spec.latitude,
      longitude: spec.longitude,
      geometryGeoJson: spec.geometryGeoJson,
      assignedSurveyorId: surveyOfficerId,
      createdAt: spec.createdAt,
      updatedAt: spec.createdAt,
    });

    for (let oi = 0; oi < spec.owners.length; oi++) {
      const o = spec.owners[oi];
      const ownerUser = landownerUsers[o.ownerIndex];
      plotOwnerRows.push({
        id: `po-${plotId}-${oi + 1}`,
        plotId,
        userId: ownerUser.id,
        ownershipSharePct: o.pct,
        isPrimary: o.primary,
        khataReference: o.khata,
        createdAt: spec.createdAt,
      });

      const ownerAmount = Math.round((spec.compensationAmountInr * o.pct) / 100);
      const isPaid = spec.compensationStatus === 'DISBURSED';
      const isProcessed = spec.compensationStatus === 'SANCTIONED';
      const disbursedAt = isPaid
        ? new Date(Math.min(DEMO_REFERENCE_DATE.getTime(), spec.createdAt.getTime() + (8 + Math.floor(rng() * 14)) * 86400000))
        : null;

      compensationRows.push({
        id: `comp-${plotId}-${oi + 1}`,
        plotId,
        beneficiaryUserId: ownerUser.id,
        ownerId: ownerUser.id,
        amountInr: ownerAmount,
        pfmsRef:
          isPaid || isProcessed
            ? `PFMS-${spec.plotCode}-${ownerUser.id.slice(-3).toUpperCase()}`
            : null,
        paymentMode: spec.paymentMode,
        status: spec.compensationStatus,
        statusLabel: spec.compensationLabel,
        financialYear: spec.fy,
        disbursedAt,
        remarks: isPaid
          ? `DBT credited via ${spec.paymentMode}`
          : isProcessed
            ? 'Sanctioned; queued for PFMS disbursement batch'
            : spec.compensationStatus === 'DISPUTED'
              ? 'Payment delayed pending objection resolution'
              : 'Pending award approval',
        isDemo: true,
        createdAt: spec.createdAt,
        updatedAt: disbursedAt || spec.createdAt,
      });
    }

    stageHistoryRows.push({
      id: `stg-${plotId}-1`,
      plotId,
      fromStage: null,
      toStage: 'IDENTIFIED',
      changedById: acqOfficerId,
      remarks: `Parcel registered under ${spec.projectCode} schedule`,
      gazetteRef: `SO-${1000 + ((i * 37) % 8900)}/2026`,
      createdAt: spec.createdAt,
    });

    if (spec.acquisitionStage !== 'IDENTIFIED') {
      stageHistoryRows.push({
        id: `stg-${plotId}-2`,
        plotId,
        fromStage: 'IDENTIFIED',
        toStage: spec.acquisitionStage,
        changedById: acqOfficerId,
        remarks: `Status progressed to ${spec.statusLabel}`,
        gazetteRef: `SO-${2000 + ((i * 53) % 7900)}/2026`,
        createdAt: new Date(
          Math.min(DEMO_REFERENCE_DATE.getTime(), spec.createdAt.getTime() + 4 * 86400000),
        ),
      });
    }

    const submittedAt =
      spec.surveyStatus === 'ASSIGNED'
        ? null
        : new Date(Math.min(DEMO_REFERENCE_DATE.getTime(), spec.createdAt.getTime() + 3 * 86400000));
    const reviewedAt =
      spec.surveyStatus === 'APPROVED' || spec.surveyStatus === 'RETURNED'
        ? new Date(Math.min(DEMO_REFERENCE_DATE.getTime(), spec.createdAt.getTime() + 6 * 86400000))
        : null;

    surveyRows.push({
      id: `srv-${plotId}`,
      plotId,
      surveyorId: surveyOfficerId,
      status: spec.surveyStatus,
      measuredAreaSqm:
        spec.surveyStatus === 'ASSIGNED'
          ? null
          : Number((spec.areaSqm * (0.985 + rng() * 0.025)).toFixed(1)),
      boundaryMismatchPct:
        spec.surveyStatus === 'RETURNED'
          ? Number((3.2 + rng() * 2.5).toFixed(1))
          : spec.surveyStatus === 'ASSIGNED'
            ? null
            : Number((0.1 + rng() * 0.7).toFixed(1)),
      encroachmentNotes:
        spec.surveyStatus === 'RETURNED'
          ? 'Compound/bund boundary overlap detected; re-verification requested.'
          : spec.surveyStatus === 'ASSIGNED'
            ? null
            : 'Boundary pegs verified using ETS total station.',
      revisionNotes:
        spec.surveyStatus === 'RETURNED'
          ? 'Re-measure northern boundary offsets and attach signed tippan.'
          : null,
      submittedAt,
      reviewedById: reviewedAt ? acqOfficerId : null,
      reviewedAt,
      isDemo: true,
      createdAt: spec.createdAt,
      updatedAt: reviewedAt || submittedAt || spec.createdAt,
    });

    const baseRev = Math.round(spec.areaSqm * 0.45);
    const cess = Math.round(baseRev * 0.15);
    const hasArrears = i % 4 === 2 || spec.plotCode === 'PLT-103' || spec.plotCode === 'PLT-104';
    const revLandUse =
      spec.landType === 'AGRICULTURAL'
        ? i % 2 === 0
          ? 'IRRIGATED'
          : 'DRY_CROP'
        : spec.landType;

    landRevenueRows.push({
      id: `rev-${plotId}`,
      plotId,
      ownerId: primaryOwnerUserId,
      khataNo: spec.owners[0].khata,
      khasraNo: `KHASRA-${spec.plotCode.replace('PLT-', '')}`,
      surveyNo: spec.surveyNumber,
      rorRef: `ROR-KA-${spec.taluk.slice(0, 3).toUpperCase()}-${spec.plotCode}`,
      landUse: revLandUse,
      revenueAssessment: baseRev,
      cessAmount: cess,
      lastPaymentDate: hasArrears ? new Date('2025-03-18T10:00:00Z') : spec.createdAt,
      paymentHistory: [
        {
          financialYear: '2024-25',
          amountPaid: baseRev + cess,
          receiptNo: `RCT-24-${spec.plotCode}`,
          paidOn: '2025-03-18',
        },
        ...(hasArrears
          ? []
          : [
              {
                financialYear: spec.fy,
                amountPaid: baseRev + cess,
                receiptNo: `RCT-25-${spec.plotCode}`,
                paidOn: spec.createdAt.toISOString().slice(0, 10),
              },
            ]),
      ],
      arrears: hasArrears ? baseRev + cess : 0,
      financialYear: spec.fy,
      source: 'STATE_LAND_RECORDS',
      isSimulated: true,
      isDemo: true,
      createdAt: spec.createdAt,
      updatedAt: spec.createdAt,
    });

    if (i < 60) {
      externalRecordRows.push({
        id: `ext-${plotId}`,
        plotId,
        source: i % 2 === 0 ? 'BHOOMI_RASHI' : 'PFMS',
        externalRef: `${i % 2 === 0 ? 'BR-3G' : 'PFMS-BATCH'}-${spec.plotCode}`,
        isSimulated: true,
        fetchedAt: spec.createdAt,
        createdAt: spec.createdAt,
        payload: {
          notification3A: `SO-${1100 + i}(E)`,
          notification3D: `SO-${2800 + i}(E)`,
          calaStatus: spec.acquisitionStage,
          awardDeclared: ['AWARD_DECLARED', 'COMPENSATION_PAID', 'POSSESSION_TAKEN'].includes(spec.acquisitionStage),
        },
      });
    }
  }

  await createManyChunked(tx.plot, plotRows, 30);
  await createManyChunked(tx.plotOwner, plotOwnerRows, 50);
  await createManyChunked(tx.workflowStageHistory, stageHistoryRows, 50);
  await createManyChunked(tx.cadastralSurvey, surveyRows, 40);
  await createManyChunked(tx.compensationPayment, compensationRows, 40);
  await createManyChunked(tx.landRevenueRecord, landRevenueRows, 40);
  await createManyChunked(tx.externalLandRecord, externalRecordRows, 40);

  // Grievances (40)
  const grievanceRows = dataset.grievances.map((g, idx) => ({
    id: `grv-${String(idx + 1).padStart(3, '0')}`,
    ticketNo: g.ticketNo,
    plotId: plotIdByCode[g.plotCode],
    submittedById: landownerUsers[g.submitterIndex].id,
    ownerId: landownerUsers[g.submitterIndex].id,
    assignedToId: grievanceOfficerId,
    category: g.category,
    subCategory: g.subCategory,
    priority: g.priority,
    subject: g.subject,
    description: g.description,
    status: g.status,
    resolutionDays: g.resolutionDays,
    resolutionNotes: g.resolutionNotes,
    isDemo: true,
    createdAt: g.createdAt,
    updatedAt: g.resolutionDays
      ? new Date(Math.min(DEMO_REFERENCE_DATE.getTime(), g.createdAt.getTime() + g.resolutionDays * 86400000))
      : g.createdAt,
  }));
  await createManyChunked(tx.grievance, grievanceRows, 40);

  // Integration sources & monthly sync logs across 6 months
  const sources = [
    { code: 'BHOOMI_RASHI', displayName: 'Bhoomi Rashi (MoRTH)', mode: 'mock', lastStatus: 'HEALTHY' },
    { code: 'PFMS', displayName: 'PFMS (DBT Payments)', mode: 'mock', lastStatus: 'HEALTHY' },
    { code: 'STATE_LAND_RECORDS', displayName: 'State Land Records (RTC / Khata)', mode: 'mock', lastStatus: 'HEALTHY' },
    { code: 'BHUVAN', displayName: 'ISRO Bhuvan Geospatial', mode: 'mock', lastStatus: 'HEALTHY' },
    { code: 'DIGILOCKER', displayName: 'DigiLocker / API Setu', mode: 'mock', lastStatus: 'HEALTHY' },
    { code: 'EPROM', displayName: 'EPROM (Placeholder Adapter)', mode: 'mock', lastStatus: 'PLACEHOLDER' },
  ];

  await createManyChunked(
    tx.integrationSource,
    sources.map((s, idx) => ({
      id: `src-${idx + 1}`,
      code: s.code,
      displayName: s.displayName,
      mode: s.mode,
      isEnabled: true,
      lastStatus: s.lastStatus,
      lastSyncAt: new Date(DEMO_REFERENCE_DATE.getTime() - 10 * 60000),
      lastSuccessAt: new Date(DEMO_REFERENCE_DATE.getTime() - 10 * 60000),
    })),
    10,
  );

  const syncLogRows = [];
  for (let m = 0; m < 6; m++) {
    const syncMonthDate = new Date(Date.UTC(2026, 6 + m, 5 + (m % 3), 10, 30, 0));
    for (let si = 0; si < sources.length; si++) {
      const s = sources[si];
      syncLogRows.push({
        id: `synclog-${m}-${si}`,
        source: s.code,
        status: 'SUCCESS',
        recordsSynced: s.code === 'EPROM' ? 0 : 20 + m * 35 + si * 4,
        modeUsed: s.mode,
        startedAt: syncMonthDate,
        finishedAt: new Date(syncMonthDate.getTime() + 42000),
        createdAt: syncMonthDate,
      });
    }
  }
  await createManyChunked(tx.externalSyncLog, syncLogRows, 40);

  await createManyChunked(tx.auditLog, [
    {
      id: `aud-${Date.now()}-1`,
      userId: actor?.userId || superAdminId,
      actorEmail: actor?.email || 'admin@laportal.gov.in',
      actorRole: actor?.role || 'SUPER_ADMIN',
      action: actor ? 'DEMO_DATA_RESET' : 'SYSTEM_SEED_COMPLETED',
      resourceType: 'System',
      resourceId: 'demo-dataset',
      ipAddress: actor?.ipAddress || '127.0.0.1',
      userAgent: actor?.userAgent || 'prisma-seed',
      severity: actor ? 'WARNING' : 'INFO',
      afterValue: {
        projects: projectRows.length,
        landowners: landownerUsers.length,
        plots: plotRows.length,
        grievances: grievanceRows.length,
        seed: DEMO_SEED_NUMBER,
      },
      createdAt: new Date(),
    },
    {
      id: `aud-${Date.now()}-2`,
      userId: acqOfficerId,
      actorEmail: 'cala.officer@laportal.gov.in',
      actorRole: 'ACQUISITION_OFFICER',
      action: 'SURVEY_REVIEWED',
      resourceType: 'CadastralSurvey',
      resourceId: 'PLT-104',
      ipAddress: '127.0.0.1',
      userAgent: 'seed',
      severity: 'INFO',
      beforeValue: { status: 'SUBMITTED' },
      afterValue: { status: 'RETURNED' },
      createdAt: new Date('2026-11-22T11:15:00.000Z'),
    },
  ]);

  return {
    users: staffUsers.length + landownerUsers.length,
    landowners: landownerUsers.length,
    projects: projectRows.length,
    plots: plotRows.length,
    grievances: grievanceRows.length,
  };
}

export async function seedDatabase(prismaClient = getDefaultPrisma()) {
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED !== 'true') {
    throw new Error('Refusing to seed demo users in production without ALLOW_DEMO_SEED=true');
  }

  const existingUsers = await prismaClient.user.count();
  if (existingUsers > 0) {
    console.log('Seed skipped: database already contains users.');
    return;
  }

  const stats = await prismaClient.$transaction(async (tx) => populateFreshDemoData(tx));
  console.log(
    `Seed completed: ${stats.users} users (${stats.landowners} landowners), ${stats.projects} projects, ${stats.plots} plots, ${stats.grievances} grievances.`,
  );
}

/**
 * Resets all portal tables back to the fixed-seed demo dataset while preserving
 * the calling Super Admin's active session so they stay authenticated.
 * @param {{ preserveSessionId?: string; actor?: Record<string, unknown>; prismaClient?: any }} [options]
 */
export async function resetDemoDatabase({ preserveSessionId, actor, prismaClient = getDefaultPrisma() } = {}) {
  const existingSession = preserveSessionId
    ? await prismaClient.session.findUnique({ where: { id: preserveSessionId } })
    : null;

  const stats = await prismaClient.$transaction(async (tx) => {
    const legacyUserFilter = { OR: [{ isDemo: true }, { id: { startsWith: 'usr-' } }] };
    const legacyPlotFilter = {
      OR: [{ isDemo: true }, { id: { startsWith: 'plt-' } }, { id: { startsWith: 'plot-' } }, { owner: legacyUserFilter }],
    };
    await tx.plotDocument.deleteMany({
      where: { OR: [{ isDemo: true }, { owner: legacyUserFilter }, { plot: legacyPlotFilter }] },
    });
    await tx.externalLandRecord.deleteMany({ where: { plot: legacyPlotFilter } });
    await tx.landRevenueRecord.deleteMany({
      where: { OR: [{ isDemo: true }, { plot: legacyPlotFilter }] },
    });
    await tx.externalSyncLog.deleteMany();
    await tx.workflowStageHistory.deleteMany({
      where: { OR: [{ plot: legacyPlotFilter }, { changedBy: legacyUserFilter }] },
    });
    await tx.cadastralSurvey.deleteMany({
      where: { OR: [{ isDemo: true }, { plot: legacyPlotFilter }, { surveyor: legacyUserFilter }] },
    });
    await tx.compensationPayment.deleteMany({
      where: { OR: [{ isDemo: true }, { plot: legacyPlotFilter }, { beneficiary: legacyUserFilter }] },
    });
    await tx.grievance.deleteMany({
      where: { OR: [{ isDemo: true }, { plot: legacyPlotFilter }, { submittedBy: legacyUserFilter }] },
    });
    await tx.plotOwner.deleteMany({
      where: { OR: [{ plot: legacyPlotFilter }, { user: legacyUserFilter }] },
    });
    await tx.plot.deleteMany({ where: legacyPlotFilter });
    await tx.integrationSource.deleteMany();
    await tx.auditLog.deleteMany({ where: { user: legacyUserFilter } });
    await tx.securityEvent.deleteMany();
    await tx.verificationOtp.deleteMany();
    await tx.passwordResetToken.deleteMany({ where: { user: legacyUserFilter } });
    await tx.session.deleteMany({ where: { user: legacyUserFilter } });
    await tx.user.deleteMany({ where: legacyUserFilter });

    const populated = await populateFreshDemoData(tx, { actor });

    if (existingSession) {
      const preservedUser = await tx.user.findUnique({ where: { id: existingSession.userId } });
      if (preservedUser) {
        await tx.session.create({
          data: {
            id: existingSession.id,
            userId: existingSession.userId,
            csrfToken: existingSession.csrfToken,
            mfaVerified: existingSession.mfaVerified,
            ipAddress: existingSession.ipAddress,
            userAgent: existingSession.userAgent,
            expiresAt: existingSession.expiresAt,
            lastActivityAt: new Date(),
            createdAt: existingSession.createdAt,
          },
        });
      }
    }

    return populated;
  });

  return stats;
}

// Run when executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
  const cliPrisma = getDefaultPrisma();
  seedDatabase(cliPrisma)
    .then(async () => {
      await cliPrisma.$disconnect();
    })
    .catch(async (err) => {
      console.error('Seed failed:', err);
      await cliPrisma.$disconnect();
      process.exit(1);
    });
}

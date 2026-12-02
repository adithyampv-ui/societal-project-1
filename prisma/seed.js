import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import * as OTPAuth from 'otpauth';

const prisma = new PrismaClient();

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

function makePlotPolygon(lat, lng, dLat = 0.0014, dLng = 0.0018) {
  return {
    type: 'Polygon',
    coordinates: [
      [
        [Number((lng - dLng).toFixed(6)), Number((lat - dLat).toFixed(6))],
        [Number((lng + dLng).toFixed(6)), Number((lat - dLat).toFixed(6))],
        [Number((lng + dLng).toFixed(6)), Number((lat + dLat).toFixed(6))],
        [Number((lng - dLng).toFixed(6)), Number((lat + dLat).toFixed(6))],
        [Number((lng - dLng).toFixed(6)), Number((lat - dLat).toFixed(6))],
      ],
    ],
  };
}

export async function seedDatabase() {
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED !== 'true') {
    throw new Error('Refusing to seed demo users in production without ALLOW_DEMO_SEED=true');
  }

  const demoPass = process.env.DEMO_SEED_PASSWORD || 'Portal@2026!';
  const passwordHash = await bcrypt.hash(demoPass, 10);
  const encKey = getDevEncryptionKey();

  const existingUsers = await prisma.user.count();
  if (existingUsers > 0) {
    console.log('Seed skipped: database already contains users.');
    return;
  }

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

  const superAdmin = await prisma.user.create({
    data: {
      email: 'admin@laportal.gov.in',
      name: 'Meenakshi Deshmukh',
      role: 'SUPER_ADMIN',
      passwordHash,
      phoneEnc: encryptField('+919845001122', encKey),
      phoneLast4: '1122',
      mfaEnabled: true,
      mfaSecretEnc: adminMfa.mfaSecretEnc,
      mfaRecoveryHashes: adminMfa.mfaRecoveryHashes,
    },
  });

  const acqOfficer = await prisma.user.create({
    data: {
      email: 'cala.officer@laportal.gov.in',
      name: 'Rajeshwar Kulkarni',
      role: 'ACQUISITION_OFFICER',
      passwordHash,
      phoneEnc: encryptField('+919845003344', encKey),
      phoneLast4: '3344',
      mfaEnabled: true,
      mfaSecretEnc: acqMfa.mfaSecretEnc,
      mfaRecoveryHashes: acqMfa.mfaRecoveryHashes,
    },
  });

  const surveyOfficer = await prisma.user.create({
    data: {
      email: 'surveyor.kiran@laportal.gov.in',
      name: 'Kiran Gowda',
      role: 'SURVEY_OFFICER',
      passwordHash,
      phoneEnc: encryptField('+919845005566', encKey),
      phoneLast4: '5566',
      mfaEnabled: false,
    },
  });

  const financeOfficer = await prisma.user.create({
    data: {
      email: 'finance.nair@laportal.gov.in',
      name: 'Ananya Nair',
      role: 'FINANCE_OFFICER',
      passwordHash,
      phoneEnc: encryptField('+919845007788', encKey),
      phoneLast4: '7788',
      mfaEnabled: true,
      mfaSecretEnc: finMfa.mfaSecretEnc,
      mfaRecoveryHashes: finMfa.mfaRecoveryHashes,
    },
  });

  const grievanceOfficer = await prisma.user.create({
    data: {
      email: 'grievance.verma@laportal.gov.in',
      name: 'Sandeep Verma',
      role: 'GRIEVANCE_OFFICER',
      passwordHash,
      phoneEnc: encryptField('+919845009900', encKey),
      phoneLast4: '9900',
      mfaEnabled: false,
    },
  });

  const landowner1 = await prisma.user.create({
    data: {
      email: 'ramesh.patel@example.in',
      name: 'Ramesh Patel',
      role: 'LANDOWNER',
      passwordHash,
      phoneEnc: encryptField('+919900114321', encKey),
      phoneLast4: '4321',
      aadhaarEnc: encryptField('548912344321', encKey),
      aadhaarLast4: '4321',
      bankAccountEnc: encryptField('304599887766', encKey),
      bankAccountLast4: '7766',
      ifscCode: 'SBIN0004321',
      mfaEnabled: false,
    },
  });

  const landowner2 = await prisma.user.create({
    data: {
      email: 'lakshmi.devi@example.in',
      name: 'Lakshmi Devi',
      role: 'LANDOWNER',
      passwordHash,
      phoneEnc: encryptField('+919900228765', encKey),
      phoneLast4: '8765',
      aadhaarEnc: encryptField('671234568765', encKey),
      aadhaarLast4: '8765',
      bankAccountEnc: encryptField('501122334455', encKey),
      bankAccountLast4: '4455',
      ifscCode: 'CNRB0008765',
      mfaEnabled: false,
    },
  });

  // Projects with realistic alignment LineStrings near Bengaluru - Tumakuru & Mysuru corridors
  const projNH = await prisma.project.create({
    data: {
      code: 'NH-48-BYP',
      name: 'NH-48 Nelamangala–Tumakuru Six-Lane Bypass',
      corridorType: 'HIGHWAY',
      district: 'Bengaluru Rural',
      state: 'Karnataka',
      status: 'ACTIVE',
      totalTargetAreaSqm: 185000,
      alignmentGeoJson: {
        type: 'LineString',
        coordinates: [
          [77.386, 13.095],
          [77.372, 13.112],
          [77.358, 13.128],
          [77.341, 13.145],
          [77.326, 13.161],
        ],
      },
    },
  });

  const projRail = await prisma.project.create({
    data: {
      code: 'BLR-MYS-RR',
      name: 'Bengaluru–Mysuru High-Speed Rail Spur',
      corridorType: 'RAIL',
      district: 'Ramanagara',
      state: 'Karnataka',
      status: 'ACTIVE',
      totalTargetAreaSqm: 124000,
      alignmentGeoJson: {
        type: 'LineString',
        coordinates: [
          [77.272, 12.712],
          [77.288, 12.724],
          [77.305, 12.736],
          [77.321, 12.748],
        ],
      },
    },
  });

  const plotSpecs = [
    {
      plotCode: 'PLT-101',
      projectId: projNH.id,
      village: 'Nelamangala',
      taluk: 'Nelamangala',
      surveyNumber: 'Sy. 42/1A',
      areaSqm: 12400,
      landType: 'AGRICULTURAL',
      acquisitionStage: 'COMPENSATION_PAID',
      compensationAmountInr: 4850000,
      compensationStatus: 'DISBURSED',
      latitude: 13.099,
      longitude: 77.382,
      owners: [{ user: landowner1, pct: 70, primary: true, khata: 'KH-104/22' }, { user: landowner2, pct: 30, primary: false, khata: 'KH-104/23' }],
      surveyStatus: 'APPROVED',
      fy: '2025-26',
    },
    {
      plotCode: 'PLT-102',
      projectId: projNH.id,
      village: 'T. Begur',
      taluk: 'Nelamangala',
      surveyNumber: 'Sy. 88/3',
      areaSqm: 9800,
      landType: 'AGRICULTURAL',
      acquisitionStage: 'AWARD_DECLARED',
      compensationAmountInr: 3920000,
      compensationStatus: 'SANCTIONED',
      latitude: 13.114,
      longitude: 77.37,
      owners: [{ user: landowner1, pct: 100, primary: true, khata: 'KH-219/08' }],
      surveyStatus: 'APPROVED',
      fy: '2025-26',
    },
    {
      plotCode: 'PLT-103',
      projectId: projNH.id,
      village: 'Dabaspete',
      taluk: 'Nelamangala',
      surveyNumber: 'Sy. 115/2B',
      areaSqm: 15600,
      landType: 'RESIDENTIAL',
      acquisitionStage: 'SECTION_11_PRELIM',
      compensationAmountInr: 7200000,
      compensationStatus: 'PENDING',
      latitude: 13.129,
      longitude: 77.356,
      owners: [{ user: landowner2, pct: 100, primary: true, khata: 'KH-312/14' }],
      surveyStatus: 'SUBMITTED',
      fy: '2025-26',
    },
    {
      plotCode: 'PLT-104',
      projectId: projNH.id,
      village: 'Sompura',
      taluk: 'Nelamangala',
      surveyNumber: 'Sy. 19/4',
      areaSqm: 21000,
      landType: 'COMMERCIAL',
      acquisitionStage: 'SURVEY_COMPLETED',
      compensationAmountInr: 11400000,
      compensationStatus: 'SANCTIONED',
      latitude: 13.146,
      longitude: 77.34,
      owners: [{ user: landowner1, pct: 50, primary: true, khata: 'KH-401/02' }, { user: landowner2, pct: 50, primary: false, khata: 'KH-401/03' }],
      surveyStatus: 'RETURNED',
      fy: '2025-26',
    },
    {
      plotCode: 'PLT-105',
      projectId: projNH.id,
      village: 'Kyatsandra',
      taluk: 'Tumakuru',
      surveyNumber: 'Sy. 64/7',
      areaSqm: 8400,
      landType: 'BARREN',
      acquisitionStage: 'SECTION_4_NOTICE',
      compensationAmountInr: 1850000,
      compensationStatus: 'PENDING',
      latitude: 13.16,
      longitude: 77.327,
      owners: [{ user: landowner2, pct: 100, primary: true, khata: 'KH-515/19' }],
      surveyStatus: 'ASSIGNED',
      fy: '2025-26',
    },
    {
      plotCode: 'PLT-201',
      projectId: projRail.id,
      village: 'Bidadi',
      taluk: 'Ramanagara',
      surveyNumber: 'Sy. 12/1',
      areaSqm: 14200,
      landType: 'AGRICULTURAL',
      acquisitionStage: 'POSSESSION_TAKEN',
      compensationAmountInr: 6100000,
      compensationStatus: 'DISBURSED',
      latitude: 12.714,
      longitude: 77.274,
      owners: [{ user: landowner1, pct: 100, primary: true, khata: 'KH-701/11' }],
      surveyStatus: 'APPROVED',
      fy: '2024-25',
    },
    {
      plotCode: 'PLT-202',
      projectId: projRail.id,
      village: 'Kethaganahalli',
      taluk: 'Ramanagara',
      surveyNumber: 'Sy. 37/2',
      areaSqm: 11200,
      landType: 'AGRICULTURAL',
      acquisitionStage: 'AWARD_DECLARED',
      compensationAmountInr: 4480000,
      compensationStatus: 'DISPUTED',
      latitude: 12.725,
      longitude: 77.289,
      owners: [{ user: landowner2, pct: 100, primary: true, khata: 'KH-708/04' }],
      surveyStatus: 'SUBMITTED',
      fy: '2025-26',
    },
    {
      plotCode: 'PLT-203',
      projectId: projRail.id,
      village: 'Mayaganahalli',
      taluk: 'Ramanagara',
      surveyNumber: 'Sy. 91/5',
      areaSqm: 7600,
      landType: 'RESIDENTIAL',
      acquisitionStage: 'IDENTIFIED',
      compensationAmountInr: 3100000,
      compensationStatus: 'PENDING',
      latitude: 12.737,
      longitude: 77.306,
      owners: [{ user: landowner1, pct: 100, primary: true, khata: 'KH-719/27' }],
      surveyStatus: 'ASSIGNED',
      fy: '2025-26',
    },
  ];

  const createdPlots = [];
  for (const spec of plotSpecs) {
    const plot = await prisma.plot.create({
      data: {
        plotCode: spec.plotCode,
        projectId: spec.projectId,
        village: spec.village,
        taluk: spec.taluk,
        surveyNumber: spec.surveyNumber,
        areaSqm: spec.areaSqm,
        landType: spec.landType,
        acquisitionStage: spec.acquisitionStage,
        compensationAmountInr: spec.compensationAmountInr,
        compensationStatus: spec.compensationStatus,
        latitude: spec.latitude,
        longitude: spec.longitude,
        geometryGeoJson: makePlotPolygon(spec.latitude, spec.longitude),
        assignedSurveyorId: surveyOfficer.id,
      },
    });
    createdPlots.push({ plot, spec });

    for (const o of spec.owners) {
      await prisma.plotOwner.create({
        data: {
          plotId: plot.id,
          userId: o.user.id,
          ownershipSharePct: o.pct,
          isPrimary: o.primary,
          khataReference: o.khata,
        },
      });
    }

    await prisma.workflowStageHistory.create({
      data: {
        plotId: plot.id,
        fromStage: null,
        toStage: spec.acquisitionStage,
        changedById: acqOfficer.id,
        remarks: `Initial stage recorded under ${spec.projectId === projNH.id ? 'NHAI CALA' : 'Rail Corridor'} schedule`,
        gazetteRef: `SO-${Math.floor(1000 + Math.random() * 8999)}/2025`,
      },
    });

    await prisma.cadastralSurvey.create({
      data: {
        plotId: plot.id,
        surveyorId: surveyOfficer.id,
        status: spec.surveyStatus,
        measuredAreaSqm: spec.surveyStatus === 'ASSIGNED' ? null : Number((spec.areaSqm * 0.992).toFixed(1)),
        boundaryMismatchPct: spec.surveyStatus === 'RETURNED' ? 4.8 : spec.surveyStatus === 'ASSIGNED' ? null : 0.4,
        encroachmentNotes: spec.surveyStatus === 'RETURNED' ? 'North-east corner compound wall overlaps RoW by 1.4m; re-verify ETS pegs.' : 'Boundary pegs verified with ETS.',
        revisionNotes: spec.surveyStatus === 'RETURNED' ? 'Please re-measure northern bund and attach sketch offset.' : null,
        submittedAt: spec.surveyStatus === 'ASSIGNED' ? null : new Date(Date.now() - 3 * 86400000),
        reviewedById: spec.surveyStatus === 'APPROVED' || spec.surveyStatus === 'RETURNED' ? acqOfficer.id : null,
        reviewedAt: spec.surveyStatus === 'APPROVED' || spec.surveyStatus === 'RETURNED' ? new Date(Date.now() - 86400000) : null,
      },
    });

    for (const o of spec.owners) {
      const ownerAmount = Math.round((spec.compensationAmountInr * o.pct) / 100);
      await prisma.compensationPayment.create({
        data: {
          plotId: plot.id,
          beneficiaryUserId: o.user.id,
          amountInr: ownerAmount,
          pfmsRef: spec.compensationStatus === 'DISBURSED' ? `PFMS-${spec.plotCode}-${o.user.id.slice(-4).toUpperCase()}` : null,
          status: spec.compensationStatus,
          financialYear: spec.fy,
          disbursedAt: spec.compensationStatus === 'DISBURSED' ? new Date(Date.now() - 5 * 86400000) : null,
          remarks: spec.compensationStatus === 'DISBURSED' ? 'DBT credited via PFMS batch' : 'Pending sanction/disbursement cycle',
        },
      });
    }

    const baseRev = Math.round(spec.areaSqm * 0.45);
    const cess = Math.round(baseRev * 0.15);
    const hasArrears = spec.plotCode === 'PLT-103' || spec.plotCode === 'PLT-104' || spec.plotCode === 'PLT-202';
    await prisma.landRevenueRecord.create({
      data: {
        plotId: plot.id,
        khataNo: spec.owners[0].khata,
        khasraNo: `KHASRA-${spec.plotCode.replace('PLT-', '')}`,
        surveyNo: spec.surveyNumber,
        rorRef: `ROR-KA-${spec.taluk.slice(0, 3).toUpperCase()}-${spec.plotCode}`,
        landUse: spec.landType === 'AGRICULTURAL' ? 'IRRIGATED' : spec.landType,
        revenueAssessment: baseRev,
        cessAmount: cess,
        lastPaymentDate: hasArrears ? new Date('2024-03-18') : new Date('2025-11-12'),
        paymentHistory: [
          { financialYear: '2023-24', amountPaid: baseRev + cess, receiptNo: `RCT-23-${spec.plotCode}`, paidOn: '2024-03-18' },
          ...(hasArrears
            ? []
            : [{ financialYear: '2024-25', amountPaid: baseRev + cess, receiptNo: `RCT-24-${spec.plotCode}`, paidOn: '2025-11-12' }]),
        ],
        arrears: hasArrears ? baseRev + cess : 0,
        financialYear: spec.fy,
        source: 'STATE_LAND_RECORDS',
        isSimulated: true,
      },
    });
  }

  // Grievances
  await prisma.grievance.createMany({
    data: [
      {
        ticketNo: 'GRV-2026-001',
        plotId: createdPlots[3].plot.id,
        submittedById: landowner1.id,
        assignedToId: grievanceOfficer.id,
        category: 'SURVEY_BOUNDARY',
        subject: 'Request re-verification of northern boundary area',
        description: 'Measured area differs from 2021 RTC extent by 180 sqm near the irrigation bund.',
        status: 'UNDER_REVIEW',
      },
      {
        ticketNo: 'GRV-2026-002',
        plotId: createdPlots[6].plot.id,
        submittedById: landowner2.id,
        assignedToId: grievanceOfficer.id,
        category: 'COMPENSATION_AMOUNT',
        subject: 'Multiplier factor correction under RFCTLARR Schedule I',
        description: 'Plot lies within 5km of urban boundary; rural 1.0x multiplier applied instead of 1.5x.',
        status: 'OPEN',
      },
    ],
  });

  // Integration sources
  const sources = [
    { code: 'BHOOMI_RASHI', displayName: 'Bhoomi Rashi (MoRTH)', mode: 'mock', lastStatus: 'HEALTHY' },
    { code: 'PFMS', displayName: 'PFMS (DBT Payments)', mode: 'mock', lastStatus: 'HEALTHY' },
    { code: 'STATE_LAND_RECORDS', displayName: 'State Land Records (RTC / Khata)', mode: 'mock', lastStatus: 'HEALTHY' },
    { code: 'BHUVAN', displayName: 'ISRO Bhuvan Geospatial', mode: 'mock', lastStatus: 'HEALTHY' },
    { code: 'DIGILOCKER', displayName: 'DigiLocker / API Setu', mode: 'mock', lastStatus: 'HEALTHY' },
    { code: 'EPROM', displayName: 'EPROM (Placeholder Adapter)', mode: 'mock', lastStatus: 'PLACEHOLDER' },
  ];

  for (const s of sources) {
    await prisma.integrationSource.create({
      data: {
        code: s.code,
        displayName: s.displayName,
        mode: s.mode,
        isEnabled: true,
        lastStatus: s.lastStatus,
        lastSyncAt: new Date(Date.now() - 10 * 60000),
        lastSuccessAt: new Date(Date.now() - 10 * 60000),
      },
    });

    await prisma.externalSyncLog.create({
      data: {
        source: s.code,
        status: 'SUCCESS',
        recordsSynced: s.code === 'EPROM' ? 0 : createdPlots.length,
        modeUsed: s.mode,
        startedAt: new Date(Date.now() - 10 * 60000),
        finishedAt: new Date(Date.now() - 9 * 60000),
      },
    });
  }

  // Sample ExternalLandRecord entries
  for (const { plot } of createdPlots.slice(0, 4)) {
    await prisma.externalLandRecord.create({
      data: {
        plotId: plot.id,
        source: 'BHOOMI_RASHI',
        externalRef: `BR-3G-${plot.plotCode}`,
        isSimulated: true,
        payload: {
          notification3A: 'SO-1142(E)',
          notification3D: 'SO-2890(E)',
          calaStatus: plot.acquisitionStage,
          awardDeclared: ['AWARD_DECLARED', 'COMPENSATION_PAID', 'POSSESSION_TAKEN'].includes(plot.acquisitionStage),
        },
      },
    });
  }

  await prisma.auditLog.createMany({
    data: [
      {
        userId: superAdmin.id,
        actorEmail: superAdmin.email,
        actorRole: superAdmin.role,
        action: 'SYSTEM_SEED_COMPLETED',
        resourceType: 'System',
        resourceId: 'seed',
        ipAddress: '127.0.0.1',
        userAgent: 'prisma-seed',
        severity: 'INFO',
        afterValue: { projects: 2, plots: createdPlots.length },
      },
      {
        userId: acqOfficer.id,
        actorEmail: acqOfficer.email,
        actorRole: acqOfficer.role,
        action: 'SURVEY_REVIEWED',
        resourceType: 'CadastralSurvey',
        resourceId: 'PLT-104',
        ipAddress: '127.0.0.1',
        userAgent: 'seed',
        severity: 'INFO',
        beforeValue: { status: 'SUBMITTED' },
        afterValue: { status: 'RETURNED' },
      },
    ],
  });

  console.log('Seed completed: 7 users, 2 projects, 8 plots, 6 integration sources.');
}

// Run when executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
  seedDatabase()
    .then(async () => {
      await prisma.$disconnect();
    })
    .catch(async (err) => {
      console.error('Seed failed:', err);
      await prisma.$disconnect();
      process.exit(1);
    });
}

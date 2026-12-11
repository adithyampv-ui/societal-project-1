import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.DATABASE_URL || 'file:./dev.db';
process.env.ENABLE_SYNC_SCHEDULER = 'false';
process.env.DEMO_MODE = 'true';
process.env.DEMO_SEED_PASSWORD = process.env.DEMO_SEED_PASSWORD || 'TestRunnerPass@2026!';

import * as OTPAuth from 'otpauth';
import { app } from '../src/app.ts';
import { prisma } from '../src/config/prisma.ts';
import { decryptField, hashPassword } from '../src/utils/crypto.ts';
import { ensureLocalDatabase } from '../src/utils/bootstrapDb.ts';
import { resetDemoDatabase } from '../../prisma/seed.js';

const DEMO_PASS = process.env.DEMO_SEED_PASSWORD;

async function loginAs(email: string, password = DEMO_PASS) {
  const agent = request.agent(app);
  const loginRes = await agent.post('/api/auth/login').send({ email, password });
  assert.equal(loginRes.status, 200, `Login failed for ${email}: ${JSON.stringify(loginRes.body)}`);
  const csrfToken = loginRes.body.csrfToken as string;

  if (loginRes.body.mfaRequired) {
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    const secret = decryptField(user.mfaSecretEnc);
    assert.ok(secret, 'Privileged user must have encrypted MFA secret');
    const totp = new OTPAuth.TOTP({
      issuer: 'LandAcquisitionPortal',
      label: email,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(secret),
    });
    const mfaRes = await agent
      .post('/api/auth/mfa/verify')
      .set('X-CSRF-Token', csrfToken)
      .send({ code: totp.generate() });
    assert.equal(mfaRes.status, 200);
  }

  return { agent, csrfToken, user: loginRes.body.user };
}

before(async () => {
  await prisma.$connect();
  await ensureLocalDatabase();
  await resetDemoDatabase({ prismaClient: prisma });
});

after(async () => {
  await prisma.$disconnect();
});

test('Security: unauthenticated requests return 401 across protected endpoints', async () => {
  const endpoints = [
    '/api/dashboard',
    '/api/plots',
    '/api/geo/plots',
    '/api/land-revenue',
    '/api/integrations',
    '/api/audit-logs',
    '/api/users',
  ];
  for (const ep of endpoints) {
    const res = await request(app).get(ep);
    assert.equal(res.status, 401, `Expected 401 on ${ep}, got ${res.status}`);
  }
});

test('Security: privileged roles require MFA before accessing protected data', async () => {
  const agent = request.agent(app);
  const loginRes = await agent.post('/api/auth/login').send({
    email: 'admin@laportal.gov.in',
    password: DEMO_PASS,
  });
  assert.equal(loginRes.status, 200);
  assert.equal(loginRes.body.mfaRequired, true);

  const blocked = await agent.get('/api/dashboard');
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.code, 'MFA_REQUIRED');
});

test('RBAC & Permission Matrix: wrong roles receive 403 and PII is masked', async () => {
  const landowner = await loginAs('ramesh.patel@example.in');
  assert.equal(landowner.user.aadhaarMasked, 'XXXX-XXXX-4321');
  assert.equal(landowner.user.passwordHash, undefined);
  assert.equal(landowner.user.aadhaarEnc, undefined);

  assert.equal((await landowner.agent.get('/api/audit-logs')).status, 403);
  assert.equal((await landowner.agent.get('/api/users')).status, 403);
  assert.equal((await landowner.agent.get('/api/integrations')).status, 403);
  assert.equal((await landowner.agent.get('/api/plots/export')).status, 403);

  const surveyor = await loginAs('surveyor.kiran@laportal.gov.in');
  assert.equal((await surveyor.agent.get('/api/land-revenue')).status, 403);
  assert.equal((await surveyor.agent.get('/api/audit-logs')).status, 403);

  const finance = await loginAs('finance.nair@laportal.gov.in');
  assert.equal((await finance.agent.get('/api/audit-logs')).status, 403);
  assert.equal((await finance.agent.get('/api/land-revenue')).status, 200);
});

test('BR-16 IDOR protection: landowner sees only own plots on plots, geo, and land revenue endpoints', async () => {
  const ramesh = await loginAs('ramesh.patel@example.in');
  const lakshmiPlot = await prisma.plot.findUniqueOrThrow({ where: { plotCode: 'PLT-103' } });
  const rameshPlot = await prisma.plot.findUniqueOrThrow({ where: { plotCode: 'PLT-102' } });

  const plotsRes = await ramesh.agent.get('/api/plots');
  assert.equal(plotsRes.status, 200);
  const codes = plotsRes.body.plots.map((p: { plotCode: string }) => p.plotCode);
  assert.ok(codes.includes('PLT-102'));
  assert.ok(!codes.includes('PLT-103'));

  const geoRes = await ramesh.agent.get('/api/geo/plots');
  assert.equal(geoRes.status, 200);
  const geoCodes = geoRes.body.features.map((f: { properties: { plotCode: string } }) => f.properties.plotCode);
  assert.ok(!geoCodes.includes('PLT-103'));

  const revRes = await ramesh.agent.get('/api/land-revenue');
  assert.equal(revRes.status, 200);
  const revCodes = revRes.body.records.map((r: { plot: { plotCode: string } }) => r.plot.plotCode);
  assert.ok(!revCodes.includes('PLT-103'));

  // Direct object access to Lakshmi's plot must return 403
  assert.equal((await ramesh.agent.get(`/api/plots/${lakshmiPlot.id}`)).status, 403);
  assert.equal((await ramesh.agent.get(`/api/land-revenue/plots/${lakshmiPlot.id}`)).status, 403);
  assert.equal(
    (
      await ramesh.agent
        .post('/api/grievances')
        .set('X-CSRF-Token', ramesh.csrfToken)
        .send({
          plotId: lakshmiPlot.id,
          category: 'OTHER',
          subject: 'Unauthorized plot test',
          description: 'Attempting to file grievance on another owner plot.',
        })
    ).status,
    403,
  );

  // Own plot succeeds
  assert.equal((await ramesh.agent.get(`/api/plots/${rameshPlot.id}`)).status, 200);
  assert.equal((await ramesh.agent.get(`/api/land-revenue/plots/${rameshPlot.id}`)).status, 200);
});

test('CSRF protection & GeoJSON validation reject unsafe or malformed inputs', async () => {
  const admin = await loginAs('admin@laportal.gov.in');
  const plot = await prisma.plot.findUniqueOrThrow({ where: { plotCode: 'PLT-101' } });

  // Missing CSRF token
  const noCsrf = await admin.agent
    .patch(`/api/plots/${plot.id}/stage`)
    .send({ toStage: 'POSSESSION_TAKEN' });
  assert.equal(noCsrf.status, 403);

  // Malformed unclosed polygon
  const badGeo = await admin.agent
    .patch(`/api/geo/plots/${plot.id}/geometry`)
    .set('X-CSRF-Token', admin.csrfToken)
    .send({
      latitude: 13.099,
      longitude: 77.382,
      geometryGeoJson: {
        type: 'Polygon',
        coordinates: [
          [
            [77.38, 13.09],
            [77.39, 13.09],
            [77.39, 13.1],
            [77.38, 13.1],
          ],
        ],
      },
    });
  assert.equal(badGeo.status, 400);
});

test('Integration sync & CSV export record AuditLog and ExternalSyncLog entries', async () => {
  const admin = await loginAs('admin@laportal.gov.in');

  const syncRes = await admin.agent
    .post('/api/integrations/sync')
    .set('X-CSRF-Token', admin.csrfToken)
    .send({ source: 'STATE_LAND_RECORDS' });
  assert.equal(syncRes.status, 200);
  assert.equal(syncRes.body.logs[0].status, 'SUCCESS');
  assert.equal(syncRes.body.logs[0].modeUsed, 'mock');

  const csvRes = await admin.agent.get('/api/plots/export');
  assert.equal(csvRes.status, 200);
  assert.ok(csvRes.text.includes('PlotCode,ProjectCode'));

  const auditRes = await admin.agent.get('/api/audit-logs?action=DATA_EXPORTED');
  assert.equal(auditRes.status, 200);
  assert.ok(auditRes.body.logs.length >= 1);
});

test('Security: password reset token is single-use and invalidates sessions', async () => {
  const reqReset = await request(app)
    .post('/api/auth/forgot-password')
    .send({ email: 'grievance.verma@laportal.gov.in' });
  assert.equal(reqReset.status, 200);
  const token = reqReset.body.devPreviewResetToken as string;
  assert.ok(token);

  const confirm1 = await request(app)
    .post('/api/auth/reset-password')
    .send({ token, newPassword: 'NewStrong@2026!' });
  assert.equal(confirm1.status, 200);

  // Reusing same single-use token must fail
  const confirm2 = await request(app)
    .post('/api/auth/reset-password')
    .send({ token, newPassword: 'AnotherStrong@2026!' });
  assert.equal(confirm2.status, 400);

  // Restore original demo password so subsequent runs remain idempotent
  const restored = await loginAs('grievance.verma@laportal.gov.in', 'NewStrong@2026!');
  const restoreRes = await restored.agent
    .post('/api/auth/change-password')
    .set('X-CSRF-Token', restored.csrfToken)
    .send({ currentPassword: 'NewStrong@2026!', newPassword: DEMO_PASS });
  assert.equal(restoreRes.status, 200);
});

test('Survey & Compensation workflow updates state and enforces role permissions', async () => {
  const surveyor = await loginAs('surveyor.kiran@laportal.gov.in');
  const acq = await loginAs('cala.officer@laportal.gov.in');
  const finance = await loginAs('finance.nair@laportal.gov.in');

  const surveysRes = await surveyor.agent.get('/api/surveys');
  assert.equal(surveysRes.status, 200);
  const targetSurvey = surveysRes.body.surveys.find((s: { status: string }) => s.status === 'ASSIGNED');
  assert.ok(targetSurvey);

  // Landowner/Surveyor cannot review survey
  const forbiddenReview = await surveyor.agent
    .post(`/api/surveys/${targetSurvey.id}/review`)
    .set('X-CSRF-Token', surveyor.csrfToken)
    .send({ decision: 'APPROVED' });
  assert.equal(forbiddenReview.status, 403);

  const submitRes = await surveyor.agent
    .post(`/api/surveys/${targetSurvey.id}/submit`)
    .set('X-CSRF-Token', surveyor.csrfToken)
    .send({
      measuredAreaSqm: 8380,
      boundaryMismatchPct: 0.3,
      encroachmentNotes: 'ETS survey verified cleanly',
    });
  assert.equal(submitRes.status, 200);
  assert.equal(submitRes.body.survey.status, 'SUBMITTED');

  const reviewRes = await acq.agent
    .post(`/api/surveys/${targetSurvey.id}/review`)
    .set('X-CSRF-Token', acq.csrfToken)
    .send({ decision: 'APPROVED' });
  assert.equal(reviewRes.status, 200);
  assert.equal(reviewRes.body.survey.status, 'APPROVED');

  // Finance officer lists compensations
  const compRes = await finance.agent.get('/api/compensations');
  assert.equal(compRes.status, 200);
  assert.ok(compRes.body.compensations.length > 0);

  // Restore survey to ASSIGNED so seeded demo keeps all 4 states
  await prisma.cadastralSurvey.update({
    where: { id: targetSurvey.id },
    data: { status: 'ASSIGNED', measuredAreaSqm: null, boundaryMismatchPct: null, submittedAt: null, reviewedById: null, reviewedAt: null },
  });
});

test('Security: rate limit triggers on repeated password reset requests', async () => {
  let got429 = false;
  for (let i = 0; i < 12; i++) {
    const res = await request(app).post('/api/auth/forgot-password').send({ email: 'nobody@example.in' });
    if (res.status === 429) {
      got429 = true;
      break;
    }
  }
  assert.equal(got429, true, 'Expected rate limiter to return 429');
});

test('Landowner (Ramesh) can add a land plot with documents/coords and it propagates to Survey Officer, Super Admin, and Grievances', async () => {
  const ramesh = await loginAs('ramesh.patel@example.in');
  const surveyor = await loginAs('surveyor.kiran@laportal.gov.in');
  const admin = await loginAs('admin@laportal.gov.in');

  const beforeRamesh = await ramesh.agent.get('/api/dashboard');
  const beforeAdmin = await admin.agent.get('/api/dashboard');
  const beforeSurveyor = await surveyor.agent.get('/api/dashboard');
  assert.equal(beforeRamesh.status, 200);
  assert.equal(beforeAdmin.status, 200);
  assert.equal(beforeSurveyor.status, 200);

  const createRes = await ramesh.agent
    .post('/api/plots')
    .set('X-CSRF-Token', ramesh.csrfToken)
    .send({
      district: 'Bengaluru Rural',
      taluk: 'Nelamangala',
      village: 'T. Begur',
      surveyNumber: '198/4B',
      areaAcres: 2.5,
      landType: 'AGRICULTURAL',
      ownershipSharePct: 100,
      annualCropRevenueInr: 220000,
      latitude: 13.1125,
      longitude: 77.3725,
      documents: [
        {
          name: 'rtc-pahani-198-4B.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 245760,
          category: 'RTC / Title Deed',
        },
      ],
    });
  assert.equal(createRes.status, 201, `Create plot failed: ${JSON.stringify(createRes.body)}`);
  const createdPlot = createRes.body.plot;
  assert.ok(createdPlot.plotCode.startsWith('PLT-'));
  assert.equal(createdPlot.statusLabel, 'Submitted');
  assert.equal(createdPlot.district, 'Bengaluru Rural');
  assert.equal(createdPlot.village, 'T. Begur');

  // Appears in Ramesh's dashboard KPIs & plot list
  const afterRamesh = await ramesh.agent.get('/api/dashboard');
  assert.equal(afterRamesh.body.kpis.plotCount, beforeRamesh.body.kpis.plotCount + 1);
  assert.ok(afterRamesh.body.kpis.totalMarketValueInr > beforeRamesh.body.kpis.totalMarketValueInr);
  assert.ok(afterRamesh.body.kpis.expectedCompensationInr > beforeRamesh.body.kpis.expectedCompensationInr);
  assert.ok(afterRamesh.body.plots.some((p: { id: string }) => p.id === createdPlot.id));

  // Appears in Survey Officer's pending queue
  const afterSurveyor = await surveyor.agent.get('/api/dashboard');
  assert.equal(afterSurveyor.body.kpis.pendingSurveys, beforeSurveyor.body.kpis.pendingSurveys + 1);
  assert.ok(
    afterSurveyor.body.surveys.some(
      (s: { plotId: string; status: string }) => s.plotId === createdPlot.id && s.status === 'ASSIGNED',
    ),
  );

  // Appears in Super Admin's total counters
  const afterAdmin = await admin.agent.get('/api/dashboard');
  assert.equal(afterAdmin.body.kpis.plotCount, beforeAdmin.body.kpis.plotCount + 1);

  // Ramesh raises a grievance on the newly added plot
  const grvRes = await ramesh.agent
    .post('/api/grievances')
    .set('X-CSRF-Token', ramesh.csrfToken)
    .send({
      plotId: createdPlot.id,
      category: 'SURVEY_BOUNDARY',
      priority: 'HIGH',
      subject: 'East boundary peg alignment check',
      description: 'Requesting field surveyor to verify eastern bund marker before Section 4 notice.',
    });
  assert.equal(grvRes.status, 201, `Create grievance failed: ${JSON.stringify(grvRes.body)}`);
  assert.equal(grvRes.body.grievance.plotId, createdPlot.id);
  assert.equal(grvRes.body.grievance.status, 'OPEN');
  assert.equal(grvRes.body.grievance.priority, 'HIGH');
});

test('Super Admin can reset demo data with session preserved and dashboard shows 250 plots / Ramesh 4 plots', async () => {
  const landowner = await loginAs('ramesh.patel@example.in');
  const forbidden = await landowner.agent
    .post('/api/admin/reset-demo')
    .set('X-CSRF-Token', landowner.csrfToken);
  assert.equal(forbidden.status, 403);

  const admin = await loginAs('admin@laportal.gov.in');
  const noCsrf = await admin.agent.post('/api/admin/reset-demo');
  assert.equal(noCsrf.status, 403);

  const resetRes = await admin.agent
    .post('/api/admin/reset-demo')
    .set('X-CSRF-Token', admin.csrfToken);
  assert.equal(resetRes.status, 200);
  assert.equal(resetRes.body.ok, true);
  assert.equal(resetRes.body.stats.landowners, 60);
  assert.equal(resetRes.body.stats.projects, 4);
  assert.equal(resetRes.body.stats.plots, 250);
  assert.equal(resetRes.body.stats.grievances, 40);

  // Calling Super Admin session remains active
  const dashRes = await admin.agent.get('/api/dashboard');
  assert.equal(dashRes.status, 200);
  assert.equal(dashRes.body.kpis.plotCount, 250);
  assert.equal(dashRes.body.kpis.projectCount, 4);
  assert.equal(dashRes.body.charts.monthlyTrends.length, 6);
  const monthlyPlots = dashRes.body.charts.monthlyTrends.map((m: { plotsAdded: number }) => m.plotsAdded);
  assert.ok(new Set(monthlyPlots).size >= 5);

  // Re-login as Ramesh and verify exactly 4 plots in 4 different stages
  const ramesh = await loginAs('ramesh.patel@example.in');
  const rameshDash = await ramesh.agent.get('/api/dashboard');
  assert.equal(rameshDash.status, 200);
  assert.equal(rameshDash.body.kpis.plotCount, 4);
  assert.equal(
    new Set(rameshDash.body.plots.map((p: { acquisitionStage: string }) => p.acquisitionStage)).size,
    4,
  );
});

const TEST12_EMAILS = ['usera@example.in', 'userb@example.in', 'real.admin@laportal.gov.in', 'tumakuru.cala@laportal.gov.in'];

async function cleanupTest12Records() {
  const testUsers = await prisma.user.findMany({ where: { email: { in: TEST12_EMAILS } }, select: { id: true } });
  const testUserIds = testUsers.map((u) => u.id);
  if (testUserIds.length > 0) {
    await prisma.plotDocument.deleteMany({ where: { ownerId: { in: testUserIds } } });
    await prisma.grievance.deleteMany({ where: { submittedById: { in: testUserIds } } });
    await prisma.workflowStageHistory.deleteMany({ where: { changedById: { in: testUserIds } } });
    await prisma.cadastralSurvey.deleteMany({ where: { surveyorId: { in: testUserIds } } });
    await prisma.compensationPayment.deleteMany({ where: { beneficiaryUserId: { in: testUserIds } } });
    await prisma.plotOwner.deleteMany({ where: { userId: { in: testUserIds } } });
    await prisma.plot.deleteMany({ where: { ownerId: { in: testUserIds } } });
    await prisma.user.deleteMany({ where: { id: { in: testUserIds } } });
  }
}

test('Security & Isolation: self-registration forces LANDOWNER, requires OTP, isolates real users from demo data, and blocks IDOR/post-notice edits', async () => {
  // Clean up any leftover test records
  await cleanupTest12Records();

  // 1. Self-registration strictly forbids choosing officer roles or skipping consent
  const elevateRes = await request(app).post('/api/auth/register').send({
    name: 'Attacker User',
    mobile: '9876543210',
    email: 'usera@example.in',
    password: 'RealUser@2026!',
    confirmPassword: 'RealUser@2026!',
    district: 'Bengaluru Rural',
    consentAccepted: true,
    role: 'SUPER_ADMIN',
  });
  assert.equal(elevateRes.status, 403);

  const noConsent = await request(app).post('/api/auth/register').send({
    name: 'User A',
    mobile: '9876543210',
    email: 'usera@example.in',
    password: 'RealUser@2026!',
    confirmPassword: 'RealUser@2026!',
    district: 'Bengaluru Rural',
    consentAccepted: false,
  });
  assert.equal(noConsent.status, 400);

  // 2. Register User A & enforce OTP verification before password login
  const regA = await request(app).post('/api/auth/register').send({
    name: 'User A Citizen',
    mobile: '9876543211',
    email: 'usera@example.in',
    password: 'RealUser@2026!',
    confirmPassword: 'RealUser@2026!',
    district: 'Bengaluru Rural',
    consentAccepted: true,
    otpChannel: 'EMAIL',
  });
  assert.equal(regA.status, 201);
  assert.equal(regA.body.verificationRequired, true);
  assert.ok(regA.body.devPreviewOtp);

  const blockedUnverified = await request(app).post('/api/auth/login').send({
    email: 'usera@example.in',
    password: 'RealUser@2026!',
  });
  assert.equal(blockedUnverified.status, 403);
  assert.equal(blockedUnverified.body.code, 'OTP_VERIFICATION_REQUIRED');

  const agentA = request.agent(app);
  const verifyA = await agentA.post('/api/auth/verify-otp').send({
    email: 'usera@example.in',
    otp: regA.body.devPreviewOtp,
  });
  assert.equal(verifyA.status, 200);
  assert.equal(verifyA.body.user.role, 'LANDOWNER');
  assert.equal(verifyA.body.user.isDemo, false);
  const csrfA = verifyA.body.csrfToken as string;

  // 3. New real user must see 0 demo plots / grievances / compensations
  const dashA = await agentA.get('/api/dashboard');
  assert.equal(dashA.status, 200);
  assert.equal(dashA.body.kpis.plotCount, 0);
  assert.equal(dashA.body.kpis.openGrievances, 0);

  // Landowners cannot create officer accounts via /api/users
  const forbiddenStaffCreate = await agentA
    .post('/api/users')
    .set('X-CSRF-Token', csrfA)
    .send({
      name: 'Fake Officer',
      email: 'fake.officer@laportal.gov.in',
      role: 'SURVEY_OFFICER',
      district: 'Bengaluru Rural',
      password: 'OfficerPass@2026!',
    });
  assert.equal(forbiddenStaffCreate.status, 403);

  // 4. Reject invalid document mime / bad magic bytes, accept valid PDF <= 5MB
  const badUpload = await agentA
    .post('/api/plots')
    .set('X-CSRF-Token', csrfA)
    .send({
      mode: 'DRAFT',
      district: 'Bengaluru Rural',
      taluk: 'Nelamangala',
      village: 'T. Begur',
      surveyNumber: '77/1',
      areaValue: 40,
      areaUnit: 'GUNTAS',
      landType: 'AGRICULTURAL',
      ownershipSharePct: 100,
      annualCropRevenueInr: 120000,
      latitude: 13.112,
      longitude: 77.372,
      documents: [
        {
          name: 'malicious.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 120,
          docType: 'RTC_PAHANI',
          contentBase64: Buffer.from('NOT-A-PDF-HEADER').toString('base64'),
        },
      ],
    });
  assert.equal(badUpload.status, 400);

  const validPdfBase64 = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n').toString('base64');
  const draftRes = await agentA
    .post('/api/plots')
    .set('X-CSRF-Token', csrfA)
    .send({
      mode: 'DRAFT',
      district: 'Bengaluru Rural',
      taluk: 'Nelamangala',
      village: 'T. Begur',
      surveyNumber: '77/1',
      subDivision: 'A',
      areaValue: 40,
      areaUnit: 'GUNTAS',
      landType: 'AGRICULTURAL',
      soilType: 'Red Loam',
      irrigationSource: 'Borewell',
      currentCrop: 'Ragi',
      ownershipSharePct: 100,
      annualCropRevenueInr: 120000,
      hasLoan: true,
      loanBank: 'SBI',
      loanAmountInr: 150000,
      latitude: 13.112,
      longitude: 77.372,
      documents: [
        {
          name: 'rtc-77-1.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 64,
          docType: 'RTC_PAHANI',
          contentBase64: validPdfBase64,
        },
      ],
    });
  assert.equal(draftRes.status, 201, `Draft create failed: ${JSON.stringify(draftRes.body)}`);
  const plotA = draftRes.body.plot;
  assert.equal(plotA.isDraft, true);
  assert.equal(plotA.areaAcres, 1);
  const docAId = plotA.plotDocuments[0].id as string;

  // Duplicate survey check warns on same village + surveyNumber
  const dupRes = await agentA.get('/api/plots/check-duplicate?village=T.%20Begur&surveyNumber=77%2F1');
  assert.equal(dupRes.status, 200);
  assert.equal(dupRes.body.duplicate, true);

  // User A can download their own PDF record and uploaded document
  const docDlA = await agentA.get(`/api/documents/${docAId}`);
  assert.equal(docDlA.status, 200);
  const recordPdfRes = await agentA.get('/api/plots/my-record.pdf');
  assert.equal(recordPdfRes.status, 200);
  assert.ok(recordPdfRes.headers['content-type'].includes('application/pdf'));

  // 5. Register User B with email-only (no mobile required for EMAIL OTP) -> verify -> sign back in with password
  const regB = await request(app).post('/api/auth/register').send({
    name: 'User B Citizen',
    email: 'userb@example.in',
    password: 'RealUser@2026!',
    confirmPassword: 'RealUser@2026!',
    district: 'Tumakuru',
    consentAccepted: true,
    otpChannel: 'EMAIL',
  });
  assert.equal(regB.status, 201);
  const agentB = request.agent(app);
  const verifyB = await agentB.post('/api/auth/verify-otp').send({
    email: 'userb@example.in',
    otp: regB.body.devPreviewOtp,
  });
  assert.equal(verifyB.status, 200);
  await agentB.post('/api/auth/logout').set('X-CSRF-Token', verifyB.body.csrfToken);
  const reloginB = await agentB.post('/api/auth/login').send({
    email: 'userb@example.in',
    password: 'RealUser@2026!',
  });
  assert.equal(reloginB.status, 200);
  const csrfB = reloginB.body.csrfToken as string;

  assert.equal((await agentB.get(`/api/plots/${plotA.id}`)).status, 403);
  assert.equal(
    (
      await agentB
        .patch(`/api/plots/${plotA.id}`)
        .set('X-CSRF-Token', csrfB)
        .send({
          mode: 'SUBMIT',
          district: 'Bengaluru Rural',
          taluk: 'Nelamangala',
          village: 'T. Begur',
          surveyNumber: '77/1',
          areaValue: 2,
          areaUnit: 'ACRES',
          landType: 'AGRICULTURAL',
          ownershipSharePct: 100,
          annualCropRevenueInr: 0,
          latitude: 13.112,
          longitude: 77.372,
        })
    ).status,
    403,
  );
  assert.equal((await agentB.delete(`/api/plots/${plotA.id}`).set('X-CSRF-Token', csrfB)).status, 403);
  assert.equal((await agentB.get(`/api/documents/${docAId}`)).status, 403);

  // User A submits the Draft -> editable while Submitted
  const submitDraft = await agentA
    .patch(`/api/plots/${plotA.id}`)
    .set('X-CSRF-Token', csrfA)
    .send({
      mode: 'SUBMIT',
      district: 'Bengaluru Rural',
      taluk: 'Nelamangala',
      village: 'T. Begur',
      surveyNumber: '77/1',
      subDivision: 'A',
      areaValue: 1.5,
      areaUnit: 'ACRES',
      landType: 'AGRICULTURAL',
      ownershipSharePct: 100,
      annualCropRevenueInr: 140000,
      latitude: 13.112,
      longitude: 77.372,
    });
  assert.equal(submitDraft.status, 200);
  assert.equal(submitDraft.body.plot.isDraft, false);
  assert.equal(submitDraft.body.plot.statusLabel, 'Submitted');

  // 6. Real Super Admin creates a Tumakuru-scoped CALA Officer; district scoping blocks Bengaluru Rural plot
  const realAdminSecret = new OTPAuth.Secret({ size: 20 });
  const { encryptField } = await import('../src/utils/crypto.ts');
  await prisma.user.create({
    data: {
      email: 'real.admin@laportal.gov.in',
      name: 'Real State Admin',
      role: 'SUPER_ADMIN',
      isDemo: false,
      isActive: true,
      emailVerified: true,
      phoneVerified: true,
      mfaEnabled: true,
      mfaSecretEnc: encryptField(realAdminSecret.base32),
      district: 'Bengaluru Urban',
      districtScope: 'ALL',
      passwordHash: await hashPassword('RealAdmin@2026!'),
    },
  });
  const realAdmin = await loginAs('real.admin@laportal.gov.in', 'RealAdmin@2026!');

  const staffCreateRes = await realAdmin.agent
    .post('/api/users')
    .set('X-CSRF-Token', realAdmin.csrfToken)
    .send({
      name: 'Tumakuru Officer',
      email: 'tumakuru.cala@laportal.gov.in',
      role: 'ACQUISITION_OFFICER',
      district: 'Tumakuru',
      districtScope: 'Tumakuru',
      password: 'RealOfficer@2026!',
    });
  assert.equal(staffCreateRes.status, 201);

  // Tumakuru officer logs in with password, completes first-time inline MFA setup, and gets 403 on Bengaluru Rural User A's plot
  const tmAgent = request.agent(app);
  const tmLogin = await tmAgent.post('/api/auth/login').send({
    email: 'tumakuru.cala@laportal.gov.in',
    password: 'RealOfficer@2026!',
  });
  assert.equal(tmLogin.status, 200);
  assert.equal(tmLogin.body.mfaRequired, true);
  assert.equal(tmLogin.body.mfaEnrolled, false);
  const tmCsrf = tmLogin.body.csrfToken as string;
  const tmSetup = await tmAgent.post('/api/auth/mfa/setup').set('X-CSRF-Token', tmCsrf);
  assert.equal(tmSetup.status, 200);
  assert.ok(tmSetup.body.secretBase32);
  const tmTotp = new OTPAuth.TOTP({
    issuer: 'LandAcquisitionPortal',
    label: 'tumakuru.cala@laportal.gov.in',
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(tmSetup.body.secretBase32),
  });
  const tmMfaVerify = await tmAgent
    .post('/api/auth/mfa/verify')
    .set('X-CSRF-Token', tmCsrf)
    .send({ code: tmTotp.generate() });
  assert.equal(tmMfaVerify.status, 200);
  assert.equal((await tmAgent.get(`/api/plots/${plotA.id}`)).status, 403);

  const advanceRes = await realAdmin.agent
    .patch(`/api/plots/${plotA.id}/stage`)
    .set('X-CSRF-Token', realAdmin.csrfToken)
    .send({ toStage: 'SECTION_4_NOTICE', remarks: 'Preliminary Section 4 gazette issued' });
  assert.equal(advanceRes.status, 200);

  // 7. After notification, User A is blocked from editing or deleting plotA, but can file a grievance
  const lockedEdit = await agentA
    .patch(`/api/plots/${plotA.id}`)
    .set('X-CSRF-Token', csrfA)
    .send({
      mode: 'SUBMIT',
      district: 'Bengaluru Rural',
      taluk: 'Nelamangala',
      village: 'T. Begur',
      surveyNumber: '77/1',
      areaValue: 2,
      areaUnit: 'ACRES',
      landType: 'AGRICULTURAL',
      ownershipSharePct: 100,
      annualCropRevenueInr: 140000,
      latitude: 13.112,
      longitude: 77.372,
    });
  assert.equal(lockedEdit.status, 403);

  const lockedDelete = await agentA.delete(`/api/plots/${plotA.id}`).set('X-CSRF-Token', csrfA);
  assert.equal(lockedDelete.status, 403);

  const grvLocked = await agentA
    .post('/api/grievances')
    .set('X-CSRF-Token', csrfA)
    .send({
      plotId: plotA.id,
      category: 'COMPENSATION_AMOUNT',
      subject: 'Section 4 area correction request',
      description: 'Parcel boundary requires minor correction post notification.',
    });
  assert.equal(grvLocked.status, 201);

  // User A can still delete an un-notified Draft parcel
  const deletableDraft = await agentA
    .post('/api/plots')
    .set('X-CSRF-Token', csrfA)
    .send({
      mode: 'DRAFT',
      district: 'Bengaluru Rural',
      taluk: 'Nelamangala',
      village: 'Sompura',
      surveyNumber: '88/3',
      areaValue: 1,
      areaUnit: 'ACRES',
      landType: 'BARREN',
      ownershipSharePct: 100,
      annualCropRevenueInr: 0,
      latitude: 13.161,
      longitude: 77.326,
    });
  assert.equal(deletableDraft.status, 201);
  const delOk = await agentA.delete(`/api/plots/${deletableDraft.body.plot.id}`).set('X-CSRF-Token', csrfA);
  assert.equal(delOk.status, 200);

  // Clean up test accounts & test-created plots so dev.db stays clean
  await cleanupTest12Records();
});

test('Officer Actions end-to-end: Survey, Acquisition, Finance, and Grievance updates reflect on Super Admin Recent Activity feed and enforce RBAC', async () => {
  const surveyor = await loginAs('surveyor.kiran@laportal.gov.in');
  const acq = await loginAs('cala.officer@laportal.gov.in');
  const finance = await loginAs('finance.nair@laportal.gov.in');
  const grievanceOfficer = await loginAs('grievance.verma@laportal.gov.in');
  const admin = await loginAs('admin@laportal.gov.in');

  const initialAdminDash = await admin.agent.get('/api/dashboard');
  assert.equal(initialAdminDash.status, 200);
  const initialDisbursed = initialAdminDash.body.kpis.compensation.disbursedInr as number;

  // 1. Survey Officer: flag MISMATCH_FOUND, then verify & mark SURVEYED
  const surveyDash = await surveyor.agent.get('/api/dashboard');
  const pendingSurvey = surveyDash.body.surveys.find(
    (s: { status: string; plotId: string }) => s.status === 'ASSIGNED' || s.status === 'RETURNED',
  );
  assert.ok(pendingSurvey, 'Expected a pending survey for surveyor');
  const targetPlotId = pendingSurvey.plotId as string;

  const mismatchRes = await surveyor.agent
    .post(`/api/surveys/${pendingSurvey.id}/submit`)
    .set('X-CSRF-Token', surveyor.csrfToken)
    .send({
      measuredAreaSqm: 7900,
      boundaryMismatchPct: 4.8,
      encroachmentNotes: 'Southern bund shifted by 3 meters into adjoining survey parcel',
      areaVerified: false,
      boundaryVerified: false,
      outcome: 'MISMATCH_FOUND',
    });
  assert.equal(mismatchRes.status, 200);
  assert.equal(mismatchRes.body.survey.status, 'MISMATCH_FOUND');

  const surveyedRes = await surveyor.agent
    .post(`/api/surveys/${pendingSurvey.id}/submit`)
    .set('X-CSRF-Token', surveyor.csrfToken)
    .send({
      measuredAreaSqm: 8100,
      boundaryMismatchPct: 0.2,
      encroachmentNotes: 'ETS survey re-verified and pegs aligned',
      areaVerified: true,
      boundaryVerified: true,
      outcome: 'SURVEYED',
    });
  assert.equal(surveyedRes.status, 200);
  assert.equal(surveyedRes.body.survey.status, 'SUBMITTED');

  // 2. Acquisition Officer: issue notice, link plot to another project, approve acquisition
  const acqProjectsRes = await acq.agent.get('/api/projects');
  assert.equal(acqProjectsRes.status, 200);
  assert.ok(acqProjectsRes.body.projects.length >= 2);
  const plotBeforeAcq = await acq.agent.get(`/api/plots/${targetPlotId}`);
  const altProject = acqProjectsRes.body.projects.find(
    (p: { id: string }) => p.id !== plotBeforeAcq.body.plot.projectId,
  );
  assert.ok(altProject);

  // Finance officer cannot link plot to project
  assert.equal(
    (
      await finance.agent
        .patch(`/api/plots/${targetPlotId}/project`)
        .set('X-CSRF-Token', finance.csrfToken)
        .send({ projectId: altProject.id })
    ).status,
    403,
  );

  const linkRes = await acq.agent
    .patch(`/api/plots/${targetPlotId}/project`)
    .set('X-CSRF-Token', acq.csrfToken)
    .send({ projectId: altProject.id, remarks: 'Realigned to alternate corridor DPR' });
  assert.equal(linkRes.status, 200);
  assert.equal(linkRes.body.plot.projectId, altProject.id);

  const noticeRes = await acq.agent
    .patch(`/api/plots/${targetPlotId}/stage`)
    .set('X-CSRF-Token', acq.csrfToken)
    .send({ toStage: 'SECTION_4_NOTICE', gazetteRef: 'GAZ-TEST-404', remarks: 'Section 4 notice served' });
  assert.equal(noticeRes.status, 200);
  assert.equal(noticeRes.body.plot.acquisitionStage, 'SECTION_4_NOTICE');

  const approveAcqRes = await acq.agent
    .patch(`/api/plots/${targetPlotId}/stage`)
    .set('X-CSRF-Token', acq.csrfToken)
    .send({ toStage: 'AWARD_DECLARED', gazetteRef: 'AWARD-TEST-404', remarks: 'CALA Award approved' });
  assert.equal(approveAcqRes.status, 200);
  assert.equal(approveAcqRes.body.plot.acquisitionStage, 'AWARD_DECLARED');

  // 3. Finance Officer: calculate compensation, approve, mark Paid
  const compListRes = await finance.agent.get('/api/compensations');
  const pendingComp = compListRes.body.compensations.find((c: { status: string }) => c.status === 'PENDING');
  assert.ok(pendingComp, 'Expected a pending compensation payment');

  // Surveyor cannot calculate compensation
  assert.equal(
    (
      await surveyor.agent
        .post(`/api/compensations/${pendingComp.id}/calculate`)
        .set('X-CSRF-Token', surveyor.csrfToken)
        .send({ marketValueInr: 2_000_000, multiplier: 2, solatiumPct: 100 })
    ).status,
    403,
  );

  const calcRes = await finance.agent
    .post(`/api/compensations/${pendingComp.id}/calculate`)
    .set('X-CSRF-Token', finance.csrfToken)
    .send({ marketValueInr: 2_000_000, multiplier: 2, solatiumPct: 100, remarks: 'RFCTLARR 2x + 100% solatium' });
  assert.equal(calcRes.status, 200);
  assert.equal(calcRes.body.calculation.totalCompensationInr, 8_000_000);

  const sanctionRes = await finance.agent
    .patch(`/api/compensations/${pendingComp.id}`)
    .set('X-CSRF-Token', finance.csrfToken)
    .send({ status: 'SANCTIONED', remarks: 'Sanctioned by Finance Officer' });
  assert.equal(sanctionRes.status, 200);
  assert.equal(sanctionRes.body.compensation.status, 'SANCTIONED');

  const paidRes = await finance.agent
    .patch(`/api/compensations/${pendingComp.id}`)
    .set('X-CSRF-Token', finance.csrfToken)
    .send({
      status: 'DISBURSED',
      paymentMode: 'NEFT',
      pfmsRef: 'NEFT-TEST-9911',
      remarks: 'Transferred to beneficiary masked account',
    });
  assert.equal(paidRes.status, 200);
  assert.equal(paidRes.body.compensation.status, 'DISBURSED');

  // 4. Grievance Officer: assign, escalate, resolve with note & date
  const grvDash = await grievanceOfficer.agent.get('/api/dashboard');
  assert.ok(grvDash.body.assignableOfficers.length > 0);
  const openGrv = grvDash.body.grievances.find((g: { status: string }) => g.status === 'OPEN');
  assert.ok(openGrv, 'Expected an OPEN grievance');

  const assignRes = await grievanceOfficer.agent
    .patch(`/api/grievances/${openGrv.id}`)
    .set('X-CSRF-Token', grievanceOfficer.csrfToken)
    .send({ assignedToId: grvDash.body.assignableOfficers[0].id, status: 'UNDER_REVIEW' });
  assert.equal(assignRes.status, 200);
  assert.equal(assignRes.body.grievance.status, 'UNDER_REVIEW');

  const escalateRes = await grievanceOfficer.agent
    .patch(`/api/grievances/${openGrv.id}`)
    .set('X-CSRF-Token', grievanceOfficer.csrfToken)
    .send({ status: 'ESCALATED', priority: 'CRITICAL', resolutionNotes: 'Escalated to DC review' });
  assert.equal(escalateRes.status, 200);
  assert.equal(escalateRes.body.grievance.status, 'ESCALATED');
  assert.equal(escalateRes.body.grievance.priority, 'CRITICAL');

  const resolveRes = await grievanceOfficer.agent
    .patch(`/api/grievances/${openGrv.id}`)
    .set('X-CSRF-Token', grievanceOfficer.csrfToken)
    .send({
      status: 'RESOLVED',
      resolutionNotes: 'Award discrepancy reconciled with village accountant.',
      resolvedAt: '2026-12-09',
    });
  assert.equal(resolveRes.status, 200);
  assert.equal(resolveRes.body.grievance.status, 'RESOLVED');
  assert.ok(resolveRes.body.grievance.resolvedAt);

  // 5. Super Admin dashboard reflects disbursed increase & Recent Activity feed contains all actions
  const afterAdminDash = await admin.agent.get('/api/dashboard');
  assert.equal(afterAdminDash.status, 200);
  assert.ok(afterAdminDash.body.kpis.compensation.disbursedInr > initialDisbursed);

  const actions = (afterAdminDash.body.adminExtras.recentAudits as Array<{ action: string }>).map((a) => a.action);
  for (const expectedAction of [
    'SURVEY_MISMATCH_FOUND',
    'SURVEY_SUBMITTED',
    'PLOT_PROJECT_LINKED',
    'PLOT_STAGE_CHANGED',
    'COMPENSATION_CALCULATED',
    'COMPENSATION_APPROVED',
    'COMPENSATION_PAID',
    'GRIEVANCE_ASSIGNED',
    'GRIEVANCE_ESCALATED',
    'GRIEVANCE_RESOLVED',
  ]) {
    assert.ok(actions.includes(expectedAction), `Expected audit action ${expectedAction} in Recent Activity feed`);
  }

  // Restore clean seeded demo database after verification tests
  await resetDemoDatabase({ prismaClient: prisma });
});

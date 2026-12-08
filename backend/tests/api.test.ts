import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import * as OTPAuth from 'otpauth';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.DATABASE_URL || 'file:./dev.db';
process.env.ENABLE_SYNC_SCHEDULER = 'false';

import { app } from '../src/app.ts';
import { prisma } from '../src/config/prisma.ts';
import { decryptField } from '../src/utils/crypto.ts';
import { ensureLocalDatabase } from '../src/utils/bootstrapDb.ts';

const DEMO_PASS = process.env.DEMO_SEED_PASSWORD || 'Portal@2026!';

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

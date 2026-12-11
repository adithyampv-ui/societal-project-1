import test from 'node:test';
import assert from 'node:assert/strict';
import { validateLineStringGeoJson, validatePolygonGeoJson, parseBbox } from '../src/utils/geojson.ts';
import { encryptField, decryptField, validatePasswordStrength, maskWithLast4 } from '../src/utils/crypto.ts';
import { canUserAccessPlot, requiresMfa, ROLES } from '../src/utils/rbac.ts';
import {
  DEMO_SEED_NUMBER,
  MONTHLY_PLOT_QUOTAS,
  generateDemoDataset,
} from '../../prisma/demoDataGenerator.js';
import {
  buildPolygonFromPoint,
  computePlotValuation,
  convertAreaToStandard,
} from '../src/utils/plotValuation.ts';
import { buildLandRecordPdf } from '../src/utils/documentStorage.ts';
import { isPlotEditableByLandowner, matchesDistrictScope } from '../src/utils/rbac.ts';
import {
  convertAreaClient,
  getPlotTrackerState,
  getTaluksForDistrict,
  getVillageCoords,
  getVillagesForTaluk,
  isLandownerPlotEditable,
  PLOT_TRACKER_STEPS,
} from '../../src/utils/plotWorkflow.ts';

test('validatePolygonGeoJson accepts valid closed polygon and rejects unclosed/out-of-range polygons', () => {
  const valid = validatePolygonGeoJson({
    type: 'Polygon',
    coordinates: [
      [
        [77.38, 13.09],
        [77.39, 13.09],
        [77.39, 13.1],
        [77.38, 13.1],
        [77.38, 13.09],
      ],
    ],
  });
  assert.equal(valid.valid, true);

  const unclosed = validatePolygonGeoJson({
    type: 'Polygon',
    coordinates: [
      [
        [77.38, 13.09],
        [77.39, 13.09],
        [77.39, 13.1],
        [77.38, 13.1],
      ],
    ],
  });
  assert.equal(unclosed.valid, false);

  const outOfRange = validatePolygonGeoJson({
    type: 'Polygon',
    coordinates: [
      [
        [200, 13.09],
        [77.39, 13.09],
        [77.39, 13.1],
        [200, 13.09],
      ],
    ],
  });
  assert.equal(outOfRange.valid, false);
});

test('validateLineStringGeoJson and parseBbox validate coordinates properly', () => {
  assert.equal(
    validateLineStringGeoJson({
      type: 'LineString',
      coordinates: [
        [77.38, 13.09],
        [77.39, 13.1],
      ],
    }).valid,
    true,
  );
  assert.equal(validateLineStringGeoJson({ type: 'Point', coordinates: [77.38, 13.09] }).valid, false);
  assert.deepEqual(parseBbox('77.1,12.5,77.6,13.3'), [77.1, 12.5, 77.6, 13.3]);
  assert.equal(parseBbox('77.6,12.5,77.1,13.3'), null);
});

test('field-level AES-256-GCM encryption roundtrips and masks PII', () => {
  const secret = '548912344321';
  const enc = encryptField(secret);
  assert.ok(enc && enc.includes(':'));
  assert.notEqual(enc, secret);
  assert.equal(decryptField(enc), secret);
  assert.equal(maskWithLast4('4321', 'XXXX-XXXX-'), 'XXXX-XXXX-4321');
});

test('password strength, tenant/district isolation, and edit locking checks', () => {
  assert.equal(validatePasswordStrength('weak').valid, false);
  assert.equal(validatePasswordStrength('StrongPass@2026').valid, true);
  assert.equal(requiresMfa(ROLES.SUPER_ADMIN), true);
  assert.equal(requiresMfa(ROLES.ACQUISITION_OFFICER), true);
  assert.equal(requiresMfa(ROLES.FINANCE_OFFICER), true);
  assert.equal(requiresMfa(ROLES.LANDOWNER), false);

  const plot = {
    ownerId: 'owner-1',
    isDemo: false,
    district: 'Tumakuru',
    assignedSurveyorId: 'surv-1',
    owners: [{ userId: 'owner-1' }],
  };
  assert.equal(canUserAccessPlot({ userId: 'owner-1', role: ROLES.LANDOWNER, isDemo: false, plot }), true);
  assert.equal(canUserAccessPlot({ userId: 'owner-1', role: ROLES.LANDOWNER, isDemo: true, plot }), false);
  assert.equal(canUserAccessPlot({ userId: 'owner-2', role: ROLES.LANDOWNER, isDemo: false, plot }), false);
  assert.equal(canUserAccessPlot({ userId: 'surv-1', role: ROLES.SURVEY_OFFICER, districtScope: 'Tumakuru', isDemo: false, plot }), true);
  assert.equal(canUserAccessPlot({ userId: 'surv-1', role: ROLES.SURVEY_OFFICER, districtScope: 'Mandya', isDemo: false, plot }), false);

  assert.equal(matchesDistrictScope(ROLES.ACQUISITION_OFFICER, 'Tumakuru', 'Tumakuru'), true);
  assert.equal(matchesDistrictScope(ROLES.ACQUISITION_OFFICER, 'Tumakuru', 'Mandya'), false);
  assert.equal(matchesDistrictScope(ROLES.SUPER_ADMIN, 'Tumakuru', 'Mandya'), true);

  assert.equal(isPlotEditableByLandowner({ isDraft: true, acquisitionStage: 'IDENTIFIED', statusLabel: 'Draft' }), true);
  assert.equal(isPlotEditableByLandowner({ isDraft: false, acquisitionStage: 'IDENTIFIED', statusLabel: 'Submitted' }), true);
  assert.equal(isPlotEditableByLandowner({ isDraft: false, acquisitionStage: 'SECTION_4_NOTICE', statusLabel: 'Notified' }), false);
  assert.equal(isLandownerPlotEditable({ isDraft: false, acquisitionStage: 'AWARD_DECLARED', statusLabel: 'Approved' }), false);
});

test('demoDataGenerator builds deterministic seeded dataset matching scale and domain constraints', () => {
  const ds1 = generateDemoDataset(DEMO_SEED_NUMBER);
  const ds2 = generateDemoDataset(DEMO_SEED_NUMBER);

  assert.equal(JSON.stringify(ds1), JSON.stringify(ds2));
  assert.equal(ds1.landowners.length, 60);
  assert.equal(ds1.projects.length, 4);
  assert.equal(ds1.plots.length, 250);
  assert.equal(ds1.grievances.length, 40);

  const rameshPlots = ds1.plots.filter((p: { owners: Array<{ ownerIndex: number }> }) =>
    p.owners.some((o) => o.ownerIndex === 0),
  );
  assert.equal(rameshPlots.length, 4);
  assert.equal(new Set(rameshPlots.map((p: { statusLabel: string }) => p.statusLabel)).size, 4);
  assert.equal(new Set(rameshPlots.map((p: { acquisitionStage: string }) => p.acquisitionStage)).size, 4);
  assert.equal(rameshPlots.some((p: { plotCode: string }) => p.plotCode === 'PLT-103'), false);

  assert.deepEqual(
    new Set(ds1.projects.map((p: { corridorType: string }) => p.corridorType)),
    new Set(['HIGHWAY', 'METRO', 'INDUSTRIAL', 'CANAL']),
  );
  assert.deepEqual(
    new Set(ds1.plots.map((p: { landType: string }) => p.landType)),
    new Set(['AGRICULTURAL', 'RESIDENTIAL', 'COMMERCIAL', 'FOREST']),
  );
  assert.deepEqual(
    new Set(ds1.plots.map((p: { statusLabel: string }) => p.statusLabel)),
    new Set(['Survey Pending', 'Surveyed', 'Notified', 'Under Objection', 'Approved', 'Compensation Paid']),
  );
  assert.deepEqual(
    new Set(ds1.grievances.map((g: { subCategory: string }) => g.subCategory)),
    new Set(['Boundary Dispute', 'Wrong Area', 'Title Dispute', 'Low Compensation', 'Delayed Payment']),
  );

  const monthCounts = MONTHLY_PLOT_QUOTAS.map(
    (mq) => ds1.plots.filter((p: { monthLabel: string }) => p.monthLabel === mq.label).length,
  );
  assert.equal(monthCounts.length, 6);
  assert.ok(new Set(monthCounts).size >= 5, 'Monthly plot counts should vary across the 6 months');
});

test('convertAreaToStandard, computePlotValuation, buildPolygonFromPoint, and PDF builder work accurately', () => {
  const fromGuntas = convertAreaToStandard(40, 'GUNTAS');
  assert.equal(fromGuntas.areaAcres, 1);
  assert.equal(fromGuntas.areaGuntas, 40);

  const fromSqft = convertAreaToStandard(43560, 'SQFT');
  assert.equal(fromSqft.areaAcres, 1);
  assert.deepEqual(convertAreaClient(40, 'GUNTAS'), fromGuntas);

  const full = computePlotValuation({
    areaAcres: 2,
    landType: 'AGRICULTURAL',
    ownershipSharePct: 100,
    annualCropRevenueInr: 100_000,
  });
  const half = computePlotValuation({
    areaAcres: 2,
    landType: 'AGRICULTURAL',
    ownershipSharePct: 50,
    annualCropRevenueInr: 100_000,
  });

  assert.equal(full.areaSqm, Math.round(2 * 4046.8564224));
  assert.equal(full.areaGuntas, 80);
  assert.equal(full.marketValueInr, 2 * 2_400_000 + 250_000);
  assert.equal(half.ownerCompensationInr, Math.round(full.compensationAmountInr * 0.5));

  const polygon = buildPolygonFromPoint(13.112, 77.372, full.areaSqm);
  assert.equal(validatePolygonGeoJson(polygon).valid, true);

  const pdfBuf = buildLandRecordPdf({
    ownerName: 'Ramesh Patel',
    ownerEmail: 'ramesh@example.in',
    generatedAtIso: '2026-12-08T10:00:00.000Z',
    plots: [
      {
        plotCode: 'PLT-901',
        surveyNumber: '44/2A',
        subDivision: 'A',
        village: 'Nelamangala',
        taluk: 'Nelamangala',
        district: 'Bengaluru Rural',
        areaAcres: 2,
        areaSqm: full.areaSqm,
        landType: 'AGRICULTURAL',
        statusLabel: 'Submitted',
        marketValueInr: full.marketValueInr,
        compensationAmountInr: full.compensationAmountInr,
      },
    ],
  });
  const pdfText = pdfBuf.toString('utf8');
  assert.ok(pdfText.startsWith('%PDF-1.4'));
  assert.ok(pdfText.includes('PLT-901'));
  assert.ok(pdfText.trimEnd().endsWith('%%EOF'));
});

test('plotWorkflow location hierarchy and 5-step tracker cover Submitted > Surveyed > Notified > Approved > Paid', () => {
  const taluks = getTaluksForDistrict('Bengaluru Rural');
  assert.ok(taluks.length >= 2);
  const villages = getVillagesForTaluk('Bengaluru Rural', 'Nelamangala');
  assert.ok(villages.some((v) => v.name === 'T. Begur'));
  const coords = getVillageCoords('Bengaluru Rural', 'Nelamangala', 'T. Begur');
  assert.ok(coords.lat > 12 && coords.lng > 76);

  assert.deepEqual([...PLOT_TRACKER_STEPS], ['Submitted', 'Surveyed', 'Notified', 'Approved', 'Paid']);

  assert.equal(getPlotTrackerState({ acquisitionStage: 'IDENTIFIED', statusLabel: 'Submitted' }).currentLabel, 'Submitted');
  assert.equal(
    getPlotTrackerState({ acquisitionStage: 'IDENTIFIED', surveys: [{ status: 'SUBMITTED' }] }).currentLabel,
    'Surveyed',
  );
  assert.equal(getPlotTrackerState({ acquisitionStage: 'SECTION_4_NOTICE' }).currentLabel, 'Notified');
  assert.equal(getPlotTrackerState({ acquisitionStage: 'AWARD_DECLARED' }).currentLabel, 'Approved');
  assert.equal(getPlotTrackerState({ compensationStatus: 'DISBURSED' }).currentLabel, 'Paid');
});

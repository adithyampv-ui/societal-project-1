import test from 'node:test';
import assert from 'node:assert/strict';
import { validateLineStringGeoJson, validatePolygonGeoJson, parseBbox } from '../src/utils/geojson.ts';
import { encryptField, decryptField, validatePasswordStrength, maskWithLast4 } from '../src/utils/crypto.ts';
import { canUserAccessPlot, requiresMfa, ROLES } from '../src/utils/rbac.ts';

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

test('password strength and RBAC/BR-16 access checks', () => {
  assert.equal(validatePasswordStrength('weak').valid, false);
  assert.equal(validatePasswordStrength('StrongPass@2026').valid, true);
  assert.equal(requiresMfa(ROLES.SUPER_ADMIN), true);
  assert.equal(requiresMfa(ROLES.ACQUISITION_OFFICER), true);
  assert.equal(requiresMfa(ROLES.FINANCE_OFFICER), true);
  assert.equal(requiresMfa(ROLES.LANDOWNER), false);

  const plot = { assignedSurveyorId: 'surv-1', owners: [{ userId: 'owner-1' }] };
  assert.equal(canUserAccessPlot({ userId: 'owner-1', role: ROLES.LANDOWNER, plot }), true);
  assert.equal(canUserAccessPlot({ userId: 'owner-2', role: ROLES.LANDOWNER, plot }), false);
  assert.equal(canUserAccessPlot({ userId: 'surv-1', role: ROLES.SURVEY_OFFICER, plot }), true);
  assert.equal(canUserAccessPlot({ userId: 'surv-2', role: ROLES.SURVEY_OFFICER, plot }), false);
});

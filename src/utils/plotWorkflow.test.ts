import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateCompensationPreview,
  formatAuditActivity,
  getDisplayStatusBadge,
  getGrievanceTrackerState,
  getPlotTrackerState,
} from './plotWorkflow';

test('calculateCompensationPreview computes marketValue * multiplier + solatium and share', () => {
  const fullOwner = calculateCompensationPreview({
    marketValueInr: 1_000_000,
    multiplier: 2,
    solatiumPct: 100,
    ownershipSharePct: 100,
  });
  assert.equal(fullOwner.baseAmountInr, 2_000_000);
  assert.equal(fullOwner.solatiumInr, 2_000_000);
  assert.equal(fullOwner.totalCompensationInr, 4_000_000);
  assert.equal(fullOwner.ownerPayableInr, 4_000_000);

  const halfOwner = calculateCompensationPreview({
    marketValueInr: 1_000_000,
    multiplier: 1.5,
    solatiumPct: 50,
    ownershipSharePct: 50,
  });
  assert.equal(halfOwner.baseAmountInr, 1_500_000);
  assert.equal(halfOwner.solatiumInr, 750_000);
  assert.equal(halfOwner.totalCompensationInr, 2_250_000);
  assert.equal(halfOwner.ownerPayableInr, 1_125_000);
});

test('getPlotTrackerState and badge handle Mismatch Found without advancing to Surveyed', () => {
  const mismatchPlot = {
    isDraft: false,
    acquisitionStage: 'IDENTIFIED',
    statusLabel: 'Mismatch Found',
    surveys: [{ status: 'MISMATCH_FOUND' }],
  };
  const tracker = getPlotTrackerState(mismatchPlot);
  assert.equal(tracker.currentStepIndex, 0);
  assert.equal(tracker.currentLabel, 'Submitted');

  const badge = getDisplayStatusBadge(mismatchPlot);
  assert.equal(badge.label, 'Mismatch Found');
});

test('getGrievanceTrackerState highlights Escalated step properly', () => {
  const escalated = getGrievanceTrackerState('ESCALATED');
  assert.equal(escalated.currentStepIndex, 1);
  assert.equal(escalated.steps[1].label, 'Escalated');
  assert.equal(escalated.steps[1].state, 'current');
});

test('formatAuditActivity extracts who, what, and role cleanly', () => {
  const formatted = formatAuditActivity({
    action: 'COMPENSATION_PAID',
    resourceType: 'CompensationPayment',
    actorEmail: 'finance.nair@laportal.gov.in',
    actorRole: 'FINANCE_OFFICER',
    user: { name: 'Kavita Nair', role: 'FINANCE_OFFICER' },
    afterValue: { summary: 'Marked compensation Paid for PLT-102 via PFMS_DBT' },
  });

  assert.equal(formatted.whoName, 'Kavita Nair');
  assert.equal(formatted.whoRole, 'FINANCE OFFICER');
  assert.equal(formatted.what, 'Marked compensation Paid for PLT-102 via PFMS_DBT');
});

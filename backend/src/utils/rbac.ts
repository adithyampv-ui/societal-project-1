import { maskWithLast4 } from './crypto.ts';

export const ROLES = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  ACQUISITION_OFFICER: 'ACQUISITION_OFFICER',
  SURVEY_OFFICER: 'SURVEY_OFFICER',
  FINANCE_OFFICER: 'FINANCE_OFFICER',
  GRIEVANCE_OFFICER: 'GRIEVANCE_OFFICER',
  LANDOWNER: 'LANDOWNER',
} as const;

export type Role = (typeof ROLES)[keyof typeof ROLES];

export const ALL_ROLES: Role[] = Object.values(ROLES);

export const MFA_REQUIRED_ROLES: Role[] = [
  ROLES.SUPER_ADMIN,
  ROLES.ACQUISITION_OFFICER,
  ROLES.FINANCE_OFFICER,
];

export const ACQUISITION_STAGES = [
  'IDENTIFIED',
  'SECTION_4_NOTICE',
  'SECTION_11_PRELIM',
  'SURVEY_COMPLETED',
  'AWARD_DECLARED',
  'COMPENSATION_PAID',
  'POSSESSION_TAKEN',
] as const;

export type AcquisitionStage = (typeof ACQUISITION_STAGES)[number];

export const STAFF_ROLES: Role[] = [
  ROLES.SUPER_ADMIN,
  ROLES.ACQUISITION_OFFICER,
  ROLES.SURVEY_OFFICER,
  ROLES.FINANCE_OFFICER,
  ROLES.GRIEVANCE_OFFICER,
];

export function requiresMfa(role: string): boolean {
  return (MFA_REQUIRED_ROLES as readonly string[]).includes(role);
}

export interface RawUserForSanitize {
  id: string;
  email: string;
  name: string;
  role: string;
  phoneLast4: string | null;
  aadhaarLast4: string | null;
  bankAccountLast4: string | null;
  ifscCode: string | null;
  mfaEnabled: boolean;
  isActive: boolean;
  isDemo?: boolean;
  emailVerified?: boolean;
  phoneVerified?: boolean;
  district?: string | null;
  districtScope?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export function sanitizeUser(user: RawUserForSanitize) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    phoneMasked: maskWithLast4(user.phoneLast4, '+91-XXXXXX'),
    aadhaarMasked: maskWithLast4(user.aadhaarLast4, 'XXXX-XXXX-'),
    bankAccountMasked: maskWithLast4(user.bankAccountLast4, 'XXXXXX'),
    ifscCode: user.ifscCode,
    mfaEnabled: user.mfaEnabled,
    mfaMandatory: requiresMfa(user.role),
    isActive: user.isActive,
    isDemo: Boolean(user.isDemo),
    emailVerified: Boolean(user.emailVerified),
    phoneVerified: Boolean(user.phoneVerified),
    district: user.district ?? null,
    districtScope: user.districtScope ?? 'ALL',
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export interface PlotAccessCheckInput {
  userId: string;
  role: string;
  districtScope?: string | null;
  isDemo?: boolean;
  plot: {
    ownerId?: string | null;
    isDemo?: boolean;
    district?: string | null;
    project?: { district?: string | null } | null;
    assignedSurveyorId: string | null;
    owners: Array<{ userId: string }>;
  };
}

export function matchesDistrictScope(
  role: string,
  districtScope: string | null | undefined,
  plotDistrict: string | null | undefined,
  projectDistrict?: string | null | undefined,
): boolean {
  if (role === ROLES.SUPER_ADMIN || !districtScope || districtScope === 'ALL') {
    return true;
  }
  const target = districtScope.trim().toLowerCase();
  const pd = (plotDistrict ?? '').trim().toLowerCase();
  const prd = (projectDistrict ?? '').trim().toLowerCase();
  return pd === target || prd === target;
}

/**
 * BR-16, tenant isolation (isDemo), district jurisdiction & role-based object-level access check:
 * - Demo and production tenants NEVER cross
 * - LANDOWNER: ONLY authorized for plots where ownerId === userId or they are a registered PlotOwner
 * - SUPER_ADMIN: authorized for all plots in their tenant (isDemo)
 * - Other Officers: authorized for plots in their tenant + district jurisdiction (if scoped)
 * - SURVEY_OFFICER (when statewide ALL): authorized for plots assigned to them
 */
export function canUserAccessPlot({
  userId,
  role,
  districtScope,
  isDemo,
  plot,
}: PlotAccessCheckInput): boolean {
  if (isDemo !== undefined && plot.isDemo !== undefined && plot.isDemo !== isDemo) {
    return false;
  }

  if (role === ROLES.LANDOWNER) {
    return plot.ownerId === userId || plot.owners.some((o) => o.userId === userId);
  }

  if (role === ROLES.SUPER_ADMIN) {
    return true;
  }

  if (!matchesDistrictScope(role, districtScope, plot.district, plot.project?.district)) {
    return false;
  }

  if (
    role === ROLES.ACQUISITION_OFFICER ||
    role === ROLES.FINANCE_OFFICER ||
    role === ROLES.GRIEVANCE_OFFICER
  ) {
    return true;
  }

  if (role === ROLES.SURVEY_OFFICER) {
    if (districtScope && districtScope !== 'ALL') {
      return true;
    }
    return plot.assignedSurveyorId === userId;
  }

  return false;
}

const LOCKED_LANDOWNER_STATUSES = new Set([
  'Surveyed',
  'Notified',
  'Under Objection',
  'Approved',
  'Compensation Paid',
]);

/**
 * Landowners may edit/delete a plot ONLY while it is Draft or Submitted (stage IDENTIFIED).
 * Once Surveyed, Notified, Approved, or Paid, direct edits are locked (grievance-only).
 */
export function isPlotEditableByLandowner(plot: {
  isDraft?: boolean;
  statusLabel?: string | null;
  acquisitionStage?: string;
}): boolean {
  if (plot.isDraft || plot.statusLabel === 'Draft') return true;
  if (plot.acquisitionStage && plot.acquisitionStage !== 'IDENTIFIED') return false;
  if (plot.statusLabel && LOCKED_LANDOWNER_STATUSES.has(plot.statusLabel)) return false;
  return true;
}

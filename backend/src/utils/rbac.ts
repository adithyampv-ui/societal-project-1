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
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export interface PlotAccessCheckInput {
  userId: string;
  role: string;
  plot: {
    assignedSurveyorId: string | null;
    owners: Array<{ userId: string }>;
  };
}

/**
 * BR-16 & role-based object-level access check:
 * - SUPER_ADMIN, ACQUISITION_OFFICER, FINANCE_OFFICER, GRIEVANCE_OFFICER: authorized for plots
 * - SURVEY_OFFICER: authorized for plots assigned to them
 * - LANDOWNER: ONLY authorized for plots where they are a registered PlotOwner
 */
export function canUserAccessPlot({ userId, role, plot }: PlotAccessCheckInput): boolean {
  if (
    role === ROLES.SUPER_ADMIN ||
    role === ROLES.ACQUISITION_OFFICER ||
    role === ROLES.FINANCE_OFFICER ||
    role === ROLES.GRIEVANCE_OFFICER
  ) {
    return true;
  }
  if (role === ROLES.SURVEY_OFFICER) {
    return plot.assignedSurveyorId === userId;
  }
  if (role === ROLES.LANDOWNER) {
    return plot.owners.some((o) => o.userId === userId);
  }
  return false;
}

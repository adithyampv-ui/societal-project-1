import type { AreaUnit } from '../types/portal.ts';

export interface VillageOption {
  name: string;
  lat: number;
  lng: number;
}

export interface TalukOption {
  name: string;
  villages: VillageOption[];
}

export interface DistrictOption {
  district: string;
  defaultProjectCode: string;
  taluks: TalukOption[];
}

export const LOCATION_HIERARCHY: DistrictOption[] = [
  {
    district: 'Bengaluru Rural',
    defaultProjectCode: 'NH-48-BYP',
    taluks: [
      {
        name: 'Nelamangala',
        villages: [
          { name: 'Nelamangala', lat: 13.095, lng: 77.386 },
          { name: 'T. Begur', lat: 13.112, lng: 77.372 },
          { name: 'Dabaspete', lat: 13.145, lng: 77.341 },
          { name: 'Sompura', lat: 13.161, lng: 77.326 },
        ],
      },
      {
        name: 'Devanahalli',
        villages: [{ name: 'Devanahalli', lat: 13.214, lng: 77.706 }],
      },
    ],
  },
  {
    district: 'Bengaluru Urban',
    defaultProjectCode: 'BLR-MTR-P3',
    taluks: [
      {
        name: 'Bengaluru North',
        villages: [{ name: 'Hebbal', lat: 13.035, lng: 77.591 }],
      },
      {
        name: 'Yelahanka',
        villages: [
          { name: 'Jakkur', lat: 13.071, lng: 77.602 },
          { name: 'Yelahanka', lat: 13.104, lng: 77.614 },
          { name: 'Bettahalasuru', lat: 13.148, lng: 77.638 },
        ],
      },
    ],
  },
  {
    district: 'Tumakuru',
    defaultProjectCode: 'CBIC-TMK-IC',
    taluks: [
      {
        name: 'Tumakuru',
        villages: [
          { name: 'Kyatsandra', lat: 13.224, lng: 77.262 },
          { name: 'Vasanthanarasapura', lat: 13.382, lng: 77.084 },
          { name: 'Kora', lat: 13.415, lng: 77.068 },
          { name: 'Chikkahalli', lat: 13.448, lng: 77.052 },
        ],
      },
      {
        name: 'Sira',
        villages: [
          { name: 'Kallambella', lat: 13.482, lng: 77.032 },
          { name: 'Sira', lat: 13.518, lng: 77.011 },
        ],
      },
    ],
  },
  {
    district: 'Ramanagara',
    defaultProjectCode: 'KRN-IRR-CNL',
    taluks: [
      {
        name: 'Ramanagara',
        villages: [
          { name: 'Bidadi', lat: 12.752, lng: 77.318 },
          { name: 'Kethaganahalli', lat: 12.732, lng: 77.292 },
          { name: 'Mayaganahalli', lat: 12.712, lng: 77.265 },
        ],
      },
      {
        name: 'Channapatna',
        villages: [{ name: 'Channapatna', lat: 12.681, lng: 77.228 }],
      },
    ],
  },
  {
    district: 'Mandya',
    defaultProjectCode: 'KRN-IRR-CNL',
    taluks: [
      {
        name: 'Maddur',
        villages: [{ name: 'Maddur', lat: 12.648, lng: 77.185 }],
      },
    ],
  },
];

export const DISTRICT_NAMES = LOCATION_HIERARCHY.map((d) => d.district);

export const SOIL_TYPES = [
  'Red Loam',
  'Black Cotton Soil',
  'Alluvial Loam',
  'Laterite Soil',
  'Sandy Loam',
  'Clayey Silt',
] as const;

export const IRRIGATION_SOURCES = [
  'Rain-fed',
  'Borewell',
  'Canal Irrigation',
  'Tank / Lake',
  'Drip Irrigation',
  'Non-Irrigated',
] as const;

export function getTaluksForDistrict(district: string): TalukOption[] {
  return LOCATION_HIERARCHY.find((d) => d.district === district)?.taluks ?? [];
}

export function getVillagesForTaluk(district: string, taluk: string): VillageOption[] {
  return getTaluksForDistrict(district).find((t) => t.name === taluk)?.villages ?? [];
}

export function getVillageCoords(district: string, taluk: string, village: string): { lat: number; lng: number } {
  const found = getVillagesForTaluk(district, taluk).find((v) => v.name === village);
  if (found) return { lat: found.lat, lng: found.lng };
  const firstTaluk = getTaluksForDistrict(district)[0];
  const firstVillage = firstTaluk?.villages[0];
  return firstVillage ? { lat: firstVillage.lat, lng: firstVillage.lng } : { lat: 13.095, lng: 77.386 };
}

export const PLOT_TRACKER_STEPS = ['Submitted', 'Surveyed', 'Notified', 'Approved', 'Paid'] as const;
export type PlotTrackerStep = (typeof PLOT_TRACKER_STEPS)[number];

export interface PlotTrackerState {
  currentStepIndex: number;
  currentLabel: PlotTrackerStep;
  steps: Array<{
    label: PlotTrackerStep;
    state: 'completed' | 'current' | 'upcoming';
  }>;
}

export function getPlotTrackerState(plot: {
  isDraft?: boolean;
  acquisitionStage?: string;
  statusLabel?: string | null;
  compensationStatus?: string;
  surveys?: Array<{ status?: string }>;
}): PlotTrackerState {
  const stage = plot.acquisitionStage ?? 'IDENTIFIED';
  const label = (plot.statusLabel ?? '').toLowerCase();
  const compStatus = plot.compensationStatus ?? 'PENDING';
  const surveyStatus = plot.surveys?.[0]?.status ?? '';

  const isMismatch =
    label === 'mismatch found' || surveyStatus === 'MISMATCH_FOUND' || surveyStatus === 'RETURNED';

  let idx = 0;

  if (
    compStatus === 'DISBURSED' ||
    stage === 'COMPENSATION_PAID' ||
    stage === 'POSSESSION_TAKEN' ||
    label === 'compensation paid' ||
    label === 'paid'
  ) {
    idx = 4;
  } else if (stage === 'AWARD_DECLARED' || label === 'approved') {
    idx = 3;
  } else if (
    stage === 'SECTION_4_NOTICE' ||
    stage === 'SECTION_11_PRELIM' ||
    label === 'notified' ||
    label === 'under objection'
  ) {
    idx = 2;
  } else if (
    !isMismatch &&
    (stage === 'SURVEY_COMPLETED' ||
      label === 'surveyed' ||
      surveyStatus === 'SUBMITTED' ||
      surveyStatus === 'APPROVED')
  ) {
    idx = 1;
  }

  return {
    currentStepIndex: idx,
    currentLabel: PLOT_TRACKER_STEPS[idx],
    steps: PLOT_TRACKER_STEPS.map((stepLabel, stepIdx) => ({
      label: stepLabel,
      state:
        plot.isDraft
          ? 'upcoming'
          : stepIdx < idx || (idx === PLOT_TRACKER_STEPS.length - 1 && stepIdx === idx)
            ? 'completed'
            : stepIdx === idx
              ? 'current'
              : 'upcoming',
    })),
  };
}

export function getDisplayStatusBadge(plot: {
  isDraft?: boolean;
  statusLabel?: string | null;
  acquisitionStage?: string;
}): { label: string; className: string } {
  if (plot.isDraft || plot.statusLabel === 'Draft') {
    return { label: 'Draft', className: 'bg-slate-100 text-slate-700 border-slate-300' };
  }
  const normalized = (plot.statusLabel || '').toLowerCase();
  if (normalized === 'compensation paid' || normalized === 'paid' || plot.acquisitionStage === 'COMPENSATION_PAID' || plot.acquisitionStage === 'POSSESSION_TAKEN') {
    return { label: 'Paid', className: 'bg-emerald-50 text-emerald-800 border-emerald-200' };
  }
  if (normalized === 'approved' || plot.acquisitionStage === 'AWARD_DECLARED') {
    return { label: 'Approved', className: 'bg-indigo-50 text-indigo-800 border-indigo-200' };
  }
  if (normalized === 'mismatch found') {
    return { label: 'Mismatch Found', className: 'bg-rose-50 text-rose-800 border-rose-200' };
  }
  if (normalized === 'under objection') {
    return { label: 'Under Objection', className: 'bg-rose-50 text-rose-800 border-rose-200' };
  }
  if (normalized === 'notified' || plot.acquisitionStage === 'SECTION_4_NOTICE' || plot.acquisitionStage === 'SECTION_11_PRELIM') {
    return { label: 'Notified', className: 'bg-amber-50 text-amber-800 border-amber-200' };
  }
  if (normalized === 'surveyed' || plot.acquisitionStage === 'SURVEY_COMPLETED') {
    return { label: 'Surveyed', className: 'bg-cyan-50 text-cyan-800 border-cyan-200' };
  }
  return { label: 'Submitted', className: 'bg-blue-50 text-blue-800 border-blue-200' };
}

export function isLandownerPlotEditable(plot: {
  isDraft?: boolean;
  acquisitionStage?: string;
  statusLabel?: string | null;
}): boolean {
  if (plot.isDraft) return true;
  if (plot.acquisitionStage && plot.acquisitionStage !== 'IDENTIFIED') return false;
  const blocked = new Set(['Surveyed', 'Notified', 'Under Objection', 'Approved', 'Compensation Paid', 'Paid']);
  if (plot.statusLabel && blocked.has(plot.statusLabel)) return false;
  return true;
}

export const GRIEVANCE_TRACKER_STEPS = ['Submitted', 'Under Review', 'Resolved'] as const;

export function getGrievanceTrackerState(status: string) {
  let idx = 0;
  if (status === 'RESOLVED' || status === 'REJECTED') {
    idx = 2;
  } else if (status === 'UNDER_REVIEW' || status === 'ESCALATED') {
    idx = 1;
  }
  return {
    currentStepIndex: idx,
    steps: GRIEVANCE_TRACKER_STEPS.map((label, stepIdx) => ({
      label:
        stepIdx === 1 && status === 'ESCALATED'
          ? 'Escalated'
          : stepIdx === 2 && status === 'REJECTED'
            ? 'Closed'
            : label,
      state:
        stepIdx < idx || (idx === 2 && stepIdx === 2)
          ? ('completed' as const)
          : stepIdx === idx
            ? ('current' as const)
            : ('upcoming' as const),
    })),
  };
}

export function convertAreaClient(areaValue: number, areaUnit: AreaUnit) {
  const safeVal = Math.max(0, Number(areaValue) || 0);
  if (areaUnit === 'GUNTAS') {
    const areaAcres = Number((safeVal / 40).toFixed(4));
    const areaSqm = Math.round(areaAcres * 4046.8564224);
    return { areaAcres, areaGuntas: Number(safeVal.toFixed(2)), areaSqm };
  }
  if (areaUnit === 'SQFT') {
    const areaSqm = Math.round(safeVal * 0.09290304);
    const areaAcres = Number((safeVal / 43560).toFixed(4));
    const areaGuntas = Number((areaAcres * 40).toFixed(2));
    return { areaAcres, areaGuntas, areaSqm };
  }
  const areaAcres = Number(safeVal.toFixed(4));
  const areaSqm = Math.round(areaAcres * 4046.8564224);
  const areaGuntas = Number((areaAcres * 40).toFixed(2));
  return { areaAcres, areaGuntas, areaSqm };
}

const RATE_PER_ACRE_INR: Record<string, number> = {
  AGRICULTURAL: 2_400_000,
  RESIDENTIAL: 5_200_000,
  COMMERCIAL: 8_600_000,
  FOREST: 1_900_000,
  BARREN: 1_200_000,
};

export function estimatePlotValueClient({
  areaAcres,
  landType,
  ownershipSharePct,
  annualCropRevenueInr = 0,
  estimatedMarketValueInr,
}: {
  areaAcres: number;
  landType: string;
  ownershipSharePct: number;
  annualCropRevenueInr?: number;
  estimatedMarketValueInr?: number;
}) {
  const safeAcres = Math.max(0.01, Number(areaAcres) || 0.01);
  const safeShare = Math.min(100, Math.max(1, Number(ownershipSharePct) || 100));
  const safeCrop = Math.max(0, Number(annualCropRevenueInr) || 0);
  const areaSqm = Math.round(safeAcres * 4046.8564224);
  const marketValueInr =
    estimatedMarketValueInr && estimatedMarketValueInr > 0
      ? Math.round(estimatedMarketValueInr)
      : Math.round(safeAcres * (RATE_PER_ACRE_INR[landType] ?? 2_400_000) + safeCrop * 2.5);
  const compensationAmountInr = Math.round(marketValueInr * 1.85);
  const ownerCompensationInr = Math.round(compensationAmountInr * (safeShare / 100));
  return { areaSqm, marketValueInr, compensationAmountInr, ownerCompensationInr };
}

export function calculateCompensationPreview({
  marketValueInr,
  multiplier,
  solatiumPct = 100,
  solatiumInr,
  ownershipSharePct = 100,
}: {
  marketValueInr: number;
  multiplier: number;
  solatiumPct?: number;
  solatiumInr?: number;
  ownershipSharePct?: number;
}) {
  const safeMarket = Math.max(0, Math.round(Number(marketValueInr) || 0));
  const safeMult = Math.max(0, Number(multiplier) || 0);
  const baseAmountInr = Math.round(safeMarket * safeMult);
  const resolvedSolatium =
    solatiumInr !== undefined && Number.isFinite(solatiumInr) && solatiumInr >= 0
      ? Math.round(solatiumInr)
      : Math.round(baseAmountInr * (Math.max(0, Number(solatiumPct) || 0) / 100));
  const totalCompensationInr = baseAmountInr + resolvedSolatium;
  const safeShare = Math.min(100, Math.max(1, Number(ownershipSharePct) || 100));
  const ownerPayableInr = Math.round(totalCompensationInr * (safeShare / 100));
  return {
    baseAmountInr,
    solatiumInr: resolvedSolatium,
    totalCompensationInr,
    ownerPayableInr,
  };
}

export function formatAuditActivity(log: {
  action: string;
  resourceType: string;
  resourceId?: string | null;
  actorEmail?: string | null;
  actorRole?: string | null;
  afterValue?: unknown;
  user?: { name?: string | null; role?: string | null } | null;
}) {
  const after = (log.afterValue && typeof log.afterValue === 'object' ? log.afterValue : {}) as Record<
    string,
    unknown
  >;
  const whoName = log.user?.name || log.actorEmail || 'System';
  const whoRole = (log.user?.role || log.actorRole || 'SYSTEM').replace(/_/g, ' ');
  const summaryFromAfter = typeof after.summary === 'string' && after.summary.trim() ? after.summary.trim() : null;

  let what = summaryFromAfter;
  if (!what) {
    const ref =
      typeof after.plotCode === 'string'
        ? after.plotCode
        : typeof after.ticketNo === 'string'
          ? after.ticketNo
          : log.resourceId
            ? `${log.resourceType} #${log.resourceId.slice(-6)}`
            : log.resourceType;
    what = `${log.action.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())} · ${ref}`;
  }

  return {
    whoName,
    whoRole,
    whoEmail: log.actorEmail || 'system',
    what,
  };
}


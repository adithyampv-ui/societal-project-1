export type Role =
  | 'SUPER_ADMIN'
  | 'ACQUISITION_OFFICER'
  | 'SURVEY_OFFICER'
  | 'FINANCE_OFFICER'
  | 'GRIEVANCE_OFFICER'
  | 'LANDOWNER';

export type AreaUnit = 'ACRES' | 'GUNTAS' | 'SQFT';
export type PlotDocCategory = 'RTC_PAHANI' | 'SALE_DEED' | 'TAX_RECEIPT';

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  role: Role;
  phoneMasked: string | null;
  aadhaarMasked: string | null;
  bankAccountMasked: string | null;
  ifscCode: string | null;
  district: string | null;
  districtScope: string;
  isDemo: boolean;
  emailVerified: boolean;
  phoneVerified: boolean;
  mfaEnabled: boolean;
  mfaMandatory: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Project {
  id: string;
  code: string;
  name: string;
  corridorType: string;
  district: string;
  state: string;
  status: string;
  totalTargetAreaSqm: number;
  alignmentGeoJson: {
    type: 'LineString';
    coordinates: number[][];
  };
  _count?: { plots: number };
}

export interface PlotOwnerInfo {
  id: string;
  userId: string;
  ownershipSharePct: number;
  isPrimary: boolean;
  khataReference: string | null;
  ownerName: string;
  ownerEmail: string;
  aadhaarMasked: string | null;
}

export interface ExternalLandRecord {
  id: string;
  plotId: string;
  source: string;
  externalRef: string;
  payload: Record<string, unknown>;
  isSimulated: boolean;
  fetchedAt: string;
}

export interface SurveyRecord {
  id: string;
  plotId: string;
  surveyorId: string;
  status: 'ASSIGNED' | 'SUBMITTED' | 'APPROVED' | 'RETURNED' | 'MISMATCH_FOUND';
  measuredAreaSqm: number | null;
  boundaryMismatchPct: number | null;
  areaVerified?: boolean;
  boundaryVerified?: boolean;
  encroachmentNotes: string | null;
  revisionNotes: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  plot?: {
    id: string;
    plotCode: string;
    district?: string;
    taluk?: string;
    village: string;
    surveyNumber: string;
    subDivision?: string;
    areaSqm: number;
    areaAcres?: number;
    landType?: string;
    statusLabel?: string;
    acquisitionStage?: string;
    latitude?: number;
    longitude?: number;
    projectId: string;
    project?: { code: string; name: string };
    owners?: Array<{ user: { name: string } }>;
  };
  surveyor?: { id: string; name: string; email: string };
  reviewedBy?: { id: string; name: string } | null;
}

export interface LandRevenueRecord {
  id: string;
  plotId: string;
  khataNo: string;
  khasraNo: string;
  surveyNo: string;
  rorRef: string | null;
  landUse: string;
  revenueAssessment: number;
  cessAmount: number;
  lastPaymentDate: string | null;
  paymentHistory: Array<{
    financialYear: string;
    amountPaid: number;
    receiptNo: string;
    paidOn: string;
  }> | null;
  arrears: number;
  financialYear: string;
  source: string;
  isSimulated: boolean;
  plot: {
    id: string;
    plotCode: string;
    village: string;
    taluk: string;
    areaSqm: number;
    projectId: string;
    project: { code: string; name: string };
  };
}

export interface PlotDocumentMeta {
  name: string;
  mimeType: string;
  sizeBytes: number;
  docType?: PlotDocCategory;
  category?: string;
  uploadedAt?: string;
  contentBase64?: string;
}

export interface PlotDocumentRecord {
  id: string;
  docType: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface StageHistoryRecord {
  id: string;
  fromStage: string | null;
  toStage: string;
  remarks: string | null;
  gazetteRef: string | null;
  createdAt: string;
  changedBy?: { id: string; name: string; role: string } | null;
}

export interface Plot {
  id: string;
  plotCode: string;
  projectId: string;
  ownerId?: string | null;
  district?: string;
  village: string;
  taluk: string;
  surveyNumber: string;
  subDivision?: string;
  areaSqm: number;
  areaAcres?: number;
  areaGuntas?: number;
  areaInputUnit?: AreaUnit;
  landType: string;
  soilType?: string;
  irrigationSource?: string;
  currentCrop?: string;
  hasLoan?: boolean;
  loanBank?: string;
  loanAmountInr?: number;
  encumbranceNotes?: string;
  isDraft?: boolean;
  acquisitionStage: string;
  statusLabel?: string;
  annualCropRevenueInr?: number;
  documentsJson?: PlotDocumentMeta[] | null;
  plotDocuments?: PlotDocumentRecord[];
  stageHistory?: StageHistoryRecord[];
  marketValueInr?: number;
  compensationAmountInr: number;
  compensationStatus: string;
  latitude: number;
  longitude: number;
  updatedAt?: string;
  createdAt?: string;
  geometryGeoJson: {
    type: 'Polygon';
    coordinates: number[][][];
  };
  project: { id: string; code: string; name: string; district?: string };
  owners: PlotOwnerInfo[];
  surveys: SurveyRecord[];
  externalRecords: ExternalLandRecord[];
  landRevenueRecords: LandRevenueRecord[];
  compensations?: CompensationRecord[];
  grievances?: GrievanceRecord[];
}

export interface CompensationRecord {
  id: string;
  plotId: string;
  beneficiaryUserId: string;
  amountInr: number;
  marketValueInr?: number | null;
  multiplier?: number | null;
  solatiumPct?: number | null;
  solatiumInr?: number | null;
  paymentMode?: string;
  pfmsRef: string | null;
  status: string;
  statusLabel?: string | null;
  financialYear: string;
  approvedAt?: string | null;
  disbursedAt: string | null;
  remarks: string | null;
  plot: {
    id: string;
    plotCode: string;
    district?: string;
    village: string;
    areaSqm?: number;
    areaAcres?: number;
    marketValueInr?: number;
    compensationAmountInr?: number;
    acquisitionStage?: string;
    statusLabel?: string;
    projectId: string;
    project: { code: string; name: string };
    owners?: Array<{ userId: string; ownershipSharePct: number }>;
  };
  beneficiary: {
    id: string;
    name: string;
    email: string;
    bankAccountMasked: string | null;
    ifscCode: string | null;
  };
}

export interface GrievanceRecord {
  id: string;
  ticketNo: string;
  plotId: string;
  assignedToId?: string | null;
  category: string;
  subCategory?: string | null;
  priority?: string;
  subject: string;
  description: string;
  status: string;
  resolutionDays?: number | null;
  resolutionNotes: string | null;
  escalatedAt?: string | null;
  resolvedAt?: string | null;
  createdAt: string;
  plot: { id: string; plotCode: string; village: string; district?: string };
  submittedBy: { id: string; name: string; email: string };
  assignedTo: { id: string; name: string; role?: string } | null;
}

export interface IntegrationSourceRecord {
  id: string;
  code: string;
  displayName: string;
  mode: 'mock' | 'live';
  isEnabled: boolean;
  lastStatus: string;
  lastSyncAt: string | null;
  lastSuccessAt: string | null;
  consecutiveFailures: number;
  adapterStatus?: {
    code: string;
    displayName: string;
    mode: 'mock' | 'live';
    healthy: boolean;
    isPlaceholder?: boolean;
    message: string;
  } | null;
}

export interface SyncLogRecord {
  id: string;
  source: string;
  status: string;
  recordsSynced: number;
  errorMessage: string | null;
  modeUsed: string;
  startedAt: string;
  finishedAt: string | null;
}

export interface AuditLogRecord {
  id: string;
  userId: string | null;
  actorEmail: string | null;
  actorRole: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  beforeValue: unknown;
  afterValue: unknown;
  severity: string;
  createdAt: string;
  user?: { id: string; name: string; role: string } | null;
}

export interface SecurityEventRecord {
  id: string;
  eventType: string;
  severity: string;
  userId: string | null;
  ipAddress: string | null;
  details: unknown;
  resolved: boolean;
  createdAt: string;
}

export interface GeoFeatureCollection {
  type: 'FeatureCollection';
  features: Array<{
    type: 'Feature';
    id: string;
    geometry: { type: 'Polygon'; coordinates: number[][][] } | null;
    properties: {
      id: string;
      plotCode: string;
      projectId: string;
      projectCode: string;
      projectName: string;
      village: string;
      taluk: string;
      surveyNumber: string;
      areaSqm: number;
      landType: string;
      acquisitionStage: string;
      compensationAmountInr: number;
      compensationStatus: string;
      surveyStatus: string;
      ownerCount?: number;
      isSimulated?: boolean;
      latitude: number;
      longitude: number;
    };
  }>;
  alignments: Array<{
    type: 'Feature';
    id: string;
    geometry: { type: 'LineString'; coordinates: number[][] };
    properties: {
      projectId: string;
      code: string;
      name: string;
      corridorType: string;
    };
  }>;
  metadata?: {
    isSimulated: boolean;
    sources?: Array<{ code: string; mode: string }>;
  };
}

export interface DashboardData {
  role: Role;
  generatedAt: string;
  kpis: {
    projectCount: number;
    plotCount: number;
    totalAreaSqm: number;
    totalAreaAcres?: number;
    totalMarketValueInr?: number;
    expectedCompensationInr?: number;
    areaAcquiredSqm: number;
    areaPendingSqm: number;
    pendingSurveys: number;
    openGrievances: number;
    compensation: {
      totalInr: number;
      disbursedInr: number;
      sanctionedInr: number;
      pendingInr: number;
    };
    revenue: {
      recordCount: number;
      totalAssessment: number;
      totalCess: number;
      totalArrears: number;
      arrearsPlotCount: number;
    };
  };
  charts: {
    stageFunnel: Array<{ stage: string; label: string; count: number; areaSqm: number }>;
    areaBreakdown: Array<{ name: string; value: number }>;
    compensationByFy: Array<{ financialYear: string; disbursed: number; pending: number }>;
    monthlyTrends?: Array<{ month: string; plotsAdded: number; disbursedInr: number; grievancesCount: number }>;
  };
  projects: Project[];
  plots: Plot[];
  surveys: SurveyRecord[];
  compensations: CompensationRecord[];
  grievances: GrievanceRecord[];
  assignableOfficers?: Array<{ id: string; name: string; role: string; districtScope: string }>;
  revenueSummary: {
    totals: {
      recordCount: number;
      totalAssessment: number;
      totalCess: number;
      totalArrears: number;
      arrearsPlotCount: number;
    };
    byProject: Array<{
      projectCode: string;
      projectName: string;
      totalAssessment: number;
      totalCess: number;
      totalArrears: number;
      plotCount: number;
    }>;
    byFinancialYear: Array<{
      financialYear: string;
      totalAssessment: number;
      totalCess: number;
      totalArrears: number;
      count: number;
    }>;
  };
  revenueRecords: LandRevenueRecord[];
  adminExtras: {
    integrations: {
      sources: IntegrationSourceRecord[];
      recentLogs: SyncLogRecord[];
    };
    usersByRole: Array<{ role: string; _count: { _all: number } }>;
    recentAudits: AuditLogRecord[];
    openSecurityEvents: SecurityEventRecord[];
  } | null;
}

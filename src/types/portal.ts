export type Role =
  | 'SUPER_ADMIN'
  | 'ACQUISITION_OFFICER'
  | 'SURVEY_OFFICER'
  | 'FINANCE_OFFICER'
  | 'GRIEVANCE_OFFICER'
  | 'LANDOWNER';

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  role: Role;
  phoneMasked: string | null;
  aadhaarMasked: string | null;
  bankAccountMasked: string | null;
  ifscCode: string | null;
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
  status: 'ASSIGNED' | 'SUBMITTED' | 'APPROVED' | 'RETURNED';
  measuredAreaSqm: number | null;
  boundaryMismatchPct: number | null;
  encroachmentNotes: string | null;
  revisionNotes: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  plot?: {
    id: string;
    plotCode: string;
    village: string;
    surveyNumber: string;
    areaSqm: number;
    projectId: string;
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

export interface Plot {
  id: string;
  plotCode: string;
  projectId: string;
  village: string;
  taluk: string;
  surveyNumber: string;
  areaSqm: number;
  landType: string;
  acquisitionStage: string;
  compensationAmountInr: number;
  compensationStatus: string;
  latitude: number;
  longitude: number;
  geometryGeoJson: {
    type: 'Polygon';
    coordinates: number[][][];
  };
  project: { id: string; code: string; name: string };
  owners: PlotOwnerInfo[];
  surveys: SurveyRecord[];
  externalRecords: ExternalLandRecord[];
  landRevenueRecords: LandRevenueRecord[];
}

export interface CompensationRecord {
  id: string;
  plotId: string;
  beneficiaryUserId: string;
  amountInr: number;
  pfmsRef: string | null;
  status: string;
  financialYear: string;
  disbursedAt: string | null;
  remarks: string | null;
  plot: {
    id: string;
    plotCode: string;
    village: string;
    projectId: string;
    project: { code: string; name: string };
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
  category: string;
  subject: string;
  description: string;
  status: string;
  resolutionNotes: string | null;
  createdAt: string;
  plot: { id: string; plotCode: string; village: string };
  submittedBy: { id: string; name: string; email: string };
  assignedTo: { id: string; name: string } | null;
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
  };
  projects: Project[];
  plots: Plot[];
  surveys: SurveyRecord[];
  compensations: CompensationRecord[];
  grievances: GrievanceRecord[];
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

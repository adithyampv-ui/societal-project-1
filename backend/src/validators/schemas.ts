import { z } from 'zod';
import { ACQUISITION_STAGES, ALL_ROLES, STAFF_ROLES } from '../utils/rbac.ts';
import { validateLineStringGeoJson, validatePolygonGeoJson } from '../utils/geojson.ts';

export const loginSchema = z.object({
  email: z.string().email().max(180),
  password: z.string().min(1).max(200),
});

export const demoLoginSchema = z.object({
  email: z.string().email().max(180),
});

export const registerLandownerSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    mobile: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v === '' ? undefined : v))
      .refine((v) => !v || /^(?:\+91[- ]?)?[6-9]\d{9}$/.test(v), {
        message: 'Enter a valid 10-digit Indian mobile number',
      }),
    email: z.string().trim().email().max(180),
    password: z.string().min(10).max(200),
    confirmPassword: z.string().min(10).max(200),
    district: z.string().trim().min(2).max(80),
    consentAccepted: z.literal(true, {
      error: 'You must accept the Data Privacy & Terms consent checkbox to register',
    }),
    otpChannel: z.enum(['EMAIL', 'MOBILE']).default('EMAIL'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  })
  .refine((data) => data.otpChannel !== 'MOBILE' || Boolean(data.mobile), {
    message: 'Mobile number is required when verifying with Mobile SMS OTP',
    path: ['mobile'],
  });

export const verifyOtpSchema = z.object({
  email: z.string().trim().email().max(180),
  otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be 6 digits'),
});

export const resendOtpSchema = z.object({
  email: z.string().trim().email().max(180),
  channel: z.enum(['EMAIL', 'MOBILE']).default('EMAIL'),
});

export const mfaVerifySchema = z.object({
  code: z.string().trim().min(6).max(32),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(10).max(200),
});

export const forgotPasswordSchema = z.object({
  email: z.string().email().max(180),
});

export const resetPasswordConfirmSchema = z.object({
  token: z.string().min(16).max(128),
  newPassword: z.string().min(10).max(200),
});

export const createStaffUserSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(180),
  mobile: z
    .string()
    .trim()
    .regex(/^(?:\+91[- ]?)?[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number')
    .optional(),
  role: z.enum(STAFF_ROLES as [string, ...string[]]),
  district: z.string().trim().min(2).max(80),
  districtScope: z.string().trim().min(2).max(80).optional(),
  password: z.string().min(10).max(200),
});

export const updateUserRoleSchema = z.object({
  role: z.enum(ALL_ROLES as [string, ...string[]]),
  isActive: z.boolean().optional(),
  districtScope: z.string().trim().min(2).max(80).optional(),
});

export const createProjectSchema = z.object({
  code: z.string().trim().min(3).max(30),
  name: z.string().trim().min(3).max(160),
  corridorType: z.enum(['HIGHWAY', 'RAIL', 'METRO', 'CANAL', 'INDUSTRIAL']),
  district: z.string().trim().min(2).max(80),
  state: z.string().trim().min(2).max(80),
  totalTargetAreaSqm: z.number().positive(),
  alignmentGeoJson: z.unknown().refine((val) => validateLineStringGeoJson(val).valid, {
    message: 'Invalid GeoJSON LineString for project alignment',
  }),
});

export const plotDocumentSchema = z.object({
  name: z.string().trim().min(1).max(160),
  mimeType: z.enum(['application/pdf', 'image/jpeg']),
  sizeBytes: z.number().int().positive().max(5 * 1024 * 1024, 'Each document must be 5 MB or smaller'),
  docType: z.enum(['RTC_PAHANI', 'SALE_DEED', 'TAX_RECEIPT']).optional(),
  category: z.string().trim().min(2).max(60).optional(),
  uploadedAt: z.string().optional(),
  contentBase64: z.string().max(7_500_000).optional(),
});

export const createPlotSchema = z
  .object({
    mode: z.enum(['DRAFT', 'SUBMIT']).default('SUBMIT'),
    district: z.string().trim().min(2).max(80),
    taluk: z.string().trim().min(2).max(80),
    village: z.string().trim().min(2).max(80),
    projectId: z.string().min(1).max(60).optional(),
    surveyNumber: z.string().trim().min(1).max(40),
    subDivision: z.string().trim().max(40).optional().default(''),
    areaValue: z.number().positive().max(25_000_000).optional(),
    areaUnit: z.enum(['ACRES', 'GUNTAS', 'SQFT']).default('ACRES'),
    areaAcres: z.number().positive().max(500).optional(),
    landType: z.enum(['AGRICULTURAL', 'RESIDENTIAL', 'COMMERCIAL', 'FOREST', 'BARREN']),
    soilType: z.string().trim().max(60).optional().default(''),
    irrigationSource: z.string().trim().max(60).optional().default(''),
    currentCrop: z.string().trim().max(100).optional().default(''),
    ownershipSharePct: z.number().min(1).max(100),
    estimatedMarketValueInr: z.number().positive().max(10_000_000_000).optional(),
    annualCropRevenueInr: z.number().min(0).max(500_000_000).default(0),
    hasLoan: z.boolean().optional().default(false),
    loanBank: z.string().trim().max(120).optional().default(''),
    loanAmountInr: z.number().min(0).max(5_000_000_000).optional().default(0),
    encumbranceNotes: z.string().trim().max(400).optional().default(''),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    geometryGeoJson: z
      .unknown()
      .optional()
      .refine((val) => val === undefined || validatePolygonGeoJson(val).valid, {
        message: 'Invalid or unclosed GeoJSON Polygon geometry',
      }),
    khataReference: z.string().trim().max(80).optional(),
    documents: z.array(plotDocumentSchema).max(6).optional(),
  })
  .refine((d) => (d.areaValue && d.areaValue > 0) || (d.areaAcres && d.areaAcres > 0), {
    message: 'Land area must be greater than zero',
    path: ['areaValue'],
  });

export const updatePlotStageSchema = z.object({
  toStage: z.enum(ACQUISITION_STAGES),
  remarks: z.string().trim().max(500).optional(),
  gazetteRef: z.string().trim().max(120).optional(),
});

export const linkPlotProjectSchema = z.object({
  projectId: z.string().trim().min(1).max(80),
  remarks: z.string().trim().max(500).optional(),
});

export const updatePlotGeometrySchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  geometryGeoJson: z.unknown().refine((val) => validatePolygonGeoJson(val).valid, {
    message: 'Invalid or unclosed GeoJSON Polygon geometry',
  }),
});

export const submitSurveySchema = z.object({
  measuredAreaSqm: z.number().positive().max(10_000_000),
  boundaryMismatchPct: z.number().min(0).max(100),
  encroachmentNotes: z.string().trim().min(3).max(1000),
  areaVerified: z.boolean().optional().default(true),
  boundaryVerified: z.boolean().optional().default(true),
  outcome: z.enum(['SURVEYED', 'MISMATCH_FOUND']).optional().default('SURVEYED'),
});

export const reviewSurveySchema = z.object({
  decision: z.enum(['APPROVED', 'RETURNED']),
  revisionNotes: z.string().trim().max(1000).optional(),
});

export const calculateCompensationSchema = z.object({
  marketValueInr: z.number().positive().max(100_000_000_000),
  multiplier: z.number().min(0.5).max(5),
  solatiumPct: z.number().min(0).max(200).optional().default(100),
  solatiumInr: z.number().min(0).max(100_000_000_000).optional(),
  remarks: z.string().trim().max(500).optional(),
});

export const updateCompensationSchema = z.object({
  status: z.enum(['PENDING', 'SANCTIONED', 'DISBURSED', 'FAILED', 'DISPUTED']),
  paymentMode: z.enum(['PFMS_DBT', 'NEFT', 'RTGS', 'CHEQUE']).optional(),
  pfmsRef: z.string().trim().max(80).optional(),
  remarks: z.string().trim().max(500).optional(),
});

export const createGrievanceSchema = z.object({
  plotId: z.string().min(1).max(60),
  category: z.enum([
    'COMPENSATION_AMOUNT',
    'SURVEY_BOUNDARY',
    'OWNERSHIP_DISPUTE',
    'DOCUMENT_VERIFICATION',
    'OTHER',
  ]),
  subCategory: z.string().trim().min(2).max(80).optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional(),
  subject: z.string().trim().min(5).max(160),
  description: z.string().trim().min(10).max(2000),
});

export const updateGrievanceSchema = z.object({
  status: z.enum(['OPEN', 'UNDER_REVIEW', 'ESCALATED', 'RESOLVED', 'REJECTED']).optional(),
  assignedToId: z.string().trim().min(1).max(80).nullable().optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional(),
  resolutionNotes: z.string().trim().max(1000).optional(),
  resolvedAt: z
    .string()
    .trim()
    .optional()
    .refine((v) => !v || !Number.isNaN(Date.parse(v)), {
      message: 'Enter a valid resolution date',
    }),
});

export const triggerSyncSchema = z.object({
  source: z.enum(['BHOOMI_RASHI', 'PFMS', 'STATE_LAND_RECORDS', 'BHUVAN', 'DIGILOCKER', 'EPROM', 'ALL']),
});

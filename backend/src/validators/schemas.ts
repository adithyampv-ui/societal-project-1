import { z } from 'zod';
import { ACQUISITION_STAGES, ALL_ROLES } from '../utils/rbac.ts';
import { validateLineStringGeoJson, validatePolygonGeoJson } from '../utils/geojson.ts';

export const loginSchema = z.object({
  email: z.string().email().max(180),
  password: z.string().min(1).max(200),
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

export const updateUserRoleSchema = z.object({
  role: z.enum(ALL_ROLES as [string, ...string[]]),
  isActive: z.boolean().optional(),
});

export const createProjectSchema = z.object({
  code: z.string().trim().min(3).max(30),
  name: z.string().trim().min(3).max(160),
  corridorType: z.enum(['HIGHWAY', 'RAIL', 'METRO', 'CANAL']),
  district: z.string().trim().min(2).max(80),
  state: z.string().trim().min(2).max(80),
  totalTargetAreaSqm: z.number().positive(),
  alignmentGeoJson: z.unknown().refine((val) => validateLineStringGeoJson(val).valid, {
    message: 'Invalid GeoJSON LineString for project alignment',
  }),
});

export const updatePlotStageSchema = z.object({
  toStage: z.enum(ACQUISITION_STAGES),
  remarks: z.string().trim().max(500).optional(),
  gazetteRef: z.string().trim().max(120).optional(),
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
});

export const reviewSurveySchema = z.object({
  decision: z.enum(['APPROVED', 'RETURNED']),
  revisionNotes: z.string().trim().max(1000).optional(),
});

export const updateCompensationSchema = z.object({
  status: z.enum(['PENDING', 'SANCTIONED', 'DISBURSED', 'FAILED', 'DISPUTED']),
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
  subject: z.string().trim().min(5).max(160),
  description: z.string().trim().min(10).max(2000),
});

export const updateGrievanceSchema = z.object({
  status: z.enum(['OPEN', 'UNDER_REVIEW', 'RESOLVED', 'REJECTED']),
  resolutionNotes: z.string().trim().max(1000).optional(),
});

export const triggerSyncSchema = z.object({
  source: z.enum(['BHOOMI_RASHI', 'PFMS', 'STATE_LAND_RECORDS', 'BHUVAN', 'DIGILOCKER', 'EPROM', 'ALL']),
});

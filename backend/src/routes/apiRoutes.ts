import { Router } from 'express';
import {
  deleteLandownerPlotCtrl,
  getAuditLogs,
  getCheckDuplicatePlot,
  getCompensations,
  getDashboard,
  getGeoPlots,
  getGrievances,
  getIntegrations,
  getLandRevenue,
  getLandRevenueCsv,
  getLandRevenuePlot,
  getLandRevenueSummaryCtrl,
  getMyLandRecordPdf,
  getPlotDetail,
  getPlotDocumentDownload,
  getPlots,
  getPlotsCsv,
  getProjects,
  getRealtimeStream,
  getSurveys,
  getUsers,
  patchCompensation,
  patchGrievance,
  patchLandownerPlot,
  patchPlotGeometry,
  patchPlotProject,
  patchPlotStage,
  patchUserRole,
  postCalculateCompensation,
  postCreateStaffUser,
  postGrievance,
  postPlot,
  postProject,
  postResetDemoData,
  postResolveSecurityEvent,
  postReviewSurvey,
  postSubmitSurvey,
  postSyncIntegrations,
  postSyncLandRevenue,
} from '../controllers/portalController.ts';
import { csrfProtection, requireAuth, requireRole } from '../middleware/auth.ts';
import { ROLES } from '../utils/rbac.ts';

export const apiRouter = Router();

// All business endpoints require authenticated + MFA-verified session and CSRF on mutations
apiRouter.use(requireAuth());
apiRouter.use(csrfProtection);

// Real-time SSE stream
apiRouter.get('/events/stream', getRealtimeStream);

// Unified Role Dashboard
apiRouter.get(
  '/dashboard',
  requireRole(
    ROLES.SUPER_ADMIN,
    ROLES.ACQUISITION_OFFICER,
    ROLES.SURVEY_OFFICER,
    ROLES.FINANCE_OFFICER,
    ROLES.GRIEVANCE_OFFICER,
    ROLES.LANDOWNER,
  ),
  getDashboard,
);

// Users & Staff Provisioning (Super Admin only)
apiRouter.get('/users', requireRole(ROLES.SUPER_ADMIN), getUsers);
apiRouter.post('/users', requireRole(ROLES.SUPER_ADMIN), postCreateStaffUser);
apiRouter.patch('/users/:id/role', requireRole(ROLES.SUPER_ADMIN), patchUserRole);

// Projects
apiRouter.get(
  '/projects',
  requireRole(
    ROLES.SUPER_ADMIN,
    ROLES.ACQUISITION_OFFICER,
    ROLES.SURVEY_OFFICER,
    ROLES.FINANCE_OFFICER,
    ROLES.GRIEVANCE_OFFICER,
    ROLES.LANDOWNER,
  ),
  getProjects,
);
apiRouter.post('/projects', requireRole(ROLES.SUPER_ADMIN, ROLES.ACQUISITION_OFFICER), postProject);

// Plots & Workflow Stages
apiRouter.get(
  '/plots',
  requireRole(
    ROLES.SUPER_ADMIN,
    ROLES.ACQUISITION_OFFICER,
    ROLES.SURVEY_OFFICER,
    ROLES.FINANCE_OFFICER,
    ROLES.GRIEVANCE_OFFICER,
    ROLES.LANDOWNER,
  ),
  getPlots,
);
apiRouter.post(
  '/plots',
  requireRole(ROLES.LANDOWNER, ROLES.ACQUISITION_OFFICER, ROLES.SUPER_ADMIN),
  postPlot,
);
apiRouter.get(
  '/plots/export',
  requireRole(ROLES.SUPER_ADMIN, ROLES.ACQUISITION_OFFICER, ROLES.FINANCE_OFFICER),
  getPlotsCsv,
);
apiRouter.get(
  '/plots/check-duplicate',
  requireRole(ROLES.LANDOWNER, ROLES.ACQUISITION_OFFICER, ROLES.SUPER_ADMIN),
  getCheckDuplicatePlot,
);
apiRouter.get(
  '/plots/my-record.pdf',
  requireRole(ROLES.LANDOWNER, ROLES.SUPER_ADMIN),
  getMyLandRecordPdf,
);
apiRouter.get(
  '/plots/:id',
  requireRole(
    ROLES.SUPER_ADMIN,
    ROLES.ACQUISITION_OFFICER,
    ROLES.SURVEY_OFFICER,
    ROLES.FINANCE_OFFICER,
    ROLES.GRIEVANCE_OFFICER,
    ROLES.LANDOWNER,
  ),
  getPlotDetail,
);
apiRouter.patch(
  '/plots/:id',
  requireRole(ROLES.LANDOWNER, ROLES.SUPER_ADMIN),
  patchLandownerPlot,
);
apiRouter.delete(
  '/plots/:id',
  requireRole(ROLES.LANDOWNER, ROLES.SUPER_ADMIN),
  deleteLandownerPlotCtrl,
);
apiRouter.patch('/plots/:id/stage', requireRole(ROLES.SUPER_ADMIN, ROLES.ACQUISITION_OFFICER), patchPlotStage);
apiRouter.patch('/plots/:id/project', requireRole(ROLES.SUPER_ADMIN, ROLES.ACQUISITION_OFFICER), patchPlotProject);

// Secure Plot Document Downloads (row-level + tenant + district checks enforced in service)
apiRouter.get(
  '/documents/:docId',
  requireRole(
    ROLES.SUPER_ADMIN,
    ROLES.ACQUISITION_OFFICER,
    ROLES.SURVEY_OFFICER,
    ROLES.FINANCE_OFFICER,
    ROLES.GRIEVANCE_OFFICER,
    ROLES.LANDOWNER,
  ),
  getPlotDocumentDownload,
);

// Cadastral Surveys
apiRouter.get(
  '/surveys',
  requireRole(ROLES.SUPER_ADMIN, ROLES.ACQUISITION_OFFICER, ROLES.SURVEY_OFFICER, ROLES.LANDOWNER),
  getSurveys,
);
apiRouter.post('/surveys/:id/submit', requireRole(ROLES.SURVEY_OFFICER, ROLES.SUPER_ADMIN), postSubmitSurvey);
apiRouter.post('/surveys/:id/review', requireRole(ROLES.ACQUISITION_OFFICER, ROLES.SUPER_ADMIN), postReviewSurvey);

// Compensation & PFMS
apiRouter.get(
  '/compensations',
  requireRole(ROLES.SUPER_ADMIN, ROLES.ACQUISITION_OFFICER, ROLES.FINANCE_OFFICER, ROLES.LANDOWNER),
  getCompensations,
);
apiRouter.post(
  '/compensations/:id/calculate',
  requireRole(ROLES.FINANCE_OFFICER, ROLES.SUPER_ADMIN),
  postCalculateCompensation,
);
apiRouter.patch('/compensations/:id', requireRole(ROLES.FINANCE_OFFICER, ROLES.SUPER_ADMIN), patchCompensation);

// Grievances
apiRouter.get(
  '/grievances',
  requireRole(ROLES.SUPER_ADMIN, ROLES.ACQUISITION_OFFICER, ROLES.GRIEVANCE_OFFICER, ROLES.LANDOWNER),
  getGrievances,
);
apiRouter.post('/grievances', requireRole(ROLES.LANDOWNER, ROLES.GRIEVANCE_OFFICER, ROLES.SUPER_ADMIN), postGrievance);
apiRouter.patch(
  '/grievances/:id',
  requireRole(ROLES.GRIEVANCE_OFFICER, ROLES.ACQUISITION_OFFICER, ROLES.SUPER_ADMIN),
  patchGrievance,
);

// Geospatial API (Phase 3)
apiRouter.get(
  '/geo/plots',
  requireRole(
    ROLES.SUPER_ADMIN,
    ROLES.ACQUISITION_OFFICER,
    ROLES.SURVEY_OFFICER,
    ROLES.FINANCE_OFFICER,
    ROLES.GRIEVANCE_OFFICER,
    ROLES.LANDOWNER,
  ),
  getGeoPlots,
);
apiRouter.patch(
  '/geo/plots/:id/geometry',
  requireRole(ROLES.SUPER_ADMIN, ROLES.ACQUISITION_OFFICER, ROLES.SURVEY_OFFICER),
  patchPlotGeometry,
);

// Land Revenue API (Phase 5)
apiRouter.get(
  '/land-revenue',
  requireRole(ROLES.SUPER_ADMIN, ROLES.FINANCE_OFFICER, ROLES.ACQUISITION_OFFICER, ROLES.LANDOWNER),
  getLandRevenue,
);
apiRouter.get(
  '/land-revenue/summary',
  requireRole(ROLES.SUPER_ADMIN, ROLES.FINANCE_OFFICER, ROLES.ACQUISITION_OFFICER, ROLES.LANDOWNER),
  getLandRevenueSummaryCtrl,
);
apiRouter.get(
  '/land-revenue/export',
  requireRole(ROLES.SUPER_ADMIN, ROLES.FINANCE_OFFICER, ROLES.ACQUISITION_OFFICER),
  getLandRevenueCsv,
);
apiRouter.post(
  '/land-revenue/sync',
  requireRole(ROLES.SUPER_ADMIN, ROLES.FINANCE_OFFICER, ROLES.ACQUISITION_OFFICER),
  postSyncLandRevenue,
);
apiRouter.get(
  '/land-revenue/plots/:plotId',
  requireRole(ROLES.SUPER_ADMIN, ROLES.FINANCE_OFFICER, ROLES.ACQUISITION_OFFICER, ROLES.LANDOWNER),
  getLandRevenuePlot,
);

// Portal Integrations (Phase 2)
apiRouter.get(
  '/integrations',
  requireRole(ROLES.SUPER_ADMIN, ROLES.ACQUISITION_OFFICER, ROLES.FINANCE_OFFICER, ROLES.SURVEY_OFFICER),
  getIntegrations,
);
apiRouter.post('/integrations/sync', requireRole(ROLES.SUPER_ADMIN, ROLES.ACQUISITION_OFFICER), postSyncIntegrations);

// Audit Logs, Security Events & Demo Reset (Super Admin only)
apiRouter.get('/audit-logs', requireRole(ROLES.SUPER_ADMIN), getAuditLogs);
apiRouter.post('/security-events/:id/resolve', requireRole(ROLES.SUPER_ADMIN), postResolveSecurityEvent);
apiRouter.post('/admin/reset-demo', requireRole(ROLES.SUPER_ADMIN), postResetDemoData);

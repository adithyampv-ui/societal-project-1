import crypto from 'node:crypto';
import type { NextFunction, Response } from 'express';
import { prisma } from '../config/prisma.ts';
import type { AuthenticatedRequest } from '../middleware/auth.ts';
import { getIntegrationsHealth, syncAllPortals, syncPortal } from '../integrations/index.ts';
import { resetDemoDatabase } from '../../../prisma/seed.js';
import {
  calculateCompensation,
  checkDuplicateSurveyNumber,
  createGrievance,
  createLandownerPlot,
  createProject,
  createStaffUser,
  deleteLandownerPlot,
  DomainError,
  exportLandownerRecordPdf,
  exportPlotsCsv,
  getPlotByIdForUser,
  getPlotDocumentForUser,
  linkPlotToProject,
  listCompensationsForUser,
  listGrievancesForUser,
  listPlotsForUser,
  listProjects,
  listSurveysForUser,
  listUsers,
  reviewSurvey,
  submitSurvey,
  updateCompensationStatus,
  updateGrievanceStatus,
  updateLandownerPlot,
  updatePlotStage,
  updateUserRole,
} from '../services/acquisitionService.ts';
import { queryAuditLogs, querySecurityEvents, resolveSecurityEvent } from '../services/auditService.ts';
import { getDashboardData } from '../services/dashboardService.ts';
import { getGeoPlotsCollection, updatePlotGeometry } from '../services/geoService.ts';
import {
  exportLandRevenueCsv,
  getLandRevenueByPlot,
  getLandRevenueSummary,
  listLandRevenueRecords,
  syncLandRevenueFromPortal,
} from '../services/landRevenueService.ts';
import { realtimeHub } from '../services/realtimeService.ts';
import {
  calculateCompensationSchema,
  createGrievanceSchema,
  createPlotSchema,
  createProjectSchema,
  createStaffUserSchema,
  linkPlotProjectSchema,
  reviewSurveySchema,
  submitSurveySchema,
  triggerSyncSchema,
  updateCompensationSchema,
  updateGrievanceSchema,
  updatePlotGeometrySchema,
  updatePlotStageSchema,
  updateUserRoleSchema,
} from '../validators/schemas.ts';

function handleErr(err: unknown, res: Response, next: NextFunction) {
  if (err instanceof DomainError) {
    return res.status(err.status).json({ error: err.message });
  }
  return next(err);
}

function authScope(req: AuthenticatedRequest) {
  return {
    userId: req.auth!.userId,
    role: req.auth!.role,
    districtScope: req.auth!.districtScope,
    isDemo: req.auth!.isDemo,
    email: req.auth!.email,
    name: req.auth!.name,
    ipAddress: req.ip,
    userAgent: req.get('user-agent'),
  };
}

export async function getDashboard(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await getDashboardData(authScope(req));
    return res.json(data);
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function getUsers(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    return res.json({ users: await listUsers({ isDemo: req.auth!.isDemo }) });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function postCreateStaffUser(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const parsed = createStaffUserSchema.safeParse(req.body);
    if (!parsed.success) {
      const flat = parsed.error.flatten();
      const firstFieldMsg = Object.values(flat.fieldErrors).flat()[0];
      return res.status(400).json({
        error: firstFieldMsg || 'Invalid staff account payload',
        details: flat.fieldErrors,
      });
    }
    const user = await createStaffUser(parsed.data, {
      userId: req.auth!.userId,
      email: req.auth!.email,
      role: req.auth!.role,
      isDemo: req.auth!.isDemo,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });
    return res.status(201).json({ user });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function patchUserRole(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const parsed = updateUserRoleSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid role payload' });
    const user = await updateUserRole(String(req.params.id), parsed.data, {
      userId: req.auth!.userId,
      email: req.auth!.email,
      role: req.auth!.role,
      isDemo: req.auth!.isDemo,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });
    return res.json({ user });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function getProjects(_req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    return res.json({ projects: await listProjects() });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function postProject(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const parsed = createProjectSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid project payload', details: parsed.error.flatten().fieldErrors });
    }
    const project = await createProject(parsed.data, {
      userId: req.auth!.userId,
      email: req.auth!.email,
      role: req.auth!.role,
      ipAddress: req.ip,
    });
    return res.status(201).json({ project });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function getPlots(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const plots = await listPlotsForUser(authScope(req), {
      projectId: typeof req.query.projectId === 'string' ? req.query.projectId : undefined,
      stage: typeof req.query.stage === 'string' ? req.query.stage : undefined,
      statusLabel: typeof req.query.statusLabel === 'string' ? req.query.statusLabel : undefined,
      village: typeof req.query.village === 'string' ? req.query.village : undefined,
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
    });
    return res.json({ plots });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function getCheckDuplicatePlot(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const village = typeof req.query.village === 'string' ? req.query.village : '';
    const surveyNumber = typeof req.query.surveyNumber === 'string' ? req.query.surveyNumber : '';
    if (!village.trim() || !surveyNumber.trim()) {
      return res.status(400).json({ error: 'village and surveyNumber query parameters are required' });
    }
    const result = await checkDuplicateSurveyNumber(
      { isDemo: req.auth!.isDemo },
      {
        village,
        surveyNumber,
        subDivision: typeof req.query.subDivision === 'string' ? req.query.subDivision : undefined,
        excludePlotId: typeof req.query.excludePlotId === 'string' ? req.query.excludePlotId : undefined,
      },
    );
    return res.json(result);
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function postPlot(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const parsed = createPlotSchema.safeParse(req.body);
    if (!parsed.success) {
      const flat = parsed.error.flatten();
      const firstFieldMsg = Object.values(flat.fieldErrors).flat()[0];
      return res.status(400).json({
        error: firstFieldMsg || 'Invalid land plot payload',
        details: flat.fieldErrors,
      });
    }
    const plot = await createLandownerPlot(parsed.data, authScope(req));
    return res.status(201).json({ plot });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function patchLandownerPlot(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const parsed = createPlotSchema.safeParse(req.body);
    if (!parsed.success) {
      const flat = parsed.error.flatten();
      const firstFieldMsg = Object.values(flat.fieldErrors).flat()[0];
      return res.status(400).json({
        error: firstFieldMsg || 'Invalid land plot payload',
        details: flat.fieldErrors,
      });
    }
    const plot = await updateLandownerPlot(String(req.params.id), parsed.data, authScope(req));
    return res.json({ plot });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function deleteLandownerPlotCtrl(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await deleteLandownerPlot(String(req.params.id), authScope(req));
    return res.json({ deleted: true });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function getPlotDetail(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const plot = await getPlotByIdForUser(String(req.params.id), authScope(req));
    return res.json({ plot });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function patchPlotStage(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const parsed = updatePlotStageSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid stage transition payload' });
    const plot = await updatePlotStage(String(req.params.id), parsed.data, authScope(req));
    return res.json({ plot });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function patchPlotProject(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const parsed = linkPlotProjectSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid project link payload' });
    const plot = await linkPlotToProject(String(req.params.id), parsed.data, authScope(req));
    return res.json({ plot });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function getPlotsCsv(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const csv = await exportPlotsCsv(authScope(req));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="plots-acquisition-export.csv"');
    return res.send(csv);
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function getMyLandRecordPdf(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const pdfBuffer = await exportLandownerRecordPdf(authScope(req));
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="my-land-records.pdf"');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.send(pdfBuffer);
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function getPlotDocumentDownload(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { doc, fullPath } = await getPlotDocumentForUser(String(req.params.docId), authScope(req));
    const cleanFileName = doc.fileName.replace(/["\r\n]/g, '');
    res.setHeader('Content-Type', doc.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${cleanFileName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.sendFile(fullPath);
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function getSurveys(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    return res.json({ surveys: await listSurveysForUser(authScope(req)) });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function postSubmitSurvey(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const parsed = submitSurveySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid survey submission payload', details: parsed.error.flatten() });
    }
    const survey = await submitSurvey(String(req.params.id), parsed.data, authScope(req));
    return res.json({ survey });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function postReviewSurvey(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const parsed = reviewSurveySchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid review payload' });
    const survey = await reviewSurvey(String(req.params.id), parsed.data, authScope(req));
    return res.json({ survey });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function getCompensations(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    return res.json({
      compensations: await listCompensationsForUser(authScope(req)),
    });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function postCalculateCompensation(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const parsed = calculateCompensationSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid compensation calculation payload', details: parsed.error.flatten() });
    }
    const result = await calculateCompensation(String(req.params.id), parsed.data, authScope(req));
    return res.json(result);
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function patchCompensation(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const parsed = updateCompensationSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid compensation payload' });
    const compensation = await updateCompensationStatus(String(req.params.id), parsed.data, authScope(req));
    return res.json({ compensation });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function getGrievances(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    return res.json({
      grievances: await listGrievancesForUser(authScope(req)),
    });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function postGrievance(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const parsed = createGrievanceSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid grievance payload', details: parsed.error.flatten() });
    }
    const grievance = await createGrievance(parsed.data, authScope(req));
    return res.status(201).json({ grievance });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function patchGrievance(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const parsed = updateGrievanceSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid grievance update payload' });
    const grievance = await updateGrievanceStatus(String(req.params.id), parsed.data, authScope(req));
    return res.json({ grievance });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function getGeoPlots(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const fc = await getGeoPlotsCollection(authScope(req), {
      projectId: typeof req.query.projectId === 'string' ? req.query.projectId : undefined,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      surveyStatus: typeof req.query.surveyStatus === 'string' ? req.query.surveyStatus : undefined,
      bbox: typeof req.query.bbox === 'string' ? req.query.bbox : undefined,
    });
    return res.json(fc);
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function patchPlotGeometry(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const parsed = updatePlotGeometrySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Malformed GeoJSON geometry', details: parsed.error.flatten() });
    }
    const plot = await updatePlotGeometry(String(req.params.id), parsed.data, authScope(req));
    return res.json({ plot });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function getLandRevenue(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const records = await listLandRevenueRecords(authScope(req), {
      projectId: typeof req.query.projectId === 'string' ? req.query.projectId : undefined,
      financialYear: typeof req.query.financialYear === 'string' ? req.query.financialYear : undefined,
      arrearsOnly: req.query.arrearsOnly === 'true',
    });
    return res.json({ records });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function getLandRevenuePlot(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const records = await getLandRevenueByPlot(String(req.params.plotId), authScope(req));
    return res.json({ records });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function getLandRevenueSummaryCtrl(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const summary = await getLandRevenueSummary(authScope(req));
    return res.json(summary);
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function postSyncLandRevenue(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const log = await syncLandRevenueFromPortal({
      userId: req.auth!.userId,
      email: req.auth!.email,
      role: req.auth!.role,
      isDemo: req.auth!.isDemo,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });
    return res.json({ syncLog: log });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function getLandRevenueCsv(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const csv = await exportLandRevenueCsv(authScope(req));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="land-revenue-export.csv"');
    return res.send(csv);
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function getIntegrations(_req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    return res.json(await getIntegrationsHealth());
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function postSyncIntegrations(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const parsed = triggerSyncSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid sync source' });
    const actor = {
      userId: req.auth!.userId,
      email: req.auth!.email,
      role: req.auth!.role,
      isDemo: req.auth!.isDemo,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    };
    const logs =
      parsed.data.source === 'ALL'
        ? await syncAllPortals(actor)
        : [await syncPortal(parsed.data.source, actor)];
    return res.json({ logs });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function getAuditLogs(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const logs = await queryAuditLogs({
      action: typeof req.query.action === 'string' ? req.query.action : undefined,
      severity: typeof req.query.severity === 'string' ? req.query.severity : undefined,
      userId: typeof req.query.userId === 'string' ? req.query.userId : undefined,
      isDemo: req.auth!.isDemo,
      limit: req.query.limit ? Number(req.query.limit) : 100,
    });
    const securityEvents = await querySecurityEvents(50);
    return res.json({ logs, securityEvents });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function postResolveSecurityEvent(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const event = await resolveSecurityEvent(String(req.params.id));
    return res.json({ event });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function postResetDemoData(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const stats = await resetDemoDatabase({
      preserveSessionId: req.auth!.sessionId,
      actor: {
        userId: req.auth!.userId,
        email: req.auth!.email,
        role: req.auth!.role,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      },
      prismaClient: prisma,
    });
    await realtimeHub.broadcast({
      type: 'sync.completed',
      source: 'DEMO_RESET',
      isDemo: true,
      data: stats,
    });
    return res.json({ ok: true, stats });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export function getRealtimeStream(req: AuthenticatedRequest, res: Response) {
  const auth = req.auth!;
  const clientId = crypto.randomUUID();

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const added = realtimeHub.addClient({
    id: clientId,
    sessionId: auth.sessionId,
    userId: auth.userId,
    role: auth.role,
    districtScope: auth.districtScope,
    isDemo: auth.isDemo,
    res,
  });

  if (!added) {
    res.status(429).json({ error: 'Maximum concurrent real-time connections exceeded for user' });
    return;
  }

  res.write(`event: connected\ndata: ${JSON.stringify({ connectedAt: new Date().toISOString(), role: auth.role })}\n\n`);

  const keepAlive = setInterval(() => {
    try {
      res.write(':keepalive\n\n');
    } catch {
      clearInterval(keepAlive);
    }
  }, 25_000);

  req.on('close', () => {
    clearInterval(keepAlive);
    realtimeHub.removeClient(clientId);
  });
}

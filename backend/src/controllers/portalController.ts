import crypto from 'node:crypto';
import type { NextFunction, Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/auth.ts';
import { getIntegrationsHealth, syncAllPortals, syncPortal } from '../integrations/index.ts';
import {
  createGrievance,
  createProject,
  DomainError,
  exportPlotsCsv,
  getPlotByIdForUser,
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
  createGrievanceSchema,
  createProjectSchema,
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

export async function getDashboard(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const data = await getDashboardData({ userId: req.auth!.userId, role: req.auth!.role });
    return res.json(data);
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function getUsers(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    return res.json({ users: await listUsers() });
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
    const plots = await listPlotsForUser(
      { userId: req.auth!.userId, role: req.auth!.role },
      {
        projectId: typeof req.query.projectId === 'string' ? req.query.projectId : undefined,
        stage: typeof req.query.stage === 'string' ? req.query.stage : undefined,
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
      },
    );
    return res.json({ plots });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function getPlotDetail(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const plot = await getPlotByIdForUser(String(req.params.id), {
      userId: req.auth!.userId,
      email: req.auth!.email,
      role: req.auth!.role,
      ipAddress: req.ip,
    });
    return res.json({ plot });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function patchPlotStage(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const parsed = updatePlotStageSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid stage transition payload' });
    const plot = await updatePlotStage(String(req.params.id), parsed.data, {
      userId: req.auth!.userId,
      email: req.auth!.email,
      role: req.auth!.role,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });
    return res.json({ plot });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function getPlotsCsv(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const csv = await exportPlotsCsv({
      userId: req.auth!.userId,
      email: req.auth!.email,
      role: req.auth!.role,
      ipAddress: req.ip,
    });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="plots-acquisition-export.csv"');
    return res.send(csv);
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function getSurveys(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    return res.json({ surveys: await listSurveysForUser({ userId: req.auth!.userId, role: req.auth!.role }) });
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
    const survey = await submitSurvey(String(req.params.id), parsed.data, {
      userId: req.auth!.userId,
      email: req.auth!.email,
      role: req.auth!.role,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });
    return res.json({ survey });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function postReviewSurvey(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const parsed = reviewSurveySchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid review payload' });
    const survey = await reviewSurvey(String(req.params.id), parsed.data, {
      userId: req.auth!.userId,
      email: req.auth!.email,
      role: req.auth!.role,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });
    return res.json({ survey });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function getCompensations(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    return res.json({
      compensations: await listCompensationsForUser({ userId: req.auth!.userId, role: req.auth!.role }),
    });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function patchCompensation(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const parsed = updateCompensationSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid compensation payload' });
    const compensation = await updateCompensationStatus(String(req.params.id), parsed.data, {
      userId: req.auth!.userId,
      email: req.auth!.email,
      role: req.auth!.role,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });
    return res.json({ compensation });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function getGrievances(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    return res.json({
      grievances: await listGrievancesForUser({ userId: req.auth!.userId, role: req.auth!.role }),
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
    const grievance = await createGrievance(parsed.data, {
      userId: req.auth!.userId,
      email: req.auth!.email,
      role: req.auth!.role,
      ipAddress: req.ip,
    });
    return res.status(201).json({ grievance });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function patchGrievance(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const parsed = updateGrievanceSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid grievance update payload' });
    const grievance = await updateGrievanceStatus(String(req.params.id), parsed.data, {
      userId: req.auth!.userId,
      email: req.auth!.email,
      role: req.auth!.role,
      ipAddress: req.ip,
    });
    return res.json({ grievance });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function getGeoPlots(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const fc = await getGeoPlotsCollection(
      { userId: req.auth!.userId, role: req.auth!.role },
      {
        projectId: typeof req.query.projectId === 'string' ? req.query.projectId : undefined,
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
        surveyStatus: typeof req.query.surveyStatus === 'string' ? req.query.surveyStatus : undefined,
        bbox: typeof req.query.bbox === 'string' ? req.query.bbox : undefined,
      },
    );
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
    const plot = await updatePlotGeometry(String(req.params.id), parsed.data, {
      userId: req.auth!.userId,
      email: req.auth!.email,
      role: req.auth!.role,
      ipAddress: req.ip,
    });
    return res.json({ plot });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function getLandRevenue(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const records = await listLandRevenueRecords(
      { userId: req.auth!.userId, role: req.auth!.role },
      {
        projectId: typeof req.query.projectId === 'string' ? req.query.projectId : undefined,
        financialYear: typeof req.query.financialYear === 'string' ? req.query.financialYear : undefined,
        arrearsOnly: req.query.arrearsOnly === 'true',
      },
    );
    return res.json({ records });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function getLandRevenuePlot(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const records = await getLandRevenueByPlot(String(req.params.plotId), {
      userId: req.auth!.userId,
      role: req.auth!.role,
      ipAddress: req.ip,
    });
    return res.json({ records });
  } catch (err) {
    return handleErr(err, res, next);
  }
}

export async function getLandRevenueSummaryCtrl(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const summary = await getLandRevenueSummary({ userId: req.auth!.userId, role: req.auth!.role });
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
    const csv = await exportLandRevenueCsv({
      userId: req.auth!.userId,
      email: req.auth!.email,
      role: req.auth!.role,
      ipAddress: req.ip,
    });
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

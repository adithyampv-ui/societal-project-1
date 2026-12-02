import { prisma } from '../config/prisma.ts';
import { ACQUISITION_STAGES, ROLES, type Role } from '../utils/rbac.ts';
import { getIntegrationsHealth } from '../integrations/index.ts';
import { listCompensationsForUser, listGrievancesForUser, listPlotsForUser, listSurveysForUser } from './acquisitionService.ts';
import { getLandRevenueSummary, listLandRevenueRecords } from './landRevenueService.ts';

export async function getDashboardData(auth: { userId: string; role: Role }) {
  const [plots, surveys, compensations, grievances, projects, revenueSummary, revenueRecords] = await Promise.all([
    listPlotsForUser(auth),
    listSurveysForUser(auth),
    listCompensationsForUser(auth),
    listGrievancesForUser(auth),
    prisma.project.findMany({ orderBy: { code: 'asc' } }),
    getLandRevenueSummary(auth),
    listLandRevenueRecords(auth),
  ]);

  const stageCounts = ACQUISITION_STAGES.map((stage) => ({
    stage,
    label: stage.replace(/_/g, ' '),
    count: plots.filter((p) => p.acquisitionStage === stage).length,
    areaSqm: plots.filter((p) => p.acquisitionStage === stage).reduce((s, p) => s + p.areaSqm, 0),
  }));

  const acquiredStages = new Set(['COMPENSATION_PAID', 'POSSESSION_TAKEN']);
  const areaAcquiredSqm = plots.filter((p) => acquiredStages.has(p.acquisitionStage)).reduce((s, p) => s + p.areaSqm, 0);
  const totalAreaSqm = plots.reduce((s, p) => s + p.areaSqm, 0);
  const areaPendingSqm = Math.max(0, totalAreaSqm - areaAcquiredSqm);

  const compTotals = {
    totalInr: compensations.reduce((s, c) => s + c.amountInr, 0),
    disbursedInr: compensations.filter((c) => c.status === 'DISBURSED').reduce((s, c) => s + c.amountInr, 0),
    sanctionedInr: compensations.filter((c) => c.status === 'SANCTIONED').reduce((s, c) => s + c.amountInr, 0),
    pendingInr: compensations.filter((c) => c.status === 'PENDING' || c.status === 'DISPUTED').reduce((s, c) => s + c.amountInr, 0),
  };

  const compensationByFyMap = new Map<string, { financialYear: string; disbursed: number; pending: number }>();
  for (const c of compensations) {
    const entry = compensationByFyMap.get(c.financialYear) ?? {
      financialYear: c.financialYear,
      disbursed: 0,
      pending: 0,
    };
    if (c.status === 'DISBURSED') entry.disbursed += c.amountInr;
    else entry.pending += c.amountInr;
    compensationByFyMap.set(c.financialYear, entry);
  }

  let adminExtras: Record<string, unknown> | null = null;
  if (auth.role === ROLES.SUPER_ADMIN || auth.role === ROLES.ACQUISITION_OFFICER || auth.role === ROLES.FINANCE_OFFICER || auth.role === ROLES.SURVEY_OFFICER) {
    const integrations = await getIntegrationsHealth();
    const [usersByRole, recentAudits, openSecurityEvents] =
      auth.role === ROLES.SUPER_ADMIN
        ? await Promise.all([
            prisma.user.groupBy({ by: ['role'], _count: { _all: true } }),
            prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 12 }),
            prisma.securityEvent.findMany({ where: { resolved: false }, orderBy: { createdAt: 'desc' }, take: 10 }),
          ])
        : [[], [], []];

    adminExtras = {
      integrations,
      usersByRole,
      recentAudits,
      openSecurityEvents,
    };
  }

  return {
    role: auth.role,
    generatedAt: new Date().toISOString(),
    kpis: {
      projectCount: projects.length,
      plotCount: plots.length,
      totalAreaSqm,
      areaAcquiredSqm,
      areaPendingSqm,
      pendingSurveys: surveys.filter((s) => s.status === 'ASSIGNED' || s.status === 'SUBMITTED' || s.status === 'RETURNED').length,
      openGrievances: grievances.filter((g) => g.status === 'OPEN' || g.status === 'UNDER_REVIEW').length,
      compensation: compTotals,
      revenue: revenueSummary.totals,
    },
    charts: {
      stageFunnel: stageCounts,
      areaBreakdown: [
        { name: 'Acquired', value: areaAcquiredSqm },
        { name: 'Pending', value: areaPendingSqm },
      ],
      compensationByFy: Array.from(compensationByFyMap.values()).sort((a, b) =>
        a.financialYear.localeCompare(b.financialYear),
      ),
    },
    projects,
    plots,
    surveys,
    compensations,
    grievances,
    revenueSummary,
    revenueRecords,
    adminExtras,
  };
}

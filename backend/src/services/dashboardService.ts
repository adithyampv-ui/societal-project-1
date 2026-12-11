import { prisma } from '../config/prisma.ts';
import { ACQUISITION_STAGES, ROLES, type Role } from '../utils/rbac.ts';
import { getIntegrationsHealth } from '../integrations/index.ts';
import { listCompensationsForUser, listGrievancesForUser, listPlotsForUser, listSurveysForUser } from './acquisitionService.ts';
import { getLandRevenueSummary, listLandRevenueRecords } from './landRevenueService.ts';

export async function getDashboardData(auth: {
  userId: string;
  role: Role;
  districtScope?: string;
  isDemo?: boolean;
}) {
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

  const monthKeys = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];
  const monthSet = new Set(monthKeys);
  for (const p of plots) {
    monthSet.add(p.createdAt.toISOString().slice(0, 7));
  }
  const activeMonths = Array.from(monthSet).sort().slice(-6);
  const monthlyMap = new Map<string, { month: string; plotsAdded: number; disbursedInr: number; grievancesCount: number }>();
  for (const m of activeMonths) {
    monthlyMap.set(m, { month: m, plotsAdded: 0, disbursedInr: 0, grievancesCount: 0 });
  }
  for (const p of plots) {
    const bucket = monthlyMap.get(p.createdAt.toISOString().slice(0, 7));
    if (bucket) bucket.plotsAdded += 1;
  }
  for (const c of compensations) {
    if (c.status === 'DISBURSED') {
      const m = (c.disbursedAt ?? c.createdAt).toISOString().slice(0, 7);
      const bucket = monthlyMap.get(m);
      if (bucket) bucket.disbursedInr += c.amountInr;
    }
  }
  for (const g of grievances) {
    const bucket = monthlyMap.get(g.createdAt.toISOString().slice(0, 7));
    if (bucket) bucket.grievancesCount += 1;
  }

  let adminExtras: Record<string, unknown> | null = null;
  if (auth.role === ROLES.SUPER_ADMIN || auth.role === ROLES.ACQUISITION_OFFICER || auth.role === ROLES.FINANCE_OFFICER || auth.role === ROLES.SURVEY_OFFICER) {
    const integrations = await getIntegrationsHealth();
    const isDemoFilter = auth.isDemo !== undefined ? { isDemo: auth.isDemo } : {};
    const [usersByRole, recentAudits, openSecurityEvents] =
      auth.role === ROLES.SUPER_ADMIN
        ? await Promise.all([
            prisma.user.groupBy({ by: ['role'], where: isDemoFilter, _count: { _all: true } }),
            prisma.auditLog.findMany({
              where: auth.isDemo !== undefined ? { user: { isDemo: auth.isDemo } } : undefined,
              include: { user: { select: { id: true, name: true, role: true } } },
              orderBy: { createdAt: 'desc' },
              take: 25,
            }),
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

  let assignableOfficers: Array<{ id: string; name: string; role: string; districtScope: string }> = [];
  if (
    auth.role === ROLES.SUPER_ADMIN ||
    auth.role === ROLES.GRIEVANCE_OFFICER ||
    auth.role === ROLES.ACQUISITION_OFFICER
  ) {
    assignableOfficers = await prisma.user.findMany({
      where: {
        ...(auth.isDemo !== undefined ? { isDemo: auth.isDemo } : {}),
        isActive: true,
        role: {
          in: [
            ROLES.GRIEVANCE_OFFICER,
            ROLES.ACQUISITION_OFFICER,
            ROLES.SURVEY_OFFICER,
            ROLES.FINANCE_OFFICER,
            ROLES.SUPER_ADMIN,
          ],
        },
      },
      select: { id: true, name: true, role: true, districtScope: true },
      orderBy: [{ role: 'asc' }, { name: 'asc' }],
    });
  }

  const totalAreaAcres = Number(
    plots.reduce((s, p) => s + (p.areaAcres && p.areaAcres > 0 ? p.areaAcres : p.areaSqm / 4046.8564224), 0).toFixed(2),
  );
  const totalMarketValueInr = plots.reduce((s, p) => s + (p.marketValueInr || 0), 0);
  const expectedCompensationInr =
    compTotals.totalInr > 0 ? compTotals.totalInr : plots.reduce((s, p) => s + (p.compensationAmountInr || 0), 0);

  return {
    role: auth.role,
    generatedAt: new Date().toISOString(),
    kpis: {
      projectCount: projects.length,
      plotCount: plots.length,
      totalAreaSqm,
      totalAreaAcres,
      totalMarketValueInr,
      expectedCompensationInr,
      areaAcquiredSqm,
      areaPendingSqm,
      pendingSurveys: surveys.filter(
        (s) =>
          s.status === 'ASSIGNED' ||
          s.status === 'SUBMITTED' ||
          s.status === 'RETURNED' ||
          s.status === 'MISMATCH_FOUND',
      ).length,
      openGrievances: grievances.filter(
        (g) => g.status === 'OPEN' || g.status === 'UNDER_REVIEW' || g.status === 'ESCALATED',
      ).length,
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
      monthlyTrends: Array.from(monthlyMap.values()),
    },
    projects,
    plots,
    surveys,
    compensations,
    grievances,
    assignableOfficers,
    revenueSummary,
    revenueRecords,
    adminExtras,
  };
}

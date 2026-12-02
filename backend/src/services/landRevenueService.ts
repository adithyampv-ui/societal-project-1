import type { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma.ts';
import { ROLES, type Role } from '../utils/rbac.ts';
import { recordAudit, recordSecurityEvent } from './auditService.ts';
import { DomainError, escapeCsvCell } from './acquisitionService.ts';
import { syncPortal } from '../integrations/index.ts';

export async function listLandRevenueRecords(
  auth: { userId: string; role: Role },
  filters: { projectId?: string; financialYear?: string; arrearsOnly?: boolean } = {},
) {
  const where: Prisma.LandRevenueRecordWhereInput = {};
  if (filters.financialYear) where.financialYear = filters.financialYear;
  if (filters.arrearsOnly) where.arrears = { gt: 0 };

  const plotWhere: Prisma.PlotWhereInput = {};
  if (filters.projectId) plotWhere.projectId = filters.projectId;

  // BR-16 IDOR scoping: Landowners ONLY see their own parcels
  if (auth.role === ROLES.LANDOWNER) {
    plotWhere.owners = { some: { userId: auth.userId } };
  }

  if (Object.keys(plotWhere).length > 0) {
    where.plot = plotWhere;
  }

  return prisma.landRevenueRecord.findMany({
    where,
    include: {
      plot: {
        select: {
          id: true,
          plotCode: true,
          village: true,
          taluk: true,
          areaSqm: true,
          projectId: true,
          project: { select: { code: true, name: true } },
        },
      },
    },
    orderBy: [{ financialYear: 'desc' }, { khataNo: 'asc' }],
  });
}

export async function getLandRevenueByPlot(
  plotId: string,
  auth: { userId: string; role: Role; ipAddress?: string },
) {
  const plot = await prisma.plot.findUnique({
    where: { id: plotId },
    include: { owners: { select: { userId: true } } },
  });
  if (!plot) throw new DomainError(404, 'Plot not found');

  if (auth.role === ROLES.LANDOWNER && !plot.owners.some((o) => o.userId === auth.userId)) {
    await recordSecurityEvent({
      eventType: 'IDOR_ATTEMPT',
      severity: 'HIGH',
      userId: auth.userId,
      ipAddress: auth.ipAddress,
      details: { resource: 'LandRevenueRecord', plotId },
    });
    throw new DomainError(403, 'Forbidden: you can only view land revenue records for your own plots');
  }

  return prisma.landRevenueRecord.findMany({
    where: { plotId },
    include: {
      plot: { select: { id: true, plotCode: true, village: true, taluk: true } },
    },
    orderBy: { financialYear: 'desc' },
  });
}

export async function getLandRevenueSummary(auth: { userId: string; role: Role }) {
  const records = await listLandRevenueRecords(auth);

  const byProjectMap = new Map<
    string,
    { projectCode: string; projectName: string; totalAssessment: number; totalCess: number; totalArrears: number; plotCount: number }
  >();
  const byYearMap = new Map<
    string,
    { financialYear: string; totalAssessment: number; totalCess: number; totalArrears: number; count: number }
  >();

  let totalAssessment = 0;
  let totalCess = 0;
  let totalArrears = 0;

  for (const r of records) {
    totalAssessment += r.revenueAssessment;
    totalCess += r.cessAmount;
    totalArrears += r.arrears;

    const pKey = r.plot.project.code;
    const pEntry = byProjectMap.get(pKey) ?? {
      projectCode: r.plot.project.code,
      projectName: r.plot.project.name,
      totalAssessment: 0,
      totalCess: 0,
      totalArrears: 0,
      plotCount: 0,
    };
    pEntry.totalAssessment += r.revenueAssessment;
    pEntry.totalCess += r.cessAmount;
    pEntry.totalArrears += r.arrears;
    pEntry.plotCount += 1;
    byProjectMap.set(pKey, pEntry);

    const yEntry = byYearMap.get(r.financialYear) ?? {
      financialYear: r.financialYear,
      totalAssessment: 0,
      totalCess: 0,
      totalArrears: 0,
      count: 0,
    };
    yEntry.totalAssessment += r.revenueAssessment;
    yEntry.totalCess += r.cessAmount;
    yEntry.totalArrears += r.arrears;
    yEntry.count += 1;
    byYearMap.set(r.financialYear, yEntry);
  }

  return {
    totals: {
      recordCount: records.length,
      totalAssessment,
      totalCess,
      totalArrears,
      arrearsPlotCount: records.filter((r) => r.arrears > 0).length,
    },
    byProject: Array.from(byProjectMap.values()),
    byFinancialYear: Array.from(byYearMap.values()),
  };
}

export async function syncLandRevenueFromPortal(actor: {
  userId: string;
  email: string;
  role: Role;
  ipAddress?: string;
  userAgent?: string;
}) {
  return syncPortal('STATE_LAND_RECORDS', actor);
}

export async function exportLandRevenueCsv(actor: {
  userId: string;
  email: string;
  role: Role;
  ipAddress?: string;
}) {
  const rows = await listLandRevenueRecords({ userId: actor.userId, role: actor.role });

  await recordAudit({
    userId: actor.userId,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'DATA_EXPORTED',
    resourceType: 'LandRevenueCSV',
    ipAddress: actor.ipAddress,
    afterValue: { rowCount: rows.length },
  });

  const headers = [
    'PlotCode',
    'ProjectCode',
    'KhataNo',
    'KhasraNo',
    'SurveyNo',
    'RoRRef',
    'LandUse',
    'AssessmentInr',
    'CessInr',
    'ArrearsInr',
    'FinancialYear',
    'Source',
    'Simulated',
  ];
  const lines = [headers.join(',')];
  for (const r of rows) {
    lines.push(
      [
        r.plot.plotCode,
        r.plot.project.code,
        r.khataNo,
        r.khasraNo,
        r.surveyNo,
        r.rorRef ?? '',
        r.landUse,
        r.revenueAssessment,
        r.cessAmount,
        r.arrears,
        r.financialYear,
        r.source,
        r.isSimulated ? 'SIMULATED' : 'LIVE',
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  return lines.join('\n');
}

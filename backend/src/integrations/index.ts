import type { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma.ts';
import { recordAudit } from '../services/auditService.ts';
import { realtimeHub } from '../services/realtimeService.ts';
import { BhoomiRashiAdapter } from './bhoomiRashiAdapter.ts';
import { PfmsAdapter } from './pfmsAdapter.ts';
import { StateLandRecordsAdapter } from './stateLandRecordsAdapter.ts';
import { BhuvanAdapter } from './bhuvanAdapter.ts';
import { DigiLockerAdapter } from './digiLockerAdapter.ts';
import { EpromAdapter } from './epromAdapter.ts';
import { executeWithResilience, type PortalAdapter, type PortalCode } from './types.ts';

const adapters: Record<PortalCode, PortalAdapter> = {
  BHOOMI_RASHI: new BhoomiRashiAdapter(),
  PFMS: new PfmsAdapter(),
  STATE_LAND_RECORDS: new StateLandRecordsAdapter(),
  BHUVAN: new BhuvanAdapter(),
  DIGILOCKER: new DigiLockerAdapter(),
  EPROM: new EpromAdapter(),
};

const CIRCUIT_BREAKER_THRESHOLD = 3;
const CIRCUIT_OPEN_MS = 5 * 60 * 1000;

export function getAdapters() {
  return Object.values(adapters);
}

export async function getIntegrationsHealth() {
  const sources = await prisma.integrationSource.findMany({
    orderBy: { code: 'asc' },
  });
  const recentLogs = await prisma.externalSyncLog.findMany({
    orderBy: { createdAt: 'desc' },
    take: 30,
  });

  const liveStatuses = await Promise.all(
    Object.values(adapters).map(async (adapter) => ({
      code: adapter.code,
      status: await adapter.getStatus(),
    })),
  );
  const statusMap = new Map(liveStatuses.map((s) => [s.code, s.status]));

  return {
    sources: sources.map((s) => ({
      ...s,
      adapterStatus: statusMap.get(s.code as PortalCode) ?? null,
    })),
    recentLogs,
  };
}

export async function syncPortal(
  code: PortalCode,
  actor?: { userId?: string; email?: string; role?: string; isDemo?: boolean; ipAddress?: string; userAgent?: string },
) {
  const adapter = adapters[code];
  if (!adapter) {
    throw new Error(`Unknown integration portal: ${code}`);
  }

  const sourceRow = await prisma.integrationSource.findUnique({ where: { code } });
  if (sourceRow?.circuitOpenUntil && sourceRow.circuitOpenUntil > new Date()) {
    const log = await prisma.externalSyncLog.create({
      data: {
        source: code,
        status: 'FAILED',
        recordsSynced: 0,
        modeUsed: adapter.mode,
        errorMessage: `Circuit breaker open until ${sourceRow.circuitOpenUntil.toISOString()}`,
        finishedAt: new Date(),
      },
    });
    return log;
  }

  const syncLog = await prisma.externalSyncLog.create({
    data: {
      source: code,
      status: 'RUNNING',
      modeUsed: adapter.mode,
      startedAt: new Date(),
    },
  });

  try {
    const plots = await prisma.plot.findMany({
      where: actor?.isDemo !== undefined ? { isDemo: actor.isDemo } : undefined,
      include: {
        owners: { select: { userId: true, khataReference: true } },
      },
    });
    const plotMetaMap = new Map(plots.map((p) => [p.id, { ownerId: p.ownerId, isDemo: p.isDemo }]));

    const rawRecords = await executeWithResilience(
      `Sync:${code}`,
      async () => adapter.fetchRecords({ plots }),
      { timeoutMs: 5000, maxRetries: 2 },
    );

    let syncedCount = 0;
    for (const raw of rawRecords) {
      const normalized = adapter.normalize(raw);
      await prisma.externalLandRecord.upsert({
        where: {
          plotId_source_externalRef: {
            plotId: normalized.plotId,
            source: normalized.source,
            externalRef: normalized.externalRef,
          },
        },
        update: {
          payload: normalized.payload as Prisma.InputJsonValue,
          isSimulated: normalized.isSimulated,
          fetchedAt: new Date(),
        },
        create: {
          plotId: normalized.plotId,
          source: normalized.source,
          externalRef: normalized.externalRef,
          payload: normalized.payload as Prisma.InputJsonValue,
          isSimulated: normalized.isSimulated,
        },
      });

      if (normalized.landRevenuePatch) {
        const patch = normalized.landRevenuePatch;
        const meta = plotMetaMap.get(normalized.plotId);
        await prisma.landRevenueRecord.upsert({
          where: {
            plotId_financialYear: {
              plotId: normalized.plotId,
              financialYear: patch.financialYear,
            },
          },
          update: {
            ownerId: meta?.ownerId ?? null,
            khataNo: patch.khataNo,
            khasraNo: patch.khasraNo,
            surveyNo: patch.surveyNo,
            rorRef: patch.rorRef,
            landUse: patch.landUse,
            revenueAssessment: patch.revenueAssessment,
            cessAmount: patch.cessAmount,
            arrears: patch.arrears,
            lastPaymentDate: patch.lastPaymentDate ? new Date(patch.lastPaymentDate) : null,
            paymentHistory: patch.paymentHistory as Prisma.InputJsonValue,
            source: normalized.source,
            isSimulated: normalized.isSimulated,
            isDemo: meta?.isDemo ?? false,
          },
          create: {
            plotId: normalized.plotId,
            ownerId: meta?.ownerId ?? null,
            khataNo: patch.khataNo,
            khasraNo: patch.khasraNo,
            surveyNo: patch.surveyNo,
            rorRef: patch.rorRef,
            landUse: patch.landUse,
            revenueAssessment: patch.revenueAssessment,
            cessAmount: patch.cessAmount,
            arrears: patch.arrears,
            financialYear: patch.financialYear,
            lastPaymentDate: patch.lastPaymentDate ? new Date(patch.lastPaymentDate) : null,
            paymentHistory: patch.paymentHistory as Prisma.InputJsonValue,
            source: normalized.source,
            isSimulated: normalized.isSimulated,
            isDemo: meta?.isDemo ?? false,
          },
        });
      }

      syncedCount++;
    }

    const finishedAt = new Date();
    const completed = await prisma.externalSyncLog.update({
      where: { id: syncLog.id },
      data: {
        status: 'SUCCESS',
        recordsSynced: syncedCount,
        finishedAt,
      },
    });

    await prisma.integrationSource.upsert({
      where: { code },
      update: {
        mode: adapter.mode,
        lastStatus: code === 'EPROM' ? 'PLACEHOLDER' : 'HEALTHY',
        lastSyncAt: finishedAt,
        lastSuccessAt: finishedAt,
        consecutiveFailures: 0,
        circuitOpenUntil: null,
      },
      create: {
        code,
        displayName: adapter.displayName,
        mode: adapter.mode,
        lastStatus: code === 'EPROM' ? 'PLACEHOLDER' : 'HEALTHY',
        lastSyncAt: finishedAt,
        lastSuccessAt: finishedAt,
      },
    });

    await recordAudit({
      userId: actor?.userId ?? null,
      actorEmail: actor?.email ?? 'scheduler@system.local',
      actorRole: actor?.role ?? 'SYSTEM',
      action: 'INTEGRATION_SYNC',
      resourceType: 'IntegrationSource',
      resourceId: code,
      ipAddress: actor?.ipAddress ?? '127.0.0.1',
      userAgent: actor?.userAgent ?? 'sync-engine',
      afterValue: { recordsSynced: syncedCount, mode: adapter.mode, status: 'SUCCESS' },
      severity: 'INFO',
    });

    await realtimeHub.broadcast({
      type: 'sync.completed',
      source: code,
      isDemo: actor?.isDemo,
      data: {
        source: code,
        displayName: adapter.displayName,
        recordsSynced: syncedCount,
        mode: adapter.mode,
        finishedAt: finishedAt.toISOString(),
      },
    });

    return completed;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const finishedAt = new Date();
    const failures = (sourceRow?.consecutiveFailures ?? 0) + 1;
    const openCircuit = failures >= CIRCUIT_BREAKER_THRESHOLD;

    await prisma.integrationSource.upsert({
      where: { code },
      update: {
        lastStatus: openCircuit ? 'DOWN' : 'DEGRADED',
        lastSyncAt: finishedAt,
        consecutiveFailures: failures,
        circuitOpenUntil: openCircuit ? new Date(Date.now() + CIRCUIT_OPEN_MS) : null,
      },
      create: {
        code,
        displayName: adapter.displayName,
        mode: adapter.mode,
        lastStatus: 'DEGRADED',
        lastSyncAt: finishedAt,
        consecutiveFailures: failures,
      },
    });

    const failedLog = await prisma.externalSyncLog.update({
      where: { id: syncLog.id },
      data: {
        status: 'FAILED',
        errorMessage: message.slice(0, 500),
        finishedAt,
      },
    });

    await recordAudit({
      userId: actor?.userId ?? null,
      actorEmail: actor?.email ?? 'scheduler@system.local',
      actorRole: actor?.role ?? 'SYSTEM',
      action: 'INTEGRATION_SYNC_FAILED',
      resourceType: 'IntegrationSource',
      resourceId: code,
      ipAddress: actor?.ipAddress ?? '127.0.0.1',
      afterValue: { error: message.slice(0, 300), consecutiveFailures: failures },
      severity: 'WARNING',
    });

    return failedLog;
  }
}

export async function syncAllPortals(actor?: {
  userId?: string;
  email?: string;
  role?: string;
  isDemo?: boolean;
  ipAddress?: string;
  userAgent?: string;
}) {
  const codes = Object.keys(adapters) as PortalCode[];
  const results = [];
  for (const code of codes) {
    results.push(await syncPortal(code, actor));
  }
  return results;
}

import type { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma.ts';

export interface AuditInput {
  userId?: string | null;
  actorEmail?: string | null;
  actorRole?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  beforeValue?: unknown;
  afterValue?: unknown;
  severity?: 'INFO' | 'WARNING' | 'CRITICAL';
}

export async function recordAudit(input: AuditInput): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        userId: input.userId ?? null,
        actorEmail: input.actorEmail ?? null,
        actorRole: input.actorRole ?? null,
        action: input.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId ?? null,
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ? input.userAgent.slice(0, 255) : null,
        beforeValue: input.beforeValue !== undefined ? (input.beforeValue as Prisma.InputJsonValue) : undefined,
        afterValue: input.afterValue !== undefined ? (input.afterValue as Prisma.InputJsonValue) : undefined,
        severity: input.severity ?? 'INFO',
      },
    });
  } catch (err) {
    console.error('Failed to record audit log:', err);
  }
}

export interface SecurityEventInput {
  eventType: string;
  severity?: 'WARNING' | 'HIGH' | 'CRITICAL';
  userId?: string | null;
  ipAddress?: string | null;
  details?: unknown;
}

export async function recordSecurityEvent(input: SecurityEventInput): Promise<void> {
  try {
    await prisma.securityEvent.create({
      data: {
        eventType: input.eventType,
        severity: input.severity ?? 'WARNING',
        userId: input.userId ?? null,
        ipAddress: input.ipAddress ?? null,
        details: input.details !== undefined ? (input.details as Prisma.InputJsonValue) : undefined,
      },
    });
  } catch (err) {
    console.error('Failed to record security event:', err);
  }
}

export async function queryAuditLogs(filters: {
  action?: string;
  severity?: string;
  userId?: string;
  isDemo?: boolean;
  limit?: number;
}) {
  const where: Prisma.AuditLogWhereInput = {};
  if (filters.action) where.action = filters.action;
  if (filters.severity) where.severity = filters.severity;
  if (filters.userId) where.userId = filters.userId;
  if (filters.isDemo !== undefined) where.user = { isDemo: filters.isDemo };

  return prisma.auditLog.findMany({
    where,
    include: {
      user: { select: { id: true, name: true, role: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: Math.min(filters.limit ?? 100, 250),
  });
}

export async function querySecurityEvents(limit = 50) {
  return prisma.securityEvent.findMany({
    orderBy: { createdAt: 'desc' },
    take: Math.min(limit, 200),
  });
}

export async function resolveSecurityEvent(id: string) {
  return prisma.securityEvent.update({
    where: { id },
    data: { resolved: true },
  });
}

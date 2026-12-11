import type { Response } from 'express';
import { prisma } from '../config/prisma.ts';
import { canUserAccessPlot, ROLES } from '../utils/rbac.ts';

export interface StreamClient {
  id: string;
  sessionId: string;
  userId: string;
  role: string;
  districtScope: string;
  isDemo: boolean;
  res: Response;
}

export type RealtimeEventType =
  | 'plot.created'
  | 'plot.updated'
  | 'plot.stage_changed'
  | 'survey.submitted'
  | 'survey.approved'
  | 'survey.returned'
  | 'compensation.status_changed'
  | 'sync.completed'
  | 'grievance.created'
  | 'grievance.updated'
  | 'audit.logged';

export interface RealtimeEventPayload {
  type: RealtimeEventType;
  plotId?: string;
  projectId?: string;
  source?: string;
  isDemo?: boolean;
  data: Record<string, unknown>;
  timestamp: string;
}

const MAX_CONNECTIONS_PER_USER = 5;

class RealtimeHub {
  private clients: Map<string, StreamClient> = new Map();

  addClient(client: StreamClient): boolean {
    const userClients = Array.from(this.clients.values()).filter((c) => c.userId === client.userId);
    if (userClients.length >= MAX_CONNECTIONS_PER_USER) {
      return false;
    }
    this.clients.set(client.id, client);
    return true;
  }

  removeClient(clientId: string): void {
    this.clients.delete(clientId);
  }

  closeBySession(sessionId: string): void {
    for (const [id, client] of this.clients.entries()) {
      if (client.sessionId === sessionId) {
        try {
          client.res.write(`event: session_ended\ndata: ${JSON.stringify({ reason: 'Session terminated' })}\n\n`);
          client.res.end();
        } catch {
          // ignore closed socket
        }
        this.clients.delete(id);
      }
    }
  }

  closeByUser(userId: string): void {
    for (const [id, client] of this.clients.entries()) {
      if (client.userId === userId) {
        try {
          client.res.write(`event: session_ended\ndata: ${JSON.stringify({ reason: 'Session invalidated' })}\n\n`);
          client.res.end();
        } catch {
          // ignore
        }
        this.clients.delete(id);
      }
    }
  }

  getConnectionCount(): number {
    return this.clients.size;
  }

  async broadcast(event: Omit<RealtimeEventPayload, 'timestamp'>): Promise<void> {
    if (this.clients.size === 0) return;

    const fullEvent: RealtimeEventPayload = {
      ...event,
      timestamp: new Date().toISOString(),
    };

    let plotAccessRecord: {
      ownerId: string | null;
      isDemo: boolean;
      district: string;
      project: { district: string } | null;
      assignedSurveyorId: string | null;
      owners: Array<{ userId: string }>;
    } | null = null;

    if (event.plotId) {
      plotAccessRecord = await prisma.plot.findUnique({
        where: { id: event.plotId },
        select: {
          ownerId: true,
          isDemo: true,
          district: true,
          project: { select: { district: true } },
          assignedSurveyorId: true,
          owners: { select: { userId: true } },
        },
      });
    }

    for (const [id, client] of this.clients.entries()) {
      // Verify session is still active in DB
      const session = await prisma.session.findUnique({
        where: { id: client.sessionId },
        select: { expiresAt: true },
      });

      if (!session || session.expiresAt < new Date()) {
        this.closeBySession(client.sessionId);
        continue;
      }

      // Role, tenant & ownership scoping per event
      let allowed = false;
      if (event.type === 'sync.completed') {
        const tenantMatch = event.isDemo === undefined || event.isDemo === client.isDemo;
        allowed =
          tenantMatch &&
          (client.role === ROLES.SUPER_ADMIN ||
            client.role === ROLES.ACQUISITION_OFFICER ||
            client.role === ROLES.FINANCE_OFFICER ||
            client.role === ROLES.SURVEY_OFFICER);
      } else if (event.type === 'audit.logged') {
        const tenantMatch = event.isDemo === undefined || event.isDemo === client.isDemo;
        allowed = tenantMatch && client.role === ROLES.SUPER_ADMIN;
      } else if (plotAccessRecord) {
        allowed = canUserAccessPlot({
          userId: client.userId,
          role: client.role,
          districtScope: client.districtScope,
          isDemo: client.isDemo,
          plot: plotAccessRecord,
        });
      }

      if (!allowed) continue;

      try {
        client.res.write(`event: ${fullEvent.type}\ndata: ${JSON.stringify(fullEvent)}\n\n`);
      } catch {
        this.clients.delete(id);
      }
    }
  }
}

export const realtimeHub = new RealtimeHub();

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, setCsrfToken } from '../services/api.ts';
import type { UserProfile } from '../types/portal.ts';

export interface RealtimeNotice {
  id: string;
  type: string;
  message: string;
  timestamp: string;
  plotId?: string;
  data?: Record<string, unknown>;
}

export type StreamStatus = 'connected' | 'reconnecting' | 'disconnected';

interface AuthContextValue {
  user: UserProfile | null;
  mfaRequired: boolean;
  loading: boolean;
  streamConnected: boolean;
  streamStatus: StreamStatus;
  lastEvent: RealtimeNotice | null;
  eventTick: number;
  login: (email: string, password: string) => Promise<{ mfaRequired: boolean }>;
  verifyMfa: (code: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [loading, setLoading] = useState(true);
  const [streamStatus, setStreamStatus] = useState<StreamStatus>('disconnected');
  const [lastEvent, setLastEvent] = useState<RealtimeNotice | null>(null);
  const [eventTick, setEventTick] = useState(0);

  const streamConnected = streamStatus === 'connected';

  const refreshSession = useCallback(async () => {
    try {
      const res = await api.get('/auth/me');
      setCsrfToken(res.data.csrfToken);
      setUser(res.data.user);
      const needsMfa = (res.data.user.mfaMandatory || res.data.user.mfaEnabled) && !res.data.mfaVerified;
      setMfaRequired(needsMfa);
    } catch {
      setUser(null);
      setMfaRequired(false);
      setCsrfToken(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  useEffect(() => {
    if (!user || mfaRequired) {
      setStreamStatus('disconnected');
      return;
    }

    setStreamStatus('reconnecting');
    const es = new EventSource('/api/events/stream', { withCredentials: true });
    const handleEvent = (type: string, ev: MessageEvent) => {
      try {
        const parsed = JSON.parse(ev.data) as {
          plotId?: string;
          timestamp?: string;
          data?: Record<string, unknown>;
        };
        setLastEvent({
          id: `${Date.now()}-${Math.random()}`,
          type,
          message: formatEventSummary(type, parsed as Record<string, unknown>),
          timestamp: parsed.timestamp || new Date().toISOString(),
          plotId: parsed.plotId || (typeof parsed.data?.plotId === 'string' ? parsed.data.plotId : undefined),
          data: parsed.data || {},
        });
        setEventTick((t) => t + 1);
      } catch {
        // ignore parse issue
      }
    };

    es.addEventListener('connected', () => setStreamStatus('connected'));
    es.addEventListener('plot.stage_changed', (e) => handleEvent('plot.stage_changed', e as MessageEvent));
    es.addEventListener('survey.submitted', (e) => handleEvent('survey.submitted', e as MessageEvent));
    es.addEventListener('survey.approved', (e) => handleEvent('survey.approved', e as MessageEvent));
    es.addEventListener('survey.returned', (e) => handleEvent('survey.returned', e as MessageEvent));
    es.addEventListener('compensation.status_changed', (e) =>
      handleEvent('compensation.status_changed', e as MessageEvent),
    );
    es.addEventListener('sync.completed', (e) => handleEvent('sync.completed', e as MessageEvent));
    es.addEventListener('grievance.updated', (e) => handleEvent('grievance.updated', e as MessageEvent));
    es.addEventListener('session_ended', () => {
      es.close();
      setStreamStatus('disconnected');
      setUser(null);
    });
    es.onerror = () => {
      setStreamStatus('reconnecting');
    };

    return () => {
      es.close();
      setStreamStatus('disconnected');
    };
  }, [user, mfaRequired]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await api.post('/auth/login', { email, password });
    setCsrfToken(res.data.csrfToken);
    setUser(res.data.user);
    const needsMfa = Boolean(res.data.mfaRequired);
    setMfaRequired(needsMfa);
    return { mfaRequired: needsMfa };
  }, []);

  const verifyMfa = useCallback(async (code: string) => {
    const res = await api.post('/auth/mfa/verify', { code });
    setUser(res.data.user);
    setMfaRequired(false);
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // ignore if already expired
    } finally {
      setUser(null);
      setMfaRequired(false);
      setCsrfToken(null);
      setStreamStatus('disconnected');
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        mfaRequired,
        loading,
        streamConnected,
        streamStatus,
        lastEvent,
        eventTick,
        login,
        verifyMfa,
        logout,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

function formatEventSummary(type: string, payload: Record<string, unknown>): string {
  const data = (payload.data || {}) as Record<string, unknown>;
  switch (type) {
    case 'plot.stage_changed':
      return `Plot ${data.plotCode ?? ''} moved to ${String(data.toStage ?? '').replace(/_/g, ' ')}`;
    case 'survey.submitted':
      return `Survey submitted for ${data.plotCode ?? ''}`;
    case 'survey.approved':
      return `Survey approved for ${data.plotCode ?? ''}`;
    case 'survey.returned':
      return `Survey returned for revision (${data.plotCode ?? ''})`;
    case 'compensation.status_changed':
      return `Compensation ${data.plotCode ?? ''} updated to ${data.status ?? ''}`;
    case 'sync.completed':
      return `Portal sync completed: ${data.displayName ?? data.source ?? ''} (${data.recordsSynced ?? 0} records)`;
    case 'grievance.updated':
      return `Grievance ${data.ticketNo ?? ''} updated to ${data.status ?? ''}`;
    default:
      return 'Live portal update received';
  }
}

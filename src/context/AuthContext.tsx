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

export interface RegisterPayload {
  name: string;
  mobile?: string;
  email: string;
  password: string;
  confirmPassword: string;
  district: string;
  consentAccepted: boolean;
  otpChannel: 'EMAIL' | 'MOBILE';
}

export interface RegisterResponse {
  verificationRequired: boolean;
  email: string;
  channel: 'EMAIL' | 'MOBILE';
  targetMasked: string;
  expiresInSeconds: number;
  devPreviewOtp?: string;
}

interface AuthContextValue {
  user: UserProfile | null;
  mfaRequired: boolean;
  mfaEnrolled: boolean;
  loading: boolean;
  demoMode: boolean;
  sessionIdleTimeoutMs: number;
  sessionNotice: string | null;
  clearSessionNotice: () => void;
  streamConnected: boolean;
  streamStatus: StreamStatus;
  lastEvent: RealtimeNotice | null;
  eventTick: number;
  login: (email: string, password: string) => Promise<{ mfaRequired: boolean; mfaEnrolled: boolean; user: UserProfile }>;
  demoLogin: (email: string) => Promise<{ mfaRequired: boolean; mfaEnrolled: boolean; user: UserProfile }>;
  register: (payload: RegisterPayload) => Promise<RegisterResponse>;
  verifyOtp: (email: string, otp: string) => Promise<{ user: UserProfile }>;
  resendOtp: (email: string, channel: 'EMAIL' | 'MOBILE') => Promise<{ devPreviewOtp?: string; channel: string }>;
  verifyMfa: (code: string) => Promise<UserProfile>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaEnrolled, setMfaEnrolled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [demoMode, setDemoMode] = useState(false);
  const [sessionIdleTimeoutMs, setSessionIdleTimeoutMs] = useState(15 * 60 * 1000);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [streamStatus, setStreamStatus] = useState<StreamStatus>('disconnected');
  const [lastEvent, setLastEvent] = useState<RealtimeNotice | null>(null);
  const [eventTick, setEventTick] = useState(0);

  const streamConnected = streamStatus === 'connected';
  const clearSessionNotice = useCallback(() => setSessionNotice(null), []);

  const refreshSession = useCallback(async () => {
    try {
      const [configRes, meRes] = await Promise.allSettled([api.get('/auth/config'), api.get('/auth/me')]);
      if (configRes.status === 'fulfilled') {
        setDemoMode(Boolean(configRes.value.data?.demoMode));
        if (typeof configRes.value.data?.sessionIdleTimeoutMs === 'number') {
          setSessionIdleTimeoutMs(configRes.value.data.sessionIdleTimeoutMs);
        }
      }
      if (meRes.status === 'fulfilled') {
        setCsrfToken(meRes.value.data.csrfToken);
        setUser(meRes.value.data.user);
        const enrolled = Boolean(meRes.value.data.mfaEnrolled ?? meRes.value.data.user?.mfaEnabled);
        setMfaEnrolled(enrolled);
        const needsMfa =
          (meRes.value.data.user.mfaMandatory || meRes.value.data.user.mfaEnabled) &&
          !meRes.value.data.mfaVerified;
        setMfaRequired(needsMfa);
      } else {
        setUser(null);
        setMfaRequired(false);
        setMfaEnrolled(false);
        setCsrfToken(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  // Listen for API 401 session timeouts
  useEffect(() => {
    const onExpired = () => {
      setUser(null);
      setMfaRequired(false);
      setCsrfToken(null);
      setStreamStatus('disconnected');
      setSessionNotice('Your session timed out due to inactivity. Please sign in again.');
    };
    window.addEventListener('portal-session-expired', onExpired);
    return () => window.removeEventListener('portal-session-expired', onExpired);
  }, []);

  // Client-side inactivity auto-logout matching server session timeout
  useEffect(() => {
    if (!user) return;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const resetTimer = () => {
      if (timeoutId) clearTimeout(timeoutId);
      timeoutId = setTimeout(async () => {
        try {
          await api.post('/auth/logout');
        } catch {
          // ignore
        }
        setUser(null);
        setMfaRequired(false);
        setCsrfToken(null);
        setStreamStatus('disconnected');
        setSessionNotice('Signed out automatically after inactivity timeout for your security.');
      }, sessionIdleTimeoutMs);
    };

    resetTimer();
    const events: Array<keyof WindowEventMap> = ['mousedown', 'keydown', 'scroll', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));

    return () => {
      if (timeoutId) clearTimeout(timeoutId);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [user, sessionIdleTimeoutMs]);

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
    es.addEventListener('plot.created', (e) => handleEvent('plot.created', e as MessageEvent));
    es.addEventListener('plot.updated', (e) => handleEvent('plot.updated', e as MessageEvent));
    es.addEventListener('plot.stage_changed', (e) => handleEvent('plot.stage_changed', e as MessageEvent));
    es.addEventListener('survey.submitted', (e) => handleEvent('survey.submitted', e as MessageEvent));
    es.addEventListener('survey.approved', (e) => handleEvent('survey.approved', e as MessageEvent));
    es.addEventListener('survey.returned', (e) => handleEvent('survey.returned', e as MessageEvent));
    es.addEventListener('compensation.status_changed', (e) =>
      handleEvent('compensation.status_changed', e as MessageEvent),
    );
    es.addEventListener('sync.completed', (e) => handleEvent('sync.completed', e as MessageEvent));
    es.addEventListener('grievance.created', (e) => handleEvent('grievance.created', e as MessageEvent));
    es.addEventListener('grievance.updated', (e) => handleEvent('grievance.updated', e as MessageEvent));
    es.addEventListener('audit.logged', (e) => handleEvent('audit.logged', e as MessageEvent));
    es.addEventListener('session_ended', () => {
      es.close();
      setStreamStatus('disconnected');
      setUser(null);
      setSessionNotice('Session ended. Please sign in again.');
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
    setSessionNotice(null);
    const needsMfa = Boolean(res.data.mfaRequired);
    const enrolled = Boolean(res.data.mfaEnrolled ?? res.data.user?.mfaEnabled);
    setMfaRequired(needsMfa);
    setMfaEnrolled(enrolled);
    return { mfaRequired: needsMfa, mfaEnrolled: enrolled, user: res.data.user as UserProfile };
  }, []);

  const demoLogin = useCallback(async (email: string) => {
    const res = await api.post('/auth/demo-login', { email });
    setCsrfToken(res.data.csrfToken);
    setUser(res.data.user);
    setSessionNotice(null);
    const needsMfa = Boolean(res.data.mfaRequired);
    const enrolled = Boolean(res.data.mfaEnrolled ?? res.data.user?.mfaEnabled);
    setMfaRequired(needsMfa);
    setMfaEnrolled(enrolled);
    return { mfaRequired: needsMfa, mfaEnrolled: enrolled, user: res.data.user as UserProfile };
  }, []);

  const register = useCallback(async (payload: RegisterPayload) => {
    const res = await api.post('/auth/register', payload);
    return res.data as RegisterResponse;
  }, []);

  const verifyOtp = useCallback(async (email: string, otp: string) => {
    const res = await api.post('/auth/verify-otp', { email, otp });
    setCsrfToken(res.data.csrfToken);
    setUser(res.data.user);
    setSessionNotice(null);
    setMfaRequired(false);
    setMfaEnrolled(false);
    return { user: res.data.user as UserProfile };
  }, []);

  const resendOtp = useCallback(async (email: string, channel: 'EMAIL' | 'MOBILE') => {
    const res = await api.post('/auth/resend-otp', { email, channel });
    return res.data as { devPreviewOtp?: string; channel: string };
  }, []);

  const verifyMfa = useCallback(async (code: string) => {
    const res = await api.post('/auth/mfa/verify', { code });
    setUser(res.data.user);
    setMfaRequired(false);
    setMfaEnrolled(true);
    return res.data.user as UserProfile;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // ignore if already expired
    } finally {
      setUser(null);
      setMfaRequired(false);
      setMfaEnrolled(false);
      setCsrfToken(null);
      setStreamStatus('disconnected');
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        mfaRequired,
        mfaEnrolled,
        loading,
        demoMode,
        sessionIdleTimeoutMs,
        sessionNotice,
        clearSessionNotice,
        streamConnected,
        streamStatus,
        lastEvent,
        eventTick,
        login,
        demoLogin,
        register,
        verifyOtp,
        resendOtp,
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
    case 'plot.created':
      return `New parcel ${data.plotCode ?? ''} submitted (${data.village ?? ''})`;
    case 'plot.updated':
      return `Plot ${data.plotCode ?? ''} linked to ${data.projectCode ?? 'corridor'}`;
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
    case 'grievance.created':
      return `New grievance ${data.ticketNo ?? ''} filed for ${data.plotCode ?? ''}`;
    case 'grievance.updated':
      return `Grievance ${data.ticketNo ?? ''} updated to ${data.status ?? ''}`;
    case 'audit.logged':
      return String(data.summary ?? `${data.action ?? 'Activity'} recorded`);
    default:
      return 'Live portal update received';
  }
}

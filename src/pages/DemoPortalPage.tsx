import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FlaskConical, KeyRound, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { api } from '../services/api.ts';

const DEMO_PERSONAS = [
  { label: 'Landowner (Ramesh Patel)', email: 'ramesh.patel@example.in', role: 'LANDOWNER', note: 'Owns 4 parcels in multiple stages' },
  { label: 'Landowner (Lakshmi Devi)', email: 'lakshmi.devi@example.in', role: 'LANDOWNER', note: 'Separate landowner tenant isolation' },
  { label: 'Super Admin', email: 'admin@laportal.gov.in', role: 'SUPER_ADMIN', note: 'Staff management, audit & demo reset' },
  { label: 'Acquisition Officer (CALA)', email: 'cala.officer@laportal.gov.in', role: 'ACQUISITION_OFFICER', note: 'Stage advancement & survey approvals' },
  { label: 'Survey Officer', email: 'surveyor.kiran@laportal.gov.in', role: 'SURVEY_OFFICER', note: 'ETS measurement queue' },
  { label: 'Finance Officer', email: 'finance.nair@laportal.gov.in', role: 'FINANCE_OFFICER', note: 'PFMS compensation disbursement' },
  { label: 'Grievance Officer', email: 'grievance.verma@laportal.gov.in', role: 'GRIEVANCE_OFFICER', note: 'Citizen dispute resolution' },
];

export function DemoPortalPage() {
  const { loading, demoMode, demoLogin, verifyMfa, mfaRequired } = useAuth();
  const navigate = useNavigate();
  const [busyEmail, setBusyEmail] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-sm text-slate-600">
        Loading sandbox configuration...
      </div>
    );
  }

  if (!demoMode) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-lg p-6 space-y-3 text-center">
          <h1 className="text-lg font-bold text-slate-900">Demo Sandbox Disabled</h1>
          <p className="text-sm text-slate-600">
            This deployment is running in production security mode. Please sign in with a verified account.
          </p>
          <Link
            to="/login"
            className="inline-block px-4 py-2 text-sm font-medium bg-blue-700 text-white rounded-md hover:bg-blue-800"
          >
            Go to Sign In
          </Link>
        </div>
      </div>
    );
  }

  async function handleDemoClick(email: string) {
    setBusyEmail(email);
    setError(null);
    try {
      const res = await demoLogin(email);
      if (!res.mfaRequired) {
        navigate(res.user.role === 'LANDOWNER' ? '/landowner/dashboard' : '/');
      }
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      setError(msg || 'Demo login failed');
    } finally {
      setBusyEmail(null);
    }
  }

  async function handleFillDevTotp() {
    if (!import.meta.env.DEV) return;
    try {
      const res = await api.get('/auth/dev-totp');
      setMfaCode(res.data.code);
    } catch {
      setError('Unable to fetch dev TOTP helper');
    }
  }

  async function handleMfaVerify(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const verified = await verifyMfa(mfaCode);
      navigate(verified.role === 'LANDOWNER' ? '/landowner/dashboard' : '/');
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      setError(msg || 'Invalid MFA code');
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-10 px-4">
      <div className="max-w-2xl w-full mx-auto bg-white border border-slate-200 rounded-lg p-7 space-y-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-amber-700">
              <FlaskConical className="w-4 h-4" />
              <span className="text-xs font-semibold uppercase tracking-wider">Isolated Demo Environment</span>
            </div>
            <h1 className="text-xl font-bold text-slate-900">Portal Role Sandbox Launcher</h1>
            <p className="text-xs text-slate-600">
              Demo sessions run inside an isolated synthetic dataset and never access real landowner registrations.
            </p>
          </div>
          <Link to="/login" className="text-xs font-medium text-blue-700 hover:underline">
            &larr; Production Sign In
          </Link>
        </div>

        {error && (
          <div role="alert" className="border border-red-200 bg-red-50 text-red-800 text-xs px-3.5 py-2.5 rounded-md">
            {error}
          </div>
        )}

        {mfaRequired ? (
          <form onSubmit={handleMfaVerify} className="space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <KeyRound className="w-4 h-4 text-blue-700" />
              Complete Officer MFA Challenge
            </div>
            <input
              type="text"
              required
              value={mfaCode}
              onChange={(e) => setMfaCode(e.target.value)}
              placeholder="6-digit TOTP code"
              className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm font-mono-tabular"
            />
            <div className="flex gap-2">
              {import.meta.env.DEV && (
                <button
                  type="button"
                  onClick={() => void handleFillDevTotp()}
                  className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-md bg-slate-50 hover:bg-slate-100"
                >
                  Fill Dev TOTP
                </button>
              )}
              <button
                type="submit"
                className="flex-1 px-4 py-2 text-sm font-medium bg-blue-700 text-white rounded-md hover:bg-blue-800"
              >
                Verify & Launch
              </button>
            </div>
          </form>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {DEMO_PERSONAS.map((persona) => (
              <button
                key={persona.email}
                type="button"
                disabled={busyEmail !== null}
                onClick={() => void handleDemoClick(persona.email)}
                className="text-left p-3.5 border border-slate-200 rounded-lg hover:border-blue-400 hover:bg-blue-50/40 transition-colors space-y-1 disabled:opacity-50"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-sm text-slate-900">{persona.label}</span>
                  <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0" />
                </div>
                <p className="text-[11px] font-mono-tabular text-slate-500">{persona.email}</p>
                <p className="text-xs text-slate-600">{persona.note}</p>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

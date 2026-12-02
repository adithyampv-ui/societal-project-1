import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck, KeyRound } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { api } from '../services/api.ts';

const DEV_ACCOUNTS = import.meta.env.DEV
  ? [
      { label: 'Super Admin', email: 'admin@laportal.gov.in' },
      { label: 'Acquisition Officer', email: 'cala.officer@laportal.gov.in' },
      { label: 'Survey Officer', email: 'surveyor.kiran@laportal.gov.in' },
      { label: 'Finance Officer', email: 'finance.nair@laportal.gov.in' },
      { label: 'Grievance Officer', email: 'grievance.verma@laportal.gov.in' },
      { label: 'Landowner (Ramesh)', email: 'ramesh.patel@example.in' },
      { label: 'Landowner (Lakshmi)', email: 'lakshmi.devi@example.in' },
    ]
  : [];

export function LoginPage() {
  const { login, verifyMfa, mfaRequired } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState<'login' | 'forgot' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await login(email, password);
      if (!res.mfaRequired) {
        navigate('/');
      }
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      setError(msg || 'Sign in failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleMfaSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await verifyMfa(mfaCode);
      navigate('/');
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      setError(msg || 'Invalid MFA code');
    } finally {
      setBusy(false);
    }
  }

  async function handleFillDevTotp() {
    if (!import.meta.env.DEV) return;
    setError(null);
    try {
      const res = await api.get('/auth/dev-totp');
      setMfaCode(res.data.code);
    } catch {
      setError('Unable to fetch dev TOTP helper');
    }
  }

  async function handleForgotSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.post('/auth/forgot-password', { email });
      setNotice(res.data.message);
      if (import.meta.env.DEV && res.data.devPreviewResetToken) {
        setResetToken(res.data.devPreviewResetToken);
        setMode('reset');
      }
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      setError(msg || 'Request failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleResetSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.post('/auth/reset-password', { token: resetToken, newPassword });
      setNotice(res.data.message);
      setMode('login');
      setPassword('');
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      setError(msg || 'Reset failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-10 px-4">
      <div className="max-w-md w-full mx-auto bg-white border border-slate-200 rounded-lg p-7 space-y-6">
        <div className="space-y-1.5 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2 text-blue-700">
            <ShieldCheck className="w-5 h-5" />
            <span className="text-xs font-semibold uppercase tracking-wider">Statutory Infrastructure Registry</span>
          </div>
          <h1 className="text-xl font-bold text-slate-900">Land Acquisition Portal</h1>
          <p className="text-sm text-slate-600">
            {mfaRequired
              ? 'Enter your authenticator TOTP code or a single-use recovery code.'
              : 'Sign in with your assigned department or landowner credentials.'}
          </p>
        </div>

        {error && (
          <div role="alert" className="border border-red-200 bg-red-50 text-red-800 text-sm px-3.5 py-2.5 rounded-md">
            {error}
          </div>
        )}
        {notice && (
          <div className="border border-emerald-200 bg-emerald-50 text-emerald-800 text-sm px-3.5 py-2.5 rounded-md">
            {notice}
          </div>
        )}

        {mfaRequired ? (
          <form onSubmit={handleMfaSubmit} className="space-y-4">
            <div>
              <label htmlFor="mfa-code" className="block text-xs font-medium text-slate-700 mb-1.5">
                6-Digit TOTP Code or Recovery Code
              </label>
              <input
                id="mfa-code"
                type="text"
                required
                autoFocus
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                placeholder="123456 or REC-..."
                className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm font-mono-tabular"
              />
            </div>

            {import.meta.env.DEV && (
              <button
                type="button"
                onClick={handleFillDevTotp}
                className="w-full px-3 py-2 text-xs font-medium border border-slate-300 bg-slate-50 text-slate-700 rounded-md hover:bg-slate-100"
              >
                Use Dev Authenticator Code (Non-Production Only)
              </button>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full px-4 py-2.5 text-sm font-medium bg-blue-700 text-white rounded-md hover:bg-blue-800 disabled:opacity-50"
            >
              {busy ? 'Verifying...' : 'Verify Multi-Factor Authentication'}
            </button>
          </form>
        ) : mode === 'login' ? (
          <>
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div>
                <label htmlFor="login-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Email Address
                </label>
                <input
                  id="login-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="officer@laportal.gov.in"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                />
              </div>
              <div>
                <label htmlFor="login-password" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Password
                </label>
                <input
                  id="login-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                />
              </div>

              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => setMode('forgot')}
                  className="text-blue-700 hover:underline font-medium inline-flex items-center gap-1"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  Forgot password?
                </button>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full px-4 py-2.5 text-sm font-medium bg-blue-700 text-white rounded-md hover:bg-blue-800 disabled:opacity-50"
              >
                {busy ? 'Signing in...' : 'Sign In'}
              </button>
            </form>

            {import.meta.env.DEV && DEV_ACCOUNTS.length > 0 && (
              <div className="border-t border-slate-200 pt-4 space-y-2">
                <p className="text-xs font-semibold text-slate-700">Development Demo Accounts</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {DEV_ACCOUNTS.map((acc) => (
                    <button
                      key={acc.email}
                      type="button"
                      onClick={() => {
                        setEmail(acc.email);
                        setPassword('Portal@2026!');
                      }}
                      className="text-left px-2.5 py-1.5 text-xs border border-slate-200 rounded hover:bg-slate-50 text-slate-700 truncate"
                    >
                      {acc.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        ) : mode === 'forgot' ? (
          <form onSubmit={handleForgotSubmit} className="space-y-4">
            <div>
              <label htmlFor="forgot-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                Registered Email Address
              </label>
              <input
                id="forgot-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setMode('login')}
                className="px-4 py-2 text-sm border border-slate-300 rounded-md text-slate-700 hover:bg-slate-50"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex-1 px-4 py-2 text-sm font-medium bg-blue-700 text-white rounded-md hover:bg-blue-800"
              >
                Request Reset Token
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleResetSubmit} className="space-y-4">
            <div>
              <label htmlFor="reset-token" className="block text-xs font-medium text-slate-700 mb-1.5">
                Single-Use Reset Token
              </label>
              <input
                id="reset-token"
                type="text"
                required
                value={resetToken}
                onChange={(e) => setResetToken(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md text-xs font-mono-tabular"
              />
            </div>
            <div>
              <label htmlFor="reset-new-pwd" className="block text-xs font-medium text-slate-700 mb-1.5">
                New Strong Password
              </label>
              <input
                id="reset-new-pwd"
                type="password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setMode('login')}
                className="px-4 py-2 text-sm border border-slate-300 rounded-md text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex-1 px-4 py-2 text-sm font-medium bg-blue-700 text-white rounded-md hover:bg-blue-800"
              >
                Confirm Password Reset
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

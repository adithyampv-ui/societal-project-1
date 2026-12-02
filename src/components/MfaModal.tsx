import { useState } from 'react';
import { X, ShieldCheck, KeyRound } from 'lucide-react';
import { api } from '../services/api.ts';
import { useAuth } from '../context/AuthContext.tsx';

export function MfaModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, refreshSession, logout } = useAuth();
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [secretBase32, setSecretBase32] = useState<string | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [totpCode, setTotpCode] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!open || !user) return null;

  async function handleSetupMfa() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await api.post('/auth/mfa/setup');
      setQrDataUrl(res.data.qrDataUrl);
      setSecretBase32(res.data.secretBase32);
      setRecoveryCodes(res.data.recoveryCodes || []);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      setError(msg || 'Failed to generate MFA secret');
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmTotp(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await api.post('/auth/mfa/verify', { code: totpCode });
      await refreshSession();
      setMessage('Authenticator MFA enabled and verified.');
      setTotpCode('');
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      setError(msg || 'Invalid authenticator code');
    } finally {
      setBusy(false);
    }
  }

  async function handlePasswordChange(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await api.post('/auth/change-password', { currentPassword, newPassword });
      setMessage('Password updated. Signing out active sessions...');
      setTimeout(() => {
        void logout();
      }, 900);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      setError(msg || 'Password update failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="security-dialog-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-6">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-blue-700" />
            <h2 id="security-dialog-title" className="text-lg font-semibold text-slate-900">
              Account Security & MFA
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close security settings"
            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="border border-red-200 bg-red-50 text-red-800 text-sm px-3.5 py-2.5 rounded-md">
            {error}
          </div>
        )}
        {message && (
          <div className="border border-emerald-200 bg-emerald-50 text-emerald-800 text-sm px-3.5 py-2.5 rounded-md">
            {message}
          </div>
        )}

        <div className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">TOTP Authenticator App</h3>
              <p className="text-xs text-slate-600">
                Status: {user.mfaEnabled ? 'Enabled' : 'Not enrolled'}
                {user.mfaMandatory ? ' · Required for your role' : ' · Optional'}
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={handleSetupMfa}
              className="px-3.5 py-2 text-xs font-medium bg-blue-700 text-white rounded-md hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {user.mfaEnabled ? 'Rotate TOTP Secret' : 'Configure TOTP'}
            </button>
          </div>

          {qrDataUrl && (
            <div className="border border-slate-200 rounded-md p-4 bg-slate-50 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex flex-col items-center gap-2">
                <img src={qrDataUrl} alt="Authenticator TOTP QR code" className="w-40 h-40 border border-slate-200 bg-white p-1" />
                <p className="text-xs font-mono-tabular text-slate-600 break-all text-center">{secretBase32}</p>
              </div>
              <div className="space-y-3">
                <div>
                  <p className="text-xs font-semibold text-slate-800">Single-Use Recovery Codes</p>
                  <ul className="mt-1 grid grid-cols-2 gap-1 font-mono-tabular text-xs text-slate-700">
                    {recoveryCodes.map((c) => (
                      <li key={c} className="bg-white border border-slate-200 px-2 py-1 rounded">
                        {c}
                      </li>
                    ))}
                  </ul>
                </div>
                <form onSubmit={handleConfirmTotp} className="space-y-2">
                  <label htmlFor="mfa-verify-input" className="block text-xs font-medium text-slate-700">
                    Verify 6-digit code from app
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="mfa-verify-input"
                      type="text"
                      value={totpCode}
                      onChange={(e) => setTotpCode(e.target.value)}
                      placeholder="123456"
                      className="flex-1 px-3 py-1.5 text-sm border border-slate-300 rounded-md font-mono-tabular"
                    />
                    <button
                      type="submit"
                      disabled={busy || !totpCode}
                      className="px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 whitespace-nowrap shrink-0"
                    >
                      Verify
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>

        <div className="border-t border-slate-200 pt-4 space-y-3">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-slate-600" />
            <h3 className="text-sm font-semibold text-slate-900">Change Password</h3>
          </div>
          <p className="text-xs text-slate-600">
            Minimum 10 characters with uppercase, lowercase, digit, and special character. Changing password signs out all sessions.
          </p>
          <form onSubmit={handlePasswordChange} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="cur-pwd" className="block text-xs font-medium text-slate-700 mb-1">
                Current Password
              </label>
              <input
                id="cur-pwd"
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label htmlFor="new-pwd" className="block text-xs font-medium text-slate-700 mb-1">
                New Password
              </label>
              <input
                id="new-pwd"
                type="password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div className="sm:col-span-2 flex justify-end">
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 disabled:opacity-50"
              >
                Update Password
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

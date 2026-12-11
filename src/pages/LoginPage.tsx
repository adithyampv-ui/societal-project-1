import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Building2, Check, Eye, EyeOff, KeyRound, ShieldCheck, UserCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { api } from '../services/api.ts';
import { DISTRICT_NAMES } from '../utils/plotWorkflow.ts';

type PortalType = 'LANDOWNER' | 'OFFICER';
type LandownerMode = 'signin' | 'register' | 'verify-otp' | 'forgot' | 'reset';

interface MfaSetupPayload {
  otpauthUri: string;
  qrDataUrl: string;
  secretBase32: string;
  recoveryCodes: string[];
}

export function LoginPage() {
  const {
    login,
    register,
    verifyOtp,
    resendOtp,
    verifyMfa,
    mfaRequired,
    mfaEnrolled,
    demoMode,
    sessionNotice,
    clearSessionNotice,
  } = useAuth();
  const navigate = useNavigate();

  const [portalType, setPortalType] = useState<PortalType>('LANDOWNER');
  const [mode, setMode] = useState<LandownerMode>('signin');

  // Sign-in state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showSignInPwd, setShowSignInPwd] = useState(false);
  const [suggestRegisterEmail, setSuggestRegisterEmail] = useState<string | null>(null);

  // Registration state
  const [regName, setRegName] = useState('');
  const [regMobile, setRegMobile] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regDistrict, setRegDistrict] = useState(DISTRICT_NAMES[0]);
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showRegPwd, setShowRegPwd] = useState(false);
  const [regOtpChannel, setRegOtpChannel] = useState<'EMAIL' | 'MOBILE'>('EMAIL');
  const [regConsent, setRegConsent] = useState(false);

  // OTP state
  const [otpEmail, setOtpEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [devPreviewOtp, setDevPreviewOtp] = useState<string | null>(null);

  // MFA & Password reset state
  const [mfaCode, setMfaCode] = useState('');
  const [mfaSetupData, setMfaSetupData] = useState<MfaSetupPayload | null>(null);
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!mfaRequired || mfaEnrolled || mfaSetupData) return;
    let active = true;
    void api
      .post('/auth/mfa/setup')
      .then((res) => {
        if (active) setMfaSetupData(res.data as MfaSetupPayload);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [mfaRequired, mfaEnrolled, mfaSetupData]);

  function getPostLoginRoute(role: string) {
    return role === 'LANDOWNER' ? '/landowner/dashboard' : '/';
  }

  function openRegisterWithPrefill(prefillEmail?: string, prefillPassword?: string) {
    const targetEmail = (prefillEmail ?? email).trim();
    if (targetEmail && !regEmail) {
      setRegEmail(targetEmail);
    } else if (prefillEmail) {
      setRegEmail(prefillEmail.trim());
    }
    if (prefillPassword && !regPassword) {
      setRegPassword(prefillPassword);
      setRegConfirmPassword(prefillPassword);
    }
    setSuggestRegisterEmail(null);
    setMode('register');
    setError(null);
    setNotice(null);
  }

  function handleSwitchPortal(next: PortalType) {
    setPortalType(next);
    setMode('signin');
    setError(null);
    setNotice(null);
    setSuggestRegisterEmail(null);
    clearSessionNotice();
  }

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    setSuggestRegisterEmail(null);
    clearSessionNotice();
    try {
      const res = await login(email, password);
      if (!res.mfaRequired) {
        navigate(getPostLoginRoute(res.user.role));
      }
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      const respData = (err as { response?: { data?: { error?: string; code?: string } } })?.response?.data;
      if (respData?.code === 'OTP_VERIFICATION_REQUIRED') {
        setOtpEmail(email.trim().toLowerCase());
        setMode('verify-otp');
        setError(respData.error || 'Please complete your 6-digit OTP verification.');
      } else {
        setError(respData?.error || 'Sign in failed');
        if (status === 401 && portalType === 'LANDOWNER' && email.trim().includes('@')) {
          setSuggestRegisterEmail(email.trim());
        }
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleRegisterSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (regPassword !== regConfirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (regOtpChannel === 'MOBILE' && !regMobile.trim()) {
      setError('Mobile number is required when verifying via Mobile SMS OTP.');
      return;
    }
    if (!regConsent) {
      setError('You must accept the Data Privacy Policy & Terms of Service to register.');
      return;
    }

    setBusy(true);
    try {
      const res = await register({
        name: regName,
        ...(regMobile.trim() ? { mobile: regMobile.trim() } : {}),
        email: regEmail,
        password: regPassword,
        confirmPassword: regConfirmPassword,
        district: regDistrict,
        consentAccepted: true,
        otpChannel: regOtpChannel,
      });
      setOtpEmail(res.email);
      setDevPreviewOtp(res.devPreviewOtp ?? null);
      setMode('verify-otp');
      setNotice(
        `A 6-digit verification OTP has been issued to ${res.targetMasked} via ${res.channel}.`,
      );
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      setError(msg || 'Registration failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyOtpSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await verifyOtp(otpEmail, otpCode);
      navigate(getPostLoginRoute(res.user.role));
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      setError(msg || 'OTP verification failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleResendOtp() {
    setBusy(true);
    setError(null);
    try {
      const res = await resendOtp(otpEmail, regOtpChannel);
      setDevPreviewOtp(res.devPreviewOtp ?? null);
      setNotice(`Fresh 6-digit verification OTP issued via ${res.channel}.`);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      setError(msg || 'Could not resend OTP');
    } finally {
      setBusy(false);
    }
  }

  async function handleMfaSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const verifiedUser = await verifyMfa(mfaCode);
      navigate(getPostLoginRoute(verifiedUser.role));
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      setError(msg || 'Invalid MFA code');
    } finally {
      setBusy(false);
    }
  }

  async function handleFillDevTotp() {
    if (!import.meta.env.DEV && !demoMode) return;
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
    setSuggestRegisterEmail(null);
    try {
      const res = await api.post('/auth/forgot-password', { email });
      setNotice(res.data.message);
      if (res.data.devPreviewResetToken) {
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
      setMode('signin');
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
      <div className="max-w-lg w-full mx-auto bg-white border border-slate-200 rounded-lg p-7 space-y-5 shadow-sm">
        <div className="space-y-1.5 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2 text-blue-700">
            <ShieldCheck className="w-5 h-5" />
            <span className="text-xs font-semibold uppercase tracking-wider">
              Statutory Infrastructure Registry
            </span>
          </div>
          <h1 className="text-xl font-bold text-slate-900">Land Acquisition Portal</h1>
          <p className="text-sm text-slate-600">
            {mfaRequired
              ? 'Enter your authenticator TOTP code or a single-use recovery code.'
              : portalType === 'LANDOWNER'
                ? 'Citizen & Landowner portal for parcel registration, tracking, and compensation transparency.'
                : 'Authorized Government Officer sign-in for statutory acquisition, survey, finance, and grievance operations.'}
          </p>
        </div>

        {/* Role Separation Toggle */}
        {!mfaRequired && (
          <div
            className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg"
            role="tablist"
            aria-label="Account portal selection"
          >
            <button
              type="button"
              role="tab"
              aria-selected={portalType === 'LANDOWNER'}
              onClick={() => handleSwitchPortal('LANDOWNER')}
              data-testid="tab-landowner"
              className={`inline-flex items-center justify-center gap-2 px-3 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors ${
                portalType === 'LANDOWNER'
                  ? 'bg-white text-blue-800 shadow-sm border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserCheck className="w-4 h-4 shrink-0" />
              I am a Landowner
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={portalType === 'OFFICER'}
              onClick={() => handleSwitchPortal('OFFICER')}
              data-testid="tab-officer"
              className={`inline-flex items-center justify-center gap-2 px-3 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors ${
                portalType === 'OFFICER'
                  ? 'bg-white text-blue-800 shadow-sm border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Building2 className="w-4 h-4 shrink-0" />
              Government Officer
            </button>
          </div>
        )}

        {sessionNotice && (
          <div role="status" className="border border-amber-200 bg-amber-50 text-amber-900 text-xs px-3.5 py-2.5 rounded-md">
            {sessionNotice}
          </div>
        )}
        {error && (
          <div role="alert" className="border border-red-200 bg-red-50 text-red-800 text-sm px-3.5 py-2.5 rounded-md space-y-1.5">
            <p>{error}</p>
            {suggestRegisterEmail && (
              <p className="text-xs text-red-900">
                First time accessing the portal with{' '}
                <strong className="font-medium">{suggestRegisterEmail}</strong>?{' '}
                <button
                  type="button"
                  onClick={() => openRegisterWithPrefill(suggestRegisterEmail, password)}
                  data-testid="register-suggested-email-btn"
                  className="font-semibold underline text-blue-800 hover:text-blue-900"
                >
                  Create a Landowner account with this email &rarr;
                </button>
              </p>
            )}
          </div>
        )}
        {notice && (
          <div className="border border-emerald-200 bg-emerald-50 text-emerald-800 text-sm px-3.5 py-2.5 rounded-md">
            {notice}
          </div>
        )}

        {mfaRequired ? (
          <form onSubmit={handleMfaSubmit} className="space-y-4">
            {mfaSetupData && (
              <div className="border border-blue-200 bg-blue-50/60 rounded-lg p-3.5 space-y-2.5 text-xs">
                <p className="font-semibold text-blue-950">First-Time Authenticator Setup</p>
                <p className="text-slate-700">
                  Scan this QR code in your authenticator app (or use the secret key below), then enter the 6-digit code to finish signing in.
                </p>
                <div className="flex flex-col sm:flex-row items-center gap-3">
                  <img
                    src={mfaSetupData.qrDataUrl}
                    alt="MFA Setup QR Code"
                    className="w-28 h-28 rounded border border-slate-200 bg-white p-1"
                  />
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <p className="text-[11px] text-slate-600">Manual Key:</p>
                    <p className="font-mono-tabular text-[11px] bg-white border border-slate-200 rounded px-2 py-1 break-all">
                      {mfaSetupData.secretBase32}
                    </p>
                    <p className="text-[11px] text-slate-600">
                      Backup codes:{' '}
                      <span className="font-mono-tabular">{mfaSetupData.recoveryCodes.slice(0, 2).join(', ')}</span>
                    </p>
                  </div>
                </div>
              </div>
            )}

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

            {(import.meta.env.DEV || demoMode) && (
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
        ) : portalType === 'LANDOWNER' && mode === 'register' ? (
          <form onSubmit={handleRegisterSubmit} className="space-y-3.5 text-xs" data-testid="landowner-register-form">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="reg-name" className="block font-medium text-slate-700 mb-1">
                  Full Name
                </label>
                <input
                  id="reg-name"
                  type="text"
                  required
                  minLength={2}
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder="Ramesh Gowda"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                />
              </div>
              <div>
                <label htmlFor="reg-mobile" className="block font-medium text-slate-700 mb-1">
                  {regOtpChannel === 'MOBILE' ? 'Mobile Number *' : 'Mobile Number (Optional)'}
                </label>
                <input
                  id="reg-mobile"
                  type="tel"
                  required={regOtpChannel === 'MOBILE'}
                  value={regMobile}
                  onChange={(e) => setRegMobile(e.target.value)}
                  placeholder="9876543210"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm font-mono-tabular"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="reg-email" className="block font-medium text-slate-700 mb-1">
                  Email Address
                </label>
                <input
                  id="reg-email"
                  type="email"
                  required
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder="landowner@example.in"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                />
              </div>
              <div>
                <label htmlFor="reg-district" className="block font-medium text-slate-700 mb-1">
                  District
                </label>
                <select
                  id="reg-district"
                  value={regDistrict}
                  onChange={(e) => setRegDistrict(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm bg-white"
                >
                  {DISTRICT_NAMES.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="reg-password" className="block font-medium text-slate-700 mb-1">
                  Password (10+ chars, upper/lower/number/symbol)
                </label>
                <div className="relative">
                  <input
                    id="reg-password"
                    type={showRegPwd ? 'text' : 'password'}
                    required
                    minLength={10}
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    className="w-full px-3 py-2 pr-9 border border-slate-300 rounded-md text-sm"
                  />
                  <button
                    type="button"
                    aria-label={showRegPwd ? 'Hide registration password' : 'Show registration password'}
                    onClick={() => setShowRegPwd((v) => !v)}
                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700"
                  >
                    {showRegPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label htmlFor="reg-confirm-pwd" className="block font-medium text-slate-700 mb-1">
                  Confirm Password
                </label>
                <input
                  id="reg-confirm-pwd"
                  type={showRegPwd ? 'text' : 'password'}
                  required
                  minLength={10}
                  value={regConfirmPassword}
                  onChange={(e) => setRegConfirmPassword(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2 text-[11px] text-slate-600">
              {[
                { ok: regPassword.length >= 10, label: '10+ chars' },
                { ok: /[A-Z]/.test(regPassword), label: 'Uppercase' },
                { ok: /[a-z]/.test(regPassword), label: 'Lowercase' },
                { ok: /[0-9]/.test(regPassword), label: 'Digit' },
                { ok: /[^A-Za-z0-9]/.test(regPassword), label: 'Symbol' },
              ].map((rule) => (
                <span
                  key={rule.label}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border ${
                    rule.ok
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-slate-200 bg-slate-50 text-slate-500'
                  }`}
                >
                  <Check className="w-3 h-3" />
                  {rule.label}
                </span>
              ))}
            </div>

            <div>
              <span className="block font-medium text-slate-700 mb-1">Verify Account Using</span>
              <div className="flex gap-4">
                <label className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer">
                  <input
                    type="radio"
                    name="otp-channel"
                    checked={regOtpChannel === 'EMAIL'}
                    onChange={() => setRegOtpChannel('EMAIL')}
                  />
                  Email OTP
                </label>
                <label className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer">
                  <input
                    type="radio"
                    name="otp-channel"
                    checked={regOtpChannel === 'MOBILE'}
                    onChange={() => setRegOtpChannel('MOBILE')}
                  />
                  Mobile SMS OTP
                </label>
              </div>
            </div>

            <label className="flex items-start gap-2 bg-slate-50 border border-slate-200 rounded-md p-2.5 text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={regConsent}
                onChange={(e) => setRegConsent(e.target.checked)}
                data-testid="register-consent"
                className="mt-0.5"
              />
              <span>
                I consent to the processing of my land parcel records and contact details under the{' '}
                <Link to="/privacy" className="text-blue-700 underline font-medium">
                  Privacy Policy
                </Link>{' '}
                and{' '}
                <Link to="/terms" className="text-blue-700 underline font-medium">
                  Terms of Service
                </Link>
                . Self-registered accounts are strictly provisioned as Landowners.
              </span>
            </label>

            <button
              type="submit"
              disabled={busy}
              className="w-full px-4 py-2.5 text-sm font-medium bg-blue-700 text-white rounded-md hover:bg-blue-800 disabled:opacity-50"
            >
              {busy ? 'Creating Account...' : 'Create Landowner Account & Send OTP'}
            </button>

            <p className="text-center text-xs text-slate-600">
              Already registered?{' '}
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setError(null);
                  setNotice(null);
                }}
                className="text-blue-700 font-semibold hover:underline"
              >
                Sign In here
              </button>
            </p>
          </form>
        ) : portalType === 'LANDOWNER' && mode === 'verify-otp' ? (
          <form onSubmit={handleVerifyOtpSubmit} className="space-y-4" data-testid="otp-verify-form">
            <p className="text-xs text-slate-600">
              Enter the 6-digit verification OTP sent for <strong className="text-slate-900">{otpEmail}</strong>.
            </p>

            {devPreviewOtp && (
              <div className="border border-blue-200 bg-blue-50 text-blue-900 text-xs px-3 py-2 rounded-md flex items-center justify-between">
                <span>
                  Development OTP preview: <strong className="font-mono-tabular">{devPreviewOtp}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setOtpCode(devPreviewOtp)}
                  className="px-2 py-1 bg-white border border-blue-300 rounded text-[11px] font-medium hover:bg-blue-100"
                >
                  Fill OTP
                </button>
              </div>
            )}

            <div>
              <label htmlFor="otp-code" className="block text-xs font-medium text-slate-700 mb-1.5">
                6-Digit Verification OTP
              </label>
              <input
                id="otp-code"
                type="text"
                required
                pattern="\d{6}"
                maxLength={6}
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value)}
                placeholder="6-digit code"
                className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm font-mono-tabular tracking-widest"
              />
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleResendOtp()}
                className="px-3.5 py-2 text-xs font-medium border border-slate-300 rounded-md text-slate-700 hover:bg-slate-50"
              >
                Resend OTP
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex-1 px-4 py-2.5 text-sm font-medium bg-blue-700 text-white rounded-md hover:bg-blue-800 disabled:opacity-50"
              >
                {busy ? 'Verifying...' : 'Verify & Open Dashboard'}
              </button>
            </div>
          </form>
        ) : mode === 'signin' ? (
          <div className="space-y-4">
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div>
                <label htmlFor="login-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                  {portalType === 'OFFICER' ? 'Official Government Email' : 'Registered Email Address'}
                </label>
                <input
                  id="login-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={portalType === 'OFFICER' ? 'officer@laportal.gov.in' : 'you@example.in'}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                />
              </div>
              <div>
                <label htmlFor="login-password" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showSignInPwd ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3 py-2 pr-9 border border-slate-300 rounded-md text-sm"
                  />
                  <button
                    type="button"
                    aria-label={showSignInPwd ? 'Hide password' : 'Show password'}
                    onClick={() => setShowSignInPwd((v) => !v)}
                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700"
                  >
                    {showSignInPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setMode('forgot');
                    setError(null);
                    setNotice(null);
                    setSuggestRegisterEmail(null);
                  }}
                  className="text-blue-700 hover:underline font-medium inline-flex items-center gap-1"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  Forgot password?
                </button>
                {portalType === 'LANDOWNER' && (
                  <button
                    type="button"
                    onClick={() => openRegisterWithPrefill()}
                    data-testid="open-register-btn"
                    className="text-blue-700 hover:underline font-semibold"
                  >
                    New user? Register here
                  </button>
                )}
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full px-4 py-2.5 text-sm font-medium bg-blue-700 text-white rounded-md hover:bg-blue-800 disabled:opacity-50"
              >
                {busy
                  ? 'Signing in...'
                  : portalType === 'LANDOWNER'
                    ? 'Sign In as Landowner'
                    : 'Sign In as Government Officer'}
              </button>
            </form>

            {portalType === 'OFFICER' && (
              <div className="border border-slate-200 bg-slate-50 rounded-md p-3 text-xs text-slate-600">
                Government Officer roles (Acquisition, Survey, Finance, Grievance, and Super Admin) cannot self-register. Accounts are provisioned exclusively by your department Super Admin.
              </div>
            )}
          </div>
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
                onClick={() => setMode('signin')}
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
                onClick={() => setMode('signin')}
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

        <div className="border-t border-slate-100 pt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <div className="flex items-center gap-3">
            <Link to="/privacy" className="hover:text-slate-800 underline">
              Privacy Policy
            </Link>
            <Link to="/terms" className="hover:text-slate-800 underline">
              Terms of Service
            </Link>
          </div>
          {demoMode && (
            <Link to="/demo" className="text-blue-700 font-medium hover:underline">
              Interactive Demo Sandbox &rarr;
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

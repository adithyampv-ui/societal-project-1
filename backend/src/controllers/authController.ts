import type { Request, Response, NextFunction } from 'express';
import { env } from '../config/env.ts';
import { prisma } from '../config/prisma.ts';
import { getCookieOptions, type AuthenticatedRequest } from '../middleware/auth.ts';
import {
  AuthError,
  changePassword,
  confirmPasswordReset,
  getDevTotpCode,
  loginDemoPersona,
  loginWithPassword,
  logoutSession,
  registerLandowner,
  requestPasswordReset,
  resendRegistrationOtp,
  setupMfa,
  verifyMfaCode,
  verifyRegistrationOtp,
} from '../services/authService.ts';
import { sanitizeUser } from '../utils/rbac.ts';
import {
  changePasswordSchema,
  demoLoginSchema,
  forgotPasswordSchema,
  loginSchema,
  mfaVerifySchema,
  registerLandownerSchema,
  resendOtpSchema,
  resetPasswordConfirmSchema,
  verifyOtpSchema,
} from '../validators/schemas.ts';

function handleAuthErr(err: unknown, res: Response, next: NextFunction) {
  if (err instanceof AuthError) {
    return res.status(err.status).json({ error: err.message, ...(err.code ? { code: err.code } : {}) });
  }
  return next(err);
}

export function getAuthConfig(_req: Request, res: Response) {
  return res.json({
    demoMode: env.DEMO_MODE_BOOL,
    sessionIdleTimeoutMs: env.SESSION_IDLE_TIMEOUT_MS,
  });
}

export async function postRegister(req: Request, res: Response, next: NextFunction) {
  try {
    // Explicitly reject any attempt to choose or elevate role via self-registration
    if (req.body && typeof req.body.role === 'string' && req.body.role !== 'LANDOWNER') {
      return res.status(403).json({
        error: 'Self-registration is strictly restricted to Landowners. Officers must be provisioned by Super Admin.',
      });
    }

    const parsed = registerLandownerSchema.safeParse(req.body);
    if (!parsed.success) {
      const flat = parsed.error.flatten();
      const firstFieldMsg = Object.values(flat.fieldErrors).flat()[0];
      return res.status(400).json({
        error: firstFieldMsg || 'Invalid registration payload',
        details: flat.fieldErrors,
      });
    }

    const result = await registerLandowner({
      name: parsed.data.name,
      mobile: parsed.data.mobile,
      email: parsed.data.email,
      password: parsed.data.password,
      district: parsed.data.district,
      otpChannel: parsed.data.otpChannel,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });

    return res.status(201).json(result);
  } catch (err) {
    return handleAuthErr(err, res, next);
  }
}

export async function postVerifyOtp(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = verifyOtpSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Enter a valid email and 6-digit OTP code' });
    }
    const result = await verifyRegistrationOtp({
      email: parsed.data.email,
      otp: parsed.data.otp,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });

    res.cookie('sid', result.sessionId, getCookieOptions(req, env.SESSION_ABSOLUTE_TIMEOUT_MS));
    return res.json({
      user: result.user,
      csrfToken: result.csrfToken,
      mfaRequired: false,
    });
  } catch (err) {
    return handleAuthErr(err, res, next);
  }
}

export async function postResendOtp(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = resendOtpSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Valid email is required' });
    }
    const result = await resendRegistrationOtp(parsed.data);
    return res.json(result);
  } catch (err) {
    return handleAuthErr(err, res, next);
  }
}

export async function postDemoLogin(req: Request, res: Response, next: NextFunction) {
  try {
    if (!env.DEMO_MODE_BOOL) {
      return res.status(404).json({ error: 'Not found' });
    }
    const parsed = demoLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Valid demo account email required' });
    }
    const result = await loginDemoPersona({
      email: parsed.data.email,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });
    res.cookie('sid', result.sessionId, getCookieOptions(req, env.SESSION_ABSOLUTE_TIMEOUT_MS));
    return res.json({
      user: result.user,
      csrfToken: result.csrfToken,
      mfaRequired: result.mfaRequired,
      mfaEnrolled: result.mfaEnrolled,
    });
  } catch (err) {
    return handleAuthErr(err, res, next);
  }
}

export async function postLogin(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid login payload', details: parsed.error.flatten().fieldErrors });
    }

    const result = await loginWithPassword({
      email: parsed.data.email,
      password: parsed.data.password,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });

    res.cookie('sid', result.sessionId, getCookieOptions(req, env.SESSION_ABSOLUTE_TIMEOUT_MS));
    return res.json({
      user: result.user,
      csrfToken: result.csrfToken,
      mfaRequired: result.mfaRequired,
      mfaEnrolled: result.mfaEnrolled,
    });
  } catch (err) {
    return handleAuthErr(err, res, next);
  }
}

export async function getMe(req: AuthenticatedRequest, res: Response) {
  if (!req.auth) return res.status(401).json({ error: 'Authentication required' });
  const user = await prisma.user.findUnique({ where: { id: req.auth.userId } });
  if (!user) return res.status(401).json({ error: 'User not found' });

  return res.json({
    user: sanitizeUser(user),
    csrfToken: req.auth.csrfToken,
    mfaVerified: req.auth.mfaVerified,
    mfaEnrolled: user.mfaEnabled,
  });
}

export async function postLogout(req: AuthenticatedRequest, res: Response) {
  if (req.auth) {
    await logoutSession({
      sessionId: req.auth.sessionId,
      userId: req.auth.userId,
      email: req.auth.email,
      role: req.auth.role,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });
  }
  res.clearCookie('sid', getCookieOptions(req));
  return res.json({ message: 'Signed out' });
}

export async function postMfaSetup(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    if (!req.auth) return res.status(401).json({ error: 'Authentication required' });
    const result = await setupMfa(req.auth.userId);
    return res.json(result);
  } catch (err) {
    return handleAuthErr(err, res, next);
  }
}

export async function postMfaVerify(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    if (!req.auth) return res.status(401).json({ error: 'Authentication required' });
    const parsed = mfaVerifySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid MFA code format' });
    }
    const result = await verifyMfaCode({
      sessionId: req.auth.sessionId,
      userId: req.auth.userId,
      code: parsed.data.code,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });
    return res.json(result);
  } catch (err) {
    return handleAuthErr(err, res, next);
  }
}

export async function getDevTotp(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    if (env.isProd && !env.DEMO_MODE_BOOL) return res.status(404).json({ error: 'Not found' });
    if (!req.auth) return res.status(401).json({ error: 'Authentication required' });
    const code = await getDevTotpCode(req.auth.userId);
    return res.json({ code });
  } catch (err) {
    return handleAuthErr(err, res, next);
  }
}

export async function postChangePassword(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    if (!req.auth) return res.status(401).json({ error: 'Authentication required' });
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid password payload', details: parsed.error.flatten().fieldErrors });
    }
    await changePassword({
      userId: req.auth.userId,
      currentPassword: parsed.data.currentPassword,
      newPassword: parsed.data.newPassword,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });
    res.clearCookie('sid', getCookieOptions(req));
    return res.json({ message: 'Password updated. All active sessions have been signed out.' });
  } catch (err) {
    return handleAuthErr(err, res, next);
  }
}

export async function postForgotPassword(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = forgotPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Valid email is required' });
    }
    const result = await requestPasswordReset(parsed.data.email, req.ip);
    return res.json(result);
  } catch (err) {
    return handleAuthErr(err, res, next);
  }
}

export async function postResetPasswordConfirm(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = resetPasswordConfirmSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid reset token or weak password' });
    }
    await confirmPasswordReset({
      token: parsed.data.token,
      newPassword: parsed.data.newPassword,
      ipAddress: req.ip,
    });
    return res.json({ message: 'Password reset successful. Please sign in.' });
  } catch (err) {
    return handleAuthErr(err, res, next);
  }
}

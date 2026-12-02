import type { Request, Response, NextFunction } from 'express';
import { env } from '../config/env.ts';
import { prisma } from '../config/prisma.ts';
import { getCookieOptions, type AuthenticatedRequest } from '../middleware/auth.ts';
import {
  AuthError,
  changePassword,
  confirmPasswordReset,
  getDevTotpCode,
  loginWithPassword,
  logoutSession,
  requestPasswordReset,
  setupMfa,
  verifyMfaCode,
} from '../services/authService.ts';
import { sanitizeUser } from '../utils/rbac.ts';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  mfaVerifySchema,
  resetPasswordConfirmSchema,
} from '../validators/schemas.ts';

function handleAuthErr(err: unknown, res: Response, next: NextFunction) {
  if (err instanceof AuthError) {
    return res.status(err.status).json({ error: err.message, ...(err.code ? { code: err.code } : {}) });
  }
  return next(err);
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
    if (env.isProd) return res.status(404).json({ error: 'Not found' });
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

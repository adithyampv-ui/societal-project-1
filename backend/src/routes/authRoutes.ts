import { Router } from 'express';
import {
  getDevTotp,
  getMe,
  postChangePassword,
  postForgotPassword,
  postLogin,
  postLogout,
  postMfaSetup,
  postMfaVerify,
  postResetPasswordConfirm,
} from '../controllers/authController.ts';
import {
  authStrictLimiter,
  csrfProtection,
  requireAuth,
  resetLimiter,
} from '../middleware/auth.ts';

export const authRouter = Router();

authRouter.post('/login', authStrictLimiter, postLogin);
authRouter.post('/forgot-password', resetLimiter, postForgotPassword);
authRouter.post('/reset-password', resetLimiter, postResetPasswordConfirm);

authRouter.get('/me', requireAuth({ allowPendingMfa: true }), getMe);
authRouter.post('/logout', requireAuth({ allowPendingMfa: true }), csrfProtection, postLogout);
authRouter.post('/mfa/setup', requireAuth({ allowPendingMfa: true }), csrfProtection, postMfaSetup);
authRouter.post('/mfa/verify', authStrictLimiter, requireAuth({ allowPendingMfa: true }), csrfProtection, postMfaVerify);
authRouter.get('/dev-totp', requireAuth({ allowPendingMfa: true }), getDevTotp);
authRouter.post('/change-password', requireAuth(), csrfProtection, postChangePassword);

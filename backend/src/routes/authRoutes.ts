import { Router } from 'express';
import {
  getAuthConfig,
  getDevTotp,
  getMe,
  postChangePassword,
  postDemoLogin,
  postForgotPassword,
  postLogin,
  postLogout,
  postMfaSetup,
  postMfaVerify,
  postRegister,
  postResendOtp,
  postResetPasswordConfirm,
  postVerifyOtp,
} from '../controllers/authController.ts';
import {
  authStrictLimiter,
  csrfProtection,
  requireAuth,
  resetLimiter,
} from '../middleware/auth.ts';

export const authRouter = Router();

authRouter.get('/config', getAuthConfig);
authRouter.post('/login', authStrictLimiter, postLogin);
authRouter.post('/demo-login', authStrictLimiter, postDemoLogin);
authRouter.post('/register', authStrictLimiter, postRegister);
authRouter.post('/verify-otp', authStrictLimiter, postVerifyOtp);
authRouter.post('/resend-otp', resetLimiter, postResendOtp);
authRouter.post('/forgot-password', resetLimiter, postForgotPassword);
authRouter.post('/reset-password', resetLimiter, postResetPasswordConfirm);

authRouter.get('/me', requireAuth({ allowPendingMfa: true }), getMe);
authRouter.post('/logout', requireAuth({ allowPendingMfa: true }), csrfProtection, postLogout);
authRouter.post('/mfa/setup', requireAuth({ allowPendingMfa: true }), csrfProtection, postMfaSetup);
authRouter.post('/mfa/verify', authStrictLimiter, requireAuth({ allowPendingMfa: true }), csrfProtection, postMfaVerify);
authRouter.get('/dev-totp', requireAuth({ allowPendingMfa: true }), getDevTotp);
authRouter.post('/change-password', requireAuth(), csrfProtection, postChangePassword);

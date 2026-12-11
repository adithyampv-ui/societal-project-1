import crypto from 'node:crypto';
import * as OTPAuth from 'otpauth';
import QRCode from 'qrcode';
import type { Prisma } from '@prisma/client';
import { env } from '../config/env.ts';
import { prisma } from '../config/prisma.ts';
import {
  decryptField,
  encryptField,
  generateOpaqueToken,
  getLast4,
  hashPassword,
  hashToken,
  safeEqual,
  validatePasswordStrength,
  verifyPassword,
} from '../utils/crypto.ts';
import { requiresMfa, ROLES, sanitizeUser } from '../utils/rbac.ts';
import { recordAudit, recordSecurityEvent } from './auditService.ts';
import { realtimeHub } from './realtimeService.ts';

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;

export class AuthError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function loginWithPassword(params: {
  email: string;
  password: string;
  ipAddress?: string;
  userAgent?: string;
}) {
  const email = params.email.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });

  if (!user || !user.isActive) {
    await recordAudit({
      actorEmail: email,
      action: 'LOGIN_FAILED',
      resourceType: 'Auth',
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
      severity: 'WARNING',
    });
    throw new AuthError(401, 'Invalid email or password');
  }

  if (!user.isDemo && !user.emailVerified && !user.phoneVerified) {
    throw new AuthError(
      403,
      'Account pending verification. Complete your 6-digit OTP verification to sign in.',
      'OTP_VERIFICATION_REQUIRED',
    );
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    await recordSecurityEvent({
      eventType: 'LOCKED_ACCOUNT_LOGIN_ATTEMPT',
      severity: 'HIGH',
      userId: user.id,
      ipAddress: params.ipAddress,
      details: { email },
    });
    throw new AuthError(423, 'Account temporarily locked due to repeated failed attempts. Try again later.');
  }

  const valid = await verifyPassword(params.password, user.passwordHash);
  if (!valid) {
    const attempts = user.failedLoginAttempts + 1;
    const shouldLock = attempts >= MAX_FAILED_ATTEMPTS;
    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: attempts,
        lockedUntil: shouldLock ? new Date(Date.now() + LOCKOUT_MS) : null,
      },
    });

    await recordAudit({
      userId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'LOGIN_FAILED',
      resourceType: 'Auth',
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
      afterValue: { attempts, locked: shouldLock },
      severity: shouldLock ? 'CRITICAL' : 'WARNING',
    });

    if (shouldLock || attempts >= 3) {
      await recordSecurityEvent({
        eventType: shouldLock ? 'BRUTE_FORCE_LOCKOUT' : 'REPEATED_AUTH_FAILURE',
        severity: shouldLock ? 'CRITICAL' : 'WARNING',
        userId: user.id,
        ipAddress: params.ipAddress,
        details: { attempts, email: user.email },
      });
    }

    throw new AuthError(401, 'Invalid email or password');
  }

  // Session regeneration: always generate a fresh opaque session id + csrfToken
  const sessionId = generateOpaqueToken(32);
  const csrfToken = generateOpaqueToken(24);
  const mustMfa = requiresMfa(user.role) || user.mfaEnabled;

  await prisma.user.update({
    where: { id: user.id },
    data: { failedLoginAttempts: 0, lockedUntil: null },
  });

  await prisma.session.create({
    data: {
      id: sessionId,
      userId: user.id,
      csrfToken,
      mfaVerified: !mustMfa,
      ipAddress: params.ipAddress ?? null,
      userAgent: params.userAgent ? params.userAgent.slice(0, 255) : null,
      expiresAt: new Date(Date.now() + env.SESSION_ABSOLUTE_TIMEOUT_MS),
      lastActivityAt: new Date(),
    },
  });

  await recordAudit({
    userId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'LOGIN_SUCCESS',
    resourceType: 'Auth',
    resourceId: sessionId.slice(0, 8),
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
    afterValue: { mfaRequired: mustMfa },
    severity: 'INFO',
  });

  return {
    sessionId,
    csrfToken,
    mfaRequired: mustMfa,
    mfaEnrolled: user.mfaEnabled,
    user: sanitizeUser(user),
  };
}

export async function logoutSession(params: {
  sessionId: string;
  userId: string;
  email: string;
  role: string;
  ipAddress?: string;
  userAgent?: string;
}) {
  await prisma.session.delete({ where: { id: params.sessionId } }).catch(() => {});
  realtimeHub.closeBySession(params.sessionId);

  await recordAudit({
    userId: params.userId,
    actorEmail: params.email,
    actorRole: params.role,
    action: 'LOGOUT',
    resourceType: 'Auth',
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
    severity: 'INFO',
  });
}

export async function setupMfa(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new AuthError(404, 'User not found');

  const secret = new OTPAuth.Secret({ size: 20 });
  const totp = new OTPAuth.TOTP({
    issuer: env.MFA_ISSUER,
    label: user.email,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret,
  });

  const recoveryCodes = Array.from({ length: 6 }, () => `REC-${generateOpaqueToken(4).toUpperCase()}`);
  const recoveryHashes = recoveryCodes.map((c) => hashToken(c));

  await prisma.user.update({
    where: { id: user.id },
    data: {
      mfaSecretEnc: encryptField(secret.base32),
      mfaRecoveryHashes: recoveryHashes as Prisma.InputJsonValue,
    },
  });

  const otpauthUri = totp.toString();
  const qrDataUrl = await QRCode.toDataURL(otpauthUri);

  return {
    otpauthUri,
    qrDataUrl,
    secretBase32: secret.base32,
    recoveryCodes,
  };
}

export async function verifyMfaCode(params: {
  sessionId: string;
  userId: string;
  code: string;
  ipAddress?: string;
  userAgent?: string;
}) {
  const user = await prisma.user.findUnique({ where: { id: params.userId } });
  if (!user || !user.mfaSecretEnc) {
    throw new AuthError(400, 'MFA is not configured for this account');
  }

  const secretBase32 = decryptField(user.mfaSecretEnc);
  if (!secretBase32) {
    throw new AuthError(500, 'Unable to read MFA secret');
  }

  const totp = new OTPAuth.TOTP({
    issuer: env.MFA_ISSUER,
    label: user.email,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(secretBase32),
  });

  const trimmed = params.code.trim();
  const delta = totp.validate({ token: trimmed, window: 1 });
  let verifiedViaRecovery = false;

  if (delta === null) {
    // Check single-use recovery codes
    const hashedCandidate = hashToken(trimmed);
    const existingHashes = Array.isArray(user.mfaRecoveryHashes)
      ? (user.mfaRecoveryHashes as string[])
      : [];
    const idx = existingHashes.indexOf(hashedCandidate);
    if (idx === -1) {
      await recordSecurityEvent({
        eventType: 'MFA_FAILURE',
        severity: 'WARNING',
        userId: user.id,
        ipAddress: params.ipAddress,
        details: { email: user.email },
      });
      throw new AuthError(401, 'Invalid authenticator or recovery code');
    }

    verifiedViaRecovery = true;
    const remaining = existingHashes.filter((_, i) => i !== idx);
    await prisma.user.update({
      where: { id: user.id },
      data: { mfaRecoveryHashes: remaining as Prisma.InputJsonValue },
    });
  }

  if (!user.mfaEnabled) {
    await prisma.user.update({
      where: { id: user.id },
      data: { mfaEnabled: true },
    });
  }

  await prisma.session.update({
    where: { id: params.sessionId },
    data: { mfaVerified: true },
  });

  await recordAudit({
    userId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'MFA_VERIFIED',
    resourceType: 'Auth',
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
    afterValue: { verifiedViaRecovery },
    severity: 'INFO',
  });

  const updated = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  return { mfaVerified: true, user: sanitizeUser(updated) };
}

export async function getDevTotpCode(userId: string): Promise<string> {
  if (env.isProd && !env.DEMO_MODE_BOOL) {
    throw new AuthError(404, 'Not found');
  }
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || !user.mfaSecretEnc) {
    throw new AuthError(400, 'MFA not configured');
  }
  const secretBase32 = decryptField(user.mfaSecretEnc);
  if (!secretBase32) throw new AuthError(500, 'Unable to read MFA secret');
  const totp = new OTPAuth.TOTP({
    issuer: env.MFA_ISSUER,
    label: user.email,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(secretBase32),
  });
  return totp.generate();
}

export async function changePassword(params: {
  userId: string;
  currentPassword: string;
  newPassword: string;
  ipAddress?: string;
  userAgent?: string;
}) {
  const user = await prisma.user.findUnique({ where: { id: params.userId } });
  if (!user) throw new AuthError(404, 'User not found');

  const matches = await verifyPassword(params.currentPassword, user.passwordHash);
  if (!matches) {
    throw new AuthError(401, 'Current password is incorrect');
  }

  const strength = validatePasswordStrength(params.newPassword);
  if (!strength.valid) {
    throw new AuthError(400, strength.errors.join('. '));
  }

  const newHash = await hashPassword(params.newPassword);
  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: newHash },
  });

  // Invalidate all active sessions & SSE streams on password change
  await prisma.session.deleteMany({ where: { userId: user.id } });
  realtimeHub.closeByUser(user.id);

  await recordAudit({
    userId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'PASSWORD_CHANGED',
    resourceType: 'User',
    resourceId: user.id,
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
    severity: 'INFO',
  });
}

export async function requestPasswordReset(emailRaw: string, ipAddress?: string) {
  const email = emailRaw.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });

  if (!user || !user.isActive) {
    // No user enumeration: return identical response shape
    return { message: 'If an account matches that email, a password reset instruction has been issued.' };
  }

  const plainToken = generateOpaqueToken(32);
  const tokenHash = hashToken(plainToken);

  await prisma.passwordResetToken.create({
    data: {
      userId: user.id,
      tokenHash,
      expiresAt: new Date(Date.now() + 15 * 60 * 1000),
    },
  });

  await recordAudit({
    userId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'PASSWORD_RESET_REQUESTED',
    resourceType: 'Auth',
    ipAddress,
    severity: 'INFO',
  });

  return {
    message: 'If an account matches that email, a password reset instruction has been issued.',
    ...(!env.isProd || env.DEMO_MODE_BOOL ? { devPreviewResetToken: plainToken } : {}),
  };
}

export async function confirmPasswordReset(params: {
  token: string;
  newPassword: string;
  ipAddress?: string;
}) {
  const tokenHash = hashToken(params.token);
  const record = await prisma.passwordResetToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (!record || record.usedAt || record.expiresAt < new Date()) {
    throw new AuthError(400, 'Reset token is invalid or expired');
  }

  const strength = validatePasswordStrength(params.newPassword);
  if (!strength.valid) {
    throw new AuthError(400, strength.errors.join('. '));
  }

  const newHash = await hashPassword(params.newPassword);
  await prisma.$transaction([
    prisma.passwordResetToken.update({
      where: { id: record.id },
      data: { usedAt: new Date() },
    }),
    prisma.user.update({
      where: { id: record.userId },
      data: { passwordHash: newHash, failedLoginAttempts: 0, lockedUntil: null },
    }),
    prisma.session.deleteMany({ where: { userId: record.userId } }),
  ]);

  realtimeHub.closeByUser(record.userId);

  await recordAudit({
    userId: record.userId,
    actorEmail: record.user.email,
    actorRole: record.user.role,
    action: 'PASSWORD_RESET_COMPLETED',
    resourceType: 'Auth',
    ipAddress: params.ipAddress,
    severity: 'INFO',
  });
}

function normalizeIndianMobile(mobileRaw: string): string {
  const digits = mobileRaw.replace(/\D/g, '').slice(-10);
  return `+91${digits}`;
}

function generateSixDigitOtp(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export async function registerLandowner(params: {
  name: string;
  mobile?: string;
  email: string;
  password: string;
  district: string;
  otpChannel: 'EMAIL' | 'MOBILE';
  ipAddress?: string;
  userAgent?: string;
}) {
  const email = params.email.trim().toLowerCase();
  const normalizedMobile = params.mobile ? normalizeIndianMobile(params.mobile) : null;
  if (params.otpChannel === 'MOBILE' && !normalizedMobile) {
    throw new AuthError(400, 'Mobile number is required for Mobile SMS OTP verification');
  }
  const strength = validatePasswordStrength(params.password);
  if (!strength.valid) {
    throw new AuthError(400, strength.errors.join('. '));
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing && (existing.isDemo || existing.emailVerified || existing.phoneVerified)) {
    throw new AuthError(409, 'An account with this email address is already registered');
  }

  const passwordHash = await hashPassword(params.password);
  const phoneEnc = normalizedMobile ? encryptField(normalizedMobile) : null;
  const phoneLast4 = normalizedMobile ? getLast4(normalizedMobile) : null;
  const now = new Date();

  const user = existing
    ? await prisma.user.update({
        where: { id: existing.id },
        data: {
          name: params.name.trim(),
          role: ROLES.LANDOWNER, // Strictly forced on server; never accepts client role
          isDemo: false,
          passwordHash,
          phoneEnc,
          phoneLast4,
          district: params.district.trim(),
          districtScope: 'ALL',
          consentAcceptedAt: now,
          consentVersion: '1.0',
        },
      })
    : await prisma.user.create({
        data: {
          email,
          name: params.name.trim(),
          role: ROLES.LANDOWNER, // Strictly forced on server
          isDemo: false,
          isActive: true,
          emailVerified: false,
          phoneVerified: false,
          passwordHash,
          phoneEnc,
          phoneLast4,
          district: params.district.trim(),
          districtScope: 'ALL',
          consentAcceptedAt: now,
          consentVersion: '1.0',
        },
      });

  const otp = generateSixDigitOtp();
  const target = params.otpChannel === 'MOBILE' && normalizedMobile ? normalizedMobile : email;

  await prisma.$transaction([
    prisma.verificationOtp.updateMany({
      where: { email, consumedAt: null },
      data: { consumedAt: now },
    }),
    prisma.verificationOtp.create({
      data: {
        email,
        target,
        channel: params.otpChannel,
        codeHash: hashToken(otp),
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
    }),
  ]);

  await recordAudit({
    userId: user.id,
    actorEmail: user.email,
    actorRole: ROLES.LANDOWNER,
    action: 'LANDOWNER_REGISTERED',
    resourceType: 'User',
    resourceId: user.id,
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
    afterValue: { district: user.district, otpChannel: params.otpChannel },
    severity: 'INFO',
  });

  const targetMasked =
    params.otpChannel === 'MOBILE' ? `+91-XXXXXX${phoneLast4 ?? ''}` : email;

  return {
    verificationRequired: true,
    email,
    channel: params.otpChannel,
    targetMasked,
    expiresInSeconds: 600,
    ...(!env.isProd || env.DEMO_MODE_BOOL ? { devPreviewOtp: otp } : {}),
  };
}

export async function verifyRegistrationOtp(params: {
  email: string;
  otp: string;
  ipAddress?: string;
  userAgent?: string;
}) {
  const email = params.email.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || user.isDemo || !user.isActive) {
    throw new AuthError(400, 'Verification record not found');
  }

  const record = await prisma.verificationOtp.findFirst({
    where: {
      email,
      consumedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: 'desc' },
  });

  if (!record) {
    throw new AuthError(400, 'Verification OTP expired or missing. Please request a new code.');
  }

  if (record.attempts >= 5) {
    throw new AuthError(429, 'Maximum OTP verification attempts reached. Request a new code.');
  }

  const candidateHash = hashToken(params.otp.trim());
  if (!safeEqual(candidateHash, record.codeHash)) {
    await prisma.verificationOtp.update({
      where: { id: record.id },
      data: { attempts: record.attempts + 1 },
    });
    throw new AuthError(400, 'Invalid 6-digit verification code');
  }

  const sessionId = generateOpaqueToken(32);
  const csrfToken = generateOpaqueToken(24);

  const [verifiedUser] = await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: {
        emailVerified: true,
        phoneVerified: record.channel === 'MOBILE' ? true : user.phoneVerified,
      },
    }),
    prisma.verificationOtp.update({
      where: { id: record.id },
      data: { consumedAt: new Date() },
    }),
    prisma.session.create({
      data: {
        id: sessionId,
        userId: user.id,
        csrfToken,
        mfaVerified: true,
        ipAddress: params.ipAddress ?? null,
        userAgent: params.userAgent ? params.userAgent.slice(0, 255) : null,
        expiresAt: new Date(Date.now() + env.SESSION_ABSOLUTE_TIMEOUT_MS),
        lastActivityAt: new Date(),
      },
    }),
  ]);

  await recordAudit({
    userId: verifiedUser.id,
    actorEmail: verifiedUser.email,
    actorRole: verifiedUser.role,
    action: 'LANDOWNER_OTP_VERIFIED',
    resourceType: 'Auth',
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
    afterValue: { channel: record.channel },
    severity: 'INFO',
  });

  return {
    sessionId,
    csrfToken,
    mfaRequired: false,
    user: sanitizeUser(verifiedUser),
  };
}

export async function resendRegistrationOtp(params: {
  email: string;
  channel: 'EMAIL' | 'MOBILE';
}) {
  const email = params.email.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || user.isDemo) {
    throw new AuthError(400, 'Unable to issue verification OTP for this account');
  }
  if (user.emailVerified && user.phoneVerified) {
    throw new AuthError(400, 'Account is already verified. Please sign in.');
  }

  const otp = generateSixDigitOtp();
  const target = params.channel === 'MOBILE' ? `mobile-last4:${user.phoneLast4 ?? ''}` : email;
  const now = new Date();

  await prisma.$transaction([
    prisma.verificationOtp.updateMany({
      where: { email, consumedAt: null },
      data: { consumedAt: now },
    }),
    prisma.verificationOtp.create({
      data: {
        email,
        target,
        channel: params.channel,
        codeHash: hashToken(otp),
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
    }),
  ]);

  return {
    channel: params.channel,
    expiresInSeconds: 600,
    ...(!env.isProd || env.DEMO_MODE_BOOL ? { devPreviewOtp: otp } : {}),
  };
}

export async function loginDemoPersona(params: {
  email: string;
  ipAddress?: string;
  userAgent?: string;
}) {
  if (!env.DEMO_MODE_BOOL) {
    throw new AuthError(404, 'Demo mode is disabled in this environment');
  }

  const email = params.email.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.isDemo || !user.isActive) {
    throw new AuthError(404, 'Demo account not found');
  }

  const sessionId = generateOpaqueToken(32);
  const csrfToken = generateOpaqueToken(24);
  const mustMfa = requiresMfa(user.role) || user.mfaEnabled;

  await prisma.session.create({
    data: {
      id: sessionId,
      userId: user.id,
      csrfToken,
      mfaVerified: !mustMfa,
      ipAddress: params.ipAddress ?? null,
      userAgent: params.userAgent ? params.userAgent.slice(0, 255) : null,
      expiresAt: new Date(Date.now() + env.SESSION_ABSOLUTE_TIMEOUT_MS),
      lastActivityAt: new Date(),
    },
  });

  await recordAudit({
    userId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'DEMO_LOGIN_SUCCESS',
    resourceType: 'Auth',
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
    afterValue: { mfaRequired: mustMfa },
    severity: 'INFO',
  });

  return {
    sessionId,
    csrfToken,
    mfaRequired: mustMfa,
    mfaEnrolled: user.mfaEnabled,
    user: sanitizeUser(user),
  };
}

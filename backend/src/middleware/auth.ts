import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.ts';
import { prisma } from '../config/prisma.ts';
import { safeEqual } from '../utils/crypto.ts';
import { requiresMfa, type Role } from '../utils/rbac.ts';
import { recordAudit, recordSecurityEvent } from '../services/auditService.ts';
import { realtimeHub } from '../services/realtimeService.ts';

export interface AuthenticatedRequest extends Request {
  auth?: {
    sessionId: string;
    userId: string;
    email: string;
    name: string;
    role: Role;
    district: string | null;
    districtScope: string;
    isDemo: boolean;
    mfaEnabled: boolean;
    mfaVerified: boolean;
    csrfToken: string;
  };
}

export function getCookieOptions(req: Request, maxAgeMs?: number) {
  const isHttps = req.secure || req.get('x-forwarded-proto') === 'https';
  return {
    httpOnly: true,
    secure: isHttps,
    sameSite: (isHttps ? 'none' : 'lax') as 'none' | 'lax',
    path: '/',
    ...(maxAgeMs ? { maxAge: maxAgeMs } : {}),
  };
}

export const securityHeaders = helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: [
        "'self'",
        "'unsafe-inline'",
        'https://maps.googleapis.com',
        'https://maps.gstatic.com',
      ],
      styleSrc: [
        "'self'",
        "'unsafe-inline'",
        'https://fonts.googleapis.com',
        'https://maps.googleapis.com',
      ],
      fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
      imgSrc: [
        "'self'",
        'data:',
        'blob:',
        'https://*.tile.openstreetmap.org',
        'https://tile.openstreetmap.org',
        'https://unpkg.com',
        'https://maps.googleapis.com',
        'https://maps.gstatic.com',
        'https://*.gstatic.com',
        'https://*.ggpht.com',
        'https://*.googleusercontent.com',
      ],
      connectSrc: [
        "'self'",
        'https://*.tile.openstreetmap.org',
        'https://maps.googleapis.com',
        'https://*.googleapis.com',
        'https://maps.gstatic.com',
      ],
      workerSrc: ["'self'", 'blob:'],
      frameAncestors: [
        "'self'",
        'https://aistudio.google.com',
        'https://*.google.com',
        'https://*.googleusercontent.com',
      ],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
    },
  },
  crossOriginEmbedderPolicy: false,
  frameguard: false,
  hsts: env.isProd ? { maxAge: 31536000, includeSubDomains: true } : false,
});

export const corsMiddleware = cors((req, callback) => {
  const originHeader = req.headers.origin;
  const origin = Array.isArray(originHeader) ? originHeader[0] : originHeader;
  if (!origin) {
    return callback(null, { origin: true, credentials: true });
  }
  const forwardedHost = req.headers['x-forwarded-host'];
  const rawHost = (Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost) || req.headers.host;
  const isSameHost = Boolean(rawHost && (origin === `https://${rawHost}` || origin === `http://${rawHost}`));
  const isLocalhost = !env.isProd && origin.startsWith('http://localhost:');

  if (env.ALLOWED_ORIGINS.includes(origin) || isSameHost || isLocalhost) {
    return callback(null, {
      origin: true,
      credentials: true,
      allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'X-Requested-With'],
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    });
  }
  return callback(new Error(`CORS origin blocked: ${origin}`));
});

export const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 400,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' },
});

export const authStrictLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.isTest ? 100 : 20,
  standardHeaders: true,
  legacyHeaders: false,
  handler: async (req, res) => {
    await recordSecurityEvent({
      eventType: 'RATE_LIMIT_TRIGGERED',
      severity: 'HIGH',
      ipAddress: req.ip,
      details: { path: req.path },
    });
    res.status(429).json({ error: 'Too many authentication attempts. Please wait and retry.' });
  },
});

export const resetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.isTest ? 5 : 8,
  standardHeaders: true,
  legacyHeaders: false,
  handler: async (req, res) => {
    await recordSecurityEvent({
      eventType: 'RATE_LIMIT_TRIGGERED',
      severity: 'WARNING',
      ipAddress: req.ip,
      details: { path: req.path },
    });
    res.status(429).json({ error: 'Too many password reset requests. Please wait and retry.' });
  },
});

export function requireAuth(options: { allowPendingMfa?: boolean } = {}) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const sid = req.cookies?.sid;
      if (!sid || typeof sid !== 'string') {
        return res.status(401).json({ error: 'Authentication required' });
      }

      const session = await prisma.session.findUnique({
        where: { id: sid },
        include: { user: true },
      });

      if (!session || !session.user || !session.user.isActive) {
        res.clearCookie('sid', getCookieOptions(req));
        return res.status(401).json({ error: 'Invalid or expired session' });
      }

      const now = Date.now();
      const idleExpired = now - session.lastActivityAt.getTime() > env.SESSION_IDLE_TIMEOUT_MS;
      const absoluteExpired = now > session.expiresAt.getTime();

      if (idleExpired || absoluteExpired) {
        await prisma.session.delete({ where: { id: sid } }).catch(() => {});
        realtimeHub.closeBySession(sid);
        res.clearCookie('sid', getCookieOptions(req));
        return res.status(401).json({ error: 'Session timed out, please sign in again' });
      }

      if (!options.allowPendingMfa) {
        const mustMfa = requiresMfa(session.user.role) || session.user.mfaEnabled;
        if (mustMfa && !session.mfaVerified) {
          return res.status(403).json({
            error: 'Multi-factor authentication verification required',
            code: 'MFA_REQUIRED',
          });
        }
      }

      await prisma.session.update({
        where: { id: sid },
        data: { lastActivityAt: new Date() },
      });

      req.auth = {
        sessionId: session.id,
        userId: session.user.id,
        email: session.user.email,
        name: session.user.name,
        role: session.user.role as Role,
        district: session.user.district ?? null,
        districtScope: session.user.districtScope || 'ALL',
        isDemo: Boolean(session.user.isDemo),
        mfaEnabled: session.user.mfaEnabled,
        mfaVerified: session.mfaVerified,
        csrfToken: session.csrfToken,
      };

      return next();
    } catch (err) {
      return next(err);
    }
  };
}

export function csrfProtection(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const safeMethods = ['GET', 'HEAD', 'OPTIONS'];
  if (safeMethods.includes(req.method)) return next();

  // Enforce Origin/Host validation when Origin is present
  const origin = req.get('origin');
  if (origin) {
    const host = req.get('x-forwarded-host') || req.get('host');
    const allowedOriginMatch =
      env.ALLOWED_ORIGINS.includes(origin) ||
      (host && (origin === `http://${host}` || origin === `https://${host}`));
    if (!allowedOriginMatch) {
      return res.status(403).json({ error: 'Invalid request origin' });
    }
  }

  if (!req.auth) {
    return next();
  }

  const headerToken = req.get('x-csrf-token');
  if (!headerToken || !safeEqual(headerToken, req.auth.csrfToken)) {
    return res.status(403).json({ error: 'Invalid or missing CSRF token' });
  }
  return next();
}

export function requireRole(...allowedRoles: Role[]) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.auth) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (!allowedRoles.includes(req.auth.role)) {
      await recordAudit({
        userId: req.auth.userId,
        actorEmail: req.auth.email,
        actorRole: req.auth.role,
        action: 'ACCESS_DENIED',
        resourceType: 'Route',
        resourceId: `${req.method} ${req.originalUrl}`,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
        severity: 'WARNING',
      });
      return res.status(403).json({ error: 'Forbidden: insufficient role permissions' });
    }
    return next();
  };
}

import crypto from 'node:crypto';
import { z } from 'zod';

const isProd = process.env.NODE_ENV === 'production';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1).optional(),
  APP_URL: z.string().default('http://localhost:3000'),
  FRONTEND_ORIGIN: z.string().default('http://localhost:3000'),
  SESSION_SECRET: z.string().optional(),
  FIELD_ENCRYPTION_KEY: z.string().optional(),
  MFA_ISSUER: z.string().default('LandAcquisitionPortal'),
  SESSION_IDLE_TIMEOUT_MS: z.coerce.number().int().positive().default(30 * 60 * 1000),
  SESSION_ABSOLUTE_TIMEOUT_MS: z.coerce.number().int().positive().default(8 * 60 * 60 * 1000),
  DEMO_MODE: z.string().optional(),
  UPLOAD_DIR: z.string().default('./uploads'),
  SYNC_CRON_SCHEDULE: z.string().default('*/15 * * * *'),
  ENABLE_SYNC_SCHEDULER: z.string().default('true'),
  BHOOMI_RASHI_MODE: z.enum(['mock', 'live']).default('mock'),
  BHOOMI_RASHI_API_URL: z.string().optional().default(''),
  BHOOMI_RASHI_API_KEY: z.string().optional().default(''),
  PFMS_MODE: z.enum(['mock', 'live']).default('mock'),
  PFMS_API_URL: z.string().optional().default(''),
  PFMS_CLIENT_ID: z.string().optional().default(''),
  PFMS_CLIENT_SECRET: z.string().optional().default(''),
  STATE_LAND_RECORDS_MODE: z.enum(['mock', 'live']).default('mock'),
  STATE_LAND_RECORDS_API_URL: z.string().optional().default(''),
  STATE_LAND_RECORDS_API_KEY: z.string().optional().default(''),
  BHUVAN_MODE: z.enum(['mock', 'live']).default('mock'),
  BHUVAN_API_URL: z.string().optional().default(''),
  BHUVAN_TOKEN: z.string().optional().default(''),
  DIGILOCKER_MODE: z.enum(['mock', 'live']).default('mock'),
  DIGILOCKER_API_URL: z.string().optional().default(''),
  DIGILOCKER_CLIENT_ID: z.string().optional().default(''),
  DIGILOCKER_CLIENT_SECRET: z.string().optional().default(''),
  EPROM_MODE: z.enum(['mock', 'live']).default('mock'),
  EPROM_API_URL: z.string().optional().default(''),
  EPROM_API_KEY: z.string().optional().default(''),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const raw = parsed.data;

if (isProd) {
  const missing: string[] = [];
  if (!raw.DATABASE_URL) missing.push('DATABASE_URL');
  if (!raw.SESSION_SECRET || raw.SESSION_SECRET.length < 32) missing.push('SESSION_SECRET (>=32 chars)');
  if (!raw.FIELD_ENCRYPTION_KEY || raw.FIELD_ENCRYPTION_KEY.length < 32) {
    missing.push('FIELD_ENCRYPTION_KEY (>=32 chars)');
  }
  if (missing.length > 0) {
    throw new Error(`FATAL: Missing required production environment variables: ${missing.join(', ')}`);
  }
}

const databaseUrl = raw.DATABASE_URL || 'file:./dev.db';
if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = databaseUrl;
}

const sessionSecret =
  raw.SESSION_SECRET && raw.SESSION_SECRET.length >= 32
    ? raw.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

const fieldEncryptionKeyBuffer = (() => {
  if (raw.FIELD_ENCRYPTION_KEY && raw.FIELD_ENCRYPTION_KEY.length >= 32) {
    if (/^[0-9a-fA-F]{64}$/.test(raw.FIELD_ENCRYPTION_KEY)) {
      return Buffer.from(raw.FIELD_ENCRYPTION_KEY, 'hex');
    }
    return crypto.createHash('sha256').update(raw.FIELD_ENCRYPTION_KEY).digest();
  }
  // Ephemeral-deterministic dev/test key derived only in non-production
  return crypto.createHash('sha256').update(`dev-preview-encryption:${databaseUrl}`).digest();
})();

export const env = {
  ...raw,
  isProd,
  isTest: raw.NODE_ENV === 'test',
  DEMO_MODE_BOOL: raw.DEMO_MODE !== undefined ? raw.DEMO_MODE === 'true' : !isProd,
  DATABASE_URL: databaseUrl,
  SESSION_SECRET: sessionSecret,
  FIELD_ENCRYPTION_KEY_BUF: fieldEncryptionKeyBuffer,
  ENABLE_SYNC_SCHEDULER_BOOL: raw.ENABLE_SYNC_SCHEDULER !== 'false' && raw.NODE_ENV !== 'test',
  ALLOWED_ORIGINS: Array.from(
    new Set(
      [
        ...raw.FRONTEND_ORIGIN.split(','),
        raw.APP_URL,
      ]
        .map((o) => o.trim().replace(/\/$/, ''))
        .filter(Boolean),
    ),
  ),
};

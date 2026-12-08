import { execFileSync } from 'node:child_process';
import { prisma } from '../config/prisma.ts';
import { env } from '../config/env.ts';

let bootstrapped = false;

/**
 * Ensures the local SQLite database has migrations applied and demo data seeded
 * in development/test when starting from a fresh or empty database file.
 */
export async function ensureLocalDatabase(): Promise<void> {
  if (bootstrapped || env.isProd) return;

  try {
    const userCount = await prisma.user.count();
    if (userCount > 0) {
      bootstrapped = true;
      return;
    }
  } catch {
    // Table missing (e.g. P2021) — fall through to migrate + seed
  }

  if (!env.DATABASE_URL.startsWith('file:')) {
    return;
  }

  const childEnv = {
    ...process.env,
    DATABASE_URL: env.DATABASE_URL,
  };

  execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
    stdio: 'inherit',
    env: childEnv,
  });
  execFileSync('npx', ['tsx', 'prisma/seed.js'], {
    stdio: 'inherit',
    env: childEnv,
  });

  bootstrapped = true;
}

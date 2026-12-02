import cron, { type ScheduledTask } from 'node-cron';
import { env } from '../config/env.ts';
import { syncAllPortals } from '../integrations/index.ts';

let task: ScheduledTask | null = null;
let running = false;

export function startSyncScheduler(): void {
  if (!env.ENABLE_SYNC_SCHEDULER_BOOL) {
    return;
  }
  if (!cron.validate(env.SYNC_CRON_SCHEDULE)) {
    console.error(`Invalid SYNC_CRON_SCHEDULE "${env.SYNC_CRON_SCHEDULE}"; scheduler disabled.`);
    return;
  }
  if (task) return;

  task = cron.schedule(env.SYNC_CRON_SCHEDULE, async () => {
    if (running) return;
    running = true;
    try {
      await syncAllPortals({
        email: 'cron-scheduler@laportal.internal',
        role: 'SYSTEM',
      });
    } catch (err) {
      // Never crash the server on background sync failure
      console.error('Background sync job error:', err);
    } finally {
      running = false;
    }
  });
}

export function stopSyncScheduler(): void {
  if (task) {
    task.stop();
    task = null;
  }
}

import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { env } from './backend/src/config/env.ts';
import { app } from './backend/src/app.ts';
import { startSyncScheduler } from './backend/src/jobs/syncScheduler.ts';
import { ensureLocalDatabase } from './backend/src/utils/bootstrapDb.ts';

async function startServer() {
  await ensureLocalDatabase();
  if (!env.isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  startSyncScheduler();

  app.listen(env.PORT, '0.0.0.0', () => {
    console.log(`Land Acquisition Portal running on http://0.0.0.0:${env.PORT} (${env.NODE_ENV})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

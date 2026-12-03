import express from 'express';
import path from 'path';
import 'dotenv/config';
import { healthRouter } from './server/routes/healthRoutes.ts';
import { aiRouter } from './server/routes/aiRoutes.ts';
import { workspaceRouter } from './server/routes/workspaceRoutes.ts';

export function createApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (req.path.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store');
    }
    next();
  });

  app.use(express.json({ limit: process.env.JSON_BODY_LIMIT || '2mb' }));

  // Modular API routers
  app.use('/api', healthRouter);
  app.use('/api', aiRouter);
  app.use('/api/v1', workspaceRouter);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  app.use((error: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const status = error?.type === 'entity.too.large' ? 413 : error?.type === 'entity.parse.failed' ? 400 : 500;
    const message =
      status === 413
        ? 'Request body exceeds the configured request limit.'
        : status === 400
          ? 'Request body contains invalid JSON.'
          : 'Unexpected server error.';
    if (status === 500) {
      console.error('AURA server error:', error instanceof Error ? error.message : 'Unknown error');
    }
    res.status(status).json({ error: message });
  });

  return app;
}

async function startServer() {
  const rawPort = process.env.PORT || '3000';
  const portValue = Number(rawPort);
  if (!Number.isSafeInteger(portValue) || portValue <= 0 || portValue > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535.');
  }
  const PORT = portValue;
  const HOST = process.env.HOST || '0.0.0.0';

  const app = createApp();

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath, { index: false, maxAge: '1y', immutable: true }));
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = app.listen(PORT, HOST, () => {
    console.log(`AURA Server running on http://${HOST}:${PORT}`);
  });
  server.on('error', (error) => {
    console.error('AURA failed to start:', error.message);
    process.exitCode = 1;
  });
  const shutdown = () => server.close(() => process.exit(0));
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

const isDirectRun =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  (process.argv[1].endsWith('server.ts') || process.argv[1].endsWith('server.cjs'));

if (isDirectRun) {
  startServer().catch((error) => {
    console.error('AURA failed to initialize:', error instanceof Error ? error.message : 'Unknown error');
    process.exitCode = 1;
  });
}

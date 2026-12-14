import crypto from 'crypto';
import express from 'express';
import helmet from 'helmet';
import path from 'path';
import 'dotenv/config';
import { healthRouter } from './server/routes/healthRoutes.ts';
import { aiRouter } from './server/routes/aiRoutes.ts';
import { cleanupAbandonedUploads, workspaceRouter } from './server/routes/workspaceRoutes.ts';
import { expressStaticLimiter } from './server/middleware/rateLimit.ts';
import {
  assertProductionDatabaseSecurity,
  isDatabaseConfigured,
  pool,
  verifyStartupDatabaseRls,
} from './src/db/index.ts';

function resolveRequestId(rawHeader: string | string[] | undefined): string {
  const candidate = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
  if (candidate && /^[a-zA-Z0-9_-]{8,64}$/.test(candidate.trim())) {
    return candidate.trim();
  }
  return `req-${crypto.randomBytes(8).toString('hex')}`;
}

export function isProductionRuntime(): boolean {
  const isBundledServer = Boolean(process.argv[1]?.endsWith('server.cjs'));
  if (process.env.NODE_ENV === 'production') return true;
  if (isBundledServer && process.env.NODE_ENV !== 'development') return true;
  return false;
}

export function createApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const isPreviewIframe = process.env.DISABLE_HMR === 'true' && !isProductionRuntime();
  const isProduction = isProductionRuntime();

  app.use(
    helmet({
      frameguard: { action: 'deny' },
      hsts: {
        maxAge: 31_536_000,
        includeSubDomains: true,
      },
      referrerPolicy: { policy: 'no-referrer' },
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: isProduction
            ? ["'self'", 'https://apis.google.com', 'https://*.firebaseapp.com']
            : ["'self'", "'unsafe-inline'", 'https://apis.google.com', 'https://*.firebaseapp.com'],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'blob:', 'https://*.googleusercontent.com'],
          connectSrc: [
            "'self'",
            'https://*.googleapis.com',
            'https://*.firebaseio.com',
            'https://*.firebaseapp.com',
            'https://securetoken.googleapis.com',
            'https://identitytoolkit.googleapis.com',
          ],
          frameSrc: [
            "'self'",
            'https://*.firebaseapp.com',
            'https://accounts.google.com',
          ],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: isPreviewIframe
            ? ["'self'", 'https://aistudio.google.com', 'https://*.googleusercontent.com', 'https://*.usercontent.goog']
            : ["'none'"],
        },
      },
    })
  );

  if (isPreviewIframe) {
    // Allow AI Studio preview iframe during local dev preview while keeping Helmet frameguard enabled by default.
    app.use((_req, res, next) => {
      res.removeHeader('X-Frame-Options');
      next();
    });
  }

  app.use((req, res, next) => {
    const requestId = resolveRequestId(req.headers['x-request-id']);
    res.locals.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);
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
    res.status(404).json({
      error: 'API route not found.',
      requestId: res.locals.requestId,
    });
  });

  app.use((error: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const requestId = typeof res.locals.requestId === 'string' ? res.locals.requestId : 'unknown';
    const errObj = error && typeof error === 'object' ? (error as { type?: string }) : {};
    const status = errObj.type === 'entity.too.large' ? 413 : errObj.type === 'entity.parse.failed' ? 400 : 500;
    const message =
      status === 413
        ? 'Request body exceeds the configured request limit.'
        : status === 400
          ? 'Request body contains invalid JSON.'
          : 'Unexpected server error.';
    if (status === 500) {
      // Structured safe log: never log request bodies, headers, tokens, or secrets.
      console.error(
        JSON.stringify({
          level: 'error',
          event: 'unhandled_server_error',
          requestId,
          method: req.method,
          path: req.path,
          errorName: error instanceof Error ? error.name : 'UnknownError',
        })
      );
    }
    res.status(status).json({ error: message, requestId });
  });

  return app;
}

async function startServer() {
  assertProductionDatabaseSecurity();
  await verifyStartupDatabaseRls({
    failOnUnreachable: process.env.REQUIRE_DB_AT_STARTUP === 'true',
  });

  const rawPort = process.env.PORT || '3000';
  const portValue = Number(rawPort);
  if (!Number.isSafeInteger(portValue) || portValue <= 0 || portValue > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535.');
  }
  const PORT = portValue;
  const HOST = process.env.HOST || '0.0.0.0';

  const app = createApp();

  if (!isProductionRuntime()) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    // Only content-hashed Vite bundles under /assets get immutable 1-year caching.
    app.use('/assets', express.static(path.join(distPath, 'assets'), { maxAge: '1y', immutable: true }));
    app.use(express.static(distPath, { index: false, maxAge: '1h' }));
    app.get('*', expressStaticLimiter, (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = app.listen(PORT, HOST, () => {
    console.log(`AURA Server running on http://${HOST}:${PORT} (${isProductionRuntime() ? 'production' : 'development'})`);
  });
  server.on('error', (error) => {
    console.error('AURA failed to start:', error.message);
    process.exitCode = 1;
  });

  // Periodically prune abandoned UPLOADING staged datasets (default > 2 hours old).
  const cleanupTimer = setInterval(() => {
    if (!isDatabaseConfigured()) return;
    cleanupAbandonedUploads().catch((err) => {
      console.error('Abandoned upload cleanup failed:', err instanceof Error ? err.message : 'Unknown error');
    });
  }, 15 * 60 * 1000);
  cleanupTimer.unref();

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    clearInterval(cleanupTimer);
    console.log(`Received ${signal}; shutting down AURA server gracefully...`);

    const forceTimer = setTimeout(() => {
      console.error('Graceful shutdown timed out after 10s; forcing exit.');
      process.exit(1);
    }, 10_000);
    forceTimer.unref();

    server.close(async () => {
      try {
        if (isDatabaseConfigured()) {
          await pool.end();
        }
      } catch (err) {
        console.error('Error closing PostgreSQL pool:', err instanceof Error ? err.message : 'Unknown error');
      } finally {
        clearTimeout(forceTimer);
        process.exit(0);
      }
    });
  };
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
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

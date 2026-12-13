import cors from 'cors';
import express, { type RequestHandler } from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { config } from './server/config.ts';
import { closeDb, getDb } from './server/db.ts';
import { startRefreshScheduler } from './server/feeds/refresh.ts';
import { articlesRouter } from './server/routes/articles.ts';
import { feedsRouter } from './server/routes/feeds.ts';
import { handleRouteError, sendApiError } from './server/routes/helpers.ts';
import { opmlRouter } from './server/routes/opml.ts';
import { rulesRouter } from './server/routes/rules.ts';
import { settingsRouter } from './server/routes/settings.ts';
import { starterPacksRouter } from './server/routes/starterPacks.ts';
import { pruneOldArticles } from './server/retention.ts';
import { seedDemoDataIfFirstLaunch } from './server/seed.ts';

function createSlidingWindowRateLimiter(maxRequests: number, windowMs: number): RequestHandler {
  const hits = new Map<string, number[]>();
  const cleanupTimer = setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [key, timestamps] of hits.entries()) {
      const kept = timestamps.filter((t) => t > cutoff);
      if (kept.length === 0) hits.delete(key);
      else hits.set(key, kept);
    }
  }, windowMs);
  cleanupTimer.unref();

  return (req, res, next) => {
    const key = req.ip || req.socket.remoteAddress || 'local';
    const now = Date.now();
    const cutoff = now - windowMs;
    const recent = (hits.get(key) || []).filter((t) => t > cutoff);

    if (recent.length >= maxRequests) {
      res.setHeader('Retry-After', String(Math.ceil(windowMs / 1000)));
      sendApiError(
        res,
        429,
        'RATE_LIMITED',
        'Too many feed fetch requests in a short period. Please wait a moment and try again.'
      );
      return;
    }

    recent.push(now);
    hits.set(key, recent);
    next();
  };
}

async function bootstrap(): Promise<void> {
  const db = getDb();
  seedDemoDataIfFirstLaunch(db);
  const refreshInterval = startRefreshScheduler(db);
  // Age-based retention: once at startup, then hourly.
  const runRetention = () => {
    try {
      pruneOldArticles(db);
    } catch (err) {
      console.error('Article retention pass failed:', err);
    }
  };
  runRetention();
  const retentionInterval = setInterval(runRetention, 60 * 60_000);
  retentionInterval.unref();

  const app = express();
  app.disable('x-powered-by');
  const httpServer = http.createServer(app);

  // Baseline security headers (safe for iframe preview hosting)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  const allowedOrigins = config.allowedOrigin
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  if (config.standaloneApi || process.env.ALLOWED_ORIGIN) {
    app.use(
      cors({
        origin: allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins,
        credentials: false,
      })
    );
  }

  app.use(express.json({ limit: '1500kb' }));

  app.get('/api/health', (_req, res) => {
    try {
      db.prepare('SELECT 1').get();
      res.json({ ok: true, db: 'ok', timestamp: new Date().toISOString() });
    } catch {
      res.status(503).json({ ok: false, db: 'error', timestamp: new Date().toISOString() });
    }
  });

  // Rate limit outbound feed discovery/refresh and OPML imports
  const feedFetchLimiter = createSlidingWindowRateLimiter(30, 60_000);
  const opmlImportLimiter = createSlidingWindowRateLimiter(6, 5 * 60_000);
  app.post('/api/feeds', feedFetchLimiter);
  app.post('/api/feeds/refresh', feedFetchLimiter);
  app.post('/api/feeds/:id/refresh', feedFetchLimiter);
  app.post('/api/feeds/:id/rediscover', feedFetchLimiter);
  app.post('/api/articles/:id/full-text', feedFetchLimiter);
  app.post('/api/import/opml', opmlImportLimiter);
  app.post('/api/starter-packs/subscribe', opmlImportLimiter);

  app.use('/api/feeds', feedsRouter);
  app.use('/api/articles', articlesRouter);
  app.use('/api', opmlRouter);
  app.use('/api/settings', settingsRouter);
  app.use('/api/starter-packs', starterPacksRouter);
  app.use('/api/rules', rulesRouter);

  app.use('/api', (_req, res) => {
    sendApiError(res, 404, 'ENDPOINT_NOT_FOUND', 'Requested API endpoint does not exist.');
  });

  app.use(handleRouteError);

  if (!config.standaloneApi) {
    if (!config.isProduction) {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          ws: { server: httpServer },
        },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } else {
      const distDir = path.resolve(process.cwd(), 'dist');
      if (fs.existsSync(distDir)) {
        app.use(
          '/assets',
          express.static(path.join(distDir, 'assets'), {
            maxAge: '1y',
            immutable: true,
          })
        );
        app.use(express.static(distDir, { index: false, maxAge: '1h' }));
        // Improved: '/{*splat}' is Express 5 syntax; on the installed Express 4 it never
        // matched, so production returned 404 for "/" and every client-side route.
        app.get('*', (_req, res) => {
          res.setHeader('Cache-Control', 'no-cache');
          res.sendFile(path.join(distDir, 'index.html'));
        });
      }
    }
  }

  // Improved: the API has no authentication, so dev now binds to loopback only instead of
  // exposing read/delete endpoints to the whole LAN. Production keeps 0.0.0.0 (containers
  // need it); override either with HOST.
  httpServer.listen(config.port, config.host, () => {
    console.log(
      `Feedline ${config.standaloneApi ? 'API' : 'app'} listening on http://${config.host}:${config.port}`
    );
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}, shutting down Feedline cleanly...`);
    clearInterval(refreshInterval);
    clearInterval(retentionInterval);
    httpServer.close(() => {
      closeDb();
      process.exit(0);
    });
    setTimeout(() => {
      closeDb();
      process.exit(1);
    }, 5000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

bootstrap().catch((err) => {
  console.error('Failed to start Feedline server:', err);
  process.exit(1);
});

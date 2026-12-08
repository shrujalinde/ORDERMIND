import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getEnvConfig } from './src/server/config/env.ts';
import { checkDatabaseHealth, closePool } from './src/db/index.ts';
import { apiRouter } from './src/server/routes/api.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const env = getEnvConfig();
  const app = express();
  const PORT = env.PORT;

  app.use(express.json({ limit: '10mb' }));

  // Liveness & readiness health check endpoints
  app.get('/api/health', async (_req, res) => {
    const dbHealth = await checkDatabaseHealth();
    res.status(dbHealth.connected ? 200 : 503).json({
      status: dbHealth.connected ? 'ok' : 'degraded',
      service: 'ORDERMIND',
      environment: env.NODE_ENV,
      database: {
        connected: dbHealth.connected,
        latencyMs: dbHealth.latencyMs,
      },
      capabilities: {
        geminiConfigured: env.hasGeminiApiKey,
        demoSessionEnabled: env.ENABLE_DEMO_SESSION,
      },
    });
  });

  app.get('/api/health/ready', async (_req, res) => {
    const dbHealth = await checkDatabaseHealth();
    if (!dbHealth.connected) {
      return res.status(503).json({
        ready: false,
        databaseConnected: false,
        error: dbHealth.error || 'Database unreachable',
      });
    }
    return res.status(200).json({
      ready: true,
      databaseConnected: true,
      latencyMs: dbHealth.latencyMs,
    });
  });

  // Mount ORDERMIND backend API
  app.use('/api', apiRouter);

  const distPath = path.join(__dirname, 'dist');
  const indexHtmlPath = path.join(distPath, 'index.html');

  if (env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    if (!fs.existsSync(indexHtmlPath)) {
      console.warn(
        `[WARN] Production build directory not found at ${indexHtmlPath}. Run "npm run build" before starting in production mode.`
      );
    }
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        return res.status(404).json({ error: `API route not found: ${req.method} ${req.path}` });
      }
      if (!fs.existsSync(indexHtmlPath)) {
        return res.status(503).json({
          error: 'Frontend build artifacts missing. Run "npm run build" to generate dist/index.html.',
        });
      }
      return res.sendFile(indexHtmlPath);
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`ORDERMIND server running on http://0.0.0.0:${PORT} [${env.NODE_ENV}]`);
  });

  const gracefulShutdown = async (signal: string) => {
    console.log(`Received ${signal}. Closing HTTP server and PostgreSQL connection pool...`);
    server.close(async () => {
      try {
        await closePool();
        process.exit(0);
      } catch (err) {
        console.error('Error closing PostgreSQL pool during shutdown:', err);
        process.exit(1);
      }
    });
    setTimeout(() => {
      process.exit(0);
    }, 5000).unref();
  };

  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});

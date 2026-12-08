import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { initializeDatabase } from './server/db.ts';
import { apiRouter } from './server/routes.ts';
import { setupRealtimeServer } from './server/realtime.ts';

async function startServer() {
  // Initialize SQLite relational schema and seed demo data
  initializeDatabase();

  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  // Safely serve uploaded images with path traversal protection
  const uploadsDir = path.resolve(process.cwd(), 'uploads');
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }

  app.get('/uploads/:filename', (req, res) => {
    const filename = path.basename(req.params.filename);
    const resolvedPath = path.resolve(uploadsDir, filename);
    if (!resolvedPath.startsWith(uploadsDir + path.sep)) {
      return res.status(400).json({ error: 'Invalid filename.' });
    }
    if (!fs.existsSync(resolvedPath)) {
      return res.status(404).json({ error: 'File not found.' });
    }
    return res.sendFile(resolvedPath);
  });

  // Health probe
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'student-stack' });
  });

  // CSRF guard for cookie-authenticated mutations
  app.use('/api', (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const hasBearer = typeof req.headers.authorization === 'string' && req.headers.authorization.startsWith('Bearer ');
    const hasCustomHeader = req.headers['x-requested-with'] === 'StudentStack';
    const origin = req.headers.origin;
    const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || '';
    let sameOrigin = false;
    if (typeof origin === 'string' && host) {
      try {
        sameOrigin = new URL(origin).host === host;
      } catch {
        sameOrigin = false;
      }
    }
    if (hasBearer || hasCustomHeader || sameOrigin) {
      return next();
    }
    return res.status(403).json({ error: 'Cross-site request blocked.' });
  });

  // Mount REST API
  app.use('/api', apiRouter);

  const server = http.createServer(app);
  setupRealtimeServer(server);

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Student Stack server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Student Stack server:', err);
  process.exit(1);
});

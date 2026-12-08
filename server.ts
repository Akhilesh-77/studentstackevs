import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { initializeDatabase } from './server/db.ts';
import { apiRouter } from './server/routes.ts';
import { setupRealtimeServer } from './server/realtime.ts';
import {
  GeminiServiceError,
  generateListingDescriptionStrict,
  parseSearchStrict,
  runStackMateChatStrict,
  suggestFairPriceWithGemini,
} from './server/ai.ts';

async function startServer() {
  // Initialize SQLite relational schema and seed demo data
  initializeDatabase();

  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  // Simple per-IP sliding-window rate limiter for AI endpoints
  const aiRateBuckets = new Map<string, number[]>();
  const aiRateLimit = (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const ip = req.ip || 'local';
    const now = Date.now();
    const windowMs = 60_000;
    const maxPerMin = 30;
    const recent = (aiRateBuckets.get(ip) || []).filter((ts) => now - ts < windowMs);
    if (recent.length >= maxPerMin) {
      return res.status(429).json({ error: 'Too many AI requests. Please wait a moment and try again.' });
    }
    recent.push(now);
    aiRateBuckets.set(ip, recent);
    return next();
  };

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
    const key = process.env.GEMINI_API_KEY;
    const aiConfigured = Boolean(key && key !== 'MY_GEMINI_API_KEY' && key.trim().length >= 10);
    res.json({ ok: true, service: 'student-stack', aiConfigured });
  });

  // CSRF guard for mutations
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

  // ---------------- SECURE SERVER-SIDE GEMINI AI PROXY ROUTES ----------------
  app.post('/api/gemini/fair-price', aiRateLimit, async (req, res) => {
    try {
      const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 140) : '';
      if (title.length < 2) {
        return res.status(400).json({ error: 'Item title is required for Fair Price AI.' });
      }
      const category =
        typeof req.body?.category === 'string' ? req.body.category.trim().slice(0, 80) : 'Campus Resources';
      const condition =
        typeof req.body?.condition === 'string' ? req.body.condition.trim().slice(0, 40) : 'Good';
      const exchangeType =
        typeof req.body?.exchangeType === 'string' && req.body.exchangeType.toUpperCase() === 'RENT'
          ? 'RENT'
          : 'SELL';
      const rentalDuration =
        typeof req.body?.rentalDuration === 'string' ? req.body.rentalDuration.trim().slice(0, 50) : 'per week';
      const description =
        typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 500) : '';
      const branch = typeof req.body?.branch === 'string' ? req.body.branch.trim().slice(0, 80) : '';
      const comparables = Array.isArray(req.body?.comparables) ? req.body.comparables.slice(0, 8) : [];

      const suggestion = await suggestFairPriceWithGemini({
        title,
        category,
        condition,
        exchangeType,
        rentalDuration,
        description,
        branch,
        comparables,
      });
      return res.json({ suggestion });
    } catch (err) {
      if (err instanceof GeminiServiceError) {
        return res.status(err.status).json({ error: err.message, code: err.code });
      }
      return res.status(502).json({ error: 'Unable to reach Gemini Fair Price AI right now.' });
    }
  });

  app.post('/api/gemini/generate-description', aiRateLimit, async (req, res) => {
    try {
      const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 140) : '';
      if (title.length < 2) {
        return res.status(400).json({ error: 'Item title is required.' });
      }
      const result = await generateListingDescriptionStrict({
        title,
        category: typeof req.body?.category === 'string' ? req.body.category.trim().slice(0, 80) : 'Campus Resources',
        condition: typeof req.body?.condition === 'string' ? req.body.condition.trim().slice(0, 40) : 'Good',
        exchangeType: typeof req.body?.exchangeType === 'string' ? req.body.exchangeType.trim().slice(0, 20) : 'SELL',
        features: typeof req.body?.features === 'string' ? req.body.features.trim().slice(0, 400) : '',
        branch: typeof req.body?.branch === 'string' ? req.body.branch.trim().slice(0, 80) : '',
        semester: req.body?.semester ? String(req.body.semester).slice(0, 10) : '',
      });
      return res.json(result);
    } catch (err) {
      if (err instanceof GeminiServiceError) {
        return res.status(err.status).json({ error: err.message, code: err.code });
      }
      return res.status(502).json({ error: 'Unable to reach Gemini AI right now.' });
    }
  });

  app.post('/api/gemini/parse-search', aiRateLimit, async (req, res) => {
    try {
      const query = typeof req.body?.query === 'string' ? req.body.query.trim().slice(0, 200) : '';
      if (!query) {
        return res.status(400).json({ error: 'Search query is required.' });
      }
      const categories = Array.isArray(req.body?.categories)
        ? req.body.categories
            .slice(0, 20)
            .map((c: Record<string, unknown>) => ({
              slug: String(c?.slug || '').slice(0, 60),
              name: String(c?.name || '').slice(0, 80),
            }))
            .filter((c: { slug: string; name: string }) => c.slug && c.name)
        : [];
      const filters = await parseSearchStrict(query, categories);
      return res.json({ filters, usedGemini: true });
    } catch (err) {
      if (err instanceof GeminiServiceError) {
        return res.status(err.status).json({ error: err.message, code: err.code });
      }
      return res.status(502).json({ error: 'Unable to parse search with Gemini right now.' });
    }
  });

  app.post('/api/gemini/chat', aiRateLimit, async (req, res) => {
    try {
      const message = typeof req.body?.message === 'string' ? req.body.message.trim().slice(0, 500) : '';
      if (!message) {
        return res.status(400).json({ error: 'Please ask StackMate a question.' });
      }
      const history = Array.isArray(req.body?.history)
        ? req.body.history.slice(-6).map((h: Record<string, unknown>) => ({
            role: h?.role === 'assistant' ? ('assistant' as const) : ('user' as const),
            text: String(h?.text || '').slice(0, 400),
          }))
        : [];
      const categories = Array.isArray(req.body?.categories) ? req.body.categories.slice(0, 20) : [];
      const listings = Array.isArray(req.body?.listings) ? req.body.listings.slice(0, 80) : [];

      const result = await runStackMateChatStrict({ message, history, categories, listings });
      return res.json(result);
    } catch (err) {
      if (err instanceof GeminiServiceError) {
        return res.status(err.status).json({ error: err.message, code: err.code });
      }
      return res.status(502).json({ error: 'Unable to reach StackMate Gemini AI right now.' });
    }
  });

  // Mount REST API
  app.use('/api', apiRouter);

  const server = http.createServer(app);
  setupRealtimeServer(server);

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    // HMR is disabled in this environment; serve a WebSocket-free /@vite/client
    // runtime so dev CSS injection and module hot contexts work without opening
    // failing WebSocket connections behind the preview proxy.
    const NO_HMR_VITE_CLIENT = `
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if (typeof document !== 'undefined') {
  document.querySelectorAll('style[data-vite-dev-id]').forEach((el) => {
    sheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
}
let lastInsertedStyle;
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement('afterend', style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id="' + CSS.escape(id) + '"]').forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  const data = {};
  return {
    data,
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export class ErrorOverlay extends HTMLElement {}
`.trim();

    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.send(NO_HMR_VITE_CLIENT);
    });

    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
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

import express from 'express';
import cors from 'cors';
import { requirePassword } from './auth.js';
import { errorHandler } from './errors.js';
import { requestLog } from './requestLog.js';
import { notesRouter } from './routes/notes.js';
import { remixRouter } from './routes/remix.js';

export const app = express();
// Proxies in front of the API whose X-Forwarded-For to believe, so req.ip is the real client. On
// the box that's 2: host nginx and the frontend's nginx (docker-compose.yml). 0 trusts none.
app.set('trust proxy', Number(process.env.TRUST_PROXY ?? 0));
app.disable('x-powered-by');
app.use(requestLog);
// The app and the API share an origin (Vite and nginx both proxy /api), so other sites get no
// access unless CORS_ORIGIN lists them, comma-separated
const corsOrigins = (process.env.CORS_ORIGIN ?? '').split(',').filter(Boolean);
if (corsOrigins.length) {
  app.use(
    cors({ origin: corsOrigins, exposedHeaders: ['X-RateLimit-Limit', 'X-RateLimit-Remaining'] }),
  );
}
// Everything here is somebody's private notes: no copies in browser or proxy caches
app.use('/api', (_req, res, next) => {
  res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  next();
});
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// Auth handshake: returns or creates user from password
app.get('/api/auth', requirePassword, (req, res) => {
  // isNew: nobody had used this password before, so it opened an empty notebook
  res.json({ ok: true, userId: req.userId, isNew: req.isNewNotebook });
});

app.use('/api', notesRouter, remixRouter);

// Must come last
app.use(errorHandler);

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp as createTimelineApp } from '../Marvel Timeline Scramble/server/src/index.js';
import { createApp as createTriviaApp } from '../Trivia/Trivia/server/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const SOURCE_VISIBILITY_FILE = path.join(ROOT_DIR, 'data', 'visibility.json');
const RUNTIME_VISIBILITY_FILE = process.env.VERCEL
  ? path.join(os.tmpdir(), 'srujan-visibility.json')
  : SOURCE_VISIBILITY_FILE;

const PANEL_ADMIN_PASSWORD =
  process.env.PANEL_ADMIN_PASSWORD || process.env.ADMIN_PASSWORD || 'srujan-admin-2026';
const PANEL_AUTH_SECRET =
  process.env.PANEL_AUTH_SECRET ||
  process.env.AUTH_SECRET ||
  crypto.createHash('sha256').update(`srujan-panel:${PANEL_ADMIN_PASSWORD}`).digest('hex');

const DEFAULT_VISIBILITY = {
  timeline: true,
  trivia: true,
};

function loadVisibility() {
  for (const filePath of [RUNTIME_VISIBILITY_FILE, SOURCE_VISIBILITY_FILE]) {
    try {
      if (fs.existsSync(filePath)) {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        return {
          timeline: parsed.timeline !== false,
          trivia: parsed.trivia !== false,
        };
      }
    } catch {
      // Ignore corrupt or inaccessible file
    }
  }
  return { ...DEFAULT_VISIBILITY };
}

function saveVisibility(next) {
  try {
    fs.mkdirSync(path.dirname(RUNTIME_VISIBILITY_FILE), { recursive: true });
    fs.writeFileSync(RUNTIME_VISIBILITY_FILE, JSON.stringify(next, null, 2));
  } catch {
    // Ignore write failure on read-only environments
  }
}

let visibility = loadVisibility();

function safeCompare(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signAdminCookie() {
  const exp = Date.now() + 1000 * 60 * 60 * 12;
  const payload = Buffer.from(JSON.stringify({ role: 'panel-admin', exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', PANEL_AUTH_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminToken(token) {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expected = crypto.createHmac('sha256', PANEL_AUTH_SECRET).update(payload).digest('base64url');
  if (!safeCompare(sig, expected)) return false;
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return decoded?.role === 'panel-admin' && Number(decoded.exp) > Date.now();
  } catch {
    return false;
  }
}

function parseCookies(cookieHeader) {
  const result = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    result[k] = decodeURIComponent(v);
  }
  return result;
}

function isPanelAdmin(req) {
  const cookies = parseCookies(req.headers.cookie);
  if (verifyAdminToken(cookies.srujan_panel_admin)) return true;
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ') && verifyAdminToken(auth.slice(7))) return true;
  return false;
}

function sendJson(res, status, data, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(JSON.stringify(data));
}

async function readJsonBody(req) {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      return req.body ? JSON.parse(req.body) : {};
    }
    if (Buffer.isBuffer(req.body)) {
      const text = req.body.toString('utf8');
      return text ? JSON.parse(text) : {};
    }
    return req.body && typeof req.body === 'object' ? req.body : {};
  }

  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > 64 * 1024) {
        reject(new Error('Body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

let servicesPromise = null;
function getServices() {
  if (!servicesPromise) {
    servicesPromise = Promise.all([createTimelineApp(), createTriviaApp()]).then(
      ([timeline, trivia]) => ({
        timeline: {
          id: 'timeline',
          label: 'Marvel Timeline Scramble',
          prefix: '/timeline',
          app: timeline.app,
          db: timeline.db,
        },
        trivia: {
          id: 'trivia',
          label: 'DOOMSDAY Trivia',
          prefix: '/trivia',
          app: trivia.app,
          db: trivia.db,
        },
      }),
    );
  }
  return servicesPromise;
}

function normalizeRequestUrl(req) {
  const parsed = new URL(req.url || '/', 'http://localhost');
  const routeOverride = parsed.searchParams.get('__route');
  if (routeOverride) {
    parsed.searchParams.delete('__route');
    const qs = parsed.searchParams.toString();
    return `${routeOverride}${qs ? `?${qs}` : ''}`;
  }
  return req.url || '/';
}

function stripPrefix(rawUrl, prefix) {
  const qIndex = rawUrl.indexOf('?');
  const pathPart = qIndex === -1 ? rawUrl : rawUrl.slice(0, qIndex);
  const queryPart = qIndex === -1 ? '' : rawUrl.slice(qIndex);
  const stripped = pathPart.slice(prefix.length) || '/';
  return `${stripped.startsWith('/') ? stripped : `/${stripped}`}${queryPart}`;
}

function isParticipantBlocked(req, svcId, strippedPath) {
  if (visibility[svcId]) return false;
  if (isPanelAdmin(req)) return false;

  if (
    strippedPath === '/admin' ||
    strippedPath.startsWith('/admin/') ||
    strippedPath.startsWith('/api/admin') ||
    strippedPath === '/health' ||
    strippedPath === '/healthz' ||
    (req.method === 'GET' &&
      (strippedPath === '/api/config' ||
        strippedPath === '/api/event' ||
        strippedPath === '/api/leaderboard'))
  ) {
    return false;
  }
  return true;
}

async function checkServiceHealth(svc) {
  try {
    if (svc.id === 'timeline') {
      await svc.db.getConfig();
      return { ok: true, status: 200, detail: `DB: ${svc.db.mode}` };
    }
    const [eventConfig, participants] = await Promise.all([
      svc.db.getEventConfig(),
      svc.db.listParticipants(),
    ]);
    return {
      ok: true,
      status: 200,
      detail: `Status: ${eventConfig?.status || 'waiting'} · Players: ${participants.length}`,
    };
  } catch (err) {
    return { ok: false, status: 503, detail: err.message || 'Unavailable' };
  }
}

function prepareBodyForExpress(req) {
  if (req.body === undefined || req._body) return;
  if (typeof req.body === 'string') {
    try {
      req.body = req.body ? JSON.parse(req.body) : {};
    } catch {
      // leave string as-is
    }
  } else if (Buffer.isBuffer(req.body)) {
    try {
      const text = req.body.toString('utf8');
      req.body = text ? JSON.parse(text) : {};
    } catch {
      // leave buffer as-is
    }
  }
  req._body = true;
}

export default async function handler(req, res) {
  const rawUrl = normalizeRequestUrl(req);
  const [pathname] = rawUrl.split('?');

  if (pathname === '/healthz') {
    sendJson(res, 200, {
      ok: true,
      service: 'srujan-main-panel',
      runtime: process.env.VERCEL ? 'vercel-serverless' : 'node',
      timestamp: new Date().toISOString(),
    });
    return;
  }

  if (pathname === '/api/health') {
    const servicesMap = await getServices();
    const admin = isPanelAdmin(req);
    const activeServices = Object.values(servicesMap).filter((svc) => admin || visibility[svc.id]);
    const entries = await Promise.all(
      activeServices.map(async (svc) => [svc.id, await checkServiceHealth(svc)]),
    );
    const services = Object.fromEntries(entries);
    const allOk = activeServices.length === 0 || Object.values(services).every((s) => s.ok);
    sendJson(res, 200, {
      ok: allOk,
      services,
      visibility,
      isAdmin: admin,
      timestamp: new Date().toISOString(),
    });
    return;
  }

  if (pathname === '/api/visibility' && req.method === 'GET') {
    sendJson(res, 200, { visibility, isAdmin: isPanelAdmin(req) });
    return;
  }

  if (pathname === '/api/panel-events' && req.method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });
    res.end(`retry: 10000\nevent: visibility\ndata: ${JSON.stringify({ visibility })}\n\n`);
    return;
  }

  if (pathname === '/api/panel-admin/login' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const password = String(body.password || '');
      if (!safeCompare(password, PANEL_ADMIN_PASSWORD)) {
        sendJson(res, 401, { error: 'Invalid admin password.' });
        return;
      }
      const token = signAdminCookie();
      const secureFlag = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
      sendJson(
        res,
        200,
        { ok: true, isAdmin: true, visibility },
        {
          'Set-Cookie': `srujan_panel_admin=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=43200${secureFlag}`,
        },
      );
    } catch (err) {
      sendJson(res, 400, { error: err.message || 'Invalid request' });
    }
    return;
  }

  if (pathname === '/api/panel-admin/logout' && req.method === 'POST') {
    sendJson(
      res,
      200,
      { ok: true, isAdmin: false },
      {
        'Set-Cookie': 'srujan_panel_admin=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0',
      },
    );
    return;
  }

  if (pathname === '/api/panel-admin/visibility' && req.method === 'PATCH') {
    if (!isPanelAdmin(req)) {
      sendJson(res, 403, { error: 'Panel admin authentication required.' });
      return;
    }
    try {
      const body = await readJsonBody(req);
      const next = { ...visibility };
      for (const id of ['timeline', 'trivia']) {
        if (typeof body[id] === 'boolean') {
          next[id] = body[id];
        }
      }
      visibility = next;
      saveVisibility(visibility);
      sendJson(res, 200, { ok: true, visibility });
    } catch (err) {
      sendJson(res, 400, { error: err.message || 'Invalid request' });
    }
    return;
  }

  const servicesMap = await getServices();
  const svc =
    pathname === '/timeline' || pathname.startsWith('/timeline/')
      ? servicesMap.timeline
      : pathname === '/trivia' || pathname.startsWith('/trivia/')
        ? servicesMap.trivia
        : null;

  if (!svc) {
    sendJson(res, 404, { error: 'API route not found.' });
    return;
  }

  const targetUrl = stripPrefix(rawUrl, svc.prefix);
  const targetPath = targetUrl.split('?')[0];

  if (isParticipantBlocked(req, svc.id, targetPath)) {
    sendJson(res, 403, {
      error: `${svc.label} is currently hidden from participants by the organizer.`,
      hidden: true,
    });
    return;
  }

  req.url = targetUrl;
  prepareBodyForExpress(req);

  return new Promise((resolve) => {
    res.once('finish', resolve);
    res.once('close', resolve);
    svc.app(req, res, (err) => {
      if (err && !res.headersSent) {
        sendJson(res, 500, { error: err.message || 'Internal server error' });
      } else if (!res.headersSent) {
        sendJson(res, 404, { error: 'Not found' });
      }
      resolve();
    });
  });
}

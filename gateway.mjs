import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = __dirname;
const DASHBOARD_DIR = path.join(ROOT_DIR, 'dashboard');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const VISIBILITY_FILE = path.join(DATA_DIR, 'visibility.json');

function loadDotEnv(envPath = path.join(ROOT_DIR, '.env')) {
  if (!fs.existsSync(envPath)) return;
  const raw = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let value = line.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadDotEnv();

const GATEWAY_PORT = Number(process.env.PORT || 3000);
const TIMELINE_PORT = Number(process.env.TIMELINE_PORT || 3102);
const TRIVIA_PORT = Number(process.env.TRIVIA_PORT || 3103);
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
  try {
    if (fs.existsSync(VISIBILITY_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(VISIBILITY_FILE, 'utf8'));
      return {
        timeline: parsed.timeline !== false,
        trivia: parsed.trivia !== false,
      };
    }
  } catch {
    // Fall back to defaults on corrupt file
  }
  return { ...DEFAULT_VISIBILITY };
}

function saveVisibility(next) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(VISIBILITY_FILE, JSON.stringify(next, null, 2));
}

let visibility = loadVisibility();
const sseClients = new Set();

function broadcastVisibility() {
  const payload = `event: visibility\ndata: ${JSON.stringify({ visibility })}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(payload);
    } catch {
      sseClients.delete(res);
    }
  }
}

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

function readJsonBody(req) {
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

function sendJson(res, status, data, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(JSON.stringify(data));
}

const SERVICES = [
  {
    id: 'timeline',
    label: 'Marvel Timeline Scramble',
    prefix: '/timeline',
    port: TIMELINE_PORT,
    cwd: path.join(ROOT_DIR, 'Marvel Timeline Scramble', 'server'),
    args: ['src/index.js'],
    healthPath: '/api/health',
    env: {
      PORT: String(TIMELINE_PORT),
      ADMIN_PASSWORD:
        process.env.TIMELINE_ADMIN_PASSWORD || process.env.ADMIN_PASSWORD || 'tva-multiverse-admin',
      AUTH_SECRET: process.env.AUTH_SECRET || 'srujan-timeline-auth-secret-2026',
    },
  },
  {
    id: 'trivia',
    label: 'DOOMSDAY Trivia',
    prefix: '/trivia',
    port: TRIVIA_PORT,
    cwd: path.join(ROOT_DIR, 'Trivia', 'Trivia'),
    args: ['server/index.js'],
    healthPath: '/api/event',
    env: {
      PORT: String(TRIVIA_PORT),
      ADMIN_PASSWORD:
        process.env.TRIVIA_ADMIN_PASSWORD || process.env.ADMIN_PASSWORD || 'doomsday-admin-2026',
      SESSION_SECRET: process.env.SESSION_SECRET || 'doomsday-multiverse-hmac-secret-2026',
    },
  },
];

const children = new Map();
let shuttingDown = false;

function startService(svc) {
  if (shuttingDown) return;

  const child = spawn(process.execPath, svc.args, {
    cwd: svc.cwd,
    env: { ...process.env, ...svc.env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  children.set(svc.id, child);

  child.stdout.on('data', (chunk) => {
    for (const line of chunk.toString().split(/\r?\n/)) {
      if (line) console.log(`[${svc.id}] ${line}`);
    }
  });

  child.stderr.on('data', (chunk) => {
    for (const line of chunk.toString().split(/\r?\n/)) {
      if (line) console.error(`[${svc.id}] ${line}`);
    }
  });

  child.on('exit', (code, signal) => {
    children.delete(svc.id);
    if (shuttingDown) return;
    console.error(`[${svc.id}] exited (code=${code}, signal=${signal}); restarting in 2s...`);
    setTimeout(() => startService(svc), 2000).unref();
  });
}

function matchService(rawUrl) {
  const urlPath = (rawUrl || '/').split('?')[0];
  for (const svc of SERVICES) {
    if (urlPath === svc.prefix || urlPath.startsWith(`${svc.prefix}/`)) {
      return svc;
    }
  }
  return null;
}

function stripPrefix(rawUrl, prefix) {
  const qIndex = rawUrl.indexOf('?');
  const pathPart = qIndex === -1 ? rawUrl : rawUrl.slice(0, qIndex);
  const queryPart = qIndex === -1 ? '' : rawUrl.slice(qIndex);
  const stripped = pathPart.slice(prefix.length) || '/';
  return `${stripped.startsWith('/') ? stripped : `/${stripped}`}${queryPart}`;
}

function isParticipantBlockedFromService(req, svc) {
  if (visibility[svc.id]) return false;
  if (isPanelAdmin(req)) return false;

  const stripped = stripPrefix(req.url || '/', svc.prefix).split('?')[0];
  if (
    stripped === '/admin' ||
    stripped.startsWith('/admin/') ||
    stripped.startsWith('/api/admin') ||
    stripped.startsWith('/assets/') ||
    stripped === '/health' ||
    stripped === '/healthz' ||
    (req.method === 'GET' &&
      (stripped === '/api/config' || stripped === '/api/event' || stripped === '/api/leaderboard'))
  ) {
    return false;
  }
  return true;
}

function sendHiddenAppResponse(req, res, svc) {
  const stripped = stripPrefix(req.url || '/', svc.prefix).split('?')[0];
  if (stripped.startsWith('/api')) {
    sendJson(res, 403, {
      error: `${svc.label} is currently hidden from participants by the organizer.`,
      hidden: true,
    });
    return;
  }

  res.writeHead(403, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${svc.label} — Standby</title>
    <style>
      body { margin:0; min-height:100vh; display:grid; place-items:center; background:#070911; color:#f1f5f9; font-family:system-ui,sans-serif; padding:24px; }
      .card { max-width:440px; width:100%; background:#0f1422; border:1px solid rgba(148,163,184,.2); border-radius:16px; padding:28px; text-align:center; }
      h1 { margin:0 0 10px; font-size:20px; }
      p { margin:0 0 20px; color:#94a3b8; font-size:14px; line-height:1.5; }
      a { display:inline-block; padding:10px 16px; border-radius:10px; background:#0284c7; color:#fff; text-decoration:none; font-weight:600; font-size:13px; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>${svc.label} is currently hidden</h1>
      <p>The organizer has not made this activity visible to participants yet. Please check back on the main dashboard.</p>
      <a href="/">Back to Dashboard</a>
    </div>
  </body>
</html>`);
}

function proxyHttp(req, res, svc) {
  const targetPath = stripPrefix(req.url || '/', svc.prefix);
  const headers = {
    ...req.headers,
    host: `127.0.0.1:${svc.port}`,
    'x-forwarded-host': req.headers.host || '',
    'x-forwarded-prefix': svc.prefix,
  };

  const proxyReq = http.request(
    {
      hostname: '127.0.0.1',
      port: svc.port,
      path: targetPath,
      method: req.method,
      headers,
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res);
    },
  );

  proxyReq.on('error', (err) => {
    if (!res.headersSent) {
      sendJson(res, 502, {
        error: `Activity service "${svc.id}" is starting or unavailable.`,
        detail: err.message,
      });
    } else {
      res.end();
    }
  });

  req.pipe(proxyReq);
}

function proxyWebSocket(req, socket, head, svc) {
  const targetPath = stripPrefix(req.url || '/', svc.prefix);
  const upstream = net.connect(svc.port, '127.0.0.1', () => {
    const headerLines = [`${req.method} ${targetPath} HTTP/${req.httpVersion}`];
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      const name = req.rawHeaders[i];
      const val = req.rawHeaders[i + 1];
      if (name.toLowerCase() === 'host') {
        headerLines.push(`Host: 127.0.0.1:${svc.port}`);
      } else {
        headerLines.push(`${name}: ${val}`);
      }
    }
    headerLines.push('', '');
    upstream.write(headerLines.join('\r\n'));
    if (head && head.length > 0) {
      upstream.write(head);
    }
    upstream.pipe(socket);
    socket.pipe(upstream);
  });

  upstream.on('error', () => socket.destroy());
  socket.on('error', () => upstream.destroy());
}

async function checkServiceHealth(svc) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);
  try {
    const res = await fetch(`http://127.0.0.1:${svc.port}${svc.healthPath}`, {
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    let detail = '';
    if (svc.id === 'timeline' && data.dbMode) {
      detail = `DB: ${data.dbMode}`;
    } else if (svc.id === 'trivia' && data.status) {
      detail = `Status: ${data.status} · Players: ${data.playerCount ?? 0}`;
    }
    return { ok: res.ok, status: res.status, detail };
  } catch {
    return { ok: false, status: 503, detail: 'Starting or offline' };
  } finally {
    clearTimeout(timer);
  }
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function serveDashboard(req, res) {
  const parsed = new URL(req.url || '/', 'http://localhost');
  const pathname = parsed.pathname === '/' ? '/index.html' : parsed.pathname;
  const candidate = path.resolve(DASHBOARD_DIR, pathname.replace(/^\/+/, ''));

  if (!candidate.startsWith(DASHBOARD_DIR + path.sep) && candidate !== DASHBOARD_DIR) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  const filePath =
    fs.existsSync(candidate) && fs.statSync(candidate).isFile()
      ? candidate
      : path.join(DASHBOARD_DIR, 'index.html');

  const ext = path.extname(filePath).toLowerCase();
  const noCache = ext === '.html' || ext === '.css' || ext === '.js';
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': noCache ? 'no-cache, no-store, must-revalidate' : 'public, max-age=3600',
  });
  fs.createReadStream(filePath).pipe(res);
}

const gateway = http.createServer(async (req, res) => {
  const rawUrl = req.url || '/';
  const [pathname, query] = rawUrl.split('?');

  if (pathname === '/healthz') {
    sendJson(res, 200, { ok: true, service: 'srujan-main-panel', timestamp: new Date().toISOString() });
    return;
  }

  if (pathname === '/api/health') {
    const admin = isPanelAdmin(req);
    const activeServices = SERVICES.filter((svc) => admin || visibility[svc.id]);
    const entries = await Promise.all(
      activeServices.map(async (svc) => [svc.id, await checkServiceHealth(svc)]),
    );
    const services = Object.fromEntries(entries);
    const allOk = activeServices.length === 0 || Object.values(services).every((s) => s.ok);
    sendJson(res, 200, { ok: allOk, services, visibility, isAdmin: admin, timestamp: new Date().toISOString() });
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
    res.write(`event: visibility\ndata: ${JSON.stringify({ visibility })}\n\n`);
    sseClients.add(res);
    req.on('close', () => sseClients.delete(res));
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
      for (const svc of SERVICES) {
        if (typeof body[svc.id] === 'boolean') {
          next[svc.id] = body[svc.id];
        }
      }
      visibility = next;
      saveVisibility(visibility);
      broadcastVisibility();
      sendJson(res, 200, { ok: true, visibility });
    } catch (err) {
      sendJson(res, 400, { error: err.message || 'Invalid request' });
    }
    return;
  }

  const svc = matchService(rawUrl);
  if (svc) {
    if (isParticipantBlockedFromService(req, svc)) {
      sendHiddenAppResponse(req, res, svc);
      return;
    }
    if (pathname === svc.prefix) {
      const location = `${svc.prefix}/${query ? `?${query}` : ''}`;
      res.writeHead(302, { Location: location });
      res.end();
      return;
    }
    proxyHttp(req, res, svc);
    return;
  }

  serveDashboard(req, res);
});

gateway.on('upgrade', (req, socket, head) => {
  const svc = matchService(req.url || '/');
  if (!svc) {
    socket.destroy();
    return;
  }
  proxyWebSocket(req, socket, head, svc);
});

for (const svc of SERVICES) {
  startService(svc);
}

gateway.listen(GATEWAY_PORT, '0.0.0.0', () => {
  console.log(`[Srujan Main Panel] Unified gateway listening on http://localhost:${GATEWAY_PORT}`);
  console.log(`  Dashboard        : http://localhost:${GATEWAY_PORT}/`);
  console.log(`  Timeline Scramble: http://localhost:${GATEWAY_PORT}/timeline/`);
  console.log(`  DOOMSDAY Trivia  : http://localhost:${GATEWAY_PORT}/trivia/`);
});

function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[Srujan Main Panel] ${signal} received, shutting down activity servers...`);
  for (const res of sseClients) {
    try {
      res.end();
    } catch {
      // ignore
    }
  }
  for (const child of children.values()) {
    child.kill('SIGTERM');
  }
  gateway.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

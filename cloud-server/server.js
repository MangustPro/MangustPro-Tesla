import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8787);
const PLAYER_DIST = path.resolve(__dirname, '../web-player/dist');

/**
 * Self-hosted MangustPro Cloud Server (100% Free, Zero Subscriptions)
 * - QR / 6-digit code Tesla Browser pairing (/api/pair/* + /cloud mobile approval UI)
 * - WebRTC SDP/ICE signaling relay (/ws/signaling) between Tesla Browser and Phone / Redroid container
 * - Serves MangustPro Web Player directly on /
 */

const pairs = new Map();       // pairId -> { code, status, token, createdAt }
const codeToPair = new Map();  // 6-digit code -> pairId
const sessions = new Map();    // token -> { playerWs, hostWs }

function json(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (c) => { raw += c; if (raw.length > 64 * 1024) req.destroy(); });
    req.on('end', () => {
      try { resolve(JSON.parse(raw || '{}')); } catch { resolve({}); }
    });
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    return res.end();
  }

  // Create 6-digit pairing code for Tesla browser
  if (req.method === 'POST' && url.pathname === '/api/pair/create') {
    const pairId = crypto.randomUUID();
    const code = String(crypto.randomInt(100000, 999999));
    pairs.set(pairId, { code, status: 'pending', token: null, createdAt: Date.now() });
    codeToPair.set(code, pairId);
    return json(res, 200, { pairId, code });
  }

  // Poll pairing status from Tesla browser
  if (req.method === 'GET' && url.pathname.startsWith('/api/pair/status/')) {
    const pairId = url.pathname.split('/').pop();
    const rec = pairs.get(pairId);
    if (!rec) return json(res, 404, { error: 'not_found' });
    return json(res, 200, { status: rec.status, token: rec.token });
  }

  // Approve pairing code from iPhone / Android phone browser (/cloud)
  if (req.method === 'POST' && url.pathname === '/api/pair/approve') {
    const body = await readBody(req);
    const code = String(body.code || '').trim();
    const pairId = codeToPair.get(code);
    if (!pairId || !pairs.has(pairId)) return json(res, 404, { error: 'invalid_code' });
    const token = crypto.randomBytes(24).toString('hex');
    const rec = pairs.get(pairId);
    rec.status = 'approved';
    rec.token = token;
    sessions.set(token, { playerWs: null, hostWs: null });
    return json(res, 200, { ok: true, token });
  }

  // Mobile approval page (works on iPhone Safari & Android Chrome)
  if (url.pathname === '/cloud' || url.pathname === '/cloud/') {
    const prefill = url.searchParams.get('code') || '';
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(`<!doctype html><html lang="uk"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
      <title>MangustPro Cloud · Вхід в авто</title>
      <style>body{margin:0;background:#080a0f;color:#f4f6fb;font-family:-apple-system,sans-serif;display:grid;place-items:center;min-height:100vh;padding:20px}
      .card{max-width:380px;width:100%;background:#121722;border:1px solid rgba(255,255,255,.12);border-radius:20px;padding:24px;display:flex;flex-direction:column;gap:14px}
      input{height:52px;font-size:28px;text-align:center;letter-spacing:.25em;border-radius:12px;border:1px solid rgba(255,255,255,.15);background:#090c14;color:#fff}
      button{height:48px;border-radius:12px;border:none;background:linear-gradient(135deg,#ff5e2b,#e11d48);color:#fff;font-size:16px;font-weight:700;cursor:pointer}</style></head>
      <body><div class="card">
        <h2 style="margin:0">MangustPro Cloud</h2>
        <p style="margin:0;color:#94a3b8;font-size:14px">Введіть 6 цифр з екрана Tesla, щоб підтвердити вхід (100% безкоштовний власний сервер).</p>
        <input id="code" maxlength="6" inputmode="numeric" value="${prefill.replace(/[^0-9]/g, '')}" placeholder="000000"/>
        <button onclick="approve()">Підтвердити вхід у Tesla</button>
        <p id="st" style="margin:0;color:#86efac;font-size:13px"></p>
      </div><script>
        async function approve(){
          const code=document.getElementById('code').value.trim();
          const r=await fetch('/api/pair/approve',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code})});
          const d=await r.json();
          document.getElementById('st').textContent=d.ok?'Готово! Браузер Tesla підключається…':'Невірний або прострочений код.';
        }
      </script></body></html>`);
  }

  // Serve built Web Player static files
  const clean = url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\/+/, '').replace(/\.\./g, '');
  const full = path.join(PLAYER_DIST, clean);
  const fileToServe = fs.existsSync(full) && fs.statSync(full).isFile() ? full : path.join(PLAYER_DIST, 'index.html');
  if (!fs.existsSync(fileToServe)) {
    res.writeHead(404);
    return res.end('Build web-player first: cd web-player && npm run build');
  }
  const ext = path.extname(fileToServe);
  const mime = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
  }[ext] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': mime });
  fs.createReadStream(fileToServe).pipe(res);
});

const wss = new WebSocketServer({ server, path: '/ws/signaling' });
wss.on('connection', (ws, req) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const role = url.searchParams.get('role') || 'player';
  const token = url.searchParams.get('token') || 'default';

  if (!sessions.has(token)) sessions.set(token, { playerWs: null, hostWs: null });
  const sess = sessions.get(token);
  if (role === 'host') sess.hostWs = ws;
  else sess.playerWs = ws;

  ws.on('message', (data) => {
    const peer = role === 'host' ? sess.playerWs : sess.hostWs;
    if (peer && peer.readyState === 1) peer.send(data.toString());
  });

  ws.on('close', () => {
    if (role === 'host' && sess.hostWs === ws) sess.hostWs = null;
    if (role !== 'host' && sess.playerWs === ws) sess.playerWs = null;
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`MangustPro Cloud & Web Player listening on http://0.0.0.0:${PORT}`);
  console.log(`Mobile pairing UI: http://localhost:${PORT}/cloud`);
});

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROSTER = ["Martha", "Daniel", "Cooper", "Sarah", "Addison", "Moore", "Adelle", "Pete", "Hayes", "Dale"];
const KEY = 'mission:state';
const PAGE = fs.readFileSync(path.join(__dirname, 'public', 'index.html'));

let state = { missions: {}, scores: {} };

let redis = null;
if (process.env.REDIS_URL) {
  try {
    const Redis = require('ioredis');
    redis = new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: 2 });
    redis.on('error', (e) => console.error('redis error:', e.message));
  } catch (e) {
    console.error('redis unavailable:', e.message);
  }
}

function str(v, max) {
  return typeof v === 'string' ? v.slice(0, max) : '';
}

// Merge entry by entry: the newest timestamp wins for each person.
function merge(incoming) {
  if (!incoming || typeof incoming !== 'object') return false;
  const limit = Date.now() + 60000;
  let changed = false;
  for (const name of ROSTER) {
    const m = incoming.missions && incoming.missions[name];
    if (m && typeof m === 'object' && typeof m.p === 'string' && m.p.trim()) {
      const at = Math.min(Number(m.at) || 0, limit);
      const cur = state.missions[name];
      if (!cur || at > cur.at) {
        state.missions[name] = { p: str(m.p, 1500), b: str(m.b, 1500), at };
        changed = true;
      }
    }
    const s = incoming.scores && incoming.scores[name];
    if (s && typeof s === 'object') {
      const n = s.n === null ? null : Number(s.n);
      const ok = n === null || (Number.isInteger(n) && n >= 0 && n <= 99);
      const at = Math.min(Number(s.at) || 0, limit);
      const cur = state.scores[name];
      if (ok && (!cur || at > cur.at)) {
        state.scores[name] = { n, at };
        changed = true;
      }
    }
  }
  return changed;
}

function persist() {
  if (redis) redis.set(KEY, JSON.stringify(state)).catch((e) => console.error('redis set:', e.message));
}

async function load() {
  if (!redis) return;
  try {
    const raw = await redis.get(KEY);
    if (raw) merge(JSON.parse(raw));
    console.log('state loaded from key value store');
  } catch (e) {
    console.error('redis load:', e.message);
  }
}

function send(res, code, type, body) {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}

const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (req.method === 'GET' && (url === '/' || url === '/index.html')) {
    return send(res, 200, 'text/html; charset=utf-8', PAGE);
  }
  if (req.method === 'GET' && url === '/healthz') {
    return send(res, 200, 'text/plain', 'ok');
  }
  if (req.method === 'GET' && url === '/api/state') {
    return send(res, 200, 'application/json', JSON.stringify(state));
  }
  if (req.method === 'POST' && url === '/api/sync') {
    let body = '';
    let tooBig = false;
    req.on('data', (c) => {
      body += c;
      if (body.length > 200000) { tooBig = true; req.destroy(); }
    });
    req.on('end', () => {
      if (tooBig) return;
      try {
        if (merge(JSON.parse(body || '{}'))) persist();
      } catch (e) {
        return send(res, 400, 'application/json', '{"error":"bad json"}');
      }
      send(res, 200, 'application/json', JSON.stringify(state));
    });
    return;
  }
  send(res, 404, 'text/plain', 'Not found');
});

const port = process.env.PORT || 3000;
server.listen(port, () => console.log('mission game listening on ' + port));
load();

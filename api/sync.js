// Kitchen Book sync: a Vercel serverless function backed by Upstash Redis (free tier).
//
// Everything stored here is already encrypted on your devices with your private sync code,
// so this server (and Upstash) only ever sees unreadable blobs, timestamps and sizes.
//
//   POST /api/sync  {op:'ping'}                         → {ok, configured}
//   POST /api/sync  {op:'index', id}                    → {idx: {key: "updatedAt|size|deleted"}}
//   POST /api/sync  {op:'get',   id, keys:[…]}          → {records: {key: ciphertext}}
//   POST /api/sync  {op:'put',   id, records:[{key,u,d,c}]} → {applied:[…], rejected:[…]}
//
// Setup: Vercel → your project → Storage → Create Database → Upstash for Redis (Free) → Connect.
// That adds KV_REST_API_URL + KV_REST_API_TOKEN (or UPSTASH_REDIS_REST_URL/TOKEN) automatically.
'use strict';

const MAX_RECORD = 1000000;   // bytes of ciphertext per record (Upstash free tier: 1 MB per request)
const MAX_KEYS = 5000;        // records per sync book
const MAX_BATCH = 200;
const ID_RE = /^[a-f0-9]{64}$/;
const KEY_RE = /^(?:[rt]:[\w.-]{1,80}|pantry|grocery)$/;
const B64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

const httpErr = (status, message, extra) => Object.assign(new Error(message), { status }, extra);
function config() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/+$/, ''), token } : null;
}
async function redis(cfg, cmd) {
  const r = await fetch(cfg.url, {
    method: 'POST',
    headers: { authorization: `Bearer ${cfg.token}`, 'content-type': 'application/json' },
    body: JSON.stringify(cmd),
    signal: AbortSignal.timeout(9000)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw httpErr(502, 'Sync storage error: ' + (j.error || r.status));
  return j.result;
}
async function readBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body; // Vercel already parsed it
  let raw = typeof req.body === 'string' ? req.body : Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
  if (!raw) {
    const chunks = []; let n = 0;
    for await (const c of req) { n += c.length; if (n > 4.5e6) throw httpErr(413, 'Too much data in one request'); chunks.push(c); }
    raw = Buffer.concat(chunks).toString('utf8');
  }
  try { return JSON.parse(raw || '{}'); } catch { throw httpErr(400, 'Bad request'); }
}
const keysOf = (list) => {
  if (!Array.isArray(list) || !list.length || list.length > MAX_BATCH) throw httpErr(400, 'Bad key list');
  for (const k of list) if (typeof k !== 'string' || !KEY_RE.test(k)) throw httpErr(400, 'Bad key');
  return list;
};

async function handler(req, res) {
  const send = (code, obj) => {
    res.statusCode = code;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.setHeader('cache-control', 'no-store');
    res.end(JSON.stringify(obj));
  };
  try {
    if (req.method !== 'POST') return send(405, { error: 'Use POST' });
    const body = await readBody(req);
    const cfg = config();
    if (body.op === 'ping') return send(200, { ok: true, configured: !!cfg });
    if (!cfg) return send(503, { error: 'Sync storage isn’t connected yet — see “Turn on sync” in the README', setup: true });
    if (typeof body.id !== 'string' || !ID_RE.test(body.id)) return send(400, { error: 'Bad sync id' });
    const idxKey = `kb:${body.id}:idx`, dataKey = `kb:${body.id}:data`;

    if (body.op === 'index') {
      const flat = (await redis(cfg, ['HGETALL', idxKey])) || [];
      const idx = {};
      for (let i = 0; i < flat.length; i += 2) idx[flat[i]] = flat[i + 1];
      return send(200, { idx });
    }
    if (body.op === 'get') {
      const keys = keysOf(body.keys);
      const vals = (await redis(cfg, ['HMGET', dataKey, ...keys])) || [];
      const records = {};
      keys.forEach((k, i) => { if (vals[i] != null) records[k] = vals[i]; });
      return send(200, { records });
    }
    if (body.op === 'put') {
      const recs = body.records;
      if (!Array.isArray(recs) || !recs.length || recs.length > MAX_BATCH) return send(400, { error: 'Bad record list' });
      for (const r of recs) {
        if (!r || typeof r.key !== 'string' || !KEY_RE.test(r.key) || !Number.isFinite(r.u) || r.u <= 0) return send(400, { error: 'Bad record' });
        if (!r.d && (typeof r.c !== 'string' || !r.c || r.c.length > MAX_RECORD || !B64_RE.test(r.c))) return send(413, { error: `“${r.key}” is too large or malformed` });
      }
      const keys = recs.map(r => r.key);
      const [existing, count] = await Promise.all([redis(cfg, ['HMGET', idxKey, ...keys]), redis(cfg, ['HLEN', idxKey])]);
      const newKeys = keys.filter((k, i) => existing[i] == null).length;
      if (count + newKeys > MAX_KEYS) return send(507, { error: 'Your synced book is full (5000 items)' });
      const applied = [], rejected = [];
      await Promise.all(recs.map(async (r, i) => {
        const prevU = existing[i] ? +String(existing[i]).split('|')[0] : 0;
        if (r.u <= prevU) { rejected.push(r.key); return; } // the server already has a newer version
        if (r.d) await redis(cfg, ['HDEL', dataKey, r.key]);
        else await redis(cfg, ['HSET', dataKey, r.key, r.c]);
        await redis(cfg, ['HSET', idxKey, r.key, `${Math.round(r.u)}|${r.d ? 0 : r.c.length}|${r.d ? 1 : 0}`]);
        applied.push(r.key);
      }));
      return send(200, { applied, rejected });
    }
    return send(400, { error: 'Unknown operation' });
  } catch (e) {
    const timeout = e && (e.name === 'TimeoutError' || e.name === 'AbortError');
    return send(e.status || (timeout ? 504 : 500), { error: e.status ? e.message : timeout ? 'Sync storage took too long to answer' : 'Sync failed' });
  }
}
module.exports = handler;

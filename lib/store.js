// Stockage : Upstash Redis en production (Vercel), mémoire en local si Redis n'est pas configuré.
import { Redis } from '@upstash/redis';

const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;

function memory() {
  const s = new Map(), h = new Map(), z = new Map(), exp = new Map();
  const alive = k => { const e = exp.get(k); if (e && e < Date.now()) { s.delete(k); exp.delete(k); return false; } return true; };
  const r = {
    async get(k) { return alive(k) && s.has(k) ? s.get(k) : null; },
    async set(k, v, o = {}) { if (o.nx && alive(k) && s.has(k)) return null; s.set(k, String(v)); if (o.ex) exp.set(k, Date.now() + o.ex * 1000); return 'OK'; },
    async del(k) { s.delete(k); h.delete(k); z.delete(k); return 1; },
    async hgetall(k) { const o = h.get(k); return o ? { ...o } : null; },
    async hget(k, f) { return h.get(k)?.[f] ?? null; },
    async hset(k, obj) { h.set(k, Object.assign(h.get(k) || {}, obj)); return 1; },
    async zadd(k, { score, member }) { if (!z.has(k)) z.set(k, new Map()); z.get(k).set(member, score); return 1; },
    async zrange(k, a, b, o) { const arr = [...(z.get(k) || new Map())].sort((x, y) => o?.rev ? y[1] - x[1] : x[1] - y[1]).map(x => x[0]); return arr.slice(a, b + 1); },
    async incr(k) { const n = Number((await r.get(k)) || 0) + 1; s.set(k, String(n)); return n; },
    async expire(k, sec) { exp.set(k, Date.now() + sec * 1000); return 1; },
  };
  return r;
}

if (!(url && token) && process.env.VERCEL) console.error('[nous-deux] Redis non configuré : les données ne seront pas conservées.');
const r = url && token ? new Redis({ url, token, automaticDeserialization: false }) : memory();
const parse = v => (v == null ? null : typeof v === 'string' ? JSON.parse(v) : v);

export const kv = {
  get: k => r.get(k),
  set: (k, v, o) => (o ? r.set(k, v, o) : r.set(k, v)),
  del: k => r.del(k),
  async getJSON(k) { return parse(await r.get(k)); },
  setJSON(k, v, o) { return o ? r.set(k, JSON.stringify(v), o) : r.set(k, JSON.stringify(v)); },
  async hgetallJSON(k) { const o = (await r.hgetall(k)) || {}; const out = {}; for (const f in o) out[f] = parse(o[f]); return out; },
  async hgetJSON(k, f) { return parse(await r.hget(k, f)); },
  hsetJSON(k, f, v) { return r.hset(k, { [f]: JSON.stringify(v) }); },
  zadd: (k, score, member) => r.zadd(k, { score, member }),
  zrev: (k, n) => r.zrange(k, 0, n - 1, { rev: true }),
  // compteur avec expiration : limite d'essais
  async hit(k, sec) { const n = await r.incr(k); if (n === 1) await r.expire(k, sec); return n; },
};

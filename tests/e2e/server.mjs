// Serveur local qui imite Vercel : fichiers de dist/ d'abord, puis réécritures et en-têtes de vercel.json, API réelle.
// Base Postgres en mémoire (PGlite) : aucune donnée réelle, aucun secret nécessaire.
import http from 'node:http'; import crypto from 'node:crypto'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
process.chdir(root);
delete process.env.DATABASE_URL;
process.env.JWT_SECRET ||= 'e2e_secret_e2e_secret_e2e_secret_123';
process.env.ADMIN_EMAIL ||= 'admin@test.local';
process.env.ADMIN_PASSWORD ||= 'MotDePasseAdmin2026';
const v = JSON.parse(fs.readFileSync('vercel.json', 'utf8'));
// E2E_FAKE_PAY=1 : faux DealPAM local (paiement confirmé dès la première vérification) pour les captures, jamais en production
if (process.env.E2E_FAKE_PAY) { process.env.DEALPAM_GATEWAY_URL = 'https://dealpam.fake'; process.env.DEALPAM_PARTNER_ID = 'nousdeux'; process.env.DEALPAM_PARTNER_SECRET = 'f'.repeat(48); }
const { default: api } = await import(path.join(root, 'api/index.js'));
if (process.env.E2E_FAKE_PAY) {
  const gw = await import(path.join(root, 'lib/gateway.js')), pays = {};
  gw.__setTransport(async (url, o) => {
    const b = JSON.parse(o.body), r = d => ({ ok: true, status: 200, json: async () => d });
    if (url.endsWith('/payments')) { const id = crypto.randomUUID(); return r(pays[b.partnerTxnId] ||= { gatewayPaymentId: id, partnerTxnId: b.partnerTxnId, orderId: 'NDX-' + id, amount: b.amount, currency: 'HTG', status: 'PENDING', redirectUrl: `http://localhost:${process.env.PORT || 4600}/api/moncash/return`, expiresAt: new Date(Date.now() + 9e5).toISOString() }); }
    const p = pays[b.partnerTxnId]; if (!p) return { ok: false, status: 404, json: async () => ({}) };
    if (url.endsWith('/status')) Object.assign(p, { status: 'SUCCESS', moncashTransactionId: 'MC-' + p.gatewayPaymentId.slice(0, 8), paidAmount: p.amount });
    return r(p);
  });
}
const types = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain', '.svg': 'image/svg+xml' };
const toRe = s => new RegExp('^' + s.replace(/\(\.\*\)/g, '(.*)') + '$');
http.createServer(async (req, res) => {
  const p = new URL(req.url, 'http://x').pathname;
  for (const h of v.headers) if (toRe(h.source).test(p)) for (const k of h.headers) res.setHeader(k.key, k.value);
  if (p.startsWith('/api/')) return api(req, res);
  let f = path.join('dist', p);
  if (!(fs.existsSync(f) && fs.statSync(f).isFile())) {
    const rw = v.rewrites.find(r => toRe(r.source).test(p));
    if (!rw) { res.writeHead(404); return res.end('404'); }
    f = path.join('dist', rw.destination);
  }
  res.setHeader('content-type', types[path.extname(f)] || 'application/octet-stream'); res.end(fs.readFileSync(f));
}).listen(Number(process.env.PORT || 4600), () => console.log('prêt'));

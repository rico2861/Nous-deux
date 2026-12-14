/* Fournisseur de paiement de Nous Deux.
   • Mode « dealpam » (recommandé) : DealPAM détient le compte marchand MonCash. Nous Deux lui demande un paiement par
     une requête signée (HMAC-SHA256, horodatage, nonce à usage unique), DealPAM vérifie le paiement auprès de MonCash et
     prévient Nous Deux par un webhook signé. Nous Deux ne crédite qu'un résultat signé et contrôlé (montant, devise,
     référence, propriétaire) ; il peut en plus vérifier lui-même chez MonCash (MONCASH_INDEPENDENT_CHECK=true).
   • Mode « moncash » (secours) : appel direct à MonCash avec les identifiants du serveur.
   Le navigateur n'est jamais une source de vérité. Aucun secret ne quitte le serveur.
   Variables : DEALPAM_GATEWAY_URL, DEALPAM_PARTNER_ID, DEALPAM_PARTNER_SECRET (≥ 32 caractères). */
import crypto from 'node:crypto';
import * as mc from './moncash.js';

const TIMEOUT_MS = 10000, MAX_SKEW_MS = 5 * 60_000;
let transport = null;

export const dealpamReady = () => !!(process.env.DEALPAM_GATEWAY_URL && process.env.DEALPAM_PARTNER_ID && String(process.env.DEALPAM_PARTNER_SECRET || '').length >= 32);
export const gatewayMode = () => (dealpamReady() ? 'dealpam' : mc.moncashReady() ? 'moncash' : 'none');
export const gatewayReady = () => gatewayMode() !== 'none';
export const independentCheck = () => gatewayMode() === 'dealpam' && mc.moncashReady() && String(process.env.MONCASH_INDEPENDENT_CHECK || '').toLowerCase() === 'true';

export class GatewayError extends Error { constructor(msg, status = 502, code = 'GATEWAY') { super(msg); this.status = status; this.code = code; } }

/* ---------- signature (identique au module partner-gateway de DealPAM) ---------- */
export function canonicalJson(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v ?? null);
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`;
  return `{${Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => `${JSON.stringify(k)}:${canonicalJson(v[k])}`).join(',')}}`;
}
export const sign = (secret, dir, partner, ts, nonce, body) => crypto.createHmac('sha256', secret).update(`${dir}.${partner}.${ts}.${nonce}.${canonicalJson(body)}`).digest('hex');
export function verify(headers, body, at = Date.now()) {
  const h = k => headers[k] ?? headers[k.toLowerCase()];
  const partner = h('x-pgw-partner'), ts = h('x-pgw-timestamp'), nonce = h('x-pgw-nonce'), sig = h('x-pgw-signature');
  if (!dealpamReady()) return { ok: false, reason: 'gateway_not_configured' };
  if (partner !== process.env.DEALPAM_PARTNER_ID) return { ok: false, reason: 'partner_mismatch' };
  if (!/^\d{12,14}$/.test(ts || '') || Math.abs(at - Number(ts)) > MAX_SKEW_MS) return { ok: false, reason: 'stale_timestamp' };
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(nonce || '')) return { ok: false, reason: 'bad_nonce' };
  if (!/^[0-9a-f]{64}$/i.test(sig || '')) return { ok: false, reason: 'bad_signature' };
  const a = Buffer.from(sign(process.env.DEALPAM_PARTNER_SECRET, 'evt', partner, ts, nonce, body), 'hex'), b = Buffer.from(sig, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? { ok: true, nonce } : { ok: false, reason: 'bad_signature' };
}

async function dealpam(path, body) {
  const partner = process.env.DEALPAM_PARTNER_ID, ts = String(Date.now()), nonce = crypto.randomBytes(18).toString('base64url');
  const headers = { 'content-type': 'application/json', 'x-pgw-partner': partner, 'x-pgw-timestamp': ts, 'x-pgw-nonce': nonce, 'x-pgw-signature': sign(process.env.DEALPAM_PARTNER_SECRET, 'req', partner, ts, nonce, body) };
  const c = new AbortController(), t = setTimeout(() => c.abort(), TIMEOUT_MS);
  let r;
  try { r = await (transport || fetch)(`${process.env.DEALPAM_GATEWAY_URL.replace(/\/$/, '')}/v1/partner-gateway${path}`, { method: 'POST', headers, body: JSON.stringify(body), signal: c.signal }); }
  catch (e) { throw new GatewayError(e?.name === 'AbortError' ? 'DealPAM ne répond pas (délai dépassé).' : 'DealPAM injoignable.', 503, 'GATEWAY_DOWN'); }
  finally { clearTimeout(t); }
  const d = await r.json().catch(() => ({}));
  if (r.status === 404) return null;
  if (!r.ok) throw new GatewayError(`DealPAM ${r.status} : ${String(d?.message?.message || d?.message || '').slice(0, 140)}`, r.status >= 500 ? 503 : 502, r.status === 409 ? 'GATEWAY_CONFLICT' : 'GATEWAY_ERROR');
  return d;
}

/* ---------- opérations normalisées ----------
   initiate → { gatewayId, orderId, redirectUrl, expiresAt, state }
   check    → { state: success|pending|failed|expired|cancelled|review, providerTxn, paid (centimes), currency, payer, reason, gatewayId } */
const STATE = { SUCCESS: 'success', PENDING: 'pending', CREATED: 'pending', PROCESSING: 'pending', FAILED: 'failed', EXPIRED: 'expired', CANCELLED: 'cancelled', UNDER_REVIEW: 'review' };
export function fromDealpam(p) {
  if (!p || typeof p !== 'object') return null;
  return {
    state: STATE[p.status] || 'review', gatewayId: p.gatewayPaymentId || null, orderId: p.orderId || null, partnerTxnId: p.partnerTxnId || null,
    providerTxn: p.moncashTransactionId || null, paid: p.paidAmount == null ? null : Math.round(Number(p.paidAmount) * 100),
    amount: p.amount == null ? null : Math.round(Number(p.amount) * 100), currency: p.currency || null, payer: p.payer || null,
    reason: p.failReason || null, redirectUrl: p.redirectUrl || null, expiresAt: p.expiresAt ? new Date(p.expiresAt).getTime() : null,
  };
}
export function fromMoncash(m, pay) {
  if (!m) return { state: Date.now() > (pay.expires_at || 0) ? 'expired' : 'pending', reason: 'no_moncash_payment' };
  if (String(m.message).toLowerCase() !== 'successful' || !m.transaction_id) return { state: 'pending', reason: String(m.message || '').slice(0, 80) };
  return { state: 'success', providerTxn: String(m.transaction_id), paid: Math.round(Number(m.cost) * 100), currency: 'HTG', payer: m.payer ? String(m.payer).replace(/^(\d{3})\d+(\d{2})$/, '$1****$2') : null, reference: m.reference };
}

export async function initiate(pay) {
  const mode = gatewayMode();
  if (mode === 'dealpam') {
    const d = await dealpam('/payments', { partnerTxnId: pay.id, idempotencyKey: pay.idempotency_key, userRef: pay.user_id, amount: pay.amount / 100, currency: 'HTG' });
    const n = fromDealpam(d);
    if (!n?.gatewayId || !n.orderId) throw new GatewayError('Réponse DealPAM inattendue.');
    if (n.amount !== pay.amount || n.currency !== 'HTG' || n.partnerTxnId !== pay.id) throw new GatewayError('Réponse DealPAM incohérente (montant ou référence).', 502, 'GATEWAY_MISMATCH');
    return { gateway: 'dealpam', ...n };
  }
  if (mode === 'moncash') {
    const r = await mc.createPayment(pay.amount / 100, pay.id);
    return { gateway: 'moncash', gatewayId: null, orderId: pay.id, redirectUrl: r.redirectUrl, state: 'pending', expiresAt: null };
  }
  throw new GatewayError('Aucun moyen de paiement n\'est configuré sur le serveur.', 503, 'GATEWAY_NONE');
}

export async function check(pay) {
  if (pay.gateway === 'dealpam') {
    if (!dealpamReady()) throw new GatewayError('DealPAM n\'est plus configuré.', 503, 'GATEWAY_NONE');
    const d = await dealpam('/payments/status', { partnerTxnId: pay.id });
    if (!d) return { state: 'unknown', reason: 'unknown_at_dealpam' };
    return fromDealpam(d);
  }
  return fromMoncash(await mc.byOrder(pay.order_id || pay.id), pay);
}
// vérification indépendante chez MonCash (même compte marchand), en plus du résultat signé par DealPAM
export async function independent(pay) {
  if (!independentCheck() || !pay.order_id) return null;
  return fromMoncash(await mc.byOrder(pay.order_id), pay);
}
export async function cancel(pay) {
  if (pay.gateway === 'dealpam' && dealpamReady()) return fromDealpam(await dealpam('/payments/cancel', { partnerTxnId: pay.id }));
  return null;
}
export async function status() {
  const mode = gatewayMode();
  if (mode === 'dealpam') {
    try { await dealpam('/payments/status', { partnerTxnId: 'ping00000000' }); return { ok: true, mode, message: 'DealPAM répond et accepte la signature.' }; }
    catch (e) { return { ok: false, mode, message: e.message }; }
  }
  if (mode === 'moncash') { const p = await mc.ping(); return { ...p, mode }; }
  return { ok: false, mode, message: 'Configure DEALPAM_GATEWAY_URL, DEALPAM_PARTNER_ID et DEALPAM_PARTNER_SECRET.' };
}
export function __setTransport(f) { transport = f; }

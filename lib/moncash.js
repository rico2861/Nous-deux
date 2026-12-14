/* Adaptateur MonCash (Digicel), porté du module MoncashService du backend DealPAM (src/modules/moncash/moncash.service.ts),
   en JavaScript sans dépendance. Mêmes points d'accès, même cache de jeton (49 s, il expire à 59 s chez MonCash),
   même délai réseau (8 s). Les identifiants viennent UNIQUEMENT des variables d'environnement du serveur :
   MONCASH_MODE (sandbox | live), MONCASH_CLIENT_ID, MONCASH_CLIENT_SECRET, MONCASH_PAYOUT_ENABLED.
   Aucun secret n'est jamais renvoyé au navigateur ni écrit dans les journaux (les messages d'erreur sont nettoyés). */

const TIMEOUT_MS = 12000;   // la création d'un paiement MonCash prend parfois plus de 8 s (fonction Vercel : 30 s max)
let token = null, tokenExp = 0, transport = null;

export const moncashMode = () => (process.env.MONCASH_MODE === 'live' ? 'live' : 'sandbox');
export const moncashReady = () => !!(process.env.MONCASH_CLIENT_ID && process.env.MONCASH_CLIENT_SECRET);
export const payoutEnabled = () => String(process.env.MONCASH_PAYOUT_ENABLED || 'false').toLowerCase() === 'true';
const hosts = () => (moncashMode() === 'live'
  ? { api: 'https://moncashbutton.digicelgroup.com/Api', gw: 'https://moncashbutton.digicelgroup.com/Moncash-middleware' }
  : { api: 'https://sandbox.moncashbutton.digicelgroup.com/Api', gw: 'https://sandbox.moncashbutton.digicelgroup.com/Moncash-middleware' });

export class MonCashError extends Error { constructor(msg, status = 502) { super(msg); this.status = status; } }
// on ne renvoie jamais le corps brut d'une erreur (il pourrait contenir des données sensibles)
const clean = t => String(t || '').replace(/[A-Za-z0-9_-]{24,}/g, '…').slice(0, 160);

async function fetchT(url, opts) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), TIMEOUT_MS);
  try { return await (transport || fetch)(url, { ...opts, signal: c.signal }); }
  catch (e) { throw new MonCashError(e?.name === 'AbortError' ? 'MonCash ne répond pas (délai dépassé).' : 'MonCash injoignable.'); }
  finally { clearTimeout(t); }
}

export async function getToken() {
  if (!moncashReady()) throw new MonCashError('MonCash n\'est pas configuré sur le serveur.', 503);
  if (token && Date.now() < tokenExp) return token;
  const basic = Buffer.from(`${process.env.MONCASH_CLIENT_ID}:${process.env.MONCASH_CLIENT_SECRET}`).toString('base64');
  const r = await fetchT(`${hosts().api}/oauth/token`, { method: 'POST', headers: { Authorization: `Basic ${basic}`, Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'scope=read,write&grant_type=client_credentials' });
  if (!r.ok) throw new MonCashError(`Authentification MonCash refusée (${r.status}).`);
  const d = await r.json();
  token = d.access_token; tokenExp = Date.now() + 49_000;
  return token;
}
async function call(path, body, retry = true) {
  let r;
  try { r = await fetchT(`${hosts().api}${path}`, { method: 'POST', headers: { Authorization: `Bearer ${await getToken()}`, Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); }
  catch (e) { if (retry && path.startsWith('/v1/Retrieve')) return call(path, body, false); throw e; }   // une reprise pour les lectures seulement (jamais pour créer ou envoyer de l'argent)
  if (r.status === 401 && retry) { token = null; tokenExp = 0; return call(path, body, false); }    // jeton refusé : on en redemande un
  if (r.status === 404) return null;
  if (!r.ok) throw new MonCashError(`MonCash ${path} : ${r.status} ${clean(await r.text().catch(() => ''))}`);
  return r.json();
}

// 1. créer le paiement : MonCash renvoie un jeton ; on redirige le joueur vers la page de paiement
export async function createPayment(amount, orderId) {
  const d = await call('/v1/CreatePayment', { amount, orderId });
  const tk = d?.payment_token?.token;
  if (!tk) throw new MonCashError('Réponse MonCash inattendue (pas de jeton de paiement).');
  return { redirectUrl: `${hosts().gw}/Payment/Redirect?token=${encodeURIComponent(tk)}`, paymentToken: tk };
}
// 2. vérifier côté serveur : par identifiant de transaction (retour du navigateur) ou par notre référence (orderId)
//    → { reference, transaction_id, cost, message ('successful' si payé), payer } ou null si introuvable
export async function byTransaction(transactionId) { const d = await call('/v1/RetrieveTransactionPayment', { transactionId: String(transactionId) }); return d?.payment || null; }
export async function byOrder(orderId) { const d = await call('/v1/RetrieveOrderPayment', { orderId: String(orderId) }); return d?.payment || null; }
// 3. retrait (Transfert) : refusé tant que MONCASH_PAYOUT_ENABLED n'est pas « true » (non vérifié pour Nous Deux)
export async function payout(receiver, amount, desc, reference) {
  if (!payoutEnabled()) throw new MonCashError('Les retraits MonCash ne sont pas activés.', 503);
  const d = await call('/v1/Transfert', { amount, receiver, desc, reference });
  if (!d?.transfer) throw new MonCashError('Réponse MonCash inattendue (transfert).');
  return d.transfer;
}
// état de connexion (page d'administration) : on tente seulement d'obtenir un jeton
export async function ping() {
  if (!moncashReady()) return { ok: false, mode: moncashMode(), message: 'Identifiants absents (MONCASH_CLIENT_ID / MONCASH_CLIENT_SECRET).' };
  try { await getToken(); return { ok: true, mode: moncashMode(), message: 'Connexion MonCash établie.' }; }
  catch (e) { return { ok: false, mode: moncashMode(), message: e.message }; }
}
// pour les tests : remplacer les appels réseau par un faux MonCash
export function __setTransport(f) { transport = f; token = null; tokenExp = 0; }

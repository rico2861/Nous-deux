import * as webpush from 'web-push';
import { q, all } from './db.js';

/* Notifications push (Web Push + clés VAPID) : elles arrivent même quand l'application est fermée.
   Variables : VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:… ou https://…). */
const clean = v => String(v || '').trim().replace(/^["']|["']$/g, '');
let ready = null;
export function pushReady() {
  if (ready !== null) return ready;
  const pub = clean(process.env.VAPID_PUBLIC_KEY), priv = clean(process.env.VAPID_PRIVATE_KEY);
  if (!pub || !priv) return (ready = false);
  try { webpush.setVapidDetails(clean(process.env.VAPID_SUBJECT) || 'mailto:admin@nous-deux.app', pub, priv); ready = true; }
  catch (e) { import('./logs.js').then(m => m.logError({ level: 'warning', message: 'Clés VAPID invalides : ' + e.message, path: '/interne/push' })).catch(() => {}); ready = false; }
  return ready;
}
export const publicKey = () => clean(process.env.VAPID_PUBLIC_KEY);

export async function saveSub(userId, sub, ua) {
  const ep = String(sub?.endpoint || ''), p256dh = String(sub?.keys?.p256dh || ''), auth = String(sub?.keys?.auth || '');
  // uniquement des services push connus en https (évite qu'on fasse appeler n'importe quelle adresse au serveur)
  let host = '';
  try { const u = new URL(ep); if (u.protocol !== 'https:') throw 0; host = u.hostname; } catch { return false; }
  const ok = /(^|\.)(googleapis\.com|mozilla\.com|mozaws\.net|windows\.com|notify\.windows\.com|push\.apple\.com)$/.test(host);
  if (!ok || ep.length > 1000 || p256dh.length > 200 || auth.length > 100 || !p256dh || !auth) return false;
  await q(`insert into nous_deux.push_subs (endpoint, user_id, p256dh, auth, ua, created_at) values ($1, $2, $3, $4, $5, $6)
           on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, ua = excluded.ua`,
    [ep, userId, p256dh, auth, String(ua || '').slice(0, 200), Date.now()]);
  // au plus 10 appareils par compte : on garde les plus récents
  await q(`delete from nous_deux.push_subs where user_id = $1 and endpoint not in (select endpoint from nous_deux.push_subs where user_id = $1 order by created_at desc limit 10)`, [userId]);
  return true;
}
export const removeSub = (userId, endpoint) => q('delete from nous_deux.push_subs where user_id = $1 and endpoint = $2', [userId, String(endpoint || '')]);

export async function sendPush(userId, payload) {
  if (!pushReady()) return 0;
  const subs = await all('select endpoint, p256dh, auth from nous_deux.push_subs where user_id = $1', [userId]);
  const body = JSON.stringify(payload);
  const res = await Promise.allSettled(subs.map(s => webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, { TTL: 3600, urgency: 'high', timeout: 4000 })
    .catch(async e => { if (e.statusCode === 404 || e.statusCode === 410) await q('delete from nous_deux.push_subs where endpoint = $1', [s.endpoint]); throw e; })));
  return res.filter(r => r.status === 'fulfilled').length;
}

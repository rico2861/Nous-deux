/* Relance par e-mail des joueurs qui ont une partie en cours (bouton de l'administration).
   Chaque e-mail est personnalisé à partir des vraies données du joueur : ses parties en cours, ses partenaires,
   à qui c'est le tour, le score, son niveau, le défi de la semaine. Jamais plus d'une relance par 24 h,
   jamais aux joueurs qui ont refusé les rappels ; chaque e-mail contient un lien de désabonnement en un clic. */
import crypto from 'node:crypto';
import { one, all, q } from './db.js';
import { sendMail, mailReady, templates } from './mail.js';
import { MODE } from '../shared/content.js';
import { levelOf, xpOf } from '../shared/profile.js';
import { track } from './intel.js';
import { weekly } from './duo.js';
import { logError } from './logs.js';

const DAY = 86400000;
const now = () => Date.now();
const secret = () => process.env.JWT_SECRET || 'local-dev-secret-local-dev-secret';
export const stopToken = uid => crypto.createHmac('sha256', secret()).update('mail-stop:' + uid).digest('base64url').slice(0, 32);
const ago = t => { const d = Math.floor((now() - t) / DAY); return d <= 0 ? 'aujourd\'hui' : d === 1 ? 'hier' : `il y a ${d} jours`; };

// état d'une partie, du point de vue d'un joueur
function gameState(g, uid, pl) {
  const st = g.state || {}, others = pl.filter(p => p.id !== uid).map(p => p.name);
  const m = MODE[g.mode], with_ = others.length ? others.join(' et ') : null;
  const base = { id: g.id, mode: g.mode, title: m?.t || g.mode, with: with_, last: Number(g.updated_at || g.created_at) };
  if (g.status === 'lobby') return { ...base, mine: false, line: with_ ? `La partie attend de commencer avec ${with_}.` : 'Ta partie attend encore un partenaire : invite quelqu\'un !' };
  if (st.engine === 'live') {
    const r = st.round ?? 0, step = st.step ?? 0;
    const answered = Object.keys(st.ans || {}).some(k => k === `${r}:${uid}` || k === `${r}~${step}:${uid}`);
    const per = st.score?.per || {};
    const score = others.length === 1 && (per[uid] != null) ? ` Score : ${per[uid] || 0} pour toi, ${per[pl.find(p => p.id !== uid)?.id] || 0} pour ${others[0]}.` : '';
    const mine = st.phase === 'open' && !answered;
    return { ...base, mine, line: `${mine ? `La manche ${r + 1} t'attend` : `Manche ${r + 1} sur ${st.n || '?'}${with_ ? `, ${with_} attend la suite` : ''}`}.${score}` };
  }
  if (m?.k === 'board' && Array.isArray(st.scores)) {
    const seat = pl.findIndex(p => p.id === uid), mine = !st.over && st.turn === seat;
    return { ...base, mine, line: `${mine ? 'C\'est à toi de jouer' : `C'est au tour de ${with_ || 'ton partenaire'}`} · score ${st.scores[seat] ?? 0} – ${st.scores[1 - seat] ?? 0}.` };
  }
  const me = pl.find(p => p.id === uid), done = Object.keys(me?.ans || {}).length, n = Array.isArray(g.qs) ? g.qs.length : 0;
  return { ...base, mine: n > 0 && done < n, line: n ? `Tu as répondu à ${done} question${done > 1 ? 's' : ''} sur ${n}.` : 'La partie est en cours.' };
}

// destinataires et contenu personnalisé (sans rien envoyer)
export async function nudgeList(baseUrl) {
  const t = now();
  const rows = await all(`select u.id, u.prenom, u.email, u.created_at, g.id as gid, g.mode, g.status, g.state, g.qs, g.created_at as g_created, g.updated_at
    from nous_deux.users u join nous_deux.players p on p.user_id = u.id join nous_deux.games g on g.id = p.game_id
    where u.role <> 'admin' and u.banned_at is null and coalesce(u.mail_reminders, true) and u.email is not null
      and g.status in ('play', 'lobby') and g.mode <> 'open' and g.updated_at > $1
    order by g.updated_at desc`, [t - 30 * DAY]);
  const recent = new Set((await all(`select distinct user_id from nous_deux.events where kind = 'nudge_mail' and at > $1`, [t - DAY])).map(r => r.user_id));
  const byUser = new Map();
  for (const r of rows) { if (!byUser.has(r.id)) byUser.set(r.id, { u: r, games: [] }); byUser.get(r.id).games.push(r); }
  const out = [];
  for (const [uid, { u, games }] of byUser) {
    const list = [];
    for (const g of games.slice(0, 5)) {
      const pl = (await all('select user_id as id, name, ans from nous_deux.players where game_id = $1 order by joined_at', [g.gid])).map(x => ({ id: x.id, name: x.name, ans: x.ans || {} }));
      list.push(gameState({ id: g.gid, mode: g.mode, status: g.status, state: g.state, qs: g.qs, created_at: g.g_created, updated_at: g.updated_at }, uid, pl));
    }
    list.sort((a, b) => (b.mine - a.mine) || b.last - a.last);
    const xp = await one(`select count(*) filter (where g.started_at is not null)::int as started, count(*) filter (where g.status = 'done')::int as completed, count(*) filter (where g.next_id is not null)::int as rematches
      from nous_deux.players p join nous_deux.games g on g.id = p.game_id where p.user_id = $1`, [uid]);
    const lvl = levelOf(xpOf({ started: xp.started, completed: xp.completed, rematches: xp.rematches }));
    let wk = null; try { wk = await weekly(uid); } catch { /* défi indisponible : on s'en passe */ }
    const first = list[0];
    const subject = first.mine && first.with ? `${u.prenom}, ${first.with} t'attend à ${first.title}`
      : first.mine ? `${u.prenom}, ta partie de ${first.title} t'attend`
        : list.length > 1 ? `${u.prenom}, tu as ${list.length} parties en cours sur Nous deux`
          : `${u.prenom}, ta partie de ${first.title} continue`;
    const intro = first.with ? `${first.with} ${first.mine ? 'attend ta réponse' : 'joue avec toi'} sur ${first.title}, et la partie n'est pas finie.` : `Ta partie de ${first.title} n'est pas finie.`;
    out.push({
      id: uid, prenom: u.prenom, email: u.email, skipped: recent.has(uid) ? 'déjà relancé(e) ces dernières 24 h' : null,
      subject, intro, games: list.map(x => ({ ...x, url: `${baseUrl}/partie/${x.id}`, ago: ago(x.last) })),
      level: { level: lvl.level, name: lvl.name },
      weekly: wk && !wk.done ? { t: wk.t, got: wk.got, n: wk.n } : null,
      stop: `${baseUrl}/api/mail/stop?u=${encodeURIComponent(uid)}&t=${stopToken(uid)}`,
    });
  }
  return out.sort((a, b) => (!!a.skipped - !!b.skipped) || (b.games[0]?.mine - a.games[0]?.mine));
}

// envoi : uniquement aux destinataires non relancés depuis 24 h ; au plus `max` par clic
export async function nudgeSend(baseUrl, admin, { ids = null, max = 100 } = {}) {
  if (!mailReady()) throw Object.assign(new Error('L\'envoi d\'e-mails n\'est pas configuré sur le serveur (Resend ou SMTP).'), { status: 503 });
  const list = (await nudgeList(baseUrl)).filter(x => !x.skipped && (!ids || ids.includes(x.id)));
  let sent = 0, failed = 0;
  for (const x of list.slice(0, max)) {
    let ok = false;
    try { ok = await sendMail(x.email, templates.nudge(x)); } catch (e) { logError({ level: 'warning', err: e, path: '/interne/relance' }); }
    if (ok) { sent++; await track('nudge_mail', { userId: x.id, data: { by: admin, games: x.games.length } }); } else failed++;
  }
  return { sent, failed, remaining: Math.max(0, list.length - max) };
}

// lien de désabonnement (sans connexion) : signé, donc impossible à forger pour un autre compte
export async function mailStop(uid, token) {
  if (!uid || !token || token !== stopToken(uid)) return false;
  await q('update nous_deux.users set mail_reminders = false where id = $1', [uid]);
  await track('mail_stop', { userId: uid });
  return true;
}

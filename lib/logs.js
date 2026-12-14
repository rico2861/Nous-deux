/* Journal des erreurs de Nous Deux : tout est enregistré côté serveur et lu dans l'administration
   (Système → Journal des erreurs), jamais affiché dans la console du navigateur ni dans le terminal.
   Sécurité :
   • aucune donnée de requête n'est conservée (ni corps, ni en-têtes, ni cookies, ni jetons) ;
   • messages nettoyés : e-mails, jetons, clés, numéros longs, identifiants de paiement masqués ;
   • pile d'appels réduite aux fichiers du projet (fichier:ligne), côté serveur uniquement ;
   • lecture réservée aux rôles autorisés ; conservation limitée (LOG_RETENTION_DAYS, 90 jours par défaut).
   Les erreurs identiques sont regroupées (empreinte) avec leur nombre, leurs dates et les joueurs touchés,
   plus une cause probable et une correction proposée. */
import crypto from 'node:crypto';
import { q, one, all } from './db.js';
import { can } from './roles.js';

const now = () => Date.now();
const DAY = 86400000;
export const ref = () => 'ERR-' + crypto.randomBytes(4).toString('hex').toUpperCase();

export function clean(t) {
  return String(t ?? '')
    .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '<jeton>')
    .replace(/(bearer|token|secret|password|pass|pwd|apikey|api_key|authorization|cookie)[=:"\s]+[^\s,;"']+/gi, '$1=<masqué>')
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '<e-mail>')
    .replace(/postgres(ql)?:\/\/[^\s]+/gi, '<base>')
    .replace(/https?:\/\/[^\s?]+\?[^\s]+/g, m => m.split('?')[0] + '?<…>')
    .replace(/\b[A-Fa-f0-9]{24,}\b/g, '<clé>')
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '<clé>')
    .replace(/\+?\b\d{8,}\b/g, '<n>')
    .replace(/\s+/g, ' ').trim().slice(0, 300);
}
// route générique : /games/ND-AB123/arena → /games/:partie/arena
export const routeOf = p => String(p || '').split('?')[0]
  .replace(/ND-[A-Z0-9]{5}/g, ':partie').replace(/NDW-[0-9a-f-]{36}/g, ':paiement').replace(/\bu_[A-Za-z0-9_-]{4,40}/g, ':joueur')
  .replace(/\b(wd|tx|pe|m|t)_[A-Za-z0-9_-]{6,}/g, ':id').replace(/\/[0-9a-f-]{16,}/gi, '/:id').replace(/\/\d+(?=\/|$)/g, '/:n').slice(0, 120);
function stackOf(e) {
  return String(e?.stack || '').split('\n').slice(1)
    .map(l => (l.match(/((?:api|lib|shared|src)\/[\w./-]+:\d+)(?::\d+)?/) || [])[1]).filter(Boolean).slice(0, 6).join(' ← ') || null;
}
const fingerprint = (side, route, msg) => crypto.createHash('sha1').update(`${side}|${route}|${String(msg).replace(/\d+/g, '#').replace(/'[^']*'/g, "'…'").slice(0, 160)}`).digest('hex').slice(0, 16);

/* Cause probable et correction : règles explicites, jamais une certitude. */
const RULES = [
  [/cannot read propert|undefined is not|is not a function|null is not|of undefined|of null/i, 'Une donnée attendue est absente (partie, joueur ou état incomplet, ou ancienne version de données).', 'Ajouter une vérification de présence avant l\'accès ; regarder la route et la partie concernée pour reproduire.'],
  [/duplicate key|unique constraint|23505/i, 'Deux requêtes simultanées ont tenté d\'enregistrer la même chose (double clic, double onglet).', 'Rendre l\'opération idempotente (on conflict do nothing / clé d\'idempotence) et désactiver le bouton pendant l\'envoi.'],
  [/timeout|timed out|ETIMEDOUT|ECONNRESET|socket hang up|AbortError/i, 'Un service a mis trop de temps à répondre (base, e-mail, stockage, DealPAM ou MonCash).', 'Vérifier l\'état du service concerné ; réessayer avec un délai ; si c\'est la base, contrôler les requêtes lentes et les index.'],
  [/ENOTFOUND|ECONNREFUSED|fetch failed|getaddrinfo/i, 'Un service extérieur est injoignable (adresse ou réseau).', 'Contrôler la variable d\'environnement de l\'adresse du service et sa disponibilité.'],
  [/violates (check|not-null|foreign key)|23502|23503|23514/i, 'Une valeur refusée par la base (champ manquant ou incohérent).', 'Valider les données avant l\'écriture et corriger la valeur par défaut fautive.'],
  [/syntax error|column .* does not exist|relation .* does not exist|42703|42P01|42601/i, 'Requête SQL invalide ou migration non appliquée.', 'Redéployer pour relancer les migrations ; corriger la requête indiquée par la pile d\'appels.'],
  [/JWT|jwt|signature/i, 'Session ou signature invalide (secret modifié, jeton expiré ou falsifié).', 'Vérifier JWT_SECRET ; si le secret a changé, les joueurs doivent se reconnecter.'],
  [/out of memory|heap|Maximum call stack/i, 'Calcul trop lourd ou boucle infinie.', 'Limiter la taille des données traitées et rechercher une récursion sans fin.'],
  [/ChunkLoadError|Loading chunk|dynamically imported module|Failed to fetch dynamically/i, 'Le navigateur a gardé une ancienne version de l\'application après un déploiement.', 'Rien à corriger dans le code : un rechargement suffit (l\'application recharge déjà automatiquement).'],
  [/Script error|ResizeObserver/i, 'Erreur bénigne du navigateur ou d\'une extension.', 'Ignorer sauf si elle devient fréquente.'],
  [/quota|storage|R2|S3/i, 'Problème de stockage des photos.', 'Tester le stockage (Admin → Outils) et vérifier les clés R2.'],
];
export function diagnose(msg) {
  for (const [re, cause, fix] of RULES) if (re.test(msg || '')) return { cause, fix };
  return { cause: 'Cause non reconnue automatiquement.', fix: 'Ouvrir les occurrences, reproduire avec la route et la partie indiquées, puis corriger le fichier en tête de la pile d\'appels.' };
}

let ready = null;
function ensure() {
  ready ??= (async () => {
    await q(`create table if not exists nous_deux.error_groups (
      fingerprint text primary key, side text not null, level text not null, route text, message text not null,
      first_at bigint not null, last_at bigint not null, count integer not null default 1,
      status text not null default 'open', note text, resolved_by text, resolved_at bigint, regressions integer not null default 0)`);
    await q(`create table if not exists nous_deux.error_logs (
      id text primary key, fingerprint text not null, side text not null, level text not null, method text, route text, status integer,
      code text, message text not null, stack text, user_id text, game_id text, mode text, page text, at bigint not null)`);
    await q('create index if not exists error_logs_fp_idx on nous_deux.error_logs (fingerprint, at desc)');
    await q('create index if not exists error_logs_at_idx on nous_deux.error_logs (at desc)');
    await q('alter table nous_deux.error_groups enable row level security');
    await q('alter table nous_deux.error_logs enable row level security');
  })().catch(e => { ready = null; throw e; });
  return ready;
}

/* Enregistre une erreur ; ne lève jamais d'exception (le journal ne doit pas casser l'application). */
export async function logError({ side = 'serveur', level = 'error', err, message, method, path, status, code, userId, gameId, mode, page, id = ref() } = {}) {
  try {
    await ensure();
    const msg = clean(message ?? err?.message ?? err) || 'Erreur inconnue';
    const route = routeOf(path);
    const fp = fingerprint(side, route, msg), t = now();
    const g = await one(`insert into nous_deux.error_groups (fingerprint, side, level, route, message, first_at, last_at) values ($1, $2, $3, $4, $5, $6, $6)
      on conflict (fingerprint) do update set last_at = $6, count = error_groups.count + 1, level = $3,
        regressions = error_groups.regressions + (case when error_groups.status = 'resolved' then 1 else 0 end),
        status = case when error_groups.status = 'resolved' then 'open' else error_groups.status end
      returning count`, [fp, side, level, route, msg, t]);
    // au-delà de 200 occurrences par heure pour une même erreur, on compte sans tout détailler
    if (g.count > 200 && Number((await one(`select count(*)::int as n from nous_deux.error_logs where fingerprint = $1 and at > $2`, [fp, t - 3600000])).n) >= 200) return id;
    await q(`insert into nous_deux.error_logs (id, fingerprint, side, level, method, route, status, code, message, stack, user_id, game_id, mode, page, at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) on conflict do nothing`,
      [id, fp, side, level, method || null, route || null, status || null, code ? String(code).slice(0, 40) : null, msg, side === 'serveur' ? stackOf(err) : (clean(err?.stack || '').slice(0, 300) || null), userId || null,
        gameId || (String(path || '').match(/ND-[A-Z0-9]{5}/) || [])[0] || null, mode || null, page ? routeOf(page) : null, t]);
  } catch { /* journal indisponible : on n'interrompt rien */ }
  return id;
}
export const logWarn = (message, extra = {}) => logError({ ...extra, level: 'warning', message });

export async function purgeLogs() {
  const days = Math.max(7, Math.min(365, Number(process.env.LOG_RETENTION_DAYS) || 90));
  try { await ensure(); await q('delete from nous_deux.error_logs where at < $1', [now() - days * DAY]); await q(`delete from nous_deux.error_groups where last_at < $1 and status = 'resolved'`, [now() - days * DAY]); } catch { /* rien */ }
}

/* Erreurs d'une période, regroupées, pour le briefing et l'assistant */
export async function errorDigest(from, to = now()) {
  try {
    await ensure();
    const rows = await all(`select l.fingerprint, g.side, g.level, g.route, g.message, g.status, g.count as total, g.regressions, count(*)::int as n,
        count(distinct l.user_id)::int as users, max(l.at) as last, (array_agg(l.id order by l.at desc))[1] as ref, (array_agg(l.stack order by l.at desc))[1] as stack,
        (array_agg(l.method order by l.at desc))[1] as method, (array_agg(l.mode order by l.at desc) filter (where l.mode is not null))[1] as mode
      from nous_deux.error_logs l join nous_deux.error_groups g on g.fingerprint = l.fingerprint
      where l.at >= $1 and l.at < $2 group by l.fingerprint, g.side, g.level, g.route, g.message, g.status, g.count, g.regressions order by n desc limit 10`, [from, to]);
    return rows.map(r => ({ ...r, last: Number(r.last), ...diagnose(r.message) }));
  } catch { return []; }
}

/* ---------------- routes ---------------- */
export async function logsRoutes({ method, path, b, u, res, json, url, ip, limit }) {
  let m;
  // erreurs du navigateur : envoyées ici au lieu d'être affichées dans la console (limitées, nettoyées)
  if (method === 'POST' && path === '/log/client') {
    await limit('clientlog:' + (u?.id || ip), 20, 300);
    const items = (Array.isArray(b.errors) ? b.errors : [b]).slice(0, 5);
    const refs = [];
    for (const e of items) refs.push(await logError({ side: 'navigateur', level: e.level === 'warning' ? 'warning' : 'error', message: String(e.msg || '').slice(0, 300), err: { stack: String(e.stack || '').slice(0, 600) }, path: String(e.where || '').slice(0, 120), page: String(e.page || '').slice(0, 120), userId: u?.id }));
    return json(res, 200, { ok: true, refs });
  }
  if (!path.startsWith('/admin/logs')) return false;
  if (!u || !can(u, 'logs.view')) { const e = new Error('Tu n\'as pas la permission pour cette action.'); e.status = 403; throw e; }
  await ensure();
  if (method === 'GET' && path === '/admin/logs') {
    const days = Math.max(1, Math.min(90, Number(url.searchParams.get('days')) || 7)), side = url.searchParams.get('side'), status = url.searchParams.get('status'), qs = String(url.searchParams.get('q') || '').trim();
    const t = now(), from = t - days * DAY;
    if (/^ERR-[0-9A-F]{8}$/.test(qs)) {
      const one1 = await one('select * from nous_deux.error_logs where id = $1', [qs]);
      if (one1) return json(res, 200, { found: one1.fingerprint });
    }
    const w = ['g.last_at >= $1'], a = [from];
    if (side) { a.push(side); w.push(`g.side = $${a.length}`); }
    if (status) { a.push(status); w.push(`g.status = $${a.length}`); }
    if (qs) { a.push('%' + qs.toLowerCase() + '%'); w.push(`(lower(g.message) like $${a.length} or lower(g.route) like $${a.length})`); }
    const groups = await all(`select g.*, (select count(*)::int from nous_deux.error_logs l where l.fingerprint = g.fingerprint and l.at >= $1) as recent,
        (select count(distinct l.user_id)::int from nous_deux.error_logs l where l.fingerprint = g.fingerprint and l.at >= $1) as users
      from nous_deux.error_groups g where ${w.join(' and ')} order by (g.status = 'open') desc, g.last_at desc limit 200`, a);
    const k = await one(`select (select count(*)::int from nous_deux.error_logs where at > $1 and side = 'serveur') as srv24, (select count(*)::int from nous_deux.error_logs where at > $1 and side = 'navigateur') as cli24,
      (select count(*)::int from nous_deux.error_logs where at > $2) as week, (select count(*)::int from nous_deux.error_groups where status = 'open') as open, (select count(*)::int from nous_deux.error_groups where regressions > 0 and status = 'open') as regressions`, [t - DAY, t - 7 * DAY]);
    const daily = await all(`select to_char(to_timestamp(at / 1000.0) at time zone 'America/Port-au-Prince', 'YYYY-MM-DD') as day, count(*)::int as n from nous_deux.error_logs where at >= $1 group by 1 order by 1`, [from]);
    return json(res, 200, { kpis: k, daily, groups: groups.map(g => ({ ...g, first_at: Number(g.first_at), last_at: Number(g.last_at), resolved_at: g.resolved_at ? Number(g.resolved_at) : null, ...diagnose(g.message) })), canResolve: can(u, 'logs.manage') });
  }
  if (method === 'GET' && (m = path.match(/^\/admin\/logs\/([0-9a-f]{16})$/))) {
    const g = await one('select * from nous_deux.error_groups where fingerprint = $1', [m[1]]);
    if (!g) { const e = new Error('Erreur introuvable.'); e.status = 404; throw e; }
    const occ = await all(`select l.*, us.prenom, us.pseudo from nous_deux.error_logs l left join nous_deux.users us on us.id = l.user_id where l.fingerprint = $1 order by l.at desc limit 100`, [m[1]]);
    return json(res, 200, { group: { ...g, first_at: Number(g.first_at), last_at: Number(g.last_at), ...diagnose(g.message) }, occurrences: occ.map(o => ({ id: o.id, at: Number(o.at), method: o.method, route: o.route, status: o.status, code: o.code, stack: o.stack, page: o.page, gameId: o.game_id, mode: o.mode, user: o.user_id ? { id: o.user_id, name: o.prenom ? `${o.prenom} @${o.pseudo}` : o.user_id } : null })) });
  }
  if (method === 'POST' && (m = path.match(/^\/admin\/logs\/([0-9a-f]{16})\/(resolve|reopen|ignore)$/))) {
    if (!can(u, 'logs.manage')) { const e = new Error('Tu n\'as pas la permission pour cette action.'); e.status = 403; throw e; }
    const status = { resolve: 'resolved', reopen: 'open', ignore: 'ignored' }[m[2]];
    await q('update nous_deux.error_groups set status = $2, note = $3, resolved_by = $4, resolved_at = $5 where fingerprint = $1', [m[1], status, String(b.note || '').slice(0, 300) || null, u.id, now()]);
    await q('insert into nous_deux.audit_logs (actor, action, target, detail, at) values ($1, $2, $3, $4::jsonb, $5)', [u.id, 'logs.' + m[2], m[1], JSON.stringify({ note: b.note || null }), now()]);
    return json(res, 200, { ok: true });
  }
  return false;
}

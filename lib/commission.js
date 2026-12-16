/* Commission de la plateforme (15 % par défaut), historisée.
   • Le taux applicable est le plus récent déjà entré en vigueur pour la portée la plus précise :
     jeu (game:<mode>) → type de compétition (competition:<kind>) → défaut.
   • Chaque règlement enregistre le taux appliqué : un changement de taux ne recalcule jamais le passé.
   • Montants en centimes entiers ; commission arrondie au centime inférieur (jamais au détriment du joueur). */
import { q, all } from './db.js';
import { setting } from './settings.js';

export const COMPETITIONS = { stake: 'Parties avec mise', tournament: 'Tournois payants' };

export async function commissionBp({ mode, competition } = {}, at = Date.now()) {
  const scopes = [
    mode && competition && `game:${mode}:${competition}`,
    competition && `competition:${competition}`,
    mode && `game:${mode}`,
    'default',
  ].filter(Boolean);
  const rows = await all(`select distinct on (scope) scope, rate_bp from nous_deux.commission_rates where scope = any($1::text[]) and effective_at <= $2 order by scope, effective_at desc, id desc`, [scopes, at]);
  for (const s of scopes) { const r = rows.find(x => x.scope === s); if (r) return Number(r.rate_bp); }
  return Math.round(Number(await setting('finance.commissionPct')) * 100);
}
export const commissionOf = (amount, bp) => Math.floor((amount * bp) / 10000);
export const pct = bp => bp / 100;

export async function setRate({ scope, ratePct, effectiveAt, note }, by) {
  const s = String(scope || 'default');
  if (!/^(default|game:[a-z0-9]{2,20}|game:[a-z0-9]{2,20}:(stake|tournament)|competition:(stake|tournament))$/.test(s)) throw Object.assign(new Error('Portée invalide.'), { status: 400 });
  const bp = Math.round(Number(ratePct) * 100);
  if (!Number.isInteger(bp) || bp < 0 || bp > 5000) throw Object.assign(new Error('Taux entre 0 et 50 %.'), { status: 400 });
  const at = effectiveAt ? Number(effectiveAt) : Date.now();
  if (!Number.isFinite(at) || at < Date.now() - 60000) throw Object.assign(new Error('La date d\'entrée en vigueur ne peut pas être dans le passé.'), { status: 400 });
  await q(`insert into nous_deux.commission_rates (scope, rate_bp, effective_at, note, created_by, created_at) values ($1, $2, $3, $4, $5, $6)`, [s, bp, at, String(note || '').slice(0, 300) || null, by, Date.now()]);
  return { scope: s, rateBp: bp, effectiveAt: at };
}
export async function rateHistory() {
  return (await all(`select r.*, us.prenom, us.pseudo from nous_deux.commission_rates r left join nous_deux.users us on us.id = r.created_by order by r.created_at desc limit 200`))
    .map(r => ({ id: Number(r.id), scope: r.scope, ratePct: r.rate_bp / 100, effectiveAt: Number(r.effective_at), note: r.note, by: r.prenom ? `${r.prenom} @${r.pseudo}` : r.created_by, at: Number(r.created_at), active: Number(r.effective_at) <= Date.now() }));
}

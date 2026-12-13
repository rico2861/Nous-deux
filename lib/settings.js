/* Réglages administrables, rangés en base (table settings) avec des valeurs par défaut sûres.
   Toute modification est tracée dans le journal d'audit (qui, quand, avant, après). */
import { q, one, all } from './db.js';
import { TTT_SIZES } from '../shared/arena.js';

export const DEFAULTS = {
  // jeux
  'games.disabled': [],                       // identifiants de jeux masqués du catalogue
  'arena.tttSizes': TTT_SIZES,                // tailles de Morpion Arena autorisées
  'arena.dominoVariants': ['block', 'draw', 'fives'],
  // finances : tout ce qui touche à l'argent réel est désactivé par défaut (validation juridique requise)
  'finance.depositsEnabled': false,           // dépôts MonCash (activer après configuration et test)
  'finance.paidEntryEnabled': false,          // tournois à inscription payante
  'finance.cashToCoinsEnabled': true,         // acheter des pièces avec son solde
  'finance.coinsToCashEnabled': false,        // reconvertir des pièces en argent (juridiquement sensible)
  'finance.withdrawalsEnabled': false,        // retraits (exige un payout MonCash officiel)
  'finance.allowedCountries': ['HT'],
  'finance.commissionPct': 15,                // commission annoncée sur le gain brut
  'finance.coinRate': 10,                     // pièces pour 1 HTG
  'finance.minDeposit': 25, 'finance.maxDeposit': 25000, 'finance.dailyDepositLimit': 50000, 'finance.monthlyDepositLimit': 250000,
  'finance.minWithdrawal': 100, 'finance.dailyWithdrawalLimit': 25000,
  'finance.usdRate': 132,                     // HTG pour 1 USD (affichage seulement, taux daté)
};
let cache = null, at = 0;
export async function settings() {
  if (cache && Date.now() - at < 5000) return cache;
  const rows = await all('select key, value from nous_deux.settings');
  cache = { ...DEFAULTS }; for (const r of rows) if (r.key in DEFAULTS) cache[r.key] = r.value;
  at = Date.now();
  return cache;
}
export async function setting(key) { return (await settings())[key]; }
export async function setSettings(changes, by) {
  const cur = await settings(), done = {};
  for (const [k, v] of Object.entries(changes || {})) {
    if (!(k in DEFAULTS)) continue;
    const d = DEFAULTS[k];
    let val = v;
    if (typeof d === 'boolean') val = v === true;
    else if (typeof d === 'number') { val = Number(v); if (!Number.isFinite(val) || val < 0) continue; }
    else if (Array.isArray(d)) { if (!Array.isArray(v)) continue; val = v.slice(0, 50).map(x => (typeof d[0] === 'number' ? Number(x) : String(x).slice(0, 40))); }
    if (k === 'finance.commissionPct' && val > 50) continue;
    await q(`insert into nous_deux.settings (key, value, updated_by, updated_at) values ($1, $2::jsonb, $3, $4)
      on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at`, [k, JSON.stringify(val), by, Date.now()]);
    done[k] = { before: cur[k], after: val };
  }
  cache = null;
  return done;
}

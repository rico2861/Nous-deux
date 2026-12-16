/* Réglages administrables, rangés en base (table settings) avec des valeurs par défaut sûres.
   Toute modification est tracée dans le journal d'audit (qui, quand, avant, après). */
import { q, one, all } from './db.js';
import { TTT_SIZES } from '../shared/arena.js';

export const DEFAULTS = {
  // jeux
  'games.disabled': [],                       // identifiants de jeux masqués du catalogue
  'arena.tttSizes': TTT_SIZES,                // tailles de Morpion Arena autorisées
  'arena.dominoVariants': ['block', 'draw', 'fives'],
  // finances : argent réel uniquement (HTG). Tout ce qui engage de l'argent est désactivé par défaut et ne s'active
  // qu'après validation juridique, test des paiements et de la réconciliation.
  'finance.depositsEnabled': true,            // dépôts MonCash : ouverts dès qu'une passerelle est configurée (l'admin peut les fermer)
  'finance.stakesEnabled': true,              // parties avec mise réelle entre joueurs
  'finance.paidEntryEnabled': false,          // tournois à inscription payante
  'finance.withdrawalsEnabled': true,         // retraits : payés à la main par l'admin (ID MonCash saisi) ou par l'API MonCash si autorisée
  'finance.manualPayout': true,              // l'admin envoie l'argent depuis MonCash puis saisit l'ID de transaction
  'finance.kycRequired': false,              // vérification d'identité obligatoire avant le premier retrait
  'finance.wagerPct': 75,                    // part des dépôts à miser avant de pouvoir retirer
  'finance.allowedCountries': ['HT'],
  'finance.commissionPct': 15,                // taux par défaut si aucun taux historisé n'existe
  'finance.minDeposit': 25, 'finance.maxDeposit': 25000, 'finance.dailyDepositLimit': 50000, 'finance.monthlyDepositLimit': 250000,
  'finance.paymentExpiryMinutes': 15,         // un paiement sans confirmation MonCash expire après ce délai
  'finance.maxPendingPayments': 3,            // paiements en attente simultanés par joueur
  'finance.minWithdrawal': 100, 'finance.dailyWithdrawalLimit': 25000,
  'finance.usdRate': 132,                     // HTG pour 1 USD (affichage seulement)
  // mises entre joueurs : jeux évalués un par un (moteur serveur, mains cachées, aucun hasard côté client)
  'stakes.games': ['tttx', 'domino', 'rpsx', 'dames', 'othello', 'memory', 'quiz'],
  'stakes.min': 25, 'stakes.max': 5000, 'stakes.dailyLimit': 20000,
  'referral.enabled': false,
  'referral.pointsPerConversion': 100,
  'referral.htgPerConversion': 250,
  'referral.minConversionPoints': 100,
  'referral.minNetContributionHtg': 500,
  'referral.observationDays': 7,
  'referral.maxContributionPct': 25,
  'referral.maxPointsPerReferral': 200,
  'referral.maxRewardedReferrals': 100,
  'referral.maxDailyBudgetHtg': 10000,
  'referral.maxMonthlyBudgetHtg': 100000,
  'referral.minReserveHtg': 100,
  'referral.tiers': [
    { minHtg: 250, points: 20 }, { minHtg: 500, points: 40 },
    { minHtg: 1000, points: 70 }, { minHtg: 2000, points: 120 },
    { minHtg: 5000, points: 200 },
  ],
  // seuils d'alerte (une alerte déclenche une vérification humaine, jamais un blocage automatique)
  'risk.depositAlert': 10000, 'risk.withdrawalAlert': 10000, 'risk.stakeAlert': 2000,
  'risk.rapidDeposits': 3, 'risk.rapidWindowMinutes': 10, 'risk.highVolumeDaily': 50000,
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
    else if (Array.isArray(d)) {
      if (!Array.isArray(v)) continue;
      if (d.length && typeof d[0] === 'object') {
        if (v.length > 20 || v.some(x => !x || !Number.isFinite(Number(x.minHtg)) || Number(x.minHtg) < 0 || !Number.isSafeInteger(Number(x.points)) || Number(x.points) < 0)) continue;
        val = v.map(x => ({ minHtg: Number(x.minHtg), points: Number(x.points) }));
        if (val.some((x, i) => i && x.minHtg <= val[i - 1].minHtg)) continue;
      } else val = v.slice(0, 50).map(x => (typeof d[0] === 'number' ? Number(x) : String(x).slice(0, 40)));
    }
    if (k === 'referral.maxContributionPct' && val > 100) continue;
    if (k === 'referral.pointsPerConversion' && (val < 1 || val > 1000000)) continue;
    if (k === 'referral.htgPerConversion' && (val <= 0 || val > 1000000)) continue;
    if (k === 'referral.minConversionPoints' && val < 1) continue;
    if (k === 'referral.maxPointsPerReferral' && val < 1) continue;
    if (k === 'referral.maxRewardedReferrals' && val < 1) continue;
    if (k === 'referral.observationDays' && val > 90) continue;
    if (k === 'referral.maxDailyBudgetHtg' && val < 100) continue;
    if (k === 'referral.maxMonthlyBudgetHtg' && val < 100) continue;
    if (k === 'finance.commissionPct' && val > 50) continue;
    if (k === 'finance.minDeposit' && val < 25) continue;                  // minimum légal du produit : 25 HTG
    if (k === 'finance.paymentExpiryMinutes' && (val < 5 || val > 120)) continue;
    if (k === 'finance.wagerPct' && val > 100) continue;
    if (k === 'finance.minWithdrawal' && val < 100) continue;              // minimum de retrait : 100 HTG
    await q(`insert into nous_deux.settings (key, value, updated_by, updated_at) values ($1, $2::jsonb, $3, $4)
      on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at`, [k, JSON.stringify(val), by, Date.now()]);
    done[k] = { before: cur[k], after: val };
  }
  cache = null;
  return done;
}

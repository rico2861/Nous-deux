import crypto from 'node:crypto';
import { q, one, all, transaction } from './db.js';
import { settings } from './settings.js';
import { post, acc, audit } from './wallet.js';

const now = () => Date.now();
const code = () => crypto.randomBytes(5).toString('hex').toUpperCase();
const clean = value => String(value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);
const fail = (status, message) => Object.assign(new Error(message), { status });

async function ensureCode(userId) {
  const found = await one('select code from nous_deux.referral_codes where user_id = $1', [userId]);
  if (found) return found.code;
  const user = await one('select referral_code from nous_deux.users where id = $1', [userId]);
  const value = user?.referral_code || code();
  await q('update nous_deux.users set referral_code = coalesce(referral_code, $2) where id = $1', [userId, value]);
  const current = await one('select referral_code from nous_deux.users where id = $1', [userId]);
  const row = await one(`insert into nous_deux.referral_codes (user_id, code, created_at)
    values ($1, $2, $3) on conflict (user_id) do update set code = excluded.code returning code`,
    [userId, current.referral_code, now()]);
  return row.code;
}

export async function validateReferralCode(rawCode) {
  const value = clean(rawCode);
  if (!value) return null;
  const owner = await one(`select user_id from nous_deux.referral_codes where code = $1
    union all select id as user_id from nous_deux.users where upper(referral_code) = $1 and role = 'user' limit 1`, [value]);
  if (!owner) throw fail(400, 'Code de parrainage invalide.');
  return owner.user_id;
}

export async function attachReferral(userId, rawCode) {
  const value = clean(rawCode);
  if (!value) return null;
  const ownerId = await validateReferralCode(value);
  if (ownerId === userId) return null;
  await q(`insert into nous_deux.referral_codes (user_id, code, created_at)
    select id, upper(referral_code), $2 from nous_deux.users where id = $1 and referral_code is not null
    on conflict do nothing`, [ownerId, now()]);
  return one(`insert into nous_deux.referrals (id, referrer_id, referred_id, code, status, created_at)
    values ($1, $2, $3, $4, 'pending', $5)
    on conflict (referred_id) do nothing returning id`,
    ['ref_' + crypto.randomBytes(10).toString('hex'), ownerId, userId, value, now()]);
}

async function me(userId, baseUrl) {
  const referralCode = await ensureCode(userId);
  const [summary, referrals, events, S, rewardBalance] = await Promise.all([
    one(`select count(*)::int as invited,
      count(*) filter (where status = 'validated')::int as validated,
      coalesce((select sum(case when e.kind = 'award' then e.points else -e.points end) from nous_deux.referral_point_events e where e.user_id = $1),0)::bigint as points
      from nous_deux.referrals where referrer_id = $1`, [userId]),
    all(`select r.id, r.status, r.created_at as "createdAt", r.validated_at as "validatedAt",
      r.points_awarded as points, u.pseudo
      from nous_deux.referrals r join nous_deux.users u on u.id = r.referred_id
      where r.referrer_id = $1 order by r.created_at desc limit 100`, [userId]),
    all(`select id, kind, points, amount_htg as "amountHtg", created_at as "createdAt"
      from nous_deux.referral_point_events where user_id = $1 order by created_at desc limit 50`, [userId]),
    settings(),
    one('select balance from nous_deux.wallet_accounts where id = $1', [`u:${userId}:referral_cash`]),
  ]);
  return {
    code: referralCode,
    inviteUrl: `${baseUrl}/?ref=${referralCode}`,
    summary: { invited: summary.invited, validated: summary.validated, points: Number(summary.points) },
    referrals, events,
    conversion: { points: S['referral.pointsPerConversion'], htg: S['referral.htgPerConversion'], minPoints: S['referral.minConversionPoints'] },
    enabled: S['referral.enabled'],
    rewardBalanceHtg: Number(rewardBalance?.balance || 0) / 100,
  };
}

async function convert(userId, body) {
  const S = await settings();
  if (!S['referral.enabled']) throw fail(403, 'Le programme de récompenses est temporairement désactivé.');
  const points = Number(body.points);
  if (!Number.isSafeInteger(points) || points < S['referral.minConversionPoints']) throw fail(400, 'Nombre de points invalide.');
  const ratePoints = Number(S['referral.pointsPerConversion']);
  const rateHtg = Number(S['referral.htgPerConversion']);
  if (!(ratePoints > 0 && rateHtg > 0)) throw fail(503, 'Conversion indisponible.');
  const amount = Math.floor(points / ratePoints * rateHtg * 100);
  if (!Number.isSafeInteger(amount) || amount <= 0) throw fail(400, 'Montant de conversion invalide.');
  return transaction(async tx => {
    await one('select id from nous_deux.users where id = $1 for update', [userId], tx);
    const balance = await one(`select coalesce(sum(case when kind = 'award' then points else -points end),0)::bigint as points
      from nous_deux.referral_point_events where user_id = $1`, [userId], tx);
    if (Number(balance.points) < points) throw fail(409, 'Solde de points insuffisant.');
    const reserve = await one(`select balance from nous_deux.wallet_accounts where id = 'platform:referral_reserve' and currency = 'HTG' for update`, [], tx);
    const daily = await one(`select coalesce(sum(amount_htg),0)::bigint as n from nous_deux.referral_point_events where kind = 'conversion' and created_at >= $1`, [now() - 86400000], tx);
    const monthly = await one(`select coalesce(sum(amount_htg),0)::bigint as n from nous_deux.referral_point_events where kind = 'conversion' and created_at >= $1`, [now() - 30 * 86400000], tx);
    if (!reserve || Number(reserve.balance) - amount < Math.round(Number(S['referral.minReserveHtg']) * 100)) throw fail(409, 'La conversion préserverait insuffisamment la réserve minimale de récompenses.');
    if (Number(daily.n) + amount > Math.round(Number(S['referral.maxDailyBudgetHtg']) * 100)) throw fail(409, 'Budget quotidien des récompenses atteint.');
    if (Number(monthly.n) + amount > Math.round(Number(S['referral.maxMonthlyBudgetHtg']) * 100)) throw fail(409, 'Budget mensuel des récompenses atteint.');
    const id = 'rconv_' + crypto.randomBytes(10).toString('hex');
    await q(`insert into nous_deux.referral_point_events (id, user_id, kind, points, amount_htg, created_at)
      values ($1, $2, 'conversion', $3, $4, $5)`, [id, userId, points, amount, now()], tx);
    await post({
      kind: 'referral_conversion', user: userId, ref: id, memo: 'Conversion des points de parrainage',
      idem: 'referral-conversion:' + id, by: userId,
      meta: { points, amountHtg: amount / 100 },
      legs: [
        { ...acc(userId, 'referral_cash'), amt: amount },
        { acc: 'platform:referral_reserve', owner: '', kind: 'referral_reserve', cur: 'HTG', amt: -amount },
      ],
    }, tx);
    return { points, amountHtg: amount / 100, id };
  });
}

async function adminOverview() {
  const [stats, referrals, events, S] = await Promise.all([
    one(`select count(*)::int as invited,
      count(*) filter (where status = 'validated')::int as validated,
      count(*) filter (where status = 'pending')::int as pending,
      coalesce(sum(points_awarded),0)::bigint as points,
      coalesce(sum(net_contribution_htg),0)::numeric as net_contribution
      from nous_deux.referrals`),
    all(`select r.id, r.status, r.created_at as "createdAt", r.validated_at as "validatedAt",
      r.net_contribution_htg as "netContributionHtg", r.points_awarded as points,
      a.pseudo as referrer, b.pseudo as referred
      from nous_deux.referrals r join nous_deux.users a on a.id = r.referrer_id
      join nous_deux.users b on b.id = r.referred_id order by r.created_at desc limit 250`),
    all(`select kind, count(*)::int as count, coalesce(sum(points),0)::bigint as points
      from nous_deux.referral_point_events group by kind`),
    settings(),
  ]);
  const reserve = await one("select balance from nous_deux.wallet_accounts where id = 'platform:referral_reserve' and currency = 'HTG'");
  return { stats: { ...stats, points: Number(stats.points), netContributionHtg: Number(stats.net_contribution) }, referrals, events,
    reserveHtg: Number(reserve?.balance || 0) / 100,
    budgets: { dailyHtg: S['referral.maxDailyBudgetHtg'], monthlyHtg: S['referral.maxMonthlyBudgetHtg'], minimumReserveHtg: S['referral.minReserveHtg'] },
    config: Object.fromEntries(Object.entries(S).filter(([k]) => k.startsWith('referral.'))) };
}

export async function referralRoutes({ method, path, b, u, res, json, baseUrl, admin }) {
  if (path === '/referrals/me' && method === 'GET') {
    return json(res, 200, await me(u.id, baseUrl));
  }
  if (path === '/referrals/convert' && method === 'POST') {
    const result = await convert(u.id, b);
    return json(res, 200, { ok: true, ...result });
  }
  if (path === '/admin/referrals' && method === 'GET') {
    if (!admin) throw fail(403, 'Accès réservé à l’administration.');
    return json(res, 200, await adminOverview());
  }
  if (path === '/admin/referrals/config' && method === 'PATCH') {
    if (!admin) throw fail(403, 'Accès réservé à l’administration.');
    const { setSettings } = await import('./settings.js');
    const changes = {};
    for (const [key, value] of Object.entries(b || {})) if (key.startsWith('referral.')) changes[key] = value;
    const saved = await setSettings(changes, u.id);
    for (const [key, value] of Object.entries(saved)) await audit(u.id, 'referral.settings.update', key, value);
    return json(res, 200, { ok: true, saved, ...(await adminOverview()) });
  }
  if (path === '/admin/referrals/reserve' && method === 'POST') {
    if (!admin) throw fail(403, 'Accès réservé à l’administration.');
    const amount = Math.round(Number(b.amountHtg) * 100);
    const reference = String(b.reference || '').trim().slice(0, 100);
    const source = String(b.source || '').trim().slice(0, 80);
    if (!Number.isSafeInteger(amount) || amount < 10000 || !reference || !source) throw fail(400, 'Montant minimum 100 HTG, source et référence obligatoires.');
    const id = 'rsv_' + crypto.randomBytes(10).toString('hex');
    await transaction(async tx => {
      const revenue = await one("select balance from nous_deux.wallet_accounts where id = 'platform:revenue' and currency = 'HTG' for update", [], tx);
      const allocated = await one("select coalesce(-balance,0)::bigint as amount from nous_deux.wallet_accounts where id = 'platform:referral_funding' and currency = 'HTG'", [], tx);
      if (Number(revenue?.balance || 0) - Number(allocated?.amount || 0) < amount) throw fail(409, 'Les commissions nettes disponibles de la plateforme sont insuffisantes. Les fonds des joueurs ne peuvent pas financer les récompenses.');
      const S = await settings();
      const reserveNow = await one("select coalesce(balance,0)::bigint as balance from nous_deux.wallet_accounts where id = 'platform:referral_reserve' and currency = 'HTG' for update", [], tx);
      if (Number(reserveNow.balance || 0) + amount < Math.round(Number(S['referral.minReserveHtg']) * 100)) throw fail(409, 'Le financement doit porter la réserve au minimum configuré.');
      await post({ kind: 'referral_reserve_funding', user: null, ref: id, memo: 'Affectation de commissions à la réserve de parrainage',
        idem: 'referral-reserve:' + reference, by: u.id, meta: { amountHtg: amount / 100, source, reference },
        legs: [
          { acc: 'platform:referral_reserve', owner: '', kind: 'referral_reserve', cur: 'HTG', amt: amount },
          { acc: 'platform:referral_funding', owner: '', kind: 'referral_funding', cur: 'HTG', neg: true, amt: -amount },
        ] }, tx);
      await audit(u.id, 'referral.reserve_funded', id, { amountHtg: amount / 100, source, reference });
    });
    return json(res, 200, { ok: true, amountHtg: amount / 100, ...(await adminOverview()) });
  }
  const match = path.match(/^\/admin\/referrals\/([a-zA-Z0-9_-]+)\/validate$/);
  if (match && method === 'POST') {
    if (!admin) throw fail(403, 'Accès réservé à l’administration.');
    const net = Number(b.netContributionHtg);
    if (!Number.isFinite(net) || net <= 0) throw fail(400, 'Contribution nette invalide.');
    const S = await settings();
    if (!S['referral.enabled']) throw fail(403, 'Programme désactivé.');
    const referral = await one('select * from nous_deux.referrals where id = $1', [match[1]]);
    if (!referral || referral.status !== 'pending') throw fail(409, 'Parrainage introuvable ou déjà traité.');
    const minimum = Number(S['referral.minNetContributionHtg']);
    if (net < minimum) throw fail(400, 'Contribution nette sous le minimum configuré.');
    const evidenceRef = String(b.evidenceRef || '').trim().slice(0, 120);
    if (evidenceRef.length < 8) throw fail(400, 'Référence de preuve obligatoire (transaction ou règlement).');
    const ageDays = (now() - Number(referral.created_at)) / 86400000;
    if (ageDays < Number(S['referral.observationDays'] || 7)) throw fail(409, 'La période d’observation du parrainage n’est pas terminée.');
    const firstDeposit = await one("select amount, confirmed_at from nous_deux.payment_transactions where user_id = $1 and type = 'deposit' and status = 'SUCCESS' and confirmed_at is not null order by confirmed_at asc limit 1", [referral.referred_id]);
    if (!firstDeposit) throw fail(409, 'Aucun dépôt confirmé du joueur invité.');
    const paidActivity = await one(`select count(*)::int as n
      from nous_deux.game_stakes gs
      join nous_deux.game_settlements st on st.game_id = gs.game_id
      join nous_deux.players p on p.game_id = gs.game_id and p.user_id = gs.user_id
      where gs.user_id = $1 and gs.status = 'SETTLED'
        and st.outcome = 'win' and st.commission > 0
        and st.created_at >= $2`, [referral.referred_id, firstDeposit.confirmed_at]);
    if (!Number(paidActivity.n)) throw fail(409, 'Le joueur invité doit terminer une première partie payante après son premier dépôt confirmé.');
    const firstDepositHtg = Number(firstDeposit.amount) / 100;
    const tiers = [...(S['referral.tiers'] || [])].sort((a, b) => Number(a.minHtg) - Number(b.minHtg));
    const tier = tiers.filter(t => firstDepositHtg >= Number(t.minHtg)).at(-1);
    if (!tier) throw fail(400, 'Le premier dépôt confirmé ne correspond à aucun palier.');
    const maxShareHtg = net * Number(S['referral.maxContributionPct']) / 100;
    const maxSharePoints = Math.floor(maxShareHtg * Number(S['referral.pointsPerConversion']) / Number(S['referral.htgPerConversion']));
    const points = Math.min(Number(tier.points), Number(S['referral.maxPointsPerReferral']), maxSharePoints);
    if (!Number.isSafeInteger(points) || points <= 0) throw fail(400, 'Récompense calculée invalide.');
    await transaction(async tx => {
      const locked = await one("select * from nous_deux.referrals where id = $1 for update", [match[1]], tx);
      if (!locked || locked.status !== 'pending') throw fail(409, 'Parrainage déjà traité.');
      await one('select id from nous_deux.users where id = $1 for update', [locked.referrer_id], tx);
      const existing = await one("select count(*)::int as n from nous_deux.referrals where referrer_id = $1 and status = 'validated'", [locked.referrer_id], tx);
      if (Number(existing.n) >= Number(S['referral.maxRewardedReferrals'] || 100)) throw fail(409, 'Limite de parrainages récompensés atteinte.');
      await q(`update nous_deux.referrals set status = 'validated', net_contribution_htg = $2,
        points_awarded = $3, validated_at = $4, validated_by = $5, rules_snapshot = $6::jsonb, evidence_ref = $7
        where id = $1`, [match[1], net, points, now(), u.id, JSON.stringify({ minimum, observationDays: S['referral.observationDays'], firstDepositHtg, maxSharePct: S['referral.maxContributionPct'], maxShareHtg, tier, maxPoints: S['referral.maxPointsPerReferral'], maxRewardedReferrals: S['referral.maxRewardedReferrals'], conversion: { points: S['referral.pointsPerConversion'], htg: S['referral.htgPerConversion'] } }), evidenceRef], tx);
      await q(`insert into nous_deux.referral_point_events (id, user_id, kind, points, referral_id, created_at)
        values ($1, $2, 'award', $3, $4, $5)`, ['rwd_' + crypto.randomBytes(10).toString('hex'), locked.referrer_id, points, match[1], now()], tx);
    });
    return json(res, 200, { ok: true, points });
  }
  return false;
}

// Schéma de la base. Exécuté automatiquement (idempotent) ; aussi disponible dans db/schema.sql.
// Les tables vivent dans le schéma « nous_deux », que l'API publique de Supabase n'expose pas,
// et la sécurité par ligne (RLS) est activée sans règle : seul le serveur (rôle postgres) y accède.
export const SCHEMA_SQL = `
create schema if not exists nous_deux;

create table if not exists nous_deux.users (
  id          text primary key,
  prenom      text not null,
  nom         text not null,
  email       text not null unique,
  city        text not null default '',
  hash        text not null,
  verified    boolean not null default false,
  role        text not null default 'user' check (role in ('user', 'admin')),
  referral_code text unique,
  referred_by text references nous_deux.users(id),
  created_at  bigint not null,
  pw_at       bigint not null
);

create table if not exists nous_deux.games (
  id          text primary key,
  mode        text not null,
  qs          jsonb not null,
  status      text not null default 'lobby' check (status in ('lobby', 'play', 'done')),
  host        text not null references nous_deux.users(id) on delete cascade,
  host_name   text not null,
  created_at  bigint not null,
  started_at  bigint,
  done_at     bigint
);
create index if not exists games_created_idx on nous_deux.games (created_at desc);

create table if not exists nous_deux.players (
  game_id     text not null references nous_deux.games(id) on delete cascade,
  user_id     text not null references nous_deux.users(id) on delete cascade,
  name        text not null,
  joined_at   bigint not null,
  ans         jsonb not null default '{}'::jsonb,
  primary key (game_id, user_id)
);
create index if not exists players_user_idx on nous_deux.players (user_id, joined_at desc);

create table if not exists nous_deux.analyses (
  game_id     text primary key references nous_deux.games(id) on delete cascade,
  by_user     text,
  data        jsonb not null,
  created_at  bigint not null
);

create table if not exists nous_deux.tokens (
  token_hash  text primary key,
  kind        text not null check (kind in ('verify', 'reset')),
  user_id     text not null references nous_deux.users(id) on delete cascade,
  expires_at  bigint not null
);

create table if not exists nous_deux.rate_limits (
  key         text primary key,
  count       integer not null,
  expires_at  bigint not null
);

alter table nous_deux.users       enable row level security;
alter table nous_deux.games       enable row level security;
alter table nous_deux.players     enable row level security;
alter table nous_deux.analyses    enable row level security;
alter table nous_deux.tokens      enable row level security;
alter table nous_deux.rate_limits enable row level security;
`;

// Petites mises à jour, rejouées à chaque démarrage (sans effet si déjà faites).
export const MIGRATIONS_SQL = `
create or replace function nous_deux.ledger_post(p_id text, p_kind text, p_user text, p_ref text, p_memo text, p_idem text, p_by text, p_meta jsonb, p_legs jsonb, p_at bigint)
returns text language plpgsql as $fn$
declare
  leg jsonb; existing text; amt bigint; bal bigint; cur text; s_htg bigint := 0; s_coin bigint := 0;
begin
  insert into nous_deux.ledger_txns (id, kind, user_id, ref, memo, idem, created_by, meta, created_at)
    values (p_id, p_kind, p_user, p_ref, p_memo, p_idem, p_by, p_meta, p_at)
    on conflict (idem) do nothing returning id into existing;
  if existing is null then
    select id into existing from nous_deux.ledger_txns where idem = p_idem;
    return existing;
  end if;
  for leg in select * from jsonb_array_elements(p_legs) loop
    if (leg->>'cur') = 'HTG' then s_htg := s_htg + (leg->>'amt')::bigint; else s_coin := s_coin + (leg->>'amt')::bigint; end if;
  end loop;
  if s_htg <> 0 or s_coin <> 0 then raise exception 'LEDGER_UNBALANCED'; end if;
  for leg in select * from jsonb_array_elements(p_legs) loop
    amt := (leg->>'amt')::bigint; cur := leg->>'cur';
    insert into nous_deux.wallet_accounts (id, owner, kind, currency, balance, allow_negative, created_at)
      values (leg->>'acc', nullif(leg->>'owner', ''), leg->>'kind', cur, 0, coalesce((leg->>'neg')::boolean, false), p_at)
      on conflict (id) do nothing;
    update nous_deux.wallet_accounts set balance = balance + amt
      where id = leg->>'acc' and currency = cur and (allow_negative or balance + amt >= 0)
      returning balance into bal;
    if bal is null then raise exception 'INSUFFICIENT_FUNDS:%', leg->>'acc'; end if;
    insert into nous_deux.ledger_entries (txn_id, account_id, amount, currency, balance_after, created_at) values (p_id, leg->>'acc', amt, cur, bal, p_at);
    bal := null;
  end loop;
  return p_id;
end $fn$;

alter table nous_deux.tournaments add column if not exists settlement_gross bigint;
alter table nous_deux.tournaments add column if not exists settlement_pool bigint;
alter table nous_deux.tournaments add column if not exists settlement_split jsonb;
alter table nous_deux.users add column if not exists role text not null default 'user';
alter table nous_deux.users add column if not exists referral_code text;
alter table nous_deux.users add column if not exists referred_by text references nous_deux.users(id);
update nous_deux.users set referral_code = 'ND' || upper(substr(md5(id), 1, 8)) where referral_code is null;
create unique index if not exists users_referral_code_uq on nous_deux.users (upper(referral_code)) where referral_code is not null;
alter table nous_deux.games add column if not exists secret text;
alter table nous_deux.games add column if not exists result text;
alter table nous_deux.games add column if not exists next_id text;
create table if not exists nous_deux.moves (
  id          bigserial primary key,
  game_id     text not null references nous_deux.games(id) on delete cascade,
  user_id     text not null,
  kind        text not null check (kind in ('question', 'guess')),
  text        text not null,
  answer      text,
  created_at  bigint not null,
  answered_at bigint
);
create index if not exists moves_game_idx on nous_deux.moves (game_id, id);
alter table nous_deux.moves enable row level security;

-- pseudo unique (insensible à la casse), confirmation de majorité, version des parties, présence
alter table nous_deux.users add column if not exists pseudo text;
alter table nous_deux.users add column if not exists adult_at bigint;
update nous_deux.users set pseudo = coalesce(nullif(regexp_replace(lower(prenom), '[^a-z0-9]+', '', 'g'), ''), 'joueur') || '_' || substr(md5(id), 1, 5) where pseudo is null;
create unique index if not exists users_pseudo_uq on nous_deux.users (lower(pseudo));
alter table nous_deux.games add column if not exists updated_at bigint not null default 0;
alter table nous_deux.players add column if not exists last_seen bigint not null default 0;

-- photos des défis : un identifiant et une clé de stockage uniques par image
create table if not exists nous_deux.media (
  id          text primary key,
  game_id     text not null references nous_deux.games(id) on delete cascade,
  user_id     text not null references nous_deux.users(id) on delete cascade,
  q           integer not null,
  key         text not null unique,
  mime        text not null,
  size        integer not null,
  created_at  bigint not null,
  reported_at bigint,
  deleted_at  bigint
);
create index if not exists media_game_idx on nous_deux.media (game_id);
alter table nous_deux.media enable row level security;

-- invitations entre joueurs (par pseudo)
create table if not exists nous_deux.invites (
  id          text primary key,
  game_id     text not null references nous_deux.games(id) on delete cascade,
  from_user   text not null references nous_deux.users(id) on delete cascade,
  to_user     text not null references nous_deux.users(id) on delete cascade,
  status      text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at  bigint not null,
  answered_at bigint,
  unique (game_id, to_user)
);
alter table nous_deux.users add column if not exists banned_at bigint;
alter table nous_deux.games add column if not exists setter text;
alter table nous_deux.games add column if not exists public boolean not null default false;
alter table nous_deux.games add column if not exists max_players integer not null default 2;
alter table nous_deux.games add column if not exists custom boolean not null default false;
alter table nous_deux.games add column if not exists state jsonb;
alter table nous_deux.games add column if not exists rel text not null default 'couple';
-- registre de tous les pseudos déjà attribués : un pseudo n'est jamais donné deux fois, même après un changement
create table if not exists nous_deux.pseudo_used (
  pseudo text primary key,
  user_id text,
  at bigint not null
);
alter table nous_deux.pseudo_used enable row level security;
insert into nous_deux.pseudo_used (pseudo, user_id, at) select lower(pseudo), id, created_at from nous_deux.users where pseudo is not null on conflict do nothing;
create table if not exists nous_deux.rounds (
  id bigserial primary key,
  game_id text not null references nous_deux.games(id) on delete cascade,
  n integer not null,
  asker text not null,
  target text not null,
  status text not null,
  choice text,
  prompt text,
  options jsonb,
  answer jsonb,
  answers jsonb not null default '{}'::jsonb,
  reaction text,
  created_at bigint not null,
  updated_at bigint not null,
  unique (game_id, n)
);
alter table nous_deux.rounds enable row level security;
create table if not exists nous_deux.seen_q (
  user_id text not null references nous_deux.users(id) on delete cascade,
  k text not null,
  at bigint not null,
  primary key (user_id, k)
);
alter table nous_deux.seen_q enable row level security;
create index if not exists games_public_lobby_idx on nous_deux.games (created_at desc) where public and status = 'lobby';
create table if not exists nous_deux.notifications (
  id text primary key,
  user_id text not null references nous_deux.users(id) on delete cascade,
  kind text not null,
  title text not null,
  body text,
  game_id text,
  from_user text,
  url text,
  created_at bigint not null,
  read_at bigint
);
create index if not exists notifications_unread_idx on nous_deux.notifications (user_id, created_at desc) where read_at is null;
alter table nous_deux.notifications add column if not exists url text;
alter table nous_deux.notifications enable row level security;
create table if not exists nous_deux.push_subs (
  endpoint text primary key,
  user_id text not null references nous_deux.users(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  ua text,
  created_at bigint not null
);
create index if not exists push_subs_user_idx on nous_deux.push_subs (user_id);
alter table nous_deux.push_subs enable row level security;
alter table nous_deux.users add column if not exists ban_reason text;
create index if not exists invites_to_idx on nous_deux.invites (to_user, status, created_at desc);
alter table nous_deux.invites enable row level security;
create table if not exists nous_deux.actions_done (
  id text primary key,
  game_id text not null references nous_deux.games(id) on delete cascade,
  user_id text not null,
  created_at bigint not null
);
create index if not exists actions_done_game_idx on nous_deux.actions_done (game_id);
alter table nous_deux.actions_done enable row level security;

-- réseau, sécurité entre joueurs, profil progressif, intelligence de la plateforme
alter table nous_deux.users add column if not exists gender text;
alter table nous_deux.users add column if not exists seen_at bigint not null default 0;
alter table nous_deux.users add column if not exists consent_perso boolean not null default true;
alter table nous_deux.users add column if not exists consent_admin boolean not null default false;
alter table nous_deux.users add column if not exists profile_prompts boolean not null default true;
alter table nous_deux.users add column if not exists warned_at bigint;
create table if not exists nous_deux.reports (
  id bigserial primary key,
  from_user text not null references nous_deux.users(id) on delete cascade,
  to_user text not null references nous_deux.users(id) on delete cascade,
  reason text not null,
  details text,
  game_id text,
  status text not null default 'open',
  action text,
  note text,
  resolved_by text,
  resolved_at bigint,
  created_at bigint not null
);
create index if not exists reports_status_idx on nous_deux.reports (status, created_at desc);
alter table nous_deux.reports enable row level security;
create table if not exists nous_deux.blocks (
  user_id text not null references nous_deux.users(id) on delete cascade,
  blocked_id text not null references nous_deux.users(id) on delete cascade,
  created_at bigint not null,
  primary key (user_id, blocked_id)
);
create index if not exists blocks_blocked_idx on nous_deux.blocks (blocked_id);
alter table nous_deux.blocks enable row level security;
create table if not exists nous_deux.mod_actions (
  id bigserial primary key,
  admin_id text not null,
  user_id text not null,
  action text not null,
  reason text,
  report_id bigint,
  created_at bigint not null
);
alter table nous_deux.mod_actions enable row level security;
create table if not exists nous_deux.events (
  id text primary key,
  kind text not null,
  user_id text,
  mode text,
  game_id text,
  data jsonb,
  at bigint not null
);
create index if not exists events_kind_at_idx on nous_deux.events (kind, at desc);
create index if not exists events_at_idx on nous_deux.events (at desc);
create index if not exists events_user_idx on nous_deux.events (user_id, at desc);
alter table nous_deux.events enable row level security;
create table if not exists nous_deux.profile_answers (
  user_id text not null references nous_deux.users(id) on delete cascade,
  key text not null,
  value text,
  skipped boolean not null default false,
  at bigint not null,
  primary key (user_id, key)
);
alter table nous_deux.profile_answers enable row level security;
create table if not exists nous_deux.profile_log (
  id bigserial primary key,
  user_id text not null references nous_deux.users(id) on delete cascade,
  key text not null,
  value text,
  at bigint not null
);
alter table nous_deux.profile_log enable row level security;
create table if not exists nous_deux.user_trophies (
  user_id text not null references nous_deux.users(id) on delete cascade,
  trophy text not null,
  at bigint not null,
  primary key (user_id, trophy)
);
alter table nous_deux.user_trophies enable row level security;
create table if not exists nous_deux.flag_votes (
  k text not null,
  vote text not null,
  n integer not null default 0,
  primary key (k, vote)
);
alter table nous_deux.flag_votes enable row level security;
create table if not exists nous_deux.content_items (
  id bigserial primary key,
  mode text not null,
  q text not null,
  o jsonb,
  ok integer,
  active boolean not null default true,
  created_by text,
  created_at bigint not null,
  updated_at bigint not null
);
create index if not exists content_items_mode_idx on nous_deux.content_items (mode) where active;
alter table nous_deux.content_items enable row level security;
create table if not exists nous_deux.content_blocked (
  k text primary key,
  mode text,
  q text,
  by_user text,
  at bigint not null
);
alter table nous_deux.content_blocked enable row level security;
create table if not exists nous_deux.feedback (
  game_id text not null references nous_deux.games(id) on delete cascade,
  user_id text not null references nous_deux.users(id) on delete cascade,
  mode text not null,
  liked boolean not null,
  comment text,
  at bigint not null,
  primary key (game_id, user_id)
);
alter table nous_deux.feedback enable row level security;
create table if not exists nous_deux.admin_access_log (
  id bigserial primary key,
  admin_id text not null,
  user_id text not null,
  what text not null,
  at bigint not null
);
alter table nous_deux.admin_access_log enable row level security;
create table if not exists nous_deux.ai_reports (
  id text primary key,
  kind text not null,
  data jsonb not null,
  created_at bigint not null
);
alter table nous_deux.ai_reports enable row level security;
-- résultats : chaque manche gagnée (jeux classiques) et chaque partie gagnée (duels), pour les statistiques de victoires
create table if not exists nous_deux.results (
  id text primary key,
  game_id text not null,
  mode text not null,
  round integer not null default 0,
  winner text,
  loser text,
  draw boolean not null default false,
  detail jsonb,
  at bigint not null
);
create index if not exists results_winner_idx on nous_deux.results (winner);
create index if not exists results_loser_idx on nous_deux.results (loser);
create index if not exists results_game_idx on nous_deux.results (game_id);
alter table nous_deux.results enable row level security;

-- carnet du duo : souvenirs retirés (par l'un des deux, pour les deux)
create table if not exists nous_deux.duo_hidden (
  pair text not null,
  k text not null,
  by_user text not null references nous_deux.users(id) on delete cascade,
  at bigint not null,
  primary key (pair, k)
);
alter table nous_deux.duo_hidden enable row level security;

-- laboratoire A/B : une expérience active par type, groupe attribué de façon stable à chaque joueur
create table if not exists nous_deux.experiments (
  id text primary key,
  name text not null,
  kind text not null,
  b_text text,
  metric text not null,
  status text not null default 'on' check (status in ('on', 'off')),
  created_by text,
  created_at bigint not null,
  ended_at bigint
);
alter table nous_deux.experiments enable row level security;

-- rappels de parties par e-mail (le joueur peut les refuser)
alter table nous_deux.users add column if not exists mail_reminders boolean not null default true;

-- réglages administrables (tailles de plateau autorisées, jeux activés, drapeaux de fonctions…)
create table if not exists nous_deux.settings (
  key text primary key,
  value jsonb not null,
  updated_by text,
  updated_at bigint not null
);
alter table nous_deux.settings enable row level security;

-- ===================== WALLET & LEDGER (partie double, immuable) =====================
-- Montants en centimes de gourde (HTG) ou en pièces (COIN). Un solde ne change JAMAIS directement :
-- uniquement par nous_deux.ledger_post(), qui écrit une opération équilibrée (somme des lignes = 0 par devise),
-- en une seule instruction atomique, idempotente (clé d'idempotence unique), sans jamais rendre négatif un compte joueur.
create table if not exists nous_deux.wallet_accounts (
  id text primary key,                 -- u:<id>:cash | u:<id>:cash_won | u:<id>:cash_reserved | u:<id>:coins_bought | u:<id>:coins_promo | u:<id>:coins_won | platform:… | tournament:<id>:pool
  owner text,                          -- id du joueur, ou null pour un compte de la plateforme
  kind text not null,
  currency text not null check (currency in ('HTG', 'COIN')),
  balance bigint not null default 0,
  allow_negative boolean not null default false,
  created_at bigint not null,
  check (allow_negative or balance >= 0)
);
create index if not exists wallet_accounts_owner_idx on nous_deux.wallet_accounts (owner);
create table if not exists nous_deux.ledger_txns (
  id text primary key,
  kind text not null,                  -- deposit | coin_purchase | entry_fee | entry_refund | prize | commission | conversion | withdrawal | adjustment | promo
  user_id text,
  ref text,                            -- référence externe (paiement, tournoi, retrait)
  memo text,
  idem text unique not null,           -- clé d'idempotence : la même opération n'est jamais écrite deux fois
  created_by text,
  meta jsonb,
  created_at bigint not null
);
create index if not exists ledger_txns_user_idx on nous_deux.ledger_txns (user_id, created_at desc);
create table if not exists nous_deux.ledger_entries (
  id bigserial primary key,
  txn_id text not null references nous_deux.ledger_txns(id),
  account_id text not null references nous_deux.wallet_accounts(id),
  amount bigint not null,
  currency text not null,
  balance_after bigint not null,
  created_at bigint not null
);
create index if not exists ledger_entries_acc_idx on nous_deux.ledger_entries (account_id, id desc);
-- immuable : ni modification ni suppression (une erreur se corrige par une nouvelle écriture d'ajustement)
create or replace rule ledger_entries_no_update as on update to nous_deux.ledger_entries do instead nothing;
create or replace rule ledger_entries_no_delete as on delete to nous_deux.ledger_entries do instead nothing;
create or replace rule ledger_txns_no_update as on update to nous_deux.ledger_txns do instead nothing;
create or replace rule ledger_txns_no_delete as on delete to nous_deux.ledger_txns do instead nothing;

create or replace function nous_deux.ledger_post(p_id text, p_kind text, p_user text, p_ref text, p_memo text, p_idem text, p_by text, p_meta jsonb, p_legs jsonb, p_at bigint)
returns text language plpgsql as $fn$
declare
  leg jsonb; existing text; amt bigint; bal bigint; cur text; s_htg bigint := 0; s_coin bigint := 0;
begin
  -- La contrainte UNIQUE arbitre les requêtes concurrentes : ON CONFLICT attend
  -- la transaction concurrente puis renvoie l'écriture déjà créée sans erreur.
  insert into nous_deux.ledger_txns (id, kind, user_id, ref, memo, idem, created_by, meta, created_at)
    values (p_id, p_kind, p_user, p_ref, p_memo, p_idem, p_by, p_meta, p_at)
    on conflict (idem) do nothing returning id into existing;
  if existing is null then
    select id into existing from nous_deux.ledger_txns where idem = p_idem;
    return existing;
  end if;
  for leg in select * from jsonb_array_elements(p_legs) loop
    if (leg->>'cur') = 'HTG' then s_htg := s_htg + (leg->>'amt')::bigint; else s_coin := s_coin + (leg->>'amt')::bigint; end if;
  end loop;
  if s_htg <> 0 or s_coin <> 0 then raise exception 'LEDGER_UNBALANCED'; end if;
  for leg in select * from jsonb_array_elements(p_legs) loop
    amt := (leg->>'amt')::bigint; cur := leg->>'cur';
    insert into nous_deux.wallet_accounts (id, owner, kind, currency, balance, allow_negative, created_at)
      values (leg->>'acc', nullif(leg->>'owner', ''), leg->>'kind', cur, 0, coalesce((leg->>'neg')::boolean, false), p_at)
      on conflict (id) do nothing;
    update nous_deux.wallet_accounts set balance = balance + amt
      where id = leg->>'acc' and currency = cur and (allow_negative or balance + amt >= 0)
      returning balance into bal;
    if bal is null then raise exception 'INSUFFICIENT_FUNDS:%', leg->>'acc'; end if;
    insert into nous_deux.ledger_entries (txn_id, account_id, amount, currency, balance_after, created_at) values (p_id, leg->>'acc', amt, cur, bal, p_at);
    bal := null;
  end loop;
  return p_id;
end $fn$;

-- paiements MonCash (dépôts) : une ligne par tentative ; le crédit n'a lieu qu'après vérification serveur à serveur
create table if not exists nous_deux.payment_transactions (
  id text primary key,                 -- notre référence, envoyée à MonCash comme orderId (préfixe NDW-)
  user_id text not null references nous_deux.users(id) on delete cascade,
  provider text not null default 'moncash',
  amount bigint not null,              -- centimes demandés
  status text not null check (status in ('PENDING', 'CONFIRMED', 'FAILED', 'EXPIRED', 'REVIEW')),
  provider_txn text unique,            -- transaction_id MonCash : un même paiement ne crédite jamais deux comptes
  paid_amount bigint,
  payer text,
  fail_reason text,
  ledger_txn text,
  created_at bigint not null,
  updated_at bigint not null,
  checked_at bigint
);
create index if not exists payment_tx_user_idx on nous_deux.payment_transactions (user_id, created_at desc);
create index if not exists payment_tx_status_idx on nous_deux.payment_transactions (status, created_at);
-- retraits : REQUESTED → UNDER_REVIEW → APPROVED → PROCESSING → PAID (ou REJECTED, FAILED, CANCELLED, REVERSED)
create table if not exists nous_deux.payout_requests (
  id text primary key,
  user_id text not null references nous_deux.users(id) on delete cascade,
  amount bigint not null,
  phone text not null,
  status text not null,
  provider_txn text,
  reason text,
  reviewed_by text,
  created_at bigint not null,
  updated_at bigint not null
);
-- journal d'audit des actions sensibles (finances, rôles, réglages, tournois)
create table if not exists nous_deux.audit_logs (
  id bigserial primary key,
  actor text,
  action text not null,
  target text,
  detail jsonb,
  at bigint not null
);
create index if not exists audit_logs_at_idx on nous_deux.audit_logs (at desc);
-- alertes antifraude : jamais de blocage automatique, une revue humaine proportionnée
create table if not exists nous_deux.fraud_alerts (
  id text primary key,
  user_id text,
  rule text not null,
  severity text not null check (severity in ('info', 'warning', 'high')),
  detail jsonb,
  status text not null default 'open' check (status in ('open', 'reviewing', 'cleared', 'confirmed')),
  decided_by text,
  decision text,
  created_at bigint not null,
  decided_at bigint
);
create index if not exists fraud_alerts_status_idx on nous_deux.fraud_alerts (status, created_at desc);
-- éligibilité aux fonctions financières (pays déclaré, vérification)
alter table nous_deux.users add column if not exists country text;
alter table nous_deux.users add column if not exists phone text;
alter table nous_deux.users add column if not exists kyc_status text not null default 'none';
alter table nous_deux.users add column if not exists admin_role text;
alter table nous_deux.wallet_accounts enable row level security;
alter table nous_deux.ledger_txns enable row level security;
alter table nous_deux.ledger_entries enable row level security;
alter table nous_deux.payment_transactions enable row level security;
alter table nous_deux.payout_requests enable row level security;
alter table nous_deux.audit_logs enable row level security;
alter table nous_deux.fraud_alerts enable row level security;

-- ===================== TOURNAMENT ARENA =====================
-- états : DRAFT → PUBLISHED → REGISTRATION_OPEN → REGISTRATION_CLOSED → READY → LIVE → COMPLETED
--         (+ PAUSED, CANCELLED, DISPUTED, REFUND_PENDING, REFUNDED)
create table if not exists nous_deux.tournaments (
  id text primary key,
  slug text unique not null,
  name text not null,
  description text,
  image text,                          -- emoji ou couleur d'affiche
  mode text not null,                  -- jeu (tttx, domino…)
  config jsonb not null,               -- réglages du jeu imposés à chaque match
  format text not null check (format in ('single_elim', 'round_robin')),
  min_players integer not null default 2,
  max_players integer not null default 16,
  entry_fee bigint not null default 0, -- centimes HTG (0 = gratuit)
  prize_mode text not null default 'trophy' check (prize_mode in ('trophy', 'coins', 'cash')),
  prize_coins bigint not null default 0,
  prize_sponsor bigint not null default 0,  -- centimes ajoutés par la plateforme ou un partenaire
  prize_split jsonb not null default '[100]'::jsonb,
  commission_pct numeric not null default 15,
  visibility text not null default 'public' check (visibility in ('public', 'private')),
  invite_token text,
  invite_expires bigint,
  manual_approval boolean not null default false,
  reg_open_at bigint not null,
  reg_close_at bigint not null,
  start_at bigint not null,
  end_at bigint,
  timezone text not null default 'America/Port-au-Prince',
  match_minutes integer not null default 60,
  rules text,
  conditions text,
  refund_policy text,
  status text not null default 'DRAFT',
  status_reason text,
  champion text,
  created_by text,
  created_at bigint not null,
  updated_at bigint not null
);
create index if not exists tournaments_status_idx on nous_deux.tournaments (status, start_at);
create table if not exists nous_deux.tournament_participants (
  tournament_id text not null references nous_deux.tournaments(id) on delete cascade,
  user_id text not null references nous_deux.users(id) on delete cascade,
  status text not null,                -- pending_approval | registered | eliminated | withdrawn | disqualified
  seed integer,
  fee_txn text,
  points integer not null default 0,
  wins integer not null default 0,
  losses integer not null default 0,
  draws integer not null default 0,
  rank integer,
  registered_at bigint not null,
  primary key (tournament_id, user_id)
);
create table if not exists nous_deux.tournament_matches (
  id text primary key,
  tournament_id text not null references nous_deux.tournaments(id) on delete cascade,
  round integer not null,
  slot integer not null,
  a text, b text,                      -- joueurs (null = place vide / exempté)
  game_id text,
  status text not null default 'pending',  -- pending | live | done | bye | forfeit
  winner text,
  how text,                            -- jeu | forfait | délai | exempt | arbitrage
  score jsonb,
  deadline bigint,
  created_at bigint not null,
  updated_at bigint not null,
  unique (tournament_id, round, slot)
);
create index if not exists tournament_matches_game_idx on nous_deux.tournament_matches (game_id);
create table if not exists nous_deux.tournament_disputes (
  id text primary key,
  tournament_id text not null references nous_deux.tournaments(id) on delete cascade,
  match_id text,
  by_user text,
  reason text not null,
  status text not null default 'open',
  decision text,
  decided_by text,
  created_at bigint not null,
  decided_at bigint
);
alter table nous_deux.games add column if not exists tournament_id text;
alter table nous_deux.tournaments enable row level security;
alter table nous_deux.tournament_participants enable row level security;
alter table nous_deux.tournament_matches enable row level security;
alter table nous_deux.tournament_disputes enable row level security;

-- ===================== PAIEMENTS v2 : argent réel uniquement, DealPAM → MonCash =====================
-- Cycle : CREATED → PENDING → PROCESSING → SUCCESS | FAILED | EXPIRED | CANCELLED | UNDER_REVIEW (+ REFUND_PENDING, REFUNDED)
alter table nous_deux.payment_transactions add column if not exists idempotency_key text;
alter table nous_deux.payment_transactions add column if not exists gateway text;            -- dealpam | moncash
alter table nous_deux.payment_transactions add column if not exists gateway_id text;         -- identifiant DealPAM
alter table nous_deux.payment_transactions add column if not exists order_id text;           -- référence envoyée à MonCash
alter table nous_deux.payment_transactions add column if not exists currency text not null default 'HTG';
alter table nous_deux.payment_transactions add column if not exists type text not null default 'deposit';
alter table nous_deux.payment_transactions add column if not exists redirect_url text;       -- jamais envoyée telle quelle au navigateur
alter table nous_deux.payment_transactions add column if not exists session_used_at bigint;  -- lien de paiement consommé (usage unique)
alter table nous_deux.payment_transactions add column if not exists initiated_at bigint;
alter table nous_deux.payment_transactions add column if not exists confirmed_at bigint;
alter table nous_deux.payment_transactions add column if not exists expires_at bigint;
alter table nous_deux.payment_transactions add column if not exists check_count integer not null default 0;
alter table nous_deux.payment_transactions add column if not exists source text;
alter table nous_deux.payment_transactions add column if not exists game_ref text;
create unique index if not exists payment_tx_idem_uq on nous_deux.payment_transactions (user_id, idempotency_key) where idempotency_key is not null;
create unique index if not exists payment_tx_gateway_uq on nous_deux.payment_transactions (gateway_id) where gateway_id is not null;
create unique index if not exists payment_tx_order_uq on nous_deux.payment_transactions (order_id) where order_id is not null;
create index if not exists payment_tx_expiry_idx on nous_deux.payment_transactions (status, expires_at);
create table if not exists nous_deux.schema_versions (v text primary key, at timestamptz not null default now());
do $mig$ begin
  perform pg_advisory_xact_lock(72120262);
  if not exists (select 1 from nous_deux.schema_versions where v = 'payments_v2') then
    alter table nous_deux.payment_transactions drop constraint if exists payment_transactions_status_check;
    update nous_deux.payment_transactions set status = 'SUCCESS', confirmed_at = coalesce(confirmed_at, updated_at) where status = 'CONFIRMED';
    update nous_deux.payment_transactions set status = 'UNDER_REVIEW' where status = 'REVIEW';
    update nous_deux.payment_transactions set order_id = id, gateway = 'moncash' where order_id is null;
    alter table nous_deux.payment_transactions add constraint payment_transactions_status_check check (status in ('CREATED','PENDING','PROCESSING','SUCCESS','FAILED','EXPIRED','CANCELLED','REFUND_PENDING','REFUNDED','UNDER_REVIEW'));
    alter table nous_deux.payment_transactions add constraint payment_transactions_currency_check check (currency = 'HTG');
    -- Nous Coins retirés : aucun tournoi en cours ne promet plus de pièces
    update nous_deux.tournaments set prize_mode = 'trophy', prize_coins = 0 where prize_mode = 'coins' and status not in ('COMPLETED','CANCELLED','REFUNDED');
    -- rôles renommés
    update nous_deux.users set admin_role = 'game_admin' where admin_role = 'tournament_manager';
    update nous_deux.users set admin_role = 'finance_admin' where admin_role = 'finance_manager';
    insert into nous_deux.schema_versions (v) values ('payments_v2');
  end if;
end $mig$;
-- chaque changement d'état d'un paiement : ancien, nouveau, quand, source, motif, acteur, identifiant d'événement
create table if not exists nous_deux.payment_events (
  id bigserial primary key,
  payment_id text not null references nous_deux.payment_transactions(id),
  event_id text not null unique,
  from_status text,
  to_status text not null,
  source text not null,                -- nous_deux | dealpam | moncash | admin | cron | webhook
  reason text,
  actor text,
  at bigint not null
);
create index if not exists payment_events_pay_idx on nous_deux.payment_events (payment_id, id);
-- chaque vérification auprès du fournisseur (réussie ou non)
create table if not exists nous_deux.payment_attempts (
  id bigserial primary key,
  payment_id text not null references nous_deux.payment_transactions(id),
  source text not null,
  provider text not null,
  outcome text not null,
  detail jsonb,
  at bigint not null
);
create index if not exists payment_attempts_pay_idx on nous_deux.payment_attempts (payment_id, id);
-- notifications reçues des fournisseurs : traitées une seule fois (identifiant unique)
create table if not exists nous_deux.payment_provider_events (
  id text primary key,                 -- notificationId DealPAM
  provider text not null,
  payment_id text,
  signature_ok boolean not null,
  payload jsonb,
  result text,
  received_at bigint not null,
  processed_at bigint
);
-- réconciliations
create table if not exists nous_deux.payment_reconciliation_logs (
  id bigserial primary key,
  by_user text,
  checked integer not null,
  fixed integer not null,
  errors integer not null,
  ok boolean not null,
  detail jsonb,
  at bigint not null
);
-- clés d'idempotence des requêtes sensibles (dépôts, mises)
create table if not exists nous_deux.idempotency_records (
  key text primary key,                -- user:scope:clé
  user_id text not null,
  scope text not null,
  result jsonb,
  created_at bigint not null
);
-- ===================== MISES RÉELLES ENTRE JOUEURS =====================
alter table nous_deux.games add column if not exists money boolean not null default false;
alter table nous_deux.games add column if not exists stake bigint;              -- centimes, fixés par le serveur à la création
alter table nous_deux.games add column if not exists commission_bp integer;     -- taux figé à la création (points de base)
create table if not exists nous_deux.game_stakes (
  game_id text not null references nous_deux.games(id) on delete restrict,
  user_id text not null references nous_deux.users(id) on delete restrict,
  amount bigint not null check (amount > 0),
  status text not null check (status in ('RESERVED','SETTLED','REFUNDED')),
  reserve_txn text not null,
  release_txn text,
  accepted_terms jsonb not null,
  created_at bigint not null,
  updated_at bigint not null,
  primary key (game_id, user_id)
);
create table if not exists nous_deux.game_settlements (
  game_id text primary key references nous_deux.games(id) on delete restrict,
  outcome text not null,               -- win | draw | cancelled
  pot bigint not null,
  commission_bp integer not null,
  commission bigint not null,
  winners jsonb not null,              -- [{ userId, gross, net }]
  ledger_txn text,
  reason text,
  created_at bigint not null
);
-- taux de commission historisés : jamais recalculés sur le passé
create table if not exists nous_deux.commission_rates (
  id bigserial primary key,
  scope text not null,                 -- default | game:<mode> | competition:<kind>
  rate_bp integer not null check (rate_bp between 0 and 5000),
  effective_at bigint not null,
  note text,
  created_by text,
  created_at bigint not null
);
create index if not exists commission_rates_scope_idx on nous_deux.commission_rates (scope, effective_at desc);
-- Valeur initiale dédiée aux tournois : 10 % si aucun taux tournoi n'a encore été configuré.
-- Le taux global (par défaut) reste indépendant et ne s'ajoute jamais à celui du tournoi.
insert into nous_deux.commission_rates (scope, rate_bp, effective_at, note, created_by, created_at)
select 'competition:tournament', 1000, 0, 'Taux initial des tournois : 10 %, prélevé une seule fois sur le gain brut.', 'system', 0
where not exists (select 1 from nous_deux.commission_rates where scope = 'competition:tournament');
-- journal d'audit protégé : aucune modification ni suppression
create or replace rule audit_logs_no_update as on update to nous_deux.audit_logs do instead nothing;
create or replace rule audit_logs_no_delete as on delete to nous_deux.audit_logs do instead nothing;
create or replace rule payment_events_no_update as on update to nous_deux.payment_events do instead nothing;
create or replace rule payment_events_no_delete as on delete to nous_deux.payment_events do instead nothing;
alter table nous_deux.payment_events enable row level security;
alter table nous_deux.payment_attempts enable row level security;
alter table nous_deux.payment_provider_events enable row level security;
alter table nous_deux.payment_reconciliation_logs enable row level security;
alter table nous_deux.idempotency_records enable row level security;
alter table nous_deux.game_stakes enable row level security;
alter table nous_deux.game_settlements enable row level security;
alter table nous_deux.commission_rates enable row level security;
alter table nous_deux.schema_versions enable row level security;

-- Crédit d'un dépôt confirmé : UNE transaction SQL (verrou de ligne, contrôles, écriture comptable, statut, événement).
-- Si une étape échoue, rien n'est écrit. Rappel idempotent : renvoie l'écriture déjà faite.
create or replace function nous_deux.payment_credit(p_id text, p_txn text, p_paid bigint, p_payer text, p_source text, p_reason text, p_actor text, p_ledger_id text, p_event_id text, p_at bigint)
returns text language plpgsql as $fn$
declare r record; t text;
begin
  select * into r from nous_deux.payment_transactions where id = p_id for update;
  if not found then raise exception 'PAYMENT_NOT_FOUND'; end if;
  if r.status = 'SUCCESS' then
    if r.provider_txn is distinct from p_txn then raise exception 'PAYMENT_ALREADY_SUCCESS_OTHER_REF'; end if;
    return r.ledger_txn;
  end if;
  if r.status in ('REFUND_PENDING', 'REFUNDED') then raise exception 'PAYMENT_STATE:%', r.status; end if;
  if r.currency <> 'HTG' then raise exception 'PAYMENT_CURRENCY'; end if;
  if p_paid is distinct from r.amount then raise exception 'PAYMENT_AMOUNT_MISMATCH'; end if;
  if p_txn is null or exists (select 1 from nous_deux.payment_transactions where provider_txn = p_txn and id <> p_id) then raise exception 'PROVIDER_REF_REUSED'; end if;
  t := nous_deux.ledger_post(p_ledger_id, 'deposit', r.user_id, r.id, 'Dépôt MonCash', 'deposit:' || r.id, p_actor,
        jsonb_build_object('provider_txn', p_txn, 'gateway', r.gateway, 'gateway_id', r.gateway_id),
        jsonb_build_array(
          jsonb_build_object('acc', 'platform:moncash', 'owner', '', 'kind', 'moncash', 'cur', 'HTG', 'neg', true, 'amt', -r.amount),
          jsonb_build_object('acc', 'u:' || r.user_id || ':cash', 'owner', r.user_id, 'kind', 'cash', 'cur', 'HTG', 'amt', r.amount)), p_at);
  update nous_deux.payment_transactions set status = 'SUCCESS', provider_txn = p_txn, paid_amount = p_paid, payer = p_payer,
    confirmed_at = p_at, ledger_txn = t, fail_reason = null, updated_at = p_at, checked_at = p_at where id = p_id;
  insert into nous_deux.payment_events (payment_id, event_id, from_status, to_status, source, reason, actor, at)
    values (p_id, p_event_id, r.status, 'SUCCESS', p_source, p_reason, p_actor, p_at);
  return t;
end $fn$;

-- activation des parties avec mise (décision du propriétaire, déc. 2026) : appliquée une seule fois ;
-- le marqueur empêche de rallumer ensuite si l'admin les coupe
with once as (
  insert into nous_deux.settings (key, value, updated_by, updated_at) values ('_once.stakes_on_202612', 'true'::jsonb, 'system', 0)
  on conflict (key) do nothing returning 1)
insert into nous_deux.settings (key, value, updated_by, updated_at)
select 'finance.stakesEnabled', 'true'::jsonb, 'system', (extract(epoch from now()) * 1000)::bigint from once
on conflict (key) do update set value = 'true'::jsonb, updated_by = 'system', updated_at = excluded.updated_at;
-- Programme de parrainage : récompenses séparées du wallet de jeu.
create table if not exists nous_deux.referral_codes (
 user_id text primary key references nous_deux.users(id) on delete cascade,
 code text not null unique, created_at bigint not null
);
create table if not exists nous_deux.referrals (
 id text primary key, referrer_id text not null references nous_deux.users(id),
 referred_id text not null unique references nous_deux.users(id), code text not null,
 status text not null default 'pending' check (status in ('pending','validated','rejected')),
 net_contribution_htg numeric(14,2), points_awarded bigint not null default 0,
 validated_at bigint, validated_by text, rules_snapshot jsonb, created_at bigint not null
);
alter table nous_deux.referrals add column if not exists evidence_ref text;
alter table nous_deux.payout_requests add column if not exists referral_amount bigint not null default 0;
create index if not exists referrals_referrer_idx on nous_deux.referrals(referrer_id,created_at desc);
create table if not exists nous_deux.referral_point_events (
 id text primary key, user_id text not null references nous_deux.users(id),
 kind text not null check (kind in ('award','conversion','adjustment')),
 points bigint not null check (points > 0), amount_htg bigint,
 referral_id text references nous_deux.referrals(id), created_at bigint not null
);
create unique index if not exists referral_award_once_idx on nous_deux.referral_point_events(referral_id) where kind='award';
alter table nous_deux.referral_codes enable row level security;
alter table nous_deux.referrals enable row level security;
alter table nous_deux.referral_point_events enable row level security;
`;

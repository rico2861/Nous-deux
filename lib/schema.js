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
alter table nous_deux.users add column if not exists role text not null default 'user';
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
  created_at bigint not null,
  read_at bigint
);
create index if not exists notifications_unread_idx on nous_deux.notifications (user_id, created_at desc) where read_at is null;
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
`;

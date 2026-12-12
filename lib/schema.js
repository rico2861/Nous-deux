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
`;

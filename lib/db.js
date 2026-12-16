// Base de données : Postgres Supabase en production, PGlite (Postgres en mémoire) en local sans DATABASE_URL.
// Les tables sont créées automatiquement au premier appel : aucune manipulation dans Supabase.
import pg from 'pg';
import { SCHEMA_SQL, MIGRATIONS_SQL } from './schema.js';

pg.types.setTypeParser(20, v => Number(v)); // bigint -> nombre (dates en millisecondes)

let client = null;
let ready = null;

async function connect() {
  const url = process.env.DATABASE_URL;
  if (url) {
    const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
    const pool = new pg.Pool({
      connectionString: url,
      ssl: local ? false : { rejectUnauthorized: false },
      max: Number(process.env.DB_POOL_MAX || 3), // petit pool : chaque fonction Vercel a le sien
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 10_000,
    });
    pool.on('error', e => { import('./logs.js').then(m => m.logError({ level: 'warning', err: e, path: '/interne/base' })).catch(() => {}); });
    return {
      query: (text, params) => pool.query(text, params),
      exec: text => pool.query(text),
      transaction: async fn => {
        const client = await pool.connect();
        try {
          await client.query('begin');
          const result = await fn({ query: (text, params) => client.query(text, params) });
          await client.query('commit');
          return result;
        } catch (error) {
          try { await client.query('rollback'); } catch {}
          throw error;
        } finally {
          client.release();
        }
      },
    };
  }
  if (process.env.VERCEL) throw new Error('DATABASE_URL manquant : ajoute la connexion Supabase dans les variables Vercel.');
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite({ parsers: { 20: v => Number(v) } });
  return {
    query: (text, params) => db.query(text, params),
    exec: text => db.exec(text),
    transaction: fn => db.transaction(tx => fn({ query: (text, params) => tx.query(text, params) })),
  };
}

// Connexion + création des tables, une seule fois par instance.
export function db() {
  if (!ready) {
    ready = (async () => {
      client = await connect();
      const r = await client.query(`select to_regclass('nous_deux.rate_limits') as t`);
      if (!r.rows[0].t) {
        // verrou : si plusieurs instances démarrent en même temps, une seule crée les tables
        await client.exec(`begin; select pg_advisory_xact_lock(72120261); ${SCHEMA_SQL} commit;`);
      }
      await client.exec(MIGRATIONS_SQL);
      return client;
    })().catch(e => { ready = null; throw e; });
  }
  return ready;
}

export async function transaction(fn) {
  const c = await db();
  return c.transaction(fn);
}
export async function q(text, params = [], executor = null) {
  return (executor || await db()).query(text, params);
}
export async function one(text, params, executor = null) {
  return (await q(text, params, executor)).rows[0] || null;
}
export async function all(text, params, executor = null) {
  return (await q(text, params, executor)).rows;
}

// Limite d'essais : compteur avec fenêtre glissante, partagé entre toutes les instances.
export async function hit(key, seconds) {
  const r = await one(
    `insert into nous_deux.rate_limits (key, count, expires_at) values ($1, 1, $2)
     on conflict (key) do update set
       count = case when nous_deux.rate_limits.expires_at < $3 then 1 else nous_deux.rate_limits.count + 1 end,
       expires_at = case when nous_deux.rate_limits.expires_at < $3 then $2 else nous_deux.rate_limits.expires_at end
     returning count`,
    [key, Date.now() + seconds * 1000, Date.now()],
  );
  // de temps en temps, on efface les compteurs et les liens expirés (la table ne grossit pas sans fin)
  if (Math.random() < 0.02) {
    const t = Date.now();
    q('delete from nous_deux.rate_limits where expires_at < $1', [t]).catch(() => {});
    q('delete from nous_deux.tokens where expires_at < $1', [t]).catch(() => {});
  }
  return r.count;
}

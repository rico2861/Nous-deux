// Comptes : mots de passe bcrypt, session dans un cookie httpOnly signé (JWT).
import { SignJWT, jwtVerify } from 'jose';
import { one } from './db.js';

const COOKIE = 'nd_session';
const MAX_AGE = 7 * 24 * 3600;

function secret() {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 32) {
    if (process.env.VERCEL) throw new Error('JWT_SECRET manquant ou trop court (32 caractères minimum).');
    return new TextEncoder().encode('dev-secret-local-uniquement-ne-pas-utiliser-en-prod');
  }
  return new TextEncoder().encode(s);
}

export const adminEmail = () => (process.env.ADMIN_EMAIL || '').trim().toLowerCase();

// Un seul administrateur : le compte dont l'email est ADMIN_EMAIL, et seulement une fois cet email confirmé.
export const roleOf = u => (u && adminEmail() && u.email === adminEmail() && u.verified ? 'admin' : 'user');

export function publicUser(u) {
  return { id: u.id, prenom: u.prenom, nom: u.nom, email: u.email, city: u.city || '', verified: !!u.verified, role: roleOf(u), createdAt: u.createdAt };
}

export async function setSession(req, res, userId) {
  const jwt = await new SignJWT({ sub: userId }).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime(`${MAX_AGE}s`).sign(secret());
  res.setHeader('Set-Cookie', `${COOKIE}=${jwt}; HttpOnly; Path=/; Max-Age=${MAX_AGE}; SameSite=Lax${isHttps(req) ? '; Secure' : ''}`);
}

export function clearSession(req, res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax${isHttps(req) ? '; Secure' : ''}`);
}

function isHttps(req) { return (req.headers['x-forwarded-proto'] || '').includes('https') || !!process.env.VERCEL; }

function readCookie(req, name) {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) { const [k, ...v] = part.trim().split('='); if (k === name) return v.join('='); }
  return null;
}

// ligne SQL -> objet utilisateur
export const toUser = r => r && { id: r.id, prenom: r.prenom, nom: r.nom, email: r.email, city: r.city, hash: r.hash, verified: r.verified, createdAt: r.created_at, pwAt: r.pw_at };
export async function getUser(id) { return toUser(await one('select * from nous_deux.users where id = $1', [id])); }

export async function currentUser(req) {
  const tok = readCookie(req, COOKIE);
  if (!tok) return null;
  try {
    const { payload } = await jwtVerify(tok, secret());
    const u = await getUser(payload.sub);
    if (!u) return null;
    // une session émise avant un changement de mot de passe n'est plus valable
    if (u.pwAt && payload.iat * 1000 < u.pwAt - 1000) return null;
    return u;
  } catch { return null; }
}

// Comptes : mots de passe bcrypt, session dans un cookie httpOnly signé (JWT).
import { SignJWT, jwtVerify } from 'jose';
import { one } from './db.js';

const COOKIE = 'nd_session';
const LONG = 30 * 24 * 3600; // « Se souvenir de moi »
const SHORT = 12 * 3600;     // sinon : session effacée à la fermeture du navigateur

function secret() {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 32) {
    if (process.env.VERCEL) throw new Error('JWT_SECRET manquant ou trop court (32 caractères minimum).');
    return new TextEncoder().encode('dev-secret-local-uniquement-ne-pas-utiliser-en-prod');
  }
  return new TextEncoder().encode(s);
}

export const adminEmail = () => (process.env.ADMIN_EMAIL || '').trim().toLowerCase();

export const adminConfigured = () => !!adminEmail() && (process.env.ADMIN_PASSWORD || '').length >= 10;

// Rôle vérifié côté serveur : « admin » seulement pour le compte administrateur dédié
// (rôle enregistré en base ET email égal à ADMIN_EMAIL). Tous les autres comptes sont « user ».
export const roleOf = u => (u && u.role === 'admin' && adminConfigured() && u.email === adminEmail() ? 'admin' : 'user');

export function publicUser(u) {
  return { id: u.id, pseudo: u.pseudo, prenom: u.prenom, nom: u.nom, email: u.email, city: u.city || '', role: roleOf(u), adult: !!u.adultAt, createdAt: u.createdAt, gender: u.gender || null, consentPerso: u.consentPerso !== false, consentAdmin: !!u.consentAdmin, profilePrompts: u.profilePrompts !== false };
}

export async function setSession(req, res, userId, remember = false) {
  const life = remember ? LONG : SHORT;
  const jwt = await new SignJWT({ sub: userId }).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime(`${life}s`).sign(secret());
  // sans « Se souvenir de moi », pas de Max-Age : le navigateur oublie la session à sa fermeture
  res.setHeader('Set-Cookie', `${COOKIE}=${jwt}; HttpOnly; Path=/;${remember ? ` Max-Age=${LONG};` : ''} SameSite=Lax${isHttps(req) ? '; Secure' : ''}`);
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
export const toUser = r => r && { id: r.id, prenom: r.prenom, nom: r.nom, email: r.email, city: r.city, hash: r.hash, verified: r.verified, role: r.role, pseudo: r.pseudo, adultAt: r.adult_at, bannedAt: r.banned_at, banReason: r.ban_reason, createdAt: r.created_at, pwAt: r.pw_at, gender: r.gender || null, seenAt: Number(r.seen_at || 0), consentPerso: r.consent_perso !== false, consentAdmin: !!r.consent_admin, profilePrompts: r.profile_prompts !== false, mailReminders: r.mail_reminders !== false, country: r.country || null, phone: r.phone || null, kycStatus: r.kyc_status || 'none', adminRole: r.admin_role || null };
export async function getUser(id) { return toUser(await one('select * from nous_deux.users where id = $1', [id])); }

export async function currentUser(req) {
  const tok = readCookie(req, COOKIE);
  if (!tok) return null;
  try {
    const { payload } = await jwtVerify(tok, secret());
    const u = await getUser(payload.sub);
    if (!u) return null;
    if (u.bannedAt) return null; // compte suspendu : toutes ses sessions tombent immédiatement
    // une session émise avant un changement de mot de passe n'est plus valable
    if (u.pwAt && payload.iat * 1000 < u.pwAt - 1000) return null;
    return u;
  } catch { return null; }
}

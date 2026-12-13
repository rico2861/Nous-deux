// Stockage des photos : Cloudflare R2 (compatible S3), en privé.
// Les images ne sont jamais publiques : on les lit via un lien signé valable 5 minutes,
// donné seulement aux joueurs de la partie (et à l'administrateur).
import { AwsClient } from 'aws4fetch';

const env = k => String(process.env[k] ?? '').trim().replace(/^(["'])(.*)\1$/, '$2').trim();
const mem = new Map(); // repli local (tests / dev sans R2)
let client = null;

export const storageReady = () => !!(env('R2_ACCESS_KEY_ID') && env('R2_SECRET_ACCESS_KEY') && (env('R2_ENDPOINT') || env('R2_ACCOUNT_ID')) && bucket());
const bucket = () => env('R2_MEDIA_BUCKET') || env('R2_BUCKET_NAME');
const endpoint = () => (env('R2_ENDPOINT') || `https://${env('R2_ACCOUNT_ID')}.r2.cloudflarestorage.com`).replace(/\/$/, '');
// préfixe propre à l'application : rien ne se mélange avec les autres projets du même compartiment
export const PREFIX = (env('R2_PREFIX') || 'nous-deux') + '/';

function aws() {
  if (!client) client = new AwsClient({ accessKeyId: env('R2_ACCESS_KEY_ID'), secretAccessKey: env('R2_SECRET_ACCESS_KEY'), service: 's3', region: 'auto' });
  return client;
}
const objectUrl = key => `${endpoint()}/${bucket()}/${key.split('/').map(encodeURIComponent).join('/')}`;

export async function putObject(key, bytes, mime) {
  if (!storageReady()) {
    if (process.env.VERCEL) throw new Error('Stockage R2 non configuré');
    mem.set(key, { bytes, mime }); return;
  }
  const r = await aws().fetch(objectUrl(key), { method: 'PUT', body: bytes, headers: { 'content-type': mime, 'cache-control': 'private, max-age=0' } });
  if (!r.ok) throw new Error('Envoi R2 refusé (' + r.status + ')');
}

// lecture directe par le serveur (plan B quand le lien signé ne se charge pas dans le navigateur)
export async function getObject(key) {
  if (!storageReady()) return mem.get(key) || null;
  const r = await aws().fetch(objectUrl(key), { method: 'GET' });
  if (!r.ok) return null;
  return { bytes: Buffer.from(await r.arrayBuffer()), mime: r.headers.get('content-type') || 'image/jpeg' };
}

export async function deleteObject(key) {
  if (!storageReady()) { mem.delete(key); return; }
  await aws().fetch(objectUrl(key), { method: 'DELETE' }).catch(() => {});
}

// Lien de lecture signé, temporaire. En local sans R2 : null (l'API renvoie l'image elle-même).
export async function signedUrl(key, seconds = 300) {
  if (!storageReady()) return null;
  const u = new URL(objectUrl(key));
  u.searchParams.set('X-Amz-Expires', String(seconds));
  const signed = await aws().sign(new Request(u, { method: 'GET' }), { aws: { signQuery: true } });
  return signed.url;
}
export const localObject = key => mem.get(key) || null;

// Vérifie les premiers octets : on n'accepte que de vraies images JPEG, PNG ou WebP.
export function sniff(bytes) {
  const b = bytes;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return null;
}

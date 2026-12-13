// Rejoue de vraies parties dans un navigateur (Playwright, Python) : npm run e2e   ou   npm run e2e -- rps know
// Le serveur est redémarré tous les 3 scripts (limite de 10 inscriptions par heure et par adresse).
import { spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const dir = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(dir, '../..');
const ALL = ['live', 'rps', 'know', 'never', 'wyr', 'who', 'truth', 'avhot', 'more', 'boards', 'soc', 'res', 'un'];
const list = process.argv.slice(2).length ? process.argv.slice(2) : ALL;
fs.mkdirSync(path.join(dir, 'shots/soc'), { recursive: true }); fs.mkdirSync(path.join(dir, 'shots/res'), { recursive: true });
if (!fs.existsSync(path.join(root, 'dist/index.html'))) spawnSync('npx', ['vite', 'build'], { cwd: root, stdio: 'inherit' });
const wait = ms => new Promise(r => setTimeout(r, ms));
let srv = null, failed = [];
async function start() { if (srv) srv.kill(); srv = spawn(process.execPath, [path.join(dir, 'server.mjs')], { cwd: root, stdio: ['ignore', 'pipe', 'inherit'] }); await new Promise(r => srv.stdout.once('data', r)); }
for (let i = 0; i < list.length; i++) {
  if (i % 3 === 0) await start();
  const t = Date.now();
  const r = spawnSync('python3', [path.join(dir, list[i] + '.py')], { cwd: root, encoding: 'utf8', timeout: 300000 });
  const out = (r.stdout || '') + (r.stderr || '');
  const ok = r.status === 0 && /erreurs \[\]/.test(out);
  console.log(`${ok ? '✓' : '✗'} ${list[i]} (${Math.round((Date.now() - t) / 1000)} s)`);
  if (!ok) { failed.push(list[i]); console.log(out.split('\n').filter(l => !/agent-proxy|googleapis/.test(l)).slice(-12).join('\n')); }
  await wait(300);
}
srv?.kill();
console.log(failed.length ? `\n${failed.length} échec(s) : ${failed.join(', ')}` : `\nTout est passé (${list.length} scripts).`);
process.exit(failed.length ? 1 : 0);

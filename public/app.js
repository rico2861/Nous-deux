// Nous deux : interface. Parle à l'API /api, rafraîchit les parties en direct toutes les 1,5 s.
import { MODES, MODE, range, itemOf, pickQs, labelOf as labelRaw, compute, titleFor } from './content.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const st = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } } };
const COLORS = ['#ff6f5e', '#2f6b4f', '#c98a00', '#4a6fa5', '#a0527a', '#3a8f8a', '#8a6d3b', '#6b5ca5'];
const color = id => COLORS[[...String(id)].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];
const initial = n => esc((n || '?').trim().charAt(0).toUpperCase());
const greet = () => { const h = new Date().getHours(); return h < 12 ? 'Bonjour' : h < 18 ? 'Bon après-midi' : 'Bonsoir'; };

/* ---------- API ---------- */
async function api(path, body, method) {
  const r = await fetch('/api' + path, {
    method: method || (body ? 'POST' : 'GET'), credentials: 'same-origin',
    headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined,
  });
  let d = {}; try { d = await r.json(); } catch { }
  if (!r.ok) throw Object.assign(new Error(d.error || 'Problème de connexion.'), { status: r.status });
  return d;
}
function net(state, txt) { $('#netdot').className = 'dot ' + (state || ''); $('#nettxt').textContent = txt; }
function toast(t, ok = true) { const d = document.createElement('div'); d.className = 'toast' + (ok ? '' : ' bad'); d.setAttribute('role', 'status'); d.textContent = t; document.body.appendChild(d); requestAnimationFrame(() => d.classList.add('in')); setTimeout(() => { d.classList.remove('in'); setTimeout(() => d.remove(), 400); }, 3000); }
function show(s) { document.querySelectorAll('.screen').forEach(x => x.classList.toggle('on', x.id === 's-' + s)); $('main').classList.toggle('wide', s === 'admin'); window.scrollTo(0, 0); }
function setUrl(q) { try { history.replaceState(null, '', location.pathname + (q || '')); } catch { } }

/* ---------- état ---------- */
let me = null, G = null, players = [], analysis = null, flags = {}, viewIdx = 0, temp = null, pending = {}, pollT = null, aiBusy = false, aiErr = '';
const params = new URLSearchParams(location.search);
const normId = v => { v = String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (v.startsWith('ND')) v = v.slice(2); return v.length === 5 ? 'ND-' + v : null; };
let inviteId = normId(params.get('game') || location.hash.slice(1));
const resetToken = params.get('reset');

/* ================= COMPTES ================= */
let tab = 'login';
const pwField = (id, ph, ac) => `<div class="pw"><input class="field" id="${id}" type="password" maxlength="128" placeholder="${ph}" autocomplete="${ac}"><button type="button" class="eye" data-eye="${id}" aria-label="Afficher le mot de passe">Voir</button></div>`;
function strength(p) { let s = 0; if (p.length >= 8) s++; if (p.length >= 12) s++; if (/[A-Z]/.test(p) && /[a-z]/.test(p)) s++; if (/\d/.test(p)) s++; if (/[^A-Za-z0-9]/.test(p)) s++; return Math.min(4, s); }

function authView(t) {
  tab = t || tab; $('#authErr').textContent = '';
  document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tab === tab));
  $('.tabs2').hidden = tab === 'reset' || tab === 'profile';
  const B = $('#authBody');
  if (tab === 'register') B.innerHTML = `<form id="fReg" novalidate>
    <div class="two"><div><label class="lbl" for="rPre">Prénom</label><input class="field" id="rPre" maxlength="30" autocomplete="given-name" placeholder="Sarah"></div><div><label class="lbl" for="rNom">Nom</label><input class="field" id="rNom" maxlength="40" autocomplete="family-name" placeholder="Joseph"></div></div>
    <label class="lbl" for="rMail">Email</label><input class="field" id="rMail" type="email" maxlength="200" autocomplete="email" placeholder="sarah@exemple.com">
    <label class="lbl" for="rPw" style="margin-top:12px">Mot de passe</label>${pwField('rPw', 'Au moins 8 caractères', 'new-password')}
    <div class="meter" aria-hidden="true"><i id="meter"></i></div><p class="small" id="meterTxt" style="margin:2px 0 10px">&nbsp;</p>
    <label class="lbl" for="rPw2">Confirme le mot de passe</label>${pwField('rPw2', 'Encore une fois', 'new-password')}
    <label class="lbl" for="rCity" style="margin-top:12px">Ville (facultatif)</label><input class="field" id="rCity" maxlength="40" placeholder="Port-au-Prince">
    <label class="chk"><input type="checkbox" id="rOk"><span>J'accepte que mes réponses soient visibles par les joueurs de mes parties et par l'administrateur du site.</span></label>
    <button style="width:100%">Créer mon compte</button></form>`;
  else if (tab === 'forgot') B.innerHTML = `<form id="fForgot" novalidate><p style="margin:0 0 12px">Écris ton email : on t'envoie un lien pour choisir un nouveau mot de passe.</p>
    <label class="lbl" for="fMail">Email</label><input class="field" id="fMail" type="email" maxlength="200" autocomplete="email">
    <button style="width:100%;margin-top:14px">Recevoir le lien</button><button type="button" class="link" data-tab2="login" style="margin-top:8px">Retour à la connexion</button></form>`;
  else if (tab === 'reset') B.innerHTML = `<form id="fReset" novalidate><p style="margin:0 0 12px">Choisis ton nouveau mot de passe.</p>
    <label class="lbl" for="nPw">Nouveau mot de passe</label>${pwField('nPw', 'Au moins 8 caractères', 'new-password')}
    <label class="lbl" for="nPw2" style="margin-top:10px">Confirme</label>${pwField('nPw2', 'Encore une fois', 'new-password')}
    <button style="width:100%;margin-top:14px">Enregistrer</button></form>`;
  else if (tab === 'profile') B.innerHTML = `<form id="fProf" novalidate><h2 style="font-size:34px;margin-bottom:12px">Mon profil</h2><div class="two"><div><label class="lbl" for="pPre">Prénom</label><input class="field" id="pPre" maxlength="30" value="${esc(me.prenom)}"></div><div><label class="lbl" for="pNom">Nom</label><input class="field" id="pNom" maxlength="40" value="${esc(me.nom)}"></div></div><label class="lbl" for="pCity">Ville</label><input class="field" id="pCity" maxlength="40" value="${esc(me.city)}"><p class="small">Email : ${esc(me.email)}</p><div class="row" style="margin-top:14px"><button>Enregistrer</button><button type="button" class="alt" id="pBack">Retour</button></div></form>`;
  else B.innerHTML = `<form id="fLog" novalidate><p class="welcome">${greet()}, content de te revoir.</p>
    <label class="lbl" for="lMail">Email</label><input class="field" id="lMail" type="email" maxlength="200" autocomplete="email" value="${esc(st.get('nd-email', ''))}">
    <label class="lbl" for="lPw" style="margin-top:12px">Mot de passe</label>${pwField('lPw', 'Ton mot de passe', 'current-password')}
    <button style="width:100%;margin-top:14px">Se connecter</button><button type="button" class="link" data-tab2="forgot" style="margin-top:8px">Mot de passe oublié ?</button></form>`;
  const f = [...B.querySelectorAll('input')].find(i => !i.value); if (f) setTimeout(() => f.focus(), 50);
}
document.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => authView(b.dataset.tab)));
$('#authBody').addEventListener('click', e => {
  const t = e.target.closest('[data-tab2]'); if (t) authView(t.dataset.tab2);
  const ey = e.target.closest('[data-eye]'); if (ey) { const i = $('#' + ey.dataset.eye); i.type = i.type === 'password' ? 'text' : 'password'; ey.textContent = i.type === 'password' ? 'Voir' : 'Cacher'; }
  if (e.target.id === 'pBack') show('home');
});
$('#authBody').addEventListener('input', e => {
  if (e.target.id !== 'rPw') return;
  const s = strength(e.target.value);
  $('#meter').style.width = (s * 25) + '%'; $('#meter').style.background = ['#e5484d', '#e5484d', '#f5a524', '#3cb371', '#2f6b4f'][s];
  $('#meterTxt').textContent = e.target.value ? ['Trop faible', 'Faible', 'Correct', 'Solide', 'Excellent'][s] : ' ';
});
$('#authBody').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = e.target.querySelector('button:not([type])'), label = btn.textContent;
  const err = m => { $('#authErr').textContent = m; btn.disabled = false; btn.textContent = label; };
  btn.disabled = true; btn.textContent = 'Un instant…';
  try {
    if (e.target.id === 'fReg') {
      const b = { prenom: $('#rPre').value.trim(), nom: $('#rNom').value.trim(), email: $('#rMail').value.trim(), password: $('#rPw').value, city: $('#rCity').value.trim(), consent: $('#rOk').checked };
      if (!b.prenom || !b.nom) return err('Écris ton prénom et ton nom.');
      if (!/^\S+@\S+\.\S+$/.test(b.email)) return err('Écris un email valide.');
      if (b.password.length < 8) return err('Le mot de passe doit faire au moins 8 caractères.');
      if (b.password !== $('#rPw2').value) return err('Les deux mots de passe ne sont pas identiques.');
      if (!b.consent) return err('Coche la case pour continuer.');
      const d = await api('/auth/register', b); st.set('nd-email', b.email);
      me = d.user; burst(50); toast(d.mailed ? 'Bienvenue ' + me.prenom + ' ! Un email de confirmation t\'attend.' : 'Bienvenue ' + me.prenom + ' !'); afterLogin();
    } else if (e.target.id === 'fLog') {
      const email = $('#lMail').value.trim(), password = $('#lPw').value;
      if (!email || !password) return err('Écris ton email et ton mot de passe.');
      const d = await api('/auth/login', { email, password }); st.set('nd-email', email);
      me = d.user; toast(me.role === 'admin' ? 'Connecté en administrateur' : greet() + ' ' + me.prenom); afterLogin();
    } else if (e.target.id === 'fForgot') {
      await api('/auth/forgot', { email: $('#fMail').value.trim() });
      btn.textContent = label; btn.disabled = false; $('#authErr').textContent = '';
      toast('Si un compte existe avec cet email, le lien vient d\'être envoyé.'); authView('login');
    } else if (e.target.id === 'fReset') {
      const pw = $('#nPw').value; if (pw.length < 8) return err('Au moins 8 caractères.'); if (pw !== $('#nPw2').value) return err('Les deux mots de passe ne sont pas identiques.');
      const d = await api('/auth/reset', { token: resetToken, password: pw }); setUrl('');
      me = d.user; toast('Mot de passe changé'); afterLogin();
    } else if (e.target.id === 'fProf') {
      const d = await api('/profile', { prenom: $('#pPre').value.trim(), nom: $('#pNom').value.trim(), city: $('#pCity').value.trim() }, 'PATCH');
      me = d.user; toast('Profil enregistré'); afterLogin();
    }
  } catch (x) { err(x.message); }
});

async function logout() { stopPoll(); try { await api('/auth/logout', {}); } catch { } me = null; G = null; $('#acct').hidden = true; $('#adminBtn').hidden = true; setUrl(''); authView('login'); show('auth'); toast('À bientôt'); }
$('#acct').addEventListener('click', logout);
$('#editProfile').addEventListener('click', () => { $('#invBanner').innerHTML = ''; authView('profile'); show('auth'); });

function afterLogin() {
  $('#hello').textContent = greet() + ' ' + me.prenom;
  $('#meAv').textContent = me.prenom.charAt(0).toUpperCase(); $('#meAv').style.background = color(me.id);
  $('#acct').hidden = false; $('#adminBtn').hidden = me.role !== 'admin';
  $('#verifyBox').innerHTML = me.verified ? '' : `<div class="box setup"><b>Confirme ton email</b><p class="small" style="margin:4px 0 10px">Un lien a été envoyé à ${esc(me.email)}. Il te permet de recevoir tes invitations et tes résultats.</p><button class="alt" id="resend">Renvoyer l'email</button></div>`;
  loadMine();
  if (inviteId) { const id = inviteId; inviteId = null; joinGame(id); } else show('home');
}
$('#verifyBox').addEventListener('click', async e => { if (e.target.id !== 'resend') return; try { await api('/auth/resend', {}); toast('Email envoyé'); } catch (x) { toast(x.message, false); } });

async function loadMine() {
  try {
    const { games } = await api('/games/mine');
    $('#mine').innerHTML = games.length ? `<h2 class="sect" style="margin-top:8px">Mes parties</h2><div class="mine">${games.slice(0, 6).map(x => `<button data-open="${esc(x.id)}"><span>${esc(MODE[x.mode].t)}</span><small>${esc(x.id)} · ${new Date(x.at).toLocaleDateString('fr-FR')}</small></button>`).join('')}</div>` : '';
  } catch { }
}
$('#mine').addEventListener('click', e => { const b = e.target.closest('[data-open]'); if (b) joinGame(b.dataset.open); });

/* ================= ACCUEIL ================= */
$('#tiles').innerHTML = MODES.map(m => `<button class="tile${m.hot ? ' hot' : ''}" data-mode="${m.id}"><span class="mono" style="background:${m.c}">${m.m}</span><span><b>${esc(m.t)}</b><small>${esc(m.s)}</small></span></button>`).join('');
$('#tiles').addEventListener('click', e => { const b = e.target.closest('[data-mode]'); if (b) createGame(b.dataset.mode, b); });
$('#joinBtn').addEventListener('click', () => joinGame($('#joinCode').value));
$('#joinCode').addEventListener('keydown', e => { if (e.key === 'Enter') joinGame(e.target.value); });
$('#logo').addEventListener('click', goHome);
function goHome() { stopPoll(); G = null; setUrl(''); if (me) { loadMine(); show('home'); } else show('auth'); }

/* ================= PARTIES ================= */
function applyView(d) {
  if (!d.member) return;
  const first = !G || G.id !== d.game.id;
  G = d.game; players = d.players; analysis = d.analysis; flags = { ai: d.ai, mail: d.mail };
  for (const i of Object.keys(pending)) { const p = players.find(x => x.id === me.id); if (p && p.answered.includes(+i)) delete pending[i]; }
  if (first) { viewIdx = st.get('nd-v-' + G.id, 0); temp = null; }
  render();
}
async function createGame(mode, btn) {
  if (btn) btn.disabled = true;
  try { const d = await api('/games', { mode, qs: pickQs(mode) }); pending = {}; G = null; applyView(d); openGame(); }
  catch (x) { toast(x.message, false); }
  finally { if (btn) btn.disabled = false; }
}
async function joinGame(raw) {
  const id = normId(raw); if (!id) { $('#homeErr').textContent = 'Code invalide. Il ressemble à ND-7K3QP.'; return; }
  $('#homeErr').textContent = '';
  try { const d = await api(`/games/${id}/join`, {}); pending = {}; G = null; applyView(d); openGame(); }
  catch (x) { $('#homeErr').textContent = x.message; show('home'); }
}
function openGame() { setUrl('?game=' + G.id); show('game'); startPoll(); }
function stopPoll() { clearTimeout(pollT); pollT = null; }
function startPoll() {
  stopPoll();
  const tick = async () => {
    if (!G) return;
    if (!document.hidden) {
      try { applyView(await api('/games/' + G.id)); net('ok', 'En direct'); }
      catch (x) { net('bad', x.status === 401 ? 'Session expirée' : 'Hors ligne'); if (x.status === 401) return logout(); }
    }
    pollT = setTimeout(tick, G && G.status === 'done' && viewIdx >= G.qs.length ? 6000 : 1500);
  };
  pollT = setTimeout(tick, 1500);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && G) { stopPoll(); startPoll(); } });

const myP = () => players.find(p => p.id === me.id);
const has = (p, i) => (p.answered && p.answered.includes(i)) || (p.id === me.id && pending[i] !== undefined);
const valOf = (p, i) => (p.id === me.id && pending[i] !== undefined ? pending[i] : p.ans?.[i]);
const item = i => itemOf(G, i);
const labelOf = (i, v) => labelRaw(G, players, i, v);
const targetOf = pid => { const i = players.findIndex(p => p.id === pid); return players.length > 1 ? players[(i + 1) % players.length] : null; };

async function answer(val) {
  const i = viewIdx; pending[i] = val; temp = null; render(); // affiché tout de suite
  try { applyView(await api(`/games/${G.id}/answer`, { i, value: val })); }
  catch (x) { if (x.status !== 409) { delete pending[i]; render(); } toast(x.message, false); }
}

function render() {
  if (!G) return; const el = $('#s-game');
  if (G.status === 'lobby') return el.innerHTML = lobbyHTML();
  const N = G.qs.length;
  if (viewIdx >= N) return el.innerHTML = resultsHTML();
  const me_ = myP() || { answered: [], ans: {} }, i = viewIdx, m = MODE[G.mode], it = item(i);
  // ne pas effacer ce que la personne est en train d'écrire
  if (!has(me_, i) && document.activeElement && document.activeElement.id === 'txt' && $('#wl')) { $('#wl').innerHTML = waitList(i); return; }
  const head = `<div class="meta"><span>${esc(m.t)} · ${i + 1} / ${N}</span><span>${esc(G.id)}</span></div><div class="bar"><i style="width:${i / N * 100}%"></i></div>`;
  if (!has(me_, i)) {
    const tag = it.tag ? `<span class="tag${it.tag === 'Action' ? ' c' : ''}">${esc(it.tag)}</span><br>` : '';
    let body = '';
    if (m.k === 'text') body = `<label class="lbl" for="txt">Ta réponse</label><textarea class="field" id="txt" maxlength="600" placeholder="Écris ta réponse…">${esc(temp || '')}</textarea><div class="row" style="justify-content:flex-start;margin-top:10px"><button id="sendTxt">Envoyer ma réponse</button></div>`;
    else if (m.k === 'know') {
      const tg = targetOf(me.id);
      body = `<p class="lbl">Pour toi</p><div class="opts">${it.o.map((o, k) => `<button class="opt${temp && temp.s === k ? ' sel' : ''}" data-ks="${k}">${esc(o)}</button>`).join('')}</div>` + (temp && temp.s != null ? `<p class="lbl" style="margin-top:16px">Et ${esc(tg ? tg.name : 'l\'autre')}, à ton avis ?</p><div class="opts">${it.o.map((o, k) => `<button class="opt" data-kg="${k}">${esc(o)}</button>`).join('')}</div>` : '');
    } else {
      const opts = m.k === 'who' ? players.map(p => ({ v: p.id, t: p.name })) : it.o.map((t, k) => ({ v: k, t }));
      body = `<div class="opts">${opts.map(o => `<button class="opt" data-v="${esc(o.v)}">${esc(o.t)}</button>`).join('')}</div>`;
    }
    return el.innerHTML = head + tag + `<p class="q">${esc(it.q)}</p>` + body + `<div id="wl">${waitList(i)}</div>`;
  }
  const all = players.length > 1 && players.every(p => has(p, i));
  if (!all) return el.innerHTML = head + `<p class="q">${esc(it.q)}</p><div class="box"><span class="small">Ta réponse</span><p style="margin:4px 0 0;font-weight:700">${esc(labelOf(i, valOf(me_, i)))}</p></div>` + waitList(i) + `<div class="row" style="margin-top:14px"><button class="alt" id="skipWait">Continuer sans attendre</button></div>`;
  if (players.some(p => p.id !== me.id && p.ans?.[i] == null)) return el.innerHTML = head + `<p class="pulse" style="text-align:center;margin-top:40px">Révélation des réponses…</p>`;
  el.innerHTML = head + revealHTML(i) + `<div class="row" style="margin-top:14px"><button id="nextQ">${i + 1 < N ? 'Question suivante' : 'Voir les résultats'}</button></div>`;
}
function waitList(i) {
  if (players.length < 2) return `<p class="small" style="margin-top:16px">En attente d'un autre joueur. Partage le code ${esc(G.id)}.</p>`;
  return `<div class="plist">${players.map(p => `<div class="pl"><span class="av" style="background:${color(p.id)}">${initial(p.name)}</span>${esc(p.name)}${p.id === me.id ? ' (toi)' : ''}<span class="st ${has(p, i) ? 'ok' : 'pulse'}">${has(p, i) ? 'a répondu' : 'réfléchit…'}</span></div>`).join('')}</div>`;
}
let lastCheer = '';
function revealHTML(i) {
  const m = MODE[G.mode], it = item(i); let verdict = '', cls = '';
  const vals = players.map(p => valOf(p, i));
  if (m.k === 'know') {
    const rows = players.map(p => { const tg = targetOf(p.id), a = valOf(p, i), tv = tg && valOf(tg, i), ok = tv && a.g === tv.s; return `<div><small>${esc(p.name)}</small>${esc(it.o[a.s])}<br><span class="small">A deviné pour ${esc(tg ? tg.name : '')} : ${esc(it.o[a.g])} — <b style="color:${ok ? 'var(--leaf)' : 'var(--coral)'}">${ok ? 'juste' : 'raté'}</b></span></div>`; }).join('');
    return `<p class="q">${esc(it.q)}</p><div class="box"><div class="ans">${rows}</div></div>`;
  }
  if (m.sc === 'quiz') verdict = `Bonne réponse : ${esc(it.o[it.ok])}`;
  else if (m.sc === 'fid') { const mn = Math.min(...vals.map(v => it.p[v])); verdict = mn >= 3 ? 'Réponses très fidèles' : mn >= 2 ? 'Plutôt rassurant' : 'À en parler ensemble'; cls = mn >= 2 ? 'var(--leaf)' : 'var(--coral)'; }
  else if (m.sc === 'same') { const n = vals.map(v => String(v).toLowerCase().replace(/[^a-z0-9à-ÿ]/g, '')); verdict = n.every(x => x && x === n[0]) ? 'Même chanson !' : 'Chacun sa chanson'; }
  else if (m.k !== 'text') { const same = vals.every(v => v === vals[0]); verdict = same ? 'Même réponse !' : 'Pas pareil'; cls = same ? 'var(--coral)' : 'var(--mute)'; if (same && lastCheer !== G.id + i) { lastCheer = G.id + i; burst(); } }
  const rows = players.map(p => { const v = valOf(p, i); const extra = m.sc === 'quiz' ? ` — <b style="color:${v === it.ok ? 'var(--leaf)' : 'var(--coral)'}">${v === it.ok ? 'juste' : 'faux'}</b>` : ''; return `<div><small>${esc(p.name)}</small>${esc(labelOf(i, v))}${extra}</div>`; }).join('');
  return `<p class="q">${esc(it.q)}</p><div class="box">${verdict ? `<div class="verdict" style="color:${cls || 'var(--ink)'}">${verdict}</div>` : ''}<div class="ans">${rows}</div>${m.k === 'text' ? '<p class="small" style="margin:0">Prenez un moment pour réagir à vos réponses.</p>' : ''}</div>`;
}
function inviteMsg() { return `Je t'invite à jouer à « ${MODE[G.mode].t} » avec moi sur Nous deux.\nCode de la partie : ${G.id}\nOuvre ce lien, tu entreras directement dans la partie : ${location.origin}/?game=${G.id}`; }
function lobbyHTML() {
  const host = G.host === me.id;
  return `<div class="lobby"><p class="small" style="margin:0">${esc(MODE[G.mode].t)}</p><h2>Ta partie est prête</h2><div class="gid">${esc(G.id)}</div>
  <p style="color:var(--mute);margin:0 0 12px">Invite l'autre personne : en ouvrant le lien, elle entre directement dans la partie.</p>
  <form id="fInv" class="join" novalidate><label for="invMail" style="position:absolute;left:-9999px">Email de la personne à inviter</label><input class="field" id="invMail" type="email" maxlength="200" placeholder="Son email"><button>Envoyer</button></form>
  <p class="small" style="margin:8px 0 6px">ou copie le message et envoie-le par WhatsApp, SMS…</p>
  <textarea class="invite" readonly aria-label="Message d'invitation">${esc(inviteMsg())}</textarea>
  <div class="row" style="margin-top:10px"><button class="alt" id="copyInv">Copier l'invitation</button></div>
  <div class="plist">${players.map(p => `<div class="pl"><span class="av" style="background:${color(p.id)}">${initial(p.name)}</span>${esc(p.name)}${p.id === G.host ? ' · crée la partie' : ''}<span class="st ok">connecté(e)</span></div>`).join('')}${players.length < 2 ? '<div class="pl pulse" style="color:var(--mute)">En attente de ton invité(e)…</div>' : ''}</div>
  ${host ? `<button id="startG" ${players.length < 2 ? 'disabled' : ''} style="width:100%">Lancer la partie</button>` : `<p class="pulse" style="font-weight:700">${esc(G.hostName || '')} va lancer la partie…</p>`}</div>`;
}

/* ---------- résultats ---------- */
function resultsHTML() {
  const m = MODE[G.mode], N = G.qs.length, r = compute(G, players);
  const allDone = G.status === 'done';
  const shown = analysis?.data && typeof analysis.data.score === 'number' ? analysis.data.score : null;
  const head = r.headline != null ? r.headline : shown;
  let html = `<div style="text-align:center"><p class="small" style="margin:0">${esc(m.t)} · ${esc(G.id)}</p>`;
  if (head != null) html += `<div class="ring" style="--p:${head}"><span>${head}%</span></div><p class="small" style="margin:0">${esc(r.headline != null ? r.label : 'score de la relation')}</p>`;
  html += `<h2 style="font-size:40px;margin:8px 0">${esc(titleFor(m, head))}</h2>${allDone ? '' : `<p class="small pulse">Certaines réponses manquent encore : les résultats se mettent à jour en direct.</p>`}</div>`;
  const bars = r.per.length ? r.per : r.pairs.map(p => ({ n: `${p.a} et ${p.b}`, v: p.pct }));
  if (bars.length && (m.k !== 'text' || m.sc === 'same')) html += `<div class="box"><div class="hb">${bars.map(x => `<div><span>${esc(x.n)}</span><i><b style="width:${x.v}%"></b></i><span>${x.v}%</span></div>`).join('')}</div></div>`;
  html += aiHTML();
  if (flags.mail) html += `<div class="row" style="margin:6px 0 0"><button class="alt" id="mailRes">Recevoir les résultats par email</button></div>`;
  html += `<h2 style="font-size:32px;margin-top:20px">Toutes les réponses</h2><div class="recap">${range(N).map(i => `<details><summary>${esc(item(i).q)}</summary><div class="ans">${players.map(p => { const v = valOf(p, i); return `<div><small>${esc(p.name)}</small>${v != null ? esc(labelOf(i, v)) : `<i>${has(p, i) ? 'réponse cachée tant que tu n\'as pas répondu' : 'pas encore répondu'}</i>`}${m.k === 'know' && v != null ? `<br><span class="small">Devine : ${esc(item(i).o[v.g])}</span>` : ''}</div>`; }).join('')}</div></details>`).join('')}</div>`;
  if (m.sc === 'fid') html += `<p class="small">Ce test aide à parler de vos limites et de votre vision de la fidélité. Il ne prouve rien : la confiance se voit surtout dans les actes, au quotidien.</p>`;
  html += `<div class="row" style="margin-top:16px"><button id="replay">Nouvelle partie</button><button class="alt" id="backHome">Autres jeux</button></div>`;
  return html;
}
const list = (t, a) => Array.isArray(a) && a.length ? `<p style="margin-bottom:0"><b>${esc(t)}</b></p><ul>${a.slice(0, 4).map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
function aiHTML() {
  const d = analysis?.data;
  if (d) return `<div class="ai"><h3>${esc(d.titre || 'Analyse de la relation')}</h3><p>${esc(d.resume)}</p>${list('Vos forces', d.forces)}${list('À travailler ensemble', d.a_travailler)}${d.conseil ? `<p><b>Conseil :</b> ${esc(d.conseil)}</p>` : ''}${d.prochain_jeu ? `<p><b>Prochain jeu conseillé :</b> ${esc(d.prochain_jeu)}</p>` : ''}<p class="small" style="color:inherit;opacity:.8">Analyse faite à partir de vos réponses uniquement. Elle peut se tromper.</p>${flags.ai ? `<button id="runAI" ${aiBusy ? 'disabled' : ''}>${aiBusy ? 'Analyse en cours…' : 'Refaire l\'analyse'}</button>` : ''}</div>`;
  if (!flags.ai) return '';
  return `<div class="ai"><h3>Analyse intelligente</h3><p>Une lecture réaliste et bienveillante de vos réponses : forces, points à travailler et un conseil concret.</p>${aiErr ? `<p><b>${esc(aiErr)}</b></p>` : ''}<button id="runAI" ${aiBusy || players.length < 2 ? 'disabled' : ''}>${aiBusy ? 'Analyse en cours…' : 'Analyser notre relation'}</button></div>`;
}

/* ---------- actions ---------- */
$('#s-game').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.v != null) { answer(MODE[G.mode].k === 'who' ? b.dataset.v : +b.dataset.v); }
  else if (b.dataset.ks != null) { temp = { s: +b.dataset.ks }; render(); }
  else if (b.dataset.kg != null) { answer({ s: temp.s, g: +b.dataset.kg }); }
  else if (b.id === 'sendTxt') { const v = $('#txt').value.trim(); if (v) { $('#txt').blur(); answer(v.slice(0, 600)); } }
  else if (b.id === 'nextQ' || b.id === 'skipWait') { viewIdx++; st.set('nd-v-' + G.id, viewIdx); render(); window.scrollTo(0, 0); }
  else if (b.id === 'startG') { b.disabled = true; try { applyView(await api(`/games/${G.id}/start`, {})); } catch (x) { toast(x.message, false); b.disabled = false; } }
  else if (b.id === 'copyInv') copy(inviteMsg(), b);
  else if (b.id === 'runAI') runAI();
  else if (b.id === 'mailRes') { b.disabled = true; try { const d = await api(`/games/${G.id}/email-results`, {}); toast(d.sent ? 'Résultats envoyés par email' : 'Personne n\'a encore confirmé son email', !!d.sent); } catch (x) { toast(x.message, false); b.disabled = false; } }
  else if (b.id === 'replay') { const md = G.mode; goHome(); createGame(md); }
  else if (b.id === 'backHome') goHome();
});
$('#s-game').addEventListener('submit', async e => {
  if (e.target.id !== 'fInv') return; e.preventDefault();
  const b = e.target.querySelector('button'), email = $('#invMail').value.trim();
  if (!/^\S+@\S+\.\S+$/.test(email)) return toast('Écris un email valide', false);
  b.disabled = true; try { await api(`/games/${G.id}/invite`, { email }); toast('Invitation envoyée à ' + email); $('#invMail').value = ''; } catch (x) { toast(x.message, false); } b.disabled = false;
});
$('#s-game').addEventListener('input', e => { if (e.target.id === 'txt') temp = e.target.value; });
function copy(t, b) { const ok = () => { const o = b.textContent; b.textContent = 'Copié'; setTimeout(() => b.textContent = o, 1600); }; try { navigator.clipboard.writeText(t).then(ok, () => toast('Copie impossible, sélectionne le texte', false)); } catch { toast('Copie impossible, sélectionne le texte', false); } }
async function runAI() {
  if (aiBusy) return; aiBusy = true; aiErr = ''; render();
  try { const d = await api(`/games/${G.id}/analyze`, {}); analysis = d.analysis; } catch (x) { aiErr = x.message; }
  aiBusy = false; render();
}

/* ================= ADMIN ================= */
let ADM = [], USERS = [], admQ = '', admMode = '';
$('#adminBtn').addEventListener('click', openAdmin);
async function openAdmin() {
  if (me?.role !== 'admin') return; stopPoll(); G = null; setUrl(''); show('admin');
  $('#s-admin').innerHTML = `<h2 style="font-size:44px;margin-top:10px">Tableau de bord</h2><p class="pulse">Chargement de toutes les parties…</p>`;
  try { const d = await api('/admin/overview'); ADM = d.games.map(x => ({ ...x, r: compute(x.g, x.pl) })); USERS = d.users; renderAdmin(); }
  catch (x) { $('#s-admin').innerHTML = `<h2 style="font-size:44px">Tableau de bord</h2><p class="err">${esc(x.message)}</p>`; }
}
function ansText(x, i, p) { const m = MODE[x.g.mode], it = itemOf(x.g, i), v = p.ans?.[i]; if (v == null) return ''; if (m.k === 'know') return it.o[v.s] + ' (devine : ' + it.o[v.g] + ')'; return labelRaw(x.g, x.pl, i, v); }
function renderAdmin() {
  const names = new Map(); let answers = 0; const byMode = {}; let cSum = 0, cN = 0, fSum = 0, fN = 0;
  for (const x of ADM) {
    byMode[x.g.mode] = (byMode[x.g.mode] || 0) + 1;
    for (const p of x.pl) { const k = (p.name || '').trim().toLowerCase(); if (k) names.set(k, { n: p.name, c: (names.get(k)?.c || 0) + 1 }); answers += Object.keys(p.ans || {}).length; }
    if (x.r.headline != null && x.pl.length > 1) { if (MODE[x.g.mode].sc === 'fid') { fSum += x.r.headline; fN++; } else { cSum += x.r.headline; cN++; } }
  }
  const maxM = Math.max(1, ...Object.values(byMode)), top = [...names.values()].sort((a, b) => b.c - a.c).slice(0, 8), maxP = Math.max(1, ...top.map(t => t.c));
  const q = admQ.toLowerCase();
  const games = ADM.filter(x => (!admMode || x.g.mode === admMode) && (!q || [x.g.id, MODE[x.g.mode].t, ...x.pl.map(p => p.name), ...x.pl.flatMap(p => Object.keys(p.ans || {}).map(i => ansText(x, +i, p)))].join(' ').toLowerCase().includes(q)));
  const users = USERS.filter(u => !q || [u.prenom, u.nom, u.email, u.city].join(' ').toLowerCase().includes(q));
  $('#s-admin').innerHTML = `<div style="display:flex;justify-content:space-between;align-items:end;gap:10px;flex-wrap:wrap;margin-top:10px"><h2 style="font-size:44px">Tableau de bord</h2><div class="row"><button class="alt" id="admRefresh">Actualiser</button><button class="alt" id="admPlay">Jouer</button></div></div>
  <div class="kpis"><div class="kpi hl"><b>${ADM.length}</b><span>parties jouées</span></div><div class="kpi"><b>${USERS.length}</b><span>comptes inscrits</span></div><div class="kpi"><b>${USERS.filter(u => u.verified).length}</b><span>emails confirmés</span></div><div class="kpi"><b>${answers}</b><span>réponses données</span></div><div class="kpi"><b>${cN ? Math.round(cSum / cN) + '%' : '–'}</b><span>complicité moyenne</span></div><div class="kpi"><b>${fN ? Math.round(fSum / fN) + '%' : '–'}</b><span>confiance moyenne</span></div></div>
  <div class="cols"><div class="box"><h3 style="font-size:28px;margin-bottom:8px">Jeux les plus joués</h3><div class="hb">${Object.entries(byMode).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div><span>${esc(MODE[k].t)}</span><i><b style="width:${v / maxM * 100}%"></b></i><span>${v}</span></div>`).join('') || '<p class="small">Aucune partie pour l\'instant.</p>'}</div></div>
  <div class="box"><h3 style="font-size:28px;margin-bottom:8px">Joueurs les plus actifs</h3><div class="hb">${top.map(t => `<div><span>${esc(t.n)}</span><i><b style="width:${t.c / maxP * 100}%"></b></i><span>${t.c}</span></div>`).join('') || '<p class="small">Personne encore.</p>'}</div></div></div>
  <div class="filters"><div><label class="lbl" for="admQ">Rechercher (prénom, nom, email, ville, code, jeu, mot dans une réponse)</label><input class="field" id="admQ" value="${esc(admQ)}" placeholder="Ex : Sarah, ND-7K3QP, jaloux"></div><div><label class="lbl" for="admM">Jeu</label><select class="field" id="admM"><option value="">Tous les jeux</option>${MODES.map(m => `<option value="${m.id}" ${admMode === m.id ? 'selected' : ''}>${esc(m.t)}</option>`).join('')}</select></div></div>
  <div class="box"><h3 style="font-size:28px;margin-bottom:8px">Utilisateurs (${users.length})</h3><div class="users">${users.slice(0, 100).map(u => `<div><b>${esc(u.prenom + ' ' + u.nom)}${u.role === 'admin' ? ' · admin' : ''}</b><span class="small">${u.games} partie${u.games > 1 ? 's' : ''}</span><small>${esc(u.email)}${u.verified ? '' : ' (non confirmé)'} · ${esc(u.city || 'ville non renseignée')} · inscrit le ${new Date(u.createdAt).toLocaleDateString('fr-FR')}</small></div>`).join('') || '<p class="small">Aucun compte.</p>'}</div></div>
  <h3 style="font-size:28px;margin:18px 0 8px">Parties (${games.length})</h3>
  <div class="glist">${games.map(x => { const m = MODE[x.g.mode], N = x.g.qs.length; return `<details class="gi"><summary><span class="id">${esc(x.g.id)} · ${esc(m.t)}</span><span class="sc">${x.r.headline != null ? x.r.headline + '%' : ''}</span><span class="sub">${esc(x.pl.map(p => p.name).join(', ') || 'aucun joueur')} · ${new Date(x.g.createdAt).toLocaleString('fr-FR')} · ${x.g.status === 'done' ? 'terminée' : x.g.status === 'play' ? 'en cours' : 'salle d\'attente'}</span></summary>
    ${x.an?.data ? `<div class="ai" style="margin:12px 0"><h3 style="font-size:26px">${esc(x.an.data.titre || 'Analyse')}</h3><p>${esc(x.an.data.resume)}</p></div>` : ''}
    <div class="recap">${range(N).map(i => `<div class="box" style="padding:12px"><b>${esc(itemOf(x.g, i).q)}</b><div class="ans">${x.pl.map(p => `<div><small>${esc(p.name)}</small>${esc(ansText(x, i, p)) || '<i>pas de réponse</i>'}</div>`).join('')}</div></div>`).join('')}</div></details>`; }).join('')}</div>`;
}
$('#s-admin').addEventListener('input', e => { if (e.target.id === 'admQ') { admQ = e.target.value; const pos = e.target.selectionStart; renderAdmin(); const i = $('#admQ'); i.focus(); i.setSelectionRange(pos, pos); } });
$('#s-admin').addEventListener('change', e => { if (e.target.id === 'admM') { admMode = e.target.value; renderAdmin(); } });
$('#s-admin').addEventListener('click', e => { if (e.target.id === 'admRefresh') openAdmin(); if (e.target.id === 'admPlay') goHome(); });

/* ================= DEMARRAGE ================= */
(async () => {
  if (params.get('verified') === '1') { toast('Email confirmé, merci !'); setUrl(''); }
  if (params.get('verified') === '0') { toast('Ce lien de confirmation a expiré.', false); setUrl(''); }
  if (inviteId) $('#joinCode').value = inviteId;
  try { const d = await api('/auth/me'); me = d.user; net('ok', 'Prêt'); }
  catch { net('bad', 'Serveur injoignable'); }
  if (resetToken) { authView('reset'); show('auth'); return; }
  if (me) return afterLogin();
  if (inviteId) $('#invBanner').innerHTML = `<div class="inv">Tu es invité(e) à une partie (${esc(inviteId)}). Connecte-toi ou crée ton compte : tu entreras directement dans le jeu.</div>`;
  authView(inviteId ? 'register' : 'login'); show('auth');
})();

/* ================= EFFETS ================= */
const cv = $('#fx'), cx = cv.getContext('2d'); let P = [], run = false;
const ro = new ResizeObserver(() => { const d = devicePixelRatio || 1; cv.width = cv.clientWidth * d; cv.height = cv.clientHeight * d; cx.setTransform(d, 0, 0, d, 0, 0); }); ro.observe(cv);
function burst(n = 30) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const W = cv.clientWidth, H = cv.clientHeight;
  for (let i = 0; i < n; i++) P.push({ x: W / 2 + (Math.random() - .5) * W * .5, y: H * .6, vx: (Math.random() - .5) * 6, vy: -(Math.random() * 8 + 5), s: Math.random() * 12 + 10, l: 1, c: COLORS[i % 4] });
  if (!run) { run = true; requestAnimationFrame(tick); }
}
function tick() {
  cx.clearRect(0, 0, cv.clientWidth, cv.clientHeight); P = P.filter(p => p.l > 0);
  for (const p of P) { p.x += p.vx; p.y += p.vy; p.vy += .25; p.l -= .013; cx.save(); cx.globalAlpha = Math.max(p.l, 0); cx.fillStyle = p.c; cx.translate(p.x, p.y); cx.scale(p.s / 16, p.s / 16); cx.beginPath(); cx.moveTo(0, 4); cx.bezierCurveTo(-8, -4, -6, -11, 0, -6); cx.bezierCurveTo(6, -11, 8, -4, 0, 4); cx.fill(); cx.restore(); }
  if (P.length) requestAnimationFrame(tick); else run = false;
}

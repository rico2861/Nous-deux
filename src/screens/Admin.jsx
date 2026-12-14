import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { MODES, MODE, range, itemOf, labelOf, compute } from '../../shared/content.js';
import { api, usePages, Pager, Icon, Avatar, GameIcon, artOf, useToast } from '../lib.jsx';
import { Photo } from '../components/Photo.jsx';
import { Intelligence, AiCenter, Moderation, ContentEditor, Dossier, AdminGameState, Forecast, Lab } from './AdminIntel.jsx';
import { adminTitle } from '../adminMenu.js';
const Platform = lazy(() => import('./AdminPlatform.jsx'));

/* ==========================================================================
   Administration : réservée au compte admin (vérifié par le serveur).
   Sections : Vue d'ensemble · Utilisateurs · Parties · Signalements · Outils
   Pages : fiche d'un utilisateur, page d'une partie (participants + échanges).
   ========================================================================== */
const STATUS = { lobby: ['En attente', 'wait'], play: ['En cours', 'live'], done: ['Terminée', 'done'] };
const INV = { pending: ['en attente', 'wait'], accepted: ['acceptée', 'done'], declined: ['refusée', 'ban'] };
const fmt = t => (t ? new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
const day = t => (t ? new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '—');
const Badge = ({ s }) => { const [l, c] = STATUS[s] || STATUS.lobby; return <span className={'badge ' + c}>{l}</span>; };
const InvBadge = ({ s }) => { const [l, c] = INV[s] || INV.pending; return <span className={'badge ' + c}>{l}</span>; };
const top = () => window.scrollTo(0, 0);

// adresse de chaque section : /admin, /admin/intelligence, /admin/utilisateurs/<id>…
const SLUG = { overview: '', intel: 'intelligence', forecast: 'previsions', lab: 'laboratoire', ai: 'ia', moderation: 'moderation', content: 'contenu', users: 'utilisateurs', games: 'parties', reports: 'photos', tools: 'outils' };
const PLATFORM = ['catalogue', 'tournois', 'finance', 'transactions', 'depots', 'retraits', 'commissions', 'tresorerie', 'wallets', 'registre', 'paiement', 'rapports', 'fraude', 'parametres', 'roles', 'audit', 'erreurs'];
export default function Admin({ sub = '', me, perms = [], onNav = () => {} }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const parts = String(sub || '').split('/');
  const owner = me?.role === 'admin';
  const platform = PLATFORM.includes(parts[0]) ? parts[0] : null;
  const section = platform ? 'platform' : Object.keys(SLUG).find(k => SLUG[k] === parts[0]) || 'overview';
  const userId = section === 'users' && parts[1] ? parts[1] : null;
  const gameId = section === 'games' && parts[1] ? parts[1] : null;
  // les pages historiques chargent la vue d'ensemble (propriétaire seulement)
  const needData = owner && ['overview', 'users', 'games', 'reports', 'tools'].includes(section);
  const load = () => { if (!needData) return; setErr(''); api('/admin/overview').then(d => setData({ games: d.games.map(x => ({ ...x, r: compute(x.g, x.pl) })), users: d.users })).catch(x => setErr(x.message)); };
  useEffect(load, [needData]); // eslint-disable-line react-hooks/exhaustive-deps

  const openUser = id => { onNav('utilisateurs/' + id); top(); };
  const openGame = id => { onNav('parties/' + id); top(); };
  const go = s => { onNav(SLUG[s] || null); top(); };
  const reported = useMemo(() => !data ? [] : data.games.flatMap(x => (x.media || []).filter(m => m.reported && !m.deleted).map(m => ({ ...m, g: x.g, pl: x.pl }))), [data]);
  const head = adminTitle(platform ? (parts[0] === 'tournois' && parts[1] === 'nouveau' ? 'tournois/nouveau' : parts[0]) : SLUG[section] ?? '') || ['Administration', 'Tableau de bord'];
  if (!owner && !platform) return <div className="card"><p>Cette page est réservée au propriétaire. Utilise le menu pour ouvrir les pages de ton rôle.</p></div>;

  return (
    <div className="admin">
      <header className="page-head">
        <div><p className="eyebrow">{head[0]}</p><h1 className="h1">{head[1]}</h1></div>
        {needData && <button className="btn ghost sm" onClick={load}>Actualiser</button>}
      </header>
      {err && <div className="card"><p className="err">{err}</p><button className="btn sm" onClick={load}>Réessayer</button></div>}
      {needData && !data && !err && <><div className="skeleton short" /><div className="skeleton" /></>}
      {platform ? <Suspense fallback={<div className="skeleton" />}><Platform page={parts[0]} rest={parts.slice(1)} me={me} perms={perms} onNav={onNav} onUser={openUser} onGame={openGame} /></Suspense>
        : section === 'intel' ? <Intelligence onUser={openUser} /> : section === 'forecast' ? <Forecast onUser={openUser} /> : section === 'lab' ? <Lab /> : section === 'ai' ? <AiCenter /> : section === 'moderation' ? <Moderation onUser={openUser} /> : section === 'content' ? <ContentEditor /> : data && (gameId ? <GamePage id={gameId} onBack={() => go('games')} onUser={openUser} />
        : userId ? <UserPage id={userId} onBack={() => go('users')} onGame={openGame} onChanged={load} />
        : section === 'overview' ? <Overview data={data} reported={reported} onUser={openUser} onGame={openGame} go={go} />
        : section === 'users' ? <Users data={data} onUser={openUser} />
        : section === 'games' ? <Games data={data} onGame={openGame} />
        : section === 'reports' ? <Reports reported={reported} onGame={openGame} onUser={openUser} />
        : <Tools />)}
    </div>
  );
}

/* ---------------- Vue d'ensemble ---------------- */
function Overview({ data, reported, onUser, onGame, go }) {
  const st = useMemo(() => {
    const byMode = {}, active = new Map(); let answers = 0;
    for (const x of data.games) {
      byMode[x.g.mode] = (byMode[x.g.mode] || 0) + 1;
      for (const p of x.pl) { active.set(p.id, { id: p.id, n: p.name, c: (active.get(p.id)?.c || 0) + 1 }); answers += Object.keys(p.ans || {}).length; }
    }
    const count = s => data.games.filter(x => x.g.status === s).length;
    return { byMode: Object.entries(byMode).sort((a, b) => b[1] - a[1]).slice(0, 8), top: [...active.values()].sort((a, b) => b.c - a.c).slice(0, 6), answers, lobby: count('lobby'), play: count('play'), done: count('done') };
  }, [data]);
  const maxM = Math.max(1, ...st.byMode.map(x => x[1])), maxP = Math.max(1, ...st.top.map(t => t.c));
  const banned = data.users.filter(u => u.banned).length;
  return (
    <div className="fade">
      <div className="kpis">
        <button className="kpi hl" onClick={() => go('users')}><b>{data.users.length}</b><span>comptes{banned ? ` · ${banned} banni${banned > 1 ? 's' : ''}` : ''}</span></button>
        <button className="kpi" onClick={() => go('games')}><b>{st.play}</b><span>parties en cours</span></button>
        <button className="kpi" onClick={() => go('games')}><b>{st.lobby}</b><span>en attente</span></button>
        <button className="kpi" onClick={() => go('games')}><b>{st.done}</b><span>terminées</span></button>
        <div className="kpi"><b>{st.answers}</b><span>réponses données</span></div>
        <button className={'kpi' + (reported.length ? ' warn' : '')} onClick={() => go('reports')}><b>{reported.length}</b><span>photos signalées</span></button>
      </div>
      <div className="cols">
        <div className="card"><h2 className="h3">Jeux les plus joués</h2><div className="bars" style={{ marginTop: 12 }}>
          {st.byMode.map(([k, v]) => <div key={k}><span>{MODE[k].t}</span><i><b style={{ width: v / maxM * 100 + '%' }} /></i><span>{v}</span></div>)}
          {!st.byMode.length && <p className="small">Aucune partie pour l'instant.</p>}
        </div></div>
        <div className="card"><h2 className="h3">Joueurs les plus actifs</h2><div className="bars" style={{ marginTop: 12 }}>
          {st.top.map(t => <div key={t.id}><button className="link-plain" onClick={() => onUser(t.id)}>{t.n}</button><i><b style={{ width: t.c / maxP * 100 + '%' }} /></i><span>{t.c}</span></div>)}
          {!st.top.length && <p className="small">Personne encore.</p>}
        </div></div>
      </div>
      <div className="cols" style={{ marginTop: 14 }}>
        <div className="card"><div className="card-head"><h2 className="h3">Dernières parties</h2><button className="link sm" onClick={() => go('games')}>Tout voir</button></div>
          <div className="rows">{data.games.slice(0, 5).map(x => <GameRow key={x.g.id} x={x} onClick={() => onGame(x.g.id)} />)}{!data.games.length && <p className="small">Aucune partie.</p>}</div></div>
        <div className="card"><div className="card-head"><h2 className="h3">Derniers inscrits</h2><button className="link sm" onClick={() => go('users')}>Tout voir</button></div>
          <div className="rows">{data.users.slice(0, 5).map(u => <UserRow key={u.id} u={u} onClick={() => onUser(u.id)} />)}{!data.users.length && <p className="small">Aucun compte.</p>}</div></div>
      </div>
    </div>
  );
}

/* ---------------- Utilisateurs ---------------- */
function Users({ data, onUser }) {
  const [q, setQ] = useState('');
  const [f, setF] = useState('all');
  const t = q.trim().toLowerCase().replace(/^@/, '');
  const list = data.users.filter(u => (f === 'all' || (f === 'banned' ? u.banned : !u.banned)) && (!t || [u.prenom, u.nom, u.pseudo, u.email, u.id, u.city].join(' ').toLowerCase().includes(t)));
  const pg = usePages(list, 12);
  return (
    <div className="fade">
      <div className="toolbar">
        <div className="search"><Icon.search /><input className="field" value={q} onChange={e => { setQ(e.target.value); pg.setPage(0); }} placeholder="Prénom, @pseudo, email, identifiant…" aria-label="Rechercher un utilisateur" /></div>
        <div className="chips">{[['all', 'Tous'], ['active', 'Actifs'], ['banned', 'Bannis']].map(([k, l]) => <button key={k} className="chip" aria-pressed={f === k} onClick={() => { setF(k); pg.setPage(0); }}>{l}</button>)}</div>
      </div>
      <p className="small" style={{ marginBottom: 8 }}>{list.length} utilisateur{list.length > 1 ? 's' : ''} · clique sur une ligne pour ouvrir la fiche</p>
      <div className="table-card card">
        <div className="trow thead"><span>Utilisateur</span><span>Email</span><span>Parties</span><span>Inscription</span><span>Statut</span></div>
        {pg.items.map(u => (
          <button key={u.id} className="trow" onClick={() => onUser(u.id)}>
            <span className="cell-user"><Avatar id={u.id} name={u.prenom} /><span><b>{u.prenom} {u.nom}</b><small className="pseudo">@{u.pseudo}</small></span></span>
            <span className="cell-mute">{u.email}</span>
            <span>{u.games}</span>
            <span className="cell-mute">{day(u.createdAt)}</span>
            <span>{u.banned ? <span className="badge ban">Banni</span> : <span className="badge done">Actif</span>}{u.adult && <span className="badge soft">18+</span>}</span>
          </button>
        ))}
        {!list.length && <p className="small" style={{ padding: 16 }}>Aucun utilisateur trouvé.</p>}
      </div>
      <Pager {...pg} label="utilisateurs" />
    </div>
  );
}

/* ---------------- Parties ---------------- */
// relancer par e-mail les joueurs qui ont une partie en cours : aperçu personnalisé, choix des destinataires, envoi
function Nudge() {
  const toast = useToast();
  const [d, setD] = useState(null);
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState(new Set());
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(null);
  const [peek, setPeek] = useState(null);
  async function load() { setOpen(true); setD(null); setRes(null); try { const x = await api('/admin/mail/nudge'); setD(x); setSel(new Set(x.list.filter(y => !y.skipped).map(y => y.id))); } catch (e) { toast(e.message, false); setOpen(false); } }
  async function send() {
    if (!sel.size || !confirm(`Envoyer un e-mail personnalisé à ${sel.size} joueur${sel.size > 1 ? 's' : ''} ?`)) return;
    setBusy(true); try { const r = await api('/admin/mail/nudge', { ids: [...sel] }); setRes(r); toast(`${r.sent} e-mail${r.sent > 1 ? 's' : ''} envoyé${r.sent > 1 ? 's' : ''}`); const x = await api('/admin/mail/nudge'); setD(x); setSel(new Set(x.list.filter(y => !y.skipped).map(y => y.id))); } catch (e) { toast(e.message, false); } setBusy(false);
  }
  const ok = d?.list.filter(x => !x.skipped) || [];
  return (
    <section className="card nudge">
      <div className="card-head"><div><h2 className="h3">✉️ Relancer les joueurs qui ont une partie en cours</h2><p className="muted">Un e-mail personnalisé pour chacun : ses parties, son partenaire, à qui c'est le tour, le score, un lien direct. Au plus un par 24 h, jamais à ceux qui ont refusé les rappels.</p></div>
        {!open && <button className="btn" onClick={load}>Préparer les e-mails</button>}</div>
      {open && !d && <div className="skeleton short" />}
      {d && <>
        {!d.ready && <p className="err">L'envoi d'e-mails n'est pas configuré sur le serveur (Resend ou SMTP) : aperçu seulement.</p>}
        <p className="small" style={{ margin: '8px 0' }}><b>{ok.length}</b> joueur{ok.length > 1 ? 's' : ''} à relancer{d.list.length > ok.length ? ` · ${d.list.length - ok.length} déjà relancé${d.list.length - ok.length > 1 ? 's' : ''} ces dernières 24 h` : ''}.</p>
        {d.list.length ? <ul className="nudge-list">{d.list.map(x => (
          <li key={x.id} className={x.skipped ? 'dismissed' : ''}>
            <label className="check-row"><input type="checkbox" disabled={!!x.skipped} checked={sel.has(x.id)} onChange={e => { const n = new Set(sel); e.target.checked ? n.add(x.id) : n.delete(x.id); setSel(n); }} />
              <span><b>{x.prenom}</b> <small className="muted">{x.email}</small><br /><span className="small">« {x.subject} »</span>{x.skipped && <small className="muted"> · {x.skipped}</small>}</span></label>
            <button className="link sm" onClick={() => setPeek(peek === x.id ? null : x.id)}>{peek === x.id ? 'Masquer' : 'Aperçu'}</button>
            {peek === x.id && <div className="nudge-peek">
              <p><b>Objet :</b> {x.subject}</p><p><b>Coucou {x.prenom} !</b> {x.intro}</p>
              <ul className="peek-games">{x.games.map(g => <li key={g.id}><b>{g.title}</b>{g.with ? ` avec ${g.with}` : ''} : {g.mine ? <b className="w">{g.line}</b> : g.line} <small className="muted">(dernière action {g.ago})</small></li>)}</ul>
              <p className="small">Niveau {x.level.level} ({x.level.name}){x.weekly ? ` · Défi de la semaine : ${x.weekly.t} (${x.weekly.got} / ${x.weekly.n})` : ''} · lien de désabonnement inclus.</p>
            </div>}
          </li>))}</ul> : <p className="muted">Aucun joueur n'a de partie en cours en ce moment.</p>}
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn" disabled={busy || !sel.size || !d.ready} onClick={send}>{busy ? 'Envoi…' : `Envoyer à ${sel.size} joueur${sel.size > 1 ? 's' : ''}`}</button>
          <button className="btn ghost sm" onClick={load}>Actualiser</button>
        </div>
        {res && <p className="small" style={{ marginTop: 8 }}>{res.sent} envoyé{res.sent > 1 ? 's' : ''}{res.failed ? `, ${res.failed} en échec` : ''}{res.remaining ? `, ${res.remaining} restant${res.remaining > 1 ? 's' : ''} (clique encore pour continuer)` : ''}.</p>}
      </>}
    </section>
  );
}

function Games({ data, onGame }) {
  const [st, setSt] = useState('all');
  const [mode, setMode] = useState('');
  const [q, setQ] = useState('');
  const t = q.trim().toLowerCase();
  const list = data.games.filter(x => (st === 'all' || x.g.status === st) && (!mode || x.g.mode === mode) && (!t || [x.g.id, MODE[x.g.mode].t, ...x.pl.map(p => p.name)].join(' ').toLowerCase().includes(t)));
  const pg = usePages(list, 12);
  const n = s => data.games.filter(x => s === 'all' || x.g.status === s).length;
  return (
    <div className="fade">
      <Nudge />
      <div className="seg-tabs" role="tablist" aria-label="Statut des parties">{[['all', 'Toutes'], ['play', 'En cours'], ['lobby', 'En attente'], ['done', 'Terminées']].map(([k, l]) => (
        <button key={k} role="tab" aria-selected={st === k} onClick={() => { setSt(k); pg.setPage(0); }}>{l}<span className="count">{n(k)}</span></button>
      ))}</div>
      <div className="filters">
        <div className="search"><Icon.search /><input className="field" value={q} onChange={e => { setQ(e.target.value); pg.setPage(0); }} placeholder="Code, jeu, prénom d'un joueur…" aria-label="Rechercher une partie" /></div>
        <select className="field" value={mode} onChange={e => { setMode(e.target.value); pg.setPage(0); }} aria-label="Filtrer par jeu"><option value="">Tous les jeux</option>{MODES.map(x => <option key={x.id} value={x.id}>{x.t}</option>)}</select>
      </div>
      <p className="small" style={{ marginBottom: 8 }}>{list.length} partie{list.length > 1 ? 's' : ''} · clique sur une partie pour voir les participants et les échanges</p>
      <div className="rows">{pg.items.map(x => <GameRow key={x.g.id} x={x} big onClick={() => onGame(x.g.id)} />)}</div>
      {!list.length && <div className="empty card"><p>Aucune partie ne correspond.</p></div>}
      <Pager {...pg} label="parties" />
    </div>
  );
}

function GameRow({ x, onClick, big, sub }) {
  return (
    <button className={'grow-row' + (big ? ' big' : '')} onClick={onClick}>
      <span className="mini-ic" style={{ background: artOf(x.g.mode) }}><GameIcon mode={x.g.mode} /></span>
      <span className="gr-main"><b>{MODE[x.g.mode].t}</b><small>{sub || `${x.g.id} · ${x.pl.map(p => p.name).join(', ') || 'aucun joueur'}`}</small></span>
      {big && <span className="gr-date">{fmt(x.g.createdAt)}</span>}
      <Badge s={x.g.status} />
      <Icon.chev />
    </button>
  );
}
function UserRow({ u, onClick }) {
  return (
    <button className="grow-row" onClick={onClick}>
      <Avatar id={u.id} name={u.prenom} />
      <span className="gr-main"><b>{u.prenom} {u.nom}</b><small>@{u.pseudo} · {day(u.createdAt)}</small></span>
      {u.banned && <span className="badge ban">Banni</span>}
      <Icon.chev />
    </button>
  );
}

/* ---------------- Fiche utilisateur ---------------- */
function UserPage({ id, onBack, onGame, onChanged }) {
  const toast = useToast();
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [tab, setTab] = useState('games');
  const [banning, setBanning] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const load = () => api('/admin/users/' + id).then(setD).catch(e => setErr(e.message));
  useEffect(() => { setD(null); setErr(''); load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const pg = usePages(d ? d.games : [], 8);
  if (err) return <div className="card"><button className="back-link" onClick={onBack}><Icon.back />Retour</button><p className="err">{err}</p></div>;
  if (!d) return <><div className="skeleton short" /><div className="skeleton" /></>;
  const u = d.user;
  const answers = d.games.reduce((n, x) => n + Object.keys(x.pl.find(p => p.id === u.id)?.ans || {}).length, 0);
  const photos = d.games.reduce((n, x) => n + (x.media || []).filter(m => m.by === u.id && !m.deleted).length, 0);
  async function setBan(ban) {
    setBusy(true);
    try {
      await api(`/admin/users/${u.id}/${ban ? 'ban' : 'unban'}`, ban ? { reason: reason.trim() } : {});
      toast(ban ? `${u.prenom} est banni(e)` : `Le compte de ${u.prenom} est réactivé`);
      setBanning(false); setReason(''); await load(); onChanged();
    } catch (x) { toast(x.message, false); }
    setBusy(false);
  }
  return (
    <div className="fade">
      <button className="back-link" onClick={onBack}><Icon.back />Retour</button>
      <section className={'card profile-card' + (u.banned ? ' banned' : '')} aria-label={'Fiche de ' + u.prenom}>
        <Avatar id={u.id} name={u.prenom} size="lg" />
        <div>
          <h2 className="h2">{u.prenom} {u.nom} {u.banned ? <span className="badge ban">Banni</span> : <span className="badge done">Actif</span>}</h2>
          <p className="pseudo">@{u.pseudo}</p>
          <dl className="facts-grid">
            <div><dt>Email</dt><dd>{u.email}</dd></div>
            <div><dt>Identifiant</dt><dd><code>{u.id}</code></dd></div>
            <div><dt>Inscription</dt><dd>{day(u.createdAt)}</dd></div>
            <div><dt>Ville</dt><dd>{u.city || '—'}</dd></div>
            <div><dt>Jeux 18+</dt><dd>{u.adult ? 'majorité confirmée' : 'non'}</dd></div>
            {u.banned && <div><dt>Banni le</dt><dd>{fmt(u.bannedAt)}{u.banReason ? ` · ${u.banReason}` : ''}</dd></div>}
          </dl>
        </div>
        <div className="pc-actions">
          {u.banned ? <button className="btn ghost sm" disabled={busy} onClick={() => setBan(false)}>Réactiver le compte</button>
            : <button className="btn sm danger" onClick={() => setBanning(b => !b)}>Bannir</button>}
        </div>
      </section>
      {banning && !u.banned && (
        <section className="card ban-box fade">
          <h3 className="h3">Bannir {u.prenom} ?</h3>
          <p className="muted" style={{ marginTop: 6 }}>Ses sessions sont coupées tout de suite, il ou elle ne peut plus se connecter et n'apparaît plus dans la recherche de pseudo. Ses invitations en attente sont annulées. Tu peux réactiver le compte à tout moment.</p>
          <label className="lbl" htmlFor="why">Raison (visible seulement par toi)</label>
          <input id="why" className="field" maxLength={200} value={reason} onChange={e => setReason(e.target.value)} placeholder="Ex : photos inappropriées, harcèlement…" />
          <div className="row" style={{ marginTop: 12 }}><button className="btn ghost sm" onClick={() => setBanning(false)}>Annuler</button><button className="btn sm danger" disabled={busy} onClick={() => setBan(true)}>Confirmer le bannissement</button></div>
        </section>
      )}
      <Dossier id={u.id} />
      <div className="kpis">
        <div className="kpi"><b>{d.games.length}</b><span>parties</span></div>
        <div className="kpi"><b>{d.games.filter(x => x.g.host === u.id).length}</b><span>lancées</span></div>
        <div className="kpi"><b>{d.games.filter(x => x.g.status !== 'done').length}</b><span>en cours ou en attente</span></div>
        <div className="kpi"><b>{answers}</b><span>réponses</span></div>
        <div className="kpi"><b>{photos}</b><span>photos</span></div>
      </div>
      <div className="seg-tabs" role="tablist">{[['games', 'Parties', d.games.length], ['invites', 'Invitations', d.invites.length]].map(([k, l, n]) => (
        <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}<span className="count">{n}</span></button>
      ))}</div>
      {tab === 'games' && <>
        <p className="small" style={{ margin: '12px 0 8px' }}>Clique sur une partie pour voir les participants et tous les échanges.</p>
        <div className="rows">{pg.items.map(x => (
          <GameRow key={x.g.id} x={x} big onClick={() => onGame(x.g.id)}
            sub={`${x.g.id} · ${x.g.host === u.id ? 'lancée par ' + u.prenom : 'invité(e) par ' + x.g.hostName} · avec ${x.pl.filter(p => p.id !== u.id).map(p => p.name).join(', ') || 'personne'}`} />
        ))}</div>
        {!d.games.length && <div className="empty card"><p>Aucune partie.</p></div>}
        <Pager {...pg} label="parties" />
      </>}
      {tab === 'invites' && <div className="card" style={{ marginTop: 12 }}>
        {d.invites.map((i, k) => <div key={k} className="inv-line"><span>{i.sent ? <>Envoyée à <b>@{i.to}</b></> : <>Reçue de <b>@{i.from}</b></>}</span><button className="link sm" onClick={() => onGame(i.gameId)}>{i.gameId}</button><span className="small">{fmt(i.at)}</span><InvBadge s={i.status} /></div>)}
        {!d.invites.length && <p className="small">Aucune invitation.</p>}
      </div>}
    </div>
  );
}

/* ---------------- Page d'une partie : participants et échanges ---------------- */
function GamePage({ id, onBack, onUser }) {
  const [x, setX] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { setX(null); setErr(''); api('/admin/games/' + id).then(setX).catch(e => setErr(e.message)); }, [id]);
  if (err) return <div className="card"><button className="back-link" onClick={onBack}><Icon.back />Retour</button><p className="err">{err}</p></div>;
  if (!x) return <><div className="skeleton short" /><div className="skeleton" /></>;
  const m = MODE[x.g.mode], N = x.g.qs.length, name = uid => x.pl.find(p => p.id === uid)?.name || 'Joueur';
  const r = compute(x.g, x.pl);
  const ans = (i, p) => {
    const v = p.ans?.[i];
    if (v == null) return <i className="small">pas encore répondu</i>;
    if (m.k === 'photo') return <Photo mid={v.media} caption={v.caption} own name={p.name} />;
    if (m.k === 'know') return <>{itemOf(x.g, i).o[v.s]} <span className="small">(pense que l'autre dira : {itemOf(x.g, i).o[v.g]})</span></>;
    return labelOf(x.g, x.pl, i, v);
  };
  return (
    <div className="fade">
      <button className="back-link" onClick={onBack}><Icon.back />Retour</button>
      <section className="card game-head">
        <span className="mini-ic xl" style={{ background: artOf(x.g.mode) }}><GameIcon mode={x.g.mode} /></span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 className="h2">{m.t} <Badge s={x.g.status} /></h2>
          <p className="muted">Code <code>{x.g.id}</code> · lancée par {x.g.hostName} · créée le {fmt(x.g.createdAt)}{x.g.doneAt ? ' · terminée le ' + fmt(x.g.doneAt) : ''}</p>
        </div>
        {r.headline != null && <div className="score-pill"><b>{r.headline}%</b><span>{r.label || 'score'}</span></div>}
      </section>

      <h3 className="sect">Participants ({x.pl.length})</h3>
      <div className="people-grid">{x.pl.map(p => (
        <button key={p.id} className="person-card" onClick={() => onUser(p.id)} title="Ouvrir la fiche">
          <Avatar id={p.id} name={p.name} />
          <span><b>{p.name}{p.id === x.g.host ? ' · hôte' : ''}</b><small className="pseudo">@{p.pseudo}</small><small>{p.email}</small></span>
          <span className="pc-side">{p.banned && <span className="badge ban">Banni</span>}{x.g.state?.engine === 'live' ? <small>{new Set(Object.keys(x.g.state.ans || {}).filter(k => k.endsWith(':' + p.id)).map(k => k.split(/[~:]/)[0])).size}/{x.g.state.n || N} manches jouées</small> : N > 0 && <small>{p.answered.length}/{N} réponses</small>}</span>
        </button>
      ))}{!x.pl.length && <p className="small">Personne n'a encore rejoint.</p>}</div>

      {x.media?.length > 0 && <>
        <h3 className="sect">Photos partagées ({x.media.length})</h3>
        <div className="adm-photos">{x.media.map(md => (
          <div key={md.id} className="adm-photo">
            {md.deleted ? <div className="photo-box pending"><span>Photo supprimée</span></div> : <Photo mid={md.id} own name={name(md.by)} />}
            <small><b>{name(md.by)}</b> · {md.q != null && md.q >= 0 ? `manche ${md.q + 1} · ` : ''}{fmt(Number(md.at))}{md.reported ? ' · signalée' : ''}</small>
          </div>))}</div>
      </>}
      <AdminGameState x={x} />
      {x.results?.length > 0 && <>
        <h3 className="sect">Vainqueurs ({x.results.length})</h3>
        <div className="card small"><ol className="admin-log">{x.results.map((r, k) => <li key={k}><b>{r.round ? `Manche ${r.round}` : 'Partie'}</b><span className="av-val"><span>{r.draw ? 'Égalité' : `🏆 ${name(r.winner)}`}</span><span><small>le</small> {fmt(r.at)}</span></span></li>)}</ol></div>
      </>}
      {x.feedback?.length > 0 && <p className="small">Avis : {x.feedback.map(f => `${name(f.by)} ${f.liked ? '👍' : '👎'}${f.comment ? ` « ${f.comment} »` : ''}`).join(' · ')}</p>}
      {m.k === 'q25' && <>
        <h3 className="sect">Échanges ({x.moves.length})</h3>
        <div className="card">
          <p><b>Mot secret :</b> {x.g.secret || 'pas encore choisi'}{x.g.result ? ` · ${x.g.result === 'guesser' ? 'trouvé' : 'pas trouvé'}` : ''}</p>
          <div className="transcript">{x.moves.map((mv, k) => (
            <div key={k} className="tr-line"><span className="tr-n">{k + 1}</span><div><small>{name(mv.by)} · {mv.kind === 'guess' ? 'proposition' : 'question'} · {fmt(mv.at)}</small><p>{mv.text}</p></div><span className={'badge ' + (mv.answer === 'oui' || mv.answer === 'correct' ? 'done' : mv.answer ? 'ban' : 'wait')}>{mv.answer || 'en attente'}</span></div>
          ))}{!x.moves.length && <p className="small">Aucune question pour l'instant.</p>}</div>
        </div>
      </>}

      {N > 0 && !x.g.state?.engine && <>
        <h3 className="sect">Échanges ({N} question{N > 1 ? 's' : ''})</h3>
        <div className="rows">{range(N).map(i => (
          <details key={i} className="gi qa" open={i < 3}>
            <summary><b><span className="qn">{i + 1}</span>{itemOf(x.g, i).q}</b><span className="small">{x.pl.filter(p => p.ans?.[i] != null).length}/{x.pl.length}</span></summary>
            <div className="qa-grid">{x.pl.map(p => <div key={p.id} className="qa-cell"><small>{p.name}</small><div>{ans(i, p)}</div></div>)}</div>
          </details>
        ))}</div>
      </>}
      {m.k === 'open' && <div className="card" style={{ marginTop: 14 }}><p className="muted">Le jeu n'a pas encore été choisi.</p></div>}
      {x.rounds?.length > 0 && <>
        <h3 className="sect">Tours joués ({x.rounds.length})</h3>
        <div className="rows">{x.rounds.map(r => (
          <div key={r.n} className="card admin-round">
            <p className="small"><b>Tour {r.n + 1}</b> · {name(r.asker)} → {name(r.target)}{r.choice ? ` · ${r.choice === 'action' ? 'Action' : 'Vérité'}` : ''} · {r.status === 'done' ? 'terminé' : 'en cours'} · {fmt(r.at)}</p>
            {r.prompt && <p><b>{r.options ? 'Question' : 'Demande'} :</b> {r.prompt}</p>}
            {r.options && <p className="small">Réponses : {r.options.map((o, k) => `${o} (${Object.entries(r.answers || {}).filter(([, v]) => v === k).map(([u]) => name(u)).join(', ') || '—'})`).join(' · ')}</p>}
            {r.answer?.pass && <p className="muted">A passé son tour</p>}
            {r.answer?.text && <p><b>Réponse :</b> {r.answer.text}</p>}
            {r.answer?.media && <Photo mid={r.answer.media} caption={r.answer.caption} own name={name(r.target)} />}
            {r.reaction && <p className="small">Réaction : {r.reaction}</p>}
          </div>
        ))}</div>
      </>}

      {x.an?.data && <div className="ai"><h3>{x.an.data.titre || 'Analyse'}</h3><p>{x.an.data.resume}</p></div>}
      {x.invites.length > 0 && <>
        <h3 className="sect">Invitations</h3>
        <div className="card">{x.invites.map((i, k) => <div key={k} className="inv-line"><span><b>@{i.from}</b> → <b>@{i.to}</b></span><span className="small">{fmt(i.at)}</span><InvBadge s={i.status} /></div>)}</div>
      </>}
    </div>
  );
}

/* ---------------- Signalements ---------------- */
function Reports({ reported, onGame, onUser }) {
  return (
    <div className="fade">
      <p className="muted" style={{ marginBottom: 14 }}>Photos signalées par les joueurs. Supprime celles qui enfreignent les règles (nudité, contenu choquant, personne non consentante) et bannis l'auteur si besoin depuis sa fiche.</p>
      {!reported.length && <div className="empty card"><span className="empty-ic"><Icon.check /></span><h2 className="h3">Rien à vérifier</h2><p className="muted">Aucune photo signalée pour l'instant.</p></div>}
      <div className="photo-grid">{reported.map(m => (
        <div key={m.id} className="card report-card">
          <Photo mid={m.id} own name="joueur" />
          <p className="small" style={{ marginTop: 8 }}>Par <button className="link-plain" onClick={() => onUser(m.by)}>{(m.pl.find(p => p.id === m.by) || {}).name || 'joueur'}</button> · partie <button className="link-plain" onClick={() => onGame(m.g.id)}>{m.g.id}</button></p>
        </div>
      ))}</div>
    </div>
  );
}

/* ---------------- Outils ---------------- */
// photos des vieilles parties : effacées automatiquement après 90 jours, ou maintenant à la demande
function Purge() {
  const [days, setDays] = useState(90);
  const [r, setR] = useState(null);
  const [busy, setBusy] = useState(false);
  async function run() { if (!confirm(`Effacer définitivement les photos des parties terminées depuis plus de ${days} jours ?`)) return; setBusy(true); try { setR(await api('/admin/media/purge', { days })); } catch (x) { setR({ error: x.message }); } setBusy(false); }
  return (
    <div className="card">
      <h2 className="h3">Effacer les anciennes photos</h2>
      <p className="muted">Chaque jour, les photos des parties terminées depuis plus de 90 jours sont effacées du stockage. Tu peux le faire maintenant avec un autre délai.</p>
      <div className="row" style={{ marginTop: 12 }}>
        <select className="field" style={{ width: 'auto' }} value={days} onChange={e => setDays(Number(e.target.value))}>{[7, 30, 60, 90, 180, 365].map(d => <option key={d} value={d}>{d} jours</option>)}</select>
        <button className="btn sm ghost" disabled={busy} onClick={run}><Icon.trash />{busy ? 'Effacement…' : 'Effacer'}</button>
      </div>
      {r && <p className="small" style={{ marginTop: 8 }}>{r.error || `${r.purged} photo${r.purged > 1 ? 's' : ''} effacée${r.purged > 1 ? 's' : ''}.`}</p>}
    </div>
  );
}

function Tools() {
  const [r, setR] = useState(null);
  const [busy, setBusy] = useState(false);
  async function run() { setBusy(true); try { setR(await api('/admin/storage-test', {})); } catch (x) { setR({ ok: false, error: x.message }); } setBusy(false); }
  const line = (ok, label) => <li className={ok ? 'ok' : 'ko'}>{ok ? <Icon.check /> : <Icon.x />}{label}</li>;
  return (
    <div className="cols fade">
      <div className="card">
        <h2 className="h3">Tester l'envoi de photos</h2>
        <p className="muted">Envoie une image de test sur le stockage, la relit par lien privé puis la supprime. Rien n'est visible par les joueurs.</p>
        <button className="btn sm" style={{ marginTop: 12 }} disabled={busy} onClick={run}><Icon.camera />{busy ? 'Test en cours…' : 'Lancer le test'}</button>
        {r && <ul className="test-list fade">
          {line(r.configured, r.configured ? 'Stockage R2 configuré' : 'R2 non configuré (variables manquantes)')}
          {line(r.upload, 'Envoi de l\'image')}
          {line(r.read, 'Lecture par lien privé' + (r.readStatus ? ` (${r.readStatus})` : ''))}
          {line(r.delete, 'Suppression')}
          <li className={r.ok ? 'ok' : 'ko'}><b>{r.ok ? `Tout fonctionne (${r.ms} ms)` : r.simulated && !r.error ? 'Test simulé : ajoute les variables R2 dans Vercel' : 'Problème : ' + (r.error || 'voir les étapes')}</b></li>
        </ul>}
      </div>
      <Purge />
      <div className="card">
        <h2 className="h3">État du service</h2>
        <p className="muted">Vérifie en un clic la base de données, les emails, le stockage et le compte admin.</p>
        <a className="btn ghost sm" style={{ marginTop: 12 }} href="/api/health" target="_blank" rel="noopener">Ouvrir /api/health</a>
      </div>
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { MODES, MODE, range, itemOf, labelOf, compute } from '../../shared/content.js';
import { api, usePages, Pager, Icon, Avatar } from '../lib.jsx';
import { Photo } from '../components/Photo.jsx';

const ansText = (x, i, p) => {
  const m = MODE[x.g.mode], it = itemOf(x.g, i), v = p.ans?.[i];
  if (v == null) return '';
  if (m.k === 'know') return `${it.o[v.s]} (devine : ${it.o[v.g]})`;
  return labelOf(x.g, x.pl, i, v);
};

// Tableau de bord réservé à l'administrateur (vérifié par le serveur).
export default function Admin() {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [mode, setMode] = useState('');
  const [sel, setSel] = useState(null); // utilisateur ouvert en détail
  const load = () => { setErr(''); api('/admin/overview').then(d => setData({ games: d.games.map(x => ({ ...x, r: compute(x.g, x.pl) })), users: d.users })).catch(x => setErr(x.message)); };
  useEffect(load, []);

  const stats = useMemo(() => {
    if (!data) return null;
    const names = new Map(), byMode = {}; let answers = 0, cS = 0, cN = 0, fS = 0, fN = 0;
    for (const x of data.games) {
      byMode[x.g.mode] = (byMode[x.g.mode] || 0) + 1;
      for (const p of x.pl) { const k = (p.name || '').trim().toLowerCase(); if (k) names.set(k, { n: p.name, c: (names.get(k)?.c || 0) + 1 }); answers += Object.keys(p.ans || {}).length; }
      if (x.r.headline != null && x.pl.length > 1) { if (MODE[x.g.mode].sc === 'fid') { fS += x.r.headline; fN++; } else { cS += x.r.headline; cN++; } }
    }
    return { byMode: Object.entries(byMode).sort((a, b) => b[1] - a[1]), top: [...names.values()].sort((a, b) => b.c - a.c).slice(0, 8), answers, compl: cN ? Math.round(cS / cN) : null, fid: fN ? Math.round(fS / fN) : null };
  }, [data]);

  const s = q.toLowerCase();
  const games = !data ? [] : data.games.filter(x => (!mode || x.g.mode === mode) && (!s || [x.g.id, MODE[x.g.mode].t, x.g.secret || '', ...x.pl.map(p => p.name), ...x.pl.flatMap(p => Object.keys(p.ans || {}).map(i => ansText(x, +i, p))), ...(x.moves || []).map(m => m.text)].join(' ').toLowerCase().includes(s)));
  const users = !data ? [] : data.users.filter(u => !s || [u.prenom, u.nom, u.email, u.city, u.pseudo, u.id].join(' ').toLowerCase().includes(s));
  const reported = !data ? [] : data.games.flatMap(x => (x.media || []).filter(m => m.reported && !m.deleted).map(m => ({ ...m, g: x.g, pl: x.pl })));
  const gp = usePages(games, 10), up = usePages(users, 10);

  if (err) return <><h1 className="title">Tableau de bord</h1><p className="err">{err}</p><button className="btn" onClick={load}>Réessayer</button></>;
  if (!data) return <><h1 className="title">Tableau de bord</h1><p className="pulse">Chargement de toutes les parties…</p></>;

  const maxM = Math.max(1, ...stats.byMode.map(x => x[1])), maxP = Math.max(1, ...stats.top.map(t => t.c));

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <div><h1 className="h1">Tableau de bord</h1><p className="lead">Vue d'ensemble des joueurs, des parties et de toutes les réponses. Clique sur un utilisateur pour voir toutes ses parties.</p></div><button className="btn ghost sm" onClick={load}>Actualiser</button>
      </div>
      {reported.length > 0 && (
        <div className="card alert-card">
          <h3 className="h3"><Icon.flag /> Photos signalées ({reported.length})</h3>
          <p className="muted">À vérifier : supprime toute photo qui enfreint les règles (nudité, contenu choquant, personne non consentante).</p>
          <div className="photo-grid" style={{ marginTop: 12 }}>{reported.map(m => (
            <div key={m.id}><small className="who-label">{(m.pl.find(p => p.id === m.by) || {}).name} · {m.g.id}</small><Photo mid={m.id} own name="joueur" /></div>
          ))}</div>
        </div>
      )}
      <div className="cols" style={{ marginBottom: 16 }}>
        <UserFinder users={data.users} onPick={u => setSel(u)} />
        <StorageTest />
      </div>
      {sel && <UserDetail u={sel} onClose={() => setSel(null)} />}
      <div className="kpis">
        <div className="kpi hl"><b>{data.games.length}</b><span>parties jouées</span></div>
        <div className="kpi"><b>{data.users.length}</b><span>comptes inscrits</span></div>
        <div className="kpi"><b>{data.games.filter(x => x.g.status === 'done').length}</b><span>parties terminées</span></div>
        <div className="kpi"><b>{stats.answers}</b><span>réponses données</span></div>
        <div className="kpi"><b>{stats.compl != null ? stats.compl + '%' : '–'}</b><span>complicité moyenne</span></div>
        <div className="kpi"><b>{stats.fid != null ? stats.fid + '%' : '–'}</b><span>confiance moyenne</span></div>
      </div>
      <div className="cols">
        <div className="card"><h3 style={{ marginBottom: 12 }}>Jeux les plus joués</h3><div className="bars">
          {stats.byMode.map(([k, v]) => <div key={k}><span>{MODE[k].t}</span><i><b style={{ width: v / maxM * 100 + '%' }} /></i><span>{v}</span></div>)}
          {!stats.byMode.length && <p className="small">Aucune partie pour l'instant.</p>}
        </div></div>
        <div className="card"><h3 style={{ marginBottom: 12 }}>Joueurs les plus actifs</h3><div className="bars">
          {stats.top.map(t => <div key={t.n}><span>{t.n}</span><i><b style={{ width: t.c / maxP * 100 + '%' }} /></i><span>{t.c}</span></div>)}
          {!stats.top.length && <p className="small">Personne encore.</p>}
        </div></div>
      </div>
      <div className="filters">
        <div><label className="lbl" htmlFor="aq">Rechercher : prénom, pseudo, email, identifiant, code, jeu, mot dans une réponse</label><input id="aq" className="field" value={q} onChange={e => { setQ(e.target.value); gp.setPage(0); up.setPage(0); }} placeholder="Ex : Sarah, ND-7K3QP, jaloux" /></div>
        <div><label className="lbl" htmlFor="am">Jeu</label><select id="am" className="field" value={mode} onChange={e => { setMode(e.target.value); gp.setPage(0); }}><option value="">Tous les jeux</option>{MODES.map(x => <option key={x.id} value={x.id}>{x.t}</option>)}</select></div>
      </div>
      <div className="card"><h3 style={{ marginBottom: 10 }}>Utilisateurs ({users.length})</h3><div className="users">
        {up.items.map(u => <button key={u.id} className="user-row" onClick={() => { setSel(u); window.scrollTo({ top: 0, behavior: 'smooth' }); }}><b>{u.prenom} {u.nom} <span className="pseudo">@{u.pseudo}</span></b><span className="small">{u.games} partie{u.games > 1 ? 's' : ''} · voir</span><small>{u.email} · {u.city || 'ville non renseignée'} · inscrit le {new Date(u.createdAt).toLocaleDateString('fr-FR')}{u.adult ? ' · 18+' : ''}</small></button>)}
        {!users.length && <p className="small">Aucun compte.</p>}
      </div></div>
      <Pager {...up} label="utilisateurs" />
      <h3 className="sect">Parties ({games.length})</h3>
      <div className="list">{gp.items.map(x => {
        const m = MODE[x.g.mode];
        return (
          <details key={x.g.id} className="gi">
            <summary><b>{x.g.id} · {m.t}</b><span className="sc">{x.r.headline != null ? x.r.headline + '%' : ''}</span>
              <span className="sub">{x.pl.map(p => p.name).join(', ') || 'aucun joueur'} · {new Date(x.g.createdAt).toLocaleString('fr-FR')} · {x.g.status === 'done' ? 'terminée' : x.g.status === 'play' ? 'en cours' : "salle d'attente"}</span></summary>
            {x.an?.data && <div className="ai" style={{ margin: '12px 0' }}><h3>{x.an.data.titre || 'Analyse'}</h3><p>{x.an.data.resume}</p></div>}
            {m.k === 'q25' && <div className="card" style={{ padding: 12, marginTop: 10 }}><b>Mot secret : {x.g.secret || 'pas encore choisi'}</b>{x.g.result && <span className="small"> · {x.g.result === 'guesser' ? 'trouvé' : 'pas trouvé'}</span>}<div className="answers">{(x.moves || []).map((mv, k) => <div key={k}><small>{(x.pl.find(p => p.id === mv.by) || {}).name} · {mv.kind === 'guess' ? 'proposition' : 'question ' + (k + 1)}</small>{mv.text} <b>{mv.answer ? '→ ' + mv.answer : '(en attente)'}</b></div>)}</div></div>}
            <div className="list" style={{ marginTop: 10 }}>{range(x.g.qs.length).map(i => (
              <div key={i} className="card" style={{ padding: 12 }}><b>{itemOf(x.g, i).q}</b><div className="answers">{x.pl.map(p => <div key={p.id}><small>{p.name}</small><Answer x={x} i={i} p={p} /></div>)}</div></div>
            ))}</div>
          </details>
        );
      })}</div>
      <Pager {...gp} label="parties" />
    </>
  );
}

// Réponse d'un joueur (texte, choix ou photo)
function Answer({ x, i, p }) {
  const v = p.ans?.[i];
  if (v == null) return <i>pas de réponse</i>;
  if (MODE[x.g.mode].k === 'photo') return <Photo mid={v.media} caption={v.caption} own name={p.name} />;
  return <>{ansText(x, i, p)}</>;
}

// Recherche rapide d'un utilisateur (prénom, nom, pseudo, email, identifiant).
function UserFinder({ users, onPick }) {
  const [q, setQ] = useState('');
  const t = q.trim().toLowerCase().replace(/^@/, '');
  const hits = t.length < 1 ? [] : users.filter(u => [u.prenom, u.nom, u.pseudo, u.email, u.id].join(' ').toLowerCase().includes(t)).slice(0, 6);
  return (
    <div className="card">
      <h3 className="h3">Rechercher un utilisateur</h3>
      <p className="muted">Prénom, pseudo, email ou identifiant. Ouvre sa fiche pour tout voir : parties, réponses, photos, invitations.</p>
      <div className="search" style={{ marginTop: 10 }}><Icon.search /><input className="field" value={q} onChange={e => setQ(e.target.value)} placeholder="Ex : sarah, @richo_51586, u_…" aria-label="Rechercher un utilisateur" /></div>
      {t && <div className="users" style={{ marginTop: 10 }}>{hits.map(u => (
        <button key={u.id} className="user-row" onClick={() => { onPick(u); setQ(''); window.scrollTo({ top: 0, behavior: 'smooth' }); }}><b>{u.prenom} {u.nom} <span className="pseudo">@{u.pseudo}</span></b><span className="small">{u.games} partie{u.games > 1 ? 's' : ''}</span><small>{u.email}</small></button>
      ))}{!hits.length && <p className="small">Aucun utilisateur trouvé.</p>}</div>}
    </div>
  );
}

// Test du stockage des photos (R2) : envoi, lecture, suppression d'une petite image.
function StorageTest() {
  const [r, setR] = useState(null);
  const [busy, setBusy] = useState(false);
  async function run() { setBusy(true); try { setR(await api('/admin/storage-test', {})); } catch (x) { setR({ ok: false, error: x.message }); } setBusy(false); }
  const line = (ok, label) => <li className={ok ? 'ok' : 'ko'}>{ok ? <Icon.check /> : <Icon.x />}{label}</li>;
  return (
    <div className="card">
      <h3 className="h3">Tester l'envoi de photos</h3>
      <p className="muted">Envoie une image de test sur le stockage, la relit puis la supprime. Rien n'est visible par les joueurs.</p>
      <button className="btn sm" style={{ marginTop: 10 }} disabled={busy} onClick={run}><Icon.camera />{busy ? 'Test en cours…' : 'Lancer le test'}</button>
      {r && <ul className="test-list fade">
        {line(r.configured, r.configured ? 'Stockage R2 configuré' : 'R2 non configuré (variables manquantes)')}
        {line(r.upload, 'Envoi de l\'image')}
        {line(r.read, 'Lecture par lien privé' + (r.readStatus ? ` (${r.readStatus})` : ''))}
        {line(r.delete, 'Suppression')}
        <li className={r.ok ? 'ok' : 'ko'}><b>{r.ok ? `Tout fonctionne (${r.ms} ms)` : r.simulated && !r.error ? 'Test simulé : ajoute les variables R2 dans Vercel pour stocker les vraies photos' : 'Problème : ' + (r.error || 'voir les étapes ci-dessus')}</b></li>
      </ul>}
    </div>
  );
}

// Fiche d'un utilisateur : identité, et toutes ses parties avec ses réponses (chargées depuis le serveur).
function UserDetail({ u, onClose }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { setD(null); api('/admin/users/' + u.id).then(x => setD({ ...x, games: x.games.map(g => ({ ...g, r: compute(g.g, g.pl) })) })).catch(e => setErr(e.message)); }, [u.id]);
  const mine = d ? d.games : [];
  const pg = usePages(mine, 5);
  const answers = mine.reduce((n, x) => n + Object.keys(x.pl.find(p => p.id === u.id)?.ans || {}).length, 0);
  const photos = mine.reduce((n, x) => n + (x.media || []).filter(m => m.by === u.id && !m.deleted).length, 0);
  return (
    <section className="card user-detail fade" aria-label={'Fiche de ' + u.prenom}>
      <div className="ud-head">
        <Avatar id={u.id} name={u.prenom} size="lg" />
        <div style={{ flex: 1 }}>
          <h2 className="h2">{u.prenom} {u.nom}</h2>
          <p className="pseudo">@{u.pseudo}</p>
          <p className="small">{u.email} · <code>{u.id}</code> · inscrit le {new Date(u.createdAt).toLocaleDateString('fr-FR')}{u.adult ? ' · 18+ confirmé' : ''}</p>
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Fermer la fiche"><Icon.x /></button>
      </div>
      {err && <p className="err">{err}</p>}
      {!d && !err && <div className="skeleton short" />}
      {d && <>
        <div className="kpis"><div className="kpi"><b>{mine.length}</b><span>parties</span></div><div className="kpi"><b>{mine.filter(x => x.g.host === u.id).length}</b><span>lancées</span></div><div className="kpi"><b>{answers}</b><span>réponses</span></div><div className="kpi"><b>{photos}</b><span>photos</span></div></div>
        {d.invites.length > 0 && <details className="gi" style={{ marginBottom: 10 }}><summary><b>Invitations ({d.invites.length})</b><span /><span className="sub">envoyées et reçues</span></summary>
          <div className="answers">{d.invites.map((i, k) => <div key={k}><small>{new Date(i.at).toLocaleString('fr-FR')} · {i.gameId}</small>{i.sent ? `Envoyée à @${i.to}` : `Reçue de @${i.from}`} · <b>{{ pending: 'en attente', accepted: 'acceptée', declined: 'refusée' }[i.status]}</b></div>)}</div></details>}
        {!mine.length && <p className="muted">Aucune partie pour l'instant.</p>}
        <div className="list">{pg.items.map(x => {
          const m = MODE[x.g.mode], me = x.pl.find(p => p.id === u.id);
          return (
            <details key={x.g.id} className="gi">
              <summary><b>{m.t} · {x.g.id}</b><span className="sc">{x.r.headline != null ? x.r.headline + '%' : ''}</span>
                <span className="sub">{x.g.host === u.id ? 'lancée' : 'invité(e) par ' + x.g.hostName} · avec {x.pl.filter(p => p.id !== u.id).map(p => p.name).join(', ') || 'personne'} · {new Date(x.g.createdAt).toLocaleDateString('fr-FR')} · {x.g.status === 'done' ? 'terminée' : x.g.status === 'play' ? 'en cours' : 'en attente'}</span></summary>
              {m.k === 'q25' && <div className="answers">{(x.moves || []).filter(mv => mv.by === u.id).map((mv, k) => <div key={k}><small>{mv.kind === 'guess' ? 'proposition' : 'question'}</small>{mv.text} <b>{mv.answer ? '→ ' + mv.answer : ''}</b></div>)}{x.g.host === u.id && <div><small>mot secret</small>{x.g.secret || '—'}</div>}</div>}
              <div className="answers">{range(x.g.qs.length).map(i => <div key={i}><small>{itemOf(x.g, i).q}</small><Answer x={x} i={i} p={me} /></div>)}</div>
            </details>
          );
        })}</div>
        <Pager {...pg} label="parties de l'utilisateur" />
      </>}
    </section>
  );
}

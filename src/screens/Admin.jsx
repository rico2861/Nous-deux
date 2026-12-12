import { useEffect, useMemo, useState } from 'react';
import { MODES, MODE, range, itemOf, labelOf, compute } from '../../shared/content.js';
import { api, usePages, Pager } from '../lib.jsx';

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
  const users = !data ? [] : data.users.filter(u => !s || [u.prenom, u.nom, u.email, u.city].join(' ').toLowerCase().includes(s));
  const gp = usePages(games, 10), up = usePages(users, 10);

  if (err) return <><h1 className="title">Tableau de bord</h1><p className="err">{err}</p><button className="btn" onClick={load}>Réessayer</button></>;
  if (!data) return <><h1 className="title">Tableau de bord</h1><p className="pulse">Chargement de toutes les parties…</p></>;

  const maxM = Math.max(1, ...stats.byMode.map(x => x[1])), maxP = Math.max(1, ...stats.top.map(t => t.c));

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <div><h1 className="h1">Tableau de bord</h1><p className="lead">Vue d'ensemble des joueurs, des parties et de toutes les réponses.</p></div><button className="btn ghost sm" onClick={load}>Actualiser</button>
      </div>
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
        <div><label className="lbl" htmlFor="aq">Rechercher : prénom, nom, email, ville, code, jeu, mot dans une réponse</label><input id="aq" className="field" value={q} onChange={e => { setQ(e.target.value); gp.setPage(0); up.setPage(0); }} placeholder="Ex : Sarah, ND-7K3QP, jaloux" /></div>
        <div><label className="lbl" htmlFor="am">Jeu</label><select id="am" className="field" value={mode} onChange={e => { setMode(e.target.value); gp.setPage(0); }}><option value="">Tous les jeux</option>{MODES.map(x => <option key={x.id} value={x.id}>{x.t}</option>)}</select></div>
      </div>
      <div className="card"><h3 style={{ marginBottom: 10 }}>Utilisateurs ({users.length})</h3><div className="users">
        {up.items.map(u => <div key={u.id}><b>{u.prenom} {u.nom}{u.role === 'admin' ? ' · admin' : ''}</b><span className="small">{u.games} partie{u.games > 1 ? 's' : ''}</span><small>{u.email} · {u.city || 'ville non renseignée'} · inscrit le {new Date(u.createdAt).toLocaleDateString('fr-FR')}</small></div>)}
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
              <div key={i} className="card" style={{ padding: 12 }}><b>{itemOf(x.g, i).q}</b><div className="answers">{x.pl.map(p => <div key={p.id}><small>{p.name}</small>{ansText(x, i, p) || <i>pas de réponse</i>}</div>)}</div></div>
            ))}</div>
          </details>
        );
      })}</div>
      <Pager {...gp} label="parties" />
    </>
  );
}

import { useState } from 'react';
import { MODES, pickQs } from '../../shared/content.js';
import { api, artOf, META, CATS, useToast, Icon } from '../lib.jsx';

// Catalogue : tous les jeux, avec recherche et filtres par catégorie.
export default function Games({ onOpen, canPlay = true }) {
  const toast = useToast();
  const [cat, setCat] = useState('Tous');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(null);
  const s = q.trim().toLowerCase();
  const list = MODES.filter(m => (cat === 'Tous' || META[m.id].cat === cat) && (!s || (m.t + ' ' + m.s + ' ' + META[m.id].cat).toLowerCase().includes(s)));

  async function play(mode) {
    setBusy(mode);
    try { const d = await api('/games', { mode, qs: pickQs(mode) }); onOpen(d.game.id); }
    catch (x) { toast(x.message, false); setBusy(null); }
  }

  return (
    <>
      <header className="page-head">
        <div><h1 className="h1">Les jeux</h1><p className="lead">{MODES.length} jeux pour rire, vous confier et tester votre complicité. Chaque partie se joue à deux ou plus, chacun sur son téléphone.</p></div>
      </header>
      <div className="toolbar">
        <div className="search"><Icon.search /><label htmlFor="gq" className="sr">Rechercher un jeu</label><input id="gq" className="field" placeholder="Rechercher un jeu" value={q} onChange={e => setQ(e.target.value)} /></div>
        <div className="chips" role="group" aria-label="Catégories">{CATS.map(c => (
          <button key={c} className="chip" aria-pressed={cat === c} onClick={() => setCat(c)}>{c}</button>
        ))}</div>
      </div>
      {!list.length && <div className="empty card"><p>Aucun jeu ne correspond à ta recherche.</p><button className="btn ghost sm" onClick={() => { setQ(''); setCat('Tous'); }}>Tout afficher</button></div>}
      <div className="game-grid">{list.map(m => {
        const meta = META[m.id];
        return (
          <article key={m.id} className="game-tile">
            <div className="tile-art" style={{ background: artOf(m.id) }}><span>{m.m}</span>{m.hot && <em>Populaire</em>}</div>
            <div className="tile-body">
              <span className="tag">{meta.cat}</span>
              <h2 className="h3">{m.t}</h2>
              <p className="muted">{meta.how}</p>
              <ul className="facts"><li><Icon.list />{meta.q} questions</li><li><Icon.clock />{meta.min} min</li><li><Icon.users />2 à 8 joueurs</li></ul>
              {canPlay && <button className="btn full" disabled={!!busy} onClick={() => play(m.id)}>{busy === m.id ? 'Création…' : 'Lancer une partie'}</button>}
            </div>
          </article>
        );
      })}</div>
    </>
  );
}

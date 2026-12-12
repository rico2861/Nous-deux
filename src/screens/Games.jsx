import { useState } from 'react';
import { MODES, pickQs, isAdult } from '../../shared/content.js';
import { api, artOf, META, useToast, Icon, usePages, Pager, GameIcon } from '../lib.jsx';
import Rules from '../components/Rules.jsx';
import AgeGate from '../components/AgeGate.jsx';
import InviteFlow from '../components/Invite.jsx';

const CATS = ['Tous', 'Tendance', ...new Set(Object.values(META).map(m => m.cat).filter(c => c !== 'Tendance'))];

// Catalogue : tous les jeux, avec recherche, catégories, règles et pages.
export default function Games({ me, setMe, onOpen, canPlay = true }) {
  const toast = useToast();
  const [cat, setCat] = useState('Tous');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(null);
  const [rules, setRules] = useState(null);
  const [gate, setGate] = useState(null);
  const [inviting, setInviting] = useState(false);
  const s = q.trim().toLowerCase();
  const list = MODES.filter(m => (cat === 'Tous' || META[m.id].cat === cat) && (!s || (m.t + ' ' + m.s + ' ' + META[m.id].cat).toLowerCase().includes(s)));
  const pg = usePages(list, 9);

  async function play(mode, adultOk) {
    if (isAdult(mode) && !me?.adult && !adultOk) { setRules(null); return setGate(mode); }
    setBusy(mode); setRules(null);
    try { const d = await api('/games', { mode, qs: pickQs(mode) }); onOpen(d.game.id); }
    catch (x) { toast(x.message, false); setBusy(null); }
  }
  const pick = c => { setCat(c); pg.setPage(0); };

  return (
    <>
      <header className="page-head">
        <div><h1 className="h1">Les jeux</h1><p className="lead">{MODES.length} jeux pour rire, vous confier et tester votre complicité, dont les tendances du moment. Chaque partie se joue à distance, chacun sur son téléphone.</p></div>
        {canPlay && <button className="btn" onClick={() => setInviting(true)}><Icon.users />Inviter à jouer</button>}
      </header>
      <div className="toolbar">
        <div className="search"><Icon.search /><label htmlFor="gq" className="sr">Rechercher un jeu</label><input id="gq" className="field" placeholder="Rechercher un jeu" value={q} onChange={e => { setQ(e.target.value); pg.setPage(0); }} /></div>
        <div className="chips" role="group" aria-label="Catégories">{CATS.map(c => (
          <button key={c} className={'chip' + (c === 'Tendance' ? ' hot' : '')} aria-pressed={cat === c} onClick={() => pick(c)}>{c}</button>
        ))}</div>
      </div>
      {!list.length && <div className="empty card"><p>Aucun jeu ne correspond à ta recherche.</p><button className="btn ghost sm" onClick={() => { setQ(''); pick('Tous'); }}>Tout afficher</button></div>}
      <div className="game-grid">{pg.items.map(m => {
        const meta = META[m.id];
        return (
          <article key={m.id} className="game-tile">
            <div className="tile-art" style={{ background: artOf(m.id) }}><GameIcon mode={m.id} className="lg" />{m.adult ? <em>18+</em> : m.trend ? <em>Tendance</em> : m.hot ? <em>Populaire</em> : null}</div>
            <div className="tile-body">
              <span className="tag">{meta.cat}</span>
              <h2 className="h3">{m.t}</h2>
              <p className="muted">{meta.how}</p>
              <ul className="facts"><li><Icon.list />{meta.q} questions</li><li><Icon.clock />{meta.min} min</li><li><Icon.users />{m.k === 'q25' ? '2 joueurs' : '2 à 8'}</li></ul>
              <div className="tile-actions">
                <button className="btn ghost sm" onClick={() => setRules(m.id)}><Icon.book />Règles</button>
                {canPlay && <button className="btn sm grow" disabled={!!busy} onClick={() => play(m.id)}>{busy === m.id ? 'Création…' : 'Lancer'}</button>}
              </div>
            </div>
          </article>
        );
      })}</div>
      <Pager {...pg} label="jeux" />
      {inviting && <InviteFlow me={me} setMe={setMe} onClose={() => setInviting(false)} onOpen={onOpen} />}
      {gate && <AgeGate onCancel={() => setGate(null)} onDone={u => { setMe(u); const g = gate; setGate(null); setTimeout(() => play(g, true), 0); }} />}
      {rules && <Rules mode={rules} onClose={() => setRules(null)} onPlay={canPlay ? () => play(rules) : null} />}
    </>
  );
}

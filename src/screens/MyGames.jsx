import { useEffect, useState } from 'react';
import { MODE } from '../../shared/content.js';
import { api, artOf, Icon } from '../lib.jsx';

const STATUS = { lobby: ['En attente', 'wait'], play: ['En cours', 'live'], done: ['Terminée', 'done'] };

export default function MyGames({ onOpen, goPlay }) {
  const [games, setGames] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { api('/games/mine').then(d => setGames(d.games)).catch(x => setErr(x.message)); }, []);
  return (
    <>
      <header className="page-head"><div><h1 className="h1">Mes parties</h1><p className="lead">Reprends une partie en cours ou revois vos réponses.</p></div></header>
      {err && <p className="err">{err}</p>}
      {!games && !err && <div className="list">{[0, 1, 2].map(k => <div key={k} className="skeleton row" />)}</div>}
      {games && !games.length && (
        <div className="empty card">
          <span className="empty-ic"><Icon.list /></span>
          <h2 className="h3">Pas encore de partie</h2>
          <p className="muted">Lance ton premier jeu, puis envoie le lien à ton amour.</p>
          <button className="btn" onClick={goPlay}>Choisir un jeu</button>
        </div>
      )}
      {games?.length > 0 && <div className="list">{games.map(g => {
        const [label, cls] = STATUS[g.status] || STATUS.lobby;
        return (
          <button key={g.id} className="item" onClick={() => onOpen(g.id)}>
            <span className="ic" style={{ background: artOf(g.mode) }}>{MODE[g.mode].m}</span>
            <span className="item-txt"><b>{MODE[g.mode].t}</b><span className="muted">{g.id} · {new Date(g.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}</span></span>
            <span className={'badge ' + cls}>{label}</span>
            <span className="go"><Icon.chev /></span>
          </button>
        );
      })}</div>}
    </>
  );
}

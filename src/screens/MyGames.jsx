import { useEffect, useState } from 'react';
import { MODE } from '../../shared/content.js';
import { api, artOf, Icon } from '../lib.jsx';

export default function MyGames({ onOpen, goPlay }) {
  const [games, setGames] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { api('/games/mine').then(d => setGames(d.games)).catch(x => setErr(x.message)); }, []);
  return (
    <>
      <h1 className="title">Mes parties</h1>
      {err && <p className="err">{err}</p>}
      {!games && !err && <p className="pulse">Chargement…</p>}
      {games && !games.length && <div className="empty"><p>Pas encore de partie. Lance ton premier jeu !</p><button className="btn" onClick={goPlay}>Choisir un jeu</button></div>}
      {games && games.length > 0 && <div className="list">{games.map(g => (
        <button key={g.id} className="item" onClick={() => onOpen(g.id)}>
          <span className="ic" style={{ background: artOf(g.mode) }}>{MODE[g.mode].m}</span>
          <span><b>{MODE[g.mode].t}</b><span className="small">{g.id} · {new Date(g.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}</span></span>
          <span className="go"><Icon.chev /></span>
        </button>
      ))}</div>}
    </>
  );
}

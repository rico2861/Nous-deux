import { useEffect, useState } from 'react';
import { api } from '../lib.jsx';
import { MODE } from '../../shared/content.js';

/* Classements : manches et parties gagnées sur une période, par jeu ; derniers champions de tournois publics. */
export default function Ranks({ goPlayer }) {
  const [days, setDays] = useState(30), [mode, setMode] = useState('');
  const [d, setD] = useState(null);
  useEffect(() => { setD(null); api(`/leaderboards?days=${days}${mode ? '&mode=' + mode : ''}`).then(setD).catch(() => setD({ players: [], champions: [] })); }, [days, mode]);
  return (
    <div className="ranks">
      <header className="stack-head"><p className="eyebrow">Classements</p><h1 className="h1">Qui gagne le plus ?</h1></header>
      <div className="row wrap">
        <div className="seg-tabs">{[[7, '7 jours'], [30, '30 jours'], [365, 'Saison']].map(([k, l]) => <button key={k} className={days === k ? 'on' : ''} onClick={() => setDays(k)}>{l}</button>)}</div>
        <select className="field" style={{ width: 'auto' }} value={mode} onChange={e => setMode(e.target.value)} aria-label="Jeu"><option value="">Tous les jeux</option>{['tttx', 'domino', 'ttt', 'c4', 'hang', 'rps'].map(m => <option key={m} value={m}>{MODE[m]?.t}</option>)}</select>
      </div>
      {!d ? <div className="skeleton" /> : (
        <div className="two-col">
          <section className="card"><h2 className="h3">Joueurs</h2>
            {d.players.length ? <ol className="podium-list">{d.players.map(p => <li key={p.id} className={p.me ? 'me' : ''}><span className="pl-rank">{p.rank <= 3 ? ['🥇', '🥈', '🥉'][p.rank - 1] : p.rank}</span><button className="link" onClick={() => goPlayer(p.pseudo)}>{p.prenom} <small className="muted">@{p.pseudo}</small></button><span className="pl-w"><b>{p.wins}</b> V · {p.losses} D</span></li>)}</ol> : <p className="muted">Pas encore de victoire sur cette période.</p>}
          </section>
          <section className="card"><h2 className="h3">Champions des tournois</h2>
            {d.champions.length ? <ul className="adm-list">{d.champions.map(c => <li key={c.slug}><span>{c.image} <b>{c.prenom}</b> <small className="muted">@{c.pseudo}</small></span><a className="small" href={'/tournois/' + c.slug}>{c.name}</a></li>)}</ul> : <p className="muted">Aucun tournoi terminé pour l'instant.</p>}
          </section>
        </div>
      )}
    </div>
  );
}

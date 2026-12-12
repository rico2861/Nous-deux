import { useEffect, useState } from 'react';
import { api, Avatar, Icon, usePages, Pager } from '../lib.jsx';
import InviteFlow, { PseudoField } from '../components/Invite.jsx';

const when = t => {
  const d = Math.floor((Date.now() - t) / 86400000);
  return d <= 0 ? 'aujourd\'hui' : d === 1 ? 'hier' : d < 30 ? `il y a ${d} jours` : new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
};

// Mes joueurs : les personnes avec qui je joue souvent, recherche par pseudo, et envoi direct d'un jeu.
export default function Players({ me, setMe, onOpen }) {
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');
  const [found, setFound] = useState(null);   // joueur trouvé par pseudo
  const [filter, setFilter] = useState('');
  const [sendTo, setSendTo] = useState(null); // ouvre l'assistant d'invitation pour cette personne
  const load = () => api('/players').then(d => { setList(d.players); setErr(''); }).catch(x => setErr(x.message));
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, []);

  const f = filter.trim().toLowerCase().replace(/^@/, '');
  const shown = (list || []).filter(p => !f || (p.prenom + ' ' + p.pseudo).toLowerCase().includes(f));
  const pg = usePages(shown, 10);

  return (
    <>
      <header className="page-head">
        <div><p className="eyebrow">Joueurs</p><h1 className="h1">Mes joueurs</h1><p className="lead">Les personnes avec qui tu joues. Envoie-leur un jeu en un geste : elles reçoivent une notification tout de suite.</p></div>
      </header>

      <section className="card find-card">
        <h2 className="h3"><Icon.search /> Trouver quelqu'un par son pseudo</h2>
        <p className="muted">Tu connais son pseudo ? Tape les premières lettres, puis envoie-lui un jeu.</p>
        <div className="find-row">
          <PseudoField value={found} onPick={setFound} />
          <button className="btn" disabled={!found} onClick={() => setSendTo(found)}><Icon.send />Envoyer un jeu</button>
        </div>
      </section>

      <div className="section-head">
        <h2 className="sect">Avec qui tu joues {list && list.length > 0 && <span className="count-pill">{list.length}</span>}</h2>
        {list && list.length > 6 && <div className="search mini-search"><Icon.search /><input className="field" value={filter} onChange={e => { setFilter(e.target.value); pg.setPage(0); }} placeholder="Filtrer…" aria-label="Filtrer mes joueurs" /></div>}
      </div>

      {err && <div className="card"><p className="err">{err}</p><button className="btn sm" onClick={load}>Réessayer</button></div>}
      {!list && !err && <><div className="skeleton row" /><div className="skeleton row" style={{ marginTop: 8 }} /></>}
      {list && list.length === 0 && (
        <div className="empty card"><span className="empty-ic"><Icon.users /></span><h3 className="h3">Pas encore de joueurs</h3><p className="muted">Dès que tu auras joué une partie avec quelqu'un, il ou elle apparaîtra ici pour que tu puisses l'inviter à nouveau facilement.</p></div>
      )}
      <ul className="player-list">{pg.items.map(p => (
        <li key={p.id} className="player-item fade">
          <span className="av-wrap"><Avatar id={p.id} name={p.prenom} />{p.online && <i className="dot-online" title="En ligne" />}</span>
          <span className="pl-txt"><b>{p.prenom}</b><small className="pseudo">@{p.pseudo}</small><small>{p.games} partie{p.games > 1 ? 's' : ''} ensemble · {when(p.last)}</small></span>
          <button className="btn sm" onClick={() => setSendTo(p)} aria-label={`Envoyer un jeu à ${p.prenom}`}><Icon.send /><span className="hide-xs">Envoyer un jeu</span></button>
        </li>
      ))}</ul>
      {shown.length === 0 && list && list.length > 0 && <p className="small">Personne ne correspond à « {filter} ».</p>}
      <Pager {...pg} label="joueurs" />

      {sendTo && <InviteFlow me={me} setMe={setMe} to={{ pseudo: sendTo.pseudo, prenom: sendTo.prenom }} onClose={() => setSendTo(null)} onOpen={id => { setSendTo(null); onOpen(id); }} />}
    </>
  );
}

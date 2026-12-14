import { useEffect, useState } from 'react';
import { api, Avatar, Icon, usePages, Pager } from '../lib.jsx';
import InviteFlow, { PseudoField } from '../components/Invite.jsx';
import Find from './Find.jsx';
import { genderLabel, ago } from '../components/Social.jsx';

const when = t => {
  const d = Math.floor((Date.now() - t) / 86400000);
  return d <= 0 ? 'aujourd\'hui' : d === 1 ? 'hier' : d < 30 ? `il y a ${d} jours` : new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
};

// Joueurs : le réseau (en ligne, tous), trouver un partenaire, mes joueurs ; chaque profil a son propre lien.
const PTABS = [['online', 'En ligne'], ['all', 'Tous les joueurs'], ['find', 'Parties ouvertes'], ['mine', 'Mes joueurs']];
export default function Players({ me, setMe, onOpen, sub, onProfile, onTab }) {
  const tab = PTABS.some(t => t[0] === sub) ? sub : 'online';
  return (
    <>
      <header className="page-head ph">
        <div className="ph-txt"><p className="eyebrow">Réseau</p><h1 className="h1">Joueurs</h1><p className="ph-desc">Vois qui est en ligne, ouvre un profil et propose une partie.</p></div>
      </header>
      <SearchCard me={me} setMe={setMe} onOpen={onOpen} />
      <div className="seg-tabs" role="tablist" aria-label="Joueurs" style={{ margin: '16px 0 18px' }}>
        {PTABS.map(([k, l]) => <a key={k} role="tab" href={'/joueurs' + (k === 'online' ? '' : '/' + (k === 'all' ? 'tous' : k === 'find' ? 'parties-ouvertes' : 'mes-joueurs'))} aria-selected={tab === k} onClick={e => { e.preventDefault(); onTab(k); }}>{l}</a>)}
      </div>
      {tab === 'find' ? <Find me={me} setMe={setMe} onOpen={onOpen} /> : tab === 'mine' ? <MyPlayers me={me} setMe={setMe} onOpen={onOpen} onProfile={onProfile} /> : <Network key={tab} filter={tab} me={me} setMe={setMe} onOpen={onOpen} onProfile={onProfile} />}
    </>
  );
}

function Network({ filter, me, setMe, onOpen, onProfile }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [g, setG] = useState('');
  const [sendTo, setSendTo] = useState(null);
  const load = () => api(`/network?f=${filter}${g ? '&g=' + g : ''}`).then(x => { setD(x); setErr(''); }).catch(x => setErr(x.message));
  useEffect(() => { load(); const t = setInterval(() => { if (!document.hidden) load(); }, 20000); return () => clearInterval(t); }, [filter, g]); // eslint-disable-line react-hooks/exhaustive-deps
  const pg = usePages(d?.players || [], 12);
  return (
    <>
      <div className="section-head">
        <h2 className="sect">{filter === 'online' ? <><span className="live-pill"><i />{d ? `${d.online} en ligne` : 'En ligne'}</span></> : 'Tous les joueurs'}</h2>
        <div className="chips" role="group" aria-label="Filtrer par sexe">{[['', 'Tous'], ['femme', 'Femmes'], ['homme', 'Hommes'], ['autre', 'Autres']].map(([k, l]) => <button key={k} className="chip" aria-pressed={g === k} onClick={() => { setG(k); pg.setPage(0); }}>{l}</button>)}</div>
      </div>
      {err && <div className="card"><p className="err">{err}</p><button className="btn sm" onClick={load}>Réessayer</button></div>}
      {!d && !err && <><div className="skeleton row" /><div className="skeleton row" style={{ marginTop: 8 }} /></>}
      {d && !d.players.length && <div className="empty card"><span className="empty-ic"><Icon.users /></span><h3 className="h3">{filter === 'online' ? 'Personne d\'autre en ligne pour l\'instant' : 'Aucun joueur'}</h3><p className="muted">{filter === 'online' ? 'Lance une partie ouverte : elle sera visible par tous dans « Parties ouvertes ».' : 'Essaie un autre filtre.'}</p></div>}
      <ul className="player-list">{pg.items.map(p => (
        <li key={p.pseudo} className="player-item fade">
          <a className="pl-link" href={'/joueurs/' + p.pseudo} onClick={e => { e.preventDefault(); onProfile(p.pseudo); }}>
            <span className="av-wrap"><Avatar id={p.pseudo} name={p.prenom} />{p.online && <i className="dot-online" title="En ligne" />}</span>
            <span className="pl-txt"><b>{p.prenom}</b><small className="pseudo">@{p.pseudo}</small><small>{[genderLabel(p.gender), p.city, p.online ? 'en ligne' : ago(p.seenAt), `${p.done} partie${p.done > 1 ? 's' : ''} terminée${p.done > 1 ? 's' : ''}`].filter(Boolean).join(' · ')}</small></span>
          </a>
          <button className="btn sm" onClick={() => setSendTo(p)} aria-label={`Proposer une partie à ${p.prenom}`}><Icon.send /><span className="hide-xs">Proposer une partie</span></button>
        </li>
      ))}</ul>
      <Pager {...pg} label="joueurs" />
      {sendTo && <InviteFlow me={me} setMe={setMe} to={{ pseudo: sendTo.pseudo, prenom: sendTo.prenom }} onClose={() => setSendTo(null)} onOpen={id => { setSendTo(null); onOpen(id); }} />}
    </>
  );
}

function SearchCard({ me, setMe, onOpen }) {
  const [found, setFound] = useState(null);
  const [sendTo, setSendTo] = useState(null);
  return (
    <>
      <section className="card find-card">
        <h2 className="h3"><Icon.search /> Rechercher un joueur</h2>
        <p className="muted">Tape son pseudo ou son prénom, choisis la personne, puis envoie-lui un jeu.</p>
        <div className="find-row">
          <PseudoField value={found} onPick={setFound} />
          <button className="btn" disabled={!found} onClick={() => setSendTo(found)}><Icon.send />Envoyer un jeu</button>
        </div>
      </section>
      {sendTo && <InviteFlow me={me} setMe={setMe} to={{ pseudo: sendTo.pseudo, prenom: sendTo.prenom }} onClose={() => setSendTo(null)} onOpen={id => { setSendTo(null); onOpen(id); }} />}
    </>
  );
}

function MyPlayers({ me, setMe, onOpen, onProfile }) {
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');
  const [filter, setFilter] = useState('');
  const [sendTo, setSendTo] = useState(null); // ouvre l'assistant d'invitation pour cette personne
  const load = () => api('/players').then(d => { setList(d.players); setErr(''); }).catch(x => setErr(x.message));
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, []);

  const f = filter.trim().toLowerCase().replace(/^@/, '');
  const shown = (list || []).filter(p => !f || (p.prenom + ' ' + p.pseudo).toLowerCase().includes(f));
  const pg = usePages(shown, 10);

  return (
    <>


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
          <a className="pl-link" href={'/joueurs/' + p.pseudo} onClick={e => { e.preventDefault(); onProfile(p.pseudo); }}>
            <span className="av-wrap"><Avatar id={p.id} name={p.prenom} />{p.online && <i className="dot-online" title="En ligne" />}</span>
            <span className="pl-txt"><b>{p.prenom}</b><small className="pseudo">@{p.pseudo}</small><small>{p.games} partie{p.games > 1 ? 's' : ''} ensemble · {when(p.last)}</small></span>
          </a>
          <button className="btn sm" onClick={() => setSendTo(p)} aria-label={`Envoyer un jeu à ${p.prenom}`}><Icon.send /><span className="hide-xs">Envoyer un jeu</span></button>
        </li>
      ))}</ul>
      {shown.length === 0 && list && list.length > 0 && <p className="small">Personne ne correspond à « {filter} ».</p>}
      <Pager {...pg} label="joueurs" />

      {sendTo && <InviteFlow me={me} setMe={setMe} to={{ pseudo: sendTo.pseudo, prenom: sendTo.prenom }} onClose={() => setSendTo(null)} onOpen={id => { setSendTo(null); onOpen(id); }} />}
    </>
  );
}

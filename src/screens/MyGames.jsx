import { useEffect, useState } from 'react';
import { MODE } from '../../shared/content.js';
import { api, artOf, copyText, useToast, Icon, Avatar, usePages, Pager, GameIcon } from '../lib.jsx';
import { InvitesInbox } from '../components/Invite.jsx';

const STATUS = { lobby: ['En attente', 'wait'], play: ['En cours', 'live'], done: ['Terminée', 'done'] };
const ROLES = [['all', 'Toutes'], ['mine', 'Lancées par moi'], ['invited', 'Reçues']];
const STATES = [['all', 'Tous les statuts'], ['open', 'En cours ou en attente'], ['done', 'Terminées']];

export default function MyGames({ onOpen, goPlay }) {
  const toast = useToast();
  const [games, setGames] = useState(null);
  const [err, setErr] = useState('');
  const [role, setRole] = useState('all');
  const [state, setState] = useState('all');
  const load = () => api('/games/mine').then(d => { setGames(d.games); setErr(''); }).catch(x => setErr(x.message));
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, []);

  const list = (games || []).filter(g => (role === 'all' || (role === 'mine' ? g.mine : !g.mine)) && (state === 'all' || (state === 'done' ? g.status === 'done' : g.status !== 'done')));
  const pg = usePages(list, 8);
  const count = k => (games || []).filter(g => k === 'all' || (k === 'mine' ? g.mine : !g.mine)).length;
  const link = id => `${location.origin}/?game=${id}`;

  return (
    <>
      <header className="page-head"><div><h1 className="h1">Mes parties</h1><p className="lead">Les parties que tu as lancées et celles où l'on t'a invité(e). Reprends une partie en cours ou revois vos réponses.</p></div></header>

      <div className="seg-tabs" role="tablist" aria-label="Type de partie">{ROLES.map(([k, l]) => (
        <button key={k} role="tab" aria-selected={role === k} onClick={() => { setRole(k); pg.setPage(0); }}>{l}<span className="count">{count(k)}</span></button>
      ))}</div>
      <div className="chips" role="group" aria-label="Statut" style={{ margin: '12px 0 16px' }}>{STATES.map(([k, l]) => (
        <button key={k} className="chip" aria-pressed={state === k} onClick={() => { setState(k); pg.setPage(0); }}>{l}</button>
      ))}</div>

      {role !== 'mine' && <InvitesInbox onOpen={onOpen} />}
      {err && <p className="err">{err}</p>}
      {!games && !err && <div className="list">{[0, 1, 2].map(k => <div key={k} className="skeleton row" />)}</div>}
      {games && !list.length && (
        <div className="empty card">
          <span className="empty-ic"><Icon.list /></span>
          <h2 className="h3">{role === 'invited' ? 'Aucune invitation pour l\'instant' : 'Rien à afficher ici'}</h2>
          <p className="muted">{role === 'invited' ? 'Quand quelqu\'un t\'envoie un lien de partie, elle apparaît ici.' : 'Lance un jeu, puis envoie le lien à ton amour.'}</p>
          <button className="btn" onClick={goPlay}>Choisir un jeu</button>
        </div>
      )}

      <div className="list">{pg.items.map(g => {
        const [label, cls] = STATUS[g.status] || STATUS.lobby;
        const who = g.mine ? (g.others.length ? 'Avec ' + g.others.join(', ') : 'En attente de ton invité(e)') : 'Invitation de ' + g.hostName;
        return (
          <div key={g.id} className="item game-row">
            <button className="row-main" onClick={() => onOpen(g.id)}>
              <span className="ic" style={{ background: artOf(g.mode) }}><GameIcon mode={g.mode} /></span>
              <span className="item-txt">
                <b>{MODE[g.mode].t}</b>
                <span className="muted">{who}</span>
                <span className="small">{g.id} · {g.mine ? 'lancée' : 'reçue'} le {new Date(g.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}</span>
              </span>
            </button>
            <div className="row-side">
              <span className={'badge ' + cls}>{label}</span>
              <div className="avatars" aria-hidden="true">{g.players.slice(0, 3).map(p => <Avatar key={p.id} id={p.id} name={p.name} />)}</div>
              {g.status === 'lobby' && <button className="icon-btn" title="Copier le lien d'invitation" aria-label="Copier le lien d'invitation" onClick={async () => toast(await copyText(link(g.id)) ? 'Lien copié : envoie-le à ton amour' : 'Copie impossible', true)}><Icon.link /></button>}
            </div>
          </div>
        );
      })}</div>
      <Pager {...pg} label="parties" />
    </>
  );
}

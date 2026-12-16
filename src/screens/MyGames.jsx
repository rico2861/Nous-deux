import { useEffect, useMemo, useState } from 'react';
import { MODE } from '../../shared/content.js';
import { api, artOf, copyText, useToast, Icon, Avatar, GameIcon } from '../lib.jsx';
import { InvitesInbox } from '../components/Invite.jsx';
import { PageHeader, EmptyState, LoadingSkeleton } from '../components/ui.jsx';
import { GameArt, HAS_ART } from '../art.jsx';

const ago = t => {
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 1) return 'à l\'instant'; if (m < 60) return `il y a ${m} min`;
  const h = Math.floor(m / 60); if (h < 24) return `il y a ${h} h`;
  const d = Math.floor(h / 24); return d === 1 ? 'hier' : d < 7 ? `il y a ${d} jours` : new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
};
const SECTIONS = [
  ['me', 'À toi de jouer', 'Ils t\'attendent : un geste et c\'est reparti.'],
  ['them', 'Au tour de l\'autre', 'Tu seras prévenu(e) dès que c\'est à toi.'],
  ['wait', 'En attente d\'un joueur', 'Envoie le lien, ou annule si personne ne vient.'],
  ['done', 'Terminées', 'Revois vos réponses ou lance une revanche.'],
];

/* Mes parties : qui joue avec qui, à qui c'est le tour, et quoi faire. */
export default function MyGames({ onOpen, goPlay }) {
  const toast = useToast();
  const [games, setGames] = useState(null);
  const [err, setErr] = useState('');
  const [who, setWho] = useState(null);      // filtre : une personne
  const [role, setRole] = useState('all');   // toutes / lancées / reçues
  const [showDone, setShowDone] = useState(false);
  const load = () => api('/games/mine').then(d => { setGames(d.games); setErr(''); }).catch(x => setErr(x.message));
  useEffect(() => { load(); const t = setInterval(load, 8000); return () => clearInterval(t); }, []);

  // les personnes avec qui je joue, pour filtrer
  const people = useMemo(() => {
    const m = new Map();
    for (const g of games || []) for (const p of g.players) {
      if (p.id !== undefined && g.others.includes(p.name)) m.set(p.id, { id: p.id, name: p.name, n: (m.get(p.id)?.n || 0) + 1, me: (m.get(p.id)?.me || 0) + (g.turn === 'me' ? 1 : 0) });
    }
    return [...m.values()].sort((a, b) => b.me - a.me || b.n - a.n);
  }, [games]);
  const list = (games || []).filter(g => (!who || g.players.some(p => p.id === who)) && (role === 'all' || (role === 'mine' ? g.mine : !g.mine)));
  const bucket = g => (g.status === 'done' ? 'done' : g.turn === 'wait' ? 'wait' : g.turn === 'me' ? 'me' : 'them');
  const groups = Object.fromEntries(SECTIONS.map(([k]) => [k, list.filter(g => bucket(g) === k).sort((a, b) => b.updatedAt - a.updatedAt)]));
  const myTurns = (games || []).filter(g => g.status !== 'done' && g.turn === 'me').length;

  async function cancel(g) {
    try { await api(`/games/${g.id}/cancel`, {}); toast('Partie annulée'); load(); }
    catch (x) { toast(x.message, false); load(); }
  }

  return (
    <>
      <PageHeader eyebrow="Mes parties" title={myTurns ? `${myTurns} partie${myTurns > 1 ? 's' : ''} t'attend${myTurns > 1 ? 'ent' : ''}` : 'Tes parties'} desc="Qui joue avec qui, à qui c'est le tour, et quoi faire."
        actions={<button className="btn" onClick={goPlay}><Icon.plus />Nouvelle partie</button>} />

      <InvitesInbox onOpen={onOpen} />

      {people.length > 0 && (
        <div className="people-filter" role="group" aria-label="Filtrer par personne">
          <button className={'pf' + (!who ? ' on' : '')} onClick={() => setWho(null)}><span className="pf-all"><Icon.users /></span><span>Tous</span></button>
          {people.map(p => (
            <button key={p.id} className={'pf' + (who === p.id ? ' on' : '')} onClick={() => setWho(w => (w === p.id ? null : p.id))}>
              <span className="pf-av"><Avatar id={p.id} name={p.name} />{p.me > 0 && <em>{p.me}</em>}</span><span>{p.name}</span>
            </button>
          ))}
        </div>
      )}
      <div className="mini-seg role-seg" role="group" aria-label="Type de partie">
        {[['all', 'Toutes'], ['mine', 'Lancées par moi'], ['invited', 'Reçues']].map(([k, l]) => <button key={k} aria-pressed={role === k} onClick={() => setRole(k)}>{l}</button>)}
      </div>

      {err && <p className="err">{err}</p>}
      {!games && !err && <LoadingSkeleton rows={3} height={84} />}
      {games && !list.length && <div className="card"><EmptyState icon={Icon.list} title="Aucune partie ici" text="Lance un jeu et invite quelqu'un : la partie apparaîtra ici, avec qui tu joues et à qui c'est le tour." action={<button className="btn" onClick={goPlay}>Choisir un jeu</button>} /></div>}

      {SECTIONS.map(([k, title, sub]) => {
        const items = groups[k];
        if (!items?.length) return null;
        const shown = k === 'done' && !showDone ? items.slice(0, 4) : items;
        return (
          <section key={k} className={'mg-sec ' + k}>
            <div className="mg-head"><h2 className="h3">{title} <span className="count-pill">{items.length}</span></h2><p className="small">{sub}</p></div>
            <div className="mg-list">{shown.map(g => <GameCard key={g.id} g={g} onOpen={onOpen} onCancel={cancel} toast={toast} />)}</div>
            {k === 'done' && items.length > 4 && <button className="link sm" onClick={() => setShowDone(s => !s)}>{showDone ? 'Voir moins' : `Voir les ${items.length} parties terminées`}</button>}
          </section>
        );
      })}
    </>
  );
}

function GameCard({ g, onOpen, onCancel, toast }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 3000); return () => clearTimeout(t); }, [armed]);
  const m = MODE[g.mode];
  const others = g.players.filter(p => g.others.includes(p.name));
  const link = `${location.origin}/?game=${g.id}`;
  const cta = g.status === 'done' ? 'Voir' : g.turn === 'me' ? 'Jouer' : 'Ouvrir';
  return (
    <article className={'mg-card' + (g.turn === 'me' && g.status !== 'done' ? ' hot' : '')}>
      <button className="mg-main" onClick={() => onOpen(g.id)}>
        {HAS_ART(g.mode) ? <span className="mg-ic art"><GameArt mode={g.mode} /></span> : <span className="mg-ic" style={{ background: artOf(g.mode) }}><GameIcon mode={g.mode} /></span>}
        <span className="mg-txt">
          <b>{m.t}</b>
          <span className="mg-with">
            {others.length ? <><span className="mg-avs">{others.slice(0, 3).map(p => <Avatar key={p.id} id={p.id} name={p.name} />)}</span>avec {others.map(p => p.name).join(', ')}</>
              : <span className="muted">Personne n'a encore rejoint</span>}
          </span>
          <span className={'mg-turn ' + (g.status === 'done' ? 'done' : g.turn)}>{g.status !== 'done' && g.turn === 'me' && <i />}{g.turnText}</span>
          <small>{g.mine ? 'Lancée par toi' : `Invitation de ${g.hostName}`} · {ago(g.updatedAt)} · {g.id}</small>
        </span>
      </button>
      <div className="mg-act">
        {g.turn === 'wait' && g.status === 'lobby' && <>
          <button className="btn ghost sm" onClick={async () => toast(await copyText(link) ? 'Lien copié : envoie-le pour jouer' : 'Copie impossible', true)}><Icon.link />Lien</button>
          {g.canCancel && <button className={'btn ghost sm danger-ghost' + (armed ? ' armed' : '')} onClick={() => (armed ? onCancel(g) : setArmed(true))}><Icon.trash />{armed ? 'Confirmer ?' : 'Annuler'}</button>}
        </>}
        <button className={'btn sm' + (g.turn === 'me' && g.status !== 'done' ? '' : ' ghost')} onClick={() => onOpen(g.id)}>{cta}</button>
      </div>
    </article>
  );
}

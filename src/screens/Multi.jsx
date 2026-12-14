import { useEffect, useState } from 'react';
import { api, useToast, Icon, GameIcon, artOf, normId } from '../lib.jsx';
import { MODE } from '../../shared/content.js';

/* Multijoueur : créer un salon (Arena), rejoindre par code, partie rapide contre l'IA, salons publics, parties en cours. */
const QUICK = [
  { mode: 'domino', g: 'trad', t: 'Domino à deux', d: 'Block · 100 points', config: { players: 2, variant: 'block' } },
  { mode: 'domino', g: 'trad', t: 'Domino 2 contre 2', d: 'Partenaires face à face', config: { players: 4, teams: true, variant: 'block' } },
  { mode: 'dames', g: 'trad', t: 'Dames 10×10', d: 'Prise obligatoire · dames volantes', config: { players: 2, size: 10 } },
  { mode: 'rpsx', g: 'trad', t: 'Wòch Papye Sizo', d: 'Choix secret · premier à 3', config: { players: 2, target: 3 } },
  { mode: 'quiz', g: 'trad', t: 'Quiz Ayiti', d: '10 questions · bonus de rapidité', config: { players: 2, count: 10 } },
  { mode: 'rpsx', g: 'fast', t: 'Wòch Papye Sizo à 6', d: 'Tous ensemble · un seul champion', config: { players: 6, target: 3 } },
  { mode: 'memory', g: 'fast', t: 'Défi Mémoire', d: '12 paires · 2 à 6 joueurs', config: { players: 2, pairs: 12 } },
  { mode: 'tttx', g: 'fast', t: 'Morpion classique', d: '3×3 à deux', config: { size: 3, k: 3, players: 2 } },
  { mode: 'othello', g: 'strat', t: 'Othello', d: '8×8 à deux', config: { players: 2 } },
  { mode: 'dames', g: 'strat', t: 'Dames 8×8', d: 'Partie plus courte', config: { players: 2, size: 8 } },
  { mode: 'tttx', g: 'strat', t: 'Morpion géant', d: '8×8 · aligner 5 · jusqu\'à 4', config: { size: 8, k: 5, players: 4 } },
  { mode: 'tttx', g: 'strat', t: 'Morpion en équipes', d: '6×6 · 2 contre 2', config: { size: 6, k: 4, players: 4, teams: true } },
  { mode: 'domino', g: 'strat', t: 'Domino All Fives', d: 'Multiples de 5 · 150 points', config: { players: 3, variant: 'fives' } },
];
const GROUPS = { trad: 'Jeux traditionnels haïtiens', fast: 'Rapides et à plusieurs', strat: 'Stratégie' };
export default function Multi({ onOpen, goPlayers }) {
  const toast = useToast();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(null);
  const [mine, setMine] = useState(null);
  const [money, setMoney] = useState(false);
  const [stake, setStake] = useState(100);
  const [pick, setPick] = useState(null);           // salon choisi en mode « avec mise »
  const [prev, setPrev] = useState(null);           // conditions calculées par le serveur
  const [ok, setOk] = useState(false);
  useEffect(() => {
    if (!money) return;
    const q = pick || QUICK[0];
    api(`/stakes/terms?mode=${q.mode}&players=${q.config.players || 2}&teams=${q.config.teams ? 1 : 0}&stake=${Number(stake) || 0}`).then(setPrev).catch(() => setPrev(null));
    setOk(false);
  }, [money, pick, stake]);
  useEffect(() => { api('/games/mine').then(d => setMine(d.games.filter(x => x.status !== 'done' && MODE[x.mode]?.k === 'arena'))).catch(() => setMine([])); }, []);
  const create = async (q, ai) => {
    setBusy(q.t + ai);
    try { const d = await api('/games', { mode: q.mode, config: { ...q.config, bots: ai ? (q.config.players || 2) - 1 : 0 }, public: !ai && q.public }); onOpen(d.game.id); } catch (x) { toast(x.message, false); }
    setBusy(null);
  };
  const createMoney = async () => {
    const q = pick || QUICK[0]; setBusy('money');
    try { const d = await api('/games', { mode: q.mode, config: { ...q.config, bots: 0 }, money: true, stake: Number(stake), acceptStake: Number(stake), acceptTerms: ok }); toast(`Mise de ${stake} HTG réservée`); onOpen(d.game.id); } catch (x) { toast(x.message, false); }
    setBusy(null);
  };
  return (
    <div className="multi">
      <header className="stack-head"><p className="eyebrow">Multijoueur</p><h1 className="h1">Jouer ensemble</h1><p className="muted">Crée un salon et invite tes amis par lien ou par code, rejoins une partie, ou entraîne-toi contre l'IA.</p></header>
      <section className="card join-code">
        <h2 className="h3">Rejoindre avec un code</h2>
        <form className="row" onSubmit={e => { e.preventDefault(); const id = normId(code); if (id) onOpen(id); else toast('Code invalide (ex. ND-ABCDE)', false); }}>
          <input className="field" placeholder="ND-ABCDE" value={code} onChange={e => setCode(e.target.value.toUpperCase())} aria-label="Code de la partie" />
          <button className="btn">Rejoindre</button>
        </form>
      </section>
      <div className="row between"><h2 className="sect">Créer un salon</h2>
        <div className="seg-tabs" role="group" aria-label="Mode de la partie"><button className={!money ? 'on' : ''} onClick={() => setMoney(false)}>Gratuit</button><button className={money ? 'on' : ''} onClick={() => setMoney(true)}>Avec argent réel</button></div></div>
      {money && <section className="card money-setup">
        {prev && !prev.enabled ? <p className="notice small">Les parties avec mise ne sont pas encore ouvertes. Toutes les parties sont gratuites pour le moment.</p> : <>
          <p className="small">Choisis le jeu, puis la mise. Chaque joueur devra avoir ce montant sur son solde disponible et l'accepter ; la somme est réservée jusqu'au résultat, décidé uniquement par le serveur. Pas de robot.</p>
          <div className="chips wrap">{QUICK.map(q => <button key={q.t} className="chip" aria-pressed={(pick || QUICK[0]).t === q.t} onClick={() => setPick(q)}>{q.t}</button>)}</div>
          <label className="lbl" htmlFor="stk">Mise par joueur (HTG){prev ? ` · entre ${prev.min} et ${prev.max}` : ''}</label>
          <div className="row start"><input id="stk" className="field inline" type="number" min={prev?.min || 25} max={prev?.max} step="1" value={stake} onChange={e => setStake(e.target.value)} /><span className="small muted">Ton solde disponible : {prev ? `${prev.balance.available.toLocaleString('fr-FR')} HTG` : '…'}</span></div>
          {prev && <table className="tbl terms"><tbody>
            <tr><td>Pot ({prev.terms.players} joueurs)</td><td className="num">{prev.terms.pot} HTG</td></tr>
            <tr><td>Commission ({prev.terms.commissionPct} % du pot)</td><td className="num">− {prev.terms.commission} HTG</td></tr>
            <tr><td>Le gagnant{prev.terms.winners > 1 ? ' (par joueur de l\'équipe)' : ''} reçoit</td><td className="num"><b>{prev.terms.netPerWinner} HTG</b></td></tr>
            <tr><td>Égalité ou partie annulée</td><td className="num">mises rendues</td></tr></tbody></table>}
          <label className="check-row"><input type="checkbox" checked={ok} onChange={e => setOk(e.target.checked)} /> J'accepte de miser {stake} HTG selon ces règles.</label>
          <button className="btn" disabled={!ok || busy === 'money' || (prev && prev.balance.available < Number(stake))} onClick={createMoney}>{busy === 'money' ? 'Réservation…' : `Créer le salon et miser ${stake} HTG`}</button>
          {prev && prev.balance.available < Number(stake) && <p className="small">Solde insuffisant. <a href="/wallet">Ajouter de l'argent</a></p>}
        </>}
      </section>}
      {!money && Object.entries(GROUPS).map(([g, label]) => <section key={g} className="quick-group"><h3 className="sect">{label}</h3><div className="quick-grid">{QUICK.filter(q => q.g === g).map(q => (
        <div key={q.t} className="card quick">
          <span className="mini-ic" style={{ background: artOf(q.mode) }}><GameIcon mode={q.mode} /></span>
          <div><b>{q.t}</b><small className="muted">{q.d}</small></div>
          <div className="quick-act">
            <button className="btn sm" disabled={!!busy} onClick={() => create(q, false)}>{busy === q.t + false ? '…' : 'Inviter des amis'}</button>
            <button className="btn sm ghost" disabled={!!busy} onClick={() => create(q, true)}><Icon.spark />Contre l'IA</button>
          </div>
        </div>))}</div></section>)}
      <p className="small muted">Dans le salon, tu règles tout : nombre de joueurs, plateau, chrono, manches, robots. Chaque partie se termine par un gagnant désigné par le serveur.</p>
      <div className="two-col">
        <section className="card"><h2 className="h3">Salons publics</h2><p className="muted small">Des joueurs cherchent un partenaire en ce moment.</p><button className="btn ghost" onClick={() => goPlayers('find')}>Voir les parties ouvertes</button></section>
        <section className="card"><h2 className="h3">Mes parties multijoueur en cours</h2>
          {mine == null ? <div className="skeleton short" /> : mine.length ? <ul className="adm-list">{mine.map(x => <li key={x.id}><span><b>{MODE[x.mode].t}</b> <small className="muted">{x.others.join(', ') || 'en attente'}</small></span><span className={'small ' + (x.turn === 'me' ? 'w' : 'muted')}>{x.turnText}</span><button className="link sm" onClick={() => onOpen(x.id)}>Ouvrir</button></li>)}</ul> : <p className="muted small">Aucune pour l'instant.</p>}
        </section>
      </div>
    </div>
  );
}

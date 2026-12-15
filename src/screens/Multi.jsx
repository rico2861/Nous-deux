import { useEffect, useState } from 'react';
import { api, useToast, Icon, normId } from '../lib.jsx';
import { GameArt } from '../art.jsx';
import StakeEligibility from '../components/StakeEligibility.jsx';
import Modal from '../components/Modal.jsx';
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
  const [money, setMoney] = useState(() => new URLSearchParams(location.search).has('argent'));
  const [group, setGroup] = useState('all');
  const [stake, setStake] = useState(100);
  const [pick, setPick] = useState(null);
  const [prev, setPrev] = useState(null);
  const [ok, setOk] = useState(false);
  const [bal, setBal] = useState(null);
  const [rel, setRel] = useState(0);
  const [sheet, setSheet] = useState(false); // fenêtre de mise ouverte (choix du jeu → montant → valider)
  const [nudge, setNudge] = useState(false);
  useEffect(() => {
    if (!money) return;
    const q = pick || QUICK[0];
    api(`/stakes/terms?mode=${q.mode}&players=${q.config.players || 2}&teams=${q.config.teams ? 1 : 0}&stake=${Number(stake) || 0}`).then(setPrev).catch(() => setPrev(null));
    setOk(false);
  }, [money, pick, stake, rel]);
  useEffect(() => { api('/games/mine').then(d => setMine(d.games.filter(x => x.status !== 'done' && MODE[x.mode]?.k === 'arena'))).catch(() => setMine([])); api('/wallet/balance').then(setBal).catch(() => {}); }, []);
  const create = async (q, ai) => {
    setBusy(q.t + ai);
    try { const d = await api('/games', { mode: q.mode, config: { ...q.config, bots: ai ? (q.config.players || 2) - 1 : 0 }, public: !ai && q.public }); onOpen(d.game.id); } catch (x) { toast(x.message, false); }
    setBusy(null);
  };
  const openStake = q => { setPick(q); setSheet(true); setNudge(false); };
  const createMoney = async () => {
    if (missing) { setNudge(true); return toast(missing, false); }
    const q = pick || QUICK[0]; setBusy('money');
    try { const d = await api('/games', { mode: q.mode, config: { ...q.config, bots: 0 }, money: true, stake: Number(stake), acceptStake: Number(stake), acceptTerms: ok }); toast(`Mise de ${stake} HTG réservée`); onOpen(d.game.id); } catch (x) { toast(x.message, false); }
    setBusy(null);
  };
  const list = QUICK.filter(q => group === 'all' || q.g === group);
  const sel = pick || QUICK[0];
  const avail = prev?.balance?.available ?? bal?.balances?.available;
  const short = avail != null && avail < Number(stake);
  const missing = !prev ? 'Chargement des conditions…' : !prev.enabled ? 'Ce jeu n\'accepte pas de mise pour le moment.' : prev.eligibility?.ok === false ? 'Valide d\'abord l\'encadré « Avant ta première mise ».'
    : !(Number(stake) >= prev.min && Number(stake) <= prev.max) ? `La mise doit être entre ${prev.min} et ${prev.max} HTG.` : !ok ? 'Coche la case pour accepter les règles de la mise.' : null;
  return (
    <div className="mp">
      <section className="mp-hero">
        <div className="mp-hero-txt">
          <p className="eyebrow">Multijoueur</p>
          <h1 className="h1">Joue à plusieurs, en direct</h1>
          <p>Crée un salon, invite tes amis par lien ou par code, ou entraîne-toi contre l'IA. Chaque partie se termine par un gagnant désigné par le serveur.</p>
          <form className="mp-join" onSubmit={e => { e.preventDefault(); const id = normId(code); if (id) onOpen(id); else toast('Code invalide (ex. ND-ABCDE)', false); }}>
            <label className="sr" htmlFor="mpc">Code de la partie</label>
            <input id="mpc" className="field" placeholder="Code ND-ABCDE" value={code} onChange={e => setCode(e.target.value.toUpperCase())} />
            <button className="btn light">Rejoindre</button>
          </form>
        </div>
        <div className="mp-hero-art" aria-hidden="true"><span><GameArt mode="rpsx" /></span><span><GameArt mode="dames" /></span><span><GameArt mode="domino" /></span></div>
      </section>

      <div className="mp-bar">
        <div className="mp-switch" role="tablist" aria-label="Type de partie">
          <button role="tab" aria-selected={!money} className={!money ? 'on' : ''} onClick={() => setMoney(false)}><Icon.swords />Gratuit</button>
          <button role="tab" aria-selected={money} className={money ? 'on' : ''} onClick={() => setMoney(true)}><Icon.wallet />Avec mise</button>
        </div>
        <div className="chip-row">{[['all', 'Tous'], ...Object.entries(GROUPS)].map(([k, l]) => <button key={k} className={'chip sm' + (group === k ? ' on' : '')} onClick={() => setGroup(k)}>{l}</button>)}</div>
      </div>

      {money && prev && !prev.enabled && <div className="mp-off"><Icon.shield /><div><b>Les parties avec mise ne sont pas encore ouvertes</b><p className="small muted">Elles s'activeront ici dès que l'administration les aura ouvertes. En attendant, toutes les parties sont gratuites.</p></div></div>}

      <div className="mp-grid">{list.map(q => {
        const chosen = money && sel.t === q.t;
        return (
          <article key={q.t} className={'mp-card' + (chosen ? ' chosen' : '')} onClick={money ? () => openStake(q) : undefined}>
            <div className="mp-art"><GameArt mode={q.mode} /><span className="mp-tag">{GROUPS[q.g]}</span></div>
            <div className="mp-body">
              <h3>{q.t}</h3>
              <p>{q.d}</p>
              <div className="mp-meta"><span><Icon.users />{q.config.players || 2} joueurs</span><span><Icon.clock />{META_MIN[q.mode] || 5} min</span></div>
              {!money ? (
                <div className="mp-act">
                  <button className="btn sm" disabled={!!busy} onClick={() => create(q, false)}><Icon.users />{busy === q.t + false ? '…' : 'Inviter'}</button>
                  <button className="btn sm ghost" disabled={!!busy} onClick={() => create(q, true)}><Icon.spark />{busy === q.t + true ? '…' : 'Contre l\'IA'}</button>
                </div>
              ) : <button className="btn sm" onClick={e => { e.stopPropagation(); openStake(q); }}><Icon.wallet />Miser sur ce jeu</button>}
            </div>
          </article>
        );
      })}</div>

      {money && sheet && (
        <Modal onClose={() => setSheet(false)} labelledBy="stk-title" title={`Miser sur ${sel.t}`} className="stake-modal"
          footer={<>
            <button className="btn ghost" onClick={() => setSheet(false)}>Annuler</button>
            {short && prev?.enabled
              ? <a className="btn" href="/wallet?action=depot"><Icon.plus />Déposer de l'argent</a>
              : <button className={'btn' + (missing ? ' soft-off' : '')} aria-disabled={!!missing} disabled={busy === 'money'} onClick={createMoney}><Icon.wallet />{busy === 'money' ? 'Réservation…' : `Miser ${stake || 0} HTG et créer le salon`}</button>}
          </>}>
          {!prev ? <div className="skeleton" /> : !prev.enabled ? (
            <div className="mp-off"><Icon.shield /><div><b>Pas de mise sur ce jeu pour le moment</b><p className="small muted">Choisis un autre jeu, ou joue-le gratuitement.</p></div></div>
          ) : <>
            <div className="stake-top"><span className="pick-art"><GameArt mode={sel.mode} /></span><span><b>{sel.t}</b><small>{sel.d} · {sel.config.players || 2} joueurs</small></span><span className="mp-avail">Disponible <b>{avail != null ? Number(avail).toLocaleString('fr-FR') : '…'} HTG</b></span></div>
            {prev.eligibility && !prev.eligibility.ok && <StakeEligibility why={prev.eligibility.why} country={prev.country} onDone={() => setRel(r => r + 1)} />}
            <label className="lbl" htmlFor="stk">Mise par joueur (entre {prev.min} et {prev.max} HTG)</label>
            <div className="wl-amount"><input id="stk" className="field" type="number" inputMode="numeric" min={prev.min} max={prev.max} step="1" value={stake} onChange={e => setStake(e.target.value)} /><span>HTG</span></div>
            <div className="chip-row">{[25, 50, 100, 250, 500, 1000].filter(v => v >= prev.min && v <= prev.max).map(v => <button key={v} className={'chip sm' + (Number(stake) === v ? ' on' : '')} onClick={() => setStake(v)}>{v}</button>)}</div>
            <div className="win-gets"><small>{prev.terms.winners > 1 ? 'Chaque gagnant reçoit' : 'Le gagnant reçoit'}</small><b>{Number(prev.terms.netPerWinner).toLocaleString('fr-FR')} HTG</b></div>
            {short && <p className="small err-line">Solde insuffisant : il te manque {(Number(stake) - avail).toLocaleString('fr-FR')} HTG.</p>}
            <p className="small muted">Ta mise est réservée jusqu'au résultat. Sans adversaire, tu annules et tu la récupères (automatique au bout de 2 h). Une fois que tout le monde a misé, pas de retour en arrière : celui qui abandonne perd. <a href="/regles">Les règles</a></p>
            <label className={'check-row' + (nudge && !ok ? ' nudge' : '')}><input type="checkbox" checked={ok} onChange={e => setOk(e.target.checked)} /> J'accepte de miser {stake || 0} HTG selon ces règles.</label>
            {nudge && missing && <p className="small err-line" role="alert">{missing}</p>}
          </>}
        </Modal>
      )}

      <div className="mp-cols">
        <section className="card"><div className="dash-head"><div><h2 className="h3">Salons publics</h2><p className="muted small">Des joueurs cherchent un adversaire en ce moment.</p></div></div><button className="btn ghost" onClick={() => goPlayers('find')}><Icon.search />Voir les parties ouvertes</button></section>
        <section className="card"><h2 className="h3">Mes parties en cours</h2>
          {mine == null ? <div className="skeleton short" /> : mine.length ? <ul className="mp-mine">{mine.map(x => <li key={x.id}><span className="pick-art"><GameArt mode={x.mode} /></span><span className="pick-mid"><b>{MODE[x.mode].t}</b><small>{x.others.join(', ') || 'en attente de joueurs'}</small></span><span className={'small ' + (x.turn === 'me' ? 'w' : 'muted')}>{x.turnText}</span><button className="btn sm ghost" onClick={() => onOpen(x.id)}>Ouvrir</button></li>)}</ul> : <p className="muted small">Aucune pour l'instant. Lance un salon ci-dessus.</p>}
        </section>
      </div>
    </div>
  );
}
const META_MIN = { domino: 15, dames: 15, rpsx: 2, quiz: 5, memory: 5, tttx: 5, othello: 10 };

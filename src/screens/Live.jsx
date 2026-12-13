import { useEffect, useMemo, useRef, useState } from 'react';
import { itemOf as rawItem } from '../../shared/content.js';
import { api, burst, useToast, Avatar, Icon, store } from '../lib.jsx';
import { suggestion } from '../../shared/gen.js';
import { PhotoPicker, Photo } from '../components/Photo.jsx';
import { MORE, SoftResults, Gallery, MashStory } from './LiveMore.jsx';
import { Outcome, HeadToHead } from '../components/Social.jsx';
import { EMOJIS, GRACE, buzz, uid, sec, fmt, comma, split, itemOf, lateText, HANDS, HAND_NAMES, TIER, TIER_INFO, tierItem, KIND, CARD, kindOf, TV_GAMES, LEVEL_GAMES, VERDICT, TRUTH } from './live/util.jsx';
import { NeverOpen } from './live/Never.jsx';
import { RevealCard, Results } from './live/Results.jsx';
import { KnowOpen } from './live/Know.jsx';
import { RpsOpen, WyrOpen, TruthOpen } from './live/Duels.jsx';

/* Jeux « en direct » : le serveur ouvre les manches, tient le chrono et révèle les réponses.
   L'écran ne décide rien : il affiche l'état reçu, à l'heure du serveur.
   Chaque jeu fournit sa configuration (textes, options, bandeaux, verdicts) dans CFG. */

/* ---------------- configuration par jeu ---------------- */
const CFG = {
  tot: {
    kicker: 'Ceci ou cela · le choix sous pression',
    h2: 'Pensez pareil, et vite.',
    rules: L => [<><b>{L.rhythm === 'live' ? '5 secondes' : 'Sans chrono'}</b> pour choisir entre deux options, en secret.</>,
      <><b>Même choix = points</b> pour le duo. Vous jouez ensemble, pas l'un contre l'autre.</>,
      <><b>La série multiplie</b> : ×1,5, ×2… jusqu'à ×3. La finale vaut double.</>],
    question: it => split(it.q),
    options: it => (it.o || []).map(t => ({ label: t })),
    tag: (r, L) => (r === L.n - 1 ? 'Finale · points doublés' : r === L.flash ? 'Manche éclair' : `Manche ${r + 1} / ${L.n}`),
    banner: (r, L) => (r === L.n - 1 ? { cls: 'final', title: 'Finale', sub: '3 options · 7 secondes · points doublés' }
      : r === L.flash ? { cls: 'flash', title: <><Icon.spark /> Manche éclair</>, sub: '3 secondes · +50 si vous êtes d\'accord' } : null),
    good: res => <><b>Pareil !</b> +{res.points} {res.mult > 1 && <span className="small">(×{comma(res.mult)}{res.speed ? ', +20 vitesse' : ''}{res.bonus ? ', +50 éclair' : ''}{res.final ? ', doublé' : ''})</span>}</>,
    bad: () => <><b>Pas cette fois.</b> La série repart de zéro.</>,
    pick: (it, c) => it.o?.[c],
  },
  who: {
    kicker: 'Qui de nous deux ? · accusation secrète',
    h2: 'Désignez le coupable. En secret.',
    rules: L => [<><b>{L.rhythm === 'live' ? '8 secondes' : 'Sans chrono'}</b> pour désigner qui correspond le mieux : toi ou l'autre.</>,
      <><b>Même verdict = +100</b> pour le duo. En cas de désaccord, chacun peut se justifier.</>,
      <><b>Deux cartes surprises</b> (Double, À l'envers) et une finale qui vaut double.</>],
    question: (it, r, L) => ['', L.cards[r] === 'flip' ? it.q.replace(' le plus ', ' le moins ') : it.q],
    options: (it, players, me) => players.map(p => ({ label: p.id === me.id ? 'Moi' : p.name, player: p })),
    tag: (r, L) => (r === L.n - 1 ? 'Finale · question du duo · ×2' : L.cards[r] === 'double' ? 'Carte Double · ×2' : L.cards[r] === 'flip' ? 'Carte À l\'envers' : `Manche ${r + 1} / ${L.n}`),
    banner: (r, L) => (r === L.n - 1 ? { cls: 'final', title: 'Finale', sub: 'La question du duo · points doublés' }
      : L.cards[r] === 'double' ? { cls: 'flash', title: <><Icon.spark /> Carte Double</>, sub: 'Cette manche vaut 200 points' }
      : L.cards[r] === 'flip' ? { cls: 'flash', title: <><Icon.spark /> Carte À l'envers</>, sub: 'Désignez celui qui l\'est… le moins' } : null),
    good: (res, players, me) => { const p = players[res.target]; return <><b>Unanimes : c'est {p?.id === me.id ? 'toi' : p?.name} !</b> +{res.points}{res.mult > 1 && <span className="small"> (×{res.mult})</span>}</>; },
    bad: (res, players, me) => {
      if (players.length === 2) {
        const mi = players.findIndex(p => p.id === me.id), other = players[1 - mi];
        const a = res.a[me.id], b = res.a[other.id];
        if (a === mi && b === 1 - mi) return <><b>Chacun s'accuse !</b> Vous plaidez tous les deux coupables.</>;
        if (a === 1 - mi && b === mi) return <><b>Vous vous accusez mutuellement !</b> Qui dit vrai ?</>;
      }
      return <><b>Pas le même verdict.</b>{res.points ? ` +${res.points}` : ''}</>;
    },
    pick: (it, c, players, me) => (players[c] ? (players[c].id === me.id ? 'toi' : players[c].name) : '—'),
    talk: true,
  },
  never: {
    kicker: 'Je n\'ai jamais · confession ou bluff',
    h2: 'Dis la vérité… ou pas.',
    rules: L => [<><b>{L.rhythm === 'live' ? '12 secondes' : 'Sans chrono'}</b> pour donner ta vraie réponse. Tu peux <b>bluffer</b> : l'autre verra l'inverse (3 bluffs par partie).</>,
      <>Puis tu <b>juges l'annonce</b> de l'autre : « Je te crois » ou « Bluff ! ».</>,
      <><b>Bon jugement +100</b>, bluff cru +150, faux soupçon +50 pour la victime. La finale vaut double.</>],
    question: it => ['', /^Je n'ai jamais/.test(it.q) ? it.q : 'Je n\'ai jamais… ' + it.q],
    options: () => [],
    tag: (r, L) => (r === L.n - 1 ? 'Finale · confession · ×2' : `Manche ${r + 1} / ${L.n}`),
    banner: (r, L) => (r === L.n - 1 ? { cls: 'final', title: 'Finale', sub: 'Une confession plus personnelle · points doublés' } : null),
    pick: (it, c) => (c === 0 ? 'déjà fait' : c === 1 ? 'jamais' : '—'),
    talk: true, duel: true, talkHint: 'Raconte ton anecdote (facultatif)…',
  },
};
CFG.know = {
  kicker: 'Tu me connais ? · mission : devine-moi',
  h2: 'Qui connaît le mieux l\'autre ?',
  rules: L => [<>À tour de rôle, <b>l'un répond en secret</b> pour lui-même, <b>l'autre devine</b>{L.rhythm === 'live' ? ' (10 secondes chacun)' : ''}.</>,
    <>Les manches valent <b>de plus en plus</b> : 100, 150 puis 200. Deux bonnes réponses d'affilée : +50.</>,
    <><b>Indice</b> : 2 mauvaises réponses retirées, points divisés par deux. Finale : une question ouverte, c'est l'autre qui valide.</>],
  question: it => ['', it.q],
  options: it => (it.o || []).map(t => ({ label: t })),
  tag: (r, L) => (r === L.n - 1 ? 'Finale · question ouverte' : `Manche ${r + 1} / ${L.n}`),
  banner: (r, L) => (r === L.n - 1 ? { cls: 'final', title: 'Finale', sub: 'Une question ouverte : écris ta réponse… et la sienne' } : null),
  pick: (it, c) => it.o?.[c],
  talk: true, duel: true, talkHint: 'Un commentaire sur la finale ?',
  stats: (st, p) => [[<>{st.right ?? 0}<small> / {st.tries ?? 0}</small></>, 'bonnes devinettes'], [st.hints ?? 0, 'indices utilisés'], [st.final === 'yes' ? 'Exact' : st.final === 'close' ? 'Presque' : st.final === 'no' ? 'Raté' : '—', 'finale']],
};
CFG.never.stats = (st) => [[<>{st.fooled ?? 0}<small> / {st.bluffs ?? 0}</small></>, 'bluffs réussis'], [st.right ?? 0, 'bons verdicts'], [st.done ?? 0, '« déjà fait »']];
CFG.rps = {
  kicker: 'Pierre, feuille, ciseaux · le duel des réflexes',
  h2: 'Premier à 3 points.',
  rules: L => [<>{L.rhythm === 'live' ? <><b>3 secondes</b> pour choisir, en secret. Sans choix, tu perds le coup.</> : <>Choisis en secret, quand tu veux.</>}</>,
    <>Pierre bat ciseaux, ciseaux bat feuille, feuille bat pierre. <b>Égalité : on rejoue.</b></>,
    <>Attention au <b>coup inversé</b> : une fois par match, le plus faible gagne.</>],
  question: () => ['', 'Pierre, feuille, ciseaux'],
  options: () => HAND_NAMES.map(t => ({ label: t })),
  tag: (r, L) => (r === L.flip ? `Coup ${r + 1} · inversé` : `Coup ${r + 1}`),
  banner: (r, L) => (r === L.flip ? { cls: 'flash', title: <><Icon.spark /> Coup inversé</>, sub: 'Le plus faible gagne : la pierre bat la feuille !' } : null),
  pick: (it, c) => HAND_NAMES[c],
  duel: true,
  stats: st => [[st.wins ?? 0, 'coups gagnés'], [st.fav ? HAND_NAMES[['pierre', 'feuille', 'ciseaux'].indexOf(st.fav)] : '—', 'main préférée'], [st.played ?? 0, 'coups joués']],
};
CFG.wyrhot = {
  kicker: 'Tu préfères… coquin · le choix qui fait rougir',
  h2: 'Jusqu\'où êtes-vous prêts à aller ?',
  rules: L => [<>Choisis ta <b>limite d'intensité</b>, en secret. La partie suit <b>la plus douce</b> des deux, sans dire qui l'a choisie.</>,
    <>Chaque manche : <b>ton choix</b>, puis <b>ce que l'autre va choisir</b>. Prédiction juste +100, même envie +50 chacun.</>,
    <>Tu peux <b>passer</b> une manche ou <b>baisser l'intensité</b> à tout moment, sans pénalité.</>],
  question: (it, r, L) => ['', tierItem(it, L, r).q],
  options: () => [],
  tag: (r, L) => `${r === L.n - 1 ? 'Finale · ×2' : `Manche ${r + 1} / ${L.n}`} · ${TIER[L.roundTier?.[r] ?? 0]}`,
  banner: (r, L) => (r === L.n - 1 ? { cls: 'final', title: 'Finale', sub: 'Le dernier choix · points doublés' } : null),
  pick: (it, c, players, me, L, r) => tierItem(it, L, r).o?.[c],
  duel: true,
  stats: st => [[st.right ?? 0, 'prédictions justes'], [<>{st.betsWon ?? 0}<small> / {st.bets ?? 0}</small></>, 'paris gagnés']],
};
CFG.truth = {
  kicker: 'Action ou vérité · la roulette infernale',
  h2: 'Tu oses, ou tu avoues ?',
  rules: L => [<>À ton tour, choisis <b>Action</b> ou <b>Vérité</b>… ou lance <b>la roue</b> : points doublés, mais elle peut tomber sur un Duel ou une Surprise.</>,
    <>L'autre écrit ton défi. <b>Vérité</b> : tu réponds. <b>Action</b> : tu envoies une photo comme preuve.</>,
    <>Défi validé : <b>+100</b> (+200 avec la roue). Écrire un défi : +20. Tu peux <b>passer</b>, ou jouer ton <b>joker</b> pour un autre défi.</>],
  question: () => ['', 'Action ou vérité'],
  options: () => [],
  tag: (r, L) => (r === L.n - 1 ? `Dernier tour · ${r + 1} / ${L.n}` : `Tour ${r + 1} / ${L.n}`),
  banner: (r, L) => (r === L.n - 1 ? { cls: 'final', title: 'Dernier tour', sub: 'Ose tout !' } : null),
  pick: () => '',
  talk: true, duel: true, talkHint: 'Un mot sur ce défi ?',
  stats: st => [[<>{st.done ?? 0}<small> / {st.tries ?? 0}</small></>, 'défis relevés'], [st.spins ?? 0, 'roues lancées'], [st.passes ?? 0, 'défis passés']],
};
CFG.avhot = {
  ...CFG.truth,
  kicker: 'Action ou vérité coquin · la roulette brûlante',
  h2: 'Jusqu\'où oserez-vous aller ?',
  rules: L => [<>Choisis ta <b>limite d'intensité</b>, en secret. La partie suit <b>la plus douce</b> des deux et monte doucement au fil des tours.</>,
    <>À ton tour : <b>Action</b>, <b>Vérité</b> ou <b>la roue</b> (points doublés : Action, Vérité, <b>Compliment</b> ou <b>Confidence</b>). L'autre écrit ton défi ; une action se prouve en photo, <b>toujours habillé(e)</b>.</>,
    <>Au palier doux, défi validé <b>+100</b> (+200 avec la roue). Aux paliers intime et audacieux, <b>aucun point</b> : on ose pour le plaisir. <b>Passer</b>, <b>joker</b> ou <b>baisser l'intensité</b> : toujours possible.</>],
  tag: (r, L) => `${r === L.n - 1 ? `Dernier tour · ${r + 1} / ${L.n}` : `Tour ${r + 1} / ${L.n}`} · ${TIER[L.roundTier?.[r] ?? 0]}`,
  banner: (r, L) => (r === L.n - 1 ? { cls: 'final', title: 'Dernier tour', sub: 'Le plus brûlant' } : null),
};
Object.assign(CFG, MORE);

function Uneasy({ id, round }) {
  const toast = useToast();
  const [done, setDone] = useState(null);
  if (done === round) return <p className="lv-uneasy small">Merci, c'est noté : elle ne te sera plus proposée. L'équipe en est informée, anonymement.</p>;
  return <button className="lv-uneasy link sm" onClick={async () => { try { await api(`/games/${id}/uneasy`, { round }); setDone(round); } catch (e) { toast(e.message); } }}>Cette question me gêne</button>;
}

export default function Live({ id, view, me, apply, top, onOpen, onExit }) {
  const toast = useToast();
  const { game: G, players: plist } = view;
  const L = view.crowd ? { ...view.live, crowd: view.crowd } : view.live;
  const C = CFG[L.game] || CFG.tot;
  // « Cette question me gêne » : toujours disponible pendant une manche, discret, sans conséquence pour l'autre joueur
  if (L.phase === 'open' && L.game !== 'rps') top = <>{top}<Uneasy id={id} round={L.round} /></>;
  // joueurs dans l'ordre du moteur (pour « Qui de nous deux », le choix est le rang du joueur)
  const players = L.players.map(pid => plist.find(p => p.id === pid) || { id: pid, name: '?' });
  const nameOf = pid => (pid === me.id ? 'Toi' : players.find(p => p.id === pid)?.name || 'L\'autre');
  const others = players.filter(p => p.id !== me.id);
  const other = others[0];

  // horloge du serveur : jamais celle du téléphone pour les chronos
  const offset = useRef(0);
  useEffect(() => { if (view.serverNow) offset.current = view.serverNow - Date.now(); }, [view]);
  const [, setTick] = useState(0);
  const now = Date.now() + offset.current;
  const moving = L.phase === 'open' || L.phase === 'intro' || L.phase === 'reveal' || L.phase === 'paused';
  useEffect(() => { if (!moving) return; const t = setInterval(() => setTick(x => x + 1), 100); return () => clearInterval(t); }, [moving]);

  // relire l'état pile aux moments où le serveur va changer de phase (en plus du rafraîchissement régulier)
  useEffect(() => {
    const at = L.phase === 'open' ? (L.deadline_at ? L.deadline_at + GRACE + 120 : null) : L.phase === 'reveal' ? L.phase_until + 80 : L.phase === 'intro' ? L.intro_until + 80 : null;
    if (!at) return;
    const t = setTimeout(() => api(`/games/${id}`).then(apply).catch(() => {}), Math.max(50, at - (Date.now() + offset.current)));
    return () => clearTimeout(t);
  }, [L.phase, L.round, L.deadline_at, L.phase_until, L.intro_until]); // eslint-disable-line react-hooks/exhaustive-deps

  // envoyer une action : même identifiant en cas de nouvel essai, donc jamais deux fois
  const [busy, setBusy] = useState(false);
  const [level, setLevel] = useState(null);
  const [picked, setPicked] = useState(null); // choix affiché tout de suite, avant la réponse du serveur
  async function act(type, payload) {
    const action_id = uid();
    setBusy(true);
    for (let k = 0; k < 4; k++) {
      try { apply(await api(`/games/${id}/action`, { action_id, type, payload })); setBusy(false); return true; }
      catch (x) {
        if (x.status) { toast(x.message, false); setBusy(false); return false; }
        await new Promise(ok => setTimeout(ok, 1000 * 2 ** k)); // réseau coupé : on réessaie
      }
    }
    toast('Connexion perdue. Réessaie dans un instant.', false); setBusy(false); return false;
  }
  useEffect(() => setPicked(null), [L.round, L.phase]);

  // à ton rythme : chacun voit les révélations qu'il a manquées, une par une
  const seenKey = 'nd-live-seen-' + id;
  const [seen, setSeen] = useState(() => Number(store.get(seenKey) || 0));
  const markSeen = n => { setSeen(n); store.set(seenKey, n); };
  useEffect(() => { if (L.rhythm === 'live' && L.phase !== 'results') markSeen(L.results.length); }, [L.results.length, L.rhythm]); // eslint-disable-line react-hooks/exhaustive-deps

  // effets de révélation (une fois par manche)
  const cheered = useRef(-1);
  const last = L.results[L.results.length - 1];
  const revealOn = L.phase === 'reveal' && now >= L.reveal_at;
  useEffect(() => {
    if (!revealOn || !last || cheered.current === last.r) return;
    cheered.current = last.r;
    if (last.match) { burst(last.final ? 90 : 36); buzz([30, 40, 30]); } else buzz(60);
  }, [revealOn, last?.r]); // eslint-disable-line react-hooks/exhaustive-deps

  const scoreBar = (
    <div className="lv-bar">
      {C.noScore ? <span className="lv-total" aria-hidden="true">{C.hot ? '💗' : '💬'}</span> : C.duel ? players.map(p => <span key={p.id} className={'lv-total' + (p.id === me.id ? ' me' : '')}><Avatar id={p.id} name={p.name} />{fmt(L.score.per?.[p.id] || 0)}</span>)
        : <span className="lv-total" aria-label={`Score du duo : ${L.score.total} points`}><Icon.star />{fmt(L.score.total)}</span>}
      {L.score.streak >= 2 && <span className="lv-streak"><Icon.flame />Série {L.score.streak} · prochain accord ×{comma(Math.min(3, 1 + 0.5 * L.score.streak))}</span>}
      <span className="lv-rhythm">{L.rhythm === 'live' ? 'En direct' : 'À ton rythme'}</span>
    </div>
  );
  const revealProps = { C, G, L, players, me, nameOf, act, busy };

  /* ---------- introduction ---------- */
  if (L.phase === 'intro') {
    // (level : limite d'intensité choisie, jeux 18+)
    const ready = !!L.ready[me.id];
    return (
      <div className="room lv">{top}
        <div className="card lv-intro fade">
          <span className="lv-kicker">{C.kicker}</span>
          <h2>{C.h2}</h2>
          <ol className="lv-rules">{C.rules(L).map((x, k) => <li key={k}>{x}</li>)}</ol>
          <div className="lv-ready">
            {players.map(p => <span key={p.id} className={'lv-chip' + (L.ready[p.id] ? ' on' : '')}><Avatar id={p.id} name={p.name} />{p.id === me.id ? 'Toi' : p.name}{L.ready[p.id] && <Icon.check />}</span>)}
          </div>
          {LEVEL_GAMES.includes(L.game) && !ready && (
            <div className="lv-levels" role="radiogroup" aria-label="Ta limite d'intensité">
              {TIER.map((t, k) => <button key={t} role="radio" aria-checked={level === k} className={'lv-level' + (level === k ? ' sel' : '')} onClick={() => setLevel(k)}><span>{TIER_INFO[k][0]}</span><b>{t}</b><small>{TIER_INFO[k][1]}</small></button>)}
              <p className="small lv-center">Personne ne verra ton choix.</p>
            </div>
          )}
          {C.introChoice && !ready && (
            <div className="lv-levels" role="radiogroup" aria-label={C.introChoice.label}>
              {C.introChoice.options.map(([v, t, d], k) => <button key={k} role="radio" aria-checked={level === k} className={'lv-level' + (level === k ? ' sel' : '')} onClick={() => setLevel(k)}><span>{k ? '⏱️' : '🚪'}</span><b>{t}</b><small>{d}</small></button>)}
            </div>
          )}
          {LEVEL_GAMES.includes(L.game) && ready && L.myLevel != null && <p className="small lv-center">Ta limite : <b>{TIER[L.myLevel]}</b>. Tu pourras toujours baisser l'intensité pendant la partie.</p>}
          <button className="btn full" disabled={ready || busy || (LEVEL_GAMES.includes(L.game) && level == null)} onClick={() => act('ready', LEVEL_GAMES.includes(L.game) ? { level: ['doux', 'intime', 'audacieux'][level] } : C.introChoice ? { [C.introChoice.key]: C.introChoice.options[level ?? 0][0] } : undefined)}>{ready ? 'Prêt ! On attend ' + (other?.name || 'l\'autre') + '…' : LEVEL_GAMES.includes(L.game) && level == null ? 'Choisis ta limite' : 'Je suis prêt'}</button>
          <p className="small lv-center">Départ automatique dans {sec(L.intro_until - now)} s</p>
        </div>
      </div>
    );
  }

  /* ---------- fin de partie ---------- */
  if (L.phase === 'results') return <Results {...{ C, G, L, players, me, nameOf, top, onOpen, onExit, toast, id }} />;

  /* ---------- à ton rythme : révélation manquée ---------- */
  if (L.rhythm === 'async' && seen < L.results.length) {
    const res = L.results[seen];
    return (
      <div className="room lv">{top}{scoreBar}
        <RevealCard {...revealProps} res={res} talkOpen />
        <button className="btn full lv-next" onClick={() => markSeen(seen + 1)}>Continuer</button>
      </div>
    );
  }

  /* ---------- pause : quelqu'un a disparu ---------- */
  if (L.phase === 'paused') {
    const long = now - L.paused_at > 60000;
    return (
      <div className="room lv">{top}{scoreBar}
        <div className="card lv-pause fade">
          <span className="empty-ic"><Icon.clock /></span>
          <h2 className="h3">{other ? other.name : 'L\'autre joueur'} semble parti{long ? '' : '…'}</h2>
          <p className="muted">{long ? 'Vous pouvez continuer chacun à votre rythme : la partie reprendra quand il ou elle reviendra.' : `La manche ${L.round + 1} reprendra dès son retour, avec un chrono complet. Ta réponse est gardée.`}</p>
          {long && <div className="row"><button className="btn" disabled={busy} onClick={() => act('async')}>Continuer à notre rythme</button><button className="btn ghost" onClick={onExit}>Revenir plus tard</button></div>}
          {!long && <p className="small">Encore {sec(60000 - (now - L.paused_at))} s avant de proposer autre chose.</p>}
        </div>
      </div>
    );
  }

  /* ---------- révélation (en direct) ---------- */
  if (L.phase === 'reveal') {
    if (now < L.reveal_at || !last) return <div className="room lv">{top}{scoreBar}<p className="pulse lv-center" style={{ marginTop: 60 }}>Révélation…</p></div>;
    const iNext = L.next.includes(me.id);
    return (
      <div className="room lv">{top}{scoreBar}
        <RevealCard {...revealProps} res={last} talkOpen={!last.match} />
        <div className="lv-progress" aria-hidden="true"><i style={{ width: Math.min(100, 100 * (now - L.reveal_at) / (L.phase_until - L.reveal_at)) + '%' }} /></div>
        {C.talk && (L.game === 'know' ? last.open : !last.match) && (
          <button className="btn ghost full lv-next" disabled={iNext || busy} onClick={() => act('next')}>
            {iNext ? `On attend ${others.filter(p => !L.next.includes(p.id)).map(p => p.name).join(', ') || '…'}` : 'Continuer'}
          </button>
        )}
      </div>
    );
  }

  /* ---------- manche ouverte ---------- */
  const r = L.round, it = itemOf(G, r);
  const final = r === L.n - 1;
  if (now < L.opened_at - 150) {
    const left = L.opened_at - now, b = C.banner(r, L);
    return (
      <div className="room lv">{top}{scoreBar}
        <div className={'lv-banner fade' + (b ? ' ' + b.cls : '')} role="status">
          {r === 0 ? <><span className="lv-count" key={sec(left)}>{sec(left)}</span><p>Préparez-vous…</p></>
            : b ? <><strong>{b.title}</strong><p>{b.sub}</p></>
            : <><strong>Manche {r + 1}</strong><p>sur {L.n}</p></>}
        </div>
      </div>
    );
  }
  if (MORE[L.game]) { const Open = MORE[L.game].Open; return <Open {...{ G, L, C, it, r, players, me, others, act, busy, now, top, scoreBar, final, id, apply, toast, itemOf }} />; }
  if (L.game === 'never') return <NeverOpen {...{ G, L, C, it, r, players, me, others, act, busy, now, top, scoreBar, final }} />;
  if (TV_GAMES.includes(L.game)) return <TruthOpen {...{ G, L, C, r, players, me, others, act, busy, now, top, scoreBar, final, id, apply, toast }} />;
  if (L.game === 'wyrhot') return <WyrOpen {...{ G, L, C, it, r, players, me, others, act, busy, now, top, scoreBar, final }} />;
  if (L.game === 'rps') return <RpsOpen {...{ L, C, r, players, me, others, act, busy, now, top, scoreBar }} />;
  if (L.game === 'know') return <KnowOpen {...{ G, L, C, it, r, players, me, others, act, busy, now, top, scoreBar, final }} />;
  const mine = L.mine ? L.mine.c : picked;
  const [theme, q] = C.question(it, r, L);
  const opts = C.options(it, players, me);
  const total = L.deadline_at ? L.deadline_at - L.opened_at : 0;
  const left = L.deadline_at ? Math.max(0, L.deadline_at - now) : 0;
  const late = L.deadline_at && now > L.deadline_at + GRACE;
  const card = !final && C.banner(r, L);
  return (
    <div className={'room lv' + (final ? ' lv-final' : '')}>{top}{scoreBar}
      <div className={'lv-q fade' + (card ? ' lv-card' : '')} key={'q' + r}>
        <span className="tag">{C.tag(r, L)}{theme ? ' · ' + theme : ''}</span>
        <h2>{q}</h2>
        {L.deadline_at && <div className={'lv-timer' + (left < 1500 ? ' hot' : '')} role="timer" aria-label={`${sec(left)} secondes`}><i style={{ width: (100 * left / total) + '%' }} /></div>}
      </div>
      <div className={'lv-opts n' + opts.length + (opts[0]?.player ? ' who' : '')}>
        {opts.map((o, k) => (
          <button key={k} className={'lv-opt' + (o.player ? ' lv-person' : '') + (mine === k ? ' sel' : mine != null ? ' off' : '')} disabled={mine != null || busy || late}
            onClick={async () => { setPicked(k); buzz(15); if (!(await act('answer', { round: r, choice: k }))) setPicked(null); }}>
            {o.player && <Avatar id={o.player.id} name={o.player.name} />}
            <span>{o.label}</span>
          </button>
        ))}
      </div>
      <div className="lv-who" aria-live="polite">
        {mine == null && late && <p className="lv-late">Trop tard !</p>}
        {others.map(p => (
          <span key={p.id} className={'lv-chip' + (L.answered.includes(p.id) ? ' on' : '')}><Avatar id={p.id} name={p.name} />
            {L.answered.includes(p.id) ? `${p.name} a choisi` : mine != null ? `${p.name} réfléchit…` : p.name}{L.answered.includes(p.id) && <Icon.check />}</span>
        ))}
        {mine != null && L.rhythm === 'async' && others.some(p => !L.answered.includes(p.id)) && <p className="small">{other?.name || 'L\'autre'} répondra quand il ou elle pourra : on te prévient.</p>}
      </div>
    </div>
  );
}


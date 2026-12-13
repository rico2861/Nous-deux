import { useEffect, useMemo, useRef, useState } from 'react';
import { itemOf as rawItem } from '../../shared/content.js';
import { api, burst, useToast, Avatar, Icon, store } from '../lib.jsx';
import { suggestion } from '../../shared/gen.js';
import { PhotoPicker, Photo } from '../components/Photo.jsx';
import { MORE, SoftResults, Gallery, mashStory } from './LiveMore.jsx';
import { Outcome, HeadToHead } from '../components/Social.jsx';

/* Jeux « en direct » : le serveur ouvre les manches, tient le chrono et révèle les réponses.
   L'écran ne décide rien : il affiche l'état reçu, à l'heure du serveur.
   Chaque jeu fournit sa configuration (textes, options, bandeaux, verdicts) dans CFG. */
const EMOJIS = ['😂', '❤️', '😳', '🔥'];
const GRACE = 500;
const buzz = ms => { try { navigator.vibrate?.(ms); } catch { /* ignore */ } };
const uid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 12));
const sec = ms => Math.max(0, Math.ceil(ms / 1000));
const fmt = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const comma = x => String(x).replace('.', ',');
const split = q => { const k = q.indexOf(' : '); return k > 0 ? [q.slice(0, k), q.slice(k + 3)] : ['', q]; };
const itemOf = (G, r) => { const it = rawItem(G, r); return typeof it === 'string' ? { q: it } : it || { q: '' }; };

// « Tu n'as pas choisi à temps », « Nadia n'a pas… », « Personne n'a… »
function lateText(late, n, meId, nameOf) {
  if (late.length === n) return 'Personne n\'a choisi à temps.';
  if (late.length === 1) return late[0].id === meId ? 'Tu n\'as pas choisi à temps.' : `${nameOf(late[0].id)} n'a pas choisi à temps.`;
  return late.map(p => (p.id === meId ? 'toi' : nameOf(p.id))).join(', ').replace(/^./, c => c.toUpperCase()) + ' n\'ont pas choisi à temps.';
}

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
const HANDS = ['✊', '✋', '✌️'], HAND_NAMES = ['Pierre', 'Feuille', 'Ciseaux'];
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
const TIER = ['Doux', 'Intime', 'Audacieux'];
const TIER_INFO = [['🌸', 'Romantique et tendre'], ['🔥', 'Gestes, émotions, séduction'], ['🌶️', 'Séduction assumée, jamais explicite']];
const tierItem = (it, L, r) => (it.tiers ? it.tiers[L.roundTier?.[r] ?? 0] || it : it);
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
const KIND = { action: 'Action', verite: 'Vérité' };
const CARD = { compliment: '💐 Compliment', confidence: '🤫 Confidence' };
const kindOf = tv => (tv.card ? CARD[tv.card] : tv.duel ? 'Duel' : KIND[tv.kind]);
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
const TV_GAMES = ['truth', 'avhot'];
const LEVEL_GAMES = ['wyrhot', 'avhot', 'flirt'];
const VERDICT = { yes: 'Exact', close: 'Presque', no: 'Raté' };

const TRUTH = { done: 'Je l\'ai déjà fait', never: 'Jamais' };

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

/* Je n'ai jamais : 1) vraie réponse + bluff éventuel, 2) jugement de l'annonce de l'autre */
function NeverOpen({ G, L, C, it, r, players, me, others, act, busy, now, top, scoreBar, final }) {
  const [truth, setTruth] = useState(null);
  const [bluff, setBluff] = useState(false);
  const [sent, setSent] = useState(null);
  useEffect(() => { setTruth(null); setBluff(false); setSent(null); }, [r, L.step]);
  const pub = L.pub || {};
  const [, q] = C.question(it, r, L);
  const total = L.deadline_at ? L.deadline_at - L.opened_at : 0;
  const left = L.deadline_at ? Math.max(0, L.deadline_at - now) : 0;
  const late = L.deadline_at && now > L.deadline_at + GRACE;
  const done = !!L.mine || sent != null;
  const tgt = players.find(p => p.id === pub.target);
  const claim = pub.claims?.[pub.target];
  const flip = t => (t === 'done' ? 'never' : 'done');
  async function send(payload) { setSent(payload); if (!(await act('answer', { round: r, step: L.step, ...payload }))) setSent(null); }
  return (
    <div className={'room lv' + (final ? ' lv-final' : '')}>{top}{scoreBar}
      <div className="lv-q fade" key={'q' + r + '-' + L.step}>
        <span className="tag">{C.tag(r, L)} · {L.step === 0 ? 'ta réponse' : 'ton verdict'}</span>
        <h2>{q}</h2>
        {L.deadline_at && <div className={'lv-timer' + (left < 2500 ? ' hot' : '')} role="timer" aria-label={`${sec(left)} secondes`}><i style={{ width: (100 * left / total) + '%' }} /></div>}
      </div>
      {L.step === 0 ? (
        done ? (
          <div className="card lv-nv-done fade">
            <p>Tu as annoncé <b>« {TRUTH[(L.mine || sent).claim || ((sent?.bluff ? flip(sent.truth) : sent?.truth))]} »</b>{(L.mine || sent).bluff ? <span className="lv-bluff">bluff</span> : null}</p>
            <p className="small">{L.waiting.length ? `${others.map(p => p.name).join(', ')} réfléchit…` : 'Place au verdict…'}</p>
          </div>
        ) : (
          <>
            <p className="lv-nv-label">Ta vraie réponse</p>
            <div className="lv-opts n2">
              {['done', 'never'].map(t => <button key={t} className={'lv-opt' + (truth === t ? ' sel' : truth ? ' off' : '')} disabled={late || busy} onClick={() => setTruth(t)}><span>{TRUTH[t]}</span></button>)}
            </div>
            <label className={'lv-nv-bluff' + (bluff ? ' on' : '') + (pub.bluffs_left > 0 ? '' : ' none')}>
              <input type="checkbox" checked={bluff} disabled={!pub.bluffs_left || late} onChange={e => setBluff(e.target.checked)} />
              <span><b>Bluffer</b>{truth ? <>{others[0]?.name || 'L\'autre'} verra « {TRUTH[flip(truth)]} »</> : 'L\'autre verra l\'inverse de ta réponse'}<small>{pub.bluffs_left > 0 ? `${pub.bluffs_left} bluff${pub.bluffs_left > 1 ? 's' : ''} restant${pub.bluffs_left > 1 ? 's' : ''}` : 'Plus de bluff'}</small></span>
            </label>
            <button className="btn full" disabled={!truth || busy || late} onClick={() => send({ truth, bluff })}>{late ? 'Trop tard !' : bluff ? 'Annoncer (en bluffant)' : 'Annoncer'}</button>
          </>
        )
      ) : !L.needs ? (
        <div className="card lv-nv-done fade"><p><b>{tgt?.name || 'L\'autre'}</b> n'a rien annoncé à temps : rien à juger.</p><p className="small">On attend le verdict de {others.map(p => p.name).join(', ')}…</p></div>
      ) : (
        <>
          <div className="lv-claim fade">
            <Avatar id={tgt?.id} name={tgt?.name} />
            <span><small>{tgt?.name} annonce</small><b>« {TRUTH[claim] || '…'} »</b></span>
          </div>
          {done ? <p className="lv-center small">Verdict envoyé : <b>{(L.mine ?? sent)?.believe ? 'Je te crois' : 'Bluff !'}</b>. {L.waiting.length ? 'On attend l\'autre verdict…' : ''}</p> : (
            <div className="lv-opts n2">
              <button className="lv-opt" disabled={busy || late} onClick={() => send({ believe: true })}><span>Je te crois</span></button>
              <button className="lv-opt lv-accuse" disabled={busy || late} onClick={() => send({ believe: false })}><span>Bluff !</span></button>
            </div>
          )}
          {pub.mine && <p className="small lv-center">Toi, tu as annoncé « {TRUTH[pub.mine.claim]} »{pub.mine.bluff ? ' (bluff)' : ''}.</p>}
        </>
      )}
    </div>
  );
}

// « Nadia t'a cru : bluff réussi ! », « Tu l'as démasqué ! », « Nadia a crié au bluff… à tort. »
function outcomeText(c, J, j, you, judgeIsMe, nameOf) {
  if (!J || j == null) return 'Pas de verdict à temps.';
  const who = judgeIsMe ? 'Tu' : nameOf(J.id), obj = you ? 't\'' : 'l\'', has = judgeIsMe ? 'as' : 'a';
  if (c.bluff) return j ? `${who} ${obj}${has} cru : bluff réussi !` : `${who} ${obj}${has} démasqué !`;
  return j ? `${who} ${obj}${has} cru.` : `${who} ${has} crié au bluff… à tort.`;
}

function NeverReveal({ res, players, me, nameOf }) {
  const target = p => players[(players.findIndex(x => x.id === p.id) + 1) % players.length];
  const judgeOf = p => players.find(J => target(J).id === p.id); // celui qui juge p
  return (
    <div className="lv-nv-rows" role="status">
      {players.map(p => {
        const c = res.claims?.[p.id], J = judgeOf(p), j = J ? res.judge?.[J.id] : null, you = p.id === me.id;
        if (!c) return <div key={p.id} className="lv-nv-row"><Avatar id={p.id} name={p.name} /><span>{you ? <><b>Tu</b> n'as rien annoncé à temps.</> : <><b>{nameOf(p.id)}</b> n'a rien annoncé à temps.</>}</span></div>;
        const outcome = outcomeText(c, J, j, you, J?.id === me.id, nameOf);
        return (
          <div key={p.id} className={'lv-nv-row' + (c.bluff ? ' bluff' : '')}>
            <Avatar id={p.id} name={p.name} />
            <span>
              <span>{you ? <><b>Tu</b> as annoncé</> : <><b>{nameOf(p.id)}</b> a annoncé</>} « {TRUTH[c.claim]} »
              {c.bluff ? <> <span className="lv-bluff">bluff</span> en vrai : {TRUTH[c.truth].toLowerCase()}</> : <> : c'est vrai.</>}</span>
              <small>{outcome}</small>
            </span>
            <b className="lv-nv-pts">{res.per?.[p.id] ? '+' + res.per[p.id] : '0'}</b>
          </div>
        );
      })}
      {res.final && <p className="small lv-center">Finale : points doublés.</p>}
    </div>
  );
}

/* La révélation d'une manche : les choix de chacun, les points, les réactions, la justification */
function RevealCard({ C, G, L, players, me, nameOf, act, busy, res, talkOpen }) {
  const it = itemOf(G, res.r);
  const [theme, q] = C.question(it, res.r, L);
  const opts = C.options(it, players, me);
  const myReact = L.reactions[res.r + ':' + me.id];
  const late = players.filter(p => res.a[p.id] == null);
  const mySay = L.says[res.r + ':' + me.id];
  const [text, setText] = useState('');
  return (
    <div className={'lv-reveal fade' + (res.match ? ' ok' : ' ko')}>
      <span className="tag">{C.tag(res.r, L)}{theme ? ' · ' + theme : ''}</span>
      {MORE[L.game] ? (C.revealTitle ? <h2>{C.revealTitle(res, G, itemOf)}</h2> : !C.noQ && <h2>{q}</h2>) : !TV_GAMES.includes(L.game) && <h2>{q}</h2>}
      <div className={'lv-opts' + (opts[0]?.player ? ' who n' + opts.length : '')}>
        {!['know', 'rps', 'wyrhot', 'truth', 'avhot'].includes(L.game) && !MORE[L.game] && opts.map((o, k) => {
          const who = players.filter(p => res.a[p.id] === k);
          return (
            <div key={k} className={'lv-opt shown' + (o.player ? ' lv-person' : '') + (who.length ? ' sel' : ' off')}>
              {o.player && <Avatar id={o.player.id} name={o.player.name} />}
              <span>{o.label}</span>
              <span className="lv-avs">{who.map(p => <Avatar key={p.id} id={p.id} name={p.name} />)}</span>
            </div>
          );
        })}
      </div>
      {MORE[L.game] ? (() => { const Rv = MORE[L.game].Reveal; return <Rv res={res} it={it} players={players} me={me} nameOf={nameOf} crowd={L.crowd?.[res.r]} />; })() : L.game === 'never' ? <NeverReveal res={res} players={players} me={me} nameOf={nameOf} /> : L.game === 'know' ? <KnowReveal res={res} it={it} players={players} me={me} nameOf={nameOf} /> : L.game === 'rps' ? <RpsReveal res={res} players={players} me={me} /> : TV_GAMES.includes(L.game) ? <TruthReveal res={res} players={players} me={me} nameOf={nameOf} /> : L.game === 'wyrhot' ? <WyrReveal res={res} it={tierItem(it, L, res.r)} players={players} me={me} nameOf={nameOf} /> : (
      <p className="lv-verdict" role="status">
        {res.match ? C.good(res, players, me) : late.length ? <><b>Trop tard…</b> {lateText(late, players.length, me.id, nameOf)}</> : C.bad(res, players, me)}
      </p>)}
      {C.talk && (L.game === 'know' ? res.open : !res.match && (!late.length || L.game === 'never')) && (
        <div className="lv-talk">
          {players.filter(p => L.says[res.r + ':' + p.id]).map(p => <p key={p.id} className="lv-say"><b>{nameOf(p.id)}</b> « {L.says[res.r + ':' + p.id]} »</p>)}
          {talkOpen && !mySay && (
            <form className="lv-say-form" onSubmit={async e => { e.preventDefault(); if (text.trim().length >= 2 && (await act('say', { round: res.r, text }))) setText(''); }}>
              <input className="field" maxLength={L.game === 'never' ? 140 : 100} value={text} onChange={e => setText(e.target.value)} placeholder={C.talkHint || 'Justifie-toi en une phrase…'} aria-label="Ton message" />
              <button className="btn" disabled={busy || text.trim().length < 2}>Envoyer</button>
            </form>
          )}
        </div>
      )}
      <div className="lv-react">
        {EMOJIS.map(e => <button key={e} className={'lv-emo' + (myReact === e ? ' on' : '')} disabled={!!myReact} onClick={() => act('react', { round: res.r, emoji: e })} aria-label={'Réagir ' + e}>{e}</button>)}
        {players.filter(p => p.id !== me.id && L.reactions[res.r + ':' + p.id]).map(p => <span key={p.id} className="lv-got">{p.name} : {L.reactions[res.r + ':' + p.id]}</span>)}
      </div>
    </div>
  );
}

function Results({ C, G, L, players, me, nameOf, top, onOpen, onExit, toast, id }) {
  const total = L.score.total;
  const beaten = L.record == null ? null : total > L.record;
  useEffect(() => { if (beaten || L.record == null) burst(beaten ? 90 : 50); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [shown, setShown] = useState(0);
  useEffect(() => { // le compteur défile jusqu'au total
    if (matchMedia?.('(prefers-reduced-motion: reduce)').matches) return setShown(total);
    let raf, t0;
    const run = t => { t0 ??= t; const k = Math.min(1, (t - t0) / 1500); setShown(Math.round(total * (1 - (1 - k) ** 3))); if (k < 1) raf = requestAnimationFrame(run); };
    raf = requestAnimationFrame(run);
    return () => cancelAnimationFrame(raf);
  }, [total]);
  const best = useMemo(() => L.results.filter(x => x.match).sort((a, b) => b.points - a.points)[0], [L.results]);
  async function rematch() { try { const d = await api(`/games/${id}/rematch`, {}); onOpen(d.id); } catch (x) { toast(x.message, false); } }
  const other = players.find(p => p.id !== me.id);
  const pickText = (x, p) => { const c = x.a[p.id]; return c == null ? '—' : C.pick(itemOf(G, x.r), c, players, me); };
  const who = L.game === 'who';
  if (C.noScore) return <SoftResults {...{ C, G, L, players, me, nameOf, top, onOpen, onExit, rematch, other, itemOf }} />;
  if (C.duel) return <DuelResults {...{ C, G, L, players, me, nameOf, top, onOpen, onExit, rematch, other, pickText, id }} />;
  const named = p => L.stats?.[p.id]?.named || 0;
  const top2 = who ? players.slice().sort((a, b) => named(b) - named(a)) : [];
  const most = who && top2.length && (top2.length < 2 || named(top2[0]) > named(top2[1])) ? top2[0] : null;
  return (
    <div className="room lv">{top}
      <div className="card lv-end fade">
        <span className="lv-kicker">{L.rhythm === 'live' ? 'Partie en direct' : 'Partie à votre rythme'}</span>
        <h2 className="lv-title">{L.title}</h2>
        <strong className="lv-big">{fmt(shown)}<small> points</small></strong>
        <p className="lv-rec">{L.record == null ? 'Premier score enregistré pour votre duo.' : beaten ? `Nouveau record ! L'ancien : ${fmt(L.record)}.` : `Votre record : ${fmt(L.record)}.`}</p>
        <div className="lv-stats">
          <span><b>{L.score.matches}<small> / {L.n}</small></b><small>{who ? 'verdicts communs' : 'accords'}</small></span>
          {!who && <span><b>{L.score.best}</b><small>meilleure série</small></span>}
          {!who && L.game === 'tot' && L.rhythm === 'live' && players.map(p => <span key={p.id}><b>{L.stats?.[p.id]?.avg_ms != null ? comma((L.stats[p.id].avg_ms / 1000).toFixed(1)) + ' s' : '—'}</b><small>vitesse de {p.id === me.id ? 'toi' : p.name}</small></span>)}
          {who && players.map(p => <span key={p.id}><b>{L.stats?.[p.id]?.named ?? 0}</b><small>désignations · {p.id === me.id ? 'toi' : p.name}</small></span>)}
          {who && players.map(p => <span key={p.id + 's'}><b>{L.stats?.[p.id]?.self ?? 0}</b><small>aveux · {p.id === me.id ? 'toi' : p.name}</small></span>)}
        </div>
        {who && <p className="small">{most ? <>Le plus souvent désigné : <b>{most.id === me.id ? 'toi' : most.name}</b>.</> : 'Autant désignés l\'un que l\'autre.'}</p>}
        {C.story && <p className="lv-story">{mashStory(L, G, itemOf)}</p>}
        {!who && best && !C.story && <p className="small">Moment fort : manche {best.r + 1}, {C.pick(itemOf(G, best.r), Object.values(best.a)[0], players, me)} pour tous les deux, +{best.points}.</p>}
        <div className="row">
          {G.nextId ? <button className="btn" onClick={() => onOpen(G.nextId)}>{other?.name || 'L\'autre'} veut une revanche</button> : <button className="btn" onClick={rematch}>Revanche</button>}
          <button className="btn ghost" onClick={onExit}>Autre jeu</button>
        </div>
      </div>
      <div className="card lv-log">
        <h3 className="h3">Les {L.n} manches</h3>
        <ol>{L.results.map(x => { const it = itemOf(G, x.r); const [th, q] = C.question(it, x.r, L); return (
          <li key={x.r} className={x.match ? 'ok' : ''}><span>{th ? th + ' : ' : ''}{q}</span><span className="small">{players.map(p => `${nameOf(p.id)}${who ? ' → ' : ' : '}${pickText(x, p)}`).join(' · ')}</span><b>{x.points ? '+' + x.points : '0'}</b></li>
        ); })}</ol>
      </div>
    </div>
  );
}

/* Fin d'un jeu en duel (Je n'ai jamais) : un vainqueur, le score de chacun, des statistiques ludiques */
function DuelResults({ C, G, L, players, me, nameOf, top, onOpen, onExit, rematch, other, pickText, id }) {
  const w = L.stats?.winner ? players.find(p => p.id === L.stats.winner) : null;
  // écran de fin une seule fois par partie (gardé pour l'onglet)
  const [oc, setOc] = useState(() => !store.get('nd-oc-' + id, false) && players.some(p => p.id === me.id));
  const closeOc = () => { setOc(false); store.set('nd-oc-' + id, true); };
  const sc = players.length === 2 && other ? `${fmt(L.score.per?.[me.id] || 0)} – ${fmt(L.score.per?.[other.id] || 0)}` : null;
  useEffect(() => { if (w?.id === me.id) burst(90); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const st = p => L.stats?.[p.id] || {};
  return (
    <div className="room lv">{top}
      {oc && <Outcome kind={!w ? 'draw' : w.id === me.id ? 'win' : 'lose'} title={!w ? 'Égalité' : w.id === me.id ? 'Gagné !' : 'Perdu'} score={sc} sub={!w ? 'Impossible de vous départager.' : w.id === me.id ? L.title : `${w.name} l'emporte cette fois.`} onClose={closeOc} />}
      <div className="card lv-end fade">
        <span className="lv-kicker">{w ? L.title : C.kicker}</span>
        <h2 className="lv-title">{w ? (w.id === me.id ? 'Tu l\'emportes !' : `${w.name} l'emporte !`) : 'Égalité parfaite'}</h2>
        <div className="lv-duel">
          {players.map(p => (
            <span key={p.id} className={w?.id === p.id ? 'win' : ''}><Avatar id={p.id} name={p.name} /><b>{fmt(L.score.per?.[p.id] || 0)}</b><small>{p.id === me.id ? 'toi' : p.name}</small></span>
          ))}
        </div>
        {C.note && <p className="small">{C.note}</p>}
        <div className="lv-stats">
          {C.stats && C.stats(st(players[0]), players[0]).map((_, k) => players.map(p => { const [v, label] = C.stats(st(p), p)[k]; return <span key={p.id + k}><b>{v}</b><small>{label} · {p.id === me.id ? 'toi' : p.name}</small></span>; }))}
        </div>
        <div className="row">
          {G.nextId ? <button className="btn" onClick={() => onOpen(G.nextId)}>{other?.name || 'L\'autre'} veut une revanche</button> : <button className="btn" onClick={rematch}>Revanche</button>}
          <button className="btn ghost" onClick={onExit}>Autre jeu</button>
        </div>
      </div>
      <div className="card lv-log">
        <h3 className="h3">{L.game === 'never' ? `Les ${L.n} confessions` : L.game === 'rps' ? `Les ${L.results.length} coups` : TV_GAMES.includes(L.game) ? `Les ${L.n} tours` : `Les ${L.n} manches`}</h3>
        <ol>{L.results.map(x => { const q = TV_GAMES.includes(L.game) ? `Tour ${x.r + 1} · ${nameOf(x.tv?.doers?.[0])}` : L.game === 'rps' ? `Coup ${x.r + 1}${x.flip ? ' (inversé)' : ''}` : L.game === 'wyrhot' ? (x.skipped ? `Manche ${x.r + 1}` : tierItem(itemOf(G, x.r), L, x.r).q) : C.question(itemOf(G, x.r))[1]; return (
          <li key={x.r}><span>{q}</span><span className="small">{C.log ? C.log(x, players, nameOf) : logLine(L.game, x, G, players, nameOf)}{Object.keys(L.says).some(k => k.startsWith(x.r + ':')) ? ' · anecdote' : ''}</span><b>{players.map(p => '+' + (x.per?.[p.id] || 0)).join(' / ')}</b></li>
        ); })}</ol>
      </div>
      {players.length === 2 && <HeadToHead id={id} me={me} players={players} />}
      {C.gallery && <Gallery L={L} players={players} />}
    </div>
  );
}

// une ligne de l'historique d'un duel
function logLine(game, x, G, players, nameOf) {
  if (TV_GAMES.includes(game)) { const tv = x.tv; if (!tv) return '—'; return `${tv.spun ? 'Roue · ' : ''}${kindOf(tv)}${tv.swap ? ' (surprise)' : ''} : « ${tv.prompt || '…'} » · ` + tv.doers.map(d => `${nameOf(d)} ${x.done?.[d]?.answer?.pass ? 'a passé' : x.done?.[d]?.ok ? '✓' : '✗'}`).join(' · '); }
  if (game === 'wyrhot') { if (x.skipped) return 'Manche passée'; const it = itemOf(G, x.r); const o = (it.tiers ? it.tiers[x.tier] : it).o || []; return players.map(p => `${nameOf(p.id)} : ${x.a[p.id] != null ? o[x.a[p.id]] : '—'}${x.pred?.[p.id] ? ' ✓' : ''}`).join(' · ') + (x.match ? ' · même envie' : ''); }
  if (game === 'rps') return players.map(p => `${nameOf(p.id)} ${x.a[p.id] != null ? HANDS[x.a[p.id]] : '—'}`).join(' · ') + (x.flip ? ' · inversé' : '') + ' → ' + (x.win ? nameOf(x.win) : 'égalité');
  if (game === 'never') return players.map(p => { const c = x.claims?.[p.id]; return `${nameOf(p.id)} : ${c ? TRUTH[c.truth].toLowerCase() + (c.bluff ? ' (bluff)' : '') : '—'}`; }).join(' · ');
  if (['riddle', 'fid'].includes(game)) { const it = itemOf(G, x.r); return players.map(p => `${nameOf(p.id)} : ${x.a[p.id] != null ? it.o?.[x.a[p.id]] : '—'}${x.pred?.[p.id] ? ' ✓' : ''}`).join(' · '); }
  if (x.open) return players.map(p => { const o = x.open[p.id]; return o && o.guess ? `${nameOf(p.id)} pensait « ${o.guess} » (${VERDICT[o.verdict] || 'sans verdict'})` : `${nameOf(p.id)} : —`; }).join(' · ');
  const it = itemOf(G, x.r);
  return `${nameOf(x.cible)} : ${x.answer != null ? it.o?.[x.answer] : '—'} · ` + players.filter(p => x.guesses?.[p.id]).map(p => { const g = x.guesses[p.id]; return `${nameOf(p.id)} : ${g.c != null ? it.o?.[g.c] : '—'}${g.right ? ' ✓' : ''}`; }).join(' · ');
}

/* Tu me connais ? : 1) la cible répond pour elle, 2) l'autre devine (indice possible). Finale ouverte. */
function KnowOpen({ G, L, C, it, r, players, me, others, act, busy, now, top, scoreBar, final }) {
  const [sent, setSent] = useState(null);
  const [own, setOwn] = useState('');
  const [guess, setGuess] = useState('');
  useEffect(() => { setSent(null); }, [r, L.step]);
  const pub = L.pub || {};
  const total = L.deadline_at ? L.deadline_at - L.opened_at : 0;
  const left = L.deadline_at ? Math.max(0, L.deadline_at - now) : 0;
  const late = L.deadline_at && now > L.deadline_at + GRACE;
  const done = !!L.mine || sent != null;
  const cible = players.find(p => p.id === pub.cible);
  const iAmCible = pub.cible === me.id;
  const other = others[0];
  async function send(payload) { setSent(payload); if (!(await act('answer', { round: r, step: L.step, ...payload }))) setSent(null); }
  const head = (sub) => (
    <div className="lv-q fade" key={'q' + r + '-' + L.step}>
      <span className="tag">{C.tag(r, L)}{pub.value && !final ? ` · ${pub.value} points` : ''} · {sub}</span>
      <h2>{final ? it.q.replace(/^Mon |^Ma |^Mes |^Le |^La |^Ce /, m => m) : it.q}</h2>
      {L.deadline_at && <div className={'lv-timer' + (left < 2500 ? ' hot' : '')} role="timer" aria-label={`${sec(left)} secondes`}><i style={{ width: (100 * left / total) + '%' }} /></div>}
    </div>
  );
  // finale ouverte
  if (pub.open) {
    if (L.step === 0) return (
      <div className="room lv lv-final">{top}{scoreBar}{head('écris')}
        {done ? <div className="card lv-nv-done fade"><p>Réponses envoyées.</p><p className="small">{L.waiting.length ? `${other?.name || 'L\'autre'} écrit…` : 'Place à la validation…'}</p></div> : (
          <form className="lv-open" onSubmit={e => { e.preventDefault(); if (own.trim() && guess.trim()) send({ own, guess }); }}>
            <label><span>Ta réponse</span><input className="field" maxLength={40} value={own} onChange={e => setOwn(e.target.value)} placeholder="Pour toi…" /></label>
            <label><span>La réponse de {other?.name || 'l\'autre'}, selon toi</span><input className="field" maxLength={40} value={guess} onChange={e => setGuess(e.target.value)} placeholder={`Ce que ${other?.name || 'l\'autre'} va écrire…`} /></label>
            <button className="btn full" disabled={busy || late || !own.trim() || !guess.trim()}>{late ? 'Trop tard !' : 'Envoyer'}</button>
          </form>
        )}
      </div>
    );
    const j = pub.judge;
    return (
      <div className="room lv lv-final">{top}{scoreBar}{head('à toi de juger')}
        {!L.needs || done ? <div className="card lv-nv-done fade"><p>{done ? 'Verdict envoyé.' : j ? 'Même réponse : validé d\'office !' : 'Rien à valider.'}</p><p className="small">{L.waiting.length ? 'On attend l\'autre verdict…' : ''}</p></div> : (
          <>
            <div className="lv-claim fade"><Avatar id={j.from} name={players.find(p => p.id === j.from)?.name} /><span><small>{players.find(p => p.id === j.from)?.name} pense que tu as écrit</small><b>« {j.guess} »</b></span></div>
            <p className="small lv-center">Ta réponse : « {j.own} ». C'est la même chose ?</p>
            <div className="lv-opts n3">
              {['yes', 'close', 'no'].map(v => <button key={v} className="lv-opt" disabled={busy || late} onClick={() => send({ verdict: v })}><span>{VERDICT[v]}{v === 'yes' ? ' · 300' : v === 'close' ? ' · 150' : ''}</span></button>)}
            </div>
          </>
        )}
      </div>
    );
  }
  // étape 1 : la cible répond pour elle-même
  if (L.step === 0) return (
    <div className="room lv">{top}{scoreBar}{head(iAmCible ? 'ta réponse' : `${cible?.name} répond`)}
      {iAmCible ? (done ? <div className="card lv-nv-done fade"><p>Réponse scellée : <b>{it.o?.[(L.mine ?? sent).choice ?? (L.mine ?? sent).c]}</b></p><p className="small">{other?.name} va essayer de deviner…</p></div> : (
        <>
          <p className="lv-nv-label">Ta vraie réponse · {other?.name} va la deviner</p>
          <div className="lv-opts n2">{(it.o || []).map((o, k) => <button key={k} className="lv-opt" disabled={busy || late} onClick={() => send({ choice: k })}><span>{o}</span></button>)}</div>
        </>
      )) : (
        <div className="lv-claim fade"><Avatar id={cible?.id} name={cible?.name} /><span><small>{cible?.name} répond en secret…</small><b>Prépare-toi à deviner</b></span></div>
      )}
    </div>
  );
  // étape 2 : l'autre devine
  const removed = pub.hint || [];
  return (
    <div className="room lv">{top}{scoreBar}{head(iAmCible ? `${others.map(p => p.name).join(', ')} devine` : 'devine')}
      {iAmCible || !L.needs ? <div className="card lv-nv-done fade"><p>{iAmCible ? `${others.map(p => p.name).join(', ')} essaie de te deviner…` : `${cible?.name} n'a pas répondu à temps : rien à deviner.`}</p></div>
        : done ? <div className="card lv-nv-done fade"><p>Ta devinette : <b>{it.o?.[(L.mine ?? sent).c ?? (L.mine ?? sent).choice]}</b></p><p className="small">Révélation…</p></div> : (
        <>
          <p className="lv-nv-label">Qu'a répondu {cible?.name} ?</p>
          <div className="lv-opts n2">{(it.o || []).map((o, k) => <button key={k} className={'lv-opt' + (removed.includes(k) ? ' off' : '')} disabled={busy || late || removed.includes(k)} onClick={() => send({ choice: k })}><span>{removed.includes(k) ? <s>{o}</s> : o}</span></button>)}</div>
          <button className="btn ghost full lv-next" disabled={busy || late || removed.length > 0} onClick={() => act('hint')}>{removed.length ? 'Indice utilisé : points divisés par deux' : 'Indice : retirer 2 mauvaises réponses (−50 %)'}</button>
        </>
      )}
    </div>
  );
}

function KnowReveal({ res, it, players, me, nameOf }) {
  if (res.open) return (
    <div className="lv-nv-rows" role="status">
      {players.map(p => { const o = res.open?.[p.id]; const q = players.find(x => x.id === o?.about); return (
        <div key={p.id} className="lv-nv-row">
          <Avatar id={p.id} name={p.name} />
          <span>{o && o.guess ? <><span><b>{p.id === me.id ? 'Tu pensais' : `${p.name} pensait`}</b> « {o.guess} »</span><span>{q ? (q.id === me.id ? 'Tu as écrit' : `${q.name} a écrit`) : ''} « {o.own || '—'} »</span><small>{o.verdict ? VERDICT[o.verdict] + (o.auto ? ' (identique)' : '') : 'Pas de verdict'}</small></> : <span>{nameOf(p.id)} n'a rien écrit à temps.</span>}</span>
          <b className="lv-nv-pts">{res.per?.[p.id] ? '+' + res.per[p.id] : '0'}</b>
        </div>
      ); })}
    </div>
  );
  const cible = players.find(p => p.id === res.cible);
  return (
    <>
      <div className="lv-opts">
        {(it.o || []).map((o, k) => {
          const g = players.filter(p => res.guesses?.[p.id]?.c === k);
          return (
            <div key={k} className={'lv-opt shown' + (res.answer === k ? ' sel' : ' off')}>
              <span>{o}{res.answer === k && <small className="lv-ans"> · {cible?.id === me.id ? 'ta réponse' : `réponse de ${cible?.name}`}</small>}</span>
              <span className="lv-avs">{g.map(p => <Avatar key={p.id} id={p.id} name={p.name} />)}</span>
            </div>
          );
        })}
      </div>
      <p className="lv-verdict" role="status">
        {res.answer == null ? <><b>Trop tard…</b> {cible?.id === me.id ? 'Tu n\'as' : `${cible?.name} n'a`} pas répondu à temps.</>
          : players.filter(p => res.guesses?.[p.id]).map(p => { const g = res.guesses[p.id]; return (
            <span key={p.id}>{g.right ? <><b>Dans le mille{p.id === me.id ? '' : ` pour ${p.name}`} !</b> +{res.per[p.id]}{g.hint ? ' (indice)' : ''}{g.streak ? ' dont +50 de série' : ''}</> : g.c == null ? <><b>{p.id === me.id ? 'Tu n\'as' : `${p.name} n'a`} pas deviné à temps.</b></> : <><b>Raté !</b> {p.id === me.id ? 'Tu pensais' : `${p.name} pensait`} « {it.o?.[g.c]} ».</>}</span>
          ); })}
      </p>
    </>
  );
}

/* Pierre, feuille, ciseaux : trois mains, trois secondes */
function RpsOpen({ L, C, r, players, me, others, act, busy, now, top, scoreBar }) {
  const [sent, setSent] = useState(null);
  useEffect(() => setSent(null), [r]);
  const mine = L.mine ? L.mine.c : sent;
  const left = L.deadline_at ? Math.max(0, L.deadline_at - now) : null;
  const late = L.deadline_at && now > L.deadline_at + GRACE;
  const beat = left == null ? null : left > 2000 ? 'Pierre…' : left > 1000 ? 'Feuille…' : 'Ciseaux !';
  const me1 = L.score.per?.[me.id] || 0, other = others[0], ot = L.score.per?.[other?.id] || 0;
  async function play(k) { setSent(k); try { navigator.vibrate?.(15); } catch { /* ignore */ } if (!(await act('answer', { round: r, choice: k }))) setSent(null); }
  return (
    <div className={'room lv lv-rps' + (r === L.flip ? ' flip' : '')}>{top}{scoreBar}
      <div className="lv-rps-board">
        <span><small>Toi</small><b>{me1}</b></span>
        <em>{C.tag(r, L)}<small>premier à 3</small></em>
        <span><small>{other?.name}</small><b>{ot}</b></span>
      </div>
      <p className={'lv-rps-beat' + (left != null && left < 1000 ? ' hot' : '')} aria-live="polite">{mine != null ? `Tu joues ${HAND_NAMES[mine].toLowerCase()}…` : late ? 'Trop tard !' : beat || 'À toi de jouer'}</p>
      <div className="lv-hands">
        {HANDS.map((h, k) => (
          <button key={k} className={'lv-hand' + (mine === k ? ' sel' : mine != null ? ' off' : '')} disabled={mine != null || busy || late} onClick={() => play(k)} aria-label={HAND_NAMES[k]}>
            <span>{h}</span><small>{HAND_NAMES[k]}</small>
          </button>
        ))}
      </div>
      {r === L.flip && <p className="lv-center small"><b>Coup inversé</b> : la pierre bat la feuille, la feuille bat les ciseaux, les ciseaux battent la pierre.</p>}
      <div className="lv-who">{others.map(p => <span key={p.id} className={'lv-chip' + (L.answered.includes(p.id) ? ' on' : '')}><Avatar id={p.id} name={p.name} />{L.answered.includes(p.id) ? `${p.name} a joué` : p.name}{L.answered.includes(p.id) && <Icon.check />}</span>)}</div>
    </div>
  );
}

function RpsReveal({ res, players, me }) {
  const [a, b] = [players.find(p => p.id === me.id) || players[0], players.find(p => p.id !== me.id) || players[1]];
  const hand = p => (res.a[p.id] != null ? HANDS[res.a[p.id]] : '…');
  const missing = players.filter(p => res.a[p.id] == null);
  const text = res.win ? (res.win === me.id ? 'Tu gagnes le coup !' : `${players.find(p => p.id === res.win)?.name} gagne le coup`) : 'Égalité : on rejoue !';
  return (
    <div className="lv-rps-reveal" role="status">
      <div className="lv-duel-hands">
        <span className={res.win === a.id ? 'win' : res.win ? 'lose' : ''}><b className="l">{hand(a)}</b><small>Toi · {res.a[a.id] != null ? HAND_NAMES[res.a[a.id]] : 'rien'}</small></span>
        <em>contre</em>
        <span className={res.win === b.id ? 'win' : res.win ? 'lose' : ''}><b className="r">{hand(b)}</b><small>{b.name} · {res.a[b.id] != null ? HAND_NAMES[res.a[b.id]] : 'rien'}</small></span>
      </div>
      <p className="lv-verdict"><b>{text}</b>{missing.length && res.win ? <span className="small"> ({missing.map(p => (p.id === me.id ? 'tu n\'as' : `${p.name} n'a`)).join(', ')} pas joué à temps)</span> : null}{res.flip ? <span className="small"> · coup inversé</span> : null}</p>
    </div>
  );
}

/* Tu préfères coquin : ton choix, ta prédiction, un pari ; passer ou baisser l'intensité à tout moment */
function WyrOpen({ G, L, C, it, r, players, me, others, act, busy, now, top, scoreBar, final }) {
  const [choice, setChoice] = useState(null);
  const [predict, setPredict] = useState(null);
  const [bet, setBet] = useState(false);
  const [sent, setSent] = useState(false);
  useEffect(() => { setChoice(null); setPredict(null); setBet(false); setSent(false); }, [r]);
  const x = tierItem(it, L, r);
  const total = L.deadline_at ? L.deadline_at - L.opened_at : 0;
  const left = L.deadline_at ? Math.max(0, L.deadline_at - now) : 0;
  const late = L.deadline_at && now > L.deadline_at + GRACE;
  const betsLeft = 2 - L.results.filter(y => y.bets?.[me.id]).length;
  const other = others[0];
  const done = !!L.mine || sent;
  async function send() { setSent(true); if (!(await act('answer', { round: r, choice, predict, bet }))) setSent(false); }
  return (
    <div className={'room lv lv-hot' + (final ? ' lv-final' : '')}>{top}{scoreBar}
      <div className="lv-q fade" key={'q' + r}>
        <span className="tag">{C.tag(r, L)}</span>
        <h2>{x.q}</h2>
        {L.deadline_at && <div className={'lv-timer' + (left < 3000 ? ' hot' : '')} role="timer" aria-label={`${sec(left)} secondes`}><i style={{ width: (100 * left / total) + '%' }} /></div>}
      </div>
      {done ? (
        <div className="card lv-nv-done fade">
          <p>Ton choix : <b>{x.o[(L.mine ?? {}).c ?? choice]}</b></p>
          <p className="small">Tu penses que {other?.name} choisira « {x.o[(L.mine ?? {}).predict ?? predict]} »{(L.mine ?? {}).bet || bet ? ' (pari)' : ''}. {L.waiting.length ? `${other?.name} réfléchit…` : ''}</p>
        </div>
      ) : (
        <>
          <p className="lv-nv-label">Toi, tu préfères…</p>
          <div className="lv-opts n2">{x.o.map((o, k) => <button key={k} className={'lv-opt' + (choice === k ? ' sel' : choice != null ? ' off' : '')} disabled={late || busy} onClick={() => setChoice(k)}><span>{o}</span></button>)}</div>
          <p className="lv-nv-label">Et {other?.name || 'l\'autre'} va choisir…</p>
          <div className="lv-opts n2 lv-small">{x.o.map((o, k) => <button key={k} className={'lv-opt' + (predict === k ? ' sel' : predict != null ? ' off' : '')} disabled={late || busy} onClick={() => setPredict(k)}><span>{o}</span></button>)}</div>
          <label className={'lv-nv-bluff' + (bet ? ' on' : '') + (betsLeft > 0 ? '' : ' none')}>
            <input type="checkbox" checked={bet} disabled={betsLeft <= 0 || late} onChange={e => setBet(e.target.checked)} />
            <span><b>Parier sur ma prédiction</b>Juste : +200 au lieu de +100. Ratée : −50.<small>{betsLeft > 0 ? `${betsLeft} pari${betsLeft > 1 ? 's' : ''} restant${betsLeft > 1 ? 's' : ''}` : 'Plus de pari'}</small></span>
          </label>
          <button className="btn full" disabled={choice == null || predict == null || busy || late} onClick={send}>{late ? 'Trop tard !' : 'Valider'}</button>
        </>
      )}
      <div className="lv-consent">
        <button className="link" disabled={busy} onClick={() => act('skip', { round: r })}>Passer cette manche</button>
        {L.canLower && <button className="link" disabled={busy} onClick={() => act('lower')}>Baisser l'intensité</button>}
      </div>
    </div>
  );
}

function WyrReveal({ res, it, players, me, nameOf }) {
  if (res.skipped) return <p className="lv-verdict" role="status"><b>Manche passée.</b> Aucun point, aucune question. On continue.</p>;
  return (
    <div className="lv-nv-rows" role="status">
      {res.match && <p className="lv-verdict"><b>Même envie !</b> +{res.final ? 100 : 50} chacun</p>}
      {players.map(p => (
        <div key={p.id} className="lv-nv-row">
          <Avatar id={p.id} name={p.name} />
          <span>
            <span><b>{p.id === me.id ? 'Tu préfères' : `${p.name} préfère`}</b> {res.a[p.id] != null ? `« ${it.o[res.a[p.id]]} »` : '… rien choisi à temps'}</span>
            <small>{res.pred?.[p.id] == null ? 'Pas de prédiction' : res.pred[p.id] ? `Prédiction juste${res.bets?.[p.id] ? ' et pari gagné' : ''}` : `Prédiction ratée${res.bets?.[p.id] ? ', pari perdu' : ''}`}</small>
          </span>
          <b className="lv-nv-pts">{res.per?.[p.id] > 0 ? '+' + res.per[p.id] : res.per?.[p.id] || 0}</b>
        </div>
      ))}
    </div>
  );
}

/* Action ou vérité : 0) choix ou roue, 1) l'autre écrit le défi, 2) on le relève (texte ou photo), 3) l'autre valide */
function TruthOpen({ G, L, C, r, players, me, others, act, busy, now, top, scoreBar, final, id, apply, toast }) {
  const pub = L.pub || {}, tv = pub.tv, step = L.step;
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [ideas, setIdeas] = useState([]);
  const name = pid => (pid === me.id ? 'toi' : players.find(p => p.id === pid)?.name || 'l\'autre');
  const Name = pid => (pid === me.id ? 'Toi' : players.find(p => p.id === pid)?.name || 'L\'autre');
  const hot = L.game === 'avhot';
  const idea = kind => suggestion(kind, hot ? { hot: true, level: ['doux', 'intime', 'audacieux'][pub.tier ?? 0] } : { rel: G.rel });
  useEffect(() => { setText(''); if (tv && step === 1) setIdeas([0, 1, 2].map(() => idea(tv.kind))); }, [r, step, pub.tier]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = L.deadline_at ? L.deadline_at - L.opened_at : 0;
  const left = L.deadline_at ? Math.max(0, L.deadline_at - now) : 0;
  const late = L.deadline_at && now > L.deadline_at + GRACE;
  const doneMine = !!L.mine;
  const send = payload => act('answer', { round: r, step, ...payload });
  async function sendPhoto(data, caption) {
    setSending(true);
    try { apply(await api(`/games/${id}/photo`, { data, caption })); } catch (x) { toast(x.message, false); }
    setSending(false);
  }
  const head = (
    <div className={'lv-q fade lv-tv' + (tv?.kind === 'action' ? ' act' : '')} key={'q' + r + '-' + step}>
      <span className="tag">{C.tag(r, L)}{tv ? ` · ${kindOf(tv)}${tv.spun ? ' · roue ×2' : ''}${tv.swap ? ' · surprise' : ''}` : ''}</span>
      <h2>{step === 0 ? (pub.player === me.id ? 'À toi de jouer !' : `Au tour de ${name(pub.player)}`) : tv?.prompt ? `« ${tv.prompt} »` : tv?.writer === me.id ? 'Tu écris le défi…' : `${Name(tv?.writer)} écrit ${tv?.doers?.includes(me.id) ? 'ton' : 'le'} défi…`}</h2>
      {L.deadline_at && <div className={'lv-timer' + (left < 5000 ? ' hot' : '')} role="timer" aria-label={`${sec(left)} secondes`}><i style={{ width: (100 * left / total) + '%' }} /></div>}
    </div>
  );
  const waitCard = msg => <div className="card lv-nv-done fade"><p>{msg}</p></div>;
  let body;
  if (step === 0) {
    body = pub.player !== me.id ? waitCard(`${Name(pub.player)} choisit : action, vérité… ou la roue ?`) : doneMine ? waitCard('Choix fait…') : (
      <div className="lv-tv-pick">
        <button className="lv-opt" disabled={busy || late} onClick={() => send({ pick: 'verite' })}><span>💬 Vérité</span></button>
        <button className="lv-opt" disabled={busy || late} onClick={() => send({ pick: 'action' })}><span>📸 Action</span></button>
        <button className="lv-opt lv-wheel" disabled={busy || late} onClick={() => send({ pick: 'wheel' })}><span>🎡 La roue</span><small>Points doublés · {hot ? 'Action, Vérité, Compliment ou Confidence' : 'Action, Vérité, Duel ou Surprise'}</small></button>
      </div>
    );
  } else if (step === 1) {
    const surprise = tv?.swap ? <p className="lv-center small"><b>Surprise !</b> Les rôles s'inversent : c'est {name(tv.doers[0])} qui relève le défi.</p> : tv?.duel ? <p className="lv-center small"><b>Duel !</b> Vous répondrez tous les deux à la même vérité.</p> : null;
    body = tv?.writer !== me.id || doneMine ? <>{surprise}{waitCard(doneMine ? 'Défi envoyé. Suspense…' : `${Name(tv?.writer)} écrit ${tv?.doers?.includes(me.id) ? 'ton' : 'le'} défi (${tv?.duel ? 'duel' : KIND[tv?.kind]?.toLowerCase()})…`)}</> : (
      <form className="lv-open" onSubmit={e => { e.preventDefault(); if (text.trim().length >= 5) send({ text }); }}>
        {surprise}
        <label><span>{tv.kind === 'action' ? `Écris une action pour ${name(tv.doers[0])} (avec une photo comme preuve${hot ? ', toujours habillé(e)' : ''})` : `Écris une vérité pour ${tv.duel ? 'vous deux' : name(tv.doers[0])}`}</span>
          <textarea className="field" rows={3} maxLength={200} value={text} onChange={e => setText(e.target.value)} placeholder="Ton défi…" /></label>
        <div className="lv-ideas">{ideas.map((x, k) => <button type="button" key={k} className="chip" onClick={() => setText(x)}>{x}</button>)}</div>
        <button type="button" className="link" onClick={() => setIdeas([0, 1, 2].map(() => idea(tv.kind)))}>Autres idées</button>
        <button className="btn full" disabled={busy || late || text.trim().length < 5}>Envoyer le défi</button>
      </form>
    );
  } else if (step === 2) {
    const mine = tv?.doers?.includes(me.id);
    body = !mine || doneMine ? waitCard(doneMine ? 'Réponse envoyée. À l\'autre de valider…' : `${tv?.doers?.map(Name).join(' et ')} relève le défi…`) : (
      <>
        {tv.kind === 'action' ? <PhotoPicker busy={sending || busy} onSend={sendPhoto} /> : (
          <form className="lv-open" onSubmit={e => { e.preventDefault(); if (text.trim()) send({ text }); }}>
            <textarea className="field" rows={3} maxLength={300} value={text} onChange={e => setText(e.target.value)} placeholder="Ta réponse, en toute sincérité…" aria-label="Ta réponse" />
            <button className="btn full" disabled={busy || late || !text.trim()}>Répondre</button>
          </form>
        )}
        <div className="lv-consent">
          <button className="link" disabled={busy} onClick={() => send({ pass: true })}>Passer (0 point)</button>
          {pub.jokers > 0 && <button className="link" disabled={busy} onClick={() => act('joker')}>Joker : un autre défi</button>}
          {hot && L.canLower && <button className="link" disabled={busy} onClick={() => act('lower')}>Baisser l'intensité</button>}
        </div>
      </>
    );
  } else {
    const toJudge = (tv?.doers || []).filter(d => (tv.duel ? d !== me.id : tv.writer === me.id) && pub.answers?.[d] && !pub.answers[d].pass);
    body = !L.needs || doneMine ? waitCard(doneMine ? 'Verdict envoyé.' : 'Verdict en cours…') : toJudge.map(d => {
      const a = pub.answers[d];
      return (
        <div key={d} className="lv-tv-judge fade">
          <p className="small">{Name(d)} a {tv.kind === 'action' ? 'envoyé sa preuve' : 'répondu'} :</p>
          {a.media ? <Photo mid={a.media} caption={a.caption} name={Name(d)} /> : <p className="answer-big">{a.text}</p>}
          <div className="lv-opts n2">
            <button className="lv-opt" disabled={busy} onClick={() => send({ ok: true, emoji: '🔥' })}><span>✅ Validé</span></button>
            <button className="lv-opt" disabled={busy} onClick={() => send({ ok: false })}><span>🤨 Pas convaincu</span></button>
          </div>
        </div>
      );
    });
  }
  const lower = hot && L.canLower && step !== 2 && <div className="lv-consent"><button className="link" disabled={busy} onClick={() => act('lower')}>Baisser l'intensité</button></div>;
  return <div className={'room lv' + (final ? ' lv-final' : '')}>{top}{scoreBar}{head}{body}{lower}</div>;
}

function TruthReveal({ res, players, me, nameOf }) {
  const tv = res.tv;
  if (!tv) return null;
  return (
    <div className="lv-nv-rows" role="status">
      <p className="lv-tv-prompt"><b>{kindOf(tv)}{tv.spun ? ' · roue ×2' : ''}{tv.swap ? ' · surprise' : ''}</b> « {tv.prompt} »</p>
      {tv.doers.map(d => {
        const x = res.done?.[d], a = x?.answer, p = players.find(y => y.id === d);
        return (
          <div key={d} className="lv-nv-row lv-tv-row">
            <Avatar id={d} name={p?.name} />
            <span>
              {!a ? <span>{d === me.id ? 'Tu n\'as' : `${nameOf(d)} n'a`} pas répondu à temps.</span> : a.pass ? <span>{d === me.id ? 'Tu as passé' : `${nameOf(d)} a passé`} ce défi.</span>
                : a.media ? <Photo mid={a.media} caption={a.caption} own={d === me.id} name={nameOf(d)} /> : <span>« {a.text} »</span>}
              {a && !a.pass && <small>{x.ok ? `Validé${x.emoji ? ' ' + x.emoji : ''}` : 'Pas convaincu…'}</small>}
            </span>
            <b className="lv-nv-pts">{res.per?.[d] ? '+' + res.per[d] : '0'}</b>
          </div>
        );
      })}
      {res.noPoints && <p className="small lv-center">Palier {res.tier === 2 ? 'audacieux' : 'intime'} : pas de points, juste pour le plaisir.</p>}
      {tv.wrote && !res.noPoints && <p className="small lv-center">+20 pour {nameOf(tv.writer).toLowerCase() === 'toi' ? 'toi' : nameOf(tv.writer)}, qui a écrit le défi.</p>}
    </div>
  );
}

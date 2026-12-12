import { useEffect, useMemo, useRef, useState } from 'react';
import { itemOf as rawItem } from '../../shared/content.js';
import { api, burst, useToast, Avatar, Icon, store } from '../lib.jsx';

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
const TRUTH = { done: 'Je l\'ai déjà fait', never: 'Jamais' };

export default function Live({ id, view, me, apply, top, onOpen, onExit }) {
  const toast = useToast();
  const { game: G, players: plist, live: L } = view;
  const C = CFG[L.game] || CFG.tot;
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
      {C.duel ? players.map(p => <span key={p.id} className={'lv-total' + (p.id === me.id ? ' me' : '')}><Avatar id={p.id} name={p.name} />{fmt(L.score.per?.[p.id] || 0)}</span>)
        : <span className="lv-total" aria-label={`Score du duo : ${L.score.total} points`}><Icon.star />{fmt(L.score.total)}</span>}
      {L.score.streak >= 2 && <span className="lv-streak"><Icon.flame />Série {L.score.streak} · prochain accord ×{comma(Math.min(3, 1 + 0.5 * L.score.streak))}</span>}
      <span className="lv-rhythm">{L.rhythm === 'live' ? 'En direct' : 'À ton rythme'}</span>
    </div>
  );
  const revealProps = { C, G, L, players, me, nameOf, act, busy };

  /* ---------- introduction ---------- */
  if (L.phase === 'intro') {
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
          <button className="btn full" disabled={ready || busy} onClick={() => act('ready')}>{ready ? 'Prêt ! On attend ' + (other?.name || 'l\'autre') + '…' : 'Je suis prêt'}</button>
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
        {C.talk && !last.match && (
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
  if (L.game === 'never') return <NeverOpen {...{ G, L, C, it, r, players, me, others, act, busy, now, top, scoreBar, final }} />;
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
      <h2>{q}</h2>
      <div className={'lv-opts' + (opts[0]?.player ? ' who n' + opts.length : '')}>
        {opts.map((o, k) => {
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
      {L.game === 'never' ? <NeverReveal res={res} players={players} me={me} nameOf={nameOf} /> : (
      <p className="lv-verdict" role="status">
        {res.match ? C.good(res, players, me) : late.length ? <><b>Trop tard…</b> {lateText(late, players.length, me.id, nameOf)}</> : C.bad(res, players, me)}
      </p>)}
      {C.talk && !res.match && (!late.length || L.game === 'never') && (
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
  if (C.duel) return <DuelResults {...{ C, G, L, players, me, nameOf, top, onOpen, onExit, rematch, other, pickText }} />;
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
          {!who && L.rhythm === 'live' && players.map(p => <span key={p.id}><b>{L.stats?.[p.id]?.avg_ms != null ? comma((L.stats[p.id].avg_ms / 1000).toFixed(1)) + ' s' : '—'}</b><small>vitesse de {p.id === me.id ? 'toi' : p.name}</small></span>)}
          {who && players.map(p => <span key={p.id}><b>{L.stats?.[p.id]?.named ?? 0}</b><small>désignations · {p.id === me.id ? 'toi' : p.name}</small></span>)}
          {who && players.map(p => <span key={p.id + 's'}><b>{L.stats?.[p.id]?.self ?? 0}</b><small>aveux · {p.id === me.id ? 'toi' : p.name}</small></span>)}
        </div>
        {who && <p className="small">{most ? <>Le plus souvent désigné : <b>{most.id === me.id ? 'toi' : most.name}</b>.</> : 'Autant désignés l\'un que l\'autre.'}</p>}
        {!who && best && <p className="small">Moment fort : manche {best.r + 1}, {C.pick(itemOf(G, best.r), Object.values(best.a)[0], players, me)} pour tous les deux, +{best.points}.</p>}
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
function DuelResults({ C, G, L, players, me, nameOf, top, onOpen, onExit, rematch, other, pickText }) {
  const w = L.stats?.winner ? players.find(p => p.id === L.stats.winner) : null;
  useEffect(() => { if (w?.id === me.id) burst(90); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const st = p => L.stats?.[p.id] || {};
  return (
    <div className="room lv">{top}
      <div className="card lv-end fade">
        <span className="lv-kicker">{L.title}</span>
        <h2 className="lv-title">{w ? (w.id === me.id ? 'Tu l\'emportes !' : `${w.name} l'emporte !`) : 'Égalité parfaite'}</h2>
        <div className="lv-duel">
          {players.map(p => (
            <span key={p.id} className={w?.id === p.id ? 'win' : ''}><Avatar id={p.id} name={p.name} /><b>{fmt(L.score.per?.[p.id] || 0)}</b><small>{p.id === me.id ? 'toi' : p.name}</small></span>
          ))}
        </div>
        <div className="lv-stats">
          {players.map(p => <span key={p.id + 'b'}><b>{st(p).fooled ?? 0}<small> / {st(p).bluffs ?? 0}</small></b><small>bluffs réussis · {p.id === me.id ? 'toi' : p.name}</small></span>)}
          {players.map(p => <span key={p.id + 'r'}><b>{st(p).right ?? 0}</b><small>bons verdicts · {p.id === me.id ? 'toi' : p.name}</small></span>)}
          {players.map(p => <span key={p.id + 'd'}><b>{st(p).done ?? 0}</b><small>« déjà fait » · {p.id === me.id ? 'toi' : p.name}</small></span>)}
        </div>
        <div className="row">
          {G.nextId ? <button className="btn" onClick={() => onOpen(G.nextId)}>{other?.name || 'L\'autre'} veut une revanche</button> : <button className="btn" onClick={rematch}>Revanche</button>}
          <button className="btn ghost" onClick={onExit}>Autre jeu</button>
        </div>
      </div>
      <div className="card lv-log">
        <h3 className="h3">Les {L.n} confessions</h3>
        <ol>{L.results.map(x => { const [, q] = C.question(itemOf(G, x.r)); return (
          <li key={x.r}><span>{q}</span><span className="small">{players.map(p => { const c = x.claims?.[p.id]; return `${nameOf(p.id)} : ${c ? TRUTH[c.truth].toLowerCase() + (c.bluff ? ' (bluff)' : '') : '—'}`; }).join(' · ')}{Object.keys(L.says).some(k => k.startsWith(x.r + ':')) ? ' · anecdote' : ''}</span><b>{players.map(p => '+' + (x.per?.[p.id] || 0)).join(' / ')}</b></li>
        ); })}</ol>
      </div>
    </div>
  );
}

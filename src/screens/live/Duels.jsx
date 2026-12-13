import { useEffect, useMemo, useRef, useState } from 'react';
import { api, burst, useToast, Avatar, Icon, store } from '../../lib.jsx';
import { suggestion } from '../../../shared/gen.js';
import { PhotoPicker, Photo } from '../../components/Photo.jsx';
import { MORE, SoftResults, Gallery, MashStory } from '../LiveMore.jsx';
import { Outcome, HeadToHead } from '../../components/Social.jsx';
import { EMOJIS, GRACE, buzz, uid, sec, fmt, comma, split, itemOf, lateText, HANDS, HAND_NAMES, TIER, TIER_INFO, tierItem, KIND, CARD, kindOf, TV_GAMES, LEVEL_GAMES, VERDICT, TRUTH } from './util.jsx';

/* Pierre, feuille, ciseaux : trois mains, trois secondes */
export function RpsOpen({ L, C, r, players, me, others, act, busy, now, top, scoreBar }) {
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

export function RpsReveal({ res, players, me }) {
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
export function WyrOpen({ G, L, C, it, r, players, me, others, act, busy, now, top, scoreBar, final }) {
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

export function WyrReveal({ res, it, players, me, nameOf }) {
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
export function TruthOpen({ G, L, C, r, players, me, others, act, busy, now, top, scoreBar, final, id, apply, toast }) {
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

export function TruthReveal({ res, players, me, nameOf }) {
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


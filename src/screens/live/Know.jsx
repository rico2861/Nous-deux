import { useEffect, useMemo, useRef, useState } from 'react';
import { api, burst, useToast, Avatar, Icon, store } from '../../lib.jsx';
import { suggestion } from '../../../shared/gen.js';
import { PhotoPicker, Photo } from '../../components/Photo.jsx';
import { MORE, SoftResults, Gallery, MashStory } from '../LiveMore.jsx';
import { Outcome, HeadToHead } from '../../components/Social.jsx';
import { EMOJIS, GRACE, buzz, uid, sec, fmt, comma, split, itemOf, lateText, HANDS, HAND_NAMES, TIER, TIER_INFO, tierItem, KIND, CARD, kindOf, TV_GAMES, LEVEL_GAMES, VERDICT, TRUTH } from './util.jsx';

/* Tu me connais ? : 1) la cible répond pour elle, 2) l'autre devine (indice possible). Finale ouverte. */
export function KnowOpen({ G, L, C, it, r, players, me, others, act, busy, now, top, scoreBar, final }) {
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

export function KnowReveal({ res, it, players, me, nameOf }) {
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


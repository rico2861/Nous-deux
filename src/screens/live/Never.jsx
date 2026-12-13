import { useEffect, useMemo, useRef, useState } from 'react';
import { api, burst, useToast, Avatar, Icon, store } from '../../lib.jsx';
import { suggestion } from '../../../shared/gen.js';
import { PhotoPicker, Photo } from '../../components/Photo.jsx';
import { MORE, SoftResults, Gallery, MashStory } from '../LiveMore.jsx';
import { Outcome, HeadToHead } from '../../components/Social.jsx';
import { EMOJIS, GRACE, buzz, uid, sec, fmt, comma, split, itemOf, lateText, HANDS, HAND_NAMES, TIER, TIER_INFO, tierItem, KIND, CARD, kindOf, TV_GAMES, LEVEL_GAMES, VERDICT, TRUTH } from './util.jsx';

/* Je n'ai jamais : 1) vraie réponse + bluff éventuel, 2) jugement de l'annonce de l'autre */
export function NeverOpen({ G, L, C, it, r, players, me, others, act, busy, now, top, scoreBar, final }) {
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
export function outcomeText(c, J, j, you, judgeIsMe, nameOf) {
  if (!J || j == null) return 'Pas de verdict à temps.';
  const who = judgeIsMe ? 'Tu' : nameOf(J.id), obj = you ? 't\'' : 'l\'', has = judgeIsMe ? 'as' : 'a';
  if (c.bluff) return j ? `${who} ${obj}${has} cru : bluff réussi !` : `${who} ${obj}${has} démasqué !`;
  return j ? `${who} ${obj}${has} cru.` : `${who} ${has} crié au bluff… à tort.`;
}

export function NeverReveal({ res, players, me, nameOf }) {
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


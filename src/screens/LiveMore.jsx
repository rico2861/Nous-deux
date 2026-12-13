import { useEffect, useState } from 'react';
import { api, Avatar, Icon } from '../lib.jsx';
import { PhotoPicker, Photo } from '../components/Photo.jsx';
import { WYL_SCALE, HEAT, Q36_DOORS } from '../../shared/bank2.js';

/* Écrans des jeux P1 et P2 sur le moteur en direct. Chaque jeu fournit sa configuration (comme CFG dans
   Live.jsx), son écran de manche (Open), sa révélation (Reveal) et une ligne d'historique (log). */
const GRACE = 500;
const sec = ms => Math.max(0, Math.ceil(ms / 1000));
const TIER = ['Doux', 'Intime', 'Audacieux'];

function clock(L, now) {
  const total = L.deadline_at ? L.deadline_at - L.opened_at : 0;
  const left = L.deadline_at ? Math.max(0, L.deadline_at - now) : 0;
  return { total, left, late: !!L.deadline_at && now > L.deadline_at + GRACE };
}
function Head({ L, now, tag, title, sub, warn = 3000, cls = '' }) {
  const { total, left } = clock(L, now);
  return (
    <div className={'lv-q fade ' + cls} key={'q' + L.round + '-' + L.step}>
      <span className="tag">{tag}</span>
      {title && <h2>{title}</h2>}
      {sub && <p className="lv-sub">{sub}</p>}
      {L.deadline_at && <div className={'lv-timer' + (left < warn ? ' hot' : '')} role="timer" aria-label={`${sec(left)} secondes`}><i style={{ width: (100 * left / (total || 1)) + '%' }} /></div>}
    </div>
  );
}
const Wait = ({ children, sub }) => <div className="card lv-nv-done fade"><p>{children}</p>{sub && <p className="small">{sub}</p>}</div>;
function useSend(act, r, L) {
  const [sent, setSent] = useState(null);
  useEffect(() => { setSent(null); }, [r, L.step]);
  const send = async p => { setSent(p); if (!(await act('answer', { round: r, step: L.step, ...p }))) setSent(null); };
  return [sent, send];
}
const namer = (players, me) => [pid => (pid === me.id ? 'toi' : players.find(p => p.id === pid)?.name || 'l\'autre'), pid => (pid === me.id ? 'Toi' : players.find(p => p.id === pid)?.name || 'L\'autre')];
const pts = n => (n > 0 ? '+' + n : n < 0 ? String(n) : '0');
function Choice({ items, value, onPick, disabled, n, small }) {
  return <div className={'lv-opts n' + (n || items.length) + (small ? ' lv-small' : '')}>{items.map((o, k) => <button key={k} type="button" className={'lv-opt' + (value === k ? ' sel' : value != null ? ' off' : '')} disabled={disabled} onClick={() => onPick(k)}><span>{o}</span></button>)}</div>;
}
function Row({ p, children, points, cls = '' }) {
  return <div className={'lv-nv-row ' + cls}><Avatar id={p?.id} name={p?.name} /><span>{children}</span>{points != null && <b className="lv-nv-pts">{pts(points)}</b>}</div>;
}
function Consent({ L, act, busy, r, skip = true }) {
  return (
    <div className="lv-consent">
      {skip && <button className="link" disabled={busy} onClick={() => act('skip', { round: r })}>Passer ce tour</button>}
      {L.canLower && <button className="link" disabled={busy} onClick={() => act('lower')}>Baisser l'intensité</button>}
    </div>
  );
}
const finalTag = (r, L, word = 'Manche') => (r === L.n - 1 ? 'Finale · points doublés' : `${word} ${r + 1} / ${L.n}`);
const finalBanner = sub => (r, L) => (r === L.n - 1 ? { cls: 'final', title: 'Finale', sub } : null);

/* ======================= 2. Tu m'aimerais encore si… ======================= */
const TREND = { better: 'Meilleure', same: 'Pareille', worse: 'Pire' };
function WylOpen({ L, it, r, players, me, act, busy, now, top, scoreBar, final, C }) {
  const [name, Name] = namer(players, me);
  const pub = L.pub || {}, S = pub.subject, A = pub.answerer, step = L.step;
  const [sent, send] = useSend(act, r, L);
  const [c, setC] = useState(null), [p, setP] = useState(null);
  useEffect(() => { setC(null); setP(null); }, [r, step]);
  const { late } = clock(L, now);
  const done = !!L.mine || !!sent;
  const lvl = '★'.repeat(it.lvl || 1);
  if (step === 1) {
    const f = pub.first || {};
    return (
      <div className="room lv">{top}{scoreBar}
        <Head L={L} now={now} tag={`Carte conséquence · ${name(S) === 'toi' ? 'ta' : 'sa'} prédiction : meilleure, pareille ou pire ?`} title={it.cons || '…et maintenant ?'} />
        <p className="small lv-center">Avant : {Name(A)} {A === me.id ? 'as' : 'a'} répondu « {WYL_SCALE[f.c] ?? '—'} » ({S === me.id ? 'tu avais' : `${name(S)} avait`} prédit « {WYL_SCALE[f.predict] ?? '—'} »).</p>
        {done || !L.needs ? <Wait>Réponse envoyée. Suspense…</Wait> : me.id === A ? (
          <><p className="lv-nv-label">Ta nouvelle réaction</p><Choice items={WYL_SCALE} value={c} onPick={k => send({ choice: k })} disabled={busy || late} n={2} /></>
        ) : (
          <><p className="lv-nv-label">La réaction de {name(A)} sera…</p><Choice items={['Meilleure', 'Pareille', 'Pire']} value={null} onPick={k => send({ trend: ['better', 'same', 'worse'][k] })} disabled={busy || late} n={3} /></>
        )}
      </div>
    );
  }
  const iSubject = me.id === S;
  return (
    <div className={'room lv' + (final ? ' lv-final' : '')}>{top}{scoreBar}
      <Head L={L} now={now} tag={`${C.tag(r, L)} · ${final ? 'la question du cœur' : lvl}`} title={it.q} sub={final ? 'Réagis pour toi, puis devine la réaction de l\'autre.' : iSubject ? `C'est toi qu'on imagine. Comment ${name(A)} va réagir ?` : `${name(S).replace(/^./, x => x.toUpperCase())} s'imagine ainsi. Et toi, tu réagis comment ?`} />
      {done ? <Wait sub={L.waiting.length ? 'On attend l\'autre…' : 'Révélation…'}>{iSubject && !final ? 'Ta prédiction est scellée 🔒' : 'Réponse envoyée.'}</Wait> : final ? (
        <>
          <p className="lv-nv-label">Ta réaction</p><Choice items={WYL_SCALE} value={c} onPick={setC} disabled={busy || late} n={2} />
          <p className="lv-nv-label">Et la sienne, selon toi</p><Choice items={WYL_SCALE} value={p} onPick={setP} disabled={busy || late} n={2} small />
          <button className="btn full" disabled={c == null || p == null || busy || late} onClick={() => send({ choice: c, predict: p })}>{late ? 'Trop tard !' : 'Valider'}</button>
        </>
      ) : iSubject ? (
        <Choice items={WYL_SCALE} value={null} onPick={k => send({ predict: k })} disabled={busy || late} n={2} />
      ) : (
        <>
          <Choice items={WYL_SCALE} value={null} onPick={k => send({ choice: k })} disabled={busy || late} n={2} />
          <div className="lv-consent"><button className="link" disabled={busy} onClick={() => send({ pass: true })}>Je préfère ne pas répondre</button></div>
        </>
      )}
    </div>
  );
}
function WylReveal({ res, players, me, nameOf }) {
  const w = res.wyl || {};
  if (w.final) return (
    <div className="lv-nv-rows" role="status">
      {players.map(p => { const o = players.find(q => q.id !== p.id); return (
        <Row key={p.id} p={p} points={res.per?.[p.id]}><span><b>{p.id === me.id ? 'Toi' : p.name}</b> : « {WYL_SCALE[res.a[p.id]] ?? '—'} »</span><small>{nameOf(o?.id)} {o?.id === me.id ? 'avais' : 'avait'} prédit « {WYL_SCALE[w.preds?.[o?.id]] ?? '—'} »</small></Row>
      ); })}
      <p className="small lv-center">Ce jeu mesure votre intuition, pas votre amour.</p>
    </div>
  );
  const A = players.find(p => p.id === w.answerer), S = players.find(p => p.id === w.subject);
  return (
    <div className="lv-nv-rows" role="status">
      <Row p={A}><span><b>{A?.id === me.id ? 'Ta' : `La réaction de ${A?.name} :`}</b>{A?.id === me.id ? ' réaction :' : ''} {w.c === 'pass' ? 'préfère ne pas répondre' : w.c == null ? 'pas de réponse à temps' : `« ${WYL_SCALE[w.c]} »`}</span></Row>
      <Row p={S} points={res.per?.[w.subject]}><span><b>{S?.id === me.id ? 'Tu avais' : `${S?.name} avait`}</b> prédit « {WYL_SCALE[w.predict] ?? '—'} »</span><small>{w.exact ? 'Exact !' : w.near ? 'À un rang près' : w.c === 'pass' ? 'Manche passée' : 'Raté'}{w.trend ? ` · conséquence : ${TREND[w.trend].toLowerCase()}${w.consOk ? ' (bien vu, +50)' : ''}` : ''}</small></Row>
    </div>
  );
}

/* ======================= 3. Red flag ou green flag ? ======================= */
const FLAG = { G: '💚 Green flag', R: '🚩 Red flag', D: '🤷 Ça dépend' }, FK = ['G', 'R', 'D'];
function FlagOpen({ L, it, r, players, me, others, act, busy, now, top, scoreBar, final, C }) {
  const [name, Name] = namer(players, me);
  const pub = L.pub || {}, step = L.step, other = others[0];
  const [sent, send] = useSend(act, r, L);
  const [vote, setVote] = useState(null), [pred, setPred] = useState(null), [devil, setDevil] = useState(false), [text, setText] = useState(''), [side, setSide] = useState(null), [conv, setConv] = useState([]);
  useEffect(() => { setVote(null); setPred(null); setDevil(false); setText(''); setSide(null); setConv([]); }, [r, step]);
  const { late } = clock(L, now);
  const done = !!L.mine || !!sent;
  const c = pub.court;
  const head = <Head L={L} now={now} tag={`${final ? 'Finale · prédictions doublées' : `Affaire n° ${r + 1}`}${step === 1 ? ' · plaidoirie' : step === 2 ? ' · verdict' : ''}`} title={it.q} />;
  const votes = c && (
    <div className="lv-nv-rows">
      {players.map(p => <Row key={p.id} p={p}><span><b>{p.id === me.id ? 'Toi' : p.name}</b> : {FLAG[c.votes[p.id]] || 'pas de vote'}{c.devil === p.id ? ' · 😈 carte Avocat du diable' : ''}</span><small>{pub.preds?.[p.id] ? `Prédiction : ${FLAG[pub.preds[p.id]]}` : ''}</small></Row>)}
    </div>
  );
  if (step === 0) return (
    <div className={'room lv' + (final ? ' lv-final' : '')}>{top}{scoreBar}{head}
      {done ? <Wait sub={L.waiting.length ? 'Le tribunal délibère…' : 'Révélation…'}>Vote scellé 🔒</Wait> : (
        <>
          <Choice items={FK.map(k => FLAG[k])} value={vote} onPick={setVote} disabled={busy || late} n={3} />
          <p className="lv-nv-label">{other?.name || 'L\'autre'} votera…</p>
          <Choice items={FK.map(k => FLAG[k])} value={pred} onPick={setPred} disabled={busy || late} n={3} small />
          {!final && pub.devil > 0 && (
            <label className={'lv-nv-bluff' + (devil ? ' on' : '')}>
              <input type="checkbox" checked={devil} onChange={e => setDevil(e.target.checked)} />
              <span><b>😈 Carte Avocat du diable</b>Si vous votez pareil, {other?.name || 'l\'autre'} devra défendre le camp opposé.<small>1 par partie · rendue si vos votes diffèrent</small></span>
            </label>
          )}
          <button className="btn full" disabled={vote == null || pred == null || busy || late} onClick={() => send({ vote: FK[vote], predict: FK[pred], devil })}>{late ? 'Trop tard !' : 'Voter'}</button>
        </>
      )}
    </div>
  );
  if (step === 1) {
    const mySide = c?.pleaders?.[me.id];
    return (
      <div className="room lv">{top}{scoreBar}{head}{votes}
        <p className="lv-verdict">{c?.differ ? <><b>Désaccord :</b> place aux plaidoiries !</> : <><b>😈 Avocat du diable !</b> {Name(c?.devil)} {c?.devil === me.id ? 'as' : 'a'} joué sa carte.</>}</p>
        {!L.needs || done ? <Wait>{done ? 'Argument déposé.' : `${others.map(p => p.name).join(', ')} plaide…`}</Wait> : (
          <form className="lv-open" onSubmit={e => { e.preventDefault(); send({ text, side: mySide === 'GR' ? side : undefined }); }}>
            {mySide === 'GR' ? <><p className="lv-nv-label">Quel camp défends-tu ?</p><Choice items={[FLAG.G, FLAG.R]} value={side} onPick={setSide} n={2} small /></> : <p className="lv-nv-label">Tu défends : {FLAG[mySide]}</p>}
            <textarea className="field" rows={3} maxLength={140} value={text} onChange={e => setText(e.target.value)} placeholder="Ton meilleur argument (10 à 140 caractères)…" aria-label="Ton argument" />
            <button className="btn full" disabled={busy || late || text.trim().length < 10 || (mySide === 'GR' && !side)}>Plaider · +20</button>
            <button type="button" className="link" disabled={busy} onClick={() => send({ pass: true })}>Pas d'argument</button>
          </form>
        )}
      </div>
    );
  }
  const can = pub.canConvince || [];
  return (
    <div className="room lv">{top}{scoreBar}{head}
      <div className="lv-nv-rows">
        {players.filter(p => pub.pleas?.[p.id] && !pub.pleas[p.id].pass).map(p => (
          <Row key={p.id} p={p}><span><b>{p.id === me.id ? 'Toi' : p.name}</b> pour {FLAG[pub.pleas[p.id].side]} : « {pub.pleas[p.id].text} »</span>
            {can.includes(p.id) && !done && <button className={'chip' + (conv.includes(p.id) ? ' on' : '')} onClick={() => setConv(x => (x.includes(p.id) ? x.filter(y => y !== p.id) : [...x, p.id]))}>{conv.includes(p.id) ? '✓ ' : ''}Tu m'as convaincu(e)</button>}
          </Row>
        ))}
      </div>
      {!L.needs || done ? <Wait>{done ? 'Verdict rendu.' : 'Verdict en cours…'}</Wait> : <button className="btn full" disabled={busy} onClick={() => send({ convinced: conv })}>{conv.length ? 'Rendre mon verdict' : 'Pas convaincu(e)'}</button>}
    </div>
  );
}
function FlagReveal({ res, players, me, crowd }) {
  const c = res.court || { votes: {} };
  return (
    <div className="lv-nv-rows" role="status">
      {crowd && <p className="small lv-center">Les autres joueurs ({crowd.total} votes) : 💚 {Math.round(100 * crowd.G / crowd.total)} % · 🚩 {Math.round(100 * crowd.R / crowd.total)} % · 🤷 {Math.round(100 * crowd.D / crowd.total)} %</p>}
      {players.map(p => (
        <Row key={p.id} p={p} points={res.per?.[p.id]}>
          <span><b>{p.id === me.id ? 'Toi' : p.name}</b> : {FLAG[c.votes?.[p.id]] || 'pas de vote'}{c.devil === p.id ? ' · 😈' : ''}</span>
          <small>{res.pred?.[p.id] ? 'Prédiction juste' : res.preds?.[p.id] ? 'Prédiction ratée' : 'Pas de prédiction'}{res.pleas?.[p.id]?.text ? ` · « ${res.pleas[p.id].text} »` : ''}{res.convinced?.[p.id] ? ' · a convaincu !' : ''}</small>
        </Row>
      ))}
      {!c.differ && !c.devil && <p className="small lv-center">Vous êtes d'accord. Affaire classée.</p>}
    </div>
  );
}

/* ======================= 5. Devine le chiffre ======================= */
function NumOpen({ L, it, r, players, me, act, busy, now, top, scoreBar, C }) {
  const [name, Name] = namer(players, me);
  const pub = L.pub || {}, step = L.step, setter = pub.setter, guesser = pub.guesser;
  const [sent, send] = useSend(act, r, L);
  const { late } = clock(L, now);
  const done = !!L.mine || !!sent;
  const tries = pub.tries || [];
  let lo = 0, hi = 10;
  for (const t of tries) if (t) { if (t.hint === 'up') lo = Math.max(lo, t.g + 1); if (t.hint === 'down') hi = Math.min(hi, t.g - 1); }
  const grid = (onPick, limit) => (
    <div className="lv-num">{Array.from({ length: 11 }, (_, k) => <button key={k} className="lv-opt" disabled={busy || late || (limit && (k < lo || k > hi))} onClick={() => onPick(k)}><span>{k}</span></button>)}</div>
  );
  const q = it.q.replace(/^Sur 10, /, 'De 0 à 10, ');
  const trail = tries.length > 0 && <div className="lv-num-trail">{tries.map((t, k) => <span key={k} className={'chip ' + (t?.hint || '')}>{t ? `${t.g} ${t.hint === 'up' ? '↑ plus haut' : t.hint === 'down' ? '↓ plus bas' : '✓'}` : '—'}</span>)}</div>;
  if (step === 0) return (
    <div className="room lv">{top}{scoreBar}
      <Head L={L} now={now} tag={`Manche ${r + 1} / ${L.n} · ${setter === me.id ? 'tu choisis' : `${name(setter)} choisit`}`} title={q} sub={setter === me.id ? 'Choisis ta vraie réponse, en secret.' : `${Name(setter)} répond en secret. À toi de deviner ensuite, en 3 essais.`} />
      {setter !== me.id ? <Wait>{Name(setter)} choisit son chiffre…</Wait> : done ? <Wait>Chiffre scellé 🔒</Wait> : grid(k => send({ value: k }))}
    </div>
  );
  return (
    <div className="room lv">{top}{scoreBar}
      <Head L={L} now={now} tag={`Manche ${r + 1} / ${L.n} · essai ${step} / 3 · ${[300, 200, 100][step - 1]} points`} title={q} sub={guesser === me.id ? 'Quel chiffre a été choisi ?' : `Ton chiffre : ${pub.value ?? '—'}. ${Name(guesser)} cherche…`} />
      {trail}
      {guesser !== me.id ? <Wait>{Name(guesser)} réfléchit…</Wait> : !L.needs ? <Wait>Trouvé !</Wait> : done ? <Wait>Essai envoyé…</Wait> : grid(k => send({ value: k }), true)}
    </div>
  );
}
function NumReveal({ res, players, me }) {
  const n = res.num || {}, G = players.find(p => p.id === n.guesser), S = players.find(p => p.id === n.setter);
  if (n.v == null) return <p className="lv-verdict" role="status">{S?.id === me.id ? 'Tu n\'as' : `${S?.name} n'a`} pas choisi de chiffre à temps. Manche blanche.</p>;
  return (
    <div className="lv-nv-rows" role="status">
      <p className="lv-big-num">{n.v}</p>
      <Row p={G} points={res.per?.[n.guesser]}><span><b>{G?.id === me.id ? 'Tu as' : `${G?.name} a`}</b> {n.found ? `trouvé au ${n.found === 1 ? '1er' : n.found + 'e'} essai !` : n.near ? 'raté de très peu (à 1 près)' : 'cherché sans trouver'}</span><small>Essais : {n.guesses.filter(x => x != null).join(', ') || 'aucun'}</small></Row>
    </div>
  );
}

/* ======================= 8. Même longueur d'onde ======================= */
function SyncOpen({ L, it, r, players, me, others, act, busy, now, top, scoreBar, final, C }) {
  const pub = L.pub || {}, step = L.step;
  const [sent, send] = useSend(act, r, L);
  const [text, setText] = useState(''), [bet, setBet] = useState(false);
  useEffect(() => { setText(''); setBet(false); }, [r]);
  const { late } = clock(L, now);
  const done = !!L.mine || !!sent;
  const betsLeft = 2 - L.results.filter(x => x.bets?.includes(me.id)).length;
  if (step === 1) return (
    <div className="room lv">{top}{scoreBar}
      <Head L={L} now={now} tag={`${C.tag(r, L)} · c'est pareil ?`} title={it.q} />
      <div className="lv-nv-rows">{players.map(p => <Row key={p.id} p={p}><span><b>{p.id === me.id ? 'Toi' : p.name}</b> : « {pub.answers?.[p.id] ?? '—'} »</span></Row>)}</div>
      {done || !L.needs ? <Wait>Vote envoyé…</Wait> : <Choice items={['🤝 C\'est pareil', '🙅 Pas vraiment']} value={null} onPick={k => send({ same: k === 0 })} disabled={busy || late} n={2} />}
    </div>
  );
  return (
    <div className={'room lv' + (final ? ' lv-final' : '')}>{top}{scoreBar}
      <Head L={L} now={now} tag={C.tag(r, L)} title={it.q} sub="Écris la première chose qui te vient. Le but : écrire la même chose." />
      {done ? <Wait sub={L.waiting.length ? `${others[0]?.name || 'L\'autre'} écrit…` : 'Révélation…'}>Réponse envoyée : « {(L.mine || sent)?.text} »</Wait> : (
        <form className="lv-open" onSubmit={e => { e.preventDefault(); if (text.trim()) send({ text, bet }); }}>
          <input className="field" maxLength={40} value={text} onChange={e => setText(e.target.value)} placeholder="Ta réponse…" aria-label="Ta réponse" autoFocus />
          <label className={'lv-nv-bluff' + (bet ? ' on' : '') + (betsLeft > 0 ? '' : ' none')}>
            <input type="checkbox" checked={bet} disabled={betsLeft <= 0} onChange={e => setBet(e.target.checked)} />
            <span><b>Parier qu'on sera d'accord</b>Accord : points doublés. Sinon : −50.<small>{betsLeft > 0 ? `${betsLeft} pari${betsLeft > 1 ? 's' : ''} restant${betsLeft > 1 ? 's' : ''}` : 'Plus de pari'}</small></span>
          </label>
          <button className="btn full" disabled={busy || late || !text.trim()}>{late ? 'Trop tard !' : 'Envoyer'}</button>
        </form>
      )}
    </div>
  );
}
function SyncReveal({ res, players, me }) {
  return (
    <div className="lv-nv-rows" role="status">
      {players.map(p => <Row key={p.id} p={p}><span><b>{p.id === me.id ? 'Toi' : p.name}</b> : {res.a[p.id] != null ? `« ${res.a[p.id]} »` : 'pas de réponse'}</span>{res.bets?.includes(p.id) && <small>A parié</small>}</Row>)}
      <p className="lv-verdict">{res.match ? <><b>Connexion !</b> {pts(res.points)}{res.auto ? ' · exactement pareil' : ' · validé par vous deux'}</> : <><b>Pas cette fois.</b>{res.points ? ` ${pts(res.points)} (pari perdu)` : ''}</>}</p>
    </div>
  );
}

/* ======================= 11. Énigmes et devinettes ======================= */
function RiddleOpen({ L, it, r, players, me, act, busy, now, top, scoreBar, final, C }) {
  const pub = L.pub || {}, removed = pub.removed || [];
  const [sent, send] = useSend(act, r, L);
  const { late } = clock(L, now);
  const done = !!L.mine || !!sent;
  return (
    <div className={'room lv' + (final ? ' lv-final' : '')}>{top}{scoreBar}
      <Head L={L} now={now} tag={C.tag(r, L)} title={it.q} warn={5000} />
      {done ? <Wait sub="Révélation quand tout le monde aura répondu.">Réponse scellée 🔒</Wait> : (
        <>
          <div className="lv-opts n2">{(it.o || []).map((o, k) => <button key={k} className={'lv-opt' + (removed.includes(k) ? ' off' : '')} disabled={busy || late || removed.includes(k)} onClick={() => send({ choice: k })}><span>{o}</span></button>)}</div>
          {!final && !removed.length && <div className="lv-consent"><button className="link" disabled={busy} onClick={() => act('hint', { round: r })}>💡 Indice : retirer 2 réponses (points ÷ 2)</button></div>}
        </>
      )}
    </div>
  );
}
function RiddleReveal({ res, it, players, me }) {
  return (
    <div className="lv-nv-rows" role="status">
      <p className="lv-verdict"><b>Réponse :</b> {it.o?.[res.ok]}</p>
      {players.map(p => <Row key={p.id} p={p} points={res.per?.[p.id]}><span><b>{p.id === me.id ? 'Toi' : p.name}</b> : {res.a[p.id] != null ? it.o?.[res.a[p.id]] : 'pas de réponse'}</span><small>{res.pred?.[p.id] ? (res.hints?.[p.id] ? 'Juste, avec indice' : 'Juste !') : 'Raté'}</small></Row>)}
    </div>
  );
}

/* ======================= 14. Défi photo ======================= */
function PhotoOpen({ L, it, r, players, me, act, busy, now, top, scoreBar, final, C, id, apply, toast }) {
  const pub = L.pub || {}, step = L.step;
  const [sent, send] = useSend(act, r, L);
  const [sending, setSending] = useState(false);
  const [stars, setStars] = useState({});
  useEffect(() => setStars({}), [r, step]);
  const { late } = clock(L, now);
  const done = !!L.mine || !!sent;
  async function sendPhoto(data, caption) { setSending(true); try { apply(await api(`/games/${id}/photo`, { data, caption })); } catch (x) { toast(x.message, false); } setSending(false); }
  if (step === 0) return (
    <div className={'room lv' + (final ? ' lv-final' : '')}>{top}{scoreBar}
      <Head L={L} now={now} tag={`${C.tag(r, L)} · ${it.cat || 'Défi'}`} title={it.q} sub="Le même défi pour vous deux. Photo habillée et respectueuse uniquement." warn={15000} />
      {done ? <Wait sub={L.waiting.length ? 'L\'autre cherche encore…' : 'Place aux notes…'}>{(L.mine || sent)?.pass ? 'Défi passé.' : 'Photo envoyée 📸'}</Wait> : (
        <><PhotoPicker busy={sending || busy} onSend={sendPhoto} /><div className="lv-consent"><button className="link" disabled={busy} onClick={() => send({ pass: true })}>Passer ce défi</button></div></>
      )}
    </div>
  );
  const photos = Object.entries(pub.photos || {}).filter(([, x]) => x?.media);
  return (
    <div className="room lv">{top}{scoreBar}
      <Head L={L} now={now} tag={`${C.tag(r, L)} · note la photo`} title={it.q} />
      {done || !L.needs ? <Wait>{done ? 'Note envoyée.' : 'On attend les notes…'}</Wait> : (
        <>
          {photos.map(([pid, x]) => (
            <div key={pid} className="lv-tv-judge fade">
              <Photo mid={x.media} caption={x.caption} name={players.find(p => p.id === pid)?.name} />
              <div className="lv-stars" role="radiogroup" aria-label="Ta note">{[1, 2, 3, 4, 5].map(k => <button key={k} role="radio" aria-checked={stars[pid] === k} className={'lv-star' + (stars[pid] >= k ? ' on' : '')} onClick={() => setStars(s => ({ ...s, [pid]: k }))} aria-label={k + ' étoile' + (k > 1 ? 's' : '')}>★</button>)}</div>
            </div>
          ))}
          <button className="btn full" disabled={busy || photos.some(([pid]) => !stars[pid])} onClick={() => send({ stars })}>Noter</button>
        </>
      )}
    </div>
  );
}
function PhotoReveal({ res, players, me }) {
  return (
    <div className="lv-nv-rows" role="status">
      {players.map(p => (
        <Row key={p.id} p={p} points={res.per?.[p.id]} cls="lv-tv-row">
          {res.photos?.[p.id] ? <Photo mid={res.photos[p.id].media} caption={res.photos[p.id].caption} own={p.id === me.id} name={p.name} /> : <span>{p.id === me.id ? 'Tu as' : `${p.name} a`} passé ce défi.</span>}
          {res.stars?.[p.id] != null && <small>{'★'.repeat(Math.round(res.stars[p.id]))}{'☆'.repeat(5 - Math.round(res.stars[p.id]))}</small>}
        </Row>
      ))}
    </div>
  );
}

/* ======================= 15. Pose-moi une question ======================= */
function AskOpen({ L, r, players, me, act, busy, now, top, scoreBar, C }) {
  const [name, Name] = namer(players, me);
  const pub = L.pub || {}, step = L.step, A = pub.asker, B = pub.answerer, ask = pub.ask;
  const [sent, send] = useSend(act, r, L);
  const [text, setText] = useState('');
  useEffect(() => setText(''), [r, step]);
  const { late } = clock(L, now);
  const done = !!L.mine || !!sent;
  const tag = `Tour ${r + 1} / ${L.n}${ask ? ' · ' + ask.theme : ''}`;
  if (step === 0) return (
    <div className="room lv">{top}{scoreBar}
      <Head L={L} now={now} tag={tag} title={A === me.id ? 'Tire ta carte' : `${Name(A)} choisit une question…`} sub={A === me.id ? `Choisis la question que tu poses à ${name(B)}.` : null} />
      {A !== me.id ? <Wait>Une carte va être tirée pour toi…</Wait> : done ? <Wait>Carte choisie.</Wait> : (
        <div className="lv-cards">
          {(pub.cards || []).map((c, k) => <button key={k} className="lv-opt lv-card-q" disabled={busy || late} onClick={() => send({ card: k })}><small>{c.theme}</small><span>{c.q}</span></button>)}
          {pub.forbid > 0 && <button className="lv-opt lv-forbidden" disabled={busy || late} onClick={() => send({ forbidden: true })}><small>🔒 Carte interdite · 1 par partie</small><span>Une question profonde, qu'on ne peut pas passer</span></button>}
        </div>
      )}
    </div>
  );
  const q = ask?.q;
  const qa = (
    <div className="lv-nv-rows">
      {pub.answer && <Row p={players.find(p => p.id === B)}><span>{pub.answer.pass ? `${Name(B)} ${B === me.id ? 'as' : 'a'} passé.` : `« ${pub.answer.text} »`}</span></Row>}
      {pub.relance?.text && <Row p={players.find(p => p.id === A)}><span>Relance : « {pub.relance.text} »</span></Row>}
    </div>
  );
  const form = (ph, min, onSend, extra) => (
    <form className="lv-open" onSubmit={e => { e.preventDefault(); if (text.trim().length >= min) onSend(text); }}>
      <textarea className="field" rows={3} maxLength={400} value={text} onChange={e => setText(e.target.value)} placeholder={ph} aria-label={ph} />
      <button className="btn full" disabled={busy || late || text.trim().length < min}>Envoyer</button>{extra}
    </form>
  );
  return (
    <div className={'room lv' + (ask?.forbidden ? ' lv-hot' : '')}>{top}{scoreBar}
      <Head L={L} now={now} tag={tag} title={q ? `« ${q} »` : '…'} sub={step === 1 ? (B === me.id ? 'À toi de répondre.' : `${Name(B)} répond…`) : null} warn={10000} />
      {step >= 2 && qa}
      {!L.needs || done ? <Wait>{done ? 'Envoyé.' : step === 1 ? `${Name(B)} écrit sa réponse…` : step === 2 ? `${Name(A)} lit ta réponse…` : `${Name(B)} répond à la relance…`}</Wait>
        : step === 1 ? form('Ta réponse, sincère…', 1, t => send({ text: t }), !ask?.forbidden && <button type="button" className="link" disabled={busy} onClick={() => send({ pass: true })}>Passer cette question</button>)
        : step === 2 ? form('Une relance : « Et pourquoi ? », « Raconte… »', 3, t => send({ text: t }), <button type="button" className="link" disabled={busy} onClick={() => send({ none: true })}>Pas de relance</button>)
        : form('Ta réponse à la relance…', 1, t => send({ text: t }), <button type="button" className="link" disabled={busy} onClick={() => send({ pass: true })}>Passer</button>)}
    </div>
  );
}
function AskReveal({ res, players, me, nameOf }) {
  const a = res.ask || {}, B = players.find(p => p.id === a.answerer), A = players.find(p => p.id === a.asker);
  return (
    <div className="lv-nv-rows" role="status">
      <p className="lv-tv-prompt"><b>{a.forbidden ? '🔒 Carte interdite' : a.theme}</b> « {a.q} »</p>
      <Row p={B}><span>{!res.answer ? 'Pas de réponse à temps.' : res.answer.pass ? 'A passé cette question.' : `« ${res.answer.text} »`}</span></Row>
      {res.relance?.text && <Row p={A}><span>« {res.relance.text} »</span></Row>}
      {res.reply?.text && <Row p={B}><span>« {res.reply.text} »</span></Row>}
    </div>
  );
}

/* ======================= 6. Test de fidélité ======================= */
function FidOpen({ L, it, r, players, me, others, act, busy, now, top, scoreBar, final, C }) {
  const [sent, send] = useSend(act, r, L);
  const [c, setC] = useState(null), [p, setP] = useState(null);
  useEffect(() => { setC(null); setP(null); }, [r]);
  const { late } = clock(L, now);
  const done = !!L.mine || !!sent;
  return (
    <div className={'room lv' + (final ? ' lv-final' : '')}>{top}{scoreBar}
      <Head L={L} now={now} tag={C.tag(r, L)} title={it.q} />
      {done ? <Wait sub={L.waiting.length ? 'On attend l\'autre…' : 'Révélation…'}>Réponse scellée 🔒</Wait> : (
        <>
          <p className="lv-nv-label">Toi, tu…</p><Choice items={it.o || []} value={c} onPick={setC} disabled={busy || late} n={2} />
          <p className="lv-nv-label">Et {others[0]?.name || 'l\'autre'} va…</p><Choice items={it.o || []} value={p} onPick={setP} disabled={busy || late} n={2} small />
          <button className="btn full" disabled={c == null || p == null || busy || late} onClick={() => send({ choice: c, predict: p })}>{late ? 'Trop tard !' : 'Valider'}</button>
        </>
      )}
    </div>
  );
}
function FidReveal({ res, it, players, me }) {
  return (
    <div className="lv-nv-rows" role="status">
      {res.match && <p className="lv-verdict"><b>Même réaction !</b></p>}
      {players.map(p => <Row key={p.id} p={p} points={res.per?.[p.id]}><span><b>{p.id === me.id ? 'Toi' : p.name}</b> : {res.a[p.id] != null ? it.o?.[res.a[p.id]] : 'pas de réponse'}</span><small>{res.pred?.[p.id] ? 'Prédiction juste' : res.preds?.[p.id] != null ? `Pensait : ${it.o?.[res.preds[p.id]]}` : ''}</small></Row>)}
    </div>
  );
}

/* ======================= 4. Date night M.A.S.H. ======================= */
const HOW = { accord: 'Accord parfait', veto: 'Retenu après un veto', ralliement: 'Ralliement', roue: 'La roue du destin a tranché', 'imprévu': 'Imprévu !' };
function MashOpen({ L, it, r, players, me, others, act, busy, now, top, scoreBar, C }) {
  const pub = L.pub || {}, step = L.step, cards = pub.cards || it.cards;
  const [sent, send] = useSend(act, r, L);
  const [c, setC] = useState(null), [veto, setVeto] = useState(null);
  useEffect(() => { setC(null); setVeto(null); }, [r]);
  const { late } = clock(L, now);
  const done = !!L.mine || !!sent;
  const bar = cards && <div className="lv-mash-cards">{['budget', 'lieu', 'moment'].map(k => <span key={k} className="chip">{cards[k]}</span>)}</div>;
  if (step === 1) {
    const plan = pub.plan || {}, mine = plan.ch?.[me.id], theirs = others.map(p => plan.ch?.[p.id]).find(x => x != null && x !== mine);
    return (
      <div className="room lv">{top}{scoreBar}{bar}
        <Head L={L} now={now} tag={`Étape ${r + 1} / ${L.n} · négociation`} title={it.q} />
        <p className="small lv-center">Toi : <b>{it.o[mine]}</b> · {others[0]?.name} : <b>{it.o[theirs] ?? '—'}</b></p>
        {done || !L.needs ? <Wait>Décision envoyée…</Wait> : <Choice items={[`Je me rallie à « ${it.o[theirs]} » (+50)`, `Je garde « ${it.o[mine]} »`]} value={null} onPick={k => send({ rally: k === 0 })} disabled={busy || late} n={2} />}
      </div>
    );
  }
  return (
    <div className="room lv">{top}{scoreBar}{bar}
      <Head L={L} now={now} tag={`Étape ${r + 1} / ${L.n}`} title={it.q} sub="Choisis en secret. Même choix : +100 pour le duo." />
      {done ? <Wait sub={L.waiting.length ? 'L\'autre choisit…' : 'Révélation…'}>Choix scellé 🔒</Wait> : (
        <>
          <Choice items={it.o} value={c} onPick={setC} disabled={busy || late} n={2} />
          {pub.vetoes > 0 && c != null && (
            <>
              <p className="lv-nv-label">Un veto ? ({pub.vetoes} restant{pub.vetoes > 1 ? 's' : ''}) Il élimine cette option si l'autre la choisit.</p>
              <div className="lv-ideas">{it.o.map((o, k) => k !== c && <button key={k} type="button" className={'chip' + (veto === k ? ' on' : '')} onClick={() => setVeto(v => (v === k ? null : k))}>🚫 {o}</button>)}</div>
            </>
          )}
          <button className="btn full" disabled={c == null || busy || late} onClick={() => send({ choice: c, veto })}>{late ? 'Trop tard !' : 'Valider'}</button>
        </>
      )}
    </div>
  );
}
function MashReveal({ res, it, players, me }) {
  const m = res.mash || {};
  return (
    <div className="lv-nv-rows" role="status">
      {players.map(p => <Row key={p.id} p={p}><span><b>{p.id === me.id ? 'Toi' : p.name}</b> : {res.a[p.id] != null ? it.o[res.a[p.id]] : 'pas de choix'}</span>{m.hit?.some(([q]) => q === p.id) && <small>🚫 Veto utilisé</small>}</Row>)}
      {m.event && <p className="lv-verdict"><b>{m.event}</b> « {it.o[m.before]} » tombe à l'eau.</p>}
      <p className="lv-verdict"><b>Retenu : {it.o[m.retained]}</b> · {HOW[m.how]}{res.points ? ` · +${res.points}` : ''}</p>
    </div>
  );
}
/* Récit illustré : une étape par carte et par réponse retenue, chacune avec son icône */
export function mashSteps(L, G, itemOf) {
  const cards = L.stats?.cards || itemOf(G, 0).cards || {};
  const got = L.results.map(x => ({ q: itemOf(G, x.r).q, v: itemOf(G, x.r).o?.[x.mash?.retained] })).filter(x => x.v);
  const pick = re => got.find(x => re.test(x.q))?.v;
  const steps = [];
  if (cards.moment) steps.push(['🕰️', 'Quand', cards.moment]);
  if (cards.lieu) steps.push(['📍', 'Où', cards.lieu]);
  if (cards.budget) steps.push(['💸', 'Budget', cards.budget]);
  const order = [[/mange/, '🍽️', 'On commence par'], [/activité/, '🎳', 'Ensuite'], [/musique/, '🎵', 'En fond sonore'], [/tenue/, '👗', 'Tenue'], [/comment/, '🚗', 'Pour y aller'], [/ambiance/, '🕯️', 'Ambiance'], [/dessert/, '🍰', 'Au dessert'], [/fin/, '🌙', 'Pour finir']];
  const used = new Set();
  for (const [re, ic, label] of order) { const x = got.find(y => re.test(y.q) && !used.has(y)); if (x) { used.add(x); steps.push([ic, label, x.v]); } }
  for (const x of got) if (!used.has(x)) steps.push(['✨', x.q, x.v]);
  return steps;
}
export function MashStory({ L, G, itemOf }) {
  const steps = mashSteps(L, G, itemOf);
  if (!steps.length) return <p className="lv-story">{mashStory(L, G, itemOf)}</p>;
  return (
    <ol className="mash-story" aria-label="Votre rendez-vous">
      {steps.map(([ic, label, v], k) => <li key={k} style={{ animationDelay: `${k * 90}ms` }}><span className="ms-ic" aria-hidden="true">{ic}</span><span><small>{label}</small><b>{v}</b></span></li>)}
    </ol>
  );
}

export function mashStory(L, G, itemOf) {
  const cards = L.stats?.cards || itemOf(G, 0).cards || {};
  const got = L.results.map(x => ({ q: itemOf(G, x.r).q, v: itemOf(G, x.r).o?.[x.mash?.retained] })).filter(x => x.v);
  const pick = re => got.find(x => re.test(x.q))?.v?.toLowerCase();
  const s = [`${cards.moment || 'Ce soir'}, ${(cards.lieu || '').toLowerCase()}, ${(cards.budget || '').toLowerCase()}.`];
  if (pick(/mange/)) s.push(`On commence par : ${pick(/mange/)}.`);
  if (pick(/activité/)) s.push(`Ensuite : ${pick(/activité/)}${pick(/musique/) ? `, sur fond de ${pick(/musique/)}` : ''}.`);
  if (pick(/tenue/)) s.push(`Tenue : ${pick(/tenue/)}.`);
  if (pick(/comment|ambiance/)) s.push(`${/comment/.test(got.find(x => /comment|ambiance/.test(x.q))?.q || '') ? 'Pour y aller' : 'Ambiance'} : ${pick(/comment|ambiance/)}.`);
  if (pick(/dessert/)) s.push(`Au dessert : ${pick(/dessert/)}.`);
  if (pick(/fin/)) s.push(`Et pour finir : ${pick(/fin/)}.`);
  return s.join(' ');
}

/* ======================= 12. Les 36 questions ======================= */
function Q36Open({ G, L, r, players, me, others, act, busy, now, top, scoreBar, itemOf }) {
  const pub = L.pub || {}, step = L.step, door = pub.door ?? 0;
  const [sent, send] = useSend(act, r, L);
  const [text, setText] = useState('');
  useEffect(() => setText(''), [r, step]);
  const { late } = clock(L, now);
  const done = !!L.mine || !!sent;
  const it = itemOf(G, pub.item ?? r);
  if (step === 0) return (
    <div className="room lv">{top}{scoreBar}
      <div className="card lv-door fade">
        <span className="lv-kicker">Porte {door + 1} sur 6</span>
        <h2>{Q36_DOORS[door]}</h2>
        <p className="muted">{door === 0 ? 'On commence doucement.' : 'Les questions vont un peu plus loin. Vous continuez ensemble seulement si vous le voulez tous les deux.'}</p>
        {done ? <Wait>{(L.mine || sent)?.go ? 'Tu es prêt(e). On attend l\'autre…' : 'Noté. La partie s\'arrêtera ici, en douceur.'}</Wait> : (
          <div className="row"><button className="btn" disabled={busy || late} onClick={() => send({ go: true })}>Ouvrir la porte</button><button className="btn ghost" disabled={busy || late} onClick={() => send({ go: false })}>Pas maintenant</button></div>
        )}
      </div>
    </div>
  );
  return (
    <div className="room lv">{top}{scoreBar}
      <Head L={L} now={now} tag={`Porte ${door + 1} · question ${r + 1} / ${L.n}`} title={it.q} sub="Prends ton temps. Vous découvrirez vos deux réponses en même temps." warn={20000} />
      {done ? <Wait sub={L.waiting.length ? `${others[0]?.name || 'L\'autre'} écrit…` : 'Révélation…'}>Réponse envoyée.</Wait> : (
        <form className="lv-open" onSubmit={e => { e.preventDefault(); if (text.trim()) send({ text }); }}>
          <textarea className="field" rows={5} maxLength={600} value={text} onChange={e => setText(e.target.value)} placeholder="Ta réponse…" aria-label="Ta réponse" />
          <button className="btn full" disabled={busy || late || !text.trim()}>Envoyer</button>
          <button type="button" className="link" disabled={busy} onClick={() => send({ pass: true })}>Passer cette question</button>
        </form>
      )}
    </div>
  );
}
function Q36Reveal({ res, players, me }) {
  if (res.stopped) return <p className="lv-verdict" role="status"><b>Vous vous arrêtez ici.</b> C'est très bien comme ça : vous pourrez reprendre une autre fois.</p>;
  return <div className="lv-nv-rows" role="status">{players.map(p => <Row key={p.id} p={p}><span>{!res.answers?.[p.id] ? 'Pas de réponse.' : res.answers[p.id].pass ? 'A passé cette question.' : `« ${res.answers[p.id].text} »`}</span></Row>)}</div>;
}

/* ======================= 21. Flirt entre crush ======================= */
function FlirtOpen({ L, r, players, me, act, busy, now, top, scoreBar, C }) {
  const [name, Name] = namer(players, me);
  const pub = L.pub || {}, step = L.step, A = pub.asker, B = pub.answerer, f = pub.fl;
  const [sent, send] = useSend(act, r, L);
  const [text, setText] = useState(''), [heat, setHeat] = useState(null), [own, setOwn] = useState(false);
  useEffect(() => { setText(''); setHeat(null); setOwn(false); }, [r, step]);
  const { late } = clock(L, now);
  const done = !!L.mine || !!sent;
  const tag = `Tour ${r + 1} / ${L.n} · ${TIER[pub.tier ?? 0]}${pub.mission ? ' · mission' : ''}`;
  if (step === 0) return (
    <div className="room lv lv-hot">{top}{scoreBar}
      <Head L={L} now={now} tag={tag} title={A === me.id ? `Quelle question poses-tu à ${name(B)} ?` : `${Name(A)} choisit sa question…`} />
      {A !== me.id ? <Wait>Prépare-toi à rougir…</Wait> : done ? <Wait>Question envoyée.</Wait> : own ? (
        <form className="lv-open" onSubmit={e => { e.preventDefault(); if (text.trim().length >= 5) send({ text }); }}>
          <textarea className="field" rows={3} maxLength={200} value={text} onChange={e => setText(e.target.value)} placeholder="Ta question (jamais vulgaire)…" aria-label="Ta question" />
          <button className="btn full" disabled={busy || late || text.trim().length < 5}>Poser la question</button>
          <button type="button" className="link" onClick={() => setOwn(false)}>Choisir parmi les idées</button>
        </form>
      ) : (
        <>
          <div className="lv-cards">{(pub.choices || []).map((q, k) => <button key={k} className="lv-opt lv-card-q" disabled={busy || late} onClick={() => send({ pick: k })}><span>{q}</span></button>)}</div>
          <div className="lv-consent"><button className="link" onClick={() => setOwn(true)}>Écrire ma propre question</button></div>
        </>
      )}
      <Consent L={L} act={act} busy={busy} r={r} />
    </div>
  );
  return (
    <div className="room lv lv-hot">{top}{scoreBar}
      <Head L={L} now={now} tag={tag} title={f?.q ? `« ${f.q} »` : '…'} sub={f?.mission ? `Mission pour ${name(B)}` : `${Name(A)} demande à ${name(B)}`} warn={10000} />
      {done || !L.needs ? <Wait sub={L.waiting.length ? 'On attend l\'autre…' : 'Révélation…'}>Envoyé 💌</Wait> : me.id === B ? (
        <form className="lv-open" onSubmit={e => { e.preventDefault(); if (text.trim() && heat != null) send({ text, heat }); }}>
          <textarea className="field" rows={3} maxLength={300} value={text} onChange={e => setText(e.target.value)} placeholder="Ta réponse…" aria-label="Ta réponse" />
          <p className="lv-nv-label">Et cette question…</p>
          <Choice items={HEAT} value={heat} onPick={setHeat} n={3} small />
          <button className="btn full" disabled={busy || late || !text.trim() || heat == null}>Répondre</button>
          <button type="button" className="link" disabled={busy} onClick={() => send({ pass: true })}>Passer, sans me justifier</button>
        </form>
      ) : (
        <><p className="lv-nv-label">Quel effet ça va faire à {name(B)} ?</p><Choice items={HEAT} value={null} onPick={k => send({ predict: k })} disabled={busy || late} n={3} /></>
      )}
      <Consent L={L} act={act} busy={busy} r={r} />
    </div>
  );
}
function FlirtReveal({ res, players, me }) {
  if (res.skipped) return <p className="lv-verdict" role="status"><b>Tour passé.</b> Sans question ni justification. On continue.</p>;
  const f = res.fl || {}, B = players.find(p => p.id === f.answerer), A = players.find(p => p.id === f.asker);
  return (
    <div className="lv-nv-rows" role="status">
      <p className="lv-tv-prompt"><b>{f.mission ? 'Mission' : 'Question'} · {TIER[res.tier ?? 0]}</b> « {f.q} »</p>
      <Row p={B}><span>{!res.answer ? 'Pas de réponse à temps.' : res.answer.pass ? 'A passé ce tour.' : `« ${res.answer.text} »`}</span>{res.answer?.heat != null && <small>{HEAT[res.answer.heat]}</small>}</Row>
      {res.predict != null && <Row p={A}><span>{A?.id === me.id ? 'Tu avais' : `${A?.name} avait`} deviné : {HEAT[res.predict].toLowerCase()}</span><small>{res.match ? 'Bien vu !' : 'Raté'}</small></Row>}
    </div>
  );
}

/* ======================= configuration ======================= */
const stat = (v, label) => [v ?? 0, label];
export const MORE = {
  wyl: {
    kicker: 'Tu m\'aimerais encore si… · jusqu\'où va ton attachement ?', h2: 'Tu imagines, l\'autre réagit, tu devines.',
    rules: L => [<>À tour de rôle, <b>tu t'imagines</b> dans une situation ; l'autre réagit en secret, <b>tu devines</b> sa réaction{L.rhythm === 'live' ? ' (20 s)' : ''}.</>, <>Prédiction <b>exacte +100</b>, à un rang près +40. Aux manches 3 et 4, une <b>carte conséquence</b> en rajoute (+50).</>, <>Finale « question du cœur » : vous jouez tous les deux, <b>points doublés</b>.</>],
    question: it => ['', it.q], options: () => [], tag: (r, L) => finalTag(r, L), banner: finalBanner('La question du cœur · points doublés'), pick: (it, c) => WYL_SCALE[c] || '—', duel: true,
    stats: st => [[<>{st.exact ?? 0}<small> / {st.tries ?? 0}</small></>, 'prédictions exactes'], stat(st.cons, 'conséquences devinées')],
    Open: WylOpen, Reveal: WylReveal,
    log: x => (x.wyl?.final ? 'Question du cœur' : `${x.wyl?.c === 'pass' ? 'passée' : WYL_SCALE[x.wyl?.c] || '—'} · prédit ${WYL_SCALE[x.wyl?.predict] || '—'}`),
  },
  flag: {
    kicker: 'Red flag ou green flag ? · le tribunal', h2: 'Votez, prédisez, plaidez.',
    rules: () => [<>Vote en secret <b>Green</b>, <b>Red</b> ou <b>Ça dépend</b>, et devine le vote de l'autre : <b>+100</b> si c'est juste.</>, <>Désaccord ? <b>Plaidoirie</b> de 30 s (+20), et « Tu m'as convaincu(e) » rapporte <b>+50</b>.</>, <>Une <b>carte Avocat du diable</b> chacun : si vous êtes d'accord, l'autre doit défendre le camp opposé.</>],
    question: it => ['', it.q], options: () => [], tag: (r, L) => (r === L.n - 1 ? 'Finale · prédictions doublées' : `Affaire n° ${r + 1}`), banner: finalBanner('La dernière affaire · prédictions doublées'), pick: (it, c) => ['Green', 'Red', 'Ça dépend'][c], duel: true,
    stats: st => [stat(st.right, 'prédictions justes'), stat(st.convinced, '« convaincu(e) » reçus')],
    Open: FlagOpen, Reveal: FlagReveal,
    log: (x, players, nameOf) => players.map(p => `${nameOf(p.id)} : ${FLAG[x.court?.votes?.[p.id]] || '—'}${x.pred?.[p.id] ? ' ✓' : ''}`).join(' · ') + (x.court?.devil ? ' · 😈' : ''),
  },
  guessnum: {
    kicker: 'Devine le chiffre · dans ma tête', h2: 'Un chiffre secret, trois essais.',
    rules: () => [<>À tour de rôle, l'un répond en secret <b>de 0 à 10</b> à une question sur lui.</>, <>L'autre a <b>3 essais</b>, guidés par « plus haut » ou « plus bas ».</>, <>Trouvé au 1er essai <b>300</b>, au 2e 200, au 3e 100. À 1 près au dernier : 50.</>],
    question: it => ['', it.q.replace(/^Sur 10, /, 'De 0 à 10, ')], options: () => [], tag: (r, L) => `Manche ${r + 1} / ${L.n}`, banner: () => null, pick: (it, c) => String(c ?? '—'), duel: true,
    stats: st => [[<>{st.found ?? 0}<small> / {st.tries ?? 0}</small></>, 'chiffres trouvés'], stat(st.first, 'du premier coup')],
    Open: NumOpen, Reveal: NumReveal,
    log: (x, players, nameOf) => (x.num?.v == null ? 'Manche blanche' : `${nameOf(x.num.setter)} : ${x.num.v} · ${nameOf(x.num.guesser)} ${x.num.found ? `trouvé en ${x.num.found}` : 'pas trouvé'}`),
  },
  sync: {
    kicker: 'Même longueur d\'onde · connexion mentale', h2: 'Écrivez la même chose. Sans vous concerter.',
    rules: L => [<>Une consigne, <b>une réponse libre</b> chacun{L.rhythm === 'live' ? ' (20 s)' : ''}. Même réponse : <b>+100</b> pour le duo.</>, <>Réponses proches ? Vous décidez ensemble si <b>« c'est pareil »</b>.</>, <><b>2 paris</b> par personne : points doublés si vous êtes d'accord, −50 sinon. La finale vaut double.</>],
    question: it => ['', it.q], options: () => [], tag: (r, L) => finalTag(r, L), banner: finalBanner('La dernière connexion · points doublés'), pick: (it, c) => c ?? '—',
    good: res => <><b>Connexion !</b> +{res.points}</>, bad: () => <b>Pas cette fois.</b>,
    Open: SyncOpen, Reveal: SyncReveal,
  },
  riddle: {
    kicker: 'Énigmes et devinettes · le défi du cerveau', h2: 'Le plus rapide et le plus malin gagne.',
    rules: L => [<><b>{L.rhythm === 'live' ? '30 secondes' : 'Sans chrono'}</b> par énigme. Bonne réponse : <b>+100</b>{L.rhythm === 'live' ? ', et jusqu\'à +50 pour la vitesse' : ''}.</>, <><b>Indice</b> : 2 mauvaises réponses disparaissent, mais les points sont divisés par deux.</>, <>Dernière énigme : <b>manche éclair</b> de 12 s, points doublés.</>],
    question: it => ['', it.q], options: () => [], tag: (r, L) => (r === L.n - 1 ? 'Manche éclair · ×2' : `Énigme ${r + 1} / ${L.n}`), banner: (r, L) => (r === L.n - 1 ? { cls: 'flash', title: <><Icon.spark /> Manche éclair</>, sub: '12 secondes · points doublés' } : null), pick: (it, c) => it.o?.[c], duel: true,
    stats: st => [stat(st.right, 'bonnes réponses'), stat(st.hints, 'indices')],
    Open: RiddleOpen, Reveal: RiddleReveal,
  },
  photo: {
    kicker: 'Défi photo · chasse à l\'instant', h2: '90 secondes pour la meilleure photo.',
    rules: () => [<>Le <b>même défi</b> pour vous deux : <b>90 secondes</b> pour envoyer ta photo.</>, <>Puis chacun <b>note la photo de l'autre</b> de 1 à 5 étoiles. Photo envoyée +20, puis +20 par étoile.</>, <>Photos habillées et respectueuses uniquement. Chacune peut être supprimée par son auteur ou signalée.</>],
    question: it => [it.cat || '', it.q], options: () => [], tag: (r, L) => (r === L.n - 1 ? 'Dernier défi' : `Défi ${r + 1} / ${L.n}`), banner: (r, L) => (r === L.n - 1 ? { cls: 'final', title: 'Dernier défi', sub: 'Fais-nous rêver' } : null), pick: () => '', duel: true,
    stats: st => [stat(st.avg != null ? String(st.avg).replace('.', ',') + ' ★' : '—', 'note moyenne'), stat(st.five, 'photos 5 étoiles')],
    Open: PhotoOpen, Reveal: PhotoReveal, gallery: true,
    log: (x, players, nameOf) => players.map(p => `${nameOf(p.id)} ${x.stars?.[p.id] != null ? '★'.repeat(Math.round(x.stars[p.id])) : x.photos?.[p.id] ? 'sans note' : 'a passé'}`).join(' · '),
  },
  askme: {
    kicker: 'Pose-moi une question · la question interdite', h2: 'Des questions qui ouvrent la conversation.',
    rules: () => [<>À ton tour, <b>tire une carte</b> parmi 3 thèmes et pose la question. L'autre répond, tu peux <b>relancer</b> une fois.</>, <>Une <b>carte interdite</b> par partie : une question profonde, qu'on ne peut pas passer.</>, <>Pas de score : juste le plaisir de se découvrir.</>],
    question: () => ['', 'Pose-moi une question'], options: () => [], tag: (r, L) => `Tour ${r + 1} / ${L.n}`, banner: () => null, pick: () => '', noScore: true,
    stats: st => [stat(st.answered, 'réponses données'), stat(st.relances, 'relances')],
    Open: AskOpen, Reveal: AskReveal, noQ: true, hot: false,
    item: x => ({ title: `${x.ask?.forbidden ? '🔒 ' : ''}${x.ask?.q || '—'}`, text: x.answer?.text ? `« ${x.answer.text} »` : x.answer?.pass ? 'Passée' : 'Sans réponse' }),
  },
  fid: {
    kicker: 'Test de fidélité · le choix de confiance', h2: 'Qu\'est-ce que tu ferais, vraiment ?',
    rules: () => [<>Une situation délicate : choisis <b>ta réaction</b>, puis devine celle de l'autre.</>, <>Prédiction juste : <b>+100</b> (finale +200). Tu peux expliquer ton choix en une phrase.</>, <>Il n'y a <b>pas de bonne réponse</b> : ce jeu mesure votre intuition, pas votre fidélité.</>],
    question: it => ['', it.q], options: () => [], tag: (r, L) => finalTag(r, L, 'Situation'), banner: finalBanner('La dernière situation · points doublés'), pick: (it, c) => it.o?.[c], duel: true, talk: true, talkHint: 'Explique ton choix (facultatif)…',
    stats: st => [stat(st.right, 'prédictions justes')],
    Open: FidOpen, Reveal: FidReveal,
    note: 'Ce jeu mesure votre intuition, pas votre fidélité.',
  },
  mash: {
    kicker: 'Date night M.A.S.H. · le rendez-vous surprise', h2: 'Construisez votre soirée idéale. Ensemble.',
    rules: () => [<>Trois <b>cartes</b> fixent le cadre : budget, lieu, moment. Puis 7 étapes, <b>choix secrets</b> : même choix +100.</>, <>Choix différents ? <b>Négociez</b> : se rallier rapporte +50. Sinon, <b>la roue du destin</b> tranche.</>, <><b>2 veto</b> chacun, et deux <b>imprévus</b> viendront bousculer le programme.</>],
    question: it => ['', it.q], options: () => [], tag: (r, L) => `Étape ${r + 1} / ${L.n}`, banner: (r, L) => null, pick: (it, c) => it.o?.[c],
    good: res => <><b>Accord !</b> +{res.points}</>, bad: () => <b>Pas le même choix.</b>,
    Open: MashOpen, Reveal: MashReveal, story: true,
  },
  q36: {
    kicker: 'Les 36 questions · les six portes', h2: 'Six portes, de plus en plus proches.',
    rules: () => [<>Six portes de questions, <b>de plus en plus personnelles</b>. Vous répondez tous les deux, puis vous lisez vos réponses.</>, <>Avant chaque porte, <b>vous confirmez tous les deux</b>. Un seul « pas maintenant » arrête la partie, en douceur.</>, <>Pas de score. <b>Mode court</b> : 12 questions au lieu de 36.</>],
    question: () => ['', ''], options: () => [], tag: (r, L) => `Question ${r + 1} / ${L.n}`, banner: () => null, pick: () => '', noScore: true,
    introChoice: { key: 'short', label: 'Combien de questions ?', options: [[false, 'Les 36', 'Environ 45 min'], [true, 'Mode court : 12', 'Environ 15 min']] },
    stats: () => [],
    Open: Q36Open, Reveal: Q36Reveal, revealTitle: (res, G, itemOf) => itemOf(G, res.item ?? res.r).q,
    item: (x, G, itemOf) => ({ title: itemOf(G, x.item ?? x.r).q, text: x.stopped ? 'Arrêt ici' : Object.values(x.answers || {}).filter(a => a?.text).length + ' réponse(s)' }),
  },
  flirt: {
    kicker: 'Flirt entre crush · la tension monte', h2: 'Des questions qui font rougir.',
    rules: () => [<>Choisis ta <b>limite d'intensité</b>, en secret. La partie suit <b>la plus douce</b> des deux et monte doucement.</>, <>À ton tour, pose une question (ou une <b>mission</b>). L'autre répond et dit l'effet que ça lui fait ; <b>tu devines</b> cet effet.</>, <>Pas de score. <b>Passer</b> ou <b>baisser l'intensité</b> : toujours possible, sans te justifier. Jamais vulgaire.</>],
    question: () => ['', 'Flirt'], options: () => [], tag: (r, L) => `Tour ${r + 1} / ${L.n}`, banner: (r, L) => (r === 2 || r === 4 ? { cls: 'flash', title: 'Mission', sub: 'Une petite mission à relever' } : null), pick: () => '', noScore: true, hot: true,
    stats: st => [stat(st.right, 'effets devinés'), stat(st.blush, 'fois rougi')],
    Open: FlirtOpen, Reveal: FlirtReveal, noQ: true,
    item: x => ({ title: x.skipped ? 'Tour passé' : x.fl?.q || '—', text: x.answer?.text ? `« ${x.answer.text} »${x.answer.heat != null ? ' · ' + HEAT[x.answer.heat].toLowerCase() : ''}` : x.answer?.pass ? 'Passé' : '' }),
  },
};

/* fin de partie des jeux sans score (Pose-moi une question, Flirt, 36 questions) */
export function SoftResults({ C, G, L, players, me, nameOf, top, onOpen, onExit, rematch, other, itemOf }) {
  const st = p => L.stats?.[p.id] || {};
  return (
    <div className="room lv">{top}
      <div className="card lv-end fade">
        <span className="lv-kicker">{C.kicker}</span>
        <h2 className="lv-title">{L.title}</h2>
        {L.game === 'q36' && <p className="muted">{L.stats?.stopped != null ? `Vous vous êtes arrêtés à la porte ${(L.stats.doors || 1)}. Vous pourrez reprendre quand vous voudrez.` : `Vous avez ouvert les six portes${L.stats?.short ? ' (mode court)' : ''}. Bravo pour votre sincérité.`}</p>}
        {L.game === 'flirt' && <p className="muted">{L.stats?.skipped ? `${L.stats.skipped} tour${L.stats.skipped > 1 ? 's' : ''} passé${L.stats.skipped > 1 ? 's' : ''}, et c'est très bien ainsi. ` : ''}La suite, c'est à vous de l'écrire.</p>}
        {C.stats(st(players[0])).length > 0 && <div className="lv-stats">{C.stats(st(players[0])).map((_, k) => players.map(p => { const [v, label] = C.stats(st(p))[k]; return <span key={p.id + k}><b>{v}</b><small>{label} · {p.id === me.id ? 'toi' : p.name}</small></span>; }))}</div>}
        <div className="row">
          {G.nextId ? <button className="btn" onClick={() => onOpen(G.nextId)}>{other?.name || 'L\'autre'} veut rejouer</button> : <button className="btn" onClick={rematch}>Rejouer</button>}
          <button className="btn ghost" onClick={onExit}>Autre jeu</button>
        </div>
      </div>
      <div className="card lv-log">
        <h3 className="h3">Votre conversation</h3>
        <ol>{L.results.map(x => { const i = C.item(x, G, itemOf); return <li key={x.r}><span>{i.title}</span><span className="small">{i.text}</span></li>; })}</ol>
      </div>
    </div>
  );
}

/* galerie de fin du Défi photo */
export function Gallery({ L, players }) {
  const all = L.results.flatMap(x => players.filter(p => x.photos?.[p.id]).map(p => ({ r: x.r, p, ph: x.photos[p.id], s: x.stars?.[p.id] })));
  if (!all.length) return null;
  return (
    <div className="card lv-log">
      <h3 className="h3">La galerie</h3>
      <div className="lv-gallery">{all.map(({ r, p, ph, s }) => <figure key={r + p.id}><Photo mid={ph.media} caption={ph.caption} name={p.name} /><figcaption className="small">Défi {r + 1} · {p.name}{s != null ? ` · ${'★'.repeat(Math.round(s))}` : ''}</figcaption></figure>)}</div>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { MODE } from '../../shared/content.js';
import { suggestion, LEVELS } from '../../shared/gen.js';
import { api, burst, useToast, Avatar, Icon, store } from '../lib.jsx';
import { PhotoPicker, Photo } from '../components/Photo.jsx';

/* Jeux à tour de rôle : Action ou vérité, Défi photo, Pose-moi une question, questions perso.
   Chaque tour : celui dont c'est le tour (la « cible ») et celui qui écrit le défi ou la question. */
const REACT = [['love', 'J\'adore', Icon.heart], ['fire', 'Chaud', Icon.flame], ['laugh', 'Trop drôle', Icon.smile], ['wow', 'Waouh', Icon.spark], ['clap', 'Bravo', Icon.star]];
const RX = Object.fromEntries(REACT.map(([k, l, I]) => [k, { l, I }]));
const buzz = ms => { try { navigator.vibrate?.(ms); } catch { /* sans vibration */ } };

export default function Duel({ id, view, me, apply, top, onOpen, onExit }) {
  const toast = useToast();
  const { game: G, players, duel } = view;
  const m = MODE[G.mode], v = duel.variant, hot = !!m.spicy;
  const name = uid => uid === me.id ? 'toi' : players.find(p => p.id === uid)?.name || 'l\'autre';
  const Name = uid => players.find(p => p.id === uid)?.name || 'L\'autre';
  const cur = duel.rounds[duel.rounds.length - 1];
  const past = duel.rounds.filter(r => r.status === 'done');
  const done = G.status === 'done';
  const [busy, setBusy] = useState(false);
  const endRef = useRef(null);
  const seenDone = useRef(past.length);

  // un nouveau tour terminé : petite fête si c'est un match ou une belle réaction
  useEffect(() => {
    if (past.length > seenDone.current) {
      const r = past[past.length - 1];
      const vals = Object.values(r.answers || {});
      if ((v === 'match' && vals.length > 1 && vals.every(x => x === vals[0])) || ['love', 'fire'].includes(r.reaction)) { burst(45); buzz([30, 40, 30]); }
    }
    seenDone.current = past.length;
  }, [past.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [duel.rounds.length, cur?.status]);
  useEffect(() => { if (cur && !done && myMove(cur)) buzz(25); }, [cur?.n, cur?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  function myMove(r) {
    if (!r) return false;
    if (r.status === 'choose') return r.target === me.id;
    if (r.status === 'prompt') return r.asker === me.id;
    if (r.status === 'answer') return v === 'match' ? r.answers?.[me.id] == null : r.target === me.id;
    if (r.status === 'react') return r.asker === me.id;
    return false;
  }
  async function act(body) {
    setBusy(true);
    try { apply(await api(`/games/${id}/turn`, body)); return true; }
    catch (x) { toast(x.message, false); return false; }
    finally { setBusy(false); }
  }
  async function sendPhoto(data, caption) {
    setBusy(true);
    try { apply(await api(`/games/${id}/photo`, { data, caption })); }
    catch (x) { toast(x.message, false); }
    setBusy(false);
  }

  const stats = players.map(p => ({ p, s: duel.stats[p.id] || { done: 0, passes: 0, love: 0 } }));
  const board = (
    <div className="duel-board">
      {v === 'match'
        ? <div className="db-match"><b>{duel.matched}</b><span>accord{duel.matched > 1 ? 's' : ''} sur {duel.count} question{duel.count > 1 ? 's' : ''}</span></div>
        : stats.map(({ p, s }) => (
          <div key={p.id} className={'db-p' + (cur && !done && cur.target === p.id ? ' on' : '')}>
            <Avatar id={p.id} name={p.name} />
            <span><b>{p.id === me.id ? 'Toi' : p.name}</b><small>{s.done} relevé{s.done > 1 ? 's' : ''}{s.passes ? ` · ${s.passes} passé${s.passes > 1 ? 's' : ''}` : ''}</small></span>
          </div>
        ))}
      <span className="db-round">Tour {cur ? cur.n + 1 : 1}</span>
    </div>
  );

  return (
    <div className="room duel-room">{top}
      {board}
      <div className="duel-thread" aria-live="polite">
        {past.length === 0 && !done && <Intro v={v} m={m} />}
        {past.map(r => <RoundCard key={r.n} r={r} v={v} me={me} players={players} Name={Name} />)}
        {done && <End duel={duel} players={players} me={me} v={v} G={G} onReplay={async () => { try { const d = await api(`/games/${id}/rematch`, {}); onOpen(d.id); } catch (x) { toast(x.message, false); } }} onExit={onExit} />}
        <div ref={endRef} />
      </div>
      {!done && cur && (
        <div className="duel-act" key={cur.n + cur.status}>
          <Step r={cur} v={v} me={me} hot={hot} mode={G.mode} players={players} name={name} Name={Name} busy={busy} act={act} sendPhoto={sendPhoto} mine={myMove(cur)} used={duel.rounds.map(x => x.prompt).filter(Boolean)} rel={G.rel} />
          <EndLink onEnd={() => act({ action: 'end' })} />
        </div>
      )}
    </div>
  );
}

function Intro({ v, m }) {
  const steps = {
    av: ['Celui dont c\'est le tour choisit : Action ou Vérité.', 'L\'autre écrit le défi ou la question (ou en tire un au hasard).', 'Vérité : on répond par écrit. Action : on relève le défi et on envoie la photo.', 'Une réaction, et c\'est au tour de l\'autre.'],
    photo: ['L\'un écrit le défi photo de son choix, ou en tire un au hasard.', 'L\'autre prend la photo et l\'envoie.', 'Tu réagis, puis c\'est à toi de relever un défi.'],
    ask: ['L\'un pose la question qu\'il veut, ou en tire une au hasard.', 'L\'autre répond par écrit.', 'Une réaction, puis les rôles s\'inversent.'],
    match: ['L\'un écrit une question et 2 à 4 réponses possibles.', 'Chacun répond en secret.', 'On découvre si vous avez répondu pareil, puis l\'autre pose la question suivante.'],
  }[v];
  return (
    <div className="duel-intro fade">
      <span className="eyebrow">Comment on joue</span>
      <h2 className="h3">{m.t}</h2>
      <ol>{steps.map((s, k) => <li key={k}><span>{k + 1}</span>{s}</li>)}</ol>
    </div>
  );
}

/* un tour terminé, façon conversation */
function RoundCard({ r, v, me, players, Name }) {
  const mineQ = r.asker === me.id;
  if (v === 'match') {
    const vals = players.map(p => r.answers?.[p.id]);
    const same = vals.every(x => x != null && x === vals[0]);
    return (
      <div className={'round-card fade' + (same ? ' match' : '')}>
        <div className="rc-head"><span>Question de {mineQ ? 'toi' : Name(r.asker)}</span>{same ? <span className="badge reco-b">Match !</span> : <span className="badge soft">Pas pareil</span>}</div>
        <p className="rc-q">{r.prompt}</p>
        <div className="rc-opts">{(r.options || []).map((o, k) => {
          const who = players.filter(p => r.answers?.[p.id] === k);
          return <div key={k} className={'rc-opt' + (who.length ? ' picked' : '')}><span>{o}</span><span className="rc-av">{who.map(p => <Avatar key={p.id} id={p.id} name={p.name} />)}</span></div>;
        })}</div>
      </div>
    );
  }
  const R = r.reaction && RX[r.reaction];
  const label = v === 'av' ? (r.choice === 'action' ? 'Action' : 'Vérité') : v === 'photo' ? 'Défi photo' : 'Question';
  return (
    <div className="round-card fade">
      <div className="rc-head"><span className={'chip-k ' + (r.choice || v)}>{label}</span><span>pour {r.target === me.id ? 'toi' : Name(r.target)}</span></div>
      <div className={'bub from ' + (mineQ ? 'me' : 'them')}><small>{mineQ ? 'Toi' : Name(r.asker)}</small>{r.prompt}</div>
      <div className={'bub to ' + (r.target === me.id ? 'me' : 'them')}>
        <small>{r.target === me.id ? 'Toi' : Name(r.target)}</small>
        {r.answer?.pass ? <i className="muted">A passé son tour</i>
          : r.answer?.media ? <Photo mid={r.answer.media} caption={r.answer.caption} own={r.target === me.id} name={Name(r.target)} />
            : r.answer?.text}
      </div>
      {R && <div className={'rc-react ' + r.reaction}><R.I />{R.l}</div>}
    </div>
  );
}

/* ce qu'il faut faire maintenant */
function Step({ r, v, me, hot, mode, players, name, Name, busy, act, sendPhoto, mine, used, rel }) {
  const [text, setText] = useState('');
  const [opts, setOpts] = useState(['', '']);
  const [pass, setPass] = useState(false);
  const kind = v === 'av' ? r.choice : v;
  const isWho = MODE[mode].k === 'who';
  const [level, setLevel] = useState('intime');
  const sug = (lv = level) => (v === 'match' ? suggestion('match', { mode, rel }) : suggestion(kind === 'action' ? 'action' : kind === 'verite' ? 'verite' : kind, { hot, level: hot ? lv : undefined, rel }));
  const fill = x => { if (v === 'match') { setText(x.q); if (!isWho) setOpts(x.o.slice(0, 4).concat(x.o.length < 2 ? [''] : [])); } else setText(x); };
  // jamais deux fois la même idée : ni dans cette partie, ni parmi les dernières idées montrées sur cet appareil
  const three = (lv = level) => {
    const out = [], seen = new Set([...(used || []), ...store.get('nd-ideas', [])]);
    for (let t = 0; t < 60 && out.length < 3; t++) { const x = sug(lv), k = typeof x === 'string' ? x : x.q; if (!seen.has(k)) { seen.add(k); out.push(x); } }
    store.set('nd-ideas', [...store.get('nd-ideas', []), ...out.map(x => (typeof x === 'string' ? x : x.q))].slice(-600));
    return out;
  };
  const [ideas, setIdeas] = useState(() => (r.status === 'prompt' ? three() : []));
  const roll = () => { const n = three(); setIdeas(n); fill(n[0]); };
  const wait = msg => <div className="turn-wait"><span className="typing"><i /><i /><i /></span><p>{msg}</p></div>;

  if (r.status === 'choose') {
    if (!mine) return wait(`${Name(r.target)} hésite : action ou vérité ?`);
    return (
      <div className="turn-box fade">
        <p className="turn-k">C'est ton tour !</p>
        <h2 className="turn-h">Action ou vérité ?</h2>
        <div className="av-pick">
          <button className="av-card action" disabled={busy} onClick={() => act({ action: 'choose', choice: 'action' })}><Icon.flame /><b>Action</b><span>Un défi à relever, preuve en photo</span></button>
          <button className="av-card verite" disabled={busy} onClick={() => act({ action: 'choose', choice: 'verite' })}><Icon.chat /><b>Vérité</b><span>Une question, une réponse sincère</span></button>
        </div>
        <Wheel busy={busy} onPick={c => act({ action: 'choose', choice: c })} />
      </div>
    );
  }
  if (r.status === 'prompt') {
    if (!mine) {
      const what = v === 'av' ? (r.choice === 'action' ? 'un défi' : 'une question') : v === 'photo' ? 'ton défi photo' : 'une question';
      return wait(`${v === 'av' ? `Tu as choisi ${r.choice === 'action' ? 'Action' : 'Vérité'}. ` : ''}${Name(r.asker)} t'écrit ${what}…`);
    }
    const head = v === 'av' ? <>{Name(r.target)} a choisi <b className={'chip-k ' + r.choice}>{r.choice === 'action' ? 'Action' : 'Vérité'}</b></>
      : v === 'photo' ? <>Quelle photo veux-tu de {Name(r.target)}&nbsp;?</>
      : v === 'match' ? <>Pose ta question, {players.length > 2 ? 'tout le monde' : Name(r.target)} répondra en secret</>
      : <>Pose ta question à {Name(r.target)}</>;
    const ph = v === 'av' ? (r.choice === 'action' ? 'Ex : envoie une photo de ta plus belle grimace' : 'Ex : quel est ton plus grand rêve ?') : v === 'photo' ? 'Ex : ton plus beau sourire, là maintenant' : v === 'match' ? 'Ex : plutôt plage ou montagne ?' : hot ? 'Ex : qu\'est-ce qui te fait craquer chez moi ?' : 'Ex : quel est ton souvenir préféré de nous deux ?';
    const ok = text.trim().length >= 2 && (v !== 'match' || isWho || opts.filter(o => o.trim()).length >= 2);
    return (
      <form className="turn-box fade" onSubmit={e => { e.preventDefault(); if (ok) act({ action: 'prompt', text: text.trim(), options: v === 'match' && !isWho ? opts.map(o => o.trim()).filter(Boolean) : undefined }); }}>
        <p className="turn-k">À toi d'écrire</p>
        <h2 className="turn-h sm">{head}</h2>
        <div className="write-row">
          <textarea className="field" rows={2} maxLength={300} value={text} onChange={e => setText(e.target.value)} placeholder={ph} aria-label="Ton texte" autoFocus />
          <button type="button" className="dice" onClick={roll} aria-label="Une idée au hasard" title="Une idée au hasard"><Icon.dice /><span>Au hasard</span></button>
        </div>
        <div className="ideas" aria-label="Idées">
          {hot && <div className="levels" role="group" aria-label="Intensité">{LEVELS.map(([k, l]) => <button type="button" key={k} aria-pressed={level === k} className={'lvl ' + k} onClick={() => { setLevel(k); setIdeas(three(k)); }}>{l}</button>)}</div>}
          <span className="ideas-t">Écris ta propre question, ou touche une idée</span>
          {ideas.map((x, k) => { const t = typeof x === 'string' ? x : x.q; return <button type="button" key={k} className={'idea' + (text === t ? ' on' : '')} onClick={() => fill(x)}>{t}</button>; })}
        </div>
        <p className="next-hint"><Icon.chev />{v === 'av' ? (r.choice === 'action' ? `${Name(r.target)} devra relever ce défi et t'envoyer la photo comme preuve.` : `${Name(r.target)} devra te répondre par écrit, sincèrement.`) : v === 'photo' ? `${Name(r.target)} devra prendre cette photo et te l'envoyer.` : v === 'match' ? 'Vous répondrez chacun en secret, puis vous verrez si c\'est un match.' : `${Name(r.target)} te répondra par écrit.`}</p>
        {v === 'match' && !isWho && (
          <div className="opt-edit">
            <p className="lbl">Les réponses possibles</p>
            {opts.map((o, k) => (
              <div key={k} className="opt-line">
                <input className="field" maxLength={80} value={o} placeholder={`Réponse ${k + 1}`} onChange={e => setOpts(a => a.map((x, j) => j === k ? e.target.value : x))} />
                {opts.length > 2 && <button type="button" className="icon-btn" aria-label="Retirer" onClick={() => setOpts(a => a.filter((_, j) => j !== k))}><Icon.x /></button>}
              </div>
            ))}
            {opts.length < 4 && <button type="button" className="link sm" onClick={() => setOpts(a => [...a, ''])}><Icon.plus /> Ajouter une réponse</button>}
          </div>
        )}
        {v === 'match' && isWho && <p className="small">Les réponses seront vos prénoms : {players.map(p => p.name).join(', ')}.</p>}
        <button className="btn full" disabled={!ok || busy}>{busy ? 'Envoi…' : v === 'av' && r.choice === 'action' ? 'Donner ce défi' : v === 'photo' ? 'Lancer ce défi photo' : 'Envoyer la question'}</button>
      </form>
    );
  }
  if (r.status === 'answer') {
    if (v === 'match') {
      if (!mine) return <div className="turn-box"><p className="rc-q">{r.prompt}</p>{wait(`Ta réponse est enregistrée. On attend ${players.filter(p => r.answered?.includes(p.id) === false && p.id !== me.id).map(p => p.name).join(', ') || 'les autres'}…`)}</div>;
      return (
        <div className="turn-box fade">
          <p className="turn-k">Question de {name(r.asker)}</p>
          <h2 className="turn-h sm">{r.prompt}</h2>
          <div className="opts">{(r.options || []).map((o, k) => <button key={k} className="opt" disabled={busy} onClick={() => act({ action: 'answer', option: k })}>{o}</button>)}</div>
          <p className="small">Réponds en secret : vous découvrirez ensemble si c'est un match.</p>
        </div>
      );
    }
    if (!mine) return <div className="turn-box"><p className="rc-q">« {r.prompt} »</p>{wait(v === 'photo' || r.choice === 'action' ? `${Name(r.target)} relève ton défi…` : `${Name(r.target)} écrit sa réponse…`)}</div>;
    const photo = v === 'photo' || r.choice === 'action';
    return (
      <div className="turn-box fade">
        <p className="turn-k">{v === 'av' ? (r.choice === 'action' ? 'Ton défi' : 'Ta vérité') : v === 'photo' ? 'Ton défi photo' : 'Ta question'} de {Name(r.asker)}</p>
        <h2 className="turn-h sm">« {r.prompt} »</h2>
        {photo ? <PhotoPicker busy={busy} onSend={sendPhoto} />
          : <form onSubmit={e => { e.preventDefault(); if (text.trim()) act({ action: 'answer', text: text.trim() }); }}>
            <textarea className="field" rows={3} maxLength={600} value={text} onChange={e => setText(e.target.value)} placeholder="Ta réponse, en toute sincérité…" aria-label="Ta réponse" autoFocus />
            <button className="btn full" style={{ marginTop: 10 }} disabled={!text.trim() || busy}>{busy ? 'Envoi…' : 'Envoyer ma réponse'}</button>
          </form>}
        <button type="button" className={'link sm pass' + (pass ? ' armed' : '')} disabled={busy} onClick={() => { if (pass) act({ action: 'answer', pass: true }); else { setPass(true); setTimeout(() => setPass(false), 3000); } }}>{pass ? 'Sûr ? Touche encore pour passer ton tour' : 'Je passe mon tour'}</button>
      </div>
    );
  }
  if (r.status === 'react') {
    if (!mine) return wait(`${Name(r.asker)} découvre ta réponse…`);
    return (
      <div className="turn-box fade">
        <p className="turn-k">{r.answer?.pass ? `${Name(r.target)} a passé son tour` : `La réponse de ${Name(r.target)}`}</p>
        {!r.answer?.pass && (r.answer?.media ? <Photo mid={r.answer.media} caption={r.answer.caption} name={Name(r.target)} /> : <p className="answer-big">{r.answer?.text}</p>)}
        <p className="lbl">Ta réaction</p>
        <div className="react-row">{REACT.map(([k, l, I]) => <button key={k} className={'react-b ' + k} disabled={busy} onClick={() => act({ action: 'react', reaction: k })}><I /><span>{l}</span></button>)}</div>
        <button className="btn ghost full" style={{ marginTop: 10 }} disabled={busy} onClick={() => act({ action: 'react' })}>Continuer sans réagir</button>
      </div>
    );
  }
  return null;
}

/* « La roue décide » : elle tourne, ralentit et tombe sur Action ou Vérité */
function Wheel({ busy, onPick }) {
  const [spin, setSpin] = useState(null); // { deg, pick }
  function go() {
    if (spin || busy) return;
    const pick = Math.random() < .5 ? 'action' : 'verite';
    // la roue : Vérité à droite (0° à 180°), Action à gauche (180° à 360°) ; on vise le milieu d'une moitié, jamais la frontière
    const land = (pick === 'action' ? 270 : 90) + (Math.random() * 120 - 60);
    setSpin({ deg: 360 * 5 + land, pick });
    buzz(15);
    setTimeout(() => { buzz([20, 30, 20]); onPick(pick); }, 2300);
  }
  return (
    <div className="wheel-zone">
      <div className="wheel-wrap" aria-hidden="true">
        <span className="wheel-needle" />
        <div className="wheel" style={spin ? { transform: `rotate(${-spin.deg}deg)` } : undefined}>
          <span className="w-a">Action</span><span className="w-v">Vérité</span>
        </div>
      </div>
      <button type="button" className="btn ghost full" disabled={busy || !!spin} onClick={go}>
        <Icon.dice />{spin ? `La roue a choisi : ${spin.pick === 'action' ? 'Action' : 'Vérité'} !` : 'Je n\'arrive pas à choisir : la roue décide'}
      </button>
    </div>
  );
}

function EndLink({ onEnd }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 3000); return () => clearTimeout(t); }, [armed]);
  return <button className={'link sm end-link' + (armed ? ' armed' : '')} onClick={() => (armed ? onEnd() : setArmed(true))}>{armed ? 'Sûr ? Touche encore pour terminer' : 'Terminer la partie'}</button>;
}

function End({ duel, players, me, v, onReplay, onExit, G }) {
  const fired = useRef(false);
  useEffect(() => { if (!fired.current) { fired.current = true; burst(60); } }, []);
  const best = [...players].sort((a, b) => (duel.stats[b.id]?.done || 0) - (duel.stats[a.id]?.done || 0))[0];
  return (
    <div className="endcard fade won">
      <span className="eyebrow">Partie terminée</span>
      {v === 'match'
        ? <><h2 className="h2">{duel.matched} accord{duel.matched > 1 ? 's' : ''} sur {duel.count}</h2><p className="muted">{duel.count ? (duel.matched / duel.count >= .7 ? 'Vous pensez souvent pareil. Belle complicité !' : 'Des différences qui donnent de quoi parler.') : 'Aucune question jouée.'}</p></>
        : <><h2 className="h2">{duel.count} tour{duel.count > 1 ? 's' : ''} joué{duel.count > 1 ? 's' : ''}</h2>
          <div className="end-stats">{players.map(p => { const s = duel.stats[p.id] || {}; return <div key={p.id}><Avatar id={p.id} name={p.name} /><b>{p.id === me.id ? 'Toi' : p.name}</b><span>{s.done || 0} relevé{(s.done || 0) > 1 ? 's' : ''} · {s.passes || 0} passé{(s.passes || 0) > 1 ? 's' : ''} · {s.love || 0} réaction{(s.love || 0) > 1 ? 's' : ''}</span></div>; })}</div>
          {best && (duel.stats[best.id]?.done || 0) > 0 && <p className="muted"><Icon.trophy /> {best.id === me.id ? 'Tu as' : best.name + ' a'} relevé le plus de défis.</p>}</>}
      <div className="row" style={{ marginTop: 14, justifyContent: 'center' }}>
        <button className="btn" onClick={onReplay}>{G.nextId ? 'Rejoindre la revanche' : 'Rejouer, l\'autre commence'}</button>
        <button className="btn ghost" onClick={onExit}>Autres jeux</button>
      </div>
    </div>
  );
}

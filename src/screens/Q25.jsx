import { useEffect, useMemo, useRef, useState } from 'react';
import { api, burst, useToast, Avatar } from '../lib.jsx';

// « 25 questions », façon messagerie : l'un choisit un mot, l'autre le devine en 25 questions oui/non.
const WORDS = {
  Animaux: ['girafe', 'pingouin', 'dauphin', 'papillon', 'chat', 'éléphant', 'perroquet', 'tortue'],
  Objets: ['parapluie', 'guitare', 'miroir', 'bougie', 'téléphone', 'valise', 'lunettes', 'oreiller'],
  Nourriture: ['mangue', 'pizza', 'chocolat', 'griot', 'ananas', 'crêpe', 'café', 'glace'],
  Lieux: ['plage', 'cinéma', 'aéroport', 'montagne', 'Paris', 'cuisine', 'bibliothèque', 'église'],
  'À deux': ['premier baiser', 'bague', 'lune de miel', 'slow', 'lettre d\'amour', 'rendez-vous', 'câlin', 'bouquet'],
  Métiers: ['pilote', 'médecin', 'chanteur', 'boulanger', 'pompier', 'professeur', 'astronaute', 'photographe'],
};
const STARTERS = ['Est-ce vivant ?', 'Est-ce un objet ?', 'Peut-on le manger ?', 'Est-ce plus grand qu\'une voiture ?', 'Est-ce qu\'on en a chez nous ?'];
const ANS = { oui: ['Oui', 'yes'], non: ['Non', 'no'], parfois: ['Parfois', 'maybe'], 'sais-pas': ['Je ne sais pas', 'unk'], correct: ['C\'est ça !', 'yes'], faux: ['Raté', 'no'] };

export default function Q25({ id, view, me, apply, top, onOpen, onExit }) {
  const toast = useToast();
  const { game: G, players, q25 } = view;
  const setterId = G.setter || G.host;          // celui ou celle qui fait deviner (choisit le mot)
  const chooser = setterId === me.id;
  const other = players.find(p => p.id !== me.id);
  const host = players.find(p => p.id === setterId);
  const [text, setText] = useState('');
  const [guessMode, setGuessMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [word, setWord] = useState('');
  const [cat, setCat] = useState('Animaux');
  const [hide, setHide] = useState(false);
  const endRef = useRef(null);
  const cheered = useRef(false);
  const pending = q25.moves.find(m => !m.answer);
  const left = q25.max - q25.used;
  const done = G.status === 'done';
  const won = done && q25.result === 'guesser';

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [q25.moves.length, pending?.id, done]);
  useEffect(() => { if (done && !cheered.current) { cheered.current = true; if ((won && !chooser) || (!won && chooser)) burst(80); } }, [done, won, chooser]);

  async function call(path, body) {
    setBusy(true);
    try { apply(await api(`/games/${id}/${path}`, body)); return true; }
    catch (x) { toast(x.message, false); return false; }
    finally { setBusy(false); }
  }
  async function send(e) {
    e?.preventDefault();
    const t = text.trim(); if (!t) return;
    if (await call('ask', { text: t, guess: guessMode })) { setText(''); setGuessMode(false); }
  }
  async function rematch() {
    try { const d = await api(`/games/${id}/rematch`, {}); onOpen(d.id); } catch (x) { toast(x.message, false); }
  }
  const random = () => { const all = Object.values(WORDS).flat(); setWord(all[Math.floor(Math.random() * all.length)]); };
  const dots = useMemo(() => Array.from({ length: q25.max }, (_, k) => k < q25.used ? (q25.moves[k]?.answer === 'correct' ? 'win' : 'on') : ''), [q25]);

  /* ----- le mot n'est pas encore choisi ----- */
  if (!q25.secretSet) {
    if (!chooser) return (
      <div className="room">{top}
        <div className="q25-wait card fade">
          <Avatar id={host?.id} name={host?.name} size="lg" />
          <h2 className="h2">{host?.name} choisit un mot…</h2>
          <p className="muted">Dès que c'est fait, tu pourras poser tes questions. Tu as 25 questions en oui ou non pour le trouver.</p>
          <div className="typing"><i /><i /><i /></div>
          <div className="role-swap">
            <span className="small">Tu préfères faire deviner ?</span>
            <button type="button" className="btn ghost sm" disabled={busy} onClick={() => call('setter', { me: true })}>C'est moi qui choisis le mot</button>
          </div>
        </div>
      </div>
    );
    return (
      <div className="room">{top}
        <form className="card fade" onSubmit={async e => { e.preventDefault(); if (word.trim().length >= 2) await call('secret', { word: word.trim() }); }}>
          <span className="eyebrow">C'est toi qui fais deviner</span>
          <h2 className="h2">Quel est ton mot secret&nbsp;?</h2>
          <p className="muted" style={{ marginTop: 6 }}>Écris le mot de ton choix, ou choisis-en un dans la liste. {other ? other.name : 'L\'autre'} ne le verra pas : il ou elle aura 25 questions pour le trouver, et tu répondras par oui ou non.</p>
          <label className="lbl" htmlFor="w">Écris ton mot</label>
          <div className="join" style={{ marginTop: 0 }}>
            <input id="w" className="field" maxLength={40} value={word} onChange={e => setWord(e.target.value)} placeholder="Ex : girafe" autoComplete="off" />
            <button type="button" className="btn ghost" onClick={random}>Au hasard</button>
          </div>
          <p className="lbl">Ou choisis-en un</p>
          <div className="chips" role="group" aria-label="Catégories">{Object.keys(WORDS).map(c => <button type="button" key={c} className="chip" aria-pressed={cat === c} onClick={() => setCat(c)}>{c}</button>)}</div>
          <div className="word-grid">{WORDS[cat].map(w => <button type="button" key={w} className={'word' + (word === w ? ' sel' : '')} onClick={() => setWord(w)}>{w}</button>)}</div>
          <button className="btn full" style={{ marginTop: 18 }} disabled={busy || word.trim().length < 2}>{busy ? 'Un instant…' : word.trim().length >= 2 ? `Valider « ${word.trim()} »` : 'Valider ce mot'}</button>
          {other && <button type="button" className="link sm role-pass" disabled={busy} onClick={() => call('setter', {})}>Laisser {other.name} choisir le mot</button>}
        </form>
      </div>
    );
  }

  /* ----- la partie ----- */
  const bubbleSide = m => (m.by === me.id ? 'me' : 'them');
  return (
    <div className="room chat-room">{top}
      <div className="q25-head">
        <div className="counter" style={{ '--p': (q25.used / q25.max) * 100 }}><span><b>{left}</b>restantes</span></div>
        <div className="q25-info">
          {chooser
            ? <><span className="muted">Ton mot secret</span><button className="secret" onClick={() => setHide(h => !h)} aria-label={hide ? 'Afficher le mot' : 'Cacher le mot'}>{hide ? '••••••' : q25.secret}</button></>
            : <><span className="muted">Le mot de {host?.name}</span><b className="h3">{done ? q25.secret : 'À toi de deviner'}</b></>}
          <div className="qdots" aria-hidden="true">{dots.map((d, k) => <i key={k} className={d} />)}</div>
        </div>
      </div>

      <div className="thread" aria-live="polite">
        <div className="sys">{chooser ? `${other?.name || 'L\'autre'} va poser ses questions. Réponds honnêtement !` : `${host?.name} a choisi un mot. Pose ta première question !`}</div>
        {q25.moves.map((m, k) => (
          <div key={m.id} className={'msg ' + bubbleSide(m)}>
            <div className={'bubble' + (m.kind === 'guess' ? ' guess' : '')}>
              {m.kind === 'guess' && <span className="bubble-tag">Proposition</span>}
              {m.text}
              <span className="num">{k + 1}</span>
            </div>
            {m.answer && <div className={'reply ' + ANS[m.answer][1]}>{ANS[m.answer][0]}</div>}
          </div>
        ))}
        {pending && !chooser && <div className="msg them"><div className="typing bubble-typing"><i /><i /><i /></div></div>}
        {done && (
          <div className={'endcard fade ' + (won ? 'won' : 'lost')}>
            <span className="eyebrow">{won ? 'Trouvé !' : 'Partie terminée'}</span>
            <h2 className="h2">{won ? `${chooser ? other?.name : 'Tu as'} trouvé en ${q25.used} question${q25.used > 1 ? 's' : ''}` : `Le mot n'a pas été trouvé`}</h2>
            <p className="muted">Le mot était <b className="word-reveal">{q25.secret}</b></p>
            <div className="row" style={{ marginTop: 14 }}>
              <button className="btn" onClick={rematch}>{q25.nextId ? 'Rejoindre la revanche' : 'Revanche, rôles inversés'}</button>
              <button className="btn ghost" onClick={onExit}>Retour</button>
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {!done && (chooser ? (
        <div className="composer">
          {pending ? <>
            <p className="ask-preview"><b>{other?.name} {pending.kind === 'guess' ? 'propose' : 'demande'} :</b> {pending.text}</p>
            <div className={'answer-bar' + (pending.kind === 'guess' ? ' two' : '')}>
              {(pending.kind === 'guess' ? ['correct', 'faux'] : ['oui', 'non', 'parfois', 'sais-pas']).map(a => (
                <button key={a} className={'ans-btn ' + ANS[a][1]} disabled={busy} onClick={() => call('reply', { moveId: pending.id, answer: a })}>{ANS[a][0]}</button>
              ))}
            </div>
          </> : <p className="waiting"><span className="typing"><i /><i /><i /></span>{other?.name} réfléchit à sa prochaine question…</p>}
        </div>
      ) : (
        <div className="composer">
          {!q25.moves.length && <div className="chips starters">{STARTERS.map(s => <button key={s} className="chip" onClick={() => setText(s)}>{s}</button>)}</div>}
          <div className="mode-switch" role="group" aria-label="Type de message">
            <button aria-pressed={!guessMode} onClick={() => setGuessMode(false)}>Poser une question</button>
            <button aria-pressed={guessMode} onClick={() => setGuessMode(true)}>Proposer le mot</button>
          </div>
          <form className="send" onSubmit={send}>
            <label htmlFor="msg" className="sr">{guessMode ? 'Ta proposition' : 'Ta question'}</label>
            <input id="msg" className="field" maxLength={140} autoComplete="off" value={text} onChange={e => setText(e.target.value)} disabled={!!pending || busy}
              placeholder={pending ? `${host?.name} réfléchit…` : guessMode ? 'Je pense que c\'est…' : 'Pose une question en oui ou non'} />
            <button className="send-btn" disabled={!text.trim() || !!pending || busy} aria-label="Envoyer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12l16-8-6 16-2.5-6.5z" fill="currentColor" /></svg></button>
          </form>
          <button className="link sm giveup" onClick={() => { if (confirmGiveUp()) call('give-up', {}); }}>Je donne ma langue au chat</button>
        </div>
      ))}
    </div>
  );
}

// petite confirmation sans boîte de dialogue du navigateur : deuxième clic dans les 3 secondes
let armed = 0;
function confirmGiveUp() { const now = Date.now(); if (now - armed < 3000) return true; armed = now; document.querySelector('.giveup')?.classList.add('armed'); setTimeout(() => document.querySelector('.giveup')?.classList.remove('armed'), 3000); return false; }

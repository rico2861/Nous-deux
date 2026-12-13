import { useEffect, useMemo, useRef, useState } from 'react';
import { Outcome, HeadToHead } from '../components/Social.jsx';
import { api, burst, useToast, Avatar, store } from '../lib.jsx';

// « 25 questions », façon messagerie : l'un choisit un mot, l'autre le devine en 25 questions oui/non.
const WORDS = {
  Animaux: ['girafe', 'pingouin', 'dauphin', 'papillon', 'chat', 'éléphant', 'perroquet', 'tortue', 'kangourou', 'abeille', 'requin', 'hibou', 'cheval', 'coq', 'escargot', 'lion'],
  Objets: ['parapluie', 'guitare', 'miroir', 'bougie', 'téléphone', 'valise', 'lunettes', 'oreiller', 'clé', 'montre', 'brosse à dents', 'ventilateur', 'casque', 'bague', 'parfum', 'chaise'],
  Nourriture: ['mangue', 'pizza', 'chocolat', 'griot', 'ananas', 'crêpe', 'café', 'glace', 'banane pesée', 'pikliz', 'popcorn', 'avocat', 'pain', 'soupe joumou', 'fromage', 'noix de coco'],
  Lieux: ['plage', 'cinéma', 'aéroport', 'montagne', 'Paris', 'cuisine', 'bibliothèque', 'église', 'hôpital', 'Labadee', 'école', 'marché', 'piscine', 'Lune', 'stade', 'boulangerie'],
  'À deux': ['premier baiser', 'bague', 'lune de miel', 'slow', 'lettre d\'amour', 'rendez-vous', 'câlin', 'bouquet', 'Saint-Valentin', 'mariage', 'selfie', 'jalousie', 'pique-nique', 'surnom', 'clin d\'œil', 'coup de foudre'],
  Métiers: ['pilote', 'médecin', 'chanteur', 'boulanger', 'pompier', 'professeur', 'astronaute', 'photographe', 'coiffeur', 'policier', 'cuisinier', 'footballeur', 'avocat', 'DJ', 'infirmier', 'mécanicien'],
  Nature: ['soleil', 'arc-en-ciel', 'volcan', 'cocotier', 'pluie', 'étoile', 'cascade', 'neige', 'rose', 'océan', 'orage', 'désert', 'vent', 'nuage', 'forêt', 'lune'],
};
// Suggestions de questions qui s'adaptent à ce qu'on sait déjà
const TREE = {
  start: ['Est-ce vivant ?', 'Est-ce un objet ?', 'Est-ce qu\'on peut le manger ?', 'Est-ce un lieu ?', 'Est-ce plus grand qu\'une voiture ?'],
  vivant: ['Est-ce un animal ?', 'Est-ce une personne ou un métier ?', 'Est-ce que ça vit dans l\'eau ?', 'Est-ce que ça peut voler ?', 'Est-ce plus grand qu\'un chien ?', 'Peut-on l\'avoir à la maison ?', 'Est-ce une plante ?'],
  manger: ['Est-ce sucré ?', 'Est-ce un fruit ?', 'Est-ce un plat haïtien ?', 'Est-ce que ça se mange chaud ?', 'Est-ce qu\'on en mange au petit-déjeuner ?', 'Est-ce que ça se boit ?'],
  objet: ['Est-ce électronique ?', 'Est-ce plus petit qu\'une main ?', 'Est-ce qu\'on l\'utilise tous les jours ?', 'Est-ce qu\'on le porte sur soi ?', 'Est-ce dans la cuisine ?', 'Est-ce que ça fait du bruit ?'],
  lieu: ['Est-ce en Haïti ?', 'Est-ce à l\'extérieur ?', 'Est-ce une ville ?', 'Est-ce qu\'on y va en vacances ?', 'Est-ce romantique ?', 'Est-ce qu\'on y travaille ?'],
  general: ['Est-ce que j\'en ai chez moi ?', 'Est-ce lié à nous deux ?', 'Est-ce que ça coûte cher ?', 'Est-ce de couleur vive ?', 'Est-ce que tout le monde connaît ?', 'Est-ce qu\'on le voit tous les jours ?'],
};
const nrm = t => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z ]/g, '');
function smartSuggestions(moves) {
  const asked = new Set(moves.map(m => nrm(m.text)));
  const yes = k => moves.some(m => m.kind === 'question' && ['oui', 'chaud'].includes(m.answer) && nrm(m.text).includes(k));
  const branch = yes('vivant') ? TREE.vivant : yes('manger') || yes('boit') ? TREE.manger : yes('objet') ? TREE.objet : yes('lieu') ? TREE.lieu : moves.length >= 4 ? TREE.general : TREE.start;
  return [...branch, ...TREE.general].filter(q => !asked.has(nrm(q))).slice(0, 4);
}
const ANS = { oui: ['Oui', 'yes'], non: ['Non', 'no'], parfois: ['Parfois', 'maybe'], chaud: ['Tu chauffes !', 'hot'], 'sais-pas': ['Je ne sais pas', 'unk'], correct: ['C\'est ça !', 'yes'], faux: ['Raté', 'no'] };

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
  const [quick, setQuick] = useState(false);
  const [announce, setAnnounce] = useState(null);
  const [hintText, setHintText] = useState('');
  const endRef = useRef(null);
  const cheered = useRef(false);
  const pending = q25.moves.find(m => !m.answer);
  const left = q25.max - q25.used;
  const done = G.status === 'done';
  const won = done && q25.result === 'guesser';

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [q25.moves.length, pending?.id, done]);
  const [oc, setOc] = useState(false);
  useEffect(() => { if (done && !cheered.current) { cheered.current = true; if ((won && !chooser) || (!won && chooser)) burst(80); if (!store.get('nd-oc-' + id, false)) setOc(true); } }, [done, won, chooser]); // eslint-disable-line react-hooks/exhaustive-deps
  const iWon = (won && !chooser) || (!won && chooser);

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
        <form className="card fade" onSubmit={async e => { e.preventDefault(); if (word.trim().length >= 2) await call('secret', { word: word.trim(), quick, cat: announce }); }}>
          <span className="eyebrow">C'est toi qui fais deviner</span>
          <h2 className="h2">Quel est ton mot secret&nbsp;?</h2>
          <p className="muted" style={{ marginTop: 6 }}>Écris le mot de ton choix, ou choisis-en un dans la liste. {other ? other.name : 'L\'autre'} ne le verra pas : il ou elle aura {quick ? 10 : 25} questions pour le trouver, et tu répondras par oui ou non.</p>
          <label className="lbl" htmlFor="w">Écris ton mot</label>
          <div className="join" style={{ marginTop: 0 }}>
            <input id="w" className="field" maxLength={40} value={word} onChange={e => setWord(e.target.value)} placeholder="Ex : girafe" autoComplete="off" />
            <button type="button" className="btn ghost" onClick={random}>Au hasard</button>
          </div>
          <p className="lbl">Ou choisis-en un</p>
          <div className="chips" role="group" aria-label="Catégories">{Object.keys(WORDS).map(c => <button type="button" key={c} className="chip" aria-pressed={cat === c} onClick={() => setCat(c)}>{c}</button>)}</div>
          <div className="word-grid">{WORDS[cat].map(w => <button type="button" key={w} className={'word' + (word === w ? ' sel' : '')} onClick={() => setWord(w)}>{w}</button>)}</div>
          <p className="lbl">Le mode</p>
          <div className="chips" role="group" aria-label="Mode">
            <button type="button" className="chip" aria-pressed={!quick} onClick={() => setQuick(false)}>Classique · 25 questions</button>
            <button type="button" className="chip" aria-pressed={quick} onClick={() => setQuick(true)}>⚡ Rapide · 10 questions</button>
          </div>
          <p className="lbl">Annoncer une catégorie ? (facultatif)</p>
          <div className="chips" role="group" aria-label="Catégorie annoncée">{(q25.cats || []).map(c => <button type="button" key={c} className="chip" aria-pressed={announce === c} onClick={() => setAnnounce(a => (a === c ? null : c))}>{c}</button>)}</div>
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
      {oc && <Outcome kind={iWon ? 'win' : 'lose'} title={iWon ? 'Gagné !' : 'Perdu'} sub={won ? `Le mot « ${q25.secret} » a été trouvé en ${q25.used} questions.` : `Le mot « ${q25.secret} » n'a pas été trouvé.`} onClose={() => { setOc(false); store.set('nd-oc-' + id, true); }} />}
      <div className="q25-head">
        <div className={'counter' + (left <= 5 && !done ? ' low' : '')} style={{ '--p': (q25.used / q25.max) * 100 }}><span><b>{left}</b>restantes</span></div>
        <div className="q25-info">
          {chooser
            ? <><span className="muted">Ton mot secret</span><button className="secret" onClick={() => setHide(h => !h)} aria-label={hide ? 'Afficher le mot' : 'Cacher le mot'}>{hide ? '••••••' : q25.secret}</button></>
            : <><span className="muted">Le mot de {host?.name}</span><b className="h3">{done ? q25.secret : 'À toi de deviner'}</b></>}
          <div className="qdots" aria-hidden="true">{dots.map((d, k) => <i key={k} className={d} />)}</div>
        </div>
        {q25.series && q25.series.some(x => x.wins) && (
          <div className="series" title="Vos victoires à 25 questions">{q25.series.map((x, k) => <span key={x.id}>{k > 0 && <em>–</em>}<b>{x.wins}</b><small>{x.id === me.id ? 'Toi' : x.name}</small></span>)}</div>
        )}
      </div>
      {(q25.cat || q25.hint) && <div className="q25-extra">{q25.cat && <span className="chip">Catégorie : {q25.cat}</span>}{q25.hint?.text && <span className="chip on">💡 Indice : {q25.hint.text}</span>}{q25.hint && !q25.hint.text && <span className="chip">💡 Indice demandé…</span>}</div>}
      {chooser && !done && q25.hint && !q25.hint.text && (
        <form className="send" onSubmit={async e => { e.preventDefault(); if (hintText.trim().length >= 2 && (await call('clue', { text: hintText.trim() }))) setHintText(''); }}>
          <input className="field" maxLength={80} value={hintText} onChange={e => setHintText(e.target.value)} placeholder={`${other?.name || 'L\'autre'} demande un indice : écris-le (sans le mot)`} aria-label="Ton indice" />
          <button className="btn" disabled={busy || hintText.trim().length < 2}>Envoyer</button>
        </form>
      )}
      {done && players.length === 2 && <HeadToHead id={id} me={me} players={players} />}
      {!done && left <= 5 && left > 0 && <p className={'low-warn' + (left <= 2 ? ' crit' : '')}>{left === 1 ? 'Dernière question ! Propose le mot.' : `Plus que ${left} questions !`}</p>}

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
              {(pending.kind === 'guess' ? ['correct', 'faux'] : ['oui', 'non', 'chaud', 'parfois', 'sais-pas']).map(a => (
                <button key={a} className={'ans-btn ' + ANS[a][1]} disabled={busy} onClick={() => call('reply', { moveId: pending.id, answer: a })}>{ANS[a][0]}</button>
              ))}
            </div>
          </> : <p className="waiting"><span className="typing"><i /><i /><i /></span>{other?.name} réfléchit à sa prochaine question…</p>}
        </div>
      ) : (
        <div className="composer">
          {!pending && !guessMode && <div className="chips starters" aria-label="Idées de questions">{smartSuggestions(q25.moves).map(s => <button key={s} type="button" className="chip" onClick={() => setText(s)}>{s}</button>)}</div>}
          {q25.moves.some(m => m.answer && m.kind === 'question') && <Known moves={q25.moves} />}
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
          {!q25.hint && left > q25.hintCost && <button className="link sm" style={{ display: 'block', margin: '4px auto' }} disabled={busy} onClick={() => call('clue', {})}>💡 Demander un indice (coûte {q25.hintCost} questions)</button>}
          <button className="link sm giveup" onClick={() => { if (confirmGiveUp()) call('give-up', {}); }}>Je donne ma langue au chat</button>
        </div>
      ))}
    </div>
  );
}

// « Ce que tu sais » : les réponses oui / non, rangées pour réfléchir
function Known({ moves }) {
  const [open, setOpen] = useState(false);
  const yes = moves.filter(m => m.kind === 'question' && ['oui', 'chaud', 'parfois'].includes(m.answer));
  const no = moves.filter(m => m.kind === 'question' && m.answer === 'non');
  return (
    <div className="known">
      <button type="button" className="known-t" aria-expanded={open} onClick={() => setOpen(o => !o)}>Ce que tu sais <span>{yes.length} oui · {no.length} non</span></button>
      {open && <div className="known-b fade">
        <div><b className="k-yes">Oui</b>{yes.length ? yes.map(m => <span key={m.id}>{m.text}{m.answer === 'chaud' ? ' (tu chauffes)' : m.answer === 'parfois' ? ' (parfois)' : ''}</span>) : <i>Rien encore</i>}</div>
        <div><b className="k-no">Non</b>{no.length ? no.map(m => <span key={m.id}>{m.text}</span>) : <i>Rien encore</i>}</div>
      </div>}
    </div>
  );
}

// petite confirmation sans boîte de dialogue du navigateur : deuxième clic dans les 3 secondes
let armed = 0;
function confirmGiveUp() { const now = Date.now(); if (now - armed < 3000) return true; armed = now; document.querySelector('.giveup')?.classList.add('armed'); setTimeout(() => document.querySelector('.giveup')?.classList.remove('armed'), 3000); return false; }

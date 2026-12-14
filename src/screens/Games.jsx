import { track } from '../components/Social.jsx';
import { useEffect, useMemo, useState } from 'react';
import { MODES, MODE, isAdult } from '../../shared/content.js';
import { FAMILIES, GAME_FAMILY, GAME_INFO } from '../../shared/profile.js';
import { generate, suggestion } from '../../shared/gen.js';
import { api, artOf, META, useToast, Icon, usePages, Pager, GameIcon, fold } from '../lib.jsx';
import { GameArt, HAS_ART } from '../art.jsx';
import { PageHeader, EmptyState } from '../components/ui.jsx';
import Rules from '../components/Rules.jsx';
import AgeGate from '../components/AgeGate.jsx';
import Modal from '../components/Modal.jsx';
import InviteFlow from '../components/Invite.jsx';
import { Launch } from './Find.jsx';

// catégories : grandes familles de jeux, plus « Multijoueur » (3 à 6 joueurs) et « Tendance »
const famOf = id => GAME_FAMILY[id] || (isAdult(id) ? 'hot' : 'couple');
const MONEY = ['tttx', 'domino', 'rpsx', 'dames', 'othello', 'memory', 'quiz'];
const FAST = ['rpsx', 'rps', 'ttt', 'tot', 'memory', 'quiz', 'c4', 'hang', 'guessnum', 'emoji', 'who'];
const STRAT = ['tttx', 'domino', 'dames', 'othello', 'c4', 'riddle'];
const CARDS = ['domino', 'memory'];
const CATS = ['Tous', 'Populaires', 'Avec mises', 'Traditionnels', 'Rapides', 'Stratégie', 'Cartes et dominos', 'Multijoueur', 'Gratuits', 'Tendance', ...Object.keys(FAMILIES).filter(f => MODES.some(m => famOf(m.id) === f))];
const catLabel = c => FAMILIES[c] || c;
const inCat = (m, c) => c === 'Tous' || (c === 'Tendance' ? META[m.id]?.cat === 'Tendance' || m.trend
  : c === 'Populaires' ? !!m.hot || COLLECTIONS[0][2].includes(m.id)
    : c === 'Avec mises' ? MONEY.includes(m.id)
      : c === 'Traditionnels' ? !!m.trad
        : c === 'Rapides' ? FAST.includes(m.id)
          : c === 'Stratégie' ? STRAT.includes(m.id)
            : c === 'Cartes et dominos' ? CARDS.includes(m.id)
              : c === 'Gratuits' ? true
                : c === 'Multijoueur' ? m.k === 'arena' || ['social', 'competition'].includes(famOf(m.id)) : famOf(m.id) === c);

/* L'accroche de chaque jeu : une phrase qui donne envie */
const HOOK = {
  q25: 'Un mot secret, 25 questions. Qui craquera en premier ?',
  truth: 'Action, vérité… ou la roue qui double tout. Ose !',
  avhot: 'La roulette brûlante : l\'intensité monte, jamais au-delà de vos limites.',
  photo: 'Je te demande une photo, tu as 2 minutes. Prêt(e) ?',
  askme: 'Toutes les questions que tu n\'as jamais osé poser.',
  wyl: 'La question qui fait débat sur TikTok. Et toi, tu m\'aimerais encore ?',
  flag: 'Red flag ou green flag ? Vos limites vont se révéler.',
  tot: 'Cinq secondes pour choisir pareil. La série multiplie tout.',
  mash: 'Vos réponses décident de votre prochaine soirée.',
  guessnum: 'Note-toi sur 10, puis devine la note de l\'autre.',
  f54321: 'Un compte à rebours de mots doux.',
  flirt: 'Des questions qui font rougir. Rien de plus… pour l\'instant.',
  wyrhot: 'Devine ses envies, ose parier. L\'intensité suit vos limites.',
  fid: 'Ex à minuit, collègue trop charmant(e) : jusqu\'où va votre confiance ?',
  know: 'L\'un répond en secret, l\'autre devine. Qui connaît le mieux l\'autre ?',
  q36: 'Les 36 questions qui rapprochent deux personnes.',
  never: 'Confession ou bluff : l\'autre doit deviner si tu mens.',
  sync: 'Pensez-vous vraiment pareil ? Le score ne ment pas.',
  who: 'Accusation secrète : le plus jaloux ? Le plus têtu ? Verdicts simultanés.',
  blind: 'Les chansons de votre histoire, titre par titre.',
  compli: 'Un compliment précis et sincère. Interdit d\'être banal.',
  emoji: 'Raconte vos souvenirs… uniquement en emojis.',
  riddle: 'Énigmes, calculs, anagrammes : qui a l\'esprit le plus vif ?',
  ttt: 'Le morpion en direct. Trois en ligne et la manche est à toi.',
  c4: 'Quatre jetons alignés avant l\'autre. Facile ? Essaie.',
  hang: 'Un mot secret, 7 cœurs. Chaque mauvaise lettre fait mal.',
  rps: '3 secondes pour choisir. Premier à 3. Gare au coup inversé.',
  rpsx: 'Jusqu\'à 8 joueurs, un choix secret, un seul champion.',
  dames: 'Prise obligatoire, dames volantes : le jwèt dam comme au pays.',
  quiz: 'Haïti, son histoire, sa culture : qui répond le plus vite ?',
  othello: 'Encadre, retourne, renverse la partie en un coup.',
  memory: 'Retiens où sont les paires. Une erreur et c\'est au suivant.',
  tttx: 'Le morpion en grand, jusqu\'à 6 joueurs ou en équipes.',
  domino: 'Le domino comme au pays : Block, Draw ou All Fives.',
};
const COLLECTIONS = [
  ['Les plus joués', 'Ceux que tout le monde lance en ce moment', ['domino', 'rpsx', 'tttx', 'q25', 'truth', 'dames', 'quiz', 'ttt']],
  ['Jouer pour de l\'argent', 'Des parties avec mise réelle, décidées par le serveur', MONEY],
  ['Jeux traditionnels haïtiens', 'Domino, dames, wòch papye sizo, quiz Ayiti', ['domino', 'dames', 'rpsx', 'quiz']],
  ['Jeux classiques', 'Les jeux que tout le monde connaît, à deux en direct', ['ttt', 'c4', 'hang', 'rps', 'q25']],
  ['Chacun son tour', 'Vous écrivez les défis et les questions vous-mêmes', ['truth', 'photo', 'askme']],
  ['Testez votre complicité', 'Vous connaissez-vous vraiment ?', ['know', 'sync', 'guessnum', 'who', 'fid', 'mash']],
  ['Pour rire ensemble', 'Fous rires garantis', ['wyl', 'never', 'riddle', 'tot', 'rps', 'who']],
  ['Pour se rapprocher', 'Des moments plus tendres', ['askme', 'q36', 'truth', 'know']],
  ['Coquin 18+', 'Entre adultes consentants, jamais vulgaire', ['avhot', 'wyrhot', 'flirt']],
];
// un avant-goût : une vraie question tirée au hasard pour ce jeu
function teaser(mode) {
  const m = MODE[mode];
  if (m.k === 'q25') return 'Est-ce que ça se mange ? … Tu chauffes !';
  if (m.k === 'board') return { ttt: 'X · O · X … à toi de jouer !', c4: 'Rouge, jaune, rouge… plus qu\'un jeton pour gagner !', hang: '_ A _ _ _ E  ·  il te reste 4 cœurs', rps: 'Pierre… feuille… ciseaux !' }[m.v];
  if (m.k === 'duel') return m.v === 'av' ? suggestion(Math.random() < .5 ? 'verite' : 'action', { hot: !!m.spicy }) : suggestion(m.v);
  if (m.order) return m.items[Math.floor(Math.random() * Math.min(6, m.items.length))]?.q;
  return generate(mode, m.items, 1)[0]?.q;
}
const dayPick = () => { const d = new Date(), seed = d.getFullYear() * 400 + d.getMonth() * 32 + d.getDate(); const pool = ['q25', 'truth', 'ttt', 'wyl', 'flag', 'c4', 'tot', 'sync', 'hang', 'know', 'photo', 'askme', 'never', 'who', 'riddle']; return pool[seed % pool.length]; };

// Catalogue : jeu du jour, collections, puis tous les jeux avec recherche et catégories.
export default function Games({ me, setMe, onOpen, canPlay = true }) {
  const toast = useToast();
  const [cat, setCat] = useState('Tous');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(null);
  const [rules, setRules] = useState(null);
  const [gate, setGate] = useState(null);
  const [choose, setChoose] = useState(null);     // fenêtre « Avec qui jouer ? »
  const [invite, setInvite] = useState(null);     // undefined = sans jeu imposé
  const [launch, setLaunch] = useState(null);
  const today = useMemo(dayPick, []);
  const [tease, setTease] = useState(() => teaser(today));
  const adultOk = !!me?.adult;
  const s = fold(q);
  const list = MODES.filter(m => inCat(m, cat) && (!s || s.split(' ').every(w => fold(m.t + ' ' + m.s + ' ' + META[m.id].cat + ' ' + (HOOK[m.id] || '')).includes(w))));
  const pg = usePages(list, 9);
  // entonnoir réel : jeux affichés, puis jeu consulté (règles ouvertes ou bouton Jouer)
  const shownKey = pg.items.map(m => m.id).join(',');
  useEffect(() => { if (canPlay) pg.items.forEach(m => track('game_shown', m.id)); }, [shownKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (rules && canPlay) track('game_open', rules); }, [rules]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (choose) track('game_open', choose); }, [choose]);
  const pick = c => { setCat(c); pg.setPage(0); };

  function want(mode) {
    if (!canPlay) return setRules(mode);
    if (isAdult(mode) && !adultOk) return setGate({ mode, then: 'choose' });
    setChoose(mode);
  }
  async function solo(mode) {
    setBusy(mode); setChoose(null);
    try { const d = await api('/games', { mode }); onOpen(d.game.id); }
    catch (x) { toast(x.message, false); setBusy(null); }
  }
  const T = MODE[today];

  return (
    <>
      <PageHeader eyebrow="Catalogue" title="À quoi on joue ce soir ?" desc={`${MODES.length} jeux : plateau, cartes, quiz, défis, à deux ou à plusieurs.`}
        actions={canPlay && <><a className="btn ghost" href="#tous"><Icon.search />Rechercher</a><button className="btn" onClick={() => setInvite(true)}><Icon.users />Inviter à jouer</button></>} />

      {/* Jeu du jour */}
      <section className="today" style={{ '--g': artOf(today) }}>
        <div className="today-in">
          <span className="today-k"><Icon.star />Jeu du jour</span>
          <h2>{T.t}</h2>
          <p className="today-hook">{HOOK[today]}</p>
          <button type="button" className="teaser big" onClick={() => setTease(teaser(today))} title="Une autre question">
            <span>« {tease} »</span><small><Icon.dice />Une autre</small>
          </button>
          <div className="today-act">
            <button className="btn light" disabled={!!busy} onClick={() => want(today)}>{canPlay ? 'Jouer maintenant' : 'Voir les règles'}</button>
            {canPlay && <button className="btn ghost-light" onClick={() => setRules(today)}><Icon.book />Règles</button>}
          </div>
        </div>
        {HAS_ART(today) ? <span className="today-art"><GameArt mode={today} /></span> : <GameIcon mode={today} className="today-ic" />}
      </section>

      {/* Collections */}
      {!s && cat === 'Tous' && COLLECTIONS.map(([title, sub, ids]) => {
        const items = ids.filter(id => MODE[id] && (!isAdult(id) || adultOk || title.startsWith('Coquin')));
        return (
          <section key={title} className="collection">
            <div className="col-head"><div><h2 className="h3">{title}</h2><p className="small">{sub}</p></div></div>
            <div className="rail" role="list">{items.map(id => <MiniCard key={id} id={id} locked={isAdult(id) && !adultOk} onPlay={() => want(id)} onRules={() => setRules(id)} busy={busy === id} canPlay={canPlay} />)}</div>
          </section>
        );
      })}

      {/* Tous les jeux */}
      <div className="cat-head" id="tous"><h2 className="h3">Tous les jeux</h2><span className="ndp">{list.length} jeu{list.length > 1 ? 'x' : ''}</span></div>
      <div className="toolbar cat-bar">
        <div className="search"><Icon.search /><label htmlFor="gq" className="sr">Rechercher un jeu</label><input id="gq" className="field" type="text" inputMode="search" enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false} placeholder="Rechercher un jeu" value={q} onChange={e => { setQ(e.target.value.slice(0, 40)); pg.setPage(0); }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setQ(''); }} />{q && <button type="button" className="search-x" aria-label="Effacer la recherche" onClick={() => { setQ(''); pg.setPage(0); document.getElementById('gq')?.focus(); }}><Icon.x /></button>}</div>
        <div className="chips" role="group" aria-label="Catégories">{CATS.map(c => (
          <button key={c} className={'chip' + (c === 'Tendance' ? ' hot' : '')} aria-pressed={cat === c} onClick={() => pick(c)}>{catLabel(c)}</button>
        ))}</div>
      </div>
      {!list.length && <div className="card"><EmptyState icon={Icon.search} title="Aucun jeu trouvé" text="Essaie un autre mot ou une autre catégorie." action={<button className="btn ghost sm" onClick={() => { setQ(''); pick('Tous'); }}>Tout afficher</button>} /></div>}
      <div className="game-grid">{pg.items.map(m => <Tile key={m.id} m={m} locked={isAdult(m.id) && !adultOk} busy={busy === m.id} canPlay={canPlay} onPlay={() => want(m.id)} onRules={() => setRules(m.id)} />)}</div>
      <Pager {...pg} label="jeux" />

      {choose && <PlayWith mode={choose} onClose={() => setChoose(null)} onInvite={() => { setInvite(choose); setChoose(null); }} onFind={() => { setLaunch(choose); setChoose(null); }} onSolo={() => solo(choose)} busy={!!busy} />}
      {invite && <InviteFlow me={me} setMe={setMe} preset={invite === true ? undefined : invite} onClose={() => setInvite(null)} onOpen={onOpen} />}
      {launch && <Launch me={me} setMe={setMe} preset={launch} onClose={() => setLaunch(null)} onOpen={id => { setLaunch(null); onOpen(id); }} />}
      {gate && <AgeGate onCancel={() => setGate(null)} onDone={u => { setMe(u); const g = gate; setGate(null); setTimeout(() => setChoose(g.mode), 0); }} />}
      {rules && <Rules mode={rules} onClose={() => setRules(null)} onPlay={canPlay ? () => { const r = rules; setRules(null); want(r); } : null} />}
    </>
  );
}

function Badges({ m }) {
  return <>{m.adult ? <em>18+</em> : m.k === 'arena' ? <em>Multijoueur</em> : m.k === 'board' ? <em>Classique</em> : m.k === 'duel' ? <em>Chacun son tour</em> : m.trend ? <em>Tendance</em> : m.hot ? <em>Populaire</em> : null}</>;
}

/* carte d'une collection : grande, colorée, avec un avant-goût */
function MiniCard({ id, locked, onPlay, onRules, busy, canPlay }) {
  const m = MODE[id], meta = META[id];
  const [t] = useState(() => (locked ? null : teaser(id)));
  return (
    <article className="mcard" role="listitem" style={{ '--g': artOf(id) }}>
      <button type="button" className="mcard-art" onClick={onRules} aria-label={'Règles de ' + m.t}>
        {HAS_ART(id) ? <span className="mcard-drawn"><GameArt mode={id} /></span> : <GameIcon mode={id} className="lg" />}<span className="mcard-badge"><Badges m={m} /></span>
        <span className="mcard-meta">{meta.min} min · {GAME_INFO[id]?.players ? GAME_INFO[id].players + ' joueurs' : m.k === 'q25' || m.k === 'board' ? '2 joueurs' : m.k === 'duel' ? 'à tour de rôle' : `${meta.q} questions`}</span>
      </button>
      <div className="mcard-b">
        <h3>{m.t}</h3>
        <p className="mcard-hook">{HOOK[id] || meta.how}</p>
        {t ? <p className="mcard-q">« {t} »</p> : locked ? <p className="mcard-q locked">Contenu réservé aux adultes</p> : null}
        <button className="btn sm full" disabled={busy} onClick={onPlay}>{busy ? 'Création…' : canPlay ? 'Jouer' : 'Règles'}</button>
      </div>
    </article>
  );
}

/* tuile de la liste complète */
function Tile({ m, locked, busy, canPlay, onPlay, onRules }) {
  const meta = META[m.id];
  const [t, setT] = useState(() => (locked ? null : teaser(m.id)));
  return (
    <article className="game-tile">
      <div className={'tile-art' + (HAS_ART(m.id) ? ' drawn' : ' deco')} style={{ background: artOf(m.id) }}>{HAS_ART(m.id) ? <GameArt mode={m.id} /> : <GameIcon mode={m.id} className="lg" />}<Badges m={m} /></div>
      <div className="tile-body">
        <span className="tag">{meta.cat}</span>
        <h2 className="h3">{m.t}</h2>
        <p className="tile-hook">{HOOK[m.id] || meta.how}</p>
        {t && <button type="button" className="teaser" onClick={() => setT(teaser(m.id))} title="Une autre question"><span>« {t} »</span><small><Icon.dice />Une autre</small></button>}
        <ul className="facts"><li><Icon.clock />{meta.min} min</li><li><Icon.users />{GAME_INFO[m.id]?.players || (m.k === 'q25' || m.k === 'board' ? '2 joueurs' : '2 à 8')}</li><li><Icon.list />{m.k === 'arena' ? 'Manches' : m.k === 'duel' || m.k === 'board' ? 'Sans fin' : m.k === 'q25' ? '25 questions' : `${meta.q} questions`}</li></ul>
        <div className="tile-actions">
          <button className="btn ghost sm" onClick={onRules}><Icon.book />Règles</button>
          {canPlay && <button className="btn sm grow" disabled={busy} onClick={onPlay}>{busy ? 'Création…' : 'Jouer'}</button>}
        </div>
      </div>
    </article>
  );
}

/* « Avec qui jouer ? » : trois chemins clairs */
function PlayWith({ mode, onClose, onInvite, onFind, onSolo, busy }) {
  const m = MODE[mode];
  return (
    <Modal onClose={onClose} labelledBy="pw-title" art={{ bg: artOf(mode), icon: <GameIcon mode={mode} className="xl" /> }}>
      <h2 id="pw-title" className="h2">{m.t}</h2>
      <p className="muted" style={{ marginTop: 4 }}>{HOOK[mode] || META[mode].how}</p>
      <p className="lbl" style={{ marginTop: 16 }}>Avec qui veux-tu jouer ?</p>
      <div className="pw-list">
        <button className="pw" onClick={onInvite}><span className="pw-ic"><Icon.heart /></span><span><b>Inviter quelqu'un</b><small>Par son pseudo : il ou elle reçoit une notification</small></span><Icon.chev /></button>
        <button className="pw" onClick={onFind}><span className="pw-ic live"><Icon.users /></span><span><b>Trouver un partenaire en ligne</b><small>Ta partie apparaît pour les joueurs connectés</small></span><Icon.chev /></button>
        <button className="pw" disabled={busy} onClick={onSolo}><span className="pw-ic"><Icon.link /></span><span><b>Créer la partie et partager le lien</b><small>WhatsApp, SMS… elle commence dès que l'autre ouvre le lien</small></span><Icon.chev /></button>
      </div>
    </Modal>
  );
}

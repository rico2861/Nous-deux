import { useEffect, useRef, useState } from 'react';
import { MODES, pickQs, isAdult, MODE } from '../../shared/content.js';
import AgeGate from '../components/AgeGate.jsx';
import InviteFlow, { InvitesInbox } from '../components/Invite.jsx';
import { api, META, normId, greet, useToast, Icon, Avatar } from '../lib.jsx';
import { GameArt, TrophyArt } from '../art.jsx';
import { track } from '../components/Social.jsx';

/* Tableau de bord du joueur (/dashboard) : solde, actions rapides, statistiques, jeux traditionnels haïtiens,
   les plus joués, tournois, recommandations, défi de la semaine, derniers gagnants. Données réelles du serveur. */
const fmt = n => Number(n || 0).toLocaleString('fr-FR', { maximumFractionDigits: 2 });
const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 60 ? `il y a ${Math.max(1, m)} min` : m < 1440 ? `il y a ${Math.round(m / 60)} h` : `il y a ${Math.round(m / 1440)} j`; };

export default function Home({ me, setMe, onOpen, goGames, goFind, go = () => {} }) {
  const toast = useToast();
  const [f, setF] = useState(null);
  const [bal, setBal] = useState(null);
  const [recs, setRecs] = useState(null);
  const [disc, setDisc] = useState(null);
  const [wk, setWk] = useState(null);
  const [live, setLive] = useState(null);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const [gate, setGate] = useState(null);
  const [inviting, setInviting] = useState(false);
  useEffect(() => {
    api('/home/feed').then(setF).catch(() => setF({ me: {}, popular: [], tournaments: [], winners: [], champions: [], stakes: {} }));
    api('/wallet/balance').then(setBal).catch(() => {});
    api('/recommendations').then(d => { setRecs(d.recs); d.recs.forEach(r => track('rec_shown', r.mode)); }).catch(() => setRecs([]));
    api('/games/discover').then(d => setDisc(d.games)).catch(() => {});
    api('/me/weekly').then(d => setWk(d.weekly)).catch(() => {});
    const l = () => api('/lobby').then(d => setLive(d.open.length)).catch(() => {}); l();
    const t = setInterval(l, 20000);
    const b = e => setBal(e.detail); addEventListener('nd-balance', b);
    return () => { clearInterval(t); removeEventListener('nd-balance', b); };
  }, []);

  async function play(mode, adultOk) {
    if (busy) return;
    if (isAdult(mode) && !me.adult && !adultOk) return setGate(mode);
    setBusy(true);
    try { const d = await api('/games', { mode, qs: pickQs(mode) }); onOpen(d.game.id); }
    catch (x) { toast(x.message, false); }
    finally { setBusy(false); }
  }
  const join = e => { e.preventDefault(); const id = normId(code); if (id) onOpen(id); else toast('Code invalide. Il ressemble à ND-7K3QP.', false); };
  const link = (tab, label, Ic, cls = '') => <a href={'/' + tab} className={'qa ' + cls} onClick={e => { e.preventDefault(); go(tab); }}><span className="qa-ic"><Ic /></span><b>{label}</b></a>;
  const trad = MODES.filter(x => x.trad);
  const M = f?.me || {};
  const extra = [...(recs || []).map(r => ({ mode: r.mode, why: r.why })), ...(disc || []).filter(x => MODE[x.mode] && !recs?.some(r => r.mode === x.mode)).map(x => ({ mode: x.mode, why: x.isNew ? 'Nouveau · sois le premier à essayer' : 'Encore peu connu', isNew: x.isNew }))].slice(0, 6);

  return (
    <div className="dash">
      <section className="dash-hero">
        <div className="dash-hello">
          <Avatar id={me.id} name={me.prenom} size="lg" />
          <div><p className="eyebrow">{greet()}, {me.prenom}</p><h1 className="h1">Prêt à jouer ?</h1><p className="muted">Défie tes amis, grimpe au classement et gagne des tournois.</p></div>
        </div>
        <a href="/wallet" className="dash-bal" onClick={e => { e.preventDefault(); go('wallet'); }}>
          <small>Solde disponible</small>
          <b>{bal ? fmt(bal.balances.available) : '…'} <em>HTG</em></b>
          <span>{bal?.pending ? 'Dépôt en cours de confirmation…' : bal?.balances.reserved ? `${fmt(bal.balances.reserved)} HTG réservés en partie` : 'Dépose avec MonCash en quelques secondes'}</span>
          <i className="dash-bal-btn"><Icon.plus />Déposer</i>
        </a>
      </section>

      <nav className="qa-row" aria-label="Actions rapides">
        {link('multi', 'Multijoueur', Icon.swords, 'hot')}
        {link('tournaments', 'Tournois', Icon.trophy)}
        {link('ranks', 'Classements', Icon.medal)}
        {link('games', 'Tous les jeux', Icon.grid)}
        <button className="qa" onClick={() => setInviting(true)}><span className="qa-ic"><Icon.users /></span><b>Inviter</b></button>
        <button className="qa" onClick={goFind}><span className="qa-ic"><Icon.search /></span><b>Trouver{live ? ` (${live})` : ''}</b></button>
      </nav>

      <InvitesInbox onOpen={onOpen} />

      <section className="dash-stats" aria-label="Mes 30 derniers jours">
        <div><small>Victoires</small><b className="w">{M.wins ?? '…'}</b></div>
        <div><small>Défaites</small><b>{M.losses ?? '…'}</b></div>
        <div><small>Nuls</small><b>{M.draws ?? '…'}</b></div>
        <div><small>Points</small><b>{M.points ?? '…'}</b></div>
        <div><small>Tournois</small><b>{M.tournaments ?? '…'}</b></div>
        <form className="dash-code" onSubmit={join}><label className="sr" htmlFor="jc">Code de partie</label><input id="jc" className="field" placeholder="Code ND-XXXXX" value={code} onChange={e => setCode(e.target.value.toUpperCase())} maxLength={20} autoComplete="off" /><button className="btn sm">Rejoindre</button></form>
      </section>

      <section className={'dash-money' + (f?.stakes?.enabled ? ' on' : '')}>
        <div>
          <p className="eyebrow">{f?.stakes?.enabled ? 'Argent réel · HTG' : 'Gratuit ou avec mise'}</p>
          <h2 className="h2">{f?.stakes?.enabled ? 'Défie un ami pour de l\'argent' : 'Joue gratuitement, défie tes amis'}</h2>
          <p>{f?.stakes?.enabled ? `Mise dès ${f.stakes.min} HTG. Le gagnant reçoit son gain directement sur son wallet.` : 'Toutes les parties sont gratuites pour le moment. Les parties avec mise s\'ouvriront ici dès leur activation.'}</p>
        </div>
        <div className="dash-money-act">
          <button className="btn light" onClick={() => { go('multi'); if (f?.stakes?.enabled) history.replaceState(null, '', '/multijoueur?argent'); }}><Icon.swords />{f?.stakes?.enabled ? 'Jouer avec mise' : 'Défier mes amis'}</button>
          <button className="btn ghost-light" onClick={() => go('wallet')}><Icon.wallet />Mon wallet</button>
        </div>
        <div className="dash-money-art" aria-hidden="true"><GameArt mode="domino" /></div>
      </section>

      <Row title="Jeux traditionnels haïtiens" sub="Domino, dames, wòch papye sizo, quiz Ayiti" more={() => go('multi')}>
        {trad.map(x => <Tile key={x.id} id={x.id} sub={META[x.id]?.how?.split(':')[0]} badge={['rpsx', 'dames', 'quiz'].includes(x.id) ? 'Nouveau' : 'Classique'} onClick={() => play(x.id)} busy={busy} />)}
      </Row>

      {f?.popular?.length > 0 && (
        <Row title="Les plus joués" sub="Ce que la communauté lance ce mois-ci" more={goGames}>
          {f.popular.slice(0, 8).map((p, k) => <Tile key={p.mode} id={p.mode} sub={`${p.n} partie${p.n > 1 ? 's' : ''} ce mois`} badge={k < 3 ? `Top ${k + 1}` : null} onClick={() => play(p.mode)} busy={busy} />)}
        </Row>
      )}

      <div className="dash-cols">
        <div className="dash-main">
          {f?.tournaments?.length > 0 && (
            <section className="dash-sec">
              <Head title="Tournois" sub="En cours et inscriptions ouvertes" more={() => go('tournaments')} />
              <div className="tour-list">{f.tournaments.slice(0, 4).map(t => (
                <a key={t.id} className="tour-row" href={'/tournois/' + t.slug}>
                  <TrophyArt size={52} mode={t.mode} />
                  <span className="tour-mid"><b>{t.name}</b><small>{t.game} · {t.registered}/{t.maxPlayers} joueurs</small></span>
                  <span className="tour-side"><span className={'st-pill s-' + t.status.toLowerCase()}>{t.status === 'LIVE' ? 'En cours' : t.status === 'REGISTRATION_OPEN' ? 'Inscriptions' : 'Bientôt'}</span><small>{t.prizeMode === 'cash' ? `${fmt(t.finance?.gross)} HTG` : 'Trophée'}</small></span>
                </a>))}</div>
            </section>
          )}
          {extra.length > 0 && (
            <section className="dash-sec">
              <Head title="Pour toi" sub="Choisis selon tes parties" more={goGames} />
              <div className="pick-list">{extra.map(x => (
                <button key={x.mode} className="pick" onClick={() => { track('rec_click', x.mode); play(x.mode); }} disabled={busy}>
                  <span className="pick-art"><GameArt mode={x.mode} /></span>
                  <span className="pick-mid"><b>{MODE[x.mode]?.t}{x.isNew && <em className="new-badge">Nouveau</em>}</b><small>{x.why}</small></span>
                  <Icon.chev />
                </button>))}</div>
            </section>
          )}
        </div>
        <aside className="dash-side">
          {wk && <Weekly w={wk} onPlay={() => play(wk.mode)} busy={busy} />}
          {(f?.winners?.length > 0 || f?.champions?.length > 0) && (
            <section className="card dash-win">
              <Head title="Derniers gagnants" more={() => go('ranks')} moreLabel="Classements" />
              <ul>
                {f.champions.map(c => <li key={c.slug}><span className="win-ic gold"><Icon.trophy /></span><span><b>{c.prenom}</b> remporte <a href={'/tournois/' + c.slug}>{c.name}</a></span><small>{ago(c.at)}</small></li>)}
                {f.winners.map((w, k) => <li key={k}><span className="win-ic"><Icon.check /></span><span><b>{w.prenom}</b> gagne au {w.game}{w.won ? <b className="w"> +{fmt(w.won)} HTG</b> : ''}</span><small>{ago(w.at)}</small></li>)}
              </ul>
            </section>
          )}
          <section className="card dash-invite">
            <h2 className="h3">Joue avec tes amis</h2>
            <p className="muted small">Invite par pseudo ou par lien, ou rejoins une partie ouverte{live ? ` (${live} en attente)` : ''}.</p>
            <div className="row start wrap"><button className="btn sm" onClick={() => setInviting(true)}><Icon.users />Inviter</button><button className="btn sm ghost" onClick={goFind}>Parties ouvertes</button></div>
          </section>
        </aside>
      </div>

      {gate && <AgeGate onCancel={() => setGate(null)} onDone={u => { setMe(u); const g = gate; setGate(null); setTimeout(() => play(g, true), 0); }} />}
      {inviting && <InviteFlow me={me} setMe={setMe} onClose={() => setInviting(false)} onOpen={onOpen} />}
    </div>
  );
}

function Head({ title, sub, more, moreLabel = 'Tout voir' }) {
  return <div className="dash-head"><div><h2 className="h3">{title}</h2>{sub && <p className="muted small">{sub}</p>}</div>{more && <button className="link sm" onClick={more}>{moreLabel}<Icon.chev /></button>}</div>;
}
function Row({ title, sub, more, children }) {
  return <section className="dash-sec"><Head title={title} sub={sub} more={more} /><div className="gtile-row">{children}</div></section>;
}
function Tile({ id, sub, badge, onClick, busy }) {
  return (
    <button className="gtile" onClick={onClick} disabled={busy}>
      <span className="gtile-art"><GameArt mode={id} />{badge && <em>{badge}</em>}</span>
      <span className="gtile-txt"><b>{MODE[id]?.t}</b><small>{sub}</small></span>
    </button>
  );
}

/* Défi de la semaine : un jeu imposé et un objectif, le même pour tout le monde, renouvelé chaque lundi */
function Weekly({ w, onPlay, busy }) {
  const pct = Math.round(100 * w.got / w.n), left = Math.max(0, Math.ceil((w.ends - Date.now()) / 86400000));
  return (
    <section className={'card weekly2' + (w.done ? ' done' : '')}>
      <span className="pick-art"><GameArt mode={w.mode} /></span>
      <div className="weekly-body">
        <p className="eyebrow">Défi de la semaine</p>
        <h2 className="h3">{w.t}</h2>
        <div className="bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: pct + '%' }} /></div>
        <small className="muted">{w.done ? 'Défi relevé. Un nouveau défi arrive lundi.' : `${w.got} / ${w.n} · encore ${left} jour${left > 1 ? 's' : ''}`}</small>
      </div>
      {!w.done && <button className="btn sm" disabled={busy} onClick={onPlay}>Jouer</button>}
    </section>
  );
}

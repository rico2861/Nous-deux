import { Component, lazy, Suspense, useEffect, useRef, useState } from 'react';
import { api, normId, setUrl, store, useToast, Icon, Avatar, LogoMark } from './lib.jsx';
import Auth from './screens/Auth.jsx';
import Home from './screens/Home.jsx';
import Games from './screens/Games.jsx';
import MyGames from './screens/MyGames.jsx';
import Profile from './screens/Profile.jsx';
import Players from './screens/Players.jsx';
import PlayerProfile from './screens/PlayerProfile.jsx';
import Duo from './screens/Duo.jsx';
import { ADMIN_MENU, allowed } from './adminMenu.js';
import { useNotifications, NotifBell, NotifPanel, registerSW, syncPush, disablePush } from './components/Notifications.jsx';

// chargés seulement quand on en a besoin : premier affichage plus rapide
const loadRoom = () => import('./screens/GameRoom.jsx');
const GameRoom = lazy(loadRoom);
const Admin = lazy(() => import('./screens/Admin.jsx'));
const Wallet = lazy(() => import('./screens/Wallet.jsx'));
const Tournaments = lazy(() => import('./screens/Tournaments.jsx'));
const Multi = lazy(() => import('./screens/Multi.jsx'));
const Ranks = lazy(() => import('./screens/Ranks.jsx'));
const Rules = lazy(() => import('./screens/Rules.jsx'));
const isRules = () => /^\/regles\/?$/.test(location.pathname);
// une page qui plante n'emporte pas toute l'application : le menu reste utilisable, l'erreur part au journal
class PageGuard extends Component {
  constructor(p) { super(p); this.state = { err: null }; }
  static getDerivedStateFromError(err) { return { err }; }
  componentDidCatch(err, info) { try { fetch('/api/log/client', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ msg: String(err?.message || err).slice(0, 200), where: this.props.label || 'page', page: location.pathname, stack: `${err?.stack || ''}\n${info?.componentStack || ''}`.slice(0, 600) }) }).catch(() => {}); } catch { /* hors ligne */ } }
  render() {
    if (!this.state.err) return this.props.children;
    return <div className="card crash-page" role="alert"><h2 className="h3">Cette page n'a pas pu s'afficher</h2><p className="muted small">{String(this.state.err?.message || this.state.err).slice(0, 160)}</p><p className="muted small">L'erreur est enregistrée dans le Journal des erreurs. Les autres pages du menu restent disponibles.</p><button className="btn sm" onClick={() => this.setState({ err: null })}>Réessayer</button></div>;
  }
}
const Wait = () => <div className="page"><div className="skeleton" /><div className="skeleton short" /></div>;

const params = new URLSearchParams(location.search);

/* Chaque page a son adresse : /jeux, /parties, /joueurs, /joueurs/<pseudo>, /profil, /admin/<section>, /partie/<code> */
const PATHS = { home: '/dashboard', games: '/jeux', multi: '/multijoueur', tournaments: '/tournois', ranks: '/classements', wallet: '/wallet', parties: '/parties', players: '/joueurs', profile: '/profil', admin: '/admin' };
const PSUB = { tous: 'all', 'parties-ouvertes': 'find', 'mes-joueurs': 'mine' };
const PSUB_PATH = { all: 'tous', find: 'parties-ouvertes', mine: 'mes-joueurs' };
function parsePath(p = location.pathname) {
  const seg = p.replace(/\/+$/, '').split('/').filter(Boolean).map(decodeURIComponent);
  if (seg[0] === 'partie' && seg[1]) return { game: normId(seg[1]) };
  if (['home', 'accueil'].includes(seg[0])) return { tab: 'home' };
  const tab = Object.keys(PATHS).find(k => PATHS[k] === '/' + (seg[0] || '')) || (seg.length ? null : 'home');
  if (!tab) return { tab: null };
  if (tab === 'players' && seg[1]) return { tab, sub: PSUB[seg[1]] || (seg[2] === 'carnet' ? 'carnet' : null), pseudo: PSUB[seg[1]] ? null : seg[1].toLowerCase() };
  return { tab, sub: seg.slice(1).join('/') || null };
}
export function pathOf(tab, sub, pseudo) {
  if (tab === 'players') return '/joueurs' + (pseudo ? '/' + pseudo + (sub === 'carnet' ? '/carnet' : '') : sub && sub !== 'online' ? '/' + PSUB_PATH[sub] : '');
  return (PATHS[tab] || '/') + (sub ? '/' + sub : '');
}
const start = parsePath();

export default function App() {
  const toast = useToast();
  // profil gardé pour l'onglet en cours seulement (effacé à la fermeture de la fenêtre)
  const [me, setMeState] = useState(() => store.get('nd-me', undefined) || undefined); // undefined = chargement
  const setMe = u => { setMeState(u); store.set('nd-me', u || null); };
  const [tab, setTab] = useState(() => start.tab || store.get('nd-tab', 'home'));
  const [sub, setSub] = useState(start.sub || null);
  const [pseudo, setPseudo] = useState(start.pseudo || null);
  const [gameId, setGameId] = useState(null);
  const [invite, setInvite] = useState(() => start.game || normId(params.get('game') || location.hash.slice(1)));
  // boutons Précédent / Suivant du navigateur
  useEffect(() => {
    const pop = () => { const r = parsePath(); if (r.game) { setGameId(r.game); return; } setGameId(null); if (r.tab) { setTab(r.tab); setSub(r.sub || null); setPseudo(r.pseudo || null); } };
    addEventListener('popstate', pop); return () => removeEventListener('popstate', pop);
  }, []);
  // page publique des règles : ouverte depuis n'importe quel lien « /regles », sans recharger l'application
  const [rules, setRules] = useState(isRules);
  const rulesIn = useRef(false); // ouverte depuis l'application (Retour = page précédente)
  useEffect(() => {
    const click = e => { const a = e.target.closest?.('a[href="/regles"]'); if (!a || e.ctrlKey || e.metaKey || e.button) return; e.preventDefault(); rulesIn.current = true; history.pushState(null, '', '/regles'); setRules(true); };
    const pop = () => setRules(isRules());
    document.addEventListener('click', click, true); addEventListener('popstate', pop);
    return () => { document.removeEventListener('click', click, true); removeEventListener('popstate', pop); };
  }, []);
  const [resetToken, setResetToken] = useState(params.get('reset'));
  const [offline, setOffline] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const gameRef = useRef(null);
  gameRef.current = gameId;
  // notifications en temps réel pour les joueurs (pas pour l'admin)
  const notif = useNotifications(!!me && me.role !== 'admin', gameRef);
  useEffect(() => { registerSW(); }, []);
  const meId = me && me.role !== 'admin' ? me.id : null;
  useEffect(() => { if (meId) syncPush(); }, [meId]); // rattache le téléphone au compte connecté

  useEffect(() => {
    api('/auth/me').then(d => { setMe(d.user); setOffline(false); }).catch(() => { setOffline(true); setMeState(m => m ?? null); });
    const idle = window.requestIdleCallback || (f => setTimeout(f, 1200));
    idle(() => loadRoom()); // prépare l'écran de partie en avance
    const on = () => setOffline(false), off = () => setOffline(true);
    addEventListener('online', on); addEventListener('offline', off);
    return () => { removeEventListener('online', on); removeEventListener('offline', off); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // l'écran d'ouverture s'efface dès qu'on sait quoi afficher
  useEffect(() => { if (me !== undefined) window.__hideSplash?.(); }, [me]);
  // une invitation ouvre directement la partie une fois connecté
  useEffect(() => { if (me && invite) { setGameId(invite); setInvite(null); } }, [me, invite]);

  // menu de l'administration selon le rôle (propriétaire ou membre de l'équipe)
  const [perms, setPerms] = useState(null);
  const staff = !!me && (me.role === 'admin' || !!me.adminRole);
  // permissions admin : nouvelle tentative si le serveur répond mal (démarrage à froid, réseau), le menu ne reste jamais vide
  useEffect(() => {
    if (!staff) { setPerms(null); return; }
    let stop = false, n = 0;
    const load = () => api('/admin/me').then(d => { if (!stop) setPerms(d.perms || []); }).catch(() => { if (!stop && ++n < 4) setTimeout(load, 1500 * n); else if (!stop) setPerms([]); });
    load();
    return () => { stop = true; };
  }, [staff, me?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [more, setMore] = useState(false);
  const nav0 = (t, s = null, ps = null) => { setTab(t); setSub(s); setPseudo(ps); store.set('nd-tab', t); const url = pathOf(t, s, ps); if (location.pathname + location.search !== url) history.pushState(null, '', url); window.scrollTo(0, 0); };
  const go = t => nav0(t);
  const openGame = id => { setGameId(id); history.pushState(null, '', '/partie/' + id); window.scrollTo(0, 0); };
  const closeGame = () => { setGameId(null); history.pushState(null, '', pathOf(tab, sub, pseudo)); };
  const logout = async () => {
    try { await disablePush(); } catch { /* rien à faire */ } // plus de notifications pour ce compte sur cet appareil
    try { await api('/auth/logout', {}); } catch { /* déjà déconnecté */ }
    sessionStorage.clear(); setMeState(null); setGameId(null); setTab('home'); history.replaceState(null, '', '/'); toast('Tu es déconnecté(e). À bientôt !');
  };

  if (rules) return <main className="page fade rules-wrap"><Suspense fallback={<Wait />}><Rules onBack={() => { if (rulesIn.current) history.back(); else { history.replaceState(null, '', me ? pathOf(tab) : '/'); setRules(false); } }} /></Suspense></main>;
  if (me === undefined) return null; // l'écran d'ouverture reste affiché
  if (!me || resetToken) return <Auth invite={invite} resetToken={resetToken} offline={offline} onDone={u => { setMe(u); setResetToken(null); setUrl(''); const deep = start.tab && start.tab !== 'home' && (start.tab === 'admin') === (u.role === 'admin'); const t = deep ? start.tab : u.role === 'admin' ? 'admin' : 'home'; store.set('nd-tab', t); setTab(t); if (!deep) history.replaceState(null, '', pathOf(t)); window.scrollTo(0, 0); }} />;
  const panel = notifOpen && <NotifPanel n={notif} onClose={() => setNotifOpen(false)} onOpenGame={openGame} />;
  if (gameId) return <><Suspense fallback={<Wait />}><GameRoom key={gameId} id={gameId} me={me} setMe={setMe} onExit={closeGame} onOpen={openGame}
    bell={me.role !== 'admin' ? <NotifBell count={notif.count} onClick={() => setNotifOpen(true)} /> : null} /></Suspense>{panel}</>;

  const admin = me.role === 'admin';
  // menu joueur (cahier, partie 13) ; l'administrateur a son propre menu de pages groupées
  const playerNav = [['home', 'Accueil', Icon.home], ['games', 'Jeux', Icon.grid], ['multi', 'Multijoueur', Icon.swords], ['tournaments', 'Tournois', Icon.trophy], ['ranks', 'Classements', Icon.medal], ['players', 'Joueurs', Icon.users], ['wallet', 'Wallet', Icon.wallet], ['parties', 'Mes parties', Icon.list], ['profile', 'Profil', Icon.user]];
  const nav = admin ? [['admin', 'Administration', Icon.chart], ['games', 'Les jeux', Icon.grid], ['tournaments', 'Tournois', Icon.trophy], ['profile', 'Compte', Icon.user]] : staff ? [...playerNav, ['admin', 'Administration', Icon.shield]] : playerNav;
  const current = nav.some(n => n[0] === tab) ? tab : nav[0][0];
  const tabbar = admin ? [['admin', 'Admin', Icon.chart], ['tournaments', 'Tournois', Icon.trophy], ['games', 'Jeux', Icon.grid]] : [['home', 'Accueil', Icon.home], ['games', 'Jeux', Icon.grid], ['tournaments', 'Tournois', Icon.trophy], ['parties', 'Parties', Icon.list]];
  const adminMenu = staff && (perms || me.role === 'admin') ? ADMIN_MENU.map(g => ({ ...g, items: g.items.filter(it => allowed(me, perms, it[3])) })).filter(g => g.items.length) : [];
  const adminSub = current === 'admin' ? (sub || '') : null;
  const AdminLinks = ({ onPick }) => adminMenu.map(g => (
    <div key={g.group} className="side-group"><p className="side-gt">{g.group}</p>
      {g.items.map(([slug, label, ic]) => { const Ic = Icon[ic] || Icon.chart; return <a key={slug} href={'/admin' + (slug ? '/' + slug : '')} className="side-link sm" aria-current={adminSub != null && (adminSub === slug || (slug && adminSub.startsWith(slug + '/') && slug !== 'tournois')) ? 'page' : undefined} onClick={e => { e.preventDefault(); nav0('admin', slug || null); onPick?.(); }}><Ic />{label}</a>; })}
    </div>));

  return (
    <div className="app">
      <aside className="side" aria-label="Menu">
        <div className="side-brand"><span className="logo-mark"><LogoMark /></span><span className="brand">Nous Deux</span>{!admin && <NotifBell count={notif.count} onClick={() => setNotifOpen(true)} />}</div>
        {!admin && <Balance onGo={() => go('wallet')} wide />}
        <nav className="side-nav">
          {nav.filter(n => !(admin && n[0] === 'admin')).map(([id, label, Ic]) => (
            <a key={id} href={pathOf(id)} className="side-link" aria-current={current === id && !(staff && id === 'admin') ? 'page' : undefined} onClick={e => { e.preventDefault(); go(id); }}><Ic />{label}</a>
          ))}
          {staff && <AdminLinks />}
        </nav>
        <div className="side-user">
          <Avatar id={me.id} name={me.prenom} />
          <div className="who"><b>{me.prenom} {me.nom}</b><span>{admin ? 'Administrateur' : '@' + me.pseudo}</span></div>
          <button className="icon-btn" onClick={logout} aria-label="Se déconnecter" title="Se déconnecter"><Icon.logout /></button>
        </div>
      </aside>

      <div className="main">
        <header className="mtop">
          <div className="side-brand"><span className="logo-mark"><LogoMark /></span><span className="brand">Nous Deux</span></div>
          <div className="mtop-act">{!admin && <Balance onGo={() => go('wallet')} />}{!admin && <NotifBell count={notif.count} onClick={() => setNotifOpen(true)} />}<button className="avatar-btn" onClick={() => go('profile')} aria-label="Mon profil"><Avatar id={me.id} name={me.prenom} /></button></div>
        </header>
        {offline && <div className="offline">Connexion perdue. Les données se mettront à jour dès le retour du réseau.</div>}
        <main className="page fade" key={current}>
          {current === 'home' && <Home me={me} setMe={setMe} onOpen={openGame} go={go} goGames={() => go('games')} goFind={() => nav0('players', 'find')} goPlayer={ps => nav0('players', null, ps)} />}
          {current === 'games' && <Games me={me} setMe={setMe} onOpen={openGame} canPlay={!admin} />}
          {current === 'parties' && <MyGames onOpen={openGame} goPlay={() => go('games')} />}
          {current === 'players' && (pseudo ? (sub === 'carnet' ? <Duo pseudo={pseudo} me={me} onOpen={openGame} onBack={() => nav0('players', null, pseudo)} /> : <PlayerProfile pseudo={pseudo} me={me} setMe={setMe} onOpen={openGame} onBack={() => nav0('players')} onDuo={() => nav0('players', 'carnet', pseudo)} />)
            : <Players me={me} setMe={setMe} onOpen={openGame} sub={sub} onTab={k => nav0('players', k)} onProfile={ps => nav0('players', null, ps)} />)}
          {current === 'profile' && <PageGuard key="profile" label="profil"><Profile me={me} setMe={setMe} onLogout={logout} /></PageGuard>}
          {current === 'admin' && staff && <PageGuard key={'adm:' + (sub || '')}><Suspense fallback={<div className="skeleton" />}><Admin sub={sub} me={me} perms={perms || []} onNav={s => nav0('admin', s)} /></Suspense></PageGuard>}
          {current === 'wallet' && <Suspense fallback={<Wait />}><Wallet /></Suspense>}
          {current === 'tournaments' && <Suspense fallback={<Wait />}><Tournaments sub={sub} me={me} onNav={s => nav0('tournaments', s)} onOpen={openGame} /></Suspense>}
          {current === 'multi' && <Suspense fallback={<Wait />}><Multi me={me} onOpen={openGame} goPlayers={s => nav0('players', s)} /></Suspense>}
          {current === 'ranks' && <Suspense fallback={<Wait />}><Ranks me={me} goPlayer={ps => nav0('players', null, ps)} /></Suspense>}
        </main>
      </div>

      <nav className="tabbar" aria-label="Navigation">{tabbar.map(([id, label, Ic]) => (
        <a key={id} href={pathOf(id)} aria-current={current === id ? 'page' : undefined} onClick={e => { e.preventDefault(); setMore(false); go(id); }}><Ic /><span>{label}</span></a>
      ))}<button type="button" aria-expanded={more} aria-current={!tabbar.some(t => t[0] === current) ? 'page' : undefined} onClick={() => setMore(v => !v)}><Icon.menu /><span>{admin ? 'Menu' : 'Plus'}</span></button></nav>
      {more && (
        <div className="more-sheet" role="dialog" aria-label="Menu" onClick={() => setMore(false)}>
          <div className="more-card" onClick={e => e.stopPropagation()}>
            <div className="more-grid">{nav.filter(n => !tabbar.some(t => t[0] === n[0]) && !(admin && n[0] === 'admin')).map(([id, label, Ic]) => (
              <a key={id} href={pathOf(id)} aria-current={current === id ? 'page' : undefined} onClick={e => { e.preventDefault(); setMore(false); go(id); }}><Ic /><span>{label}</span></a>))}</div>
            {staff && <div className="more-admin"><AdminLinks onPick={() => setMore(false)} /></div>}
            {!admin && <a className="more-rules" href="/regles" onClick={() => setMore(false)}><Icon.book />Règles et politiques</a>}
            <button className="btn ghost full" onClick={logout}>Se déconnecter</button>
          </div>
        </div>
      )}
      {panel}
    </div>
  );
}

/* Solde du joueur visible sur toutes les pages ; un dépôt en attente est revérifié automatiquement par le serveur */
function Balance({ onGo, wide }) {
  const [b, setB] = useState(null);
  useEffect(() => {
    let t, alive = true;
    const f = () => api('/wallet/balance').then(d => { if (!alive) return; setB(d); clearTimeout(t); t = setTimeout(f, d.pending ? 6000 : 45000); }).catch(() => { clearTimeout(t); t = setTimeout(f, 60000); });
    f();
    const vis = () => { if (document.visibilityState === 'visible') f(); };
    const set = e => setB(e.detail);
    document.addEventListener('visibilitychange', vis); addEventListener('nd-balance', set);
    return () => { alive = false; clearTimeout(t); document.removeEventListener('visibilitychange', vis); removeEventListener('nd-balance', set); };
  }, []);
  const v = b ? Number(b.balances.available).toLocaleString('fr-FR', { maximumFractionDigits: 2 }) : '…';
  if (wide) return (
    <a href="/wallet" className="bal-card" onClick={e => { e.preventDefault(); onGo(); }}>
      <span className="bal-ic"><Icon.wallet /></span>
      <span className="bal-txt"><small>Mon solde{b?.pending ? ' · dépôt en cours' : ''}</small><b>{v} <em>HTG</em></b></span>
      <span className="bal-plus" aria-hidden="true"><Icon.plus /></span>
    </a>
  );
  return <a href="/wallet" className={'bal-chip' + (b?.pending ? ' wait' : '')} onClick={e => { e.preventDefault(); onGo(); }} aria-label={`Mon solde : ${v} HTG`}><Icon.wallet /><b>{v}</b><small>HTG</small></a>;
}

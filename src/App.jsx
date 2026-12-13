import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { api, normId, setUrl, store, useToast, Icon, Avatar } from './lib.jsx';
import Auth from './screens/Auth.jsx';
import Home from './screens/Home.jsx';
import Games from './screens/Games.jsx';
import MyGames from './screens/MyGames.jsx';
import Profile from './screens/Profile.jsx';
import Players from './screens/Players.jsx';
import PlayerProfile from './screens/PlayerProfile.jsx';
import Duo from './screens/Duo.jsx';
import { useNotifications, NotifBell, NotifPanel, registerSW, syncPush, disablePush } from './components/Notifications.jsx';

// chargés seulement quand on en a besoin : premier affichage plus rapide
const loadRoom = () => import('./screens/GameRoom.jsx');
const GameRoom = lazy(loadRoom);
const Admin = lazy(() => import('./screens/Admin.jsx'));
const Wait = () => <div className="page"><div className="skeleton" /><div className="skeleton short" /></div>;

const params = new URLSearchParams(location.search);

/* Chaque page a son adresse : /jeux, /parties, /joueurs, /joueurs/<pseudo>, /profil, /admin/<section>, /partie/<code> */
const PATHS = { home: '/', games: '/jeux', parties: '/parties', players: '/joueurs', profile: '/profil', admin: '/admin' };
const PSUB = { tous: 'all', 'parties-ouvertes': 'find', 'mes-joueurs': 'mine' };
const PSUB_PATH = { all: 'tous', find: 'parties-ouvertes', mine: 'mes-joueurs' };
function parsePath(p = location.pathname) {
  const seg = p.replace(/\/+$/, '').split('/').filter(Boolean).map(decodeURIComponent);
  if (seg[0] === 'partie' && seg[1]) return { game: normId(seg[1]) };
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

  const nav0 = (t, s = null, ps = null) => { setTab(t); setSub(s); setPseudo(ps); store.set('nd-tab', t); const url = pathOf(t, s, ps); if (location.pathname + location.search !== url) history.pushState(null, '', url); window.scrollTo(0, 0); };
  const go = t => nav0(t);
  const openGame = id => { setGameId(id); history.pushState(null, '', '/partie/' + id); window.scrollTo(0, 0); };
  const closeGame = () => { setGameId(null); history.pushState(null, '', pathOf(tab, sub, pseudo)); };
  const logout = async () => {
    try { await disablePush(); } catch { /* rien à faire */ } // plus de notifications pour ce compte sur cet appareil
    try { await api('/auth/logout', {}); } catch { /* déjà déconnecté */ }
    sessionStorage.clear(); setMeState(null); setGameId(null); setTab('home'); history.replaceState(null, '', '/'); toast('Tu es déconnecté(e). À bientôt !');
  };

  if (me === undefined) return null; // l'écran d'ouverture reste affiché
  if (!me || resetToken) return <Auth invite={invite} resetToken={resetToken} offline={offline} onDone={u => { setMe(u); setResetToken(null); setUrl(''); const deep = start.tab && start.tab !== 'home' && (start.tab === 'admin') === (u.role === 'admin'); const t = deep ? start.tab : u.role === 'admin' ? 'admin' : 'home'; store.set('nd-tab', t); setTab(t); if (!deep) history.replaceState(null, '', pathOf(t)); window.scrollTo(0, 0); }} />;
  const panel = notifOpen && <NotifPanel n={notif} onClose={() => setNotifOpen(false)} onOpenGame={openGame} />;
  if (gameId) return <><Suspense fallback={<Wait />}><GameRoom key={gameId} id={gameId} me={me} setMe={setMe} onExit={closeGame} onOpen={openGame}
    bell={me.role !== 'admin' ? <NotifBell count={notif.count} onClick={() => setNotifOpen(true)} /> : null} /></Suspense>{panel}</>;

  const admin = me.role === 'admin';
  const nav = admin
    ? [['admin', 'Tableau de bord', Icon.chart], ['games', 'Les jeux', Icon.grid], ['profile', 'Compte', Icon.user]]
    : [['home', 'Accueil', Icon.home], ['games', 'Les jeux', Icon.grid], ['parties', 'Mes parties', Icon.list], ['players', 'Mes joueurs', Icon.users], ['profile', 'Profil', Icon.user]];
  const current = nav.some(n => n[0] === tab) ? tab : nav[0][0];

  return (
    <div className="app">
      <aside className="side" aria-label="Menu">
        <div className="side-brand"><span className="logo-mark"><Icon.heart /></span><span className="brand">Nous deux</span>{!admin && <NotifBell count={notif.count} onClick={() => setNotifOpen(true)} />}</div>
        <nav>{nav.map(([id, label, Ic]) => (
          <a key={id} href={pathOf(id)} className="side-link" aria-current={current === id ? 'page' : undefined} onClick={e => { e.preventDefault(); go(id); }}><Ic />{label}</a>
        ))}</nav>
        <div className="side-user">
          <Avatar id={me.id} name={me.prenom} />
          <div className="who"><b>{me.prenom} {me.nom}</b><span>{admin ? 'Administrateur' : '@' + me.pseudo}</span></div>
          <button className="icon-btn" onClick={logout} aria-label="Se déconnecter" title="Se déconnecter"><Icon.logout /></button>
        </div>
      </aside>

      <div className="main">
        <header className="mtop">
          <div className="side-brand"><span className="logo-mark"><Icon.heart /></span><span className="brand">Nous deux</span></div>
          <div className="mtop-act">{!admin && <NotifBell count={notif.count} onClick={() => setNotifOpen(true)} />}<button className="avatar-btn" onClick={() => go('profile')} aria-label="Mon profil"><Avatar id={me.id} name={me.prenom} /></button></div>
        </header>
        {offline && <div className="offline">Connexion perdue. Les données se mettront à jour dès le retour du réseau.</div>}
        <main className="page fade" key={current}>
          {current === 'home' && <Home me={me} setMe={setMe} onOpen={openGame} goGames={() => go('games')} goFind={() => nav0('players', 'find')} goPlayer={ps => nav0('players', null, ps)} />}
          {current === 'games' && <Games me={me} setMe={setMe} onOpen={openGame} canPlay={!admin} />}
          {current === 'parties' && <MyGames onOpen={openGame} goPlay={() => go('games')} />}
          {current === 'players' && (pseudo ? (sub === 'carnet' ? <Duo pseudo={pseudo} me={me} onOpen={openGame} onBack={() => nav0('players', null, pseudo)} /> : <PlayerProfile pseudo={pseudo} me={me} setMe={setMe} onOpen={openGame} onBack={() => nav0('players')} onDuo={() => nav0('players', 'carnet', pseudo)} />)
            : <Players me={me} setMe={setMe} onOpen={openGame} sub={sub} onTab={k => nav0('players', k)} onProfile={ps => nav0('players', null, ps)} />)}
          {current === 'profile' && <Profile me={me} setMe={setMe} onLogout={logout} />}
          {current === 'admin' && admin && <Suspense fallback={<div className="skeleton" />}><Admin sub={sub} onNav={s => nav0('admin', s)} /></Suspense>}
        </main>
      </div>

      <nav className="tabbar" aria-label="Navigation">{nav.map(([id, label, Ic]) => (
        <a key={id} href={pathOf(id)} aria-current={current === id ? 'page' : undefined} onClick={e => { e.preventDefault(); go(id); }}><Ic /><span>{label.replace('Tableau de bord', 'Admin').replace('Mes parties', 'Parties').replace('Les jeux', 'Jeux').replace('Mes joueurs', 'Joueurs')}</span></a>
      ))}</nav>
      {panel}
    </div>
  );
}

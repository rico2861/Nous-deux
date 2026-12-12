import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { api, normId, setUrl, store, useToast, Icon, Avatar } from './lib.jsx';
import Auth from './screens/Auth.jsx';
import Home from './screens/Home.jsx';
import Games from './screens/Games.jsx';
import MyGames from './screens/MyGames.jsx';
import Profile from './screens/Profile.jsx';
import Players from './screens/Players.jsx';
import { useNotifications, NotifBell, NotifPanel, registerSW, syncPush, disablePush } from './components/Notifications.jsx';

// chargés seulement quand on en a besoin : premier affichage plus rapide
const loadRoom = () => import('./screens/GameRoom.jsx');
const GameRoom = lazy(loadRoom);
const Admin = lazy(() => import('./screens/Admin.jsx'));
const Wait = () => <div className="page"><div className="skeleton" /><div className="skeleton short" /></div>;

const params = new URLSearchParams(location.search);

export default function App() {
  const toast = useToast();
  // profil gardé pour l'onglet en cours seulement (effacé à la fermeture de la fenêtre)
  const [me, setMeState] = useState(() => store.get('nd-me', undefined) || undefined); // undefined = chargement
  const setMe = u => { setMeState(u); store.set('nd-me', u || null); };
  const [tab, setTab] = useState(() => store.get('nd-tab', 'home'));
  const [gameId, setGameId] = useState(null);
  const [invite, setInvite] = useState(() => normId(params.get('game') || location.hash.slice(1)));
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

  const go = t => { setTab(t); store.set('nd-tab', t); window.scrollTo(0, 0); };
  const openGame = id => { setGameId(id); setUrl('?game=' + id); window.scrollTo(0, 0); };
  const closeGame = () => { setGameId(null); setUrl(''); };
  const logout = async () => {
    try { await disablePush(); } catch { /* rien à faire */ } // plus de notifications pour ce compte sur cet appareil
    try { await api('/auth/logout', {}); } catch { /* déjà déconnecté */ }
    sessionStorage.clear(); setMeState(null); setGameId(null); setTab('home'); setUrl(''); toast('Tu es déconnecté(e). À bientôt !');
  };

  if (me === undefined) return null; // l'écran d'ouverture reste affiché
  if (!me || resetToken) return <Auth invite={invite} resetToken={resetToken} offline={offline} onDone={u => { setMe(u); setResetToken(null); setUrl(''); const t = u.role === 'admin' ? 'admin' : 'home'; store.set('nd-tab', t); setTab(t); window.scrollTo(0, 0); }} />;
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
          <button key={id} className="side-link" aria-current={current === id ? 'page' : undefined} onClick={() => go(id)}><Ic />{label}</button>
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
          {current === 'home' && <Home me={me} setMe={setMe} onOpen={openGame} goGames={() => go('games')} goFind={() => { try { sessionStorage.setItem('nd-ptab', 'find'); } catch { /* ignore */ } go('players'); }} />}
          {current === 'games' && <Games me={me} setMe={setMe} onOpen={openGame} canPlay={!admin} />}
          {current === 'parties' && <MyGames onOpen={openGame} goPlay={() => go('games')} />}
          {current === 'players' && <Players me={me} setMe={setMe} onOpen={openGame} />}
          {current === 'profile' && <Profile me={me} setMe={setMe} onLogout={logout} />}
          {current === 'admin' && admin && <Suspense fallback={<div className="skeleton" />}><Admin /></Suspense>}
        </main>
      </div>

      <nav className="tabbar" aria-label="Navigation">{nav.map(([id, label, Ic]) => (
        <button key={id} aria-current={current === id ? 'page' : undefined} onClick={() => go(id)}><Ic /><span>{label.replace('Tableau de bord', 'Admin').replace('Mes parties', 'Parties').replace('Les jeux', 'Jeux').replace('Mes joueurs', 'Joueurs')}</span></button>
      ))}</nav>
      {panel}
    </div>
  );
}

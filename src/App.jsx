import { lazy, Suspense, useEffect, useState } from 'react';
import { api, normId, setUrl, store, useToast, Icon } from './lib.jsx';
import Auth from './screens/Auth.jsx';
import Discover from './screens/Discover.jsx';
import MyGames from './screens/MyGames.jsx';
import Profile from './screens/Profile.jsx';

// chargés seulement quand on en a besoin : premier affichage plus rapide
const loadRoom = () => import('./screens/GameRoom.jsx');
const GameRoom = lazy(loadRoom);
const Admin = lazy(() => import('./screens/Admin.jsx'));
const Wait = () => <div className="shell"><div className="skeleton" /><div className="skeleton short" /></div>;

const params = new URLSearchParams(location.search);

export default function App() {
  const toast = useToast();
  // profil gardé en mémoire : l'app s'affiche tout de suite, puis se met à jour en arrière-plan
  const [me, setMeState] = useState(() => store.get('nd-me', undefined) || undefined); // undefined = chargement
  const setMe = u => { setMeState(u); store.set('nd-me', u || null); };
  const [online, setOnline] = useState(true);
  const [tab, setTab] = useState('discover');
  const [gameId, setGameId] = useState(null);
  const [invite, setInvite] = useState(() => normId(params.get('game') || location.hash.slice(1)));
  const [resetToken, setResetToken] = useState(params.get('reset'));

  useEffect(() => {
    if (params.get('verified') === '1') { toast('Email confirmé, merci !'); setUrl(''); }
    if (params.get('verified') === '0') { toast('Ce lien de confirmation a expiré.', false); setUrl(''); }
    api('/auth/me').then(d => setMe(d.user)).catch(() => { setOnline(false); setMeState(m => m ?? null); });
    const idle = window.requestIdleCallback || (f => setTimeout(f, 1200));
    idle(() => loadRoom()); // prépare l'écran de partie en avance
  }, [toast]); // eslint-disable-line react-hooks/exhaustive-deps

  // l'écran d'ouverture s'efface dès qu'on sait quoi afficher
  useEffect(() => { if (me !== undefined) window.__hideSplash?.(); }, [me]);

  // une invitation ouvre directement la partie une fois connecté
  useEffect(() => { if (me && invite) { setGameId(invite); setInvite(null); } }, [me, invite]);

  const openGame = id => { setGameId(id); setUrl('?game=' + id); window.scrollTo(0, 0); };
  const closeGame = () => { setGameId(null); setUrl(''); };
  const logout = async () => { try { await api('/auth/logout', {}); } catch { /* déjà déconnecté */ } setMe(null); setGameId(null); setTab('discover'); setUrl(''); toast('À bientôt'); };

  if (me === undefined) return null; // l'écran d'ouverture reste affiché
  if (!me || resetToken) return <Auth invite={invite} resetToken={resetToken} online={online} onDone={u => { setMe(u); setResetToken(null); setUrl(''); window.scrollTo(0, 0); }} />;
  if (gameId) return <Suspense fallback={<Wait />}><GameRoom key={gameId} id={gameId} me={me} onExit={closeGame} onOpen={openGame} /></Suspense>;

  const tabs = [
    ['discover', 'Jouer', Icon.flame],
    ['games', 'Parties', Icon.chat],
    ...(me.role === 'admin' ? [['admin', 'Admin', Icon.chart]] : []),
    ['profile', 'Profil', Icon.user],
  ];
  return (
    <>
      <div className={'shell' + (tab === 'admin' ? ' wide' : '')}>
        <header className="topbar"><span className="brand">Nous deux</span><span className={'live ' + (online ? 'ok' : 'bad')}><i />{online ? 'En ligne' : 'Hors ligne'}</span></header>
        <main className="fade" key={tab}>
          {tab === 'discover' && <Discover me={me} onOpen={openGame} />}
          {tab === 'games' && <MyGames onOpen={openGame} goPlay={() => setTab('discover')} />}
          {tab === 'profile' && <Profile me={me} setMe={setMe} onLogout={logout} />}
          {tab === 'admin' && me.role === 'admin' && <Suspense fallback={<div className="skeleton" />}><Admin /></Suspense>}
        </main>
      </div>
      <div className="tabbar"><nav aria-label="Navigation">{tabs.map(([id, label, Ic]) => (
        <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => { setTab(id); window.scrollTo(0, 0); }}><Ic />{label}</button>
      ))}</nav></div>
    </>
  );
}

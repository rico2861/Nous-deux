import { useEffect, useState } from 'react';
import { api, normId, setUrl, useToast, Icon } from './lib.jsx';
import Auth from './screens/Auth.jsx';
import Discover from './screens/Discover.jsx';
import MyGames from './screens/MyGames.jsx';
import Profile from './screens/Profile.jsx';
import GameRoom from './screens/GameRoom.jsx';
import Admin from './screens/Admin.jsx';

const params = new URLSearchParams(location.search);

export default function App() {
  const toast = useToast();
  const [me, setMe] = useState(undefined); // undefined = chargement
  const [online, setOnline] = useState(true);
  const [tab, setTab] = useState('discover');
  const [gameId, setGameId] = useState(null);
  const [invite, setInvite] = useState(() => normId(params.get('game') || location.hash.slice(1)));
  const [resetToken, setResetToken] = useState(params.get('reset'));

  useEffect(() => {
    if (params.get('verified') === '1') { toast('Email confirmé, merci !'); setUrl(''); }
    if (params.get('verified') === '0') { toast('Ce lien de confirmation a expiré.', false); setUrl(''); }
    api('/auth/me').then(d => setMe(d.user)).catch(() => { setOnline(false); setMe(null); });
  }, [toast]);

  // une invitation ouvre directement la partie une fois connecté
  useEffect(() => { if (me && invite) { setGameId(invite); setInvite(null); } }, [me, invite]);

  const openGame = id => { setGameId(id); setUrl('?game=' + id); window.scrollTo(0, 0); };
  const closeGame = () => { setGameId(null); setUrl(''); };
  const logout = async () => { try { await api('/auth/logout', {}); } catch { /* déjà déconnecté */ } setMe(null); setGameId(null); setTab('discover'); setUrl(''); toast('À bientôt'); };

  if (me === undefined) return <div className="shell"><p className="brand pulse" style={{ textAlign: 'center', marginTop: '40vh' }}>Nous deux</p></div>;
  if (!me || resetToken) return <Auth invite={invite} resetToken={resetToken} online={online} onDone={u => { setMe(u); setResetToken(null); setUrl(''); window.scrollTo(0, 0); }} />;
  if (gameId) return <GameRoom key={gameId} id={gameId} me={me} onExit={closeGame} onOpen={openGame} />;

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
          {tab === 'admin' && me.role === 'admin' && <Admin />}
        </main>
      </div>
      <div className="tabbar"><nav aria-label="Navigation">{tabs.map(([id, label, Ic]) => (
        <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => { setTab(id); window.scrollTo(0, 0); }}><Ic />{label}</button>
      ))}</nav></div>
    </>
  );
}

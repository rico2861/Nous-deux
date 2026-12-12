import { useCallback, useEffect, useRef, useState } from 'react';
import { api, useToast, Icon, Avatar } from '../lib.jsx';
import Modal from './Modal.jsx';

/* Notifications en temps réel.
   - Le serveur garde les notifications non lues ; une notification lue disparaît de la liste.
   - L'application vérifie toutes les 4 s quand elle est affichée (15 s en arrière-plan), et tout de suite au retour sur l'onglet.
   - Une nouvelle notification s'affiche en bandeau ; si l'utilisateur l'a autorisé, aussi en notification du téléphone / de l'ordinateur. */
const BASE_TITLE = document.title;
const ago = t => {
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (s < 60) return 'à l\'instant';
  if (s < 3600) return `il y a ${Math.floor(s / 60)} min`;
  if (s < 86400) return `il y a ${Math.floor(s / 3600)} h`;
  return new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
};
const KIND_IC = { invite: Icon.users, accepted: Icon.check, declined: Icon.x, start: Icon.spark, turn: Icon.chat, done: Icon.chart };

export function useNotifications(enabled, currentGame) {
  const toast = useToast();
  const [list, setList] = useState([]);
  const known = useRef(null);
  const timer = useRef(null);

  const load = useCallback(async () => {
    if (!enabled) return;
    try {
      let { notifications: n } = await api('/notifications');
      // la partie ouverte à l'écran : ses nouvelles sont déjà sous les yeux, on les marque lues sans bandeau
      const here = currentGame?.current;
      const mine = here ? n.filter(x => x.gameId === here) : [];
      if (mine.length) { api('/notifications/read', { gameId: here }).catch(() => {}); n = n.filter(x => x.gameId !== here); }
      setList(n);
      if (known.current) {
        const fresh = n.filter(x => !known.current.has(x.id));
        if (fresh.length) {
          window.dispatchEvent(new CustomEvent('nd-notif', { detail: fresh }));
          const f = fresh[0];
          toast(fresh.length > 1 ? `${f.title} (+${fresh.length - 1})` : f.title);
          if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
            try { new Notification(f.title, { body: f.body || '', tag: f.id }); } catch { /* navigateur sans support */ }
          }
        }
      }
      known.current = new Set(n.map(x => x.id));
    } catch { /* hors ligne : on réessaie au prochain tour */ }
  }, [enabled, toast]);

  useEffect(() => {
    if (!enabled) return;
    let stop = false;
    const tick = async () => { await load(); if (!stop) timer.current = setTimeout(tick, document.hidden ? 15000 : 4000); };
    tick();
    const vis = () => { if (!document.hidden) { clearTimeout(timer.current); tick(); } };
    document.addEventListener('visibilitychange', vis);
    return () => { stop = true; clearTimeout(timer.current); document.removeEventListener('visibilitychange', vis); };
  }, [enabled, load]);

  // badge dans le titre de l'onglet : « (2) Nous deux »
  useEffect(() => { document.title = list.length ? `(${list.length}) ${BASE_TITLE}` : BASE_TITLE; }, [list.length]);

  const read = useCallback(async body => {
    setList(l => body.all ? [] : l.filter(x => (body.id ? x.id !== body.id : x.gameId !== body.gameId)));
    try { await api('/notifications/read', body); } catch { /* sera corrigé au prochain tour */ }
  }, []);
  return { list, count: list.length, read, reload: load };
}

export function NotifBell({ count, onClick, className = '' }) {
  return (
    <button className={'bell ' + className} onClick={onClick} aria-label={count ? `Notifications : ${count} non lue${count > 1 ? 's' : ''}` : 'Notifications'}>
      <Icon.bell />{count > 0 && <span className="bell-n" aria-hidden="true">{count > 9 ? '9+' : count}</span>}
    </button>
  );
}

export function NotifPanel({ n, onClose, onOpenGame }) {
  const toast = useToast();
  const [perm, setPerm] = useState(() => ('Notification' in window ? Notification.permission : 'unsupported'));
  async function open(x) {
    await n.read({ id: x.id });
    if (!x.gameId) return;
    if (x.kind === 'invite') {
      try {
        const inv = (await api('/invites')).invites.find(i => i.gameId === x.gameId);
        if (inv) await api(`/invites/${inv.id}/accept`, {});
      } catch (e) { toast(e.message, false); }
    }
    onClose(); onOpenGame(x.gameId);
  }
  async function allow() { try { setPerm(await Notification.requestPermission()); } catch { /* refusé */ } }
  return (
    <Modal onClose={onClose} labelledBy="notif-title" title="Notifications" className="notif-modal"
      footer={n.count > 0 ? <><button className="btn ghost" onClick={() => n.read({ all: true })}>Tout marquer comme lu</button><button className="btn" onClick={onClose}>Fermer</button></> : <button className="btn" onClick={onClose}>Fermer</button>}>
      {perm === 'default' && (
        <div className="notif-allow">
          <Icon.bell /><span>Reçois aussi les notifications sur cet appareil quand l'application est en arrière-plan.</span>
          <button className="btn sm" onClick={allow}>Activer</button>
        </div>
      )}
      {n.list.length === 0 ? (
        <div className="empty"><span className="empty-ic"><Icon.check /></span><h3 className="h3">Tout est lu</h3><p className="muted">Les invitations et les nouvelles de tes parties arrivent ici en direct.</p></div>
      ) : (
        <ul className="notif-list">{n.list.map(x => {
          const Ic = KIND_IC[x.kind] || Icon.bell;
          return (
            <li key={x.id}>
              <button className="notif-item" onClick={() => open(x)}>
                {x.from ? <Avatar id={x.from.pseudo} name={x.from.prenom} /> : <span className="notif-ic"><Ic /></span>}
                <span className="notif-txt"><b>{x.title}</b>{x.body && <span>{x.body}</span>}<small>{ago(x.at)}{x.kind === 'invite' ? ' · touche pour rejoindre' : x.gameId ? ' · touche pour ouvrir' : ''}</small></span>
              </button>
              <button className="icon-btn notif-x" onClick={() => n.read({ id: x.id })} aria-label="Marquer comme lu"><Icon.x /></button>
            </li>
          );
        })}</ul>
      )}
    </Modal>
  );
}

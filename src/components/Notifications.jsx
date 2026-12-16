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
/* ---------- push : notifications du téléphone, même application fermée ---------- */
const swOk = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
const b64 = s => { const p = '='.repeat((4 - s.length % 4) % 4); const r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(r, c => c.charCodeAt(0)); };
export async function registerSW() {
  if (!('serviceWorker' in navigator)) return null;
  try { return await navigator.serviceWorker.register('/sw.js', { scope: '/' }); } catch { return null; }
}
// état sur cet appareil : 'unsupported' | 'ios-install' | 'off' | 'denied' | 'on' | 'unavailable'
export async function pushState() {
  if (isIOS() && !standalone()) return 'ios-install';
  if (!swOk()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await navigator.serviceWorker.getRegistration('/');
  const sub = reg && await reg.pushManager.getSubscription();
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}
export async function enablePush() {
  if (!swOk()) throw new Error('Ce navigateur ne gère pas les notifications push.');
  const { key } = await api('/push/key');
  if (!key) return 'unavailable';
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return perm === 'denied' ? 'denied' : 'off';
  const reg = (await registerSW()) && await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub, key)) { await sub.unsubscribe(); sub = null; }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(key) });
  await api('/push/subscribe', { subscription: sub.toJSON() });
  return 'on';
}
const sameKey = (sub, key) => { try { const a = new Uint8Array(sub.options.applicationServerKey); const b = b64(key); return a.length === b.length && a.every((x, i) => x === b[i]); } catch { return true; } };
export async function disablePush() {
  const reg = 'serviceWorker' in navigator && await navigator.serviceWorker.getRegistration('/');
  const sub = reg && await reg.pushManager.getSubscription();
  if (sub) { try { await api('/push/unsubscribe', { endpoint: sub.endpoint }); } catch { /* déjà déconnecté */ } await sub.unsubscribe(); }
  return 'off';
}
// à la connexion : si l'appareil a déjà accepté, on rattache l'abonnement au compte connecté
export async function syncPush() {
  if (!swOk() || Notification.permission !== 'granted') return;
  if (isIOS() && !standalone()) return;
  try { await enablePush(); } catch { /* sans gravité */ }
}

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
          if (document.hidden && 'Notification' in window && Notification.permission === 'granted' && !(await navigator.serviceWorker?.getRegistration('/').then(r => r && r.pushManager.getSubscription()).catch(() => null))) {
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
  const [push, setPush] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { pushState().then(setPush); }, []);
  async function open(x) {
    await n.read({ id: x.id });
    if (x.url) { onClose(); window.location.assign(x.url); return; }
    if (!x.gameId) return;
    if (x.kind === 'invite') {
      try {
        const inv = (await api('/invites')).invites.find(i => i.gameId === x.gameId);
        if (inv) await api(`/invites/${inv.id}/accept`, {});
      } catch (e) { toast(e.message, false); }
    }
    onClose(); onOpenGame(x.gameId);
  }
  async function allow() {
    setBusy(true);
    try { const st = await enablePush(); setPush(st); if (st === 'on') toast('Notifications activées sur cet appareil'); else if (st === 'unavailable') toast('Les notifications push ne sont pas encore configurées sur le serveur.', false); }
    catch (e) { toast(e.message, false); }
    setBusy(false);
  }
  async function off() { setBusy(true); setPush(await disablePush()); toast('Notifications désactivées sur cet appareil'); setBusy(false); }
  return (
    <Modal onClose={onClose} labelledBy="notif-title" title="Notifications" className="notif-modal"
      footer={n.count > 0 ? <><button className="btn ghost" onClick={() => n.read({ all: true })}>Tout marquer comme lu</button><button className="btn" onClick={onClose}>Fermer</button></> : <button className="btn" onClick={onClose}>Fermer</button>}>
      {push === 'off' && (
        <div className="notif-allow">
          <Icon.bell /><span><b>Reçois les notifications sur ton téléphone</b>, même quand l'application est fermée.</span>
          <button className="btn sm" disabled={busy} onClick={allow}>{busy ? 'Un instant…' : 'Activer'}</button>
        </div>
      )}
      {push === 'ios-install' && (
        <div className="notif-allow">
          <Icon.bell /><span><b>Sur iPhone</b> : touche <b>Partager</b> puis <b>Sur l'écran d'accueil</b>, ouvre Nous Deux depuis l'icône, puis reviens ici pour activer les notifications.</span>
        </div>
      )}
      {push === 'denied' && (
        <div className="notif-allow muted-box">
          <Icon.bell /><span>Les notifications sont bloquées pour ce site. Autorise-les dans les réglages du navigateur (cadenas à côté de l'adresse), puis reviens ici.</span>
        </div>
      )}
      {push === 'on' && (
        <div className="notif-on"><Icon.check /><span>Notifications activées sur cet appareil</span><button className="link sm" disabled={busy} onClick={off}>Désactiver</button></div>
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

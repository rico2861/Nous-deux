import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api, useToast, Icon } from '../lib.jsx';

// Réduit la photo (1600 px max, JPEG) avant l'envoi : plus rapide, et les données cachées
// de l'appareil (position GPS, modèle de téléphone…) disparaissent au passage.
export async function compressImage(file, max = 1600, quality = 0.82) {
  if (!/^image\//.test(file.type)) throw new Error('Choisis une image.');
  if (file.size > 25 * 1024 * 1024) throw new Error('Cette image est trop lourde.');
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  if (!bmp) throw new Error('Ce format d\'image n\'est pas pris en charge.');
  const r = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * r); c.height = Math.round(bmp.height * r);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  let q = quality, url = c.toDataURL('image/jpeg', q);
  while (url.length > 2_400_000 && q > 0.4) { q -= 0.12; url = c.toDataURL('image/jpeg', q); }
  return url;
}

// Choix + aperçu + légende + envoi d'une photo pour un défi.
export function PhotoPicker({ onSend, busy }) {
  const toast = useToast();
  const input = useRef(null);
  const [data, setData] = useState(null);
  const [caption, setCaption] = useState('');
  const [working, setWorking] = useState(false);
  async function pick(e) {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    setWorking(true);
    try { setData(await compressImage(f)); } catch (x) { toast(x.message, false); }
    setWorking(false);
  }
  return (
    <div className="photo-pick">
      <input ref={input} type="file" accept="image/*" onChange={pick} hidden />
      {!data ? (
        <button type="button" className="drop" onClick={() => input.current?.click()} disabled={working}>
          <span className="game-ic lg dark"><Icon.camera /></span>
          <b>{working ? 'Préparation…' : 'Prendre ou choisir une photo'}</b>
          <span className="muted">JPEG, PNG ou WebP. Pas de nudité : chaque photo peut être signalée.</span>
        </button>
      ) : (
        <div className="preview fade">
          <img src={data} alt="Aperçu de ta photo" />
          <button type="button" className="btn ghost sm" onClick={() => setData(null)}>Changer</button>
        </div>
      )}
      <label className="lbl" htmlFor="cap">Légende (facultatif)</label>
      <input id="cap" className="field" maxLength={140} value={caption} onChange={e => setCaption(e.target.value)} placeholder="Un petit mot avec ta photo" />
      <button className="btn full" style={{ marginTop: 12 }} disabled={!data || busy} onClick={() => onSend(data, caption.trim())}>{busy ? 'Envoi de la photo…' : 'Envoyer ma photo'}</button>
    </div>
  );
}

// Affichage d'une photo de partie : lien privé et temporaire, suppression (sa photo) ou signalement (celle des autres).
export function Photo({ mid, caption, own, name }) {
  const toast = useToast();
  const [gone, setGone] = useState(false);
  const [reported, setReported] = useState(false);
  const [big, setBig] = useState(false);
  const [direct, setDirect] = useState(false); // plan B : l'image passe par le serveur si le lien du stockage ne charge pas
  const [broken, setBroken] = useState(false);
  const src = `/api/media/${mid}${direct ? '?direct=1' : ''}`;
  if (!mid || mid === 'pending') return <div className="photo-box pending"><span className="pulse">Envoi de la photo…</span></div>;
  async function del() {
    try { await api(`/media/${mid}/delete`, {}); setGone(true); toast('Photo supprimée'); } catch (x) { toast(x.message, false); }
  }
  async function report() {
    try { await api(`/media/${mid}/report`, {}); setReported(true); toast('Merci, l\'administrateur va vérifier cette photo.'); } catch (x) { toast(x.message, false); }
  }
  return (
    <figure className="photo-box">
      {gone ? <div className="photo-gone">Photo supprimée</div>
        : <button className="photo-open" onClick={() => setBig(true)} aria-label="Voir la photo en plein écran">{broken ? <span className="photo-gone">Photo indisponible</span> : <img src={src} alt={caption ? caption : 'Photo de ' + (name || 'un joueur')} loading="lazy" onError={() => (direct ? setBroken(true) : setDirect(true))} />}</button>}
      {big && !broken && <Lightbox src={src} caption={caption} alt={caption || 'Photo de ' + (name || 'un joueur')} onClose={() => setBig(false)} />}
      {(caption || !gone) && <figcaption>
        {caption && <span>{caption}</span>}
        {!gone && (own
          ? <button className="icon-btn" onClick={del} aria-label="Supprimer ma photo" title="Supprimer ma photo"><Icon.trash /></button>
          : <button className="icon-btn" onClick={report} disabled={reported} aria-label="Signaler cette photo" title="Signaler cette photo"><Icon.flag /></button>)}
      </figcaption>}
    </figure>
  );
}

/* Plein écran : glisser vers le bas (ou le haut) pour fermer, toucher le fond, Échap ou le bouton ✕ */
export function Lightbox({ src, alt, caption, onClose }) {
  const [dy, setDy] = useState(0);
  const start = useRef(null);
  const closeBtn = useRef(null);
  useEffect(() => {
    const prev = document.activeElement; closeBtn.current?.focus();
    const key = e => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', key); document.body.style.overflow = 'hidden';
    return () => { removeEventListener('keydown', key); document.body.style.overflow = ''; prev?.focus?.(); };
  }, [onClose]);
  const down = e => { start.current = e.clientY; e.currentTarget.setPointerCapture?.(e.pointerId); };
  const move = e => { if (start.current != null) setDy(e.clientY - start.current); };
  const up = () => { if (start.current == null) return; start.current = null; if (Math.abs(dy) > 110) onClose(); else setDy(0); };
  const fade = Math.max(0.25, 1 - Math.abs(dy) / 500);
  return createPortal(
    <div className="lightbox" role="dialog" aria-modal="true" aria-label="Photo en plein écran" style={{ background: `rgba(8,6,12,${0.94 * fade})` }} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <button ref={closeBtn} className="lightbox-x" onClick={onClose} aria-label="Fermer">✕</button>
      <img src={src} alt={alt} draggable={false} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        style={{ transform: `translateY(${dy}px) scale(${1 - Math.min(Math.abs(dy), 300) / 1500})`, transition: start.current == null ? 'transform .25s ease' : 'none' }} />
      {caption && <p className="lightbox-cap">{caption}</p>}
      <p className="lightbox-hint">Glisse vers le bas pour fermer</p>
    </div>, document.body);
}

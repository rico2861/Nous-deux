import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../lib.jsx';

/* Fenêtre commune, adaptée à tous les écrans :
   - mobile : feuille qui monte du bas, poignée, boutons collés en bas (zone du pouce, encoche iPhone gérée) ;
   - tablette / ordinateur : fenêtre centrée ;
   - le contenu défile, l'en-tête et les boutons restent visibles ;
   - fermeture par Échap, par le fond ou par la croix ; la page derrière ne défile plus ;
   - le focus reste dans la fenêtre et revient où il était à la fermeture. */
let open = 0;
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

export default function Modal({ onClose, labelledBy, art, title, wide, footer, children, className = '' }) {
  const box = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const prev = document.activeElement;
    const y = window.scrollY;
    // bloque le défilement de la page (iOS compris) tant qu'une fenêtre est ouverte
    if (open++ === 0) Object.assign(document.body.style, { position: 'fixed', top: -y + 'px', left: '0', right: '0', overflow: 'hidden' });
    const first = box.current?.querySelector('[autofocus]') || box.current;
    first?.focus({ preventScroll: true });
    const key = e => {
      if (!box.current || box.current.closest('.modal-back')?.nextElementSibling?.classList.contains('modal-back')) return; // une autre fenêtre est au-dessus
      if (e.key === 'Escape') { e.stopPropagation(); close.current?.(); }
      if (e.key === 'Tab') {
        const els = [...box.current.querySelectorAll(FOCUSABLE)].filter(el => el.offsetParent !== null);
        if (!els.length) return;
        const a = els[0], z = els[els.length - 1];
        if (e.shiftKey && (document.activeElement === a || document.activeElement === box.current)) { e.preventDefault(); z.focus(); }
        else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
      }
    };
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('keydown', key);
      if (--open === 0) {
        const top = -parseInt(document.body.style.top || '0', 10) || 0;
        Object.assign(document.body.style, { position: '', top: '', left: '', right: '', overflow: '' });
        window.scrollTo(0, top);
      }
      prev?.focus?.({ preventScroll: true });
    };
  }, []);

  return createPortal(
    <div className="modal-back" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={'modal' + (wide ? ' wide' : '') + (className ? ' ' + className : '')} role="dialog" aria-modal="true" aria-labelledby={labelledBy} tabIndex={-1} ref={box}>
        <span className="modal-grip" aria-hidden="true" />
        {art ? (
          <div className="modal-art" style={{ background: art.bg }}>{art.icon}<button className="modal-x" onClick={onClose} aria-label="Fermer"><Icon.x /></button></div>
        ) : title ? (
          <div className="modal-head"><h2 id={labelledBy} className="h2">{title}</h2><button className="icon-btn" onClick={onClose} aria-label="Fermer"><Icon.x /></button></div>
        ) : null}
        <div className="modal-scroll"><div className="modal-body">{children}</div></div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

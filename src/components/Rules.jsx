import { useEffect, useRef } from 'react';
import { MODE } from '../../shared/content.js';
import { META, artOf, Icon, GameIcon } from '../lib.jsx';

// Fenêtre « Règles du jeu » : but, déroulement, score. Se ferme avec Échap ou en touchant le fond.
export default function Rules({ mode, onClose, onPlay }) {
  const m = MODE[mode], meta = META[mode];
  const box = useRef(null);
  useEffect(() => {
    const prev = document.activeElement;
    box.current?.focus();
    const key = e => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', key); document.body.style.overflow = ''; prev?.focus?.(); };
  }, [onClose]);
  if (!m || !meta) return null;
  return (
    <div className="modal-back" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="rules-title" tabIndex={-1} ref={box}>
        <div className="modal-art" style={{ background: artOf(mode) }}><GameIcon mode={mode} className="xl" /><button className="modal-x" onClick={onClose} aria-label="Fermer"><Icon.x /></button></div>
        <div className="modal-body">
          <span className="tag">{meta.cat}{m.trend && meta.cat !== 'Tendance' ? ' · Tendance' : ''}</span>
          <h2 id="rules-title" className="h2">Règles : {m.t}</h2>
          <p className="muted" style={{ marginTop: 6 }}>{meta.how}</p>
          <ul className="facts"><li><Icon.list />{meta.q} questions</li><li><Icon.clock />environ {meta.min} min</li><li><Icon.users />{m.k === 'q25' ? '2 joueurs' : '2 à 8 joueurs'}</li></ul>
          <h3 className="h3">Comment jouer</h3>
          <ol className="rules-list">{meta.rules.map((r, k) => <li key={k}><span>{k + 1}</span>{r}</li>)}</ol>
          <h3 className="h3">Score et fin de partie</h3>
          <p className="muted" style={{ marginTop: 4 }}>{meta.score}</p>
          <div className="row" style={{ marginTop: 18, justifyContent: 'flex-end' }}>
            <button className="btn ghost" onClick={onClose}>Fermer</button>
            {onPlay && <button className="btn" onClick={onPlay}>Lancer une partie</button>}
          </div>
        </div>
      </div>
    </div>
  );
}

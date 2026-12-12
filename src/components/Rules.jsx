import { MODE } from '../../shared/content.js';
import { META, artOf, Icon, GameIcon } from '../lib.jsx';
import Modal from './Modal.jsx';

// Fenêtre « Règles du jeu » : but, déroulement, score. Se ferme avec Échap ou en touchant le fond.
export default function Rules({ mode, onClose, onPlay }) {
  const m = MODE[mode], meta = META[mode];
  if (!m || !meta) return null;
  return (
    <Modal onClose={onClose} labelledBy="rules-title" art={{ bg: artOf(mode), icon: <GameIcon mode={mode} className="xl" /> }}
      footer={<>
        <button className="btn ghost" onClick={onClose}>Fermer</button>
        {onPlay && <button className="btn" onClick={onPlay}>Lancer une partie</button>}
      </>}>
          <span className="tag">{meta.cat}{m.trend && meta.cat !== 'Tendance' ? ' · Tendance' : ''}</span>
          <h2 id="rules-title" className="h2">Règles : {m.t}</h2>
          <p className="muted" style={{ marginTop: 6 }}>{meta.how}</p>
          <ul className="facts"><li><Icon.list />{meta.q} questions</li><li><Icon.clock />environ {meta.min} min</li><li><Icon.users />{m.k === 'q25' ? '2 joueurs' : '2 à 8 joueurs'}</li></ul>
          <h3 className="h3">Comment jouer</h3>
          <ol className="rules-list">{meta.rules.map((r, k) => <li key={k}><span>{k + 1}</span>{r}</li>)}</ol>
          <h3 className="h3">Score et fin de partie</h3>
          <p className="muted" style={{ marginTop: 4 }}>{meta.score}</p>
    </Modal>
  );
}

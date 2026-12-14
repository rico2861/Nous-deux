import { StrictMode, Component } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { ToastProvider, Hearts } from './lib.jsx';
import { ConfirmProvider } from './components/ui.jsx';
import './tokens.css';
import './styles.css';
import './ui.css';

// Erreurs du navigateur : envoyées au journal de l'administration (Système → Journal des erreurs),
// jamais affichées dans la console en production. 5 au plus par page, sans doublon ; le serveur masque toute donnée personnelle.
const sent = new Set();
function report(msg, where, stack) {
  const k = String(msg || '').slice(0, 200);
  if (!k || sent.size >= 5 || sent.has(k)) return;
  sent.add(k);
  try {
    fetch('/api/log/client', { method: 'POST', keepalive: true, credentials: 'same-origin', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ msg: k, where: String(where || '').replace(location.origin, '').slice(0, 120), page: location.pathname, stack: String(stack || '').replace(new RegExp(location.origin, 'g'), '').slice(0, 600) }) }).catch(() => {});
  } catch { /* hors ligne */ }
}
const PROD = import.meta.env.PROD;
// en production, la console reste vide : les erreurs signalées par React ou les bibliothèques vont au journal
if (PROD) {
  const mute = () => {};
  for (const k of ['log', 'info', 'debug', 'warn', 'trace', 'table']) console[k] = mute;
  console.error = (...a) => { const e = a.find(x => x instanceof Error); report(e?.message || a.map(String).join(' ').slice(0, 200), 'console', e?.stack); };
}
addEventListener('error', e => { if (e.message) { report(e.message, `${e.filename || ''}:${e.lineno || ''}`, e.error?.stack); if (PROD) e.preventDefault(); } });
addEventListener('unhandledrejection', e => { const r = e.reason; if (r && !r.status) report(r.message || String(r), 'promesse', r.stack); if (PROD) e.preventDefault(); });

// écran de secours : l'application ne reste jamais blanche, et le joueur peut donner la référence au support
class Guard extends Component {
  constructor(p) { super(p); this.state = { err: null }; }
  static getDerivedStateFromError(err) { return { err }; }
  componentDidCatch(err, info) { report(err?.message || String(err), 'rendu', `${err?.stack || ''}\n${info?.componentStack || ''}`); }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div className="crash" role="alert">
        <h1 className="h2">Oups, un problème est survenu</h1>
        <p className="muted">L'équipe est prévenue automatiquement. Recharge la page pour continuer à jouer.</p>
        <button className="btn" onClick={() => location.reload()}>Recharger</button>
      </div>
    );
  }
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ToastProvider>
      <ConfirmProvider><Guard><App /></Guard></ConfirmProvider>
      <Hearts />
    </ToastProvider>
  </StrictMode>,
);

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { ToastProvider, Hearts } from './lib.jsx';
import './styles.css';
import { track } from './components/Social.jsx';

// journal d'erreurs du navigateur : 5 au plus par page, sans doublon ; le serveur masque toute donnée personnelle
const sent = new Set();
function report(msg, where) {
  const k = String(msg).slice(0, 120);
  if (sent.size >= 5 || sent.has(k)) return;
  sent.add(k);
  track('client_error', null, { msg: k, where: String(where || '').replace(location.origin, '').slice(0, 80), page: location.pathname });
}
addEventListener('error', e => { if (e.message) report(e.message, `${e.filename || ''}:${e.lineno || ''}`); });
addEventListener('unhandledrejection', e => { const r = e.reason; if (r && !r.status) report(r.message || String(r), 'promesse'); });

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ToastProvider>
      <App />
      <Hearts />
    </ToastProvider>
  </StrictMode>,
);

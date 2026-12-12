import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

/* ---------- API ---------- */
export async function api(path, body, method) {
  let r;
  try {
    r = await fetch('/api' + path, {
      method: method || (body ? 'POST' : 'GET'),
      credentials: 'same-origin',
      headers: body ? { 'content-type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw Object.assign(new Error('Connexion impossible. Vérifie ton internet et réessaie.'), { status: 0 });
  }
  let d = {};
  try { d = await r.json(); } catch { /* réponse vide */ }
  if (!r.ok) throw Object.assign(new Error(d.error || (r.status >= 500 ? 'Le serveur a un souci. Réessaie dans un instant.' : 'Une erreur est survenue.')), { status: r.status });
  return d;
}

/* ---------- petits outils ---------- */
// Mémoire de l'onglet seulement : tout est effacé quand on ferme la fenêtre.
export const store = {
  get(k, d) { try { return JSON.parse(sessionStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* stockage indisponible */ } },
};
// Anciennes données gardées par les versions précédentes : on les efface.
try { ['nd-me', 'nd-email'].forEach(k => localStorage.removeItem(k)); Object.keys(localStorage).filter(k => k.startsWith('nd-v-')).forEach(k => localStorage.removeItem(k)); } catch { /* ignore */ }

// Fiche de chaque jeu pour le catalogue : catégorie, durée, nombre de questions.
export const META = {
  q25: { cat: 'Devinette', min: 10, q: 25, how: 'L\'un choisit un mot secret, l\'autre pose jusqu\'à 25 questions en oui ou non pour le trouver. Comme une conversation.' },
  fid: { cat: 'Confiance', min: 6, q: 10, how: 'Chacun dit ce qu\'il ferait dans 10 situations délicates. Score de fidélité pour chacun.' },
  know: { cat: 'Connaissance', min: 7, q: 10, how: 'Réponds pour toi, puis devine la réponse de l\'autre. Qui connaît le mieux l\'autre ?' },
  q36: { cat: 'Intime', min: 25, q: 12, how: 'Questions ouvertes, de plus en plus personnelles. Prenez le temps de lire les réponses.' },
  truth: { cat: 'Soirée', min: 15, q: 8, how: 'Vérités et petits défis. Écris ta réponse ou raconte comment tu as relevé le défi.' },
  never: { cat: 'Soirée', min: 5, q: 10, how: '« Je n\'ai jamais… » : avoue si tu l\'as déjà fait. Les surprises sont garanties.' },
  sync: { cat: 'Complicité', min: 5, q: 10, how: 'Vos goûts et vos envies. Chaque réponse identique fait monter votre score.' },
  who: { cat: 'Complicité', min: 5, q: 10, how: 'Chacun désigne qui est le plus jaloux, le plus têtu… Êtes-vous d\'accord ?' },
  blind: { cat: 'Souvenirs', min: 8, q: 8, how: 'Écris un titre de chanson pour chaque moment. Même chanson = point gagné.' },
  compli: { cat: 'Tendresse', min: 8, q: 8, how: 'Un compliment précis et sincère à chaque question. Interdit de faire générique.' },
  emoji: { cat: 'Texto', min: 5, q: 8, how: 'Décris un souvenir ou une envie uniquement avec des emojis.' },
  riddle: { cat: 'Réflexion', min: 6, q: 10, how: 'Dix devinettes : le plus vif et le plus juste gagne.' },
};
export const CATS = ['Tous', ...new Set(Object.values(META).map(m => m.cat))];
const COLORS = ['#ff5a6e', '#2f7a57', '#c98a00', '#4a6fa5', '#a0527a', '#3a8f8a', '#8a6d3b', '#6b5ca5'];
export const colorOf = id => COLORS[[...String(id)].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];
export const greet = () => { const h = new Date().getHours(); return h < 12 ? 'Bonjour' : h < 18 ? 'Bon après-midi' : 'Bonsoir'; };
export const normId = v => { v = String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (v.startsWith('ND')) v = v.slice(2); return v.length === 5 ? 'ND-' + v : null; };
export const setUrl = q => { try { history.replaceState(null, '', location.pathname + (q || '')); } catch { /* ignore */ } };

// Dégradés des cartes de jeu, façon application de rencontre.
export const ART = {
  q25: ['#7f5af0', '#ff4f6d'],
  fid: ['#ff416c', '#ff4b2b'], know: ['#f857a6', '#ff5858'], q36: ['#f7971e', '#ffd200'], truth: ['#11998e', '#38ef7d'],
  never: ['#8e2de2', '#f15f79'], sync: ['#ff5a6e', '#ff8a5b'], who: ['#2193b0', '#6dd5ed'], blind: ['#cc2b5e', '#753a88'],
  compli: ['#ee9ca7', '#f6a35b'], emoji: ['#56ab2f', '#a8e063'], riddle: ['#4568dc', '#b06ab3'],
};
export const artOf = id => `linear-gradient(150deg, ${(ART[id] || ART.sync)[0]}, ${(ART[id] || ART.sync)[1]})`;

export function Avatar({ id, name, size }) {
  return <span className={'av' + (size ? ' ' + size : '')} style={{ background: colorOf(id) }} aria-hidden="true">{(name || '?').trim().charAt(0).toUpperCase()}</span>;
}

/* ---------- messages flottants ---------- */
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }) {
  const [list, setList] = useState([]);
  const push = useCallback((text, ok = true) => {
    const id = Math.random();
    setList(l => [...l, { id, text, ok }]);
    setTimeout(() => setList(l => l.filter(t => t.id !== id)), 3000);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status">{list.map(t => <div key={t.id} className={'toast' + (t.ok ? '' : ' bad')}>{t.text}</div>)}</div>
    </ToastCtx.Provider>
  );
}

/* ---------- pluie de cœurs ---------- */
let fire = () => {};
export const burst = n => fire(n);
export function Hearts() {
  const ref = useRef(null);
  useEffect(() => {
    const cv = ref.current, cx = cv.getContext('2d');
    let P = [], run = false;
    const size = () => { const d = devicePixelRatio || 1; cv.width = cv.clientWidth * d; cv.height = cv.clientHeight * d; cx.setTransform(d, 0, 0, d, 0, 0); };
    const ro = new ResizeObserver(size); ro.observe(cv);
    const tick = () => {
      cx.clearRect(0, 0, cv.clientWidth, cv.clientHeight); P = P.filter(p => p.l > 0);
      for (const p of P) {
        p.x += p.vx; p.y += p.vy; p.vy += .25; p.l -= .013;
        cx.save(); cx.globalAlpha = Math.max(p.l, 0); cx.fillStyle = p.c; cx.translate(p.x, p.y); cx.scale(p.s / 16, p.s / 16);
        cx.beginPath(); cx.moveTo(0, 4); cx.bezierCurveTo(-8, -4, -6, -11, 0, -6); cx.bezierCurveTo(6, -11, 8, -4, 0, 4); cx.fill(); cx.restore();
      }
      if (P.length) requestAnimationFrame(tick); else run = false;
    };
    fire = (n = 30) => {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const W = cv.clientWidth, H = cv.clientHeight;
      for (let i = 0; i < n; i++) P.push({ x: W / 2 + (Math.random() - .5) * W * .5, y: H * .6, vx: (Math.random() - .5) * 6, vy: -(Math.random() * 8 + 5), s: Math.random() * 12 + 10, l: 1, c: ['#ff5a6e', '#ff8a5b', '#ffd56b', '#f857a6'][i % 4] });
      if (!run) { run = true; requestAnimationFrame(tick); }
    };
    return () => { ro.disconnect(); fire = () => {}; };
  }, []);
  return <canvas ref={ref} className="fx" aria-hidden="true" />;
}

/* ---------- icônes ---------- */
const I = p => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p} />;
export const Icon = {
  flame: () => <I><path d="M12 22c4.4 0 7-2.9 7-6.6 0-3.8-2.6-6.2-4.5-8.9-.5 2.2-1.6 3.6-3 4.4C11.5 7.4 10 4.6 8 2c-.3 3.8-3 6.4-3 10.6C5 18.6 7.6 22 12 22z" /></I>,
  chat: () => <I><path d="M21 12a8 8 0 0 1-11.5 7.2L4 21l1.8-5.3A8 8 0 1 1 21 12z" /></I>,
  user: () => <I><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></I>,
  chart: () => <I><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></I>,
  back: () => <I><path d="M15 5l-7 7 7 7" /></I>,
  x: () => <I><path d="M6 6l12 12M18 6L6 18" /></I>,
  heart: () => <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 21s-7.5-4.6-9.6-9.3C.9 8.2 3 4.5 6.6 4.5c2.1 0 3.6 1.2 4.4 2.6.8-1.4 2.3-2.6 4.4-2.6 3.6 0 5.7 3.7 4.2 7.2C19.5 16.4 12 21 12 21z" /></svg>,
  prev: () => <I><path d="M9 14l-5-5 5-5" /><path d="M4 9h11a5 5 0 0 1 0 10h-3" /></I>,
  chev: () => <I><path d="M9 5l7 7-7 7" /></I>,
  home: () => <I><path d="M3 11l9-7 9 7" /><path d="M5 10v10h14V10" /><path d="M10 20v-6h4v6" /></I>,
  grid: () => <I><rect x="3" y="3" width="7" height="7" rx="2" /><rect x="14" y="3" width="7" height="7" rx="2" /><rect x="3" y="14" width="7" height="7" rx="2" /><rect x="14" y="14" width="7" height="7" rx="2" /></I>,
  logout: () => <I><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" /><path d="M10 17l-5-5 5-5" /><path d="M5 12h11" /></I>,
  clock: () => <I><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></I>,
  users: () => <I><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c1-3.5 3.6-5.5 6.5-5.5s5.5 2 6.5 5.5" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7" /><path d="M18.5 14.8c1.6.8 2.6 2.6 3 5.2" /></I>,
  list: () => <I><path d="M9 6h11M9 12h11M9 18h11" /><circle cx="4.5" cy="6" r="1" /><circle cx="4.5" cy="12" r="1" /><circle cx="4.5" cy="18" r="1" /></I>,
  search: () => <I><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></I>,
  check: () => <I><path d="M5 12l5 5 9-10" /></I>,
  shield: () => <I><path d="M12 3l8 3v6c0 4.5-3.3 8.3-8 9-4.7-.7-8-4.5-8-9V6z" /><path d="M9 12l2 2 4-4" /></I>,
};

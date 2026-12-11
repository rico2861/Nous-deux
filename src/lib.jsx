import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

/* ---------- API ---------- */
export async function api(path, body, method) {
  const r = await fetch('/api' + path, {
    method: method || (body ? 'POST' : 'GET'),
    credentials: 'same-origin',
    headers: body ? { 'content-type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  let d = {};
  try { d = await r.json(); } catch { /* réponse vide */ }
  if (!r.ok) throw Object.assign(new Error(d.error || 'Problème de connexion.'), { status: r.status });
  return d;
}

/* ---------- petits outils ---------- */
export const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* stockage indisponible */ } },
};
const COLORS = ['#ff5a6e', '#2f7a57', '#c98a00', '#4a6fa5', '#a0527a', '#3a8f8a', '#8a6d3b', '#6b5ca5'];
export const colorOf = id => COLORS[[...String(id)].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];
export const greet = () => { const h = new Date().getHours(); return h < 12 ? 'Bonjour' : h < 18 ? 'Bon après-midi' : 'Bonsoir'; };
export const normId = v => { v = String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (v.startsWith('ND')) v = v.slice(2); return v.length === 5 ? 'ND-' + v : null; };
export const setUrl = q => { try { history.replaceState(null, '', location.pathname + (q || '')); } catch { /* ignore */ } };

// Dégradés des cartes de jeu, façon application de rencontre.
export const ART = {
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
};

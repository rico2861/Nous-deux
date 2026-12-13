/* Outils communs aux écrans des jeux en direct (constantes, formats, textes) */
import { itemOf as rawItem } from '../../../shared/content.js';

export const EMOJIS = ['😂', '❤️', '😳', '🔥'];
export const GRACE = 500;
export const buzz = ms => { try { navigator.vibrate?.(ms); } catch { /* ignore */ } };
export const uid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 12));
export const sec = ms => Math.max(0, Math.ceil(ms / 1000));
export const fmt = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
export const comma = x => String(x).replace('.', ',');
export const split = q => { const k = q.indexOf(' : '); return k > 0 ? [q.slice(0, k), q.slice(k + 3)] : ['', q]; };
export const itemOf = (G, r) => { const it = rawItem(G, r); return typeof it === 'string' ? { q: it } : it || { q: '' }; };

// « Tu n'as pas choisi à temps », « Nadia n'a pas… », « Personne n'a… »
export function lateText(late, n, meId, nameOf) {
  if (late.length === n) return 'Personne n\'a choisi à temps.';
  if (late.length === 1) return late[0].id === meId ? 'Tu n\'as pas choisi à temps.' : `${nameOf(late[0].id)} n'a pas choisi à temps.`;
  return late.map(p => (p.id === meId ? 'toi' : nameOf(p.id))).join(', ').replace(/^./, c => c.toUpperCase()) + ' n\'ont pas choisi à temps.';
}

export const HANDS = ['✊', '✋', '✌️'], HAND_NAMES = ['Pierre', 'Feuille', 'Ciseaux'];
export const TIER = ['Doux', 'Intime', 'Audacieux'];
export const TIER_INFO = [['🌸', 'Romantique et tendre'], ['🔥', 'Gestes, émotions, séduction'], ['🌶️', 'Séduction assumée, jamais explicite']];
export const tierItem = (it, L, r) => (it.tiers ? it.tiers[L.roundTier?.[r] ?? 0] || it : it);
export const KIND = { action: 'Action', verite: 'Vérité' };
export const CARD = { compliment: '💐 Compliment', confidence: '🤫 Confidence' };
export const kindOf = tv => (tv.card ? CARD[tv.card] : tv.duel ? 'Duel' : KIND[tv.kind]);
export const TV_GAMES = ['truth', 'avhot'];
export const LEVEL_GAMES = ['wyrhot', 'avhot', 'flirt'];
export const VERDICT = { yes: 'Exact', close: 'Presque', no: 'Raté' };

export const TRUTH = { done: 'Je l\'ai déjà fait', never: 'Jamais' };

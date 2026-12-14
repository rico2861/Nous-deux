/* Illustrations vectorielles de Nous Deux (aucun emoji) : vignettes de jeux, mains de Wòch Papye Sizo,
   icônes du Défi Mémoire, réactions, médailles et trophée. Nettes à toutes les tailles, légères, sans fichier. */
import { useId } from 'react';

const PAL = {
  domino: ['#14532d', '#16a34a', '#facc15'], rpsx: ['#0f766e', '#06b6d4', '#a5f3fc'], dames: ['#7c2d12', '#ea580c', '#fed7aa'],
  quiz: ['#1e3a8a', '#dc2626', '#bfdbfe'], othello: ['#052e16', '#15803d', '#bbf7d0'], memory: ['#4c1d95', '#f59e0b', '#ddd6fe'],
  tttx: ['#1e40af', '#06b6d4', '#bae6fd'], ttt: ['#3730a3', '#db2777', '#e0e7ff'], c4: ['#9f1239', '#f59e0b', '#fde68a'],
  hang: ['#831843', '#9333ea', '#f5d0fe'], rps: ['#065f46', '#0ea5e9', '#a7f3d0'],
};
const DEF = ['#312e81', '#6366f1', '#c7d2fe'];
export const HAS_ART = id => !!PAL[id];

function Motif({ mode, c }) {
  switch (mode) {
    case 'domino': return (<g>
      <g transform="rotate(-14 62 52)"><rect x="38" y="26" width="30" height="54" rx="7" fill="#fff" /><line x1="42" y1="53" x2="64" y2="53" stroke="#0b0d14" strokeWidth="2" />{[[47, 34], [59, 46], [53, 40], [47, 61], [59, 61], [47, 72], [59, 72]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="3.2" fill="#0b0d14" />)}</g>
      <g transform="rotate(10 104 50)"><rect x="90" y="22" width="30" height="54" rx="7" fill="#fff" /><line x1="94" y1="49" x2="116" y2="49" stroke="#0b0d14" strokeWidth="2" />{[[105, 35], [99, 58], [111, 58], [105, 66], [99, 68], [111, 68]].slice(0, 5).map(([x, y], i) => <circle key={i} cx={x} cy={y} r="3.2" fill="#0b0d14" />)}</g>
    </g>);
    case 'rpsx': case 'rps': return (<g>
      <g transform="translate(30 26) scale(.95)"><Fist fill="#fff" stroke={c[0]} /></g>
      <g transform="translate(86 22) scale(.95)"><Palm fill={c[2]} stroke={c[0]} /></g>
    </g>);
    case 'dames': return (<g>
      <g transform="translate(36 18)">{[...Array(16)].map((_, i) => <rect key={i} x={(i % 4) * 22} y={Math.floor(i / 4) * 16} width="22" height="16" fill={(i % 4 + Math.floor(i / 4)) % 2 ? '#7c2d12' : '#fed7aa'} />)}<rect width="88" height="64" fill="none" stroke="#fff" strokeWidth="3" rx="3" /></g>
      <circle cx="58" cy="42" r="9" fill="#fff" stroke="#0003" strokeWidth="2" /><circle cx="102" cy="58" r="9" fill="#1c1917" stroke="#fff" strokeWidth="2" /><circle cx="80" cy="74" r="9" fill="#fff" stroke="#0003" strokeWidth="2" /><path d="M75 74l3-4 2 3 2-3 3 4z" fill="#f59e0b" />
    </g>);
    case 'quiz': return (<g>
      <path d="M40 22h80a10 10 0 0 1 10 10v30a10 10 0 0 1-10 10H72l-16 12v-12H40a10 10 0 0 1-10-10V32a10 10 0 0 1 10-10z" fill="#fff" />
      <path d="M72 38a8 8 0 1 1 12 7c-3 2-4 3-4 6" fill="none" stroke={c[1]} strokeWidth="5" strokeLinecap="round" /><circle cx="80" cy="60" r="3.2" fill={c[1]} />
      <rect x="104" y="28" width="22" height="14" rx="3" fill={c[0]} /><rect x="104" y="35" width="22" height="7" fill="#dc2626" /><rect x="111" y="31" width="8" height="8" rx="1.5" fill="#fff" />
    </g>);
    case 'othello': return (<g>
      <rect x="40" y="16" width="80" height="68" rx="8" fill={c[0]} stroke="#fff6" strokeWidth="2" />
      {[[62, 40, 1], [86, 40, 0], [62, 62, 0], [86, 62, 1]].map(([x, y, w], i) => <circle key={i} cx={x} cy={y} r="10" fill={w ? '#fff' : '#0b0d14'} stroke="#0004" strokeWidth="2" />)}
      <circle cx="108" cy="62" r="5" fill="#fff8" />
    </g>);
    case 'memory': return (<g>
      <g transform="rotate(-10 58 52)"><rect x="40" y="24" width="36" height="50" rx="7" fill={c[1]} /><path d="M58 38l4 8 9 1-7 6 2 9-8-5-8 5 2-9-7-6 9-1z" fill="#fff" /></g>
      <g transform="rotate(8 102 50)"><rect x="84" y="22" width="36" height="50" rx="7" fill="#fff" /><path d="M102 36l4 8 9 1-7 6 2 9-8-5-8 5 2-9-7-6 9-1z" fill={c[1]} /></g>
    </g>);
    case 'tttx': case 'ttt': return (<g stroke="#fff" strokeWidth="4" strokeLinecap="round" fill="none">
      <path d="M68 20v62M92 20v62M46 42h68M46 62h68" strokeOpacity=".6" />
      <path d="M50 24l12 12M62 24L50 36" stroke={c[2]} /><circle cx="80" cy="52" r="7" /><path d="M98 66l12 12M110 66L98 78" stroke={c[2]} /><circle cx="56" cy="72" r="6" />
    </g>);
    case 'c4': return (<g><rect x="40" y="20" width="80" height="62" rx="8" fill="#1d4ed8" />{[...Array(12)].map((_, i) => <circle key={i} cx={52 + (i % 4) * 19} cy={33 + Math.floor(i / 4) * 18} r="7" fill={[5, 9, 10, 11].includes(i) ? '#ef4444' : [6, 7].includes(i) ? '#facc15' : '#0b1a4a'} />)}</g>);
    case 'hang': return (<g fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round"><path d="M50 84h40M62 84V22h34v10" /><circle cx="96" cy="40" r="7" /><path d="M96 47v16M96 52l-8 6M96 52l8 6" /><path d="M108 76h6M120 76h6M132 76h6" stroke={c[2]} /></g>);
    default: return (<g><circle cx="80" cy="50" r="24" fill="#fff" opacity=".95" /><path d="M71 39v22l19-11z" fill={c[0]} /></g>);
  }
}

/* Vignette de jeu : dégradé, halos, motif illustré */
export function GameArt({ mode, className = '', label }) {
  const id = useId().replace(/:/g, '');
  const c = PAL[mode] || DEF;
  return (
    <svg className={'g-art ' + className} viewBox="0 0 160 100" preserveAspectRatio="xMidYMid slice" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : 'true'}>
      <defs>
        <linearGradient id={'g' + id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={c[0]} /><stop offset="1" stopColor={c[1]} /></linearGradient>
        <filter id={'s' + id} x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="4" stdDeviation="4" floodOpacity=".28" /></filter>
      </defs>
      <rect width="160" height="100" fill={`url(#g${id})`} />
      <circle cx="140" cy="8" r="38" fill="#fff" opacity=".10" /><circle cx="12" cy="96" r="30" fill="#fff" opacity=".08" />
      <path d="M0 78 Q40 64 80 76 T160 70 V100 H0z" fill="#000" opacity=".10" />
      <g filter={`url(#s${id})`}><Motif mode={mode} c={c} /></g>
    </svg>
  );
}

/* Mains de Wòch Papye Sizo */
function Fist({ fill = '#fff', stroke = '#0f766e' }) {
  return <g fill={fill} stroke={stroke} strokeWidth="3" strokeLinejoin="round"><rect x="4" y="18" width="44" height="34" rx="12" /><path d="M8 22c0-6 4-9 9-9s9 3 9 9M18 20c0-6 4-9 9-9s9 3 9 9M28 22c0-6 4-9 9-9s9 3 9 9" fill="none" /><path d="M4 34c-4 0-6 3-6 7s4 8 10 6" /></g>;
}
function Palm({ fill = '#fff', stroke = '#0f766e' }) {
  return <g fill={fill} stroke={stroke} strokeWidth="3" strokeLinejoin="round"><path d="M10 60V30a5 5 0 0 1 10 0V12a5 5 0 0 1 10 0v-2a5 5 0 0 1 10 0v4a5 5 0 0 1 10 0v26l4-6a5 5 0 0 1 8 6L50 62a14 14 0 0 1-12 6H22a12 12 0 0 1-12-8z" /></g>;
}
function Scissors({ fill = '#fff', stroke = '#0f766e' }) {
  return <g fill={fill} stroke={stroke} strokeWidth="3" strokeLinejoin="round"><path d="M14 66V40a5 5 0 0 1 8-4L14 6a5 5 0 0 1 10-3l9 27 3-28a5 5 0 0 1 10 1l-3 34c4 0 7 3 7 7v10a14 14 0 0 1-14 14H24a10 10 0 0 1-10-2z" /></g>;
}
export function Hand({ sign, size = 64, tone = '#0f766e' }) {
  const fill = '#fff';
  return (
    <svg width={size} height={size} viewBox="-6 -6 72 82" aria-hidden="true" className="hand-svg">
      {sign === 'rock' ? <g transform="translate(4 8)"><Fist fill={fill} stroke={tone} /></g> : sign === 'paper' ? <Palm fill={fill} stroke={tone} /> : <Scissors fill={fill} stroke={tone} />}
    </svg>
  );
}

/* Icônes du Défi Mémoire (une par paire) */
const MEMO = {
  sun: <g><circle cx="12" cy="12" r="4.5" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" fill="none" /></g>,
  moon: <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />,
  star: <path d="M12 2.8l2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3L2.9 9.5l6.3-.9z" />,
  heart: <path d="M12 20s-7.5-4.6-9.5-9.3C1 7.2 3.2 4 6.6 4c2.1 0 3.7 1.2 5.4 3.2C13.7 5.2 15.3 4 17.4 4 20.8 4 23 7.2 21.5 10.7 19.5 15.4 12 20 12 20z" />,
  leaf: <path d="M20 4C10 4 4 9 4 16c0 2 .6 3.4 1.4 4.6C8 14 12 11 16 9c-4 3-7 7-9 12 1 .5 2.4 1 4 1 7 0 11-7 9-18z" />,
  drop: <path d="M12 2.5S5 10 5 15a7 7 0 0 0 14 0c0-5-7-12.5-7-12.5z" />,
  bolt: <path d="M13.5 2L4 13.5h6.5L9 22l11-12.5h-6.5z" />,
  crown: <path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z" />,
  anchor: <g fill="none"><circle cx="12" cy="5" r="2.5" /><path d="M12 7.5V21M7 11h10M4 14a8 8 0 0 0 16 0" /></g>,
  bell: <path d="M6 9a6 6 0 0 1 12 0c0 6.5 2.5 8 2.5 8h-17S6 15.5 6 9zm4 10.5a2 2 0 0 0 4 0" />,
  key: <g fill="none"><circle cx="8" cy="12" r="4" /><path d="M12 12h10M18 12v4M21 12v3" /></g>,
  cloud: <path d="M7 19a5 5 0 0 1-.5-10A6.5 6.5 0 0 1 19 9.5 4.8 4.8 0 0 1 18 19z" />,
  flame: <path d="M12 22c4.4 0 7-2.9 7-6.6 0-3.8-2.6-6.2-4.5-8.9-.5 2.2-1.6 3.6-3 4.4C11.5 7.4 10 4.6 8 2 7.7 6 5 8.6 5 13.3 5 18.5 8 22 12 22z" />,
  fish: <path d="M2 12c3-4.5 7-6 11-6 4 0 6.5 3 8 6-1.5 3-4 6-8 6-4 0-8-1.5-11-6zm-1 0l-1-4v8z" />,
  note: <path d="M9 18V5l11-2v13M9 18a3 3 0 1 1-3-3 3 3 0 0 1 3 3zm11-2a3 3 0 1 1-3-3 3 3 0 0 1 3 3z" />,
  gem: <path d="M6 3h12l4 6-10 12L2 9zM2 9h20M9 3l3 6 3-6M12 9v12" />,
  flower: <g><circle cx="12" cy="7" r="3.5" /><circle cx="17" cy="11" r="3.5" /><circle cx="15" cy="17" r="3.5" /><circle cx="9" cy="17" r="3.5" /><circle cx="7" cy="11" r="3.5" /><circle cx="12" cy="12.5" r="2.5" fill="#fff" /></g>,
  ball: <g><circle cx="12" cy="12" r="9.5" /><path d="M12 7l4 3-1.5 4.5h-5L8 10z" fill="#fff" /></g>,
};
const MEMO_COLOR = { sun: '#f59e0b', moon: '#6366f1', star: '#eab308', heart: '#e11d48', leaf: '#16a34a', drop: '#0ea5e9', bolt: '#f97316', crown: '#d97706', anchor: '#1e40af', bell: '#ca8a04', key: '#7c3aed', cloud: '#38bdf8', flame: '#ef4444', fish: '#0891b2', note: '#9333ea', gem: '#06b6d4', flower: '#db2777', ball: '#334155' };
export function MemoIcon({ k }) {
  const fillish = !['anchor', 'key', 'sun'].includes(k);
  return <svg viewBox="0 0 24 24" className="memo-ic" style={{ color: MEMO_COLOR[k] || '#4f46e5' }} aria-label={k}><g fill={fillish ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={fillish ? 0 : 2} strokeLinecap="round" strokeLinejoin="round">{MEMO[k] || MEMO.star}</g></svg>;
}

/* Réactions rapides (les valeurs envoyées au serveur restent les mêmes ; l'affichage est vectoriel) */
const R = (d, col) => ({ d, col });
export const REACT_ART = {
  '👏': R('M7 11l4-4a1.8 1.8 0 0 1 2.6 2.6l-1 1 3-3a1.8 1.8 0 0 1 2.6 2.6l-.6.6.6-.6a1.8 1.8 0 0 1 2.6 2.6l-6 6a6 6 0 0 1-8.5 0 6 6 0 0 1 0-8.5L9 8.4M3 6l2 1M6 3l1 2', '#f59e0b'),
  '😂': R('M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 14s1.5 3 4 3 4-3 4-3zM7.5 9.5l2 1M16.5 9.5l-2 1', '#eab308'),
  '🔥': R('M12 22c4.4 0 7-2.9 7-6.6 0-3.8-2.6-6.2-4.5-8.9-.5 2.2-1.6 3.6-3 4.4C11.5 7.4 10 4.6 8 2 7.7 6 5 8.6 5 13.3 5 18.5 8 22 12 22z', '#ef4444'),
  '😮': R('M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 17a2 2.5 0 1 0 0-5 2 2.5 0 0 0 0 5zM9 9h.01M15 9h.01', '#8b5cf6'),
  '😤': R('M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 16h8M7 8l3 2M17 8l-3 2', '#f97316'),
  '❤️': R('M12 20s-7.5-4.6-9.5-9.3C1 7.2 3.2 4 6.6 4c2.1 0 3.7 1.2 5.4 3.2C13.7 5.2 15.3 4 17.4 4 20.8 4 23 7.2 21.5 10.7 19.5 15.4 12 20 12 20z', '#e11d48'),
  '🤝': R('M2 11l4-4 4 2 3-2 4 1 5 4-4 5-3-1-2 2-3-1-2 1zM10 9l3 3M13 7l4 4', '#0ea5e9'),
  '👀': R('M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', '#4f46e5'),
};
export function ReactIcon({ e, size = 20 }) {
  const a = REACT_ART[e];
  if (!a) return null;
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ color: a.col }}><path d={a.d} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

/* Médailles et trophée */
export function Medal({ rank, size = 28 }) {
  const col = ['#f59e0b', '#94a3b8', '#c2410c'][rank - 1];
  if (!col) return <span className="rank-num">{rank}</span>;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-label={`${rank}e`} className="medal-svg">
      <path d="M7 2h4l2 6H9zM13 2h4l-2 6h-4z" fill={rank === 1 ? '#4f46e5' : rank === 2 ? '#06b6d4' : '#e11d48'} />
      <circle cx="12" cy="15" r="7" fill={col} /><circle cx="12" cy="15" r="5" fill="none" stroke="#fff8" strokeWidth="1.2" />
      <text x="12" y="18.2" textAnchor="middle" fontSize="8" fontWeight="800" fill="#fff" fontFamily="Inter, sans-serif">{rank}</text>
    </svg>
  );
}
export function TrophyArt({ size = 56, mode }) {
  const id = useId().replace(/:/g, '');
  const c = PAL[mode] || DEF;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="trophy-art">
      <defs><linearGradient id={'t' + id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={c[0]} /><stop offset="1" stopColor={c[1]} /></linearGradient>
        <linearGradient id={'o' + id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fde68a" /><stop offset="1" stopColor="#f59e0b" /></linearGradient></defs>
      <rect width="64" height="64" rx="18" fill={`url(#t${id})`} />
      <path d="M22 14h20v10a10 10 0 0 1-20 0z" fill={`url(#o${id})`} /><path d="M22 17h-5a5 5 0 0 0 6 7M42 17h5a5 5 0 0 1-6 7" fill="none" stroke="#fde68a" strokeWidth="2.5" />
      <path d="M29 33h6v7h-6z" fill="#f59e0b" /><rect x="23" y="40" width="18" height="6" rx="2" fill="#fde68a" /><path d="M32 18l1.4 2.9 3.1.4-2.3 2.1.6 3.1-2.8-1.5-2.8 1.5.6-3.1-2.3-2.1 3.1-.4z" fill="#fff" />
    </svg>
  );
}

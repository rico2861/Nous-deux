/* Composants d'interface réutilisables de Nous Deux (Design System).
   PageHeader, StatCard, EmptyState, LoadingSkeleton, ConfirmDialog (useConfirm), WalletBalanceCard,
   GameCard, PlayerCard, TournamentCard. Ils n'ajoutent aucune logique métier : ils présentent les données reçues. */
import { createContext, useCallback, useContext, useRef, useState } from 'react';
import Modal from './Modal.jsx';
import { Avatar, Icon } from '../lib.jsx';
import { GameArt, TrophyArt } from '../art.jsx';
import { MODE } from '../../shared/content.js';

export const fmt = n => Number(n || 0).toLocaleString('fr-FR', { maximumFractionDigits: 2 });

/* En-tête de page : surtitre, titre, description, actions à droite */
export function PageHeader({ eyebrow, title, desc, actions, children }) {
  return (
    <header className="ph">
      <div className="ph-txt">{eyebrow && <p className="eyebrow">{eyebrow}</p>}<h1 className="h1">{title}</h1>{desc && <p className="ph-desc">{desc}</p>}{children}</div>
      {actions && <div className="ph-act">{actions}</div>}
    </header>
  );
}

/* Indicateur chiffré */
export function StatCard({ label, value, tone, icon: Ic, hint }) {
  return (
    <div className={'stat' + (tone ? ' ' + tone : '')} title={hint}>
      {Ic && <span className="stat-ic"><Ic /></span>}
      <span className="stat-txt"><small>{label}</small><b>{value ?? '…'}</b></span>
    </div>
  );
}

/* Écran vide : explique et propose une vraie action */
export function EmptyState({ icon: Ic = Icon.spark, title, text, action }) {
  return (
    <div className="empty">
      <span className="empty-ic"><Ic /></span>
      {title && <b>{title}</b>}
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

/* Squelettes de chargement */
export function LoadingSkeleton({ rows = 3, height = 72, grid }) {
  return <div className={'sk-wrap' + (grid ? ' grid' : '')} aria-busy="true" aria-label="Chargement">{Array.from({ length: rows }, (_, i) => <div key={i} className="sk" style={{ height }} />)}</div>;
}

/* Boîte de confirmation (remplace window.confirm) : const ok = await confirm({ title, text, danger }) */
const ConfirmCtx = createContext(async () => false);
export const useConfirm = () => useContext(ConfirmCtx);
export function ConfirmProvider({ children }) {
  const [q, setQ] = useState(null);
  const res = useRef(null);
  const ask = useCallback(opts => new Promise(r => { res.current = r; setQ(typeof opts === 'string' ? { text: opts } : opts); }), []);
  const done = v => { res.current?.(v); res.current = null; setQ(null); };
  return (
    <ConfirmCtx.Provider value={ask}>
      {children}
      {q && (
        <Modal onClose={() => done(false)} title={q.title || 'Confirmer'} footer={<>
          <button className="btn ghost" onClick={() => done(false)}>{q.cancel || 'Annuler'}</button>
          <button className={'btn' + (q.danger ? ' danger' : '')} autoFocus onClick={() => done(true)}>{q.ok || 'Confirmer'}</button>
        </>}>
          <div className="confirm-body">{q.danger && <span className="confirm-ic"><Icon.shield /></span>}<p>{q.text}</p></div>
        </Modal>
      )}
    </ConfirmCtx.Provider>
  );
}

/* Carte de solde */
export function WalletBalanceCard({ balances, pending, onDeposit, onOpen, compact }) {
  return (
    <div className={'wbc' + (compact ? ' compact' : '')}>
      <button className="wbc-main" onClick={onOpen}>
        <small>Solde disponible</small>
        <b>{balances ? fmt(balances.available) : '…'} <em>HTG</em></b>
        <span>{pending ? 'Dépôt en cours de confirmation…' : balances?.reserved ? `${fmt(balances.reserved)} HTG réservés en partie` : 'Recharge avec MonCash en quelques secondes'}</span>
      </button>
      {onDeposit && <button className="wbc-dep" onClick={onDeposit}><Icon.plus />Déposer</button>}
    </div>
  );
}

/* Carte de jeu illustrée */
export function GameCard({ mode, sub, badge, onClick, disabled, children }) {
  return (
    <div className="ndg">
      <button className="ndg-hit" onClick={onClick} disabled={disabled} aria-label={`Jouer à ${MODE[mode]?.t || mode}`}>
        <span className="ndg-art"><GameArt mode={mode} />{badge && <em>{badge}</em>}</span>
        <span className="ndg-txt"><b>{MODE[mode]?.t || mode}</b>{sub && <small>{sub}</small>}</span>
      </button>
      {children}
    </div>
  );
}

/* Ligne joueur (classements, listes) */
export function PlayerCard({ id, name, handle, meta, rank, me, onClick, right }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag className={'pcard' + (me ? ' me' : '')} onClick={onClick}>
      {rank != null && <span className="pcard-rank">{rank}</span>}
      <Avatar id={id} name={name} />
      <span className="pcard-txt"><b>{me ? 'Toi' : name}</b>{(handle || meta) && <small>{handle ? '@' + handle : ''}{handle && meta ? ' · ' : ''}{meta}</small>}</span>
      {right}
    </Tag>
  );
}

/* Ligne tournoi */
export function TournamentCard({ t, href, onClick }) {
  const st = t.status === 'LIVE' ? ['En cours', 'live'] : t.status === 'REGISTRATION_OPEN' ? ['Inscriptions', 'open'] : t.status === 'COMPLETED' ? ['Terminé', 'done'] : ['Bientôt', 'soon'];
  return (
    <a className="tcard" href={href} onClick={onClick ? e => { e.preventDefault(); onClick(); } : undefined}>
      <TrophyArt size={52} mode={t.mode} />
      <span className="tcard-mid"><b>{t.name}</b><small>{t.game} · {t.registered}/{t.maxPlayers} joueurs</small></span>
      <span className="tcard-side"><span className={'ndp ' + st[1]}>{st[0]}</span><small>{t.prizeMode === 'cash' ? `${fmt(t.finance?.gross)} HTG` : 'Trophée'}</small></span>
    </a>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { api, useToast, Icon, usePages, Pager } from '../lib.jsx';
import Modal from '../components/Modal.jsx';
import { StatCard, EmptyState } from '../components/ui.jsx';

/* Wallet Nous Deux : argent réel uniquement (HTG).
   Tout ce qui est affiché vient du serveur ; rien n'est crédité avant que MonCash ait confirmé le paiement côté serveur.
   Un montant en attente ou réservé n'est jamais présenté comme disponible. */
const g = n => Number(n || 0).toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const when = t => (t ? new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const BACK = {
  retour: ['', 'Retour de MonCash : on vérifie ton paiement. Ton solde est crédité automatiquement dès la confirmation.'],
  session: ['err', 'Ce lien de paiement a déjà été utilisé. S\'il a été payé, il sera crédité une seule fois ; sinon crée un nouveau dépôt.'],
  expire: ['err', 'Ce paiement a expiré sans confirmation. Tu peux créer un nouveau dépôt.'],
  termine: ['', 'Ce paiement n\'est plus en attente : son statut est dans l\'historique.'],
  inconnu: ['err', 'Ce paiement n\'a pas été reconnu.'],
};
const OPEN = ['CREATED', 'PENDING', 'PROCESSING'];
const WD_LABEL = { REQUESTED: 'Demandé', UNDER_REVIEW: 'En vérification', APPROVED: 'Approuvé · envoi en cours', PROCESSING: 'Envoi en cours', PAID: 'Payé', REJECTED: 'Refusé', FAILED: 'Échoué', CANCELLED: 'Annulé' };
const ST_CLASS = { SUCCESS: 'ok', FAILED: 'err', EXPIRED: 'err', CANCELLED: 'mute', UNDER_REVIEW: 'warn', PENDING: 'wait', CREATED: 'wait', PROCESSING: 'wait', REFUND_PENDING: 'warn', REFUNDED: 'mute' };
const REASON = { amount_mismatch: 'montant reçu différent', currency_mismatch: 'devise incorrecte', provider_reference_reused: 'référence MonCash déjà utilisée', no_confirmation_before_expiry: 'aucune confirmation avant l\'échéance', no_moncash_payment_before_expiry: 'aucun paiement reçu avant l\'échéance', cancelled_by_user: 'annulé par toi', provider_unreachable: 'service de paiement injoignable', provider_status_undetermined: 'résultat à confirmer', not_created_at_gateway: 'paiement jamais créé', gateway_timeout: 'service de paiement trop lent' };
const FILTERS = { all: 'Tout', deposit: 'Dépôts', stake: 'Mises', gain: 'Gains', entry: 'Tournois', refund: 'Remboursements', withdrawal: 'Retraits', pending: 'En attente', failed: 'Échoués' };
const opTab = k => ({ deposit: 'deposit', stake_reserve: 'stake', stake_settle: 'gain', stake_refund: 'refund', entry_fee: 'entry', entry_refund: 'refund', prize: 'gain', withdrawal_hold: 'withdrawal', withdrawal: 'withdrawal', withdrawal_release: 'refund' })[k] || 'other';
const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/[^A-Za-z0-9_-]/g, '');
const CLOSED = {
  closed: 'Les dépôts sont momentanément fermés par l\'administration. Les parties gratuites restent ouvertes.',
  gateway: 'Le paiement MonCash n\'est pas encore branché sur le serveur. Le bouton s\'activera tout seul dès que la configuration sera en place.',
};

export default function Wallet() {
  const toast = useToast();
  const [d, setD] = useState(null);
  const [sheet, setSheet] = useState(null);       // 'deposit' | 'withdraw' | { detail }
  // paiement MonCash ouvert : on suit sa confirmation (aussi au retour, même si la page de retour DealPAM ne répond pas)
  const [watch, setWatch] = useState(() => { try { const w = JSON.parse(sessionStorage.getItem('nd-watch') || 'null'); return w && Date.now() - w.at < 30 * 60000 ? w : null; } catch { return null; } });
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const histRef = useRef(null);
  const params = useMemo(() => new URLSearchParams(location.search), []);
  const back = params.get('depot'), retPay = params.get('pay');
  const load = () => api('/wallet').then(w => { setD(w); dispatchEvent(new CustomEvent('nd-balance', { detail: { balances: w.balances, pending: w.payments.some(p => OPEN.includes(p.status)) } })); }).catch(e => toast(e.message, false));
  useEffect(() => {
    load();
    if (back || retPay) history.replaceState(null, '', '/wallet');
    // retour depuis la page de confirmation DealPAM : on revérifie ce paiement tout de suite
    if (retPay && /^NDW-[0-9a-f-]{36}$/.test(retPay)) api(`/wallet/deposit/${retPay}/verify`, {}).then(r => { if (r.payment.status === 'SUCCESS') setWatch(w => w || { id: r.payment.id, amount: r.payment.amount, at: Date.now() }); load(); }).catch(() => {});
    let want = params.get('action') === 'depot';
    try { if (sessionStorage.getItem('nd-open-deposit')) { want = true; sessionStorage.removeItem('nd-open-deposit'); } } catch { /* ignore */ }
    if (want) setSheet('deposit');
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const waiting = d?.payments.some(p => OPEN.includes(p.status));
  // dépôt en attente : vérification automatique côté serveur, sans action du joueur
  useEffect(() => { if (!waiting) return undefined; const i = setInterval(load, watch ? 3000 : 5000); return () => clearInterval(i); }, [waiting, !!watch]); // eslint-disable-line react-hooks/exhaustive-deps
  // retour sur l'onglet après avoir payé sur MonCash : on revérifie tout de suite
  useEffect(() => { const f = () => { if (document.visibilityState === 'visible') load(); }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const credited = useRef(null);
  useEffect(() => {
    if (!d) return;
    const ok = d.payments.find(p => p.status === 'SUCCESS' && p.confirmedAt && Date.now() - p.confirmedAt < 120000);
    if (ok && credited.current !== ok.id) { if (credited.current !== null) setWatch(w => w || { id: ok.id, amount: ok.amount, at: Date.now() }); credited.current = ok.id; }
    else if (credited.current === null) credited.current = '';
  }, [d]); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = useMemo(() => {
    if (!d) return [];
    const pays = d.payments.map(p => ({ key: p.id, at: p.createdAt, pay: p, tab: OPEN.includes(p.status) || p.status === 'UNDER_REVIEW' ? 'pending' : ['FAILED', 'EXPIRED', 'CANCELLED'].includes(p.status) ? 'failed' : 'deposit' }));
    const ops = d.operations.filter(o => o.kind !== 'deposit').map(o => ({ key: o.id, at: o.at, op: o, tab: opTab(o.kind) }));
    const wds = (d.withdrawals || []).map(w => ({ key: w.id, at: w.created_at, wd: w, tab: 'withdrawal' }));
    const all = [...pays, ...ops, ...wds].sort((a, b) => b.at - a.at);
    const ql = query.trim().toLowerCase();
    return all.filter(r => (filter === 'all' || r.tab === filter || (filter === 'deposit' && r.pay)) && (!ql || JSON.stringify(r).toLowerCase().includes(ql)));
  }, [d, filter, query]);
  const pg = usePages(rows, 15);
  useEffect(() => pg.setPage(0), [filter, query]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!d) return <div className="wallet"><div className="skeleton wl-skel" /><div className="skeleton" /></div>;
  const B = d.balances, T = d.totals || {}, F = d.features, R = d.rules;
  const pending = d.payments.filter(p => OPEN.includes(p.status));
  const reserved = d.stakes.filter(s => s.status === 'RESERVED');

  return (
    <div className="wallet">
      <header className="wl-top">
        <div><p className="eyebrow">Wallet</p><h1 className="h1">Mon portefeuille</h1></div>
        <span className="wl-secure"><Icon.shield /> Argent réel · HTG · MonCash</span>
      </header>
      {back && BACK[back] && <p className={'notice ' + BACK[back][0]} role="status">{BACK[back][1]}</p>}

      <section className="wl-hero" aria-label="Mon solde">
        <div className="wl-hero-main">
          <small>Solde disponible</small>
          <b className="wl-big">{g(B.available)} <span>HTG</span></b>
          <div className="wl-pills">
            <span title="Mises de parties en cours et retraits demandés">Réservé <b>{g(B.reserved)} HTG</b></span>
            <span title="Dépôts pas encore confirmés par MonCash">En attente <b>{g(B.pending)} HTG</b></span>
            {B.refundPending > 0 && <span>Remboursement <b>{g(B.refundPending)} HTG</b></span>}
          </div>
        </div>
        <div className="wl-actions">
          <button className="wl-act primary" onClick={() => setSheet('deposit')}><span><Icon.plus /></span>Déposer</button>
          <button className="wl-act" onClick={() => setSheet('withdraw')}><span><Icon.send /></span>Retirer</button>
          <button className="wl-act" onClick={() => histRef.current?.scrollIntoView({ behavior: 'smooth' })}><span><Icon.list /></span>Historique</button>
          <a className="wl-act" href="/multi"><span><Icon.swords /></span>Jouer</a>
        </div>
      </section>

      <section className="stat-grid" aria-label="Mes totaux">
        <StatCard label="Total déposé" value={`${g(T.deposited)} HTG`} icon={Icon.plus} />
        <StatCard label="Total misé" value={`${g(T.staked)} HTG`} icon={Icon.swords} />
        <StatCard label="Total gagné" value={`${g(T.won)} HTG`} tone="good" icon={Icon.trophy} />
        <StatCard label="Total retiré" value={`${g(T.withdrawn)} HTG`} icon={Icon.send} />
      </section>
      <p className="small wl-rules"><a href="/regles">Règles des dépôts, retraits et parties avec mise</a></p>

      {!d.eligibility.ok && <Eligibility d={d} onDone={load} />}

      {pending.length > 0 && <p className="wl-auto" role="status"><span className="wl-spin" aria-hidden="true" />Dépôt de {g(pending.reduce((a, p) => a + p.amount, 0))} HTG en cours de confirmation par MonCash. Ton solde se met à jour tout seul, tu n'as rien à faire.</p>}

      {reserved.length > 0 && (
        <section className="card">
          <h2 className="h3">Mises réservées</h2>
          <ul className="wl-hist">{reserved.map(s => <li key={s.gameId}><span className="wl-ico stake"><Icon.swords /></span><span className="wl-mid"><b>Partie {s.gameId}</b><small>{when(s.at)} · bloquée jusqu'au résultat</small></span><a className="wl-amt" href={'/partie/' + s.gameId}>{g(s.amount)} HTG</a></li>)}</ul>
        </section>
      )}

      <section className="card" ref={histRef} id="historique">
        <div className="wl-hist-head">
          <h2 className="h3">Historique</h2>
          <label className="wl-search"><Icon.search /><input className="field" type="search" placeholder="Rechercher (montant, référence…)" value={query} onChange={e => setQuery(e.target.value)} aria-label="Rechercher dans l'historique" /></label>
        </div>
        <div className="chip-row" role="tablist">{Object.entries(FILTERS).map(([k, l]) => <button key={k} role="tab" aria-selected={filter === k} className={'chip' + (filter === k ? ' on' : '')} onClick={() => setFilter(k)}>{l}</button>)}</div>
        <Pager {...pg} label="opérations" compact />
        {pg.items.length ? <ul className="wl-hist">{pg.items.map(r => <HistRow key={r.key} r={r} onOpen={() => setSheet({ detail: r })} />)}</ul>
          : <EmptyState icon={Icon.wallet} title={query ? 'Aucun résultat' : 'Rien ici pour l\'instant'} text={`Aucune opération${query ? ' pour cette recherche' : ' dans cette catégorie'}.`} action={!d.payments.length && <button className="btn sm" onClick={() => setSheet('deposit')}>Faire mon premier dépôt</button>} />}
        <Pager {...pg} label="opérations" />
      </section>
      <p className="small muted center">Chaque opération est inscrite dans un registre comptable qui ne peut être ni modifié ni effacé.</p>

      {sheet === 'deposit' && <DepositSheet d={d} onClose={() => setSheet(null)} onDone={load} onWatch={p => setWatch({ id: p.id, amount: p.amount, at: Date.now() })} />}
      {watch && <WatchPay w={watch} pay={d.payments.find(p => p.id === watch.id)} onClose={() => { setWatch(null); try { sessionStorage.removeItem('nd-watch'); } catch { /* ignore */ } }} />}
      {sheet === 'withdraw' && <WithdrawSheet d={d} onClose={() => setSheet(null)} onDone={load} />}
      {sheet?.detail && <DetailSheet r={sheet.detail} onClose={() => setSheet(null)} />}
    </div>
  );
}


function HistRow({ r, onOpen }) {
  let ico = 'dep', title, sub, amt, st, cls;
  if (r.pay) { const p = r.pay; title = 'Dépôt MonCash'; sub = when(p.createdAt) + (p.failReason ? ' · ' + (REASON[p.failReason] || p.failReason) : ''); amt = (p.status === 'SUCCESS' ? '+' : '') + g(p.amount); cls = p.status === 'SUCCESS' ? 'plus' : ''; st = [p.statusLabel, ST_CLASS[p.status]]; }
  else if (r.wd) { const w = r.wd; ico = 'out'; title = 'Retrait MonCash'; sub = when(w.created_at) + (w.provider_txn ? ' · ID MonCash ' + w.provider_txn : ''); amt = '−' + g(w.amount); st = [WD_LABEL[w.status] || 'En traitement', w.status === 'PAID' ? 'ok' : ['REJECTED', 'FAILED'].includes(w.status) ? 'err' : 'wait']; }
  else { const o = r.op; ico = r.tab === 'gain' ? 'win' : r.tab === 'stake' ? 'stake' : r.tab === 'refund' ? 'ref' : r.tab === 'entry' ? 'stake' : 'dep'; title = o.label; sub = when(o.at) + (o.memo && o.memo !== o.label ? ' · ' + o.memo : ''); const v = o.available || -o.reserved; amt = (v > 0 ? '+' : v < 0 ? '−' : '') + g(Math.abs(v)); cls = v > 0 ? 'plus' : ''; st = ['Enregistré', 'ok']; }
  return (
    <li><button className="wl-row" onClick={onOpen}>
      <span className={'wl-ico ' + ico}>{ico === 'win' ? <Icon.trophy /> : ico === 'out' ? <Icon.send /> : ico === 'stake' ? <Icon.swords /> : ico === 'ref' ? <Icon.prev /> : <Icon.plus />}</span>
      <span className="wl-mid"><b>{title}</b><small>{sub}</small></span>
      <span className="wl-right"><b className={'wl-amt ' + (cls || '')}>{amt} HTG</b><span className={'pay-st ' + st[1]}>{st[0]}</span></span>
    </button></li>
  );
}

function DetailSheet({ r, onClose }) {
  const lines = r.pay ? [['Type', 'Dépôt MonCash'], ['Montant', g(r.pay.amount) + ' HTG'], ['Statut', r.pay.statusLabel], ['Référence', r.pay.id], ['Créé le', when(r.pay.createdAt)], ['Confirmé le', when(r.pay.confirmedAt)], ['Réf. MonCash', r.pay.moncashId || '—'], ['Montant reçu', r.pay.paid != null ? g(r.pay.paid) + ' HTG' : '—'], ['Motif', r.pay.failReason ? REASON[r.pay.failReason] || r.pay.failReason : '—']]
    : r.wd ? [['Type', 'Retrait MonCash'], ['Montant', g(r.wd.amount) + ' HTG'], ['Statut', WD_LABEL[r.wd.status] || r.wd.status], ['Vers le numéro', r.wd.phone || '—'], ['ID MonCash', r.wd.provider_txn || (r.wd.status === 'PAID' ? '—' : 'communiqué à l\'envoi')], ['Référence Nous Deux', r.wd.id], ['Demandé le', when(r.wd.created_at)], ['Mis à jour', when(r.wd.updated_at)], ['Motif', r.wd.reason || '—']]
      : [['Type', r.op.label], ['Disponible', (r.op.available > 0 ? '+' : '') + g(r.op.available) + ' HTG'], ['Réservé', (r.op.reserved > 0 ? '+' : '') + g(r.op.reserved) + ' HTG'], ['Écriture', r.op.id], ['Lié à', r.op.ref || '—'], ['Date', when(r.op.at)], ['Détail', r.op.memo || '—']];
  return (
    <Modal onClose={onClose} title="Détail de l'opération" footer={<button className="btn" onClick={onClose}>Fermer</button>}>
      <dl className="wl-dl">{lines.map(([k, v]) => <div key={k}><dt>{k}</dt><dd className={/Référence|Écriture|Réf|ID/.test(k) ? 'mono' : ''}>{v}</dd></div>)}</dl>
    </Modal>
  );
}

// page d'attente affichée tout de suite dans le nouvel onglet, le temps que MonCash réponde
const WAIT_HTML = amount => `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Ouverture de MonCash…</title>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:linear-gradient(160deg,#b91c1c,#e11d48 55%,#f97316);font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#fff;text-align:center">
<div><div style="width:64px;height:64px;margin:0 auto 18px;border-radius:50%;border:5px solid #ffffff55;border-top-color:#fff;animation:s .8s linear infinite"></div>
<div style="font-size:30px;font-weight:800;letter-spacing:-.02em">MonCash</div><p style="opacity:.9;margin:8px 0 0">Paiement de ${amount} HTG pour Nous Deux</p><p style="opacity:.75;font-size:14px">Connexion sécurisée en cours…</p></div>
<style>@keyframes s{to{transform:rotate(360deg)}}</style></body></html>`;
const AMOUNTS = [25, 50, 100, 250, 500, 1000, 2500, 5000];

function DepositSheet({ d, onClose, onDone, onWatch }) {
  const toast = useToast();
  const R = d.rules;
  const [amount, setAmount] = useState(100);
  const [busy, setBusy] = useState(false);
  const idem = useRef(newKey());     // une clé par intention de dépôt : un double clic ne crée jamais deux paiements
  useEffect(() => { api('/wallet/deposit/warm').catch(() => {}); }, []); // prépare la connexion MonCash pendant que le joueur choisit
  const status = d.depositStatus || (d.features.deposits ? 'open' : 'closed');
  const n = Number(amount);
  const err = !amount ? '' : !Number.isInteger(n) ? 'Montant en gourdes entières.' : n < R.minDeposit ? `Minimum ${R.minDeposit} HTG.` : n > R.maxDeposit ? `Maximum ${g(R.maxDeposit)} HTG par dépôt.` : '';
  const set = v => { setAmount(v); idem.current = newKey(); };
  async function pay() {
    if (busy || err || !n) return;
    setBusy(true);
    // MonCash s'ouvre dans un nouvel onglet (page d'attente immédiate) : le wallet reste ouvert ici et se met à jour seul
    const tab = window.open('', '_blank');
    try { tab?.document.write(WAIT_HTML(g(n))); tab?.document.close(); } catch { /* onglet indisponible */ }
    try {
      const r = await api('/wallet/deposit', { amount: n, idempotencyKey: idem.current });
      if (r.payment.payUrl) {
        if (tab && !tab.closed) { tab.location.replace(new URL(r.payment.payUrl, location.origin).href); onWatch?.(r.payment); onDone(); onClose(); setBusy(false); return; }
        try { sessionStorage.setItem('nd-watch', JSON.stringify({ id: r.payment.id, amount: r.payment.amount, at: Date.now() })); } catch { /* ignore */ }
        location.href = r.payment.payUrl; return;
      }
      tab?.close();
      toast('Paiement créé : il est vérifié automatiquement.'); onDone(); onClose();
    } catch (x) { tab?.close(); toast(x.message, false); if (!/réessaie|ne répond pas/i.test(x.message)) idem.current = newKey(); }
    setBusy(false);
  }
  if (status !== 'open' || !d.eligibility.ok) {
    return (
      <Modal onClose={onClose} title="Déposer de l'argent" footer={<button className="btn" onClick={onClose}>Compris</button>}>
        {status !== 'open' ? <div className="wl-off"><Icon.clock /><p>{CLOSED[status] || CLOSED.closed}</p></div>
          : <><p className="muted">Avant ton premier dépôt :</p><Eligibility d={d} onDone={() => { onDone(); }} bare /></>}
      </Modal>
    );
  }
  return (
    <Modal onClose={onClose} className="dep-modal" footer={
      <button className="mc-btn" disabled={busy || !!err || !n} onClick={pay}>
        {busy ? <><span className="wl-spin light" />Connexion à MonCash…</> : <><McMark />Payer {n ? g(n) : ''} HTG avec <b>MonCash</b></>}
      </button>}>
      <div className="dep">
        <div className="dep-top">
          <button type="button" className="dep-x" onClick={onClose} aria-label="Fermer"><Icon.x /></button>
          <p className="eyebrow">Recharger mon wallet</p>
          <label className="dep-amount" htmlFor="dep-am">
            <input id="dep-am" autoFocus type="number" inputMode="numeric" min={R.minDeposit} max={R.maxDeposit} step="1" value={amount} onChange={e => set(e.target.value)} aria-label="Montant en gourdes" style={{ width: `${Math.max(2, String(amount || '').length) + 0.5}ch` }} />
            <span>HTG</span>
          </label>
          {err ? <p className="dep-err">{err}</p> : <p className="dep-hint">Arrive sur ton solde dès que MonCash confirme · sans frais Nous Deux</p>}
        </div>
        <div className="dep-grid">{AMOUNTS.filter(v => v >= R.minDeposit && v <= R.maxDeposit).map(v => <button type="button" key={v} className={'dep-chip' + (n === v ? ' on' : '')} onClick={() => set(v)}>{g(v)}</button>)}</div>
        <div className="dep-method" role="radiogroup" aria-label="Moyen de paiement">
          <span className="dep-radio" role="radio" aria-checked="true"><McMark big /><span><b>MonCash</b><small>Digicel · paiement sécurisé avec ton numéro et ton code</small></span><i className="dep-check"><Icon.check /></i></span>
        </div>
        <ul className="dep-steps">
          <li><span>1</span>MonCash s'ouvre dans un nouvel onglet</li>
          <li><span>2</span>Tu confirmes avec ton numéro et ton code PIN</li>
          <li><span>3</span>Ton solde se met à jour ici, tout seul</li>
        </ul>
        <p className="dep-foot"><Icon.shield />Lien à usage unique, valable {R.expiryMinutes} min · crédité une seule fois · max {g(R.maxDeposit)} HTG par dépôt</p>
      </div>
    </Modal>
  );
}
// marque MonCash simplifiée (pastille rouge, texte), sans reprendre le logo officiel
function McMark({ big }) {
  return <span className={'mc-mark' + (big ? ' big' : '')} aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="3" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M3 10h18" stroke="currentColor" strokeWidth="2" /><circle cx="16.5" cy="14.5" r="1.6" fill="currentColor" /></svg></span>;
}

function WithdrawSheet({ d, onClose, onDone }) {
  const toast = useToast();
  const R = d.rules, B = d.balances, W = d.wager || { ok: true };
  const [amount, setAmount] = useState('');
  const [phone, setPhone] = useState(d.phone || '');
  const [busy, setBusy] = useState(false);
  if (!d.features.withdrawals) {
    return (
      <Modal onClose={onClose} title="Retirer de l'argent" footer={<button className="btn" onClick={onClose}>Compris</button>}>
        <div className="wl-off"><Icon.shield /><p>Les retraits sont momentanément fermés par l'administration. Ton solde disponible ({g(B.available)} HTG) reste à toi et utilisable pour jouer.</p></div>
      </Modal>
    );
  }
  const n = Number(amount), min = R.minWithdrawal || 100;
  const err = !amount ? '' : !Number.isInteger(n) ? 'Montant en gourdes entières.' : n < min ? `Minimum de retrait : ${min} HTG.` : n > B.available ? `Tu ne peux pas retirer plus que ton solde disponible (${g(B.available)} HTG).` : '';
  const okPhone = /^(\+?509)?\s?\d{4}\s?\d{4}$/.test(phone.trim());
  const pct = W.required > 0 ? Math.min(100, Math.round(100 * W.played / W.required)) : 100;
  async function go() {
    setBusy(true);
    try { await api('/wallet/withdraw', { amount: n, phone: phone.trim() }); toast('Demande envoyée : le montant est réservé. Tu recevras l\'ID de transaction MonCash dès l\'envoi.'); onDone(); onClose(); }
    catch (x) { toast(x.message, false); }
    setBusy(false);
  }
  return (
    <Modal onClose={onClose} title="Retirer vers MonCash" footer={<><button className="btn ghost" onClick={onClose}>Annuler</button><button className="btn" disabled={busy || !amount || !!err || !okPhone || !W.ok || B.available < min} onClick={go}>{busy ? 'Envoi…' : `Demander ${n ? g(n) + ' HTG' : 'le retrait'}`}</button></>}>
      <div className="wl-form">
        <div className="wd-sum"><span>Disponible</span><b>{g(B.available)} HTG</b><small>Minimum {min} HTG par retrait</small></div>
        {!W.ok && (
          <div className="wd-wager">
            <p><b>Encore {g(W.remaining)} HTG à jouer avant de pouvoir retirer.</b> Règle : {W.pct} % de tes dépôts doivent être misés en parties ou en tournois.</p>
            <div className="bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: pct + '%' }} /></div>
            <small>{g(W.played)} HTG joués sur {g(W.required)} HTG requis ({g(W.deposited)} HTG déposés)</small>
          </div>
        )}
        <label className="lbl" htmlFor="wd-am">Montant à retirer (HTG)</label>
        <div className="wl-amount"><input id="wd-am" autoFocus className="field" type="number" inputMode="numeric" min={min} max={Math.floor(B.available)} value={amount} onChange={e => setAmount(e.target.value)} placeholder={String(min)} /><span>HTG</span></div>
        <div className="chip-row">{[100, 250, 500, 1000].filter(v => v <= B.available).map(v => <button type="button" key={v} className={'chip sm' + (n === v ? ' on' : '')} onClick={() => setAmount(String(v))}>{g(v)}</button>)}{B.available >= min && <button type="button" className="chip sm" onClick={() => setAmount(String(Math.floor(B.available)))}>Tout ({g(Math.floor(B.available))})</button>}</div>
        {err && <p className="small err-text">{err}</p>}
        <label className="lbl" htmlFor="wd-ph">Numéro MonCash qui reçoit l'argent</label>
        <input id="wd-ph" className="field" inputMode="tel" placeholder="3700 0000" value={phone} onChange={e => setPhone(e.target.value)} />
        {phone && !okPhone && <p className="small err-text">Numéro MonCash à 8 chiffres (509 facultatif).</p>}
        <ul className="dep-steps">
          <li><span>1</span>Le montant est réservé sur ton solde dès la demande</li>
          <li><span>2</span>L'équipe vérifie puis envoie l'argent sur ton MonCash</li>
          <li><span>3</span>Tu reçois l'ID de la transaction MonCash, visible dans ton historique</li>
        </ul>
        <p className="small muted">Refusé ? Le montant revient intégralement sur ton solde, avec le motif.</p>
      </div>
    </Modal>
  );
}
// Suivi d'un dépôt : petit bandeau discret en bas (pas de fenêtre au milieu) ; succès « +500 HTG » puis disparaît tout seul
function WatchPay({ w, pay, onClose }) {
  const st = pay?.status || 'PENDING';
  const done = st === 'SUCCESS', bad = ['FAILED', 'EXPIRED', 'CANCELLED'].includes(st), review = st === 'UNDER_REVIEW';
  useEffect(() => { if (!done && !bad && !review) return undefined; const t = setTimeout(onClose, done ? 3000 : 6000); return () => clearTimeout(t); }, [done, bad, review]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={'pay-toast' + (done ? ' ok' : bad ? ' ko' : '')} role="status" aria-live="polite">
      <span className="pay-toast-ic">{done ? <Icon.check /> : bad ? <Icon.x /> : <span className="wl-spin" />}</span>
      <span className="pay-toast-t">{done ? <><b>+{g(w.amount)} HTG</b> ajoutés à ton solde</>
        : bad ? <>Paiement de <b>{g(w.amount)} HTG</b> non abouti</>
          : review ? <>Paiement de <b>{g(w.amount)} HTG</b> en vérification</>
            : <>Paiement MonCash de <b>{g(w.amount)} HTG</b> en attente…</>}</span>
      <button className="pay-toast-x" onClick={onClose} aria-label="Masquer"><Icon.x /></button>
    </div>
  );
}

function Eligibility({ d, onDone, bare }) {
  const toast = useToast();
  const [country, setCountry] = useState(d.country || 'HT');
  const body = (
    <>
      <ul className="small">{d.eligibility.why.map(w => <li key={w}>{w}</li>)}</ul>
      {!d.country && <div className="row start wrap"><select className="field" style={{ width: 'auto' }} value={country} onChange={e => setCountry(e.target.value)}><option value="HT">Haïti</option><option value="US">États-Unis</option><option value="CA">Canada</option><option value="FR">France</option><option value="DO">République dominicaine</option></select>
        <button className="btn sm" onClick={async () => { try { await api('/wallet/profile', { country }); onDone(); } catch (x) { toast(x.message, false); } }}>Enregistrer mon pays</button></div>}
      {d.eligibility.why.some(w => /18 ans/.test(w)) && <label className="check-row"><input type="checkbox" onChange={async e => { if (!e.target.checked) return; try { await api('/profile/adult', { confirm: true }); onDone(); } catch (x) { toast(x.message, false); } }} /> Je confirme avoir 18 ans ou plus. L'argent réel est interdit aux mineurs.</label>}
    </>
  );
  if (bare) return body;
  return (
    <section className="card notice-card">
      <h2 className="h3">Avant d'utiliser l'argent réel</h2>
      {body}
      <p className="small muted"><Icon.shield /> Jouer avec de l'argent est un choix : les parties gratuites restent toujours disponibles.</p>
    </section>
  );
}

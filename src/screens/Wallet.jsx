import { useEffect, useMemo, useRef, useState } from 'react';
import { api, useToast, Icon, usePages, Pager } from '../lib.jsx';
import Modal from '../components/Modal.jsx';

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
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const histRef = useRef(null);
  const params = useMemo(() => new URLSearchParams(location.search), []);
  const back = params.get('depot'), retPay = params.get('pay');
  const load = () => api('/wallet').then(setD).catch(e => toast(e.message, false));
  useEffect(() => {
    load();
    if (back || retPay) history.replaceState(null, '', '/wallet');
    // retour depuis la page de confirmation DealPAM : on revérifie ce paiement tout de suite
    if (retPay && /^NDW-[0-9a-f-]{36}$/.test(retPay)) api(`/wallet/deposit/${retPay}/verify`, {}).then(r => { if (r.payment.status === 'SUCCESS') toast(`Dépôt de ${g(r.payment.amount)} HTG confirmé.`); load(); }).catch(() => {});
    if (params.get('action') === 'depot') setSheet('deposit');
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const waiting = d?.payments.some(p => OPEN.includes(p.status));
  useEffect(() => { if (!waiting) return undefined; const i = setInterval(load, 6000); return () => clearInterval(i); }, [waiting]); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = useMemo(() => {
    if (!d) return [];
    const pays = d.payments.map(p => ({ key: p.id, at: p.createdAt, pay: p, tab: OPEN.includes(p.status) || p.status === 'UNDER_REVIEW' ? 'pending' : ['FAILED', 'EXPIRED', 'CANCELLED'].includes(p.status) ? 'failed' : 'deposit' }));
    const ops = d.operations.filter(o => o.kind !== 'deposit').map(o => ({ key: o.id, at: o.at, op: o, tab: opTab(o.kind) }));
    const wds = (d.withdrawals || []).map(w => ({ key: w.id, at: w.created_at, wd: w, tab: 'withdrawal' }));
    const all = [...pays, ...ops, ...wds].sort((a, b) => b.at - a.at);
    const ql = query.trim().toLowerCase();
    return all.filter(r => (filter === 'all' || r.tab === filter || (filter === 'deposit' && r.pay)) && (!ql || JSON.stringify(r).toLowerCase().includes(ql)));
  }, [d, filter, query]);
  const pg = usePages(rows, 12);
  useEffect(() => pg.setPage(0), [filter, query]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!d) return <div className="wallet"><div className="skeleton wl-skel" /><div className="skeleton" /></div>;
  const B = d.balances, T = d.totals || {}, F = d.features, R = d.rules;
  const usd = v => (R.usdRate ? `≈ ${(v / R.usdRate).toFixed(2)} USD` : '');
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
          <span className="wl-usd">{usd(B.available)}</span>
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

      <section className="wl-stats" aria-label="Mes totaux">
        <Stat label="Total déposé" v={T.deposited} />
        <Stat label="Total misé" v={T.staked} />
        <Stat label="Total gagné" v={T.won} tone="plus" />
        <Stat label="Total retiré" v={T.withdrawn} />
        <Stat label="Commissions payées" v={T.commission} hint="Prélevées sur le pot des parties que tu as gagnées" />
      </section>

      {!d.eligibility.ok && <Eligibility d={d} onDone={load} />}

      {pending.length > 0 && (
        <section className="card wl-pending">
          <h2 className="h3">Paiements en cours</h2>
          {pending.map(p => <PendingPay key={p.id} p={p} onChange={load} />)}
        </section>
      )}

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
        {pg.items.length ? <ul className="wl-hist">{pg.items.map(r => <HistRow key={r.key} r={r} onOpen={() => setSheet({ detail: r })} />)}</ul>
          : <div className="wl-empty"><Icon.wallet /><p>Aucune opération{query ? ' pour cette recherche' : ' dans cette catégorie'}.</p>{!d.payments.length && <button className="btn sm" onClick={() => setSheet('deposit')}>Faire mon premier dépôt</button>}</div>}
        <Pager {...pg} label="opérations" />
      </section>
      <p className="small muted center">Chaque opération est inscrite dans un registre comptable qui ne peut être ni modifié ni effacé.</p>

      {sheet === 'deposit' && <DepositSheet d={d} onClose={() => setSheet(null)} onDone={load} />}
      {sheet === 'withdraw' && <WithdrawSheet d={d} onClose={() => setSheet(null)} onDone={load} />}
      {sheet?.detail && <DetailSheet r={sheet.detail} onClose={() => setSheet(null)} />}
    </div>
  );
}

function Stat({ label, v, tone, hint }) {
  return <div className="wl-stat" title={hint}><small>{label}</small><b className={tone || ''}>{g(v)} <span>HTG</span></b></div>;
}

function HistRow({ r, onOpen }) {
  let ico = 'dep', title, sub, amt, st, cls;
  if (r.pay) { const p = r.pay; title = 'Dépôt MonCash'; sub = when(p.createdAt) + (p.failReason ? ' · ' + (REASON[p.failReason] || p.failReason) : ''); amt = (p.status === 'SUCCESS' ? '+' : '') + g(p.amount); cls = p.status === 'SUCCESS' ? 'plus' : ''; st = [p.statusLabel, ST_CLASS[p.status]]; }
  else if (r.wd) { const w = r.wd; ico = 'out'; title = 'Retrait MonCash'; sub = when(w.created_at); amt = '−' + g(w.amount); st = [w.status === 'PAID' ? 'Payé' : w.status === 'REJECTED' ? 'Refusé' : 'En traitement', w.status === 'PAID' ? 'ok' : w.status === 'REJECTED' ? 'err' : 'wait']; }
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
    : r.wd ? [['Type', 'Retrait MonCash'], ['Montant', g(r.wd.amount) + ' HTG'], ['Statut', r.wd.status], ['Référence', r.wd.id], ['Demandé le', when(r.wd.created_at)], ['Mis à jour', when(r.wd.updated_at)], ['Motif', r.wd.reason || '—']]
      : [['Type', r.op.label], ['Disponible', (r.op.available > 0 ? '+' : '') + g(r.op.available) + ' HTG'], ['Réservé', (r.op.reserved > 0 ? '+' : '') + g(r.op.reserved) + ' HTG'], ['Écriture', r.op.id], ['Lié à', r.op.ref || '—'], ['Date', when(r.op.at)], ['Détail', r.op.memo || '—']];
  return (
    <Modal onClose={onClose} title="Détail de l'opération" footer={<button className="btn" onClick={onClose}>Fermer</button>}>
      <dl className="wl-dl">{lines.map(([k, v]) => <div key={k}><dt>{k}</dt><dd className={/Référence|Écriture|Réf/.test(k) ? 'mono' : ''}>{v}</dd></div>)}</dl>
    </Modal>
  );
}

function PendingPay({ p, onChange }) {
  const toast = useToast();
  const act = async what => {
    try {
      const r = await api(`/wallet/deposit/${p.id}/${what}`, {});
      const s = r.payment.status;
      toast(s === 'SUCCESS' ? 'Paiement confirmé : solde crédité.' : `Statut : ${r.payment.statusLabel}`, s === 'SUCCESS' || s === 'CANCELLED');
      onChange();
    } catch (x) { toast(x.message, false); }
  };
  return (
    <div className="wl-pay">
      <span className="wl-ico dep"><Icon.clock /></span>
      <span className="wl-mid"><b>{g(p.amount)} HTG · MonCash</b><small>Expire {p.expiresAt ? <Countdown to={p.expiresAt} /> : '—'}</small></span>
      <span className="wl-pay-btns">
        {p.payUrl && <a className="btn sm moncash" href={p.payUrl}>Payer</a>}
        <button className="btn sm ghost" onClick={() => act('verify')}>Vérifier</button>
        <button className="link sm" onClick={() => { if (confirm('Annuler ce paiement ? S\'il a déjà été payé, il sera crédité au lieu d\'être annulé.')) act('cancel'); }}>Annuler</button>
      </span>
    </div>
  );
}

function DepositSheet({ d, onClose, onDone }) {
  const toast = useToast();
  const R = d.rules;
  const [amount, setAmount] = useState(500);
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);
  const idem = useRef(newKey());     // une clé par intention de dépôt : un double clic ne crée jamais deux paiements
  const status = d.depositStatus || (d.features.deposits ? 'open' : 'closed');
  const n = Number(amount);
  const err = !Number.isInteger(n) ? 'Montant en gourdes entières.' : n < R.minDeposit ? `Minimum ${R.minDeposit} HTG.` : n > R.maxDeposit ? `Maximum ${g(R.maxDeposit)} HTG par dépôt.` : '';
  const set = v => { setAmount(v); idem.current = newKey(); };
  async function pay() {
    setBusy(true);
    try {
      const r = await api('/wallet/deposit', { amount: n, idempotencyKey: idem.current });
      if (r.payment.payUrl) { location.href = r.payment.payUrl; return; }
      toast('Paiement créé : retrouve-le dans « Paiements en cours ».'); onDone(); onClose();
    } catch (x) { toast(x.message, false); if (!/réessaie|ne répond pas/i.test(x.message)) idem.current = newKey(); }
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
    <Modal onClose={onClose} title={step === 1 ? 'Déposer de l\'argent' : 'Confirmer le dépôt'}
      footer={step === 1
        ? <><button className="btn ghost" onClick={onClose}>Annuler</button><button className="btn" disabled={!!err} onClick={() => setStep(2)}>Continuer</button></>
        : <><button className="btn ghost" onClick={() => setStep(1)} disabled={busy}>Modifier</button><button className="btn moncash" disabled={busy} onClick={pay}>{busy ? 'Ouverture de MonCash…' : `Payer ${g(n)} HTG`}</button></>}>
      <ol className="wl-steps" aria-label="Étapes"><li className={step >= 1 ? 'on' : ''}>Montant</li><li className={step >= 2 ? 'on' : ''}>Confirmation</li><li>Paiement MonCash</li></ol>
      {step === 1 ? (
        <div className="wl-form">
          <label className="lbl" htmlFor="dep-am">Montant (HTG)</label>
          <div className="wl-amount"><input id="dep-am" autoFocus className="field" type="number" inputMode="numeric" min={R.minDeposit} max={R.maxDeposit} step="1" value={amount} onChange={e => set(e.target.value)} /><span>HTG</span></div>
          {err && <p className="small err-text">{err}</p>}
          <div className="chip-row">{[25, 100, 250, 500, 1000, 2500].filter(v => v >= R.minDeposit && v <= R.maxDeposit).map(v => <button type="button" key={v} className={'chip' + (n === v ? ' on' : '')} onClick={() => set(v)}>{g(v)}</button>)}</div>
          <p className="small muted">Minimum {R.minDeposit} HTG · maximum {g(R.maxDeposit)} HTG par dépôt · {g(R.dailyDepositLimit)} HTG par 24 h.</p>
        </div>
      ) : (
        <div className="wl-confirm">
          <div className="wl-sum"><span>Tu déposes</span><b>{g(n)} HTG</b><small>{R.usdRate ? `≈ ${(n / R.usdRate).toFixed(2)} USD` : ''}</small></div>
          <ul className="wl-checks">
            <li><Icon.check /> Tu paies sur la page officielle MonCash, avec ton numéro et ton code.</li>
            <li><Icon.check /> Le lien sert une seule fois et expire après {R.expiryMinutes} minutes.</li>
            <li><Icon.check /> Ton solde est crédité automatiquement dès que MonCash confirme, jamais deux fois.</li>
            <li><Icon.check /> Sans confirmation avant l'échéance, le paiement passe en échec tout seul.</li>
          </ul>
        </div>
      )}
    </Modal>
  );
}

function WithdrawSheet({ d, onClose, onDone }) {
  const toast = useToast();
  const R = d.rules, B = d.balances;
  const [amount, setAmount] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  if (!d.features.withdrawals) {
    return (
      <Modal onClose={onClose} title="Retirer de l'argent" footer={<button className="btn" onClick={onClose}>Compris</button>}>
        <div className="wl-off"><Icon.shield /><p>Les retraits vers MonCash ouvriront dès que le décaissement automatique sera autorisé par MonCash et testé. Aucun retrait n'est simulé : ton solde disponible ({g(B.available)} HTG) reste à toi et utilisable pour jouer.</p></div>
      </Modal>
    );
  }
  const n = Number(amount);
  const err = !amount ? '' : !Number.isInteger(n) ? 'Montant en gourdes entières.' : n < R.minWithdrawal ? `Minimum ${R.minWithdrawal} HTG.` : n > B.available ? 'Plus que ton solde disponible.' : '';
  const okPhone = /^(\+?509)?\s?\d{4}\s?\d{4}$/.test(phone.trim());
  async function go() {
    setBusy(true);
    try { await api('/wallet/withdraw', { amount: n, phone: phone.trim() }); toast('Demande de retrait enregistrée : le montant est réservé pendant le traitement.'); onDone(); onClose(); }
    catch (x) { toast(x.message, false); }
    setBusy(false);
  }
  return (
    <Modal onClose={onClose} title="Retirer vers MonCash" footer={<><button className="btn ghost" onClick={onClose}>Annuler</button><button className="btn" disabled={busy || !amount || !!err || !okPhone} onClick={go}>{busy ? 'Envoi…' : 'Demander le retrait'}</button></>}>
      <div className="wl-form">
        <p className="small muted">Disponible : <b>{g(B.available)} HTG</b> · minimum {R.minWithdrawal} HTG.</p>
        <label className="lbl" htmlFor="wd-am">Montant (HTG)</label>
        <div className="wl-amount"><input id="wd-am" autoFocus className="field" type="number" inputMode="numeric" value={amount} onChange={e => setAmount(e.target.value)} /><span>HTG</span></div>
        {err && <p className="small err-text">{err}</p>}
        <label className="lbl" htmlFor="wd-ph">Numéro MonCash</label>
        <input id="wd-ph" className="field" inputMode="tel" placeholder="3700 0000" value={phone} onChange={e => setPhone(e.target.value)} />
        <p className="small muted">Le montant est réservé dès la demande puis envoyé après vérification. En cas de refus, il revient intégralement sur ton solde.</p>
      </div>
    </Modal>
  );
}

function Countdown({ to }) {
  const [n, setN] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setN(Date.now()), 1000); return () => clearInterval(i); }, []);
  const s = Math.max(0, Math.floor((to - n) / 1000));
  return s ? <b>dans {Math.floor(s / 60)} min {String(s % 60).padStart(2, '0')} s</b> : <b>expiré, vérification…</b>;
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

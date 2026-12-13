import { useEffect, useMemo, useRef, useState } from 'react';
import { api, useToast, Icon } from '../lib.jsx';

/* Wallet Nous Deux : argent réel uniquement (HTG).
   Ce que l'écran affiche vient du serveur ; rien n'est crédité avant que DealPAM et MonCash aient confirmé le paiement.
   Un montant en attente ou réservé n'est jamais présenté comme disponible. */
const g = n => Number(n || 0).toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const when = t => (t ? new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—');
const BACK = {
  retour: ['', 'Retour de MonCash : nous vérifions ton paiement auprès du service de paiement. Ton solde est crédité dès la confirmation, automatiquement.'],
  session: ['err', 'Ce lien de paiement a déjà été utilisé. Si tu n\'as pas payé, crée un nouveau dépôt ; s\'il a été payé, il sera crédité une seule fois.'],
  expire: ['err', 'Ce paiement a expiré sans confirmation. Crée un nouveau dépôt si besoin.'],
  termine: ['', 'Ce paiement n\'est plus en attente : regarde son statut ci-dessous.'],
  inconnu: ['err', 'Ce paiement n\'a pas été reconnu.'],
};
const ST_CLASS = { SUCCESS: 'ok', FAILED: 'err', EXPIRED: 'err', CANCELLED: 'mute', UNDER_REVIEW: 'warn', PENDING: 'wait', CREATED: 'wait', PROCESSING: 'wait', REFUND_PENDING: 'warn', REFUNDED: 'mute' };
const REASON = { amount_mismatch: 'montant reçu différent', currency_mismatch: 'devise incorrecte', provider_reference_reused: 'référence MonCash déjà utilisée', no_confirmation_before_expiry: 'aucune confirmation avant l\'échéance', no_moncash_payment_before_expiry: 'aucun paiement reçu avant l\'échéance', cancelled_by_user: 'annulé par toi', provider_unreachable: 'service de paiement injoignable', provider_status_undetermined: 'résultat à confirmer', not_created_at_gateway: 'paiement jamais créé', gateway_timeout: 'service de paiement trop lent' };
const TABS = { all: 'Tout', deposit: 'Dépôts', stake: 'Mises et parties', entry: 'Inscriptions', refund: 'Remboursements', gain: 'Gains', pending: 'En attente', failed: 'Échoués' };
const opTab = k => ({ deposit: 'deposit', stake_reserve: 'stake', stake_settle: 'stake', stake_refund: 'refund', entry_fee: 'entry', entry_refund: 'refund', prize: 'gain', withdrawal_release: 'refund' })[k] || 'other';
const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/[^A-Za-z0-9_-]/g, '');

export default function Wallet() {
  const toast = useToast();
  const [d, setD] = useState(null);
  const [amount, setAmount] = useState(500);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState('all');
  const idem = useRef(newKey());   // une clé par intention de dépôt : un double clic ne crée jamais deux paiements
  const back = useMemo(() => new URLSearchParams(location.search).get('depot'), []);
  const load = () => api('/wallet').then(setD).catch(e => toast(e.message, false));
  useEffect(() => { load(); if (back) history.replaceState(null, '', '/wallet'); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // un dépôt en attente : on revérifie automatiquement (le serveur interroge le service de paiement)
  const waiting = d?.payments.some(p => ['CREATED', 'PENDING', 'PROCESSING'].includes(p.status));
  useEffect(() => { if (!waiting) return undefined; const i = setInterval(load, 6000); return () => clearInterval(i); }, [waiting]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return <div className="skeleton" />;
  const B = d.balances, F = d.features, R = d.rules;
  const usd = v => (R.usdRate ? `≈ ${(v / R.usdRate).toFixed(2)} USD` : '');

  async function deposit(e) {
    e.preventDefault(); setBusy(true);
    try {
      const r = await api('/wallet/deposit', { amount: Number(amount), idempotencyKey: idem.current });
      if (r.payment.payUrl) { location.href = r.payment.payUrl; return; }
      toast('Paiement créé : ouvre-le depuis la liste ci-dessous.'); idem.current = newKey(); load();
    } catch (x) { toast(x.message, false); if (!/réessaie|ne répond pas/i.test(x.message)) idem.current = newKey(); }
    setBusy(false);
  }
  const act = async (p, what) => {
    try {
      const r = await api(`/wallet/deposit/${p.id}/${what}`, {});
      const s = r.payment.status;
      toast(s === 'SUCCESS' ? 'Paiement confirmé : solde crédité.' : what === 'cancel' ? (s === 'CANCELLED' ? 'Paiement annulé.' : `Statut : ${r.payment.statusLabel}`) : `Statut : ${r.payment.statusLabel}`, s === 'SUCCESS' || s === 'CANCELLED');
      load();
    } catch (x) { toast(x.message, false); }
  };
  const pays = d.payments, ops = d.operations;
  const rows = tab === 'pending' ? pays.filter(p => ['CREATED', 'PENDING', 'PROCESSING', 'UNDER_REVIEW'].includes(p.status)).map(p => ({ pay: p }))
    : tab === 'failed' ? pays.filter(p => ['FAILED', 'EXPIRED', 'CANCELLED'].includes(p.status)).map(p => ({ pay: p }))
      : tab === 'deposit' ? pays.map(p => ({ pay: p }))
        : [...(tab === 'all' ? pays.filter(p => p.status !== 'SUCCESS').map(p => ({ pay: p, at: p.createdAt })) : []), ...ops.filter(o => tab === 'all' || opTab(o.kind) === tab).map(o => ({ op: o, at: o.at }))].sort((a, b) => b.at - a.at);

  return (
    <div className="wallet">
      <header className="stack-head"><p className="eyebrow">Wallet</p><h1 className="h1">Mon portefeuille</h1>
        <p className="muted">Argent réel uniquement, en gourdes (HTG). L'équivalent en dollars est indicatif ({R.usdRate} HTG pour 1 USD).</p></header>
      {back && BACK[back] && <p className={'notice ' + BACK[back][0]} role="status">{BACK[back][1]}</p>}

      <section className="wl-cards" aria-label="Mes soldes">
        <div className="wl-card main"><small>Disponible</small><b>{g(B.available)} HTG</b><span>{usd(B.available)} · utilisable pour jouer</span></div>
        <div className="wl-card reserved"><small>Réservé</small><b>{g(B.reserved)} HTG</b><span>mises de parties en cours, retraits demandés</span></div>
        <div className="wl-card pending"><small>En attente</small><b>{g(B.pending)} HTG</b><span>dépôts pas encore confirmés : pas encore à toi</span></div>
        {B.refundPending > 0 && <div className="wl-card"><small>Remboursement en cours</small><b>{g(B.refundPending)} HTG</b><span>en traitement</span></div>}
      </section>

      {!d.eligibility.ok && <Eligibility d={d} onDone={load} />}

      <div className="two-col">
        <section className="card">
          <h2 className="h3">Ajouter de l'argent</h2>
          {F.deposits ? (
            <form onSubmit={deposit} className="wl-form">
              <label className="lbl" htmlFor="am">Montant (HTG)</label>
              <div className="chips wrap">{[25, 100, 250, 500, 1000].map(v => <button type="button" key={v} className="chip" aria-pressed={Number(amount) === v} onClick={() => { setAmount(v); idem.current = newKey(); }}>{v} HTG</button>)}</div>
              <input id="am" className="field" type="number" inputMode="numeric" min={R.minDeposit} max={R.maxDeposit} step="1" value={amount} onChange={e => { setAmount(e.target.value); idem.current = newKey(); }} />
              <ul className="small muted tight">
                <li>Minimum <b>{R.minDeposit} HTG</b>, maximum {g(R.maxDeposit)} HTG par dépôt, {g(R.dailyDepositLimit)} HTG par 24 h.</li>
                <li>Tu paies sur la page MonCash ; le lien ne sert qu'une fois et expire après {R.expiryMinutes} minutes.</li>
                <li>Ton solde est crédité seulement quand le paiement est confirmé côté serveur — jamais deux fois.</li>
              </ul>
              <button className="btn full moncash" disabled={busy || !d.eligibility.ok || Number(amount) < R.minDeposit}>{busy ? 'Ouverture de MonCash…' : `Payer ${g(amount || 0)} HTG avec MonCash`}</button>
            </form>
          ) : <p className="muted">Les dépôts ne sont pas encore ouverts. Tu peux déjà jouer gratuitement et participer aux tournois gratuits.</p>}
        </section>
        <section className="card">
          <h2 className="h3">Jouer avec de l'argent</h2>
          <p className="small">{F.stakes ? 'Dans Multijoueur, choisis « Avec mise » : le montant est fixé avant la partie, chaque joueur doit l\'avoir sur son solde disponible et l\'accepter. La mise est réservée jusqu\'au résultat.' : 'Les parties avec mise ne sont pas encore ouvertes. Toutes les parties sont gratuites pour le moment.'}</p>
          <h3 className="sect">Retirer</h3>
          <p className="small muted">{F.withdrawals ? `Retrait vers ton numéro MonCash, minimum ${R.minWithdrawal} HTG, après vérification d'identité.` : 'Les retraits sont temporairement indisponibles. Aucun retrait n\'est simulé : ils ouvriront quand le service MonCash correspondant sera autorisé.'}</p>
          {d.stakes.some(s => s.status === 'RESERVED') && <><h3 className="sect">Mises réservées</h3><ul className="wl-hist">{d.stakes.filter(s => s.status === 'RESERVED').map(s => <li key={s.gameId}><span><b>{s.gameId}</b><small className="muted">{when(s.at)}</small></span><a className="wl-amt" href={'/partie/' + s.gameId}>{g(s.amount)} HTG</a></li>)}</ul></>}
        </section>
      </div>

      {pays.some(p => ['CREATED', 'PENDING', 'PROCESSING'].includes(p.status)) && (
        <section className="card">
          <h2 className="h3">Paiements en cours</h2>
          <ul className="wl-hist">{pays.filter(p => ['CREATED', 'PENDING', 'PROCESSING'].includes(p.status)).map(p => (
            <li key={p.id} className="pay-row">
              <span><b>{g(p.amount)} HTG · MonCash</b><small className="muted mono">{p.id}</small><small className="muted">Créé le {when(p.createdAt)} · expire {p.expiresAt ? <Countdown to={p.expiresAt} /> : '—'}</small></span>
              <span className="row start">
                {p.payUrl && <a className="btn sm moncash" href={p.payUrl}>Payer sur MonCash</a>}
                <button className="btn sm ghost" onClick={() => act(p, 'verify')}>Vérifier</button>
                <button className="link sm" onClick={() => { if (confirm('Annuler ce paiement ? S\'il a déjà été payé, il sera crédité au lieu d\'être annulé.')) act(p, 'cancel'); }}>Annuler</button>
              </span>
            </li>))}</ul>
        </section>
      )}

      <section className="card">
        <div className="row between"><h2 className="h3">Historique</h2></div>
        <div className="seg-tabs">{Object.entries(TABS).map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
        {rows.length ? <ul className="wl-hist">{rows.map(r => r.pay ? (
          <li key={r.pay.id}>
            <span><b>Dépôt MonCash</b><small className="muted mono">{r.pay.id}</small>
              <small className="muted">{when(r.pay.createdAt)}{r.pay.confirmedAt ? ` · confirmé ${when(r.pay.confirmedAt)}` : ''}{r.pay.moncashId ? ` · réf. MonCash ${r.pay.moncashId}` : ''}{r.pay.failReason ? ` · ${REASON[r.pay.failReason] || r.pay.failReason}` : ''}</small></span>
            <span className="wl-right"><b className={'wl-amt' + (r.pay.status === 'SUCCESS' ? ' plus' : '')}>{r.pay.status === 'SUCCESS' ? '+' : ''}{g(r.pay.amount)} HTG</b><span className={'pay-st ' + ST_CLASS[r.pay.status]}>{r.pay.statusLabel}</span></span>
          </li>) : (
          <li key={r.op.id}>
            <span><b>{r.op.label}</b><small className="muted mono">{r.op.id}{r.op.ref ? ` · ${r.op.ref}` : ''}</small><small className="muted">{when(r.op.at)}{r.op.memo && r.op.memo !== r.op.label ? ` · ${r.op.memo}` : ''}</small></span>
            <span className="wl-right">
              {r.op.available !== 0 && <b className={'wl-amt' + (r.op.available > 0 ? ' plus' : '')}>{r.op.available > 0 ? '+' : ''}{g(r.op.available)} HTG</b>}
              {r.op.reserved !== 0 && <small className="muted">{r.op.reserved > 0 ? 'réservé +' : 'réserve '}{g(Math.abs(r.op.reserved))} HTG</small>}
              <span className="pay-st ok">Enregistré</span>
            </span>
          </li>))}</ul> : <p className="muted">Aucune opération dans cette catégorie.</p>}
      </section>
      <p className="small muted center">Chaque opération est inscrite dans un registre comptable qui ne peut être ni modifié ni effacé. Les heures sont affichées dans ton fuseau horaire.</p>
    </div>
  );
}

function Countdown({ to }) {
  const [n, setN] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setN(Date.now()), 1000); return () => clearInterval(i); }, []);
  const s = Math.max(0, Math.floor((to - n) / 1000));
  return s ? <b>dans {Math.floor(s / 60)} min {String(s % 60).padStart(2, '0')} s</b> : <b>expiré, vérification…</b>;
}

function Eligibility({ d, onDone }) {
  const toast = useToast();
  const [country, setCountry] = useState(d.country || 'HT');
  return (
    <section className="card notice-card">
      <h2 className="h3">Avant d'utiliser l'argent réel</h2>
      <ul className="small">{d.eligibility.why.map(w => <li key={w}>{w}</li>)}</ul>
      {!d.country && <div className="row start"><select className="field" style={{ width: 'auto' }} value={country} onChange={e => setCountry(e.target.value)}><option value="HT">Haïti</option><option value="US">États-Unis</option><option value="CA">Canada</option><option value="FR">France</option><option value="DO">République dominicaine</option></select>
        <button className="btn sm" onClick={async () => { try { await api('/wallet/profile', { country }); onDone(); } catch (x) { toast(x.message, false); } }}>Enregistrer mon pays</button></div>}
      {d.eligibility.why.some(w => /18 ans/.test(w)) && <label className="check-row"><input type="checkbox" onChange={async e => { if (!e.target.checked) return; try { await api('/profile/adult', { confirm: true }); onDone(); } catch (x) { toast(x.message, false); } }} /> Je confirme avoir 18 ans ou plus. L'argent réel est interdit aux mineurs.</label>}
      <p className="small muted"><Icon.shield /> Jouer avec de l'argent est un choix : les parties gratuites restent toujours disponibles.</p>
    </section>
  );
}

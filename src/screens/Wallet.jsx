import { useEffect, useState } from 'react';
import { api, useToast, Icon } from '../lib.jsx';

/* Nous Deux Wallet : clair et sobre. Chaque solde a son propre compte ; rien n'est crédité avant la confirmation de MonCash. */
const g = c => (Number(c || 0) / 100).toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const day = t => new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const KIND = { deposit: 'Dépôt MonCash', coin_purchase: 'Achat de pièces', entry_fee: 'Inscription à un tournoi', entry_refund: 'Remboursement d\'inscription', prize: 'Récompense', commission: 'Commission', conversion: 'Conversion', withdrawal_hold: 'Retrait demandé', withdrawal_release: 'Retrait annulé', withdrawal: 'Retrait MonCash', adjustment: 'Ajustement', promo: 'Pièces offertes' };
const PAY = { PENDING: 'En attente de confirmation', CONFIRMED: 'Confirmé', FAILED: 'Échoué', EXPIRED: 'Expiré', REVIEW: 'En vérification' };
const BACK = { ok: ['ok', 'Paiement confirmé par MonCash : ton solde est crédité.'], attente: ['', 'Paiement pas encore confirmé par MonCash. Il sera crédité dès sa confirmation (vérification automatique).'], revue: ['', 'Le montant reçu diffère de la demande : un responsable vérifie avant de créditer.'], inconnu: ['err', 'Ce paiement n\'a pas été reconnu.'], echec: ['err', 'La vérification n\'a pas abouti. Réessaie depuis ton historique.'] };

export default function Wallet() {
  const toast = useToast();
  const [d, setD] = useState(null);
  const [amount, setAmount] = useState(500);
  const [busy, setBusy] = useState(false);
  const back = new URLSearchParams(location.search).get('depot');
  const load = () => api('/wallet').then(setD).catch(e => toast(e.message, false));
  useEffect(() => { load(); if (back) history.replaceState(null, '', '/wallet'); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return <div className="skeleton" />;
  const B = d.balances, F = d.features, R = d.rules;
  const usd = c => (R.usdRate ? ` ≈ ${(c / 100 / R.usdRate).toFixed(2)} USD` : '');
  async function deposit(e) {
    e.preventDefault(); setBusy(true);
    try { const r = await api('/wallet/deposit', { amount: Number(amount) }); location.href = r.redirectUrl; } catch (x) { toast(x.message, false); setBusy(false); }
  }
  async function buy(p) {
    if (!confirm(`Acheter ${p.coins} pièces pour ${p.htg} HTG ? Les pièces achetées ne sont pas convertibles en argent.`)) return;
    try { await api('/wallet/coins', { pkg: p.id }); toast(`${p.coins} pièces ajoutées`); load(); } catch (x) { toast(x.message, false); }
  }
  return (
    <div className="wallet">
      <header className="page-head"><p className="eyebrow">Nous Deux Wallet</p><h1 className="h1">Mon portefeuille</h1><p className="muted">Montants en gourdes (HTG). L'équivalent en dollars est indicatif (taux {R.usdRate} HTG pour 1 USD).</p></header>
      {back && BACK[back] && <p className={'notice ' + BACK[back][0]} role="status">{BACK[back][1]}</p>}

      <section className="wl-cards" aria-label="Mes soldes">
        <div className="wl-card main"><small>Solde disponible</small><b>{g(B.cash + B.cash_won)} HTG</b><span>{usd(B.cash + B.cash_won)}</span></div>
        <div className="wl-card"><small>dont gains retirables</small><b>{g(B.cash_won)} HTG</b><span>après vérifications</span></div>
        <div className="wl-card"><small>Réservé</small><b>{g(B.cash_reserved)} HTG</b><span>inscriptions, retraits en cours</span></div>
        <div className="wl-card"><small>En attente</small><b>{g(B.cash_pending)} HTG</b><span>dépôts non confirmés</span></div>
        <div className="wl-card coins"><small>Nous Coins</small><b>🪙 {B.coins.toLocaleString('fr-FR')}</b><span>{B.coins_bought} achetées · {B.coins_promo} offertes · {B.coins_won} gagnées</span></div>
      </section>

      {!d.eligibility.ok && <Eligibility d={d} onDone={load} />}

      <div className="two-col">
        <section className="card">
          <h2 className="h3">Ajouter de l'argent</h2>
          {F.deposits ? (
            <form onSubmit={deposit} className="wl-form">
              <label className="lbl" htmlFor="am">Montant (HTG)</label>
              <div className="chips wrap">{[250, 500, 1000, 2500].map(v => <button type="button" key={v} className="chip" aria-pressed={Number(amount) === v} onClick={() => setAmount(v)}>{v} HTG</button>)}</div>
              <input id="am" className="field" type="number" inputMode="numeric" min={R.minDeposit} max={R.maxDeposit} step="1" value={amount} onChange={e => setAmount(e.target.value)} />
              <p className="small muted">Minimum {R.minDeposit} HTG, maximum {R.maxDeposit} HTG par dépôt, {R.dailyDepositLimit} HTG par 24 h. Tu seras redirigé vers MonCash ; ton solde est crédité seulement quand MonCash confirme le paiement.</p>
              <button className="btn full moncash" disabled={busy || !d.eligibility.ok}>{busy ? 'Redirection vers MonCash…' : `Payer ${amount || 0} HTG avec MonCash`}</button>
            </form>
          ) : <p className="muted">Les dépôts MonCash ne sont pas encore ouverts. Tu peux déjà jouer et participer aux tournois gratuits.</p>}
        </section>

        <section className="card">
          <h2 className="h3">Acheter des pièces</h2>
          <p className="muted small">Pour personnaliser ton profil et débloquer des éléments. 1 HTG = {R.coinRate} pièces ; bonus sur les grandes formules. Payé avec ton solde.</p>
          <div className="coin-packs">{d.packages.map(p => <button key={p.id} className="coin-pack" disabled={!F.cashToCoins || B.cash + B.cash_won < p.htg * 100} onClick={() => buy(p)}><b>🪙 {p.coins}</b><span>{p.htg} HTG</span>{p.coins > p.htg * R.coinRate && <em>+{Math.round(100 * (p.coins / (p.htg * R.coinRate) - 1))} %</em>}</button>)}</div>
          <h3 className="sect">Convertir des pièces en argent</h3>
          <p className="small muted">{F.coinsToCash ? 'Seules les pièces gagnées sont convertibles, avec des limites journalières.' : 'Indisponible : la conversion de pièces en argent n\'est pas autorisée pour le moment.'}</p>
          <h3 className="sect">Retirer</h3>
          <p className="small muted">{F.withdrawals ? `Retrait vers ton numéro MonCash, minimum ${R.minWithdrawal} HTG, après vérification d'identité.` : 'Les retraits sont temporairement indisponibles. Aucun retrait n\'est simulé : ils ouvriront quand le service MonCash correspondant sera autorisé.'}</p>
        </section>
      </div>

      {d.payments.length > 0 && (
        <section className="card">
          <h2 className="h3">Mes dépôts</h2>
          <ul className="wl-list">{d.payments.map(p => (
            <li key={p.id}><span><b>{g(p.paid_amount ?? p.amount)} HTG</b> <small className="muted">{day(p.created_at)}</small></span>
              <span className={'pay-st ' + p.status.toLowerCase()}>{PAY[p.status]}</span>
              {p.status === 'PENDING' && <button className="link sm" onClick={async () => { try { const r = await api(`/wallet/deposit/${p.id}/verify`, {}); toast(r.status === 'CONFIRMED' ? 'Paiement confirmé' : 'Toujours en attente chez MonCash', r.status === 'CONFIRMED'); load(); } catch (x) { toast(x.message, false); } }}>Vérifier</button>}
            </li>))}</ul>
        </section>
      )}

      <section className="card">
        <h2 className="h3">Historique</h2>
        {d.history.length ? <ul className="wl-hist">{d.history.map(t => {
          const htgSum = t.lines.filter(l => l.cur === 'HTG' && !l.kind.includes('reserved')).reduce((s, l) => s + l.amount, 0), coins = t.lines.filter(l => l.cur === 'COIN').reduce((s, l) => s + l.amount, 0);
          return <li key={t.id}><span><b>{KIND[t.kind] || t.kind}</b><small className="muted">{day(t.at)}{t.memo && t.memo !== KIND[t.kind] ? ` · ${t.memo}` : ''}</small></span>
            <span className="wl-amt">{htgSum ? <b className={htgSum > 0 ? 'w' : ''}>{htgSum > 0 ? '+' : ''}{g(htgSum)} HTG</b> : null}{coins ? <b className={coins > 0 ? 'w' : ''}>{coins > 0 ? '+' : ''}{coins} 🪙</b> : null}</span></li>;
        })}</ul> : <p className="muted">Aucune opération pour l'instant.</p>}
      </section>
      <p className="small muted center">Chaque opération est inscrite dans un registre comptable qui ne peut être ni modifié ni effacé. Commission annoncée sur les gains de tournois payants : {R.commissionPct} %, affichée avant toute inscription.</p>
    </div>
  );
}

function Eligibility({ d, onDone }) {
  const toast = useToast();
  const [country, setCountry] = useState(d.country || 'HT');
  return (
    <section className="card notice-card">
      <h2 className="h3">Avant d'utiliser l'argent réel</h2>
      <ul className="small">{d.eligibility.why.map(w => <li key={w}>{w}</li>)}</ul>
      {!d.country && <div className="row"><select className="field" style={{ width: 'auto' }} value={country} onChange={e => setCountry(e.target.value)}><option value="HT">Haïti</option><option value="US">États-Unis</option><option value="CA">Canada</option><option value="FR">France</option><option value="DO">République dominicaine</option></select>
        <button className="btn sm" onClick={async () => { try { await api('/wallet/profile', { country }); onDone(); } catch (x) { toast(x.message, false); } }}>Enregistrer mon pays</button></div>}
      {d.eligibility.why.some(w => /18 ans/.test(w)) && <label className="check-row"><input type="checkbox" onChange={async e => { if (!e.target.checked) return; try { await api('/profile/adult', { confirm: true }); onDone(); } catch (x) { toast(x.message, false); } }} /> Je confirme avoir 18 ans ou plus. Les fonctions avec de l'argent réel sont interdites aux mineurs.</label>}
    </section>
  );
}

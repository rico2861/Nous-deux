import { useEffect, useMemo, useState } from 'react';
import { api, useToast, Icon, fold, usePages, Pager } from '../lib.jsx';
import { MODES, MODE } from '../../shared/content.js';
import { TTT_SIZES, DOMINO_VARIANTS, TIMERS } from '../../shared/arena.js';
import { FAMILIES, GAME_FAMILY } from '../../shared/profile.js';

/* Pages d'administration de la plateforme : catalogue, tournois, wallets, MonCash, finance, fraude, système.
   Les pages financières restent sobres et explicites ; chaque action sensible demande une justification. */
const g = n => Number(n || 0).toLocaleString('fr-FR', { maximumFractionDigits: 2 });
const dt = t => (t ? new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const local = t => { const d = new Date(t - new Date().getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); };
function useLoad(path, deps = []) {
  const [d, setD] = useState(null), [err, setErr] = useState('');
  const load = () => { setErr(''); return api(path).then(setD).catch(e => setErr(e.message)); };
  useEffect(() => { setD(null); load(); }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return [d, load, err];
}
const Err = ({ err }) => (err ? <div className="card"><p className="err">{err}</p></div> : null);
const Badge = ({ s, map }) => <span className={'badge st-' + String(s).toLowerCase()}>{map?.[s] || s}</span>;

export default function Platform({ page, rest, me, perms, onNav, onUser, onGame }) {
  const P = {
    catalogue: <Catalogue />, tournois: rest[0] === 'nouveau' ? <TournamentForm onDone={id => onNav('tournois/' + id)} /> : rest[0] ? <TournamentAdmin id={rest[0]} edit={rest[1] === 'modifier'} onNav={onNav} onGame={onGame} perms={perms} me={me} /> : <TournamentList onNav={onNav} />,
    finance: <FinanceOverview onUser={onUser} onNav={onNav} />, parrainage: <ReferralAdmin />, transactions: <Transactions key="t" preset={rest[0] ? { q: rest[0] } : {}} onUser={onUser} />, depots: <Transactions key="d" preset={{ type: 'deposit' }} onUser={onUser} />,
    commissions: <Commissions />, tresorerie: <Treasury />, paiement: <Gateway />, rapports: <Reports />,
    wallets: <Wallets onUser={onUser} onNav={onNav} />, retraits: <Payouts />, registre: <Ledger />, fraude: <Fraud />, parametres: <Settings />, roles: <Roles />, audit: <Audit />, erreurs: <ErrorLog onUser={onUser} onGame={onGame} />,
  };
  return P[page] || <p>Page inconnue.</p>;
}


function ReferralAdmin() {
  const toast = useToast();
  const [d, load, err] = useLoad('/admin/referrals');
  const [enabled, setEnabled] = useState(false);
  const [minNet, setMinNet] = useState('500');
  const [maxPct, setMaxPct] = useState('25');
  const [observationDays, setObservationDays] = useState('7');
  const [conversionPoints, setConversionPoints] = useState('100');
  const [conversionHtg, setConversionHtg] = useState('250');
  const [minConversion, setMinConversion] = useState('100');
  const [tiers, setTiers] = useState([]);
  const [reserveAmount, setReserveAmount] = useState('');
  const [reserveSource, setReserveSource] = useState('');
  const [reserveRef, setReserveRef] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!d?.config) return;
    setEnabled(!!d.config['referral.enabled']);
    setMinNet(String(d.config['referral.minNetContributionHtg']));
    setMaxPct(String(d.config['referral.maxContributionPct']));
    setObservationDays(String(d.config['referral.observationDays']));
    setConversionPoints(String(d.config['referral.pointsPerConversion']));
    setConversionHtg(String(d.config['referral.htgPerConversion']));
    setMinConversion(String(d.config['referral.minConversionPoints']));
    setTiers((d.config['referral.tiers'] || []).map(x => ({ minHtg: String(x.minHtg), points: String(x.points) })));
  }, [d]);
  async function save() {
    const cleanTiers = tiers.map(x => ({ minHtg: Number(x.minHtg), points: Number(x.points) })).sort((x, y) => x.minHtg - y.minHtg);
    if (!cleanTiers.length || cleanTiers.some((x, i) => !Number.isFinite(x.minHtg) || x.minHtg <= 0 || !Number.isSafeInteger(x.points) || x.points <= 0 || (i && x.minHtg <= cleanTiers[i - 1].minHtg))) {
      toast('Vérifie les paliers : montants croissants et points entiers positifs.', false);
      return;
    }
    setBusy(true);
    try {
      await api('/admin/referrals/config', {
        'referral.enabled': enabled,
        'referral.minNetContributionHtg': Number(minNet),
        'referral.maxContributionPct': Number(maxPct),
        'referral.observationDays': Number(observationDays),
        'referral.pointsPerConversion': Number(conversionPoints),
        'referral.htgPerConversion': Number(conversionHtg),
        'referral.minConversionPoints': Number(minConversion),
        'referral.tiers': cleanTiers,
      }, 'PATCH');
      toast('Paramètres enregistrés');
      load();
    } catch (e) { toast(e.message, false); }
    finally { setBusy(false); }
  }
  async function fund(e) {
    e.preventDefault(); setBusy(true);
    try {
      await api('/admin/referrals/reserve', { amountHtg: Number(reserveAmount), source: reserveSource, reference: reserveRef });
      toast('Réserve financée');
      setReserveAmount(''); setReserveSource(''); setReserveRef('');
      load();
    } catch (e) { toast(e.message, false); }
    finally { setBusy(false); }
  }
  async function validate(item) {
    const raw = window.prompt('Contribution nette réelle vérifiée (HTG) pour ' + item.referred);
    if (raw === null) return;
    const evidenceRef = window.prompt('Référence de preuve (transaction ou règlement)');
    if (!evidenceRef) return;
    setBusy(true);
    try {
      await api('/admin/referrals/' + item.id + '/validate', { netContributionHtg: Number(raw), evidenceRef });
      toast('Parrainage validé');
      load();
    } catch (e) { toast(e.message, false); }
    finally { setBusy(false); }
  }
  if (err) return <Err err={err} />;
  if (!d) return <div className="skeleton" />;
  return <div className="adm-stack">
    <section className="card">
      <h2 className="h3">Programme de parrainage</h2>
      <p className="muted small">Aucun point à l’inscription. La récompense devient validable après un premier dépôt confirmé, une première partie payante terminée, une période d’observation et le contrôle de la contribution nette. Les fonds des joueurs ne financent jamais cette réserve.</p>
      <label className="check-row"><input type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)} /> Activer le programme</label>
      <div className="form-grid">
        <label>Contribution nette minimum (HTG)<input className="field" type="number" min="1" value={minNet} onChange={e => setMinNet(e.target.value)} /></label>
        <label>Part maximale de contribution nette (%)<input className="field" type="number" min="1" max="100" value={maxPct} onChange={e => setMaxPct(e.target.value)} /></label>
        <label>Jours d’observation<input className="field" type="number" min="0" max="90" value={observationDays} onChange={e => setObservationDays(e.target.value)} /></label>
        <label>Seuil minimum de conversion (points)<input className="field" type="number" min="1" value={minConversion} onChange={e => setMinConversion(e.target.value)} /></label>
        <label>Points par conversion<input className="field" type="number" min="1" value={conversionPoints} onChange={e => setConversionPoints(e.target.value)} /></label>
        <label>Valeur correspondante (HTG)<input className="field" type="number" min="1" value={conversionHtg} onChange={e => setConversionHtg(e.target.value)} /></label>
      </div>
      <h3 className="sect">Paliers du premier dépôt confirmé</h3>
      <div className="adm-stack">
        {tiers.map((tier, i) => <div className="row" key={i}>
          <label style={{ flex: 1, minWidth: 0 }}>Dépôt minimum (HTG)<input className="field" type="number" min="1" value={tier.minHtg} onChange={e => setTiers(v => v.map((x, j) => j === i ? { ...x, minHtg: e.target.value } : x))} /></label>
          <label style={{ flex: 1, minWidth: 0 }}>Points attribués<input className="field" type="number" min="1" step="1" value={tier.points} onChange={e => setTiers(v => v.map((x, j) => j === i ? { ...x, points: e.target.value } : x))} /></label>
          <button className="btn ghost sm" type="button" aria-label="Supprimer ce palier" disabled={tiers.length <= 1} onClick={() => setTiers(v => v.filter((_, j) => j !== i))}>Supprimer</button>
        </div>)}
        <button className="btn ghost sm" type="button" disabled={tiers.length >= 20} onClick={() => setTiers(v => [...v, { minHtg: '', points: '' }])}>Ajouter un palier</button>
      </div>
      <button className="btn" disabled={busy} onClick={save}>Enregistrer les paramètres</button>
      <p className="small muted">Les points calculés restent plafonnés par la contribution nette positive, le plafond par parrainage et les budgets de la plateforme.</p>
    </section>
    <section className="card">
      <h2 className="h3">Réserve de récompenses</h2>
      <p className="muted">Solde comptable : <b>{g(d.reserveHtg)} HTG</b>. Le financement est limité aux commissions disponibles de la plateforme et exige une source ainsi qu’une référence de rapprochement.</p>
      <form className="form-grid" onSubmit={fund}>
        <label>Montant (HTG)<input className="field" type="number" min="100" required value={reserveAmount} onChange={e => setReserveAmount(e.target.value)} /></label>
        <label>Source des fonds<input className="field" required maxLength={80} value={reserveSource} onChange={e => setReserveSource(e.target.value)} placeholder="Compte entreprise" /></label>
        <label className="full">Référence de transaction<input className="field" required maxLength={100} value={reserveRef} onChange={e => setReserveRef(e.target.value)} /></label>
        <button className="btn" disabled={busy}>Enregistrer le financement</button>
      </form>
    </section>
    <section className="card">
      <h2 className="h3">Suivi et validation</h2>
      <div className="prof-stats">
        <div><small>Invitations</small><b>{d.stats.invited}</b></div>
        <div><small>En attente</small><b>{d.stats.pending}</b></div>
        <div><small>Validés</small><b>{d.stats.validated}</b></div>
        <div><small>Points attribués</small><b>{d.stats.points}</b></div>
        <div><small>Contribution nette (HTG)</small><b>{g(d.stats.netContributionHtg)}</b></div>
      </div>
      {d.referrals.length ? <div className="table-wrap"><table className="data-table"><thead><tr><th>Parrain</th><th>Invité</th><th>Statut</th><th>Contribution nette</th><th>Points</th><th>Action</th></tr></thead><tbody>{d.referrals.map(x => <tr key={x.id}><td>{x.referrer}</td><td>{x.referred}</td><td>{x.status}</td><td>{x.netContributionHtg == null ? '—' : g(x.netContributionHtg) + ' HTG'}</td><td>{x.points}</td><td>{x.status === 'pending' ? <button className="btn sm" disabled={busy || !enabled} onClick={() => validate(x)}>Valider</button> : '—'}</td></tr>)}</tbody></table></div> : <p className="muted">Aucun parrainage enregistré.</p>}
    </section>
  </div>;
}

/* ======================= Jeux : catalogue et règles ======================= */
function Catalogue() {
  const toast = useToast();
  const [d, load, err] = useLoad('/admin/settings');
  if (err) return <Err err={err} />; if (!d) return <div className="skeleton" />;
  const S = d.settings, off = new Set(S['games.disabled']);
  const save = async patch => { try { await api('/admin/settings', patch); toast('Enregistré'); load(); } catch (x) { toast(x.message, false); } };
  const byFam = Object.entries(FAMILIES).map(([k, l]) => [l, MODES.filter(m => (GAME_FAMILY[m.id] || 'social') === k)]).filter(([, l]) => l.length);
  return (
    <div className="adm-stack">
      <section className="card">
        <h2 className="h3">Morpion Arena : tailles autorisées</h2>
        <div className="chips wrap">{TTT_SIZES.map(n => <button key={n} className="chip" aria-pressed={S['arena.tttSizes'].includes(n)} onClick={() => { const v = S['arena.tttSizes'].includes(n) ? S['arena.tttSizes'].filter(x => x !== n) : [...S['arena.tttSizes'], n].sort((a, b) => a - b); if (v.length) save({ 'arena.tttSizes': v }); }}>{n}×{n}</button>)}</div>
        <h2 className="h3" style={{ marginTop: 16 }}>Domino Arena : variantes autorisées</h2>
        <div className="chips wrap">{Object.entries(DOMINO_VARIANTS).map(([k, l]) => <button key={k} className="chip" aria-pressed={S['arena.dominoVariants'].includes(k)} onClick={() => { const v = S['arena.dominoVariants'].includes(k) ? S['arena.dominoVariants'].filter(x => x !== k) : [...S['arena.dominoVariants'], k]; if (v.length) save({ 'arena.dominoVariants': v }); }}>{l}</button>)}</div>
      </section>
      <section className="card">
        <h2 className="h3">Publication des jeux</h2>
        <p className="muted small">Un jeu désactivé disparaît du catalogue et ne peut plus être lancé ; les parties en cours continuent.</p>
        {byFam.map(([fam, list]) => (
          <div key={fam}><h3 className="sect">{fam}</h3>
            <ul className="adm-list">{list.map(m => (
              <li key={m.id}><span><b>{m.t}</b> <small className="muted">{m.id}{m.k === 'arena' ? ' · multijoueur' : ''}</small></span>
                <label className="switch-row"><input type="checkbox" className="toggle" checked={!off.has(m.id)} onChange={e => save({ 'games.disabled': e.target.checked ? [...off].filter(x => x !== m.id) : [...off, m.id] })} /></label></li>))}</ul>
          </div>))}
      </section>
    </div>
  );
}

/* ======================= Tournois ======================= */
const T_ST = { DRAFT: 'Brouillon', PUBLISHED: 'Publié', REGISTRATION_OPEN: 'Inscriptions ouvertes', REGISTRATION_CLOSED: 'Inscriptions closes', READY: 'Prêt', LIVE: 'En cours', COMPLETED: 'Terminé', PAUSED: 'En pause', CANCELLED: 'Annulé', DISPUTED: 'Litige', REFUND_PENDING: 'Remboursement', REFUNDED: 'Remboursé' };
function TournamentList({ onNav }) {
  const [d, , err] = useLoad('/admin/tournaments');
  const [f, setF] = useState('all');
  if (err) return <Err err={err} />; if (!d) return <div className="skeleton" />;
  const groups = { all: 'Tous', public: 'Publics', private: 'Privés', open: 'Inscriptions', live: 'En cours', disputes: 'Litiges', done: 'Terminés' };
  const ok = t => f === 'all' || (f === 'public' && t.visibility === 'public') || (f === 'private' && t.visibility === 'private') || (f === 'open' && ['PUBLISHED', 'REGISTRATION_OPEN'].includes(t.status)) || (f === 'live' && ['READY', 'LIVE', 'PAUSED'].includes(t.status)) || (f === 'disputes' && (t.openDisputes || t.status === 'DISPUTED')) || (f === 'done' && ['COMPLETED', 'CANCELLED', 'REFUNDED'].includes(t.status));
  const list = d.tournaments.filter(ok);
  return (
    <div className="adm-stack">
      <div className="row between start"><div className="seg-tabs">{Object.entries(groups).map(([k, l]) => <button key={k} className={f === k ? 'on' : ''} onClick={() => setF(k)}>{l}</button>)}</div><button className="btn" onClick={() => onNav('tournois/nouveau')}><Icon.plus />Créer un tournoi</button></div>
      {!d.paidEnabled && <p className="notice small">Tournois payants désactivés (Paramètres → Finances). Ils ne s'activent qu'après validation juridique.</p>}
      {list.length ? <div className="t-grid">{list.map(t => (
        <a key={t.id} href={'/admin/tournois/' + t.id} className="card t-card" onClick={e => { e.preventDefault(); onNav('tournois/' + t.id); }}>
          <div className="t-img">{t.image}</div>
          <div><b>{t.name}</b><small className="muted">{t.game} · {t.formatLabel} · {t.visibility === 'private' ? 'privé' : 'public'}</small>
            <small>{t.registered}/{t.maxPlayers} inscrits · début {dt(t.startAt)}</small></div>
          <Badge s={t.status} map={T_ST} />{t.openDisputes ? <em className="alert">{t.openDisputes} litige(s)</em> : null}
        </a>))}</div> : <p className="muted">Aucun tournoi.</p>}
    </div>
  );
}
function TournamentForm({ initial, onDone }) {
  const toast = useToast();
  const now = Date.now();
  const [commissionData] = useLoad('/admin/commission');
  const [f, setF] = useState(() => initial || { name: '', description: '', image: '🏆', mode: 'tttx', format: 'single_elim', config: { size: 3, k: 3, target: 2, timer: 30 }, minPlayers: 4, maxPlayers: 16, entryFee: 0, prizeMode: 'trophy', prizeSponsor: 0, prizeSplit: [100], visibility: 'public', manualApproval: false, regOpenAt: now, regCloseAt: now + 2 * 86400000, startAt: now + 2 * 86400000 + 3600000, matchMinutes: 60, rules: '', conditions: '', refundPolicy: '' });
  const [busy, setBusy] = useState(false);
  const set = patch => setF(x => ({ ...x, ...patch })), setC = patch => setF(x => ({ ...x, config: { ...x.config, ...patch } }));
  const split = f.prizeSplit.join(', ');
  async function save(e) {
    e.preventDefault(); setBusy(true);
    try { const r = initial ? await api('/admin/tournaments/' + initial.id, f) : await api('/admin/tournaments', f); toast(initial ? 'Tournoi modifié' : 'Brouillon enregistré'); onDone(r.id); } catch (x) { toast(x.message, false); }
    setBusy(false);
  }
  const fee = Number(f.entryFee) || 0;
  const sponsor = Number(f.prizeSponsor) || 0;
  const minGross = fee * f.minPlayers + sponsor;
  const maxGross = fee * f.maxPlayers + sponsor;
  const commissionPct = Number(commissionData?.current?.games?.[f.mode]?.tournament ?? commissionData?.current?.competitions?.tournament ?? commissionData?.current?.default ?? 15);
  const money = gross => f.prizeSplit.map((p, i) => {
    const amount = Math.floor(gross * Number(p || 0) / 100);
    const commission = Math.floor(amount * commissionPct / 100);
    return { place: i + 1, pct: Number(p || 0), gross: amount, commission, net: amount - commission };
  });
  return (
    <form className="adm-stack" onSubmit={save}>
      <section className="card form-grid">
        <h2 className="h3 full">L'événement</h2>
        <label>Nom<input className="field" required maxLength={80} value={f.name} onChange={e => set({ name: e.target.value })} placeholder="Coupe Kompa du Domino" /></label>
        <label>Image (emoji)<input className="field" maxLength={4} value={f.image} onChange={e => set({ image: e.target.value })} /></label>
        <label className="full">Description<textarea className="field" rows={3} value={f.description} onChange={e => set({ description: e.target.value })} /></label>
        <label>Jeu<select className="field" value={f.mode} onChange={e => set({ mode: e.target.value, config: e.target.value === 'domino' ? { variant: 'block', target: 100, timer: 30 } : { size: 3, k: 3, target: 2, timer: 30 } })}><option value="tttx">Morpion Arena</option><option value="domino">Domino Arena</option></select></label>
        <label>Format<select className="field" value={f.format} onChange={e => set({ format: e.target.value })}><option value="single_elim">Élimination directe</option><option value="round_robin">Championnat toutes rondes (16 max)</option></select></label>
        {f.mode === 'tttx' ? <>
          <label>Plateau<select className="field" value={f.config.size} onChange={e => setC({ size: Number(e.target.value), k: Math.min(f.config.k, Number(e.target.value), 6) })}>{TTT_SIZES.map(n => <option key={n} value={n}>{n}×{n}</option>)}</select></label>
          <label>Aligner<select className="field" value={f.config.k} onChange={e => setC({ k: Number(e.target.value) })}>{[3, 4, 5, 6].filter(k => k <= Math.min(6, f.config.size)).map(k => <option key={k} value={k}>{k}</option>)}</select></label>
          <label>Manches gagnantes par match<select className="field" value={f.config.target} onChange={e => setC({ target: Number(e.target.value) })}>{[1, 2, 3].map(k => <option key={k} value={k}>{k}</option>)}</select></label>
        </> : <>
          <label>Variante<select className="field" value={f.config.variant} onChange={e => setC({ variant: e.target.value })}>{Object.entries(DOMINO_VARIANTS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label>Score cible<input className="field" type="number" min={50} max={500} step={50} value={f.config.target} onChange={e => setC({ target: Number(e.target.value) })} /></label>
        </>}
        <label>Chrono par coup<select className="field" value={f.config.timer} onChange={e => setC({ timer: Number(e.target.value) })}>{TIMERS.map(t => <option key={t} value={t}>{t ? `${t} s` : 'Aucun'}</option>)}</select></label>
        <label>Délai par match (minutes)<input className="field" type="number" min={5} max={10080} value={f.matchMinutes} onChange={e => set({ matchMinutes: Number(e.target.value) })} /></label>
      </section>
      <section className="card form-grid">
        <h2 className="h3 full">Participants et calendrier</h2>
        <label>Minimum<input className="field" type="number" min={2} value={f.minPlayers} onChange={e => set({ minPlayers: Number(e.target.value) })} /></label>
        <label>Maximum<input className="field" type="number" min={2} max={256} value={f.maxPlayers} onChange={e => set({ maxPlayers: Number(e.target.value) })} /></label>
        <label>Ouverture des inscriptions<input className="field" type="datetime-local" value={local(f.regOpenAt)} onChange={e => set({ regOpenAt: new Date(e.target.value).getTime() })} /></label>
        <label>Clôture des inscriptions<input className="field" type="datetime-local" value={local(f.regCloseAt)} onChange={e => set({ regCloseAt: new Date(e.target.value).getTime() })} /></label>
        <label>Début<input className="field" type="datetime-local" value={local(f.startAt)} onChange={e => set({ startAt: new Date(e.target.value).getTime() })} /></label>
        <label>Visibilité<select className="field" value={f.visibility} onChange={e => set({ visibility: e.target.value })}><option value="public">Public (catalogue)</option><option value="private">Privé (lien d'invitation)</option></select></label>
        <label className="check-row full"><input type="checkbox" checked={f.manualApproval} onChange={e => set({ manualApproval: e.target.checked })} /> Valider chaque inscription à la main</label>
        <p className="small muted full">Heures affichées dans ton fuseau ; le tournoi est enregistré à l'heure d'Haïti (America/Port-au-Prince).</p>
      </section>
      <section className="card form-grid">
        <h2 className="h3 full">Inscription et récompenses</h2>
        <label>Frais d'inscription (HTG)<input className="field" type="number" min={0} value={f.entryFee} onChange={e => set({ entryFee: Number(e.target.value) })} /></label>
        <label>Récompense<select className="field" value={f.prizeMode} onChange={e => set({ prizeMode: e.target.value })}><option value="trophy">Trophée seulement</option><option value="cash">Argent (si activé)</option></select></label>
        {f.prizeMode === 'cash' && <label>Montant garanti par l'organisateur (HTG)<input className="field" type="number" min={0} value={f.prizeSponsor} onChange={e => set({ prizeSponsor: Number(e.target.value) })} /></label>}
        <label>Répartition (%)<input className="field" value={split} onChange={e => set({ prizeSplit: e.target.value.split(/[,; ]+/).filter(Boolean).map(Number) })} placeholder="100 ou 60, 30, 10" /></label>
        {(fee > 0 || f.prizeMode === 'cash') && <div className="full fin-box"><b>Répartition affichée aux joueurs avant l'inscription</b>
          <p className="small">Avec le minimum ({f.minPlayers} joueurs) : {g(minGross)} HTG bruts. Si le tournoi est complet ({f.maxPlayers} joueurs) : {g(maxGross)} HTG bruts. Chaque gagnant paie une commission de {commissionPct} % sur son propre gain brut ; le taux est figé à la création du tournoi.</p>
          <ul className="small">{money(maxGross).map(p => <li key={p.place}>{p.place}e place : {p.pct} % = {g(p.gross)} HTG bruts − {g(p.commission)} HTG de commission ({commissionPct} %) → {g(p.net)} HTG nets</li>)}</ul>
          {Math.round(f.prizeSplit.reduce((sum, p) => sum + Number(p || 0), 0) * 100) / 100 !== 100 && <p className="small notice">La répartition doit totaliser exactement 100 % avant l'enregistrement. Total actuel : {f.prizeSplit.reduce((sum, p) => sum + Number(p || 0), 0)} %.</p>}
          <p className="small muted">Les montants définitifs seront calculés à partir des inscriptions effectivement payées. La contribution de l'organisateur s'ajoute au fonds de récompenses.</p></div>}
        <label className="full">Règles<textarea className="field" rows={3} value={f.rules} onChange={e => set({ rules: e.target.value })} placeholder="Fair-play, délais, abandons…" /></label>
        <label className="full">Conditions de participation<textarea className="field" rows={2} value={f.conditions} onChange={e => set({ conditions: e.target.value })} /></label>
        <label className="full">Politique de remboursement<textarea className="field" rows={2} value={f.refundPolicy} onChange={e => set({ refundPolicy: e.target.value })} placeholder="Remboursement intégral si annulé ou minimum non atteint." /></label>
      </section>
      <div className="row start"><button className="btn" disabled={busy}>{initial ? 'Enregistrer les modifications' : 'Enregistrer le brouillon'}</button><span className="small muted">Un brouillon n'est visible par personne tant qu'il n'est pas publié.</span></div>
    </form>
  );
}
function TournamentAdmin({ id, edit, onNav, onGame }) {
  const toast = useToast();
  const [d, load, err] = useLoad('/admin/tournaments/' + id, [id]);
  const [who, setWho] = useState('');
  if (err) return <Err err={err} />; if (!d) return <div className="skeleton" />;
  const t = d.tournament;
  if (edit) return <TournamentForm initial={{ ...t, entryFee: t.entryFee, prizeSponsor: t.prizeSponsor }} onDone={() => onNav('tournois/' + id)} />;
  const act = async (a, body = {}) => { try { await api(`/admin/tournaments/${id}/${a}`, body); toast('C\'est fait'); load(); } catch (x) { toast(x.message, false); } };
  const link = t.inviteToken ? `${location.origin}/tournois/${t.slug}?invite=${t.inviteToken}` : null;
  const rounds = [...new Set(t.matches.map(m => m.round))];
  return (
    <div className="adm-stack">
      <section className="card t-hero">
        <div className="t-img big">{t.image}</div>
        <div><h2 className="h2">{t.name}</h2><p className="muted">{t.game} · {t.configLabel} · {t.formatLabel} · {t.visibility === 'private' ? 'Privé' : 'Public'}</p>
          <p className="small">Inscriptions {dt(t.regOpenAt)} → {dt(t.regCloseAt)} · début {dt(t.startAt)} · {t.registered}/{t.maxPlayers} inscrits (minimum {t.minPlayers})</p>
          {t.statusReason && <p className="small muted">{t.statusReason}</p>}</div>
        <Badge s={t.status} map={T_ST} />
      </section>
      <div className="row wrap start">
        {t.status === 'DRAFT' && <><button className="btn" onClick={() => act('publish')}>Publier</button><button className="btn ghost" onClick={() => onNav(`tournois/${id}/modifier`)}>Modifier</button></>}
        {t.status === 'PUBLISHED' && <button className="btn ghost" onClick={() => onNav(`tournois/${id}/modifier`)}>Modifier</button>}
        {['REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'READY', 'LIVE'].includes(t.status) && <button className="btn ghost" onClick={() => act('pause', { reason: prompt('Raison de la pause ?') || '' })}>Suspendre</button>}
        {t.status === 'PAUSED' && <button className="btn" onClick={() => act('resume')}>Reprendre</button>}
        {['LIVE', 'DISPUTED'].includes(t.status) && <button className="btn" onClick={() => act('close')}>Clôturer et attribuer</button>}
        {!['COMPLETED', 'CANCELLED', 'REFUNDED', 'REFUND_PENDING'].includes(t.status) && <button className="btn ghost danger" onClick={() => { const r = prompt('Raison de l\'annulation (les frais seront remboursés) :'); if (r) act('cancel', { reason: r }); }}>Annuler</button>}
        <a className="btn ghost" href={'/tournois/' + t.slug} target="_blank" rel="noreferrer">Voir la page publique</a>
      </div>
      {link && <section className="card"><h3 className="sect">Lien d'invitation privé</h3><code className="break">{link}</code><div className="row start"><button className="btn sm" onClick={() => { navigator.clipboard?.writeText(link); toast('Lien copié'); }}>Copier</button><button className="btn sm ghost" onClick={() => act('revoke_link')}>Révoquer et générer un nouveau lien</button></div></section>}
      {(t.entryFee > 0 || t.prizeMode === 'cash') ? <section className="card"><h3 className="sect">Répartition financière</h3>
        <p className="small">Frais {g(t.finance.entryFee)} HTG · collecté {g(t.finance.collected)} HTG · garanti {g(t.finance.sponsor)} HTG · brut {g(t.finance.gross)} HTG · commission {t.finance.commissionPct} %</p>
        <ul className="small">{t.finance.places.map(p => <li key={p.place}>{p.place}e : {p.pct} % → brut {g(p.gross)} HTG, commission {g(p.commission)}, net {g(p.net)} HTG</li>)}</ul>
      </section> : <section className="card"><h3 className="sect">Récompenses</h3><p className="small">Trophée sur le profil (gratuit, aucune somme en jeu).</p></section>}
      <section className="card"><h3 className="sect">Participants ({t.participants.length})</h3>
        <div className="row start"><input className="field" placeholder="@pseudo" value={who} onChange={e => setWho(e.target.value)} style={{ maxWidth: 220 }} /><button className="btn sm" onClick={() => act('participants', { action: 'add', user: who })}>Ajouter</button></div>
        <ul className="adm-list">{t.participants.map(p => <li key={p.userId}><span><b>{p.prenom}</b> <small className="muted">@{p.pseudo}{p.seed ? ` · tête de série ${p.seed}` : ''}</small></span><span className="small">{p.status === 'pending_approval' ? <button className="btn sm" onClick={() => act('participants', { action: 'approve', user: p.userId })}>Valider</button> : P_ST[p.status] || p.status}{p.points ? ` · ${p.points} pts` : ''}</span>
          {!['withdrawn', 'disqualified'].includes(p.status) && <button className="link sm" onClick={() => { if (confirm(`Retirer ${p.prenom} ?`)) act('participants', { action: 'remove', user: p.userId }); }}>Retirer</button>}</li>)}</ul>
      </section>
      {rounds.length > 0 && <section className="card"><h3 className="sect">Matchs</h3>
        {rounds.map(r => <div key={r}><p className="small"><b>{t.format === 'single_elim' ? roundName(r, rounds.length) : `Journée ${r}`}</b></p>
          <ul className="adm-list">{t.matches.filter(m => m.round === r).map(m => <li key={m.id}><span>{m.aName || '—'} <small className="muted">contre</small> {m.bName || 'exempt'}</span><span className="small">{m.status === 'done' ? `🏆 ${m.winner === m.a ? m.aName : m.bName} (${m.how})` : m.status === 'bye' ? 'exempt' : m.status === 'live' ? `en cours · limite ${dt(m.deadline)}` : 'à venir'}</span>{m.gameId && <button className="link sm" onClick={() => onGame(m.gameId)}>Voir</button>}</li>)}</ul></div>)}
      </section>}
      {t.standings?.length > 0 && <section className="card"><h3 className="sect">Classement</h3><ol className="small">{t.standings.map(s => <li key={s.userId}>{s.prenom} @{s.pseudo} · {s.wins} V / {s.losses} D{s.points != null ? ` · ${s.points} pts` : ''}</li>)}</ol></section>}
      {d.tournament.disputes?.length > 0 && <section className="card"><h3 className="sect">Litiges</h3>
        <ul className="adm-list">{d.tournament.disputes.map(x => { const m = t.matches.find(y => y.id === x.match_id); return <li key={x.id}><span><b>{x.status === 'open' ? 'Ouvert' : 'Réglé'}</b> · {m ? `${m.aName} contre ${m.bName}` : ''}<br /><small>{x.reason}</small>{x.decision && <><br /><small className="muted">Décision : {x.decision}</small></>}</span>
          {x.status === 'open' && m && <span className="row">{[m.a, m.b].map(w => <button key={w} className="btn sm ghost" onClick={() => { const dec = prompt('Décision motivée :'); if (dec) act(`disputes/${x.id}`, { decision: dec, winner: w }); }}>Vainqueur : {w === m.a ? m.aName : m.bName}</button>)}<button className="btn sm ghost" onClick={() => { const dec = prompt('Décision motivée (résultat maintenu) :'); if (dec) act(`disputes/${x.id}`, { decision: dec }); }}>Maintenir</button></span>}</li>; })}</ul></section>}
    </div>
  );
}
const P_ST = { registered: 'inscrit', pending_approval: 'à valider', eliminated: 'éliminé', withdrawn: 'retiré', disqualified: 'disqualifié', champion: 'champion' };
export const roundName = (r, n) => (r === n ? 'Finale' : r === n - 1 ? 'Demi-finales' : r === n - 2 ? 'Quarts de finale' : `Tour ${r}`);

/* ======================= Wallets ======================= */
/* ======================= Finances ======================= */
const PERIODS = { today: 'Aujourd\'hui', yesterday: 'Hier', '7d': '7 jours', '30d': '30 jours', month: 'Ce mois', prevmonth: 'Mois précédent', year: 'Cette année', prevyear: 'Année précédente', all: 'Tout', custom: 'Personnalisée' };
const PAYST = { CREATED: 'Créé', PENDING: 'En attente', PROCESSING: 'Vérification', SUCCESS: 'Réussi', FAILED: 'Échoué', EXPIRED: 'Expiré', CANCELLED: 'Annulé', UNDER_REVIEW: 'En vérification', REFUND_PENDING: 'Remboursement en cours', REFUNDED: 'Remboursé' };
const h = n => `${g(n)} HTG`;
const pq = p => `period=${p.key}${p.key === 'custom' ? `&from=${p.from}&to=${p.to}` : ''}`;
function PeriodPicker({ value, onChange }) {
  const [c, setC] = useState({ from: value.from || '', to: value.to || '' });
  return (
    <div className="filters">
      <div className="seg-tabs">{Object.entries(PERIODS).map(([k, l]) => <button key={k} className={value.key === k ? 'on' : ''} onClick={() => onChange(k === 'custom' ? { key: k, ...c } : { key: k })}>{l}</button>)}</div>
      {value.key === 'custom' && <span className="row start"><input className="field inline" type="date" value={c.from} onChange={e => setC({ ...c, from: e.target.value })} /> → <input className="field inline" type="date" value={c.to} onChange={e => setC({ ...c, to: e.target.value })} /><button className="btn sm" onClick={() => onChange({ key: 'custom', ...c })}>Appliquer</button></span>}
    </div>
  );
}
const Kpi = ({ label, value, sub, tone }) => <div className={'kpi' + (tone ? ' ' + tone : '')}><b>{value}</b><span>{label}</span>{sub && <small>{sub}</small>}</div>;
// barres d'une seule série (une seule teinte), info-bulle au survol, table accessible
function Bars({ data, field, label }) {
  const [tip, setTip] = useState(null);
  const top = Math.max(0, ...data.map(d => d[field]));
  if (!data.length || !top) return <p className="muted small">Aucune donnée sur la période.</p>;
  const step = 10 ** Math.floor(Math.log10(top)), max = Math.ceil(top / step) * step;
  const W = 640, H = 180, bw = Math.max(3, Math.min(28, (W - 40) / data.length - 2));
  return (
    <figure className="chart" aria-label={label}>
      <svg viewBox={`0 0 ${W} ${H + 24}`} role="img" onMouseLeave={() => setTip(null)}>
        {(max >= 2 ? [0.5, 1] : [1]).map(f => <g key={f}><line x1="40" x2={W} y1={H - f * (H - 10)} y2={H - f * (H - 10)} className="grid" /><text x="36" y={H - f * (H - 10) + 4} className="axis" textAnchor="end">{g(Math.round(max * f))}</text></g>)}
        <line x1="40" x2={W} y1={H} y2={H} className="base" />
        {data.map((d, i) => { const x = 44 + i * ((W - 44) / data.length), hh = (d[field] / max) * (H - 10); return (
          <g key={d.day} onMouseEnter={() => setTip({ x, d })}>
            <rect x={x} y={0} width={(W - 44) / data.length} height={H} fill="transparent" />
            <rect className="bar" x={x} y={H - hh} width={bw} height={Math.max(hh, d[field] ? 2 : 0)} rx={Math.min(4, bw / 2)} />
          </g>); })}
        <text x="44" y={H + 18} className="axis">{data[0].day}</text><text x={W} y={H + 18} className="axis" textAnchor="end">{data.at(-1).day}</text>
      </svg>
      {tip && <div className="chart-tip" style={{ left: `${(tip.x / W) * 100}%` }}><b>{tip.d.day}</b><span>{label} : {h(tip.d[field])}</span></div>}
    </figure>
  );
}
function MiniTable({ rows, cols, empty = 'Rien à signaler.' }) {
  if (!rows?.length) return <p className="muted small">{empty}</p>;
  return <table className="tbl"><thead><tr>{cols.map(c => <th key={c[0]}>{c[0]}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i} className={r.flagged ? 'flag' : ''}>{cols.map(c => <td key={c[0]} className={c[2] || ''}>{c[1](r)}</td>)}</tr>)}</tbody></table>;
}
function FinanceOverview({ onUser, onNav }) {
  const [p, setP] = useState({ key: '30d' });
  const [d, , err] = useLoad('/admin/finance/overview?' + pq(p), [p.key, p.from, p.to]);
  const [metric, setMetric] = useState('revenue');
  if (err) return <Err err={err} />; if (!d) return <><PeriodPicker value={p} onChange={setP} /><div className="skeleton" /></>;
  const K = d.kpis, D = d.deposits, W = d.withdrawals, Bt = d.betting, R = d.risk;
  const delta = (cur, prev) => (prev ? `${cur >= prev ? '+' : ''}${Math.round(((cur - prev) / prev) * 100)} % vs période précédente` : 'période précédente : 0');
  const M = { revenue: 'Commissions', deposits: 'Dépôts', withdrawals: 'Retraits', stakes: 'Mises', gains: 'Gains versés' };
  const who = r => <button className="link" onClick={() => onUser(r.userId)}>{r.player}</button>;
  return (
    <div className="adm-stack">
      <PeriodPicker value={p} onChange={setP} />
      <p className="small muted">{dt(d.period.from)} → {dt(d.period.to)} · fuseau {d.timezone}. Chiffres issus des paiements et du registre comptable. Le revenu de la plateforme = commissions validées, jamais le volume des mises.</p>
      <div className="kpis">
        <Kpi label="Dépôts confirmés" value={h(K.deposits)} sub={delta(K.deposits, d.previous.deposits)} />
        <Kpi label="Retraits payés" value={h(K.withdrawals)} />
        <Kpi label="Mises engagées" value={h(K.stakes)} sub={delta(K.stakes, d.previous.stakes)} />
        <Kpi label="Gains versés (nets)" value={h(K.gainsPaid)} />
        <Kpi label="Commissions" value={h(K.commissions)} sub={delta(K.commissions, d.previous.revenue)} tone="good" />
        <Kpi label="Revenu net plateforme" value={h(K.netRevenue)} sub="commissions − prix offerts − corrections" tone="good" />
        <Kpi label="Transactions" value={K.transactions} />
        <Kpi label="Paiements réussis" value={K.paymentsOk} />
        <Kpi label="Paiements échoués / expirés" value={K.paymentsFailed} />
        <Kpi label="Paiements en attente" value={K.paymentsPending} tone={K.paymentsPending ? 'warn' : ''} />
        <Kpi label="Remboursements" value={K.refunds} sub={h(K.refundsAmount)} />
        <Kpi label="Parties payantes" value={K.paidGames} />
        <Kpi label="Tournois payants" value={K.paidTournaments} />
        <Kpi label="Fonds réservés (maintenant)" value={h(K.reservedNow)} />
      </div>
      <section className="card"><div className="row between"><h2 className="h3">Évolution</h2><div className="seg-tabs">{Object.entries(M).map(([k, l]) => <button key={k} className={metric === k ? 'on' : ''} onClick={() => setMetric(k)}>{l}</button>)}</div></div>
        <Bars data={d.series} field={metric} label={M[metric]} />
        <details><summary className="small">Voir le tableau</summary><MiniTable rows={d.series} cols={[['Jour', r => r.day], ...Object.entries(M).map(([k, l]) => [l, r => g(r[k]), 'num'])]} /></details>
      </section>
      <div className="two-col">
        <section className="card"><h2 className="h3">Dépôts</h2>
          <MiniTable rows={[['Montant total déposé', h(D.total)], ['Nombre de dépôts réussis', `${D.count} sur ${D.attempts} tentatives`], ['Dépôt moyen', h(D.average)], ['Plus gros dépôt', h(D.biggest)], ['Aujourd\'hui', h(D.today)], ['7 derniers jours', h(D.week)], ['Ce mois', h(D.month)], ['Cette année', h(D.year)], ['Réussis / échoués / expirés', `${D.ok} / ${D.failed} / ${D.expired}`], ['En attente / en vérification / annulés', `${D.pending} / ${D.review} / ${D.cancelled}`], ...D.methods.map(m => [m.method, `${m.count} dépôt(s)`])]} cols={[['Indicateur', r => r[0]], ['Valeur', r => r[1], 'num']]} />
          <button className="link sm" onClick={() => onNav('depots')}>Voir tous les dépôts →</button></section>
        <section className="card"><h2 className="h3">Retraits</h2>
          <MiniTable rows={[['Montant demandé', h(W.requested)], ['Montant approuvé', h(W.approved)], ['Montant payé (confirmé MonCash)', h(W.paid)], ['Demandes', W.count], ['En attente / en cours', `${W.pending} / ${W.processing}`], ['Rejetées / échouées', `${W.rejected} / ${W.failed}`], ['Retrait moyen', h(W.average)], ['Plus gros retrait', h(W.biggest)], ['Délai moyen de traitement', `${W.avgHours} h`]]} cols={[['Indicateur', r => r[0]], ['Valeur', r => r[1], 'num']]} /></section>
      </div>
      <section className="card"><h2 className="h3">Mises et parties avec argent réel</h2>
        <div className="kpis"><Kpi label="Parties" value={Bt.games} /><Kpi label="Joueurs" value={Bt.players} /><Kpi label="Mises engagées" value={h(Bt.stakes)} /><Kpi label="Mise moyenne" value={h(Bt.average)} /><Kpi label="Plus grosse mise" value={h(Bt.biggest)} /><Kpi label="Pots constitués" value={h(Bt.pots)} /><Kpi label="Gains nets versés" value={h(Bt.netPaid)} /><Kpi label="Commissions" value={h(Bt.commissions)} tone="good" /><Kpi label="Annulées / égalités remboursées" value={`${Bt.cancelled} / ${Bt.draws}`} /><Kpi label="Annulées par l'administration" value={Bt.disputed} /></div>
        <MiniTable rows={Bt.byGame} cols={[['Jeu', r => r.game], ['Parties', r => r.games, 'num'], ['Pots', r => h(r.pots), 'num'], ['Commission', r => h(r.commission), 'num']]} empty="Aucune partie avec mise sur la période." />
      </section>
      <section className="card"><h2 className="h3">Revenus</h2>
        <MiniTable rows={d.revenue.byKind} cols={[['Source', r => r.label], ['Montant', r => h(r.amount), 'num']]} empty="Aucune commission sur la période." />
        <h3 className="sect">Revenus mensuels</h3><Bars data={d.revenue.monthly.map(m => ({ day: m.month, revenue: m.revenue }))} field="revenue" label="Commissions" />
      </section>
      <section className="card"><h2 className="h3">Gros montants et surveillance des risques</h2>
        <p className="small muted">Seuils : dépôt ≥ {g(R.thresholds.deposit)} HTG, retrait ≥ {g(R.thresholds.withdrawal)} HTG, mise ≥ {g(R.thresholds.stake)} HTG, {R.thresholds.rapid} dépôts en {R.thresholds.rapidMinutes} min, volume ≥ {g(R.thresholds.highVolumeDaily)} HTG/jour (réglables dans Paramètres). Une alerte appelle une vérification, pas une sanction. {R.openAlerts} alerte(s) ouverte(s).</p>
        <div className="two-col">
          <div><h3 className="sect">Plus gros dépôts</h3><MiniTable rows={R.topDeposits} cols={[['Joueur', who], ['Montant', r => <>{r.flagged && '⚠ '}{h(r.amount)}</>, 'num'], ['Date', r => dt(r.at)]]} /></div>
          <div><h3 className="sect">Plus gros retraits</h3><MiniTable rows={R.topWithdrawals} cols={[['Joueur', who], ['Montant', r => <>{r.flagged && '⚠ '}{h(r.amount)}</>, 'num'], ['Statut', r => r.status]]} /></div>
          <div><h3 className="sect">Plus grosses mises</h3><MiniTable rows={R.topStakes} cols={[['Joueur', who], ['Mise', r => <>{r.flagged && '⚠ '}{h(r.amount)}</>, 'num'], ['Partie', r => r.id]]} /></div>
          <div><h3 className="sect">Plus gros gains</h3><MiniTable rows={R.topGains} cols={[['Joueur', who], ['Gain net', r => h(r.amount), 'num'], ['Référence', r => r.ref]]} /></div>
          <div><h3 className="sect">Volume financier élevé</h3><MiniTable rows={R.highVolume} cols={[['Joueur', who], ['Volume', r => h(r.total), 'num']]} /></div>
          <div><h3 className="sect">Dépôts répétés en peu de temps</h3><MiniTable rows={R.rapid} cols={[['Joueur', who], ['Dépôts', r => r.count, 'num'], ['Depuis', r => dt(r.first)]]} /></div>
        </div>
      </section>
      <div className="row start no-print"><a className="btn ghost" href={`/api/admin/finance/report.csv?${pq(p)}&kind=summary`}>Rapport CSV</a><a className="btn ghost" href={`/api/admin/finance/report.csv?${pq(p)}&kind=daily`}>Détail par jour (CSV / Excel)</a><button className="btn ghost" onClick={() => window.print()}>Imprimer / PDF</button></div>
    </div>
  );
}

function Transactions({ preset = {}, onUser }) {
  const toast = useToast();
  const [f, setF] = useState({ q: '', status: '', type: '', method: '', min: '', max: '', view: '', period: 'all', ...preset });
  const [draft, setDraft] = useState(f);
  const qs = Object.entries(f).filter(([, v]) => v !== '' && v != null).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  const [d, load, err] = useLoad('/admin/transactions?' + qs, [qs]);
  const [open, setOpen] = useState(null);
  const pg = usePages(d ? d.rows : [], 25);
  useEffect(() => pg.setPage(0), [qs]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <Err err={err} />; if (!d) return <div className="skeleton" />;
  const V = { '': 'Toutes', pending: `En attente (${d.flags.pending})`, expired: `Expirées (${d.flags.expired})`, intervention: `Intervention requise (${d.flags.intervention})`, inconsistent: `Incohérentes (${d.flags.inconsistent})`, duplicates: 'Doublons possibles' };
  return (
    <div className="adm-stack">
      <div className="seg-tabs">{Object.entries(V).map(([k, l]) => <button key={k} className={f.view === k ? 'on' : ''} onClick={() => { const n = { ...f, view: k }; setF(n); setDraft(n); }}>{l}</button>)}</div>
      <form className="card form-grid" onSubmit={e => { e.preventDefault(); setF(draft); }}>
        <label className="full">Recherche<input className="field" placeholder="Transaction ID, référence MonCash, référence DealPAM, @pseudo, e-mail" value={draft.q} onChange={e => setDraft({ ...draft, q: e.target.value.trim() })} /></label>
        <label>Statut<select className="field" value={draft.status} onChange={e => setDraft({ ...draft, status: e.target.value })}><option value="">Tous</option>{Object.entries(PAYST).map(([k, l]) => <option key={k} value={k}>{l}</option>)}<option value="PAID">Retrait payé</option><option value="REQUESTED">Retrait demandé</option></select></label>
        <label>Type<select className="field" value={draft.type} onChange={e => setDraft({ ...draft, type: e.target.value })}><option value="">Tous</option>{Object.entries(d.types).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label>Méthode<select className="field" value={draft.method} onChange={e => setDraft({ ...draft, method: e.target.value })}><option value="">Toutes</option><option value="moncash">MonCash</option><option value="wallet">Wallet (interne)</option></select></label>
        <label>Montant min (HTG)<input className="field" type="number" value={draft.min} onChange={e => setDraft({ ...draft, min: e.target.value })} /></label>
        <label>Montant max (HTG)<input className="field" type="number" value={draft.max} onChange={e => setDraft({ ...draft, max: e.target.value })} /></label>
        <label>Période<select className="field" value={draft.period} onChange={e => setDraft({ ...draft, period: e.target.value })}>{Object.entries(PERIODS).filter(([k]) => k !== 'custom').map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <div className="row start full"><button className="btn">Filtrer</button><button type="button" className="btn ghost" onClick={() => { const n = { q: '', status: '', type: preset.type || '', method: '', min: '', max: '', view: '', period: 'all' }; setF(n); setDraft(n); }}>Réinitialiser</button>
          {d.canExport && <a className="btn ghost" href={`/api/admin/transactions/export.csv?${qs}`}>Exporter CSV (Excel)</a>}
          {d.canVerify && <button type="button" className="btn ghost" onClick={async () => { try { const r = await api('/admin/reconcile', { days: 7 }); toast(r.ok ? `Réconciliation OK : ${r.checked} vérifié(s), ${r.fixed} corrigé(s)` : 'Incohérence détectée : alerte créée', r.ok); load(); } catch (x) { toast(x.message, false); } }}>Réconcilier (7 jours)</button>}</div>
      </form>
      <section className="card">
        <p className="small muted">{d.rows.length} transaction(s){d.rows.length >= 300 ? ' (300 plus récentes : affine les filtres)' : ''}. Heures locales ; stockage en UTC. On peut relancer une vérification serveur, jamais forcer un succès.</p>
        <Pager {...pg} label="transactions" compact />
        <table className="tbl tx"><thead><tr><th>Transaction</th><th>Joueur</th><th>Type</th><th>Montant</th><th>Statut</th><th>Créée</th><th>Confirmée</th><th>Source</th></tr></thead>
          <tbody>{pg.items.map(r => <tr key={r.kind + r.id} className={'click' + (open === r.id ? ' on' : '')} onClick={() => setOpen(open === r.id ? null : r.id)}>
            <td><code>{r.id.length > 18 ? r.id.slice(0, 16) + '…' : r.id}</code>{r.moncashId && <small className="muted block">MonCash {r.moncashId}</small>}</td>
            <td><button className="link" onClick={e => { e.stopPropagation(); onUser(r.userId); }}>{r.player}</button></td>
            <td>{r.typeLabel}<small className="muted block">{r.method}</small></td><td className="num">{h(r.amount)}</td>
            <td><Badge s={r.status} map={PAYST} />{r.failReason && <small className="muted block">{r.failReason}</small>}</td>
            <td>{dt(r.createdAt)}</td><td>{dt(r.confirmedAt)}</td><td>{r.source}{r.gameRef && <small className="muted block">{r.gameRef}</small>}</td></tr>)}</tbody></table>
        {!d.rows.length && <p className="muted">Aucune transaction ne correspond.</p>}
        <Pager {...pg} label="transactions" />
      </section>
      {open && <TxDetail id={open} canVerify={d.canVerify} onClose={() => setOpen(null)} onChange={load} />}
    </div>
  );
}
function TxDetail({ id, canVerify, onClose, onChange }) {
  const toast = useToast();
  const [d, load, err] = useLoad('/admin/transactions/' + id, [id]);
  if (err) return <Err err={err} />; if (!d) return <div className="skeleton" />;
  const P = d.payment;
  const field = (l, v) => <><dt>{l}</dt><dd>{v ?? '—'}</dd></>;
  return (
    <section className="card tx-detail" aria-label="Détail de la transaction">
      <div className="row between"><h2 className="h3">Détail · <code>{id}</code></h2><button className="link" onClick={onClose}>Fermer</button></div>
      {P && <>
        <dl className="kv">{field('Transaction ID', <code>{P.id}</code>)}{field('DealPAM ID', P.dealpamId && <code>{P.dealpamId}</code>)}{field('Référence envoyée à MonCash', P.orderId && <code>{P.orderId}</code>)}{field('MonCash ID', P.moncashId && <code>{P.moncashId}</code>)}{field('User ID', <code>{P.userId}</code>)}{field('Joueur', P.player)}
          {field('Montant demandé', h(P.amount))}{field('Montant reçu', P.paid != null ? h(P.paid) : null)}{field('Devise', P.currency)}{field('Méthode', `${P.method} via ${P.gateway === 'dealpam' ? 'DealPAM' : 'MonCash direct'}`)}{field('Type', 'Dépôt')}{field('Statut', <Badge s={P.status} map={PAYST} />)}
          {field('Création', dt(P.createdAt))}{field('Initialisation', dt(P.initiatedAt))}{field('Confirmation', dt(P.confirmedAt))}{field('Expiration', dt(P.expiresAt))}{field('Dernière vérification', dt(P.checkedAt))}{field('Vérifications', P.checkCount)}{field('Motif', P.failReason)}{field('Lien de paiement', P.sessionUsed ? 'utilisé (usage unique)' : 'non utilisé')}{field('Écriture comptable', P.ledgerTxn && <code>{P.ledgerTxn}</code>)}</dl>
        {canVerify && !['SUCCESS', 'REFUNDED'].includes(P.status) && <button className="btn sm" onClick={async () => { try { const r = await api(`/admin/transactions/${id}/verify`, {}); toast(`Statut après vérification : ${PAYST[r.payment.status]}`, r.payment.status === 'SUCCESS'); load(); onChange(); } catch (x) { toast(x.message, false); } }}>Relancer la vérification serveur</button>}
        <h3 className="sect">Historique des états</h3>
        <MiniTable rows={d.events} cols={[['Date', r => dt(r.at)], ['Ancien', r => r.from || '—'], ['Nouveau', r => r.to], ['Source', r => r.source], ['Motif', r => r.reason || ''], ['Acteur', r => r.actor || 'système'], ['Événement', r => <code>{r.id}</code>]]} />
        <h3 className="sect">Tentatives de vérification</h3>
        <MiniTable rows={d.attempts} cols={[['Date', r => dt(r.at)], ['Par', r => r.source], ['Fournisseur', r => r.provider], ['Résultat', r => r.outcome], ['Détail', r => <small>{JSON.stringify(r.detail)}</small>]]} />
        <h3 className="sect">Notifications DealPAM reçues</h3>
        <MiniTable rows={d.notifications} cols={[['Reçue', r => dt(r.receivedAt)], ['Signature', r => (r.signatureOk ? '✓ valide' : '✗ refusée')], ['Statut annoncé', r => r.status || ''], ['Traitement', r => r.result || '']]} empty="Aucune notification." />
        {d.nearby.length > 0 && <><h3 className="sect">Paiements proches du même joueur (même montant, ±30 min)</h3><MiniTable rows={d.nearby} cols={[['ID', r => <code>{r.id}</code>], ['Statut', r => r.status], ['Date', r => dt(r.at)]]} /></>}
      </>}
      {d.kind === 'payout' && <dl className="kv">{field('Retrait', <code>{d.payout.id}</code>)}{field('Joueur', d.payout.player)}{field('Montant', h(d.payout.amount))}{field('Numéro', d.payout.phone)}{field('Statut', d.payout.status)}{field('Demandé', dt(d.payout.created_at))}{field('Mis à jour', dt(d.payout.updated_at))}{field('MonCash ID', d.payout.provider_txn)}{field('Motif', d.payout.reason)}</dl>}
      {d.kind === 'ledger' && <dl className="kv">{field('Opération', d.txn.label)}{field('Joueur', d.txn.player)}{field('Référence', d.txn.ref)}{field('Date', dt(d.txn.at))}{field('Description', d.txn.memo)}{d.settlement && field('Règlement', `${d.settlement.outcome} · pot ${h(d.settlement.pot)} · commission ${d.settlement.commissionPct} % = ${h(d.settlement.commission)}`)}</dl>}
      {d.ledger?.length > 0 && <><h3 className="sect">Écritures</h3><MiniTable rows={d.ledger} cols={[['Compte', r => <code>{r.account || r.label}</code>], ['Montant', r => (r.amount != null ? h(r.amount) : r.kind), 'num'], ['Solde après', r => (r.balanceAfter != null ? h(r.balanceAfter) : ''), 'num']]} /></>}
    </section>
  );
}

function Commissions() {
  const toast = useToast();
  const [p, setP] = useState({ key: 'month' });
  const [d, load, err] = useLoad('/admin/commission?' + pq(p), [p.key, p.from, p.to]);
  const [f, setF] = useState({ scope: 'default', ratePct: 15, effective: '', note: '' });
  if (err) return <Err err={err} />; if (!d) return <div className="skeleton" />;
  const C = d.current;
  const scopes = [['default', 'Taux par défaut'], ...Object.entries(d.competitions).map(([k, l]) => [`competition:${k}`, l]), ...Object.entries(C.games).map(([k, v]) => [`game:${k}`, `Jeu : ${v.game}`])];
  return (
    <div className="adm-stack">
      <section className="card"><h2 className="h3">Taux en vigueur</h2>
        <div className="kpis"><Kpi label="Par défaut" value={`${C.default} %`} tone="good" />{Object.entries(d.competitions).map(([k, l]) => <Kpi key={k} label={l} value={`${C.competitions[k]} %`} />)}</div>
        <MiniTable rows={Object.values(C.games)} cols={[['Jeu', r => r.game], ['Parties avec mise', r => `${r.stake} %`, 'num'], ['Tournois', r => `${r.tournament} %`, 'num']]} />
        <p className="small muted">La commission s'applique au pot (somme des mises) d'une partie gagnée, ou au gain brut d'un tournoi. Elle est prélevée une seule fois au règlement validé, jamais au retrait. Chaque règlement garde le taux en vigueur à la création de la partie ou du tournoi : un changement ne recalcule jamais le passé.</p>
      </section>
      {d.canEdit ? <form className="card form-grid" onSubmit={async e => { e.preventDefault(); if (!confirm(`Programmer ${f.ratePct} % pour « ${scopes.find(s => s[0] === f.scope)?.[1]} » ?`)) return; try { await api('/admin/commission', { scope: f.scope, ratePct: Number(f.ratePct), effectiveAt: f.effective ? new Date(f.effective).getTime() : undefined, note: f.note }); toast('Taux enregistré et audité'); load(); } catch (x) { toast(x.message, false); } }}>
        <h2 className="h3 full">Modifier un taux</h2>
        <label>Portée<select className="field" value={f.scope} onChange={e => setF({ ...f, scope: e.target.value })}>{scopes.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label>Taux (%)<input className="field" type="number" min={0} max={50} step="0.5" value={f.ratePct} onChange={e => setF({ ...f, ratePct: e.target.value })} /></label>
        <label>Entrée en vigueur<input className="field" type="datetime-local" value={f.effective} onChange={e => setF({ ...f, effective: e.target.value })} /><small className="muted">vide = immédiatement</small></label>
        <label className="full">Note<input className="field" value={f.note} onChange={e => setF({ ...f, note: e.target.value })} placeholder="Raison du changement" /></label>
        <button className="btn">Enregistrer</button>
      </form> : <p className="notice small">Seul le propriétaire de la plateforme peut modifier les taux.</p>}
      <section className="card"><h2 className="h3">Historique des modifications</h2>
        <MiniTable rows={d.history} cols={[['Enregistré', r => dt(r.at)], ['Par', r => r.by], ['Portée', r => scopes.find(s => s[0] === r.scope)?.[1] || r.scope], ['Taux', r => `${r.ratePct} %`, 'num'], ['En vigueur', r => <>{dt(r.effectiveAt)}{!r.active && <em className="pill">programmé</em>}</>], ['Note', r => r.note || '']]} empty="Aucune modification : 15 % par défaut." />
      </section>
      <section className="card"><div className="row between"><h2 className="h3">Rapport des commissions</h2></div><PeriodPicker value={p} onChange={setP} />
        <MiniTable rows={d.report} cols={[['Jeu', r => r.game], ['Taux appliqué', r => `${r.ratePct} %`, 'num'], ['Règlements', r => r.settlements, 'num'], ['Commission', r => h(r.total), 'num']]} empty="Aucune commission de partie sur la période." />
        <MiniTable rows={d.tournaments} cols={[['Tournoi', r => r.name], ['Taux', r => `${r.ratePct} %`, 'num'], ['Commission', r => h(r.total), 'num']]} empty="Aucune commission de tournoi sur la période." />
        <a className="btn ghost sm" href={`/api/admin/finance/report.csv?${pq(p)}&kind=commissions`}>Exporter le rapport (CSV)</a>
      </section>
    </div>
  );
}

function Treasury() {
  const [d, , err] = useLoad('/admin/treasury');
  if (err) return <Err err={err} />; if (!d) return <div className="skeleton" />;
  const M = d.merchant;
  return (
    <div className="adm-stack">
      <section className="card treasury"><p className="eyebrow">{d.name}</p><h2 className="h2">{h(d.accountingBalance)}</h2><p className="small muted">Solde comptable de la plateforme. {d.availableRule}</p>
        <div className="kpis"><Kpi label="Revenus totaux (commissions)" value={h(d.revenue.total)} tone="good" /><Kpi label="Aujourd'hui" value={h(d.revenue.today)} /><Kpi label="7 jours" value={h(d.revenue.week)} /><Kpi label="Ce mois" value={h(d.revenue.month)} /><Kpi label="Cette année" value={h(d.revenue.year)} /><Kpi label="Revenus en attente" value={h(d.pendingRevenue)} sub="aucun : enregistrés au règlement" /><Kpi label="Prix offerts par la plateforme" value={h(d.sponsorship)} /><Kpi label="Corrections comptables" value={h(d.corrections)} /><Kpi label="Remboursements aux joueurs" value={h(d.refunds)} /></div>
      </section>
      <section className="card"><h2 className="h3">Séparation des fonds</h2><p className="small muted">Seule la ligne « revenus de commissions » appartient à la plateforme.</p>
        <MiniTable rows={d.separation} cols={[['Catégorie', r => <>{r.label}{r.detail && <small className="muted block">{r.detail}</small>}</>], ['Montant', r => h(r.amount), 'num']]} /></section>
      <section className="card"><h2 className="h3">Rapprochement avec le compte marchand MonCash</h2>
        <MiniTable rows={[['Dépôts confirmés reçus', h(M.receivedConfirmed)], ['Retraits payés', h(M.paidOut)], ['Devrait se trouver sur le compte marchand', h(M.expectedHeld)], ['Engagements (joueurs + cagnottes + revenus)', h(M.coverage)], ['Selon le registre (platform:moncash)', h(M.ledgerMoncash)]]} cols={[['', r => r[0]], ['Montant', r => r[1], 'num']]} />
        <p className="small muted">À comparer chaque mois avec le relevé MonCash : un écart doit être expliqué avant toute utilisation des fonds.</p></section>
      <section className="card"><h2 className="h3">Mouvements de la trésorerie</h2>
        <MiniTable rows={d.movements} cols={[['Date', r => dt(r.at)], ['Opération', r => r.label], ['Référence', r => <code>{r.ref || r.txn}</code>], ['Montant', r => h(r.amount), 'num'], ['Solde après', r => h(r.balanceAfter), 'num']]} empty="Aucun mouvement pour l'instant." /></section>
    </div>
  );
}

function Gateway() {
  const [d, , err] = useLoad('/admin/gateway');
  if (err) return <Err err={err} />; if (!d) return <div className="skeleton" />;
  const S = d.status;
  return (
    <div className="adm-stack">
      <section className="card"><h2 className="h3">Passerelle de paiement</h2>
        <div className="kpis"><Kpi label="Connexion" value={S.ok ? 'Opérationnelle' : 'Non disponible'} sub={S.message} tone={S.ok ? 'good' : 'warn'} /><Kpi label="Mode" value={d.mode === 'dealpam' ? 'DealPAM → MonCash' : d.mode === 'moncash' ? 'MonCash direct (secours)' : 'Non configuré'} /><Kpi label="Vérification indépendante" value={d.independent ? 'Activée' : 'Désactivée'} sub="MONCASH_INDEPENDENT_CHECK" /><Kpi label="Expiration d'un paiement" value={`${d.expiryMinutes} min`} /><Kpi label="Retraits MonCash" value={d.moncash.payout ? 'Activés' : 'Désactivés'} /></div>
        <p className="small">Adresse du webhook à déclarer côté DealPAM : <code>{d.webhookUrl}</code> · retour des joueurs : <code>{d.returnUrl}</code></p>
        <p className="small muted">Les secrets restent dans les variables d'environnement du serveur et ne sont jamais affichés. Un retour navigateur ne crédite jamais rien : seul un résultat vérifié et signé le fait.</p></section>
      <section className="card"><h2 className="h3">Dernières notifications reçues</h2>
        <MiniTable rows={d.notifications} cols={[['Reçue', r => dt(r.received_at)], ['Signature', r => (r.signature_ok ? '✓ valide' : '✗ refusée')], ['Paiement', r => <code>{r.payment_id || '—'}</code>], ['Traitement', r => r.result || '']]} empty="Aucune notification pour l'instant." /></section>
    </div>
  );
}
function Reports() {
  const [p, setP] = useState({ key: 'month' });
  const R = [['summary', 'Rapport financier (synthèse)', 'Indicateurs, dépôts, retraits, mises'], ['daily', 'Dépôts, retraits, mises et gains par jour', 'Une ligne par jour'], ['commissions', 'Rapport des commissions', 'Par source et par jeu']];
  return (
    <div className="adm-stack">
      <PeriodPicker value={p} onChange={setP} />
      <section className="card"><h2 className="h3">Rapports</h2><ul className="adm-list">{R.map(([k, l, s]) => <li key={k}><span><b>{l}</b><br /><small className="muted">{s}</small></span><a className="btn sm ghost" href={`/api/admin/finance/report.csv?${pq(p)}&kind=${k}`}>CSV (Excel)</a></li>)}
        <li><span><b>Toutes les transactions</b><br /><small className="muted">Paiements, retraits, opérations du wallet</small></span><a className="btn sm ghost" href={`/api/admin/transactions/export.csv?period=${p.key === 'custom' ? 'all' : p.key}`}>CSV (Excel)</a></li></ul>
        <p className="small muted">Les fichiers s'ouvrent dans Excel (séparateur « ; », UTF-8). Pour un PDF : Vue financière → Imprimer / PDF. Les exports ne contiennent ni e-mail ni numéro de téléphone ; chaque export est inscrit au journal d'audit.</p></section>
    </div>
  );
}

function Wallets({ onUser, onNav }) {
  const toast = useToast();
  const [d, load, err] = useLoad('/admin/wallets');
  const [f, setF] = useState({ user: '', amount: '', reason: '', ref: '' });
  const [look, setLook] = useState(null);
  if (err) return <Err err={err} />; if (!d) return <div className="skeleton" />;
  return (
    <div className="adm-stack">
      <section className="card"><h2 className="h3">Totaux des comptes joueurs</h2>
        <MiniTable rows={d.totals} cols={[['Compte', r => d.labels[r.kind] || r.kind], ['Comptes', r => r.n, 'num'], ['Total', r => h(r.total), 'num']]} /></section>
      <section className="card"><h2 className="h3">Joueurs ({d.top.length})</h2>
        <table className="tbl"><thead><tr><th>Joueur</th><th>Disponible</th><th>Réservé</th><th /></tr></thead><tbody>{d.top.map(t => <tr key={t.owner}><td><button className="link" onClick={() => onUser(t.owner)}>{t.prenom} @{t.pseudo}</button></td><td className="num">{h(t.available)}</td><td className="num">{h(t.reserved)}</td><td><button className="link sm" onClick={async () => setLook({ who: t, d: await api('/admin/wallets/' + t.owner) })}>Détail</button> <button className="link sm" onClick={() => onNav('transactions/' + t.owner)}>Transactions</button></td></tr>)}</tbody></table></section>
      {look && <section className="card"><h2 className="h3">Mouvements de {look.who.prenom}</h2><ul className="adm-list">{look.d.entries.map((e, i) => <li key={i}><span>{e.label} <small className="muted">{e.memo}</small><br /><small className="muted">{dt(e.created_at)} · {e.account_id} · {e.id}</small></span><span className="num">{e.amount > 0 ? '+' : ''}{h(e.amount)}</span></li>)}</ul></section>}
      {d.canAdjust && <section className="card form-grid"><h2 className="h3 full">Correction exceptionnelle</h2>
        <p className="small muted full">Jamais de modification directe d'un solde : une écriture compensatoire contre le compte « corrections », justifiée, tracée dans le journal d'audit. Réservé au propriétaire.</p>
        <label>Identifiant du joueur<input className="field" value={f.user} onChange={e => setF({ ...f, user: e.target.value })} placeholder="u_…" /></label>
        <label>Montant HTG (négatif pour retirer)<input className="field" type="number" value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} /></label>
        <label>Transaction concernée<input className="field" value={f.ref} onChange={e => setF({ ...f, ref: e.target.value })} placeholder="NDW-… ou ND-…" /></label>
        <label className="full">Justification<input className="field" value={f.reason} onChange={e => setF({ ...f, reason: e.target.value })} placeholder="Ex. : remboursement d'un paiement en double constaté sur le relevé MonCash" /></label>
        <button className="btn" onClick={async e => { e.preventDefault(); if (!confirm('Confirmer cette écriture compensatoire ?')) return; try { await api('/admin/wallets/adjust', f); toast('Correction enregistrée'); setF({ user: '', amount: '', reason: '', ref: '' }); load(); } catch (x) { toast(x.message, false); } }}>Enregistrer la correction</button>
      </section>}
    </div>
  );
}

const WD_ST = { REQUESTED: 'Demandé', UNDER_REVIEW: 'En revue', APPROVED: 'Approuvé · à envoyer', PROCESSING: 'Envoi en cours', PAID: 'Payé', REJECTED: 'Refusé', FAILED: 'Échoué', CANCELLED: 'Annulé' };
function Payouts() {
  const toast = useToast();
  const [d, load, err] = useLoad('/admin/payouts');
  const [open, setOpen] = useState(null);   // { id, mode: 'pay' | 'reject' }
  const [val, setVal] = useState('');
  const [busy, setBusy] = useState(false);
  if (err) return <Err err={err} />; if (!d) return <div className="skeleton" />;
  const act = async (id, step, body = {}) => {
    setBusy(true);
    try { await api(`/admin/payouts/${id}/${step}`, body); toast(step === 'pay' ? 'Retrait marqué payé : le joueur est prévenu avec l\'ID MonCash' : step === 'reject' ? 'Retrait refusé : montant rendu au joueur' : 'Retrait approuvé'); setOpen(null); setVal(''); load(); }
    catch (x) { toast(x.message, false); }
    setBusy(false);
  };
  const todo = d.requests.filter(r => ['REQUESTED', 'UNDER_REVIEW', 'APPROVED'].includes(r.status));
  const done = d.requests.filter(r => !['REQUESTED', 'UNDER_REVIEW', 'APPROVED'].includes(r.status));
  const Row = ({ r }) => (
    <li className="wd-row">
      <div className="wd-main">
        <span className="wd-who"><b>{r.prenom}</b> <small>@{r.pseudo}</small></span>
        <span className="wd-amt">{g(r.amount)} HTG</span>
        <span className="wd-phone">MonCash <b>{r.phone}</b></span>
        <Badge s={r.status} map={WD_ST} />
        <small className="muted">{dt(r.created_at)} · {r.id}{r.provider_txn ? <> · ID MonCash <b>{r.provider_txn}</b></> : null}{r.reason ? ` · ${r.reason}` : ''}{r.reviewer ? ` · par ${r.reviewer}` : ''}</small>
        {r.wager && <small className={r.wager.ok ? 'w' : 'err-text'}>{r.wager.ok ? `Règle de mise respectée (${g(r.wager.played)} HTG joués sur ${g(r.wager.deposited)} HTG déposés)` : `Règle de mise NON respectée : encore ${g(r.wager.remaining)} HTG à jouer`}</small>}
      </div>
      <div className="wd-act">
        {['REQUESTED', 'UNDER_REVIEW'].includes(r.status) && <button className="btn sm" disabled={busy} onClick={() => act(r.id, 'approve')}>Approuver</button>}
        {r.status === 'APPROVED' && <button className="btn sm" disabled={busy} onClick={() => { setOpen({ id: r.id, mode: 'pay' }); setVal(''); }}>J'ai envoyé l'argent</button>}
        {['REQUESTED', 'UNDER_REVIEW', 'APPROVED'].includes(r.status) && <button className="btn sm ghost" disabled={busy} onClick={() => { setOpen({ id: r.id, mode: 'reject' }); setVal(''); }}>Refuser</button>}
      </div>
      {open?.id === r.id && (
        <form className="wd-form" onSubmit={e => { e.preventDefault(); act(r.id, open.mode, open.mode === 'pay' ? { moncashTxn: val.trim() } : { reason: val.trim() }); }}>
          {open.mode === 'pay' ? <>
            <p className="small">1. Envoie <b>{g(r.amount)} HTG</b> au <b>{r.phone}</b> depuis le compte MonCash de la plateforme. 2. Saisis l'ID de la transaction MonCash : le joueur le verra dans son wallet.</p>
            <input className="field" autoFocus placeholder="ID de transaction MonCash" value={val} onChange={e => setVal(e.target.value)} pattern="[A-Za-z0-9-]{4,40}" required />
            <div className="row start"><button className="btn sm" disabled={busy || val.trim().length < 4}>Confirmer : le joueur a reçu</button><button type="button" className="btn sm ghost" onClick={() => setOpen(null)}>Annuler</button></div>
          </> : <>
            <input className="field" autoFocus placeholder="Motif du refus (montré au joueur)" value={val} onChange={e => setVal(e.target.value)} required minLength={3} />
            <div className="row start"><button className="btn sm danger" disabled={busy || val.trim().length < 3}>Refuser et rendre le montant</button><button type="button" className="btn sm ghost" onClick={() => setOpen(null)}>Annuler</button></div>
          </>}
        </form>
      )}
    </li>
  );
  return (
    <div className="adm-stack">
      {!d.enabled && <p className="notice">Retraits fermés aux joueurs (Paramètres → finance.withdrawalsEnabled).</p>}
      <p className="small muted">{d.manual ? 'Paiement manuel : approuve la demande, envoie l\'argent depuis MonCash, puis saisis l\'ID de la transaction MonCash. Le montant est réservé dès la demande ; un refus le rend au joueur.' : 'Paiement automatique par l\'API MonCash.'} Minimum 100 HTG ; un joueur ne peut retirer qu'après avoir misé 75 % de ses dépôts.</p>
      <section className="card"><h2 className="h3">À traiter ({todo.length})</h2>{todo.length ? <ul className="wd-list">{todo.map(r => <Row key={r.id} r={r} />)}</ul> : <p className="muted">Aucune demande en attente.</p>}</section>
      <section className="card"><h2 className="h3">Historique</h2>{done.length ? <ul className="wd-list">{done.map(r => <Row key={r.id} r={r} />)}</ul> : <p className="muted">Aucun retrait traité.</p>}</section>
    </div>
  );
}

/* ======================= MonCash ======================= */
const PAY = { PENDING: 'En attente', CONFIRMED: 'Confirmé', FAILED: 'Échoué', EXPIRED: 'Expiré', REVIEW: 'En revue' };
function Ledger() {
  const [kind, setKind] = useState('');
  const [d, , err] = useLoad('/admin/ledger' + (kind ? '?kind=' + kind : ''), [kind]);
  const pg = usePages(d ? d.txns : [], 25);
  useEffect(() => pg.setPage(0), [kind]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <Err err={err} />; if (!d) return <div className="skeleton" />;
  const K = d.kinds;
  return (
    <section className="card">
      <div className="seg-tabs">{[['', 'Toutes'], ...Object.entries(K)].map(([k, l]) => <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{l}</button>)}</div>
      <p className="small muted">Registre immuable : chaque opération est équilibrée ; une erreur se corrige par une nouvelle écriture, jamais en effaçant.</p>
      <Pager {...pg} label="écritures" compact />
      <ul className="adm-list">{pg.items.map(t => <li key={t.id}><span><b>{t.label}</b> <small className="muted">{t.memo}</small><br /><small className="muted">{dt(t.at)} · {t.user ? `${t.user.prenom} @${t.user.pseudo}` : 'plateforme'} · {t.id}</small></span>
        <span className="small">{(t.lines || []).map((l, i) => <span key={i} className="ledger-line">{l.acc} <b className={l.amount > 0 ? 'w' : ''}>{l.amount > 0 ? '+' : ''}{g(l.amount / 100)} HTG</b></span>)}</span></li>)}</ul>
      <Pager {...pg} label="écritures" />
    </section>
  );
}
function Fraud() {
  const toast = useToast();
  const [d, load, err] = useLoad('/admin/fraud');
  if (err) return <Err err={err} />; if (!d) return <div className="skeleton" />;
  const R = { rapid_deposits: 'Dépôts rapprochés', high_value_deposit: 'Gros dépôt', high_value_withdrawal: 'Gros retrait', high_value_stake: 'Grosse mise', payment_review: 'Paiement à vérifier', provider_reference_reused: 'Référence MonCash réutilisée', reconciliation_mismatch: 'Incohérence de réconciliation', collusion_pattern: 'Mêmes adversaires, souvent, avec mise', many_deposit_attempts: 'Nombreuses tentatives de dépôt', moncash_replay: 'Transaction MonCash réutilisée', amount_mismatch: 'Montant reçu différent', large_deposit: 'Dépôt important', same_network_stake: 'Mise entre comptes sur la même connexion' };
  return (
    <section className="card">
      <p className="small muted">Une alerte déclenche une analyse humaine proportionnée ; aucun joueur n'est bloqué automatiquement sur un simple indicateur.</p>
      {d.alerts.length ? <ul className="adm-list">{d.alerts.map(a => <li key={a.id} className={'sev-' + a.severity}><span><b>{R[a.rule] || a.rule}</b> <Badge s={a.status} /><br /><small className="muted">{dt(a.created_at)} · {a.prenom ? `${a.prenom} @${a.pseudo}` : 'système'} · {JSON.stringify(a.detail)}</small>{a.decision && <><br /><small>Décision : {a.decision}</small></>}</span>
        {['open', 'reviewing'].includes(a.status) && <span className="row">{[['reviewing', 'En analyse'], ['cleared', 'Sans suite'], ['confirmed', 'Fraude confirmée']].map(([s, l]) => <button key={s} className="btn sm ghost" onClick={async () => { const decision = prompt('Décision motivée :'); if (!decision) return; try { await api('/admin/fraud/' + encodeURIComponent(a.id), { status: s, decision }); load(); } catch (x) { toast(x.message, false); } }}>{l}</button>)}</span>}</li>)}</ul> : <p className="muted">Aucune alerte.</p>}
    </section>
  );
}

/* ======================= Système ======================= */
function Settings() {
  const toast = useToast();
  const [d, load, err] = useLoad('/admin/settings');
  const [draft, setDraft] = useState({});
  if (err) return <Err err={err} />; if (!d) return <div className="skeleton" />;
  const S = { ...d.settings, ...draft };
  const flags = [['finance.depositsEnabled', 'Dépôts MonCash', `Ouvre l'ajout d'argent (passerelle : ${d.gateway.mode === 'none' ? 'non configurée' : d.gateway.mode}). Tester d'abord en sandbox.`], ['finance.stakesEnabled', 'Parties avec mise réelle', 'Les joueurs (18 ans et plus) peuvent miser entre eux ; la commission est prélevée au règlement. Couper ici arrête les nouvelles parties avec mise (les parties en cours vont jusqu\'au bout).'], ['finance.paidEntryEnabled', 'Tournois à inscription payante et prix en argent', '⚠️ Validation juridique requise.'], ['finance.withdrawalsEnabled', 'Retraits', 'Les joueurs demandent un retrait ; tu envoies l\'argent toi-même par MonCash puis tu saisis l\'ID de la transaction.']];
  const groups = [
    ['Dépôts et paiements', [['finance.minDeposit', 'Dépôt minimum (HTG, ≥ 25)'], ['finance.maxDeposit', 'Dépôt maximum (HTG)'], ['finance.dailyDepositLimit', 'Dépôts par 24 h (HTG)'], ['finance.monthlyDepositLimit', 'Dépôts par 30 jours (HTG)'], ['finance.paymentExpiryMinutes', 'Expiration d\'un paiement (minutes, 5 à 120)'], ['finance.maxPendingPayments', 'Paiements en attente simultanés par joueur']]],
    ['Mises', [['stakes.min', 'Mise minimum (HTG)'], ['stakes.max', 'Mise maximum (HTG)'], ['stakes.dailyLimit', 'Mises par 24 h et par joueur (HTG)']]],
    ['Retraits et devise', [['finance.minWithdrawal', 'Retrait minimum (HTG)'], ['finance.dailyWithdrawalLimit', 'Retraits par 24 h (HTG)'], ['finance.usdRate', 'Taux affiché : HTG pour 1 USD']]],
    ['Seuils d\'alerte', [['risk.depositAlert', 'Dépôt supérieur à (HTG)'], ['risk.withdrawalAlert', 'Retrait supérieur à (HTG)'], ['risk.stakeAlert', 'Mise supérieure à (HTG)'], ['risk.rapidDeposits', 'Dépôts rapprochés (nombre)'], ['risk.rapidWindowMinutes', '… en moins de (minutes)'], ['risk.highVolumeDaily', 'Volume journalier élevé (HTG)']]],
  ];
  const save = async () => { try { await api('/admin/settings', draft); setDraft({}); toast('Paramètres enregistrés (journal d\'audit)'); load(); } catch (x) { toast(x.message, false); } };
  return (
    <div className="adm-stack">
      <section className="card"><h2 className="h3">Fonctions avec argent réel</h2>
        <ul className="adm-list">{flags.map(([k, l, hh]) => <li key={k}><span><b>{l}</b><br /><small className="muted">{hh}</small></span><input type="checkbox" className="toggle" checked={!!S[k]} onChange={e => { if (e.target.checked && /⚠️/.test(hh) && !confirm(`${l} : confirmes-tu que la validation juridique est obtenue ?`)) return; setDraft({ ...draft, [k]: e.target.checked }); }} /></li>)}</ul>
        <p className="small">Jeux autorisés avec mise : {MODES.filter(m => m.k === 'arena').map(m => <label key={m.id} className="check-row inline"><input type="checkbox" checked={S['stakes.games'].includes(m.id)} onChange={e => setDraft({ ...draft, 'stakes.games': e.target.checked ? [...S['stakes.games'], m.id] : S['stakes.games'].filter(x => x !== m.id) })} /> {m.t}</label>)}</p>
        <p className="small">Pays autorisés : <input className="field inline" value={(S['finance.allowedCountries'] || []).join(', ')} onChange={e => setDraft({ ...draft, 'finance.allowedCountries': e.target.value.toUpperCase().split(/[,; ]+/).filter(Boolean) })} /></p></section>
      {groups.map(([t, fields]) => <section key={t} className="card form-grid"><h2 className="h3 full">{t}</h2>{fields.map(([k, l]) => <label key={k}>{l}<input className="field" type="number" min={0} value={S[k]} onChange={e => setDraft({ ...draft, [k]: Number(e.target.value) })} /></label>)}</section>)}
      <p className="small muted">La commission se règle dans Finances → Commissions (historisée, programmable).</p>
      <div className="row start sticky-save"><button className="btn" disabled={!Object.keys(draft).length} onClick={save}>Enregistrer</button>{Object.keys(draft).length > 0 && <button className="btn ghost" onClick={() => setDraft({})}>Annuler</button>}</div>
    </div>
  );
}

function Roles() {
  const toast = useToast();
  const [d, load, err] = useLoad('/admin/roles');
  const [f, setF] = useState({ user: '', role: 'tournament_manager' });
  if (err) return <Err err={err} />; if (!d) return <div className="skeleton" />;
  const set = async (user, role) => { try { await api('/admin/roles', { user, role }); toast('Rôle mis à jour'); load(); } catch (x) { toast(x.message, false); } };
  return (
    <div className="adm-stack">
      <section className="card"><h2 className="h3">Rôles</h2><ul className="adm-list">{Object.entries(d.roles).map(([k, r]) => <li key={k}><span><b>{r.t}</b><br /><small className="muted">{r.d}</small></span></li>)}</ul></section>
      <section className="card"><h2 className="h3">Équipe</h2>
        <div className="row start"><input className="field" placeholder="@pseudo du joueur" value={f.user} onChange={e => setF({ ...f, user: e.target.value })} style={{ maxWidth: 220 }} /><select className="field" style={{ width: 'auto' }} value={f.role} onChange={e => setF({ ...f, role: e.target.value })}>{Object.entries(d.roles).filter(([k]) => k !== 'owner').map(([k, r]) => <option key={k} value={k}>{r.t}</option>)}</select><button className="btn sm" onClick={() => set(f.user, f.role)}>Attribuer</button></div>
        {d.staff.length ? <ul className="adm-list">{d.staff.map(s => <li key={s.id}><span><b>{s.prenom}</b> <small className="muted">@{s.pseudo} · {s.email}</small></span><span>{d.roles[s.admin_role]?.t}</span><button className="link sm" onClick={() => set(s.id, null)}>Retirer</button></li>)}</ul> : <p className="muted">Personne d'autre que toi (propriétaire).</p>}
      </section>
    </div>
  );
}
function Audit() {
  const [d, , err] = useLoad('/admin/audit');
  const [q, setQ] = useState('');
  const rows = useMemo(() => (d?.logs || []).filter(l => !q || fold(JSON.stringify(l)).includes(fold(q))), [d, q]);
  if (err) return <Err err={err} />; if (!d) return <div className="skeleton" />;
  return (
    <section className="card"><input className="field" placeholder="Rechercher (action, joueur, tournoi…)" value={q} onChange={e => setQ(e.target.value)} />
      <ul className="adm-list">{rows.map(l => <li key={l.id}><span><b>{l.action}</b> <small className="muted">{l.target}</small><br /><small className="muted">{dt(l.at)} · {l.prenom || l.actor || 'système'} · {JSON.stringify(l.detail)}</small></span></li>)}</ul></section>
  );
}

/* ======================= Journal des erreurs ======================= */
const SIDE = { serveur: 'Serveur', navigateur: 'Navigateur' };
const GST = { open: 'À corriger', resolved: 'Corrigée', ignored: 'Ignorée' };
function ErrorLog({ onUser, onGame }) {
  const toast = useToast();
  const [f, setF] = useState({ days: 7, side: '', status: 'open', q: '' });
  const [draft, setDraft] = useState('');
  const qs = `days=${f.days}${f.side ? '&side=' + f.side : ''}${f.status ? '&status=' + f.status : ''}${f.q ? '&q=' + encodeURIComponent(f.q) : ''}`;
  const [d, load, err] = useLoad('/admin/logs?' + qs, [qs]);
  const [open, setOpen] = useState(null);
  useEffect(() => { if (d?.found) { setOpen(d.found); setF(x => ({ ...x, q: '' })); } }, [d]);
  if (err) return <Err err={err} />; if (!d) return <div className="skeleton" />;
  if (d.found) return <div className="skeleton" />;
  const K = d.kpis;
  return (
    <div className="adm-stack">
      <p className="small muted">Toutes les erreurs du serveur et des navigateurs des joueurs arrivent ici, et seulement ici : rien n'est affiché dans la console. Données personnelles et secrets sont masqués ; conservation limitée. Un joueur qui voit « réf. ERR-… » peut te donner cette référence : cherche-la ci-dessous.</p>
      <div className="kpis">
        <Kpi label="Erreurs serveur (24 h)" value={K.srv24} tone={K.srv24 ? 'warn' : 'good'} />
        <Kpi label="Erreurs navigateur (24 h)" value={K.cli24} tone={K.cli24 ? 'warn' : 'good'} />
        <Kpi label="Sur 7 jours" value={K.week} />
        <Kpi label="Problèmes à corriger" value={K.open} tone={K.open ? 'warn' : 'good'} />
        <Kpi label="Revenues après correction" value={K.regressions} tone={K.regressions ? 'warn' : ''} />
      </div>
      <section className="card">
        <div className="filters">
          <div className="seg-tabs">{[[1, '24 h'], [7, '7 jours'], [30, '30 jours'], [90, '90 jours']].map(([k, l]) => <button key={k} className={f.days === k ? 'on' : ''} onClick={() => setF({ ...f, days: k })}>{l}</button>)}</div>
          <div className="row start wrap">
            <select className="field inline" value={f.status} onChange={e => setF({ ...f, status: e.target.value })}><option value="">Tous les statuts</option>{Object.entries(GST).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <select className="field inline" value={f.side} onChange={e => setF({ ...f, side: e.target.value })}><option value="">Serveur et navigateur</option>{Object.entries(SIDE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <form className="row start" onSubmit={e => { e.preventDefault(); setF({ ...f, q: draft.trim() }); }}><input className="field inline" placeholder="ERR-… ou mot du message / route" value={draft} onChange={e => setDraft(e.target.value)} /><button className="btn sm">Chercher</button></form>
          </div>
        </div>
        <Bars data={d.daily.map(x => ({ day: x.day, n: x.n }))} field="n" label="Erreurs" />
      </section>
      <section className="card">
        <h2 className="h3">Problèmes ({d.groups.length})</h2>
        {d.groups.length ? <ul className="adm-list err-list">{d.groups.map(g => (
          <li key={g.fingerprint} className={'lvl-' + g.level}>
            <span>
              <b>{g.message}</b>
              <small className="muted block">{SIDE[g.side]} · <code>{g.route || '—'}</code> · {g.recent} fois sur la période ({g.count} au total) · {g.users} joueur(s) touché(s) · dernière {dt(g.last_at)}{g.regressions ? ` · revenue ${g.regressions} fois après correction` : ''}</small>
              <small className="block">Cause probable : {g.cause}</small>
              <small className="block">Correction : {g.fix}</small>
            </span>
            <span className="row start"><Badge s={g.status} map={GST} /><button className="link sm" onClick={() => setOpen(open === g.fingerprint ? null : g.fingerprint)}>Détails</button></span>
            {open === g.fingerprint && <ErrorDetail fp={g.fingerprint} canResolve={d.canResolve} onUser={onUser} onGame={onGame} onChange={() => { load(); toast('Statut mis à jour (journal d\'audit)'); }} />}
          </li>))}</ul> : <p className="muted">Aucune erreur sur ces critères. 🎉</p>}
      </section>
    </div>
  );
}
function ErrorDetail({ fp, canResolve, onUser, onGame, onChange }) {
  const toast = useToast();
  const [d, , err] = useLoad('/admin/logs/' + fp, [fp]);
  if (err) return <Err err={err} />; if (!d) return <div className="skeleton short" />;
  const act = async a => { const note = a === 'resolve' ? prompt('Qu\'est-ce qui a été corrigé ? (version, commit, explication)') : ''; if (a === 'resolve' && note == null) return; try { await api(`/admin/logs/${fp}/${a}`, { note }); onChange(); } catch (x) { toast(x.message, false); } };
  return (
    <div className="err-detail">
      <p className="small">Première fois : {dt(d.group.first_at)} · dernière : {dt(d.group.last_at)} · {d.group.count} occurrence(s){d.group.note ? ` · note : ${d.group.note}` : ''}</p>
      {canResolve && <div className="row start">{d.group.status !== 'resolved' && <button className="btn sm" onClick={() => act('resolve')}>Marquer corrigée</button>}{d.group.status !== 'ignored' && <button className="btn sm ghost" onClick={() => act('ignore')}>Ignorer</button>}{d.group.status !== 'open' && <button className="btn sm ghost" onClick={() => act('reopen')}>Rouvrir</button>}</div>}
      <MiniTable rows={d.occurrences} cols={[['Référence', r => <code>{r.id}</code>], ['Date', r => dt(r.at)], ['Requête', r => <><code>{r.method || ''} {r.route || ''}</code>{r.status ? <small className="muted block">HTTP {r.status}{r.code ? ` · ${r.code}` : ''}</small> : null}{r.page && <small className="muted block">page {r.page}</small>}</>], ['Joueur', r => (r.user ? <button className="link" onClick={() => onUser(r.user.id)}>{r.user.name}</button> : '—')], ['Partie', r => (r.gameId ? <button className="link" onClick={() => onGame(r.gameId)}>{r.gameId}</button> : '—')], ['Où (pile d\'appels)', r => <small className="mono">{r.stack || '—'}</small>]]} />
    </div>
  );
}

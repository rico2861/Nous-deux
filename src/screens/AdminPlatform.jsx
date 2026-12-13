import { useEffect, useMemo, useState } from 'react';
import { api, useToast, Icon } from '../lib.jsx';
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
    wallets: <Wallets onUser={onUser} />, retraits: <Payouts />, moncash: <MonCash />, registre: <Ledger />, finance: <Finance />, fraude: <Fraud />, parametres: <Settings />, roles: <Roles />, audit: <Audit />,
  };
  return P[page] || <p>Page inconnue.</p>;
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
  const [f, setF] = useState(() => initial || { name: '', description: '', image: '🏆', mode: 'tttx', format: 'single_elim', config: { size: 3, k: 3, target: 2, timer: 30 }, minPlayers: 4, maxPlayers: 16, entryFee: 0, prizeMode: 'trophy', prizeCoins: 0, prizeSponsor: 0, prizeSplit: [100], visibility: 'public', manualApproval: false, regOpenAt: now, regCloseAt: now + 2 * 86400000, startAt: now + 2 * 86400000 + 3600000, matchMinutes: 60, rules: '', conditions: '', refundPolicy: '' });
  const [busy, setBusy] = useState(false);
  const set = patch => setF(x => ({ ...x, ...patch })), setC = patch => setF(x => ({ ...x, config: { ...x.config, ...patch } }));
  const split = f.prizeSplit.join(', ');
  async function save(e) {
    e.preventDefault(); setBusy(true);
    try { const r = initial ? await api('/admin/tournaments/' + initial.id, f) : await api('/admin/tournaments', f); toast(initial ? 'Tournoi modifié' : 'Brouillon enregistré'); onDone(r.id); } catch (x) { toast(x.message, false); }
    setBusy(false);
  }
  const fee = Number(f.entryFee) || 0, est = fee * f.maxPlayers + Number(f.prizeSponsor || 0);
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
        <label>Récompense<select className="field" value={f.prizeMode} onChange={e => set({ prizeMode: e.target.value })}><option value="trophy">Trophée seulement</option><option value="coins">Nous Coins</option><option value="cash">Argent (si activé)</option></select></label>
        {f.prizeMode === 'coins' && <label>Pièces à distribuer<input className="field" type="number" min={0} value={f.prizeCoins} onChange={e => set({ prizeCoins: Number(e.target.value) })} /></label>}
        {f.prizeMode === 'cash' && <label>Montant garanti par l'organisateur (HTG)<input className="field" type="number" min={0} value={f.prizeSponsor} onChange={e => set({ prizeSponsor: Number(e.target.value) })} /></label>}
        <label>Répartition (%)<input className="field" value={split} onChange={e => set({ prizeSplit: e.target.value.split(/[,; ]+/).filter(Boolean).map(Number) })} placeholder="100 ou 60, 30, 10" /></label>
        {(fee > 0 || f.prizeMode === 'cash') && <div className="full fin-box"><b>Répartition affichée aux joueurs avant l'inscription</b>
          <p className="small">Si le tournoi est complet : {g(est)} HTG bruts. Commission annoncée de 15 % prélevée sur le gain de chaque gagnant au moment de l'attribution.</p>
          <ul className="small">{f.prizeSplit.map((p, i) => <li key={i}>{i + 1}e place : {p} % = {g(est * p / 100)} HTG bruts → {g(est * p / 100 * 0.85)} HTG nets</li>)}</ul></div>}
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
      </section> : <section className="card"><h3 className="sect">Récompenses</h3><p className="small">{t.prizeMode === 'coins' ? `${t.prizeCoins} 🪙 réparties ${t.prizeSplit.join(' / ')} % · versées depuis la réserve de pièces de la plateforme.` : 'Trophée sur le profil (gratuit, aucune somme en jeu).'}</p></section>}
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
function Wallets({ onUser }) {
  const toast = useToast();
  const [d, load, err] = useLoad('/admin/wallets');
  const [f, setF] = useState({ user: '', account: 'coins_promo', amount: '', reason: '' });
  const [look, setLook] = useState(null);
  if (err) return <Err err={err} />; if (!d) return <div className="skeleton" />;
  return (
    <div className="adm-stack">
      <section className="card"><h2 className="h3">Totaux par type de compte</h2>
        <table className="tbl"><thead><tr><th>Compte</th><th>Devise</th><th>Comptes</th><th>Total</th></tr></thead><tbody>{d.totals.map(t => <tr key={t.kind + t.currency}><td>{d.labels[t.kind] || t.kind}</td><td>{t.currency}</td><td>{t.n}</td><td className="num">{g(t.total)}</td></tr>)}</tbody></table>
        <p className="small muted">La somme de tous les comptes (joueurs + plateforme) vaut toujours 0 par devise : c'est la garantie de la partie double.</p></section>
      <section className="card"><h2 className="h3">Joueurs ({d.top.length})</h2>
        <table className="tbl"><thead><tr><th>Joueur</th><th>Argent (HTG)</th><th>Pièces</th><th /></tr></thead><tbody>{d.top.map(t => <tr key={t.owner}><td><button className="link" onClick={() => onUser(t.owner)}>{t.prenom} @{t.pseudo}</button></td><td className="num">{g(t.cash)}</td><td className="num">{g(t.coins)}</td><td><button className="link sm" onClick={async () => setLook({ who: t, d: await api('/admin/wallets/' + t.owner) })}>Mouvements</button></td></tr>)}</tbody></table></section>
      {look && <section className="card"><h2 className="h3">Mouvements de {look.who.prenom}</h2><ul className="adm-list">{look.d.entries.map((e, i) => <li key={i}><span>{e.memo || e.kind}<br /><small className="muted">{dt(e.created_at)} · {e.account_id}</small></span><span className="num">{e.amount > 0 ? '+' : ''}{e.currency === 'HTG' ? g(e.amount / 100) + ' HTG' : e.amount + ' 🪙'}</span></li>)}</ul></section>}
      <section className="card form-grid"><h2 className="h3 full">Ajustement justifié</h2>
        <p className="small muted full">Jamais de modification directe d'un solde : une écriture équilibrée contre le compte « ajustements », inscrite au journal d'audit. Réservé au propriétaire.</p>
        <label>Identifiant du joueur<input className="field" value={f.user} onChange={e => setF({ ...f, user: e.target.value })} placeholder="u_…" /></label>
        <label>Compte<select className="field" value={f.account} onChange={e => setF({ ...f, account: e.target.value })}>{Object.entries(d.labels).filter(([k]) => k !== 'cash_reserved').map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label>Montant (négatif pour retirer)<input className="field" type="number" value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} /></label>
        <label className="full">Justification<input className="field" value={f.reason} onChange={e => setF({ ...f, reason: e.target.value })} placeholder="Ex. : geste commercial suite au ticket #12" /></label>
        <button className="btn" onClick={async e => { e.preventDefault(); if (!confirm('Confirmer cet ajustement ?')) return; try { await api('/admin/wallets/adjust', f); toast('Ajustement enregistré'); setF({ ...f, amount: '', reason: '' }); load(); } catch (x) { toast(x.message, false); } }}>Enregistrer l'ajustement</button>
      </section>
    </div>
  );
}
function Payouts() {
  const toast = useToast();
  const [d, load, err] = useLoad('/admin/payouts');
  if (err) return <Err err={err} />; if (!d) return <div className="skeleton" />;
  const act = async (id, step) => { const reason = step === 'reject' ? prompt('Motif du refus :') : ''; if (step === 'reject' && !reason) return; try { await api(`/admin/payouts/${id}/${step}`, { reason }); toast('C\'est fait'); load(); } catch (x) { toast(x.message, false); } };
  return (
    <div className="adm-stack">
      {!d.enabled && <p className="notice">Retraits désactivés. {d.payoutConfigured ? 'Le payout MonCash est configuré mais les retraits ne sont pas ouverts (Paramètres).' : 'MONCASH_PAYOUT_ENABLED=false : aucun retrait ne peut être exécuté ni simulé tant que le flux de décaissement MonCash n\'est pas officiellement autorisé et testé.'}</p>}
      <section className="card"><h2 className="h3">Demandes</h2>
        {d.requests.length ? <table className="tbl"><thead><tr><th>Joueur</th><th>Montant</th><th>Numéro</th><th>Statut</th><th>Date</th><th /></tr></thead><tbody>{d.requests.map(r => <tr key={r.id}><td>{r.prenom} @{r.pseudo}</td><td className="num">{g(r.amount)} HTG</td><td>{r.phone}</td><td><Badge s={r.status} /></td><td>{dt(r.created_at)}</td>
          <td className="row">{r.status === 'REQUESTED' && <button className="btn sm ghost" onClick={() => act(r.id, 'review')}>Examiner</button>}{r.status === 'UNDER_REVIEW' && <button className="btn sm" onClick={() => act(r.id, 'approve')}>Approuver</button>}{r.status === 'APPROVED' && <button className="btn sm" onClick={() => act(r.id, 'pay')}>Payer via MonCash</button>}{['REQUESTED', 'UNDER_REVIEW'].includes(r.status) && <button className="btn sm ghost" onClick={() => act(r.id, 'reject')}>Refuser</button>}</td></tr>)}</tbody></table> : <p className="muted">Aucune demande.</p>}
      </section>
      <p className="small muted">Cycle : demandée → en revue → approuvée → en cours → payée ; ou refusée (montant rendu), échouée, annulée, annulée après paiement.</p>
    </div>
  );
}

/* ======================= MonCash ======================= */
const PAY = { PENDING: 'En attente', CONFIRMED: 'Confirmé', FAILED: 'Échoué', EXPIRED: 'Expiré', REVIEW: 'En revue' };
function MonCash() {
  const toast = useToast();
  const [st, setSt] = useState('');
  const [d, load, err] = useLoad('/admin/moncash' + (st ? '?status=' + st : ''), [st]);
  const [rec, setRec] = useState(null);
  if (err) return <Err err={err} />; if (!d) return <div className="skeleton" />;
  return (
    <div className="adm-stack">
      <section className="card">
        <h2 className="h3">Configuration et connexion</h2>
        <div className="kpis">
          <div className={'kpi' + (d.connection.ok ? '' : ' warn')}><b>{d.connection.ok ? 'Connecté' : 'Non connecté'}</b><span>{d.connection.message}</span></div>
          <div className="kpi"><b>{d.mode === 'live' ? 'LIVE' : 'Sandbox'}</b><span>MONCASH_MODE</span></div>
          <div className="kpi"><b>{d.payout ? 'Activé' : 'Désactivé'}</b><span>Payout (retraits)</span></div>
        </div>
        <p className="small">Les identifiants restent dans les variables d'environnement du serveur (Vercel) et ne sont jamais affichés. Adresse de retour à déclarer chez MonCash pour Nous Deux : <code>{d.returnUrl || '/api/moncash/return'}</code>.</p>
        <p className="small muted">Compte marchand partagé avec d'autres applications : chaque paiement Nous Deux porte une référence <code>NDW-…</code> et il est vérifié directement auprès de MonCash par cette référence, même si le joueur revient par une autre page.</p>
      </section>
      <section className="card">
        <div className="row between start"><h2 className="h3">Paiements</h2><button className="btn sm" onClick={async () => { try { setRec(await api('/admin/moncash/reconcile', { days: 7 })); load(); } catch (x) { toast(x.message, false); } }}>Lancer la réconciliation</button></div>
        {rec && <p className={'notice ' + (rec.ok ? 'ok' : 'err')}>{rec.checked} paiement(s) revérifié(s), {rec.fixed} régularisé(s), {rec.errors} erreur(s) MonCash. Dépôts confirmés {g(rec.confirmed)} HTG / registre {g(rec.ledger)} HTG : {rec.ok ? 'cohérent' : 'INCOHÉRENCE — alerte créée'}.</p>}
        <div className="seg-tabs">{[['', 'Tous'], ...Object.entries(PAY)].map(([k, l]) => <button key={k} className={st === k ? 'on' : ''} onClick={() => setSt(k)}>{l}{d.counts.find(c => c.status === k) ? ` (${d.counts.find(c => c.status === k).n})` : ''}</button>)}</div>
        {d.payments.length ? <table className="tbl"><thead><tr><th>Référence</th><th>Joueur</th><th>Demandé</th><th>Reçu</th><th>Statut</th><th>Date</th><th /></tr></thead><tbody>{d.payments.map(p => <tr key={p.id}><td><code>{p.id.slice(0, 13)}…</code>{p.providerTxn && <><br /><small className="muted">MonCash {p.providerTxn}</small></>}</td><td>{p.user.prenom} @{p.user.pseudo}</td><td className="num">{g(p.amount)}</td><td className="num">{p.paid != null ? g(p.paid) : '—'}</td><td><Badge s={p.status} map={PAY} />{p.failReason && <><br /><small className="muted">{p.failReason}</small></>}</td><td>{dt(p.at)}</td>
          <td>{['PENDING', 'EXPIRED', 'FAILED'].includes(p.status) && <button className="link sm" onClick={async () => { try { const r = await api(`/admin/moncash/${p.id}/verify`, {}); toast('Statut MonCash : ' + r.status); load(); } catch (x) { toast(x.message, false); } }}>Revérifier</button>}
            {p.status === 'REVIEW' && <button className="link sm" onClick={async () => { const reason = prompt(`Créditer ${g(p.paid)} HTG réellement reçus ? Justification :`); if (!reason) return; try { await api(`/admin/moncash/${p.id}/approve`, { reason }); toast('Crédité'); load(); } catch (x) { toast(x.message, false); } }}>Créditer le reçu</button>}</td></tr>)}</tbody></table> : <p className="muted">Aucun paiement.</p>}
      </section>
    </div>
  );
}

/* ======================= Finance ======================= */
function Ledger() {
  const [kind, setKind] = useState('');
  const [d, , err] = useLoad('/admin/ledger' + (kind ? '?kind=' + kind : ''), [kind]);
  if (err) return <Err err={err} />; if (!d) return <div className="skeleton" />;
  const K = { deposit: 'Dépôts', coin_purchase: 'Achats de pièces', entry_fee: 'Inscriptions', entry_refund: 'Remboursements', prize: 'Récompenses', conversion: 'Conversions', withdrawal: 'Retraits', adjustment: 'Ajustements' };
  return (
    <section className="card">
      <div className="seg-tabs">{[['', 'Toutes'], ...Object.entries(K)].map(([k, l]) => <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{l}</button>)}</div>
      <p className="small muted">Registre immuable : chaque opération est équilibrée ; une erreur se corrige par une nouvelle écriture, jamais en effaçant.</p>
      <ul className="adm-list">{d.txns.map(t => <li key={t.id}><span><b>{t.memo || t.kind}</b><br /><small className="muted">{dt(t.at)} · {t.user ? `${t.user.prenom} @${t.user.pseudo}` : 'plateforme'} · {t.id}</small></span>
        <span className="small">{(t.lines || []).map((l, i) => <span key={i} className="ledger-line">{l.acc} <b className={l.amount > 0 ? 'w' : ''}>{l.amount > 0 ? '+' : ''}{l.cur === 'HTG' ? g(l.amount / 100) + ' HTG' : l.amount + ' 🪙'}</b></span>)}</span></li>)}</ul>
    </section>
  );
}
function Finance() {
  const [d, , err] = useLoad('/admin/finance');
  if (err) return <Err err={err} />; if (!d) return <div className="skeleton" />;
  return (
    <div className="adm-stack">
      <div className="kpis">
        <div className="kpi"><b>{g(d.revenue.commissions)} HTG</b><span>Commissions (tournois)</span></div>
        <div className="kpi"><b>{g(d.revenue.coinSales)} HTG</b><span>Ventes de pièces</span></div>
        <div className="kpi"><b>{g(d.deposits.total)} HTG</b><span>{d.deposits.count} dépôts MonCash confirmés</span></div>
      </div>
      <section className="card"><h2 className="h3">Comptes de la plateforme</h2>
        <table className="tbl"><thead><tr><th>Compte</th><th>Devise</th><th>Solde</th></tr></thead><tbody>{d.platform.map(a => <tr key={a.id}><td>{a.id}</td><td>{a.currency}</td><td className="num">{g(a.balance)}</td></tr>)}</tbody></table>
        <p className="small muted">platform:moncash négatif = argent réellement reçu sur le compte MonCash ; platform:coins_mint négatif = pièces émises ; tournament:… = cagnottes en attente.</p></section>
      {d.byMonth.length > 0 && <section className="card"><h2 className="h3">Revenus par mois</h2><table className="tbl"><thead><tr><th>Mois</th><th>Type</th><th>Revenu</th></tr></thead><tbody>{d.byMonth.map((r, i) => <tr key={i}><td>{r.month}</td><td>{r.kind}</td><td className="num">{g(r.revenue)} HTG</td></tr>)}</tbody></table></section>}
    </div>
  );
}
function Fraud() {
  const toast = useToast();
  const [d, load, err] = useLoad('/admin/fraud');
  if (err) return <Err err={err} />; if (!d) return <div className="skeleton" />;
  const R = { many_deposit_attempts: 'Nombreuses tentatives de dépôt', moncash_replay: 'Transaction MonCash réutilisée', amount_mismatch: 'Montant reçu différent', large_deposit: 'Dépôt important', reconciliation_mismatch: 'Incohérence de réconciliation' };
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
  const flags = [['finance.depositsEnabled', 'Dépôts MonCash', 'Ouvre l\'ajout d\'argent par MonCash (après configuration et test).'], ['finance.cashToCoinsEnabled', 'Achat de pièces avec le solde', 'Les pièces achetées ne sont jamais convertibles en argent.'], ['finance.paidEntryEnabled', 'Tournois à inscription payante et prix en argent', '⚠️ Activer seulement après validation juridique (jeux d\'argent, licences, fiscalité, mineurs).'], ['finance.coinsToCashEnabled', 'Conversion des pièces GAGNÉES en argent', '⚠️ Juridiquement sensible : validation requise.'], ['finance.withdrawalsEnabled', 'Retraits', '⚠️ Exige aussi un payout MonCash officiellement autorisé (MONCASH_PAYOUT_ENABLED=true).']];
  const nums = [['finance.commissionPct', 'Commission sur les gains (%)'], ['finance.coinRate', 'Pièces pour 1 HTG'], ['finance.usdRate', 'Taux affiché : HTG pour 1 USD'], ['finance.minDeposit', 'Dépôt minimum (HTG)'], ['finance.maxDeposit', 'Dépôt maximum (HTG)'], ['finance.dailyDepositLimit', 'Dépôts par 24 h (HTG)'], ['finance.monthlyDepositLimit', 'Dépôts par 30 jours (HTG)'], ['finance.minWithdrawal', 'Retrait minimum (HTG)'], ['finance.dailyWithdrawalLimit', 'Retraits par 24 h (HTG)']];
  const save = async () => { try { await api('/admin/settings', draft); setDraft({}); toast('Paramètres enregistrés (journal d\'audit)'); load(); } catch (x) { toast(x.message, false); } };
  return (
    <div className="adm-stack">
      <section className="card"><h2 className="h3">Fonctions financières</h2>
        <ul className="adm-list">{flags.map(([k, l, h]) => <li key={k}><span><b>{l}</b><br /><small className="muted">{h}</small></span><input type="checkbox" className="toggle" checked={!!S[k]} onChange={e => { if (e.target.checked && /⚠️/.test(h) && !confirm(`${l} : confirmes-tu que la validation juridique est obtenue ?`)) return; setDraft({ ...draft, [k]: e.target.checked }); }} /></li>)}</ul>
        <p className="small">Pays autorisés pour l'argent réel : <input className="field inline" value={(S['finance.allowedCountries'] || []).join(', ')} onChange={e => setDraft({ ...draft, 'finance.allowedCountries': e.target.value.toUpperCase().split(/[,; ]+/).filter(Boolean) })} /></p></section>
      <section className="card form-grid"><h2 className="h3 full">Limites, devises et taux</h2>
        {nums.map(([k, l]) => <label key={k}>{l}<input className="field" type="number" min={0} value={S[k]} onChange={e => setDraft({ ...draft, [k]: Number(e.target.value) })} /></label>)}</section>
      <div className="row start"><button className="btn" disabled={!Object.keys(draft).length} onClick={save}>Enregistrer</button>{Object.keys(draft).length > 0 && <button className="btn ghost" onClick={() => setDraft({})}>Annuler</button>}</div>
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
  const rows = useMemo(() => (d?.logs || []).filter(l => !q || JSON.stringify(l).toLowerCase().includes(q.toLowerCase())), [d, q]);
  if (err) return <Err err={err} />; if (!d) return <div className="skeleton" />;
  return (
    <section className="card"><input className="field" placeholder="Rechercher (action, joueur, tournoi…)" value={q} onChange={e => setQ(e.target.value)} />
      <ul className="adm-list">{rows.map(l => <li key={l.id}><span><b>{l.action}</b> <small className="muted">{l.target}</small><br /><small className="muted">{dt(l.at)} · {l.prenom || l.actor || 'système'} · {JSON.stringify(l.detail)}</small></span></li>)}</ul></section>
  );
}

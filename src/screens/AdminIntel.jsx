import { useEffect, useMemo, useState } from 'react';
import { MODE } from '../../shared/content.js';
import { profileQ, SECTIONS, GENDERS, REPORT_REASONS } from '../../shared/profile.js';
import { api, Icon, Avatar, GameIcon, artOf, useToast } from '../lib.jsx';

/* Centre d'intelligence de l'administration. Tous les chiffres viennent de la base (parties, joueurs,
   événements, avis) ; quand il n'y a pas assez de données, l'écran le dit au lieu d'estimer. */
const pct = x => (x == null ? '—' : Math.round(100 * x) + ' %');
const dur = ms => (ms == null ? '—' : ms < 60000 ? Math.round(ms / 1000) + ' s' : Math.round(ms / 60000) + ' min');
const fmt = t => (t ? new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
const evo = g => (g.prev == null ? '' : g.prev === 0 ? (g.created ? 'nouveau' : '—') : (g.created >= g.prev ? '+' : '') + Math.round(100 * (g.created - g.prev) / g.prev) + ' %');
const Mini = ({ mode }) => <span className="mini-ic" style={{ background: artOf(mode) }}><GameIcon mode={mode} /></span>;

function Bars({ rows, max }) {
  const m = Math.max(1, max ?? Math.max(...rows.map(r => r[1])));
  return <div className="bars">{rows.map(([l, v, sub]) => <div key={l}><span title={l}>{l}</span><i><b style={{ width: (100 * v / m) + '%' }} /></i><span>{v}{sub ? <small> {sub}</small> : null}</span></div>)}</div>;
}
function Spark({ values, labels }) {
  const m = Math.max(1, ...values);
  return <div className="spark" role="img" aria-label={values.join(', ')}>{values.map((v, i) => <span key={i} title={`${labels?.[i] || ''} : ${v}`}><i style={{ height: (100 * v / m) + '%' }} /><small>{v}</small></span>)}</div>;
}

/* ---------------- Statistiques des jeux ---------------- */
export function Intelligence({ onUser }) {
  const [days, setDays] = useState(7);
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [sort, setSort] = useState('created');
  const [open, setOpen] = useState(null);
  const load = () => { setErr(''); api('/admin/intel?days=' + days).then(setD).catch(e => setErr(e.message)); };
  useEffect(load, [days]); // eslint-disable-line react-hooks/exhaustive-deps
  const games = useMemo(() => (d ? d.analytics.games.slice().sort((a, b) => (sort === 'health' ? (b.health.score ?? -1) - (a.health.score ?? -1) : sort === 'completion' ? (b.completion ?? -1) - (a.completion ?? -1) : sort === 'abandon' ? (b.abandonRate ?? -1) - (a.abandonRate ?? -1) : b[sort] - a[sort])) : []), [d, sort]);
  if (err) return <div className="card"><p className="err">{err}</p><button className="btn sm" onClick={load}>Réessayer</button></div>;
  if (!d) return <><div className="skeleton short" /><div className="skeleton" /></>;
  const o = d.overview, a = d.analytics;
  const most = a.games.filter(g => g.created > 0).sort((x, y) => y.created - x.created).slice(0, 5);
  const least = a.games.slice().sort((x, y) => x.created - y.created || (x.last || 0) - (y.last || 0)).slice(0, 5);
  const cats = Object.entries(d.weekly.byCat).map(([c, w]) => [c, w.reduce((s, x) => s + x, 0)]).sort((x, y) => y[1] - x[1]);
  const dayLabels = o.daily.map((_, i) => new Date(Date.now() - (13 - i) * 86400000).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }));
  return (
    <div className="fade">
      <div className="kpis">
        <div className="kpi hl"><b>{o.online}</b><span>en ligne maintenant</span></div>
        <div className="kpi"><b>{o.playing}</b><span>parties en cours</span></div>
        <div className="kpi"><b>{o.today}</b><span>parties aujourd'hui</span></div>
        <div className="kpi"><b>{o.week}</b><span>cette semaine</span></div>
        <div className="kpi"><b>{o.month}</b><span>ce mois-ci</span></div>
        <div className="kpi"><b>{o.total}</b><span>depuis le lancement</span></div>
        <div className="kpi"><b>{o.active1} · {o.active7} · {o.active30}</b><span>joueurs actifs 24 h · 7 j · 30 j</span></div>
        <div className="kpi"><b>{o.users}</b><span>comptes · {o.newUsers7} nouveaux en 7 j</span></div>
      </div>
      {d.alerts.length > 0 && <section className="card"><h2 className="h3">Alertes</h2><ul className="alerts">{d.alerts.map((x, i) => <li key={i} className={x.level}>{x.text}</li>)}</ul></section>}
      <div className="cols">
        <section className="card"><h2 className="h3">Parties créées, 14 derniers jours</h2><Spark values={o.daily} labels={dayLabels} /></section>
        <section className="card"><h2 className="h3">Par catégorie, 8 dernières semaines</h2>{cats.length ? <Bars rows={cats} /> : <p className="muted">Aucune partie sur la période.</p>}</section>
      </div>

      <div className="section-head"><h2 className="sect">Performance des jeux</h2>
        <div className="chips" role="group" aria-label="Période">{Object.entries(d.periods).map(([k, l]) => <button key={k} className="chip" aria-pressed={days === Number(k)} onClick={() => setDays(Number(k))}>{l}</button>)}</div>
      </div>
      <div className="cols">
        <section className="card"><h2 className="h3">Les plus joués · {a.label}</h2>{most.length ? <Bars rows={most.map(g => [g.title, g.created, evo(g)])} /> : <p className="muted">Aucune partie sur la période.</p>}</section>
        <section className="card"><h2 className="h3">Les moins joués · {a.label}</h2>
          <ul className="least">{least.map(g => <li key={g.mode}><Mini mode={g.mode} /><span><b>{g.title}</b><small>{g.created} partie{g.created > 1 ? 's' : ''} · consulté {g.funnel.opened} fois · recommandé {g.recShown} fois, suivi {g.recClicked} · dernière activité {g.last ? fmt(g.last) : 'jamais'}</small></span></li>)}</ul>
        </section>
      </div>
      <section className="card">
        <div className="card-head"><h2 className="h3">Tous les jeux · {a.label}</h2>
          <select className="field sm" value={sort} onChange={e => setSort(e.target.value)} aria-label="Trier"><option value="created">Trier : parties</option><option value="players">Joueurs uniques</option><option value="health">Score de santé</option><option value="completion">Complétion</option><option value="abandon">Abandon</option></select>
        </div>
        <div className="table-wrap"><table className="intel-table">
          <thead><tr><th>Jeu</th><th>Parties</th><th>Évol.</th><th>Joueurs</th><th>Complétion</th><th>Abandon</th><th>Durée moy.</th><th>Rejouée</th><th>Avis</th><th>Santé</th></tr></thead>
          <tbody>{games.map(g => (
            <tr key={g.mode} className={open === g.mode ? 'on' : ''} onClick={() => setOpen(open === g.mode ? null : g.mode)}>
              <td><span className="tg"><Mini mode={g.mode} /><span><b>{g.title}</b><small>{g.cat}</small></span></span></td>
              <td>{g.created}</td><td>{evo(g)}</td><td>{g.players}</td><td>{pct(g.completion)}</td><td>{pct(g.abandonRate)}</td><td>{dur(g.avgMs)}</td><td>{pct(g.replay)}</td>
              <td>{g.votes ? `${g.likes}/${g.votes} 👍` : '—'}</td><td>{g.health.score == null ? <small title={g.health.reason}>trop tôt</small> : <b className={'hs ' + (g.health.score >= 60 ? 'ok' : g.health.score >= 40 ? 'mid' : 'ko')}>{g.health.score}</b>}</td>
            </tr>
          ))}</tbody>
        </table></div>
        <p className="small">Touchez une ligne pour voir l'entonnoir. Complétion = parties terminées / commencées. Abandon = partie commencée restée sans activité 24 h, ou arrêtée avant les résultats. Score de santé = popularité 30 %, complétion 30 %, rejouabilité 15 %, satisfaction 15 %, stabilité 10 %, calculé à partir de 5 parties commencées.</p>
        {open && (() => { const g = a.games.find(x => x.mode === open); const f = g.funnel; const steps = [['Affiché dans le catalogue', f.shown], ['Consulté (règles, Jouer)', f.opened], ['Partie créée', f.selected], ['Partie commencée', f.started], ['Première action', f.first], ['Terminée (résultats affichés)', f.completed], ['Rejouée (revanche)', f.rematched]]; return (
          <div className="funnel fade"><h3 className="h3">Entonnoir · {g.title}</h3><Bars rows={steps.map(([l, v]) => [l, v])} max={Math.max(...steps.map(s => s[1]))} />
            {g.health.parts && <p className="small">Santé {g.health.score} : popularité {g.health.parts.popularite}, complétion {g.health.parts.completion}, rejouabilité {g.health.parts.rejouabilite}, satisfaction {g.health.parts.satisfaction ?? 'pas assez d\'avis'}, stabilité {g.health.parts.stabilite}.</p>}
            <p className="small">Erreurs serveur : {g.errors} · parties en attente d'un partenaire : {g.waiting}.</p></div>
        ); })()}
      </section>
      <SystemHealth s={d.system} />
    </div>
  );
}

function SystemHealth({ s }) {
  return (
    <section className="card">
      <h2 className="h3">Santé du système</h2>
      <div className="kpis">
        <div className="kpi"><b>{s.events1h} · {s.events24h}</b><span>événements 1 h · 24 h</span></div>
        <div className="kpi"><b>{s.lastEvent ? fmt(s.lastEvent) : '—'}</b><span>dernier événement reçu</span></div>
        <div className={'kpi' + (s.errors24h ? ' warn' : '')}><b>{s.errors24h} · {s.errors7d}</b><span>erreurs serveur 24 h · 7 j</span></div>
        <div className="kpi"><b>{s.stalledGames}</b><span>parties bloquées (sans activité depuis 24 h)</span></div>
        <div className="kpi"><b>{s.ai ? `${s.aiCalls30d} appels` : 'non configurée'}</b><span>IA · 30 j · {s.aiTokens30d} jetons · {s.aiFailures30d} échecs</span></div>
      </div>
    </section>
  );
}

/* ---------------- IA : analyste du catalogue et rapports ---------------- */
export function AiCenter() {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [hist, setHist] = useState([]);
  const [rep, setRep] = useState({});
  const [kind, setKind] = useState('daily');
  const loadHist = () => api('/admin/ai/history').then(d => setHist(d.items)).catch(() => {});
  useEffect(() => { loadHist(); }, []);
  const loadRep = (k, force) => { setRep(r => ({ ...r, [k]: 'loading' })); api(`/admin/reports/${k}${force ? '?force=1' : ''}`).then(d => setRep(r => ({ ...r, [k]: d.report }))).catch(e => { setRep(r => ({ ...r, [k]: null })); toast(e.message, false); }); };
  useEffect(() => { if (!rep[kind]) loadRep(kind); }, [kind]); // eslint-disable-line react-hooks/exhaustive-deps
  async function ask(e) {
    e.preventDefault(); if (!q.trim()) return;
    setBusy(true);
    try { const d = await api('/admin/ai/ask', { question: q.trim() }); setHist(h => [{ question: q.trim(), text: d.text, at: Date.now() }, ...h]); setQ(''); }
    catch (x) { toast(x.message, false); }
    setBusy(false);
  }
  const r = rep[kind];
  const IDEAS = ['Quels sont les cinq jeux les plus joués ?', 'Quels jeux sont souvent abandonnés, et pourquoi ?', 'Quels jeux devraient être mieux mis en avant ?', 'Quelle catégorie attire le plus de joueurs ?', 'Quel type de jeu manque au catalogue ?'];
  return (
    <div className="fade">
      <section className="card">
        <div className="card-head"><h2 className="h3">Rapports automatiques</h2>
          <div className="chips">{[['daily', 'Quotidien'], ['weekly', 'Hebdomadaire'], ['monthly', 'Mensuel']].map(([k, l]) => <button key={k} className="chip" aria-pressed={kind === k} onClick={() => setKind(k)}>{l}</button>)}</div>
        </div>
        {r === 'loading' || !r ? <div className="skeleton" /> : (
          <div className="report">
            <p className="small">Période : {r.key} · calculé le {fmt(r.at)}{r.cached ? ' (gardé pour la période)' : ''} · <button className="link sm" onClick={() => loadRep(kind, true)}>Recalculer</button></p>
            <div className="kpis"><div className="kpi"><b>{r.totals.parties}</b><span>parties</span></div><div className="kpi"><b>{r.totals.terminees}</b><span>terminées</span></div><div className="kpi"><b>{r.totals.abandonnees}</b><span>abandonnées</span></div><div className="kpi"><b>{r.totals.joueurs}</b><span>joueurs actifs</span></div><div className="kpi"><b>{r.errors}</b><span>erreurs</span></div></div>
            <div className="cols">
              <div><h3 className="sect">Les plus joués</h3>{r.top.length ? <Bars rows={r.top.map(g => [g.title, g.n])} /> : <p className="muted">Aucune partie.</p>}</div>
              <div><h3 className="sect">En progression / en recul</h3><ul className="small">{r.rising.map(g => <li key={g.title}>↗ {g.title} : {g.n} (avant {g.prev})</li>)}{r.falling.map(g => <li key={g.title}>↘ {g.title} : {g.n} (avant {g.prev})</li>)}{!r.rising.length && !r.falling.length && <li>Pas d'évolution notable.</li>}</ul></div>
            </div>
            {r.alerts.length > 0 && <ul className="alerts">{r.alerts.map((x, i) => <li key={i} className={x.level}>{x.text}</li>)}</ul>}
            {r.text ? <div className="ai-text">{r.text}</div> : <p className="small">{r.aiError || 'Synthèse IA indisponible (IA non configurée) : les chiffres ci-dessus restent exacts.'}</p>}
          </div>
        )}
      </section>
      <section className="card">
        <h2 className="h3">Demander à l'analyste IA</h2>
        <p className="muted">L'IA ne voit que des chiffres agrégés (aucune donnée personnelle). Elle cite les données utilisées, donne son niveau de confiance et dit quand il n'y a pas assez de données.</p>
        <form className="join" onSubmit={ask}><input className="field" maxLength={600} value={q} onChange={e => setQ(e.target.value)} placeholder="Ex : Pourquoi les joueurs quittent-ils certaines parties ?" aria-label="Ta question" /><button className="btn" disabled={busy || !q.trim()}>{busy ? 'Analyse…' : 'Demander'}</button></form>
        <div className="chips wrap" style={{ marginTop: 8 }}>{IDEAS.map(x => <button key={x} className="chip" onClick={() => setQ(x)}>{x}</button>)}</div>
        {hist.map((h, i) => <div key={i} className="ai-qa"><p className="small">{fmt(h.at)}</p><b>{h.question}</b><div className="ai-text">{h.text}</div></div>)}
      </section>
    </div>
  );
}

/* ---------------- Modération : signalements, blocages, actions ---------------- */
export function Moderation({ onUser }) {
  const toast = useToast();
  const [d, setD] = useState(null);
  const [note, setNote] = useState({});
  const load = () => api('/admin/moderation').then(setD).catch(e => toast(e.message, false));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  async function act(id, action) {
    if (action === 'ban' && !confirm('Bannir ce compte ? Ses sessions seront coupées immédiatement.')) return;
    try { await api('/admin/reports/' + id, { action, note: note[id] || undefined }); toast(action === 'ban' ? 'Compte banni' : action === 'warn' ? 'Avertissement envoyé' : 'Signalement traité'); load(); }
    catch (x) { toast(x.message, false); }
  }
  if (!d) return <div className="skeleton" />;
  const open = d.reports.filter(r => r.status === 'open');
  const P = ({ u }) => <button className="link sm" onClick={() => onUser(u.id)}>@{u.pseudo}</button>;
  return (
    <div className="fade">
      <div className="kpis">
        <div className={'kpi' + (open.length ? ' warn' : '')}><b>{open.length}</b><span>signalements à traiter</span></div>
        <div className="kpi"><b>{d.reports.length}</b><span>signalements au total</span></div>
        <div className="kpi"><b>{d.blocks.length}</b><span>blocages</span></div>
        <div className="kpi"><b>{d.actions.length}</b><span>actions de modération</span></div>
      </div>
      <section className="card">
        <h2 className="h3">Signalements</h2>
        {!d.reports.length && <p className="muted">Aucun signalement.</p>}
        <ul className="mod-list">{d.reports.map(r => (
          <li key={r.id} className={r.status}>
            <div><b>@{r.from.pseudo}</b> a signalé <button className="link" onClick={() => onUser(r.to.id)}>@{r.to.pseudo}</button>{r.to.banned && <span className="badge ban">banni</span>} <span className="badge wait">{d.reasons[r.reason] || r.reason}</span>
              <small className="muted"> · {fmt(r.at)} · {r.to.total} signalement{r.to.total > 1 ? 's' : ''} au total sur ce joueur{r.gameId ? ` · partie ${r.gameId}` : ''}</small></div>
            {r.details && <p className="quote">« {r.details} »</p>}
            {r.status === 'open' ? (
              <div className="row">
                <input className="field sm" maxLength={300} placeholder="Note (facultatif, envoyée avec l'avertissement)" value={note[r.id] || ''} onChange={e => setNote(n => ({ ...n, [r.id]: e.target.value }))} />
                <button className="btn sm ghost" onClick={() => act(r.id, 'dismiss')}>Classer sans suite</button>
                <button className="btn sm ghost" onClick={() => act(r.id, 'resolve')}>Marquer traité</button>
                <button className="btn sm" onClick={() => act(r.id, 'warn')}>Avertir</button>
                {!r.to.banned && <button className="btn sm danger" onClick={() => act(r.id, 'ban')}>Bannir</button>}
              </div>
            ) : <small className="muted">{r.status === 'dismissed' ? 'Classé sans suite' : `Traité : ${r.action}`}{r.note ? ` · ${r.note}` : ''} · {fmt(r.resolvedAt)}</small>}
          </li>
        ))}</ul>
      </section>
      <div className="cols">
        <section className="card"><h2 className="h3">Les plus signalés</h2>{d.mostReported.length ? <ul className="small">{d.mostReported.map(x => <li key={x.id}><button className="link" onClick={() => onUser(x.id)}>@{x.pseudo}</button> : {x.n} signalement{x.n > 1 ? 's' : ''} par {x.people} personne{x.people > 1 ? 's' : ''}{x.banned ? ' · banni' : ''}</li>)}</ul> : <p className="muted">Personne.</p>}</section>
        <section className="card"><h2 className="h3">Les plus bloqués</h2>{d.mostBlocked.length ? <ul className="small">{d.mostBlocked.map(x => <li key={x.id}><button className="link" onClick={() => onUser(x.id)}>@{x.pseudo}</button> : bloqué par {x.n} personne{x.n > 1 ? 's' : ''}</li>)}</ul> : <p className="muted">Personne.</p>}</section>
      </div>
      <section className="card"><h2 className="h3">Qui a bloqué qui</h2>{d.blocks.length ? <ul className="small">{d.blocks.map((b, i) => <li key={i}><P u={b.by} /> a bloqué <P u={b.to} /> · {fmt(b.at)}</li>)}</ul> : <p className="muted">Aucun blocage.</p>}</section>
      <section className="card"><h2 className="h3">Historique des actions</h2>{d.actions.length ? <ul className="small">{d.actions.map((a, i) => <li key={i}>{fmt(a.at)} · {a.action} · @{a.pseudo}{a.reason ? ` · ${a.reason}` : ''}</li>)}</ul> : <p className="muted">Aucune action.</p>}</section>
    </div>
  );
}

/* ---------------- Éditeur de questions ---------------- */
export function ContentEditor() {
  const toast = useToast();
  const [d, setD] = useState(null);
  const [mode, setMode] = useState('who');
  const [f, setF] = useState({ q: '', o: ['', '', '', ''], ok: 0 });
  const [block, setBlock] = useState('');
  const load = () => api('/admin/content').then(setD).catch(e => toast(e.message, false));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return <div className="skeleton" />;
  const shape = d.shapes[mode];
  const nOpt = shape.o ? (Array.isArray(shape.o) ? shape.o[1] : shape.o) : 0;
  async function save(e) {
    e.preventDefault();
    try { await api('/admin/content', { mode, q: f.q, o: nOpt ? f.o.slice(0, nOpt).filter(x => x.trim()) : undefined, ok: shape.ok ? f.ok : undefined }); toast('Question ajoutée : elle sera tirée dans les prochaines parties.'); setF({ q: '', o: ['', '', '', ''], ok: 0 }); load(); }
    catch (x) { toast(x.message, false); }
  }
  const items = d.items.filter(x => x.mode === mode);
  return (
    <div className="fade">
      <section className="card">
        <h2 className="h3">Ajouter une question</h2>
        <p className="muted">Les questions ajoutées remplacent d'abord les questions retirées, puis environ une question sur trois dans les nouvelles parties du jeu choisi.</p>
        <div className="chips wrap">{Object.keys(d.shapes).map(m => <button key={m} className="chip" aria-pressed={mode === m} onClick={() => setMode(m)}>{MODE[m]?.t}</button>)}</div>
        <form onSubmit={save} style={{ marginTop: 12 }}>
          <label className="lbl" htmlFor="cq">Question</label>
          <input id="cq" className="field" maxLength={300} value={f.q} onChange={e => setF({ ...f, q: e.target.value })} />
          {nOpt > 0 && Array.from({ length: nOpt }, (_, i) => (
            <div key={i} className="join" style={{ marginTop: 8 }}>
              <input className="field" maxLength={80} placeholder={`Réponse ${i + 1}${Array.isArray(shape.o) && i >= shape.o[0] ? ' (facultative)' : ''}`} value={f.o[i]} onChange={e => { const o = f.o.slice(); o[i] = e.target.value; setF({ ...f, o }); }} />
              {shape.ok && <label className="check-row"><input type="radio" name="ok" checked={f.ok === i} onChange={() => setF({ ...f, ok: i })} /> bonne</label>}
            </div>
          ))}
          <button className="btn" style={{ marginTop: 12 }} disabled={f.q.trim().length < 5}>Ajouter</button>
        </form>
      </section>
      <section className="card">
        <h2 className="h3">Questions ajoutées · {MODE[mode]?.t} ({items.length})</h2>
        {!items.length && <p className="muted">Aucune pour ce jeu.</p>}
        <ul className="mod-list">{items.map(x => (
          <li key={x.id} className={x.active ? '' : 'dismissed'}><div><b>{x.q}</b>{x.o && <small className="muted"> · {x.o.map((o, i) => (x.ok === i ? `✓ ${o}` : o)).join(' / ')}</small>}</div>
            <div className="row"><button className="btn sm ghost" onClick={async () => { await api(`/admin/content/${x.id}/${x.active ? 'off' : 'on'}`, {}); load(); }}>{x.active ? 'Désactiver' : 'Réactiver'}</button><button className="btn sm ghost" onClick={async () => { if (confirm('Supprimer cette question ?')) { await api(`/admin/content/${x.id}/delete`, {}); load(); } }}>Supprimer</button></div></li>
        ))}</ul>
      </section>
      <section className="card">
        <h2 className="h3">Retirer une question générée</h2>
        <p className="muted">Colle le texte exact d'une question vue dans une partie : elle ne sera plus jamais tirée.</p>
        <form className="join" onSubmit={async e => { e.preventDefault(); if (!block.trim()) return; await api('/admin/content/block', { q: block.trim(), mode }); setBlock(''); load(); toast('Question retirée'); }}><input className="field" maxLength={300} value={block} onChange={e => setBlock(e.target.value)} placeholder="Texte de la question" /><button className="btn">Retirer</button></form>
        {d.blocked.length > 0 && <ul className="small" style={{ marginTop: 10 }}>{d.blocked.map(x => <li key={x.k}>{x.q} · <button className="link sm" onClick={async () => { await api('/admin/content/block', { q: x.q, unblock: true }); load(); }}>Remettre</button></li>)}</ul>}
      </section>
    </div>
  );
}

/* ---------------- Dossier d'un joueur ---------------- */
export function Dossier({ id }) {
  const toast = useToast();
  const [d, setD] = useState(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [answers, setAnswers] = useState([]);
  useEffect(() => { api(`/admin/users/${id}/dossier`).then(setD).catch(e => toast(e.message, false)); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return <div className="skeleton" />;
  const b = d.behavior, s = d.safety;
  async function ask(e) {
    e.preventDefault(); setBusy(true);
    try { const r = await api(`/admin/users/${id}/ai`, { question: q.trim() }); setAnswers(a => [{ q: q.trim(), ...r }, ...a]); setQ(''); }
    catch (x) { toast(x.message, false); }
    setBusy(false);
  }
  const bySec = d.profile ? Object.entries(SECTIONS).map(([k, l]) => [l, Object.entries(d.profile.answers).filter(([key, a]) => profileQ(key)?.section === k && a.value != null)]).filter(([, l]) => l.length) : [];
  return (
    <div className="dossier">
      <section className="card">
        <h2 className="h3">Dossier · comportement de jeu</h2>
        <p className="small">Données observées dans les parties (toujours disponibles pour l'administration). Sexe : {GENDERS[d.user.gender] || 'non précisé'} · dernière présence {fmt(d.user.seenAt)}.</p>
        <div className="kpis">
          <div className="kpi"><b>{b.started}</b><span>parties commencées</span></div>
          <div className="kpi"><b>{b.completed}</b><span>terminées</span></div>
          <div className="kpi"><b>{b.abandoned}</b><span>abandonnées</span></div>
          <div className="kpi"><b>{b.d7} · {b.d30}</b><span>parties 7 j · 30 j</span></div>
          <div className="kpi"><b>{b.days}</b><span>jours actifs · série max {b.streak}</span></div>
          <div className="kpi"><b>{b.partners}</b><span>partenaires différents</span></div>
          <div className="kpi"><b>Niv. {d.level.level}</b><span>{d.level.name} · {d.trophies.length} trophées</span></div>
        </div>
        {b.byMode.length > 0 && <Bars rows={b.byMode.filter(x => MODE[x.mode]).slice(0, 8).map(x => [MODE[x.mode].t, x.n, `(${x.done} finies)`])} />}
        {b.feedback.length > 0 && <><h3 className="sect">Ses avis</h3><ul className="small">{b.feedback.map((f, i) => <li key={i}>{f.liked ? '👍' : '👎'} {MODE[f.mode]?.t}{f.comment ? ` · « ${f.comment} »` : ''} · {fmt(f.at)}</li>)}</ul></>}
      </section>
      <section className="card">
        <h2 className="h3">Profil déclaré</h2>
        {!d.profile ? <p className="muted">{d.user.prenom} n'a pas autorisé l'équipe à consulter son profil déclaré. Seules ses statistiques de jeu sont visibles, et l'IA ne peut pas faire de portrait.</p> : (
          <>
            <p className="small">Uniquement ce que {d.user.prenom} a choisi de partager · complété à {d.profile.completion.pct} %.</p>
            {bySec.length ? bySec.map(([l, list]) => <div key={l}><h3 className="sect">{l}</h3><ul className="small">{list.map(([k, a]) => <li key={k}>{profileQ(k)?.q} → <b>{a.value}</b> <span className="muted">({new Date(a.at).toLocaleDateString('fr-FR')})</span></li>)}</ul></div>) : <p className="muted">Aucune réponse pour l'instant.</p>}
            {d.profile.history.length > 0 && <details><summary className="small">Évolution des réponses ({d.profile.history.length})</summary><ul className="small">{d.profile.history.map((h, i) => <li key={i}>{fmt(h.at)} · {profileQ(h.key)?.q} → {h.value}</li>)}</ul></details>}
            <h3 className="sect">Assistant IA</h3>
            <p className="small">L'IA s'appuie seulement sur ces déclarations et ces statistiques, cite ses sources et dit quand elle ne sait pas. Chaque question est enregistrée dans le journal d'accès.</p>
            <form className="join" onSubmit={ask}><input className="field" maxLength={400} value={q} onChange={e => setQ(e.target.value)} placeholder="Ex : Résume ce joueur. Quels jeux lui proposer ?" /><button className="btn" disabled={busy || !q.trim()}>{busy ? '…' : 'Demander'}</button></form>
            <div className="chips wrap" style={{ marginTop: 8 }}>{['Résume-moi cette personne.', 'Qu\'est-ce qu\'elle aime ?', 'Quelles informations restent inconnues ?', 'Quels jeux pourrait-on lui proposer ?', 'Qu\'est-ce qui a changé dans son profil ?'].map(x => <button key={x} className="chip" onClick={() => setQ(x)}>{x}</button>)}</div>
            {answers.map((a, i) => <div key={i} className="ai-qa"><b>{a.q}</b><div className="ai-text">{a.text}</div><small className="muted">Sources : {a.sources.declared} réponse{a.sources.declared > 1 ? 's' : ''} déclarée{a.sources.declared > 1 ? 's' : ''}, {a.sources.games} partie{a.sources.games > 1 ? 's' : ''}.</small></div>)}
          </>
        )}
      </section>
      <section className="card">
        <h2 className="h3">Sécurité</h2>
        <div className="cols small">
          <div><h3 className="sect">Signalé ({s.reportsAbout.length})</h3>{s.reportsAbout.length ? <ul>{s.reportsAbout.map(r => <li key={r.id}>par @{r.from} · {REPORT_REASONS[r.reason]} · {r.status === 'open' ? 'à traiter' : r.status === 'dismissed' ? 'classé' : 'traité'} · {fmt(r.at)}{r.details ? ` · « ${r.details} »` : ''}</li>)}</ul> : <p className="muted">Jamais.</p>}</div>
          <div><h3 className="sect">A signalé ({s.reportsBy.length})</h3>{s.reportsBy.length ? <ul>{s.reportsBy.map((r, i) => <li key={i}>@{r.to} · {REPORT_REASONS[r.reason]} · {fmt(r.at)}</li>)}</ul> : <p className="muted">Personne.</p>}</div>
          <div><h3 className="sect">Bloqué par ({s.blockedBy.length})</h3>{s.blockedBy.length ? <ul>{s.blockedBy.map((x, i) => <li key={i}>@{x.pseudo} · {fmt(x.at)}</li>)}</ul> : <p className="muted">Personne.</p>}</div>
          <div><h3 className="sect">A bloqué ({s.blocking.length})</h3>{s.blocking.length ? <ul>{s.blocking.map((x, i) => <li key={i}>@{x.pseudo} · {fmt(x.at)}</li>)}</ul> : <p className="muted">Personne.</p>}</div>
        </div>
        {s.mods.length > 0 && <p className="small">Sanctions : {s.mods.map(m => `${m.action} (${fmt(m.at)})`).join(', ')}{d.user.warnedAt ? ` · dernier avertissement ${fmt(d.user.warnedAt)}` : ''}</p>}
        <p className="small muted">Consultations de ce dossier : {d.access.map(a => `${a.what} (${fmt(a.at)})`).join(' · ')}</p>
      </section>
    </div>
  );
}
export { Avatar, Icon };

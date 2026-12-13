import { useEffect, useMemo, useState } from 'react';
import { MODE, itemOf } from '../../shared/content.js';
import { profileQ, SECTIONS, GENDERS, REPORT_REASONS } from '../../shared/profile.js';
import { api, Icon, Avatar, GameIcon, artOf, useToast } from '../lib.jsx';
import { Photo } from '../components/Photo.jsx';

/* Centre d'intelligence de l'administration. Tous les chiffres viennent de la base (parties, joueurs,
   événements, avis) ; quand il n'y a pas assez de données, l'écran le dit au lieu d'estimer. */
const pct = x => (x == null ? '—' : Math.round(100 * x) + ' %');
const dur = ms => (ms == null ? '—' : ms < 60000 ? Math.round(ms / 1000) + ' s' : Math.round(ms / 60000) + ' min');
const fmt = t => (t ? new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
const evo = g => (g.prev == null ? '' : g.prev === 0 ? (g.created ? 'nouveau' : '—') : (g.created >= g.prev ? '+' : '') + Math.round(100 * (g.created - g.prev) / g.prev) + ' %');
const Mini = ({ mode }) => <span className="mini-ic" style={{ background: artOf(mode) }}><GameIcon mode={mode} /></span>;

// texte du moteur intégré : titres en gras, puces et étapes numérotées mises en forme
function Rich({ text }) {
  const lines = String(text || '').split('\n');
  return (
    <div className="ai-text rich">{lines.map((l, i) => {
      const next = lines[i + 1] || '';
      if (!l.trim()) return <div key={i} className="gap" />;
      if (/^• /.test(l)) return <p key={i} className="li">{l.slice(2)}</p>;
      if (/^\d+\. /.test(l)) return <p key={i} className="num"><b>{l}</b></p>;
      if (/^ {3}/.test(l)) return <p key={i} className="sub">{l.trim()}</p>;
      if (i === 0 && l.length < 80) return <h4 key={i}>{l}</h4>;
      if (l.length < 70 && !/[.?!»]$/.test(l) && (/^(• |\d+\. )/.test(next) || !next.trim() === false)) return <h5 key={i}>{l}</h5>;
      return <p key={i}>{l}</p>;
    })}</div>
  );
}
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
      <Briefing />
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
      <section className="card">
        <h2 className="h3">Résultats · {a.label}</h2>
        <div className="cols">
          <div><h3 className="sect">Qui gagne le plus</h3>{d.results.top.length ? <ul className="wl-list">{d.results.top.map((x, i) => <li key={x.id}><span>{i === 0 ? '🏆 ' : `${i + 1}. `}<button className="link" onClick={() => onUser(x.id)}>{x.prenom} @{x.pseudo}</button></span><span><b className="w">{x.win} V</b> · <b className="l">{x.loss} D</b></span></li>)}</ul> : <p className="muted">Aucun résultat sur la période.</p>}</div>
          <div><h3 className="sect">Manches et parties décidées par jeu</h3>{d.results.byMode.length ? <Bars rows={d.results.byMode.map(x => [x.title, x.n, x.draws ? `(${x.draws} nuls)` : ''])} /> : <p className="muted">Aucune.</p>}</div>
        </div>
        {d.results.recent.length > 0 && <><h3 className="sect">Derniers vainqueurs</h3><ul className="small">{d.results.recent.map((x, i) => <li key={i}>{fmt(x.at)} · {x.title}{x.round ? ` · manche ${x.round}` : ''} · {x.draw ? 'égalité' : `🏆 @${x.winner} contre @${x.loser}`}</li>)}</ul></>}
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
        <div className="kpi"><b>{s.brain30d} analyses</b><span>IA intégrée · 30 j · aucun service extérieur</span></div>
        <div className={'kpi' + (s.clientErrors24h ? ' warn' : '')}><b>{s.clientErrors24h}</b><span>erreurs navigateur 24 h</span></div>
        <div className="kpi"><b>≈ {s.polls24h}</b><span>lectures de suivi 24 h{s.polledGames24h ? ` · ≈ ${Math.round(s.polls24h / Math.max(1, s.polledGames24h))} par partie` : ''}{s.polls24h ? ` · ${Math.round(100 * s.pollSame24h * 50 / s.polls24h)} % légères` : ''}</span></div>
      </div>
      {s.recentErrors?.length > 0 && <details className="err-log"><summary>Dernières erreurs ({s.recentErrors.length})</summary><ul className="admin-log">{s.recentErrors.map((e, i) => <li key={i}><b>{e.side}</b><span className="av-val"><span>{e.msg}</span><span><small>où</small> {e.where}</span><span><small>le</small> {fmt(e.at)}</span></span></li>)}</ul></details>}
    </section>
  );
}

/* Briefing automatique : l'IA résume seule la journée (calculé à la première ouverture du jour, puis chaque matin) */
function Briefing() {
  const [r, setR] = useState(null);
  useEffect(() => { api('/admin/reports/daily').then(d => setR(d.report)).catch(() => setR(false)); }, []);
  if (r === null) return <div className="skeleton short" />;
  if (!r) return null;
  return (
    <section className="card briefing">
      <div className="card-head"><h2 className="h3">✨ Briefing du jour · {r.key}</h2><span className="small">{fmt(r.at)}</span></div>
      {r.text ? <Rich text={r.text} /> : <p className="small">{r.totals.parties} parties, {r.totals.terminees} terminées, {r.totals.joueurs} joueurs actifs.</p>}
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
            {r.text && <Rich text={r.text} />}
          </div>
        )}
      </section>
      <section className="card">
        <h2 className="h3">Demander à l'analyste IA</h2>
        <p className="muted">L'IA ne voit que des chiffres agrégés (aucune donnée personnelle). Elle cite les données utilisées, donne son niveau de confiance et dit quand il n'y a pas assez de données.</p>
        <form className="join" onSubmit={ask}><input className="field" maxLength={600} value={q} onChange={e => setQ(e.target.value)} placeholder="Ex : Pourquoi les joueurs quittent-ils certaines parties ?" aria-label="Ta question" /><button className="btn" disabled={busy || !q.trim()}>{busy ? 'Analyse…' : 'Demander'}</button></form>
        <div className="chips wrap" style={{ marginTop: 8 }}>{IDEAS.map(x => <button key={x} className="chip" onClick={() => setQ(x)}>{x}</button>)}</div>
        {hist.map((h, i) => <div key={i} className="ai-qa"><p className="small">{fmt(h.at)}</p><b>{h.question}</b><Rich text={h.text} /></div>)}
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
        <h2 className="h3">Signaux des joueurs</h2>
        <p className="muted">Questions marquées « Cette question me gêne » (anonyme) et questions le plus souvent passées. Retire celles qui posent problème : elles ne seront plus tirées.</p>
        <div className="cols">
          {[['uneasy', 'Me gêne', 'signalement'], ['passes', 'Passées', 'fois']].map(([k, t, u]) => (
            <div key={k}><h3 className="sect">{t} ({d[k].length})</h3>
              {d[k].length ? <ul className="wl-list">{d[k].map(x => <li key={x.k} className={x.blocked ? 'dismissed' : ''}><span>{x.q} <small className="muted">· {MODE[x.mode]?.t || x.mode} · {x.n} {u}{x.n > 1 ? 's' : ''}</small></span>{x.blocked ? <small className="muted">retirée</small> : <button className="btn sm ghost" onClick={async () => { await api('/admin/content/block', { q: x.q, mode: x.mode }); load(); toast('Question retirée'); }}>Retirer</button>}</li>)}</ul> : <p className="small muted">Rien pour l'instant.</p>}
            </div>
          ))}
        </div>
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

// portrait et idées de connexion : générés automatiquement une fois par jour, gardés, régénérables
function AutoAi({ id, kind, title, manual }) {
  const [d, setD] = useState(manual ? undefined : null);
  const [err, setErr] = useState('');
  const load = force => { setD(null); setErr(''); api(`/admin/users/${id}/${kind}${force ? '?force=1' : ''}`).then(setD).catch(e => { setErr(e.message); setD(false); }); };
  useEffect(() => { if (!manual) load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="ai-auto">
      <div className="card-head"><h3 className="sect">{title}</h3>{d !== undefined && d !== null && <button className="link sm" onClick={() => load(true)}>Régénérer</button>}</div>
      {d === undefined ? <button className="btn sm" onClick={() => load()}>Proposer des idées</button> : d === null ? <div className="skeleton short" /> : d === false ? <p className="small">{err}</p> : <><Rich text={d.text} /><small className="muted">Sources : {d.sources.declared} réponse(s) déclarée(s), {d.sources.games} partie(s){d.at ? ` · ${fmt(d.at)}` : ''}.</small></>}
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
        {d.results && (d.results.total.win + d.results.total.loss + d.results.total.draw > 0) && <p className="small">Résultats : <b className="w">{d.results.total.win} victoires</b> · <b className="l">{d.results.total.loss} défaites</b> · {d.results.total.draw} égalités{d.results.byMode.length ? ` · ${d.results.byMode.slice(0, 4).map(x => `${MODE[x.mode]?.t} ${x.win}-${x.loss}`).join(', ')}` : ''}</p>}
        {b.feedback.length > 0 && <><h3 className="sect">Ses avis</h3><ul className="small">{b.feedback.map((f, i) => <li key={i}>{f.liked ? '👍' : '👎'} {MODE[f.mode]?.t}{f.comment ? ` · « ${f.comment} »` : ''} · {fmt(f.at)}</li>)}</ul></>}
      </section>
      <section className="card">
        <h2 className="h3">Profil déclaré</h2>
        {(
          <>
            <p className="small">Uniquement ce que {d.user.prenom} a choisi de partager · complété à {d.profile.completion.pct} %.</p>
            {bySec.length ? bySec.map(([l, list]) => <div key={l}><h3 className="sect">{l}</h3><ul className="small">{list.map(([k, a]) => <li key={k}>{profileQ(k)?.q} → <b>{a.value}</b> <span className="muted">({new Date(a.at).toLocaleDateString('fr-FR')})</span></li>)}</ul></div>) : <p className="muted">Aucune réponse pour l'instant.</p>}
            {d.profile.history.length > 0 && <details><summary className="small">Évolution des réponses ({d.profile.history.length})</summary><ul className="small">{d.profile.history.map((h, i) => <li key={i}>{fmt(h.at)} · {profileQ(h.key)?.q} → {h.value}</li>)}</ul></details>}
            <AutoAi id={id} kind="summary" title="Portrait" />
            <AutoAi id={id} kind="connect" title="Créer une connexion authentique" manual />
            <h3 className="sect">Assistant IA</h3>
            <p className="small">L'IA s'appuie seulement sur ces déclarations et ces statistiques, cite ses sources et dit quand elle ne sait pas. Chaque question est enregistrée dans le journal d'accès.</p>
            <form className="join" onSubmit={ask}><input className="field" maxLength={400} value={q} onChange={e => setQ(e.target.value)} placeholder="Ex : Résume ce joueur. Quels jeux lui proposer ?" /><button className="btn" disabled={busy || !q.trim()}>{busy ? '…' : 'Demander'}</button></form>
            <div className="chips wrap" style={{ marginTop: 8 }}>{['Résume-moi cette personne.', 'Qu\'est-ce qu\'elle aime ?', 'Quelles informations restent inconnues ?', 'Quels jeux pourrait-on lui proposer ?', 'Qu\'est-ce qui a changé dans son profil ?'].map(x => <button key={x} className="chip" onClick={() => setQ(x)}>{x}</button>)}</div>
            {answers.map((a, i) => <div key={i} className="ai-qa"><b>{a.q}</b><Rich text={a.text} /><small className="muted">Sources : {a.sources.declared} réponse{a.sources.declared > 1 ? 's' : ''} déclarée{a.sources.declared > 1 ? 's' : ''}, {a.sources.games} partie{a.sources.games > 1 ? 's' : ''}.</small></div>)}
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

/* ---------------- Tout le contenu d'une partie pour l'administration ----------------
   Moteur en direct : chaque manche, chaque étape, chaque message, chaque photo. Plateaux : chaque manche et l'état. */
const KEYS = { c: 'choix', predict: 'prédit', c2: 'nouvelle réaction', text: 'réponse écrite', prompt: 'défi écrit', caption: 'légende', pass: 'a passé', ok: 'verdict', emoji: 'réaction', verdict: 'verdict', own: 'sa réponse', guess: 'pense que l\'autre a écrit', truth: 'vraie réponse', bluff: 'bluff', claim: 'annonce', pick: 'choix', v: 'chiffre secret', g: 'essai', vote: 'vote', side: 'camp défendu', by: 'convaincu(e) par', stars: 'étoiles', same: 'c\'est pareil', rally: 'se rallie', veto: 'veto', go: 'ouvre la porte', heat: 'effet', card: 'carte', forbidden: 'carte interdite', trend: 'tendance', none: 'pas de relance', bet: 'pari', hint: 'indice', ms: null, choice: 'choix', value: 'valeur' };
// valeurs brutes enregistrées par les jeux, traduites pour l'admin
const WORDS = { wheel: 'la roue', verite: 'Vérité', action: 'Action', duel: 'Duel', done: 'je l\'ai déjà fait', never: 'jamais', right: 'juste', wrong: 'faux', yes: 'exact', close: 'presque', no: 'raté', red: 'Red flag', green: 'Green flag', depends: 'ça dépend', compliment: 'Compliment', confidence: 'Confidence' };
const HEATS = ['Ça me fait sourire', 'Ça me fait rougir', 'Ça me trouble'], WYL = ['Sans hésiter', 'Oui, avec des conditions', 'Il faudrait en parler', 'Honnêtement, non'];
function itemFor(g, st, r) {
  const it = (g.qs || []).length ? itemOf(g, st.plan ? st.plan[r] : r) : null;
  const base = typeof it === 'object' && it ? it : { q: typeof it === 'string' ? it : '' };
  if (base.tiers && st.roundTier) return { ...base, ...(base.tiers[st.roundTier[r] ?? 0] || {}) };
  return base;
}
function roundTitle(g, st, r, it) {
  if (st.tv?.[r]) { const tv = st.tv[r]; return `${tv.card || (tv.duel ? 'Duel' : tv.kind === 'action' ? 'Action' : 'Vérité')}${tv.spun ? ' (roue)' : ''} : ${tv.prompt || '…'}`; }
  if (st.fl?.[r]) return `${st.fl[r].mission ? 'Mission' : 'Question'} : ${st.fl[r].q}`;
  if (st.asks?.[r]) return `${st.asks[r].forbidden ? 'Carte interdite' : st.asks[r].theme} : ${st.asks[r].q}`;
  return it.q || (g.mode === 'rps' ? `Coup ${r + 1}` : `Manche ${r + 1}`);
}
function Val({ v, it, g, name, step }) {
  const label = k => (k === 'text' && ['truth', 'avhot'].includes(g.mode) && step === 1 ? 'défi écrit' : KEYS[k] || k);
  if (v == null || typeof v !== 'object') return <span>{String(v)}</span>;
  const opt = (k, x) => (k === 'heat' ? HEATS[x] : g.mode === 'wyl' && ['c', 'predict', 'c2'].includes(k) ? WYL[x] : g.mode === 'rps' && k === 'c' ? ['Pierre', 'Feuille', 'Ciseaux'][x] : it.o && Number.isInteger(x) && ['c', 'predict', 'c2', 'veto', 'card'].includes(k) ? it.o[x] ?? x : x);
  const parts = Object.entries(v).filter(([k, x]) => KEYS[k] !== null && x !== false && x != null && k !== 'media');
  return (
    <span className="av-val">
      {v.media && <Photo mid={v.media} caption={v.caption} own name="photo" />}
      {parts.filter(([k]) => k !== 'caption').map(([k, x]) => <span key={k}><small>{label(k)}</small> {k === 'by' && Array.isArray(x) ? x.map(name).join(', ') || '—' : k === 'stars' && typeof x === 'object' ? Object.entries(x).map(([u, n]) => `${name(u)} ${'★'.repeat(n)}`).join(', ')         : typeof x === 'object' ? JSON.stringify(x) : x === true ? (['ok', 'verdict'].includes(k) ? 'validé ✓' : 'oui') : WORDS[x] || String(opt(k, x))}</span>)}
    </span>
  );
}
export function AdminGameState({ x }) {
  const g = x.g, st = g.state, name = uid => x.pl.find(p => p.id === uid)?.name || (uid ? '…' : '—');
  if (!st) return null;
  if (st.engine === 'live') {
    const byRound = {};
    for (const [k, v] of Object.entries(st.ans || {})) {
      const m = k.match(/^(\d+)(?:~(\d+))?:(.+)$/); if (!m) continue;
      (byRound[m[1]] ??= []).push({ step: Number(m[2] || 0), uid: m[3], v });
    }
    const rounds = [...new Set([...Object.keys(byRound).map(Number), ...(st.results || []).map(r => r.r)])].sort((a, b) => a - b);
    return (
      <>
        <h3 className="sect">Toute la partie, manche par manche ({rounds.length})</h3>
        <p className="small">Phase actuelle : {st.phase} · manche {st.round + 1} / {st.n} · rythme {st.rhythm === 'live' ? 'en direct' : 'à son rythme'}{st.levels ? ` · limites : ${Object.entries(st.levels).map(([u, l]) => `${name(u)} ${['doux', 'intime', 'audacieux'][l]}`).join(', ')}` : ''}</p>
        <div className="rows">{rounds.map(r => {
          const it = itemFor(g, st, r), res = (st.results || []).find(y => y.r === r);
          const ans = (byRound[r] || []).sort((a, b) => a.step - b.step);
          return (
            <details key={r} className="gi qa" open>
              <summary><b><span className="qn">{r + 1}</span>{roundTitle(g, st, r, it)}</b><span className="small">{res ? Object.entries(res.per || {}).map(([u, p]) => `${name(u)} ${p >= 0 ? '+' : ''}${p}`).join(' · ') || `${res.points ?? 0} pts` : 'en cours'}</span></summary>
              <ul className="admin-log">
                {ans.map((a, k) => <li key={k}><b>{name(a.uid)}</b>{a.step ? <small> · étape {a.step + 1}</small> : null}<Val v={a.v} it={it} g={g} name={name} step={a.step} /></li>)}
                {Object.entries(st.says || {}).filter(([k]) => k.startsWith(r + ':')).map(([k, t]) => <li key={k}><b>{name(k.split(':')[1])}</b><span className="av-val"><span><small>message</small> {t}</span></span></li>)}
                {Object.entries(st.reactions || {}).filter(([k]) => k.startsWith(r + ':')).map(([k, e]) => <li key={k}><b>{name(k.split(':')[1])}</b><span className="av-val"><span><small>réaction</small> {e}</span></span></li>)}
                {!ans.length && <li className="small muted">Aucune réponse.</li>}
                {res?.done && Object.entries(res.done).map(([d, x]) => {
                  const kind = res.tv?.kind === 'action' && !res.tv?.card ? 'photo' : 'réponse';
                  return <li key={'out' + d} className={'round-out ' + (!x.answer ? 'ko' : x.answer.pass ? '' : x.ok ? 'ok' : 'ko')}><b>{name(d)}</b><span>{!x.answer ? `⏱ n'a pas envoyé de ${kind} à temps : rien n'a été partagé pour ce défi` : x.answer.pass ? 'a passé ce défi (aucune ' + kind + ' envoyée)' : x.ok ? `défi validé ✓${x.answer.media ? ' · photo envoyée' : ''}` : `défi non validé${x.answer.media ? ' · photo envoyée' : ''}`}</span></li>;
                })}
                {res && !res.done && st.players.filter(pid => !ans.some(a => a.uid === pid)).map(pid => <li key={'none' + pid} className="round-out"><b>{name(pid)}</b><span>⏱ aucune réponse pendant cette manche</span></li>)}
              </ul>
            </details>
          );
        })}</div>
      </>
    );
  }
  // plateaux : manches, état et mot secret
  return (
    <>
      <h3 className="sect">Plateau</h3>
      <div className="card small">
        <p>Score actuel : {x.pl.map((p, k) => `${p.name} ${st.scores?.[k] ?? 0}`).join(' · ')} · manche {st.round}{st.variant === 'chaos' ? ' · variante Chaos' : ''}{st.timer ? ' · chrono 15 s' : ''}{st.matches ? ` · matchs gagnés ${x.pl.map((p, k) => `${p.name} ${st.matches[k]}`).join(', ')}` : ''}</p>
        {g.mode === 'hang' && <p>Mot secret : <b>{g.secret || 'pas encore choisi'}</b>{st.cat ? ` · catégorie ${st.cat}` : ''} · lettres proposées : {(st.guessed || []).join(' ') || 'aucune'} · erreurs {st.wrong}</p>}
        {st.goals && <p>Objectifs secrets : {x.pl.map((p, k) => `${p.name} « ${st.goals[k]} »${st.got?.[k] ? ' ✓' : ''}`).join(' · ')}</p>}
        {(st.history || []).length > 0 && <ol className="admin-log">{st.history.map((h, k) => <li key={k}><b>Manche {h.round}{h.match > 1 ? ` (match ${h.match})` : ''}</b><span className="av-val"><span>{h.winner === 'draw' ? 'Égalité' : `🏆 ${name(x.pl[h.winner]?.id)}`}</span>{h.points != null && <span><small>points</small> {h.points}</span>}{h.matchWon != null && <span><small>match pour</small> {name(x.pl[h.matchWon]?.id)}</span>}</span></li>)}</ol>}
      </div>
    </>
  );
}

/* ---------------- Prévisions : activité à venir avec fourchette, risque d'abandon, joueurs qui décrochent ---------------- */
const pc = x => (x == null ? '—' : Math.round(100 * x) + ' %');
const dshort = s => new Date(s + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' });
export function Forecast({ onUser }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { api('/admin/forecast').then(setD).catch(e => setErr(e.message)); }, []);
  if (err) return <p className="card">{err}</p>;
  if (!d) return <div className="skeleton" />;
  const all = [...d.history.map(h => ({ ...h, past: true })), ...d.days.map(x => ({ day: x.day, n: x.mean ?? 0, low: x.low, high: x.high }))];
  const m = Math.max(1, ...all.map(x => x.high ?? x.n));
  return (
    <div className="intel">
      <section className="card">
        <div className="card-head"><h2 className="h3">Parties créées : 4 dernières semaines et 7 prochains jours</h2></div>
        {d.enough && d.week ? <p className="fc-sum">Semaine prochaine : environ <b>{d.week.mean}</b> parties <span className="muted">(entre {d.week.low} et {d.week.high})</span> · tendance <b>{d.trend.label}</b>{d.trend.change != null && d.trend.prev >= 5 ? ` (${d.trend.change > 0 ? '+' : ''}${Math.round(100 * d.trend.change)} % sur 14 jours)` : ''}</p>
          : <p className="fc-sum muted">Données insuffisantes pour prévoir : il faut au moins 14 jours d'activité (actuellement {d.age}). Les barres hachurées s'afficheront ensuite.</p>}
        <div className="fc-chart" role="img" aria-label="Parties par jour et prévision">
          {all.map((x, i) => (
            <span key={x.day} className={(x.past ? '' : 'fut') + (i === d.history.length ? ' fc-start' : '')} title={x.past ? `${x.day} : ${x.n}` : `${x.day} : ${x.n} prévu (${x.low ?? '?'} à ${x.high ?? '?'})`}>
              {!x.past && x.high != null && <em style={{ bottom: (100 * (x.low || 0) / m) + '%', height: (100 * ((x.high || 0) - (x.low || 0)) / m) + '%' }} />}
              <i style={{ height: (100 * x.n / m) + '%' }} />
              {(x.past ? i % 7 === 6 : i === all.length - 1) && <small>{i === d.history.length - 1 ? 'aujourd\'hui' : dshort(x.day)}</small>}
            </span>))}
        </div>
        <p className="small muted">{d.method}</p>
      </section>
      <div className="cols">
        <section className="card">
          <h2 className="h3">Risque d'abandon par jeu</h2>
          <p className="small muted">90 derniers jours, jeux commencés au moins 3 fois. « Élevé » seulement si même l'estimation basse dépasse 30 %.</p>
          {d.risk.length ? <ul className="fc-risk">{d.risk.map(r => (
            <li key={r.mode}><span><b>{r.title}</b><small className="muted"> {r.abandoned}/{r.started}</small></span>
              <span className="fc-ci" title={`entre ${pc(r.lo)} et ${pc(r.hi)}`}><i style={{ left: 100 * r.lo + '%', width: 100 * (r.hi - r.lo) + '%' }} /><b style={{ left: 100 * r.rate + '%' }} /></span>
              <span className={'fc-lvl ' + (r.level === 'élevé' ? 'ko' : r.level === 'faible' ? 'ok' : '')}>{pc(r.rate)} · {r.level}</span></li>))}</ul>
            : <p className="muted">Pas encore assez de parties commencées.</p>}
        </section>
        <section className="card">
          <h2 className="h3">Joueurs qui décrochent ({d.drifting.length})</h2>
          <p className="small muted">Ont joué entre 8 et 28 jours, plus rien depuis 7 jours.</p>
          {d.drifting.length ? <ul className="wl-list">{d.drifting.map(x => <li key={x.id}><button className="link" onClick={() => onUser(x.id)}>{x.prenom} @{x.pseudo}</button><small className="muted">dernière partie le {fmt(x.last)}</small></li>)}</ul> : <p className="muted">Personne pour l'instant.</p>}
        </section>
      </div>
    </div>
  );
}

/* ---------------- Laboratoire d'expériences (tests A/B) ---------------- */
export function Lab() {
  const toast = useToast();
  const [d, setD] = useState(null);
  const [f, setF] = useState({ name: '', kind: 'home_title', b: '', metric: 'game_create' });
  const load = () => api('/admin/lab').then(setD).catch(e => toast(e.message, false));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return <div className="skeleton" />;
  const K = d.kinds[f.kind];
  async function create(e) { e.preventDefault(); try { await api('/admin/lab', f); setF({ ...f, name: '', b: '' }); load(); toast('Expérience lancée'); } catch (x) { toast(x.message, false); } }
  return (
    <div className="intel">
      <section className="card">
        <h2 className="h3">Nouvelle expérience</h2>
        <p className="muted">La moitié des joueurs voit la version A, l'autre la version B ; chacun garde toujours la même. On compare ensuite combien font l'action mesurée après l'avoir vue.</p>
        <form className="lab-form" onSubmit={create}>
          <label>Nom<input className="field" maxLength={80} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="Ex : titre plus direct" /></label>
          <label>Ce qui change<select className="field" value={f.kind} onChange={e => setF({ ...f, kind: e.target.value })}>{Object.entries(d.kinds).map(([k, v]) => <option key={k} value={k}>{v.t}</option>)}</select></label>
          <p className="small">A (actuel) : <b>{K.a}</b></p>
          {K.text ? <label>B<input className="field" maxLength={80} value={f.b} onChange={e => setF({ ...f, b: e.target.value })} placeholder="Nouvelle version" /></label> : <p className="small">B : <b>{K.b}</b></p>}
          <label>Mesure<select className="field" value={f.metric} onChange={e => setF({ ...f, metric: e.target.value })}>{Object.entries(d.metrics).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <button className="btn">Lancer</button>
        </form>
      </section>
      {d.experiments.map(x => (
        <section key={x.id} className="card lab-exp">
          <div className="card-head"><h2 className="h3">{x.name} <span className={'badge ' + (x.status === 'on' ? 'done' : '')}>{x.status === 'on' ? 'en cours' : 'terminée'}</span></h2><span className="small">{x.kindTitle} · {x.metricTitle}</span></div>
          <div className="lab-arms">{['A', 'B'].map(v => { const a = x[v]; return (
            <div key={v} className="lab-arm"><small>Version {v}</small><b>« {v === 'A' ? x.a : x.b} »</b>
              <span className="lab-rate">{pc(a.rate)}</span><small className="muted">{a.k} sur {a.n} joueur{a.n > 1 ? 's' : ''} · entre {pc(a.lo)} et {pc(a.hi)}</small></div>); })}</div>
          <p className={'lab-verdict' + (x.enough && x.p < 0.05 ? ' sig' : '')}>{x.verdict}</p>
          <div className="row">{x.status === 'on' && <button className="btn sm ghost" onClick={async () => { await api(`/admin/lab/${x.id}/stop`, {}); load(); }}>Arrêter</button>}<button className="btn sm ghost" onClick={async () => { if (confirm('Supprimer cette expérience ?')) { await api(`/admin/lab/${x.id}/delete`, {}); load(); } }}>Supprimer</button></div>
        </section>))}
      {!d.experiments.length && <p className="muted center">Aucune expérience pour l'instant.</p>}
    </div>
  );
}

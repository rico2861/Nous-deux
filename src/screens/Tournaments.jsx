import { useEffect, useState } from 'react';
import { Avatar, api, useToast, Icon } from '../lib.jsx';
import { GameArt, TrophyArt } from '../art.jsx';
import { useConfirm, EmptyState } from '../components/ui.jsx';

/* Nous Deux Tournament Arena — côté joueur : catalogue des tournois et page événement
   (compte à rebours, règles, répartition financière AVANT inscription, tableau des matchs, classement, mon match). */
const g = n => Number(n || 0).toLocaleString('fr-FR', { maximumFractionDigits: 2 });
const dt = t => new Date(t).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'America/Port-au-Prince' });
const ST = { PUBLISHED: ['Bientôt', 'soon'], REGISTRATION_OPEN: ['Inscriptions ouvertes', 'open'], REGISTRATION_CLOSED: ['Inscriptions closes', 'closed'], READY: ['Prêt à démarrer', 'closed'], LIVE: ['En direct', 'live'], COMPLETED: ['Terminé', 'done'], PAUSED: ['En pause', 'closed'], CANCELLED: ['Annulé', 'done'], DISPUTED: ['Résultats en vérification', 'closed'], REFUND_PENDING: ['Annulé · remboursement', 'done'], REFUNDED: ['Annulé · remboursé', 'done'] };
const roundName = (r, n) => (r === n ? 'Finale' : r === n - 1 ? 'Demi-finales' : r === n - 2 ? 'Quarts de finale' : `Tour ${r}`);

export default function Tournaments({ sub, me, onNav, onOpen }) {
  if (sub) return <Event slug={sub} me={me} onBack={() => onNav(null)} onOpen={onOpen} />;
  return <Catalog onPick={s => onNav(s)} />;
}

function Catalog({ onPick }) {
  const [d, setD] = useState(null);
  const [f, setF] = useState('now');
  useEffect(() => { api('/tournaments').then(setD).catch(() => setD({ tournaments: [] })); }, []);
  if (!d) return <div className="skeleton" />;
  const groups = { now: ['Inscriptions et à venir', t => ['PUBLISHED', 'REGISTRATION_OPEN'].includes(t.status)], live: ['En cours', t => ['REGISTRATION_CLOSED', 'READY', 'LIVE', 'PAUSED', 'DISPUTED'].includes(t.status)], done: ['Terminés', t => ['COMPLETED', 'CANCELLED', 'REFUNDED', 'REFUND_PENDING'].includes(t.status)], mine: ['Mes tournois', t => t.mine] };
  const list = d.tournaments.filter(groups[f][1]);
  return (
    <div className="tour">
      <section className="tr-hero">
        <div>
          <p className="eyebrow">Nous Deux Tournament Arena</p>
          <h1 className="h1">Tournois et championnats</h1>
          <p>Inscris-toi, joue tes matchs dans le délai et grimpe jusqu'à la finale. Les gains sont versés automatiquement sur le wallet des gagnants.</p>
          <div className="tr-kpis">
            <span><b>{d.tournaments.filter(groups.now[1]).length}</b><small>ouverts</small></span>
            <span><b>{d.tournaments.filter(groups.live[1]).length}</b><small>en cours</small></span>
            <span><b>{d.tournaments.filter(t => t.mine).length}</b><small>mes tournois</small></span>
          </div>
        </div>
        <TrophyArt size={150} mode="domino" />
      </section>
      <div className="chip-row">{Object.entries(groups).map(([k, [l, ok]]) => <button key={k} className={'chip' + (f === k ? ' on' : '')} onClick={() => setF(k)}>{l} · {d.tournaments.filter(ok).length}</button>)}</div>
      {list.length ? <div className="t-grid">{list.map(t => <Card key={t.id} t={t} onPick={onPick} />)}</div>
        : <div className="card"><EmptyState icon={Icon.trophy} title={f === 'mine' ? 'Aucune inscription' : 'Aucun tournoi ici'} text={f === 'mine' ? 'Tu n\'es inscrit(e) à aucun tournoi pour l\'instant.' : 'Aucun tournoi dans cette liste pour le moment. Les prochains seront annoncés ici et sur ton tableau de bord.'} /></div>}
    </div>
  );
}
function Card({ t, onPick }) {
  const [label, cls] = ST[t.status] || [t.status, 'soon'];
  return (
    <a className={'tr-card ' + cls} href={'/tournois/' + t.slug} onClick={e => { e.preventDefault(); onPick(t.slug); }}>
      <div className="tr-art"><GameArt mode={t.mode} /><span className={'t-st ' + cls}>{label}</span><span className="tr-trophy"><TrophyArt size={46} mode={t.mode} /></span></div>
      <div className="tr-body">
        <b>{t.name}</b>
        <small className="muted">{t.game} · {t.formatLabel}</small>
        <div className="tr-prize"><small>{t.prizeMode === 'cash' ? 'Récompense' : 'Récompense'}</small><b>{t.prizeMode === 'cash' ? `${g(t.finance.gross)} HTG` : 'Trophée'}</b></div>
        <div className="tr-bar" aria-label={`${t.registered} inscrits sur ${t.maxPlayers}`}><i style={{ width: `${Math.min(100, 100 * t.registered / Math.max(1, t.maxPlayers))}%` }} /></div>
        <div className="t-meta"><span><Icon.users />{t.registered}/{t.maxPlayers}</span><span><Icon.wallet />{t.entryFee ? `${g(t.entryFee)} HTG` : 'Gratuit'}</span><span><Icon.clock />{t.status === 'REGISTRATION_OPEN' ? `clôture ${dt(t.regCloseAt)}` : dt(t.startAt)}</span></div>
      </div>
    </a>
  );
}
function Countdown({ to, label }) {
  const [n, setN] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setN(Date.now()), 1000); return () => clearInterval(i); }, []);
  const s = Math.max(0, Math.floor((to - n) / 1000));
  const parts = [[Math.floor(s / 86400), 'j'], [Math.floor(s / 3600) % 24, 'h'], [Math.floor(s / 60) % 60, 'min'], [s % 60, 's']];
  return <div className="cd" role="timer" aria-label={label}><small>{label}</small><div>{parts.map(([v, u]) => <span key={u}><b>{String(v).padStart(2, '0')}</b><i>{u}</i></span>)}</div></div>;
}

function Event({ slug, me, onBack, onOpen }) {
  const ask = useConfirm();
  const toast = useToast();
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const invite = new URLSearchParams(location.search).get('invite');
  const load = () => api('/tournaments/' + slug + (invite ? '?invite=' + encodeURIComponent(invite) : '')).then(x => setD(x.tournament)).catch(e => setErr(e.message));
  useEffect(() => { load(); const i = setInterval(load, 15000); return () => clearInterval(i); }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <div className="card"><button className="back-link" onClick={onBack}><Icon.back />Tournois</button><p>{err}</p></div>;
  if (!d) return <div className="skeleton" />;
  const t = d, [label, cls] = ST[t.status] || [t.status, 'soon'];
  const act = async (a, body = {}) => { try { await api(`/tournaments/${t.id}/${a}`, { invite, ...body }); toast(a === 'register' ? 'Inscription confirmée' : a === 'unregister' ? 'Désinscription faite' : 'Demande envoyée'); load(); } catch (x) { toast(x.message, false); } };
  const rounds = [...new Set(t.matches.map(m => m.round))];
  const nameOf = id => t.participants.find(p => p.userId === id)?.prenom || '—';
  const fin = t.finance;
  return (
    <div className="tour">
      <button className="back-link" onClick={onBack}><Icon.back />Tournois</button>
      <section className={'card t-event ' + cls}>
        <div className="t-img big"><TrophyArt size={96} mode={t.mode} /></div>
        <div className="t-ev-body">
          <span className={'t-st ' + cls}>{label}</span>
          <h1 className="h2">{t.name}</h1>
          <p className="muted">{t.game} · {t.configLabel} · {t.formatLabel} · {t.visibility === 'private' ? 'Tournoi privé' : 'Tournoi public'}</p>
          {t.description && <p>{t.description}</p>}
          <div className="t-facts">
            <span><b>{t.registered}</b> inscrits / {t.maxPlayers}</span><span><b>{t.placesLeft}</b> places restantes</span>
            <span>Début <b>{dt(t.startAt)}</b></span><span>Chaque match : <b>{t.matchMinutes} min</b></span>
          </div>
        </div>
        {t.status === 'REGISTRATION_OPEN' && <Countdown to={t.regCloseAt} label="Clôture des inscriptions dans" />}
        {['PUBLISHED'].includes(t.status) && <Countdown to={t.regOpenAt} label="Ouverture des inscriptions dans" />}
        {['REGISTRATION_CLOSED', 'READY'].includes(t.status) && <Countdown to={t.startAt} label="Début dans" />}
      </section>

      {t.myMatch && <section className="card my-match"><div><p className="eyebrow">Ton match est prêt</p><b>{nameOf(t.myMatch.a)} contre {nameOf(t.myMatch.b)}</b><small className="muted">À jouer avant {dt(t.myMatch.deadline)}</small></div><button className="btn" onClick={() => onOpen(t.myMatch.gameId)}><Icon.swords />Jouer mon match</button></section>}

      <div className="two-col">
        <section className="card">
          <h2 className="h3">Inscription</h2>
          {t.me ? <p><b>{t.me.status === 'pending_approval' ? 'Inscription en attente de validation' : t.me.status === 'eliminated' ? 'Éliminé(e) — merci d\'avoir joué !' : t.me.rank === 1 ? 'Champion(ne) !' : 'Tu es inscrit(e)'}</b>{t.me.rank ? ` · ${t.me.rank}e place` : ''}</p> : null}
          {t.status === 'REGISTRATION_OPEN' && !t.me && me.role !== 'admin' && <button className="btn full" onClick={async () => { if (!t.entryFee || await ask({ title: 'Inscription payante', text: `Payer ${g(t.entryFee)} HTG depuis ton wallet pour t'inscrire ? Ce montant rejoint le pot du tournoi.`, ok: `Payer ${g(t.entryFee)} HTG` })) act('register'); }}>{t.entryFee ? `S'inscrire · ${g(t.entryFee)} HTG` : 'S\'inscrire gratuitement'}</button>}
          {t.me && ['PUBLISHED', 'REGISTRATION_OPEN'].includes(t.status) && <button className="btn ghost full" onClick={async () => { if (await ask({ title: 'Se désinscrire', text: 'Te désinscrire de ce tournoi ?' + (t.entryFee ? ' Tes frais te seront rendus.' : ''), ok: 'Me désinscrire' })) act('unregister'); }}>Me désinscrire</button>}
          <h3 className="sect">Récompenses</h3>
          {t.prizeMode === 'trophy' && <p>Un trophée pour {t.prizeSplit.length > 1 ? `les ${t.prizeSplit.length} premiers` : 'le champion'}, affiché sur le profil.</p>}
          {(t.prizeMode === 'cash' || t.entryFee > 0) && <div className="fin-box">
            <div className="pot-flow" aria-label="Répartition du pot">
              <span><small>Pot (inscriptions{fin.sponsor > 0 ? ' + garantie' : ''})</small><b>{g(fin.gross)} HTG</b></span>
              <i>→</i>
              <span><small>Commission Nous Deux ({fin.commissionPct} %)</small><b>− {g(fin.places.reduce((a, p) => a + p.commission, 0))} HTG</b></span>
              <i>→</i>
              <span className="net"><small>Aux gagnants</small><b>{g(fin.places.reduce((a, p) => a + p.net, 0))} HTG</b></span>
            </div>
            <p className="small"><b>Répartition transparente</b> (selon les inscriptions réellement payées), versée automatiquement sur le wallet des gagnants à la fin du tournoi.</p>
            <table className="tbl small"><tbody>
              <tr><td>Frais d'inscription</td><td className="num">{g(fin.entryFee)} HTG</td></tr>
              <tr><td>Total des inscriptions ({fin.participants})</td><td className="num">{g(fin.collected)} HTG</td></tr>
              {fin.sponsor > 0 && <tr><td>Garanti par l'organisateur</td><td className="num">{g(fin.sponsor)} HTG</td></tr>}
              <tr><td>Récompense brute</td><td className="num">{g(fin.gross)} HTG</td></tr>
              {fin.places.map(p => <tr key={p.place}><td>{p.place}e ({p.pct} %) : brut {g(p.gross)} − commission {fin.commissionPct} %</td><td className="num"><b>{g(p.net)} HTG</b></td></tr>)}
            </tbody></table>
            <p className="small muted">{fin.note} Si le tournoi est complet : {g(fin.maxIfFull)} HTG bruts.</p>
          </div>}
        </section>
        <section className="card">
          <h2 className="h3">Règles</h2>
          <ul className="small">
            <li>{t.formatLabel === 'Élimination directe' ? 'Élimination directe : le gagnant de chaque match passe au tour suivant ; s\'il manque des joueurs, les meilleures têtes de série sont exemptées du premier tour.' : 'Chacun rencontre chacun : victoire 3 points, nul 1, défaite 0 ; départage par confrontation directe, puis nombre de victoires.'}</li>
            <li>Chaque match se joue en {t.configLabel}. Délai : {t.matchMinutes} minutes ; au-delà, le joueur qui mène gagne (décision contestable).</li>
            <li>Abandon = défaite. Un litige peut être ouvert sur un match ; la clôture attend qu'il soit réglé.</li>
            <li>Minimum {t.minPlayers} joueurs, sinon le tournoi est annulé{t.entryFee ? ' et remboursé' : ''}.</li>
          </ul>
          {t.rules && <p className="small pre">{t.rules}</p>}
          {t.conditions && <><h3 className="sect">Conditions</h3><p className="small pre">{t.conditions}</p></>}
          {t.refundPolicy && <><h3 className="sect">Remboursement</h3><p className="small pre">{t.refundPolicy}</p></>}
        </section>
      </div>

      {rounds.length > 0 && t.format === 'single_elim' && (
        <section className="card"><h2 className="h3">Tableau</h2>
          <div className="bracket">{rounds.map(r => (
            <div key={r} className="br-col"><p className="br-t">{roundName(r, Math.max(rounds.length, Math.ceil(Math.log2(Math.max(2, t.registered)))))}</p>
              {t.matches.filter(m => m.round === r).map(m => (
                <div key={m.id} className={'br-m ' + m.status}>
                  {[m.a, m.b].map((p, k) => <div key={k} className={'br-p' + (m.winner && m.winner === p ? ' win' : m.winner && p ? ' lose' : '') + (p === me.id ? ' me' : '')}>{p ? <Avatar id={p} name={k ? m.bName : m.aName} /> : null}<span>{p ? (p === me.id ? 'Toi' : k ? m.bName : m.aName) : <i>exempt</i>}</span>{p && m.score && m.score[p] != null ? <em>{m.score[p]}</em> : null}{m.winner === p && p ? <b>✓</b> : null}</div>)}
                  {m.status === 'live' && m.gameId && <button className="link sm" onClick={() => onOpen(m.gameId)}>{[m.a, m.b].includes(me.id) ? 'Jouer' : 'Regarder'}</button>}
                </div>))}
            </div>))}</div>
        </section>
      )}
      {t.standings.length > 0 && (
        <section className="card"><h2 className="h3">Classement</h2>
          <table className="tbl"><thead><tr><th>#</th><th>Joueur</th><th>V</th><th>D</th>{t.format === 'round_robin' && <><th>N</th><th>Pts</th></>}</tr></thead>
            <tbody>{t.standings.map(s => <tr key={s.userId} className={s.userId === me.id ? 'me' : ''}><td>{s.rank === 1 && t.status === 'COMPLETED' ? <Icon.trophy /> : s.rank}</td><td>{s.prenom} <small className="muted">@{s.pseudo}</small></td><td>{s.wins}</td><td>{s.losses}</td>{t.format === 'round_robin' && <><td>{s.draws}</td><td><b>{s.points}</b></td></>}</tr>)}</tbody></table>
        </section>
      )}
      {t.format === 'round_robin' && t.matches.length > 0 && <section className="card"><h2 className="h3">Matchs</h2><ul className="adm-list">{t.matches.map(m => <li key={m.id}><span>{m.aName} <small className="muted">contre</small> {m.bName}</span><span className="small">{m.status === 'done' ? `Vainqueur : ${m.winner === m.a ? m.aName : m.bName}` : m.status === 'live' ? 'en cours' : 'à venir'}</span>{m.status === 'live' && m.gameId && <button className="link sm" onClick={() => onOpen(m.gameId)}>{[m.a, m.b].includes(me.id) ? 'Jouer' : 'Regarder'}</button>}</li>)}</ul></section>}
      {t.me && t.matches.some(m => m.status === 'done' && [m.a, m.b].includes(me.id)) && t.status !== 'COMPLETED' && <Dispute t={t} me={me} onSend={(match, reason) => act('dispute', { match, reason })} />}
      {t.participants.length > 0 && <section className="card"><h2 className="h3">Participants</h2><div className="chips wrap">{t.participants.filter(p => p.status !== 'withdrawn').map(p => <span key={p.userId} className="chip">{p.prenom}</span>)}</div></section>}
    </div>
  );
}
function Dispute({ t, me, onSend }) {
  const [open, setOpen] = useState(false), [m, setM] = useState(''), [r, setR] = useState('');
  const mine = t.matches.filter(x => x.status === 'done' && [x.a, x.b].includes(me.id));
  if (!open) return <button className="link sm" onClick={() => setOpen(true)}>Contester un résultat</button>;
  return (
    <section className="card"><h2 className="h3">Contester un résultat</h2>
      <select className="field" value={m} onChange={e => setM(e.target.value)}><option value="">Choisis le match</option>{mine.map(x => <option key={x.id} value={x.id}>{x.aName} contre {x.bName}</option>)}</select>
      <textarea className="field" rows={3} placeholder="Explique ce qui s'est passé (10 caractères minimum)" value={r} onChange={e => setR(e.target.value)} />
      <button className="btn" disabled={!m || r.trim().length < 10} onClick={() => { onSend(m, r); setOpen(false); }}>Envoyer à l'organisateur</button>
    </section>
  );
}

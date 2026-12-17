import { useEffect, useState } from 'react';
import { Avatar, api, useToast, Icon } from '../lib.jsx';
import { GameArt, TrophyArt } from '../art.jsx';

/* Nous Deux Tournament Arena — catalogue, page événement, règles adaptatives, partage et invitations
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
        : <div className="card empty"><p className="muted">{f === 'mine' ? 'Tu n\'es inscrit(e) à aucun tournoi pour l\'instant.' : 'Aucun tournoi dans cette liste pour le moment.'}</p></div>}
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
  const toast = useToast();
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [shareBusy, setShareBusy] = useState(false);
  const [inviteId, setInviteId] = useState('');
  const [inviteBusy, setInviteBusy] = useState(false);
  const invite = new URLSearchParams(location.search).get('invite');
  const load = () => api('/tournaments/' + slug + (invite ? '?invite=' + encodeURIComponent(invite) : '')).then(x => { setD(x.tournament); setErr(''); }).catch(e => setErr(e.message || 'Impossible de charger ce tournoi.'));
  useEffect(() => { load(); const i = setInterval(load, 15000); return () => clearInterval(i); }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <div className="tour event-page"><button className="back-link" onClick={onBack}><Icon.back />Tous les tournois</button><section className="card t-load-error" role="alert"><span className="t-error-icon" aria-hidden="true">!</span><div><p className="eyebrow">Chargement interrompu</p><h1 className="h3">Ce tournoi est momentanément indisponible</h1><p className="muted">{err}</p><button className="btn" onClick={() => { setErr(''); setD(null); load(); }}>Réessayer</button></div></section></div>;
  if (!d) return <div className="skeleton" />;
  const t = d, [label, cls] = ST[t.status] || [t.status, 'soon'];
  const act = async (a, body = {}) => { try { await api(`/tournaments/${t.id}/${a}`, { invite, ...body }); toast(a === 'register' ? 'Inscription confirmée' : a === 'unregister' ? 'Désinscription faite' : 'Demande envoyée'); load(); } catch (x) { toast(x.message, false); } };
  const getShareLink = async () => {
    const result = await api('/tournaments/' + t.id + '/share');
    return new URL(result.url, window.location.origin).toString();
  };
  const copyTournamentLink = async () => {
    setShareBusy(true);
    try {
      const link = await getShareLink();
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(link);
      else {
        const field = document.createElement('textarea');
        field.value = link; field.style.position = 'fixed'; field.style.opacity = '0';
        document.body.appendChild(field); field.select();
        const copied = document.execCommand('copy'); field.remove();
        if (!copied) throw new Error('Copie non disponible sur ce navigateur.');
      }
      toast('Lien du tournoi copié');
    } catch (e) { toast(e.message || 'Impossible de copier le lien.', false); }
    finally { setShareBusy(false); }
  };
  const shareTournament = async () => {
    setShareBusy(true);
    try {
      const link = await getShareLink();
      if (navigator.share) await navigator.share({ title: t.name, text: 'Rejoins-moi sur ce tournoi Nous Deux !', url: link });
      else if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(link); toast('Lien du tournoi copié'); }
      else {
        const field = document.createElement('textarea');
        field.value = link; field.style.position = 'fixed'; field.style.opacity = '0';
        document.body.appendChild(field); field.select();
        const copied = document.execCommand('copy'); field.remove();
        if (!copied) throw new Error('Partage non disponible sur ce navigateur.');
        toast('Lien du tournoi copié');
      }
    } catch (e) { if (e.name !== 'AbortError') toast(e.message || 'Impossible de partager ce tournoi.', false); }
    finally { setShareBusy(false); }
  };
  const invitePlayer = async () => {
    const id = inviteId.trim();
    if (!id) return;
    setInviteBusy(true);
    try {
      const result = await api('/tournaments/' + t.id + '/invite-player', { userId: id });
      toast('Invitation envoyée à ' + result.invited);
      setInviteId('');
    } catch (e) { toast(e.message, false); }
    finally { setInviteBusy(false); }
  };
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
          <p className="t-event-subtitle">{t.game} <span>·</span> {t.configLabel} <span>·</span> {t.formatLabel}</p>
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

      <div className="t-event-actions">
        <div className="t-share-card">
          <div className="t-share-copy">
            <span className="t-share-icon"><Icon.send /></span>
            <div><b>Fais connaître le tournoi</b><small>Invite tes amis et partage la compétition.</small></div>
          </div>
          <div className="t-share-buttons">
            <button className="btn ghost t-copy-btn" onClick={copyTournamentLink} disabled={shareBusy}><Icon.link />Copier le lien</button>
            <button className="btn t-share-btn" onClick={shareTournament} disabled={shareBusy}><Icon.send />{shareBusy ? 'Préparation…' : 'Partager'}</button>
          </div>
        </div>
        {['PUBLISHED', 'REGISTRATION_OPEN'].includes(t.status) && t.visibility === 'public' && Number(t.entryFee) === 0 && (
          <section className="card t-invite-card">
            <div className="t-section-head">
              <span className="t-section-icon"><Icon.users /></span>
              <div><h2 className="h3">Inviter un joueur</h2><p className="small">Tu connais son identifiant Nous Deux ? Envoie-lui une invitation directe.</p></div>
            </div>
            <form className="t-invite-form" onSubmit={e => { e.preventDefault(); invitePlayer(); }}>
              <label className="t-invite-input"><span>Identifiant du joueur</span><input className="field" value={inviteId} onChange={e => setInviteId(e.target.value)} placeholder="Identifiant exact du compte" maxLength={80} /></label>
              <button className="btn" type="submit" disabled={!inviteId.trim() || inviteBusy}>{inviteBusy ? 'Envoi…' : 'Envoyer l’invitation'}</button>
            </form>
            <p className="small muted">Le joueur recevra une notification avec un lien direct vers ce tournoi. Maximum 20 invitations par jour.</p>
          </section>
        )}
      </div>

      <div className="t-detail-grid">
        <section className="card t-register-card">
          <div className="t-section-head">
            <span className="t-section-icon"><Icon.trophy /></span>
            <div><h2 className="h3">Ta participation</h2><p className="small">Inscription et récompenses</p></div>
          </div>
          {t.me ? <div className="t-member-state"><b>{t.me.status === 'pending_approval' ? 'Inscription en attente de validation' : t.me.status === 'eliminated' ? 'Tu as terminé la compétition' : t.me.rank === 1 ? 'Champion(ne) !' : 'Tu es inscrit(e)'}</b>{t.me.rank ? <span>{t.me.rank}e place</span> : null}</div> : <p className="muted">Tu n’es pas encore inscrit(e) à ce tournoi.</p>}
          {t.status === 'REGISTRATION_OPEN' && !t.me && me.role !== 'admin' && <button className="btn full" onClick={() => { if (!t.entryFee || confirm(`Payer ${g(t.entryFee)} HTG depuis ton wallet pour t'inscrire ?`)) act('register'); }}>{t.entryFee ? `S'inscrire · ${g(t.entryFee)} HTG` : 'S’inscrire gratuitement'}</button>}
          {t.me && ['PUBLISHED', 'REGISTRATION_OPEN'].includes(t.status) && <button className="btn ghost full" onClick={() => { if (confirm('Te désinscrire ?' + (t.entryFee ? ' Tes frais te seront rendus.' : ''))) act('unregister'); }}>Me désinscrire</button>}
          <div className="t-prize-panel">
            <div className="t-prize-title"><span>🏆</span><div><b>Récompenses</b><small>{t.prizeMode === 'cash' ? 'Répartition des gains' : 'Trophée et classement'}</small></div></div>
            {t.prizeMode === 'trophy' && <p className="small">Un trophée sera affiché sur le profil de {t.prizeSplit.length > 1 ? `les ${t.prizeSplit.length} premiers` : 'la personne championne'}.</p>}
            {(t.prizeMode === 'cash' || t.entryFee > 0) && <><ul className="prize-list" aria-label="Répartition des récompenses">{fin.places.map(p => <li key={p.place}><span>{p.place === 1 ? 'Champion' : `${p.place}e place`}</span><b>{g(p.net)} HTG</b></li>)}</ul><p className="small muted">Montants calculés sur les inscriptions payées. Les gains sont versés sur le wallet après clôture et validation du tournoi.</p></>}
          </div>
        </section>

        <section className="card t-rules-card">
          <div className="t-section-head">
            <span className="t-section-icon"><Icon.shield /></span>
            <div><h2 className="h3">Règles du tournoi</h2><p className="small">Les informations essentielles avant de jouer</p></div>
          </div>
          <div className="t-rules-list">
            <div className="t-rule-item"><span>01</span><div><b>Format de compétition</b><p>{t.formatLabel === 'Élimination directe' ? 'Élimination directe : le gagnant avance au tour suivant. Les exemptions éventuelles sont attribuées selon le tirage.' : 'Championnat toutes rondes : chaque joueur rencontre les autres. Victoire : 3 points, nul : 1 point, défaite : 0 point.'}</p></div></div>
            <div className="t-rule-item"><span>02</span><div><b>Déroulement des matchs</b><p>Chaque match se joue en {t.configLabel}. Le délai est de {t.matchMinutes} minutes. Au terme du délai, le joueur en tête peut être déclaré gagnant, sous réserve de contestation.</p></div></div>
            <div className="t-rule-item"><span>03</span><div><b>Abandon et litiges</b><p>Un abandon entraîne une défaite. Un résultat peut être contesté ; la clôture attend le règlement des litiges ouverts.</p></div></div>
            <div className="t-rule-item"><span>04</span><div><b>Nombre de participants</b><p>Minimum {t.minPlayers} joueurs et maximum {t.maxPlayers}. Si le minimum n’est pas atteint, le tournoi est annulé{t.entryFee ? ' et les frais sont remboursés' : ''}.</p></div></div>
          </div>
          {t.rules && <details className="t-extra-rule"><summary>Règles supplémentaires</summary><p>{t.rules}</p></details>}
          {t.conditions && <details className="t-extra-rule"><summary>Conditions de participation</summary><p>{t.conditions}</p></details>}
          {t.refundPolicy && <details className="t-extra-rule"><summary>Politique de remboursement</summary><p>{t.refundPolicy}</p></details>}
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

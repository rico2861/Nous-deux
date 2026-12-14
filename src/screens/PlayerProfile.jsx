import { useEffect, useState } from 'react';
import { useConfirm } from '../components/ui.jsx';
import { api, Avatar, Icon, useToast } from '../lib.jsx';
import InviteFlow from '../components/Invite.jsx';
import { ReportModal, LevelCard, GameChip, genderLabel, ago } from '../components/Social.jsx';

/* Profil public d'un joueur, à son propre lien : /joueurs/<pseudo> */
export default function PlayerProfile({ pseudo, me, setMe, onOpen, onBack, onDuo }) {
  const ask = useConfirm();
  const toast = useToast();
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [invite, setInvite] = useState(false);
  const [report, setReport] = useState(false);
  const load = () => api('/users/' + pseudo).then(x => { setD(x.user); setErr(''); }).catch(x => setErr(x.message));
  useEffect(() => { setD(null); load(); }, [pseudo]); // eslint-disable-line react-hooks/exhaustive-deps
  async function block(on) {
    if (on && !(await ask({ title: `Bloquer ${d.prenom}`, text: 'Vous ne verrez plus vos profils et ne pourrez plus vous inviter.', ok: 'Bloquer', danger: true }))) return;
    try { await api(`/users/${pseudo}/${on ? 'block' : 'unblock'}`, {}); toast(on ? `${d.prenom} est bloqué(e).` : `${d.prenom} est débloqué(e).`); if (on) onBack(); else load(); }
    catch (x) { toast(x.message, false); }
  }
  if (err) return <div className="card empty"><span className="empty-ic"><Icon.users /></span><h2 className="h3">Profil indisponible</h2><p className="muted">{err}</p><button className="btn" onClick={onBack}>Retour aux joueurs</button></div>;
  if (!d) return <><div className="skeleton short" /><div className="skeleton" /></>;
  const since = new Date(d.since).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  return (
    <>
      <button className="link sm" onClick={onBack}>← Joueurs</button>
      <section className="prof-hero">
        <div className="prof-cover" aria-hidden="true" />
        <div className="prof-id">
          <span className="av-wrap"><Avatar id={d.pseudo} name={d.prenom} size="lg" />{d.online && <i className="dot-online" title="En ligne" />}</span>
          <div className="prof-name">
            <h1 className="h2">{d.prenom}</h1>
            <p>@{d.pseudo}{d.city ? ` · ${d.city}` : ''}</p>
            <div className="prof-badges">
              <span className={'prof-badge' + (d.online ? ' ok' : '')}>{d.online ? 'En ligne' : ago(d.seenAt)}</span>
              <span className="prof-badge">{[genderLabel(d.gender), `membre depuis ${since}`].filter(Boolean).join(' · ')}</span>
            </div>
          </div>
        </div>
      </section>
      {!d.me && (
        <div className="row" style={{ margin: '12px 0' }}>
          <button className="btn" onClick={() => setInvite(true)}><Icon.send />Proposer une partie</button>
          {d.common > 0 && <a className="btn ghost" href={`/joueurs/${pseudo}/carnet`} onClick={e => { e.preventDefault(); onDuo?.(); }}><Icon.book />Notre carnet</a>}
          <button className="btn ghost" onClick={() => setReport(true)}><Icon.flag />Signaler</button>
          <button className="btn ghost" onClick={() => block(!d.iBlocked)}>{d.iBlocked ? 'Débloquer' : 'Bloquer'}</button>
        </div>
      )}
      <div className="kpis">
        <div className="kpi"><b>{d.played}</b><span>parties jouées</span></div>
        <div className="kpi"><b>{d.completed}</b><span>terminées</span></div>
        {!d.me && <div className="kpi"><b>{d.common}</b><span>parties ensemble</span></div>}
        <div className="kpi"><b>{d.results.win} V · {d.results.loss} D</b><span>victoires et défaites</span></div>
        {d.h2h && (d.h2h.win + d.h2h.loss > 0) && <div className="kpi hl"><b>{d.h2h.win} – {d.h2h.loss}</b><span>toi contre {d.prenom}</span></div>}
      </div>
      {d.favorites.length > 0 && <section className="card"><h2 className="h3">Ses jeux préférés</h2><div className="chips wrap">{d.favorites.map(f => <GameChip key={f.mode} mode={f.mode} n={f.n} />)}</div></section>}
      <LevelCard level={d.level} trophies={d.trophies} compact />
      {invite && <InviteFlow me={me} setMe={setMe} to={{ pseudo: d.pseudo, prenom: d.prenom }} onClose={() => setInvite(false)} onOpen={id => { setInvite(false); onOpen(id); }} />}
      {report && <ReportModal user={d} onClose={() => setReport(false)} onDone={blocked => { if (blocked) onBack(); }} />}
    </>
  );
}

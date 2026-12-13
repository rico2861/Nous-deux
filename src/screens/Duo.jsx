import { useEffect, useState } from 'react';
import { api, Icon, Avatar, GameIcon, useToast, artOf } from '../lib.jsx';
import { Photo } from '../components/Photo.jsx';

const day = t => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

/* Carnet du duo : niveau du duo, moments forts, réponses aux 36 questions, galerie, parties ensemble.
   Chacun peut retirer un souvenir (il disparaît pour les deux) et remettre ceux qu'il a lui-même retirés. */
export default function Duo({ pseudo, me, onOpen, onBack }) {
  const toast = useToast();
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const load = () => api('/duo/' + pseudo).then(x => { setD(x); setErr(''); }).catch(x => setErr(x.message));
  useEffect(() => { load(); }, [pseudo]); // eslint-disable-line react-hooks/exhaustive-deps
  async function toggle(k, hide) {
    try { await api(`/duo/${pseudo}/${hide ? 'hide' : 'show'}`, { k }); toast(hide ? 'Souvenir retiré du carnet' : 'Souvenir remis'); load(); } catch (x) { toast(x.message, false); }
  }
  const Hide = ({ x }) => (x.hiddenBy === 'me'
    ? <button className="link sm" onClick={() => toggle(x.k, false)}>Remettre</button>
    : <button className="link sm muted" aria-label="Retirer ce souvenir" onClick={() => toggle(x.k, true)}>Retirer</button>);

  if (err) return <div className="card"><button className="back-link" onClick={onBack}><Icon.back />Retour</button><p>{err}</p></div>;
  if (!d) return <div className="skeleton" />;
  const L = d.duo.level, other = d.duo.with, pct = L.next ? Math.round(100 * (L.xp - L.from) / (L.next - L.from)) : 100;
  return (
    <div className="duo">
      <a className="back-link" href={`/joueurs/${pseudo}`} onClick={e => { e.preventDefault(); onBack(); }}><Icon.back />Profil de {other.prenom}</a>
      <section className="card duo-hero">
        <div className="duo-avs"><Avatar id={me?.id} name={me?.prenom || "Moi"} /><span>♥</span><Avatar id={other.pseudo} name={other.prenom} /></div>
        <p className="eyebrow">Notre carnet</p>
        <h1 className="h2">Toi &amp; {other.prenom}</h1>
        {d.duo.since && <p className="muted">Ensemble depuis le {day(d.duo.since)} · {d.duo.games} partie{d.duo.games > 1 ? 's' : ''}, {d.duo.done} terminée{d.duo.done > 1 ? 's' : ''}</p>}
        <div className="duo-level">
          <b>Niveau {L.level}</b><span>{L.name}</span>
          <div className="bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: pct + '%' }} /></div>
          <small className="muted">{L.next ? `${L.xp} / ${L.next} points de duo · 1 point par manche jouée ensemble, ×2 quand la partie est terminée` : `${L.xp} points · niveau maximum`}</small>
        </div>
        {(d.duo.results.me + d.duo.results.them + d.duo.results.draws) > 0 && <p className="duo-score"><span><b>{d.duo.results.me}</b> toi</span><span>–</span><span><b>{d.duo.results.them}</b> {other.prenom}</span>{d.duo.results.draws > 0 && <small className="muted"> · {d.duo.results.draws} égalité{d.duo.results.draws > 1 ? 's' : ''}</small>}</p>}
      </section>

      <section className="card">
        <h2 className="h3">✨ Nos moments forts</h2>
        {d.moments.length ? <ul className="duo-list">{d.moments.map(x => (
          <li key={x.k} className={x.hiddenBy ? 'dismissed' : ''}>
            <span className="mini-ic" style={{ background: artOf(x.mode) }}><GameIcon mode={x.mode} /></span>
            <div><b>{x.q || `Manche ${x.round}`}</b><small className="muted">{x.title} · manche {x.round} · {x.points} point{x.points > 1 ? 's' : ''} ensemble{x.match ? ' · même réponse' : ''} · {day(x.at)}</small></div>
            <Hide x={x} />
          </li>))}</ul> : <p className="muted">Vos meilleures manches apparaîtront ici dès votre première partie à points.</p>}
      </section>

      {d.answers.length > 0 && <section className="card">
        <h2 className="h3">💬 Nos réponses aux 36 questions</h2>
        <div className="duo-answers">{d.answers.map(x => (
          <article key={x.k} className={'duo-qa' + (x.hiddenBy ? ' dismissed' : '')}>
            <p className="q">{x.q}</p>
            <p><small>Toi</small>{x.me}</p>
            <p><small>{other.prenom}</small>{x.them}</p>
            <Hide x={x} />
          </article>))}</div>
      </section>}

      <section className="card">
        <h2 className="h3">📷 Notre galerie</h2>
        {d.photos.length ? <div className="duo-gallery">{d.photos.map(p => (
          <figure key={p.k} className={p.hiddenBy ? 'dismissed' : ''}>
            <Photo mid={p.id} own={p.mine} name={p.mine ? 'toi' : other.prenom} />
            <figcaption>{day(p.at)} · <Hide x={p} /></figcaption>
          </figure>))}</div> : <p className="muted">Aucune photo partagée pour l'instant. Essayez le Défi photo !</p>}
      </section>

      <section className="card">
        <h2 className="h3">Nos parties</h2>
        <ul className="duo-list">{d.games.map(g => (
          <li key={g.id}>
            <span className="mini-ic" style={{ background: artOf(g.mode) }}><GameIcon mode={g.mode} /></span>
            <div><a href={`/partie/${g.id}`} onClick={e => { e.preventDefault(); onOpen(g.id); }}><b>{g.title}</b></a><small className="muted">{day(g.at)} · {g.status === 'done' ? 'terminée' : 'en cours'}{g.rounds ? ` · ${g.rounds} manche${g.rounds > 1 ? 's' : ''}` : ''}{g.me + g.them > 0 ? ` · ${g.me} – ${g.them}` : ''}</small></div>
          </li>))}</ul>
      </section>
      <p className="small muted center">Ce carnet n'est visible que par vous deux. Un souvenir retiré disparaît pour les deux ; seule la personne qui l'a retiré peut le remettre.</p>
    </div>
  );
}

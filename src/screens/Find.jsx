import { useEffect, useState } from 'react';
import { MODES, MODE, pickQs, isAdult } from '../../shared/content.js';
import { api, Avatar, Icon, GameIcon, artOf, META, useToast } from '../lib.jsx';
import Modal from '../components/Modal.jsx';
import AgeGate from '../components/AgeGate.jsx';

const since = t => { const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 1 ? 'à l\'instant' : m < 60 ? `il y a ${m} min` : `il y a ${Math.floor(m / 60)} h`; };

/* Trouver un partenaire : les parties publiques qui attendent quelqu'un, en direct. */
export default function Find({ me, setMe, onOpen }) {
  const toast = useToast();
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [launch, setLaunch] = useState(null); // null | true | mode présélectionné
  const [busy, setBusy] = useState(null);
  const [gate, setGate] = useState(null);
  const load = () => api('/lobby').then(x => { setD(x); setErr(''); }).catch(x => setErr(x.message));
  useEffect(() => {
    load();
    let t; const tick = () => { t = setTimeout(async () => { if (!document.hidden) await load(); tick(); }, 5000); };
    tick();
    return () => clearTimeout(t);
  }, []);

  async function join(x, adultOk) {
    if (x.adult && !me.adult && !adultOk) return setGate(x);
    setBusy(x.id);
    try { await api(`/games/${x.id}/join`, {}); onOpen(x.id); }
    catch (e) { toast(e.code === 'full' ? 'Trop tard : quelqu\'un a pris la place.' : e.message, false); load(); }
    setBusy(null);
  }

  return (
    <>
      <section className="find-hero">
        <div>
          <span className="live-pill"><i />{d ? `${d.online} en ligne` : 'En direct'}</span>
          <h2 className="h2">Envie de jouer maintenant ?</h2>
          <p>Lance une partie visible par tous, ou rejoins quelqu'un qui cherche un partenaire.</p>
        </div>
        <button className="btn light" onClick={() => setLaunch(true)}><Icon.spark />Lancer une partie</button>
      </section>

      {d?.mine?.length > 0 && (
        <section className="mine-open">
          <h3 className="h3">Tes parties visibles</h3>
          {d.mine.map(x => (
            <button key={x.id} className="open-item mine" onClick={() => onOpen(x.id)}>
              <span className="mini-ic" style={{ background: artOf(x.mode) }}><GameIcon mode={x.mode} /></span>
              <span className="oi-main"><b>{MODE[x.mode].t}</b><small>{x.players}/{x.max} joueurs · en attente de partenaire</small></span>
              <span className="badge live">Ouvrir</span>
            </button>
          ))}
        </section>
      )}

      <div className="section-head"><h2 className="sect">Ils cherchent un partenaire</h2>{d && <span className="small">Mis à jour en direct</span>}</div>
      {err && <div className="card"><p className="err">{err}</p><button className="btn sm" onClick={load}>Réessayer</button></div>}
      {!d && !err && <><div className="skeleton row" /><div className="skeleton row" style={{ marginTop: 8 }} /></>}

      {d && d.open.length === 0 && (
        <div className="card empty-find">
          <span className="empty-ic"><Icon.users /></span>
          <h3 className="h3">Personne ne cherche pour l'instant</h3>
          <p className="muted">Sois le premier : lance une partie visible, elle apparaîtra ici pour tous les joueurs en ligne.</p>
          {d.suggest.length > 0 && <>
            <p className="lbl">Recommandé pour toi</p>
            <div className="suggest-row">{d.suggest.map(k => (
              <button key={k} className="mini" onClick={() => setLaunch(k)}>
                <span className="mini-ic" style={{ background: artOf(k) }}><GameIcon mode={k} /></span>
                <span><b>{MODE[k].t}</b><small>{META[k].cat}</small></span>
              </button>
            ))}</div>
          </>}
        </div>
      )}

      <ul className="open-list">{d?.open.map(x => (
        <li key={x.id} className={'open-item fade' + (x.recommended ? ' reco' : '')}>
          <span className="av-wrap"><Avatar id={x.host.pseudo} name={x.host.prenom} />{x.host.online && <i className="dot-online" title="En ligne" />}</span>
          <span className="oi-main">
            <b>{x.host.prenom} <span className="pseudo">@{x.host.pseudo}</span></b>
            <span className="oi-game"><span className="mini-ic xs" style={{ background: artOf(x.mode) }}><GameIcon mode={x.mode} /></span>{MODE[x.mode].t}{x.adult && <span className="badge soft">18+</span>}{x.stake && <span className="badge money">Mise {x.stake} HTG</span>}</span>
            <small>{x.players}/{x.max} joueurs · {since(x.at)}{x.why?.length ? ' · ' + x.why.join(' · ') : ''}</small>
          </span>
          <span className="oi-side">
            {x.recommended && <span className="badge reco-b">Recommandé</span>}
            <button className="btn sm" disabled={busy === x.id} onClick={() => join(x)}>{busy === x.id ? '…' : 'Jouer'}</button>
          </span>
        </li>
      ))}</ul>

      {launch && <Launch me={me} setMe={setMe} preset={launch === true ? null : launch} suggest={d?.suggest || []} onClose={() => setLaunch(null)} onOpen={id => { setLaunch(null); onOpen(id); }} />}
      {gate && <AgeGate onCancel={() => setGate(null)} onDone={u => { setMe(u); const x = gate; setGate(null); setTimeout(() => join(x, true), 0); }} />}
    </>
  );
}

/* Fenêtre « Lancer et trouver un partenaire » : le jeu, le nombre de joueurs, c'est parti. */
export function Launch({ me, setMe, preset, suggest = [], onClose, onOpen }) {
  const toast = useToast();
  const [mode, setMode] = useState(preset);
  const [seats, setSeats] = useState(2);
  const [busy, setBusy] = useState(false);
  const [gate, setGate] = useState(false);
  const order = [...suggest.filter(k => MODE[k]), ...MODES.map(m => m.id).filter(k => !suggest.includes(k))];
  const q25 = mode && MODE[mode].k === 'q25';
  async function go(adultOk) {
    if (!mode) return;
    if (isAdult(mode) && !me.adult && !adultOk) return setGate(true);
    setBusy(true);
    try { const d = await api('/games', { mode, qs: pickQs(mode), public: true, maxPlayers: q25 ? 2 : seats }); toast('Ta partie est visible : on te prévient dès que quelqu\'un rejoint'); onOpen(d.game.id); }
    catch (x) { toast(x.message, false); setBusy(false); }
  }
  return (
    <>
      <Modal onClose={onClose} wide labelledBy="launch-title" title="Trouver un partenaire" className="invite-modal"
        footer={<><button className="btn ghost" onClick={onClose}>Annuler</button><button className="btn" disabled={!mode || busy} onClick={() => go()}>{busy ? 'Création…' : 'Lancer la partie'}</button></>}>
        <section className="step-box">
          <h3 className="step-title"><span>1</span>À quoi veux-tu jouer ?</h3>
          <div className="mini-games">{order.map(k => (
            <button type="button" key={k} className={'mini' + (mode === k ? ' on' : '')} onClick={() => setMode(k)}>
              <span className="mini-ic" style={{ background: artOf(k) }}><GameIcon mode={k} /></span>
              <span><b>{MODE[k].t}</b><small>{suggest.includes(k) ? 'Recommandé' : META[k].cat}{MODE[k].adult ? ' · 18+' : ''}</small></span>
            </button>
          ))}</div>
        </section>
        <section className="step-box">
          <h3 className="step-title"><span>2</span>Combien de joueurs ?</h3>
          {q25 ? <p className="muted">25 questions se joue à deux : une seule place sera proposée.</p> : <>
            <p className="muted">Quand toutes les places sont prises, la partie disparaît de la liste et plus personne ne peut entrer.</p>
            <Seats value={seats} onChange={setSeats} />
          </>}
        </section>
        <p className="small">Ton prénom et ton pseudo seront visibles par les joueurs en ligne. Jamais ton email.</p>
      </Modal>
      {gate && <AgeGate onCancel={() => setGate(false)} onDone={u => { setMe(u); setGate(false); setTimeout(() => go(true), 0); }} />}
    </>
  );
}

export function Seats({ value, onChange, min = 2, max = 8, disabled }) {
  return (
    <div className="seats" role="group" aria-label="Nombre de joueurs">
      <button type="button" className="seat-btn" disabled={disabled || value <= min} onClick={() => onChange(value - 1)} aria-label="Moins de joueurs">−</button>
      <span className="seat-val"><b>{value}</b> joueurs</span>
      <button type="button" className="seat-btn" disabled={disabled || value >= max} onClick={() => onChange(value + 1)} aria-label="Plus de joueurs">+</button>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { MODES, pickQs, isAdult } from '../../shared/content.js';
import { api, artOf, META, useToast, Icon, GameIcon } from '../lib.jsx';
import Modal from './Modal.jsx';
import AgeGate from './AgeGate.jsx';

// Champ « pseudo » avec suggestions : on tape @sar… et on choisit dans la liste.
export function PseudoField({ value, onPick, autoFocus }) {
  const [q, setQ] = useState(value ? '@' + value.pseudo : '');
  const [list, setList] = useState([]);
  const [open, setOpen] = useState(false);
  const t = useRef(null);
  useEffect(() => {
    clearTimeout(t.current);
    const s = q.replace(/^@/, '').trim();
    if (value && s === value.pseudo) return;
    if (s.length < 2) { setList([]); return; }
    t.current = setTimeout(() => api('/users/search?q=' + encodeURIComponent(s)).then(d => { setList(d.users); setOpen(true); }).catch(() => {}), 220);
    return () => clearTimeout(t.current);
  }, [q, value]);
  return (
    <div className="pseudo-field">
      <div className="at-field"><span>@</span>
        <input className="field" value={q.replace(/^@/, '')} autoFocus={autoFocus} placeholder="pseudo de la personne" autoComplete="off" aria-label="Pseudo de la personne à inviter"
          onChange={e => { setQ(e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, '')); onPick(null); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} />
      </div>
      {open && list.length > 0 && (
        <ul className="suggest" role="listbox">{list.map(u => (
          <li key={u.pseudo}><button type="button" role="option" aria-selected={value?.pseudo === u.pseudo} onMouseDown={e => e.preventDefault()} onClick={() => { onPick(u); setQ('@' + u.pseudo); setOpen(false); }}>
            <b>{u.prenom}</b><span>@{u.pseudo}</span></button></li>
        ))}</ul>
      )}
      {value && <p className="picked"><Icon.check /> {value.prenom} (@{value.pseudo}) recevra l'invitation dans l'application.</p>}
    </div>
  );
}

// Assistant « Inviter à jouer » : 1. qui ? 2. qui choisit le jeu ? 3. c'est parti.
export default function InviteFlow({ me, setMe, onClose, onOpen, preset, to }) {
  const toast = useToast();
  const [who, setWho] = useState(to || null);
  const [chooser, setChooser] = useState(preset ? 'me' : null);
  const [mode, setMode] = useState(preset || null);
  const [busy, setBusy] = useState(false);
  const [gate, setGate] = useState(false);

  async function create(adultOk) {
    const m = chooser === 'them' ? 'open' : mode;
    if (!m) return toast('Choisis un jeu, ou laisse l\'autre choisir.', false);
    if (isAdult(m) && !me.adult && !adultOk) return setGate(true);
    setBusy(true);
    try {
      const d = await api('/games', { mode: m, qs: m === 'open' ? [] : pickQs(m) });
      if (who) {
        try { await api(`/games/${d.game.id}/invite-user`, { pseudo: who.pseudo }); toast(`Invitation envoyée à ${who.prenom}`); }
        catch (x) { toast(x.message, false); }
      }
      onOpen(d.game.id);
    } catch (x) { toast(x.message, false); setBusy(false); }
  }

  return (
    <>
    <Modal onClose={onClose} wide labelledBy="inv-title" title="Inviter à jouer" className="invite-modal"
      footer={<>
        <button className="btn ghost" onClick={onClose}>Annuler</button>
        <button className="btn" disabled={busy || !chooser || (chooser === 'me' && !mode)} onClick={() => create()}>{busy ? 'Création…' : who ? `Inviter ${who.prenom}` : 'Créer l\'invitation'}</button>
      </>}>

          <section className="step-box">
            <h3 className="step-title"><span>1</span>Qui veux-tu inviter ?</h3>
            <p className="muted">Écris son pseudo pour lui envoyer l'invitation dans l'application, ou passe : tu auras un lien à partager (WhatsApp, SMS…).</p>
            <PseudoField value={who} onPick={setWho} />
          </section>

          <section className="step-box">
            <h3 className="step-title"><span>2</span>Qui choisit le jeu ?</h3>
            <div className="choice-2">
              <button type="button" className={'choice' + (chooser === 'me' ? ' on' : '')} onClick={() => setChooser('me')}><Icon.grid /><b>Je choisis</b><span>Tu sélectionnes le jeu maintenant.</span></button>
              <button type="button" className={'choice' + (chooser === 'them' ? ' on' : '')} onClick={() => { setChooser('them'); setMode(null); }}><Icon.users /><b>On choisit ensemble</b><span>L'autre (ou toi) choisira le jeu dans la salle d'attente.</span></button>
            </div>
            {chooser === 'me' && (
              <div className="mini-games fade">{MODES.map(m => (
                <button type="button" key={m.id} className={'mini' + (mode === m.id ? ' on' : '')} onClick={() => setMode(m.id)}>
                  <span className="mini-ic" style={{ background: artOf(m.id) }}><GameIcon mode={m.id} /></span>
                  <span><b>{m.t}</b><small>{META[m.id].cat}{m.adult ? ' · 18+' : ''}</small></span>
                </button>
              ))}</div>
            )}
          </section>

    </Modal>
    {gate && <AgeGate onCancel={() => setGate(false)} onDone={u => { setMe(u); setGate(false); setTimeout(() => create(true), 0); }} />}
    </>
  );
}

// Invitations reçues : accepter (on entre dans la partie) ou refuser.
export function InvitesInbox({ onOpen, compact }) {
  const toast = useToast();
  const [list, setList] = useState([]);
  const load = () => api('/invites').then(d => setList(d.invites)).catch(() => {});
  useEffect(() => { load(); const t = setInterval(load, 20000); addEventListener('nd-notif', load); return () => { clearInterval(t); removeEventListener('nd-notif', load); }; }, []);
  if (!list.length) return null;
  const MODE_T = id => (MODES.find(m => m.id === id) || { t: 'un jeu à choisir ensemble' }).t;
  async function answer(inv, ok) {
    try { const d = await api(`/invites/${inv.id}/${ok ? 'accept' : 'decline'}`, {}); setList(l => l.filter(x => x.id !== inv.id)); if (ok) onOpen(d.gameId); else toast('Invitation refusée'); }
    catch (x) { toast(x.message, false); load(); }
  }
  return (
    <section className={'inbox' + (compact ? ' compact' : '')} aria-label="Invitations reçues">
      {list.map(inv => (
        <div key={inv.id} className="invite-item fade">
          <span className="mini-ic" style={{ background: artOf(inv.mode) }}><GameIcon mode={inv.mode} /></span>
          <div className="inv-txt"><b>{inv.fromPrenom} t'invite à jouer</b><span>{inv.mode === 'open' ? 'Vous choisirez le jeu ensemble' : MODE_T(inv.mode)} · @{inv.fromPseudo}</span></div>
          <div className="inv-act"><button className="btn sm" onClick={() => answer(inv, true)}>Rejoindre</button><button className="btn ghost sm" onClick={() => answer(inv, false)}>Refuser</button></div>
        </div>
      ))}
    </section>
  );
}

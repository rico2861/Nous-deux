import { useEffect, useRef, useState } from 'react';
import { MODES, pickQs, isAdult } from '../../shared/content.js';
import { api, artOf, META, useToast, Icon, GameIcon, Avatar } from '../lib.jsx';
import Modal from './Modal.jsx';
import AgeGate from './AgeGate.jsx';

// Champ « pseudo » avec suggestions : on tape @sar… et on choisit dans la liste.
export function PseudoField({ value, onPick, autoFocus, placeholder = 'Pseudo ou prénom' }) {
  const [q, setQ] = useState('');
  const [list, setList] = useState(null); // null = rien cherché encore
  const [busy, setBusy] = useState(false);
  const t = useRef(null);
  const seq = useRef(0);
  useEffect(() => {
    clearTimeout(t.current);
    const s = q.replace(/^@/, '').trim();
    if (s.length < 2) { setList(null); setBusy(false); return; }
    setBusy(true);
    const n = ++seq.current;
    t.current = setTimeout(() => api('/users/search?q=' + encodeURIComponent(s))
      .then(d => { if (n === seq.current) setList(d.users); })
      .catch(() => { if (n === seq.current) setList([]); })
      .finally(() => { if (n === seq.current) setBusy(false); }), 200);
    return () => clearTimeout(t.current);
  }, [q]);
  if (value) return (
    <div className="picked-user fade">
      <Avatar id={value.pseudo} name={value.prenom} />
      <span><b>{value.prenom}</b><small>@{value.pseudo}</small></span>
      <button type="button" className="link sm" onClick={() => { onPick(null); setQ(''); }}>Changer</button>
    </div>
  );
  const s = q.replace(/^@/, '').trim();
  return (
    <div className="pseudo-field">
      <div className="at-field"><Icon.search />
        <input className="field" type="search" value={q} autoFocus={autoFocus} placeholder={placeholder} autoComplete="off" autoCapitalize="off" spellCheck={false} enterKeyHint="search"
          aria-label="Rechercher un joueur par pseudo ou prénom" onChange={e => setQ(e.target.value.slice(0, 40))}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (list?.length) onPick(list[0]); } }} />
        {busy && <span className="spin" aria-hidden="true" />}
      </div>
      {s.length > 0 && s.length < 2 && <p className="small hint-line">Tape au moins 2 lettres.</p>}
      {list && list.length > 0 && (
        <ul className="results" role="listbox" aria-label="Joueurs trouvés">{list.map(u => (
          <li key={u.pseudo}><button type="button" role="option" aria-selected="false" onClick={() => onPick(u)}>
            <Avatar id={u.pseudo} name={u.prenom} />
            <span className="r-txt"><b>{u.prenom}</b><small>@{u.pseudo}</small></span>
            {u.known && <span className="badge soft">Déjà joué ensemble</span>}
            <span className="r-go">Choisir</span>
          </button></li>
        ))}</ul>
      )}
      {list && list.length === 0 && !busy && <p className="no-res">Aucun joueur trouvé pour « {s} ». Vérifie l'orthographe, ou envoie-lui plutôt le lien de la partie.</p>}
    </div>
  );
}

// Assistant « Inviter à jouer » : 0. gratuit ou avec mise ? 1. qui ? 2. quel jeu ? (3. combien chacun mise)
export default function InviteFlow({ me, setMe, onClose, onOpen, preset, to }) {
  const toast = useToast();
  const [who, setWho] = useState(to || null);
  const [chooser, setChooser] = useState(preset ? 'me' : null);
  const [mode, setMode] = useState(preset || null);
  const [busy, setBusy] = useState(false);
  const [gate, setGate] = useState(false);
  const [money, setMoney] = useState(false);
  const [stake, setStake] = useState(100);
  const [terms, setTerms] = useState(null);   // conditions calculées par le serveur
  const [ok, setOk] = useState(false);
  const stakeGames = terms?.games || [];
  const canStake = !!(mode && terms?.open && stakeGames.includes(mode));
  useEffect(() => {
    if (!money) return;
    const t = setTimeout(() => api(`/stakes/terms?mode=${mode || 'domino'}&players=2&stake=${Number(stake) || 0}`).then(setTerms).catch(() => setTerms(null)), 150);
    setOk(false);
    return () => clearTimeout(t);
  }, [money, mode, stake]);
  const pickMoney = v => { setMoney(v); if (v) { setChooser('me'); if (mode && terms?.games && !terms.games.includes(mode)) setMode(null); } };
  const avail = terms?.balance?.available;
  const n = Number(stake);
  const stakeOk = canStake && Number.isInteger(n) && n >= terms.min && n <= terms.max;
  const short = avail != null && avail < n;

  async function create(adultOk) {
    const m = chooser === 'them' ? 'open' : mode;
    if (!m) return toast('Choisis un jeu, ou laisse l\'autre choisir.', false);
    if (isAdult(m) && !me.adult && !adultOk) return setGate(true);
    setBusy(true);
    try {
      const d = money
        ? await api('/games', { mode: m, config: { players: 2, bots: 0 }, money: true, stake: n, acceptStake: n, acceptTerms: ok })
        : await api('/games', { mode: m, qs: m === 'open' ? [] : pickQs(m) });
      if (money) toast(`Ta mise de ${n} HTG est réservée`);
      if (who) {
        try { await api(`/games/${d.game.id}/invite-user`, { pseudo: who.pseudo }); toast(`Invitation envoyée à ${who.prenom}`); }
        catch (x) { toast(x.message, false); }
      }
      onOpen(d.game.id);
    } catch (x) { toast(x.message, false); setBusy(false); }
  }

  const ready = money ? stakeOk && ok && !short : chooser && (chooser !== 'me' || mode);
  const games = money ? MODES.filter(m => stakeGames.includes(m.id)) : MODES;
  return (
    <>
    <Modal onClose={onClose} wide labelledBy="inv-title" title="Inviter à jouer" className="invite-modal"
      footer={<>
        <button className="btn ghost" onClick={onClose}>Annuler</button>
        {money && short
          ? <a className="btn" href="/wallet?action=depot">Déposer de l'argent</a>
          : <button className="btn" disabled={busy || !ready} onClick={() => create()}>{busy ? 'Création…' : money ? `Miser ${n || 0} HTG et ${who ? `inviter ${who.prenom}` : 'créer le salon'}` : who ? `Inviter ${who.prenom}` : 'Créer l\'invitation'}</button>}
      </>}>

          <section className="step-box">
            <div className="mp-switch inv-switch" role="tablist" aria-label="Type de partie">
              <button type="button" role="tab" aria-selected={!money} className={!money ? 'on' : ''} onClick={() => pickMoney(false)}><Icon.swords />Gratuit</button>
              <button type="button" role="tab" aria-selected={money} className={money ? 'on' : ''} onClick={() => pickMoney(true)}><Icon.wallet />Avec mise</button>
            </div>
            {money && <p className="small muted inv-money-note">Chaque joueur mise le même montant, fixé par toi. Ton ami doit accepter et réserver sa mise pour entrer ; la partie ne démarre que quand tout le monde a misé.</p>}
            {money && terms && !terms.open && <div className="mp-off"><Icon.shield /><div><b>Les parties avec mise ne sont pas encore ouvertes</b><p className="small muted">L'administration doit d'abord les activer. Tu peux jouer gratuitement en attendant.</p></div></div>}
          </section>

          <section className="step-box">
            <h3 className="step-title"><span>1</span>Qui veux-tu inviter ?</h3>
            <p className="muted">Écris son pseudo pour lui envoyer l'invitation dans l'application, ou passe : tu auras un lien à partager (WhatsApp, SMS…).</p>
            <PseudoField value={who} onPick={setWho} />
          </section>

          <section className="step-box">
            <h3 className="step-title"><span>2</span>{money ? 'Quel jeu ?' : 'Qui choisit le jeu ?'}</h3>
            {!money && (
              <div className="choice-2">
                <button type="button" className={'choice' + (chooser === 'me' ? ' on' : '')} onClick={() => setChooser('me')}><Icon.grid /><b>Je choisis</b><span>Tu sélectionnes le jeu maintenant.</span></button>
                <button type="button" className={'choice' + (chooser === 'them' ? ' on' : '')} onClick={() => { setChooser('them'); setMode(null); }}><Icon.users /><b>On choisit ensemble</b><span>L'autre (ou toi) choisira le jeu dans la salle d'attente.</span></button>
              </div>
            )}
            {money && <p className="muted">Avec mise, le jeu est fixé maintenant : chacun accepte les mêmes conditions.</p>}
            {(money || chooser === 'me') && (
              <div className="mini-games fade">{games.map(m => (
                <button type="button" key={m.id} className={'mini' + (mode === m.id ? ' on' : '')} onClick={() => setMode(m.id)}>
                  <span className="mini-ic" style={{ background: artOf(m.id) }}><GameIcon mode={m.id} /></span>
                  <span><b>{m.t}</b><small>{META[m.id].cat}{m.adult ? ' · 18+' : ''}</small></span>
                </button>
              ))}</div>
            )}
          </section>

          {money && terms?.open && (
            <section className="step-box fade">
              <h3 className="step-title"><span>3</span>Combien chacun mise ?</h3>
              <div className="inv-stake-top">
                <label className="lbl" htmlFor="inv-stk">Mise par joueur (entre {terms.min} et {terms.max} HTG)</label>
                <span className="mp-avail">Disponible <b>{avail != null ? Number(avail).toLocaleString('fr-FR') : '…'} HTG</b></span>
              </div>
              <div className="wl-amount"><input id="inv-stk" className="field" type="number" inputMode="numeric" min={terms.min} max={terms.max} step="1" value={stake} onChange={e => setStake(e.target.value)} /><span>HTG</span></div>
              <div className="chip-row">{[25, 50, 100, 250, 500, 1000].filter(v => v >= terms.min && v <= terms.max).map(v => <button type="button" key={v} className={'chip sm' + (n === v ? ' on' : '')} onClick={() => setStake(v)}>{v}</button>)}</div>
              {!mode ? <p className="small muted">Choisis un jeu pour voir le gain.</p> : (
                <div className="pot-flow">
                  <span><small>Pot (2 joueurs × {n || 0})</small><b>{terms.terms.pot} HTG</b></span>
                  <span><small>Commission ({terms.terms.commissionPct} %)</small><b>− {terms.terms.commission} HTG</b></span>
                  <span className="net"><small>Le gagnant reçoit</small><b>{terms.terms.netPerWinner} HTG</b></span>
                </div>
              )}
              {short && <p className="small err-line">Solde insuffisant : il te manque {(n - avail).toLocaleString('fr-FR')} HTG.</p>}
              <p className="small muted">Ta mise est réservée tout de suite. Si ton ami ne mise pas, tu peux annuler le salon : ta mise t'est rendue en entier. Égalité ou partie annulée : chacun récupère sa mise.</p>
              {canStake && <label className="check-row"><input type="checkbox" checked={ok} onChange={e => setOk(e.target.checked)} /> J'accepte de miser {n || 0} HTG, et mon ami devra miser le même montant.</label>}
            </section>
          )}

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
          <div className="inv-txt"><b>{inv.fromPrenom} t'invite à jouer{inv.stake ? ` · mise ${inv.stake} HTG` : ''}</b><span>{inv.mode === 'open' ? 'Vous choisirez le jeu ensemble' : MODE_T(inv.mode)} · @{inv.fromPseudo}{inv.stake ? ' · tu dois miser le même montant pour entrer' : ''}</span></div>
          <div className="inv-act"><button className="btn sm" onClick={() => answer(inv, true)}>Rejoindre</button><button className="btn ghost sm" onClick={() => answer(inv, false)}>Refuser</button></div>
        </div>
      ))}
    </section>
  );
}

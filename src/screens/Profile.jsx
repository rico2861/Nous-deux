import { useEffect, useState } from 'react';
import { LevelCard, ResultsCard } from '../components/Social.jsx';
import Modal from '../components/Modal.jsx';
import { GENDERS } from '../../shared/profile.js';
import { api, useToast, Avatar, Icon } from '../lib.jsx';

function normalizeReferralData(value = {}) {
  const summary = value.summary && typeof value.summary === 'object' ? value.summary : {};
  const conversion = value.conversion && typeof value.conversion === 'object' ? value.conversion : {};
  return {
    ...value,
    code: typeof value.code === 'string' ? value.code : '',
    inviteUrl: typeof value.inviteUrl === 'string' ? value.inviteUrl : '',
    summary: {
      invited: Number(summary.invited) || 0,
      validated: Number(summary.validated) || 0,
      points: Number(summary.points) || 0,
    },
    referrals: Array.isArray(value.referrals) ? value.referrals : [],
    events: Array.isArray(value.events) ? value.events : [],
    conversion: {
      points: Number(conversion.points) || 0,
      htg: Number(conversion.htg) || 0,
      minPoints: Number(conversion.minPoints) || 100,
    },
    rewardBalanceHtg: Number(value.rewardBalanceHtg) || 0,
    enabled: value.enabled === true,
  };
}

function normalizeProfileData(value = {}) {
  const settings = value.settings && typeof value.settings === 'object' ? value.settings : {};
  const completion = value.completion && typeof value.completion === 'object' ? value.completion : {};
  return {
    ...value,
    sections: value.sections && typeof value.sections === 'object' ? value.sections : {},
    questions: Array.isArray(value.questions) ? value.questions : [],
    answers: value.answers && typeof value.answers === 'object' ? value.answers : {},
    completion: { ...completion, pct: Math.min(100, Math.max(0, Number(completion.pct) || 0)) },
    settings: {
      gender: null,
      consentPerso: true,
      consentAdmin: false,
      profilePrompts: true,
      mailReminders: true,
      ...settings,
    },
    history: Array.isArray(value.history) ? value.history : [],
    trophies: Array.isArray(value.trophies) ? value.trophies : [],
  };
}

async function copyText(value) {
  if (!value) return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch { /* utilise le mode de secours ci-dessous */ }
  try {
    const field = document.createElement('textarea');
    field.value = value;
    field.setAttribute('readonly', '');
    field.style.position = 'fixed';
    field.style.opacity = '0';
    document.body.appendChild(field);
    field.select();
    const copied = document.execCommand('copy');
    field.remove();
    return copied;
  } catch {
    return false;
  }
}

export default function Profile({ me, setMe, onLogout }) {
  const toast = useToast();
  const admin = me.role === 'admin';
  const [f, setF] = useState({ prenom: me?.prenom || '', nom: me?.nom || '', city: me?.city || '', pseudo: me?.pseudo || '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value }));
  const changed = f.prenom !== me.prenom || f.nom !== (me.nom || '') || f.city !== (me.city || '') || f.pseudo !== (me.pseudo || '');

  async function save(e) {
    e.preventDefault(); setErr('');
    if (!f.prenom.trim()) return setErr('Le prénom est obligatoire.');
    if (!/^[a-z0-9_.]{3,20}$/.test(f.pseudo.trim().toLowerCase())) return setErr('Pseudo : 3 à 20 caractères (lettres, chiffres, point, tiret bas).');
    setBusy(true);
    try { const d = await api('/profile', { prenom: f.prenom.trim(), nom: f.nom.trim(), city: f.city.trim(), pseudo: f.pseudo.trim().toLowerCase() }, 'PATCH'); setMe(d.user); setF(x => ({ ...x, pseudo: d.user.pseudo })); toast('Profil enregistré'); }
    catch (x) { setErr(x.message); }
    finally { setBusy(false); }
  }

  const [view, setView] = useState(admin ? 'info' : 'apercu');
  const [refData, setRefData] = useState(null);
  const [refError, setRefError] = useState('');
  const [refPoints, setRefPoints] = useState('');
  const [refBusy, setRefBusy] = useState(false);
  async function loadReferral() {
    setRefError('');
    try {
      const data = await api('/referrals/me');
      setRefData(normalizeReferralData(data));
    } catch (x) {
      setRefData(null);
      setRefError(x.message || 'Impossible de charger ton lien de parrainage.');
    }
  }
  useEffect(() => { if (!admin) loadReferral(); }, [admin]);
  const [st, setSt] = useState(null);
  const [bal, setBal] = useState(null);
  useEffect(() => { if (admin) return; api('/leaderboards?tab=general').then(d => setSt(d.me)).catch(() => {}); api('/wallet/balance').then(setBal).catch(() => {}); }, [admin]);
  const n = v => (v == null ? '…' : Number(v).toLocaleString('fr-FR', { maximumFractionDigits: 2 }));
  return (
    <div className="prof">
      <section className="prof-hero">
        <div className="prof-cover" aria-hidden="true" />
        <div className="prof-id">
          <Avatar id={me.id} name={me.prenom} size="lg" />
          <div className="prof-name">
            <h1 className="h2">{me.prenom} {me.nom}</h1>
            <p>@{me.pseudo}{me.city ? ` · ${me.city}` : ''}</p>
            <div className="prof-badges">
              <span className="prof-badge">{admin ? 'Administrateur' : 'Joueur'}</span>
              {me.adult && <span className="prof-badge ok"><Icon.shield />18+ vérifié</span>}
              {st?.rank && <span className="prof-badge gold"><Icon.medal />Rang #{st.rank}</span>}
            </div>
          </div>
          {!admin && <a className="btn sm" href="/wallet"><Icon.wallet />{bal?.balances ? `${n(bal.balances.available)} HTG` : 'Wallet'}</a>}
        </div>
        {!admin && (
          <div className="prof-stats">
            <div><small>Points</small><b>{n(st?.points)}</b></div>
            <div><small>Victoires</small><b className="w">{n(st?.wins)}</b></div>
            <div><small>Défaites</small><b>{n(st?.losses)}</b></div>
            <div><small>Taux</small><b>{st ? `${st.rate} %` : '…'}</b></div>
            <div><small>Tournois</small><b>{n(st?.tournaments)}</b></div>
            <div><small>Titres</small><b>{n(st?.tournamentsWon)}</b></div>
            <div><small>Gains</small><b className="w">{st ? `${n(st.rewards)} HTG` : '…'}</b></div>
          </div>
        )}
      </section>

      <nav className="prof-tabs" role="tablist" aria-label="Sections du profil">{(admin ? [['info', 'Informations', Icon.user], ['securite', 'Sécurité', Icon.shield]] : [['apercu', 'Aperçu', Icon.chart], ['info', 'Informations', Icon.user], ['profil', 'Mon profil', Icon.heart], ['prefs', 'Préférences', Icon.gear], ['securite', 'Sécurité', Icon.shield], ['parrainage', 'Parrainage', Icon.users]]).map(([k, l, Ic]) => <button key={k} role="tab" aria-selected={view === k} className={view === k ? 'on' : ''} onClick={() => setView(k)}><Ic />{l}</button>)}</nav>
      {!admin && ['apercu', 'profil', 'prefs'].includes(view) && <Extras toast={toast} view={view} />}
      {!admin && view === 'apercu' && <ReferralSummary data={refData} error={refError} reload={loadReferral} toast={toast} onOpen={() => setView('parrainage')} />}
      {!admin && view === 'parrainage' && <section className="card prof-card">
        <h2 className="h3">Parrainage & récompenses</h2>
        {!refData ? <div><p className="muted">{refError || 'Chargement de tes informations de parrainage…'}</p>{refError && <button className="btn sm ghost" onClick={loadReferral}>Réessayer</button>}</div> : <>
          <p className="muted">Invite tes amis. Aucun point n’est accordé à l’inscription : ton filleul doit effectuer un premier dépôt confirmé puis terminer une première partie payante. La récompense dépend du palier de dépôt et de la contribution nette vérifiée.</p>
          <div className="two">
            <div><small className="muted">Ton code</small><b>{refData.code}</b><button className="btn sm" onClick={async () => { const ok = await copyText(refData.code); toast(ok ? 'Code copié' : 'Copie impossible sur cet appareil.', ok); }}>Copier le code</button></div>
            <div><small className="muted">Lien d’invitation</small><input className="field" readOnly value={refData.inviteUrl} /><button className="btn sm" onClick={async () => { const ok = await copyText(refData.inviteUrl); toast(ok ? 'Lien copié' : 'Copie impossible sur cet appareil.', ok); }}>Copier le lien</button></div>
          </div>
          <div className="prof-stats">
            <div><small>Invités</small><b>{refData.summary.invited}</b></div>
            <div><small>Validés</small><b>{refData.summary.validated}</b></div>
            <div><small>Points disponibles</small><b>{refData.summary.points}</b></div>
            <div><small>Récompenses converties</small><b>{n(refData.rewardBalanceHtg)} HTG</b></div>
          </div>
          <h3 className="sect">Convertir les points</h3>
          <p className="small muted">Taux : {refData.conversion.points} points = {refData.conversion.htg} HTG. Le solde converti est retirable sans obligation de jouer les 75 % des dépôts, sous réserve des contrôles habituels de retrait et de la réserve disponible.</p>
          <div className="row"><input className="field" type="number" min={refData.conversion.minPoints} value={refPoints} onChange={e => setRefPoints(e.target.value)} placeholder="Nombre de points" /><button className="btn" disabled={refBusy || !refData.enabled || !refPoints} onClick={async () => { setRefBusy(true); try { await api('/referrals/convert', { points: Number(refPoints) }); toast('Conversion effectuée'); setRefPoints(''); setRefData(normalizeReferralData(await api('/referrals/me'))); } catch(e) { toast(e.message, false); } finally { setRefBusy(false); } }}>{refBusy ? 'Patiente…' : 'Convertir'}</button></div>
          <h3 className="sect">Mes invitations</h3>
          {refData.referrals.length ? <ul className="adm-list">{refData.referrals.map(x => <li key={x.id}><span><b>{x.pseudo}</b><small className="muted">{new Date(x.createdAt).toLocaleDateString('fr-FR')}</small></span><span>{x.status === 'validated' ? x.points + ' points' : x.status === 'pending' ? 'En vérification' : 'Refusé'}</span></li>)}</ul> : <p className="muted">Tu n’as pas encore invité de joueur.</p>}
        </>}
      </section>}
      <div className="prof-grid">
        {view === 'info' && <form className="card prof-card" onSubmit={save} noValidate>
          <h2 className="h3">Mes informations</h2>
          <p className="muted">Ton prénom est visible par les personnes avec qui tu joues.</p>
          <div className="two">
            <div><label className="lbl" htmlFor="pp">Prénom</label><input className="field" id="pp" maxLength={30} value={f.prenom} onChange={set('prenom')} /></div>
            <div><label className="lbl" htmlFor="pn">Nom</label><input className="field" id="pn" maxLength={40} value={f.nom} onChange={set('nom')} /></div>
          </div>
          <label className="lbl" htmlFor="ps">Ton pseudo</label>
          <div className="at-field locked"><span>@</span><input className="field" id="ps" value={f.pseudo} readOnly aria-readonly="true" aria-describedby="ps-hint" /></div>
          <p className="small muted" id="ps-hint">Ton identifiant sur Nous deux : c'est grâce à lui qu'on te trouve et qu'on t'invite. Il est attribué à l'inscription et ne peut pas être modifié.</p>
          <label className="lbl" htmlFor="pc">Ville</label>
          <input className="field" id="pc" maxLength={40} value={f.city} onChange={set('city')} placeholder="Facultatif" />
          {err && <p className="err">{err}</p>}
          <button className="btn full" style={{ marginTop: 16 }} disabled={busy || !changed}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
        </form>}

        {view === 'securite' && <div className="card prof-card">
          <h2 className="h3">Confidentialité et sécurité</h2>
          <ul className="checks">
            <li><Icon.shield />Ton mot de passe est chiffré : il n'est jamais stocké en clair.</li>
            <li><Icon.check />Rien n'est gardé dans ce navigateur après la fermeture de la fenêtre, sauf si tu as coché « Se souvenir de moi ».</li>
            <li><Icon.check />Tes réponses ne sont visibles que par les joueurs de tes parties et par l'administrateur.</li>
          </ul>
          <p className="small" style={{ marginBottom: 12 }}>Identifiant de compte : <code>{me.id}</code>{me.adult ? ' · jeux 18+ activés' : ''}</p>
          <button className="btn ghost full" onClick={onLogout}><Icon.logout />Se déconnecter</button>
        </div>}
      </div>
    </div>
  );
}


function ReferralSummary({ data, error, reload, toast, onOpen }) {
  async function copy(value, label) {
    const ok = await copyText(value);
    toast(ok ? label + ' copié' : 'Copie impossible sur cet appareil. Sélectionne le texte pour le copier.', ok);
  }
  return (
    <section className="card prof-card referral-summary">
      <div className="card-head">
        <div><h2 className="h3">Invite tes amis</h2><p className="small muted">Ton code et ton lien de parrainage sont prêts à partager.</p></div>
        <span className="prof-badge"><Icon.users /> Parrainage</span>
      </div>
      {!data ? <div><p className="muted">{error || 'Chargement de ton lien de parrainage…'}</p>{error && <button className="btn sm ghost" onClick={reload}>Réessayer</button>}</div> : <>
        <div className="two referral-summary-fields">
          <div><label className="lbl">Ton code personnel</label><div className="at-field"><input className="field" readOnly value={data.code} aria-label="Code de parrainage" /><button className="btn sm" onClick={() => copy(data.code, 'Code')}>Copier</button></div></div>
          <div><label className="lbl">Ton lien d’invitation</label><div className="at-field"><input className="field" readOnly value={data.inviteUrl} aria-label="Lien de parrainage" /><button className="btn sm" onClick={() => copy(data.inviteUrl, 'Lien')}>Copier</button></div></div>
        </div>
        <div className="referral-summary-bottom"><span className="small muted">{data.summary.invited} invité(s) · {data.summary.validated} validé(s) · {data.summary.points} point(s)</span><button className="btn ghost sm" onClick={onOpen}>Voir mon programme <Icon.chevronRight /></button></div>
      </>}
    </section>
  );
}

/* Mon profil Nous deux (facultatif), mon niveau, ma confidentialité, mes joueurs bloqués */
function Extras({ toast, view }) {
  const [d, setD] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [blocks, setBlocks] = useState([]);
  const [res, setRes] = useState(null);
  useEffect(() => { api('/me/results').then(setRes).catch(() => {}); }, []);
  const [edit, setEdit] = useState(null);
  const [text, setText] = useState('');
  const load = async () => {
    setLoadError('');
    try {
      const [profile, blockData] = await Promise.all([
        api('/me/profile'),
        api('/blocks').catch(() => ({ blocks: [] })),
      ]);
      setD(normalizeProfileData(profile));
      setBlocks(Array.isArray(blockData.blocks) ? blockData.blocks : []);
    } catch (x) {
      setLoadError(x.message || 'Impossible de charger les informations du profil.');
    }
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return <section className="card prof-card profile-load-state"><p className="muted">{loadError || 'Chargement de ton profil…'}</p>{loadError && <button className="btn sm ghost" onClick={load}>Réessayer</button>}</section>;
  const setting = async patch => { try { await api('/me/settings', patch); load(); toast('Réglage enregistré'); } catch (x) { toast(x.message, false); } };
  const answer = async (key, body) => { try { await api('/me/profile', { key, ...body }); setEdit(null); setText(''); load(); } catch (x) { toast(x.message, false); } };
  const bySec = Object.entries(d.sections).map(([k, label]) => [label, d.questions.filter(q => q.section === k)]).filter(([, l]) => l.length);
  if (view === 'apercu') return (
    <div className="prof-grid">
      <LevelCard level={d.level} trophies={d.trophies} />
      {res ? <ResultsCard r={res} /> : <section className="card prof-card"><h2 className="h3">Mes résultats</h2><p className="muted">Joue tes premières parties : tes résultats apparaîtront ici.</p></section>}
    </div>
  );
  if (view === 'prefs') return (
    <div className="prof-grid">
      <section className="card prof-card">
          <h2 className="h3">Sexe</h2>
          <p className="muted">Facultatif. S'il est renseigné, il est visible sur ton profil public et dans le réseau.</p>
          <div className="chips wrap">{[[null, 'Ne pas préciser'], ...Object.entries(GENDERS)].map(([k, l]) => <button key={l} className="chip" aria-pressed={d.settings.gender === k} onClick={() => setting({ gender: k })}>{l}</button>)}</div>
          <h2 className="h3" style={{ marginTop: 18 }}>Apparence</h2>
          <Theme />
      </section>
      <Prefs d={d} setting={setting} load={load} toast={toast} blocks={blocks} />
    </div>
  );
  return (
    <>
      <section className="card prof-card profile-questionnaire">
        <div className="profile-section-heading"><div><span className="profile-eyebrow">PERSONNALISATION</span><h2 className="h3">Mon profil Nous Deux</h2><p className="muted">Quelques réponses pour mieux te connaître et enrichir ton expérience.</p></div><div className="profile-completion"><strong>{d.completion.pct}%</strong><span>complété</span></div></div>
        <div className="profile-progress"><span style={{ width: d.completion.pct + '%' }} /></div>
        <p className="small muted">Toutes les questions sont facultatives. Tu peux modifier ou effacer tes réponses à tout moment.</p>
        {bySec.map(([label, list]) => (
          <div key={label} className="pq-sec">
            <h3 className="sect">{label}</h3>
            {list.map(q => { const a = d.answers[q.key]; return (
              <div key={q.key} className="pq-row">
                <div><b>{q.q}</b><small className="muted">{a?.value ? a.value : a?.skipped ? 'Passée' : 'Pas encore répondu'}</small></div>
                <div className="pq-row-actions"><button className="btn ghost sm" onClick={() => { setEdit(q.key); setText(a?.value || ''); }}>{a?.value ? 'Modifier' : 'Répondre'}</button>{a && <button className="link sm" onClick={() => answer(q.key, { clear: true })}>Effacer</button>}</div>
                {edit === q.key && <Modal title={q.q} labelledBy="profile-answer-title" onClose={() => setEdit(null)} className="profile-edit-modal" footer={<><button className="btn ghost" onClick={() => setEdit(null)}>Annuler</button><button className="btn" disabled={q.text && !text.trim()} onClick={() => answer(q.key, { value: q.text ? text.trim() : text })}>Enregistrer</button></>}>
                  {q.text
                    ? <label className="profile-modal-field"><span className="lbl">Ta réponse</span><textarea className="field" rows={4} maxLength={200} value={text} onChange={e => setText(e.target.value)} autoFocus placeholder="Écris ta réponse…" /><small className="muted">{text.length}/200 caractères</small></label>
                    : <div className="profile-choice-grid">{(Array.isArray(q.options) ? q.options : []).map(o => <button key={o} className="profile-choice" aria-pressed={text === o} onClick={() => setText(o)}>{o}</button>)}</div>}
                </Modal>}
              </div>
            ); })}
          </div>
        ))}
        {d.history.length > 0 && <details className="pq-hist"><summary>Historique de mes réponses</summary><ul>{d.history.map((h, i) => <li key={i} className="small">{new Date(h.at).toLocaleDateString('fr-FR')} · {d.questions.find(q => q.key === h.key)?.q} → {h.value}</li>)}</ul></details>}
      </section>
    </>
  );
}

function Prefs({ d, setting, load, toast, blocks }) {
  return (
    <>
        <section className="card prof-card">
          <h2 className="h3">Mes préférences</h2>
          <label className="check-row"><input type="checkbox" checked={d.settings.consentPerso} onChange={e => setting({ consentPerso: e.target.checked })} /> Utiliser mes parties et mon profil pour me recommander des jeux.</label>
          <label className="check-row"><input type="checkbox" checked={d.settings.profilePrompts} onChange={e => setting({ profilePrompts: e.target.checked })} /> Me proposer parfois une question facultative après une partie.</label>
          <label className="check-row"><input type="checkbox" checked={d.settings.mailReminders} onChange={e => setting({ mailReminders: e.target.checked })} /> Recevoir un rappel par e-mail quand une partie m'attend (au plus un par jour).</label>
          <button className="btn ghost sm" onClick={async () => { if (confirm('Effacer toutes tes réponses de profil et leur historique ?')) { await api('/me/profile/erase', {}); load(); toast('Profil effacé'); } }}>Effacer tout mon profil</button>
        </section>
        <section className="card prof-card">
          <h2 className="h3">Joueurs bloqués</h2>
          {!blocks.length ? <p className="muted">Personne. Bloquer quelqu'un depuis son profil le rend invisible pour toi, et toi pour lui.</p> : (
            <ul className="player-list">{blocks.map(b => <li key={b.pseudo} className="player-item"><span className="pl-txt"><b>{b.prenom}</b><small className="pseudo">@{b.pseudo}</small></span><button className="btn sm ghost" onClick={async () => { await api(`/users/${b.pseudo}/unblock`, {}); load(); }}>Débloquer</button></li>)}</ul>
          )}
        </section>
    </>
  );
}

// thème : automatique (comme le téléphone), clair ou sombre ; gardé sur cet appareil
export function applyTheme(t) { try { if (t === 'light' || t === 'dark') { localStorage.setItem('nd-theme', t); document.documentElement.dataset.theme = t; } else { localStorage.removeItem('nd-theme'); delete document.documentElement.dataset.theme; } } catch { /* stockage indisponible */ } }
function Theme() {
  const [t, setT] = useState(() => { try { return localStorage.getItem('nd-theme') || 'auto'; } catch { return 'auto'; } });
  return <div className="chips wrap" role="group" aria-label="Apparence">{[['auto', 'Automatique'], ['light', 'Clair'], ['dark', 'Sombre']].map(([k, l]) => <button key={k} className="chip" aria-pressed={t === k} onClick={() => { setT(k); applyTheme(k); }}>{l}</button>)}</div>;
}

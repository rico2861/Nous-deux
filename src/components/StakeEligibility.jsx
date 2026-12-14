import { useState } from 'react';
import { api, useToast, Icon } from '../lib.jsx';

// Avant de miser : 18 ans confirmés et pays indiqué. Le joueur règle ça ici, sans quitter l'écran.
export default function StakeEligibility({ why = [], country, onDone }) {
  const toast = useToast();
  const [c, setC] = useState(country || 'HT');
  const [busy, setBusy] = useState(false);
  const needAdult = why.some(w => /18 ans/.test(w));
  const needCountry = !country;
  const blocked = why.filter(w => !/18 ans|pays de résidence/.test(w));
  const [adult, setAdult] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      if (needCountry) await api('/wallet/profile', { country: c });
      let user;
      if (needAdult) user = (await api('/profile/adult', { confirm: true })).user;
      await onDone?.(user);
    } catch (x) { toast(x.message, false); }
    setBusy(false);
  };
  if (blocked.length) return <div className="mp-off"><Icon.shield /><div><b>Mise impossible pour ce compte</b><p className="small muted">{blocked.join(' ')}</p></div></div>;
  return (
    <div className="stake-elig">
      <p className="stake-elig-t"><Icon.shield /><b>Avant ta première mise</b></p>
      {needCountry && (
        <label className="stake-elig-row"><span>Pays de résidence</span>
          <select className="field" value={c} onChange={e => setC(e.target.value)}>
            <option value="HT">Haïti</option><option value="US">États-Unis</option><option value="CA">Canada</option><option value="FR">France</option><option value="DO">République dominicaine</option>
          </select>
        </label>
      )}
      {needAdult && <label className="check-row"><input type="checkbox" checked={adult} onChange={e => setAdult(e.target.checked)} /> Je confirme avoir 18 ans ou plus. Les mises en argent sont interdites aux mineurs.</label>}
      <button type="button" className="btn sm" disabled={busy || (needAdult && !adult)} onClick={go}>{busy ? 'Enregistrement…' : 'Valider'}</button>
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { api, burst, useToast, Avatar, Icon, store } from '../../lib.jsx';
import { suggestion } from '../../../shared/gen.js';
import { PhotoPicker, Photo } from '../../components/Photo.jsx';
import { MORE, SoftResults, Gallery, MashStory } from '../LiveMore.jsx';
import { Outcome, HeadToHead } from '../../components/Social.jsx';
import { EMOJIS, GRACE, buzz, uid, sec, fmt, comma, split, itemOf, lateText, HANDS, HAND_NAMES, TIER, TIER_INFO, tierItem, KIND, CARD, kindOf, TV_GAMES, LEVEL_GAMES, VERDICT, TRUTH } from './util.jsx';
import { NeverReveal } from './Never.jsx';
import { KnowReveal } from './Know.jsx';
import { RpsReveal, WyrReveal, TruthReveal } from './Duels.jsx';

/* La révélation d'une manche : les choix de chacun, les points, les réactions, la justification */
export function RevealCard({ C, G, L, players, me, nameOf, act, busy, res, talkOpen }) {
  const it = itemOf(G, res.r);
  const [theme, q] = C.question(it, res.r, L);
  const opts = C.options(it, players, me);
  const myReact = L.reactions[res.r + ':' + me.id];
  const late = players.filter(p => res.a[p.id] == null);
  const mySay = L.says[res.r + ':' + me.id];
  const [text, setText] = useState('');
  return (
    <div className={'lv-reveal fade' + (res.match ? ' ok' : ' ko')}>
      <span className="tag">{C.tag(res.r, L)}{theme ? ' · ' + theme : ''}</span>
      {MORE[L.game] ? (C.revealTitle ? <h2>{C.revealTitle(res, G, itemOf)}</h2> : !C.noQ && <h2>{q}</h2>) : !TV_GAMES.includes(L.game) && <h2>{q}</h2>}
      <div className={'lv-opts' + (opts[0]?.player ? ' who n' + opts.length : '')}>
        {!['know', 'rps', 'wyrhot', 'truth', 'avhot'].includes(L.game) && !MORE[L.game] && opts.map((o, k) => {
          const who = players.filter(p => res.a[p.id] === k);
          return (
            <div key={k} className={'lv-opt shown' + (o.player ? ' lv-person' : '') + (who.length ? ' sel' : ' off')}>
              {o.player && <Avatar id={o.player.id} name={o.player.name} />}
              <span>{o.label}</span>
              <span className="lv-avs">{who.map(p => <Avatar key={p.id} id={p.id} name={p.name} />)}</span>
            </div>
          );
        })}
      </div>
      {MORE[L.game] ? (() => { const Rv = MORE[L.game].Reveal; return <Rv res={res} it={it} players={players} me={me} nameOf={nameOf} crowd={L.crowd?.[res.r]} />; })() : L.game === 'never' ? <NeverReveal res={res} players={players} me={me} nameOf={nameOf} /> : L.game === 'know' ? <KnowReveal res={res} it={it} players={players} me={me} nameOf={nameOf} /> : L.game === 'rps' ? <RpsReveal res={res} players={players} me={me} /> : TV_GAMES.includes(L.game) ? <TruthReveal res={res} players={players} me={me} nameOf={nameOf} /> : L.game === 'wyrhot' ? <WyrReveal res={res} it={tierItem(it, L, res.r)} players={players} me={me} nameOf={nameOf} /> : (
      <p className="lv-verdict" role="status">
        {res.match ? C.good(res, players, me) : late.length ? <><b>Trop tard…</b> {lateText(late, players.length, me.id, nameOf)}</> : C.bad(res, players, me)}
      </p>)}
      {C.talk && (L.game === 'know' ? res.open : !res.match && (!late.length || L.game === 'never')) && (
        <div className="lv-talk">
          {players.filter(p => L.says[res.r + ':' + p.id]).map(p => <p key={p.id} className="lv-say"><b>{nameOf(p.id)}</b> « {L.says[res.r + ':' + p.id]} »</p>)}
          {talkOpen && !mySay && (
            <form className="lv-say-form" onSubmit={async e => { e.preventDefault(); if (text.trim().length >= 2 && (await act('say', { round: res.r, text }))) setText(''); }}>
              <input className="field" maxLength={L.game === 'never' ? 140 : 100} value={text} onChange={e => setText(e.target.value)} placeholder={C.talkHint || 'Justifie-toi en une phrase…'} aria-label="Ton message" />
              <button className="btn" disabled={busy || text.trim().length < 2}>Envoyer</button>
            </form>
          )}
        </div>
      )}
      <div className="lv-react">
        {EMOJIS.map(e => <button key={e} className={'lv-emo' + (myReact === e ? ' on' : '')} disabled={!!myReact} onClick={() => act('react', { round: res.r, emoji: e })} aria-label={'Réagir ' + e}>{e}</button>)}
        {players.filter(p => p.id !== me.id && L.reactions[res.r + ':' + p.id]).map(p => <span key={p.id} className="lv-got">{p.name} : {L.reactions[res.r + ':' + p.id]}</span>)}
      </div>
    </div>
  );
}

export function Results({ C, G, L, players, me, nameOf, top, onOpen, onExit, toast, id }) {
  const total = L.score.total;
  const beaten = L.record == null ? null : total > L.record;
  useEffect(() => { if (beaten || L.record == null) burst(beaten ? 90 : 50); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [shown, setShown] = useState(0);
  useEffect(() => { // le compteur défile jusqu'au total
    if (matchMedia?.('(prefers-reduced-motion: reduce)').matches) return setShown(total);
    let raf, t0;
    const run = t => { t0 ??= t; const k = Math.min(1, (t - t0) / 1500); setShown(Math.round(total * (1 - (1 - k) ** 3))); if (k < 1) raf = requestAnimationFrame(run); };
    raf = requestAnimationFrame(run);
    return () => cancelAnimationFrame(raf);
  }, [total]);
  const best = useMemo(() => L.results.filter(x => x.match).sort((a, b) => b.points - a.points)[0], [L.results]);
  async function rematch() { try { const d = await api(`/games/${id}/rematch`, {}); onOpen(d.id); } catch (x) { toast(x.message, false); } }
  const other = players.find(p => p.id !== me.id);
  const pickText = (x, p) => { const c = x.a[p.id]; return c == null ? '—' : C.pick(itemOf(G, x.r), c, players, me); };
  const who = L.game === 'who';
  if (C.noScore) return <SoftResults {...{ C, G, L, players, me, nameOf, top, onOpen, onExit, rematch, other, itemOf }} />;
  if (C.duel) return <DuelResults {...{ C, G, L, players, me, nameOf, top, onOpen, onExit, rematch, other, pickText, id }} />;
  const named = p => L.stats?.[p.id]?.named || 0;
  const top2 = who ? players.slice().sort((a, b) => named(b) - named(a)) : [];
  const most = who && top2.length && (top2.length < 2 || named(top2[0]) > named(top2[1])) ? top2[0] : null;
  return (
    <div className="room lv">{top}
      <div className="card lv-end fade">
        <span className="lv-kicker">{L.rhythm === 'live' ? 'Partie en direct' : 'Partie à votre rythme'}</span>
        <h2 className="lv-title">{L.title}</h2>
        <strong className="lv-big">{fmt(shown)}<small> points</small></strong>
        <p className="lv-rec">{L.record == null ? 'Premier score enregistré pour votre duo.' : beaten ? `Nouveau record ! L'ancien : ${fmt(L.record)}.` : `Votre record : ${fmt(L.record)}.`}</p>
        <div className="lv-stats">
          <span><b>{L.score.matches}<small> / {L.n}</small></b><small>{who ? 'verdicts communs' : 'accords'}</small></span>
          {!who && <span><b>{L.score.best}</b><small>meilleure série</small></span>}
          {!who && L.game === 'tot' && L.rhythm === 'live' && players.map(p => <span key={p.id}><b>{L.stats?.[p.id]?.avg_ms != null ? comma((L.stats[p.id].avg_ms / 1000).toFixed(1)) + ' s' : '—'}</b><small>vitesse de {p.id === me.id ? 'toi' : p.name}</small></span>)}
          {who && players.map(p => <span key={p.id}><b>{L.stats?.[p.id]?.named ?? 0}</b><small>désignations · {p.id === me.id ? 'toi' : p.name}</small></span>)}
          {who && players.map(p => <span key={p.id + 's'}><b>{L.stats?.[p.id]?.self ?? 0}</b><small>aveux · {p.id === me.id ? 'toi' : p.name}</small></span>)}
        </div>
        {who && <p className="small">{most ? <>Le plus souvent désigné : <b>{most.id === me.id ? 'toi' : most.name}</b>.</> : 'Autant désignés l\'un que l\'autre.'}</p>}
        {C.story && <MashStory L={L} G={G} itemOf={itemOf} />}
        {!who && best && !C.story && <p className="small">Moment fort : manche {best.r + 1}, {C.pick(itemOf(G, best.r), Object.values(best.a)[0], players, me)} pour tous les deux, +{best.points}.</p>}
        <div className="row">
          {G.nextId ? <button className="btn" onClick={() => onOpen(G.nextId)}>{other?.name || 'L\'autre'} veut une revanche</button> : <button className="btn" onClick={rematch}>Revanche</button>}
          <button className="btn ghost" onClick={onExit}>Autre jeu</button>
        </div>
      </div>
      <div className="card lv-log">
        <h3 className="h3">Les {L.n} manches</h3>
        <ol>{L.results.map(x => { const it = itemOf(G, x.r); const [th, q] = C.question(it, x.r, L); return (
          <li key={x.r} className={x.match ? 'ok' : ''}><span>{th ? th + ' : ' : ''}{q}</span><span className="small">{players.map(p => `${nameOf(p.id)}${who ? ' → ' : ' : '}${pickText(x, p)}`).join(' · ')}</span><b>{x.points ? '+' + x.points : '0'}</b></li>
        ); })}</ol>
      </div>
    </div>
  );
}

/* Fin d'un jeu en duel (Je n'ai jamais) : un vainqueur, le score de chacun, des statistiques ludiques */
export function DuelResults({ C, G, L, players, me, nameOf, top, onOpen, onExit, rematch, other, pickText, id }) {
  const w = L.stats?.winner ? players.find(p => p.id === L.stats.winner) : null;
  // écran de fin une seule fois par partie (gardé pour l'onglet)
  const [oc, setOc] = useState(() => !store.get('nd-oc-' + id, false) && players.some(p => p.id === me.id));
  const closeOc = () => { setOc(false); store.set('nd-oc-' + id, true); };
  const sc = players.length === 2 && other ? `${fmt(L.score.per?.[me.id] || 0)} – ${fmt(L.score.per?.[other.id] || 0)}` : null;
  useEffect(() => { if (w?.id === me.id) burst(90); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const st = p => L.stats?.[p.id] || {};
  return (
    <div className="room lv">{top}
      {oc && <Outcome kind={!w ? 'draw' : w.id === me.id ? 'win' : 'lose'} title={!w ? 'Égalité' : w.id === me.id ? 'Gagné !' : 'Perdu'} score={sc} sub={!w ? 'Impossible de vous départager.' : w.id === me.id ? L.title : `${w.name} l'emporte cette fois.`} onClose={closeOc} />}
      <div className="card lv-end fade">
        <span className="lv-kicker">{w ? L.title : C.kicker}</span>
        <h2 className="lv-title">{w ? (w.id === me.id ? 'Tu l\'emportes !' : `${w.name} l'emporte !`) : 'Égalité parfaite'}</h2>
        <div className="lv-duel">
          {players.map(p => (
            <span key={p.id} className={w?.id === p.id ? 'win' : ''}><Avatar id={p.id} name={p.name} /><b>{fmt(L.score.per?.[p.id] || 0)}</b><small>{p.id === me.id ? 'toi' : p.name}</small></span>
          ))}
        </div>
        {C.note && <p className="small">{C.note}</p>}
        <div className="lv-stats">
          {C.stats && C.stats(st(players[0]), players[0]).map((_, k) => players.map(p => { const [v, label] = C.stats(st(p), p)[k]; return <span key={p.id + k}><b>{v}</b><small>{label} · {p.id === me.id ? 'toi' : p.name}</small></span>; }))}
        </div>
        <div className="row">
          {G.nextId ? <button className="btn" onClick={() => onOpen(G.nextId)}>{other?.name || 'L\'autre'} veut une revanche</button> : <button className="btn" onClick={rematch}>Revanche</button>}
          <button className="btn ghost" onClick={onExit}>Autre jeu</button>
        </div>
      </div>
      <div className="card lv-log">
        <h3 className="h3">{L.game === 'never' ? `Les ${L.n} confessions` : L.game === 'rps' ? `Les ${L.results.length} coups` : TV_GAMES.includes(L.game) ? `Les ${L.n} tours` : `Les ${L.n} manches`}</h3>
        <ol>{L.results.map(x => { const q = TV_GAMES.includes(L.game) ? `Tour ${x.r + 1} · ${nameOf(x.tv?.doers?.[0])}` : L.game === 'rps' ? `Coup ${x.r + 1}${x.flip ? ' (inversé)' : ''}` : L.game === 'wyrhot' ? (x.skipped ? `Manche ${x.r + 1}` : tierItem(itemOf(G, x.r), L, x.r).q) : C.question(itemOf(G, x.r))[1]; return (
          <li key={x.r}><span>{q}</span><span className="small">{C.log ? C.log(x, players, nameOf) : logLine(L.game, x, G, players, nameOf)}{Object.keys(L.says).some(k => k.startsWith(x.r + ':')) ? ' · anecdote' : ''}</span><b>{players.map(p => '+' + (x.per?.[p.id] || 0)).join(' / ')}</b></li>
        ); })}</ol>
      </div>
      {players.length === 2 && <HeadToHead id={id} me={me} players={players} />}
      {C.gallery && <Gallery L={L} players={players} />}
    </div>
  );
}

// une ligne de l'historique d'un duel
export function logLine(game, x, G, players, nameOf) {
  if (TV_GAMES.includes(game)) { const tv = x.tv; if (!tv) return '—'; return `${tv.spun ? 'Roue · ' : ''}${kindOf(tv)}${tv.swap ? ' (surprise)' : ''} : « ${tv.prompt || '…'} » · ` + tv.doers.map(d => `${nameOf(d)} ${x.done?.[d]?.answer?.pass ? 'a passé' : x.done?.[d]?.ok ? '✓' : '✗'}`).join(' · '); }
  if (game === 'wyrhot') { if (x.skipped) return 'Manche passée'; const it = itemOf(G, x.r); const o = (it.tiers ? it.tiers[x.tier] : it).o || []; return players.map(p => `${nameOf(p.id)} : ${x.a[p.id] != null ? o[x.a[p.id]] : '—'}${x.pred?.[p.id] ? ' ✓' : ''}`).join(' · ') + (x.match ? ' · même envie' : ''); }
  if (game === 'rps') return players.map(p => `${nameOf(p.id)} ${x.a[p.id] != null ? HANDS[x.a[p.id]] : '—'}`).join(' · ') + (x.flip ? ' · inversé' : '') + ' → ' + (x.win ? nameOf(x.win) : 'égalité');
  if (game === 'never') return players.map(p => { const c = x.claims?.[p.id]; return `${nameOf(p.id)} : ${c ? TRUTH[c.truth].toLowerCase() + (c.bluff ? ' (bluff)' : '') : '—'}`; }).join(' · ');
  if (['riddle', 'fid'].includes(game)) { const it = itemOf(G, x.r); return players.map(p => `${nameOf(p.id)} : ${x.a[p.id] != null ? it.o?.[x.a[p.id]] : '—'}${x.pred?.[p.id] ? ' ✓' : ''}`).join(' · '); }
  if (x.open) return players.map(p => { const o = x.open[p.id]; return o && o.guess ? `${nameOf(p.id)} pensait « ${o.guess} » (${VERDICT[o.verdict] || 'sans verdict'})` : `${nameOf(p.id)} : —`; }).join(' · ');
  const it = itemOf(G, x.r);
  return `${nameOf(x.cible)} : ${x.answer != null ? it.o?.[x.answer] : '—'} · ` + players.filter(p => x.guesses?.[p.id]).map(p => { const g = x.guesses[p.id]; return `${nameOf(p.id)} : ${g.c != null ? it.o?.[g.c] : '—'}${g.right ? ' ✓' : ''}`; }).join(' · ');
}


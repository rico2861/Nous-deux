import { useEffect, useState } from 'react';
import { api, Avatar, Icon } from '../lib.jsx';
import { Medal, TrophyArt } from '../art.jsx';
import { EmptyState } from '../components/ui.jsx';

/* Classements : mes statistiques, général, par jeu, semaine, mois, tournois, mes championnats, mon historique.
   Tous les chiffres viennent des résultats enregistrés par le serveur (3 points par victoire, 1 par nul). */
const TABS = [['mine', 'Mes championnats'], ['general', 'Général'], ['game', 'Par jeu'], ['week', 'Semaine'], ['month', 'Mois'], ['tournaments', 'Palmarès'], ['history', 'Mon historique']];
const T_STATUS = { DRAFT: 'Brouillon', SCHEDULED: 'À venir', REGISTRATION: 'Inscriptions ouvertes', LIVE: 'En cours', PAUSED: 'En pause', COMPLETED: 'Terminé', CANCELLED: 'Annulé' };
const MY_STATUS = { registered: 'Inscrit', eliminated: 'Éliminé', disqualified: 'Disqualifié', pending_approval: 'En attente de validation' };
const g = n => Number(n || 0).toLocaleString('fr-FR', { maximumFractionDigits: 2 });
const when = t => (t ? new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const medal = r => <Medal rank={r} />;

export default function Ranks({ goPlayer }) {
  const [tab, setTab] = useState(() => new URLSearchParams(location.search).get('onglet') || 'mine');   // par défaut : mes championnats
  const [mode, setMode] = useState('');
  const [d, setD] = useState(null);
  useEffect(() => {
    setD(null);
    api(`/leaderboards?tab=${tab}${mode ? '&mode=' + mode : ''}`).then(setD).catch(() => setD({ err: true }));
    try { history.replaceState(null, '', '/classements' + (tab !== 'mine' ? '?onglet=' + tab : '')); } catch { /* ignore */ }
  }, [tab, mode]);
  const me = d?.me;
  return (
    <div className="ranks">
      <header className="stack-head"><p className="eyebrow">Classements</p><h1 className="h1">Qui domine Nous Deux ?</h1><p className="muted">3 points par victoire, 1 par match nul. Résultats décidés par le serveur, jamais modifiables.</p></header>

      <section className="rk-me" aria-label="Mes statistiques">
        <div className="rk-me-rank"><small>Mon rang (saison)</small><b>{me?.rank ? `#${me.rank}` : '—'}</b><span>{me ? `${me.points} points` : '…'}</span></div>
        <div className="rk-me-grid">
          <Stat l="Manches jouées" v={me?.played} /><Stat l="Victoires" v={me?.wins} tone="w" /><Stat l="Défaites" v={me?.losses} /><Stat l="Nuls" v={me?.draws} />
          <Stat l="Taux de victoire" v={me ? `${me.rate} %` : null} /><Stat l="Tournois joués" v={me?.tournaments} /><Stat l="Tournois gagnés" v={me?.tournamentsWon} tone="w" /><Stat l="Gains (HTG)" v={me ? g(me.rewards) : null} tone="w" />
        </div>
      </section>

      <div className="chip-row rk-tabs" role="tablist">{TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={'chip' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}>{l}</button>)}</div>
      {['general', 'week', 'month', 'game'].includes(tab) && d?.games && (
        <div className="chip-row">{[['', 'Tous les jeux'], ...d.games.map(x => [x.id, x.t])].map(([k, l]) => <button key={k || 'all'} className={'chip sm' + (mode === k ? ' on' : '')} onClick={() => setMode(k)}>{l}</button>)}</div>
      )}

      {!d ? <div className="skeleton" /> : d.err ? <p className="notice err">Impossible de charger le classement. Réessaie dans un instant.</p>
        : tab === 'game' && !mode ? <PerGame d={d} goPlayer={goPlayer} />
          : ['general', 'week', 'month', 'game'].includes(tab) ? <Board d={d} goPlayer={goPlayer} />
            : tab === 'tournaments' ? <Champions d={d} goPlayer={goPlayer} />
              : tab === 'mine' ? <Mine d={d} />
                : <History d={d} />}
    </div>
  );
}

function Stat({ l, v, tone }) { return <div className="rk-stat"><small>{l}</small><b className={tone || ''}>{v ?? '…'}</b></div>; }

function Podium({ list, goPlayer }) {
  const top = [list[1], list[0], list[2]].filter(Boolean);
  if (list.length < 2) return null;
  return (
    <div className="rk-podium">{top.map(p => (
      <button key={p.id} className={'rk-pod p' + p.rank + (p.me ? ' me' : '')} onClick={() => goPlayer(p.pseudo)}>
        <span className="rk-medal"><Medal rank={p.rank} size={34} /></span><Avatar id={p.id} name={p.prenom} size="lg" /><b>{p.me ? 'Toi' : p.prenom}</b><small>{p.points} pts · {p.wins} V</small><i style={{ height: [0, 86, 62, 46][p.rank] }} />
      </button>))}</div>
  );
}

function Board({ d, goPlayer }) {
  const list = d.players || [];
  if (!list.length) return <div className="card"><EmptyState icon={Icon.trophy} title="Pas encore de résultat" text="Aucune partie terminée sur cette période. Lance une partie : chaque victoire compte." action={<a className="btn sm" href="/multijoueur">Jouer maintenant</a>} /></div>;
  return (
    <>
      <Podium list={list} goPlayer={goPlayer} />
      <section className="card rk-table-wrap">
        <table className="tbl rk-table">
          <thead><tr><th>#</th><th>Joueur</th><th className="num">Pts</th><th className="num" title="Manches jouées">J</th><th className="num">V</th><th className="num hide-sm">D</th><th className="num hide-sm">N</th><th className="num">%</th></tr></thead>
          <tbody>{[...list, ...(d.myRow ? [d.myRow] : [])].map(p => (
            <tr key={p.id} className={p.me ? 'me' : ''}>
              <td className="rk-rank">{medal(p.rank)}</td>
              <td><button className="rk-name" onClick={() => goPlayer(p.pseudo)}><Avatar id={p.id} name={p.prenom} /><span><b>{p.me ? 'Toi' : p.prenom}</b><small>@{p.pseudo}</small></span></button></td>
              <td className="num"><b>{p.points}</b></td><td className="num">{p.played}</td><td className="num w">{p.wins}</td><td className="num hide-sm">{p.losses}</td><td className="num hide-sm">{p.draws}</td><td className="num">{p.rate}</td>
            </tr>))}</tbody>
        </table>
      </section>
    </>
  );
}

function PerGame({ d, goPlayer }) {
  if (!d.perGame?.length) return <div className="card rk-empty"><Icon.trophy /><p>Aucun résultat cette saison pour l'instant.</p></div>;
  return (
    <div className="rk-games">{d.perGame.map(x => (
      <section key={x.id} className="card rk-game"><h3 className="h3">{x.t}</h3>
        <ol>{x.top.map(p => <li key={p.id} className={p.me ? 'me' : ''}><span>{medal(p.rank)}</span><button className="link" onClick={() => goPlayer(p.pseudo)}>{p.me ? 'Toi' : p.prenom}</button><small>{p.points} pts · {p.wins} V</small></li>)}</ol>
      </section>))}</div>
  );
}

function Champions({ d, goPlayer }) {
  return (
    <div className="two-col">
      <section className="card"><h2 className="h3">Derniers champions</h2>
        {d.champions?.length ? <ul className="rk-champs">{d.champions.map(c => <li key={c.slug}><TrophyArt size={40} mode={c.mode} /><span className="rk-mid"><b>{c.prenom}</b><small>{c.name} · {c.game} · {when(c.at)}</small></span><a className="link sm" href={'/tournois/' + c.slug}>Voir</a></li>)}</ul> : <p className="muted">Aucun tournoi terminé pour l'instant.</p>}
      </section>
      <section className="card"><h2 className="h3">Palmarès (titres)</h2>
        {d.titles?.length ? <ol className="rk-champs">{d.titles.map(t => <li key={t.id} className={t.me ? 'me' : ''}><span className="rk-cimg plain">{medal(t.rank)}</span><span className="rk-mid"><button className="link" onClick={() => goPlayer(t.pseudo)}>{t.me ? 'Toi' : t.prenom}</button></span><b>{t.titles} titre{t.titles > 1 ? 's' : ''}</b></li>)}</ol> : <p className="muted">Le premier titre t'attend.</p>}
        <a className="btn sm ghost" href="/tournois">Voir les tournois</a>
      </section>
    </div>
  );
}

function Mine({ d }) {
  const list = d.championships || [];
  if (!list.length) return <div className="card"><EmptyState icon={Icon.trophy} title="Aucun championnat" text="Tu n'as encore participé à aucun tournoi." action={<a className="btn sm" href="/tournois">S'inscrire à un tournoi</a>} /></div>;
  return (
    <div className="rk-mine">{list.map(t => (
      <article key={t.id} className={'card rk-t' + (t.won ? ' won' : '')}>
        <header><TrophyArt size={44} mode={t.mode} /><div className="rk-mid"><b>{t.name}</b><small>{t.game} · {t.players} joueurs · {when(t.at)}</small></div><span className={'rk-badge s-' + t.status.toLowerCase()}>{T_STATUS[t.status] || t.status}</span></header>
        <div className="rk-t-stats">
          <span><small>Mon statut</small><b>{t.won ? 'Champion' : MY_STATUS[t.myStatus] || t.myStatus}</b></span>
          <span><small>Bilan</small><b>{t.wins} V · {t.losses} D{t.draws ? ` · ${t.draws} N` : ''}</b></span>
          <span><small>Classement</small><b>{t.rank ? `#${t.rank}` : '—'}</b></span>
          <span><small>Gains</small><b className={t.prize ? 'w' : ''}>{g(t.prize)} HTG</b></span>
        </div>
        {t.standings?.length > 0 && (
          <div className="rk-stand">
            <table className="tbl rk-table">
              <thead><tr><th>#</th><th>Joueur</th><th className="num" title="Matchs joués">J</th><th className="num">V</th><th className="num">N</th><th className="num">D</th><th className="num">Pts</th></tr></thead>
              <tbody>{t.standings.map(p => (
                <tr key={p.id} className={(p.me ? 'me' : '') + (p.out ? ' out' : '')}>
                  <td className="rk-rank">{p.champion ? <Icon.trophy /> : p.rank}</td>
                  <td><span className="rk-name"><Avatar id={p.id} name={p.prenom} /><span><b>{p.me ? 'Toi' : p.prenom}</b><small>{p.champion ? 'Champion' : p.out ? `Éliminé${t.rounds > 1 ? ` (tour ${p.round})` : ''}` : t.status === 'COMPLETED' ? '' : 'En course'}</small></span></span></td>
                  <td className="num">{p.played}</td><td className="num w">{p.wins}</td><td className="num">{p.draws}</td><td className="num">{p.losses}</td><td className="num"><b>{p.points}</b></td>
                </tr>))}</tbody>
            </table>
          </div>
        )}
        {t.next?.length > 0 && <div className="rk-next">{t.next.map((n, k) => <p key={k}><Icon.swords /> Tour {n.round} : <b>toi contre {n.opponent}</b>{n.gameId ? <> · <a href={'/partie/' + n.gameId}>Jouer le match</a></> : ' · en attente du tirage'}</p>)}</div>}
        {t.champion && !t.won && <p className="small muted">Champion : {t.champion}</p>}
        <a className="link sm" href={'/tournois/' + t.slug}>Voir le tableau du tournoi</a>
      </article>))}</div>
  );
}

function History({ d }) {
  const list = d.history || [];
  if (!list.length) return <div className="card"><EmptyState icon={Icon.list} title="Historique vide" text="Tes parties terminées apparaîtront ici." /></div>;
  return (
    <section className="card"><ul className="rk-hist">{list.map(h => (
      <li key={h.id}><span className={'rk-res ' + h.outcome}>{h.outcome === 'win' ? 'V' : h.outcome === 'loss' ? 'D' : 'N'}</span>
        <span className="rk-mid"><b>{h.game}{h.round ? ` · manche ${h.round}` : ''}</b><small>{h.opponent ? `contre ${h.opponent}` : 'partie à plusieurs'}{h.how ? ` · ${h.how}` : ''} · {new Date(h.at).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small></span>
        <a className="link sm" href={'/partie/' + h.gameId}>Revoir</a></li>))}</ul></section>
  );
}

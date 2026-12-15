import { useEffect, useState } from 'react';
import { api, Icon } from '../lib.jsx';

/* Règles et politiques (argent réel) : page publique /regles, chiffres lus dans les réglages en vigueur. */
const COUNTRY = { HT: 'Haïti', US: 'États-Unis', CA: 'Canada', FR: 'France', DO: 'République dominicaine' };
const g = n => Number(n || 0).toLocaleString('fr-FR');

export default function Rules({ onBack }) {
  const [d, setD] = useState(null), [err, setErr] = useState(false);
  useEffect(() => { api('/rules').then(setD).catch(() => setErr(true)); window.scrollTo(0, 0); }, []);
  const back = () => (onBack ? onBack() : history.length > 1 ? history.back() : location.assign('/'));
  return (
    <div className="rules-page">
      <header className="rules-top">
        <button className="icon-btn" onClick={back} aria-label="Retour"><Icon.back /></button>
        <div><p className="eyebrow">Nous Deux</p><h1 className="h2">Règles et politiques</h1></div>
      </header>
      {err && <p className="muted">Impossible de charger les règles pour le moment. Vérifie ta connexion puis recharge la page.</p>}
      {!d && !err && <div className="skeleton" />}
      {d && <>
        <nav className="rules-toc" aria-label="Sommaire">
          <a href="#mises">Parties avec mise</a><a href="#abandon">Abandon et annulation</a><a href="#depots">Dépôts</a><a href="#retraits">Retraits</a><a href="#compte">Compte</a><a href="#fair">Jeu loyal</a>
        </nav>

        <section className="card rules-sec" id="mises">
          <h2 className="h3"><Icon.swords />Parties avec mise</h2>
          <ul>
            <li>Chaque joueur mise <b>le même montant</b>, fixé par celui qui crée la partie : entre <b>{g(d.stakes.min)}</b> et <b>{g(d.stakes.max)} HTG</b>.</li>
            <li>Ta mise est réservée sur ton wallet dès que tu mises. <b>La partie ne démarre que quand tous les joueurs ont misé.</b></li>
            <li>Avant de miser, l'écran t'indique ce que reçoit le gagnant. C'est ce montant qui est versé, sans autre frais.</li>
            <li>Égalité : chaque joueur récupère toute sa mise.</li>
            <li>Pas de robot dans une partie avec mise : tu joues uniquement contre de vrais joueurs.</li>
            <li>Jeux concernés : {d.stakes.games.join(', ')}.</li>
            <li>Limite : {g(d.stakes.daily)} HTG de mises par 24 h et par joueur.</li>
          </ul>
        </section>

        <section className="card rules-sec rules-key" id="abandon">
          <h2 className="h3"><Icon.flag />Abandon, annulation, remboursement</h2>
          <ol className="rules-cases">
            <li><b>Personne n'a misé contre toi.</b> Tu annules la partie : ta mise revient en entier sur ton solde. Si tu n'annules pas, c'est automatique au bout de <b>{d.stakes.lobbyHours} h</b> sans adversaire. Tu ne perds jamais d'argent si personne n'a joué.</li>
            <li><b>Ton adversaire a misé lui aussi.</b> La partie est lancée : <b>plus de retour en arrière</b>. Personne ne peut annuler ni récupérer sa mise.</li>
            <li><b>Un joueur abandonne</b> (bouton Abandonner) : <b>il perd, l'autre gagne automatiquement</b> et reçoit le gain annoncé.</li>
            <li><b>Un joueur ne joue plus</b> (il ferme l'application, perd le réseau, laisse passer son tour) : le chrono continue. Trois retards et il a perdu, comme un abandon.</li>
            <li><b>Partie à plusieurs joueurs pas encore complète :</b> dès qu'un autre joueur a misé, on ne peut plus quitter le salon. S'il manque encore des joueurs au bout de {d.stakes.lobbyHours} h, la partie est annulée et <b>toutes les mises sont rendues</b>.</li>
            <li><b>Problème technique de notre côté</b> (partie bloquée ou invalidée) : la partie est annulée et chaque mise est rendue.</li>
          </ol>
        </section>

        <section className="card rules-sec" id="depots">
          <h2 className="h3"><Icon.plus />Dépôts</h2>
          <ul>
            <li>Par MonCash uniquement, en gourdes (HTG). Minimum <b>{g(d.deposit.min)} HTG</b>, maximum {g(d.deposit.max)} HTG par dépôt, {g(d.deposit.daily)} HTG par jour.</li>
            <li>Ton wallet est crédité seulement quand MonCash a confirmé le paiement. Revenir sur le site ne suffit pas comme preuve.</li>
            <li>Un paiement non confirmé dans les {d.deposit.expiry} minutes expire. Si tu as quand même été débité, il est revérifié et crédité une seule fois.</li>
          </ul>
        </section>

        <section className="card rules-sec" id="retraits">
          <h2 className="h3"><Icon.send />Retraits</h2>
          <ul>
            <li>Minimum <b>{g(d.withdrawal.min)} HTG</b>, jamais plus que ton solde disponible. Limite de {g(d.withdrawal.daily)} HTG par jour.</li>
            <li>Tu dois avoir joué (misé dans des parties ou des tournois) au moins <b>{d.withdrawal.wagerPct} %</b> de l'argent que tu as déposé avant de pouvoir retirer.</li>
            <li>Tu indiques le montant et ton numéro MonCash. L'administration vérifie, envoie l'argent par MonCash et t'indique l'ID de la transaction.</li>
            <li>Si un retrait est refusé, le motif t'est donné et le montant revient sur ton solde.</li>
            {d.withdrawal.kyc && <li>Une vérification d'identité est demandée avant le premier retrait.</li>}
          </ul>
        </section>

        <section className="card rules-sec" id="compte">
          <h2 className="h3"><Icon.user />Compte</h2>
          <ul>
            <li>Les parties avec mise, dépôts et retraits sont réservés aux personnes de <b>18 ans ou plus</b>.</li>
            <li>Pays autorisés : {d.countries.map(c => COUNTRY[c] || c).join(', ')}.</li>
            <li>Un seul compte par personne. Ton argent est suivi dans un registre : chaque mouvement de ton wallet est enregistré et visible dans ton historique.</li>
          </ul>
        </section>

        <section className="card rules-sec" id="fair">
          <h2 className="h3"><Icon.shield />Jeu loyal</h2>
          <ul>
            <li>Le résultat est décidé uniquement par le serveur. Personne, ni joueur ni administrateur, ne peut le modifier.</li>
            <li>Interdit : plusieurs comptes, s'entendre avec un adversaire pour perdre exprès, utiliser un programme pour jouer.</li>
            <li>En cas de triche, les gains concernés peuvent être bloqués et le compte suspendu.</li>
          </ul>
        </section>
        <p className="small muted rules-foot">Ces règles s'appliquent à toutes les parties. En misant, tu les acceptes.</p>
      </>}
    </div>
  );
}

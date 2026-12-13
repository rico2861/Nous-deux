/* Menu de l'administration : de vraies pages, chacune à sa propre adresse (/admin/<page>), groupées comme dans le cahier
   (partie 12.2). Chaque entrée exige une permission ; « owner » = pages historiques réservées au propriétaire. */
export const ADMIN_MENU = [
  { group: 'Vue générale', items: [
    ['', 'Tableau de bord', 'chart', 'owner'],
    ['intelligence', 'Statistiques des jeux', 'chart', 'owner'],
    ['finance', 'Revenus', 'chart', 'finance.view'],
  ] },
  { group: 'Jeux', items: [
    ['catalogue', 'Catalogue et règles', 'grid', 'games.manage'],
    ['parties', 'Parties', 'list', 'owner'],
    ['contenu', 'Questions', 'book', 'owner'],
  ] },
  { group: 'Tournois', items: [
    ['tournois', 'Tous les tournois', 'trophy', 'tournaments.view'],
    ['tournois/nouveau', 'Créer un tournoi', 'plus', 'tournaments.manage'],
  ] },
  { group: 'Wallet', items: [
    ['wallets', 'Soldes et pièces', 'wallet', 'finance.view'],
    ['retraits', 'Retraits', 'wallet', 'finance.view'],
  ] },
  { group: 'MonCash', items: [
    ['moncash', 'Paiements et réconciliation', 'card', 'finance.view'],
  ] },
  { group: 'Finance', items: [
    ['registre', 'Registre comptable', 'list', 'finance.view'],
  ] },
  { group: 'Joueurs', items: [
    ['utilisateurs', 'Joueurs', 'users', 'owner'],
    ['moderation', 'Modération', 'flag', 'owner'],
    ['photos', 'Photos signalées', 'flag', 'owner'],
  ] },
  { group: 'Fraude et conformité', items: [
    ['fraude', 'Alertes', 'shield', 'fraud.manage'],
  ] },
  { group: 'IA', items: [
    ['ia', 'IA et rapports', 'spark', 'owner'],
    ['previsions', 'Prévisions', 'chart', 'owner'],
    ['laboratoire', 'Laboratoire A/B', 'spark', 'owner'],
  ] },
  { group: 'Système', items: [
    ['parametres', 'Paramètres et limites', 'gear', 'settings.manage'],
    ['roles', 'Rôles et permissions', 'users', 'roles.manage'],
    ['audit', 'Journal d\'audit', 'list', 'audit.view'],
    ['outils', 'Outils', 'gear', 'owner'],
  ] },
];
// le propriétaire a tout ; l'équipe voit ce que ses permissions autorisent
export const allowed = (me, perms, perm) => me?.role === 'admin' || (perm !== 'owner' && (perms || []).includes(perm));
export const adminTitle = slug => { for (const g of ADMIN_MENU) for (const [s, l] of g.items) if (s === slug) return [g.group, l]; return null; };

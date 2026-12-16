/* Menu de l'administration : de vraies pages, chacune à sa propre adresse (/admin/<page>), groupées comme dans le cahier
   (partie 12.2). Chaque entrée exige une permission ; « owner » = pages historiques réservées au propriétaire. */
export const ADMIN_MENU = [
  { group: 'Vue générale', items: [
    ['', 'Dashboard', 'chart', 'owner'],
    ['intelligence', 'Statistiques des jeux', 'chart', 'owner'],
  ] },
  { group: 'Finances', items: [
    ['finance', 'Vue financière', 'chart', 'finance.view'],
    ['parrainage', 'Parrainage & récompenses', 'gift', 'finance.view'],
    ['transactions', 'Transactions', 'list', 'transactions.view'],
    ['depots', 'Dépôts', 'card', 'transactions.view'],
    ['retraits', 'Retraits', 'wallet', 'finance.view'],
    ['commissions', 'Commissions', 'chart', 'finance.view'],
    ['tresorerie', 'Trésorerie', 'wallet', 'finance.view'],
    ['wallets', 'Wallets des joueurs', 'users', 'finance.view'],
    ['registre', 'Registre comptable', 'book', 'finance.view'],
    ['paiement', 'Passerelle de paiement', 'card', 'finance.view'],
    ['rapports', 'Rapports et exports', 'list', 'finance.export'],
  ] },
  { group: 'Jeux', items: [
    ['catalogue', 'Jeux et règles', 'grid', 'games.manage'],
    ['parties', 'Parties', 'list', 'owner'],
    ['contenu', 'Questions', 'book', 'owner'],
  ] },
  { group: 'Tournois', items: [
    ['tournois', 'Tous les tournois', 'trophy', 'tournaments.view'],
    ['tournois/nouveau', 'Créer un tournoi', 'plus', 'tournaments.manage'],
  ] },
  { group: 'Utilisateurs', items: [
    ['utilisateurs', 'Utilisateurs', 'users', 'owner'],
    ['moderation', 'Modération', 'flag', 'owner'],
    ['photos', 'Photos signalées', 'flag', 'owner'],
  ] },
  { group: 'Antifraude', items: [
    ['fraude', 'Alertes et risques', 'shield', 'fraud.manage'],
  ] },
  { group: 'Intelligence', items: [
    ['ia', 'IA et rapports', 'spark', 'owner'],
    ['previsions', 'Prévisions', 'chart', 'owner'],
    ['laboratoire', 'Laboratoire A/B', 'spark', 'owner'],
  ] },
  { group: 'Système', items: [
    ['parametres', 'Paramètres', 'gear', 'settings.manage'],
    ['roles', 'Rôles et permissions', 'users', 'roles.manage'],
    ['erreurs', 'Journal des erreurs', 'flag', 'logs.view'],
    ['audit', 'Journal d\'audit', 'list', 'audit.view'],
    ['outils', 'Outils', 'gear', 'owner'],
  ] },
];
// le propriétaire a tout ; l'équipe voit ce que ses permissions autorisent
export const allowed = (me, perms, perm) => me?.role === 'admin' || (perm !== 'owner' && (perms || []).includes(perm));
export const adminTitle = slug => { for (const g of ADMIN_MENU) for (const [s, l] of g.items) if (s === slug) return [g.group, l]; return null; };

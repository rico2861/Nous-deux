/* Rôles et permissions de l'administration.
   Le propriétaire (OWNER) est le compte ADMIN_EMAIL : il a tout et attribue les autres rôles.
   Aucun rôle ne peut modifier directement un solde ou effacer une transaction : les corrections sont des écritures
   compensatoires justifiées, réservées au propriétaire, et tracées dans le journal d'audit. */
export const ROLES = {
  owner: { t: 'Propriétaire de la plateforme', d: 'Accès complet : administrateurs, paramètres financiers, commission, trésorerie, audit' },
  super_admin: { t: 'Super admin', d: 'Jeux, tournois, joueurs, modération, rapports ; pas les paramètres financiers' },
  finance_admin: { t: 'Admin finances', d: 'Transactions, dépôts, retraits, commissions, trésorerie, exports' },
  game_admin: { t: 'Admin jeux', d: 'Jeux, salons, compétitions, tournois, résultats, litiges de jeu' },
  moderator: { t: 'Modérateur', d: 'Salons, signalements, sanctions' },
  support: { t: 'Support', d: 'Profils et transactions nécessaires pour aider un joueur' },
};
export const LEGACY_ROLES = { tournament_manager: 'game_admin', finance_manager: 'finance_admin' };
export const PERMS = {
  'overview.view': ['owner', 'super_admin', 'game_admin', 'finance_admin', 'moderator', 'support'],
  'games.manage': ['owner', 'super_admin', 'game_admin'],
  'players.view': ['owner', 'super_admin', 'moderator', 'support', 'finance_admin'],
  'players.manage': ['owner', 'super_admin', 'moderator'],
  'moderation.manage': ['owner', 'super_admin', 'moderator'],
  'tournaments.view': ['owner', 'super_admin', 'game_admin', 'support'],
  'tournaments.manage': ['owner', 'super_admin', 'game_admin'],
  'transactions.view': ['owner', 'finance_admin', 'support'],
  'finance.view': ['owner', 'finance_admin'],
  'finance.manage': ['owner', 'finance_admin'],
  'finance.export': ['owner', 'finance_admin'],
  'finance.configure': ['owner'],
  'commission.manage': ['owner'],
  'payouts.approve': ['owner'],
  'fraud.manage': ['owner', 'finance_admin'],
  'ai.view': ['owner', 'super_admin'],
  'settings.manage': ['owner'],
  'roles.manage': ['owner'],
  'audit.view': ['owner'],
  'logs.view': ['owner', 'super_admin'],
  'logs.manage': ['owner', 'super_admin'],
};
export const roleOfAdmin = u => (u?.role === 'admin' ? 'owner' : LEGACY_ROLES[u?.adminRole] || u?.adminRole || null);
export const can = (u, perm) => { const r = roleOfAdmin(u); return !!r && (PERMS[perm] || []).includes(r); };
export const permsOf = u => Object.keys(PERMS).filter(p => can(u, p));

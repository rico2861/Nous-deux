/* Rôles et permissions de l'administration (cahier, partie 12.3).
   Le propriétaire (OWNER) est le compte ADMIN_EMAIL : il a tout et c'est lui qui attribue les autres rôles.
   Les autres rôles sont donnés à des comptes existants ; chaque route vérifie une permission précise côté serveur. */
export const ROLES = {
  owner: { t: 'Propriétaire', d: 'Contrôle total, rôles, configuration financière, retraits sensibles, audit' },
  super_admin: { t: 'Super admin', d: 'Gestion opérationnelle : jeux, tournois, joueurs, modération' },
  tournament_manager: { t: 'Responsable tournois', d: 'Création et gestion des compétitions, résultats, litiges' },
  finance_manager: { t: 'Responsable finances', d: 'Transactions, rapports, réconciliation, retraits selon autorisation' },
  moderator: { t: 'Modérateur', d: 'Salons, signalements, sanctions' },
  support: { t: 'Support', d: 'Consultation limitée, aide aux joueurs' },
};
export const PERMS = {
  'overview.view': ['owner', 'super_admin', 'tournament_manager', 'finance_manager', 'moderator', 'support'],
  'games.manage': ['owner', 'super_admin'],
  'players.view': ['owner', 'super_admin', 'moderator', 'support', 'finance_manager'],
  'players.manage': ['owner', 'super_admin', 'moderator'],
  'moderation.manage': ['owner', 'super_admin', 'moderator'],
  'tournaments.view': ['owner', 'super_admin', 'tournament_manager', 'support'],
  'tournaments.manage': ['owner', 'super_admin', 'tournament_manager'],
  'finance.view': ['owner', 'finance_manager'],
  'finance.manage': ['owner', 'finance_manager'],
  'finance.configure': ['owner'],
  'payouts.approve': ['owner'],
  'fraud.manage': ['owner', 'finance_manager'],
  'ai.view': ['owner', 'super_admin'],
  'settings.manage': ['owner'],
  'roles.manage': ['owner'],
  'audit.view': ['owner'],
};
export const roleOfAdmin = u => (u?.role === 'admin' ? 'owner' : u?.adminRole || null);
export const can = (u, perm) => { const r = roleOfAdmin(u); return !!r && (PERMS[perm] || []).includes(r); };
export const permsOf = u => Object.keys(PERMS).filter(p => can(u, p));

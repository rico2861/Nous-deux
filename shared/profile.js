/* Profil progressif, niveaux et trophées. Partagé par le serveur et l'écran.
   Rien n'est inventé : les questions sont facultatives, les niveaux et trophées sont calculés
   à partir des parties réellement jouées. */

// Rubriques du profil (Personal Intelligence) : uniquement ce que la personne choisit de partager.
export const SECTIONS = {
  gouts: 'Goûts et loisirs',
  passions: 'Centres d\'intérêt et passions',
  valeurs: 'Vision de la vie et valeurs',
  reves: 'Rêves et ambitions',
  relation: 'Ce que je recherche',
  communication: 'Communication',
  jeu: 'Ma façon de jouer',
};

/* Questions facultatives. after : catégories de jeux après lesquelles la question a du sens
   ('*' = n'importe quand). why : pourquoi on la propose (affiché à la personne). */
export const PROFILE_Q = [
  { key: 'defis', section: 'jeu', q: 'Tu préfères les défis intellectuels ou les défis spontanés ?', options: ['Intellectuels', 'Spontanés', 'Les deux'], after: ['Réflexion', 'Tendance', 'Classiques'], why: 'Tu viens de jouer à un jeu de réflexion.' },
  { key: 'conversation', section: 'communication', q: 'Tu préfères les conversations légères ou les discussions profondes ?', options: ['Légères', 'Profondes', 'Ça dépend du moment'], after: ['À tour de rôle', 'Intime', 'Soirée'], why: 'Tu viens de jouer à un jeu de conversation.' },
  { key: 'humour', section: 'communication', q: 'Ton humour, c\'est plutôt…', options: ['Taquin', 'Absurde', 'Pince-sans-rire', 'Je ris de tout'], after: ['*'], why: 'Pour te proposer des jeux qui te font rire.' },
  { key: 'attention', section: 'relation', q: 'Quelle petite attention te fait le plus plaisir ?', options: ['Un mot doux', 'Un cadeau surprise', 'Du temps ensemble', 'Un service rendu', 'Un câlin'], after: ['Coquin 18+', 'Intime', 'Complicité', 'Connaissance'], why: 'Tu viens de vivre une expérience romantique.' },
  { key: 'rdv', section: 'relation', q: 'Ton rendez-vous idéal, c\'est…', options: ['Un dîner tranquille', 'Une aventure', 'Une soirée à la maison', 'Une sortie avec de la musique'], after: ['Tendance', 'Complicité', 'Coquin 18+'], why: 'Pour te proposer des idées de jeux à deux.' },
  { key: 'recherche', section: 'relation', q: 'Sur Nous deux, tu cherches surtout…', options: ['À jouer avec mon/ma partenaire', 'À rencontrer de nouvelles personnes', 'À m\'amuser entre amis'], after: ['*'], why: 'Pour te montrer les bons jeux et les bons joueurs.' },
  { key: 'musique', section: 'gouts', q: 'La musique qui te ressemble le plus ?', options: ['Kompa', 'Zouk', 'Rap', 'R&B', 'Pop', 'Gospel', 'Un peu de tout'], after: ['*'], why: 'Pour mieux te connaître, si tu veux.' },
  { key: 'weekend', section: 'gouts', q: 'Ton week-end parfait ?', options: ['Plage', 'Fête', 'Repos à la maison', 'Sport', 'Famille', 'Voyage'], after: ['*'], why: 'Pour te proposer des jeux qui te ressemblent.' },
  { key: 'passion', section: 'passions', q: 'Une passion qui t\'anime en ce moment ?', text: true, after: ['*'], why: 'Pour mieux te connaître, si tu veux.' },
  { key: 'decouvrir', section: 'passions', q: 'Un sujet que tu aimerais découvrir ?', text: true, after: ['Réflexion', 'Connaissance'], why: 'Tu sembles aimer apprendre.' },
  { key: 'bonheur', section: 'valeurs', q: 'Pour toi, le bonheur, c\'est surtout…', options: ['La famille', 'La liberté', 'La sérénité', 'Réussir mes projets', 'L\'amour'], after: ['Intime', 'Confiance', 'Connaissance'], why: 'Tu viens de répondre à des questions sur la vie.' },
  { key: 'valeur', section: 'valeurs', q: 'La valeur qui compte le plus pour toi ?', options: ['L\'honnêteté', 'La loyauté', 'La générosité', 'Le respect', 'L\'humour'], after: ['Confiance', 'Tendance', 'Intime'], why: 'Tu viens de jouer à un jeu sur la confiance.' },
  { key: 'reve', section: 'reves', q: 'Quelle expérience aimerais-tu absolument vivre un jour ?', text: true, after: ['Intime', 'À tour de rôle', 'Connaissance'], why: 'Tu viens de répondre à une question sur les rêves.' },
  { key: 'objectif', section: 'reves', q: 'Ton objectif principal pour cette année ?', options: ['Ma carrière', 'Mes études', 'Ma relation', 'Ma santé', 'Un voyage', 'Un projet personnel'], after: ['*'], why: 'Pour mieux te connaître, si tu veux.' },
  { key: 'duree', section: 'jeu', q: 'Tes parties idéales durent…', options: ['2 à 3 minutes', '5 minutes', 'Le temps qu\'il faut'], after: ['*'], why: 'Pour te proposer des jeux de la bonne longueur.' },
];
export const profileQ = key => PROFILE_Q.find(x => x.key === key);
export function completion(answers) {
  const done = PROFILE_Q.filter(x => answers[x.key] && answers[x.key].value != null).length;
  return { done, total: PROFILE_Q.length, pct: Math.round(100 * done / PROFILE_Q.length) };
}

/* Niveau du joueur : expérience gagnée en jouant (données réelles).
   10 par partie commencée, 20 de plus par partie terminée, 5 par revanche. */
export const LEVELS = ['Premiers pas', 'Curieux', 'Joueur', 'Complice', 'Habitué', 'Passionné', 'Expert', 'Inséparable', 'Légende'];
export function levelOf(xp) {
  const lvl = Math.min(30, Math.floor(Math.sqrt(Math.max(0, xp) / 40)) + 1);
  const at = l => 40 * (l - 1) ** 2;
  return { level: lvl, name: LEVELS[Math.min(LEVELS.length - 1, Math.floor((lvl - 1) / 3.4))], xp, next: lvl >= 30 ? null : at(lvl + 1), from: at(lvl) };
}
export const xpOf = s => 10 * (s.started || 0) + 20 * (s.completed || 0) + 5 * (s.rematches || 0);

/* Trophées : jamais liés aux jeux 18+, jamais un classement entre personnes. */
export const TROPHIES = [
  { id: 'first', t: 'Première partie', d: 'Terminer une première partie', ok: s => s.completed >= 1 },
  { id: 'ten', t: 'Dix parties', d: 'Terminer 10 parties', ok: s => s.completed >= 10 },
  { id: 'fifty', t: 'Cinquante parties', d: 'Terminer 50 parties', ok: s => s.completed >= 50 },
  { id: 'explorer', t: 'Explorateur', d: 'Terminer 5 jeux différents', ok: s => s.distinct >= 5 },
  { id: 'globe', t: 'Grand explorateur', d: 'Terminer 15 jeux différents', ok: s => s.distinct >= 15 },
  { id: 'rematch', t: 'Encore une !', d: 'Lancer 5 revanches', ok: s => s.rematches >= 5 },
  { id: 'social', t: 'Bien entouré', d: 'Jouer avec 5 personnes différentes', ok: s => s.partners >= 5 },
  { id: 'days7', t: 'Fidèle au rendez-vous', d: 'Jouer 7 jours différents', ok: s => s.days >= 7 },
  { id: 'streak', t: 'Une semaine d\'affilée', d: 'Jouer 7 jours de suite', ok: s => s.streak >= 7 },
  { id: 'doors', t: 'Les six portes', d: 'Ouvrir les six portes des 36 questions', ok: s => s.doors >= 1 },
  { id: 'photo', t: 'Photographe', d: 'Envoyer 10 photos', ok: s => s.photos >= 10 },
  { id: 'profile', t: 'À découvrir', d: 'Répondre à 5 questions de ton profil', ok: s => s.profile >= 5 },
  { id: 'classic', t: 'Les classiques', d: 'Terminer Morpion, Puissance 4, Pendu et Pierre-feuille-ciseaux', ok: s => s.classics >= 4 },
];

// Catégorie de chaque jeu (la même que dans les fiches de jeu)
export const GAME_CAT = { tot: 'Tendance', wyl: 'Tendance', flag: 'Tendance', mash: 'Tendance', guessnum: 'Tendance', fid: 'Confiance', know: 'Connaissance', q36: 'Intime', truth: 'À tour de rôle', askme: 'À tour de rôle', never: 'Soirée', sync: 'Complicité', who: 'Complicité', riddle: 'Réflexion', photo: 'Photo', flirt: 'Coquin 18+', avhot: 'Coquin 18+', wyrhot: 'Coquin 18+', q25: 'Devinette', ttt: 'Classiques', c4: 'Classiques', hang: 'Classiques', rps: 'Classiques' };
// motifs de signalement d'un joueur
export const REPORT_REASONS = { harass: 'Harcèlement ou insultes', spam: 'Messages répétés ou indésirables', explicit: 'Contenu déplacé ou explicite', fake: 'Faux profil ou usurpation', minor: 'Semble mineur(e)', other: 'Autre raison' };
export const GENDERS = { femme: 'Femme', homme: 'Homme', autre: 'Autre' };

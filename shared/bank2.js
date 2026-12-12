/* Contenu des jeux passés sur le moteur en direct (P1 et P2) : cartes, conséquences, missions, défis.
   Tout public sauf FLIRT_MISSIONS (18+, suggestif, jamais explicite). */
const R = a => a[Math.floor(Math.random() * a.length)];

/* ---------- Tu m'aimerais encore si… ---------- */
// l'échelle ordonnée, du plus attaché au moins attaché
export const WYL_SCALE = ['Sans hésiter', 'Oui, avec des conditions', 'Il faudrait en parler', 'Honnêtement, non'];
export const WYL_LEVELS = [
  // niveau 1 : manies du quotidien
  ['ronflais comme un tracteur', 'chantais faux sous la douche chaque matin', 'laissais traîner mes chaussettes partout', 'mangeais toujours dans ton assiette', 'parlais à mes plantes à voix haute', 'oubliais toujours de répondre aux messages', 'riais à toutes mes propres blagues', 'mettais du piment dans tout, même au petit-déjeuner', 'regardais la même série pour la cinquième fois', 'me levais à 5 h tous les jours', 'gardais 300 onglets ouverts sur mon téléphone', 'imitais ta voix à chaque dispute', 'collectionnais les bouchons de bouteille', 'dansais le kompa en faisant la vaisselle', 'racontais mes rêves en détail chaque matin'],
  // niveau 2 : privations
  ['ne pouvais plus manger épicé', 'devais vivre sans téléphone pendant un an', 'ne pouvais plus danser', 'ne parlais qu\'en chuchotant pendant un mois', 'ne pouvais plus voyager', 'devais me coucher à 20 h tous les soirs', 'ne pouvais plus sortir le week-end', 'devais manger la même chose tous les jours', 'ne pouvais plus écouter de musique', 'perdais mon sens de l\'humour pendant une semaine', 'ne pouvais plus faire de câlins pendant un mois', 'devais travailler tous les dimanches'],
  // niveau 3 : transformations absurdes
  ['devenais un pingouin du jour au lendemain', 'devenais une sirène', 'me transformais en chat tous les soirs à minuit', 'ne pouvais plus parler qu\'en chantant', 'devenais minuscule, de la taille d\'une tasse', 'me réveillais avec une voix de canard', 'devenais un robot très poli', 'ne pouvais plus marcher qu\'à reculons', 'devenais invisible le mardi', 'avais une queue de lézard', 'ne pouvais plus dire que des proverbes', 'devenais un fantôme gentil'],
];
export const WYL_CONS = ['…et que je refusais aussi tes plats ?', '…et que je te demandais de faire pareil ?', '…et que je le racontais à toute ta famille ?', '…et que ça durait toute la vie ?', '…et que je le publiais sur les réseaux ?', '…et que je refusais d\'en parler ?', '…et que je trouvais ça génial ?', '…et que je le faisais aussi devant tes amis ?'];
export const WYL_FINAL = ['perdais tout mon argent', 'devais partir travailler loin pendant un an', 'tombais gravement malade', 'perdais la mémoire de nos premiers mois', 'changeais complètement de caractère', 'ne pouvais plus jamais quitter Haïti', 'devais m\'occuper de ma famille tous les week-ends', 'perdais mon travail et mes projets'];
export const wylText = (s, rel) => (rel === 'new' ? `Tu voudrais encore me revoir si je ${s} ?` : `Tu m'aimerais encore si je ${s} ?`);

/* ---------- Même longueur d'onde : réponses libres ---------- */
export const SYNC_OPEN = ['Un fruit tropical', 'Une ville romantique', 'Un plat haïtien', 'Une couleur pour notre chambre', 'Un prénom pour un chat', 'Un film à regarder ce soir', 'Une chanson pour danser', 'Un pays à visiter ensemble', 'Un animal mignon', 'Un dessert', 'Un super-pouvoir', 'Un métier de rêve', 'Une boisson', 'Un sport à essayer', 'Un mot qui décrit notre couple', 'Un mot qui décrit le week-end parfait', 'Une plage', 'Un instrument de musique', 'Un cadeau à moins de 20 $', 'Un endroit pour un premier rendez-vous', 'Une saison', 'Une émotion', 'Un objet à emporter sur une île', 'Une fleur', 'Une épice', 'Un jeu de société', 'Une série culte', 'Un artiste haïtien', 'Un légume', 'Un mot doux', 'Une activité du dimanche', 'Un moyen de transport', 'Une odeur agréable', 'Une pièce de la maison', 'Un petit-déjeuner', 'Un chiffre porte-bonheur', 'Une matière à l\'école', 'Un dessin animé', 'Un réseau social', 'Une marque de téléphone', 'Un fromage', 'Une pizza', 'Un parfum de glace', 'Un vêtement confortable', 'Un mot qui commence par « A »', 'Un mot qui rime avec « amour »', 'Une planète', 'Un bruit qui détend', 'Une qualité chez l\'autre', 'Une chose qui fait rire'];

/* ---------- Défi photo : chasse à l'instant ---------- */
export const PHOTO_CATS = [
  ['Couleur', ['quelque chose de rouge', 'trois objets de la même couleur', 'la chose la plus jaune autour de toi', 'un objet bleu qui te ressemble', 'un arc-en-ciel d\'objets']],
  ['Ton monde', ['ta vue en ce moment', 'ton coin préféré de la maison', 'ce qu\'il y a dans ta poche ou ton sac', 'ton dernier achat', 'l\'objet le plus ancien que tu possèdes']],
  ['Créatif', ['un visage dans un objet', 'une ombre rigolote', 'une photo prise la tête à l\'envers', 'un objet qui ressemble à un animal', 'ton reflet de la façon la plus originale']],
  ['Drôle', ['ta meilleure grimace', 'un objet déguisé avec ce que tu trouves', 'ton imitation d\'une statue', 'la pire photo de ton pied', 'ton plus beau « moi quand je suis fatigué(e) »']],
  ['Tendre', ['un objet qui te fait penser à moi', 'ton sourire le plus sincère', 'un cœur fabriqué avec ce que tu as', 'la chose qui t\'a fait sourire aujourd\'hui', 'un mot doux écrit à la main']],
];
export function photoChallenge() { const [cat, list] = R(PHOTO_CATS); return { q: `Montre-moi ${R(list)}`, cat }; }

/* ---------- Pose-moi une question : cartes thématiques ---------- */
export const ASK_THEMES = {
  Souvenirs: ['Quel est ton plus beau souvenir d\'enfance ?', 'Quelle est la fête dont tu te souviens le mieux ?', 'Quel professeur t\'a marqué(e), et pourquoi ?', 'Quel est le meilleur voyage que tu aies fait ?', 'Quelle odeur te ramène directement en enfance ?', 'Quel est le premier concert ou spectacle que tu as vu ?', 'Quel jouet ne quittais-tu jamais ?', 'Quel est ton souvenir le plus drôle en famille ?'],
  Rêves: ['Si tu pouvais vivre n\'importe où, ce serait où ?', 'Quel métier ferais-tu si l\'argent n\'existait pas ?', 'Quel rêve d\'enfant n\'as-tu pas encore réalisé ?', 'Que voudrais-tu avoir accompli dans dix ans ?', 'Quelle compétence aimerais-tu maîtriser du jour au lendemain ?', 'À quoi ressemble ta journée idéale ?', 'Quel pays rêves-tu de découvrir ?', 'Quelle aventure voudrais-tu vivre au moins une fois ?'],
  Valeurs: ['Qu\'est-ce qui compte le plus pour toi chez un ami ?', 'Quelle est la chose que tu ne pardonnerais jamais ?', 'De quoi es-tu le plus fier ou la plus fière ?', 'Quel conseil donnerais-tu à toi-même il y a cinq ans ?', 'Qu\'est-ce qui te met vraiment en colère ?', 'Qui admires-tu le plus, et pourquoi ?', 'Qu\'est-ce que la réussite, pour toi ?', 'Quelle habitude aimerais-tu changer ?'],
  Drôle: ['Quelle est la chose la plus bizarre que tu aies mangée ?', 'Quel est ton talent le plus inutile ?', 'Quelle est ta plus grosse honte en public ?', 'Quelle célébrité inviterais-tu à dîner ?', 'Quelle chanson chantes-tu quand personne ne t\'entend ?', 'Quel animal serais-tu, et pourquoi ?', 'Quel est le pire cadeau que tu aies reçu ?', 'Quelle est ta théorie la plus farfelue ?'],
  'Nous deux': ['Quelle a été ta première impression de moi ?', 'Quel moment avec moi aimerais-tu revivre ?', 'Qu\'est-ce que je fais qui te fait toujours sourire ?', 'Quelle activité aimerais-tu qu\'on essaie ensemble ?', 'Qu\'est-ce que tu as appris grâce à moi ?', 'Quelle chanson te fait penser à moi ?', 'Quel surnom me donnerais-tu ?', 'Quel est ton plus beau souvenir avec moi ?'],
};
export const ASK_NEW = { 'Nous deux': ['Quelle a été ta première impression de moi ?', 'Qu\'est-ce qui t\'a donné envie de me parler ?', 'Qu\'aimerais-tu savoir sur moi en priorité ?', 'Quelle activité aimerais-tu qu\'on fasse ensemble un jour ?', 'Qu\'est-ce qui te fait dire qu\'on s\'entend bien ?', 'Quel sujet pourrions-nous débattre pendant des heures ?', 'Qu\'est-ce que tu remarques en premier chez quelqu\'un ?', 'Quelle question rêves-tu qu\'on te pose ?'] };
export const ASK_FORBIDDEN = ['Qu\'est-ce que tu n\'as jamais osé dire à personne ?', 'Quelle est ta plus grande peur, la vraie ?', 'De quoi as-tu honte, aujourd\'hui encore ?', 'Quand as-tu pleuré pour la dernière fois, et pourquoi ?', 'Quel regret te suit encore ?', 'Qu\'est-ce qui te rend vraiment vulnérable ?', 'Quel secret de famille t\'a marqué(e) ?', 'Qu\'est-ce que tu aimerais que je comprenne mieux chez toi ?'];

/* ---------- Flirt : missions (18+, suggestif, jamais explicite) ---------- */
export const FLIRT_MISSIONS = [
  ['Écris-moi le message que tu m\'enverrais à minuit si j\'étais loin.', 'Décris notre date idéal en trois phrases.', 'Écris-moi un compliment que personne ne m\'a jamais fait.', 'Invente-moi un surnom tendre et explique-le.'],
  ['Écris ce que tu me murmurerais à l\'oreille pendant un slow.', 'Décris le moment exact où tu as eu envie de m\'embrasser.', 'Écris trois choses que tu ferais si on était seuls sous la pluie.', 'Décris le regard que tu me lances quand tu me trouves irrésistible.'],
  ['Écris le message qui me ferait rougir au travail.', 'Décris notre baiser parfait, sans détails crus.', 'Décris la tenue dans laquelle tu voudrais me voir ce soir.', 'Écris ce que tu ferais dans les cinq premières minutes de nos retrouvailles.'],
];
export const HEAT = ['Ça me fait sourire', 'Ça me fait rougir', 'Ça me trouble'];

/* ---------- Date night M.A.S.H. ---------- */
export const MASH_CARDS = {
  budget: [['petit', 'Petit budget'], ['moyen', 'Budget moyen'], ['folie', 'On se fait plaisir']],
  lieu: [['ville', 'En ville'], ['maison', 'À la maison'], ['nature', 'En plein air']],
  moment: [['jour', 'En journée'], ['soir', 'Le soir'], ['nuit', 'Jusqu\'au bout de la nuit']],
};
// [étape, options [texte, lieux compatibles, budget minimal (0 petit, 1 moyen, 2 folie)]]
export const MASH_STAGES = [
  ['On mange quoi ?', [['Street food', 'vn', 0], ['Restaurant haïtien', 'v', 1], ['Restaurant chic', 'v', 2], ['Pique-nique', 'n', 0], ['Cuisine maison à deux', 'm', 0], ['Sushis livrés', 'm', 1], ['Barbecue', 'nm', 0], ['Food truck', 'vn', 0], ['Dîner gastronomique livré', 'm', 2]]],
  ['L\'activité ?', [['Cinéma', 'v', 1], ['Karaoké', 'v', 1], ['Balade à la plage', 'n', 0], ['Soirée jeux de société', 'm', 0], ['Cours de danse', 'vm', 1], ['Randonnée', 'n', 0], ['Spa à deux', 'vm', 2], ['Concert', 'v', 2], ['Atelier peinture', 'vm', 1], ['Marathon de films', 'm', 0], ['Observer les étoiles', 'n', 0]]],
  ['La musique ?', [['Kompa', 'vnm', 0], ['Zouk', 'vnm', 0], ['R&B', 'vnm', 0], ['Jazz', 'vnm', 0], ['Rara', 'vn', 0], ['Pop des années 2000', 'vnm', 0], ['Musique classique', 'vnm', 0]]],
  ['La tenue ?', [['Très chic', 'vm', 0], ['Décontractée', 'vnm', 0], ['Assortie', 'vnm', 0], ['Pyjama', 'm', 0], ['Tout en blanc', 'vnm', 0], ['Style années 90', 'vnm', 0], ['Tenue de sport', 'n', 0]]],
  ['On y va comment ?', [['À pied', 'vn', 0], ['En tap-tap', 'vn', 0], ['En voiture', 'vn', 1], ['À moto', 'vn', 0], ['En taxi', 'v', 1], ['À vélo', 'vn', 0], ['En limousine', 'v', 2]]],
  ['Le dessert ?', [['Glace', 'vnm', 0], ['Fruits frais', 'vnm', 0], ['Gâteau maison', 'm', 0], ['Fondue au chocolat', 'vm', 1], ['Pâtisserie fine', 'v', 2], ['Pain patate', 'vnm', 0], ['Crêpes', 'vm', 0]]],
  ['La fin de soirée ?', [['Slow dans le salon', 'm', 0], ['Coucher de soleil', 'n', 0], ['Balade sous les étoiles', 'vn', 0], ['Dernier verre en terrasse', 'v', 1], ['Bain moussant', 'm', 1], ['Lettre écrite l\'un pour l\'autre', 'vnm', 0], ['Feu d\'artifice privé', 'n', 2]]],
];
export const MASH_AMBIANCE = ['L\'ambiance ?', [['Bougies partout', 'm', 0], ['Guirlandes lumineuses', 'm', 0], ['Fort en couvertures', 'm', 0], ['Thème tropical', 'm', 0], ['Dîner sur le toit', 'm', 1], ['Décor de cinéma', 'm', 1]]];
export const MASH_EVENTS = ['Imprévu : il pleut à verse !', 'Imprévu : panne de courant dans le quartier !', 'Imprévu : c\'est complet !', 'Imprévu : un ami s\'invite à la dernière minute !', 'Imprévu : embouteillage monstre !'];

/* ---------- Les 36 questions : six portes de six questions, de plus en plus personnelles ---------- */
export const Q36_DOORS = ['Faire connaissance', 'Ce qui nous relie', 'Les rêves et les souvenirs', 'Les liens', 'Nous', 'Le cœur'];
export const Q36 = [
  'Si tu pouvais inviter n\'importe qui à dîner, vivant ou non, qui choisirais-tu ?', 'Aimerais-tu être célèbre ? De quelle façon ?', 'Avant un appel important, répètes-tu ce que tu vas dire ? Pourquoi ?', 'À quoi ressemblerait ta journée parfaite, du réveil au coucher ?', 'Quand as-tu chanté pour toi-même pour la dernière fois ? Et pour quelqu\'un d\'autre ?', 'Si tu pouvais vivre jusqu\'à 90 ans en gardant soit l\'esprit, soit le corps de tes 30 ans, que choisirais-tu ?',
  'As-tu une intuition secrète sur la façon dont ta vie va tourner ?', 'Cite trois choses que nous semblons avoir en commun.', 'Pour quoi te sens-tu le plus reconnaissant(e) dans ta vie ?', 'Si tu pouvais changer une chose dans ton éducation, ce serait quoi ?', 'Raconte-moi l\'histoire de ta vie en quelques minutes, avec le plus de détails possible.', 'Si tu te réveillais demain avec une nouvelle qualité ou un nouveau talent, lequel voudrais-tu ?',
  'Si une boule de cristal pouvait te dire la vérité sur toi, ta vie ou l\'avenir, que voudrais-tu savoir ?', 'Y a-t-il une chose que tu rêves de faire depuis longtemps ? Pourquoi ne l\'as-tu pas encore faite ?', 'Quelle est la plus grande réussite de ta vie ?', 'Qu\'est-ce qui compte le plus pour toi dans une amitié ?', 'Quel est ton souvenir le plus précieux ?', 'Quel est ton souvenir le plus difficile ?',
  'Si tu savais qu\'il te restait un an à vivre, que changerais-tu à ta façon de vivre ?', 'Que représente l\'amitié pour toi ?', 'Quelle place l\'amour et la tendresse tiennent-ils dans ta vie ?', 'Chacun son tour : cite cinq qualités que tu vois chez l\'autre.', 'Ta famille est-elle proche et chaleureuse ? Ton enfance a-t-elle été heureuse ?', 'Comment décrirais-tu ta relation avec ta mère ?',
  'Écris trois phrases vraies qui commencent par « Nous », par exemple : « Nous sommes tous les deux ici et nous ressentons… »', 'Complète : « J\'aimerais avoir quelqu\'un avec qui partager… »', 'Si on devenait très proches, qu\'est-ce qu\'il serait important que je sache sur toi ?', 'Dis-moi ce que tu aimes chez moi, très honnêtement, même ce qu\'on ne dit pas d\'habitude.', 'Raconte un moment gênant de ta vie.', 'Quand as-tu pleuré devant quelqu\'un pour la dernière fois ? Et seul(e) ?',
  'Dis-moi une chose que tu apprécies déjà chez moi.', 'Y a-t-il un sujet trop sérieux pour qu\'on en plaisante ?', 'Si tu partais ce soir sans pouvoir parler à personne, que regretterais-tu le plus de ne pas avoir dit ? Pourquoi ne l\'as-tu pas encore dit ?', 'Ta maison brûle, tout le monde est sauvé ; tu peux sauver un seul objet. Lequel, et pourquoi ?', 'La perte de quelle personne te bouleverserait le plus ? Pourquoi ?', 'Confie-moi un souci personnel et demande-moi comment je l\'aborderais. Puis dis-moi ce que tu as ressenti en m\'écoutant.',
];
export const Q36_SHORT = [0, 3, 8, 11, 13, 16, 21, 22, 24, 27, 30, 32];

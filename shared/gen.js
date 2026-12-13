/* Générateurs de questions : chaque partie reçoit des questions tirées au hasard parmi des milliers
   de combinaisons (modèles × listes), sans répéter celles qu'un joueur a déjà vues.
   Partagé entre le serveur (création des parties) et le navigateur (suggestions « Au hasard »). */

import { WYL_SCALE, WYL_LEVELS, WYL_CONS, WYL_FINAL, wylText, SYNC_OPEN, photoChallenge, ASK_THEMES, ASK_NEW, ASK_FORBIDDEN, FLIRT_MISSIONS, MASH_CARDS, MASH_STAGES, MASH_AMBIANCE, MASH_EVENTS, Q36, Q36_DOORS } from './bank2.js';
import { wylQ, neverQ, whoQ, numQ, flagQ, hotPair, hotPairTier, veriteQ, actionQ, photoQ, askQ, flirtQ, hotActionQ, hotVeriteQ, syncItem, knowItem, syncNew, knowNew, askNew, veriteNew, fr } from './bank.js';
const R = a => a[Math.floor(Math.random() * a.length)];
const shuffle = a => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const sample = (a, k) => shuffle(a).slice(0, k);
const pair = a => sample(a, 2);
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const low = s => s.charAt(0).toLowerCase() + s.slice(1);
const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
/* clé courte d'une question (pour ne pas la reposer au même joueur) */
export function qkey(q) { let h = 5381; const s = norm(q); for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(36); }

/* ------------------------------------------------------------------ listes ------------------------------------------------------------------ */
const L = {
  plats: ['Pizza', 'Sushi', 'Griot', 'Burger', 'Pâtes carbonara', 'Tacos', 'Poulet frit', 'Banane pesée', 'Soupe joumou', 'Crêpes', 'Lambi', 'Diri ak djon djon', 'Fritay', 'Pikliz bien piquant', 'Salade fraîche', 'Kebab', 'Lasagnes', 'Poisson grillé', 'Riz cantonais', 'Bouyon'],
  desserts: ['Glace', 'Fondant au chocolat', 'Mangue bien mûre', 'Pain patate', 'Tarte aux pommes', 'Cheesecake', 'Doukounou', 'Crème brûlée', 'Tablette de chocolat', 'Salade de fruits', 'Cookies', 'Tiramisu', 'Fresco', 'Gâteau à la noix de coco'],
  boissons: ['Café', 'Thé', 'Jus de grenadine', 'Cola', 'Eau de coco', 'Chocolat chaud', 'Smoothie', 'Limonade', 'Jus de corossol', 'Milkshake', 'Eau pétillante', 'Jus de passion'],
  villes: ['Paris', 'New York', 'Tokyo', 'Labadee', 'Jacmel', 'Montréal', 'Miami', 'Bali', 'Rome', 'Dubaï', 'Punta Cana', 'Cap-Haïtien', 'Londres', 'Barcelone', 'Le Cap', 'Rio de Janeiro', 'Santorin', 'Marrakech', 'Séoul', 'Lisbonne'],
  activites: ['Cinéma', 'Karaoké', 'Journée plage', 'Randonnée', 'Bowling', 'Danser le kompa', 'Soirée jeux vidéo', 'Cuisiner ensemble', 'Massage', 'Pique-nique', 'Musée', 'Concert', 'Balade à la mer', 'Escape game', 'Patinoire', 'Atelier poterie', 'Soirée jeux de société', 'Shopping', 'Spa', 'Road trip'],
  musiques: ['Kompa', 'Zouk', 'Afrobeats', 'Rap', 'R&B', 'Gospel', 'Jazz', 'Rock', 'Rabòday', 'Reggaeton', 'Pop', 'Dancehall', 'Classique', 'Twoubadou', 'Rasin', 'Electro'],
  films: ['Comédie romantique', 'Film d\'horreur', 'Film d\'action', 'Dessin animé', 'Documentaire', 'Série coréenne', 'Thriller', 'Science-fiction', 'Comédie', 'Film de super-héros', 'Drame', 'Télé-réalité'],
  animaux: ['Chat', 'Chien', 'Dauphin', 'Lion', 'Panda', 'Perroquet', 'Cheval', 'Lapin', 'Tortue', 'Papillon', 'Loup', 'Hibou', 'Pingouin', 'Koala'],
  moments: ['Lever du soleil', 'Coucher du soleil', 'Grasse matinée', 'Nuit blanche', 'Dimanche matin', 'Vendredi soir', 'Pluie sur le toit', 'Soirée étoilée', 'Petit-déjeuner au lit', 'Minuit pile'],
  styles: ['Jean et baskets', 'Robe de soirée', 'Costume chic', 'Survêtement', 'Tout en blanc', 'Tout en noir', 'Couleurs vives', 'Style décontracté', 'Look sportif', 'Tenue assortie'],
  messages: ['Appel vidéo', 'Note vocale', 'Long texto', 'Lettre écrite à la main', 'Mème drôle', 'Photo surprise', 'Appel à minuit', 'Petit mot sur le miroir'],
  cadeaux: ['Bouquet de fleurs', 'Bijou', 'Parfum', 'Week-end surprise', 'Lettre d\'amour', 'Dîner aux chandelles', 'Album photo', 'Playlist faite pour moi', 'Montre', 'Massage offert', 'Livre dédicacé', 'Peluche géante'],
  soirees: ['Film sous la couette', 'Dîner chic', 'Soirée dansante', 'Discussion jusqu\'à l\'aube', 'Soirée karaoké', 'Balade nocturne', 'Bain moussant', 'Soirée jeux', 'Cuisine à deux', 'Soirée entre amis'],
  superpouvoirs: ['Voler', 'Lire dans les pensées', 'Devenir invisible', 'Voyager dans le temps', 'Parler toutes les langues', 'Se téléporter', 'Arrêter le temps', 'Guérir les gens', 'Respirer sous l\'eau', 'Ne jamais dormir'],
};
const TOT_CATS = [
  ['plats', 'Pour ce soir'], ['desserts', 'Le dessert'], ['boissons', 'À boire'], ['villes', 'Destination'], ['activites', 'Pour un date'],
  ['musiques', 'En musique'], ['films', 'Devant l\'écran'], ['animaux', 'Ton animal'], ['moments', 'Le moment parfait'], ['styles', 'La tenue'],
  ['messages', 'Pour me dire je t\'aime'], ['cadeaux', 'Le cadeau'], ['soirees', 'La soirée'], ['superpouvoirs', 'Le super-pouvoir'],
];

/* ------------------------------------------------------------------ par jeu ------------------------------------------------------------------ */
const WYL = {
  devenir: ['un ver de terre', 'un pingouin', 'un fantôme qui te suit partout', 'une plante verte', 'un chat qui parle', 'un robot', 'une sirène', 'un escargot', 'un nuage', 'un vampire', 'un zombie gentil', 'un hamster', 'une star de TikTok', 'chauve du jour au lendemain', 'aussi petit(e) qu\'un pouce', 'vieux ou vieille de 90 ans d\'un coup', 'très riche mais insupportable', 'célèbre dans le monde entier'],
  habitude: ['ronflais comme un tracteur', 'parlais en chantant toute la journée', 'mangeais du pikliz à chaque repas', 'regardais des séries jusqu\'à 4 h du matin', 'oubliais ton anniversaire une fois', 'rigolais à chaque blague nulle', 'portais le même t-shirt une semaine', 'collectionnais des cailloux', 'parlais à mes plantes', 'refusais de danser à notre mariage', 'commentais tout pendant les films', 'mettais toujours la musique trop fort'],
  limite: ['ne pouvais plus jamais manger de chocolat', 'ne pouvais plus utiliser mon téléphone', 'devais déménager à l\'autre bout du monde', 'perdais tout mon argent', 'avais une voix de canard pour toujours', 'ne pouvais dire que la vérité', 'devais vivre chez tes parents un an', 'ne pouvais sortir que la nuit', 'oubliais nos souvenirs mais tombais à nouveau amoureux(se) de toi', 'devenais ton chef au travail'],
};
const FLAG = {
  sujets: ['Ton/ta partenaire', 'Un(e) crush', 'Quelqu\'un au premier rendez-vous', 'Ton/ta partenaire après deux ans', 'Un(e) date'],
  actes: ['garde le code de son téléphone secret', 'répond aux messages trois heures plus tard', 'reste ami(e) avec son ex', 'like les photos d\'inconnu(e)s', 'te présente vite à sa famille', 'paie toujours l\'addition', 'veut voir tes conversations', 'se souvient de tous les petits détails', 't\'envoie « bonne nuit » chaque soir', 'n\'aime pas tes amis', 'demande pardon facilement', 'fait des projets d\'avenir avec toi', 'publie des photos de vous deux', 'ne publie jamais de photo de vous', 'te suit sur tous les réseaux le premier jour', 'parle encore de son ex', 'est jaloux(se) de tes collègues', 'fait des surprises sans raison', 'oublie les dates importantes', 'te laisse de l\'espace quand tu en as besoin', 'cuisine pour toi', 'te demande ton avis avant de décider', 'garde contact avec tous ses ex', 'vérifie ta position en temps réel', 'dit « je t\'aime » au bout d\'une semaine', 'te fait rire même dans les mauvais jours', 'ne s\'excuse jamais', 'prend des nouvelles de ta famille', 'boude au lieu de parler', 'te soutient devant tout le monde'],
  contextes: ['', '', '', '', ' dès le premier mois'],
};
const NEVER = ['menti pour éviter une dispute', 'regardé le téléphone de quelqu\'un en cachette', 'regardé le profil d\'un(e) ex sur les réseaux', 'pleuré devant un dessin animé', 'chanté sous la douche à pleine voix', 'envoyé un message à la mauvaise personne', 'fait semblant d\'aimer un cadeau', 'oublié un anniversaire important', 'dansé seul(e) devant le miroir', 'mangé quelque chose tombé par terre', 'dit « je t\'aime » en premier', 'eu un coup de foudre', 'écrit une lettre d\'amour', 'fait un voyage sur un coup de tête', 'fait une déclaration en public', 'raté un avion ou un bus important', 'stalké un(e) crush pendant une heure', 'ri au mauvais moment', 'fait semblant d\'être malade pour rester au lit', 'chanté au karaoké', 'été jaloux(se) sans raison', 'gardé un secret plus d\'un an', 'appelé quelqu\'un par le mauvais prénom', 'dormi à la belle étoile', 'cuisiné un plat complètement raté', 'eu peur dans le noir à l\'âge adulte', 'envoyé un vocal de plus de 5 minutes', 'fait une sieste de plus de 3 heures', 'menti sur mon âge', 'tapé mon prénom dans un moteur de recherche', 'eu un fou rire à un enterrement ou à l\'église', 'dansé sous la pluie', 'été amoureux(se) de deux personnes en même temps', 'fait semblant de comprendre une blague', 'supprimé un message juste après l\'avoir envoyé', 'tenu une conversation entière en emojis', 'oublié le prénom de quelqu\'un juste après qu\'il me l\'a dit', 'fait un régime qui a duré moins d\'un jour', 'bloqué quelqu\'un sur les réseaux', 'rêvé de mon/ma crush', 'écouté la même chanson 20 fois d\'affilée', 'pleuré pour une série', 'raté une marche devant tout le monde', 'conduit sans permis', 'été en retard à mon propre rendez-vous', 'parlé tout(e) seul(e) dans la rue', 'gagné un concours', 'fait un tatouage sur un coup de tête', 'perdu mes clés plus de trois fois en un mois', 'organisé une fête surprise'];
const SYNC = [
  ['Le rendez-vous parfait ?', ['Dîner aux chandelles', 'Pique-nique', 'Cinéma', 'Balade à la plage', 'Concert', 'Karaoké', 'Cuisine à deux', 'Musée', 'Coucher de soleil', 'Soirée jeux']],
  ['Notre voyage de rêve ?', ['Plage paradisiaque', 'Grande ville', 'Montagne et nature', 'Road trip', 'Croisière', 'Safari', 'Ville romantique', 'Retour aux sources en Haïti']],
  ['Le plus important dans un couple ?', ['La confiance', 'L\'humour', 'La communication', 'La tendresse', 'Le respect', 'La fidélité', 'Les projets communs', 'La complicité']],
  ['Notre maison idéale ?', ['Villa au bord de la mer', 'Appartement en ville', 'Maison à la campagne', 'Chalet à la montagne', 'Petit nid douillet', 'Maison avec un grand jardin']],
  ['Un dimanche parfait ?', ['Grasse matinée', 'Messe puis grand repas', 'Sortie en famille', 'Plage', 'Série toute la journée', 'Sport ensemble', 'Brunch entre amis']],
  ['Ce qui me fait craquer chez quelqu\'un ?', ['Le sourire', 'Le regard', 'L\'humour', 'L\'intelligence', 'La voix', 'Le style', 'La gentillesse', 'L\'ambition']],
  ['Après une dispute, on…', ['En parle tout de suite', 'Se laisse un peu de temps', 'Fait un câlin', 'Rit pour détendre', 'Écrit un message', 'Va se promener']],
  ['Le prénom de notre futur animal ?', ['Biscuit', 'Caramel', 'Kiki', 'Simba', 'Choupi', 'Bijou', 'Tiger', 'Nala']],
  ['Notre chanson de mariage ?', ['Un kompa classique', 'Un slow R&B', 'Un gospel', 'Une chanson française', 'Un zouk', 'Un afro', 'Une ballade pop']],
  ['Si on gagnait à la loterie ?', ['Faire le tour du monde', 'Acheter une maison', 'Aider la famille', 'Ouvrir une entreprise', 'Tout épargner', 'Faire une grande fête']],
  ['La meilleure façon de dire « je t\'aime » ?', ['Avec des mots', 'Avec des gestes', 'Avec des cadeaux', 'En passant du temps ensemble', 'Avec des câlins', 'En rendant service']],
  ['Notre soirée idéale ?', ['Restaurant chic', 'Film sous la couette', 'Danser toute la nuit', 'Dîner fait maison', 'Sortie entre amis', 'Discussion sur le balcon']],
  ['Le plus beau cadeau ?', ['Un voyage', 'Une lettre', 'Un bijou', 'Une surprise organisée', 'Du temps ensemble', 'Un objet fait main']],
  ['Ce qu\'on fera dans 10 ans ?', ['Mariés avec des enfants', 'Voyager partout', 'Notre propre entreprise', 'Une grande maison', 'Toujours aussi fous l\'un de l\'autre', 'Vivre à l\'étranger']],
  ['Ma qualité préférée chez toi ?', ['Ta gentillesse', 'Ton humour', 'Ton intelligence', 'Ta patience', 'Ta beauté', 'Ta loyauté', 'Ton courage', 'Ta douceur']],
  ['Le petit-déjeuner parfait ?', ['Café et pain', 'Spaghetti haïtien', 'Pancakes', 'Fruits frais', 'Omelette', 'Bouillie', 'Rien, juste un café']],
  ['Le geste qui fait fondre ?', ['Un baiser sur le front', 'Une main dans la main', 'Un câlin par derrière', 'Un regard complice', 'Un message surprise', 'Un petit plat préparé']],
  ['Notre super-pouvoir de couple ?', ['Se comprendre sans parler', 'Rire de tout', 'Ne jamais s\'ennuyer', 'Se réconcilier vite', 'Rêver grand', 'Tout partager']],
];
const WHO = {
  plus: ['jaloux(se)', 'têtu(e)', 'romantique', 'drôle', 'gourmand(e)', 'dépensier(e)', 'bavard(e)', 'organisé(e)', 'câlin(e)', 'rancunier(e)', 'courageux(se)', 'timide', 'dramatique', 'patient(e)', 'paresseux(se) le dimanche', 'accro au téléphone', 'fêtard(e)', 'ponctuel(le)', 'susceptible', 'généreux(se)', 'curieux(se)', 'sensible', 'compétitif(ve)', 'sportif(ve)', 'à l\'aise en public', 'distrait(e)', 'protecteur(trice)', 'mauvais perdant'],
  premier: ['dit « je t\'aime »', 's\'excuse après une dispute', 's\'endort devant un film', 'craque pour un dessert', 'appelle quand l\'autre manque', 'pleure devant un film triste', 'veut rentrer d\'une soirée', 'propose une sortie', 'oublie une date importante', 'finit le paquet de biscuits', 'rit pendant un moment sérieux', 'se perd en voiture', 'danse en soirée'],
  serait: ['survivre seul(e) sur une île', 'devenir célèbre', 'oublier ses clés', 'adopter un animal sans prévenir', 'gagner à un jeu télévisé', 'se perdre dans une ville inconnue', 'faire une déclaration en public', 'organiser une fête surprise', 'manger le dernier morceau sans demander', 'partir sur un coup de tête', 'pleurer à notre mariage', 'faire la paix en premier'],
};
const NUMS = ['les surprises', 'danser', 'cuisiner', 'les câlins', 'faire la grasse matinée', 'les films d\'horreur', 'voyager', 'le sport', 'les longues discussions', 'les messages vocaux', 'le kompa', 'la plage', 'faire du shopping', 'les jeux vidéo', 'les fêtes', 'les animaux', 'la nourriture épicée', 'chanter', 'les réseaux sociaux', 'les grandes familles', 'les road trips', 'les dîners romantiques', 'le calme', 'les sorties improvisées', 'lire', 'le chocolat', 'me faire masser', 'les compliments', 'les cadeaux', 'les fleurs', 'la jalousie', 'la routine', 'la nouveauté', 'le froid', 'la pluie', 'les séries', 'les selfies', 'le café', 'me lever tôt', 'parler de l\'avenir'];
const KNOW = SYNC.map(([q, o]) => [q.replace('Notre', 'Mon').replace('notre', 'mon').replace('Ce qu\'on fera', 'Ce que je ferai').replace('Ma qualité préférée chez toi', 'La qualité dont je suis le plus fier(e)'), o]).concat([
  ['Mon plat préféré ?', L.plats], ['Ma destination de rêve ?', L.villes], ['Mon genre de musique ?', L.musiques], ['Mon genre de film ?', L.films], ['Mon animal préféré ?', L.animaux], ['Ma boisson préférée ?', L.boissons], ['Mon dessert préféré ?', L.desserts], ['Le moment que je préfère ?', L.moments], ['Mon super-pouvoir rêvé ?', L.superpouvoirs], ['Le cadeau qui me ferait le plus plaisir ?', L.cadeaux],
]);
const FID = {
  qui: [['Ton ex', 0], ['Un(e) collègue très charmant(e)', 0], ['Un(e) inconnu(e) sur Instagram', 0], ['Le/la meilleur(e) ami(e) de ton amour', 1], ['Ton premier amour', 0], ['Un(e) ancien(ne) crush', 0], ['Ton/ta chef(fe)', 0], ['Un(e) ami(e) d\'enfance', 0], ['Une personne rencontrée en soirée', 0], ['Un(e) voisin(e) très séduisant(e)', 0], ['Un(e) camarade de sport', 0], ['Une star que tu adores', 0]],
  quoi: ['t\'écrit « tu me manques »', 'te propose un verre en tête-à-tête', 'te dit que tu es magnifique sur ta dernière photo', 'te demande si tu es vraiment heureux(se) en couple', 'te propose de « juste discuter » ce soir', 'te fait une déclaration', 't\'envoie un cœur sur une vieille photo', 'te propose un week-end « entre amis »', 'te demande ton numéro', 'veut te raconter un secret en privé', 'te propose de te raccompagner', 't\'invite à danser'],
  quand: ['à minuit', 'pendant que vous dînez à deux', 'pendant un voyage sans ton amour', 'le jour de votre anniversaire', 'après une dispute avec ton amour', 'un dimanche matin', 'pendant une soirée sans ton amour', 'au travail', 'pendant les vacances', 'quand ton amour est en voyage'],
  rep: [['Je montre le message à mon amour et je réponds poliment non', 3], ['Je refuse clairement et je mets de la distance', 3], ['Je réponds gentiment sans en parler', 1], ['Je laisse la conversation continuer, par curiosité', 0], ['J\'ignore le message', 2]],
};
const COMPLI = ['ma personnalité', 'mon sourire', 'mon regard', 'ma façon de parler', 'ma façon de m\'habiller', 'ma voix', 'mon humour', 'ma façon de prendre soin des autres', 'mon courage', 'ma façon de danser', 'mes mains', 'ma façon de rire', 'mon intelligence', 'ma cuisine', 'ma patience', 'ma façon de t\'écouter', 'mes rêves', 'ma famille', 'mon style', 'ma façon de t\'embrasser', 'ma façon de te regarder', 'ma persévérance', 'mon odeur', 'ma façon de t\'aimer'];
const EMOJI = ['notre premier rendez-vous', 'ton film préféré', 'notre rendez-vous idéal', 'ta journée d\'aujourd\'hui', 'ce que tu ressens pour moi', 'nos prochaines vacances', 'ton plat préféré', 'notre premier baiser', 'ta plus grande peur', 'ton rêve le plus fou', 'notre futur', 'ton humeur maintenant', 'une dispute qu\'on a eue', 'ce que tu feras ce week-end', 'ta chanson préférée', 'notre maison idéale', 'moi, en 5 emojis', 'ton métier de rêve', 'notre soirée parfaite', 'ton enfance'];
const BLIND = ['qui te fait penser à moi', 'de notre premier moment ensemble', 'parfaite pour notre premier slow', 'que tu chantes sous la douche', 'qui te met de bonne humeur', 'qui te fait pleurer', 'pour un road trip à deux', 'que tu écoutais à 15 ans', 'qui décrit notre histoire', 'que tu mettrais à notre mariage', 'pour danser le kompa ensemble', 'qui te donne envie de m\'appeler', 'que tu ne peux pas t\'empêcher de danser', 'la plus romantique que tu connais', 'qui passe toujours dans ta tête', 'pour réveiller quelqu\'un en douceur'];
const FLIRT = ['Qu\'est-ce qui t\'a attiré(e) chez moi en premier ?', 'Décris-moi en trois mots, version séduisante.', 'À quel moment as-tu eu le plus envie de m\'embrasser ?', 'Quel détail chez moi te fait craquer en secret ?', 'Quelle tenue aimerais-tu me voir porter à notre prochain date ?', 'Quel est ton rendez-vous idéal avec moi, du début à la fin ?', 'Où aimerais-tu recevoir un baiser surprise ?', 'Qu\'est-ce que je fais qui te fait rougir ?', 'Quel compliment rêves-tu que je te fasse ?', 'Quelle chanson mettrais-tu pour un slow avec moi ?', 'Si on était seuls sur une île ce soir, on ferait quoi ?', 'Quel est le message de moi que tu as relu plusieurs fois ?', 'Quel est ton plus beau souvenir de nous deux ?', 'Que ferais-tu si je t\'embrassais maintenant ?', 'Quel parfum aimerais-tu sentir sur moi ?', 'Quel est le moment de la journée où tu penses le plus à moi ?', 'Qu\'est-ce qui te donne envie de me prendre la main ?', 'Quelle est la chose la plus romantique que tu voudrais faire avec moi ?', 'Tu préfères que je te séduise avec des mots ou avec des gestes ?', 'Quel est ton point faible quand quelqu\'un te plaît ?'];
const HOT_PAIRS = [['Un massage', 'Un bain à deux'], ['Un baiser dans le cou', 'Un baiser sur la main'], ['Un slow collé-serré', 'Une danse endiablée'], ['Un dîner aux chandelles', 'Un petit-déjeuner au lit'], ['Des mots doux à l\'oreille', 'Un long regard'], ['Un week-end surprise', 'Une soirée surprise'], ['Un câlin sous la pluie', 'Un câlin au coin du feu'], ['Te séduire avec des mots', 'Te séduire avec des gestes'], ['Un message coquin', 'Un vocal coquin'], ['Une nuit à l\'hôtel', 'Une nuit à la belle étoile'], ['Un baiser volé', 'Un baiser attendu'], ['Être séduit(e)', 'Séduire'], ['Une tenue élégante', 'Une tenue décontractée'], ['Un rendez-vous mystère', 'Un rendez-vous planifié'], ['Danser collés', 'Regarder un film collés']];

/* duel : vérités, actions (avec photo à envoyer), défis photo, questions libres */
export const PROMPTS = {
  verite: ['Quel est ton plus grand rêve que tu n\'as jamais dit à personne ?', 'Quelle est la chose la plus folle que tu aies faite par amour ?', 'Qu\'est-ce qui te fait le plus peur dans une relation ?', 'Quel est ton pire souvenir de rendez-vous ?', 'Quelle est la première chose que tu as remarquée chez moi ?', 'Quel est ton plus gros mensonge (sans conséquence) ?', 'De quoi es-tu le plus fier(e) ?', 'Qu\'est-ce que tu n\'oserais jamais avouer à ta famille ?', 'Quelle est ta plus grande insécurité ?', 'Quelle est la dernière fois que tu as pleuré, et pourquoi ?', 'Quel est le défaut que tu détestes chez toi ?', 'Quelle est la chose la plus embarrassante qui te soit arrivée ?', 'Qui était ton premier crush ?', 'Qu\'est-ce que tu changerais dans ta vie si tu pouvais ?', 'Quelle est l\'habitude bizarre que personne ne connaît ?', 'Quel est le meilleur conseil qu\'on t\'ait donné ?', 'Si tu pouvais revivre une journée, laquelle ?', 'Qu\'est-ce qui te rend jaloux(se) ?', 'Quelle est ta plus grande peur pour l\'avenir ?', 'Quel est le moment où tu as été le plus heureux(se) ?', 'Qu\'est-ce que tu penses vraiment de mes amis ?', 'Quel est ton plaisir coupable ?', 'Quelle promesse n\'as-tu jamais tenue ?', 'Qu\'est-ce qui te fait craquer chez moi ?', 'Quel est le secret que tu gardes depuis le plus longtemps ?', 'Qu\'est-ce que tu aimerais que je fasse plus souvent ?', 'Quelle est ta plus grosse bêtise d\'enfance ?', 'Quel est le métier que tu aurais adoré faire ?', 'Quelle est la chose la plus gentille qu\'on ait faite pour toi ?', 'Quel message aurais-tu aimé ne jamais envoyer ?'],
  action: ['Fais ta meilleure grimace et envoie la photo', 'Prends un selfie avec l\'objet le plus bizarre autour de toi', 'Écris mon prénom sur un papier avec un cœur et prends-le en photo', 'Montre-moi ce qu\'il y a dans ton frigo en ce moment', 'Prends une photo de ta vue actuelle', 'Fais une pose de mannequin et prends-toi en photo', 'Imite ton émoji préféré en photo', 'Prends en photo la chose qui te fait penser à moi', 'Dessine-moi en 30 secondes et envoie le dessin', 'Montre ta chaussure la plus vieille', 'Fais un selfie avec la coiffure la plus folle possible', 'Prends en photo ton coin préféré de ta maison', 'Fais une photo de ta main qui forme un cœur', 'Mets un vêtement à l\'envers et montre-le', 'Prends en photo le dernier truc que tu as mangé', 'Écris un mini poème pour moi et prends-le en photo', 'Fais un selfie avec ta plus belle expression de surprise', 'Prends une photo de toi en train de faire un bisou à l\'écran', 'Construis une petite tour avec ce que tu as sous la main et montre-la', 'Prends une photo de toi avec des lunettes (n\'importe lesquelles)', 'Recrée la photo de profil de quelqu\'un et envoie-la', 'Prends une photo du ciel maintenant', 'Fais un selfie avec la tête de quelqu\'un qui vient de gagner au loto', 'Montre ta tasse ou ton verre préféré', 'Fais une photo de ton plus beau sourire'],
  verite_hot: ['Quelle partie de moi préfères-tu regarder ?', 'Où aimerais-tu qu\'on s\'embrasse pour la première fois / la prochaine fois ?', 'Quel est ton fantasme de rendez-vous le plus romantique ?', 'Qu\'est-ce qui te fait le plus d\'effet chez moi ?', 'As-tu déjà rêvé de moi ? Raconte.', 'Quel est le compliment qui te fait fondre ?', 'Quel moment avec moi t\'a donné le plus chaud ?', 'Tu préfères les baisers doux ou passionnés ?', 'Quelle tenue de moi te rend fou ou folle ?', 'Quel est le geste qui te met immédiatement dans l\'ambiance ?', 'Qu\'est-ce que tu n\'as jamais osé me demander ?', 'Quelle est ta zone préférée pour un bisou ?', 'Décris notre prochain rendez-vous idéal en détail.', 'Quel parfum ou quelle odeur te rend dingue ?', 'Quel est le message le plus séduisant que tu aies reçu ?'],
  action_hot: ['Envoie une photo de ton regard le plus charmeur', 'Prends une photo de ta tenue préférée pour un date', 'Envoie un selfie avec ton plus beau sourire en coin', 'Prends en photo tes lèvres qui envoient un bisou', 'Envoie une photo de ton parfum', 'Prends une photo dans la lumière la plus flatteuse de chez toi', 'Envoie la photo de toi que tu trouves la plus séduisante (habillé(e))', 'Écris « je pense à toi » sur ta main et envoie la photo', 'Prends une photo de ta main posée sur ton cœur', 'Envoie une photo de l\'endroit où tu aimerais qu\'on se retrouve ce soir'],
  photo: ['Ce que tu vois en ce moment', 'Ton meilleur selfie grimace', 'Ton plat ou ta boisson du moment', 'Un objet qui te fait penser à moi', 'Ta tenue du jour', 'Ton endroit préféré de la maison', 'Le ciel au-dessus de toi', 'Ta chaussure préférée', 'Quelque chose de rouge', 'Quelque chose qui te fait sourire', 'Ton reflet dans quelque chose (pas un miroir)', 'La chose la plus vieille autour de toi', 'Ton selfie « je viens de me réveiller »', 'Une ombre originale', 'Ton livre, film ou série du moment', 'Un truc que tu ne devrais pas avoir acheté', 'Ton dessin d\'un chat en 10 secondes', 'La photo la plus artistique possible de ta fourchette', 'Ton imitation d\'une statue', 'Quelque chose en forme de cœur', 'Ton meilleur « regard de star »', 'Ta plante, ou ce qui ressemble le plus à une plante', 'La couleur qui me ressemble', 'Ton porte-clés ou ton objet porte-bonheur', 'Ce que tu manges en cachette', 'Ton coin de travail', 'La chose la plus douce que tu puisses toucher', 'Ta meilleure pose de super-héros', 'Une photo floue volontairement artistique', 'Quelque chose qui te rappelle notre premier date'],
  ask: ['Quel est ton souvenir préféré de nous deux ?', 'Qu\'est-ce qui te rend le plus heureux(se) en ce moment ?', 'Si on partait demain, tu m\'emmènerais où ?', 'Quel est ton rêve pour nous dans 5 ans ?', 'Qu\'est-ce que je fais qui te fait toujours rire ?', 'Quelle chanson te fait penser à moi ?', 'Quelle est la plus belle chose que je t\'aie dite ?', 'Qu\'est-ce que tu as pensé de moi la première fois ?', 'Quelle est ta façon préférée de passer du temps avec moi ?', 'Qu\'est-ce que tu aimerais qu\'on essaie ensemble ?', 'Quel est le plus beau compliment qu\'on t\'ait fait ?', 'Qu\'est-ce qui te stresse en ce moment ?', 'De quoi as-tu besoin quand tu es triste ?', 'Quel est ton plus grand objectif cette année ?', 'Quelle est ta plus grande qualité selon toi ?', 'Quel est le film que tu pourrais revoir 100 fois ?', 'Qu\'est-ce qui te manque le plus de ton enfance ?', 'Quelle est la personne qui t\'a le plus inspiré(e) ?', 'Si tu avais une journée sans aucune obligation, tu ferais quoi ?', 'Qu\'est-ce que je pourrais faire pour te rendre encore plus heureux(se) ?'],
};
const VERITE_T = [['Quel est ton plus grand ', ['rêve', 'regret', 'défaut', 'secret', 'talent caché', 'fou rire', 'moment de honte', 'kiff']], ['Raconte-moi ', ['ta pire honte au lycée', 'ton premier baiser', 'ton plus beau voyage', 'ton pire rendez-vous', 'une fois où tu as menti', 'ta plus grande dispute', 'ta journée parfaite', 'ce qui t\'a fait tomber amoureux(se)']]];
const PHOTO_T = [['Quelque chose de ', ['bleu', 'jaune', 'vert', 'rose', 'doré', 'tout petit', 'très doux', 'très bruyant', 'très ancien', 'rond', 'brillant']], ['Une photo qui représente ', ['ton humeur', 'ta semaine', 'ton enfance', 'ton rêve', 'l\'amour', 'la liberté', 'le bonheur', 'ce soir', 'nous deux', 'ta famille']]];
const ASK_T = [['Qu\'est-ce que tu penses vraiment de ', ['mes amis', 'ma famille', 'mon style', 'ma cuisine', 'mes habitudes', 'nos disputes', 'notre avenir', 'mon métier']], ['Si tu devais choisir entre ', ['l\'amour et l\'argent', 'la plage et la montagne', 'le passé et le futur', 'Paris et New York', 'être célèbre et être riche', 'voler et être invisible']]];

/* énigmes générées : calcul, suites, anagrammes, logique */
const WORDS_ANA = ['AMOUR', 'BISOU', 'CÂLIN', 'TENDRE', 'COEUR', 'SOURIRE', 'PLAGE', 'ÉTOILE', 'DANSE', 'PASSION', 'BAISER', 'RÊVE', 'FLEUR', 'MANGUE', 'KOMPA', 'MUSIQUE', 'VOYAGE', 'SOLEIL', 'NUAGE', 'DOUCEUR'];
function opts(right, wrong) { const o = shuffle([right, ...wrong.filter(w => w !== right).slice(0, 3)]); return { o: o.map(String), ok: o.indexOf(right) }; }
function riddleGen() {
  const kind = R(['prix', 'suite', 'suite', 'ana', 'age', 'heure', 'calc']);
  if (kind === 'prix') { const n = 2 + Math.floor(Math.random() * 4), p = 5 * (2 + Math.floor(Math.random() * 10)), m = n + 1 + Math.floor(Math.random() * 4), ans = p * m; const it = R(['roses', 'bougies', 'chocolats', 'mangues', 'cartes postales']); const { o, ok } = opts(ans, [ans + p, ans - p, p * n + m, ans + 5]); return { q: `${n} ${it} coûtent ${p * n} gourdes. Combien coûtent ${m} ${it} ?`, o: o.map(x => x + ' gourdes'), ok }; }
  if (kind === 'suite') {
    const t = R(['arith', 'geo', 'carre', 'fibo']); let s, nx;
    if (t === 'arith') { const a = 1 + Math.floor(Math.random() * 20), d = 2 + Math.floor(Math.random() * 9); s = [0, 1, 2, 3].map(k => a + k * d); nx = a + 4 * d; }
    else if (t === 'geo') { const a = 1 + Math.floor(Math.random() * 4), r = 2 + Math.floor(Math.random() * 2); s = [0, 1, 2, 3].map(k => a * r ** k); nx = a * r ** 4; }
    else if (t === 'carre') { const a = 1 + Math.floor(Math.random() * 5); s = [0, 1, 2, 3].map(k => (a + k) ** 2); nx = (a + 4) ** 2; }
    else { const a = 1 + Math.floor(Math.random() * 3), b = a + 1 + Math.floor(Math.random() * 3); s = [a, b, a + b, a + 2 * b]; nx = 2 * a + 3 * b; }
    const { o, ok } = opts(nx, [nx + 1, nx - 2, nx + (s[3] - s[2]), nx * 2]); return { q: `Quel nombre vient après : ${s.join(', ')}, … ?`, o, ok };
  }
  if (kind === 'ana') { const w = R(WORDS_ANA), sc = shuffle([...w]).join(''); const { o, ok } = opts(w, sample(WORDS_ANA.filter(x => x.length === w.length || Math.abs(x.length - w.length) < 2), 3)); return { q: `Remets les lettres dans l'ordre : ${sc === w ? [...w].reverse().join('') : sc}`, o, ok }; }
  if (kind === 'age') { const a = 18 + Math.floor(Math.random() * 15), d = 2 + Math.floor(Math.random() * 8), y = 3 + Math.floor(Math.random() * 10); const { o, ok } = opts(a + d + y, [a + y, a + d, a + d + y + 2]); return { q: `J'ai ${a} ans et mon amour a ${d} ans de plus que moi. Quel âge aura mon amour dans ${y} ans ?`, o: o.map(x => x + ' ans'), ok }; }
  if (kind === 'heure') { const h = 7 + Math.floor(Math.random() * 12), m = R([0, 15, 30, 45]), add = R([45, 75, 90, 105, 135, 150]); const t = h * 60 + m + add, f = x => `${Math.floor(x / 60) % 24} h ${String(x % 60).padStart(2, '0')}`; const { o, ok } = opts(f(t), [f(t + 15), f(t - 15), f(t + 60)]); return { q: `Le rendez-vous commence à ${f(h * 60 + m)} et dure ${add} minutes. À quelle heure se termine-t-il ?`, o, ok }; }
  const a = 2 + Math.floor(Math.random() * 9), b = 2 + Math.floor(Math.random() * 9), c = 1 + Math.floor(Math.random() * 20); const ans = a * b + c; const { o, ok } = opts(ans, [a * (b + c), ans + a, ans - b]); return { q: `Calcul express : ${a} × ${b} + ${c} = ?`, o, ok };
}
const RIDDLES = [["Plus j'ai de gardiens, moins je suis gardé. Qui suis-je ?", ['Une prison', 'Un secret', 'Un trésor', 'Un coffre'], 1], ['Je voyage partout dans le monde en restant dans un coin. Qui suis-je ?', ['Une carte', 'Un avion', 'Un timbre', 'Un rêve'], 2], ["Qu'est-ce qui se brise dès qu'on prononce son nom ?", ['Un verre', 'Une promesse', 'Le silence', 'Un cœur'], 2], ["J'ai des touches mais je n'ouvre aucune porte.", ['Une serrure', 'Un piano', 'Un gardien', 'Un coffre'], 1], ["Qu'est-ce qui a un cœur mais ne bat pas ?", ['Une horloge', 'Une pierre', 'Un livre', 'Un artichaut'], 3], ['Je monte et je descends sans jamais bouger.', ['Un escalier', 'Un ascenseur', 'Une balançoire', 'La marée'], 0], ["Qu'est-ce qui t'appartient, mais que les autres utilisent plus que toi ?", ['Ton téléphone', 'Ton prénom', 'Ta voiture', 'Ton temps'], 1], ["Je suis plein de trous mais je retiens l'eau.", ['Un filet', 'Une passoire', 'Une éponge', 'Un seau'], 2], ["Qu'est-ce qui court sans jamais marcher ?", ['Le vent', 'Une horloge', 'Une rumeur', 'Une rivière'], 3], ['Plus tu en prends, plus tu en laisses derrière toi.', ['Des pas', 'Des photos', 'Du temps', 'Des souvenirs'], 0], ["J'ai un cou mais pas de tête, deux bras mais pas de mains.", ['Une chemise', 'Une bouteille', 'Un pull', 'Une chaise'], 0], ["Qu'est-ce qui devient plus mouillé à mesure qu'il sèche ?", ['Une éponge', 'Une serviette', 'Le linge', 'Une plante'], 1], ["Je parle toutes les langues sans en avoir appris aucune.", ['Un perroquet', 'Un écho', 'Un livre', 'Un traducteur'], 1], ["Qu'est-ce qui monte mais ne redescend jamais ?", ["L'âge", 'Un ballon', 'La fumée', 'Le soleil'], 0], ["Je me lève le matin et je me couche le soir sans jamais dormir.", ['Le soleil', 'Un coq', 'Un réveil', 'La lune'], 0]];

/* ------------------------------------------------------------------ générateurs ------------------------------------------------------------------ */
const G = {
  tot: () => { const [c, label] = R(TOT_CATS), [a, b] = pair(L[c]); return { q: `${label} : ${a} ou ${b} ?`, o: [a, b] }; },
  wyl: () => ({ q: wylQ(), o: ['Oui, évidemment', 'Oui… mais avec des questions', 'Honnêtement, non'] }),
  flag: () => ({ q: flagQ(), o: ['Green flag', 'Red flag', 'Ça dépend'] }),
  never: () => ({ q: neverQ(), o: ['Je l\'ai déjà fait', 'Jamais'] }),
  sync: rel => (rel === 'new' ? syncNew() : Math.random() < .1 ? (([q, pool]) => ({ q, o: sample(pool, Math.min(4, pool.length)) }))(R(SYNC)) : syncItem()),
  know: rel => (rel === 'new' ? knowNew() : Math.random() < .1 ? (([q, pool]) => ({ q, o: sample(pool, Math.min(4, pool.length)) }))(R(KNOW)) : knowItem()),
  guessnum: () => ({ q: numQ(), o: ['1 à 2', '3 à 4', '5 à 6', '7 à 8', '9 à 10'] }),
  who: () => ({ q: whoQ(), o: null }),
  riddle: () => { if (Math.random() < 0.35) { const [q, o, ok] = R(RIDDLES); return { q, o, ok }; } return riddleGen(); },
  fid: () => { const [qui] = R(FID.qui), rep = sample(FID.rep, 4); return { q: `${qui} ${R(FID.quoi)} ${R(FID.quand)}. Tu fais quoi ?`, o: rep.map(r => r[0]), p: rep.map(r => r[1]) }; },
  compli: () => ({ q: `Un compliment sincère sur ${R(COMPLI)}`, o: null }),
  emoji: () => ({ q: `Raconte en emojis : ${R(EMOJI)}`, o: null, tag: 'Seulement des emojis' }),
  blind: () => ({ q: `La chanson ${R(BLIND)} (titre et artiste)`, o: null }),
  flirt: () => ({ q: R(FLIRT), o: null, tag: 'Flirt' }),
  wyrhot: () => (Math.random() < .2 ? (([a, b]) => ({ q: `Tu préfères… ${low(a)} ou ${low(b)} ?`, o: [a, b] }))(R(HOT_PAIRS)) : hotPair()),
  mash: null, // plan de soirée : catégories dans l'ordre, options tirées au hasard (voir planMash)
};
const MASH = [['On mange où ?', ['Restaurant chic', 'Street food', 'Cuisine maison', 'Pique-nique', 'Food truck', 'Restaurant haïtien', 'Sushi bar', 'Barbecue']], ['L\'activité ?', L.activites], ['Le dessert ?', L.desserts], ['La musique de la soirée ?', L.musiques], ['La tenue ?', ['Très chic', 'Décontractée', 'Assortie', 'Pyjama', 'Tout en blanc', 'Style années 90']], ['On y va comment ?', ['En voiture', 'À pied', 'À moto', 'En taxi', 'En tap-tap', 'À vélo']], ['La fin de soirée ?', L.soirees], ['Le budget ?', ['Gratuit', 'Petit', 'Moyen', 'On se fait plaisir']]];

/* le nombre de questions par partie */
export const COUNT = { tot: 10, riddle: 8, flirt: 8, compli: 6, emoji: 6, blind: 6, fid: 8, mash: 8 };

/* génère n questions uniques pour un jeu, en évitant les clés déjà vues ; mélange avec la liste fixe du jeu */
export const itemKey = it => qkey(it.q);
/* Ceci ou cela : la finale propose un « choix impossible » à 3 options, dans un thème qui s'y prête */
const TOT_FINAL = [['cadeaux', 'Le cadeau'], ['superpouvoirs', 'Le super-pouvoir'], ['moments', 'Le moment parfait'], ['villes', 'Destination']];
export function totFinal(seen = new Set()) {
  let it;
  for (let t = 0; t < 50; t++) {
    const [c, label] = R(TOT_FINAL), [a, b, d] = sample(L[c], 3);
    it = { q: fr(`${label} : ${a}, ${b} ou ${d} ?`), o: [a, b, d], final: true };
    if (!seen.has(qkey(it.q))) break;
  }
  return it;
}

/* Qui de nous deux ? : la finale pose une « question du duo », plus personnelle */
const WHO_FINAL = {
  couple: ['Qui de nous deux a fait le premier pas ?', 'Qui de nous deux pense le plus à l\'autre dans la journée ?', 'Qui de nous deux a eu le coup de foudre en premier ?', 'Qui de nous deux serait le plus perdu sans l\'autre ?', 'Qui de nous deux fait le plus d\'efforts pour les surprises ?', 'Qui de nous deux dit « je t\'aime » le plus souvent ?', 'Qui de nous deux se souvient le mieux de notre premier rendez-vous ?', 'Qui de nous deux céderait en premier après une dispute ?'],
  new: ['Qui de nous deux a envoyé le premier message ?', 'Qui de nous deux est le plus curieux de l\'autre ?', 'Qui de nous deux a le plus envie de se revoir ?', 'Qui de nous deux cache le mieux ce qu\'il ressent ?', 'Qui de nous deux proposera le prochain rendez-vous ?', 'Qui de nous deux a le plus souri pendant cette partie ?'],
};
export function whoFinal(seen = new Set(), rel = 'couple') {
  const pool = WHO_FINAL[rel] || WHO_FINAL.couple;
  const fresh = pool.filter(q => !seen.has(qkey(q)));
  return { q: R(fresh.length ? fresh : pool), o: null, final: true };
}
/* Je n'ai jamais : la finale est une confession plus personnelle */
const NEVER_FINAL = {
  couple: ['caché un cadeau pendant des semaines pour te faire la surprise', 'relu nos premiers messages', 'pleuré en pensant à nous', 'eu envie de te dire « je t\'aime » sans oser', 'imaginé notre mariage', 'parlé de toi à ma mère dès le début', 'gardé un objet de notre premier rendez-vous'],
  new: ['parlé de toi à un(e) ami(e) après notre premier échange', 'relu notre conversation avant de m\'endormir', 'regardé tes photos plus d\'une fois', 'hésité longtemps avant de t\'écrire', 'imaginé notre premier rendez-vous'],
};
function neverFinal(seen = new Set(), rel = 'couple') {
  const pool = NEVER_FINAL[rel] || NEVER_FINAL.couple;
  const fresh = pool.filter(q => !seen.has(qkey('Je n\'ai jamais… ' + q)));
  return { q: 'Je n\'ai jamais… ' + R(fresh.length ? fresh : pool), o: ['Je l\'ai déjà fait', 'Jamais'], final: true };
}
/* Tu me connais ? : la finale est une question ouverte, sans propositions */
const KNOW_OPEN = {
  couple: ['Mon plat préféré ?', 'La chanson que j\'écoute le plus en ce moment ?', 'Le pays où je rêve de partir avec toi ?', 'Ce que je préfère chez toi ?', 'Mon plus grand défaut ?', 'Le souvenir de nous que je préfère ?', 'Ce qui me stresse le plus en ce moment ?', 'Mon film préféré ?', 'Le cadeau qui me ferait le plus plaisir ?', 'Mon dessert préféré ?', 'Ce que je ferais si je gagnais au loto ?', 'Mon surnom préféré pour toi ?'],
  new: ['Mon plat préféré ?', 'La chanson que j\'écoute le plus en ce moment ?', 'Le pays où je rêve d\'aller ?', 'Mon passe-temps préféré ?', 'Mon film préféré ?', 'Ce que je fais le dimanche matin ?', 'Mon dessert préféré ?', 'Ce que je ferais si je gagnais au loto ?', 'Le métier que je rêvais de faire enfant ?', 'Ma qualité principale ?'],
};
function knowOpen(seen = new Set(), rel = 'couple') {
  const pool = KNOW_OPEN[rel] || KNOW_OPEN.couple;
  const fresh = pool.filter(q => !seen.has(qkey(q)));
  return { q: R(fresh.length ? fresh : pool), o: null, open: true, final: true };
}

/* Tu préfères coquin : chaque manche existe en 3 paliers ; le moteur choisit selon la limite la plus douce */
export function wyrhotTiered(n, seen = new Set()) {
  const out = [], used = new Set();
  // de la finale vers le début : les dernières manches, les seules à utiliser le palier audacieux, piochent en premier
  for (let i = n - 1; i >= 0; i--) {
    // jamais deux fois la même option dans une partie, et pas de question déjà vue si possible
    const tiers = [0, 1, 2].map(t => { let it; for (let k = 0; k < 60; k++) { it = hotPairTier(t); if (!it.o.some(o => used.has(o)) && (k > 40 || !seen.has(qkey(it.q)))) break; } it.o.forEach(o => used.add(o)); return it; });
    out.unshift({ ...tiers[0], tiers, final: i === n - 1 });
  }
  return out;
}

/* jeux P1 et P2 : chaque générateur renvoie les questions de toute la partie, dans l'ordre */
const uniq = (n, seen, make) => { const out = [], keys = new Set(); for (let t = 0; t < 600 && out.length < n; t++) { const it = make(out.length); if (!it) break; it.q = fr(it.q); const k = qkey(it.q); if (keys.has(k) || (t < 300 && seen.has(k))) continue; keys.add(k); out.push(it); } return out; };
const withFinal = items => items.map((it, i) => (i === items.length - 1 ? { ...it, final: true } : it));
function wylGen(n, seen, rel) {
  const lvl = i => (i < 2 ? 0 : i < 4 ? 1 : 2);
  const items = uniq(n - 1, seen, i => ({ q: wylText(R(WYL_LEVELS[lvl(i)]), rel), o: WYL_SCALE, lvl: lvl(i) + 1, ...(i === 2 || i === 3 ? { cons: R(WYL_CONS) } : {}) }));
  return items.concat([{ q: fr(wylText(R(WYL_FINAL), rel)), o: WYL_SCALE, lvl: 3, final: true }]);
}
function flirtGen(n, seen) {
  const plan = [0, 0, 1, 1, 2, 2], lv = ['doux', 'intime', 'audacieux'];
  return Array.from({ length: n }, (_, i) => {
    const tiers = [0, 1, 2].map(t => { const out = new Set(); for (let k = 0; k < 40 && out.size < 3; k++) out.add(fr(flirtQ(lv[t]))); return [...out]; });
    return { q: tiers[plan[i] ?? 2][0], tiers, ...(i === 2 || i === 4 ? { mission: FLIRT_MISSIONS.map(R) } : {}) };
  });
}
function askGen(n, seen, rel) {
  const themes = rel === 'new' ? { ...ASK_THEMES, ...ASK_NEW } : ASK_THEMES, names = Object.keys(themes), forb = sample(ASK_FORBIDDEN, n);
  return Array.from({ length: n }, (_, i) => ({ q: 'Pose-moi une question', cards: sample(names, 3).map(t => ({ theme: t, q: fr(R(themes[t])) })), forbidden: fr(forb[i % forb.length]) }));
}
function mashGen(n) {
  const cards = Object.fromEntries(Object.entries(MASH_CARDS).map(([k, l]) => [k, R(l)]));
  const lieu = cards.lieu[0][0], budget = ['petit', 'moyen', 'folie'].indexOf(cards.budget[0]);
  const stages = MASH_STAGES.map(st => (lieu === 'm' && /comment/.test(st[0]) ? MASH_AMBIANCE : st));
  const events = new Set(sample([1, 2, 3, 4, 5], 2));
  return stages.slice(0, n).map(([q, pool], i) => {
    let ok = pool.filter(([, where, b]) => where.includes(lieu) && b <= budget);
    if (ok.length < 4) ok = ok.concat(sample(pool.filter(x => !ok.includes(x)), 4 - ok.length));
    return { q, o: sample(ok, 4).map(x => x[0]), cards: { budget: cards.budget[1], lieu: cards.lieu[1], moment: cards.moment[1] }, ...(events.has(i) ? { event: R(MASH_EVENTS) } : {}) };
  });
}
export const LIVE_GEN = {
  wyrhot: (n, seen) => wyrhotTiered(n, seen),
  wyl: wylGen,
  flag: (n, seen) => withFinal(uniq(n, seen, () => G.flag())),
  guessnum: (n, seen) => uniq(n, seen, () => ({ q: numQ() })),
  sync: (n, seen) => withFinal(uniq(n, seen, () => ({ q: R(SYNC_OPEN) }))),
  riddle: (n, seen) => withFinal(uniq(n, seen, () => G.riddle())),
  photo: (n, seen) => withFinal(uniq(n, seen, () => photoChallenge())),
  askme: askGen,
  fid: (n, seen) => withFinal(uniq(n, seen, () => G.fid())),
  mash: mashGen,
  flirt: flirtGen,
  q36: () => Q36.map((q, i) => ({ q, tag: `Porte ${Math.floor(i / 6) + 1} · ${Q36_DOORS[Math.floor(i / 6)]}` })),
};
export const LIVE_FINAL = { know: (seen, rel) => knowOpen(seen, rel), tot: seen => totFinal(seen), who: (seen, rel) => whoFinal(seen, rel), never: (seen, rel) => neverFinal(seen, rel) };

export function generate(mode, base, n, seen = new Set(), rel = 'couple') {
  if (mode === 'mash') return MASH.map(([q, pool]) => ({ q, o: sample(pool, 4) }));
  const fn = G[mode];
  const fixed = (base || []).filter(Boolean);
  const out = [], keys = new Set();
  const key = it => qkey(it.q);
  const push = it => { const k = key(it); if (keys.has(k)) return false; keys.add(k); out.push(it); return true; };
  // d'abord des questions jamais vues, puis on autorise les déjà vues si le stock est épuisé
  for (const allowSeen of [false, true]) {
    for (let t = 0; t < 400 && out.length < n; t++) {
      // pour deux personnes qui se découvrent, pas de questions fixes pensées pour un couple
      const it = fn && (rel === 'new' || Math.random() < 0.75 || !fixed.length) ? fn(rel) : R(fixed);
      if (!it) break;
      it.q = fr(it.q);
      if (!allowSeen && seen.has(key(it))) continue;
      push(it);
    }
    if (out.length >= n) break;
  }
  return out.slice(0, n);
}


/* Flirt et coquin : trois intensités. Suggestif, jamais explicite. */
export const LEVELS = [['doux', 'Doux'], ['intime', 'Intime'], ['audacieux', 'Audacieux']];
const SPICY = {
  ask: {
    doux: FLIRT,
    intime: ['Qu\'est-ce que tu ressens exactement quand je te regarde dans les yeux ?', 'Quel est le moment où tu t\'es senti(e) le plus proche de moi ?', 'Qu\'est-ce que tu n\'as encore jamais osé me dire ?', 'Quelle partie de toi aimerais-tu que je découvre davantage ?', 'Qu\'est-ce qui te fait te sentir désiré(e) ?', 'Quelle est la chose la plus intime que tu aimerais partager avec moi ?', 'Raconte-moi un rêve que tu as fait de nous deux.', 'Qu\'est-ce qui te donne des frissons chez moi ?', 'À quoi penses-tu juste avant de t\'endormir, quand tu penses à moi ?', 'Quel geste tendre aimerais-tu recevoir plus souvent ?', 'Qu\'est-ce qui te rend vulnérable avec moi ?', 'Quelle odeur, quelle voix, quel détail de moi te reste en tête ?', 'Comment imagines-tu notre première nuit à parler jusqu\'au matin ?', 'Qu\'est-ce qui te ferait te sentir parfaitement en confiance avec moi ?', 'Quelle chanson voudrais-tu qu\'on écoute, blottis l\'un contre l\'autre ?', 'Qu\'est-ce que tu aimes le plus quand on est seuls tous les deux ?', 'Quel moment de nous voudrais-tu revivre, seconde par seconde ?', 'Qu\'est-ce qui te fait battre le cœur plus vite quand je t\'écris ?'],
    audacieux: ['Quelle tenue aimerais-tu me voir porter juste pour toi ?', 'Où aimerais-tu que je t\'embrasse, là, maintenant ?', 'Décris-moi le baiser parfait, du premier au dernier instant.', 'Qu\'est-ce qui te fait le plus craquer quand je m\'approche de toi ?', 'Quel est ton point faible quand quelqu\'un te chuchote à l\'oreille ?', 'Si on était seuls ce soir, comment commencerait la soirée ?', 'Quel message de ma part te ferait rougir au travail ?', 'Tu préfères que je prenne les devants, ou te laisser faire ?', 'Quel endroit inattendu rêverais-tu pour un baiser volé ?', 'Qu\'est-ce que tu aimerais que je te murmure ?', 'Quelle est ta façon préférée d\'être séduit(e) ?', 'Décris notre rendez-vous parfait… jusqu\'à la dernière minute.', 'Qu\'est-ce que je fais, sans le savoir, qui te rend fou ou folle ?', 'Quel est le compliment le plus audacieux que tu oserais me faire ?', 'Quel parfum voudrais-tu sentir sur ma peau ?'],
  },
  verite: {
    doux: PROMPTS.verite_hot.slice(0, 8),
    intime: ['Quel est le moment où tu as eu le plus envie de moi sans le dire ?', 'Qu\'est-ce qui te met immédiatement en confiance ?', 'Quelle est la chose la plus romantique que tu aies imaginée avec moi ?', 'Qu\'est-ce qui te trouble le plus chez moi ?', 'As-tu déjà relu nos messages en souriant ? Lesquels ?', 'Quelle est ta plus grande envie avec moi en ce moment ?', 'Qu\'est-ce qui te fait te sentir beau ou belle ?', 'Quel est ton souvenir le plus tendre avec quelqu\'un ?'],
    audacieux: PROMPTS.verite_hot.slice(8).concat(['Quel est ton fantasme de rendez-vous, sans filtre (mais sans détails crus) ?', 'Qu\'est-ce qui t\'allume en premier : un regard, une voix, un geste ?', 'Quel est l\'endroit le plus fou où tu aimerais un rendez-vous à deux ?', 'Qu\'est-ce que tu aimerais que j\'ose avec toi ?']),
  },
  action: {
    doux: ['Envoie un selfie avec ton plus beau sourire, juste pour moi', 'Écris « je pense à toi » sur ta main et envoie la photo', 'Prends une photo de ta main posée sur ton cœur', 'Envoie une photo de l\'endroit où tu aimerais qu\'on se retrouve ce soir'],
    intime: ['Envoie une photo de ton regard, en gros plan', 'Prends une photo de toi dans ta lumière préférée', 'Envoie la photo de toi que tu trouves la plus séduisante (habillé(e))', 'Prends en photo tes lèvres qui envoient un bisou', 'Envoie une photo de ton parfum, et dis-moi quand tu le portes'],
    audacieux: ['Envoie une photo de ta tenue préférée pour un date', 'Prends un selfie avec ton regard le plus charmeur', 'Envoie une photo en noir et blanc de ton plus beau profil', 'Mets ton plus bel habit et envoie la photo', 'Envoie une photo qui me donnerait envie de te rejoindre (habillé(e), toujours)'],
  },
};

/* idée au hasard pour un tour de jeu (action, vérité, défi photo, question libre, question à choix) */
export function suggestion(kind, opts = {}) {
  const x = suggestionRaw(kind, opts);
  return typeof x === 'string' ? fr(x) : x && { ...x, q: fr(x.q) };
}
function suggestionRaw(kind, { hot = false, mode, level, rel } = {}) {
  const lv = level || 'intime';
  if (rel === 'new' && !hot && kind === 'ask') return askNew(() => G.tot().q.replace(/^[^:]+ : /, 'Plutôt '));
  if (rel === 'new' && !hot && kind === 'verite') return veriteNew();
  if (kind === 'verite') return hot ? hotVeriteQ(lv) : (Math.random() < .15 ? R(PROMPTS.verite) : veriteQ());
  if (kind === 'action') return hot ? hotActionQ(lv) : (Math.random() < .15 ? R(PROMPTS.action) : actionQ());
  if (kind === 'photo') return Math.random() < .15 ? R(PROMPTS.photo) : photoQ();
  if (kind === 'ask') return hot ? flirtQ(level || 'doux') : (Math.random() < .1 ? R(PROMPTS.ask) : askQ(() => G.tot().q.replace(/^[^:]+ : /, 'Plutôt ')));
  if (kind === 'match') { const f = G[mode] && mode !== 'who' ? G[mode] : G.sync; const it = f(rel); return { q: it.q, o: it.o || [] }; }
  return '';
}
export { cap };

/* Questions fixes (étapes de M.A.S.H., carte « Pose-moi une question », les 36 questions dans leur ordre) :
   jamais marquées « vues », elles reviennent toujours à l'identique et gonfleraient seen_q pour rien. */
export const NO_SEEN_MODES = new Set(['mash', 'askme', 'q36']);
export const FIXED_KEYS = [...new Set([...MASH_STAGES.map(s => s[0]), MASH_AMBIANCE[0], ...Q36, 'Pose-moi une question'].map(qkey))];
// clés à retenir pour une partie : pour Pose-moi une question, les questions des cartes (elles varient), pas l'intitulé
export function seenKeysOf(mode, items) {
  if (mode === 'askme') return items.flatMap(it => (it?.cards || []).map(c => qkey(c.q)));
  if (NO_SEEN_MODES.has(mode)) return [];
  return items.filter(x => x && typeof x === 'object' && x.q).map(itemKey);
}

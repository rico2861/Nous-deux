/* Banque de questions : des listes combinées entre elles pour dépasser 1 000 questions différentes par jeu.
   Chaque générateur renvoie une question au hasard. Tout reste suggestif, jamais explicite. */
const R = a => a[Math.floor(Math.random() * a.length)];
// « de les » → « des », « de le » → « du », « à les » → « aux », « à le » → « au »
export const fr = t => String(t).replace(/\bde les\b/g, 'des').replace(/\bde le\b/g, 'du').replace(/\bà les\b/g, 'aux').replace(/\bà le\b/g, 'au');
const two = a => { const i = Math.floor(Math.random() * a.length); let j = Math.floor(Math.random() * (a.length - 1)); if (j >= i) j++; return [a[i], a[j]]; };
const low = s => s.charAt(0).toLowerCase() + s.slice(1);

/* ---------- Tu m'aimerais encore si… ---------- */
const WYL_DEV = ['un ver de terre', 'un pingouin', 'un fantôme qui te suit partout', 'une plante verte', 'un chat qui parle', 'un robot', 'une sirène', 'un escargot', 'un nuage', 'un vampire', 'un zombie gentil', 'un hamster', 'une star de TikTok', 'chauve', 'aussi petit(e) qu\'un pouce', 'très vieux ou très vieille', 'très riche mais insupportable', 'célèbre dans le monde entier', 'un dinosaure', 'un perroquet qui répète tout', 'un mime qui ne parle plus', 'un influenceur ou une influenceuse food', 'un super-héros sans pouvoir', 'un fan de foot obsédé', 'un chanteur de kompa', 'un poisson rouge', 'une licorne', 'un pirate', 'un extraterrestre', 'un chef cuisinier qui rate tout', 'un ours en peluche', 'un moustique', 'un clown', 'un pompier très occupé', 'un prof de maths', 'une célébrité détestée', 'un astronaute parti sur Mars', 'un champion d\'échecs', 'un mannequin', 'un chat de gouttière', 'un pigeon', 'un lapin géant', 'une momie', 'un chanteur d\'opéra', 'un cow-boy', 'un détective privé', 'un youtubeur gaming', 'un moine silencieux', 'une star de télé-réalité', 'un chef de chantier', 'un ninja', 'un magicien raté', 'un ours polaire', 'une tortue de 200 ans', 'un serveur de fast-food', 'un sosie de ton acteur préféré', 'un fan de karaoké', 'une poule', 'un champion de sumo', 'un robot aspirateur'];
const WYL_DO = ['ronflais comme un tracteur', 'parlais en chantant toute la journée', 'mangeais du pikliz à chaque repas', 'regardais des séries jusqu\'à 4 h du matin', 'oubliais ton anniversaire', 'riais à chaque blague nulle', 'portais le même t-shirt toute la semaine', 'collectionnais des cailloux', 'parlais à mes plantes', 'refusais de danser à notre mariage', 'commentais tout pendant les films', 'mettais la musique toujours trop fort', 'mangeais la dernière part sans demander', 'parlais de mon ex une fois par semaine', 'publiais toutes nos disputes sur les réseaux', 'dormais avec dix peluches', 'appelais ma mère cinq fois par jour', 'te réveillais à 5 h pour faire du sport', 'chantais faux sous la douche', 'laissais traîner mes chaussettes partout', 'racontais toujours la même histoire', 'perdais mes clés chaque matin', 'mettais du ketchup sur tout', 'arrivais toujours en retard', 'parlais en dormant', 'prenais 200 selfies par jour', 'refusais de partager mon dessert', 'imitais des voix de dessins animés', 'faisais des blagues de papa', 'oubliais de répondre aux messages', 'parlais avec un accent bizarre', 'mangeais en faisant du bruit', 'pleurais devant chaque pub', 'dansais dans la rue', 'écrivais des poèmes sur toi partout', 'appelais tous mes objets par un prénom', 'faisais la sieste trois fois par jour', 'riais comme une hyène', 'portais des chaussettes dépareillées', 'parlais à la troisième personne', 'mangeais des pâtes à chaque repas', 'chantais du kompa au réveil', 'mettais un réveil à 4 h', 'collectionnais des peluches', 'faisais des vidéos TikTok de nous'];
const WYL_CANT = ['ne pouvais plus jamais manger de chocolat', 'ne pouvais plus utiliser mon téléphone', 'devais déménager à l\'autre bout du monde', 'perdais tout mon argent', 'avais une voix de canard', 'ne pouvais dire que la vérité', 'devais vivre chez tes parents', 'ne pouvais sortir que la nuit', 'oubliais nos souvenirs', 'devenais ton chef au travail', 'ne pouvais plus te faire de câlin', 'ne pouvais parler qu\'en créole', 'devais porter un costume de mascotte', 'ne pouvais plus quitter la maison', 'ne pouvais plus regarder la télé', 'devais travailler la nuit', 'ne pouvais communiquer que par chansons', 'étais allergique aux fleurs', 'ne pouvais plus voyager', 'ne pouvais plus manger épicé', 'devais toujours porter du rose', 'ne pouvais parler qu\'en chuchotant', 'devais dormir dans la baignoire', 'ne pouvais plus utiliser les réseaux', 'oubliais ton prénom chaque matin', 'devenais allergique au soleil', 'perdais mes cheveux', 'ne pouvais plus danser', 'devais vivre sur un bateau', 'ne pouvais manger que des bananes'];
const WYL_T = ['', '', ' pendant une semaine', ' pendant un mois', ' pendant un an', ' pour toujours', ' du jour au lendemain', ' pendant une journée', ' tous les week-ends'];
export function wylQ() {
  const k = Math.random(), t = R(WYL_T);
  if (k < .4) return `Tu m'aimerais encore si je devenais ${R(WYL_DEV)}${t} ?`;
  const el = x => (/^[aeéèêiîoôuh]/i.test(x) ? `j'${x}` : `je ${x}`); // si j'oubliais, si je ronflais
  if (k < .75) return `Tu m'aimerais encore si ${el(R(WYL_DO))}${t} ?`;
  return `Tu m'aimerais encore si ${el(R(WYL_CANT))}${t} ?`;
}

/* ---------- Je n'ai jamais… ---------- */
const NEV = ['menti pour éviter une dispute', 'regardé le téléphone de quelqu\'un en cachette', 'regardé le profil d\'un(e) ex', 'pleuré devant un dessin animé', 'chanté sous la douche à pleine voix', 'envoyé un message à la mauvaise personne', 'fait semblant d\'aimer un cadeau', 'oublié un anniversaire important', 'dansé seul(e) devant le miroir', 'mangé quelque chose tombé par terre', 'dit « je t\'aime » en premier', 'eu un coup de foudre', 'écrit une lettre d\'amour', 'fait un voyage sur un coup de tête', 'fait une déclaration en public', 'raté un avion ou un bus important', 'stalké un(e) crush pendant une heure', 'ri au mauvais moment', 'fait semblant d\'être malade', 'chanté au karaoké', 'été jaloux(se) sans raison', 'gardé un secret plus d\'un an', 'appelé quelqu\'un par le mauvais prénom', 'dormi à la belle étoile', 'cuisiné un plat complètement raté', 'eu peur dans le noir', 'envoyé un vocal de plus de 5 minutes', 'fait une sieste de plus de 3 heures', 'menti sur mon âge', 'tapé mon prénom dans un moteur de recherche', 'dansé sous la pluie', 'fait semblant de comprendre une blague', 'supprimé un message juste après l\'avoir envoyé', 'oublié le prénom de quelqu\'un juste après l\'avoir entendu', 'bloqué quelqu\'un sur les réseaux', 'rêvé de mon/ma crush', 'écouté la même chanson 20 fois d\'affilée', 'pleuré pour une série', 'raté une marche devant tout le monde', 'été en retard à mon propre rendez-vous', 'parlé tout(e) seul(e) dans la rue', 'gagné un concours', 'perdu mes clés', 'organisé une fête surprise', 'mangé un pot de glace entier', 'pris un selfie dans une situation gênante', 'répondu « je suis en route » en sortant de la douche', 'fait un fou rire incontrôlable', 'écrit un poème', 'fait une crise de jalousie', 'menti sur mes goûts pour plaire', 'appelé un(e) ex au milieu de la nuit', 'fait semblant de dormir pour éviter une conversation', 'dépensé tout mon salaire en une journée', 'volé une frite dans l\'assiette de quelqu\'un', 'fait la tête pendant une journée entière', 'dit un secret qu\'on m\'avait confié', 'regretté un message envoyé', 'fait un régime qui a duré moins d\'un jour', 'chanté une chanson d\'amour à quelqu\'un', 'mangé au lit', 'raté un rendez-vous parce que je dormais', 'eu le cœur brisé', 'brisé le cœur de quelqu\'un', 'flirté pour obtenir quelque chose', 'fait le premier pas', 'attendu un message toute une soirée', 'refusé une deuxième date', 'été amoureux(se) d\'un(e) ami(e)', 'reçu des fleurs', 'offert des fleurs', 'dansé un slow', 'pleuré de joie', 'eu un fou rire pendant un moment sérieux', 'fait une blague qui n\'a fait rire personne', 'oublié mon téléphone toute une journée', 'parlé à un animal comme à un humain', 'mangé quelque chose de très bizarre', 'imité quelqu\'un dans son dos', 'pris une douche froide exprès', 'fait un vœu en voyant une étoile filante', 'menti à mes parents sur l\'endroit où j\'étais', 'fait semblant d\'avoir lu un livre', 'fait une sieste au travail', 'écrit le prénom de mon crush dans un cahier', 'changé de coiffure sur un coup de tête', 'fini une série en une nuit', 'utilisé une excuse bidon pour annuler', 'pleuré en écoutant une chanson'];
const NEV_C = ['', '', '', ' plus d\'une fois', ' cette année', ' en cachette', ' pour impressionner quelqu\'un', ' sur un coup de tête', ' en vacances', ' pendant un rendez-vous', ' devant ma famille', ' à 3 h du matin', ' au travail', ' avec mes amis', ' le jour de mon anniversaire'];
export const neverQ = () => {
  const a = R(NEV); let c = R(NEV_C);
  if (/rendez-vous|travail|vacances|famille|cachette|amis|anniversaire|plus d'une|nuit|journée|public/.test(a + c) && c && /rendez-vous|travail|vacances|famille|cachette|amis|anniversaire/.test(a)) c = '';
  return `Je n'ai jamais… ${a}${c}`;
};

/* ---------- Qui de nous deux ? ---------- */
const ADJ = ['jaloux(se)', 'têtu(e)', 'romantique', 'drôle', 'gourmand(e)', 'dépensier(e)', 'bavard(e)', 'organisé(e)', 'câlin(e)', 'rancunier(e)', 'courageux(se)', 'timide', 'dramatique', 'patient(e)', 'paresseux(se)', 'accro au téléphone', 'fêtard(e)', 'ponctuel(le)', 'susceptible', 'généreux(se)', 'curieux(se)', 'sensible', 'compétitif(ve)', 'sportif(ve)', 'distrait(e)', 'protecteur(trice)', 'mauvais perdant', 'bordélique', 'maniaque', 'gourmand(e) en câlins', 'grognon', 'optimiste', 'stressé(e)', 'aventurier(e)', 'casanier(e)', 'frileux(se)', 'peureux(se)', 'tête en l\'air', 'charmeur(se)', 'fleur bleue', 'sérieux(se)', 'spontané(e)', 'zen', 'impatient(e)', 'curieux(se) des secrets des autres', 'bon(ne) en cuisine', 'doué(e) pour danser', 'doué(e) pour mentir', 'à l\'aise en public', 'nostalgique', 'gourmand(e) de sucreries', 'accro aux séries', 'doué(e) pour les cadeaux', 'tactile', 'fier(e)', 'économe', 'artiste', 'mystérieux(se)', 'prévoyant(e)', 'tendre'];
const ADJ_C = ['', '', ' le matin', ' en vacances', ' en soirée', ' devant la famille', ' au téléphone', ' en voiture', ' au restaurant', ' quand on se dispute', ' le dimanche', ' quand il ou elle a faim', ' quand il ou elle est fatigué(e)', ' avec les amis', ' en public', ' pendant les fêtes', ' en famille', ' sur les réseaux', ' au travail', ' quand il fait chaud'];
const FIRST = ['dit « je t\'aime »', 's\'excuse après une dispute', 's\'endort devant un film', 'craque pour un dessert', 'appelle quand l\'autre manque', 'pleure devant un film triste', 'veut rentrer d\'une soirée', 'propose une sortie', 'oublie une date importante', 'finit le paquet de biscuits', 'rit pendant un moment sérieux', 'se perd en voiture', 'danse en soirée', 'envoie un message le matin', 'se réveille', 'perd patience', 'tombe malade', 'parle de mariage', 'fait la vaisselle', 'cède pendant une dispute'];
const WOULD = ['survivre seul(e) sur une île', 'devenir célèbre', 'oublier ses clés', 'adopter un animal sans prévenir', 'gagner à un jeu télévisé', 'se perdre dans une ville inconnue', 'faire une déclaration en public', 'organiser une fête surprise', 'manger le dernier morceau sans demander', 'partir sur un coup de tête', 'pleurer à notre mariage', 'faire la paix', 'dépenser tout son salaire', 'se faire un tatouage', 'quitter son travail pour un rêve', 'chanter au karaoké', 'parler à un inconnu', 'rire à un enterrement', 'oublier notre anniversaire', 'raconter un secret'];
export function whoQ() {
  const k = Math.random();
  if (k < .7) return `Qui de nous deux est le plus ${R(ADJ)}${R(ADJ_C)} ?`;
  if (k < .85) return `Qui ${R(FIRST)} en premier ?`;
  return `Qui serait le premier à ${R(WOULD)} ?`;
}

/* ---------- Devine le chiffre ---------- */
const LIKE = ['les surprises', 'danser', 'cuisiner', 'les câlins', 'faire la grasse matinée', 'les films d\'horreur', 'voyager', 'le sport', 'les longues discussions', 'les messages vocaux', 'le kompa', 'la plage', 'faire du shopping', 'les jeux vidéo', 'les fêtes', 'les animaux', 'la nourriture épicée', 'chanter', 'les réseaux sociaux', 'les grandes familles', 'les road trips', 'les dîners romantiques', 'le calme', 'les sorties improvisées', 'lire', 'le chocolat', 'les massages', 'les compliments', 'les cadeaux', 'les fleurs', 'la routine', 'la nouveauté', 'la pluie', 'les séries', 'les selfies', 'le café', 'me lever tôt', 'parler de l\'avenir', 'les mariages', 'les enfants', 'la montagne', 'les parcs d\'attractions', 'le froid', 'les jeux de société', 'les concerts', 'les musées', 'le camping', 'conduire', 'les bains moussants', 'écrire des messages'];
const WANT = ['partir en voyage avec toi', 'me marier', 'changer de travail', 'déménager', 'avoir un animal', 'apprendre une langue', 'faire du sport', 'sortir ce soir', 'un câlin maintenant', 'une soirée tranquille', 'un week-end surprise', 'apprendre à danser', 'cuisiner pour toi', 'retourner en vacances'];
export function numQ() {
  const k = Math.random();
  if (k < .3) return `Sur 10, à quel point j'aime ${R(LIKE)} ?`;
  if (k < .85) return `Sur 10, à quel point je suis ${R(ADJ)}${R(ADJ_C)} ?`;
  return `Sur 10, à quel point j'ai envie de ${R(WANT)} ?`;
}

/* ---------- Red flag ou green flag ? ---------- */
const FL_S = ['Ton/ta partenaire', 'Un(e) crush', 'Quelqu\'un au premier rendez-vous', 'Un(e) date', 'Ton/ta partenaire après deux ans', 'Ton/ta futur(e)', 'Quelqu\'un qui te plaît', 'Ton/ta partenaire de longue date'];
const FL_A = ['garde le code de son téléphone secret', 'répond aux messages trois heures plus tard', 'reste ami(e) avec son ex', 'like les photos d\'inconnu(e)s', 'te présente vite à sa famille', 'paie toujours l\'addition', 'veut voir tes conversations', 'se souvient de tous les petits détails', 't\'envoie « bonne nuit » chaque soir', 'n\'aime pas tes amis', 'demande pardon facilement', 'fait des projets d\'avenir avec toi', 'publie des photos de vous deux', 'ne publie jamais de photo de vous', 'parle encore de son ex', 'est jaloux(se) de tes collègues', 'fait des surprises sans raison', 'oublie les dates importantes', 'te laisse de l\'espace quand tu en as besoin', 'cuisine pour toi', 'te demande ton avis avant de décider', 'vérifie ta position en temps réel', 'dit « je t\'aime » au bout d\'une semaine', 'te fait rire même dans les mauvais jours', 'ne s\'excuse jamais', 'prend des nouvelles de ta famille', 'boude au lieu de parler', 'te soutient devant tout le monde', 'arrive toujours en retard', 'est poli(e) avec les serveurs', 'parle mal de son ex', 'te demande ce que tu ressens', 'garde ses amis du sexe opposé secrets', 'te pousse à réaliser tes rêves', 'critique ton style', 'fait le premier pas après une dispute', 'veut tout faire ensemble', 'a besoin de temps seul(e)', 'te répond toujours tout de suite', 'te compare à son ex', 'partage son mot de passe', 'oublie de te rappeler', 'te fait des compliments devant les autres', 'annule souvent à la dernière minute', 'se confie facilement', 'ne parle jamais de ses sentiments', 'te laisse choisir le restaurant', 'se moque de toi en public', 'garde les messages de son ex', 'tient toujours ses promesses', 'te texte pendant un dîner avec toi', 'connaît ton plat préféré', 'veut des enfants rapidement', 'n\'a jamais eu de relation sérieuse', 'appelle sa mère tous les jours', 'refuse de rencontrer ta famille', 'fait des efforts pour tes amis', 'boit trop en soirée', 'te dit la vérité même quand ça fait mal', 'a encore une photo de son ex en fond d\'écran', 'dit toujours où il ou elle est', 'n\'aime pas les animaux', 'fait le ménage sans qu\'on demande', 'te laisse le dernier morceau', 'garde ses distances en public', 'ne supporte pas tes blagues', 'aime passer du temps avec ta famille', 'cache ses dépenses', 'veut partager un compte bancaire', 'te réveille avec un petit-déjeuner'];
export const flagQ = () => `${R(FL_S)} ${R(FL_A)}${Math.random() < .2 ? ' dès le premier mois' : ''}.`;

/* ---------- Tu préfères… version coquine ---------- */
const HOT = ['Un massage', 'Un bain moussant à deux', 'Un slow collé-serré', 'Un dîner aux chandelles', 'Un baiser surprise', 'Une nuit à l\'hôtel', 'Un vocal séduisant', 'Un rendez-vous mystère', 'Un câlin interminable', 'Une danse collée-serrée', 'Un baiser dans le cou', 'Des mots doux à l\'oreille', 'Un long regard', 'Un petit-déjeuner au lit', 'Une nuit à la belle étoile', 'Un message coquin', 'Une lettre enflammée', 'Une tenue élégante', 'Un week-end sans téléphone', 'Une douche à deux (en maillot)', 'Un pique-nique au coucher du soleil', 'Une soirée film collés', 'Un baiser sous la pluie', 'Une balade main dans la main', 'Un massage des pieds', 'Une soirée dansante', 'Un baiser volé', 'Un baiser attendu', 'Être séduit(e)', 'Séduire', 'Un jeu de séduction par messages', 'Une soirée en tête-à-tête', 'Un week-end à la mer', 'Une surprise au réveil', 'Un câlin par derrière', 'Une soirée karaoké en duo', 'Une nuit à parler jusqu\'à l\'aube', 'Un parfum offert', 'Un compliment chuchoté', 'Un selfie complice', 'Un regard complice en public', 'Une soirée jacuzzi', 'Une danse dans le salon', 'Un dîner préparé par l\'autre', 'Une soirée bougies et musique', 'Un baiser sur le front', 'Une main dans les cheveux', 'Un massage du dos', 'Un massage aux huiles', 'Un slow les yeux fermés', 'Un baiser qui n\'en finit pas', 'Une nuit blottis l\'un contre l\'autre', 'Des bisous dans la nuque', 'Une soirée lumière tamisée', 'Un bain aux bougies', 'Des caresses dans les cheveux', 'Un jeu de regards', 'Un message qui fait rougir au travail', 'Être embrassé(e) par surprise', 'Une tenue qui fait tourner la tête', 'Un week-end enfermés à deux', 'Un réveil tout en douceur', 'Un baiser dans le creux du cou'];
/* Paliers d'intensité (doux, intime, audacieux) : sensuel et suggestif, jamais explicite */
export const HOT_TIERS = [
  ['Un dîner aux chandelles', 'Un câlin interminable', 'Un long regard', 'Un petit-déjeuner au lit', 'Une nuit à la belle étoile', 'Une tenue élégante', 'Un week-end sans téléphone', 'Un pique-nique au coucher du soleil', 'Une soirée film collés', 'Un baiser sous la pluie', 'Une balade main dans la main', 'Une soirée dansante', 'Un week-end à la mer', 'Une surprise au réveil', 'Une soirée karaoké en duo', 'Une nuit à parler jusqu\'à l\'aube', 'Un parfum offert', 'Un selfie complice', 'Un regard complice en public', 'Une danse dans le salon', 'Un dîner préparé par l\'autre', 'Une soirée bougies et musique', 'Un baiser sur le front', 'Un réveil tout en douceur', 'Un baiser surprise', 'Une soirée en tête-à-tête', 'Un rendez-vous mystère'],
  ['Un massage', 'Un slow collé-serré', 'Un vocal séduisant', 'Une danse collée-serrée', 'Des mots doux à l\'oreille', 'Une lettre enflammée', 'Un massage des pieds', 'Un baiser volé', 'Un baiser attendu', 'Être séduit(e)', 'Séduire', 'Un jeu de séduction par messages', 'Un câlin par derrière', 'Un compliment chuchoté', 'Une main dans les cheveux', 'Un massage du dos', 'Un slow les yeux fermés', 'Des caresses dans les cheveux', 'Un jeu de regards', 'Une nuit blottis l\'un contre l\'autre', 'Un baiser dans le cou', 'Une nuit à l\'hôtel', 'Être embrassé(e) par surprise'],
  ['Un bain moussant à deux', 'Un message coquin', 'Une douche à deux (en maillot)', 'Une soirée jacuzzi', 'Un massage aux huiles', 'Un baiser qui n\'en finit pas', 'Des bisous dans la nuque', 'Une soirée lumière tamisée', 'Un bain aux bougies', 'Un message qui fait rougir au travail', 'Une tenue qui fait tourner la tête', 'Un week-end enfermés à deux', 'Un baiser dans le creux du cou'],
];
export function hotPairTier(t) { const [a, b] = two(HOT_TIERS[t]); return { q: `Tu préfères… ${low(a)} ou ${low(b)} ?`, o: [a, b] }; }

export function hotPair() { const [a, b] = two(HOT); return { q: `Tu préfères… ${low(a)} ou ${low(b)} ?`, o: [a, b] }; }

/* ---------- Action ou vérité, défis photo, questions libres ---------- */
const NOUNS = [['m', 'plus grand', 'rêve'], ['m', 'plus grand', 'regret'], ['m', 'pire', 'défaut'], ['m', 'plus grand', 'secret'], ['m', 'plus beau', 'souvenir'], ['m', 'plus gros', 'mensonge'], ['f', 'plus grande', 'peur'], ['f', 'plus grande', 'fierté'], ['m', 'plus grand', 'talent caché'], ['f', 'pire', 'honte'], ['f', 'plus grande', 'folie'], ['m', 'plus beau', 'compliment reçu'], ['m', 'pire', 'rendez-vous'], ['f', 'plus grande', 'qualité'], ['f', 'plus grande', 'faiblesse'], ['m', 'plus fou', 'projet'], ['m', 'plus grand', 'plaisir coupable'], ['f', 'plus grosse', 'dispute'], ['m', 'pire', 'cadeau reçu'], ['m', 'plus beau', 'voyage'], ['f', 'plus grande', 'envie du moment'], ['f', 'plus belle', 'rencontre'], ['m', 'plus grand', 'fou rire'], ['f', 'pire', 'habitude'], ['f', 'plus grande', 'insécurité'], ['m', 'plus beau', 'jour de ta vie'], ['m', 'plus étrange', 'rêve'], ['f', 'plus grande', 'colère'], ['f', 'plus belle', 'surprise reçue'], ['f', 'plus grande', 'leçon de vie']];
const NCTX = ['', '', ' en amour', ' au travail', ' avec ta famille', ' cette année', ' depuis qu\'on se connaît', ' quand tu étais enfant', ' à l\'école', ' en vacances', ' sur les réseaux', ' avec tes amis', ' en soirée', ' avec moi', ' avec ton ex', ' au lycée'];
const STORY = ['ton premier baiser', 'ta pire honte au lycée', 'ton plus beau voyage', 'ton pire rendez-vous', 'une fois où tu as menti', 'ta journée parfaite', 'ce qui t\'a fait tomber amoureux(se)', 'ton premier amour', 'ta plus grosse bêtise', 'le jour où tu as eu le plus peur', 'ton plus beau cadeau', 'une rencontre qui a changé ta vie', 'ton souvenir d\'enfance préféré', 'ta pire coupe de cheveux', 'la fois où tu as le plus ri', 'ton rêve de cette nuit', 'ta plus grande dispute', 'un secret de famille (léger)', 'ton premier jour de travail', 'la chose la plus courageuse que tu aies faite', 'ta pire gaffe en public', 'un moment où tu t\'es senti(e) fier(e)', 'la soirée la plus folle de ta vie', 'ton crush le plus improbable', 'le message le plus gênant que tu aies envoyé'];
const SCTX = ['', ' en détail', ' sans rien cacher', ' en trois phrases', ' comme si c\'était un film'];
const LASTTIME = ['pleuré', 'menti', 'ri aux larmes', 'eu peur', 'été jaloux(se)', 'rougi', 'dansé', 'chanté', 'fait une surprise', 'dit « je t\'aime »', 'eu le cœur qui bat fort', 'regretté quelque chose', 'fait une folie', 'stalké quelqu\'un', 'menti à tes parents', 'oublié quelque chose d\'important', 'été vraiment fier(e) de toi', 'fait la tête', 'envoyé un message à minuit', 'rêvé de moi', 'été en colère', 'fait un compliment sincère', 'demandé pardon', 'pensé à ton ex', 'eu un fou rire', 'été gêné(e)', 'perdu ton calme', 'eu envie de tout quitter', 'aidé un inconnu', 'pleuré de joie'];
const EMO = ['fait peur', 'rend heureux(se)', 'énerve', 'fait rougir', 'rend jaloux(se)', 'rend triste', 'fait rire', 'stresse', 'rassure', 'fait craquer', 'manque', 'rend fier(e)'];
const TOPICS = ['mes amis', 'ma famille', 'mon style', 'ma cuisine', 'mes habitudes', 'nos disputes', 'notre avenir', 'mon métier', 'le mariage', 'les enfants', 'la jalousie', 'la fidélité', 'l\'argent dans un couple', 'les ex', 'vivre ensemble', 'les réseaux sociaux', 'ma façon de m\'habiller', 'mon caractère', 'notre première rencontre', 'mes rêves', 'ta famille', 'tes amis', 'l\'amour à distance', 'les surprises', 'le premier rendez-vous idéal', 'les disputes dans un couple', 'la religion', 'les voyages', 'le temps passé sur le téléphone', 'les compliments', 'les cadeaux', 'la confiance', 'les secrets', 'la routine', 'les vacances en famille', 'le partage des tâches', 'les promesses', 'ton enfance', 'tes parents', 'tes défauts'];
const FAV = ['film', 'plat', 'souvenir de nous', 'chanson', 'endroit au monde', 'moment de la journée', 'jour de la semaine', 'surnom', 'parfum', 'dessert', 'pays à visiter', 'livre', 'série', 'jeu', 'sport', 'artiste', 'vêtement', 'cadeau reçu', 'week-end', 'repas de famille'];
const IFS = ['gagner un million', 'changer une chose dans ta vie', 'revivre un jour', 'vivre n\'importe où', 'avoir un super-pouvoir', 'parler à ton toi de 15 ans', 'dîner avec une célébrité', 'partir demain en voyage', 'apprendre un talent en une nuit', 'effacer un souvenir', 'retourner dans le passé', 'connaître l\'avenir', 'changer de métier', 'ne plus jamais dormir', 'avoir une journée sans règles', 'inviter trois personnes à dîner', 'tout recommencer', 'devenir invisible une journée', 'vivre une autre époque', 'savoir ce que je pense'];
export function veriteQ() {
  const k = Math.random();
  if (k < .3) { const [g, a, n] = R(NOUNS); return `${g === 'f' ? 'Quelle est ta' : 'Quel est ton'} ${a} ${n}${R(NCTX)} ?`; }
  if (k < .45) return `Raconte-moi ${R(STORY)}${R(SCTX)}.`;
  if (k < .6) return `C'était quand, la dernière fois que tu as ${R(LASTTIME)}${R(NCTX)} ? Raconte.`;
  if (k < .7) return `Qu'est-ce qui te ${R(EMO)} le plus${R(NCTX)} ?`;
  if (k < .82) return `Qu'est-ce que tu penses vraiment de ${R(TOPICS)} ?`;
  if (k < .92) return `Quel est ton ${R(FAV)} préféré, et pourquoi ?`;
  return `Si tu pouvais ${R(IFS)}, que ferais-tu ?`;
}
const PH_THING = ['ce que tu vois en ce moment', 'ton plat ou ta boisson du moment', 'un objet qui te fait penser à moi', 'ta tenue du jour', 'ton coin préféré de la maison', 'le ciel au-dessus de toi', 'ta chaussure préférée', 'quelque chose qui te fait sourire', 'la chose la plus vieille autour de toi', 'ton livre, film ou série du moment', 'ton porte-clés', 'ce qu\'il y a dans ton frigo', 'ta tasse préférée', 'ta fenêtre', 'tes mains', 'ton reflet', 'ton bureau', 'ton lit (fait ou pas !)', 'ton plus beau bijou', 'ta plante (ou ce qui y ressemble)', 'le dernier truc que tu as acheté', 'ta brosse à dents', 'la rue devant chez toi', 'ton sac et ce qu\'il y a dedans', 'ton coussin préféré', 'quelque chose de rond', 'quelque chose de rouge', 'quelque chose de bleu', 'quelque chose de doux', 'quelque chose de brillant', 'quelque chose en forme de cœur', 'une ombre originale', 'le meilleur angle de ta pièce', 'tes chaussettes du jour', 'ton dessert idéal', 'ton parfum', 'ta vue préférée de la journée', 'un détail de ta maison que personne ne remarque', 'ton écriture (un mot pour moi)', 'ton objet porte-bonheur', 'ton petit-déjeuner', 'ta coiffure du jour', 'ton chargeur de téléphone', 'tes écouteurs', 'ta vue depuis le lit', 'ton dernier ticket de caisse', 'ta collection de quelque chose', 'ton objet le plus inutile', 'ce que tu portes aux pieds', 'ton fond d\'écran'];
const PH_MOD = ['', '', ' vu(e) de très près', ' en noir et blanc', ' sous un angle bizarre', ' avec ta main dans le cadre', ' en moins de 20 secondes', ' comme une photo de magazine', ' avec un filtre ridicule', ' à l\'envers', ' avec le flash', ' en mode artistique', ' avec un cœur fait avec tes doigts', ' au ralenti (une photo floue artistique)', ' avec ton plus beau sourire'];
const POSES = ['ta meilleure grimace', 'ta pose de mannequin', 'ta pose de super-héros', 'ton imitation d\'une statue', 'ton regard de star', 'ta tête du lundi matin', 'ta tête quand tu as faim', 'ton sourire le plus forcé', 'ta tête de surprise totale', 'ton imitation de moi', 'ta pose de danse', 'ton air le plus sérieux', 'ta tête de gagnant(e) au loto', 'ton bisou à l\'écran', 'ta pose de chanteur ou chanteuse', 'ton clin d\'œil le plus charmeur', 'ta tête quand je suis en retard', 'ton visage endormi (pour de faux)', 'ton plus grand fou rire', 'ta pose de détective', 'ta pose de yoga', 'ton imitation d\'un chat', 'ta tête de bébé qui boude', 'ta pose de rappeur', 'ton air de star de cinéma', 'ta pose de mannequin de catalogue', 'ta tête de quelqu\'un qui a vu un fantôme', 'ton meilleur salut militaire', 'ta pose de reine ou de roi', 'ton plus beau « bisou volant »'];
const POSE_MOD = ['', '', ' avec un objet de ta cuisine', ' en noir et blanc', ' devant un miroir', ' avec des lunettes', ' à côté d\'une plante', ' avec un chapeau improvisé', ' en contre-plongée', ' avec un fond tout blanc', ' avec un fruit', ' avec une serviette sur la tête', ' en tenue de soirée', ' sous ta couette'];
const WRITE = [['« je pense à toi »', 'ta main'], ['mon prénom avec un cœur', 'un papier'], ['un mot doux', 'un post-it'], ['notre date de rencontre', 'un papier'], ['trois choses que tu aimes chez moi', 'une feuille'], ['un petit poème', 'un papier'], ['« tu me manques »', 'le miroir (avec de la buée)'], ['nos initiales', 'le sable, la terre ou un papier'], ['un compliment pour moi', 'un post-it'], ['ta chanson du moment', 'un papier'], ['un cœur', 'la buée d\'une vitre'], ['« je t\'aime » dans une autre langue', 'un papier'], ['ton surnom pour moi', 'un post-it'], ['notre prochain rendez-vous', 'un papier'], ['un smiley géant', 'une feuille'], ['« à ce soir »', 'ta main'], ['une promesse pour moi', 'un papier'], ['ton humeur du jour', 'un post-it'], ['un dessin de nous deux', 'une feuille'], ['mon prénom en lettres géantes', 'une feuille']];
export function actionQ() {
  const k = Math.random();
  if (k < .4) return `Envoie-moi ${R(POSES)}${R(POSE_MOD)}, en photo`;
  if (k < .75) return `Prends en photo ${R(PH_THING)}${R(PH_MOD)}`;
  if (k < .9) { const [t, s] = R(WRITE); return `Écris ${t} sur ${s} et envoie la photo`; }
  return `Recrée ta photo de profil ${R(['avec ce que tu as sous la main', 'en version ridicule', 'en version star', 'avec une grimace', 'en noir et blanc'])} et envoie-la`;
}
export function photoQ() {
  const k = Math.random();
  if (k < .65) { const t = R(PH_THING); return t.charAt(0).toUpperCase() + t.slice(1) + R(PH_MOD); }
  if (k < .85) return `${R(POSES).replace(/^ta |^ton /, m => (m === 'ta ' ? 'Ta ' : 'Ton '))}${R(POSE_MOD)}`;
  return `Une photo qui représente ${R(['ton humeur', 'ta semaine', 'ton enfance', 'ton rêve', 'l\'amour', 'la liberté', 'le bonheur', 'ce soir', 'nous deux', 'ta famille', 'ta ville', 'ton métier', 'ta journée idéale', 'ce que tu ressens pour moi', 'ton plus grand rêve'])}`;
}
export function askQ(pairFn) {
  const k = Math.random();
  if (k < .25) return `Qu'est-ce que tu penses vraiment de ${R(TOPICS)} ?`;
  if (k < .4) return `Quel est ton ${R(FAV)} préféré, et pourquoi ?`;
  if (k < .55) return `Si tu pouvais ${R(IFS)}, que ferais-tu ?`;
  if (k < .7) return `Qu'est-ce qui te ${R(EMO)} le plus${R(NCTX)} ?`;
  if (k < .85 && pairFn) { const p = pairFn(); return p.replace(/ \?$/, '') + ' ? Et pourquoi ?'; }
  return `Raconte-moi ${R(STORY)}${R(SCTX)}.`;
}

/* ---------- Flirt : doux, intime, audacieux ---------- */
const SIT = ['tu me regardes', 'on se retrouve', 'je t\'écris le matin', 'je ris', 'je suis concentré(e)', 'je m\'habille pour sortir', 'on danse', 'je te prends la main', 'on se dispute pour de faux', 'je te fais une surprise', 'je chante', 'je cuisine', 'je suis fatigué(e)', 'je te parle à l\'oreille', 'on est en public', 'je te taquine', 'je me réveille', 'je t\'appelle', 'je suis timide', 'je te raconte ma journée'];
const ROM = ['un dîner aux chandelles', 'un slow', 'un week-end surprise', 'une balade au clair de lune', 'un pique-nique au coucher du soleil', 'une soirée film collés', 'un baiser sous la pluie', 'un voyage à deux', 'un petit-déjeuner au lit', 'une danse dans la cuisine', 'une nuit à regarder les étoiles', 'une lettre d\'amour', 'une journée sans téléphone', 'un bain moussant', 'une soirée karaoké en duo', 'un brunch au soleil', 'une promenade en bord de mer', 'un cours de danse à deux', 'une nuit dans une cabane', 'un concert ensemble', 'une soirée jeux à deux', 'un road trip', 'un coucher de soleil sur la plage', 'une séance photo à deux', 'un dîner préparé ensemble'];
const PLACES = ['à la plage', 'à Paris', 'à Jacmel', 'sur un toit', 'dans un hôtel chic', 'à la montagne', 'chez moi', 'chez toi', 'au cinéma', 'sur un bateau', 'sous la pluie', 'dans un jardin', 'à Labadee', 'dans un chalet', 'à New York'];
const GEST = ['te prends la main', 'te regarde sans rien dire', 'te fais un câlin par derrière', 't\'embrasse sur le front', 'joue avec tes cheveux', 'te murmure quelque chose', 'te serre très fort', 'te fais un clin d\'œil', 'pose ma tête sur ton épaule', 'te dis bonne nuit', 'te caresse la joue', 'te fixe dans les yeux', 'souris en te voyant', 'te prends dans mes bras', 'danse collé(e) à toi', 'te réveille doucement', 'te dis que tu es beau ou belle', 'te tiens la main sous la table', 'te fais un bisou dans le cou', 't\'envoie un vocal à minuit', 'te chante une chanson', 'm\'endors contre toi', 'te prépare ton café', 'te laisse un mot doux', 'te regarde dormir', 'te fais rire aux larmes', 'te prends en photo sans prévenir', 'te dis que tu me manques', 'trace un cœur dans ta main', 'te raconte un secret', 'm\'approche doucement de toi', 'te murmure ton prénom', 'te regarde intensément', 'te prends par la taille', 'caresse ta nuque', 'effleure ta main', 'te serre contre moi', 'te fais un baiser dans le cou'];
const GCTX = ['', ' sans prévenir', ' devant tout le monde', ' au réveil', ' en te regardant dans les yeux', ' sans un mot'];
const WANTI = ['me dire quelque chose de tendre', 'me prendre la main', 'm\'embrasser', 'me serrer dans tes bras', 'me revoir', 'm\'appeler', 'me dire « je t\'aime »', 'partir loin avec moi', 'me faire une surprise', 'danser avec moi', 'rester avec moi toute la nuit à parler', 'me voler un baiser'];
const KISS = ['dans le cou', 'sur le front', 'sur la main', 'au coin des lèvres', 'sur l\'épaule', 'derrière l\'oreille', 'sur la joue', 'dans le creux du cou', 'sur la nuque', 'le long de la mâchoire', 'sur la paume de la main', 'sur les paupières', 'tout doucement sur les lèvres'];
export function flirtQ(level) {
  const k = Math.random();
  if (level === 'doux') {
    if (k < .3) return `Qu'est-ce qui te fait craquer chez moi quand ${R(SIT)} ?`;
    if (k < .55) return `Tu aimerais vivre ${R(ROM)} avec moi ${R(PLACES)} ?`;
    if (k < .75) { const [a, b] = two(ROM); return `Pour nous deux, tu préfères ${a} ou ${b} ?`; }
    return `Décris-moi en trois mots ${R(['notre premier regard', 'ce que tu ressens pour moi', 'notre date idéal', 'mon sourire', 'ma voix', 'notre histoire', 'ce que tu aimes chez moi', 'notre futur'])}.`;
  }
  if (level === 'intime') {
    if (k < .35) return `Qu'est-ce que tu ressens quand je ${R(GEST)}${R(GCTX)} ?`;
    if (k < .55) return `Raconte-moi un moment où tu as eu envie de ${R(WANTI)}.`;
    if (k < .75) return `Quelle est la chose la plus ${R(['tendre', 'romantique', 'intime', 'douce', 'folle', 'sincère'])} que tu aimerais ${R(['me dire', 'vivre avec moi', 'que je te dise', 'que je fasse pour toi', 'partager avec moi'])} ?`;
    if (k < .9) { const [a, b] = two(GEST); return `Ce soir, tu préfères quand je ${a} ou quand je ${b} ?`; }
    return R(['Qu\'est-ce que tu n\'as encore jamais osé me dire ?', 'Quel détail de moi te reste en tête la nuit ?', 'Qu\'est-ce qui te fait te sentir désiré(e) ?', 'Qu\'est-ce qui te rend vulnérable avec moi ?', 'Quel moment de nous voudrais-tu revivre, seconde par seconde ?']);
  }
  // audacieux : sensuel et suggestif, jamais explicite
  if (k < .18) return R(SENS);
  if (k < .3) return `Tu aimerais que je t'embrasse ${R(KISS)}${R(GCTX)} ?`;
  if (k < .5) return `Qu'est-ce qui te fait craquer quand je ${R(GEST)}${R(GCTX)} ?`;
  if (k < .7) { const [a, b] = two(HOT); return `Avec moi, tu préfères ${low(a)} ou ${low(b)} ?`; }
  if (k < .85) return `Décris ${R(['notre baiser parfait', 'notre soirée idéale à deux', 'la tenue que tu voudrais me voir porter', 'le message que tu rêves de recevoir de moi', 'notre prochain rendez-vous', 'la première minute de nos retrouvailles'])}, sans filtre (mais sans détails crus).`;
  return R(['Tu préfères que je prenne les devants, ou te laisser faire ?', 'Quel est ton point faible quand quelqu\'un te chuchote à l\'oreille ?', 'Qu\'est-ce que je fais, sans le savoir, qui te rend fou ou folle ?', 'Quel message de ma part te ferait rougir au travail ?', 'Quel parfum voudrais-tu sentir sur ma peau ?']);
}
const SENS = ['Quel geste de moi te donne immédiatement chaud ?', 'Où poserais-tu ta main en premier si j\'étais à côté de toi là, maintenant ?', 'Quelle partie de toi aimes-tu qu\'on embrasse ?', 'Raconte le rêve le plus troublant que tu aies fait de moi (sans détails crus).', 'Qu\'est-ce qui te fait frissonner quand on se rapproche ?', 'Quel mot, chuchoté par moi, te ferait fondre ?', 'Comment me séduirais-tu si tu n\'avais qu\'une minute ?', 'Décris comment tu aimerais que je te regarde ce soir.', 'Qu\'est-ce qui te donne envie de m\'embrasser sans prévenir ?', 'Quelle tenue de moi te ferait perdre le fil de la conversation ?', 'À quel moment de la journée as-tu le plus envie de moi ?', 'Qu\'est-ce que tu n\'oserais me dire qu\'à voix basse ?', 'Quel est le baiser dont tu te souviens encore ?', 'Si je t\'envoyais un message brûlant maintenant, que voudrais-tu qu\'il dise ?', 'Quel est ton plus grand point faible quand je m\'approche de toi ?', 'Qu\'est-ce qui te rend irrésistible, selon toi ?', 'Quelle musique mettrais-tu pour une soirée à deux, lumière tamisée ?', 'Décris le regard que tu me lancerais pour me faire comprendre que tu as envie de moi.'];
const SPICY_ACT = {
  doux: ['Envoie un selfie avec ton plus beau sourire, juste pour moi', 'Écris « je pense à toi » sur ta main et envoie la photo', 'Prends une photo de ta main posée sur ton cœur', 'Envoie une photo de l\'endroit où tu aimerais qu\'on se retrouve'],
  intime: ['Envoie une photo de ton regard, en gros plan', 'Prends une photo de toi dans ta lumière préférée', 'Prends en photo tes lèvres qui envoient un bisou', 'Envoie une photo de ton parfum'],
  audacieux: ['Envoie une photo de ta tenue préférée pour un date', 'Prends un selfie avec ton regard le plus charmeur', 'Envoie une photo en noir et blanc de ton plus beau profil', 'Mets ton plus bel habit et envoie la photo'],
};
export function hotActionQ(level) {
  if (Math.random() < .2) return R(SPICY_ACT[level] || SPICY_ACT.intime);
  const mood = { doux: ['tendre', 'souriant', 'doux', 'rêveur', 'complice', 'heureux', 'timide'], intime: ['complice', 'rêveur', 'mystérieux', 'troublant', 'doux', 'sincère', 'amoureux'], audacieux: ['charmeur', 'séduisant', 'irrésistible', 'audacieux', 'intense', 'envoûtant', 'brûlant'] }[level] || ['complice'];
  const what = ['ton regard', 'ton sourire', 'ton profil', 'ton reflet', 'ton air', 'ton clin d\'œil', 'ton style', 'ton look du soir', 'ton visage', 'ton portrait', 'ton selfie', 'ton bisou', 'ton déhanché', 'ton regard par-dessus l\'épaule', 'ton sourire en coin'];
  return `Envoie-moi ${R(what)} le plus ${R(mood)}${R([' en noir et blanc', ' en gros plan', ' dans une lumière douce', ' devant le miroir', ' à la lueur d\'une bougie', ' avec un filtre vintage', ' en contre-jour', ' avec ma chanson préférée en tête', ' au coucher du soleil', ' en selfie miroir', '', ''])}`;
}
export function hotVeriteQ(level) {
  if (level === 'doux') return flirtQ('doux');
  if (level === 'audacieux') return flirtQ('audacieux');
  return flirtQ('intime');
}

/* ---------- Même longueur d'onde / Tu me connais ---------- */
const OCC = [
  ['notre prochain rendez-vous', ['Dîner aux chandelles', 'Pique-nique', 'Cinéma', 'Balade à la plage', 'Concert', 'Karaoké', 'Cuisine à deux', 'Musée', 'Bowling', 'Escape game']],
  ['nos prochaines vacances', ['Plage paradisiaque', 'Grande ville', 'Montagne', 'Road trip', 'Croisière', 'Safari', 'Retour en Haïti', 'Ville romantique']],
  ['un week-end à deux', ['Grasse matinée', 'Sortie en ville', 'Nature', 'Spa', 'Séries', 'Sport', 'Brunch entre amis', 'Petite escapade']],
  ['le dîner de ce soir', ['Griot', 'Pizza', 'Sushi', 'Pâtes', 'Poulet frit', 'Salade', 'Burger', 'Soupe joumou', 'Tacos', 'Lambi']],
  ['le dessert', ['Glace', 'Fondant au chocolat', 'Pain patate', 'Crêpes', 'Cheesecake', 'Fruits frais', 'Tiramisu', 'Doukounou']],
  ['la musique', ['Kompa', 'Zouk', 'Afro', 'R&B', 'Gospel', 'Rap', 'Jazz', 'Pop', 'Rabòday', 'Reggaeton']],
  ['le film', ['Comédie romantique', 'Action', 'Horreur', 'Dessin animé', 'Thriller', 'Science-fiction', 'Documentaire', 'Comédie']],
  ['un cadeau', ['Bijou', 'Parfum', 'Voyage', 'Lettre', 'Fleurs', 'Montre', 'Album photo', 'Dîner surprise', 'Objet fait main']],
  ['notre maison', ['Villa à la mer', 'Appartement en ville', 'Maison de campagne', 'Chalet', 'Petit nid douillet', 'Maison avec jardin']],
  ['notre animal', ['Chat', 'Chien', 'Perroquet', 'Lapin', 'Poisson rouge', 'Tortue', 'Aucun animal', 'Hamster']],
  ['notre mariage', ['À l\'église', 'Sur la plage', 'Dans un jardin', 'Tout petit, entre proches', 'Une grande fête', 'En voyage, juste nous deux']],
  ['notre lune de miel', ['Bali', 'Paris', 'Labadee', 'Maldives', 'New York', 'Japon', 'Croisière', 'Road trip']],
  ['nous réconcilier', ['Parler tout de suite', 'Un câlin', 'Un message', 'Une balade', 'Un petit cadeau', 'Rire ensemble', 'Laisser passer la nuit']],
  ['dire « je t\'aime »', ['Avec des mots', 'Avec des gestes', 'Avec un cadeau', 'Avec du temps ensemble', 'Avec un câlin', 'En rendant service']],
  ['une soirée parfaite', ['Restaurant chic', 'Film sous la couette', 'Danser toute la nuit', 'Dîner maison', 'Sortie entre amis', 'Discussion sur le balcon']],
  ['le petit-déjeuner', ['Café et pain', 'Spaghetti haïtien', 'Pancakes', 'Fruits', 'Omelette', 'Bouillie', 'Rien, juste un café']],
  ['notre sport à deux', ['Course', 'Danse', 'Natation', 'Vélo', 'Football', 'Yoga', 'Randonnée', 'Aucun, merci']],
  ['notre jeu à deux', ['Cartes', 'Dominos', 'Jeux vidéo', 'Jeu de société', 'Quiz', 'Action ou vérité', 'Morpion']],
  ['notre surnom', ['Chéri(e)', 'Doudou', 'Bébé', 'Mon cœur', 'Mon amour', 'Choupi', 'Mon trésor']],
  ['notre sortie', ['Cinéma', 'Plage', 'Restaurant', 'Parc', 'Concert', 'Shopping', 'Musée', 'Boîte de nuit']],
  ['notre boisson', ['Café', 'Thé', 'Jus frais', 'Cola', 'Eau de coco', 'Chocolat chaud', 'Smoothie', 'Limonade']],
  ['notre destination de rêve', ['Paris', 'Tokyo', 'New York', 'Bali', 'Rome', 'Dubaï', 'Punta Cana', 'Le Cap', 'Séoul']],
  ['notre activité du dimanche', ['Messe', 'Grand repas', 'Plage', 'Repos', 'Famille', 'Balade', 'Séries']],
  ['notre projet commun', ['Voyager', 'Acheter une maison', 'Ouvrir une entreprise', 'Fonder une famille', 'Épargner', 'Apprendre une langue']],
  ['notre chanson', ['Un kompa', 'Un slow R&B', 'Un gospel', 'Une chanson française', 'Un zouk', 'Un afro', 'Une ballade pop']],
  ['notre tenue', ['Très chic', 'Décontractée', 'Assortie', 'Tout en blanc', 'Tout en noir', 'Style sport', 'Couleurs vives']],
  ['notre moyen de transport', ['Voiture', 'Moto', 'Tap-tap', 'Avion', 'Bateau', 'Vélo', 'À pied']],
  ['notre série à regarder', ['Série coréenne', 'Série policière', 'Comédie', 'Télé-réalité', 'Série historique', 'Science-fiction', 'Série romantique']],
  ['notre photo souvenir', ['Selfie', 'Photo au coucher du soleil', 'Photo avec la famille', 'Photo à la plage', 'Photo drôle', 'Photo en noir et blanc']],
  ['notre restaurant', ['Restaurant haïtien', 'Italien', 'Japonais', 'Fast-food', 'Fruits de mer', 'Grill', 'Libanais', 'Chinois']],
  ['notre heure préférée', ['Lever du soleil', 'Midi', 'Fin d\'après-midi', 'Coucher du soleil', 'Minuit', 'Tard dans la nuit']],
  ['notre cadeau commun', ['Un voyage', 'Une télé', 'Un animal', 'Un canapé', 'Des cours de danse', 'Un appareil photo']],
  ['nos amis', ['Grande bande', 'Petit groupe', 'Juste un couple d\'amis', 'La famille avant tout', 'Les collègues', 'Les amis d\'enfance']],
  ['notre fête', ['Barbecue', 'Soirée dansante', 'Karaoké', 'Dîner chic', 'Pique-nique', 'Soirée jeux', 'Fête sur la plage']],
  ['notre surprise', ['Fleurs', 'Lettre', 'Week-end', 'Dîner', 'Playlist', 'Petit-déjeuner au lit', 'Massage']],
  ['notre moment câlin', ['Devant un film', 'Au réveil', 'Sous la pluie', 'Au coucher du soleil', 'Avant de dormir', 'En public']],
  ['notre plat fait maison', ['Diri ak djon djon', 'Griot', 'Pâtes', 'Pizza maison', 'Poulet en sauce', 'Légumes', 'Banane pesée']],
  ['notre lieu de rendez-vous secret', ['La plage', 'Un café', 'Un parc', 'Un toit', 'Une librairie', 'Un belvédère']],
  ['notre façon de fêter un succès', ['Restaurant', 'Danser', 'Champagne (ou jus !)', 'Voyage', 'Câlin', 'Grande fête']],
];
const OCTX = ['', '', ' ce week-end', ' cette année', ' pour notre anniversaire', ' avec un petit budget', ' sans limite de budget', ' en Haïti', ' à l\'étranger', ' en été', ' un jour de pluie', ' avec nos amis', ' juste nous deux', ' pour fêter une bonne nouvelle', ' dans 10 ans',  ' après une longue semaine', ' pour faire plaisir à l\'autre', ' si on gagnait au loto', ' pour une première fois', ' en hiver', ' avec nos familles', ' un soir de semaine', ' pour une surprise', ' le jour de la Saint-Valentin', ' en voyage', ' pour se remonter le moral', ' pour nos 10 ans ensemble', ' le premier jour des vacances'];
const capf = s => s.charAt(0).toUpperCase() + s.slice(1);
const pick4 = a => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b.slice(0, 4); };
const FIXED = /surnom|maison|animal|mariage|lune de miel|chanson|nos amis|projet|destination de rêve|heure préférée|moyen de transport/;
const ctxFor = (o, list) => (FIXED.test(o) ? '' : R(list));
export function syncItem() { const [o, pool] = R(OCC); const c = ctxFor(o, OCTX), k = Math.random(); return { q: k < .4 ? `Pour ${o}${c}, on choisit… ?` : k < .7 ? `${capf(o)}${c} : on part sur… ?` : `Ensemble, pour ${o}${c}, ce serait… ?`, o: pick4(pool) }; }
export function knowItem() { const [o, pool] = R(OCC); const c = ctxFor(o, OCTX), k = Math.random(); return { q: k < .4 ? `Mon choix pour ${o}${c} ?` : k < .7 ? `Devine mon choix pour ${o}${c} ?` : `Pour ${o}${c}, je choisirais… ?`, o: pick4(pool) }; }

/* ---------- Pour deux personnes qui apprennent à se connaître : rien sur « nous », tout sur « toi » ---------- */
const NOCC = [
  ['un premier rendez-vous', ['Café', 'Cinéma', 'Balade', 'Restaurant', 'Musée', 'Concert', 'Plage', 'Karaoké']],
  ['des vacances de rêve', ['Plage paradisiaque', 'Grande ville', 'Montagne', 'Road trip', 'Croisière', 'Safari', 'Retour aux sources']],
  ['un week-end parfait', ['Grasse matinée', 'Sortie en ville', 'Nature', 'Sport', 'Séries', 'Amis', 'Famille']],
  ['le dîner', ['Griot', 'Pizza', 'Sushi', 'Pâtes', 'Poulet frit', 'Salade', 'Burger', 'Lambi']],
  ['le dessert', ['Glace', 'Chocolat', 'Pain patate', 'Crêpes', 'Fruits', 'Gâteau', 'Rien, merci']],
  ['la musique', ['Kompa', 'Zouk', 'Afro', 'R&B', 'Gospel', 'Rap', 'Jazz', 'Pop']],
  ['un film', ['Comédie romantique', 'Action', 'Horreur', 'Dessin animé', 'Thriller', 'Science-fiction', 'Documentaire']],
  ['un cadeau à recevoir', ['Bijou', 'Parfum', 'Voyage', 'Lettre', 'Fleurs', 'Livre', 'Expérience', 'Objet fait main']],
  ['ta maison de rêve', ['Villa à la mer', 'Appartement en ville', 'Maison de campagne', 'Chalet', 'Loft', 'Petite maison avec jardin']],
  ['un animal', ['Chat', 'Chien', 'Perroquet', 'Lapin', 'Poisson', 'Tortue', 'Aucun']],
  ['un sport', ['Course', 'Danse', 'Natation', 'Vélo', 'Football', 'Basket', 'Yoga', 'Aucun, merci']],
  ['un jeu', ['Cartes', 'Dominos', 'Jeux vidéo', 'Jeu de société', 'Quiz', 'Échecs']],
  ['une boisson', ['Café', 'Thé', 'Jus frais', 'Cola', 'Eau de coco', 'Smoothie', 'Chocolat chaud']],
  ['une destination', ['Paris', 'Tokyo', 'New York', 'Bali', 'Rome', 'Dubaï', 'Le Cap', 'Séoul', 'Rio']],
  ['un dimanche', ['Messe', 'Grand repas', 'Plage', 'Repos', 'Famille', 'Balade', 'Séries']],
  ['un projet de vie', ['Voyager', 'Fonder une famille', 'Créer une entreprise', 'Acheter une maison', 'Aider les autres', 'Devenir célèbre']],
  ['une sortie entre amis', ['Restaurant', 'Boîte de nuit', 'Plage', 'Cinéma', 'Barbecue', 'Jeux', 'Concert']],
  ['une tenue', ['Chic', 'Décontractée', 'Sportive', 'Tout en blanc', 'Tout en noir', 'Couleurs vives']],
  ['un restaurant', ['Haïtien', 'Italien', 'Japonais', 'Fast-food', 'Fruits de mer', 'Grill', 'Chinois']],
  ['un petit-déjeuner', ['Café et pain', 'Spaghetti haïtien', 'Pancakes', 'Fruits', 'Omelette', 'Rien']],
  ['une série', ['Coréenne', 'Policière', 'Comédie', 'Télé-réalité', 'Historique', 'Science-fiction']],
  ['un super-pouvoir', ['Voler', 'Lire dans les pensées', 'Être invisible', 'Voyager dans le temps', 'Se téléporter', 'Guérir']],
  ['un métier de rêve', ['Artiste', 'Médecin', 'Entrepreneur', 'Pilote', 'Chef cuisinier', 'Influenceur', 'Professeur']],
  ['une fête', ['Barbecue', 'Soirée dansante', 'Karaoké', 'Dîner chic', 'Pique-nique', 'Fête sur la plage']],
  ['un moment de la journée', ['Lever du soleil', 'Midi', 'Fin d\'après-midi', 'Coucher du soleil', 'Minuit', 'Tard dans la nuit']],
];
const NCTX2 = ['', '', ' ce week-end', ' cette année', ' avec un petit budget', ' sans limite de budget', ' en Haïti', ' à l\'étranger', ' en été', ' un jour de pluie', ' avec tes amis', ' seul(e)', ' pour fêter une bonne nouvelle', ' dans 10 ans', ' après une longue semaine', ' si tu gagnais au loto', ' en hiver', ' un soir de semaine', ' pour te remonter le moral', ' le jour de ton anniversaire', ' en voyage', ' quand il fait très chaud'];
export function syncNew() { const [o, pool] = R(NOCC); const c = /projet de vie|super-pouvoir|métier|maison de rêve|animal|moment de la journée/.test(o) ? '' : R(NCTX2); const k = Math.random(); return { q: k < .35 ? `Pour ${o}${c}, tu choisis… ?` : k < .7 ? `${capf(o)}${c} : plutôt… ?` : `S'il fallait choisir ${o}${c}, tu prendrais… ?`, o: pick4(pool) }; }
export function knowNew() { const [o, pool] = R(NOCC); const c = /projet de vie|super-pouvoir|métier|maison de rêve|animal|moment de la journée/.test(o) ? '' : R(NCTX2); const k = Math.random(); return { q: k < .35 ? `Mon choix pour ${o}${c} ?` : k < .7 ? `Devine : pour ${o}${c}, je prends… ?` : `S'il fallait choisir ${o}${c}, je prendrais… ?`, o: pick4(pool) }; }
const NTOPICS = ['l\'amitié', 'le mariage', 'les enfants', 'la jalousie', 'la fidélité', 'l\'argent', 'les réseaux sociaux', 'la religion', 'les voyages', 'ta famille', 'tes amis', 'ton travail', 'tes études', 'ton enfance', 'les premiers rendez-vous', 'l\'amour à distance', 'les surprises', 'la confiance', 'les secrets', 'la routine', 'le sport', 'la musique', 'la mode', 'la cuisine', 'ta ville', 'Haïti', 'l\'avenir', 'les animaux', 'les séries', 'le bonheur', 'la réussite', 'la politesse', 'les ex', 'le coup de foudre', 'les applis de rencontre'];
const NCTX3 = ['', '', ' en amour', ' au travail', ' avec ta famille', ' cette année', ' quand tu étais enfant', ' à l\'école', ' en vacances', ' sur les réseaux', ' avec tes amis', ' en soirée', ' au lycée'];
export function askNew(pairFn) {
  const k = Math.random();
  if (k < .2) return `Qu'est-ce que tu penses vraiment de ${R(NTOPICS)} ?`;
  if (k < .35) return `Quel est ton ${R(FAV.filter(f => !/nous/.test(f)))} préféré, et pourquoi ?`;
  if (k < .5) return `Si tu pouvais ${R(IFS.filter(f => !/je pense/.test(f)))}, que ferais-tu ?`;
  if (k < .65) return `Qu'est-ce qui te ${R(EMO)} le plus${R(NCTX3)} ?`;
  if (k < .8 && pairFn) return pairFn().replace(/ \?$/, '') + ' ? Et pourquoi ?';
  if (k < .9) { const [g, a, n] = R(NOUNS); return `${g === 'f' ? 'Quelle est ta' : 'Quel est ton'} ${a} ${n}${R(NCTX3)} ?`; }
  return `Raconte-moi ${R(STORY.filter(x => !/amoureux|premier amour|crush/.test(x)))}${R(SCTX)}.`;
}
export function veriteNew() {
  const v = veriteQ();
  return /avec moi|depuis qu'on se connaît|moi \?|de moi|nous/.test(v) ? askNew() : v;
}

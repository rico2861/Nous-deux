/* Contenu des jeux, partagé entre le navigateur et le serveur. */
const C=(q,o,extra)=>Object.assign({q,o},extra||{});
const ALL_MODES=[
 {id:'q25',t:'25 questions',s:'L\'autre joueur pense à un mot. Tu as 25 questions en oui ou non pour le trouver.',k:'q25',m:'25',c:'#ffe1dc',hot:1,items:[]},
 {id:'wyl',t:'Tu m\'aimerais encore si…',s:'La question culte de TikTok : ver de terre, chauve, célèbre… l\'autre t\'aimerait-il encore ?',k:'choice',sc:'agree',m:'?!',c:'#ffd6e0',trend:1,items:["…j'étais un ver de terre ?","…je perdais tous mes cheveux ?","…je devenais très célèbre du jour au lendemain ?","…je ronflais comme un tracteur ?","…je perdais mon travail ?","…je devenais une plante verte ?","…j'oubliais notre anniversaire ?","…je ne savais plus cuisiner du tout ?","…je chantais faux tous les matins ?","…je devenais accro aux jeux vidéo ?","…j'étais un fantôme dans notre maison ?","…je me mettais à parler qu'en chantant ?"].map(x=>C("Tu m'aimerais encore si "+x,["Oui, évidemment","Oui… mais avec des questions","Honnêtement, non"]))},
 {id:'flag',t:'Red flag ou green flag ?',s:'Des comportements de couple : pour toi, c\'est un signal d\'alarme ou un bon signe ?',k:'choice',sc:'agree',m:'RF',c:'#ffd9d9',trend:1,items:["Garder le code de son téléphone secret","Répondre aux messages 3 heures plus tard","Rester ami avec son ex","Liker les photos d'inconnu(e)s","Partager l'addition au premier rendez-vous","Envoyer un message chaque matin","Dire « je t'aime » au bout d'un mois","Ne jamais poster son couple sur les réseaux","Lire les messages de l'autre","Avoir un(e) meilleur(e) ami(e) très proche du sexe opposé","Faire une surprise sans raison","Toujours vouloir avoir le dernier mot"].map(x=>C(x,["Green flag","Red flag","Ça dépend"]))},
 {id:'tot',t:'Ceci ou cela',s:'Choix rapides, sans réfléchir ! Découvrez combien de fois vous choisissez pareil.',k:'choice',sc:'agree',m:'VS',c:'#dbeafe',trend:1,timer:6,items:[["Plage","Montagne"],["Soirée Netflix","Sortie en ville"],["Sucré","Salé"],["Chat","Chien"],["Appel","Message"],["Matin","Soir"],["Kompa","Afro"],["Voyager","Rester à la maison"],["Pizza","Burger"],["Été","Hiver"],["Film d'horreur","Comédie"],["Long texto","Message vocal"]].map(([a,b])=>C(a+' ou '+b+' ?',[a,b]))},
 {id:'mash',t:'Date night M.A.S.H.',s:'Le jeu décide de votre soirée : restaurant, activité, dessert… Chaque choix commun est validé !',k:'choice',sc:'agree',m:'DN',c:'#fde7c8',trend:1,plan:1,items:[
  ["On mange où ?",["Restaurant chic","Street food","Cuisine maison","Pique-nique"]],
  ["L'activité ?",["Cinéma","Danser","Balade au coucher du soleil","Jeux de société"]],
  ["Le dessert ?",["Glace","Fondant au chocolat","Salade de fruits","Crêpes"]],
  ["La musique de la soirée ?",["Kompa","R&B","Afro","Jazz"]],
  ["La tenue ?",["Très chic","Décontractée","Assortie","Pyjama"]],
  ["On y va comment ?",["En voiture","À pied","À moto","En taxi"]],
  ["La fin de soirée ?",["Film sous la couette","Discussion sur le balcon","Karaoké","Regarder les étoiles"]],
  ["Le budget ?",["Gratuit","Petit","Moyen","On se fait plaisir"]]
 ].map(([q,o])=>C(q,o))},
 {id:'guessnum',t:'Devine le chiffre',s:'Sur 10, à quel point… Donne ta note, puis devine celle de l\'autre.',k:'know',sc:'know',m:'10',c:'#e0f2e9',trend:1,items:["Sur 10, à quel point j'aime les surprises ?","Sur 10, à quel point j'aime danser ?","Sur 10, à quel point j'aime cuisiner ?","Sur 10, à quel point j'aime les films d'horreur ?","Sur 10, à quel point j'aime me lever tôt ?","Sur 10, à quel point j'aime voyager ?","Sur 10, à quel point je suis câlin(e) ?","Sur 10, à quel point je suis jaloux(se) ?","Sur 10, à quel point je suis têtu(e) ?","Sur 10, à quel point j'aime les réseaux sociaux ?"].map(q=>C(q,["1 à 2","3 à 4","5 à 6","7 à 8","9 à 10"]))},
 {id:'f54321',retired:1,t:'5, 4, 3, 2, 1',s:'5 choses que tu aimes, 4 souvenirs, 3 rêves… Un compte à rebours plein de tendresse.',k:'text',order:1,m:'54',c:'#fbe2f0',trend:1,items:[["5","Écris 5 choses que tu aimes chez moi."],["4","Raconte 4 souvenirs préférés de nous deux."],["3","Cite 3 endroits où tu veux aller avec moi."],["2","Dis 2 choses que tu aimerais qu'on fasse plus souvent."],["1","Dis 1 chose que tu ne m'as encore jamais dite."]].map(([t,q])=>C(q,null,{tag:t}))},
 {id:'photo',t:'Défi photo',s:'Chacun son tour, demande une photo à l\'autre : il ou elle la prend, tu la découvres, puis c\'est à toi de relever un défi.',k:'duel',v:'photo',m:'PH',c:'#dbeafe',items:["Ce que tu vois en ce moment","Ton meilleur selfie grimace","Ton plat ou ta boisson du moment","Un objet qui te fait penser à moi","Ta tenue du jour","Le coin où tu te sens le mieux chez toi","Un souvenir de nous deux (photo ou capture)","Ton plus beau sourire"].map(q=>C(q,null,{tag:'Défi photo'}))},
 {id:'flirt',t:'Flirt entre crush',s:'Chacun son tour, pose une question qui fait rougir (ou tire-en une) : l\'autre répond, tu réagis. Jamais vulgaire.',k:'duel',v:'ask',spicy:1,m:'FL',c:'#ffd6e0',adult:1,items:["Qu'est-ce qui t'a attiré(e) chez moi en premier ?","Décris-moi en trois mots, version séduisante.","À quel moment as-tu eu le plus envie de m'embrasser ?","Si on avait un rendez-vous ce soir, tu porterais quoi ?","Quel compliment tu n'as jamais osé me faire ?","Le détail chez moi qui te fait craquer ?","Écris-moi le message de drague que tu m'enverrais à minuit.","Où rêverais-tu qu'on se retrouve, rien que nous deux ?"].map(q=>C(q,null,{tag:'Flirt'}))},
 {id:'avhot',t:'Action ou vérité coquin',s:'La version épicée, chacun son tour : confidences qui chauffent ou défis séduisants en photo. Réservé aux adultes, jamais de nudité.',k:'duel',v:'av',spicy:1,m:'AC',c:'#ffd9d9',adult:1,items:[["Vérité","Quel est ton rendez-vous de rêve, le plus romantique possible ?"],["Vérité","Où aimerais-tu recevoir un baiser surprise ?"],["Action","Envoie-moi un message vocal avec ta voix la plus séduisante, puis écris « fait »."],["Vérité","Qu'est-ce que je fais qui te rend fou ou folle ?"],["Action","Écris trois choses que tu ferais pendant un slow avec moi."],["Vérité","Quelle tenue préfères-tu sur moi ?"],["Action","Décris notre baiser parfait, avec tous les détails."],["Vérité","L'endroit le plus inattendu où tu as eu envie de m'embrasser ?"],["Action","Invente-moi un surnom coquin et explique pourquoi."],["Vérité","Qu'est-ce qui te fait le plus craquer chez moi ?"]].map(([t,q])=>C(q,null,{tag:t}))},
 {id:'wyrhot',t:'Tu préfères… version coquine',s:'Des choix qui font monter la température. Êtes-vous sur la même longueur d\'onde ?',k:'choice',sc:'agree',m:'TP',c:'#fde2ec',adult:1,items:[["Un massage","Un bain à deux"],["Un baiser dans le cou","Un baiser sur la main"],["Un slow collé-serré","Une danse endiablée"],["Un dîner aux chandelles","Une nuit à la belle étoile"],["Un message coquin en pleine journée","Un mot doux caché dans ta poche"],["Te faire séduire","Séduire"],["Un week-end surprise","Une nuit à l'hôtel"],["Un câlin sous la couette","Un câlin sous la pluie"],["Un regard qui en dit long","Des mots qui font rougir"],["Une tenue élégante","Une tenue décontractée et sexy"]].map(([a,b])=>C('Tu préfères… '+a.toLowerCase()+' ou '+b.toLowerCase()+' ?',[a,b]))},
 {id:'fid',t:'Test de fidélité',s:'Ex qui écrit à minuit, collègue trop charmant. Score de fidélité et de confiance pour chacun.',k:'choice',sc:'fid',m:'F',c:'#ffd0c9',hot:1,items:[
  ["Ton ex t'écrit « tu me manques » à minuit. Tu fais quoi ?",[["Je le dis à mon amour et je bloque",3],["Je réponds poliment que je suis en couple",2],["Je ne réponds pas, mais je garde ça pour moi",1],["Je réponds et on discute un peu",0]]],
  ["Quelqu'un de très attirant te fait du charme en soirée.",[["Je coupe court, je suis pris(e)",3],["Je souris, mais je reste distant(e)",2],["Je laisse faire, ça flatte",1],["Je joue le jeu, ce n'est que du flirt",0]]],
  ["Un(e) collègue t'invite à dîner en tête-à-tête.",[["Je refuse, ou je propose de venir à deux",3],["J'y vais et je préviens avant",2],["J'y vais sans en parler",1],["J'y vais et je fais en sorte qu'on ne le sache pas",0]]],
  ["Une appli de rencontre traîne encore sur ton téléphone.",[["Je la supprime tout de suite",3],["Je la montre et on en rit ensemble",3],["Je l'avais oubliée, je la laisse",1],["Je la garde au cas où",0]]],
  ["Pour toi, tromper, ça commence quand ?",[["Dès qu'on cache une conversation",3],["Avec un flirt appuyé",2],["Avec un baiser",1],["Seulement s'il se passe plus",0]]],
  ["Tu reçois un message ambigu d'un(e) inconnu(e) sur les réseaux.",[["Je bloque et j'en parle",3],["J'ignore, tout simplement",2],["Je regarde son profil par curiosité",1],["Je réponds pour voir",0]]],
  ["Si un jour tu ressentais une attirance pour quelqu'un d'autre…",[["Je prendrais mes distances avec cette personne",3],["Je t'en parlerais honnêtement",3],["Je garderais ça pour moi",1],["Je verrais où ça mène",0]]],
  ["Tu sors avec des ami(e)s sans moi. Tu…",[["J'envoie des nouvelles pendant la soirée",3],["Je donne des nouvelles en rentrant",2],["Je profite, on parlera demain",1],["Je coupe mon téléphone toute la nuit",0]]],
  ["Tu as fait une erreur qui pourrait me blesser. Tu…",[["J'avoue tout de suite, même si ça fait peur",3],["J'attends le bon moment pour en parler",2],["J'en parle seulement si tu demandes",1],["Je cache, ce que tu ne sais pas ne fait pas mal",0]]],
  ["On est loin l'un de l'autre pendant 3 mois.",[["Appel tous les soirs, même court",3],["Messages tous les jours",2],["On s'appelle quand on peut",1],["Chacun vit sa vie, on se retrouve après",0]]],
  ["Ton/ta meilleur(e) ami(e) critique notre couple.",[["Je défends notre couple, avec respect",3],["J'écoute, puis je t'en parle",2],["Je ne dis rien, ça me fait douter",1],["Je lui donne raison",0]]],
  ["Quelqu'un te demande si tu es célibataire.",[["« Non, je suis très amoureux(se) »",3],["« Non », tout simplement",2],["Je réponds de façon floue",1],["« C'est compliqué »",0]]]
 ].map(([q,o])=>C(q,o.map(x=>x[0]),{p:o.map(x=>x[1])}))},
 {id:'know',t:'Tu me connais ?',s:'Réponds pour toi, puis devine sa réponse. Découvre qui connaît le mieux l\'autre.',k:'know',sc:'know',m:'?',c:'#fde2ec',hot:1,items:[
  ["Ma saison préférée",["Printemps","Été","Automne","Hiver"]],
  ["Ce qui me stresse le plus",["Le travail ou les études","L'argent","La famille","L'avenir"]],
  ["Mon plat réconfort",["Riz collé aux pois","Pizza ou burger","Un dessert","La cuisine de ma mère"]],
  ["Ce qui me fait me sentir aimé(e)",["Les mots doux","Les câlins","Les petites attentions","Le temps passé ensemble"]],
  ["Le soir, je préfère",["Sortir","Rester à la maison","Appeler mes proches","Dormir tôt"]],
  ["Mon plus grand rêve",["Voyager partout","Fonder une famille","Réussir ma carrière","Une vie simple et paisible"]],
  ["Quand je suis triste, j'ai besoin",["Qu'on m'écoute","Qu'on me prenne dans les bras","Qu'on me change les idées","D'être seul(e) un moment"]],
  ["Ma plus grande qualité",["Ma loyauté","Mon humour","Ma gentillesse","Ma détermination"]],
  ["Mon petit défaut",["Têtu(e)","Jaloux(se)","Impatient(e)","Trop sensible"]],
  ["Mes vacances idéales",["Plage et repos","Aventure","Villes et culture","En famille"]],
  ["Ce que je remarque d'abord chez quelqu'un",["Le sourire","Les yeux","Le style","La façon de parler"]],
  ["Ma musique du moment",["Kompa","Afro ou dancehall","R&B ou pop","Gospel ou chill"]]
 ].map(([q,o])=>C(q,o))},
 {id:'q36',t:'Les 36 questions',s:'Des questions de plus en plus intimes, en trois étapes, pour créer une vraie proximité.',k:'text',order:1,m:'36',c:'#fff1c7',items:[
  ["Étape 1","Si tu pouvais dîner avec n'importe qui, vivant ou non, qui choisirais-tu ?"],["Étape 1","À quoi ressemblerait ta journée parfaite, du réveil au coucher ?"],["Étape 1","Pour quoi te sens-tu le plus reconnaissant(e) en ce moment ?"],["Étape 1","Si tu pouvais changer une chose dans ton enfance, ce serait quoi ?"],
  ["Étape 2","Quel est ton souvenir le plus précieux ?"],["Étape 2","Qu'est-ce que l'amitié représente vraiment pour toi ?"],["Étape 2","Quel rêve as-tu depuis longtemps, et qu'est-ce qui t'empêche de le réaliser ?"],["Étape 2","De quoi es-tu le plus fier(e) dans ta vie ?"],
  ["Étape 3","Complète : « J'aimerais avoir quelqu'un avec qui partager… »"],["Étape 3","Dis-moi honnêtement ce que tu apprécies déjà chez moi."],["Étape 3","Qu'est-ce qui te fait le plus peur dans une relation ?"],["Étape 3","Quand as-tu pleuré pour la dernière fois devant quelqu'un ?"]
 ].map(([t,q])=>C(q,null,{tag:t}))},
 {id:'truth',t:'Action ou vérité',s:'Chacun son tour : choisis action ou vérité. L\'autre t\'écrit un défi à faire en photo ou une question à laquelle répondre.',k:'duel',v:'av',m:'AV',c:'#dff1e6',items:[
  ["Vérité","Quelle a été ta première pensée en me voyant ?"],["Vérité","Qu'est-ce que tu n'as jamais osé me dire ?"],["Action","Envoie-moi un message vocal avec ta plus belle voix de radio, puis écris « fait »."],["Action","Écris-moi un poème de 4 lignes, maintenant."],["Vérité","Quel est ton plus grand regret amoureux ?"],["Action","Décris-moi en 3 mots, sans réfléchir."],["Vérité","As-tu déjà été jaloux(se) de quelqu'un de mon entourage ?"],["Action","Raconte notre histoire comme une bande-annonce de film."],["Vérité","Qu'est-ce qui te plaît le plus chez moi physiquement ?"],["Action","Invente-moi un surnom et explique pourquoi."]
 ].map(([t,q])=>C(q,null,{tag:t}))},
 {id:'askme',t:'Pose-moi une question',s:'Chacun son tour, pose la question que tu veux ou tire-en une au hasard. Pour tout savoir l\'un de l\'autre.',k:'duel',v:'ask',m:'PQ',c:'#e8e1fb',trend:1,items:[]},
 {id:'tttx',t:'Morpion Arena',s:'Le Morpion en grand : plateau de 3×3 à 10×10, de 2 à 6 joueurs ou en équipes, chrono, manches, et un robot pour s\'entraîner.',k:'arena',v:'tttx',m:'#',c:'#dbeafe',trend:1,hot:1,items:[]},
 {id:'domino',trad:1,t:'Domino Arena',s:'Le vrai domino Double-Six : Block, Draw ou All Fives, à 2, 3 ou 4 joueurs, en équipes, jusqu\'au score cible.',k:'arena',v:'domino',m:'▦',c:'#fde68a',trend:1,hot:1,items:[]},
 {id:'rpsx',t:'Wòch Papye Sizo',s:'Pierre, feuille, ciseaux de 2 à 8 joueurs : tout le monde choisit en secret, révélation en même temps, le premier au score cible est champion.',k:'arena',v:'rpsx',m:'✊',c:'#dcfce7',trend:1,hot:1,trad:1,items:[]},
 {id:'dames',t:'Dames',s:'Jwèt dam : 10×10 ou 8×8, prise obligatoire et maximale, dames volantes. Contre un ami ou contre l\'IA.',k:'arena',v:'dames',m:'⛀',c:'#fde2e2',trend:1,trad:1,items:[]},
 {id:'quiz',t:'Quiz Ayiti',s:'Histoire, géographie et culture d\'Haïti : les mêmes questions pour tous, chrono, bonus de rapidité. Jusqu\'à 8 joueurs.',k:'arena',v:'quiz',m:'?',c:'#dbeafe',trend:1,hot:1,trad:1,items:[]},
 {id:'othello',t:'Othello',s:'Encadre les pions adverses pour les retourner à ta couleur. Simple à apprendre, profond à maîtriser.',k:'arena',v:'othello',m:'◐',c:'#dcfce7',trend:1,items:[]},
 {id:'memory',t:'Défi Mémoire',s:'Retourne deux cartes, trouve les paires et rejoue. De 2 à 6 joueurs : la meilleure mémoire gagne.',k:'arena',v:'memory',m:'▣',c:'#fef3c7',trend:1,items:[]},
 {id:'ttt',t:'Morpion',s:'Le grand classique : aligne trois symboles avant l\'autre. Manche après manche, le score monte.',k:'board',v:'ttt',m:'XO',c:'#e0e7ff',trend:1,items:[]},
 {id:'c4',t:'Puissance 4',s:'Fais tomber tes jetons et aligne-en quatre. Simple à comprendre, redoutable à jouer.',k:'board',v:'c4',m:'P4',c:'#fef3c7',trend:1,items:[]},
 {id:'hang',t:'Le pendu',s:'L\'un choisit un mot secret, l\'autre le devine lettre par lettre avant de perdre ses 7 cœurs.',k:'board',v:'hang',m:'PN',c:'#fce7f3',items:[]},
 {id:'rps',t:'Pierre, feuille, ciseaux',s:'Choisissez en même temps, en secret. Le premier à 3 points gagne la manche.',k:'board',v:'rps',m:'PF',c:'#dcfce7',items:[]},
 {id:'never',t:"Je n'ai jamais",s:'Des aveux et des anecdotes. Découvre ce que l\'autre a déjà fait.',k:'choice',sc:'agree',m:'JN',c:'#e4e0f5',items:["menti pour éviter une dispute","regardé le téléphone de mon/ma partenaire en cachette","regardé le profil d'un(e) ex sur les réseaux","pleuré devant un film romantique","envoyé un message à la mauvaise personne","eu un vrai coup de foudre","fait semblant d'aimer un cadeau","oublié une date importante","écrit une lettre d'amour à la main","été jaloux(se) sans raison","dansé seul(e) dans ma chambre","dit « je t'aime » sans le penser"].map(x=>C("Je n'ai jamais… "+x,["Je l'ai déjà fait","Jamais"]))},
 {id:'sync',t:'Même longueur d\'onde',s:'Vos goûts, vos rêves, vos envies. Pensez-vous pareil ?',k:'choice',sc:'agree',m:'ML',c:'#ffe1dc',items:[
  ["Notre rendez-vous parfait",["Un pique-nique au soleil","Un dîner aux chandelles","Un film sous la couette","Une aventure improvisée"]],
  ["Si on partait demain, on irait…",["À la plage","À la montagne","Dans une grande ville","N'importe où, ensemble"]],
  ["Le meilleur moment de la journée à deux",["Le café du matin","Le repas du soir","Les discussions avant de dormir","Les messages en journée"]],
  ["Un dimanche idéal",["Grasse matinée","Balade dans la nature","Cuisiner ensemble","Famille et amis"]],
  ["Après une dispute, on se réconcilie avec…",["Un câlin sans rien dire","Une longue discussion","Un petit plat","Une blague"]],
  ["Dans 10 ans, on se voit…",["Dans une maison avec jardin","En voyage partout","En ville","Là où la vie nous mènera"]],
  ["Le cadeau qui ferait le plus plaisir",["Une lettre à la main","Une surprise organisée","Un objet attendu","Une journée rien que pour nous"]],
  ["Ce soir on commande…",["Pizza","Sushi","Griot et bananes pesées","On cuisine nous-mêmes"]],
  ["Le plus romantique, c'est…",["Danser dans la cuisine","Regarder les étoiles","Se tenir la main","S'écrire des mots secrets"]],
  ["Combien d'enfants plus tard ?",["Aucun","Un","Deux","Trois ou plus"]]
 ].map(([q,o])=>C(q,o))},
 {id:'who',t:'Qui de nous deux ?',s:'Le plus jaloux, le plus têtu, le premier amoureux. Chacun désigne quelqu\'un.',k:'who',sc:'agree',m:'QN',c:'#d9ecf7',items:["Qui est le plus jaloux ?","Qui dit « je t'aime » en premier ?","Qui est le plus têtu ?","Qui s'endort devant les films ?","Qui est le plus romantique ?","Qui met le plus de temps à se préparer ?","Qui s'excuse en premier après une dispute ?","Qui chante le plus faux ?","Qui est tombé amoureux en premier ?","Qui est le plus câlin ?","Qui dépense le plus ?","Qui ferait la meilleure demande en mariage ?"].map(q=>C(q,null))},
 {id:'blind',retired:1,t:'Blind test amoureux',s:'Les chansons de votre histoire. Écris un titre, découvre le sien.',k:'text',sc:'same',m:'BT',c:'#f5e3d3',items:["La chanson qui te fait penser à moi (titre et artiste)","La chanson de notre premier moment ensemble","La chanson parfaite pour notre premier slow","La chanson que tu chantes sous la douche","Une chanson qui décrit notre couple","La chanson qui te rend nostalgique","La chanson pour notre mariage","La chanson qui te donne envie de danser avec moi"].map(q=>C(q,null))},
 {id:'compli',retired:1,t:'Défi des compliments',s:'Chacun son tour, un compliment précis et sincère. Interdit de faire générique.',k:'text',m:'DC',c:'#ffe9b8',items:["Un compliment sur ma personnalité","Un compliment sur mon sourire ou mon regard","Une chose que je fais mieux que tout le monde","Un moment où tu as été fier(e) de moi","Ce qui te manque quand je ne suis pas là","Une qualité que les autres ne voient pas chez moi","Ce que tu admires dans ma façon d'aimer","Un compliment en un seul mot"].map(q=>C(q,null))},
 {id:'emoji',retired:1,t:'Écris-le en emojis',s:'Le jeu par texto : décris un souvenir ou une idée uniquement avec des emojis.',k:'text',m:'EM',c:'#e6f3d8',items:["Notre premier rendez-vous","Ton film préféré","Notre rendez-vous idéal","Ta journée d'aujourd'hui","Ce que tu ressens pour moi","Nos prochaines vacances","Ton plat préféré","Notre futur ensemble"].map(q=>C(q,null,{tag:'Seulement des emojis'}))},
 {id:'riddle',t:'Énigmes et devinettes',s:'Qui a l\'esprit le plus vif ? Le plus rapide et le plus juste gagne.',k:'choice',sc:'quiz',m:'EN',c:'#dfe7f0',items:[
  ["Plus j'ai de gardiens, moins je suis gardé. Qui suis-je ?",["Une prison","Un secret","Un trésor","Un coffre"],1],
  ["Je voyage partout dans le monde en restant dans un coin. Qui suis-je ?",["Une carte","Un avion","Un timbre","Un rêve"],2],
  ["Qu'est-ce qui se brise dès qu'on prononce son nom ?",["Un verre","Une promesse","Le silence","Un cœur"],2],
  ["J'ai des touches mais je n'ouvre aucune porte.",["Une serrure","Un piano","Un gardien","Un coffre"],1],
  ["Qu'est-ce qui a un cœur mais ne bat pas ?",["Une horloge","Une pierre","Un livre","Un artichaut"],3],
  ["Je monte et je descends sans jamais bouger.",["Un escalier","Un ascenseur","Une balançoire","La marée"],0],
  ["Qu'est-ce qui t'appartient, mais que les autres utilisent plus que toi ?",["Ton téléphone","Ton prénom","Ta voiture","Ton temps"],1],
  ["Je suis plein de trous mais je retiens l'eau.",["Un filet","Une passoire","Une éponge","Un seau"],2],
  ["Qu'est-ce qui court sans jamais marcher ?",["Le vent","Une horloge","Une rumeur","Une rivière"],3],
  ["Plus tu en prends, plus tu en laisses derrière toi.",["Des pas","Des photos","Du temps","Des souvenirs"],0]
 ].map(([q,o,c])=>C(q,o,{ok:c}))}
];
/* les jeux proposés (les jeux retirés restent lisibles pour les anciennes parties) */
export const MODES=ALL_MODES.filter(m=>!m.retired);
export const isAdult=mode=>!!(MODE[mode]&&MODE[mode].adult);
// Partie « jeu libre » : on invite d'abord, le jeu est choisi ensuite (par l'hôte ou par l'invité).
export const OPEN={id:'open',t:'Invitation à jouer',s:'Le jeu sera choisi ensemble dans la salle d\'attente.',k:'open',items:[]};
export const MODE=Object.fromEntries([...ALL_MODES,OPEN].map(m=>[m.id,m]));
/* jeux qui se jouent à deux seulement */
export const twoOnly=mode=>['q25','board'].includes(MODE[mode]?.k);
export const isArena=mode=>MODE[mode]?.k==='arena';
export const seatsOf=g=>twoOnly(g.mode)?2:Math.min(8,Math.max(2,g.maxPlayers||2));
export const range=n=>Array.from({length:n},(_,i)=>i);
export const itemOf=(g,i)=>{const x=g.qs[i];return typeof x==='number'?MODE[g.mode].items[x]:x};
/* jeux à tour de rôle (action ou vérité, défi photo, questions libres) ou questions écrites par les joueurs */
export const isDuel=g=>!!g&&(MODE[g.mode]?.k==='duel'||!!g.custom);
export const duelVariant=g=>MODE[g.mode]?.k==='duel'?MODE[g.mode].v:'match';
/* jeux où les joueurs peuvent écrire leurs propres questions à choix */
export const canCustom=mode=>['choice','know','who'].includes(MODE[mode]?.k)&&!MODE[mode]?.plan&&MODE[mode]?.sc!=='quiz'&&MODE[mode]?.sc!=='fid';
export function pickQs(mode){const m=MODE[mode],n=Math.min(m.k==='text'?8:10,m.items.length),idx=range(m.items.length);if(m.order)return idx;for(let i=idx.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[idx[i],idx[j]]=[idx[j],idx[i]]}return idx.slice(0,n)}
/* texte lisible d'une réponse */
export function labelOf(g,pl,i,v){const m=MODE[g.mode],it=itemOf(g,i);if(v==null)return'';if(m.k==='text')return String(v);if(m.k==='photo')return v.caption||'Photo envoyée';if(m.k==='who'){const p=pl.find(x=>x.id===v);return p?p.name:'Quelqu\'un'}if(m.k==='know')return it.o[v.s];return it.o[v]}
/* vérifie qu'une réponse a la bonne forme pour la question */
export function validAnswer(g,i,v,pl){const m=MODE[g.mode],it=itemOf(g,i);if(!it)return false;
 if(m.k==='text')return typeof v==='string'&&v.trim().length>0&&v.length<=600;
 if(m.k==='photo')return !!v&&typeof v==='object'&&typeof v.media==='string'&&/^m_[A-Za-z0-9_-]{8,40}$/.test(v.media)&&(v.caption==null||(typeof v.caption==='string'&&v.caption.length<=140));
 if(m.k==='who')return typeof v==='string'&&pl.some(p=>p.id===v);
 if(m.k==='know')return v&&Number.isInteger(v.s)&&Number.isInteger(v.g)&&v.s>=0&&v.g>=0&&v.s<it.o.length&&v.g<it.o.length;
 return Number.isInteger(v)&&v>=0&&v<it.o.length}
const norm=s=>String(s).toLowerCase().replace(/[^a-z0-9à-ÿ]/g,'');
/* scores : complicité par paire, fidélité, connaissance, énigmes */
export function compute(g,pl){
 const m=MODE[g.mode],N=g.qs.length,it=i=>itemOf(g,i);const out={pairs:[],per:[],headline:null,label:''};
 const H=(p,i)=>p.ans&&p.ans[i]!=null;
 if(pl.length<2||m.k==='q25'||m.k==='photo'||m.k==='open'||m.k==='duel'||m.k==='board'||g.custom)return out;
 for(let a=0;a<pl.length;a++)for(let b=a+1;b<pl.length;b++){
  let both=0,same=0;for(let i=0;i<N;i++)if(H(pl[a],i)&&H(pl[b],i)){both++;let x=pl[a].ans[i],y=pl[b].ans[i];
   if(m.k==='know'){x=x.s;y=y.s}if(m.k==='text'){x=norm(x);y=norm(y)}if(x===y)same++}
  out.pairs.push({a:pl[a].name,b:pl[b].name,pct:both?Math.round(same/both*100):0,both})}
 if(m.sc==='fid'){out.per=pl.map(p=>{let s=0,n=0;for(let i=0;i<N;i++)if(H(p,i)){s+=it(i).p[p.ans[i]];n++}return{n:p.name,v:n?Math.round(s/(n*3)*100):0}});out.headline=Math.round(out.per.reduce((s,x)=>s+x.v,0)/out.per.length);out.label='de confiance'}
 else if(m.sc==='know'){out.per=pl.map((p,k)=>{const tg=pl[(k+1)%pl.length];let ok=0,n=0;for(let i=0;i<N;i++)if(H(p,i)&&H(tg,i)){n++;if(p.ans[i].g===tg.ans[i].s)ok++}return{n:`${p.name} connaît ${tg.name}`,v:n?Math.round(ok/n*100):0}});out.headline=Math.round(out.per.reduce((s,x)=>s+x.v,0)/out.per.length);out.label='de connaissance'}
 else if(m.sc==='quiz'){out.per=pl.map(p=>{let ok=0,n=0;for(let i=0;i<N;i++)if(H(p,i)){n++;if(p.ans[i]===it(i).ok)ok++}return{n:p.name,v:n?Math.round(ok/n*100):0}});out.headline=Math.max(...out.per.map(x=>x.v));out.label='meilleur score'}
 else if((m.k!=='text'||m.sc==='same')&&out.pairs.some(x=>x.both>0)){const ps=out.pairs.filter(x=>x.both>0);out.headline=Math.round(ps.reduce((s,x)=>s+x.pct,0)/ps.length);out.label='de complicité'}
 return out;
}
export function titleFor(m,v){if(v==null)return'Vos réponses sont là';
 if(m.sc==='fid')return v>=85?'Couple solide et fidèle':v>=65?'Une confiance réelle':'Des limites à mettre au clair';
 if(m.sc==='know')return v>=80?'Vous vous connaissez par cœur':v>=50?'Vous vous connaissez bien':'Encore beaucoup à découvrir';
 if(m.sc==='quiz')return v>=80?'Esprits très vifs':'Bien joué';
 return v>=80?'Très grande complicité':v>=50?'Belle complicité':'Des différences à explorer'}

// texte de la question d'une manche du moteur en direct (défi tiré, mission, carte, palier choisi…)
export function roundQ(g, st, r) {
  if (!st || r == null) return '';
  if (st.tv?.[r]) return st.tv[r].prompt || '';
  if (st.fl?.[r]) return st.fl[r].q || '';
  if (st.asks?.[r]) return st.asks[r].q || '';
  const it = itemOf(g, st.plan ? st.plan[r] : r);
  if (!it) return '';
  if (typeof it === 'string') return it;
  if (it.tiers && st.roundTier) return (it.tiers[st.roundTier[r] ?? 0] || {}).q || it.q || '';
  return it.q || '';
}

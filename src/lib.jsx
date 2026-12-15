import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

/* ---------- API ---------- */
export async function api(path, body, method) {
  let r;
  try {
    r = await fetch('/api' + path, {
      method: method || (body ? 'POST' : 'GET'),
      credentials: 'same-origin',
      headers: body ? { 'content-type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw Object.assign(new Error('Connexion impossible. Vérifie ton internet et réessaie.'), { status: 0 });
  }
  let d = {};
  try { d = await r.json(); } catch { /* réponse vide */ }
  if (!r.ok) throw Object.assign(new Error(d.error || (r.status >= 500 ? 'Le serveur a un souci. Réessaie dans un instant.' : 'Une erreur est survenue.')), { status: r.status, code: d.code });
  return d;
}

/* ---------- petits outils ---------- */
// Mémoire de l'onglet seulement : tout est effacé quand on ferme la fenêtre.
export const store = {
  get(k, d) { try { return JSON.parse(sessionStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* stockage indisponible */ } },
};
// Anciennes données gardées par les versions précédentes : on les efface.
try { ['nd-me', 'nd-email'].forEach(k => localStorage.removeItem(k)); Object.keys(localStorage).filter(k => k.startsWith('nd-v-')).forEach(k => localStorage.removeItem(k)); } catch { /* ignore */ }

// Fiche de chaque jeu : catégorie, durée, nombre de questions, et règles complètes.
export const META = {
  photo: { cat: 'Photo', min: 10, q: 8, how: 'Un défi photo à chaque question : chacun envoie sa photo, puis vous découvrez celles de l\'autre.',
    rules: ['À chaque défi, prends une photo ou choisis-en une dans ta galerie, et ajoute une légende si tu veux.', 'Les photos de l\'autre se dévoilent quand tu as envoyé la tienne.', 'Interdit : nudité, contenu choquant, photos d\'autres personnes sans leur accord. Chaque photo peut être signalée.', 'Tu peux supprimer tes propres photos à tout moment.'],
    score: 'Pas de score : le plaisir est de découvrir le quotidien de l\'autre.' },
  flirt: { cat: 'Coquin 18+', min: 10, q: 8, how: 'Pour deux personnes qui se plaisent : des questions qui font rougir, sans jamais être vulgaires.',
    rules: ['Réservé aux adultes (18 ans et plus), entre personnes consentantes.', 'Réponds par écrit, avec sincérité et respect.', 'Chacun peut passer une question ou arrêter la partie à tout moment.'],
    score: 'Pas de score : à vous de voir où la conversation vous mène.' },
  avhot: { cat: 'Coquin 18+', min: 15, q: 8, how: 'La version épicée d\'Action ou vérité : confidences qui chauffent et défis séduisants.',
    rules: ['Réservé aux adultes (18 ans et plus), entre personnes consentantes.', 'Vérité : réponds honnêtement. Action : relève le défi, puis raconte-le.', 'Personne n\'est obligé de rien : un « non » se respecte, toujours.'],
    score: 'Pas de score : seulement de la complicité.' },
  wyrhot: { cat: 'Coquin 18+', min: 5, q: 8, how: 'Le choix qui fait rougir : choisis pour toi, devine son choix, ose parier. L\'intensité suit vos limites.',
    rules: ['Avant de jouer, chacun choisit en secret sa limite : doux, intime ou audacieux. La partie suit la plus douce, sans dire qui l\'a choisie.', 'L\'intensité monte doucement au fil des 8 manches, sans jamais dépasser cette limite.', 'Chaque manche : ton choix, puis ta prédiction du choix de l\'autre. Tu peux parier 2 fois par partie.', 'Passer une manche ou baisser l\'intensité est toujours possible, sans pénalité.'],
    score: 'Duel : prédiction juste +100 (pari gagné +200, pari perdu −50), même envie +50 chacun. La finale vaut double.' },
  q25: { cat: 'Devinette', min: 10, q: 25, how: 'L\'un choisit un mot secret, l\'autre pose jusqu\'à 25 questions en oui ou non pour le trouver. Comme une conversation.',
    rules: ['La personne qui lance la partie choisit un mot secret. L\'autre ne le voit pas.', 'L\'autre pose une question à la fois, à laquelle on répond par oui ou non (ou « parfois », « je ne sais pas »).', 'À tout moment, il ou elle peut proposer un mot. Une proposition compte comme une question.', 'Pas de mensonge : réponds honnêtement à chaque question.'],
    score: 'Mot trouvé avant la 25e question : le devineur gagne. Sinon, c\'est celui qui a choisi le mot. La revanche inverse les rôles.' },
  wyl: { cat: 'Tendance', min: 5, q: 10, how: 'Inspiré de la question culte « Tu m\'aimerais encore si j\'étais un ver de terre ? ». Réponds sans tricher !',
    rules: ['Chaque question imagine une situation improbable.', 'Chacun répond en secret : oui évidemment, oui avec des questions, ou honnêtement non.', 'Les réponses se dévoilent quand vous avez répondu tous les deux.'],
    score: 'Chaque réponse identique fait monter votre score de complicité. Le plus important : en rire ensemble.' },
  flag: { cat: 'Tendance', min: 6, q: 10, how: 'Des comportements de couple : pour toi, c\'est un red flag, un green flag, ou ça dépend ?',
    rules: ['Chaque carte décrit un comportement dans un couple.', 'Choisis en secret : green flag (bon signe), red flag (signal d\'alarme) ou ça dépend.', 'Quand vos avis diffèrent, prenez une minute pour expliquer votre choix.'],
    score: 'Score de complicité : plus vos limites se ressemblent, plus il est haut. Un désaccord n\'est pas grave, c\'est l\'occasion d\'en parler.' },
  tot: { cat: 'Tendance', min: 3, q: 11, how: 'Le choix sous pression : 5 secondes pour choisir, en secret. Même choix = points pour le duo, et la série multiplie tout.',
    rules: ['10 manches de 2 options, puis une finale à 3 options. Les manches s\'ouvrent en même temps sur vos deux téléphones.', 'En direct, 5 secondes par manche (3 pour la manche éclair, 7 pour la finale). Sans réponse à temps, la série est perdue.', 'Choix identiques : 100 points × la série (×1,5, ×2… jusqu\'à ×3), +20 si vous répondez tous les deux en moins de 2,5 s. La finale vaut double.', 'Si l\'un de vous n\'est pas là, la partie se joue à votre rythme, sans chrono.'],
    score: 'Un score de duo : vous jouez ensemble. Battez votre record : Esprits libres, En phase (1 000) ou Télépathes (2 000).' },
  mash: { cat: 'Tendance', min: 5, q: 8, how: 'Inspiré du Date Night M.A.S.H. : le jeu compose votre prochaine soirée en amoureux à partir de vos choix.',
    rules: ['Pour chaque étape de la soirée (repas, activité, dessert…), choisis ce qui te fait envie.', 'Quand vous choisissez la même chose, c\'est validé pour votre soirée.', 'Quand vous n\'êtes pas d\'accord, à vous de trancher… ou de tirer à pile ou face !'],
    score: 'À la fin, la page résume votre date night : les choix communs, et ceux qu\'il reste à décider.' },
  guessnum: { cat: 'Tendance', min: 7, q: 10, how: 'Inspiré du « Guess the number » : note-toi sur 10, puis devine la note que l\'autre s\'est donnée.',
    rules: ['Chaque question demande une note sur 10 (par tranche : 1 à 2, 3 à 4…).', 'Donne d\'abord ta propre note, en secret.', 'Puis devine la note que l\'autre s\'est donnée.'],
    score: 'Chaque bonne devinette rapporte un point. Le score montre à quel point chacun connaît l\'autre.' },
  f54321: { cat: 'Tendance', min: 10, q: 5, how: 'Un compte à rebours tendre : 5 choses que tu aimes, 4 souvenirs, 3 rêves, 2 envies, 1 secret.',
    rules: ['Les étapes vont de 5 à 1 : écris autant de réponses que le chiffre affiché.', 'Écris librement, sincèrement : il n\'y a pas de bonne réponse.', 'Lisez les réponses de l\'autre ensemble, à voix haute si vous êtes côte à côte.'],
    score: 'Pas de score : le plus beau résultat, ce sont vos réponses. L\'analyse intelligente peut en faire un résumé.' },
  fid: { cat: 'Confiance', min: 6, q: 10, how: 'Chacun dit ce qu\'il ferait dans 10 situations délicates. Score de fidélité pour chacun.',
    rules: ['Chaque question décrit une situation délicate (ex qui écrit, collègue qui drague…).', 'Choisis en secret ce que tu ferais vraiment.', 'Les réponses se dévoilent ensemble : parlez des situations où vous n\'êtes pas d\'accord.'],
    score: 'Chaque réponse vaut de 0 à 3 points. Le score de confiance est la moyenne de vos deux scores. Ce jeu ouvre la discussion, il ne prouve rien.' },
  know: { cat: 'Connaissance', min: 5, q: 7, how: 'Mission : devine-moi. À tour de rôle, l\'un répond en secret, l\'autre devine. Qui connaît le mieux l\'autre ?',
    rules: ['6 manches à rôles alternés, puis une finale à question ouverte.', 'La cible répond pour elle-même en secret, puis l\'autre devine sa réponse parmi 4 propositions.', 'Indice : 2 mauvaises réponses retirées, mais les points sont divisés par deux.', 'Finale : chacun écrit sa réponse et celle qu\'il prête à l\'autre. C\'est la personne concernée qui valide : exact, presque ou raté.'],
    score: 'Duel : 100, 150 puis 200 points par bonne devinette, +50 pour deux bonnes d\'affilée. Finale : 300 si exact, 150 si presque.' },
  q36: { cat: 'Intime', min: 25, q: 12, how: 'Questions ouvertes, de plus en plus personnelles. Prenez le temps de lire les réponses.',
    rules: ['Les questions sont rangées en 3 étapes, de plus en plus intimes.', 'Réponds par écrit, avec sincérité. Prends ton temps.', 'Après chaque révélation, discutez de vos réponses avant de passer à la suivante.'],
    score: 'Pas de score : le but est de se rapprocher. L\'analyse intelligente peut résumer ce qui ressort.' },
  truth: { cat: 'Soirée', min: 15, q: 8, how: 'Vérités et petits défis. Écris ta réponse ou raconte comment tu as relevé le défi.',
    rules: ['Chaque carte est une vérité (une question) ou une action (un petit défi).', 'Pour une vérité : réponds honnêtement. Pour une action : fais-la, puis raconte-la.', 'Si une carte te met mal à l\'aise, dis-le simplement : c\'est un jeu.'],
    score: 'Pas de score : les rires comptent plus que les points.' },
  never: { cat: 'Soirée', min: 6, q: 8, how: 'Confession ou bluff : donne ta vraie réponse… ou bluffe. L\'autre doit deviner si tu mens.',
    rules: ['7 « Je n\'ai jamais… » puis une finale, une confession plus personnelle, qui vaut double.', 'Chaque manche : tu donnes ta vraie réponse en secret. Tu peux bluffer, l\'autre verra alors l\'inverse (3 bluffs par partie).', 'Ensuite, tu juges l\'annonce de l\'autre : « Je te crois » ou « Bluff ! ».', 'Après la révélation, chacun peut raconter son anecdote.'],
    score: 'Duel : bon verdict +100, bluff cru +150 pour le bluffeur, faux soupçon +50 pour celui qu\'on a accusé à tort.' },
  sync: { cat: 'Complicité', min: 5, q: 10, how: 'Vos goûts et vos envies. Chaque réponse identique fait monter votre score.',
    rules: ['Chaque question porte sur vos goûts, vos envies et votre futur.', 'Choisis en secret.', 'Les réponses se dévoilent ensemble.'],
    score: 'Score de complicité = pourcentage de réponses identiques.' },
  who: { cat: 'Complicité', min: 4, q: 10, how: 'L\'accusation secrète : chacun désigne qui est le plus jaloux, le plus têtu… Même verdict = points pour le duo.',
    rules: ['9 manches « Qui de nous deux… » puis une finale, la question du duo, qui vaut double.', 'En direct, 8 secondes pour désigner en secret toi ou l\'autre. Les verdicts tombent en même temps.', 'Deux cartes surprises : Double (200 points) et À l\'envers (« le moins » au lieu de « le plus »).', 'En cas de désaccord, chacun peut se justifier en une phrase avant de continuer.'],
    score: 'Un score de duo : +100 par verdict commun. Titres : Chacun sa vérité, Témoignages divergents (400), Même version des faits (800).' },
  blind: { cat: 'Souvenirs', min: 8, q: 8, how: 'Écris un titre de chanson pour chaque moment. Même chanson = point gagné.',
    rules: ['Pour chaque moment, écris le titre d\'une chanson (et l\'artiste si tu veux).', 'Les titres se dévoilent ensemble.', 'Bonus : écoutez les chansons après la partie.'],
    score: 'Un point quand vous écrivez la même chanson.' },
  compli: { cat: 'Tendresse', min: 8, q: 8, how: 'Un compliment précis et sincère à chaque question. Interdit de faire générique.',
    rules: ['Chaque question demande un compliment sur un sujet précis.', 'Sois précis : un souvenir, un détail, un exemple.', 'Lisez les compliments de l\'autre une fois révélés.'],
    score: 'Pas de score : le cadeau, ce sont les mots.' },
  emoji: { cat: 'Texto', min: 5, q: 8, how: 'Décris un souvenir ou une envie uniquement avec des emojis.',
    rules: ['Réponds uniquement avec des emojis (pas de mots !).', 'Une fois révélé, essaie de deviner ce que l\'autre a voulu dire.', 'L\'auteur explique son message.'],
    score: 'Pas de score : le fou rire est la récompense.' },
  riddle: { cat: 'Réflexion', min: 6, q: 10, how: 'Dix devinettes : le plus vif et le plus juste gagne.',
    rules: ['Chaque devinette a une seule bonne réponse parmi quatre.', 'Réponds en secret.', 'La bonne réponse s\'affiche à la révélation.'],
    score: 'Un point par bonne réponse. Le meilleur score gagne.' },
};
// Jeux à tour de rôle : règles réécrites, et le nouveau « Pose-moi une question ».
Object.assign(META, {
  truth: { cat: 'À tour de rôle', min: 7, q: 6, how: 'La roulette infernale : action, vérité… ou la roue, qui double les points et réserve des surprises.',
    rules: ['6 tours. À ton tour, choisis Action ou Vérité, ou lance la roue : points doublés, mais elle peut tomber sur un Duel (vous répondez tous les deux) ou une Surprise (les rôles s\'inversent).', 'L\'autre écrit ton défi, avec des idées proposées. Vérité : tu réponds par écrit. Action : tu envoies une photo comme preuve.', 'L\'autre valide le défi relevé. Tu peux toujours passer, ou jouer ton joker (un par partie) pour un autre défi.', 'Photos habillées uniquement : chaque photo peut être supprimée par son auteur ou signalée.'],
    score: 'Duel : défi validé +100 (+200 avec la roue), défi écrit +20. Le plus audacieux gagne.' },
  avhot: { cat: 'Coquin 18+', min: 8, q: 6, how: 'La roulette brûlante : action, vérité ou la roue, avec une intensité qui monte au fil des tours sans jamais dépasser vos limites.',
    rules: ['Réservé aux adultes (18 ans et plus), entre personnes consentantes.', 'Avant de jouer, chacun choisit en secret sa limite : doux, intime ou audacieux. La partie suit la plus douce, sans dire qui l\'a choisie, et monte doucement sur les 6 tours.', 'À ton tour : Action, Vérité ou la roue (points doublés, Duel ou Surprise possibles). L\'autre écrit ton défi, avec des idées adaptées au niveau. Une action se prouve en photo.', 'Photos toujours habillées : jamais de nudité. Une photo déplacée peut être signalée et le compte banni.', 'Passer, jouer ton joker ou baisser l\'intensité est toujours possible, sans pénalité ni justification. Si tu baisses l\'intensité avant de relever le défi, il est réécrit au nouveau niveau.'],
    score: 'Duel, sans points pour l\'intimité : seuls les tours au palier doux rapportent des points (défi validé +100, +200 avec la roue ; défi écrit +20). Aux paliers intime et audacieux, on relève les défis pour le plaisir.' },
  photo: { cat: 'Photo', min: 10, q: '∞', how: 'Chacun son tour, tu demandes une photo précise à l\'autre. Il ou elle la prend, tu la découvres, puis c\'est à toi.',
    rules: ['À ton tour, écris le défi photo de ton choix (« ton plus beau sourire », « ta vue maintenant »…), ou tire-en un au hasard.', 'L\'autre prend la photo ou la choisit dans sa galerie, puis l\'envoie.', 'Tu réagis, puis c\'est l\'autre qui te lance un défi.', 'Interdit : nudité, contenu choquant, photos d\'autres personnes sans leur accord. Chaque photo peut être signalée.'],
    score: 'Pas de score : le plaisir est de découvrir l\'autre en images.' },
  flirt: { cat: 'Coquin 18+', min: 10, q: '∞', how: 'Chacun son tour, pose une question qui fait rougir (ou tires-en une au hasard). L\'autre répond, tu réagis.',
    rules: ['Réservé aux adultes (18 ans et plus), entre personnes consentantes.', 'À ton tour, écris ta question ou touche « Au hasard ».', 'L\'autre répond par écrit, puis tu réagis. Ensuite c\'est son tour de te poser une question.', 'Jamais vulgaire : chacun peut passer son tour sans se justifier.'],
    score: 'Pas de score : à vous de voir où la conversation vous mène.' },
  ttt: { cat: 'Classiques', min: 3, q: '∞', how: 'Le morpion : aligne trois croix (ou trois ronds) avant l\'autre, en ligne, en colonne ou en diagonale.',
    rules: ['Celui qui commence joue les croix, l\'autre les ronds.', 'Chacun son tour, touche une case libre.', 'Le premier qui aligne trois symboles gagne la manche. Grille pleine sans gagnant : match nul.', 'Touchez « Manche suivante » : l\'autre commence, et le score continue.'],
    score: 'Une manche gagnée = 1 point. La partie dure autant de manches que vous voulez.' },
  c4: { cat: 'Classiques', min: 5, q: '∞', how: 'Puissance 4 : fais tomber tes jetons dans la grille et aligne-en quatre avant l\'autre.',
    rules: ['Rouge pour celui qui commence, jaune pour l\'autre.', 'Chacun son tour, touche une colonne : ton jeton tombe tout en bas.', 'Aligne 4 jetons (ligne, colonne ou diagonale) pour gagner la manche.', 'Manche suivante : l\'autre commence, le score continue.'],
    score: 'Une manche gagnée = 1 point.' },
  hang: { cat: 'Devinette', min: 5, q: '∞', how: 'Le pendu, version cœurs : l\'un choisit un mot secret, l\'autre le devine lettre par lettre avant de perdre ses 7 cœurs.',
    rules: ['Celui qui fait deviner écrit un mot (ou en tire un au hasard). L\'autre voit seulement le nombre de lettres.', 'Touche une lettre : si elle est dans le mot, elle apparaît. Sinon, tu perds un cœur.', 'Tu peux proposer le mot entier à tout moment, mais une erreur coûte 2 cœurs.', 'À la manche suivante, les rôles s\'inversent.'],
    score: 'Mot trouvé : 1 point pour celui qui devine. Plus de cœurs : 1 point pour celui qui a choisi le mot.' },
  rps: { cat: 'Classiques', min: 2, q: '3 pts', how: 'Le duel des réflexes : 3 secondes pour choisir, en secret. Premier à 3 points.',
    rules: ['Les deux mains se révèlent en même temps sur vos téléphones.', 'Pierre bat ciseaux, ciseaux bat feuille, feuille bat pierre. Égalité : on rejoue.', 'En direct, 3 secondes par coup : sans choix à temps, tu perds le coup.', 'Une fois par match, un coup inversé : le plus faible gagne.'],
    score: 'Premier à 3 points. Revanche en un geste.' },
  askme: { cat: 'À tour de rôle', min: 10, q: '∞', how: 'Chacun son tour, pose la question que tu veux à l\'autre, ou tire-en une au hasard. Pour tout savoir l\'un de l\'autre.',
    rules: ['À ton tour, écris ta question, ou touche « Au hasard » pour une idée.', 'L\'autre répond par écrit.', 'Tu réagis à sa réponse, puis c\'est à lui ou elle de te poser une question.', 'Jouez autant que vous voulez, puis touchez « Terminer ».'],
    score: 'Pas de score : seulement des réponses sincères.' },
});
// Jeux P1 et P2 passés sur le moteur en direct : règles à jour
Object.assign(META, {
  wyl: { cat: 'Tendance', min: 5, q: 7, how: 'Jusqu\'où va ton attachement ? Tu t\'imagines dans une situation absurde, l\'autre réagit en secret, et tu devines sa réaction.',
    rules: ['6 manches + une finale. À tour de rôle, une situation t\'imagine (« …si je ronflais comme un tracteur ? »). L\'autre choisit sa réaction sur une échelle de 4, en secret ; toi, tu la prédis.', 'Les situations deviennent de plus en plus absurdes. Aux manches 3 et 4, une carte conséquence ajoute une condition : la réaction sera-t-elle meilleure, pareille ou pire ?', 'Finale « question du cœur » : vous réagissez et prédisez tous les deux.', 'On peut toujours répondre « Je préfère ne pas répondre ».'],
    score: 'Duel : prédiction exacte +100, à un rang près +40, conséquence devinée +50. Finale : 200 ou 80. Ce jeu mesure votre intuition, pas votre amour.' },
  flag: { cat: 'Tendance', min: 6, q: 7, how: 'Le tribunal des comportements : votez, devinez le vote de l\'autre, et plaidez quand vous n\'êtes pas d\'accord.',
    rules: ['7 affaires. Chacun vote en secret Green flag, Red flag ou Ça dépend, et prédit le vote de l\'autre.', 'Si vos votes diffèrent : 30 secondes pour plaider en une phrase, puis chacun peut dire « Tu m\'as convaincu(e) ».', 'Carte Avocat du diable (une chacun) : si vous votez pareil, l\'autre doit défendre le camp opposé. Rendue si vos votes diffèrent.', 'Aucun vote n\'est « bon » ou « mauvais » : seules les prédictions et les plaidoiries comptent.'],
    score: 'Duel : prédiction juste +100 (finale +200), argument +20, « convaincu(e) » +50 (+80 pour l\'avocat du diable).' },
  mash: { cat: 'Tendance', min: 5, q: 7, how: 'Le rendez-vous surprise : trois cartes cadrent la soirée, vous la construisez ensemble en 7 étapes.',
    rules: ['Budget, lieu et moment sont tirés au départ : les options s\'y adaptent.', 'À chaque étape, chacun choisit en secret. Un veto (2 par personne) élimine l\'option de l\'autre.', 'Choix différents : chacun peut se rallier à l\'autre. Sinon, la roue du destin tranche.', 'Deux imprévus bousculent le programme. À la fin, le récit de votre rendez-vous.'],
    score: 'Coopératif : même choix +100, ralliement +50, roue et imprévu 0.' },
  guessnum: { cat: 'Tendance', min: 5, q: 6, how: 'Dans ma tête : un chiffre secret de 0 à 10, trois essais pour le trouver.',
    rules: ['À tour de rôle, l\'un répond en secret de 0 à 10 à une question sur lui (« À quel point j\'aime danser ? »).', 'L\'autre a 3 essais, guidés par « plus haut » ou « plus bas ».', '6 manches : chacun devine 3 fois.'],
    score: 'Duel : trouvé au 1er essai 300, au 2e 200, au 3e 100 ; à 1 près au dernier essai 50.' },
  fid: { cat: 'Confiance', min: 5, q: 7, how: 'Le choix de confiance : des situations délicates, ta réaction, et celle que tu prêtes à l\'autre.',
    rules: ['7 situations. Choisis ta réaction en secret, puis devine celle de l\'autre.', 'Après la révélation, chacun peut expliquer son choix en une phrase.', 'Aucune réaction n\'est jugée : ce jeu mesure votre intuition, pas votre fidélité.'],
    score: 'Duel : prédiction juste +100, finale +200.' },
  q36: { cat: 'Intime', min: 15, q: 36, how: 'Les six portes : 36 questions de plus en plus personnelles, pour se rapprocher vraiment.',
    rules: ['Six portes de six questions. Vous répondez tous les deux, puis vous découvrez vos réponses ensemble.', 'Avant chaque porte, chacun confirme qu\'il veut continuer. Un seul « pas maintenant » termine la partie, en douceur.', 'Mode court : 12 questions (2 par porte), environ 15 minutes.', 'Chaque question peut être passée.'],
    score: 'Pas de score.' },
  sync: { cat: 'Complicité', min: 4, q: 7, how: 'Connexion mentale : une consigne, une réponse libre chacun. Écrivez la même chose !',
    rules: ['7 consignes (« Un fruit tropical », « Une ville romantique »…). Chacun écrit sa réponse en secret.', 'Réponses identiques : accord automatique. Proches : vous décidez ensemble si « c\'est pareil ».', 'Deux paris chacun pour doubler les points d\'une manche.'],
    score: 'Coopératif : accord +100 (×2 avec un pari, −50 si le pari est perdu). La finale vaut double.' },
  riddle: { cat: 'Réflexion', min: 4, q: 7, how: 'Le défi du cerveau : des énigmes en 30 secondes, des indices qui coûtent cher, et une manche éclair.',
    rules: ['7 énigmes. Chacun répond en secret, en 30 secondes.', 'Indice : 2 mauvaises réponses disparaissent, mais les points sont divisés par deux.', 'Dernière énigme : manche éclair de 12 secondes, points doublés.'],
    score: 'Duel : bonne réponse +100, et jusqu\'à +50 pour la vitesse en direct.' },
  photo: { cat: 'Photo', min: 10, q: 5, how: 'Chasse à l\'instant : le même défi pour vous deux, 90 secondes, puis vous vous notez.',
    rules: ['5 défis photo (couleur, créatif, drôle, tendre…). 90 secondes pour envoyer ta photo.', 'Chacun note la photo de l\'autre de 1 à 5 étoiles.', 'Interdit : nudité, contenu choquant, photos d\'autres personnes sans leur accord. Chaque photo peut être supprimée par son auteur ou signalée.', 'À la fin, la galerie de vos photos.'],
    score: 'Duel : photo envoyée +20, puis +20 par étoile reçue.' },
  flirt: { cat: 'Coquin 18+', min: 8, q: 6, how: 'La tension monte : des questions qui font rougir, une intensité qui suit vos limites.',
    rules: ['Réservé aux adultes (18 ans et plus), entre personnes consentantes.', 'Chacun choisit en secret sa limite : doux, intime ou audacieux. La partie suit la plus douce et monte doucement sur 6 tours.', 'À ton tour, choisis une question parmi 3 ou écris la tienne ; les tours 3 et 5 sont des missions. L\'autre répond et dit l\'effet que ça lui fait, tu le devines.', 'Passer un tour ou baisser l\'intensité : toujours possible, sans justification. Jamais vulgaire.'],
    score: 'Pas de score : à vous de voir où la conversation vous mène.' },
  askme: { cat: 'À tour de rôle', min: 10, q: 6, how: 'La question interdite : des cartes thématiques, des relances, et une carte que l\'on ne peut pas passer.',
    rules: ['6 tours. À ton tour, tire 3 cartes (Souvenirs, Rêves, Valeurs, Drôle, Nous deux) et pose la question de ton choix.', 'L\'autre répond ; tu peux relancer une fois (« Et pourquoi ? »).', 'Carte interdite, une par partie : une question profonde, qu\'on ne peut pas passer.', 'Toutes les autres questions peuvent être passées.'],
    score: 'Pas de score : seulement des réponses sincères.' },
  tttx: { cat: 'Stratégie', min: 5, q: '∞', how: 'Le morpion en grand : de 3×3 à 10×10, de 2 à 6 joueurs, en équipes ou contre l\'IA.',
    rules: ['Chacun son tour, place ton symbole sur une case libre.', 'Aligne le nombre de symboles demandé (3 à 6) en ligne, en colonne ou en diagonale pour gagner la manche.', 'Le premier à gagner le nombre de manches prévu remporte la partie ; si le chrono est activé, ne laisse pas passer ton tour.'] },
  domino: { cat: 'Stratégie', min: 15, q: '∞', how: 'Le domino comme au pays : Block, Draw ou All Fives, à 2, 3 ou 4, en équipes.',
    rules: ['Chacun reçoit 7 dominos ; le plus gros double ouvre la première manche.', 'Pose un domino dont un côté a le même nombre qu\'un bout de la table ; sinon pioche (Draw) ou passe (Block).', 'Celui qui pose tous ses dominos gagne la manche et marque les points des autres mains ; le premier au score cible gagne.'] },
  rpsx: { cat: 'Rapides', min: 2, q: '3 pts', how: 'Wòch papye sizo jusqu\'à 8 : choix secret, révélation simultanée, un seul champion.',
    rules: ['Avant la fin du chrono, choisis en secret Wòch (pierre), Papye (feuille) ou Sizo (ciseaux).', 'Révélation : si deux signes différents sortent, ceux qui ont le signe gagnant marquent 1 point (un seul signe ou les trois : lancer nul).', 'Le premier à atteindre le score cible, seul en tête, est champion. Pas de choix à temps : le serveur choisit pour toi, 3 retards = éliminé.'] },
  dames: { cat: 'Stratégie', min: 15, q: '∞', how: 'Jwèt dam : prise obligatoire et maximale, dames volantes, 10×10 ou 8×8.',
    rules: ['Tes pions avancent d\'une case en diagonale ; tu prends en sautant une pièce adverse, en avant comme en arrière.', 'La prise est obligatoire et tu dois prendre le plus de pièces possible. Un pion qui finit sur la dernière rangée devient dame et se déplace loin en diagonale.', 'Tu gagnes quand l\'adversaire n\'a plus de pièce ou plus de coup.'] },
  quiz: { cat: 'Quiz', min: 5, q: '10', how: 'Les mêmes questions pour tous, sur Haïti et la culture générale, avec bonus de rapidité.',
    rules: ['Une question, quatre réponses : choisis avant la fin du chrono.', 'Bonne réponse : 100 points, plus jusqu\'à 50 points de bonus selon ta rapidité.', 'Le meilleur total gagne ; à égalité, le plus rapide l\'emporte.'] },
  othello: { cat: 'Stratégie', min: 10, q: '∞', how: 'Encadre les pions adverses pour les retourner. Le plus de pions gagne.',
    rules: ['Pose un pion qui encadre au moins une ligne de pions adverses : ils prennent ta couleur.', 'Si tu n\'as aucun coup, tu passes ; quand personne ne peut jouer, la manche s\'arrête.', 'Celui qui a le plus de pions gagne la manche.'] },
  memory: { cat: 'Réflexion', min: 5, q: '∞', how: 'Trouve les paires : retourne deux cartes, une paire te fait rejouer.',
    rules: ['À ton tour, retourne deux cartes.', 'Une paire ? Tu la gardes et tu rejoues. Sinon les cartes se referment : retiens bien où elles sont !', 'Quand toutes les paires sont trouvées, le plus de paires gagne la manche.'] },
});
export const CATS = ['Tous', ...new Set(Object.values(META).map(m => m.cat))];
const COLORS = ['#ff5a6e', '#2f7a57', '#c98a00', '#4a6fa5', '#a0527a', '#3a8f8a', '#8a6d3b', '#6b5ca5'];
export const colorOf = id => COLORS[[...String(id)].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];
export const greet = () => { const h = new Date().getHours(); return h < 12 ? 'Bonjour' : h < 18 ? 'Bon après-midi' : 'Bonsoir'; };
// recherche : sans majuscules, sans accents, sans @ (« woch » trouve « Wòch », « nadege » trouve « Nadège »)
export const fold = v => String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/^@/, '').replace(/\s+/g, ' ').trim();
export const normId = v => { v = String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (v.startsWith('ND')) v = v.slice(2); return v.length === 5 ? 'ND-' + v : null; };
export const setUrl = q => { try { history.replaceState(null, '', location.pathname + (q || '')); } catch { /* ignore */ } };

// Dégradés des cartes de jeu, façon application de rencontre.
export const ART = {
  photo: ['#0ea5e9', '#6366f1'], flirt: ['#e11d48', '#f97316'], avhot: ['#be123c', '#7c3aed'], wyrhot: ['#db2777', '#f43f5e'],
  wyl: ['#ff6a88', '#ff99ac'], flag: ['#e53935', '#43a047'], tot: ['#2563eb', '#ec4899'], mash: ['#f59e0b', '#ef4444'], guessnum: ['#10b981', '#3b82f6'], f54321: ['#a855f7', '#f472b6'],
  q25: ['#7f5af0', '#ff4f6d'], tttx: ['#2563eb', '#06b6d4'], domino: ['#166534', '#ca8a04'],
  rpsx: ['#0f766e', '#22d3ee'], dames: ['#7c2d12', '#ea580c'], quiz: ['#1d4ed8', '#dc2626'], othello: ['#14532d', '#4ade80'], memory: ['#7c3aed', '#f59e0b'],
  fid: ['#ff416c', '#ff4b2b'], know: ['#f857a6', '#ff5858'], q36: ['#f7971e', '#ffd200'], truth: ['#11998e', '#38ef7d'],
  never: ['#8e2de2', '#f15f79'], sync: ['#ff5a6e', '#ff8a5b'], who: ['#2193b0', '#6dd5ed'], blind: ['#cc2b5e', '#753a88'],
  askme: ['#6d5dfc', '#c084fc'], ttt: ['#4f46e5', '#ec4899'], c4: ['#e11d48', '#f59e0b'], hang: ['#db2777', '#9333ea'], rps: ['#059669', '#0ea5e9'], compli: ['#ee9ca7', '#f6a35b'], emoji: ['#56ab2f', '#a8e063'], riddle: ['#4568dc', '#b06ab3'],
};
export const artOf = id => `linear-gradient(150deg, ${(ART[id] || ART.sync)[0]}, ${(ART[id] || ART.sync)[1]})`;

export function Avatar({ id, name, size }) {
  return <span className={'av' + (size ? ' ' + size : '')} style={{ background: colorOf(id) }} aria-hidden="true">{(name || '?').trim().charAt(0).toUpperCase()}</span>;
}

/* ---------- messages flottants ---------- */
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }) {
  const [list, setList] = useState([]);
  const push = useCallback((text, ok = true) => {
    const id = Math.random();
    setList(l => [...l, { id, text, ok }]);
    setTimeout(() => setList(l => l.filter(t => t.id !== id)), 3000);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status">{list.map(t => <div key={t.id} className={'toast' + (t.ok ? '' : ' bad')}>{t.text}</div>)}</div>
    </ToastCtx.Provider>
  );
}

/* ---------- pluie de cœurs ---------- */
let fire = () => {};
export const burst = n => fire(n);
export function Hearts() {
  const ref = useRef(null);
  useEffect(() => {
    const cv = ref.current, cx = cv.getContext('2d');
    let P = [], run = false;
    const size = () => { const d = devicePixelRatio || 1; cv.width = cv.clientWidth * d; cv.height = cv.clientHeight * d; cx.setTransform(d, 0, 0, d, 0, 0); };
    const ro = new ResizeObserver(size); ro.observe(cv);
    const tick = () => {
      cx.clearRect(0, 0, cv.clientWidth, cv.clientHeight); P = P.filter(p => p.l > 0);
      for (const p of P) {
        p.x += p.vx; p.y += p.vy; p.vy += .25; p.l -= .013;
        cx.save(); cx.globalAlpha = Math.max(p.l, 0); cx.fillStyle = p.c; cx.translate(p.x, p.y); cx.scale(p.s / 16, p.s / 16);
        cx.beginPath(); cx.moveTo(0, 4); cx.bezierCurveTo(-8, -4, -6, -11, 0, -6); cx.bezierCurveTo(6, -11, 8, -4, 0, 4); cx.fill(); cx.restore();
      }
      if (P.length) requestAnimationFrame(tick); else run = false;
    };
    fire = (n = 30) => {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const W = cv.clientWidth, H = cv.clientHeight;
      for (let i = 0; i < n; i++) P.push({ x: W / 2 + (Math.random() - .5) * W * .5, y: H * .6, vx: (Math.random() - .5) * 6, vy: -(Math.random() * 8 + 5), s: Math.random() * 12 + 10, l: 1, c: ['#ff5a6e', '#ff8a5b', '#ffd56b', '#f857a6'][i % 4] });
      if (!run) { run = true; requestAnimationFrame(tick); }
    };
    return () => { ro.disconnect(); fire = () => {}; };
  }, []);
  return <canvas ref={ref} className="fx" aria-hidden="true" />;
}

/* ---------- icônes ---------- */
const I = p => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p} />;
export const Icon = {
  flame: () => <I><path d="M12 22c4.4 0 7-2.9 7-6.6 0-3.8-2.6-6.2-4.5-8.9-.5 2.2-1.6 3.6-3 4.4C11.5 7.4 10 4.6 8 2c-.3 3.8-3 6.4-3 10.6C5 18.6 7.6 22 12 22z" /></I>,
  chat: () => <I><path d="M21 12a8 8 0 0 1-11.5 7.2L4 21l1.8-5.3A8 8 0 1 1 21 12z" /></I>,
  user: () => <I><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></I>,
  chart: () => <I><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></I>,
  back: () => <I><path d="M15 5l-7 7 7 7" /></I>,
  x: () => <I><path d="M6 6l12 12M18 6L6 18" /></I>,
  play: () => <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" /></svg>,
  heart: () => <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 21s-7.5-4.6-9.6-9.3C.9 8.2 3 4.5 6.6 4.5c2.1 0 3.6 1.2 4.4 2.6.8-1.4 2.3-2.6 4.4-2.6 3.6 0 5.7 3.7 4.2 7.2C19.5 16.4 12 21 12 21z" /></svg>,
  prev: () => <I><path d="M9 14l-5-5 5-5" /><path d="M4 9h11a5 5 0 0 1 0 10h-3" /></I>,
  chev: () => <I><path d="M9 5l7 7-7 7" /></I>,
  smile: () => <I><circle cx="12" cy="12" r="9" /><path d="M8.5 14.5s1.3 2 3.5 2 3.5-2 3.5-2" /><path d="M9 9.5h.01M15 9.5h.01" /></I>,
  star: () => <I><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" /></I>,
  dice: () => <I><rect x="4" y="4" width="16" height="16" rx="4" /><path d="M9 9h.01M15 9h.01M12 12h.01M9 15h.01M15 15h.01" /></I>,
  trophy: () => <I><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z" /><path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4" /></I>,
  plus: () => <I><path d="M12 5v14M5 12h14" /></I>,
  wallet: () => <I><path d="M3 7a2 2 0 0 1 2-2h13v4" /><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M16 13.5h2" /></I>,
  card: () => <I><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20M6 15h4" /></I>,
  gear: () => <I><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-2.7-1.1l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.6 1.6 0 0 0 3.5 14H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.1-2.7l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.6 1.6 0 0 0 9.7 3.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 2.7 1.1l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0 1.1 2.7H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1.3z" /></I>,
  swords: () => <I><path d="M14.5 17.5L3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2M9.5 6.5L13 3h3v3l-3.5 3.5M5 14l-2 2 4 4 2-2" /></I>,
  medal: () => <I><circle cx="12" cy="15" r="6" /><path d="M8.5 10L6 3h4l2 5 2-5h4l-2.5 7" /></I>,
  menu: () => <I><path d="M4 6h16M4 12h16M4 18h16" /></I>,
  bell: () => <I><path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8" /><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0" /></I>,
  send: () => <I><path d="M22 2L11 13" /><path d="M22 2l-7 20-4-9-9-4 20-7z" /></I>,
  home: () => <I><path d="M3 11l9-7 9 7" /><path d="M5 10v10h14V10" /><path d="M10 20v-6h4v6" /></I>,
  grid: () => <I><rect x="3" y="3" width="7" height="7" rx="2" /><rect x="14" y="3" width="7" height="7" rx="2" /><rect x="3" y="14" width="7" height="7" rx="2" /><rect x="14" y="14" width="7" height="7" rx="2" /></I>,
  logout: () => <I><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" /><path d="M10 17l-5-5 5-5" /><path d="M5 12h11" /></I>,
  clock: () => <I><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></I>,
  users: () => <I><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c1-3.5 3.6-5.5 6.5-5.5s5.5 2 6.5 5.5" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7" /><path d="M18.5 14.8c1.6.8 2.6 2.6 3 5.2" /></I>,
  list: () => <I><path d="M9 6h11M9 12h11M9 18h11" /><circle cx="4.5" cy="6" r="1" /><circle cx="4.5" cy="12" r="1" /><circle cx="4.5" cy="18" r="1" /></I>,
  search: () => <I><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></I>,
  check: () => <I><path d="M5 12l5 5 9-10" /></I>,
  book: () => <I><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z" /><path d="M4 19V5" /><path d="M9 7h6M9 11h6" /></I>,
  link: () => <I><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></I>,
  camera: () => <I><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></I>,
  bulb: () => <I><path d="M9 18h6M10 21h4" /><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z" /></I>,
  music: () => <I><path d="M9 18V5l11-2v13" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="17.5" cy="16" r="2.5" /></I>,
  spark: () => <I><path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z" /></I>,
  trash: () => <I><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></I>,
  flag: () => <I><path d="M5 21V4h11l-2 4 2 4H5" /></I>,
  shield: () => <I><path d="M12 3l8 3v6c0 4.5-3.3 8.3-8 9-4.7-.7-8-4.5-8-9V6z" /><path d="M9 12l2 2 4-4" /></I>,
};

/* ---------- pagination ---------- */
export function usePages(list, size) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(list.length / size));
  const p = Math.min(page, pages - 1);
  return { items: list.slice(p * size, p * size + size), page: p, pages, setPage, total: list.length, size };
}
// Précédent / Suivant : reste sur la liste (remonte en haut de la carte, pas de la page) ; « compact » = version courte au-dessus de la liste
export function Pager({ page, pages, setPage, total, size, label = 'éléments', compact }) {
  const ref = useRef(null);
  if (pages <= 1) return null;
  const go = n => {
    setPage(Math.max(0, Math.min(pages - 1, n)));
    const box = ref.current?.closest('section, .card');
    if (box) { const top = box.getBoundingClientRect().top + window.scrollY - 76; if (window.scrollY > top) window.scrollTo({ top, behavior: 'smooth' }); }
    else window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const from = page * (size || 0) + 1, to = Math.min(total || 0, (page + 1) * (size || 0));
  const info = total ? `${from}–${to} sur ${total}` : `Page ${page + 1} sur ${pages}`;
  return (
    <nav ref={ref} className={'pager' + (compact ? ' compact' : '')} aria-label={'Pages de ' + label}>
      {!compact && pages > 2 && <button className="btn ghost sm pg-edge" disabled={page === 0} onClick={() => go(0)} aria-label="Première page">«</button>}
      <button className="btn ghost sm" disabled={page === 0} onClick={() => go(page - 1)} aria-label="Page précédente"><Icon.back /><span className="pg-t">Précédent</span></button>
      <span className="pg-info" aria-live="polite">{info}{total && !compact ? <small> · page {page + 1}/{pages}</small> : null}</span>
      <button className="btn ghost sm" disabled={page >= pages - 1} onClick={() => go(page + 1)} aria-label="Page suivante"><span className="pg-t">Suivant</span><Icon.chev /></button>
      {!compact && pages > 2 && <button className="btn ghost sm pg-edge" disabled={page >= pages - 1} onClick={() => go(pages - 1)} aria-label="Dernière page">»</button>}
    </nav>
  );
}

/* ---------- copier un texte ---------- */
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const t = document.createElement('textarea'); t.value = text; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0';
    document.body.appendChild(t); t.select(); let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; } t.remove(); return ok;
  }
}

/* ---------- icône d'un jeu (à la place des lettres) ---------- */
const CAT_ICON = { Devinette: 'chat', Tendance: 'spark', Confiance: 'shield', Connaissance: 'users', Intime: 'heart', Soirée: 'flame', Complicité: 'heart', Souvenirs: 'music', Tendresse: 'heart', Texto: 'chat', Réflexion: 'bulb', Photo: 'camera', 'Coquin 18+': 'flame', 'À tour de rôle': 'spark', Classiques: 'grid' };
const MODE_ICON = { tttx: 'grid', domino: 'swords', rpsx: 'flame', dames: 'grid', quiz: 'bulb', othello: 'grid', memory: 'star' };
export function GameIcon({ mode, className }) {
  const Ic = Icon[MODE_ICON[mode] || CAT_ICON[META[mode]?.cat] || 'heart'] || Icon.heart;
  return <span className={'game-ic ' + (className || '')} aria-hidden="true"><Ic /></span>;
}

/* Symbole Nous Deux : deux triangles de jeu qui se rejoignent (deux joueurs, une connexion, du mouvement). */
export function LogoMark({ title }) {
  return (
    <svg viewBox="0 0 64 64" role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <rect width="64" height="64" rx="16" fill="#0e1120" />
      <path d="M13 18 L33 32 L13 46 Z" fill="#6366f1" stroke="#6366f1" strokeWidth="4" strokeLinejoin="round" />
      <path d="M25 18 L45 32 L25 46 Z" fill="#22d3ee" stroke="#22d3ee" strokeWidth="4" strokeLinejoin="round" />
      <path d="M25 26.4 L33 32 L25 37.6 Z" fill="#fff" stroke="#fff" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

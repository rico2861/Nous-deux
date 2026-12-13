/* Cerveau Nous Deux : moteur d'analyse intégré à la plateforme, sans service extérieur.
   Il raisonne uniquement sur les données réelles (déclarations, parties, résultats, avis, signalements),
   choisit ce qui est pertinent par des règles explicites, puis rédige en français.
   Principes : chaque phrase s'appuie sur un chiffre ou une déclaration ; « déclaré » et « observé » sont distingués ;
   si les données manquent, il le dit ; jamais de diagnostic, de déduction sensible ni de technique de manipulation. */
import { MODE, MODES, isAdult, itemOf, labelOf, compute, titleFor, range } from '../shared/content.js';
import { profileQ, SECTIONS, GAME_CAT, REPORT_REASONS, PROFILE_Q } from '../shared/profile.js';

const DAY = 86400000;
const day = t => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const pc = x => Math.round(100 * x) + ' %';
const low = s => String(s || '').charAt(0).toLowerCase() + String(s || '').slice(1);
const plural = (n, w, ws = w + 's') => `${n} ${n > 1 ? ws : w}`;
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const title = id => MODE[id]?.t || id;
const list = a => (a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' et ' + a[a.length - 1]);
// rubriques à la troisième personne
const SEC3 = { gouts: 'Goûts et loisirs', passions: 'Centres d\'intérêt et passions', valeurs: 'Vision de la vie et valeurs', reves: 'Rêves et ambitions', relation: 'Ce qu\'elle/il recherche', communication: 'Communication', jeu: 'Façon de jouer' };
const ago = t => { const d = Math.floor((Date.now() - t) / DAY); return d <= 0 ? 'aujourd\'hui' : d === 1 ? 'hier' : `il y a ${d} jours`; };

/* ======================= Joueur : lecture du dossier ======================= */
function facts(d) {
  const fem = d.user.gender === 'femme', e = fem ? 'e' : '';
  const A = {}; for (const [k, a] of Object.entries(d.profile.answers || {})) if (a && a.value != null && String(a.value).trim()) A[k] = { v: String(a.value).trim(), at: a.at };
  const b = d.behavior || {};
  const modes = (b.byMode || []).filter(x => MODE[x.mode]);
  const cats = {}; for (const x of modes) { const c = GAME_CAT[x.mode] || 'Autre'; cats[c] = (cats[c] || 0) + x.n; }
  const totalGames = modes.reduce((s, x) => s + x.n, 0);
  const topCat = Object.entries(cats).sort((a, b2) => b2[1] - a[1])[0];
  const liked = (b.feedback || []).filter(f => f.liked), disliked = (b.feedback || []).filter(f => !f.liked);
  const declared = Object.keys(A).length;
  // confiance : il faut à la fois des déclarations et des parties observées
  const st = b.started || 0;
  const confidence = declared >= 6 && st >= 8 ? 'élevée' : declared >= 3 || st >= 3 ? 'moyenne' : 'faible';
  return { A, b, e, fem, modes, cats, totalGames, topCat, liked, disliked, declared, confidence, res: d.results?.total || { win: 0, loss: 0, draw: 0 } };
}

// une déclaration, dite naturellement
function said(k, v, e) {
  const l = low(v);
  switch (k) {
    case 'defis': return v === 'Les deux' ? 'aime autant les défis intellectuels que les défis spontanés' : `préfère les défis ${l}`;
    case 'conversation': return v === 'Profondes' ? 'préfère les discussions profondes' : v === 'Légères' ? 'apprécie les conversations légères' : 'alterne conversations légères et profondes selon le moment';
    case 'humour': return v === 'Je ris de tout' ? 'dit rire de tout' : `a un humour plutôt ${l}`;
    case 'attention': return `est surtout touché${e} par ${l === 'du temps ensemble' ? 'le temps passé ensemble' : l}`;
    case 'rdv': return `imagine son rendez-vous idéal ainsi : ${l}`;
    case 'recherche': return `cherche surtout ${l.replace(/^à /, 'à ')}`;
    case 'musique': return v === 'Un peu de tout' ? 'écoute un peu de tout' : `écoute surtout du ${v}`;
    case 'weekend': return `voit son week-end parfait ainsi : ${l}`;
    case 'passion': return `a pour passion du moment « ${v} »`;
    case 'decouvrir': return `aimerait découvrir « ${v} »`;
    case 'bonheur': return `associe le bonheur à ${l}`;
    case 'valeur': return `place ${l} au-dessus de tout`;
    case 'reve': return `rêve de vivre un jour : « ${v} »`;
    case 'objectif': return `a pour objectif principal cette année : ${l}`;
    case 'duree': return `préfère des parties de ${l}`;
    default: return `a répondu « ${v} » à « ${profileQ(k)?.q || k} »`;
  }
}

/* Portrait : ce qu'elle a déclaré (par rubrique), ce qu'on observe dans ses parties, ce qui a changé, ce qui reste inconnu */
export function portrait(d) {
  const F = facts(d), name = d.user.prenom, out = [];
  const first = F.b.first ? day(F.b.first) : null;
  out.push(`Portrait de ${name}`);
  out.push(`Période couverte : ${first ? `depuis le ${first}` : `inscription le ${day(d.user.since)}, aucune partie encore`} · ${plural(F.declared, 'réponse déclarée', 'réponses déclarées')} sur ${PROFILE_Q.length} · ${plural(F.b.started || 0, 'partie commencée', 'parties commencées')} · confiance ${F.confidence}.`);

  out.push('', 'Ce qu\'elle/il a déclaré'.replace('elle/il', F.fem ? 'elle' : d.user.gender === 'homme' ? 'il' : 'elle ou il'));
  if (!F.declared) out.push(`• Rien pour l'instant : ${name} n'a répondu à aucune question du profil.`);
  const ell = F.fem ? 'elle' : d.user.gender === 'homme' ? 'il' : 'elle ou il';
  for (const sec of Object.keys(SECTIONS)) {
    const keys = PROFILE_Q.filter(x => x.section === sec && F.A[x.key]).map(x => x.key);
    if (keys.length) out.push(`• ${SEC3[sec].replace('elle/il', ell)} : ${name} ${list(keys.map(k => said(k, F.A[k].v, F.e)))}.`);
  }

  out.push('', 'Observé dans ses parties');
  if (!F.b.started) out.push(`• Pas encore de partie commencée : impossible de décrire sa façon de jouer.`);
  else {
    const rate = F.b.started ? F.b.completed / F.b.started : 0;
    out.push(`• ${plural(F.b.started, 'partie commencée', 'parties commencées')}, ${F.b.completed} terminée${F.b.completed > 1 ? 's' : ''} (${pc(rate)})${F.b.abandoned ? `, ${F.b.abandoned} abandonnée${F.b.abandoned > 1 ? 's' : ''}` : ''}, avec ${plural(F.b.partners || 0, 'partenaire différent', 'partenaires différents')}, sur ${plural(F.b.days || 0, 'jour', 'jours')} d'activité.`);
    if (F.modes.length) out.push(`• Jeux les plus joués : ${list(F.modes.slice(0, 3).map(x => `${title(x.mode)} (${x.n})`))}.`);
    if (F.topCat && F.totalGames >= 5 && F.topCat[1] / F.totalGames >= 0.4) out.push(`• Penchant observé pour les jeux « ${F.topCat[0]} » (${pc(F.topCat[1] / F.totalGames)} de ses parties).`);
    if (F.res.win + F.res.loss > 0) out.push(`• Résultats : ${plural(F.res.win, 'victoire')}, ${plural(F.res.loss, 'défaite')}${F.res.draw ? `, ${plural(F.res.draw, 'égalité')}` : ''}${F.res.win + F.res.loss >= 5 ? (F.res.win > F.res.loss * 1.5 ? ` : plutôt ${F.fem ? 'compétitive' : 'compétitif'} et efficace.` : F.res.loss > F.res.win * 1.5 ? ' : joue pour le plaisir plus que pour gagner.' : ' : équilibré.') : '.'}`);
    if (F.liked.length || F.disliked.length) out.push(`• Avis donnés : ${F.liked.length} positif${F.liked.length > 1 ? 's' : ''}${F.liked.length ? ` (${list([...new Set(F.liked.map(f => title(f.mode)))].slice(0, 3))})` : ''}, ${F.disliked.length} négatif${F.disliked.length > 1 ? 's' : ''}${F.disliked.length ? ` (${list([...new Set(F.disliked.map(f => title(f.mode)))].slice(0, 3))})` : ''}.`);
    if (F.b.last) out.push(`• Dernière activité : ${ago(F.b.last)}${F.b.d7 ? ` · ${plural(F.b.d7, 'partie')} ces 7 derniers jours` : ''}.`);
  }

  // vrais changements seulement (une réponse modifiée ou retirée) ; les premières réponses sont résumées en une ligne
  const H = d.profile.history || [], recent = H.filter(h => Date.now() - h.at < 30 * DAY);
  const changed = [], added = new Set(), seen = new Set();
  for (const h of recent) {
    if (seen.has(h.key)) continue; seen.add(h.key);
    const prev = H.find(x => x.key === h.key && x.at < h.at && x.value !== h.value);
    if (prev) changed.push(`• ${profileQ(h.key)?.q || h.key} : avant « ${prev.value ?? 'pas de réponse'} », maintenant « ${h.value ?? 'retirée'} » (${day(h.at)}).`);
    else if (h.value == null) changed.push(`• ${profileQ(h.key)?.q || h.key} : réponse retirée (${day(h.at)}).`);
    else added.add(h.key);
  }
  if (changed.length || added.size) {
    out.push('', 'Ce qui a changé ces 30 derniers jours');
    changed.forEach(x => out.push(x));
    if (added.size) out.push(`• ${plural(added.size, 'nouvelle réponse', 'nouvelles réponses')} partagée${added.size > 1 ? 's' : ''} pour la première fois.`);
  }

  const unknown = Object.keys(SECTIONS).filter(s => !PROFILE_Q.some(x => x.section === s && F.A[x.key])).map(s => low(SEC3[s].replace('elle/il', ell)));
  if (unknown.length) out.push('', `Encore inconnu : ${list(unknown)}. Rien n'est supposé sur ces sujets.`);
  return out.join('\n');
}

/* ======================= Connexion authentique ======================= */
const VALUE_TIP = { 'L\'honnêteté': 'parle franchement, sans jouer un rôle', 'La loyauté': 'tiens tes promesses, même les plus petites', 'La générosité': 'partage et propose sans attendre de retour', 'Le respect': 'respecte son rythme et ses limites, demande avant de proposer', 'L\'humour': 'n\'aie pas peur de rire et de te moquer gentiment de toi-même' };
const ATTENTION_TIP = { 'Un mot doux': 'un message sincère et précis (ce que tu as aimé dans votre dernière partie)', 'Un cadeau surprise': 'une petite surprise liée à ce qu\'elle/il aime, sans rien de coûteux', 'Du temps ensemble': 'un vrai moment à deux, sans téléphone, même court', 'Un service rendu': 'un coup de main concret sur quelque chose qui compte pour elle/lui', 'Un câlin': 'de la tendresse, quand la relation et l\'autre s\'y prêtent' };
const RDV_IDEA = { 'Un dîner tranquille': 'un dîner simple dans un endroit calme, où l\'on peut parler', 'Une aventure': 'une sortie qui sort de l\'ordinaire : randonnée, excursion, nouvelle activité', 'Une soirée à la maison': 'une soirée cocooning : repas fait maison et une partie de Nous deux', 'Une sortie avec de la musique': 'un concert, une soirée dansante ou un bar avec de la musique live' };
const WEEKEND_IDEA = { Plage: 'une journée à la plage, ou un coucher de soleil au bord de l\'eau', Fête: 'une soirée entre amis ou une fête', 'Repos à la maison': 'un dimanche tranquille : film, cuisine, jeux', Sport: 'une activité sportive à deux, sans esprit de compétition', Famille: 'un moment simple, sans pression, qui respecte la place de sa famille', Voyage: 'une petite escapade, même d\'une journée' };
const MUSIC_Q = m => (m === 'Un peu de tout' ? 'Quel morceau tu écoutes en boucle en ce moment ?' : `Quel morceau de ${m} tu écoutes en boucle en ce moment ?`);
function gamesFor(F) {
  const g = [];
  const add = (id, why) => { if (MODE[id] && !isAdult(id) && !g.some(x => x.id === id)) g.push({ id, why }); };
  const c = F.A.conversation?.v, h = F.A.humour?.v, df = F.A.defis?.v, at = F.A.attention?.v, du = F.A.duree?.v;
  if (c === 'Profondes') { add('q36', 'déclaré : préfère les discussions profondes'); add('askme', 'déclaré : préfère les discussions profondes'); }
  if (c === 'Légères') { add('tot', 'déclaré : aime les conversations légères'); add('who', 'déclaré : aime les conversations légères'); }
  if (h === 'Absurde') add('emoji', 'déclaré : humour absurde');
  if (h === 'Taquin') add('never', 'déclaré : humour taquin');
  if (h === 'Pince-sans-rire') add('riddle', 'déclaré : humour pince-sans-rire');
  if (df === 'Intellectuels' || df === 'Les deux') { add('riddle', 'déclaré : aime les défis intellectuels'); add('c4', 'déclaré : aime les défis intellectuels'); }
  if (df === 'Spontanés' || df === 'Les deux') { add('truth', 'déclaré : aime les défis spontanés'); add('rps', 'déclaré : aime les défis spontanés'); }
  if (at === 'Un mot doux') add('compli', 'déclaré : sensible aux mots doux');
  if (F.A.rdv) add('mash', `déclaré : rendez-vous idéal, ${low(F.A.rdv.v)}`);
  else if (at === 'Du temps ensemble') add('mash', 'déclaré : aime le temps passé ensemble');
  if (du === '2 à 3 minutes') { add('rps', 'déclaré : aime les parties courtes'); add('tot', 'déclaré : aime les parties courtes'); }
  // observé : une catégorie qu'elle/il joue beaucoup, un jeu de cette catégorie pas encore essayé
  if (F.topCat && F.totalGames >= 3) {
    const tried = new Set(F.modes.map(x => x.mode));
    const next = MODES.find(m => GAME_CAT[m.id] === F.topCat[0] && !tried.has(m.id) && !isAdult(m.id));
    if (next) add(next.id, `observé : joue souvent aux jeux « ${F.topCat[0]} » et n'a jamais essayé celui-ci`);
  }
  for (const f of F.liked) add(f.mode, `observé : a aimé ${title(f.mode)}`);
  if (g.length < 2) { add('askme', 'pour découvrir ses goûts sans pression'); add('tot', 'pour découvrir ses goûts sans pression'); }
  return g.slice(0, 4);
}

export function connect(d) {
  const F = facts(d), name = d.user.prenom, out = [], A = F.A, ell = F.fem ? 'elle' : d.user.gender === 'homme' ? 'il' : 'elle ou il', lui = F.fem ? 'elle' : 'lui';
  const tip = s => s.replace(/elle\/il/g, ell).replace(/elle\/lui/g, lui);
  out.push(`Créer une connexion authentique avec ${name}`);
  out.push(`Basé sur ${plural(F.declared, 'déclaration')} et ${plural(F.b.started || 0, 'partie')} · confiance ${F.confidence}.`);

  const topics = [];
  if (A.passion) topics.push(`sa passion du moment, « ${A.passion.v} » (déclaré)`);
  if (A.reve) topics.push(`ce qu'${ell} rêve de vivre : « ${A.reve.v} » (déclaré)`);
  if (A.decouvrir) topics.push(`ce qu'${ell} aimerait découvrir, « ${A.decouvrir.v} » : vous pourriez l'apprendre ensemble (déclaré)`);
  if (A.objectif) topics.push(`son objectif de l'année, ${low(A.objectif.v)} : demande-${lui} où ${ell} en est (déclaré)`);
  if (A.musique) topics.push(`la musique (${A.musique.v === 'Un peu de tout' ? 'un peu de tout' : A.musique.v}) (déclaré)`);
  if (A.weekend) topics.push(`les week-ends (${low(A.weekend.v)}) (déclaré)`);
  out.push('', 'Sujets de conversation');
  if (topics.length) topics.forEach(t => out.push(`• ${t.charAt(0).toUpperCase() + t.slice(1)}`)); else out.push(`• Inconnu pour l'instant : ${name} n'a pas encore partagé ses goûts. Commence par des questions ouvertes et écoute ce qui l'anime.`);

  const qs = [];
  if (A.passion) qs.push(`« Qu'est-ce qui t'a donné envie de te lancer dans ${A.passion.v} ? »`);
  if (A.reve) qs.push(`« Qu'est-ce qui te fait rêver dans "${A.reve.v}" ? »`);
  if (A.musique) qs.push(`« ${MUSIC_Q(A.musique.v)} »`);
  if (A.bonheur) qs.push(`« Tu as dit que le bonheur, c'est ${low(A.bonheur.v)} : c'est quoi, un jour parfait pour toi ? »`);
  if (A.decouvrir) qs.push(`« Pourquoi "${A.decouvrir.v}" t'attire autant ? »`);
  if (qs.length < 3) qs.push('« Qu\'est-ce qui t\'a fait sourire cette semaine ? »', '« Si tu avais une journée entièrement libre demain, tu ferais quoi ? »');
  out.push('', 'Questions intéressantes à lui poser');
  qs.slice(0, 4).forEach(x => out.push(`• ${x}`));

  out.push('', 'Jeux Nous Deux à lui proposer');
  gamesFor(F).forEach(x => out.push(`• ${title(x.id)} (${x.why})`));

  const acts = [];
  if (A.rdv) acts.push(`${RDV_IDEA[A.rdv.v] || low(A.rdv.v)} (déclaré : rendez-vous idéal)`);
  if (A.weekend) acts.push(`${WEEKEND_IDEA[A.weekend.v] || low(A.weekend.v)} (déclaré : week-end parfait)`);
  if (A.attention) acts.push(`${tip(ATTENTION_TIP[A.attention.v] || low(A.attention.v))} (déclaré : l'attention qui lui fait plaisir)`);
  out.push('', 'Activités et idées de rendez-vous');
  if (acts.length) acts.forEach(x => out.push(`• ${x.charAt(0).toUpperCase() + x.slice(1)}`)); else out.push('• Inconnu pour l\'instant : propose plutôt une partie de « Date night M.A.S.H. », qui fait émerger ses envies de sortie.');

  if (A.valeur || A.conversation || A.humour) {
    out.push('', 'Dans ta façon d\'être');
    if (A.valeur) out.push(`• Elle/il place ${low(A.valeur.v)} au-dessus de tout : ${VALUE_TIP[A.valeur.v] || 'montre-toi cohérent avec cette valeur'}.`.replace('Elle/il', ell.charAt(0).toUpperCase() + ell.slice(1)));
    if (A.conversation) out.push(`• ${A.conversation.v === 'Profondes' ? 'Va au-delà des banalités : pose des questions qui demandent de vraies réponses.' : A.conversation.v === 'Légères' ? 'Reste léger et joueur au début ; la profondeur viendra si elle/il en a envie.' : 'Adapte-toi : léger au début, plus profond quand elle/il s\'ouvre.'}`.replace(/elle\/il/g, ell));
    if (A.humour) out.push(`• Son humour est ${low(A.humour.v)} : ${A.humour.v === 'Taquin' ? 'une petite taquinerie bienveillante passe bien' : A.humour.v === 'Absurde' ? 'les idées farfelues et les jeux de mots la/le font rire' : A.humour.v === 'Pince-sans-rire' ? 'l\'ironie douce et le second degré sont bienvenus' : 'n\'hésite pas à partager ce qui te fait rire'}.`.replace('la/le', F.fem ? 'la' : 'le'));
  }

  const hook = A.passion ? `J'ai vu que tu es passionné${F.e} par ${A.passion.v}, ça m'intrigue : tu me racontes comment tu as commencé ?`
    : A.musique && A.musique.v !== 'Un peu de tout' ? `Toi aussi tu écoutes du ${A.musique.v} ? Tu me fais découvrir un morceau que tu adores ?`
      : A.weekend ? `Ton week-end parfait, c'est ${low(A.weekend.v)} ? Raconte-moi le meilleur que tu aies passé.` : null;
  const fav = F.modes[0] ? title(F.modes[0].mode) : null;
  out.push('', 'Messages pour engager la conversation');
  if (hook) out.push(`• « ${hook} »`);
  if (fav) out.push(`• « ${F.fem ? 'Partante' : 'Partant'} pour une partie de “${fav}” ? Je te préviens, je suis en forme ! »`);
  out.push(`• « Salut ${name} ! J'ai trouvé un jeu sur Nous deux qui pourrait te plaire, on essaie ? »`);

  out.push('', 'À garder en tête : sois sincère, laisse-lui le temps de répondre et respecte son rythme. Ces idées s\'appuient sur ce que la personne a choisi de partager ; elles ne servent jamais à la manipuler, à exploiter une émotion ou à créer une dépendance.');
  return out.join('\n');
}

/* ======================= Recommandations produit (règles explicites) ======================= */
export function recommendations(snap, mod) {
  const recs = [];
  const g30 = snap.jeux_30j || [], total30 = g30.reduce((s, g) => s + g.parties, 0);
  if (mod?.signalements_ouverts) recs.push({ p: 0, prio: 'haute', constat: `${plural(mod.signalements_ouverts, 'signalement ouvert', 'signalements ouverts')}.`, donnees: 'Modération', confiance: 'élevée', action: 'Les examiner dans Modération (avertir, bannir ou classer).', impact: 'Sécurité et confiance des joueurs.', difficulte: 'faible' });
  const errs = g30.reduce((s, g) => s + (g.erreurs || 0), 0);
  if (errs) recs.push({ p: 1, prio: 'haute', constat: `${plural(errs, 'erreur serveur', 'erreurs serveur')} sur 30 jours.`, donnees: 'Santé du système', confiance: 'élevée', action: 'Ouvrir « Dernières erreurs » dans Santé du système et corriger la plus fréquente.', impact: 'Moins de parties interrompues.', difficulte: 'moyenne' });
  for (const g of g30.filter(g => g.commencees >= 5 && g.abandonnees / g.commencees >= 0.4).sort((a, b) => b.abandonnees / b.commencees - a.abandonnees / a.commencees).slice(0, 2))
    recs.push({ p: 2, prio: 'haute', constat: `${g.jeu} : ${pc(g.abandonnees / g.commencees)} des parties commencées sont abandonnées.`, donnees: `${g.abandonnees} sur ${g.commencees} (30 jours)`, confiance: g.commencees >= 20 ? 'élevée' : 'moyenne', action: `Raccourcir ${g.jeu} ou clarifier ses règles, puis comparer sur 2 semaines.`, impact: 'Plus de parties terminées.', difficulte: 'moyenne' });
  for (const g of g30.filter(g => g.avis !== 'aucun')) {
    const [l, n] = g.avis.split(' ')[0].split('/').map(Number);
    if (n >= 3 && l / n < 0.5) recs.push({ p: 3, prio: 'moyenne', constat: `${g.jeu} : seulement ${l} avis positifs sur ${n}.`, donnees: 'Avis après partie (30 jours)', confiance: n >= 10 ? 'élevée' : 'faible', action: `Lire les commentaires de ${g.jeu} et ajuster le contenu (Questions).`, impact: 'Meilleure satisfaction.', difficulte: 'faible' });
  }
  const healthy = g30.filter(g => g.sante != null && g.sante >= 70 && total30 && g.parties / total30 < 0.05);
  for (const g of healthy.slice(0, 1)) recs.push({ p: 4, prio: 'moyenne', constat: `${g.jeu} a un bon score de santé (${g.sante}/100) mais reste peu joué (${g.parties} parties).`, donnees: 'Score de santé et parties (30 jours)', confiance: 'moyenne', action: `Le mettre en avant : défi de la semaine ou recommandations de l'accueil.`, impact: 'Plus de diversité de jeux.', difficulte: 'faible' });
  const never = g30.filter(g => g.parties === 0 && !/18\+/.test(g.cat));
  if (never.length) recs.push({ p: 5, prio: 'basse', constat: `${plural(never.length, 'jeu jamais lancé', 'jeux jamais lancés')} en 30 jours${never.length > 4 ? ', notamment' : ' :'} ${list(never.slice(0, 4).map(g => g.jeu))}.`, donnees: 'Parties créées (30 jours)', confiance: total30 >= 30 ? 'moyenne' : 'faible', action: 'Les faire découvrir (accueil, défi de la semaine) avant de juger leur intérêt.', impact: 'Catalogue mieux utilisé.', difficulte: 'faible' });
  if (total30 < 10) recs.push({ p: 6, prio: 'haute', constat: `Activité faible : ${plural(total30, 'partie')} en 30 jours.`, donnees: 'Parties créées (30 jours)', confiance: 'élevée', action: 'Inviter de nouveaux joueurs et relancer ceux qui décrochent (Prévisions).', impact: 'Assez de données pour analyser.', difficulte: 'moyenne' });
  const rank = { haute: 0, moyenne: 1, basse: 2 };
  return recs.sort((a, b) => rank[a.prio] - rank[b.prio] || a.p - b.p);
}
const recText = (r, i) => `${i + 1}. ${r.constat}\n   Données : ${r.donnees} · Confiance : ${r.confiance}\n   Action : ${r.action} · Impact attendu : ${r.impact} · Difficulté : ${r.difficulte} · Priorité : ${r.prio}`;

/* ======================= Briefing (quotidien, hebdomadaire, mensuel) ======================= */
export function briefing(rep, snap, mod) {
  const T = rep.totals, per = rep.kind === 'daily' ? 'aujourd\'hui' : rep.kind === 'weekly' ? 'ces 7 derniers jours' : 'ces 30 derniers jours';
  const out = [];
  out.push(`${rep.kind === 'daily' ? 'Briefing du jour' : rep.kind === 'weekly' ? 'Rapport de la semaine' : 'Rapport du mois'} · ${rep.key}`);
  out.push('', 'Ce qui s\'est passé');
  if (!T.parties) out.push(`• Aucune partie ${per}. ${T.joueurs ? `${plural(T.joueurs, 'joueur actif', 'joueurs actifs')} malgré tout.` : 'Aucun joueur actif.'}`);
  else {
    out.push(`• ${plural(T.parties, 'partie créée', 'parties créées')} ${per}, ${T.terminees} terminée${T.terminees > 1 ? 's' : ''}${T.abandonnees ? `, ${T.abandonnees} abandonnée${T.abandonnees > 1 ? 's' : ''}` : ''}, ${plural(T.joueurs, 'joueur actif', 'joueurs actifs')}.`);
    if (rep.top.length) out.push(`• Jeux les plus joués : ${list(rep.top.slice(0, 3).map(x => `${x.title} (${x.n})`))}.`);
  }
  out.push('', 'Ce qui a changé');
  if (rep.rising.length) out.push(`• En hausse : ${list(rep.rising.map(x => `${x.title} (${x.prev} → ${x.n})`))}.`);
  if (rep.falling.length) out.push(`• En baisse : ${list(rep.falling.map(x => `${x.title} (${x.prev} → ${x.n})`))}.`);
  if (!rep.rising.length && !rep.falling.length) out.push('• Rien de notable par rapport à la période précédente.');
  out.push('', 'Points d\'attention');
  const att = [...(rep.alerts || []).map(a => a.text), ...(rep.errors ? [`${plural(rep.errors, 'erreur serveur', 'erreurs serveur')} ${per}.`] : []), ...(mod?.signalements_ouverts ? [`${plural(mod.signalements_ouverts, 'signalement en attente', 'signalements en attente')}.`] : [])];
  if (att.length) att.forEach(a => out.push(`• ${a}`)); else out.push('• Aucun problème détecté.');
  const recs = recommendations(snap, mod).slice(0, 3);
  out.push('', 'Actions prioritaires');
  if (recs.length) recs.forEach((r, i) => out.push(recText(r, i))); else out.push('Rien d\'urgent : continue d\'observer.');
  if (T.parties < 5) out.push('', 'Activité encore trop faible pour tirer des conclusions solides : ces constats sont indicatifs.');
  return out.join('\n');
}

/* ======================= Assistant : comprend la question, calcule, répond ======================= */
const INTENTS = [
  ['top', /plus jou|populair|\btop\b|prefer|aime le plus|marche le mieux|meilleur jeu/],
  ['least', /moins jou|ignor|delaiss|pas jou|personne ne|oubli/],
  ['abandon', /abandon|quitt|termin|fini|complet/],
  ['trend', /hausse|progress|monte|croiss|tendance|baisse|chute|evolu|recul/],
  ['users', /joueur|utilisateur|inscri|actif|en ligne|combien de (personnes|gens|comptes)|audience/],
  ['wins', /gagn|victoire|champion|meilleur joueur|classement|vainqueur/],
  ['mod', /signal|bloqu|moderat|harcel|sanction|\bbann|\bban\b|avertiss|securit/],
  ['health', /erreur|bug|panne|sante du|stable|plant|crash/],
  ['recs', /que faire|priorit|recommand|amelior|conseil|action|strateg|idee|mis en avant|mettre en avant/],
  ['cats', /categor|famille|type de jeu|genre/],
  ['missing', /manque|absent|ajouter|nouveau jeu|catalogue/],
  ['feedback', /avis|satisf|n'aime pas|aiment pas|feedback|note|commentaire/],
  ['summary', /resume|bilan|synthese|comment ca va|situation|apercu|etat general|briefing/],
];
export function answer(question, ctx) {
  const qn = norm(question), out = [], snap = ctx.snap, g7 = snap.jeux_7j || [], g30 = snap.jeux_30j || [], ov = snap.plateforme;
  const total7 = g7.reduce((s, g) => s + g.parties, 0), total30 = g30.reduce((s, g) => s + g.parties, 0);
  const conf = total30 >= 50 ? 'élevée' : total30 >= 15 ? 'moyenne' : 'faible';
  let hits = INTENTS.filter(([, re]) => re.test(qn)).map(([k]) => k);
  const games = MODES.filter(m => m.id !== 'open' && (qn.includes(norm(m.t)) || new RegExp(`\\b${m.id}\\b`).test(qn)));
  const players = Object.entries(ctx.players || {});
  if (!hits.length && !games.length && !players.length) hits = ['summary'];

  // raisonnement visible : ce qui a été compris
  const understood = [...hits.map(h => ({ top: 'les jeux les plus joués', least: 'les jeux délaissés', abandon: 'les abandons', trend: 'les tendances', users: 'les joueurs', wins: 'les victoires', mod: 'la modération', health: 'la santé technique', recs: 'les actions à mener', feedback: 'les avis', summary: 'un bilan général', cats: 'les catégories de jeux', missing: 'ce qui manque au catalogue' }[h])), ...games.map(g => `le jeu ${g.t}`), ...players.map(([p]) => `le joueur @${p}`)];
  out.push(`J'ai compris que tu veux savoir : ${list(understood)}. Voici ce que disent les données réelles (confiance ${conf}, ${plural(total30, 'partie')} sur 30 jours).`);

  for (const [ps, d] of players) {
    const wantsConnect = /connexion|approch|parler|conversation|seduir|plaire|rapproch|message|rendez|sortir/.test(qn);
    out.push('', (wantsConnect ? connect(d) : portrait(d)));
  }
  for (const m of games) {
    const a = g30.find(g => g.jeu === m.t), b = g7.find(g => g.jeu === m.t);
    out.push('', `${m.t}`);
    if (!a || !a.parties) { out.push('• Aucune partie sur 30 jours : impossible de juger ce jeu pour l\'instant.'); continue; }
    out.push(`• ${plural(a.parties, 'partie')} sur 30 jours (${b?.parties || 0} sur 7 jours), ${plural(a.joueurs, 'joueur')}, ${a.terminees} terminée${a.terminees > 1 ? 's' : ''} sur ${a.commencees} commencée${a.commencees > 1 ? 's' : ''}.`);
    if (a.completion != null) out.push(`• Taux de complétion ${a.completion} %${a.duree_moy_s ? `, durée moyenne ${Math.round(a.duree_moy_s / 60)} min` : ''}${a.rejouee != null ? `, rejoué ${a.rejouee} % du temps` : ''}.`);
    out.push(`• Avis : ${a.avis} · score de santé : ${a.sante ?? 'pas encore assez de parties'}.`);
  }
  if (hits.includes('summary')) {
    out.push('', `Bilan : ${plural(ov.today, 'partie')} aujourd'hui, ${ov.week} cette semaine, ${ov.month} ce mois-ci ; ${plural(ov.active7, 'joueur actif', 'joueurs actifs')} sur 7 jours, ${ov.online} en ligne maintenant, ${plural(ov.users, 'compte')} au total (${ov.newUsers7} nouveaux en 7 jours).`);
  }
  if (hits.includes('top')) {
    const t = [...g30].filter(g => g.parties).sort((a, b) => b.parties - a.parties).slice(0, 5);
    out.push('', 'Jeux les plus joués (30 jours)');
    t.length ? t.forEach((g, i) => out.push(`${i + 1}. ${g.jeu} : ${plural(g.parties, 'partie')}${total30 ? ` (${pc(g.parties / total30)})` : ''}`)) : out.push('• Aucune partie sur 30 jours.');
  }
  if (hits.includes('least')) {
    const z = g30.filter(g => !g.parties), f = g30.filter(g => g.parties).sort((a, b) => a.parties - b.parties).slice(0, 3);
    out.push('', 'Jeux délaissés (30 jours)');
    if (z.length) out.push(`• Jamais lancés : ${list(z.map(g => g.jeu))}.`);
    if (f.length) out.push(`• Les moins joués parmi les autres : ${list(f.map(g => `${g.jeu} (${g.parties})`))}.`);
  }
  if (hits.includes('abandon')) {
    const ab = g30.filter(g => g.commencees >= 3).map(g => ({ ...g, r: g.abandonnees / g.commencees })).sort((a, b) => b.r - a.r);
    out.push('', 'Abandons (30 jours, jeux commencés au moins 3 fois)');
    ab.length ? ab.slice(0, 5).forEach(g => out.push(`• ${g.jeu} : ${pc(g.r)} abandonnées (${g.abandonnees}/${g.commencees}), complétion ${g.completion ?? '—'} %`)) : out.push('• Pas encore assez de parties commencées pour comparer.');
    if (/pourquoi|raison|cause/.test(qn) && ab.length) {
      const med = [...g30.filter(g => g.duree_moy_s)].map(g => g.duree_moy_s).sort((a, b) => a - b)[Math.floor(g30.filter(g => g.duree_moy_s).length / 2)];
      out.push('Hypothèses à vérifier (pas des certitudes)');
      for (const g of ab.filter(x => x.r >= 0.3).slice(0, 3)) {
        const h = [];
        if (g.duree_moy_s && med && g.duree_moy_s > med * 1.5) h.push(`parties longues (${Math.round(g.duree_moy_s / 60)} min contre ${Math.round(med / 60)} min en médiane)`);
        if (g.entonnoir && g.entonnoir.started && g.entonnoir.first < g.entonnoir.started * 0.7) h.push('beaucoup de parties commencées sans première réponse : règles peut-être peu claires au départ');
        if (g.avis !== 'aucun') h.push(`avis : ${g.avis}`);
        out.push(`• ${g.jeu} : ${h.length ? h.join(' ; ') : 'aucun indice net dans les données ; regarder les parties abandonnées une par une (Parties)'}.`);
      }
    }
  }
  if (hits.includes('trend')) {
    const up = g7.filter(g => g.avant != null && g.parties > g.avant).sort((a, b) => (b.parties - b.avant) - (a.parties - a.avant)).slice(0, 3);
    const dn = g7.filter(g => g.avant != null && g.parties < g.avant).sort((a, b) => (a.parties - a.avant) - (b.parties - b.avant)).slice(0, 3);
    const w = snap.semaines?.total || [];
    out.push('', 'Tendances (7 derniers jours contre les 7 précédents)');
    out.push(`• Total : ${total7} parties contre ${g7.reduce((s, g) => s + (g.avant || 0), 0)}.`);
    if (up.length) out.push(`• En hausse : ${list(up.map(g => `${g.jeu} (${g.avant} → ${g.parties})`))}.`);
    if (dn.length) out.push(`• En baisse : ${list(dn.map(g => `${g.jeu} (${g.avant} → ${g.parties})`))}.`);
    if (w.length) out.push(`• Parties par semaine sur 8 semaines : ${w.join(', ')}.`);
    if (total7 < 10) out.push('• Volumes encore faibles : une variation peut être due au hasard.');
  }
  if (hits.includes('cats')) {
    const by = {}; for (const g of g30) { const c = g.cat; by[c] ??= { n: 0, j: 0, games: 0 }; by[c].n += g.parties; by[c].j += g.joueurs; by[c].games++; }
    const rows = Object.entries(by).sort((a, b) => b[1].n - a[1].n);
    out.push('', 'Catégories (30 jours)');
    rows.forEach(([c, v]) => out.push(`• ${c} : ${plural(v.n, 'partie')} sur ${plural(v.games, 'jeu', 'jeux')}${total30 ? ` (${pc(v.n / total30)})` : ''}`));
  }
  if (hits.includes('missing')) {
    const by = {}; for (const g of g30) { by[g.cat] ??= { games: 0, n: 0 }; by[g.cat].games++; by[g.cat].n += g.parties; }
    const thin = Object.entries(by).filter(([c]) => !/18\+/.test(c)).sort((a, b) => a[1].games - b[1].games);
    const strong = Object.entries(by).filter(([, v]) => v.games && v.n / v.games >= (total30 / Math.max(1, g30.length)) * 1.5).map(([c]) => c);
    out.push('', 'Ce qui pourrait manquer au catalogue');
    out.push(`• Catégories avec le moins de jeux : ${list(thin.slice(0, 3).map(([c, v]) => `${c} (${plural(v.games, 'jeu', 'jeux')})`))}.`);
    if (strong.length) out.push(`• Catégories très demandées pour leur nombre de jeux : ${list(strong)} : un jeu de plus y serait le pari le plus sûr.`);
    out.push('• Les données montrent ce qui est joué, pas ce qui manque : pour le confirmer, lancer une expérience dans le Laboratoire A/B ou lire les avis.');
  }
  if (hits.includes('users')) out.push('', 'Joueurs', `• ${plural(ov.users, 'compte')} (${ov.newUsers7} nouveaux en 7 jours) · actifs : ${ov.active1} aujourd'hui, ${ov.active7} sur 7 jours, ${ov.active30} sur 30 jours · en ligne maintenant : ${ov.online} · parties en cours : ${ov.playing}.`);
  if (hits.includes('wins')) {
    const v = ctx.wins;
    out.push('', 'Victoires (30 jours)');
    v?.top?.length ? v.top.slice(0, 5).forEach((x, i) => out.push(`${i + 1}. ${x.prenom} @${x.pseudo} : ${plural(x.win, 'victoire')}, ${plural(x.loss, 'défaite')}`)) : out.push('• Aucun résultat enregistré sur la période.');
  }
  if (hits.includes('mod')) {
    const m = ctx.mod;
    out.push('', 'Modération', `• ${plural(m.signalements_ouverts, 'signalement ouvert', 'signalements ouverts')} · ${plural(m.blocages_30j, 'blocage')} en 30 jours.`);
    if (m.plus_signales_30j?.length) out.push(`• Les plus signalés (30 jours) : ${list(m.plus_signales_30j.map(x => `@${x.pseudo} (${x.n})`))}.`);
  }
  if (hits.includes('health')) {
    const e = g30.reduce((s, g) => s + (g.erreurs || 0), 0);
    out.push('', 'Santé technique', `• ${plural(e, 'erreur serveur', 'erreurs serveur')} liée${e > 1 ? 's' : ''} aux jeux sur 30 jours.`, ...(snap.alertes || []).map(a => `• ${a.text}`));
  }
  if (hits.includes('feedback')) {
    const f = g30.filter(g => g.avis !== 'aucun');
    out.push('', 'Avis des joueurs (30 jours)');
    f.length ? f.forEach(g => out.push(`• ${g.jeu} : ${g.avis}`)) : out.push('• Aucun avis donné sur la période.');
  }
  if (hits.includes('recs') || hits.includes('summary')) {
    const r = recommendations(snap, ctx.mod);
    out.push('', 'Ce que je recommande, par priorité');
    r.length ? r.slice(0, 4).forEach((x, i) => out.push(recText(x, i))) : out.push('Rien d\'urgent : les indicateurs sont stables.');
  }
  if (conf === 'faible') out.push('', 'Prudence : avec si peu de parties, ces chiffres décrivent ce qui s\'est passé mais ne permettent pas encore de conclure.');
  return out.join('\n');
}

/* Question libre sur un joueur (dossier) : on choisit le bon angle */
export function answerPlayer(question, d) {
  const qn = norm(question);
  if (/connexion|approch|parler|conversation|seduir|plaire|rapproch|message|rendez|sortir|activite|cadeau/.test(qn)) return connect(d);
  if (/jeu|jeux|proposer|jouer/.test(qn)) { const F = facts(d); return [`Jeux à proposer à ${d.user.prenom}`, ...gamesFor(F).map(x => `• ${title(x.id)} (${x.why})`)].join('\n'); }
  if (/inconnu|manque|sait pas|ignore/.test(qn)) { const F = facts(d); const ell = F.fem ? 'elle' : d.user.gender === 'homme' ? 'il' : 'elle ou il'; const u = Object.keys(SECTIONS).filter(s => !PROFILE_Q.some(x => x.section === s && F.A[x.key])).map(s => SEC3[s].replace('elle/il', ell)); return u.length ? `Encore inconnu pour ${d.user.prenom} : ${list(u.map(low))}.\nCes rubriques se remplissent seulement si ${d.user.prenom} choisit de répondre, après ses parties.` : `${d.user.prenom} a répondu dans toutes les rubriques du profil.`; }
  if (/change|evolu|recemment|nouveau/.test(qn)) { const p = portrait(d); const i = p.indexOf('Ce qui a changé'); return i >= 0 ? p.slice(i).split('\n\n')[0] : `Aucun changement dans les déclarations de ${d.user.prenom} ces 30 derniers jours.`; }
  return portrait(d);
}

/* ======================= Analyse d'une partie (pour les joueurs) ======================= */
export function analyzeGame(game, players) {
  const m = MODE[game.mode], r = compute(game, players), N = game.qs.length;
  const both = range(N).filter(i => players.every(p => p.ans?.[i] != null));
  const same = [], diff = [];
  if (players.length >= 2) for (const i of both) {
    const [a, b] = players, la = labelOf(game, players, i, a.ans[i]), lb = labelOf(game, players, i, b.ans[i]);
    (la === lb ? same : diff).push({ q: itemOf(game, i).q, a: a.name, b: b.name, la, lb });
  }
  const score = r.headline ?? (both.length ? Math.round(100 * same.length / both.length) : 0);
  const names = players.map(p => p.name).join(' et ');
  const thin = both.length < 4;
  const tone = score >= 80 ? 'une très belle entente' : score >= 60 ? 'une vraie complicité' : score >= 40 ? 'des points communs et des différences' : 'beaucoup de différences, ce qui fait aussi de bonnes conversations';
  const resume = `${names} ont répondu ensemble à ${plural(both.length, 'question')} sur ${N}. ${r.label ? `Score ${r.label} : ${score} %. ` : ''}Ces réponses montrent ${tone}${thin ? ', mais elles sont encore trop peu nombreuses pour en tirer des conclusions' : ''}.${m.sc === 'fid' ? ' Des réponses à un jeu ne prouvent rien sur la fidélité réelle.' : ''}`;
  const forces = same.slice(0, 3).map(x => `Même réponse à « ${x.q} » : ${x.la}`);
  if (!forces.length && r.per?.length) forces.push(...r.per.slice(0, 2).map(x => `${x.n} : ${x.v} %`));
  if (!forces.length) forces.push('Vous avez pris le temps de jouer ensemble, c\'est déjà un bon point.');
  const work = diff.slice(0, 2).map(x => `« ${x.q} » : ${x.a} a répondu ${x.la}, ${x.b} ${x.lb}. Parlez-en !`);
  const cat = GAME_CAT[game.mode];
  const next = MODES.find(x => x.id !== game.mode && GAME_CAT[x.id] === cat && isAdult(x.id) === isAdult(game.mode)) || MODES.find(x => x.id === (score >= 60 ? 'q36' : 'tot'));
  const conseil = diff.length ? `Cette semaine, prenez dix minutes pour reparler de « ${diff[0].q} » : chacun explique sa réponse, sans chercher à avoir raison.` : 'Cette semaine, faites une nouvelle partie dans un jeu que vous n\'avez jamais essayé, pour découvrir d\'autres facettes l\'un de l\'autre.';
  return { score: Math.max(0, Math.min(100, score)), titre: titleFor(m, score), resume, forces, a_travailler: work.length ? work : ['Rien de marquant à travailler dans cette partie.'], conseil, prochain_jeu: next?.t || '' };
}

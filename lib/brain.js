/* Cerveau Nous Deux : moteur d'analyse intégré à la plateforme, sans service extérieur.
   Il raisonne uniquement sur les données réelles (déclarations, parties, résultats, avis, signalements),
   choisit ce qui est pertinent par des règles explicites, puis rédige en français.
   Principes : chaque phrase s'appuie sur un chiffre ou une déclaration ; « déclaré » et « observé » sont distingués ;
   si les données manquent, il le dit ; jamais de diagnostic, de déduction sensible ni de technique de manipulation. */
import { MODE, MODES, isAdult, itemOf, labelOf, compute, titleFor, range } from '../shared/content.js';
import { profileQ, SECTIONS, GAME_CAT, REPORT_REASONS, PROFILE_Q } from '../shared/profile.js';
import { detectLang } from '../shared/lang.js';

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
/* ======================= Langue : français ou créole haïtien ======================= */
// L(lang, fr, ht) : la même phrase dans la langue de l'administrateur (détectée sur sa question)
const L = (lang, fr, ht) => (lang === 'ht' ? ht : fr);
const PRIO = { haute: ['haute', 'wo'], moyenne: ['moyenne', 'mwayen'], basse: ['basse', 'ba'] };
const CONF = { 'élevée': ['élevée', 'wo'], moyenne: ['moyenne', 'mwayen'], faible: ['faible', 'fèb'] };
const tr = (map, v, lang) => (map[v] ? map[v][lang === 'ht' ? 1 : 0] : v);

/* ======================= Recommandations : constats chiffrés → stratégies concrètes ======================= */
// Chaque recommandation : constat, données, confiance, stratégie (quoi faire, étape par étape), impact, difficulté, priorité,
// et « auto » quand la plateforme l'applique déjà d'elle-même.
export function recommendations(snap, mod, lang = 'fr') {
  const recs = [], T = (fr, ht) => L(lang, fr, ht);
  const g30 = snap.jeux_30j || [], g7 = snap.jeux_7j || [], total30 = g30.reduce((s, g) => s + g.parties, 0);
  const add = r => recs.push(r);
  if (mod?.signalements_ouverts) add({ p: 0, prio: 'haute', constat: T(`${plural(mod.signalements_ouverts, 'signalement ouvert', 'signalements ouverts')}.`, `${mod.signalements_ouverts} siyalman ki poko trete.`), donnees: T('Modération', 'Moderasyon'), confiance: 'élevée', action: T('Les examiner dans Modération (avertir, bannir ou classer) sous 24 h.', 'Egzamine yo nan Moderasyon (avèti, bloke oswa fèmen) nan 24 è.'), impact: T('Sécurité et confiance des joueurs.', 'Sekirite ak konfyans jwè yo.'), difficulte: 'faible' });
  // erreurs : détaillées depuis le journal
  for (const e of (snap.erreurs_7j || []).filter(x => x.status !== 'ignored' && (x.level === 'error' || x.n >= 5)).slice(0, 2)) {
    add({ p: 1, prio: e.level === 'error' && e.n >= 2 ? 'haute' : 'moyenne', constat: T(`Erreur ${e.side} répétée ${e.n} fois en 7 jours sur ${e.method ? e.method + ' ' : ''}${e.route || '?'} : « ${e.message} »${e.users ? ` (${plural(e.users, 'joueur touché', 'joueurs touchés')})` : ''}.`, `Erè ${e.side === 'serveur' ? 'sèvè' : 'navigatè'} ${e.n} fwa nan 7 jou sou ${e.route || '?'} : « ${e.message} »${e.users ? ` (${e.users} jwè touche)` : ''}.`),
      donnees: T(`Journal des erreurs · réf. ${e.ref}${e.stack ? ` · ${e.stack.split(' ← ')[0]}` : ''}`, `Jounal erè · ref. ${e.ref}${e.stack ? ` · ${e.stack.split(' ← ')[0]}` : ''}`), confiance: 'élevée',
      action: T(`${e.cause} Correction : ${e.fix} Puis marquer l'erreur « corrigée » dans Système → Journal des erreurs : si elle revient, elle se rouvre seule.`, `${e.cause} Koreksyon : ${e.fix} Apre sa, make l « korije » nan Sistèm → Jounal erè : si l tounen, l ap louvri ankò poukont li.`),
      impact: T('Moins de parties interrompues, moins de joueurs perdus.', 'Mwens pati ki koupe, mwens jwè ki ale.'), difficulte: 'moyenne' });
  }
  // entonnoir : parties créées qui ne commencent jamais (personne n'a rejoint)
  const created30 = total30, started30 = g30.reduce((s, g) => s + (g.commencees || 0), 0);
  if (created30 >= 10 && started30 / created30 < 0.6) add({ p: 2, prio: 'haute', auto: true,
    constat: T(`${pc(1 - started30 / created30)} des parties créées ne commencent jamais (${created30 - started30} sur ${created30} en 30 jours) : l'invité n'arrive pas.`, `${pc(1 - started30 / created30)} pati ki kreye pa janm kòmanse (${created30 - started30} sou ${created30} nan 30 jou) : moun yo envite a pa vini.`),
    donnees: T('Parties créées / commencées (30 jours)', 'Pati kreye / kòmanse (30 jou)'), confiance: created30 >= 30 ? 'élevée' : 'moyenne',
    action: T('En place : après 1 minute d\'attente, le salon propose de partager le lien sur WhatsApp, de rendre la partie publique ou (Morpion et Domino Arena) de jouer contre l\'IA. À faire : mettre en avant les salons publics sur l\'accueil aux heures de pointe.', 'Deja fèt : apre 1 minit, salon an pwopoze pataje lyen an sou WhatsApp, mete pati a piblik oswa (Mòpyon ak Domino Arena) jwe kont IA. Pou fè : montre salon piblik yo sou paj dakèy la lè gen plis moun.'),
    impact: T('Plus de parties qui démarrent vraiment.', 'Plis pati ki kòmanse tout bon.'), difficulte: 'faible' });
  // abandons + hypothèse de règles peu claires
  for (const g of g30.filter(g => g.commencees >= 3 && g.abandonnees / g.commencees >= 0.3).sort((a, b) => b.abandonnees / b.commencees - a.abandonnees / a.commencees).slice(0, 2)) {
    const unclear = g.entonnoir && g.entonnoir.started && g.entonnoir.first < g.entonnoir.started * 0.7;
    const longG = g.duree_moy_s && g.duree_moy_s > 600;
    add({ p: 3, prio: 'haute', auto: unclear,
      constat: T(`${g.jeu} : ${pc(g.abandonnees / g.commencees)} des parties commencées sont abandonnées (${g.abandonnees}/${g.commencees})${unclear ? ', souvent avant la première réponse' : ''}${longG ? `, parties longues (${Math.round(g.duree_moy_s / 60)} min)` : ''}.`, `${g.jeu} : ${pc(g.abandonnees / g.commencees)} pati ki kòmanse yo abandone (${g.abandonnees}/${g.commencees})${unclear ? ', souvan anvan premye repons lan' : ''}${longG ? `, pati yo long (${Math.round(g.duree_moy_s / 60)} min)` : ''}.`),
      donnees: T('Entonnoir et durée (30 jours)', 'Antonwa ak dire (30 jou)'), confiance: g.commencees >= 20 ? 'élevée' : 'moyenne',
      action: T(`${unclear ? 'En place : carte « Comment jouer » en 3 étapes au premier lancement du jeu. ' : ''}${longG ? 'Proposer une version courte (moins de manches) par défaut. ' : ''}Mesurer la complétion de ${g.jeu} pendant 14 jours et comparer.`, `${unclear ? 'Deja fèt : kat « Kijan pou jwe » an 3 etap premye fwa yon moun lanse jwèt la. ' : ''}${longG ? 'Pwopoze yon vèsyon kout (mwens manch) pa defo. ' : ''}Swiv konbyen pati ${g.jeu} ki fini pandan 14 jou epi konpare.`),
      impact: T('Plus de parties terminées, donc plus de revanches.', 'Plis pati ki fini, kidonk plis revanj.'), difficulte: 'faible' });
  }
  // dépendance à un seul jeu
  const top = [...g30].sort((a, b) => b.parties - a.parties)[0];
  if (top && total30 >= 20 && top.parties / total30 >= 0.3) add({ p: 4, prio: 'moyenne', auto: true,
    constat: T(`${top.jeu} pèse ${pc(top.parties / total30)} des parties : la plateforme dépend d'un seul jeu.`, `${top.jeu} fè ${pc(top.parties / total30)} nan pati yo : platfòm nan depann de yon sèl jwèt.`),
    donnees: T('Parties par jeu (30 jours)', 'Pati pa jwèt (30 jou)'), confiance: 'élevée',
    action: T(`Capitaliser sans s'enfermer : en place, la fin de partie de ${top.jeu} propose un jeu voisin à découvrir. À faire : défi de la semaine sur ce jeu voisin, et une série « 3 parties d'affilée » récompensée par un badge.`, `Pwofite san fèmen tèt nou : deja fèt, fen pati ${top.jeu} pwopoze yon jwèt ki sanble pou dekouvri. Pou fè : defi semèn nan sou jwèt sa a, ak yon seri « 3 pati youn dèyè lòt » ki bay yon badj.`),
    impact: T('Moins de risque si ce jeu lasse, catalogue mieux exploré.', 'Mwens risk si moun bouke ak jwèt la, katalòg la pi byen itilize.'), difficulte: 'faible' });
  // élan : jeux en forte hausse sur 7 jours
  const up = g7.filter(g => g.avant != null && g.parties >= 3 && g.parties >= 2 * Math.max(1, g.avant)).sort((a, b) => (b.parties - b.avant) - (a.parties - a.avant))[0];
  if (up) add({ p: 5, prio: 'moyenne', constat: T(`${up.jeu} décolle : ${up.avant} → ${up.parties} parties en 7 jours.`, `${up.jeu} ap monte : ${up.avant} → ${up.parties} pati nan 7 jou.`), donnees: T('Tendance 7 jours', 'Tandans 7 jou'), confiance: up.parties >= 10 ? 'moyenne' : 'faible',
    action: T(`Surfer sur l'élan : le mettre en défi de la semaine, ajouter du contenu neuf (Questions), le proposer en notification aux joueurs inactifs depuis 3 jours.`, `Pwofite momantòm nan : mete l kòm defi semèn nan, ajoute nouvo kontni (Kesyon), voye l kòm notifikasyon bay jwè ki pa jwe depi 3 jou.`), impact: T('Transformer une hausse passagère en habitude.', 'Fè yon ogmantasyon tanporè tounen yon abitid.'), difficulte: 'faible' });
  // jeux en baisse nette
  const dn = g7.filter(g => g.avant != null && g.avant >= 4 && g.parties <= g.avant / 2).sort((a, b) => (a.parties - a.avant) - (b.parties - b.avant))[0];
  if (dn) add({ p: 6, prio: 'moyenne', constat: T(`${dn.jeu} recule : ${dn.avant} → ${dn.parties} parties en 7 jours.`, `${dn.jeu} ap bese : ${dn.avant} → ${dn.parties} pati nan 7 jou.`), donnees: T('Tendance 7 jours', 'Tandans 7 jou'), confiance: 'moyenne',
    action: T(`Lire ses avis, renouveler ses questions (les joueurs fidèles les connaissent par cœur) et le reproposer dans 2 semaines.`, `Li avi yo, chanje kesyon yo (moun ki jwe souvan konnen yo pa kè) epi repwopoze l nan 2 semèn.`), impact: T('Garder le catalogue vivant.', 'Kenbe katalòg la vivan.'), difficulte: 'faible' });
  // avis négatifs
  for (const g of g30.filter(g => g.avis !== 'aucun')) {
    const [l, n] = g.avis.split(' ')[0].split('/').map(Number);
    if (n >= 3 && l / n < 0.5) add({ p: 7, prio: 'moyenne', constat: T(`${g.jeu} : seulement ${l} avis positifs sur ${n}.`, `${g.jeu} : sèlman ${l} bon avi sou ${n}.`), donnees: T('Avis après partie (30 jours)', 'Avi apre pati (30 jou)'), confiance: n >= 10 ? 'élevée' : 'faible', action: T(`Lire les commentaires de ${g.jeu} et ajuster le contenu (Questions).`, `Li kòmantè ${g.jeu} yo epi ajiste kontni an (Kesyon).`), impact: T('Meilleure satisfaction.', 'Plis satisfaksyon.'), difficulte: 'faible' });
  }
  // jamais lancés : promus automatiquement
  const never = g30.filter(g => g.parties === 0 && !/18\+/.test(g.cat));
  if (never.length) add({ p: 8, prio: 'basse', auto: true, constat: T(`${plural(never.length, 'jeu jamais lancé', 'jeux jamais lancés')} en 30 jours${never.length > 4 ? ', notamment' : ' :'} ${list(never.slice(0, 4).map(g => g.jeu))}.`, `${never.length} jwèt pa janm lanse nan 30 jou${never.length > 4 ? ', tankou' : ' :'} ${list(never.slice(0, 4).map(g => g.jeu)).replace(' et ', ' ak ')}.`), donnees: T('Parties créées (30 jours)', 'Pati kreye (30 jou)'), confiance: total30 >= 30 ? 'moyenne' : 'faible',
    action: T('En place : rangée « À découvrir » sur l\'accueil avec ces jeux et un badge « Nouveau ». À faire : en choisir un comme défi de la semaine, puis juger après 2 semaines.', 'Deja fèt : ranje « Pou dekouvri » sou paj dakèy la ak jwèt sa yo ak yon badj « Nouvo ». Pou fè : chwazi youn kòm defi semèn nan, epi jije apre 2 semèn.'), impact: T('Catalogue mieux utilisé.', 'Katalòg la pi byen itilize.'), difficulte: 'faible' });
  // demande forte par catégorie
  const by = {}; for (const g of g30) { by[g.cat] ??= { games: 0, n: 0 }; by[g.cat].games++; by[g.cat].n += g.parties; }
  const avg = total30 / Math.max(1, g30.length);
  const hot = Object.entries(by).filter(([c, v]) => !/18\+/.test(c) && v.n / v.games >= avg * 2).sort((a, b) => b[1].n / b[1].games - a[1].n / a[1].games)[0];
  if (hot) add({ p: 9, prio: 'moyenne', constat: T(`La catégorie ${hot[0]} attire ${plural(hot[1].n, 'partie')} pour seulement ${plural(hot[1].games, 'jeu', 'jeux')}.`, `Kategori ${hot[0]} atire ${hot[1].n} pati pou sèlman ${hot[1].games} jwèt.`), donnees: T('Parties par catégorie (30 jours)', 'Pati pa kategori (30 jou)'), confiance: 'moyenne',
    action: T(`Ajouter un jeu dans ${hot[0]} : c'est le pari le plus sûr. Variante rapide du jeu vedette, puis test A/B dans le Laboratoire.`, `Ajoute yon jwèt nan ${hot[0]} : se pari ki pi sèten. Yon vèsyon rapid jwèt vedèt la, epi tès A/B nan Laboratwa a.`), impact: T('Plus de parties sur ce qui plaît déjà.', 'Plis pati sou sa moun deja renmen.'), difficulte: 'moyenne' });
  // rétention des nouveaux
  const ov = snap.plateforme;
  if (ov && ov.newUsers7 >= 10 && ov.active7 && ov.newUsers7 / ov.active7 >= 0.7) add({ p: 10, prio: 'moyenne', constat: T(`${ov.newUsers7} nouveaux comptes en 7 jours sur ${ov.active7} actifs : la croissance vient des nouveaux, il faut les garder.`, `${ov.newUsers7} nouvo kont nan 7 jou sou ${ov.active7} aktif : kwasans lan soti nan nouvo moun yo, fò nou kenbe yo.`), donnees: T('Inscriptions et activité (7 jours)', 'Enskripsyon ak aktivite (7 jou)'), confiance: 'moyenne',
    action: T('Premier jour : une partie guidée contre l\'IA, puis un rappel le lendemain avec le jeu qu\'ils ont aimé (Prévisions → relance). Suivre le retour à J+1 et J+7.', 'Premye jou : yon pati gide kont IA, epi yon rapèl nan demen ak jwèt yo te renmen an (Previzyon → relans). Swiv konbyen ki tounen J+1 ak J+7.'), impact: T('Plus de joueurs qui reviennent.', 'Plis jwè ki tounen.'), difficulte: 'moyenne' });
  if (total30 < 10) add({ p: 11, prio: 'haute', constat: T(`Activité faible : ${plural(total30, 'partie')} en 30 jours.`, `Pa gen anpil aktivite : ${total30} pati nan 30 jou.`), donnees: T('Parties créées (30 jours)', 'Pati kreye (30 jou)'), confiance: 'élevée', action: T('Inviter de nouveaux joueurs et relancer ceux qui décrochent (Prévisions).', 'Envite nouvo jwè epi relanse moun ki pa jwe ankò (Previzyon).'), impact: T('Assez de données pour analyser.', 'Ase done pou analize.'), difficulte: 'moyenne' });
  const rank = { haute: 0, moyenne: 1, basse: 2 };
  return recs.sort((a, b) => rank[a.prio] - rank[b.prio] || a.p - b.p);
}
const recText = (r, i, lang = 'fr') => `${i + 1}. ${r.constat}${r.auto ? L(lang, ' [déjà appliqué automatiquement]', ' [deja aplike otomatikman]') : ''}\n   ${L(lang, 'Données', 'Done')} : ${r.donnees} · ${L(lang, 'Confiance', 'Konfyans')} : ${tr(CONF, r.confiance, lang)}\n   ${L(lang, 'Stratégie', 'Estrateji')} : ${r.action}\n   ${L(lang, 'Impact attendu', 'Rezilta nou tann')} : ${r.impact} · ${L(lang, 'Difficulté', 'Difikilte')} : ${L(lang, r.difficulte, { faible: 'fasil', moyenne: 'mwayen', élevée: 'difisil' }[r.difficulte] || r.difficulte)} · ${L(lang, 'Priorité', 'Priyorite')} : ${tr(PRIO, r.prio, lang)}`;

/* ======================= Briefing (quotidien, hebdomadaire, mensuel) ======================= */
const fmtTime = t => new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'America/Port-au-Prince' });
export function errorLines(errs, lang = 'fr') {
  return (errs || []).filter(e => e.status !== 'ignored').slice(0, 5).map(e => L(lang,
    `${e.level === 'warning' ? 'Avertissement' : 'Erreur'} ${e.side} ×${e.n} · ${e.method ? e.method + ' ' : ''}${e.route || 'route inconnue'}${e.mode ? ` (${title(e.mode)})` : ''} · « ${e.message} » · ${plural(e.users || 0, 'joueur touché', 'joueurs touchés')} · dernière ${fmtTime(e.last)} · réf. ${e.ref}${e.stack ? ` · fichier ${e.stack.split(' ← ')[0]}` : ''}${e.regressions ? ' · REVENUE après correction' : ''}\n   Cause probable : ${e.cause}\n   Correction : ${e.fix}`,
    `${e.level === 'warning' ? 'Avètisman' : 'Erè'} ${e.side === 'serveur' ? 'sèvè' : 'navigatè'} ×${e.n} · ${e.method ? e.method + ' ' : ''}${e.route || '?'} · « ${e.message} » · ${e.users || 0} jwè touche · dènye fwa ${fmtTime(e.last)} · ref. ${e.ref}\n   Kòz ki posib : ${e.cause}\n   Koreksyon : ${e.fix}`));
}
export function briefing(rep, snap, mod) {
  const T = rep.totals, per = rep.kind === 'daily' ? 'aujourd\'hui' : rep.kind === 'weekly' ? 'ces 7 derniers jours' : 'ces 30 derniers jours';
  const out = [];
  out.push(`${rep.kind === 'daily' ? 'Briefing du jour' : rep.kind === 'weekly' ? 'Rapport de la semaine' : 'Rapport du mois'} · ${rep.key}`);
  out.push('', 'Ce qui s\'est passé');
  if (!T.parties) out.push(`• Aucune partie ${per}. ${T.joueurs ? `${plural(T.joueurs, 'joueur actif', 'joueurs actifs')} malgré tout.` : 'Aucun joueur actif.'}`);
  else {
    out.push(`• ${plural(T.parties, 'partie créée', 'parties créées')} ${per}${T.commencees != null ? `, ${T.commencees} commencée${T.commencees > 1 ? 's' : ''}` : ''}, ${T.terminees} terminée${T.terminees > 1 ? 's' : ''}${T.abandonnees ? `, ${T.abandonnees} abandonnée${T.abandonnees > 1 ? 's' : ''}` : ''}, ${plural(T.joueurs, 'joueur actif', 'joueurs actifs')}.`);
    if (T.commencees != null && T.parties >= 5) out.push(`• Entonnoir : ${pc(T.commencees / T.parties)} des parties créées ont commencé, ${pc(T.terminees / T.parties)} sont allées au bout.`);
    if (rep.top.length) out.push(`• Jeux les plus joués : ${list(rep.top.slice(0, 3).map(x => `${x.title} (${x.n})`))}.`);
  }
  out.push('', 'Ce qui a changé');
  if (rep.rising.length) out.push(`• En hausse : ${list(rep.rising.map(x => `${x.title} (${x.prev} → ${x.n})`))}.`);
  if (rep.falling.length) out.push(`• En baisse : ${list(rep.falling.map(x => `${x.title} (${x.prev} → ${x.n})`))}.`);
  if (!rep.rising.length && !rep.falling.length) out.push('• Rien de notable par rapport à la période précédente.');
  out.push('', 'Points d\'attention');
  const errs = errorLines(rep.errorGroups);
  const att = [...(rep.alerts || []).map(a => a.text), ...(mod?.signalements_ouverts ? [`${plural(mod.signalements_ouverts, 'signalement en attente', 'signalements en attente')}.`] : [])];
  if (errs.length) { out.push(`• ${plural(rep.errors, 'erreur serveur', 'erreurs serveur')} ${per}, détail ci-dessous (Système → Journal des erreurs) :`); errs.forEach(e => out.push(`  – ${e}`)); }
  else if (rep.errors) out.push(`• ${plural(rep.errors, 'erreur serveur', 'erreurs serveur')} ${per} (détail dans Système → Journal des erreurs).`);
  att.forEach(a => out.push(`• ${a}`));
  if (!errs.length && !rep.errors && !att.length) out.push('• Aucun problème détecté.');
  const recs = recommendations({ ...snap, erreurs_7j: rep.errorGroups?.length ? rep.errorGroups : snap.erreurs_7j }, mod).slice(0, 5);
  out.push('', 'Stratégies et actions prioritaires');
  if (recs.length) recs.forEach((r, i) => out.push(recText(r, i))); else out.push('Rien d\'urgent : continue d\'observer.');
  if (T.parties < 5) out.push('', 'Activité encore trop faible pour tirer des conclusions solides : ces constats sont indicatifs.');
  return out.join('\n');
}

/* ======================= Assistant : comprend la question (français ou créole), calcule, répond ======================= */
const INTENTS = [
  ['top', /plus jou|populair|\btop\b|prefer|aime le plus|marche le mieux|meilleur jeu|pi jwe|plis jwe|plis moun jwe|pi popile|pi renmen|ki jwet ki pi|jwet ki pi bon|mache pi byen/],
  ['least', /moins jou|ignor|delaiss|pas jou|personne ne|oubli|mwens jwe|pa janm jwe|pesonn pa|moun pa jwe|bliye/],
  ['abandon', /abandon|quitt|termin|fini|complet|kite|lage|pa fini|pa rive nan bout/],
  ['trend', /hausse|progress|monte|croiss|tendance|baisse|chute|evolu|recul|ogmante|bese|desann|tandans|evolisyon/],
  ['users', /joueur|utilisateur|inscri|actif|en ligne|combien de (personnes|gens|comptes)|audience|jwe(u|y)|konbyen moun|itilizate|enskri|aktif|sou entenet|kont/],
  ['wins', /gagn|victoire|champion|meilleur joueur|classement|vainqueur|genyen|ganyen|viktwa|chanpyon|klasman/],
  ['mod', /signal|bloqu|moderat|harcel|sanction|\bbann|\bban\b|avertiss|securit|siyale|bloke|moderasyon|anmerde|sekirite/],
  ['health', /erreur|bug|panne|sante du|stable|plant|crash|\bere\b|pann|pwoblem teknik|pa mache|\blogs?\b/],
  ['recs', /que faire|priorit|recommand|amelior|conseil|action|strateg|idee|mis en avant|mettre en avant|attir|envie|fideli|retenir|kisa pou (m|n|nou) fe|konsey|rekomand|amelyore|estrateji|ide|mete devan|atire|fe moun|pou moun jwe|kenbe moun/],
  ['cats', /categor|famille|type de jeu|genre|kategori|kalite jwet|fanmi jwet/],
  ['missing', /manque|absent|ajouter|nouveau jeu|catalogue|manke|ajoute|nouvo jwet|katalog/],
  ['feedback', /avis|satisf|n'aime pas|aiment pas|feedback|note|commentaire|\bavi\b|sa moun panse|komante|satisfe/],
  ['summary', /resume|bilan|synthese|comment ca va|situation|apercu|etat general|briefing|rezime|kijan sa ye|kouman sa ye|sitiyasyon|kote nou ye|kijan bagay yo ye/],
];
const UNDERSTOOD = {
  top: ['les jeux les plus joués', 'jwèt ki pi jwe yo'], least: ['les jeux délaissés', 'jwèt moun pa jwe yo'], abandon: ['les abandons', 'pati yo abandone'], trend: ['les tendances', 'tandans yo'],
  users: ['les joueurs', 'jwè yo'], wins: ['les victoires', 'viktwa yo'], mod: ['la modération', 'moderasyon'], health: ['la santé technique et les erreurs', 'sante teknik ak erè yo'],
  recs: ['les stratégies à mener', 'estrateji pou aplike'], feedback: ['les avis', 'avi yo'], summary: ['un bilan général', 'yon rezime jeneral'], cats: ['les catégories de jeux', 'kategori jwèt yo'], missing: ['ce qui manque au catalogue', 'sa ki manke nan katalòg la'],
};
export function answer(question, ctx) {
  const lang = detectLang(question), T = (fr, ht) => L(lang, fr, ht), lst = a => (lang === 'ht' ? list(a).replace(/ et ([^,]*)$/, ' ak $1') : list(a));
  const qn = norm(question), out = [], snap = ctx.snap, g7 = snap.jeux_7j || [], g30 = snap.jeux_30j || [], ov = snap.plateforme;
  const total7 = g7.reduce((s, g) => s + g.parties, 0), total30 = g30.reduce((s, g) => s + g.parties, 0);
  const conf = total30 >= 50 ? 'élevée' : total30 >= 15 ? 'moyenne' : 'faible';
  let hits = INTENTS.filter(([, re]) => re.test(qn)).map(([k]) => k);
  const games = MODES.filter(m => m.id !== 'open' && (qn.includes(norm(m.t)) || new RegExp(`\\b${m.id}\\b`).test(qn)));
  const players = Object.entries(ctx.players || {});
  if (!hits.length && !games.length && !players.length) hits = ['summary'];
  const n = (k, one1, many, ht) => (lang === 'ht' ? `${k} ${ht}` : plural(k, one1, many));

  const understood = [...hits.map(h => UNDERSTOOD[h][lang === 'ht' ? 1 : 0]), ...games.map(g => T(`le jeu ${g.t}`, `jwèt ${g.t}`)), ...players.map(([p]) => T(`le joueur @${p}`, `jwè @${p}`))];
  out.push(T(`J'ai compris que tu veux savoir : ${list(understood)}. Voici ce que disent les données réelles (confiance ${conf}, ${plural(total30, 'partie')} sur 30 jours).`,
    `Mwen konprann ou vle konnen : ${lst(understood)}. Men sa done reyèl yo di (konfyans ${tr(CONF, conf, 'ht')}, ${total30} pati sou 30 jou).`));

  for (const [, d] of players) {
    const wantsConnect = /connexion|approch|parler|conversation|seduir|plaire|rapproch|message|rendez|sortir|pale|konekte|rankontre/.test(qn);
    out.push('', (wantsConnect ? connect(d) : portrait(d)));
  }
  for (const m of games) {
    const a = g30.find(g => g.jeu === m.t), b = g7.find(g => g.jeu === m.t);
    out.push('', `${m.t}`);
    if (!a || !a.parties) { out.push(T('• Aucune partie sur 30 jours : impossible de juger ce jeu pour l\'instant.', '• Okenn pati sou 30 jou : nou pa ka jije jwèt sa a pou kounye a.')); continue; }
    out.push(T(`• ${plural(a.parties, 'partie')} sur 30 jours (${b?.parties || 0} sur 7 jours), ${plural(a.joueurs, 'joueur')}, ${a.terminees} terminée${a.terminees > 1 ? 's' : ''} sur ${a.commencees} commencée${a.commencees > 1 ? 's' : ''}.`, `• ${a.parties} pati sou 30 jou (${b?.parties || 0} sou 7 jou), ${a.joueurs} jwè, ${a.terminees} fini sou ${a.commencees} ki kòmanse.`));
    if (a.completion != null) out.push(T(`• Taux de complétion ${a.completion} %${a.duree_moy_s ? `, durée moyenne ${Math.round(a.duree_moy_s / 60)} min` : ''}${a.rejouee != null ? `, rejoué ${a.rejouee} % du temps` : ''}.`, `• ${a.completion} % pati fini${a.duree_moy_s ? `, an mwayèn ${Math.round(a.duree_moy_s / 60)} min` : ''}${a.rejouee != null ? `, moun rejwe ${a.rejouee} % nan fwa yo` : ''}.`));
    out.push(T(`• Avis : ${a.avis} · score de santé : ${a.sante ?? 'pas encore assez de parties'}.`, `• Avi : ${a.avis.replace('positifs', 'pozitif').replace('aucun', 'okenn')} · nòt sante : ${a.sante ?? 'poko gen ase pati'}.`));
  }
  if (hits.includes('summary')) out.push('', T(`Bilan : ${plural(ov.today, 'partie')} aujourd'hui, ${ov.week} cette semaine, ${ov.month} ce mois-ci ; ${plural(ov.active7, 'joueur actif', 'joueurs actifs')} sur 7 jours, ${ov.online} en ligne maintenant, ${plural(ov.users, 'compte')} au total (${ov.newUsers7} nouveaux en 7 jours).`, `Rezime : ${ov.today} pati jodi a, ${ov.week} semèn sa a, ${ov.month} mwa sa a ; ${ov.active7} jwè aktif sou 7 jou, ${ov.online} sou entènèt kounye a, ${ov.users} kont an total (${ov.newUsers7} nouvo nan 7 jou).`));
  if (hits.includes('top')) {
    const t = [...g30].filter(g => g.parties).sort((a, b) => b.parties - a.parties).slice(0, 5);
    out.push('', T('Jeux les plus joués (30 jours)', 'Jwèt ki pi jwe yo (30 jou)'));
    t.length ? t.forEach((g, i) => out.push(`${i + 1}. ${g.jeu} : ${n(g.parties, 'partie', 'parties', 'pati')}${total30 ? ` (${pc(g.parties / total30)})` : ''}`)) : out.push(T('• Aucune partie sur 30 jours.', '• Okenn pati sou 30 jou.'));
  }
  if (hits.includes('least')) {
    const z = g30.filter(g => !g.parties), f = g30.filter(g => g.parties).sort((a, b) => a.parties - b.parties).slice(0, 3);
    out.push('', T('Jeux délaissés (30 jours)', 'Jwèt moun pa jwe (30 jou)'));
    if (z.length) out.push(T(`• Jamais lancés : ${list(z.map(g => g.jeu))}.`, `• Pa janm lanse : ${lst(z.map(g => g.jeu))}.`));
    if (f.length) out.push(T(`• Les moins joués parmi les autres : ${list(f.map(g => `${g.jeu} (${g.parties})`))}.`, `• Sa ki pi piti nan lòt yo : ${lst(f.map(g => `${g.jeu} (${g.parties})`))}.`));
  }
  if (hits.includes('abandon')) {
    const ab = g30.filter(g => g.commencees >= 3).map(g => ({ ...g, r: g.abandonnees / g.commencees })).sort((a, b) => b.r - a.r);
    out.push('', T('Abandons (30 jours, jeux commencés au moins 3 fois)', 'Abandon (30 jou, jwèt ki kòmanse omwen 3 fwa)'));
    ab.length ? ab.slice(0, 5).forEach(g => out.push(T(`• ${g.jeu} : ${pc(g.r)} abandonnées (${g.abandonnees}/${g.commencees}), complétion ${g.completion ?? '—'} %`, `• ${g.jeu} : ${pc(g.r)} abandone (${g.abandonnees}/${g.commencees}), ${g.completion ?? '—'} % fini`))) : out.push(T('• Pas encore assez de parties commencées pour comparer.', '• Poko gen ase pati pou konpare.'));
    if (/pourquoi|raison|cause|poukisa|rezon|koz/.test(qn) && ab.length) {
      const durs = g30.filter(g => g.duree_moy_s).map(g => g.duree_moy_s).sort((a, b) => a - b), med = durs[Math.floor(durs.length / 2)];
      out.push(T('Hypothèses à vérifier (pas des certitudes)', 'Ipotèz pou verifye (se pa sètitid)'));
      for (const g of ab.filter(x => x.r >= 0.3).slice(0, 3)) {
        const h = [];
        if (g.duree_moy_s && med && g.duree_moy_s > med * 1.5) h.push(T(`parties longues (${Math.round(g.duree_moy_s / 60)} min contre ${Math.round(med / 60)} min en médiane)`, `pati yo long (${Math.round(g.duree_moy_s / 60)} min kont ${Math.round(med / 60)} min an mwayèn)`));
        if (g.entonnoir && g.entonnoir.started && g.entonnoir.first < g.entonnoir.started * 0.7) h.push(T('beaucoup de parties commencées sans première réponse : règles peut-être peu claires au départ (carte « Comment jouer » maintenant affichée)', 'anpil pati kòmanse san premye repons : règ yo petèt pa klè okòmansman (kat « Kijan pou jwe » parèt kounye a)'));
        if (g.avis !== 'aucun') h.push(`${T('avis', 'avi')} : ${g.avis}`);
        out.push(`• ${g.jeu} : ${h.length ? h.join(' ; ') : T('aucun indice net dans les données ; regarder les parties abandonnées une par une (Parties)', 'pa gen siy klè nan done yo ; gade pati abandone yo youn pa youn (Pati)')}.`);
      }
    }
  }
  if (hits.includes('trend')) {
    const up = g7.filter(g => g.avant != null && g.parties > g.avant).sort((a, b) => (b.parties - b.avant) - (a.parties - a.avant)).slice(0, 3);
    const dn = g7.filter(g => g.avant != null && g.parties < g.avant).sort((a, b) => (a.parties - a.avant) - (b.parties - b.avant)).slice(0, 3);
    const w = snap.semaines?.total || [];
    out.push('', T('Tendances (7 derniers jours contre les 7 précédents)', 'Tandans (7 dènye jou kont 7 jou anvan yo)'));
    out.push(T(`• Total : ${total7} parties contre ${g7.reduce((s, g) => s + (g.avant || 0), 0)}.`, `• Total : ${total7} pati kont ${g7.reduce((s, g) => s + (g.avant || 0), 0)}.`));
    if (up.length) out.push(T(`• En hausse : ${list(up.map(g => `${g.jeu} (${g.avant} → ${g.parties})`))}.`, `• K ap monte : ${lst(up.map(g => `${g.jeu} (${g.avant} → ${g.parties})`))}.`));
    if (dn.length) out.push(T(`• En baisse : ${list(dn.map(g => `${g.jeu} (${g.avant} → ${g.parties})`))}.`, `• K ap bese : ${lst(dn.map(g => `${g.jeu} (${g.avant} → ${g.parties})`))}.`));
    if (w.length) out.push(T(`• Parties par semaine sur 8 semaines : ${w.join(', ')}.`, `• Pati pa semèn sou 8 semèn : ${w.join(', ')}.`));
    if (total7 < 10) out.push(T('• Volumes encore faibles : une variation peut être due au hasard.', '• Chif yo toujou piti : yon chanjman ka se aza.'));
  }
  if (hits.includes('cats') || hits.includes('missing')) {
    const by = {}; for (const g of g30) { by[g.cat] ??= { n: 0, games: 0 }; by[g.cat].n += g.parties; by[g.cat].games++; }
    const rows = Object.entries(by).sort((a, b) => b[1].n - a[1].n);
    if (hits.includes('cats')) { out.push('', T('Catégories (30 jours)', 'Kategori (30 jou)')); rows.forEach(([c, v]) => out.push(T(`• ${c} : ${plural(v.n, 'partie')} sur ${plural(v.games, 'jeu', 'jeux')}${total30 ? ` (${pc(v.n / total30)})` : ''}`, `• ${c} : ${v.n} pati sou ${v.games} jwèt${total30 ? ` (${pc(v.n / total30)})` : ''}`))); }
    if (hits.includes('missing')) {
      const thin = rows.filter(([c]) => !/18\+/.test(c)).sort((a, b) => a[1].games - b[1].games);
      const strong = rows.filter(([, v]) => v.games && v.n / v.games >= (total30 / Math.max(1, g30.length)) * 1.5).map(([c]) => c);
      out.push('', T('Ce qui pourrait manquer au catalogue', 'Sa ki ka manke nan katalòg la'));
      out.push(T(`• Catégories avec le moins de jeux : ${list(thin.slice(0, 3).map(([c, v]) => `${c} (${plural(v.games, 'jeu', 'jeux')})`))}.`, `• Kategori ki gen mwens jwèt : ${lst(thin.slice(0, 3).map(([c, v]) => `${c} (${v.games} jwèt)`))}.`));
      if (strong.length) out.push(T(`• Catégories très demandées pour leur nombre de jeux : ${list(strong)} : un jeu de plus y serait le pari le plus sûr.`, `• Kategori moun mande anpil konpare ak kantite jwèt yo : ${lst(strong)} : yon jwèt anplis la a se pari ki pi sèten.`));
      out.push(T('• Les données montrent ce qui est joué, pas ce qui manque : pour le confirmer, lancer une expérience dans le Laboratoire A/B ou lire les avis.', '• Done yo montre sa moun jwe, pa sa ki manke : pou konfime, lanse yon eksperyans nan Laboratwa A/B oswa li avi yo.'));
    }
  }
  if (hits.includes('users')) out.push('', T('Joueurs', 'Jwè'), T(`• ${plural(ov.users, 'compte')} (${ov.newUsers7} nouveaux en 7 jours) · actifs : ${ov.active1} aujourd'hui, ${ov.active7} sur 7 jours, ${ov.active30} sur 30 jours · en ligne maintenant : ${ov.online} · parties en cours : ${ov.playing}.`, `• ${ov.users} kont (${ov.newUsers7} nouvo nan 7 jou) · aktif : ${ov.active1} jodi a, ${ov.active7} sou 7 jou, ${ov.active30} sou 30 jou · sou entènèt kounye a : ${ov.online} · pati k ap jwe : ${ov.playing}.`));
  if (hits.includes('wins')) {
    const v = ctx.wins;
    out.push('', T('Victoires (30 jours)', 'Viktwa (30 jou)'));
    v?.top?.length ? v.top.slice(0, 5).forEach((x, i) => out.push(T(`${i + 1}. ${x.prenom} @${x.pseudo} : ${plural(x.win, 'victoire')}, ${plural(x.loss, 'défaite')}`, `${i + 1}. ${x.prenom} @${x.pseudo} : ${x.win} viktwa, ${x.loss} pèt`))) : out.push(T('• Aucun résultat enregistré sur la période.', '• Pa gen rezilta sou peryòd la.'));
  }
  if (hits.includes('mod')) {
    const m = ctx.mod;
    out.push('', T('Modération', 'Moderasyon'), T(`• ${plural(m.signalements_ouverts, 'signalement ouvert', 'signalements ouverts')} · ${plural(m.blocages_30j, 'blocage')} en 30 jours.`, `• ${m.signalements_ouverts} siyalman louvri · ${m.blocages_30j} blokaj nan 30 jou.`));
    if (m.plus_signales_30j?.length) out.push(T(`• Les plus signalés (30 jours) : ${list(m.plus_signales_30j.map(x => `@${x.pseudo} (${x.n})`))}.`, `• Moun ki pi siyale (30 jou) : ${lst(m.plus_signales_30j.map(x => `@${x.pseudo} (${x.n})`))}.`));
  }
  if (hits.includes('health')) {
    const ers = snap.erreurs_7j || [];
    out.push('', T('Santé technique (7 jours)', 'Sante teknik (7 jou)'));
    if (ers.length) errorLines(ers, lang).forEach(l => out.push(`• ${l}`));
    else out.push(T('• Aucune erreur enregistrée sur 7 jours.', '• Pa gen okenn erè sou 7 jou.'));
    (snap.alertes || []).forEach(a => out.push(`• ${a.text}`));
    out.push(T('Détail et historique : Système → Journal des erreurs.', 'Detay ak istorik : Sistèm → Jounal erè.'));
  }
  if (hits.includes('feedback')) {
    const f = g30.filter(g => g.avis !== 'aucun');
    out.push('', T('Avis des joueurs (30 jours)', 'Avi jwè yo (30 jou)'));
    f.length ? f.forEach(g => out.push(`• ${g.jeu} : ${g.avis}`)) : out.push(T('• Aucun avis donné sur la période.', '• Pa gen avi sou peryòd la.'));
  }
  if (hits.includes('recs') || hits.includes('summary')) {
    const r = recommendations(snap, ctx.mod, lang);
    out.push('', T('Stratégies recommandées, par priorité', 'Estrateji nou rekòmande, pa priyorite'));
    r.length ? r.slice(0, 5).forEach((x, i) => out.push(recText(x, i, lang))) : out.push(T('Rien d\'urgent : les indicateurs sont stables.', 'Pa gen anyen ijan : endikatè yo estab.'));
  }
  if (conf === 'faible') out.push('', T('Prudence : avec si peu de parties, ces chiffres décrivent ce qui s\'est passé mais ne permettent pas encore de conclure.', 'Atansyon : ak tèlman ti pati, chif sa yo montre sa ki pase men yo pa pèmèt nou konkli toujou.'));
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

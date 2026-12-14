/* Français ↔ créole haïtien (kreyòl ayisyen).
   Les joueurs répondent dans la langue qui leur vient : « chen » vaut « chien », « machin » vaut « voiture ».
   sameAnswer(a, b) : vrai si deux réponses désignent la même chose (articles, accents, pluriels, petites fautes
   de frappe et équivalences français/créole). Utilisé pour valider automatiquement une proposition ; en cas de
   doute, c'est toujours l'autre joueur qui juge. */

// paires « français : créole » (plusieurs formes séparées par | ; la première de chaque côté est la forme courante)
const PAIRS = `
chien:chen|chyen;chat:chat|mimi;cheval:cheval|chwal;vache:bèf|vach|bef;boeuf:bèf;cochon:kochon;chèvre:kabrit;mouton:mouton;poule:poul;coq:kòk|kok;poussin:ti poul;canard:kanna;dinde:kodenn;oiseau:zwazo;poisson:pwason;crabe:krab;homard:woma;crevette:chevrèt|kribich;lambi:lanbi;âne:bourik;mulet:milèt;souris:sourit;rat:rat;lapin:lapen;serpent:koulèv|sèpan;lézard:zandolit|mabouya;grenouille:krapo|grenouy;tortue:tòti|toti;moustique:moustik|marengwen;mouche:mouch;fourmi:foumi;araignée:arenyen|zarenyen;papillon:papiyon;abeille:myèl|abèy;lion:lyon;tigre:tig;éléphant:elefan;singe:makak|senj;requin:reken;baleine:balèn;dauphin:dofen;
pain:pen;riz:diri;haricot:pwa;maïs:mayi;banane:bannann|fig;plantain:bannann;mangue:mango;avocat:zaboka;orange:zoranj;citron:sitwon;noix de coco:kokoye;coco:kokoye;ananas:anana;papaye:papay;pastèque:melon dlo;tomate:tomat;oignon:zonyon;ail:lay;piment:piman;sel:sèl;sucre:sik;café:kafe;lait:lèt;oeuf:ze;eau:dlo;jus:ji;viande:vyann;poulet:poul;porc:vyann kochon|griyo;griot:griyo;fromage:fwomaj;beurre:bè;huile:lwil;soupe:soup;soupe joumou:soup joumou;manioc:manyòk|kasav;cassave:kasav;igname:yanm;patate:patat;arachide:pistach;cacahuète:pistach;gâteau:gato;bonbon:sirèt|bonbon;glace:krèm;chocolat:chokola;bière:byè;rhum:wonm|kleren;vin:diven;
maison:kay;porte:pòt|pot;fenêtre:fenèt;chambre:chanm;lit:kabann;table:tab;chaise:chèz;cuisine:kizin;toilettes:twalèt;clé:kle;téléphone:telefòn|telefon|selilè;ordinateur:òdinatè|odinate;télévision:televizyon|tele;radio:radyo;livre:liv;cahier:kaye;stylo:plim|kreyon;crayon:kreyon;sac:sak;chaussure:soulye;chapeau:chapo;chemise:chemiz;pantalon:pantalon;robe:wòb;vêtement:rad;lunettes:linèt;montre:mont;bague:bag;argent:lajan;billet:biyè;bouteille:boutèy;verre:vè;assiette:asyèt;cuillère:kiyè;fourchette:fouchèt;couteau:kouto;marmite:chodyè;miroir:glas|miwa;savon:savon;brosse à dents:bwòs dan;parapluie:parapli;bougie:bouji;lampe:lanp;ballon:balon;guitare:gita;tambour:tanbou;
voiture:machin|oto;camion:kamyon;moto:moto;vélo:bisiklèt;bus:bis|otobis;tap tap:taptap;avion:avyon;bateau:bato;train:tren;route:wout|chemen;rue:lari;pont:pon;
école:lekòl|lekol;église:legliz;hôpital:lopital;marché:mache;plage:plaj;mer:lanmè|lanme;rivière:rivyè|larivyè;montagne:mòn|mon;arbre:pyebwa;fleur:flè;forêt:forè|rakbwa;jardin:jaden;soleil:solèy;lune:lalin;étoile:zetwal;ciel:syèl;pluie:lapli;vent:van;nuage:nwaj;feu:dife;terre:tè;pierre:wòch;sable:sab;ville:vil;pays:peyi;campagne:andeyò|pwovens;
tête:tèt;main:men;pied:pye;oeil:je;yeux:je;bouche:bouch;nez:nen;oreille:zòrèy|zorey;dent:dan;cheveux:cheve;coeur:kè;ventre:vant;bras:bra;jambe:janm;dos:do;
mère:manman;maman:manman;père:papa;papa:papa;frère:frè;soeur:sè;enfant:pitit|timoun;bébé:tibebe|bebe;grand-mère:grann;grand-père:granpapa;oncle:tonton;tante:matant;cousin:kouzen;ami:zanmi;amie:zanmi;mari:mari;femme:madanm|fanm;homme:gason|nonm;fille:fi|tifi;garçon:gason|tigason;
médecin:doktè|dokte;docteur:doktè;professeur:pwofesè|mèt;prof:pwofesè;policier:polis;chauffeur:chofè;cuisinier:kizinyè;chanteur:chantè;danseur:dansè;pasteur:pastè;prêtre:pè|prèt;marchande:machann;paysan:peyizan|abitan;pêcheur:pechè;
musique:mizik;danse:dans;chanson:chante|chanson;football:foutbòl|foutbol;jeu:jwèt;fête:fèt;carnaval:kanaval;vaudou:vodou;rara:rara;kompa:konpa;
rouge:wouj;bleu:ble;vert:vèt;jaune:jòn|jon;noir:nwa;blanc:blan;rose:woz;violet:vyolèt;marron:mawon;gris:gri;
amour:lanmou;paix:lapè;liberté:libète;joie:lajwa;travail:travay;argent liquide:kach|lajan kach;
oui:wi;non:non;bonjour:bonjou;merci:mèsi
`;

export const norm = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, ' ').replace(/[^a-z0-9 -]+/g, ' ').replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
// articles et déterminants : « le chien », « un chien », « yon chen », « chen an », « chen yo »
const FR_ART = /^(le|la|les|l|un|une|des|du|de|d|mon|ma|mes|ton|ta|tes|son|sa|ses)\s+/;
const HT_PRE = /^(yon|on|de|kek|kèk|ti)\s+/;
const HT_POST = /\s+(la|a|an|nan|lan|yo|sa|sa a|sila)$/;
export function core(t) {
  let s = norm(t);
  for (let i = 0; i < 2; i++) s = s.replace(FR_ART, '').replace(HT_PRE, '').replace(HT_POST, '');
  return s.replace(/(?<=[a-z]{4})(s|x)$/, '');   // pluriel français simple : chiens → chien, chevaux reste couvert par le dictionnaire
}

// chaque paire forme un concept ; un mot présent dans plusieurs paires relie leurs concepts (union)
const groups = new Map();
PAIRS.split(';').map(x => x.trim()).filter(Boolean).forEach(pair => {
  const ws = pair.replace(':', '|').split('|').map(core).filter(Boolean);
  const ids = new Set(ws.map(w => groups.get(w)).filter(x => x != null));
  const id = ids.size ? Math.min(...ids) : groups.size + 1;
  for (const w of ws) groups.set(w, id);
  for (const [w, g] of groups) if (ids.has(g)) groups.set(w, id);
});
export const conceptOf = t => groups.get(core(t)) ?? null;

function lev(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
// même réponse ? (même mot, même concept dans l'autre langue, ou petite faute de frappe sur un mot assez long)
export function sameAnswer(a, b) {
  const x = core(a), y = core(b);
  if (!x || !y) return false;
  if (x === y || x.replace(/ /g, '') === y.replace(/ /g, '')) return true;
  const cx = conceptOf(x), cy = conceptOf(y);
  if (cx != null && cx === cy) return true;
  const n = Math.min(x.length, y.length);
  return n >= 5 && lev(x, y) <= (n >= 8 ? 2 : 1);
}

/* Langue d'une phrase : créole haïtien ou français (mots-outils les plus fréquents). */
const HT_WORDS = new Set('mwen m ou w li nou yo se pa gen genyen ki kisa kiyes kiles kijan kouman konbyen poukisa kote kile pou nan ak avek sou yon sa a la an fe fè jwet jwèt moun pi plis mwens bay konnen vle ka kapab te ap pral deja toujou anpil ti kounye kounyea eske èske vin ale janm byen mal sak tout'.split(' '));
const FR_WORDS = new Set('je tu il elle nous vous ils elles est sont le la les un une des du de et ou mais pas plus moins quel quelle quels quelles quoi comment combien pourquoi qui que dans pour avec sur ce cette ces jeu jeux joueurs faut fait sont ont'.split(' '));
export function detectLang(t) {
  const w = norm(t).split(' ');
  let ht = 0, fr = 0;
  for (const x of w) { if (HT_WORDS.has(x)) ht++; if (FR_WORDS.has(x)) fr++; }
  return ht > fr ? 'ht' : 'fr';
}

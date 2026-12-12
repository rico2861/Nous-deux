/* Jeux P1 et P2 sur le moteur « en direct » (Livrable 3). Même principe que shared/live.js :
   des règles pures, sans base de données ni horloge. live.js appelle register() à son chargement
   (pas d'import dans l'autre sens : aucune dépendance circulaire). */

export function register(RULES, H) {
  const { akey, err, target, seeded, REACTIONS } = H;
  const get = (st, r, s, p) => st.ans[akey(r, s, p)] || null;
  const int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
  const sum = per => Object.values(per).reduce((x, y) => x + y, 0);
  const zero = st => Object.fromEntries(st.players.map(p => [p, 0]));
  const nul = st => Object.fromEntries(st.players.map(p => [p, null]));
  const txt = (v, a, b) => { const t = String(v ?? '').replace(/\s+/g, ' ').trim(); return t.length >= a && t.length <= b ? t : null; };
  const bad = m => ({ error: [400, 'INVALID_ANSWER', m] });
  const subj = (st, r) => st.players[r % st.players.length]; // rôle qui alterne à chaque manche
  const isFinal = (st, r) => r === st.n - 1;
  const norm = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/^(le|la|les|l'|un|une|des|du|de)\s*/, '').replace(/[^a-z0-9]+/g, ' ').trim().replace(/s$/, '');
  const countRes = (st, p, f) => st.results.filter(x => f(x, p)).length;
  // passer une manche : personne ne voit les réponses, aucun point (jeux 18+ et jeux de confidence)
  const drop = (st, r) => { const ans = {}; for (const [k, v] of Object.entries(st.ans)) if (!k.startsWith(r + ':') && !k.startsWith(r + '~')) ans[k] = v; return { ...st, ans }; };

  /* ================= 2. Tu m'aimerais encore si… — jusqu'où va ton attachement ? =================
     Le sujet (alterne) imagine une situation sur lui ; l'autre réagit en secret sur une échelle de 4 ;
     le sujet prédit. Exacte 100, à un rang 40. Cartes conséquence aux manches 3 et 4 (+50). Finale ×2 : chacun
     réagit pour l'autre et prédit sa réaction (200 / 80). Passer : rien pour personne. */
  RULES.wyl = {
    rounds: 7, steps: 2,
    duration: (r, st, s) => (s === 1 ? 15000 : isFinal(st, r) ? 25000 : 20000),
    options: () => 4, special: (r, st) => isFinal(st, r),
    needs(st, s, p) {
      const r = st.round;
      if (s === 0) return true;
      if (isFinal(st, r) || (r !== 2 && r !== 3)) return false;
      const A = target(st, subj(st, r)), x = get(st, r, 0, A);
      return !!x && !x.pass && get(st, r, 0, subj(st, r)) != null;
    },
    validate(st, uid, s, pl) {
      const r = st.round, S = subj(st, r), fin = isFinal(st, r);
      if (s === 0) {
        if (fin) { const c = Number(pl.choice), p = Number(pl.predict); if (!int(c, 0, 3) || !int(p, 0, 3)) return bad('Choisis ta réaction, puis devine la sienne.'); return { value: { c, predict: p } }; }
        if (uid === S) { const p = Number(pl.predict); if (!int(p, 0, 3)) return bad('Devine sa réaction.'); return { value: { predict: p } }; }
        if (pl.pass === true) return { value: { pass: true } };
        const c = Number(pl.choice); if (!int(c, 0, 3)) return bad('Choisis ta réaction.');
        return { value: { c } };
      }
      if (uid === S) { if (!['better', 'same', 'worse'].includes(pl.trend)) return bad('Meilleure, pareille ou pire ?'); return { value: { trend: pl.trend } }; }
      const c2 = Number(pl.choice); if (!int(c2, 0, 3)) return bad('Ta nouvelle réaction ?');
      return { value: { c2 } };
    },
    pub(st, uid, g) {
      const r = st.round, S = subj(st, r), A = target(st, S);
      return { subject: S, answerer: A, first: (st.step || 0) >= 1 ? { c: g(0, A)?.c ?? null, predict: g(0, S)?.predict ?? null } : null };
    },
    score({ st, r, get: g, final }) {
      const per = zero(st), a = nul(st), pred = {};
      if (final) {
        for (const p of st.players) a[p] = g(0, p)?.c ?? null;
        const preds = {};
        for (const p of st.players) {
          const o = target(st, p), x = g(0, p); preds[p] = x?.predict ?? null;
          if (!x || a[o] == null) continue;
          const d = Math.abs(x.predict - a[o]); per[p] += d === 0 ? 200 : d === 1 ? 80 : 0; pred[p] = d === 0;
        }
        return { points: sum(per), match: false, per, a, pred, wyl: { final: true, preds } };
      }
      const S = subj(st, r), A = target(st, S), x = g(0, A), y = g(0, S);
      const out = { subject: S, answerer: A, c: x ? (x.pass ? 'pass' : x.c) : null, predict: y?.predict ?? null };
      if (x && !x.pass && y) { const d = Math.abs(x.c - y.predict); per[S] += d === 0 ? 100 : d === 1 ? 40 : 0; pred[S] = d === 0; out.exact = d === 0; out.near = d === 1; }
      const c2 = g(1, A), tr = g(1, S);
      if (c2 && x && !x.pass) {
        out.c2 = c2.c2; out.trend = c2.c2 < x.c ? 'better' : c2.c2 === x.c ? 'same' : 'worse'; out.guess = tr?.trend ?? null;
        if (tr && tr.trend === out.trend) { per[S] += 50; out.consOk = true; }
      }
      if (out.c != null && out.c !== 'pass') a[A] = out.c;
      return { points: sum(per), match: false, per, a, pred, wyl: out };
    },
    revealMs: (res, st) => (st.rhythm === 'live' ? 4500 : 3000),
    duel: true,
    title: (total, st) => (H.duelWinner(st) ? 'Le plus intuitif' : 'Égalité parfaite'),
    extra(st) {
      const out = {};
      for (const p of st.players) out[p] = { exact: countRes(st, p, (x, q) => x.pred?.[q]), tries: countRes(st, p, (x, q) => x.pred && q in x.pred), cons: countRes(st, p, (x, q) => x.wyl?.consOk && x.wyl.subject === q) };
      out.winner = H.duelWinner(st);
      return out;
    },
  };

  /* ================= 3. Red flag ou green flag ? — le tribunal des comportements =================
     Vote secret (Green, Red, Ça dépend) + prédiction du vote de l'autre (+100, finale +200). Si les votes
     diffèrent, ou si une carte Avocat du diable est jouée (une par joueur, consommée seulement si les votes
     sont identiques), plaidoirie de 30 s (+20), puis verdict : « Tu m'as convaincu(e) » (+50, +80 pour l'avocat du diable). */
  const FL = ['G', 'R', 'D'];
  RULES.flag = {
    rounds: 7, steps: 3,
    setup: base => ({ devil: Object.fromEntries(base.players.map(p => [p, 1])), court: {} }),
    duration: (r, st, s) => [isFinal(st, r) ? 20000 : 20000, 30000, 10000][s],
    options: () => 3, special: (r, st) => isFinal(st, r),
    onStep(st, s) {
      if (s !== 1) return st;
      const r = st.round, v = p => get(st, r, 0, p);
      const votes = Object.fromEntries(st.players.map(p => [p, v(p)?.vote ?? null]));
      const cast = Object.values(votes).filter(Boolean);
      const differ = new Set(cast).size > 1;
      const devils = st.players.filter(p => v(p)?.devil && st.devil[p] > 0);
      const pleaders = {}; let devil = null, devilState = st.devil;
      if (differ) for (const p of st.players) { if (votes[p]) pleaders[p] = votes[p]; }
      else if (devils.length && cast.length === st.players.length) {
        devil = devils[0]; devilState = { ...st.devil, [devil]: 0 };
        for (const p of st.players) if (p !== devil) pleaders[p] = votes[p] === 'G' ? 'R' : votes[p] === 'R' ? 'G' : 'GR';
      }
      return { ...st, devil: devilState, court: { ...st.court, [r]: { votes, pleaders, devil, differ } } };
    },
    needs(st, s, p) {
      const r = st.round, c = st.court?.[r];
      if (s === 0) return true;
      if (!c) return false;
      if (s === 1) return p in c.pleaders;
      return convinceable(st, r, p).length > 0;
    },
    validate(st, uid, s, pl) {
      const r = st.round;
      if (s === 0) {
        const vote = FL.includes(pl.vote) ? pl.vote : FL[Number(pl.choice)];
        if (!FL.includes(vote) || !FL.includes(pl.predict)) return bad('Vote, puis devine le vote de l\'autre.');
        if (pl.devil === true && (isFinal(st, r) || !(st.devil[uid] > 0))) return { error: [409, 'CARD_USED', 'Ta carte Avocat du diable n\'est plus disponible.'] };
        return { value: { vote, predict: pl.predict, devil: pl.devil === true, c: FL.indexOf(vote) } };
      }
      if (s === 1) {
        if (pl.pass === true) return { value: { pass: true } };
        const side = st.court[r].pleaders[uid];
        const text = txt(pl.text, 10, 140); if (!text) return bad('Ton argument : 10 à 140 caractères.');
        const s2 = side === 'GR' ? (['G', 'R'].includes(pl.side) ? pl.side : null) : side;
        if (!s2) return bad('Quel camp défends-tu ?');
        return { value: { text, side: s2 } };
      }
      const ok = convinceable(st, r, uid);
      const by = Array.isArray(pl.convinced) ? pl.convinced.filter(x => ok.includes(x)) : pl.convinced === true ? ok : [];
      return { value: { by } };
    },
    pub(st, uid, g) {
      const r = st.round, step = st.step || 0, c = st.court?.[r];
      if (step === 0 || !c) return { devil: st.devil[uid] || 0 };
      const preds = Object.fromEntries(st.players.map(p => [p, g(0, p)?.predict ?? null]));
      const pleas = step >= 2 ? Object.fromEntries(st.players.map(p => [p, g(1, p)])) : null;
      return { devil: st.devil[uid] || 0, court: c, preds, pleas, canConvince: step === 2 ? convinceable(st, r, uid) : [] };
    },
    score({ st, r, get: g, final }) {
      const per = zero(st), a = nul(st), pred = {}, c = st.court?.[r] || { votes: {}, pleaders: {} };
      const k = final ? 2 : 1, convinced = {};
      for (const p of st.players) { const x = g(0, p); a[p] = x ? x.c : null; }
      for (const p of st.players) {
        const x = g(0, p), o = target(st, p);
        if (x && c.votes[o]) { pred[p] = x.predict === c.votes[o]; if (pred[p]) per[p] += 100 * k; }
        const plea = g(1, p); if (plea && !plea.pass) per[p] += 20;
      }
      for (const p of st.players) for (const q of g(2, p)?.by || []) { convinced[q] = (convinced[q] || 0) + 1; per[q] += c.devil && q !== c.devil ? 80 : 50; }
      const pleas = Object.fromEntries(st.players.map(p => [p, g(1, p)]));
      return { points: sum(per), match: !c.differ, per, a, pred, court: c, preds: Object.fromEntries(st.players.map(p => [p, g(0, p)?.predict ?? null])), pleas, convinced };
    },
    revealMs: (res, st) => (st.rhythm === 'live' ? (res.court?.differ || res.court?.devil ? 6000 : 3500) : 3000),
    duel: true,
    title: (total, st) => (H.duelWinner(st) ? 'Juge le plus intuitif' : 'Égalité parfaite'),
    extra(st) {
      const out = {};
      for (const p of st.players) out[p] = { right: countRes(st, p, (x, q) => x.pred?.[q]), convinced: st.results.reduce((n, x) => n + (x.convinced?.[p] || 0), 0), devil: st.devil[p] ? 0 : 1 };
      out.winner = H.duelWinner(st);
      return out;
    },
  };
  // les plaidoiries qui peuvent convaincre p : celles d'un autre camp que le sien, ou l'avocat du diable contre lui
  function convinceable(st, r, p) {
    const c = st.court?.[r]; if (!c) return [];
    return st.players.filter(q => q !== p && get(st, r, 1, q) && !get(st, r, 1, q).pass && (c.devil ? p === c.devil : c.votes[q] !== c.votes[p]));
  }

  /* ================= 5. Devine le chiffre — dans ma tête =================
     Le joueur dont c'est le tour fixe en secret une valeur de 0 à 10 ; l'autre a 3 essais guidés par
     « plus haut / plus bas ». Trouvé au 1er essai 300, au 2e 200, au 3e 100 ; à 1 près au dernier essai 50. */
  const NUM_PTS = [300, 200, 100];
  const numFound = (st, r, G, v) => { for (let k = 1; k <= 3; k++) if (get(st, r, k, G)?.g === v) return k; return 0; };
  RULES.guessnum = {
    rounds: 6, steps: 4,
    duration: (r, st, s) => (s === 0 ? 20000 : 15000),
    options: () => 11, special: () => false,
    needs(st, s, p) {
      const r = st.round, S = subj(st, r);
      if (s === 0) return p === S;
      const v = get(st, r, 0, S)?.v;
      if (v == null || p !== target(st, S)) return false;
      for (let k = 1; k < s; k++) if (get(st, r, k, p)?.g === v) return false;
      return true;
    },
    validate(st, uid, s, pl) {
      if (s === 0) { const v = Number(pl.value); if (!int(v, 0, 10)) return bad('Choisis un chiffre de 0 à 10.'); return { value: { v } }; }
      const g = Number(pl.value); if (!int(g, 0, 10)) return bad('Propose un chiffre de 0 à 10.');
      return { value: { g } };
    },
    pub(st, uid, g) {
      const r = st.round, S = subj(st, r), G = target(st, S), v = g(0, S)?.v ?? null, tries = [];
      for (let k = 1; k < (st.step || 0); k++) { const x = g(k, G); tries.push(x ? { g: x.g, hint: v == null ? null : x.g === v ? 'ok' : x.g < v ? 'up' : 'down' } : null); }
      return { setter: S, guesser: G, value: uid === S ? v : null, set: v != null, tries };
    },
    score({ st, r, get: g }) {
      const per = zero(st), a = nul(st), pred = {}, S = subj(st, r), G = target(st, S), v = g(0, S)?.v ?? null;
      const guesses = [1, 2, 3].map(k => g(k, G)?.g ?? null);
      let found = 0, near = false;
      if (v != null) {
        found = numFound(st, r, G, v);
        if (found) per[G] += NUM_PTS[found - 1];
        else if (guesses[2] != null && Math.abs(guesses[2] - v) === 1) { per[G] += 50; near = true; }
        pred[G] = !!found;
      }
      a[S] = v;
      return { points: sum(per), match: !!found, per, a, pred, num: { setter: S, guesser: G, v, guesses: found ? guesses.slice(0, found) : guesses, found, near } };
    },
    revealMs: () => 3500,
    duel: true,
    title: (total, st) => (H.duelWinner(st) ? 'Le plus télépathe' : 'Égalité parfaite'),
    extra(st) {
      const out = {};
      for (const p of st.players) { const mine = st.results.filter(x => x.num?.guesser === p && x.num.v != null); out[p] = { found: mine.filter(x => x.num.found).length, tries: mine.length, first: mine.filter(x => x.num.found === 1).length }; }
      out.winner = H.duelWinner(st);
      return out;
    },
  };

  /* ================= 8. Même longueur d'onde — connexion mentale =================
     Réponses libres et simultanées (40 caractères). Identiques après normalisation : accord automatique.
     Sinon, chacun dit si « c'est pareil » ; accord si tout le monde le dit. Accord 100 (×2 avec un pari,
     2 paris par partie), pari raté −50. Coopératif ; la finale vaut double. */
  RULES.sync = {
    rounds: 7, steps: 2,
    duration: (r, st, s) => (s === 0 ? (isFinal(st, r) ? 25000 : 20000) : 12000),
    options: () => 0, special: (r, st) => isFinal(st, r),
    needs(st, s, p) {
      const r = st.round;
      if (s === 0) return true;
      const t = st.players.map(q => get(st, r, 0, q));
      if (t.some(x => !x)) return false;
      if (new Set(t.map(x => norm(x.text))).size === 1) return false;
      return true;
    },
    validate(st, uid, s, pl) {
      if (s === 0) {
        const text = txt(pl.text, 1, 40); if (!text) return bad('Ta réponse : 1 à 40 caractères.');
        const bet = pl.bet === true;
        if (bet && st.results.filter(x => x.bets?.includes(uid)).length >= 2) return { error: [409, 'NO_BET_LEFT', 'Tu as déjà utilisé tes 2 paris.'] };
        return { value: { text, bet } };
      }
      if (typeof pl.same !== 'boolean') return bad('Pareil ou pas ?');
      return { value: { same: pl.same } };
    },
    pub(st, uid, g) {
      if ((st.step || 0) < 1) return null;
      return { answers: Object.fromEntries(st.players.map(p => [p, g(0, p)?.text ?? null])) };
    },
    score({ st, r, get: g, final }) {
      const a = nul(st), t = st.players.map(p => g(0, p));
      st.players.forEach((p, k) => { a[p] = t[k]?.text ?? null; });
      const all = t.every(Boolean), auto = all && new Set(t.map(x => norm(x.text))).size === 1;
      const match = auto || (all && st.players.every(p => g(1, p)?.same === true));
      const bets = st.players.filter(p => g(0, p)?.bet);
      const k = final ? 2 : 1;
      const points = match ? 100 * k * (bets.length ? 2 : 1) : bets.length ? -50 : 0;
      const streak = match ? st.score.streak + 1 : 0;
      return { points, match, streak, a, auto, bets, votes: Object.fromEntries(st.players.map(p => [p, g(1, p)?.same ?? null])) };
    },
    revealMs: () => 3500,
    title: total => (total >= 600 ? 'Télépathes certifiés' : total >= 300 ? 'Sur la même longueur d\'onde' : 'Deux esprits libres'),
    extra(st) { return { auto: st.results.filter(x => x.auto).length, bets: st.results.filter(x => x.bets?.length).length }; },
  };

  /* ================= 11. Énigmes et devinettes — le défi du cerveau =================
     30 s par énigme, réponses secrètes. Juste : 100 + jusqu'à 50 de vitesse (en direct). Indice : 2 mauvaises
     réponses retirées, points divisés par deux. Manche éclair finale : 12 s, points doublés. */
  RULES.riddle = {
    rounds: 7,
    setup: (base, { items = [] }) => ({ keys: items.map(it => (it && Number.isInteger(it.ok) ? it.ok : null)), hints: {} }),
    duration: (r, st) => (isFinal(st, r) ? 12000 : 30000),
    options: (st, it) => (it?.o || []).length, special: (r, st) => isFinal(st, r),
    validate(st, uid, s, pl, it) {
      const c = Number(pl.choice), removed = st.hints?.[st.round]?.[uid] || [];
      if (!int(c, 0, (it?.o || []).length - 1) || removed.includes(c)) return bad('Choisis une réponse.');
      return { value: { c, hint: removed.length > 0 } };
    },
    actions: {
      hint(st, uid, pl, now, items) {
        const r = st.round;
        if (st.phase !== 'open' || Number(pl.round) !== r) return err(409, 'WRONG_ROUND', 'Cette énigme n\'est plus ouverte.');
        if (isFinal(st, r)) return err(409, 'NO_HINT', 'Pas d\'indice pour la manche éclair.');
        if (get(st, r, 0, uid)) return err(409, 'ALREADY_ANSWERED', 'Tu as déjà répondu.');
        if (st.hints?.[r]?.[uid]) return { state: st };
        const n = (items[r]?.o || []).length, ok = st.keys?.[r];
        const wrong = Array.from({ length: n }, (_, i) => i).filter(i => i !== ok);
        const x = Math.floor(seeded(st.ver * 7 + r, uid.length) * wrong.length);
        const removed = [wrong[x], wrong[(x + 1) % wrong.length]];
        return { state: { ...st, hints: { ...st.hints, [r]: { ...(st.hints?.[r] || {}), [uid]: removed } }, ver: st.ver + 1 } };
      },
    },
    pub(st, uid) { return { removed: st.hints?.[st.round]?.[uid] || [], final: isFinal(st, st.round) }; },
    score({ st, r, get: g, final, live }) {
      const per = zero(st), a = nul(st), pred = {}, ok = st.keys?.[r], dur = RULES.riddle.duration(r, st);
      for (const p of st.players) {
        const x = g(0, p); a[p] = x ? x.c : null;
        if (!x || x.c !== ok) { pred[p] = false; continue; }
        let pts = 100 + (live && x.ms != null ? Math.round(50 * Math.max(0, 1 - x.ms / dur)) : 0);
        if (x.hint) pts = Math.round(pts / 2);
        per[p] = pts * (final ? 2 : 1); pred[p] = true;
      }
      return { points: sum(per), match: st.players.every(p => pred[p]), per, a, pred, ok, hints: st.hints?.[r] || {} };
    },
    revealMs: () => 3500,
    duel: true,
    title: (total, st) => (H.duelWinner(st) ? 'Le cerveau du duo' : 'Égalité parfaite'),
    extra(st) {
      const out = {};
      for (const p of st.players) out[p] = { right: countRes(st, p, (x, q) => x.pred?.[q]), hints: countRes(st, p, (x, q) => x.hints?.[q]) };
      out.winner = H.duelWinner(st);
      return out;
    },
  };

  /* ================= 14. Défi photo — chasse à l'instant =================
     5 défis. 90 s pour envoyer sa photo (vérifiée par le serveur), puis chacun note celle de l'autre de 1 à 5 étoiles.
     Photo envoyée +20, puis 20 points par étoile reçue (moyenne si plusieurs juges). Galerie en fin de partie. */
  RULES.photo = {
    rounds: 5, steps: 2,
    duration: (r, st, s) => (s === 0 ? 90000 : 20000),
    options: () => 0, special: (r, st) => isFinal(st, r),
    photoStep: (st, uid) => ((st.step || 0) === 0 ? 0 : -1),
    needs(st, s, p) {
      if (s === 0) return true;
      return st.players.some(q => q !== p && get(st, st.round, 0, q)?.media);
    },
    validate(st, uid, s, pl) {
      if (s === 0) {
        if (pl.pass === true) return { value: { pass: true } };
        if (typeof pl.media !== 'string' || !pl.trusted) return { error: [400, 'PHOTO_REQUIRED', 'Envoie une photo.'] };
        return { value: { media: pl.media, caption: String(pl.caption || '').trim().slice(0, 140) } };
      }
      const others = st.players.filter(q => q !== uid && get(st, st.round, 0, q)?.media);
      const stars = typeof pl.stars === 'number' && others.length === 1 ? { [others[0]]: pl.stars } : pl.stars || {};
      const out = {};
      for (const q of others) { if (!int(stars[q], 1, 5)) return bad('Donne de 1 à 5 étoiles.'); out[q] = stars[q]; }
      return { value: { stars: out, emoji: REACTIONS.includes(pl.emoji) ? pl.emoji : null } };
    },
    pub(st, uid, g) {
      if ((st.step || 0) < 1) return null;
      return { photos: Object.fromEntries(st.players.filter(p => p !== uid).map(p => [p, g(0, p)])) };
    },
    score({ st, get: g }) {
      const per = zero(st), a = nul(st), stars = {}, photos = {};
      for (const p of st.players) {
        const x = g(0, p); photos[p] = x && !x.pass ? { media: x.media, caption: x.caption } : null;
        if (!photos[p]) continue;
        per[p] += 20;
        const got = st.players.map(q => g(1, q)?.stars?.[p]).filter(Number.isInteger);
        if (got.length) { stars[p] = got.reduce((x2, y) => x2 + y, 0) / got.length; per[p] += Math.round(stars[p] * 20); }
      }
      return { points: sum(per), match: false, per, a, photos, stars };
    },
    revealMs: (res, st) => (st.rhythm === 'live' ? 6000 : 3000),
    duel: true,
    title: (total, st) => (H.duelWinner(st) ? 'L\'œil d\'or' : 'Égalité parfaite'),
    extra(st) {
      const out = {};
      for (const p of st.players) { const s = st.results.map(x => x.stars?.[p]).filter(x => x != null); out[p] = { sent: countRes(st, p, (x, q) => x.photos?.[q]), avg: s.length ? Math.round(10 * s.reduce((x, y) => x + y, 0) / s.length) / 10 : null, five: s.filter(x => x >= 5).length }; }
      out.winner = H.duelWinner(st);
      return out;
    },
  };

  /* ================= 15. Pose-moi une question — la question interdite =================
     6 tours, sans score. Celui qui demande tire 3 cartes thématiques et en choisit une, ou joue sa carte
     interdite (une par partie : une question profonde, qu'on ne peut pas passer). L'autre répond, puis on peut
     relancer une fois, et l'autre répond à la relance. */
  RULES.askme = {
    rounds: 6, steps: 4, noScore: true,
    setup: (base, { items = [] }) => ({ deck: items.map(it => ({ cards: it.cards || [], forbidden: it.forbidden || null })), forbid: Object.fromEntries(base.players.map(p => [p, 1])), asks: {} }),
    duration: (r, st, s) => [30000, 90000, 45000, 60000][s],
    options: () => 0, special: () => false,
    onStep(st, s) {
      if (s !== 1) return st;
      const r = st.round, A = subj(st, r), x = get(st, r, 0, A), d = st.deck[r] || { cards: [] };
      const forb = !!x?.forbidden && !!d.forbidden;
      const card = forb ? { theme: 'Carte interdite', q: d.forbidden } : d.cards[x?.card ?? 0] || d.cards[0] || { theme: '', q: 'Raconte-moi ta journée.' };
      return { ...st, forbid: forb ? { ...st.forbid, [A]: 0 } : st.forbid, asks: { ...st.asks, [r]: { asker: A, answerer: target(st, A), ...card, forbidden: forb } } };
    },
    needs(st, s, p) {
      const r = st.round, A = subj(st, r), B = target(st, A);
      if (s === 0) return p === A;
      if (s === 1) return p === B;
      if (s === 2) { const x = get(st, r, 1, B); return p === A && !!x && !x.pass; }
      const y = get(st, r, 2, A); return p === B && !!y?.text;
    },
    validate(st, uid, s, pl) {
      const r = st.round;
      if (s === 0) {
        if (pl.forbidden === true) { if (!st.forbid[uid]) return { error: [409, 'CARD_USED', 'Tu as déjà joué ta carte interdite.'] }; return { value: { forbidden: true } }; }
        const c = Number(pl.card); if (!int(c, 0, 2)) return bad('Choisis une carte.'); return { value: { card: c } };
      }
      if (s === 1 || s === 3) {
        if (pl.pass === true) { if (s === 1 && st.asks[r]?.forbidden) return { error: [409, 'NO_PASS', 'La carte interdite ne se passe pas.'] }; return { value: { pass: true } }; }
        const text = txt(pl.text, 1, 400); if (!text) return bad('Ta réponse : 1 à 400 caractères.'); return { value: { text } };
      }
      if (pl.none === true) return { value: { none: true } };
      const text = txt(pl.text, 3, 200); if (!text) return bad('Ta relance : 3 à 200 caractères.');
      return { value: { text } };
    },
    pub(st, uid, g) {
      const r = st.round, A = subj(st, r), B = target(st, A), step = st.step || 0;
      const out = { asker: A, answerer: B, forbid: st.forbid[uid] || 0 };
      if (step === 0 && uid === A) out.cards = st.deck[r]?.cards || [];
      if (step >= 1) out.ask = st.asks[r];
      if (step >= 2) out.answer = g(1, B);
      if (step >= 3) out.relance = g(2, A);
      return out;
    },
    score({ st, r, get: g }) {
      const ask = st.asks[r] || null, A = subj(st, r), B = target(st, A);
      return { points: 0, match: false, per: zero(st), a: nul(st), ask, answer: g(1, B), relance: g(2, A), reply: g(3, B) };
    },
    revealMs: (res, st) => (st.rhythm === 'live' ? 7000 : 3500),
    talk: false,
    title: () => 'Merci pour vos confidences',
    extra(st) {
      const out = {};
      for (const p of st.players) out[p] = { answered: st.results.filter(x => x.ask?.answerer === p && x.answer?.text).length, relances: st.results.filter(x => x.ask?.asker === p && x.relance?.text).length, forbidden: st.forbid[p] ? 0 : 1 };
      return out;
    },
  };

  /* ================= 6. Test de fidélité — le choix de confiance =================
     Chacun choisit sa réaction à une situation ambiguë et prédit celle de l'autre. Prédiction juste +100
     (finale +200). Explication facultative. Aucun choix n'est jamais qualifié de « bon » ou de « mauvais ». */
  RULES.fid = {
    rounds: 7,
    duration: (r, st) => (isFinal(st, r) ? 25000 : 20000),
    options: (st, it) => (it?.o || []).length, special: (r, st) => isFinal(st, r),
    validate(st, uid, s, pl, it) {
      const n = (it?.o || []).length, c = Number(pl.choice), p = Number(pl.predict);
      if (!int(c, 0, n - 1) || !int(p, 0, n - 1)) return bad('Ta réaction, puis devine la sienne.');
      return { value: { c, predict: p } };
    },
    score({ st, get: g, final }) {
      const per = zero(st), a = nul(st), pred = {};
      for (const p of st.players) a[p] = g(0, p)?.c ?? null;
      for (const p of st.players) { const x = g(0, p), o = target(st, p); if (!x || a[o] == null) continue; pred[p] = x.predict === a[o]; if (pred[p]) per[p] += 100 * (final ? 2 : 1); }
      const same = st.players.every(p => a[p] != null && a[p] === a[st.players[0]]);
      return { points: sum(per), match: same, per, a, pred, preds: Object.fromEntries(st.players.map(p => [p, g(0, p)?.predict ?? null])) };
    },
    revealMs: (res, st) => (st.rhythm === 'live' ? 5000 : 3000),
    talk: true, canTalk: () => true, talkMax: 140,
    duel: true,
    title: (total, st) => (H.duelWinner(st) ? 'Celui qui lit le mieux l\'autre' : 'Égalité parfaite'),
    extra(st) {
      const out = {};
      for (const p of st.players) out[p] = { right: countRes(st, p, (x, q) => x.pred?.[q]) };
      out.same = st.results.filter(x => x.match).length;
      out.winner = H.duelWinner(st);
      return out;
    },
  };

  /* ================= 4. Date night M.A.S.H. — le rendez-vous surprise =================
     Coopératif. 3 cartes de contrainte (budget, lieu, moment) cadrent la soirée. 7 étapes : choix secrets
     + veto (2 par joueur). Même choix +100. Choix différents : négociation (se rallier : +50), sinon roue du
     destin (0). Deux imprévus remplacent un choix retenu. À la fin : le récit du rendez-vous. */
  RULES.mash = {
    rounds: 7, steps: 2,
    setup: (base, { items = [], rand = Math.random }) => ({ cards: items[0]?.cards || null, events: items.map(it => it?.event || null), vetoes: Object.fromEntries(base.players.map(p => [p, 2])), plan: {}, seed: Math.floor(rand() * 2 ** 31) }),
    duration: (r, st, s) => (s === 0 ? 20000 : 15000),
    options: () => 4, special: (r, st) => !!st.events?.[r] || isFinal(st, r),
    onStep(st, s) {
      if (s !== 1) return st;
      const r = st.round, ch = {}, vetoes = { ...st.vetoes }, hit = [];
      for (const p of st.players) { const x = get(st, r, 0, p); ch[p] = x ? x.c : null; }
      const eliminated = new Set();
      for (const p of st.players) {
        const v = get(st, r, 0, p)?.veto;
        if (v == null) continue;
        if (st.players.some(q => q !== p && ch[q] === v)) { eliminated.add(v); vetoes[p] = Math.max(0, vetoes[p] - 1); hit.push([p, v]); }
      }
      const picks = [...new Set(Object.values(ch).filter(c => c != null))];
      const remaining = picks.filter(c => !eliminated.has(c));
      let retained = null, how = null;
      if (picks.length === 0) { retained = Math.floor(seeded(st.seed, r * 10 + 1) * 4); how = 'roue'; }
      else if (remaining.length === 1) { retained = remaining[0]; how = picks.length === 1 && !hit.length ? 'accord' : 'veto'; }
      else if (remaining.length === 0) { const rest = [0, 1, 2, 3].filter(c => !eliminated.has(c)); retained = rest[Math.floor(seeded(st.seed, r * 10 + 2) * rest.length)]; how = 'roue'; }
      return { ...st, vetoes, plan: { ...st.plan, [r]: { ch, hit, remaining, retained, how } } };
    },
    needs(st, s, p) {
      if (s === 0) return true;
      const pl = st.plan?.[st.round];
      return !!pl && pl.retained == null && pl.remaining.includes(pl.ch[p]);
    },
    validate(st, uid, s, pl) {
      if (s === 0) {
        const c = Number(pl.choice); if (!int(c, 0, 3)) return bad('Choisis une option.');
        let veto = pl.veto == null ? null : Number(pl.veto);
        if (veto != null) { if (!int(veto, 0, 3) || veto === c) return bad('Ton veto vise une autre option que ton choix.'); if (!(st.vetoes[uid] > 0)) return { error: [409, 'NO_VETO', 'Plus de veto.'] }; }
        return { value: { c, veto } };
      }
      if (typeof pl.rally !== 'boolean') return bad('Tu te rallies, ou tu gardes ton choix ?');
      return { value: { rally: pl.rally } };
    },
    pub(st, uid) { const pl = st.plan?.[st.round]; return { vetoes: st.vetoes[uid] ?? 0, cards: st.cards, event: st.events?.[st.round] || null, plan: (st.step || 0) >= 1 ? pl : null }; },
    score({ st, r, get: g }) {
      const pl = { ...(st.plan?.[r] || { ch: {}, hit: [], remaining: [] }) };
      let points = 0, how = pl.how, retained = pl.retained, last = null;
      if (retained == null) {
        const rallied = st.players.filter(p => g(1, p)?.rally);
        const keep = pl.remaining.filter(c => !st.players.some(p => rallied.includes(p) && pl.ch[p] === c));
        if (rallied.length && keep.length === 1) { retained = keep[0]; how = 'ralliement'; points = 50; last = st.players.find(p => pl.ch[p] === retained); }
        else { retained = pl.remaining[Math.floor(seeded(st.seed, r * 10 + 3) * pl.remaining.length)]; how = 'roue'; }
      } else if (how === 'accord') points = 100;
      if (how === 'veto') last = st.players.find(p => pl.ch[p] === retained) || null;
      const event = st.events?.[r] || null, before = retained;
      if (event) { const rest = [0, 1, 2, 3].filter(c => c !== retained); retained = rest[Math.floor(seeded(st.seed, r * 10 + 4) * rest.length)]; points = 0; how = 'imprévu'; last = null; }
      const a = { ...pl.ch };
      return { points, match: how === 'accord', streak: how === 'accord' ? st.score.streak + 1 : 0, a, mash: { retained, how, before, event, hit: pl.hit, last } };
    },
    revealMs: (res, st) => (st.rhythm === 'live' ? (res.mash?.event ? 5500 : 4000) : 3000),
    title: total => (total >= 500 ? 'Le duo parfait' : total >= 250 ? 'Un rendez-vous bien négocié' : 'Un rendez-vous plein de surprises'),
    extra(st) {
      const out = { lastword: Object.fromEntries(st.players.map(p => [p, st.results.filter(x => x.mash?.last === p).length])), retained: st.results.map(x => x.mash?.retained ?? null), cards: st.cards };
      return out;
    },
  };

  /* ================= 12. Les 36 questions — les six portes =================
     Sans score. 6 portes de 6 questions (mode court : 2 par porte, 12 questions). Avant chaque porte, chacun
     confirme qu'il veut continuer ; un seul « pas maintenant » termine la partie en douceur. */
  RULES.q36 = {
    rounds: 36, steps: 2, noScore: true,
    introMs: 40000,
    onReady(st, uid, pl) { return { state: { ...st, short: { ...(st.short || {}), [uid]: pl.short === true } } }; },
    start(st) {
      const short = st.players.some(p => st.short?.[p]);
      const plan = short ? [0, 3, 8, 11, 13, 16, 21, 22, 24, 27, 30, 32] : Array.from({ length: 36 }, (_, i) => i);
      return { ...st, plan, n: plan.length, isShort: short };
    },
    duration: (r, st, s) => (s === 0 ? 30000 : 180000),
    options: () => 0, special: (r, st) => doorStart(st, r),
    onStep(st, s) {
      if (s !== 1) return st;
      const r = st.round;
      if (doorStart(st, r) && st.players.some(p => get(st, r, 0, p)?.go === false)) return { ...st, stopped: r, skipped: { ...(st.skipped || {}), [r]: true } };
      return st;
    },
    needs(st, s) { return s === 0 ? doorStart(st, st.round) : true; },
    validate(st, uid, s, pl) {
      if (s === 0) { if (typeof pl.go !== 'boolean') return bad('On ouvre la porte ?'); return { value: { go: pl.go } }; }
      if (pl.pass === true) return { value: { pass: true } };
      const text = txt(pl.text, 1, 600); if (!text) return bad('Ta réponse : 1 à 600 caractères.');
      return { value: { text } };
    },
    pub(st, uid, g) { return { door: doorOf(st, st.round), item: st.plan?.[st.round] ?? st.round, doorStart: doorStart(st, st.round) }; },
    over: st => st.stopped != null,
    score({ st, r, get: g }) {
      const answers = Object.fromEntries(st.players.map(p => [p, g(1, p)]));
      return { points: 0, match: false, per: zero(st), a: nul(st), item: st.plan?.[r] ?? r, door: doorOf(st, r), answers, stopped: st.stopped === r };
    },
    revealMs: (res, st) => (st.rhythm === 'live' ? 9000 : 3500),
    title: st => 'Les six portes',
    extra(st) { return { stopped: st.stopped ?? null, short: !!st.isShort, doors: st.results.length ? doorOf(st, st.results[st.results.length - 1].r) + 1 : 0 }; },
  };
  function doorOf(st, r) { const it = st.plan?.[r] ?? r; return Math.floor(it / 6); }
  function doorStart(st, r) { return r === 0 || doorOf(st, r) !== doorOf(st, r - 1); }

  /* ================= 21. Flirt entre crush — la tension monte =================
     18+, sans score. Limite secrète (la plus douce des deux) et intensité qui monte (doux, doux, intime, intime,
     audacieux, audacieux). Celui qui demande choisit une question parmi 3, ou écrit la sienne ; les tours 3 et 5
     sont des missions. L'autre répond et dit l'effet que ça lui fait (sourire, rougir, trouble) ; celui qui a
     demandé le devine. Passer ou baisser l'intensité : toujours possible, sans justification. */
  const FL_PLAN = [0, 0, 1, 1, 2, 2];
  const flTier = (st, r) => st.roundTier?.[r] ?? 0;
  RULES.flirt = {
    rounds: 6, steps: 2, noScore: true,
    introMs: 40000,
    setup: (base, { items = [] }) => ({ deck: items.map(it => ({ tiers: it.tiers || [[it.q]], mission: it.mission || null })), fl: {} }),
    onReady: (...a) => RULES.wyrhot.onReady(...a),
    start: st => RULES.wyrhot.start(st),
    onOpen: (st, r) => ({ ...st, roundTier: { ...(st.roundTier || {}), [r]: Math.min(FL_PLAN[r] ?? 2, st.cap ?? 0) } }),
    duration: (r, st, s) => (s === 0 ? 30000 : 75000),
    options: () => 0, special: (r, st) => !!st.deck?.[r]?.mission,
    onStep(st, s) {
      if (s !== 1) return st;
      const r = st.round, A = subj(st, r), d = st.deck[r] || {}, t = flTier(st, r), x = get(st, r, 0, A);
      const mission = d.mission ? d.mission[t] : null;
      const q = mission || (x?.text ? x.text : (d.tiers?.[t] || [])[x?.pick ?? 0] || 'Qu\'est-ce qui te fait craquer chez moi ?');
      return { ...st, fl: { ...st.fl, [r]: { asker: A, answerer: target(st, A), q, mission: !!mission, own: !!x?.text, tier: t } } };
    },
    needs(st, s, p) {
      const r = st.round, A = subj(st, r);
      if (s === 0) return p === A && !st.deck?.[r]?.mission;
      return true;
    },
    validate(st, uid, s, pl) {
      const r = st.round, A = subj(st, r);
      if (s === 0) {
        if (pl.text != null) { const text = txt(pl.text, 5, 200); if (!text) return bad('Ta question : 5 à 200 caractères.'); return { value: { text } }; }
        const k = Number(pl.pick); if (!int(k, 0, 2)) return bad('Choisis une question.'); return { value: { pick: k } };
      }
      if (uid === A) { const p = Number(pl.predict); if (!int(p, 0, 2)) return bad('Devine l\'effet que ça va lui faire.'); return { value: { predict: p } }; }
      if (pl.pass === true) return { value: { pass: true } };
      const text = txt(pl.text, 1, 300), heat = Number(pl.heat);
      if (!text || !int(heat, 0, 2)) return bad('Ta réponse, puis l\'effet que la question t\'a fait.');
      return { value: { text, heat } };
    },
    actions: {
      skip(st, uid, pl) {
        if (st.phase !== 'open' || Number(pl.round) !== st.round) return err(409, 'WRONG_ROUND', 'Ce tour n\'est plus ouvert.');
        return { state: { ...drop(st, st.round), skipped: { ...(st.skipped || {}), [st.round]: true }, ver: st.ver + 1 } };
      },
      lower(st) {
        if (st.phase === 'results' || st.phase === 'intro') return err(409, 'NOT_NOW', 'Pas maintenant.');
        if ((st.cap ?? 0) === 0) return { state: st };
        const cap = st.cap - 1, r = st.round;
        let next = { ...st, cap, lowered: (st.lowered || 0) + 1, ver: st.ver + 1 };
        if (st.phase === 'open' && flTier(st, r) > cap) {
          next = { ...next, roundTier: { ...next.roundTier, [r]: cap } };
          // question déjà posée à un palier trop haut : le tour est passé ; sinon, les questions proposées baissent d'un cran
          if ((st.step || 0) >= 1) next = { ...drop(next, r), skipped: { ...(next.skipped || {}), [r]: true } };
        }
        return { state: next };
      },
    },
    pub(st, uid, g) {
      const r = st.round, A = subj(st, r), step = st.step || 0, t = flTier(st, r);
      const out = { asker: A, answerer: target(st, A), tier: t, mission: !!st.deck?.[r]?.mission };
      if (step === 0 && uid === A) out.choices = st.deck[r]?.tiers?.[t] || [];
      if (step >= 1) out.fl = st.fl[r];
      return out;
    },
    score({ st, r, get: g }) {
      const per = zero(st), a = nul(st), pred = {};
      if (st.skipped?.[r]) return { points: 0, match: false, per, a, skipped: true, tier: flTier(st, r) };
      const f = st.fl[r] || {}, ans = f.answerer ? g(1, f.answerer) : null, pr = f.asker ? g(1, f.asker) : null;
      const right = !!(ans && !ans.pass && pr && pr.predict === ans.heat);
      if (f.asker) pred[f.asker] = right;
      return { points: 0, match: right, per, a, pred, fl: f, answer: ans, predict: pr?.predict ?? null, tier: flTier(st, r) };
    },
    revealMs: (res, st) => (st.rhythm === 'live' ? 7000 : 3500),
    talk: true, canTalk: () => true, talkMax: 140,
    title: () => 'La tension monte',
    extra(st) {
      const out = {};
      for (const p of st.players) out[p] = { right: countRes(st, p, (x, q) => x.pred?.[q]), blush: st.results.filter(x => x.fl?.answerer === p && x.answer?.heat >= 1).length, missions: st.results.filter(x => x.fl?.mission && x.fl.answerer === p && x.answer?.text).length };
      out.skipped = st.results.filter(x => x.skipped).length; out.lowered = st.lowered || 0;
      return out;
    },
  };
}

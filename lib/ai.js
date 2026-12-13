// Analyse de la relation avec l'API Claude (facultatif : ANTHROPIC_API_KEY).
import { MODES, MODE, range, itemOf, labelOf, compute } from '../shared/content.js';

export const aiReady = () => !!process.env.ANTHROPIC_API_KEY;

export async function analyze(game, players) {
  const m = MODE[game.mode], r = compute(game, players);
  const lines = range(game.qs.length).map(i => `Q${i + 1}. ${itemOf(game, i).q}\n` + players.map(p => {
    const v = p.ans?.[i];
    if (v == null) return `- ${p.name} : pas de réponse`;
    const extra = m.k === 'know' ? ` (devine pour l'autre : ${itemOf(game, i).o[v.g]})` : '';
    return `- ${p.name} : ${labelOf(game, players, i, v)}${extra}`;
  }).join('\n')).join('\n');

  const prompt = `Tu analyses une partie du jeu de couple « ${m.t} ». Joueurs : ${players.map(p => p.name).join(', ')}.
Scores calculés : ${JSON.stringify({ principal: r.headline, label: r.label, paires: r.pairs, individuels: r.per })}.
Réponses :
${lines}

Écris en français, ton chaleureux mais honnête et réaliste. Base-toi uniquement sur ces réponses, n'invente rien, n'exagère pas. Si les réponses sont peu nombreuses ou légères, dis-le et reste modéré. Pour la fidélité, précise que des réponses à un jeu ne prouvent rien. Aucun emoji.
Réponds uniquement en JSON : {"score": entier 0-100 (la qualité de la relation telle que ces réponses la montrent), "titre": "5 mots max", "resume": "2 ou 3 phrases", "forces": ["2 ou 3 points"], "a_travailler": ["1 ou 2 points"], "conseil": "une action concrète à faire cette semaine", "prochain_jeu": "un de ces jeux : ${MODES.map(x => x.t).join(', ')}"}`;

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5', max_tokens: 1200, messages: [{ role: 'user', content: prompt }] }),
  });
  if (!res.ok) throw new Error('Analyse indisponible (' + res.status + ')');
  const data = await res.json();
  const text = (data.content || []).map(c => c.text || '').join('');
  const json = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
  const clean = s => String(s ?? '').slice(0, 600);
  return {
    score: Math.max(0, Math.min(100, Math.round(Number(json.score) || 0))),
    titre: clean(json.titre), resume: clean(json.resume),
    forces: (json.forces || []).slice(0, 4).map(clean), a_travailler: (json.a_travailler || []).slice(0, 3).map(clean),
    conseil: clean(json.conseil), prochain_jeu: clean(json.prochain_jeu),
  };
}

/* Appel générique à Claude pour le centre d'intelligence (analyses agrégées, portraits avec consentement).
   Renvoie { text, usage } ; usage sert au suivi réel des coûts (jetons). */
export async function askClaude(system, prompt, max = 1500) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5', max_tokens: max, system, messages: [{ role: 'user', content: prompt }] }),
  });
  if (!res.ok) throw new Error('IA indisponible (' + res.status + ')');
  const data = await res.json();
  return { text: (data.content || []).map(c => c.text || '').join('').trim(), usage: data.usage || {} };
}

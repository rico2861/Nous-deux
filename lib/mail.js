// Emails : envoi SMTP (Gmail ou autre) et modèles personnalisés aux couleurs de l'application.
import nodemailer from 'nodemailer';
import { logError } from './logs.js';

let transporter = null;
const smtpReady = () => !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
const resendReady = () => !!process.env.RESEND_API_KEY;
export const mailReady = () => smtpReady() || resendReady();
// valeur d'environnement nettoyée : espaces et guillemets autour retirés (copier-coller depuis un .env)
const env = k => String(process.env[k] ?? '').trim().replace(/^(["'])(.*)\1$/, '$2').trim();
const APP = () => env('APP_NAME') || 'Nous deux';

function tx() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env('SMTP_HOST'),
      port: Number(env('SMTP_PORT') || 587),
      secure: env('SMTP_SECURE') === 'true',
      auth: { user: env('SMTP_USER'), pass: env('SMTP_PASS').replace(/\s+/g, '') },
    });
  }
  return transporter;
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const F = "font-family:'Helvetica Neue',Helvetica,Arial,sans-serif";

/* ---------- briques ---------- */
const p = t => `<p style="margin:0 0 14px;font-size:16px;line-height:1.6;color:#3b3540;${F}">${esc(t)}</p>`;
const button = (label, url) => `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0 8px"><tr><td bgcolor="#4f46e5" style="border-radius:999px;background:#4f46e5;background-image:linear-gradient(135deg,#4f46e5,#4338ca)"><a href="${esc(url)}" style="display:inline-block;padding:15px 30px;color:#ffffff;text-decoration:none;font-weight:bold;font-size:16px;${F}">${esc(label)}</a></td></tr></table><p style="margin:6px 0 0;font-size:12px;color:#8a838f;word-break:break-all;${F}">Le bouton ne marche pas ? Copie ce lien : ${esc(url)}</p>`;
const highlight = (big, small) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 18px"><tr><td align="center" style="background:#eef2ff;border-radius:18px;padding:20px"><div style="font-size:34px;font-weight:800;letter-spacing:.04em;color:#4f46e5;${F}">${esc(big)}</div>${small ? `<div style="font-size:13px;color:#8a838f;margin-top:4px;${F}">${esc(small)}</div>` : ''}</td></tr></table>`;
const bars = rows => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 18px">${rows.map(r => `<tr><td style="padding:6px 0;font-size:14px;color:#3b3540;${F}" width="42%">${esc(r.n)}</td><td style="padding:6px 8px"><div style="background:#f1eaec;border-radius:9px;height:10px"><div style="background:#4f46e5;border-radius:9px;height:10px;width:${Math.max(2, Math.min(100, r.v))}%"></div></div></td><td align="right" style="font-size:14px;font-weight:bold;color:#3b3540;${F}" width="48">${r.v}%</td></tr>`).join('')}</table>`;
const list = (title, items) => items?.length ? `<p style="margin:0 0 6px;font-weight:bold;font-size:15px;color:#221d26;${F}">${esc(title)}</p><ul style="margin:0 0 16px;padding-left:20px;color:#3b3540;font-size:15px;line-height:1.6;${F}">${items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>` : '';

function layout({ preheader, title, body, footer }) {
  const app = esc(APP()), url = esc(process.env.APP_URL || '');
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#f7f4f2">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader || title)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#f7f4f2"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td bgcolor="#4f46e5" style="background:#4f46e5;background-image:linear-gradient(135deg,#4f46e5,#4338ca);border-radius:24px 24px 0 0;padding:28px 30px">
<div style="font-size:28px;font-weight:800;color:#ffffff;${F}">${app}</div>
<div style="font-size:12px;letter-spacing:3px;text-transform:uppercase;color:#c7d2fe;margin-top:4px;${F}">Play · Connect · Compete</div></td></tr>
<tr><td bgcolor="#ffffff" style="background:#ffffff;border-radius:0 0 24px 24px;padding:30px">
<h1 style="margin:0 0 16px;font-size:24px;line-height:1.25;color:#221d26;${F}">${esc(title)}</h1>
${body}
</td></tr>
<tr><td align="center" style="padding:20px 10px;font-size:12px;line-height:1.6;color:#8a838f;${F}">${footer ? esc(footer) + '<br>' : ''}${url ? `<a href="${url}" style="color:#4f46e5;text-decoration:none">${app}</a> · ` : ''}Email envoyé par ${app}.</td></tr>
</table></td></tr></table></body></html>`;
}

const strip = html => html.replace(/<br>/g, '\n').replace(/<\/(p|div|tr|li|h1)>/g, '\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\n{3,}/g, '\n\n').trim();
const make = (subject, opts) => { const html = layout(opts); return { subject, html, text: strip(html) }; };

/* ---------- modèles ---------- */
export const templates = {
  // briefing quotidien de l'administrateur (chiffres réels + synthèse de l'IA si elle est configurée)
  briefing: r => make(`Briefing Nous deux · ${r.key}`, {
    preheader: `${r.totals.parties} parties, ${r.totals.terminees} terminées, ${r.alerts.length} alerte(s).`, title: 'Ton briefing du jour',
    body: highlight(String(r.totals.parties), `parties en 24 h · ${r.totals.terminees} terminées · ${r.totals.joueurs} joueurs actifs`)
      + list('Les plus joués', r.top.map(g => `${g.title} : ${g.n}`)) + list('Alertes', r.alerts.map(a => a.text))
      + (r.text ? r.text.split(/\n{2,}/).slice(0, 12).map(p).join('') : ''),
    footer: 'Envoyé chaque matin par le centre d\'intelligence.',
  }),
  // relance personnalisée d'un joueur qui a des parties en cours (bouton de l'administration)
  nudge: x => {
    const card = g => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 12px"><tr><td style="background:${g.mine ? '#eef2ff' : '#f7f4f2'};border-radius:16px;padding:16px 18px;border-left:4px solid ${g.mine ? '#4f46e5' : '#e2dadd'}">`
      + `<div style="font-size:16px;font-weight:bold;color:#221d26;${F}">${esc(g.title)}${g.with ? ` <span style="font-weight:normal;color:#8a838f">avec ${esc(g.with)}</span>` : ''}</div>`
      + `<div style="font-size:14px;color:#3b3540;margin:4px 0 10px;${F}">${g.mine ? `<b style="color:#4f46e5">${esc(g.line)}</b>` : esc(g.line)} <span style="color:#8a838f">(dernière action ${esc(g.ago)})</span></div>`
      + `<a href="${esc(g.url)}" style="display:inline-block;padding:9px 18px;border-radius:999px;background:#4f46e5;color:#ffffff;text-decoration:none;font-weight:bold;font-size:14px;${F}">${g.mine ? 'Jouer maintenant' : 'Voir la partie'}</a></td></tr></table>`;
    const extra = [`Tu es au niveau ${x.level.level} (${x.level.name}).`, x.weekly ? `Défi de la semaine : ${x.weekly.t} (${x.weekly.got} / ${x.weekly.n}).` : null].filter(Boolean);
    return make(x.subject, {
      preheader: x.intro, title: `Coucou ${x.prenom} !`,
      body: p(x.intro) + x.games.map(card).join('') + p(extra.join(' ')) + button(x.games[0]?.mine ? 'Reprendre ma partie' : 'Ouvrir Nous deux', x.games[0]?.url || process.env.APP_URL || '/')
        + `<p style="margin:18px 0 0;font-size:12px;color:#8a838f;${F}">Tu reçois ce rappel parce que tu as une partie en cours. <a href="${esc(x.stop)}" style="color:#8a838f">Ne plus recevoir ces rappels</a>.</p>`,
      footer: 'Au plus un rappel par jour, seulement quand une partie t\'attend.',
    });
  },
  verify: (u, link) => make(`${u.prenom}, confirme ton email`, {
    preheader: 'Un clic et ton compte est prêt.', title: `Bienvenue ${u.prenom} !`,
    body: p('Ton compte est créé. Il ne reste qu\'une étape : confirmer ton adresse email. Tu pourras ensuite recevoir tes invitations et tes résultats de partie.') + button('Confirmer mon email', link),
    footer: 'Ce lien est valable 3 jours. Si tu n\'as pas créé de compte, ignore simplement ce message.',
  }),
  welcome: u => make(`Ton compte ${APP()} est prêt`, {
    preheader: 'Choisis un jeu et invite ton amour.', title: `C'est parti, ${u.prenom} !`,
    body: p('Ton email est confirmé. Voici comment jouer :') +
      `<ol style="margin:0 0 16px;padding-left:20px;color:#3b3540;font-size:15px;line-height:1.7;${F}"><li>Choisis un jeu : test de fidélité, Tu me connais, les 36 questions…</li><li>Envoie le lien d'invitation à ton amour.</li><li>Répondez chacun de votre côté, puis découvrez vos réponses et votre score.</li></ol>` +
      button('Lancer une partie', process.env.APP_URL || '/'),
  }),
  reset: (u, link) => make('Choisis un nouveau mot de passe', {
    preheader: 'Ce lien est valable 1 heure.', title: 'Nouveau mot de passe',
    body: p(`Bonjour ${u.prenom}, tu as demandé à changer ton mot de passe. Clique sur le bouton pour en choisir un nouveau.`) + button('Choisir un nouveau mot de passe', link),
    footer: 'Ce lien est valable 1 heure. Si ce n\'est pas toi, ignore ce message : ton mot de passe reste le même.',
  }),
  passwordChanged: u => make('Ton mot de passe a été changé', {
    preheader: 'Simple information de sécurité.', title: 'Mot de passe modifié',
    body: p(`Bonjour ${u.prenom}, le mot de passe de ton compte vient d'être changé.`) + p('Si c\'est bien toi, tout va bien. Sinon, utilise tout de suite « Mot de passe oublié » pour reprendre la main sur ton compte.'),
  }),
  invite: ({ from, gameTitle, gameDesc, gameId, link }) => make(`${from.prenom} t'invite à jouer à « ${gameTitle} »`, {
    preheader: `${from.prenom} t'attend pour une partie.`, title: `${from.prenom} t'invite à jouer`,
    body: p(`${from.prenom} ${from.nom} t'attend sur ${APP()} pour une partie de « ${gameTitle} ».`) + p(gameDesc) + highlight(gameId, 'Code de la partie') +
      p('Chacun répond de son côté, sur son téléphone. Les réponses se révèlent quand vous avez répondu tous les deux.') + button('Rejoindre la partie', link),
    footer: 'Crée ton compte ou connecte-toi : tu entreras directement dans la partie.',
  }),
  results: ({ u, gameTitle, gameId, names, headline, label, verdict, rows, analysis, link }) => make(`Vos résultats : ${gameTitle}`, {
    preheader: headline != null ? `${headline} % ${label} pour ${names}.` : `Les réponses de ${names}.`, title: `${u.prenom}, voici vos résultats`,
    body: p(`Partie ${gameId} de « ${gameTitle} » avec ${names}.`) + (headline != null ? highlight(headline + ' %', `${label} · ${verdict}`) : '') + (rows.length ? bars(rows) : '') +
      (analysis ? `<div style="background:#221d26;border-radius:18px;padding:20px;margin:6px 0 18px"><p style="margin:0 0 8px;font-weight:bold;font-size:17px;color:#ffffff;${F}">${esc(analysis.titre || 'Analyse de la relation')}</p><p style="margin:0;font-size:15px;line-height:1.6;color:#e9e3ea;${F}">${esc(analysis.resume)}</p></div>` + list('Vos forces', analysis.forces) + list('À travailler ensemble', analysis.a_travailler) + (analysis.conseil ? p('Conseil : ' + analysis.conseil) : '') : '') +
      button('Voir toutes vos réponses', link),
    footer: 'Un jeu pour mieux se connaître : les scores ne prouvent rien, ils ouvrent la discussion.',
  }),
};

export async function sendMail(to, mail) {
  if (!mailReady()) return false; // état visible dans Admin → Outils (santé du système)
  const from = env('RESEND_FROM') || env('SMTP_FROM') || env('SMTP_USER');
  // Adresse affichée pour les réponses (ex. NousDeux@gmail.com), quel que soit le compte qui envoie.
  const replyTo = env('MAIL_REPLY_TO') || undefined;
  // 1) Resend (API HTTP, plus rapide) ; 2) repli SMTP si Resend refuse (ex. domaine non vérifié)
  if (resendReady()) {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + env('RESEND_API_KEY'), 'content-type': 'application/json' },
      body: JSON.stringify({ from, to: [to], ...(replyTo ? { reply_to: replyTo } : {}), subject: mail.subject, html: mail.html, text: mail.text }),
    }).catch(e => ({ ok: false, status: 0, text: async () => e.message }));
    if (r.ok) return true;
    logError({ level: 'warning', message: `Resend a refusé l'envoi (HTTP ${r.status}) : ${(await r.text()).slice(0, 200)}`, path: '/interne/mail', status: r.status });
    if (!smtpReady()) return false;
  }
  await tx().sendMail({ from: env('SMTP_FROM') || env('SMTP_USER'), replyTo, to, subject: mail.subject, html: mail.html, text: mail.text });
  return true;
}

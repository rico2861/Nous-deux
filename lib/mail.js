// Envoi d'emails par SMTP (Gmail ou autre), réglé uniquement par les variables d'environnement.
import nodemailer from 'nodemailer';

let transporter = null;
export const mailReady = () => !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

function tx() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: String(process.env.SMTP_SECURE || 'false') === 'true',
      auth: { user: process.env.SMTP_USER, pass: String(process.env.SMTP_PASS).replace(/\s+/g, '') },
    });
  }
  return transporter;
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Mise en page commune : texte simple, un bouton, couleurs du jeu.
export function layout({ title, lines = [], button, link, foot }) {
  const html = `<!doctype html><html><body style="margin:0;background:#fbf9f4;font-family:Arial,Helvetica,sans-serif;color:#21352b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" style="max-width:520px;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #e4e8e1">
<tr><td style="background:#ffd56b;padding:22px 24px;font-size:26px;font-weight:bold;color:#2a2414">Nous deux</td></tr>
<tr><td style="padding:24px">
<h1 style="font-size:22px;margin:0 0 14px">${esc(title)}</h1>
${lines.map(l => `<p style="font-size:16px;line-height:1.55;margin:0 0 12px">${esc(l)}</p>`).join('')}
${button && link ? `<p style="margin:22px 0"><a href="${esc(link)}" style="background:#21352b;color:#ffffff;text-decoration:none;padding:14px 22px;border-radius:12px;font-weight:bold;display:inline-block">${esc(button)}</a></p><p style="font-size:13px;color:#5f7267;word-break:break-all">Ou copie ce lien : ${esc(link)}</p>` : ''}
${foot ? `<p style="font-size:13px;color:#5f7267;margin-top:20px">${esc(foot)}</p>` : ''}
</td></tr></table></td></tr></table></body></html>`;
  const text = [title, '', ...lines, ...(link ? ['', `${button} : ${link}`] : []), ...(foot ? ['', foot] : [])].join('\n');
  return { html, text };
}

export async function sendMail(to, subject, content) {
  if (!mailReady()) { console.warn('[nous-deux] SMTP non configuré, email non envoyé :', subject); return false; }
  await tx().sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER, to, subject, html: content.html, text: content.text });
  return true;
}

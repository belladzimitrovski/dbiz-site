// Contact form and chat → email via Resend.
// Runs as a Netlify Function at /.netlify/functions/contact, so the Resend key never reaches the browser.
//
// Environment variables (Netlify → Project configuration → Environment variables):
//   RESEND_API_KEY   the key from resend.com (starts with "re_")                       — required
//   CONTACT_EMAIL    where enquiries go (comma-separated for several)                 — optional, defaults below
//   RESEND_FROM      sender, e.g. "DBIZ <site@b-dbiz.co.il>"                          — optional;
//                    until a domain is verified in Resend, onboarding@resend.dev can only
//                    send to the email the Resend account was opened with

const DEFAULT_TO = 'b7101136@gmail.com';
const DEFAULT_FROM = 'DBIZ אתר <onboarding@resend.dev>';

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (ch) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
));
const clip = (value, max) => String(value ?? '').trim().slice(0, max);
const looksLikeEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

const row = (label, value) => value
  ? `<tr><td style="padding:8px 0;color:#5f6d69;width:120px;vertical-align:top">${label}</td>` +
    `<td style="padding:8px 0;color:#14211f;font-weight:600;white-space:pre-wrap">${escapeHtml(value)}</td></tr>`
  : '';

export default async (req) => {
  if (req.method !== 'POST') return json(405, { ok: false, error: 'method not allowed' });

  const key = process.env.RESEND_API_KEY;
  if (!key) return json(500, { ok: false, error: 'server is missing RESEND_API_KEY' });

  let body = {};
  try { body = await req.json(); } catch { body = {}; }

  // Bots fill every field, people never see this one: pretend it worked and drop it
  if (clip(body.website, 200)) return json(200, { ok: true });

  const name = clip(body.name, 120);
  const phone = clip(body.phone, 40);
  const email = clip(body.email, 160);
  const message = clip(body.message, 4000);
  const source = clip(body.source, 40);
  const fromChat = source === 'DBIZ Chat';
  const fromQuote = source === 'DBIZ Quote Tool';
  if (!name || (!phone && !email)) return json(400, { ok: false, error: 'name and a phone or email are required' });

  const when = new Date().toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem' });
  const title = fromQuote ? 'נרשם חדש למחולל הצעות המחיר' : fromChat ? 'שאלה מהצ׳אט באתר' : 'פנייה חדשה מהאתר';
  const messageLabel = fromQuote ? 'פרטים' : fromChat ? 'השאלה' : 'מה קורה בעסק';
  const origin = fromQuote ? 'מחולל הצעות המחיר' : fromChat ? 'הצ׳אט' : 'טופס צרו קשר';
  const html = `
<div dir="rtl" style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#ffffff;border:1px solid #e3e6e1;border-radius:16px">
  <h2 style="margin:0 0 4px;color:#0b6e70;font-size:20px">${title}</h2>
  <p style="margin:0 0 18px;color:#5f6d69;font-size:13px">${escapeHtml(when)}</p>
  <table style="width:100%;border-collapse:collapse;font-size:15px">
    ${row('שם', name)}
    ${row('טלפון', phone)}
    ${row('מייל', email)}
    ${row(messageLabel, message)}
  </table>
  <p style="margin:22px 0 0;color:#5f6d69;font-size:12px">נשלח מ${origin} באתר b-dbiz.co.il</p>
</div>`;
  const text = [`${title} (${when})`, `שם: ${name}`, phone && `טלפון: ${phone}`, email && `מייל: ${email}`,
    message && `${messageLabel}: ${message}`].filter(Boolean).join('\n');

  const mail = {
    from: process.env.RESEND_FROM || DEFAULT_FROM,
    to: (process.env.CONTACT_EMAIL || DEFAULT_TO).split(',').map((s) => s.trim()).filter(Boolean),
    subject: `${title}: ${name}`,
    html,
    text,
  };
  // Replying to the notification goes straight to the person who wrote
  if (looksLikeEmail(email)) mail.reply_to = email;

  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(mail),
    });
    if (!r.ok) {
      console.error('Resend error', r.status, await r.text());
      return json(502, { ok: false, error: 'email provider rejected the message' });
    }
    return json(200, { ok: true });
  } catch (err) {
    console.error('Resend request failed', err);
    return json(502, { ok: false, error: 'could not reach email provider' });
  }
};

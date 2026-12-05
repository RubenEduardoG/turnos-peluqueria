// K-len · Edge Function "avisar-plataforma"
// Manda al administrador de K-len los avisos de platform_outbox (por ahora:
// "se registró un negocio nuevo") por email, por WhatsApp (CallMeBot) y por push.
// La dispara un Database Webhook de Supabase cada vez que entra un aviso.
// Sólo procesa la cola: no recibe datos de afuera, así que llamarla de más no hace daño.
//
// Secretos (Supabase → Edge Functions → Secrets):
//   RESEND_API_KEY     la clave de tu cuenta de resend.com (gratis)
//   AVISOS_FROM        opcional. Sin dominio propio dejá el de prueba:
//                      "K-len <onboarding@resend.dev>" (sólo manda a tu propio email de Resend)
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT  opcionales, para el push
//   WHATSAPP_AVISOS    opcional, para recibir un WhatsApp: tu número con código de país
//                      (+5491153286242) y la clave de CallMeBot separados por coma:
//                      "+5491153286242,123456". La clave se pide gratis en callmebot.com.
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY los pone Supabase solo.
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3';

const RESEND = Deno.env.get('RESEND_API_KEY') ?? '';
const FROM = Deno.env.get('AVISOS_FROM') ?? 'K-len <onboarding@resend.dev>';
const [WA_TEL, WA_KEY] = (Deno.env.get('WHATSAPP_AVISOS') ?? '').split(',').map((x) => x.trim());
const VAPID_PUB = Deno.env.get('VAPID_PUBLIC_KEY') ?? '';
const VAPID_PRIV = Deno.env.get('VAPID_PRIVATE_KEY') ?? '';
if (VAPID_PUB && VAPID_PRIV) {
  webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT') ?? 'mailto:avisos@k-len.app', VAPID_PUB, VAPID_PRIV);
}
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

function html(title: string, body: string, url: string) {
  return `<!doctype html><html lang="es"><body style="margin:0;background:#F4F2FA;font-family:Arial,Helvetica,sans-serif;color:#1A1530">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:18px;overflow:hidden">
<tr><td style="background:#1A1530;padding:18px 24px;color:#ffffff;font-size:22px;font-weight:bold">K<span style="color:#FF7A59">-</span>len</td></tr>
<tr><td style="padding:24px">
<h1 style="margin:0 0 10px;font-size:20px;line-height:1.3">${esc(title)}</h1>
<p style="margin:0 0 22px;font-size:15px;line-height:1.5;color:#4A4466">${esc(body)}</p>
<a href="${esc(url)}" style="display:inline-block;background:#FF7A59;color:#1A1530;text-decoration:none;font-weight:bold;font-size:16px;padding:14px 26px;border-radius:12px">Ver y aceptar</a>
<p style="margin:22px 0 0;font-size:12px;color:#8A84A3">Para aceptar tenés que estar dentro de K-len con tu cuenta de administrador.</p>
</td></tr></table></td></tr></table></body></html>`;
}

Deno.serve(async () => {
  const { data: cola, error } = await db
    .from('platform_outbox')
    .select('id, title, body, url, attempts')
    .is('sent_at', null)
    .lt('attempts', 5)
    .order('id')
    .limit(20);
  if (error) return new Response(error.message, { status: 500 });
  if (!cola?.length) return Response.json({ enviados: 0 });

  const { data: dest } = await db.rpc('_plataforma_destinatarios');
  const emails = ((dest ?? []) as { email: string }[]).map((d) => d.email);
  const { data: subs } = await db.from('platform_push_subscriptions').select('id, endpoint, p256dh, auth');

  let enviados = 0;
  for (const n of cola) {
    const url = n.url || 'https://k-len.pages.dev/#/plataforma';
    let ok = false, err = '';
    if (RESEND && emails.length) {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${RESEND}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: FROM, to: emails, subject: n.title, html: html(n.title, n.body, url), text: `${n.body}\n\n${url}` }),
      });
      if (r.ok) ok = true; else err = `email ${r.status}: ${(await r.text()).slice(0, 200)}`;
    }
    if (WA_TEL && WA_KEY) {
      try {
        const q = new URLSearchParams({ phone: WA_TEL, apikey: WA_KEY, text: `${n.title}\n${n.body}\n${url}` });
        const r = await fetch(`https://api.callmebot.com/whatsapp.php?${q}`);
        if (r.ok) ok = true; else err = err || `whatsapp ${r.status}`;
      } catch (e) { err = err || `whatsapp: ${String((e as Error).message ?? e).slice(0, 150)}`; }
    }
    if (VAPID_PUB && VAPID_PRIV) {
      for (const s of subs ?? []) {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            JSON.stringify({ title: n.title, body: n.body, url, tag: 'klen-plataforma' }), { TTL: 86400 });
          ok = true;
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) await db.from('platform_push_subscriptions').delete().eq('id', s.id);
          err = err || String((e as Error).message ?? e).slice(0, 200);
        }
      }
    }
    if (ok) {
      await db.from('platform_outbox').update({ sent_at: new Date().toISOString(), last_error: null }).eq('id', n.id);
      enviados++;
    } else {
      await db.from('platform_outbox').update({ attempts: n.attempts + 1, last_error: err || 'sin email ni push configurados' }).eq('id', n.id);
    }
  }
  return Response.json({ enviados, pendientes: cola.length - enviados });
});

// K-len · Edge Function "enviar-avisos"
// Envía las notificaciones push pendientes de notification_queue (reservas,
// cancelaciones, ofertas de lista de espera) y borra suscripciones vencidas.
// La dispara un Database Webhook de Supabase cada vez que entra un aviso en
// notification_queue (con la clave de servicio que pone el propio webhook).
// Sólo procesa la cola: llamarla de más no hace daño.
//
// Secretos (Supabase → Edge Functions → Secrets):
//   VAPID_PUBLIC_KEY     la pública (también va en platform_settings.vapid_public)
//   VAPID_PRIVATE_KEY    la privada: SÓLO acá, nunca en la app
//   VAPID_SUBJECT        mailto:tu-email@dominio
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY los pone Supabase solo.
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3';

const VAPID_OK = !!(Deno.env.get('VAPID_PUBLIC_KEY') && Deno.env.get('VAPID_PRIVATE_KEY'));
if (VAPID_OK) {
  webpush.setVapidDetails(
    Deno.env.get('VAPID_SUBJECT') ?? 'mailto:avisos@k-len.app',
    Deno.env.get('VAPID_PUBLIC_KEY')!,
    Deno.env.get('VAPID_PRIVATE_KEY')!,
  );
}
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

type Sub = { id: string; endpoint: string; p256dh: string; auth: string };

Deno.serve(async () => {
  if (!VAPID_OK) return new Response('faltan las claves VAPID en los secretos', { status: 503 });
  const { data: cola, error } = await db
    .from('notification_queue')
    .select('id, shop_id, customer_id, to_admin, kind, title, body, url, attempts')
    .is('sent_at', null)
    .lt('attempts', 5)
    .order('id')
    .limit(100);
  if (error) return new Response(error.message, { status: 500 });

  let enviados = 0, fallidos = 0;
  for (const n of cola ?? []) {
    const tabla = n.to_admin ? 'admin_push_subscriptions' : 'push_subscriptions';
    const q = db.from(tabla).select('id, endpoint, p256dh, auth');
    const { data: subs } = n.to_admin ? await q.eq('shop_id', n.shop_id) : await q.eq('customer_id', n.customer_id);
    const payload = JSON.stringify({ title: n.title, body: n.body, url: n.url ?? '/', tag: n.kind });
    let ok = false, ultimoError = '';
    for (const s of (subs ?? []) as Sub[]) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 3600 });
        ok = true;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await db.from(tabla).delete().eq('id', s.id); // el celular dio de baja el permiso
        ultimoError = String((e as Error).message ?? e).slice(0, 300);
      }
    }
    if (ok || !(subs ?? []).length) {
      await db.from('notification_queue').update({ sent_at: new Date().toISOString(), last_error: ok ? null : 'sin suscripciones' }).eq('id', n.id);
      ok ? enviados++ : fallidos++;
    } else {
      await db.from('notification_queue').update({ attempts: n.attempts + 1, last_error: ultimoError }).eq('id', n.id);
      fallidos++;
    }
  }
  return Response.json({ enviados, fallidos });
});

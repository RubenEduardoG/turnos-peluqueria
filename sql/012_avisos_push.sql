-- =====================================================================
-- 012 · Envío de notificaciones push cada minuto
-- Antes:
--   1. Publicar la Edge Function supabase/functions/enviar-avisos
--   2. Cargarle sus secretos (AVISOS_SECRETO, VAPID_*)
--   3. Habilitar las extensiones pg_cron y pg_net (Database → Extensions)
-- Reemplazá TU-PROYECTO y TU-SECRETO antes de pegarlo. No subas este archivo
-- con el secreto real al repositorio.
-- No se prueba en el Postgres local.
-- =====================================================================

create extension if not exists pg_net;

select cron.schedule('klen-enviar-avisos', '* * * * *', $$
  select net.http_post(
    url     := 'https://TU-PROYECTO.supabase.co/functions/v1/enviar-avisos',
    headers := jsonb_build_object('Authorization', 'Bearer TU-SECRETO', 'Content-Type', 'application/json'),
    body    := '{}'::jsonb
  ) where exists (select 1 from public.notification_queue where sent_at is null and attempts < 5)
$$);

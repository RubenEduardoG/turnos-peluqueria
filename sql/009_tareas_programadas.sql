-- =====================================================================
-- 009 · Tareas programadas (Supabase Cron / pg_cron)
-- Habilitar antes: Integrations → Cron (o Database → Extensions → pg_cron).
-- No se prueba en el Postgres local.
-- =====================================================================

create extension if not exists pg_cron;

select cron.schedule('turnos-procesar-vencimientos', '* * * * *',
                     $$select public._procesar_vencimientos()$$);

select cron.schedule('turnos-limpiar-avisos', '17 4 * * 1',
                     $$delete from public.notification_queue where sent_at < now() - interval '7 days'$$);

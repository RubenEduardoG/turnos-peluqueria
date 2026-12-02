-- =====================================================================
-- 018 · Configuración pública de la app
-- La clave PÚBLICA de las notificaciones (VAPID) vive en la base, no en el
-- código: la app la lee al abrir y se puede cambiar sin publicar de nuevo.
-- La clave PRIVADA nunca va acá: sólo en los secretos de las Edge Functions.
-- =====================================================================
alter table public.platform_settings
  add column vapid_public text check (vapid_public is null or vapid_public ~ '^[A-Za-z0-9_-]{80,100}$');

create function public.config_publica() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('vapid_public', vapid_public) from platform_settings where id
$$;
revoke execute on function public.config_publica() from public;
grant execute on function public.config_publica() to anon, authenticated;

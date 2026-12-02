-- =====================================================================
-- 019 · Apagar los avisos en un celular
-- El dueño (o el administrador de K-len) puede desactivar las notificaciones
-- de un celular sin tocar las de los demás.
-- =====================================================================
create function public.admin_quitar_push(p_endpoint text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  n int;
begin
  if public.my_shop_id() is null then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  delete from admin_push_subscriptions
   where shop_id = public.my_shop_id() and user_id = auth.uid() and endpoint = p_endpoint;
  get diagnostics n = row_count;
  return jsonb_build_object('quitados', n);
end $$;

create function public.super_quitar_push(p_endpoint text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  n int;
begin
  perform public._require_platform_admin();
  delete from platform_push_subscriptions where user_id = auth.uid() and endpoint = p_endpoint;
  get diagnostics n = row_count;
  return jsonb_build_object('quitados', n);
end $$;

revoke execute on function public.admin_quitar_push(text), public.super_quitar_push(text) from public, anon, authenticated;
grant execute on function public.admin_quitar_push(text), public.super_quitar_push(text) to authenticated;

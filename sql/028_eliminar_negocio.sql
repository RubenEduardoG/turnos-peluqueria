-- =====================================================================
-- 028 · El administrador de la plataforma elimina un negocio
--   Para registros falsos o negocios que se dan de baja. Borra el negocio
--   completo (turnos, clientes, caja, equipo, servicios) y las cuentas de
--   su dueño y profesionales, así ese email se puede volver a registrar.
--   Nunca borra la cuenta de un administrador de la plataforma.
--   Hay que escribir la dirección del negocio (su slug) para confirmar.
-- =====================================================================
create or replace function public.super_eliminar_negocio(p_shop_id uuid, p_confirmacion text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  s       public.shops;
  v_users uuid[];
begin
  perform public._require_platform_admin();
  select * into s from shops where id = p_shop_id;
  if not found then raise exception 'NEGOCIO_INEXISTENTE'; end if;
  if lower(btrim(coalesce(p_confirmacion, ''))) is distinct from s.slug then
    raise exception 'FALTA_CONFIRMACION';
  end if;

  perform pg_advisory_xact_lock(hashtext('shop:' || s.id::text));
  select coalesce(array_agg(m.user_id), '{}') into v_users
    from shop_members m
   where m.shop_id = s.id
     and not exists (select 1 from platform_admins a where a.user_id = m.user_id);

  delete from offers      where shop_id = s.id;
  delete from freed_slots where shop_id = s.id;
  delete from payments    where shop_id = s.id;
  delete from agenda      where shop_id = s.id;   -- antes que profesionales y clientes
  delete from shops       where id = s.id;        -- el resto cae en cascada
  delete from auth.users  where id = any (v_users);

  return jsonb_build_object('ok', true, 'nombre', s.business_name, 'cuentas_borradas', coalesce(array_length(v_users, 1), 0));
end $$;

revoke all on function public.super_eliminar_negocio(uuid, text) from public, anon;
grant execute on function public.super_eliminar_negocio(uuid, text) to authenticated;

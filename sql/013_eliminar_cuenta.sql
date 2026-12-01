-- =====================================================================
-- 013 · Eliminar mi cuenta (lo exige Google Play para apps con cuentas)
--   * Dueño: borra su negocio completo (turnos, clientes, caja, equipo,
--     servicios, fotos registradas) y su usuario.
--   * Profesional del equipo: deja el negocio y se borra su usuario.
--   Hay que escribir ELIMINAR para confirmar: no tiene vuelta atrás.
-- =====================================================================
create function public.eliminar_mi_cuenta(p_confirmacion text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_uid  uuid := auth.uid();
  v_shop uuid;
begin
  if v_uid is null then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  if p_confirmacion is distinct from 'ELIMINAR' then raise exception 'FALTA_CONFIRMACION' using errcode = 'P0001'; end if;

  select shop_id into v_shop from shop_members where user_id = v_uid and role = 'owner';
  if v_shop is not null then
    perform pg_advisory_xact_lock(hashtext('shop:' || v_shop::text));
    delete from offers      where shop_id = v_shop;
    delete from freed_slots where shop_id = v_shop;
    delete from payments    where shop_id = v_shop;
    delete from agenda      where shop_id = v_shop;   -- antes que profesionales y clientes
    delete from shops       where id = v_shop;        -- el resto cae en cascada
  end if;
  delete from shop_members    where user_id = v_uid;
  update professionals set user_id = null where user_id = v_uid;
  delete from platform_admins where user_id = v_uid;
  delete from auth.users      where id = v_uid;
  return jsonb_build_object('ok', true, 'negocio_eliminado', v_shop is not null);
end $$;

revoke all on function public.eliminar_mi_cuenta(text) from public, anon;
grant execute on function public.eliminar_mi_cuenta(text) to authenticated;

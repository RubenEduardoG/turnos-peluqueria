-- =====================================================================
-- 026 · Revisión de seguridad (diciembre 2026)
--   1. Un dueño no puede vincular la cuenta de otra persona a un profesional
--      (solo se vincula aceptando una invitación) y my_professional_id()
--      solo cuenta si la persona sigue siendo miembro de ese negocio.
--   2. Los teléfonos y nombres de clientes solo los lee el dueño por tabla;
--      los profesionales los siguen viendo en su agenda (por las funciones).
--   3. Freno a reservas masivas sin cuenta: máximo 4 turnos activos por
--      teléfono si el negocio no puso otro límite, y máximo 30 reservas
--      online por negocio cada 10 minutos.
--   4. Freno a registros falsos: máximo 10 negocios nuevos por hora en toda
--      la plataforma (el administrador no tiene límite).
--   5. Los avisos push solo se mandan a servidores de push conocidos
--      (Google, Mozilla, Microsoft, Apple), no a cualquier dirección.
--   6. Funciones internas de trigger sin permiso de ejecución pública.
-- =====================================================================

-- 1 ------------------------------------------------------------------
revoke insert on public.professionals from authenticated;
grant insert (id, shop_id, name, photo_path, active, sort_order, created_at) on public.professionals to authenticated;

create or replace function public.my_professional_id() returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select p.id
    from professionals p
    join shop_members m on m.shop_id = p.shop_id and m.user_id = p.user_id
   where p.user_id = auth.uid()
   limit 1
$$;

-- 2 ------------------------------------------------------------------
drop policy if exists customers_read on public.customers;
create policy customers_read on public.customers for select to authenticated using (public.is_owner(shop_id));

-- 3 ------------------------------------------------------------------
create or replace function public._freno_reservas() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_max int;
begin
  -- Solo reservas online (sin sesión). Las que carga el dueño no se frenan.
  if new.kind <> 'appointment' or auth.uid() is not null then
    return new;
  end if;

  if (select count(*) from agenda
       where shop_id = new.shop_id and kind = 'appointment'
         and created_at > now() - interval '10 minutes') >= 30 then
    raise exception 'DEMASIADAS_RESERVAS';
  end if;

  select max_active_appointments_per_phone into v_max from shops where id = new.shop_id;
  if v_max is null and new.customer_id is not null
     and (select count(*) from agenda
           where customer_id = new.customer_id and kind = 'appointment'
             and status in ('pending', 'confirmed') and upper(period) > now()) >= 4 then
    raise exception 'LIMITE_DE_TURNOS';
  end if;

  return new;
end $$;

drop trigger if exists agenda_freno_reservas on public.agenda;
create trigger agenda_freno_reservas before insert on public.agenda
  for each row execute function public._freno_reservas();

-- 4 ------------------------------------------------------------------
create or replace function public._freno_registros() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  -- Sin sesión = SQL del administrador o datos de demo: sin límite.
  if auth.uid() is null or public.is_platform_admin() then
    return new;
  end if;
  if (select count(*) from shops where created_at > now() - interval '1 hour') >= 10 then
    raise exception 'DEMASIADOS_REGISTROS';
  end if;
  return new;
end $$;

drop trigger if exists shops_freno_registros on public.shops;
create trigger shops_freno_registros before insert on public.shops
  for each row execute function public._freno_registros();

-- 5 ------------------------------------------------------------------
create or replace function public._push_endpoint_ok(p text) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select coalesce(p, '') ~ ('^https://(fcm\.googleapis\.com'
                         || '|([a-z0-9-]+\.)*push\.services\.mozilla\.com'
                         || '|[a-z0-9-]+\.notify\.windows\.com'
                         || '|([a-z0-9-]+\.)*push\.apple\.com)/')
$$;

create or replace function public._validar_push() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if not public._push_endpoint_ok(new.endpoint) then
    raise exception 'AVISO_INVALIDO';
  end if;
  return new;
end $$;

drop trigger if exists push_validar on public.push_subscriptions;
create trigger push_validar before insert or update of endpoint on public.push_subscriptions
  for each row execute function public._validar_push();
drop trigger if exists admin_push_validar on public.admin_push_subscriptions;
create trigger admin_push_validar before insert or update of endpoint on public.admin_push_subscriptions
  for each row execute function public._validar_push();
drop trigger if exists platform_push_validar on public.platform_push_subscriptions;
create trigger platform_push_validar before insert or update of endpoint on public.platform_push_subscriptions
  for each row execute function public._validar_push();

-- 6 ------------------------------------------------------------------
revoke all on function public._canchas_por_hora()  from public, anon, authenticated;
revoke all on function public._freno_reservas()    from public, anon, authenticated;
revoke all on function public._freno_registros()   from public, anon, authenticated;
revoke all on function public._push_endpoint_ok(text) from public, anon, authenticated;
revoke all on function public._validar_push()      from public, anon, authenticated;

-- =====================================================================
-- 017 · Negocios habilitados en forma permanente
-- Para tus negocios de prueba o de regalo: quedan activos sin vencimiento,
-- no pagan abono y no reciben avisos de vencimiento (ya lo hacía _shop_active
-- con paid_until vacío). Se puede volver al abono normal cuando quieras.
-- =====================================================================

create function public.super_permanente(p_shop_id uuid, p_activar boolean default true) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  s public.shops;
begin
  perform public._require_platform_admin();
  select * into s from shops where id = p_shop_id for update;
  if not found then raise exception 'NEGOCIO_INEXISTENTE'; end if;
  if p_activar then
    update shops set status = 'active', paid_until = null where id = p_shop_id;
  else
    -- vuelve al abono: un mes desde hoy
    update shops set status = 'active', paid_until = (now() at time zone s.timezone)::date + 30 where id = p_shop_id;
  end if;
  return jsonb_build_object('permanente', p_activar,
                            'vence', (select paid_until from shops where id = p_shop_id));
end $$;

revoke execute on function public.super_permanente(uuid, boolean) from public, anon, authenticated;
grant execute on function public.super_permanente(uuid, boolean) to authenticated;

-- El tablero y la pantalla de aprobar dicen si es permanente (y no cuentan su abono)
create or replace function public.super_tablero() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_tz  text := 'America/Argentina/Buenos_Aires';
  v_hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
  v_neg jsonb;
begin
  perform public._require_platform_admin();

  -- Rendimiento por negocio
  select coalesce(jsonb_agg(n order by n.orden, n.registrada desc), '[]'::jsonb) into v_neg
  from (
    select s.id, s.slug, s.business_name as nombre, s.business_type as rubro, s.status as estado,
           public._shop_active(s) as activa, s.paid_until as vence, s.whatsapp_phone as whatsapp,
           s.created_at as registrada,
           case when s.status = 'active' and s.paid_until is null then 0
                else (public._abono_de(s.id) ->> 'monto')::numeric end as abono,
           (s.status = 'active' and s.paid_until is null) as permanente,
           u.email::text as email_duenio, u.last_sign_in_at as ultimo_ingreso,
           (select count(*) from professionals p where p.shop_id = s.id and p.active)::int as profesionales,
           (select count(*) from services v where v.shop_id = s.id and v.active)::int as servicios,
           r.reservas_7d, r.reservas_30d, r.online_30d, r.realizados_30d, r.ausencias_30d,
           r.cancelados_30d, r.proximos, r.clientes_30d, r.ultima_reserva,
           case when s.status = 'pending' then 0
                when public._shop_active(s) and s.paid_until <= v_hoy + 7 then 1
                when not public._shop_active(s) then 3
                else 2 end as orden
      from shops s
      left join shop_members m on m.shop_id = s.id and m.role = 'owner'
      left join auth.users u on u.id = m.user_id
      cross join lateral (
        select count(*) filter (where a.created_at > now() - interval '7 days')::int  as reservas_7d,
               count(*) filter (where a.created_at > now() - interval '30 days')::int as reservas_30d,
               count(*) filter (where a.created_at > now() - interval '30 days' and a.source = 'online')::int as online_30d,
               count(*) filter (where a.status = 'completed' and lower(a.period) > now() - interval '30 days')::int as realizados_30d,
               count(*) filter (where a.status = 'no_show' and lower(a.period) > now() - interval '30 days')::int as ausencias_30d,
               count(*) filter (where a.status in ('cancelled_by_customer', 'cancelled_by_admin')
                                  and coalesce(a.cancelled_at, a.updated_at) > now() - interval '30 days')::int as cancelados_30d,
               count(*) filter (where a.status in ('pending', 'confirmed') and lower(a.period) >= now())::int as proximos,
               count(distinct a.customer_id) filter (where lower(a.period) > now() - interval '30 days'
                                                       and a.status not in ('cancelled_by_customer', 'cancelled_by_admin'))::int as clientes_30d,
               max(a.created_at) as ultima_reserva
          from agenda a
         where a.shop_id = s.id and a.kind = 'appointment'
      ) r
  ) n;

  return jsonb_build_object(
    'resumen', (
      select jsonb_build_object(
        'negocios',        count(*),
        'activos',         count(*) filter (where (x ->> 'activa')::boolean),
        'por_aprobar',     count(*) filter (where x ->> 'estado' = 'pending'),
        'suspendidos',     count(*) filter (where x ->> 'estado' = 'suspended'),
        'vencidos',        count(*) filter (where x ->> 'estado' = 'active' and not (x ->> 'activa')::boolean),
        'vencen_7_dias',   count(*) filter (where (x ->> 'activa')::boolean and (x ->> 'vence')::date <= v_hoy + 7),
        'ingreso_mensual', coalesce(sum((x ->> 'abono')::numeric) filter (where (x ->> 'activa')::boolean), 0),
        'registros_7d',    count(*) filter (where (x ->> 'registrada')::timestamptz > now() - interval '7 days'),
        'registros_30d',   count(*) filter (where (x ->> 'registrada')::timestamptz > now() - interval '30 days'),
        'reservas_7d',     coalesce(sum((x ->> 'reservas_7d')::int), 0),
        'reservas_30d',    coalesce(sum((x ->> 'reservas_30d')::int), 0),
        'online_30d',      coalesce(sum((x ->> 'online_30d')::int), 0),
        'clientes_30d',    coalesce(sum((x ->> 'clientes_30d')::int), 0),
        'ausencias_30d',   coalesce(sum((x ->> 'ausencias_30d')::int), 0),
        'cancelados_30d',  coalesce(sum((x ->> 'cancelados_30d')::int), 0),
        'con_actividad_7d', count(*) filter (where (x ->> 'reservas_7d')::int > 0))
      from jsonb_array_elements(v_neg) x),
    'serie', (
      select jsonb_agg(jsonb_build_object(
               'dia', d::date,
               'reservas', (select count(*) from agenda a where a.kind = 'appointment'
                             and (a.created_at at time zone v_tz)::date = d::date),
               'registros', (select count(*) from shops s where (s.created_at at time zone v_tz)::date = d::date))
             order by d)
        from generate_series(v_hoy - 13, v_hoy, interval '1 day') d),
    'recientes', (
      select coalesce(jsonb_agg(jsonb_build_object('id', x ->> 'id', 'nombre', x ->> 'nombre', 'slug', x ->> 'slug',
                                                   'rubro', x ->> 'rubro', 'estado', x ->> 'estado',
                                                   'email_duenio', x ->> 'email_duenio', 'registrada', x ->> 'registrada')
                                order by (x ->> 'registrada')::timestamptz desc), '[]'::jsonb)
        from (select x from jsonb_array_elements(v_neg) x
               order by (x ->> 'registrada')::timestamptz desc limit 6) t),
    'negocios', v_neg);
end $$;


create or replace function public.super_negocio(p_shop_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  s public.shops;
begin
  perform public._require_platform_admin();
  select * into s from shops where id = p_shop_id;
  if not found then raise exception 'NEGOCIO_INEXISTENTE'; end if;
  return jsonb_build_object(
    'id', s.id, 'slug', s.slug, 'nombre', s.business_name, 'rubro', s.business_type, 'estado', s.status,
    'activa', public._shop_active(s), 'vence', s.paid_until, 'permanente', (s.status = 'active' and s.paid_until is null), 'whatsapp', s.whatsapp_phone,
    'registrada', s.created_at, 'abono', (public._abono_de(s.id) ->> 'monto')::numeric,
    'email_duenio', (select u.email from shop_members m join auth.users u on u.id = m.user_id
                      where m.shop_id = s.id and m.role = 'owner' limit 1),
    'profesionales', (select count(*) from professionals p where p.shop_id = s.id and p.active),
    'servicios', (select count(*) from services v where v.shop_id = s.id and v.active),
    'con_horarios', exists (select 1 from working_hours w where w.shop_id = s.id));
end $$;


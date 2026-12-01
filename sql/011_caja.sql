-- =====================================================================
-- 011 · Caja: cobrar turnos y resumen de la plata que ingresó
--   * admin_cobrar_turno: marca el turno como realizado y registra el
--     cobro (monto y medio) en un solo paso. Si se vuelve a cobrar el
--     mismo turno, se corrige el cobro: nunca queda duplicado.
--   * admin_resumen_caja: totales por medio, profesional, servicio y día,
--     ticket promedio, turnos realizados sin cobrar y comparación con el
--     período anterior. Sólo lo ve el dueño.
-- =====================================================================

create function public.admin_cobrar_turno(p_turno_id uuid, p_monto numeric, p_medio text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_shop  uuid := public.my_shop_id();
  a       public.agenda;
  v_monto numeric;
begin
  if v_shop is null then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  a := public._my_appointment(v_shop, p_turno_id);
  if not public.is_owner(v_shop) and a.professional_id is distinct from public.my_professional_id() then
    raise exception 'NO_AUTORIZADO' using errcode = '42501';
  end if;
  if p_medio is null or p_medio not in ('efectivo', 'transferencia', 'mercado_pago', 'tarjeta', 'otro') then
    raise exception 'MEDIO_INVALIDO' using errcode = 'P0001';
  end if;
  v_monto := coalesce(p_monto, a.price);
  if v_monto is null or v_monto <= 0 or v_monto > 100000000 then
    raise exception 'MONTO_INVALIDO' using errcode = 'P0001';
  end if;

  if a.status <> 'completed' then
    perform public.admin_marcar_turno(a.id, 'completed');   -- valida estado y que ya haya empezado
  end if;

  update payments set amount = v_monto, method = p_medio, paid_at = now()
   where appointment_id = a.id and shop_id = v_shop;
  if not found then
    insert into payments (shop_id, professional_id, appointment_id, amount, method)
    values (v_shop, a.professional_id, a.id, v_monto, p_medio);
  end if;
  return jsonb_build_object('estado', 'completed', 'monto', v_monto, 'medio', p_medio);
end $$;

create function public.admin_resumen_caja(p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  s      public.shops := public._require_owner();
  v_ini  timestamptz := p_desde::timestamp at time zone s.timezone;
  v_fin  timestamptz := (p_hasta + 1)::timestamp at time zone s.timezone;
  v_dias int := (p_hasta - p_desde) + 1;
  r      jsonb;
begin
  if p_hasta < p_desde or v_dias > 400 then raise exception 'RANGO_INVALIDO' using errcode = 'P0001'; end if;
  with pg as (
    select p.*, a.service_name, (p.paid_at at time zone s.timezone)::date as dia
      from payments p left join agenda a on a.id = p.appointment_id
     where p.shop_id = s.id and p.paid_at >= v_ini and p.paid_at < v_fin
  ), hechos as (
    select a.* from agenda a
     where a.shop_id = s.id and a.kind = 'appointment' and a.status = 'completed'
       and lower(a.period) >= v_ini and lower(a.period) < v_fin
  )
  select jsonb_build_object(
    'desde', p_desde, 'hasta', p_hasta,
    'total', coalesce((select sum(amount) from pg), 0),
    'cobros', (select count(*) from pg),
    'ticket_promedio', coalesce((select round(avg(amount), 2) from pg), 0),
    'por_medio', coalesce((select jsonb_agg(jsonb_build_object('medio', method, 'total', t, 'cobros', n) order by t desc)
                             from (select method, sum(amount) t, count(*) n from pg group by method) x), '[]'),
    'por_profesional', coalesce((select jsonb_agg(jsonb_build_object('profesional', coalesce(b.name, 'Sin profesional'), 'total', x.t, 'cobros', x.n) order by x.t desc)
                                   from (select professional_id, sum(amount) t, count(*) n from pg group by professional_id) x
                                   left join professionals b on b.id = x.professional_id), '[]'),
    'por_servicio', coalesce((select jsonb_agg(jsonb_build_object('servicio', sv, 'total', t, 'cobros', n) order by t desc)
                                from (select coalesce(service_name, 'Otros cobros') sv, sum(amount) t, count(*) n from pg group by 1) x), '[]'),
    'por_dia', coalesce((select jsonb_agg(jsonb_build_object('dia', dia, 'total', t) order by dia)
                           from (select dia, sum(amount) t from pg group by dia) x), '[]'),
    'realizados', (select count(*) from hechos),
    'sin_cobrar', (select count(*) from hechos h where not exists (select 1 from payments p where p.appointment_id = h.id)),
    'sin_cobrar_estimado', coalesce((select sum(price) from hechos h where not exists (select 1 from payments p where p.appointment_id = h.id)), 0),
    'ausencias', (select count(*) from agenda a where a.shop_id = s.id and a.kind = 'appointment' and a.status = 'no_show'
                    and lower(a.period) >= v_ini and lower(a.period) < v_fin),
    'periodo_anterior_total', coalesce((select sum(amount) from payments
                                         where shop_id = s.id and paid_at >= v_ini - make_interval(days => v_dias) and paid_at < v_ini), 0)
  ) into r;
  return r;
end $$;

revoke all on function public.admin_cobrar_turno(uuid, numeric, text), public.admin_resumen_caja(date, date) from public, anon;
grant execute on function public.admin_cobrar_turno(uuid, numeric, text), public.admin_resumen_caja(date, date) to authenticated;

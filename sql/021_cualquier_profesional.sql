-- "Con cualquiera": el cliente no elige profesional y el negocio tiene varios.
-- Antes la base pedía elegir uno (PROFESIONAL_REQUERIDO) aunque la página
-- ofrecía "Cualquiera". Ahora se muestran los horarios libres de todos los que
-- hacen el servicio y, al reservar, se asigna el que tenga menos turnos ese día.

create or replace function public._horarios_cualquiera(p_service_id uuid, p_shop_id uuid, p_fecha date)
returns setof timestamptz
language sql stable security definer set search_path = public, pg_temp as $$
  select distinct h
  from professionals p, lateral public._horarios(p_service_id, p.id, p_fecha, null, true) h
  where p.shop_id = p_shop_id and p.active
  order by 1
$$;

create or replace function public._profesional_libre(p_service_id uuid, p_shop_id uuid, p_inicio timestamptz, p_tz text)
returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select p.id
  from professionals p
  where p.shop_id = p_shop_id and p.active
    and exists (select 1 from public._horarios(p_service_id, p.id, (p_inicio at time zone p_tz)::date, null, true) h
                where h = p_inicio)
  order by (select count(*) from agenda a
             where a.professional_id = p.id and a.status in ('pending', 'confirmed')
               and (lower(a.period) at time zone p_tz)::date = (p_inicio at time zone p_tz)::date),
           p.sort_order, p.name
  limit 1
$$;

revoke all on function public._horarios_cualquiera(uuid, uuid, date) from public, anon, authenticated;
revoke all on function public._profesional_libre(uuid, uuid, timestamptz, text) from public, anon, authenticated;

create or replace function public.horarios_disponibles(p_slug text, p_service_id uuid, p_professional_id uuid, p_fecha date)
returns setof timestamptz
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  s public.shops := public._shop_by_slug(p_slug);
begin
  if not public._shop_open(s) then return; end if;
  if not exists (select 1 from services where id = p_service_id and shop_id = s.id) then return; end if;
  if p_professional_id is null and public._default_professional(s.id) is null then
    return query select * from public._horarios_cualquiera(p_service_id, s.id, p_fecha);
    return;
  end if;
  return query select * from public._horarios(p_service_id, public._pick_professional(s, p_professional_id), p_fecha, null, true);
end $$;

create or replace function public.dias_disponibles(p_slug text, p_service_id uuid, p_professional_id uuid, p_desde date, p_hasta date)
returns table (fecha date, horarios int)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  s public.shops := public._shop_by_slug(p_slug);
  v_professional uuid;
  d date;
begin
  if p_hasta < p_desde or p_hasta - p_desde > 62 then raise exception 'RANGO_INVALIDO'; end if;
  if not public._shop_open(s) or not exists (select 1 from services where id = p_service_id and shop_id = s.id) then return; end if;
  if p_professional_id is not null or public._default_professional(s.id) is not null then
    v_professional := public._pick_professional(s, p_professional_id);
  end if;
  d := p_desde;
  while d <= p_hasta loop
    fecha := d;
    horarios := case when v_professional is null
                     then (select count(*) from public._horarios_cualquiera(p_service_id, s.id, d))
                     else (select count(*) from public._horarios(p_service_id, v_professional, d, null, true)) end;
    return next;
    d := d + 1;
  end loop;
end $$;

create or replace function public.reservar(
  p_slug text, p_service_id uuid, p_professional_id uuid, p_inicio timestamptz,
  p_nombre text, p_telefono text, p_email text default null, p_nota text default null,
  p_acepta_privacidad boolean default false
) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  s        public.shops := public._shop_by_slug(p_slug);
  svc      public.services;
  v_professional uuid;
  v_phone  text := public._normalize_phone(p_telefono);
  v_name   text := btrim(coalesce(p_nombre, ''));
  v_email  text := nullif(btrim(coalesce(p_email, '')), '');
  v_cust   public.customers;
  v_token  text := public._new_token();
  v_id     uuid;
  v_end    timestamptz;
  v_status text;
begin
  perform public._set_actor('customer');
  if not public._shop_open(s) then raise exception 'RESERVAS_DESHABILITADAS'; end if;
  if not coalesce(p_acepta_privacidad, false) then raise exception 'FALTA_CONSENTIMIENTO'; end if;
  if length(v_name) not between 2 and 80 then raise exception 'NOMBRE_INVALIDO'; end if;
  if v_phone is null or v_phone !~ '^[0-9]{8,15}$' then raise exception 'TELEFONO_INVALIDO'; end if;
  if v_email is not null and v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'EMAIL_INVALIDO'; end if;
  if p_nota is not null and length(p_nota) > 500 then raise exception 'NOTA_DEMASIADO_LARGA'; end if;

  perform public._procesar_vencimientos();

  select * into svc from services where id = p_service_id and shop_id = s.id and active;
  if not found then raise exception 'SERVICIO_NO_DISPONIBLE'; end if;
  if p_professional_id is null and public._default_professional(s.id) is null then
    v_professional := public._profesional_libre(svc.id, s.id, p_inicio, s.timezone);
    if v_professional is null then raise exception 'HORARIO_NO_DISPONIBLE'; end if;
  else
    v_professional := public._pick_professional(s, p_professional_id);
  end if;

  if not exists (select 1 from public._horarios(svc.id, v_professional, (p_inicio at time zone s.timezone)::date, null, true) h
                 where h = p_inicio) then
    raise exception 'HORARIO_NO_DISPONIBLE';
  end if;

  insert into customers (shop_id, name, phone, email) values (s.id, v_name, v_phone, v_email)
  on conflict (shop_id, phone) do nothing;
  select * into v_cust from customers where shop_id = s.id and phone = v_phone for update;

  if s.no_show_block_threshold is not null
     and (select count(*) from agenda where customer_id = v_cust.id and status = 'no_show') >= s.no_show_block_threshold then
    raise exception 'BLOQUEADO_POR_AUSENCIAS';
  end if;
  if s.max_active_appointments_per_phone is not null
     and (select count(*) from agenda where customer_id = v_cust.id and status in ('pending', 'confirmed')
                                       and upper(period) > now()) >= s.max_active_appointments_per_phone then
    raise exception 'LIMITE_DE_TURNOS';
  end if;

  v_end    := p_inicio + make_interval(mins => svc.duration_minutes);
  v_status := case when s.auto_confirm then 'confirmed' else 'pending' end;

  begin
    insert into agenda (shop_id, professional_id, kind, status, period, buffer_minutes, customer_id, service_id,
                        service_name, price, duration_minutes, deposit_amount, deposit_status,
                        customer_note, source, manage_token_hash)
    values (s.id, v_professional, 'appointment', v_status, tstzrange(p_inicio, v_end, '[)'), svc.buffer_minutes,
            v_cust.id, svc.id, svc.name, svc.price, svc.duration_minutes, svc.deposit_amount,
            case when svc.deposit_amount is null then 'none' else 'pending' end,
            nullif(btrim(coalesce(p_nota, '')), ''), 'online', public._hash(v_token))
    returning id into v_id;
  exception when exclusion_violation then
    raise exception 'HORARIO_NO_DISPONIBLE';
  end;

  return jsonb_build_object(
    'id', v_id, 'token', v_token, 'estado', v_status, 'slug', s.slug,
    'inicio', p_inicio, 'fin', v_end, 'servicio', svc.name, 'precio', svc.price,
    'profesional', (select name from professionals where id = v_professional),
    'sena', svc.deposit_amount, 'link_sena', case when svc.deposit_amount is not null then s.deposit_link end
  );
end $$;

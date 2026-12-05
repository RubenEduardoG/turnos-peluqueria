-- Pagar por transferencia: cada negocio puede poner su alias o CVU para las señas,
-- y la plataforma el suyo para el abono. Quien paga lo copia con un botón y lo
-- pega en Mercado Pago o en su banco (sin la comisión del link de pago).

alter table public.shops add column if not exists transfer_alias text
  check (transfer_alias is null or transfer_alias ~ '^[A-Za-z0-9.-]{6,20}$' or transfer_alias ~ '^[0-9]{22}$');
grant update (transfer_alias) on public.shops to authenticated;

alter table public.platform_settings add column if not exists pago_alias text
  check (pago_alias is null or pago_alias ~ '^[A-Za-z0-9.-]{6,20}$' or pago_alias ~ '^[0-9]{22}$');

-- Plataforma: alias o CVU para cobrar el abono
create or replace function public.super_alias(p_alias text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v text := nullif(regexp_replace(coalesce(p_alias, ''), '\s', '', 'g'), '');
begin
  perform public._require_platform_admin();
  if v is not null and not (v ~ '^[A-Za-z0-9.-]{6,20}$' or v ~ '^[0-9]{22}$') then raise exception 'ALIAS_INVALIDO'; end if;
  update platform_settings set pago_alias = v where id;
  return jsonb_build_object('pago_alias', v);
end $$;
revoke all on function public.super_alias(text) from public, anon, authenticated;
grant execute on function public.super_alias(text) to authenticated;

create or replace function public.mi_abono() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_shop uuid := public.my_shop_id();
  s      public.shops;
  ps     public.platform_settings;
begin
  if v_shop is null or not public.is_owner(v_shop) then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  s := public._shop(v_shop);
  select * into ps from platform_settings where id;
  return public._abono_de(v_shop) || jsonb_build_object(
    'estado', s.status,
    'vence', s.paid_until,
    'dias_restantes', case when s.paid_until is null then null
                           else s.paid_until - (now() at time zone s.timezone)::date end,
    'pago_link', ps.pago_link,
    'contacto_whatsapp', ps.contacto_whatsapp,
    'pago_alias', ps.pago_alias);
end $$;

create or replace function public.super_config() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._require_platform_admin();
  return (select jsonb_build_object('app_url', app_url, 'base', precio_base, 'adicional', precio_adicional,
                                    'pago_link', pago_link, 'contacto_whatsapp', contacto_whatsapp, 'pago_alias', pago_alias)
            from platform_settings where id);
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
    'sena', svc.deposit_amount, 'link_sena', case when svc.deposit_amount is not null then s.deposit_link end,
    'alias_sena', case when svc.deposit_amount is not null then s.transfer_alias end
  );
end $$;

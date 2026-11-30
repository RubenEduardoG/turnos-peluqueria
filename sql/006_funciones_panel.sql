-- =====================================================================
-- 006 · Registro y panel de el negocio
-- Las operaciones de varios pasos van por funciones (sólo el dueño). La
-- configuración simple (servicios, profesionales, horarios, plantillas, caja)
-- se edita directo en las tablas, protegidas por RLS.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Registro: el dueño crea su cuenta (email y contraseña) y después su
-- negocio, que queda PENDIENTE hasta que la plataforma la active.
-- Como en Canchita, los negocios se crean sólo con esta función.
-- ---------------------------------------------------------------------
create function public.registrar_negocio(
  p_slug text, p_nombre text, p_whatsapp text default null, p_primer_profesional text default null,
  p_rubro text default 'otro'
) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_slug text := lower(btrim(coalesce(p_slug, '')));
  v_id   uuid;
begin
  if auth.uid() is null then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  if exists (select 1 from shop_members where user_id = auth.uid()) then raise exception 'YA_TENES_NEGOCIO'; end if;
  if v_slug !~ '^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$' then raise exception 'DIRECCION_INVALIDA'; end if;
  if exists (select 1 from shops where slug = v_slug) then raise exception 'DIRECCION_EN_USO'; end if;
  if length(btrim(coalesce(p_nombre, ''))) not between 2 and 80 then raise exception 'NOMBRE_INVALIDO'; end if;

  insert into shops (slug, business_name, whatsapp_phone, business_type, staff_label)
  values (v_slug, btrim(p_nombre), public._normalize_phone(p_whatsapp), coalesce(p_rubro, 'otro'),
          public._rubro_label(coalesce(p_rubro, 'otro')))
  returning id into v_id;

  insert into shop_members (shop_id, user_id, role) values (v_id, auth.uid(), 'owner');
  insert into professionals (shop_id, name, user_id)
  values (v_id, coalesce(nullif(btrim(p_primer_profesional), ''), btrim(p_nombre)), auth.uid());

  insert into message_templates (shop_id, title, body, sort_order) values
    (v_id, 'Imprevisto',
     'Hola {nombre}, ¿cómo estás? Te escribo porque por un imprevisto no vamos a poder atenderte el {dia} a las {hora}. Disculpá las molestias. {enlace}', 1),
    (v_id, 'Problema de salud',
     'Hola {nombre}, ¿cómo estás? Por un problema de salud {profesional} no va a poder atenderte el {dia} a las {hora}. Perdón por avisarte sobre la hora. {enlace}', 2),
    (v_id, 'Problema en el local',
     'Hola {nombre}, ¿cómo estás? Tuvimos un problema en el local y no vamos a poder atenderte el {dia} a las {hora}. Disculpá las molestias. {enlace}', 3),
    (v_id, 'Cambio de agenda',
     'Hola {nombre}, ¿cómo estás? Necesitamos modificar la agenda y tu turno del {dia} a las {hora} queda suspendido. {enlace}', 4),
    (v_id, 'Mensaje del documento',
     'Hola, ¿cómo estás? Te escribimos para avisarte que por un imprevisto necesitamos modificar tu turno del {dia} a las {hora}. Disculpá las molestias. {enlace}', 5);

  return jsonb_build_object('id', v_id, 'slug', v_slug, 'estado', 'pending');
end $$;

-- Lo que necesita el panel para arrancar: mi negocio, mi rol y su estado
create function public.mi_negocio() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  s public.shops;
  r text;
begin
  select sh.* into s from shops sh join shop_members m on m.shop_id = sh.id where m.user_id = auth.uid();
  select m.role into r from shop_members m where m.user_id = auth.uid();
  if r is null then
    return jsonb_build_object('rol', case when public.is_platform_admin() then 'plataforma' end, 'negocio', null);
  end if;
  return jsonb_build_object('rol', r, 'plataforma', public.is_platform_admin(),
                            'mi_profesional', public.my_professional_id(),
                            'negocio', to_jsonb(s) || jsonb_build_object('activa', public._shop_active(s),
                                                                          'abierta_al_publico', public._shop_open(s)));
end $$;

-- Agenda de un día en una llamada (como tournament_bundle). Un profesional con
-- acceso al panel ve sólo la suya; el dueño ve todas.
create function public.panel_dia(p_fecha date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_shop   uuid := public.my_shop_id();
  s        public.shops;
  v_only   uuid;
  v_ini    timestamptz;
  v_fin    timestamptz;
begin
  if v_shop is null then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  s := public._shop(v_shop);
  if not public.is_owner(v_shop) then v_only := public.my_professional_id(); end if;
  v_ini := p_fecha::timestamp at time zone s.timezone;
  v_fin := (p_fecha + 1)::timestamp at time zone s.timezone;

  return jsonb_build_object(
    'fecha', p_fecha,
    'profesionales', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'nombre', b.name, 'foto', b.photo_path,
                                  'horarios', (select coalesce(jsonb_agg(jsonb_build_object('desde', wh.start_time, 'hasta', wh.end_time) order by wh.start_time), '[]'::jsonb)
                                                 from working_hours wh where wh.professional_id = b.id and wh.weekday = extract(dow from p_fecha)))
                                 order by b.sort_order, b.name)
                            from professionals b where b.shop_id = v_shop and b.active and (v_only is null or b.id = v_only)), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
                                 'id', a.id, 'tipo', a.kind, 'estado', a.status, 'profesional', a.professional_id,
                                 'inicio', lower(a.period), 'fin', upper(a.period),
                                 'servicio', a.service_name, 'precio', a.price,
                                 'cliente', c.name, 'telefono', c.phone,
                                 'sena', a.deposit_amount, 'estado_sena', a.deposit_status,
                                 'nota_cliente', a.customer_note, 'nota', a.admin_note, 'motivo', a.reason)
                               order by lower(a.period))
                         from agenda a left join customers c on c.id = a.customer_id
                        where a.shop_id = v_shop and a.period && tstzrange(v_ini, v_fin, '[)')
                          and (a.status in ('pending', 'confirmed', 'completed', 'no_show', 'active')
                               or a.kind = 'appointment')
                          and (v_only is null or a.professional_id = v_only)), '[]'::jsonb)
  );
end $$;

-- ---------------------------------------------------------------------
-- Turnos (sólo el dueño)
-- ---------------------------------------------------------------------
create function public._upsert_customer_admin(p_shop_id uuid, p_nombre text, p_telefono text) returns uuid
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_phone text := public._normalize_phone(p_telefono);
  v_name  text := btrim(coalesce(p_nombre, ''));
  v_id    uuid;
begin
  if v_phone is null or v_phone !~ '^[0-9]{8,15}$' then raise exception 'TELEFONO_INVALIDO'; end if;
  if length(v_name) not between 2 and 80 then raise exception 'NOMBRE_INVALIDO'; end if;
  insert into customers (shop_id, name, phone) values (p_shop_id, v_name, v_phone)
  on conflict (shop_id, phone) do update set name = excluded.name
  returning id into v_id;
  return v_id;
end $$;

create function public._my_appointment(p_shop_id uuid, p_turno_id uuid) returns public.agenda
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  a public.agenda;
begin
  select * into a from agenda where id = p_turno_id and shop_id = p_shop_id and kind = 'appointment' for update;
  if not found then raise exception 'TURNO_INEXISTENTE'; end if;
  return a;
end $$;

create function public._my_professional(p_shop_id uuid, p_professional_id uuid) returns uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from professionals where id = p_professional_id and shop_id = p_shop_id) then
    raise exception 'PROFESIONAL_NO_DISPONIBLE';
  end if;
  return p_professional_id;
end $$;

create function public.admin_crear_turno(
  p_professional_id uuid, p_service_id uuid, p_inicio timestamptz, p_nombre text, p_telefono text,
  p_nota text default null, p_fuera_de_horario boolean default false
) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  s       public.shops := public._require_owner();
  v_bar   uuid := public._my_professional(s.id, p_professional_id);
  svc     public.services;
  v_cust  uuid;
  v_token text := public._new_token();
  v_per   tstzrange;
  v_id    uuid;
begin
  perform public._set_actor('admin');
  select * into svc from services where id = p_service_id and shop_id = s.id;
  if not found then raise exception 'SERVICIO_NO_DISPONIBLE'; end if;
  v_per := tstzrange(p_inicio, p_inicio + make_interval(mins => svc.duration_minutes), '[)');
  if not p_fuera_de_horario and not public._within_hours(v_bar, v_per) then raise exception 'FUERA_DE_HORARIO'; end if;
  v_cust := public._upsert_customer_admin(s.id, p_nombre, p_telefono);
  begin
    insert into agenda (shop_id, professional_id, kind, status, period, buffer_minutes, customer_id, service_id, service_name,
                        price, duration_minutes, admin_note, source, manage_token_hash)
    values (s.id, v_bar, 'appointment', 'confirmed', v_per, svc.buffer_minutes, v_cust, svc.id, svc.name,
            svc.price, svc.duration_minutes, nullif(btrim(coalesce(p_nota, '')), ''), 'admin', public._hash(v_token))
    returning id into v_id;
  exception when exclusion_violation then
    raise exception 'HORARIO_OCUPADO';
  end;
  return public._whatsapp_info(v_id) || jsonb_build_object('token', v_token);
end $$;

create function public.admin_cancelar_turno(p_turno_id uuid, p_motivo text default null, p_ofrecer_hueco boolean default false)
returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  s public.shops := public._require_owner();
  a public.agenda := public._my_appointment(s.id, p_turno_id);
begin
  perform public._set_actor('admin');
  if a.status not in ('pending', 'confirmed') then raise exception 'TURNO_NO_MODIFICABLE'; end if;
  update agenda set status = 'cancelled_by_admin', cancelled_at = now(), reason = p_motivo where id = a.id;
  perform public._cancel_open_offers(a.id);
  if p_ofrecer_hueco then perform public._on_slot_freed(a.professional_id, lower(a.period), a.id); end if;
  return public._whatsapp_info(a.id);
end $$;

-- Mover un turno ya acordado con el cliente; puede cambiar de profesional.
create function public.admin_reprogramar_turno(
  p_turno_id uuid, p_nuevo_inicio timestamptz, p_professional_id uuid default null,
  p_fuera_de_horario boolean default false, p_ofrecer_hueco boolean default false
) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  s     public.shops := public._require_owner();
  a     public.agenda := public._my_appointment(s.id, p_turno_id);
  v_bar uuid := public._my_professional(s.id, coalesce(p_professional_id, a.professional_id));
  v_new tstzrange;
begin
  perform public._set_actor('admin');
  if a.status not in ('pending', 'confirmed') then raise exception 'TURNO_NO_MODIFICABLE'; end if;
  v_new := tstzrange(p_nuevo_inicio, p_nuevo_inicio + make_interval(mins => a.duration_minutes), '[)');
  if not p_fuera_de_horario and not public._within_hours(v_bar, v_new) then raise exception 'FUERA_DE_HORARIO'; end if;
  perform public._cancel_open_offers(a.id);
  begin
    update agenda set period = v_new, professional_id = v_bar where id = a.id;
  exception when exclusion_violation then
    raise exception 'HORARIO_OCUPADO';
  end;
  if p_ofrecer_hueco then perform public._on_slot_freed(a.professional_id, lower(a.period), a.id); end if;
  return public._whatsapp_info(a.id);
end $$;

-- Proponer otro horario (mismo profesional): el original sigue hasta que acepte.
create function public.admin_proponer_horario(p_turno_id uuid, p_nuevo_inicio timestamptz, p_fuera_de_horario boolean default false)
returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  s         public.shops := public._require_owner();
  a         public.agenda := public._my_appointment(s.id, p_turno_id);
  v_new     tstzrange;
  v_occ     tstzrange;
  v_hold    tstzrange;
  v_hold_id uuid;
  v_offer   uuid;
  v_token   text;
begin
  perform public._set_actor('admin');
  if a.status not in ('pending', 'confirmed') then raise exception 'TURNO_NO_MODIFICABLE'; end if;
  v_new := tstzrange(p_nuevo_inicio, p_nuevo_inicio + make_interval(mins => a.duration_minutes), '[)');
  v_occ := tstzrange(p_nuevo_inicio, upper(v_new) + make_interval(mins => a.buffer_minutes), '[)');
  if p_nuevo_inicio - make_interval(mins => s.offer_min_lead_minutes) <= now() then raise exception 'HORARIO_MUY_CERCANO'; end if;
  if not p_fuera_de_horario and not public._within_hours(a.professional_id, v_new) then raise exception 'FUERA_DE_HORARIO'; end if;
  if public._overlaps(a.professional_id, v_occ, a.id) then raise exception 'HORARIO_OCUPADO'; end if;

  perform public._cancel_open_offers(a.id);
  if v_occ && a.occupied then
    if lower(v_occ) < lower(a.occupied) then v_hold := tstzrange(lower(v_occ), lower(a.occupied), '[)');
    elsif upper(v_occ) > upper(a.occupied) then v_hold := tstzrange(upper(a.occupied), upper(v_occ), '[)');
    end if;
  else
    v_hold := v_occ;
  end if;
  if v_hold is not null and not isempty(v_hold) then
    begin
      insert into agenda (shop_id, professional_id, kind, status, period, hold_expires_at, reason)
      values (s.id, a.professional_id, 'hold', 'active', v_hold, now() + interval '1 hour', 'Propuesta de cambio')
      returning id into v_hold_id;
    exception when exclusion_violation then
      raise exception 'HORARIO_OCUPADO';
    end;
  end if;

  insert into offers (shop_id, kind, appointment_id, original_period, proposed_period, hold_id, status, expires_at)
  values (s.id, 'proposal', a.id, a.period, v_new, v_hold_id, 'pending_approval', now() + interval '1 hour')
  returning id into v_offer;
  v_token := public._send_offer(v_offer);
  return public._whatsapp_info(a.id) || jsonb_build_object('oferta_id', v_offer, 'token_oferta', v_token,
                                                           'inicio_propuesto', p_nuevo_inicio,
                                                           'vence', (select expires_at from offers where id = v_offer));
end $$;

-- Vino / faltó / confirmar. El dueño marca cualquiera; un profesional, los suyos.
create function public.admin_marcar_turno(p_turno_id uuid, p_estado text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_shop uuid := public.my_shop_id();
  a      public.agenda;
begin
  if v_shop is null then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  perform public._set_actor('admin');
  a := public._my_appointment(v_shop, p_turno_id);
  if not public.is_owner(v_shop) and a.professional_id is distinct from public.my_professional_id() then
    raise exception 'NO_AUTORIZADO' using errcode = '42501';
  end if;
  if p_estado not in ('confirmed', 'completed', 'no_show') then raise exception 'ESTADO_INVALIDO'; end if;
  if p_estado = 'confirmed' and a.status <> 'pending' then raise exception 'TURNO_NO_MODIFICABLE'; end if;
  if p_estado in ('completed', 'no_show') then
    if a.status not in ('pending', 'confirmed', 'completed', 'no_show') then raise exception 'TURNO_NO_MODIFICABLE'; end if;
    if lower(a.period) > now() then raise exception 'TURNO_AUN_NO_EMPEZO'; end if;
  end if;
  if p_estado <> 'confirmed' then perform public._cancel_open_offers(a.id); end if;
  update agenda set status = p_estado where id = a.id;
  return jsonb_build_object('estado', p_estado);
end $$;

create function public.admin_marcar_sena(p_turno_id uuid, p_pagada boolean) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  s public.shops := public._require_owner();
  a public.agenda := public._my_appointment(s.id, p_turno_id);
begin
  if a.deposit_amount is null then raise exception 'SIN_SENA'; end if;
  update agenda set deposit_status = case when p_pagada then 'paid' else 'pending' end where id = a.id;
  return jsonb_build_object('estado_sena', case when p_pagada then 'paid' else 'pending' end);
end $$;

create function public.admin_enlace_turno(p_turno_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  s       public.shops := public._require_owner();
  a       public.agenda := public._my_appointment(s.id, p_turno_id);
  v_token text := public._new_token();
begin
  update agenda set manage_token_hash = public._hash(v_token) where id = a.id;
  return public._whatsapp_info(a.id) || jsonb_build_object('token', v_token);
end $$;

-- ---------------------------------------------------------------------
-- Bloqueos: de un profesional o de toda el negocio (p_professional_id null)
-- ---------------------------------------------------------------------
create function public.admin_bloquear(
  p_desde timestamptz, p_hasta timestamptz, p_motivo text default null,
  p_cancelar_turnos boolean default false, p_professional_id uuid default null
) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  s           public.shops := public._require_owner();
  v_range     tstzrange;
  v_professionals   uuid[];
  v_conflicts jsonb;
  v_ids       uuid[] := '{}';
  r           record;
  v_b         uuid;
  v_bid       uuid;
begin
  perform public._set_actor('admin');
  if p_hasta <= p_desde then raise exception 'RANGO_INVALIDO'; end if;
  v_range := tstzrange(p_desde, p_hasta, '[)');
  if p_professional_id is not null then
    v_professionals := array[public._my_professional(s.id, p_professional_id)];
  else
    select array_agg(id) into v_professionals from professionals where shop_id = s.id and active;
  end if;
  if v_professionals is null then raise exception 'PROFESIONAL_NO_DISPONIBLE'; end if;

  select coalesce(jsonb_agg(public._whatsapp_info(a.id) order by lower(a.period)), '[]'::jsonb) into v_conflicts
    from agenda a
   where a.professional_id = any (v_professionals) and a.kind = 'appointment' and a.status in ('pending', 'confirmed')
     and a.occupied && v_range;
  if jsonb_array_length(v_conflicts) > 0 and not p_cancelar_turnos then
    raise exception 'HAY_TURNOS_EN_CONFLICTO' using detail = v_conflicts::text;
  end if;

  for r in select id from agenda
            where professional_id = any (v_professionals) and kind = 'appointment' and status in ('pending', 'confirmed')
              and occupied && v_range for update
  loop
    update agenda set status = 'cancelled_by_admin', cancelled_at = now(), reason = p_motivo where id = r.id;
    perform public._cancel_open_offers(r.id);
  end loop;

  for r in select o.id, o.hold_id from offers o join agenda h on h.id = o.hold_id
            where h.professional_id = any (v_professionals) and o.status in ('pending_approval', 'sent') and h.status = 'active'
              and h.occupied && v_range for update of o
  loop
    perform public._release_hold(r.hold_id);
    update offers set status = 'cancelled', responded_at = now() where id = r.id;
  end loop;
  update agenda set status = 'released'
   where professional_id = any (v_professionals) and kind = 'hold' and status = 'active' and occupied && v_range;

  foreach v_b in array v_professionals loop
    begin
      insert into agenda (shop_id, professional_id, kind, status, period, reason)
      values (s.id, v_b, 'block', 'active', v_range, nullif(btrim(coalesce(p_motivo, '')), ''))
      returning id into v_bid;
      v_ids := v_ids || v_bid;
    exception when exclusion_violation then
      raise exception 'RANGO_SUPERPUESTO';
    end;
  end loop;

  return jsonb_build_object('bloqueos', to_jsonb(v_ids), 'turnos_cancelados', v_conflicts);
end $$;

create function public.admin_bloquear_resto_jornada(
  p_desde timestamptz default now(), p_motivo text default null, p_cancelar_turnos boolean default false,
  p_professional_id uuid default null
) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  s     public.shops := public._require_owner();
  v_fin timestamptz := (((p_desde at time zone s.timezone)::date + 1)::timestamp) at time zone s.timezone;
begin
  return public.admin_bloquear(p_desde, v_fin, p_motivo, p_cancelar_turnos, p_professional_id);
end $$;

-- Días completos, vacaciones o un franco puntual (fechas locales, ambas incluidas)
create function public.admin_bloquear_dias(
  p_desde date, p_hasta date, p_motivo text default null, p_cancelar_turnos boolean default false,
  p_professional_id uuid default null
) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  s public.shops := public._require_owner();
begin
  if p_hasta < p_desde then raise exception 'RANGO_INVALIDO'; end if;
  return public.admin_bloquear(p_desde::timestamp at time zone s.timezone, (p_hasta + 1)::timestamp at time zone s.timezone,
                               p_motivo, p_cancelar_turnos, p_professional_id);
end $$;

create function public.admin_quitar_bloqueo(p_bloqueo_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  s public.shops := public._require_owner();
begin
  perform public._set_actor('admin');
  update agenda set status = 'released' where id = p_bloqueo_id and shop_id = s.id and kind = 'block' and status = 'active';
  if not found then raise exception 'BLOQUEO_INEXISTENTE'; end if;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------------
-- Bloquear y avisar: mensaje personal por cliente, con vista previa
--   p_opcion 'elegir_otro' | 'solo_avisar'; p_confirmar false = vista previa
-- ---------------------------------------------------------------------
create function public.admin_cancelar_y_avisar(
  p_desde timestamptz, p_hasta timestamptz, p_opcion text,
  p_plantilla_id uuid default null, p_texto text default null, p_motivo text default null,
  p_confirmar boolean default false, p_professional_id uuid default null
) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  s        public.shops := public._require_owner();
  v_base   text := (select app_url from platform_settings where id);
  v_body   text;
  v_range  tstzrange;
  v_ids    uuid[];
  v_id     uuid;
  v_token  text;
  v_enlace text;
  v_msg    text;
  v_push   boolean;
  v_phone  text;
  v_list   jsonb := '[]'::jsonb;
  v_block  jsonb;
begin
  perform public._set_actor('admin');
  if p_opcion not in ('elegir_otro', 'solo_avisar') then raise exception 'OPCION_INVALIDA'; end if;
  if p_hasta <= p_desde then raise exception 'RANGO_INVALIDO'; end if;
  if v_base is null then raise exception 'FALTA_DIRECCION_APP'; end if;
  v_base := v_base || '/#/' || s.slug;
  if p_professional_id is not null then perform public._my_professional(s.id, p_professional_id); end if;

  if p_texto is not null and length(btrim(p_texto)) >= 10 then
    v_body := p_texto;
  else
    select body into v_body from message_templates where id = p_plantilla_id and shop_id = s.id and active;
    if v_body is null then raise exception 'PLANTILLA_INVALIDA'; end if;
  end if;

  v_range := tstzrange(p_desde, p_hasta, '[)');
  select coalesce(array_agg(id order by lower(period)), '{}') into v_ids
    from agenda
   where shop_id = s.id and kind = 'appointment' and status in ('pending', 'confirmed') and occupied && v_range
     and (p_professional_id is null or professional_id = p_professional_id);

  if not p_confirmar then
    foreach v_id in array v_ids loop
      v_enlace := case p_opcion when 'elegir_otro' then 'Elegí otro horario acá: ' || v_base || '/turno/…'
                                else 'Cuando quieras, reservá de nuevo acá: ' || v_base end;
      v_list := v_list || (public._whatsapp_info(v_id)
                           || jsonb_build_object('mensaje', public._render_message(v_body, v_id, v_enlace),
                                                 'tiene_push', exists (select 1 from push_subscriptions p join agenda a on a.customer_id = p.customer_id
                                                                        where a.id = v_id)));
    end loop;
    return jsonb_build_object('vista_previa', true, 'afectados', v_list);
  end if;

  v_block := public.admin_bloquear(p_desde, p_hasta, p_motivo, true, p_professional_id);

  foreach v_id in array v_ids loop
    if p_opcion = 'elegir_otro' then
      v_token := public._new_token();
      update agenda set manage_token_hash = public._hash(v_token), can_rebook = true where id = v_id;
      v_enlace := 'Elegí otro horario acá: ' || v_base || '/turno/' || v_token;
    else
      v_enlace := 'Cuando quieras, reservá de nuevo acá: ' || v_base;
    end if;
    v_msg := public._render_message(v_body, v_id, v_enlace);
    v_push := public._queue_push((select customer_id from agenda where id = v_id), null, 'admin_cancel', 'Cambio en tu turno', v_msg,
                                 case p_opcion when 'elegir_otro' then '/#/' || s.slug || '/turno/' || v_token else '/#/' || s.slug end);
    select c.phone into v_phone from agenda a join customers c on c.id = a.customer_id where a.id = v_id;
    v_list := v_list || (public._whatsapp_info(v_id)
                         || jsonb_build_object('mensaje', v_msg, 'tiene_push', v_push,
                                               'whatsapp_url', 'https://wa.me/' || v_phone || '?text=' || public._urlencode(v_msg)));
  end loop;
  return jsonb_build_object('vista_previa', false, 'bloqueos', v_block -> 'bloqueos', 'afectados', v_list);
end $$;

-- ---------------------------------------------------------------------
-- Lista de espera desde el panel
-- ---------------------------------------------------------------------
create function public.admin_ofrecer_hueco(p_professional_id uuid, p_inicio timestamptz) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  s public.shops := public._require_owner();
begin
  perform public._set_actor('admin');
  return jsonb_build_object('oferta_id', public._on_slot_freed(public._my_professional(s.id, p_professional_id), p_inicio, null));
end $$;

create function public.admin_aprobar_oferta(p_oferta_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  s       public.shops := public._require_owner();
  o       public.offers;
  v_token text;
begin
  perform public._set_actor('admin');
  select * into o from offers where id = p_oferta_id and shop_id = s.id for update;
  if not found or o.status <> 'pending_approval' then raise exception 'OFERTA_NO_DISPONIBLE'; end if;
  if o.expires_at <= now() then raise exception 'OFERTA_VENCIDA'; end if;
  v_token := public._send_offer(o.id);
  return public._whatsapp_info(o.appointment_id)
         || jsonb_build_object('oferta_id', o.id, 'tipo', o.kind, 'token_oferta', v_token,
                               'inicio_propuesto', lower(o.proposed_period), 'vence', (select expires_at from offers where id = o.id));
end $$;

create function public.admin_descartar_oferta(p_oferta_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  s      public.shops := public._require_owner();
  o      public.offers;
  v_next uuid;
begin
  perform public._set_actor('admin');
  select * into o from offers where id = p_oferta_id and shop_id = s.id for update;
  if not found or o.status not in ('pending_approval', 'sent') then raise exception 'OFERTA_NO_DISPONIBLE'; end if;
  perform public._release_hold(o.hold_id);
  update offers set status = 'cancelled', responded_at = now() where id = o.id;
  if o.kind = 'advance' then v_next := public._offer_next(o.freed_slot_id); end if;
  return jsonb_build_object('siguiente_oferta_id', v_next);
end $$;

create function public.admin_enlace_oferta(p_oferta_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  s       public.shops := public._require_owner();
  o       public.offers;
  v_token text := public._new_token();
begin
  select * into o from offers where id = p_oferta_id and shop_id = s.id and status = 'sent' for update;
  if not found then raise exception 'OFERTA_NO_DISPONIBLE'; end if;
  update offers set token_hash = public._hash(v_token) where id = o.id;
  return public._whatsapp_info(o.appointment_id)
         || jsonb_build_object('oferta_id', o.id, 'tipo', o.kind, 'token_oferta', v_token,
                               'inicio_propuesto', lower(o.proposed_period), 'vence', o.expires_at);
end $$;

create function public.admin_registrar_push(p_endpoint text, p_p256dh text, p_auth text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_shop uuid := public.my_shop_id();
begin
  if v_shop is null then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  if p_endpoint !~ '^https://' or length(p_endpoint) > 1000
     or length(coalesce(p_p256dh, '')) not between 20 and 200 or length(coalesce(p_auth, '')) not between 8 and 100 then
    raise exception 'SUSCRIPCION_INVALIDA';
  end if;
  insert into admin_push_subscriptions (shop_id, user_id, endpoint, p256dh, auth)
  values (v_shop, auth.uid(), p_endpoint, p_p256dh, p_auth)
  on conflict (shop_id, endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth, user_id = excluded.user_id;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------------
-- Estadísticas y caja
-- ---------------------------------------------------------------------
create function public.admin_estadisticas(p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  s     public.shops := public._require_owner();
  v_ini timestamptz := p_desde::timestamp at time zone s.timezone;
  v_fin timestamptz := (p_hasta + 1)::timestamp at time zone s.timezone;
  r     jsonb;
begin
  with t as (
    select a.*, (lower(a.period) at time zone s.timezone)::date as dia
      from agenda a where a.shop_id = s.id and a.kind = 'appointment' and lower(a.period) >= v_ini and lower(a.period) < v_fin
  ), ok as (select * from t where status not in ('cancelled_by_customer', 'cancelled_by_admin'))
  select jsonb_build_object(
    'total',      (select count(*) from t),
    'por_estado', coalesce((select jsonb_object_agg(status, n) from (select status, count(*) n from t group by status) x), '{}'),
    'por_dia',    coalesce((select jsonb_agg(jsonb_build_object('dia', dia, 'turnos', n) order by dia) from (select dia, count(*) n from ok group by dia) x), '[]'),
    'por_mes',    coalesce((select jsonb_agg(jsonb_build_object('mes', mes, 'turnos', n) order by mes) from (select to_char(dia, 'YYYY-MM') mes, count(*) n from ok group by 1) x), '[]'),
    'por_profesional', coalesce((select jsonb_agg(jsonb_build_object('profesional', b.name, 'turnos', x.n, 'realizados', x.hechos, 'ingresos_estimados', x.ingresos) order by b.sort_order, b.name)
                               from (select professional_id, count(*) n, count(*) filter (where status = 'completed') hechos,
                                            coalesce(sum(price) filter (where status = 'completed'), 0) ingresos
                                       from ok group by professional_id) x join professionals b on b.id = x.professional_id), '[]'),
    'servicios_mas_pedidos', coalesce((select jsonb_agg(jsonb_build_object('servicio', service_name, 'turnos', n) order by n desc)
                                         from (select service_name, count(*) n from ok group by service_name) x), '[]'),
    'ingresos_estimados', coalesce((select sum(price) from t where status = 'completed'), 0),
    'caja_por_medio', coalesce((select jsonb_object_agg(method, total) from (select method, sum(amount) total from payments
                                  where shop_id = s.id and paid_at >= v_ini and paid_at < v_fin group by method) x), '{}'),
    'caja_por_profesional', coalesce((select jsonb_agg(jsonb_build_object('profesional', coalesce(b.name, 'Sin profesional'), 'total', x.total))
                                    from (select professional_id, sum(amount) total from payments
                                           where shop_id = s.id and paid_at >= v_ini and paid_at < v_fin group by professional_id) x
                                    left join professionals b on b.id = x.professional_id), '[]'),
    'clientes_ausentes', coalesce((select jsonb_agg(jsonb_build_object('nombre', c.name, 'telefono', c.phone, 'ausencias', n) order by n desc)
                                     from (select customer_id, count(*) n from t where status = 'no_show' group by customer_id) x
                                     join customers c on c.id = x.customer_id), '[]')
  ) into r;
  return r;
end $$;

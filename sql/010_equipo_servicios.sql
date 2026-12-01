-- =====================================================================
-- 010 · Equipo, servicios y fotos desde el panel del dueño
--   * qué servicios hace cada profesional (se guardan explícitos)
--   * agregar profesionales y servicios
--   * activar o pausar profesionales y servicios
-- Regla de siempre: un profesional sin filas en professional_services
-- hace todos los servicios. Estas funciones guardan siempre la lista
-- explícita, así un servicio nuevo no se le suma a nadie sin querer.
-- =====================================================================

-- Guarda la lista de servicios de un profesional (reemplaza la anterior)
create function public._set_professional_services(p_shop uuid, p_professional_id uuid, p_service_ids uuid[])
returns void language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_ids uuid[] := (select array_agg(distinct x) from unnest(coalesce(p_service_ids, '{}')) x where x is not null);
begin
  if not exists (select 1 from professionals where id = p_professional_id and shop_id = p_shop) then
    raise exception 'PROFESIONAL_INVALIDO' using errcode = 'P0001';
  end if;
  if v_ids is null or cardinality(v_ids) = 0 then
    raise exception 'ELEGI_AL_MENOS_UN_SERVICIO' using errcode = 'P0001';
  end if;
  if (select count(*) from services where shop_id = p_shop and id = any(v_ids)) <> cardinality(v_ids) then
    raise exception 'SERVICIO_INVALIDO' using errcode = 'P0001';
  end if;
  delete from professional_services where professional_id = p_professional_id;
  insert into professional_services (shop_id, professional_id, service_id)
  select p_shop, p_professional_id, x from unnest(v_ids) x;
end $$;

create function public.admin_profesional_servicios(p_professional_id uuid, p_service_ids uuid[]) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  s public.shops := public._require_owner();
begin
  perform public._set_professional_services(s.id, p_professional_id, p_service_ids);
  return jsonb_build_object('ok', true);
end $$;

create function public.admin_crear_profesional(p_nombre text, p_service_ids uuid[]) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  s public.shops := public._require_owner();
  v_id uuid;
begin
  if p_nombre is null or length(btrim(p_nombre)) not between 1 and 60 then
    raise exception 'NOMBRE_INVALIDO' using errcode = 'P0001';
  end if;
  insert into professionals (shop_id, name, sort_order)
  values (s.id, btrim(p_nombre), coalesce((select max(sort_order) + 1 from professionals where shop_id = s.id), 0))
  returning id into v_id;
  perform public._set_professional_services(s.id, v_id, p_service_ids);
  return jsonb_build_object('id', v_id);
end $$;

create function public.admin_crear_servicio(
  p_nombre text, p_duracion int, p_precio numeric, p_professional_ids uuid[]
) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  s public.shops := public._require_owner();
  v_id uuid;
  v_pros uuid[] := (select array_agg(distinct x) from unnest(coalesce(p_professional_ids, '{}')) x where x is not null);
  p record;
begin
  if p_nombre is null or length(btrim(p_nombre)) not between 1 and 80 then
    raise exception 'NOMBRE_INVALIDO' using errcode = 'P0001';
  end if;
  if v_pros is null or cardinality(v_pros) = 0 then
    raise exception 'ELEGI_AL_MENOS_UN_PROFESIONAL' using errcode = 'P0001';
  end if;
  if (select count(*) from professionals where shop_id = s.id and id = any(v_pros)) <> cardinality(v_pros) then
    raise exception 'PROFESIONAL_INVALIDO' using errcode = 'P0001';
  end if;

  -- Quien hoy "hace todos" (sin filas) pasa a tener su lista explícita antes de sumar el servicio nuevo
  insert into professional_services (shop_id, professional_id, service_id)
  select s.id, pr.id, sv.id
    from professionals pr cross join services sv
   where pr.shop_id = s.id and sv.shop_id = s.id
     and not exists (select 1 from professional_services ps where ps.professional_id = pr.id);

  insert into services (shop_id, name, duration_minutes, price, sort_order)
  values (s.id, btrim(p_nombre), p_duracion, coalesce(p_precio, 0),
          coalesce((select max(sort_order) + 1 from services where shop_id = s.id), 0))
  returning id into v_id;

  insert into professional_services (shop_id, professional_id, service_id)
  select s.id, x, v_id from unnest(v_pros) x;
  return jsonb_build_object('id', v_id);
end $$;

create function public.admin_activar_profesional(p_professional_id uuid, p_activo boolean) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  s public.shops := public._require_owner();
begin
  if not p_activo and (select count(*) from professionals where shop_id = s.id and active and id <> p_professional_id) = 0 then
    raise exception 'DEBE_QUEDAR_UN_PROFESIONAL' using errcode = 'P0001';
  end if;
  update professionals set active = p_activo where id = p_professional_id and shop_id = s.id;
  if not found then raise exception 'PROFESIONAL_INVALIDO' using errcode = 'P0001'; end if;
  return jsonb_build_object('ok', true);
end $$;

create function public.admin_activar_servicio(p_service_id uuid, p_activo boolean) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  s public.shops := public._require_owner();
begin
  update services set active = p_activo where id = p_service_id and shop_id = s.id;
  if not found then raise exception 'SERVICIO_INVALIDO' using errcode = 'P0001'; end if;
  return jsonb_build_object('ok', true);
end $$;

-- Horarios de atención de un profesional (reemplaza los anteriores).
-- p_horarios: [{"dia":1,"desde":"09:00","hasta":"13:00"}, ...]  (0 = domingo)
create function public.admin_guardar_horarios(p_professional_id uuid, p_horarios jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  s public.shops := public._require_owner();
  x jsonb;
  n int := 0;
begin
  if not exists (select 1 from professionals where id = p_professional_id and shop_id = s.id) then
    raise exception 'PROFESIONAL_INVALIDO' using errcode = 'P0001';
  end if;
  if jsonb_typeof(coalesce(p_horarios, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_horarios, '[]'::jsonb)) > 42 then
    raise exception 'HORARIOS_INVALIDOS' using errcode = 'P0001';
  end if;
  delete from working_hours where professional_id = p_professional_id;
  for x in select * from jsonb_array_elements(coalesce(p_horarios, '[]'::jsonb)) loop
    begin
      if (x ->> 'dia')::int not between 0 and 6 or (x ->> 'desde')::time >= (x ->> 'hasta')::time then
        raise exception 'HORARIOS_INVALIDOS' using errcode = 'P0001';
      end if;
    exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow or null_value_not_allowed then
      raise exception 'HORARIOS_INVALIDOS' using errcode = 'P0001';
    end;
    if exists (select 1 from working_hours w where w.professional_id = p_professional_id and w.weekday = (x ->> 'dia')::int
                 and w.start_time < (x ->> 'hasta')::time and (x ->> 'desde')::time < w.end_time) then
      raise exception 'HORARIOS_SUPERPUESTOS' using errcode = 'P0001';
    end if;
    insert into working_hours (shop_id, professional_id, weekday, start_time, end_time)
    values (s.id, p_professional_id, (x ->> 'dia')::int, (x ->> 'desde')::time, (x ->> 'hasta')::time);
    n := n + 1;
  end loop;
  return jsonb_build_object('ok', true, 'franjas', n);
end $$;

-- Foto (logo) y portada del negocio. Las imágenes se suben al bucket
-- `negocios` en la carpeta del negocio; acá sólo se guarda la ruta y se
-- controla que sea de esa carpeta. null = quitar la foto.
create function public.admin_fotos(p_logo_path text, p_portada_path text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  s public.shops := public._require_owner();
  v_pref text := s.id::text || '/';
begin
  if (p_logo_path is not null and (left(p_logo_path, length(v_pref)) <> v_pref or p_logo_path ~ '\.\.'))
     or (p_portada_path is not null and (left(p_portada_path, length(v_pref)) <> v_pref or p_portada_path ~ '\.\.')) then
    raise exception 'RUTA_INVALIDA' using errcode = 'P0001';
  end if;
  update shops set logo_path = p_logo_path, cover_path = p_portada_path where id = s.id;
  return jsonb_build_object('logo', p_logo_path, 'portada', p_portada_path);
end $$;

-- Todo lo que necesita la pantalla "Equipo y servicios"
create function public.equipo_y_servicios() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_shop uuid := public.my_shop_id();
begin
  if v_shop is null then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  return jsonb_build_object(
    'servicios', (select coalesce(jsonb_agg(jsonb_build_object(
                    'id', sv.id, 'nombre', sv.name, 'duracion', sv.duration_minutes, 'precio', sv.price, 'activo', sv.active)
                    order by sv.sort_order, sv.name), '[]'::jsonb)
                  from services sv where sv.shop_id = v_shop),
    'profesionales', (select coalesce(jsonb_agg(jsonb_build_object(
                    'id', pr.id, 'nombre', pr.name, 'activo', pr.active, 'foto', pr.photo_path,
                    'horarios', (select coalesce(jsonb_agg(jsonb_build_object('dia', w.weekday, 'desde', to_char(w.start_time, 'HH24:MI'), 'hasta', to_char(w.end_time, 'HH24:MI'))
                                   order by w.weekday, w.start_time), '[]'::jsonb) from working_hours w where w.professional_id = pr.id),
                    'servicios', (select coalesce(jsonb_agg(sv.id), '[]'::jsonb) from services sv
                                   where sv.shop_id = v_shop and public._professional_does(pr.id, sv.id)))
                    order by pr.sort_order, pr.name), '[]'::jsonb)
                  from professionals pr where pr.shop_id = v_shop)
  );
end $$;

revoke all on function
  public._set_professional_services(uuid, uuid, uuid[]),
  public.admin_profesional_servicios(uuid, uuid[]),
  public.admin_crear_profesional(text, uuid[]),
  public.admin_crear_servicio(text, int, numeric, uuid[]),
  public.admin_activar_profesional(uuid, boolean),
  public.admin_activar_servicio(uuid, boolean),
  public.equipo_y_servicios(),
  public.admin_fotos(text, text),
  public.admin_guardar_horarios(uuid, jsonb)
from public, anon;

grant execute on function
  public.admin_profesional_servicios(uuid, uuid[]),
  public.admin_crear_profesional(text, uuid[]),
  public.admin_crear_servicio(text, int, numeric, uuid[]),
  public.admin_activar_profesional(uuid, boolean),
  public.admin_activar_servicio(uuid, boolean),
  public.equipo_y_servicios(),
  public.admin_fotos(text, text),
  public.admin_guardar_horarios(uuid, jsonb)
to authenticated;

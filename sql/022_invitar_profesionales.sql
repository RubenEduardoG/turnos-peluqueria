-- Cada profesional entra con su propio usuario y ve sólo su agenda.
-- El dueño genera un enlace de invitación (vale 7 días, un solo uso) y se lo
-- manda por WhatsApp. Quien lo abre crea su contraseña y queda como
-- profesional del negocio (rol 'professional' en shop_members).

create table public.staff_invites (
  id              uuid primary key default gen_random_uuid(),
  shop_id         uuid not null references public.shops(id) on delete cascade,
  professional_id uuid not null references public.professionals(id) on delete cascade,
  token_hash      bytea not null unique,
  created_at      timestamptz not null default now(),
  expires_at      timestamptz not null default now() + interval '7 days',
  used_at         timestamptz
);
alter table public.staff_invites enable row level security;
revoke all on public.staff_invites from public, anon, authenticated;

-- El dueño invita a un profesional de su negocio
create or replace function public.invitar_profesional(p_professional_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  s  public.shops := public._require_owner();
  pr public.professionals;
  v_token text := public._new_token();
begin
  select * into pr from professionals where id = p_professional_id and shop_id = s.id;
  if not found then raise exception 'PROFESIONAL_NO_DISPONIBLE'; end if;
  if pr.user_id is not null then raise exception 'YA_TIENE_ACCESO'; end if;
  delete from staff_invites where professional_id = pr.id and used_at is null;
  insert into staff_invites (shop_id, professional_id, token_hash) values (s.id, pr.id, public._hash(v_token));
  return jsonb_build_object('token', v_token, 'profesional', pr.name, 'negocio', s.business_name);
end $$;

-- Lo que ve quien abre el enlace (sin sesión)
create or replace function public.ver_invitacion(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  i public.staff_invites;
begin
  select * into i from staff_invites where token_hash = public._hash(coalesce(p_token, ''));
  if not found or i.used_at is not null or i.expires_at <= now() then raise exception 'INVITACION_INVALIDA'; end if;
  return jsonb_build_object(
    'negocio', (select business_name from shops where id = i.shop_id),
    'profesional', (select name from professionals where id = i.professional_id));
end $$;

-- Quien tiene sesión acepta la invitación
create or replace function public.aceptar_invitacion(p_token text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  i  public.staff_invites;
  pr public.professionals;
begin
  if auth.uid() is null then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  select * into i from staff_invites where token_hash = public._hash(coalesce(p_token, '')) for update;
  if not found or i.used_at is not null or i.expires_at <= now() then raise exception 'INVITACION_INVALIDA'; end if;
  select * into pr from professionals where id = i.professional_id for update;
  if pr.user_id is not null then raise exception 'INVITACION_INVALIDA'; end if;
  if exists (select 1 from shop_members where user_id = auth.uid()) then raise exception 'YA_TENES_NEGOCIO'; end if;
  insert into shop_members (shop_id, user_id, role) values (i.shop_id, auth.uid(), 'professional');
  update professionals set user_id = auth.uid() where id = pr.id;
  update staff_invites set used_at = now() where id = i.id;
  return jsonb_build_object('negocio', (select business_name from shops where id = i.shop_id), 'profesional', pr.name);
end $$;

-- El dueño le saca el acceso (el profesional y sus turnos quedan)
create or replace function public.quitar_acceso_profesional(p_professional_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  s  public.shops := public._require_owner();
  pr public.professionals;
begin
  select * into pr from professionals where id = p_professional_id and shop_id = s.id for update;
  if not found then raise exception 'PROFESIONAL_NO_DISPONIBLE'; end if;
  if pr.user_id is not null then
    if exists (select 1 from shop_members where user_id = pr.user_id and role = 'owner') then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
    delete from shop_members where shop_id = s.id and user_id = pr.user_id and role = 'professional';
    update professionals set user_id = null where id = pr.id;
  end if;
  delete from staff_invites where professional_id = pr.id and used_at is null;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.equipo_y_servicios() returns jsonb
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
                    'acceso', case
                      when pr.user_id is not null and exists (select 1 from shop_members m where m.user_id = pr.user_id and m.role = 'owner') then 'duenio'
                      when pr.user_id is not null then 'si'
                      when exists (select 1 from staff_invites i where i.professional_id = pr.id and i.used_at is null and i.expires_at > now()) then 'invitado'
                      else 'no' end,
                    'horarios', (select coalesce(jsonb_agg(jsonb_build_object('dia', w.weekday, 'desde', to_char(w.start_time, 'HH24:MI'), 'hasta', to_char(w.end_time, 'HH24:MI'))
                                   order by w.weekday, w.start_time), '[]'::jsonb) from working_hours w where w.professional_id = pr.id),
                    'servicios', (select coalesce(jsonb_agg(sv.id), '[]'::jsonb) from services sv
                                   where sv.shop_id = v_shop and public._professional_does(pr.id, sv.id)))
                    order by pr.sort_order, pr.name), '[]'::jsonb)
                  from professionals pr where pr.shop_id = v_shop)
  );
end $$;

revoke all on function public.invitar_profesional(uuid), public.ver_invitacion(text), public.aceptar_invitacion(text),
  public.quitar_acceso_profesional(uuid) from public, anon, authenticated;
grant execute on function public.invitar_profesional(uuid), public.aceptar_invitacion(text),
  public.quitar_acceso_profesional(uuid) to authenticated;
grant execute on function public.ver_invitacion(text) to anon, authenticated;

-- Direcciones que usa la app y no pueden ser de un negocio
create or replace function public._shops_validate() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  begin
    perform now() at time zone new.timezone;
  exception when others then
    raise exception 'ZONA_HORARIA_INVALIDA' using detail = new.timezone;
  end;
  if new.slug in ('admin', 'api', 'app', 'demo', 'www', 'plataforma', 'super', 'turno', 'turnos', 'oferta',
                  'login', 'registro', 'panel', 'soporte', 'ayuda', 'static', 'assets', 'privacidad',
                  'mis-turnos', 'entrar', 'nueva-clave', 'eliminar-cuenta', 'negocios', 'unirme', 'icons') then
    raise exception 'DIRECCION_RESERVADA';
  end if;
  new.updated_at := now();
  return new;
end $$;

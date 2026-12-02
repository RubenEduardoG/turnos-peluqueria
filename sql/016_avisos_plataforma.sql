-- =====================================================================
-- 016 · Avisos al administrador de K-len cuando se registra un negocio
-- Cada registro nuevo deja un aviso en platform_outbox. La Edge Function
-- "avisar-plataforma" lo manda por email (Resend) y, si están configuradas
-- las notificaciones, por push al celular del administrador. El aviso trae
-- un enlace a #/plataforma/aprobar/<id>: una pantalla con un solo botón.
-- Aprobar sigue pidiendo la sesión del administrador: el enlace solo no alcanza.
-- =====================================================================

create table public.platform_outbox (
  id            bigint generated always as identity primary key,
  shop_id       uuid references public.shops(id) on delete cascade,
  kind          text not null,
  title         text not null,
  body          text not null,
  url           text,
  created_at    timestamptz not null default now(),
  sent_at       timestamptz,
  attempts      int not null default 0,
  last_error    text
);
alter table public.platform_outbox enable row level security;   -- sin políticas: sólo la Edge Function (service role)
revoke all on public.platform_outbox from anon, authenticated;

create table public.platform_push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.platform_admins(user_id) on delete cascade,
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now()
);
alter table public.platform_push_subscriptions enable row level security;
revoke all on public.platform_push_subscriptions from anon, authenticated;

-- Cuando el dueño queda asociado a su negocio (último paso del registro)
create function public._avisar_registro() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s     public.shops;
  v_em  text;
  v_url text := coalesce((select app_url from platform_settings where id), '');
begin
  if new.role <> 'owner' then return new; end if;
  select * into s from shops where id = new.shop_id;
  if s.status <> 'pending' then return new; end if;
  select email into v_em from auth.users where id = new.user_id;
  insert into platform_outbox (shop_id, kind, title, body, url)
  values (s.id, 'registro',
          'Nuevo negocio en K-len: ' || s.business_name,
          coalesce('{"barberia":"Barbería","peluqueria":"Peluquería","unas":"Uñas","estetica":"Estética","cejas_pestanas":"Cejas y pestañas","masajes":"Masajes","spa":"Spa","depilacion":"Depilación","maquillaje":"Maquillaje","tatuajes":"Tatuajes","salud":"Salud","psicologia":"Psicología","nutricion":"Nutrición","kinesiologia":"Kinesiología","entrenamiento":"Entrenamiento","clases":"Clases","mascotas":"Mascotas"}'::jsonb ->> s.business_type, 'Otro rubro') || ' · ' || coalesce(v_em, 'sin email')
            || coalesce(' · WhatsApp ' || s.whatsapp_phone, '') || '. Tocá para aceptarlo.',
          v_url || '/#/plataforma/aprobar/' || s.id);
  return new;
end $$;

create trigger shop_members_avisar_registro
  after insert on public.shop_members
  for each row execute function public._avisar_registro();

-- Para la pantalla de aprobar: los datos del negocio y si ya está listo para recibir turnos
create function public.super_negocio(p_shop_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  s public.shops;
begin
  perform public._require_platform_admin();
  select * into s from shops where id = p_shop_id;
  if not found then raise exception 'NEGOCIO_INEXISTENTE'; end if;
  return jsonb_build_object(
    'id', s.id, 'slug', s.slug, 'nombre', s.business_name, 'rubro', s.business_type, 'estado', s.status,
    'activa', public._shop_active(s), 'vence', s.paid_until, 'whatsapp', s.whatsapp_phone,
    'registrada', s.created_at, 'abono', (public._abono_de(s.id) ->> 'monto')::numeric,
    'email_duenio', (select u.email from shop_members m join auth.users u on u.id = m.user_id
                      where m.shop_id = s.id and m.role = 'owner' limit 1),
    'profesionales', (select count(*) from professionals p where p.shop_id = s.id and p.active),
    'servicios', (select count(*) from services v where v.shop_id = s.id and v.active),
    'con_horarios', exists (select 1 from working_hours w where w.shop_id = s.id));
end $$;

-- El administrador activa los avisos en su celular
create function public.super_guardar_push(p_endpoint text, p_p256dh text, p_auth text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  perform public._require_platform_admin();
  if p_endpoint !~ '^https://' or length(p_endpoint) > 1000 then raise exception 'DATOS_INVALIDOS'; end if;
  insert into platform_push_subscriptions (user_id, endpoint, p256dh, auth)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
  return jsonb_build_object('ok', true);
end $$;

-- Para la Edge Function: a quién mandarle el email (sólo service role)
create function public._plataforma_destinatarios() returns table (email text)
language sql stable security definer set search_path = public, pg_temp as $$
  select u.email::text from platform_admins a join auth.users u on u.id = a.user_id where u.email is not null
$$;

revoke execute on function public._avisar_registro(), public.super_negocio(uuid),
  public.super_guardar_push(text, text, text), public._plataforma_destinatarios() from public, anon, authenticated;
grant execute on function public.super_negocio(uuid), public.super_guardar_push(text, text, text) to authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public._plataforma_destinatarios() to service_role;
    grant select, update on public.platform_outbox to service_role;
    grant select, delete on public.platform_push_subscriptions to service_role;
  end if;
end $$;

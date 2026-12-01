-- =====================================================================
-- 001 · Esquema — plataforma de turnos para negocios
--
-- Cada negocio (`shops`) tiene su dirección (/#/<slug>), su logo y sus
-- colores, uno o más profesionales, servicios, clientes y agenda. Todo lleva
-- shop_id y RLS. Los miembros del panel (`shop_members`) tienen rol
-- owner o professional, como tournament_members en Canchita.
--
-- Regla central: todo lo que ocupa tiempo (turnos, bloqueos, vacaciones y
-- retenciones de la lista de espera) vive en `agenda`, y una restricción
-- de exclusión impide que dos filas activas DEL MISMO PROFESIONAL se superpongan.
-- =====================================================================

set search_path = public, extensions;
create extension if not exists btree_gist with schema extensions;

-- ---------------------------------------------------------------------
-- Plataforma
-- ---------------------------------------------------------------------
create table public.platform_admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.platform_settings (
  id      boolean primary key default true check (id),
  app_url text check (app_url is null or app_url ~ '^https://[^\s]+[^/]$')
);
comment on column public.platform_settings.app_url is 'Dirección base de la app, sin barra final. Cada negocio queda en app_url/#/<slug>.';
insert into public.platform_settings default values;

-- ---------------------------------------------------------------------
-- Negocios
-- ---------------------------------------------------------------------
create table public.shops (
  id                              uuid primary key default gen_random_uuid(),
  slug                            text not null unique
                                  check (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$'),
  status                          text not null default 'pending'
                                  check (status in ('pending', 'active', 'suspended')),
  paid_until                      date,
  business_name                   text not null check (length(btrim(business_name)) between 2 and 80),
  business_type                   text not null default 'otro' check (business_type in (
                                    'barberia', 'peluqueria', 'unas', 'estetica', 'cejas_pestanas', 'masajes', 'spa',
                                    'depilacion', 'maquillaje', 'tatuajes', 'salud', 'psicologia', 'nutricion',
                                    'kinesiologia', 'entrenamiento', 'clases', 'mascotas', 'otro')),
  staff_label                     text not null default 'Profesional' check (length(btrim(staff_label)) between 2 and 30),
  whatsapp_phone                  text check (whatsapp_phone is null or whatsapp_phone ~ '^[0-9]{8,15}$'),
  address                         text check (address is null or length(address) <= 200),
  about                           text check (about is null or length(about) <= 600),
  instagram                       text check (instagram is null or instagram ~ '^[A-Za-z0-9._]{1,30}$'),
  logo_path                       text check (logo_path is null or length(logo_path) <= 300),
  cover_path                      text check (cover_path is null or length(cover_path) <= 300),   -- foto de portada
  theme                           text not null default 'vibrante' check (theme in ('vibrante', 'fresco', 'nocturno', 'clasico')),   -- estilo de su página
  color_primary                   text not null default '#1F5F4A' check (color_primary ~ '^#[0-9A-Fa-f]{6}$'),
  color_ink                       text not null default '#141414' check (color_ink ~ '^#[0-9A-Fa-f]{6}$'),
  deposit_link                    text check (deposit_link is null or deposit_link ~ '^https://[^\s]+$'),
  timezone                        text not null default 'America/Argentina/Buenos_Aires',
  booking_enabled                 boolean not null default false,
  auto_confirm                    boolean not null default true,
  slot_step_minutes               int  not null default 15  check (slot_step_minutes between 5 and 240),
  min_booking_notice_minutes      int  not null default 60  check (min_booking_notice_minutes >= 0),
  max_booking_days_ahead          int  not null default 5   check (max_booking_days_ahead between 1 and 365),
  allow_same_day                  boolean not null default true,
  min_cancel_notice_minutes       int  not null default 120 check (min_cancel_notice_minutes >= 0),
  min_reschedule_notice_minutes   int  not null default 120 check (min_reschedule_notice_minutes >= 0),
  max_active_appointments_per_phone int check (max_active_appointments_per_phone > 0),
  no_show_block_threshold         int check (no_show_block_threshold > 0),
  offers_mode                     text not null default 'auto' check (offers_mode in ('off', 'auto', 'approval')),
  offer_response_minutes          int  not null default 15  check (offer_response_minutes between 1 and 1440),
  offer_min_lead_minutes          int  not null default 60  check (offer_min_lead_minutes >= 0),
  proposal_response_hours         int  not null default 24  check (proposal_response_hours between 1 and 168),
  loyalty_every                   int check (loyalty_every between 2 and 50),   -- null = sin tarjeta de fidelidad
  loyalty_reward                  text check (loyalty_reward is null or length(loyalty_reward) <= 80),
  created_at                      timestamptz not null default now(),
  updated_at                      timestamptz not null default now()
);
comment on column public.shops.business_type is 'Rubro del negocio. Define textos por defecto (por ejemplo, cómo se llama a quien atiende).';
comment on column public.shops.staff_label is 'Cómo se llama a quien atiende en este negocio: Barbero, Masajista, Manicura… Editable por el dueño.';
comment on table public.shops is 'status: pending (registrada, falta aprobar) · active · suspended. paid_until: vencimiento del mes pago.';

create function public._shops_validate() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  begin
    perform now() at time zone new.timezone;
  exception when others then
    raise exception 'ZONA_HORARIA_INVALIDA' using detail = new.timezone;
  end;
  if new.slug in ('admin', 'api', 'app', 'demo', 'www', 'plataforma', 'super', 'turno', 'turnos', 'oferta',
                  'login', 'registro', 'panel', 'soporte', 'ayuda', 'static', 'assets', 'privacidad') then
    raise exception 'DIRECCION_RESERVADA';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger shops_validate before insert or update on public.shops
  for each row execute function public._shops_validate();

-- Quién entra al panel de cada negocio (una persona, un negocio)
create table public.shop_members (
  shop_id    uuid not null references public.shops(id) on delete cascade,
  user_id    uuid not null unique references auth.users(id) on delete cascade,
  role       text not null default 'professional' check (role in ('owner', 'professional')),
  created_at timestamptz not null default now(),
  primary key (shop_id, user_id)
);

-- ---------------------------------------------------------------------
-- Profesionales, servicios y horarios
-- ---------------------------------------------------------------------
create table public.professionals (
  id         uuid primary key default gen_random_uuid(),
  shop_id    uuid not null references public.shops(id) on delete cascade,
  name       text not null check (length(btrim(name)) between 1 and 60),
  photo_path text check (photo_path is null or length(photo_path) <= 300),
  user_id    uuid unique references auth.users(id) on delete set null,   -- si el profesional entra al panel
  active     boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  unique (shop_id, id)
);

create table public.services (
  id               uuid primary key default gen_random_uuid(),
  shop_id          uuid not null references public.shops(id) on delete cascade,
  name             text not null check (length(btrim(name)) between 1 and 80),
  description      text check (description is null or length(description) <= 500),
  price            numeric(12, 2) not null check (price >= 0),
  duration_minutes int not null check (duration_minutes between 5 and 600),
  buffer_minutes   int not null default 0 check (buffer_minutes between 0 and 120),
  deposit_amount   numeric(12, 2) check (deposit_amount is null or deposit_amount > 0),   -- seña
  active           boolean not null default true,
  sort_order       int not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (shop_id, id)
);

-- Qué profesional hace qué servicio. Un profesional sin filas acá hace todos.
create table public.professional_services (
  shop_id    uuid not null references public.shops(id) on delete cascade,
  professional_id  uuid not null,
  service_id uuid not null,
  primary key (professional_id, service_id),
  foreign key (shop_id, professional_id)  references public.professionals  (shop_id, id) on delete cascade,
  foreign key (shop_id, service_id) references public.services (shop_id, id) on delete cascade
);

-- Horario semanal de cada profesional. Día sin franjas = franco. Varias franjas = descansos.
create table public.working_hours (
  id         uuid primary key default gen_random_uuid(),
  shop_id    uuid not null references public.shops(id) on delete cascade,
  professional_id  uuid not null,
  weekday    smallint not null check (weekday between 0 and 6),   -- 0 = domingo
  start_time time not null,
  end_time   time not null,
  check (start_time < end_time),
  foreign key (shop_id, professional_id) references public.professionals (shop_id, id) on delete cascade
);
create index working_hours_professional_idx on public.working_hours (professional_id, weekday);

-- ---------------------------------------------------------------------
-- Clientes (privados: nunca se muestran al público)
-- ---------------------------------------------------------------------
create table public.customers (
  id         uuid primary key default gen_random_uuid(),
  shop_id    uuid not null references public.shops(id) on delete cascade,
  name       text not null check (length(btrim(name)) between 2 and 80),
  phone      text not null check (phone ~ '^[0-9]{8,15}$'),
  email      text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  notes      text check (notes is null or length(notes) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shop_id, phone),
  unique (shop_id, id)
);

-- ---------------------------------------------------------------------
-- Agenda
-- ---------------------------------------------------------------------
create table public.agenda (
  id                uuid primary key default gen_random_uuid(),
  shop_id           uuid not null references public.shops(id) on delete cascade,
  professional_id         uuid not null,
  kind              text not null check (kind in ('appointment', 'block', 'hold')),
  status            text not null,
  period            tstzrange not null,
  buffer_minutes    int not null default 0 check (buffer_minutes >= 0),
  occupied          tstzrange not null,            -- period + tiempo extra (trigger)
  customer_id       uuid,
  service_id        uuid,
  service_name      text,
  price             numeric(12, 2),
  duration_minutes  int,
  deposit_amount    numeric(12, 2),
  deposit_status    text not null default 'none' check (deposit_status in ('none', 'pending', 'paid')),
  wants_earlier     boolean not null default false,
  can_rebook        boolean not null default false,
  customer_note     text check (customer_note is null or length(customer_note) <= 500),
  admin_note        text check (admin_note is null or length(admin_note) <= 2000),
  source            text check (source in ('online', 'admin')),
  manage_token_hash bytea unique,
  hold_expires_at   timestamptz,
  reason            text check (reason is null or length(reason) <= 300),
  cancelled_at      timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),

  foreign key (shop_id, professional_id)   references public.professionals   (shop_id, id) on delete restrict,
  foreign key (shop_id, customer_id) references public.customers (shop_id, id) on delete restrict,
  foreign key (shop_id, service_id)  references public.services  (shop_id, id) on delete restrict,
  constraint agenda_period_valid check (
    not isempty(period) and lower(period) is not null and upper(period) is not null
    and lower_inc(period) and not upper_inc(period)
  ),
  constraint agenda_kind_status check (
    (kind = 'appointment' and status in
      ('pending', 'confirmed', 'completed', 'no_show', 'cancelled_by_customer', 'cancelled_by_admin'))
    or (kind in ('block', 'hold') and status in ('active', 'released'))
  ),
  constraint agenda_appointment_fields check (
    kind <> 'appointment' or (
      customer_id is not null and service_id is not null and service_name is not null
      and price is not null and duration_minutes is not null and source is not null
    )
  ),
  constraint agenda_hold_expiry check (kind <> 'hold' or hold_expires_at is not null),

  -- LA regla: un profesional nunca tiene dos cosas activas a la vez.
  constraint agenda_no_overlap exclude using gist (professional_id with =, occupied with &&)
    where (status in ('pending', 'confirmed', 'completed', 'no_show', 'active'))
);
create index agenda_shop_lower_idx   on public.agenda (shop_id, lower(period));
create index agenda_professional_lower_idx on public.agenda (professional_id, lower(period));
create index agenda_customer_idx     on public.agenda (customer_id);

create function public._agenda_compute() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  new.occupied   := tstzrange(lower(new.period),
                              upper(new.period) + make_interval(mins => new.buffer_minutes), '[)');
  new.updated_at := now();
  return new;
end $$;
create trigger agenda_compute before insert or update of period, buffer_minutes, status
  on public.agenda for each row execute function public._agenda_compute();

-- ---------------------------------------------------------------------
-- Lista de espera
-- ---------------------------------------------------------------------
create table public.freed_slots (
  id                    uuid primary key default gen_random_uuid(),
  shop_id               uuid not null references public.shops(id) on delete cascade,
  professional_id             uuid not null references public.professionals(id) on delete cascade,
  start_at              timestamptz not null,
  local_day             date not null,
  origin_appointment_id uuid references public.agenda(id) on delete set null,
  status                text not null default 'open' check (status in ('open', 'offering', 'filled', 'exhausted')),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index freed_slots_status_idx on public.freed_slots (status);

create table public.offers (
  id               uuid primary key default gen_random_uuid(),
  shop_id          uuid not null references public.shops(id) on delete cascade,
  kind             text not null check (kind in ('advance', 'proposal')),
  appointment_id   uuid not null references public.agenda(id) on delete cascade,
  freed_slot_id    uuid references public.freed_slots(id) on delete set null,
  original_period  tstzrange not null,
  proposed_period  tstzrange not null,
  hold_id          uuid references public.agenda(id) on delete set null,
  status           text not null check (status in ('pending_approval', 'sent', 'accepted', 'declined', 'expired', 'cancelled')),
  token_hash       bytea unique,
  expires_at       timestamptz not null,
  has_push         boolean not null default false,
  created_at       timestamptz not null default now(),
  sent_at          timestamptz,
  responded_at     timestamptz,
  constraint offers_kind_slot check (kind <> 'advance' or freed_slot_id is not null)
);
create unique index offers_one_open_per_appointment on public.offers (appointment_id)
  where status in ('pending_approval', 'sent');
create index offers_status_idx on public.offers (status, expires_at);
create index offers_freed_slot_idx on public.offers (freed_slot_id);

-- ---------------------------------------------------------------------
-- Avisos
-- ---------------------------------------------------------------------
create table public.push_subscriptions (
  id          uuid primary key default gen_random_uuid(),
  shop_id     uuid not null references public.shops(id) on delete cascade,
  customer_id uuid not null,
  endpoint    text not null,
  p256dh      text not null,
  auth        text not null,
  created_at  timestamptz not null default now(),
  foreign key (shop_id, customer_id) references public.customers (shop_id, id) on delete cascade,
  unique (shop_id, endpoint)
);

create table public.admin_push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  shop_id    uuid not null references public.shops(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  endpoint   text not null,
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now(),
  unique (shop_id, endpoint)
);

create table public.notification_queue (
  id          bigint generated always as identity primary key,
  shop_id     uuid not null references public.shops(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete cascade,
  to_admin    boolean not null default false,
  offer_id    uuid references public.offers(id) on delete set null,
  kind        text not null,
  title       text not null,
  body        text not null,
  url         text,
  created_at  timestamptz not null default now(),
  sent_at     timestamptz,
  attempts    int not null default 0,
  last_error  text,
  constraint notification_target check (to_admin or customer_id is not null)
);
create index notification_queue_pending_idx on public.notification_queue (created_at) where sent_at is null;

-- Mensajes para cancelaciones. Variables: {nombre} {dia} {hora} {servicio} {profesional} {negocio} {enlace}
create table public.message_templates (
  id         uuid primary key default gen_random_uuid(),
  shop_id    uuid not null references public.shops(id) on delete cascade,
  title      text not null check (length(btrim(title)) between 1 and 60),
  body       text not null check (length(body) between 10 and 1000),
  sort_order int not null default 0,
  active     boolean not null default true
);
create index message_templates_shop_idx on public.message_templates (shop_id);

-- ---------------------------------------------------------------------
-- Caja, galería, pagos a la plataforma, historial
-- ---------------------------------------------------------------------
create table public.payments (
  id             uuid primary key default gen_random_uuid(),
  shop_id        uuid not null references public.shops(id) on delete cascade,
  professional_id      uuid references public.professionals(id) on delete set null,
  appointment_id uuid references public.agenda(id) on delete set null,
  amount         numeric(12, 2) not null check (amount > 0),
  method         text not null check (length(btrim(method)) between 1 and 40),
  paid_at        timestamptz not null default now(),
  note           text check (note is null or length(note) <= 500)
);
create index payments_shop_idx on public.payments (shop_id, paid_at);

create table public.gallery_images (
  id         uuid primary key default gen_random_uuid(),
  shop_id    uuid not null references public.shops(id) on delete cascade,
  path       text not null check (length(path) <= 300),
  caption    text check (caption is null or length(caption) <= 120),
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create table public.subscription_payments (
  id         uuid primary key default gen_random_uuid(),
  shop_id    uuid not null references public.shops(id) on delete cascade,
  amount     numeric(12, 2) check (amount is null or amount >= 0),
  paid_from  date not null,
  paid_until date not null,
  note       text check (note is null or length(note) <= 300),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null
);

create table public.events (
  id         bigint generated always as identity primary key,
  shop_id    uuid not null references public.shops(id) on delete cascade,
  agenda_id  uuid,
  actor      text not null,
  action     text not null,
  detail     jsonb,
  created_at timestamptz not null default now()
);
create index events_shop_idx on public.events (shop_id, created_at);

create function public._agenda_log() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_actor text := coalesce(nullif(current_setting('app.actor', true), ''), 'system');
begin
  if tg_op = 'INSERT' then
    insert into events (shop_id, agenda_id, actor, action, detail)
    values (new.shop_id, new.id, v_actor, 'created',
            jsonb_build_object('kind', new.kind, 'status', new.status, 'professional_id', new.professional_id,
                               'start', lower(new.period), 'end', upper(new.period)));
  elsif new.status is distinct from old.status or new.period is distinct from old.period
        or new.professional_id is distinct from old.professional_id then
    insert into events (shop_id, agenda_id, actor, action, detail)
    values (new.shop_id, new.id, v_actor,
            case when new.status is distinct from old.status then 'status_changed' else 'moved' end,
            jsonb_build_object('kind', new.kind, 'from_status', old.status, 'to_status', new.status,
                               'from_start', lower(old.period), 'to_start', lower(new.period),
                               'from_professional', old.professional_id, 'to_professional', new.professional_id));
  end if;
  return null;
end $$;
create trigger agenda_log after insert or update on public.agenda
  for each row execute function public._agenda_log();

create function public._touch() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin new.updated_at := now(); return new; end $$;
create trigger services_touch    before update on public.services    for each row execute function public._touch();
create trigger customers_touch   before update on public.customers   for each row execute function public._touch();
create trigger freed_slots_touch before update on public.freed_slots for each row execute function public._touch();

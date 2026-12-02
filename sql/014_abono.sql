-- =====================================================================
-- 014 · Abono mensual por profesional y avisos de vencimiento
-- Precio: el primer profesional paga precio_base y cada profesional activo
-- extra paga precio_adicional (pensado para equipos: 4 barberos no pagan 4x).
-- Todos los días se avisa al dueño (push) 5 días antes, 1 día antes, el día
-- que vence y el día después. El push sale cuando 012 está configurado.
-- =====================================================================

alter table public.platform_settings
  add column precio_base      numeric(12,2) not null default 40000 check (precio_base >= 0),
  add column precio_adicional numeric(12,2) not null default 20000 check (precio_adicional >= 0),
  add column pago_link        text check (pago_link is null or pago_link ~ '^https://[^\s]+$'),
  add column contacto_whatsapp text check (contacto_whatsapp is null or contacto_whatsapp ~ '^\+?[0-9]{8,15}$');

comment on column public.platform_settings.pago_link is 'Link de pago (por ejemplo de Mercado Pago). La app no guarda datos de tarjeta.';

-- Cuánto paga por mes un negocio según sus profesionales activos.
create function public._abono_de(p_shop uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  with c as (select greatest(1, (select count(*) from professionals where shop_id = p_shop and active))::int as n),
       p as (select precio_base, precio_adicional from platform_settings where id)
  select jsonb_build_object('profesionales', c.n, 'base', p.precio_base, 'adicional', p.precio_adicional,
                            'monto', p.precio_base + p.precio_adicional * (c.n - 1))
    from c, p
$$;

-- Para el panel del dueño: cuánto paga, cuándo vence y cómo pagar.
create function public.mi_abono() returns jsonb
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
    'contacto_whatsapp', ps.contacto_whatsapp);
end $$;

-- Plataforma: precios y datos de cobro.
create function public.super_precios(p_base numeric, p_adicional numeric, p_pago_link text, p_whatsapp text)
returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  perform public._require_platform_admin();
  if p_base is null or p_base < 0 or p_adicional is null or p_adicional < 0 then raise exception 'PRECIO_INVALIDO'; end if;
  update platform_settings
     set precio_base = p_base, precio_adicional = p_adicional,
         pago_link = nullif(btrim(p_pago_link), ''),
         contacto_whatsapp = nullif(regexp_replace(coalesce(p_whatsapp, ''), '[^0-9+]', '', 'g'), '')
   where id;
  return jsonb_build_object('base', p_base, 'adicional', p_adicional);
end $$;

create function public.super_config() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._require_platform_admin();
  return (select jsonb_build_object('app_url', app_url, 'base', precio_base, 'adicional', precio_adicional,
                                    'pago_link', pago_link, 'contacto_whatsapp', contacto_whatsapp)
            from platform_settings where id);
end $$;

-- super_negocios ahora también dice cuánto paga cada uno.
drop function public.super_negocios();
create function public.super_negocios()
returns table (
  id uuid, slug text, nombre text, email_duenio text, whatsapp text, estado text, vence date,
  activa boolean, profesionales int, servicios int, turnos_ultimos_30_dias int, registrada timestamptz,
  abono numeric
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._require_platform_admin();
  return query
    select s.id, s.slug, s.business_name,
           (select u.email::text from shop_members m join auth.users u on u.id = m.user_id
             where m.shop_id = s.id and m.role = 'owner' limit 1),
           s.whatsapp_phone, s.status, s.paid_until, public._shop_active(s),
           (select count(*)::int from professionals b where b.shop_id = s.id and b.active),
           (select count(*)::int from services sv where sv.shop_id = s.id and sv.active),
           (select count(*)::int from agenda a where a.shop_id = s.id and a.kind = 'appointment' and a.created_at > now() - interval '30 days'),
           s.created_at,
           (public._abono_de(s.id) ->> 'monto')::numeric
      from shops s
     order by (s.status = 'pending') desc, s.paid_until nulls first, s.created_at desc;
end $$;

-- Avisos de vencimiento (una vez por día y por aviso).
create function public._avisar_abonos() returns int
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  s     record;
  v_d   int;
  v_n   int := 0;
  v_t   text;
  v_b   text;
  v_url text := (select app_url from platform_settings where id);
begin
  for s in select * from shops where status = 'active' and paid_until is not null loop
    v_d := s.paid_until - (now() at time zone s.timezone)::date;
    if v_d not in (5, 1, 0, -1) then continue; end if;
    if exists (select 1 from notification_queue q where q.shop_id = s.id and q.kind = 'abono'
                 and q.created_at > now() - interval '20 hours') then continue; end if;
    v_t := case v_d when 5 then 'Tu abono de K-len vence en 5 días'
                    when 1 then 'Tu abono de K-len vence mañana'
                    when 0 then 'Tu abono de K-len vence hoy'
                    else 'Tu abono de K-len venció' end;
    v_b := case when v_d >= 0
                then 'Renovalo para seguir recibiendo reservas. Son $' || replace(to_char((public._abono_de(s.id) ->> 'monto')::numeric, 'FM999,999,990'), ',', '.') || '.'
                else 'Tus clientes ya no pueden reservar. Renovalo desde el panel.' end;
    insert into notification_queue (shop_id, to_admin, kind, title, body, url)
    values (s.id, true, 'abono', v_t, v_b, coalesce(v_url, '') || '/#/panel/negocio');
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

revoke execute on function public._abono_de(uuid), public._avisar_abonos(), public.mi_abono(),
                          public.super_precios(numeric, numeric, text, text), public.super_config(),
                          public.super_negocios() from public, anon, authenticated;
grant execute on function public.mi_abono(), public.super_precios(numeric, numeric, text, text),
                          public.super_config(), public.super_negocios() to authenticated;

-- Todos los días a las 12:05 (hora argentina = 15:05 UTC).
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('klen-avisar-abonos', '5 15 * * *', 'select public._avisar_abonos()');
  end if;
end $$;

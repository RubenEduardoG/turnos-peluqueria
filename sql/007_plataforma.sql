-- =====================================================================
-- 007 · Panel de la plataforma (vos)
-- Ver negocios, activarlas por un período pago, renovar, suspender.
-- Con paid_until vencido, un negocio deja de tomar reservas sola.
-- =====================================================================

create function public.super_negocios()
returns table (
  id uuid, slug text, nombre text, email_duenio text, whatsapp text, estado text, vence date,
  activa boolean, profesionales int, servicios int, turnos_ultimos_30_dias int, registrada timestamptz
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
           s.created_at
      from shops s
     order by (s.status = 'pending') desc, s.paid_until nulls first, s.created_at desc;
end $$;

-- Activa o renueva hasta una fecha. Sin fecha: un mes desde hoy, o desde el
-- vencimiento actual si todavía no venció.
create function public.super_activar(p_shop_id uuid, p_hasta date default null, p_monto numeric default null, p_nota text default null)
returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  s       public.shops;
  v_today date;
  v_from  date;
  v_until date;
begin
  perform public._require_platform_admin();
  select * into s from shops where id = p_shop_id for update;
  if not found then raise exception 'NEGOCIO_INEXISTENTE'; end if;
  v_today := (now() at time zone s.timezone)::date;
  v_from  := greatest(v_today, coalesce(s.paid_until + 1, v_today));
  v_until := coalesce(p_hasta, (v_from + interval '1 month')::date - 1);
  if v_until < v_today then raise exception 'FECHA_INVALIDA'; end if;
  update shops set status = 'active', paid_until = v_until where id = s.id;
  insert into subscription_payments (shop_id, amount, paid_from, paid_until, note, created_by)
  values (s.id, p_monto, v_from, v_until, p_nota, auth.uid());
  return jsonb_build_object('slug', s.slug, 'estado', 'active', 'vence', v_until);
end $$;

create function public.super_suspender(p_shop_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  perform public._require_platform_admin();
  update shops set status = 'suspended' where id = p_shop_id;
  if not found then raise exception 'NEGOCIO_INEXISTENTE'; end if;
  return jsonb_build_object('estado', 'suspended');
end $$;

create function public.super_configurar(p_app_url text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  perform public._require_platform_admin();
  update platform_settings set app_url = p_app_url where id;
  return jsonb_build_object('app_url', p_app_url);
end $$;

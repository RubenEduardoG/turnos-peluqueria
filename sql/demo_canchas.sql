-- =====================================================================
-- Demo · Complejo de canchas de ejemplo para mostrar K-len
-- Pegá este archivo entero en el SQL Editor de Supabase y tocá Run.
-- Crea (o rehace) el negocio  complejo-demo : habilitado permanente,
-- 3 canchas, servicios con seña y horarios de ejemplo. Los precios son de ejemplo.
-- Página:  https://k-len.pages.dev/#/complejo-demo
-- =====================================================================
do $$
declare
  v_shop uuid;
  c1 uuid; c2 uuid; c3 uuid;
  f5 uuid; f5l uuid; f7 uuid;
  d int;
begin
  select id into v_shop from public.shops where slug = 'complejo-demo';
  if v_shop is null then
    insert into public.shops (slug, business_name, business_type, staff_label, status)
    values ('complejo-demo', 'Complejo Demo', 'canchas', 'Cancha', 'active') returning id into v_shop;
  end if;

  update public.shops
     set business_name = 'Complejo Demo', business_type = 'canchas', staff_label = 'Cancha',
         status = 'active', paid_until = null, booking_enabled = true, slot_step_minutes = 60,
         max_booking_days_ahead = 7, min_booking_notice_minutes = 30,
         about = 'Fútbol 5 y fútbol 7 con césped sintético y luz. Reservá tu cancha en segundos, sin llamar.',
         address = 'Zona norte', theme = 'nocturno', color_primary = '#1E9E5A', color_ink = '#FFD23F'
   where id = v_shop;

  -- Canchas (se rehacen con sus horarios y servicios)
  delete from public.professional_services where shop_id = v_shop;
  delete from public.working_hours where shop_id = v_shop;
  delete from public.professionals p where p.shop_id = v_shop
     and not exists (select 1 from public.agenda a where a.professional_id = p.id);
  delete from public.services v where v.shop_id = v_shop
     and not exists (select 1 from public.agenda a where a.service_id = v.id);

  insert into public.professionals (shop_id, name, sort_order) values (v_shop, 'Cancha 1 · F5', 1) returning id into c1;
  insert into public.professionals (shop_id, name, sort_order) values (v_shop, 'Cancha 2 · F5', 2) returning id into c2;
  insert into public.professionals (shop_id, name, sort_order) values (v_shop, 'Cancha 3 · F7', 3) returning id into c3;

  insert into public.services (shop_id, name, description, price, duration_minutes, sort_order, deposit_amount)
  values (v_shop, 'Fútbol 5 · 1 hora', 'Cancha de césped sintético con luz. Pecheras incluidas.', 45000, 60, 1, 15000) returning id into f5;
  insert into public.services (shop_id, name, description, price, duration_minutes, sort_order, deposit_amount)
  values (v_shop, 'Fútbol 5 · 1 hora y media', 'Para los que quieren el tercer tiempo adentro de la cancha.', 65000, 90, 2, 20000) returning id into f5l;
  insert into public.services (shop_id, name, description, price, duration_minutes, sort_order, deposit_amount)
  values (v_shop, 'Fútbol 7 · 1 hora', 'Cancha grande de césped sintético con luz.', 70000, 60, 3, 25000) returning id into f7;

  insert into public.professional_services (shop_id, professional_id, service_id) values
    (v_shop, c1, f5), (v_shop, c1, f5l), (v_shop, c2, f5), (v_shop, c2, f5l), (v_shop, c3, f7);

  -- Horarios: lunes a viernes de 14 a 23, sábado y domingo de 10 a 23
  for d in 0..6 loop
    insert into public.working_hours (shop_id, professional_id, weekday, start_time, end_time)
    select v_shop, c, d, case when d in (0, 6) then time '10:00' else time '14:00' end, time '23:00'
      from unnest(array[c1, c2, c3]) c;
  end loop;

  raise notice 'Listo: https://k-len.pages.dev/#/complejo-demo';
end $$;

select s.business_name, s.status, s.booking_enabled,
       (select count(*) from public.professionals p where p.shop_id = s.id and p.active) as canchas,
       (select count(*) from public.services v where v.shop_id = s.id and v.active) as servicios,
       (select count(*) from public.working_hours w where w.shop_id = s.id) as franjas_horarias
  from public.shops s where s.slug = 'complejo-demo';

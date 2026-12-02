-- =====================================================================
-- Demo · Barbería de ejemplo para mostrar K-len
-- Antes: registrá el negocio en https://k-len.pages.dev/#/registro
--        con la dirección  barberia-demo  y el rubro Barbería.
-- Después pegá este archivo entero en el SQL Editor de Supabase y tocá Run.
-- Hace: te da permiso de administrador de K-len, activa la barbería por
-- 30 días y le carga diseño, 2 barberos, servicios y horarios de ejemplo.
-- Los precios y horarios son de ejemplo: cambialos desde el panel.
-- =====================================================================
do $$
declare
  v_shop  uuid;
  v_owner uuid;
  v_p1    uuid;
  v_p2    uuid;
  d       int;
begin
  select id into v_shop from public.shops where slug = 'barberia-demo';
  if v_shop is null then
    raise exception 'Primero registrá el negocio con la dirección barberia-demo en k-len.pages.dev/#/registro';
  end if;
  select user_id into v_owner from public.shop_members where shop_id = v_shop and role = 'owner';

  -- Vos como administrador de K-len y la dirección de la app
  insert into public.platform_admins (user_id) values (v_owner) on conflict do nothing;
  update public.platform_settings set app_url = 'https://k-len.pages.dev' where id;

  -- La barbería: activa, con diseño de barbería
  update public.shops
     set status = 'active', paid_until = current_date + 30,
         business_name = 'Barbería K-len', business_type = 'barberia', staff_label = 'Barbero',
         about = 'Cortes clásicos y modernos, barba y perfilado. Reservá tu turno en segundos.',
         theme = 'clasico', color_primary = '#B8232F', color_ink = '#1D3FA8'
   where id = v_shop;

  -- Barberos: el que se creó al registrarse pasa a ser Martín, y se suma Leo
  select id into v_p1 from public.professionals where shop_id = v_shop order by created_at limit 1;
  update public.professionals set name = 'Martín', active = true, sort_order = 1 where id = v_p1;
  select id into v_p2 from public.professionals where shop_id = v_shop and name = 'Leo';
  if v_p2 is null then
    insert into public.professionals (shop_id, name, sort_order) values (v_shop, 'Leo', 2) returning id into v_p2;
  end if;

  -- Servicios (sólo si todavía no cargaste ninguno)
  if not exists (select 1 from public.services where shop_id = v_shop) then
    insert into public.services (shop_id, name, description, price, duration_minutes, sort_order) values
      (v_shop, 'Corte', 'Corte a tijera o máquina, lavado incluido.', 9000, 30, 1),
      (v_shop, 'Corte + barba', 'Corte completo y arreglo de barba con toalla caliente.', 13000, 45, 2),
      (v_shop, 'Barba', 'Perfilado y arreglo de barba.', 6000, 20, 3),
      (v_shop, 'Corte niño', 'Hasta 12 años.', 7000, 30, 4);
  end if;

  -- Horarios: Martín de martes a sábado con corte al mediodía; Leo de martes a sábado de corrido
  delete from public.working_hours where shop_id = v_shop and professional_id in (v_p1, v_p2);
  for d in 2..6 loop   -- 2 = martes … 6 = sábado
    insert into public.working_hours (shop_id, professional_id, weekday, start_time, end_time) values
      (v_shop, v_p1, d, '10:00', '14:00'),
      (v_shop, v_p1, d, '15:00', '20:00'),
      (v_shop, v_p2, d, '12:00', '20:00');
  end loop;

  raise notice 'Listo: https://k-len.pages.dev/#/barberia-demo';
end $$;

select s.business_name, s.status, s.paid_until,
       (select count(*) from public.professionals p where p.shop_id = s.id and p.active) as barberos,
       (select count(*) from public.services v where v.shop_id = s.id and v.active) as servicios,
       (select count(*) from public.working_hours w where w.shop_id = s.id) as franjas_horarias
  from public.shops s where s.slug = 'barberia-demo';

-- Rubro "Canchas": complejos que alquilan canchas por hora.
-- Cada cancha se carga como un "profesional" (algo que se reserva por horario),
-- y la app la muestra como "Cancha".
alter table public.shops drop constraint if exists shops_business_type_check;
alter table public.shops add constraint shops_business_type_check check (business_type in (
  'barberia', 'peluqueria', 'unas', 'estetica', 'cejas_pestanas', 'masajes', 'spa',
  'depilacion', 'maquillaje', 'tatuajes', 'salud', 'psicologia', 'nutricion',
  'kinesiologia', 'entrenamiento', 'clases', 'mascotas', 'canchas', 'otro'));

create or replace function public._rubro_label(p_rubro text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select case p_rubro
    when 'barberia'       then 'Barbero'
    when 'peluqueria'     then 'Estilista'
    when 'unas'           then 'Manicura'
    when 'estetica'       then 'Esteticista'
    when 'cejas_pestanas' then 'Especialista'
    when 'masajes'        then 'Masajista'
    when 'spa'            then 'Terapeuta'
    when 'maquillaje'     then 'Maquillador'
    when 'tatuajes'       then 'Tatuador'
    when 'entrenamiento'  then 'Entrenador'
    when 'clases'         then 'Profe'
    when 'canchas'        then 'Cancha'
    else 'Profesional'
  end
$$;

-- El aviso de registro nombra el rubro nuevo
create or replace function public._avisar_registro() returns trigger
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
          coalesce('{"barberia":"Barbería","peluqueria":"Peluquería","unas":"Uñas","estetica":"Estética","cejas_pestanas":"Cejas y pestañas","masajes":"Masajes","spa":"Spa","depilacion":"Depilación","maquillaje":"Maquillaje","tatuajes":"Tatuajes","salud":"Salud","psicologia":"Psicología","nutricion":"Nutrición","kinesiologia":"Kinesiología","entrenamiento":"Entrenamiento","clases":"Clases","mascotas":"Mascotas","canchas":"Canchas"}'::jsonb ->> s.business_type, 'Otro rubro') || ' · ' || coalesce(v_em, 'sin email')
            || coalesce(' · WhatsApp ' || s.whatsapp_phone, '') || '. Tocá para aceptarlo.',
          v_url || '/#/plataforma/aprobar/' || s.id);
  return new;
end $$;

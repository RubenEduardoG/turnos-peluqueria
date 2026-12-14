-- Pruebas de flujos completos: plataforma con varias negocios y varios profesionales.
-- Corre con test/correr_pruebas.sh. Termina con error ante el primer fallo.
-- Servicios, horarios y nombres son DATOS DE PRUEBA.
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on
\set ROOT 'reset role;'
\set ANON 'reset role; set request.jwt.claims to ''''; set role anon;'
\set SUPER 'reset role; set request.jwt.claims to ''{"sub":"00000000-0000-0000-0000-000000000001"}''; set role authenticated;'
\set ADMIN 'reset role; set request.jwt.claims to ''{"sub":"00000000-0000-0000-0000-00000000a001"}''; set role authenticated;'
\set PROF2 'reset role; set request.jwt.claims to ''{"sub":"00000000-0000-0000-0000-00000000d004"}''; set role authenticated;'
\set ADMINB 'reset role; set request.jwt.claims to ''{"sub":"00000000-0000-0000-0000-00000000b002"}''; set role authenticated;'
\set OTRO 'reset role; set request.jwt.claims to ''{"sub":"00000000-0000-0000-0000-00000000c003"}''; set role authenticated;'

-- ---------- utilidades ----------
create function public.t_ok(c boolean, m text) returns void language plpgsql as $$
begin
  if not coalesce(c, false) then raise exception 'FALLO: %', m; end if;
  raise notice 'OK  %', m;
end $$;
create function public.t_err(p_sql text, p_expect text, m text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if position(p_expect in sqlerrm) > 0 then raise notice 'OK  % (error %)', m, p_expect; return; end if;
    raise exception 'FALLO: % → se esperaba % y vino: %', m, p_expect, sqlerrm;
  end;
  raise exception 'FALLO: % → se esperaba el error %', m, p_expect;
end $$;
create function public.t_at(p_hora text, p_dias int) returns timestamptz language sql stable as $$
  select (((now() at time zone 'America/Argentina/Buenos_Aires')::date + p_dias) + p_hora::time) at time zone 'America/Argentina/Buenos_Aires'
$$;
create function public.t_d(p_dias int) returns date language sql stable as $$
  select (now() at time zone 'America/Argentina/Buenos_Aires')::date + p_dias
$$;
create function public.t_h(p_svc uuid, p_dias int, p_professional uuid default '00000000-0000-0000-0000-0000000000f1', p_slug text default 'negocio-a')
returns setof timestamptz language sql stable as $$ select * from public.horarios_disponibles(p_slug, p_svc, p_professional, public.t_d(p_dias)) $$;
grant execute on function public.t_ok(boolean, text), public.t_err(text, text, text), public.t_at(text, int),
  public.t_d(int), public.t_h(uuid, int, uuid, text) to anon, authenticated;

\set S60 '''00000000-0000-0000-0000-000000000060'''
\set S30 '''00000000-0000-0000-0000-000000000030'''
\set S6015 '''00000000-0000-0000-0000-000000000061'''
\set S90 '''00000000-0000-0000-0000-000000000090'''
\set SB '''00000000-0000-0000-0000-0000000000b1'''
\set F1 '''00000000-0000-0000-0000-0000000000f1'''
\set F2 '''00000000-0000-0000-0000-0000000000f2'''

insert into auth.users values
  ('00000000-0000-0000-0000-000000000001', 'duenio@plataforma.test'),
  ('00000000-0000-0000-0000-00000000a001', 'negocio.a@test'),
  ('00000000-0000-0000-0000-00000000b002', 'negocio.b@test'),
  ('00000000-0000-0000-0000-00000000c003', 'otro@test'),
  ('00000000-0000-0000-0000-00000000d004', 'profesional.dos@test');
insert into platform_admins values ('00000000-0000-0000-0000-000000000001');

\echo '--- 1. Registro y aprobación'
:ADMIN
select t_ok((registrar_negocio('negocio-a', 'Negocio A', '+54 9 11 0000-0000', 'Profesional Uno', 'masajes') ->> 'estado') = 'pending',
            'el negocio A se registra: queda pendiente');
select t_ok((mi_negocio() ->> 'rol') = 'owner', 'quien la registró queda como dueño');
select t_err('select registrar_negocio(''otra'', ''Otra'')', 'YA_TENES_NEGOCIO', 'un negocio por cuenta');
select t_ok((select count(*) from professionals) = 1 and (select count(*) from message_templates) = 5,
            'se crea su primer profesional y 5 mensajes listos');
:ROOT
update professionals set id = :F1 where name = 'Profesional Uno';
:ADMIN
update shops set slot_step_minutes = 30, min_booking_notice_minutes = 60, max_booking_days_ahead = 30,
       min_cancel_notice_minutes = 120, min_reschedule_notice_minutes = 120, offer_response_minutes = 15,
       offer_min_lead_minutes = 60, booking_enabled = true, deposit_link = 'https://mpago.la/prueba',
       color_primary = '#AA3300', loyalty_every = 10, loyalty_reward = 'Corte gratis';
insert into professionals (id, name) values (:F2, 'Profesional Dos');
insert into services (id, name, price, duration_minutes, buffer_minutes, deposit_amount) values
  (:S60, 'Servicio 60', 1000, 60, 0, null), (:S30, 'Servicio 30', 500, 30, 0, null),
  (:S6015, 'Servicio 60 + 15 extra', 1200, 60, 15, 300), (:S90, 'Servicio 90', 1500, 90, 0, null);
insert into professional_services (professional_id, service_id) values (:F2, :S30);
insert into working_hours (professional_id, weekday, start_time, end_time)
  select :F1::uuid, d, time '09:00', time '13:00' from generate_series(0, 6) d
  union all select :F1::uuid, d, time '14:00', time '20:00' from generate_series(0, 6) d
  union all select :F2::uuid, d, time '09:00', time '13:00' from generate_series(0, 6) d;
select t_err('update shops set status = ''active''', 'permission denied', 'el dueño no puede activarse solo');
select t_err('update shops set paid_until = current_date + 365', 'permission denied', 'ni extender su vencimiento');
select t_err('update shops set slug = ''otra-direccion''', 'permission denied', 'ni cambiar la dirección del QR');
:ANON
select t_err('select negocio_bundle(''negocio-a'')', 'NEGOCIO_INEXISTENTE', 'pendiente: no es pública');
:OTRO
select t_err('select registrar_negocio(''negocio-a'', ''Copia'')', 'DIRECCION_EN_USO', 'dirección tomada');
select t_err('select registrar_negocio(''panel'', ''Panel'')', 'DIRECCION_RESERVADA', 'dirección reservada');
select t_err('select super_negocios()', 'NO_AUTORIZADO', 'un usuario común no ve el panel de la plataforma');
:SUPER
select super_configurar('https://prueba.pages.dev') is not null as x \gset
select t_ok((select estado from super_negocios() where slug = 'negocio-a') = 'pending', 'el dueño de la plataforma ve la solicitud');
select t_ok((super_activar((select id from super_negocios() where slug = 'negocio-a')) ->> 'vence')::date
            = (t_d(0) + interval '1 month')::date - 1, 'activa A por un mes');
:ANON
select negocio_bundle('negocio-a') as bundle \gset
select t_ok((:'bundle'::jsonb -> 'negocio' ->> 'reservas_habilitadas')::boolean, 'activa: A toma reservas');
select t_ok(jsonb_array_length(:'bundle'::jsonb -> 'profesionales') = 2 and jsonb_array_length(:'bundle'::jsonb -> 'servicios') = 4,
            'la portada trae 2 profesionales y 4 servicios en una llamada');
select t_ok((:'bundle'::jsonb -> 'negocio' ->> 'color_principal') = '#AA3300', 'con sus colores');
select t_ok((select count(*) from jsonb_array_elements(buscar_negocios('negocio')) ) = 1, 'aparece en el buscador');
select t_ok((select count(*) from jsonb_array_elements(buscar_negocios(null, 'masajes'))) = 1
            and (select count(*) from jsonb_array_elements(buscar_negocios(null, 'barberia'))) = 0, 'se puede filtrar por rubro');
select t_ok((:'bundle'::jsonb -> 'negocio' ->> 'etiqueta_profesional') = 'Masajista', 'la portada dice cómo se llama a quien atiende');

\echo '--- 2. Seguridad'
select t_err('select * from agenda', 'permission denied', 'anon no lee la agenda');
select t_err('select * from customers', 'permission denied', 'anon no lee clientes');
select t_err('select panel_dia(current_date)', 'permission denied', 'anon no usa el panel');
select t_err('select _offer_next(null)', 'permission denied', 'anon no usa funciones internas');
select t_err('select super_negocios()', 'permission denied', 'anon no usa el panel de la plataforma');

\echo '--- 3. Disponibilidad por profesional'
select t_ok((select count(*) from t_h(:S60, 2)) = 18, 'Profesional Uno: 18 horarios de 60 min (con descanso)');
select t_ok((select count(*) from t_h(:S60, 2, :F2)) = 0, 'Profesional Dos no hace el servicio de 60');
select t_ok((select count(*) from t_h(:S30, 2, :F2)) = 8, 'Profesional Dos: 8 horarios de 30 min a la mañana');
select t_ok((select count(*) from horarios_disponibles('negocio-a', :S30, null, t_d(2)))
            = (select count(*) from (select * from t_h(:S30, 2) union select * from t_h(:S30, 2, :F2)) x),
            'con cualquiera se ven los horarios libres de los dos profesionales');
select t_ok((select horarios from dias_disponibles('negocio-a', :S30, null, t_d(2), t_d(2)))
            = (select count(*) from horarios_disponibles('negocio-a', :S30, null, t_d(2))), 'y los días cuentan esos mismos horarios');
select t_ok((reservar('negocio-a', :S30, null, t_at('10:00', 25), 'Cualquiera Uno', '5491100000071', null, null, true) ->> 'profesional') is not null
            and (reservar('negocio-a', :S30, null, t_at('10:00', 25), 'Cualquiera Dos', '5491100000072', null, null, true) ->> 'profesional') is not null,
            'dos reservas con cualquiera a la misma hora van a profesionales distintos');
select t_err(format('select reservar(''negocio-a'', %L, null, %L, ''Cualquiera Tres'', ''5491100000073'', null, null, true)', :S30, t_at('10:00', 25)),
             'HORARIO_NO_DISPONIBLE', 'la tercera a esa hora ya no entra');
:ROOT
select t_ok((select count(distinct professional_id) from agenda where lower(period) = t_at('10:00', 25)) = 2
            and (select count(*) from agenda where lower(period) = t_at('10:00', 25)) = 2, 'cada uno quedó con su turno');
:ANON
select t_ok((select count(*) from t_h(:S60, 40)) = 0, 'no más allá del límite de días');

\echo '--- 4. Reservas (día +2, Profesional Uno)'
select reservar('negocio-a', :S60, :F1, t_at('10:00', 2), 'Lucas',   '5491100000001', null, null, true) ->> 'token' as tok_lucas \gset
select reservar('negocio-a', :S60, :F1, t_at('11:00', 2), 'Martín',  '5491100000002', null, null, true) ->> 'token' as tok_martin \gset
select reservar('negocio-a', :S60, :F1, t_at('12:00', 2), 'Facundo', '5491100000003', null, null, true) ->> 'token' as tok_facundo \gset
select reservar('negocio-a', :S60, :F1, t_at('14:00', 2), 'Juan',    '5491100000004', null, null, true) ->> 'token' as tok_juan \gset
select reservar('negocio-a', :S60, :F1, t_at('15:00', 2), 'Nicolás', '5491100000005', null, null, true) ->> 'token' as tok_nico \gset
select reservar('negocio-a', :S30, :F2, t_at('10:00', 2), 'Pablo',   '5491100000009', null, null, true) ->> 'token' as tok_pablo \gset
select t_ok(:'tok_pablo' is not null, 'a la misma hora, otro profesional sí puede atender');
select t_ok((select profesional from mis_turnos(array[:'tok_facundo'])) = 'Profesional Uno', 'Mis turnos muestra con quién');
select t_ok((select count(*) from mis_turnos(array['enlace-falso'])) = 0, 'un enlace falso no muestra nada');
select t_err(format('select reservar(''negocio-a'', %L, %L, %L, ''Otro'', ''5491100000099'', null, null, true)', :S60, :F1, t_at('10:30', 2)),
             'HORARIO_NO_DISPONIBLE', 'no se superponen turnos del mismo profesional');
select t_err(format('select reservar(''negocio-a'', %L, %L, %L, ''Otro'', ''5491100000099'', null, null, true)', :S60, :F2, t_at('11:00', 2)),
             'HORARIO_NO_DISPONIBLE', 'un profesional no toma un servicio que no hace');
select t_err(format('select reservar(''negocio-a'', %L, %L, %L, ''Otro'', ''5491100000099'', null, null, false)', :S60, :F1, t_at('16:00', 2)),
             'FALTA_CONSENTIMIENTO', 'hace falta aceptar el aviso de privacidad');

\echo '--- 5. Seña'
select reservar('negocio-a', :S6015, :F1, t_at('16:00', 3), 'Ana', '5491100000006', null, null, true) as res_ana \gset
select t_ok((:'res_ana'::jsonb ->> 'link_sena') = 'https://mpago.la/prueba' and (:'res_ana'::jsonb ->> 'sena')::numeric = 300,
            'el servicio con seña devuelve el link de Mercado Pago');
select (:'res_ana'::jsonb ->> 'token') as tok_ana \gset
select t_ok((select estado_sena from mis_turnos(array[:'tok_ana'])) = 'pending', 'la seña queda pendiente');
:ADMIN
select admin_marcar_sena((select id from agenda where customer_note is null and service_name = 'Servicio 60 + 15 extra'), true) is not null as x \gset
:ANON
select t_ok((select estado_sena from mis_turnos(array[:'tok_ana'])) = 'paid', 'el dueño la marca como recibida');
select t_ok(not exists (select 1 from t_h(:S30, 3) h where h = t_at('17:00', 3)), '17:00 ocupado por el tiempo extra');

\echo '--- 6. Lista de espera: Martín cancela → Facundo → cascada a Juan'
select registrar_push(:'tok_facundo', 'https://fcm.googleapis.com/fcm/send/facundo', repeat('k', 40), repeat('a', 16)) is not null as x \gset
select registrar_push(:'tok_juan', 'https://fcm.googleapis.com/fcm/send/juan', repeat('k', 40), repeat('a', 16)) is not null as x \gset
select t_err(format('select preferencia_adelanto(%L, true)', :'tok_lucas'), 'NECESITA_NOTIFICACIONES', 'sin notificaciones no hay aviso de adelanto');
select preferencia_adelanto(:'tok_facundo', true) is not null as x \gset
select preferencia_adelanto(:'tok_juan', true) is not null as x \gset
select cancelar_turno(:'tok_martin') is not null as x \gset
:ROOT
select t_ok((select count(*) from offers o join agenda a on a.id = o.appointment_id join customers c on c.id = a.customer_id
             where c.name = 'Facundo' and o.status = 'sent' and lower(o.proposed_period) = t_at('11:00', 2)) = 1,
            'la oferta de las 11:00 le llega sola a Facundo');
select split_part(q.url, '/oferta/', 2) as tok_of_facundo from notification_queue q join customers c on c.id = q.customer_id
 where c.name = 'Facundo' and q.kind = 'advance' \gset
select t_ok((select url from notification_queue q join customers c on c.id = q.customer_id where c.name = 'Facundo' and q.kind = 'advance')
            like '/#/negocio-a/oferta/%', 'el enlace sigue las rutas de la app');
:ANON
select t_ok(not exists (select 1 from t_h(:S30, 2) h where h = t_at('11:00', 2)), 'el hueco queda retenido');
select t_ok(exists (select 1 from t_h(:S30, 2, :F2) h where h = t_at('11:00', 2)), 'la retención es sólo de ese profesional');
select t_ok((responder_oferta(:'tok_of_facundo', true) ->> 'result') = 'aceptada', 'Facundo acepta');
select t_ok((select inicio from mis_turnos(array[:'tok_facundo'])) = t_at('11:00', 2), 'Facundo pasó a las 11:00');
:ROOT
select t_ok((select count(*) from offers o join agenda a on a.id = o.appointment_id join customers c on c.id = a.customer_id
             where c.name = 'Juan' and o.status = 'sent' and lower(o.proposed_period) = t_at('12:00', 2)) = 1,
            'cascada: las 12:00 le llegan a Juan');
:ANON
select t_ok((responder_oferta_de_mi_turno(:'tok_juan', false) ->> 'result') = 'rechazada', 'Juan rechaza desde Mis turnos');
:ROOT
select t_ok((select status from freed_slots order by created_at desc limit 1) = 'exhausted', 'sin más candidatos con avisos, se cierra');
:ANON
select t_ok(exists (select 1 from t_h(:S60, 2) h where h = t_at('12:00', 2)), 'las 12:00 vuelven al público');

\echo '--- 7. Propuesta, reprogramación y bloqueos'
:ADMIN
select admin_proponer_horario((select a.id from agenda a join customers c on c.id = a.customer_id where c.name = 'Lucas'),
                              t_at('16:00', 2)) ->> 'token_oferta' as tok_prop \gset
:ANON
select t_ok((select inicio from mis_turnos(array[:'tok_lucas'])) = t_at('10:00', 2), 'mientras decide, Lucas sigue a las 10:00');
select t_ok((responder_oferta(:'tok_prop', true) ->> 'result') = 'aceptada', 'Lucas acepta la propuesta');
select t_ok((reprogramar_turno(:'tok_nico', t_at('17:00', 2)) ->> 'inicio')::timestamptz = t_at('17:00', 2), 'Nicolás cambia su horario solo');
:ADMIN
select t_err(format('select admin_bloquear(%L, %L, ''Imprevisto'')', t_at('13:30', 2), t_at('15:00', 2)),
             'HAY_TURNOS_EN_CONFLICTO', 'bloquear sobre turnos avisa del conflicto');
select t_ok(jsonb_array_length(admin_bloquear_resto_jornada(t_at('13:30', 2), 'Imprevisto', true) -> 'turnos_cancelados') = 3,
            'bloquear el resto del día (toda el negocio) cancela 3 turnos');
select t_ok((admin_bloquear_dias(t_d(5), t_d(7), 'Vacaciones', false, :F2) -> 'bloqueos' ->> 0) is not null,
            'vacaciones sólo de Profesional Dos');
:ANON
select t_ok((select count(*) from t_h(:S30, 6, :F2)) = 0 and (select count(*) from t_h(:S30, 6)) > 0,
            'durante sus vacaciones, Profesional Uno sigue atendiendo');

\echo '--- 8. Panel del día y profesional con acceso propio'
:ADMIN
select panel_dia(t_d(2)) as dia \gset
select t_ok(jsonb_array_length(:'dia'::jsonb -> 'profesionales') = 2, 'el dueño ve las columnas de los dos profesionales');
select t_ok(exists (select 1 from jsonb_array_elements(:'dia'::jsonb -> 'items') i where i ->> 'cliente' = 'Pablo'), 'y todos los turnos del día');
select t_ok((select p ->> 'acceso' from jsonb_array_elements(equipo_y_servicios() -> 'profesionales') p where (p ->> 'id')::uuid = :F1) = 'duenio'
            and (select p ->> 'acceso' from jsonb_array_elements(equipo_y_servicios() -> 'profesionales') p where (p ->> 'id')::uuid = :F2) = 'no',
            'el equipo muestra quién ya tiene acceso');
select t_err(format('select invitar_profesional(%L)', :F1), 'YA_TIENE_ACCESO', 'no se invita a quien ya entra');
select invitar_profesional(:F2) ->> 'token' as inv_viejo \gset
select invitar_profesional(:F2) ->> 'token' as inv \gset
select t_ok((select p ->> 'acceso' from jsonb_array_elements(equipo_y_servicios() -> 'profesionales') p where (p ->> 'id')::uuid = :F2) = 'invitado',
            'el dueño invita a Profesional Dos');
:OTRO
select t_err(format('select invitar_profesional(%L)', :F2), 'NO_AUTORIZADO', 'otro usuario no puede invitar');
:ANON
select t_ok((ver_invitacion(:'inv') ->> 'profesional') = 'Profesional Dos', 'quien abre el enlace ve a quién invitan');
select t_err(format('select ver_invitacion(%L)', :'inv_viejo'), 'INVITACION_INVALIDA', 'el enlace anterior deja de valer');
select t_err(format('select aceptar_invitacion(%L)', :'inv'), 'permission denied', 'para aceptar hay que tener cuenta');
:ADMIN
select t_err(format('select aceptar_invitacion(%L)', :'inv'), 'YA_TENES_NEGOCIO', 'quien ya tiene negocio no puede sumarse a otro');
:PROF2
select t_ok((aceptar_invitacion(:'inv') ->> 'negocio') = 'Negocio A', 'Profesional Dos acepta y queda en el negocio');
select t_err(format('select aceptar_invitacion(%L)', :'inv'), 'INVITACION_INVALIDA', 'el enlace sirve una sola vez');
select t_ok((mi_negocio() ->> 'rol') = 'professional', 'Profesional Dos entra con rol profesional');
select t_ok(not exists (select 1 from agenda where professional_id <> :F2), 've sólo su agenda');
select t_ok(jsonb_array_length(panel_dia(t_d(2)) -> 'profesionales') = 1, 'su panel del día muestra sólo su columna');
select t_err(format('select admin_crear_turno(%L, %L, %L, ''X Y'', ''5491100000077'')', :F2, :S30, t_at('12:00', 4)),
             'NO_AUTORIZADO', 'no crea turnos (sólo el dueño)');
update services set price = 1 where id = :S30;
:ROOT
select t_ok((select price from services where id = :S30) = 500, 'no cambia precios');

\echo '--- 9. Fidelidad e historial'
:ADMIN
select admin_crear_turno(:F1, :S30, date_trunc('minute', now()) - interval '3 hours', 'Lucas', '5491100000001', null, true) ->> 'turno_id' as pasado \gset
select admin_marcar_turno(:'pasado', 'completed') is not null as x \gset
:ANON
select t_ok((select cortes_realizados from mis_turnos(array[:'tok_lucas'])) = 1
            and (select fidelidad_cada from mis_turnos(array[:'tok_lucas'])) = 10, 'Lucas lleva 1 de 10 cortes');

\echo '--- 10. Bloquear y avisar (por profesional)'
:ADMIN
select admin_registrar_push('https://fcm.googleapis.com/fcm/send/admin-a', repeat('k', 40), repeat('a', 16)) is not null as x \gset
:ANON
select reservar('negocio-a', :S30, :F1, t_at('10:00', 3), 'Diego', '5491100000012', null, null, true) ->> 'token' as tok_diego \gset
select reservar('negocio-a', :S30, :F2, t_at('10:00', 3), 'Eva',   '5491100000013', null, null, true) ->> 'token' as tok_eva \gset
:ADMIN
select t_ok((select count(*) from notification_queue where to_admin and title = 'Nueva reserva' and body like 'Diego · Servicio 30 con Profesional Uno%') = 1,
            'al dueño le llega "Nueva reserva" con el profesional');
select t_ok(jsonb_array_length(admin_cancelar_y_avisar(t_at('09:00', 3), t_at('13:00', 3), 'elegir_otro',
              (select id from message_templates where title = 'Imprevisto'), null, null, false, :F1) -> 'afectados') = 1,
            'avisar sólo a los clientes de Profesional Uno: vista previa con Diego');
select admin_cancelar_y_avisar(t_at('09:00', 3), t_at('13:00', 3), 'elegir_otro',
         (select id from message_templates where title = 'Problema de salud'), null, 'Salud', true, :F1) as res \gset
select t_ok((:'res'::jsonb -> 'afectados' -> 0 ->> 'mensaje') like 'Hola Diego, ¿cómo estás? Por un problema de salud Profesional Uno no va a poder atenderte el % a las 10:00.%https://prueba.pages.dev/#/negocio-a/turno/%',
            'mensaje personal con profesional y enlace');
select substring(:'res'::jsonb -> 'afectados' -> 0 ->> 'mensaje' from '/turno/([0-9a-f]{64})') as tok_diego2 \gset
:ANON
select t_ok((select estado from mis_turnos(array[:'tok_eva'])) = 'confirmed', 'Eva (Profesional Dos) no se toca');
select t_ok((reprogramar_turno(:'tok_diego2', t_at('15:00', 3)) ->> 'inicio')::timestamptz = t_at('15:00', 3), 'Diego elige otro horario');

\echo '--- 11. Segundo negocio con un solo profesional: aislamiento'
:ADMINB
select registrar_negocio('negocio-b', 'Negocio B') is not null as x \gset
update shops set slot_step_minutes = 30, booking_enabled = true, max_booking_days_ahead = 30;
insert into services (id, name, price, duration_minutes) values (:SB, 'Corte B', 800, 60);
insert into working_hours (professional_id, weekday, start_time, end_time) select (select id from professionals), d, time '09:00', time '20:00' from generate_series(0, 6) d;
:SUPER
select super_activar((select id from super_negocios() where slug = 'negocio-b'), t_d(10), 15000, 'Transferencia') is not null as x \gset
:ANON
select reservar('negocio-b', :SB, null, t_at('10:00', 8), 'Lucas', '5491100000001', null, null, true) ->> 'token' as tok_lucas_b \gset
select t_ok(:'tok_lucas_b' is not null, 'con un solo profesional no hace falta elegirlo');
select t_err(format('select reservar(''negocio-b'', %L, null, %L, ''X Y'', ''5491100000077'', null, null, true)', :S60, t_at('12:00', 8)),
             'SERVICIO_NO_DISPONIBLE', 'no se reserva en B un servicio de A');
select t_err(format('select reservar(''negocio-b'', %L, %L, %L, ''X Y'', ''5491100000077'', null, null, true)', :SB, :F1, t_at('12:00', 8)),
             'PROFESIONAL_NO_DISPONIBLE', 'ni con un profesional de A');
:ADMINB
select t_ok((select count(*) from agenda) = 1 and (select count(*) from customers) = 1, 'B ve sólo su turno y su cliente');
select t_ok((select count(*) from professionals) = 1 and (select count(*) from shops) = 1, 'y sólo sus profesionales y su negocio');
:ROOT
select (select a.id from agenda a join shops s on s.id = a.shop_id where s.slug = 'negocio-a' and a.kind = 'appointment' and a.status = 'confirmed' limit 1) as turno_a \gset
select id as shop_a from shops where slug = 'negocio-a' \gset
:ADMINB
select t_err(format('select admin_cancelar_turno(%L)', :'turno_a'), 'TURNO_INEXISTENTE', 'B no cancela turnos de A');
select t_err(format('select admin_bloquear(%L, %L, null, false, %L)', t_at('09:00', 9), t_at('10:00', 9), :F1), 'PROFESIONAL_NO_DISPONIBLE',
             'ni bloquea profesionales de A');
select t_err(format('insert into services (shop_id, name, price, duration_minutes) values (%L, ''Intruso'', 1, 30)', :'shop_a'),
             'row-level security', 'B no crea servicios en A');
select t_err('select super_activar(my_shop_id())', 'NO_AUTORIZADO', 'un dueño no usa funciones de la plataforma');

\echo '--- 12. Vencimiento y suspensión'
:ROOT
update shops set paid_until = t_d(-1) where slug = 'negocio-b';
:ANON
select t_ok(not (negocio_bundle('negocio-b') -> 'negocio' ->> 'reservas_habilitadas')::boolean, 'B vencida deja de tomar reservas');
select t_ok((select count(*) from mis_turnos(array[:'tok_lucas_b'])) = 1, 'sus clientes siguen viendo sus turnos');
select t_ok((select count(*) from jsonb_array_elements(buscar_negocios('negocio'))) = 1, 'y no aparece en el buscador');
:SUPER
select t_ok((super_activar((select id from super_negocios() where slug = 'negocio-b')) ->> 'vence')::date
            = (t_d(0) + interval '1 month')::date - 1, 'al renovar, vence en un mes desde hoy');
select super_suspender((select id from super_negocios() where slug = 'negocio-b')) is not null as x \gset
:ANON
select t_ok(not (negocio_bundle('negocio-b') -> 'negocio' ->> 'reservas_habilitadas')::boolean, 'suspendida no toma reservas');

\echo '--- 13. Límite de días y estadísticas'
:ADMIN
update shops set max_booking_days_ahead = 5;
:ANON
select t_ok((select count(*) from t_h(:S30, 6)) = 0 and (select count(*) from t_h(:S30, 4)) > 0, 'con 5 días: +4 sí, +6 no');
:ADMIN
update shops set max_booking_days_ahead = 30;
select t_ok(jsonb_array_length(admin_estadisticas(t_d(-1), t_d(30)) -> 'por_profesional') = 2, 'estadísticas por profesional');

\echo '--- 14. Equipo y servicios desde el panel'
:ADMIN
select admin_profesional_servicios(:F2, array[:S30, :S60]::uuid[]) is not null as x \gset
select t_ok((select count(*) from t_h(:S60, 4, :F2)) > 0, 'al habilitarle el servicio de 60, Dos ya tiene horarios');
select t_err(format('select admin_profesional_servicios(%L, ''{}''::uuid[])', :F2), 'ELEGI_AL_MENOS_UN_SERVICIO', 'no se puede dejar a un profesional sin servicios');
select t_err(format('select admin_profesional_servicios(%L, array[%L]::uuid[])', :F2, :SB), 'SERVICIO_INVALIDO', 'no acepta servicios de otro negocio');
select (admin_crear_servicio('Express', 30, 1000, array[:F2]::uuid[]) ->> 'id') as nuevo_svc \gset
select t_ok((select count(*) from t_h(:'nuevo_svc', 4, :F2)) > 0, 'el servicio nuevo lo hace quien se eligió');
select t_ok((select count(*) from t_h(:'nuevo_svc', 4)) = 0, 'y no se le suma a quien no se eligió');
select t_ok((select count(*) from t_h(:S60, 4)) > 0, 'Uno sigue haciendo lo que hacía');
select (admin_crear_profesional('Tres', array[:S30]::uuid[]) ->> 'id') as nuevo_pro \gset
select t_ok((select jsonb_array_length(e -> 'servicios') from jsonb_array_elements(equipo_y_servicios() -> 'profesionales') e
             where e ->> 'id' = :'nuevo_pro') = 1, 'el profesional nuevo tiene sólo su servicio');
select admin_activar_servicio(:'nuevo_svc', false) is not null as x \gset
:ANON
select t_ok(not exists (select 1 from jsonb_array_elements(negocio_bundle('negocio-a') -> 'servicios') e where e ->> 'id' = :'nuevo_svc'),
            'un servicio pausado no se ofrece a los clientes');
:PROF2
select t_err(format('select admin_profesional_servicios(%L, array[%L]::uuid[])', :F2, :S30), 'NO_AUTORIZADO', 'un profesional no cambia los servicios');
:ADMINB
select t_err(format('select admin_profesional_servicios(%L, array[%L]::uuid[])', :F1, :S30), 'PROFESIONAL_INVALIDO', 'otro dueño no toca el equipo de A');

:ADMIN
select admin_guardar_horarios(:'nuevo_pro', '[{"dia":1,"desde":"09:00","hasta":"13:00"},{"dia":1,"desde":"14:00","hasta":"18:00"}]') ->> 'franjas' as fr \gset
select t_ok(:'fr'::int = 2 and (select jsonb_array_length(e -> 'horarios') from jsonb_array_elements(equipo_y_servicios() -> 'profesionales') e
             where e ->> 'id' = :'nuevo_pro') = 2, 'se guardan los horarios de atención');
select t_err(format('select admin_guardar_horarios(%L, ''[{"dia":1,"desde":"10:00","hasta":"12:00"},{"dia":1,"desde":"11:00","hasta":"15:00"}]'')', :'nuevo_pro'),
             'HORARIOS_SUPERPUESTOS', 'no acepta franjas que se pisan');
select t_err(format('select admin_guardar_horarios(%L, ''[{"dia":9,"desde":"10:00","hasta":"12:00"}]'')', :'nuevo_pro'), 'HORARIOS_INVALIDOS', 'ni días inexistentes');
select t_err(format('select admin_guardar_horarios(%L, ''[{"dia":1,"desde":"18:00","hasta":"12:00"}]'')', :'nuevo_pro'), 'HORARIOS_INVALIDOS', 'ni horarios al revés');
select t_ok((select count(*) from working_hours where professional_id = :'nuevo_pro') = 2, 'si falla, quedan los horarios anteriores');

\echo '--- 15. Foto y portada del negocio'
:ADMIN
select admin_fotos(my_shop_id() || '/logo.webp', my_shop_id() || '/portada.webp') is not null as x \gset
:ANON
select t_ok(negocio_bundle('negocio-a') -> 'negocio' ->> 'portada' like '%/portada.webp', 'la portada se ve en la página del negocio');
select t_ok(negocio_bundle('negocio-a') -> 'negocio' ->> 'logo' like '%/logo.webp', 'y la foto también');
:ADMIN
select t_err('select admin_fotos(''otro-negocio/logo.webp'', null)', 'RUTA_INVALIDA', 'no acepta fotos de otra carpeta');
select t_err(format('select admin_fotos(%L, null)', my_shop_id() || '/../x.webp'), 'RUTA_INVALIDA', 'ni rutas con ..');
select admin_fotos(null, null) is not null as x \gset
select t_ok((select cover_path is null and logo_path is null from shops where id = my_shop_id()), 'se pueden quitar');
:PROF2
select t_err('select admin_fotos(null, null)', 'NO_AUTORIZADO', 'un profesional no cambia las fotos');

\echo '--- 15b. Diseño de la página'
:ADMIN
update shops set theme = 'nocturno', color_primary = '#B0175A' where id = my_shop_id();
:ANON
select t_ok(negocio_bundle('negocio-a') -> 'negocio' ->> 'estilo' = 'nocturno', 'el estilo elegido se ve en la página del negocio');
:ADMIN
select t_err('update shops set theme = ''neon'' where id = my_shop_id()', 'check', 'no acepta estilos inexistentes');
:ADMINB
update shops set theme = 'fresco' where slug = 'negocio-a';
:ANON
select t_ok(negocio_bundle('negocio-a') -> 'negocio' ->> 'estilo' = 'nocturno', 'otro dueño no cambia el diseño ajeno');
:ADMIN
update shops set theme = 'vibrante' where id = my_shop_id();

:ADMIN
select admin_cobrar_turno(:'pasado', 500, 'efectivo') is not null as x \gset
select admin_crear_turno(:F2, :S30, date_trunc('minute', now()) - interval '2 hours', 'Eva', '5491100000013', null, true) ->> 'turno_id' as pasado2 \gset
select admin_cobrar_turno(:'pasado2', 800, 'transferencia') is not null as x \gset
select admin_resumen_caja(t_d(-1), t_d(0)) as caja \gset
select t_ok((:'caja'::jsonb ->> 'total')::numeric = 1300 and (:'caja'::jsonb ->> 'cobros')::int = 2, 'el resumen suma lo cobrado: $1300 en 2 cobros');
select t_ok((:'caja'::jsonb ->> 'ticket_promedio')::numeric = 650, 'ticket promedio $650');
select t_ok(jsonb_array_length(:'caja'::jsonb -> 'por_medio') = 2 and jsonb_array_length(:'caja'::jsonb -> 'por_profesional') = 2, 'separa por medio y por profesional');
select admin_cobrar_turno(:'pasado', 600, 'mercado_pago') is not null as x \gset
select t_ok((admin_resumen_caja(t_d(-1), t_d(0)) ->> 'total')::numeric = 1400 and (admin_resumen_caja(t_d(-1), t_d(0)) ->> 'cobros')::int = 2,
            'cobrar de nuevo corrige el cobro, no lo duplica');
select t_ok((select status from agenda where id = :'pasado2') = 'completed', 'cobrar marca el turno como realizado');
select t_err(format('select admin_cobrar_turno(%L, 100, ''bitcoin'')', :'pasado'), 'MEDIO_INVALIDO', 'medio de pago desconocido');
select t_err(format('select admin_cobrar_turno(%L, -5, ''efectivo'')', :'pasado'), 'MONTO_INVALIDO', 'monto inválido');
select admin_crear_turno(:F1, :S30, t_at('16:00', 4), 'Futuro', '5491100000099') ->> 'turno_id' as futuro \gset
select t_err(format('select admin_cobrar_turno(%L, 500, ''efectivo'')', :'futuro'), 'TURNO_AUN_NO_EMPEZO', 'no se cobra un turno que no empezó');
:PROF2
select t_ok((admin_cobrar_turno(:'pasado2', 900, 'efectivo') ->> 'monto')::numeric = 900, 'un profesional cobra sus propios turnos');
select t_err(format('select admin_cobrar_turno(%L, 500, ''efectivo'')', :'pasado'), 'NO_AUTORIZADO', 'pero no los de otro');
select t_err('select admin_resumen_caja(current_date, current_date)', 'NO_AUTORIZADO', 'y no ve la caja del negocio');
:ADMINB
select t_ok((admin_resumen_caja(t_d(-1), t_d(0)) ->> 'total')::numeric = 0, 'otro negocio no ve esta plata');

\echo '--- 17. Eliminar mi cuenta'
:ROOT
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000e005', 'borrar@ejemplo.com');
\set BORRAR 'reset role; set request.jwt.claims to ''{"sub":"00000000-0000-0000-0000-00000000e005"}''; set role authenticated;'
:BORRAR
select registrar_negocio('para-borrar', 'Para Borrar', '5491100000077', 'Yo', 'otro') ->> 'id' as borrar_id \gset
select (admin_crear_servicio('Algo', 30, 100, array[(select id from professionals where shop_id = :'borrar_id')]::uuid[]) ->> 'id') as bsvc \gset
select admin_crear_turno((select id from professionals where shop_id = :'borrar_id'), :'bsvc', date_trunc('minute', now()) - interval '3 hours', 'Cliente', '5491100000078', null, true) is not null as x \gset
select t_err('select eliminar_mi_cuenta(''si'')', 'FALTA_CONFIRMACION', 'pide escribir ELIMINAR para confirmar');
select t_ok((eliminar_mi_cuenta('ELIMINAR') ->> 'negocio_eliminado')::boolean, 'el dueño elimina su cuenta y su negocio');
:ROOT
select t_ok(not exists (select 1 from shops where id = :'borrar_id') and not exists (select 1 from agenda where shop_id = :'borrar_id')
            and not exists (select 1 from customers where shop_id = :'borrar_id'), 'no quedan turnos ni clientes de ese negocio');
select t_ok(not exists (select 1 from auth.users where id = '00000000-0000-0000-0000-00000000e005'), 'y el usuario se borró');
select t_ok(exists (select 1 from shops where slug = 'negocio-a'), 'los otros negocios siguen intactos');
:ANON
select t_err('select eliminar_mi_cuenta(''ELIMINAR'')', 'permission denied', 'sin sesión no se puede');

\echo '--- 18. Abono por profesional y avisos de vencimiento'
:ADMIN
select mi_abono() as ab \gset
select t_ok((:'ab'::jsonb ->> 'monto')::numeric = 40000 + 20000 * ((:'ab'::jsonb ->> 'profesionales')::int - 1),
            'el abono es $40.000 el primero + $20.000 por cada profesional extra');
select t_ok((:'ab'::jsonb ->> 'dias_restantes') is not null, 'el dueño ve cuántos días le quedan');
:PROF2
select t_err('select mi_abono()', 'NO_AUTORIZADO', 'un profesional no ve el abono');
:ADMIN
select t_err('select super_precios(1, 1, null, null)', 'NO_AUTORIZADO', 'un dueño no cambia los precios');
:SUPER
select super_precios(30000, 15000, 'https://mpago.la/abc', '+54 9 11 5555-1234') is not null as x \gset
select t_ok((super_config() ->> 'contacto_whatsapp') = '+5491155551234' and (super_config() ->> 'base')::numeric = 30000, 'la plataforma guarda precios y contacto');
select t_ok((select abono from super_negocios() where slug = 'negocio-a') = 30000 + 15000 * ((select profesionales from super_negocios() where slug = 'negocio-a') - 1),
            'la plataforma ve cuánto paga cada negocio');
select t_err('select super_precios(-1, 0, null, null)', 'PRECIO_INVALIDO', 'precio negativo');
select super_precios(40000, 20000, null, null) is not null as x \gset
:ROOT
update shops set paid_until = (now() at time zone timezone)::date + 5 where slug = 'negocio-a';
select t_ok(_avisar_abonos() >= 1, 'avisa 5 días antes del vencimiento');
select t_ok((select count(*) from notification_queue where kind = 'abono' and to_admin and body like '%$%') >= 1, 'el aviso dice el monto');
select t_ok(_avisar_abonos() = 0, 'no repite el aviso el mismo día');
update shops set paid_until = (now() at time zone timezone)::date + 3 where slug = 'negocio-a';
delete from notification_queue where kind = 'abono';
select t_ok(_avisar_abonos() = 0, 'a 3 días no avisa');

\echo '--- 19. Tablero de la plataforma'
:SUPER
select super_tablero() as tb \gset
select t_ok((:'tb'::jsonb -> 'resumen' ->> 'negocios')::int >= 2, 'el tablero cuenta los negocios');
select t_ok(jsonb_array_length(:'tb'::jsonb -> 'serie') = 14, 'actividad de los últimos 14 días');
select t_ok((select (x ->> 'reservas_30d')::int > 0 from jsonb_array_elements(:'tb'::jsonb -> 'negocios') x where x ->> 'slug' = 'negocio-a'), 'muestra el rendimiento de cada negocio');
select t_ok(jsonb_array_length(:'tb'::jsonb -> 'recientes') between 1 and 6, 'lista los registros recientes');
select t_ok(:'tb' not ilike '%customer%' and :'tb' not ilike '%telefono%' and :'tb' not ilike '%phone"%' and :'tb' not ilike '%total_cobrado%', 'no trae datos de clientes ni lo que cobra cada negocio');
:ADMIN
select t_err('select super_tablero()', 'NO_AUTORIZADO', 'un dueño no ve el tablero de la plataforma');

\echo '--- 20. Aviso al administrador cuando se registra un negocio'
:ROOT
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000aaaa1', 'nuevo@negocio.com');
reset role; set request.jwt.claims to '{"sub":"00000000-0000-0000-0000-0000000aaaa1"}'; set role authenticated;
select registrar_negocio('unas-sol', 'Uñas Sol', '5491133334444', null, 'unas') ->> 'id' as nid \gset
:ROOT
select t_ok((select count(*) from platform_outbox where shop_id = :'nid' and kind = 'registro') = 1, 'el registro deja un aviso para el administrador');
select t_ok((select body from platform_outbox where shop_id = :'nid') like 'Uñas · nuevo@negocio.com%', 'el aviso dice rubro y email del dueño');
select t_ok((select url from platform_outbox where shop_id = :'nid') like '%/#/plataforma/aprobar/' || :'nid', 'el aviso trae el enlace para aceptar');
:SUPER
select t_ok((super_negocio(:'nid') ->> 'email_duenio') = 'nuevo@negocio.com' and (super_negocio(:'nid') ->> 'estado') = 'pending', 'la pantalla de aprobar muestra el negocio');
:ADMIN
select t_err($$select super_negocio('$$ || :'nid' || $$')$$, 'NO_AUTORIZADO', 'un dueño no puede ver la pantalla de aprobar');
reset role; set role anon;
select t_err($$select super_negocio('$$ || :'nid' || $$')$$, 'permission denied', 'sin sesión tampoco');
select t_err('select count(*) from platform_outbox', 'permission denied', 'nadie lee los avisos desde la app');

\echo '--- 21. Habilitado permanente'
:SUPER
select super_permanente(:'nid') is not null as x \gset
select t_ok((select status = 'active' and paid_until is null from shops where id = :'nid'), 'queda activo sin vencimiento');
select t_ok((super_negocio(:'nid') ->> 'permanente')::boolean and (super_negocio(:'nid') ->> 'activa')::boolean, 'la plataforma lo ve como permanente');
select t_ok((select (x ->> 'abono')::numeric = 0 from jsonb_array_elements(super_tablero() -> 'negocios') x where x ->> 'id' = :'nid'), 'no cuenta abono');
select t_ok(jsonb_array_length(negocio_bundle('unas-sol') -> 'servicios') >= 0, 'su página abre');
select super_permanente(:'nid', false) is not null as x \gset
select t_ok((select paid_until = (now() at time zone timezone)::date + 30 from shops where id = :'nid'), 'se puede volver al abono normal');
:ADMIN
select t_err($$select super_permanente('$$ || :'nid' || $$')$$, 'NO_AUTORIZADO', 'un dueño no se puede hacer permanente');

\echo '--- 22. Configuración pública'
:ROOT
update platform_settings set vapid_public = repeat('A', 87) where id;
reset role; set role anon;
select t_ok(length(config_publica() ->> 'vapid_public') = 87, 'la app lee la clave pública sin sesión');

\echo '--- 23. Apagar los avisos de un celular'
:ADMIN
select admin_registrar_push('https://fcm.googleapis.com/fcm/send/abc', repeat('p', 40), repeat('a', 16)) is not null as x \gset
select t_ok((admin_quitar_push('https://fcm.googleapis.com/fcm/send/abc') ->> 'quitados')::int = 1, 'el dueño apaga los avisos de su celular');
select t_ok((admin_quitar_push('https://fcm.googleapis.com/fcm/send/abc') ->> 'quitados')::int = 0, 'apagarlos dos veces no falla');
:SUPER
select super_guardar_push('https://fcm.googleapis.com/fcm/send/plat', repeat('p', 40), repeat('a', 16)) is not null as x \gset
select t_ok((super_quitar_push('https://fcm.googleapis.com/fcm/send/plat') ->> 'quitados')::int = 1, 'el administrador apaga sus avisos');
:ADMIN
select t_err($$select super_quitar_push('x')$$, 'NO_AUTORIZADO', 'un dueño no toca los avisos de la plataforma');

\echo '--- 24. Sacarle el acceso a un profesional'
:PROF2
select t_err(format('select quitar_acceso_profesional(%L)', :F2), 'NO_AUTORIZADO', 'un profesional no puede sacar accesos');
:ADMIN
select t_err(format('select quitar_acceso_profesional(%L)', :F1), 'NO_AUTORIZADO', 'el dueño no se saca el acceso a sí mismo');
select t_ok((quitar_acceso_profesional(:F2) ->> 'ok')::boolean, 'el dueño le saca el acceso a Profesional Dos');
select t_ok((select p ->> 'acceso' from jsonb_array_elements(equipo_y_servicios() -> 'profesionales') p where (p ->> 'id')::uuid = :F2) = 'no',
            'y en el equipo figura sin acceso');
:PROF2
select t_ok((mi_negocio() ->> 'negocio') is null, 'Profesional Dos ya no entra al panel');
:ROOT
select t_ok(exists (select 1 from professionals where id = :F2), 'pero sigue en el negocio con sus turnos');

\echo '--- 25. Rubro canchas'
:OTRO
select t_ok((registrar_negocio('complejo-norte', 'Complejo Norte', null, 'Cancha 1', 'canchas') ->> 'slug') = 'complejo-norte', 'un complejo de canchas se registra con su rubro');
:ROOT
select t_ok((select staff_label from shops where slug = 'complejo-norte') = 'Cancha'
            and exists (select 1 from professionals p join shops s on s.id = p.shop_id where s.slug = 'complejo-norte' and p.name = 'Cancha 1'),
            'y queda con su primera cancha');
select t_ok((select slot_step_minutes from shops where slug = 'complejo-norte') = 60, 'y sus horarios van de hora en hora');

\echo '--- 26. Pagar por transferencia'
:SUPER
select t_err('select super_alias(''con espacios y ñ'')', 'ALIAS_INVALIDO', 'la plataforma no guarda un alias mal escrito');
select t_ok((super_alias('rg.desarrollos') ->> 'pago_alias') = 'rg.desarrollos', 'la plataforma guarda su alias para cobrar el abono');
:ADMIN
update shops set transfer_alias = 'negocio.a.mp' where slug = 'negocio-a';
select t_ok((mi_abono() ->> 'pago_alias') = 'rg.desarrollos', 'el dueño ve el alias para pagar el abono');
select t_ok((select transfer_alias from shops where slug = 'negocio-a') = 'negocio.a.mp', 'el dueño guarda su alias para las señas');

\echo '--- 27. Revisión de seguridad'
:ADMIN
select t_err(format('insert into professionals (shop_id, name, user_id) values ((select id from shops where slug = ''negocio-a''), ''Intruso'', %L)', '00000000-0000-0000-0000-00000000c003'),
             'permission denied', 'un dueño no puede vincular la cuenta de otra persona a un profesional');
:ROOT
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000f0099') on conflict do nothing;
update professionals set user_id = '00000000-0000-0000-0000-0000000f0099' where id = :F2;
reset role; set request.jwt.claims to '{"sub":"00000000-0000-0000-0000-0000000f0099"}'; set role authenticated;
select t_ok(my_professional_id() is null, 'una cuenta vinculada a mano pero sin ser miembro no figura como profesional');
:ROOT
update professionals set user_id = null where id = :F2;
insert into shop_members (shop_id, user_id, role) select shop_id, '00000000-0000-0000-0000-00000000d004', 'professional' from professionals where id = :F2 on conflict do nothing;
update professionals set user_id = '00000000-0000-0000-0000-00000000d004' where id = :F2;
:PROF2
select t_ok(my_professional_id() = :F2, 'un profesional miembro sigue viéndose como tal');
select t_ok((select count(*) from customers) = 0, 'un profesional no lee la tabla de clientes (teléfonos)');
:ADMIN
select t_ok((select count(*) from customers) > 0, 'el dueño sí lee sus clientes');
:ROOT
update shops set max_active_appointments_per_phone = null where slug = 'negocio-a';
:ANON
select reservar('negocio-a', :S30, :F1, t_at('09:00', 5), 'Spam', '5491199990000', null, null, true) is not null as x \gset
select reservar('negocio-a', :S30, :F1, t_at('09:30', 5), 'Spam', '5491199990000', null, null, true) is not null as x \gset
select reservar('negocio-a', :S30, :F1, t_at('11:00', 5), 'Spam', '5491199990000', null, null, true) is not null as x \gset
select reservar('negocio-a', :S30, :F1, t_at('11:30', 5), 'Spam', '5491199990000', null, null, true) is not null as x \gset
select t_err(format('select reservar(%L, %L, %L, %L, %L, %L, null, null, true)', 'negocio-a', :S30, :F1, t_at('12:00', 5), 'Spam', '5491199990000'),
             'LIMITE_DE_TURNOS', 'un mismo teléfono no puede tener más de 4 turnos activos');
:ROOT
update agenda set created_at = now() - interval '1 hour' where shop_id = (select id from shops where slug = 'negocio-a');
:ANON
do $$
declare ok int := 0; frenada boolean := false; d int; h timestamptz; pro uuid;
begin
  <<fuera>>
  for d in 8..12 loop
    foreach pro in array array['00000000-0000-0000-0000-0000000000f1'::uuid, '00000000-0000-0000-0000-0000000000f2'::uuid] loop
      for h in select x from t_h('00000000-0000-0000-0000-000000000030'::uuid, d, pro) x loop
        begin
          perform reservar('negocio-a', '00000000-0000-0000-0000-000000000030'::uuid, pro, h, 'Bot', '54911777' || lpad(ok::text, 5, '0'), null, null, true);
          ok := ok + 1;
        exception when others then
          if sqlerrm like '%DEMASIADAS_RESERVAS%' then frenada := true; exit fuera; end if;
        end;
      end loop;
    end loop;
  end loop;
  perform t_ok(frenada and ok = 30, format('más de 30 reservas online en 10 minutos se frenan (pasaron %s)', ok));
end $$;
:ROOT
update agenda set created_at = now() - interval '1 hour' where shop_id = (select id from shops where slug = 'negocio-a');
:ANON
select t_err(format('select registrar_push(%L, %L, %L, %L)', :'tok_facundo', 'https://169.254.169.254/latest', repeat('k', 40), repeat('a', 16)),
             'AVISO_INVALIDO', 'los avisos no aceptan direcciones que no sean de un servicio de push');
:ADMIN
select t_err(format('select admin_registrar_push(%L, %L, %L)', 'https://mi-servidor.com/x', repeat('k', 40), repeat('a', 16)),
             'AVISO_INVALIDO', 'tampoco para el dueño');
select t_ok(admin_registrar_push('https://wns2-par02p.notify.windows.com/w/?token=abc', repeat('k', 40), repeat('a', 16)) is not null
            and admin_registrar_push('https://web.push.apple.com/abc', repeat('k', 40), repeat('a', 16)) is not null
            and admin_registrar_push('https://updates.push.services.mozilla.com/wpush/v2/abc', repeat('k', 40), repeat('a', 16)) is not null,
            'los servicios de push reales (Windows, Apple, Firefox) se aceptan');
:ROOT
insert into auth.users (id) select ('00000000-0000-0000-0000-0000000f' || lpad(g::text, 4, '0'))::uuid from generate_series(1, 11) g on conflict do nothing;
update shops set created_at = now() - interval '2 hours';
set role authenticated;
do $$
declare ok int := 0; frenado boolean := false; g int;
begin
  for g in 1..11 loop
    perform set_config('request.jwt.claims', format('{"sub":"00000000-0000-0000-0000-0000000f%s"}', lpad(g::text, 4, '0')), true);
    begin
      perform registrar_negocio('spam-' || g, 'Spam ' || g);
      ok := ok + 1;
    exception when others then
      if sqlerrm like '%DEMASIADOS_REGISTROS%' then frenado := true; end if;
    end;
  end loop;
  perform t_ok(frenado and ok = 10, format('más de 10 negocios nuevos por hora se frenan (pasaron %s)', ok));
end $$;

\echo '--- 28. Eliminar un negocio desde la plataforma'
:ROOT
select id as spam1 from shops where slug = 'spam-1' \gset
select count(*) as otros from shops where slug <> 'spam-1' \gset
:ADMIN
select t_err(format('select super_eliminar_negocio(%L, %L)', :'spam1', 'spam-1'), 'NO_AUTORIZADO', 'un dueño no puede eliminar negocios ajenos');
:SUPER
select t_err(format('select super_eliminar_negocio(%L, %L)', :'spam1', 'otro'), 'FALTA_CONFIRMACION', 'sin escribir la dirección del negocio no se elimina');
select t_ok((super_eliminar_negocio(:'spam1', ' Spam-1 ') ->> 'cuentas_borradas')::int = 1, 'la plataforma elimina el negocio y la cuenta de su dueño');
:ROOT
select t_ok(not exists (select 1 from shops where slug = 'spam-1')
            and not exists (select 1 from auth.users where id = '00000000-0000-0000-0000-0000000f0001'), 'no queda ni el negocio ni el usuario');
select t_ok((select count(*) from shops) = :otros and exists (select 1 from shops where slug = 'negocio-a'), 'los demás negocios quedan intactos');
insert into shop_members (shop_id, user_id, role) select id, '00000000-0000-0000-0000-000000000001', 'professional' from shops where slug = 'spam-2'
  on conflict do nothing;
select id as spam2 from shops where slug = 'spam-2' \gset
:SUPER
select super_eliminar_negocio(:'spam2', 'spam-2') is not null as x \gset
:ROOT
select t_ok(exists (select 1 from auth.users where id = '00000000-0000-0000-0000-000000000001'), 'nunca borra la cuenta del administrador de la plataforma');

:ROOT
\echo '--- Todas las pruebas de flujos pasaron'

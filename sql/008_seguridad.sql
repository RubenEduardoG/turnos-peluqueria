-- =====================================================================
-- 008 · Seguridad: RLS y permisos (mismo criterio que Canchita)
--
--  · anon (clientes): ninguna tabla; sólo funciones públicas.
--  · Miembros de un negocio: leen lo de su negocio (is_member).
--  · Dueño: edita configuración, servicios, profesionales, horarios, plantillas,
--    caja y galería (is_owner). Un profesional con acceso ve su propia agenda.
--  · Admin de la plataforma: is_member / is_owner le dan acceso a todo.
--  · Datos personales (teléfonos) nunca salen por funciones públicas.
-- =====================================================================

do $$
declare t text;
begin
  foreach t in array array['platform_admins', 'platform_settings', 'shops', 'shop_members', 'professionals', 'services',
                           'professional_services', 'working_hours', 'customers', 'agenda', 'freed_slots', 'offers',
                           'push_subscriptions', 'admin_push_subscriptions', 'notification_queue', 'message_templates',
                           'payments', 'gallery_images', 'subscription_payments', 'events'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

-- shop_id se completa solo con el negocio del usuario
do $$
declare t text;
begin
  foreach t in array array['professionals', 'services', 'professional_services', 'working_hours', 'message_templates',
                           'payments', 'gallery_images'] loop
    execute format('alter table public.%I alter column shop_id set default public.my_shop_id()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Negocio: los miembros la leen; el dueño edita (no estado, pago ni slug)
-- ---------------------------------------------------------------------
grant select on public.shops to authenticated;
grant update (business_name, business_type, staff_label, whatsapp_phone, address, about, instagram, logo_path, color_primary, color_ink,
              deposit_link, timezone, booking_enabled, auto_confirm, slot_step_minutes, min_booking_notice_minutes,
              max_booking_days_ahead, allow_same_day, min_cancel_notice_minutes, min_reschedule_notice_minutes,
              max_active_appointments_per_phone, no_show_block_threshold, offers_mode, offer_response_minutes,
              offer_min_lead_minutes, proposal_response_hours, loyalty_every, loyalty_reward)
  on public.shops to authenticated;
create policy shops_read   on public.shops for select to authenticated using (public.is_member(id));
create policy shops_update on public.shops for update to authenticated using (public.is_owner(id)) with check (public.is_owner(id));

grant select on public.shop_members to authenticated;
create policy members_read on public.shop_members for select to authenticated using (public.is_member(shop_id));

-- ---------------------------------------------------------------------
-- Configuración: miembros leen, el dueño edita
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['professionals', 'services', 'professional_services', 'working_hours', 'message_templates', 'gallery_images'] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.is_member(shop_id))', t || '_read', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.is_owner(shop_id))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.is_owner(shop_id)) with check (public.is_owner(shop_id))', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.is_owner(shop_id))', t || '_delete', t);
  end loop;
end $$;
-- Un profesional no cambia a qué usuario está asociado
revoke update on public.professionals from authenticated;
grant update (name, photo_path, active, sort_order) on public.professionals to authenticated;

-- ---------------------------------------------------------------------
-- Clientes, agenda y caja
-- ---------------------------------------------------------------------
grant select, update (name, email, notes) on public.customers to authenticated;
create policy customers_read   on public.customers for select to authenticated using (public.is_member(shop_id));
create policy customers_update on public.customers for update to authenticated using (public.is_owner(shop_id)) with check (public.is_owner(shop_id));

-- Agenda: el dueño ve todo; un profesional, lo suyo. Se modifica por funciones (salvo la nota).
grant select, update (admin_note) on public.agenda to authenticated;
create policy agenda_read on public.agenda for select to authenticated
  using (public.is_owner(shop_id) or (public.is_member(shop_id) and professional_id = public.my_professional_id()));
create policy agenda_note on public.agenda for update to authenticated
  using (public.is_owner(shop_id)) with check (public.is_owner(shop_id));

grant select, insert, update, delete on public.payments to authenticated;
create policy payments_read  on public.payments for select to authenticated
  using (public.is_owner(shop_id) or (public.is_member(shop_id) and professional_id = public.my_professional_id()));
create policy payments_write on public.payments for insert to authenticated with check (public.is_owner(shop_id));
create policy payments_upd   on public.payments for update to authenticated using (public.is_owner(shop_id)) with check (public.is_owner(shop_id));
create policy payments_del   on public.payments for delete to authenticated using (public.is_owner(shop_id));

grant select on public.freed_slots, public.offers, public.notification_queue, public.events to authenticated;
create policy freed_read  on public.freed_slots        for select to authenticated using (public.is_owner(shop_id));
create policy offers_read on public.offers             for select to authenticated using (public.is_owner(shop_id));
create policy queue_read  on public.notification_queue for select to authenticated using (public.is_owner(shop_id));
create policy events_read on public.events             for select to authenticated using (public.is_owner(shop_id));

grant select, delete on public.admin_push_subscriptions to authenticated;
create policy admin_push_own on public.admin_push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
-- push_subscriptions de clientes: sin políticas (sólo la Edge Function con service_role)

grant select on public.subscription_payments to authenticated;
create policy subs_read on public.subscription_payments for select to authenticated using (public.is_owner(shop_id));

grant select on public.platform_settings to authenticated;
create policy platform_read on public.platform_settings for select to authenticated using (public.is_platform_admin());

-- ---------------------------------------------------------------------
-- Funciones
-- ---------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

grant execute on function
  public.ping(), public.negocio_bundle(text), public.buscar_negocios(text, text),
  public.horarios_disponibles(text, uuid, uuid, date), public.dias_disponibles(text, uuid, uuid, date, date),
  public.reservar(text, uuid, uuid, timestamptz, text, text, text, text, boolean),
  public.mis_turnos(text[]), public.cancelar_turno(text), public.reprogramar_turno(text, timestamptz),
  public.horarios_para_mi_turno(text, date), public.preferencia_adelanto(text, boolean),
  public.ver_oferta(text), public.responder_oferta(text, boolean), public.responder_oferta_de_mi_turno(text, boolean),
  public.elegir_otro_horario(text, timestamptz), public.registrar_push(text, text, text, text)
to anon, authenticated;

-- Usadas por las políticas RLS y por la app logueada
grant execute on function
  public.is_platform_admin(), public.is_member(uuid), public.is_owner(uuid), public.my_shop_id(), public.my_professional_id()
to anon, authenticated;

grant execute on function
  public.registrar_negocio(text, text, text, text, text), public.mi_negocio(), public.panel_dia(date),
  public.admin_crear_turno(uuid, uuid, timestamptz, text, text, text, boolean),
  public.admin_cancelar_turno(uuid, text, boolean),
  public.admin_reprogramar_turno(uuid, timestamptz, uuid, boolean, boolean),
  public.admin_proponer_horario(uuid, timestamptz, boolean),
  public.admin_marcar_turno(uuid, text), public.admin_marcar_sena(uuid, boolean), public.admin_enlace_turno(uuid),
  public.admin_bloquear(timestamptz, timestamptz, text, boolean, uuid),
  public.admin_bloquear_resto_jornada(timestamptz, text, boolean, uuid),
  public.admin_bloquear_dias(date, date, text, boolean, uuid),
  public.admin_quitar_bloqueo(uuid),
  public.admin_cancelar_y_avisar(timestamptz, timestamptz, text, uuid, text, text, boolean, uuid),
  public.admin_ofrecer_hueco(uuid, timestamptz), public.admin_aprobar_oferta(uuid),
  public.admin_descartar_oferta(uuid), public.admin_enlace_oferta(uuid),
  public.admin_registrar_push(text, text, text), public.admin_estadisticas(date, date),
  public.super_negocios(), public.super_activar(uuid, date, numeric, text),
  public.super_suspender(uuid), public.super_configurar(text)
to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.agenda, public.offers;
  end if;
end $$;

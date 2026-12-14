/* Supabase simulado para probar la app sin internet ni base real.
   Reemplaza al script de supabase-js del CDN (Playwright intercepta la URL).
   Imita lo justo de cada función RPC para recorrer los flujos de punta a punta. */
(function () {
  'use strict';
  var TZ_OFF = -3 * 3600e3; // Argentina
  function isoDay(ts) { return new Date(new Date(ts).getTime() + TZ_OFF).toISOString().slice(0, 10); }
  function at(day, hh, mm) { return new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10), hh, mm || 0) - TZ_OFF).toISOString(); }
  function today() { return isoDay(Date.now()); }
  function addDays(d, n) { var x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
  function uid() { return 'id-' + Math.random().toString(36).slice(2, 10); }
  function err(m) { return { data: null, error: { message: m } }; }
  function ok(d) { return { data: d, error: null }; }

  var DB = window.__MOCKDB = {
    users: [{ id: 'u-owner', email: 'dueno@ejemplo.com', password: 'clave1234' }, { id: 'u-super', email: 'ruben@k-len.com.ar', password: 'clave1234' }],
    session: null,
    shops: [{ id: 'shop-1', slug: 'barberia-martin', business_name: 'Barbería Martín', business_type: 'barberia', status: 'active', paid_until: addDays(today(), 20), whatsapp_phone: '5491122223333',
      address: 'Palermo', about: 'Cortes clásicos y modernos.', instagram: 'barberiamartin', color_primary: '#1D3FA8', color_ink: '#F07035', logo_path: null, cover_path: null, deposit_link: null,
      max_booking_days_ahead: 5, min_cancel_notice_minutes: 120, min_reschedule_notice_minutes: 120, auto_confirm: true, offers_mode: 'auto', owner: 'u-owner' }],
    pros: [{ id: 'p-1', shop: 'shop-1', name: 'Martín', active: true, servicios: [], user: 'u-owner' }, { id: 'p-2', shop: 'shop-1', name: 'Leo', active: true, servicios: ['s-1', 's-2'] }],
    svcs: [{ id: 's-1', shop: 'shop-1', name: 'Corte', duration: 30, price: 9000, active: true, deposit: null, description: null }, { id: 's-2', shop: 'shop-1', name: 'Corte + barba', duration: 45, price: 13000, active: true, deposit: null, description: null }, { id: 's-3', shop: 'shop-1', name: 'Barba', duration: 20, price: 6000, active: true, deposit: null, description: null }],
    hours: [], agenda: [], invites: {}, payments: [], tokens: {}, pushes: [], calls: [],
    tpls: [{ id: 't-1', title: 'Imprevisto', body: 'Hola {nombre}, por un imprevisto no vamos a poder atenderte el {dia} a las {hora}. {enlace}' }, { id: 't-2', title: 'Problema de salud', body: 'Hola {nombre}, por un problema de salud no podemos atenderte el {dia} a las {hora}. {enlace}' }],
    settings: { app_url: 'https://k-len.pages.dev', base: 40000, adicional: 20000, pago_link: 'https://mpago.la/test', contacto_whatsapp: '+5491155551234', pago_alias: null }, admins: ['u-super']
  };
  [1, 2, 3, 4, 5, 6].forEach(function (d) { DB.hours.push({ pro: 'p-1', dia: d, desde: '09:00', hasta: '20:00' }); DB.hours.push({ pro: 'p-2', dia: d, desde: '09:00', hasta: '13:00' }); });
  DB.hours.push({ pro: 'p-1', dia: 0, desde: '10:00', hasta: '14:00' });
  // Turnos de hoy para el panel
  (function () {
    var d = today(), t0 = Date.now();
    var add = function (hh, name, svc, pro, mins) { var s = DB.svcs.filter(function (x) { return x.id === svc; })[0], ini = mins != null ? new Date(Math.max(Math.round((t0 + mins * 60e3) / 1800e3) * 1800e3, Date.parse(at(d, 0)))).toISOString() : at(d, hh); DB.agenda.push({ id: uid(), shop: 'shop-1', pro: pro, kind: 'appointment', status: 'confirmed', start: ini, end: new Date(new Date(ini).getTime() + s.duration * 60e3).toISOString(), svc: svc, svcName: s.name, price: s.price, cliente: name, tel: '5491100000' + (10 + DB.agenda.length), nota: null, token: null }); };
    add(0, 'Lucas', 's-1', 'p-1', -45); add(0, 'Sofía', 's-2', 'p-2', 90); add(0, 'Juan', 's-3', 'p-1', 180);
  })();
  for (var i = 0; i < 25; i++) DB.payments.push({ amount: [9000, 13000, 6000][i % 3], method: ['efectivo', 'transferencia', 'mercado_pago'][i % 3], pro: i % 2 ? 'p-1' : 'p-2', svcName: ['Corte', 'Corte + barba', 'Barba'][i % 3], day: addDays(today(), -(i % 9)) });

  function me() { return DB.session && DB.session.user; }
  function myShop() { var u = me(); if (!u) return null; var p = DB.pros.filter(function (x) { return x.user === u.id; })[0]; return DB.shops.filter(function (s) { return s.owner === u.id || (p && p.shop === s.id); })[0]; }
  function soyDueno() { var s = myShop(); return s && s.owner === me().id; }
  function miPro() { var u = me(); var p = u && DB.pros.filter(function (x) { return x.user === u.id; })[0]; return p ? p.id : null; }
  function shopBy(slug) { return DB.shops.filter(function (s) { return s.slug === slug; })[0]; }
  function pro(id) { return DB.pros.filter(function (p) { return p.id === id; })[0]; }
  function svc(id) { return DB.svcs.filter(function (p) { return p.id === id; })[0]; }
  function does(p, sid) { return !p.servicios.length || p.servicios.indexOf(sid) !== -1; }
  function active(s) { return s.status === 'active' && (!s.paid_until || s.paid_until >= today()); }
  function overlap(proId, a, b, skip) { return DB.agenda.some(function (x) { return x.id !== skip && x.pro === proId && /pending|confirmed|active/.test(x.status) && new Date(x.start) < new Date(b) && new Date(a) < new Date(x.end); }); }
  function slots(shop, sid, proId, day, skip) {
    var s = svc(sid); if (!s) return [];
    var pros = proId ? [pro(proId)] : DB.pros.filter(function (p) { return p.shop === shop.id && p.active && does(p, sid); });
    var dow = new Date(day + 'T12:00:00Z').getUTCDay(), out = {};
    pros.forEach(function (p) {
      DB.hours.filter(function (h) { return h.pro === p.id && h.dia === dow; }).forEach(function (h) {
        for (var m = +h.desde.slice(0, 2) * 60 + +h.desde.slice(3); m + s.duration <= +h.hasta.slice(0, 2) * 60 + +h.hasta.slice(3); m += 30) {
          var ini = at(day, Math.floor(m / 60), m % 60), fin = new Date(new Date(ini).getTime() + s.duration * 60e3).toISOString();
          if (new Date(ini) > Date.now() && !overlap(p.id, ini, fin, skip)) out[ini] = p.id;
        }
      });
    });
    return Object.keys(out).sort().map(function (k) { return { t: k, pro: out[k] }; });
  }
  function bundle(s) {
    return { negocio: { slug: s.slug, nombre: s.business_name, rubro: s.business_type, direccion: s.address, descripcion: s.about, instagram: s.instagram, whatsapp: s.whatsapp_phone, logo: s.logo_path, portada: s.cover_path,
        color_principal: s.color_primary, color_texto: s.color_ink, estilo: s.theme || 'vibrante', reservas_habilitadas: active(s) && s.booking_enabled !== false, dias_hacia_adelante: s.max_booking_days_ahead, lista_espera_activa: s.offers_mode !== 'off', fidelidad: null },
      servicios: DB.svcs.filter(function (x) { return x.shop === s.id && x.active; }).map(function (x) { return { id: x.id, nombre: x.name, precio: x.price, duracion_min: x.duration, sena: x.deposit, descripcion: x.description }; }),
      profesionales: DB.pros.filter(function (p) { return p.shop === s.id && p.active; }).map(function (p) { return { id: p.id, nombre: p.name, servicios: p.servicios.slice(), horarios: [] }; }), galeria: [] };
  }
  function info(a) { return { turno_id: a.id, nombre: a.cliente, telefono: a.tel, servicio: a.svcName, profesional: pro(a.pro).name, inicio: a.start }; }
  function needOwner() { if (!myShop() || !soyDueno()) throw 'NO_AUTORIZADO'; return myShop(); }
  function needMember() { if (!myShop()) throw 'NO_AUTORIZADO'; return myShop(); }

  var RPC = {
    buscar_negocios: function (a) { var q = (a.p_texto || '').toLowerCase(); return DB.shops.filter(function (s) { return active(s) && (s.business_name + ' ' + s.business_type + ' ' + DB.svcs.filter(function (x) { return x.shop === s.id; }).map(function (x) { return x.name; }).join(' ')).toLowerCase().indexOf(q) !== -1; }).map(function (s) { return { slug: s.slug, nombre: s.business_name, rubro: s.business_type, direccion: s.address, logo: s.logo_path }; }); },
    negocio_bundle: function (a) { var s = shopBy(a.p_slug); if (!s) throw 'NEGOCIO_INEXISTENTE'; return bundle(s); },
    dias_disponibles: function (a) { var s = shopBy(a.p_slug), out = []; for (var d = a.p_desde; d <= a.p_hasta; d = addDays(d, 1)) out.push({ fecha: d, horarios: slots(s, a.p_service_id, a.p_professional_id, d).length }); return out; },
    horarios_disponibles: function (a) { var s = shopBy(a.p_slug); if (!active(s)) return []; return slots(s, a.p_service_id, a.p_professional_id, a.p_fecha).map(function (x) { return x.t; }); },
    reservar: function (a) {
      var s = shopBy(a.p_slug); if (!a.p_acepta_privacidad) throw 'FALTA_CONSENTIMIENTO';
      var free = slots(s, a.p_service_id, a.p_professional_id, isoDay(a.p_inicio)).filter(function (x) { return x.t === a.p_inicio; })[0];
      if (!free) throw 'HORARIO_NO_DISPONIBLE';
      var sv = svc(a.p_service_id), tok = 'tok' + uid(), ap = { id: uid(), shop: s.id, pro: free.pro, kind: 'appointment', status: 'confirmed', start: a.p_inicio, end: new Date(new Date(a.p_inicio).getTime() + sv.duration * 60e3).toISOString(), svc: sv.id, svcName: sv.name, price: sv.price, cliente: a.p_nombre, tel: a.p_telefono, nota: a.p_nota, wants: false };
      DB.agenda.push(ap); DB.tokens[tok] = ap.id;
      return { id: ap.id, token: tok, estado: 'confirmed', slug: s.slug, inicio: ap.start, fin: ap.end, servicio: sv.name, precio: sv.price, profesional: pro(ap.pro).name, sena: sv.deposit || null, link_sena: sv.deposit ? s.deposit_link : null, alias_sena: sv.deposit ? (s.transfer_alias || null) : null };
    },
    mis_turnos: function (a) {
      return a.p_tokens.map(function (t) { var ap = DB.agenda.filter(function (x) { return x.id === DB.tokens[t]; })[0]; if (!ap) return null; var s = DB.shops.filter(function (x) { return x.id === ap.shop; })[0], vivo = /pending|confirmed/.test(ap.status);
        return { token: t, slug: s.slug, negocio: s.business_name, id: ap.id, servicio: ap.svcName, profesional: pro(ap.pro).name, precio: ap.price, inicio: ap.start, fin: ap.end, estado: ap.status, avisar_antes: !!ap.wants, puede_cancelar: vivo, puede_reprogramar: vivo, debe_elegir_horario: false, cortes_realizados: 0, fidelidad_cada: null, oferta: null };
      }).filter(Boolean);
    },
    cancelar_turno: function (a) { var ap = DB.agenda.filter(function (x) { return x.id === DB.tokens[a.p_token]; })[0]; if (!ap) throw 'ENLACE_INVALIDO'; ap.status = 'cancelled_by_customer'; return { estado: ap.status }; },
    horarios_para_mi_turno: function (a) { var ap = DB.agenda.filter(function (x) { return x.id === DB.tokens[a.p_token]; })[0]; return slots(DB.shops[0], ap.svc, ap.pro, a.p_fecha, ap.id).map(function (x) { return x.t; }); },
    reprogramar_turno: function (a) { var ap = DB.agenda.filter(function (x) { return x.id === DB.tokens[a.p_token]; })[0]; var dur = new Date(ap.end) - new Date(ap.start); ap.start = a.p_nuevo_inicio; ap.end = new Date(new Date(ap.start).getTime() + dur).toISOString(); return { inicio: ap.start, fin: ap.end }; },
    registrar_push: function () { return { ok: true }; },
    preferencia_adelanto: function (a) { var ap = DB.agenda.filter(function (x) { return x.id === DB.tokens[a.p_token]; })[0]; ap.wants = a.p_activar; return { avisar_antes: ap.wants }; },
    mi_abono: function () {
      var s = myShop(); if (!s) throw 'NO_AUTORIZADO'; var n = Math.max(1, DB.pros.filter(function (p) { return p.shop === s.id && p.active; }).length);
      var dias = s.paid_until ? Math.round((new Date(s.paid_until) - new Date(new Date().toISOString().slice(0, 10))) / 864e5) : null;
      return { profesionales: n, base: DB.settings.base, adicional: DB.settings.adicional, monto: DB.settings.base + DB.settings.adicional * (n - 1), estado: s.status, vence: s.paid_until, dias_restantes: dias, pago_link: DB.settings.pago_link, contacto_whatsapp: DB.settings.contacto_whatsapp, pago_alias: DB.settings.pago_alias };
    },
    super_alias: function (a) { if (DB.admins.indexOf((me() || {}).id) === -1) throw 'NO_AUTORIZADO'; DB.settings.pago_alias = a.p_alias; return { pago_alias: a.p_alias }; },
    super_config: function () { if (DB.admins.indexOf((me() || {}).id) === -1) throw 'NO_AUTORIZADO'; return DB.settings; },
    super_precios: function (a) { if (DB.admins.indexOf((me() || {}).id) === -1) throw 'NO_AUTORIZADO'; DB.settings.base = a.p_base; DB.settings.adicional = a.p_adicional; DB.settings.pago_link = a.p_pago_link; DB.settings.contacto_whatsapp = a.p_whatsapp; return { base: a.p_base }; },
    mi_negocio: function () {
      var u = me(); if (!u) throw 'NO_AUTORIZADO'; var s = myShop(), plat = DB.admins.indexOf(u.id) !== -1;
      if (!s) return { rol: plat ? 'plataforma' : null, negocio: null, plataforma: plat };
      return { rol: s.owner === u.id ? 'owner' : 'professional', plataforma: plat, mi_profesional: miPro(), negocio: Object.assign({}, s, { activa: active(s), abierta_al_publico: active(s) }) };
    },
    registrar_negocio: function (a) {
      var u = me(); if (!u) throw 'NO_AUTORIZADO'; if (myShop()) throw 'YA_TENES_NEGOCIO'; if (shopBy(a.p_slug)) throw 'DIRECCION_EN_USO';
      var s = { id: uid(), slug: a.p_slug, business_name: a.p_nombre, business_type: a.p_rubro, status: 'pending', paid_until: null, whatsapp_phone: a.p_whatsapp, owner: u.id, color_primary: null, offers_mode: 'auto', auto_confirm: true, max_booking_days_ahead: 5, min_cancel_notice_minutes: 120 };
      DB.shops.push(s); DB.pros.push({ id: uid(), shop: s.id, name: a.p_primer_profesional || a.p_nombre, active: true, servicios: [], user: u.id });
      return { id: s.id, slug: s.slug, estado: 'pending' };
    },
    panel_dia: function (a) {
      var s = needMember(), solo = soyDueno() ? null : miPro();
      return { fecha: a.p_fecha, profesionales: DB.pros.filter(function (p) { return p.shop === s.id && p.active && (!solo || p.id === solo); }).map(function (p) { return { id: p.id, nombre: p.name, horarios: [] }; }),
        items: DB.agenda.filter(function (x) { return x.shop === s.id && isoDay(x.start) === a.p_fecha && (!solo || x.pro === solo); }).sort(function (x, y) { return x.start < y.start ? -1 : 1; }).map(function (x) {
          return { id: x.id, tipo: x.kind, estado: x.status, profesional: x.pro, inicio: x.start, fin: x.end, servicio: x.svcName, precio: x.price, cliente: x.cliente, telefono: x.tel, nota_cliente: x.nota, motivo: x.motivo };
        }) };
    },
    admin_marcar_turno: function (a) { var x = DB.agenda.filter(function (y) { return y.id === a.p_turno_id; })[0]; if ((a.p_estado === 'completed' || a.p_estado === 'no_show') && new Date(x.start) > Date.now()) throw 'TURNO_AUN_NO_EMPEZO'; x.status = a.p_estado; return { estado: x.status }; },
    admin_cobrar_turno: function (a) { var x = DB.agenda.filter(function (y) { return y.id === a.p_turno_id; })[0]; if (new Date(x.start) > Date.now()) throw 'TURNO_AUN_NO_EMPEZO'; x.status = 'completed'; DB.payments.push({ amount: a.p_monto, method: a.p_medio, pro: x.pro, svcName: x.svcName, day: today() }); return { estado: 'completed', monto: a.p_monto, medio: a.p_medio }; },
    admin_cancelar_turno: function (a) { var x = DB.agenda.filter(function (y) { return y.id === a.p_turno_id; })[0]; x.status = 'cancelled_by_admin'; return info(x); },
    admin_crear_turno: function (a) {
      var s = needOwner(), sv = svc(a.p_service_id), fin = new Date(new Date(a.p_inicio).getTime() + sv.duration * 60e3).toISOString();
      if (overlap(a.p_professional_id, a.p_inicio, fin)) throw 'HORARIO_OCUPADO';
      var x = { id: uid(), shop: s.id, pro: a.p_professional_id, kind: 'appointment', status: 'confirmed', start: a.p_inicio, end: fin, svc: sv.id, svcName: sv.name, price: sv.price, cliente: a.p_nombre, tel: a.p_telefono, nota: null };
      DB.agenda.push(x); var tok = 'tok' + uid(); DB.tokens[tok] = x.id; return Object.assign(info(x), { token: tok });
    },
    admin_cancelar_y_avisar: function (a) {
      var s = needOwner(), af = DB.agenda.filter(function (x) { return x.shop === s.id && x.kind === 'appointment' && /pending|confirmed/.test(x.status) && new Date(x.start) < new Date(a.p_hasta) && new Date(a.p_desde) < new Date(x.end) && (!a.p_professional_id || x.pro === a.p_professional_id); });
      var body = a.p_texto || (DB.tpls.filter(function (t) { return t.id === a.p_plantilla_id; })[0] || {}).body; if (!body) throw 'PLANTILLA_INVALIDA';
      var list = af.map(function (x, i) { var m = body.replace('{nombre}', x.cliente).replace('{dia}', isoDay(x.start)).replace('{hora}', new Date(x.start).toISOString().slice(11, 16)).replace('{enlace}', a.p_opcion === 'elegir_otro' ? 'Elegí otro horario acá: https://k-len.pages.dev/#/' + s.slug + '/turno/xyz' : 'Reservá de nuevo: https://k-len.pages.dev/#/' + s.slug); return Object.assign(info(x), { mensaje: m, tiene_push: i === 1, whatsapp_url: 'https://wa.me/' + x.tel + '?text=' + encodeURIComponent(m) }); });
      if (a.p_confirmar) { af.forEach(function (x) { x.status = 'cancelled_by_admin'; }); DB.agenda.push({ id: uid(), shop: s.id, pro: a.p_professional_id || 'p-1', kind: 'block', status: 'active', start: a.p_desde, end: a.p_hasta, motivo: a.p_motivo }); }
      return { vista_previa: !a.p_confirmar, afectados: list };
    },
    admin_bloquear: function (a) { var s = needOwner(); DB.agenda.push({ id: uid(), shop: s.id, pro: a.p_professional_id || 'p-1', kind: 'block', status: 'active', start: a.p_desde, end: a.p_hasta, motivo: a.p_motivo }); return { bloqueos: [] }; },
    admin_quitar_bloqueo: function (a) { DB.agenda = DB.agenda.filter(function (x) { return x.id !== a.p_bloqueo_id; }); return { ok: true }; },
    admin_registrar_push: function (a) { DB.pushes = (DB.pushes || []).concat([a.p_endpoint]); return { ok: true }; },
    admin_quitar_push: function (a) { var n = (DB.pushes || []).length; DB.pushes = (DB.pushes || []).filter(function (e) { return e !== a.p_endpoint; }); return { quitados: n - DB.pushes.length }; },
    equipo_y_servicios: function () {
      var s = needOwner(), sv = DB.svcs.filter(function (x) { return x.shop === s.id; });
      return { servicios: sv.map(function (x) { return { id: x.id, nombre: x.name, duracion: x.duration, precio: x.price, activo: x.active }; }),
        profesionales: DB.pros.filter(function (p) { return p.shop === s.id; }).map(function (p) { return { id: p.id, nombre: p.name, activo: p.active, acceso: p.user === s.owner ? 'duenio' : p.user ? 'si' : Object.keys(DB.invites).some(function (k) { return DB.invites[k] === p.id; }) ? 'invitado' : 'no', servicios: sv.filter(function (x) { return does(p, x.id); }).map(function (x) { return x.id; }), horarios: DB.hours.filter(function (h) { return h.pro === p.id; }).map(function (h) { return { dia: h.dia, desde: h.desde, hasta: h.hasta }; }) }; }) };
    },
    invitar_profesional: function (a) { var s = needOwner(), p = pro(a.p_professional_id); if (p.user) throw 'YA_TIENE_ACCESO'; Object.keys(DB.invites).forEach(function (k) { if (DB.invites[k] === p.id) delete DB.invites[k]; }); var t = 'inv' + uid(); DB.invites[t] = p.id; return { token: t, profesional: p.name, negocio: s.business_name }; },
    ver_invitacion: function (a) { var p = pro(DB.invites[a.p_token]); if (!p) throw 'INVITACION_INVALIDA'; return { negocio: DB.shops.filter(function (s) { return s.id === p.shop; })[0].business_name, profesional: p.name }; },
    aceptar_invitacion: function (a) { var u = me(); if (!u) throw 'NO_AUTORIZADO'; var p = pro(DB.invites[a.p_token]); if (!p) throw 'INVITACION_INVALIDA'; if (myShop()) throw 'YA_TENES_NEGOCIO'; p.user = u.id; delete DB.invites[a.p_token]; return { negocio: 'ok', profesional: p.name }; },
    quitar_acceso_profesional: function (a) { var s = needOwner(), p = pro(a.p_professional_id); if (p.user === s.owner) throw 'NO_AUTORIZADO'; p.user = null; return { ok: true }; },
    admin_profesional_servicios: function (a) { if (!a.p_service_ids.length) throw 'ELEGI_AL_MENOS_UN_SERVICIO'; pro(a.p_professional_id).servicios = a.p_service_ids.slice(); return { ok: true }; },
    admin_crear_profesional: function (a) { var s = needOwner(), p = { id: uid(), shop: s.id, name: a.p_nombre, active: true, servicios: a.p_service_ids.slice() }; DB.pros.push(p); return { id: p.id }; },
    admin_crear_servicio: function (a) { var s = needOwner(), x = { id: uid(), shop: s.id, name: a.p_nombre, duration: a.p_duracion, price: a.p_precio, active: true }; DB.pros.filter(function (p) { return p.shop === s.id; }).forEach(function (p) { if (!p.servicios.length) p.servicios = DB.svcs.filter(function (v) { return v.shop === s.id; }).map(function (v) { return v.id; }); if (a.p_professional_ids.indexOf(p.id) !== -1) p.servicios.push(x.id); }); DB.svcs.push(x); return { id: x.id }; },
    admin_activar_profesional: function (a) { pro(a.p_professional_id).active = a.p_activo; return { ok: true }; },
    admin_activar_servicio: function (a) { svc(a.p_service_id).active = a.p_activo; return { ok: true }; },
    admin_guardar_horarios: function (a) { DB.hours = DB.hours.filter(function (h) { return h.pro !== a.p_professional_id; }); a.p_horarios.forEach(function (h) { if (h.desde >= h.hasta) throw 'HORARIOS_INVALIDOS'; DB.hours.push({ pro: a.p_professional_id, dia: h.dia, desde: h.desde, hasta: h.hasta }); }); return { ok: true, franjas: a.p_horarios.length }; },
    admin_fotos: function (a) { var s = needOwner(); s.logo_path = a.p_logo_path; s.cover_path = a.p_portada_path; return { logo: s.logo_path, portada: s.cover_path }; },
    admin_resumen_caja: function (a) {
      needOwner(); var cur = DB.payments.filter(function (p) { return p.day >= a.p_desde && p.day <= a.p_hasta; });
      var L = Math.round((new Date(a.p_hasta) - new Date(a.p_desde)) / 864e5) + 1, prevFrom = addDays(a.p_desde, -L);
      var grp = function (k, name) { var g = {}; cur.forEach(function (p) { var key = p[k]; g[key] = g[key] || { total: 0, cobros: 0 }; g[key].total += p.amount; g[key].cobros++; }); return Object.keys(g).map(function (key) { var o = { total: g[key].total, cobros: g[key].cobros }; o[name] = k === 'pro' ? pro(key).name : key; return o; }); };
      var tot = cur.reduce(function (t, p) { return t + p.amount; }, 0), byDay = {}; cur.forEach(function (p) { byDay[p.day] = (byDay[p.day] || 0) + p.amount; });
      return { total: tot, cobros: cur.length, ticket_promedio: cur.length ? tot / cur.length : 0, por_medio: grp('method', 'medio'), por_profesional: grp('pro', 'profesional'), por_servicio: grp('svcName', 'servicio'),
        por_dia: Object.keys(byDay).map(function (d) { return { dia: d, total: byDay[d] }; }), realizados: 3, sin_cobrar: 1, sin_cobrar_estimado: 9000, ausencias: 1,
        periodo_anterior_total: DB.payments.filter(function (p) { return p.day >= prevFrom && p.day < a.p_desde; }).reduce(function (t, p) { return t + p.amount; }, 0) };
    },
    super_negocios: function () { if (DB.admins.indexOf((me() || {}).id) === -1) throw 'NO_AUTORIZADO'; return DB.shops.map(function (s) { return { id: s.id, slug: s.slug, nombre: s.business_name, email_duenio: 'x@y.com', whatsapp: s.whatsapp_phone, estado: s.status, vence: s.paid_until, activa: active(s), profesionales: 1, servicios: 1, turnos_ultimos_30_dias: 3, registrada: new Date().toISOString(), abono: 40000 }; }); },
    super_tablero: function () {
      if (DB.admins.indexOf((me() || {}).id) === -1) throw 'NO_AUTORIZADO';
      var negs = DB.shops.map(function (s, i) { return { id: s.id, slug: s.slug, nombre: s.business_name, rubro: s.business_type || 'barberia', estado: s.status, activa: active(s), vence: s.paid_until, permanente: s.status === 'active' && !s.paid_until, whatsapp: s.whatsapp_phone, registrada: new Date(Date.now() - (i + 1) * 36e5).toISOString(), abono: s.status === 'active' && !s.paid_until ? 0 : 40000, email_duenio: 'x@y.com', ultimo_ingreso: new Date(Date.now() - 2 * 36e5).toISOString(), profesionales: 2, servicios: 4, reservas_7d: 5, reservas_30d: 18, online_30d: 12, realizados_30d: 11, ausencias_30d: 1, cancelados_30d: 2, proximos: 6, clientes_30d: 14, ultima_reserva: new Date(Date.now() - 30 * 6e4).toISOString() }; });
      var serie = []; for (var d = 13; d >= 0; d--) serie.push({ dia: addDays(today(), -d), reservas: (d * 7) % 9, registros: d === 2 ? 1 : 0 });
      return { resumen: { negocios: negs.length, activos: negs.filter(function (x) { return x.activa; }).length, por_aprobar: negs.filter(function (x) { return x.estado === 'pending'; }).length, vencen_7_dias: 0, ingreso_mensual: 40000 * negs.filter(function (x) { return x.activa; }).length, registros_7d: 1, reservas_7d: 5 * negs.length, reservas_30d: 18 * negs.length, clientes_30d: 14 * negs.length, con_actividad_7d: negs.length }, serie: serie, recientes: negs.slice(0, 6), negocios: negs };
    },
    config_publica: function () { return { vapid_public: '' }; },
    super_permanente: function (a) { if (DB.admins.indexOf((me() || {}).id) === -1) throw 'NO_AUTORIZADO'; var s = DB.shops.filter(function (x) { return x.id === a.p_shop_id; })[0]; s.status = 'active'; s.paid_until = a.p_activar ? null : addDays(today(), 30); return { permanente: a.p_activar, vence: s.paid_until }; },
    super_negocio: function (a) {
      if (DB.admins.indexOf((me() || {}).id) === -1) throw 'NO_AUTORIZADO';
      var s = DB.shops.filter(function (x) { return x.id === a.p_shop_id; })[0]; if (!s) throw 'NEGOCIO_INEXISTENTE';
      return { id: s.id, slug: s.slug, nombre: s.business_name, rubro: s.business_type, estado: s.status, activa: active(s), vence: s.paid_until, whatsapp: s.whatsapp_phone, registrada: new Date(Date.now() - 6e5).toISOString(), abono: 40000, email_duenio: 'nuevo@negocio.com', profesionales: 1, servicios: 0, con_horarios: false };
    },
    super_activar: function (a) { var s = DB.shops.filter(function (x) { return x.id === a.p_shop_id; })[0]; s.status = 'active'; s.paid_until = addDays(today(), 30); return { slug: s.slug, estado: 'active', vence: s.paid_until }; },
    super_eliminar_negocio: function (a) { if (DB.admins.indexOf((me() || {}).id) === -1) throw 'NO_AUTORIZADO'; var s = DB.shops.filter(function (x) { return x.id === a.p_shop_id; })[0]; if (!s) throw 'NEGOCIO_INEXISTENTE'; if (a.p_confirmacion !== s.slug) throw 'FALTA_CONFIRMACION'; DB.shops = DB.shops.filter(function (x) { return x !== s; }); return { ok: true, nombre: s.business_name, cuentas_borradas: 1 }; },
    super_suspender: function (a) { DB.shops.filter(function (x) { return x.id === a.p_shop_id; })[0].status = 'suspended'; return { estado: 'suspended' }; },
    eliminar_mi_cuenta: function (a) { if (a.p_confirmacion !== 'ELIMINAR') throw 'FALTA_CONFIRMACION'; var u = me(), s = myShop(); if (s) { DB.shops = DB.shops.filter(function (x) { return x !== s; }); } DB.users = DB.users.filter(function (x) { return x.id !== u.id; }); return { ok: true, negocio_eliminado: !!s }; },
    super_configurar: function (a) { DB.settings.app_url = a.p_app_url; return { ok: true }; }
  };

  function query(table) {
    var q = { _t: table, _f: [], _u: null };
    var res = function () {
      if (q._t === 'message_templates') return ok(DB.tpls.slice());
      if (q._t === 'platform_settings') return ok(DB.settings);
      if (q._t === 'shops' && q._u) { var s = myShop(); if (!s) return err('permission denied'); Object.assign(s, q._u); return ok(null); }
      if (q._t === 'services' && q._u) { var sv = svc(q._f[0][1]); Object.assign(sv, { name: q._u.name, duration: q._u.duration_minutes, price: q._u.price, deposit: q._u.deposit_amount, description: q._u.description }); return ok(null); }
      if (q._t === 'services') { var x = svc(q._f[0][1]); return ok({ deposit_amount: x.deposit, description: x.description }); }
      return ok([]);
    };
    ['select', 'order', 'limit'].forEach(function (m) { q[m] = function () { return q; }; });
    q.eq = function (c, v) { q._f.push([c, v]); return q; };
    q.update = function (u) { q._u = u; return q; };
    q.single = q.maybeSingle = function () { return Promise.resolve(res()); };
    q.then = function (a, b) { return Promise.resolve(res()).then(a, b); };
    return q;
  }
  var listeners = [];
  window.supabase = {
    createClient: function () {
      return {
        rpc: function (name, args) {
          DB.calls.push(name);
          return new Promise(function (r) { setTimeout(function () { try { if (!RPC[name]) return r(err('función simulada inexistente: ' + name)); r(ok(RPC[name](args || {}))); } catch (e) { r(err(String(e))); } }, 30); });
        },
        from: query,
        storage: { from: function () { return { list: function () { return Promise.resolve(ok([{ name: 'logo-1.webp' }])); }, getPublicUrl: function (p) { return { data: { publicUrl: 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="#F07035"/></svg>') + '#' + p } }; }, upload: function (p) { return Promise.resolve(ok({ path: p })); }, remove: function () { return Promise.resolve(ok([])); } }; } },
        auth: {
          getSession: function () { return Promise.resolve(ok({ session: DB.session })); },
          onAuthStateChange: function (f) { listeners.push(f); return { data: { subscription: { unsubscribe: function () {} } } }; },
          signInWithPassword: function (c) { var u = DB.users.filter(function (x) { return x.email === c.email && x.password === c.password; })[0]; if (!u) return Promise.resolve({ data: {}, error: { message: 'Invalid login credentials' } }); DB.session = { user: { id: u.id, email: u.email } }; listeners.forEach(function (f) { f('SIGNED_IN', DB.session); }); return Promise.resolve(ok({ session: DB.session })); },
          signUp: function (c) { if (DB.users.some(function (x) { return x.email === c.email; })) return Promise.resolve({ data: {}, error: { message: 'User already registered' } }); var u = { id: uid(), email: c.email, password: c.password }; DB.users.push(u); DB.session = { user: { id: u.id, email: u.email } }; return Promise.resolve(ok({ session: DB.session, user: DB.session.user })); },
          signOut: function () { DB.session = null; listeners.forEach(function (f) { f('SIGNED_OUT', null); }); return Promise.resolve({ error: null }); },
          resetPasswordForEmail: function () { return Promise.resolve({ data: {}, error: null }); },
          updateUser: function () { return Promise.resolve(ok({})); }
        }
      };
    }
  };
})();

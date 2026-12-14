/* K-len · panel del negocio (con email y contraseña) y panel de la plataforma. */
(function () {
  'use strict';
  var K = window.KLEN, C = K.C, sb = K.sb, $ = K.$, $$ = K.$$, esc = K.esc, rpc = K.rpc, toast = K.toast, money = K.money;
  var P = { session: null, me: null, equipo: null, fecha: null, pro: null, per: 'semana' };
  var MEDIOS = [['efectivo', 'Efectivo'], ['transferencia', 'Transferencia'], ['mercado_pago', 'Mercado Pago'], ['tarjeta', 'Tarjeta'], ['otro', 'Otro']];
  var DIAS = [[1, 'Lun'], [2, 'Mar'], [3, 'Mié'], [4, 'Jue'], [5, 'Vie'], [6, 'Sáb'], [0, 'Dom']];
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  async function getSession() { var r = await sb.auth.getSession(); P.session = r.data.session; return P.session; }
  async function loadMe(force) {
    if (!P.me || force) {
      P.me = await rpc('mi_negocio');
      // Al abrir la app de nuevo, el dueño entra directo a su panel
      if (P.me && P.me.negocio) K.store.set('inicio', '#/panel');
      else if (P.me && P.me.plataforma) K.store.set('inicio', '#/plataforma');
      else K.store.del('inicio');
    }
    return P.me;
  }
  function shop() { return P.me && P.me.negocio; }
  function owner() { return P.me && P.me.rol === 'owner'; }
  function slugify(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ñ/g, 'n').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40); }
  function normTel(t) { var d = String(t || '').replace(/\D/g, ''); if (d && d.indexOf('54') !== 0) d = '549' + d.replace(/^0/, '').replace(/^(\d{2,4})15/, '$1'); return d; }
  function opts(list, sel) { return list.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(sel) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join(''); }
  function esCancha() { var x = shop(); return !!(x && x.business_type === 'canchas'); }
  function rubroOpts(sel) { return opts(Object.keys(K.RUBROS).map(function (k) { return [k, K.RUBROS[k]]; }), sel); }
  function err(box, e) { box.textContent = typeof e === 'string' ? e : K.errMsg(e); box.hidden = false; }

  // ------------------------------------------------------------------
  // Acceso
  // ------------------------------------------------------------------
  async function guard(allowNoShop) {
    if (!(await getSession())) { K.store.set('volver', location.hash); location.hash = '#/entrar'; return false; }
    try { await loadMe(); } catch (e) { K.fail(e); return false; }
    if (!shop()) {
      var pend = K.store.get('registro');
      if (pend) { try { await crearNegocio(pend); } catch (e) { K.fail(e, '#/registro'); return false; } }
      else if (allowNoShop) return true;
      else if (P.me.plataforma) { location.hash = '#/plataforma'; return false; }
      else { location.hash = '#/registro'; return false; }
    }
    K.setTheme(shop().color_primary, shop().color_ink);
    if (owner() && (!P.abono || Date.now() - P.abonoT > 600000)) {
      try { P.abono = await rpc('mi_abono'); P.abonoT = Date.now(); } catch (e) { P.abono = null; }
    }
    return true;
  }
  async function crearNegocio(d) {
    await rpc('registrar_negocio', { p_slug: d.slug, p_nombre: d.nombre, p_whatsapp: d.wa || null, p_primer_profesional: d.pro || null, p_rubro: d.rubro || 'otro' });
    K.store.del('registro'); await loadMe(true);
  }

  function viewEntrar() {
    K.setTheme();
    K.render('<div class="pad" style="padding-top:44px;gap:16px"><div class="stack" style="align-items:center;gap:8px">' + K.ICON(64) +
      '<h1 class="h1 center">Panel del negocio</h1><p class="sub center" style="font-size:14px">Entrá con tu email y tu contraseña.</p></div>' +
      '<form id="f" class="stack" style="gap:14px" novalidate><label class="field">Email<input type="email" id="em" autocomplete="username" inputmode="email" required></label>' +
      K.pwField('pw', 'Contraseña', 'current-password') + '<p class="note err" id="er" role="alert" hidden></p><p class="note ok" id="okm" role="status" hidden></p>' +
      '<button type="submit" class="btn primary" id="go">Entrar</button></form>' +
      '<button type="button" class="btn link" data-act="olvide">¿Olvidaste tu contraseña?</button>' +
      '<p class="small center" style="margin-top:auto">¿Todavía no tenés cuenta? <a href="#/registro">Registrá tu negocio</a></p><p class="small center" style="padding-bottom:24px"><a href="#/">Volver a K-len</a></p></div>', {
      olvide: async function () {
        var em = $('#em').value.trim(), er = $('#er');
        if (!EMAIL_RE.test(em)) return err(er, 'Escribí tu email arriba y tocá de nuevo.');
        er.hidden = true;
        var r = await sb.auth.resetPasswordForEmail(em, { redirectTo: (C.APP_URL || location.origin) + '/' });
        if (r.error) return err(er, r.error);
        var ok = $('#okm'); ok.textContent = 'Si ' + em + ' tiene una cuenta, te mandamos un email para crear una contraseña nueva.'; ok.hidden = false;
      }
    });
    $('#f').onsubmit = async function (ev) {
      ev.preventDefault();
      var em = $('#em').value.trim(), pw = $('#pw').value, er = $('#er'), b = $('#go');
      if (!EMAIL_RE.test(em) || pw.length < 6) return err(er, 'Email o contraseña incorrectos.');
      b.disabled = true; b.textContent = 'Entrando…';
      var r = await sb.auth.signInWithPassword({ email: em, password: pw });
      if (r.error) { b.disabled = false; b.textContent = 'Entrar'; return err(er, r.error); }
      P.session = r.data.session; P.me = null;
      var back = K.store.get('volver'); K.store.del('volver');
      location.hash = back && back.indexOf('#/entrar') === -1 ? back : '#/panel';
    };
  }

  async function viewNuevaClave() {
    var H = location.hash;
    if (!(await getSession())) return K.fail('El enlace venció. Pedí uno nuevo desde "¿Olvidaste tu contraseña?".', '#/entrar');
    if (H !== location.hash) return; K.render('<div class="pad top bottom"><h1 class="h1">Nueva contraseña</h1><form id="f" class="stack" style="gap:14px" novalidate>' +
      K.pwField('p1', 'Contraseña nueva (mínimo 8)', 'new-password') + K.pwField('p2', 'Repetila', 'new-password') +
      '<p class="note err" id="er" role="alert" hidden></p><button type="submit" class="btn primary">Guardar contraseña</button></form></div>');
    $('#f').onsubmit = async function (ev) {
      ev.preventDefault(); var a = $('#p1').value, b = $('#p2').value, er = $('#er');
      if (a.length < 8) return err(er, 'La contraseña tiene que tener al menos 8 caracteres.');
      if (a !== b) return err(er, 'Las contraseñas no coinciden.');
      var r = await sb.auth.updateUser({ password: a });
      if (r.error) return err(er, r.error);
      toast('Contraseña actualizada.'); location.hash = '#/panel';
    };
  }

  async function viewRegistro() {
    var H = location.hash;
    K.setTheme();
    var ses = await getSession();
    if (ses) { try { await loadMe(true); } catch (e) { /* sigue */ } if (shop()) { location.hash = '#/panel'; return; } }
    var pend = K.store.get('registro', {});
    if (H !== location.hash) return; K.render('<div class="head"><a class="back" href="#/" aria-label="Volver">' + K.BACK + '</a><span class="step">Registrá tu negocio</span></div>' +
      '<form class="pad bottom" id="f" novalidate><h1 class="h1">Tu agenda online en 5 minutos</h1><p class="sub">Alta única de $40.000 y el primer mes de mantenimiento gratis. Después, $40.000 por mes, y $20.000 por cada profesional extra.</p>' +
      '<label class="field">Nombre del negocio<input type="text" id="nom" maxlength="80" required value="' + esc(pend.nombre || '') + '"></label>' +
      '<label class="field">Rubro<select id="rub">' + rubroOpts(pend.rubro || 'otro') + '</select></label>' +
      '<label class="field">Tu dirección en K-len<input type="text" id="slug" maxlength="40" autocapitalize="off" autocomplete="off" spellcheck="false" value="' + esc(pend.slug || '') + '"><span class="hint" id="slugv"></span></label>' +
      '<label class="field">WhatsApp del negocio<input type="tel" id="wa" inputmode="tel" placeholder="Ej.: 11 2345 6789" value="' + esc(pend.wa || '') + '"></label>' +
      '<label class="field"><span id="prol">' + (pend.rubro === 'canchas' ? 'Nombre de la primera cancha' : 'Tu nombre (como te ven los clientes)') + '</span><input type="text" id="pro" maxlength="60" placeholder="' + (pend.rubro === 'canchas' ? 'Ej.: Cancha 1' : '') + '" value="' + esc(pend.pro || '') + '"><span class="hint" id="proh">' + (pend.rubro === 'canchas' ? 'Después podés sumar las demás canchas.' : 'Después podés sumar más profesionales.') + '</span></label>' +
      (ses ? '<p class="note ok">Vas a registrar el negocio con la cuenta ' + esc(ses.user.email) + '.</p>' :
        '<label class="field">Email<input type="email" id="em" autocomplete="email" inputmode="email" required></label>' +
        K.pwField('p1', 'Contraseña (mínimo 8)', 'new-password')) +
      '<label class="check"><input type="checkbox" id="acepto"><span>Acepto las condiciones del servicio y el <a href="#/privacidad" target="_blank">aviso de privacidad</a>.</span></label>' +
      '<p class="note err" id="er" role="alert" hidden></p><button type="submit" class="btn cta" id="go">Crear mi cuenta</button>' +
      '<p class="small center">¿Ya tenés cuenta? <a href="#/entrar">Entrá acá</a></p></form>');
    var touched = !!pend.slug;
    var upd = function () { $('#slugv').textContent = (C.APP_URL || location.origin).replace(/^https?:\/\//, '') + '/#/' + ($('#slug').value || 'tu-negocio'); };
    $('#nom').addEventListener('input', function () { if (!touched) { $('#slug').value = slugify(this.value); upd(); } });
    $('#rub').addEventListener('change', function () {
      var c = this.value === 'canchas';
      $('#prol').textContent = c ? 'Nombre de la primera cancha' : 'Tu nombre (como te ven los clientes)';
      $('#proh').textContent = c ? 'Después podés sumar las demás canchas.' : 'Después podés sumar más profesionales.';
      $('#pro').placeholder = c ? 'Ej.: Cancha 1' : '';
    });
    $('#slug').addEventListener('input', function () { touched = true; this.value = slugify(this.value); upd(); });
    upd();
    $('#f').onsubmit = async function (ev) {
      ev.preventDefault();
      var er = $('#er'), b = $('#go');
      var d = { nombre: $('#nom').value.trim(), rubro: $('#rub').value, slug: slugify($('#slug').value), wa: normTel($('#wa').value), pro: $('#pro').value.trim() };
      if (d.nombre.length < 2) return err(er, 'Escribí el nombre del negocio.');
      if (!/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/.test(d.slug)) return err(er, K.ERR.DIRECCION_INVALIDA);
      if (!$('#acepto').checked) return err(er, 'Tenés que aceptar las condiciones para seguir.');
      b.disabled = true; b.textContent = 'Creando…';
      try {
        if (!ses) {
          var em = $('#em').value.trim(), a = $('#p1').value;
          if (!EMAIL_RE.test(em)) throw new Error('Escribí un email válido.');
          if (a.length < 8) throw new Error('Password should be at least');
          K.store.set('registro', d);
          var r = await sb.auth.signUp({ email: em, password: a, options: { emailRedirectTo: (C.APP_URL || location.origin) + '/' } });
          if (r.error) throw r.error;
          if (!r.data.session) {
            return H !== location.hash ? null : K.render('<div class="pad top bottom"><div class="stack" style="align-items:center">' + K.ICON(56) + '</div><h1 class="h1 center">Revisá tu email</h1>' +
              '<p class="sub center">Te mandamos un enlace a <b>' + esc(em) + '</b> para confirmar tu cuenta. Tocalo y tu negocio se crea solo.</p>' +
              '<p class="small center">Si no lo ves, buscá en "Correo no deseado".</p><a class="btn ghost sm" href="#/entrar">Ya lo confirmé: entrar</a></div>');
          }
          P.session = r.data.session;
        }
        await crearNegocio(d);
        location.hash = '#/panel';
      } catch (e) {
        b.disabled = false; b.textContent = 'Crear mi cuenta';
        var m = e.message || ''; err(er, /^(Escribí|Las contraseñas)/.test(m) ? m : e);
      }
    };
  }

  // ------------------------------------------------------------------
  // Estructura del panel
  // ------------------------------------------------------------------
  // Interruptor de avisos en este celular: negocio (reservas) o plataforma (registros nuevos)
  function avisoClave(tipo) { return tipo === 'negocio' ? 'avisos.negocio.' + (shop() ? shop().id : '') : 'avisos.plataforma'; }
  function avisoCard(tipo, titulo, texto) {
    if (!K.pushSupported()) return '';
    var on = K.store.get(avisoClave(tipo)) === true && window.Notification && Notification.permission === 'granted';
    return '<section class="card"><div class="row-between" style="gap:12px"><div style="min-width:0"><b>' + titulo + '</b><p class="small" id="av-' + tipo + '">' + (on ? 'Activados en este celular.' : texto) + '</p></div>' +
      '<span class="switch"><input type="checkbox" data-aviso="' + tipo + '"' + (on ? ' checked' : '') + ' aria-label="' + titulo + '"><span></span></span></div></section>';
  }
  function bindAvisos() {
    $$('[data-aviso]').forEach(function (i) {
      i.onchange = async function () {
        var tipo = i.getAttribute('data-aviso'), plat = tipo === 'plataforma';
        i.disabled = true;
        try {
          if (i.checked) {
            var su = await K.pushSubscribe();
            await rpc(plat ? 'super_guardar_push' : 'admin_registrar_push', { p_endpoint: su.endpoint, p_p256dh: su.p256dh, p_auth: su.auth });
            K.store.set(avisoClave(tipo), true); toast('Avisos activados en este celular.');
          } else {
            var ep = await K.pushEndpoint();
            if (ep) await rpc(plat ? 'super_quitar_push' : 'admin_quitar_push', { p_endpoint: ep });
            K.store.set(avisoClave(tipo), false); toast('Avisos desactivados en este celular.');
          }
          var p = document.getElementById('av-' + tipo);
          if (p) p.textContent = i.checked ? 'Activados en este celular.' : 'Desactivados. Los podés volver a activar cuando quieras.';
        } catch (e) { i.checked = !i.checked; toast(K.errMsg(e)); }
        i.disabled = false;
      };
    });
  }
  function nav(cur) {
    var t = shop() ? [['agenda', '#/panel', 'Agenda']] : [];
    if (owner()) t.push(['numeros', '#/panel/numeros', 'Números'], ['negocio', '#/panel/negocio', 'Ajustes']);
    if (P.me && P.me.plataforma) t.push(['plataforma', '#/plataforma', 'Mi panel']);
    if (!shop()) t.push(['app', '#/', 'Ver la app']);
    return '<nav class="nav" aria-label="Secciones del panel">' + t.map(function (x) { return '<a href="' + x[1] + '"' + (cur === x[0] ? ' aria-current="page"' : '') + '>' + x[2] + '</a>'; }).join('') + '</nav>';
  }
  function banner(sinAbono) {
    var s = shop(); if (!s) return '';
    if (!owner()) return s.activa && s.status === 'active' ? '' : '<p class="note warn">Por ahora el negocio no está tomando reservas online.</p>';
    if (s.status === 'pending') return '<p class="note warn">Tu negocio está <b>esperando aprobación</b>. Mientras tanto cargá tus servicios y horarios; te avisamos cuando esté activo.</p>';
    if (s.status === 'suspended') return '<p class="note err">Tu negocio está <b>suspendido</b>: tus clientes no pueden reservar. Escribinos para reactivarlo.</p>';
    if (!s.activa) return '<div class="note err stack" style="gap:10px"><span>Tu abono venció' + (s.paid_until ? ' el ' + esc(s.paid_until.split('-').reverse().join('/')) : '') + '. Tus clientes no pueden reservar hasta que lo renueves.</span>' + pagarBtns() + '</div>';
    var a = P.abono;
    if (!sinAbono && a && a.dias_restantes != null && a.dias_restantes <= 5) {
      var cuando = a.dias_restantes === 0 ? 'vence hoy' : a.dias_restantes === 1 ? 'vence mañana' : 'vence en ' + a.dias_restantes + ' días';
      return '<div class="note warn stack" style="gap:10px"><span>Tu abono <b>' + cuando + '</b>: ' + K.money(a.monto) + ' por ' + a.profesionales + (a.profesionales === 1 ? ' profesional' : ' profesionales') + '.</span>' + pagarBtns() + '</div>';
    }
    return '';
  }
  function pagarBtns() {
    var a = P.abono; if (!a) return '';
    var b = '', al = a.pago_alias ? K.copyBox('Transferí ' + K.money(a.monto) + ' a', a.pago_alias, 'Copialo y pegalo en Mercado Pago o en tu banco. Después avisanos.') : '';
    if (a.pago_link) b += '<a class="btn primary sm" href="' + esc(a.pago_link) + '" target="_blank" rel="noopener">Pagar ' + K.money(a.monto) + '</a>';
    if (a.contacto_whatsapp) b += '<a class="btn ghost sm" href="' + esc(K.waLink(a.contacto_whatsapp, 'Hola! Ya pagué el abono de K-len de ' + shop().business_name + ' (' + K.money(a.monto) + '). Te paso el comprobante.')) + '" target="_blank" rel="noopener">Avisar que pagué</a>';
    return al + (b ? '<div class="grid2">' + b + '</div>' : '');
  }
  function abonoCard() {
    var a = P.abono; if (!a) return '';
    var v = a.vence ? esc(String(a.vence).split('-').reverse().join('/')) : null;
    return '<section class="card stack"><div class="row-between"><b>Tu abono</b><b>' + K.money(a.monto) + '<span class="small"> /mes</span></b></div>' +
      '<p class="small">' + K.money(a.base) + ' el primer profesional' + (a.profesionales > 1 ? ' + ' + (a.profesionales - 1) + ' × ' + K.money(a.adicional) + ' por los demás' : '. Cada profesional extra suma ' + K.money(a.adicional) + '.') + '</p>' +
      (a.estado === 'pending' ? '<p class="small">Tu primer mes de mantenimiento es gratis: arranca cuando aprobemos tu negocio.</p>' : v ? '<p class="small">' + (a.dias_restantes < 0 ? 'Venció el ' + v + '.' : a.dias_restantes <= 5 ? '<b style="color:var(--danger)">Vence el ' + v + '.</b>' : 'Pagado hasta el ' + v + '.') + '</p>' : '') +
      pagarBtns() + '</section>';
  }
  async function equipo(force) { if (!P.equipo || force) P.equipo = await rpc('equipo_y_servicios'); return P.equipo; }

  // ------------------------------------------------------------------
  // Agenda del día
  // ------------------------------------------------------------------
  async function viewAgenda() {
    var H = location.hash;
    if (!(await guard())) return;
    var hoy = K.todayISO(); P.fecha = P.fecha || hoy;
    K.loading();
    var d, eq;
    try { d = await rpc('panel_dia', { p_fecha: P.fecha }); if (owner()) eq = await equipo(); } catch (e) { return K.fail(e, '#/panel'); }
    var pros = d.profesionales, byId = {}; pros.forEach(function (p) { byId[p.id] = p.nombre; });
    var items = d.items.filter(function (i) { return !P.pro || i.profesional === P.pro; });
    var turnos = items.filter(function (i) { return i.tipo === 'appointment'; });
    var activos = turnos.filter(function (i) { return /pending|confirmed|completed|no_show/.test(i.estado); });
    var now = Date.now(), s = shop();
    var html = '<header class="adm-head"><div class="row-between"><div style="min-width:0"><span class="small">' + esc(s.business_name) + (owner() ? '' : ' · tu agenda') + '</span>' +
      '<h1 style="margin:2px 0 0;font-size:23px">' + (P.fecha === hoy ? 'Hoy, ' + esc(K.diaLargo(P.fecha + 'T15:00:00Z').toLowerCase()) : esc(K.diaLargo(P.fecha + 'T15:00:00Z'))) + '</h1></div>' +
      '<div style="display:flex;gap:6px"><button type="button" class="chip" data-act="dia" data-n="-1" aria-label="Día anterior">‹</button>' + (P.fecha !== hoy ? '<button type="button" class="chip" data-act="hoy">Hoy</button>' : '') + '<button type="button" class="chip" data-act="dia" data-n="1" aria-label="Día siguiente">›</button></div></div>';
    if (pros.length > 1) html += '<div class="chips"><button type="button" class="chip" data-act="pro" data-id="" aria-pressed="' + !P.pro + '">Todos</button>' + pros.map(function (p) { return '<button type="button" class="chip" data-act="pro" data-id="' + p.id + '" aria-pressed="' + (P.pro === p.id) + '">' + esc(p.nombre) + '</button>'; }).join('') + '</div>';
    html += '<div class="grid3"><div class="stat"><b>' + activos.length + '</b><span>turnos</span></div><div class="stat"><b>' + turnos.filter(function (i) { return i.estado === 'completed'; }).length + '</b><span>realizados</span></div><div class="stat"><b>' + turnos.filter(function (i) { return i.estado === 'no_show'; }).length + '</b><span>no vinieron</span></div></div>';
    if (owner()) html += '<div class="grid2"><a class="btn sm" style="background:#fff;color:var(--ink)" href="#/panel/nuevo">+ Turno a mano</a><a class="btn sm" style="background:#2C2645;color:#fff" href="#/panel/avisar">Bloquear y avisar</a></div>';
    else html += '<div class="row-between"><span class="small">Entraste como ' + esc(P.session ? P.session.user.email : '') + '</span><button type="button" class="chip" data-act="salir">Salir</button></div>';
    html += '</header><div class="pad" style="padding-top:16px;padding-bottom:16px">' + banner();
    if (owner() && eq && (!eq.servicios.length || !eq.profesionales.some(function (p) { return p.horarios.length; }))) {
      html += '<div class="card stack"><b>Primeros pasos</b><span class="small">' + (eq.servicios.length ? '✓' : '1.') + ' Cargá tus servicios con precio y duración.</span><span class="small">' + (eq.profesionales.some(function (p) { return p.horarios.length; }) ? '✓' : '2.') + ' Poné tus horarios de atención.</span><span class="small">3. Compartí tu enlace y tu QR.</span><a class="btn primary sm" href="#/panel/negocio">Completar ahora</a></div>';
    }
    if (owner() && K.pushSupported() && window.Notification && Notification.permission === 'default' && K.store.get(avisoClave('negocio')) !== false) {
      html += '<div class="card stack"><b>Avisos de reservas en este celular</b><span class="small">Te llega una notificación con cada reserva, cambio o cancelación.</span><button type="button" class="btn outline sm" data-act="push">Activar avisos</button></div>';
    }
    if (!items.length) html += '<p class="sub center" style="padding:24px 0">No hay turnos este día.</p>';
    html += '<div class="agenda-grid">' + items.map(function (i) {
      var hh = K.hora(i.inicio);
      if (i.tipo === 'block') return '<div class="item block"><div class="top"><span class="hh">' + hh + '</span><span class="who"><b>Bloqueado hasta las ' + K.hora(i.fin) + '</b><span>' + esc(i.motivo || 'Sin motivo') + (pros.length > 1 ? ' · ' + esc(byId[i.profesional] || '') : '') + '</span></span>' + (owner() ? '<button type="button" class="mini" data-act="quitar" data-id="' + i.id + '">Quitar</button>' : '') + '</div></div>';
      if (i.tipo === 'hold') return '<div class="item block"><div class="top"><span class="hh">' + hh + '</span><span class="who"><b>Libre · ofrecido a la lista de espera</b><span>Se confirma solo si alguien lo acepta.</span></span></div></div>';
      var st = K.ESTADOS[i.estado] || [i.estado, 'off'], empezo = new Date(i.inicio) <= now, vivo = i.estado === 'pending' || i.estado === 'confirmed';
      var h = '<div class="item' + (vivo ? '' : ' done') + '"><div class="top"><span class="hh">' + hh + '</span><span class="who"><b>' + esc(i.cliente || 'Cliente') + '</b><span>' + esc(i.servicio || '') + (pros.length > 1 ? ' · ' + esc(byId[i.profesional] || '') : '') + (Number(i.precio) > 0 ? ' · ' + money(i.precio) : '') + '</span>' +
        (i.nota_cliente ? '<span>Nota: ' + esc(i.nota_cliente) + '</span>' : '') + (i.sena ? '<span>Seña ' + money(i.sena) + ': ' + (i.estado_sena === 'paid' ? 'pagada' : 'pendiente') + '</span>' : '') + '</span><span class="badge ' + st[1] + '">' + st[0] + '</span></div>';
      var btns = [];
      if (i.estado === 'pending') btns.push('<button type="button" class="mini" data-act="conf" data-id="' + i.id + '">Confirmar</button>');
      if (vivo && empezo) btns.push('<button type="button" class="mini" style="background:var(--accent);color:#fff;border-color:var(--accent)" data-act="cobrar" data-id="' + i.id + '">Realizado y cobrar</button>', '<button type="button" class="mini" data-act="noshow" data-id="' + i.id + '">No vino</button>');
      if (i.estado === 'completed') btns.push('<button type="button" class="mini" data-act="cobrar" data-id="' + i.id + '">Corregir cobro</button>');
      if (vivo && i.telefono) btns.push('<a class="mini" style="display:flex;align-items:center;justify-content:center;text-decoration:none" target="_blank" rel="noopener" href="' + esc(K.waLink(i.telefono, 'Hola ' + (i.cliente || '') + ', te confirmo tu turno del ' + K.diaLargo(i.inicio).toLowerCase() + ' a las ' + hh + ' en ' + s.business_name + ' (' + (i.servicio || '') + '). ¡Te esperamos!')) + '">WhatsApp</a>');
      if (vivo && owner()) btns.push('<button type="button" class="mini" style="color:var(--danger)" data-act="cancel" data-id="' + i.id + '">Cancelar</button>');
      if (i.sena && i.estado_sena !== 'paid' && owner() && vivo) btns.push('<button type="button" class="mini" data-act="sena" data-id="' + i.id + '">Seña pagada</button>');
      if (btns.length) h += '<div class="grid2">' + btns.join('') + '</div>';
      return h + '</div>';
    }).join('') + '</div>';
    html += '</div>' + nav('agenda');
    var find = function (t) { var id = t.getAttribute('data-id'); return items.filter(function (x) { return x.id === id; })[0]; };
    if (H !== location.hash) return; K.render(html, {
      salir: async function () { await sb.auth.signOut(); K.store.del('inicio'); P.me = null; P.abono = null; P.equipo = null; location.hash = '#/entrar'; },
      dia: function (t) { P.fecha = K.addDays(P.fecha, +t.getAttribute('data-n')); viewAgenda(); },
      hoy: function () { P.fecha = hoy; viewAgenda(); },
      pro: function (t) { P.pro = t.getAttribute('data-id') || null; viewAgenda(); },
      push: async function (t) { t.disabled = true; try { var sub = await K.pushSubscribe(); await rpc('admin_registrar_push', { p_endpoint: sub.endpoint, p_p256dh: sub.p256dh, p_auth: sub.auth }); K.store.set(avisoClave('negocio'), true); toast('Listo: te avisamos cada reserva en este celular.'); viewAgenda(); } catch (e) { t.disabled = false; toast(K.errMsg(e)); } },
      conf: async function (t) { t.disabled = true; try { await rpc('admin_marcar_turno', { p_turno_id: t.getAttribute('data-id'), p_estado: 'confirmed' }); viewAgenda(); } catch (e) { t.disabled = false; toast(K.errMsg(e)); } },
      noshow: async function (t) { t.disabled = true; try { await rpc('admin_marcar_turno', { p_turno_id: t.getAttribute('data-id'), p_estado: 'no_show' }); toast('Marcado: no vino.'); viewAgenda(); } catch (e) { t.disabled = false; toast(K.errMsg(e)); } },
      sena: async function (t) { t.disabled = true; try { await rpc('admin_marcar_sena', { p_turno_id: t.getAttribute('data-id'), p_pagada: true }); viewAgenda(); } catch (e) { t.disabled = false; toast(K.errMsg(e)); } },
      quitar: async function (t) { t.disabled = true; try { await rpc('admin_quitar_bloqueo', { p_bloqueo_id: t.getAttribute('data-id') }); toast('Bloqueo quitado.'); viewAgenda(); } catch (e) { t.disabled = false; toast(K.errMsg(e)); } },
      cobrar: function (t) { sheetCobro(find(t)); },
      cancel: function (t) { sheetCancel(find(t)); }
    });
  }
  function sheetCobro(i) {
    var medio = 'efectivo';
    var chips = function () { return MEDIOS.map(function (m) { return '<button type="button" class="chip acc" data-act="m" data-m="' + m[0] + '" aria-pressed="' + (m[0] === medio) + '">' + m[1] + '</button>'; }).join(''); };
    K.sheet('<h2 class="h2">Cobrar a ' + esc(i.cliente || 'cliente') + '</h2><p class="small">' + esc(i.servicio || '') + ' · ' + K.hora(i.inicio) + '</p>' +
      '<label class="field">Monto cobrado<input type="text" inputmode="numeric" id="mt" value="' + (Number(i.precio) > 0 ? Math.round(i.precio).toLocaleString('es-AR') : '') + '"></label>' +
      '<p class="label">¿Cómo pagó?</p><div class="chips" id="md">' + chips() + '</div><p class="note err" id="ce" hidden></p>' +
      '<button type="button" class="btn primary" data-act="ok">Cobrar y marcar realizado</button><button type="button" class="btn ghost" data-act="close">Cancelar</button>', {
      m: function (b) { medio = b.getAttribute('data-m'); $('#md').innerHTML = chips(); },
      ok: async function (b, close) {
        var amt = +String($('#mt').value).replace(/\D/g, '');
        if (!amt) return err($('#ce'), 'Escribí el monto.');
        b.disabled = true;
        try { await rpc('admin_cobrar_turno', { p_turno_id: i.id, p_monto: amt, p_medio: medio }); close(); toast('Cobrado ' + money(amt) + '. Ya suma en Números.'); viewAgenda(); }
        catch (e) { b.disabled = false; err($('#ce'), e); }
      }
    });
  }
  function sheetCancel(i) {
    K.sheet('<h2 class="h2">Cancelar el turno de ' + esc(i.cliente || 'cliente') + '</h2><p class="small">' + esc(K.diaLargo(i.inicio)) + ' · ' + K.hora(i.inicio) + ' · ' + esc(i.servicio || '') + '</p>' +
      '<label class="field">Motivo (opcional, sólo lo ves vos)<input type="text" id="mo" maxlength="200"></label>' +
      '<label class="check"><input type="checkbox" id="of" checked><span>Ofrecer el horario a quien pidió venir antes (lista de espera)</span></label><p class="note err" id="ce" hidden></p>' +
      '<button type="button" class="btn danger" data-act="ok">Cancelar turno</button><button type="button" class="btn ghost" data-act="close">Volver</button>', {
      ok: async function (b, close, bg) {
        b.disabled = true;
        try {
          var r = await rpc('admin_cancelar_turno', { p_turno_id: i.id, p_motivo: $('#mo', bg).value.trim() || null, p_ofrecer_hueco: $('#of', bg).checked });
          var msg = 'Hola ' + (r.nombre || '') + ', ¿cómo estás? Tuvimos que cancelar tu turno del ' + K.diaLargo(r.inicio).toLowerCase() + ' a las ' + K.hora(r.inicio) + '. Disculpá las molestias. Cuando quieras, reservá de nuevo acá: ' + K.link(shop().slug);
          bg.querySelector('.sheet').innerHTML = '<h2 class="h2">Turno cancelado</h2><p class="sub">Avisale a ' + esc(r.nombre || 'tu cliente') + ':</p><p class="msg">' + esc(msg) + '</p>' +
            '<a class="btn wa" target="_blank" rel="noopener" href="' + esc(K.waLink(r.telefono, msg)) + '">Avisar por WhatsApp</a><button type="button" class="btn ghost" data-act="close">Listo</button>';
          viewAgenda();
        } catch (e) { b.disabled = false; err($('#ce', bg), e); }
      }
    });
  }

  // ------------------------------------------------------------------
  // Turno a mano
  // ------------------------------------------------------------------
  async function viewNuevo() {
    var H = location.hash;
    if (!(await guard()) || !owner()) { if (P.me) location.hash = '#/panel'; return; }
    var eq; try { eq = await equipo(true); } catch (e) { return K.fail(e, '#/panel'); }
    var pros = eq.profesionales.filter(function (p) { return p.activo; }), svcs = eq.servicios.filter(function (s) { return s.activo; });
    if (!pros.length || !svcs.length) return K.fail('Primero cargá al menos un servicio en "Negocio".', '#/panel/negocio');
    var st = { pro: pros[0].id, svc: null, fecha: P.fecha || K.todayISO(), hora: null };
    var svcsOf = function () { var p = pros.filter(function (x) { return x.id === st.pro; })[0]; return svcs.filter(function (s) { return p.servicios.indexOf(s.id) !== -1; }); };
    st.svc = (svcsOf()[0] || svcs[0]).id;
    if (H !== location.hash) return; K.render('<div class="head"><a class="back" href="#/panel" aria-label="Volver">' + K.BACK + '</a><h1 class="h2" style="font-size:22px">Turno a mano</h1></div>' +
      '<form class="pad bottom" id="f" novalidate><p class="sub" style="font-size:14px">¿Te pidieron un turno por WhatsApp, por teléfono o en persona? Cargalo acá así nadie más reserva ese horario.</p>' +
      '<label class="field">Nombre del cliente<input type="text" id="nom" maxlength="80" autocomplete="off" required></label>' +
      '<label class="field">Teléfono con WhatsApp<input type="tel" id="tel" inputmode="tel" autocomplete="off" placeholder="Ej.: 11 2345 6789" required></label>' +
      ('contacts' in navigator && 'ContactsManager' in window ? '<button type="button" class="btn ghost sm" data-act="contacto">Elegir de mis contactos</button>' : '') +
      (pros.length > 1 ? '<label class="field">' + (esCancha() ? 'Cancha' : 'Profesional') + '<select id="pro">' + opts(pros.map(function (p) { return [p.id, p.nombre]; }), st.pro) + '</select></label>' : '') +
      '<label class="field">Servicio<select id="svc"></select></label>' +
      '<label class="field">Día<input type="date" id="fe" value="' + st.fecha + '"></label>' +
      '<div class="stack" style="gap:8px"><p class="label">Horarios libres</p><div id="hs" class="grid4"></div></div>' +
      '<label class="field">U otro horario<input type="time" id="hm" step="300"></label>' +
      '<label class="check"><input type="checkbox" id="fuera"><span>Fuera de horario (lo atiendo igual)</span></label>' +
      '<label class="field">Nota (opcional, sólo la ves vos)<input type="text" id="nota" maxlength="300"></label>' +
      '<p class="note err" id="er" role="alert" hidden></p><button type="submit" class="btn primary" id="go">Agendar turno</button></form>', {
      contacto: async function () { try { var r = await navigator.contacts.select(['name', 'tel'], { multiple: false }); if (r && r[0]) { if (r[0].name && r[0].name[0]) $('#nom').value = r[0].name[0]; if (r[0].tel && r[0].tel[0]) $('#tel').value = r[0].tel[0]; } } catch (e) { /* cancelado */ } }
    });
    var fillSvc = function () { $('#svc').innerHTML = opts(svcsOf().map(function (s) { return [s.id, s.nombre + ' · ' + s.duracion + ' min']; }), st.svc); st.svc = $('#svc').value; };
    var loadHs = async function () {
      var box = $('#hs'); st.hora = null; box.innerHTML = '<span class="small">Buscando…</span>';
      try {
        var hs = await rpc('horarios_disponibles', { p_slug: shop().slug, p_service_id: st.svc, p_professional_id: st.pro, p_fecha: st.fecha });
        box.innerHTML = hs.length ? hs.map(function (h) { return '<button type="button" class="slot" data-h="' + h + '" aria-pressed="false">' + K.hora(h) + '</button>'; }).join('') : '<span class="small" style="grid-column:1/-1">Sin horarios libres ese día (o tu negocio todavía no está activo). Usá "otro horario".</span>';
        $$('#hs .slot').forEach(function (b) { b.onclick = function () { st.hora = b.getAttribute('data-h'); $('#hm').value = ''; $$('#hs .slot').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); }); }; });
      } catch (e) { box.innerHTML = '<span class="small">' + esc(K.errMsg(e)) + '</span>'; }
    };
    fillSvc(); loadHs();
    if ($('#pro')) $('#pro').onchange = function () { st.pro = this.value; fillSvc(); loadHs(); };
    $('#svc').onchange = function () { st.svc = this.value; loadHs(); };
    $('#fe').onchange = function () { st.fecha = this.value || K.todayISO(); loadHs(); };
    $('#hm').oninput = function () { if (this.value) { st.hora = null; $$('#hs .slot').forEach(function (x) { x.setAttribute('aria-pressed', 'false'); }); } };
    $('#f').onsubmit = async function (ev) {
      ev.preventDefault();
      var er = $('#er'), b = $('#go'), nom = $('#nom').value.trim(), tel = normTel($('#tel').value);
      if (nom.length < 2) return err(er, K.ERR.NOMBRE_INVALIDO);
      if (tel.length < 10) return err(er, K.ERR.TELEFONO_INVALIDO);
      var inicio = st.hora || ($('#hm').value ? K.toTs(st.fecha, $('#hm').value) : null);
      if (!inicio) return err(er, 'Elegí un horario.');
      b.disabled = true; b.textContent = 'Agendando…';
      try {
        var r = await rpc('admin_crear_turno', { p_professional_id: st.pro, p_service_id: st.svc, p_inicio: inicio, p_nombre: nom, p_telefono: tel, p_nota: $('#nota').value.trim() || null, p_fuera_de_horario: $('#fuera').checked });
        var msg = 'Hola ' + r.nombre + ', te confirmo tu turno del ' + K.diaLargo(r.inicio).toLowerCase() + ' a las ' + K.hora(r.inicio) + ' en ' + shop().business_name + ' (' + r.servicio + ').\nPara cambiarlo o cancelarlo: ' + K.link(shop().slug, '/turno/' + r.token) + '\n¡Te esperamos!';
        P.fecha = K.isoOf(r.inicio);
        if (H !== location.hash) return; K.render('<div class="pad top bottom"><div class="note ok" role="status" style="font-weight:600">Turno agendado. Ese horario ya no aparece libre.</div>' +
          '<div class="card stack"><span class="small" style="font-weight:600">Mensaje de confirmación</span><p class="msg">' + esc(msg) + '</p></div>' +
          '<a class="btn wa" target="_blank" rel="noopener" href="' + esc(K.waLink(r.telefono, msg)) + '">Enviar confirmación por WhatsApp</a>' +
          '<p class="small">Se abre tu WhatsApp con el mensaje listo. El cliente recibe su enlace para cambiar o cancelar.</p>' +
          '<a class="btn ghost sm" href="#/panel/nuevo" data-act="otro">Agendar otro</a><a class="btn primary sm" href="#/panel">Volver a la agenda</a></div>' + nav('agenda'), { otro: function () { viewNuevo(); } });
      } catch (e) { b.disabled = false; b.textContent = 'Agendar turno'; err(er, e); }
    };
  }

  // ------------------------------------------------------------------
  // Bloquear y avisar
  // ------------------------------------------------------------------
  async function viewAvisar() {
    var H = location.hash;
    if (!(await guard()) || !owner()) { if (P.me) location.hash = '#/panel'; return; }
    var eq, tpls;
    try { eq = await equipo(); var t = await sb.from('message_templates').select('id,title,body').eq('active', true).order('sort_order'); if (t.error) throw t.error; tpls = t.data; } catch (e) { return K.fail(e, '#/panel'); }
    var hoy = K.todayISO();
    var A = { rango: 'hoy', opcion: 'elegir_otro', tpl: tpls[0] ? tpls[0].id : null, pro: '' };
    var pros = eq.profesionales.filter(function (p) { return p.activo; });
    if (H !== location.hash) return; K.render('<div class="head"><a class="back" href="#/panel" aria-label="Volver">' + K.BACK + '</a><h1 class="h2" style="font-size:22px">Bloquear y avisar</h1></div>' +
      '<div class="pad bottom" id="av"><section class="stack"><h2 class="h2" style="font-size:16px">1. ¿Qué querés bloquear?</h2>' +
      '<div class="stack" style="gap:8px">' + [['hoy', 'Desde ahora hasta el cierre', 'El resto del día de hoy'], ['horas', 'Un rango de horas', 'Un día, de tal hora a tal hora'], ['dias', 'Días completos o vacaciones', 'Desde un día hasta otro']].map(function (o) { return '<button type="button" class="opt" data-act="rango" data-v="' + o[0] + '" aria-pressed="' + (A.rango === o[0]) + '"><b>' + o[1] + '</b><span>' + o[2] + '</span></button>'; }).join('') + '</div>' +
      '<div id="rh" class="grid3" hidden><label class="field">Día<input type="date" id="hf" value="' + hoy + '"></label><label class="field">Desde<input type="time" id="hd" value="14:00"></label><label class="field">Hasta<input type="time" id="hh" value="20:00"></label></div>' +
      '<div id="rd" class="grid2" hidden><label class="field">Desde el<input type="date" id="d1" value="' + hoy + '"></label><label class="field">Hasta el<input type="date" id="d2" value="' + K.addDays(hoy, 6) + '"></label></div>' +
      (pros.length > 1 ? '<label class="field">¿De quién?<select id="pr"><option value="">Todo el negocio</option>' + opts(pros.map(function (p) { return [p.id, p.nombre]; }), '') + '</select></label>' : '') +
      '<label class="field">Motivo (opcional, sólo lo ves vos)<input type="text" id="mo" maxlength="200"></label></section>' +
      '<section class="stack"><h2 class="h2" style="font-size:16px">2. ¿Qué pasa con los clientes?</h2><div class="grid2">' +
      '<button type="button" class="opt" data-act="opc" data-v="elegir_otro" aria-pressed="true"><b>Que elijan otro horario</b><span>Reciben un enlace para elegir uno libre</span></button>' +
      '<button type="button" class="opt" data-act="opc" data-v="solo_avisar" aria-pressed="false"><b>Sólo avisar</b><span>Se cancela y reservan cuando quieran</span></button></div></section>' +
      '<section class="stack"><h2 class="h2" style="font-size:16px">3. Elegí el mensaje</h2><div class="chips" id="tp">' + tpls.map(function (t) { return '<button type="button" class="chip" data-act="tpl" data-id="' + t.id + '" aria-pressed="' + (A.tpl === t.id) + '">' + esc(t.title) + '</button>'; }).join('') + '<button type="button" class="chip" data-act="tpl" data-id="" aria-pressed="false">Escribir el mío</button></div>' +
      '<label class="field" id="cbox" hidden>Tu mensaje<textarea id="ct" maxlength="1000">Hola {nombre}, no voy a poder atenderte el {dia} a las {hora}. Disculpá. {enlace}</textarea><span class="hint">{nombre}, {dia}, {hora}, {servicio}, {profesional}, {negocio} y {enlace} se completan solos.</span></label></section>' +
      '<p class="note err" id="er" role="alert" hidden></p><button type="button" class="btn danger" data-act="ver" id="go">Ver los mensajes</button><p class="small center">Antes de enviar ves el mensaje de cada cliente.</p></div>' + nav('agenda'), {
      rango: function (t) { A.rango = t.getAttribute('data-v'); $$('[data-act=rango]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === t)); }); $('#rh').hidden = A.rango !== 'horas'; $('#rd').hidden = A.rango !== 'dias'; },
      opc: function (t) { A.opcion = t.getAttribute('data-v'); $$('[data-act=opc]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === t)); }); },
      tpl: function (t) { A.tpl = t.getAttribute('data-id') || null; $$('[data-act=tpl]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === t)); }); $('#cbox').hidden = !!A.tpl; },
      ver: function () { run(false); }
    });
    function range() {
      if (A.rango === 'hoy') return [new Date().toISOString(), K.toTs(K.addDays(hoy, 1), '00:00')];
      if (A.rango === 'horas') return [K.toTs($('#hf').value, $('#hd').value), K.toTs($('#hf').value, $('#hh').value)];
      return [K.toTs($('#d1').value, '00:00'), K.toTs(K.addDays($('#d2').value, 1), '00:00')];
    }
    async function run(confirmar) {
      var er = $('#er'), r = range(), pro = $('#pr') ? $('#pr').value || null : null, mo = $('#mo').value.trim() || null;
      if (!(new Date(r[1]) > new Date(r[0]))) return err(er, K.ERR.RANGO_INVALIDO);
      er.hidden = true;
      var args = { p_desde: r[0], p_hasta: r[1], p_opcion: A.opcion, p_plantilla_id: A.tpl, p_texto: A.tpl ? null : $('#ct').value, p_motivo: mo, p_confirmar: confirmar, p_professional_id: pro };
      try {
        var res = await rpc('admin_cancelar_y_avisar', args), af = res.afectados || [];
        if (!confirmar) {
          if (!af.length) {
            return K.sheet('<h2 class="h2">No hay turnos en ese rango</h2><p class="sub">Podés bloquearlo igual para que nadie reserve.</p><button type="button" class="btn danger" data-act="b">Bloquear</button><button type="button" class="btn ghost" data-act="close">Volver</button>', {
              b: async function (b, close) { b.disabled = true; try { await rpc('admin_bloquear', { p_desde: r[0], p_hasta: r[1], p_motivo: mo, p_cancelar_turnos: false, p_professional_id: pro }); close(); toast('Horario bloqueado.'); location.hash = '#/panel'; } catch (e) { b.disabled = false; toast(K.errMsg(e)); } }
            });
          }
          return K.sheet('<h2 class="h2">' + af.length + (af.length === 1 ? ' turno afectado' : ' turnos afectados') + '</h2>' + af.map(function (a) { return '<div class="card stack" style="gap:6px"><b>' + esc(a.nombre) + ' · ' + K.hora(a.inicio) + '</b><span class="small">' + esc(K.diaLargo(a.inicio)) + ' · ' + esc(a.servicio) + '</span><p class="msg">' + esc(a.mensaje) + '</p></div>'; }).join('') +
            '<button type="button" class="btn danger" data-act="c">Bloquear y avisar a ' + af.length + '</button><button type="button" class="btn ghost" data-act="close">Volver</button>', {
            c: async function (b, close) { b.disabled = true; close(); run(true); }
          });
        }
        var sent = 0;
        if (H !== location.hash) return; K.render('<div class="head"><a class="back" href="#/panel" aria-label="Volver">' + K.BACK + '</a><h1 class="h2" style="font-size:22px">Avisar a los clientes</h1></div><div class="pad bottom">' +
          '<div class="card" role="status"><b>Bloqueado.</b><p class="sub" style="font-size:14px">' + af.length + ' turnos suspendidos. ' + (A.opcion === 'elegir_otro' ? 'Cada uno recibe un enlace para elegir otro horario.' : 'Se los invita a reservar de nuevo.') + '</p></div><p style="font-weight:600;margin:0" id="pg"></p>' +
          af.map(function (a, n) { return '<article class="card stack"><div class="row-between"><span><b style="font-size:16px;display:block">' + esc(a.nombre) + '</b><span class="small">' + K.hora(a.inicio) + ' · ' + esc(a.servicio) + '</span></span><span class="badge ' + (a.tiene_push ? 'ok' : 'warn') + '" id="bd' + n + '">' + (a.tiene_push ? 'Notificación enviada' : 'Pendiente') + '</span></div><p class="msg">' + esc(a.mensaje) + '</p>' +
            (a.tiene_push ? '' : '<span class="small">No tiene notificaciones: mandalo por WhatsApp.</span>') + '<a class="btn ' + (a.tiene_push ? 'outline' : 'wa') + ' sm" data-act="wa" data-n="' + n + '" target="_blank" rel="noopener" href="' + esc(a.whatsapp_url) + '">' + (a.tiene_push ? 'Enviar también por WhatsApp' : 'Enviar por WhatsApp') + '</a></article>'; }).join('') +
          '<a class="btn dark" href="#/panel">Volver a la agenda</a></div>', {
          wa: function (t) { window.open(t.getAttribute('href'), '_blank', 'noopener'); var b = $('#bd' + t.getAttribute('data-n')); if (b.className.indexOf('warn') !== -1) { b.className = 'badge ok'; b.textContent = 'Enviado por WhatsApp'; sent++; } upd(); }
        });
        var upd = function () { $('#pg').textContent = (af.filter(function (a) { return a.tiene_push; }).length + sent) + ' de ' + af.length + ' avisados'; };
        upd();
      } catch (e) { err(er, e); }
    }
  }

  // ------------------------------------------------------------------
  // Mi negocio: enlace, QR, datos, fotos, equipo, servicios, horarios
  // ------------------------------------------------------------------
  function loadScript(src) { return new Promise(function (ok, ko) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = ko; document.head.appendChild(s); }); }
  async function resizeImage(file, W, H) {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('Elegí una imagen JPG, PNG o WebP.');
    var url = URL.createObjectURL(file), img = new Image();
    await new Promise(function (ok, ko) { img.onload = ok; img.onerror = function () { ko(new Error('No pudimos leer esa imagen.')); }; img.src = url; });
    var r = Math.max(W / img.width, H / img.height), w = img.width * r, h = img.height * r, c = document.createElement('canvas');
    c.width = W; c.height = H; c.getContext('2d').drawImage(img, (W - w) / 2, (H - h) / 2, w, h); URL.revokeObjectURL(url);
    for (var q = 0.85; q > 0.3; q -= 0.15) {
      var blob = await new Promise(function (ok) { c.toBlob(ok, 'image/webp', q); });
      if (!blob || blob.type !== 'image/webp') blob = await new Promise(function (ok) { c.toBlob(ok, 'image/jpeg', q); });
      if (blob.size < 1000000) return blob;
    }
    throw new Error('La imagen es demasiado grande.');
  }
  async function viewNegocio() {
    var H = location.hash;
    P.abonoT = 0; // siempre al día: cambia si se suman o se apagan profesionales
    if (!(await guard()) || !owner()) { if (P.me) location.hash = '#/panel'; return; }
    K.loading();
    var eq; try { await loadMe(true); eq = await equipo(true); } catch (e) { return K.fail(e, '#/panel'); }
    var s = shop(), url = K.link(s.slug), cover = K.photoUrl(s.cover_path), logo = K.photoUrl(s.logo_path);
    var SEC = (location.hash.split('/')[3] || '').split('?')[0];
    var nPro = eq.profesionales.filter(function (p) { return p.activo; }).length, nSvc = eq.servicios.filter(function (x) { return x.activo; }).length;
    var conHor = eq.profesionales.some(function (p) { return p.horarios.length; });
    var avOn = K.store.get(avisoClave('negocio')) === true && window.Notification && Notification.permission === 'granted';
    var IC = {
      pagina: '<path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>',
      diseno: '<circle cx="12" cy="12" r="9"/><circle cx="8" cy="10" r="1.3"/><circle cx="12" cy="7.5" r="1.3"/><circle cx="16" cy="10" r="1.3"/><path d="M12 21a3 3 0 0 1 0-6h2"/>',
      fotos: '<rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-8 8"/>',
      equipo: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>',
      servicios: '<path d="M4 6h16M4 12h16M4 18h10"/>',
      datos: '<path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/><circle cx="12" cy="12" r="3.5"/>',
      avisos: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15Z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
      abono: '<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18M7 15h4"/>',
      cuenta: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'
    };
    var tile = function (k, href, t, sub, warn) {
      return '<a class="tile' + (warn ? ' warn' : '') + '" href="' + href + '"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + IC[k] + '</svg><b>' + t + '</b><span>' + sub + '</span></a>';
    };
    var A = '#/panel/ajustes/';
    var secs = {
      pagina: ['Tu página y QR', '<section class="card stack"><b>Tu enlace para clientes</b><a href="' + esc(url) + '" target="_blank" rel="noopener" style="word-break:break-all;font-weight:600">' + esc(url) + '</a>' +
      '<div class="grid2"><button type="button" class="btn ghost sm" data-act="copiar">Copiar</button><button type="button" class="btn ghost sm" data-act="compartir">Compartir</button></div>' +
      '<div class="qr" id="qr"><span class="small">Generando QR…</span></div><button type="button" class="btn outline sm" data-act="qrpng">Descargar QR para imprimir</button>' +
      '<span class="small">Ponelo en la bio de Instagram, en WhatsApp Business y en el mostrador.</span></section>' +
      '<a class="card stack" href="#/panel/diseno" style="text-decoration:none;color:inherit"><div class="row-between"><div><b>Diseño de tu página</b><p class="small">Estilo ' + esc(ESTILO_INFO[s.theme || 'vibrante'][0]) + ' · elegí estilo y colores</p></div><span style="display:flex;gap:6px"><span class="sw-c" style="width:28px;height:28px;background:' + esc(s.color_primary || '#4B2FE0') + '"></span><span class="sw-c" style="width:28px;height:28px;background:' + esc(s.color_ink || '#FF7A59') + '"></span></span></div></a>'],
      fotos: ['Fotos', '<section class="stack"><div class="phcover" style="' + (cover ? 'background-image:url(&quot;' + esc(cover) + '&quot;)' : '') + '">' + (cover ? '' : 'Sin portada') + '<div class="phlogo" style="' + (logo ? 'background-image:url(&quot;' + esc(logo) + '&quot;);color:transparent' : '') + '">' + esc(K.initials(s.business_name)) + '</div></div>' +
      '<div class="grid2" style="margin-top:34px"><label class="btn ghost sm upl">Cambiar portada<input type="file" accept="image/png,image/jpeg,image/webp" id="upC"></label><label class="btn ghost sm upl">Cambiar foto<input type="file" accept="image/png,image/jpeg,image/webp" id="upL"></label></div>' +
      '<div class="grid2">' + (cover ? '<button type="button" class="btn link" style="color:var(--danger)" data-act="rmC">Quitar portada</button>' : '<span></span>') + (logo ? '<button type="button" class="btn link" style="color:var(--danger)" data-act="rmL">Quitar foto</button>' : '') + '</div>' +
      '<p class="small">La portada va arriba de tu página (ideal horizontal). La foto, en el cuadrado: tu logo o una foto tuya. La achicamos sola.</p></section>'],
      avisos: ['Avisos', avisoCard('negocio', 'Avisos de reservas en este celular', 'Recibí una notificación con cada reserva, cambio o cancelación.') || '<p class="note">Este navegador no permite notificaciones. En iPhone: Compartir → "Agregar a inicio" y abrí K-len desde ese ícono.</p>'],
      abono: ['Tu abono', abonoCard() || '<p class="small">Sin datos del abono.</p>'],
      cuenta: ['Cuenta', '<section class="card stack"><p class="small">Sesión: ' + esc(P.session ? P.session.user.email : '') + '</p><button type="button" class="btn ghost sm" data-act="salir">Cerrar sesión</button></section>' +
        '<button type="button" class="btn link" style="color:var(--danger)" data-act="borrar">Eliminar mi cuenta y mi negocio</button>' +
        '<p class="credito">K-len · Desarrollado por <b>RG Desarrollos</b></p>']
    };
    function accesoPro(p) {
      if (p.acceso === 'duenio') return '<p class="small acceso"><b>Entra con tu cuenta</b> · ves todo el negocio</p>';
      if (p.acceso === 'si') return '<div class="row-between acceso"><span class="small"><b>✓ Entra con su usuario</b><br>Ve sólo su agenda</span><button type="button" class="btn link sm" style="color:var(--danger)" data-act="quitaracc" data-p="' + p.id + '">Sacar acceso</button></div>';
      return '<div class="row-between acceso"><span class="small">' + (p.acceso === 'invitado' ? '<b>Invitación enviada</b><br>Todavía no entró' : '<b>Sin usuario propio</b><br>Invitalo para que vea su agenda') + '</span>' +
        '<button type="button" class="btn outline sm" data-act="invitar" data-p="' + p.id + '">' + (p.acceso === 'invitado' ? 'Reenviar' : 'Invitar') + '</button></div>';
    }
    var html = '';
    // Profesionales
    var cch = esCancha();
    secs.equipo = [cch ? 'Canchas y horarios' : 'Equipo y horarios', '<section class="stack"><p class="small">' + (cch ? 'Tocá los servicios para elegir qué se puede reservar en cada cancha.' : 'Tocá los servicios para habilitar o sacar lo que hace cada uno.') + '</p>' + eq.profesionales.map(function (p) {
      var hs = p.horarios.length ? DIAS.filter(function (d) { return p.horarios.some(function (h) { return h.dia === d[0]; }); }).map(function (d) { return d[1] + ' ' + p.horarios.filter(function (h) { return h.dia === d[0]; }).map(function (h) { return h.desde + '–' + h.hasta; }).join(' y '); }).join(' · ') : 'Sin horarios: no recibe reservas';
      return '<article class="card stack' + (p.activo ? '' : ' off') + '"><div class="row-between"><div><b style="font-size:16px;display:block">' + esc(p.nombre) + '</b><span class="small">' + (p.activo ? 'Recibe reservas' : 'En pausa') + '</span></div><span class="switch"><input type="checkbox" data-actpro="' + p.id + '"' + (p.activo ? ' checked' : '') + ' aria-label="Activo: ' + esc(p.nombre) + '"><span></span></span></div>' +
        '<div class="chips">' + eq.servicios.map(function (sv) { var on = p.servicios.indexOf(sv.id) !== -1; return '<button type="button" class="chip sm acc" data-act="ps" data-p="' + p.id + '" data-s="' + sv.id + '" aria-pressed="' + on + '">' + (on ? '✓ ' : '+ ') + esc(sv.nombre) + '</button>'; }).join('') + '</div>' +
        '<p class="small">' + esc(hs) + '</p><button type="button" class="btn ghost sm" data-act="horas" data-p="' + p.id + '">Horarios de atención</button>' + (cch ? '' : accesoPro(p)) + '</article>';
    }).join('') + '<button type="button" class="btn ghost sm" data-act="addpro">' + (cch ? '+ Agregar cancha' : '+ Agregar profesional') + '</button></section>'];
    // Servicios
    secs.servicios = ['Servicios', '<section class="stack">' + (eq.servicios.length ? eq.servicios.map(function (sv) {
      var who = eq.profesionales.filter(function (p) { return p.servicios.indexOf(sv.id) !== -1; }).map(function (p) { return p.nombre; });
      return '<div class="item' + (sv.activo ? '' : ' off') + '"><div class="top"><span class="who"><b>' + esc(sv.nombre) + '</b><span>' + sv.duracion + ' min · ' + money(sv.precio) + ' · ' + esc(who.join(', ') || 'nadie lo hace') + '</span></span><span class="switch"><input type="checkbox" data-actsvc="' + sv.id + '"' + (sv.activo ? ' checked' : '') + ' aria-label="Ofrecer ' + esc(sv.nombre) + '"><span></span></span></div><button type="button" class="mini" data-act="editsvc" data-s="' + sv.id + '">Editar</button></div>';
    }).join('') : '<p class="note warn">Todavía no cargaste servicios. Sin servicios no se puede reservar.</p>') + '<button type="button" class="btn ghost sm" data-act="addsvc">+ Agregar servicio</button></section>'];
    // Datos y reglas
    secs.datos = ['Datos y reglas', '<section class="stack"><form id="fd" class="stack" style="gap:12px" novalidate>' +
      '<label class="field">Nombre<input type="text" id="dn" maxlength="80" value="' + esc(s.business_name) + '"></label>' +
      '<label class="field">Rubro<select id="dr">' + rubroOpts(s.business_type) + '</select></label>' +
      '<label class="field">WhatsApp<input type="tel" id="dw" inputmode="tel" value="' + esc(s.whatsapp_phone || '') + '"></label>' +
      '<label class="field">Dirección (opcional)<input type="text" id="da" maxlength="200" value="' + esc(s.address || '') + '"></label>' +
      '<label class="field">Descripción corta (opcional)<textarea id="dd" maxlength="500">' + esc(s.about || '') + '</textarea></label>' +
      '<label class="field">Instagram (opcional)<input type="text" id="di" maxlength="60" placeholder="@tunegocio" value="' + esc(s.instagram || '') + '"></label>' +
      '<label class="field">Alias o CVU para transferencias (opcional)<input type="text" id="dal" autocapitalize="none" autocomplete="off" placeholder="tu.alias.mp" value="' + esc(s.transfer_alias || '') + '"><span class="hint">Tus clientes lo copian con un botón y lo pegan en Mercado Pago o en su banco. Sin comisión.</span></label>' +
      '<label class="field">Link de pago para señas (opcional)<input type="url" id="ds" placeholder="https://mpago.la/..." value="' + esc(s.deposit_link || '') + '"><span class="hint">Por ejemplo tu link de Mercado Pago. K-len no cobra ni guarda tarjetas.</span></label>' +
      '<label class="field">¿Con cuántos días de anticipación pueden reservar?<input type="number" id="dmax" min="1" max="90" value="' + (s.max_booking_days_ahead || 5) + '"></label>' +
      '<label class="field">Pueden cancelar o cambiar hasta (horas antes)<input type="number" id="dcan" min="0" max="72" value="' + Math.round((s.min_cancel_notice_minutes || 0) / 60) + '"></label>' +
      '<label class="row-between"><span><b style="font-size:15px;display:block">Recibir reservas online</b><span class="small">Si lo apagás, tu página se ve pero nadie puede sacar turno.</span></span><span class="switch"><input type="checkbox" id="donl"' + (s.booking_enabled !== false ? ' checked' : '') + '><span></span></span></label>' +
      '<label class="row-between"><span><b style="font-size:15px;display:block">Confirmar las reservas solas</b><span class="small">Si lo apagás, cada reserva te queda "pendiente" hasta que la confirmes.</span></span><span class="switch"><input type="checkbox" id="dauto"' + (s.auto_confirm ? ' checked' : '') + '><span></span></span></label>' +
      '<label class="row-between"><span><b style="font-size:15px;display:block">Lista de espera automática</b><span class="small">Si alguien cancela, se ofrece el horario a quien quería venir antes.</span></span><span class="switch"><input type="checkbox" id="dlis"' + (s.offers_mode !== 'off' ? ' checked' : '') + '><span></span></span></label>' +
      '<p class="note err" id="der" hidden></p><button type="submit" class="btn primary sm">Guardar datos</button></form></section>'];

    if (SEC && secs[SEC]) {
      html = '<div class="head"><a class="back" href="#/panel/negocio" aria-label="Volver a Ajustes">' + K.BACK + '</a><h1 class="h2" style="font-size:22px">' + secs[SEC][0] + '</h1></div>' +
        '<div class="pad sec-body" style="padding-top:8px;padding-bottom:16px;gap:16px">' + secs[SEC][1] + '</div>' + nav('negocio');
    } else {
      var ab = P.abono;
      html = '<header class="adm-head"><span class="small">' + esc(s.business_name) + '</span><h1 style="margin:0;font-size:24px">Ajustes</h1></header>' +
        '<div class="pad" style="padding-top:16px;padding-bottom:16px;gap:14px">' + banner(true) +
        '<div class="tiles">' +
        tile('pagina', A + 'pagina', 'Tu página y QR', '/' + esc(s.slug)) +
        tile('diseno', '#/panel/diseno', 'Diseño', 'Estilo ' + esc(ESTILO_INFO[s.theme || 'vibrante'][0])) +
        tile('fotos', A + 'fotos', 'Fotos', (cover ? 'Con portada' : 'Sin portada') + ' · ' + (logo ? 'con logo' : 'sin logo')) +
        tile('equipo', A + 'equipo', esCancha() ? 'Canchas y horarios' : 'Equipo y horarios', nPro + (esCancha() ? (nPro === 1 ? ' cancha' : ' canchas') : (nPro === 1 ? ' profesional' : ' profesionales')) + (conHor ? '' : ' · faltan horarios'), !conHor) +
        tile('servicios', A + 'servicios', 'Servicios', nSvc ? nSvc + (nSvc === 1 ? ' activo' : ' activos') : 'Cargá tus servicios', !nSvc) +
        tile('datos', A + 'datos', 'Datos y reglas', 'WhatsApp, dirección, reservas') +
        tile('avisos', A + 'avisos', 'Avisos', avOn ? 'Activados' : 'Apagados') +
        tile('abono', A + 'abono', 'Abono', ab ? (ab.vence ? 'Hasta ' + esc(String(ab.vence).split('-').reverse().join('/')) : (ab.estado === 'active' ? 'Permanente' : 'Primer mes gratis')) : 'Ver') +
        tile('cuenta', A + 'cuenta', 'Cuenta', esc(P.session ? P.session.user.email : '')) +
        '</div></div>' + nav('negocio');
    }
    var proBy = function (id) { return eq.profesionales.filter(function (p) { return p.id === id; })[0]; };
    var svcBy = function (id) { return eq.servicios.filter(function (x) { return x.id === id; })[0]; };
    if (H !== location.hash) return; K.render(html, {
      copiar: async function () { try { await navigator.clipboard.writeText(url); toast('Enlace copiado.'); } catch (e) { toast(url); } },
      compartir: async function () { if (navigator.share) { try { await navigator.share({ title: s.business_name, text: 'Reservá tu turno en ' + s.business_name, url: url }); } catch (e) { /* cancelado */ } } else { try { await navigator.clipboard.writeText(url); toast('Enlace copiado.'); } catch (e) { toast(url); } } },
      qrpng: function () {
        var svg = $('#qr svg'); if (!svg) return;
        var img = new Image(), c = document.createElement('canvas'); c.width = c.height = 1024;
        img.onload = function () { var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 1024, 1024); g.drawImage(img, 0, 0, 1024, 1024); var a = document.createElement('a'); a.href = c.toDataURL('image/png'); a.download = 'qr-' + s.slug + '.png'; a.click(); };
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
      },
      push: async function (t) { t.disabled = true; try { var sub = await K.pushSubscribe(); await rpc('admin_registrar_push', { p_endpoint: sub.endpoint, p_p256dh: sub.p256dh, p_auth: sub.auth }); toast('Listo: te avisamos cada reserva en este celular.'); } catch (e) { toast(K.errMsg(e)); } t.disabled = false; },
      rmC: function () { fotos(null, 'cover'); }, rmL: function () { fotos(null, 'logo'); },
      ps: async function (t) {
        var p = proBy(t.getAttribute('data-p')), sid = t.getAttribute('data-s'), on = p.servicios.indexOf(sid) !== -1;
        var list = on ? p.servicios.filter(function (x) { return x !== sid; }) : p.servicios.concat([sid]);
        if (!list.length) return toast(p.nombre + ' tiene que hacer al menos un servicio.');
        try { await rpc('admin_profesional_servicios', { p_professional_id: p.id, p_service_ids: list }); toast(on ? p.nombre + ' ya no ofrece ' + svcBy(sid).nombre + '.' : p.nombre + ' ahora ofrece ' + svcBy(sid).nombre + '.'); viewNegocio(); } catch (e) { toast(K.errMsg(e)); }
      },
      horas: function (t) { sheetHoras(proBy(t.getAttribute('data-p'))); },
      addpro: function () { sheetAddPro(eq); },
      invitar: async function (t) {
        var p = proBy(t.getAttribute('data-p')); t.disabled = true;
        try {
          var r = await rpc('invitar_profesional', { p_professional_id: p.id });
          var url = (C.APP_URL || location.origin) + '/#/unirme/' + encodeURIComponent(r.token);
          var txt = 'Hola ' + p.nombre + ', te invito a ver tu agenda de ' + s.business_name + ' en K-len. Entrá acá y creá tu contraseña: ' + url;
          K.sheet('<h2 class="h2">Invitar a ' + esc(p.nombre) + '</h2><p class="sub">Mandale este enlace. Sirve una sola vez y vence en 7 días. Con su usuario ve <b>sólo su agenda</b>: no ve la caja ni puede cambiar precios.</p>' +
            '<a class="btn primary" style="background:#25D366;border-color:#25D366" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(txt) + '">Mandar por WhatsApp</a>' +
            '<button type="button" class="btn ghost sm" data-act="copiar">Copiar enlace</button>', {
            copiar: async function () { try { await navigator.clipboard.writeText(url); toast('Enlace copiado.'); } catch (e) { toast(url); } }
          });
          P.equipo = null; viewNegocio();
        } catch (e) { toast(K.errMsg(e)); }
        t.disabled = false;
      },
      quitaracc: function (t) {
        var p = proBy(t.getAttribute('data-p'));
        K.sheet('<h2 class="h2">Sacarle el acceso a ' + esc(p.nombre) + '</h2><p class="sub">Ya no va a poder entrar al panel. Sigue en tu equipo y sus turnos quedan como están.</p><button type="button" class="btn primary" style="background:var(--danger);border-color:var(--danger)" data-act="ok">Sacar acceso</button><button type="button" class="btn ghost sm" data-act="no">Cancelar</button>', {
          ok: async function (b, close) { b.disabled = true; try { await rpc('quitar_acceso_profesional', { p_professional_id: p.id }); close(); toast(p.nombre + ' ya no entra al panel.'); P.equipo = null; viewNegocio(); } catch (e) { b.disabled = false; toast(K.errMsg(e)); } },
          no: function (b, close) { close(); }
        });
      },
      addsvc: function () { sheetSvc(eq, null); },
      editsvc: function (t) { sheetSvc(eq, svcBy(t.getAttribute('data-s'))); },
      salir: async function () { await sb.auth.signOut(); K.store.del('inicio'); P.me = null; P.abono = null; P.equipo = null; location.hash = '#/entrar'; },
      borrar: function () { sheetBorrar(s); }
    });
    // QR
    if ($('#qr')) (async function () { try { if (!window.qrcode) await loadScript('https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js'); var q = window.qrcode(0, 'M'); q.addData(url); q.make(); $('#qr').innerHTML = q.createSvgTag(6, 2); } catch (e) { $('#qr').innerHTML = '<span class="small">No se pudo generar el QR. Probá recargar.</span>'; } })();
    bindAvisos();
    $$('[data-actpro]').forEach(function (i) { i.onchange = async function () { try { await rpc('admin_activar_profesional', { p_professional_id: i.getAttribute('data-actpro'), p_activo: i.checked }); viewNegocio(); } catch (e) { i.checked = !i.checked; toast(K.errMsg(e)); } }; });
    $$('[data-actsvc]').forEach(function (i) { i.onchange = async function () { try { await rpc('admin_activar_servicio', { p_service_id: i.getAttribute('data-actsvc'), p_activo: i.checked }); toast(i.checked ? 'El servicio vuelve a aparecer.' : 'Servicio en pausa: los clientes no lo ven.'); viewNegocio(); } catch (e) { i.checked = !i.checked; toast(K.errMsg(e)); } }; });
    async function fotos(file, kind) {
      try {
        var cur = { logo: s.logo_path, cover: s.cover_path }, old = cur[kind];
        if (file) {
          toast('Subiendo…');
          var blob = await resizeImage(file, kind === 'cover' ? 1200 : 400, kind === 'cover' ? 500 : 400);
          var path = s.id + '/' + kind + '-' + Date.now() + (blob.type === 'image/webp' ? '.webp' : '.jpg');
          var up = await sb.storage.from(C.BUCKET || 'negocios').upload(path, blob, { contentType: blob.type, upsert: false });
          if (up.error) throw up.error;
          cur[kind] = path;
        } else cur[kind] = null;
        await rpc('admin_fotos', { p_logo_path: cur.logo, p_portada_path: cur.cover });
        if (old) sb.storage.from(C.BUCKET || 'negocios').remove([old]).catch(function () { /* queda huérfano */ });
        toast(file ? 'Foto actualizada. Ya se ve en tu página.' : 'Foto quitada.'); viewNegocio();
      } catch (e) { toast(e.message && /^(Elegí|No pudimos|La imagen)/.test(e.message) ? e.message : K.errMsg(e)); }
    }
    if ($('#upC')) $('#upC').onchange = function () { var f = this.files[0]; this.value = ''; if (f) fotos(f, 'cover'); };
    if ($('#upL')) $('#upL').onchange = function () { var f = this.files[0]; this.value = ''; if (f) fotos(f, 'logo'); };
    if ($('#fd')) $('#fd').onsubmit = async function (ev) {
      ev.preventDefault();
      var er = $('#der'), dep = $('#ds').value.trim(), ali = $('#dal').value.replace(/\s/g, '');
      if (ali && !/^([A-Za-z0-9.-]{6,20}|[0-9]{22})$/.test(ali)) return err(er, K.ERR.ALIAS_INVALIDO);
      if ($('#dn').value.trim().length < 2) return err(er, 'Escribí el nombre del negocio.');
      if (dep && !/^https:\/\/\S+$/.test(dep)) return err(er, 'El link de pago tiene que empezar con https://');
      var maxd = Math.min(Math.max(parseInt($('#dmax').value, 10) || 5, 1), 90), can = Math.min(Math.max(parseInt($('#dcan').value, 10) || 0, 0), 72);
      var r = await sb.from('shops').update({
        business_name: $('#dn').value.trim(), business_type: $('#dr').value, whatsapp_phone: normTel($('#dw').value) || null,
        address: $('#da').value.trim() || null, about: $('#dd').value.trim() || null, instagram: $('#di').value.trim().replace(/^@/, '') || null,
        deposit_link: dep || null, transfer_alias: ali || null, max_booking_days_ahead: maxd,
        min_cancel_notice_minutes: can * 60, min_reschedule_notice_minutes: can * 60,
        booking_enabled: $('#donl').checked, auto_confirm: $('#dauto').checked, offers_mode: $('#dlis').checked ? 'auto' : 'off'
      }).eq('id', s.id);
      if (r.error) return err(er, r.error);
      er.hidden = true; toast('Datos guardados.'); viewNegocio();
    };
  }
  function sheetBorrar(s) {
    K.sheet('<h2 class="h2">Eliminar tu cuenta</h2><p class="sub">Se borran para siempre tu negocio <b>' + esc(s.business_name) + '</b>, sus turnos, clientes, caja, equipo, servicios y fotos, y tu usuario. No se puede deshacer.</p>' +
      '<label class="field">Para confirmar, escribí ELIMINAR<input type="text" id="cf" autocapitalize="characters" autocomplete="off"></label><p class="note err" id="ce" hidden></p>' +
      '<button type="button" class="btn danger" data-act="ok">Eliminar definitivamente</button><button type="button" class="btn ghost" data-act="close">Cancelar</button>', {
      ok: async function (b, close, bg) {
        if (bg.querySelector('#cf').value.trim().toUpperCase() !== 'ELIMINAR') return err(bg.querySelector('#ce'), 'Escribí ELIMINAR para confirmar.');
        b.disabled = true; b.textContent = 'Eliminando…';
        try {
          var st = sb.storage.from(C.BUCKET || 'negocios'), l = await st.list(s.id);
          if (l.data && l.data.length) await st.remove(l.data.map(function (f) { return s.id + '/' + f.name; }));
        } catch (e) { /* las fotos se limpian igual desde Supabase */ }
        try { await rpc('eliminar_mi_cuenta', { p_confirmacion: 'ELIMINAR' }); await sb.auth.signOut(); K.store.del('inicio'); P.me = null; P.abono = null; P.equipo = null; close(); toast('Tu cuenta y tu negocio fueron eliminados.'); location.hash = '#/'; }
        catch (e) { b.disabled = false; b.textContent = 'Eliminar definitivamente'; err(bg.querySelector('#ce'), e); }
      }
    });
  }
  function sheetHoras(p) {
    var by = {}; p.horarios.forEach(function (h) { (by[h.dia] = by[h.dia] || []).push(h); });
    var row = function (d) {
      var hs = by[d[0]] || [], on = hs.length > 0, a = hs[0] || { desde: '09:00', hasta: '13:00' }, b = hs[1];
      return '<div class="hours-row"><label class="check" style="font-weight:600;color:var(--ink)"><input type="checkbox" data-on="' + d[0] + '"' + (on ? ' checked' : '') + '>' + d[1] + '</label><div class="times" data-t="' + d[0] + '"' + (on ? '' : ' hidden') + '>' +
        '<input type="time" data-a1="' + d[0] + '" value="' + a.desde + '" aria-label="' + d[1] + ' desde"> a <input type="time" data-a2="' + d[0] + '" value="' + a.hasta + '" aria-label="' + d[1] + ' hasta">' +
        '<span data-b="' + d[0] + '"' + (b ? '' : ' hidden') + '> y <input type="time" data-b1="' + d[0] + '" value="' + (b ? b.desde : '14:00') + '" aria-label="' + d[1] + ' desde (tarde)"> a <input type="time" data-b2="' + d[0] + '" value="' + (b ? b.hasta : '20:00') + '" aria-label="' + d[1] + ' hasta (tarde)"></span>' +
        '<button type="button" class="mini" data-act="corte" data-d="' + d[0] + '">' + (b ? 'Sin corte' : '+ Corte') + '</button></div></div>';
    };
    var sh = K.sheet('<h2 class="h2">Horarios de ' + esc(p.nombre) + '</h2><p class="small">Marcá los días que atiende. "+ Corte" agrega una segunda franja (por ejemplo, si cerrás al mediodía).</p>' + DIAS.map(row).join('') +
      '<button type="button" class="btn ghost sm" data-act="copiar">Copiar el lunes a todos los días marcados</button><p class="note err" id="he" hidden></p><button type="button" class="btn primary" data-act="ok">Guardar horarios</button><button type="button" class="btn ghost" data-act="close">Cancelar</button>', {
      corte: function (b, close, bg) { var d = b.getAttribute('data-d'), sp = bg.querySelector('[data-b="' + d + '"]'); sp.hidden = !sp.hidden; b.textContent = sp.hidden ? '+ Corte' : 'Sin corte'; },
      copiar: function (b, close, bg) {
        var g = function (k) { return bg.querySelector('[data-' + k + '="1"]').value; }, bOn = !bg.querySelector('[data-b="1"]').hidden;
        DIAS.forEach(function (d) { if (d[0] === 1 || !bg.querySelector('[data-on="' + d[0] + '"]').checked) return; ['a1', 'a2', 'b1', 'b2'].forEach(function (k) { bg.querySelector('[data-' + k + '="' + d[0] + '"]').value = g(k); }); bg.querySelector('[data-b="' + d[0] + '"]').hidden = !bOn; bg.querySelector('[data-act=corte][data-d="' + d[0] + '"]').textContent = bOn ? 'Sin corte' : '+ Corte'; });
      },
      ok: async function (b, close, bg) {
        var out = [];
        DIAS.forEach(function (d) {
          if (!bg.querySelector('[data-on="' + d[0] + '"]').checked) return;
          out.push({ dia: d[0], desde: bg.querySelector('[data-a1="' + d[0] + '"]').value, hasta: bg.querySelector('[data-a2="' + d[0] + '"]').value });
          if (!bg.querySelector('[data-b="' + d[0] + '"]').hidden) out.push({ dia: d[0], desde: bg.querySelector('[data-b1="' + d[0] + '"]').value, hasta: bg.querySelector('[data-b2="' + d[0] + '"]').value });
        });
        b.disabled = true;
        try { await rpc('admin_guardar_horarios', { p_professional_id: p.id, p_horarios: out }); close(); toast('Horarios guardados.'); viewNegocio(); }
        catch (e) { b.disabled = false; err(bg.querySelector('#he'), e); }
      }
    });
    $$('[data-on]', sh.el).forEach(function (c) { c.onchange = function () { sh.el.querySelector('[data-t="' + c.getAttribute('data-on') + '"]').hidden = !c.checked; }; });
  }
  function sheetAddPro(eq) {
    var sel = eq.servicios.map(function (s) { return s.id; });
    var chips = function () { return eq.servicios.map(function (s) { return '<button type="button" class="chip sm acc" data-act="s" data-s="' + s.id + '" aria-pressed="' + (sel.indexOf(s.id) !== -1) + '">' + esc(s.nombre) + '</button>'; }).join(''); };
    K.sheet('<h2 class="h2">' + (esCancha() ? 'Agregar cancha' : 'Agregar profesional') + '</h2><label class="field">Nombre<input type="text" id="pn" maxlength="60"></label><p class="label">¿Qué servicios hace?</p><div class="chips" id="pc">' + (eq.servicios.length ? chips() : '<span class="small">Primero cargá servicios.</span>') + '</div><p class="note err" id="pe" hidden></p>' +
      '<button type="button" class="btn primary" data-act="ok">Agregar</button><button type="button" class="btn ghost" data-act="close">Cancelar</button><p class="small">Después cargale sus horarios de atención.</p>', {
      s: function (b, close, bg) { var id = b.getAttribute('data-s'); sel = sel.indexOf(id) !== -1 ? sel.filter(function (x) { return x !== id; }) : sel.concat([id]); bg.querySelector('#pc').innerHTML = chips(); },
      ok: async function (b, close, bg) {
        var n = bg.querySelector('#pn').value.trim();
        if (!n) return err(bg.querySelector('#pe'), 'Escribí el nombre.');
        if (!sel.length) return err(bg.querySelector('#pe'), K.ERR.ELEGI_AL_MENOS_UN_SERVICIO);
        b.disabled = true;
        try { await rpc('admin_crear_profesional', { p_nombre: n, p_service_ids: sel }); close(); toast(n + ' ya aparece para que lo elijan. Cargale los horarios.'); viewNegocio(); }
        catch (e) { b.disabled = false; err(bg.querySelector('#pe'), e); }
      }
    });
  }
  function sheetSvc(eq, sv) {
    var pros = eq.profesionales.filter(function (p) { return p.activo; }).map(function (p) { return p.id; }), sel = pros.slice();
    var chips = function () { return eq.profesionales.map(function (p) { return '<button type="button" class="chip sm acc" data-act="p" data-p="' + p.id + '" aria-pressed="' + (sel.indexOf(p.id) !== -1) + '">' + esc(p.nombre) + '</button>'; }).join(''); };
    var durs = [10, 15, 20, 30, 40, 45, 50, 60, 75, 90, 105, 120, 150, 180, 240, 300, 360, 480];
    if (sv && durs.indexOf(sv.duracion) === -1) durs.push(sv.duracion);
    K.sheet('<h2 class="h2">' + (sv ? 'Editar servicio' : 'Agregar servicio') + '</h2><label class="field">Nombre<input type="text" id="sn" maxlength="80" value="' + esc(sv ? sv.nombre : '') + '"></label>' +
      '<div class="grid2"><label class="field">Duración<select id="sd">' + opts(durs.sort(function (a, b) { return a - b; }).map(function (d) { return [d, d < 60 || d % 60 ? (d >= 60 ? Math.floor(d / 60) + ' h ' + d % 60 + ' min' : d + ' min') : d / 60 + (d === 60 ? ' hora' : ' horas')]; }), sv ? sv.duracion : 30) + '</select></label>' +
      '<label class="field">Precio<input type="text" inputmode="numeric" id="sp" value="' + (sv ? Math.round(sv.precio) : '') + '" placeholder="$"></label></div>' +
      (sv ? '<label class="field">Seña (opcional)<input type="text" inputmode="numeric" id="ss" placeholder="Sin seña"></label><label class="field">Descripción (opcional)<input type="text" id="sx" maxlength="500"></label>' : '<p class="label">¿Quién lo hace?</p><div class="chips" id="sc">' + chips() + '</div>') +
      '<p class="note err" id="se" hidden></p><button type="button" class="btn primary" data-act="ok">' + (sv ? 'Guardar' : 'Agregar') + '</button><button type="button" class="btn ghost" data-act="close">Cancelar</button>', {
      p: function (b, close, bg) { var id = b.getAttribute('data-p'); sel = sel.indexOf(id) !== -1 ? sel.filter(function (x) { return x !== id; }) : sel.concat([id]); bg.querySelector('#sc').innerHTML = chips(); },
      ok: async function (b, close, bg) {
        var n = bg.querySelector('#sn').value.trim(), d = +bg.querySelector('#sd').value, pr = +String(bg.querySelector('#sp').value).replace(/\D/g, '') || 0, e = bg.querySelector('#se');
        if (!n) return err(e, 'Escribí el nombre del servicio.');
        b.disabled = true;
        try {
          if (sv) {
            var sena = +String(bg.querySelector('#ss').value).replace(/\D/g, '') || null, ds = bg.querySelector('#sx').value.trim() || null;
            var r = await sb.from('services').update({ name: n, duration_minutes: d, price: pr, deposit_amount: sena, description: ds, updated_at: new Date().toISOString() }).eq('id', sv.id);
            if (r.error) throw r.error;
          } else {
            if (!sel.length) throw new Error('ELEGI_AL_MENOS_UN_PROFESIONAL');
            await rpc('admin_crear_servicio', { p_nombre: n, p_duracion: d, p_precio: pr, p_professional_ids: sel });
          }
          close(); toast(sv ? 'Servicio guardado.' : n + ' ya aparece en tu página.'); viewNegocio();
        } catch (x) { b.disabled = false; err(e, x); }
      }
    });
    if (sv) sb.from('services').select('deposit_amount,description').eq('id', sv.id).single().then(function (r) { if (r.data) { var bg = document.querySelector('.sheet'); if (!bg) return; if (r.data.deposit_amount) bg.querySelector('#ss').value = Math.round(r.data.deposit_amount); if (r.data.description) bg.querySelector('#sx').value = r.data.description; } });
  }

  // ------------------------------------------------------------------
  // Diseño de la página del negocio: estilo y colores, con vista previa
  // ------------------------------------------------------------------
  var ESTILO_INFO = {
    vibrante: ['Vibrante', 'Colorido y moderno, con tarjetas.'],
    fresco: ['Fresco', 'Blanco y aireado, todo redondeado. Ideal spa, salud, uñas.'],
    nocturno: ['Nocturno', 'Fondo oscuro, premium. Ideal barberías y tatuajes.'],
    clasico: ['Clásico', 'Franja tipo poste de barbería y letras fuertes.']
  };
  var MODELOS = [
    ['Rosa chicle', 'vibrante', '#D63A78', '#FFD1E0'],
    ['Rosa y negro', 'nocturno', '#F06292', '#FFC2D6'],
    ['Rojo pasión', 'vibrante', '#C62828', '#FFB547'],
    ['Poste de barbería', 'clasico', '#B8232F', '#1D3FA8'],
    ['Azul profundo', 'vibrante', '#1D3FA8', '#FF7A59'],
    ['Negro y dorado', 'nocturno', '#D4AF37', '#F4F1EA'],
    ['Blanco minimal', 'fresco', '#1A1530', '#E4E1EC'],
    ['Gris urbano', 'clasico', '#4B5563', '#F5B301'],
    ['Celeste cielo', 'fresco', '#0284C7', '#BAE6FD'],
    ['Albiceleste', 'fresco', '#3B8FD0', '#F5C518']
  ];
  var PRIM = ['#4B2FE0', '#1D3FA8', '#0E7C6E', '#B0175A', '#C2410C', '#7A5C3E', '#1A1530'];
  var SEG = ['#FF7A59', '#F07035', '#FFB547', '#C8F169', '#9FE3D2', '#FFC2D6', '#FFFFFF'];
  async function viewDiseno() {
    var H = location.hash;
    if (!(await guard()) || !owner()) { if (P.me) location.hash = '#/panel'; return; }
    try { await loadMe(true); } catch (e) { return K.fail(e, '#/panel/negocio'); }
    if (H !== location.hash) return;
    var s = shop(), D = { e: s.theme || 'vibrante', p: s.color_primary || '#4B2FE0', q: s.color_ink || '#FF7A59' };
    var cover = K.photoUrl(s.cover_path), logo = K.photoUrl(s.logo_path);
    var mini = function (e) {
      return '<span class="mini-prev preview" data-estilo="' + e + '" data-mini="' + e + '"><span class="bizhead" style="padding:8px 10px;gap:0;flex-direction:row;align-items:center;border-radius:0"><span class="ini" style="width:22px;height:22px;font-size:9px;border-radius:7px">' + esc(K.initials(s.business_name)) + '</span></span><span class="stripes" style="height:6px"></span><span style="padding:6px 10px;display:flex;gap:6px"><span class="svc" style="padding:6px;height:16px;border-width:1px"></span><span class="btn cta" style="min-height:16px;width:40px;padding:0"></span></span></span>';
    };
    var sw = function (list, cur, k) { return list.map(function (c) { return '<button type="button" class="sw-c" data-act="col" data-k="' + k + '" data-c="' + c + '" aria-pressed="' + (c.toLowerCase() === cur.toLowerCase()) + '" aria-label="Color ' + c + '" style="background:' + c + '"></button>'; }).join(''); };
    K.render('<div class="head"><a class="back" href="#/panel/negocio" aria-label="Volver">' + K.BACK + '</a><h1 class="h2" style="font-size:22px">Diseño de tu página</h1></div><div class="pad bottom" style="gap:18px">' +
      '<p class="small">Elegí cómo ven tus clientes tu página de reservas. El logo de K-len no cambia: esto es sólo tu página.</p>' +
      '<section class="stack"><h2 class="h2" style="font-size:16px">Modelos listos</h2><p class="small">Tocá uno y listo. Después podés retocar los colores.</p><div class="estilos">' + MODELOS.map(function (m, i) { return '<button type="button" class="estilo" data-act="mod" data-i="' + i + '" aria-pressed="' + (D.e === m[1] && D.p.toLowerCase() === m[2].toLowerCase() && D.q.toLowerCase() === m[3].toLowerCase()) + '">' + mini(m[1]).replace('data-mini="' + m[1] + '"', 'data-modelo="' + i + '"') + '<b style="font-size:14px">' + esc(m[0]) + '</b></button>'; }).join('') + '</div></section>' +
      '<section class="stack"><h2 class="h2" style="font-size:16px">Estilo</h2><div class="estilos">' + K.ESTILOS.map(function (e) { return '<button type="button" class="estilo" data-act="est" data-e="' + e + '" aria-pressed="' + (D.e === e) + '">' + mini(e) + '<b style="font-size:15px">' + ESTILO_INFO[e][0] + '</b><span class="small">' + ESTILO_INFO[e][1] + '</span></button>'; }).join('') + '</div></section>' +
      '<section class="stack"><h2 class="h2" style="font-size:16px">Color principal</h2><div class="swatches" id="sp">' + sw(PRIM, D.p, 'p') + '</div><label class="field" style="font-weight:500">Otro color<input type="color" id="cp" value="' + esc(D.p) + '" style="padding:4px;height:46px"></label></section>' +
      '<section class="stack"><h2 class="h2" style="font-size:16px">Color de detalle</h2><div class="swatches" id="sq">' + sw(SEG, D.q, 'q') + '</div><label class="field" style="font-weight:500">Otro color<input type="color" id="cq" value="' + esc(D.q) + '" style="padding:4px;height:46px"></label></section>' +
      '<section class="stack"><h2 class="h2" style="font-size:16px">Así la ven tus clientes</h2><div class="preview" id="pv">' +
        '<header class="bizhead' + (cover ? ' has-cover' : '') + '"' + (cover ? ' style="background-image:linear-gradient(rgba(10,8,25,.15),rgba(10,8,25,.72)),url(&quot;' + esc(cover) + '&quot;);min-height:150px"' : '') + '><div style="display:flex;align-items:center;gap:12px"><div class="ini sm"' + (logo ? ' style="background-image:url(&quot;' + esc(logo) + '&quot;);color:transparent"' : '') + '>' + esc(K.initials(s.business_name)) + '</div><div><h1 style="margin:0;font-size:19px">' + esc(s.business_name) + '</h1><p style="margin:2px 0 0;font-size:13px;opacity:.9">' + esc(K.RUBROS[s.business_type] || '') + '</p></div></div></header><div class="stripes"></div>' +
        '<div class="pad" style="padding:14px 16px 16px;gap:10px"><h2 class="h1" style="font-size:20px">¿Qué te querés hacer?</h2><div class="chips"><span class="chip" aria-pressed="true" style="display:inline-flex;align-items:center">Cualquiera</span><span class="chip" style="display:inline-flex;align-items:center">Otro</span></div>' +
        '<div class="svc"><span><span class="n">Servicio de ejemplo</span><span class="d">30 min</span></span><span class="p">$ 10.000</span></div>' +
        '<div class="grid4"><span class="slot" style="display:flex;align-items:center;justify-content:center">10:00</span><span class="slot" aria-pressed="true" style="display:flex;align-items:center;justify-content:center">10:30</span><span class="slot" style="display:flex;align-items:center;justify-content:center">11:00</span><span class="slot" style="display:flex;align-items:center;justify-content:center">11:30</span></div>' +
        '<span class="btn cta">Confirmar reserva</span></div></div></section>' +
      '<p class="note err" id="de" hidden></p><button type="button" class="btn primary" data-act="ok" id="go">Guardar diseño</button><a class="btn ghost sm" href="' + esc(K.link(s.slug)) + '" target="_blank" rel="noopener">Ver mi página</a></div>' + nav('negocio'), {
      est: function (t) { D.e = t.getAttribute('data-e'); paint(); },
      mod: function (t) { var m = MODELOS[+t.getAttribute('data-i')]; D.e = m[1]; D.p = m[2]; D.q = m[3]; $('#cp').value = D.p; $('#cq').value = D.q; paint(); },
      col: function (t) { D[t.getAttribute('data-k')] = t.getAttribute('data-c'); $('#c' + t.getAttribute('data-k')).value = D[t.getAttribute('data-k')]; paint(); },
      ok: async function (t) {
        t.disabled = true; t.textContent = 'Guardando…';
        var r = await sb.from('shops').update({ theme: D.e, color_primary: D.p, color_ink: D.q }).eq('id', s.id);
        t.disabled = false; t.textContent = 'Guardar diseño';
        if (r.error) return err($('#de'), r.error);
        toast('Diseño guardado. Ya se ve en tu página.'); P.me = null;
      }
    });
    $$('[data-modelo]').forEach(function (m) { var x = MODELOS[+m.getAttribute('data-modelo')]; K.themeVars(m, x[2], x[3]); });
    ['p', 'q'].forEach(function (k) { $('#c' + k).oninput = function () { D[k] = this.value; paint(); }; });
    function paint() {
      var pv = $('#pv'); if (!pv) return;
      pv.setAttribute('data-estilo', D.e); K.themeVars(pv, D.p, D.q);
      $$('[data-mini]').forEach(function (m) { K.themeVars(m, D.p, D.q); });
      $$('[data-act=est]').forEach(function (x) { x.setAttribute('aria-pressed', String(x.getAttribute('data-e') === D.e)); });
      $$('[data-act=mod]').forEach(function (x) { var m = MODELOS[+x.getAttribute('data-i')]; x.setAttribute('aria-pressed', String(D.e === m[1] && D.p.toLowerCase() === m[2].toLowerCase() && D.q.toLowerCase() === m[3].toLowerCase())); });
      $$('#sp .sw-c, #sq .sw-c').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-c').toLowerCase() === D[b.getAttribute('data-k')].toLowerCase())); });
    }
    paint();
  }

  // ------------------------------------------------------------------
  // Números: cuánta plata entró
  // ------------------------------------------------------------------
  async function viewNumeros() {
    var H = location.hash;
    if (!(await guard()) || !owner()) { if (P.me) location.hash = '#/panel'; return; }
    var hoy = K.todayISO(), L = { hoy: 1, semana: 7, mes: 30 }[P.per], desde = K.addDays(hoy, 1 - L);
    K.loading();
    var r; try { r = await rpc('admin_resumen_caja', { p_desde: desde, p_hasta: hoy }); } catch (e) { return K.fail(e, '#/panel'); }
    var T = Number(r.total), TP = Number(r.periodo_anterior_total), pct = TP ? Math.round((T - TP) / TP * 100) : null;
    var lbl = { hoy: ['Hoy', 'ayer'], semana: ['Últimos 7 días', 'los 7 días anteriores'], mes: ['Últimos 30 días', 'los 30 días anteriores'] }[P.per];
    var bars = function (rows, key) {
      if (!rows.length) return '<p class="small">Todavía no hay cobros en este período.</p>';
      var m = Math.max.apply(null, rows.map(function (x) { return Number(x.total); })) || 1;
      return rows.map(function (x) { return '<div class="hbar"><div class="hbt"><b>' + esc(key(x)) + '</b><span>' + money(x.total) + ' · ' + x.cobros + (x.cobros === 1 ? ' cobro' : ' cobros') + '</span></div><div class="track"><div class="fill" style="width:' + (Number(x.total) / m * 100) + '%"></div></div></div>'; }).join('');
    };
    var medioName = function (k) { return (MEDIOS.filter(function (m) { return m[0] === k; })[0] || [k, k])[1]; };
    var days = []; for (var i = L - 1; i >= 0; i--) days.push(K.addDays(hoy, -i));
    var byDay = {}; r.por_dia.forEach(function (x) { byDay[x.dia] = Number(x.total); });
    var mx = Math.max.apply(null, days.map(function (d) { return byDay[d] || 0; })) || 1;
    var txt = 'Resumen de ' + shop().business_name + ' · ' + lbl[0].toLowerCase() + '\nTotal: ' + money(T) + ' (' + r.cobros + ' cobros)\nPromedio por turno: ' + money(r.ticket_promedio) +
      (r.por_medio.length ? '\n\nPor medio de pago:\n' + r.por_medio.map(function (x) { return '• ' + medioName(x.medio) + ': ' + money(x.total); }).join('\n') : '') +
      (r.por_profesional.length > 1 ? '\n\nPor profesional:\n' + r.por_profesional.map(function (x) { return '• ' + x.profesional + ': ' + money(x.total); }).join('\n') : '') + '\n\nHecho con K-len';
    if (H !== location.hash) return; K.render('<header class="adm-head"><span class="small">' + esc(shop().business_name) + ' · Caja</span><h1 style="margin:0;font-size:24px">¿Cuánta plata entró?</h1>' +
      '<div class="seg" role="group" aria-label="Período">' + [['hoy', 'Hoy'], ['semana', 'Semana'], ['mes', 'Mes']].map(function (o) { return '<button type="button" data-act="per" data-v="' + o[0] + '" aria-pressed="' + (P.per === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div>' +
      '<div><span class="small">' + lbl[0] + '</span><div class="display" style="font-size:44px;font-weight:700;line-height:1.05">' + money(T) + '</div>' + (pct === null ? '' : '<span style="font-size:14px;color:' + (pct >= 0 ? '#9FF0C8' : '#FFB4A6') + '">' + (pct >= 0 ? '▲ ' : '▼ ') + Math.abs(pct) + '% contra ' + lbl[1] + '</span>') + '</div>' +
      '<div class="grid3"><div class="stat"><b>' + r.cobros + '</b><span>cobros</span></div><div class="stat"><b>' + money(r.ticket_promedio) + '</b><span>promedio</span></div><div class="stat"><b>' + r.ausencias + '</b><span>ausencias</span></div></div></header>' +
      '<div class="pad" style="padding-top:16px;padding-bottom:16px;gap:16px">' +
      (r.sin_cobrar ? '<p class="note warn">Tenés ' + r.sin_cobrar + (r.sin_cobrar === 1 ? ' turno realizado' : ' turnos realizados') + ' sin cobrar (≈ ' + money(r.sin_cobrar_estimado) + '). Cobralos desde la agenda.</p>' : '') +
      (L > 1 ? '<section class="card stack"><b>Por día</b><div class="bars">' + days.map(function (d) { return '<span' + (d === hoy ? ' class="today"' : '') + ' style="height:' + Math.max(2, (byDay[d] || 0) / mx * 100) + '%" title="' + esc(d.split('-').reverse().join('/')) + ': ' + money(byDay[d] || 0) + '"></span>'; }).join('') + '</div></section>' : '') +
      '<section class="card stack"><b>Por medio de pago</b>' + bars(r.por_medio, function (x) { return medioName(x.medio); }) + '</section>' +
      '<section class="card stack"><b>Por profesional</b>' + bars(r.por_profesional, function (x) { return x.profesional; }) + '</section>' +
      '<section class="card stack"><b>Por servicio</b>' + bars(r.por_servicio, function (x) { return x.servicio; }) + '</section>' +
      '<a class="btn primary sm" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(txt) + '">Mandar el resumen por WhatsApp</a></div>' + nav('numeros'), {
      per: function (t) { P.per = t.getAttribute('data-v'); viewNumeros(); }
    });
  }

  // ------------------------------------------------------------------
  // Plataforma (dueño de K-len): aprobar, cobrar el abono y suspender
  // ------------------------------------------------------------------
  function hace(ts) {
    if (!ts) return 'nunca';
    var m = Math.round((Date.now() - new Date(ts).getTime()) / 60000);
    if (m < 1) return 'recién';
    if (m < 60) return 'hace ' + m + ' min';
    var h = Math.round(m / 60); if (h < 24) return 'hace ' + h + ' h';
    var d = Math.round(h / 24); if (d < 30) return 'hace ' + d + (d === 1 ? ' día' : ' días');
    var mo = Math.round(d / 30); return 'hace ' + mo + (mo === 1 ? ' mes' : ' meses');
  }
  function estadoNeg(x) {
    if (x.estado === 'pending') return ['Por aprobar', 'warn'];
    if (x.estado === 'suspended') return ['Suspendido', 'err'];
    if (!x.activa) return ['Vencido', 'err'];
    if (x.permanente || (x.estado === 'active' && !x.vence)) return ['Permanente', 'ok'];
    var d = x.vence ? Math.round((new Date(x.vence + 'T12:00:00') - new Date()) / 864e5) : 99;
    return d <= 7 ? ['Vence pronto', 'warn'] : ['Activo', 'ok'];
  }
  var FILTROS = [['todos', 'Todos'], ['pend', 'Por aprobar'], ['act', 'Activos'], ['pronto', 'Vencen pronto'], ['off', 'Vencidos y suspendidos']];
  async function viewPlataforma() {
    var H = location.hash;
    if (!(await guard(true))) return;
    if (!P.me.plataforma) { location.hash = '#/panel'; return; }
    K.setTheme(); K.loading();
    var tb; try { tb = await rpc('super_tablero'); } catch (e) { return K.fail(e, '#/'); }
    var cf = {}; try { cf = await rpc('super_config'); } catch (e) {}
    var R = tb.resumen || {}, list = tb.negocios || [], serie = tb.serie || [];
    var fil = P.platFiltro || 'todos';
    var ver = list.filter(function (x) {
      var e = estadoNeg(x)[0];
      return fil === 'todos' || (fil === 'pend' && x.estado === 'pending') || (fil === 'act' && x.activa) ||
        (fil === 'pronto' && e === 'Vence pronto') || (fil === 'off' && (e === 'Vencido' || e === 'Suspendido'));
    });
    var max = Math.max.apply(null, serie.map(function (d) { return d.reservas; }).concat([1]));
    var dias = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
    var barras = serie.map(function (d) {
      var dt = new Date(d.dia + 'T12:00:00'), h = Math.round(d.reservas / max * 100);
      return '<div class="tb-bar" title="' + esc(d.dia.split('-').reverse().slice(0, 2).join('/')) + ': ' + d.reservas + ' reservas, ' + d.registros + ' registros">' +
        '<span class="tb-n">' + (d.reservas || '') + '</span><span class="tb-f" style="height:' + Math.max(Math.round(h * 0.7), d.reservas ? 5 : 2) + '%"></span>' +
        '<span class="tb-d">' + dias[dt.getDay()] + '</span>' + (d.registros ? '<span class="tb-r" aria-label="' + d.registros + ' registros">+' + d.registros + '</span>' : '<span class="tb-r"></span>') + '</div>';
    }).join('');
    var kpi = function (v, l, sub) { return '<div class="kpi"><b>' + v + '</b><span>' + l + '</span>' + (sub ? '<small>' + sub + '</small>' : '') + '</div>'; };
    var neg = function (x) {
      var st = estadoNeg(x), r30 = x.reservas_30d || 0;
      var online = r30 ? Math.round((x.online_30d || 0) / r30 * 100) + '% online' : 'sin reservas';
      return '<article class="card stack"><div class="row-between"><div style="min-width:0"><b style="font-size:16px">' + esc(x.nombre) + '</b><p class="small">' + esc((K.RUBROS && K.RUBROS[x.rubro]) || 'Otro') + ' · /' + esc(x.slug) + '</p><p class="small">' + esc(x.email_duenio || '') + '</p></div><span class="badge ' + st[1] + '">' + st[0] + '</span></div>' +
        '<div class="grid3 metr"><div><b>' + (x.reservas_7d || 0) + '</b><span>reservas 7 días</span></div><div><b>' + r30 + '</b><span>reservas 30 días</span></div><div><b>' + (x.proximos || 0) + '</b><span>turnos próximos</span></div></div>' +
        '<p class="small">' + (x.clientes_30d || 0) + ' clientes atendidos · ' + (x.realizados_30d || 0) + ' realizados · ' + (x.ausencias_30d || 0) + ' ausencias · ' + (x.cancelados_30d || 0) + ' cancelados · ' + online + '</p>' +
        '<p class="small">Última reserva: ' + hace(x.ultima_reserva) + ' · Dueño entró ' + hace(x.ultimo_ingreso) + '</p>' +
        '<p class="small">' + (x.permanente ? '<b>Habilitado permanente · sin cargo</b> · ' : (x.abono != null ? '<b>' + K.money(x.abono) + '/mes</b> · ' : '')) + (x.vence ? 'Vence: ' + esc(x.vence.split('-').reverse().join('/')) + ' · ' : '') + x.profesionales + ' prof. · ' + x.servicios + ' servicios · desde ' + esc(String(x.registrada).slice(0, 10).split('-').reverse().join('/')) + '</p>' +
        '<div class="grid2"><button type="button" class="mini" style="background:var(--accent);color:#fff;border-color:var(--accent)" data-act="act" data-id="' + x.id + '" data-m="' + (x.abono || '') + '" data-n="' + esc(x.nombre) + '">' + (x.estado === 'pending' ? 'Aprobar y activar' : 'Renovar 1 mes') + '</button>' +
        (x.estado !== 'suspended' ? '<button type="button" class="mini" style="color:var(--danger)" data-act="sus" data-id="' + x.id + '" data-n="' + esc(x.nombre) + '">Suspender</button>' : '<span></span>') +
        (x.whatsapp ? '<a class="mini" style="display:flex;align-items:center;justify-content:center;text-decoration:none" target="_blank" rel="noopener" href="' + esc(K.waLink(x.whatsapp, 'Hola! Te escribo de K-len por ' + x.nombre + '.')) + '">WhatsApp</a>' : '') +
        '<a class="mini" style="display:flex;align-items:center;justify-content:center;text-decoration:none" href="#/' + esc(x.slug) + '">Ver página</a>' +
        '<button type="button" class="mini" style="grid-column:1/-1" data-act="perm" data-id="' + x.id + '" data-on="' + (x.permanente ? '0' : '1') + '" data-n="' + esc(x.nombre) + '">' + (x.permanente ? 'Quitar permanente (vuelve al abono)' : 'Habilitado permanente') + '</button>' +
        '<button type="button" class="mini" style="grid-column:1/-1;color:var(--danger)" data-act="del" data-id="' + x.id + '" data-n="' + esc(x.nombre) + '" data-s="' + esc(x.slug) + '">Eliminar negocio</button></div></article>';
    };
    var recientes = (tb.recientes || []).map(function (x) {
      var st = estadoNeg(list.filter(function (y) { return y.id === x.id; })[0] || x);
      return '<li class="row-between" style="gap:10px;padding:10px 0;border-top:1px solid var(--line)"><div style="min-width:0"><b>' + esc(x.nombre) + '</b><p class="small">' + esc((K.RUBROS && K.RUBROS[x.rubro]) || 'Otro') + ' · ' + esc(x.email_duenio || '') + ' · ' + hace(x.registrada) + '</p></div><span class="badge ' + st[1] + '">' + st[0] + '</span></li>';
    }).join('');
    if (H !== location.hash) return; K.render('<header class="adm-head"><span class="small">K-len · dueño de la plataforma</span><h1 style="margin:0;font-size:24px">Mi panel</h1>' +
      '<div class="grid2">' + kpi(K.money(R.ingreso_mensual || 0), 'por mes en abonos', (R.activos || 0) + ((R.activos === 1) ? ' negocio activo' : ' negocios activos')) + kpi(R.negocios || 0, 'negocios registrados', '+' + (R.registros_7d || 0) + ' esta semana') +
      kpi(R.reservas_7d || 0, 'reservas en 7 días', (R.reservas_30d || 0) + ' en 30 días') + kpi(R.clientes_30d || 0, 'clientes atendidos', 'en 30 días') + '</div>' +
      '<div class="grid3">' + '<div class="stat"><b>' + (R.por_aprobar || 0) + '</b><span>por aprobar</span></div><div class="stat"><b>' + (R.vencen_7_dias || 0) + '</b><span>vencen en 7 días</span></div><div class="stat"><b>' + (R.con_actividad_7d || 0) + '</b><span>con reservas esta semana</span></div></div></header>' +
      '<div class="pad" style="padding-top:16px;padding-bottom:16px;gap:16px">' +
      list.filter(function (x) { return x.estado === 'pending'; }).map(function (x) { return '<a class="note warn" style="display:flex;justify-content:space-between;align-items:center;gap:10px;text-decoration:none;color:inherit" href="#/plataforma/aprobar/' + x.id + '"><span><b>' + esc(x.nombre) + '</b> espera tu aprobación</span><b>Ver y aceptar →</b></a>'; }).join('') +
      avisoCard('plataforma', 'Avisos de registros en este celular', 'Te llega una notificación cuando se registra un negocio nuevo.') +
      '<section class="card stack"><div class="row-between"><b>Actividad, últimos 14 días</b><span class="small">reservas por día</span></div><div class="tb-bars" role="img" aria-label="Reservas por día en los últimos 14 días">' + barras + '</div><p class="small">El +1, +2 debajo de un día son los negocios nuevos que se registraron ese día.</p></section>' +
      '<section class="card"><b>Recién registrados</b><ul style="list-style:none;margin:8px 0 0;padding:0">' + (recientes || '<li class="small" style="padding-top:8px">Todavía no se registró ningún negocio.</li>') + '</ul></section>' +
      '<h2 class="h2" style="margin:8px 0 0">Negocios</h2><div class="chips" role="group" aria-label="Filtrar negocios">' + FILTROS.map(function (f) { return '<button type="button" class="chip sm" data-act="fil" data-f="' + f[0] + '" aria-pressed="' + (fil === f[0]) + '">' + f[1] + '</button>'; }).join('') + '</div>' +
      (ver.length ? ver.map(neg).join('') : '<p class="small">No hay negocios en este filtro.</p>') +
      '<section class="card stack"><b>Dirección de la app</b><span class="small">Se usa en los enlaces que reciben los clientes.</span><label class="field">URL<input type="url" id="au" value="' + esc(cf.app_url || C.APP_URL || '') + '"></label><button type="button" class="btn ghost sm" data-act="cfg">Guardar</button></section>' +
      '<section class="card stack"><b>Precios y cobro</b><span class="small">El primer profesional paga el precio base y cada profesional extra, el adicional.</span>' +
      '<div class="grid2"><label class="field">Precio base<input type="text" inputmode="numeric" id="pb" value="' + esc(cf.base != null ? Math.round(cf.base) : 40000) + '"></label><label class="field">Por profesional extra<input type="text" inputmode="numeric" id="pa" value="' + esc(cf.adicional != null ? Math.round(cf.adicional) : 20000) + '"></label></div>' +
      '<label class="field">Link de pago (Mercado Pago)<input type="url" id="pl" placeholder="https://mpago.la/..." value="' + esc(cf.pago_link || '') + '"></label>' +
      '<label class="field">Tu alias o CVU (transferencias, sin comisión)<input type="text" id="pal" autocapitalize="none" autocomplete="off" placeholder="tu.alias.mp" value="' + esc(cf.pago_alias || '') + '"></label>' +
      '<label class="field">Tu WhatsApp para comprobantes<input type="tel" id="pw2" placeholder="+54 9 11 ..." value="' + esc(cf.contacto_whatsapp || '') + '"></label>' +
      '<button type="button" class="btn ghost sm" data-act="precios">Guardar precios</button></section>' +
      (shop() ? '' : '<button type="button" class="btn ghost sm" data-act="salir">Cerrar sesión</button>') + '<p class="credito">K-len · Desarrollado por <b>RG Desarrollos</b></p></div>' + nav('plataforma'), {
      act: function (t) {
        var id = t.getAttribute('data-id');
        K.sheet('<h2 class="h2">Activar ' + esc(t.getAttribute('data-n')) + '</h2><p class="small">Suma un mes desde hoy o desde el vencimiento, lo que sea más tarde.</p><label class="field">Monto cobrado (opcional)<input type="text" inputmode="numeric" id="am" value="' + esc(String(Math.round(+t.getAttribute('data-m') || 0) || '')) + '"></label><label class="field">Nota (opcional)<input type="text" id="an" placeholder="Ej.: transferencia"></label><button type="button" class="btn primary" data-act="ok">Activar</button><button type="button" class="btn ghost" data-act="close">Cancelar</button>', {
          ok: async function (b, close, bg) { b.disabled = true; try { var r = await rpc('super_activar', { p_shop_id: id, p_hasta: null, p_monto: +String(bg.querySelector('#am').value).replace(/\D/g, '') || null, p_nota: bg.querySelector('#an').value.trim() || null }); close(); toast('Activo hasta ' + String(r.vence).split('-').reverse().join('/') + '.'); viewPlataforma(); } catch (e) { b.disabled = false; toast(K.errMsg(e)); } }
        });
      },
      sus: function (t) {
        var id = t.getAttribute('data-id');
        K.sheet('<h2 class="h2">¿Suspender ' + esc(t.getAttribute('data-n')) + '?</h2><p class="sub">Sus clientes no van a poder reservar. Sus datos se conservan.</p><button type="button" class="btn danger" data-act="ok">Suspender</button><button type="button" class="btn ghost" data-act="close">Cancelar</button>', {
          ok: async function (b, close) { b.disabled = true; try { await rpc('super_suspender', { p_shop_id: id }); close(); toast('Negocio suspendido.'); viewPlataforma(); } catch (e) { b.disabled = false; toast(K.errMsg(e)); } }
        });
      },
      precios: async function () {
        var n = function (id) { return +String($(id).value).replace(/\D/g, ''); };
        try { await rpc('super_precios', { p_base: n('#pb'), p_adicional: n('#pa'), p_pago_link: $('#pl').value.trim() || null, p_whatsapp: $('#pw2').value.trim() || null }); await rpc('super_alias', { p_alias: $('#pal').value.trim() || null }); toast('Precios guardados.'); viewPlataforma(); } catch (e) { toast(K.errMsg(e)); }
      },
      perm: function (t) {
        var id = t.getAttribute('data-id'), on = t.getAttribute('data-on') === '1', nom = t.getAttribute('data-n');
        K.sheet(on
          ? '<h2 class="h2">¿Habilitar ' + esc(nom) + ' en forma permanente?</h2><p class="sub">Queda activo sin vencimiento y sin abono. Ideal para tu negocio de prueba o uno que quieras regalar.</p><button type="button" class="btn primary" data-act="si">Habilitar permanente</button><button type="button" class="btn ghost" data-act="close">Cancelar</button>'
          : '<h2 class="h2">¿Quitar el permanente a ' + esc(nom) + '?</h2><p class="sub">Vuelve al abono normal con un mes activo desde hoy.</p><button type="button" class="btn primary" data-act="si">Quitar permanente</button><button type="button" class="btn ghost" data-act="close">Cancelar</button>', {
          si: async function (b, close) { b.disabled = true; try { await rpc('super_permanente', { p_shop_id: id, p_activar: on }); close(); toast(on ? nom + ' quedó habilitado permanente.' : 'Listo, volvió al abono.'); viewPlataforma(); } catch (e) { b.disabled = false; toast(K.errMsg(e)); } }
        });
      },
      del: function (t) { eliminarNegocio(t.getAttribute('data-id'), t.getAttribute('data-n'), t.getAttribute('data-s'), viewPlataforma); },
      fil: function (t) { P.platFiltro = t.getAttribute('data-f'); viewPlataforma(); },
      cfg: async function () { try { await rpc('super_configurar', { p_app_url: $('#au').value.trim().replace(/\/+$/, '') }); toast('Dirección guardada.'); } catch (e) { toast(K.errMsg(e)); } },
      salir: async function () { await sb.auth.signOut(); K.store.del('inicio'); P.me = null; P.abono = null; location.hash = '#/entrar'; }
    });
    bindAvisos();
  }

  // Eliminar un negocio desde la plataforma (registros falsos o bajas). Pide escribir su dirección.
  function eliminarNegocio(id, nombre, slug, despues) {
    K.sheet('<h2 class="h2">Eliminar ' + esc(nombre) + '</h2><p class="sub">Se borran para siempre el negocio, sus turnos, clientes, cobros, equipo y servicios, y las cuentas de su dueño y profesionales. No tiene vuelta atrás.</p>' +
      '<label class="field">Para confirmar, escribí <b>' + esc(slug) + '</b><input type="text" id="cfs" autocapitalize="none" autocomplete="off" spellcheck="false"></label><p class="note err" id="cfe" role="alert" hidden></p>' +
      '<button type="button" class="btn danger" data-act="ok">Eliminar definitivamente</button><button type="button" class="btn ghost" data-act="close">Cancelar</button>', {
      ok: async function (b, close, bg) {
        var v = bg.querySelector('#cfs').value.trim().toLowerCase(), e = bg.querySelector('#cfe');
        if (v !== slug) { e.textContent = 'Escribí ' + slug + ' para confirmar.'; e.hidden = false; return; }
        b.disabled = true; b.textContent = 'Eliminando…';
        try { await rpc('super_eliminar_negocio', { p_shop_id: id, p_confirmacion: v }); close(); toast(nombre + ' fue eliminado.'); despues(); }
        catch (x) { b.disabled = false; b.textContent = 'Eliminar definitivamente'; e.textContent = K.errMsg(x); e.hidden = false; }
      }
    });
  }

  // Pantalla del enlace del aviso: aceptar un negocio nuevo con un toque
  async function viewAprobar(id) {
    var H = location.hash;
    if (!(await guard(true))) return;
    if (!P.me.plataforma) { location.hash = '#/panel'; return; }
    K.setTheme(); K.loading();
    var n; try { n = await rpc('super_negocio', { p_shop_id: id }); } catch (e) { return K.fail(e, '#/plataforma'); }
    var rubro = (K.RUBROS && K.RUBROS[n.rubro]) || 'Otro';
    var ok = '<span style="color:var(--accent-dark);font-weight:700">✓</span>', no = '<span style="color:var(--warn-ink);font-weight:700">•</span>';
    var link = (C.APP_URL || location.origin) + '/#/' + n.slug;
    var aviso = function (vence) {
      return K.waLink(n.whatsapp, '¡Hola! Ya está activo tu negocio ' + n.nombre + ' en K-len' + (vence ? ', con el primer mes de mantenimiento gratis hasta el ' + vence : '') + '. Tus clientes ya pueden reservar acá: ' + link + ' . Cualquier duda, escribime.');
    };
    var cuerpo = function () {
      var st = estadoNeg(n);
      var listo = n.estado !== 'pending';
      return '<header class="adm-head"><a class="small" href="#/plataforma" style="color:#CFC8EA;text-decoration:none">← Mi panel</a><h1 style="margin:0;font-size:24px">' + (listo ? 'Negocio' : 'Nuevo negocio') + '</h1></header>' +
        '<div class="pad" style="padding-top:16px;padding-bottom:16px;gap:16px"><article class="card stack">' +
        '<div class="row-between"><div style="min-width:0"><b style="font-size:20px">' + esc(n.nombre) + '</b><p class="small">' + esc(rubro) + ' · /' + esc(n.slug) + '</p></div><span class="badge ' + st[1] + '">' + st[0] + '</span></div>' +
        '<p class="small">' + esc(n.email_duenio || 'sin email') + (n.whatsapp ? ' · WhatsApp ' + esc(n.whatsapp) : '') + '</p><p class="small">Se registró ' + hace(n.registrada) + '.</p>' +
        '<ul style="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px;font-size:15px">' +
        '<li>' + (n.servicios ? ok : no) + ' ' + n.servicios + (n.servicios === 1 ? ' servicio' : ' servicios') + '</li>' +
        '<li>' + ok + ' ' + n.profesionales + (n.profesionales === 1 ? ' profesional' : ' profesionales') + ' · ' + K.money(n.abono) + '/mes después del primer mes</li>' +
        '<li>' + (n.con_horarios ? ok + ' Horarios cargados' : no + ' Todavía no cargó horarios') + '</li></ul>' +
        (!n.servicios || !n.con_horarios ? '<p class="small">Podés aceptarlo igual: va a poder recibir turnos cuando termine de cargar servicios y horarios.</p>' : '') +
        '</article>' +
        (listo
          ? '<p class="note">' + (n.activa ? 'Ya está activo' + (!n.vence ? ', habilitado permanente' : '') + (n.vence ? ' hasta el ' + esc(n.vence.split('-').reverse().join('/')) : '') + '.' : 'Este negocio no está activo.') + '</p>' +
            (n.whatsapp ? '<a class="btn primary" target="_blank" rel="noopener" href="' + esc(aviso(n.vence ? n.vence.split('-').reverse().join('/') : '')) + '">Avisarle por WhatsApp</a>' : '')
          : '<button type="button" class="btn primary" data-act="ok" style="min-height:56px;font-size:17px">Aceptar y activar el primer mes</button>' +
            '<button type="button" class="btn ghost" data-act="perm">Habilitado permanente (sin vencimiento)</button>') +
        '<div class="grid2"><a class="btn ghost" href="#/' + esc(n.slug) + '">Ver su página</a><a class="btn ghost" href="#/plataforma">Ir a mi panel</a></div>' +
        (n.estado !== 'suspended' && !listo ? '<button type="button" class="btn ghost sm" style="color:var(--danger)" data-act="no">No aceptar por ahora</button>' : '') +
        '<button type="button" class="btn ghost sm" style="color:var(--danger)" data-act="del">Eliminar negocio</button>' +
        '</div>';
    };
    var acciones = {
      ok: async function (b) {
        b.disabled = true; b.textContent = 'Activando…';
        try {
          var r = await rpc('super_activar', { p_shop_id: n.id, p_hasta: null, p_monto: null, p_nota: 'Primer mes gratis' });
          n.estado = 'active'; n.activa = true; n.vence = r.vence;
          toast('¡Listo! ' + n.nombre + ' ya está activo.');
          if (H === location.hash) K.render(cuerpo(), acciones);
        } catch (e) { b.disabled = false; b.textContent = 'Aceptar y activar el primer mes'; toast(K.errMsg(e)); }
      },
      perm: async function (b) {
        b.disabled = true;
        try { await rpc('super_permanente', { p_shop_id: n.id, p_activar: true }); n.estado = 'active'; n.activa = true; n.vence = null; n.permanente = true; toast(n.nombre + ' quedó habilitado permanente.'); if (H === location.hash) K.render(cuerpo(), acciones); }
        catch (e) { b.disabled = false; toast(K.errMsg(e)); }
      },
      del: function () { eliminarNegocio(n.id, n.nombre, n.slug, function () { location.hash = '#/plataforma'; }); },
      no: function () {
        K.sheet('<h2 class="h2">¿No aceptar ' + esc(n.nombre) + '?</h2><p class="sub">Queda suspendido: no aparece en el buscador y nadie puede reservar. Podés activarlo más adelante desde el tablero.</p><button type="button" class="btn danger" data-act="si">No aceptar</button><button type="button" class="btn ghost" data-act="close">Volver</button>', {
          si: async function (b, close) { b.disabled = true; try { await rpc('super_suspender', { p_shop_id: n.id }); close(); n.estado = 'suspended'; toast('Listo.'); if (H === location.hash) K.render(cuerpo(), acciones); } catch (e) { b.disabled = false; toast(K.errMsg(e)); } }
        });
      }
    };
    if (H !== location.hash) return;
    K.render(cuerpo(), acciones);
  }

  // ------------------------------------------------------------------
  // Invitación para un profesional del equipo
  // ------------------------------------------------------------------
  async function viewUnirme(tok) {
    var H = location.hash;
    K.setTheme(); K.loading();
    var inv, ses = await getSession();
    try { inv = await rpc('ver_invitacion', { p_token: tok }); }
    catch (e) { return H === location.hash && K.fail('Este enlace venció o ya se usó. Pedile uno nuevo a quien te invitó.', '#/'); }
    if (H !== location.hash) return;
    var aceptar = async function () {
      await rpc('aceptar_invitacion', { p_token: tok });
      await loadMe(true); toast('¡Listo! Ya podés ver tu agenda.'); location.hash = '#/panel';
    };
    var cab = '<div class="stack" style="align-items:center;gap:8px;text-align:center">' + K.ICON(56) +
      '<h1 class="h1 center">Hola, ' + esc(inv.profesional) + '</h1><p class="sub center"><b>' + esc(inv.negocio) + '</b> te invitó a ver tu agenda en K-len. Vas a ver sólo tus turnos.</p></div>';
    if (ses) {
      K.render('<div class="pad top bottom" style="gap:16px">' + cab + '<p class="note ok">Vas a entrar con la cuenta ' + esc(ses.user.email) + '.</p><p class="note err" id="er" role="alert" hidden></p>' +
        '<button type="button" class="btn primary" data-act="ok">Ver mi agenda</button><button type="button" class="btn link" data-act="otra">Usar otra cuenta</button></div>', {
        ok: async function (b) { b.disabled = true; try { await aceptar(); } catch (e) { b.disabled = false; err($('#er'), e); } },
        otra: async function () { await sb.auth.signOut(); K.store.del('inicio'); P.me = null; P.abono = null; viewUnirme(tok); }
      });
      return;
    }
    var modo = 'nueva';
    var dibujar = function () {
      K.render('<form class="pad top bottom" id="f" novalidate style="gap:14px">' + cab +
        '<label class="field">Tu email<input type="email" id="em" autocomplete="email" inputmode="email" required></label>' +
        K.pwField('pw', modo === 'nueva' ? 'Creá una contraseña (mínimo 8)' : 'Tu contraseña', modo === 'nueva' ? 'new-password' : 'current-password') +
        '<p class="note err" id="er" role="alert" hidden></p><button type="submit" class="btn primary" id="go">' + (modo === 'nueva' ? 'Crear mi usuario' : 'Entrar') + '</button>' +
        '<button type="button" class="btn link" data-act="modo">' + (modo === 'nueva' ? 'Ya tengo cuenta en K-len' : 'Soy nuevo: crear usuario') + '</button></form>', {
        modo: function () { modo = modo === 'nueva' ? 'entrar' : 'nueva'; dibujar(); }
      });
      $('#f').onsubmit = async function (ev) {
        ev.preventDefault();
        var em = $('#em').value.trim(), pw = $('#pw').value, er = $('#er'), b = $('#go');
        if (!EMAIL_RE.test(em)) return err(er, 'Escribí un email válido.');
        if (pw.length < (modo === 'nueva' ? 8 : 6)) return err(er, modo === 'nueva' ? 'La contraseña tiene que tener al menos 8 caracteres.' : 'Email o contraseña incorrectos.');
        b.disabled = true;
        try {
          var r = modo === 'nueva' ? await sb.auth.signUp({ email: em, password: pw }) : await sb.auth.signInWithPassword({ email: em, password: pw });
          if (r.error) throw r.error;
          if (!r.data.session) throw new Error('Confirmá tu email con el enlace que te mandamos y volvé a abrir la invitación.');
          P.session = r.data.session; P.me = null;
          await aceptar();
        } catch (e) { b.disabled = false; var m = e.message || ''; err(er, /^Confirmá/.test(m) ? m : e); }
      };
    };
    dibujar();
  }

  // ------------------------------------------------------------------
  K.panelRoute = function (p) {
    switch (p[0]) {
      case 'entrar': return viewEntrar();
      case 'unirme': return viewUnirme(p[1]);
      case 'registro': return viewRegistro();
      case 'nueva-clave': return viewNuevaClave();
      case 'plataforma': return p[1] === 'aprobar' && p[2] ? viewAprobar(p[2]) : viewPlataforma();
      case 'panel':
        if (p[1] === 'nuevo') return viewNuevo();
        if (p[1] === 'avisar') return viewAvisar();
        if (p[1] === 'negocio' || p[1] === 'ajustes') return viewNegocio();
        if (p[1] === 'diseno') return viewDiseno();
        if (p[1] === 'numeros') return viewNumeros();
        return viewAgenda();
    }
  };

  // Enlaces de Supabase (confirmar email, recuperar contraseña) llegan con #access_token
  var authHash = /access_token=|type=recovery|error_description=/.test(location.hash);
  sb.auth.onAuthStateChange(function (ev, s) {
    P.session = s;
    if (ev === 'SIGNED_OUT') { P.me = null; P.equipo = null; }
    if (ev === 'PASSWORD_RECOVERY') { authHash = false; location.hash = '#/nueva-clave'; return; }
    if (ev === 'SIGNED_IN' && authHash) { authHash = false; P.me = null; location.hash = '#/panel'; }
  });
  if (authHash) {
    if (/error_description=/.test(location.hash)) { authHash = false; K.fail('El enlace venció o ya se usó. Pedí uno nuevo.', '#/entrar'); }
    else setTimeout(function () { if (authHash) { authHash = false; location.hash = '#/entrar'; } }, 4000);
  } else if (!location.hash.replace(/^#\/?/, '') && K.store.get('inicio')) {
    getSession().then(function (ses) {
      if (ses) location.replace(K.store.get('inicio')); else { K.store.del('inicio'); K.route(); }
    });
  } else K.route();
})();

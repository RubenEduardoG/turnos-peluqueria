/* K-len · app del cliente y núcleo compartido con el panel (panel.js).
   Sin build: se sirve tal cual. Habla con Supabase sólo por funciones RPC
   seguras; la base controla permisos (RLS) y que no haya turnos superpuestos. */
(function () {
  'use strict';
  var C = window.KLEN_CONFIG || {};
  var TZ = C.ZONA_HORARIA || 'America/Argentina/Buenos_Aires';
  var app = document.getElementById('app');
  var sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });

  // ------------------------------------------------------------------
  // Utilidades
  // ------------------------------------------------------------------
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function money(n) { return '$ ' + Math.round(Number(n) || 0).toLocaleString('es-AR'); }
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem('klen.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('klen.' + k, JSON.stringify(v)); } catch (e) { /* modo privado */ } },
    del: function (k) { try { localStorage.removeItem('klen.' + k); } catch (e) { /* nada */ } }
  };
  var toastT;
  function toast(msg) { var t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(function () { t.hidden = true; }, 3200); }

  var ERR = {
    HORARIO_NO_DISPONIBLE: 'Ese horario se acaba de ocupar. Elegí otro.',
    RESERVAS_DESHABILITADAS: 'Este negocio no está tomando reservas online en este momento.',
    FALTA_CONSENTIMIENTO: 'Para reservar tenés que aceptar el aviso de privacidad.',
    NOMBRE_INVALIDO: 'Revisá el nombre (entre 2 y 80 letras).',
    TELEFONO_INVALIDO: 'Revisá el teléfono: con característica, por ejemplo 11 2345 6789.',
    EMAIL_INVALIDO: 'Revisá el email.',
    SERVICIO_NO_DISPONIBLE: 'Ese servicio ya no está disponible.',
    BLOQUEADO_POR_AUSENCIAS: 'No podés reservar online por ausencias anteriores. Escribile al negocio.',
    LIMITE_DE_TURNOS: 'Ya tenés el máximo de turnos activos en este negocio.',
    DEMASIADAS_RESERVAS: 'Este negocio está recibiendo muchas reservas en este momento. Probá de nuevo en unos minutos.',
    DEMASIADOS_REGISTROS: 'Hay muchos registros nuevos en este momento. Probá de nuevo en un rato.',
    AVISO_INVALIDO: 'No pudimos activar los avisos en este navegador.',
    FUERA_DE_PLAZO_CANCELACION: 'Ya no se puede cancelar online. Escribile al negocio.',
    FUERA_DE_PLAZO_REPROGRAMACION: 'Ya no se puede cambiar online. Escribile al negocio.',
    TURNO_NO_MODIFICABLE: 'Este turno ya no se puede modificar.',
    ENLACE_INVALIDO: 'El enlace no es válido o ya no está vigente.',
    NECESITA_NOTIFICACIONES: 'Primero activá las notificaciones en este celular.',
    OFERTA_NO_DISPONIBLE: 'Esa oferta ya no está disponible.',
    NEGOCIO_INEXISTENTE: 'No encontramos ese negocio.',
    FALTA_CONFIRMACION: 'Escribilo exactamente como se pide para confirmar.',
    NO_AUTORIZADO: 'No tenés permiso para hacer eso.',
    YA_TENES_NEGOCIO: 'Tu cuenta ya está en un negocio. Para sumarte a otro, usá otro email.',
    YA_TIENE_ACCESO: 'Esa persona ya entra con su usuario.',
    INVITACION_INVALIDA: 'Este enlace venció o ya se usó. Pedile uno nuevo a quien te invitó.',
    DIRECCION_INVALIDA: 'La dirección sólo puede tener letras sin acentos, números y guiones (3 a 40).',
    DIRECCION_EN_USO: 'Esa dirección ya está en uso. Probá con otra.',
    DIRECCION_RESERVADA: 'Esa dirección está reservada. Probá con otra.',
    FUERA_DE_HORARIO: 'Está fuera del horario de atención. Marcá "Fuera de horario" si igual querés agendarlo.',
    HORARIO_OCUPADO: 'Ese horario ya está ocupado.',
    TURNO_AUN_NO_EMPEZO: 'Ese turno todavía no empezó.',
    MEDIO_INVALIDO: 'Elegí cómo pagó.',
    MONTO_INVALIDO: 'Revisá el monto.',
    PRECIO_INVALIDO: 'Revisá los precios.',
    ALIAS_INVALIDO: 'El alias tiene que tener de 6 a 20 letras, números o puntos, o el CVU 22 números.',
    ELEGI_AL_MENOS_UN_SERVICIO: 'Elegí al menos un servicio.',
    ELEGI_AL_MENOS_UN_PROFESIONAL: 'Elegí al menos un profesional.',
    DEBE_QUEDAR_UN_PROFESIONAL: 'Tiene que quedar al menos un profesional activo.',
    HORARIOS_SUPERPUESTOS: 'Hay franjas horarias que se superponen.',
    HORARIOS_INVALIDOS: 'Revisá los horarios: el fin tiene que ser después del inicio.',
    PLANTILLA_INVALIDA: 'Elegí un mensaje o escribí el tuyo (al menos 10 letras).',
    FALTA_DIRECCION_APP: 'Falta configurar la dirección de la app en el panel de la plataforma.',
    RANGO_INVALIDO: 'Revisá las fechas y horas.',
    RUTA_INVALIDA: 'No se pudo guardar la foto.',
    PROFESIONAL_INVALIDO: 'Ese profesional no es de tu negocio.',
    SERVICIO_INVALIDO: 'Ese servicio no es de tu negocio.',
    PUSH_NO_DISPONIBLE: 'Este celular no permite notificaciones desde el navegador. En iPhone: tocá Compartir → "Agregar a inicio" y abrí K-len desde ese ícono.',
    PUSH_DENEGADO: 'Las notificaciones están bloqueadas. Habilitalas en la configuración del navegador.',
    'Invalid login credentials': 'Email o contraseña incorrectos.',
    'Email not confirmed': 'Todavía no confirmaste tu email. Revisá tu casilla (y el correo no deseado).',
    'User already registered': 'Ese email ya tiene una cuenta. Entrá con tu contraseña.',
    'Password should be at least': 'La contraseña tiene que tener al menos 8 caracteres.',
    'rate limit': 'Demasiados intentos. Esperá unos minutos y probá de nuevo.',
    'Failed to fetch': 'No hay conexión. Revisá internet y probá de nuevo.'
  };
  function errMsg(e) {
    var m = (e && (e.message || e.error_description)) || String(e);
    for (var k in ERR) { if (m.indexOf(k) !== -1) return ERR[k]; }
    return 'Algo salió mal. Probá de nuevo en un momento.';
  }
  async function rpc(name, args) {
    var r = await sb.rpc(name, args || {});
    if (r.error) throw new Error(r.error.message);
    return r.data;
  }
  function photoUrl(path) { return path ? sb.storage.from(C.BUCKET || 'negocios').getPublicUrl(path).data.publicUrl : null; }

  // Fechas en la zona horaria del negocio
  var fmtCache = {};
  function fmt(opts) { var k = JSON.stringify(opts); return fmtCache[k] || (fmtCache[k] = new Intl.DateTimeFormat('es-AR', Object.assign({ timeZone: TZ }, opts))); }
  function hora(ts) { return fmt({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ts)); }
  function diaLargo(ts) {
    var p = {}; fmt({ weekday: 'long', day: 'numeric', month: 'numeric' }).formatToParts(new Date(ts)).forEach(function (x) { p[x.type] = x.value; });
    var s = p.weekday + ' ' + p.day + '/' + p.month; return s.charAt(0).toUpperCase() + s.slice(1);
  }
  function diaCorto(iso) { return fmt({ weekday: 'short' }).format(new Date(iso + 'T12:00:00Z')).replace('.', ''); }
  function hourOf(ts) { return +hora(ts).slice(0, 2); }
  function todayISO() { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date()); }
  function isoOf(ts) { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(ts)); }
  function addDays(iso, n) { var d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function tzOffsetMs(utcMs) {
    var p = {}; new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
      .formatToParts(new Date(utcMs)).forEach(function (x) { p[x.type] = x.value; });
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - utcMs;
  }
  // "2026-12-01" + "10:30" en la zona del negocio → ISO con zona
  function toTs(iso, hhmm) {
    var y = +iso.slice(0, 4), m = +iso.slice(5, 7), d = +iso.slice(8, 10), hh = +hhmm.slice(0, 2), mm = +hhmm.slice(3, 5);
    var guess = Date.UTC(y, m - 1, d, hh, mm);
    var ts = guess - tzOffsetMs(guess);
    var off2 = tzOffsetMs(ts);
    if (guess - off2 !== ts) ts = guess - off2; // cambio de horario de verano
    return new Date(ts).toISOString();
  }

  var RUBROS = { barberia: 'Barbería', peluqueria: 'Peluquería', unas: 'Uñas', estetica: 'Estética', cejas_pestanas: 'Cejas y pestañas', masajes: 'Masajes', spa: 'Spa', depilacion: 'Depilación', maquillaje: 'Maquillaje', tatuajes: 'Tatuajes', salud: 'Salud', psicologia: 'Psicología', nutricion: 'Nutrición', kinesiologia: 'Kinesiología', entrenamiento: 'Entrenamiento', clases: 'Clases', mascotas: 'Mascotas', canchas: 'Canchas', otro: 'Otro' };
  var ESTADOS = { pending: ['Pendiente', 'warn'], confirmed: ['Confirmado', 'ok'], completed: ['Realizado', 'ok'], no_show: ['No asistió', 'err'], cancelled_by_customer: ['Cancelado', 'off'], cancelled_by_admin: ['Cancelado por el negocio', 'off'] };

  var ICON = function (sz) { return '<svg aria-hidden="true" width="' + sz + '" height="' + sz + '" viewBox="0 0 100 100" style="flex:none"><rect width="100" height="100" rx="26" fill="#1A1530"/><rect x="17" y="22" width="66" height="62" rx="12" fill="none" stroke="#fff" stroke-width="6"/><path d="M29 22h42a12 12 0 0 1 12 12v4H17v-4a12 12 0 0 1 12-12z" fill="#FF7A59"/><rect x="31" y="13" width="7" height="17" rx="3.5" fill="#fff"/><rect x="62" y="13" width="7" height="17" rx="3.5" fill="#fff"/><path d="M38 48v26M40 62l13-13" stroke="#fff" stroke-width="7" stroke-linecap="round"/><path d="M44 65l7 8 15-18" stroke="#FF7A59" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>'; };
  var BACK = '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 18l-6-6 6-6"/></svg>';
  var EYE = '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  var SEARCH = '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#5E5878" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>';

  // Colores del negocio
  function shade(hex, f) {
    var m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return null;
    var n = parseInt(m[1], 16), r = n >> 16, g = n >> 8 & 255, b = n & 255;
    var t = function (c) { return Math.max(0, Math.min(255, Math.round(c * f))); };
    return '#' + ((1 << 24) + (t(r) << 16) + (t(g) << 8) + t(b)).toString(16).slice(1);
  }
  function lum(hex) { var n = parseInt(hex.slice(1), 16), c = [n >> 16, n >> 8 & 255, n & 255].map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
  function onColor(hex) { return lum(hex) > 0.45 ? '#1A1530' : '#FFFFFF'; }
  var ESTILOS = ['vibrante', 'fresco', 'nocturno', 'clasico'];
  // Colores y estilo: en <html> para la app, o en un elemento para la vista previa del panel
  function themeVars(el, primary, second) {
    var s = el.style, p = /^#[0-9a-f]{6}$/i.test(primary || '') ? primary : '#4B2FE0', q = /^#[0-9a-f]{6}$/i.test(second || '') ? second : '#FF7A59';
    s.setProperty('--accent', p); s.setProperty('--accent-dark', shade(p, 0.68)); s.setProperty('--on-accent', onColor(p));
    s.setProperty('--accent2', q); s.setProperty('--on-accent2', onColor(q));
    return p;
  }
  function setTheme(primary, second, estilo) {
    var p = themeVars(document.documentElement, primary, second);
    if (ESTILOS.indexOf(estilo) > 0) document.documentElement.setAttribute('data-estilo', estilo); else document.documentElement.removeAttribute('data-estilo');
    var meta = $('meta[name=theme-color]'); if (meta) meta.setAttribute('content', estilo === 'nocturno' ? '#121016' : p);
  }
  function initials(name) { return String(name || '?').trim().split(/\s+/).slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join(''); }
  function waLink(phone, text) {
    var d = String(phone || '').replace(/\D/g, '');
    if (d && d.indexOf('54') !== 0) d = '549' + d.replace(/^0/, '').replace(/^(\d{2,4})15/, '$1');
    return 'https://wa.me/' + d + (text ? '?text=' + encodeURIComponent(text) : '');
  }
  function link(slug, rest) { return (C.APP_URL || location.origin) + '/#/' + slug + (rest || ''); }

  // Vista: HTML + acciones por data-act
  var actions = {};
  function render(html, acts) { actions = acts || {}; app.innerHTML = html; marca(); window.scrollTo(0, 0); }
  // Logo de K-len que lleva al inicio, en todas las pantallas menos el inicio
  // (que ya lo muestra grande) y las que tienen el ícono grande arriba.
  function marca() {
    if (app.querySelector('.home, svg[width="64"], svg[width="56"]')) return;
    var a = document.createElement('a');
    a.className = 'kmark'; a.href = '#/'; a.setAttribute('aria-label', 'Ir al inicio de K-len');
    a.innerHTML = ICON(24) + '<span>K<i>-</i>len</span>';
    var head = app.querySelector('.head, .adm-head, .bizhead');
    if (head && head.classList.contains('head')) { head.appendChild(a); return; }
    if (head) { a.classList.add('sobre'); head.insertBefore(a, head.firstChild); return; }
    var bar = document.createElement('div'); bar.className = 'head kbar'; bar.appendChild(a);
    app.insertBefore(bar, app.firstChild);
  }
  app.addEventListener('click', function (e) {
    var t = e.target.closest('[data-act]'); if (!t || !app.contains(t)) return;
    var f = actions[t.getAttribute('data-act')]; if (f) { e.preventDefault(); f(t, e); }
  });
  // Copiar un alias o CVU con un toque, para pegarlo en Mercado Pago o en el banco
  async function copiar(txt) {
    try { await navigator.clipboard.writeText(txt); }
    catch (e) {
      var ta = document.createElement('textarea'); ta.value = txt; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (e2) { /* nada */ } ta.remove();
    }
    toast('Copiado: ' + txt + '. Pegalo en Mercado Pago o en tu banco.');
  }
  function copyBox(label, valor, extra) {
    return '<div class="copybox"><span class="small">' + esc(label) + '</span><div class="row-between" style="gap:10px"><b class="cbv">' + esc(valor) + '</b>' +
      '<button type="button" class="btn primary sm" data-copiar="' + esc(valor) + '">Copiar</button></div>' + (extra ? '<span class="small">' + extra + '</span>' : '') + '</div>';
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-copiar]'); if (!b) return;
    e.preventDefault(); copiar(b.getAttribute('data-copiar'));
    var t = b.textContent; b.textContent = '¡Copiado!'; setTimeout(function () { b.textContent = t; }, 1600);
  });
  app.addEventListener('click', function (e) {
    var b = e.target.closest('[data-eye]'); if (!b) return;
    var i = document.getElementById(b.getAttribute('data-eye')), show = i.type === 'password';
    i.type = show ? 'text' : 'password'; b.setAttribute('aria-pressed', String(show)); b.setAttribute('aria-label', show ? 'Ocultar contraseña' : 'Mostrar contraseña');
  });
  function loading() { app.innerHTML = '<div class="loading" role="status"><span class="spinner" aria-hidden="true"></span>Cargando…</div>'; }
  function fail(e, back) {
    render('<div class="pad top bottom"><p class="note err" role="alert">' + esc(typeof e === 'string' ? e : errMsg(e)) + '</p><a class="btn ghost sm" href="' + (back || '#/') + '">Volver</a></div>');
  }
  function pwField(id, label, ac) {
    return '<label class="field">' + label + '<span class="pw"><input type="password" id="' + id + '" autocomplete="' + ac + '" minlength="8" required><button type="button" class="pw-eye" data-eye="' + id + '" aria-label="Mostrar contraseña" aria-pressed="false">' + EYE + '</button></span></label>';
  }
  function sheet(html, acts) {
    var bg = document.createElement('div'); bg.className = 'sheet-bg';
    bg.innerHTML = '<div class="sheet" role="dialog" aria-modal="true">' + html + '</div>';
    document.body.appendChild(bg);
    var close = function () { bg.remove(); document.removeEventListener('keydown', onKey); };
    var onKey = function (e) { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    bg.addEventListener('click', function (e) {
      if (e.target === bg) return close();
      var t = e.target.closest('[data-act]'); if (!t) return;
      var f = (acts || {})[t.getAttribute('data-act')]; if (f) { e.preventDefault(); f(t, close, bg); }
      else if (t.getAttribute('data-act') === 'close') close();
    });
    var first = bg.querySelector('input,select,textarea,button'); if (first) first.focus();
    return { el: bg, close: close };
  }

  // Turnos guardados en este celular (enlaces privados, sin cuenta)
  function myTokens() { return store.get('turnos', []); }
  function addToken(t, slug) { var l = myTokens().filter(function (x) { return x.t !== t; }); l.unshift({ t: t, s: slug }); store.set('turnos', l.slice(0, 50)); }
  function dropToken(t) { store.set('turnos', myTokens().filter(function (x) { return x.t !== t; })); }

  // Notificaciones push
  function b64ToUint8(b64) { var p = '='.repeat((4 - b64.length % 4) % 4), s = atob((b64 + p).replace(/-/g, '+').replace(/_/g, '/')), a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }
  // La clave pública de las notificaciones se guarda en la base (config_publica): así se puede
  // cambiar sin publicar la app de nuevo. Se recuerda en el celular para la próxima vez.
  C.VAPID_PUBLIC_KEY = C.VAPID_PUBLIC_KEY || store.get('vapid') || '';
  var vapidListo = (async function () {
    try { var k = await rpc('config_publica'); if (k && k.vapid_public) { C.VAPID_PUBLIC_KEY = k.vapid_public; store.set('vapid', k.vapid_public); } } catch (e) { /* sin conexión: queda la guardada */ }
  })();
  function pushSupported() { return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && !!C.VAPID_PUBLIC_KEY; }
  async function pushEndpoint() {
    try { var reg = await navigator.serviceWorker.getRegistration(); var sub = reg && await reg.pushManager.getSubscription(); return sub ? sub.endpoint : null; } catch (e) { return null; }
  }
  async function pushSubscribe() {
    await vapidListo;
    if (!pushSupported()) throw new Error('PUSH_NO_DISPONIBLE');
    var perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error('PUSH_DENEGADO');
    var reg = await navigator.serviceWorker.ready;
    var sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToUint8(C.VAPID_PUBLIC_KEY) });
    var j = sub.toJSON();
    return { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth };
  }

  // ------------------------------------------------------------------
  // Inicio: logo al centro y buscador
  // ------------------------------------------------------------------
  function clientNav(cur) {
    return '<nav class="nav" aria-label="Secciones"><a href="#/" ' + (cur === 'inicio' ? 'aria-current="page"' : '') + '>Inicio</a><a href="#/mis-turnos" ' + (cur === 'mis' ? 'aria-current="page"' : '') + '>Mis turnos</a></nav>';
  }
  function viewInicio() {
    setTheme();
    document.title = 'K-len · Reservá tu turno';
    render('<div class="home">' + ICON(88).replace('style="flex:none"', 'class="home-icon"') +
      '<h1 class="home-word">K<i>-</i>len</h1><p class="sub">Reservá tu turno en segundos</p>' +
      '<label class="search">' + SEARCH + '<input type="search" id="q" placeholder="Buscá un negocio o servicio" aria-label="Buscar negocio o servicio" autocomplete="off"></label>' +
      '<p class="small center" id="hint">Por ejemplo: corte, masajes, uñas, nutrición</p>' +
      '<div id="res" class="stack" style="width:100%"></div>' +
      '<div class="home-dueno"><p class="small">¿Tenés un negocio?</p><div class="home-dueno-btns">' +
      '<a class="btn primary sm" href="#/entrar">Entrar a mi panel</a><a class="btn outline sm" href="/negocios/">Sumarlo a K-len</a></div></div>' +
      '<p class="credito">Desarrollado por <b>RG Desarrollos</b></p></div>' + clientNav('inicio'));
    var q = $('#q'), timer, seq = 0;
    q.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(async function () {
        var text = q.value.trim(), my = ++seq, res = $('#res');
        $('#hint').hidden = !!text;
        if (text.length < 2) { res.innerHTML = ''; return; }
        try {
          var list = await rpc('buscar_negocios', { p_texto: text, p_rubro: null });
          if (my !== seq) return;
          res.innerHTML = list.length ? list.map(function (b) {
            var lg = photoUrl(b.logo);
            return '<a class="bizcard" href="#/' + esc(b.slug) + '"><span class="ini sm" style="' + (lg ? 'background-image:url(&quot;' + esc(lg) + '&quot;);color:transparent' : 'background:var(--brand);color:#fff') + '">' + esc(initials(b.nombre)) + '</span>' +
              '<span style="display:flex;flex-direction:column;gap:2px;flex:1;min-width:0"><b style="font-size:16px">' + esc(b.nombre) + '</b><span class="small">' + esc(RUBROS[b.rubro] || '') + (b.direccion ? ' · ' + esc(b.direccion) : '') + '</span></span></a>';
          }).join('') : '<p class="small center">No encontramos negocios con esa búsqueda.</p>';
        } catch (e) { res.innerHTML = '<p class="note err">' + esc(errMsg(e)) + '</p>'; }
      }, 250);
    });
  }

  // ------------------------------------------------------------------
  // Página del negocio y reserva
  // ------------------------------------------------------------------
  var R = null; // estado de la reserva en curso
  async function viewNegocio(slug) {
    var H = location.hash;
    if (!R || R.slug !== slug || (R.step === 'servicio' && Date.now() - R.t > 60000)) {
      loading();
      var b;
      try { b = await rpc('negocio_bundle', { p_slug: slug }); }
      catch (e) { return H === location.hash && fail(e); }
      if (H !== location.hash) return;
      R = { slug: slug, b: b, pro: null, step: 'servicio', t: Date.now() };
    }
    var n = R.b.negocio; setTheme(n.color_principal, n.color_texto, n.estilo);
    document.title = n.nombre + ' · Reservá tu turno';
    if (R.step === 'horario') return stepHorario();
    if (R.step === 'datos') return stepDatos();
    if (R.step === 'listo') return stepListo();
    stepServicio();
  }
  function prosFor(svcId) { return R.b.profesionales.filter(function (p) { return !p.servicios.length || p.servicios.indexOf(svcId) !== -1; }); }
  function stepServicio() {
    var n = R.b.negocio, cover = photoUrl(n.portada), logo = photoUrl(n.logo), pros = R.b.profesionales;
    var svcs = R.b.servicios.filter(function (s) { return R.pro ? prosFor(s.id).some(function (p) { return p.id === R.pro; }) : prosFor(s.id).length; });
    var html = '<header class="bizhead' + (cover ? ' has-cover' : '') + '"' + (cover ? ' style="background-image:linear-gradient(rgba(10,8,25,.15),rgba(10,8,25,.72)),url(&quot;' + esc(cover) + '&quot;)"' : '') + '>' +
      '<div style="display:flex;align-items:center;gap:14px"><div class="ini" aria-hidden="true"' + (logo ? ' style="background-image:url(&quot;' + esc(logo) + '&quot;);color:transparent"' : '') + '>' + esc(initials(n.nombre)) + '</div>' +
      '<div style="min-width:0"><h1 style="margin:0;font-size:23px">' + esc(n.nombre) + '</h1><p style="margin:2px 0 0;font-size:14px;opacity:.92">' + esc(RUBROS[n.rubro] || '') + (n.direccion ? ' · ' + esc(n.direccion) : '') + '</p></div></div></header><div class="stripes" aria-hidden="true"></div>' +
      '<div class="pad" style="padding-top:18px">';
    if (n.descripcion) html += '<p class="sub" style="font-size:14px">' + esc(n.descripcion) + '</p>';
    if (!n.reservas_habilitadas) {
      html += '<p class="note warn">Por ahora este negocio no está tomando reservas online.</p>';
    } else {
      html += '<h2 class="h1">' + (n.rubro === 'canchas' ? '¿Qué querés reservar?' : '¿Qué te querés hacer?') + '</h2>';
      if (pros.length > 1) {
        html += '<div class="stack" style="gap:8px"><p class="label">' + (n.rubro === 'canchas' ? '¿Qué cancha?' : '¿Con quién?') + '</p><div class="chips">' +
          '<button type="button" class="chip" data-act="pro" data-id="" aria-pressed="' + (!R.pro) + '">Cualquiera</button>' +
          pros.map(function (p) { return '<button type="button" class="chip" data-act="pro" data-id="' + p.id + '" aria-pressed="' + (R.pro === p.id) + '">' + esc(p.nombre) + '</button>'; }).join('') + '</div></div>';
      }
      html += svcs.length ? svcs.map(function (s) {
        return '<button type="button" class="svc" data-act="svc" data-id="' + s.id + '"><span><span class="n">' + esc(s.nombre) + '</span><span class="d">' + s.duracion_min + ' min' + (s.sena ? ' · seña ' + money(s.sena) : '') + (s.descripcion ? ' · ' + esc(s.descripcion) : '') + '</span></span><span class="p">' + (Number(s.precio) > 0 ? money(s.precio) : '') + '</span></button>';
      }).join('') : '<p class="note warn">Este negocio todavía no cargó servicios para reservar online.</p>';
    }
    if (n.fidelidad) html += '<p class="small">Fidelidad: cada ' + n.fidelidad.cada + ' visitas, ' + esc(n.fidelidad.premio || 'un beneficio') + '.</p>';
    var links = '';
    if (n.whatsapp) links += '<a class="btn outline sm" href="' + esc(waLink(n.whatsapp, 'Hola ' + n.nombre + '! Te escribo desde K-len.')) + '" target="_blank" rel="noopener">Consultar por WhatsApp</a>';
    if (n.instagram) links += '<a class="btn ghost sm" href="https://instagram.com/' + esc(String(n.instagram).replace(/^@/, '')) + '" target="_blank" rel="noopener">Instagram</a>';
    html += links + '<p class="powered">Reservas con <b>K-len</b> · <a href="#/">ver otros negocios</a><br>Desarrollado por <b>RG Desarrollos</b></p></div>' + clientNav('');
    render(html, {
      pro: function (t) { R.pro = t.getAttribute('data-id') || null; stepServicio(); },
      svc: function (t) { R.svc = R.b.servicios.filter(function (s) { return s.id === t.getAttribute('data-id'); })[0]; R.step = 'horario'; R.fecha = null; R.inicio = null; stepHorario(); }
    });
  }
  async function stepHorario() {
    var n = R.b.negocio, s = R.svc, desde = todayISO(), dias = Math.min(Math.max(n.dias_hacia_adelante || 14, 1), 60);
    var proName = R.pro ? R.b.profesionales.filter(function (p) { return p.id === R.pro; })[0].nombre : null;
    render('<div class="head"><button type="button" class="back" data-act="back" aria-label="Volver">' + BACK + '</button><span class="step">Paso 2 de 3</span></div>' +
      '<div class="pad"><div><h1 class="h1">Elegí día y horario</h1><p class="sub">' + esc(s.nombre) + ' · ' + s.duracion_min + ' min' + (proName ? (R && R.b && R.b.negocio.rubro === 'canchas' ? ' · ' : ' · con ') + esc(proName) : '') + '</p></div>' +
      '<div class="days" id="days" role="group" aria-label="Días"><div class="loading" style="min-height:68px"><span class="spinner"></span></div></div><div id="slots" class="stack"></div></div>' +
      '<div class="foot"><button type="button" class="btn primary" data-act="next" id="next" disabled>Elegí un horario</button></div>', {
      back: function () { R.step = 'servicio'; stepServicio(); },
      next: function () { if (R.inicio) { R.step = 'datos'; stepDatos(); } }
    });
    try {
      var list = await rpc('dias_disponibles', { p_slug: R.slug, p_service_id: s.id, p_professional_id: R.pro, p_desde: desde, p_hasta: addDays(desde, dias - 1) });
      if (!$('#days')) return;
      var avail = list.filter(function (d) { return d.horarios > 0; });
      if (!R.fecha) R.fecha = avail.length ? avail[0].fecha : null;
      $('#days').innerHTML = list.map(function (d) {
        return '<button type="button" class="day" data-d="' + d.fecha + '" aria-pressed="' + (d.fecha === R.fecha) + '"' + (d.horarios ? '' : ' disabled') + '><span class="t">' + (d.fecha === desde ? 'Hoy' : esc(diaCorto(d.fecha))) + '</span><span class="b">' + (+d.fecha.slice(8)) + '</span></button>';
      }).join('');
      $$('#days .day').forEach(function (b) { b.onclick = function () { R.fecha = b.getAttribute('data-d'); R.inicio = null; $$('#days .day').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); }); loadSlots(); }; });
      var sel = $('#days [aria-pressed="true"]'); if (sel) sel.scrollIntoView({ block: 'nearest', inline: 'center' });
      if (!R.fecha) { $('#slots').innerHTML = '<p class="note warn">No hay horarios libres en los próximos días. Escribile al negocio por WhatsApp.</p>'; return; }
      loadSlots();
    } catch (e) { if ($('#days')) $('#days').innerHTML = '<p class="note err">' + esc(errMsg(e)) + '</p>'; }
  }
  async function loadSlots() {
    var box = $('#slots'); if (!box) return; box.innerHTML = '<div class="loading" style="min-height:80px"><span class="spinner"></span></div>';
    updateNext();
    try {
      var hs = await rpc('horarios_disponibles', { p_slug: R.slug, p_service_id: R.svc.id, p_professional_id: R.pro, p_fecha: R.fecha });
      if (!document.body.contains(box)) return;
      var am = hs.filter(function (h) { return hourOf(h) < 13; }), pm = hs.filter(function (h) { return hourOf(h) >= 13; });
      var grp = function (title, arr) { return arr.length ? '<p class="label">' + title + '</p><div class="grid4">' + arr.map(function (h) { return '<button type="button" class="slot" data-h="' + h + '" aria-pressed="' + (R.inicio === h) + '">' + hora(h) + '</button>'; }).join('') + '</div>' : ''; };
      box.innerHTML = hs.length ? grp('Mañana', am) + grp('Tarde', pm) + '<p class="small">Sólo se muestran los horarios libres.</p>' : '<p class="note warn">Ese día ya no quedan horarios. Probá otro.</p>';
      $$('#slots .slot').forEach(function (b) { b.onclick = function () { R.inicio = b.getAttribute('data-h'); $$('#slots .slot').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); }); updateNext(); }; });
    } catch (e) { box.innerHTML = '<p class="note err">' + esc(errMsg(e)) + '</p>'; }
  }
  function updateNext() { var b = $('#next'); if (!b) return; b.disabled = !R.inicio; b.textContent = R.inicio ? 'Continuar · ' + diaLargo(R.inicio) + ' ' + hora(R.inicio) : 'Elegí un horario'; }
  function stepDatos() {
    var me = store.get('cliente', {}), s = R.svc;
    render('<div class="head"><button type="button" class="back" data-act="back" aria-label="Volver">' + BACK + '</button><span class="step">Paso 3 de 3</span></div>' +
      '<form class="pad" id="f" novalidate><h1 class="h1">Tus datos</h1>' +
      '<div class="card row-between"><div><b style="font-size:17px">' + esc(s.nombre) + '</b><p class="sub">' + esc(diaLargo(R.inicio)) + ' · ' + hora(R.inicio) + '</p><p class="small">' + esc(R.b.negocio.nombre) + '</p></div><b style="font-size:17px">' + (Number(s.precio) > 0 ? money(s.precio) : '') + '</b></div>' +
      '<label class="field">Nombre<input type="text" id="nom" autocomplete="name" maxlength="80" required value="' + esc(me.nombre || '') + '"></label>' +
      '<label class="field">Teléfono con WhatsApp<input type="tel" id="tel" autocomplete="tel" inputmode="tel" required placeholder="Ej.: 11 2345 6789" value="' + esc(me.tel || '') + '"></label>' +
      '<label class="field">Comentario (opcional)<input type="text" id="nota" maxlength="500"></label>' +
      '<label class="check"><input type="checkbox" id="priv"><span>Acepto que se guarden mi nombre y teléfono para gestionar mis turnos. <a href="#/privacidad" target="_blank">Aviso de privacidad</a></span></label>' +
      '<p class="note err" id="err" role="alert" hidden></p>' +
      '<div class="foot" style="margin:auto -20px 0"><button type="submit" class="btn cta" id="ok">Confirmar reserva</button><p class="small center">No hace falta crear una cuenta.</p></div></form>', {
      back: function () { R.step = 'horario'; stepHorario(); }
    });
    $('#f').onsubmit = async function (ev) {
      ev.preventDefault();
      var err = $('#err'), btn = $('#ok'), nom = $('#nom').value.trim(), tel = $('#tel').value.trim();
      if (nom.length < 2) { err.textContent = ERR.NOMBRE_INVALIDO; err.hidden = false; return $('#nom').focus(); }
      if (tel.replace(/\D/g, '').length < 8) { err.textContent = ERR.TELEFONO_INVALIDO; err.hidden = false; return $('#tel').focus(); }
      if (!$('#priv').checked) { err.textContent = ERR.FALTA_CONSENTIMIENTO; err.hidden = false; return; }
      err.hidden = true; btn.disabled = true; btn.textContent = 'Reservando…';
      try {
        var telN = tel.replace(/\D/g, ''); if (telN.indexOf('54') !== 0) telN = '549' + telN.replace(/^0/, '').replace(/^(\d{2,4})15/, '$1');
        var r = await rpc('reservar', { p_slug: R.slug, p_service_id: R.svc.id, p_professional_id: R.pro, p_inicio: R.inicio, p_nombre: nom, p_telefono: telN, p_email: null, p_nota: $('#nota').value.trim() || null, p_acepta_privacidad: true });
        store.set('cliente', { nombre: nom, tel: tel });
        addToken(r.token, R.slug);
        R.res = r; R.res.nota = $('#nota').value.trim(); R.res.nombre = nom; R.step = 'listo'; stepListo();
      } catch (e) {
        err.textContent = errMsg(e); err.hidden = false; btn.disabled = false; btn.textContent = 'Confirmar reserva';
        if (/HORARIO_NO_DISPONIBLE/.test(e.message)) { R.inicio = null; }
      }
    };
  }
  function ics(r, negocio) {
    var f = function (ts) { return new Date(ts).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); };
    var body = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//K-len//ES', 'BEGIN:VEVENT', 'UID:' + r.id + '@k-len', 'DTSTAMP:' + f(Date.now()), 'DTSTART:' + f(r.inicio), 'DTEND:' + f(r.fin),
      'SUMMARY:' + (r.servicio + ' · ' + negocio.nombre).replace(/[,;]/g, ' '), 'DESCRIPTION:Gestioná tu turno: ' + link(negocio.slug, '/turno/' + r.token), 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([body], { type: 'text/calendar' })); a.download = 'turno-' + negocio.slug + '.ics';
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function stepListo() {
    var r = R.res, n = R.b.negocio;
    var wa = 'Hola ' + n.nombre + '! Reservé un turno por K-len:\n• Nombre: ' + r.nombre + '\n• Servicio: ' + r.servicio + '\n• Con: ' + r.profesional + '\n• Día: ' + diaLargo(r.inicio) + '\n• Hora: ' + hora(r.inicio) + (r.nota ? '\n• Nota: ' + r.nota : '');
    render('<div class="pad top bottom"><div class="note ok" role="status" style="font-weight:600;font-size:16px">' + (r.estado === 'pending' ? '¡Listo! Tu pedido de turno quedó registrado. El negocio lo va a confirmar.' : '¡Listo! Tu turno quedó reservado.') + '</div>' +
      '<div class="card stack" style="gap:6px"><span class="small">' + esc(n.nombre) + '</span><span class="display" style="font-size:30px;font-weight:700">' + esc(diaLargo(r.inicio)) + ' · ' + hora(r.inicio) + '</span><span>' + esc(r.servicio) + (R && R.b && R.b.negocio.rubro === 'canchas' ? ' · ' : ' · con ') + esc(r.profesional) + '</span>' + (Number(r.precio) > 0 ? '<span class="small">' + money(r.precio) + '</span>' : '') + '</div>' +
      (r.sena ? '<div class="note warn stack" style="gap:10px"><span>Este servicio pide una seña de <b>' + money(r.sena) + '</b>.' + (r.alias_sena || r.link_sena ? '' : ' El negocio te va a pasar cómo pagarla.') + '</span>' +
        (r.alias_sena ? copyBox('Transferí la seña a', r.alias_sena, 'Tocá Copiar, abrí Mercado Pago o tu banco y pegalo en "Transferir".') : '') +
        (r.link_sena ? '<a class="btn ghost sm" href="' + esc(r.link_sena) + '" target="_blank" rel="noopener">' + (r.alias_sena ? 'O pagá con link' : 'Pagar la seña') + '</a>' : '') + '</div>' : '') +
      (n.whatsapp ? '<a class="btn wa sm" target="_blank" rel="noopener" href="' + esc(waLink(n.whatsapp, wa)) + '">Avisar también al negocio por WhatsApp</a>' : '') +
      '<button type="button" class="btn ghost sm" data-act="ics">Agregar a mi calendario</button>' +
      (n.lista_espera_activa ? '<div class="card stack"><b>¿Querés venir antes?</b><span class="small">Si alguien cancela ese día, te avisamos al celular y te ofrecemos el horario primero.</span><button type="button" class="btn outline sm" data-act="early">Avisarme si se libera un turno antes</button></div>' : '') +
      '<a class="btn primary sm" href="#/mis-turnos">Ver mis turnos</a>' +
      '<p class="small center">Podés cambiar o cancelar tu turno desde "Mis turnos" en este celular. Guardá también el enlace del calendario.</p></div>' + clientNav(''), {
      ics: function () { ics(r, n); },
      early: async function (t) {
        t.disabled = true;
        try { var s = await pushSubscribe(); await rpc('registrar_push', { p_token: r.token, p_endpoint: s.endpoint, p_p256dh: s.p256dh, p_auth: s.auth }); await rpc('preferencia_adelanto', { p_token: r.token, p_activar: true }); t.textContent = 'Listo: te avisamos si se libera antes'; }
        catch (e) { t.disabled = false; toast(errMsg(e)); }
      }
    });
  }

  // ------------------------------------------------------------------
  // Mis turnos
  // ------------------------------------------------------------------
  async function viewMisTurnos(hl) {
    setTheme(); document.title = 'Mis turnos · K-len';
    var toks = myTokens().map(function (x) { return x.t; });
    if (!toks.length) {
      return render('<div class="pad top bottom"><h1 class="h1">Mis turnos</h1><p class="sub">Todavía no reservaste desde este celular.</p><p class="small">Si reservaste desde otro lado, abrí el enlace que te mandó el negocio y el turno aparece acá.</p><a class="btn primary sm" href="#/">Buscar un negocio</a></div>' + clientNav('mis'));
    }
    loading();
    var rows, H = location.hash;
    try { rows = await rpc('mis_turnos', { p_tokens: toks }); } catch (e) { return H === location.hash && fail(e); }
    if (H !== location.hash) return;
    var now = Date.now();
    var act = rows.filter(function (r) { return r.debe_elegir_horario || ((r.estado === 'pending' || r.estado === 'confirmed') && new Date(r.fin) > now); }).reverse();
    var hist = rows.filter(function (r) { return act.indexOf(r) === -1; });
    var card = function (r) {
      var st = ESTADOS[r.estado] || [r.estado, 'off'], o = r.oferta;
      var h = '<article class="card stack" id="t-' + esc(r.token.slice(0, 12)) + '" style="border-radius:18px;' + (hl === r.token ? 'border:2px solid var(--accent)' : '') + '">' +
        '<div class="row-between" style="align-items:flex-start"><div style="min-width:0"><a class="small" href="#/' + esc(r.slug) + '"><b>' + esc(r.negocio) + '</b></a><p class="small">' + esc(diaLargo(r.inicio)) + '</p><span class="display" style="font-size:30px;font-weight:700">' + hora(r.inicio) + '</span><p style="margin:0;font-size:15px">' + esc(r.servicio) + ' · con ' + esc(r.profesional) + '</p></div><span class="badge ' + st[1] + '">' + st[0] + '</span></div>';
      if (o && o.tipo === 'advance') h += '<div class="note ok"><b>Se liberó un turno antes:</b> ' + esc(diaLargo(o.inicio_propuesto)) + ' a las ' + hora(o.inicio_propuesto) + '. Responde antes de las ' + hora(o.vence) + '.</div><div class="grid2"><button type="button" class="btn primary sm" data-act="ofr" data-tok="' + esc(r.token) + '" data-ok="1">Adelantar</button><button type="button" class="btn ghost sm" data-act="ofr" data-tok="' + esc(r.token) + '" data-ok="0">Mantener</button></div>';
      if (o && o.tipo === 'proposal') h += '<div class="note warn"><b>El negocio te propone otro horario:</b> ' + esc(diaLargo(o.inicio_propuesto)) + ' a las ' + hora(o.inicio_propuesto) + '.</div><div class="grid2"><button type="button" class="btn primary sm" data-act="ofr" data-tok="' + esc(r.token) + '" data-ok="1">Aceptar</button><button type="button" class="btn ghost sm" data-act="ofr" data-tok="' + esc(r.token) + '" data-ok="0">No me sirve</button></div>';
      if (r.debe_elegir_horario) h += '<p class="note warn">El negocio tuvo que suspender este turno. Elegí otro horario sin costo.</p><button type="button" class="btn primary sm" data-act="mover" data-tok="' + esc(r.token) + '">Elegir otro horario</button>';
      else if (r.puede_reprogramar || r.puede_cancelar) {
        h += '<div class="grid2">' + (r.puede_reprogramar ? '<button type="button" class="btn dark sm" data-act="mover" data-tok="' + esc(r.token) + '">Cambiar horario</button>' : '') +
          (r.puede_cancelar ? '<button type="button" class="btn ghost sm" style="color:var(--danger);border-color:var(--danger-line)" data-act="cancel" data-tok="' + esc(r.token) + '">Cancelar</button>' : '') + '</div>';
      }
      if ((r.estado === 'pending' || r.estado === 'confirmed') && !r.debe_elegir_horario) {
        h += '<label class="row-between" style="cursor:pointer"><span><b style="font-size:15px;display:block">Avisarme si se libera un turno antes</b><span class="small">Te llega una notificación al celular.</span></span><span class="switch"><input type="checkbox" data-early="' + esc(r.token) + '"' + (r.avisar_antes ? ' checked' : '') + ' aria-label="Avisarme si se libera un turno antes"><span></span></span></label>';
      }
      if (r.fidelidad_cada) h += '<p class="small">Fidelidad: llevás ' + (r.cortes_realizados % r.fidelidad_cada) + ' de ' + r.fidelidad_cada + ' visitas.</p>';
      if (r.estado === 'pending' || r.estado === 'confirmed') h += '<p class="small">Para cambios fuera de plazo, escribile al negocio.</p>';
      return h + '</article>';
    };
    var html = '<div class="pad top bottom"><h1 class="h1">Mis turnos</h1>' + (act.length ? act.map(card).join('') : '<p class="sub">No tenés turnos próximos.</p><a class="btn primary sm" href="#/">Reservar un turno</a>');
    if (hist.length) html += '<h2 class="h2" style="margin-top:10px">Historial</h2>' + hist.slice(0, 20).map(function (r) {
      var st = ESTADOS[r.estado] || [r.estado, 'off'];
      return '<div class="card tight row-between"><div style="min-width:0"><b style="font-size:14px">' + esc(r.negocio) + '</b><p class="small">' + esc(diaLargo(r.inicio)) + ' · ' + hora(r.inicio) + ' · ' + esc(r.servicio) + '</p></div><span class="badge ' + st[1] + '">' + st[0] + '</span></div>';
    }).join('') + '<button type="button" class="btn link" data-act="limpiar">Borrar el historial de este celular</button>';
    html += '<div class="note ok" style="background:#fff;color:var(--soft);border:1px dashed var(--line2)"><b>Tip:</b> agregá K-len a la pantalla de inicio para abrirla como una app.</div></div>' + clientNav('mis');
    render(html, {
      cancel: function (t) {
        var tok = t.getAttribute('data-tok');
        sheet('<h2 class="h2">¿Cancelar el turno?</h2><p class="sub">El horario queda libre para otra persona.</p><button type="button" class="btn danger" data-act="si">Sí, cancelar</button><button type="button" class="btn ghost" data-act="close">No, volver</button>', {
          si: async function (b, close) { b.disabled = true; try { await rpc('cancelar_turno', { p_token: tok }); close(); toast('Turno cancelado.'); viewMisTurnos(); } catch (e) { close(); toast(errMsg(e)); } }
        });
      },
      mover: function (t) { pickerMover(t.getAttribute('data-tok')); },
      ofr: async function (t) {
        t.disabled = true;
        try { var r = await rpc('responder_oferta_de_mi_turno', { p_token: t.getAttribute('data-tok'), p_acepta: t.getAttribute('data-ok') === '1' }); toast(r.result === 'aceptada' ? '¡Listo! Tu turno se movió.' : r.result === 'rechazada' ? 'Perfecto, mantenés tu turno.' : 'La oferta ya no está disponible.'); viewMisTurnos(); }
        catch (e) { t.disabled = false; toast(errMsg(e)); }
      },
      limpiar: function () { var keep = act.map(function (r) { return r.token; }); store.set('turnos', myTokens().filter(function (x) { return keep.indexOf(x.t) !== -1; })); viewMisTurnos(); }
    });
    $$('[data-early]').forEach(function (inp) {
      inp.onchange = async function () {
        var tok = inp.getAttribute('data-early'), on = inp.checked;
        try { if (on) { var s = await pushSubscribe(); await rpc('registrar_push', { p_token: tok, p_endpoint: s.endpoint, p_p256dh: s.p256dh, p_auth: s.auth }); } await rpc('preferencia_adelanto', { p_token: tok, p_activar: on }); toast(on ? 'Te avisamos si se libera un turno antes.' : 'Listo, no te avisamos.'); }
        catch (e) { inp.checked = !on; toast(errMsg(e)); }
      };
    });
    if (hl) { var el = $('#t-' + hl.slice(0, 12)); if (el) el.scrollIntoView({ block: 'center' }); }
  }
  function pickerMover(tok) {
    var d0 = todayISO(), sel = d0, inicio = null;
    var days = []; for (var i = 0; i < 14; i++) days.push(addDays(d0, i));
    var sh = sheet('<h2 class="h2">Elegí otro horario</h2><div class="days">' + days.map(function (d) { return '<button type="button" class="day" data-act="d" data-d="' + d + '" aria-pressed="' + (d === sel) + '"><span class="t">' + (d === d0 ? 'Hoy' : esc(diaCorto(d))) + '</span><span class="b">' + (+d.slice(8)) + '</span></button>'; }).join('') + '</div><div id="pk" class="stack"></div><button type="button" class="btn primary" data-act="ok" id="pkok" disabled>Elegí un horario</button><button type="button" class="btn ghost" data-act="close">Volver</button>', {
      d: function (b) { sel = b.getAttribute('data-d'); inicio = null; $$('.sheet .day').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); }); load(); },
      h: function (b) { inicio = b.getAttribute('data-h'); $$('.sheet .slot').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); }); var ok = $('#pkok'); ok.disabled = false; ok.textContent = 'Pasar a ' + diaLargo(inicio) + ' ' + hora(inicio); },
      ok: async function (b, close) { if (!inicio) return; b.disabled = true; try { await rpc('reprogramar_turno', { p_token: tok, p_nuevo_inicio: inicio }); close(); toast('¡Listo! Cambiaste tu turno.'); viewMisTurnos(tok); } catch (e) { b.disabled = false; toast(errMsg(e)); load(); } }
    });
    async function load() {
      var box = $('#pk', sh.el); box.innerHTML = '<div class="loading" style="min-height:60px"><span class="spinner"></span></div>';
      try {
        var hs = await rpc('horarios_para_mi_turno', { p_token: tok, p_fecha: sel });
        box.innerHTML = hs.length ? '<div class="grid4">' + hs.map(function (h) { return '<button type="button" class="slot" data-act="h" data-h="' + h + '" aria-pressed="false">' + hora(h) + '</button>'; }).join('') + '</div>' : '<p class="small">No hay horarios libres ese día.</p>';
      } catch (e) { box.innerHTML = '<p class="note err">' + esc(errMsg(e)) + '</p>'; }
    }
    load();
  }

  // Enlace privado de un turno (lo manda el negocio o llega por WhatsApp)
  function viewTurnoLink(slug, tok) { addToken(tok, slug); location.replace('#/mis-turnos/' + encodeURIComponent(tok)); }

  // Oferta por enlace (notificación de "se liberó un turno")
  async function viewOferta(slug, tok) {
    loading();
    var o, H = location.hash; try { o = await rpc('ver_oferta', { p_token: tok }); } catch (e) { return H === location.hash && fail(e); }
    if (H !== location.hash) return;
    if (!o) return fail('El enlace no es válido o ya venció.');
    var vigente = o.estado === 'sent';
    render('<div class="pad top bottom"><p class="small">' + esc(o.negocio) + '</p><h1 class="h1">' + (o.tipo === 'proposal' ? 'Te proponen otro horario' : '¿Querés venir antes?') + '</h1>' +
      '<div class="card" style="display:grid;grid-template-columns:1fr 1fr;gap:12px;border-radius:18px"><div><p class="small">Tu turno actual</p><span class="display" style="font-size:26px;font-weight:600;color:var(--muted);text-decoration:line-through">' + (o.inicio_actual ? hora(o.inicio_actual) : '—') + '</span><p class="small">' + (o.inicio_actual ? esc(diaLargo(o.inicio_actual)) : '') + '</p></div>' +
      '<div><p class="small" style="color:var(--accent-dark);font-weight:600">Nuevo horario</p><span class="display" style="font-size:26px;font-weight:700;color:var(--accent)">' + hora(o.inicio_propuesto) + '</span><p class="small">' + esc(diaLargo(o.inicio_propuesto)) + '</p></div><span style="grid-column:1/-1">' + esc(o.servicio) + ' · con ' + esc(o.profesional) + '</span></div>' +
      (vigente ? '<p class="sub" style="font-size:14px">Lo guardamos para vos hasta las ' + hora(o.vence) + '. Si no respondés, conservás tu turno actual.</p><button type="button" class="btn primary" data-act="r" data-ok="1">Sí, pasar a las ' + hora(o.inicio_propuesto) + '</button><button type="button" class="btn ghost" data-act="r" data-ok="0">No, mantener mi turno</button>'
        : '<p class="note warn">Esta oferta ya no está disponible.</p>') +
      '<a class="btn link" href="#/mis-turnos">Ver mis turnos</a></div>', {
      r: async function (t) {
        $$('[data-act=r]').forEach(function (b) { b.disabled = true; });
        try { var r = await rpc('responder_oferta', { p_token: tok, p_acepta: t.getAttribute('data-ok') === '1' }); toast(r.result === 'aceptada' ? '¡Listo! Te esperamos a las ' + hora(o.inicio_propuesto) + '.' : r.result === 'rechazada' ? 'Perfecto, mantenés tu turno.' : 'La oferta ya no está disponible.'); location.hash = '#/mis-turnos'; }
        catch (e) { toast(errMsg(e)); $$('[data-act=r]').forEach(function (b) { b.disabled = false; }); }
      }
    });
  }

  function contacto() { return C.CONTACTO_EMAIL ? '<a href="mailto:' + esc(C.CONTACTO_EMAIL) + '">' + esc(C.CONTACTO_EMAIL) + '</a>' : 'el contacto que figura en la tienda'; }
  function viewEliminarCuenta() {
    setTheme(); document.title = 'Eliminar cuenta · K-len';
    render('<div class="head"><a class="back" href="#/" aria-label="Volver">' + BACK + '</a><span class="step">Eliminar cuenta</span></div><div class="pad bottom" style="font-size:15px;line-height:1.55">' +
      '<h1 class="h1">Cómo eliminar tu cuenta de K-len</h1>' +
      '<h2 class="h2">Si tenés un negocio</h2><ol style="margin:0;padding-left:20px"><li>Entrá al panel con tu email y contraseña.</li><li>Andá a <b>Ajustes</b> › <b>Cuenta</b> y tocá <b>Eliminar mi cuenta y mi negocio</b>.</li><li>Escribí ELIMINAR para confirmar.</li></ol>' +
      '<p>Se borran en el momento tu usuario, tu negocio, sus turnos, clientes, cobros, equipo, servicios y fotos. No guardamos copias, salvo los respaldos de seguridad, que se eliminan solos en un máximo de 30 días.</p>' +
      '<a class="btn primary sm" href="#/entrar">Entrar al panel</a>' +
      '<p>Si no podés entrar, escribinos a ' + contacto() + ' desde el email de tu cuenta y la eliminamos por vos.</p>' +
      '<h2 class="h2">Si sólo reservaste turnos</h2><p>No tenés cuenta en K-len. Para borrar tu nombre y teléfono de un negocio, pedíselo a ese negocio o escribinos a ' + contacto() + '. En tu celular, podés borrar tus turnos guardados desde "Mis turnos".</p></div>');
  }
  function viewPrivacidad() {
    setTheme();
    render('<div class="head"><a class="back" href="#/" aria-label="Volver">' + BACK + '</a><span class="step">Aviso de privacidad</span></div><div class="pad bottom" style="font-size:15px;line-height:1.55">' +
      '<h1 class="h1">Tus datos en K-len</h1>' +
      '<p>Cuando reservás un turno guardamos tu <b>nombre</b>, tu <b>teléfono</b> y, si lo escribís, un comentario. Los usamos sólo para gestionar tus turnos con ese negocio: confirmarlos, avisarte cambios y, si lo pedís, ofrecerte un horario que se libere.</p>' +
      '<p>Esos datos los ve <b>sólo el negocio</b> donde reservaste. Nunca se muestran en público ni se venden. El negocio es el responsable de la base de datos de sus clientes; K-len la guarda por cuenta del negocio.</p>' +
      '<p>No necesitás cuenta: en tu celular queda guardado un enlace privado para ver, cambiar o cancelar tus turnos. Si borrás los datos del navegador, el enlace se pierde pero el turno sigue vigente.</p>' +
      '<p>Si tenés un negocio en K-len, guardamos tu <b>email</b>, los datos de tu negocio y su agenda para darte el servicio. No los compartimos con terceros.</p>' +
      '<p>K-len es desarrollada por RG Desarrollos (Argentina).</p>' +
      '<p>Podés pedir acceso, corrección o eliminación de tus datos al negocio o escribiendo a ' + contacto() + '. Los negocios pueden eliminar su cuenta desde el panel (<a href="#/eliminar-cuenta">cómo hacerlo</a>). La Agencia de Acceso a la Información Pública, órgano de control de la Ley 25.326, atiende denuncias y reclamos relacionados con datos personales.</p>' +
      '<p class="small">Última actualización: diciembre de 2026.</p></div>');
  }

  // ------------------------------------------------------------------
  // Router
  // ------------------------------------------------------------------
  var RESERVED = ['mis-turnos', 'unirme', 'entrar', 'registro', 'nueva-clave', 'panel', 'plataforma', 'privacidad', 'eliminar-cuenta'];
  function route() {
    var raw = location.hash.replace(/^#\/?/, '');
    if (/access_token=|error_description=|type=recovery/.test(raw)) return; // lo procesa Supabase
    var p = raw.split('?')[0].split('/').filter(Boolean).map(function (x) { try { return decodeURIComponent(x); } catch (e) { return x; } });
    var K = window.KLEN;
    document.documentElement.classList.toggle('panel', p[0] === 'panel' || p[0] === 'plataforma');
    if (!p.length) return viewInicio();
    if (p[0] === 'mis-turnos') return viewMisTurnos(p[1]);
    if (p[0] === 'privacidad') return viewPrivacidad();
    if (p[0] === 'eliminar-cuenta') return viewEliminarCuenta();
    if (RESERVED.indexOf(p[0]) !== -1) { if (K.panelRoute) return K.panelRoute(p); return fail('No se pudo cargar el panel.'); }
    var slug = p[0].toLowerCase();
    if (p[1] === 'turno' && p[2]) return viewTurnoLink(slug, p[2]);
    if (p[1] === 'oferta' && p[2]) return viewOferta(slug, p[2]);
    R = null; // siempre datos frescos al entrar (precios, horarios, diseño)
    return viewNegocio(slug);
  }

  window.KLEN = {
    C: C, sb: sb, $: $, $$: $$, esc: esc, money: money, store: store, toast: toast, ERR: ERR, errMsg: errMsg, rpc: rpc, photoUrl: photoUrl,
    hora: hora, diaLargo: diaLargo, diaCorto: diaCorto, todayISO: todayISO, isoOf: isoOf, addDays: addDays, toTs: toTs,
    RUBROS: RUBROS, ESTADOS: ESTADOS, ICON: ICON, BACK: BACK, setTheme: setTheme, themeVars: themeVars, ESTILOS: ESTILOS, initials: initials, waLink: waLink, link: link,
    copyBox: copyBox, copiar: copiar, render: render, loading: loading, fail: fail, pwField: pwField, sheet: sheet, pushSubscribe: pushSubscribe, pushSupported: pushSupported, pushEndpoint: pushEndpoint,
    route: route, panelRoute: null
  };
  window.addEventListener('hashchange', route);
  window.addEventListener('load', function () {
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('/sw.js').catch(function () { /* sin sw */ });
  });
})();

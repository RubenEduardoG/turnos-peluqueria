// Prueba de punta a punta de la app web con Supabase simulado.
// Uso: node test/web/probar_app.js   (opcional: SHOTS=/tmp/capturas)
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', 'web');
const MOCK = fs.readFileSync(path.join(__dirname, 'mock-supabase.js'), 'utf8');
const QR = 'window.qrcode=function(){return{addData:function(){},make:function(){},createSvgTag:function(){return \'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>\'}}}';
const SHOTS = process.env.SHOTS;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };

let fallos = 0, oks = 0;
function check(cond, msg) { if (cond) { oks++; console.log('OK  ' + msg); } else { fallos++; console.log('FALLO  ' + msg); } }

// Las mismas cabeceras de seguridad que publica Cloudflare (web/_headers), así la prueba falla si algo choca con la CSP
const CSP = fs.readFileSync(path.join(ROOT, '_headers'), 'utf8').match(/Content-Security-Policy: (.+)/)[1].replace('http://localhost', '');
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end('no'); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Content-Security-Policy': CSP });
  // supabase-js se reemplaza por el simulador: sin esto la huella (SRI) lo bloquea, como debe ser
  if (p === '/index.html') return res.end(fs.readFileSync(f, 'utf8').replace(/ integrity="[^"]+"/, ''));
  fs.createReadStream(f).pipe(res);
});

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = 'http://localhost:' + server.address().port;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'America/Argentina/Buenos_Aires', locale: 'es-AR' });
  await ctx.route('https://cdn.jsdelivr.net/npm/@supabase/**', (r) => r.fulfill({ contentType: 'text/javascript', body: MOCK }));
  await ctx.route('https://cdn.jsdelivr.net/npm/qrcode-generator**', (r) => r.fulfill({ contentType: 'text/javascript', body: QR }));
  await ctx.route('https://fonts.googleapis.com/**', (r) => r.abort());
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED|net::/.test(m.text())) errores.push(m.text()); });
  const shot = async (n) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, n + '.png'), fullPage: true }); } };
  const wait = (ms) => page.waitForTimeout(ms);

  console.log('--- Cliente: buscar, reservar y gestionar');
  await page.goto(base + '/');
  await page.waitForSelector('#q');
  await page.evaluate(() => { window.__MOCKDB.svcs.forEach((x) => { x.deposit = 3000; }); window.__MOCKDB.shops[0].transfer_alias = 'barberia.martin'; });
  check(await page.isVisible('text=Reservá tu turno en segundos'), 'inicio limpio con el logo y el buscador');
  check((await page.locator('.bizcard').count()) === 0, 'sin negocios hasta que el cliente busca');
  await shot('01-inicio');
  await page.fill('#q', 'barb'); await page.waitForSelector('.bizcard');
  check((await page.locator('.bizcard').count()) === 1, 'el buscador encuentra la barbería');
  await page.click('.bizcard'); await page.waitForSelector('.svc');
  check((await page.textContent('h1')).includes('Barbería Martín'), 'abre la página del negocio');
  check((await page.locator('.svc').count()) === 3, 'muestra los 3 servicios');
  await page.click('[data-act=pro] >> text=Leo');
  check((await page.locator('.svc').count()) === 2, 'con Leo sólo aparecen los servicios que hace');
  await shot('02-negocio');
  await page.click('.svc >> nth=0'); await page.waitForSelector('.slot');
  await page.click('.slot >> nth=0');
  check(!(await page.isDisabled('#next')), 'al elegir horario se habilita continuar');
  await shot('03-horario');
  await page.click('#next'); await page.waitForSelector('#nom');
  await page.click('#ok'); check(await page.isVisible('#err'), 'pide nombre antes de reservar');
  await page.fill('#nom', 'Sofía'); await page.fill('#tel', '11 15 2345 6789'); await page.fill('#nota', 'degradé bajo');
  await page.click('#ok'); check((await page.textContent('#err')).includes('privacidad'), 'pide aceptar el aviso de privacidad');
  await page.check('#priv'); await page.click('#ok');
  await page.waitForSelector('text=Tu turno quedó reservado');
  const wa = await page.getAttribute('a.btn.wa', 'href');
  check(wa.startsWith('https://wa.me/5491122223333') && decodeURIComponent(wa).includes('Nota: degradé bajo'), 'mensaje de WhatsApp al negocio con todos los datos');
  check(await page.isVisible('.copybox >> text=barberia.martin'), 'muestra el alias para transferir la seña');
  await page.click('[data-copiar="barberia.martin"]'); await page.waitForSelector('text=Copiado: barberia.martin');
  check(true, 'con un toque copia el alias para pegarlo en Mercado Pago');
  await shot('04-listo');
  await page.evaluate(() => { window.__MOCKDB.svcs.forEach((x) => { x.deposit = null; }); });
  await page.waitForSelector('#toast', { state: 'hidden' });
  await page.click('text=Ver mis turnos'); await page.waitForSelector('article.card');
  check((await page.locator('article.card').count()) === 1, 'el turno aparece en Mis turnos sin cuenta');
  await shot('05-mis-turnos');
  await page.click('[data-act=mover]'); await page.waitForSelector('.sheet .day');
  for (let d = 0; d < 14; d++) {
    await page.click('.sheet .day >> nth=' + d);
    await page.waitForSelector('.sheet .slot, .sheet #pk .small');
    if (await page.locator('.sheet .slot').count()) break;
  }
  await page.click('.sheet .slot >> nth=0'); await page.click('#pkok'); await page.waitForSelector('text=Cambiaste tu turno');
  check(true, 'el cliente cambia su horario solo');
  await page.click('[data-act=cancel]'); await page.click('.sheet [data-act=si]'); await page.waitForSelector('text=Turno cancelado.');
  check(await page.isVisible('text=No tenés turnos próximos'), 'el cliente cancela y el turno pasa al historial');

  console.log('--- Panel: contraseña obligatoria');
  await page.goto(base + '/#/panel'); await page.waitForSelector('#em');
  check(page.url().endsWith('#/entrar'), 'sin sesión, el panel manda a entrar');
  await page.fill('#em', 'dueno@ejemplo.com'); await page.fill('#pw', 'mala12345'); await page.click('#go');
  await page.waitForSelector('#er:not([hidden])');
  check((await page.textContent('#er')).includes('incorrectos'), 'contraseña mala: no entra');
  await page.click('[data-eye=pw]'); check((await page.getAttribute('#pw', 'type')) === 'text', 'el ojito muestra la contraseña');
  await page.fill('#pw', 'clave1234'); await page.click('#go');
  await page.waitForSelector('.adm-head');
  check(await page.isVisible('text=turnos'), 'entra a la agenda del día');
  await shot('06-agenda');
  await page.click('[data-act=cobrar] >> nth=0'); await page.waitForSelector('.sheet #mt');
  await page.click('.sheet [data-m=mercado_pago]'); await page.click('.sheet [data-act=ok]');
  await page.waitForSelector('text=Ya suma en Números');
  check(true, 'cobra el turno realizado con medio de pago');

  console.log('--- Turno a mano');
  await page.click('text=+ Turno a mano'); await page.waitForSelector('#nom');
  await page.fill('#nom', 'Juan Pérez'); await page.fill('#tel', '11 2345 6789');
  // a última hora del día puede no quedar ningún horario hoy: probamos los días siguientes
  for (let d = 0; d < 5 && !(await page.locator('#hs .slot').count()); d++) {
    await page.waitForTimeout(800);
    if (await page.locator('#hs .slot').count()) break;
    const f = await page.evaluate((n) => { const x = new Date(); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); }, d + 1);
    await page.fill('#fe', f); await page.dispatchEvent('#fe', 'change');
  }
  await page.waitForSelector('#hs .slot'); await page.click('#hs .slot >> nth=0');
  await page.click('#go'); await page.waitForSelector('text=Turno agendado');
  const wa2 = decodeURIComponent(await page.getAttribute('a.btn.wa', 'href'));
  check(wa2.includes('wa.me/5491123456789') && wa2.includes('/#/barberia-martin/turno/tok'), 'confirmación por WhatsApp con el enlace personal del cliente');
  await shot('07-turno-a-mano');

  console.log('--- Bloquear y avisar');
  await page.goto(base + '/#/panel/avisar'); await page.waitForSelector('[data-act=ver]');
  await page.click('[data-act=ver]'); await page.waitForSelector('.sheet');
  const hayAfectados = await page.isVisible('.sheet [data-act=c]');
  if (hayAfectados) {
    await page.click('.sheet [data-act=c]'); await page.waitForSelector('text=Avisar a los clientes');
    check((await page.locator('article.card').count()) >= 1, 'muestra el mensaje personal de cada cliente afectado');
    await shot('08-avisar');
  } else {
    await page.click('.sheet [data-act=b]'); check(true, 'sin turnos en el rango, bloquea directo');
  }

  console.log('--- Mi negocio');
  await page.goto(base + '/#/panel/negocio'); await page.waitForSelector('.tiles');
  check((await page.locator('.tiles .tile').count()) === 9, 'Ajustes: todo ordenado en 9 opciones');
  check(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 2), 'Ajustes entra en la pantalla sin bajar');
  await shot('09-ajustes');
  await page.click('a.tile[href="#/panel/ajustes/pagina"]'); await page.waitForSelector('#qr svg');
  check(await page.isVisible('text=https://k-len.pages.dev/#/barberia-martin'), 'muestra el enlace del negocio');
  check(await page.isVisible('#qr svg'), 'genera el QR');
  await page.goto(base + '/#/panel/ajustes/equipo'); await page.waitForSelector('[data-act=ps]');
  await page.click('[data-act=ps][data-p=p-2][data-s=s-3]'); await page.waitForSelector('text=Leo ahora ofrece Barba');
  check(true, 'habilita un servicio a un profesional con un toque');
  await page.click('[data-act=horas][data-p=p-2]'); await page.waitForSelector('.sheet [data-on="1"]');
  await page.uncheck('.sheet [data-on="6"]'); await page.click('.sheet [data-act=corte][data-d="1"]'); await page.click('.sheet [data-act=ok]');
  await page.waitForSelector('text=Horarios guardados.');
  check(await page.evaluate(() => window.__MOCKDB.hours.filter((h) => h.pro === 'p-2' && h.dia === 1).length === 2 && !window.__MOCKDB.hours.some((h) => h.pro === 'p-2' && h.dia === 6)), 'guarda horarios con corte al mediodía y días libres');
  await page.goto(base + '/#/panel/ajustes/servicios'); await page.waitForSelector('[data-act=addsvc]');
  await page.click('[data-act=addsvc]'); await page.fill('.sheet #sn', 'Lavado'); await page.fill('.sheet #sp', '5000'); await page.click('.sheet [data-act=ok]');
  await page.waitForSelector('text=Lavado ya aparece');
  check(true, 'agrega un servicio con precio y quién lo hace');
  await page.goto(base + '/#/panel/ajustes/datos'); await page.waitForSelector('#dn');
  await page.fill('#dn', 'Barbería Martín Palermo'); await page.click('#fd button[type=submit]'); await page.waitForSelector('text=Datos guardados.');
  check(await page.evaluate(() => window.__MOCKDB.shops[0].business_name === 'Barbería Martín Palermo'), 'guarda los datos del negocio');
  await wait(800); await page.waitForSelector('#dal'); await page.fill('#dal', 'mal alias!'); await page.click('#fd button[type=submit]'); await page.waitForSelector('#der:not([hidden])');
  check((await page.textContent('#der')).includes('alias'), 'avisa si el alias está mal escrito');
  await page.fill('#dal', 'martin.barber.mp'); await page.click('#fd button[type=submit]'); await page.waitForSelector('text=Datos guardados.');
  check(await page.evaluate(() => window.__MOCKDB.shops[0].transfer_alias === 'martin.barber.mp'), 'el negocio guarda su alias para transferencias');
  check(await page.isChecked('#donl'), 'el negocio arranca recibiendo reservas online');
  await page.click('label:has(#donl) .switch'); await page.click('#fd button[type=submit]'); await page.waitForSelector('text=Datos guardados.');
  check(await page.evaluate(() => window.__MOCKDB.shops[0].booking_enabled === false), 'puede pausar las reservas online');
  await page.waitForSelector('#donl'); await page.click('label:has(#donl) .switch'); await page.click('#fd button[type=submit]'); await page.waitForSelector('text=Datos guardados.');
  check(await page.evaluate(() => window.__MOCKDB.shops[0].booking_enabled === true), 'y volver a prenderlas');
  await shot('09-negocio');

  console.log('--- Diseño de la página');
  await page.goto(base + '/#/panel/negocio'); await page.waitForSelector('.tiles');
  await page.click('a.tile[href="#/panel/diseno"]'); await page.waitForSelector('.estilo');
  check((await page.locator('[data-act=est]').count()) === 4, 'el negocio elige entre 4 estilos');
  check((await page.locator('[data-act=mod]').count()) === 10, 'hay 10 modelos listos para elegir');
  await page.click('[data-act=mod][data-i="8"]');
  check((await page.getAttribute('#pv', 'data-estilo')) === 'fresco' && (await page.inputValue('#cp')).toLowerCase() === '#0284c7', 'un modelo pone estilo y colores de un toque');
  await shot('09a-modelos');
  await page.click('[data-act=est][data-e=nocturno]'); await page.click('[data-act=col][data-k=p][data-c="#B0175A"]');
  check((await page.getAttribute('#pv', 'data-estilo')) === 'nocturno', 'la vista previa cambia al instante');
  await shot('09b-diseno');
  await page.click('#go'); await page.waitForSelector('text=Diseño guardado');
  check(await page.evaluate(() => window.__MOCKDB.shops[0].theme === 'nocturno' && window.__MOCKDB.shops[0].color_primary === '#B0175A'), 'guarda estilo y colores');
  await page.goto(base + '/#/barberia-martin'); await page.waitForSelector('.svc');
  check((await page.evaluate(() => document.documentElement.getAttribute('data-estilo'))) === 'nocturno', 'la página del negocio se ve con su estilo');
  await shot('09c-pagina-nocturna');
  await page.goto(base + '/#/panel'); await page.waitForSelector('.adm-head');
  check(!(await page.evaluate(() => document.documentElement.getAttribute('data-estilo'))), 'el panel y K-len mantienen su diseño propio');

  console.log('--- Números');
  await page.goto(base + '/#/panel/numeros'); await page.waitForSelector('text=¿Cuánta plata entró?');
  check(/\$ [\d.]+/.test(await page.textContent('.adm-head .display')), 'muestra el total cobrado');
  await page.click('[data-act=per][data-v=mes]'); await page.waitForSelector('.bars span');
  check((await page.locator('.bars span').count()) === 30, 'gráfico por día del mes');
  await shot('10-numeros');

  console.log('--- Avisos: activar y desactivar');
  await page.evaluate(() => {
    window.KLEN.C.VAPID_PUBLIC_KEY = 'x'.repeat(87);
    window.KLEN.pushSupported = () => true;
    window.KLEN.pushSubscribe = async () => ({ endpoint: 'https://push.test/1', p256dh: 'p'.repeat(40), auth: 'a'.repeat(16) });
    window.KLEN.pushEndpoint = async () => 'https://push.test/1';
    Object.defineProperty(Notification, 'permission', { get: () => 'granted', configurable: true });
  });
  await page.goto(base + '/#/panel/agenda'); await page.goto(base + '/#/panel/ajustes/avisos'); await page.waitForSelector('[data-aviso=negocio]');
  await page.check('[data-aviso=negocio]'); await page.waitForSelector('text=Avisos activados en este celular.');
  check(await page.evaluate(() => (window.__MOCKDB.pushes || []).includes('https://push.test/1')), 'interruptor: activa los avisos de este celular');
  await page.uncheck('[data-aviso=negocio]'); await page.waitForSelector('text=Avisos desactivados en este celular.');
  check(await page.evaluate(() => !(window.__MOCKDB.pushes || []).includes('https://push.test/1')), 'interruptor: los desactiva');
  await page.goto(base + '/#/panel/agenda'); await page.goto(base + '/#/panel/ajustes/avisos'); await page.waitForSelector('[data-aviso=negocio]');
  check(!(await page.isChecked('[data-aviso=negocio]')), 'recuerda que están apagados');

  console.log('--- Abono');
  await page.evaluate(() => { var d = new Date(); d.setDate(d.getDate() + 3); window.__MOCKDB.shops[0].paid_until = d.toISOString().slice(0, 10); });
  await page.goto(base + '/#/panel/agenda'); await page.goto(base + '/#/panel/ajustes/abono'); await page.waitForSelector('text=Tu abono');
  var pros = await page.evaluate(() => window.__MOCKDB.pros.filter((p) => p.shop === window.__MOCKDB.shops[0].id && p.active).length);
  var esperado = 40000 + 20000 * (pros - 1);
  check((await page.textContent('body')).includes(esperado.toLocaleString('es-AR')), 'el dueño ve su abono: $40.000 + $20.000 por profesional extra (' + pros + ' prof.)');
  check(await page.isVisible('text=Vence el'), 'avisa en Mi negocio cuando faltan pocos días');
  await page.goto(base + '/#/panel'); await page.waitForSelector('.adm-head');
  check(await page.isVisible('text=vence en 3 días'), 'y en la agenda, apenas entra');
  await page.goto(base + '/#/panel/ajustes/abono'); await page.waitForSelector('text=Tu abono');
  check(await page.isVisible('a[href="https://mpago.la/test"]'), 'botón para pagar con el link de Mercado Pago');
  await shot('10b-abono');

  console.log('--- Equipo: cada profesional con su usuario');
  await page.goto(base + '/#/panel/ajustes/equipo'); await page.waitForSelector('[data-act=invitar]');
  check(await page.isVisible('text=Entra con tu cuenta'), 'el dueño figura con su cuenta');
  await page.click('[data-act=invitar][data-p="p-2"]'); await page.waitForSelector('.sheet >> text=Mandar por WhatsApp');
  await shot('16a-invitar'); var waHref = await page.getAttribute('.sheet a[href^="https://wa.me/"]', 'href');
  check(decodeURIComponent(waHref).includes('/#/unirme/inv'), 'arma el enlace de invitación para mandar por WhatsApp');
  var invTok = await page.evaluate(() => Object.keys(window.__MOCKDB.invites)[0]);
  await page.keyboard.press('Escape'); await page.waitForSelector('text=Invitación enviada');
  check(true, 'Leo queda como invitado');
  await page.evaluate(() => window.KLEN.sb.auth.signOut());
  await page.goto(base + '/#/unirme/' + invTok); await page.waitForSelector('text=Hola, Leo');
  check(await page.isVisible('text=Barbería Martín'), 'Leo abre el enlace y ve quién lo invita'); await shot('16b-unirme');
  await page.fill('#em', 'leo@ejemplo.com'); await page.fill('#pw', 'clave1234'); await page.click('#go');
  await page.waitForSelector('.adm-head >> text=tu agenda');
  check(await page.evaluate(() => window.__MOCKDB.pros.find((p) => p.id === 'p-2').user != null), 'Leo crea su usuario y queda en el negocio');
  check(!(await page.isVisible('nav >> text=Ajustes')) && !(await page.isVisible('nav >> text=Números')), 'Leo no ve Ajustes ni Números');
  check(!(await page.isVisible('text=Lucas')), 'Leo ve sólo sus turnos');
  await shot('16-agenda-profesional');
  await page.click('[data-act=salir]'); await page.waitForSelector('#em');
  await page.fill('#em', 'dueno@ejemplo.com'); await page.fill('#pw', 'clave1234'); await page.click('#go'); await page.waitForSelector('.adm-head');
  await page.goto(base + '/#/panel/ajustes/equipo'); await page.waitForSelector('[data-act=quitaracc]');
  check(await page.isVisible('text=Entra con su usuario'), 'el dueño ve que Leo ya entra'); await shot('16c-equipo');
  await page.click('[data-act=quitaracc]'); await page.click('.sheet [data-act=ok]'); await page.waitForSelector('text=ya no entra al panel');
  check(await page.evaluate(() => !window.__MOCKDB.pros.find((p) => p.id === 'p-2').user), 'y le puede sacar el acceso');

  console.log('--- Salir y plataforma');
  await page.goto(base + '/#/panel/ajustes/cuenta'); await page.waitForSelector('[data-act=salir]');
  await page.click('[data-act=salir]'); await page.waitForSelector('#em');
  await page.goto(base + '/#/panel/numeros'); await page.waitForSelector('#em');
  check(true, 'después de salir, Números vuelve a pedir contraseña');
  await page.fill('#em', 'ruben@k-len.com.ar'); await page.fill('#pw', 'clave1234'); await page.click('#go');
  await page.goto(base + '/#/plataforma'); await page.waitForSelector('text=Mi panel');
  check((await page.locator('article.card').count()) >= 1, 'el dueño de K-len ve los negocios');
  check(await page.isVisible('text=Recién registrados') && (await page.locator('.tb-bar').count()) === 14, 've los recién registrados y la actividad de 14 días');
  check(await page.isVisible('text=reservas 30 días') && await page.isVisible('text=clientes atendidos'), 've el rendimiento de cada negocio');
  check(!(await page.textContent('body')).includes('Ana Gómez'), 'no ve nombres de clientes de los negocios');
  await page.click('[data-act=fil][data-f=pend]'); await page.waitForTimeout(300);
  check((await page.locator('[data-act=fil][data-f=pend][aria-pressed=true]').count()) === 1, 'filtra los negocios por estado');
  await page.click('[data-act=fil][data-f=todos]'); await page.waitForTimeout(300);
  await page.evaluate(() => { window.__MOCKDB.shops.push({ id: 'shop-new', slug: 'unas-sol', business_name: 'Uñas Sol', business_type: 'unas', status: 'pending', paid_until: null, whatsapp_phone: '5491133334444' }); });
  await page.goto(base + '/#/plataforma/aprobar/x'); await page.goto(base + '/#/plataforma');
  await page.waitForSelector('text=espera tu aprobación');
  check(true, 'el tablero avisa arriba cuando un negocio espera aprobación');
  await page.click('text=Ver y aceptar'); await page.waitForSelector('[data-act=ok]');
  check(await page.isVisible('text=Todavía no cargó horarios') && await page.isVisible('text=nuevo@negocio.com'), 'la pantalla de aceptar muestra el negocio y qué le falta');
  await shot('11b-aprobar');
  await page.click('[data-act=ok]'); await page.waitForSelector('text=Avisarle por WhatsApp');
  check(await page.evaluate(() => window.__MOCKDB.shops.filter((x) => x.id === 'shop-new')[0].status === 'active'), 'con un toque el negocio queda activo');
  check((await page.getAttribute('text=Avisarle por WhatsApp', 'href')).includes('wa.me/5491133334444'), 'y le avisás por WhatsApp de un toque');
  await page.goto(base + '/#/plataforma'); await page.waitForSelector('[data-act=precios]');
  await page.click('[data-act=perm][data-id=shop-new]'); await page.click('.sheet [data-act=si]'); await page.waitForSelector('text=quedó habilitado permanente');
  check(await page.evaluate(() => { var x = window.__MOCKDB.shops.filter((y) => y.id === 'shop-new')[0]; return x.status === 'active' && !x.paid_until; }), 'botón Habilitado permanente: activo sin vencimiento');
  await page.waitForSelector('text=Habilitado permanente · sin cargo');
  check(true, 'el tablero lo muestra como permanente y sin cargo');
  await shot('11-plataforma');
  await page.evaluate(() => { window.__MOCKDB.shops.push({ id: 'shop-spam', slug: 'spam-falso', business_name: 'Spam Falso', business_type: 'otro', status: 'pending', paid_until: null }); });
  await page.goto(base + '/#/plataforma/aprobar/x'); await page.goto(base + '/#/plataforma'); await page.waitForSelector('[data-act=del][data-id=shop-spam]');
  await page.click('[data-act=del][data-id=shop-spam]'); await page.fill('#cfs', 'otra-cosa'); await page.click('.sheet [data-act=ok]');
  check(await page.isVisible('#cfe') && await page.evaluate(() => window.__MOCKDB.shops.some((x) => x.id === 'shop-spam')), 'eliminar negocio: sin escribir su dirección no se borra');
  await page.fill('#cfs', 'spam-falso'); await shot('11c-eliminar'); await page.click('.sheet [data-act=ok]'); await page.waitForSelector('text=Spam Falso fue eliminado.');
  check(await page.evaluate(() => !window.__MOCKDB.shops.some((x) => x.id === 'shop-spam')), 'eliminar negocio: con la confirmación, el negocio desaparece');
  await page.waitForSelector('[data-act=precios]');
  await page.fill('#pb', '45000'); await page.fill('#pa', '15000'); await page.click('[data-act=precios]'); await page.waitForSelector('text=Precios guardados.');
  check(await page.evaluate(() => window.__MOCKDB.settings.base === 45000 && window.__MOCKDB.settings.adicional === 15000), 'la plataforma cambia los precios');

  console.log('--- Registro de un negocio nuevo');
  await wait(1000);
  await page.evaluate(() => window.KLEN.sb.auth.signOut());
  await page.goto(base + '/#/registro'); await page.waitForSelector('#nom');
  await page.fill('#nom', 'Estudio Ñandú Nails'); check((await page.inputValue('#slug')) === 'estudio-nandu-nails', 'arma la dirección sola, sin acentos ni ñ');
  await page.selectOption('#rub', 'canchas');
  check((await page.textContent('#prol')) === 'Nombre de la primera cancha', 'con el rubro Canchas pide el nombre de la primera cancha');
  await page.selectOption('#rub', 'unas'); await page.fill('#em', 'luna@ejemplo.com'); await page.fill('#p1', 'clave');
  check((await page.locator('#p2').count()) === 0, 'pide la contraseña una sola vez');
  await page.check('#acepto'); await page.click('#go'); await page.waitForSelector('#er:not([hidden])');
  check((await page.textContent('#er')).includes('8'), 'avisa si la contraseña es corta');
  await page.fill('#p1', 'clave1234'); await page.click('#go'); await page.waitForSelector('.adm-head');
  check(await page.evaluate(() => window.KLEN.store.get('inicio') === '#/panel'), 'la próxima vez que abra la app entra directo a su panel');
  check(await page.isVisible('text=esperando aprobación'), 'el negocio nuevo entra al panel esperando aprobación');
  check(await page.isVisible('text=Primeros pasos'), 'le muestra los primeros pasos');
  await shot('12-registro-ok');

  console.log('--- Eliminar cuenta (requisito de Google Play)');
  await page.goto(base + '/#/panel/ajustes/cuenta'); await page.waitForSelector('[data-act=borrar]');
  await page.click('[data-act=borrar]'); await page.click('.sheet [data-act=ok]');
  check((await page.textContent('.sheet #ce')).includes('ELIMINAR'), 'pide escribir ELIMINAR');
  await page.fill('.sheet #cf', 'eliminar'); await page.click('.sheet [data-act=ok]'); await page.waitForSelector('text=fueron eliminados');
  check(await page.evaluate(() => !window.__MOCKDB.shops.some((s) => s.slug === 'estudio-nandu-nails') && !window.__MOCKDB.users.some((u) => u.email === 'luna@ejemplo.com')), 'borra el negocio y la cuenta');
  await page.goto(base + '/#/eliminar-cuenta'); await page.waitForSelector('text=Cómo eliminar tu cuenta');
  check(await page.isVisible('text=Si sólo reservaste turnos'), 'página pública para eliminar cuenta');

  console.log('--- Tamaño computadora');
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto(base + '/#/barberia-martin'); await page.waitForSelector('.svc');
  const w = await page.evaluate(() => document.querySelector('#app').getBoundingClientRect().width);
  check(w <= 480, 'en la compu la app se ve centrada, no estirada');
  await shot('13-compu');
  const over = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  check(!over, 'nada se sale de la pantalla');
  await page.goto(base + '/#/entrar'); await page.waitForSelector('#em');
  await page.fill('#em', 'dueno@ejemplo.com'); await page.fill('#pw', 'clave1234'); await page.click('#go'); await page.waitForSelector('.adm-head');
  await page.goto(base + '/#/panel/negocio'); await page.waitForSelector('.tiles');
  const anchoPanel = await page.evaluate(() => document.querySelector('#app').getBoundingClientRect().width);
  check(anchoPanel > 900, 'en la compu el panel usa el ancho de la pantalla');
  check(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 2), 'en la compu Ajustes entra sin bajar');
  await shot('14-compu-ajustes');
  await page.goto(base + '/#/panel'); await page.waitForSelector('.adm-head'); await shot('15-compu-agenda');
  check(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), 'el panel no se sale de la pantalla');

  // Inicio: el dueño tiene un botón claro que lo lleva al formulario de email y contraseña
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base + '/#/');
  await page.waitForSelector('#q');
  await page.screenshot({ path: (process.env.SHOTS || '/tmp') + '/inicio-dueno.png' });
  await page.click('.home-dueno a[href="#/entrar"]');
  await page.waitForSelector('#em');
  check(await page.isVisible('#em') && await page.isVisible('#pw'), 'el botón "Entrar a mi panel" del inicio abre el formulario de email y contraseña');
  await page.goto(base + '/#/'); await page.waitForSelector('#q');
  check((await page.locator('.home-dueno a[href="#/registro"]', { hasText: 'Sumarlo a K-len' }).count()) === 1, 'el botón "Sumarlo a K-len" va directo a crear la cuenta (#/registro)');
  await page.goto(base + '/#/');
  // Página /negocios/: el menú del celular tiene que abrir con la CSP puesta
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base + '/negocios/');
  await page.click('#menuBtn');
  check(await page.evaluate(() => !document.getElementById('mmenu').hidden), '/negocios/: el menú del celular abre (sin script en línea bloqueado)');
  const idx = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  check(/supabase-js@\d+\.\d+\.\d+\/[^"]+" integrity="sha384-/.test(idx), 'supabase-js con versión fija y huella de integridad');
  check(/Strict-Transport-Security: max-age=\d{7,}/.test(fs.readFileSync(path.join(ROOT, '_headers'), 'utf8')), 'el sitio pide HTTPS siempre (HSTS)');
  check(errores.length === 0, 'sin errores de JavaScript' + (errores.length ? ': ' + errores.join(' | ') : ''));
  await browser.close(); server.close();
  console.log(`\n${oks} OK, ${fallos} fallos`);
  process.exit(fallos ? 1 : 0);
})().catch(async (e) => { console.error('FALLO  ' + e.message); process.exit(1); });

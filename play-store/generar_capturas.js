// Genera las capturas de Play Store (1080x1920) y el gráfico destacado (1024x500)
// usando la app real con Supabase simulado. Uso: node play-store/generar_capturas.js
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', 'web');
const OUT = path.join(__dirname, 'capturas');
const RAW = path.join(OUT, '.crudas');
const MOCK = fs.readFileSync(path.join(__dirname, '..', 'test', 'web', 'mock-supabase.js'), 'utf8');
const QR = 'window.qrcode=function(){return{addData:function(){},make:function(){},createSvgTag:function(){return \'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>\'}}}';
const ICON = fs.readFileSync(path.join(ROOT, 'icons', 'icon.svg'), 'utf8');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };
fs.mkdirSync(RAW, { recursive: true });

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});

const SHOTS = [
  ['01', 'Reservá tu turno', 'en segundos, sin crear cuenta'],
  ['02', 'Barberías, uñas, masajes', 'y cualquier negocio con turnos'],
  ['03', 'Elegí día y horario', 'sólo ves los horarios libres'],
  ['04', 'Tus turnos, en tu celular', 'cambialos o cancelalos solo'],
  ['05', 'Para negocios: tu agenda', 'cobrá y avisá por WhatsApp'],
  ['06', 'Tu página, tu estilo', '10 modelos y tus colores'],
  ['07', '¿Cuánta plata entró?', 'el resumen de tu caja'],
  ['08', 'Si alguien cancela,', 'el turno se ofrece solo']
];

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = 'http://localhost:' + server.address().port;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, timezoneId: 'America/Argentina/Buenos_Aires', locale: 'es-AR' });
  await ctx.route('https://cdn.jsdelivr.net/npm/@supabase/**', (r) => r.fulfill({ contentType: 'text/javascript', body: MOCK }));
  await ctx.route('https://cdn.jsdelivr.net/npm/qrcode-generator**', (r) => r.fulfill({ contentType: 'text/javascript', body: QR }));
  await ctx.route('https://fonts.googleapis.com/**', (r) => r.continue().catch(() => r.abort()));
  const page = await ctx.newPage();
  const raw = async (n) => { await page.waitForTimeout(400); await page.screenshot({ path: path.join(RAW, n + '.png') }); };

  await page.goto(base + '/'); await page.waitForSelector('#q'); await raw('01');
  await page.fill('#q', 'corte'); await page.waitForSelector('.bizcard');
  await page.click('.bizcard'); await page.waitForSelector('.svc'); await raw('02');
  await page.click('.svc >> nth=1'); await page.waitForSelector('.slot');
  await page.click('.day:not([disabled]) >> nth=1').catch(() => {}); await page.waitForSelector('.slot');
  await page.click('.slot >> nth=2'); await raw('03');
  await page.click('#next'); await page.fill('#nom', 'Sofía'); await page.fill('#tel', '11 2345 6789'); await page.check('#priv'); await page.click('#ok');
  await page.waitForSelector('text=Tu turno quedó reservado'); await page.goto(base + '/#/mis-turnos'); await page.waitForSelector('article.card'); await raw('04');
  await page.goto(base + '/#/entrar'); await page.fill('#em', 'dueno@ejemplo.com'); await page.fill('#pw', 'clave1234'); await page.click('#go');
  await page.waitForSelector('.adm-head'); await raw('05');
  await page.goto(base + '/#/panel/diseno'); await page.waitForSelector('[data-act=mod]'); await page.click('[data-act=mod][data-i="5"]'); await raw('06');
  await page.goto(base + '/#/panel/numeros'); await page.waitForSelector('.bars span, .hbar'); await page.click('[data-act=per][data-v=mes]'); await page.waitForSelector('.bars span'); await raw('07');
  // Oferta de turno liberado (vista del cliente)
  await page.evaluate(() => {
    const DB = window.__MOCKDB, ap = DB.agenda.filter((a) => a.cliente === 'Sofía')[0];
    const t = Object.keys(DB.tokens).filter((k) => DB.tokens[k] === ap.id)[0];
    window.__ofertaTok = t;
  });
  await page.route('**/__nada__', (r) => r.abort());
  await page.goto(base + '/#/barberia-martin/oferta/demo');
  await page.evaluate(() => {
    const K = window.KLEN, ini = new Date(Date.now() + 3 * 3600e3), act = new Date(Date.now() + 5 * 3600e3);
    ini.setMinutes(0, 0, 0); act.setMinutes(0, 0, 0);
    K.rpc = async () => ({});
    const o = { negocio: 'Barbería Martín', tipo: 'advance', estado: 'sent', servicio: 'Corte + barba', profesional: 'Leo', inicio_actual: act.toISOString(), inicio_propuesto: ini.toISOString(), vence: new Date(Date.now() + 40 * 60e3).toISOString() };
    window.supabase && (window.KLEN.sb.rpc = async () => ({ data: o, error: null }));
  });
  await page.goto(base + '/#/barberia-martin/oferta/demo2'); await page.waitForTimeout(600); await raw('08');

  // Marcos con texto, 1080x1920
  const frame = await browser.newPage({ viewport: { width: 540, height: 960 }, deviceScaleFactor: 2 });
  for (const [n, t1, t2] of SHOTS) {
    const img = 'data:image/png;base64,' + fs.readFileSync(path.join(RAW, n + '.png')).toString('base64');
    await frame.setContent(`<html><head><link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@700&family=Inter:wght@500&display=swap" rel="stylesheet"></head>
      <body style="margin:0;width:540px;height:960px;overflow:hidden;background:#1A1530;font-family:Inter,sans-serif;display:flex;flex-direction:column;align-items:center">
      <div style="padding:46px 30px 26px;text-align:center"><div style="font-family:'Space Grotesk',sans-serif;font-weight:700;font-size:38px;line-height:1.08;color:#fff;letter-spacing:-1px">${t1}</div>
      <div style="margin-top:10px;font-size:21px;color:#FF9A80">${t2}</div></div>
      <div style="width:390px;height:780px;border-radius:38px;overflow:hidden;border:8px solid #2E2850;box-shadow:0 30px 60px rgba(0,0,0,.45)"><img src="${img}" style="width:390px;height:780px;display:block"></div></body></html>`);
    await frame.waitForTimeout(300);
    await frame.screenshot({ path: path.join(OUT, 'captura-' + n + '.png') });
  }
  // Gráfico destacado 1024x500
  const fg = await browser.newPage({ viewport: { width: 1024, height: 500 } });
  const shot = 'data:image/png;base64,' + fs.readFileSync(path.join(RAW, '02.png')).toString('base64');
  await fg.setContent(`<html><head><link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@700&family=Inter:wght@500;600&display=swap" rel="stylesheet"></head>
    <body style="margin:0;width:1024px;height:500px;overflow:hidden;background:#1A1530;font-family:Inter,sans-serif;position:relative">
    <div style="position:absolute;left:64px;top:0;bottom:0;display:flex;flex-direction:column;justify-content:center;gap:18px;width:560px">
      <div style="display:flex;align-items:center;gap:18px">${ICON.replace('<svg ', '<svg width="92" height="92" ')}<span style="font-family:'Space Grotesk',sans-serif;font-weight:700;font-size:76px;color:#fff;letter-spacing:-2px">K<span style="color:#FF7A59">-</span>len</span></div>
      <div style="font-family:'Space Grotesk',sans-serif;font-weight:700;font-size:40px;line-height:1.1;color:#fff">Reservá tu turno<br>en segundos</div>
      <div style="font-size:21px;color:#CFC8EA">Barberías · uñas · masajes · consultorios y más</div></div>
    <div style="position:absolute;right:70px;top:46px;width:270px;height:540px;border-radius:30px;overflow:hidden;border:7px solid #2E2850;transform:rotate(4deg);box-shadow:0 30px 60px rgba(0,0,0,.5)"><img src="${shot}" style="width:270px;display:block"></div></body></html>`);
  await fg.waitForTimeout(300);
  await fg.screenshot({ path: path.join(__dirname, 'grafico-destacado-1024x500.png') });
  await browser.close(); server.close();
  console.log('Listo: capturas en play-store/capturas y gráfico destacado.');
})().catch((e) => { console.error(e); process.exit(1); });

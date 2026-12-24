// Prueba de humo: arranca un servidor en puertos aparte, abre la pantalla en
// Chrome (sin ventana), conecta mandos simulados + un móvil emulado, juega una
// partida acelerada y guarda capturas. Uso:
//   node tools/smoke.mjs [id-del-minijuego] [carpeta-capturas] [parte]
// `parte` (a, b…) es para juegos con pruebas largas: se lanzan a la vez.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { chromium, devices } from 'playwright-core';
import { io } from 'socket.io-client';

const GAME = process.argv[2] || 'sumo';
const OUT = path.resolve(process.argv[3] || 'smoke-shots');
// Puertos libres distintos en cada ejecución: se pueden lanzar varias a la vez.
const freePort = () => new Promise((res) => { const s = net.createServer().listen(0, () => { const { port } = s.address(); s.close(() => res(port)); }); });
const HTTP = await freePort();
const HTTPS = await freePort();
// Ganchos opcionales del minijuego: tools/smoke/<id>.mjs → { press(f), play(ctx) }
const hooks = fs.existsSync(new URL(`./smoke/${GAME}.mjs`, import.meta.url)) ? await import(`./smoke/${GAME}.mjs`) : {};
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
fs.mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];
const log = (...a) => console.log('·', ...a);

const server = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT: HTTP, HTTPS_PORT: HTTPS, HOST_IP: '127.0.0.1' }, stdio: ['ignore', 'pipe', 'pipe'] });
server.stderr.on('data', (d) => errors.push(`server: ${d}`));
await new Promise((resolve, reject) => {
  server.stdout.on('data', (d) => String(d).includes('RINCONITO listo') && resolve());
  server.on('exit', (c) => reject(new Error(`server exit ${c}`)));
  setTimeout(() => reject(new Error('server timeout')), 15000);
});
log('servidor arriba');

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
try {
  // Pantalla
  const screenCtx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  const screen = await screenCtx.newPage();
  screen.on('pageerror', (e) => errors.push(`screen: ${e.message}`));
  screen.on('console', (m) => m.type() === 'error' && errors.push(`screen console: ${m.text()}`));
  await screen.goto(`http://localhost:${HTTP}/`);
  await screen.waitForSelector('#qr svg', { timeout: 10000 });
  log('pantalla con QR');

  // Mandos simulados (como si fueran móviles)
  const fakes = [];
  for (const name of ['Ana', 'Berto']) {
    const s = io(`https://localhost:${HTTPS}`, { auth: { role: 'controller', playerId: `fake-${name}-xyz`, name }, rejectUnauthorized: false, transports: ['websocket'] });
    s.uis = [];
    s.on('ui', (ui) => s.uis.push(ui));
    s.on('you', (me) => (s.me = me));
    await new Promise((r) => s.on('connect', r));
    fakes.push(s);
  }
  log('mandos simulados conectados');

  // Un móvil "de verdad" emulado
  const phoneCtx = await browser.newContext({ ...devices['Pixel 7'], ignoreHTTPSErrors: true });
  const phone = await phoneCtx.newPage();
  phone.on('pageerror', (e) => errors.push(`phone: ${e.message}`));
  await phone.goto(`https://localhost:${HTTPS}/m/`);
  await phone.fill('#name', 'Carla');
  await phone.click('text=¡ENTRAR!');
  await phone.waitForSelector('.lobby', { timeout: 8000 });
  await sleep(1500);
  await phone.screenshot({ path: path.join(OUT, 'mando-lobby.png') });
  await screen.screenshot({ path: path.join(OUT, 'menu.png') });
  const slots = await screen.$$eval('.slot .name', (els) => els.map((e) => e.textContent));
  log('huecos en pantalla:', slots.join(', '));
  if (!slots.includes('Ana') || !slots.includes('Carla')) errors.push('los jugadores no aparecen en el menú');

  // El anfitrión (Ana) elige el juego con el mando
  const host = fakes.find((f) => f.me?.isHost);
  if (!host) errors.push('no hay anfitrión');
  const { default: order } = await import('../public/screen/js/games/registry.js').then((m) => ({ default: m.GAMES.map((d) => d.id) }));
  if (!order.includes(GAME)) throw new Error(`no existe el minijuego ${GAME}`);
  await screen.evaluate((id) => window.__rinconito.unlock(id), GAME); // probar también los «Próximamente»
  const at = order.indexOf(GAME);
  for (let i = 0; i < Math.floor(at / 6); i++) host.emit('btn', { b: 'down' });
  for (let i = 0; i < at % 6; i++) host.emit('btn', { b: 'right' });
  await sleep(300);
  host.emit('btn', { b: 'a' });
  await screen.waitForFunction((id) => window.__rinconito.app.mode === 'game' && window.__rinconito.app.gameDef.id === id, GAME, { timeout: 8000 });
  log('partida iniciada');

  // Entradas continuas de los mandos simulados
  let t = 0;
  const pump = setInterval(() => {
    t += 0.02;
    for (const [i, f] of fakes.entries()) {
      f.volatile.emit('axis', { x: Math.sin(t * 1.3 + i), y: Math.cos(t * 0.9 + i * 2), s: Math.sin(t * 1.7 + i) });
    }
  }, 20);
  const presser = setInterval(() => {
    for (const f of fakes) {
      if (hooks.press) {
        hooks.press(f);
        continue;
      }
      const b = GAME !== 'cuesta-abajo' ? 'action' : ['turbo', 'item', 'drift'][Math.floor(Math.random() * 3)];
      f.emit('btn', { b, down: true });
      setTimeout(() => f.emit('btn', { b, down: false }), 400);
    }
  }, 1500);

  await sleep(6000);
  const fps = await screen.evaluate(() => new Promise((res) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else res(Math.round(n / 2)); }; requestAnimationFrame(f); }));
  log('fps (Chrome sin ventana, sin GPU):', fps);
  await screen.screenshot({ path: path.join(OUT, 'juego-1.png') });
  await phone.screenshot({ path: path.join(OUT, 'mando-juego.png') });
  await phone.setViewportSize({ width: 915, height: 412 });
  await sleep(400);
  await phone.screenshot({ path: path.join(OUT, 'mando-juego-horizontal.png') });
  await phone.setViewportSize({ width: 412, height: 915 });
  await sleep(4000);
  await screen.screenshot({ path: path.join(OUT, 'juego-2.png') });

  if (hooks.play) await hooks.play({ part: process.argv[4], phone, screen, fakes, log, errors, sleep, shot: (page, name) => page.screenshot({ path: path.join(OUT, `${name}.png`) }) });

  // Avance rápido: simulamos minutos de partida para recorrer todo el flujo.
  const ff = await screen.evaluate(() => {
    const game = window.__rinconito.app.game;
    let steps = 0;
    while (!game.finished && steps < 60 * 60 * 15) {
      game.update(1 / 60);
      steps++;
    }
    return { finished: game.finished, seconds: Math.round(steps / 60), phase: game.phase };
  });
  log('avance rápido:', JSON.stringify(ff));
  if (!ff.finished) errors.push(`la partida no terminó tras ${ff.seconds}s simulados`);
  await sleep(1500);
  await screen.screenshot({ path: path.join(OUT, 'resultados.png') });
  await phone.screenshot({ path: path.join(OUT, 'mando-resultados.png') });
  const lastUi = host.uis.at(-1);
  log('último layout del anfitrión:', lastUi?.layout);
  if (lastUi?.layout !== 'results') errors.push('el mando no recibió los resultados');

  // Revancha desde el mando y vuelta al menú
  host.emit('btn', { b: 'again' });
  await sleep(1200);
  const mode1 = await screen.evaluate(() => window.__rinconito.app.mode);
  host.emit('btn', { b: 'menu' });
  await sleep(800);
  const mode2 = await screen.evaluate(() => window.__rinconito.app.mode);
  log('revancha →', mode1, '· menú →', mode2);
  if (mode1 !== 'game' || mode2 !== 'menu') errors.push('revancha/menú no funcionan');

  clearInterval(pump);
  clearInterval(presser);
  fakes.forEach((f) => f.disconnect());
} catch (err) {
  errors.push(`excepción: ${err.stack || err}`);
} finally {
  await browser.close();
  server.kill();
}

if (errors.length) {
  console.log('\n❌ ERRORES:\n' + errors.map((e) => '  - ' + e).join('\n'));
  process.exit(1);
}
console.log(`\n✅ Todo bien. Capturas en ${OUT}`);

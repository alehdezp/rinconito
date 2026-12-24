// Ganchos de la prueba de Pesca Revuelta: lanzar, clavar y recoger con el dedo.
export function press(f) {
  if (f.uis.at(-1)?.layout !== 'custom') return;
  // Los mandos simulados giran sin parar; el eje «c» caduca si no se repite.
  f.spinner ??= setInterval(() => (f.connected ? f.volatile.emit('axis', { c: 0.7 }) : clearInterval(f.spinner)), 100);
  f.emit('btn', { b: 'cast', p: 0.2 + Math.random() * 0.6 });
  f.emit('btn', { b: 'tug' });
  if (Math.random() < 0.2) f.emit('btn', { b: 'junk' });
}

export async function play({ phone, screen, log, errors, sleep, shot }) {
  const me = () =>
    screen.evaluate(() => {
      const g = window.__rinconito.app.game;
      const p = g.players.find((q) => q.name === 'Carla');
      return { state: p.state, cue: g.cue(p), phase: g.phase, c: p.c, catches: p.catches, points: p.points, junk: p.junk.length };
    });
  const until = async (ok, ms) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(40)) {
      const s = await me();
      if (ok(s)) return s;
    }
    return null;
  };
  await phone.waitForSelector('.pesca');
  const box = await phone.locator('.pz-zone').boundingBox();
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const swipe = async () => {
    await phone.mouse.move(cx, cy + box.height * 0.3);
    await phone.mouse.down();
    await phone.mouse.move(cx + 4, cy - box.height * 0.2, { steps: 5 });
    await phone.mouse.up();
  };

  await until((s) => s.state === 'cast', 9000);
  await sleep(150);
  await shot(phone, 'mando-lanza');
  await swipe();
  const flew = await until((s) => s.state !== 'cast', 1500);
  log('lanzamiento táctil:', JSON.stringify(flew));
  if (!flew) errors.push('deslizar hacia arriba no lanzó la caña');

  // Hasta tres intentos de sacar algo: picar y clavar tiene su azar.
  const shots = new Set();
  const once = async (name) => {
    if (shots.has(name)) return;
    shots.add(name);
    await shot(phone, `mando-${name}`);
    await shot(screen, `juego-${name}`);
  };
  let angle = 0;
  let turning = false;
  let maxC = 0;
  let hooked = 0;
  let last = '';
  const end = Date.now() + 60000;
  while (Date.now() < end) {
    const s = await me();
    if (s.phase !== 'fish' || (s.catches && shots.has('gira') && shots.has('quieto'))) break;
    if (s.state === 'reel' && last !== 'reel') hooked++;
    last = s.state;
    const spin = s.cue === 'reel' || s.cue === 'grab' || s.cue === 'tangle';
    if (turning && !spin) {
      await phone.mouse.up();
      turning = false;
    }
    if (spin) {
      if (!turning) {
        await phone.mouse.move(cx + box.width * 0.3, cy);
        await phone.mouse.down();
        angle = 0;
        turning = true;
      }
      for (let i = 0; i < 6; i++) {
        angle += 0.42;
        await phone.mouse.move(cx + Math.cos(angle) * box.width * 0.3, cy + Math.sin(angle) * box.width * 0.3);
        await sleep(10);
      }
      maxC = Math.max(maxC, s.c);
      if (s.c > 0.4) await once('gira');
    } else if (s.cue === 'stop') await once('quieto');
    else if (s.state === 'cast') {
      await swipe();
      await sleep(120);
    } else if (s.state === 'bite') {
      // Tocar primero; la captura llega tarde si no.
      await phone.mouse.move(cx, cy);
      if (!shots.has('tira')) await once('tira');
      await phone.mouse.down();
      await phone.mouse.up();
    } else if (s.state === 'fish') {
      await once('busca');
      await sleep(60);
    } else await sleep(30);
  }
  if (turning) await phone.mouse.up();
  const s = await me();
  log('pesca táctil:', JSON.stringify({ hooked, maxC, catches: s.catches, points: s.points }));
  if (!hooked) errors.push('nunca se enganchó nada desde el móvil táctil');
  if (maxC < 0.4) errors.push(`dibujar círculos no hizo girar el carrete (c=${maxC})`);

  // Botón de trastos.
  if (s.junk) {
    const before = s.junk;
    const btn = await phone.locator('.pz-junk').boundingBox();
    await until((q) => q.cue !== 'stun', 3000);
    await phone.mouse.click(btn.x + btn.width / 2, btn.y + btn.height / 2);
    const after = await until((q) => q.junk < before, 1500);
    log('trasto lanzado:', !!after);
    if (!after) errors.push('el botón de trastos no hizo nada');
  }

  // Mismo recorrido con sensores fingidos: comprueba el código, no un móvil real.
  await phone.evaluate(() => {
    let t = 0;
    window.__gesto = 'quieto';
    window.__sensor = setInterval(() => {
      t += 0.016;
      const mode = window.__gesto;
      const w = 2 * Math.PI * 1.5 * t;
      const acc = mode === 'girar' ? { x: 7 * Math.cos(w), y: 5 * Math.sin(w), z: 5 * Math.sin(w) } : mode === 'golpe' ? { x: 0, y: 14, z: 6 } : { x: 0.05, y: 0, z: 0.05 };
      const rate = mode === 'golpe' ? { alpha: 20, beta: 420, gamma: 10 } : { alpha: 2, beta: 1, gamma: 1 };
      dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: 45, gamma: 0 }));
      dispatchEvent(new DeviceMotionEvent('devicemotion', { acceleration: acc, accelerationIncludingGravity: { x: acc.x, y: acc.y + 6.9, z: acc.z + 6.9 }, rotationRate: rate, interval: 16 }));
    }, 16);
  });
  const gesture = (m) => phone.evaluate((v) => (window.__gesto = v), m);
  await sleep(500);
  await gesture('girar');
  const spun = await until((q) => q.c > 0.5, 3000);
  await gesture('quieto');
  const rested = await until((q) => q.c === 0, 3000);
  await until((q) => q.state === 'cast', 12000);
  await sleep(500);
  await shot(phone, 'mando-sensor');
  await phone.setViewportSize({ width: 915, height: 412 });
  await sleep(300);
  await shot(phone, 'mando-sensor-horizontal');
  await phone.setViewportSize({ width: 412, height: 915 });
  await until((q) => q.state === 'cast' && q.cue === 'cast', 12000);
  await sleep(400);
  await gesture('golpe');
  const threw = await until((q) => q.state !== 'cast', 1500);
  await gesture('quieto');
  log('sensores fingidos: gira', !!spun, '· para', !!rested, '· lanza', !!threw);
  if (!spun || !rested || !threw) errors.push('los gestos con sensores fingidos no llegan');
  await phone.evaluate(() => clearInterval(window.__sensor));
  await sleep(1700);

  // Escenas de más adelante, adelantando el reloj.
  const jump = (to) =>
    screen.evaluate((sec) => {
      const g = window.__rinconito.app.game;
      while (g.phase === 'fish' && g.clock < sec) g.update(1 / 60);
    }, to);
  await jump(50);
  await until((q) => q.phase !== 'fish', 1200);
  await shot(screen, 'juego-tiburon');
  await jump(82);
  await sleep(2500);
  await shot(screen, 'juego-hora-punta');
  await jump(999);
  await sleep(1200);
  await shot(screen, 'juego-guagua-1');
  await until((q) => q.state === 'cast' || q.state === 'lost', 3000);
  await swipe();
  await until((q) => q.state === 'bite', 5000);
  await phone.mouse.click(cx, cy);
  await sleep(700);
  await shot(phone, 'mando-guagua');
  await sleep(2500);
  await shot(screen, 'juego-guagua-2');
  await screen.waitForFunction(() => window.__rinconito.app.game.boss?.mode === 'surge', null, { timeout: 9000 }).catch(() => {});
  await shot(screen, 'juego-guagua-3');
  await screen.evaluate(() => {
    const b = window.__rinconito.app.game.boss;
    if (b) b.haul = b.goal * 2;
  });
  await sleep(2300);
  await shot(screen, 'juego-guagua-fin');
}

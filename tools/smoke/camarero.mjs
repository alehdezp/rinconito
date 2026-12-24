// Ganchos de la prueba de Camarero Loco: bandeja táctil, sensor simulado y grito.
export function press(f) {
  f.emit('btn', { b: 'action', down: true });
}

const carla = (screen) =>
  screen.evaluate(() => {
    const g = window.__rinconito.app.game;
    const p = g.players.find((q) => q.name === 'Carla');
    return { x: p.x, y: p.y, input: p.input, glasses: p.glasses.length, cd: p.shoutCd, phase: g.phase, clock: g.clock };
  });

export async function play({ phone, screen, log, errors, sleep, shot }) {
  await phone.waitForSelector('.cam .tray', { timeout: 20000 });
  await screen.waitForFunction(() => window.__rinconito.app.game.phase === 'play', null, { timeout: 20000 });

  // 1. Táctil: arrastrar hacia arriba lleva a la barra, y allí cargan la bandeja.
  const box = await phone.locator('.cam .tray').boundingBox();
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await phone.mouse.move(cx, cy);
  await phone.mouse.down();
  await phone.mouse.move(cx, cy - box.height * 0.3, { steps: 5 });
  await sleep(2600);
  const bar = await carla(screen);
  await shot(phone, 'mando-bandeja');
  await shot(screen, 'juego-barra');
  log('táctil en la barra:', JSON.stringify(bar));
  if (bar.glasses < 1) errors.push('la bandeja táctil no carga cañas en la barra');
  await phone.mouse.move(cx, cy + box.height * 0.42, { steps: 3 });
  await sleep(900);
  await shot(phone, 'mando-a-tope');
  await phone.mouse.up();

  // 2. El botón grita.
  // Aturdida por una caída no puede gritar (es la regla): la levantamos antes.
  await screen.evaluate(() => Object.assign(window.__rinconito.app.game.players.find((q) => q.name === 'Carla'), { shoutCd: 0, stun: 0 }));
  await phone.locator('.cam .pad.action').click();
  await sleep(250);
  const cried = await carla(screen);
  await shot(screen, 'juego-grito');
  if (!(cried.cd > 0)) errors.push('el botón del móvil no grita');

  // 3. Sensor simulado con eventos sintéticos (no es un móvil real).
  await phone.evaluate(() => {
    window.__pose = { beta: 0, gamma: 0 };
    window.__poseTimer = setInterval(() => window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, ...window.__pose })), 16);
  });
  await sleep(700);
  await phone.locator('.mini', { hasText: 'Centrar' }).click();
  const read = async (pose) => {
    await phone.evaluate((p) => (window.__pose = p), pose);
    await sleep(500);
    return (await carla(screen)).input;
  };
  const flat = await read({ beta: 0, gamma: 0 });
  const right = await read({ beta: 0, gamma: 13 });
  const down = await read({ beta: 30, gamma: 0 });
  log('sensor sintético: plano', JSON.stringify(flat), '· 13° derecha', JSON.stringify(right), '· 30° hacia el jugador', JSON.stringify(down));
  if (Math.hypot(flat.x, flat.y) > 0.05 || Math.abs(right.x - 0.51) > 0.08 || Math.abs(right.y) > 0.08 || down.y < 0.95) errors.push('la inclinación simulada no llega bien');
  await shot(phone, 'mando-sensor');
  await phone.setViewportSize({ width: 915, height: 412 });
  await sleep(400);
  await shot(phone, 'mando-sensor-horizontal');
  await phone.setViewportSize({ width: 412, height: 915 });
  await phone.evaluate(() => clearInterval(window.__poseTimer));

  // 4. Más avanzada la partida: los que no tocan nada los lleva la IA para la foto.
  const jump = (clock) =>
    screen.evaluate((c) => {
      const g = window.__rinconito.app.game;
      g.ctx.isConnected = () => false;
      while (g.clock > c && !g.finished) g.update(1 / 60);
    }, clock);
  await jump(75);
  await sleep(300);
  await shot(screen, 'juego-mitad');
  await screen.evaluate(() => (window.__rinconito.app.game.goatIn = 0));
  await sleep(700);
  await shot(screen, 'juego-cabra');
  await jump(28.2);
  await sleep(300);
  await shot(screen, 'juego-hora-punta');
  await jump(14);
  await sleep(300);
  await shot(screen, 'juego-final');
}

// Ganchos de la prueba de Duelo: los mandos simulados hablan el protocolo del
// mando y el móvil emulado juega primero con el dedo y luego con sensores falsos.
export function press(f) {
  if (!f.duelo) {
    // Contestan al guion en cuanto llega, como un móvil: con su propio tiempo.
    f.duelo = new Set();
    f.on('hud', ({ plan }) => {
      if (!plan || f.duelo.has(plan.id)) return;
      f.duelo.add(plan.id);
      f.emit('btn', { b: 'plan', id: plan.id });
      const ms = 900 + Math.random() * 400;
      const en = (plan.go == null ? plan.fin : plan.go + ms) - plan.now;
      setTimeout(() => f.emit('btn', plan.go == null ? { b: 'duelo', id: plan.id, ev: 'quieto' } : { b: 'duelo', id: plan.id, ev: 'tiro', ms, tarde: 0 }), en + 20);
    });
  }
  const ui = f.uis.at(-1);
  if (ui?.modo === 'intro') f.emit('btn', { b: 'listo' });
  else if (ui?.modo === 'ronda') f.emit('btn', { b: 'funda', ok: true });
}

export async function play({ phone, screen, log, errors, sleep, shot }) {
  const juego = (fn, ...a) => screen.evaluate(`(${fn})(window.__rinconito.app.game, ...${JSON.stringify(a)})`);
  const espera = async (fn, que, ms = 30000) => {
    const fin = Date.now() + ms;
    while (Date.now() < fin) {
      const v = await juego(fn);
      if (v) return v;
      await sleep(15);
    }
    throw new Error(`no llegó: ${que}`);
  };
  const carla = (g) => g.players.find((p) => p.name === 'Carla').res;
  // El siguiente duelo, del tipo que queramos.
  const pon = (tipo) => juego((g, k) => { g.rondas[g.round] = k; }, tipo);

  // 1. Con el dedo: enfundar, esperar la campana, soltar y tocar la diana.
  await pon('campana');
  const listo = phone.locator('text=¡ESTOY LISTO!');
  if (await listo.count()) await listo.click();
  await espera((g) => g.phase === 'funda' && g.tipo === 'campana' && g.t > 0.9, 'la ronda de campana', 40000);
  await phone.waitForSelector('.du-funda:not([hidden])', { timeout: 5000 });
  await shot(phone, 'mando-enfunda');
  await shot(screen, 'juego-carta');
  await phone.setViewportSize({ width: 915, height: 412 });
  await sleep(150);
  await shot(phone, 'mando-enfunda-horizontal');
  await phone.setViewportSize({ width: 412, height: 915 });
  await sleep(150);
  const caja = await phone.locator('.du-funda').boundingBox();
  await phone.mouse.move(caja.x + caja.width / 2, caja.y + caja.height / 2);
  await phone.mouse.down();
  await sleep(120);
  await shot(phone, 'mando-enfundado');
  await espera((g) => g.phase === 'espera' && g.t > 0.9, 'los ojos');
  await shot(screen, 'juego-ojos');
  await phone.waitForSelector('.du[data-st=senal]', { timeout: 15000 });
  await shot(phone, 'mando-senal');
  await phone.mouse.up();
  await phone.waitForSelector('.du-diana', { timeout: 1500 });
  const d = await phone.locator('.du-diana').boundingBox();
  await phone.mouse.click(d.x + d.width / 2, d.y + d.height / 2);
  await sleep(60);
  await shot(phone, 'mando-disparo');
  await espera((g) => g.sus > 0.8, 'el contraluz', 3000).then(() => shot(screen, 'juego-quien'), () => {});
  const dedo = await espera(carla, 'el disparo táctil', 4000);
  log('disparo con el dedo:', JSON.stringify(dedo));
  if (dedo.ev !== 'tiro' || !(dedo.ms > 120 && dedo.ms < 2600)) errors.push(`disparo táctil raro: ${JSON.stringify(dedo)}`);
  await espera((g) => g.phase === 'tiro' && g.t > 0.7, 'el primer plano');
  await shot(screen, 'juego-ganador');
  await espera((g) => g.phase === 'tiro' && g.t > 1.35, 'el disparo');
  await shot(screen, 'juego-disparo');
  await espera((g) => g.phase === 'tiro' && g.t > 2.1, 'el remojón');
  await shot(screen, 'juego-remojon');
  await espera((g) => g.phase === 'tabla' && g.t > 1.2, 'la tabla');
  await shot(screen, 'juego-tabla');
  await shot(phone, 'mando-resultado');

  // 2. Con sensores falsos (deviceorientation sintético a ~60 Hz).
  await phone.evaluate(() => {
    window.__beta = -85;
    setInterval(() => window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: window.__beta + Math.random() * 0.4, gamma: 3 })), 16);
    // El brazo sube solo 180 ms después de que el móvil dé la señal, en 150 ms.
    window.__sube = (hasta) => {
      const t0 = performance.now();
      window.__brazo = setInterval(() => {
        const u = Math.min(1, (performance.now() - t0) / 150);
        window.__beta = -85 + u * (hasta + 85);
        if (u >= 1) clearInterval(window.__brazo);
      }, 8);
    };
    window.__baja = () => {
      clearInterval(window.__brazo);
      window.__beta = -85;
    };
    window.__auto = (st) => {
      const id = setInterval(() => {
        if (document.querySelector('.du')?.dataset.st !== st) return;
        clearInterval(id);
        setTimeout(() => window.__sube(-4), 180);
      }, 4);
    };
  });
  for (const [tipo, st] of [['campana', 'senal'], ['pulso', 'senal']]) {
    await pon(tipo);
    await phone.evaluate(() => window.__baja());
    await espera(`(g) => g.phase === 'funda' && g.tipo === '${tipo}' && g.t > 1`, `la ronda ${tipo}`, 25000);
    if (tipo === 'campana') await shot(phone, 'mando-sensor-enfundado');
    await phone.evaluate((s) => window.__auto(s), st);
    if (tipo === 'pulso') await phone.waitForSelector('.du-barra', { timeout: 25000 }).then(() => Promise.all([shot(phone, 'mando-pulso'), shot(screen, 'juego-pulso')]));
    const res = await espera(carla, `el disparo con sensor (${tipo})`, 25000);
    log(`disparo con sensor (${tipo}):`, JSON.stringify(res));
    const [min, max] = tipo === 'pulso' ? [1080, 1900] : [250, 480];
    if (res.ev !== 'tiro' || res.ms < min || res.ms > max) errors.push(`disparo con sensor raro (${tipo}): ${JSON.stringify(res)}`);
  }

  // 3. Adelantarse con el sensor, y capturas del resto de rondas.
  await pon('palabra');
  await espera((g) => g.phase === 'tabla', 'la tabla', 15000);
  await espera((g) => g.phase === 'funda' && g.t > 0.8, 'la carta', 15000);
  await shot(phone, 'mando-sensor-enfunda');
  await phone.evaluate(() => window.__baja());
  await espera((g) => g.phase === 'espera' && g.tipo === 'palabra' && g.actual, 'la primera palabra', 25000);
  await shot(screen, 'juego-palabra');
  await shot(phone, 'mando-palabra');
  if (await juego((g) => !g.actual.go)) {
    await phone.evaluate(() => window.__sube(0));
    const res = await espera(carla, 'la salida en falso', 5000);
    log('salida en falso:', JSON.stringify(res));
    if (res.ev !== 'pronto') errors.push(`la salida en falso no cuenta: ${JSON.stringify(res)}`);
    await sleep(500);
    await shot(screen, 'juego-pantalones');
    await shot(phone, 'mando-pronto');
  }
  await phone.evaluate(() => window.__baja());
  await pon('abuela');
  await juego((g) => { g.abuelas = [false]; });
  await espera((g) => g.phase === 'espera' && g.tipo === 'abuela' && g.actual && g.time - g.actual.at > 0.3, 'la abuela', 30000);
  await shot(screen, 'juego-abuela');
  await phone.evaluate(() => window.__sube(0));
  await espera((g) => g.phase === 'tiro' && g.t > 2, 'el chanclazo', 15000);
  await shot(screen, 'juego-chancla');
  await phone.evaluate(() => window.__baja());
  await pon('mecha');
  await espera((g) => g.phase === 'espera' && g.boom && g.plan.go && g.time > g.plan.go + 0.7, 'la mecha', 30000);
  await shot(screen, 'juego-mecha');
}

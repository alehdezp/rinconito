// Ganchos de la prueba de Minigolf a Toda Leche.
export function press(f) {
  f.emit('btn', { b: 'hit', p: 0.2 + Math.random() * 0.7, a: Math.random() * 6.28 });
}

const G = 'const g = window.__rinconito.app.game; const c = g.players.find((q) => q.name === "Carla");';

export async function play({ phone, screen, log, errors, sleep, shot }) {
  const run = (code) => screen.evaluate(`(() => { ${G} ${code} })()`);
  await screen.waitForFunction(() => window.__rinconito.app.game.renderer, null, { timeout: 20000 });
  // Sin gaviotas mientras se mide: un picotazo cambia la velocidad de la bola.
  await run('g.peck = () => {}; g.nextHole(); g.hole = -1; g.nextHole();');
  await sleep(900);
  await shot(screen, 'intro-1');
  await sleep(2600);
  await shot(screen, 'intro-2');
  await screen.waitForFunction(() => window.__rinconito.app.game.phase === 'play', null, { timeout: 15000 });
  await sleep(500);

  // 1) Con el dedo: tirachinas hacia la izquierda = tiro a la derecha.
  const dial = await phone.locator('#golf-dial').boundingBox();
  const cx = dial.x + dial.width / 2;
  const cy = dial.y + dial.height / 2;
  await run('Object.assign(c, { x: -8, z: -2, y: 0, vx: 0, vz: 0, vy: 0, buried: false, state: "ball" }); c.hitAt = -9;');
  await phone.mouse.move(cx, cy);
  await phone.mouse.down();
  await phone.mouse.move(cx - dial.width * 0.33, cy + 4, { steps: 6 });
  await sleep(250);
  await shot(phone, 'mando-tirachinas');
  await shot(screen, 'juego-tirachinas');
  await run('Object.assign(c, { x: -8, z: -2, y: 0, vx: 0, vz: 0, vy: 0, buried: false, state: "ball" }); c.hitAt = -9; window.__h = c.stats.hits;');
  await phone.mouse.up();
  await sleep(250);
  const a = await run('return { golpes: c.stats.hits - window.__h, vx: c.vx, vz: c.vz };');
  log('dedo:', JSON.stringify(a));
  if (a.golpes !== 1 || !(a.vx > 4)) errors.push('el tirachinas no pega hacia el lado contrario');

  // 2) Con sensores sintéticos: inclinar apunta y el golpe de muñeca pega.
  await phone.evaluate(() => {
    window.__t = { beta: 30, gamma: 0, swing: 0 };
    setInterval(() => {
      const q = window.__t;
      dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: q.beta, gamma: q.gamma }));
      const s = q.swing;
      dispatchEvent(new DeviceMotionEvent('devicemotion', { interval: 16, rotationRate: { alpha: s, beta: 0, gamma: 0 }, acceleration: { x: 0, y: s / 60, z: 0 }, accelerationIncludingGravity: { x: 0, y: 5, z: 8.5 } }));
    }, 16);
  });
  await phone.waitForFunction(() => document.querySelector('.golf .lbl')?.textContent.includes('GOLPEA') || document.querySelector('.golf')?.dataset.st !== 'juega', null, { timeout: 8000 });
  await run('c.done = false; g.closing = null; Object.assign(c, { x: -8, z: 3, y: 0, vx: 0, vz: 0, vy: 0, buried: false, state: "ball" }); c.hitAt = -9; c.aim = 3;');
  await phone.locator('text=Centrar').click();
  await sleep(300);
  await phone.evaluate(() => (window.__t.gamma = 9));
  await sleep(400);
  const aim = await run('return c.aim;');
  const btn = await phone.locator('#golf-btn').boundingBox();
  await phone.mouse.move(btn.x + btn.width / 2, btn.y + btn.height / 2);
  const swing = async (deg) => {
    await run('Object.assign(c, { x: -8, z: 3, y: 0, vx: 0, vz: 0, vy: 0, buried: false, state: "ball", done: false }); c.hitAt = -9; window.__h = c.stats.hits;');
    const st = await phone.locator('.golf').getAttribute('data-st');
    await phone.mouse.down();
    await sleep(420);
    if (deg) {
      await phone.evaluate((d) => (window.__t.swing = d), deg);
      await sleep(90);
      await phone.evaluate(() => (window.__t.swing = 0));
    }
    await sleep(130);
    const r = await run('return { golpes: c.stats.hits - window.__h, v: Math.hypot(c.vx, c.vz), fase: g.phase, state: c.state, y: c.y };');
    r.movil = st;
    await phone.mouse.up();
    await sleep(120);
    return r;
  };
  const soft = await swing(320);
  const hard = await swing(800);
  await shot(phone, 'mando-sensor');
  const none = await swing(0);
  log('sensores: puntería', aim.toFixed(2), 'suave', JSON.stringify(soft), 'fuerte', JSON.stringify(hard), 'sin golpe', JSON.stringify(none));
  if (Math.abs(aim) > 0.35) errors.push('inclinar a la derecha no apunta a la derecha');
  if (soft.golpes !== 1 || hard.golpes !== 1 || !(hard.v > soft.v * 1.4)) errors.push('el golpe de muñeca no mide la fuerza');
  if (none.golpes) errors.push('mantener sin golpear gasta un tiro');
  await run('Object.assign(c, { x: -8, z: 3, y: 0, vx: 0, vz: 0, vy: 0, state: "ball" }); c.hitAt = -9; window.__h = c.stats.hits;');
  await phone.mouse.down();
  await sleep(90);
  await phone.mouse.up();
  await sleep(150);
  if ((await run('return c.stats.hits - window.__h;')) !== 1) errors.push('el toque corto no da un golpecito');

  // 3) Arena: sacudir. 4) Gaviota.
  await run('Object.assign(c, { vx: 0, vz: 0, buried: true, inSand: true, dig: 0, state: "ball" });');
  await sleep(400);
  await shot(phone, 'mando-arena');
  await phone.evaluate(() => (window.__t.swing = 500));
  await sleep(1500);
  await phone.evaluate(() => (window.__t.swing = 0));
  const out = await run('return !c.buried;');
  log('sacudir saca de la arena:', out);
  if (!out) errors.push('sacudir no saca de la arena');
  await run('delete g.peck; c.done = true; c.times[g.hole] = 9.9; g.becomeBird(c);');
  await sleep(900);
  await shot(phone, 'mando-gaviota');
  await shot(screen, 'juego-gaviota');

  // Un vistazo a cada hoyo.
  for (let i = 0; i < 6; i++) {
    await run(`g.hole = ${i - 1}; g.nextHole(); g.phaseT = 0.01;`);
    await sleep(2600);
    await shot(screen, `hoyo-${i + 1}`);
  }
  const fps = await screen.evaluate(() => new Promise((res) => { let n = 0; const t0 = performance.now(); const f = () => { n++; performance.now() - t0 < 2000 ? requestAnimationFrame(f) : res(Math.round(n / 2)); }; requestAnimationFrame(f); }));
  log('fps en el hoyo 6:', fps, 'nitidez', await run('return g.renderer.quality;'));
  await run('g.endHole();');
  await sleep(1200);
  await shot(screen, 'tabla');
  await run('g.hole = 4; g.nextHole(); g.phaseT = 0.01;');
}

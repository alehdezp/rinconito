// Ganchos de la prueba de La Pella Más Grande.
export function press(f) {
  if (f.uis.at(-1)?.name === 'cabras') {
    f.emit('btn', { b: f.chose ? 'ready' : 'random' });
    f.chose = !f.chose;
    return;
  }
  // Pasadas de verdad: medio segundo de trocitos y un respiro.
  const x = (Math.random() - 0.5) * 0.14;
  for (let k = 0; k < 4; k++) for (let i = 0; i < 6; i++) setTimeout(() => f.emit('btn', { b: 'frota', l: 0.14, x }), k * 370 + i * 40);
}

export const fit = {
  pella: [{ layout: 'custom', name: 'pella', key: 'a' }, { st: 'corre', kg: '128,4', r: 1.9, v: 0.7, rec: [['🌰', 1], ['🍌', 0], ['🧀', 1]], next: ['🐐', 145], miel: 0, alerta: '' }],
  'pella-charco': [{ layout: 'custom', name: 'pella', key: 'b' }, { st: 'corre', kg: '8,2', r: 0.6, v: 0.1, rec: [['🌰', 0], ['🍇', 0], ['🍯', 0]], next: ['🍾', 13], miel: 5, alerta: 'palomas' }],
  'pella-pesaje': [{ layout: 'custom', name: 'pella', key: 'c' }, { st: 'pesa', kg: '¿?', r: 2.4, v: 0, rec: [['🌰', 1], ['🍇', 1], ['🍯', 0]], next: 0, miel: 0, alerta: '', toca: 1 }],
  'elegir-pella': [{ layout: 'custom', name: 'cabras', key: 'p', title: '¿Mago o maga?', rows: [['sex', 'Traje'], ['hair', 'Pelo'], ['gear', 'Detalle']], hint: '' }, { sex: ['👒', 'Maga'], hair: ['#1f1613', 'Pelo moreno'], gear: ['🌺', 'Flores en el sombrero'], ready: false, left: 20 }],
};

const G = 'const g = window.__rinconito.app.game; const c = g.players.find((q) => q.name === "Carla");';

export async function play({ part, phone, screen, log, errors, sleep, shot }) {
  const run = (code) => screen.evaluate(`(() => { ${G} ${code} })()`);
  const check = (ok, text) => ok || errors.push(text);
  const tap = (id) => phone.locator(id).dispatchEvent('pointerdown', { pointerId: 1 }).then(() => phone.locator(id).dispatchEvent('pointerup', { pointerId: 1 }));
  /** n pasadas con el dedo; dx: cuánto se tuercen (en px). */
  const rub = async (n, { dx = 0, len = 260, down = false } = {}) => {
    const b = await phone.locator('#pel-field').boundingBox();
    const [x, y] = [b.x + b.width / 2 - dx / 2, b.y + b.height * 0.5 + (down ? -len / 2 : len / 2)];
    for (let i = 0; i < n; i++) {
      await phone.mouse.move(x, y);
      await phone.mouse.down();
      await phone.mouse.move(x + dx, y + (down ? len : -len), { steps: 9 });
      await phone.mouse.up();
    }
  };
  await screen.waitForFunction(() => window.__rinconito.app.game.renderer, null, { timeout: 25000 });
  // Pista vacía y las demás apartadas: solo se mueve Carla.
  const alone = (s = 20, more = '') => run(`g.think = () => {}; g.phase = 'play'; g.closing = null; g.clock = 8; g.popups = []; g.crumbs = [];
    g.course.gofio.forEach((d) => (d.by = 15)); g.course.items.forEach((d) => (d.by = 15)); g.__w = g.__w || [g.course.walls, g.course.pools]; g.course.walls = []; g.course.pools = [];
    for (const p of g.players) if (p !== c) Object.assign(p, { s: -5, x: (p.i - 1.5) * 3, v: 0, vx: 0, slowT: -99 });
    Object.assign(c, { state: 'corre', place: 0, s: ${s}, x: 0, v: 0, vx: 0, aim: 0, hop: 0, vy: 0, wet: 0, honey: 0, slowT: -9, safeT: 0, hit: null, hitAt: -9 }); ${more}`);

  if (part !== 'a') {
    // Vestirse en el móvil.
    await run("g.phase = 'pick'; g.phaseT = 25; g.players.forEach((p) => (p.ready = false)); g.syncUi();");
    await phone.waitForSelector('#cab-listo', { timeout: 10000 });
    await sleep(300);
    const old = await run('return c.look;');
    await tap('#cab-sex-mas');
    await tap('#cab-hair-mas');
    await tap('#cab-gear-mas');
    await sleep(400);
    const look = await run('return c.look;');
    log('elegido:', JSON.stringify(look));
    check(look.sex !== old.sex && look.hair !== old.hair && look.gear !== old.gear, 'no se puede elegir mago o maga desde el móvil');
    await run('g.players.forEach((p, i) => { p.look = { sex: i % 2, hair: i, gear: [1, 4, 3, 2][i] }; });');
    await sleep(500);
    await shot(phone, 'mando-elegir');
    await shot(screen, 'elegir');
    await run('g.players.forEach((p, i) => { p.look = { sex: (i + 1) % 2, hair: 3 - i, gear: [5, 6, 4, 1][i] }; p.ready = i < 2; });');
    await sleep(500);
    await shot(screen, 'elegir-2');
    await run("g.phase = 'intro'; g.phaseT = 11.5; g.lastTick = 4; g.syncUi();");
    await sleep(1800);
    await shot(screen, 'intro-camino');
    await sleep(3600);
    await shot(screen, 'intro-pasos');
  }

  if (part !== 'b') {
    await run("g.phase = 'play'; g.syncUi();");
    await phone.waitForSelector('#pel-field', { timeout: 10000 });
    await sleep(400);

    // 1) Frotar empuja; más pasadas, más velocidad; hacia atrás no hace nada.
    await alone();
    await sleep(300);
    await rub(5, { down: true });
    const back = await run('return c.v;');
    await alone();
    await rub(3);
    const few = await run('return c.v;');
    await rub(9);
    const lots = await run('return c.v;');
    await shot(phone, 'mando-frota');
    log('velocidad: hacia atrás', back.toFixed(1), '· 3 pasadas', few.toFixed(1), '· 12 pasadas', lots.toFixed(1));
    check(back < 1 && few > 2 && lots > few + 1.5, 'frotar no empuja como debe');

    // 2) La pasada en diagonal gira hacia su lado; recta, no.
    const turn = async (dx) => {
      await alone();
      await rub(6, { dx });
      return run('return c.x;');
    };
    const [left, straight, right] = [await turn(-170), await turn(0), await turn(170)];
    log('giro: izquierda', left.toFixed(1), '· recto', straight.toFixed(1), '· derecha', right.toFixed(1));
    check(left < -1.2 && right > 1.2 && Math.abs(straight) < 0.5, 'la diagonal no gira');

    // 2b) Con sensor, inclinar también gira (y sin sensor basta el dedo, como arriba).
    const hold = async (gamma, ms) => {
      for (let i = 0; i < ms / 50; i++) {
        await phone.evaluate((g) => dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: 40, gamma: g })), gamma);
        await sleep(40);
      }
    };
    await hold(0, 500);
    await phone.locator('text=Centrar').click();
    const tilt = async (gamma) => {
      await alone(20, 'c.v = 9;');
      await hold(gamma, 1200);
      return run('return c.x;');
    };
    const [tl, t0, tr] = [await tilt(-18), await tilt(0), await tilt(18)];
    log('inclinar: izquierda', tl.toFixed(1), '· quieto', t0.toFixed(1), '· derecha', tr.toFixed(1));
    check(tl < -1 && tr > 1 && Math.abs(t0) < 0.4, 'inclinar el móvil no gira');
    await sleep(1700);

    // 3) Gofio e ingredientes: crece y se le pegan. Receta: siete kilos de regalo.
    await alone(20, 'const near = g.course.gofio.filter((d) => d.s > 22 && d.s < 60); near.forEach((d) => { d.by = 0; d.back = 0; d.x = 0; }); window.__kg = c.kg; window.__r = c.r;');
    await rub(8);
    const ate = await run('return { kg: c.kg - window.__kg, r: c.r - window.__r };');
    await alone(60, "c.recipe = 0; c.got = []; window.__k = c.parts.recetas; const ks = ['almendra', 'pasa', 'miel']; g.course.items.slice(0, 3).forEach((d, i) => Object.assign(d, { kind: ks[i], s: 64 + i * 2.5, x: 0, by: 0, back: 0 })); g.course.items.sort((a, b) => a.s - b.s); window.__st = c.stuck.length;");
    await rub(5);
    await sleep(500);
    const recipe = await run('return { pegados: c.stuck.length - window.__st, receta: c.parts.recetas - window.__k, miel: c.honey > 0 };');
    await shot(phone, 'mando-receta');
    log('gofio:', JSON.stringify(ate), '· receta:', JSON.stringify(recipe));
    check(ate.kg > 1 && ate.r > 0, 'el gofio no engorda la pella');
    check(recipe.pegados === 3 && recipe.receta === 7 && recipe.miel, 'la receta no da su premio');

    // 4) Una cabra que no cabe estorba y arranca gofio; la misma, ya grande, se traga.
    const goat = (kg) => alone(240, `const d = g.course.items[0]; Object.assign(d, { kind: 'cabra', s: 249, x: 0, by: 0, back: 0 }); g.course.items.sort((a, b) => a.s - b.s); c.parts.gofio += ${kg} - c.kg; c.kg = ${kg}; g.gain(c, 0, 'gofio'); window.__n = c.stats.things; window.__h = c.stats.hits; window.__kg = c.kg; c.v = 9;`);
    await goat(20);
    for (let i = 0; i < 40 && !(await run('return c.stats.hits > window.__h;')); i++) await sleep(50);
    await sleep(150);
    await shot(screen, 'juego-golpe');
    const small = await run('return { golpes: c.stats.hits - window.__h, perdidos: window.__kg - c.kg, trozos: g.crumbs.length };');
    await goat(60);
    await sleep(1300);
    await shot(screen, 'juego-traga');
    const big = await run('return { tragadas: c.stats.things - window.__n, kg: c.kg - window.__kg };');
    log('cabra con 20 kg:', JSON.stringify(small), '· con 60 kg:', JSON.stringify(big));
    check(small.golpes === 1 && small.perdidos > 0.3 && small.trozos > 0, 'lo que no cabe no estorba');
    check(big.tragadas === 1 && big.kg > 5, 'no se traga la cabra que ya cabe');

    // 5) Los trozos los recoge cualquiera; el charco ablanda; las palomas, si te paras.
    await alone(250, 'const o = g.players.find((q) => q.name === "Conchi"); Object.assign(o, { s: 250, x: 4, v: 8 }); g.crumbs = [{ s: 253, x: 4, vs: 0, vx: 0, kg: 2, t: 1, ph: 0 }]; window.__o = o; window.__kg = o.kg;');
    await sleep(900);
    const stolen = await run('return window.__o.kg - window.__kg;');
    await alone(200, 'g.course.pools = [{ s: 206, x: 0, r: 3 }]; c.v = 5; window.__kg = c.kg;');
    await sleep(1300);
    await shot(phone, 'mando-charco');
    const wet = await run('return window.__kg - c.kg;');
    await alone(262, 'c.slowT = 0; window.__kg = c.kg; c.v = 0;');
    await sleep(3200);
    await run('c.v = Math.min(c.v, 1);');
    await shot(screen, 'juego-palomas');
    const peck = await run('return { kg: window.__kg - c.kg, pican: c.peck };');
    log('trozo ajeno:', stolen.toFixed(1), '· charco:', wet.toFixed(1), '· palomas:', JSON.stringify(peck));
    check(stolen > 1.5, 'no se pueden recoger los trozos de otra');
  check(peck.pican && peck.kg > 0.2, 'las palomas no pican a la que se para');
    check(wet > 0.5, 'el charco no ablanda');

    // 6) La grande aparta a la pequeña y no le quita nada.
    await alone(270, 'const o = window.__o; Object.assign(o, { s: 274, x: 0.4, v: 0, vx: 0 }); g.gain(c, 100, "gofio"); c.v = 10; window.__kg = o.kg;');
    await sleep(900);
    const push = await run('return { va: window.__o.s - 274, x: window.__o.x, kg: window.__kg - window.__o.kg, sigue: c.v };');
    log('empujón:', JSON.stringify(push));
    check(push.va + Math.abs(push.x) > 1 && Math.abs(push.kg) < 1, 'la grande no aparta a la pequeña');

    // 7) El pesaje suma hasta el peso exacto y gana la que más pesa.
    await run('g.course.walls = g.__w[0]; g.course.pools = g.__w[1]; g.players.forEach((p, i) => p !== c && g.gain(p, 30 + i * 25, "gofio")); g.startWeigh();');
    for (let i = 0; i < 80 && !(await run('return g.stamped;')); i++) await sleep(100);
    const s = await run('const q = g.scale(); return { marca: q.kg, pesa: q.p.kg, humana: !q.p.isBot };');
    log('báscula:', JSON.stringify(s));
    check(Math.abs(s.marca - s.pesa) < 0.05, 'la báscula no marca lo que pesa la pella');
    await shot(phone, 'mando-pesaje');
    await run('delete g.think;');
  }

  if (part === 'a') return;
  // Carrera entera con bots: fotos en cada zona, fps y pesaje.
  await run(`g.phase = 'play'; g.syncUi(); g.clock = 5; g.humans = () => g.players; for (const p of g.players) p.isBot = true;`);
  const until = (s) => run(`for (let i = 0; i < 60 * 80 && g.phase === 'play' && Math.max(...g.players.map((p) => p.s)) < ${s}; i++) g.update(1 / 60);`);
  for (const [s, name] of [[60, 'monte'], [120, 'desvio'], [320, 'molino'], [520, 'pueblo']]) {
    await until(s);
    await sleep(1500);
    await shot(screen, `carrera-${name}`);
  }
  const fps = await screen.evaluate(() => new Promise((res) => { let n = 0; const t0 = performance.now(); const f = () => { n++; performance.now() - t0 < 2000 ? requestAnimationFrame(f) : res(Math.round(n / 2)); }; requestAnimationFrame(f); }));
  log('fps con cuatro vistas:', fps, 'nitidez', await run('return g.renderer.quality.toFixed(2);'));
  check(fps >= 50, `solo ${fps} fps con cuatro vistas`);
  await until(690);
  await sleep(1200);
  await shot(screen, 'carrera-meta');
  await run("g.humans = () => [c];");
  await sleep(400);
  await shot(screen, 'carrera-una');
  await run("g.humans = () => g.players; for (let i = 0; i < 60 * 60 && g.phase === 'play'; i++) g.update(1 / 60);");
  await sleep(2600);
  await shot(screen, 'pesaje-1');
  await sleep(1500);
  await shot(screen, 'pesaje-2');
  await run('while (g.turn < g.queue.length - 1) g.update(1 / 60);');
  await sleep(4200);
  await shot(screen, 'pesaje-3');
  await run('while (g.turn < g.queue.length) g.update(1 / 60);');
  await sleep(2200);
  await shot(screen, 'pesaje-final');
  await run('for (const p of g.players) p.isBot = !["Ana", "Berto", "Carla"].includes(p.name);');
}

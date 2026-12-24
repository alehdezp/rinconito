// Ganchos de la prueba de Cholazo Limpio.
export function press(f) {
  for (let i = 0; i < 3; i++) setTimeout(() => f.emit('btn', Math.random() < 0.15 ? { b: 'super' } : { b: 'tira', a: Math.random() * 2.4 - 1.2, c: Math.random() < 0.3 ? 1.2 : 0 }), i * 450);
}

const G = 'const g = window.__rinconito.app.game; const c = g.players.find((q) => q.name === "Carla");';

export async function play({ phone, screen, log, errors, sleep, shot }) {
  const run = (code) => screen.evaluate(`(() => { ${G} ${code} })()`);
  /** Desliza de verdad: `a` = dirección (0 arriba, + derecha), `c` = giro final. */
  const swipe = async (a, c = 0, { hold = 0, drop = true, len = 0.7 } = {}) => {
    const b = await phone.locator('#chl-field').boundingBox();
    let x = b.x + b.width / 2 - Math.sin(a) * b.width * 0.2;
    let y = b.y + b.height * 0.75;
    await phone.mouse.move(x, y);
    await phone.mouse.down();
    for (let i = 0; i < 14; i++) {
      const k = a + (i < 7 ? 0 : c * Math.min(1, (i - 6) / 4));
      x += (Math.sin(k) * b.width * len) / 14;
      y -= (Math.cos(k) * b.width * len) / 14;
      await phone.mouse.move(x, y);
    }
    await sleep(hold);
    if (drop) await phone.mouse.up();
  };
  await screen.waitForFunction(() => window.__rinconito.app.game.renderer, null, { timeout: 20000 });
  await run('g.roundN = -1; g.nextRound();');
  await sleep(7100);
  await shot(screen, 'intro-pasos');

  // Solo quedan los nietos que hacen falta, quietos, y nadie más tira.
  const fresh = (kids) => `g.think = () => {}; g.clock = 40; g.due = []; g.cholas = []; g.kids = []; Object.assign(c, { target: null, draw: null, hand: true, burst: null, queued: null, score: 0, streak: 0 });
    for (const [x, z, who] of ${JSON.stringify(kids)}) { const o = who ? g.players.find((q) => q !== c) : c; const k = g.spawn(o); Object.assign(k, { x, z, kind: 'movil', state: 'para', t: 99, vx: 0, vz: 0, y: 0, vy: 0 }); }
    for (const p of g.players) if (p !== c) Object.assign(p, { hand: false, reloadT: 99, burst: null, queued: null, charge: 0 });`;
  // Ángulo que se ve en la tele de la abuela al punto (x, z): lo que haría una persona.
  const seen = (x, z) => run(`const r = g.renderer; const [x0, y0] = r.at(c.gx + 0.45, 0.9, 6.6, 1600, 900); const [x1, y1] = r.at(${x}, 0.9, ${z}, 1600, 900); return Math.atan2(x1 - x0, y0 - y1);`);
  await run('g.phaseT = 0.02;');
  await sleep(300);

  // 1) Recto a tres sitios: la dirección del dedo es la que se ve en la tele.
  const got = [];
  for (const [x, z] of [[-4, 0], [2.7, -6], [10.5, 2.5]]) {
    await run(fresh([[x, z]]));
    await sleep(150);
    await swipe(await seen(x, z));
    await sleep(1200);
    got.push(await run('return c.score;'));
  }
  log('deslizar recto a tres nietos:', got.join(' '));
  if (got.some((n) => n !== 1)) errors.push('deslizar recto no le da al nieto');

  // 2) Curvar: sale hacia donde empieza el gesto y gira hacia cada lado.
  const bends = [];
  for (const c of [1.1, -1.1]) {
    await run(fresh([]));
    await sleep(150);
    await swipe(0, c);
    await sleep(120);
    bends.push(await run('const q = g.cholas.find((k) => k.p === c); return q ? { gira: +q.path.c.toFixed(2), efecto: q.curve } : null;'));
    await sleep(1100);
  }
  log('curvar a la derecha y a la izquierda:', JSON.stringify(bends));
  if (!(bends[0]?.gira > 0.5 && bends[1]?.gira < -0.5)) errors.push('curvar el dedo no hace girar la chola');

  // 3) Escondido tras la sábana: recto choca; con efecto, se le da y vale 2.
  await run(fresh([[5.4, -1.5]]));
  await sleep(200);
  await swipe(await seen(5.4, -1.5));
  await sleep(1200);
  const wall = await run('return c.score;');
  const t = await run(`const k = g.kids[0]; for (const turn of [0.8, 1.1, 1.4, -0.8, -1.1, -1.4]) for (let a = -1.2; a < 1.2; a += 0.05) if (g.solve(c, { a, c: turn }).kid === k) return { a, c: turn }; return null;`);
  if (t) await swipe(t.a, t.c, { hold: 350, drop: false });
  await shot(phone, 'mando-curva');
  await shot(screen, 'juego-curva');
  const before = await run('return { linea: !!c.line, da: !!c.line?.kid };');
  await phone.mouse.up();
  await sleep(1400);
  const curve = await run('return c.score;');
  log('tras la sábana: recto', wall, '· con efecto', curve, JSON.stringify(t), '· dibujo en la tele', JSON.stringify(before));
  if (wall !== 0 || curve !== 2) errors.push('con efecto no se le da al que está tras la sábana');
  if (!before.linea) errors.push('la tele no enseña por dónde irá la chola');

  // 4) Gestos que no valen: un toque y deslizar hacia abajo no gastan chola.
  await run('window.__n = c.stats.throws;');
  await swipe(0, 0, { len: 0.03 });
  await sleep(150);
  await swipe(3.1);
  await sleep(250);
  const bad = await run('return { tiros: c.stats.throws - window.__n, dibujo: !!c.draw };');
  if (bad.tiros || bad.dibujo) errors.push(`un gesto que no vale gasta chola ${JSON.stringify(bad)}`);

  // 5) Súper: no sale sin cargar; cargado, la ráfaga entera.
  await run(fresh([[1, -1]]) + 'c.charge = 0; window.__n = c.stats.throws;');
  await phone.locator('#chl-super').click({ force: true });
  await sleep(300);
  const early = await run('return c.stats.throws - window.__n;');
  await run('c.charge = 13;');
  await swipe(await seen(1, -1));
  await sleep(1100);
  await run(fresh([[1, -1]]) + 'window.__n = c.stats.throws;');
  await sleep(200);
  await shot(phone, 'mando-super');
  await phone.locator('#chl-super').click({ force: true });
  await sleep(1200);
  await shot(screen, 'juego-super');
  await sleep(2400);
  const burst = await run('return { cholas: c.stats.throws - window.__n, puntos: c.score, carga: c.charge };');
  log('súper sin cargar', early, '· cargado', JSON.stringify(burst));
  if (early || burst.cholas !== 20 || burst.puntos < 7 || burst.carga) errors.push('el súper cholazo no va');

  // Un vistazo a cada sitio, y lo más cargado: cuatro ráfagas y cuatro dibujos.
  await run('delete g.think;');
  for (let i = 0; i < 3; i++) {
    await run(`g.roundN = ${i - 1}; g.nextRound(); g.phaseT = 0.01;`);
    await sleep(2600);
    await shot(screen, `sitio-${i + 1}`);
  }
  await run('window.__i = setInterval(() => g.players.forEach((p, i) => { p.draw = { a: Math.sin(g.time + i), c: 1 }; if (i < 3) { p.charge = 14; g.unleash(p); } }), 50);');
  await sleep(700);
  const fps = await screen.evaluate(() => new Promise((res) => { let n = 0; const t0 = performance.now(); const f = () => { n++; performance.now() - t0 < 2000 ? requestAnimationFrame(f) : res(Math.round(n / 2)); }; requestAnimationFrame(f); }));
  await shot(screen, 'a-tope');
  await run('clearInterval(window.__i); g.players.forEach((p) => (p.draw = null));');
  log('fps con tres ráfagas y dibujo:', fps, 'nitidez', await run('return g.renderer.quality;'));
  await run('g.roundN = 1; g.nextRound(); g.phaseT = 0.01;');
}

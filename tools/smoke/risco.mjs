// Ganchos de la prueba de Cabra al Risco.
export function press(f) {
  if (f.uis.at(-1)?.name === 'cabras') {
    f.emit('btn', { b: f.chose ? 'ready' : 'random' });
    f.chose = !f.chose;
    return;
  }
  for (let i = 0; i < 3; i++) setTimeout(() => f.emit('btn', Math.random() < 0.2 ? { b: 'accion' } : { b: 'salta', a: Math.random() * 1.6 - 0.8, l: Math.random() }), i * 450);
}

const G = 'const g = window.__rinconito.app.game; const c = g.players.find((q) => q.name === "Carla");';

// Dos mitades que se pueden lanzar a la vez: `a` (reglas) y `b` (lo que se ve).
export async function play({ part, phone, screen, log, errors, sleep, shot }) {
  const run = (code) => screen.evaluate(`(() => { ${G} ${code} })()`);
  const swipe = async (a, len = 0.45, { hold = 0, drop = true } = {}) => {
    const b = await phone.locator('#ris-field').boundingBox();
    const size = Math.min(b.width, b.height);
    const [x, y] = [b.x + b.width / 2, b.y + b.height * 0.6];
    await phone.mouse.move(x, y);
    await phone.mouse.down();
    await phone.mouse.move(x + Math.sin(a) * size * len, y - Math.cos(a) * size * len, { steps: 6 });
    await sleep(hold);
    if (drop) await phone.mouse.up();
  };
  const tap = (id) => phone.locator(id).dispatchEvent('pointerdown', { pointerId: 1 }).then(() => phone.locator(id).dispatchEvent('pointerup', { pointerId: 1 }));
  await screen.waitForFunction(() => window.__rinconito.app.game.renderer, null, { timeout: 20000 });

  if (part !== 'a') {
  // Elegir en el móvil: raza, color y gnomo.
  await run("g.roundN = -1; g.phase = 'pick'; g.phaseT = 25; g.setMountain(0); g.players.forEach((p) => (p.ready = false)); g.syncUi();");
  await phone.waitForSelector('#cab-listo', { timeout: 10000 });
  await sleep(300);
  for (let i = 0; i < 9 && (await run('return c.look.gear;')) !== 3; i++) await tap('#cab-gear-mas'), await sleep(120);
  const breed = await run('return c.look.breed;');
  await tap('#cab-breed-mas');
  await tap('#cab-coat-menos');
  await sleep(400);
  const look = await run('return c.look;');
  log('elegido:', JSON.stringify(look));
  if (look.gear !== 3 || look.breed === breed) errors.push('no se puede elegir la cabra desde el móvil');
  await shot(phone, 'mando-elegir');
  await shot(screen, 'elegir');
  await run('g.players.forEach((p, i) => { p.look = { breed: i, coat: [0, 1, 2, 4][i], gear: [1, 3, 6, 4][i] }; });');
  await sleep(600);
  await shot(screen, 'elegir-razas');
  await run('g.players.forEach((p, i) => { p.look = { breed: 3 - i, coat: [5, 7, 3, 6][i], gear: [2, 5, 7, 3][i] }; p.ready = i < 2; });');
  await sleep(700);
  await shot(screen, 'elegir-razas-2');
  for (let i = 0; i < 3; i++) {
    await run(`g.roundN = ${i - 1}; g.nextRound();`);
    await sleep(2300);
    await shot(screen, `montana-${i + 1}`);
  }
  await run('g.roundN = -1; g.nextRound();');
  await sleep(6500);
  await shot(screen, 'intro-pasos');
  }

  if (part !== 'b') {
  await run('g.roundN = -1; g.nextRound();');

  // Todo quieto: solo se mueve Carla.
  await run('g.think = () => {}; g.phaseT = 0.02;');
  await sleep(500);
  const still = 'g.stones = []; g.ledges.forEach((l) => g.mend(l)); g.closing = null; g.clock = 5; for (const p of g.players) if (p !== c) Object.assign(p, { state: "pie", stunT: 99, hold: null, jump: null, ledge: g.ledges[0], safe: g.ledges[0], x: p.home, y: 0, z: g.ledges[0].z });';
  const stand = (kind) => `const l = g.ledges.find((q) => q.kind === '${kind}' && q.y > 16 && q.next.length); Object.assign(c, { state: 'pie', t: 1, hold: null, stunT: 0, jump: null, queued: null, ledge: l, safe: g.ledges.find((q) => q.kind === 'meseta' && q.y > 5), x: l.x, y: l.y, z: l.z });`;

  // 1) Deslizar hacia la repisa, tal como se ve en la tele: llega.
  let ok = 0;
  for (let i = 0; i < 4; i++) {
    await run(still + stand('ancha'));
    await sleep(900);
    const a = await run('const n = c.ledge.next[0]; window.__to = n; return g.seen(c, n.x, n.y, n.z);');
    await swipe(a, 0.4);
    await sleep(900);
    ok += (await run('return c.ledge === window.__to;')) ? 1 : 0;
  }
  log('saltos hacia la repisa que se ve:', ok, 'de 4');
  if (ok < 4) errors.push('deslizar hacia una repisa no lleva a ella');

  // 2) El dibujo del salto y el gesto largo.
  await run(still + stand('ancha'));
  await sleep(900);
  await swipe(await run('const n = c.ledge.next[0]; return g.seen(c, n.x, n.y, n.z);'), 0.4, { hold: 300, drop: false });
  await shot(screen, 'juego-dibujo');
  await shot(phone, 'mando-dibujo');
  if (!(await run('return !!c.plan?.to;'))) errors.push('la tele no enseña el salto que se dibuja');
  await phone.mouse.up();

  // 3) Al vacío: cae, y vuelve a la última ancha.
  await run(still + stand('ancha') + 'window.__d = c.stats.deaths;');
  await sleep(300);
  await swipe(-1.57);
  const side = await run('return !c.jump?.to;');
  await run('if (c.state === "pie" || c.jump?.to) { c.jump = null; c.state = "pie"; g.leap(c, { x: c.x + 4, y: c.y }); }');
  await sleep(850);
  await shot(screen, 'juego-caida');
  await shot(phone, 'mando-caida');
  await sleep(900);
  await shot(screen, 'juego-alma');
  await sleep(1300);
  const back = await run('return { muertes: c.stats.deaths - window.__d, estado: c.state, ancha: c.ledge === c.safe };');
  log('salto al vacío:', side, JSON.stringify(back));
  if (back.muertes !== 1 || back.estado !== 'pie' || !back.ancha) errors.push('tras caer no vuelve a la última repisa ancha');

  // 4) Estrecha: se cansa. Agrietada: se rompe. Testarazo: tira a la otra.
  await run(still + stand('estrecha') + 'c.hold = 1; c.holdMax = 2.6;');
  await sleep(650);
  await shot(screen, 'juego-estrecha');
  await shot(phone, 'mando-tiembla');
  await sleep(700);
  const tired = await run('return c.state;');
  await run(still + stand('suelta') + 'c.ledge.brokeAt = g.time + 0.4;');
  await sleep(750);
  const broke = await run('return c.state;');
  await run(still + stand('estrecha') + 'const o = g.players.find((q) => q.name === "Conchi"); window.__k = c.stats.knocks; Object.assign(o, { state: "pie", ledge: c.ledge, x: c.x, y: c.y, z: c.z }); const l0 = c.ledge; c.ledge = null; c.y -= 2; g.leap(c, { to: l0, x: l0.x, y: l0.y, clean: true });');
  await sleep(750);
  const knock = await run('return { suyo: c.state, otra: g.players.find((q) => q.name === "Conchi").state, n: c.stats.knocks - window.__k };');
  await shot(screen, 'juego-testarazo');
  log('cansada:', tired, '· rota:', broke, '· testarazo:', JSON.stringify(knock));
  if (!['cae', 'alma'].includes(tired)) errors.push('en la estrecha no se cansa');
  if (!['cae', 'alma'].includes(broke)) errors.push('la agrietada no se rompe');
  if (!['cae', 'alma'].includes(knock.otra) || knock.suyo !== 'pie' || knock.n !== 1) errors.push('el testarazo no tira a la otra');

  // 5) Hinojo: el botón la salva en plena caída.
  await run(still + stand('ancha') + 'c.fennel = true; g.leap(c, { x: c.x + 4, y: c.y });');
  await sleep(700);
  await shot(phone, 'mando-hinojo');
  await tap('#ris-btn');
  await sleep(450);
  await shot(screen, 'juego-super');
  await sleep(1000);
  const saved = await run('return { estado: c.state, hinojo: c.fennel };');
  log('súper brinco en plena caída:', JSON.stringify(saved));
  if (saved.estado !== 'pie' || saved.hinojo) errors.push('el hinojo no salva de la caída');

  // 6) La cima: tres golpes y bandera arriba.
  await run(still + 'Object.assign(c, { state: "pie", ledge: null, x: 0, y: 67, z: g.summit.z, jump: null }); g.leap(c, { to: g.summit, x: 0, y: g.summit.y, clean: true });');
  await sleep(1500);
  await shot(phone, 'mando-cima');
  await shot(screen, 'juego-cima');
  const bare = await run('return g.renderer.models.find((q) => q.p === c).pole.visible;');
  if (bare) errors.push('la bandera se ve antes de clavarla');
  // Un toque suelto en cualquier sitio ya cuenta como golpe.
  for (let i = 0; i < 2; i++) await tap('#ris-field'), await sleep(200);
  await tap('#ris-btn');
  await sleep(700);
  const top = await run('return { estado: c.state, puesto: c.place };');
  log('cima:', JSON.stringify(top));
  if (top.estado !== 'arriba' || top.puesto !== 1) errors.push('no se puede clavar la bandera');
  await shot(screen, 'juego-bandera');
  await shot(phone, 'mando-arriba');

  // 7) La piedra: rompe una repisa de la otra sin tocarla ni cerrarle el paso.
  await run(still + stand('ancha') + `const o = g.players.find((q) => q.name === 'Conchi'); const m = g.ledges.find((q) => q.kind === 'meseta' && q.y > 5); Object.assign(o, { ledge: m, safe: m, x: m.x, y: m.y, z: m.z, peaceT: 0, place: 0 }); c.place = 0; c.stoneT = 0; for (const p of g.players) if (p !== c && p !== o) p.peaceT = 99; window.__o = o;`);
  await sleep(300);
  await tap('#ris-stone');
  await sleep(500);
  await shot(screen, 'juego-piedra');
  await sleep(1000);
  const rock = await run('return { rotas: g.ledges.filter((l) => l.gone).length, otra: window.__o.state, salida: g.reachable(window.__o).some((l) => l.y > window.__o.y + 0.5), espera: Math.ceil(c.stoneT) };');
  await run('Object.assign(c, { state: "arriba", stoneT: 0 });');
  await sleep(200);
  await run('g.throwStone(c);');
  const none = await run('return g.stones.length;');
  log('piedra:', JSON.stringify(rock), '· desde la cima:', none);
  if (rock.rotas !== 1 || rock.otra !== 'pie' || !rock.salida || rock.espera < 3) errors.push('la piedra no rompe el camino como debe');
  if (none) errors.push('se pueden tirar piedras desde la cima');
  }

  if (part === 'a') return;
  // Con todo en marcha: fotos en cada montaña y fps.
  await run('delete g.think;');
  for (let i = 0; i < 3; i++) {
    await run(`g.roundN = ${i - 1}; g.nextRound(); g.phaseT = 0.01; g.humans = () => ${i === 1 ? '[c]' : i === 2 ? 'g.players.slice(0, 2)' : 'g.players'}; g.isAuto = true; for (const p of g.players) p.isBot = true;`);
    await sleep(8500);
    await shot(screen, `subida-${i + 1}`);
  }
  await run('g.humans = () => g.players;');
  await sleep(300);
  const fps = await screen.evaluate(() => new Promise((res) => { let n = 0; const t0 = performance.now(); const f = () => { n++; performance.now() - t0 < 2000 ? requestAnimationFrame(f) : res(Math.round(n / 2)); }; requestAnimationFrame(f); }));
  log('fps con cuatro vistas:', fps, 'nitidez', await run('return g.renderer.quality.toFixed(2);'));
  await shot(screen, 'subida-4');
  await run('for (let i = 0; i < 60 * 80 && g.phase === "play"; i++) g.update(1 / 60);');
  await sleep(1500);
  await shot(screen, 'tabla');
  await run('for (const p of g.players) p.isBot = !["Ana", "Berto", "Carla"].includes(p.name); g.roundN = 1; g.nextRound(); g.phaseT = 0.01;');
}

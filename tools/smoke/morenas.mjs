// Ganchos de la prueba de A por Morenas.
const ui = (key) => ({ layout: 'custom', name: 'morenas', key, fisher: 'Seña Carmela', place: 'Los Charcones' });
export const fit = {
  morenas: [ui('a'), { st: 'ya', pts: 12, ev: 1, msg: '' }],
  'morenas-salpica': [ui('b'), { st: 'salpica', pts: 12 }],
  'morenas-tira': [ui('c'), { st: 'tira', pts: 12, val: 5, n: 3, de: 8, ag: 3, dur: 1000 }],
  'morenas-aguanta': [ui('d'), { st: 'aguanta', pts: 12, val: 5, n: 3, de: 8, ag: 1, dur: 1000 }],
  'morenas-mordisco': [ui('e'), { st: 'pata', pts: 12 }],
};

export function press(f) {
  for (let i = 0; i < 4; i++) setTimeout(() => f.emit('btn', { b: Math.random() < 0.4 ? 'lazo' : 'tira' }), i * 330);
}

const G = 'const g = window.__rinconito.app.game; const c = g.players.find((q) => q.name === "Carla");';

// Dos mitades que se pueden lanzar a la vez: `a` (reglas) y `b` (lo que se ve).
export async function play({ part, phone, screen, log, errors, sleep, shot }) {
  const run = (code) => screen.evaluate(`(() => { ${G} ${code} })()`);
  const until = async (code, ms = 4000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (await run(`return !!(${code});`)) return true;
      await sleep(15);
    }
    return false;
  };
  const check = (ok, text) => ok || errors.push(text);
  /** Foto con la partida parada: los golpes duran un segundo. */
  const still = async (name, mando) => {
    await run('g.update0 = g.update; g.update = () => {};');
    await shot(screen, name);
    if (mando) await shot(phone, mando);
    await run('g.update = g.update0;');
  };
  const tap = (id) => phone.locator(id).dispatchEvent('pointerdown', { pointerId: 1 }).then(() => phone.locator(id).dispatchEvent('pointerup', { pointerId: 1 }));
  /** Tirón de verdad: el dedo baja por el móvil. */
  const pull = async () => {
    const b = await phone.locator('#mor-play').boundingBox();
    const [x, y] = [b.x + b.width / 2, b.y + b.height * 0.35];
    await phone.mouse.move(x, y);
    await phone.mouse.down();
    await phone.mouse.move(x, y + b.height * 0.25, { steps: 3 });
    await phone.mouse.up();
  };
  await screen.waitForFunction(() => window.__rinconito.app.game.renderer, null, { timeout: 20000 });

  if (part !== 'b') {
    // Charco vacío: solo Carla y lo que se ponga a mano.
    await run('g.roundN = -1; g.nextRound(); g.phaseT = 0.02; g.think = () => {}; g.director = () => {}; g.input0 = g.input; g.input = (id, d) => id === c.id && g.input0(id, d);');
    await sleep(500);
    const others = 'g.clock = 30; g.wave = null; g.eels = []; g.players.filter((q) => q !== c).forEach((q, i) => Object.assign(q, { state: "corre", eel: null, x: 7 + i * 1.6, z: 3.6, px: 0, pz: 0, wetT: 0, stick: { x: 0, y: 0 } }));';
    const set = (k, up = true, extra = '') => `${others} Object.assign(c, { state: 'corre', eel: null, target: null, x: 0, z: 0.5, px: 0, pz: 0, splashT: 0, round: 0, score: 0, face: Math.PI }); const m = g.spawn(${k}, { hole: g.holes[0] }); Object.assign(m, { mode: 'nada', hole: null, to: g.holes[2], x: 0, z: -1.5, up: ${up}, bobT: 99, size: { ...m.size, speed: 0 } }); window.__m = m; ${extra}`;

    // 1) La palanca mueve al personaje hacia donde va el dedo.
    await run(others + 'Object.assign(c, { state: "corre", x: 0, z: 2 });');
    const b = await phone.locator('#mor-field').boundingBox();
    const [mx, my] = [b.x + b.width / 2, b.y + b.height / 2];
    await phone.mouse.move(mx, my);
    await phone.mouse.down();
    await phone.mouse.move(mx + 90, my, { steps: 4 });
    await sleep(600);
    await shot(phone, 'mando-correr');
    const right = await run('return c.x;');
    await phone.mouse.move(mx, my - 90, { steps: 4 });
    await sleep(500);
    const up = await run('return c.z;');
    await phone.mouse.up();
    await sleep(400);
    const v = await run('return Math.hypot(c.vx, c.vz);');
    log('palanca: derecha hasta', right.toFixed(1), '· arriba hasta', up.toFixed(1), '· al soltar', v.toFixed(2));
    check(right > 2 && up < 1.2 && v < 0.4, 'la palanca no mueve bien al personaje');

    // 2) Con la cabeza dentro no se puede; con la cabeza fuera, sí.
    await run(set(1, false));
    await sleep(250);
    await shot(phone, 'mando-espera-cabeza');
    await tap('#mor-lazo');
    await sleep(400);
    const early = await run('return { st: c.state, msg: c.last[1] };');
    await run(set(1));
    await until('g.hint(c) === "ya"');
    await sleep(200);
    await shot(phone, 'mando-lazo');
    await shot(screen, 'juego-lazo-listo');
    await tap('#mor-lazo');
    const hooked = await until('c.state === "lucha"', 1500);
    log('lazo sin cabeza:', JSON.stringify(early), '· con cabeza:', hooked);
    check(early.st !== 'lucha' && /cabeza/.test(early.msg), 'se puede enganchar sin que asome la cabeza');
    check(hooked, 'el botón del lazo no engancha');

    // 3) Tirar en verde deslizando: la mediana sale y suma 2.
    let pulls = 0;
    while (pulls < 9 && (await run('return c.state;')) === 'lucha') {
      if (!(await until('c.state !== "lucha" || (c.eel.fight.go && c.eel.fight.t > 0.35)', 2500))) break;
      if ((await run('return c.state;')) !== 'lucha') break;
      if (!pulls) await shot(phone, 'mando-tira'), await shot(screen, 'juego-tira');
      await pull();
      pulls++;
      await sleep(260);
    }
    await sleep(150);
    await shot(screen, 'juego-pesca');
    const got = await run('return { pts: c.score, mal: c.badAt != null };');
    await sleep(1900);
    const pail = await run('return c.catches.length;');
    log('mediana:', JSON.stringify(got), 'con', pulls, 'tirones · en el balde:', pail);
    check(got.pts === 2 && pail === 1, 'tirar en verde no saca la mediana');

    // 4) Tirar en rojo: primero avisa, luego coletazo (si está lejos).
    const fight = (k, go, done, t = 9) => set(k, true, `m.done = ${done}; c.state = 'lucha'; c.eel = m; c.tugAt = -9; m.holders = [{ p: c, grip: m.size.grip, tugged: true, tugs: 0 }]; m.mode = 'lucha'; m.fight = { go: ${go}, t: ${t} - 1, dur: ${t} }; g.sendAll();`);
    await run(fight(1, false, 1));
    await sleep(450);
    await shot(phone, 'mando-aguanta');
    await shot(screen, 'juego-aguanta');
    await pull();
    await sleep(350);
    const warned = await run('return { st: c.state, msg: c.last[1] };');
    await pull();
    await until('c.state === "culo"', 800);
    await sleep(130);
    const slap = await run('return { st: c.state, msg: c.last[1], morena: window.__m.mode };');
    await still('juego-coletazo', 'mando-coletazo');
    log('en rojo:', JSON.stringify(warned), '→', JSON.stringify(slap));
    check(warned.st === 'lucha' && /rojo/i.test(warned.msg), 'el primer tirón en rojo no avisa');
    check(slap.st === 'culo' && slap.morena === 'pega' && /rojo/.test(slap.msg), 'tirar en rojo no da el coletazo');
    const free = await until('window.__m.mode === "suelta" && c.state === "corre"', 2500);
    check(free, 'tras el coletazo no queda suelta la morena o no se levanta');

    // 5) Casi en la orilla: mordisco en la pierna.
    await run(fight(2, false, 6));
    await sleep(300);
    for (let i = 0; i < 3; i++) await pull(), await sleep(330);
    const bite = await run('return { st: c.state, morena: window.__m.mode };');
    await still('juego-mordisco', 'mando-mordisco');
    log('en rojo y al lado:', JSON.stringify(bite));
    check(bite.st === 'pata' && bite.morena === 'muerde', 'cerca de la pierna no muerde');

    // 6) No tirar en verde: se escurre, sin golpe.
    await run(fight(1, true, 1, 1.4) + 'm.holders[0].tugged = false; m.holders[0].grip = 1;');
    const slip = await until('c.state !== "lucha"', 2000);
    const how = await run('return { st: c.state, msg: c.last[1], morena: window.__m.mode };');
    log('sin tirar:', slip, JSON.stringify(how));
    check(slip && how.morena === 'suelta' && /verde/.test(how.msg) && !['culo', 'pata'].includes(how.st), 'dormirse en verde no la deja escapar como debe');

    // 7) Robar la que se le ha escapado a otra.
    await run(set(0) + 'const o = g.players.find((q) => q !== c); g.setLoose(m, null); m.flee = Math.PI; m.lostBy = o; m.x = 0; m.z = -1; window.__s = c.stats.stolen;');
    await sleep(150);
    await tap('#mor-lazo');
    const stole = (await until('c.state === "lucha"', 1200)) && (await run('return c.stats.stolen - window.__s;'));
    await shot(screen, 'juego-robo');
    log('robada:', stole);
    check(stole === 1, 'no se puede robar una morena suelta');

    // 8) La grande entre dos: 3 y 2.
    await run(`${set(2)} const o = g.players.find((q) => q !== c); Object.assign(o, { x: -2.6, z: -1.6, score: 0, state: 'lucha', eel: m, tugAt: -9 }); window.__o = o; m.mode = 'lucha'; m.x = 0; m.z = -1.4; m.holders = [{ p: o, grip: 3, tugged: true, tugs: 0 }]; m.fight = { go: true, t: 8, dur: 9 };`);
    await sleep(200);
    await tap('#mor-lazo');
    const both = await until('window.__m.holders.length === 2', 1200);
    await run('window.__m.done = 6; window.__m.holders[1].tugged = true;');
    await sleep(350);
    await shot(screen, 'juego-entre-dos');
    for (let i = 0; i < 4 && (await run('return c.state;')) === 'lucha'; i++) await pull(), await sleep(330);
    const share = await run('return { otra: window.__o.score, carla: c.score };');
    await sleep(450);
    await shot(screen, 'juego-grande-fuera');
    log('entre dos:', both, JSON.stringify(share));
    check(both && share.otra === 3 && share.carla === 2, 'la grande no se reparte entre dos');

    // 9) Salpicar: empuja, pero no a quien está tirando.
    await run(`${others} Object.assign(c, { state: 'corre', eel: null, x: 0, z: 3, splashT: 0 }); const o = g.players.find((q) => q !== c); Object.assign(o, { x: 1.7, z: 3 }); window.__o = o;`);
    await sleep(250);
    await shot(phone, 'mando-salpica');
    await tap('#mor-lazo');
    await sleep(200);
    await shot(screen, 'juego-salpicar');
    await sleep(500);
    const push = await run('const x = window.__o.x; Object.assign(window.__o, { wetT: 0, state: "lucha" }); c.splashT = 0; const no = g.rival(c) !== window.__o; window.__o.state = "corre"; return { x, no };');
    log('salpicada hasta', push.x.toFixed(1), '· a la que tira, no:', push.no);
    check(push.x > 2.6 && push.no, 'salpicar no empuja como debe');

    // 10) La ola: empuja a las sueltas, no a quien tira, y trae morenas.
    await run(fight(1, false, 0, 20) + 'g.callWave(); const o = g.players.find((q) => q !== c); Object.assign(o, { x: -3, z: 3 }); window.__o = o; window.__x = [o.x, c.x];');
    await sleep(2550);
    await shot(screen, 'juego-ola');
    await sleep(900);
    const sea = await run('return { suelta: window.__o.x - window.__x[0], tira: Math.abs(c.x - window.__x[1]), morenas: g.eels.length };');
    log('ola:', JSON.stringify(sea));
    check(sea.suelta > 0.6 && sea.tira < 0.3 && sea.morenas > 3, 'la ola no hace lo que debe');
    await run('delete g.think; delete g.director; g.input = g.input0; g.clock = 0.1;');
  }

  if (part === 'a') return;
  // Fotos de cada charco: entrada, partida con las cuatro y tabla.
  await run('g.roundN = -1; g.nextRound();');
  await sleep(2600);
  await shot(screen, 'presentacion');
  await sleep(4600);
  await shot(screen, 'intro-pasos');
  for (let i = 0; i < 3; i++) {
    await run(`g.roundN = ${i - 1}; g.nextRound(); g.players.forEach((p, j) => { p.isBot = true; p.skill = [0.8, 0.3, 0.55, 0.45][j]; });`);
    if (i) await sleep(2700), await shot(screen, `charco-${i + 1}-entrada`);
    await run('g.phaseT = 0.02;');
    await sleep(5000);
    await shot(screen, `charco-${i + 1}-a`);
    await run('while (g.clock > 17.6) g.update(1 / 60);');
    await sleep(3200);
    await shot(screen, `charco-${i + 1}-grande`);
  }
  const fps = await screen.evaluate(() => new Promise((res) => { let n = 0; const t0 = performance.now(); const f = () => { n++; performance.now() - t0 < 2500 ? requestAnimationFrame(f) : res(Math.round(n / 2.5)); }; requestAnimationFrame(f); }));
  log('fps con todo en marcha:', fps, '· nitidez', await run('return g.renderer.quality.toFixed(2);'));
  check(fps >= 50, `va a ${fps} fps`);
  await run('while (g.phase === "play") g.update(1 / 60);');
  await sleep(1300);
  await shot(screen, 'tabla');
  await run('for (const p of g.players) p.isBot = !["Ana", "Berto", "Carla"].includes(p.name); g.roundN = 1; g.nextRound(); g.phaseT = 0.02;');
}

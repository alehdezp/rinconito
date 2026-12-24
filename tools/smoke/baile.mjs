// Ganchos de la prueba de ¡Al Baile de Magos!
const base = { layout: 'custom', name: 'baile', sex: 'maga' };
const ropa = [['🎩', 1], ['☮️', -1], ['🩲', 0], ['🩴', -1]];
export const fit = {
  'elegir-baile': [{ layout: 'custom', name: 'cabras', key: 'e', title: '¿Quién va al baile?', rows: [['sex', 'Vas de'], ['look', 'Cara']], hint: '' }, { sex: ['💃', 'Maga'], look: ['#a56d45', 'Bigote de medianías'], ready: false, left: 20 }],
  'baile-corre': [{ ...base, key: 'a' }, { st: 'corre', pos: 2, ropa, ron: 3, taj: 0.2 }],
  'baile-cargada': [{ ...base, key: 'b' }, { st: 'corre', pos: 4, ropa, ron: 1, taj: 0.8 }],
  'baile-paso': [{ ...base, key: 'c' }, { st: 'baile', pos: 1, ropa, ron: 0, taj: 0, paso: 'i', hecho: [1, 0] }],
  'baile-no': [{ ...base, key: 'd' }, { st: 'puerta', no: 1, pos: 1, ropa, ron: 2, taj: 0 }],
  'baile-llora': [{ ...base, key: 'f' }, { st: 'llora', no: 1, pos: 1, ropa, ron: 2, taj: 0 }],
};

export function press(f) {
  if (f.uis.at(-1)?.name === 'cabras') {
    f.emit('btn', { b: f.chose ? 'ready' : 'random' });
    f.chose = !f.chose;
    return;
  }
  for (let i = 0; i < 3; i++) setTimeout(() => f.emit('btn', Math.random() < 0.1 ? { b: 'ron' } : { b: 'gesto', d: 'idab'[Math.floor(Math.random() * 4)] }), i * 450);
}

const G = 'const g = window.__rinconito.app.game; const c = g.players.find((q) => q.name === "Carla");';
const FULL = '{ head: "mago", top: "mago", legs: "mago", feet: "mago" }';

// Dos mitades que se pueden lanzar a la vez: `a` (reglas) y `b` (lo que se ve).
export async function play({ part, phone, screen, log, errors, sleep, shot }) {
  const run = (code) => screen.evaluate(`(() => { ${G} ${code} })()`);
  const until = (cond, ms = 6000) => screen.waitForFunction(`(() => { ${G} return ${cond}; })()`, null, { timeout: ms, polling: 16 }).then(() => true, () => false);
  const swipe = async (d) => {
    const b = await phone.locator('#bai-field').boundingBox();
    const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
    const [dx, dy] = { i: [-90, 0], d: [90, 0], a: [0, -90], b: [0, 90] }[d];
    await phone.mouse.move(x, y);
    await phone.mouse.down();
    await phone.mouse.move(x + dx, y + dy, { steps: 5 });
    await phone.mouse.up();
  };
  const tap = (id) => phone.locator(id).dispatchEvent('pointerdown', { pointerId: 1 }).then(() => phone.locator(id).dispatchEvent('pointerup', { pointerId: 1 }));
  const check = (ok, text) => ok || errors.push(text);
  await screen.waitForFunction(() => window.__rinconito.app.game.renderer, null, { timeout: 20000 });
  // Las demás, quietas y sin estorbar; Carla, donde haga falta.
  const calm = 'g.think = () => {}; g.closing = null; g.endIn = null; for (const p of g.players) if (p !== c) Object.assign(p, { state: "corre", s: 1, v: 0, next: 0, due: null, stun: 9, place: 0, verdict: null });';
  const at = (test, back, lane, more = '') => run(`${calm} const e = g.route.find((e) => ${test}); window.__e = e; Object.assign(c, { state: "corre", s: e.s - ${back}, v: 11.6, next: e.i, lane: ${lane}, x: ${lane}, due: null, dance: null, stun: 0, safe: 0, floor: 0, flat: 0, boost: 0, taj: 0, jumpT: 0, duckT: 0, drinkT: 0, place: 0, verdict: null, check: -1 }); ${more}`);

  if (part !== 'a') {
    await run("g.phase = 'pick'; g.phaseT = 22; g.players.forEach((p) => (p.ready = false)); g.syncUi();");
    await phone.waitForSelector('#cab-listo', { timeout: 10000 });
    await sleep(300);
    const before = await run('return { ...c.look };');
    await tap('#cab-sex-mas');
    await tap('#cab-look-mas');
    await sleep(500);
    const look = await run('return c.look;');
    log('elegida:', JSON.stringify(look));
    check(look.sex !== before.sex && look.look !== before.look, 'no se puede elegir mago o maga desde el móvil');
    await shot(phone, 'mando-elegir');
    await run('g.players.forEach((p, i) => { p.look = { sex: i % 2, look: i }; p.ready = i === 3; });');
    await sleep(500);
    await shot(screen, 'elegir');
    await run('g.players.forEach((p, i) => { p.look = { sex: (i + 1) % 2, look: 3 - i }; p.isAuto = true; }); g.startRace();');
    await sleep(1900);
    await shot(screen, 'intro-puerta');
    await sleep(3300);
    await shot(screen, 'intro-pasos');
  }

  if (part !== 'b') {
    await run('g.startRace(); g.phaseT = 0.02;');
    await sleep(600);

    // 1) Deslizar cambia de carril, salta y se agacha.
    await at('e.type === "ropa"', 38, 0);
    await sleep(100);
    await swipe('i');
    const left = await until('c.lane === -1', 1000);
    await swipe('d');
    await sleep(60);
    await swipe('d');
    const right = await until('c.lane === 1', 1000);
    await swipe('a');
    const up = await until('c.jumpT > 0', 800);
    await swipe('b');
    const down = await until('c.duckT > 0', 800);
    log('gestos izquierda, derecha, arriba, abajo:', left, right, up, down);
    check(left && right && up && down, 'algún gesto del móvil no llega');

    // 2) Ropa: la buena, la mala que la estropea, y la buena que la arregla.
    const wear = [];
    for (const want of ['g.rackOf(c, window.__e).order.indexOf("mago") - 1', 'g.rackOf(c, window.__e).order.findIndex((k) => k && k !== "mago") - 1', 'g.rackOf(c, window.__e).order.indexOf("mago") - 1']) {
      await at('e.type === "ropa" && e.slot === "top" && !e.wind', 22, 0);
      const lane = await run(`return ${want};`);
      if (lane) await swipe(lane < 0 ? 'i' : 'd');
      await sleep(500);
      if (wear.length === 1) await shot(screen, 'juego-tendedero');
      await until('c.next > window.__e.i');
      await sleep(250);
      wear.push(await run('return c.wear.top;'));
      if (wear.length === 2) await shot(phone, 'mando-mala');
    }
    log('ropa buena, mala y arreglada:', wear.join(' → '));
    check(wear[0] === 'mago' && wear[1] && wear[1] !== 'mago' && wear[2] === 'mago', `la ropa no se pone como debe ${wear}`);

    // 3) El viento: la prenda buena acaba donde se ve, no donde estaba.
    await at('e.type === "ropa" && e.wind && e.slot === "feet"', 34, 0, 'c.wear.feet = null;');
    await sleep(1250);
    await shot(screen, 'juego-viento');
    // Otra vez, ya sin foto por medio: el viento ha terminado y queda más de un segundo.
    await at('e.type === "ropa" && e.wind && e.slot === "feet"', 16.5, 0, 'c.wear.feet = null;');
    await sleep(120);
    const windy = await run('const r = window.__e.rack; const i = r.order.indexOf("mago"); const h = g.renderer.items[window.__e.i].hang[i].h; return { antes: i - 1, ahora: r.swap[1] - 1, seVe: Math.round(h.position.x / 1.65) };');
    if (windy.seVe) await swipe(windy.seVe < 0 ? 'i' : 'd');
    const metros = await run('return Math.round((window.__e.s - c.s) * 10) / 10;');
    await until('c.next > window.__e.i');
    const shoe = await run('return c.wear.feet;');
    log('viento:', JSON.stringify(windy), shoe, '· gesto a', metros, 'm del tendedero');
    check(windy.ahora === windy.seVe && windy.antes !== windy.ahora, 'el viento no enseña bien el cambio');
    check(shoe === 'mago', 'el viento engaña: la prenda no está donde se ve');

    // 4) Estorbos: sin hacer nada se tropieza; saltando y agachándose se libra.
    const reach = []; // a cuántos metros llegó el gesto
    const dodge = async (what, d) => {
      await at(`e.what === "${what}"`, 9, 0, 'window.__h = c.stats.hits; window.__at = null; if (!g.__spy) { g.__spy = g.gesture; g.gesture = function (p, k) { if (p === c) window.__at = window.__e.s - p.s; return g.__spy.call(this, p, k); }; }');
      // El salto dura 0,66 s (unos 7 m): a 5,5 m sobra sitio aunque el gesto tarde.
      if (d) await until('window.__e.s - c.s < 5.5', 2000), await swipe(d);
      await sleep(d ? 160 : 700);
      await shot(screen, `juego-${what}-${d || 'golpe'}`);
      await until('c.next > window.__e.i && !c.due');
      if (d) reach.push(await run('return window.__at == null ? null : Math.round(window.__at * 10) / 10;'));
      return run('return c.stats.hits - window.__h;');
    };
    const r = [await dodge('papas'), await dodge('papas', 'a'), await dodge('pancarta'), await dodge('pancarta', 'b')];
    log('tropezones (papas, saltando, pancarta, agachada):', r.join(' '), '· gestos a', reach.join(' y '), 'm');
    check(r.join() === '1,0,1,0', `los estorbos no se esquivan como deben ${r}`);

    // 5) Tanganazo: uno acelera, tres seguidos tumban, y se levanta sola.
    await at('e.what === "cajas"', 26, 0, 'c.rum = 3;');
    await tap('#bai-ron');
    await sleep(500);
    const fast = await run('return { v: c.v, ron: c.rum, taj: c.taj };');
    await shot(screen, 'juego-tanganazo');
    await run('c.s = window.__e.s - 26;');
    await tap('#bai-ron');
    await sleep(500);
    await shot(phone, 'mando-cargada');
    await shot(screen, 'juego-cargada');
    await run('c.s = window.__e.s - 26;');
    await tap('#bai-ron');
    await sleep(500);
    const ko = await run('return c.floor > 0;');
    await shot(screen, 'juego-redonda');
    await sleep(2000);
    const again = await run('return c.floor === 0 && c.v > 5;');
    log('tanganazo:', JSON.stringify(fast), '· tres seguidos la tumban:', ko, '· se levanta:', again);
    check(fast.v > 14 && fast.ron === 2 && fast.taj > 0.8, 'el tanganazo no acelera');
    check(ko && again, 'tres tanganazos no la tumban o no se levanta');

    // 6) Baile: cuatro flechas bien y sale disparada.
    await at('e.type === "baile"', 4, 0, 'c.stats.clean = 0;');
    // Sin prisa: con la máquina cargada, las fotos tardan más que un paso.
    await run('window.__slow = setInterval(() => { if (c.dance) c.dance.t = Math.max(c.dance.t, 1.2); }, 16);');
    check(await until('c.state === "baile"'), 'la parranda no para a nadie');
    await sleep(450);
    for (let i = 0; i < 4; i++) {
      await until(`c.dance && c.dance.i === ${i} && c.dance.lock <= 0`, 2000);
      if (i === 1) await shot(phone, 'mando-baile');
      await swipe(await run('return c.dance.steps[c.dance.i];'));
      await sleep(130);
      if (i === 1) await shot(screen, 'juego-baile');
    }
    await run('clearInterval(window.__slow);');
    await until('c.state === "corre"', 2500);
    const danced = await run('return { limpio: c.stats.clean, turbo: c.boost > 0 };');
    log('baile:', JSON.stringify(danced));
    check(danced.limpio === 1 && danced.turbo, 'bailar bien no da el acelerón');
    // Y sin tocar nada también sale.
    await at('e.type === "baile"', 2, 0);
    await until('c.state === "baile"', 2000);
    const t0 = await run('return g.time;');
    const out = await until('c.state === "corre" && c.s > window.__e.s', 12000);
    const lost = (await run('return g.time;')) - t0;
    log('sin bailar nada, parada', lost.toFixed(1), 's');
    check(out && lost < 6, 'quien no baila pierde demasiado tiempo');
  }

  // 7) El segurita: con cholas, a llorar; bien vestida, dentro.
  const door = (wear) => run(`${calm} c.wear = ${wear}; Object.assign(c, { state: "corre", s: g.route.at(-1).s + 36, v: 11.6, next: g.route.length, lane: 0, x: 0, taj: 0, due: null, dance: null, place: 0, verdict: null, check: -1, stun: 0, floor: 0 }); g.entered = 0;`);
  if (part === 'b') await run('g.startRace(); g.phaseT = 0.02;'), await sleep(300);
  await door('{ head: "mago", top: "mago", legs: "mago", feet: "cholas" }');
  await until('c.check === 1');
  await shot(screen, 'puerta-repaso');
  await shot(phone, 'mando-puerta');
  await until('c.verdict');
  await sleep(1000);
  await shot(screen, 'puerta-no');
  await shot(phone, 'mando-no');
  const no = await run('return { v: c.verdict, por: c.check, place: c.place };');
  await until('c.state === "llora"');
  await sleep(1400);
  await shot(screen, 'esquina');
  await door(FULL);
  await until('c.verdict');
  await sleep(700);
  await shot(screen, 'puerta-si');
  const si = await run('return { v: c.verdict, place: c.place, cierra: g.closing > 0 };');
  await until('c.state === "dentro"');
  await sleep(900);
  await shot(screen, 'dentro');
  await shot(phone, 'mando-dentro');
  log('segurita con cholas:', JSON.stringify(no), '· bien vestida:', JSON.stringify(si));
  check(no.v === 'no' && no.por === 3 && !no.place, 'el segurita deja entrar con cholas');
  check(si.v === 'si' && si.place === 1 && si.cierra, 'bien vestida no entra la primera');
  if (part === 'a') return;

  // La puerta con una sola persona (toda la pantalla) y con dos.
  for (const [n, list] of [[1, '[c]'], [2, '[c, g.players[0]]']]) {
    await run(`g.humans = () => ${list};`);
    await door(n === 1 ? '{ head: "mago", top: "mago", legs: "hippie", feet: "mago" }' : FULL);
    await until('c.verdict');
    await sleep(900);
    await shot(screen, `puerta-${n}`);
  }
  // Con todo en marcha y cuatro tiras: fotos por el camino y fps.
  await run('delete g.think; g.startRace(); g.phaseT = 0.01; g.humans = () => g.players; for (const p of g.players) p.isBot = true;');
  for (const [i, ms] of [[1, 5200], [2, 9000]]) {
    await sleep(ms);
    await shot(screen, `carrera-${i}`);
  }
  await run('for (let i = 0; i < 60 * 60 && Math.max(...g.players.map((p) => p.s)) < 455; i++) g.update(1 / 60);');
  await sleep(500);
  await shot(screen, 'carrera-calima');
  const fps = await screen.evaluate(() => new Promise((res) => { let n = 0; const t0 = performance.now(); const f = () => { n++; performance.now() - t0 < 3000 ? requestAnimationFrame(f) : res(Math.round(n / 3)); }; requestAnimationFrame(f); }));
  log('fps con cuatro tiras:', fps, 'nitidez', await run('return g.renderer.quality.toFixed(2);'));
  await run('g.humans = () => [c];');
  await sleep(500);
  await shot(screen, 'carrera-sola');
  await run('g.humans = () => g.players; for (let i = 0; i < 60 * 40 && Math.max(...g.players.map((p) => p.s)) < 790 && g.phase === "play"; i++) g.update(1 / 60);');
  await sleep(500);
  await shot(screen, 'carrera-noche');
  // El final: dos dentro y dos en la esquina.
  await run(`g.entered = 2; g.players.forEach((p, i) => Object.assign(p, { wear: i < 2 ? ${FULL} : { head: 'mago', top: i === 2 ? 'futbol' : 'mago', legs: 'mago', feet: 'cholas' }, state: i < 2 ? 'dentro' : 'llora', place: i < 2 ? i + 1 : 0, verdict: i < 2 ? 'si' : 'no', check: 3, time: 70 + i * 3, dance: null, floor: 0 })); g.finish();`);
  await sleep(2500);
  await shot(screen, 'fiesta');
  await sleep(5000);
  await shot(screen, 'fiesta-esquina');
  await run('g.players.forEach((p) => (p.isBot = !["Ana", "Berto", "Carla"].includes(p.name))); g.startRace(); g.phaseT = 0.01;');
}

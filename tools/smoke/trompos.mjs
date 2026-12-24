// Ganchos de la prueba de ¡Trompazo!
const ui = (key) => ({ layout: 'custom', name: 'trompos', key, beast: 'Guirre de la Calima', icon: '🦅', glow: '#5fe0ff' });
const base = { giro: 72, pod: 40, pts: 7, ev: 1, msg: '' };
export const fit = {
  'trompos-elegir': [{ layout: 'custom', name: 'cabras', key: 'et', title: 'Monta tu trompo', rows: [['beast', 'Bestia'], ['tip', 'Punta']], hint: '' }, { beast: ['🦅', 'Guirre de la Calima'], tip: ['♾️', 'Punta de aguante'], ready: false, left: 20 }],
  'trompos-lanza': [ui('a'), { ...base, st: 'lanza', go: 2400 }],
  trompos: [ui('b'), { ...base, st: 'corre', giro: 22 }],
  'trompos-lista': [ui('c'), { ...base, st: 'reta', pod: 100 }],
  'trompos-duelo': [ui('d'), { ...base, st: 'duelo', duel: 60 }],
  'trompos-fuera': [ui('e'), { ...base, st: 'fuera', giro: 0, papa: false }],
};

export function press(f) {
  if (f.uis.at(-1)?.name === 'cabras') return f.emit('btn', { b: 'ready' });
  f.emit('btn', { b: 'tira' });
  f.emit('btn', { b: 'clava', down: true });
  setTimeout(() => f.emit('btn', { b: 'clava', down: false }), 500);
  setTimeout(() => f.emit('btn', { b: 'bestia' }), 700);
}

const G = 'const g = window.__rinconito.app.game; const c = g.players.find((q) => q.name === "Carla"); const o = g.players.filter((q) => q !== c);';

// Dos mitades que se pueden lanzar a la vez: `a` (reglas desde el móvil) y `b` (bestias y fluidez).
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
  const still = async (name, mando) => {
    await run('g.update0 = g.update; g.update = () => {};');
    await shot(screen, name);
    if (mando) await shot(phone, mando);
    await run('g.update = g.update0;');
  };
  // Solo manda Carla; las demás, quietas y lejos.
  const alone = 'g.think = () => {}; g.input0 ||= g.input; g.input = (id, d) => id === c.id && g.input0(id, d);';
  const field = `g.cine = g.duel = null; g.beasts = []; g.flames = []; g.papas = []; g.clock = 5; o.forEach((q, i) => Object.assign(q, { out: false, spin: 100, power: 0, x: -5 + i * 5, z: -6, vx: 0, vz: 0, stick: { x: 0, y: 0 }, bitten: null, holdT: -1, rail: 0, ai: { ...q.ai, dare: 0 } })); Object.assign(c, { out: false, spin: 100, power: 0, x: 0, z: 0, vx: 0, vz: 0, bitten: null, holdT: -1, rail: 0, railCool: 0, stun: 0, cool: 0, dashT: 0 });`;
  await screen.waitForFunction(() => window.__rinconito.app.game.renderer, null, { timeout: 20000 });

  if (part !== 'b') {
    // 1) Se elige en el móvil y se tira de la cuerda a tiempo.
    await run('g.phase = "pick"; g.phaseT = 20; for (const p of g.players) p.ready = false; g.syncUi();' + alone);
    await phone.locator('#cab-beast-mas').waitFor();
    const was = await run('return c.look.beast;');
    await phone.locator('#cab-beast-mas').click();
    await phone.locator('#cab-tip-mas').click();
    await sleep(700);
    await shot(phone, 'mando-elegir');
    await shot(screen, 'elegir');
    check((await run('return c.look.beast;')) !== was, 'el móvil no cambia de bestia');
    await run('g.roundN = -1; g.nextRound(); g.phaseT = 0.02;');
    await until('g.phase === "launch"');
    await sleep(1500);
    await still('lanzamiento', 'mando-lanza');
    const b = await phone.locator('#tro-big').boundingBox();
    const [x, y] = [b.x + b.width / 2, b.y + b.height * 0.3];
    await phone.mouse.move(x, y);
    await phone.mouse.down();
    await until('g.phaseT <= 0.05');
    await phone.mouse.move(x, y + 160, { steps: 4 });
    const ok = await until('c.pull != null', 1000);
    log('cuerda:', ok, JSON.stringify(await run('return { a: c.pull, giro: c.spin, poder: c.power, msg: c.last[1] };')));
    check(ok && (await run('return Math.abs(c.pull) < 0.32;')), 'tirar de la cuerda a tiempo no cuenta');
    // Sin levantar el dedo de la cuerda, ya vale de palanca.
    await until('g.phase === "play"');
    await sleep(200);
    await phone.mouse.move(x + 90, y + 160, { steps: 4 });
    await sleep(150);
    const same = await run('return c.stick.x;');
    await phone.mouse.up();
    check(same > 0.5, 'el dedo de la cuerda no sirve de palanca');

    // 2) Palanca, clavarse y embestir.
    await run(field);
    const f = await phone.locator('#tro-field').boundingBox();
    const [mx, my] = [f.x + f.width / 2, f.y + f.height / 2];
    await phone.mouse.move(mx, my);
    await phone.mouse.down();
    await phone.mouse.move(mx + 80, my, { steps: 3 });
    await sleep(450);
    await shot(phone, 'mando-corre');
    const vx = await run('return c.vx;');
    await phone.mouse.up();
    check(vx > 3, `la palanca no mueve (${vx})`);
    await run(field + 'o[0].x = 6; o[0].z = 0;');
    const btn = phone.locator('#tro-clava');
    await btn.dispatchEvent('pointerdown', { pointerId: 1 });
    await until('c.holdT > 0.75', 2000);
    await still('clavada', 'mando-clava');
    await btn.dispatchEvent('pointerup', { pointerId: 1 });
    await until('c.holdT < 0', 1000);
    const dash = await run('return Math.hypot(c.vx, c.vz);');
    const hit = await until('o[0].spin < 97', 2500);
    log('palanca', vx.toFixed(1), '· embestida', dash.toFixed(1), '· golpea:', hit, (await run('return o[0].spin;')).toFixed(1));
    check(dash > 6 && hit, 'embestir no golpea');

    // 3) Clavarse justo a tiempo devuelve el golpe; tarde, no.
    const bump = (hold) => run(`${field} Object.assign(o[0], { x: 2.1, z: 0, vx: -13, vz: 0, dashT: 0.4, dashK: 1 }); c.holdT = ${hold}; const p0 = c.stats.parries; for (let i = 0; i < 12; i++) g.tick(1 / 120); return { devuelto: c.stats.parries - p0, yo: 100 - c.spin, rival: 100 - o[0].spin };`);
    const [par, late, bare] = [await bump(0.02), await bump(0.6), await bump(-1)];
    log('devuelto', JSON.stringify(par), '· clavada', JSON.stringify(late), '· sin nada', JSON.stringify(bare));
    check(par.devuelto === 1 && late.devuelto === 0 && par.yo < late.yo && late.yo < bare.yo && par.rival > bare.rival, 'clavarse no protege como debe');

    // 4) El hueco echa fuera, el muro no, y desde la grada se tiran papas.
    const fly = (open) => run(`${field} g.walls = g.walls.map(() => ${open ? -1 : 0}); Object.assign(c, { x: 8, z: 0, vx: 16, vz: 0, dashT: 0.5, railCool: 2 }); for (let i = 0; i < 90; i++) g.tick(1 / 120); return c.out;`);
    const [wall, gap] = [await fly(false), await fly(true)];
    log('contra el muro sale:', wall, '· por el hueco sale:', gap);
    check(!wall && gap, 'los huecos y el muro no hacen lo suyo');
    await sleep(1500);
    await run('g.walls = g.walls.map((_, i) => (i % 13 < 3 && i < 39 ? -1 : 0)); g.clock = 5; Object.assign(o[0], { x: 0.8, z: 0, vx: 0, vz: 0, spin: 100 }); c.papaT = 0; c.aim = { x: 0, z: 0 };');
    await sleep(200);
    await btn.dispatchEvent('pointerdown', { pointerId: 1 });
    await btn.dispatchEvent('pointerup', { pointerId: 1 });
    await sleep(300);
    await shot(screen, 'papazo');
    await shot(phone, 'mando-fuera');
    check(await until('o[0].hitBy === c', 1500), 'la papa no da a nadie');

    // 5) Bestia desde el móvil y duelo tocando.
    await run(field + 'c.power = 0; g.charge(c, 100); o[1].power = 100;');
    await sleep(250);
    await shot(phone, 'mando-lista');
    await phone.locator('#tro-bestia').dispatchEvent('pointerdown', { pointerId: 1 });
    await phone.locator('#tro-bestia').dispatchEvent('pointerup', { pointerId: 1 });
    check(await until('g.cine && g.cine.p === c', 1000), 'el botón no suelta la bestia');
    await until('g.cine && g.cine.t < 0.8', 2000);
    await run('g.summon(o[1]);');
    check(await run('return !!g.duel;'), 'no hay duelo');
    await phone.locator('#tro-big').waitFor({ state: 'visible' });
    await sleep(500);
    for (let i = 0; i < 14; i++) {
      await phone.locator('#tro-big').dispatchEvent('pointerdown', { pointerId: 1 });
      if (i === 7) await still('duelo', 'mando-duelo');
      await sleep(60);
    }
    const taps = await run('return c.duelN;');
    const won = await until('g.beasts.some((b) => b.p === c)', 4000);
    log('duelo: toques', taps, '· gana', won);
    check(taps >= 8 && won, 'el duelo no cuenta los toques');
    return;
  }

  // Las cuatro bestias, una por una: presentación, ataque y daño.
  await run('g.phase = "pick"; g.phaseT = 0.02;');
  await until('g.phase === "intro"');
  await sleep(1200);
  await shot(screen, 'intro-1');
  await until('g.phaseT < 3.2', 9000);
  await shot(screen, 'intro-pasos');
  await run('g.phaseT = 0.02;' + alone);
  await until('g.phase === "play"', 6000);
  const at = { dragon: [0.95, 1.2], morena: [0.6, 1.3], guirre: [1.2, 1.9], cabra: [0.4, 0.77] };
  for (const [i, id] of ['dragon', 'morena', 'guirre', 'cabra'].entries()) {
    await run(`${field} c.look = { ...c.look, beast: ${i} }; c.beast = g.constructor.BEASTS[${i}]; c.x = -3; c.z = 2; o.forEach((q, k) => { q.x = 3 + k * 1.5; q.z = -3 + k * 3; }); c.power = 100; g.charge(c, 0); g.summon(c); o.forEach((q) => (q.ai.dare = 0));`);
    await until('!g.cine || g.cine.t < 0.35', 3000);
    await still(`bestia-${id}-1`);
    for (const [k, t] of at[id].entries()) {
      await until(`g.beasts[0]?.t > ${t}`, 5000);
      await still(`bestia-${id}-${k + 2}`);
    }
    await until('!g.beasts.length && !g.cine', 8000);
    const left = await run('return o.map((q) => (q.out ? "fuera" : Math.round(q.spin)));');
    log(id, '· giro de las rivales:', left.join(' '));
    check(left.some((v) => v === 'fuera' || v < 95), `${id} no hace daño`);
    if (await run('return g.phase !== "play";')) await run('g.roundN = 0; g.nextRound(); g.phase = "launch"; g.phaseT = -0.95;');
    await until('g.phase === "play"', 3000);
  }
  for (const n of [1, 2]) {
    await run(`g.roundN = ${n - 1}; g.nextRound();`);
    await sleep(1500);
    await shot(screen, `asalto-${n + 1}`);
  }
  await run('delete g.think; g.players.forEach((p) => (p.keyboard = false)); g.isAi = () => true; g.phaseT = 0.02;');
  await until('g.phase === "play" && g.clock > 5', 12000);
  await shot(screen, 'combate-1');
  const fps = await screen.evaluate(() => new Promise((res) => { let n = 0; const t0 = performance.now(); const f = () => { n++; performance.now() - t0 < 3000 ? requestAnimationFrame(f) : res(Math.round(n / 3)); }; requestAnimationFrame(f); }));
  log('fps en combate:', fps, '· nitidez', await run('return g.renderer.quality.toFixed(2);'));
  check(fps >= 50, `va a ${fps} fps`);
  await shot(screen, 'combate-2');
  await run('while (g.phase === "play") g.update(1 / 60);');
  await sleep(2000);
  await shot(screen, 'fin-asalto');
}

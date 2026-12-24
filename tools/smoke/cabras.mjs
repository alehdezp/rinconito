// Ganchos de la prueba de Cabras a Tope.
export function press(f) {
  if (f.uis.at(-1)?.layout === 'custom') {
    if (!f.chose) f.emit('btn', { b: 'random' });
    if (f.chose) f.emit('btn', { b: 'ready', down: true });
    f.chose = !f.chose;
    return;
  }
  const b = Math.random() < 0.6 ? 'jump' : 'lasso';
  f.emit('btn', { b, down: true });
  setTimeout(() => f.emit('btn', { b, down: false }), 120);
}

export async function play({ phone, screen, log, errors, sleep, shot }) {
  await screen.waitForFunction(() => window.__rinconito.app.game.renderer, null, { timeout: 20000 });
  // Elegir plátano, otra cabra y gorro de Navidad desde el móvil.
  await phone.waitForSelector('#cab-listo', { timeout: 10000 });
  const look = () => screen.evaluate(() => window.__rinconito.app.game.racers.find((q) => q.name === 'Carla').look);
  const press1 = (id) => phone.locator(id).dispatchEvent('pointerdown', { pointerId: 1 }).then(() => phone.locator(id).dispatchEvent('pointerup', { pointerId: 1 }));
  for (let i = 0; i < 6 && (await look()).rider !== 1; i++) await press1('#cab-rider-mas'), await sleep(120);
  for (let i = 0; i < 12 && (await look()).hat !== 4; i++) await press1('#cab-hat-mas'), await sleep(120);
  await press1('#cab-goat-menos');
  await sleep(700);
  const chosen = await look();
  log('elegido desde el móvil:', JSON.stringify(chosen));
  if (chosen.rider !== 1 || chosen.hat !== 4) errors.push('no se puede elegir personaje desde el móvil');
  await shot(phone, 'mando-elegir');
  await shot(screen, 'juego-elegir');
  await press1('#cab-listo');
  await sleep(500);
  await shot(phone, 'mando-listo');
  await screen.waitForFunction(() => window.__rinconito.app.game.phase === 'race', null, { timeout: 45000 });
  const state = () => screen.evaluate(() => {
    const g = window.__rinconito.app.game;
    const r = g.racers.find((q) => q.name === 'Carla');
    return { air: r.air, tricks: r.stats.tricks, cd: r.lassoCd, stun: r.stunT };
  });
  const tap = async (id) => {
    const b = await phone.locator(id).boundingBox();
    await phone.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await phone.mouse.down();
    await sleep(80);
    await phone.mouse.up();
  };
  let flew = false;
  for (let i = 0; i < 8 && !flew; i++) {
    await tap('#hud-jump');
    await sleep(120);
    flew = (await state()).air;
    if (flew) {
      await sleep(180);
      await shot(screen, 'juego-truco');
    }
    await sleep(700);
  }
  if (!flew) errors.push('SALTAR no hace saltar a la cabra');
  await screen.waitForFunction(() => { const r = window.__rinconito.app.game.racers.find((q) => q.name === 'Carla'); return r.lassoCd <= 0 && r.stunT <= 0 && r.fallT <= 0 && r.dragged <= 0; }, null, { timeout: 15000 });
  await tap('#hud-lasso');
  await sleep(150);
  const s = await state();
  await shot(screen, 'juego-lazo');
  log('cabras: salta', flew, JSON.stringify(s));
  if (!(s.cd > 0)) errors.push('LAZO no hace nada');
  // Poses para mirar los gráficos: looping, lazo tirante y cada truco.
  for (const [name, fn] of [
    ['looping', 'g.racers.forEach((r, i) => { r.s = g.track.zones[0].from + 25 + 75 + i * 5; r.x = -4 + i * 2.6; r.y = 0; r.air = false; r.fallT = 0; r.stunT = 0; r.dragged = 0; r.v = 36; })'],
    ['trucos', "g.racers.forEach((r, i) => { r.s = 215 + i * 6; r.x = -4 + i * 2.6; r.y = 2.2; r.vy = 4; r.air = true; r.fallT = 0; r.stunT = 0; r.dragged = 0; r.lasso = null; r.trick = { kind: ['kickflip', 'patas', 'patas', 'backflip'][i], t: 0.16, dir: 1 }; r.jumpHeld = true; })"],
    ['lazo', 'g.racers.forEach((r, i) => { r.s = 215 + i * 9; r.x = -3 + (i % 2) * 5; r.y = 0; r.air = false; r.trick = null; r.fallT = 0; r.stunT = 0; r.dragged = 0; r.boostT = 1.5; r.lasso = null; r.lassoCd = 0; r.invulnT = 0; }); g.throwLasso(g.racers[0])'],
    ['dos-patas', 'g.racers.forEach((r, i) => { r.s = 215 + i * 4; r.x = -4 + i * 2.6; r.y = 0; r.air = false; r.trick = null; r.fallT = 0; r.stunT = 0; r.dragged = 0; r.lasso = null; r.boostT = 1.5; r.invulnT = 0; })'],
  ]) {
    await screen.evaluate(`(() => { const g = window.__rinconito.app.game; ${fn}; })()`);
    await sleep(name === 'dos-patas' ? 420 : 160);
    await shot(screen, `pose-${name}`);
    await sleep(300);
  }
  // Reaparecer al caer: en el borde del hueco, no más allá.
  const back = await screen.evaluate(() => {
    const g = window.__rinconito.app.game;
    const r = g.racers.find((q) => q.name === 'Carla');
    const gap = g.track.gaps[1];
    Object.assign(r, { s: gap.from + 1, y: 0, vy: 0, air: false, fallT: 0, dragged: 0, stunT: 0, invulnT: 0, lasso: null });
    for (let i = 0; i < 300; i++) {
      g.tick(1 / 60);
      if (i > 10 && r.fallT <= 0) return { desde: Math.round(r.s - gap.from), salta: r.air };
    }
    return null;
  });
  log('reaparece respecto al borde del hueco (m):', JSON.stringify(back));
  if (!back || back.desde > 0 || back.desde < -8) errors.push('no reaparece en el borde del hueco');
}

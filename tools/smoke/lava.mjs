// Ganchos de la prueba de ¡Que Viene la Lava!: cargar y brincar, y volar de guirre.
export function press(f) {
  f.emit('btn', { b: 'action', down: true });
  setTimeout(() => f.emit('btn', { b: 'action', down: false }), 520);
}

const carla = (screen) =>
  screen.evaluate(() => {
    const p = window.__rinconito.app.game.players.find((q) => q.name === 'Carla');
    return { state: p.state, x: p.x, leaps: p.leaps, charging: p.charging, charge: p.charge, input: p.input, cd: p.cd, load: p.load };
  });

export async function play({ phone, screen, log, errors, sleep, shot }) {
  // Ronda nueva para que Carla esté viva seguro, con la presentación a la vista.
  await screen.evaluate(() => {
    const g = window.__rinconito.app.game;
    g.round = 0;
    g.newRound();
  });
  await sleep(800);
  await shot(screen, 'juego-presentacion');
  await screen.waitForFunction(() => window.__rinconito.app.game.phase === 'run', null, { timeout: 60000 });

  const pad = await phone.locator('.tilt-pad').boundingBox();
  const cx = pad.x + pad.width / 2;
  const cy = pad.y + pad.height / 2;
  const btn = await phone.locator('.pad.action').boundingBox();
  const tapX = btn.x + btn.width / 2;
  const tapY = btn.y + btn.height / 2;

  // Andar arrastrando el círculo.
  const a = await carla(screen);
  await phone.mouse.move(cx, cy);
  await phone.mouse.down();
  await phone.mouse.move(cx + pad.width * 0.4, cy, { steps: 5 });
  await sleep(500);
  const b = await carla(screen);
  await phone.mouse.up();
  log('andar con el móvil:', `x ${a.x.toFixed(1)} → ${b.x.toFixed(1)}`, 'eje', b.input.x);
  if (!(b.input.x > 0.8 && b.x > a.x)) errors.push('arrastrar el círculo no mueve al pastor');

  // Mantener para cargar y soltar para brincar.
  let held = null;
  for (let i = 0; i < 6 && !held?.charging; i++) {
    await phone.mouse.move(tapX, tapY);
    await phone.mouse.down();
    await sleep(450);
    held = await carla(screen);
    if (held.charging) {
      await shot(screen, 'juego-cargando');
      await shot(phone, 'mando-cargando');
    }
    await phone.mouse.up();
    await sleep(250);
  }
  const c = await carla(screen);
  await shot(screen, 'juego-brinco');
  log('brinco con el móvil:', JSON.stringify({ carga: held.charge, brincos: c.leaps - a.leaps }));
  if (!held.charging || c.leaps <= a.leaps) errors.push('mantener y soltar no hace brincar');

  // Eliminada por la lava → guirre: volar y soltar algo.
  await screen.evaluate(() => {
    const g = window.__rinconito.app.game;
    if (g.phase !== 'run') return;
    const p = g.players.find((q) => q.name === 'Carla');
    if (p.state !== 'guirre') g.burn(p);
  });
  await phone.waitForSelector('text=¡SOLTAR!', { timeout: 5000 });
  await screen.waitForFunction(() => {
    const p = window.__rinconito.app.game.players.find((q) => q.name === 'Carla');
    return p.load && p.cd <= 0;
  }, null, { timeout: 20000 });
  await sleep(200);
  await shot(phone, 'mando-guirre');
  await shot(screen, 'juego-guirre');
  const g2 = await phone.locator('.pad.action').boundingBox();
  await phone.mouse.click(g2.x + g2.width / 2, g2.y + g2.height / 2);
  await sleep(250);
  const d = await carla(screen);
  log('guirre suelta desde el móvil:', JSON.stringify({ state: d.state, cd: d.cd }));
  if (d.state !== 'guirre' || d.cd <= 0) errors.push('el guirre no soltó nada desde el móvil');
}

// Ganchos de la prueba de Laberinto a 4 Manos: palanca, brinco y todos los niveles.
export function press(f) {
  // Los mandos simulados mueven su palanca (el volcado genérico no manda `h`).
  f.lab ??= setInterval(() => {
    if (f.uis.at(-1)?.name === 'laberinto') f.volatile.emit('axis', { h: Math.sin(Date.now() / 700 + f.id.length) * 0.7 });
  }, 40);
  f.on('disconnect', () => clearInterval(f.lab));
}

const read = (screen) =>
  screen.evaluate(() => {
    const g = window.__rinconito.app.game;
    const p = g.players.find((q) => q.name === 'Carla');
    return { h: p.h, corner: g.corner[p.corner], ix: p.corner, twin: p.twin, hops: g.hops, mine: p.hops, phase: g.phase, level: g.levelIx, lives: g.lives };
  });

/** Adelanta (jugando la IA) hasta `sec` segundos dentro del nivel `ix`, o su presentación. */
const skipTo = (screen, ix, sec) =>
  screen.evaluate(
    ([ix, sec]) => {
      const g = window.__rinconito.app.game;
      const auto = g.isAuto;
      g.isAuto = () => true;
      let ok = false;
      for (let i = 0; i < 60 * 400 && !ok && !g.finished && g.levelIx <= ix; i++) {
        g.update(1 / 60);
        ok = g.levelIx === ix && (sec < 0 ? g.phase === 'intro' && g.phaseT < 2 : g.phase === 'play' && g.level.time - g.clock >= sec);
      }
      g.isAuto = auto;
      return ok;
    },
    [ix, sec],
  );

export async function play({ phone, screen, log, errors, sleep, shot }) {
  // La partida lleva unos segundos en marcha: esperamos a estar jugando.
  await screen.waitForFunction(() => window.__rinconito.app.game.phase === 'play', null, { timeout: 60000 });
  await phone.waitForSelector('#lab-lever', { timeout: 10000 });
  const box = await phone.locator('#lab-lever').boundingBox();
  const cx = box.x + box.width / 2;
  await phone.mouse.move(cx, box.y + box.height / 2);
  await phone.mouse.down();
  await phone.mouse.move(cx, box.y + 12, { steps: 5 });
  await sleep(500);
  const up = await read(screen);
  await shot(phone, 'mando-sube');
  await phone.mouse.move(cx, box.y + box.height - 12, { steps: 5 });
  await sleep(500);
  const down = await read(screen);
  await phone.mouse.up();
  await sleep(500);
  const rest = await read(screen);
  log('palanca arriba/abajo/suelta:', [up, down, rest].map((r) => r.h.toFixed(2)).join(' / '), `(esquina ${up.ix})`);
  if (up.h < 0.7 || down.h > -0.7 || Math.abs(rest.h) > 0.15) errors.push('la palanca del móvil no mueve la esquina');

  if (!(await skipTo(screen, 1, 2))) errors.push('no se llegó al nivel 2');
  await sleep(150);
  // En horizontal la palanca también tiene que tener recorrido.
  await phone.setViewportSize({ width: 915, height: 412 });
  await sleep(300);
  const wide = await phone.locator('#lab-lever').boundingBox();
  await shot(phone, 'mando-horizontal');
  await phone.setViewportSize({ width: 412, height: 915 });
  await sleep(200);
  if (wide.height < 180) errors.push(`palanca aplastada en horizontal: ${Math.round(wide.height)} px`);
  const before = await read(screen);
  const hop = await phone.locator('#lab-hop').boundingBox();
  await phone.mouse.move(hop.x + hop.width / 2, hop.y + hop.height / 2);
  await phone.mouse.down();
  await sleep(200);
  const after = await read(screen);
  await shot(screen, 'juego-brinco');
  log('brinco desde el móvil:', JSON.stringify({ antes: before.hops, despues: after.hops, suyos: after.mine }));
  if (after.mine !== before.mine + 1) errors.push('el brinco del móvil no llegó a la pantalla');
  await phone.mouse.up();

  for (const [ix, sec] of [[1, 6], [2, -1], [2, 6], [3, 7], [4, 6], [5, -1], [5, 12]]) {
    const ok = await skipTo(screen, ix, sec);
    await sleep(120);
    await shot(screen, `nivel-${ix + 1}${sec < 0 ? '-presentacion' : ''}`);
    if (ix === 4) await shot(phone, 'mando-nivel-5');
    if (!ok) log(`nivel ${ix + 1}: acabó antes de ${sec} s`);
  }
}

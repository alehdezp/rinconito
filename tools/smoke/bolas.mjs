// Ganchos de la prueba de Bolas Locas: lanzar con los mandos simulados y con el
// móvil emulado, tanto con el dedo como con sensores sintéticos.
export function press(f) {
  if (f.uis.at(-1)?.layout === 'throw') f.emit('btn', { b: 'throw', p: 0.45 });
  else f.emit('btn', { b: 'action', down: true });
}

const game = (screen, fn) => screen.evaluate(`(() => { const g = window.__rinconito.app.game; return ${fn}; })()`);

export async function play({ phone, screen, log, errors, sleep, shot }) {
  // 1) Con el dedo: apuntar de verdad hacia un lado.
  await phone.waitForSelector('.sling', { timeout: 90000 });
  await sleep(1900);
  const box = await phone.locator('.sling').boundingBox();
  await phone.mouse.move(box.x + box.width / 2, box.y + 40);
  await phone.mouse.down();
  await phone.mouse.move(box.x + box.width / 2 - 60, box.y + 40 + box.height * 0.34, { steps: 8 });
  await sleep(500);
  const aim = await game(screen, 'g.aim');
  await shot(phone, 'mando-lanzar');
  await shot(screen, 'juego-apuntar');
  await phone.mouse.up();
  await sleep(700);
  const thrown = await game(screen, '({ who: g.active?.owner?.name, phase: g.phase, vx: g.active?.vx })');
  log('dedo: puntería', aim.toFixed(3), JSON.stringify(thrown));
  if (thrown.who !== 'Carla') errors.push('el lanzamiento táctil no llegó a la pantalla');
  if (!(aim > 0.05)) errors.push('arrastrar a un lado no cambia la puntería');
  await shot(phone, 'mando-lanzada');
  await shot(screen, 'juego-lanzada');

  // 2) Con sensores: móvil casi plano, inclinado a la derecha.
  await phone.evaluate(() => {
    window.__tilt = 0;
    window.__swing = 0;
    setInterval(() => {
      dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: 30, gamma: window.__tilt }));
      const s = window.__swing;
      dispatchEvent(new DeviceMotionEvent('devicemotion', { interval: 16, rotationRate: { alpha: s * 350, beta: 0, gamma: 0 }, acceleration: { x: 0, y: s * 14, z: 0 }, accelerationIncludingGravity: { x: 0, y: 5, z: 8.5 } }));
    }, 16);
  });
  await screen.waitForFunction(() => { const g = window.__rinconito.app.game; return g.phase === 'aim' && g.thrower.name === 'Carla'; }, null, { timeout: 180000 });
  await phone.waitForSelector('.throw button.action', { timeout: 5000 });
  await sleep(1900);
  await phone.evaluate(() => (window.__tilt = 9));
  await sleep(700);
  const aim2 = await game(screen, 'g.aim');
  await shot(phone, 'mando-sensor');
  await shot(screen, 'juego-sensor');
  const btn = await phone.locator('.throw button.action').boundingBox();
  await phone.mouse.move(btn.x + btn.width / 2, btn.y + btn.height / 2);
  // Sin balancear no debe gastar la bola.
  await phone.mouse.down();
  await sleep(200);
  await phone.mouse.up();
  await sleep(300);
  if ((await game(screen, 'g.phase')) !== 'aim') errors.push('un toque sin balanceo gastó la bola');
  await phone.mouse.down();
  await phone.evaluate(() => (window.__swing = 1));
  await sleep(250);
  await shot(phone, 'mando-sensor-pulsado');
  await phone.evaluate(() => (window.__swing = 0));
  await phone.mouse.up();
  await sleep(600);
  const t2 = await game(screen, '({ who: g.active?.owner?.name, phase: g.phase })');
  log('sensores: puntería', aim2.toFixed(3), JSON.stringify(t2));
  if (!(aim2 > 0.05)) errors.push('inclinar a la derecha no mueve la puntería a la derecha');
  if (t2.who !== 'Carla' || t2.phase === 'aim') errors.push('el balanceo no lanza la bola');
}

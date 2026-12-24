// Ganchos de la prueba de Vóley Salado: reglas de vóley playa (parte a) y
// mando del móvil + capturas (parte b).
export const fit = {
  voley: [{ layout: 'custom', name: 'voley', key: 'a' }, { st: 'espera', listo: 0, s: [0, 0], eq: 0, saque: 0, yo: 'Carla', compi: 'Conchi', col: '#2ed573', ev: 1, msg: '¡Ojo al saque! Colócate para recibir' }],
  'voley-saca': [{ layout: 'custom', name: 'voley', key: 'b' }, { st: 'saca', listo: 0, s: [3, 2], eq: 1, saque: 1, yo: 'Carla', compi: 'Conchi', col: '#2ed573', ev: 2, msg: 'Toca cuando la mirilla pase por donde quieras mandarla' }],
  'voley-remate': [{ layout: 'custom', name: 'voley', key: 'c' }, { st: 'ataca', listo: 1, s: [14, 13], eq: 0, saque: 0, yo: 'Alejandro', compi: 'Bartolomé', col: '#ff4757', ev: 3, msg: '' }],
  'voley-red': [{ layout: 'custom', name: 'voley', key: 'f' }, { st: 'red', listo: 0, s: [8, 9], eq: 1, saque: 0, yo: 'Carla', compi: 'Conchi', col: '#2ed573', ev: 4, msg: '' }],
  'voley-bloqueo': [{ layout: 'custom', name: 'voley', key: 'd' }, { st: 'bloquea', listo: 1, s: [8, 9], eq: 1, saque: 0, yo: 'Carla', compi: 'Conchi', col: '#2ed573', ev: 4, msg: '' }],
  'voley-sube': [{ layout: 'custom', name: 'voley', key: 'g' }, { st: 'sube', listo: 0, s: [12, 12], eq: 0, saque: 0, yo: 'Alejandro', compi: 'Bartolomé', col: '#ff4757', ev: 5, msg: '¡Bien recibido!' }],
  'voley-fuera': [{ layout: 'custom', name: 'voley', key: 'h' }, { st: 'fuera', listo: 0, s: [14, 14], eq: 1, saque: 0, yo: 'Carla', compi: 'Conchi', col: '#2ed573', ev: 6, msg: '' }],
  'voley-apoyo': [{ layout: 'custom', name: 'voley', key: 'e' }, { st: 'apoyo', listo: 0, s: [15, 15], eq: 0, saque: 0, yo: 'Carla', compi: 'Conchi', col: '#2ed573', ev: 5, msg: 'Tu compi la toca: colócate donde te toca' }],
};

const G = `const g = window.__rinconito.app.game; const P = g.players; const [ana, berto, carla, conchi] = P;`;
const SIM = `const sim = (sec) => { for (let i = 0; i < Math.round(sec * 120); i++) g.update(1 / 120); };`;

export async function play({ part, phone, screen, fakes, log, errors, sleep, shot }) {
  const run = (code) => screen.evaluate(`(() => { ${G} ${SIM} ${code} })()`);
  const check = (ok, text) => ok || errors.push(text);
  const host = fakes.find((f) => f.me?.isHost);
  await screen.waitForFunction(() => window.__rinconito.app.game?.renderer, null, { timeout: 25000 });

  // =====================================================================
  // PARTE A · REGLAS
  // =====================================================================
  if (part !== 'b') {
    // 1) Saque alterno, el que gana saca y cambio de campo a los 5 puntos.
    const a = await run(`
      g.think = () => {};
      g.rnd = Math.random;
      g.startMatch(); g.phaseT = 0.001; sim(0.08);
      const out = {};
      out.inicio = { phase: g.phase, server: g.server?.name, sides: g.teams.map(t => t.side), marcador: g.teams.map(t => t.score), equipos: g.teams.map(t => t.players.map(p => p.name)) };
      g.serveT = 1; g.doServer(g.server);
      out.saque0 = { viva: g.ball.state, eq: g.ball.lastTeam, quien: g.ball.lastPlayer?.name, tipo: g.ball.lastHitKind };
      g.endRally(0, 'remate', '¡PUNTO!'); sim(3.0);
      out.sigue0 = { phase: g.phase, server: g.server?.name, saque: g.serveTeam };
      g.serveT = 1; g.doServer(g.server);
      g.endRally(0, 'remate', '¡PUNTO!'); sim(3.0);
      out.otraVez0 = { server: g.server?.name, saque: g.serveTeam };
      g.serveT = 1; g.doServer(g.server);
      g.endRally(1, 'remate', '¡PUNTO!'); sim(3.0);
      out.saque1 = { phase: g.phase, server: g.server?.name, saque: g.serveTeam, marcador: g.teams.map(t => t.score) };
      g.serveT = 1; g.doServer(g.server);
      g.endRally(1, 'remate', '¡PUNTO!'); sim(3.0);
      out.saque1b = { server: g.server?.name, marcador: g.teams.map(t => t.score) };
      g.serveT = 1; g.doServer(g.server);
      g.endRally(0, 'remate', '¡PUNTO!'); sim(3.0);
      out.cambio = { total: g.teams[0].score + g.teams[1].score, sides: g.teams.map(t => t.side), server: g.server?.name, saque: g.serveTeam, banner: g.banner?.text };
      for (let i = 0; i < 4; i++) { g.serveT = 1; g.doServer(g.server); g.endRally(0, 'remate', '¡PUNTO!'); sim(3.0); }
      g.serveT = 1; g.doServer(g.server);
      g.endRally(1, 'remate', '¡PUNTO!'); sim(3.0);
      out.cambio2 = { total: g.teams[0].score + g.teams[1].score, sides: g.teams.map(t => t.side), marcador: g.teams.map(t => t.score) };
      return out;
    `);
    log('inicio:', JSON.stringify(a.inicio));
    log('saque 0:', JSON.stringify(a.saque0), '· tras punto:', JSON.stringify(a.sigue0), '· alterna:', JSON.stringify(a.otraVez0));
    log('saque 1:', JSON.stringify(a.saque1), '· alterna:', JSON.stringify(a.saque1b));
    log('cambio de campo:', JSON.stringify(a.cambio), '· segundo:', JSON.stringify(a.cambio2));
    check(a.inicio.phase === 'serve' && a.inicio.server === 'Ana', 'el partido no empieza con saque de Ana');
    check(JSON.stringify(a.inicio.equipos) === JSON.stringify([['Ana', 'Berto'], ['Carla', 'Conchi']]), 'los equipos no son Ana+Berto contra Carla+Conchi');
    check(a.saque0.viva === 'live' && a.saque0.eq === 0 && a.saque0.quien === 'Ana' && a.saque0.tipo === 'serve', 'el saque no lo pone en juego Ana');
    check(a.sigue0.server === 'Berto' && a.sigue0.saque === 0, 'tras ganar sacando no sigue sacando el equipo de Ana (y le toca a Berto)');
    check(a.otraVez0.server === 'Ana' && a.otraVez0.saque === 0, 'el saque del equipo no alterna entre sus dos jugadores');
    check(a.saque1.server === 'Carla' && a.saque1.saque === 1 && a.saque1.phase === 'serve' && JSON.stringify(a.saque1.marcador) === '[2,1]', 'tras ganar el punto el equipo 1 no saca con Carla');
    check(a.saque1b.server === 'Conchi' && JSON.stringify(a.saque1b.marcador) === '[2,2]', 'el saque del equipo 1 no alterna a Conchi');
    check(a.cambio.total === 5 && JSON.stringify(a.cambio.sides) === '[1,-1]' && a.cambio.saque === 0 && a.cambio.server === 'Berto' && a.cambio.banner === '¡CAMBIO DE CAMPO!', 'no se cambia de campo a los 5 puntos jugados');
    check(a.cambio2.total === 10 && JSON.stringify(a.cambio2.sides) === '[-1,1]' && JSON.stringify(a.cambio2.marcador) === '[7,3]', 'no se vuelve a cambiar de campo a los 10 puntos');

    // 2) Final del set: a 15 con dos de ventaja, tope en 17.
    const b = await run(`
      g.think = () => {};
      const set = (x, y, st = 0) => { g.startMatch(); g.phaseT = 0.001; sim(0.06); g.teams[0].score = x; g.teams[1].score = y; g.serveTeam = st; g.beginServe(false); g.phase = 'rally'; g.pendingSwitch = false; g.banner = null; };
      const out = {};
      set(14, 13); g.endRally(0, 'remate', '¡PUNTO!'); out.a = { won: g.point.won, pend: g.pendingSwitch }; sim(3.0); out.a.final = { phase: g.phase, finished: g.finished, score: g.teams.map(t => t.score) };
      set(14, 14); g.endRally(0, 'remate', '¡PUNTO!'); out.b = { won: g.point.won, score: g.teams.map(t => t.score) }; sim(3.0); out.b.phase = g.phase;
      g.teams[1].score = 15; g.teams[0].score = 15; g.serveTeam = 1; g.beginServe(false); g.phase = 'rally'; g.endRally(1, 'remate', '¡PUNTO!'); out.c = { won: g.point.won, score: g.teams.map(t => t.score) }; sim(3.0); out.c.phase = g.phase;
      g.beginServe(false); g.phase = 'rally'; g.endRally(1, 'remate', '¡PUNTO!'); out.d = { won: g.point.won, score: g.teams.map(t => t.score) }; sim(3.0); out.d.final = { phase: g.phase, finished: g.finished };
      set(16, 16); g.endRally(0, 'remate', '¡PUNTO!'); out.e = { won: g.point.won, score: g.teams.map(t => t.score) }; sim(3.0); out.e.final = { phase: g.phase, finished: g.finished };
      return out;
    `);
    log('final del set:', JSON.stringify(b));
    check(b.a.won === true && b.a.final.phase === 'results' && b.a.final.finished === true && JSON.stringify(b.a.final.score) === '[15,13]', '15-13 no cierra el set');
    check(b.b.won === false && b.b.phase === 'serve', '15-14 no debería cerrar el set (falta ventaja de 2)');
    check(b.c.won === false && b.c.phase === 'serve', '16-15 no debería cerrar el set');
    check(b.d.won === true && b.d.final.finished === true && JSON.stringify(b.d.score) === '[15,17]', '17-15 no cierra el set');
    check(b.e.won === true && b.e.final.finished === true && JSON.stringify(b.e.score) === '[17,16]', 'en 16-16 el punto 17 debería decidir el set (tope)');

    // 3) Recepción → colocación → remate, tres toques, sin doble toque ni cuarto toque.
    const c = await run(`
      g.think = () => {};
      g.startMatch(); g.phaseT = 0.001; sim(0.06);
      const out = {};
      Object.assign(ana, { x: -5.2, z: 1.0, vx: 0, vz: 0, buffer: 0, pressCd: 0, joy: { x: 0, y: 0 }, jump: null });
      Object.assign(berto, { x: -2.05, z: 0.6, vx: 0, vz: 0, buffer: 0, pressCd: 0, joy: { x: 0, y: 0 }, jump: null });
      Object.assign(carla, { x: 1.1, z: -2.0, vx: 0, vz: 0, joy: { x: 0, y: 0 } });
      Object.assign(conchi, { x: 5.0, z: 2.0, vx: 0, vz: 0, joy: { x: 0, y: 0 } });
      g.phase = 'rally'; g.point = null; g.banner = null;
      // Remate rival que llega a Ana: recepción
      Object.assign(g.ball, { x: ana.x, y: 1.6, z: ana.z, vx: 0, vy: -1, vz: 0, state: 'live', lastTeam: 1, lastPlayer: conchi, touches: 1, lastHitKind: 'spike', prevHitKind: 'set' });
      g.pressAction(ana);
      const l1 = g.landing();
      out.recibe = { eq: g.ball.lastTeam, quien: g.ball.lastPlayer?.name, toques: g.ball.touches, tipo: g.ball.lastHitKind, defensas: ana.stats.digs, destino: l1 && { x: +l1.x.toFixed(2), z: +l1.z.toFixed(2) } };
      sim(0.05);
      // Ana no puede repetir
      Object.assign(g.ball, { x: ana.x, y: 1.5, z: ana.z, vx: 2, vy: 1, vz: 0 });
      g.pressAction(ana);
      out.doble = { quien: g.ball.lastPlayer?.name, toques: g.ball.touches };
      sim(0.05);
      // Berto coloca
      Object.assign(g.ball, { x: berto.x, y: 1.8, z: berto.z, vx: 0, vy: -1, vz: 0 });
      g.pressAction(berto);
      const l2 = g.landing();
      out.coloca = { eq: g.ball.lastTeam, quien: g.ball.lastPlayer?.name, toques: g.ball.touches, tipo: g.ball.lastHitKind, destino: l2 && { x: +l2.x.toFixed(2), z: +l2.z.toFixed(2) } };
      sim(0.05);
      // Ana remata a la esquina que apunta con el joystick (derecha y al fondo)
      Object.assign(ana, { x: -0.9, z: 1.0, joy: { x: 0.8, y: -0.4 }, pressCd: 0, jump: null });
      Object.assign(g.ball, { x: ana.x, y: 2.95, z: ana.z, vx: 0, vy: -0.5, vz: 0, lastTeam: 0, lastPlayer: berto, touches: 2, lastHitKind: 'set', prevHitKind: 'receive' });
      g.pressAction(ana);
      out.remate = { toques: g.ball.touches, tipo: g.ball.lastHitKind, remates: ana.stats.spikes, vx: +g.ball.vx.toFixed(1), vz: +g.ball.vz.toFixed(1), salto: ana.jump?.kind };
      sim(0.05);
      // Cuarto toque: prohibido (se prueba con la pelota en los pies de Berto y luego se devuelve el remate a su vuelo)
      const vuelo = { x: g.ball.x, y: g.ball.y, z: g.ball.z, vx: g.ball.vx, vy: g.ball.vy, vz: g.ball.vz };
      Object.assign(g.ball, { x: berto.x, y: 1.6, z: berto.z, vx: 0, vy: -1, vz: 0, lastTeam: 0, lastPlayer: ana, touches: 3, lastHitKind: 'spike' });
      g.pressAction(berto);
      out.cuarto = { quien: g.ball.lastPlayer?.name, toques: g.ball.touches };
      Object.assign(g.ball, vuelo);
      sim(1.5);
      out.punto = { fase: g.phase, texto: g.point?.text, ganador: g.point?.winner, motivo: g.point?.reason, marcador: g.teams.map(t => t.score) };
      return out;
    `);
    log('recepción:', JSON.stringify(c.recibe), '· doble:', JSON.stringify(c.doble));
    log('colocación:', JSON.stringify(c.coloca));
    log('remate:', JSON.stringify(c.remate), '· cuarto toque:', JSON.stringify(c.cuarto), '· punto:', JSON.stringify(c.punto));
    check(c.recibe.eq === 0 && c.recibe.quien === 'Ana' && c.recibe.toques === 1 && c.recibe.tipo === 'receive' && c.recibe.defensas === 1, 'la recepción no cuenta como toque 1 de Ana');
    check(c.recibe.destino && Math.abs(c.recibe.destino.x + 2.05) < 0.35 && Math.abs(c.recibe.destino.z - 0.67) < 0.4, 'la recepción no deja la pelota en la zona de colocación');
    check(c.doble.quien === 'Ana' && c.doble.toques === 1, 'Ana puede tocar dos veces seguidas');
    check(c.coloca.quien === 'Berto' && c.coloca.toques === 2 && c.coloca.tipo === 'set' && c.coloca.destino && Math.abs(c.coloca.destino.x + 0.85) < 0.35 && Math.abs(c.coloca.destino.z - 1.0) < 0.4, 'la colocación no va alta a la red en el carril de Ana');
    check(c.remate.toques === 3 && c.remate.tipo === 'spike' && c.remate.remates === 1 && c.remate.vx > 6 && c.remate.vz < 0 && c.remate.salto === 'spike', 'el remate no sale fuerte ni apunta a donde marca el joystick');
    check(c.cuarto.quien === 'Ana' && c.cuarto.toques === 3, 'se permite un cuarto toque');
    check(c.punto.ganador === 0 && c.punto.motivo === 'remate' && c.punto.fase === 'point' && JSON.stringify(c.punto.marcador) === '[1,0]', 'el remate al hueco no da el punto al equipo 0');

    // 4) Red, let, antenas, línea, fuera y bloqueo.
    const d = await run(`
      g.think = () => {};
      const out = {};
      const fresh = () => {
        g.startMatch(); g.phaseT = 0.001; sim(0.06);
        Object.assign(ana, { x: -5.2, z: 1, joy: { x: 0, y: 0 }, pressCd: 0, blockCd: 0, jump: null, buffer: 0, blockUntil: 0 });
        Object.assign(berto, { x: -2, z: 0.5, joy: { x: 0, y: 0 }, buffer: 0 });
        Object.assign(carla, { x: 4.5, z: -1, joy: { x: 0, y: 0 } });
        Object.assign(conchi, { x: 4.5, z: 2, joy: { x: 0, y: 0 } });
        g.phase = 'rally'; g.banner = null; g.point = null; g.popups = []; g.pendingSwitch = false;
      };
      // Red: se estrella y se queda de su lado
      fresh(); g.rnd = () => 0.99;
      Object.assign(g.ball, { x: -0.7, y: 1.1, z: 0, vx: 5, vy: 0.6, vz: 0, state: 'live', lastTeam: 0, lastPlayer: ana, touches: 3, lastHitKind: 'spike' });
      sim(0.2);
      out.red = { x: +g.ball.x.toFixed(2), vx: +g.ball.vx.toFixed(2), fase: g.phase };
      // Let: besa la red y pasa
      fresh(); g.rnd = () => 0.01;
      Object.assign(g.ball, { x: -0.6, y: 2.36, z: 0.4, vx: 6, vy: 0.2, vz: 0, state: 'live', lastTeam: 0, lastPlayer: ana, touches: 3, lastHitKind: 'spike' });
      sim(0.16);
      out.let = { x: +g.ball.x.toFixed(2), vx: +g.ball.vx.toFixed(2), fase: g.phase };
      g.rnd = Math.random;
      // Antenas: cruza por fuera de la antena → fuera y punto para el rival
      fresh();
      Object.assign(g.ball, { x: -0.5, y: 3.2, z: 4.5, vx: 6, vy: 0, vz: 0, state: 'live', lastTeam: 0, lastPlayer: ana, touches: 3, lastHitKind: 'spike' });
      sim(0.3);
      out.antena = { fase: g.phase, ganador: g.point?.winner, motivo: g.point?.reason, texto: g.point?.text };
      // La línea es buena: cae en x = 8.06 (dentro) → punto para el equipo 0
      fresh();
      Object.assign(g.ball, { x: 8.06, y: 0.6, z: 2.5, vx: 0, vy: -2, vz: 0, state: 'live', lastTeam: 0, lastPlayer: ana, touches: 3, lastHitKind: 'spike' });
      sim(0.4);
      out.linea = { fase: g.phase, ganador: g.point?.winner, motivo: g.point?.reason, texto: g.point?.text };
      // Fuera por poco: x = 8.6 con último toque del equipo 0 → punto para el 1
      fresh();
      Object.assign(g.ball, { x: 8.6, y: 0.6, z: 2.5, vx: 0, vy: -2, vz: 0, state: 'live', lastTeam: 0, lastPlayer: ana, touches: 3, lastHitKind: 'spike' });
      sim(0.4);
      out.fuera = { fase: g.phase, ganador: g.point?.winner, motivo: g.point?.reason, texto: g.point?.text };
      // Saque fuera: punto para quien recibe
      fresh();
      Object.assign(g.ball, { x: 7.0, y: 3.2, z: 6.2, vx: 3.5, vy: 0.2, vz: 1.2, state: 'live', lastTeam: 0, lastPlayer: ana, touches: 1, lastHitKind: 'serve' });
      sim(1.0);
      out.saqueFuera = { fase: g.phase, ganador: g.point?.winner, motivo: g.point?.reason, texto: g.point?.text };
      // Bloqueo: remate del equipo 1; Ana salta en la red y lo devuelve
      fresh();
      Object.assign(ana, { x: -0.65, z: 1.2 });
      Object.assign(g.ball, { x: 1.0, y: 3.05, z: 1.3, vx: -4.2, vy: -0.3, vz: 0.1, state: 'live', lastTeam: 1, lastPlayer: carla, touches: 3, lastHitKind: 'spike', prevHitKind: 'set' });
      g.pressAction(ana);
      const salto = ana.jump?.kind;
      sim(0.05);
      out.bloqueo = { salto, tipo: g.ball.lastHitKind, eq: g.ball.lastTeam, quien: g.ball.lastPlayer?.name, toques: g.ball.touches, bloqueos: ana.stats.blocks, vx: +g.ball.vx.toFixed(1), x: +g.ball.x.toFixed(2) };
      sim(1.3);
      out.bloqueo.punto = { fase: g.phase, ganador: g.point?.winner, motivo: g.point?.reason, texto: g.point?.text };
      // Saque automático si el que saca no toca nada
      fresh(); g.phase = 'serve'; g.serveTeam = 0; g.beginServe(false); g.banner = null;
      const server = g.server?.name;
      sim(9.25);
      out.auto = { server, fase: g.phase, viva: g.ball.state, tipo: g.ball.lastHitKind, quien: g.ball.lastPlayer?.name };
      return out;
    `);
    log('red:', JSON.stringify(d.red), '· let:', JSON.stringify(d.let));
    log('antena:', JSON.stringify(d.antena), '· línea:', JSON.stringify(d.linea), '· fuera:', JSON.stringify(d.fuera), '· saque fuera:', JSON.stringify(d.saqueFuera));
    log('bloqueo:', JSON.stringify(d.bloqueo), '· auto-saque:', JSON.stringify(d.auto));
    check(d.red.fase === 'rally' && d.red.x < 0 && d.red.vx < 0, 'un remate contra la red no se queda de su lado');
    check(d.let.x > 0 && d.let.vx > 0 && d.let.fase === 'rally', 'el let (tocar la red y pasar) no es legal');
    check(d.antena.ganador === 1 && d.antena.motivo === 'fuera' && d.antena.fase === 'point', 'pasar por fuera de la antena no es fuera');
    check(d.linea.ganador === 0 && d.linea.fase === 'point' && d.linea.motivo !== 'fuera', 'el balón que toca la línea no es bueno');
    check(d.fuera.ganador === 1 && d.fuera.motivo === 'fuera', 'el balón fuera no da el punto al rival');
    check(d.saqueFuera.texto === '¡SAQUE FUERA!' && d.saqueFuera.ganador === 1, 'el saque fuera no se canta como tal');
    check(d.bloqueo.salto === 'block' && d.bloqueo.tipo === 'block' && d.bloqueo.eq === 0 && d.bloqueo.quien === 'Ana' && d.bloqueo.toques === 1 && d.bloqueo.bloqueos === 1 && d.bloqueo.x > 0 && d.bloqueo.vx > 0, 'el bloqueo no devuelve el balón al campo rival');
    check(d.bloqueo.punto.ganador === 0 && d.bloqueo.punto.motivo === 'bloqueo', 'el bloqueo que cae en el campo rival no da el punto');
    check(d.auto.fase === 'rally' && d.auto.viva === 'live' && d.auto.tipo === 'serve' && d.auto.quien === 'Ana', 'si nadie saca, el saque no sale solo');

    // 4b) Red con un remate normal (let o red), bloqueo legal, línea exacta, teclado y avisos del móvil.
    const d2 = await run(`
      g.think = () => {};
      const out = {};
      const fresh = () => {
        g.startMatch(); g.phaseT = 0.001; sim(0.06);
        Object.assign(ana, { x: -5.2, z: 1, joy: { x: 0, y: 0 }, pressCd: 0, blockCd: 0, jump: null, buffer: 0, blockUntil: 0, keyboard: false });
        Object.assign(berto, { x: -2, z: 0.5, joy: { x: 0, y: 0 }, buffer: 0, pressCd: 0 });
        Object.assign(carla, { x: 4.5, z: -1, joy: { x: 0, y: 0 } });
        Object.assign(conchi, { x: 4.5, z: 2, joy: { x: 0, y: 0 } });
        g.phase = 'rally'; g.banner = null; g.point = null; g.popups = []; g.pendingSwitch = false; g.hudSent.clear();
      };
      // 1) Un remate normal desde lejos y corto besa la red: con mala suerte se queda (red), con suerte pasa (let)
      for (const [k, r] of [['red', 0.99], ['let', 0.01]]) {
        fresh(); g.rnd = () => r;
        Object.assign(ana, { x: -2.1, z: 1.0, joy: { x: -1, y: 0 }, pressCd: 0, jump: null });
        Object.assign(g.ball, { x: -2.1, y: 2.95, z: 1.0, vx: 0, vy: -0.5, vz: 0, state: 'live', lastTeam: 0, lastPlayer: berto, touches: 2, lastHitKind: 'set' });
        g.pressAction(ana);
        const tipo = g.ball.lastHitKind;
        sim(0.27);
        out[k] = { tipo, pop: g.popups.map((q) => q.text).join('|'), vx: +g.ball.vx.toFixed(1), x: +g.ball.x.toFixed(2) };
        sim(1.4);
        out[k].fin = { ganador: g.point?.winner, motivo: g.point?.reason, texto: g.point?.text, marcador: g.teams.map((t) => t.score) };
      }
      g.rnd = Math.random;
      // 2) No se puede bloquear un balón propio
      fresh();
      Object.assign(ana, { x: -0.65, z: 1.2 });
      Object.assign(g.ball, { x: 0.8, y: 3.0, z: 1.3, vx: 5, vy: -0.3, vz: 0, state: 'live', lastTeam: 0, lastPlayer: ana, touches: 3, lastHitKind: 'spike' });
      g.pressAction(ana);
      out.propio = { salto: ana.jump?.kind || null, tipo: g.ball.lastHitKind, eq: g.ball.lastTeam, toques: g.ball.touches, bloqueos: ana.stats.blocks };
      // 3) Tampoco se bloquea si te alejas de la red
      fresh(); Object.assign(ana, { x: -0.65, z: 1.2 });
      Object.assign(g.ball, { x: 1.0, y: 3.05, z: 1.3, vx: -4, vy: -0.2, vz: 0, state: 'live', lastTeam: 1, lastPlayer: carla, touches: 3, lastHitKind: 'spike' });
      g.pressAction(ana);
      const salto = ana.jump?.kind;
      ana.x = -3.4;
      sim(0.2);
      out.lejos = { salto, tipo: g.ball.lastHitKind, eq: g.ball.lastTeam, bloqueos: ana.stats.blocks, fase: g.phase };
      // 4) La línea se canta con el punto exacto de caída (no con el final del paso)
      fresh();
      Object.assign(g.ball, { x: 8.06, y: 0.2, z: 1, vx: 10, vy: -6, vz: 0, state: 'live', lastTeam: 0, lastPlayer: ana, touches: 3, lastHitKind: 'spike' });
      sim(0.05);
      out.lineaExacta = { ganador: g.point?.winner, motivo: g.point?.reason, texto: g.point?.text };
      // 5) Teclado: dirección + espacio en el mismo instante ya apuntan con la dirección
      fresh(); g.rnd = () => 0.5;
      Object.assign(ana, { x: -0.9, z: 1.0, pressCd: 0, jump: null, keyboard: false });
      g.keys = { d: true };
      Object.assign(g.ball, { x: -0.9, y: 2.95, z: 1.0, vx: 0, vy: -0.5, vz: 0, state: 'live', lastTeam: 0, lastPlayer: berto, touches: 2, lastHitKind: 'set' });
      g.key({ key: ' ', code: 'Space', preventDefault() {} }, true);
      out.teclado = { tipo: g.ball.lastHitKind, vx: +g.ball.vx.toFixed(1), vz: +g.ball.vz.toFixed(1), joy: { x: ana.joy.x, y: ana.joy.y } };
      g.keys = {};
      ana.keyboard = false;
      // 6) Avisos del móvil según la jugada
      g.rnd = Math.random;
      const realHud = g.ctx.hud;
      window.__huds = {};
      g.ctx.hud = (id, d) => { window.__huds[id] = d; };
      fresh(); Object.assign(ana, { x: -0.65, z: 1.0 });
      Object.assign(g.ball, { x: 0.85, y: 4.4, z: 1.0, vx: 0.1, vy: 0.5, vz: 0, state: 'live', lastTeam: 1, lastPlayer: conchi, touches: 2, lastHitKind: 'set' });
      g.update(0.11);
      out.avisoRed = window.__huds[ana.id]?.st;
      Object.assign(g.ball, { x: 0.85, y: 3.2, z: 1.0, vx: 0.1, vy: -3, vz: 0, state: 'live', lastTeam: 1, lastPlayer: conchi, touches: 2, lastHitKind: 'set' });
      g.hudSent.clear();
      g.update(0.11);
      out.avisoTapa = { st: window.__huds[ana.id]?.st, listo: window.__huds[ana.id]?.listo };
      Object.assign(ana, { x: -5, z: 1.0 });
      Object.assign(g.ball, { x: 2.0, y: 3.5, z: 1.0, vx: -13, vy: 0.5, vz: 0, state: 'live', lastTeam: 1, lastPlayer: conchi, touches: 3, lastHitKind: 'spike' });
      g.hudSent.clear();
      g.update(0.11);
      out.avisoFuera = window.__huds[ana.id]?.st;
      fresh(); Object.assign(ana, { x: -5.2, z: 1.0 }); Object.assign(berto, { x: -2.05, z: 0.6 });
      Object.assign(g.ball, { x: ana.x, y: 1.5, z: ana.z, vx: 0, vy: -1, vz: 0, state: 'live', lastTeam: 1, lastPlayer: conchi, touches: 1, lastHitKind: 'spike' });
      g.pressAction(ana);
      g.hudSent.clear();
      g.update(0.11);
      out.avisoSube = window.__huds[ana.id]?.st;
      out.quien = { yo: window.__huds[ana.id]?.yo, compi: window.__huds[ana.id]?.compi };
      g.ctx.hud = realHud;
      delete window.__huds;
      return out;
    `);
    log('red/let con remate normal:', JSON.stringify(d2.red), '·', JSON.stringify(d2.let));
    log('bloqueo propio:', JSON.stringify(d2.propio), '· bloqueo lejos:', JSON.stringify(d2.lejos));
    log('línea exacta:', JSON.stringify(d2.lineaExacta), '· teclado:', JSON.stringify(d2.teclado));
    log('avisos móvil:', JSON.stringify({ red: d2.avisoRed, tapa: d2.avisoTapa, fuera: d2.avisoFuera, sube: d2.avisoSube }), JSON.stringify(d2.quien));
    check(d2.red.tipo === 'spike' && /RED/.test(d2.red.pop) && d2.red.fin.ganador === 1 && /SU CAMPO/.test(d2.red.fin.texto), 'un remate que besa la red y se queda de su lado no pierde el punto');
    check(d2.let.tipo === 'spike' && /RED Y PASA/.test(d2.let.pop) && d2.let.fin.ganador === 0 && d2.let.fin.motivo === 'remate', 'el let de un remate que besa la red y pasa no vale');
    check(d2.propio.salto === null && d2.propio.tipo === 'spike' && d2.propio.eq === 0 && d2.propio.toques === 3 && d2.propio.bloqueos === 0, 'se puede bloquear un balón propio (cuarto toque encubierto)');
    check(d2.lejos.salto === 'block' && d2.lejos.tipo === 'spike' && d2.lejos.bloqueos === 0 && d2.lejos.fase === 'rally', 'se puede bloquear desde lejos de la red');
    check(d2.lineaExacta.ganador === 0 && d2.lineaExacta.motivo !== 'fuera', 'una bola que toca la línea por los pelos se canta fuera');
    check(d2.teclado.tipo === 'spike' && d2.teclado.vx > 10 && Math.abs(d2.teclado.vz) < 1 && d2.teclado.joy.x === 1, 'la dirección pulsada con el teclado no apunta el remate en el mismo instante');
    check(d2.avisoRed === 'red' && d2.avisoTapa.st === 'bloquea' && d2.avisoTapa.listo === 1 && d2.avisoFuera === 'fuera' && d2.avisoSube === 'sube', 'el móvil no avisa bien de aguantar en la red, tapar, dejar ir o subir a rematar');
    check(d2.quien.yo === 'Ana' && d2.quien.compi === 'Berto', 'el móvil no recibe el nombre del jugador y de su compi');

    // 5) Partido entero entre bots: termina solo y con marcador válido.
    const e = await run(`
      delete g.think;
      g.rnd = Math.random;
      g.players.forEach((p) => { p.isBot = true; p.keyboard = false; p.joy.x = 0; p.joy.y = 0; });
      g.startMatch(); g.phaseT = 0.001;
      let n = 0;
      let rallies = 0;
      while (!g.finished && n < 60 * 60 * 9) { g.update(1 / 60); n++; }
      const out = { finished: g.finished, seg: Math.round(n / 60), marcador: g.teams.map(t => t.score), fase: g.phase, stats: g.stats, puntos: g.players.map(p => ({ n: p.name, s: p.stats.serves, a: p.stats.aces, sp: p.stats.spikes, b: p.stats.blocks, d: p.stats.digs, f: p.stats.faults })) };
      g.players.forEach((p, i) => { p.isBot = i === 3; });
      return out;
    `);
    log('partido de bots:', JSON.stringify(e));
    const hi = Math.max(...e.marcador), lo = Math.min(...e.marcador);
    check(e.finished === true && e.fase === 'results', 'un partido entre bots no termina');
    check(hi >= 15 && (hi - lo >= 2 || hi === 17) && lo <= 17, `marcador final raro: ${e.marcador.join('-')}`);
    check(e.seg < 540, `el partido entre bots dura demasiado: ${e.seg} s`);
    check(e.puntos.some((p) => p.sp > 0) && e.puntos.some((p) => p.s > 0), 'los bots no sacan o no rematan');
  }

  // =====================================================================
  // PARTE B · MANDO DEL MÓVIL Y CAPTURAS
  // =====================================================================
  if (part !== 'a') {
    // Toque de verdad con el ratón (los eventos sintéticos no capturan el puntero).
    const tap = async (sel) => {
      const b = await phone.locator(sel).boundingBox();
      await phone.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await phone.mouse.down();
      await sleep(35);
      await phone.mouse.up();
    };
    const stage = (code) => run(`g.think = () => {}; g.rnd = Math.random; ${code}`);

    // 1) Saque de Carla con el móvil
    await stage(`
      g.startMatch(); g.phaseT = 0.001; sim(0.06);
      g.teams[0].score = 2; g.teams[1].score = 1;
      g.serveTeam = 1; g.beginServe(false); g.banner = null; g.point = null;
    `);
    await phone.waitForSelector('.vol', { timeout: 8000 });
    await sleep(350);
    const uiSaca = await phone.evaluate(() => ({ st: document.querySelector('.vol').dataset.st, h2: document.querySelector('.vol h2').textContent, lbl: document.querySelector('#vol-btn .lbl').textContent, say: document.querySelector('.vol .say').textContent }));
    log('móvil en el saque:', JSON.stringify(uiSaca), '· servidor:', await run(`return { server: g.server?.name, saque: g.serveTeam, fase: g.phase };`));
    check(uiSaca.st === 'saca' && uiSaca.lbl === '¡SACA!', 'el móvil de Carla no enseña ¡SACA! cuando le toca sacar');
    await shot(phone, 'mando-saque');
    await shot(screen, 'saque-mirilla');
    // La mirilla se mueve
    const r1 = await run(`return g.reticle.z;`);
    await sleep(280);
    const r2 = await run(`return g.reticle.z;`);
    check(Math.abs(r2 - r1) > 0.05, 'la mirilla del saque no se mueve');
    await sleep(100);
    const before = await run(`return { t: g.phase, s: g.teams.map(x => x.score) };`);
    await tap('#vol-btn');
    await sleep(160);
    const afterServe = await run(`return { fase: g.phase, viva: g.ball.state, quien: g.ball.lastPlayer?.name, tipo: g.ball.lastHitKind, eq: g.ball.lastTeam };`);
    log('saque desde el móvil:', JSON.stringify(afterServe));
    check(before.t === 'serve' && afterServe.fase === 'rally' && afterServe.viva === 'live' && afterServe.quien === 'Carla' && afterServe.tipo === 'serve' && afterServe.eq === 1, 'el botón del móvil no saca');
    await sleep(260);
    await shot(screen, 'saque-vuelo');
    await shot(phone, 'mando-tras-sacar');

    // 2) Joystick: mover a Carla por su campo
    await stage(`
      g.startMatch(); g.phaseT = 0.001; sim(0.06);
      g.beginServe(false); g.banner = null; // saca el equipo 0: Carla puede moverse
      Object.assign(carla, { x: 4.5, z: 0.0, vx: 0, vz: 0, joy: { x: 0, y: 0 } });
      window.__pos = { x: carla.x, z: carla.z };
    `);
    await sleep(120);
    const box = await phone.locator('#vol-stick').boundingBox();
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    await phone.mouse.move(cx, cy);
    await phone.mouse.down();
    await phone.mouse.move(cx + box.width * 0.42, cy - box.height * 0.3, { steps: 5 });
    await sleep(380);
    const moved = await run(`return { joy: { x: +carla.joy.x.toFixed(2), y: +carla.joy.y.toFixed(2) }, dx: +(carla.x - window.__pos.x).toFixed(2), dz: +(carla.z - window.__pos.z).toFixed(2) };`);
    const stickOn = await phone.evaluate(() => ({ on: document.querySelector('.stick-zone').classList.contains('on'), knob: document.querySelector('.knob').style.transform }));
    log('joystick:', JSON.stringify(moved), JSON.stringify(stickOn));
    check(moved.joy.x > 0.45 && moved.joy.y < -0.25, 'el joystick del móvil no manda el eje');
    check(moved.dx > 0.5 && moved.dz < -0.3, 'el atleta de Carla no se mueve con el joystick hacia donde se arrastra');
    check(stickOn.on && /translate/.test(stickOn.knob), 'el joystick no da feedback visual');
    await shot(phone, 'mando-mover');
    await phone.mouse.up();
    await sleep(180);
    const stopped = await run(`return { joy: carla.joy, vx: +carla.vx.toFixed(2) };`);
    check(Math.abs(stopped.joy.x) < 0.01 && Math.abs(stopped.joy.y) < 0.01, 'al soltar el joystick no se para');

    // 3) Recibir con el botón del móvil
    await stage(`
      g.phase = 'rally'; g.phaseT = 0; g.banner = null; g.point = null;
      Object.assign(carla, { x: 3.4, z: 0.5, vx: 0, vz: 0, buffer: 0, pressCd: 0, joy: { x: 0, y: 0 }, blockCd: 0, jump: null });
      Object.assign(g.ball, { x: carla.x, y: 2.55, z: carla.z, vx: 0, vy: -0.6, vz: 0, state: 'live', lastTeam: 0, lastPlayer: ana, touches: 1, lastHitKind: 'serve', prevHitKind: '' });
    `);
    await sleep(170);
    const uiRec = await phone.evaluate(() => ({ st: document.querySelector('.vol').dataset.st, lbl: document.querySelector('#vol-btn .lbl').textContent, ya: document.querySelector('#vol-btn').classList.contains('ya') }));
    await shot(phone, 'mando-recibir');
    await tap('#vol-btn');
    await sleep(110);
    const received = await run(`return { quien: g.ball.lastPlayer?.name, eq: g.ball.lastTeam, toques: g.ball.touches, tipo: g.ball.lastHitKind, fase: g.phase };`);
    log('recibir en el móvil:', JSON.stringify(received), '· mando:', JSON.stringify(uiRec));
    check(uiRec.st === 'recibe' || uiRec.st === 'apoyo', 'el móvil no avisa de que toca recibir');
    check(received.quien === 'Carla' && received.tipo === 'receive' && received.eq === 1 && received.toques === 1, 'el botón del móvil no recibe');
    await sleep(120);
    await shot(screen, 'juego-recepcion');

    // 4) Rematar con el móvil (tercer toque cerca de la red)
    await stage(`
      g.phase = 'rally'; g.phaseT = 0; g.banner = null; g.point = null;
      Object.assign(carla, { x: 0.9, z: 0.7, vx: 0, vz: 0, buffer: 0, pressCd: 0, joy: { x: 0, y: 0 }, blockCd: 0, jump: null });
      Object.assign(ana, { x: -5.2, z: -2.2, vx: 0, vz: 0, pressCd: 999 }); Object.assign(berto, { x: -5.2, z: 2.2, vx: 0, vz: 0, pressCd: 999 });
      Object.assign(conchi, { x: 4.4, z: -1.2, vx: 0, vz: 0 });
      Object.assign(g.ball, { x: 0.9, y: 2.95, z: 0.7, vx: 0, vy: -0.4, vz: 0, state: 'live', lastTeam: 1, lastPlayer: conchi, touches: 2, lastHitKind: 'set', prevHitKind: 'receive' });
      window.__sp = carla.stats.spikes;
      g.rnd = () => 0.99; // sin sorpresas: la puntería automática elige el fondo de la pista
    `);
    await sleep(170);
    const uiAtk = await phone.evaluate(() => ({ st: document.querySelector('.vol').dataset.st, lbl: document.querySelector('#vol-btn .lbl').textContent }));
    const scoreBefore = await run(`return g.teams.map(t => t.score);`);
    await tap('#vol-btn');
    await sleep(130);
    const spiked = await run(`return { tipo: g.ball.lastHitKind, toques: g.ball.touches, salto: carla.jump?.kind, remates: carla.stats.spikes - window.__sp, vx: +g.ball.vx.toFixed(1), fase: g.phase };`);
    log('remate en el móvil:', JSON.stringify(spiked), '· mando:', JSON.stringify(uiAtk));
    check(uiAtk.st === 'ataca' || uiAtk.st === 'apoyo', 'el móvil no avisa de que toca rematar');
    check(spiked.tipo === 'spike' && spiked.toques === 3 && spiked.salto === 'spike' && spiked.remates === 1 && spiked.vx < -6, 'el botón del móvil no remata');
    await shot(phone, 'mando-remate');
    await shot(screen, 'juego-remate');
    await sleep(1050);
    const pointAfter = await run(`return { fase: g.phase, texto: g.point?.text, ganador: g.point?.winner, marcador: g.teams.map(t => t.score) };`);
    log('punto tras el remate:', JSON.stringify(pointAfter), '· antes:', JSON.stringify(scoreBefore));
    check(pointAfter.fase === 'point' && pointAfter.ganador === 1 && pointAfter.marcador[1] === scoreBefore[1] + 1, 'el remate de Carla no acaba en punto para su equipo');
    await shot(screen, 'juego-punto');
    await shot(phone, 'mando-punto');

    // 5) Introducción y resultados (capturas)
    await stage(`
      g.startMatch(); // intro
    `);
    await sleep(1500);
    await shot(screen, 'intro');
    await sleep(1300);
    await shot(screen, 'intro-tarjetas');
    await stage(`g.introT = 2.9; g.phaseT = 2.2;`);
    await sleep(350);
    await shot(screen, 'intro-cuenta');

    await stage(`
      g.startMatch(); g.phaseT = 0.001; sim(0.06);
      g.teams[0].score = 14; g.teams[1].score = 12;
      for (const p of P) { p.stats.spikes = p.i + 2; p.stats.aces = p.i % 2; p.stats.blocks = p.i % 3; p.stats.digs = 4 - p.i; }
      g.serveTeam = 0; g.beginServe(false); g.phaseT = 4;
      g.phase = 'rally'; g.ball.state = 'live';
      g.endRally(0, 'remate', '¡PUNTO DE REMATE!', { x: 5, z: 1 });
      g.phaseT = 0.01;
    `);
    await sleep(700);
    const fin = await run(`g.think = () => {}; return { fase: g.phase, finished: g.finished, marcador: g.teams.map(t => t.score) };`);
    log('fin de la prueba (resultados):', JSON.stringify(fin));
    check(fin.fase === 'results' && fin.finished === true && fin.marcador[0] === 15, 'la pantalla de resultados no sale al ganar 15-12');
    await shot(screen, 'resultados');
    await shot(phone, 'mando-resultados');
    await sleep(200);
    const lastHost = host?.uis.at(-1);
    check(lastHost?.layout === 'results', 'el mando del anfitrión no recibió los resultados');
  }

  // Dejar una partida limpia para que el smoke siga con su avance rápido.
  await screen.evaluate(() => {
    const g = window.__rinconito.app.game;
    delete g.think;
    g.rnd = Math.random;
    g.players.forEach((p, i) => {
      p.isBot = i === 3;
      p.keyboard = false;
      p.joy.x = 0;
      p.joy.y = 0;
      p.jump = null;
      p.buffer = 0;
      p.pressCd = 0;
      p.blockCd = 0;
      p.blockUntil = 0;
    });
    g.startMatch();
  });
}

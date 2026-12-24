// Los seis hoyos, dibujados con letras (30 × 15 casillas de 1 m), y su física.
//   #  muro        a b c d  muro en esquina (arriba-izq, arriba-dcha, abajo-izq, abajo-dcha)
//   .  hierba      s  arena      ' ' ~  agua o lava
//   > < ^ v  cinta que acelera   r  rampa hacia la derecha
//   S  salida      H  hoyo
export const W = 30;
export const D = 15;
export const R = 0.36; // radio de la bola
export const HOLE_R = 0.62;
export const WALL_H = 0.85;
const G = 22;
const at = (c, r) => ({ x: c + 0.5 - W / 2, z: r + 0.5 - D / 2 });

export const HOLES = [
  {
    name: 'Playa de Las Canteras',
    tip: 'La rampa ataja por encima del agua, pero hay que darle con ganas',
    theme: 'playa',
    map: [
      '##############################',
      '#a..........................b#',
      '#............................#',
      '#.............ss.............#',
      '#.............ss.............#',
      '#............................#',
      '#.........##########.........#',
      '#.........#        #.........#',
      '#........r          .........#',
      '#........r          .........#',
      '#........r          .........#',
      '#.........#        #.........#',
      '#...S.....#        #.....H...#',
      '#c........#        #........d#',
      '##############################',
    ],
    movers: [{ kind: 'cangrejo', a: [20, 1.8], b: [20, 5.2], T: 3.4, r: 0.75 }],
  },
  {
    name: 'El Molino de Antigua',
    tip: 'Por el medio, si te dejan las aspas. Por arriba, a toda pastilla',
    theme: 'molino',
    map: [
      '##############################',
      '#a............>>>>..........b#',
      '#.............>>>>...........#',
      '#.............>>>>...........#',
      '#......#################.....#',
      '#......#################.....#',
      '#...........##.....##........#',
      '#............................#',
      '#..S.....................H...#',
      '#............................#',
      '#...........##.....##........#',
      '#......#################.....#',
      '#......#################.....#',
      '#c.....#################....d#',
      '##############################',
    ],
    spinners: [{ at: [16, 8], len: 2.9, w: 1.7 }],
  },
  {
    name: 'La Platanera',
    tip: 'Las piñas rebotan un montón. El atajo va a contracorriente: dale fuerte',
    theme: 'platanera',
    map: [
      '##############################',
      '#a..........................b#',
      '#............................#',
      '#..S.........~~~.............#',
      '#............~~~.............#',
      '#............................#',
      '#c...........................#',
      '##########^^^^...............#',
      '##########^^^^...~~~.........#',
      '#a...............~~~.........#',
      '#............................#',
      '#............................#',
      '#..H.........................#',
      '#c..........................d#',
      '##############################',
    ],
    bumpers: [[9, 2.2], [18.5, 5.2], [22, 2.6], [25, 6.4], [21, 10.8], [13.5, 12.2]],
  },
  {
    name: 'Dunas de Maspalomas',
    tip: 'Si te entierras en la arena, ¡SACUDE el móvil!',
    theme: 'dunas',
    map: [
      '##############################',
      '#a.....ssss...........ssss..b#',
      '#......ssss...........ssss...#',
      '#..S...ssss....###....ssss...#',
      '#..............###...........#',
      '#..............###.....ssss..#',
      '#...ssss.......###.....ssss..#',
      '#...ssss...sss.###...........#',
      '#..........sss.###...........#',
      '#..........sss.###..ssss.....#',
      '#......ss......###..ssss..H..#',
      '#......ss......###...........#',
      '#...................ssss.....#',
      '#c..................ssss....d#',
      '##############################',
    ],
    movers: [
      { kind: 'camello', a: [13, 3], b: [13, 12], T: 7, r: 0.95 },
      { kind: 'camello', a: [19, 12.5], b: [19, 2], T: 6, r: 0.95 },
    ],
  },
  {
    name: 'El Volcán',
    tip: 'Hay sitios sin muro. Lo de abajo NO es sopa de tomate',
    theme: 'volcan',
    map: [
      '##########            ########',
      '#a......b#            #a....b#',
      '#........#            #......#',
      '#........r            .....H.#',
      '#..S.....r            .......#',
      '#........r            .......#',
      '#........#            #......#',
      '#........#            #......#',
      '#...ss...#            #......#',
      '#........#            #......#',
      '#............................#',
      '#............................#',
      '#.............    ...........#',
      '#c............    ..........d#',
      '##############    ############',
    ],
    geysers: [{ at: [12, 10.5], T: 2.6 }, { at: [19.5, 10.5], T: 2.6, off: 1.3 }],
  },
  {
    name: 'Noche de Carnaval',
    tip: '¡El hoyo se ha ido de fiesta! Los segundos cuentan DOBLE',
    theme: 'carnaval',
    map: [
      '##############################',
      '#a..........................b#',
      '#............................#',
      '#............................#',
      '#............................#',
      '#............................#',
      '#.............####...........#',
      '#..S..........####...........#',
      '#.............####...........#',
      '#............................#',
      '#............................#',
      '#............................#',
      '#............................#',
      '#c..........................d#',
      '##############################',
    ],
    orbit: { c: [15.5, 7], rx: 10, rz: 4.6, T: 23 },
    spinners: [{ at: [11, 7], len: 2.2, w: -2 }, { at: [21, 7], len: 2.2, w: 2 }],
    bumpers: [[15, 3], [16, 11.4]],
  },
];

const SOLID = '#abcd';

/** Convierte un hoyo en datos para la física. */
export function buildCourse(def) {
  const map = def.map;
  const tile = (c, r) => (r < 0 || r >= D || c < 0 || c >= W ? ' ' : map[r][c]);
  const C = { def, map, tile, segs: [], start: null, hole0: null };
  C.at = (x, z) => tile(Math.floor(x + W / 2), Math.floor(z + D / 2));
  C.hazard = (t) => t === ' ' || t === '~';
  /** ¿Hay muro en este punto? */
  C.solid = (x, z) => {
    const t = C.at(x, z);
    if (t === '#') return true;
    if (!SOLID.includes(t)) return false;
    const u = (((x + W / 2) % 1) + 1) % 1;
    const v = (((z + D / 2) % 1) + 1) % 1;
    return t === 'a' ? u + v < 1 : t === 'b' ? v < u : t === 'c' ? u < v : u + v > 1;
  };
  // Aristas entre muro y espacio libre, fundidas en tramos largos.
  const open = (c, r) => tile(c, r) !== '#';
  for (let r = 0; r <= D; r++) {
    let from = null;
    for (let c = 0; c <= W; c++) {
      const edge = c < W && (tile(c, r - 1) === '#') !== (tile(c, r) === '#') && (open(c, r) || open(c, r - 1));
      if (edge && from == null) from = c;
      if (!edge && from != null) {
        C.segs.push([from - W / 2, r - D / 2, c - W / 2, r - D / 2]);
        from = null;
      }
    }
  }
  for (let c = 0; c <= W; c++) {
    let from = null;
    for (let r = 0; r <= D; r++) {
      const edge = r < D && (tile(c - 1, r) === '#') !== (tile(c, r) === '#');
      if (edge && from == null) from = r;
      if (!edge && from != null) {
        C.segs.push([c - W / 2, from - D / 2, c - W / 2, r - D / 2]);
        from = null;
      }
    }
  }
  for (let r = 0; r < D; r++) {
    if (map[r].length !== W) throw new Error(`${def.name}: fila ${r} mide ${map[r].length}`);
    for (let c = 0; c < W; c++) {
      const t = map[r][c];
      const x = c - W / 2;
      const z = r - D / 2;
      if (t === 'a' || t === 'd') C.segs.push([x + 1, z, x, z + 1]);
      else if (t === 'b' || t === 'c') C.segs.push([x, z, x + 1, z + 1]);
      else if (t === 'S') C.start = at(c, r);
      else if (t === 'H') C.hole0 = at(c, r);
    }
  }
  C.spinners = (def.spinners || []).map((s) => ({ ...s, ...at(...s.at) }));
  C.bumpers = (def.bumpers || []).map((b) => ({ ...at(...b), r: 0.8 }));
  C.geysers = (def.geysers || []).map((s) => ({ off: 0, ...s, ...at(...s.at) }));
  C.movers = (def.movers || []).map((m) => ({ ...m, a: at(...m.a), b: at(...m.b) }));
  const o = def.orbit && { ...def.orbit, ...at(...def.orbit.c) };
  C.hole = (t) => {
    if (!o) return { ...C.hole0, vx: 0, vz: 0 };
    const w = (Math.PI * 2) / o.T;
    const a = w * t;
    return { x: o.x + Math.cos(a) * o.rx, z: o.z + Math.sin(a) * o.rz, vx: -Math.sin(a) * o.rx * w, vz: Math.cos(a) * o.rz * w };
  };
  C.mover = (m, t) => {
    const w = (Math.PI * 2) / m.T;
    const u = 0.5 - 0.5 * Math.cos(w * t);
    const du = 0.5 * w * Math.sin(w * t);
    const dx = m.b.x - m.a.x;
    const dz = m.b.z - m.a.z;
    return { x: m.a.x + dx * u, z: m.a.z + dz * u, vx: dx * du, vz: dz * du };
  };
  C.erupting = (s, t) => (t + s.off) % s.T < 0.55;
  if (!o) C.field = field(C);
  return C;
}

/** Metros que faltan hasta el hoyo desde cada casilla (para los bots). */
function field(C) {
  const f = new Float32Array(W * D).fill(1e3);
  const c0 = Math.floor(C.hole0.x + W / 2);
  const r0 = Math.floor(C.hole0.z + D / 2);
  f[r0 * W + c0] = 0;
  const free = (c, r) => !SOLID.includes(C.tile(c, r)) && !C.hazard(C.tile(c, r));
  const q = [[c0, r0]];
  while (q.length) {
    const [c, r] = q.shift();
    for (let dc = -1; dc <= 1; dc++) {
      for (let dr = -1; dr <= 1; dr++) {
        if ((!dc && !dr) || !free(c + dc, r + dr) || !free(c + dc, r) || !free(c, r + dr)) continue;
        const v = f[r * W + c] + Math.hypot(dc, dr) * (C.tile(c + dc, r + dr) === 's' ? 2.5 : 1);
        const i = (r + dr) * W + c + dc;
        if (v < f[i] - 1e-3) {
          f[i] = v;
          q.push([c + dc, r + dr]);
        }
      }
    }
  }
  return f;
}

export const fieldAt = (C, x, z) => C.field[Math.floor(z + D / 2) * W + Math.floor(x + W / 2)] ?? 1e3;

const BELT = { '>': [1, 0], '<': [-1, 0], '^': [0, -1], v: [0, 1] };
const none = () => {};

/**
 * Un paso de una bola sola. La usan el juego y los bots (para imaginar tiros).
 * Devuelve 'hoyo', 'agua' o nada. `fx(tipo, fuerza)` avisa de choques.
 */
export function stepBall(b, C, t, dt, fx = none) {
  const v = Math.hypot(b.vx, b.vz);
  const tile = C.at(b.x, b.z);
  if (b.y > 0 || b.vy > 0) {
    b.vy -= G * dt;
    b.y += b.vy * dt;
    if (b.vy < 0 && b.y < WALL_H && C.solid(b.x, b.z)) {
      b.y = WALL_H; // rebota encima del muro
      b.vy = 4.5;
      fx('muro', 6);
    } else if (b.y <= 0) {
      b.y = 0;
      if (C.hazard(tile)) return 'agua';
      if (b.vy < -4 && tile !== 's') {
        b.vy *= -0.3;
        fx('bote', 4);
      } else b.vy = 0;
    }
  } else {
    if (C.hazard(tile)) return 'agua';
    let dec = 3.2 + 0.6 * v;
    if (tile === 's') {
      if (!b.dug) dec = 16 + v * 2.2;
      b.inSand = true;
    } else {
      b.inSand = false;
      b.dug = false;
    }
    const belt = BELT[tile];
    if (belt) {
      b.vx += belt[0] * 42 * dt;
      b.vz += belt[1] * 42 * dt;
      dec = Math.max(0, v - 15) * 4;
      fx('cinta', 0);
    }
    if (tile === 'r') {
      if (b.vx > 6) {
        b.vy = 6.2 + b.vx * 0.17;
        b.y = 0.05;
        fx('rampa', b.vx);
      } else b.vx -= 14 * dt; // sin fuerza, se vuelve para atrás
    }
    const n = Math.max(0, v - dec * dt);
    if (v > 0 && !belt) {
      b.vx *= n / v;
      b.vz *= n / v;
    }
    for (const g of C.geysers) {
      if (!C.erupting(g, t) || Math.hypot(b.x - g.x, b.z - g.z) > 1.15) continue;
      b.vy = 9;
      b.y = 0.05;
      if (v < 4) b.vx = 7;
      fx('geiser', 9);
    }
  }
  b.x += b.vx * dt;
  b.z += b.vz * dt;

  if (b.y < WALL_H - 0.05) {
    for (const [x0, z0, x1, z1] of C.segs) {
      const n = near(b, x0, z0, x1, z1);
      if (n.d < R) bounce(b, n, R - n.d, 0, 0, 0.82, 'muro', fx);
    }
  }
  if (b.y < 1.2) {
    for (const s of C.spinners) {
      if (Math.hypot(b.x - s.x, b.z - s.z) > s.len + 1) continue;
      for (const k of [0, Math.PI / 2]) {
        const a = s.w * t + k;
        const cx = Math.cos(a) * s.len;
        const cz = Math.sin(a) * s.len;
        const n = near(b, s.x - cx, s.z - cz, s.x + cx, s.z + cz);
        if (n.d < R + 0.2) bounce(b, n, R + 0.2 - n.d, -s.w * (n.cz - s.z), s.w * (n.cx - s.x), 0.9, 'aspa', fx);
      }
    }
    for (const m of C.movers) {
      const p = C.mover(m, t);
      const d = Math.hypot(b.x - p.x, b.z - p.z) || 0.01;
      if (d < R + m.r) bounce(b, { nx: (b.x - p.x) / d, nz: (b.z - p.z) / d }, R + m.r - d, p.vx, p.vz, 1, m.kind, fx);
    }
    for (const p of C.bumpers) {
      const d = Math.hypot(b.x - p.x, b.z - p.z) || 0.01;
      if (d >= R + p.r) continue;
      const nx = (b.x - p.x) / d;
      const nz = (b.z - p.z) / d;
      b.x = p.x + nx * (R + p.r);
      b.z = p.z + nz * (R + p.r);
      const vn = b.vx * nx + b.vz * nz;
      const out = Math.max(12, -vn * 1.1);
      b.vx += (out - vn) * nx;
      b.vz += (out - vn) * nz;
      p.hit = t;
      fx('piña', out);
    }
  }
  if (b.y < 0.35) {
    const h = C.hole(t);
    const dx = h.x - b.x;
    const dz = h.z - b.z;
    const d = Math.hypot(dx, dz);
    const rel = Math.hypot(b.vx - h.vx, b.vz - h.vz);
    if (d < HOLE_R && rel < 14.5) return 'hoyo';
    if (d < 1.3 && rel < 7) {
      // El borde del hoyo tira un poco: con prisas se agradece.
      b.vx += (dx / d) * 16 * dt;
      b.vz += (dz / d) * 16 * dt;
    }
  }
  return null;
}

function near(b, x0, z0, x1, z1) {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const u = Math.max(0, Math.min(1, ((b.x - x0) * dx + (b.z - z0) * dz) / (dx * dx + dz * dz)));
  const cx = x0 + dx * u;
  const cz = z0 + dz * u;
  const d = Math.hypot(b.x - cx, b.z - cz) || 1e-4;
  return { d, cx, cz, nx: (b.x - cx) / d, nz: (b.z - cz) / d };
}

function bounce(b, n, push, wx, wz, e, kind, fx) {
  b.x += n.nx * push;
  b.z += n.nz * push;
  const rel = (b.vx - wx) * n.nx + (b.vz - wz) * n.nz;
  if (rel >= 0) return;
  b.vx -= (1 + e) * rel * n.nx;
  b.vz -= (1 + e) * rel * n.nz;
  fx(kind, -rel);
}

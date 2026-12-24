// Generador de la calle: tramos (curvas suaves, cuestas), fachadas y la
// ristra de obstáculos. Todo sale de una semilla, así que todos los jugadores
// corren exactamente la misma bajada.
export const SEG = 4; // metros por tramo
export const ROAD_HALF = 7; // medio ancho de calzada (4 carriles de 3,5 m)
export const CURB = 0.7; // bordillo rojo y blanco
export const WALL = 10.2; // fachadas (calzada + acera)
export const TRACK_LEN = 2600; // línea de meta
export const LANES = [-5.25, -1.75, 1.75, 5.25];

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FACADES = ['#f4efe6', '#f7e7c4', '#e9b384', '#d97a5b', '#f2d16b', '#9fc5e8', '#f6f1e9', '#c9e4c5', '#e6a3a3'];
const DOORS = ['#2e7d32', '#1565c0', '#6d4c41', '#c62828', '#00838f'];

/** Datos estáticos de la calle. */
export function buildTrack(seed) {
  const rng = mulberry32(seed);
  const r = (a, b) => a + rng() * (b - a);
  const n = Math.ceil((TRACK_LEN + 700) / SEG);
  const segs = [];

  // Curvas: secciones suaves que entran y salen poco a poco.
  const curve = new Float32Array(n);
  let i = 35;
  while (i < n) {
    const len = Math.floor(r(25, 55));
    const straight = rng() < 0.45;
    const c = straight ? 0 : (rng() < 0.5 ? -1 : 1) * r(0.5, 1.6);
    for (let k = 0; k < len && i + k < n; k++) {
      const t = k / len;
      const ease = t < 0.25 ? t / 0.25 : t > 0.75 ? (1 - t) / 0.25 : 1;
      curve[i + k] = c * ease;
    }
    i += len;
  }

  // Fachadas: bloques de 3–7 tramos con su color, altura y puertas.
  const sides = [[], []];
  for (const side of [0, 1]) {
    let k = 0;
    while (k < n) {
      const len = Math.floor(r(3, 8));
      const b = { color: FACADES[Math.floor(rng() * FACADES.length)], h: r(8, 15), door: DOORS[Math.floor(rng() * DOORS.length)], floors: rng() < 0.3 ? 3 : 2 };
      for (let q = 0; q < len && k + q < n; q++) sides[side][k + q] = { ...b, first: q === 0, door: q === Math.floor(len / 2) ? b.door : null };
      k += len;
    }
  }

  for (let s = 0; s < n; s++) {
    const z = s * SEG;
    segs.push({
      i: s,
      z,
      curve: curve[s],
      y: hill(z),
      y2: hill(z + SEG),
      left: sides[0][s],
      right: sides[1][s],
    });
  }

  // Decoración: farolas y banderines de fiesta.
  const decor = [];
  for (let z = 30; z < TRACK_LEN + 600; z += 28) {
    decor.push({ kind: 'lamp', x: -WALL + 0.6, z });
    decor.push({ kind: 'lamp', x: WALL - 0.6, z: z + 14 });
  }
  for (let z = 60; z < TRACK_LEN + 600; z += 52) decor.push({ kind: 'bunting', x: 0, z, hue: Math.floor(rng() * 5) });
  decor.push({ kind: 'banner', x: 0, z: 14, text: 'SALIDA', color: '#2ed573' });
  decor.push({ kind: 'banner', x: 0, z: TRACK_LEN - 1000, text: 'QUEDAN 1000 m', color: '#3e8bff' });
  decor.push({ kind: 'banner', x: 0, z: TRACK_LEN - 400, text: '¡RECTA FINAL!', color: '#ff7a45' });
  decor.push({ kind: 'banner', x: 0, z: TRACK_LEN, text: 'META', color: '#ffc312', finish: true });

  return { segs, decor, obstacles: buildObstacles(rng) };
}

/** Cuesta abajo con ondulaciones. */
export function hill(z) {
  return -0.045 * z + 4.5 * Math.sin(z / 150) + 2.2 * Math.sin(z / 61 + 1.3);
}

// ------------------------------------------------------------- obstáculos
// kind, x, z, hw (medio ancho), hd (media profundidad), h (alto), break (rompible)
const K = {
  crate: { hw: 0.75, hd: 0.6, h: 1.1, breakable: true },
  cone: { hw: 0.35, hd: 0.35, h: 0.9, breakable: true, soft: true },
  barrier: { hd: 0.3, h: 1.25, breakable: false },
  van: { hw: 1.25, hd: 2.8, h: 2.7, breakable: false },
  barrel: { hw: 0.55, hd: 0.55, h: 1.1, breakable: false },
  cart: { hw: 0.65, hd: 0.8, h: 1.3, breakable: true },
  ramp: { hw: 1.7, hd: 1.4, h: 0.8, ramp: true },
  box: { hw: 0.6, hd: 0.6, h: 1.6, pickup: true },
};

function ob(kind, x, z, extra = {}) {
  return { kind, x, z, ...K[kind], ...extra, alive: true };
}

function buildObstacles(rng) {
  const r = (a, b) => a + rng() * (b - a);
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  const out = [];
  let z = 130;
  let nextItems = 200;
  while (z < TRACK_LEN - 60) {
    const p = z / TRACK_LEN; // 0 → 1: cada vez más difícil
    if (z >= nextItems) {
      for (const x of LANES) out.push(ob('box', x, z));
      nextItems = z + r(190, 260);
      z += 26;
      continue;
    }
    const table = [
      ['crate', 3],
      ['crates2', 2 + p * 2],
      ['cones', 2],
      ['van', 1.5 + p],
      ['barrier', p > 0.12 ? 1.5 + p * 2 : 0],
      ['barrel', p > 0.15 ? 1.6 + p * 2 : 0],
      ['cart', p > 0.2 ? 1.4 + p : 0],
      ['ramp', p > 0.08 ? 2.2 : 0],
      ['alley', p > 0.4 ? 1 + p * 1.5 : 0],
      ['field', p > 0.5 ? 1 + p * 2 : 0],
    ];
    const total = table.reduce((s, [, w]) => s + w, 0);
    let roll = rng() * total;
    let kind = 'crate';
    for (const [k, w] of table) {
      roll -= w;
      if (roll <= 0) {
        kind = k;
        break;
      }
    }
    let used = 10;
    switch (kind) {
      case 'crate':
        out.push(ob('crate', r(-5.6, 5.6), z));
        break;
      case 'crates2': {
        const a = r(-5.6, 5.6);
        let b = r(-5.6, 5.6);
        if (Math.abs(a - b) < 3.2) b = a > 0 ? a - r(3.5, 6) : a + r(3.5, 6);
        out.push(ob('crate', a, z), ob('crate', b, z + r(0, 6)));
        break;
      }
      case 'cones': {
        const start = rng() < 0.5 ? -1 : 1;
        for (let k = 0; k < 5; k++) out.push(ob('cone', start * (k % 2 ? -2.5 : 2.5) + r(-1, 1), z + k * 7));
        used = 35;
        break;
      }
      case 'van':
        out.push(ob('van', pick([-4.6, 4.6, r(-3, 3)]), z + 3));
        used = 14;
        break;
      case 'barrier': {
        const gap = 4.4 - p * 1.1;
        const gx = r(-ROAD_HALF + gap / 2 + 0.5, ROAD_HALF - gap / 2 - 0.5);
        const l0 = -WALL;
        const l1 = gx - gap / 2;
        const r0 = gx + gap / 2;
        const r1 = WALL;
        out.push(ob('barrier', (l0 + l1) / 2, z, { hw: (l1 - l0) / 2 }), ob('barrier', (r0 + r1) / 2, z, { hw: (r1 - r0) / 2 }));
        break;
      }
      case 'barrel':
        out.push(ob('barrel', 0, z, { amp: r(4, 6), freq: r(1.1, 1.9), phase: r(0, Math.PI * 2) }));
        break;
      case 'cart':
        out.push(ob('cart', pick(LANES), z + 60, { speed: r(9, 14) }));
        used = 12;
        break;
      case 'ramp': {
        const x = r(-4, 4);
        out.push(ob('ramp', x, z));
        // Fila de cajas justo detrás: se salta por encima o se esquiva.
        const fz = z + 13;
        for (const lx of LANES) if (Math.abs(lx - x) > 2.2 || rng() < 0.7) out.push(ob('crate', lx + r(-0.4, 0.4), fz));
        used = 24;
        break;
      }
      case 'alley': {
        // Dos furgonetas con un pasillo estrecho en medio.
        const gx = r(-3, 3);
        out.push(ob('van', gx - 3.1, z + 3), ob('van', gx + 3.1, z + 3));
        if (rng() < 0.5) out.push(ob('cone', gx, z + 18));
        used = 22;
        break;
      }
      case 'field':
        for (let k = 0; k < 6; k++) out.push(ob(rng() < 0.7 ? 'crate' : 'cone', r(-5.8, 5.8), z + k * r(5, 8)));
        used = 40;
        break;
    }
    z += used + r(22, 40) * (1.25 - p * 0.55);
  }
  return out.sort((a, b) => a.z - b.z);
}

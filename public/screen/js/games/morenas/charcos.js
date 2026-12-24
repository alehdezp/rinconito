// Los tres charcos: forma, piedras y agujeros. Sin three.js, para poder simular
// partidas en Node. x = derecha, z = hacia la cámara, el centro del agua en (0, 0).
import { clamp } from '../common.js';

const TAU = Math.PI * 2;
export const WATER = 0.62; // altura del agua (por la rodilla)
const SQ = 2.5; // 2 = elipse; más = esquinas llenas

// waves: ondas del borde [vueltas, cuánto, desfase]. holes: en el borde (rim, en
// grados: -90 = fondo) o en una piedra (rock). `big` es la cueva de la grande.
export const PLACES = [
  {
    id: 'caleton',
    name: 'El Caletón',
    where: 'Garachico, Tenerife',
    tip: 'Espera a que saque la cabeza',
    music: 'bolas',
    rx: 12.6,
    rz: 6.3,
    waves: [[3, 0.05, 0.6], [5, 0.035, 2], [9, 0.02, 1]],
    rocks: [{ x: -4.6, z: -0.6, r: 1.35 }, { x: 4.2, z: 0.9, r: 1.2 }],
    holes: [{ rim: -90, big: true }, { rim: -138 }, { rim: -46 }, { rim: 176 }, { rim: 4 }, { rock: 0, a: 70 }, { rock: 0, a: 205 }, { rock: 1, a: 110 }, { rock: 1, a: -30 }],
    wave: [1, 0],
  },
  {
    id: 'azul',
    name: 'Charco Azul',
    where: 'San Andrés y Sauces, La Palma',
    tip: 'Si se le escapa a otra, ¡es de quien la pille!',
    music: 'lava',
    rx: 12.8,
    rz: 6.2,
    waves: [[2, 0.03, 1.2], [4, 0.05, 0.3], [7, 0.025, 2.4]],
    rocks: [{ x: 0.2, z: -0.3, r: 1.6 }, { x: -7, z: 1.6, r: 1 }, { x: 7.3, z: -1.4, r: 1.05 }],
    holes: [{ rim: -60, big: true }, { rim: -122 }, { rim: -92 }, { rim: 178 }, { rim: 6 }, { rock: 0, a: 45 }, { rock: 0, a: 160 }, { rock: 1, a: 60 }, { rock: 2, a: 120 }],
    wave: [-1, 0],
  },
  {
    id: 'charcones',
    name: 'Los Charcones',
    where: 'Playa Blanca, Lanzarote',
    tip: 'Hoy hay mar de fondo… ¡y dos de las grandes!',
    music: 'race',
    rx: 13,
    rz: 6.4,
    waves: [[3, 0.045, 2.6], [6, 0.04, 0.8], [11, 0.018, 0]],
    rocks: [{ x: -2.8, z: 1.3, r: 1.15 }, { x: 3.4, z: -1.2, r: 1.45 }, { x: -8.4, z: -1.2, r: 1.05 }],
    holes: [{ rim: -112, big: true }, { rim: -76, big: true }, { rim: -148 }, { rim: -34 }, { rim: 2 }, { rock: 0, a: 80 }, { rock: 1, a: 70 }, { rock: 1, a: 190 }, { rock: 2, a: 40 }],
    wave: [0, 1],
  },
];

/** Distancia del centro al borde en la dirección `a`. */
export function rim(pl, a) {
  const k = (Math.abs(Math.cos(a) / pl.rx) ** SQ + Math.abs(Math.sin(a) / pl.rz) ** SQ) ** (-1 / SQ);
  let w = 1;
  for (const [n, amp, ph] of pl.waves) w += amp * Math.sin(a * n + ph);
  return k * w;
}

/** Metros hasta el borde (negativo fuera del charco), sin contar las piedras. */
export const inner = (pl, x, z) => rim(pl, Math.atan2(z, x)) - Math.hypot(x, z);

/** Metros de agua libre alrededor de un punto. */
export function room(pl, x, z) {
  let d = inner(pl, x, z);
  for (const q of pl.rocks) d = Math.min(d, Math.hypot(x - q.x, z - q.z) - q.r);
  return d;
}

/** Deja `o` dentro del agua, a `r` de bordes y piedras. */
export function keep(pl, o, r) {
  for (const q of pl.rocks) {
    const [dx, dz] = [o.x - q.x, o.z - q.z];
    const d = Math.hypot(dx, dz) || 0.01;
    if (d < q.r + r) {
      o.x = q.x + (dx / d) * (q.r + r);
      o.z = q.z + (dz / d) * (q.r + r);
    }
  }
  const d = Math.hypot(o.x, o.z);
  const max = rim(pl, Math.atan2(o.z, o.x)) - r;
  if (d > max) {
    o.x *= max / d;
    o.z *= max / d;
  }
}

/** Hacia dónde ir para llegar a `b` rodeando la primera piedra que estorbe. */
export function steer(pl, a, b, r) {
  const [dx, dz] = [b.x - a.x, b.z - a.z];
  const len = Math.hypot(dx, dz) || 0.01;
  let hit = null;
  for (const q of pl.rocks) {
    const along = ((q.x - a.x) * dx + (q.z - a.z) * dz) / len;
    if (along < 0 || along > len || (hit && along > hit.along)) continue;
    const off = ((q.x - a.x) * dz - (q.z - a.z) * dx) / len;
    if (Math.abs(off) < q.r + r) hit = { q, along, off };
  }
  if (!hit) return b;
  const side = hit.off > 0 ? -1 : 1;
  const k = hit.q.r + r + 0.3;
  return { x: hit.q.x + (dz / len) * side * k, z: hit.q.z - (dx / len) * side * k };
}

/** Agujeros ya colocados: { x, z, dx, dz, big }, con (dx, dz) mirando al agua. */
export function holesOf(pl) {
  return pl.holes.map((h, i) => {
    if (h.rock != null) {
      const q = pl.rocks[h.rock];
      const a = (h.a / 360) * TAU;
      return { i, big: false, rock: true, x: q.x + Math.cos(a) * q.r, z: q.z + Math.sin(a) * q.r, dx: Math.cos(a), dz: Math.sin(a) };
    }
    const a = (h.rim / 360) * TAU;
    const p = (k) => [Math.cos(k) * rim(pl, k), Math.sin(k) * rim(pl, k)];
    const [x, z] = p(a);
    const [[x0, z0], [x1, z1]] = [p(a - 0.05), p(a + 0.05)];
    const len = Math.hypot(x1 - x0, z1 - z0);
    let [dx, dz] = [-(z1 - z0) / len, (x1 - x0) / len];
    if (dx * x + dz * z > 0) [dx, dz] = [-dx, -dz];
    return { i, big: !!h.big, rock: false, x, z, dx, dz };
  });
}

/** Balde de cada una, en la repisa de delante. */
export const bucketAt = (pl, i, n) => {
  const x = (i - (n - 1) / 2) * (n > 2 ? 5.2 : 6);
  return { x, z: frontZ(pl, x) + 1.05 };
};
/** Borde del charco del lado de la cámara para una x dada. */
export function frontZ(pl, x) {
  let z = pl.rz * 1.2;
  while (z > 0 && inner(pl, x, z) < 0) z -= 0.05;
  return z;
}
export const hash = (x, z) => {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
export function noise(x, z) {
  const [i, j] = [Math.floor(x), Math.floor(z)];
  const [u, v] = [x - i, z - j].map((q) => q * q * (3 - 2 * q));
  const m = (a, b, t) => a + (b - a) * t;
  return m(m(hash(i, j), hash(i + 1, j), u), m(hash(i, j + 1), hash(i + 1, j + 1), u), v);
}
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

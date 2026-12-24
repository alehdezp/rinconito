// El camino de la romería: del monte a la plaza. Todo se juega en coordenadas
// de camino (s = metros recorridos, x = a la derecha) y `at()` lo pasa a 3D.
import { KINDS } from './looks.js';

export const L = 720; // meta
export const TAIL = 90; // la plaza
export const DS = 2;
const D = Math.PI / 180;
export const ZONES = [
  { id: 'monte', name: 'EL MONTE', from: -40, to: 230 },
  { id: 'campo', name: 'LAS MEDIANÍAS', from: 230, to: 480 },
  { id: 'pueblo', name: 'EL PUEBLO', from: 480, to: L + TAIL },
];
/** Dónde espera cada pella y dónde está la báscula. */
export const SCALE_S = L + 34;

const TURNS = [[40, 130, 34], [150, 235, -42], [262, 345, -30], [365, 450, 46], [492, 560, -28], [585, 660, 20]];
const STEEPS = [[188, 232], [432, 482]];
const FORKS = [
  { from: 92, to: 170, lane: 4.6, isle: 'pinos' },
  { from: 300, to: 385, lane: 5.2, isle: 'molino' },
  { from: 555, to: 640, lane: 6.2, isle: 'casas' },
];
const smooth = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const WIDE = 9.6; // medio ancho en los desvíos
export const HALF_W = 7.4;

export const steep = (s) => STEEPS.some(([a, b]) => s > a && s < b);
const slopeAt = (s) => {
  let k = 0.075;
  for (const [a, b] of STEEPS) k += 0.15 * smooth(a - 8, a + 8, s) * smooth(b + 8, b - 8, s);
  return -k * smooth(L + 2, L - 24, s) * smooth(-14, 6, s);
};

export class Course {
  constructor() {
    this.forks = FORKS.map((f) => ({ ...f, side: Math.random() < 0.5 ? -1 : 1 })); // lado de la estrecha
    const flip = Math.random() < 0.5 ? -1 : 1;
    this.samples = [];
    let [x, y, z, yaw] = [0, 0, 40, 0];
    for (let s = -40; s <= L + TAIL + 20; s += DS) {
      const slope = slopeAt(s);
      this.samples.push({ x, y, z, yaw, slope });
      let turn = 0;
      for (const [a, b, deg] of TURNS) if (s >= a && s < b) turn += ((deg * D * (1 - Math.cos(((s - a) / (b - a)) * Math.PI * 2))) / (b - a)) * DS;
      yaw += turn * flip;
      x += Math.sin(yaw) * DS;
      z -= Math.cos(yaw) * DS;
      y += slope * DS;
    }
    this.layout();
  }

  /** Punto en 3D, con el rumbo (yaw) y la pendiente. `out` evita crear basura. */
  at(s, x = 0, up = 0, out = {}) {
    const n = this.samples;
    const f = Math.max(0, Math.min(n.length - 1.001, (s + 40) / DS));
    const i = Math.floor(f);
    const u = f - i;
    const [a, b] = [n[i], n[i + 1]];
    const yaw = a.yaw + (b.yaw - a.yaw) * u;
    out.yaw = yaw;
    out.slope = a.slope + (b.slope - a.slope) * u;
    out.x = a.x + (b.x - a.x) * u + Math.cos(yaw) * x;
    out.y = a.y + (b.y - a.y) * u + up;
    out.z = a.z + (b.z - a.z) * u + Math.sin(yaw) * x;
    return out;
  }

  slope(s) {
    return slopeAt(s);
  }

  zone(s) {
    return ZONES.find((z) => s < z.to) || ZONES.at(-1);
  }

  half(s) {
    let w = HALF_W;
    for (const f of this.forks) w += (WIDE - HALF_W) * smooth(f.from - 16, f.from, s) * smooth(f.to + 16, f.to, s);
    return w + 8 * smooth(L - 4, L + 14, s);
  }

  fork(s) {
    return this.forks.find((f) => s > f.from && s < f.to);
  }

  /** La isla que separa los dos ramales: [izquierda, derecha] o null. En punta por los lados. */
  isle(s) {
    const f = this.fork(s);
    if (!f) return null;
    const k = Math.sqrt(smooth(f.from, f.from + 9, s) * smooth(f.to, f.to - 9, s));
    const mid = f.side * (WIDE - f.lane - 1.7);
    return [mid - 1.7 * k, mid + 1.7 * k];
  }

  /** Por dónde se puede ir a la altura s estando en x: [mínimo, máximo]. */
  lane(s, x) {
    const w = this.half(s);
    const i = this.isle(s);
    if (!i) return [-w, w];
    return x < (i[0] + i[1]) / 2 ? [-w, i[0]] : [i[1], w];
  }

  // ------------------------------------------------------------------ reparto
  layout() {
    this.gofio = [];
    this.items = [];
    this.walls = []; // { s, x, hw, hl, kind }
    this.pools = []; // { s, x, r }
    const rnd = (a, b) => a + Math.random() * (b - a);
    const dot = (s, x) => {
      const [a, b] = this.lane(s, x);
      this.gofio.push({ s, x: Math.max(a + 0.7, Math.min(b - 0.7, x)), back: 0, by: 0 });
    };
    const put = (kind, s, x, more) => {
      const [a, b] = this.lane(s, x);
      const m = KINDS[kind].hw + 0.6;
      this.items.push({ kind, s, x: Math.max(a + m, Math.min(b - m, x)), back: 0, by: 0, ph: rnd(0, 6), id: this.items.length, ...more });
    };
    const wall = (s, x, hw = 1.5, kind = 'muro') => this.walls.push({ s, x, hw, hl: kind === 'banco' ? 0.5 : 0.45, kind });
    const pool = (s, x, r) => this.pools.push({ s, x, r });
    // Los ingredientes salen por turnos: así siempre hay de lo que pide la receta.
    let bag = [];
    const food = () => {
      if (!bag.length) bag = ['almendra', 'pasa', 'miel', 'almendra', 'platano', 'pasa', 'queso', 'miel'].sort(() => Math.random() - 0.5);
      return bag.pop();
    };
    // Cosas grandes según por dónde se vaya: las primeras aún no caben, y se avisa.
    const thing = (s) => {
      const u = s / L;
      const list = u < 0.3 ? ['botella', 'botella', 'timple'] : u < 0.48 ? ['botella', 'timple', 'silla', 'barril'] : u < 0.66 ? ['silla', 'barril', 'cabra', 'cabra'] : u < 0.82 ? ['cabra', 'cabra', 'turista', 'burro'] : ['turista', 'burro', 'burro', 'carreta'];
      return list[Math.floor(Math.random() * list.length)];
    };
    const PATTERNS = {
      serpiente(s0) {
        const w = rnd(3, 5) * (Math.random() < 0.5 ? -1 : 1);
        for (let d = 0; d < 34; d += 1.15) dot(s0 + d, Math.sin((d / 34) * Math.PI * 2) * w);
        put(food(), s0 + 8.5, w * 1.1);
        put(food(), s0 + 25.5, -w * 1.1);
        put(thing(s0), s0 + 17, w * 1.1);
        return 34;
      },
      slalom(s0) {
        const k = Math.random() < 0.5 ? -1 : 1;
        for (let i = 0; i < 3; i++) {
          const x = k * (i % 2 ? -1 : 1) * 3.4;
          wall(s0 + 6 + i * 13, x, 2.1);
          put(food(), s0 + 6 + i * 13, -x * rnd(0.5, 1.2));
          for (let d = 0; d < 11; d += 1.15) dot(s0 + 1 + i * 13 + d, -x * 0.9 + Math.sin(d * 0.6) * 0.5);
        }
        return 42;
      },
      charcos(s0) {
        const k = Math.random() < 0.5 ? -1 : 1;
        pool(s0 + 8, k * 2.6, 2.6);
        pool(s0 + 22, -k * 2.8, 2.9);
        put('miel', s0 + 8, k * 5.8);
        put(food(), s0 + 22, k * 2.6);
        put(thing(s0), s0 + 16, k * 4.6);
        for (let d = 0; d < 30; d += 1.15) dot(s0 + d, d < 15 ? -k * 3.2 : k * 3.2 * Math.min(1, (d - 15) / 5));
        return 32;
      },
      reguero(s0) {
        const x = rnd(-3, 3);
        for (let d = 0; d < 24; d += 1.05) for (const o of [-1.5, 0, 1.5]) dot(s0 + d + Math.abs(o) * 0.35, x + o + Math.sin(d * 0.25) * 1.5);
        put(food(), s0 + 12, x + (x > 0 ? -5 : 5));
        return 27;
      },
      feria(s0) {
        const k = Math.random() < 0.5 ? -1 : 1;
        put(thing(s0), s0 + 5, k * 3.8);
        put(thing(s0), s0 + 14, -k * 3.4);
        put(thing(s0), s0 + 23, k * 1.8);
        put(food(), s0 + 9, k * 0.4);
        put(food(), s0 + 19, -k * 5.4);
        wall(s0 + 14, k * 5, 1.2, 'banco');
        for (let d = 0; d < 28; d += 1.15) dot(s0 + d, -k * 0.6 + Math.sin(d * 0.35) * 2.2);
        return 31;
      },
    };
    const order = ['reguero', 'serpiente', 'charcos', 'slalom', 'feria'];
    let n = 0;
    let s = 18;
    while (s < L - 34) {
      const f = this.forks.find((q) => s > q.from - 34 && s < q.to);
      if (f) {
        // Hasta la bifurcación, un reguero que se abre en dos.
        for (let d = s; d < f.from; d += 1.15) for (const k of [-1, 1]) dot(d, k * 5 * smooth(s, f.from, d));
        this.fillFork(f, { dot, put, wall, pool, food, thing, rnd });
        s = f.to + 8;
        continue;
      }
      s += PATTERNS[order[n++ % order.length]](s) + 5;
    }
    // Última recta: lluvia de gofio hasta la meta.
    for (let d = L - 30; d < L - 4; d += 1.2) for (const o of [-4.5, 0, 4.5]) dot(d, o);
    this.gofio.sort((a, b) => a.s - b.s);
    this.items.sort((a, b) => a.s - b.s);
  }

  /** Ancha: fácil y con poco. Estrecha: el doble de gofio e ingredientes, pero sin sitio. */
  fillFork(f, { dot, put, wall, pool, food, thing }) {
    const tight = f.side * (WIDE - f.lane / 2);
    const isleIn = f.side * (WIDE - f.lane - 3.4);
    const wide = (isleIn - f.side * WIDE) / 2;
    const len = f.to - f.from;
    for (let d = 4; d < len - 3; d += 1.05) {
      for (const o of [-0.75, 0.75]) dot(f.from + d, tight + o);
      if (d % 2.1 < 1.05) dot(f.from + d, wide + Math.sin(d * 0.13) * 3);
    }
    for (let i = 0; i < 5; i++) put(i === 2 ? 'miel' : food(), f.from + 12 + (i * (len - 22)) / 4, tight + (i % 2 ? 0.9 : -0.9));
    put(thing(f.from + len / 2), f.from + len * 0.66, tight);
    // En la estrecha, bancos pegados a la pared: hay que arrimarse al otro lado.
    for (const [k, side] of [[0.36, 1], [0.84, -1]]) wall(f.from + len * k, tight + side * (f.lane / 2 - 0.55), 0.55, 'banco');
    put(food(), f.from + len * 0.3, wide - 3);
    put(food(), f.from + len * 0.75, wide + 3);
    put(thing(f.from + len / 2), f.from + len * 0.5, wide + f.side * 3.4);
    pool(f.from + len * 0.55, wide - f.side * 2.6, 2.3);
  }
}

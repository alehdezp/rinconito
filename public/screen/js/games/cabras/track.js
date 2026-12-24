// Camino de cabras: una cinta que vuela sobre el mar de nubes.
// Los corredores viven en coordenadas de pista (s = metros recorridos, x = a la
// derecha, y = altura sobre el suelo). `at()` las pasa a 3D. Como cada punto
// tiene su propio "arriba", los loopings y tirabuzones salen gratis.
export const HALF = 8; // medio ancho
export const DS = 2; // metros entre muestras
const D = Math.PI / 180;

// Tramos: len (m), turn (° a la derecha), climb (° de cuesta en el centro),
// loop / twist (vueltas completas) y shift (desvío lateral para no chocar consigo mismo).
const SECTIONS = [
  { len: 170 },
  { len: 150, turn: 55, climb: 7 },
  { len: 130, turn: -70, climb: -9 },
  { len: 70 },
  { len: 150, loop: 1, shift: 26 },
  { len: 90 },
  { len: 170, turn: -85, climb: 10 },
  { len: 150, turn: 80, climb: -12 },
  { len: 90, climb: 12 },
  { len: 170, twist: 1 },
  { len: 160, turn: 95, climb: -8 },
  { len: 130, turn: -60, climb: 9 },
  { len: 90 },
  { len: 150, loop: 1, shift: -26 },
  { len: 90 },
  { len: 160, turn: -75, climb: -10 },
  { len: 150, turn: 90, climb: 11 },
  { len: 170, twist: -1 },
  { len: 260 },
  { len: 260 }, // después de la meta
];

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

const ease = (u) => u - Math.sin(u * Math.PI * 2) / (Math.PI * 2); // 0→1, arranca y acaba suave

export function buildTrack(seed) {
  const rng = mulberry32(seed);
  const mirror = rng() < 0.5 ? 1 : -1;
  const samples = [];
  const zones = []; // tramos especiales: sin obstáculos
  let yaw = 0;
  let pos = [0, 0, 0];
  let s = 0;
  for (const sec of SECTIONS) {
    const n = Math.round(sec.len / DS);
    if (sec.loop || sec.twist) zones.push({ from: s - 25, to: s + sec.len + 15 });
    const yaw0 = yaw;
    for (let i = 0; i < n; i++) {
      const u = i / n;
      const e = ease(u);
      yaw = yaw0 - (sec.turn || 0) * mirror * D * e;
      const pitch = sec.loop ? e * Math.PI * 2 : (sec.climb || 0) * D * Math.sin(u * Math.PI * 2);
      const roll = sec.twist ? e * Math.PI * 2 * sec.twist : 0;
      const rate = (1 - Math.cos(u * Math.PI * 2)) / sec.len; // derivada de ease
      const curve = (sec.turn || 0) * mirror * D * rate;
      const T = [Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch), Math.cos(pitch) * Math.cos(yaw)];
      const U0 = [-Math.sin(pitch) * Math.sin(yaw), Math.cos(pitch), -Math.sin(pitch) * Math.cos(yaw)];
      const R0 = [-Math.cos(yaw), 0, Math.sin(yaw)];
      const b = roll + curve * 14; // peralte hacia dentro de la curva
      const cb = Math.cos(b);
      const sb = Math.sin(b);
      const U = U0.map((v, k) => v * cb + R0[k] * sb);
      const R = R0.map((v, k) => v * cb - U0[k] * sb);
      samples.push({ s, p: pos, T, U, R, curve, steep: T[1] });
      const side = ((sec.shift || 0) * mirror * rate * DS);
      pos = pos.map((v, k) => v + T[k] * DS + R0[k] * side);
      s += DS;
    }
    yaw = yaw0 - (sec.turn || 0) * mirror * D;
  }
  const total = s;
  const finish = total - 260;
  const track = { samples, total, finish, zones, gaps: [], obstacles: [], seed };

  /** Marco (posición y ejes) en s, interpolado. */
  track.frame = (q) => {
    const f = Math.max(0, Math.min(samples.length - 1.001, q / DS));
    const i = Math.floor(f);
    const t = f - i;
    const a = samples[i];
    const c = samples[i + 1];
    const mix = (m, n) => [m[0] + (n[0] - m[0]) * t, m[1] + (n[1] - m[1]) * t, m[2] + (n[2] - m[2]) * t];
    return { p: mix(a.p, c.p), T: mix(a.T, c.T), U: mix(a.U, c.U), R: mix(a.R, c.R), curve: a.curve, steep: a.steep };
  };
  track.at = (q, x, y) => {
    const f = track.frame(q);
    return [0, 1, 2].map((k) => f.p[k] + f.R[k] * x + f.U[k] * y);
  };
  track.gapAt = (q) => track.gaps.find((g) => q > g.from && q < g.to);
  populate(track, rng);
  return track;
}

// kind, s, x, hw (medio ancho), hd (medio fondo), h (alto)
const K = {
  fence: { hd: 0.35, h: 1.15 },
  cactus: { hw: 0.75, hd: 0.7, h: 4 },
  rock: { hw: 1.3, hd: 1.1, h: 1.7 },
  bush: { hw: 0.8, hd: 0.8, h: 1.4 }, // aulaga rodante
  ramp: { hw: 2.6, hd: 2.2, h: 1.2 },
  boost: { hw: 1.7, hd: 3, h: 0 },
  hat: { hw: 1, hd: 1, h: 3 },
};

function populate(track, rng) {
  const r = (a, b) => a + rng() * (b - a);
  const out = track.obstacles;
  const put = (kind, s, x, extra = {}) => out.push({ kind, s, x, ...K[kind], ...extra, alive: true, phase: rng() * 6 });
  const inZone = (a, b) => track.zones.some((z) => b > z.from && a < z.to);
  // Alfombra de turbo antes de cada looping o tirabuzón, y sombreros dentro.
  for (const z of track.zones) {
    put('boost', z.from + 8, 0, { hw: 3 });
    for (let k = 0; k < 6; k++) put('hat', z.from + 45 + k * 18, Math.sin(k * 1.1) * 5);
  }
  let s = 95;
  let gapNext = 330;
  while (s < track.finish - 50) {
    const p = s / track.finish;
    if (inZone(s - 6, s + 48)) {
      s += 10;
      continue;
    }
    if (s > gapNext && !inZone(s, s + 75)) {
      // Hueco: hay que saltarlo. Avisa con sombreros en arco.
      track.gaps.push({ from: s + 22, to: s + 22 + 12 + p * 5 });
      for (let k = 0; k < 3; k++) put('hat', s + 22 + k * 7, r(-3, 3), { y: 2.6 });
      gapNext = s + r(430, 560);
      s += 72;
      continue;
    }
    const roll = rng();
    let used = 14;
    if (roll < 0.24) {
      // Valla: media pista o entera (entera = saltar sí o sí).
      if (rng() < 0.35 + p * 0.3) put('fence', s, 0, { hw: HALF });
      else put('fence', s, (rng() < 0.5 ? -1 : 1) * HALF * 0.5, { hw: HALF * 0.5 });
    } else if (roll < 0.42) {
      const x = r(-5.5, 5.5);
      put('cactus', s, x);
      put('cactus', s + r(3, 9), x > 0 ? x - r(5, 8) : x + r(5, 8));
    } else if (roll < 0.54) put('rock', s, r(-5.5, 5.5));
    else if (roll < 0.66 + p * 0.06) put('bush', s, 0, { amp: r(4, 6.4), freq: r(1.2, 2) });
    else if (roll < 0.82) {
      const x = r(-4.5, 4.5);
      put('ramp', s, x);
      put('fence', s + 15, 0, { hw: HALF });
      for (let k = 0; k < 3; k++) put('hat', s + 10 + k * 9, x, { y: 3.6 });
      used = 50;
    } else if (roll < 0.92) {
      put('boost', s, r(-5, 5));
      used = 8;
    } else {
      const x = r(-5, 5);
      for (let k = 0; k < 4; k++) put('hat', s + k * 6, x + Math.sin(k) * 1.5);
      used = 22;
    }
    s += used + r(18, 32) * (1.2 - p * 0.4);
  }
  out.sort((a, b) => a.s - b.s);
}

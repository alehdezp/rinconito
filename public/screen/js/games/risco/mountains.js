// Las montañas: forma, repisas y caminos. Sin nada de 3D, para poder simular
// partidas en Node; stage.js usa los mismos números para dibujarlas.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const H = 70; // m de juego del suelo a la cima
export const REACH = 5; // m que salta una cabra
const LINK = 4.6; // lo que separa como mucho dos repisas del mismo camino
const SECTIONS = 5;

// shape: [altura, medio ancho, medio fondo]. alt: metros reales, para el marcador.
export const MOUNTAINS = [
  {
    id: 'nublo',
    name: 'Roque Nublo',
    island: 'Gran Canaria',
    alt: [1700, 1813],
    tip: 'Las repisas estrechas atajan, pero no aguantan mucho',
    shape: [[-6, 40, 26], [0, 27, 17], [10, 19, 13], [20, 13.5, 11], [25, 11.5, 9.6], [28, 7.6, 6.4], [36, 7.4, 6.2], [48, 8, 6.5], [58, 7.4, 6.1], [66, 6.2, 5], [70, 4.6, 3.8]],
    rough: 0.7,
    music: 'bolas',
  },
  {
    id: 'agando',
    name: 'Roque de Agando',
    island: 'La Gomera',
    alt: [1050, 1250],
    tip: 'Las repisas agrietadas se rompen: písalas y sigue',
    shape: [[-6, 44, 28], [0, 25, 17], [10, 16, 12.5], [20, 12, 10], [34, 10.5, 9], [48, 9.4, 8], [58, 8, 6.8], [65, 6.2, 5.3], [70, 4.2, 3.6]],
    rough: 0.5,
    music: 'race',
  },
  {
    id: 'teide',
    name: 'El Teide',
    island: 'Tenerife',
    alt: [2350, 3715],
    tip: '¡El techo de España! Aquí los puntos valen DOBLE',
    shape: [[-6, 66, 40], [0, 54, 31], [14, 41, 24], [28, 30, 18], [42, 21, 13], [55, 13.5, 9], [63, 9, 6.6], [70, 5, 4.2]],
    rough: 1,
    music: 'lava',
  },
];

const hash = (i, j, s) => {
  const v = Math.sin(i * 127.1 + j * 311.7 + s * 74.7) * 43758.5453;
  return v - Math.floor(v);
};
/** Ruido suave de 0 a 1. */
export function noise(x, y, s = 0) {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const u = x - i;
  const v = y - j;
  const a = u * u * (3 - 2 * u);
  const b = v * v * (3 - 2 * v);
  const top = hash(i, j, s) * (1 - a) + hash(i + 1, j, s) * a;
  return top * (1 - b) + (hash(i, j + 1, s) * (1 - a) + hash(i + 1, j + 1, s) * a) * b;
}

export function profile(m, y) {
  const s = m.shape;
  let i = 1;
  while (i < s.length - 1 && s[i][0] < y) i++;
  const [a, b] = [s[i - 1], s[i]];
  const k = clamp((y - a[0]) / (b[0] - a[0]), 0, 1);
  return { w: a[1] + (b[1] - a[1]) * k, d: a[2] + (b[2] - a[2]) * k };
}

const ROUND = 2.6; // sección entre óvalo y rectángulo
export const relief = (m, x, y) => ((noise(x * 0.35, y * 0.22, 3) - 0.5) * 1.7 + (noise(x * 1.1, y * 0.8, 5) - 0.5) * 0.7) * m.rough;
/** Pared delantera de la montaña en (x, y). */
export function wallZ(m, x, y) {
  const { w, d } = profile(m, y);
  const k = Math.min(0.985, Math.abs(x) / w);
  return d * (1 - k ** ROUND) ** (1 / ROUND) + relief(m, x, y);
}

export const SAFE = new Set(['ancha', 'meseta', 'cima']);
const STYLE = {
  ancha: { dy: 1.95, zig: 1, w: [1.8, 2.4] },
  estrecha: { dy: 3.4, zig: 0.5, w: [0.62, 0.8] },
  suelta: { dy: 2.5, zig: 0.8, w: [1.1, 1.4] },
};

/** Distancia de un punto a una repisa. */
export const gap = (l, x, y) => Math.hypot(Math.max(0, Math.abs(l.x - x) - l.w / 2), l.y - y);

/**
 * Repisas de una subida: mesetas cada 14 m y, entre ellas, tres caminos que se
 * barajan (ancho y largo, estrecho y directo, agrietado y con hinojo).
 */
export function buildLedges(m, rnd = Math.random) {
  // Se sortea hasta que todo se pueda subir y no haya repisas encimadas.
  for (let i = 0; ; i++) {
    const out = attempt(m, rnd);
    if (i > 60 || climbable(out)) return out;
  }
}

function climbable(out) {
  for (const l of out) {
    for (const n of l.next) if (Math.hypot(Math.max(0, Math.abs(l.x - n.x) - l.w / 2 - n.w / 2 + 0.7), n.y - l.y) > REACH - 0.15) return false;
    for (const k of out) if (k.id > l.id && Math.abs(k.y - l.y) < 1.15 && Math.abs(k.x - l.x) < (k.w + l.w) / 2 + 0.15) return false;
  }
  return true;
}

function attempt(m, rnd) {
  const r = (a, b) => a + rnd() * (b - a);
  const out = [];
  const add = (l) => {
    out.push(Object.assign(l, { id: out.length, next: [], item: false, brokeAt: null, gone: false }));
    return l;
  };
  let camp = add({ x: 0, y: 0, w: 10, kind: 'meseta' });
  for (let s = 0; s < SECTIONS; s++) {
    const last = s === SECTIONS - 1;
    const y0 = camp.y;
    const y1 = (H * (s + 1)) / SECTIONS;
    const top = add(last ? { x: 0, y: H, w: 6.4, kind: 'cima' } : { x: r(-1.2, 1.2), y: y1, w: r(3.2, 3.8), kind: 'meseta' });
    const lanes = [-1, 0, 1].sort(() => rnd() - 0.5);
    Object.keys(STYLE).forEach((kind, i) => {
      const st = STYLE[kind];
      const n = Math.round((y1 - y0) / st.dy);
      const path = [];
      for (let k = 1; k < n; k++) {
        const y = y0 + ((y1 - y0) * k) / n + r(-0.18, 0.18);
        const lane = lanes[i] * Math.min(4, profile(m, y).w * 0.6);
        path.push({ x: lane + (k % 2 ? 1 : -1) * st.zig + r(-0.25, 0.25), y, w: r(...st.w), kind });
      }
      // Acercar las que hayan quedado fuera de alcance de la de antes o la de después.
      const pull = (l, from) => {
        const dx = Math.sqrt(LINK ** 2 - (l.y - from.y) ** 2) + from.w / 2 + l.w / 2 - 0.2;
        l.x = clamp(l.x, from.x - dx, from.x + dx);
      };
      path.forEach((l, k) => pull(l, path[k - 1] || camp));
      for (let k = path.length - 1; k >= 0; k--) pull(path[k], path[k + 1] || top);
      let prev = camp;
      for (const l of path) {
        prev.next.push(add(l));
        prev = l;
      }
      prev.next.push(top);
      const mid = path[Math.floor(path.length / 2)];
      if (kind === 'suelta' ? rnd() < 0.85 : kind === 'estrecha' && rnd() < 0.3) mid.item = true;
    });
    camp = top;
  }
  for (const l of out) l.z = l.kind === 'cima' ? profile(m, H).d * 0.35 : wallZ(m, l.x, l.y) + (l.kind === 'estrecha' ? 0.35 : 0.6);
  return out;
}

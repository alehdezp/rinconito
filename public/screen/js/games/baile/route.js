// El camino a la romería: por dónde va la calle y qué pasa en cada metro.
// Aquí no hay nada de dibujo: lo usan la lógica, el render y las simulaciones.
//
// Lo que se mueve (barriles, cabras, la guagua) no va por reloj sino por lo que
// le falta a cada corredora para llegar: así a todas les toca exactamente igual.
import { clamp, pick, rand, shuffle } from '../common.js';
import { BAD, GOOD, SLOTS } from './ropa.js';

export const LANE = 1.65; // ancho de un carril
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// Qué viene y a cuántos metros de lo anterior. `ron`: deja un chupito detrás.
const SCRIPT = [
  [40, 'ropa', { slot: 'head' }],
  [27, 'cajas'],
  [27, 'ropa', { slot: 'top' }],
  [27, 'papas', { ron: true }],
  [31, 'ropa', { slot: 'legs' }],
  [27, 'cabra'],
  [27, 'ropa', { slot: 'feet' }],
  [27, 'pancarta'],
  [26, 'baile'],
  [32, 'barriles', { ron: true }],
  [30, 'abuela'],
  [25, 'ropa', { slot: 'feet', wind: true }],
  [31, 'guagua'],
  [28, 'ropa', { slot: 'legs', gapped: true }],
  [28, 'carro', { ron: true }],
  [30, 'ropa', { slot: 'top', wind: true }],
  [28, 'guiris'],
  [26, 'ropa', { slot: 'head', gapped: true }],
  [28, 'pancarta'],
  [26, 'baile'],
  [32, 'cabras', { ron: true }],
  [31, 'ropa', { slot: null }], // de aquí en adelante, lo que le falte a cada una
  [29, 'guagua', { extra: true }],
  [29, 'ropa', { slot: null, wind: true }],
  [28, 'abuela', { ron: true }],
  [31, 'ropa', { slot: null, wind: true }],
  [28, 'papas'],
  [29, 'ropa', { slot: null, last: true }],
];
const TAIL = 46; // recta final hasta la puerta
export const END = SCRIPT.reduce((a, [d]) => a + d, 0) + TAIL;
/** Tramo de calima, en metros. */
export const HAZE = [400, 520];

/** Eje de la calle (x) y su altura. Al llegar a la puerta se endereza y se allana. */
export const axis = (s) => {
  const k = 1 - smooth(END - 120, END - 40, s);
  return (8 * Math.sin(s / 88) + 3 * Math.sin(s / 37 + 1)) * k * smooth(-10, 60, s);
};
export const rise = (s) => {
  const flat = Math.min(s, END - 40);
  return 0.05 * flat + 1.1 * Math.sin(s / 34) * (1 - smooth(END - 110, END - 45, s));
};
/** Rumbo de la calle: giro en Y de algo que mira cuesta arriba. */
export const heading = (s) => Math.atan2(axis(s + 0.5) - axis(s - 0.5), -1);

// jump / duck: cómo se evita sin cambiar de carril. gift: prenda que te endosa.
export const KINDS = {
  caja: { jump: true, say: '¡CONTRA LAS GAVETAS!' },
  barril: { jump: true, say: '¡TE ATROPELLÓ EL BARRIL!' },
  cabra: { jump: true, say: '¡TE EMBISTIÓ LA CABRA!' },
  papas: { jump: true, say: '¡PAPAS AL SUELO!' },
  pancarta: { duck: true, say: '¡TE COMISTE LA PANCARTA!' },
  carro: { say: '¡CONTRA EL CARRO!' },
  guagua: { say: '¡LA GUAGUA!' },
  abuela: { gift: ['feet', 'cholas'], say: '«¡TOMA CHOLAS, MI NIÑA!»' },
  guiri: { gift: ['head', 'gorra'], say: '«¡SELFI!» Y GORRA PUESTA' },
};
const LANES = [-1, 0, 1];
const all = (kind) => LANES.map((lane) => ({ kind, lane }));

function things(what, o) {
  const [a, b, c] = shuffle(LANES);
  switch (what) {
    case 'cajas':
      return [{ kind: 'caja', lane: a }, { kind: 'caja', lane: b }];
    case 'barriles':
      return [{ kind: 'barril', lane: a }, { kind: 'barril', lane: b }];
    case 'cabra':
      return [{ kind: 'cabra', lane: a, from: pick([-1, 1]) }];
    case 'cabras':
      return [{ kind: 'cabra', lane: -1, from: -1 }, { kind: 'cabra', lane: 1, from: 1 }];
    case 'guagua':
      return [{ kind: 'guagua', lane: a }, ...(o.extra ? [{ kind: 'barril', lane: b }] : [])];
    case 'carro':
      return [{ kind: 'carro', lane: a }, { kind: 'caja', lane: b }];
    case 'abuela':
      return [{ kind: 'abuela', lane: c }];
    case 'guiris':
      return [{ kind: 'guiri', lane: c }];
    default:
      return all(what); // papas y pancarta cortan los tres carriles
  }
}

/** Un tendedero: qué cuelga en cada carril (izquierda, centro, derecha). */
export function makeRack(slot, { wind, gapped } = {}) {
  const bad = shuffle(BAD[slot]);
  const order = shuffle([GOOD, bad[0], gapped ? null : bad[1]]);
  // El viento cambia de sitio la buena con otra, a la vista de todo el mundo.
  const from = order.indexOf(GOOD);
  const swap = wind ? [from, pick([0, 1, 2].filter((i) => i !== from))] : null;
  return { slot, order, swap };
}
/** Desde y hasta qué distancia cruza el viento las prendas. */
export const WIND = [27, 17];
/** Carril (−1..1, con decimales) de la prenda `i` cuando faltan `d` metros. */
export function hangAt(rack, i, d) {
  const w = rack.swap?.indexOf(i) ?? -1;
  if (w < 0) return i - 1;
  return i - 1 + (rack.swap[1 - w] - i) * smooth(WIND[0], WIND[1], d);
}
export const inLane = (rack, lane) => rack.order.find((id, i) => id && hangAt(rack, i, 0) === lane) || null;

export function buildRoute() {
  const events = [];
  let s = 0;
  for (const [gap, what, o = {}] of SCRIPT) {
    s += gap;
    if (what === 'baile') {
      // Cuatro pasos sin repetir dos seguidos.
      const steps = [];
      while (steps.length < 4) {
        const d = pick(['i', 'd', 'a', 'b']);
        if (d !== steps.at(-1)) steps.push(d);
      }
      events.push({ type: 'baile', s, steps });
    } else if (what === 'ropa') events.push({ type: 'ropa', s, ...o, rack: o.slot && makeRack(o.slot, o) });
    else {
      const list = things(what, o);
      events.push({ type: 'susto', s, what, list });
      const free = LANES.filter((l) => !list.some((t) => t.lane === l));
      if (o.ron) events.push({ type: 'ron', s: s + (free.length ? 0.5 : 9), lane: pick(free.length ? free : LANES) });
    }
  }
  events.forEach((e, i) => (e.i = i));
  return events;
}

/** Hueco que más falta le hace a alguien: vacío o mal; si va perfecta, uno al azar para tentarla. */
export function neediest(wear, tried) {
  const wrong = SLOTS.filter((k) => wear[k] !== GOOD).sort((a, b) => (tried[a] || 0) - (tried[b] || 0) + rand(-0.1, 0.1));
  return wrong[0] || pick(SLOTS);
}

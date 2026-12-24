// Los tres sitios donde se reparten cholas. Solo datos: la lógica los usa para
// chocar y esconderse, y stage.js para dibujarlos.
export const X = 12; // medio ancho del campo
export const Z0 = -8; // fondo
export const Z1 = 4.5; // lo más cerca de las abuelas
export const GZ = 7.2; // fila de las abuelas

// w: ancho (x), d: fondo (z), h: altura. Lo bajo se salva tirando flojito, por
// alto; lo alto hay que rodearlo guiando la chola.
export const PLACES = [
  {
    id: 'patio',
    name: 'El patio de la abuela',
    tip: '¿Se esconde tras las sábanas? Curva el dedo al final',
    kinds: ['corre', 'movil', 'corre', 'escondido', 'corre'],
    music: 'bolas',
    solids: [
      { kind: 'sabana', x: -5.6, z: -3.2, w: 3.8, d: 0.3, h: 2.2, color: '#ffffff' },
      { kind: 'sabana', x: 5.4, z: -0.6, w: 3.8, d: 0.3, h: 2.2, color: '#ffd9ec' },
      { kind: 'mesa', x: 0, z: -4.6, w: 3, d: 1.7, h: 1.05 },
      { kind: 'pila', x: 9, z: -5.6, w: 2, d: 1.2, h: 1.25 },
      { kind: 'maceta', x: -9, z: 0.6, w: 1.5, d: 1.5, h: 1.2 },
      { kind: 'maceta', x: 0.3, z: 1.6, w: 1.3, d: 1.3, h: 1.1 },
    ],
  },
  {
    id: 'plaza',
    name: 'La plaza del pueblo',
    tip: '¡Ojo a los del patinete! Valen 3',
    kinds: ['patinete', 'corre', 'super', 'movil', 'escondido', 'patinete'],
    music: 'race',
    solids: [
      { kind: 'fuente', x: 0, z: -2.4, w: 3.4, d: 3.2, h: 0.95 },
      { kind: 'palmera', x: -6.4, z: -5, w: 0.9, d: 0.9, h: 5 },
      { kind: 'palmera', x: 6.4, z: -5, w: 0.9, d: 0.9, h: 5 },
      { kind: 'banco', x: -6.6, z: 0.8, w: 2.8, d: 0.9, h: 1 },
      { kind: 'banco', x: 4.4, z: 2, w: 2.8, d: 0.9, h: 1 },
      { kind: 'helados', x: 9, z: -1.4, w: 2.2, d: 1.3, h: 2.1 },
    ],
  },
  {
    id: 'salon',
    name: 'Nochebuena en el salón',
    tip: 'Ha venido todo el mundo… hasta el nieto de 34 años',
    kinds: ['corre', 'escondido', 'super', 'patinete', 'movil', 'escondido'],
    music: 'sumo',
    solids: [
      { kind: 'sofa', x: -5, z: -1.2, w: 4.4, d: 1.5, h: 1.2 },
      { kind: 'cena', x: 3.6, z: -4, w: 5, d: 1.8, h: 1.1 },
      { kind: 'arbol', x: -9.6, z: -6, w: 2.2, d: 2.2, h: 4 },
      { kind: 'sillon', x: 8.6, z: 0.6, w: 2, d: 1.5, h: 1.25 },
      { kind: 'regalos', x: 1.6, z: 1.8, w: 1.9, d: 1.3, h: 1 },
    ],
  },
];

/** Choque de un punto con los muebles (hinchados `r`); null si está libre. */
export function solidAt(place, x, z, r = 0, y = 0) {
  for (const s of place.solids) if (y < s.h && Math.abs(x - s.x) < s.w / 2 + r && Math.abs(z - s.z) < s.d / 2 + r) return s;
  return null;
}

/** ¿Cruza el tramo a→b algún mueble hinchado `r`? */
export function blocked(place, a, b, r) {
  for (const s of place.solids) {
    let t0 = 0;
    let t1 = 1;
    for (const [p, q, c, half] of [[a.x, b.x, s.x, s.w / 2 + r], [a.z, b.z, s.z, s.d / 2 + r]]) {
      const d = q - p;
      if (Math.abs(d) < 1e-6) {
        if (Math.abs(p - c) >= half) t1 = -1;
        continue;
      }
      const u = (c - half - p) / d;
      const v = (c + half - p) / d;
      t0 = Math.max(t0, Math.min(u, v));
      t1 = Math.min(t1, Math.max(u, v));
    }
    if (t0 < t1) return true;
  }
  return false;
}

/** Camino más corto de `a` a `b` por las esquinas de los muebles. */
export function route(place, a, b, r) {
  const tight = r - 0.04; // rozar el borde no es chocar
  if (!blocked(place, a, b, tight)) return [b];
  const nodes = [{ ...a, g: 0 }];
  for (const s of place.solids) {
    for (const i of [-1, 1]) {
      for (const j of [-1, 1]) {
        const n = { x: s.x + i * (s.w / 2 + r + 0.15), z: s.z + j * (s.d / 2 + r + 0.15), g: Infinity };
        if (!solidAt(place, n.x, n.z, r)) nodes.push(n);
      }
    }
  }
  const goal = { x: b.x, z: b.z, g: Infinity };
  nodes.push(goal);
  const open = new Set(nodes);
  while (open.size) {
    let n = null;
    for (const q of open) if (!n || q.g < n.g) n = q;
    open.delete(n);
    if (n === goal || n.g === Infinity) break;
    for (const q of open) {
      const g = n.g + Math.hypot(q.x - n.x, q.z - n.z);
      if (g < q.g && !blocked(place, n, q, tight)) {
        q.g = g;
        q.from = n;
      }
    }
  }
  const path = [];
  for (let n = goal; n && n !== nodes[0]; n = n.from) path.unshift(n);
  return path;
}

// Modelos: las cuatro pescadoras y pescadores, el palo con su lazo, la morena
// (cuerpo que ondula de verdad, punto a punto) y el balde.
import * as THREE from '/vendor/three.module.js';
import { INK, Part } from '../cabras/models.js';
import { shade } from '../common.js';
import { buildMago } from '../magos.js';
import { noise } from './charcos.js';

const TAU = Math.PI * 2;
const HALF = Math.PI / 2;
const cyl = (a, b, h, n = 24, c = 1, open = false) => new THREE.CylinderGeometry(a, b, h, n, c, open);
const torus = (r, t, n = 24, k = 8) => new THREE.TorusGeometry(r, t, k, n);
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const geo = (p) => p.finish(null, [0, 0, 0], null).geometry;
export const solid = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide });

// ----------------------------------------------------------------- pescadoras
const straw = (v) => (Math.sin(v.y * 90 + Math.atan2(v.z, v.x) * 3) > 0.2 ? '#e8c266' : '#f6dc92');
const strawHat = (p, r, color, y = 0.5) => {
  p.add(cyl(r * 0.96, r, 0.035, 40, 1), straw, { p: [0, y, -0.02], r: [-0.08, 0, 0] });
  p.add(cyl(0.2, 0.285, 0.26, 28, 6), (v) => (v.y < y + 0.11 ? color : straw(v)), { p: [0, y + 0.13, -0.03], r: [-0.08, 0, 0] });
};
const leaves = (base, ink) => (v) => (Math.sin(v.x * 21 + v.y * 9) * Math.sin(v.y * 19 - v.z * 8) > 0.38 ? ink : base);

const WEARS = [
  // Cho Domingo: sombrero de paja, camisa abierta y bigote blanco.
  (m, add, color) => {
    const h = new Part();
    strawHat(h, 0.52, color);
    for (const s of [-1, 1]) h.ball([s * 0.085, 0.205, 0.262], [0.105, 0.04, 0.04], '#ffffff', [0, 0, -s * 0.35], 12);
    add(h, m.head);
    const t = new Part();
    const c = leaves(color, '#fff6da');
    for (const s of [-1, 1]) t.ball([s * 0.17, 0.3, -0.01], [0.165, 0.38, 0.235], c, [0, 0, s * 0.05], 26);
    t.ball([0, 0.32, -0.08], [0.27, 0.36, 0.17], c, [0, 0, 0], 26);
    t.ball([0, 0.16, 0.13], [0.17, 0.15, 0.13], '#f0bb90', [0, 0, 0], 16); // barriguita
    add(t, m.upper);
    m.arms.forEach(({ arm }) => add(new Part().limb([0, 0.03, 0], [0, -0.27, 0], 0.12, 0.13, c, 16), arm));
    trunks(m, add, '#2f4f8a', 0.3);
  },
  // Seña Carmela: bata de flores, moño y delantal.
  (m, add, color) => {
    const h = new Part();
    h.ball([0, 0.36, -0.05], [0.3, 0.28, 0.285], '#e9e6ee', [0, 0, 0], 20);
    h.ball([0, 0.68, -0.08], 0.15, '#f7f5fa', [0, 0, 0], 14);
    h.add(torus(0.1, 0.03), color, { p: [0, 0.6, -0.07], r: [HALF, 0, 0] });
    for (const s of [-1, 1]) h.add(torus(0.085, 0.014, 20), '#3a2a48', { p: [s * 0.105, 0.335, 0.262] }).ball([s * 0.275, 0.2, 0.02], 0.04, '#ffffff', [0, 0, 0], 10);
    h.limb([-0.03, 0.335, 0.275], [0.03, 0.335, 0.275], 0.012, 0.012, '#3a2a48', 6);
    add(h, m.head);
    const c = leaves(color, '#ffffff');
    const t = new Part();
    t.ball([0, 0.3, 0], [0.32, 0.39, 0.26], c, [0, 0, 0], 30);
    t.add(torus(0.13, 0.035), '#ffffff', { p: [0, 0.62, 0.02], r: [HALF, 0, 0] });
    for (let i = 0; i < 4; i++) t.ball([0, 0.12 + i * 0.12, 0.262 - Math.abs(i - 1.3) * 0.015], 0.024, '#ffffff', [0, 0, 0], 8);
    add(t, m.upper);
    const k = new Part();
    k.add(cyl(0.29, 0.43, 0.46, 40, 6, true), c, { p: [0, -0.16, 0], s: [1, 1, 0.86] });
    k.add(box(0.36, 0.34, 0.02), (v) => (v.y < -0.22 ? '#ffd8e4' : '#ffffff'), { p: [0, -0.12, 0.325], r: [-0.24, 0, 0] });
    k.add(torus(0.295, 0.03), '#ffffff', { p: [0, 0.07, 0], r: [HALF, 0, 0], s: [1, 0.86, 1] });
    add(k, m.hips);
    m.arms.forEach(({ arm }) => add(new Part().limb([0, 0.03, 0], [0, -0.22, 0], 0.125, 0.135, c, 16), arm));
  },
  // Yeray: gafas de bucear en la frente, camiseta sin mangas y bañador largo.
  (m, add, color) => {
    const h = new Part();
    h.ball([0, 0.42, -0.05], [0.3, 0.26, 0.29], '#1b1420', [0, 0, 0], 20);
    for (let i = 0; i < 14; i++) h.tuft([Math.cos(i * 2.4) * 0.17, 0.6, -0.05 + Math.sin(i * 2.4) * 0.17], [Math.cos(i * 2.4), 1.3, Math.sin(i * 2.4)], 0.2, 0.07, i % 3 ? '#1b1420' : '#e8b84a');
    h.ball([0, 0.52, 0.2], [0.21, 0.1, 0.075], color, [-0.35, 0, 0], 20);
    h.ball([0, 0.53, 0.235], [0.165, 0.07, 0.06], '#9fe8ff', [-0.35, 0, 0], 18);
    h.limb([0.29, 0.2, 0.05], [0.33, 0.78, -0.02], 0.03, 0.03, color, 10); // tubo
    h.limb([0.33, 0.78, -0.02], [0.33, 0.86, -0.02], 0.034, 0.034, '#ffffff', 10);
    add(h, m.head);
    const t = new Part();
    t.ball([0, 0.29, 0], [0.285, 0.36, 0.215], (v) => (v.y > 0.55 ? '#a56d45' : Math.abs(v.y - 0.32) < 0.055 ? '#ffffff' : color), [0, 0, 0], 40);
    add(t, m.upper);
    trunks(m, add, color, 0.36, '#ffffff');
  },
  // Fefa: pamela enorme, camisa anudada y pantalón corto.
  (m, add, color) => {
    const h = new Part();
    strawHat(h, 0.62, color);
    h.ball([0.24, 0.6, 0.14], 0.075, '#ff4f8a', [0, 0, 0], 10);
    for (let i = 0; i < 5; i++) h.ball([0.25 + Math.cos(i * 1.257) * 0.07, 0.6 + Math.sin(i * 1.257) * 0.07, 0.17], [0.05, 0.05, 0.03], '#ff8ab8', [0, 0, 0], 8);
    add(h, m.head);
    const c = (v) => (Math.floor(v.y * 13 + 20) % 2 ? '#ffffff' : color);
    const t = new Part();
    t.ball([0, 0.36, 0], [0.295, 0.31, 0.23], c, [0, 0, 0], 40);
    t.ball([0, 0.11, 0.2], 0.05, color, [0, 0, 0], 10);
    for (const s of [-1, 1]) t.tuft([s * 0.03, 0.1, 0.22], [s, -0.7, 0.4], 0.17, 0.045, color);
    add(t, m.upper);
    m.arms.forEach(({ arm }) => add(new Part().limb([0, 0.03, 0], [0, -0.25, 0], 0.118, 0.125, c, 18), arm));
    trunks(m, add, '#3f7fc4', 0.2, '#dff0ff');
  },
];
function trunks(m, add, c, len, hem = c) {
  add(new Part().ball([0, 0, 0], [0.29, 0.17, 0.215], c, [0, 0, 0], 20), m.hips);
  m.legs.forEach(({ leg }) => add(new Part().add(cyl(0.15, 0.165, len, 20, 6), (v) => (v.y < 0.06 - len ? hem : c), { p: [0, -len / 2, 0] }), leg));
}

/** Una pescadora: el esqueleto de los magos con su ropa de charco. */
export function buildFisher(look, color, mat) {
  const m = buildMago({ sex: look === 3 ? 'maga' : 'mago', look, color, wear: {} }, mat);
  const add = (part, parent) => {
    const o = new THREE.Mesh(geo(part), mat);
    o.castShadow = o.receiveShadow = true;
    parent.add(o);
  };
  WEARS[look](m, add, color);
  // Escarpines.
  m.legs.forEach(({ shin }) => add(new Part().ball([0, -0.37, 0.055], [0.085, 0.06, 0.155], '#20242e', [0, 0, 0], 14).add(torus(0.07, 0.02, 16), color, { p: [0, -0.3, 0], r: [HALF, 0, 0] }), shin));
  // Boca abierta de gritar (se enseña al quejarse o al ganar).
  const mouth = new THREE.Mesh(geo(new Part().ball([0, 0.15, 0.24], [0.085, 0.1, 0.045], '#5a1020', [0, 0, 0], 14).ball([0, 0.1, 0.262], [0.05, 0.035, 0.03], '#ff7a8a', [0, 0, 0], 10)), mat);
  m.head.add(mouth);
  m.mouth = mouth;
  return m;
}

/** Palo de 1 m hacia +Z (se estira), lazo de radio 1 y cuerda. */
export function buildPole(color, mat) {
  const g = new THREE.Group();
  const stick = new THREE.Mesh(geo(new Part().add(cyl(0.045, 0.065, 1, 10, 24), (v) => (v.z < 0.16 ? color : v.z > 0.9 ? '#ffffff' : Math.sin(v.z * 42) > 0.93 ? '#8a5a24' : '#d9a552'), { p: [0, 0, 0.5], r: [HALF, 0, 0] })), mat);
  const loop = new THREE.Mesh(torus(1, 0.13, 30, 8), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.45, roughness: 0.5 }));
  const cord = new THREE.Mesh(cyl(1, 1, 1, 6).rotateX(HALF).translate(0, 0, 0.5), new THREE.MeshBasicMaterial({ color: '#fff3cf' }));
  for (const o of [stick, loop]) o.castShadow = true;
  g.add(stick, loop, cord);
  return { g, stick, loop, cord };
}

// -------------------------------------------------------------------- morenas
export const EELS = [
  { len: 2.3, r: 0.19, head: 0.27, base: '#f0a52a', spot: '#7a3a12', belly: '#ffe2a0', freq: 3.4, cut: 0.62, tag: '#ffb52e' },
  { len: 3.4, r: 0.29, head: 0.4, base: '#7a4424', spot: '#ffd84a', belly: '#d9a066', freq: 2.7, cut: 0.56, tag: '#ff7a3a' },
  { len: 6, r: 0.5, head: 0.7, base: '#43254f', spot: '#ffe14a', belly: '#a56a94', freq: 1.7, cut: 0.54, tag: '#c04dff' },
];
const SEG = 42;
const RING = 14;
const V = Array.from({ length: 5 }, () => new THREE.Vector3());

/** Cabeza mirando a +Z, de radio 1: hocico, dientes y cara de mala leche. */
function headParts(k) {
  const E = EELS[k];
  const skin = (v) => (v.y < -0.3 ? E.belly : noise(v.x * 3 + 7, v.z * 3 + v.y * 2 + k * 9) > E.cut + 0.05 ? E.spot : E.base);
  const top = new Part();
  top.ball([0, 0.12, -0.15], [0.74, 0.86, 1.05], skin, [0, 0, 0], 22);
  top.ball([0, 0.2, 0.95], [0.5, 0.34, 0.85], skin, [0.1, 0, 0], 20);
  top.ball([0, -0.06, 0.85], [0.42, 0.13, 0.75], '#d8344a', [0.06, 0, 0], 14);
  for (const s of [-1, 1]) {
    top.ball([s * 0.42, 0.62, 0.62], [0.27, 0.3, 0.26], '#fffbe0', [0, 0, 0], 14);
    top.ball([s * 0.47, 0.6, 0.82], [0.12, 0.17, 0.1], '#180a14', [0, 0, 0], 10);
    top.limb([s * 0.12, 0.74, 0.96], [s * 0.72, 1.06, 0.6], 0.12, 0.09, shade(E.base, -0.45), 8); // ceño
    top.limb([s * 0.18, 0.42, 1.68], [s * 0.24, 0.6, 1.9], 0.05, 0.035, E.spot, 6);
    for (let i = 0; i < 4; i++) top.tuft([s * (0.34 - i * 0.05), -0.05, 0.7 + i * 0.3], [0, -1, 0.1], 0.3, 0.075, '#ffffff');
  }
  const low = new Part();
  low.ball([0, -0.1, 0.72], [0.42, 0.17, 0.8], (v) => (v.y > -0.05 ? '#c02a40' : E.belly), [0, 0, 0], 18);
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) low.tuft([s * (0.32 - i * 0.055), 0, 0.55 + i * 0.26], [0, 1, 0.1], 0.26, 0.07, '#ffffff');
  low.ball([0, 0.06, 0.6], [0.17, 0.06, 0.45], '#ff7d8f', [0, 0, 0], 10);
  return [geo(top), geo(low)];
}
let heads = null;
export const headGeo = (k) => (heads ||= [0, 1, 2].map(headParts))[k];
export const freeHeads = () => {
  heads?.flat().forEach((g) => g.dispose());
  heads = null;
};

/** Morena: `pts` es la espina (0 = cabeza); `skin()` recoloca la piel encima. */
export class Eel {
  constructor(k, mat) {
    const E = (this.E = EELS[k]);
    this.k = k;
    this.side = new THREE.Vector3(1, 0, 0);
    this.gap = E.len / SEG;
    this.pts = Array.from({ length: SEG + 1 }, () => new THREE.Vector3());
    this.out = this.pts.map((p) => p.clone());
    this.group = new THREE.Group();
    const n = (SEG + 1) * RING;
    const g = (this.geo = new THREE.BufferGeometry());
    for (const key of ['position', 'normal']) g.setAttribute(key, new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const col = new Float32Array(n * 3);
    const c = new THREE.Color();
    const idx = [];
    for (let i = 0; i <= SEG; i++) {
      for (let j = 0; j < RING; j++) {
        const a = (j / RING) * TAU;
        const up = Math.sin(a);
        const w = i * this.gap;
        const spot = noise((w * E.freq) / (E.r * 4) + 20, Math.cos(a) * 1.3 + up * 1.7 + 9 * k) > E.cut - 0.04;
        c.set(up < -0.6 ? E.belly : spot ? E.spot : E.base);
        if (up > 0.95) c.multiplyScalar(0.7);
        col.set([c.r, c.g, c.b], (i * RING + j) * 3);
        if (i === SEG) continue;
        const [p, q] = [i * RING + j, i * RING + ((j + 1) % RING)];
        idx.push(p, p + RING, q, q, p + RING, q + RING);
      }
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx);
    this.body = new THREE.Mesh(g, mat);
    this.head = new THREE.Group();
    const [top, low] = headGeo(k);
    const up = new THREE.Mesh(top, mat);
    this.jaw = new THREE.Mesh(low, mat);
    this.jaw.position.set(0, -0.12, 0.05);
    this.head.add(up, this.jaw);
    this.head.scale.setScalar(E.head);
    this.group.add(this.body, this.head);
    for (const o of [this.body, up, this.jaw]) {
      o.castShadow = true;
      o.frustumCulled = false;
      const ink = new THREE.Mesh(o.geometry, INK);
      ink.frustumCulled = false;
      o.add(ink);
    }
  }

  /** Coloca la espina estirada desde la cabeza hacia `dir`. */
  lay(x, y, z, dx, dy, dz) {
    this.pts.forEach((p, i) => p.set(x + dx * i * this.gap, y + dy * i * this.gap, z + dz * i * this.gap));
  }

  /** Cada punto persigue al anterior, como una cuerda. */
  drag(x, y, z) {
    this.pts[0].set(x, y, z);
    for (let i = 1; i <= SEG; i++) {
      const d = V[0].subVectors(this.pts[i], this.pts[i - 1]);
      const l = d.length() || 0.001;
      this.pts[i].copy(this.pts[i - 1]).addScaledVector(d, this.gap / l);
    }
  }

  /** `amp` = ondulación lateral, `lift(u)` = altura de más, `dir` = adónde mira la cabeza. */
  skin(t, { amp = 0.2, speed = 9, waves = 1.6, open = 0.3, dir = null, vert = 0 } = {}) {
    const { pts, out, E } = this;
    const [T, S, U] = [V[1], V[2], V[3]];
    for (let i = 0; i <= SEG; i++) {
      const u = i / SEG;
      T.subVectors(pts[Math.max(0, i - 1)], pts[Math.min(SEG, i + 1)]);
      const w = Math.sin(t * speed - u * waves * TAU) * amp * Math.min(1, u * 2.4);
      if (Math.hypot(T.x, T.z) > 0.02) S.set(T.z, 0, -T.x).normalize();
      else S.set(1, 0, 0);
      out[i].copy(pts[i]).addScaledVector(S, w);
      if (vert) out[i].y += Math.sin(t * speed * 0.8 - u * 5) * vert * u;
    }
    const pos = this.geo.attributes.position;
    const nor = this.geo.attributes.normal;
    for (let i = 0; i <= SEG; i++) {
      const u = i / SEG;
      T.subVectors(out[Math.max(0, i - 1)], out[Math.min(SEG, i + 1)]).normalize();
      // El marco se arrastra de un anillo al siguiente: así la piel no se retuerce.
      if (!i) {
        if (Math.hypot(T.x, T.z) > 0.35) S.set(T.z, 0, -T.x);
        else S.copy(this.side);
      }
      S.addScaledVector(T, -S.dot(T)).normalize();
      if (!i) this.side.copy(S);
      U.crossVectors(T, S).normalize();
      const r = E.r * (u < 0.12 ? 0.86 + u * 1.6 : 1.05 - ((u - 0.12) / 0.88) ** 2.2 * 0.95);
      for (let j = 0; j < RING; j++) {
        const a = (j / RING) * TAU;
        const [c, s] = [Math.cos(a) * 0.82, Math.sin(a) * (s0(a) > 0.95 ? 1.45 : 1.08)]; // la aleta del lomo
        const k = i * RING + j;
        pos.setXYZ(k, out[i].x + (S.x * c + U.x * s) * r, out[i].y + (S.y * c + U.y * s) * r, out[i].z + (S.z * c + U.z * s) * r);
        nor.setXYZ(k, S.x * c + U.x * s, S.y * c + U.y * s, S.z * c + U.z * s);
      }
    }
    pos.needsUpdate = nor.needsUpdate = true;
    this.head.position.copy(out[0]);
    T.copy(out[0]).add(dir || V[4].subVectors(out[0], out[2]));
    this.head.lookAt(T);
    this.jaw.rotation.x = open;
  }

  dispose() {
    this.geo.dispose();
    this.group.removeFromParent();
  }
}
const s0 = Math.sin;

// ---------------------------------------------------------------------- balde
export function bucket(color) {
  const p = new Part();
  p.add(cyl(0.78, 0.6, 1.05, 28, 6, true), (v) => (v.y > 0.86 || v.y < 0.12 ? '#ffffff' : color), { p: [0, 0.52, 0] });
  p.add(cyl(0.6, 0.6, 0.05, 28), color, { p: [0, 0.03, 0] });
  p.add(torus(0.79, 0.055, 30), '#ffffff', { p: [0, 1.05, 0], r: [HALF, 0, 0] });
  p.add(cyl(0.74, 0.74, 0.03, 28), '#4fd0e8', { p: [0, 0.86, 0] });
  p.add(torus(0.74, 0.03, 24).rotateZ(0), '#d8dce4', { p: [0, 1.0, -0.12], r: [-1.05, 0, 0] });
  return geo(p);
}

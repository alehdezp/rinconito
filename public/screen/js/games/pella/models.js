// Lo que se come la pella, los detalles de los magos y la gente del camino.
// Cada cosa es una sola geometría con colores por vértice, apoyada en y = 0.
import * as THREE from '/vendor/three.module.js';
import { Part, blob } from '../cabras/models.js';
import { shade } from '../common.js';

const TAU = Math.PI * 2;
const HALF = Math.PI / 2;
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const cyl = (a, b, h, n = 16) => new THREE.CylinderGeometry(a, b, h, n);
const torus = (r, t, n = 22) => new THREE.TorusGeometry(r, t, 8, n);
const done = (p) => p.finish(null, [0, 0, 0], null).geometry;
const hash = (a, b, c) => Math.abs(Math.sin(a * 12.9 + b * 78.2 + c * 37.7) * 43758.5) % 1;

const four = (p, y, x, z, r, color, foot) => {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    p.limb([sx * x, y, sz * z], [sx * x * 1.05, 0.06, sz * z], r, r * 0.7, color, 8);
    p.ball([sx * x * 1.05, 0.05, sz * z + 0.03], [r * 1.1, 0.07, r * 1.3], foot, [0, 0, 0], 8);
  }
};
const eyes = (p, x, y, z, r) => {
  for (const s of [-1, 1]) {
    p.ball([s * x, y, z], r, '#ffffff', [0, 0, 0], 10);
    p.ball([s * x * 1.1, y, z + r * 0.7], r * 0.5, '#17101c', [0, 0, 0], 8);
  }
};

export const THINGS = {
  almendra() {
    const p = new Part();
    p.add(blob((v) => v.set(v.x * 0.3 * (1 - v.y * 0.35), v.y * 0.46 + 0.46, v.z * 0.19 * (1 - v.y * 0.3)), 20, 14), (v) => (Math.sin(Math.atan2(v.x, v.z) * 13 + v.y * 3) > 0.55 ? '#8a4218' : '#c9702e'));
    return done(p);
  },
  pasa() {
    const p = new Part();
    [[-0.2, 0.2, 0], [0.18, 0.2, 0.08], [0, 0.45, 0.02]].forEach(([x, y, z], i) => p.add(blob((v) => v.multiplyScalar(0.23 + 0.035 * Math.sin(v.x * 9 + i) * Math.sin(v.y * 11)), 14, 10), i % 2 ? '#7a2f8a' : '#5a1f6e', { p: [x, y, z], r: [i, i * 2, 0] }));
    return done(p);
  },
  miel() {
    // Tarro con su cuchara.
    const p = new Part();
    p.add(cyl(0.34, 0.3, 0.5, 22), '#ffae1a', { p: [0, 0.27, 0] });
    p.add(cyl(0.3, 0.3, 0.1, 22), '#fff3d0', { p: [0, 0.56, 0] });
    p.add(cyl(0.31, 0.28, 0.2, 22), '#fff8e8', { p: [0, 0.27, 0], s: [1.09, 1, 1.09] });
    p.limb([0.1, 0.5, 0], [0.42, 1.1, 0], 0.035, 0.035, '#a8743c', 7);
    p.ball([0.45, 1.15, 0], [0.12, 0.16, 0.12], '#ffb52e');
    p.tuft([0.45, 1.05, 0], [0, -1, 0], 0.3, 0.06, '#ffc94a');
    return done(p);
  },
  platano() {
    const p = new Part();
    for (const s of [-1, 0, 1]) {
      let a = null;
      for (let i = 0; i <= 6; i++) {
        const u = i / 6;
        const b = [s * (0.1 + 0.16 * Math.sin(u * 3)), 0.9 - u * 0.85, 0.42 * Math.sin(u * 2.8) - 0.1];
        if (a) p.limb(a, b, 0.05 + 0.075 * Math.sin((u - 0.16) * 3), 0.05 + 0.075 * Math.sin(u * 3), i === 6 ? '#6a4a1a' : '#ffe02e', 9);
        a = b;
      }
    }
    p.ball([0, 0.93, -0.1], [0.12, 0.08, 0.08], '#6f7f2a');
    return done(p);
  },
  queso() {
    const p = new Part();
    p.add(cyl(0.46, 0.46, 0.36, 28), (v) => (Math.abs(v.y - 0.2) > 0.15 ? '#fff6dc' : '#e8742e'), { p: [0, 0.2, 0] });
    p.add(cyl(0.455, 0.455, 0.012, 28), '#fffbea', { p: [0, 0.385, 0] });
    return done(p);
  },
  botella() {
    const p = new Part();
    p.add(cyl(0.2, 0.2, 0.75, 18), '#1f6b3a', { p: [0, 0.38, 0] });
    p.add(cyl(0.07, 0.2, 0.22, 18), '#1f6b3a', { p: [0, 0.86, 0] });
    p.add(cyl(0.07, 0.07, 0.3, 14), '#2a8048', { p: [0, 1.1, 0] });
    p.add(cyl(0.085, 0.085, 0.14, 14), '#d8243c', { p: [0, 1.24, 0] });
    p.add(cyl(0.205, 0.205, 0.3, 18), '#fff3d0', { p: [0, 0.4, 0] });
    p.ball([0, 0.4, 0.2], [0.09, 0.09, 0.02], '#a8182f');
    return done(p);
  },
  timple() {
    const p = new Part();
    p.ball([0, 0.36, 0], [0.33, 0.36, 0.15], '#c9702e', [0, 0, 0], 22);
    p.ball([0, 0.72, 0], [0.24, 0.24, 0.13], '#c9702e', [0, 0, 0], 20);
    p.ball([0, 0.36, 0.06], [0.29, 0.32, 0.12], '#f0b868', [0, 0, 0], 20);
    p.ball([0, 0.72, 0.05], [0.2, 0.2, 0.11], '#f0b868', [0, 0, 0], 18);
    p.ball([0, 0.55, 0.16], [0.1, 0.1, 0.02], '#2a140a');
    p.add(box(0.1, 0.8, 0.06), '#4a2a17', { p: [0, 1.25, 0.07] });
    p.add(box(0.18, 0.22, 0.07), '#2a140a', { p: [0, 1.7, 0.05], r: [-0.2, 0, 0] });
    for (const x of [-0.03, 0, 0.03]) p.add(box(0.008, 1.3, 0.01), '#ffffff', { p: [x, 0.95, 0.2] });
    return done(p);
  },
  silla() {
    const p = new Part();
    const w = '#2f8fd0';
    for (const x of [-0.36, 0.36]) {
      p.limb([x, 0, 0.36], [x, 0.72, 0.36], 0.05, 0.05, w);
      p.limb([x, 0, -0.36], [x, 1.7, -0.42], 0.055, 0.045, w);
    }
    p.add(box(0.86, 0.1, 0.84), '#f0c869', { p: [0, 0.74, 0] });
    for (let i = 0; i < 3; i++) p.add(box(0.72, 0.14, 0.05), i % 2 ? '#ffd23f' : w, { p: [0, 1.05 + i * 0.25, -0.4] });
    for (const y of [0.25, 0.45]) p.add(box(0.72, 0.05, 0.05), w, { p: [0, y, 0.36] });
    return done(p);
  },
  barril() {
    const p = new Part();
    p.add(blob((v) => v.set(v.x * 0.62, v.y * 0.72 + 0.7, v.z * 0.62), 26, 16), (v) => (Math.floor(((Math.atan2(v.x, v.z) + Math.PI) / TAU) * 14.99) % 2 ? '#a8662e' : '#8a4f22'));
    for (const y of [0.3, 0.55, 0.88, 1.12]) p.add(torus(0.62 * Math.sqrt(1 - ((y - 0.7) / 0.72) ** 2) + 0.01, 0.035), '#3a3a48', { p: [0, y, 0], r: [HALF, 0, 0] });
    p.add(cyl(0.36, 0.36, 0.05, 20), '#c98a4a', { p: [0, 1.33, 0] });
    p.ball([0, 0.7, 0.61], 0.08, '#ffd23f');
    return done(p);
  },
  cabra() {
    const p = new Part();
    const f = '#fff3e0';
    p.ball([0, 0.86, 0], [0.34, 0.36, 0.62], (v) => (v.z < -0.1 ? '#b8622a' : f), [0, 0, 0], 20);
    four(p, 0.75, 0.2, 0.4, 0.09, f, '#3a2418');
    p.limb([0, 1, 0.48], [0, 1.4, 0.72], 0.19, 0.15, f, 12);
    p.ball([0, 1.5, 0.86], [0.18, 0.18, 0.29], f, [0.25, 0, 0]);
    p.ball([0, 1.42, 1.1], [0.11, 0.1, 0.09], '#e8a08a');
    eyes(p, 0.15, 1.6, 0.92, 0.075);
    p.tuft([0, 1.34, 1.02], [0, -1, 0], 0.34, 0.08, '#b8622a');
    for (const s of [-1, 1]) {
      p.ball([s * 0.27, 1.5, 0.72], [0.15, 0.05, 0.08], '#b8622a', [0, 0, -s * 0.5]);
      p.limb([s * 0.08, 1.64, 0.78], [s * 0.14, 1.95, 0.6], 0.055, 0.045, '#5a4636', 8);
      p.limb([s * 0.14, 1.95, 0.6], [s * 0.2, 2.02, 0.32], 0.045, 0.02, '#5a4636', 8);
    }
    p.tuft([0, 1.05, -0.58], [0, 1, -0.7], 0.3, 0.09, f);
    p.add(torus(0.18, 0.035), '#d8243c', { p: [0, 1.18, 0.6], r: [0.9, 0, 0] });
    p.ball([0, 1.02, 0.78], 0.085, '#ffd23f');
    return done(p);
  },
  turista() {
    // Guiri colorado como un langostino, en su hamaca de rayas.
    const p = new Part();
    const cloth = (v) => (Math.floor(v.x * 5 + 40) % 2 ? '#ffffff' : '#2fb8c9');
    p.add(new THREE.BoxGeometry(1.1, 0.08, 1.5, 11, 1, 1), cloth, { p: [0, 0.48, 0.35] });
    p.add(new THREE.BoxGeometry(1.1, 0.08, 1.15, 11, 1, 1), cloth, { p: [0, 0.88, -0.72], r: [0.8, 0, 0] });
    for (const x of [-0.52, 0.52]) {
      p.limb([x, 0, 1], [x, 0.5, 0.95], 0.045, 0.045, '#e8e8f0');
      p.limb([x, 0, -0.45], [x, 1.32, -1.15], 0.045, 0.045, '#e8e8f0');
    }
    const c = '#ff8068';
    p.ball([0, 0.86, -0.18], [0.36, 0.3, 0.5], c, [0.5, 0, 0], 18);
    p.ball([0, 0.72, 0.28], [0.34, 0.2, 0.26], (v) => (Math.sin(v.x * 19) * Math.sin(v.z * 19) > 0.3 ? '#fff3c4' : '#7a3fd0'), [0, 0, 0], 18);
    p.ball([0, 1.42, -0.66], [0.25, 0.27, 0.25], c, [0, 0, 0], 18);
    for (const s of [-1, 1]) {
      p.limb([s * 0.15, 0.68, 0.35], [s * 0.17, 0.64, 1.02], 0.12, 0.08, c);
      p.ball([s * 0.17, 0.7, 1.1], [0.08, 0.16, 0.06], '#ffffff');
      p.limb([s * 0.34, 1.05, -0.35], [s * 0.52, 0.72, 0.1], 0.09, 0.07, c);
      p.ball([s * 0.1, 1.47, -0.42], [0.095, 0.07, 0.04], '#17101c');
    }
    p.ball([0, 1.38, -0.41], [0.05, 0.05, 0.06], '#ffffff');
    p.ball([0, 1.28, -0.44], [0.08, 0.035, 0.03], '#7a1f2e');
    p.add(cyl(0.4, 0.42, 0.04, 22), '#f7d98a', { p: [0, 1.62, -0.7], r: [-0.3, 0, 0] });
    p.ball([0, 1.7, -0.74], [0.24, 0.16, 0.24], '#f7d98a');
    p.add(cyl(0.09, 0.06, 0.24, 12), '#ffb52e', { p: [0.55, 0.9, 0.14] });
    return done(p);
  },
  burro() {
    const p = new Part();
    const f = '#8d8a9c';
    p.ball([0, 1.2, 0], [0.45, 0.46, 0.88], f, [0, 0, 0], 20);
    four(p, 1.05, 0.27, 0.6, 0.12, f, '#2a2430');
    p.limb([0, 1.4, 0.7], [0, 1.95, 1.05], 0.26, 0.2, f, 12);
    p.ball([0, 2.02, 1.3], [0.22, 0.22, 0.4], f, [0.3, 0, 0], 16);
    p.ball([0, 1.9, 1.62], [0.19, 0.17, 0.15], '#f3efe6');
    p.add(box(0.2, 0.08, 0.05), '#ffffff', { p: [0, 1.84, 1.76] });
    eyes(p, 0.18, 2.17, 1.34, 0.09);
    for (const s of [-1, 1]) {
      p.ball([s * 0.17, 2.5, 1.02], [0.08, 0.36, 0.1], f, [-0.2, 0, -s * 0.25]);
      p.add(box(0.36, 0.5, 0.7), '#c98a4a', { p: [s * 0.55, 1.15, -0.05] });
      for (let k = 0; k < 4; k++) p.ball([s * 0.55, 1.45, -0.28 + k * 0.16], 0.12, k % 2 ? '#ff9f1c' : '#e8423a', [0, 0, 0], 8);
    }
    for (let k = 0; k < 6; k++) p.tuft([0, 1.7 + k * 0.11, 0.66 + k * 0.08], [0, 1, -0.6], 0.26, 0.07, '#2a2430');
    p.ball([0, 1.5, -0.05], [0.42, 0.22, 0.5], (v) => ['#e8303f', '#ffd23f', '#2f78f0', '#fff6e0'][Math.floor((v.z + 2) * 8) % 4], [0, 0, 0], 22);
    p.limb([0, 1.35, -0.84], [0, 0.75, -1.02], 0.05, 0.03, f, 7);
    p.ball([0, 0.68, -1.03], [0.07, 0.14, 0.07], '#2a2430');
    return done(p);
  },
  carreta() {
    const p = new Part();
    const wood = (v) => (Math.floor(v.x * 6 + 30) % 2 ? '#c9803e' : '#b06a2e');
    p.add(new THREE.BoxGeometry(1.7, 0.14, 2.6, 10, 1, 1), wood, { p: [0, 0.95, 0] });
    for (const s of [-1, 1]) {
      p.add(box(0.09, 0.5, 2.6), s > 0 ? '#e8423a' : '#2fae6a', { p: [s * 0.85, 1.25, 0] });
      p.add(torus(0.72, 0.09, 26), '#6a3a1a', { p: [s * 1, 0.75, 0], r: [0, HALF, 0] });
      p.ball([s * 1, 0.75, 0], 0.15, '#ffd23f');
      for (let k = 0; k < 4; k++) p.add(box(0.07, 1.4, 0.08), '#e8b04a', { p: [s * 1, 0.75, 0], r: [(k * Math.PI) / 4, 0, 0] });
      p.limb([s * 0.5, 0.95, 1.2], [s * 0.3, 0.35, 2.3], 0.06, 0.05, '#6a3a1a');
    }
    // Arco de flores y carga de papas, pan y calabazas.
    for (let k = 0; k <= 12; k++) {
      const a = (k / 12) * Math.PI;
      p.ball([Math.cos(a) * 0.85, 1.4 + Math.sin(a) * 1.15, -0.9], 0.16, ['#ff4d6d', '#ffd23f', '#ffffff', '#4fc24a'][k % 4], [0, 0, 0], 8);
    }
    for (let k = 0; k < 14; k++) p.ball([Math.cos(k * 2.4) * 0.55, 1.15 + (k % 3) * 0.14, 0.25 + Math.sin(k * 2.4) * 0.8], 0.24, ['#ff9f1c', '#d8a860', '#7fbf4a'][k % 3], [0, 0, 0], 10);
    return done(p);
  },
};

/** Cucharada de miel ya caída: una manta gorda que se ciñe a la bola y chorrea. */
export function honeySplat() {
  const [rings, around, R] = [12, 60, 1.62]; // R: radio de la bola, visto desde la cucharada
  const edge = (a) => 0.62 + 0.34 * Math.max(0, Math.sin(a * 5 + 0.6)) ** 2 * (0.7 + 0.3 * Math.sin(a * 2)) + 0.05 * Math.sin(a * 3);
  const pos = [0, 0.17, 0];
  const idx = [];
  for (let j = 1; j <= rings; j++) {
    const u = j / rings;
    for (let i = 0; i < around; i++) {
      const a = (i / around) * TAU;
      const d = edge(a) * u;
      const drop = edge(a) > 0.8 ? 0.06 * Math.exp(-(((u - 0.85) / 0.12) ** 2)) : 0; // gota al final del chorro
      const y = Math.sqrt(R * R - d * d) - R + 0.17 * Math.sqrt(Math.max(0, 1 - u ** 5)) + drop - (j === rings ? 0.1 : 0);
      pos.push(Math.cos(a) * d, y, Math.sin(a) * d);
      const n = (i + 1) % around;
      const [p, q] = [1 + (j - 1) * around, 1 + (j - 2) * around];
      if (j === 1) idx.push(0, p + n, p + i);
      else idx.push(q + i, q + n, p + i, q + n, p + n, p + i);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(pos.flatMap((_, i) => (i % 3 ? [] : [1, 0.42, 0.02])), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Bola de gofio de radio 1, con bultos y motitas. */
export function dough() {
  const g = new THREE.IcosahedronGeometry(1, 16);
  const a = g.attributes.position;
  const nor = g.attributes.normal;
  const col = [];
  const low = (v) => Math.sin(v.x * 5 + v.y * 3) * Math.sin(v.y * 6 + 1) * Math.sin(v.z * 5 + 2);
  const mid = (v) => Math.sin(v.x * 17 + 3) * Math.sin(v.y * 19) * Math.sin(v.z * 16 + 1);
  const bump = (v) => 1 + low(v) * 0.05 + mid(v) * 0.024;
  const [v, e, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Color()];
  for (let i = 0; i < a.count; i++) {
    v.fromBufferAttribute(a, i).normalize();
    // Normal a partir de los bultos: así no se notan las caras.
    const f = bump(v);
    const d = ['x', 'y', 'z'].map((k) => (bump(e.copy(v).setComponent('xyz'.indexOf(k), v[k] + 0.01)) - f) / 0.01);
    e.set(...d).addScaledVector(v, -e.dot(v));
    nor.setXYZ(i, ...e.multiplyScalar(-1).add(v).normalize().toArray());
    a.setXYZ(i, v.x * f, v.y * f, v.z * f);
    const q = hash(Math.round(v.x * 34), Math.round(v.y * 34), Math.round(v.z * 34));
    c.set(q > 0.94 ? '#ffe9b4' : q < 0.07 ? '#8f5a24' : '#d39a4c').multiplyScalar(0.92 + low(v) * 0.2 + mid(v) * 0.16);
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** Montoncito de gofio. */
export function mound() {
  const p = new Part();
  p.add(blob((v) => v.set(v.x * 0.42 * (1 - Math.max(0, v.y) * 0.35), Math.max(0, v.y) * 0.3, v.z * 0.42 * (1 - Math.max(0, v.y) * 0.35)), 12, 8), (v) => (v.y > 0.2 ? '#ffd98a' : '#e6a03c'));
  return done(p);
}

export function pigeon() {
  const p = new Part();
  p.ball([0, 0, 0], [0.16, 0.16, 0.28], '#8f98b8', [0, 0, 0], 12);
  p.ball([0, 0.16, 0.2], 0.12, '#5f6a96');
  p.tuft([0, 0.15, 0.3], [0, -0.2, 1], 0.12, 0.035, '#ff9f1c');
  eyes(p, 0.085, 0.19, 0.24, 0.035);
  for (const s of [-1, 1]) p.ball([s * 0.32, 0.06, -0.02], [0.24, 0.03, 0.14], '#c3cade', [0, 0, s * 0.35]);
  p.ball([0, 0, -0.32], [0.1, 0.02, 0.14], '#4a5478');
  return done(p);
}

/** Detalles que se llevan encima. Mirando a +Z, en el hueco que toque. */
export const EXTRAS = {
  timple: ['upper', () => THINGS.timple().scale(0.8, 0.8, 0.8).translate(0, -0.75, 0).rotateZ(0.6).rotateY(Math.PI).translate(0, 0.35, -0.34)],
  manta(color) {
    const p = new Part();
    p.add(new THREE.CylinderGeometry(0.24, 0.62, 0.82, 34, 8, true), (v) => (Math.abs(v.y - 0.02) < 0.05 || Math.abs(v.y - 0.16) < 0.03 ? '#2f6fd0' : v.y > 0.55 ? color : '#fff8ea'), { p: [0, 0.3, -0.06], s: [1, 1, 0.8] });
    return ['upper', () => done(p)];
  },
  racimo() {
    const p = new Part();
    p.limb([0, 0.75, -0.3], [0, -0.05, -0.45], 0.04, 0.03, '#6f9540');
    for (let k = 0; k < 20; k++) {
      const a = k * 1.26;
      const y = 0.6 - Math.floor(k / 5) * 0.17;
      p.ball([Math.cos(a) * 0.15, y, -0.4 + Math.sin(a) * 0.13], [0.06, 0.14, 0.06], k % 4 ? '#ffe02e' : '#c9d83a', [0, 0, Math.cos(a) * 0.5], 8);
    }
    return ['upper', () => done(p)];
  },
  gallina() {
    const p = new Part();
    p.ball([0, 0.95, -0.02], [0.2, 0.18, 0.26], '#ffffff', [-0.2, 0, 0], 16);
    p.ball([0, 1.18, 0.17], 0.12, '#ffffff');
    p.tuft([0, 1.17, 0.27], [0, -0.1, 1], 0.14, 0.045, '#ffa41b');
    for (let k = 0; k < 3; k++) p.ball([0, 1.31 - Math.abs(k - 1) * 0.02, 0.1 + k * 0.07], 0.05, '#e8242f', [0, 0, 0], 8);
    p.ball([0, 1.07, 0.27], [0.03, 0.06, 0.03], '#e8242f');
    eyes(p, 0.09, 1.21, 0.22, 0.035);
    for (const x of [-0.5, 0, 0.5]) p.tuft([0, 1, -0.2], [x, 1, -0.8], 0.3, 0.09, '#dfe6ee');
    return ['head', () => done(p)];
  },
  flor() {
    const p = new Part();
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * TAU;
      const c = [Math.cos(a) * 0.3, 0.6, Math.sin(a) * 0.3];
      for (let j = 0; j < 5; j++) p.ball([c[0] + Math.cos(j * 1.256) * 0.055, c[1] + 0.02, c[2] + Math.sin(j * 1.256) * 0.055], [0.05, 0.035, 0.05], ['#ff4d8d', '#ffd23f', '#ff8a3d', '#ffffff'][k % 4], [0, 0, 0], 7);
      p.ball([c[0], c[1] + 0.05, c[2]], 0.035, '#ffd23f', [0, 0, 0], 7);
    }
    return ['head', () => done(p)];
  },
  gafas(color) {
    const p = new Part();
    for (const s of [-1, 1]) {
      p.ball([s * 0.115, 0.345, 0.255], [0.115, 0.085, 0.035], '#16161f', [0, 0, 0], 14);
      p.add(torus(0.1, 0.017, 18), color, { p: [s * 0.115, 0.345, 0.27], s: [1.12, 0.85, 1] });
      p.limb([s * 0.22, 0.36, 0.23], [s * 0.28, 0.36, 0], 0.016, 0.016, color, 6);
    }
    return ['head', () => done(p)];
  },
};

/** Vecina o vecino de la romería, sencillo: se repiten a docenas. */
export function fan(she, c1, c2, skin) {
  const p = new Part();
  if (she) p.add(cyl(0.2, 0.52, 0.9, 18), (v) => [c1, '#fff6e6', c2, '#1b1420'][Math.floor(((Math.atan2(v.x, v.z) + Math.PI) / TAU) * 11.99) % 4], { p: [0, 0.45, 0] });
  else for (const s of [-1, 1]) p.limb([s * 0.14, 0, 0], [s * 0.13, 0.85, 0], 0.1, 0.13, '#fff6e6');
  p.ball([0, 1.12, 0], [0.28, 0.36, 0.2], she ? c1 : '#3a2320', [0, 0, 0], 14);
  p.ball([0, 0.85, 0], [0.28, 0.1, 0.21], c2, [0, 0, 0], 12);
  p.ball([0, 1.68, 0], [0.24, 0.26, 0.23], skin, [0, 0, 0], 14);
  eyes(p, 0.09, 1.72, 0.19, 0.05);
  p.ball([0, 1.58, 0.2], [0.09, 0.05, 0.04], '#7a1f2e');
  for (const s of [-1, 1]) {
    p.limb([s * 0.26, 1.35, 0], [s * 0.55, 1.95, 0.1], 0.085, 0.06, '#fffaf0');
    p.ball([s * 0.57, 2, 0.1], 0.08, skin);
  }
  p.add(cyl(0.38, 0.38, 0.03, 20), she ? '#f7d98a' : '#241a1c', { p: [0, 1.88, 0] });
  p.add(cyl(0.18, 0.21, 0.2, 18), she ? '#f7d98a' : '#2e2225', { p: [0, 1.98, 0] });
  return done(p);
}

export function pine() {
  const p = new Part();
  p.limb([0, 0, 0], [0.1, 4.6, 0], 0.26, 0.12, '#6b4128', 9);
  for (let k = 0; k < 15; k++) {
    const a = k * 2.4;
    const u = k / 15;
    const r = 1.5 * (1 - u) + 0.25;
    p.ball([Math.cos(a) * r, 2.3 + u * 3.5, Math.sin(a) * r], [0.85 - u * 0.3, 0.42, 0.85 - u * 0.3], ['#2f7a3f', '#3f9448', '#256a38'][k % 3], [0, a, 0.2], 8);
  }
  p.ball([0.1, 6, 0], [0.45, 0.6, 0.45], '#4aa050', [0, 0, 0], 8);
  return done(p);
}

export function church() {
  const p = new Part();
  const w = '#fffaf0';
  const stone = '#7a5a4a';
  p.add(box(9, 6, 8), w, { p: [0, 3, 0] });
  p.add(cyl(0.01, 5.4, 2.6, 4), '#c9583a', { p: [0, 7.3, 0], r: [0, Math.PI / 4, 0], s: [1.3, 1, 1.12] });
  p.add(box(3.2, 11, 3.2), w, { p: [-5.6, 5.5, 1.6] });
  for (const y of [0.4, 7.4, 10.9]) p.add(box(3.5, 0.35, 3.5), stone, { p: [-5.6, y, 1.6] });
  for (const sx of [-1, 1]) p.add(box(0.4, 11, 0.4), stone, { p: [-5.6 + sx * 1.5, 5.5, 3.2] });
  p.add(box(1.2, 2, 0.3), '#3a2a2a', { p: [-5.6, 9.1, 3.15] });
  p.ball([-5.6, 9, 3.3], [0.42, 0.5, 0.42], '#ffc93a');
  p.add(cyl(0.01, 2.2, 2.6, 4), '#c9583a', { p: [-5.6, 12.4, 1.6], r: [0, Math.PI / 4, 0] });
  p.add(box(2.2, 3.4, 0.3), '#7a4a26', { p: [0, 1.7, 4] });
  p.add(cyl(1.1, 1.1, 0.3, 24), '#7a4a26', { p: [0, 3.4, 4], r: [HALF, 0, 0] });
  p.add(torus(1.3, 0.2, 24), stone, { p: [0, 3.4, 4.1] });
  for (const s of [-1, 1]) p.add(box(0.4, 3.4, 0.4), stone, { p: [s * 1.3, 1.7, 4.1] });
  p.add(torus(0.6, 0.16, 20), stone, { p: [0, 5.6, 4.05] });
  p.add(cyl(0.58, 0.58, 0.1, 20), '#3f8fd0', { p: [0, 5.6, 4.05], r: [HALF, 0, 0] });
  return done(p);
}

/** Muros de piedra, bancos y troncos: siempre con su franja roja y blanca. */
export function barrier(hw, kind) {
  const p = new Part();
  const stripe = (v) => (Math.floor((v.x + 20) * 2) % 2 ? '#f03a3a' : '#ffffff');
  if (kind === 'banco') {
    p.add(new THREE.BoxGeometry(hw * 2, 0.14, 0.75, Math.ceil(hw * 4), 1, 1), stripe, { p: [0, 0.62, 0] });
    p.add(new THREE.BoxGeometry(hw * 2, 0.5, 0.12, Math.ceil(hw * 4), 1, 1), stripe, { p: [0, 1.05, 0.34], r: [0.15, 0, 0] });
    for (const s of [-1, 1]) p.add(box(0.14, 0.6, 0.7), '#3a2f4a', { p: [s * (hw - 0.2), 0.3, 0] });
    return done(p);
  }
  const n = Math.round(hw * 2.2);
  for (let j = 0; j < 3; j++) for (let i = 0; i < n; i++) {
    const x = (((i + 0.5 + (j % 2) * 0.3) / n) * 2 - 1) * (hw - 0.15);
    p.add(new THREE.DodecahedronGeometry(0.42, 0), shade(['#8a8494', '#a09aa8', '#716b7c'][(i * 3 + j) % 3], (i % 2) * 0.08), { p: [x, 0.25 + j * 0.36, (hash(i, j, 1) - 0.5) * 0.2], r: [i, j * 2, i * j], s: [1.05, 0.72, 0.95] });
  }
  p.add(new THREE.BoxGeometry(hw * 2, 0.2, 0.8, Math.ceil(hw * 4), 1, 1), stripe, { p: [0, 1.28, 0] });
  return done(p);
}

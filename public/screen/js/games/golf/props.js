// Modelos del minigolf: cada función devuelve una geometría con colores por
// vértice, lista para dibujarse suelta o repetida.
import * as THREE from '/vendor/three.module.js';
import { Part } from '../cabras/models.js';

const TAU = Math.PI * 2;
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const cyl = (a, b, h, n = 14) => new THREE.CylinderGeometry(a, b, h, n);
const cone = (r, h, n = 12) => new THREE.ConeGeometry(r, h, n);
const done = (p) => p.finish(null, [0, 0, 0], null).geometry;

export function palm() {
  const p = new Part();
  let a = [0, 0, 0];
  for (let i = 1; i <= 8; i++) {
    const b = [0.09 * i * i * 0.16, i * 0.55, 0];
    p.limb(a, b, 0.24 - i * 0.013, 0.21 - i * 0.013, i % 2 ? '#9a6b3f' : '#7f5632', 9);
    a = b;
  }
  for (let k = 0; k < 11; k++) {
    const an = (k / 11) * TAU + (k % 2) * 0.2;
    const up = k % 2 ? 0.75 : 0.25;
    let q = a;
    for (let i = 1; i <= 6; i++) {
      const u = i / 6;
      const n = [a[0] + Math.cos(an) * 2.3 * u, a[1] + up * Math.sin(u * 2.4) - u * u * 1.15, a[2] + Math.sin(an) * 2.3 * u];
      p.limb(q, n, 0.045, 0.03, '#4c8f3a', 5);
      for (const s of [-1, 1]) p.tuft(n, [Math.cos(an + s * 1.05), -0.35, Math.sin(an + s * 1.05)], 0.75 * (1.15 - u * 0.5), 0.1, k % 3 ? '#3fae4a' : '#66cc55');
      q = n;
    }
  }
  for (let k = 0; k < 5; k++) p.ball([a[0] + Math.cos(k * 1.3) * 0.22, a[1] - 0.15, Math.sin(k * 1.3) * 0.22], 0.16, '#e8923a', [0, 0, 0], 8);
  return done(p);
}

export function umbrella(c1, c2) {
  const p = new Part();
  p.add(cyl(0.05, 0.05, 2.3, 8), '#f4efe6', { p: [0, 1.15, 0] });
  p.add(cone(1.5, 0.75, 16), (v) => (Math.floor(((Math.atan2(v.z, v.x) + Math.PI) / TAU) * 15.99) % 2 ? c1 : c2), { p: [0, 2.35, 0] });
  p.ball([0, 2.76, 0], 0.09, c1);
  // Tumbona y toalla.
  p.add(box(0.75, 0.1, 1.7), c1, { p: [1.3, 0.32, 0.3], r: [0, 0.2, 0] });
  p.add(box(0.75, 0.1, 0.8), '#ffffff', { p: [1.12, 0.6, -0.8], r: [0.75, 0.2, 0] });
  for (const [x, z] of [[-0.3, -0.6], [0.3, -0.6], [-0.3, 0.7], [0.3, 0.7]]) p.add(cyl(0.035, 0.035, 0.32, 6), '#b98a5a', { p: [1.3 + x, 0.16, 0.3 + z] });
  return done(p);
}

export function house(wall, trim, floors = 2, lit = false) {
  const p = new Part();
  const h = floors * 1.7;
  p.add(box(3, h, 2.4), wall, { p: [0, h / 2, 0] });
  p.add(box(3.24, 0.2, 2.64), trim, { p: [0, h + 0.1, 0] });
  p.add(box(3.06, 0.3, 2.46), trim, { p: [0, 0.15, 0] });
  const glass = lit ? '#ffe08a' : '#35506e';
  for (let f = 0; f < floors; f++) {
    for (const x of [-0.95, 0, 0.95]) {
      if (f === 0 && x === 0) {
        p.add(box(0.7, 1.25, 0.1), '#7a4a26', { p: [0, 0.62, 1.22] });
        p.ball([0.22, 0.62, 1.29], 0.05, '#ffd23f', [0, 0, 0], 6);
        continue;
      }
      const y = f * 1.7 + 0.95;
      p.add(box(0.62, 0.86, 0.08), '#ffffff', { p: [x, y, 1.21] });
      p.add(box(0.46, 0.7, 0.08), glass, { p: [x, y, 1.24] });
      for (const s of [-1, 1]) p.add(box(0.17, 0.82, 0.07), trim, { p: [x + s * 0.4, y, 1.24] });
      if (f > 0) {
        // Balcón canario de madera con flores.
        p.add(box(0.95, 0.34, 0.34), '#8a5a30', { p: [x, y - 0.5, 1.38] });
        for (let k = 0; k < 4; k++) p.ball([x - 0.33 + k * 0.22, y - 0.28, 1.44], 0.1, ['#ff4d6d', '#ff9f1c', '#ff7ac0'][k % 3], [0, 0, 0], 6);
      }
    }
  }
  // Tejado de teja.
  for (let k = 0; k < 7; k++) p.add(cyl(0.17, 0.17, 2.5, 7), k % 2 ? '#d9623f' : '#c04f33', { p: [-1.2 + k * 0.4, h + 0.26, 0], r: [Math.PI / 2, 0, 0] });
  return done(p);
}

export function boat(hull) {
  const p = new Part();
  const g = new THREE.SphereGeometry(1, 20, 12, 0, TAU, Math.PI / 2, Math.PI / 2);
  p.add(g, (v) => (v.y > -0.16 ? '#ffffff' : hull), { s: [0.62, 0.62, 1.7], p: [0, 0.35, 0] });
  p.add(cyl(0.6, 0.6, 0.06, 20), '#c99a5b', { p: [0, 0.33, 0], s: [1, 1, 2.75] });
  p.add(box(0.95, 0.09, 0.28), '#a8743c', { p: [0, 0.42, -0.3] });
  p.add(cyl(0.05, 0.05, 2.2, 7), '#8a5a30', { p: [0, 1.4, 0.35] });
  p.add(cone(0.7, 1.6, 3), '#fff6e0', { p: [0, 1.65, -0.05], s: [0.08, 1, 1] });
  return done(p);
}

/** Torre de molino; las aspas van aparte para que giren. */
export function mill() {
  const p = new Part();
  p.add(cyl(1.35, 1.85, 4.6, 22), (v) => (v.y < 0.7 ? '#a56a48' : '#fff8ec'), { p: [0, 2.3, 0] });
  p.add(cyl(1.5, 1.5, 0.22, 22), '#8a5230', { p: [0, 4.65, 0] });
  p.add(cone(1.62, 1.5, 22), '#9c4a30', { p: [0, 5.5, 0] });
  p.add(box(0.85, 1.5, 0.3), '#2f7f86', { p: [0, 0.8, 1.72], r: [-0.1, 0, 0] });
  for (const y of [2.5, 3.7]) p.add(box(0.5, 0.6, 0.3), '#2f7f86', { p: [0, y, 1.48 - (y - 2.5) * 0.12], r: [-0.1, 0, 0] });
  p.add(cyl(0.16, 0.16, 1.2, 10), '#6b3f22', { p: [0, 4.3, 1.75], r: [Math.PI / 2, 0, 0] });
  return done(p);
}

export function sails(len, wood = '#7a4a26', cloth = '#fff6e0', cloth2 = '#e8503a') {
  const p = new Part();
  p.ball([0, 0, 0], 0.3, '#ffd23f');
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    p.limb([0, 0, 0], [c * len, s * len, 0], 0.075, 0.055, wood, 7);
    const m = len * 0.6;
    p.add(box(len * 0.7, 0.62, 0.05), k % 2 ? cloth2 : cloth, { p: [c * m - s * 0.33, s * m + c * 0.33, 0.02], r: [0, 0, a] });
    for (let q = 0; q < 5; q++) p.add(box(0.035, 0.66, 0.08), wood, { p: [c * len * (0.28 + q * 0.16) - s * 0.33, s * len * (0.28 + q * 0.16) + c * 0.33, 0.03], r: [0, 0, a] });
  }
  return done(p);
}

export function banana() {
  const p = new Part();
  p.limb([0, 0, 0], [0.05, 1.9, 0], 0.24, 0.15, '#7fa84a', 10);
  for (let k = 0; k < 5; k++) p.limb([0.02, 0.3 * k, 0], [0.03, 0.3 * k + 0.34, 0], 0.26 - k * 0.02, 0.22 - k * 0.02, k % 2 ? '#8fb553' : '#6f9540', 10);
  for (let k = 0; k < 9; k++) {
    const an = k * 2.4;
    const L = 1.9 + (k % 3) * 0.25;
    const pts = [];
    for (let i = 0; i <= 6; i++) {
      const u = i / 6;
      pts.push([Math.cos(an) * L * u, 1.85 + Math.sin(u * 2.5) * (1.1 + (k % 2) * 0.35) - u * u * 0.7, Math.sin(an) * L * u]);
    }
    for (let i = 0; i < 6; i++) {
      const w = 0.42 * Math.sin(((i + 0.8) / 6.6) * Math.PI);
      const [a, b] = [pts[i], pts[i + 1]];
      const mid = a.map((v, q) => (v + b[q]) / 2);
      const slope = Math.atan2(b[1] - a[1], Math.hypot(b[0] - a[0], b[2] - a[2]));
      for (const s of [-1, 1]) p.add(box(L / 5.4, 0.03, w), (i + k) % 2 ? '#4fc24a' : '#3aa840', { p: [mid[0] - Math.sin(an) * s * w * 0.45, mid[1] - 0.05, mid[2] + Math.cos(an) * s * w * 0.45], r: [s * 0.35, -an, slope, 'YZX'] });
      p.limb(a, b, 0.035, 0.03, '#b5dd6a', 5);
    }
  }
  // Piña de plátanos.
  p.limb([0.1, 1.9, 0.1], [0.45, 1.35, 0.45], 0.05, 0.04, '#6f9540', 6);
  for (let k = 0; k < 14; k++) p.ball([0.45 + Math.cos(k * 1.26) * 0.17, 1.62 - Math.floor(k / 5) * 0.2, 0.45 + Math.sin(k * 1.26) * 0.17], [0.055, 0.14, 0.055], k % 4 ? '#ffe14a' : '#d8e04a', [0, 0, 0], 7);
  p.ball([0.45, 0.98, 0.45], [0.1, 0.17, 0.1], '#8a2f5a', [0, 0, 0], 8);
  return done(p);
}

export function pineapple() {
  const p = new Part();
  p.add(new THREE.SphereGeometry(1, 26, 20), (v) => ((Math.floor(v.y * 6 + Math.atan2(v.z, v.x) * 2.55) + Math.floor(v.y * 6 - Math.atan2(v.z, v.x) * 2.55)) % 2 ? '#ffb52e' : '#e88a1a'), { p: [0, 0.78, 0], s: [0.76, 0.86, 0.76] });
  for (let i = 0; i < 40; i++) {
    const y = 1 - (i / 39) * 1.7;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const a = i * 2.4;
    const d = [Math.cos(a) * r, y * 0.9, Math.sin(a) * r];
    p.tuft([d[0] * 0.74, 0.78 + d[1] * 0.93, d[2] * 0.74], d, 0.13, 0.05, '#8a5a1a');
  }
  for (let k = 0; k < 16; k++) p.tuft([0, 1.5, 0], [Math.cos(k * 2.4) * (0.2 + k * 0.05), 1, Math.sin(k * 2.4) * (0.2 + k * 0.05)], 0.95 - k * 0.025, 0.11, k % 2 ? '#3fae4a' : '#66cc55');
  return done(p);
}

export function drum(c1, c2) {
  const p = new Part();
  p.add(cyl(0.8, 0.7, 1.1, 24), (v) => (Math.floor(((Math.atan2(v.z, v.x) + Math.PI) / TAU) * 11.99 + v.y * 1.8) % 2 ? c1 : c2), { p: [0, 0.55, 0] });
  p.add(cyl(0.74, 0.74, 0.06, 24), '#fff8ec', { p: [0, 1.12, 0] });
  for (const y of [0.06, 1.08]) p.add(new THREE.TorusGeometry(0.8, 0.07, 8, 26), '#ffd23f', { p: [0, y, 0], r: [Math.PI / 2, 0, 0] });
  return done(p);
}

export function camel() {
  const p = new Part();
  const f = '#f6e6cc'; // claro, para que no se pierda en la arena
  const d = '#8a5632';
  p.ball([0, 1.35, 0], [0.42, 0.42, 0.85], f, [0, 0, 0], 20);
  p.ball([0, 1.72, -0.05], [0.3, 0.42, 0.4], d, [0, 0, 0], 16);
  p.limb([0, 1.4, 0.7], [0, 1.25, 1.1], 0.22, 0.16, f);
  p.limb([0, 1.25, 1.08], [0, 2.15, 1.35], 0.16, 0.12, f);
  p.ball([0, 1.26, 1.08], 0.165, f);
  p.ball([0, 2.2, 1.5], [0.17, 0.17, 0.33], f, [0.15, 0, 0]);
  p.ball([0, 2.12, 1.76], [0.12, 0.1, 0.12], '#d8a888');
  for (const s of [-1, 1]) {
    p.ball([s * 0.13, 2.3, 1.5], 0.065, '#ffffff', [0, 0, 0], 8);
    p.ball([s * 0.16, 2.3, 1.54], 0.035, '#1b1218', [0, 0, 0], 6);
    p.ball([s * 0.15, 2.36, 1.3], [0.04, 0.09, 0.05], d, [0, 0, 0], 7);
    for (const z of [-0.55, 0.55]) {
      p.limb([s * 0.24, 1.25, z], [s * 0.26, 0.6, z], 0.13, 0.08, f);
      p.limb([s * 0.26, 0.6, z], [s * 0.26, 0.06, z], 0.075, 0.07, d);
      p.ball([s * 0.26, 0.06, z + 0.04], [0.12, 0.07, 0.15], '#6b4326', [0, 0, 0], 8);
    }
  }
  p.limb([0, 1.4, -0.82], [0, 0.85, -1], 0.04, 0.03, d, 6);
  // Manta de rayas y silla inglesa de paseo.
  p.add(cyl(0.45, 0.45, 0.72, 20), (v) => ['#e8303f', '#ffd23f', '#2f78f0', '#fff6e0'][Math.floor((v.z + 1) * 9) % 4], { p: [0, 1.36, 0], r: [Math.PI / 2, 0, 0], s: [1, 1, 1] });
  return done(p);
}

export function crab() {
  const p = new Part();
  p.ball([0, 0.42, 0], [0.62, 0.3, 0.45], '#f0482e', [0, 0, 0], 18);
  p.ball([0, 0.52, -0.02], [0.5, 0.24, 0.36], '#ff7350', [0, 0, 0], 16);
  for (const s of [-1, 1]) {
    p.limb([s * 0.17, 0.6, 0.28], [s * 0.2, 0.95, 0.34], 0.035, 0.03, '#d63a22', 6);
    p.ball([s * 0.2, 1, 0.36], 0.12, '#ffffff', [0, 0, 0], 10);
    p.ball([s * 0.2, 1.01, 0.46], 0.055, '#1b1218', [0, 0, 0], 8);
    for (let k = 0; k < 3; k++) {
      p.limb([s * 0.5, 0.4, -0.25 + k * 0.2], [s * 0.88, 0.5, -0.36 + k * 0.28], 0.055, 0.045, '#d63a22', 6);
      p.limb([s * 0.88, 0.5, -0.36 + k * 0.28], [s * 1.02, 0.02, -0.42 + k * 0.32], 0.045, 0.02, '#a82a18', 6);
    }
    p.limb([s * 0.45, 0.45, 0.3], [s * 0.72, 0.62, 0.62], 0.08, 0.07, '#d63a22', 7);
    p.ball([s * 0.72, 0.74, 0.74], [0.2, 0.26, 0.16], '#f0482e', [0, 0, s * 0.3], 12);
    p.tuft([s * 0.66, 0.9, 0.76], [-s * 0.3, 1, 0], 0.26, 0.08, '#ffb09a');
    p.tuft([s * 0.8, 0.9, 0.76], [s * 0.35, 1, 0], 0.26, 0.08, '#ffb09a');
  }
  return done(p);
}

/** Gaviota con gorra del color del jugador. Las alas van aparte. */
export function gull(color) {
  const p = new Part();
  p.ball([0, 0, 0], [0.26, 0.25, 0.52], '#ffffff', [0, 0, 0], 18);
  p.ball([0, 0.2, 0.42], 0.22, '#ffffff', [0, 0, 0], 16);
  p.add(cone(0.085, 0.36, 8), '#ffa41b', { p: [0, 0.16, 0.76], r: [Math.PI / 2, 0, 0] });
  for (const s of [-1, 1]) {
    p.ball([s * 0.13, 0.27, 0.56], 0.065, '#ffe14a', [0, 0, 0], 8);
    p.ball([s * 0.15, 0.27, 0.61], 0.032, '#14090f', [0, 0, 0], 6);
    p.limb([s * 0.1, -0.2, -0.05], [s * 0.1, -0.42, -0.18], 0.025, 0.02, '#ffa41b', 5);
  }
  p.add(cone(0.24, 0.5, 4), '#c9d2de', { p: [0, 0.02, -0.65], r: [-Math.PI / 2, 0, 0], s: [1, 1, 0.3] });
  p.add(new THREE.SphereGeometry(0.225, 16, 8, 0, TAU, 0, Math.PI / 2), color, { p: [0, 0.29, 0.4] });
  p.add(cyl(0.2, 0.2, 0.035, 16), color, { p: [0, 0.31, 0.6], s: [0.9, 1, 1] });
  return done(p);
}
export function wing(s) {
  const p = new Part();
  p.ball([s * 0.42, 0, 0], [0.45, 0.05, 0.24], '#dfe6ee', [0, 0, 0], 12);
  p.ball([s * 0.95, 0, -0.06], [0.38, 0.04, 0.17], '#aab6c6', [0, -s * 0.2, 0], 12);
  p.ball([s * 1.28, 0, -0.13], [0.18, 0.035, 0.09], '#2a2f3a', [0, -s * 0.3, 0], 10);
  return done(p);
}

export function rocks(colors, n = 5, seed = 1) {
  const p = new Part();
  for (let i = 0; i < n; i++) {
    const h = (k) => Math.abs(Math.sin((i + 1) * k * 12.9898 + seed * 78.2)) % 1;
    const s = 0.35 + h(1.3) * 0.75;
    p.add(new THREE.DodecahedronGeometry(s, 0), colors[i % colors.length], { p: [(h(2.1) - 0.5) * 2, s * 0.35, (h(3.7) - 0.5) * 1.6], r: [h(5) * 6, h(7) * 6, 0], s: [1, 0.8, 1] });
  }
  return done(p);
}

export function cactus(c = '#4aa865') {
  const p = new Part();
  for (let k = 0; k < 9; k++) {
    const a = k * 2.4;
    const r = 0.12 + (k % 4) * 0.17;
    const h = 1.1 + ((k * 7) % 5) * 0.28;
    p.add(new THREE.CapsuleGeometry(0.15, h, 4, 8), k % 2 ? c : '#5fbf78', { p: [Math.cos(a) * r, h / 2 + 0.05, Math.sin(a) * r] });
    p.ball([Math.cos(a) * r, h + 0.24, Math.sin(a) * r], 0.08, '#ff5f8f', [0, 0, 0], 6);
  }
  return done(p);
}

export function lamp() {
  const p = new Part();
  p.add(cyl(0.07, 0.12, 3.4, 9), '#2a2540', { p: [0, 1.7, 0] });
  p.add(cyl(0.22, 0.28, 0.25, 10), '#2a2540', { p: [0, 0.12, 0] });
  p.add(cone(0.34, 0.25, 8), '#2a2540', { p: [0, 3.85, 0] });
  return done(p);
}

export function lighthouse() {
  const p = new Part();
  p.add(cyl(0.55, 0.95, 7, 20), '#e9dcc4', { p: [0, 3.5, 0] });
  p.add(cyl(0.9, 0.8, 0.22, 20), '#8a7a66', { p: [0, 7.1, 0] });
  p.add(cyl(0.4, 0.4, 0.8, 14), '#ffe9a0', { p: [0, 7.6, 0] });
  p.add(cone(0.6, 0.6, 14), '#c0392b', { p: [0, 8.3, 0] });
  p.add(box(4, 1.5, 2.4), '#f6efe0', { p: [0, 0.75, 0] });
  p.add(box(4.2, 0.2, 2.6), '#b5563a', { p: [0, 1.6, 0] });
  return done(p);
}

export function cone3(colors, r, h) {
  const p = new Part();
  const g = cyl(r * 0.24, r, h, 36);
  const a = g.attributes.position;
  for (let i = 0; i < a.count; i++) {
    const an = Math.atan2(a.getZ(i), a.getX(i));
    const k = 1 + Math.sin(an * 7) * 0.07 + Math.sin(an * 17) * 0.04;
    a.setX(i, a.getX(i) * k);
    a.setZ(i, a.getZ(i) * k);
  }
  g.computeVertexNormals();
  p.add(g, (v) => (Math.sin(Math.atan2(v.z, v.x) * 5 + v.y * 0.4) > 0.9 ? colors[1] : colors[0]), { p: [0, h / 2, 0] });
  return done(p);
}

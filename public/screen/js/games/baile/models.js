// Lo que aparece por el camino: casas canarias, estorbos, la parranda, el
// chupito y el segurita. Cada pieza es una malla con colores por vértice.
import * as THREE from '/vendor/three.module.js';
import { Part } from '../cabras/models.js';
import { shade } from '../common.js';
import { buildMago } from '../magos.js';

const TAU = Math.PI * 2;
const HALF = Math.PI / 2;
const box = (x, y, z, a = 1, b = 1, c = 1) => new THREE.BoxGeometry(x, y, z, a, b, c);
const cyl = (a, b, h, n = 16, k = 1) => new THREE.CylinderGeometry(a, b, h, n, k);
const torus = (r, t, n = 22) => new THREE.TorusGeometry(r, t, 8, n);
export const done = (p) => p.finish(null, [0, 0, 0], null).geometry;
const C = new THREE.Color();
export const mix = (a, b, k) => C.set(a).lerp(new THREE.Color(b), Math.max(0, Math.min(1, k))).getStyle();

export const joint = (parent, x, y, z) => {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
};
export function mesh(part, mat, parent, shadow = true) {
  const m = new THREE.Mesh(part.isBufferGeometry ? part : done(part), mat);
  m.castShadow = m.receiveShadow = shadow;
  parent?.add(m);
  return m;
}

/** Junta varias mallas (con su postura) en una sola geometría. */
export function fuse(meshes, base) {
  const pos = [];
  const nor = [];
  const col = [];
  const idx = [];
  const inv = base.matrixWorld.clone().invert();
  const M = new THREE.Matrix4();
  const N = new THREE.Matrix3();
  const v = new THREE.Vector3();
  for (const o of meshes) {
    M.multiplyMatrices(inv, o.matrixWorld);
    N.getNormalMatrix(M);
    const { position: a, normal: n, color: c } = o.geometry.attributes;
    const k = pos.length / 3;
    for (let i = 0; i < a.count; i++) {
      v.fromBufferAttribute(a, i).applyMatrix4(M);
      pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(N).normalize();
      nor.push(v.x, v.y, v.z);
      col.push(c.getX(i), c.getY(i), c.getZ(i));
    }
    for (const i of o.geometry.index.array) idx.push(k + i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

/** Figurante: como un mago, pero con una sola malla por articulación. */
export function extra(o, mat) {
  const m = buildMago(o, mat);
  m.root.updateMatrixWorld(true);
  const joints = [];
  m.root.traverse((q) => !q.isMesh && joints.push(q));
  for (const j of joints) {
    const list = j.children.filter((q) => q.isMesh);
    if (list.length < 2) continue;
    const g = fuse(list, j);
    for (const q of list) {
      q.geometry.dispose();
      q.removeFromParent();
    }
    mesh(g, mat, j);
  }
  return m;
}

/** Una prenda suelta, igual que puesta: en percha y a buen tamaño. */
export function garment(slot, id, sex, color, mat) {
  const m = buildMago({ sex, color }, mat);
  m.arms.forEach(({ arm, fore }, i) => {
    arm.rotation.z = i ? 1.05 : -1.05;
    fore.rotation.z = i ? 0.15 : -0.15;
  });
  if (sex === 'mago') m.legs.forEach(({ leg }, i) => (leg.rotation.z = i ? 0.1 : -0.1));
  if (slot === 'feet') m.legs.forEach(({ leg }, i) => (leg.rotation.y = i ? 0.35 : -0.35));
  const before = new Set();
  m.root.traverse((o) => o.isMesh && before.add(o));
  m.set(slot, id);
  m.root.updateMatrixWorld(true);
  const list = [];
  m.root.traverse((o) => o.isMesh && !before.has(o) && list.push(o));
  const g = fuse(list, m.root);
  m.dispose();
  g.computeBoundingBox();
  const b = g.boundingBox;
  const c = b.getCenter(new THREE.Vector3());
  g.translate(-c.x, -c.y, -c.z);
  if (slot === 'feet') g.rotateX(0.95); // en puntas, para que se vea qué calzado es
  const s = b.getSize(new THREE.Vector3());
  const k = Math.min(1.5 / s.x, { head: 1.05, top: 1.2, legs: 1.3, feet: 1.2 }[slot] / s.y, 3.6);
  g.scale(k, k, k);
  return g;
}

/** Cara de pena, encima de la de siempre: ojos cerrados, cejas caídas y puchero. */
export function sadFace(skin, hair) {
  const p = new Part();
  for (const s of [-1, 1]) {
    p.ball([s * 0.105, 0.345, 0.205], [0.078, 0.092, 0.062], skin, [0, 0, 0], 14);
    p.ball([s * 0.11, 0.443, 0.21], [0.085, 0.034, 0.05], skin, [0, 0, 0], 12);
    for (let k = 0; k < 5; k++) {
      const at = (u) => [s * 0.105 + (u - 0.5) * 0.12, 0.335 - Math.sin(u * Math.PI) * 0.032, 0.268 - Math.abs(u - 0.5) * 0.03];
      p.limb(at(k / 5), at((k + 1) / 5), 0.013, 0.013, '#20141c', 6);
    }
    p.limb([s * 0.045, 0.5, 0.235], [s * 0.18, 0.425, 0.222], 0.02, 0.014, hair, 7);
    p.limb([s * 0.12, 0.3, 0.262], [s * 0.15, 0.13, 0.225], 0.02, 0.028, '#5fc8ff', 7); // churretes
  }
  p.ball([0, 0.158, 0.232], [0.09, 0.055, 0.036], skin, [0, 0, 0], 12);
  p.ball([0, 0.145, 0.25], [0.075, 0.05, 0.026], '#7a1f2e', [0, 0, 0], 12);
  p.ball([0, 0.112, 0.266], [0.066, 0.03, 0.022], skin, [0, 0, 0], 10);
  return done(p);
}

// ------------------------------------------------------------------- casas
const WOOD = '#7a4a26';
const DARK = '#5a3318';
const TILE = ['#d8663f', '#c05334', '#e07a4c'];

/** Casa de pueblo: mira hacia +Z, con el centro de la fachada en el origen. */
export function casa({ w = 6, floors = 2, wall = '#ffd27a', trim = '#ffffff', wood = WOOD, balcony = 'largo', seed = 0 }) {
  const p = new Part();
  const h = floors * 2.9 + 0.3;
  const d = 5;
  const low = shade(wall, -0.24);
  p.add(box(w, h + 2, d, 6, 14, 1), (v) => (v.y < 0.7 ? low : mix(shade(wall, -0.1), wall, (v.y - 0.7) / 2.2)), { p: [0, h / 2 - 1, -d / 2] });
  // Esquinas de cantería.
  for (const s of [-1, 1]) for (let y = 0.1; y < h - 0.2; y += 0.52) p.add(box(Math.round(y / 0.52) % 2 ? 0.5 : 0.34, 0.46, 0.12), Math.round(y / 0.52) % 2 ? '#8d7f74' : '#a39587', { p: [s * (w / 2 - 0.16), y + 0.2, 0.02] });
  // Tejado de teja a dos aguas, con alero.
  for (let k = 0; k <= Math.round(w / 0.36); k++) {
    const x = -w / 2 - 0.12 + k * 0.36;
    p.add(cyl(0.2, 0.2, 2.1, 7), TILE[(k + seed) % 3], { p: [x, h + 0.42, -0.45], r: [HALF - 0.5, 0, 0] });
  }
  p.add(box(w + 0.35, 0.16, 2.3), DARK, { p: [0, h + 0.17, -0.5], r: [0.5, 0, 0] });
  p.add(box(w + 0.1, 1, 0.3), wall, { p: [0, h + 0.4, -1.5] });
  const n = Math.max(2, Math.round(w / 2.1));
  const door = seed % n;
  for (let f = 0; f < floors; f++) {
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n - 0.5) * (w - 0.7);
      const y = f * 2.9;
      if (!f && i === door) {
        p.add(box(1.36, 2.42, 0.16), '#a39587', { p: [x, 1.2, 0.05] });
        p.add(box(1.06, 2.2, 0.16), wood, { p: [x, 1.1, 0.09] });
        for (const s of [-1, 1]) for (const k of [0, 1, 2]) p.add(box(0.36, 0.52, 0.06), shade(wood, 0.16), { p: [x + s * 0.25, 0.45 + k * 0.66, 0.17] });
        p.ball([x + 0.08, 1.05, 0.21], 0.05, '#ffcf3a', [0, 0, 0], 8);
        continue;
      }
      // Ventana de guillotina con postigos.
      p.add(box(1.02, 1.36, 0.12), trim, { p: [x, y + 1.62, 0.04] });
      p.add(box(0.82, 1.16, 0.12), (v) => mix('#2c4460', '#6f9fc4', (v.y - y - 1.1) / 1.1), { p: [x, y + 1.62, 0.07] });
      for (const s of [-1, 1]) p.add(box(0.4, 1.2, 0.07), (v) => (Math.floor(v.y * 9) % 2 ? wood : shade(wood, 0.12)), { p: [x + s * 0.72, y + 1.62, 0.12], r: [0, -s * 0.35, 0] });
      for (const dy of [0, 0.38, -0.38]) p.add(box(0.84, 0.045, 0.05), trim, { p: [x, y + 1.62 + dy, 0.15] });
      p.add(box(0.045, 1.16, 0.05), trim, { p: [x, y + 1.62, 0.15] });
      if (!f || balcony === 'macetas') {
        p.add(box(1.2, 0.09, 0.34), trim, { p: [x, y + 0.92, 0.17] });
        for (let k = 0; k < 4; k++) {
          p.add(cyl(0.11, 0.08, 0.18, 8), '#c05334', { p: [x - 0.42 + k * 0.28, y + 1.05, 0.2] });
          p.ball([x - 0.42 + k * 0.28, y + 1.24, 0.2], [0.16, 0.15, 0.15], ['#ff4d6d', '#3fae4a', '#ff9f1c', '#ff7ac0'][(k + i + seed) % 4], [0, 0, 0], 7);
        }
      }
    }
  }
  if (floors > 1 && balcony !== 'macetas') {
    // Balcón canario de tea, corrido o de cajón, con su tejadillo.
    const bw = balcony === 'largo' ? w - 0.7 : 2.3;
    const y = 2.95;
    p.add(box(bw, 0.16, 1.05), DARK, { p: [0, y, 0.52] });
    for (let k = 0; k < Math.round(bw / 0.7); k++) p.add(box(0.13, 0.16, 1.25), shade(wood, -0.2), { p: [-bw / 2 + 0.3 + k * 0.7, y - 0.15, 0.6] });
    p.add(box(bw, 0.5, 0.07), (v) => (Math.floor(v.x * 5 + 50) % 2 ? wood : shade(wood, 0.1)), { p: [0, y + 0.3, 1.0] });
    for (let k = 0; k <= Math.round(bw / 0.2); k++) p.add(box(0.06, 0.46, 0.06), shade(wood, 0.14), { p: [-bw / 2 + (bw * k) / Math.round(bw / 0.2), y + 0.76, 1.0] });
    p.add(box(bw + 0.08, 0.1, 0.13), DARK, { p: [0, y + 1.02, 1.0] });
    const posts = Math.max(2, Math.round(bw / 1.5));
    for (let k = 0; k <= posts; k++) p.add(box(0.12, 1.35, 0.12), wood, { p: [-bw / 2 + 0.06 + ((bw - 0.12) * k) / posts, y + 1.7, 1.0] });
    for (let k = 0; k <= Math.round(bw / 0.34); k++) p.add(cyl(0.18, 0.18, 1.35, 7), TILE[(k + seed + 1) % 3], { p: [-bw / 2 + k * 0.34, y + 2.52, 0.55], r: [HALF - 0.32, 0, 0] });
    for (let k = 0; k < Math.round(bw / 0.42); k++) p.ball([-bw / 2 + 0.25 + k * 0.42, y + 1.1, 1.06], [0.2, 0.17, 0.15], ['#ff4d6d', '#ff7ac0', '#3fae4a', '#ffd23f', '#ff4d6d'][(k * 2 + seed) % 5], [0, 0, 0], 7);
  }
  return done(p);
}

/** Cuerda de banderines de lado a lado de la calle. */
export function pennants(half, colors, sag = 0.9) {
  const p = new Part();
  const at = (u) => [u * half, -sag * (1 - u * u), 0];
  for (let i = 0; i < 16; i++) p.limb(at(i / 8 - 1), at((i + 1) / 8 - 1), 0.02, 0.02, '#fff6e0', 4);
  const n = 17;
  for (let i = 0; i < n; i++) {
    const [x, y] = at(((i + 0.5) / n) * 2 - 1);
    const c = colors[i % colors.length];
    p.add(new THREE.ConeGeometry(0.24, 0.6, 3), c, { p: [x, y - 0.3, 0], r: [Math.PI, 0, 0], s: [1, 1, 0.12] });
  }
  return done(p);
}

/** Farolillos de papel: los globos van aparte porque brillan. */
export function lanterns(half, n = 7, sag = 1) {
  const cord = new Part();
  const glow = new Part();
  const at = (u) => [u * half, -sag * (1 - u * u), 0];
  for (let i = 0; i < 16; i++) cord.limb(at(i / 8 - 1), at((i + 1) / 8 - 1), 0.022, 0.022, '#3a2a20', 4);
  for (let i = 0; i < n; i++) {
    const [x, y] = at(((i + 0.5) / n) * 2 - 1);
    const c = ['#ff5a4a', '#ffc83a', '#4ad08a', '#ff7ac0', '#5ab0ff'][i % 5];
    glow.add(new THREE.SphereGeometry(1, 16, 12), (v) => (Math.floor((v.y - y) * 16 + 40) % 2 ? c : mix(c, '#ffffff', 0.3)), { p: [x, y - 0.36, 0], s: [0.27, 0.31, 0.27] });
    for (const s of [-1, 1]) cord.add(cyl(0.1, 0.1, 0.06, 10), '#3a2a20', { p: [x, y - 0.36 + s * 0.31, 0] });
  }
  return [done(cord), done(glow)];
}

// ---------------------------------------------------------------- estorbos
export function crates() {
  const p = new Part();
  const one = (x, y, r, fruit) => {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, r, 0));
    const at = (a, b, c) => new THREE.Vector3(a, b, c).applyQuaternion(q).add(new THREE.Vector3(x, y, 0)).toArray();
    for (const s of [-1, 1]) {
      for (const k of [0, 1, 2]) p.add(box(1.15, 0.11, 0.05), k % 2 ? '#e0ac62' : '#c98f45', { p: at(0, 0.09 + k * 0.15, s * 0.36), q });
      for (const k of [0, 1, 2]) p.add(box(0.05, 0.11, 0.7), '#d49c50', { p: at(s * 0.56, 0.09 + k * 0.15, 0), q });
      for (const t of [-1, 1]) p.add(box(0.09, 0.48, 0.09), '#8a5a28', { p: at(s * 0.53, 0.24, t * 0.33), q });
    }
    p.add(box(1.08, 0.1, 0.66), '#8a5a28', { p: at(0, 0.24, 0), q });
    for (let i = 0; i < 12; i++) {
      const [a, c] = [-0.4 + (i % 4) * 0.27, -0.2 + Math.floor(i / 4) * 0.2];
      if (fruit) p.ball(at(a, 0.42 + (i % 3) * 0.04, c), 0.14, i % 5 ? '#ff3b2f' : '#ff8a3a', [0, 0, 0], 9);
      else p.ball(at(a, 0.42 + (i % 3) * 0.03, c), [0.16, 0.07, 0.07], i % 4 ? '#ffd92e' : '#c8dc3a', [0, r + i, 0.3], 9);
    }
  };
  one(0, 0, 0.08, false);
  one(0.04, 0.5, -0.2, true);
  return done(p);
}

export function barrel() {
  const p = new Part();
  const g = cyl(1, 1, 1.2, 22, 12);
  const a = g.attributes.position;
  for (let i = 0; i < a.count; i++) {
    const k = 0.5 + 0.12 * Math.cos((a.getY(i) / 0.6) * HALF);
    a.setX(i, a.getX(i) * k);
    a.setZ(i, a.getZ(i) * k);
  }
  g.computeVertexNormals();
  p.add(g, (v) => (Math.abs(Math.abs(v.x) - 0.36) < 0.06 ? '#3b3a44' : Math.floor((Math.atan2(v.z, v.y) / TAU + 1) * 15) % 2 ? '#b9763c' : '#9a5c2a'), { r: [0, 0, HALF] });
  for (const s of [-1, 1]) p.add(torus(0.53, 0.035), '#3b3a44', { p: [s * 0.55, 0, 0], r: [0, HALF, 0] });
  p.add(cyl(0.13, 0.13, 0.1, 12), '#ffcf3a', { p: [0, 0.61, 0] });
  return done(p);
}

/** Sacos y papas de lado a lado: se saltan. */
export function potatoes(lane) {
  const p = new Part();
  const h = (k) => Math.abs(Math.sin(k * 91.7 + 3)) % 1;
  for (let l = -1; l <= 1; l++) {
    const x = l * lane;
    p.ball([x, 0.27, 0], [0.62, 0.29, 0.36], (v) => (Math.sin(v.x * 42) * Math.sin(v.y * 42) > 0.25 ? '#c79a5c' : '#dcb478'), [0, h(l + 5) * 0.4 - 0.2, 0], 22);
    p.ball([x + 0.6, 0.3, 0.02], [0.13, 0.18, 0.18], '#a87a40', [0, 0, 0], 10);
    p.add(torus(0.13, 0.035, 12), '#ff4757', { p: [x + 0.52, 0.3, 0.02], r: [0, HALF, 0] });
    for (let i = 0; i < 9; i++) p.ball([x + (h(i + l * 9) - 0.5) * lane, 0.1, 0.3 + h(i * 3 + l) * 0.45], [0.13, 0.1, 0.11], i % 3 ? '#b98548' : '#9a6a34', [0, h(i) * 6, 0], 9);
  }
  return done(p);
}

/** Postes de la pancarta (la tela, con su letrero, la pone el render). */
export function bannerPosts(half) {
  const p = new Part();
  for (const s of [-1, 1]) {
    p.add(cyl(0.07, 0.09, 2.9, 10), (v) => (Math.floor(v.y * 3) % 2 ? '#ff4757' : '#ffffff'), { p: [s * half, 1.45, 0] });
    p.ball([s * half, 2.95, 0], 0.14, '#ffcf3a', [0, 0, 0], 12);
    p.add(cyl(0.26, 0.3, 0.18, 14), '#5a4a44', { p: [s * half, 0.09, 0] });
  }
  return done(p);
}

/** Carro de romería con papas, flores y ruedas grandes. */
export function cart() {
  const p = new Part();
  p.add(box(1.3, 0.14, 2.5), '#a5652e', { p: [0, 0.82, 0] });
  for (const s of [-1, 1]) {
    p.add(box(0.08, 0.5, 2.5), (v) => (Math.floor(v.z * 4 + 20) % 2 ? '#2f8f5a' : '#ffd23f'), { p: [s * 0.62, 1.12, 0] });
    p.add(torus(0.62, 0.075, 28), '#d8303f', { p: [s * 0.78, 0.68, 0.1], r: [0, HALF, 0] });
    for (let k = 0; k < 6; k++) p.limb([s * 0.78, 0.68, 0.1], [s * 0.78, 0.68 + Math.sin((k * TAU) / 6) * 0.6, 0.1 + Math.cos((k * TAU) / 6) * 0.6], 0.04, 0.035, '#ffd23f', 6);
    p.ball([s * 0.82, 0.68, 0.1], 0.13, '#8a5a28', [0, 0, 0], 10);
    p.limb([s * 0.45, 0.8, 1.2], [s * 0.4, 0.12, 2.1], 0.05, 0.045, '#7a4a26', 7);
  }
  p.add(box(1.3, 0.5, 0.08), '#2f8f5a', { p: [0, 1.12, 1.25] });
  for (let i = 0; i < 46; i++) {
    const [a, b] = [Math.sin(i * 2.4), Math.cos(i * 2.4)];
    const r = Math.sqrt(i / 46);
    p.ball([a * r * 0.52, 1.18 + (1 - r) * 0.55, b * r * 1.05], [0.17, 0.13, 0.15], ['#c08c4e', '#a6743a', '#d8a868'][i % 3], [0, i, 0], 9);
  }
  // Arco de flores y hojas de palma.
  for (let i = 0; i <= 14; i++) {
    const a = (i / 14) * Math.PI;
    p.ball([Math.cos(a) * 0.7, 1.25 + Math.sin(a) * 1.25, 1.1], 0.16, ['#ff4d6d', '#ffffff', '#ffd23f', '#3fae4a'][i % 4], [0, 0, 0], 8);
  }
  for (const s of [-1, 1]) for (let k = 0; k < 5; k++) p.tuft([s * 0.62, 1.4 + k * 0.2, 1.05], [s, 0.7 - k * 0.1, 0.2], 0.7, 0.08, k % 2 ? '#3fae4a' : '#66cc55');
  return done(p);
}

/** La guagua del pueblo. Mira hacia +Z y mide unos 6 m. */
export function bus() {
  const p = new Part();
  const L = 6;
  const g = box(1.5, 1.9, L, 1, 12, 1);
  p.add(g, (v) => (v.y < 0.95 ? '#1f9bb4' : v.y < 1.1 ? '#ffd23f' : '#fff4dc'), { p: [0, 1.35, 0] });
  p.add(box(1.4, 0.16, L - 0.3), '#fff4dc', { p: [0, 2.36, 0] });
  p.add(box(1.3, 0.72, 0.08), '#223650', { p: [0, 1.62, L / 2 + 0.01] }); // parabrisas
  p.add(box(0.5, 0.66, 0.04), '#4d7396', { p: [-0.25, 1.62, L / 2 + 0.05], r: [0, 0, 0.25] });
  p.add(box(1.1, 0.3, 0.08), '#201a2e', { p: [0, 2.15, L / 2 + 0.01] });
  for (const s of [-1, 1]) {
    p.ball([s * 0.52, 0.86, L / 2 + 0.03], [0.17, 0.17, 0.07], '#fff7c0', [0, 0, 0], 14);
    p.add(torus(0.18, 0.03, 18), '#dfe4ee', { p: [s * 0.52, 0.86, L / 2 + 0.04] });
    p.limb([s * 0.72, 1.7, L / 2], [s * 0.95, 1.9, L / 2 + 0.12], 0.025, 0.025, '#2b2b38', 6);
    p.add(box(0.14, 0.26, 0.05), '#2b2b38', { p: [s * 0.95, 1.78, L / 2 + 0.12] });
    for (let k = 0; k < 5; k++) p.add(box(0.05, 0.62, 0.8), '#2c4460', { p: [s * 0.75, 1.65, -2.3 + k * 1.05] });
    for (const z of [-1.9, 1.9]) {
      p.add(cyl(0.42, 0.42, 0.22, 20), '#1b1822', { p: [s * 0.68, 0.42, z], r: [0, 0, HALF] });
      p.add(cyl(0.2, 0.2, 0.24, 14), '#dfe4ee', { p: [s * 0.69, 0.42, z], r: [0, 0, HALF] });
    }
  }
  p.add(box(1.52, 0.16, 0.14), '#dfe4ee', { p: [0, 0.48, L / 2 + 0.05] });
  for (let i = 0; i < 7; i++) p.ball([-0.6 + i * 0.2, 2.5, L / 2 - 0.1], 0.13, ['#ff4d6d', '#ffd23f', '#3fae4a'][i % 3], [0, 0, 0], 8);
  return done(p);
}

/** Tendedero: dos palos, una cuerda y trabas de colores. */
export function rack(half) {
  const p = new Part();
  for (const s of [-1, 1]) {
    p.limb([s * half, 0, 0], [s * half, 3.5, 0], 0.09, 0.07, '#8a5a30', 9);
    p.limb([s * half, 2.7, 0], [s * (half + 0.5), 0, 0.5], 0.05, 0.05, '#6b4422', 7);
    p.ball([s * half, 3.55, 0], 0.14, '#ff4d6d', [0, 0, 0], 10);
    for (let k = 0; k < 5; k++) p.ball([s * half + Math.cos(k * 1.3) * 0.22, 0.12, Math.sin(k * 1.3) * 0.22], 0.16, '#7d7068', [0, 0, 0], 7);
  }
  const at = (u) => [u * half, 3.42 - 0.22 * (1 - u * u), 0];
  for (let i = 0; i < 12; i++) p.limb(at(i / 6 - 1), at((i + 1) / 6 - 1), 0.028, 0.028, '#fff6e0', 5);
  return done(p);
}

/** Chupito de ron: el líquido va aparte para que brille. */
export function shot() {
  // Sin transparencias: culo de cristal, ron a la vista y borde claro.
  const glass = new Part();
  glass.add(cyl(0.155, 0.15, 0.09, 18), '#f4fbff', { p: [0, 0.045, 0] });
  glass.add(torus(0.2, 0.022, 20), '#ffffff', { p: [0, 0.4, 0], r: [HALF, 0, 0] });
  glass.add(cyl(0.2, 0.188, 0.07, 18, 1, true), '#eaf6ff', { p: [0, 0.365, 0] });
  const rum = new Part();
  rum.add(cyl(0.186, 0.152, 0.25, 18), '#ff9a1f', { p: [0, 0.21, 0] });
  return [done(glass), done(rum)];
}
export function bottle() {
  const p = new Part();
  p.add(cyl(0.11, 0.11, 0.34, 16), (v) => (v.y > 0.08 && v.y < 0.27 ? '#fff2cf' : '#6b3410'), { p: [0, 0.17, 0] });
  p.add(cyl(0.04, 0.11, 0.1, 16), '#6b3410', { p: [0, 0.39, 0] });
  p.add(cyl(0.04, 0.04, 0.16, 12), '#6b3410', { p: [0, 0.5, 0] });
  p.add(cyl(0.05, 0.05, 0.06, 12), '#e8303f', { p: [0, 0.59, 0] });
  p.ball([0, 0.175, 0.1], [0.05, 0.06, 0.02], '#e8303f', [0, 0, 0], 8);
  return done(p);
}

/** Timple (o guitarra, según `k`), para colgar del cuerpo de quien toca. */
export function timple(k = 1) {
  const p = new Part();
  p.ball([0, 0, 0], [0.2 * k, 0.17 * k, 0.09], '#d98a3f', [0, 0, 0], 16);
  p.ball([0.17 * k, 0, 0], [0.14 * k, 0.13 * k, 0.085], '#d98a3f', [0, 0, 0], 14);
  p.add(cyl(0.06 * k, 0.06 * k, 0.02, 14), '#2a1408', { p: [0.08 * k, 0, 0.09], r: [HALF, 0, 0] });
  p.limb([0.25 * k, 0, 0.03], [0.72 * k, 0.05, 0.03], 0.032, 0.028, '#5a2f14', 7);
  p.add(box(0.13, 0.09, 0.04), '#3a1c0a', { p: [0.77 * k, 0.055, 0.03] });
  return done(p);
}

// --------------------------------------------------------------- segurita
/** Dos metros y medio de criterio. Mira hacia +Z. */
export function buildGuard(mat) {
  const SUIT = '#23222e';
  const LIGHT = '#34334a';
  const SKIN = '#c98d63';
  const root = new THREE.Group();
  const body = joint(root, 0, 0, 0);
  const legs = new Part();
  for (const s of [-1, 1]) {
    legs.limb([s * 0.24, 1.15, 0], [s * 0.34, 0.14, 0], 0.23, 0.16, SUIT, 16);
    legs.ball([s * 0.35, 0.1, 0.1], [0.16, 0.1, 0.28], '#0e0d14', [0, s * 0.2, 0], 14);
  }
  mesh(legs, mat, body);
  const upper = joint(body, 0, 1.1, 0);
  const t = new Part();
  t.ball([0, 0.1, 0], [0.42, 0.26, 0.31], SUIT, [0, 0, 0], 20);
  t.ball([0, 0.62, 0], [0.66, 0.5, 0.38], SUIT, [0, 0, 0], 26);
  t.ball([0, 0.36, 0.05], [0.5, 0.44, 0.35], SUIT, [0, 0, 0], 22);
  t.add(new THREE.ConeGeometry(0.21, 0.72, 3), '#ffffff', { p: [0, 0.66, 0.31], r: [Math.PI - 0.12, 0, 0], s: [1, 1, 0.5] });
  t.add(box(0.12, 0.56, 0.05), '#0e0d14', { p: [0, 0.62, 0.42], r: [-0.12, 0, 0] });
  for (const s of [-1, 1]) t.limb([s * 0.2, 0.98, 0.26], [s * 0.05, 0.3, 0.41], 0.055, 0.035, LIGHT, 7); // solapas
  t.ball([0.33, 0.72, 0.37], [0.09, 0.055, 0.02], '#ffcf3a', [0, 0.3, 0], 10); // chapa
  t.limb([0, 0.95, 0], [0, 1.2, 0.02], 0.21, 0.18, SKIN, 14);
  mesh(t, mat, upper);

  const head = joint(upper, 0, 1.12, 0.02);
  const h = new Part();
  h.ball([0, 0.3, 0], [0.28, 0.33, 0.29], SKIN, [0, 0, 0], 24);
  h.add(box(0.44, 0.24, 0.4, 3, 3, 3), SKIN, { p: [0, 0.13, 0.03] }); // quijada
  h.ball([0, 0.27, 0.3], [0.055, 0.075, 0.07], shade(SKIN, -0.1), [0, 0, 0], 10);
  for (const s of [-1, 1]) {
    h.ball([s * 0.115, 0.36, 0.265], [0.115, 0.08, 0.045], '#0b0a12', [0, s * 0.2, 0], 16);
    h.ball([s * 0.085, 0.385, 0.305], [0.03, 0.016, 0.01], '#9fd0ff', [0, 0, -0.5], 7);
    h.limb([s * 0.2, 0.37, 0.25], [s * 0.285, 0.36, 0], 0.016, 0.016, '#0b0a12', 6);
    h.limb([s * 0.03, 0.455, 0.29], [s * 0.21, 0.5, 0.24], 0.03, 0.02, '#2a1a12', 7);
    h.ball([s * 0.285, 0.28, 0], [0.05, 0.075, 0.05], SKIN, [0, 0, 0], 9);
  }
  h.limb([-0.05, 0.37, 0.3], [0.05, 0.37, 0.3], 0.016, 0.016, '#0b0a12', 6);
  h.ball([0, 0.5, -0.04], [0.27, 0.17, 0.27], '#2a1a12', [0, 0, 0], 18);
  h.limb([-0.08, 0.1, 0.24], [0.08, 0.1, 0.24], 0.022, 0.022, '#6b2a28', 7);
  h.ball([0, 0.035, 0.2], [0.13, 0.06, 0.07], '#5a3a2a', [0, 0, 0], 12); // perilla
  // Pinganillo con su cable en espiral.
  h.ball([0.32, 0.27, 0.04], 0.045, '#ffffff', [0, 0, 0], 8);
  for (let i = 0; i < 12; i++) h.ball([0.31 + Math.sin(i * 2.2) * 0.025, 0.21 - i * 0.032, -0.02 - i * 0.01 + Math.cos(i * 2.2) * 0.025], 0.021, '#ffffff', [0, 0, 0], 6);
  mesh(h, mat, head);

  const arms = [-1, 1].map((s) => {
    const arm = joint(upper, s * 0.62, 0.82, 0);
    const a = new Part();
    a.ball([0, 0, 0], 0.25, SUIT, [0, 0, 0], 16);
    a.limb([0, 0, 0], [0, -0.52, 0], 0.21, 0.165, SUIT, 14);
    mesh(a, mat, arm);
    const fore = joint(arm, 0, -0.52, 0);
    const b = new Part();
    b.ball([0, 0, 0], 0.165, SUIT, [0, 0, 0], 14);
    b.limb([0, 0, 0], [0, -0.42, 0], 0.16, 0.12, SUIT, 14);
    b.add(cyl(0.125, 0.125, 0.07, 14), '#ffffff', { p: [0, -0.44, 0] });
    b.ball([0, -0.57, 0], [0.13, 0.14, 0.12], SKIN, [0, 0, 0], 14);
    b.limb([0, -0.62, 0.03], [0, -0.83, 0.05], 0.05, 0.04, SKIN, 8); // el dedo de señalar
    mesh(b, mat, fore);
    return { arm, fore };
  });
  return { root, body, upper, head, arms };
}

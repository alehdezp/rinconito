// Modelos de cabras, jinetes y sombreros. Cada pieza móvil se funde en una sola
// malla con colores por vértice (más su contorno): así caben muchos detalles
// sin que la pantalla partida pierda fluidez.
import * as THREE from '/vendor/three.module.js';

const TAU = Math.PI * 2;
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const Y = v3(0, 1, 0);

// ----------------------------------------------------------------- materiales
let steps = null;
/** Sombreado de dibujo animado con luz de contorno (el sol está detrás). */
export function toon(color, extra = {}) {
  if (!steps) {
    steps = new THREE.DataTexture(new Uint8Array([105, 105, 105, 255, 180, 180, 180, 255, 235, 235, 235, 255, 255, 255, 255, 255]), 4, 1);
    steps.minFilter = steps.magFilter = THREE.NearestFilter;
    steps.needsUpdate = true;
  }
  const m = new THREE.MeshToonMaterial({ color, gradientMap: steps, ...extra });
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <opaque_fragment>',
      `float rim = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 3.0);
      outgoingLight += (vec3(1.0, 0.62, 0.55) * 0.35 + diffuseColor.rgb * 0.5) * smoothstep(0.25, 0.6, rim);
      #include <opaque_fragment>`,
    );
  };
  return m;
}

export const glow = (color) => new THREE.MeshBasicMaterial({ color, fog: false });

/** Contorno negro: la misma malla por dentro e hinchada según su normal. */
function outline(width) {
  const m = new THREE.MeshBasicMaterial({ color: '#1a0b2e', side: THREE.BackSide });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed += normal * ${width.toFixed(3)};`);
  };
  m.customProgramCacheKey = () => `contorno${width}`;
  return m;
}
export const INK = outline(0.028);
let skinMat = null;
export const shared = new Set([INK]); // materiales que no hay que liberar por partida
const paint = () => {
  if (!skinMat) shared.add((skinMat = toon('#ffffff', { vertexColors: true })));
  return skinMat;
};

// ---------------------------------------------------------- fundidor de piezas
const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const C = new THREE.Color();
const T = v3(0, 0, 0);

export class Part {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.col = [];
    this.idx = [];
  }

  /** color: hex, o función (punto ya colocado) → hex. */
  add(geo, color, { p = [0, 0, 0], r = [0, 0, 0], s = 1, q = null } = {}) {
    M.compose(v3(...p), q || Q.setFromEuler(new THREE.Euler(...r)), Array.isArray(s) ? v3(...s) : v3(s, s, s));
    geo.applyMatrix4(M);
    const a = geo.attributes;
    const base = this.pos.length / 3;
    for (let i = 0; i < a.position.count; i++) {
      T.fromBufferAttribute(a.position, i);
      this.pos.push(T.x, T.y, T.z);
      this.nor.push(a.normal.getX(i), a.normal.getY(i), a.normal.getZ(i));
      C.set(typeof color === 'function' ? color(T) : color);
      this.col.push(C.r, C.g, C.b);
    }
    if (geo.index) for (const i of geo.index.array) this.idx.push(base + i);
    else for (let i = 0; i < a.position.count; i++) this.idx.push(base + i);
    geo.dispose();
    return this;
  }

  /** Hueso cónico entre dos puntos. */
  limb(a, b, r0, r1, color, seg = 9) {
    const A = v3(...a);
    const d = v3(...b).sub(A);
    const len = d.length();
    const q = new THREE.Quaternion().setFromUnitVectors(Y, d.divideScalar(len));
    return this.add(new THREE.CylinderGeometry(r1, r0, len, seg), color, { p: A.addScaledVector(d, len / 2).toArray(), q });
  }

  ball(p, s, color, r = [0, 0, 0], seg = 14) {
    return this.add(new THREE.SphereGeometry(1, seg, Math.round(seg * 0.72)), color, { p, s, r });
  }

  /** Mechón que apunta hacia `dir`. */
  tuft(p, dir, len, rad, color) {
    const d = v3(...dir).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(Y, d);
    return this.add(new THREE.ConeGeometry(rad, len, 5), color, { p: v3(...p).addScaledVector(d, len * 0.4).toArray(), q });
  }

  finish(parent, at = [0, 0, 0], ink = INK) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    const m = new THREE.Mesh(g, paint());
    if (ink) m.add(new THREE.Mesh(g, ink));
    m.position.set(...at);
    parent?.add(m);
    return m;
  }
}

/** Esfera deformada: fn recibe y modifica cada punto. */
export function blob(fn, w = 26, h = 18) {
  const g = new THREE.SphereGeometry(1, w, h);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    T.fromBufferAttribute(p, i);
    fn(T);
    p.setXYZ(i, T.x, T.y, T.z);
  }
  g.computeVertexNormals();
  return g;
}

const lerp = (a, b, t) => a + (b - a) * t;
export const joint = (parent, x, y, z) => {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
};

// -------------------------------------------------------------------- sombreros
export function buildHat(id, band, hats) {
  const g = new THREE.Group();
  const p = new Part();
  const brim = (r, color, curl, flat = 0.045) =>
    p.add(
      blob((v) => {
        const side = Math.abs(v.x) ** 2.4;
        v.set(v.x * r * (1 - curl * 0.18 * side), v.y * flat + side * curl * 0.3 - v.z * v.z * curl * 0.05, v.z * r * 0.94);
      }, 28, 8),
      color,
    );
  if (id.startsWith('vaquero')) {
    const color = hats.find((h) => h.id === id)?.color || '#8a5a2b';
    brim(0.6, color, 1);
    p.add(blob((v) => v.set(v.x * lerp(0.29, 0.23, (v.y + 1) / 2), v.y * 0.24 + 0.2 - (v.y > 0.4 ? 0.11 * Math.exp(-v.x * v.x * 14) : 0), v.z * 0.33)), color);
    p.add(new THREE.CylinderGeometry(0.3, 0.315, 0.08, 20), '#fff6d8', { p: [0, 0.1, 0], s: [1, 1, 1.12] });
    p.ball([0, 0.12, 0.34], [0.06, 0.06, 0.03], '#ffd23f'); // chapa de sheriff
  } else if (id === 'cachorro') {
    // Sombrero negro de fieltro de los magos canarios: ala corta y copa hundida.
    brim(0.47, '#211c26', 0.25);
    p.add(blob((v) => v.set(v.x * 0.29, v.y * 0.2 + 0.17 - (v.y > 0.3 ? 0.08 * Math.exp(-v.x * v.x * 9) : 0), v.z * 0.33)), '#2c2632');
    p.add(new THREE.CylinderGeometry(0.298, 0.305, 0.1, 20), band, { p: [0, 0.09, 0], s: [1, 1, 1.12] });
  } else if (id === 'montera') {
    // Montera de paño azul con el forro rojo doblado y pico hacia atrás.
    p.add(blob((v) => v.set(v.x * 0.31, Math.max(-0.05, v.y * 0.34), v.z * 0.33)), '#1f3f93');
    p.limb([0, 0.18, -0.05], [0, 0.5, -0.32], 0.2, 0.03, '#1f3f93');
    p.add(new THREE.TorusGeometry(0.31, 0.065, 8, 22), '#d8243c', { r: [Math.PI / 2, 0, 0], p: [0, 0.02, 0] });
    for (const s of [-1, 1]) p.add(new THREE.SphereGeometry(1, 10, 8), '#1f3f93', { p: [s * 0.31, -0.13, -0.03], s: [0.05, 0.2, 0.14] });
    p.ball([0, 0.52, -0.34], 0.07, '#ffd23f');
  } else if (id === 'navidad') {
    p.add(new THREE.TorusGeometry(0.29, 0.095, 10, 22), '#ffffff', { r: [Math.PI / 2, 0, 0], p: [0, 0.03, 0] });
    let a = [0, 0.04, 0];
    [[0.02, 0.26, -0.02, 0.27, 0.2], [0.1, 0.44, -0.08, 0.2, 0.13], [0.27, 0.5, -0.16, 0.13, 0.07], [0.42, 0.4, -0.2, 0.07, 0.04]].forEach(([x, y, z, r0, r1]) => {
      p.limb(a, [x, y, z], r0, r1, '#e02238', 14);
      p.ball([x, y, z], r1, '#e02238');
      a = [x, y, z];
    });
    p.ball([0.45, 0.32, -0.21], 0.11, '#ffffff');
  } else {
    // Paja, con el ala deshilachada.
    const weave = (v) => ((Math.floor(Math.hypot(v.x, v.z) * 22) + Math.floor(Math.atan2(v.z, v.x) * 7)) % 2 ? '#f2cc6a' : '#d9a842');
    brim(0.6, weave, 0.15);
    for (let i = 0; i < 22; i++) {
      const an = (i / 22) * TAU;
      p.tuft([Math.cos(an) * 0.54, 0, Math.sin(an) * 0.51], [Math.cos(an), (i % 3) * 0.2 - 0.2, Math.sin(an)], 0.14 + (i % 4) * 0.03, 0.03, '#e8bb55');
    }
    p.add(blob((v) => v.set(v.x * 0.28, v.y * 0.22 + 0.14, v.z * 0.3)), (v) => (Math.floor(v.y * 26) % 2 ? '#f2cc6a' : '#d9a842'));
    p.add(new THREE.CylinderGeometry(0.29, 0.3, 0.08, 18), band, { p: [0, 0.08, 0], s: [1, 1, 1.06] });
  }
  p.finish(g);
  return g;
}

// ---------------------------------------------------------------------- jinetes
/** Devuelve { rider, hat, arms, legs, body }. El origen es donde se sienta. */
function buildRider(id, color, hatId, hats) {
  const rider = new THREE.Group();
  const b = new Part();
  const skin = id === 'maga' ? '#d99a6c' : '#eab083';
  const spec = {
    vaquero: { sleeve: color, hand: skin, leg: '#2f4da8', boot: '#5a3018', head: 1.33, arm: [0.27, 0.72], legX: 0.2 },
    platano: { sleeve: '#ffd92e', hand: '#ffffff', leg: '#ffd92e', boot: '#e0362f', head: 1.52, arm: [0.27, 0.68], legX: 0.17 },
    maga: { sleeve: '#fffaf0', hand: skin, leg: '#fffaf0', boot: '#3a2015', head: 1.3, arm: [0.25, 0.72], legX: 0.2 },
    papa: { sleeve: '#a87a4a', hand: '#ffffff', leg: '#a87a4a', boot: '#2f9c4a', head: 1.22, arm: [0.42, 0.62], legX: 0.2 },
  }[id];
  const eye = (x, y, z, r = 0.085) => {
    b.ball([x, y, z], [r, r * 1.15, r * 0.6], '#ffffff');
    b.ball([x * 0.88, y - 0.01, z + r * 0.5], [r * 0.48, r * 0.6, r * 0.3], '#17101f');
  };

  if (id === 'platano') {
    // Plátano canario: cuerpo curvo, motitas y rabito.
    const y = (u) => 1.55 * u - 0.12;
    const z = (u) => 0.22 - 0.62 * (u - 0.45) ** 2 * 2.2;
    const rad = (u) => 0.31 * Math.sin(Math.PI * lerp(0.13, 0.9, u)) ** 0.6;
    const n = 12;
    b.add(
      (() => {
        const g = new THREE.CylinderGeometry(1, 1, 1, 10, n);
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const u = p.getY(i) + 0.5;
          const cap = Math.hypot(p.getX(i), p.getZ(i)) < 0.5 ? 0 : 1;
          p.setXYZ(i, p.getX(i) * rad(u) * cap, y(u), p.getZ(i) * rad(u) * cap + z(u) - 0.1);
        }
        g.computeVertexNormals();
        return g;
      })(),
      (v) => {
        if (v.y < 0) return '#6b4a1a';
        if (v.y > 1.36) return '#8fae2e';
        return Math.sin(v.x * 37 + v.y * 23) * Math.sin(v.y * 31 + v.z * 19) > 0.72 ? '#8a5f18' : '#ffd92e';
      },
    );
    b.limb([0, 1.38, -0.3], [0, 1.72, -0.48], 0.09, 0.06, '#7a5a1e');
    eye(-0.12, 1.02, 0.36, 0.11);
    eye(0.12, 1.02, 0.36, 0.11);
    b.add(new THREE.TorusGeometry(0.12, 0.028, 6, 14, Math.PI), '#7a1f1f', { p: [0, 0.82, 0.38], r: [0, 0, Math.PI] });
    b.add(new THREE.TorusGeometry(0.27, 0.07, 8, 18), color, { p: [0, 0.58, 0.1], r: [Math.PI / 2, 0, 0] }); // pañuelo
    b.tuft([0, 0.56, 0.36], [0, -1, 0.25], 0.26, 0.12, color);
  } else if (id === 'papa') {
    // Papa arrugada: arrugas, sal y mojo por encima.
    const dent = (v) => Math.sin(v.x * 11 + v.y * 5) * Math.sin(v.y * 13 - v.z * 4) * Math.sin(v.z * 12 + v.x * 3);
    b.add(
      blob((v) => {
        const k = 1 + dent(v) * 0.09;
        v.set(v.x * 0.46 * k, v.y * 0.6 * k + 0.56, v.z * 0.4 * k);
      }, 34, 26),
      (v) => {
        const n = Math.sin(v.x * 41 + v.y * 67) * Math.sin(v.z * 53 + v.y * 31);
        const drip = 0.86 + 0.16 * Math.sin(Math.atan2(v.x, v.z) * 5);
        if (v.y > drip) return v.x > 0 ? '#e23a22' : '#4fb03a';
        return n > 0.72 ? '#fff8ec' : n < -0.5 ? '#80552c' : '#a8794a';
      },
    );
    eye(-0.14, 0.7, 0.36, 0.1);
    eye(0.14, 0.7, 0.36, 0.1);
    b.add(new THREE.TorusGeometry(0.13, 0.03, 6, 14, Math.PI), '#5a1f1a', { p: [0, 0.5, 0.39], r: [0, 0, Math.PI] });
    b.add(new THREE.TorusGeometry(0.42, 0.06, 8, 22), color, { p: [0, 0.27, 0], r: [Math.PI / 2, 0, 0], s: [1.03, 0.92, 1] });
  } else {
    const maga = id === 'maga';
    b.add(new THREE.CapsuleGeometry(0.24, 0.36, 5, 14), maga ? '#fffaf0' : color, { p: [0, 0.46, 0], s: [1.08, 1, 0.86] });
    // Chaleco abierto.
    b.add(new THREE.CylinderGeometry(0.265, 0.275, 0.46, 16, 1, true, 0.5, TAU - 1), maga ? '#c81f3c' : '#6b3b1e', { p: [0, 0.48, 0], s: [1.08, 1, 0.9] });
    if (maga) {
      // Falda de rayas del traje de maga.
      b.add(new THREE.CylinderGeometry(0.26, 0.58, 0.4, 30, 1), (v) => ['#d8243c', '#1b1420', '#ffd23f', '#1f8f4a', '#fffaf0'][Math.floor(((Math.atan2(v.x, v.z) + Math.PI) / TAU) * 29.99) % 5], { p: [0, 0.1, 0], s: [1, 1, 0.85] });
      for (const s of [-1, 1]) {
        for (let i = 0; i < 4; i++) b.ball([s * (0.24 + i * 0.012), 0.95 - i * 0.12, 0.1], [0.07, 0.075, 0.07], '#3a1f14');
        b.ball([s * 0.27, 0.48, 0.12], 0.06, color);
      }
    } else {
      b.add(new THREE.CylinderGeometry(0.27, 0.27, 0.09, 16), '#2a160c', { p: [0, 0.2, 0], s: [1, 1, 0.9] });
      b.add(new THREE.BoxGeometry(0.13, 0.1, 0.05), '#ffd23f', { p: [0, 0.2, 0.25] });
    }
    b.add(new THREE.TorusGeometry(0.17, 0.07, 8, 16), maga ? '#ffd23f' : '#fff3d8', { p: [0, 0.78, 0], r: [Math.PI / 2, 0, 0] });
    b.tuft([0, 0.78, maga ? -0.16 : 0.16], [0, -1, maga ? -0.4 : 0.4], 0.24, 0.13, maga ? '#ffd23f' : '#fff3d8');
    b.ball([0, 1.06, 0], [0.25, 0.27, 0.25], skin, [0, 0, 0], 20);
    if (maga) b.add(blob((v) => v.set(v.x * 0.28, v.y * 0.29 + 0.01, v.z * 0.27 - 0.05)), '#ffd23f', { p: [0, 1.1, 0] }); // pañuelo
    else b.add(blob((v) => v.set(v.x * 0.27, v.y * 0.26, v.z * 0.24 - 0.05)), '#4a2814', { p: [0, 1.08, 0] });
    b.ball([0, 1.02, 0.25], [0.055, 0.05, 0.06], '#d98a62');
    eye(-0.1, 1.1, 0.22, 0.065);
    eye(0.1, 1.1, 0.22, 0.065);
    if (maga) b.add(new THREE.TorusGeometry(0.07, 0.022, 6, 12, Math.PI), '#b8243c', { p: [0, 0.94, 0.235], r: [0, 0, Math.PI] });
    else for (const s of [-1, 1]) b.ball([s * 0.075, 0.95, 0.245], [0.09, 0.035, 0.04], '#3a1d0d', [0, 0, -s * 0.35]);
  }
  const body = b.finish(rider);

  const arms = {};
  const legs = {};
  for (const s of [-1, 1]) {
    arms[s] = joint(rider, s * spec.arm[0], spec.arm[1], 0);
    new Part().limb([0, 0, 0], [0, -0.42, 0], 0.095, 0.075, spec.sleeve).ball([0, 0, 0], 0.1, spec.sleeve).ball([0, -0.48, 0], [0.095, 0.1, 0.095], spec.hand).finish(arms[s]);
    legs[s] = joint(rider, s * spec.legX, 0.1, 0.05);
    new Part()
      .ball([0, 0, 0], 0.125, spec.leg)
      .limb([0, 0, 0], [0, -0.42, 0], 0.125, 0.09, spec.leg)
      .limb([0, -0.36, 0], [0, -0.58, 0], 0.115, 0.1, spec.boot)
      .add(new THREE.CapsuleGeometry(0.085, 0.17, 4, 10), spec.boot, { p: [0, -0.62, 0.09], r: [Math.PI / 2, 0, 0] })
      .finish(legs[s]);
  }
  const hat = joint(rider, 0, spec.head, id === 'platano' ? -0.22 : 0);
  hat.add(buildHat(hatId, color, hats));
  if (id === 'papa') hat.scale.setScalar(1.12);
  hat.userData.y = spec.head;
  return { rider, hat, arms, legs, body };
}

// ------------------------------------------------------------------------ cabra
/** coat: { fur, dark, belly, horn } */
export function buildGoat({ coat, rider = 'vaquero', hat = 'paja', color, hats = [] }) {
  const { fur, dark, belly, horn } = coat;
  const root = new THREE.Group();
  const spin = joint(root, 0, 1.36, 0); // gira entera en el backflip
  const goat = joint(spin, 0, 0, 0); // gira sola en el kickflip y el 360

  // Cuerpo: estrecho, pecho hondo, barriga recogida y raya oscura en el lomo.
  const b = new Part();
  b.add(
    blob((v) => {
      const z = v.z;
      const deep = 0.42 + 0.07 * z;
      v.set(v.x * (0.33 + 0.05 * Math.cos(z * 2)), v.y * (v.y > 0 ? 0.36 : deep * (z < 0 ? 1 + 0.22 * z : 1)) + 0.03 * z, z * 0.92);
    }, 30, 22),
    (v) => (Math.abs(v.x) < 0.075 && v.y > 0.1 ? dark : v.y < -0.23 ? belly : fur),
  );
  // Pelo largo colgando, como las cabras de monte.
  for (let i = 0; i < 11; i++) {
    const z = -0.68 + i * 0.135;
    for (const s of [-1, 1]) {
      b.tuft([s * 0.27, -0.2, z], [s * 0.25, -1, -0.25], 0.24 + (i % 3) * 0.06, 0.09, i % 2 ? fur : belly);
      if (i % 2) b.tuft([s * 0.12, -0.33, z], [0, -1, -0.2], 0.24, 0.08, belly);
    }
  }
  for (let i = 0; i < 5; i++) b.tuft([(i - 2) * 0.1, -0.02 - (i % 2) * 0.1, 0.84], [(i - 2) * 0.12, -1, 0.45], 0.32, 0.1, i % 2 ? belly : fur);
  for (const s of [-1, 1]) {
    b.ball([s * 0.2, -0.06, -0.62], [0.17, 0.33, 0.27], fur); // anca
    b.ball([s * 0.19, -0.08, 0.6], [0.14, 0.3, 0.2], fur); // paletilla
  }
  // Cuello con crin.
  b.limb([0, 0.08, 0.72], [0, 0.78, 1.12], 0.25, 0.155, fur, 14);
  for (let i = 0; i < 6; i++) {
    const u = i / 5;
    b.tuft([0, lerp(0.3, 0.92, u), lerp(0.62, 0.98, u)], [0, 0.55, -1], 0.22, 0.075, dark);
    b.tuft([0, lerp(-0.02, 0.62, u), lerp(0.93, 1.2, u)], [0, -1, 0.35], 0.25, 0.08, belly);
  }
  // Manta con los colores del jugador, cincha y silla.
  const wrap = (r, len, arc, z) => {
    const g = new THREE.CylinderGeometry(r, r, len, 22, 1, true, Math.PI - arc, arc * 2);
    g.rotateX(Math.PI / 2);
    g.scale(1, 1.03, 1);
    g.translate(0, 0, z);
    return g;
  };
  b.add(wrap(0.405, 0.86, 1.95, -0.06), color);
  b.add(wrap(0.412, 0.1, 1.95, 0.32), '#fff6d8');
  b.add(wrap(0.412, 0.1, 1.95, -0.44), '#fff6d8');
  b.add(new THREE.TorusGeometry(0.4, 0.035, 6, 24), '#4a2614', { p: [0, -0.02, 0.1], s: [1, 1.08, 1] });
  b.add(blob((v) => v.set(v.x * 0.27, v.y * 0.09 + 0.42 + v.z * v.z * 0.13, v.z * 0.4 - 0.08)), '#7a4020');
  // Cencerro.
  b.add(new THREE.TorusGeometry(0.225, 0.04, 6, 20), '#c8202f', { p: [0, 0.42, 0.915], r: [-1.05, 0, 0] });
  b.add(new THREE.CylinderGeometry(0.06, 0.11, 0.17, 10), '#ffc930', { p: [0, 0.2, 1.13] });
  b.finish(goat);

  // Cabeza: larga y afilada, con lista clara y morro oscuro.
  const head = joint(goat, 0, 0.88, 1.16);
  const h = new Part();
  h.add(
    blob((v) => {
      const u = (v.z + 1) / 2;
      const k = 1 - 0.48 * u ** 1.4;
      v.set(v.x * 0.195 * k, v.y * 0.225 * k + 0.03 * Math.sin(u * 3), v.z * 0.4 + 0.15);
    }, 24, 18),
    (v) => (v.z > 0.46 ? '#3a2430' : Math.abs(v.x) < 0.045 && v.y > 0 ? belly : v.y < -0.1 ? belly : Math.abs(v.x) > 0.1 && v.z > 0.12 && v.y > 0.02 ? dark : fur),
    { r: [0.34, 0, 0] },
  );
  for (const s of [-1, 1]) {
    h.ball([s * 0.045, -0.1, 0.565], [0.024, 0.02, 0.02], '#12080e', [0, 0, 0], 8);
    // Ojos amarillos con la pupila horizontal: lo más cabra que hay.
    h.ball([s * 0.15, 0.1, 0.14], [0.075, 0.115, 0.115], '#ffe14a', [0, s * 0.35, 0], 16);
    h.add(new THREE.BoxGeometry(0.03, 0.042, 0.15), '#14090f', { p: [s * 0.218, 0.1 + s * 0.012, 0.165], r: [0, s * 0.35, 0] });
    h.ball([s * 0.15, 0.2, 0.13], [0.085, 0.035, 0.125], dark, [0.1, s * 0.35, -s * 0.25], 10);
    // Orejas largas y caídas hacia los lados.
    h.add(blob((v) => v.set(v.x * 0.25, v.y * 0.035 - Math.abs(v.x) * 0.02, v.z * 0.095 * (1 - 0.35 * v.x * s))), (v) => (v.z > -0.02 && Math.abs(v.x) > 0.24 ? '#ff9fae' : fur), { p: [s * 0.36, 0.04, -0.06], r: [0.5, -s * 0.15, -s * 0.42] });
    // Cuernos curvados hacia atrás, con anillos.
    const at = (u) => [s * (0.075 + 0.3 * u ** 1.6), 0.15 + 0.66 * Math.sin(u * 2), -0.05 - 0.4 * (1 - Math.cos(u * 2))];
    const n = 11;
    for (let i = 0; i < n; i++) {
      const u = i / n;
      const r = lerp(0.085, 0.022, u);
      h.limb(at(u), at((i + 1.15) / n), r * (i % 2 ? 1 : 1.2), lerp(0.085, 0.018, (i + 1) / n), i % 2 ? horn : new THREE.Color(horn).multiplyScalar(0.72).getStyle(), 8);
    }
  }
  h.tuft([0, 0.2, 0.02], [0, 0.6, 1], 0.24, 0.1, dark); // flequillo
  h.tuft([0.06, 0.19, 0.02], [0.4, 0.5, 1], 0.2, 0.07, dark);
  h.finish(head);

  // Mandíbula que mastica, con barba y una rama de hinojo.
  const jaw = joint(head, 0, -0.1, 0.12);
  const j = new Part();
  j.ball([0, -0.075, 0.2], [0.085, 0.055, 0.23], belly, [0.34, 0, 0]);
  j.add(new THREE.BoxGeometry(0.075, 0.055, 0.03), '#fffbe8', { p: [0, -0.085, 0.41], r: [0.3, 0, 0] });
  for (let i = 0; i < 7; i++) j.tuft([(i - 3) * 0.024, -0.13, 0.12 + (i % 3) * 0.05], [(i - 3) * 0.05, -1, 0.12], 0.46 - Math.abs(i - 3) * 0.07, 0.055, i % 2 ? belly : dark);
  j.finish(jaw);
  const fennel = joint(jaw, 0, -0.06, 0.4);
  const f = new Part();
  for (const [s, len, up] of [[1, 0.74, 0.28], [1, 0.56, 0.02], [-1, 0.42, 0.1]]) {
    const end = [s * len, up, 0.16];
    f.limb([-s * 0.05, 0, 0], end, 0.02, 0.013, '#58b83a', 6);
    for (let k = 1; k < 6; k++) {
      const u = k / 6;
      for (const d of [-1, 1]) f.tuft([end[0] * u, end[1] * u, end[2] * u], [s * 0.7, d * 0.8, 0.3 * d], 0.17, 0.013, k % 2 ? '#7ddc4a' : '#46a032'); // hojas como hilos
    }
    for (let k = 0; k < 9; k++) {
      const a = (k / 8) * TAU;
      const r = k === 8 ? 0 : 0.095;
      f.ball([end[0] + s * 0.05, end[1] + 0.03 + Math.cos(a) * r, end[2] + Math.sin(a) * r], 0.034, '#ffe02e', [0, 0, 0], 6); // flor
    }
  }
  f.finish(fennel);

  // Rabo corto y tieso.
  const tail = joint(goat, 0, 0.24, -0.86);
  new Part().tuft([0, 0, 0], [0, 1, -0.55], 0.4, 0.09, dark).tuft([0, 0.02, -0.03], [0, 0.7, -1], 0.3, 0.07, belly).finish(tail);

  // Patas finas con rodilla y pezuña partida.
  const legs = [];
  for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    const hip = joint(goat, sx * 0.2, -0.24, sz > 0 ? 0.6 : -0.64);
    new Part().limb([0, 0.1, 0], [0, -0.48, 0], sz > 0 ? 0.13 : 0.165, 0.065, fur).finish(hip);
    const knee = joint(hip, 0, -0.48, 0);
    const p = new Part();
    p.ball([0, 0, 0.01], [0.082, 0.085, 0.085], dark, [0, 0, 0], 10);
    p.limb([0, 0, 0], [0, -0.5, 0], 0.062, 0.052, dark);
    p.tuft([0, -0.45, -0.03], [0, -0.7, -1], 0.13, 0.05, fur);
    for (const d of [-1, 1]) p.add(new THREE.CylinderGeometry(0.045, 0.062, 0.13, 7), '#1b1218', { p: [d * 0.037, -0.56, 0.025], s: [0.8, 1, 1.35] });
    p.finish(knee);
    legs.push({ hip, knee, sx, sz });
  }

  const R = buildRider(rider, color, hat, hats);
  R.rider.position.set(0, 0.47, -0.1);
  spin.add(R.rider);
  // Lazo girando sobre la cabeza.
  const loop = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.035, 6, 32), glow('#ffe9b0'));
  loop.position.set(-0.3, 2.15, 0);
  R.rider.add(loop);
  return { root, spin, goat, head, jaw, fennel, tail, legs, loop, rider: R.rider, hat: R.hat, arms: R.arms, riderLegs: R.legs };
}

export function disposeGoat(m) {
  m.root.traverse((o) => {
    o.geometry?.dispose?.();
    if (o.material && !shared.has(o.material)) o.material.dispose();
  });
  m.root.removeFromParent();
}

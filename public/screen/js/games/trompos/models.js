// Peonzas y bestias. Las dos serpientes (dragón y morena) son un tubo que sigue
// el rastro de la cabeza; la cabra es la del risco, en gigante y encendida.
import * as THREE from '/vendor/three.module.js';
import { Part, blob, joint } from '../cabras/models.js';
import { buildClimber } from '../risco/models.js';

const TAU = Math.PI * 2;
const HALF = Math.PI / 2;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const cyl = (a, b, h, n = 28) => new THREE.CylinderGeometry(a, b, h, n);
const torus = (r, t, n = 40) => new THREE.TorusGeometry(r, t, 10, n);
const geo = (p) => p.finish(null, [0, 0, 0], null).geometry;
const hex = (c, k = 1) => new THREE.Color(c).multiplyScalar(k);

// ------------------------------------------------------------------- peonzas
// Silueta del aro de ataque de cada bestia: radio según el ángulo.
const EDGE = [
  (a) => 0.6 + 0.22 * (((a / TAU) * 3) % 1) ** 1.6, // dragón: tres garras
  (a) => 0.7 + 0.11 * Math.sin(a * 4), // morena: ondas
  (a) => 0.58 + 0.24 * Math.abs(Math.sin(a * 2)) ** 0.6, // guirre: cuatro alas
  (a) => 0.68 + (Math.sin(a * 6) > 0 ? 0.13 : 0), // cabra: seis topes
];

function plate(fn, h, bevel) {
  const s = new THREE.Shape();
  const n = 108;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const r = fn(a) - bevel;
    i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(r, 0);
  }
  return new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 }).rotateX(-HALF);
}

export const topMats = () => ({
  metal: new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.75, roughness: 0.24, envMapIntensity: 1.7 }),
  paint: new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.15, roughness: 0.28, envMapIntensity: 1.2 }),
});

export function buildTop(beast, tip, color, glow, M) {
  const root = new THREE.Group();
  const lean = joint(root, 0, 0, 0);
  const spin = joint(lean, 0, 0, 0);
  const add = (p, mat) => {
    const m = new THREE.Mesh(geo(p), mat);
    m.castShadow = true;
    m.receiveShadow = true;
    spin.add(m);
    return m;
  };
  const dark = hex(color, 0.45).getStyle();
  const metal = new Part();
  // Punta: fina para atacar, ancha para defender, de bola para aguantar.
  if (tip === 0) metal.add(cyl(0.2, 0.03, 0.3, 16), '#dfe6f2', { p: [0, 0.15, 0] });
  else if (tip === 1) metal.add(cyl(0.3, 0.2, 0.3, 20), '#aeb8c8', { p: [0, 0.15, 0] });
  else metal.ball([0, 0.13, 0], 0.14, '#ffe08a', [0, 0, 0], 16).add(cyl(0.22, 0.1, 0.16, 18), '#aeb8c8', { p: [0, 0.24, 0] });
  metal.add(cyl(0.56, 0.24, 0.16, 32), '#8d98ab', { p: [0, 0.38, 0] });
  metal.add(plate((a) => 0.7 + 0.05 * Math.sign(Math.sin(a * 9)), 0.07, 0.025), '#dce4f0', { p: [0, 0.45, 0] });
  metal.add(torus(0.3, 0.035), '#fff1c2', { p: [0, 0.77, 0], r: [HALF, 0, 0] });
  add(metal, M.metal);
  const body = new Part();
  body.add(plate(EDGE[beast], 0.12, 0.04), (v) => (Math.hypot(v.x, v.z) > 0.66 ? '#ffffff' : Math.sin(Math.atan2(v.z, v.x) * 6) > 0.55 ? dark : color), { p: [0, 0.58, 0] });
  body.add(cyl(0.34, 0.5, 0.1, 32), dark, { p: [0, 0.77, 0] });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.5;
    body.ball([Math.cos(a) * 0.47, 0.76, Math.sin(a) * 0.47], [0.09, 0.05, 0.09], '#ffffff', [0, 0, 0], 12);
  }
  add(body, M.paint);
  const chip = new THREE.Mesh(new THREE.SphereGeometry(0.23, 20, 10, 0, TAU, 0, HALF).scale(1, 0.55, 1), new THREE.MeshBasicMaterial({ color: hex(glow, 1.5) }));
  chip.position.y = 0.8;
  spin.add(chip);
  // Halo de giro: cuanta más cuerda, más se nota.
  const halo = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.9, 48).rotateX(-HALF), new THREE.MeshBasicMaterial({ color: hex(color, 1.4), transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide }));
  halo.position.y = 0.72;
  lean.add(halo);
  return { root, lean, spin, chip, halo };
}

// ------------------------------------------------------------------- bestias
/** Encendidas por el borde con el color de la bestia. */
function spirit(glow) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.05, side: THREE.DoubleSide });
  const c = hex(glow, 1);
  m.onBeforeCompile = (s) => {
    s.uniforms.uGlow = { value: c };
    s.fragmentShader = `uniform vec3 uGlow;\n${s.fragmentShader}`.replace(
      '#include <opaque_fragment>',
      `float rimK = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 3.2);
      outgoingLight += diffuseColor.rgb * 0.16 + uGlow * rimK * 0.85;
      #include <opaque_fragment>`,
    );
  };
  m.customProgramCacheKey = () => 'espiritu-trompo';
  return m;
}

const SNAKE = {
  dragon: { len: 13, r: 0.62, skin: (a, u) => (Math.sin(a) < -0.45 ? '#ffd46b' : (Math.floor(u * 60) + Math.floor(a * 2.6)) % 2 ? '#d92a1c' : '#f0482a'), spike: '#ffc53d' },
  morena: { len: 12, r: 0.8, skin: (a, u) => (Math.sin(a) < -0.6 ? '#f3dca0' : Math.sin(u * 95 + Math.sin(a * 3) * 2) + Math.sin(a * 4 + u * 40) > 0.75 ? '#ffd21f' : '#6b3a1c'), spike: '#8a4a1f' },
};
const RINGS = 64;
const SIDES = 14;

class Serpent {
  constructor(kind, mat) {
    this.k = SNAKE[kind];
    this.kind = kind;
    this.group = new THREE.Group();
    const g = (this.geo = new THREE.BufferGeometry());
    const n = (RINGS + 1) * (SIDES + 1);
    this.pos = new Float32Array(n * 3);
    this.nor = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const idx = [];
    const c = new THREE.Color();
    for (let i = 0; i <= RINGS; i++)
      for (let j = 0; j <= SIDES; j++) {
        const o = i * (SIDES + 1) + j;
        c.set(this.k.skin((j / SIDES) * TAU, i / RINGS)).toArray(col, o * 3);
        if (i < RINGS && j < SIDES) idx.push(o, o + 1, o + SIDES + 1, o + 1, o + SIDES + 2, o + SIDES + 1);
      }
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx);
    const tube = new THREE.Mesh(g, mat);
    tube.frustumCulled = false;
    tube.castShadow = true;
    // Cresta: púas en el dragón, aleta corrida en la morena.
    const fin = kind === 'morena';
    const sp = new Part();
    sp.add(new THREE.ConeGeometry(fin ? 0.3 : 0.17, fin ? 0.62 : 0.75, 5), this.k.spike, { p: [0, 0.3, 0], r: [-0.45, 0, 0], s: [fin ? 0.25 : 0.6, 1, 1] });
    this.spikes = new THREE.InstancedMesh(geo(sp), mat, 34);
    this.spikes.frustumCulled = false;
    this.head = new THREE.Group();
    const { top, jaw } = kind === 'dragon' ? dragonHead() : morenaHead();
    this.head.add(new THREE.Mesh(top, mat));
    this.jaw = joint(this.head, 0, -0.12, 0.1);
    this.jaw.add(new THREE.Mesh(jaw, mat));
    for (const m of [this.head.children[0], this.jaw.children[0]]) m.castShadow = true;
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 8), new THREE.MeshBasicMaterial({ color: hex(kind === 'dragon' ? '#fff27a' : '#ffffff', 2.2) }));
      eye.position.set(s * 0.44, 0.42, 0.5);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6).scale(0.5, 1.2, 1), new THREE.MeshBasicMaterial({ color: '#16040a' }));
      pupil.position.set(s * 0.54, 0.42, 0.6);
      this.head.add(eye, pupil);
    }
    this.group.add(tube, this.spikes, this.head);
    this.at = V();
    this.dir = V(0, 0, 1);
    this.trail = [];
    this.o = new THREE.Object3D();
  }

  /** Sale de la peonza: el cuerpo empieza enterrado justo debajo. */
  born(x, y, z) {
    this.at.set(x, y, z);
    this.trail = Array.from({ length: 80 }, (_, i) => V(x + Math.sin(i * 0.4) * 0.1, y - i * 0.25, z));
  }

  mouth(out) {
    return out.copy(this.at).addScaledVector(this.dir, 1.5);
  }

  pose({ to, look, open = 0, t, dt, ease = 7 }) {
    const was = this.at.clone();
    this.at.lerp(to, 1 - Math.exp(-dt * ease));
    const want = look ? look.clone().sub(this.at) : this.at.clone().sub(was);
    if (want.length() > 0.01) this.dir.lerp(want.normalize(), 1 - Math.exp(-dt * 9)).normalize();
    // Rastro a pasos iguales.
    while (this.trail[0].distanceTo(this.at) > 0.25) this.trail.unshift(this.trail[0].clone().lerp(this.at, 0.25 / this.trail[0].distanceTo(this.at)));
    this.trail.length = Math.min(this.trail.length, 90);
    const { len, r } = this.k;
    const p = V();
    const q = V();
    const T = V();
    const S = V();
    const U = V();
    const get = (d, out) => {
      if (d <= 0) return out.copy(this.at);
      const f = d / 0.25;
      const i = Math.min(this.trail.length - 2, Math.floor(f));
      return out.lerpVectors(this.trail[i], this.trail[i + 1], Math.min(1, f - i));
    };
    let s = 0;
    for (let i = 0; i <= RINGS; i++) {
      const u = i / RINGS;
      const d = u * len;
      get(d + 0.3, q);
      get(d - 0.3, p);
      T.subVectors(p, q).normalize();
      if (i < 3) T.lerp(this.dir, 1 - i / 3).normalize();
      S.set(0, 1, 0).cross(T);
      if (S.lengthSq() < 0.02) S.set(1, 0, 0);
      S.normalize();
      U.crossVectors(T, S);
      get(d, p).addScaledVector(S, Math.sin(d * 1.1 - t * 6) * 0.35 * Math.min(1, u * 5));
      const fat = r * (i < 3 ? 0.75 + 0.08 * i : 1) * (1 - u ** 2.2 * 0.92);
      for (let j = 0; j <= SIDES; j++) {
        const a = (j / SIDES) * TAU;
        const o = (i * (SIDES + 1) + j) * 3;
        const [ca, sa] = [Math.cos(a), Math.sin(a)];
        for (const [ax, k] of [['x', 0], ['y', 1], ['z', 2]]) {
          const nn = S[ax] * ca + U[ax] * sa;
          this.nor[o + k] = nn;
          this.pos[o + k] = p[ax] + nn * fat;
        }
      }
      if (i > 1 && i % 2 === 0 && s < 34) {
        this.o.position.copy(p).addScaledVector(U, fat * 0.8);
        this.o.up.copy(U);
        this.o.lookAt(q.copy(this.o.position).add(T));
        this.o.scale.setScalar(1.25 - u);
        this.o.updateMatrix();
        this.spikes.setMatrixAt(s++, this.o.matrix);
      }
    }
    this.spikes.count = s;
    this.spikes.instanceMatrix.needsUpdate = true;
    this.geo.attributes.position.needsUpdate = this.geo.attributes.normal.needsUpdate = true;
    this.head.position.copy(this.at);
    this.head.up.set(0, 1, 0);
    this.head.lookAt(p.copy(this.at).add(this.dir));
    this.jaw.rotation.x = 0.12 + open * 0.75;
  }
}

function dragonHead() {
  const p = new Part();
  const [red, gold, deep] = ['#e8341f', '#ffc53d', '#a81414'];
  p.add(blob((v) => v.set(v.x * 0.62 * (1 - 0.18 * v.z), v.y * 0.5 + 0.12, v.z * 0.72), 26, 18), (v) => (v.y > 0.42 ? deep : red));
  p.add(blob((v) => v.set(v.x * 0.42 * (1 - 0.12 * v.z), v.y * 0.24 + 0.1, v.z * 0.66 + 1), 24, 16), (v) => (v.y < 0 ? '#ffb39a' : red));
  for (const s of [-1, 1]) {
    p.ball([s * 0.2, 0.33, 1.5], [0.13, 0.11, 0.13], deep).ball([s * 0.22, 0.35, 1.62], 0.05, '#2a0508');
    p.ball([s * 0.4, 0.62, 0.45], [0.2, 0.09, 0.3], gold, [0.25, 0, -s * 0.5]);
    // Cuernos y melena
    let a = [s * 0.3, 0.5, -0.1];
    for (let i = 1; i <= 7; i++) {
      const u = i / 7;
      const b = [s * (0.3 + 0.55 * u), 0.5 + 0.95 * u - 0.15 * u * u, -0.1 - 1.15 * u ** 1.5];
      p.limb(a, b, 0.17 * (1.1 - u), 0.17 * (0.98 - u), i % 2 ? '#fff2cf' : gold, 9);
      a = b;
    }
    for (let i = 0; i < 9; i++) p.tuft([s * 0.5, 0.45 - i * 0.12, -0.25 - (i % 3) * 0.12], [s * 0.9, 0.35 - i * 0.12, -1.1], 0.95 - i * 0.04, 0.16, i % 2 ? gold : '#ff7a1f');
    // Bigotes
    a = [s * 0.36, 0.05, 1.35];
    for (let i = 1; i <= 8; i++) {
      const u = i / 8;
      const b = [s * (0.36 + 1.1 * u), 0.05 + 0.5 * Math.sin(u * 4), 1.35 - 1.5 * u];
      p.limb(a, b, 0.055 * (1.1 - u), 0.055 * (0.98 - u), gold, 6);
      a = b;
    }
    for (let i = 0; i < 4; i++) p.tuft([s * 0.3, -0.06, 0.75 + i * 0.24], [0, -1, 0.1], i === 3 ? 0.34 : 0.22, 0.06, '#ffffff');
  }
  const j = new Part();
  j.add(blob((v) => v.set(v.x * 0.38 * (1 - 0.15 * v.z), v.y * 0.15 - 0.1, v.z * 0.72 + 0.75), 22, 14), (v) => (v.y > -0.07 ? '#c22a3a' : gold));
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) j.tuft([s * 0.27, 0, 0.6 + i * 0.22], [0, 1, 0.1], 0.2, 0.05, '#ffffff');
  for (let i = 0; i < 5; i++) j.tuft([(i - 2) * 0.12, -0.2, 1.1 - Math.abs(i - 2) * 0.12], [0, -1, 0.1], 0.5, 0.09, '#ff7a1f');
  return { top: geo(p), jaw: geo(j) };
}

function morenaHead() {
  const p = new Part();
  const skin = (v) => (Math.sin(v.x * 9) + Math.sin(v.z * 8 + v.y * 6) > 0.85 ? '#ffd21f' : '#6b3a1c');
  p.add(blob((v) => v.set(v.x * 0.72 * (1 - 0.32 * Math.max(0, v.z)), v.y * 0.6 + 0.12 + 0.1 * (1 - v.z), v.z * 1.15 + 0.35), 30, 20), (v) => (v.y < -0.16 ? '#e2647a' : skin(v)));
  for (const s of [-1, 1]) {
    p.ball([s * 0.4, 0.62, 0.42], [0.24, 0.1, 0.3], '#4a2410', [0.3, 0, -s * 0.55]); // ceño
    p.limb([s * 0.16, 0.2, 1.38], [s * 0.2, 0.34, 1.58], 0.05, 0.03, '#ffd21f', 8);
    for (let i = 0; i < 6; i++) p.tuft([s * (0.5 - i * 0.05), -0.1, 0.35 + i * 0.2], [0, -1, 0.1], 0.36 + (i % 2) * 0.12, 0.075, '#ffffff');
  }
  const j = new Part();
  j.add(blob((v) => v.set(v.x * 0.58 * (1 - 0.3 * Math.max(0, v.z)), v.y * 0.22 - 0.14, v.z * 0.95 + 0.4), 26, 14), (v) => (v.y > -0.1 ? '#e2647a' : skin(v)));
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) j.tuft([s * (0.46 - i * 0.05), -0.02, 0.3 + i * 0.19], [0, 1, 0.1], 0.32 + (i % 2) * 0.1, 0.07, '#ffffff');
  return { top: geo(p), jaw: geo(j) };
}

/** Guirre: el alimoche canario, blanco con la cara amarilla y las puntas negras. */
class Guirre {
  constructor(mat) {
    this.group = new THREE.Group();
    this.body = joint(this.group, 0, 0, 0);
    const mesh = (p, parent) => {
      const m = new THREE.Mesh(geo(p), mat);
      m.castShadow = true;
      parent.add(m);
    };
    const b = new Part();
    b.add(blob((v) => v.set(v.x * 0.62, v.y * 0.55, v.z * 1.25), 26, 18), (v) => (v.y < -0.2 ? '#fff6df' : '#f4ead2'));
    for (let i = 0; i < 7; i++) b.limb([0, 0, -1], [(i - 3) * 0.24, 0.05, -2.3 + Math.abs(i - 3) * 0.12], 0.2, 0.1, i % 2 ? '#ffffff' : '#e6dcc2', 6);
    for (let i = 0; i < 16; i++) b.tuft([Math.cos(i * 0.4) * 0.42, Math.sin(i * 0.4) * 0.4 + 0.1, 0.95], [Math.cos(i * 0.4), Math.sin(i * 0.4) + 0.2, -0.5], 0.55, 0.14, i % 2 ? '#ffe9b0' : '#ffffff');
    for (const s of [-1, 1]) {
      b.limb([s * 0.28, -0.4, -0.2], [s * 0.34, -0.95, 0.1], 0.13, 0.08, '#ffcf5a');
      for (let i = 0; i < 3; i++) b.tuft([s * 0.34 + (i - 1) * 0.1, -0.98, 0.12], [(i - 1) * 0.5, -0.8, 0.9], 0.42, 0.07, '#33231a');
    }
    mesh(b, this.body);
    this.head = joint(this.body, 0, 0.42, 1.35);
    const h = new Part();
    h.ball([0, 0, 0], [0.36, 0.38, 0.42], '#ffc21f', [0, 0, 0], 20);
    h.limb([0, -0.02, 0.3], [0, -0.06, 0.85], 0.17, 0.1, '#ffdf7a', 12).limb([0, -0.05, 0.82], [0, -0.4, 1.02], 0.1, 0.02, '#2a1c18', 10);
    for (let i = 0; i < 9; i++) h.tuft([(i - 4) * 0.07, 0.28 - Math.abs(i - 4) * 0.04, -0.15], [(i - 4) * 0.14, 0.8, -0.8], 0.7, 0.09, i % 2 ? '#ffffff' : '#ffe9b0');
    for (const s of [-1, 1]) h.ball([s * 0.26, 0.1, 0.24], [0.1, 0.11, 0.11], '#ff3b1f').ball([s * 0.33, 0.11, 0.29], 0.045, '#12060a').ball([s * 0.25, 0.22, 0.24], [0.15, 0.04, 0.16], '#c98a10', [0.2, 0, -s * 0.45]);
    mesh(h, this.head);
    // Dos tramos de ala por lado, con sus plumas.
    this.wings = [-1, 1].map((s) => {
      const arm = joint(this.body, s * 0.45, 0.2, 0.3);
      const a = new Part();
      a.limb([0, 0, 0], [s * 2, 0, 0.1], 0.22, 0.16, '#fff6df', 10);
      for (let i = 0; i < 9; i++) a.add(blob((v) => v.set(v.x * 0.2, v.y * 0.035, v.z * 0.85)), i % 2 ? '#ffffff' : '#efe4c8', { p: [s * (0.15 + i * 0.23), -0.02 - (i % 2) * 0.03, -0.72] });
      mesh(a, arm);
      const tip = joint(arm, s * 2, 0, 0.1);
      const f = new Part();
      f.limb([0, 0, 0], [s * 1.5, 0, -0.1], 0.16, 0.07, '#fff6df', 10);
      for (let i = 0; i < 9; i++) f.add(blob((v) => v.set(v.x * 0.15, v.y * 0.03, v.z * (0.95 + i * 0.05))), i > 1 ? '#231c2b' : '#efe4c8', { p: [s * (0.1 + i * 0.2), -(i % 2) * 0.03, -0.72 + i * 0.05], r: [0, -s * i * 0.13, 0] });
      mesh(f, tip);
      return { s, arm, tip };
    });
    this.group.scale.setScalar(1.25);
    this.at = this.group.position;
    this.dir = V(0, 0, 1);
  }

  born(x, y, z) {
    this.at.set(x, y, z);
  }

  mouth(out) {
    return out.copy(this.at).addScaledVector(this.dir, 2.4);
  }

  pose({ to, look, t, dt, ease = 6 }) {
    this.at.lerp(to, 1 - Math.exp(-dt * ease));
    const want = (look || V(0, 1, 30)).clone().sub(this.at).normalize();
    this.dir.lerp(want, 1 - Math.exp(-dt * 7)).normalize();
    this.group.lookAt(V().copy(this.at).add(this.dir));
    const f = Math.sin(t * 11);
    for (const { s, arm, tip } of this.wings) {
      arm.rotation.z = s * (0.25 + f * 0.6);
      tip.rotation.z = s * (Math.sin(t * 11 - 0.9) * 0.6);
    }
    this.body.position.y = -f * 0.25;
    this.head.rotation.x = 0.15 + f * 0.08;
  }
}

class Titan {
  constructor(mat) {
    this.m = buildClimber({ breed: 'majorera', coat: { fur: '#7a5a3a', dark: '#3a2418', belly: '#f4e2bd', horn: '#ffe08a' }, gear: 'cencerro', color: '#6fdc3a' }, { fur: mat });
    if (this.m.roll) this.m.roll.visible = false;
    this.group = this.m.root;
    this.group.scale.setScalar(2.1);
    this.at = this.group.position;
    this.dir = V(0, 0, 1);
  }

  born(x, y, z) {
    this.at.set(x, y - 2, z);
  }

  mouth(out) {
    return out.copy(this.at).addScaledVector(this.dir, 3).setY(this.at.y + 5);
  }

  pose({ to, look, t, dt, air = 0, ease = 9 }) {
    this.at.lerp(V().copy(to), 1 - Math.exp(-dt * ease));
    const want = (look || V(0, 0, 30)).clone().sub(this.at).setY(0);
    if (want.length() > 0.2) this.dir.lerp(want.normalize(), 1 - Math.exp(-dt * 8)).normalize();
    this.group.rotation.y = Math.atan2(this.dir.x, this.dir.z);
    this.m.goat.rotation.x = -air * 0.4 + (air ? 0 : Math.sin(t * 9) * 0.04);
    for (const { hip, knee, sz } of this.m.legs) {
      hip.rotation.x += ((air ? -sz * 1.1 : 0) - hip.rotation.x) * Math.min(1, dt * 14);
      knee.rotation.x += ((air ? sz * 1.2 : 0) - knee.rotation.x) * Math.min(1, dt * 14);
    }
    this.m.head.rotation.x = air ? 0.5 : -0.15 + Math.sin(t * 7) * 0.12;
    if (this.m.jaw) this.m.jaw.rotation.x = 0.35;
  }
}

export function buildBeast(id, glow) {
  const mat = spirit(glow);
  const b = id === 'guirre' ? new Guirre(mat) : id === 'cabra' ? new Titan(mat) : new Serpent(id, mat);
  b.dispose = () => {
    b.group.traverse((o) => {
      o.geometry?.dispose();
      if (o.material?.isMeshBasicMaterial && o.material.side !== THREE.BackSide) o.material.dispose();
    });
    mat.dispose();
    b.group.removeFromParent();
  };
  return b;
}

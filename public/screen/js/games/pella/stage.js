// El decorado: monte de pinos, medianías con su molino, pueblo de colores y la
// plaza con la báscula, el mar y el Teide al fondo.
import * as THREE from '/vendor/three.module.js';
import { Part } from '../cabras/models.js';
import { cactus, house, mill, palm, sails } from '../golf/props.js';
import { L, SCALE_S, TAIL } from './course.js';
import { barrier, church, fan, pine } from './models.js';

const TAU = Math.PI * 2;
const HALF = Math.PI / 2;
const geo = (p) => p.finish(null, [0, 0, 0], null).geometry;
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const cyl = (a, b, h, n = 20) => new THREE.CylinderGeometry(a, b, h, n);
const C = new THREE.Color();
const smooth = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const wave = (x, z) => Math.sin(x * 0.043 + 1) * Math.sin(z * 0.037) + 0.5 * Math.sin(x * 0.11 + z * 0.07);

export const LIGHT = { sun: ['#ffe9c4', 3.1, [-9, 14, 6]], sky: ['#bfe2ff', '#c99a6a', 1.5], fog: ['#cfe6f4', 110, 620] };

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// Suelos más oscuros y fríos que el gofio, para que el reguero cante.
const earth = (base, spots) => () =>
  canvasTexture(512, 512, (g) => {
    g.fillStyle = base;
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 520; i++) {
      g.fillStyle = spots[i % spots.length];
      const [x, y, r] = [Math.random() * 512, Math.random() * 512, 3 + Math.random() ** 2 * 24];
      for (const [ox, oy] of [[0, 0], [-512, 0], [512, 0], [0, -512], [0, 512]]) {
        g.beginPath();
        g.ellipse(x + ox, y + oy, r, r * 0.7, i, 0, TAU);
        g.fill();
      }
    }
  });
const ROADS = {
  monte: earth('#7d4a35', ['#8a5540', '#70402e', '#94614066', '#5f3626', '#a06a4655']),
  campo: earth('#96503a', ['#a25c44', '#874430', '#b06a4c66', '#7a3c2c', '#c07a5644']),
  pueblo: () =>
    canvasTexture(512, 512, (g) => {
      g.fillStyle = '#5c566c';
      g.fillRect(0, 0, 512, 512);
      for (let j = 0; j < 12; j++) {
        for (let i = -1; i < 9; i++) {
          g.fillStyle = ['#8a8398', '#7d768c', '#968ea2', '#837b94'][(i * 7 + j * 5 + 20) % 4];
          g.beginPath();
          g.roundRect(i * 64 + (j % 2) * 32 + 3, j * 42.67 + 3, 58, 37, 11);
          g.fill();
        }
      }
    }),
};

export class Stage {
  constructor(course) {
    this.course = course;
    this.group = new THREE.Group();
    this.solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });
    this.bouncy = [];
    const n = course.samples;
    this.up = course.at(300, 10).x > course.at(300, -10).x ? 1 : -1; // el monte queda a un lado y el mar al otro
    this.floorY = course.at(L + 30).y;
    this.seaY = this.floorY - 13;
    this.end = n.at(-1);
    this.road();
    this.terrain();
    this.edges();
    this.isles();
    this.forest();
    this.village();
    this.plaza();
    this.obstacles();
    this.sky();
  }

  mesh(g, mat = this.solid, shadow = true) {
    const o = new THREE.Mesh(g, mat);
    o.castShadow = o.receiveShadow = shadow;
    this.group.add(o);
    return o;
  }

  /** Coloca una pieza en el camino. ry = 0: mirando cuesta arriba, hacia las corredoras. */
  spot(o, s, x, ry = 0, up = 0) {
    const q = this.course.at(s, x);
    o.position.set(q.x, this.ground(s, x) + up, q.z);
    o.rotation.y = -q.yaw + ry;
    return o;
  }

  /** Altura del terreno a los lados del camino. */
  ground(s, x) {
    const c = this.course;
    const S = Math.max(-40, Math.min(L + TAIL + 18, s));
    const flat = smooth(L - 14, L + 8, s) * 20;
    const d = Math.abs(x) - c.half(S) - 1.6 - flat;
    let y = c.at(S).y + Math.max(0, -40 - s) * 0.34 - smooth(L + 74, L + 112, s) * 30 - Math.max(0, s - L - 112) * 0.5;
    if (d <= 0) return y;
    const q = c.at(S, x);
    const k = smooth(0, 22, d);
    y += wave(q.x, q.z) * 2.4 * k;
    if (x * this.up > 0) y += k * (d * 0.3 - Math.max(0, (d - 55) / 40) ** 2 * 22);
    else y += -k * (d * 0.2 + (d / 60) ** 2 * 9);
    return y;
  }

  // ------------------------------------------------------------------- suelos
  road() {
    const c = this.course;
    for (const [id, a, b] of [['monte', -40, 232], ['campo', 228, 484], ['pueblo', 480, L + TAIL - 8]]) {
      const [pos, uv, idx] = [[], [], []];
      const cols = 8;
      let row = 0;
      for (let s = a; s <= b; s += 2, row++) {
        const w = c.half(s) + 1.3;
        for (let i = 0; i <= cols; i++) {
          const x = -w + (2 * w * i) / cols;
          const q = c.at(s, x, id === 'campo' ? 0.004 : 0);
          pos.push(q.x, q.y, q.z);
          uv.push(x / 9, s / 9);
          if (i < cols && s + 2 <= b) {
            const k = row * (cols + 1) + i;
            idx.push(k, k + 1, k + cols + 1, k + 1, k + cols + 2, k + cols + 1);
          }
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      this.mesh(g, new THREE.MeshStandardMaterial({ map: ROADS[id](), roughness: 0.96, side: THREE.DoubleSide })).castShadow = false;
    }
  }

  terrain() {
    const n = this.course.samples;
    const xs = n.map((q) => q.x);
    const zs = n.map((q) => q.z);
    const M = 210;
    const step = 6;
    const [x0, x1, z0, z1] = [Math.min(...xs) - M, Math.max(...xs) + M, Math.min(...zs) - 90, Math.max(...zs) + 120];
    const [nx, nz] = [Math.ceil((x1 - x0) / step), Math.ceil((z1 - z0) / step)];
    const [pos, col, idx] = [[], [], []];
    for (let j = 0; j <= nz; j++) {
      for (let i = 0; i <= nx; i++) {
        const [x, z] = [x0 + i * step, z0 + j * step];
        let best = 1e18;
        let k = 0;
        for (let q = 0; q < n.length; q += 3) {
          const d = (n[q].x - x) ** 2 + (n[q].z - z) ** 2;
          if (d < best) [best, k] = [d, q];
        }
        // Proyección exacta sobre ese tramo.
        const a = n[k];
        const [sx, sz] = [Math.sin(a.yaw), -Math.cos(a.yaw)];
        const s = -40 + k * 2 + (x - a.x) * sx + (z - a.z) * sz;
        const side = (x - a.x) * Math.cos(a.yaw) + (z - a.z) * Math.sin(a.yaw);
        const y = this.ground(s, side) - 0.45;
        pos.push(x, y, z);
        const u = wave(x * 2.3, z * 2.1) * 0.5 + 0.5;
        if (y < this.seaY + 3) C.set('#e9cf98');
        else if (s < 230) C.set('#4f7a3a').lerp(new THREE.Color('#7f8a3f'), u);
        else if (s < 480) C.set(Math.floor((y + 500) / 2.2) % 2 ? '#8fae48' : '#c9a850').lerp(new THREE.Color('#6f9a44'), u * 0.6); // bancales
        else C.set('#c79a62').lerp(new THREE.Color('#8f9f52'), u);
        col.push(C.r, C.g, C.b);
        if (i < nx && j < nz) {
          const q = j * (nx + 1) + i;
          idx.push(q, q + nx + 1, q + 1, q + 1, q + nx + 1, q + nx + 2);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    this.mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true })).castShadow = false;
  }

  /** Repite una geometría por el camino, a trozos para que solo se pinte lo que se ve. */
  many(g, list, { bounce = 0, shadow = true } = {}) {
    const chunks = new Map();
    for (const q of list) {
      const k = Math.floor(q.s / 70);
      if (!chunks.has(k)) chunks.set(k, []);
      chunks.get(k).push(q);
    }
    const o = new THREE.Object3D();
    for (const [k, part] of chunks) {
      const m = new THREE.InstancedMesh(g, this.solid, part.length);
      part.forEach((q, i) => {
        this.spot(o, q.s, q.x, q.ry || 0, q.up || 0);
        if (Array.isArray(q.k)) o.scale.set(...q.k);
        else o.scale.setScalar(q.k || 1);
        o.updateMatrix();
        m.setMatrixAt(i, o.matrix);
        if (q.c) m.setColorAt(i, C.set(q.c));
      });
      m.castShadow = shadow;
      m.receiveShadow = true;
      m.computeBoundingSphere();
      m.boundingSphere.radius += 1;
      this.group.add(m);
      if (bounce) this.bouncy.push({ m, ph: k * 1.7 + bounce });
    }
  }

  edges() {
    const c = this.course;
    const rock = geo(new Part().add(new THREE.DodecahedronGeometry(0.62, 0), '#ffffff', { s: [1.1, 0.75, 1] }));
    const list = [];
    for (let s = -38; s < L - 2; s += 1.35) {
      for (const k of [-1, 1]) {
        const h = Math.abs(Math.sin(s * 91.7 + k)) % 1;
        list.push({ s, x: k * (c.half(s) + 0.75), ry: h * 6, k: 0.75 + h * 0.4, up: 0.15, c: s < 230 ? ['#6f7a5a', '#7f7a6e'][Math.floor(h * 2)] : s < 480 ? ['#a08a78', '#8a7468'][Math.floor(h * 2)] : ['#fff4e2', '#f0dcc4'][Math.floor(h * 2)] });
      }
    }
    this.many(rock, list);
  }

  // ----------------------------------------------------------------- desvíos
  isles() {
    const c = this.course;
    for (const f of c.forks) {
      const mid = f.side * (9.6 - f.lane - 1.7);
      const [pos, col, idx] = [[], [], []];
      let row = 0;
      const wall = { pinos: '#7f7a6e', molino: '#a08a78', casas: '#fff4e2' }[f.isle];
      const top = { pinos: '#5f8a3f', molino: '#a8b04c', casas: '#c9a46a' }[f.isle];
      for (let s = f.from; s <= f.to; s += 1, row++) {
        const [a, b] = c.isle(Math.min(f.to - 0.02, s + 0.02)) || [mid, mid];
        for (const [x, y, k] of [[a, -0.3, wall], [a, 0.95, wall], [a + 0.12, 1.05, top], [b - 0.12, 1.05, top], [b, 0.95, wall], [b, -0.3, wall]]) {
          const q = c.at(s, x, y);
          pos.push(q.x, q.y, q.z);
          C.set(k);
          if (k === wall) C.multiplyScalar(0.85 + 0.3 * (Math.abs(Math.sin(s * 12.9)) % 1));
          col.push(C.r, C.g, C.b);
        }
        if (s + 1 <= f.to) for (let i = 0; i < 5; i++) {
          const k = row * 6 + i;
          idx.push(k, k + 1, k + 6, k + 1, k + 7, k + 6);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      this.mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide, flatShading: true }));
      this.signs(f);
      const len = f.to - f.from;
      if (f.isle === 'pinos') this.many(pine(), [0.2, 0.36, 0.52, 0.68, 0.84].map((u, i) => ({ s: f.from + len * u, x: mid, ry: i * 2, k: 0.8 + (i % 2) * 0.2, up: 0.9 })));
      if (f.isle === 'casas') [0.24, 0.42, 0.6, 0.78].forEach((u, i) => this.spot(this.mesh(house(['#ffd166', '#5fc4b8', '#ff8fa3', '#8fb8ff'][i], ['#8a4a2a', '#ffffff', '#7a3fd0', '#ffffff'][i], 1 + (i % 2))), f.from + len * u, mid, (f.side > 0 ? 1 : -1) * HALF, 0.8));
      if (f.isle === 'molino') {
        const m = this.spot(this.mesh(mill()), f.from + len * 0.5, mid, 0, 0.8);
        m.scale.setScalar(1.15);
        this.sails = new THREE.Mesh(sails(4.4), this.solid);
        this.sails.position.set(0, 4.3, 2.45);
        this.sails.castShadow = true;
        m.add(this.sails);
        this.many(cactus(), [0.16, 0.27, 0.74, 0.85].map((u, i) => ({ s: f.from + len * u, x: mid, ry: i, up: 0.9 })));
      }
    }
  }

  /** Dos tablas en la punta: por dónde hay mucho y por dónde hay poco. */
  signs(f) {
    const board = (a, b, color, dir) => {
      const t = canvasTexture(512, 256, (g) => {
        g.fillStyle = color;
        g.beginPath();
        const p = [[20, 20], [400, 20], [496, 128], [400, 236], [20, 236]];
        p.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](dir > 0 ? x : 512 - x, y));
        g.fill();
        g.textAlign = 'center';
        g.fillStyle = '#2a1408';
        const x = dir > 0 ? 218 : 294;
        g.font = '900 72px system-ui';
        g.fillText(a, x, 108, 350);
        g.font = '64px system-ui';
        g.fillText(b, x, 196, 350);
      });
      return new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.8), new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0.35 }));
    };
    const o = new THREE.Group();
    const post = new THREE.Mesh(geo(new Part().limb([0, 0, 0], [0, 4.6, 0], 0.14, 0.11, '#6a3f22')), this.solid);
    const tight = board('ESTRECHA', '🌰🍌🧀🍯', '#ffd23f', f.side);
    const wide = board('ANCHA', '🌰', '#e8dcc8', -f.side);
    tight.position.set(f.side * 1.9, 3.7, 0.15);
    wide.position.set(-f.side * 1.9, 2.4, 0.15);
    for (const b of [tight, wide]) b.castShadow = true;
    o.add(post, tight, wide);
    this.group.add(this.spot(o, f.from + 1.5, f.side * (9.6 - f.lane - 1.7)));
  }

  // -------------------------------------------------------------------- monte
  forest() {
    const c = this.course;
    const R = (a, b) => a + Math.random() * (b - a);
    const pines = [];
    for (let s = -75; s < 262; s += 1.5) for (const k of [-1, 1]) {
      if (s < -36 || Math.random() < 0.9) pines.push({ s, x: k * (c.half(Math.max(-38, s)) + 3 + R(0, 1) ** 1.8 * 60), ry: R(0, 6), k: R(0.9, 1.7) });
    }
    for (let i = 0; i < 26; i++) pines.push({ s: R(-90, -44), x: R(-26, 26), ry: i, k: R(1, 1.6) });
    this.many(pine(), pines);
    const bush = new Part();
    for (let i = 0; i < 6; i++) bush.ball([Math.cos(i * 2.4) * 0.4, 0.3 + (i % 3) * 0.16, Math.sin(i * 2.4) * 0.4], 0.42, i % 2 ? '#5f9a3f' : '#7fb04a', [0, 0, 0], 7);
    for (let i = 0; i < 7; i++) bush.ball([Math.cos(i * 2.1) * 0.6, 0.55 + (i % 2) * 0.25, Math.sin(i * 2.1) * 0.6], 0.09, '#ffe04a', [0, 0, 0], 5);
    const list = [];
    for (let s = -36; s < L - 20; s += 2.6) for (const k of [-1, 1]) if (Math.random() < 0.6) list.push({ s, x: k * (c.half(s) + 2.2 + R(0, 5)), ry: R(0, 6), k: R(0.6, 1.3) });
    this.many(geo(bush), list);
    // Medianías: palmeras y cardones.
    const mids = [[], []];
    for (let s = 240; s < 480; s += 7) for (const k of [-1, 1]) mids[Math.floor(R(0, 2))].push({ s: s + R(-2, 2), x: k * (c.half(s) + 4 + R(0, 16)), ry: R(0, 6), k: R(0.9, 1.5) });
    this.many(palm(), mids[0]);
    this.many(cactus(), mids[1]);
  }

  // ------------------------------------------------------------------- pueblo
  village() {
    const c = this.course;
    const walls = ['#ffd166', '#ff8fa3', '#5fc4b8', '#ffffff', '#ffa65a', '#9fc4ff', '#c9e27a'];
    const trims = ['#8a4a2a', '#2f6f86', '#ffffff', '#c9583a'];
    const kinds = walls.map((w, i) => ({ g: house(w, trims[i % 4], 1 + ((i + 1) % 3)), list: [] }));
    let n = 0;
    for (let s = 492; s < L - 16; s += 5.2) for (const k of [-1, 1]) kinds[(n++ * 3 + (k > 0 ? 1 : 0)) % 7].list.push({ s, x: k * (c.half(s) + 6.2), ry: -k * HALF, k: 1.5 });
    for (let s = 258; s < 480; s += 34) for (const k of [-1, 1]) kinds[n++ % 7].list.push({ s, x: k * (c.half(s) + 12), ry: -k * HALF + 0.3, k: 1.6 });
    for (const q of kinds) this.many(q.g, q.list);

    // Banderines de lado a lado.
    const flags = new Part();
    const W = 8.9;
    for (const k of [-1, 1]) flags.limb([k * W, -0.5, 0], [k * W, 12.2, 0], 0.11, 0.07, '#f4efe6');
    // Por encima de la cámara más alta, para que no crucen por delante de la pella.
    const sag = (x) => 12.1 - 1.1 * (1 - (x / W) ** 2);
    for (let i = 0; i < 18; i++) {
      const x = -W + ((i + 0.5) / 18) * 2 * W;
      const [a, b] = [x - W / 18, x + W / 18];
      flags.limb([a, sag(a), 0], [b, sag(b), 0], 0.02, 0.02, '#ffffff', 4);
      flags.add(new THREE.ConeGeometry(0.36, 0.72, 4), ['#ffffff', '#1f7fd0', '#ffd400', '#e8423a', '#2fae6a'][i % 5], { p: [x, sag(x) - 0.38, 0], r: [Math.PI, 0, 0], s: [1, 1, 0.12] });
    }
    const list = [];
    for (let s = 496; s < L - 6; s += 15) list.push({ s, x: 0, k: [(c.half(s) + 1.5) / W, 1, 1] });
    for (const s of [6, 246, 402]) list.push({ s, x: 0, k: [(c.half(s) + 1.5) / W, 1, 1] });
    this.many(geo(flags), list);

    // El gentío.
    const people = [[true, '#d8243c', '#ffd23f', '#eab083'], [false, '#3a2320', '#2fae6a', '#d99a6c'], [true, '#2f78f0', '#ff8ab0', '#a56d45'], [false, '#3a2320', '#e8423a', '#f3c39c']];
    people.forEach((q, i) => {
      const l = [];
      for (let s = 488 + i; s < L - 3; s += 4.4) for (const k of [-1, 1]) if (Math.random() < 0.62) l.push({ s: s + Math.random(), x: k * (c.half(s) + 2 + Math.random() * 1.1), ry: -k * HALF });
      for (const s of [2, 5, 9, 14, 20]) l.push({ s: s + i * 0.9, x: (i % 2 ? 1 : -1) * (c.half(s) + 2.1), ry: (i % 2 ? -1 : 1) * HALF });
      // En la plaza, en corro por detrás de la báscula.
      for (let j = 0; j < 13; j++) {
        const a = ((j * 4 + i) / 51) * Math.PI;
        const r = 21 + (j % 2) * 1.3;
        l.push({ s: L + 26 + Math.sin(a) * r, x: Math.cos(a) * r, ry: Math.atan2(-Math.cos(a), Math.sin(a) * 1) });
      }
      this.many(fan(...q), l, { bounce: i + 1 });
    });
  }

  // -------------------------------------------------------------------- plaza
  plaza() {
    // El suelo redondo, el arco de meta, la iglesia y la báscula.
    const t = ROADS.pueblo();
    t.repeat.set(8, 8);
    const disc = this.mesh(new THREE.CircleGeometry(37, 48).rotateX(-HALF), new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 }));
    disc.castShadow = false;
    this.spot(disc, L + 34, 0, 0, 0.03);
    const ring = this.mesh(new THREE.RingGeometry(35.6, 37, 60).rotateX(-HALF), new THREE.MeshStandardMaterial({ color: '#fff4e2' }));
    ring.castShadow = false;
    this.spot(ring, L + 34, 0, 0, 0.05);

    const arch = new Part();
    const W = this.course.half(L) + 1.4;
    for (const k of [-1, 1]) {
      arch.add(cyl(0.45, 0.55, 7.4, 16), (v) => (Math.floor(v.y * 1.4 + 20) % 2 ? '#1f7fd0' : '#ffffff'), { p: [k * W, 3.7, 0] });
      arch.ball([k * W, 7.7, 0], 0.7, '#ffd400');
    }
    for (let i = 0; i <= 34; i++) {
      const u = (i / 34) * 2 - 1;
      arch.ball([u * W, 7.1 + 1.3 * (1 - u * u), 0], 0.42, ['#4fae4a', '#ff4d6d', '#4fae4a', '#ffd23f'][i % 4], [0, 0, 0], 8);
    }
    this.spot(this.mesh(geo(arch)), L, 0);
    const name = canvasTexture(1024, 200, (g) => {
      g.fillStyle = '#d8243c';
      g.fillRect(0, 0, 1024, 200);
      g.fillStyle = '#ffd23f';
      g.fillRect(0, 0, 1024, 14);
      g.fillRect(0, 186, 1024, 14);
      g.fillStyle = '#fff';
      g.font = '900 104px system-ui';
      g.textAlign = 'center';
      g.fillText('A LA BÁSCULA', 512, 136, 980);
    });
    const sign = this.mesh(new THREE.PlaneGeometry(10, 1.95), new THREE.MeshStandardMaterial({ map: name, side: THREE.DoubleSide, emissive: '#ffffff', emissiveMap: name, emissiveIntensity: 0.3 }));
    this.spot(sign, L, 0, 0, 7.1);

    const ch = this.spot(this.mesh(church()), L + 60, this.up * 13, this.up * -0.25);
    ch.scale.setScalar(1.15);
    for (const x of [-27, -20, 26, 21]) this.spot(this.mesh(palm()), L + 48 + Math.abs(x) * 0.2, x, x).scale.setScalar(1.5);
    this.buildScale();
  }

  buildScale() {
    const o = new THREE.Group();
    const p = new Part();
    // Dos postes con arco de madera y flores; en medio cuelga la esfera.
    for (const k of [-1, 1]) {
      p.add(box(0.7, 10.6, 0.7), '#8a5230', { p: [k * 4.1, 5.3, -2.7] });
      p.add(box(1.2, 0.5, 1.2), '#5a3420', { p: [k * 4.1, 0.25, -2.7] });
    }
    p.add(box(9.8, 0.8, 0.8), '#8a5230', { p: [0, 10.7, -2.7] });
    for (let i = 0; i < 22; i++) p.ball([-4.8 + (i / 21) * 9.6, 11.2 + Math.sin(i * 2) * 0.1, -2.6], 0.36, ['#ff4d6d', '#ffd23f', '#ffffff', '#4fae4a'][i % 4], [0, 0, 0], 8);
    p.add(cyl(3.7, 4, 0.3, 44), '#5a3420', { p: [0, 0.15, 0] });
    o.add(new THREE.Mesh(geo(p), this.solid));
    const plate = new THREE.Mesh(geo(new Part().add(cyl(3.3, 3.3, 0.35, 44), (v) => (v.y > 0.1 ? '#ffe08a' : '#d8243c'), {}).add(new THREE.TorusGeometry(3.3, 0.14, 8, 50), '#ffffff', { r: [HALF, 0, 0], p: [0, 0.17, 0] })), this.solid);
    plate.position.y = 0.75;
    const face = canvasTexture(512, 512, (g) => {
      g.fillStyle = '#d8243c';
      g.beginPath();
      g.arc(256, 256, 256, 0, TAU);
      g.fill();
      g.fillStyle = '#fffaf0';
      g.beginPath();
      g.arc(256, 256, 226, 0, TAU);
      g.fill();
      g.fillStyle = '#2a1408';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      for (let i = 0; i <= 30; i++) {
        const a = (-0.75 + (i / 30) * 1.5) * Math.PI;
        const big = i % 5 === 0;
        g.save();
        g.translate(256 + Math.sin(a) * 206, 256 - Math.cos(a) * 206);
        g.rotate(a);
        g.fillRect(big ? -5 : -2, 0, big ? 10 : 4, big ? 30 : 18);
        g.restore();
        if (big) {
          g.font = '900 40px system-ui';
          g.fillText(String(i * 10), 256 + Math.sin(a) * 148, 256 - Math.cos(a) * 148);
        }
      }
      g.font = '900 44px system-ui';
      g.fillText('KILOS', 256, 400);
    });
    const dial = new THREE.Mesh(new THREE.CircleGeometry(2.3, 48), new THREE.MeshStandardMaterial({ map: face, roughness: 0.6, emissive: '#ffffff', emissiveMap: face, emissiveIntensity: 0.2 }));
    dial.position.set(0, 8.9, -2.2);
    const needle = new THREE.Mesh(geo(new Part().add(box(0.14, 1.7, 0.06), '#1b1420', { p: [0, 0.65, 0] }).ball([0, 0, 0], [0.24, 0.24, 0.1], '#ffd23f')), this.solid);
    needle.position.set(0, 8.9, -2.08);
    o.add(plate, dial, needle);
    o.traverse((q) => (q.castShadow = q.receiveShadow = true));
    this.group.add(this.spot(o, SCALE_S, 0));
    this.scale = { o, plate, needle };
  }

  // ---------------------------------------------------------------- estorbos
  obstacles() {
    const c = this.course;
    for (const w of c.walls) this.spot(this.mesh(barrier(w.hw, w.kind)), w.s, w.x);
    this.water = new THREE.MeshStandardMaterial({ color: '#2f9fe0', emissive: '#0f5f9f', emissiveIntensity: 0.35, roughness: 0.08, metalness: 0.1 });
    const mud = new THREE.MeshStandardMaterial({ color: '#4a2f28', roughness: 0.6 });
    for (const q of c.pools) {
      const shape = (k) => {
        const g = new THREE.CircleGeometry(q.r * k, 36);
        const a = g.attributes.position;
        for (let i = 1; i < a.count; i++) {
          const an = Math.atan2(a.getY(i), a.getX(i));
          const f = 1 + 0.08 * Math.sin(an * 3 + q.s) + 0.05 * Math.sin(an * 5);
          a.setXY(i, a.getX(i) * f, a.getY(i) * f);
        }
        return g.rotateX(-HALF);
      };
      for (const [k, mat, up] of [[1.16, mud, 0.05], [1, this.water, 0.08]]) {
        const o = this.mesh(shape(k), mat);
        o.castShadow = false;
        this.spot(o, q.s, q.x, 0, up);
        o.rotation.set(0, 0, 0);
        const a = c.at(q.s);
        // Tumbado sobre la cuesta.
        o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-a.slope * Math.sin(a.yaw), 1, a.slope * Math.cos(a.yaw)).normalize());
      }
    }
  }

  // -------------------------------------------------------------------- cielo
  sky() {
    const e = this.end;
    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(2600, 32, 20),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        vertexShader: 'varying vec3 v; void main(){ v = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'varying vec3 v; void main(){ float y = v.y; vec3 k = mix(vec3(1.05, 1.18, 1.25), vec3(0.36, 0.74, 1.15), smoothstep(-0.02, 0.2, y)); k = mix(k, vec3(0.07, 0.27, 0.68), smoothstep(0.15, 0.75, y)); gl_FragColor = vec4(k, 1.0); }',
      }),
    );
    this.dome.renderOrder = -1;
    this.group.add(this.dome);
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(5200, 5200).rotateX(-HALF), new THREE.MeshStandardMaterial({ color: '#1f78b8', roughness: 0.35, metalness: 0.1 }));
    sea.position.set(e.x, this.seaY, e.z);
    this.group.add(sea);
    // El Teide al otro lado del mar, con su nieve y su faldón de nubes.
    const peak = cyl(26, 760, 480, 90);
    const g = new THREE.CylinderGeometry(26, 760, 480, 90, 24, true);
    peak.dispose();
    const a = g.attributes.position;
    const col = [];
    for (let i = 0; i < a.count; i++) {
      const [x, y, z] = [a.getX(i), a.getY(i), a.getZ(i)];
      const u = (y + 240) / 480;
      const an = Math.atan2(z, x);
      const r = (26 + 734 * (1 - u) ** 1.75) * (1 + 0.07 * Math.sin(an * 7) * (1 - u) + 0.05 * Math.sin(an * 17 + u * 4));
      a.setXYZ(i, Math.cos(an) * r, y, Math.sin(an) * r);
      const lit = 0.5 + 0.5 * Math.cos(an - 2.6);
      C.set('#5f7fae').lerp(new THREE.Color('#a8b4d0'), lit * 0.7);
      if (u + 0.07 * Math.sin(an * 11) > 0.74) C.set(lit > 0.5 ? '#ffffff' : '#c3d4f0');
      col.push(C.r, C.g, C.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const teide = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
    teide.position.set(e.x - this.up * 330, this.seaY + 215, e.z - 1500);
    this.group.add(teide);
    const puffs = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffffff').multiplyScalar(1.6), fog: false }), 70);
    const o = new THREE.Object3D();
    for (let i = 0; i < 70; i++) {
      const s = 26 + Math.random() * 50;
      o.position.set(teide.position.x + (Math.random() - 0.5) * 1500, this.seaY + 80 + Math.random() * 40, teide.position.z + 520 + Math.random() * 90);
      o.scale.set(s * 2.2, s * 0.42, s);
      o.updateMatrix();
      puffs.setMatrixAt(i, o.matrix);
    }
    puffs.frustumCulled = false;
    this.clouds = puffs;
    this.group.add(puffs);
  }

  /** kg: lo que marca la báscula. */
  update(t, dt, kg = 0) {
    if (this.sails) this.sails.rotation.z = -t * 0.9;
    this.clouds.position.x = Math.sin(t * 0.02) * 60;
    for (const { m, ph } of this.bouncy) m.position.y = Math.abs(Math.sin(t * 4.4 + ph)) * 0.28;
    this.water.emissiveIntensity = 0.35 + Math.sin(t * 3) * 0.12;
    const { plate, needle } = this.scale;
    const k = Math.min(1, dt * 9);
    plate.position.y += (0.78 - Math.min(0.32, kg * 0.0014) - plate.position.y) * k;
    const shiver = kg ? Math.sin(t * 34) * 0.012 : 0;
    needle.rotation.z += ((0.75 - (Math.min(300, kg) / 300) * 1.5) * Math.PI + shiver - needle.rotation.z) * k;
  }

  dispose() {
    this.group.traverse((o) => {
      o.geometry?.dispose();
      if (o.material) {
        o.material.map?.dispose();
        o.material.dispose();
      }
      o.dispose?.();
    });
    this.group.removeFromParent();
  }
}

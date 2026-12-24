// Decorados: patio canario, plaza del pueblo y salón de Nochebuena.
import * as THREE from '/vendor/three.module.js';
import { Part } from '../cabras/models.js';
import { house, palm } from '../golf/props.js';

const TAU = Math.PI * 2;
const HALF = Math.PI / 2;
const BACK = -10.6; // pared del fondo
const FRONT = 13.5; // lo que se ve detrás de las abuelas cuando salen de frente
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const cyl = (a, b, h, n = 18) => new THREE.CylinderGeometry(a, b, h, n);
const cone = (r, h, n = 16) => new THREE.ConeGeometry(r, h, n);
const torus = (r, t, n = 24) => new THREE.TorusGeometry(r, t, 8, n);
const geo = (p) => p.finish(null, [0, 0, 0], null).geometry;

export const THEMES = {
  patio: { sun: ['#fff0d2', 2.9, [-8, 15, 9]], sky: ['#a8dcff', '#ffe2b8', 1.5], fog: ['#bfe6f7', 48, 110] },
  plaza: { sun: ['#ffd8a0', 3, [10, 12, 8]], sky: ['#ffd9c4', '#d8a884', 1.45], fog: ['#ffd3a8', 48, 110] },
  salon: { sun: ['#ffe6c8', 2.1, [-5, 15, 10]], sky: ['#fff0e0', '#a8889a', 1.5], fog: ['#1a1230', 60, 130] },
};

function canvasTexture(w, h, draw, rx, ry) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  return t;
}

const FLOORS = {
  // Losa hidráulica.
  patio: () =>
    canvasTexture(256, 256, (g) => {
      g.fillStyle = '#f6ecdb';
      g.fillRect(0, 0, 256, 256);
      for (const [x, y] of [[0, 0], [256, 0], [0, 256], [256, 256], [128, 128]]) {
        for (const [r, c] of [[92, '#ecd3bb'], [78, '#f6ecdb'], [60, '#cfe0da'], [30, '#f6ecdb'], [16, '#ecd3bb']]) {
          g.fillStyle = c;
          g.beginPath();
          for (let i = 0; i <= 64; i++) {
            const a = (i / 64) * TAU;
            const q = r * (1 + 0.13 * Math.cos(a * 4));
            g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
          }
          g.fill();
        }
      }
      g.strokeStyle = 'rgba(120,95,75,0.28)';
      g.lineWidth = 3;
      g.strokeRect(0, 0, 128, 128);
      g.strokeRect(128, 128, 128, 128);
      g.strokeRect(0, 0, 256, 256);
    }, 18, 13.3),
  plaza: () =>
    canvasTexture(256, 256, (g) => {
      g.fillStyle = '#8f8378';
      g.fillRect(0, 0, 256, 256);
      for (let j = 0; j < 8; j++) {
        for (let i = -1; i < 4; i++) {
          const v = (i * 37 + j * 53 + 90) % 5;
          g.fillStyle = ['#d8c9b4', '#cdbca6', '#e0d3c0', '#c4b19b', '#d3c2ab'][v];
          g.fillRect(i * 64 + (j % 2) * 32 + 2, j * 32 + 2, 60, 28);
        }
      }
    }, 15, 11),
  salon: () =>
    canvasTexture(256, 256, (g) => {
      for (let j = 0; j < 8; j++) {
        for (let i = -1; i < 3; i++) {
          g.fillStyle = ['#b08a68', '#a67f5e', '#b89372', '#a07a5a'][(i * 3 + j * 5 + 8) % 4];
          g.fillRect(i * 128 + ((j * 47) % 128), j * 32, 126, 31);
          g.fillStyle = 'rgba(60,25,10,0.14)';
          for (let k = 0; k < 3; k++) g.fillRect(i * 128 + ((j * 47) % 128), j * 32 + 6 + k * 9, 126, 1.5);
        }
      }
    }, 12, 9),
};

// Muebles: el origen está en el suelo y en el centro; miran a las abuelas (+Z).
const SOLIDS = {
  mesa(p, s) {
    for (const x of [-1, 1]) for (const z of [-1, 1]) p.limb([x * (s.w / 2 - 0.2), 0, z * (s.d / 2 - 0.2)], [x * (s.w / 2 - 0.2), 0.95, z * (s.d / 2 - 0.2)], 0.06, 0.07, '#7a4a26');
    const hule = (v) => ((Math.floor(v.x * 3.2 + 50) + Math.floor(v.z * 3.2 + 50) + Math.floor(v.y * 3.2)) % 2 ? '#ffffff' : '#ff5a6e');
    p.add(new THREE.BoxGeometry(s.w, 0.07, s.d, 20, 1, 12), hule, { p: [0, 1, 0] });
    p.add(new THREE.BoxGeometry(s.w, 0.34, 0.03, 20, 2, 1), hule, { p: [0, 0.84, s.d / 2] });
    p.add(cyl(0.34, 0.24, 0.12), '#ffffff', { p: [-0.8, 1.1, 0.1] });
    for (let i = 0; i < 9; i++) p.ball([-0.8 + Math.cos(i * 2.4) * 0.18, 1.18 + (i % 3) * 0.06, 0.1 + Math.sin(i * 2.4) * 0.18], 0.1, i % 2 ? '#b98a5a' : '#a87848', [0, 0, 0], 8); // papas arrugadas
    p.add(cyl(0.16, 0.12, 0.12), '#ffffff', { p: [-0.2, 1.1, 0.35] });
    p.add(cyl(0.13, 0.13, 0.03), '#e0452e', { p: [-0.2, 1.16, 0.35] });
    p.add(cyl(0.16, 0.18, 0.46), '#7fc4e8', { p: [0.9, 1.26, -0.2] });
    p.limb([0.4, 1.04, 0.3], [0.4, 1.35, 0.3], 0.1, 0.09, '#ffe9a8');
  },
  pila(p, s) {
    p.add(box(s.w, 1, s.d), '#e9e4dc', { p: [0, 0.5, 0] });
    p.add(box(s.w * 0.52, 0.06, s.d * 0.7), '#7fd0e8', { p: [-0.35, 1.02, 0] });
    p.add(box(s.w + 0.1, 0.12, 0.12), '#d2cabe', { p: [0, 1.04, s.d / 2] });
    for (let i = 0; i < 5; i++) p.add(box(0.5, 0.05, 0.06), '#c9c0b2', { p: [0.62, 1.04, -0.35 + i * 0.17] });
    p.limb([-0.35, 1, -0.5], [-0.35, 1.55, -0.5], 0.045, 0.045, '#c9ccd8');
    p.limb([-0.35, 1.55, -0.5], [-0.35, 1.45, -0.15], 0.045, 0.035, '#c9ccd8');
    for (let i = 0; i < 6; i++) p.ball([-0.55 + i * 0.1, 1.06, 0.1 + (i % 2) * 0.12], 0.09, '#ffffff', [0, 0, 0], 8);
  },
  maceta(p, s) {
    const r = s.w / 2;
    p.add(cyl(r, r * 0.68, 0.72, 24), '#c9683f', { p: [0, 0.36, 0] });
    p.add(torus(r, 0.08), '#dc7c50', { p: [0, 0.7, 0], r: [HALF, 0, 0] });
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4;
      const q = r * Math.sqrt(i / 26);
      p.ball([Math.cos(a) * q, 0.86 + (1 - q / r) * 0.35, Math.sin(a) * q], [0.2, 0.12, 0.2], i % 2 ? '#3f9a48' : '#57b857', [Math.sin(a) * 0.4, 0, 0], 8);
      if (i % 2) for (let k = 0; k < 4; k++) p.ball([Math.cos(a) * q + Math.cos(k * 1.6) * 0.07, 1.04 + (1 - q / r) * 0.35, Math.sin(a) * q + Math.sin(k * 1.6) * 0.07], 0.075, i % 4 === 1 ? '#ff3b5c' : '#ff7ab0', [0, 0, 0], 7);
    }
  },
  fuente(p, s) {
    p.add(cyl(1.75, 1.85, 0.75, 8), '#cbb9a2', { p: [0, 0.37, 0], r: [0, Math.PI / 8, 0] });
    p.add(torus(1.72, 0.12, 8), '#e2d4bf', { p: [0, 0.76, 0], r: [HALF, 0, Math.PI / 8] });
    p.add(cyl(1.55, 1.55, 0.05, 24), '#4fc4e0', { p: [0, 0.74, 0] });
    p.add(cyl(0.2, 0.32, 1.3), '#d8c8b0', { p: [0, 1.1, 0] });
    p.add(cyl(0.85, 0.3, 0.3, 20), '#e2d4bf', { p: [0, 1.8, 0] });
    p.add(cyl(0.72, 0.72, 0.04, 20), '#7fdcf0', { p: [0, 1.95, 0] });
    p.ball([0, 2.15, 0], 0.2, '#e2d4bf');
  },
  banco(p, s) {
    for (let i = 0; i < 4; i++) p.add(box(s.w, 0.07, 0.15), i % 2 ? '#2f8f5a' : '#37a368', { p: [0, 0.5, -0.24 + i * 0.18] });
    for (let i = 0; i < 3; i++) p.add(box(s.w, 0.13, 0.06), i % 2 ? '#2f8f5a' : '#37a368', { p: [0, 0.65 + i * 0.17, -0.36] });
    for (const x of [-1, 1]) {
      p.limb([x * 1.15, 0, 0.25], [x * 1.15, 0.5, 0.25], 0.05, 0.05, '#2b2b38');
      p.limb([x * 1.15, 0, -0.35], [x * 1.15, 1.02, -0.38], 0.05, 0.05, '#2b2b38');
      p.limb([x * 1.15, 0.72, -0.35], [x * 1.15, 0.72, 0.3], 0.045, 0.045, '#2b2b38');
    }
  },
  helados(p, s) {
    p.add(box(s.w, 1.05, s.d), (v) => (Math.floor(v.x * 2.6 + 40) % 2 ? '#ffffff' : '#ff8fc0'), { p: [0, 0.72, 0] });
    p.add(box(s.w + 0.1, 0.1, s.d + 0.1), '#ffffff', { p: [0, 1.28, 0] });
    for (const x of [-0.7, 0.7]) p.add(cyl(0.28, 0.28, 0.1), '#2b2b38', { p: [x, 0.28, s.d / 2 + 0.03], r: [HALF, 0, 0] });
    for (let i = 0; i < 4; i++) p.ball([-0.66 + i * 0.44, 1.36, 0.1], 0.18, ['#ff9fc4', '#fff3d0', '#8a5230', '#9be8b0'][i], [0, 0, 0], 12);
    p.limb([0.9, 1.3, -0.45], [0.9, 2.5, -0.45], 0.04, 0.04, '#ffffff');
    p.add(cone(1.5, 0.6, 12), (v) => (Math.floor(((Math.atan2(v.z, v.x - 0.4) + Math.PI) / TAU) * 11.99) % 2 ? '#ff5a8f' : '#ffffff'), { p: [0.4, 2.65, -0.2] });
    p.add(cone(0.2, 0.55), '#e0a04a', { p: [-0.8, 1.65, -0.4], r: [Math.PI, 0, 0] });
    p.ball([-0.8, 2, -0.4], 0.24, '#ff9fc4');
  },
  sofa(p, s) {
    const c = (v) => (Math.sin(v.x * 9) * Math.sin(v.y * 11 + v.z * 9) > 0.55 ? '#ffb0a0' : '#b8455a');
    p.ball([0, 0.35, 0], [s.w / 2, 0.32, s.d / 2], '#9c3548', [0, 0, 0], 18);
    for (const x of s.w > 3 ? [-1, 0, 1] : [0]) {
      p.ball([x * 1.2, 0.6, 0.18], [0.68, 0.19, 0.58], c, [0, 0, 0], 20);
      p.ball([x * 1.2, 0.92, -0.42], [0.68, 0.36, 0.26], c, [0, 0, 0], 20);
    }
    for (const x of [-1, 1]) {
      p.add(cyl(0.24, 0.24, s.d - 0.1), '#c9566a', { p: [x * (s.w / 2 - 0.2), 0.8, 0], r: [HALF, 0, 0] });
      p.add(box(0.44, 0.7, s.d - 0.1), '#b8455a', { p: [x * (s.w / 2 - 0.2), 0.42, 0] });
    }
    // Tapete de ganchillo, como manda la ley.
    for (const x of s.w > 3 ? [-1.2, 1.2] : [0]) p.add(cyl(0.34, 0.34, 0.03, 16), '#fffaf0', { p: [x, 1.08, -0.2], r: [HALF - 0.35, 0, 0] });
    if (s.w > 3) p.ball([-1.4, 0.88, 0.1], [0.3, 0.3, 0.13], '#ffd23f', [-0.4, 0.2, 0.2], 14);
  },
  sillon(p, s) {
    SOLIDS.sofa(p, { ...s, w: 2 });
    p.ball([0, 0.72, 0.12], [0.55, 0.18, 0.5], '#3f8f96', [0, 0, 0], 16);
  },
  cena(p, s) {
    for (const x of [-1, 1]) for (const z of [-1, 1]) p.limb([x * (s.w / 2 - 0.25), 0, z * (s.d / 2 - 0.25)], [x * (s.w / 2 - 0.25), 0.95, z * (s.d / 2 - 0.25)], 0.07, 0.08, '#6b3f22');
    p.add(box(s.w, 0.08, s.d), '#ffffff', { p: [0, 1, 0] });
    p.add(box(s.w, 0.42, 0.04), (v) => (v.y < 0.68 ? '#ffd23f' : '#c9203f'), { p: [0, 0.82, s.d / 2] });
    p.add(box(s.w, 0.03, 0.5), '#c9203f', { p: [0, 1.05, 0] });
    p.ball([0, 1.28, 0], [0.42, 0.26, 0.3], '#b86a2e', [0, 0, 0], 16); // pata al horno
    p.limb([0.35, 1.3, 0], [0.75, 1.42, 0], 0.09, 0.05, '#f3e2c8');
    p.add(cyl(0.62, 0.5, 0.07, 24), '#dfe4f2', { p: [0, 1.08, 0] });
    for (const x of [-1.9, -1.2, 1.2, 1.9]) {
      p.add(cyl(0.25, 0.2, 0.05), '#ffffff', { p: [x, 1.07, 0.55] });
      p.ball([x, 1.12, 0.55], [0.13, 0.08, 0.13], ['#ff8a5a', '#7fc850', '#ffd9a0', '#ff6b81'][Math.round(x + 2) % 4], [0, 0, 0], 9);
      p.limb([x + 0.2, 1.04, -0.4], [x + 0.2, 1.5, -0.4], 0.08, 0.035, '#2f6b3a');
    }
    for (const x of [-0.8, 1]) p.limb([x, 1.04, -0.1], [x, 1.5, -0.1], 0.04, 0.035, '#fff6e0');
  },
  arbol(p) {
    p.limb([0, 0, 0], [0, 0.7, 0], 0.17, 0.15, '#7a4a26');
    for (let i = 0; i < 4; i++) {
      const r = 1.25 - i * 0.27;
      const y = 0.5 + i * 0.78;
      p.add(cone(r, 1.25, 22), i % 2 ? '#1f7a45' : '#26905a', { p: [0, y + 0.6, 0] });
      for (let k = 0; k < 9; k++) {
        const a = k * 0.7 + i;
        p.ball([Math.cos(a) * r * 0.86, y + 0.12, Math.sin(a) * r * 0.86], 0.09, ['#ff3b5c', '#ffd23f', '#5ac8ff', '#ff8fd0'][(k + i) % 4], [0, 0, 0], 8);
      }
    }
  },
  regalos(p) {
    const gift = (x, y, z, a, b, c, m, r) => {
      p.add(box(a, b, c), m, { p: [x, y + b / 2, z], r: [0, r, 0] });
      p.add(box(a + 0.02, b + 0.02, 0.13), '#ffe9a0', { p: [x, y + b / 2, z], r: [0, r, 0] });
      p.add(box(0.13, b + 0.02, c + 0.02), '#ffe9a0', { p: [x, y + b / 2, z], r: [0, r, 0] });
      for (const s of [-1, 1]) p.add(torus(0.1, 0.035, 12), '#ffe9a0', { p: [x + s * 0.09, y + b + 0.07, z], r: [0, 0, s * 0.5] });
    };
    gift(-0.4, 0, 0, 0.95, 0.6, 0.9, '#3e8bff', 0.1);
    gift(0.55, 0, 0.1, 0.75, 0.5, 0.75, '#2fae6a', -0.2);
    gift(-0.1, 0.62, -0.05, 0.62, 0.4, 0.6, '#ff4d6d', 0.5);
  },
};

export class Stage {
  constructor(place) {
    this.group = new THREE.Group();
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 });
    this.sheets = [];
    this.wobble = [];
    const t = FLOORS[place.id]();
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(54, 40).rotateX(-HALF), new THREE.MeshStandardMaterial({ map: t, roughness: place.id === 'salon' ? 0.42 : 0.75 }));
    floor.position.z = -1;
    floor.receiveShadow = true;
    this.group.add(floor);
    for (const s of place.solids) this.solid(s);
    this.back = new THREE.Group(); // lo de detrás de las abuelas: solo en los planos de frente
    this.group.add(this.back);
    this[place.id]();
  }

  add(part, x = 0, y = 0, z = 0, ry = 0, scale = 1, parent = this.group) {
    const m = new THREE.Mesh(part.isBufferGeometry ? part : geo(part), this.mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    m.scale.setScalar(scale);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  solid(s) {
    if (s.kind === 'sabana') return this.sheet(s);
    const m = s.kind === 'palmera' ? this.add(palm(), s.x, 0, s.z, s.x > 0 ? Math.PI : 0, 1.25) : (() => {
      const p = new Part();
      SOLIDS[s.kind](p, s);
      return this.add(p, s.x, 0, s.z);
    })();
    this.wobble.push({ s, m });
  }

  sheet(s) {
    const p = new Part();
    for (const x of [-1, 1]) {
      p.limb([x * (s.w / 2 + 0.12), 0, 0], [x * (s.w / 2 + 0.12), 2.5, 0], 0.07, 0.06, '#8a5a30');
      p.limb([x * (s.w / 2 + 0.12) - 0.3, 2.3, 0], [x * (s.w / 2 + 0.12) + 0.3, 2.3, 0], 0.045, 0.045, '#8a5a30');
    }
    p.limb([-s.w / 2, 2.28, 0], [s.w / 2, 2.28, 0], 0.018, 0.018, '#f4f0e6', 6);
    for (let i = 0; i < 5; i++) p.add(box(0.06, 0.2, 0.09), ['#ff5a6e', '#ffd23f', '#3e8bff'][i % 3], { p: [(i / 4 - 0.5) * (s.w - 0.4), 2.28, 0] });
    this.add(p, s.x, 0, s.z);
    const g = new THREE.PlaneGeometry(s.w, 2, 18, 8);
    const flores = canvasTexture(256, 128, (c) => {
      c.fillStyle = s.color;
      c.fillRect(0, 0, 256, 128);
      for (let i = 0; i < 26; i++) {
        const x = (i * 71) % 256;
        const y = (i * 43) % 128;
        for (let k = 0; k < 5; k++) {
          c.fillStyle = i % 2 ? '#ff8fb8' : '#7fb4ff';
          c.beginPath();
          c.arc(x + Math.cos(k * 1.257) * 6, y + Math.sin(k * 1.257) * 6, 4.5, 0, TAU);
          c.fill();
        }
        c.fillStyle = '#ffd23f';
        c.beginPath();
        c.arc(x, y, 3.5, 0, TAU);
        c.fill();
      }
    }, 1, 1);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: flores, side: THREE.DoubleSide, roughness: 0.85 }));
    m.position.set(s.x, 1.28, s.z);
    m.castShadow = m.receiveShadow = true;
    this.group.add(m);
    this.sheets.push({ s, g, base: g.attributes.position.array.slice() });
  }

  /** Bombillas que brillan de verdad: `pts` = [x, y, z, color]. */
  bulbs(pts, r = 0.1) {
    const m = new THREE.InstancedMesh(new THREE.SphereGeometry(r, 8, 6), new THREE.MeshBasicMaterial({ fog: false }), pts.length);
    const M = new THREE.Matrix4();
    pts.forEach(([x, y, z, c], i) => {
      m.setMatrixAt(i, M.makeTranslation(x, y, z));
      m.setColorAt(i, new THREE.Color(c).multiplyScalar(2.6));
    });
    this.group.add(m);
    this.lamps = { m, pts };
  }

  /** Pared con zócalo, puerta y ventanas; `dir` = hacia dónde mira. */
  wall(z, dir, h, wall, base, wood, glass, parent) {
    const p = new Part();
    p.add(box(54, h, 0.5), wall, { p: [0, h / 2, 0] });
    p.add(box(54, 0.9, 0.62), base, { p: [0, 0.45, 0] });
    p.add(box(54, 0.25, 0.8), wood, { p: [0, h, 0] });
    const f = dir * 0.28;
    for (let x = -21; x <= 21; x += 6) {
      if (x === 3) {
        p.add(box(1.9, 3, 0.12), wood, { p: [x, 1.5, f + dir * 0.06] });
        p.add(box(0.75, 2.6, 0.16), '#7a4a26', { p: [x - 0.42, 1.35, f + dir * 0.08] });
        p.add(box(0.75, 2.6, 0.16), '#7a4a26', { p: [x + 0.42, 1.35, f + dir * 0.08] });
        p.ball([x + 0.12, 1.4, f + dir * 0.2], 0.07, '#ffd23f');
        continue;
      }
      p.add(box(1.9, 2, 0.12), wood, { p: [x, 2.35, f + dir * 0.03] });
      p.add(box(1.55, 1.65, 0.14), glass, { p: [x, 2.35, f + dir * 0.05] });
      p.add(box(0.09, 1.65, 0.2), wood, { p: [x, 2.35, f + dir * 0.05] });
      p.add(box(1.55, 0.09, 0.2), wood, { p: [x, 2.35, f + dir * 0.05] });
    }
    return this.add(p, 0, 0, z, 0, 1, parent);
  }

  geraniums(z, dir, parent) {
    const p = new Part();
    for (let x = -21; x <= 21; x += 6) {
      if (x === 3) continue;
      p.add(box(1.8, 0.3, 0.4), '#c9683f', { p: [x, 1.25, dir * 0.55] });
      for (let i = 0; i < 9; i++) {
        p.ball([x - 0.75 + i * 0.19, 1.48 + (i % 2) * 0.08, dir * (0.52 + (i % 3) * 0.08)], 0.14, '#3f9a48', [0, 0, 0], 7);
        p.ball([x - 0.75 + i * 0.19, 1.62 + (i % 2) * 0.08, dir * (0.6 + (i % 3) * 0.06)], 0.09, ['#ff3b5c', '#ff7ab0', '#ffffff'][i % 3], [0, 0, 0], 7);
      }
    }
    this.add(p, 0, 0, z, 0, 1, parent);
  }

  patio() {
    this.wall(BACK, 1, 5.2, '#fffaf0', '#5a6a78', '#2f7f5a', '#35506e');
    this.geraniums(BACK, 1);
    this.wall(FRONT, -1, 5.2, '#fff4dc', '#5a6a78', '#2f7f5a', '#35506e', this.back);
    this.geraniums(FRONT, -1, this.back);
    const p = new Part();
    // Tejas y platos de cerámica.
    for (let i = 0; i < 90; i++) p.add(cyl(0.2, 0.2, 1.3, 7), i % 2 ? '#d9623f' : '#c04f33', { p: [-26.7 + i * 0.6, 5.45, 0.35], r: [HALF - 0.45, 0, 0] });
    for (const [x, y, c] of [[-6, 3.9, '#3e8bff'], [-0.2, 3.2, '#ff9f1c'], [0.6, 2.2, '#2fae6a'], [6, 3.9, '#ff5a6e'], [12, 3.9, '#3e8bff']]) {
      p.add(cyl(0.34, 0.3, 0.08, 20), '#ffffff', { p: [x, y, 0.32], r: [HALF, 0, 0] });
      p.add(cyl(0.2, 0.2, 0.1, 16), c, { p: [x, y, 0.33], r: [HALF, 0, 0] });
    }
    this.add(p, 0, 0, BACK);
    for (const [x, z] of [[-14.5, -8], [14.5, -8.4], [-16, 3]]) this.solidLook('maceta', x, z, 1.6);
    this.add(palm(), -19, 0, -7, 0.6, 1.5);
    this.add(palm(), 18.5, 0, -6, 2.4, 1.6);
  }

  solidLook(kind, x, z, w) {
    const p = new Part();
    SOLIDS[kind](p, { w, d: w, h: 1 });
    this.add(p, x, 0, z);
  }

  plaza() {
    const colors = [['#ffd98a', '#2f7f5a'], ['#ff9f8a', '#7a4a26'], ['#9fd8e8', '#2f5f8f'], ['#fff3dc', '#b8455a'], ['#c9e89a', '#2f7f5a'], ['#ffc0d8', '#7a3f8f'], ['#ffe9b0', '#2f7f86']];
    for (let i = 0; i < 9; i++) {
      if (i === 4) continue;
      const [a, b] = colors[i % 7];
      this.add(house(a, b, 2 + (i % 2)), -22.4 + i * 5.6, 0, BACK - 1.6, 0, 1.75);
    }
    for (let i = 0; i < 7; i++) this.add(house(...colors[(i + 3) % 7], 2), -17 + i * 5.6, 0, FRONT + 2.2, Math.PI, 1.75, this.back);
    // Iglesia en el centro.
    const p = new Part();
    p.add(box(5.2, 5.4, 3), '#fffaf0', { p: [0, 2.7, 0] });
    p.add(box(1.7, 3.2, 0.2), '#6b5a50', { p: [0, 1.6, 1.5] });
    p.add(box(1.3, 2.8, 0.24), '#7a4a26', { p: [0, 1.4, 1.52] });
    p.add(cyl(0.65, 0.65, 0.24, 20), '#7a4a26', { p: [0, 2.8, 1.52], r: [HALF, 0, 0] });
    p.add(cyl(0.6, 0.6, 0.2, 20), '#5ac8ff', { p: [0, 4.4, 1.5], r: [HALF, 0, 0] });
    for (const s of [-1, 1]) {
      p.add(box(0.4, 5.6, 0.3), '#6b5a50', { p: [s * 2.5, 2.8, 1.5] });
      p.add(box(1.5, 3, 1.5), '#fffaf0', { p: [s * 1.85, 6.6, 0.3] });
      p.add(cone(1.15, 1.4, 4), '#d9623f', { p: [s * 1.85, 8.8, 0.3], r: [0, Math.PI / 4, 0] });
      p.ball([s * 1.85, 6.9, 1.05], [0.32, 0.36, 0.14], '#d9a441');
    }
    this.add(p, 0, 0, BACK - 1.8);
    // Farolas y banderines de fiesta.
    const f = new Part();
    const pts = [];
    for (const x of [-13.2, 13.2]) {
      for (const z of [-7.5, 2.5]) {
        f.limb([x, 0, z], [x, 3.6, z], 0.1, 0.06, '#2b2b38');
        f.ball([x, 0.1, z], [0.28, 0.2, 0.28], '#2b2b38');
        pts.push([x, 3.75, z, '#ffd98a']);
      }
    }
    for (let i = 0; i < 44; i++) {
      const u = i / 43;
      const y = 4.6 - Math.sin(u * Math.PI * 3) ** 2 * 0.5;
      f.tuft([-13.2 + u * 26.4, y, -7.5], [0, -1, 0], 0.42, 0.16, ['#ff4757', '#ffd23f', '#2ed573', '#3e8bff'][i % 4]);
    }
    this.add(f);
    this.bulbs(pts, 0.22);
  }

  salon() {
    const papel = (v) => (Math.floor(v.x * 1.2 + 90) % 2 ? '#a83a52' : '#98324a');
    for (const [z, dir, parent] of [[BACK, 1, this.group], [FRONT, -1, this.back]]) {
      const p = new Part();
      p.add(new THREE.BoxGeometry(54, 6, 0.4, 130, 1, 1), papel, { p: [0, 3, 0] });
      p.add(box(54, 1.3, 0.5), '#6b3f22', { p: [0, 0.65, 0] });
      p.add(box(54, 0.14, 0.62), '#8a5a30', { p: [0, 1.34, 0] });
      const d = dir * 0.24;
      for (const x of [-15, -3.4, 8.6, 17]) {
        // Ventana con la noche fuera.
        p.add(box(2.5, 2.3, 0.14), '#8a5a30', { p: [x, 3.2, d] });
        p.add(box(2.15, 1.95, 0.18), '#1d2a5c', { p: [x, 3.2, d] });
        p.ball([x + 0.5, 3.7, d + dir * 0.06], [0.22, 0.22, 0.06], '#fff6c8');
        p.add(box(0.1, 1.95, 0.24), '#8a5a30', { p: [x, 3.2, d] });
        for (const s of [-1, 1]) p.ball([x + s * 1.35, 3.1, d + dir * 0.08], [0.36, 1.4, 0.16], '#ffd98a', [0, 0, 0], 12);
      }
      // Fotos de los nietos, claro.
      for (const [x, y, c] of [[1.2, 3.8, '#ffd23f'], [2.4, 3, '#7fd8b0'], [3.7, 3.9, '#ff9fc4'], [4.8, 3, '#7fb4ff'], [-8.6, 3.6, '#ff9f6b'], [-10, 3, '#b98be0']]) {
        p.add(box(0.95, 1.1, 0.12), '#d9a441', { p: [x, y, d] });
        p.add(box(0.75, 0.9, 0.16), c, { p: [x, y, d] });
        p.ball([x, y + 0.02, d + dir * 0.06], [0.2, 0.22, 0.08], '#f3c39c', [0, 0, 0], 10);
        p.ball([x, y + 0.16, d + dir * 0.07], [0.22, 0.13, 0.08], '#5a3520', [0, 0, 0], 10);
        p.ball([x, y - 0.36, d + dir * 0.06], [0.28, 0.14, 0.06], '#ffffff', [0, 0, 0], 10);
      }
      this.add(p, 0, 0, z, 0, 1, parent);
    }
    // Alfombra.
    const rug = new THREE.Mesh(
      new THREE.CircleGeometry(5.6, 48).rotateX(-HALF).scale(1.5, 1, 0.8),
      new THREE.MeshStandardMaterial({
        roughness: 0.95,
        map: canvasTexture(512, 512, (g) => {
          for (const [r, c] of [[256, '#f3dfb8'], [240, '#2f6b5a'], [205, '#f3dfb8'], [195, '#b83a4a'], [120, '#f3dfb8'], [110, '#2f6b5a'], [50, '#ffd23f']]) {
            g.fillStyle = c;
            g.beginPath();
            g.arc(256, 256, r, 0, TAU);
            g.fill();
          }
          g.fillStyle = '#ffd98a';
          for (let i = 0; i < 24; i++) {
            g.beginPath();
            g.arc(256 + Math.cos((i / 24) * TAU) * 158, 256 + Math.sin((i / 24) * TAU) * 158, 13, 0, TAU);
            g.fill();
          }
        }, 1, 1),
      }),
    );
    rug.position.set(0.5, 0.02, -0.6);
    rug.receiveShadow = true;
    this.group.add(rug);
    // Tele con la gala de Nochebuena.
    const tv = new Part();
    tv.add(box(3.2, 0.9, 0.9), '#6b3f22', { p: [0, 0.45, 0] });
    tv.add(box(2.7, 1.6, 0.16), '#16161f', { p: [0, 1.75, 0] });
    this.add(tv, -13.6, 0, -8.6, 0.5);
    const colors = ['#ff4757', '#ffd23f', '#2ed573', '#5ac8ff', '#ff6bd6'];
    const pts = [];
    for (let i = 0; i < 90; i++) {
      const u = i / 89;
      pts.push([-20 + u * 40, 5.2 - Math.abs(Math.sin(u * Math.PI * 7)) * 0.75, BACK + 0.45, colors[i % 5]]);
    }
    for (let i = 0; i < 46; i++) {
      const u = i / 45;
      const r = (1 - u) * 1.28 + 0.05;
      pts.push([-9.6 + Math.cos(u * 26) * r, 0.75 + u * 3.2, -6 + Math.sin(u * 26) * r, colors[(i * 2) % 5]]);
    }
    this.bulbs(pts, 0.075);
    this.lamps.blink = true;
    const star = new THREE.Mesh(new THREE.IcosahedronGeometry(0.24, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd23f').multiplyScalar(2.6), fog: false }));
    star.position.set(-9.6, 4.25, -6);
    this.group.add(star);
    const lamp = new THREE.PointLight('#ffc890', 26, 26, 1.6);
    lamp.position.set(-1, 7, -1);
    this.group.add(lamp);
  }

  update(t, gt, front) {
    this.back.visible = front;
    for (const { s, m } of this.wobble) {
      const k = gt - (s.hitAt ?? -9);
      m.rotation.z = k < 0.6 ? Math.sin(k * 40) * 0.09 * (1 - k / 0.6) : 0;
    }
    for (const { s, g, base } of this.sheets) {
      const k = gt - (s.hitAt ?? -9);
      const hit = k < 1.3 ? Math.sin(k * 11) * 0.75 * (1 - k / 1.3) : 0;
      const a = g.attributes.position;
      for (let i = 0; i < a.count; i++) {
        const x = base[i * 3];
        const y = base[i * 3 + 1];
        const loose = (1 - y) / 2; // abajo se mueve más
        a.setZ(i, (Math.sin(x * 1.9 + t * 1.7) * 0.13 + Math.sin(x * 4 - t * 2.3) * 0.04) * loose - hit * loose * loose);
      }
      a.needsUpdate = true;
      g.computeVertexNormals();
    }
    if (this.lamps?.blink) {
      const { m, pts } = this.lamps;
      const c = (this.tmp = this.tmp || new THREE.Color());
      for (let i = 0; i < pts.length; i++) m.setColorAt(i, c.set(pts[i][3]).multiplyScalar(1.2 + 1.6 * (0.5 + 0.5 * Math.sin(t * 4 + i * 1.7))));
      m.instanceColor.needsUpdate = true;
    }
  }

  dispose() {
    this.group.traverse((o) => {
      o.geometry?.dispose();
      o.material?.map?.dispose();
      o.material?.dispose();
      o.dispose?.();
    });
    this.group.removeFromParent();
  }
}

// La montaña y lo que la rodea: roca, repisas, plantas, cielo y mar de nubes.
import * as THREE from '/vendor/three.module.js';
import { INK, Part } from '../cabras/models.js';
import { H, gap, noise, profile, relief, wallZ } from './mountains.js';
import { fennel } from './models.js';

const TAU = Math.PI * 2;
const HALF = Math.PI / 2;
const C = new THREE.Color();
const mix = (a, b, k) => C.set(a).lerp(new THREE.Color(b), Math.max(0, Math.min(1, k))).getStyle();

export const THEMES = {
  nublo: {
    sun: ['#ffe2b0', 3.1, [-9, 12, 12]], sky: ['#bfe0ff', '#d9a878', 1.45], fog: ['#cfe4f2', 70, 460],
    dome: ['#2f78c8', '#a9d6f2', '#ffe9c8'], top: '#8fae4a', slab: '#c99a66', bare: '#ecd9b0', loose: '#c9683a',
    rock: (x, y, n) => mix(mix('#b98455', '#94603c', noise(x * 0.12, y * 1.1, 8)), y < 25 ? '#8c9a4c' : '#d9a868', (n - 0.45) * 1.5),
    plants: ['#5f8f3a', '#8fae4a', '#ffd23f'],
  },
  agando: {
    sun: ['#fff2d8', 2.8, [8, 14, 12]], sky: ['#cfe8ff', '#7f9a6a', 1.55], fog: ['#d8e8ea', 60, 420],
    dome: ['#3f8fc0', '#bfe0e8', '#f4f8f0'], top: '#5fae4a', slab: '#8f9388', bare: '#e4e2d2', loose: '#b8703f',
    rock: (x, y, n) => mix(mix('#8a8d84', '#5f655f', noise(x * 1.7, y * 0.05, 4)), '#5f8f4a', (n - 0.42) * (y < 30 ? 2.4 : 1.2)),
    plants: ['#2f7f3f', '#4fae4a', '#a8e07a'],
  },
  teide: {
    sun: ['#ffd0a0', 3.3, [-10, 11, 11]], sky: ['#c8d8ff', '#c98a6a', 1.4], fog: ['#ffd9c0', 80, 520],
    dome: ['#2a4fa8', '#ff9f8a', '#ffe0a8'], top: '#c9a25a', slab: '#8a5f48', bare: '#f2dcb0', loose: '#d9552f',
    rock: (x, y, n) => {
      if (y > 50 && n + (y - 50) * 0.018 > 0.62) return '#f7fbff'; // nieve
      return mix(mix('#5a3a34', '#a8784f', y / 46 + (n - 0.5) * 0.6), y > 44 ? '#e0c890' : '#7a2f26', (noise(x * 0.3, y * 0.4, 12) - 0.5) * 2);
    },
    plants: ['#c9d85a', '#f2f2dc', '#e8304f'], // retama y tajinaste
  },
};

/** Piel de una montaña: anillos superelípticos con el relieve de `mountains.js`. */
function loft(m, color, around = 150, rows = 170) {
  const y0 = m.shape[0][0];
  const y1 = m.shape.at(-1)[0];
  const pos = [];
  const col = [];
  const idx = [];
  for (let j = 0; j <= rows; j++) {
    const y = y0 + ((y1 - y0) * j) / rows;
    const { w, d } = profile(m, y);
    for (let i = 0; i <= around; i++) {
      const a = (i / around) * TAU;
      const s = Math.sin(a);
      const c = Math.cos(a);
      const x = Math.sign(s) * w * Math.abs(s) ** 0.77;
      const z = Math.sign(c) * d * Math.max(0, 1 - Math.min(1, Math.abs(x) / w) ** 2.6) ** (1 / 2.6);
      const r = relief(m, x, y);
      pos.push(x + s * r * (Math.abs(s) > 0.9 ? 1 : 0), y, z + (c >= 0 ? r : -r));
      C.set(color(x, y, noise(x * 0.5 + (c < 0 ? 40 : 0), y * 0.45, 7)));
      const shade = 0.86 + noise(x * 2.3, y * 2.1, 9) * 0.28;
      col.push(C.r * shade, C.g * shade, C.b * shade);
      if (i < around && j < rows) {
        const k = j * (around + 1) + i;
        idx.push(k, k + 1, k + around + 1, k + 1, k + around + 2, k + around + 1);
      }
    }
  }
  const top = pos.length / 3;
  pos.push(0, y1 + 0.4, 0);
  col.push(C.r, C.g, C.b);
  for (let i = 0; i < around; i++) idx.push(rows * (around + 1) + i, rows * (around + 1) + i + 1, top);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Losa irregular: tapa plana arriba, roca rota por debajo. */
function slab(p, l, th, top, side) {
  const front = { estrecha: 0.42, suelta: 0.6 }[l.kind] ?? 0.85;
  const depth = front + 2.2;
  const g = new THREE.BoxGeometry(l.w + 0.12, th, depth, Math.max(3, Math.round(l.w * 3)), 3, 5);
  const a = g.attributes.position;
  for (let i = 0; i < a.count; i++) {
    const [x, y, z] = [a.getX(i), a.getY(i), a.getZ(i)];
    const low = 0.5 - y / th; // 0 arriba, 1 abajo
    const j = noise(x * 3 + l.id * 7, z * 3 + y * 5, 2) - 0.5;
    a.setXYZ(i, x * (1 - low * 0.3) + (low > 0.1 ? j * 0.14 : 0), y + (low > 0.9 ? j * 0.35 : 0), z - Math.max(0, z) * low * 0.35 + (z > 0 ? j * 0.12 : 0));
  }
  g.computeVertexNormals();
  // Y colocada con la tapa justo a la altura de las pezuñas.
  p.add(g, (v) => (v.y > l.y - 0.09 ? top : v.y > l.y - 0.2 ? side : mix(side, '#2a1a14', 0.3)), { p: [l.x, l.y - th / 2, l.z + front - depth / 2] });
  return front;
}

export function flagTexture() {
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 64;
  const g = c.getContext('2d');
  ['#ffffff', '#0768a9', '#ffcc00'].forEach((k, i) => {
    g.fillStyle = k;
    g.fillRect(i * 32, 0, 32, 64);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Stage {
  constructor(game) {
    const m = (this.m = game.mountain);
    const th = (this.th = THEMES[m.id]);
    this.ledges = game.ledges;
    this.group = new THREE.Group();
    this.rock = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true });
    this.solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
    this.mesh(loft(m, th.rock), this.rock);
    this.buildLedges(th);
    this.buildPlants(th);
    this.buildSky(th);
    this[m.id]();
  }

  mesh(geo, mat, [x, y, z] = [0, 0, 0], shadow = true) {
    const o = new THREE.Mesh(geo.isBufferGeometry ? geo : geo.finish(null, [0, 0, 0], null).geometry, mat);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = shadow;
    this.group.add(o);
    return o;
  }

  buildLedges(th) {
    const fixed = new Part();
    this.loose = [];
    this.items = [];
    for (const l of this.ledges) {
      // Las que se pueden romper van cada una en su malla, porque tiemblan y se caen.
      const firm = l.kind === 'meseta' || l.kind === 'cima';
      const p = firm ? fixed : new Part();
      const at = firm ? l : { ...l, x: 0, y: 0, z: 0 };
      if (l.kind === 'suelta') {
        const front = slab(p, at, 0.5, th.loose, mix(th.loose, '#3a1a10', 0.35));
        for (let i = 0; i < 3; i++) {
          const x = (i / 2 - 0.5) * l.w * 0.7;
          p.limb([x - 0.1, 0.012, front], [x + 0.08, 0.012, front - 0.45], 0.028, 0.02, '#1c0d08', 5);
          p.limb([x - 0.1, 0, front + 0.02], [x + 0.03, -0.32, front - 0.02], 0.028, 0.016, '#1c0d08', 5);
        }
      } else {
        const bare = l.kind === 'estrecha';
        const front = slab(p, at, bare ? 0.34 : l.kind === 'ancha' ? 0.55 : 0.8, bare ? th.bare : th.top, th.slab);
        if (!bare) {
          const n = Math.round(l.w * 5);
          for (let i = 0; i < n; i++) p.tuft([at.x + (Math.random() - 0.5) * l.w, at.y - 0.02, at.z + front - 0.05 - Math.random() * 0.12], [Math.random() - 0.5, 1.6, 0.6], 0.16 + Math.random() * 0.1, 0.035, i % 2 ? th.top : mix(th.top, '#ffffff', 0.25));
        }
      }
      if (!firm) this.loose.push({ l, o: this.mesh(p, this.solid, [l.x, l.y, l.z]), fall: 0 });
      if (l.item) {
        const o = new THREE.Group();
        const f = new THREE.Mesh((this.fennel = this.fennel || fennel()), this.solid);
        f.add(new THREE.Mesh(f.geometry, INK));
        const halo = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.52, 28), new THREE.MeshBasicMaterial({ color: new THREE.Color('#a6ff6b').multiplyScalar(1.8), transparent: true, opacity: 0.8, side: THREE.DoubleSide }));
        halo.position.y = 0.35;
        o.add(f, halo);
        o.position.set(l.x, l.y + 0.1, l.z + 0.1);
        this.group.add(o);
        this.items.push({ l, o, f });
      }
    }
    this.mesh(fixed, this.solid);
    // Al que se apunta, un reborde brillante (uno por jugador).
    this.marks = [0, 1, 2, 3].map(() => {
      const o = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.75, depthWrite: false, fog: false }));
      o.visible = false;
      this.group.add(o);
      return o;
    });
  }

  /** Matas agarradas a la pared, donde no estorben a las repisas. */
  buildPlants(th) {
    const p = new Part();
    for (let i = 0; i < 9; i++) p.ball([Math.cos(i * 2.4) * 0.2, 0.1 + (i % 3) * 0.1, Math.sin(i * 2.4) * 0.16], 0.17, '#ffffff', [0, 0, 0], 7);
    for (let i = 0; i < 8; i++) p.tuft([Math.cos(i * 2.4) * 0.2, 0.25, Math.sin(i * 2.4) * 0.2], [Math.cos(i * 2.4), 1.3, Math.sin(i * 2.4) + 0.4], 0.3, 0.05, '#ffffff');
    const n = 420;
    const o = new THREE.InstancedMesh(p.finish(null, [0, 0, 0], null).geometry, this.solid, n);
    const d = new THREE.Object3D();
    let k = 0;
    for (let tries = 0; k < n && tries < 4000; tries++) {
      const y = H * Math.random() ** 1.35;
      const w = profile(this.m, y).w * 0.96;
      const x = (Math.random() * 2 - 1) * w;
      if (this.ledges.some((l) => gap(l, x, y) < 0.9 || (Math.abs(l.x - x) < l.w / 2 + 0.3 && y > l.y && y < l.y + 1.6))) continue;
      if (this.m.id === 'teide' && y > 46) continue;
      d.position.set(x, y, wallZ(this.m, x, y) - 0.05);
      d.rotation.set(0.5, Math.random() * TAU, 0);
      d.scale.setScalar(0.5 + Math.random() * (y < 24 ? 1.5 : 0.6));
      d.updateMatrix();
      o.setMatrixAt(k, d.matrix);
      o.setColorAt(k++, C.set(th.plants[Math.random() < 0.12 ? 2 : k % 2]));
    }
    o.count = k;
    o.castShadow = o.receiveShadow = true;
    o.frustumCulled = false;
    this.group.add(o);
  }

  buildSky(th) {
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(600, 32, 20),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: { a: { value: new THREE.Color(th.dome[0]) }, b: { value: new THREE.Color(th.dome[1]) }, c: { value: new THREE.Color(th.dome[2]) } },
        vertexShader: 'varying vec3 v; void main(){ v = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'varying vec3 v; uniform vec3 a, b, c; void main(){ float y = v.y; vec3 k = mix(c, b, smoothstep(-0.02, 0.16, y)); k = mix(k, a, smoothstep(0.12, 0.7, y)); gl_FragColor = vec4(k, 1.0); }',
      }),
    );
    dome.renderOrder = -1;
    this.group.add(dome);
    // Mar de nubes.
    const n = 260;
    const puff = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.22, roughness: 1 }), n);
    const d = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const r = 30 + Math.random() ** 0.7 * 260;
      const s = 6 + Math.random() * 13;
      d.position.set(Math.cos(a) * r, -7 - Math.random() * 3 - s * 0.12, Math.sin(a) * r);
      d.scale.set(s * 1.6, s * 0.42, s);
      d.updateMatrix();
      puff.setMatrixAt(i, d.matrix);
    }
    puff.frustumCulled = false;
    this.clouds = puff;
    const floor = new THREE.Mesh(new THREE.CircleGeometry(590, 48).rotateX(-HALF), new THREE.MeshBasicMaterial({ color: '#f4f8fc' }));
    floor.position.y = -8.5;
    this.group.add(puff, floor);
  }

  /** Otra montaña más pequeña o lejana, hecha con la misma piel. */
  peak(shape, x, y, z, k = 1, color = this.th.rock, rough = 0.6) {
    const o = this.mesh(loft({ shape, rough }, color, 60, 50), this.rock, [x, y, z], false);
    o.scale.setScalar(k);
    return o;
  }

  nublo() {
    // El Fraile y La Rana, al lado, y el Teide asomando al fondo.
    this.peak([[-6, 7, 6], [0, 3.4, 3], [6, 2.4, 2.2], [13, 2.7, 2.3], [17, 1.9, 1.7], [18.5, 1.2, 1.1]], 20, 15, 1);
    this.peak([[-6, 9, 7], [0, 4.6, 3.6], [4, 3.8, 3], [7, 4.6, 3.4], [9.5, 2.6, 2.2]], -20, 14, 0);
    this.peak([[-6, 95, 70], [0, 88, 66], [22, 46, 36], [38, 15, 13], [46, 4, 4]], -170, -10, -330, 1.25, (x, y) => (y > 34 ? '#e8eef8' : '#7f93b8'), 0.4);
    for (const [x, z, k] of [[-46, -34, 1.5], [52, -48, 1.8], [90, -20, 1.2]]) this.peak([[-6, 24, 18], [0, 20, 14], [9, 9, 7], [14, 3, 3]], x, -4, z, k);
  }

  agando() {
    // Sus hermanos, Ojila y Zarcita, y el monte verde alrededor.
    const plug = [[-6, 20, 15], [0, 13, 10], [10, 8, 6.5], [28, 6.6, 5.5], [38, 4.6, 4], [42, 2, 2]];
    this.peak(plug, -38, -2, -22, 1.05);
    this.peak(plug, 44, -4, -34, 0.85);
    for (const [x, z, k] of [[-70, -60, 2.2], [20, -90, 2.6], [92, -50, 2]]) this.peak([[-6, 28, 20], [0, 24, 17], [8, 15, 11], [15, 4, 4]], x, -5, z, k, (a, b, n) => mix('#2f6f3a', '#5f9a4a', n));
    const p = new Part();
    for (let i = 0; i < 7; i++) p.ball([Math.cos(i * 2.4) * 0.5, 1.5 + (i % 3) * 0.4, Math.sin(i * 2.4) * 0.5], 0.75, i % 2 ? '#2f7f3f' : '#46994a', [0, 0, 0], 8);
    p.limb([0, 0, 0], [0, 1.3, 0], 0.16, 0.12, '#5a3d28');
    this.forest(p, 90, 15);
  }

  teide() {
    // Pico Viejo, el Roque Cinchado y La Gomera y La Palma sobre las nubes.
    this.peak([[-6, 46, 34], [0, 40, 30], [14, 24, 18], [24, 13, 10], [26, 10, 8]], -62, 6, -34);
    this.peak([[-6, 5, 4.4], [0, 3, 2.6], [4, 1.7, 1.5], [7, 2.2, 2], [11, 3.4, 2.8], [14, 2.6, 2.2], [15.5, 1.2, 1.1]], 31, 6, 17, 1.1, (x, y, n) => mix('#c98a5a', '#8a4a34', noise(x * 0.3, y * 1.2, 3)));
    for (const [x, z, k] of [[-240, -330, 2.4], [170, -380, 3]]) this.peak([[-6, 40, 26], [0, 34, 22], [9, 16, 11], [14, 4, 4]], x, -12, z, k, () => '#6a7fb0', 0.4);
  }

  /** Árboles en la falda, a los lados del camino. */
  forest(part, n, top) {
    const o = new THREE.InstancedMesh(part.finish(null, [0, 0, 0], null).geometry, this.solid, n);
    const d = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      const y = -4 + Math.random() * top;
      const w = profile(this.m, y).w;
      const x = (i % 2 ? 1 : -1) * w * (0.55 + Math.random() * 0.4);
      d.position.set(x, y - 0.4, wallZ(this.m, x, y) - 0.3);
      d.rotation.y = Math.random() * TAU;
      d.scale.setScalar(0.9 + Math.random() * 0.9);
      d.updateMatrix();
      o.setMatrixAt(i, d.matrix);
    }
    o.castShadow = o.receiveShadow = true;
    o.frustumCulled = false;
    this.group.add(o);
  }

  update(t, time, dt) {
    this.clouds.position.x = Math.sin(t * 0.03) * 8;
    for (const q of this.loose) {
      const { l, o } = q;
      if (l.gone) q.fall += dt * 16;
      else q.fall = 0;
      o.visible = q.fall < 14;
      const shake = l.brokeAt != null && !l.gone ? 0.05 : 0;
      o.position.set(l.x + Math.sin(t * 70) * shake, l.y - q.fall * q.fall * 0.06 - (shake ? 0.04 : 0), l.z + q.fall * 0.05);
      o.rotation.z = q.fall * 0.06;
      // Reaparece asomando de la pared.
      if (l.gone && time > l.brokeAt + 3.6) {
        o.visible = true;
        o.position.set(l.x, l.y, l.z - (l.brokeAt + 4 - time) * 4);
        o.rotation.z = 0;
      }
    }
    for (const { l, o, f } of this.items) {
      o.visible = l.item && !l.gone;
      f.rotation.y = t * 1.5;
      o.position.y = l.y + 0.12 + Math.sin(t * 3 + l.x) * 0.06;
    }
  }

  dispose() {
    this.group.traverse((o) => {
      o.geometry?.dispose();
      if (o.material && o.material !== INK) o.material.dispose();
      o.dispose?.();
    });
    this.group.removeFromParent();
  }
}

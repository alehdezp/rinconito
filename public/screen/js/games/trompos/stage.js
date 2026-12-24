// El estadio: un cuenco con raíl y muro de quita y pon, el foso, la grada y el paisaje.
import * as THREE from '/vendor/three.module.js';
import { Part } from '../cabras/models.js';
import { palm } from '../golf/props.js';
import { fan } from '../pella/models.js';
import { RAIL, RIM, SEGS, bowl } from './game.js';

const TAU = Math.PI * 2;
const HALF = Math.PI / 2;
const hex = (c, k = 1) => new THREE.Color(c).multiplyScalar(k);

export const THEMES = [
  {
    name: 'LAS CAÑADAS', where: 'sobre el mar de nubes', floor: ['#c98a56', '#a9683c', '#f3cf9a'], wall: '#7b4a33', rail: '#ffb52e', moat: 'nubes', land: '#b0703f', peak: '#8a5a48', stand: '#6a4030',
    light: { sun: ['#ffe2b0', 3.2, [-7, 13, 8]], sky: ['#a9d4ff', '#c98a5a', 1.5], fog: ['#f0cfae', 60, 210] },
  },
  {
    name: 'NOCHE DE SAN JUAN', where: 'a la orilla, entre hogueras', floor: ['#3f5f8f', '#2c4470', '#9ed8ff'], wall: '#28406b', rail: '#3fe8ff', moat: 'mar', land: '#d8b27a', peak: '#5b6aa6', stand: '#574a78',
    light: { sun: ['#cfe0ff', 2.5, [6, 14, 7]], sky: ['#6f86d8', '#5a4a70', 1.5], fog: ['#3a3f78', 60, 230] },
  },
  {
    name: 'EL CRÁTER', where: '¡el último asalto vale doble!', floor: ['#5a4650', '#423440', '#ffb27a'], wall: '#33262e', rail: '#ff5a1f', moat: 'lava', land: '#3a2a30', peak: '#2a1c24', stand: '#4a2a2a',
    light: { sun: ['#ffd0a0', 2.8, [-6, 13, 8]], sky: ['#ff9a6a', '#8a2a1a', 1.4], fog: ['#7a2a24', 45, 180] },
  },
];

/** Suelo pintado con motivos de pintadera guanche. */
function floorTexture([base, dark, line]) {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d');
  const m = 512;
  const u = 512 / 10.4;
  g.fillStyle = base;
  g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 2600; i++) {
    g.globalAlpha = 0.05;
    g.fillStyle = i % 2 ? '#ffffff' : '#000000';
    g.fillRect(Math.random() * 1024, Math.random() * 1024, 3 + Math.random() * 14, 2 + Math.random() * 4);
  }
  g.globalAlpha = 1;
  const ring = (r, w, col, a = 1) => {
    g.globalAlpha = a;
    g.strokeStyle = col;
    g.lineWidth = w * u;
    g.beginPath();
    g.arc(m, m, r * u, 0, TAU);
    g.stroke();
    g.globalAlpha = 1;
  };
  const teeth = (r0, r1, n, col, a) => {
    g.globalAlpha = a;
    g.fillStyle = col;
    for (let i = 0; i < n; i++) {
      const [p, q] = [(i / n) * TAU, ((i + 1) / n) * TAU];
      g.beginPath();
      g.moveTo(m + Math.cos(p) * r0 * u, m + Math.sin(p) * r0 * u);
      g.lineTo(m + Math.cos((p + q) / 2) * r1 * u, m + Math.sin((p + q) / 2) * r1 * u);
      g.lineTo(m + Math.cos(q) * r0 * u, m + Math.sin(q) * r0 * u);
      g.fill();
    }
    g.globalAlpha = 1;
  };
  ring(RAIL, 1.5, dark, 0.9);
  teeth(5.2, 6.7, 24, dark, 0.8);
  teeth(5.2, 3.9, 24, line, 0.28);
  ring(5.2, 0.12, line, 0.7);
  ring(7.2, 0.1, line, 0.6);
  g.globalAlpha = 0.75;
  g.fillStyle = dark;
  g.beginPath();
  g.arc(m, m, 2.9 * u, 0, TAU);
  g.fill();
  g.strokeStyle = line;
  g.lineWidth = 0.24 * u;
  g.lineCap = 'round';
  g.beginPath();
  for (let i = 0; i <= 150; i++) {
    const a = (i / 150) * TAU * 3.2;
    const r = 0.15 + (i / 150) * 2.3;
    g.lineTo(m + Math.cos(a) * r * u, m + Math.sin(a) * r * u);
  }
  g.stroke();
  g.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const MOAT = {
  nubes: 'float n = fbm(p * 0.22 + vec2(t * 0.05, 0.0)); vec3 c = mix(vec3(0.36, 0.36, 0.52), vec3(0.86, 0.78, 0.76), smoothstep(0.3, 0.7, n));',
  mar: 'float n = fbm(p * 0.5 + vec2(t * 0.15, t * 0.1)); float foam = smoothstep(0.03, 0.0, abs(n - 0.5)); vec3 c = mix(vec3(0.02, 0.09, 0.24), vec3(0.05, 0.3, 0.5), n) + vec3(0.35, 0.75, 0.9) * foam * 0.6;',
  lava: 'float n = fbm(p * 0.35 + vec2(t * 0.08, -t * 0.05)); vec3 c = mix(vec3(0.12, 0.02, 0.02), vec3(1.25, 0.24, 0.03), smoothstep(0.46, 0.66, n)); c += vec3(1.3, 0.75, 0.12) * smoothstep(0.66, 0.76, n);',
};

export class Stage {
  constructor(theme, walls) {
    this.th = theme;
    this.group = new THREE.Group();
    this.u = { t: { value: 0 } };
    const add = (g, m, o = {}) => {
      const mesh = new THREE.Mesh(g, m);
      Object.assign(mesh, o);
      this.group.add(mesh);
      return mesh;
    };
    const solid = (this.solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));

    // Cuenco
    const pts = Array.from({ length: 41 }, (_, i) => new THREE.Vector2((i / 40) * 10.4, bowl((i / 40) * 10.4)));
    const dish = new THREE.LatheGeometry(pts, 96);
    const [pos, uv] = [dish.attributes.position, dish.attributes.uv];
    for (let i = 0; i < pos.count; i++) uv.setXY(i, 0.5 + pos.getX(i) / 20.8, 0.5 - pos.getZ(i) / 20.8);
    add(dish, new THREE.MeshStandardMaterial({ map: floorTexture(theme.floor), roughness: 0.42, metalness: 0.15, side: THREE.DoubleSide }), { receiveShadow: true });
    // Peana del estadio, metida en el foso
    add(new THREE.LatheGeometry([[10.4, 2.4], [10.75, 2.35], [10.6, 1.4], [9, -4], [8.5, -9]].map((p) => new THREE.Vector2(...p)), 80), new THREE.MeshStandardMaterial({ color: theme.wall, roughness: 0.85, side: THREE.DoubleSide }));
    this.rail = add(new THREE.TorusGeometry(RAIL, 0.09, 8, 140).rotateX(HALF), new THREE.MeshBasicMaterial({ color: hex(theme.rail, 1.9) }));
    this.rail.position.y = bowl(RAIL) + 0.05;

    // Muro a trozos y, en los huecos, suelo rojo con flechas hacia fuera
    const arc = TAU / SEGS;
    const shape = new THREE.Shape();
    shape.absarc(0, 0, RIM + 0.75, -arc * 0.47, arc * 0.47, false);
    shape.absarc(0, 0, RIM, arc * 0.47, -arc * 0.47, true);
    const block = new THREE.ExtrudeGeometry(shape, { depth: 0.8, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.06, bevelSegments: 2, curveSegments: 5 }).rotateX(-HALF);
    this.wall = new THREE.InstancedMesh(block, new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.2 }), SEGS);
    this.wall.castShadow = this.wall.receiveShadow = true;
    this.wall.frustumCulled = false;
    const trim = new THREE.Shape();
    trim.absarc(0, 0, RIM + 0.3, -arc * 0.42, arc * 0.42, false);
    trim.absarc(0, 0, RIM + 0.1, arc * 0.42, -arc * 0.42, true);
    this.trim = new THREE.InstancedMesh(new THREE.ShapeGeometry(trim, 5).rotateX(-HALF), new THREE.MeshBasicMaterial({ color: hex(theme.rail, 1.5) }), SEGS);
    this.trim.frustumCulled = false;
    const lip = new THREE.Shape();
    lip.absarc(0, 0, 10.4, -arc * 0.5, arc * 0.5, false);
    lip.absarc(0, 0, 9.25, arc * 0.5, -arc * 0.5, true);
    this.gapMat = new THREE.MeshBasicMaterial({ color: hex('#ff2438', 1.5), transparent: true, opacity: 0.85 });
    this.gaps = new THREE.InstancedMesh(new THREE.ShapeGeometry(lip, 5).rotateX(-HALF), this.gapMat, SEGS);
    this.gaps.frustumCulled = false;
    const tri = new THREE.Shape([[9.45, -0.38], [10.15, 0], [9.45, 0.38]].map((p) => new THREE.Vector2(...p)));
    this.arrows = new THREE.InstancedMesh(new THREE.ShapeGeometry(tri).rotateX(-HALF), new THREE.MeshBasicMaterial({ color: '#ffffff' }), SEGS);
    this.arrows.frustumCulled = false;
    this.group.add(this.wall, this.trim, this.gaps, this.arrows);
    this.o = new THREE.Object3D();
    this.shade = Array.from({ length: SEGS }, (_, i) => hex(theme.wall, i % 2 ? 1.5 : 1.15));
    this.setWalls(walls);

    // Foso
    add(
      new THREE.RingGeometry(8, 120, 80, 1).rotateX(-HALF),
      new THREE.ShaderMaterial({
        uniforms: { t: this.u.t, f: { value: hex(theme.light.fog[0]) } },
        vertexShader: 'varying vec3 w; void main(){ w = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }',
        fragmentShader: `varying vec3 w; uniform float t; uniform vec3 f;
          float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float vn(vec2 p){ vec2 i = floor(p), q = fract(p); q = q * q * (3.0 - 2.0 * q); return mix(mix(h(i), h(i + vec2(1, 0)), q.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), q.x), q.y); }
          float fbm(vec2 p){ return vn(p) * 0.55 + vn(p * 2.1 + 7.0) * 0.3 + vn(p * 4.3 + 3.0) * 0.15; }
          void main(){ vec2 p = w.xz; ${MOAT[theme.moat]} gl_FragColor = vec4(mix(c, f, smoothstep(35.0, 110.0, length(w.xz))), 1.0); }`,
      }),
    ).position.y = -3.2;

    // Grada en anillo, abierta por delante para que la cámara baje
    const stand = new Part();
    const steps = [[13.2, 0.4], [14.9, 1.5], [16.6, 2.6]];
    for (const [r, y] of steps) {
      const s = new THREE.Shape();
      s.absarc(0, 0, r + 1.7, -HALF * 0.38, Math.PI + HALF * 0.38, false);
      s.absarc(0, 0, r, Math.PI + HALF * 0.38, -HALF * 0.38, true);
      stand.add(new THREE.ExtrudeGeometry(s, { depth: 1.1, bevelEnabled: false, curveSegments: 60 }).rotateX(-HALF), (v) => (v.y > y - 0.05 ? theme.stand : hex(theme.stand, 0.6).getStyle()), { p: [0, y - 1.1, 0] });
    }
    add(stand.finish(null, [0, 0, 0], null).geometry, solid, { receiveShadow: true });
    const looks = [[1, '#c81f3a', '#ffc53d', '#e8b48a'], [0, '#fff', '#c81f3a', '#a86a42'], [1, '#1f6fd0', '#ffffff', '#c98a5a'], [0, '#fff', '#2f9a4a', '#f0c4a0']];
    this.crowd = looks.map((l) => {
      const m = new THREE.InstancedMesh(fan(...l), solid, 40);
      m.frustumCulled = false;
      m.count = 0;
      m.seats = [];
      this.group.add(m);
      return m;
    });
    let k = 0;
    for (const [r, y] of steps)
      for (let a = -HALF * 0.3; a < Math.PI + HALF * 0.3; a += 1.25 / r) {
        const m = this.crowd[(k * 7 + (k >> 2)) % 4];
        k++;
        if (m.seats.length < 40) m.seats.push({ x: Math.cos(a) * (r + 0.7), y, z: -Math.sin(a) * (r + 0.7), f: Math.random() * TAU, s: 0.95 + Math.random() * 0.2 });
      }
    for (const m of this.crowd) m.count = m.seats.length;

    // Paisaje: el Teide y sus vecinos
    const land = new Part();
    const peak = (x, z, r, h, snow) => {
      const g = new THREE.ConeGeometry(r, h, 40, 14, true);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const y = (p.getY(i) + h / 2) / h;
        const a = Math.atan2(p.getZ(i), p.getX(i));
        const j = 1 + (Math.sin(a * 7 + y * 6) * 0.07 + Math.sin(a * 17) * 0.04) * (1 - y * 0.6) + (1 - y) ** 3 * 0.35;
        p.setX(i, p.getX(i) * j);
        p.setZ(i, p.getZ(i) * j);
        if (y > 0.93) p.setY(i, h * 0.43 + Math.sin(a * 5) * h * 0.012); // boca del cráter
      }
      g.computeVertexNormals();
      land.add(g, (v) => (snow && v.y > h * 0.62 + Math.sin(v.x * 0.9) * 2.4 - 8 ? '#fff4ee' : theme.peak), { p: [x, h / 2 - 8, z] });
    };
    peak(-8, -100, 62, 58, theme.moat !== 'lava');
    peak(62, -85, 34, 22);
    peak(-70, -78, 36, 20);
    if (theme.moat === 'lava') for (let i = 0; i < 26; i++) land.add(new THREE.ConeGeometry(3 + Math.random() * 4, 9 + Math.random() * 14, 6), i % 2 ? '#2a1c24' : '#3a2830', { p: [Math.cos(i * 0.32 - 0.8) * (40 + (i % 5) * 6), 0, -Math.abs(Math.sin(i * 0.32 - 0.8)) * 44 - 8], r: [Math.random() * 0.3, i, Math.random() * 0.3] });
    if (theme.moat === 'nubes') for (const [x, z, h] of [[-27, -24, 13], [-31, -20, 8], [29, -26, 9], [34, -20, 14]]) land.add(new THREE.CylinderGeometry(1.6, 3.4, h, 9, 5), '#a4603a', { p: [x, h / 2 - 3, z], r: [0, x, 0.06] }).ball([x + 0.3, h - 3, z], [2.6, 2, 2.4], '#b97046');
    add(land.finish(null, [0, 0, 0], null).geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true }));
    if (theme.moat === 'mar') {
      const g = palm();
      for (const [x, z, s] of [[-21, -13, 1.7], [21, -13, 1.8], [-14, -21, 1.6], [14, -21, 1.7]]) add(g, solid, { castShadow: false }).position.set(x, -1, z), this.group.children.at(-1).scale.setScalar(s);
    }
    // Banderines de lado a lado de la grada
    const flags = new Part();
    const cols = ['#ffffff', '#0f6fc0', '#ffcc00', '#e8303f', '#2fae5a'];
    for (let i = 0; i < 64; i++) {
      const a = -HALF * 0.3 + (i / 63) * (Math.PI + HALF * 0.6);
      flags.add(new THREE.ConeGeometry(0.42, 0.9, 3), cols[i % 5], { p: [Math.cos(a) * 18.4, 6.4 - Math.abs(Math.sin(i * 0.39)) * 0.9, -Math.sin(a) * 18.4], r: [Math.PI, a, 0], s: [1, 1, 0.15] });
    }
    for (let i = 0; i <= 8; i++) {
      const a = -HALF * 0.3 + (i / 8) * (Math.PI + HALF * 0.6);
      flags.limb([Math.cos(a) * 18.4, 1, -Math.sin(a) * 18.4], [Math.cos(a) * 18.4, 7, -Math.sin(a) * 18.4], 0.12, 0.1, '#f0e2c8', 7);
    }
    add(flags.finish(null, [0, 0, 0], null).geometry, solid);
    // Hogueras en las esquinas de la grada
    this.fires = [[-13, 1.6, 6.2], [13, 1.6, 6.2]];
    const pyre = new Part();
    for (const [x, , z] of this.fires) {
      pyre.add(new THREE.CylinderGeometry(1, 0.6, 1.2, 14), '#4a3a44', { p: [x, 0.6, z] });
      pyre.add(new THREE.CylinderGeometry(0.4, 0.7, 4.5, 10), '#33262e', { p: [x, -2, z] });
    }
    add(pyre.finish(null, [0, 0, 0], null).geometry, solid);
  }

  setWalls(walls) {
    const { o } = this;
    walls.forEach((w, i) => {
      o.rotation.set(0, -((i + 0.5) / SEGS) * TAU, 0);
      o.scale.setScalar(1);
      const y = bowl(RIM);
      const up = w === 0 ? 0 : w < 0 ? -50 : -9 * w * w;
      o.position.set(0, y + (w > 0 && w < 0.5 ? Math.random() * 0.06 : 0) + up, 0);
      o.updateMatrix();
      this.wall.setMatrixAt(i, o.matrix);
      this.wall.setColorAt(i, this.shade[i]);
      o.position.y = y + 0.94 + up;
      o.updateMatrix();
      this.trim.setMatrixAt(i, o.matrix);
      o.position.y = w === 0 ? -50 : bowl(10.4) + 0.05;
      o.updateMatrix();
      this.gaps.setMatrixAt(i, o.matrix);
      o.position.y += 0.03;
      o.updateMatrix();
      this.arrows.setMatrixAt(i, o.matrix);
    });
    for (const m of [this.wall, this.trim, this.gaps, this.arrows]) m.instanceMatrix.needsUpdate = true;
    this.wall.instanceColor.needsUpdate = true;
  }

  update(t, walls, hype) {
    this.u.t.value = t;
    this.setWalls(walls);
    this.gapMat.opacity = 0.6 + 0.35 * Math.sin(t * 6);
    const { o } = this;
    for (const m of this.crowd) {
      m.seats.forEach((s, i) => {
        o.position.set(s.x, s.y + Math.abs(Math.sin(t * (3 + hype * 4) + s.f)) * (0.12 + hype * 0.55), s.z);
        o.rotation.set(0, Math.atan2(-s.x, -s.z), Math.sin(t * 3 + s.f) * 0.06);
        o.scale.setScalar(s.s);
        o.updateMatrix();
        m.setMatrixAt(i, o.matrix);
      });
      m.instanceMatrix.needsUpdate = true;
    }
  }

  dispose() {
    this.group.traverse((o) => {
      o.geometry?.dispose();
      o.material?.map?.dispose();
      o.material?.dispose?.();
    });
    this.group.removeFromParent();
  }
}

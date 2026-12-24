// Construye el escenario 3D de un hoyo: suelo pintado, muros, césped,
// alrededores y todo lo que se mueve.
import * as THREE from '/vendor/three.module.js';
import { TAU } from '../common.js';
import { mulberry32 } from '../cabras/track.js';
import { D, HOLE_R, W, WALL_H } from './holes.js';
import * as P from './props.js';

export const smooth = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const wave = (x, z) => Math.sin(x * 0.31 + z * 0.17) * 0.5 + Math.sin(x * 0.13 - z * 0.37 + 2) * 0.5;

// Orilla del mar en la playa: la misma curva en el terreno y en el agua.
const shore = (x) => -14.5 + Math.sin(x * 0.18) * 1.6 + Math.sin(x * 0.41 + 1) * 0.5;

export const THEMES = {
  playa: {
    grass: ['#5cc654', '#4bb348'], blade: ['#5ed05a', '#86e46a'], rim: '#f3d9a0', bank: '#c98f55',
    wall: ['#f4efe4', '#2f8fd0'], trim: '#ffffff', wallTex: 'tablas',
    sun: ['#fff0cf', 2.7, [-9, 17, 8]], sky: ['#8fd0ff', '#ffdfa8', 1.5], fog: ['#bfe6f5', 54, 120],
    liquid: { a: '#0aa5b8', b: '#0a5f9c', foam: '#ffffff', shore: 1 },
    land: (x, z) => (z < shore(x) ? -0.55 - (shore(x) - z) * 0.35 : 0.12 + wave(x * 2, z * 2) * 0.12 + Math.min(1, (z - shore(x)) * 0.3) * 0.15),
    ground: (x, z) => (z < shore(x) + 1 ? '#c9a468' : '#f0d295'),
    motes: ['#ffffff', 0.25],
  },
  molino: {
    grass: ['#8fc24a', '#7bb03f'], blade: ['#9ad14e', '#d2dc62'], rim: '#e3b57a', bank: '#8a4a2c',
    wall: ['#b98a62', '#8a5f42'], trim: '#fff6e6', wallTex: 'piedra',
    sun: ['#ffe6c4', 2.8, [-12, 12, 5]], sky: ['#e4e4f0', '#d0a080', 1.35], fog: ['#f2d8b8', 52, 115],
    liquid: { a: '#2fb3b8', b: '#17688a', foam: '#ffffff' },
    land: (x, z) => 0.2 + wave(x, z) * 0.5 + smooth(-10, -24, z) * 4 * (0.6 + 0.4 * Math.sin(x * 0.12)),
    ground: (x, z) => (Math.sin(x * 0.9 + z * 1.7) * Math.sin(z * 0.6 - x * 0.3) > 0.45 ? '#a8694c' : '#c29472'),
    motes: ['#ffe9b8', 0.3],
  },
  platanera: {
    grass: ['#3fae4d', '#339a43'], blade: ['#3fb852', '#74d85e'], rim: '#8a6a45', bank: '#4a3a34',
    wall: ['#4a4552', '#2f2b38'], trim: '#a7d65a', wallTex: 'piedra',
    sun: ['#fff6d8', 2.7, [10, 18, 6]], sky: ['#c9f0ff', '#7fc860', 1.5], fog: ['#bfe8c0', 48, 105],
    liquid: { a: '#1fae98', b: '#0c5c66', foam: '#e8fff4' },
    land: (x, z) => 0.15 + wave(x, z) * 0.35 + smooth(-9, -22, z) * 2.4,
    ground: (x, z) => (Math.sin(z * 2.2) > 0.2 ? '#5a3d28' : '#4f8f3a'),
    motes: ['#f4ffb0', 0.6],
  },
  dunas: {
    grass: ['#7fbf5a', '#6cab4e'], blade: ['#86cc5e', '#c2dc74'], rim: '#f7cf8a', bank: '#c98a4a',
    wall: ['#e8b878', '#c98f52'], trim: '#fff0cf', wallTex: 'piedra',
    sun: ['#ffdcb0', 3.0, [-14, 8.5, 4]], sky: ['#cfe0f8', '#e8b890', 1.35], fog: ['#f8dcb8', 50, 113],
    liquid: { a: '#2fb3b8', b: '#17688a', foam: '#ffffff' },
    land: (x, z) => 0.3 + Math.abs(Math.sin(x * 0.13 + z * 0.09 + Math.sin(z * 0.2) * 0.6)) * (1 + smooth(-8, -20, z) * 3.2) * (z > 7 ? 0.35 : 1),
    ground: () => '#ecc894',
    motes: ['#ffe0a0', 0.8],
  },
  volcan: {
    grass: ['#4f8f6a', '#437e5c'], blade: ['#56a076', '#8cc47a'], rim: '#241a24', bank: '#1c141c',
    wall: ['#6a5a6c', '#33283a'], trim: '#ff6a24', wallTex: 'piedra', trimGlow: 0.75,
    sun: ['#ffb088', 2.4, [8, 14, 6]], sky: ['#9a7a9a', '#ff5a1f', 1.3], fog: ['#4a1626', 44, 105],
    liquid: { a: '#ffb02e', b: '#d42a08', foam: '#2a1014', lava: 1 },
    land: (x, z) => (z < -10 ? -1.2 + smooth(-11, -16, z) * 2.6 + wave(x * 1.6, z) * 0.9 : Math.abs(x) > 17 ? -1.2 + smooth(17, 21, Math.abs(x)) * 2.2 + wave(x, z * 1.5) * 0.8 : -2),
    ground: (x, z) => (Math.sin(x * 1.3 + z) * Math.sin(z * 1.1) > 0.5 ? '#4a2a34' : '#2c2029'),
    motes: ['#ff8a2e', 2.2], up: 1,
  },
  carnaval: {
    grass: ['#3f9a86', '#358676'], blade: ['#43b096', '#7ae0b0'], rim: '#ffd23f', bank: '#2a1a4a',
    wall: ['#ff4d8d', '#ffb02e'], trim: '#5ff5ff', wallTex: 'rayas', trimGlow: 0.7,
    sun: ['#c8ccff', 2, [-6, 16, 7]], sky: ['#8a86d8', '#d06aa8', 1.3], fog: ['#241048', 48, 105],
    liquid: { a: '#2f6ad0', b: '#1a1a6a', foam: '#ffffff' },
    land: () => 0.05,
    ground: (x, z) => ((Math.floor(x) + Math.floor(z)) % 2 ? '#4a3a72' : '#3d2f63'),
    motes: ['#ff6bd6', 1.5], confetti: 1,
  },
};

const NOISE = `
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; } return v; }`;

function canvasTexture(w, h, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export class Stage {
  /** `u`: uniformes compartidos { uTime, uBalls, uHole }. */
  constructor(course, u) {
    this.course = course;
    this.u = u;
    this.theme = THEMES[course.def.theme];
    this.rng = mulberry32(course.def.name.length * 77 + 5);
    this.group = new THREE.Group();
    this.solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0 });
    this.anim = [];
    this.floor();
    this.walls();
    this.blades();
    this.liquid();
    this.terrain();
    this.gadgets();
    this.scenery();
    this.dust();
  }

  add(geo, mat, x = 0, y = 0, z = 0, { cast = true, receive = true } = {}) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = cast;
    m.receiveShadow = receive;
    this.group.add(m);
    return m;
  }

  /** Repite una geometría: lista de [x, z, escala, giro, y]. */
  many(geo, list, mat = this.solid) {
    const m = new THREE.InstancedMesh(geo, mat, list.length);
    const o = new THREE.Object3D();
    list.forEach(([x, z, s = 1, a = 0, y], i) => {
      o.position.set(x, y ?? this.height(x, z) - 0.06, z);
      o.rotation.set(0, a, 0);
      o.scale.setScalar(s);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.castShadow = m.receiveShadow = true;
    this.group.add(m);
    return m;
  }

  dispose() {
    this.group.traverse((o) => {
      o.geometry?.dispose?.();
      if (!o.material) return;
      o.material.map?.dispose?.();
      o.material.dispose?.();
    });
    this.group.removeFromParent();
  }

  free(t) {
    return t !== '#' && !this.course.hazard(t);
  }

  cells(test) {
    const out = [];
    for (let r = 0; r < D; r++) for (let c = 0; c < W; c++) if (test(this.course.map[r][c])) out.push([c, r]);
    return out;
  }

  // -------------------------------------------------------------------- suelo
  floor() {
    const { course, theme: th, rng } = this;
    const K = 72; // píxeles por metro
    const tex = canvasTexture(W * K, D * K, (g, w, h) => {
      g.scale(K, K);
      const free = this.cells((t) => this.free(t));
      const inside = () => {
        g.beginPath();
        for (const [c, r] of free) g.rect(c - 0.01, r - 0.01, 1.02, 1.02);
      };
      inside();
      g.fillStyle = th.grass[0];
      g.fill();
      g.globalCompositeOperation = 'source-atop'; // a partir de aquí, solo sobre el suelo
      // Franjas del cortacésped, en diagonal.
      g.save();
      g.translate(W / 2, D / 2);
      g.rotate(0.42);
      for (let i = -14; i < 14; i++) {
        if (i % 2) continue;
        g.fillStyle = th.grass[1];
        g.fillRect(i * 1.5, -25, 1.5, 50);
      }
      g.restore();
      for (let i = 0; i < 90; i++) {
        const x = rng() * W;
        const y = rng() * D;
        const rr = 0.8 + rng() * 2.4;
        const gr = g.createRadialGradient(x, y, 0, x, y, rr);
        gr.addColorStop(0, i % 2 ? 'rgba(255,255,190,0.12)' : 'rgba(0,50,40,0.13)');
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr;
        g.fillRect(x - rr, y - rr, rr * 2, rr * 2);
      }
      g.lineWidth = 0.022;
      for (let i = 0; i < 16000; i++) {
        const x = rng() * W;
        const y = rng() * D;
        g.strokeStyle = i % 3 ? 'rgba(10,50,20,0.16)' : 'rgba(255,255,200,0.17)';
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + (rng() - 0.5) * 0.09, y - 0.05 - rng() * 0.12);
        g.stroke();
      }
      // Bunkers de arena con borde redondeado.
      const sand = this.cells((t) => t === 's');
      if (sand.length) {
        const blob = (pad, color) => {
          g.beginPath();
          for (const [c, r] of sand) g.rect(c + 0.3, r + 0.3, 0.4, 0.4);
          for (const [c, r] of sand) {
            if (course.map[r][c + 1] === 's') g.rect(c + 0.3, r + 0.3, 1.4, 0.4);
            if (course.map[r + 1]?.[c] === 's') g.rect(c + 0.3, r + 0.3, 0.4, 1.4);
            if (course.map[r][c + 1] === 's' && course.map[r + 1]?.[c] === 's') g.rect(c + 0.3, r + 0.3, 1.4, 1.4);
          }
          g.lineJoin = 'round';
          g.lineWidth = 0.6 + pad * 2;
          g.strokeStyle = g.fillStyle = color;
          g.stroke();
          g.fill();
        };
        blob(0.24, 'rgba(60,40,10,0.35)');
        blob(0.13, '#c99650');
        blob(0, '#f5d596');
        for (const [c, r] of sand) {
          for (let i = 0; i < 46; i++) {
            g.fillStyle = i % 2 ? 'rgba(170,110,40,0.35)' : 'rgba(255,255,235,0.6)';
            g.fillRect(c + rng(), r + rng(), 0.035, 0.035);
          }
          g.strokeStyle = 'rgba(180,125,60,0.4)';
          g.lineWidth = 0.035;
          for (const q of [0.25, 0.6, 0.95]) {
            g.beginPath();
            g.moveTo(c, r + q);
            g.quadraticCurveTo(c + 0.5, r + q - 0.13, c + 1, r + q);
            g.stroke();
          }
        }
      }
      // Alfombrilla de salida.
      const s = course.start;
      const sx = s.x + W / 2;
      const sy = s.z + D / 2;
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.beginPath();
      g.roundRect(sx - 1.3, sy - 1.42, 2.7, 2.95, 0.4);
      g.fill();
      g.fillStyle = '#20344a';
      g.beginPath();
      g.roundRect(sx - 1.25, sy - 1.4, 2.5, 2.8, 0.36);
      g.fill();
      g.strokeStyle = '#ffffff';
      g.lineWidth = 0.08;
      g.stroke();
      // Orilla del agua y sombra al pie de los muros.
      g.lineWidth = 0.34;
      g.strokeStyle = th.rim;
      for (const [x0, y0, x1, y1] of this.edges()) {
        g.beginPath();
        g.moveTo(x0, y0);
        g.lineTo(x1, y1);
        g.stroke();
      }
      g.shadowColor = 'rgba(10,5,30,0.75)';
      g.shadowBlur = K * 0.7;
      g.fillStyle = '#000';
      for (const [c, r] of this.cells((t) => t === '#')) g.fillRect(c, r, 1, 1);
      g.shadowBlur = 0;
    });
    const plane = new THREE.PlaneGeometry(W, D);
    plane.rotateX(-Math.PI / 2);
    this.add(plane, new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, roughness: 0.95 }), 0, 0, 0, { cast: false });
    // Taludes donde el suelo acaba en agua.
    const pos = [];
    for (const [x0, y0, x1, y1] of this.edges()) {
      const a = [x0 - W / 2, y0 - D / 2];
      const b = [x1 - W / 2, y1 - D / 2];
      pos.push(a[0], 0, a[1], b[0], 0, b[1], b[0], -1.6, b[1], a[0], 0, a[1], b[0], -1.6, b[1], a[0], -1.6, a[1]);
    }
    if (pos.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
      this.add(g, new THREE.MeshStandardMaterial({ color: th.bank, side: THREE.DoubleSide, roughness: 1 }), 0, 0, 0, { cast: false });
    }
  }

  /** Lados entre suelo y agua, en casillas. */
  edges() {
    const { course: C } = this;
    const out = [];
    for (let r = 0; r < D; r++) {
      for (let c = 0; c < W; c++) {
        if (!this.free(C.map[r][c])) continue;
        if (C.hazard(C.tile(c, r - 1))) out.push([c, r, c + 1, r]);
        if (C.hazard(C.tile(c, r + 1))) out.push([c, r + 1, c + 1, r + 1]);
        if (C.hazard(C.tile(c - 1, r))) out.push([c, r, c, r + 1]);
        if (C.hazard(C.tile(c + 1, r))) out.push([c + 1, r, c + 1, r + 1]);
      }
    }
    return out;
  }

  // -------------------------------------------------------------------- muros
  walls() {
    const { course: C, theme: th, rng } = this;
    const tex = canvasTexture(
      256,
      256,
      (g, w, h) => {
        g.fillStyle = th.wall[0];
        g.fillRect(0, 0, w, h);
        if (th.wallTex === 'piedra') {
          for (let i = 0; i < 46; i++) {
            const x = (i % 6) * 43 + (Math.floor(i / 6) % 2) * 20 - 10;
            const y = Math.floor(i / 6) * 32;
            g.fillStyle = `rgba(${rng() < 0.5 ? '255,235,215' : '15,5,15'},${0.06 + rng() * 0.16})`;
            g.beginPath();
            g.roundRect(x + 2, y + 2, 39, 28, 9);
            g.fill();
            g.strokeStyle = th.wall[1];
            g.lineWidth = 4;
            g.stroke();
          }
        } else if (th.wallTex === 'tablas') {
          for (let i = 0; i < 8; i++) {
            g.fillStyle = i % 2 ? th.wall[0] : th.wall[1];
            g.fillRect(i * 32, 0, 32, h);
            g.fillStyle = 'rgba(0,0,0,0.16)';
            g.fillRect(i * 32, 0, 3, h);
            for (let k = 0; k < 6; k++) g.fillRect(i * 32 + 6 + rng() * 20, rng() * h, 1.5, 30);
          }
        } else {
          for (let i = -8; i < 8; i++) {
            g.fillStyle = i % 2 ? th.wall[0] : th.wall[1];
            g.beginPath();
            g.moveTo(i * 32, 0);
            g.lineTo(i * 32 + 32, 0);
            g.lineTo(i * 32 + 32 + h, h);
            g.lineTo(i * 32 + h, h);
            g.fill();
          }
        }
      },
      true,
    );
    const pos = [];
    const uv = [];
    const quad = (a, b, c, d, ua, ub, uc, ud) => {
      pos.push(...a, ...b, ...c, ...a, ...c, ...d);
      uv.push(...ua, ...ub, ...uc, ...ua, ...uc, ...ud);
    };
    const H = WALL_H;
    for (const [c, r] of this.cells((t) => t === '#')) {
      const x = c - W / 2;
      const z = r - D / 2;
      const f = (px, pz) => [px / 2, pz / 2];
      quad([x, H, z], [x, H, z + 1], [x + 1, H, z + 1], [x + 1, H, z], f(x, z), f(x, z + 1), f(x + 1, z + 1), f(x + 1, z));
    }
    const TRI = { a: [[0, 0], [0, 1], [1, 0]], b: [[0, 0], [1, 1], [1, 0]], c: [[0, 0], [0, 1], [1, 1]], d: [[1, 0], [0, 1], [1, 1]] };
    for (const [c, r] of this.cells((t) => TRI[t])) {
      for (const [a, b] of TRI[C.map[r][c]]) {
        pos.push(c - W / 2 + a, H, r - D / 2 + b);
        uv.push((c - W / 2 + a) / 2, (r - D / 2 + b) / 2);
      }
    }
    for (const [x0, z0, x1, z1] of C.segs) {
      const L = Math.hypot(x1 - x0, z1 - z0);
      quad([x0, H, z0], [x0, -1.6, z0], [x1, -1.6, z1], [x1, H, z1], [0, H / 2], [0, -0.8], [L / 2, -0.8], [L / 2, H / 2]);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    this.add(geo, new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.8 }));
    // Remate redondeado en todos los cantos.
    const trim = new THREE.MeshStandardMaterial({ color: th.trim, roughness: 0.35, emissive: th.trim, emissiveIntensity: th.trimGlow || 0.05 });
    for (const [x0, z0, x1, z1] of C.segs) {
      const L = Math.hypot(x1 - x0, z1 - z0);
      const m = this.add(new THREE.CapsuleGeometry(0.115, L, 4, 8), trim, (x0 + x1) / 2, H, (z0 + z1) / 2);
      m.rotation.set(Math.PI / 2, 0, Math.atan2(-(x1 - x0), z1 - z0), 'YXZ');
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3((x1 - x0) / L, 0, (z1 - z0) / L));
    }
  }

  // ------------------------------------------------------------------- césped
  blades() {
    const { course: C, theme: th, rng } = this;
    const spots = this.cells((t) => '.SHabcd'.includes(t));
    const per = 62;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.035, 0, 0, 0.035, 0, 0, 0.02, 1, 0.03], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.u);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime; uniform vec4 uBalls[4]; uniform vec3 uHole; varying float vTip;')
        .replace(
          '#include <begin_vertex>',
          `vec3 transformed = position;
          vTip = position.y;
          vec3 ip = instanceMatrix[3].xyz;
          vec2 push = vec2(sin(uTime * 1.7 + ip.x * 0.55 + ip.z * 0.3), cos(uTime * 1.3 + ip.z * 0.6)) * 0.035;
          push.x += 0.05 * sin(uTime * 0.6 + ip.x * 0.12);
          float keep = smoothstep(0.75, 1.05, distance(ip.xz, uHole.xy));
          for (int i = 0; i < 4; i++) {
            vec2 d = ip.xz - uBalls[i].xy;
            float k = uBalls[i].w * smoothstep(0.75, 0.2, length(d));
            push += normalize(d + 0.001) * k * 0.3;
            keep *= 1.0 - k * 0.65;
          }
          transformed.y *= keep;
          transformed += (vec4(push.x, 0.0, push.y, 0.0) * instanceMatrix).xyz * position.y * 1.0;`,
        );
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vTip;')
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 0.72 + 0.5 * vTip;');
    };
    const m = new THREE.InstancedMesh(g, mat, spots.length * per);
    const o = new THREE.Object3D();
    const col = new THREE.Color();
    const c1 = new THREE.Color(th.blade[0]);
    const c2 = new THREE.Color(th.blade[1]);
    let n = 0;
    for (const [c, r] of spots) {
      for (let k = 0; k < per; k++) {
        const x = c + rng() - W / 2;
        const z = r + rng() - D / 2;
        if (C.solid(x, z) || (Math.abs(x - C.start.x) < 1.35 && Math.abs(z - C.start.z) < 1.5)) continue;
        o.position.set(x, 0, z);
        o.rotation.set(0, rng() * TAU, 0);
        const s = 0.1 + rng() * 0.12;
        o.scale.set(1, s, 1);
        o.updateMatrix();
        m.setMatrixAt(n, o.matrix);
        m.setColorAt(n++, col.copy(c1).lerp(c2, rng() * 0.9));
      }
    }
    m.count = n;
    m.frustumCulled = false;
    m.receiveShadow = true;
    this.group.add(m);
  }

  // ------------------------------------------------------------- agua o lava
  liquid() {
    const { course: C, theme: th } = this;
    // Mapa de distancia a la orilla, para la espuma.
    const PAD = 4;
    const S = 6;
    const w = (W + PAD * 2) * S;
    const h = (D + PAD * 2) * S;
    const data = new Uint8Array(w * h * 4);
    const wet = (c, r) => C.hazard(C.tile(c, r));
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const x = (i + 0.5) / S - PAD;
        const y = (j + 0.5) / S - PAD;
        const c = Math.floor(x);
        const r = Math.floor(y);
        let d = 2;
        for (let q = -2; q <= 2; q++) {
          for (let k = -2; k <= 2; k++) {
            if (wet(c + k, r + q)) continue;
            const dx = Math.max(c + k - x, 0, x - c - k - 1);
            const dy = Math.max(r + q - y, 0, y - r - q - 1);
            d = Math.min(d, Math.hypot(dx, dy));
          }
        }
        data[(j * w + i) * 4] = (d / 2) * 255;
        data[(j * w + i) * 4 + 3] = 255;
      }
    }
    const mask = new THREE.DataTexture(data, w, h);
    mask.magFilter = mask.minFilter = THREE.LinearFilter;
    mask.needsUpdate = true;
    const L = th.liquid;
    const sun = new THREE.Vector3(...th.sun[2]).normalize();
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: this.u.uTime,
        map: { value: mask },
        uA: { value: new THREE.Color(L.a) },
        uB: { value: new THREE.Color(L.b) },
        uFoam: { value: new THREE.Color(L.foam) },
        uSun: { value: sun },
        uSunC: { value: new THREE.Color(th.sun[0]) },
        uSky: { value: new THREE.Color(th.sky[0]) },
        uFog: { value: new THREE.Color(th.fog[0]) },
        uFogR: { value: new THREE.Vector2(th.fog[1], th.fog[2]) },
        uLava: { value: L.lava || 0 },
        uShore: { value: L.shore || 0 },
      },
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `varying vec3 vW; uniform sampler2D map; uniform float uTime, uLava, uShore; uniform vec3 uA, uB, uFoam, uSun, uSunC, uSky, uFog; uniform vec2 uFogR;
        ${NOISE}
        float height(vec2 p){ return fbm(p * 0.9 + uTime * 0.18) + 0.5 * fbm(p * 2.3 - uTime * 0.25); }
        void main(){
          vec2 p = vW.xz;
          vec2 uv = (p + vec2(${(W / 2 + PAD).toFixed(1)}, ${(D / 2 + PAD).toFixed(1)})) / vec2(${(W + PAD * 2).toFixed(1)}, ${(D + PAD * 2).toFixed(1)});
          float d = 2.0;
          if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) d = texture2D(map, uv).r * 2.0;
          if (uShore > 0.5 && p.y < -9.0) d = min(d, max(0.0, -14.5 + sin(p.x * 0.18) * 1.6 + sin(p.x * 0.41 + 1.0) * 0.5 - p.y) * 0.55);
          vec3 V = normalize(cameraPosition - vW);
          vec3 c;
          if (uLava > 0.5) {
            vec2 q = p * 0.42 + vec2(uTime * 0.05, uTime * 0.03);
            float n = fbm(q + fbm(q * 1.8 + uTime * 0.06) * 1.6);
            float hot = 1.0 - smoothstep(0.3, 0.5, n);
            c = mix(uB * 0.95, uB * 0.4 + uFoam * 0.25, smoothstep(0.38, 0.62, n + 0.12 * fbm(p * 2.5)));
            c = mix(c, mix(uB, uA, 0.4), hot * 0.55);
            c += uA * 0.55 * smoothstep(0.03, 0.0, abs(n - 0.47));
            c += mix(uB, uA, 0.35) * 0.8 * smoothstep(0.5, 0.0, d);
          } else {
            float e = 0.12;
            float h0 = height(p);
            vec3 N = normalize(vec3(h0 - height(p + vec2(e, 0.0)), 0.55, h0 - height(p + vec2(0.0, e))));
            float fr = 0.06 + 0.94 * pow(1.0 - max(dot(N, V), 0.0), 4.0);
            c = mix(uA, uB, smoothstep(0.1, 1.9, d));
            // Red de luz del fondo.
            float ca = abs(noise(p * 2.2 + uTime * 0.5) - noise(p * 2.2 - uTime * 0.4 + 9.0));
            c += uSunC * 0.35 * smoothstep(0.09, 0.0, ca) * (1.0 - smoothstep(0.3, 2.0, d) * 0.7);
            c = mix(c, uSky * 1.1, fr);
            c += uSunC * 3.0 * pow(max(dot(reflect(-uSun, N), V), 0.0), 180.0);
            float f = smoothstep(0.17, 0.07, d + 0.09 * noise(p * 5.0 + uTime));
            f = max(f, smoothstep(0.75, 1.0, sin(d * 10.0 + uTime * 1.5) + noise(p * 3.0) * 0.6 - 0.35) * smoothstep(0.95, 0.1, d) * 0.5);
            c = mix(c, uFoam, clamp(f, 0.0, 1.0));
          }
          c = mix(c, uFog, smoothstep(uFogR.x, uFogR.y, length(cameraPosition - vW)));
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    const g = new THREE.PlaneGeometry(220, 160);
    g.rotateX(-Math.PI / 2);
    this.add(g, mat, 0, -0.5, 0, { cast: false, receive: false });
  }

  // --------------------------------------------------------------- alrededores
  height(x, z) {
    const d = Math.max(Math.abs(x) - W / 2, Math.abs(z) - D / 2);
    if (d < -0.01) return -3;
    const y = this.theme.land(x, z);
    return y < 0 ? y : -0.12 + (y + 0.12) * smooth(0, 5, d);
  }

  terrain() {
    const { theme: th, rng } = this;
    const nx = 116;
    const nz = 76;
    const g = new THREE.PlaneGeometry(nx, nz, nx, nz);
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0, -11.5); // los vértices caen justo en el borde del campo
    const p = g.attributes.position;
    const col = [];
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const z = p.getZ(i);
      p.setY(i, this.height(x, z));
      c.set(th.ground(x, z)).multiplyScalar(0.9 + rng() * 0.2);
      col.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    this.add(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), 0, 0, 0, { cast: false });
  }

  // ------------------------------------------------------------- mecanismos
  gadgets() {
    const { course: C, theme: th } = this;
    // Cintas: flechas que corren.
    const belts = this.cells((t) => '<>^v'.includes(t));
    if (belts.length) {
      const tex = canvasTexture(
        128,
        128,
        (g) => {
          g.fillStyle = '#14305a';
          g.fillRect(0, 0, 128, 128);
          g.lineWidth = 20;
          g.strokeStyle = '#4de8ff';
          g.lineJoin = 'round';
          for (const x of [-34, 30, 94]) {
            g.beginPath();
            g.moveTo(x, 14);
            g.lineTo(x + 42, 64);
            g.lineTo(x, 114);
            g.stroke();
          }
        },
        true,
      );
      const mat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: 0.55, roughness: 0.4 });
      const g = new THREE.PlaneGeometry(1, 1);
      g.rotateX(-Math.PI / 2);
      const ROT = { '>': 0, '^': Math.PI / 2, '<': Math.PI, v: -Math.PI / 2 };
      this.many(g, belts.map(([c, r]) => [c + 0.5 - W / 2, r + 0.5 - D / 2, 1, ROT[C.map[r][c]], 0.03]), mat).castShadow = false;
      this.anim.push((t) => (tex.offset.x = -t * 2.2));
    }
    // Rampas de madera.
    const ramps = this.cells((t) => t === 'r');
    if (ramps.length) {
      const s = new THREE.Shape([new THREE.Vector2(-0.5, 0), new THREE.Vector2(0.5, 0), new THREE.Vector2(0.5, 0.5)]);
      const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false });
      g.translate(0, 0, -0.5);
      const list = ramps.map(([c, r]) => [c + 0.5 - W / 2, r + 0.5 - D / 2, 1, 0, 0]);
      const m = this.many(g, list, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 }));
      ramps.forEach((q, i) => m.setColorAt(i, new THREE.Color(q[1] % 2 ? '#ffd23f' : '#e8503a')));
    }
    // Molinetes.
    this.spinners = C.spinners.map((s) => {
      const g = new THREE.Group();
      g.position.set(s.x, 0, s.z);
      const neon = !!th.confetti;
      const arm = neon ? new THREE.MeshStandardMaterial({ color: '#ff4dd0', emissive: '#ff2dc0', emissiveIntensity: 1.3 }) : new THREE.MeshStandardMaterial({ color: '#8a5a30', roughness: 0.7 });
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.55, 1.1, 20), new THREE.MeshStandardMaterial({ color: neon ? '#ffd23f' : '#fff6e6', roughness: 0.5 }));
      post.position.y = 0.55;
      g.add(post);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.6, 0.55, 20), new THREE.MeshStandardMaterial({ color: neon ? '#5ff5ff' : '#b5563a', roughness: 0.5 }));
      cap.position.y = 1.35;
      g.add(cap);
      const rot = new THREE.Group();
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 2;
        const beam = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, s.len - 0.4, 6, 12), arm);
        beam.rotation.z = Math.PI / 2;
        beam.position.x = s.len / 2 + 0.2;
        const h = new THREE.Group();
        h.rotation.y = -a;
        h.add(beam);
        if (!neon) {
          const cloth = new THREE.Mesh(new THREE.BoxGeometry(s.len * 0.62, 0.42, 0.06), new THREE.MeshStandardMaterial({ color: k % 2 ? '#e8503a' : '#fff6e0', roughness: 0.9 }));
          cloth.position.set(s.len * 0.62, 0.3, 0);
          h.add(cloth);
        }
        rot.add(h);
      }
      rot.position.y = 0.42;
      g.add(rot);
      g.traverse((o) => (o.castShadow = o.receiveShadow = true));
      this.group.add(g);
      return { s, rot };
    });
    // Piñas o tambores que rebotan.
    const bump = C.bumpers.length && (th.confetti ? P.drum('#ff4d8d', '#5ff5ff') : P.pineapple());
    this.bumpers = C.bumpers.map((b) => ({ b, m: this.add(bump, this.solid, b.x, 0, b.z) }));
    // Bichos.
    this.movers = C.movers.map((m) => ({ m, o: this.add(m.kind === 'camello' ? P.camel() : P.crab(), this.solid) }));
    // Géiseres.
    this.geysers = C.geysers.map((s) => {
      const ring = this.add(new THREE.TorusGeometry(1.05, 0.2, 10, 28), new THREE.MeshStandardMaterial({ color: '#2a1a22', roughness: 1 }), s.x, 0.05, s.z);
      ring.rotation.x = Math.PI / 2;
      const hot = new THREE.MeshBasicMaterial({ color: '#ff6a1a' });
      const pit = this.add(new THREE.CircleGeometry(1.02, 28), hot, s.x, 0.06, s.z, { cast: false, receive: false });
      pit.rotation.x = -Math.PI / 2;
      const jet = this.add(new THREE.CylinderGeometry(0.55, 0.85, 5, 20, 1, true), this.jetMat(), s.x, 2.5, s.z, { cast: false, receive: false });
      return { s, hot, jet };
    });
    // Hoyo: pozo, borde, halo y bandera.
    const hole = (this.hole = new THREE.Group());
    const pit = new THREE.Mesh(
      new THREE.CircleGeometry(HOLE_R, 36),
      new THREE.ShaderMaterial({
        vertexShader: 'varying vec2 v; void main(){ v = position.xy / ' + HOLE_R.toFixed(2) + '; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'varying vec2 v; void main(){ float d = length(v - vec2(0.0, -0.28)); gl_FragColor = vec4(mix(vec3(0.0), vec3(0.03, 0.022, 0.02), smoothstep(0.75, 1.2, d)), 1.0); }',
      }),
    );
    pit.rotation.x = -Math.PI / 2;
    pit.position.y = 0.03;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(HOLE_R, 0.055, 8, 40), new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.5 }));
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.035;
    this.halo = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 48), new THREE.MeshBasicMaterial({ color: '#fff3a0', transparent: true, depthWrite: false }));
    this.halo.rotation.x = -Math.PI / 2;
    this.halo.position.y = 0.2;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 3.1, 10), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.3 }));
    pole.position.y = 1.55;
    pole.castShadow = true;
    const flagG = new THREE.PlaneGeometry(1.35, 0.85, 12, 4);
    flagG.translate(0.68, 0, 0);
    const flagT = canvasTexture(270, 170, (g, w, h) => {
      g.fillStyle = '#ff2f4f';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#ffffff';
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI) / 5 - Math.PI / 2;
        const q = i % 2 ? 26 : 60;
        g.lineTo(w / 2 + Math.cos(a) * q, h / 2 + Math.sin(a) * q);
      }
      g.fill();
    });
    const flagM = new THREE.MeshStandardMaterial({ map: flagT, side: THREE.DoubleSide, roughness: 0.8, emissive: '#ff2f4f', emissiveIntensity: 0.25 });
    flagM.onBeforeCompile = (s) => {
      s.uniforms.uTime = this.u.uTime;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.z += sin(position.x * 5.0 - uTime * 7.0) * 0.13 * position.x; transformed.y -= position.x * 0.05;');
    };
    const flag = new THREE.Mesh(flagG, flagM);
    flag.position.y = 2.65;
    flag.castShadow = true;
    this.flag = new THREE.Group();
    this.flag.add(pole, flag);
    hole.add(pit, rim, this.halo, this.flag);
    this.group.add(hole);
  }

  jetMat() {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: this.u.uTime, uK: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 vUv; uniform float uTime, uK; ${NOISE}
        void main(){ float n = fbm(vec2(vUv.x * 9.0, vUv.y * 3.0 - uTime * 6.0)); float a = smoothstep(uK * 1.1, uK * 1.1 - 0.35, vUv.y) * smoothstep(0.25, 0.6, n) * step(0.01, uK);
          gl_FragColor = vec4(mix(vec3(3.0, 0.7, 0.1), vec3(3.0, 2.0, 0.7), n) * a, a); }`,
    });
  }

  // --------------------------------------------------------------- decorado
  scenery() {
    const { rng } = this;
    const r = (a, b) => a + rng() * (b - a);
    const back = (n, z0, z1, s0, s1, x0 = -30, x1 = 30) => Array.from({ length: n }, (_, i) => [x0 + ((i + r(0.15, 0.85)) / n) * (x1 - x0), r(z0, z1), r(s0, s1), r(0, TAU)]);
    const sides = (n, s0, s1) => Array.from({ length: n }, (_, i) => [(i % 2 ? 1 : -1) * r(17, 24), r(-8, 9), r(s0, s1), r(0, TAU)]);
    const kind = this.course.def.theme;
    if (kind === 'playa') {
      this.many(P.palm(), [...sides(6, 0.8, 1.1), ...back(4, -11, -9.8, 0.8, 1)]);
      this.many(P.umbrella('#ff4d6d', '#ffffff'), [...back(4, -11.8, -10.2, 0.8, 0.9, -24, 24), [18.5, 5, 0.9, 1]]);
      this.many(P.umbrella('#ffb52e', '#2f8fd0'), [...back(4, -11.8, -10.2, 0.8, 0.9, -18, 28), [-18.5, 6, 0.9, 2]]);
      this.many(P.rocks(['#8a7a6a', '#a8947c', '#6f6257'], 6, 4), sides(6, 0.5, 0.8));
      const boats = ['#e8303f', '#2f78f0', '#ffb52e'].map((c, i) => this.add(P.boat(c), this.solid, -17 + i * 15, -0.45, -20 - (i % 2) * 3));
      this.anim.push((t) => boats.forEach((b, i) => b.rotation.set(Math.sin(t * 1.1 + i) * 0.06, 0.7 + i, Math.sin(t * 0.9 + i * 2) * 0.09)));
    } else if (kind === 'molino') {
      const spin = [];
      for (const [x, z, s] of [[-13, -13.5, 1], [10, -16, 0.9], [23, -12, 0.75]]) {
        const y = this.height(x, z) - 0.1;
        this.add(P.mill(), this.solid, x, y, z).scale.setScalar(s);
        const w = this.add(P.sails(2.7), this.solid, x, y + 4.3 * s, z + 2.35 * s);
        w.scale.setScalar(s);
        spin.push(w);
      }
      this.anim.push((t) => spin.forEach((w, i) => (w.rotation.z = -t * (0.7 + i * 0.2))));
      this.many(P.cactus(), [...sides(8, 0.7, 1.1), ...back(8, -11.5, -9.5, 0.6, 1)]);
      this.many(P.rocks(['#a8603c', '#8a4a30', '#c98a5a'], 6, 2), [...sides(8, 0.6, 1.1), ...back(9, -18, -9.6, 0.6, 1.2)]);
    } else if (kind === 'platanera') {
      const rows = [];
      for (let z = -9.6; z > -20; z -= 2.6) for (let x = -28; x < 29; x += 2.9) rows.push([x + r(-0.4, 0.4), z + r(-0.3, 0.3), r(0.85, 1.15), r(0, TAU)]);
      this.many(P.banana(), [...rows, ...sides(16, 0.8, 1.05)]);
    } else if (kind === 'dunas') {
      this.many(P.palm(), [[-18, -5, 1, 0], [-19.5, -3.4, 0.8, 2], [19, 3, 0.9, 1], [-6, -11.5, 0.9, 3], [-4.6, -12.5, 1.1, 5]]);
      const [x, z] = [15, -14.5];
      this.add(P.lighthouse(), this.solid, x, this.height(x, z) - 0.15, z);
      const caravan = P.camel();
      this.many(caravan, [0, 1, 2, 3].map((i) => [-22 + i * 3.4, -11.2 - (i % 2) * 0.5, 0.95, Math.PI / 2]));
      this.many(P.rocks(['#e0a868', '#c98f52'], 5, 7), sides(6, 0.4, 0.8));
    } else if (kind === 'volcan') {
      const y = -1.2;
      this.add(P.cone3(['#3a2630', '#ff6a1a'], 10, 9), this.solid, -4, y, -23);
      const top = this.add(new THREE.SphereGeometry(2.2, 20, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff7a1a').multiplyScalar(2.6) }), -4, y + 8.6, -23, { cast: false, receive: false });
      this.anim.push((t) => top.scale.set(1, 0.5 + Math.sin(t * 5) * 0.08, 1));
      this.many(P.rocks(['#2f232c', '#43303a', '#241a22'], 8, 3), [...sides(12, 0.9, 1.6), ...back(12, -15, -10.5, 0.8, 1.7)]);
    } else {
      const cols = [['#ff7a9a', '#fff6e0'], ['#ffd166', '#e8503a'], ['#5fd0c0', '#fff6e0'], ['#8fb8ff', '#ffb52e'], ['#ff9f5a', '#7a2f8a']];
      for (let i = 0; i < 13; i++) {
        const [a, b] = cols[i % 5];
        const x = -26 + i * 4.3;
        this.add(P.house(a, b, 2 + (i % 2), true), this.solid, x, 0, -11.6).scale.setScalar(1.25);
      }
      this.many(P.lamp(), [-16.4, 16.4].flatMap((x) => [-7, 0, 7].map((z) => [x, z, 0.85, 0])));
      // Guirnaldas de bombillas.
      const bulbs = [];
      for (const [x0, z0, x1, z1] of [[-16.4, -7, 16.4, -7.6], [-16.4, -7, -16.4, 7], [16.4, -7, 16.4, 7]]) {
        for (let k = 0; k <= 26; k++) {
          const u = k / 26;
          bulbs.push([x0 + (x1 - x0) * u, z0 + (z1 - z0) * u, 1, 0, 3.3 - Math.abs(Math.sin(u * Math.PI * 3)) * 0.8]);
        }
      }
      const m = this.many(new THREE.SphereGeometry(0.13, 10, 8), bulbs, new THREE.MeshBasicMaterial());
      m.castShadow = m.receiveShadow = false;
      const c = new THREE.Color();
      const hues = ['#ff4d6d', '#ffd23f', '#5ff5ff', '#7dff8a', '#ff6bd6'];
      this.anim.push((t) => {
        for (let i = 0; i < bulbs.length; i++) m.setColorAt(i, c.set(hues[i % 5]).multiplyScalar(Math.sin(t * 5 + i * 1.3) > 0 ? 3.2 : 0.8));
        m.instanceColor.needsUpdate = true;
      });
      // Focos de verbena que barren la pista.
      const spots = ['#ff3da8', '#3dd8ff', '#ffc83d'].map((col, i) => {
        const l = new THREE.SpotLight(col, 1100, 40, 0.24, 0.6, 2);
        l.position.set(-12 + i * 12, 12, -9);
        this.group.add(l, l.target);
        return l;
      });
      this.anim.push((t) => spots.forEach((l, i) => l.target.position.set(Math.sin(t * 0.9 + i * 2.1) * 12, 0, Math.cos(t * 0.7 + i * 1.7) * 5.5)));
    }
  }

  /** Motas en el aire: polen, arena, brasas o confeti. */
  dust() {
    const th = this.theme;
    const n = th.up || th.confetti ? 420 : 220;
    const seeds = new Float32Array(n * 3);
    for (let i = 0; i < seeds.length; i++) seeds[i] = this.rng();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(seeds, 3));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: th.confetti ? THREE.NormalBlending : THREE.AdditiveBlending,
      uniforms: { uTime: this.u.uTime, uC: { value: new THREE.Color(th.motes[0]).multiplyScalar(th.motes[1]) }, uUp: { value: th.up ? 1 : -0.35 }, uConf: { value: th.confetti || 0 } },
      vertexShader: `uniform float uTime, uUp, uConf; varying vec3 vS; varying float vA;
        void main(){ vS = position; float y = fract(position.y + uTime * (0.04 + position.z * 0.07) * uUp * 1.6);
          vec3 p = vec3((position.x - 0.5) * 46.0 + sin(uTime * 0.7 + position.z * 40.0) * 1.2, y * 9.0 - 0.3, (position.z - 0.5) * 30.0 - 3.0);
          vA = smoothstep(0.0, 0.1, y) * smoothstep(1.0, 0.7, y);
          vec4 q = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * q; gl_PointSize = (uConf > 0.5 ? 260.0 : 120.0 + position.x * 120.0) / -q.z; }`,
      fragmentShader: `uniform vec3 uC; uniform float uConf, uTime; varying vec3 vS; varying float vA;
        void main(){ vec2 d = gl_PointCoord - 0.5; vec3 c = uC; float a = smoothstep(0.5, 0.0, length(d));
          if (uConf > 0.5) { float s = sin(uTime * 6.0 + vS.x * 90.0); a = step(abs(d.x), 0.3) * step(abs(d.y), 0.36 * abs(s) + 0.04); c = clamp(abs(mod(vS.z * 37.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.05, 1.0); }
          gl_FragColor = vec4(c, a * vA); }`,
    });
    const m = new THREE.Points(g, mat);
    m.frustumCulled = false;
    this.group.add(m);
  }

  // ----------------------------------------------------------- cada fotograma
  update(t, wt, dt) {
    const { course: C } = this;
    for (const f of this.anim) f(t);
    for (const s of this.spinners) s.rot.rotation.y = -s.s.w * wt;
    for (const { b, m } of this.bumpers) {
      const k = Math.max(0, 1 - (wt - (b.hit ?? -9)) / 0.4);
      const q = Math.sin(k * 14) * k * 0.28;
      m.scale.set(1 + q, 1 - q, 1 + q);
      m.rotation.y = b.x * 3 + Math.sin(t * 1.5 + b.x) * 0.1;
    }
    for (const { m, o } of this.movers) {
      const p = C.mover(m, wt);
      o.position.set(p.x, Math.abs(Math.sin(wt * 9)) * 0.07, p.z);
      const a = m.kind === 'camello' ? Math.atan2(p.vx, p.vz) : 0;
      let d = a - o.rotation.y;
      d -= Math.round(d / TAU) * TAU;
      o.rotation.y += d * Math.min(1, dt * 7);
      o.rotation.z = Math.sin(wt * 9) * 0.06;
    }
    for (const { s, hot, jet } of this.geysers) {
      const u = ((wt + s.off) % s.T) / s.T;
      const on = C.erupting(s, wt);
      hot.color.set('#ff6a1a').multiplyScalar(0.35 + (on ? 3 : u * u * u * 2.4)); // avisa antes de saltar
      jet.material.uniforms.uK.value += ((on ? 1 : 0) - jet.material.uniforms.uK.value) * Math.min(1, dt * 12);
    }
    const h = C.hole(wt);
    this.hole.position.set(h.x, 0, h.z);
    const pulse = (t * 0.9) % 1;
    this.halo.scale.setScalar(0.7 + pulse * 1.1);
    this.halo.material.opacity = (1 - pulse) * 0.9;
  }
}

// Render 3D (Three.js) de Cabras a Tope. Un lienzo WebGL propio se coloca
// debajo del lienzo 2D del menú; en el 2D solo se pinta el marcador.
import * as THREE from '/vendor/three.module.js';
import { TAU, INK, clamp, disc, label, roundRect } from '../common.js';
import { DS, HALF, mulberry32 } from './track.js';
import { FLIP_T } from './game.js';
import { Part, buildGoat, buildHat, disposeGoat, glow, shared, toon } from './models.js';
import { GOATS, HATS, RIDERS } from './looks.js';

const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const CLOUD_Y = -42;

// ----------------------------------------------------------------- materiales
const outlineMat = new THREE.MeshBasicMaterial({ color: '#1a0b2e', side: THREE.BackSide });

function mesh(geo, mat, parent, x = 0, y = 0, z = 0, outline = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (outline) {
    const o = new THREE.Mesh(geo, outlineMat);
    o.scale.setScalar(1 + outline);
    m.add(o);
  }
  parent?.add(m);
  return m;
}

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const NOISE = `
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; } return v; }
vec3 hue(float h){ return clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0); }
`;

const Y = new THREE.Vector3(0, 1, 0);
const ROPE = 30; // tramos de cuerda
const PICK_S = 50; // sitio de la pista donde posan al elegir

export class Renderer {
  constructor(game, stage) {
    this.game = game;
    this.canvas = document.createElement('canvas');
    this.canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;display:block';
    this.gl = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.gl.autoClear = false;
    this.gl.setScissorTest(true);
    stage.before(this.canvas); // justo debajo del lienzo 2D
    this.quality = Math.min(window.devicePixelRatio || 1, 1.5);
    this.slow = 0;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog('#ff8fb0', 130, 620);
    this.scene.add(new THREE.HemisphereLight('#ffe6ff', '#8a4bd8', 1.75));
    const sun = new THREE.DirectionalLight('#fff2cc', 2.7);
    sun.position.set(0.5, 1, -0.35);
    this.scene.add(sun);
    this.time = { value: 0 };
    this.party = { value: 0 }; // 0..1: el cielo se vuelve loco con el turbo
    this.rng = mulberry32(game.track.seed + 7);
    this.dummy = new THREE.Object3D();
    this.color = new THREE.Color();
    this.buildSky();
    this.buildTrack();
    this.buildWorld();
    this.buildVerges();
    this.buildObstacles();
    this.buildRacers();
    this.buildParticles();
    this.cams = new Map();
  }

  dispose() {
    this.scene.traverse((o) => {
      o.geometry?.dispose?.();
      for (const m of [o.material].flat()) {
        if (!m || m === outlineMat || shared.has(m)) continue;
        m.map?.dispose?.();
        m.dispose?.();
      }
    });
    this.gl.dispose();
    this.gl.forceContextLoss();
    this.canvas.remove();
  }

  // ------------------------------------------------------------------- mundo
  buildSky() {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      uniforms: { uTime: this.time, uParty: this.party },
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0); }',
      fragmentShader: `varying vec3 vD; uniform float uTime; uniform float uParty; ${NOISE}
        void main(){
          vec3 d = normalize(vD);
          float h = d.y;
          vec3 c = mix(vec3(1.0, 0.80, 0.42), vec3(1.0, 0.36, 0.48), smoothstep(-0.05, 0.16, h));
          c = mix(c, vec3(0.55, 0.14, 0.72), smoothstep(0.1, 0.42, h));
          c = mix(c, vec3(0.10, 0.05, 0.32), smoothstep(0.36, 0.95, h));
          float an = atan(d.x, d.z);
          // Sol enorme con rayos que giran.
          vec3 s = normalize(vec3(0.25, 0.17, 1.0));
          float sd = acos(clamp(dot(d, s), -1.0, 1.0));
          float ra = atan(dot(d, vec3(0.97, 0.0, -0.24)), d.y - s.y);
          float rays = smoothstep(0.0, 0.25, sin(ra * 12.0 + uTime * 0.35));
          c += vec3(1.0, 0.65, 0.25) * rays * 0.22 * smoothstep(1.3, 0.2, sd);
          vec3 disk = mix(vec3(1.0, 0.95, 0.55), vec3(1.0, 0.35, 0.45), smoothstep(0.19, -0.02, d.y - s.y + 0.09));
          float band = step(0.0, sin((d.y - s.y) * 95.0 + 1.0) + 0.55 + (d.y - s.y) * 9.0);
          c = mix(c, disk, smoothstep(0.225, 0.215, sd) * band);
          // Auroras.
          float w = fbm(vec2(an * 2.2 + uTime * 0.04, h * 3.0 - uTime * 0.05));
          float au = smoothstep(0.52, 0.8, fbm(vec2(an * 3.0 + w * 2.2, h * 1.5 + uTime * 0.03))) * smoothstep(0.12, 0.45, h);
          c += hue(fract(an * 0.25 + h + uTime * 0.05)) * au * 0.55;
          // Estrellas.
          vec2 g = vec2(an * 60.0, h * 70.0);
          float st = step(0.985, hash(floor(g))) * smoothstep(0.42, 0.1, length(fract(g) - 0.5));
          c += st * smoothstep(0.3, 0.6, h) * (0.6 + 0.4 * sin(uTime * 4.0 + hash(floor(g)) * 40.0));
          // Turbo: remolino psicodélico.
          vec3 trip = hue(fract(an * 0.48 + h * 1.6 - uTime * 0.9 + w * 0.6));
          c = mix(c, trip, uParty * 0.42 * smoothstep(-0.1, 0.35, h));
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(10, 40, 24), mat);
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);

    // Mar de nubes.
    const sea = new THREE.Mesh(
      new THREE.PlaneGeometry(9000, 9000),
      new THREE.ShaderMaterial({
        uniforms: { uTime: this.time },
        vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: `varying vec3 vW; uniform float uTime; ${NOISE}
          void main(){
            vec2 p = vW.xz * 0.012;
            float n = fbm(p + uTime * 0.03 + fbm(p * 1.7 - uTime * 0.02) * 1.4);
            vec3 c = mix(vec3(0.62, 0.32, 0.78), vec3(1.0, 0.90, 0.88), smoothstep(0.28, 0.68, n));
            c = mix(c, vec3(1.0, 0.72, 0.5), smoothstep(0.6, 0.85, n) * 0.6);
            float d = length(vW - cameraPosition);
            c = mix(c, vec3(1.0, 0.70, 0.46), smoothstep(250.0, 2200.0, d));
            gl_FragColor = vec4(c, 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    );
    sea.rotation.x = -Math.PI / 2;
    sea.position.y = CLOUD_Y;
    this.scene.add(sea);
  }

  buildTrack() {
    const { track } = this.game;
    const tex = canvasTexture(1024, 1024, (g, w, h) => {
      const rnd = mulberry32(track.seed + 3);
      const base = g.createLinearGradient(0, 0, w, 0);
      [[0, '#8f3330'], [0.16, '#c2553a'], [0.36, '#dd7a4c'], [0.5, '#cf6643'], [0.64, '#dd7a4c'], [0.84, '#c2553a'], [1, '#8f3330']].forEach(([k, c]) => base.addColorStop(k, c));
      g.fillStyle = base;
      g.fillRect(0, 0, w, h);
      // Empedrado irregular (se repite sin costura en vertical).
      for (let y = 0; y < 20; y++) {
        for (let x = 0; x < 13; x++) {
          const cw = w / 13;
          const ch = h / 20;
          const px = (x + (y % 2) * 0.5) * cw + rnd() * 10 - 5;
          g.fillStyle = `rgba(${rnd() < 0.5 ? '255,205,150' : '95,22,42'},${0.05 + rnd() * 0.15})`;
          roundRect(g, px, y * ch + 4, cw - 8 - rnd() * 14, ch - 8, 12);
          g.fill();
          g.strokeStyle = 'rgba(80,18,40,0.28)';
          g.lineWidth = 3;
          g.stroke();
        }
      }
      for (let i = 0; i < 260; i++) disc(g, rnd() * w, 8 + rnd() * (h - 16), 2 + rnd() * 5, ['#f3b27a', '#7d2a2e', '#ffd9a0'][i % 3]);
      // Picón y hierba comiéndose las orillas.
      for (let i = 0; i < 420; i++) {
        const d = 46 + rnd() ** 2 * 100;
        disc(g, i % 2 ? d : w - d, 10 + rnd() * (h - 20), 4 + rnd() * 9, ['#3c2440', '#54305a', '#58b64e', '#8ddc5a'][Math.floor(rnd() * 4)]);
      }
      g.fillStyle = 'rgba(255,228,165,0.8)'; // galones que marcan la dirección
      for (const y of [0, h / 2]) {
        g.beginPath();
        [[392, 340], [512, 200], [632, 340], [632, 400], [512, 260], [392, 400]].forEach(([a, b], k) => (k ? g.lineTo(a, y + b) : g.moveTo(a, y + b)));
        g.fill();
      }
      for (let k = 0; k < 8; k++) {
        g.fillStyle = k % 2 ? '#fff5dc' : '#7b2ff7';
        g.fillRect(0, k * 128, 44, 128);
        g.fillRect(w - 44, k * 128, 44, 128);
      }
    });
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    const top = new THREE.MeshLambertMaterial({ map: tex, emissive: '#5a1a3a', emissiveIntensity: 0.35 });
    const under = toon('#4a2166', { side: THREE.DoubleSide });
    const rail = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { uTime: this.time },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 vUv; uniform float uTime; ${NOISE}
        void main(){ vec3 c = hue(fract(vUv.y * 0.012 - uTime * 0.35)); c = mix(c, vec3(1.0), 0.25 + 0.35 * step(0.8, fract(vUv.y * 0.12 - uTime * 2.0)));
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    // Tiras: [x0, y0, x1, y1, material]
    const H = HALF + 0.3;
    const strips = [
      [-H, 0, H, 0, top],
      [-H, 0.05, -H, 0.75, rail],
      [H, 0.75, H, 0.05, rail],
      [-H, 0, -HALF * 0.35, -2.4, under],
      [HALF * 0.35, -2.4, H, 0, under],
      [-HALF * 0.35, -2.4, HALF * 0.35, -2.4, under],
    ];
    const n = track.samples.length;
    const CH = 40;
    for (let c = 0; c < n - 1; c += CH) {
      for (const [x0, y0, x1, y1, mat] of strips) {
        const pos = [];
        const uv = [];
        const idx = [];
        const end = Math.min(n - 1, c + CH);
        for (let i = c; i <= end; i++) {
          const f = track.samples[i];
          for (const [x, y, u] of [[x0, y0, 0], [x1, y1, 1]]) {
            for (let k = 0; k < 3; k++) pos.push(f.p[k] + f.R[k] * x + f.U[k] * y);
            uv.push(u, mat === top ? -f.s / 16 : f.s);
          }
          if (i < end && !track.gapAt(f.s + DS / 2)) {
            const a = (i - c) * 2;
            idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
          }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        this.scene.add(new THREE.Mesh(geo, mat));
      }
    }
    top.side = THREE.DoubleSide;
  }

  /** Coloca un objeto en la pista mirando hacia delante. */
  place(obj, s, x, y) {
    const f = this.game.track.frame(s);
    const m = this.m4 || (this.m4 = new THREE.Matrix4());
    m.makeBasis(V(f.R).negate(), V(f.U), V(f.T));
    obj.quaternion.setFromRotationMatrix(m);
    obj.position.set(...[0, 1, 2].map((k) => f.p[k] + f.R[k] * x + f.U[k] * y));
  }

  buildWorld() {
    const { track } = this.game;
    const r = (a, b) => a + this.rng() * (b - a);
    const box = new THREE.Box3().setFromPoints(track.samples.map((q) => V(q.p)));
    const mid = box.getCenter(new THREE.Vector3());
    // El Teide y sus primos, asomando entre las nubes.
    const volcano = (x, z, rad, h, snow) => {
      const geo = new THREE.CylinderGeometry(rad * 0.1, rad, h, 48, 14, true);
      const p = geo.attributes.position;
      const col = [];
      const c = new THREE.Color();
      for (let i = 0; i < p.count; i++) {
        const a = Math.atan2(p.getZ(i), p.getX(i));
        const t = p.getY(i) / h + 0.5;
        const k = 1 + (Math.sin(a * 9) * 0.07 + Math.sin(a * 23 + t * 9) * 0.035) * (1 - t * 0.5) - Math.sin(t * Math.PI) * 0.22;
        p.setX(i, p.getX(i) * k);
        p.setZ(i, p.getZ(i) * k);
        const line = 0.74 + Math.sin(a * 11) * 0.07;
        c.set(snow && t > line ? '#fff4ff' : t > 0.45 ? '#7a3f8f' : '#a0508c');
        if (!snow && t > 0.55 && Math.sin(a * 7 + t * 3) > 0.86) c.set('#ff9a3d');
        col.push(c.r, c.g, c.b);
      }
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, fog: false, emissive: '#5a1f6a', emissiveIntensity: 0.4 }));
      m.position.set(x, CLOUD_Y + h * 0.42, z);
      this.scene.add(m);
      if (!snow) mesh(new THREE.SphereGeometry(rad * 0.13, 16, 10), glow('#ff7a1a'), this.scene, x, CLOUD_Y + h * 0.9, z);
    };
    volcano(box.max.x + 750, mid.z + 500, 620, 560, true);
    volcano(box.min.x - 620, mid.z - 100, 380, 300, false);
    volcano(mid.x + 200, box.max.z + 900, 460, 360, false);

    // Nubes con volumen alrededor del camino.
    const puff = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), toon('#ffeaf4', { emissive: '#ff9ac0', emissiveIntensity: 0.25 }), 260);
    for (let i = 0; i < puff.count; i++) {
      const q = track.samples[Math.floor(this.rng() * track.samples.length)].p;
      const k = r(8, 26);
      this.dummy.position.set(q[0] + r(-170, 170), CLOUD_Y + r(-4, 3), q[2] + r(-170, 170));
      this.dummy.scale.set(k * 1.6, k * 0.62, k * 1.3);
      this.dummy.rotation.set(0, r(0, 6), 0);
      this.dummy.updateMatrix();
      puff.setMatrixAt(i, this.dummy.matrix);
    }
    this.scene.add(puff);

    // Islotes flotantes con palmeras, cardones o casita.
    this.floaters = [];
    const clear = (p, d) => track.samples.every((q, i) => i % 3 || Math.hypot(q.p[0] - p.x, q.p[1] - p.y, q.p[2] - p.z) > d);
    const rock = toon('#8f4fb0');
    const grass = toon('#4fe08a');
    const trunk = toon('#b8733f');
    const leaf = toon('#1fc46b', { side: THREE.DoubleSide });
    for (let k = 0, made = 0; k < 160 && made < 30; k++) {
      const f = track.frame(r(60, track.total - 60));
      const side = this.rng() < 0.5 ? -1 : 1;
      const p = V(f.p).addScaledVector(V(f.R).setY(0).normalize(), side * r(26, 75));
      p.y += r(-14, 22);
      if (!clear(p, 23)) continue;
      made++;
      const g = new THREE.Group();
      g.position.copy(p);
      const R = r(4, 8);
      mesh(new THREE.ConeGeometry(R, R * 1.7, 9), rock, g, 0, -R * 0.85, 0).rotation.x = Math.PI;
      mesh(new THREE.CylinderGeometry(R * 1.04, R, 0.9, 9), grass, g, 0, 0.2, 0);
      const what = made % 3;
      if (what === 0) {
        const t = mesh(new THREE.CylinderGeometry(0.3, 0.5, 8, 8), trunk, g, 0, 4.4, 0);
        t.rotation.z = 0.12;
        for (let q = 0; q < 9; q++) {
          const l = mesh(new THREE.SphereGeometry(1, 8, 5), leaf, g, 0, 0, 0);
          const a = (q / 9) * TAU;
          l.scale.set(2.6, 0.12, 0.55);
          l.position.set(-0.5 + Math.cos(a) * 2.2, 8.1 - (q % 2) * 0.5, Math.sin(a) * 2.2);
          l.rotation.set(0, -a, -0.4);
        }
        mesh(new THREE.SphereGeometry(0.75, 10, 8), toon('#ff9a3d'), g, -0.5, 7.8, 0);
      } else if (what === 1) {
        for (let q = 0; q < 8; q++) this.cardon(g, Math.cos(q * 2.4) * R * 0.45, 0.5, Math.sin(q * 2.4) * R * 0.45, r(2.5, 5.5), ['#2ee6a6', '#ff6bd6', '#5ff5ff'][made % 3]);
      } else {
        mesh(new THREE.BoxGeometry(4.2, 3.2, 3.6), toon(['#fff6e0', '#ffd166', '#ff8fa3', '#9be3ff'][made % 4]), g, 0, 2.2, 0);
        const roof = mesh(new THREE.ConeGeometry(3.6, 1.8, 4), toon('#e2543d'), g, 0, 4.7, 0);
        roof.rotation.y = Math.PI / 4;
        for (const sx of [-1, 1]) {
          mesh(new THREE.BoxGeometry(0.8, 1.1, 3.7), toon('#2e7d32'), g, sx * 1.2, 2.5, 0);
        }
      }
      this.scene.add(g);
      this.floaters.push({ g, y: p.y, ph: r(0, 6), spin: 0 });
    }
    // Cabras gigantes de colores dando volteretas por el cielo.
    ['rosa', 'azul', 'oro', 'verde'].forEach((id, i) => {
      for (let k = 0; k < 40; k++) {
        const f = track.frame(track.total * (0.14 + i * 0.22) + k * 6);
        const p = V(f.p).addScaledVector(V(f.R).setY(0).normalize(), (i % 2 ? -1 : 1) * 62);
        p.y += 24;
        if (!clear(p, 40)) continue;
        const { root } = buildGoat({ coat: GOATS.find((q) => q.id === id), rider: RIDERS[(i + 1) % RIDERS.length].id, hat: HATS[1 + i].id, color: '#ffffff', hats: HATS });
        root.scale.setScalar(8);
        root.position.copy(p);
        this.scene.add(root);
        for (const f2 of this.floaters) if (!f2.spin && f2.g.position.distanceTo(p) < 38) f2.g.visible = false; // que no atraviese un islote
        this.floaters.push({ g: root, y: p.y, ph: i * 2, spin: 0.7 });
        break;
      }
    });

    // Arcos de neón, salida y meta.
    const arcGeo = new THREE.TorusGeometry(10.2, 0.32, 8, 36, Math.PI);
    this.arcs = [];
    for (let s = 60, i = 0; s < track.finish; s += 105, i++) {
      if (track.gapAt(s)) continue;
      const a = mesh(arcGeo, glow('#fff'), this.scene);
      this.place(a, s, 0, -0.4);
      this.arcs.push({ m: a, i });
    }
    const sign = (s, text, bg) => {
      const g = new THREE.Group();
      for (const sx of [-1, 1]) mesh(new THREE.CylinderGeometry(0.35, 0.45, 9, 10), toon('#8a5a2b'), g, sx * 9.2, 4.5, 0, 0.08);
      const t = canvasTexture(1024, 160, (c, w, h) => {
        c.fillStyle = bg;
        c.fillRect(0, 0, w, h);
        for (let k = 0; k < 32; k++) {
          c.fillStyle = k % 2 ? '#fff' : INK;
          c.fillRect(k * 32, 0, 32, 18);
          c.fillRect(k * 32, h - 18, 32, 18);
        }
        c.textAlign = 'center';
        label(c, text, w / 2, h * 0.72, 96, '#fff');
      });
      const b = mesh(new THREE.PlaneGeometry(18.4, 2.9), new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide }), g, 0, 8, 0);
      b.rotation.y = Math.PI; // se lee llegando
      this.place(g, s, 0, 0);
      this.scene.add(g);
    };
    sign(24, '🐐 CABRAS A TOPE 🤠', '#ff4757');
    sign(track.finish, '🏁 META 🏁', '#7b2ff7');
  }

  /** Riscos con hierba, tajinastes, tabaibas y flores a los lados del camino. */
  buildVerges() {
    const { track } = this.game;
    const r = (a, b) => a + this.rng() * (b - a);
    const clump = (kind) => {
      const p = new Part();
      const rk = ['#7a4596', '#8f55a8', '#683a86'];
      for (let i = 0; i < 5; i++) p.add(new THREE.DodecahedronGeometry(1, 0), rk[i % 3], { p: [r(-0.9, 0.7), -1.1 - i * 0.35, r(-1.8, 1.8)], s: [r(0.9, 1.5), r(0.8, 1.6), r(1, 1.7)], r: [r(0, 6), r(0, 6), 0] });
      p.ball([-0.1, -0.35, 0], [1.25, 0.42, 1.9], '#49c06a', [0, 0, 0], 10);
      for (let i = 0; i < 16; i++) p.tuft([r(-0.9, 0.9), -0.1, r(-1.6, 1.6)], [r(-0.4, 0.4), 1, r(-0.4, 0.4)], r(0.35, 0.8), 0.07, i % 2 ? '#8be85e' : '#35a558');
      if (kind === 0) {
        // Tajinaste rojo del Teide.
        for (const [x, z, h] of [[0.1, 0.3, 3.4], [-0.4, -0.9, 2.3]]) {
          for (let k = 0; k < 12; k++) p.tuft([x, 0, z], [Math.cos(k * 2.4), 0.45, Math.sin(k * 2.4)], 0.75, 0.07, '#7fae8e');
          p.add(new THREE.ConeGeometry(0.2, h, 7), '#a8183f', { p: [x, h / 2, z] });
          // Florecillas en espiral, cada vez más pequeñas.
          for (let k = 0; k < 46; k++) {
            const u = k / 46;
            const a = k * 2.4;
            const w = 0.3 * (1 - u * 0.85);
            p.tuft([x + Math.cos(a) * w * 0.6, 0.25 + u * (h - 0.3), z + Math.sin(a) * w * 0.6], [Math.cos(a), 0.5, Math.sin(a)], 0.3 * (1 - u * 0.6), 0.1 * (1 - u * 0.5), ['#ff3d5e', '#e0245a', '#ff7a8f'][k % 3]);
          }
        }
      } else if (kind === 1) {
        for (let k = 0; k < 9; k++) {
          const a = k * 2.4;
          const e = [Math.cos(a) * 0.75, 0.9 + (k % 3) * 0.25, Math.sin(a) * 0.95];
          p.limb([0, -0.1, 0], e, 0.09, 0.06, '#b58a68', 6);
          for (let q = 0; q < 6; q++) p.tuft(e, [Math.cos(q * 1.05), 0.6, Math.sin(q * 1.05)], 0.42, 0.07, q % 2 ? '#a5ea6a' : '#5fcb62');
        }
      } else {
        for (let k = 0; k < 14; k++) {
          const e = [r(-0.9, 0.9), r(0.4, 1), r(-1.6, 1.6)];
          p.limb([e[0], -0.1, e[2]], e, 0.025, 0.02, '#35a558', 5);
          p.ball(e, [0.17, 0.09, 0.17], ['#ffe14a', '#ff8ad0', '#ffffff'][k % 3], [0, 0, 0], 7);
          p.ball([e[0], e[1] + 0.07, e[2]], 0.07, '#ff9a2e', [0, 0, 0], 6);
        }
      }
      return p.finish(null, [0, 0, 0], null);
    };
    // Por trozos de pista, para no dibujar lo que queda lejos o detrás.
    const spots = [];
    for (let s = 6; s < track.total - 10; s += r(5, 9)) {
      if (track.gaps.some((g) => s > g.from - 3 && s < g.to + 3)) continue;
      const inLoop = track.zones.some((z) => s > z.from + 15 && s < z.to - 10);
      for (const side of [-1, 1]) if (this.rng() < (inLoop ? 0.35 : 0.8)) spots.push({ s, side, kind: inLoop ? 2 : Math.floor(this.rng() * 3), k: r(0.75, 1.25) });
    }
    const protos = [0, 1, 2].map(clump);
    const CH = 160;
    for (let from = 0; from < track.total; from += CH) {
      protos.forEach((proto, kind) => {
        const here = spots.filter((q) => q.kind === kind && q.s >= from && q.s < from + CH);
        if (!here.length) return;
        const im = new THREE.InstancedMesh(proto.geometry, proto.material, here.length);
        here.forEach((q, i) => {
          this.place(this.dummy, q.s, q.side * (HALF + 1.55), -0.25);
          this.dummy.rotateY(q.side > 0 ? 0 : Math.PI);
          this.dummy.scale.setScalar(q.k);
          this.dummy.updateMatrix();
          im.setMatrixAt(i, this.dummy.matrix);
        });
        im.computeBoundingSphere();
        this.scene.add(im);
      });
    }
    this.dummy.rotation.set(0, 0, 0);
  }

  cardon(parent, x, y, z, h, color) {
    const m = mesh(new THREE.CapsuleGeometry(0.34, h, 4, 7), toon(color, { emissive: color, emissiveIntensity: 0.2 }), parent, x, y + h / 2, z);
    return m;
  }

  buildObstacles() {
    const wood = toon('#ffb35c');
    const post = toon('#a0522d');
    const red = toon('#ff4757');
    const stone = toon('#8a6bb5', { flatShading: undefined });
    const bushM = toon('#e0a83a');
    const gold = toon('#ffd23f', { emissive: '#ffb300', emissiveIntensity: 0.55 });
    const arrow = canvasTexture(128, 256, (g, w, h) => {
      g.fillStyle = '#12d6ff';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#fff';
      for (const y of [20, 105, 190]) {
        g.beginPath();
        g.moveTo(12, y + 50);
        g.lineTo(64, y);
        g.lineTo(116, y + 50);
        g.lineTo(116, y + 28 + 44);
        g.lineTo(64, y + 24);
        g.lineTo(12, y + 72);
        g.fill();
      }
    });
    arrow.wrapT = THREE.RepeatWrapping;
    this.arrow = arrow;
    const arrowM = new THREE.MeshBasicMaterial({ map: arrow, side: THREE.DoubleSide });
    this.obs = this.game.track.obstacles.map((o) => {
      const g = new THREE.Group();
      if (o.kind === 'fence') {
        const n = Math.max(2, Math.round(o.hw / 1.6));
        for (let i = 0; i <= n; i++) mesh(new THREE.CylinderGeometry(0.14, 0.17, 1.35, 7), post, g, -o.hw + 0.3 + (i / n) * (o.hw * 2 - 0.6), 0.65, 0);
        for (const y of [0.55, 1.05]) mesh(new THREE.BoxGeometry(o.hw * 2, 0.24, 0.16), y > 1 ? red : wood, g, 0, y, 0, 0.03);
      } else if (o.kind === 'cactus') {
        const c = ['#2ee6a6', '#7dff8a', '#ff6bd6'][Math.floor(o.phase) % 3];
        this.cardon(g, 0, 0, 0, 3.6, c);
        this.cardon(g, 0.55, 0, 0.2, 2.5, c);
        this.cardon(g, -0.5, 0, 0.3, 2, c);
        this.cardon(g, 0.1, 0, -0.55, 2.9, c);
        for (const [x, y, z] of [[0, 4, 0], [0.55, 2.9, 0.2], [-0.5, 2.4, 0.3]]) mesh(new THREE.IcosahedronGeometry(0.2, 0), glow('#ff3b8d'), g, x, y, z);
      } else if (o.kind === 'rock') {
        const m = mesh(new THREE.DodecahedronGeometry(1.35, 0), stone, g, 0, 0.75, 0, 0.05);
        m.rotation.set(o.phase, o.phase * 2, 0);
      } else if (o.kind === 'bush') {
        const m = mesh(new THREE.IcosahedronGeometry(0.9, 1), bushM, g, 0, 0.85, 0);
        mesh(new THREE.IcosahedronGeometry(1.02, 1), new THREE.MeshBasicMaterial({ color: '#8a5a1a', wireframe: true }), m);
        g.userData.ball = m;
      } else if (o.kind === 'ramp') {
        const w = o.hw * 2;
        const geo = new THREE.BufferGeometry();
        const A = [-w / 2, 0.02, -2.4];
        const B = [w / 2, 0.02, -2.4];
        const C = [w / 2, 1.6, 2.2];
        const D = [-w / 2, 1.6, 2.2];
        const E = [w / 2, 0.02, 2.2];
        const F = [-w / 2, 0.02, 2.2];
        geo.setAttribute('position', new THREE.Float32BufferAttribute([...A, ...D, ...C, ...A, ...C, ...B, ...B, ...C, ...E, ...A, ...F, ...D, ...F, ...E, ...C, ...F, ...C, ...D], 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0, ...Array(24).fill(0)], 2));
        geo.computeVertexNormals();
        g.add(new THREE.Mesh(geo, arrowM));
      } else if (o.kind === 'boost') {
        const m = mesh(new THREE.PlaneGeometry(o.hw * 2, 6), arrowM, g, 0, 0.07, 0);
        m.rotation.x = -Math.PI / 2;
        m.rotation.z = Math.PI;
      } else {
        const b = mesh(new THREE.SphereGeometry(1, 14, 8), gold, g);
        b.scale.set(0.75, 0.09, 0.62);
        mesh(new THREE.CylinderGeometry(0.27, 0.36, 0.45, 12), gold, g, 0, 0.23, 0);
        mesh(new THREE.CylinderGeometry(0.37, 0.375, 0.1, 12), red, g, 0, 0.09, 0);
        g.userData.hat = true;
      }
      const holder = new THREE.Group();
      holder.add(g);
      this.place(holder, o.s, o.x, o.kind === 'hat' ? (o.y ?? 1.2) : 0);
      this.scene.add(holder);
      return { o, holder, g };
    });
  }

  buildRacers() {
    this.goats = this.game.racers.map((r) => {
      const sh = new THREE.Group();
      const flat = (geo, color, opacity, y) => {
        const q = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
        q.rotation.x = -Math.PI / 2;
        q.position.y = y;
        sh.add(q);
        return q;
      };
      flat(new THREE.CircleGeometry(1, 24), '#2a0a3a', 0.3, 0).scale.set(0.95, 1.5, 1);
      flat(new THREE.CircleGeometry(1, 24), '#2a0a3a', 0.35, 0.01).scale.set(0.6, 1.1, 1);
      flat(new THREE.RingGeometry(0.93, 1.04, 36), r.color, 0.95, 0.02).scale.set(1.15, 1.75, 1); // de quién es cada cabra
      this.scene.add(sh);
      const rope = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.055, 0.055, 1, 6), glow('#ffe2a0'), ROPE);
      rope.frustumCulled = false;
      this.scene.add(rope);
      const noose = mesh(new THREE.TorusGeometry(1.1, 0.07, 6, 32), glow('#fff3c4'), this.scene);
      const m = { r, shadow: sh, rope, noose, rear: 0, yaw: 0, up: 0, lean: 0 };
      this.dress(m);
      return m;
    });
  }

  /** Viste a la cabra con lo elegido; solo rehace lo que ha cambiado. */
  dress(m) {
    const { r } = m;
    const { time, phase } = this.game;
    const hats = HATS.length - 1;
    // «Al azar»: mientras se elige, los sombreros van pasando.
    const hat = r.hatId || HATS[r.look.hat || 1 + (Math.floor(time * 2.5) + r.slot * 3) % hats].id;
    const key = `${r.look.rider}|${r.look.goat}`;
    if (m.key !== key) {
      if (m.root) disposeGoat(m);
      Object.assign(m, buildGoat({ coat: GOATS[r.look.goat], rider: RIDERS[r.look.rider].id, hat, color: r.color, hats: HATS }), { key, hatKey: hat, pop: phase === 'pick' ? 1 : 0 });
      this.scene.add(m.root);
    } else if (m.hatKey !== hat) {
      m.hatKey = hat;
      const old = m.hat.children[0];
      old.traverse((o) => o.geometry?.dispose());
      m.hat.remove(old);
      m.hat.add(buildHat(hat, r.color, HATS));
    }
  }

  buildParticles() {
    this.dust = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.62, 1), new THREE.MeshBasicMaterial({ fog: false }), 700);
    this.dust.setColorAt(0, this.color.set('#fff'));
    this.dust.frustumCulled = false;
    this.scene.add(this.dust);
  }

  // ------------------------------------------------------------- por fotograma
  poseGoat(m, t) {
    const { r } = m;
    this.dress(m);
    this.place(m.root, r.s, r.x, r.y);
    this.place(m.shadow, r.s, r.x, 0.06);
    m.shadow.visible = r.fallT <= 0;
    m.shadow.scale.setScalar(clamp(1 - r.y * 0.08, 0.35, 1));
    m.root.scale.setScalar(1);
    const st = r.stunT > 0 ? 0 : r.steer;
    m.lean += (st - m.lean) * 0.18;
    m.spin.position.y = 1.36;
    m.spin.rotation.set(0, -m.lean * 0.35, m.lean * 0.22);
    m.goat.rotation.set(0, 0, 0);
    const run = Math.min(1, Math.abs(r.v) / 25);
    const ph = r.gallop;
    let spread = 0;
    let hands = 0;
    let up = 0;
    // Con turbo (y al dar la salida) corre a dos patas.
    const racing = this.game.phase === 'race' || this.game.phase === 'countdown';
    const wantRear = !r.air && r.stunT <= 0 && r.dragged <= 0 && r.fallT <= 0 && racing && (r.boostT > 0 || (this.game.raceT > 0 && this.game.raceT < 0.9));
    m.rear += ((wantRear ? 1 : 0) - m.rear) * (wantRear ? 0.22 : 0.16);
    if (r.trick) {
      const u = clamp(r.trick.t / FLIP_T, 0, 1);
      const e = u * u * (3 - 2 * u);
      hands = 1;
      if (r.trick.kind === 'backflip') m.spin.rotation.x = -e * TAU;
      else if (r.trick.kind === 'kickflip') {
        // La cabra gira como un monopatín; el jinete salta por encima.
        m.goat.rotation.z = e * TAU * r.trick.dir;
        up = Math.sin(u * Math.PI) * 1.5;
      } else {
        // 360 con las cuatro patas abiertas y el jinete en el aire.
        spread = Math.min(1, r.trick.t / 0.1) * (r.trick.hold ? 1 : clamp((1 - u) * 6, 0, 1));
        m.yaw = (r.trick.hold ? r.trick.t / 0.5 : e) * TAU * r.trick.dir;
        up = (r.trick.hold ? Math.min(1, r.trick.t / 0.2) : Math.sin(u * Math.PI)) * 1.35;
      }
    }
    if (r.trick?.kind !== 'patas') {
      m.yaw %= TAU;
      if (Math.abs(m.yaw) > Math.PI) m.yaw -= Math.sign(m.yaw) * TAU;
      m.yaw *= 0.6;
    }
    m.goat.rotation.y = m.yaw;
    m.up += (up - m.up) * 0.45;
    m.rider.position.y = 0.47 + m.up;
    m.rider.rotation.set(m.rear * 0.45, 0, 0);
    if (r.stunT > 0) {
      m.spin.rotation.y += (1.12 - r.stunT) * 12;
      m.spin.rotation.z += Math.sin(r.stunT * 22) * 0.5;
    }
    if (r.fallT > 0) m.spin.rotation.x = -r.fallT * 9;
    if (r.dragged > 0) m.spin.rotation.x = -0.5 + Math.sin(t * 40) * 0.08;
    if (!r.air && r.stunT <= 0) {
      m.spin.position.y += Math.abs(Math.sin(ph)) * 0.2 * run * (1 - m.rear * 0.5) + m.rear * 0.36;
      m.spin.rotation.x += Math.sin(ph * 2) * 0.09 * run * (1 - m.rear) - m.rear * 0.85;
    }
    for (const l of m.legs) {
      const front = l.sz > 0;
      const c = ph * 2 + (front ? 0 : 2.4) + l.sx * 0.35;
      let hip = r.air ? (front ? -1.05 : 0.95) : Math.sin(c) * 0.8 * run;
      let knee = r.air ? (front ? 1.3 : 0.35) : Math.max(0, Math.cos(c)) * 1.15 * run;
      if (front) {
        hip += (-0.75 + Math.sin(t * 17 + l.sx) * 0.45 - hip) * m.rear;
        knee += (1.25 + Math.cos(t * 17 + l.sx) * 0.4 - knee) * m.rear;
      } else hip = hip * (1 - m.rear * 0.35) + m.rear * 0.8;
      l.hip.rotation.set(hip * (1 - spread), 0, l.sx * spread * 1.4);
      l.knee.rotation.x = knee * (1 - spread);
    }
    m.head.rotation.set(Math.sin(ph * 2) * 0.12 * run + m.rear * 0.55, -m.lean * 0.4, r.stunT > 0 ? Math.sin(t * 30) * 0.4 : 0);
    this.chew(m, t);
    m.hat.position.y = m.hat.userData.y + (r.air ? clamp(-r.vy * 0.025, 0, 0.35) : 0) + (r.stunT > 0 ? r.stunT * 0.8 : 0);
    const busy = r.lasso || r.lassoCd > 0;
    for (const sx of [-1, 1]) {
      const air = clamp(m.up / 1.2, 0, 1);
      m.riderLegs[sx].rotation.set(-0.35 - air * 0.3, 0, sx * (0.62 + spread * 0.7 + air * 0.25));
      m.arms[sx].rotation.set(-0.95 * (1 - hands), 0, sx * (0.25 + hands * 2.3));
    }
    m.arms[-1].rotation.set(0, 0, -2.7 + Math.sin(t * 16) * 0.2); // la del lazo, siempre arriba
    m.loop.visible = (!busy || r.shieldT > 0) && r.stunT <= 0;
    m.loop.scale.setScalar(r.shieldT > 0 ? 2.6 : 1);
    m.loop.rotation.set(Math.PI / 2 + Math.sin(t * 13) * 0.3, Math.cos(t * 13) * 0.3, 0);
    m.root.visible = !(r.invulnT > 0 && r.stunT <= 0 && Math.sin(t * 38) > 0.45);
    this.poseRope(m, t);
  }

  /** Mastica el hinojo: mandíbula en círculos, como todas las cabras. */
  chew(m, t) {
    const c = t * 9 + m.r.slot * 2;
    m.jaw.rotation.set(0.1 + Math.max(0, Math.sin(c)) * 0.22, Math.cos(c) * 0.16, 0);
    m.fennel.rotation.set(Math.sin(c * 0.5) * 0.25, 0, Math.sin(c) * 0.16);
    m.tail.rotation.z = Math.sin(t * 14) * 0.5;
  }

  poseRope(m, t) {
    const { r } = m;
    const { track } = this.game;
    const l = r.lasso;
    m.noose.visible = m.rope.visible = !!l;
    if (!l) return;
    const from = V(track.at(r.s, r.x - 0.6, r.y + 3.2));
    const to = V(l.pull ? track.at(l.target.s, l.target.x, l.target.y + 1.7) : track.at(l.s, l.x, 1.7));
    const up = V(track.frame(r.s).U);
    const at = (k) => from.clone().lerp(to, k).addScaledVector(up, Math.sin(k * Math.PI) * (l.pull ? 0.15 : 1.1) + (l.pull ? 0 : Math.sin(k * 20 - t * 30) * 0.22 * k));
    let a = at(0);
    for (let i = 0; i < ROPE; i++) {
      const b = at((i + 1) / ROPE);
      const d = b.clone().sub(a);
      const len = d.length() || 0.001;
      this.dummy.position.copy(a).addScaledVector(d, 0.5);
      this.dummy.quaternion.setFromUnitVectors(Y, d.divideScalar(len));
      this.dummy.scale.set(1, len * 1.05, 1);
      this.dummy.updateMatrix();
      m.rope.setMatrixAt(i, this.dummy.matrix);
      a = b;
    }
    this.dummy.rotation.set(0, 0, 0);
    m.rope.instanceMatrix.needsUpdate = true;
    m.noose.position.copy(to);
    this.place(this.dummy, l.pull ? l.target.s : l.s, 0, 0);
    m.noose.quaternion.copy(this.dummy.quaternion);
    this.dummy.rotation.set(0, 0, 0);
    m.noose.rotateX(Math.PI / 2 + (l.pull ? 0 : Math.sin(t * 20) * 0.25));
    m.noose.scale.setScalar(l.pull ? 0.8 : 1 + Math.sin(t * 25) * 0.12);
  }

  /** En la pantalla de elegir: posando en una peana giratoria. */
  poseModel(m, t) {
    const { r } = m;
    this.dress(m);
    m.pop = (m.pop || 0) * 0.88;
    this.place(m.root, PICK_S, 0, 0);
    this.place(m.shadow, PICK_S, 0, 0.06);
    m.shadow.scale.setScalar(1);
    m.root.rotateY(Math.PI * 0.8 + Math.sin(t * 0.7 + r.slot) * 0.75);
    m.root.scale.setScalar(1 + m.pop * 0.18);
    m.rear += ((r.ready ? 1 : 0) - m.rear) * 0.12; // ¡listo! se pone de pie
    m.spin.position.y = 1.36 + m.rear * 0.36 + Math.sin(t * 3 + r.slot) * 0.02;
    m.spin.rotation.set(-m.rear * 0.8, 0, 0);
    m.goat.rotation.set(0, 0, 0);
    m.rider.position.y = 0.47;
    m.rider.rotation.set(m.rear * 0.45, 0, 0);
    for (const l of m.legs) {
      const front = l.sz > 0;
      l.hip.rotation.set(front ? m.rear * (-0.75 + Math.sin(t * 9 + l.sx) * 0.4) : m.rear * 0.8, 0, l.sx * 0.05);
      l.knee.rotation.x = front ? m.rear * 1.25 : 0;
    }
    m.head.rotation.set(m.rear * 0.5 + Math.sin(t * 1.7 + r.slot) * 0.06, Math.sin(t * 1.1 + r.slot * 2) * 0.25, 0);
    this.chew(m, t);
    m.hat.position.y = m.hat.userData.y + m.pop * 0.3;
    for (const sx of [-1, 1]) {
      m.riderLegs[sx].rotation.set(-0.35, 0, sx * 0.62);
      m.arms[sx].rotation.set(-0.95 + m.rear * 0.95, 0, sx * (0.25 + m.rear * 2.2));
    }
    m.arms[-1].rotation.set(0, 0, -2.7 + Math.sin(t * 8) * 0.2);
    m.loop.visible = true;
    m.loop.scale.setScalar(1);
    m.loop.rotation.set(Math.PI / 2 + Math.sin(t * 9) * 0.3, Math.cos(t * 9) * 0.3, 0);
    m.noose.visible = m.rope.visible = false;
  }

  updateScene(views) {
    const game = this.game;
    const t = game.time;
    this.time.value = t;
    this.arrow.offset.y = -t * 1.6;
    for (const m of this.goats) game.phase === 'pick' ? this.poseModel(m, t) : this.poseGoat(m, t);
    for (const e of this.obs) {
      e.holder.visible = e.o.alive && views.some((v) => e.o.s > v.r.s - 25 && e.o.s < v.r.s + 330);
      if (!e.holder.visible) continue;
      if (e.o.amp) {
        const x = game.obX(e.o);
        this.place(e.holder, e.o.s, x, 0);
        e.g.userData.ball.rotation.z = x * 1.1;
      }
      if (e.g.userData.hat) {
        e.g.rotation.y = t * 3 + e.o.phase;
        e.g.rotation.z = Math.sin(t * 4 + e.o.phase) * 0.25;
      }
    }
    for (const a of this.arcs) a.m.material.color.setHSL((a.i * 0.13 + t * 0.25) % 1, 1, 0.62);
    for (const f of this.floaters) {
      f.g.position.y = f.y + Math.sin(t * 0.8 + f.ph) * 1.6;
      if (f.spin) {
        f.g.rotation.x = -t * f.spin;
        f.g.rotation.y = f.ph + t * 0.3;
      }
    }
    const ps = game.particles;
    ps.forEach((q, i) => {
      this.dummy.position.set(...game.track.at(q.s, q.x, q.y));
      this.dummy.rotation.set(q.life * 9, q.life * 7, 0);
      this.dummy.scale.setScalar(q.size * clamp((q.life / q.max) * 1.6, 0, 1));
      this.dummy.updateMatrix();
      this.dust.setMatrixAt(i, this.dummy.matrix);
      this.dust.setColorAt(i, this.color.set(q.color));
    });
    this.dust.count = ps.length;
    this.dust.instanceMatrix.needsUpdate = true;
    this.dust.instanceColor.needsUpdate = true;
  }

  camera(v, aspect) {
    const { r } = v;
    const { track, time } = this.game;
    let c = this.cams.get(v.key);
    if (!c) this.cams.set(v.key, (c = { cam: new THREE.PerspectiveCamera(60, 1, 0.3, 4200), kick: 0, x: r.x, y: 0, up: null }));
    c.kick += ((r.boostT > 0 ? 1 : 0) - c.kick) * 0.07;
    c.x += (r.x - c.x) * 0.2;
    c.y += (Math.max(-4, r.y) - c.y) * 0.16;
    const shake = r.shake * 0.5 + c.kick * 0.05;
    const j = () => (Math.random() - 0.5) * shake;
    let pos;
    let look;
    if (v.tv) {
      // Cámara de la tele: por delante del líder, mirando hacia atrás.
      pos = V(track.at(r.s + 11, c.x + Math.sin(time * 0.5) * 5, 3.4 + c.y * 0.5));
      look = V(track.at(r.s - 2, c.x, 1.8 + c.y));
    } else {
      // En el looping el suelo se curva hacia la cámara: se mira más cerca.
      const bend = 1 - V(track.frame(r.s).U).dot(V(track.frame(r.s + 13).U));
      c.bend = (c.bend || 0) + (clamp(bend * 5, 0, 1) - (c.bend || 0)) * 0.12;
      pos = V(track.at(Math.max(0, r.s - 9 + c.kick * 1.4), c.x * 0.86 + j(), 4.7 - c.bend * 1.2 + c.y * 0.55 + j()));
      look = V(track.at(r.s + 13 - c.bend * 10.5, c.x * (0.7 + c.bend * 0.25), 1.5 + c.y * 0.45));
    }
    const up = V(track.frame(r.s).U);
    c.up = c.up ? c.up.lerp(up, 0.2).normalize() : up;
    c.cam.up.copy(c.up);
    c.cam.position.copy(pos);
    c.cam.lookAt(look);
    c.cam.fov = (aspect > 2.4 ? 48 : 60) + c.kick * 19;
    c.cam.aspect = aspect;
    c.cam.updateProjectionMatrix();
    return c;
  }

  render(g, w, h) {
    // Si el ordenador va justo, bajamos resolución antes que fluidez.
    const now = performance.now();
    const ms = now - (this.last || now);
    this.last = now;
    if (ms < 200) this.slow += ((ms > 21 ? 1 : 0) - this.slow) * 0.02;
    if (this.slow > 0.6 && this.quality > 0.6) {
      this.quality *= 0.82;
      this.slow = 0.2;
      this.size = null;
    }
    const size = `${w}x${h}@${this.quality}`;
    if (this.size !== size) {
      this.size = size;
      this.gl.setPixelRatio(this.quality);
      this.gl.setSize(w, h, false);
    }
    if (this.game.phase === 'pick') return this.renderPick(g, w, h);
    for (const m of this.goats) m.shadow.visible = true;
    const humans = this.game.humans();
    const views = (humans.length ? humans : [this.game.racers[0]]).map((r) => ({ r, key: r.id }));
    if (views.length === 3) views.push({ r: this.game.ranking()[0], key: 'tv', tv: true });
    const rects = layout(views.length, w, h);
    this.updateScene(views);
    g.clearRect(0, 0, w, h);
    views.forEach((v, i) => {
      const q = rects[i];
      const c = this.camera(v, q.w / q.h);
      this.party.value = c.kick;
      this.gl.setViewport(q.x, h - q.y - q.h, q.w, q.h);
      this.gl.setScissor(q.x, h - q.y - q.h, q.w, q.h);
      this.gl.clear();
      this.gl.render(this.scene, c.cam);
      g.save();
      g.beginPath();
      g.rect(q.x, q.y, q.w, q.h);
      g.clip();
      g.translate(q.x, q.y);
      if (v.tv) this.tvHud(g, q.w, q.h, v.r);
      else this.hud(g, v.r, q.w, q.h, c);
      g.restore();
    });
    g.fillStyle = INK;
    if (views.length >= 2) g.fillRect(0, h / 2 - 3, w, 6);
    if (views.length >= 3) g.fillRect(w / 2 - 3, 0, 6, h);
    this.overlay(g, w, h);
  }

  /** Una columna por jugador con su cabra posando. */
  renderPick(g, w, h) {
    const game = this.game;
    const rs = game.racers;
    this.updateScene([{ r: { s: PICK_S } }]);
    this.party.value = 0;
    g.clearRect(0, 0, w, h);
    const track = game.track;
    const cam = this.pickCam || (this.pickCam = new THREE.PerspectiveCamera(50, 1, 0.3, 4200));
    const cw = w / rs.length;
    cam.position.copy(V(track.at(PICK_S - 8.4, 0, 3.1)));
    cam.up.copy(V(track.frame(PICK_S).U));
    cam.lookAt(V(track.at(PICK_S, 0, 2.05)));
    cam.aspect = cw / h;
    // Que quepa la cabra a lo ancho aunque la columna sea estrecha.
    cam.fov = clamp((2 * Math.atan(Math.tan((14.5 * Math.PI) / 180) / cam.aspect) * 180) / Math.PI, 34, 75);
    cam.updateProjectionMatrix();
    rs.forEach((r, i) => {
      for (const m of this.goats) m.root.visible = m.shadow.visible = m.r === r;
      const x = Math.round(i * cw);
      const x1 = Math.round((i + 1) * cw);
      this.gl.setViewport(x, 0, x1 - x, h);
      this.gl.setScissor(x, 0, x1 - x, h);
      this.gl.clear();
      this.gl.render(this.scene, cam);
    });
    const u = Math.min(h / 900, cw / 400);
    rs.forEach((r, i) => {
      const cx = (i + 0.5) * cw;
      g.fillStyle = INK;
      if (i) g.fillRect(i * cw - 3, 0, 6, h);
      const y = h - 206 * u;
      g.fillStyle = 'rgba(18,15,38,0.82)';
      roundRect(g, cx - cw * 0.44, y, cw * 0.88, 186 * u, 20 * u);
      g.fill();
      g.strokeStyle = r.color;
      g.lineWidth = r.ready ? 7 : 3;
      g.stroke();
      label(g, r.name, cx, y + 44 * u, 34 * u, r.color);
      const [ri, go, ha] = [RIDERS[r.look.rider], GOATS[r.look.goat], HATS[r.look.hat]];
      label(g, `${ri.icon} ${ri.name} · cabra ${go.name.toLowerCase()}`, cx, y + 80 * u, 20 * u, '#fff', 'center', 800);
      label(g, `${ha.icon} ${ha.name}`, cx, y + 110 * u, 20 * u, '#fff', 'center', 800);
      label(g, r.ready ? (r.isBot && !r.keyboard ? '🤖 Listo' : '✔ ¡LISTO!') : r.keyboard ? 'Eligiendo…' : 'Eligiendo en el móvil…', cx, y + 160 * u, (r.ready ? 34 : 22) * u, r.ready ? '#2ed573' : '#ffe45c');
    });
    label(g, '🐐 ELIGE TU CABRA 🐐', w / 2, h * 0.085, Math.min(h * 0.07, w * 0.045), '#ffc312');
    label(g, `Empieza en ${Math.max(0, Math.ceil(game.phaseT))}`, w / 2, h * 0.135, h * 0.032, '#fff', 'center', 800);
    if (!game.humans().length) label(g, 'Teclado: ← → cabra · ↑ ↓ jinete · E sombrero · espacio listo', w / 2, h * 0.175, h * 0.024, '#fff', 'center', 700);
  }

  // -------------------------------------------------------------- marcador 2D
  hud(g, r, w, h, c) {
    const game = this.game;
    const u = Math.min(w, h * 1.6) / 900;
    const t = game.time;
    if (c.kick > 0.08) {
      g.strokeStyle = `rgba(255,255,255,${c.kick * 0.55})`;
      g.lineWidth = 3 * u;
      for (let i = 0; i < 26; i++) {
        const a = i * 2.4 + Math.floor(t * 20) * 0.7;
        const r0 = Math.max(w, h) * (0.34 + ((i * 0.37 + t * 3) % 0.2));
        g.beginPath();
        g.moveTo(w / 2 + Math.cos(a) * r0, h / 2 + Math.sin(a) * r0 * 0.62);
        g.lineTo(w / 2 + Math.cos(a) * r0 * 1.35, h / 2 + Math.sin(a) * r0 * 0.84);
        g.stroke();
      }
    }
    const rank = game.ranking();
    const pos = rank.indexOf(r) + 1;
    label(g, `${pos}º`, 24 * u, 92 * u, 88 * u, r.color, 'left');
    label(g, r.name, 26 * u, 128 * u, 26 * u, '#fff', 'left', 800);
    label(g, `${Math.max(0, Math.round(r.v * 3.6))} km/h`, w - 60 * u, 56 * u, 40 * u, r.boostT > 0 ? '#ffc312' : '#fff', 'right');
    // Barra de estilo.
    const bw = 300 * u;
    const bx = w / 2 - bw / 2;
    const full = Math.min(1, r.style);
    g.fillStyle = 'rgba(18,15,38,0.75)';
    roundRect(g, bx - 5 * u, 18 * u, bw + 10 * u, 30 * u, 15 * u);
    g.fill();
    const gr = g.createLinearGradient(bx, 0, bx + bw, 0);
    ['#ff4757', '#ffc312', '#2ed573', '#5ff5ff', '#ff6bd6'].forEach((col, i) => gr.addColorStop(i / 4, col));
    g.fillStyle = gr;
    roundRect(g, bx, 23 * u, Math.max(8 * u, bw * full), 20 * u, 10 * u);
    g.fill();
    label(g, 'ESTILO', w / 2, 40 * u, 17 * u, '#fff');
    // Progreso.
    const y0 = 40 * u;
    const y1 = h - 50 * u;
    g.fillStyle = 'rgba(18,15,38,0.55)';
    roundRect(g, w - 34 * u, y0 - 8 * u, 14 * u, y1 - y0 + 16 * u, 7 * u);
    g.fill();
    for (const q of [...game.racers].sort((a, b) => (a === r) - (b === r))) {
      const yy = y1 - (y1 - y0) * clamp(q.s / game.track.finish, 0, 1);
      if (q === r) disc(g, w - 27 * u, yy, 13 * u, '#fff');
      disc(g, w - 27 * u, yy, (q === r ? 10 : 7) * u, q.color);
    }
    // Lazo listo y objetivo.
    const ready = r.lassoCd <= 0;
    g.globalAlpha = ready ? 1 : 0.4;
    label(g, ready ? '🪢 LAZO LISTO' : `🪢 ${r.lassoCd.toFixed(1)}`, 24 * u, h - 26 * u, 26 * u, ready ? '#ffe45c' : '#fff', 'left', 800);
    g.globalAlpha = 1;
    const mark = (q, text, color) => {
      const p = V(game.track.at(q.s, q.x, q.y + 3.9)).project(c.cam);
      if (p.z > 1 || Math.abs(p.x) > 1 || Math.abs(p.y) > 1) return;
      label(g, text, ((p.x + 1) / 2) * w, ((1 - p.y) / 2) * h, 22 * u, color);
    };
    const target = ready && !r.finished && game.phase === 'race' ? game.lassoTarget(r) : null;
    for (const q of game.racers) if (q !== r) mark(q, q === target ? `🎯 ¡LAZO A ${q.name.toUpperCase()}!` : q.name, q === target ? '#ffe45c' : q.color);
    const danger = game.lassoComing(r) < Infinity;
    if (danger) {
      g.strokeStyle = `rgba(255,71,87,${0.6 + 0.4 * Math.sin(t * 30)})`;
      g.lineWidth = 18 * u;
      g.strokeRect(0, 0, w, h);
    }
    r.popups.forEach((q, i) => {
      const f = q.t / q.t0;
      g.save();
      g.translate(w / 2, h * 0.27 + i * 60 * u);
      g.rotate(Math.sin(t * 12 + i) * 0.03);
      const k = 1 + Math.max(0, f - 0.78) * 2.6;
      g.scale(k, k);
      g.globalAlpha = Math.min(1, f * 4);
      label(g, q.text, 0, 0, 46 * u, q.color);
      g.restore();
    });
    g.globalAlpha = 1;
    if (r.finished && game.phase !== 'results') label(g, `${r.place}º`, w / 2, h * 0.58, 130 * u, r.place === 1 ? '#ffc312' : '#fff');
    else if (game.phase === 'race' && game.raceT < 7) label(g, 'SALTAR: recto, izquierda o derecha = 3 trucos · LAZO: ponte justo detrás · esquívalo = turbo', w / 2, h - 66 * u, 19 * u, '#fff', 'center', 700);
  }

  tvHud(g, w, h, lead) {
    label(g, `📺 EN CABEZA: ${lead.name}`, 20, 40, Math.min(28, w * 0.04), lead.color, 'left');
    this.game.ranking().forEach((r, i) => label(g, `${i + 1}º ${r.name}`, 22, h - 20 - (this.game.racers.length - 1 - i) * 28, 20, r.color, 'left', 800));
  }

  overlay(g, w, h) {
    const game = this.game;
    const b = game.banner;
    if (b) {
      const k = 1 + Math.max(0, b.t - 0.6) * 1.2;
      g.save();
      g.translate(w / 2, h * 0.55);
      g.scale(k, k);
      label(g, b.text, 0, 0, h * 0.22, b.color || '#ffc312');
      g.restore();
    }
    if (game.phase === 'countdown') label(g, '📱 Móvil en horizontal, como un volante · izquierda LAZO · derecha SALTAR', w / 2, h * 0.94, h * 0.03, '#fff', 'center', 800);
    game.feed.forEach((f, i) => {
      g.globalAlpha = Math.min(1, f.t * 2);
      label(g, f.text, w / 2, h / 2 + 8 - (game.feed.length - 1 - i) * 30, 22, '#fff', 'center', 800);
      g.globalAlpha = 1;
    });
  }
}

function layout(n, w, h) {
  if (n <= 1) return [{ x: 0, y: 0, w, h }];
  if (n === 2) return [0, 1].map((i) => ({ x: 0, y: (i * h) / 2, w, h: h / 2 }));
  return [0, 1, 2, 3].map((i) => ({ x: ((i % 2) * w) / 2, y: (Math.floor(i / 2) * h) / 2, w: w / 2, h: h / 2 }));
}

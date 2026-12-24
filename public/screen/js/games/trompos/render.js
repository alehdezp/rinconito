// Render de ¡Trompazo!: peonzas, bestias, fuego y ondas, cámara de combate y
// de presentación, y marcador.
import * as THREE from '/vendor/three.module.js';
import { INK, TAU, clamp, label, roundRect } from '../common.js';
import { View3D } from '../view3d.js';
import { CINE, DUEL, INTRO, PAPA_R, PAPA_T, ROUNDS, bowl } from './game.js';
import { buildBeast, buildTop, topMats } from './models.js';
import { Stage, THEMES } from './stage.js';

const HALF = Math.PI / 2;
const BIG = 1.24; // escala de las peonzas en combate
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const rnd = (a = 1) => (Math.random() * 2 - 1) * a;
const N = 1600;

/** Chispas, fuego y viento: puntos que suman luz. */
class Sparks {
  constructor(scene) {
    this.list = [];
    this.pos = new Float32Array(N * 3);
    this.col = new Float32Array(N * 3);
    this.siz = new Float32Array(N);
    const g = (this.geo = new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    g.setAttribute('size', new THREE.BufferAttribute(this.siz, 1));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { k: { value: 900 } },
      vertexShader: 'attribute vec3 color; attribute float size; varying vec3 c; uniform float k; void main(){ c = color; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * k / -p.z; gl_Position = projectionMatrix * p; }',
      fragmentShader: 'varying vec3 c; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.0, d); gl_FragColor = vec4(c * a * a, 1.0); }',
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 9;
    scene.add(this.points);
    this.c = new THREE.Color();
  }

  add(o) {
    if (this.list.length < N) this.list.push({ g: 0, drag: 1, grow: 0, ...o, max: o.life });
  }

  update(dt) {
    let n = 0;
    for (const q of this.list) {
      q.life -= dt;
      if (q.life <= 0) continue;
      q.vy -= q.g * dt;
      const d = Math.exp(-q.drag * dt);
      q.vx *= d;
      q.vy *= d;
      q.vz *= d;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.z += q.vz * dt;
      this.list[n] = q;
      const u = q.life / q.max;
      this.pos.set([q.x, q.y, q.z], n * 3);
      this.c.set(q.color);
      const k = (q.k ?? 2) * u;
      this.col.set([this.c.r * k, this.c.g * k * (q.fire ? 0.35 + u * 0.65 : 1), this.c.b * k], n * 3);
      this.siz[n] = q.size * (1 + q.grow * (1 - u));
      n++;
    }
    this.list.length = n;
    this.geo.setDrawRange(0, n);
    for (const a of ['position', 'color', 'size']) this.geo.attributes[a].needsUpdate = true;
  }
}

const arcMat = (color, k, r0, r1) =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { c: { value: new THREE.Color(color).multiplyScalar(k) }, k: { value: 1 }, r: { value: new THREE.Vector2(r0, r1) } },
    vertexShader: 'varying vec2 p; void main(){ p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 p; uniform vec3 c; uniform float k; void main(){ float a = atan(p.x, -p.y) / 6.2831853 + 0.5; float on = step(a, k); gl_FragColor = vec4(mix(vec3(0.03, 0.02, 0.06), c, on), on > 0.5 ? 0.95 : 0.5); }`,
  });

export class Renderer extends View3D {
  constructor(game, stage2d) {
    super(stage2d);
    this.game = game;
    this.mats = topMats();
    this.sparks = new Sparks(this.scene);
    this.beasts = new Map(); // jugador → modelo
    this.waves = [];
    this.camAt = V(0, 14, 30);
    this.camLook = V();
    this.o = new THREE.Object3D();
    this.sun.shadow.camera.left = -14;
    this.sun.shadow.camera.right = 14;
    this.sun.shadow.camera.top = 14;
    this.sun.shadow.camera.bottom = -14;
    this.tops = game.players.map((p) => ({ p, key: '' }));
    const flat = (geo, color, k, opacity) => {
      const m = new THREE.Mesh(geo.rotateX(-HALF), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide }));
      m.renderOrder = 4;
      m.visible = false;
      this.scene.add(m);
      return m;
    };
    for (const q of this.tops) {
      q.ring = new THREE.Mesh(new THREE.RingGeometry(1.24, 1.56, 64).rotateX(-HALF), arcMat(q.p.color, 1.5, 0, 1));
      q.pow = new THREE.Mesh(new THREE.RingGeometry(1.63, 1.81, 64).rotateX(-HALF), arcMat('#ffffff', 1.6, 0, 1));
      q.ring.renderOrder = q.pow.renderOrder = 3;
      q.guard = new THREE.Mesh(new THREE.SphereGeometry(1.4, 24, 12, 0, TAU, 0, HALF), new THREE.MeshBasicMaterial({ color: new THREE.Color('#8fe9ff').multiplyScalar(1.4), transparent: true, opacity: 0.3, depthWrite: false, wireframe: true }));
      q.cross = flat(new THREE.RingGeometry(PAPA_R - 0.22, PAPA_R, 40), q.p.color, 1.5, 0.9);
      this.scene.add(q.ring, q.pow, q.guard);
    }
    this.lane = flat(new THREE.PlaneGeometry(1, 1), '#ff2a10', 1.8, 0.5);
    this.mark = flat(new THREE.RingGeometry(0.72, 1, 48), '#a6ff5a', 1.7, 0.9);
    // Remolino del guirre
    this.twister = new THREE.Mesh(
      new THREE.CylinderGeometry(5.6, 1.4, 9, 40, 12, true),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: { t: this.u.uTime, a: { value: 0 } },
        vertexShader: 'varying vec2 u; uniform float t; void main(){ u = uv; vec3 p = position; p.x += sin(t * 5.0 + p.y * 0.7) * 0.5; p.z += cos(t * 4.0 + p.y * 0.7) * 0.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
        fragmentShader: 'varying vec2 u; uniform float t, a; void main(){ float s = sin((u.x * 5.0 + u.y * 3.0 - t * 2.6) * 6.2831853); float s2 = sin((u.x * 11.0 + u.y * 5.0 - t * 4.2) * 6.2831853); float k = smoothstep(0.35, 1.0, s) * 0.7 + smoothstep(0.6, 1.0, s2) * 0.4; gl_FragColor = vec4(vec3(0.75, 1.5, 1.7) * k * a * smoothstep(0.0, 0.15, u.y) * smoothstep(1.0, 0.6, u.y), 1.0); }',
      }),
    );
    this.twister.visible = false;
    this.scene.add(this.twister);
    const papa = new THREE.SphereGeometry(0.42, 10, 8).scale(1.25, 0.9, 0.95);
    this.papas = new THREE.InstancedMesh(papa, new THREE.MeshStandardMaterial({ color: '#b07a42', roughness: 0.95 }), 12);
    this.papas.frustumCulled = false;
    this.papas.castShadow = true;
    this.scene.add(this.papas);
  }

  dispose() {
    this.stage?.dispose();
    for (const b of this.beasts.values()) b.dispose();
    super.dispose();
  }

  fit(w, h) {
    this.cam.fov = 32;
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
    this.sparks.mat.uniforms.k.value = (h * this.quality) / (2 * Math.tan((16 * Math.PI) / 180));
    // Todo el estadio a la vista, visto desde bastante arriba.
    const d = Math.max(37, 37 * ((16 / 9) / (w / h)) * 0.9);
    this.home = V(0, Math.sin(0.93) * d, Math.cos(0.93) * d);
  }

  build() {
    const g = this.game;
    const n = Math.max(0, g.roundN) % THEMES.length;
    if (this.theme !== n) {
      this.theme = n;
      this.stage?.dispose();
      this.stage = new Stage(THEMES[n], g.walls);
      this.scene.add(this.stage.group);
      this.light(THEMES[n].light);
    }
    for (const q of this.tops) {
      const key = `${q.p.look.beast}-${q.p.look.tip}`;
      if (q.key === key) continue;
      q.key = key;
      q.m?.root.traverse((o) => o.geometry?.dispose());
      q.m?.root.removeFromParent();
      const glow = g.constructor.BEASTS[q.p.look.beast].glow;
      q.m = buildTop(q.p.look.beast, q.p.look.tip, q.p.color, glow, this.mats);
      q.pow.material.uniforms.c.value.set(glow).multiplyScalar(1.7);
      this.scene.add(q.m.root);
    }
  }

  // ------------------------------------------------------------------ cámara
  /** Dónde se quiere la cámara: [posición, mirada, rapidez]. */
  shot(t) {
    const g = this.game;
    if (g.phase === 'pick') {
      const n = g.players.length;
      return [V(Math.sin(t * 0.3) * 1.2, 7.4, 9.4 + n * 1.1), V(0, 0.2, 0.6), 4];
    }
    if (g.phase === 'intro') {
      const first = g.roundN === 0;
      const k = 1 - g.phaseT / INTRO[Math.min(1, g.roundN)];
      if (first && g.phaseT < 4.6) return [this.home, V(0, 0, -0.4), 3];
      const a = 0.5 - k * (first ? 1.6 : 1);
      return [V(Math.sin(a) * 25, 7.5 - k * 2, Math.cos(a) * 25), V(0, 3.4, 0), 5];
    }
    if (g.cine) {
      const { p } = g.cine;
      const y = bowl(Math.hypot(p.x, p.z));
      const k = 1 - g.cine.t / CINE;
      return [V(p.x * 0.8 + 3 - k * 5, y + 8, p.z + 18 - k * 1.5), V(p.x, y + 3.7, p.z), 9];
    }
    if (g.duel) return [V(Math.sin(t * 0.8) * 2, 9, 24), V(g.duel.k * 1.2, 4.9, 0), 7];
    if (g.phase === 'end' && g.winner && g.phaseT < 3.6) {
      const w = g.winner;
      return [V(w.x * 0.8 + Math.sin(t * 0.5) * 2, 8.6, w.z + 10), V(w.x, 0.6, w.z), 7];
    }
    return [this.home, V(0, 0, -0.4), 5];
  }

  poseCamera(t, dt) {
    const g = this.game;
    const [at, look, k] = this.shot(t);
    const cut = this.lastPhase !== g.phase && (g.phase === 'intro' || g.phase === 'pick');
    this.lastPhase = g.phase;
    const f = cut ? 1 : 1 - Math.exp(-dt * k);
    this.camAt.lerp(at, f);
    this.camLook.lerp(look, f);
    this.cam.position.copy(this.camAt);
    if (g.shake > 0) this.cam.position.add(V(rnd(g.shake * 0.4), rnd(g.shake * 0.4), 0));
    this.cam.lookAt(this.camLook);
    this.cam.updateMatrixWorld();
  }

  // ----------------------------------------------------------------- peonzas
  poseTop(q, i, t, dt) {
    const g = this.game;
    const { p, m } = q;
    const n = g.players.length;
    let [x, z] = [p.x, p.z];
    const r = Math.hypot(x, z);
    let y = bowl(r);
    let scale = BIG;
    let turn = p.angle;
    let [lx, lz] = [0, 0];
    const live = g.phase === 'play' && !p.out;
    if (g.phase === 'pick') {
      [x, y, z] = [(i - (n - 1) / 2) * 3.1, bowl(0) + 0.5, 0];
      const pop = Math.max(0, 1 - (g.time - (p.lookAt ?? -9)) * 3);
      scale = 1.45 + pop * 0.3;
      turn = t * (p.ready ? 9 : 1.1);
      lx = 0.42;
    } else if (g.phase === 'intro' || g.phase === 'launch') {
      const pull = p.pull != null ? 1 : 0;
      y += 2.6 + Math.sin(t * 2.4 + i) * 0.15 - (g.phase === 'launch' ? smooth(1, 0, g.phaseT) * 0.7 : 0);
      turn = pull ? t * 34 : Math.sin(t * 1.5 + i) * 0.4;
      if (pull && Math.random() < 0.6) this.sparks.add({ x: x + rnd(0.7), y: y + 0.5, z: z + rnd(0.7), vx: rnd(3), vy: rnd(1), vz: rnd(3), life: 0.35, size: 0.3, color: p.color });
    } else if (p.out) {
      if (p.how === 'fuera') {
        y += p.fallT * 6 - p.fallT ** 2 * 16;
        lx = p.fallT * 5;
        if (p.fallT < 0.9) this.sparks.add({ x, y: y + 0.4, z, vx: rnd(1), vy: rnd(1), vz: rnd(1), life: 0.7, size: 0.55, color: p.color });
      } else {
        // Sin cuerda: se tumba y se hunde.
        lx = Math.min(1.15, p.fallT * 2.4);
        scale = BIG * (1 - smooth(1.4, 2, p.fallT));
      }
      turn = p.angle + p.fallT * 2;
    } else {
      if (g.phase === 'play' && g.clock < 0.24) y += 1.9 * (1 - (g.clock / 0.24) ** 2);
      const wob = 0.03 + (1 - clamp(p.spin / 45, 0, 1)) ** 1.5 * 0.5;
      lx = p.vz * 0.032 + Math.sin(t * 7) * wob;
      lz = -p.vx * 0.032 + Math.cos(t * 7) * wob;
      if (p.holdT >= 0) scale = BIG * (1 - Math.sin(clamp(p.holdT * 4, 0, 1) * HALF) * 0.08);
      const b = g.beasts.find((o) => o.p === p) || (g.cine?.p === p && g.cine);
      if (b) y += 0.15;
    }
    if (p.bitten) y = 2.1;
    m.root.visible = scale > 0.02 && y > -14;
    m.root.position.set(x, y, z);
    m.root.scale.setScalar(Math.max(0.02, scale));
    m.lean.rotation.set(lx, 0, lz);
    m.spin.rotation.y = -turn;
    m.halo.material.opacity = live ? 0.12 + 0.4 * (p.spin / 100) : 0.15;
    const full = p.power >= 100 && live;
    m.chip.scale.setScalar(full ? 1.25 + Math.sin(t * 12) * 0.25 : 1);
    q.at = V(x, y, z);

    // Aros del suelo: giro que queda (grueso) y poder (fino).
    const on = live && !p.bitten;
    q.ring.visible = q.pow.visible = on;
    if (on) {
      for (const o of [q.ring, q.pow]) {
        o.position.set(x, y + 0.1, z);
        o.rotation.set((z / 10) * 0.42, 0, (-x / 10) * 0.42);
      }
      q.ring.material.uniforms.k.value = clamp(p.spin / 100, 0, 1);
      const low = p.spin < 30 && Math.sin(t * 14) > 0;
      q.ring.material.uniforms.c.value.set(low ? '#ffffff' : p.color).multiplyScalar(p.flash > 0 ? 3 : 1.5);
      q.pow.material.uniforms.k.value = p.power / 100;
      q.pow.scale.setScalar(full ? 1.05 + Math.sin(t * 12) * 0.05 : 1);
    }
    q.guard.visible = live && p.holdT >= 0;
    if (q.guard.visible) {
      q.guard.position.set(x, y, z);
      q.guard.rotation.y = t * 5;
      const parry = g.parrying(p);
      q.guard.scale.setScalar(parry ? 1.15 : 0.95);
      q.guard.material.opacity = parry ? 0.9 : 0.25 + 0.3 * clamp(p.holdT, 0, 1);
      q.guard.material.color.set(parry ? '#8fe9ff' : p.color).multiplyScalar(parry ? 2 : 1.4);
    }
    q.cross.visible = g.phase === 'play' && p.out && p.fallT > 1.2 && !g.isAi(p);
    if (q.cross.visible) {
      const a = p.aim;
      q.cross.position.set(a.x, bowl(Math.hypot(a.x, a.z)) + 0.16, a.z);
      q.cross.material.opacity = p.papaT > 0 ? 0.35 : 0.95;
    }
    if (!live || g.cine || g.duel) return;
    const v = Math.hypot(p.vx, p.vz);
    const c = full ? p.beast.glow : p.color;
    if (p.rail || p.dashT > 0 || (full && Math.random() < 0.6)) {
      for (let k = 0; k < (p.rail ? 3 : 2); k++) this.sparks.add({ x: x + rnd(0.5), y: y + 0.2, z: z + rnd(0.5), vx: -p.vx * 0.2 + rnd(2), vy: 1.5 + Math.random() * 3.5, vz: -p.vz * 0.2 + rnd(2), g: 9, life: 0.3 + Math.random() * 0.3, size: 0.26, color: p.rail ? THEMES[this.theme].rail : c, k: 3 });
    } else if (v > 5 && Math.random() < 0.4) this.sparks.add({ x, y: y + 0.1, z, vx: rnd(1), vy: 1, vz: rnd(1), life: 0.3, size: 0.22, color: c });
  }

  // ----------------------------------------------------------------- bestias
  beastOf(p) {
    let b = this.beasts.get(p);
    if (b && b.id !== p.beast.id) {
      b.dispose();
      b = null;
    }
    if (!b) {
      b = buildBeast(p.beast.id, p.beast.glow);
      b.id = p.beast.id;
      this.beasts.set(p, b);
      this.scene.add(b.group);
      b.on = false;
    }
    return b;
  }

  poseBeasts(t, dt) {
    const g = this.game;
    const on = new Set();
    const pose = (p, o) => {
      const b = this.beastOf(p);
      const y = bowl(Math.hypot(p.x, p.z));
      if (!b.on) {
        b.on = true;
        b.born(p.x, y, p.z);
        this.burst(p.x, y + 0.5, p.z, p.beast.glow, 70, 11);
      }
      on.add(p);
      b.group.visible = true;
      b.pose({ t, dt, ...o });
      return b;
    };
    const mouth = V();
    if (g.cine) {
      const { p } = g.cine;
      const k = 1 - g.cine.t / CINE;
      const y = bowl(Math.hypot(p.x, p.z));
      const a = k * 5.5 + 0.6;
      const h = { dragon: 4.9, morena: 4.7, guirre: 4.8, cabra: 0.4 }[p.beast.id];
      const w = p.beast.id === 'cabra' || p.beast.id === 'guirre' ? 0 : 2.1 * (1 - smooth(0.55, 0.95, k) * 0.8);
      const b = pose(p, { to: V(p.x + Math.cos(a) * w, y + h * smooth(0, 0.6, k), p.z - 2.6 + Math.sin(a) * w), look: k > 0.45 ? this.cam.position.clone().add(V(p.beast.id === 'dragon' ? 9 : p.beast.id === 'cabra' ? 5 : 3, -3, 0)) : V(p.x, y + 14, p.z), open: k > 0.55 ? 1 : 0.2, ease: 11 });
      this.aura(p.x, y, p.z, p.beast.glow, 6);
      if (k > 0.55 && p.beast.id === 'dragon') this.fire(b.mouth(mouth), V(b.dir.x + 0.5, b.dir.y - 0.2, b.dir.z * 0.4), 6, 17);
    } else if (g.duel) {
      const { a, b, k } = g.duel;
      const u = 1 - g.duel.t / DUEL;
      const push = smooth(0.1, 0.25, u);
      [a, b].forEach((p, i) => {
        const s = i ? 1 : -1;
        const cx = k * 4.5;
        const size = p.beast.id === 'cabra' ? 3 : p.beast.id === 'guirre' ? 3 : 2;
        const x = cx + s * (size + (1 - push) * 5 + Math.sin(t * 9) * 0.35);
        const y = p.beast.id === 'cabra' ? 0.9 : 5.6;
        pose(p, { to: V(x, y + Math.sin(t * 5 + i * 2) * 0.35, 0.3 * s), look: V(cx - s * 8, y - 0.2, 0), open: 0.6 + 0.4 * Math.sin(t * 16 + i), ease: 9, air: 0 });
        this.aura(p.x, bowl(Math.hypot(p.x, p.z)), p.z, p.beast.glow, 3);
      });
      if (push > 0.8) {
        for (let i = 0; i < 9; i++) {
          const p = i % 2 ? a : b;
          this.sparks.add({ x: k * 4.5 + rnd(0.3), y: 5.6 + rnd(0.6), z: 0.6 + rnd(0.4), vx: rnd(13), vy: rnd(13), vz: rnd(8), g: 6, life: 0.45, size: 0.55, color: p.beast.glow, k: 3 });
        }
        this.sparks.add({ x: k * 4.5, y: 5.6, z: 0.6, vx: 0, vy: 0, vz: 0, life: 0.09, size: 3 + Math.random() * 1.5, color: '#fff2c8', k: 1 });
      }
    }
    this.lane.visible = this.mark.visible = false;
    this.twister.visible = false;
    for (const b of g.beasts) {
      const { p } = b;
      if (b.id === 'dragon' && b.line) {
        const [c, s] = [Math.cos(b.a), Math.sin(b.a)];
        const wait = b.len <= 0;
        if (wait) {
          this.lane.visible = true;
          this.lane.position.set(b.line.x + c * 11, 1.0, b.line.z + s * 11);
          this.lane.rotation.y = -b.a;
          this.lane.scale.set(20, 1, 3.6);
          this.lane.material.opacity = 0.35 + 0.25 * Math.sin(t * 26);
        }
        const to = wait ? V(b.line.x - c * 3, 6, b.line.z - s * 3) : V(b.x - c * 2.5, 3.3 + smooth(14, 20, b.len) * 4, b.z - s * 2.5);
        const d = pose(p, { to, look: V(b.x + c * 7, wait ? 1 : 0.5, b.z + s * 7), open: 1, ease: wait ? 8 : 16 });
        if (b.len > 0 && b.len < 20) this.fire(d.mouth(mouth), V(c, -0.55, s), 16, 17);
      } else if (b.id === 'morena') {
        const y = b.prey ? 2.6 : 1.3;
        pose(p, { to: V(b.x, y + Math.sin(t * 8) * 0.15, b.z), look: V(b.x + Math.cos(b.a) * 5, b.prey ? 3 : 1.2, b.z + Math.sin(b.a) * 5), open: b.prey ? 0.25 : 0.7 + 0.3 * Math.sin(t * 18), ease: 18 });
      } else if (b.id === 'guirre') {
        const y = bowl(Math.hypot(p.x, p.z));
        const foe = g.nearest(p);
        pose(p, { to: V(p.x, y + 6.4, p.z - 0.5), look: foe ? V(foe.x, 5, foe.z) : null });
        this.twister.visible = b.t > 0.3;
        this.twister.position.set(p.x, y + 4.4, p.z);
        this.twister.material.uniforms.a.value = smooth(0.3, 0.7, b.t) * smooth(3, 2.6, b.t);
        for (let i = 0; i < 7; i++) {
          const a = Math.random() * TAU;
          const r = 2 + Math.random() * 7;
          this.sparks.add({ x: Math.cos(a) * r, y: bowl(r) + 0.3 + Math.random() * 2, z: Math.sin(a) * r, vx: -Math.sin(a) * 13 + Math.cos(a) * 4, vy: 1.5, vz: Math.cos(a) * 13 + Math.sin(a) * 4, life: 0.5, size: 0.3, color: i % 2 ? '#f0cf9a' : p.beast.glow, k: 1.6 });
        }
      } else if (b.id === 'cabra') {
        const y = bowl(Math.hypot(b.x, b.z));
        pose(p, { to: V(b.x, y + (b.h || 0), b.z), look: b.to && V(b.to.x + (b.to.x - b.from.x), 0, b.to.z + (b.to.z - b.from.z) + 0.01), air: b.h > 0.6 ? 1 : 0, ease: 30 });
        if (b.to && !b.stomped) {
          this.mark.visible = true;
          this.mark.position.set(b.to.x, bowl(Math.hypot(b.to.x, b.to.z)) + 0.25, b.to.z);
          this.mark.scale.setScalar(4.4 * (0.92 + 0.08 * Math.sin(t * 20)));
        }
      }
    }
    for (const [p, b] of this.beasts) {
      if (on.has(p) || !b.on) continue;
      b.on = false;
      b.group.visible = false;
      const c = b.at;
      this.burst(c.x, c.y + 1, c.z, p.beast?.glow || '#ffffff', 60, 9);
    }
  }

  aura(x, y, z, color, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      this.sparks.add({ x: x + Math.cos(a) * 1.5, y, z: z + Math.sin(a) * 1.5, vx: -Math.sin(a) * 4, vy: 6 + Math.random() * 9, vz: Math.cos(a) * 4, life: 0.7, size: 0.4, color, k: 2.4 });
    }
  }

  fire(at, dir, n, speed) {
    for (let i = 0; i < n; i++) {
      const v = speed * (0.6 + Math.random() * 0.6);
      this.sparks.add({ x: at.x, y: at.y - 0.1, z: at.z, vx: dir.x * v + rnd(2.4), vy: dir.y * v + rnd(2.4), vz: dir.z * v + rnd(2.4), g: -5, drag: 1.6, life: 0.35 + Math.random() * 0.4, size: 0.7, grow: 2.4, color: i % 3 ? '#ff6a14' : '#ffc02e', fire: true, k: 1.5 });
    }
  }

  burst(x, y, z, color, n, v) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const u = Math.random();
      const s = v * (0.4 + Math.random() * 0.8);
      this.sparks.add({ x, y, z, vx: Math.cos(a) * s * (1 - u * 0.5), vy: u * s, vz: Math.sin(a) * s * (1 - u * 0.5), g: 11, life: 0.35 + Math.random() * 0.45, size: 0.34, color: i % 4 ? color : '#ffffff', k: 3 });
    }
  }

  effects(t, dt) {
    const g = this.game;
    for (const e of g.fx) {
      const y = bowl(Math.hypot(e.x, e.z)) + 0.6;
      if (e.k === 'golpe') {
        this.burst(e.x, y, e.z, e.c, Math.round(10 + e.s * 42), 5 + e.s * 11);
        this.sparks.add({ x: e.x, y, z: e.z, vx: 0, vy: 0, vz: 0, life: 0.12, size: 2 + e.s * 4.5, color: '#fff2c0', k: 1.6 });
        if (e.s > 0.6) this.wave(e.x, e.z, 2.6 * e.s, '#fff0b0');
      } else if (e.k === 'onda') {
        this.wave(e.x, e.z, e.s, e.c);
        for (let i = 0; i < 50; i++) {
          const a = (i / 50) * TAU;
          this.sparks.add({ x: e.x, y: y - 0.3, z: e.z, vx: Math.cos(a) * e.s * 3, vy: 1 + Math.random() * 4, vz: Math.sin(a) * e.s * 3, g: 9, drag: 2, life: 0.6, size: 0.42, color: e.c, k: 2.4 });
        }
      } else if (e.k === 'embiste') this.burst(e.x, y - 0.4, e.z, e.c, 12 + e.s * 14, 6);
      else if (e.k === 'fuera') this.burst(e.x, y, e.z, e.c, 90, 15);
      else this.burst(e.x, y, e.z, e.c, 22, 6);
    }
    g.fx.length = 0;
    this.waves = this.waves.filter((w) => {
      w.t += dt / 0.45;
      if (w.t >= 1) {
        w.m.geometry.dispose();
        w.m.material.dispose();
        w.m.removeFromParent();
        return false;
      }
      w.m.scale.setScalar(w.s * (0.1 + 0.9 * (1 - (1 - w.t) ** 3)));
      w.m.material.opacity = 1 - w.t;
      return true;
    });
    for (const f of g.flames) if (Math.random() < 0.5) this.sparks.add({ x: f.x + rnd(0.8), y: bowl(Math.hypot(f.x, f.z)) + 0.1, z: f.z + rnd(0.8), vx: rnd(0.6), vy: 2 + Math.random() * 3, vz: rnd(0.6), life: 0.45, size: 0.75, grow: 0.6, color: Math.random() < 0.4 ? '#ffc02e' : '#ff5a10', fire: true, k: 1.7 });
    for (const [x, y, z] of this.stage.fires) for (let i = 0; i < 2; i++) this.sparks.add({ x: x + rnd(0.6), y, z: z + rnd(0.6), vx: rnd(0.5), vy: 2.5 + Math.random() * 3, vz: rnd(0.5), life: 0.6, size: 1, color: i ? '#ffb52e' : '#ff5a10', fire: true, k: 1.2 });
    let n = 0;
    for (const o of g.papas.slice(0, 12)) {
      const y = bowl(Math.hypot(o.x, o.z));
      this.o.position.set(o.x, y + 0.4 + (o.t / PAPA_T) * 11, o.z + (o.t / PAPA_T) * 4);
      this.o.rotation.set(o.t * 9, o.t * 5, 0);
      this.o.updateMatrix();
      this.papas.setMatrixAt(n++, this.o.matrix);
    }
    this.papas.count = n;
    this.papas.instanceMatrix.needsUpdate = true;
  }

  wave(x, z, s, color) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 56).rotateX(-HALF), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2.4), transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    m.position.set(x, bowl(Math.hypot(x, z)) + 0.45, z);
    m.scale.setScalar(0.1);
    this.scene.add(m);
    this.waves.push({ m, s, t: 0 });
  }

  // ------------------------------------------------------------------ pintar
  render(g, w, h) {
    const game = this.game;
    const dt = this.frame();
    const t = (this.u.uTime.value += dt);
    this.resize(w, h);
    this.build();
    this.poseCamera(t, dt);
    this.tops.forEach((q, i) => this.poseTop(q, i, t, dt));
    this.poseBeasts(t, dt);
    this.effects(t, dt);
    const news = game.news ? game.time - game.news.t : 9;
    const hype = game.cine || game.duel || news < 1.5 || game.phase === 'end' ? 1 : 0;
    this.hype = (this.hype ?? 0) + (hype - (this.hype ?? 0)) * Math.min(1, dt * 6);
    this.stage.update(t, game.walls, this.hype);
    this.sparks.update(dt);
    this.dust.count = 0;
    this.compose();
    g.clearRect(0, 0, w, h);
    this.hud(g, w, h, t);
  }

  hud(g, w, h, t) {
    const game = this.game;
    const u = Math.min(w / 1600, h / 900);
    if (game.phase === 'results') return;
    if (game.phase === 'pick') return this.picking(g, w, h, u, t);
    const show = !game.cine && !game.duel;
    if (show && (game.phase === 'play' || game.phase === 'launch')) {
      for (const q of this.tops) {
        const { p } = q;
        if (p.out && game.phase === 'play') {
          if (q.cross.visible) {
            const [x, y] = this.at(p.aim.x, bowl(Math.hypot(p.aim.x, p.aim.z)), p.aim.z, w, h);
            label(g, `🥔 ${p.name}`, x, y + 6 * u, 18 * u, p.color);
          }
          continue;
        }
        const [x, y] = this.at(q.at.x, q.at.y + 1.6, q.at.z, w, h);
        label(g, p.name, x, y, 21 * u, p.color);
        if (p.power >= 100 && game.phase === 'play') label(g, `${p.beast.icon} ¡LISTA!`, x, y - 24 * u, (20 + Math.sin(t * 12) * 2) * u, '#fff');
        else if (p.spin < 30 && game.phase === 'play' && Math.sin(t * 12) > -0.3) label(g, '¡SIN CUERDA!', x, y - 24 * u, 18 * u, '#ff8a94');
      }
      for (const q of game.popups) {
        const [x, y] = this.at(q.x, q.y, q.z, w, h);
        g.globalAlpha = clamp(q.t * 2.5, 0, 1);
        label(g, q.text, x, y - 34 * u, 32 * u * q.size * (1 + Math.max(0, q.t - q.t0 + 0.15) * 3), q.color);
        g.globalAlpha = 1;
      }
    }
    if (game.phase !== 'intro' && show) this.cards(g, w, h, u, t);
    if (game.phase === 'intro') this.intro(g, w, h, u);
    if (game.phase === 'launch') this.launch(g, w, h, u, t);
    if (game.phase === 'play' && show) {
      if (game.clock < 0.9) {
        g.globalAlpha = clamp((0.9 - game.clock) * 3, 0, 1);
        label(g, '¡TROMPAZO!', w / 2, h * 0.5, 130 * u, '#ffe45c');
        g.globalAlpha = 1;
      }
      const n = game.news;
      const s = n ? game.time - n.t : 9;
      if (s < 1.9 && game.clock > 1) {
        g.globalAlpha = clamp((1.9 - s) * 3, 0, 1);
        label(g, n.text, w / 2, h * 0.19, 54 * u, n.color);
        if (n.sub) label(g, n.sub, w / 2, h * 0.19 + 40 * u, 27 * u, '#fff', 'center', 800);
        g.globalAlpha = 1;
      } else if (game.alert && game.time - game.alert < 2.6 && game.gone) label(g, '¡SE CAE EL MURO!', w / 2, h * 0.19, 58 * u, '#ff8a5a');
      if (game.players[0].keyboard) label(g, 'Flechas · espacio: mantener y soltar · E: bestia', w / 2, h - 16 * u, 18 * u, '#fff', 'center', 700);
    }
    if (game.cine) this.cine(g, w, h, u, t);
    if (game.duel) this.duel(g, w, h, u, t);
    if (game.phase === 'end') this.end(g, w, h, u);
  }

  bar(g, x, y, w, h, k, color) {
    g.fillStyle = 'rgba(255,255,255,0.14)';
    roundRect(g, x, y, w, h, h / 2);
    g.fill();
    if (k <= 0.01) return;
    g.fillStyle = color;
    roundRect(g, x, y, Math.max(h, w * k), h, h / 2);
    g.fill();
  }

  cards(g, w, h, u, t) {
    const game = this.game;
    const [cw, ch] = [310 * u, 104 * u];
    game.players.forEach((p, i) => {
      const x = i % 2 ? w - cw - 18 * u : 18 * u;
      const y = 18 * u + (i > 1 ? ch + 14 * u : 0);
      const full = p.power >= 100 && !p.out;
      g.globalAlpha = p.out ? 0.6 : 1;
      g.fillStyle = 'rgba(18,15,38,0.84)';
      roundRect(g, x, y, cw, ch, 20 * u);
      g.fill();
      g.strokeStyle = full && Math.sin(t * 12) > 0 ? p.beast.glow : p.color;
      g.lineWidth = (full ? 6 : 4) * u;
      g.stroke();
      g.textAlign = 'center';
      g.fillStyle = '#fff';
      g.font = `${Math.round(44 * u)}px system-ui`;
      g.fillText(p.beast.icon, x + 40 * u, y + 66 * u);
      g.textAlign = 'left';
      g.font = `900 ${Math.round(24 * u)}px system-ui`;
      g.fillText(p.name, x + 78 * u, y + 33 * u, 150 * u);
      g.textAlign = 'right';
      g.font = `900 ${Math.round(33 * u)}px system-ui`;
      g.fillText(p.score, x + cw - 18 * u, y + 37 * u);
      const bw = cw - 98 * u;
      if (p.out) {
        g.textAlign = 'left';
        g.font = `800 ${Math.round(19 * u)}px system-ui`;
        g.fillStyle = '#ffb0b8';
        g.fillText(game.phase === 'play' ? '🥔 tirando papas' : 'fuera', x + 78 * u, y + 72 * u);
      } else {
        this.bar(g, x + 78 * u, y + 46 * u, bw, 17 * u, p.spin / 100, p.spin < 30 ? '#ff4d5e' : p.color);
        this.bar(g, x + 78 * u, y + 73 * u, bw, 15 * u, p.power / 100, p.beast.glow);
        g.textAlign = 'left';
        g.font = `900 ${Math.round(12 * u)}px system-ui`;
        g.fillStyle = INK;
        g.fillText('GIRO', x + 86 * u, y + 59 * u);
        g.fillStyle = p.power > 24 ? INK : '#cfc8ee';
        g.fillText(full ? '¡BESTIA LISTA!' : 'BESTIA', x + 86 * u, y + 85 * u);
      }
      g.globalAlpha = 1;
    });
    label(g, `ASALTO ${game.roundN + 1} DE ${ROUNDS}${game.roundN === ROUNDS - 1 ? ' · VALE DOBLE' : ''}`, w / 2, 38 * u, 24 * u, '#ffe45c');
  }

  picking(g, w, h, u, t) {
    const game = this.game;
    label(g, '¡TROMPAZO!', w / 2, h * 0.14, 92 * u, '#ffe45c');
    label(g, 'Elige bestia y punta en tu móvil', w / 2, h * 0.14 + 46 * u, 30 * u, '#fff', 'center', 800);
    for (const { p, at } of this.tops) {
      const [x] = this.at(at.x, at.y, at.z, w, h);
      const [b, k] = [game.constructor.BEASTS[p.look.beast], game.constructor.TIPS[p.look.tip]];
      const y = h * 0.74;
      label(g, p.name, x, y, 34 * u, p.color);
      label(g, `${b.icon} ${b.name}`, x, y + 38 * u, 25 * u, '#fff', 'center', 800);
      label(g, `${k.icon} ${k.name}`, x, y + 72 * u, 22 * u, '#d9d2ff', 'center', 700);
      if (p.ready || p.isBot) label(g, p.isBot ? '🤖' : '✔ LISTO', x, y + 110 * u, 26 * u, '#7dff9a');
    }
    label(g, `Empieza en ${Math.max(0, Math.ceil(game.phaseT))} s`, w / 2, h - 22 * u, 24 * u, '#fff', 'center', 800);
  }

  intro(g, w, h, u) {
    const game = this.game;
    const th = THEMES[this.theme];
    if (game.roundN > 0 || game.phaseT > 4.9) {
      label(g, `ASALTO ${game.roundN + 1}`, w / 2, h * 0.17, 40 * u, '#ffe45c');
      label(g, th.name, w / 2, h * 0.17 + 78 * u, 84 * u, '#fff');
      label(g, th.where, w / 2, h * 0.17 + 122 * u, 32 * u, '#fff', 'center', 800);
      return;
    }
    const steps = [
      ['🌪️', 'NO TE PARES', 'el aro es tu giro: si se vacía, fuera', '#ffe45c'],
      ['👆', 'MANTÉN Y SUELTA', 'te clavas y sales embistiendo', '#7dff9a'],
      ['🛡️', 'CLÁVATE A TIEMPO', 'y devuelves el golpe', '#8fe9ff'],
      ['🐉', '¡SUELTA LA BESTIA!', 'se carga pegando y por el raíl', '#ff9a5a'],
    ];
    const [cw, gap] = [350 * u, 18 * u];
    g.globalAlpha = smooth(0, 0.3, 4.9 - game.phaseT) * smooth(0, 0.3, game.phaseT);
    steps.forEach(([icon, a, b, c], i) => {
      const x = w / 2 + (i - 2) * (cw + gap) + gap / 2;
      const y = h * 0.36;
      g.fillStyle = 'rgba(18,15,38,0.92)';
      roundRect(g, x, y, cw, 220 * u, 28 * u);
      g.fill();
      g.textAlign = 'center';
      g.fillStyle = '#fff';
      g.font = `${Math.round(70 * u)}px system-ui`;
      g.fillText(icon, x + cw / 2, y + 86 * u);
      g.font = `900 ${Math.round(28 * u)}px system-ui`;
      g.fillStyle = c;
      g.fillText(a, x + cw / 2, y + 140 * u, cw - 24 * u);
      g.font = `700 ${Math.round(20 * u)}px system-ui`;
      g.fillStyle = '#fff';
      g.fillText(b, x + cw / 2, y + 178 * u, cw - 24 * u);
    });
    label(g, 'Cuidado con los huecos rojos: por ahí se sale volando', w / 2, h * 0.36 + 274 * u, 32 * u, '#ff9aa4');
    g.globalAlpha = 1;
  }

  launch(g, w, h, u, t) {
    const left = this.game.phaseT;
    const now = left <= 0;
    const [x, y] = [w / 2, h * 0.5];
    // El aro se cierra: cuando toca el centro, ¡a tirar!
    g.lineWidth = 14 * u;
    g.strokeStyle = now ? '#7dff9a' : '#ffe45c';
    g.beginPath();
    g.arc(x, y, (95 + Math.max(0, left) * 95) * u, 0, TAU);
    g.stroke();
    g.fillStyle = now ? 'rgba(30,190,90,0.85)' : 'rgba(18,15,38,0.8)';
    g.beginPath();
    g.arc(x, y, 95 * u, 0, TAU);
    g.fill();
    label(g, now ? '¡YA!' : Math.min(3, Math.ceil(left)), x, y + 32 * u, (now ? 84 : 96) * u, '#fff');
    label(g, now ? '¡TIRA, TIRA!' : 'Tira de la cuerda justo en el ¡YA!', x, h * 0.79, 44 * u, now ? '#7dff9a' : '#ffe45c');
  }

  bands(g, w, h, k, color, t) {
    // Rayas de velocidad y franjas de cine
    g.save();
    g.globalAlpha = 0.5 * k;
    g.strokeStyle = color;
    for (let i = 0; i < 44; i++) {
      const a = ((i * 2.399 + Math.floor(t * 18) * 0.7) % TAU);
      const r = Math.hypot(w, h) / 2;
      const r0 = r * (0.62 + ((i * 37) % 20) / 80);
      g.lineWidth = 2 + (i % 4) * 2;
      g.beginPath();
      g.moveTo(w / 2 + Math.cos(a) * r0, h / 2 + Math.sin(a) * r0);
      g.lineTo(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r);
      g.stroke();
    }
    g.restore();
    g.fillStyle = '#07040f';
    g.fillRect(0, 0, w, h * 0.085 * k);
    g.fillRect(0, h - h * 0.085 * k, w, h * 0.085 * k);
  }

  cine(g, w, h, u, t) {
    const { p, t: left } = this.game.cine;
    const s = CINE - left;
    const k = smooth(0, 0.18, s);
    this.bands(g, w, h, k, p.beast.glow, t);
    g.save();
    g.translate(w / 2 + (1 - k) * -w * 0.6, h * 0.82);
    g.rotate(-0.045);
    g.fillStyle = p.color;
    g.fillRect(-w, -66 * u, w * 2, 106 * u);
    g.fillStyle = '#07040f';
    g.fillRect(-w, -58 * u, w * 2, 90 * u);
    label(g, p.beast.shout, 0, 18 * u, 86 * u, p.beast.glow);
    label(g, p.name.toUpperCase(), 0, -72 * u, 38 * u, p.color);
    g.restore();
    const foes = this.game.players.filter((q) => q !== p && !q.out && q.power >= 100);
    if (foes.length && s > 0.2) label(g, `¡${foes.map((q) => q.name).join(' y ')}, SUELTA LA TUYA Y HAY DUELO!`, w / 2, h * 0.15, 38 * u, Math.sin(t * 20) > 0 ? '#fff' : '#ffe45c');
  }

  duel(g, w, h, u, t) {
    const { a, b, k, t: left } = this.game.duel;
    const s = DUEL - left;
    this.bands(g, w, h, 1, '#ffffff', t);
    label(g, '¡DUELO DE BESTIAS!', w / 2, h * 0.17, 74 * u, '#ffe45c');
    if (s > 0.45) label(g, '¡TOCA, TOCA, TOCA!', w / 2, h * 0.17 + 56 * u, (40 + Math.sin(t * 24) * 4) * u, '#fff');
    const [bw, bh] = [w * 0.62, 50 * u];
    const [x, y] = [(w - bw) / 2, h * 0.8];
    const m = bw * (0.5 + k * 0.5);
    g.fillStyle = INK;
    roundRect(g, x - 7 * u, y - 7 * u, bw + 14 * u, bh + 14 * u, 30 * u);
    g.fill();
    g.save();
    roundRect(g, x, y, bw, bh, 24 * u);
    g.clip();
    g.fillStyle = b.color;
    g.fillRect(x, y, bw, bh);
    g.fillStyle = a.color;
    g.fillRect(x, y, m, bh);
    g.fillStyle = '#fff';
    g.fillRect(x + m - 6 * u, y, 12 * u, bh);
    g.restore();
    label(g, `${a.beast.icon} ${a.name}`, x, y - 20 * u, 40 * u, a.color, 'left');
    label(g, `${b.name} ${b.beast.icon}`, x + bw, y - 20 * u, 40 * u, b.color, 'right');
  }

  end(g, w, h, u) {
    const game = this.game;
    const p = game.winner;
    if (!p) return;
    label(g, `¡ASALTO PARA ${p.name.toUpperCase()}!`, w / 2, h * 0.36, 70 * u, p.color);
    const rank = [...game.players].sort((a, b) => a.place - b.place);
    const [cw, gap] = [230 * u, 16 * u];
    rank.forEach((q, i) => {
      const x = w / 2 + (i - rank.length / 2) * (cw + gap) + gap / 2;
      const y = h * 0.77;
      g.fillStyle = 'rgba(18,15,38,0.88)';
      roundRect(g, x, y, cw, 122 * u, 22 * u);
      g.fill();
      g.strokeStyle = q.color;
      g.lineWidth = 4 * u;
      g.stroke();
      label(g, `${q.place}º ${q.name}`, x + cw / 2, y + 42 * u, 28 * u, q.color);
      label(g, `+${q.pts}`, x + cw / 2, y + 94 * u, 46 * u, '#fff');
    });
  }
}

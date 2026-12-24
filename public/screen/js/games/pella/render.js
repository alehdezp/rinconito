// Render de La Pella Más Grande: una vista por jugadora, pellas que ruedan con
// todo pegado, el pesaje y los marcadores.
import * as THREE from '/vendor/three.module.js';
import { INK, clamp, disc, label, roundRect } from '../common.js';
import { buildMago, magoMaterial, poseCry, poseDance, poseRest, poseRun } from '../magos.js';
import { View3D } from '../view3d.js';
import { L, SCALE_S } from './course.js';
import { FINALE, HONEY_T, INTRO, PANORAMA, TURN, fits, kilos } from './game.js';
import { GEAR, HAIRS, KINDS, RECIPES, SEXES } from './looks.js';
import { EXTRAS, THINGS, dough, honeySplat, mound, pigeon } from './models.js';
import { LIGHT, Stage } from './stage.js';

const WEAR = { head: 'mago', top: 'mago', legs: 'mago', feet: 'mago' };
const SIZE = 0.92; // de los magos
const AHEAD = 125; // hasta dónde se pinta lo del suelo
const BODY = 10; // capa de cada jugadora: así se puede quitar de en medio en la vista de otra
const GLUE = 90; // cosas pegadas a la vista por pella
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const near = (a, b, k) => a + (b - a) * k;
const UP = new THREE.Vector3(0, 1, 0);
const [A, B, V] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const [Q, Q2] = [new THREE.Quaternion(), new THREE.Quaternion()];
const PARTS = { gofio: ['🟤', 'Gofio'], comida: ['🌰', 'Ingredientes'], cosas: ['🐐', 'Cosas tragadas'], recetas: ['👵', 'Recetas'], llegada: ['🏁', 'Por llegar'] };

export class Renderer extends View3D {
  constructor(game, stage2d) {
    super(stage2d);
    this.game = game;
    this.cam.far = 3000;
    this.stage = new Stage(game.course);
    this.scene.add(this.stage.group);
    this.light(LIGHT);
    this.scene.background = null;
    this.sunDir = this.sun.position.clone().normalize();
    this.solid = this.stage.solid;
    this.cloth = magoMaterial();
    this.eyes = new Map();
    this.views = [];
    this.geo = Object.fromEntries(Object.entries(THINGS).map(([k, f]) => [k, f()]));
    this.lay = this.measure();
    const inst = (g, mat, n, shadow = true) => {
      const m = new THREE.InstancedMesh(g, mat, n);
      m.frustumCulled = false;
      m.castShadow = shadow;
      m.receiveShadow = true;
      m.count = 0;
      this.scene.add(m);
      return m;
    };
    // Lo pegado a cada pella, una malla por clase.
    const [splat, syrup] = [honeySplat(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.1, emissive: '#b85a00', emissiveIntensity: 0.3 })];
    this.glued = game.players.map((p) =>
      Object.fromEntries(
        Object.keys(KINDS).map((k) => {
          const m = inst(k === 'miel' ? splat : this.geo[k], k === 'miel' ? syrup : this.solid, GLUE);
          m.layers.set(BODY + p.i);
          return [k, m];
        }),
      ),
    );
    // Lo del suelo va por vista: lo que ya ha cogido cada una, ella no lo ve.
    const [dot, halo] = [mound(), new THREE.RingGeometry(0.86, 1.06, 36).rotateX(-Math.PI / 2)];
    const flour = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, emissive: '#b8700c', emissiveIntensity: 0.22 });
    this.loot = game.players.map((_, i) => {
      const set = { dots: inst(dot, flour, 260), rings: inst(halo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, depthWrite: false }), 60, false) };
      set.rings.setColorAt(0, this.color.set('#fff'));
      for (const k of Object.keys(KINDS)) set[k] = inst(this.geo[k], this.solid, 40);
      for (const m of Object.values(set)) m.layers.set(i + 1);
      return set;
    });
    this.bits = inst(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: '#e0a552', emissive: '#a86a20', emissiveIntensity: 0.4 }), 80);
    this.birds = inst(pigeon(), this.solid, 24);
    this.ballG = dough();
    this.models = game.players.map((p) => this.buildPlayer(p));
  }

  /** Alto y centro de cada cosa, para pegarla bien. */
  measure() {
    return Object.fromEntries(
      Object.entries(this.geo).map(([k, g]) => {
        g.computeBoundingBox();
        return [k, g.boundingBox.max.y];
      }),
    );
  }

  dispose() {
    this.stage.dispose();
    super.dispose();
  }

  buildPlayer(p) {
    const ball = new THREE.Mesh(this.ballG, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }));
    ball.castShadow = ball.receiveShadow = true;
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.02, 1.2, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: p.color, transparent: true, opacity: 0.85, depthWrite: false }));
    ball.layers.set(BODY + p.i);
    this.scene.add(ball, ring);
    return { p, ball, ring, m: null, key: '', glue: [], n: 0, ph: p.i, r: p.r, squash: 0, s: p.s, x: p.x, turn: 0, pop: 0 };
  }

  dress(q) {
    const { look, color } = q.p;
    const key = `${look.sex}|${look.hair}|${look.gear}`;
    if (q.key === key) return;
    q.m?.dispose();
    q.key = key;
    q.pop = 1;
    q.m = buildMago({ sex: SEXES[look.sex].id, look: look.hair, color, wear: WEAR }, this.cloth);
    const extra = EXTRAS[GEAR[look.gear].id];
    if (extra) {
      const [slot, make] = typeof extra === 'function' ? extra(color) : extra;
      const o = new THREE.Mesh(make(), this.cloth);
      o.castShadow = true;
      q.m[slot].add(o);
    }
    q.m.root.traverse((o) => o.layers.set(BODY + q.p.i));
    this.scene.add(q.m.root);
  }

  // ------------------------------------------------------------------ cámaras
  /** Cámara en (s, x, alto) mirando a otro punto del camino. */
  aim(c, aspect, fov, [s, x, y], [s2, x2, y2]) {
    const at = this.game.course;
    const [a, b] = [at.at(s, x, y), at.at(s2, x2, y2)];
    c.fov = fov;
    c.aspect = aspect;
    c.position.set(a.x, a.y, a.z);
    c.lookAt(b.x, b.y, b.z);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
  }

  special(c, aspect, t) {
    const g = this.game;
    const wide = Math.max(1, 1.78 / aspect);
    if (g.phase === 'pick') return this.aim(c, aspect, 34, [-12.5 * wide, Math.sin(t * 0.4) * 0.8, 2.9], [0, 0, 1.0]), true;
    if (g.phase === 'intro') {
      const u = (INTRO - g.phaseT) / PANORAMA;
      if (u < 1) return this.aim(c, aspect, 46, [near(L - 60, 470, u), near(-14, 5, u), near(26, 30, u)], [near(L + 60, 640, u), 0, near(10, 4, u)]), true;
    }
    if (g.phase === 'weigh') {
      const end = g.turn >= g.queue.length;
      const k = end ? 0 : smooth(0, 1.2, TURN - g.phaseT) * 1.6;
      const sway = Math.sin(t * (end ? 0.6 : 0.3)) * (end ? 6 : 1.2);
      return this.aim(c, aspect, 42, [SCALE_S - (21 - k) * wide, sway, 5.2], [SCALE_S, 0, 5.1]), true;
    }
    if (g.phase === 'results') return this.aim(c, aspect, 42, [SCALE_S - 20, Math.sin(t * 0.3) * 5, 5], [SCALE_S, 0, 5]), true;
    return false;
  }

  everyone() {
    this.cam.layers.set(0);
    for (const p of this.game.players) this.cam.layers.enable(BODY + p.i);
  }

  layout(w, h, t, dt) {
    const g = this.game;
    if (this.special(this.cam, w / h, t)) {
      this.everyone();
      if (g.phase === 'intro' || g.phase === 'pick') this.cam.layers.enable(1);
      this.views = [{ cam: this.cam, x: 0, y: 0, w, h, p: null }];
      return;
    }
    const people = g.humans();
    const list = people.length ? people : g.players;
    const cols = list.length === 1 ? 1 : 2;
    const rows = list.length > 2 ? 2 : 1;
    const [cw, ch] = [w / cols, h / rows];
    this.views = list.map((p, i) => {
      let e = this.eyes.get(p.id);
      if (!e) {
        this.eyes.set(p.id, (e = { cam: new THREE.PerspectiveCamera(50, 1, 0.4, 3000), x: p.x, s: p.s, r: p.r }));
        e.cam.layers.enable(p.i + 1);
      }
      e.s += (p.s - e.s) * Math.min(1, dt * 9);
      e.x += (p.x - e.x) * Math.min(1, dt * 5);
      e.r += (p.r - e.r) * Math.min(1, dt * 2.2);
      const q = g.shake * 0.25 * (Math.random() - 0.5);
      // Cuanto más gorda, más lejos y más alta: que siempre se vea lo que viene.
      const half = g.course.half(p.s) - 0.5;
      const back = 6.6 + e.r * 2.9;
      const tall = 3.5 + e.r * 2.75;
      const cx = clamp(e.x * 0.86, -half, half);
      this.aim(e.cam, cw / ch, rows === 2 || cols === 1 ? 50 : 62, [e.s - back, cx + q, tall + q], [e.s + 7 + e.r * 2.6, e.x * 0.9, 0.2]);
      // Si otra pella se mete entre la cámara y la tuya, en tu vista no se pinta (queda su aro).
      for (const o of g.players) {
        const d = p.s - o.s;
        const over = o !== p && d > p.r * 0.4 && d < back + o.r + 1 && Math.abs(o.x - p.x) < o.r + p.r + 0.6;
        e.cam.layers[over ? 'disable' : 'enable'](BODY + o.i);
      }
      return { cam: e.cam, x: (i % cols) * cw, y: Math.floor(i / cols) * ch, w: cw, h: ch, p };
    });
    // Con tres, el cuarto hueco sigue a la carrera desde arriba.
    if (list.length === 3) {
      const s = g.players.reduce((a, p) => Math.max(a, p.s), 0);
      this.mapS = near(this.mapS ?? s, s, Math.min(1, dt * 2));
      this.everyone();
      this.aim(this.cam, cw / ch, 46, [this.mapS - 34, 0, 24], [this.mapS, 0, 0]);
      this.views.push({ cam: this.cam, x: cw, y: ch, w: cw, h: ch, p: null, map: true });
    }
  }

  draw() {
    const { rt, gl, quality: q } = this;
    const ph = rt.height;
    const c = this.game.course;
    rt.scissorTest = true;
    for (const v of this.views) {
      const [x, y, w, h] = [Math.round(v.x * q), Math.round(ph - (v.y + v.h) * q), Math.round(v.w * q), Math.round(v.h * q)];
      rt.viewport.set(x, y, w, h);
      rt.scissor.set(x, y, w, h);
      gl.setRenderTarget(rt);
      // La sombra sigue a cada vista, un poco por delante.
      const weigh = ['weigh', 'results'].includes(this.game.phase);
      const far = v.map || this.game.phase === 'intro';
      const f = v.p ? c.at(v.p.s + 11, v.p.x * 0.5) : c.at(weigh ? SCALE_S : v.map ? this.mapS : this.game.phase === 'pick' ? 2 : 600);
      this.sun.target.position.set(f.x, f.y, f.z);
      this.sun.position.copy(this.sunDir).multiplyScalar(70).add(this.sun.target.position);
      const s = this.sun.shadow.camera;
      const r = far && !v.p ? 60 : 25;
      if (s.right !== r || s.far !== 150) {
        Object.assign(s, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 150 });
        s.updateProjectionMatrix();
      }
      this.stage.dome.position.copy(v.cam.position);
      gl.render(this.scene, v.cam);
    }
    rt.scissorTest = false;
    rt.viewport.set(0, 0, rt.width, rt.height);
  }

  fit() {}

  px(v, x, y, z) {
    V.set(x, y, z).project(v.cam);
    return [v.x + ((V.x + 1) / 2) * v.w, v.y + ((1 - V.y) / 2) * v.h, V.z];
  }

  // -------------------------------------------------------------------- pellas
  /** Dónde está cada cual: en carrera, donde diga la lógica; en la plaza, en fila. */
  place(q, t) {
    const g = this.game;
    const { p } = q;
    if (!['weigh', 'results'].includes(g.phase)) return { s: p.s, x: p.x, up: p.hop, turn: 0 };
    const i = g.queue.indexOf(p);
    const now = Math.min(g.turn, g.queue.length);
    const home = (k) => (g.queue.length === 1 ? -9 : [-9.6, 9.6, -16, 16][k]);
    if (now >= g.queue.length) {
      const win = g.ranking()[0];
      if (p === win) return { s: SCALE_S, x: 0, up: this.stage.scale.plate.position.y + 0.17, scale: true };
      const rest = g.queue.filter((k) => k !== win);
      return { s: SCALE_S - 1, x: home(rest.indexOf(p)), up: 0 };
    }
    const T = TURN - g.phaseT;
    if (i === now) {
      const u = smooth(0, 0.7, T);
      return { s: SCALE_S, x: near(home(i), 0, u), up: (this.stage.scale.plate.position.y + 0.17) * u + Math.sin(u * Math.PI) * 1.6, scale: true };
    }
    if (i === now - 1) return { s: SCALE_S - 1, x: near(0, home(i), smooth(0, 0.6, T)), up: Math.sin(smooth(0, 0.6, T) * Math.PI) * 1.2 };
    return { s: SCALE_S - 1, x: home(i), up: 0, wait: i > now };
  }

  pose(q, t, dt) {
    const g = this.game;
    const { p, ball, ring } = q;
    this.dress(q);
    const at = this.place(q, t);
    const o = g.course.at(at.s, at.x);
    q.r += (p.r - q.r) * Math.min(1, dt * 7);
    const r = q.r;
    // Rodar de verdad: lo que avanza entre el radio.
    const a = g.course.at(q.s, q.x);
    A.set(o.x - a.x, 0, o.z - a.z);
    const d = A.length();
    if (d > 0.0005 && d < 4) {
      A.divideScalar(d);
      ball.quaternion.premultiply(Q.setFromAxisAngle(B.crossVectors(UP, A), d / r));
    }
    q.s = at.s;
    q.x = at.x;
    const eat = g.time - (p.ateAt || -9) < 0.15 ? 0.02 : 0;
    const wob = p.wet > 0 ? Math.sin(t * 17) * 0.07 : eat * Math.sin(t * 40);
    ball.scale.set(r * (1 + wob), r * (1 - wob), r * (1 + wob));
    ball.position.set(o.x, o.y + at.up + r * 0.97, o.z);
    ball.visible = true;
    const sticky = clamp(p.honey, 0, 1);
    ball.material.color.set('#ffffff').lerp(this.color.set(p.wet > 0 ? '#8f7a6a' : '#ffb02a'), p.wet > 0 ? 0.7 : sticky * 0.75);
    ball.material.roughness = 0.92 - 0.75 * Math.max(sticky, p.wet > 0 ? 0.8 : 0);
    ring.visible = g.phase === 'play' || g.phase === 'intro';
    ring.position.set(o.x, o.y + 0.09, o.z);
    ring.scale.setScalar(r * 1.05);
    ring.rotation.set(0, 0, 0);

    // Lo recién cogido se pega por donde ha chocado y ya gira con la bola.
    while (q.n < p.stuck.length) {
      const k = p.stuck[q.n++];
      const yaw = o.yaw;
      const side = clamp(k.dx / r, -0.8, 0.8) + (Math.random() - 0.5) * 0.5;
      // La miel cae por encima; el resto entra por delante.
      if (k.kind === 'miel') A.set((Math.random() - 0.5) * 0.3, 1, (Math.random() - 0.5) * 0.3);
      else A.set(Math.sin(yaw) * 0.8 + Math.cos(yaw) * side, -0.1 + Math.random() * 0.5, -Math.cos(yaw) * 0.8 + Math.sin(yaw) * side);
      A.normalize().applyQuaternion(Q.copy(ball.quaternion).invert());
      q.glue.push({ kind: k.kind, dir: A.clone(), spin: Math.random() * 6.28, t: g.time, big: KINDS[k.kind].big });
      if (q.glue.length > GLUE) q.glue.splice(q.glue.findIndex((x) => !x.big), 1);
    }
    for (const k of q.glue) {
      const m = this.glued[p.i][k.kind];
      if (m.count >= GLUE) continue;
      const u = smooth(0.2, 0.5, g.time - k.t);
      A.copy(k.dir).applyQuaternion(ball.quaternion);
      const honey = k.kind === 'miel';
      const size = u * (honey ? 0.52 * r ** 0.7 : k.big ? Math.min(1, 0.3 + r * 0.42) : 0.62 + r * 0.24);
      this.dummy.position.copy(ball.position).addScaledVector(A, honey ? r * 0.99 : r * 0.94 - (k.big ? 0.12 : 0.1) * size);
      this.dummy.quaternion.setFromUnitVectors(UP, A).multiply(Q2.setFromAxisAngle(UP, k.spin));
      // Los bichos patalean.
      if (['cabra', 'burro', 'turista'].includes(k.kind)) this.dummy.quaternion.multiply(Q2.setFromAxisAngle(B.set(1, 0, 0), Math.sin(t * 13 + k.spin) * 0.13));
      this.dummy.scale.setScalar(Math.max(0.001, size));
      this.dummy.updateMatrix();
      m.setMatrixAt(m.count++, this.dummy.matrix);
    }
    this.poseMago(q, at, o, t, dt);
  }

  poseMago(q, at, o, t, dt) {
    const g = this.game;
    const { p, m, r } = q;
    const c = g.course;
    q.pop *= 0.9;
    m.root.scale.setScalar(SIZE * (1 + q.pop * 0.15));
    const put = (s, x, up, ry) => {
      const k = c.at(s, x);
      m.root.position.set(k.x, k.y + up, k.z);
      m.root.rotation.y = -k.yaw + ry;
    };
    if (g.phase === 'pick') {
      // De cara, con su pellita al lado.
      put(p.s, p.x + 0.95, 0, Math.sin(t * 0.8 + p.i) * 0.35);
      if (p.ready) poseDance(m, t + p.i);
      else {
        poseRest(m);
        m.arms[p.look.sex ? 1 : 0].arm.rotation.z = (p.look.sex ? 1 : -1) * (0.9 + Math.sin(t * 2 + p.i) * 0.1);
        m.head.rotation.z = Math.sin(t * 1.7 + p.i) * 0.1;
        m.body.position.y = Math.abs(Math.sin(t * 2.4 + p.i)) * 0.03;
      }
      return;
    }
    if (g.phase === 'weigh' || g.phase === 'results') {
      const side = at.scale ? 4.6 : at.x < 0 ? r + 0.9 : -r - 0.9;
      put(at.s - (at.scale ? 2.2 : 1.5), at.x + side, 0, 0);
      const end = g.turn >= g.queue.length;
      const win = g.ranking()[0] === p;
      if (end && win) poseDance(m, t);
      else if (end && g.ranking().at(-1) === p && g.players.length > 1) poseCry(m, t);
      else if (at.scale && g.stamped && g.record) poseDance(m, t);
      else {
        poseRest(m);
        const nervous = at.scale ? 1 : 0.3;
        m.arms.forEach(({ arm, fore }, i) => {
          arm.rotation.set(-0.7 * nervous, 0, i ? 0.25 : -0.25);
          fore.rotation.x = -1.6 * nervous + Math.sin(t * 24 + i) * 0.12 * nervous;
        });
        m.head.rotation.y = at.scale ? 0.35 : -0.4 * Math.sign(at.x);
      }
      return;
    }
    // Empujando: se agacha con la pella chica y se estira con la grande.
    const low = clamp(1.25 - r, 0, 1);
    q.turn += (clamp(p.vx * 0.09, -0.6, 0.6) - q.turn) * Math.min(1, dt * 9);
    const back = Math.sqrt(Math.max(0.05, r * r - Math.max(0, r - 1.25) ** 2)) + 0.5 - low * 0.12;
    put(p.s - back * Math.cos(q.turn), p.x - back * Math.sin(q.turn), p.hop * 0.8, Math.PI - q.turn);
    const v = Math.max(0, p.v);
    q.ph += dt * (v * 1.25 + (g.phase === 'intro' ? 0 : 1));
    const amp = clamp(v / 7, 0.08, 1);
    poseRun(m, q.ph, amp);
    m.upper.rotation.x = 0.25 + low * 0.75 + amp * 0.1;
    m.head.rotation.x = -0.2 - low * 0.55;
    const push = Math.sin(t * 16) * 0.1 * amp;
    m.arms.forEach(({ arm, fore }, i) => {
      arm.rotation.set(-1.45 + low * 0.35 + (i ? push : -push), 0, i ? 0.12 : -0.12);
      fore.rotation.set(-0.12, 0, 0);
    });
    if (g.time - p.hitAt < 0.5) {
      // Batacazo: brazos al cielo.
      m.arms.forEach(({ arm }, i) => arm.rotation.set(-2.7, 0, i ? 0.5 : -0.5));
      m.upper.rotation.x = -0.35;
    }
    if (p.state === 'meta' && v < 2) poseDance(m, t + p.i);
  }

  // --------------------------------------------------------- lo que hay por el suelo
  ground(i, s0, s1, p, t) {
    const set = this.loot[i];
    const g = this.game;
    const { gofio, items } = g.course;
    const me = p ? 1 << p.i : 0;
    const now = g.time;
    for (const m of Object.values(set)) m.count = 0;
    const put = (m, s, x, up, k, ry) => {
      if (m.count >= m.instanceMatrix.count) return;
      const o = g.course.at(s, x, up);
      this.dummy.position.set(o.x, o.y, o.z);
      this.dummy.rotation.set(0, ry - o.yaw, 0);
      this.dummy.scale.setScalar(k);
      this.dummy.updateMatrix();
      m.setMatrixAt(m.count++, this.dummy.matrix);
    };
    const rise = (s) => smooth(s1, s1 - 14, s);
    for (const d of gofio) {
      if (d.s < s0) continue;
      if (d.s > s1) break;
      if (d.by & me || d.back > now) continue;
      put(set.dots, d.s, d.x, 0, 1.25 * rise(d.s), d.s * 3);
    }
    const want = p ? RECIPES[p.recipe].list.filter((k) => !p.got.includes(k)) : [];
    for (const it of items) {
      if (it.s < s0) continue;
      if (it.s > s1) break;
      if (it.by & me || it.back > now) continue;
      const K = KINDS[it.kind];
      const ok = !p || fits(p, it.kind);
      const k = rise(it.s);
      if (K.big) {
        put(set[it.kind], it.s, it.x, ok ? Math.abs(Math.sin(t * 5 + it.ph)) * 0.18 : 0, k, Math.sin(t * 1.2 + it.ph) * 0.4);
      } else {
        const big = p ? 1.15 + p.r * 0.22 : 1.3;
        put(set[it.kind], it.s, it.x, 0.22 + Math.sin(t * 3 + it.ph) * 0.12, k * big, t * 1.6 + it.ph);
      }
      const gold = want.includes(it.kind);
      if (!p || (!K.big && !gold)) continue;
      const n = set.rings.count;
      put(set.rings, it.s, it.x, 0.1, (K.big ? Math.max(K.hw, K.hl) + 0.35 : 0.75) * k * (1 + Math.sin(t * 6) * 0.05), 0);
      if (set.rings.count > n) set.rings.setColorAt(n, this.color.set(K.big ? (ok ? '#3dff7a' : '#ff2f3f') : '#ffd400').multiplyScalar(1.5));
    }
    for (const m of Object.values(set)) {
      m.visible = m.count > 0;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }

  loose(t) {
    const g = this.game;
    const put = (m, o, k, ry = 0) => {
      if (m.count >= m.instanceMatrix.count) return;
      this.dummy.position.set(o.x, o.y, o.z);
      this.dummy.rotation.set(0, ry, 0);
      this.dummy.scale.setScalar(k);
      this.dummy.updateMatrix();
      m.setMatrixAt(m.count++, this.dummy.matrix);
    };
    this.bits.count = this.birds.count = 0;
    for (const c of g.crumbs) {
      const k = (0.22 + Math.min(0.35, c.kg * 0.2)) * (c.t > 13 ? 0.6 + 0.4 * Math.sin(c.t * 18) : 1);
      put(this.bits, g.course.at(c.s, c.x, k * 0.7 + Math.sin(clamp(c.t * 2, 0, 1) * Math.PI) * 1.7), k, c.ph);
    }
    for (const q of this.models) {
      const { p } = q;
      if (g.phase !== 'play' || p.slowT < 0.6) continue;
      const far = 1 - smooth(0.6, 2.2, p.slowT);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * 6.28 + t * (0.4 + far * 2);
        const k = p.r * (0.55 + far * 3) + far * 3;
        const y = p.r * 1.85 + far * 6 + Math.abs(Math.sin(t * 9 + i * 1.7)) * 0.25;
        put(this.birds, g.course.at(p.s + Math.cos(a) * k, p.x + Math.sin(a) * k, y), 1.5, -a);
      }
    }
    for (const f of g.flies) {
      // De donde estaba a la pella, en un salto.
      const m = this.glued[f.p.i][f.kind];
      const u = f.t;
      const o = g.course.at(near(f.s, f.p.s, u), near(f.x, f.p.x, u), Math.sin(u * Math.PI) * f.p.r * 0.8 + near(0.3, f.p.r, u));
      if (f.kind !== 'miel') put(m, o, KINDS[f.kind].big ? near(1, 0.7, u) : 1.2, t * 14);
    }
  }

  // --------------------------------------------------------------- fotograma
  render(g, w, h) {
    const game = this.game;
    const dt = this.frame();
    const t = game.time;
    this.resize(w, h);
    this.u.uTime.value = t;
    const sc = game.phase === 'weigh' && game.scale();
    this.kg = sc ? sc.kg : ['weigh', 'results'].includes(game.phase) ? game.ranking()[0].kg : 0;
    this.stage.update(t, dt, this.kg);
    const stuck = this.glued.flatMap((s) => Object.values(s));
    for (const m of stuck) m.count = 0;
    for (const q of this.models) this.pose(q, t, dt);
    this.loose(t);
    for (const m of [...stuck, this.bits, this.birds]) {
      m.visible = m.count > 0;
      m.instanceMatrix.needsUpdate = true;
    }
    if (game.phase === 'weigh' && game.turn >= game.queue.length && Math.random() < 0.5) {
      const o = game.course.at(SCALE_S - 2, (Math.random() - 0.5) * 18, 11);
      game.burst(o.x, o.y, o.z, ['#ffffff', '#1f7fd0', '#ffd400', '#ff4d6d'][Math.floor(Math.random() * 4)], 4, 3);
    }
    this.drawDust(game.particles);
    this.layout(w, h, t, dt);
    if (game.phase === 'pick') this.ground(0, 6, 9, null, t);
    else if (game.phase === 'intro' && !this.views[0].p) this.ground(0, 480, 720, null, t);
    else for (const v of this.views) if (v.p) this.ground(v.p.i, v.p.s - 16, v.p.s + AHEAD, v.p, t);
    this.compose();
    g.clearRect(0, 0, w, h);
    this.hud(g, w, h, t);
  }

  // ---------------------------------------------------------------- marcadores
  hud(g, w, h, t) {
    const game = this.game;
    const u = Math.min(w / 1600, h / 900);
    if (game.phase === 'results') return;
    if (game.phase === 'pick') return this.pickHud(g, w, h, u);
    if (game.phase === 'weigh') return this.weighHud(g, w, h, u, t);
    const since = INTRO - game.phaseT;
    if (game.phase === 'intro' && since < PANORAMA) return this.title(g, w, h, u, since);
    const k = u * (this.views.length > 2 ? 0.82 : 1);
    for (const v of this.views) {
      g.save();
      g.beginPath();
      g.rect(v.x, v.y, v.w, v.h);
      g.clip();
      if (v.map) this.mapHud(g, v, u);
      else this.viewHud(g, v, k, t);
      g.restore();
    }
    g.fillStyle = INK;
    if (this.views.length > 1) g.fillRect(w / 2 - 3 * u, 0, 6 * u, h);
    if (this.views.length > 2) g.fillRect(0, h / 2 - 3 * u, w, 6 * u);
    if (game.phase === 'intro') this.steps(g, w, h, u, since);
    if (game.phase === 'play' && (game.closing != null || game.clock > 80)) {
      const left = game.closing ?? 95 - game.clock;
      g.fillStyle = left < 6 ? `rgba(200,20,50,${0.8 + 0.2 * Math.sin(t * 14)})` : 'rgba(18,15,38,0.9)';
      roundRect(g, w / 2 - 92 * u, 10 * u, 184 * u, 82 * u, 22 * u);
      g.fill();
      label(g, String(Math.ceil(Math.max(0, left))), w / 2, 60 * u, 50 * u, '#fff');
      label(g, 'Y A LA BÁSCULA', w / 2, 82 * u, 15 * u, '#ffe45c', 'center', 800);
    }
    const b = game.banner;
    if (b && t - b.t < 0.85) {
      const f = (t - b.t) / 0.85;
      g.globalAlpha = Math.min(1, (1 - f) * 3);
      label(g, b.text, w / 2, h * 0.56, h * (b.text.length > 3 ? 0.15 : 0.24) * (1 + Math.max(0, 0.2 - f) * 1.6), b.color || '#ffc312');
      g.globalAlpha = 1;
    }
  }

  viewHud(g, v, u, t) {
    const game = this.game;
    const { p } = v;
    for (const q of game.players) {
      const o = game.course.at(q.s, q.x, q.hop + q.r * 2 + 0.5);
      const [x, y, z] = this.px(v, o.x, o.y, o.z);
      if (z > 1 || x < v.x || x > v.x + v.w || y > v.y + v.h + 60) continue;
      if (q !== p) label(g, q.name, x, y, 19 * u, q.color, 'center', 800);
      const pop = game.popups.find((k) => k.p === q);
      if (!pop || q !== p) continue;
      const f = pop.t / pop.t0;
      g.globalAlpha = Math.min(1, f * 4);
      const size = 38 * u;
      g.font = `900 ${Math.round(size)}px system-ui`;
      const room = Math.min(v.w / 2 - 10, g.measureText(pop.text).width / 2 + 12 * u);
      label(g, pop.text, clamp(x, v.x + room, v.x + v.w - room), Math.max(v.y + 150 * u, y - 22 * u - (1 - f) * 34 * u), size * (1 + Math.max(0, f - 0.88) * 2), pop.color);
      g.globalAlpha = 1;
    }
    // Tarjeta: puesto por peso, nombre y kilos.
    const place = game.ranking().indexOf(p) + 1;
    g.fillStyle = 'rgba(18,15,38,0.86)';
    roundRect(g, v.x + 14 * u, v.y + 14 * u, 300 * u, 84 * u, 22 * u);
    g.fill();
    g.fillStyle = p.color;
    roundRect(g, v.x + 14 * u, v.y + 14 * u, 78 * u, 84 * u, 22 * u);
    g.fill();
    g.textAlign = 'center';
    g.fillStyle = INK;
    g.font = `900 ${Math.round(44 * u)}px system-ui`;
    g.fillText(`${place}ª`, v.x + 53 * u, v.y + 72 * u);
    g.textAlign = 'left';
    g.fillStyle = '#fff';
    g.font = `800 ${Math.round(21 * u)}px system-ui`;
    g.fillText(p.name, v.x + 106 * u, v.y + 42 * u, 195 * u);
    g.fillStyle = '#ffe45c';
    g.font = `900 ${Math.round(38 * u)}px system-ui`;
    g.fillText(`${kilos(p.kg)} kg`, v.x + 106 * u, v.y + 82 * u, 195 * u);
    this.recipe(g, v, u, t);
    this.nextThing(g, v, u);
    this.ladder(g, v.x + v.w - 32 * u, v.y + 96 * u, v.h - 130 * u, u, p);
    if (p.honey > 0) {
      g.fillStyle = INK;
      roundRect(g, v.x + v.w / 2 - 112 * u, v.y + v.h - 40 * u, 224 * u, 24 * u, 12 * u);
      g.fill();
      g.fillStyle = '#ffae1a';
      roundRect(g, v.x + v.w / 2 - 108 * u, v.y + v.h - 36 * u, 216 * u * (p.honey / HONEY_T), 16 * u, 8 * u);
      g.fill();
      label(g, '🍯 PEGAJOSA', v.x + v.w / 2, v.y + v.h - 46 * u, 20 * u, '#ffe45c');
    } else {
      const help = p.state === 'meta' ? '¡En la plaza! Ahora, a pesar' : p.keyboard && game.clock < 12 ? 'Espacio, espacio, espacio: frotar · ← → girar' : p.slowT > 1 ? '¡FROTA, QUE SE LA COMEN LAS PALOMAS!' : '';
      if (help) label(g, help, v.x + v.w / 2, v.y + v.h - 24 * u, 28 * u, '#fff', 'center', 800);
    }
  }

  /** Receta de la abuela: lo que falta, en gris. */
  recipe(g, v, u, t) {
    const { p } = v;
    const { list } = RECIPES[p.recipe];
    const w = 232 * u;
    const [x, y] = [v.x + v.w - w - 14 * u, v.y + 14 * u];
    const fresh = this.game.time - (p.recipeAt ?? -9) < 1;
    g.fillStyle = fresh ? '#2f8f4a' : 'rgba(18,15,38,0.86)';
    roundRect(g, x, y, w, 62 * u, 20 * u);
    g.fill();
    g.textAlign = 'center';
    g.fillStyle = '#fff';
    g.font = `${Math.round(32 * u)}px system-ui`;
    g.fillText('👵', x + 30 * u, y + 43 * u);
    list.forEach((k, i) => {
      const cx = x + (84 + i * 58) * u;
      const ok = p.got.includes(k);
      disc(g, cx, y + 31 * u, 25 * u, ok ? '#7dff9a' : '#4a4370');
      g.globalAlpha = ok ? 1 : 0.75;
      g.fillStyle = '#fff';
      g.fillText(KINDS[k].icon, cx, y + 42 * u);
      g.globalAlpha = 1;
    });
  }

  /** Barra hacia lo próximo que se podrá tragar. */
  nextThing(g, v, u) {
    const { p } = v;
    const n = this.game.next(p);
    const [x, y] = [v.x + 14 * u, v.y + 106 * u];
    g.fillStyle = 'rgba(18,15,38,0.86)';
    roundRect(g, x, y, 300 * u, 42 * u, 16 * u);
    g.fill();
    g.textAlign = 'left';
    if (!n) {
      g.fillStyle = '#7dff9a';
      g.font = `900 ${Math.round(20 * u)}px system-ui`;
      g.fillText('¡YA TE LO TRAGAS TODO!', x + 16 * u, y + 28 * u);
      return;
    }
    const kinds = Object.keys(KINDS);
    const before = KINDS[kinds[kinds.indexOf(n[0]) - 1]].need || 5;
    g.fillStyle = '#3a3360';
    roundRect(g, x + 14 * u, y + 13 * u, 150 * u, 16 * u, 8 * u);
    g.fill();
    g.fillStyle = '#7dff9a';
    roundRect(g, x + 14 * u, y + 13 * u, 150 * u * clamp((p.kg - before) / (n[1] - before), 0.04, 1), 16 * u, 8 * u);
    g.fill();
    g.fillStyle = '#fff';
    g.font = `${Math.round(27 * u)}px system-ui`;
    g.fillText(KINDS[n[0]].icon, x + 174 * u, y + 31 * u);
    g.font = `800 ${Math.round(19 * u)}px system-ui`;
    g.fillText(`${n[1]} kg`, x + 216 * u, y + 28 * u);
  }

  ladder(g, x, y, len, u, me) {
    g.fillStyle = 'rgba(18,15,38,0.7)';
    roundRect(g, x - 8 * u, y, 16 * u, len, 8 * u);
    g.fill();
    g.fillStyle = '#ffd23f';
    for (const f of this.game.course.forks) g.fillRect(x - 8 * u, y + len * (1 - f.to / L), 16 * u, (len * (f.to - f.from)) / L);
    g.font = `${Math.round(24 * u)}px system-ui`;
    g.textAlign = 'center';
    g.fillStyle = '#fff';
    g.fillText('⚖️', x, y + 6 * u);
    for (const p of [...this.game.players].sort((a) => (a === me ? 1 : -1))) {
      const yy = y + len * (1 - clamp(p.s / L, 0, 1));
      disc(g, x, yy, (p === me ? 14 : 10) * u, '#fff');
      disc(g, x, yy, (p === me ? 11 : 8) * u, p.color);
    }
  }

  mapHud(g, v, u) {
    let last = -1e9;
    for (const p of [...this.game.players].sort((a, b) => a.s - b.s)) {
      const o = this.game.course.at(p.s, p.x, p.r * 2 + 0.6);
      const [x, y0, z] = this.px(v, o.x, o.y, o.z);
      if (z > 1) continue;
      const y = last === -1e9 ? y0 : Math.min(y0, last - 24 * u); // que no se pisen los nombres
      last = y;
      label(g, `${p.name} · ${Math.round(p.kg)} kg`, x, y, 20 * u, p.color, 'center', 800);
    }
  }

  title(g, w, h, u, since) {
    g.globalAlpha = smooth(0, 0.4, since) * smooth(0, 0.3, PANORAMA - since);
    label(g, 'ROMERÍA DEL GOFIO', w / 2, h * 0.74 - 14 * u, 34 * u, '#ffe45c');
    label(g, 'LA PELLA MÁS GRANDE', w / 2, h * 0.74 + 92 * u, 100 * u, '#ffffff');
    label(g, 'Del monte a la plaza, empujando. Gana la que más pese.', w / 2, h * 0.74 + 142 * u, 30 * u, '#ffffff', 'center', 800);
    g.globalAlpha = 1;
  }

  steps(g, w, h, u, since) {
    const k = smooth(PANORAMA, PANORAMA + 0.4, since) * smooth(2.8, 3.3, this.game.phaseT);
    if (k <= 0) return;
    g.globalAlpha = k;
    g.fillStyle = 'rgba(10,8,22,0.55)';
    g.fillRect(0, 0, w, h);
    const steps = [
      ['👆', 'FROTA', 'fa, fa, fa: cada pasada empuja'],
      ['↗️', 'GIRA', 'pasada en diagonal, o inclina'],
      ['🟢', 'ARO VERDE', 'ya te cabe: ¡a tragar!'],
      ['🔴', 'ARO ROJO', 'aún no: te arranca trozos'],
      ['👵', 'RECETA', 'los tres dan 7 kg de regalo'],
    ];
    const cw = 292 * u;
    const gap = 16 * u;
    const x0 = w / 2 - (steps.length * (cw + gap) - gap) / 2;
    steps.forEach(([icon, a, b], i) => {
      const x = x0 + i * (cw + gap);
      const y = h * 0.34;
      g.fillStyle = 'rgba(18,15,38,0.95)';
      roundRect(g, x, y, cw, 230 * u, 26 * u);
      g.fill();
      g.textAlign = 'center';
      g.fillStyle = '#fff';
      g.font = `${Math.round(70 * u)}px system-ui`;
      g.fillText(icon, x + cw / 2, y + 88 * u);
      g.fillStyle = '#ffe45c';
      g.font = `900 ${Math.round(28 * u)}px system-ui`;
      g.fillText(a, x + cw / 2, y + 144 * u, cw - 20 * u);
      g.fillStyle = '#fff';
      g.font = `700 ${Math.round(20 * u)}px system-ui`;
      g.fillText(b, x + cw / 2, y + 182 * u, cw - 20 * u);
    });
    label(g, '⚖️ No gana la primera en llegar: gana LA PELLA QUE MÁS PESE', w / 2, h * 0.34 + 288 * u, 31 * u, '#fff', 'center', 800);
    g.globalAlpha = 1;
  }

  pickHud(g, w, h, u) {
    const game = this.game;
    label(g, 'LA PELLA MÁS GRANDE', w / 2, h * 0.11, 84 * u, '#ffe45c');
    label(g, `Vístete en el móvil · empieza en ${Math.max(0, Math.ceil(game.phaseT))}`, w / 2, h * 0.11 + 46 * u, 30 * u, '#fff', 'center', 800);
    if (!game.humans().length) label(g, 'Teclado: ← mago o maga · → pelo · E detalle · espacio listo', w / 2, h * 0.11 + 82 * u, 22 * u, '#fff', 'center', 700);
    const v = this.views[0];
    for (const p of game.players) {
      const o = game.course.at(p.s, p.x + 0.4);
      const [x, y] = this.px(v, o.x, o.y, o.z);
      const yy = Math.min(y + 70 * u, h - 104 * u);
      const gear = GEAR[p.look.gear];
      label(g, p.name, x, yy, 34 * u, p.color);
      label(g, `${SEXES[p.look.sex].name} · ${HAIRS[p.look.hair].name}`, x, yy + 31 * u, 22 * u, '#fff', 'center', 800);
      label(g, `${gear.icon} ${gear.name}`, x, yy + 59 * u, 20 * u, '#ffe45c', 'center', 800);
      if (p.ready) label(g, '✔ LISTA', x, yy + 90 * u, 24 * u, '#7dff9a');
    }
  }

  // -------------------------------------------------------------------- pesaje
  weighHud(g, w, h, u, t) {
    const game = this.game;
    const s = game.scale();
    // Las ya pesadas, a la izquierda y ordenadas.
    const done = game.queue.filter((_, i) => i < game.turn || (i === game.turn && game.stamped)).sort((a, b) => b.kg - a.kg);
    done.forEach((p, i) => {
      const [x, y] = [24 * u, (24 + i * 66) * u];
      g.fillStyle = 'rgba(18,15,38,0.88)';
      roundRect(g, x, y, 330 * u, 58 * u, 18 * u);
      g.fill();
      disc(g, x + 32 * u, y + 29 * u, 20 * u, p.color);
      g.textAlign = 'center';
      g.fillStyle = INK;
      g.font = `900 ${Math.round(23 * u)}px system-ui`;
      g.fillText(`${i + 1}ª`, x + 32 * u, y + 37 * u);
      g.textAlign = 'left';
      g.fillStyle = '#fff';
      g.font = `800 ${Math.round(23 * u)}px system-ui`;
      g.fillText(p.name, x + 64 * u, y + 38 * u, 120 * u);
      g.textAlign = 'right';
      g.fillStyle = '#ffe45c';
      g.font = `900 ${Math.round(27 * u)}px system-ui`;
      g.fillText(`${kilos(p.kg)} kg`, x + 316 * u, y + 39 * u);
    });
    if (!s) {
      const p = game.ranking()[0];
      const k = smooth(0, 0.4, FINALE - game.phaseT);
      g.globalAlpha = k;
      label(g, '¡LA PELLA MÁS GRANDE!', w / 2, h * 0.89, 58 * u, '#ffe45c');
      label(g, `${p.name} · ${kilos(p.kg)} kg`, w / 2, h * 0.89 + 68 * u, (62 + Math.sin(t * 8) * 3) * u, p.color);
      g.globalAlpha = 1;
      return;
    }
    const { p } = s;
    // De qué está hecha, sumando.
    const x = w - 384 * u;
    s.lines.forEach(([k, v], i) => {
      const y = (24 + i * 60) * u;
      g.fillStyle = 'rgba(18,15,38,0.88)';
      roundRect(g, x, y, 360 * u, 52 * u, 16 * u);
      g.fill();
      g.textAlign = 'left';
      g.fillStyle = '#fff';
      g.font = `800 ${Math.round(23 * u)}px system-ui`;
      const extra = k === 'comida' ? ` ×${p.stats.food}` : k === 'cosas' ? ` ×${p.stats.things}` : k === 'recetas' ? ` ×${p.recipes}` : '';
      g.fillText(`${PARTS[k][0]} ${PARTS[k][1]}${extra}`, x + 16 * u, y + 34 * u, 230 * u);
      g.textAlign = 'right';
      g.fillStyle = '#7dff9a';
      g.fillText(`+${kilos(v)}`, x + 344 * u, y + 34 * u);
    });
    label(g, `LA PELLA DE ${p.name.toUpperCase()}`, w / 2, h * 0.84, 40 * u, p.color);
    const pop = s.done ? 1 + Math.max(0, 0.25 - (s.t - 3.5)) * 1.4 : 1;
    label(g, `${kilos(s.kg)} kg`, w / 2, h * 0.84 + 88 * u, 92 * u * pop, s.done ? '#ffe45c' : '#fff');
    if (s.done && game.record && game.turn) label(g, '¡SE PONE PRIMERA!', w / 2, h * 0.84 - 52 * u, 40 * u, '#7dff9a');
  }
}

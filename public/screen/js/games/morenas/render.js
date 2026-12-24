// Render de A por Morenas: poses de quien pesca, palo y lazo, morenas que
// ondulan, cámara (de frente para presentarlas, en alto para jugar) y marcador.
import * as THREE from '/vendor/three.module.js';
import { INK, clamp, label, roundRect } from '../common.js';
import { poseDance, poseRest, poseRun } from '../magos.js';
import { View3D } from '../view3d.js';
import { INTRO, MEET, ROUND, SCORE_T, SIZES } from './game.js';
import { PLACES, WATER, smooth } from './charcos.js';
import { EELS, Eel, bucket, buildFisher, buildPole, freeHeads, headGeo, solid } from './models.js';
import { Stage, THEMES } from './stage.js';

const HALF = Math.PI / 2;
const FRONT_Z = 3.4; // dónde posan cuando la cámara las mira de frente
const BIG = 1.16; // escala de las personas
const GO = '#3dff8a';
const NO = '#ff4d5e';
const V = Array.from({ length: 6 }, () => new THREE.Vector3());

export class Renderer extends View3D {
  constructor(game, stage2d) {
    super(stage2d);
    this.game = game;
    this.mat = solid();
    this.eels = new Map();
    this.show = new Map();
    this.players = game.players.map((p) => {
      const m = buildFisher(p.look, p.color, this.mat);
      m.root.scale.setScalar(BIG);
      const pole = buildPole(p.color, this.mat);
      // Aro de su color alrededor de cada una y de la morena que tiene a tiro.
      const ring = (r0, r1, a) => {
        const o = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 44).rotateX(-HALF), new THREE.MeshBasicMaterial({ color: new THREE.Color(p.color).multiplyScalar(1.25), transparent: true, opacity: a, depthWrite: false, fog: false }));
        o.renderOrder = 3;
        this.scene.add(o);
        return o;
      };
      const pail = new THREE.Group();
      const tub = new THREE.Mesh(bucket(p.color), this.mat);
      tub.castShadow = tub.receiveShadow = true;
      pail.add(tub);
      this.scene.add(m.root, pole.g, pail);
      return { p, m, pole, ring: ring(0.72, 0.92, 0.85), mark: ring(0.8, 1, 0.95), pail, full: [], tip: new THREE.Vector3(0, 2, 0), face: this.portrait(p) };
    });
  }

  dispose() {
    this.stage?.dispose();
    for (const e of this.eels.values()) e.dispose();
    super.dispose();
    freeHeads();
  }

  /** Foto de carné para el marcador. */
  portrait(p) {
    const s = new THREE.Scene();
    s.background = new THREE.Color(p.color).lerp(new THREE.Color('#ffffff'), 0.55);
    const m = buildFisher(p.look, p.color, this.mat);
    m.mouth.visible = false;
    const sun = new THREE.DirectionalLight('#fff4e0', 2.6);
    sun.position.set(-2, 3, 4);
    s.add(m.root, sun, new THREE.HemisphereLight('#ffffff', '#ffd9c0', 1.8));
    const cam = new THREE.PerspectiveCamera(20, 1, 0.1, 20);
    cam.position.set(0.7, 2.05, 3.7);
    cam.lookAt(0, 1.98, 0);
    this.gl.setPixelRatio(1);
    this.gl.setSize(160, 160, false);
    this.gl.setRenderTarget(null);
    this.gl.render(s, cam);
    const c = document.createElement('canvas');
    c.width = c.height = 160;
    c.getContext('2d').drawImage(this.canvas, 0, 0, 160, 160);
    m.dispose();
    return c;
  }

  // ------------------------------------------------------------------ cámara
  fit(w, h) {
    const c = this.cam;
    c.fov = 30;
    c.aspect = w / h;
    c.updateProjectionMatrix();
    const dir = new THREE.Vector3(0, Math.sin(0.62), Math.cos(0.62));
    const v = V[0];
    let dist = 30;
    let shift = 0;
    const place = () => {
      this.look = new THREE.Vector3(0, 0, shift);
      c.position.copy(this.look).addScaledVector(dir, dist);
      c.lookAt(this.look);
      c.updateMatrixWorld();
    };
    // Todo el charco a lo ancho, los baldes abajo y el sitio asomando arriba.
    for (let i = 0; i < 70; i++) {
      place();
      const x = Math.max(v.set(13.2, 0.6, 2).project(c).x, v.set(9.4, 0.6, 8).project(c).x);
      const lo = v.set(0, 0.9, 8.6).project(c).y;
      const hi = v.set(0, 2.6, -10.5).project(c).y;
      shift -= (lo + 0.86) * 3; // los baldes, pegados abajo: lo que sobre, para el paisaje
      dist *= 1 + (Math.max(x / 0.98, (hi - lo) / 1.55) - 1) * 0.5;
    }
    place();
    this.home = c.position.clone();
  }

  get front() {
    const g = this.game;
    return g.phase === 'score' || g.phase === 'results' || (g.phase === 'intro' && g.roundN === 0 && INTRO[0] - g.phaseT < MEET);
  }

  poseCamera(t) {
    const g = this.game;
    const c = this.cam;
    if (this.front) {
      const half = Math.max(3.4, this.players.length * 1.35 + 0.5);
      const d = half / (Math.tan((15 * Math.PI) / 180) * c.aspect);
      const k = g.phase === 'intro' ? smooth(0, MEET, INTRO[0] - g.phaseT) : 0.6;
      c.position.set((k - 0.5) * 2.6, 3.1, FRONT_Z + Math.max(d, 7) + (1 - k) * 0.8);
      c.lookAt(0, 1.85, FRONT_Z);
      return;
    }
    // Entrada de ronda: baja desde el pueblo hasta el charco.
    const dur = INTRO[g.roundN] - (g.roundN ? 0 : MEET);
    const k = g.phase === 'intro' ? smooth(0, 2.2, dur - g.phaseT) : 1;
    c.position.copy(this.home);
    c.position.x += (1 - k) * 8 + Math.sin(t * 0.25) * 0.12;
    c.position.y -= (1 - k) * 9;
    c.position.z -= (1 - k) * 3;
    if (g.shake > 0) {
      c.position.x += (Math.random() - 0.5) * g.shake * 0.45;
      c.position.y += (Math.random() - 0.5) * g.shake * 0.45;
    }
    V[0].copy(this.look);
    V[0].z -= (1 - k) * 7;
    V[0].y += (1 - k) * 2;
    c.lookAt(V[0]);
  }

  // ------------------------------------------------------------------- poses
  poseFisher(q, i, t, dt, front) {
    const { p, m, pole, ring } = q;
    const game = this.game;
    const n = this.players.length;
    const [aL, aR] = m.arms;
    const f = front ? 0 : p.face;
    const x = front ? (i - (n - 1) / 2) * 2.75 : p.x;
    const z = front ? FRONT_Z : p.z;
    const dir = V[1].set(Math.sin(f), 0, Math.cos(f));
    m.root.position.set(x, 0.12, z);
    m.root.rotation.set(0, f, 0);
    m.mouth.visible = false;
    const tip = V[2];
    let quick = 12;
    let loop = 0.36;
    let holdBack = false;
    const v = Math.hypot(p.vx, p.vz);
    const grab = () => {
      // Las dos manos al palo.
      aR.arm.rotation.set(-1.0, 0, -0.1);
      aR.fore.rotation.set(-0.75, 0, 0);
      aL.arm.rotation.set(-0.75, 0, 0.35);
      aL.fore.rotation.set(-1.1, 0, 0);
    };
    tip.set(x, 0, z).addScaledVector(dir, 1.75);
    tip.y = 2.75 + Math.sin(t * 2.2 + i) * 0.08;

    if (front) {
      const won = game.phase !== 'intro' && p.round === Math.max(...game.players.map((o) => o.round)) && p.round > 0;
      if (won) {
        poseDance(m, t + i * 0.3);
        m.mouth.visible = true;
      } else {
        poseRest(m);
        m.body.position.y = Math.abs(Math.sin(t * 2.4 + i * 1.3)) * 0.05;
        m.head.rotation.z = Math.sin(t * 1.7 + i) * 0.1;
        if (game.phase !== 'intro') m.head.rotation.x = 0.25;
        aL.arm.rotation.set(-0.2, 0, -0.75); // en jarras
        aL.fore.rotation.set(-0.3, 0, 1.7);
      }
      aR.arm.rotation.set(-1.15, 0, 0.25);
      aR.fore.rotation.set(-0.7, 0, 0);
      tip.set(x + 0.62, 3.35, z + 0.55);
      quick = 30;
    } else if (p.state === 'lucha' && p.eel) {
      const e = p.eel;
      const go = e.fight.go;
      const tug = clamp(1 - (game.time - p.tugAt) / 0.3, 0, 1);
      poseRest(m);
      m.legs[0].leg.rotation.set(-0.7, 0, -0.12);
      m.legs[1].leg.rotation.set(0.45, 0, 0.12);
      m.legs[0].shin.rotation.x = 0.35;
      m.body.rotation.x = -0.16 - tug * 0.4 + (go ? 0 : Math.sin(t * 34) * 0.05 + 0.12);
      m.body.position.y = -0.08;
      m.head.rotation.x = 0.1 - tug * 0.3;
      aR.arm.rotation.set(-1.25, 0, -0.1);
      aR.fore.rotation.set(-0.3, 0, 0);
      // El otro brazo tira de la cuerda hacia atrás.
      aL.arm.rotation.set(-1.05 + tug * 1.9, 0, -0.25 - tug * 0.3);
      aL.fore.rotation.set(-0.9 - tug * 0.7, 0, 0);
      m.mouth.visible = tug > 0.1 || !go;
      const E = this.eels.get(e.id);
      if (E) tip.copy(E.out[2]);
      loop = EELS[e.k].r * (1.75 - 0.35 * tug);
      quick = 60;
      holdBack = true;
    } else if (p.state === 'lanza') {
      const k = 1 - p.t / 0.2;
      poseRest(m);
      m.upper.rotation.x = 0.35;
      m.legs[0].leg.rotation.x = -0.6;
      m.legs[1].leg.rotation.x = 0.4;
      grab();
      aR.arm.rotation.x = -1.5;
      aR.fore.rotation.x = -0.2;
      const g = p.target;
      if (g) tip.set(g.x, WATER + 0.55, g.z);
      else tip.set(x, WATER, z).addScaledVector(dir, 2.3);
      loop = 0.5;
      quick = 10 + k * 40;
    } else if (p.state === 'culo') {
      // Coletazo: de culo al agua, con las piernas por el aire.
      const u = 1 - p.t / p.t0;
      const fall = smooth(0, 0.2, u) * smooth(1, 0.82, u);
      poseRest(m);
      m.root.position.addScaledVector(dir, -fall * 0.7);
      m.body.position.y = -0.52 * fall + Math.sin(Math.min(1, u * 4) * Math.PI) * 0.55;
      m.body.rotation.x = -0.55 * fall;
      m.legs.forEach(({ leg }, j) => leg.rotation.set(-1.35 * fall + Math.sin(t * 20 + j * 3) * 0.25 * fall, 0, j ? 0.4 : -0.4));
      m.head.rotation.set(-0.2, Math.sin(u * 26) * 0.5 * (1 - u), Math.sin(t * 7) * 0.25);
      m.arms.forEach(({ arm }, j) => arm.rotation.set(-0.5 + Math.sin(t * 22 + j * 2) * 0.5, 0, (j ? 1 : -1) * 1.9));
      m.mouth.visible = true;
      tip.set(x, 1.6, z).addScaledVector(dir, 1.4);
    } else if (p.state === 'pata') {
      // Mordisco: a la pata coja, gritando.
      const hop = Math.abs(Math.sin(t * 11));
      poseRest(m);
      m.body.position.y = hop * 0.42;
      m.body.rotation.set(-0.12, Math.sin(t * 5.5) * 0.7, Math.sin(t * 11) * 0.12);
      m.legs[1].leg.rotation.set(-1.65, 0, 0.1);
      m.legs[1].shin.rotation.x = 0.5;
      m.arms.forEach(({ arm, fore }, j) => {
        arm.rotation.set(-2.7 + Math.sin(t * 26 + j * 2) * 0.4, 0, (j ? 1 : -1) * 0.5);
        fore.rotation.x = -0.3;
      });
      m.head.rotation.x = -0.35;
      m.mouth.visible = true;
      tip.set(x + dir.z * 0.9, 2.9, z - dir.x * 0.9);
    } else if (p.state === 'bien') {
      poseRest(m);
      m.body.position.y = Math.abs(Math.sin(t * 9)) * 0.16;
      m.mouth.visible = true;
      aR.arm.rotation.set(-2.6, 0, 0.1);
      aR.fore.rotation.x = -0.25;
      aL.arm.rotation.set(-2.7 + Math.sin(t * 16) * 0.3, 0, -0.45);
      tip.set(x, 4.1, z).addScaledVector(dir, 1.5);
      quick = 14;
    } else {
      const amp = clamp(v / 5, 0, 1);
      poseRun(m, p.run * 1.9, amp);
      if (amp < 0.15) m.body.position.y = Math.sin(t * 2.4 + i) * 0.02;
      grab();
      const hint = game.hint(p);
      if (hint === 'ya' || hint === 'quieta') {
        // Al acecho: agachada y con el palo por delante.
        m.upper.rotation.x = 0.4;
        m.head.rotation.x = -0.25;
        tip.set(x, 1.75 + Math.sin(t * 6) * 0.05, z).addScaledVector(dir, 2.1);
      }
      if (game.time - (p.kickAt ?? -9) < 0.3) m.legs[1].leg.rotation.x = -1.5;
    }
    m.root.updateMatrixWorld(true);
    q.tip.lerp(tip, Math.min(1, dt * quick));
    const hand = aR.fore.localToWorld(V[3].set(0, -0.34, 0));
    pole.g.position.copy(hand);
    pole.g.lookAt(q.tip);
    const len = Math.max(0.6, hand.distanceTo(q.tip));
    pole.stick.position.z = -0.55;
    pole.stick.scale.set(1, 1, len + 0.58);
    pole.loop.position.z = len + (holdBack ? 0 : loop * 0.8);
    pole.loop.scale.setScalar(loop);
    if (holdBack) {
      // El lazo, ceñido al cuello.
      const E = this.eels.get(p.eel.id);
      pole.loop.position.z = len;
      if (E) {
        pole.loop.parent.updateMatrixWorld(true);
        pole.loop.lookAt(E.out[0]);
      }
    } else pole.loop.rotation.set(HALF * 0.75, 0, 0);
    // La cuerda: de la mano que tira hasta el lazo.
    const other = front ? V[4].set(0.05, -0.05, 0.1) : pole.g.worldToLocal(aL.fore.localToWorld(V[4].set(0, -0.34, 0)));
    const end = V[5].set(0, 0, len);
    pole.cord.position.copy(other);
    pole.cord.scale.set(0.02, 0.02, other.distanceTo(end));
    pole.cord.lookAt(pole.g.localToWorld(end));
    ring.position.set(x, WATER + 0.04, z);
    ring.visible = !front;
    // Baldes.
    const b = p.bucket;
    q.pail.visible = !front || game.phase !== 'intro';
    if (front) q.pail.position.set(x + 0.95, WATER - 0.1, z + 0.75);
    else q.pail.position.set(b.x, this.stage.h(b.x, b.z) - 0.05, b.z);
    q.pail.scale.setScalar(front ? 0.72 : 1);
    q.pail.rotation.z = Math.sin(t * 30) * 0.05 * clamp(1 - (game.time - (p.gotAt ?? -9) - 1.4) * 2, 0, 1) * (game.time - (p.gotAt ?? -9) > 1.4 ? 1 : 0);
    this.fill(q, t);
  }

  /** Las cabezas de las que ya están en el balde, con cara de pocos amigos. */
  fill(q, t) {
    const list = q.p.catches;
    if (list.length < q.full.length) for (const o of q.full.splice(0)) o.removeFromParent();
    while (q.full.length < Math.min(9, list.length)) {
      const j = q.full.length;
      const k = list[list.length - 1 - (list.length - 1 - j)];
      const o = new THREE.Group();
      const [top, low] = headGeo(k);
      o.add(new THREE.Mesh(top, this.mat), new THREE.Mesh(low, this.mat));
      o.children[1].position.y = -0.2;
      o.userData = { k, a: j * 2.4, r: j ? 0.42 : 0 };
      o.scale.setScalar(EELS[k].head * (k === 2 ? 0.62 : 0.72));
      q.full.push(o);
      q.pail.add(o);
    }
    q.full.forEach((o, j) => {
      const { a, r } = o.userData;
      o.position.set(Math.cos(a) * r, 1.12 + Math.sin(t * 3 + j * 1.7) * 0.07, Math.sin(a) * r);
      o.rotation.set(-0.45, Math.sin(t * 1.3 + j) * 0.5 + Math.cos(a) * r, 0);
      o.children[1].rotation.x = 0.3 + Math.sin(t * 5 + j * 2) * 0.2;
    });
  }

  poseEel(m, t, dt) {
    let e = this.eels.get(m.id);
    if (!e) {
      e = new Eel(m.k, this.mat);
      e.y = 0.3;
      const a = m.hole ? [-m.hole.dx, -m.hole.dz] : [-Math.sin(m.a), -Math.cos(m.a)];
      e.lay(m.x, 0.3, m.z, a[0], 0, a[1]);
      this.eels.set(m.id, e);
      this.scene.add(e.group);
    }
    e.seen = true;
    const E = EELS[m.k];
    const k = Math.min(1, dt * 12);
    const look = V[0].set(Math.sin(m.a), 0.06, Math.cos(m.a));
    e.group.visible = m.mode !== 'burbujas' || m.k === 2;
    const hole = m.hole && ['burbujas', 'fuera', 'dentro'].includes(m.mode);
    if (hole) {
      const h = m.hole;
      const y = m.up ? WATER + 0.3 + E.r * 0.9 : 0.38 + E.r * 0.4;
      e.y += (y + Math.sin(t * 2.3 + m.sway) * 0.05 - e.y) * k;
      // De la cabeza a la boca del agujero y, dentro, hacia abajo.
      const pts = [[m.x, e.y, m.z], [m.x - h.dx * 0.2 * m.ext, e.y - 0.05, m.z - h.dz * 0.2 * m.ext], [h.x + h.dx * 0.3, 0.42, h.z + h.dz * 0.3], [h.x - h.dx * 0.5, 0.3, h.z - h.dz * 0.5], [h.x - h.dx * 0.6, -9, h.z - h.dz * 0.6]];
      let s = 0;
      let at = 0;
      const seg = (j) => Math.hypot(...pts[j].map((c, n) => pts[j + 1][n] - c));
      let len = seg(0);
      e.pts.forEach((o, i) => {
        while (i * e.gap > s + len && at < 3) {
          s += len;
          len = seg(++at) || 0.001;
        }
        const u = (i * e.gap - s) / (len || 1);
        o.set(...pts[at].map((c, n) => c + (pts[at + 1][n] - c) * u));
      });
      e.skin(t, { amp: 0.07 * m.ext, speed: 5, waves: 1, open: 0.25 + Math.max(0, Math.sin(t * 3.4 + m.sway)) * 0.45, dir: look });
      return;
    }
    if (m.mode === 'lucha') {
      const go = m.fight.go;
      e.y += (WATER + 0.55 + E.r - e.y) * k;
      const j = go ? 0 : 0.16;
      e.drag(m.x + Math.sin(t * 43) * j, e.y + Math.sin(t * 37) * j, m.z + Math.cos(t * 41) * j);
      for (let i = 4; i < e.pts.length; i++) e.pts[i].y += ((go ? 0.4 : WATER + 0.2 + Math.sin(t * 21 - i * 0.5) * 0.55) - e.pts[i].y) * Math.min(1, dt * 7);
      e.skin(t, { amp: (go ? 0.1 : 0.5) * (0.6 + E.r), speed: go ? 4 : 24, waves: go ? 1 : 1.7, open: go ? 0.35 : 0.95, dir: look });
      return;
    }
    if (m.mode === 'pega') {
      // Gira y le cruza la cara con la cola.
      const v = m.victim;
      const u = 1 - m.t / m.t0;
      const back = Math.atan2(m.x - v.x, m.z - v.z);
      const side = Math.cos(u * Math.PI) * 1.9;
      const [hx, hz] = [Math.sin(back), Math.cos(back)];
      e.pts.forEach((o, i) => {
        const w = i / (e.pts.length - 1);
        const far = 2.1 * (1 - w * 0.86);
        o.set(v.x + hx * far + hz * side * w, WATER + Math.sin(w * HALF) * 1.55, v.z + hz * far - hx * side * w);
      });
      e.skin(t, { amp: 0.08, open: 0.7, dir: look });
      return;
    }
    if (m.mode === 'muerde') {
      const v = this.players.find((q) => q.p === m.victim);
      const at = v.m.legs[1].shin.localToWorld(V[1].set(0, -0.2, 0.06));
      e.drag(at.x, at.y, at.z);
      for (let i = 1; i < e.pts.length; i++) e.pts[i].y = Math.max(0.35, e.pts[i].y - dt * 5);
      e.y = at.y;
      e.skin(t, { amp: 0.35 * (0.5 + E.r), speed: 26, waves: 1.8, open: 0.15 + Math.abs(Math.sin(t * 18)) * 0.25 });
      return;
    }
    if (m.mode === 'cuelga' || m.mode === 'vuela') {
      let at;
      if (m.mode === 'cuelga') at = V[1].copy(this.players.find((q) => q.p === m.owner).tip);
      else {
        const u = 1 - m.t / m.t0;
        const b = m.owner.bucket;
        if (!e.from) e.from = e.pts[0].clone();
        at = V[1].set(e.from.x + (b.x - e.from.x) * u, e.from.y + (1.4 - e.from.y) * u + Math.sin(u * Math.PI) * 2.6, e.from.z + (b.z - e.from.z) * u);
        if (u > 0.78) for (const o of e.pts) o.lerp(at, 0.3);
      }
      const o = V[2].copy(e.pts[0]).lerp(at, m.mode === 'cuelga' ? Math.min(1, dt * 16) : 1);
      e.drag(o.x, o.y, o.z);
      for (let i = 1; i < e.pts.length; i++) e.pts[i].y = Math.max(0.5, e.pts[i].y - dt * 9);
      e.y = o.y;
      e.skin(t, { amp: 0.22 * (0.6 + E.r), speed: 15, waves: 1.5, open: 0.8 + Math.sin(t * 20) * 0.2 });
      return;
    }
    // Nadando: a ratos por debajo, a ratos con la cabeza fuera.
    e.y += ((m.up ? WATER + 0.2 + E.r * 0.8 : 0.36) - e.y) * Math.min(1, dt * 8);
    e.drag(m.x, e.y, m.z);
    for (let i = 3; i < e.pts.length; i++) e.pts[i].y += ((m.up ? 0.5 : 0.34) - e.pts[i].y) * Math.min(1, dt * 6);
    e.skin(t, { amp: 0.24 * (0.55 + E.r), speed: m.mode === 'suelta' ? 15 : 8, waves: 1.6, open: m.mode === 'suelta' ? 0.7 : 0.25, dir: look });
  }

  /** Aros en el agua (los pinta el shader): cabezas fuera y gente andando. */
  ripples() {
    const rs = this.stage.rings;
    let i = 0;
    const put = (x, z, r, w) => i < rs.length && rs[i++].set(x, z, r, w);
    for (const p of this.game.players) put(p.x, p.z, 0.75, 0.45);
    for (const m of this.game.eels) if (m.up || m.mode === 'burbujas') put(m.x, m.z, 0.45 + m.k * 0.28, 1);
    while (i < rs.length) rs[i++].set(0, 0, 0, 0);
  }

  // -------------------------------------------------------------- fotograma
  render(g, w, h) {
    const game = this.game;
    const dt = this.frame();
    if (this.place !== game.place) {
      this.place = game.place;
      this.stage?.dispose();
      this.stage = new Stage(game, this.u);
      this.scene.add(this.stage.group);
      this.light(THEMES[game.place.id]);
    }
    this.resize(w, h);
    const t = game.time;
    this.u.uTime.value = t;
    const front = this.front;
    this.stage.update(t, game, front);
    for (const e of this.eels.values()) e.seen = false;
    for (const m of game.eels) if (!m.gone) this.poseEel(m, t, dt);
    for (const [id, e] of this.eels) {
      if (e.seen) continue;
      e.dispose();
      this.eels.delete(id);
    }
    this.players.forEach((q, i) => {
      this.poseFisher(q, i, t, dt, front);
      const st = game.hint(q.p);
      const m = st === 'ya' || st === 'quieta' ? game.best(q.p) : null;
      q.mark.visible = !!m;
      if (!m) return;
      const s = (st === 'ya' ? 1 + Math.sin(t * 14) * 0.12 : 0.85) * (0.75 + m.k * 0.32) * (1 + i * 0.07);
      q.mark.position.set(m.x, WATER + 0.05, m.z);
      q.mark.scale.setScalar(s);
      q.mark.material.opacity = st === 'ya' ? 1 : 0.35;
    });
    this.ripples();
    this.drawDust(game.particles);
    this.poseCamera(t);
    this.compose();
    g.clearRect(0, 0, w, h);
    this.hud(g, w, h, t, dt, front);
  }

  // ---------------------------------------------------------------- marcador
  hud(g, w, h, t, dt, front) {
    const game = this.game;
    const u = Math.min(w / 1600, h / 900);
    if (game.phase === 'results') return;
    if (game.phase === 'score') return this.score(g, w, h, u);
    if (!front) {
      this.boxes = [];
      const late = game.banner;
      if (late?.long && t - late.t < 1.9) this.boxes.push([w / 2 - 330 * u, h * 0.15, 660 * u, h * 0.16]);
      for (const { p } of this.players) {
        // Los puntos de este charco, en su balde.
        const [x, y] = this.at(p.bucket.x, 0.95, p.bucket.z + 0.8, w, h);
        label(g, String(p.round), x, y + 52 * u, 40 * u, '#fff');
      }
      if (game.phase === 'play') {
        for (const m of game.eels) this.badge(g, m, w, h, u, t);
        for (const q of this.players) this.bubble(g, q, w, h, u, t);
      } else for (const { p } of this.players) this.tag(g, p, w, h, u);
      for (const q of game.popups) {
        if (this.pulling(q.at)) continue; // sale dentro de su cartel
        const f = q.t / q.t0;
        const [x, y] = this.at(q.at.x, (q.at.y || 0) + (q.at.stats ? 3.4 : 2.3), q.at.z, w, h);
        g.globalAlpha = Math.min(1, f * 4);
        g.font = `900 ${Math.round(29 * u)}px system-ui`;
        const half = g.measureText(q.text).width / 2 + 8 * u;
        const cx = clamp(x, half + 8 * u, w - half - 8 * u);
        const cy = this.free(cx - half, Math.max(122 * u, y - 24 * u - (1 - f) * 22 * u), half * 2, 34 * u, u);
        label(g, q.text, cx, cy + 27 * u, 29 * u * (1 + Math.max(0, f - 0.85) * 2), q.color);
        g.globalAlpha = 1;
      }
      this.cards(g, w, u, dt);
      if (game.phase === 'play') this.clock(g, w, h, u, t);
    }
    if (game.phase === 'intro') this.intro(g, w, h, u, front);
    const b = game.banner;
    const len = b?.long ? 1.9 : 0.85;
    if (b && t - b.t < len) {
      const f = (t - b.t) / len;
      g.globalAlpha = Math.min(1, (1 - f) * 3);
      const size = h * (b.long ? 0.095 : b.text.length > 3 ? 0.13 : 0.24);
      const y = b.long ? h * 0.25 : h * 0.52;
      label(g, b.text, w / 2, y, size * (1 + Math.max(0, 0.2 - f) * 1.6), b.color || '#ffc312');
      if (b.sub) label(g, b.sub, w / 2, y + 44 * u, 32 * u, '#fff', 'center', 800);
      g.globalAlpha = 1;
    }
  }

  /** Primer hueco libre para un cartel, de y hacia arriba (o hacia abajo si no cabe). */
  free(x, y, bw, bh, u) {
    const hit = (t) => this.boxes.find((b) => x < b[0] + b[2] && x + bw > b[0] && t < b[1] + b[3] && t + bh > b[1]);
    let top = y;
    for (let i = 0, b; i < 6 && (b = hit(top)); i++) top = b[1] - bh - 3 * u;
    if (top < 104 * u) for (let i = 0, b; i < 6 && ((top = Math.max(top, 104 * u)), (b = hit(top))); i++) top = b[1] + b[3] + 3 * u;
    this.boxes.push([x, top, bw, bh]);
    return top;
  }

  tag(g, p, w, h, u) {
    const [x, y] = this.at(p.x, 2.95, p.z, w, h);
    label(g, p.name, x, y, 21 * u, p.color, 'center', 800);
  }

  /** Cartel con lo que vale: vivo con la cabeza fuera, apagado si está escondida. */
  badge(g, m, w, h, u, t) {
    if (['vuela', 'cuelga', 'pega', 'muerde'].includes(m.mode) || m.holders.length) return;
    if (m.mode === 'burbujas' && m.k < 2) return;
    const e = this.eels.get(m.id);
    if (!e) return;
    const on = m.up;
    const [x, y0] = this.at(m.x, e.y + EELS[m.k].head * 1.4, m.z, w, h);
    const r = [19, 25, 38][m.k] * u * (on ? 1 + Math.max(0, 0.25 - (t - m.upAt)) * 2 : 0.8);
    const y = y0 - r * 1.35 - (on ? Math.abs(Math.sin(t * 5)) * 5 * u : 0);
    if (on) this.boxes.push([x - r * 1.2, y - r * 1.2, r * 2.4, r * 2.8]);
    g.globalAlpha = on ? 1 : 0.5;
    g.fillStyle = INK;
    g.beginPath();
    g.moveTo(x - r * 0.5, y + r * 0.7);
    g.lineTo(x, y + r * 1.55);
    g.lineTo(x + r * 0.5, y + r * 0.7);
    g.arc(x, y, r * 1.16, 0, 7);
    g.fill();
    g.fillStyle = on ? EELS[m.k].tag : '#8f8aa6';
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
    g.fillStyle = '#fff';
    g.font = `900 ${Math.round(r * 1.5)}px system-ui`;
    g.textAlign = 'center';
    g.lineWidth = r * 0.22;
    g.strokeStyle = INK;
    g.strokeText(SIZES[m.k].pts, x, y + r * 0.54);
    g.fillText(SIZES[m.k].pts, x, y + r * 0.54);
    if (m.mode === 'suelta') label(g, '¡SUELTA!', x, y - r * 1.5, 21 * u, '#fff');
    g.globalAlpha = 1;
  }

  /** ¿Está tirando de una morena? Entonces ya lleva cartel. */
  pulling(p) {
    return this.game.phase === 'play' && !!p.stats && ['tira', 'aguanta'].includes(this.game.hint(p));
  }

  /** Sobre cada una, lo que le toca hacer ahora. */
  bubble(g, q, w, h, u, t) {
    const { p } = q;
    const game = this.game;
    const st = game.hint(p);
    if (st !== 'tira' && st !== 'aguanta') {
      const [x, y] = this.at(p.x, 2.95, p.z, w, h);
      if (st === 'ya') this.pill(g, '¡LAZO!', x, this.free(x - 62 * u, y - 38 * u, 124 * u, 46 * u, u) + 32 * u, 25 * u * (1 + Math.sin(t * 14) * 0.06), p.color, INK);
      else if (!['culo', 'pata', 'bien'].includes(st)) this.tag(g, p, w, h, u);
      return;
    }
    const m = p.eel;
    const f = m.fight;
    const go = f.go;
    const hold = m.holders.find((o) => o.p === p);
    // Si son dos, cada una con su cartel, separados.
    // Si la morena queda detrás, el cartel va a los pies para no taparla.
    const under = m.z < p.z - 0.5;
    const [x, y0] = this.at(p.x, under ? 0.3 : 3.2, p.z + (under ? 0.7 : 0), w, h);
    const pop = 1 + Math.max(0, 0.16 - (f.dur - f.t)) * 2.2;
    const [bw, bh] = [186 * u * pop, 54 * u * pop];
    const said = game.popups.find((o) => o.at === p);
    const extra = said ? 26 * u : 0;
    const full = 54 * u + 38 * u + extra;
    const y = this.free(x - 98 * u, under ? Math.min(y0, h - full - 8 * u) : Math.max(y0 - full, 104 * u), 196 * u, full, u) + 5 * u;
    // Rabito y borde de su color: aunque se amontonen, se sabe de quién es cada uno.
    const [fx, fy] = this.at(p.x, 2.5, p.z, w, h);
    const mid = y + bh / 2;
    g.fillStyle = p.color;
    g.beginPath();
    g.moveTo(x - 13 * u, mid);
    g.lineTo(x + 13 * u, mid);
    g.lineTo(fx, fy);
    g.fill();
    roundRect(g, x - bw / 2 - 9 * u, y - 9 * u, bw + 18 * u, bh + 46 * u + extra, 21 * u);
    g.fill();
    g.fillStyle = INK;
    roundRect(g, x - bw / 2 - 5 * u, y - 5 * u, bw + 10 * u, bh + 38 * u + extra, 18 * u);
    g.fill();
    if (said) {
      g.fillStyle = said.color;
      g.textAlign = 'center';
      g.font = `900 ${Math.round(18 * u)}px system-ui`;
      g.fillText(said.text, x, y + bh + 50 * u, bw);
    }
    g.fillStyle = go ? GO : NO;
    roundRect(g, x - bw / 2, y, bw, bh, 14 * u);
    g.fill();
    // Lo que queda de fase.
    g.fillStyle = 'rgba(0,0,0,0.28)';
    g.fillRect(x - bw / 2 + 8 * u, y + bh - 10 * u, (bw - 16 * u) * clamp(f.t / f.dur, 0, 1), 5 * u);
    g.fillStyle = go ? '#06301a' : '#ffffff';
    g.textAlign = 'center';
    g.font = `900 ${Math.round((go ? 33 : 24) * u * pop)}px system-ui`;
    g.fillText(go ? '⬇ ¡TIRA!' : '✋ ¡AGUANTA!', x, y + bh * 0.62);
    // Tirones que faltan y lo que aguanta el lazo.
    const n = m.size.need;
    const cw = (bw - 8 * u) / n;
    for (let i = 0; i < n; i++) {
      g.fillStyle = i < m.done ? '#ffe45c' : 'rgba(255,255,255,0.22)';
      roundRect(g, x - bw / 2 + 4 * u + i * cw + 1.5 * u, y + bh + 6 * u, cw - 3 * u, 11 * u, 4 * u);
      g.fill();
    }
    // Fallos que aún aguanta el lazo: un aro por cada uno.
    g.lineWidth = 3 * u;
    g.strokeStyle = hold.grip === 1 ? NO : '#ffffff';
    for (let i = 0; i < hold.grip; i++) {
      g.beginPath();
      g.arc(x + (i - (hold.grip - 1) / 2) * 17 * u, y + bh + 25 * u, 4.5 * u, 0, 7);
      g.stroke();
    }
  }

  pill(g, text, x, y, size, bg, fg) {
    g.font = `900 ${Math.round(size)}px system-ui`;
    const bw = g.measureText(text).width + size;
    g.fillStyle = INK;
    roundRect(g, x - bw / 2 - 4, y - size - 4, bw + 8, size * 1.5 + 8, size * 0.8);
    g.fill();
    g.fillStyle = bg;
    roundRect(g, x - bw / 2, y - size, bw, size * 1.5, size * 0.75);
    g.fill();
    g.fillStyle = fg;
    g.textAlign = 'center';
    g.fillText(text, x, y + size * 0.12);
  }

  cards(g, w, u, dt) {
    const n = this.players.length;
    const [cw, hh, gap] = [262 * u, 72 * u, 14 * u];
    const top = Math.max(...this.players.map(({ p }) => p.score));
    this.players.forEach((q, i) => {
      const { p } = q;
      const left = i < Math.ceil(n / 2);
      const k = left ? i : i - n;
      const x = left ? 20 * u + k * (cw + gap) : w - 20 * u + k * (cw + gap) + gap;
      const y = 16 * u;
      g.fillStyle = 'rgba(18,15,38,0.82)';
      roundRect(g, x, y, cw, hh, 36 * u);
      g.fill();
      const r = 33 * u;
      const [fx, fy] = [x + 37 * u, y + hh / 2];
      g.save();
      g.beginPath();
      g.arc(fx, fy, r, 0, 7);
      g.clip();
      g.drawImage(q.face, fx - r, fy - r, r * 2, r * 2);
      g.restore();
      g.strokeStyle = p.color;
      g.lineWidth = r * 0.14;
      g.beginPath();
      g.arc(fx, fy, r, 0, 7);
      g.stroke();
      g.textAlign = 'left';
      g.fillStyle = '#fff';
      g.font = `800 ${Math.round(20 * u)}px system-ui`;
      g.fillText(`${top > 0 && p.score === top ? '👑 ' : ''}${p.name}`, x + 82 * u, y + 32 * u, cw - 145 * u);
      g.font = `700 ${Math.round(16 * u)}px system-ui`;
      g.fillStyle = '#b7b2d8';
      const many = p.stats.n[0] + p.stats.n[1] + p.stats.n[2];
      g.fillText(`${many} ${many === 1 ? 'morena' : 'morenas'}`, x + 82 * u, y + 55 * u);
      const cur = this.show.get(p.id) ?? { v: p.score, pop: 0 };
      if (cur.v !== p.score) Object.assign(cur, { v: p.score, pop: 1 });
      cur.pop = Math.max(0, cur.pop - dt * 2);
      this.show.set(p.id, cur);
      g.textAlign = 'right';
      g.font = `900 ${Math.round((34 + cur.pop * 12) * u)}px system-ui`;
      g.fillStyle = cur.pop > 0 ? '#ffe45c' : '#fff';
      g.fillText(p.score, x + cw - 22 * u, y + 49 * u);
    });
  }

  clock(g, w, h, u, t) {
    const game = this.game;
    const hurry = game.clock < 6;
    const y = 16 * u;
    g.fillStyle = hurry ? `rgba(200,20,50,${0.75 + 0.2 * Math.sin(t * 14)})` : 'rgba(18,15,38,0.82)';
    roundRect(g, w / 2 - 92 * u, y, 184 * u, 84 * u, 22 * u);
    g.fill();
    g.textAlign = 'center';
    g.fillStyle = '#fff';
    const last = game.clock <= 0;
    g.font = `900 ${Math.round((last ? 25 : 50) * u)}px system-ui`;
    g.fillText(last ? '¡LA ÚLTIMA!' : Math.min(ROUND, Math.ceil(game.clock)), w / 2, y + (last ? 42 : 50) * u);
    g.font = `800 ${Math.round(15 * u)}px system-ui`;
    g.fillStyle = '#b7b2d8';
    g.fillText(`CHARCO ${game.roundN + 1} DE ${PLACES.length}`, w / 2, y + 73 * u);
    if (game.players[0].keyboard) label(g, 'Flechas para correr · espacio: lazo y tirar', w / 2, y + 112 * u, 18 * u, '#fff', 'center', 700);
  }

  intro(g, w, h, u, front) {
    const game = this.game;
    const first = game.roundN === 0;
    if (front) {
      g.globalAlpha = smooth(0, 0.4, INTRO[0] - game.phaseT);
      label(g, 'A POR MORENAS', w / 2, h * 0.14, 96 * u, '#ffe45c');
      label(g, 'Palo, lazo y al charco', w / 2, h * 0.14 + 48 * u, 32 * u, '#fff', 'center', 800);
      this.names(g, w, h, u, (p) => [p.fisher.toUpperCase(), p.name]);
      g.globalAlpha = 1;
      return;
    }
    const since = INTRO[game.roundN] - (first ? MEET : 0) - game.phaseT;
    const k = smooth(0, 0.4, since) * smooth(2.7, 3.2, game.phaseT);
    if (k <= 0) return;
    g.globalAlpha = k;
    if (first) {
      const steps = [
        ['👀', 'ESPERA A LA CABEZA', 'acércate y no te embales', '#7fd8ff'],
        ['🪢', '¡LAZO!', 'pulsa cuando la saque', '#ffe45c'],
        ['⬇️', 'EN VERDE, TIRA', 'desliza hacia abajo. Rápido vale ×2', GO],
        ['✋', 'EN ROJO, AGUANTA', 'si tiras: mordisco o coletazo', '#ff8a94'],
      ];
      const [cw, gap] = [360 * u, 18 * u];
      steps.forEach(([icon, a, b, c], i) => {
        const x = w / 2 + (i - 2) * (cw + gap) + gap / 2;
        const y = h * 0.36;
        g.fillStyle = 'rgba(18,15,38,0.92)';
        roundRect(g, x, y, cw, 236 * u, 28 * u);
        g.fill();
        g.textAlign = 'center';
        g.fillStyle = '#fff';
        g.font = `${Math.round(74 * u)}px system-ui`;
        g.fillText(icon, x + cw / 2, y + 92 * u);
        g.font = `900 ${Math.round(28 * u)}px system-ui`;
        g.fillStyle = c;
        g.fillText(a, x + cw / 2, y + 150 * u, cw - 24 * u);
        g.font = `700 ${Math.round(21 * u)}px system-ui`;
        g.fillStyle = '#fff';
        g.fillText(b, x + cw / 2, y + 188 * u, cw - 24 * u);
      });
      const y = h * 0.36 + 292 * u;
      label(g, 'Pequeña 1  ·  Mediana 2  ·  ¡GRANDE 5!', w / 2, y, 36 * u, '#ffe45c');
      label(g, 'La grande se puede sacar entre dos', w / 2, y + 44 * u, 28 * u, '#fff', 'center', 800);
    }
    const y = first ? h * 0.2 : h * 0.4;
    label(g, `CHARCO ${game.roundN + 1}`, w / 2, y, 34 * u, '#ffe45c');
    label(g, game.place.name.toUpperCase(), w / 2, y + 66 * u, 70 * u, '#fff');
    label(g, game.place.where, w / 2, y + 104 * u, 28 * u, '#fff', 'center', 800);
    if (!first) label(g, game.place.tip, w / 2, y + 164 * u, 32 * u, '#ffe45c', 'center', 800);
    g.globalAlpha = 1;
  }

  /** Rótulos a los pies de cada una en los planos de frente. */
  names(g, w, h, u, info) {
    for (const { p, m } of this.players) {
      const [x] = this.at(m.root.position.x, 1, FRONT_Z, w, h);
      const y = h - 100 * u;
      const [a, b, c] = info(p);
      label(g, a, x, y, 32 * u, p.color);
      label(g, b, x, y + 34 * u, 25 * u, '#fff', 'center', 800);
      if (c) label(g, c, x, y + 66 * u, 23 * u, '#ffe45c', 'center', 800);
    }
  }

  score(g, w, h, u) {
    const game = this.game;
    const rank = game.ranking();
    g.globalAlpha = smooth(0, 0.35, SCORE_T - game.phaseT);
    label(g, game.roundN + 1 < PLACES.length ? `¡${game.place.name.toUpperCase()}, LIMPIO!` : '¡A CASA, QUE SUBE LA MAREA!', w / 2, h * 0.14, 64 * u, '#ffe45c');
    this.names(g, w, h, u, (p) => [`${rank.indexOf(p) + 1}ª ${p.name}`, p.fisher, `${p.score} ${p.score === 1 ? 'punto' : 'puntos'} (+${p.round})`]);
    g.globalAlpha = 1;
  }
}

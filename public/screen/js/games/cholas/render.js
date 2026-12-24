// Render de Cholazo Limpio: poses de abuelas y nietos, cholas con estela,
// cámara (de frente para presentarlas, desde atrás para jugar) y marcador.
import * as THREE from '/vendor/three.module.js';
import { INK, clamp, label, roundRect } from '../common.js';
import { View3D } from '../view3d.js';
import { BOSS_HP, INTRO, SCORE_T, SUPER_AT, mocking, mult, txt } from './game.js';
import { buildGranny, buildKid, chola, freeModel, mats } from './models.js';
import { GZ, PLACES, X, Z0, Z1 } from './places.js';
import { Stage, THEMES } from './stage.js';

const TRAIL = 18;
const DOTS = 32;
const POOL = 56; // cuatro ráfagas a la vez
const FRONT_Z = 11; // dónde posan cuando la cámara las mira de frente
const MEET = 4.6; // s de presentación
const HALF = Math.PI / 2;
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export class Renderer extends View3D {
  constructor(game, stage2d) {
    super(stage2d);
    this.game = game;
    this.M = mats();
    this.kids = new Map();
    this.show = new Map();
    this.players = game.players.map((p) => {
      const m = buildGranny(p.look, p.color, this.M);
      const aim = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 2.3).rotateX(-HALF), new THREE.MeshBasicMaterial({ map: this.sight(p.color), transparent: true, depthTest: false, depthWrite: false, fog: false }));
      aim.renderOrder = 4;
      // Flecha que bota sobre el nieto elegido.
      const pin = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.62, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: new THREE.Color(p.color).multiplyScalar(1.3), depthTest: false, transparent: true, fog: false }));
      pin.renderOrder = 5;
      this.scene.add(m.root, aim, pin);
      // Puntitos por donde irá la chola mientras se arrastra el dedo.
      const dots = new THREE.InstancedMesh(new THREE.CircleGeometry(0.21, 14).rotateX(-HALF), new THREE.MeshBasicMaterial({ color: new THREE.Color(p.color).multiplyScalar(1.1), depthTest: false, depthWrite: false, transparent: true, fog: false }), DOTS);
      dots.frustumCulled = false;
      dots.renderOrder = 4;
      this.scene.add(dots);
      return { p, m, pin, dots, sight: aim, shoe: chola(p.color), face: this.portrait(p) };
    });
    this.pool = Array.from({ length: POOL }, () => this.flyer());
  }

  dispose() {
    this.stage?.dispose();
    for (const { shoe } of this.players) shoe.dispose();
    super.dispose();
  }

  sight(color) {
    const c = document.createElement('canvas');
    c.width = c.height = 192;
    const g = c.getContext('2d');
    for (const [w, col] of [[22, 'rgba(18,10,30,0.85)'], [12, color]]) {
      g.strokeStyle = col;
      g.lineWidth = w;
      g.lineCap = 'round';
      g.beginPath();
      g.arc(96, 96, 64, 0, 7);
      g.stroke();
      for (let i = 0; i < 4; i++) {
        const [x, y] = [Math.cos(i * HALF), Math.sin(i * HALF)];
        g.beginPath();
        g.moveTo(96 + x * 44, 96 + y * 44);
        g.lineTo(96 + x * 82, 96 + y * 82);
        g.stroke();
      }
    }
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(96, 96, 8, 0, 7);
    g.fill();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  /** Foto de carné para el marcador. */
  portrait(p) {
    const s = new THREE.Scene();
    s.background = new THREE.Color(p.color).lerp(new THREE.Color('#ffffff'), 0.55);
    const m = buildGranny(p.look, p.color, this.M);
    m.arm.rotation.x = 0.1;
    const sun = new THREE.DirectionalLight('#fff4e0', 2.6);
    sun.position.set(-2, 3, 4);
    s.add(m.root, sun, new THREE.HemisphereLight('#ffffff', '#ffd9c0', 1.7));
    const cam = new THREE.PerspectiveCamera(20, 1, 0.1, 20);
    const y = 1.86 * m.tall;
    cam.position.set(0.9, y + 0.15, 4.1);
    cam.lookAt(0, y, 0);
    this.gl.setPixelRatio(1);
    this.gl.setSize(160, 160, false);
    this.gl.setRenderTarget(null);
    this.gl.render(s, cam);
    const c = document.createElement('canvas');
    c.width = c.height = 160;
    c.getContext('2d').drawImage(this.canvas, 0, 0, 160, 160);
    freeModel(m.root);
    return c;
  }

  flyer() {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.M.matte);
    mesh.castShadow = true;
    mesh.scale.setScalar(1.45);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL * 6), 3));
    const col = new Float32Array(TRAIL * 8);
    const idx = [];
    for (let i = 0; i < TRAIL; i++) {
      const a = (1 - i / (TRAIL - 1)) ** 1.4 * 0.7;
      col.set([1, 1, 1, a, 1, 1, 1, a], i * 8);
      if (i < TRAIL - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 4));
    g.setIndex(idx);
    const trail = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    trail.frustumCulled = mesh.visible = trail.visible = false;
    this.scene.add(mesh, trail);
    return { mesh, trail, id: 0, hist: [] };
  }

  // ------------------------------------------------------------------ cámara
  fit(w, h) {
    const c = this.cam;
    c.fov = 34;
    c.aspect = w / h;
    c.updateProjectionMatrix();
    const dir = new THREE.Vector3(0, Math.sin(0.66), Math.cos(0.66));
    const v = new THREE.Vector3();
    const pts = [[-X - 0.5, 0, Z1], [X + 0.5, 0, Z1], [-X, 0, Z0], [X, 0, Z0]];
    let dist = 24;
    let shift = 0;
    const place = () => {
      const look = new THREE.Vector3(0, 0, shift);
      c.position.copy(look).addScaledVector(dir, dist);
      c.lookAt(look);
      c.updateMatrixWorld();
    };
    for (let i = 0; i < 60; i++) {
      place();
      const x = Math.max(...pts.map((p) => Math.abs(v.set(...p).project(c).x)));
      const lo = v.set(0, 0, GZ + 0.7).project(c).y;
      const hi = v.set(0, 2.2, Z0 - 1).project(c).y;
      shift -= ((lo + hi) / 2 + 0.08) * 3;
      dist *= 1 + (Math.max(x / 0.97, (hi - lo) / 1.68) - 1) * 0.5;
    }
    place();
    this.home = c.position.clone();
    this.look = new THREE.Vector3(0, 0, shift);
  }

  /** ¿Toca plano de frente? */
  get front() {
    const g = this.game;
    return g.phase === 'score' || g.phase === 'results' || (g.phase === 'intro' && g.roundN === 0 && INTRO[0] - g.phaseT < MEET);
  }

  /** Rumbo en el suelo que, desde (x, y, z), se ve en la tele con ángulo `a`. */
  heading(x, y, z, a) {
    const c = this.cam;
    c.updateMatrixWorld();
    const v = new THREE.Vector3(x, y, z).project(c);
    v.x += (Math.sin(a) * 0.05) / c.aspect;
    v.y += Math.cos(a) * 0.05;
    v.unproject(c).sub(c.position);
    const k = (y - c.position.y) / v.y;
    return Math.atan2(c.position.z + v.z * k - z, c.position.x + v.x * k - x);
  }

  poseCamera(t) {
    const g = this.game;
    const c = this.cam;
    if (this.front) {
      const n = this.players.length;
      const half = Math.max(3.2, n * 1.18 + 0.4);
      const d = half / (Math.tan((17 * Math.PI) / 180) * c.aspect);
      const k = g.phase === 'intro' ? smooth(0, MEET, INTRO[0] - g.phaseT) : 0.6;
      c.position.set((k - 0.5) * 2.4, 1.9, FRONT_Z - Math.min(d, 8.4) - (1 - k) * 0.5);
      c.lookAt(0, 1.25, FRONT_Z);
      return;
    }
    // Entrada de ronda: baja desde arriba.
    const dur = INTRO[g.roundN] - (g.roundN ? 0 : MEET);
    const k = g.phase === 'intro' ? smooth(0, 1.8, dur - g.phaseT) : 1;
    c.position.copy(this.home);
    c.position.y += (1 - k) * 9;
    c.position.x += (1 - k) * 7 + Math.sin(t * 0.25) * 0.15;
    if (g.shake > 0) {
      c.position.x += (Math.random() - 0.5) * g.shake * 0.5;
      c.position.y += (Math.random() - 0.5) * g.shake * 0.5;
    }
    c.lookAt(this.look);
  }

  // ------------------------------------------------------------------- poses
  poseGranny(q, i, t, dt, front) {
    const { p, m, sight, pin, dots } = q;
    const game = this.game;
    const n = this.players.length;
    const e = Math.min(1, dt * 16);
    if (front) m.root.position.set((i - (n - 1) / 2) * -2.35, 0, FRONT_Z);
    else m.root.position.set(p.gx, 0, GZ);
    let yaw = front ? Math.PI : Math.atan2(p.aim.x - p.gx, p.aim.z - GZ);
    let arm = -2.95 + Math.sin(t * 5 + i) * 0.13; // amenaza con la chola en alto
    let fore = -0.45;
    let bend = 0;
    let hop = 0;
    let nod = Math.sin(t * 2.4 + i * 1.7) * 0.06;
    const since = game.time - p.threwAt;
    if (game.phase === 'play') {
      if (p.burst) {
        arm = m.arm.rotation.x + dt * 38; // molinillo
        fore = -0.1;
        bend = 0.2;
      } else if (since < 0.16) {
        arm = -3.9 + (since / 0.16) * 3;
        fore = -0.1;
        bend = 0.28;
      } else if (!p.hand) {
        arm = -1.6;
        bend = 0.15;
      }
    }
    if (p.mood > 0) hop = Math.abs(Math.sin(t * 9 + i)) * 0.24;
    if (p.mood < 0) {
      yaw += Math.sin(t * 17) * 0.12;
      nod = 0.3;
      if (front) arm = -0.4;
    } else if (front && game.phase !== 'intro' && p.mood > 0) arm = -3.2 + Math.sin(t * 12) * 0.35;
    // Al parar el molinillo, que no desenrosque todas las vueltas.
    if (!p.burst && Math.abs(m.arm.rotation.x) > 6) m.arm.rotation.x %= Math.PI * 2;
    const k = (since < 0.16 || p.burst) && !front ? 1 : e;
    m.arm.rotation.x += (arm - m.arm.rotation.x) * k;
    m.fore.rotation.x += (fore - m.fore.rotation.x) * k;
    m.upper.rotation.x += (bend - m.upper.rotation.x) * e;
    m.upper.rotation.y = Math.sin(t * 1.6 + i * 2) * 0.05;
    m.head.rotation.x = nod - bend * 0.4;
    m.head.rotation.y = Math.sin(t * 1.1 + i) * 0.1;
    m.body.position.y += (hop - m.body.position.y) * Math.min(1, dt * 24);
    if (this.wasFront !== front) m.root.rotation.y = yaw;
    m.root.rotation.y += Math.atan2(Math.sin(yaw - m.root.rotation.y), Math.cos(yaw - m.root.rotation.y)) * Math.min(1, dt * 9);
    m.shoe.visible = p.hand || front || p.burst || p.reloadT < 0.25;

    // Mira.
    const line = !front && p.line;
    dots.visible = !!line;
    if (line) {
      const n = Math.min(DOTS, line.pts.length >> 1);
      for (let k = 0; k < n; k++) {
        const o = line.pts[k * 2 + 1];
        this.dummy.position.set(o.x, 0.12, o.z);
        this.dummy.scale.setScalar(k === n - 1 ? 2.1 : 0.75 + 0.35 * Math.sin(k * 0.9 - t * 14));
        this.dummy.updateMatrix();
        dots.setMatrixAt(k, this.dummy.matrix);
      }
      dots.count = n;
      dots.instanceMatrix.needsUpdate = true;
    }
    // Mira en el suelo: a quién le va a caer el súper.
    const human = !p.isBot || p.keyboard;
    const vic = p.target;
    sight.visible = !front && !!vic && game.phase === 'play' && (!!p.burst || (human && p.charge >= SUPER_AT));
    if (sight.visible) {
      sight.position.set(vic.x, 0.09, vic.z);
      sight.rotation.y = t * 1.8;
      sight.scale.setScalar(1 + Math.sin(t * 9) * 0.07);
    }
    // Flecha que bota sobre el nieto al que le va a dar.
    const hit = (line && line.kid) || (sight.visible && human ? vic : null);
    pin.visible = !!hit;
    if (hit) {
      pin.position.set(hit.x, (hit.kind === 'mayor' ? 3.4 : 2.15) + hit.y + Math.abs(Math.sin(t * 6)) * 0.35, hit.z);
      pin.rotation.y = t * 3;
    }
  }

  poseKid(k, t, dt) {
    let q = this.kids.get(k.id);
    if (!q) {
      const color = k.owner?.color || '#ffd23f';
      const m = buildKid(k.kind, k.variant, color, this.M);
      const r = k.owner ? 0.46 : 0.85;
      const ring = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.14, 32).rotateX(-HALF), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, fog: false }));
      this.scene.add(m.root, ring);
      this.kids.set(k.id, (q = { m, ring, squash: 1 }));
    }
    q.seen = true;
    const { m, ring } = q;
    const v = Math.hypot(k.vx, k.vz);
    const { root, body, legs, arms } = m;
    root.visible = ring.visible = !this.front;
    root.position.set(k.x, k.y, k.z);
    root.rotation.y = k.face;
    ring.position.set(k.x, 0.05, k.z);
    const mock = mocking(k);
    ring.scale.setScalar(k.y > 0.1 ? 0.8 : mock ? 1.25 + Math.sin(t * 14) * 0.15 : 1);
    const ph = (k.run * (m.big ? 2.6 : 4.4)) / 1.2;
    const amp = Math.min(1, v / 2.4) * 0.95;
    const s = Math.sin(ph) * amp;
    legs[0].rotation.x = s;
    legs[1].rotation.x = -s;
    let armL = -s * 1.1;
    let armR = s * 1.1;
    let out = 0.2;
    let lean = Math.min(0.28, v * 0.045);
    let squash = 1;
    let roll = 0;
    body.position.y = (m.scooter ? 0.13 : 0) + Math.abs(Math.cos(ph)) * amp * 0.07;
    if (k.state === 'ay') {
      // Voltereta y sentado en el suelo.
      const u = 1.1 - k.t;
      lean = u < 0.5 ? -u * 12.6 : -0.45 + Math.sin(t * 18) * 0.06;
      if (u >= 0.5) {
        legs[0].rotation.x = legs[1].rotation.x = -1.35;
        body.position.y = -0.26;
      }
      armL = armR = -2.6 + Math.sin(t * 22) * 0.3;
      out = 0.6;
    } else if (k.state === 'huye') {
      armL = armR = -2.9 + Math.sin(t * 20) * 0.35;
      out = 0.35;
    } else if (k.y > 0.05) {
      armL = armR = -2.6;
      out = 0.7;
      legs[0].rotation.x = -0.7;
      legs[1].rotation.x = 0.5;
    } else if (k.state === 'agacha') {
      const peek = Math.sin(t * 2.2 + k.id) > 0.75;
      squash = peek ? 0.98 : 0.6;
      armL = armR = -0.9;
    } else if (k.state === 'para' && k.kind !== 'movil' && k.kind !== 'mayor') {
      // Burla: manos en la cabeza y meneo.
      armL = armR = -2.75;
      out = 0.55 + Math.sin(t * 15) * 0.25;
      roll = Math.sin(t * 10) * 0.2;
      lean = 0.1;
    }
    if (k.kind === 'movil' && k.state !== 'ay' && k.state !== 'huye') {
      armL = armR = -1.15;
      out = -0.28;
      lean = 0.12;
    }
    if (m.big && k.state !== 'ay' && k.state !== 'huye') {
      armL = armR = -1.05 + Math.sin(t * 24) * 0.05;
      out = -0.35;
    }
    if (m.scooter) {
      m.scooter.visible = k.state !== 'ay' && k.state !== 'huye';
      if (m.scooter.visible) {
        armL = armR = -1.25;
        out = 0;
        lean = 0.12;
        legs[0].rotation.x = 0;
        legs[1].rotation.x = Math.sin(t * 9) * 0.8;
        body.position.y = 0.13;
      } else body.position.y -= 0.13;
    }
    if (m.cape) m.cape.rotation.x = 0.25 + Math.min(1.1, v * 0.22) + Math.sin(t * 14) * 0.1;
    q.squash += (squash - q.squash) * Math.min(1, dt * 14);
    body.scale.set(1 + (1 - q.squash) * 0.35, q.squash, 1 + (1 - q.squash) * 0.35);
    body.rotation.set(lean, 0, roll);
    arms[0].rotation.set(armL, 0, -out);
    arms[1].rotation.set(armR, 0, out);
  }

  poseFlyers(t) {
    const alive = this.game.cholas;
    for (const f of this.pool) if (f.id && !alive.some((c) => c.id === f.id)) f.id = 0;
    for (const c of alive) {
      if (this.pool.some((f) => f.id === c.id)) continue;
      const f = this.pool.find((q) => !q.id);
      if (!f) break;
      f.id = c.id;
      f.hist = [];
      f.mesh.geometry = this.players.find((q) => q.p === c.p).shoe;
      f.trail.material.color.set(c.p.color).multiplyScalar(1.6);
    }
    for (const f of this.pool) {
      const c = f.id && alive.find((q) => q.id === f.id);
      f.mesh.visible = f.trail.visible = !!c;
      if (!c) continue;
      f.mesh.position.set(c.x, c.y, c.z);
      if (c.down) f.mesh.rotation.set(c.y > 0.1 ? c.spin : 0, HALF - c.a, 0, 'YXZ');
      else f.mesh.rotation.set(c.spin, HALF - c.a, 0, 'YXZ');
      if (!c.down) f.hist.unshift([c.x, c.y, c.z]);
      else f.hist.pop();
      if (f.hist.length > TRAIL) f.hist.length = TRAIL;
      f.trail.visible = f.hist.length > 2;
      const pos = f.trail.geometry.attributes.position;
      for (let i = 0; i < TRAIL; i++) {
        const a = f.hist[Math.min(i, f.hist.length - 1)] || [c.x, c.y, c.z];
        const b = f.hist[Math.min(i + 1, f.hist.length - 1)] || a;
        const d = Math.hypot(a[0] - b[0], a[2] - b[2]) || 1;
        const k = (0.24 * (1 - i / TRAIL)) / d;
        const dx = (a[0] - b[0]) * k;
        const dz = (a[2] - b[2]) * k;
        pos.setXYZ(i * 2, a[0] - dz, a[1], a[2] + dx);
        pos.setXYZ(i * 2 + 1, a[0] + dz, a[1], a[2] - dx);
      }
      pos.needsUpdate = true;
    }
  }

  // -------------------------------------------------------------- fotograma
  render(g, w, h) {
    const game = this.game;
    const dt = this.frame();
    if (this.place !== game.place) {
      this.place = game.place;
      this.stage?.dispose();
      this.stage = new Stage(game.place);
      this.scene.add(this.stage.group);
      this.light(THEMES[game.place.id]);
      this.wasFront = null;
    }
    this.resize(w, h);
    const t = game.time;
    this.u.uTime.value = t;
    const front = this.front;
    // De frente, el sol se pone detrás de la cámara: si no, salen a contraluz.
    if (front !== this.wasFront) this.sun.position.z = Math.abs(this.sun.position.z) * (front ? -1 : 1);
    this.stage.update(t, game.time, front);
    this.players.forEach((q, i) => this.poseGranny(q, i, t, dt, front));
    this.wasFront = front;
    for (const q of this.kids.values()) q.seen = false;
    for (const k of game.kids) this.poseKid(k, t, dt);
    for (const [id, q] of this.kids) {
      if (q.seen) continue;
      freeModel(q.m.root);
      freeModel(q.ring);
      q.ring.material.dispose();
      this.kids.delete(id);
    }
    this.poseFlyers(t);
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
    if (game.phase === 'intro') this.intro(g, w, h, u, front);
    if (game.phase === 'score') return this.score(g, w, h, u, t);
    if (!front) {
      for (const p of game.players) {
        const [x, y] = this.at(p.gx, 0, GZ + 0.55, w, h);
        const m = mult(p);
        label(g, m > 1 ? `${p.name} 🔥×${m}` : p.name, x, Math.min(y + 20 * u, h - 10 * u), (m > 1 ? 27 : 21) * u, p.color, 'center', 800);
      }
      // Quien se burla lo pide a gritos.
      for (const k of game.kids) {
        if (!mocking(k) || game.phase !== 'play') continue;
        const [x, y] = this.at(k.x, k.y + 1.75, k.z, w, h);
        g.font = `${Math.round((40 + Math.sin(t * 12) * 5) * u)}px system-ui`;
        g.textAlign = 'center';
        g.fillStyle = '#fff';
        g.fillText('😜', x + 30 * u, y + 14 * u);
      }
      const b = game.boss;
      if (b && b.hp > 0 && !b.gone) {
        const [x, y] = this.at(b.x, 3, b.z, w, h);
        g.fillStyle = INK;
        roundRect(g, x - 72 * u, y - 10 * u, 144 * u, 20 * u, 10 * u);
        g.fill();
        g.fillStyle = '#ffd23f';
        roundRect(g, x - 68 * u, y - 6 * u, Math.max(6, (136 * u * b.hp) / BOSS_HP), 12 * u, 6 * u);
        g.fill();
        label(g, 'AIRAM, 34 AÑOS', x, y - 20 * u, 18 * u, '#ffe45c');
      }
      for (const q of game.popups) {
        const f = q.t / q.t0;
        const [x, y] = this.at(q.at.x, (q.at.y || 0) + 1.7, q.at.z, w, h);
        g.globalAlpha = Math.min(1, f * 4);
        const k = 1 + Math.max(0, f - 0.85) * 3;
        const size = (q.small ? 24 : 32) * u;
        label(g, q.text, clamp(x, 190 * u, w - 190 * u), y - 14 * u - (1 - f) * (q.small ? 14 : 36) * u, size * k, q.color);
        g.globalAlpha = 1;
      }
      this.cards(g, w, u, dt);
      if (game.phase === 'play') this.clock(g, w, h, u, t);
    }
    const b = game.banner;
    const len = b?.long ? 2.4 : 0.85;
    if (b && t - b.t < len) {
      const f = (t - b.t) / len;
      g.globalAlpha = Math.min(1, (1 - f) * 3);
      const size = h * (b.text.length > 3 ? 0.13 : 0.24);
      label(g, b.text, w / 2, h * (b.long ? 0.36 : 0.52), size * (1 + Math.max(0, 0.2 - f) * 1.6), b.color || '#ffc312');
      if (b.sub) label(g, b.sub, w / 2, h * 0.36 + 58 * u, 34 * u, '#fff', 'center', 800);
      g.globalAlpha = 1;
    }
  }

  face(g, q, x, y, r) {
    g.save();
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.clip();
    g.drawImage(q.face, x - r, y - r, r * 2, r * 2);
    g.restore();
    g.strokeStyle = q.p.color;
    g.lineWidth = r * 0.14;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.stroke();
  }

  cards(g, w, u, dt) {
    const n = this.players.length;
    const cw = 262 * u;
    const gap = 14 * u;
    const best = Math.max(...this.players.map(({ p }) => p.score));
    this.players.forEach((q, i) => {
      const { p } = q;
      const left = i < Math.ceil(n / 2);
      const k = left ? i : i - n;
      const x = left ? 20 * u + k * (cw + gap) : w - 20 * u + k * (cw + gap) + gap;
      const y = 16 * u;
      const hh = 72 * u;
      g.fillStyle = 'rgba(18,15,38,0.82)';
      roundRect(g, x, y, cw, hh, 36 * u);
      g.fill();
      this.face(g, q, x + 37 * u, y + hh / 2, 33 * u);
      g.textAlign = 'left';
      g.fillStyle = '#fff';
      g.font = `800 ${Math.round(20 * u)}px system-ui`;
      g.fillText(`${best > 0 && p.score === best ? '👑 ' : ''}${p.name}`, x + 82 * u, y + 33 * u, cw - 150 * u);
      // Carga del súper cholazo.
      const full = p.charge >= SUPER_AT || p.burst;
      g.fillStyle = '#0008';
      roundRect(g, x + 82 * u, y + 44 * u, 72 * u, 13 * u, 6.5 * u);
      g.fill();
      g.fillStyle = full && Math.sin(this.game.time * 14) > 0 ? '#ffffff' : full ? '#ffe45c' : '#ff9f1c';
      const part = p.burst ? 1 : p.charge / SUPER_AT;
      if (part > 0) {
        roundRect(g, x + 82 * u, y + 44 * u, Math.max(13, 72 * part) * u, 13 * u, 6.5 * u);
        g.fill();
      }
      const cur = this.show.get(p.id) ?? { v: p.score, pop: 0 };
      if (cur.v !== p.score) Object.assign(cur, { v: p.score, pop: 1 });
      cur.pop = Math.max(0, cur.pop - dt * 3);
      this.show.set(p.id, cur);
      g.textAlign = 'right';
      g.font = `900 ${Math.round((32 + cur.pop * 9) * u)}px system-ui`;
      g.fillStyle = cur.pop > 0 ? '#ffe45c' : '#fff';
      g.fillText(txt(p.score), x + cw - 20 * u, y + 49 * u);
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
    g.font = `900 ${Math.round(50 * u)}px system-ui`;
    g.fillText(Math.ceil(Math.max(0, game.clock)), w / 2, y + 50 * u);
    g.font = `800 ${Math.round(15 * u)}px system-ui`;
    g.fillStyle = '#b7b2d8';
    g.fillText(`RONDA ${game.roundN + 1} DE ${PLACES.length}`, w / 2, y + 73 * u);
    if (game.players[0].keyboard) label(g, 'A / D girar · espacio tirar · Q / E con efecto · W súper', w / 2, y + 112 * u, 18 * u, '#fff', 'center', 700);
  }

  intro(g, w, h, u, front) {
    const game = this.game;
    const first = game.roundN === 0;
    if (front) {
      g.globalAlpha = smooth(0, 0.4, INTRO[0] - game.phaseT);
      label(g, 'CHOLAZO LIMPIO', w / 2, h * 0.15, 96 * u, '#ffe45c');
      label(g, 'Los nietos se han portado fatal', w / 2, h * 0.15 + 50 * u, 32 * u, '#fff', 'center', 800);
      this.names(g, w, h, u, (p) => [p.granny.toUpperCase(), p.name]);
      g.globalAlpha = 1;
      return;
    }
    const since = INTRO[game.roundN] - (first ? MEET : 0) - game.phaseT;
    const k = smooth(0, 0.4, since) * smooth(2.7, 3.2, game.phaseT);
    if (k <= 0) return;
    g.globalAlpha = k;
    if (first) {
      const steps = [
        ['👆', 'DESLIZA EL DEDO', 'la chola sale hacia ahí'],
        ['↪️', 'CURVA AL FINAL', 'y la chola gira: +1 punto'],
        ['💥', 'SÚPER CHOLAZO', 'se carga tirando: ¡fum, fum, fum!'],
        ['🔥', 'ACIERTA SEGUIDO', 'y puntúas ×2 y luego ×3'],
      ];
      const cw = 360 * u;
      const gap = 18 * u;
      steps.forEach(([icon, a, b], i) => {
        const x = w / 2 + (i - 2) * (cw + gap) + gap / 2;
        const y = h * 0.34;
        g.fillStyle = 'rgba(18,15,38,0.92)';
        roundRect(g, x, y, cw, 236 * u, 28 * u);
        g.fill();
        g.textAlign = 'center';
        g.fillStyle = '#fff';
        g.font = `${Math.round(74 * u)}px system-ui`;
        g.fillText(icon, x + cw / 2, y + 92 * u);
        g.font = `900 ${Math.round(28 * u)}px system-ui`;
        g.fillStyle = '#ffe45c';
        g.fillText(a, x + cw / 2, y + 150 * u, cw - 24 * u);
        g.font = `700 ${Math.round(21 * u)}px system-ui`;
        g.fillStyle = '#fff';
        g.fillText(b, x + cw / 2, y + 188 * u, cw - 24 * u);
      });
      label(g, 'Tus nietos llevan TU color. El del vecino da medio punto', w / 2, h * 0.34 + 290 * u, 32 * u, '#fff', 'center', 800);
      label(g, '😜 Si alguno se para a burlarse, vale 2 puntos más', w / 2, h * 0.34 + 336 * u, 32 * u, '#ffe45c', 'center', 800);
    } else {
      label(g, `RONDA ${game.roundN + 1}`, w / 2, h * 0.34, 40 * u, '#ffe45c');
      label(g, game.place.name.toUpperCase(), w / 2, h * 0.34 + 78 * u, 76 * u, '#fff');
      label(g, game.place.tip, w / 2, h * 0.34 + 130 * u, 32 * u, '#fff', 'center', 800);
    }
    g.globalAlpha = 1;
  }

  /** Rótulos a los pies de cada abuela en los planos de frente. */
  names(g, w, h, u, info) {
    for (const { p, m } of this.players) {
      const [x, y] = this.at(m.root.position.x, 0, FRONT_Z, w, h);
      const yy = Math.min(y + 44 * u, h - 74 * u);
      const [a, b, c] = info(p);
      label(g, a, x, yy, 34 * u, p.color);
      label(g, b, x, yy + 34 * u, 25 * u, '#fff', 'center', 800);
      if (c) label(g, c, x, yy + 64 * u, 21 * u, '#ffe45c', 'center', 800);
    }
  }

  score(g, w, h, u) {
    const game = this.game;
    const k = smooth(0, 0.35, SCORE_T - game.phaseT);
    const rank = game.ranking();
    g.globalAlpha = k;
    label(g, game.roundN + 1 < PLACES.length ? `FIN DE LA RONDA ${game.roundN + 1}` : '¡A LA CAMA TODO EL MUNDO!', w / 2, h * 0.13, 64 * u, '#ffe45c');
    this.names(g, w, h, u, (p) => [`${rank.indexOf(p) + 1}ª ${p.granny}`, p.name, `${txt(p.score)} ${p.score === 1 ? 'punto' : 'puntos'} (+${txt(p.round)})`]);
    g.globalAlpha = 1;
  }
}

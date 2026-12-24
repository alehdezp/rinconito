// Render de Cabra al Risco: una vista por jugador, poses de las cabras, la
// bandera de Canarias y los marcadores.
import * as THREE from '/vendor/three.module.js';
import { INK, clamp, disc, label, roundRect } from '../common.js';
import { View3D } from '../view3d.js';
import { BLOWS, INTRO, PANORAMA, POINTS, SCORE_T, along } from './game.js';
import { BREEDS, GEAR, GOATS } from './looks.js';
import { H, MOUNTAINS } from './mountains.js';
import { buildClimber, dropModel, mats } from './models.js';
import { Stage, THEMES, flagTexture } from './stage.js';

const SCALE = 0.45;
const DOTS = 12;
const TILT = 0.2; // rad que la cámara mira hacia abajo, para ver las repisas
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const near = (a, b, k) => a + (b - a) * k;

export class Renderer extends View3D {
  constructor(game, stage2d) {
    super(stage2d);
    this.game = game;
    this.cam.far = 900;
    this.M = mats();
    this.eyes = new Map(); // cámara de cada jugador
    this.views = [];
    this.flagT = flagTexture();
    this.models = game.players.map((p) => this.buildPlayer(p));
    this.stones = Array.from({ length: 10 }, () => {
      const o = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: '#8a7464', roughness: 1, flatShading: true }));
      o.castShadow = true;
      o.visible = false;
      this.scene.add(o);
      return o;
    });
  }

  dispose() {
    this.stage?.dispose();
    this.flagT.dispose();
    super.dispose();
  }

  buildPlayer(p) {
    // Puntitos del salto que se está dibujando con el dedo.
    const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(p.color).multiplyScalar(1.4), fog: false }), DOTS);
    dots.frustumCulled = false;
    dots.visible = false;
    // Bandera: mástil, tela y un banderín del color del jugador.
    const pole = new THREE.Group();
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 3, 8).translate(0, 1.5, 0), new THREE.MeshStandardMaterial({ color: '#d9c3a0' }));
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8).translate(0, 3.04, 0), new THREE.MeshStandardMaterial({ color: p.color, emissive: p.color, emissiveIntensity: 0.5 }));
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1, 14, 5).translate(0.75, 2.4, 0), new THREE.MeshStandardMaterial({ map: this.flagT, side: THREE.DoubleSide, roughness: 0.8 }));
    stick.castShadow = cloth.castShadow = true;
    pole.add(stick, knob, cloth);
    pole.userData = { cloth, base: cloth.geometry.attributes.position.array.slice() };
    pole.visible = false;
    // Dónde hay que clavarla: aro en el suelo y flecha que bota.
    const spot = new THREE.Group();
    const gold = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd400').multiplyScalar(1.5), fog: false });
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.42, 4).rotateX(Math.PI), gold);
    spot.add(new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.05, 8, 28).rotateX(Math.PI / 2), gold), new THREE.Mesh(new THREE.CircleGeometry(0.22, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#2a1810' })), arrow);
    spot.visible = false;
    this.scene.add(dots, pole, spot);
    return { p, dots, pole, spot, arrow, m: null, key: '', turn: p.face * 0.9, squash: 0, pop: 0, ghost: false };
  }

  /** Viste a la cabra con lo que haya elegido su dueño. */
  dress(q) {
    const { look, color } = q.p;
    const key = `${look.breed}|${look.coat}|${look.gear}`;
    if (q.key === key) return;
    if (q.m) dropModel(q.m.root);
    q.key = key;
    q.pop = 1;
    q.ghost = false;
    q.m = buildClimber({ breed: BREEDS[look.breed].id, coat: GOATS[look.coat], gear: GEAR[look.gear].id, color }, this.M);
    q.m.root.scale.setScalar(SCALE);
    this.scene.add(q.m.root);
  }

  // ------------------------------------------------------------------ cámaras
  /** Cámara de frente que ve `tall` metros de alto alrededor de (x, y, z). */
  aim(c, aspect, tall, x, y, z, tilt = TILT, side = 0) {
    const d = tall / 2 / Math.tan((17 * Math.PI) / 180);
    c.fov = 34;
    c.aspect = aspect;
    c.position.set(x + Math.sin(side) * d, y + Math.sin(tilt) * d, z + Math.cos(tilt) * Math.cos(side) * d);
    c.lookAt(x, y, z);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
  }

  /** El plano único de elegir, de la montaña entera y de la cima; null si toca pantalla partida. */
  special(aspect, t) {
    const g = this.game;
    const s = g.ledges[0];
    if (g.phase === 'pick') {
      const wide = Math.max(4.6, g.players.length * 2.1 + 0.6);
      return [Math.max(3.1, wide / aspect), 0, 0.72, s.z, 0.13, Math.sin(t * 0.4) * 0.05];
    }
    if (g.phase === 'intro') {
      const since = INTRO[g.roundN] - g.phaseT;
      if (since < PANORAMA) return [near(92, 80, since / PANORAMA), 0, 33, 0, 0.06, near(-0.35, 0.1, smooth(0, PANORAMA, since))];
    }
    if (g.phase === 'score' || g.phase === 'results') return [Math.max(7.5, 11 / aspect), 0, H + 0.2, g.summit.z, 0.12, Math.sin(t * 0.3) * 0.25];
    return null;
  }

  layout(w, h, t, dt) {
    const g = this.game;
    const one = this.special(w / h, t);
    if (one) {
      this.aim(this.cam, w / h, ...one);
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
      if (!e || e.map !== g.mountain) this.eyes.set(p.id, (e = { cam: new THREE.PerspectiveCamera(34, 1, 0.5, 900), map: g.mountain, x: p.x, y: p.y, z: p.z }));
      const k = Math.min(1, dt * (p.state === 'cae' ? 3 : 5));
      e.x += (p.x * 0.8 - e.x) * k;
      e.y += (p.y - e.y) * k;
      e.z += (p.z - e.z) * k;
      const tall = rows === 2 ? 10.6 : cols === 2 ? 14 : 13;
      const s = g.shake * 0.12;
      this.aim(e.cam, cw / ch, tall, e.x + (Math.random() - 0.5) * s, e.y + tall * 0.21 + (Math.random() - 0.5) * s, e.z);
      return { cam: e.cam, x: (i % cols) * cw, y: Math.floor(i / cols) * ch, w: cw, h: ch, p };
    });
    // Con tres, el cuarto hueco enseña la montaña entera.
    if (list.length === 3) {
      this.aim(this.cam, cw / ch, 84, 0, 34, 0, 0.05, Math.sin(t * 0.15) * 0.3);
      this.views.push({ cam: this.cam, x: cw, y: ch, w: cw, h: ch, p: null, map: true });
    }
  }

  draw() {
    const { rt, gl, quality: q } = this;
    const ph = rt.height;
    rt.scissorTest = true;
    for (const v of this.views) {
      const [x, y, w, h] = [Math.round(v.x * q), Math.round(ph - (v.y + v.h) * q), Math.round(v.w * q), Math.round(v.h * q)];
      rt.viewport.set(x, y, w, h);
      rt.scissor.set(x, y, w, h);
      gl.setRenderTarget(rt);
      // Las sombras siguen a cada vista: la montaña es demasiado alta para una sola.
      const big = v.map || (!v.p && v.cam.position.z > 100);
      const f = v.p ? v.p : big ? { x: 0, y: 30, z: 4 } : { x: 0, y: this.game.phase === 'pick' ? 1 : H, z: this.game.summit.z };
      this.sun.target.position.set(f.x, f.y + 2, f.z);
      this.sun.position.copy(this.sunDir).multiplyScalar(big ? 90 : 30).add(this.sun.target.position);
      const s = this.sun.shadow.camera;
      const r = big ? 48 : 14;
      if (s.right !== r) {
        Object.assign(s, { left: -r, right: r, top: r, bottom: -r, near: 1, far: big ? 190 : 62 });
        s.updateProjectionMatrix();
      }
      gl.render(this.scene, v.cam);
    }
    rt.scissorTest = false;
    rt.viewport.set(0, 0, rt.width, rt.height);
  }

  fit() {}

  px(v, x, y, z) {
    const q = new THREE.Vector3(x, y, z).project(v.cam);
    return [v.x + ((q.x + 1) / 2) * v.w, v.y + ((1 - q.y) / 2) * v.h];
  }

  /** Ángulo en la tele desde la cabra de `p` hasta un punto (ver Risco.solve). */
  seen(p, x, y, z) {
    const v = this.views.find((q) => q.p === p);
    if (!v) return null;
    const a = this.px(v, p.x, p.y, p.z);
    const b = this.px(v, x, y, z);
    return Math.atan2(b[0] - a[0], a[1] - b[1]);
  }

  // -------------------------------------------------------------------- poses
  poseGoat(q, t, dt) {
    const { p } = q;
    const g = this.game;
    this.dress(q);
    const { m } = q;
    const { root, spin, goat, head, jaw, legs, tail } = m;
    const e = Math.min(1, dt * 14);
    const on = p.state === 'pie' || p.state === 'cima' || p.state === 'arriba';
    const picking = g.phase === 'pick';
    q.pop *= 0.9;
    root.position.set(p.x, p.y, p.z);
    root.scale.setScalar(SCALE * (1 + q.pop * 0.2));
    const ghost = p.state === 'alma';
    if (q.ghost !== ghost) {
      q.ghost = ghost;
      m.angel.visible = ghost;
      root.traverse((o) => {
        if (o.material === this.M.fur || o.material === this.M.soul) o.material = ghost ? this.M.soul : this.M.fur;
        else if (o.isMesh) o.visible = !ghost; // sin contorno
      });
    }
    // De lado hacia donde mira, un poco girada a cámara.
    let yaw = p.face * 1.05;
    if (picking) yaw = Math.sin(t * 0.8 + p.i * 1.3) * 0.9 + (p.i % 2 ? -0.5 : 0.5);
    if (p.state === 'arriba') yaw += Math.sin(t * 3 + p.i) * 0.5;
    q.turn += (yaw - q.turn) * Math.min(1, dt * 12);
    let pitch = 0;
    let roll = 0;
    let lift = 0;
    let front = 0;
    let back = 0;
    let kneeF = 0;
    let kneeB = 0;
    let gather = 0; // patas juntas, para caber en lo estrecho
    let nod = Math.sin(t * 2 + p.i) * 0.05;
    if (p.state === 'salta') {
      const u = p.jump.t / p.jump.T;
      pitch = p.jump.big ? -Math.PI * 2 * smooth(0.1, 0.85, u) : near(-0.55, 0.4, u);
      front = near(-1.1, -0.5, u);
      back = near(1, -0.2, u);
      kneeF = near(1.3, 0.2, u);
      kneeB = near(0.1, 0.5, u);
      nod = -0.25;
    } else if (p.state === 'cae') {
      pitch = p.t * 7 * -1;
      front = Math.sin(t * 26) * 0.9;
      back = Math.cos(t * 26) * 0.9;
      kneeF = kneeB = 0.6;
    } else if (ghost) {
      front = -0.5;
      back = 0.6;
      kneeF = kneeB = 0.7;
      lift = 0.2;
      m.angel.position.y = Math.sin(t * 16) * 0.08;
    } else if (p.state === 'pie') {
      const small = p.ledge && p.ledge.w < 1;
      gather = small ? 1 : 0;
      if (p.t < 0.16) lift = -0.16 * Math.sin((p.t / 0.16) * Math.PI); // amortigua
      if (p.stunT > 0) roll = Math.sin(t * 30) * 0.12;
      if (p.hold != null && p.hold < 1.1) {
        roll = Math.sin(t * 46) * 0.09;
        nod = 0.3 + Math.sin(t * 30) * 0.1;
      }
      if (p.plan) {
        lift = -0.2;
        pitch = -0.12;
        kneeF = 0.5;
        front = -0.25;
      }
      if (picking && p.ready) {
        pitch = -0.7 + Math.sin(t * 9) * 0.06;
        front = -0.7 + Math.sin(t * 9) * 0.35;
        kneeF = 1.2;
        back = 0.7;
        lift = 0.3;
      }
    } else if (p.state === 'cima') {
      const k = g.time - p.blowAt;
      pitch = k < 0.22 ? 0.35 * Math.sin((k / 0.22) * Math.PI) : -0.5;
      front = -0.9;
      kneeF = 0.9;
      back = 0.4;
      lift = 0.2;
    } else if (p.state === 'arriba') {
      lift = Math.abs(Math.sin(t * 6 + p.i)) * (p.place === 1 ? 0.7 : 0.3);
      if (p.place === 1) {
        pitch = -0.5;
        front = -0.8;
        kneeF = 1.1;
        back = 0.5;
      }
    }
    root.rotation.y = q.turn;
    const quick = p.state === 'cae' || p.jump?.big ? 1 : e;
    spin.rotation.x += (pitch - spin.rotation.x) * quick;
    if (on || ghost) spin.rotation.x = Math.atan2(Math.sin(spin.rotation.x), Math.cos(spin.rotation.x));
    spin.rotation.z += (roll - spin.rotation.z) * Math.min(1, dt * 40);
    spin.position.y += (1.36 + lift - spin.position.y) * Math.min(1, dt * 26);
    goat.position.y = Math.sin(t * 2.6 + p.i) * 0.015;
    for (const l of legs) {
      const f = l.sz > 0;
      const gx = gather * (f ? 0.36 : -0.36);
      l.hip.rotation.x += ((f ? front : back) + gx - l.hip.rotation.x) * e;
      l.hip.rotation.z += (l.sx * (gather ? -0.1 : 0.05) - l.hip.rotation.z) * e;
      l.knee.rotation.x += ((f ? kneeF : kneeB) - gx * 0.35 - l.knee.rotation.x) * e;
    }
    head.rotation.x += (nod - pitch * 0.5 - head.rotation.x) * e;
    // Mira hacia donde va a saltar; si no, a cámara de vez en cuando.
    const look = p.plan ? clamp((p.plan.x - p.x) * p.face * -0.2, -0.5, 0.5) : Math.sin(t * 0.9 + p.i * 2) * 0.35 - p.face * 0.25;
    head.rotation.y += (look - head.rotation.y) * Math.min(1, dt * 7);
    jaw.rotation.x = p.state === 'cae' ? 0.55 : 0.05 + Math.abs(Math.sin(t * 5 + p.i)) * 0.12;
    tail.rotation.z = Math.sin(t * 11 + p.i) * 0.3;

    this.poseFlag(q, t);
    this.posePlan(q, t);
  }

  /** La bandera solo existe cuando ya está clavada; hasta entonces, el aro. */
  poseFlag(q, t) {
    const { p, pole, spot, arrow } = q;
    const done = p.state === 'arriba';
    q.m.roll.visible = !done;
    spot.visible = p.state === 'cima';
    if (spot.visible) {
      spot.position.set(p.x + 0.62, p.y + 0.06, p.z + 0.1);
      arrow.position.y = 0.75 + Math.abs(Math.sin(t * 7)) * 0.4;
      arrow.rotation.y = t * 3;
    }
    pole.visible = done;
    if (!done) return;
    pole.position.set(p.x + 0.62, p.y, p.z + 0.1);
    pole.scale.setScalar(smooth(0, 0.25, p.t));
    const { cloth, base } = pole.userData;
    const a = cloth.geometry.attributes.position;
    for (let i = 0; i < a.count; i++) {
      const x = base[i * 3];
      a.setXYZ(i, x, base[i * 3 + 1] - x * 0.05, Math.sin(x * 4 - t * 7 + p.i) * 0.13 * x);
    }
    a.needsUpdate = true;
    cloth.geometry.computeVertexNormals();
  }

  posePlan(q, t) {
    const { p, dots } = q;
    const mark = this.stage.marks[p.i];
    const plan = p.plan;
    dots.visible = !!plan;
    mark.visible = !!plan?.to;
    if (!plan) return;
    const j = this.game.arc(p, plan);
    for (let i = 0; i < DOTS; i++) {
      const o = along(j, (i + 0.5 + ((t * 2) % 1)) / (DOTS + 0.5));
      this.dummy.position.set(o.x, o.y + 0.35, o.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(plan.to ? 1 : 0.8);
      this.dummy.updateMatrix();
      dots.setMatrixAt(i, this.dummy.matrix);
    }
    dots.instanceMatrix.needsUpdate = true;
    dots.material.color.set(plan.to ? p.color : '#ff2f3f').multiplyScalar(1.5);
    if (!plan.to) return;
    const l = plan.to;
    mark.position.set(l.x, l.y - 0.08, l.z + 0.2);
    mark.scale.set(l.w + 0.34, 0.22, 1.4);
    mark.material.color.set(p.color).multiplyScalar(1.5 + Math.sin(t * 12) * 0.4);
  }

  // --------------------------------------------------------------- fotograma
  render(g, w, h) {
    const game = this.game;
    const dt = this.frame();
    const t = game.time;
    if (this.ledges !== game.ledges) {
      this.ledges = game.ledges;
      this.stage?.dispose();
      this.stage = new Stage(game);
      this.scene.add(this.stage.group);
      this.light(THEMES[game.mountain.id]);
      this.sunDir = this.sun.position.clone().normalize();
    }
    this.resize(w, h);
    this.u.uTime.value = t;
    this.stage.update(t, game.time, dt);
    for (const q of this.models) this.poseGoat(q, t, dt);
    this.stones.forEach((o, i) => {
      const s = game.stones[i];
      o.visible = !!s;
      if (!o.visible) return;
      o.position.set(s.x, s.y, s.z);
      o.rotation.set(s.spin, s.spin * 0.6, 0);
      o.scale.set(s.r, s.r * 0.85, s.r);
    });
    this.drawDust(game.particles);
    this.layout(w, h, t, dt);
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
    if (game.phase === 'score') return this.score(g, w, h, u);
    const since = INTRO[game.roundN] - game.phaseT;
    if (game.phase === 'intro' && since < PANORAMA) return this.title(g, w, h, u, since);
    for (const v of this.views) {
      g.save();
      g.beginPath();
      g.rect(v.x, v.y, v.w, v.h);
      g.clip();
      if (v.map) this.mapHud(g, v, u);
      else this.viewHud(g, v, u * (this.views.length > 2 ? 0.82 : 1), t);
      g.restore();
    }
    g.fillStyle = '#120f26';
    if (this.views.length > 1) g.fillRect(w / 2 - 3 * u, 0, 6 * u, h);
    if (this.views.length > 2) g.fillRect(0, h / 2 - 3 * u, w, 6 * u);
    if (game.phase === 'intro') this.steps(g, w, h, u, since);
    if (game.closing != null && game.phase === 'play') {
      const hurry = game.closing < 6;
      g.fillStyle = hurry ? `rgba(200,20,50,${0.8 + 0.2 * Math.sin(t * 14)})` : 'rgba(18,15,38,0.88)';
      roundRect(g, w / 2 - 84 * u, 10 * u, 168 * u, 78 * u, 22 * u);
      g.fill();
      label(g, String(Math.ceil(Math.max(0, game.closing))), w / 2, 58 * u, 48 * u, '#fff');
      label(g, '¡QUEDAN!', w / 2, 79 * u, 15 * u, '#ffe45c', 'center', 800);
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
    const inside = (x, y) => x > v.x - 40 && x < v.x + v.w + 40 && y > v.y - 20 && y < v.y + v.h + 60;
    // La repisa que van a romper, con el color de quien tira.
    for (const s of game.stones) {
      const [x, y] = this.px(v, s.to.x, s.to.y + 0.7, s.to.z);
      if (!inside(x, y)) continue;
      g.globalAlpha = 0.6 + 0.4 * Math.sin(t * 20);
      label(g, '✖', x, y, 46 * u, s.by.color);
      g.globalAlpha = 1;
    }
    for (const q of game.players) {
      const [x, y] = this.px(v, q.x, q.y + 1.35, q.z);
      if (!inside(x, y)) continue;
      if (q !== p) label(g, q.name, x, y, 17 * u, q.color, 'center', 800);
      if (q.hold != null && q.state === 'pie') {
        // Aguante en la repisa estrecha.
        const k = q.hold / q.holdMax;
        g.fillStyle = '#120f26';
        roundRect(g, x - 38 * u, y + 5 * u, 76 * u, 13 * u, 6 * u);
        g.fill();
        g.fillStyle = k > 0.45 ? '#7dff9a' : '#ff4757';
        roundRect(g, x - 35 * u, y + 8 * u, Math.max(4, 70 * k) * u, 7 * u, 3 * u);
        g.fill();
      }
      if (q.fennel && q.state !== 'arriba') {
        g.font = `${Math.round(22 * u)}px system-ui`;
        g.textAlign = 'center';
        g.fillStyle = '#fff';
        g.fillText('🌿', x + (q === p ? 0 : 52 * u), y - (q === p ? 4 : 0) * u);
      }
      const pop = game.popups.find((k) => k.p === q);
      if (pop) {
        const f = pop.t / pop.t0;
        g.globalAlpha = Math.min(1, f * 4);
        const size = (q === p ? 36 : 24) * u;
        label(g, pop.text, clamp(x, v.x + 150 * u, v.x + v.w - 150 * u), Math.max(v.y + 130 * u, y - 24 * u - (1 - f) * 30 * u), size * (1 + Math.max(0, f - 0.85) * 3), pop.color);
        g.globalAlpha = 1;
      }
    }
    // Tarjeta: puesto, nombre y altitud de verdad.
    const place = game.order().indexOf(p) + 1;
    g.fillStyle = 'rgba(18,15,38,0.84)';
    roundRect(g, v.x + 14 * u, v.y + 14 * u, 268 * u, 74 * u, 22 * u);
    g.fill();
    g.fillStyle = p.color;
    roundRect(g, v.x + 14 * u, v.y + 14 * u, 78 * u, 74 * u, 22 * u);
    g.fill();
    g.textAlign = 'center';
    g.fillStyle = INK;
    g.font = `900 ${Math.round(44 * u)}px system-ui`;
    g.fillText(`${place}ª`, v.x + 53 * u, v.y + 67 * u);
    g.textAlign = 'left';
    g.fillStyle = '#fff';
    g.font = `800 ${Math.round(23 * u)}px system-ui`;
    g.fillText(p.name, v.x + 106 * u, v.y + 45 * u, 165 * u);
    g.fillStyle = '#ffe45c';
    g.fillText(`${game.altitude(p).toLocaleString('es-ES', { useGrouping: 'always' })} m`, v.x + 106 * u, v.y + 74 * u, 165 * u);
    this.ladder(g, v.x + v.w - 34 * u, v.y + 24 * u, v.h - 48 * u, u, p);
    const help = { cae: '', alma: 'Vuelves a la última repisa ancha', cima: '', arriba: '¡Bandera clavada!' }[p.state] ?? (p.keyboard && game.clock < 12 ? 'Flechas + espacio: saltar · E: súper brinco · Q: piedra' : '');
    if (help) label(g, help, v.x + v.w / 2, v.y + v.h - 22 * u, 26 * u, '#fff', 'center', 800);
    if (p.state === 'cima') this.plant(g, v, u, t);
  }

  /** Regla lateral: por dónde va cada una. */
  ladder(g, x, y, len, u, me) {
    g.fillStyle = 'rgba(18,15,38,0.7)';
    roundRect(g, x - 9 * u, y, 18 * u, len, 9 * u);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.35)';
    for (const l of this.game.ledges) if (l.kind === 'meseta') g.fillRect(x - 9 * u, y + len - (l.y / H) * (len - 16 * u) - 8 * u, 18 * u, 2 * u);
    g.font = `${Math.round(24 * u)}px system-ui`;
    g.textAlign = 'center';
    g.fillStyle = '#fff';
    g.fillText('🚩', x + 3 * u, y + 10 * u);
    for (const p of [...this.game.players].sort((a) => (a === me ? 1 : -1))) {
      const yy = y + len - 8 * u - clamp(p.y / H, 0, 1) * (len - 16 * u);
      disc(g, x, yy, (p === me ? 14 : 10) * u, '#fff');
      disc(g, x, yy, (p === me ? 11 : 8) * u, p.color);
    }
  }

  /** En la cima y sin bandera: que quede clarísimo que aún falta. */
  plant(g, v, u, t) {
    const { p } = v;
    const x = v.x + v.w / 2;
    const y = v.y + v.h * 0.82;
    g.fillStyle = 'rgba(18,15,38,0.9)';
    roundRect(g, x - 250 * u, y - 46 * u, 500 * u, 138 * u, 26 * u);
    g.fill();
    label(g, '¡CLAVA LA BANDERA!', x, y, (40 + Math.sin(t * 12) * 2) * u, '#ffd400');
    label(g, 'Si no la clavas, no has llegado', x, y + 28 * u, 19 * u, '#fff', 'center', 800);
    for (let i = 0; i < BLOWS; i++) {
      disc(g, x + (i - (BLOWS - 1) / 2) * 48 * u, y + 62 * u, 17 * u, i < p.blows ? '#7dff9a' : '#4a4370');
    }
  }

  mapHud(g, v, u) {
    for (const p of this.game.players) {
      const [x, y] = this.px(v, p.x, p.y, p.z);
      disc(g, x, y, 11 * u, '#fff');
      disc(g, x, y, 8 * u, p.color);
      label(g, p.name, x + 18 * u, y + 6 * u, 18 * u, p.color, 'left', 800);
    }
    label(g, this.game.mountain.name.toUpperCase(), v.x + v.w / 2, v.y + 40 * u, 26 * u, '#fff');
  }

  title(g, w, h, u, since) {
    const m = this.game.mountain;
    g.globalAlpha = smooth(0, 0.4, since) * smooth(0, 0.3, PANORAMA - since);
    label(g, `${m.island.toUpperCase()} · MONTAÑA ${this.game.roundN + 1} DE ${MOUNTAINS.length}`, w / 2, h * 0.76, 34 * u, '#ffe45c');
    label(g, m.name.toUpperCase(), w / 2, h * 0.76 + 92 * u, 100 * u, '#ffffff');
    label(g, `${m.alt[1].toLocaleString('es-ES', { useGrouping: 'always' })} metros · ${m.tip}`, w / 2, h * 0.76 + 142 * u, 30 * u, '#ffffff', 'center', 800);
    g.globalAlpha = 1;
  }

  steps(g, w, h, u, since) {
    if (this.game.roundN) return;
    const k = smooth(PANORAMA, PANORAMA + 0.4, since) * smooth(2.7, 3.2, this.game.phaseT);
    if (k <= 0) return;
    g.globalAlpha = k;
    g.fillStyle = 'rgba(10,8,22,0.55)';
    g.fillRect(0, 0, w, h);
    const steps = [
      ['👆', 'DESLIZA', 'y saltas hacia esa repisa'],
      ['🟩', 'ANCHAS', 'seguras: ahí vuelves si caes'],
      ['🦶', 'ESTRECHAS', 'atajan, pero aguantas poco'],
      ['🌿', 'HINOJO', 'súper brinco: hasta te salva'],
      ['🪨', 'PIEDRA', 'rompe el camino de otra'],
    ];
    const cw = 292 * u;
    const gapX = 16 * u;
    const x0 = w / 2 - (steps.length * (cw + gapX) - gapX) / 2;
    steps.forEach(([icon, a, b], i) => {
      const x = x0 + i * (cw + gapX);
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
    label(g, '🚩 Llegar no basta: arriba hay que CLAVAR LA BANDERA, tres golpes', w / 2, h * 0.34 + 288 * u, 29 * u, '#fff', 'center', 800);
    g.globalAlpha = 1;
  }

  pickHud(g, w, h, u) {
    const game = this.game;
    label(g, '🐐 CABRA AL RISCO ⛰️', w / 2, h * 0.12, 84 * u, '#ffe45c');
    label(g, `Elige tu cabra en el móvil · empieza en ${Math.max(0, Math.ceil(game.phaseT))}`, w / 2, h * 0.12 + 46 * u, 30 * u, '#fff', 'center', 800);
    if (!game.humans().length) label(g, 'Teclado: ← → color · ↑ ↓ raza · E accesorio · espacio listo', w / 2, h * 0.12 + 82 * u, 22 * u, '#fff', 'center', 700);
    const v = this.views[0];
    for (const p of game.players) {
      const [x, y] = this.px(v, p.x, 0, p.z);
      const yy = Math.min(y + 56 * u, h - 104 * u);
      label(g, p.name, x, yy, 34 * u, p.color);
      const gear = GEAR[p.look.gear];
      label(g, BREEDS[p.look.breed].name, x, yy + 32 * u, 24 * u, '#fff', 'center', 800);
      label(g, `${GOATS[p.look.coat].name} · ${gear.icon} ${gear.name}`, x, yy + 60 * u, 18 * u, '#ffe45c', 'center', 800);
      if (p.ready) label(g, '✔ LISTA', x, yy + 90 * u, 24 * u, '#7dff9a');
    }
  }

  score(g, w, h, u) {
    const game = this.game;
    const k = smooth(0, 0.35, SCORE_T - game.phaseT);
    g.globalAlpha = k;
    const last = game.roundN === MOUNTAINS.length - 1;
    label(g, `¡${game.mountain.name.toUpperCase()}, CONQUISTADO!`, w / 2, h * 0.11, 60 * u, '#ffe45c');
    const rank = game.ranking();
    const pw = 860 * u;
    const rh = 60 * u;
    const ph = rank.length * rh + 56 * u;
    const y0 = h - ph - 20 * u + (1 - k) * 50 * u;
    g.fillStyle = 'rgba(18,15,38,0.92)';
    roundRect(g, w / 2 - pw / 2, y0, pw, ph, 28 * u);
    g.fill();
    rank.forEach((p, i) => {
      const y = y0 + 58 * u + i * rh;
      const x = w / 2 - pw / 2 + 30 * u;
      disc(g, x + 14 * u, y - 10 * u, 15 * u, p.color);
      g.textAlign = 'left';
      g.fillStyle = '#fff';
      g.font = `900 ${Math.round(30 * u)}px system-ui`;
      g.fillText(`${i + 1}ª  ${p.name}`, x + 42 * u, y, 270 * u);
      g.font = `700 ${Math.round(22 * u)}px system-ui`;
      g.fillStyle = p.place ? '#7dff9a' : '#ff9aa8';
      g.fillText(p.place ? `🚩 llegó la ${p.place}ª` : `se quedó en ${game.altitude(p).toLocaleString('es-ES', { useGrouping: 'always' })} m`, x + 330 * u, y);
      g.textAlign = 'right';
      g.fillStyle = '#ffe45c';
      g.fillText(`+${p.round}`, x + pw - 150 * u, y);
      g.fillStyle = '#fff';
      g.font = `900 ${Math.round(34 * u)}px system-ui`;
      g.fillText(String(p.total), x + pw - 62 * u, y);
    });
    g.textAlign = 'center';
    if (!last) label(g, `Puntos: ${POINTS.join(' · ')}${game.roundN === MOUNTAINS.length - 2 ? ' · la próxima vale DOBLE' : ''}`, w / 2, y0 - 16 * u, 22 * u, '#fff', 'center', 800);
    g.globalAlpha = 1;
  }
}

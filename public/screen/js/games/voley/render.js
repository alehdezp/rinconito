// Render de Vóley Salado sobre el motor 3D de «Cabra al Risco» (View3D): una
// sola vista de la pista, los cuatro atletas, el balón con su sombra y su aro
// de caída, la mirilla del saque, y todos los marcadores en Canvas 2D.
import * as THREE from '/vendor/three.module.js';
import { clamp, disc, label, roundRect, shade } from '../common.js';
import { View3D } from '../view3d.js';
import { BALL_R, CAP, COURT, REACH } from './game.js';
import { buildAthlete, ballTexture, mats } from './models.js';
import { Stage, THEME } from './stage.js';

const HALF = Math.PI / 2;
const TAU = Math.PI * 2;
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const near = (a, b, k) => a + (b - a) * k;
const lerp3 = (a, b, k) => [near(a[0], b[0], k), near(a[1], b[1], k), near(a[2], b[2], k)];
const wrapA = (a) => a - Math.round(a / TAU) * TAU;

// Cámara un poco escorada a la izquierda: así se ve la red de verdad (de lado
// se vería de canto) y la pista queda en diagonal, como en la tele.
const PLAY_CAM = { pos: [-5.7, 6.2, 17.3], look: [0.6, 1.45, -0.35] };
const INTRO_CAM = { pos: [-12.5, 10.8, 25.5], look: [0.4, 2.5, -3.0] };
const GOLD = '#ffe45c';

export class Renderer extends View3D {
  constructor(game, stage2d) {
    super(stage2d);
    this.game = game;
    this.vw = 1600;
    this.vh = 900;
    this.cam.fov = 36;
    this.cam.near = 0.4;
    this.cam.far = 700;
    this.M = mats();
    this.stage = new Stage();
    this.scene.add(this.stage.group);
    this.light(THEME);
    this.sunDir = this.sun.position.clone().normalize();
    this.sun.target.position.set(0, 0.4, 0);
    this.sun.position.copy(this.sunDir).multiplyScalar(36).add(this.sun.target.position);
    Object.assign(this.sun.shadow.camera, { left: -15, right: 15, top: 11.5, bottom: -11.5, near: 2, far: 82 });
    this.sun.shadow.camera.updateProjectionMatrix();

    // Atletas
    this.athletes = game.players.map((p, i) => ({
      p,
      m: buildAthlete({ color: p.color, look: p.i }, this.M),
      run: i * 1.7,
      yaw: p.team === 0 ? HALF : -HALF,
      crouch: 0.2,
      pop: 0,
      ring: null,
    }));

    // Balón
    this.ballTex = ballTexture();
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 26, 18), new THREE.MeshStandardMaterial({ map: this.ballTex, roughness: 0.46 }));
    this.ball.castShadow = true;
    this.scene.add(this.ball);

    // Mirilla del saque: aro doble + flecha que bota
    const glow = (c, k = 1.6) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), fog: false, transparent: true });
    this.mReticle = glow(GOLD, 1.9);
    this.beamMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(GOLD).multiplyScalar(1.25), transparent: true, opacity: 0.26, depthWrite: false, fog: false, side: THREE.DoubleSide });
    this.reticle = new THREE.Group();
    const r1 = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.075, 8, 44).rotateX(-HALF), this.mReticle);
    const r2 = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.05, 8, 28).rotateX(-HALF), this.mReticle);
    this.arrow = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.52, 4).rotateX(Math.PI), this.mReticle);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.78, 5.2, 26, 1, true), this.beamMat);
    beam.position.y = 2.6;
    this.reticle.add(r1, r2, this.arrow, beam);
    this.reticle.visible = false;
    this.scene.add(this.reticle);

    // Aro de caída del balón
    this.mLand = glow('#ffffff', 1.8);
    this.landRing = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.06, 8, 34).rotateX(-HALF), this.mLand);
    this.landRing.visible = false;
    this.scene.add(this.landRing);

    // Atletas y su aro en el suelo
    for (const q of this.athletes) {
      this.scene.add(q.m.root);
      q.ringMat = glow(q.p.color, 1.5);
      q.ring = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.045, 8, 30).rotateX(-HALF), q.ringMat);
      this.scene.add(q.ring);
    }
    this.tmpV = new THREE.Vector3();
    this.confetti = Array.from({ length: 54 }, (_, i) => ({
      r1: Math.abs(Math.sin(i * 12.9898 + 1.3) * 43758.5453) % 1,
      r2: Math.abs(Math.sin(i * 78.233 + 4.1) * 12543.213) % 1,
      sp: 0.5 + (i % 5) * 0.14,
      sw: 1 + (i % 3) * 0.7,
      col: ['#ffe45c', '#ff5d4d', '#2ed573', '#2f8fff', '#ffffff', '#ff9f43'][i % 6],
    }));
  }

  dispose() {
    this.stage?.dispose();
    this.ballTex?.dispose();
    this.mReticle?.dispose();
    this.beamMat?.dispose();
    this.mLand?.dispose();
    for (const q of this.athletes) q.ringMat?.dispose();
    super.dispose();
  }

  fit() {}

  px(x, y, z) {
    const v = this.tmpV.set(x, y, z).project(this.cam);
    if (v.z > 1) return null;
    return [((v.x + 1) / 2) * this.vw, ((1 - v.y) / 2) * this.vh];
  }

  // ------------------------------------------------------------------ cámara
  camera(w, h, t) {
    const g = this.game;
    const c = this.cam;
    const aspect = w / h;
    // En ventanas 4:3 o estrechas la cámara se aleja para que entre toda la pista
    // (también todo el campo jugable en 16:9, esquinas incluidas).
    const zoom = Math.max(1, 2.1 / aspect);
    let pos;
    let look;
    if (g.phase === 'intro') {
      const k = smooth(0, 3.8, g.introT);
      pos = lerp3(INTRO_CAM.pos, PLAY_CAM.pos, k);
      look = lerp3(INTRO_CAM.look, PLAY_CAM.look, k);
      pos[0] += Math.sin(g.introT * 0.42) * 1.4 * (1 - k);
      pos[2] += Math.cos(g.introT * 0.36) * 0.8 * (1 - k);
      pos[1] += Math.sin(g.introT * 0.5) * 0.35 * (1 - k);
    } else if (g.phase === 'results') {
      const a = Math.sin(t * 0.16) * 0.55;
      pos = [-2.5 + Math.sin(a) * 9.5, 8.4, 14.4 + Math.cos(a) * 4.0];
      look = [0.2, 1.25, 0];
      pos = [look[0] + (pos[0] - look[0]) * zoom, look[1] + (pos[1] - look[1]) * zoom, look[2] + (pos[2] - look[2]) * zoom];
    } else {
      const bx = g.phase === 'serve' ? (this.serverX || 0) : g.ball.x;
      const fx = clamp(bx * 0.08, -0.8, 0.8);
      pos = [PLAY_CAM.pos[0] + fx * 0.9, PLAY_CAM.pos[1], PLAY_CAM.pos[2]];
      look = [PLAY_CAM.look[0] + fx * 0.8, PLAY_CAM.look[1], PLAY_CAM.look[2]];
      if (zoom > 1) {
        // alejarse en la dirección de la mirada, mirando un poco más alto para ver la red entera
        const ly = look[1] + (zoom - 1) * 0.9;
        pos = [look[0] + (pos[0] - look[0]) * zoom, look[1] + (pos[1] - look[1]) * zoom, look[2] + (pos[2] - look[2]) * zoom];
        look = [look[0], ly, look[2]];
      }
      if (g.shake > 0.01) {
        const s = g.shake * 0.3;
        pos[0] += (Math.random() - 0.5) * s;
        pos[1] += (Math.random() - 0.5) * s;
        look[1] += (Math.random() - 0.5) * s * 0.5;
      }
    }
    if (g.phase === 'intro' && zoom > 1) {
      pos = [look[0] + (pos[0] - look[0]) * zoom, look[1] + (pos[1] - look[1]) * zoom, look[2] + (pos[2] - look[2]) * zoom];
      look = [look[0], look[1] + (zoom - 1) * 0.8, look[2]];
    }
    c.aspect = aspect;
    c.position.set(pos[0], pos[1], pos[2]);
    c.lookAt(look[0], look[1], look[2]);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
  }

  // ---------------------------------------------------------------- fotograma
  render(g, w, h) {
    const game = this.game;
    const dt = this.frame();
    const t = game.time;
    this.vw = w;
    this.vh = h;
    this.serverX = game.server ? game.server.x : 0;
    this.resize(w, h);
    this.u.uTime.value = t;
    this.stage.update(t, dt);
    this.camera(w, h, t);

    for (const q of this.athletes) this.pose(q, t, dt);
    this.poseBall(t, dt);
    this.poseMarkers(t, dt);
    this.drawDust(game.particles);
    this.compose();

    g.clearRect(0, 0, w, h);
    this.hud(g, w, h, t);
  }

  // ------------------------------------------------------------------ poses
  pose(q, t, dt) {
    const { p, m } = q;
    const g = this.game;
    const b = g.ball;
    const side = g.sideOf(p);
    const k = Math.min(1, dt * 15);

    // salto
    let jump = 0;
    let jumpKind = '';
    if (p.jump) {
      const u = clamp(p.jump.t / p.jump.T, 0, 1);
      jump = Math.sin(u * Math.PI) * (p.jump.kind === 'block' ? 0.88 : 0.84);
      jumpKind = p.jump.kind;
    }
    // carrera
    const sp = Math.hypot(p.vx, p.vz);
    const run = clamp(sp / 4.8, 0, 1);
    q.run += dt * (3 + sp * 2.35);
    // orientación: de cara a la red; en intro y resultados, hacia la cámara
    let yawT;
    if (g.phase === 'intro' || g.phase === 'results') {
      yawT = Math.atan2(0 - p.x, 9 - p.z + 3);
      if (g.phase === 'results') yawT = Math.atan2(-p.x, 10);
    } else {
      yawT = side < 0 ? HALF : -HALF;
      const bx = b.x - p.x;
      const bz = b.z - p.z;
      yawT += (side < 0 ? 1 : -1) * clamp(Math.atan2(bz, Math.abs(bx) + 1.3), -0.6, 0.6);
    }
    q.yaw += wrapA(yawT - q.yaw) * Math.min(1, dt * 9);
    m.root.position.set(p.x, jump, p.z);
    m.root.rotation.y = q.yaw;

    // objetivos de la pose
    const tg = {
      bodyY: 0,
      bodyX: 0,
      hipLx: 0,
      hipRx: 0,
      hipLz: -0.06,
      hipRz: 0.06,
      kneeL: 0,
      kneeR: 0,
      shLx: -0.1,
      shRx: -0.1,
      shLz: -0.2,
      shRz: 0.2,
      elL: -0.25,
      elR: -0.25,
      headX: 0,
    };
    let crouchT = 0.2;
    const fx = p.hitFx;
    const swing = p.swing;

    if (g.phase === 'intro' || g.phase === 'results') {
      // de charla en la arena: balanceo y saludo
      crouchT = 0.05;
      tg.shLz = -0.35 - Math.sin(t * 2 + p.i) * 0.1;
      tg.shRz = 0.35 + Math.sin(t * 2 + p.i * 2) * 0.1;
      tg.shLx = -0.3;
      tg.shRx = -0.3;
      if (g.phase === 'results') {
        const won = p.team === g.point?.winner;
        const hop = won ? Math.abs(Math.sin(t * 4.2 + p.i * 1.3)) * 0.22 : 0;
        m.root.position.y = hop;
        if (won) {
          tg.shLz = -2.6 + Math.sin(t * 8 + p.i) * 0.25;
          tg.shRz = 2.6 - Math.sin(t * 8 + p.i) * 0.25;
          tg.elL = -0.1;
          tg.elR = -0.1;
        } else {
          tg.bodyX = 0.12;
          tg.headX = 0.3;
          tg.shLz = -0.05;
          tg.shRz = 0.05;
        }
      }
    } else if (jumpKind) {
      crouchT = 0;
      if (jumpKind === 'block') {
        tg.hipLx = -0.12;
        tg.hipRx = 0.08;
        tg.kneeL = 0.3;
        tg.kneeR = 0.3;
      } else {
        tg.hipLx = -0.55;
        tg.hipRx = 0.25;
        tg.kneeL = 1.0;
        tg.kneeR = 0.55;
        tg.bodyX = -0.12;
      }
    } else if (run > 0.08) {
      crouchT = 0.16;
      const a = run;
      tg.hipLx = -Math.sin(q.run) * 0.85 * a - 0.1;
      tg.hipRx = Math.sin(q.run) * 0.85 * a - 0.1;
      tg.kneeL = Math.max(0, Math.sin(q.run + 0.9)) * 1.25 * a + 0.1;
      tg.kneeR = Math.max(0, -Math.sin(q.run + 0.9)) * 1.25 * a + 0.1;
      tg.bodyX = 0.14 * a;
      tg.bodyY = -Math.abs(Math.sin(q.run)) * 0.045 * a;
      tg.shLx = Math.sin(q.run) * 0.75 * a - 0.15;
      tg.shRx = -Math.sin(q.run) * 0.75 * a - 0.15;
      tg.elL = -0.75 * a - 0.25;
      tg.elR = -0.75 * a - 0.25;
      tg.headX = -0.05;
    } else {
      // espera atenta: rodillas flexionadas, brazos abiertos
      const ready = g.phase === 'serve' || g.phase === 'rally' ? 1 : 0.35;
      crouchT = 0.42 * ready + 0.1;
      tg.bodyX = 0.1 * ready;
      tg.hipLx = -0.18 * ready;
      tg.hipRx = 0.1 * ready;
      tg.kneeL = 0.62 * ready + 0.08;
      tg.kneeR = 0.62 * ready + 0.08;
      tg.shLz = -0.38 - 0.18 * ready;
      tg.shRz = 0.38 + 0.18 * ready;
      tg.shLx = -0.35 - 0.2 * ready;
      tg.shRx = -0.35 - 0.2 * ready;
      tg.elL = -0.55 - 0.35 * ready;
      tg.elR = -0.55 - 0.35 * ready;
      tg.headX = -0.06;
      // balanceo
      tg.bodyY += Math.sin(t * 2.4 + p.i) * 0.012;
    }

    // mira al balón con la cabeza
    if (g.phase !== 'intro' && g.phase !== 'results') {
      tg.headX = clamp(-(b.y - 1.75) * 0.14, -0.4, 0.3);
    }

    // golpeos
    const hit = fx || swing;
    if (hit && g.phase !== 'intro' && g.phase !== 'results') {
      const hk = hit.kind;
      const ht = hit.t;
      if (hk === 'serve') {
        const u = clamp(ht / 0.42, 0, 1);
        tg.shRx = -2.95 * Math.sin(Math.min(1, u * 1.15) * Math.PI * 0.92) - 0.15 * (1 - u);
        tg.shRz = 0.15;
        tg.elR = -0.15;
        tg.shLx = -0.95 * (1 - u) - 0.2;
        tg.shLz = -0.25;
        tg.bodyX = -0.1 * u;
      } else if (hk === 'spike') {
        const u = clamp(ht / 0.36, 0, 1);
        tg.shRx = u < 0.34 ? -2.95 : near(-2.95, -0.5, smooth(0.34, 0.86, u));
        tg.shRz = 0.08;
        tg.elR = -0.12;
        tg.shLx = -0.7;
        tg.shLz = -0.35;
        tg.elL = -0.9;
        tg.bodyX = near(-0.16, 0.18, smooth(0.3, 0.8, u));
      } else if (hk === 'block') {
        tg.shLx = -3.02;
        tg.shRx = -3.02;
        tg.shLz = -0.1;
        tg.shRz = 0.1;
        tg.elL = -0.05;
        tg.elR = -0.05;
        tg.hipLx = 0;
        tg.hipRx = 0;
        tg.kneeL = 0.15;
        tg.kneeR = 0.15;
        tg.bodyX = -0.05;
      } else if (hk === 'receive' || hk === 'free') {
        const u = clamp(ht / 0.36, 0, 1);
        const w = Math.sin(Math.min(1, u * 1.2) * Math.PI);
        tg.shLx = -1.05 - 0.25 * w;
        tg.shRx = -1.05 - 0.25 * w;
        tg.shLz = -0.06;
        tg.shRz = 0.06;
        tg.elL = -0.08;
        tg.elR = -0.08;
        crouchT = Math.max(crouchT, 0.25 + 0.4 * w);
        tg.bodyX = 0.2 * w;
      } else if (hk === 'set') {
        const u = clamp(ht / 0.36, 0, 1);
        const w = Math.sin(Math.min(1, u * 1.15) * Math.PI);
        tg.shLx = -2.5 - 0.25 * w;
        tg.shRx = -2.5 - 0.25 * w;
        tg.shLz = -0.28;
        tg.shRz = 0.28;
        tg.elL = -0.72;
        tg.elR = -0.72;
        crouchT = Math.max(crouchT, 0.3);
      }
    }

    // suavizado
    q.crouch += (crouchT - q.crouch) * k;
    if (!jumpKind) tg.bodyY -= q.crouch * 0.115;
    else tg.bodyY -= 0.02;
    const kk = jumpKind || (fx && fx.kind === 'spike') ? Math.min(1, dt * 24) : k;
    m.body.position.y += (tg.bodyY - m.body.position.y) * k;
    m.body.rotation.x += (tg.bodyX - m.body.rotation.x) * kk;
    m.head.rotation.x += (tg.headX - m.head.rotation.x) * k;

    const set = (o, axis, target, kf = k) => {
      o.rotation[axis] += (target - o.rotation[axis]) * kf;
    };
    set(m.legL.hip, 'x', tg.hipLx, kk);
    set(m.legR.hip, 'x', tg.hipRx, kk);
    set(m.legL.hip, 'z', tg.hipLz);
    set(m.legR.hip, 'z', tg.hipRz);
    set(m.legL.knee, 'x', tg.kneeL, kk);
    set(m.legR.knee, 'x', tg.kneeR, kk);
    set(m.armL.sh, 'x', tg.shLx, kk);
    set(m.armR.sh, 'x', tg.shRx, kk);
    set(m.armL.sh, 'z', tg.shLz, kk);
    set(m.armR.sh, 'z', tg.shRz, kk);
    set(m.armL.el, 'x', tg.elL, kk);
    set(m.armR.el, 'x', tg.elR, kk);
  }

  poseBall(t, dt) {
    const b = this.game.ball;
    const mesh = this.ball;
    if (b.state === 'none') {
      mesh.visible = false;
      return;
    }
    mesh.visible = true;
    mesh.position.set(b.x, b.y, b.z);
    if (b.state === 'held') {
      mesh.rotation.set(0.4, t * 0.4, 0.2);
    } else {
      const sp = Math.hypot(b.vx, b.vy, b.vz);
      mesh.rotation.z -= (b.vx * dt) / BALL_R * 0.45;
      mesh.rotation.x += (b.vz * dt) / BALL_R * 0.45;
      mesh.rotation.y += dt * (0.5 + sp * 0.05);
    }
  }

  poseMarkers(t, dt) {
    const g = this.game;
    const b = g.ball;
    // mirilla del saque
    const serving = g.phase === 'serve';
    this.reticle.visible = serving;
    if (serving) {
      const r = g.reticle;
      this.reticle.position.set(r.x, 0.07, r.z);
      const pulse = 1 + Math.sin(t * 7) * 0.07;
      this.reticle.scale.set(pulse, 1, pulse);
      this.arrow.position.y = 1.85 + Math.abs(Math.sin(t * 4.4)) * 0.35;
      this.arrow.rotation.y = t * 2.6;
      this.arrow.scale.setScalar(1 + Math.sin(t * 9) * 0.08);
    }
    // aro de caída
    const land = g.phase === 'rally' ? g.landing() : null;
    if (land && Math.abs(land.x) < 16 && Math.abs(land.z) < 11) {
      this.landRing.visible = true;
      this.landRing.position.set(land.x, 0.055, land.z);
      const inside = Math.abs(land.x) <= COURT.halfL + 0.1 && Math.abs(land.z) <= COURT.halfW + 0.1;
      this.mLand.color.set(inside ? GOLD : '#ff5a5f').multiplyScalar(1.5 + Math.sin(t * 12) * 0.35);
      const sc = 1 + Math.sin(t * 10) * 0.1;
      this.landRing.scale.set(sc, sc, sc);
    } else this.landRing.visible = false;

    // aros de jugadores
    for (const q of this.athletes) {
      const p = q.p;
      const jump = p.jump ? Math.sin(clamp(p.jump.t / p.jump.T, 0, 1) * Math.PI) * 0.4 : 0;
      const hide = g.phase === 'results';
      q.ring.visible = !hide;
      if (hide) continue;
      q.ring.position.set(p.x, 0.05 + (p.jump ? 0.06 : 0), p.z);
      const side = g.sideOf(p);
      const mine = b.lastTeam === p.team;
      const canHit = !(mine && (b.lastPlayer === p || b.touches >= 3));
      const live = g.phase === 'rally' && b.state === 'live' && b.x * side > -0.3;
      const reach = live && canHit && Math.hypot(b.x - p.x, b.z - p.z) <= REACH && b.y <= 3.1;
      const isServer = g.phase === 'serve' && p === g.server;
      let kGlow = 1.25;
      let sc = 1;
      if (isServer) {
        kGlow = 1.6 + Math.sin(t * 9) * 0.5;
        sc = 1.08 + Math.sin(t * 9) * 0.06;
      }
      if (reach) {
        kGlow = 2.4 + Math.sin(t * 16) * 0.7;
        sc = 1.22 + Math.sin(t * 16) * 0.08;
      }
      q.ringMat.color.set(p.color).multiplyScalar(kGlow);
      q.ringMat.opacity = reach || isServer ? 0.95 : 0.7;
      q.ring.scale.set(sc, sc, sc);
      q.ring.rotation.z = 0;
    }
  }

  // ================================================================== HUD 2D
  hud(g, w, h, t) {
    const game = this.game;
    const u = Math.min(w / 1600, h / 900);
    if (game.phase === 'intro') return this.introHud(g, w, h, u, t);
    if (game.phase === 'results') return this.resultsHud(g, w, h, u, t);
    this.scoreboard(g, w, h, u, t);
    this.nameTags(g, w, h, u, t);
    this.popups(g, w, h, u, t);
    if (game.phase === 'serve') this.serveHint(g, w, h, u, t);
    if (game.phase === 'point' && game.point) this.pointCard(g, w, h, u, t);
    if (game.banner) this.bannerDraw(g, w, h, u, t);
  }

  scoreboard(g, w, h, u, t) {
    const game = this.game;
    const cx = w / 2;
    const pw = 840 * u;
    const ph = 68 * u;
    const y0 = 14 * u;
    const x0 = cx - pw / 2;
    g.fillStyle = 'rgba(14,18,42,0.86)';
    roundRect(g, x0, y0, pw, ph, 22 * u);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.14)';
    g.lineWidth = 2 * u;
    g.stroke();
    const serving = game.phase === 'serve' || game.phase === 'rally' ? game.serveTeam : -1;
    for (const team of game.teams) {
      const left = team.id === 0;
      const bx = left ? x0 : x0 + pw;
      const dir = left ? 1 : -1;
      const isServe = team.id === serving;
      // barra de color del equipo
      g.fillStyle = team.color;
      roundRect(g, left ? x0 + 8 * u : x0 + pw - 18 * u, y0 + 9 * u, 10 * u, ph - 18 * u, 5 * u);
      g.fill();
      // marcador
      const sx = bx + dir * 62 * u;
      g.fillStyle = isServe ? team.color : 'rgba(255,255,255,0.10)';
      roundRect(g, sx - 28 * u, y0 + 8 * u, 56 * u, ph - 16 * u, 15 * u);
      g.fill();
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = isServe ? '#10142c' : '#ffffff';
      g.font = `900 ${Math.round(42 * u)}px system-ui`;
      g.fillText(String(team.score), sx, y0 + ph / 2 + 2 * u);
      // nombres (con sitio para dos nombres largos)
      const nx = bx + dir * 100 * u;
      g.textAlign = left ? 'left' : 'right';
      g.fillStyle = '#ffffff';
      g.font = `800 ${Math.round(19 * u)}px system-ui`;
      const names = team.players.map((p) => p.name).join(' y ');
      g.fillText(names, nx, y0 + 25 * u, 250 * u);
      // segunda línea: puntos de color y saque
      team.players.forEach((p, i) => {
        const dx = nx + dir * (6 * u + i * 17 * u);
        disc(g, dx, y0 + 47 * u, 5.5 * u, p.color);
      });
      if (isServe) {
        g.font = `800 ${Math.round(13.5 * u)}px system-ui`;
        g.fillStyle = GOLD;
        const sub = game.phase === 'serve' ? `SACA ${game.server?.name || ''}`.toUpperCase() : 'AL SAQUE';
        g.fillText(sub, nx + dir * 42 * u, y0 + 47 * u, 180 * u);
      }
    }
    // centro: formato del set
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = GOLD;
    g.font = `900 ${Math.round(16 * u)}px system-ui`;
    g.fillText('A 15', cx, y0 + 25 * u);
    g.fillStyle = 'rgba(255,255,255,0.68)';
    g.font = `800 ${Math.round(12.5 * u)}px system-ui`;
    g.fillText(`ventaja 2 · tope ${CAP}`, cx, y0 + 44 * u);

    // puntos de toques del equipo que tiene el balón
    if (game.phase === 'rally' && game.ball.lastTeam >= 0) {
      const team = game.teams[game.ball.lastTeam];
      const n = clamp(game.ball.touches, 0, 3);
      const yy = y0 + ph + 16 * u;
      g.fillStyle = 'rgba(14,18,42,0.76)';
      roundRect(g, cx - 92 * u, yy - 13 * u, 184 * u, 26 * u, 13 * u);
      g.fill();
      g.textAlign = 'right';
      g.font = `800 ${Math.round(12.5 * u)}px system-ui`;
      g.fillStyle = 'rgba(255,255,255,0.78)';
      g.fillText('TOQUES', cx - 26 * u, yy + 1 * u);
      for (let i = 0; i < 3; i++) {
        disc(g, cx + (6 + i * 19) * u, yy, 7 * u, i < n ? team.color : 'rgba(255,255,255,0.22)');
      }
    }
    g.textBaseline = 'alphabetic';
  }

  nameTags(g, w, h, u, t) {
    const game = this.game;
    for (const p of game.players) {
      const jump = p.jump ? Math.sin(clamp(p.jump.t / p.jump.T, 0, 1) * Math.PI) * 0.84 : 0;
      const at = this.px(p.x, 2.2 + jump, p.z);
      if (!at) continue;
      const [x, y] = at;
      if (x < -80 || x > w + 80 || y < -40 || y > h + 40) continue;
      g.font = `800 ${Math.round(15 * u)}px system-ui`;
      const tw = g.measureText(p.name).width;
      const bw = tw + 22 * u;
      const bh = 25 * u;
      const bx = clamp(x - bw / 2, 6 * u, w - bw - 6 * u);
      const by = Math.max(92 * u, y - bh - 4 * u);
      g.fillStyle = 'rgba(14,18,42,0.8)';
      roundRect(g, bx, by, bw, bh, 12 * u);
      g.fill();
      g.strokeStyle = p.color;
      g.lineWidth = 2.2 * u;
      g.stroke();
      g.fillStyle = '#ffffff';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(p.name, bx + bw / 2, by + bh / 2 + 1 * u);
      // el que saca lleva una pelotita al lado
      if (game.phase === 'serve' && p === game.server) {
        g.font = `${Math.round(13 * u)}px system-ui`;
        g.fillText('🏐', bx + bw + 12 * u, by + bh / 2);
      }
    }
    g.textBaseline = 'alphabetic';
  }

  popups(g, w, h, u, t) {
    for (const q of this.game.popups) {
      const at = this.px(q.x, q.y, q.z);
      if (!at) continue;
      const [x, y] = at;
      if (x < -100 || x > w + 100 || y < -60 || y > h + 60) continue;
      const f = clamp(q.t / q.t0, 0, 1);
      g.globalAlpha = Math.min(1, f * 3);
      const size = (q.text.length > 13 ? 26 : 33) * u * (1 + Math.max(0, f - 0.8) * 1.6);
      label(g, q.text, clamp(x, 130 * u, w - 130 * u), Math.max(130 * u, y - (1 - f) * 34 * u), size, q.color);
      g.globalAlpha = 1;
    }
  }

  serveHint(g, w, h, u, t) {
    const game = this.game;
    const s = game.server;
    if (!s) return;
    const left = Math.max(0, Math.ceil(9 - game.serveT));
    const text = game.serveT > 6.2 ? `⏳ ${s.name} saca solo en ${left} s…` : `🎯 ${s.name} saca: cuando la mirilla pase por donde quieras, ¡toca su botón!`;
    g.font = `800 ${Math.round(19 * u)}px system-ui`;
    const tw = g.measureText(text).width;
    const bw = tw + 44 * u;
    const bx = w / 2 - bw / 2;
    const by = h - 62 * u;
    g.fillStyle = 'rgba(14,18,42,0.84)';
    roundRect(g, bx, by, bw, 40 * u, 20 * u);
    g.fill();
    g.fillStyle = '#ffffff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w / 2, by + 21 * u);
    g.textBaseline = 'alphabetic';
  }

  pointCard(g, w, h, u, t) {
    const game = this.game;
    const p = game.point;
    const dtp = game.time - p.t;
    const k = smooth(0, 0.24, dtp);
    const team = game.teams[p.winner];
    const switching = !!game.pendingSwitch;
    const sub = p.won ? '¡FIN DEL SET!' : switching ? 'A continuación: ¡cambio de campo!' : `${team.players.map((q) => q.name).join(' y ')} se llevan el punto`;
    const size = h * 0.082;
    g.save();
    g.globalAlpha = Math.min(1, k * 1.5);
    g.translate(w / 2, h * 0.4);
    g.scale(0.85 + k * 0.15, 0.85 + k * 0.15);
    g.font = `900 ${Math.round(size)}px system-ui`;
    const tw = g.measureText(p.text).width;
    g.font = `800 ${Math.round(25 * u)}px system-ui`;
    const sw = g.measureText(sub).width;
    const bw = Math.max(tw, sw) + 96 * u;
    g.fillStyle = 'rgba(14,18,42,0.8)';
    roundRect(g, -bw / 2, -size * 0.82, bw, size * 1.62, 34 * u);
    g.fill();
    g.strokeStyle = team.color;
    g.lineWidth = 4 * u;
    g.stroke();
    label(g, p.text, 0, 0, size, shade(team.color, 0.35));
    label(g, sub, 0, size * 0.62, 25 * u, switching || p.won ? GOLD : '#ffffff', 'center', 800);
    g.restore();
  }

  bannerDraw(g, w, h, u, t) {
    const b = this.game.banner;
    const dtb = t - b.t;
    if (dtb < 0 || dtb > 1.8) return;
    const a = Math.min(1, dtb * 6) * Math.min(1, (1.8 - dtb) * 2.4);
    const pop = 1 + Math.max(0, 0.2 - dtb) * 1.4;
    g.save();
    g.globalAlpha = a;
    g.translate(w / 2, h * 0.27);
    g.scale(pop, pop);
    label(g, b.text, 0, 0, 84 * u, b.color || GOLD);
    if (b.sub) label(g, b.sub, 0, 42 * u, 24 * u, '#ffffff', 'center', 800);
    g.restore();
  }

  // ------------------------------------------------------------------ intro
  introHud(g, w, h, u, t) {
    const game = this.game;
    const rem = game.phaseT;
    const el = game.introT;
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, 'rgba(8,14,38,0.62)');
    grd.addColorStop(0.4, 'rgba(8,14,38,0.05)');
    grd.addColorStop(0.62, 'rgba(8,14,38,0.0)');
    grd.addColorStop(1, 'rgba(8,14,38,0.66)');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);

    const titleIn = smooth(0, 0.5, el);
    g.globalAlpha = titleIn;
    label(g, '🏐 VÓLEY SALADO 🏖️', w / 2, h * 0.155, 92 * u, GOLD);
    label(g, '2 contra 2 en la arena · reglas de vóley playa', w / 2, h * 0.155 + 52 * u, 29 * u, '#ffffff', 'center', 800);
    g.globalAlpha = 1;

    if (rem > 3.02) {
      const kk = smooth(0.45, 0.9, el) * smooth(3.02, 3.45, rem);
      if (kk > 0.01) {
        g.globalAlpha = kk;
        const cards = [
          ['🕹️', 'MUÉVETE', 'Arrastra el joystick por tu campo'],
          ['💥', 'TOCA ¡DALE!', 'Saca, recibe, coloca, remata y bloquea'],
          ['🎯', 'APUNTA AL REMATAR', 'Con el joystick, al hueco que quieras'],
          ['🔄', 'REGLAS DE PLAYA', 'A 15 con ventaja de 2 · saque alterno · cambio de campo a los 5'],
        ];
        const cw = 360 * u;
        const gapX = 16 * u;
        const ch = 158 * u;
        const x0 = w / 2 - (cards.length * (cw + gapX) - gapX) / 2;
        const y0 = h - 44 * u - ch;
        cards.forEach(([icon, a, b], i) => {
          const x = x0 + i * (cw + gapX);
          g.fillStyle = 'rgba(14,18,42,0.9)';
          roundRect(g, x, y0, cw, ch, 24 * u);
          g.fill();
          g.strokeStyle = 'rgba(255,228,92,0.35)';
          g.lineWidth = 2 * u;
          g.stroke();
          g.textAlign = 'center';
          g.fillStyle = '#fff';
          g.font = `${Math.round(36 * u)}px system-ui`;
          g.fillText(icon, x + cw / 2, y0 + 52 * u);
          g.fillStyle = GOLD;
          g.font = `900 ${Math.round(23 * u)}px system-ui`;
          g.fillText(a, x + cw / 2, y0 + 88 * u, cw - 24 * u);
          g.fillStyle = '#fff';
          g.font = `700 ${Math.round(17 * u)}px system-ui`;
          // dos líneas si hace falta
          const words = b.split(' ');
          const lines = [];
          let cur = '';
          for (const wd of words) {
            const test = cur ? cur + ' ' + wd : wd;
            if (g.measureText(test).width > cw - 36 * u && cur) {
              lines.push(cur);
              cur = wd;
            } else cur = test;
          }
          if (cur) lines.push(cur);
          lines.slice(0, 2).forEach((ln, j) => g.fillText(ln, x + cw / 2, y0 + 116 * u + j * 22 * u, cw - 24 * u));
        });
        g.globalAlpha = 1;
      }
    }
    if (rem <= 3 && rem > 0) {
      const n = Math.ceil(rem);
      const frac = 1 - (rem - Math.floor(rem)); // 0 → 1 dentro del segundo
      const size = h * (0.2 + 0.06 * Math.max(0, 0.3 - frac) * 3.3);
      g.globalAlpha = Math.min(1, (1 - frac) * 1.6 + 0.45);
      label(g, String(n), w / 2, h * 0.5, size, '#ffffff');
      label(g, '¡Preparados!', w / 2, h * 0.5 + size * 0.62, 34 * u, GOLD);
      g.globalAlpha = 1;
    }
  }

  // ---------------------------------------------------------------- resultados
  resultsHud(g, w, h, u, t) {
    const game = this.game;
    const p = game.point;
    if (!p) return;
    const win = game.teams[p.winner];
    const lose = game.teams[1 - p.winner];
    g.fillStyle = 'rgba(8,12,32,0.8)';
    g.fillRect(0, 0, w, h);
    // confeti
    for (const c of this.confetti) {
      const x = c.r1 * w + Math.sin(t * 1.2 * c.sw + c.r2 * 9) * 36 * u;
      const y = ((c.r2 * h + t * 95 * c.sp) % (h + 40 * u)) - 20 * u;
      g.save();
      g.translate(x, y);
      g.rotate(t * 2.2 * c.sw + c.r2 * 6);
      g.fillStyle = c.col;
      g.globalAlpha = 0.85;
      g.fillRect(-5 * u, -3 * u, 10 * u, 6 * u);
      g.restore();
    }
    label(g, '¡CAMPEONES DE LA ARENA!', w / 2, h * 0.145, 70 * u, GOLD);
    label(g, win.players.map((q) => q.name).join(' y '), w / 2, h * 0.145 + 46 * u, 34 * u, win.color, 'center', 900);
    label(g, `${win.score} – ${lose.score}`, w / 2, h * 0.145 + 132 * u, 90 * u, '#ffffff');
    const cw = 430 * u;
    const ch = 262 * u;
    const gap = 34 * u;
    const y0 = h * 0.145 + 176 * u;
    const x0 = w / 2 - cw - gap / 2;
    this.teamCard(g, x0, y0, cw, ch, win, true, u);
    this.teamCard(g, x0 + cw + gap, y0, cw, ch, lose, false, u);
    label(g, 'El anfitrión elige en su móvil: 🔁 Revancha o 🏠 Menú   ·   (teclado: Enter / Esc)', w / 2, h - 24 * u, 20 * u, 'rgba(255,255,255,0.82)', 'center', 700);
  }

  teamCard(g, x, y, cw, ch, team, winner, u) {
    g.fillStyle = winner ? 'rgba(26,30,62,0.95)' : 'rgba(18,22,48,0.92)';
    roundRect(g, x, y, cw, ch, 26 * u);
    g.fill();
    g.strokeStyle = winner ? GOLD : 'rgba(255,255,255,0.16)';
    g.lineWidth = (winner ? 4 : 2) * u;
    g.stroke();
    // cabecera
    g.fillStyle = team.color;
    roundRect(g, x + 20 * u, y + 18 * u, cw - 40 * u, 40 * u, 14 * u);
    g.fill();
    g.fillStyle = '#0f1329';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `900 ${Math.round(19 * u)}px system-ui`;
    g.fillText(winner ? '🏆 CAMPEONES' : 'SUBCAMPEONES', x + cw / 2, y + 39 * u);
    team.players.forEach((q, i) => {
      const yy = y + 88 * u + i * 82 * u;
      disc(g, x + 42 * u, yy + 2 * u, 13 * u, q.color);
      g.textAlign = 'left';
      g.fillStyle = '#ffffff';
      g.font = `900 ${Math.round(25 * u)}px system-ui`;
      g.fillText(q.name, x + 66 * u, yy + 2 * u, cw - 90 * u);
      g.fillStyle = 'rgba(255,255,255,0.72)';
      g.font = `700 ${Math.round(15.5 * u)}px system-ui`;
      const s = q.stats;
      const one = (n, a, b) => `${n} ${n === 1 ? a : b}`;
      g.fillText(`${one(s.spikes, 'remate', 'remates')} · ${one(s.aces, 'ace', 'aces')} · ${one(s.blocks, 'bloqueo', 'bloqueos')} · ${one(s.digs, 'defensa', 'defensas')}`, x + 66 * u, yy + 28 * u, cw - 90 * u);
    });
    g.textBaseline = 'alphabetic';
  }
}

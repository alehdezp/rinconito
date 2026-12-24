// Render del minigolf: sombras, reflejos, resplandor y marcador. Un lienzo WebGL
// se coloca debajo del 2D, donde solo se pintan textos.
import * as THREE from '/vendor/three.module.js';
import { INK, TAU, clamp, disc, label, roundRect } from '../common.js';
import { View3D } from '../view3d.js';
import { D, HOLES, R, W } from './holes.js';
import { fmt } from './game.js';
import { Stage, THEMES, smooth } from './stage.js';
import { gull, wing } from './props.js';

const TRAIL = 26;
const UP = new THREE.Vector3(0, 1, 0);

export class Renderer extends View3D {
  constructor(game, stage2d) {
    super(stage2d);
    this.game = game;
    Object.assign(this.u, {
      uBalls: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) },
      uHole: { value: new THREE.Vector3() },
    });
    this.buildPlayers();
    this.show = new Map(); // segundos que se ven en cada tarjeta
  }

  dispose() {
    this.stage?.dispose();
    super.dispose();
  }

  /** Aleja la cámara lo justo para que quepa todo el campo bajo el marcador. */
  fit(w, h) {
    const c = this.cam;
    c.aspect = w / h;
    c.updateProjectionMatrix();
    const dir = new THREE.Vector3(0, Math.sin(0.98), Math.cos(0.98));
    const v = new THREE.Vector3();
    const place = (dist, shift) => {
      const look = new THREE.Vector3(0, 0, shift);
      c.position.copy(look).addScaledVector(dir, dist);
      c.lookAt(look);
      c.updateMatrixWorld();
    };
    const box = () => {
      let [x, lo, hi] = [0, 9, -9];
      for (const px of [-W / 2, W / 2]) {
        for (const [y, z] of [[0, D / 2], [1.2, -D / 2]]) {
          v.set(px, y, z).project(c);
          x = Math.max(x, Math.abs(v.x));
          lo = Math.min(lo, v.y);
          hi = Math.max(hi, v.y);
        }
      }
      return { x, lo, hi };
    };
    let dist = 20;
    let shift = 0;
    for (let i = 0; i < 60; i++) {
      place(dist, shift);
      const b = box();
      shift -= ((b.lo + b.hi) / 2 + 0.085) * 3; // deja sitio arriba al marcador
      const k = Math.max(b.x / 0.965, (b.hi - b.lo) / 1.64);
      dist *= 1 + (k - 1) * 0.5;
    }
    place(dist, shift);
    this.home = c.position.clone();
    this.look = new THREE.Vector3(0, 0, shift);
  }

  // ---------------------------------------------------------------- jugadores
  buildPlayers() {
    this.players = this.game.players.map((p) => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 128;
      const g = c.getContext('2d');
      g.fillStyle = p.color;
      g.fillRect(0, 0, 256, 128);
      g.fillStyle = '#ffffff';
      g.fillRect(0, 30, 256, 9);
      g.fillRect(0, 89, 256, 9);
      g.fillStyle = '#fff';
      for (const x of [64, 192]) {
        g.beginPath();
        g.arc(x, 64, 25, 0, TAU);
        g.fill();
      }
      g.fillStyle = INK;
      g.font = '900 38px system-ui';
      g.textAlign = 'center';
      for (const x of [64, 192]) g.fillText(p.name.slice(0, 1).toUpperCase(), x, 78);
      const map = new THREE.CanvasTexture(c);
      map.colorSpace = THREE.SRGBColorSpace;
      const ball = new THREE.Mesh(new THREE.SphereGeometry(R, 36, 24), new THREE.MeshPhysicalMaterial({ map, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08, emissive: p.color, emissiveIntensity: 0.25 }));
      ball.castShadow = true;
      const ring = new THREE.Mesh(new THREE.RingGeometry(R * 1.35, R * 1.75, 40), new THREE.MeshBasicMaterial({ color: p.color, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false, fog: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.renderOrder = 3;
      const arrow = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0).rotateX(-Math.PI / 2),
        new THREE.ShaderMaterial({
          transparent: true,
          depthTest: false,
          depthWrite: false,
          uniforms: { uTime: this.u.uTime, uC: { value: new THREE.Color(p.color) }, uLen: { value: 3 }, uFill: { value: 1 }, uHot: { value: 0 } },
          vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          // Galones que avanzan; la parte llena dice cuánta fuerza hay.
          fragmentShader: `varying vec2 vUv; uniform float uTime, uLen, uFill, uHot; uniform vec3 uC;
            void main(){ float x = vUv.x * uLen; float y = abs(vUv.y - 0.5) * 2.0; float w = mix(0.8, 0.5, vUv.x); 
              float ch = fract((x + y * 0.42 - uTime * (1.2 + uHot * 3.0)) / 0.62); float on = smoothstep(0.42, 0.5, ch) * smoothstep(1.0, 0.92, ch);
              float body = smoothstep(w, w - 0.08, y); float full = step(vUv.x, uFill);
              float edge = smoothstep(w, w - 0.04, y) - smoothstep(w - 0.14, w - 0.2, y);
              float a = body * (0.28 + on * 0.72 * full) * smoothstep(0.0, 0.06, vUv.x) * smoothstep(1.0, 0.9, vUv.x);
              vec3 c = mix(uC * 0.5, mix(uC * 1.7, vec3(2.4, 2.2, 1.6), uHot), on * full);
              gl_FragColor = vec4(mix(c, vec3(0.02, 0.01, 0.05), edge * 0.75), max(a, edge * 0.75 * smoothstep(1.0, 0.9, vUv.x))); }`,
        }),
      );
      arrow.renderOrder = 2;
      const tg = new THREE.BufferGeometry();
      tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL * 6), 3));
      const col = new Float32Array(TRAIL * 8);
      const cc = new THREE.Color(p.color).multiplyScalar(1.5);
      const idx = [];
      for (let i = 0; i < TRAIL; i++) {
        const a = (1 - i / (TRAIL - 1)) ** 1.5 * 0.75;
        col.set([cc.r, cc.g, cc.b, a, cc.r, cc.g, cc.b, a], i * 8);
        if (i < TRAIL - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      }
      tg.setAttribute('color', new THREE.BufferAttribute(col, 4));
      tg.setIndex(idx);
      const trail = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      trail.frustumCulled = false;
      // Gaviota.
      const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
      const bird = new THREE.Group();
      bird.add(new THREE.Mesh(gull(p.color), mat));
      const wings = [-1, 1].map((s) => {
        const m = new THREE.Mesh(wing(s), mat);
        m.position.set(s * 0.14, 0.08, 0.02);
        bird.add(m);
        return m;
      });
      bird.scale.setScalar(1.25);
      bird.traverse((o) => (o.castShadow = true));
      const mark = new THREE.Mesh(new THREE.RingGeometry(1.35, 1.6, 40), new THREE.MeshBasicMaterial({ color: p.color, transparent: true, opacity: 0.6, depthTest: false, depthWrite: false }));
      mark.rotation.x = -Math.PI / 2;
      this.scene.add(ball, ring, arrow, trail, bird, mark);
      return { p, ball, ring, arrow, trail, bird, wings, mark, hist: [], last: null, birdY: 0 };
    });
  }

  // ------------------------------------------------------------------- hoyo
  setHole() {
    const g = this.game;
    this.course = g.course;
    this.stage?.dispose();
    this.stage = new Stage(g.course, this.u);
    this.scene.add(this.stage.group);
    this.light(THEMES[g.course.def.theme]);
    for (const m of this.players) {
      m.hist = [];
      m.last = null;
    }
  }

  posePlayer(m, t, dt) {
    const { p, ball, ring, arrow, trail, bird, mark } = m;
    const game = this.game;
    const isBall = p.state === 'ball';
    const inHole = p.state === 'in';
    ball.visible = isBall || (inHole && p.stateT > 0.55) || (p.state === 'sink' && p.stateT > 0.85);
    let y = p.y + R;
    if (inHole) y -= (1.1 - p.stateT) * 2.6;
    if (p.state === 'sink') y -= (1.1 - p.stateT) * 4;
    if (p.buried) y -= 0.24 - 0.1 * p.dig;
    ball.position.set(p.x + (p.buried ? Math.sin(t * 50) * 0.03 * p.dig : 0), y, p.z);
    // Rueda de verdad: gira según lo que ha avanzado.
    if (m.last) {
      const dx = p.x - m.last.x;
      const dz = p.z - m.last.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.0005 && d < 2) ball.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(dz / d, 0, -dx / d), d / R));
    }
    m.last = { x: p.x, z: p.z };
    ring.visible = isBall;
    ring.position.set(p.x, 0.16, p.z);
    ring.scale.setScalar(1 + 0.07 * Math.sin(t * 5));

    // Flecha: larga y llena cuando el palo está listo.
    const u = arrow.material.uniforms;
    arrow.visible = isBall && !p.buried && (game.phase === 'play' || game.phase === 'intro') && (!p.isBot || p.keyboard);
    if (arrow.visible) {
      const ready = 0.3 + 0.7 * clamp((game.clock - p.hitAt) / 1.1, 0, 1);
      const power = p.charge ?? (p.pull > 0.03 ? p.pull : null);
      const len = power != null ? 1.4 + power * 4.6 : 1.3 + ready * 2.1;
      arrow.position.set(p.x + Math.cos(p.aim) * 0.6, 0.2, p.z + Math.sin(p.aim) * 0.6);
      arrow.rotation.y = -p.aim;
      arrow.scale.set(len, 1, 0.95);
      u.uLen.value = len;
      u.uFill.value = power != null ? 1 : ready >= 0.995 ? 1 : ready;
      u.uHot.value = power ?? 0;
    }

    // Estela.
    if (isBall) m.hist.unshift([p.x, p.y + 0.22, p.z]);
    else if (m.hist.length) m.hist.pop();
    if (m.hist.length > TRAIL) m.hist.pop();
    const pos = trail.geometry.attributes.position;
    const v = Math.hypot(p.vx, p.vz);
    trail.visible = m.hist.length > 2 && (v > 1 || !isBall);
    for (let i = 0; i < TRAIL; i++) {
      const a = m.hist[Math.min(i, m.hist.length - 1)] || [p.x, 0, p.z];
      const b = m.hist[Math.min(i + 1, m.hist.length - 1)] || a;
      let dx = a[0] - b[0];
      let dz = a[2] - b[2];
      const d = Math.hypot(dx, dz) || 1;
      if (d > 2.5) m.hist.length = Math.min(m.hist.length, i + 1); // reapareció: corta la estela
      const w = (R * 0.8 * (1 - i / TRAIL)) / d;
      dx *= w;
      dz *= w;
      pos.setXYZ(i * 2, a[0] - dz, a[1], a[2] + dx);
      pos.setXYZ(i * 2 + 1, a[0] + dz, a[1], a[2] - dx);
    }
    pos.needsUpdate = true;

    bird.visible = mark.visible = p.state === 'bird';
    if (bird.visible) {
      const b = p.bird;
      m.birdY += ((b.dive > 0 ? 0.8 : 3 + Math.sin(t * 2.2) * 0.2) - m.birdY) * Math.min(1, dt * 10);
      bird.position.set(b.x, m.birdY, b.z);
      const sp = Math.hypot(b.vx, b.vz);
      if (sp > 0.6) {
        let a = Math.atan2(b.vx, b.vz) - bird.rotation.y;
        a -= Math.round(a / TAU) * TAU;
        bird.rotation.y += a * Math.min(1, dt * 9);
        bird.rotation.z = clamp(-a * 0.7, -0.6, 0.6);
      }
      bird.rotation.x = b.dive > 0 ? 0.9 : sp * 0.02;
      const f = Math.sin(t * (b.dive > 0 ? 34 : 13)) * 0.65;
      m.wings[0].rotation.z = -f - 0.1;
      m.wings[1].rotation.z = f + 0.1;
      mark.position.set(b.x, 0.2, b.z);
      mark.scale.setScalar(b.cd > 0 ? 0.7 : 1 + Math.sin(t * 8) * 0.05);
      mark.material.opacity = b.cd > 0 ? 0.25 : 0.75;
    } else m.birdY = 0.5;
    this.u.uBalls.value[this.players.indexOf(m)].set(p.x, p.z, 0, isBall && p.y < 0.4 ? 1 : 0);
  }

  poseCamera(t) {
    const g = this.game;
    const c = this.cam;
    // Entrada: del hoyo a la vista general, para saber adónde hay que ir.
    const dur = g.hole === 0 ? 9 : 4.5;
    const k = g.phase === 'intro' ? smooth(0.1, 2.6, dur - g.phaseT) : 1;
    const h = g.course.hole(g.worldT);
    const from = new THREE.Vector3(h.x + Math.sin(t * 0.3) * 2, 6.5, h.z + 9.5);
    const at = new THREE.Vector3(h.x, 0.8, h.z);
    c.position.copy(from).lerp(this.home, k);
    const look = at.lerp(this.look, k);
    if (g.shake > 0) {
      c.position.x += (Math.random() - 0.5) * g.shake * 0.5;
      c.position.y += (Math.random() - 0.5) * g.shake * 0.5;
    }
    c.up.copy(UP);
    c.lookAt(look);
  }

  render(g, w, h) {
    const game = this.game;
    const dt = this.frame();
    if (this.course !== game.course) this.setHole();
    this.resize(w, h);
    const t = game.time;
    this.u.uTime.value = t;
    const hole = game.course.hole(game.worldT);
    this.u.uHole.value.set(hole.x, hole.z, 0);
    this.stage.update(t, game.worldT, dt);
    for (const m of this.players) this.posePlayer(m, t, dt);
    this.drawDust(game.particles);
    this.poseCamera(t);

    this.compose();
    g.clearRect(0, 0, w, h);
    this.hud(g, w, h, t, dt);
  }

  // ---------------------------------------------------------------- marcador
  hud(g, w, h, t, dt) {
    const game = this.game;
    const u = Math.min(w / 1600, h / 900);
    if (game.phase === 'results') return;
    if (game.phase !== 'intro') {
      for (const p of game.players) {
        if (p.state !== 'ball' && p.state !== 'bird') continue;
        const [x, y] = p.state === 'bird' ? this.at(p.bird.x, 4.2, p.bird.z, w, h) : this.at(p.x, p.y + 1.05, p.z, w, h);
        label(g, p.name, x, y, 17 * u, p.color, 'center', 800);
        if (p.buried) {
          g.fillStyle = INK;
          roundRect(g, x - 34 * u, y - 34 * u, 68 * u, 13 * u, 6 * u);
          g.fill();
          g.fillStyle = '#ffe45c';
          roundRect(g, x - 31 * u, y - 31 * u, Math.max(3, 62 * u * clamp(p.dig, 0, 1)), 7 * u, 3 * u);
          g.fill();
        }
      }
      for (const q of game.popups) {
        const f = q.t / q.t0;
        const b = q.p;
        const [x, y] = this.at(b.state === 'ball' ? b.x : q.x, 1.6, b.state === 'ball' ? b.z : q.z, w, h);
        g.globalAlpha = Math.min(1, f * 4);
        const k = 1 + Math.max(0, f - 0.85) * 3;
        label(g, q.text, clamp(x, 170 * u, w - 170 * u), y - 26 * u - (1 - f) * 34 * u, 30 * u * k, q.color);
        g.globalAlpha = 1;
      }
    }
    this.cards(g, w, u, dt);
    if (game.phase === 'play') this.clock(g, w, h, u, t);
    if (game.phase === 'intro') this.intro(g, w, h, u);
    if (game.phase === 'score') this.score(g, w, h, u);
    const b = game.banner;
    if (b && t - b.t < 0.85) {
      const f = (t - b.t) / 0.85;
      g.globalAlpha = Math.min(1, (1 - f) * 3);
      label(g, b.text, w / 2, h * 0.58, h * 0.24 * (1 + Math.max(0, 0.25 - f) * 1.6), b.color || '#ffc312');
      g.globalAlpha = 1;
    }
  }

  /** Una tarjeta por jugador: segundos en total y qué le pasa ahora. */
  cards(g, w, u, dt) {
    const game = this.game;
    const n = game.players.length;
    const cw = 250 * u;
    const gap = 14 * u;
    const live = (p) => (game.phase === 'play' ? p.total + (p.done ? p.times[game.hole] : game.clock) : p.total);
    const best = Math.min(...game.players.map((p) => p.total));
    game.players.forEach((p, i) => {
      // Dos a cada lado, para dejar el centro al reloj.
      const left = i < Math.ceil(n / 2);
      const k = left ? i : i - n;
      const x = left ? 24 * u + k * (cw + gap) : w - 24 * u + k * (cw + gap) + gap;
      const y = 18 * u;
      const hh = 66 * u;
      g.fillStyle = 'rgba(18,15,38,0.82)';
      roundRect(g, x, y, cw, hh, 18 * u);
      g.fill();
      g.fillStyle = p.color;
      roundRect(g, x, y, 12 * u, hh, 6 * u);
      g.fill();
      const lead = best > 0 && p.total === best;
      g.textAlign = 'left';
      g.fillStyle = '#fff';
      g.font = `800 ${Math.round(20 * u)}px system-ui`;
      g.fillText(`${lead ? '👑 ' : ''}${p.name}`, x + 26 * u, y + 28 * u, cw - 125 * u);
      const st = game.phase !== 'play' ? (p.isBot && !p.keyboard ? 'bot' : '') : p.done ? `dentro en ${fmt(p.times[game.hole])}` : p.state === 'sink' ? '¡al agua!' : p.buried ? '¡enterrada!' : 'jugando';
      g.font = `700 ${Math.round(15 * u)}px system-ui`;
      g.fillStyle = p.done ? '#7dff9a' : p.buried || p.state === 'sink' ? '#ffe45c' : '#b7b2d8';
      g.fillText(st, x + 26 * u, y + 51 * u);
      const val = live(p);
      const cur = this.show.get(p.id) ?? val;
      const next = Math.abs(val - cur) < 0.2 || val < cur ? val : cur + (val - cur) * Math.min(1, dt * 5);
      this.show.set(p.id, next);
      g.textAlign = 'right';
      g.font = `900 ${Math.round(32 * u)}px system-ui`;
      g.fillStyle = '#fff';
      g.fillText(fmt(next), x + cw - 16 * u, y + 44 * u);
    });
  }

  clock(g, w, h, u, t) {
    const game = this.game;
    const last = game.closing != null;
    const hurry = last && game.closing < 6;
    const y = 18 * u;
    g.fillStyle = hurry ? `rgba(200,20,50,${0.75 + 0.2 * Math.sin(t * 14)})` : 'rgba(18,15,38,0.82)';
    roundRect(g, w / 2 - 118 * u, y, 236 * u, 84 * u, 22 * u);
    g.fill();
    g.textAlign = 'center';
    g.fillStyle = '#fff';
    g.font = `900 ${Math.round(50 * u)}px system-ui`;
    g.fillText(fmt(last ? Math.max(0, game.closing) : game.clock), w / 2, y + 50 * u);
    g.font = `800 ${Math.round(15 * u)}px system-ui`;
    g.fillStyle = last ? '#ffe45c' : '#b7b2d8';
    g.fillText(last ? '¡QUEDAN!' : `HOYO ${game.hole + 1} DE ${HOLES.length}`, w / 2, y + 73 * u);
    if (game.clock < 5) label(g, game.course.def.tip, w / 2, h - 26 * u, 24 * u, '#fff', 'center', 800);
    if (game.players[0].keyboard && game.clock > 5) label(g, 'A / D apuntar · mantener espacio y soltar', w / 2, h - 24 * u, 18 * u, '#fff', 'center', 700);
  }

  intro(g, w, h, u) {
    const game = this.game;
    const dur = game.hole === 0 ? 9 : 4.5;
    const k = smooth(0, 0.5, dur - game.phaseT) * smooth(0, 0.35, game.phaseT - 0.1);
    g.globalAlpha = k;
    const first = game.hole === 0;
    const y = h * (first ? 0.2 : 0.3);
    label(g, `HOYO ${game.hole + 1}`, w / 2, y, 40 * u, '#ffe45c');
    label(g, game.course.def.name.toUpperCase(), w / 2, y + 74 * u, 78 * u, '#ffffff');
    label(g, game.course.def.tip, w / 2, y + 122 * u, 28 * u, '#ffffff', 'center', 800);
    if (first) {
      const steps = [
        ['📱', 'INCLINA', 'para apuntar'],
        ['🏌️', 'MANTÉN Y GOLPEA', 'con la muñeca, como un palo'],
        ['⏱️', 'NO ESPERES', 'pégale aunque aún ruede'],
      ];
      const cw = 400 * u;
      steps.forEach(([icon, a, b], i) => {
        const x = w / 2 + (i - 1) * (cw + 22 * u) - cw / 2;
        const yy = h * 0.52;
        g.fillStyle = 'rgba(18,15,38,0.9)';
        roundRect(g, x, yy, cw, 210 * u, 28 * u);
        g.fill();
        g.textAlign = 'center';
        g.font = `${Math.round(66 * u)}px system-ui`;
        g.fillStyle = '#fff';
        g.fillText(icon, x + cw / 2, yy + 80 * u);
        g.font = `900 ${Math.round(32 * u)}px system-ui`;
        g.fillStyle = '#ffe45c';
        g.fillText(a, x + cw / 2, yy + 134 * u);
        g.font = `700 ${Math.round(22 * u)}px system-ui`;
        g.fillStyle = '#fff';
        g.fillText(b, x + cw / 2, yy + 172 * u);
      });
      label(g, 'Gana quien tarde MENOS SEGUNDOS en los seis hoyos. Los golpes no cuentan.', w / 2, h * 0.82, 26 * u, '#fff', 'center', 800);
    }
    g.globalAlpha = 1;
  }

  score(g, w, h, u) {
    const game = this.game;
    const k = smooth(0, 0.35, 5.5 - game.phaseT);
    const rank = game.ranking();
    const pw = 760 * u;
    const ph = (130 + rank.length * 74) * u;
    const x = w / 2 - pw / 2;
    const y = h * 0.54 - ph / 2 + (1 - k) * 60 * u;
    g.globalAlpha = k;
    g.fillStyle = 'rgba(18,15,38,0.93)';
    roundRect(g, x, y, pw, ph, 30 * u);
    g.fill();
    label(g, game.hole + 1 < HOLES.length ? `TRAS EL HOYO ${game.hole + 1}` : '¡ÚLTIMO HOYO!', w / 2, y + 62 * u, 42 * u, '#ffe45c');
    g.textAlign = 'right';
    g.font = `700 ${Math.round(17 * u)}px system-ui`;
    g.fillStyle = '#b7b2d8';
    g.fillText('este hoyo', x + pw - 210 * u, y + 98 * u);
    g.fillText('total', x + pw - 40 * u, y + 98 * u);
    const fastest = Math.min(...game.players.map((p) => p.times[game.hole]));
    rank.forEach((p, i) => {
      const yy = y + (142 + i * 74) * u;
      g.fillStyle = i ? 'rgba(255,255,255,0.05)' : 'rgba(255,196,18,0.16)';
      roundRect(g, x + 20 * u, yy - 36 * u, pw - 40 * u, 64 * u, 16 * u);
      g.fill();
      g.textAlign = 'left';
      g.font = `900 ${Math.round(34 * u)}px system-ui`;
      g.fillStyle = '#fff';
      g.fillText(`${i + 1}º`, x + 40 * u, yy + 9 * u);
      disc(g, x + 128 * u, yy - 3 * u, 16 * u, p.color);
      g.fillStyle = '#fff';
      g.fillText(p.name, x + 160 * u, yy + 9 * u, 250 * u);
      g.textAlign = 'right';
      const tm = p.times[game.hole];
      g.font = `800 ${Math.round(28 * u)}px system-ui`;
      g.fillStyle = tm === fastest ? '#7dff9a' : p.done ? '#fff' : '#ff8a9a';
      g.fillText(`${tm === fastest ? '⚡ ' : p.done ? '' : '🐌 '}${fmt(tm)}`, x + pw - 210 * u, yy + 8 * u);
      g.font = `900 ${Math.round(38 * u)}px system-ui`;
      g.fillStyle = '#fff';
      g.fillText(fmt(p.total), x + pw - 40 * u, yy + 11 * u);
    });
    g.globalAlpha = 1;
  }
}

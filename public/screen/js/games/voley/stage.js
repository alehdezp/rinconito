// La playa de Vóley Salado: arena, pista con su red, mar con olas, palmeras,
// chiringuito, sombrillas y un roque al fondo. Todo generado por código.
import * as THREE from '/vendor/three.module.js';
import { Part, joint } from '../cabras/models.js';
import { BALL_R, COURT, NET_H, NET_HALF } from './game.js';

const TAU = Math.PI * 2;
const HALF = Math.PI / 2;
const C = new THREE.Color();

export const THEME = {
  sun: ['#fff1d2', 3.15, [-11, 18, 12]],
  sky: ['#8fd0ff', '#f4d6a6', 1.45],
  fog: ['#d8edf6', 80, 330],
  dome: ['#1b62c6', '#7fc9ef', '#ffeacb'],
};

function sandTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#f0d498';
  g.fillRect(0, 0, 512, 512);
  // granitos
  for (let i = 0; i < 5200; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const s = 1 + Math.random() * 2.2;
    g.fillStyle = Math.random() < 0.5 ? `rgba(160,120,60,${0.05 + Math.random() * 0.1})` : `rgba(255,246,220,${0.08 + Math.random() * 0.14})`;
    g.fillRect(x, y, s, s);
  }
  // rastrilladas suaves
  g.lineWidth = 2;
  for (let k = 0; k < 14; k++) {
    g.strokeStyle = `rgba(140,100,50,${0.035 + Math.random() * 0.03})`;
    g.beginPath();
    const y0 = (k / 14) * 512 + 8;
    for (let x = 0; x <= 512; x += 16) g.lineTo(x, y0 + Math.sin(x * 0.03 + k) * 6);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function netTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 64;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 512, 64);
  g.fillStyle = 'rgba(240,246,255,0.10)';
  g.fillRect(0, 0, 512, 64);
  g.strokeStyle = 'rgba(18,24,52,0.95)';
  g.lineWidth = 3.5;
  for (let x = 0; x <= 512; x += 16) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, 64);
    g.stroke();
  }
  for (let y = 0; y <= 64; y += 16) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(512, y);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, 1);
  return t;
}

function signTexture(text) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#1c5fa8';
  g.fillRect(0, 0, 512, 128);
  g.strokeStyle = '#ffe45c';
  g.lineWidth = 10;
  g.strokeRect(10, 10, 492, 108);
  g.fillStyle = '#fff7dd';
  g.font = '900 54px system-ui';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 256, 68, 470);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Stage {
  constructor() {
    this.group = new THREE.Group();
    this.solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 });
    this.sandTex = sandTexture();
    this.buildSand();
    this.buildCourt();
    this.buildNet();
    this.buildSky();
    this.buildSea();
    this.buildFar();
    this.buildPalms();
    this.buildChiringuito();
    this.buildBeachBits();
    this.buildGulls();
    this.buildClouds();
  }

  mesh(part, parent = this.group) {
    const o = new THREE.Mesh(part.finish(null, [0, 0, 0], null).geometry, this.solid);
    o.castShadow = true;
    o.receiveShadow = true;
    parent.add(o);
    return o;
  }

  // ------------------------------------------------------------------ arena
  buildSand() {
    const map = this.sandTex;
    map.repeat.set(26, 15);
    const sand = new THREE.Mesh(new THREE.PlaneGeometry(340, 140), new THREE.MeshStandardMaterial({ map, roughness: 1 }));
    sand.rotation.x = -HALF;
    sand.position.set(0, 0, 30); // de z = -40 a z = 100
    sand.receiveShadow = true;
    this.group.add(sand);
    // Pista recién rastrillada, un poco más clara.
    const ct = map.clone();
    ct.needsUpdate = true;
    ct.repeat.set(5.5, 2.9);
    const court = new THREE.Mesh(new THREE.PlaneGeometry(18.2, 9.8), new THREE.MeshStandardMaterial({ map: ct, color: '#fff5dc', roughness: 1 }));
    court.rotation.x = -HALF;
    court.position.set(0, 0.015, 0);
    court.receiveShadow = true;
    this.group.add(court);
  }

  buildCourt() {
    const lineMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.65 });
    const line = (w, d, x, z) => {
      const o = new THREE.Mesh(new THREE.BoxGeometry(w, 0.02, d), lineMat);
      o.position.set(x, 0.032, z);
      o.receiveShadow = true;
      this.group.add(o);
    };
    const L = COURT.halfL;
    const W = COURT.halfW;
    line(0.1, W * 2 + 0.1, -L, 0);
    line(0.1, W * 2 + 0.1, L, 0);
    line(L * 2 + 0.1, 0.1, 0, -W);
    line(L * 2 + 0.1, 0.1, 0, W);
  }

  buildNet() {
    const g = new THREE.Group();
    // postes
    const postMat = new THREE.MeshStandardMaterial({ color: '#f6f7fb', roughness: 0.45, metalness: 0.1 });
    const bandMat = new THREE.MeshStandardMaterial({ color: '#1c5fd0', roughness: 0.5 });
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 2.95, 14), postMat);
      post.position.set(0, 1.475, s * 4.56);
      post.castShadow = true;
      g.add(post);
      for (const y of [0.5, 2.2]) {
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.083, 0.083, 0.16, 14), bandMat);
        band.position.set(0, y, s * 4.56);
        g.add(band);
      }
    }
    // malla
    const net = new THREE.Mesh(
      new THREE.PlaneGeometry(8.84, NET_H - 1.46),
      new THREE.MeshBasicMaterial({ map: netTexture(), transparent: true, side: THREE.DoubleSide, depthWrite: false, opacity: 1 }),
    );
    net.rotation.y = HALF;
    net.position.set(0, (NET_H + 1.46) / 2, 0);
    g.add(net);
    // cinta superior e inferior
    const white = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 });
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 8.84), white);
    top.position.set(0, NET_H + 0.02, 0);
    top.castShadow = true;
    g.add(top);
    const bottom = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.045, 8.84), white);
    bottom.position.set(0, 1.46, 0);
    g.add(bottom);
    // antenas a rayas rojas y blancas
    const ant = new Part();
    for (const s of [-1, 1]) {
      const z = s * 4.04;
      for (let i = 0; i < 8; i++) {
        const y0 = NET_H - 0.12 + i * 0.14;
        ant.limb([0, y0, z], [0, y0 + 0.14, z], 0.024, 0.024, i % 2 ? '#ffffff' : '#ff3b4e', 8);
      }
      ant.ball([0, NET_H - 0.12, z], 0.032, '#ff3b4e', [0, 0, 0], 8);
    }
    const antennas = this.mesh(ant, g);
    antennas.castShadow = false;
    this.net = g;
    this.group.add(g);
  }

  // -------------------------------------------------------------------- cielo
  buildSky() {
    const th = THEME;
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(600, 40, 24),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          a: { value: new THREE.Color(th.dome[0]) },
          b: { value: new THREE.Color(th.dome[1]) },
          c: { value: new THREE.Color(th.dome[2]) },
          sunDir: { value: new THREE.Vector3(-0.42, 0.62, -0.66).normalize() },
        },
        vertexShader: 'varying vec3 v; void main(){ v = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `varying vec3 v; uniform vec3 a, b, c, sunDir;
          void main(){
            float y = v.y;
            vec3 k = mix(c, b, smoothstep(-0.02, 0.2, y));
            k = mix(k, a, smoothstep(0.16, 0.72, y));
            float s = max(dot(normalize(v), normalize(sunDir)), 0.0);
            k += vec3(1.0, 0.86, 0.62) * (pow(s, 180.0) * 3.2 + pow(s, 14.0) * 0.32);
            gl_FragColor = vec4(k, 1.0);
          }`,
      }),
    );
    dome.renderOrder = -2;
    this.group.add(dome);
  }

  buildSea() {
    const geo = new THREE.PlaneGeometry(800, 250, 1, 1);
    this.seaU = { uTime: { value: 0 } };
    const sea = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({
        uniforms: this.seaU,
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `varying vec2 vUv; uniform float uTime;
          void main(){
            float shore = vUv.y; // 0 en la orilla, 1 en el horizonte
            vec3 shallow = vec3(0.18, 0.72, 0.74);
            vec3 mid = vec3(0.06, 0.46, 0.72);
            vec3 deep = vec3(0.05, 0.28, 0.58);
            vec3 col = mix(shallow, mid, smoothstep(0.0, 0.16, shore));
            col = mix(col, deep, smoothstep(0.12, 0.7, shore));
            // olas que llegan a la orilla
            float w1 = sin((shore * 95.0 + uTime * 1.25) + sin(vUv.x * 55.0 + uTime * 0.4) * 1.6);
            float foam = smoothstep(0.9, 1.0, w1) * (1.0 - smoothstep(0.0, 0.34, shore));
            float w2 = sin((shore * 46.0 + uTime * 0.8) + sin(vUv.x * 23.0 - uTime * 0.3) * 2.2);
            foam += smoothstep(0.95, 1.0, w2) * (1.0 - smoothstep(0.0, 0.5, shore)) * 0.7;
            // espuma de la orilla
            float edge = smoothstep(0.028, 0.0, shore + sin(vUv.x * 140.0 + uTime * 1.1) * 0.009 + sin(vUv.x * 40.0 - uTime * 0.6) * 0.006);
            // brillos del sol
            float gl = smoothstep(0.992, 1.0, sin(vUv.x * 1200.0 + uTime * 1.8) * sin(shore * 520.0 - uTime * 1.2 + vUv.x * 30.0));
            col += gl * vec3(1.0, 0.95, 0.8) * 0.9 * smoothstep(0.06, 0.4, shore);
            col = mix(col, vec3(1.0), clamp(foam * 0.55 + edge, 0.0, 1.0));
            col = mix(col, vec3(0.74, 0.88, 0.95), smoothstep(0.62, 1.0, shore));
            gl_FragColor = vec4(col, 1.0);
          }`,
      }),
    );
    sea.rotation.x = -HALF;
    sea.position.set(0, 0.035, -9.4 - 125); // de z = -9.4 hasta el horizonte
    this.group.add(sea);
    // orilla: franja de espuma que respira
    const foam = new THREE.Mesh(
      new THREE.PlaneGeometry(90, 0.55),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85 }),
    );
    foam.rotation.x = -HALF;
    foam.position.set(0, 0.06, -9.35);
    this.group.add(foam);
    this.foam = foam;
  }

  /** Islas al fondo, un roque volcánico y alguna barca. */
  buildFar() {
    const hazy = new THREE.MeshStandardMaterial({ color: '#6f8fb8', roughness: 1, flatShading: true });
    const island = (x, z, w, h) => {
      const o = new THREE.Mesh(new THREE.ConeGeometry(w, h, 7, 3), hazy);
      o.position.set(x, h * 0.3, z);
      o.scale.z = 0.5;
      o.rotation.y = x * 0.01;
      this.group.add(o);
      const o2 = new THREE.Mesh(new THREE.ConeGeometry(w * 0.55, h * 0.7, 6, 2), hazy);
      o2.position.set(x + w * 0.6, h * 0.16, z + 2);
      o2.scale.z = 0.5;
      this.group.add(o2);
    };
    island(-110, -235, 62, 26);
    island(-48, -260, 40, 15);
    island(120, -250, 70, 20);
    // roque a la izquierda, más cerca
    const rock = new Part();
    rock.limb([0, 0, 0], [0, 6.2, 0], 2.9, 1.5, '#8a725c', 9);
    rock.limb([0, 6.0, 0], [0.5, 9.2, 0.2], 1.5, 0.9, '#9a8168', 8);
    rock.ball([0.5, 9.4, 0.2], [1.0, 0.8, 1.0], '#8a725c', [0, 0, 0], 8);
    rock.limb([1.4, 0, 1.2], [1.2, 4.6, 1.0], 1.8, 0.9, '#7a6450', 8);
    // base de arena
    rock.ball([0, -0.6, 0], [7.5, 1.5, 4.5], '#efd49a', [0, 0, 0], 12);
    const r = this.mesh(rock);
    r.position.set(-27, 0, -30);
    r.rotation.y = 0.5;
    // barca blanca con una vela
    const boat = new Part();
    boat.add(new THREE.BoxGeometry(3.2, 0.5, 0.9), '#ffffff', { p: [0, 0.25, 0] });
    boat.add(new THREE.BoxGeometry(2.2, 0.16, 0.7), '#2f8fff', { p: [-0.1, 0.55, 0] });
    boat.limb([0.2, 0.6, 0], [0.2, 3.4, 0], 0.05, 0.04, '#d9c8a8', 6);
    boat.add(new THREE.ConeGeometry(0.9, 2.5, 3), '#fff7e6', { p: [0.2, 2.15, 0], s: [1, 1, 0.08], r: [0, 0, 0] });
    const b = this.mesh(boat);
    b.position.set(13, 0.1, -34);
    b.rotation.y = -0.5;
    this.boat = b;
  }

  // ----------------------------------------------------------------- palmeras
  palm(scale, lean, phase) {
    const g = new THREE.Group();
    const top = new Part();
    const segs = 7;
    let px = 0;
    for (let i = 0; i < segs; i++) {
      const y0 = i * 0.8;
      const y1 = y0 + 0.82;
      const x1 = lean * 1.5 * ((i + 1) / segs) ** 2;
      top.limb([px, y0, 0], [x1, y1, 0], 0.24 - i * 0.022, 0.215 - i * 0.022, i % 2 ? '#9c6d40' : '#82552e', 8);
      px = x1;
    }
    const ty = segs * 0.8 + 0.25;
    // corona de hojas
    const n = 9;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU + 0.3;
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      const c1 = k % 2 ? '#2f8f4a' : '#49b35c';
      const c2 = k % 2 ? '#3aa356' : '#59c46a';
      const p1 = [px + dx * 1.05, ty + 0.55, dz * 1.05];
      const p2 = [px + dx * 2.05, ty + 0.25, dz * 2.05];
      const p3 = [px + dx * 2.75, ty - 0.45, dz * 2.75];
      top.limb([px, ty, 0], p1, 0.13, 0.16, c1, 6);
      top.limb(p1, p2, 0.17, 0.12, c2, 6);
      top.limb(p2, p3, 0.12, 0.03, c1, 6);
    }
    top.ball([px, ty + 0.1, 0], [0.32, 0.3, 0.32], '#7a5a34', [0, 0, 0], 8);
    for (let k = 0; k < 3; k++) {
      const a = k * 2.1;
      top.ball([px + Math.cos(a) * 0.3, ty - 0.22, Math.sin(a) * 0.3], 0.16, '#5a3d22', [0, 0, 0], 8);
    }
    const m = this.mesh(top, g);
    m.castShadow = true;
    g.scale.setScalar(scale);
    this.group.add(g);
    return { g, phase };
  }

  buildPalms() {
    this.palms = [
      { ...this.palm(1.18, 0.5, 0), x: -12.4, z: -6.2 },
      { ...this.palm(1.05, -0.45, 1.4), x: 12.8, z: -6.8 },
      { ...this.palm(0.95, 0.6, 2.6), x: -15.0, z: 0.6 },
      { ...this.palm(0.9, -0.5, 3.3), x: 15.6, z: 0.2 },
      { ...this.palm(1.1, -0.55, 4.1), x: -14.6, z: 8.6 },
      { ...this.palm(1.0, 0.5, 5.2), x: 15.2, z: 8.2 },
    ];
    for (const p of this.palms) p.g.position.set(p.x, 0, p.z);
  }

  // -------------------------------------------------------------- chiringuito
  buildChiringuito() {
    const g = new THREE.Group();
    const p = new Part();
    // barra
    p.add(new THREE.BoxGeometry(2.7, 0.95, 1.1), '#2f86c8', { p: [0, 0.475, 0] });
    p.add(new THREE.BoxGeometry(3.0, 0.09, 1.35), '#f1d097', { p: [0, 0.99, 0] });
    p.add(new THREE.BoxGeometry(2.5, 0.06, 0.95), '#e2b77a', { p: [0, 1.06, 0] });
    // postes
    for (const [x, z] of [[-1.35, -0.5], [1.35, -0.5], [-1.35, 0.5], [1.35, 0.5]]) p.limb([x, 1.0, z], [x, 2.65, z], 0.07, 0.06, '#a36c3c', 8);
    // techo de paja
    p.add(new THREE.ConeGeometry(2.5, 1.15, 4), (v) => (v.y > 3.0 ? '#ecc470' : '#d8ab58'), { p: [0, 3.05, 0], r: [0, Math.PI / 4, 0] });
    p.add(new THREE.ConeGeometry(1.2, 0.5, 4), '#f2d07e', { p: [0, 3.75, 0], r: [0, Math.PI / 4, 0] });
    // botellas
    const cols = ['#ff5a5f', '#2ed573', '#ffd23f', '#2f8fff', '#ff9f43', '#c056ff'];
    for (let i = 0; i < 6; i++) p.limb([-1.05 + i * 0.42, 1.08, 0.12 * (i % 2 ? 1 : -1)], [-1.05 + i * 0.42, 1.42, 0.12 * (i % 2 ? 1 : -1)], 0.065, 0.03, cols[i], 8);
    // nevera
    p.add(new THREE.BoxGeometry(0.75, 0.6, 0.5), '#f4f6fb', { p: [2.1, 0.3, 0.4], r: [0, 0.3, 0] });
    p.add(new THREE.BoxGeometry(0.75, 0.1, 0.52), '#2f8fff', { p: [2.1, 0.62, 0.4], r: [0, 0.3, 0] });
    // tabla de surf
    p.ball([-2.15, 1.05, 0.3], [0.3, 1.55, 0.07], '#ff7a45', [0.12, 0.4, -0.25], 14);
    p.limb([-2.0, 0.75, 0.36], [-2.2, 1.8, 0.28], 0.035, 0.035, '#ffffff', 8);
    // ruedas de flotador
    p.add(new THREE.TorusGeometry(0.45, 0.16, 10, 22), (v) => (v.y > 0.55 ? '#ffffff' : '#ff5d4d'), { p: [-1.9, 0.16, 0.9], r: [HALF, 0, 0.2] });
    const m = this.mesh(p, g);
    // cartel
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.5), new THREE.MeshBasicMaterial({ map: signTexture('CHIRINGUITO EL RINCÓN'), toneMapped: false }));
    sign.position.set(0, 2.28, 0.58);
    g.add(sign);
    // banderines
    const flags = new Part();
    const fc = ['#ff5a5f', '#ffd23f', '#2ed573', '#2f8fff', '#c056ff'];
    for (let i = 0; i < 11; i++) {
      const u = i / 10;
      const x = -2.4 + u * 4.8;
      const y = 3.25 - Math.sin(u * Math.PI) * 0.55;
      flags.add(new THREE.ConeGeometry(0.16, 0.36, 3), fc[i % fc.length], { p: [x, y - 0.2, 0.61], r: [Math.PI, 0, 0] });
    }
    this.mesh(flags, g);
    g.position.set(13.6, 0, -8.6);
    g.rotation.y = -0.45;
    g.scale.setScalar(1.05);
    this.group.add(g);
    this.chiringuito = g;
  }

  // ---------------------------------------------------- sombrillas y toallas
  umbrella(c1, c2) {
    const g = new THREE.Group();
    const p = new Part();
    p.limb([0, 0, 0], [0, 2.3, 0], 0.05, 0.045, '#f4f4f8', 8);
    p.add(new THREE.ConeGeometry(1.75, 0.62, 12, 1, true), (v) => (Math.floor(((Math.atan2(v.x, v.z) + Math.PI) / TAU) * 12) % 2 ? c1 : c2), { p: [0, 2.45, 0] });
    p.ball([0, 2.8, 0], 0.07, '#ffffff', [0, 0, 0], 8);
    const m = this.mesh(p, g);
    m.material.side = THREE.DoubleSide;
    this.group.add(g);
    return g;
  }

  buildBeachBits() {
    const u1 = this.umbrella('#ff5d4d', '#ffffff');
    u1.position.set(-10.9, 0, -8.6);
    u1.rotation.z = 0.14;
    const u2 = this.umbrella('#2f9bff', '#ffe45c');
    u2.position.set(10.6, 0, -9.6);
    u2.rotation.z = -0.1;
    const u3 = this.umbrella('#2ed573', '#ffffff');
    u3.position.set(-14.2, 0, -3.4);
    u3.rotation.z = 0.08;
    // toallas
    const towel = (x, z, c, rot = 0) => {
      const p = new Part();
      p.add(new THREE.BoxGeometry(1.9, 0.035, 0.95), c, { p: [0, 0.02, 0] });
      p.add(new THREE.BoxGeometry(1.9, 0.04, 0.14), '#ffffff', { p: [0, 0.022, -0.28] });
      p.add(new THREE.BoxGeometry(1.9, 0.04, 0.14), '#ffffff', { p: [0, 0.022, 0.28] });
      const m = this.mesh(p);
      m.position.set(x, 0, z);
      m.rotation.y = rot;
    };
    towel(-10.7, -6.6, '#ff7a45', 0.3);
    towel(9.6, -7.4, '#c056ff', -0.25);
    towel(11.8, -6.2, '#2ed573', 0.1);
    // pelotas de playa sueltas
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.24, 18, 12), new THREE.MeshStandardMaterial({ color: '#ffd23f', roughness: 0.6 }));
    ball.position.set(-9.7, 0.24, -6.0);
    ball.castShadow = true;
    this.group.add(ball);
    const ball2 = new THREE.Mesh(new THREE.SphereGeometry(0.2, 18, 12), new THREE.MeshStandardMaterial({ color: '#ff5d4d', roughness: 0.6 }));
    ball2.position.set(8.9, 0.2, -5.6);
    ball2.castShadow = true;
    this.group.add(ball2);
  }

  // ------------------------------------------------------------------ gaviotas
  buildGulls() {
    this.gulls = [];
    const white = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8, side: THREE.DoubleSide });
    const tip = '#5a6478';
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group();
      const p = new Part();
      p.ball([0, 0, 0], [0.14, 0.12, 0.42], '#ffffff', [0, 0, 0], 8);
      p.ball([0, 0.04, 0.42], 0.09, '#ffffff', [0, 0, 0], 8);
      p.add(new THREE.ConeGeometry(0.045, 0.16, 5), '#ffb02e', { p: [0, 0.03, 0.56], r: [HALF, 0, 0] });
      const body = this.mesh(p, g);
      body.castShadow = false;
      const wingL = joint(g, -0.08, 0.04, 0.02);
      const wl = new Part();
      wl.add(new THREE.BoxGeometry(1.05, 0.025, 0.34), '#ffffff', { p: [-0.52, 0, 0] });
      wl.add(new THREE.BoxGeometry(0.3, 0.03, 0.26), tip, { p: [-1.02, 0, 0] });
      const mL = this.mesh(wl, wingL);
      mL.castShadow = false;
      const wingR = joint(g, 0.08, 0.04, 0.02);
      const wr = new Part();
      wr.add(new THREE.BoxGeometry(1.05, 0.025, 0.34), '#ffffff', { p: [0.52, 0, 0] });
      wr.add(new THREE.BoxGeometry(0.3, 0.03, 0.26), tip, { p: [1.02, 0, 0] });
      const mR = this.mesh(wr, wingR);
      mR.castShadow = false;
      g.scale.setScalar(0.85 + (i % 2) * 0.2);
      this.group.add(g);
      this.gulls.push({ g, wingL, wingR, ph: i * 1.7, cx: -14 + i * 10, cy: 11 + (i % 3) * 2.2, cz: -20 - (i % 2) * 10, r: 13 + i * 3, sp: 0.16 + i * 0.03 });
    }
  }

  buildClouds() {
    const n = 12;
    const puff = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ color: '#fffaf0', fog: false, transparent: true, opacity: 0.92 }), n);
    const d = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU * 0.5 + 0.2;
      const r = 320;
      d.position.set(Math.cos(a) * r * (i % 2 ? 1 : 0.8), 55 + (i % 4) * 14, -Math.abs(Math.sin(a)) * r - 100);
      d.scale.set(34 + (i % 3) * 16, 9 + (i % 2) * 5, 20);
      d.updateMatrix();
      puff.setMatrixAt(i, d.matrix);
    }
    puff.frustumCulled = false;
    this.group.add(puff);
  }

  update(t, dt) {
    this.seaU.uTime.value = t;
    this.foam.position.z = -9.35 + Math.sin(t * 1.25) * 0.12;
    this.foam.scale.x = 1 + Math.sin(t * 0.9) * 0.03;
    for (const p of this.palms) {
      p.g.rotation.z = Math.sin(t * 0.7 + p.phase) * 0.022;
      p.g.rotation.x = Math.sin(t * 0.5 + p.phase * 1.3) * 0.012;
    }
    for (const q of this.gulls) {
      const a = t * q.sp + q.ph;
      q.g.position.set(q.cx + Math.cos(a) * q.r, q.cy + Math.sin(a * 2.3) * 1.2, q.cz + Math.sin(a) * q.r * 0.35);
      q.g.rotation.y = -a + HALF;
      q.g.rotation.z = Math.sin(a) * 0.25;
      const f = Math.sin(t * 7 + q.ph) * 0.55;
      q.wingL.rotation.z = -f;
      q.wingR.rotation.z = f;
    }
    if (this.boat) {
      this.boat.position.y = 0.1 + Math.sin(t * 1.1) * 0.08;
      this.boat.rotation.z = Math.sin(t * 0.9) * 0.05;
    }
  }

  dispose() {
    this.group.traverse((o) => {
      o.geometry?.dispose();
      if (o.material && o.material !== this.solid) {
        o.material.map?.dispose?.();
        o.material.dispose();
      }
    });
    this.solid.dispose();
    this.sandTex.dispose();
    this.group.removeFromParent();
  }
}

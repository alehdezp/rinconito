// Render de ¡Al Baile de Magos!: una tira de pantalla por jugadora, poses, lo
// que se cruza (que cada una ve a su distancia), la puerta, la esquina y el baile.
import * as THREE from '/vendor/three.module.js';
import { INK, clamp, disc, label, roundRect } from '../common.js';
import { View3D } from '../view3d.js';
import { buildMago, magoMaterial, poseCry, poseDance, poseRest, poseRun, wearName } from '../magos.js';
import { buildGoat, disposeGoat } from '../cabras/models.js';
import { GOATS } from '../cabras/looks.js';
import { buildGranny, mats as grannyMats } from '../cholas/models.js';
import { DOOR_SHOT, EACH_T, INTRO, LOOK_T, PARTY_T, STAMP, STEP_T, TIPSY, WALK_T } from './game.js';
import { DOTS, GOOD, HAIR, SLOTS, SLOT_NAME, fault, icon } from './ropa.js';
import { END, LANE, axis, hangAt, heading, rise } from './route.js';
import { PARTY, ROAD, Stage, TOP, cryAt, sign, strum } from './stage.js';
import { bannerPosts, barrel, buildGuard, bus, cart, crates, extra, garment, mesh, potatoes, rack, sadFace, shot, timple } from './models.js';

const FULL = { head: 'mago', top: 'mago', legs: 'mago', feet: 'mago' };
const ARROW = { i: '⬅', d: '➡', a: '⬆', b: '⬇' };
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const near = (a, b, k) => a + (b - a) * k;
/** Rumbo suave, sin saltos de una vuelta entera. */
const turnTo = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
/** Sitio de cada una en la plaza: la ganadora, en medio y delante. */
const danceAt = (n) => [[0, 0], [-2.1, -1.2], [2.1, -1.2], [0, -3]][n - 1];

export class Renderer extends View3D {
  constructor(game, stage2d) {
    super(stage2d);
    this.game = game;
    this.cam.far = 1000;
    this.light({ sun: ['#fff0d2', 3, [-7, 13, 9]], sky: ['#cfe8ff', '#d8a878', 1.5], fog: ['#cfe6f2', 45, 210] });
    this.scene.background = null;
    this.sunDir = this.sun.position.clone().normalize();
    this.mat = magoMaterial();
    this.stage = new Stage(this.scene, this.mat);
    this.views = [];
    this.eyes = new Map();
    this.closet = new Map(); // prendas de los tendederos
    this.gate = new Map(); // parrandas que ya se han apartado
    this.granny = grannyMats();
    this.guard = buildGuard(this.mat);
    this.scene.add(this.guard.root);
    this.shots = shot();
    this.rumM = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: '#ff7a1a', emissiveIntensity: 0.7, roughness: 0.3 });
    this.models = game.players.map((p) => this.buildPlayer(p));
    this.wobble = [0, 0, 0, 0];
    this.outM.uniforms.uDrunk = { value: this.wobble };
    this.outM.uniforms.uCols = { value: 1 };
    // Visión doble, solo en la tira de quien va cargada.
    this.outM.fragmentShader = this.outM.fragmentShader
      .replace('uniform float uTime;', 'uniform float uTime; uniform float uDrunk[4]; uniform float uCols;')
      .replace(
        'vec3 c = texture2D(map, vUv).rgb;',
        `float col = min(floor(vUv.x * uCols), uCols - 1.0);
          float dk = uDrunk[int(col)];
          vec3 c;
          if (dk > 0.01) {
            float lo = col / uCols + 0.001; float hi = (col + 1.0) / uCols - 0.001;
            vec2 o = vec2(sin(uTime * 2.1) * 0.05 / uCols, cos(uTime * 1.6) * 0.012) * dk;
            float bend = sin(vUv.y * 9.0 + uTime * 3.0) * 0.012 / uCols * dk;
            vec2 a = vec2(clamp(vUv.x + o.x + bend, lo, hi), vUv.y + o.y);
            vec2 b = vec2(clamp(vUv.x - o.x + bend, lo, hi), vUv.y - o.y);
            c = texture2D(map, a).rgb * 0.62 + texture2D(map, b).rgb * 0.38;
            c = mix(c, c * vec3(1.15, 0.95, 1.12), dk * 0.5);
          } else c = texture2D(map, vUv).rgb;`,
      );
    this.outM.needsUpdate = true;
  }

  dispose() {
    this.stage.dispose();
    for (const o of this.goats || []) disposeGoat(o);
    for (const q of this.closet.values()) q.dispose();
    this.booth?.rt.dispose();
    super.dispose();
  }

  buildPlayer(p) {
    const cup = new THREE.Group();
    for (const [i, g] of this.shots.entries()) cup.add(new THREE.Mesh(g, i ? this.rumM : this.mat));
    cup.scale.setScalar(0.62);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.66, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: p.color, transparent: true, opacity: 0.85, depthWrite: false }));
    // Estrellas y pajaritos al quedarse redonda.
    const stars = new THREE.Group();
    const sm = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd83a').multiplyScalar(1.6) });
    for (let i = 0; i < 5; i++) {
      const o = new THREE.Mesh(new THREE.OctahedronGeometry(0.11), sm);
      o.position.set(Math.cos((i / 5) * 6.283) * 0.5, 0, Math.sin((i / 5) * 6.283) * 0.5);
      stars.add(o);
    }
    this.scene.add(ring, stars);
    return { p, cup, ring, stars, m: null, key: '', turn: Math.PI, ph: p.i, pop: 0 };
  }

  /** El cuerpo cambia al elegir; la ropa, en marcha. */
  dress(q) {
    const { p } = q;
    const sex = this.game.sex(p);
    const key = `${sex}|${p.look.look}`;
    if (q.key !== key) {
      q.m?.dispose();
      q.key = key;
      q.pop = 1;
      q.m = buildMago({ sex, look: p.look.look, color: p.color, wear: this.game.phase === 'pick' ? FULL : p.wear }, this.mat);
      q.sad = mesh(sadFace(DOTS[p.look.look], HAIR[p.look.look]), this.mat, q.m.head);
      q.sad.visible = false;
      q.m.arms[1].fore.add(q.cup);
      q.cup.position.set(0, -0.4, 0.05);
      this.scene.add(q.m.root);
    }
    const wear = this.game.phase === 'pick' ? FULL : p.wear;
    for (const k of SLOTS) {
      if (q.m.wear[k] === wear[k]) continue;
      q.m.set(k, wear[k]);
      q.pop = 1;
    }
  }

  // ------------------------------------------------------- lo que se cruza
  garment(slot, id, p) {
    const sex = this.game.sex(p);
    const key = `${slot}|${id}|${sex}|${id === GOOD ? p.color : ''}`;
    if (!this.closet.has(key)) this.closet.set(key, garment(slot, id, sex, id === GOOD ? p.color : '#ff5a6e', this.mat));
    return this.closet.get(key);
  }

  /** Foto de una prenda para el marcador: la misma que se ve colgada. */
  photo(slot, id, p) {
    const key = `${slot}|${id}|${this.game.sex(p)}|${id === GOOD ? p.color : ''}`;
    this.photos = this.photos || new Map();
    if (this.photos.has(key)) return this.photos.get(key);
    const N = 160;
    if (!this.booth) {
      const scene = new THREE.Scene();
      const sun = new THREE.DirectionalLight('#fff', 2.6);
      sun.position.set(-2, 3, 5);
      const m = new THREE.Mesh(new THREE.BufferGeometry(), this.mat);
      m.rotation.set(0.12, -0.3, 0);
      scene.add(new THREE.HemisphereLight('#ffffff', '#c8b8b0', 2.2), sun, m);
      this.booth = { scene, m, cam: new THREE.OrthographicCamera(-0.85, 0.85, 0.85, -0.85, 0.1, 10), rt: new THREE.WebGLRenderTarget(N, N, { samples: 4 }) };
      this.booth.cam.position.z = 5;
    }
    const { scene, m, cam, rt } = this.booth;
    m.geometry = this.garment(slot, id, p);
    const { gl } = this;
    gl.setRenderTarget(rt);
    gl.setClearColor('#000000', 0);
    gl.clear();
    gl.render(scene, cam);
    const px = new Uint8Array(N * N * 4);
    gl.readRenderTargetPixels(rt, 0, 0, N, N, px);
    gl.setRenderTarget(null);
    const c = Object.assign(document.createElement('canvas'), { width: N, height: N });
    const g = c.getContext('2d');
    const im = g.createImageData(N, N);
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const [a, b] = [(y * N + x) * 4, ((N - 1 - y) * N + x) * 4];
        const o = px[a + 3] / 255 || 1;
        for (let k = 0; k < 3; k++) im.data[b + k] = 255 * Math.min(1, px[a + k] / 255 / o) ** (1 / 2.2);
        im.data[b + 3] = px[a + 3];
      }
    }
    g.putImageData(im, 0, 0);
    this.photos.set(key, c);
    return c;
  }

  buildRoute() {
    const g = this.game;
    this.route = g.route;
    this.gate.clear();
    if (this.props) {
      this.props.removeFromParent();
    }
    this.props = new THREE.Group();
    this.scene.add(this.props);
    if (!this.geo) {
      this.geo = { caja: crates(), barril: barrel(), papas: potatoes(LANE), carro: cart(), guagua: bus(), palos: bannerPosts(ROAD + 0.35), tendal: rack(ROAD + 0.55) };
      this.cloth = new THREE.MeshStandardMaterial({ map: sign('¡VIVA LA ROMERÍA!', '#ffe9b8', '#b01030'), side: THREE.DoubleSide, roughness: 0.8 });
      this.busSign = new THREE.MeshBasicMaterial({ map: sign('AL BAILE', '#14121e', '#ffb02e', 512, 128, 96), toneMapped: false });
      this.warn = new THREE.MeshBasicMaterial({ color: '#ff3048', transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
      this.gold = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffc83a').multiplyScalar(1.5), transparent: true, opacity: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
      this.goats = [0, 1, 2].map((i) => {
        const o = buildGoat({ coat: GOATS[[0, 2, 4][i] % GOATS.length], color: '#d8303f', hats: [] });
        o.rider.visible = o.loop.visible = false;
        o.root.scale.setScalar(0.62);
        return o;
      });
    }
    for (const p of g.players) for (const k of SLOTS) for (const id of ['mago', ...{ head: ['gorra', 'papanoel'], top: ['hippie', 'futbol'], legs: ['hippie', 'bermudas'], feet: ['cholas', 'crocs'] }[k]]) this.photo(k, id, p);
    let goat = 0;
    const add = (geo, parent, mat = this.mat) => mesh(geo, mat, parent);
    this.items = g.route.map((e) => {
      const o = new THREE.Group();
      o.position.set(axis(e.s), rise(e.s), -e.s);
      o.rotation.y = heading(e.s) - Math.PI;
      this.props.add(o);
      const it = { e, o, parts: [] };
      if (e.type === 'ropa') {
        add(this.geo.tendal, o);
        it.hang = [0, 1, 2].map(() => {
          const h = new THREE.Group();
          const m = add(this.garment('head', GOOD, g.players[0]), h);
          const peg = add(new THREE.TorusGeometry(0.1, 0.025, 6, 14).translate(0, 0.1, 0), h, this.gold);
          peg.castShadow = false;
          o.add(h);
          return { h, m };
        });
      } else if (e.type === 'ron') {
        const cup = new THREE.Group();
        add(this.shots[0], cup);
        add(this.shots[1], cup, this.rumM);
        cup.scale.setScalar(2.1);
        cup.position.x = e.lane * LANE;
        const halo = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.56, 28).rotateX(-Math.PI / 2), this.gold);
        halo.position.set(e.lane * LANE, 0.05, 0);
        o.add(cup, halo);
        it.cup = cup;
      } else if (e.type === 'baile') {
        it.band = [0, 1, 2].map((i) => {
          const m = extra({ sex: i === 1 ? 'maga' : 'mago', look: (i + e.i) % 4, color: ['#3e6bd0', '#d8303f', '#2f8f5a'][i], wear: FULL }, this.mat);
          const t = mesh(timple(i === 1 ? 1 : 1.5), this.mat, m.upper);
          t.position.set(-0.05, 0.24, 0.32);
          t.rotation.z = 0.25;
          o.add(m.root);
          return m;
        });
      } else {
        for (const t of e.list) {
          const h = new THREE.Group();
          o.add(h);
          const part = { t, h };
          if (t.kind === 'papas' || t.kind === 'pancarta') {
            if (t.lane) continue; // es una sola pieza de lado a lado
            if (t.kind === 'papas') add(this.geo.papas, h);
            else {
              add(this.geo.palos, h);
              const c = new THREE.Mesh(new THREE.PlaneGeometry(2 * ROAD + 0.7, 0.92, 24, 2), this.cloth);
              c.position.y = 1.92;
              c.castShadow = true;
              h.add(c);
              part.cloth = c;
            }
          } else if (t.kind === 'cabra') {
            part.goat = this.goats[goat++ % 3];
          } else if (t.kind === 'abuela') {
            part.granny = buildGranny(e.i % 4, '#ff5ab0', this.granny);
            part.granny.root.scale.setScalar(1.12);
            h.add(part.granny.root);
          } else if (t.kind === 'guiri') {
            const m = extra({ sex: 'mago', look: 3, color: '#3e8bff', wear: { head: 'gorra', top: 'hippie', legs: 'bermudas', feet: 'crocs' } }, this.mat);
            add(new THREE.BoxGeometry(0.34, 0.22, 0.16), m.head, this.stageDark()).position.set(0, 0.32, 0.42);
            h.add(m.root);
            part.tourist = m;
          } else {
            add(this.geo[t.kind], h);
            if (t.kind === 'guagua') {
              const s = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 0.27), this.busSign);
              s.position.set(0, 2.15, 3.06);
              h.add(s);
            }
          }
          if (!['papas', 'pancarta'].includes(t.kind)) {
            // Franja roja en el suelo: por este carril viene algo.
            const w = new THREE.Group();
            for (let i = 0; i < 4; i++) {
              const a = new THREE.Mesh(new THREE.RingGeometry(0.38, 0.62, 3, 1).rotateX(-Math.PI / 2).rotateY(-Math.PI / 2), this.warn);
              a.position.set(0, 0.06, 2.6 + i * 1.5);
              w.add(a);
            }
            w.position.x = t.lane * LANE;
            o.add(w);
            part.warn = w;
          }
          it.parts.push(part);
        }
      }
      return it;
    });
  }

  stageDark() {
    return (this.dark = this.dark || new THREE.MeshStandardMaterial({ color: '#22222c', roughness: 0.4 }));
  }

  /** Coloca lo que se cruza tal como lo ve `p`: todo depende de lo que le falta para llegar. */
  propsFor(p, s0, t) {
    const g = this.game;
    this.props.visible = true;
    const used = new Set();
    for (const it of this.items) {
      const { e, o } = it;
      const d = e.s - (p ? p.s : s0);
      o.visible = d > -14 && d < 120;
      if (!o.visible) continue;
      if (it.hang) {
        const r = p && g.rackOf(p, e);
        const taken = p && p.next > e.i;
        it.hang.forEach(({ h, m }, i) => {
          const id = r?.order[i];
          h.visible = !!id && !(taken && Math.abs(hangAt(r, i, 0) - p.lane) < 0.1);
          if (!h.visible) return;
          m.geometry = this.garment(r.slot, id, p);
          const lane = hangAt(r, i, d);
          const moving = Math.abs(lane - Math.round(lane));
          h.position.set(lane * LANE, 1.95 + moving * (i % 2 ? 0.9 : -0.3) + Math.sin(t * 2.4 + i) * 0.04, moving * (i % 2 ? 0.9 : 0.3));
          m.rotation.set(0, Math.sin(t * 1.7 + i * 2) * 0.28, Math.sin(t * 2 + i) * 0.06 + moving * 0.7);
          h.scale.setScalar(1.12);
          h.children[1].position.y = 1.12;
        });
      } else if (it.cup) {
        it.cup.visible = !(p && p.next > e.i && p.lane === e.lane && d > -3);
        it.cup.position.y = 0.5 + Math.sin(t * 4) * 0.12;
        it.cup.rotation.y = t * 2.4;
      } else if (it.band) {
        const key = p ? `${p.i}|${e.i}` : '';
        let k = this.gate.get(key) || 0;
        if (p && p.next > e.i && p.state !== 'baile') this.gate.set(key, (k = Math.min(1, k + 0.045)));
        it.band.forEach((m, i) => {
          const side = i - 1 || (e.i % 2 ? 1 : -1);
          m.root.position.set((i - 1) * 1.5 + side * k * (i === 1 ? 4 : 2.6), k ? Math.sin(k * Math.PI) * 0.6 : 0, -3 + Math.abs(i - 1) * 0.4);
          m.root.rotation.y = -(i - 1) * 0.3;
          poseRest(m);
          m.body.position.y = Math.abs(Math.sin(t * 6.6 + i)) * 0.1;
          m.body.rotation.z = Math.sin(t * 3.3 + i) * 0.1;
          m.head.rotation.z = Math.sin(t * 6.6 + i) * 0.15;
          strum(m, t + i);
        });
      } else {
        for (const q of it.parts) {
          const { h, t: k } = q;
          h.position.set(k.lane * LANE, 0, 0);
          if (q.warn) {
            q.warn.visible = d > 0 && d < 42;
            q.warn.children.forEach((a, i) => a.scale.setScalar(0.8 + 0.35 * Math.max(0, Math.sin(t * 9 + i * 1.3))));
          }
          if (k.kind === 'barril') {
            h.position.z = -d * 0.55;
            h.position.y = 0.55 + Math.abs(Math.sin(d * 0.8)) * 0.12;
            h.rotation.x = -d * 1.1;
          } else if (k.kind === 'guagua') {
            h.position.z = -3.2 - Math.max(-9, d) * 0.9;
            h.position.y = Math.abs(Math.sin(t * 17)) * 0.03;
          } else if (k.kind === 'carro') h.position.z = -1.3;
          else if (q.goat) {
            if (used.has(q.goat)) continue;
            used.add(q.goat);
            const x = k.lane + k.from * clamp(d * 0.13, -3, 3);
            const r = q.goat.root;
            if (r.parent !== o) o.add(r);
            r.visible = true;
            r.position.set(x * LANE, Math.abs(Math.sin(d * 0.9)) * 0.1, 0);
            r.rotation.y = -k.from * 1.35;
            q.goat.legs.forEach((l) => {
              l.hip.rotation.x = Math.sin(d * 1.1 + (l.sx * l.sz > 0 ? 0 : Math.PI)) * 0.6;
              l.knee.rotation.x = Math.max(0, Math.cos(d * 1.1 + (l.sx * l.sz > 0 ? 0 : Math.PI))) * 0.7;
            });
            q.goat.head.rotation.x = Math.sin(t * 5) * 0.15;
            q.goat.jaw.rotation.x = Math.abs(Math.sin(t * 7)) * 0.2;
          } else if (q.granny) {
            const m = q.granny;
            m.arm.rotation.set(-1.6 + Math.sin(t * 7) * 0.5, 0, -0.2);
            m.fore.rotation.x = -0.5;
            m.upper.rotation.y = Math.sin(t * 3) * 0.2;
            m.body.position.y = Math.abs(Math.sin(t * 5)) * 0.08;
          } else if (q.tourist) {
            const m = q.tourist;
            poseRest(m);
            for (const [i, a] of m.arms.entries()) {
              a.arm.rotation.set(-1.75, 0, i ? -0.25 : 0.25);
              a.fore.rotation.set(-1.0, 0, i ? -0.5 : 0.5);
            }
            m.upper.rotation.set(0.12, Math.sin(t * 2) * 0.25, 0);
            m.legs[0].leg.rotation.x = -0.4;
            m.legs[0].shin.rotation.x = 0.6;
          } else if (q.cloth) {
            const a = q.cloth.geometry.attributes.position;
            for (let i = 0; i < a.count; i++) a.setZ(i, Math.sin(a.getX(i) * 1.7 + t * 4) * 0.1);
            a.needsUpdate = true;
          }
        }
      }
    }
    for (const q of this.goats) if (!used.has(q)) q.root.visible = false;
  }

  // ------------------------------------------------------------------- poses
  /** Dónde está y qué hace cada una; igual para todas las tiras. */
  pose(q, t, dt) {
    const { p } = q;
    const g = this.game;
    this.dress(q);
    const { m, cup, ring, stars } = q;
    const n = g.players.length;
    q.pop = Math.max(0, q.pop - dt * 3.2);
    m.root.scale.setScalar(1 + Math.sin(q.pop * Math.PI) * 0.16);
    cup.visible = false;
    q.sad.visible = p.state === 'llora' || p.state === 'tarde' || (p.verdict === 'no' && (p.state === 'camina' || p.t > 0.5));
    ring.visible = stars.visible = false;
    if (g.phase === 'pick') {
      m.root.position.set((p.i - (n - 1) / 2) * 1.9, rise(3), -3);
      q.turn = turnTo(q.turn, Math.sin(t * 0.9 + p.i) * 0.35, 1);
      if (p.ready) poseDance(m, t + p.i * 0.2);
      else {
        poseRest(m);
        m.arms[1].arm.rotation.set(-0.2, 0, 2.3 + Math.sin(t * 6 + p.i) * 0.3);
        m.body.position.y = Math.abs(Math.sin(t * 3 + p.i)) * 0.04;
      }
      m.root.rotation.y = q.turn;
      return;
    }
    const x = axis(p.s) + (p.x + p.sway) * LANE + (n > 1 ? (p.i - (n - 1) / 2) * 0.16 : 0);
    const front = heading(p.s);
    let face = front;
    m.root.position.set(x, rise(p.s), -p.s);
    if (g.phase === 'intro' || p.state === 'corre' || p.state === 'baile' || p.state === 'tarde') {
      ring.visible = true;
      ring.position.set(x, rise(p.s) + 0.05, -p.s);
      ring.scale.setScalar(1);
    }
    if (g.phase === 'intro') {
      poseRest(m);
      const cold = Math.sin(t * 38 + p.i) * 0.02; // en ropa interior hace frío
      m.arms.forEach(({ arm, fore }, i) => {
        arm.rotation.set(-0.7, 0, (i ? -1 : 1) * 0.32);
        fore.rotation.set(-1.2, 0, (i ? -1 : 1) * 1.1);
      });
      m.body.rotation.z = cold;
      if (g.phaseT > 3) face = 0;
    } else if (p.state === 'corre') {
      q.ph += dt * (4 + p.v * 1.02);
      const go = clamp(p.v / 9, 0, 1);
      poseRun(m, q.ph, go, clamp((p.taj - 0.6) / 1.2, 0, 1));
      m.body.rotation.y = -(p.lane - p.x) * 0.55;
      m.body.rotation.z += -(p.lane - p.x) * 0.22;
      if (p.jumpT > 0) {
        const u = 1 - p.jumpT / 0.66;
        const up = Math.sin(clamp(u, 0, 1) * Math.PI);
        m.body.position.y = up * 1.35;
        m.legs[0].leg.rotation.x = -1.3 * up;
        m.legs[0].shin.rotation.x = 0.5 * up;
        m.legs[1].leg.rotation.x = 0.9 * up;
        m.legs[1].shin.rotation.x = 1.1 * up;
        m.arms.forEach(({ arm }, i) => arm.rotation.set(-0.6, 0, (i ? 1 : -1) * 2.1 * up));
        ring.scale.setScalar(1 - up * 0.35);
      } else if (p.duckT > 0) {
        // De rodillas y echada para atrás, como en una boda.
        const k = Math.min(1, p.duckT * 9, (0.62 - p.duckT) * 14 + 0.2);
        m.body.position.y = -0.33 * k;
        m.upper.rotation.set(-0.95 * k, 0, 0);
        m.legs.forEach(({ leg, shin }, i) => {
          leg.rotation.set(-0.3 * k, 0, (i ? 1 : -1) * 0.25);
          shin.rotation.x = 1.75 * k;
        });
        m.arms.forEach(({ arm, fore }, i) => {
          arm.rotation.set(0.2, 0, (i ? 1 : -1) * 1.7 * k);
          fore.rotation.set(0, 0, 0);
        });
        m.head.rotation.x = 0.5 * k;
      }
      if (p.stun > 0) {
        m.body.rotation.x = 0.55 * Math.sin(Math.min(1, p.stun) * Math.PI);
        m.arms.forEach(({ arm }, i) => arm.rotation.set(-2.2 + Math.sin(t * 30 + i) * 0.4, 0, (i ? 1 : -1) * 0.5));
        stars.visible = true;
      }
      if (p.flat > 0) {
        // Como una filloa.
        const k = p.flat > 0.3 ? 1 : p.flat / 0.3;
        m.body.scale.set(1 + 0.55 * k, 1 - 0.92 * k, 1 + 0.55 * k);
      }
      if (p.floor > 0) {
        const k = smooth(0, 0.25, 2 - p.floor) * smooth(0, 0.35, p.floor);
        poseRest(m);
        m.body.rotation.x = -1.5 * k;
        m.body.position.y = 0.18 * k;
        m.arms.forEach(({ arm }, i) => arm.rotation.set(0, 0, (i ? 1 : -1) * 1.5 * k));
        m.legs.forEach(({ leg }, i) => leg.rotation.set(Math.sin(t * 12 + i * 3) * 0.12, 0, (i ? 1 : -1) * 0.35 * k));
        stars.visible = true;
      } else if (p.drinkT > 0) this.sip(q, smooth(0.75, 0.55, p.drinkT) * smooth(0, 0.2, p.drinkT));
    } else if (p.state === 'baile') {
      face = 0;
      this.step(m, p.dance, t);
    } else if (p.state === 'puerta') {
      const [px, pz] = [-0.62, -END + 0.2];
      m.root.position.set(px, TOP, pz);
      face = -0.05;
      poseRest(m);
      if (!p.verdict) {
        const k = p.t - LOOK_T;
        face = k < 0 ? near(Math.PI, 6.2, smooth(-LOOK_T, 0, k)) : Math.sin(k * 1.8) * 0.4;
        m.body.position.y = Math.abs(Math.sin(t * 3)) * 0.02;
        m.arms.forEach(({ arm, fore }, i) => {
          arm.rotation.set(0, 0, (i ? 1 : -1) * 0.75);
          fore.rotation.set(-0.3, 0, (i ? -1 : 1) * 1.5); // en jarras, luciendo
        });
        m.head.rotation.y = 0.45;
        if (p.check < 2 && k > 0) m.body.rotation.z = Math.sin(t * 25) * 0.012;
      } else if (p.verdict === 'si') {
        poseDance(m, t, 2.4);
      } else {
        const k = smooth(0.2, 0.7, p.t);
        m.upper.rotation.x = 0.35 * k;
        m.head.rotation.set(0.4 * k, Math.sin(t * 9) * 0.25 * k, 0);
        m.arms.forEach(({ arm }) => (arm.rotation.x = -0.25 * k));
      }
    } else if (p.state === 'camina') {
      const k = smooth(0, WALK_T, p.t);
      const from = [-0.62, TOP, -END + 0.2];
      const to = p.verdict === 'si' ? [0, TOP, -END - 7] : cryAt(p.i);
      m.root.position.set(near(from[0], to[0], k), TOP, near(from[2], to[2], k));
      face = Math.atan2(to[0] - from[0], to[2] - from[2]);
      q.ph += dt * 13;
      poseRun(m, q.ph, p.verdict === 'si' ? 1 : 0.6);
      if (p.verdict !== 'si') {
        m.head.rotation.x = 0.6;
        m.arms.forEach(({ arm, fore }) => (arm.rotation.set(-1.3, 0, 0), fore.rotation.set(-1.8, 0, 0)));
      }
    } else if (p.state === 'dentro') {
      const [dx, dz] = danceAt(p.place || 1);
      m.root.position.set(dx, TOP, PARTY + 5 + dz);
      poseDance(m, t + p.i * 0.13);
      face = Math.sin(t * 1.4 + p.i) * 0.45;
      if (p.place === 1) m.body.position.y *= 1.7;
    } else if (p.state === 'llora') {
      m.root.position.set(...cryAt(p.i));
      face = 0.12 - p.i * 0.05;
      poseCry(m, t + p.i * 0.7);
      // De llorar a beber y vuelta a llorar.
      const c = (t * 0.42 + p.i * 0.27) % 1;
      this.sip(q, smooth(0.5, 0.6, c) * smooth(0.9, 0.8, c), true);
      if (c < 0.55 && Math.random() < dt * 16) for (const s of [-1, 1]) this.tear(m, s);
    } else if (p.state === 'tarde') {
      poseRest(m);
      m.upper.rotation.x = 0.4;
      m.head.rotation.set(0.4, Math.sin(t * 7) * 0.3, 0);
      m.arms.forEach(({ arm, fore }) => (arm.rotation.set(-1.4, 0, 0), fore.rotation.set(-2, 0, 0)));
      face = 0;
    }
    const spin = ['puerta', 'baile'].includes(p.state) ? 12 : 16;
    q.turn = turnTo(q.turn, face, Math.min(1, dt * spin));
    m.root.rotation.y = q.turn;
    if (stars.visible) {
      stars.position.copy(m.root.position);
      stars.position.y += p.floor > 0 ? 0.75 : p.flat > 0 ? 0.6 : 2.45;
      if (p.floor > 0) stars.position.z += 1.5;
      stars.rotation.y = t * 6;
    }
  }

  /** Mano derecha a la boca con el chupito. */
  sip(q, k, sad) {
    const { m, cup } = q;
    if (k <= 0.02 && !sad) return;
    cup.visible = true;
    const { arm, fore } = m.arms[1];
    const mixTo = (r, x, y, z) => r.set(near(r.x, x, k), near(r.y, y, k), near(r.z, z, k));
    mixTo(arm.rotation, -1.35, 0, -0.35);
    mixTo(fore.rotation, -1.75, 0, -0.35);
    m.head.rotation.x = near(m.head.rotation.x, -0.55, k);
  }

  tear(m, s) {
    const g = this.game;
    if (g.particles.length > 370) return;
    const v = m.head.localToWorld(new THREE.Vector3(s * 0.12, 0.3, 0.3));
    g.particles.push({ x: v.x, y: v.y, z: v.z, vx: s * 1.1 + Math.random() * 0.4, vy: 2.6, vz: 1.1, life: 0.7, max: 0.7, color: '#5fc8ff', size: 0.085 });
  }

  /** Paso de baile: cada flecha, su postura. */
  step(m, d, t) {
    poseDance(m, t, 2.1);
    if (!d || d.poseT > 0.5) return;
    const k = Math.sin(Math.min(1, d.poseT / 0.5) * Math.PI);
    const ok = d.marks.at(-1);
    if (!ok) {
      m.body.rotation.z = Math.sin(d.poseT * 40) * 0.25;
      m.upper.rotation.x = 0.5 * k;
      return;
    }
    // La jugadora mira a cámara: su izquierda en la tele es x negativa.
    if (d.pose === 'i' || d.pose === 'd') {
      const s = d.pose === 'd' ? 1 : -1;
      m.body.position.x = s * 0.55 * k;
      m.body.rotation.z = -s * 0.4 * k;
      m.arms.forEach(({ arm, fore }) => (arm.rotation.set(-0.2, 0, s * 1.7), fore.rotation.set(0, 0, 0)));
    } else if (d.pose === 'a') {
      m.body.position.y = 0.4 * k; // más alto, las flechas le tapan la cara
      m.body.rotation.y = d.poseT * 12.566;
      m.arms.forEach(({ arm, fore }, i) => (arm.rotation.set(0, 0, (i ? 1 : -1) * 2.9), fore.rotation.set(0, 0, 0)));
    } else {
      m.body.position.y = -0.42 * k;
      m.legs.forEach(({ leg, shin }, i) => (leg.rotation.set(-0.9 * k, 0, (i ? 1 : -1) * 0.6 * k), (shin.rotation.x = 1.6 * k)));
      m.arms.forEach(({ arm }, i) => arm.rotation.set(0, 0, (i ? 1 : -1) * 1.5));
    }
  }

  /** El segurita, atento a la que mira esta tira. */
  poseGuard(p, t) {
    const { root, body, upper, head, arms } = this.guard;
    root.position.set(0.72, TOP, -END - 0.75);
    root.rotation.y = -0.16;
    body.position.y = 0;
    body.rotation.set(0, 0, 0);
    upper.rotation.set(0, Math.sin(t * 0.7) * 0.06, 0);
    head.rotation.set(0.05, Math.sin(t * 0.5) * 0.25, 0);
    // Brazos cruzados.
    arms.forEach(({ arm, fore }, i) => {
      arm.rotation.set(-0.55, 0, i ? 0.12 : -0.12);
      fore.rotation.set(-1.15, 0, i ? -1.25 : 1.25);
    });
    if (!p) {
      if (['fiesta', 'results'].includes(this.game.phase)) {
        // Cuando acaba el turno, también baila.
        body.position.y = Math.abs(Math.sin(t * 6.6)) * 0.12;
        body.rotation.y = Math.sin(t * 3.3) * 0.4;
        arms.forEach(({ arm, fore }, i) => (arm.rotation.set(-0.3, 0, (i ? 1 : -1) * 2.4), fore.rotation.set(0, 0, (i ? -1 : 1) * 0.6)));
      }
      return;
    }
    if (p.state === 'camina') {
      if (p.verdict === 'si') root.position.x += 1.0 * smooth(0, 0.3, p.t);
      return;
    }
    if (p.state !== 'puerta') return;
    root.rotation.y = -0.42;
    const point = (h, side = 0) => {
      arms[0].arm.rotation.set(-h, side, 0.25);
      arms[0].fore.rotation.set(-0.15, 0, 0);
    };
    if (!p.verdict) {
      const k = p.t - LOOK_T;
      const i = clamp(Math.floor(k / EACH_T), 0, 3);
      const u = (k % EACH_T) / EACH_T;
      head.rotation.set([0.1, 0.32, 0.5, 0.66][i], -0.3, Math.sin(k * 5) * 0.08);
      upper.rotation.x = [0.08, 0.16, 0.26, 0.38][i];
      if (k > 0) point([1.55, 1.25, 1.0, 0.8][i] + Math.sin(u * Math.PI * 3) * 0.08);
    } else if (p.verdict === 'no') {
      const k = smooth(0, 0.16, p.t);
      body.position.y = Math.abs(Math.sin(Math.min(1, p.t * 3) * Math.PI)) * 0.15;
      upper.rotation.x = 0.2;
      head.rotation.set(0.25, -0.3 + Math.sin(p.t * 11) * 0.45 * (p.t < 1.6 ? 1 : 0), 0);
      // ¡Fuera! Con el brazo entero.
      arms[0].arm.rotation.set(0, 0, -1.5 * k - 0.05);
      arms[0].fore.rotation.set(0, 0, 0);
      arms[1].arm.rotation.set(0, 0, 0.7);
      arms[1].fore.rotation.set(-0.3, 0, -1.7);
    } else {
      const k = smooth(0, 0.25, p.t);
      root.position.x += 0.35 * k;
      head.rotation.set(0.12 + Math.abs(Math.sin(p.t * 7)) * 0.16, -0.25, 0);
      arms[1].arm.rotation.set(-0.3, 0, 1.25 * k);
      arms[1].fore.rotation.set(-0.2, 0, 0.3);
      arms[0].arm.rotation.set(-1.0, 0, 0.1);
      arms[0].fore.rotation.set(-1.4, 0, 0.2);
    }
  }

  // ----------------------------------------------------------------- cámaras
  shoot(cam, aspect, fov, pos, look, roll = 0) {
    cam.aspect = aspect;
    cam.fov = fov;
    cam.position.set(...pos);
    cam.up.set(Math.sin(roll), Math.cos(roll), 0);
    cam.lookAt(...look);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }

  /** Encuadre que enseña al menos `wide` × `tall` metros alrededor de un punto. */
  frameAt(cam, aspect, wide, tall, [x, y, z], side = 0, up = 0.08, fov = 34) {
    const h = Math.max(tall, wide / aspect);
    const d = h / 2 / Math.tan((fov * Math.PI) / 360);
    this.shoot(cam, aspect, fov, [x + Math.sin(side) * d, y + Math.sin(up) * d, z + Math.cos(side) * Math.cos(up) * d], [x, y, z]);
  }

  /** Plano único de elegir, de la puerta y del final; false si toca pantalla partida. */
  special(aspect, t) {
    const g = this.game;
    const { cam } = this;
    if (g.phase === 'pick') {
      const n = g.players.length;
      this.frameAt(cam, aspect, Math.max(4.6, n * 1.95 + 0.8), 4.1, [0, rise(3) + 1.25, -3], Math.sin(t * 0.3) * 0.06, 0.05);
      return 3;
    }
    if (g.phase === 'intro' && INTRO - g.phaseT < DOOR_SHOT) {
      const k = smooth(0, DOOR_SHOT, INTRO - g.phaseT);
      this.frameAt(cam, aspect, 6, near(11, 4.6, k), [near(0, 0.6, k), TOP + near(3, 2.1, k), -END - 0.7], near(-0.35, 0.05, k), 0.02);
      return END;
    }
    if (g.phase === 'fiesta' || g.phase === 'results') {
      if (this.shotCorner()) {
        const n = g.players.length;
        const [x, y, z] = cryAt((n - 1) / 2);
        this.frameAt(cam, aspect, n * 1.7 + 1.4, 3.7, [x, y + 0.95, z], 0.16 + Math.sin(t * 0.3) * 0.08, 0.13);
      } else this.frameAt(cam, aspect, 9, 6.4, [0, TOP + 2, PARTY + 4], Math.sin(t * 0.35) * 0.22, 0.09);
      return END;
    }
    return null;
  }

  /** En la fiesta: primero el baile y luego la esquina de llorar (o solo esta, si nadie entró). */
  shotCorner() {
    const g = this.game;
    const sad = g.players.some((p) => p.state === 'llora');
    return !g.entered || (sad && g.phase === 'fiesta' && g.phaseT < PARTY_T * 0.42);
  }

  /** Cámara de una jugadora. Devuelve por dónde va, para la luz y el decorado. */
  follow(p, cam, aspect, dt, t) {
    let e = this.eyes.get(p.id);
    if (!e || e.route !== this.route) this.eyes.set(p.id, (e = { route: this.route, x: p.x, back: 7.6, fov: 0, close: 0, roll: 0 }));
    const thin = clamp((1.1 - aspect) / 0.65, 0, 1); // tiras estrechas: más lejos
    if (p.state === 'puerta' || p.state === 'camina') {
      if (p.state === 'camina') {
        const v = this.models[p.i].m.root.position;
        this.frameAt(cam, aspect, 3.2, 3.6, [v.x, TOP + 1.5, v.z], p.verdict === 'si' ? 0 : 0.2, 0.1);
        return END;
      }
      const hit = p.verdict === 'no' ? Math.exp(-p.t * 7) * 0.12 : 0;
      const j = () => (Math.random() - 0.5) * hit;
      // De los pies a la cabeza y vuelta: la cámara acompaña el repaso.
      this.frameAt(cam, aspect, 3.1, 5.9, [0.02 + j(), TOP + 1.33 + j(), -END], Math.sin(t * 0.5) * 0.05, 0.07);
      return END;
    }
    if (p.state === 'dentro') {
      const v = this.models[p.i].m.root.position;
      this.frameAt(cam, aspect, 3.6, 5, [v.x, TOP + 1.75, v.z], Math.sin(t * 0.4 + p.i) * 0.25, 0.06);
      return END;
    }
    if (p.state === 'llora') {
      const [x, y, z] = cryAt(p.i);
      this.frameAt(cam, aspect, 2.3, 3.7, [x + 0.12, y + 0.72, z], 0.2 + Math.sin(t * 0.4) * 0.12, 0.12);
      return END;
    }
    const dance = p.state === 'baile' ? 1 : 0;
    const go = p.boost > 0 ? 1 : 0;
    const k = Math.min(1, dt * 5);
    e.x += (p.x - e.x) * k;
    e.close += (dance - e.close) * k;
    e.fov += (go - e.fov) * Math.min(1, dt * 4);
    const drunk = clamp((p.taj - 0.7) / 1.3, 0, 1);
    e.roll += (Math.sin(t * 1.7 + p.i) * 0.13 * drunk - e.roll) * k;
    const back = near(near(6.6, 8.6, thin), near(5, 7, thin), e.close);
    const s = p.s - back;
    const hit = p.stun > 0.6 ? 0.12 : 0;
    const x = axis(s) + e.x * LANE * 0.62 + (Math.random() - 0.5) * hit;
    const ahead = near(9, 3, e.close);
    this.shoot(cam, aspect, near(56, 58, thin) + e.fov * 13, [x, rise(s) + near(near(3.5, 4.5, thin), 2.4, e.close), -s], [axis(p.s + ahead) + e.x * LANE * 0.5, rise(p.s + ahead) + near(1.0, 1.5, e.close), -(p.s + ahead)], e.roll);
    return p.s;
  }

  layout(w, h, t, dt) {
    const g = this.game;
    const s = this.special(w / h, t);
    this.wobble.fill(0);
    if (s != null) {
      this.views = [{ cam: this.cam, x: 0, y: 0, w, h, p: null, s }];
      this.outM.uniforms.uCols.value = 1;
      return;
    }
    const people = g.humans();
    const list = people.length ? people : g.players;
    const cw = w / list.length;
    this.cams = this.cams || g.players.map(() => new THREE.PerspectiveCamera(50, 1, 0.3, 1000));
    this.outM.uniforms.uCols.value = list.length;
    this.views = list.map((p, i) => {
      const s2 = this.follow(p, this.cams[p.i], cw / h, dt, t);
      this.wobble[i] = ['corre', 'baile'].includes(p.state) ? smooth(0.95, 2, p.taj) : 0;
      return { cam: this.cams[p.i], x: i * cw, y: 0, w: cw, h, p, s: s2 };
    });
  }

  /** Prepara el mundo tal como lo ve una tira. */
  stageFor(v, t) {
    const g = this.game;
    const { p } = v;
    this.propsFor(p, v.s, t);
    this.poseGuard(p, t);
    for (const q of this.models) {
      const o = q.p;
      let show = true;
      if (g.phase === 'intro' && !p) show = false;
      else if (p && o !== p) {
        if (['puerta', 'camina'].includes(p.state)) show = o.state === 'llora' || o.state === 'dentro';
        else if (['puerta', 'camina'].includes(o.state)) show = false;
        // Las que vienen pegadas detrás taparían a la suya.
        else if (['corre', 'baile'].includes(o.state) && ['corre', 'baile'].includes(p.state)) show = o.s > p.s - 0.9;
      }
      q.m.root.visible = show;
      // Codo con codo en el mismo carril: en cada tira, la otra se aparta un poco.
      if (p && o !== p && show && ['corre', 'baile'].includes(o.state) && ['corre', 'baile'].includes(p.state)) {
        const dx = o.x + o.sway - p.x - p.sway;
        const close = (1 - smooth(1.6, 4.5, Math.abs(o.s - p.s))) * (1 - smooth(0.3, 0.75, Math.abs(dx)));
        const away = p.x > 0.5 ? -1 : p.x < -0.5 ? 1 : o.i % 2 ? 1 : -1;
        q.m.root.position.x = q.x0 + away * close * 1.0;
        q.ring.position.x = q.m.root.position.x;
      } else if (q.x0 != null) {
        q.m.root.position.x = q.x0;
        q.ring.position.x = q.x0;
      }
      q.ring.visible = q.ring.visible && show;
      q.hidden = !show;
    }
    for (const o of this.stage.group.children) {
      if (!o.position.z) continue; // piezas grandes, con sus propias cajas
      const d = -o.position.z - v.s;
      o.visible = d > -26 && d < 215;
    }
    this.stage.mood(this, v.cam, smooth(END * 0.3, END * 0.93, v.s), p && p.state === 'corre' ? g.haze(p) : 0);
    // Las sombras siguen a cada tira.
    const c = this.sun.target.position;
    const s = v.s + (v.s >= END ? 2 : 5);
    c.set(axis(s), rise(s), -s);
    if (p && ['dentro', 'llora'].includes(p.state)) c.copy(this.models[p.i].m.root.position);
    if (!p && ['fiesta', 'results'].includes(g.phase)) c.set(this.shotCorner() ? -7 : 0, TOP, this.shotCorner() ? -END : PARTY + 3);
    this.sun.position.copy(this.sunDir).multiplyScalar(30).add(c);
    this.sun.target.updateMatrixWorld();
  }

  draw() {
    const { rt, gl, quality: q } = this;
    const rings = this.models.map((k) => k.ring.visible);
    rt.scissorTest = true;
    for (const v of this.views) {
      const [x, w, h] = [Math.round(v.x * q), Math.round(v.w * q), rt.height];
      this.models.forEach((k, i) => (k.ring.visible = rings[i]));
      this.stageFor(v, this.game.time);
      rt.viewport.set(x, 0, w, h);
      rt.scissor.set(x, 0, w, h);
      gl.setRenderTarget(rt);
      gl.render(this.scene, v.cam);
    }
    rt.scissorTest = false;
    rt.viewport.set(0, 0, rt.width, rt.height);
  }

  fit() {
    const c = this.sun.shadow.camera;
    Object.assign(c, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 70 });
    c.updateProjectionMatrix();
  }

  px(v, x, y, z) {
    const q = new THREE.Vector3(x, y, z).project(v.cam);
    return [v.x + ((q.x + 1) / 2) * v.w, ((1 - q.y) / 2) * v.h, q.z < 1];
  }

  // --------------------------------------------------------------- fotograma
  render(g, w, h) {
    const game = this.game;
    const dt = this.frame();
    const t = game.time;
    if (this.route !== game.route) this.buildRoute();
    this.resize(w, h);
    this.u.uTime.value = t % 1000;
    this.stage.update(t);
    for (const q of this.models) {
      this.pose(q, t, dt);
      q.x0 = q.m.root.position.x;
    }
    this.drawDust(game.particles);
    this.layout(w, h, t, dt);
    this.compose();
    g.clearRect(0, 0, w, h);
    this.hud(g, w, h, t);
  }

  // -------------------------------------------------------------- marcadores
  /** Rótulo que se encoge hasta caber en `max`. */
  fitLabel(g, text, x, y, size, color, max, weight = 900) {
    g.font = `${weight} ${Math.round(size)}px system-ui`;
    const k = Math.min(1, max / g.measureText(text).width);
    label(g, text, x, y, size * k, color, 'center', weight);
    return size * k;
  }

  hud(g, w, h, t) {
    const game = this.game;
    const u = Math.min(w / 1600, h / 900);
    if (game.phase === 'results') return;
    if (game.phase === 'pick') return this.pickHud(g, w, h, u);
    if (game.phase === 'fiesta') return this.partyHud(g, w, h, u);
    const since = INTRO - game.phaseT;
    if (game.phase === 'intro' && since < DOOR_SHOT) return this.title(g, w, h, u, since);
    const n = this.views.length;
    const k = [1.15, 1.08, 0.98, 0.86][n - 1] * u;
    for (const v of this.views) {
      g.save();
      g.beginPath();
      g.rect(v.x, 0, v.w, v.h);
      g.clip();
      this.viewHud(g, v, k, t);
      g.restore();
    }
    g.fillStyle = '#120f26';
    for (let i = 1; i < n; i++) g.fillRect((w / n) * i - 3 * u, 0, 6 * u, h);
    if (game.phase === 'intro') this.steps(g, w, h, u, since);
    else {
      this.strip(g, w, h, u);
      this.closingHud(g, w, h, u, t);
    }
    const b = game.banner;
    if (b && t - b.t < 0.9) {
      const f = (t - b.t) / 0.9;
      g.globalAlpha = Math.min(1, (1 - f) * 3);
      label(g, b.text, w / 2, h * 0.52, h * (b.text.length > 3 ? 0.15 : 0.24) * (1 + Math.max(0, 0.2 - f) * 1.6), b.color || '#ffc312');
      g.globalAlpha = 1;
    }
  }

  /** Las cuatro prendas: vacío, ✔ o ✖, sin ambigüedad. */
  wardrobe(g, p, x, y, size, u, t, upTo = 4, plain = false) {
    const gap = 8 * u;
    const sex = this.game.sex(p);
    SLOTS.forEach((k, i) => {
      const id = p.wear[k];
      const known = i < upTo;
      const ok = id === GOOD;
      const xx = x + i * (size + gap);
      const pop = plain ? 0 : clamp(1 - (t - (p.blink[k] ?? -9)) * 2.2, 0, 1);
      const col = !known || !id ? '#8f88b8' : ok ? '#35d06a' : '#ff3b52';
      g.save();
      g.translate(xx + size / 2, y + size / 2);
      g.scale(1 + pop * 0.35, 1 + pop * 0.35);
      g.fillStyle = !known || !id ? 'rgba(18,15,38,0.8)' : ok ? 'rgba(16,70,40,0.94)' : 'rgba(96,14,30,0.94)';
      roundRect(g, -size / 2, -size / 2, size, size, 14 * u);
      g.fill();
      g.strokeStyle = col;
      g.lineWidth = 4 * u;
      if (!id || !known) g.setLineDash([8 * u, 7 * u]);
      g.stroke();
      g.setLineDash([]);
      if (id) g.drawImage(this.photo(k, id, p), -size * 0.46, -size * 0.46, size * 0.92, size * 0.92);
      else {
        g.globalAlpha = plain ? 1 : 0.5;
        g.font = `${Math.round(size * 0.52)}px system-ui`;
        g.textAlign = 'center';
        g.fillStyle = '#fff';
        g.fillText(icon(k, id, sex), 0, size * 0.18);
        g.globalAlpha = 1;
      }
      if (known && (id || plain)) {
        disc(g, size * 0.38, -size * 0.36, size * 0.23, col);
        g.fillStyle = '#fff';
        g.textAlign = 'center';
        g.font = `900 ${Math.round(size * 0.32)}px system-ui`;
        g.fillText(ok ? '✔' : '✖', size * 0.38, -size * 0.25);
      }
      g.restore();
      label(g, SLOT_NAME[k], xx + size / 2, y + size + 15 * u, 13 * u, '#fff', 'center', 800);
    });
  }

  viewHud(g, v, u, t) {
    const game = this.game;
    const { p } = v;
    const cx = v.x + v.w / 2;
    const racing = p.state === 'corre' || p.state === 'baile' || p.state === 'tarde';
    // Nombres de las que se ven, y el ✖ encima de lo que está mal puesto.
    for (const q of this.models) {
      const o = q.p;
      if (o === p || q.hidden || !['corre', 'baile'].includes(o.state) || !racing || Math.abs(o.s - p.s) > 70) continue;
      const m = q.m.root.position;
      const [x, y, on] = this.px(v, m.x, m.y + 2.5, m.z);
      if (on && x > v.x && x < v.x + v.w && o.s > p.s - 1) label(g, o.name, x, y, clamp(22 - (o.s - p.s) * 0.2, 13, 22) * u, o.color, 'center', 800);
    }
    // Tarjeta: puesto, nombre, chupitos y tajada.
    const x0 = v.x + 12 * u;
    const W = Math.min(v.w - 24 * u, 400 * u);
    const place = game.order().indexOf(p) + 1;
    g.fillStyle = 'rgba(18,15,38,0.86)';
    roundRect(g, x0, 12 * u, W, 74 * u, 20 * u);
    g.fill();
    g.fillStyle = p.color;
    roundRect(g, x0, 12 * u, 76 * u, 74 * u, 20 * u);
    g.fill();
    g.textAlign = 'center';
    g.fillStyle = INK;
    g.font = `900 ${Math.round(42 * u)}px system-ui`;
    g.fillText(p.verdict === 'no' ? '😭' : `${place}ª`, x0 + 38 * u, 64 * u);
    g.textAlign = 'left';
    g.fillStyle = '#fff';
    g.font = `800 ${Math.round(23 * u)}px system-ui`;
    g.fillText(p.name, x0 + 88 * u, 42 * u, W - 200 * u);
    g.textAlign = 'right';
    g.font = `${Math.round(23 * u)}px system-ui`;
    for (let i = 0; i < 3; i++) {
      g.globalAlpha = i < p.rum ? 1 : 0.22;
      g.fillText('🥃', x0 + W - (10 + (2 - i) * 31) * u, 43 * u);
    }
    g.globalAlpha = 1;
    const bw = W - 100 * u;
    g.fillStyle = 'rgba(255,255,255,0.16)';
    roundRect(g, x0 + 88 * u, 54 * u, bw, 20 * u, 10 * u);
    g.fill();
    const taj = clamp(p.taj / 2.3, 0, 1);
    if (taj > 0.02) {
      g.fillStyle = p.taj > TIPSY ? '#ff3b6b' : p.taj > 0.7 ? '#ffb02e' : '#8ae05a';
      roundRect(g, x0 + 88 * u, 54 * u, Math.max(18 * u, bw * taj), 20 * u, 10 * u);
      g.fill();
    }
    g.textAlign = 'center';
    g.fillStyle = '#fff';
    g.font = `900 ${Math.round(13 * u)}px system-ui`;
    g.fillText(p.taj > TIPSY ? 'TAJADA: ¡PELIGRO!' : 'TAJADA', x0 + 88 * u + bw / 2, 69 * u);

    if (p.state === 'puerta') return this.doorHud(g, v, u, t);
    if (p.state === 'camina') return;
    if (p.state === 'dentro' || p.state === 'llora') {
      const win = p.state === 'dentro';
      const y = v.h - 128 * u;
      this.fitLabel(g, win ? (p.place === 1 ? '¡GANASTE! 👑' : `¡DENTRO! ${p.place}ª`) : '¡NO ENTRASTE!', cx, y, 62 * u, win ? '#ffe45c' : '#ff8a9a', v.w - 30 * u);
      this.fitLabel(g, win ? 'A bailar hasta que salga el sol' : `Por ${fault(SLOTS[p.check], p.wear[SLOTS[p.check]], game.sex(p))}… y ahora, a beber`, cx, y + 36 * u, 22 * u, '#fff', v.w - 30 * u, 800);
      return;
    }
    const size = Math.min(70 * u, (v.w - 24 * u - 24 * u) / 4);
    this.wardrobe(g, p, x0 + (W - size * 4 - 24 * u) / 2, 100 * u, size, u, t);
    if (p.state === 'baile') this.danceHud(g, v, u, t);
    else if (p.state === 'corre' && (game.phase !== 'intro' || game.phaseT < 3)) this.cues(g, v, u, t);
    // Bocadillo encima de su cabeza.
    const pop = game.popups.find((q) => q.p === p);
    if (pop) {
      const y = p.state === 'baile' ? 0.84 : 0.465; // bailando, a los pies: arriba taparía el salto
      const f = pop.t / pop.t0;
      g.globalAlpha = Math.min(1, f * 4);
      this.fitLabel(g, pop.text, cx, v.h * y - (1 - f) * 22 * u, 44 * u * (1 + Math.max(0, f - 0.85) * 3), pop.color, v.w - 24 * u);
      g.globalAlpha = 1;
    }
    if (p.keyboard && game.clock < 14 && game.phase === 'play') this.fitLabel(g, 'Flechas: carril, saltar y agacharse · Espacio: tanganazo', cx, v.h - 84 * u, 20 * u, '#fff', v.w - 24 * u, 800);
  }

  /** Qué toca ahora: la prenda que se busca o cómo se esquiva lo que viene. */
  cues(g, v, u, t) {
    const game = this.game;
    const { p } = v;
    const cx = v.x + v.w / 2;
    const e = game.route[p.next];
    if (!e) {
      this.fitLabel(g, '🚪 ¡A LA PUERTA!', cx, 250 * u, 38 * u, '#ffe45c', v.w - 30 * u);
      return;
    }
    const d = e.s - p.s;
    if (e.type === 'ropa' && d < 52) {
      const r = game.rackOf(p, e);
      if (!r) return;
      const sex = game.sex(p);
      const has = p.wear[r.slot] === GOOD;
      const w = Math.min(v.w - 24 * u, 430 * u);
      const y = 206 * u;
      g.fillStyle = 'rgba(255,228,92,0.96)';
      roundRect(g, cx - w / 2, y, w, 66 * u, 18 * u);
      g.fill();
      g.textAlign = 'center';
      g.fillStyle = '#7a1428';
      g.font = `900 ${Math.round(15 * u)}px system-ui`;
      g.fillText(has ? `${SLOT_NAME[r.slot]}: YA VAS BIEN, NO LA CAMBIES` : `${SLOT_NAME[r.slot]}: COGE`, cx + 30 * u, y + 22 * u, w - 96 * u);
      g.fillStyle = INK;
      g.font = `900 ${Math.round(27 * u)}px system-ui`;
      g.fillText(wearName(r.slot, GOOD, sex), cx + 30 * u, y + 52 * u, w - 96 * u);
      g.drawImage(this.photo(r.slot, GOOD, p), cx - w / 2 + 2 * u, y - 7 * u, 80 * u, 80 * u);
      if (r.swap && d > 15) this.fitLabel(g, '💨 ¡OJO, QUE EL VIENTO LAS CAMBIA!', cx, y + 94 * u, 21 * u, '#fff', v.w - 24 * u);
      return;
    }
    if (e.type === 'baile' && d < 36) {
      this.fitLabel(g, '🎶 ¡PARRANDA! PREPÁRATE A BAILAR', cx, 236 * u, 28 * u, '#ffe45c', v.w - 30 * u);
      return;
    }
    if (e.type !== 'susto' || d > 34) return;
    const kind = e.list[0].kind;
    const big = { papas: ['⬆', '¡SALTA LAS PAPAS!'], pancarta: ['⬇', '¡AGÁCHATE!'] }[kind];
    if (big) {
      const k = 1 + Math.sin(t * 16) * 0.08;
      label(g, big[0], cx, 268 * u, 66 * u * k, '#7dffb0');
      this.fitLabel(g, big[1], cx, 306 * u, 32 * u, '#fff', v.w - 30 * u);
      return;
    }
    const name = { cajas: 'GAVETAS', barriles: 'BARRILES', cabra: 'CABRA SUELTA', cabras: 'CABRAS', guagua: 'QUE VIENE LA GUAGUA', carro: 'EL CARRO DE LAS PAPAS', abuela: 'ABUELA REGALANDO CHOLAS', guiris: 'GUIRI CON GORRAS' }[e.what];
    this.fitLabel(g, `⚠ ¡${name}!`, cx, 236 * u, 28 * u, '#ffb0b8', v.w - 30 * u);
    // Carriles: por dónde sí y por dónde no.
    for (let l = -1; l <= 1; l++) {
      const hot = e.list.some((q) => q.lane === l);
      const x = cx + l * 74 * u;
      g.fillStyle = hot ? 'rgba(200,24,50,0.94)' : 'rgba(30,150,80,0.94)';
      roundRect(g, x - 32 * u, 250 * u, 64 * u, 42 * u, 12 * u);
      g.fill();
      if (l === p.lane) {
        g.strokeStyle = '#fff';
        g.lineWidth = 5 * u;
        g.stroke();
      }
      g.textAlign = 'center';
      g.fillStyle = '#fff';
      g.font = `900 ${Math.round(25 * u)}px system-ui`;
      g.fillText(hot ? '✖' : '✔', x, 280 * u);
    }
  }

  danceHud(g, v, u, t) {
    const { p } = v;
    const d = p.dance;
    if (!d) return;
    const cx = v.x + v.w / 2;
    const size = Math.min(80 * u, (v.w - 60 * u) / 4);
    const y = 216 * u;
    this.fitLabel(g, '¡DESLIZA SIGUIENDO LAS FLECHAS!', cx, y - 6 * u, 24 * u, '#ffe45c', v.w - 24 * u);
    d.steps.forEach((s, i) => {
      const x = cx + (i - 1.5) * (size + 9 * u);
      const now = i === d.i;
      const k = now ? 1.12 + Math.sin(t * 12) * 0.05 : 1;
      g.save();
      g.translate(x, y + 14 * u + size / 2);
      g.scale(k, k);
      g.fillStyle = i < d.i ? (d.marks[i] ? '#1f9c50' : '#b01c38') : now ? '#ffe45c' : 'rgba(18,15,38,0.86)';
      roundRect(g, -size / 2, -size / 2, size, size, 16 * u);
      g.fill();
      g.strokeStyle = now ? '#fff' : 'rgba(255,255,255,0.35)';
      g.lineWidth = 4 * u;
      g.stroke();
      g.textAlign = 'center';
      g.fillStyle = now ? INK : '#fff';
      g.font = `900 ${Math.round(size * 0.62)}px system-ui`;
      g.fillText(i < d.i ? (d.marks[i] ? '✔' : '✖') : ARROW[s], 0, size * 0.22);
      g.restore();
    });
    if (d.i >= d.steps.length) return;
    const w = 4 * size + 27 * u;
    g.fillStyle = 'rgba(18,15,38,0.8)';
    roundRect(g, cx - w / 2, y + 30 * u + size, w, 14 * u, 7 * u);
    g.fill();
    g.fillStyle = d.t < 0.5 ? '#ff4757' : '#7dff9a';
    roundRect(g, cx - w / 2, y + 30 * u + size, Math.max(8, w * clamp(d.t / STEP_T, 0, 1)), 14 * u, 7 * u);
    g.fill();
  }

  /** La revisión, prenda por prenda, y el veredicto. */
  doorHud(g, v, u, t) {
    const game = this.game;
    const { p } = v;
    const cx = v.x + v.w / 2;
    const sex = game.sex(p);
    const seen = p.check + 1;
    const size = Math.min(88 * u, (v.w - 48 * u) / 4);
    const x0 = cx - (size * 4 + 24 * u) / 2;
    this.wardrobe(g, p, x0, 104 * u, size, u, t, seen, true);
    const y = v.h * 0.785;
    const bw = Math.min(v.w - 20 * u, 620 * u);
    if (!p.verdict) {
      const k = p.t - LOOK_T;
      const i = clamp(Math.floor(k / EACH_T), 0, 3);
      g.strokeStyle = '#ffe45c';
      g.lineWidth = 6 * u;
      roundRect(g, x0 + i * (size + 8 * u) - 5 * u, 99 * u, size + 10 * u, size + 10 * u, 17 * u);
      if (k > 0) g.stroke();
      this.bubble(g, cx, y, bw, 84 * u, u);
      const dots = '.'.repeat(1 + (Math.floor(t * 5) % 3));
      const line = k < 0 ? '«Quieta ahí. Revisión.»' : (k % EACH_T) < STAMP || p.check < i ? `«A ver ${{ head: 'esa cabeza', top: 'ese torso', legs: 'esas piernas', feet: 'esos pies' }[SLOTS[i]]}${dots}»` : '«Correcto.»';
      this.ink(g, line, cx, y + 12 * u, 32 * u, bw - 30 * u, '#1a1230');
      return;
    }
    const pop = 1 + Math.max(0, 0.25 - p.t) * 1.6;
    if (p.verdict === 'no') {
      const k = SLOTS[p.check];
      this.bubble(g, cx, y, bw, 84 * u, u);
      this.ink(g, `«Tienes ${fault(k, p.wear[k], sex)}.»`, cx, y + 12 * u, 34 * u, bw - 30 * u, '#1a1230');
      if (p.t > 0.45) {
        g.save();
        g.translate(cx, y + 100 * u);
        g.rotate(-0.05);
        const z = 1 + Math.max(0, 0.65 - p.t) * 3;
        this.fitLabel(g, '¡NO ENTRAS!', 0, 0, 66 * u * z, '#ff3b52', (v.w - 24 * u) * z);
        g.restore();
      }
    } else {
      this.bubble(g, cx, y, bw, 84 * u, u);
      this.ink(g, sex === 'maga' ? '«Pa’ dentro, guapa.»' : '«Pa’ dentro, guapo.»', cx, y + 12 * u, 36 * u, bw - 30 * u, '#1a1230');
      this.fitLabel(g, '¡ENTRAS! 🎉', cx, y + 108 * u, 70 * u * pop, '#7dff9a', v.w - 24 * u);
    }
  }

  ink(g, text, x, y, size, max, color) {
    g.textAlign = 'center';
    g.fillStyle = color;
    g.font = `900 ${Math.round(size)}px system-ui`;
    const k = Math.min(1, max / g.measureText(text).width);
    g.font = `900 ${Math.round(size * k)}px system-ui`;
    g.fillText(text, x, y);
  }

  /** Bocadillo que sale del segurita. */
  bubble(g, x, y, w, h, u) {
    g.fillStyle = '#fffaf0';
    g.beginPath();
    g.moveTo(x + w * 0.12, y - h / 2 + 4 * u);
    g.lineTo(x + w * 0.2, y - h / 2 - 34 * u);
    g.lineTo(x + w * 0.26, y - h / 2 + 4 * u);
    g.fill();
    roundRect(g, x - w / 2, y - h / 2, w, h, 26 * u);
    g.fill();
    g.strokeStyle = '#1a1230';
    g.lineWidth = 4 * u;
    g.stroke();
  }

  /** El camino entero, con cada una por donde va. */
  strip(g, w, h, u) {
    const { closing } = this.game;
    const x0 = 60 * u;
    const len = w - (closing != null ? 420 : 170) * u; // hueco para la cuenta atrás
    const y = h - 30 * u;
    g.fillStyle = 'rgba(18,15,38,0.86)';
    roundRect(g, x0 - 34 * u, y - 22 * u, len + 118 * u, 44 * u, 22 * u);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.22)';
    roundRect(g, x0, y - 4 * u, len, 8 * u, 4 * u);
    g.fill();
    g.textAlign = 'center';
    g.fillStyle = '#fff';
    g.font = `${Math.round(17 * u)}px system-ui`;
    for (const e of this.game.route) if (e.type === 'baile') g.fillText('🎶', x0 + (e.s / END) * len, y + 6 * u);
    g.font = `${Math.round(30 * u)}px system-ui`;
    g.fillText('💃', x0 + len + 46 * u, y + 11 * u);
    for (const p of [...this.game.players].sort((a, b) => a.s - b.s)) {
      const x = x0 + clamp(p.s / END, 0, 1) * len + (p.place ? 14 * u : 0);
      disc(g, x, y, 17 * u, '#fff');
      disc(g, x, y, 14 * u, p.color);
      g.fillStyle = INK;
      g.font = `900 ${Math.round(17 * u)}px system-ui`;
      g.fillText([...p.name][0]?.toUpperCase() || '', x, y + 6 * u);
    }
  }

  /** Al fondo de la barra: ahí no tapa nada de nadie. */
  closingHud(g, w, h, u, t) {
    const { closing } = this.game;
    if (closing == null) return;
    const hurry = closing < 8;
    const k = hurry ? 1 + 0.05 * Math.sin(t * 14) : 1;
    g.fillStyle = hurry ? '#d8203f' : '#ffe45c';
    roundRect(g, w - (152 + 128 * k) * u, h - (30 + 26 * k) * u, 256 * k * u, 52 * k * u, 18 * u);
    g.fill();
    g.textAlign = 'center';
    g.fillStyle = hurry ? '#fff' : INK;
    g.font = `900 ${Math.round(24 * u)}px system-ui`;
    g.fillText(`🚪 CIERRA EN ${Math.ceil(Math.max(0, closing))}`, w - 152 * u, h - 21 * u);
  }

  title(g, w, h, u, since) {
    g.globalAlpha = smooth(0, 0.35, since) * smooth(0, 0.3, DOOR_SHOT - since);
    label(g, '¡AL BAILE DE MAGOS!', w / 2, h * 0.15, 104 * u, '#ffe45c');
    label(g, 'Gana la primera que ENTRE. Y aquí no se entra de cualquier manera…', w / 2, h * 0.86, 34 * u, '#fff', 'center', 800);
    label(g, 'El segurita mira cabeza, torso, piernas y pies', w / 2, h * 0.86 + 44 * u, 28 * u, '#ffe45c', 'center', 800);
    g.globalAlpha = 1;
  }

  steps(g, w, h, u, since) {
    const k = smooth(DOOR_SHOT, DOOR_SHOT + 0.4, since) * smooth(2.9, 3.4, this.game.phaseT);
    if (k <= 0) return;
    g.globalAlpha = k;
    g.fillStyle = 'rgba(10,8,22,0.62)';
    g.fillRect(0, 0, w, h);
    const steps = [
      ['↔️', 'DESLIZA', 'a los lados: cambias de carril'],
      ['↕️', 'SALTA', 'arriba salta, abajo se agacha'],
      ['🎩', 'VÍSTETE', 'solo la ropa de mago vale'],
      ['🥃', 'TANGANAZO', 'corres más… pero con cabeza'],
      ['🎶', 'BAILA', 'sigue las flechas y sal volando'],
    ];
    const cw = 292 * u;
    const gap = 16 * u;
    const x0 = w / 2 - (steps.length * (cw + gap) - gap) / 2;
    label(g, 'Vas en ropa interior. Así no se entra al baile.', w / 2, h * 0.27, 42 * u, '#ffe45c');
    steps.forEach(([ico, a, b], i) => {
      const x = x0 + i * (cw + gap);
      const y = h * 0.34;
      g.fillStyle = 'rgba(18,15,38,0.96)';
      roundRect(g, x, y, cw, 230 * u, 26 * u);
      g.fill();
      g.textAlign = 'center';
      g.fillStyle = '#fff';
      g.font = `${Math.round(70 * u)}px system-ui`;
      g.fillText(ico, x + cw / 2, y + 92 * u);
      g.fillStyle = '#ffe45c';
      g.font = `900 ${Math.round(28 * u)}px system-ui`;
      g.fillText(a, x + cw / 2, y + 146 * u, cw - 20 * u);
      g.fillStyle = '#fff';
      g.font = `700 ${Math.round(20 * u)}px system-ui`;
      g.fillText(b, x + cw / 2, y + 184 * u, cw - 20 * u);
    });
    label(g, 'Lo último que coges es lo que llevas: se puede estropear… y se puede arreglar', w / 2, h * 0.34 + 290 * u, 29 * u, '#fff', 'center', 800);
    g.globalAlpha = 1;
  }

  pickHud(g, w, h, u) {
    const game = this.game;
    label(g, '💃 ¡AL BAILE DE MAGOS! 🎩', w / 2, h * 0.115, 78 * u, '#ffe45c');
    label(g, `Elige en el móvil si vas de mago o de maga · empieza en ${Math.max(0, Math.ceil(game.phaseT))}`, w / 2, h * 0.115 + 46 * u, 30 * u, '#fff', 'center', 800);
    label(g, 'Fíjate bien: ASÍ vestida es como dejan entrar', w / 2, h * 0.115 + 84 * u, 26 * u, '#7dff9a', 'center', 800);
    if (!game.humans().length) label(g, 'Teclado: ← → mago o maga · ↑ ↓ cara · espacio listo', w / 2, h * 0.115 + 118 * u, 20 * u, '#fff', 'center', 700);
    const v = this.views[0];
    for (const q of this.models) {
      const { p } = q;
      const m = q.m.root.position;
      const [x, y] = this.px(v, m.x, m.y - 0.12, m.z);
      const yy = Math.min(y + 34 * u, h - 66 * u);
      label(g, p.name, x, yy, 36 * u, p.color);
      label(g, game.sex(p) === 'maga' ? 'Maga' : 'Mago', x, yy + 30 * u, 22 * u, '#fff', 'center', 800);
      if (p.ready) label(g, '✔ LISTA', x, yy + 58 * u, 24 * u, '#7dff9a');
    }
  }

  partyHud(g, w, h, u) {
    const game = this.game;
    const corner = this.shotCorner();
    const k = smooth(0, 0.4, PARTY_T - game.phaseT);
    g.globalAlpha = k;
    const rank = game.ranking();
    const win = game.entered ? rank[0] : null;
    if (corner) label(g, win ? 'Y en la esquina…' : '😭 HOY NO ENTRÓ NADIE', w / 2, h * 0.11, 66 * u, '#9fd8ff');
    else label(g, `¡${win.name.toUpperCase()} GANA EL BAILE! 👑`, w / 2, h * 0.11, 72 * u, '#ffe45c');
    if (!win) label(g, `${rank[0].name}, la menos desastrosa: ${game.good(rank[0])} de 4 prendas buenas`, w / 2, h * 0.11 + 46 * u, 30 * u, '#fff', 'center', 800);
    // Tabla abajo: por qué ha quedado así cada una.
    const n = rank.length;
    const cw = Math.min(380 * u, (w - 40 * u) / n - 12 * u);
    const x0 = w / 2 - (n * (cw + 12 * u) - 12 * u) / 2;
    const y0 = h - 168 * u;
    rank.forEach((p, i) => {
      const x = x0 + i * (cw + 12 * u);
      g.fillStyle = 'rgba(18,15,38,0.93)';
      roundRect(g, x, y0, cw, 152 * u, 22 * u);
      g.fill();
      g.strokeStyle = p.color;
      g.lineWidth = 5 * u;
      g.stroke();
      g.textAlign = 'left';
      g.fillStyle = p.color;
      g.font = `900 ${Math.round(28 * u)}px system-ui`;
      g.fillText(`${i + 1}ª ${p.name}`, x + 18 * u, y0 + 36 * u, cw * 0.5);
      g.textAlign = 'right';
      g.fillStyle = p.place ? '#7dff9a' : '#ff9aa8';
      g.font = `800 ${Math.round(19 * u)}px system-ui`;
      g.fillText(p.place ? `DENTRO · ${p.time.toFixed(1).replace('.', ',')} s` : p.verdict ? 'NO ENTRÓ' : 'NO LLEGÓ', x + cw - 16 * u, y0 + 35 * u, cw * 0.46);
      const size = Math.min(62 * u, (cw - 60 * u) / 4);
      this.wardrobe(g, p, x + (cw - size * 4 - 24 * u) / 2, y0 + 58 * u, size, u, -9, 4, true);
    });
    g.globalAlpha = 1;
  }
}

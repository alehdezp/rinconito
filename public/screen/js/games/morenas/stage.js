// Los charcos en 3D: roca con su relieve, agua con fondo a la vista y luz que
// baila, el sitio de alrededor, bichos y la ola.
import * as THREE from '/vendor/three.module.js';
import { Part } from '../cabras/models.js';
import { banana, crab, house, palm, umbrella } from '../golf/props.js';
import { WATER, frontZ, holesOf, inner, noise, room, smooth } from './charcos.js';

const TAU = Math.PI * 2;
const HALF = Math.PI / 2;
const X0 = -44;
const X1 = 44;
const Z0 = -46;
const Z1 = 15;
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const cyl = (a, b, h, n = 18) => new THREE.CylinderGeometry(a, b, h, n);
const geo = (p) => p.finish(null, [0, 0, 0], null).geometry;
const C = new THREE.Color();
const C2 = new THREE.Color();
const mix = (a, b, k) => C.set(a).lerp(C2.set(b), Math.max(0, Math.min(1, k)));
const fbm = (x, z) => noise(x, z) * 0.55 + noise(x * 2.1 + 7, z * 2.1) * 0.3 + noise(x * 4.3, z * 4.3 + 3) * 0.15;

export const THEMES = {
  // Mediodía de Tenerife sobre lava negra.
  caleton: { sun: ['#fff3dc', 3.1, [-9, 14, 8]], sky: ['#b8e2ff', '#8f8a80', 1.55], fog: ['#c4e4f4', 60, 150], deep: '#0a7fa6', shallow: '#35cfd6', rock: ['#35323a', '#57505a', '#1f1d24'], bed: ['#a9c4b4', '#d6dcbc'], moss: '#7d8f3c' },
  // Mañana luminosa de La Palma.
  azul: { sun: ['#fff6e0', 3.2, [8, 15, 8]], sky: ['#c0ecff', '#8fae90', 1.6], fog: ['#cdeef6', 60, 150], deep: '#0a78d0', shallow: '#22d6ee', rock: ['#5c5450', '#80766c', '#38322f'], bed: ['#b4e4da', '#eaf4dc'], moss: '#5f9a3c' },
  // Tarde dorada en Lanzarote.
  charcones: { sun: ['#ffdcb0', 3, [-13, 10, 7]], sky: ['#ffe6cc', '#a08a80', 1.5], fog: ['#ffd2a4', 60, 160], deep: '#0a8f74', shallow: '#4fe0b4', rock: ['#94705c', '#bd9a80', '#5f463c'], bed: ['#e6dcae', '#fbf3d4'], moss: '#cfa863' },
};

/** Altura de la roca. El agua (y el mar) está siempre a WATER. */
function relief(id, pl) {
  const step = id === 'charcones';
  return (x, z) => {
    const d = inner(pl, x, z);
    let y = 0.04 + fbm(x * 0.7, z * 0.7) * 0.16; // fondo
    if (d < 0.7) {
      const out = Math.max(0, -d);
      const back = smooth(1, -4, z);
      const lump = fbm(x * 0.55 + 3, z * 0.55);
      let r = 1.0 + smooth(0, 1.6, out) * (0.25 + back * 0.55) + (lump - 0.45) * (0.5 + back * 0.9) * smooth(0, 1.2, out);
      if (z > 1) r = Math.min(r, 1.12 + (lump - 0.5) * 0.25 + out * 0.02); // delante, repisa baja
      if (step) r = Math.round(r * 4 + noise(x * 0.4, z * 1.2) * 0.6) / 4 + (lump - 0.5) * 0.1;
      const land = LAND[id](x, z, out, lump);
      r = r * (1 - land.k) + land.y * land.k;
      y += (r - y) * smooth(0.45, -0.2, d);
    }
    for (const q of pl.rocks) {
      const e = Math.hypot(x - q.x, z - q.z) - q.r * (0.92 + noise(x * 1.7, z * 1.7) * 0.2);
      if (e < 0.35) y = Math.max(y, (0.95 + fbm(x * 1.4, z * 1.4) * 0.5) * smooth(0.35, -0.45, e));
    }
    return y;
  };
}
// Lo de alrededor: k = cuánto manda, y = altura (por debajo de WATER, es mar).
const LAND = {
  caleton(x, z, out, n) {
    const sea = Math.max(smooth(-17, -20, x), smooth(18, 22, x) * smooth(-15, -11, z)) * smooth(-17.5, -15.5, z);
    if (sea > 0) return { k: sea * smooth(0.8, 2.4, out), y: -1 + n * 2.1 };
    const hill = smooth(-22, -44, z);
    return { k: smooth(-8.8, -10, z), y: 1.9 + hill * 26 + (n - 0.5) * hill * 9 };
  },
  azul(x, z, out, n) {
    const sea = smooth(16.5, 19.5, x) * smooth(-19, -15, z);
    if (sea > 0) return { k: sea * smooth(0.8, 2.4, out), y: -1 + n * 2 };
    const t = Math.max(0, -z - 11.5) / 3.4;
    const f = Math.floor(t);
    return { k: smooth(-9, -10.2, z), y: 1.9 + (f + smooth(0, 0.14, t - f)) * 1.9 }; // bancales
  },
  charcones(x, z, out, n) {
    const land = smooth(5, 9, x + noise(x * 0.2, z * 0.2) * 4 + z * 0.15) * smooth(-34, -26, z);
    const shelf = smooth(-9.8, -12.4, z + n * 2.4);
    return { k: Math.max(shelf, smooth(-17, -20, x)) * smooth(0.6, 2, out), y: -1.1 + n * 1.2 + land * 3.4 };
  },
};

const NOISE = `
  float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }
  float web(vec2 p, float t){
    float a = vn(p + vec2(t * 0.35, t * 0.2)) + 0.5 * vn(p * 2.1 - vec2(t * 0.3, -t * 0.25));
    float b = vn(p * 1.3 + vec2(-t * 0.28, t * 0.33) + 9.0) + 0.5 * vn(p * 2.4 + vec2(t * 0.2, t * 0.3) + 4.0);
    return pow(1.0 - min(1.0, abs(a - b) * 2.6), 5.0);
  }`;

export class Stage {
  constructor(game, u) {
    const pl = (this.pl = game.place);
    const th = (this.th = THEMES[pl.id]);
    this.u = u;
    this.group = new THREE.Group();
    this.h = relief(pl.id, pl);
    this.solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
    this.ground(th);
    this.water(th);
    this.holes(th);
    this.life(th);
    this.swell(th);
    this[pl.id](th);
  }

  mesh(part, at = [0, 0, 0], { r = 0, s = 1, shadow = true, mat = this.solid } = {}) {
    const o = new THREE.Mesh(part.isBufferGeometry ? part : geo(part), mat);
    o.position.set(...at);
    o.rotation.y = r;
    Array.isArray(s) ? o.scale.set(...s) : o.scale.setScalar(s);
    o.castShadow = o.receiveShadow = shadow;
    this.group.add(o);
    return o;
  }

  /** Muchas copias de una pieza: list = [x, y, z, giro, escala, color?]. */
  many(part, list, shadow = true) {
    const o = new THREE.InstancedMesh(part.isBufferGeometry ? part : geo(part), this.solid, list.length);
    const d = new THREE.Object3D();
    list.forEach(([x, y, z, r = 0, s = 1, c], i) => {
      d.position.set(x, y, z);
      d.rotation.y = r;
      d.scale.setScalar(s);
      d.updateMatrix();
      o.setMatrixAt(i, d.matrix);
      if (c) o.setColorAt(i, C.set(c));
    });
    o.castShadow = o.receiveShadow = shadow;
    o.frustumCulled = false;
    this.group.add(o);
    return o;
  }

  // ------------------------------------------------------------- roca y fondo
  ground(th) {
    // Más puntos cerca del charco que en lo de alrededor.
    const axis = (a, b, m0, m1, fine, coarse) => {
      const out = [];
      for (let v = a; v < b; v += v > m0 && v < m1 ? fine : coarse) out.push(v);
      return [...out, b];
    };
    const xs = axis(X0, X1, -17, 17, 0.21, 0.7);
    const zs = axis(Z0, Z1, -11, 11, 0.21, 0.6);
    const pos = [];
    const col = [];
    const idx = [];
    const { pl } = this;
    zs.forEach((z, j) =>
      xs.forEach((x, i) => {
        const y = this.h(x, z);
        pos.push(x, y, z);
        const n = fbm(x * 0.9 + 11, z * 0.9);
        {
          mix(th.rock[0], th.rock[1], (n - 0.25) * 1.9);
          if (n < 0.36) C.lerp(C2.set(th.rock[2]), 0.6);
          if (y < 1) C.lerp(C2.set(th.rock[2]), smooth(1, 0.6, y) * 0.55); // mojada
          if (pl.id !== 'charcones' && z < -13 && y > 1.7) C.lerp(C2.set(pl.id === 'azul' ? '#5fa046' : z < -22 ? '#4f8a40' : '#a89a88'), 0.85).multiplyScalar(0.8 + n * 0.45);
        }
        col.push(C.r, C.g, C.b);
        if (i < xs.length - 1 && j < zs.length - 1) {
          const k = j * xs.length + i;
          idx.push(k, k + xs.length, k + 1, k + 1, k + xs.length, k + xs.length + 1);
        }
      }),
    );
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: true });
    mat.onBeforeCompile = (s) => {
      s.uniforms.uTime = this.u.uTime;
      s.uniforms.uSunC = { value: new THREE.Color(th.sun[0]) };
      ['uBedA', 'uBedB', 'uMoss'].forEach((k, i) => (s.uniforms[k] = { value: new THREE.Color([...th.bed, th.moss][i]) }));
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vAt; uniform float uTime; uniform vec3 uSunC, uBedA, uBedB, uMoss;\n${NOISE}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float g1 = vn(vAt.xz * 2.6 + vAt.y * 2.0), g2 = vn(vAt.xz * 9.0 - vAt.y * 5.0), g3 = vn(vAt.xz * 0.8 + 30.0);
          diffuseColor.rgb *= 0.62 + g1 * 0.42 + g2 * 0.34;
          diffuseColor.rgb = mix(diffuseColor.rgb, uMoss * (0.6 + g2 * 0.5), smoothstep(0.62, 0.72, g3 * 0.6 + g2 * 0.22 + g1 * 0.2) * 0.5 * step(0.9, vAt.y));
          vec3 bed = mix(uBedA, uBedB, g1) * (0.86 + g2 * 0.22);
          diffuseColor.rgb = mix(bed, diffuseColor.rgb, smoothstep(0.3, 0.52, vAt.y + (g2 - 0.5) * 0.1));`)
        .replace('#include <opaque_fragment>', `float wet = smoothstep(${WATER.toFixed(2)}, ${(WATER - 0.12).toFixed(2)}, vAt.y);
          outgoingLight += diffuseColor.rgb * uSunC * web(vAt.xz * 1.15, uTime) * wet * 0.85;
          #include <opaque_fragment>`);
    };
    const o = new THREE.Mesh(g, mat);
    o.receiveShadow = true;
    o.castShadow = true;
    this.group.add(o);
  }

  // --------------------------------------------------------------------- agua
  water(th) {
    // Profundidad en una textura: da el color y la espuma de las orillas.
    const [w, h] = [352, 244];
    const data = new Uint8Array(w * h * 4);
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const [x, z] = [X0 + ((i + 0.5) / w) * (X1 - X0), Z0 + ((j + 0.5) / h) * (Z1 - Z0)];
        // Dentro del charco cuenta lo lejos que está la orilla: línea limpia y centro más hondo.
        const d = room(this.pl, x, z);
        const deep = inner(this.pl, x, z) > -0.5 ? (d - 0.12) * 0.55 : WATER - this.h(x, z);
        data[(j * w + i) * 4] = Math.max(0, Math.min(1, deep / 1.6 + 0.2)) * 255;
        data[(j * w + i) * 4 + 3] = 255;
      }
    }
    const map = (this.map = new THREE.DataTexture(data, w, h));
    map.magFilter = map.minFilter = THREE.LinearFilter;
    map.needsUpdate = true;
    this.rings = Array.from({ length: 12 }, () => new THREE.Vector4(0, 0, 0, 0)); // x, z, radio, fuerza
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: this.u.uTime,
        map: { value: map },
        uDeep: { value: new THREE.Color(th.deep) },
        uShallow: { value: new THREE.Color(th.shallow) },
        uSky: { value: new THREE.Color(th.sky[0]) },
        uSunC: { value: new THREE.Color(th.sun[0]) },
        uSun: { value: new THREE.Vector3(...th.sun[2]).normalize() },
        uFog: { value: new THREE.Color(th.fog[0]) },
        uRings: { value: this.rings },
      },
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `varying vec3 vW; uniform sampler2D map; uniform float uTime; uniform vec3 uDeep, uShallow, uSky, uSunC, uSun, uFog; uniform vec4 uRings[12];
        ${NOISE}
        float hgt(vec2 p){ return vn(p * 1.1 + uTime * 0.35) + 0.5 * vn(p * 2.6 - uTime * 0.5); }
        void main(){
          vec2 p = vW.xz;
          vec2 uv = (p - vec2(${X0.toFixed(1)}, ${Z0.toFixed(1)})) / vec2(${(X1 - X0).toFixed(1)}, ${(Z1 - Z0).toFixed(1)});
          float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
          float d = mix(1.6, (texture2D(map, uv).r - 0.2) * 1.6, inside);
          float ring = 0.0; float foamR = 0.0;
          for (int i = 0; i < 12; i++) {
            vec4 r = uRings[i];
            if (r.w <= 0.0) continue;
            float q = distance(p, r.xy);
            ring += sin((q - uTime * 1.6) * 9.0) * r.w * smoothstep(r.z + 1.1, r.z * 0.6, q);
            foamR = max(foamR, r.w * smoothstep(0.16, 0.0, abs(q - r.z - 0.1 * sin(uTime * 4.0 + r.x))) );
          }
          float e = 0.14; float h0 = hgt(p);
          vec3 N = normalize(vec3(h0 - hgt(p + vec2(e, 0.0)) + ring * 0.05, 0.62, h0 - hgt(p + vec2(0.0, e)) + ring * 0.05));
          vec3 V = normalize(cameraPosition - vW);
          float fr = 0.04 + 0.96 * pow(1.0 - max(dot(N, V), 0.0), 4.0);
          float deep = smoothstep(0.1, 1.5, d);
          vec3 c = mix(uShallow, uDeep, deep);
          float a = mix(0.42, 0.88, deep);
          c = mix(c, uSky * 1.15, fr * 0.55);
          a = mix(a, 1.0, fr * 0.5);
          float sp = pow(max(dot(reflect(-uSun, N), V), 0.0), 90.0);
          c += uSunC * sp * 2.2; a += sp;
          float n = vn(p * 3.2 + uTime * 0.6);
          float shore = smoothstep(0.13, 0.02, d + (n - 0.5) * 0.1 + 0.025 * sin(uTime * 1.7 + p.x));
          float far = smoothstep(20.0, 26.0, length(p * vec2(1.0, 1.7))) * smoothstep(0.1, 0.6, d) * smoothstep(0.62, 0.74, (vn(p * vec2(0.3, 1.3) + vec2(0.0, uTime * 0.5)) * 0.75 + vn(p * 3.4) * 0.25));
          float foam = clamp(shore * 0.85 + foamR * 0.85 + far * 0.8, 0.0, 1.0);
          c = mix(c, vec3(1.25), foam); a = max(a, foam);
          c = mix(c, uFog, smoothstep(60.0, 150.0, distance(cameraPosition, vW)));
          gl_FragColor = vec4(c, clamp(a, 0.0, 1.0));
        }`,
    });
    const o = new THREE.Mesh(new THREE.PlaneGeometry(420, 320).rotateX(-HALF), mat);
    o.position.set(0, WATER, -90);
    o.renderOrder = 1;
    this.group.add(o);
  }

  // ----------------------------------------------------------------- agujeros
  holes(th) {
    const p = new Part();
    this.mouths = holesOf(this.pl);
    for (const h of this.mouths) {
      const k = h.big ? 1.75 : 1;
      const a = Math.atan2(h.dx, h.dz);
      // Boca negra y corona de piedras claras: se ve de lejos dónde salen.
      const at = (s, y, f) => [h.x + h.dz * s + h.dx * f, y, h.z - h.dx * s + h.dz * f];
      p.ball(at(0, 0.55 * k, -0.08), [0.62 * k, 0.6 * k, 0.4], '#08060c', [0, a, 0], 18);
      for (let i = 0; i < 9; i++) {
        const q = -0.35 + (i / 8) * (Math.PI + 0.7);
        const s = (0.2 + noise(i * 3.1, h.i * 5) * 0.13) * k;
        p.add(new THREE.DodecahedronGeometry(s, 0), mix(th.rock[1], '#ffffff', 0.12 + noise(i, h.i) * 0.2).getStyle(), { p: at(Math.cos(q) * 0.7 * k, 0.52 * k + Math.sin(q) * 0.62 * k, 0.1), r: [i, i * 2, a] });
      }
    }
    this.mesh(p);
  }

  /** Erizos, estrellas, algas, pececillos y cangrejos. */
  life(th) {
    const { pl } = this;
    const spot = (r) => {
      for (let i = 0; i < 60; i++) {
        const [x, z] = [(Math.random() * 2 - 1) * pl.rx, (Math.random() * 2 - 1) * pl.rz];
        const d = room(pl, x, z);
        if (d > r && d < r + 0.8 && this.mouths.every((h) => Math.hypot(h.x - x, h.z - z) > 1.7)) return [x, this.h(x, z), z];
      }
      return [0, -5, 0];
    };
    const urchin = new Part();
    urchin.ball([0, 0.1, 0], 0.13, '#2a1238', [0, 0, 0], 10);
    for (let i = 0; i < 46; i++) {
      const y = 1 - (i / 45) * 1.1;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      urchin.tuft([0, 0.1, 0], [Math.cos(i * 2.4) * r, y, Math.sin(i * 2.4) * r], 0.36, 0.022, i % 3 ? '#4a2060' : '#7a3a90');
    }
    this.many(urchin, Array.from({ length: 16 }, () => [...spot(0.25), Math.random() * 6, 0.8 + Math.random() * 0.6]));
    const star = new Part();
    for (let i = 0; i < 5; i++) star.limb([0, 0.05, 0], [Math.cos(i * 1.257) * 0.3, 0.03, Math.sin(i * 1.257) * 0.3], 0.1, 0.03, '#ffffff', 7);
    this.many(star, Array.from({ length: 7 }, (_, i) => [...spot(0.6), Math.random() * 6, 1, i % 2 ? '#ff7a4a' : '#ff4f6a']), false);
    const weed = new Part();
    for (let i = 0; i < 9; i++) weed.tuft([Math.cos(i * 2.4) * 0.12, 0, Math.sin(i * 2.4) * 0.12], [Math.cos(i * 2.4) * 0.4, 1, Math.sin(i * 2.4) * 0.4], 0.45, 0.06, '#ffffff');
    this.many(weed, Array.from({ length: 34 }, (_, i) => [...spot(0.05), Math.random() * 6, 0.7 + Math.random() * 0.6, ['#3f8f4a', '#8fae3a', '#b0503a'][i % 3]]), false);
    // Pececillos en banco.
    const fish = new Part();
    fish.ball([0, 0, 0], [0.05, 0.08, 0.17], '#ffffff', [0, 0, 0], 8);
    fish.tuft([0, 0, -0.14], [0, 0, -1], 0.13, 0.07, '#ffffff');
    this.fish = new THREE.InstancedMesh(geo(fish), this.solid, 26);
    this.school = Array.from({ length: 26 }, (_, i) => ({ r: 0.62 + Math.random() * 0.2, ph: (i < 13 ? 0 : 3) + Math.random() * 0.7, sp: i < 13 ? 0.16 : -0.13, y: 0.18 + Math.random() * 0.22 }));
    this.school.forEach((_, i) => this.fish.setColorAt(i, C.set(['#ffe14a', '#4fd8ff', '#ff8a4a'][i % 3])));
    this.fish.frustumCulled = false;
    this.group.add(this.fish);
    // Cangrejos por la orilla de delante y del fondo.
    const crabs = geo(new Part().add(crab(), '#e8432a'));
    this.crabs = Array.from({ length: 6 }, (_, i) => ({ o: this.mesh(crabs, [0, 0, 0], { s: 0.42 }), side: i % 2 ? 1 : -1, x: (i - 2.5) * 4.1 + Math.random(), ph: Math.random() * 9 }));
    // Rocas sueltas en la orilla.
    const stone = new THREE.DodecahedronGeometry(0.5, 0);
    const list = [];
    for (let i = 0; i < 170; i++) {
      const a = Math.random() * TAU;
      const out = 0.25 + Math.random() ** 1.6 * 6;
      const k = 1 + out / pl.rx;
      const [x, z] = [Math.cos(a) * pl.rx * k, Math.sin(a) * (pl.rz + out)];
      if (inner(pl, x, z) > -0.35 || (z > 0 && z > frontZ(pl, x) + 0.2) || this.mouths.some((h) => Math.hypot(h.x - x, h.z - z) < 1.8)) continue;
      list.push([x, this.h(x, z) + 0.02, z, Math.random() * 6, 0.35 + Math.random() * (z < 0 ? 1.2 : 0.4), mix(th.rock[0], th.rock[1], Math.random() * 1.2).getStyle()]);
    }
    this.many(new Part().add(stone, '#ffffff'), list);
  }

  // ---------------------------------------------------------------------- ola
  swell(th) {
    const pl = this.pl;
    const wide = pl.wave[0] ? pl.rz * 2 + 1.2 : pl.rx * 2 + 2;
    const prof = [[-1.9, 0], [-1.1, 0.35], [-0.4, 1.05], [0.1, 1.5], [0.6, 1.62], [0.95, 1.4], [0.85, 1.12], [0.45, 0.85], [0.42, 0.4], [0.7, 0]];
    const cuts = 40;
    const pos = [];
    const col = [];
    const idx = [];
    for (let j = 0; j <= cuts; j++) {
      const v = j / cuts - 0.5;
      const k = 0.55 + 0.45 * Math.cos(v * Math.PI * 0.95) + noise(j * 0.5, 3) * 0.2;
      prof.forEach(([x, y], i) => {
        pos.push(x + noise(j * 0.7, i) * 0.3, y * k, v * wide);
        const c = i >= 3 && i <= 7 ? C.set('#ffffff') : mix(th.shallow, i < 3 ? '#ffffff' : th.deep, i < 3 ? i * 0.2 : 0.4);
        col.push(c.r, c.g, c.b);
        if (i < prof.length - 1 && j < cuts) {
          const q = j * prof.length + i;
          idx.push(q, q + 1, q + prof.length, q + 1, q + prof.length + 1, q + prof.length);
        }
      });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    this.wave = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, transparent: true, opacity: 0.92, side: THREE.DoubleSide }));
    this.wave.rotation.y = Math.atan2(-pl.wave[1], pl.wave[0]);
    this.wave.renderOrder = 2;
    this.wave.visible = false;
    this.group.add(this.wave);
  }

  // ---------------------------------------------------------------- los sitios
  caleton() {
    const y = 1.85;
    const town = [['#fff4e0', '#8a5230', 2], ['#ffcf8a', '#2f7f56', 2], ['#ffffff', '#3a6ea8', 1], ['#f2a08a', '#7a3a26', 2], ['#fff0c8', '#2f7f86', 3], ['#cfe4ee', '#6b3f22', 2], ['#ffd8c0', '#a8482f', 1], ['#ffffff', '#2f7f56', 2]];
    town.forEach(([w, t, f], i) => this.mesh(house(w, t, f), [-6.5 + i * 3.55 + (i > 3 ? 1 : 0), y, -14.3 - (i % 2) * 0.8], { s: 1.05 }));
    town.forEach(([w, t, f], i) => this.mesh(house(t === '#8a5230' ? '#ffe0a0' : w, t, 3 - (f % 3)), [-9 + i * 3.8, y + 1.6, -19 - (i % 3)], { s: 1.05 }));
    // Castillo de San Miguel.
    const p = new Part();
    const stone = (v) => (noise(v.x * 2.4 + 5, v.y * 3.4) > 0.55 ? '#8f7a68' : '#6f5f55');
    p.add(new THREE.BoxGeometry(5.4, 3.2, 4, 16, 10, 12), stone, { p: [0, 1.6, 0] });
    for (let i = 0; i < 7; i++) p.add(box(0.5, 0.6, 0.4), '#a08c78', { p: [-2.45 + i * 0.82, 3.5, 1.85] });
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) p.add(box(0.4, 0.6, 0.5), '#a08c78', { p: [s * 2.5, 3.5, 1 - i * 0.9] });
    p.add(box(1.1, 1.7, 0.2), '#2f1d14', { p: [0, 0.85, 2] });
    p.add(box(0.9, 0.7, 0.12), '#f6e6c8', { p: [0, 2.35, 2.05] });
    p.limb([1.9, 3.2, 0], [1.9, 6, 0], 0.06, 0.05, '#efe6d8', 8);
    ['#ffffff', '#0768a9', '#ffcc00'].forEach((c, i) => p.add(box(0.5, 0.9, 0.05), c, { p: [2.2 + i * 0.5, 5.5, 0] }));
    this.mesh(p, [-12.4, y - 0.1, -13.4], { r: 0.25 });
    // Torre de la iglesia.
    const c = new Part();
    c.add(box(2.1, 8, 2.1), '#fff8ea', { p: [0, 4, 0] });
    for (const q of [2.6, 5.2, 8]) c.add(box(2.35, 0.25, 2.35), '#6b5a50', { p: [0, q, 0] });
    for (const s of [-0.5, 0.5]) c.add(box(0.5, 1.2, 0.1), '#3a2a28', { p: [s, 6.6, 1.06] });
    c.add(new THREE.ConeGeometry(1.6, 1.7, 4), '#b5563a', { p: [0, 9, 0], r: [0, Math.PI / 4, 0] });
    this.mesh(c, [4.5, y + 1, -17.4]);
    const tree = palm();
    for (const [x, z, s] of [[-8.6, -11.2, 0.85], [9.4, -11.3, 0.95], [19, -12, 1.1], [1.6, -11.4, 0.75]]) this.mesh(tree, [x, y - 0.2, z], { s, r: x });
    // Barandilla del paseo y el Roque de Garachico.
    const b = new Part();
    for (let x = -8; x <= 24; x += 1.3) b.limb([x, 0, 0], [x, 0.75, 0], 0.045, 0.045, '#ffffff', 6);
    for (const q of [0.4, 0.75]) b.limb([-8, q, 0], [24, q, 0], 0.035, 0.035, '#ffffff', 6);
    this.mesh(b, [0, y - 0.05, -10.6]);
    this.mesh(new Part().add(new THREE.ConeGeometry(4.2, 5, 9, 4), (v) => (v.y > 2.6 ? '#6f8f46' : '#4a444a'), { p: [0, 1.6, 0], s: [1.2, 1, 0.8] }), [-27, 0, -13]);
  }

  azul() {
    // Piscina natural con su muro, escalera, sombrillas y plataneras en bancales.
    const g = banana();
    const list = [];
    for (let r = 1; r < 6; r++) for (let x = -34; x < 30; x += 2) list.push([x + (r % 2) + Math.random() * 0.6, 1.85 + r * 1.9, -13 - r * 3.4 + Math.random() * 0.8, Math.random() * 6, 0.95 + Math.random() * 0.3]);
    this.many(g, list.filter(([x, , z]) => this.h(x, z) > 2));
    const wall = new Part();
    for (let r = 0; r < 6; r++) for (let x = -34; x < 32; x += 1.05) wall.add(new THREE.DodecahedronGeometry(0.62, 0), noise(x, r) > 0.5 ? '#7a6f68' : '#5a504c', { p: [x, 2.4 + r * 1.9 + noise(x, r * 3) * 0.3, -11.7 - r * 3.4], r: [x, r, x * 2], s: [1, 1.2, 0.6] });
    this.mesh(wall);
    const col = [['#ff5a6e', '#ffffff'], ['#ffd23f', '#ffffff'], ['#2fb5c9', '#ffffff'], ['#ff8a3d', '#fff0c8']];
    col.forEach(([a, b], i) => this.mesh(umbrella(a, b), [[-11.5, -5.4, 4.6, 10.4][i], this.h([-11.5, -5.4, 4.6, 10.4][i], -9) - 0.12, -9.1 - (i % 2) * 0.5], { s: 1.05, r: i }));
    this.mesh(house('#ffffff', '#3a6ea8', 1), [-17, 3.6, -16.4], { s: 1.15, r: 0.2 });
    this.mesh(house('#ffd98a', '#2f7f56', 2), [13.4, 3.6, -16.6], { s: 1.05, r: -0.15 });
    const tree = palm();
    this.mesh(tree, [-14.6, 1.8, -10.6], { s: 0.9 });
    this.mesh(tree, [15.4, 1.7, -10.4], { s: 0.8, r: 2 });
    // Escalera de piscina.
    const l = new Part();
    for (const s of [-0.38, 0.38]) {
      l.limb([s, -0.6, 0.35], [s, 1.35, 0.3], 0.05, 0.05, '#f2f6fa', 8);
      l.limb([s, 1.35, 0.3], [s, 1.35, -0.6], 0.05, 0.05, '#f2f6fa', 8);
      l.limb([s, 1.35, -0.6], [s, 0.5, -0.65], 0.05, 0.05, '#f2f6fa', 8);
    }
    for (let i = 0; i < 3; i++) l.limb([-0.38, -0.2 + i * 0.4, 0.33], [0.38, -0.2 + i * 0.4, 0.33], 0.045, 0.045, '#f2f6fa', 8);
    this.mesh(l, [-1.7, 0.6, -6.3], { s: 1.2 });
  }

  charcones() {
    // El hotel que nunca se abrió, volcanes al fondo y salinas de espuma.
    const p = new Part();
    for (let f = 0; f < 4; f++) {
      p.add(box(11, 0.28, 4), '#b8a594', { p: [0, 1.7 + f * 1.7, 0] });
      for (let i = 0; i < 8; i++) for (const z of [-1.7, 1.7]) p.add(box(0.26, 1.6, 0.26), '#a08e80', { p: [-5.2 + i * 1.485, 0.85 + f * 1.7, z] });
      for (let i = 0; i < 7; i++) if (noise(i * 3, f * 7) > 0.42) p.add(box(1.3, 1.42, 0.1), noise(i, f) > 0.5 ? '#cdbba8' : '#8a786c', { p: [-4.45 + i * 1.485, 0.85 + f * 1.7, -0.6] });
    }
    p.add(box(1.8, 1.7, 1.8), '#a08e80', { p: [3.4, 7.7, 0] });
    this.mesh(p, [13.5, 1.6, -17], { r: -0.25 });
    const cone = (r, h, c) => new Part().add(new THREE.CylinderGeometry(r * 0.25, r, h, 26, 5), (v) => mix(c, '#5a2f2a', noise(v.x * 0.4, v.y * 0.6 + v.z * 0.3)).getStyle(), { p: [0, h / 2, 0] });
    this.mesh(cone(9, 6.5, '#b0563a'), [36, 0.5, -34], { shadow: false });
    this.mesh(cone(13, 8, '#8f4a38'), [-34, -1.5, -58], { shadow: false });
    // Farallones y escalones de roca en el mar.
    for (const [x, z, s] of [[-18, -15.5, 1.5], [-10.5, -19, 1.1], [3, -20.5, 1.4], [-24, -24, 2]]) this.mesh(new Part().add(cyl(1.5, 2.1, 0.9, 9), '#7f5f50', { p: [0, 0.2, 0] }).add(cyl(1, 1.5, 0.7, 8), '#a5836c', { p: [0.2, 0.9, 0] }), [x, 0.3, z], { s, r: x });
  }

  // -------------------------------------------------------------- cada cuadro
  update(t, game, front) {
    const { pl } = this;
    const d = (this.dummy ||= new THREE.Object3D());
    this.school.forEach((q, i) => {
      const a = q.ph * 1 + t * q.sp;
      const [x, z] = [Math.cos(a) * pl.rx * q.r, Math.sin(a) * pl.rz * q.r];
      d.position.set(x, q.y, z);
      d.rotation.set(0, Math.atan2(-Math.sin(a) * pl.rx * q.sp, Math.cos(a) * pl.rz * q.sp) + Math.sin(t * 9 + i) * 0.25, 0);
      d.updateMatrix();
      this.fish.setMatrixAt(i, d.matrix);
    });
    this.fish.instanceMatrix.needsUpdate = true;
    for (const q of this.crabs) {
      q.o.visible = !front || q.side < 0; // que no tapen a quien posa
      const x = q.x + Math.sin(t * 0.5 + q.ph) * 1.1;
      let z = frontZ(pl, x) + 0.32;
      if (q.side < 0) for (z = -pl.rz * 1.25; inner(pl, x, z) < -0.4; ) z += 0.1;
      q.o.position.set(x, this.h(x, z) + 0.02 + Math.abs(Math.sin(t * 9 + q.ph)) * 0.03, z);
      q.o.rotation.y = q.side < 0 ? 0 : 0.2 * Math.sin(t + q.ph);
    }
    const w = game.wave;
    this.wave.visible = !!w && w.t > -0.35;
    if (this.wave.visible) {
      const s = game.crest();
      this.wave.position.set(pl.wave[0] * s, WATER - 0.12, pl.wave[1] * s);
      const k = smooth(-0.35, 0.25, w.t) * smooth(1.95, 1.4, w.t);
      this.wave.scale.set(1.15, 0.2 + k * 1.05, 1);
    }
  }

  dispose() {
    this.map.dispose();
    this.group.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose();
      if (o.isInstancedMesh) o.dispose();
    });
    this.group.removeFromParent();
  }
}

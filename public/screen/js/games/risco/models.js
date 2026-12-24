// Las cabras del risco: cuatro razas canarias con sus cuernos y su pelo, el
// color que elija cada uno y un accesorio.
import * as THREE from '/vendor/three.module.js';
import { INK, Part, blob, joint } from '../cabras/models.js';

const TAU = Math.PI * 2;
const HALF = Math.PI / 2;
const cyl = (a, b, h, n = 14) => new THREE.CylinderGeometry(a, b, h, n);
const torus = (r, t, n = 22) => new THREE.TorusGeometry(r, t, 8, n);
const lerp = (a, b, t) => a + (b - a) * t;

// horn: arco (hacia atrás) o prisca (retorcido y abierto). hair: largo del pelo.
const BREED = {
  majorera: { size: 1.06, hair: 0.45, horn: 'arco', hornLen: 1.15, ear: 1.2, patch: 1 },
  norte: { size: 1, hair: 1.9, horn: 'prisca', hornLen: 1, ear: 1, patch: 0 },
  sur: { size: 0.98, hair: 0.5, horn: 'arco', hornLen: 0.85, ear: 1.1, patch: 2 },
  palmera: { size: 0.93, hair: 1.2, horn: 'prisca', hornLen: 1.25, ear: 0.9, patch: 3 },
};

const HORN = {
  arco: (s, u, k) => [s * (0.075 + 0.26 * u ** 1.6), 0.15 + 0.66 * k * Math.sin(u * 2.1), -0.05 - 0.46 * k * (1 - Math.cos(u * 2.1))],
  prisca: (s, u, k) => [s * (0.075 + 0.5 * k * u + 0.07 * Math.sin(u * 8) * u), 0.15 + 0.62 * k * u, -0.05 - 0.22 * k * u + 0.09 * Math.cos(u * 8) * u],
};

export const mats = () => ({
  fur: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }),
  soul: new THREE.MeshStandardMaterial({ color: '#dff2ff', emissive: '#8fd0ff', emissiveIntensity: 0.7, transparent: true, opacity: 0.6, depthWrite: false }),
});

export function buildClimber({ breed, coat, gear, color }, M) {
  const B = BREED[breed];
  const { fur, dark, belly, horn } = coat;
  const root = new THREE.Group();
  const spin = joint(root, 0, 1.36, 0);
  const goat = joint(spin, 0, 0, 0);
  spin.scale.setScalar(B.size);
  const put = (part, parent) => {
    const m = new THREE.Mesh(part.finish(null, [0, 0, 0], null).geometry, M.fur);
    m.castShadow = true;
    m.add(new THREE.Mesh(m.geometry, INK));
    parent.add(m);
    return m;
  };
  // Manchas: cada raza lleva las suyas.
  const skin = (v) => {
    const n = Math.sin(v.z * 5.1 + 1) * Math.sin(v.y * 6.3 + v.x * 3 + 2) + Math.sin(v.z * 9 + v.x * 7) * 0.3;
    if (B.patch === 1 && n > 0.32) return belly;
    if (B.patch === 1 && n < -0.5) return dark;
    if (B.patch === 2 && v.z > 0.18) return dark;
    if (B.patch === 3 && v.z < -0.35 && v.y < 0.05) return belly;
    return fur;
  };

  const b = new Part();
  b.add(
    blob((v) => {
      const z = v.z;
      v.set(v.x * (0.33 + 0.05 * Math.cos(z * 2)), v.y * (v.y > 0 ? 0.36 : (0.42 + 0.07 * z) * (z < 0 ? 1 + 0.22 * z : 1)) + 0.03 * z, z * 0.92);
    }, 34, 26),
    (v) => (Math.abs(v.x) < 0.075 && v.y > 0.1 ? dark : v.y < -0.25 ? belly : skin(v)),
  );
  // Pelo del costado: largo en la del norte, casi nada en la majorera.
  for (let i = 0; i < 12; i++) {
    const z = -0.74 + i * 0.13;
    for (const s of [-1, 1]) {
      b.tuft([s * 0.27, -0.16, z], [s * 0.25, -1, -0.25], (0.2 + (i % 3) * 0.05) * B.hair + 0.06, 0.09, i % 2 ? fur : B.hair > 1 ? dark : belly);
      if (B.hair > 1) b.tuft([s * 0.33, 0.04, z + 0.05], [s * 0.35, -1, -0.2], 0.26 * B.hair, 0.09, i % 2 ? dark : fur);
    }
  }
  for (const s of [-1, 1]) {
    b.ball([s * 0.2, -0.06, -0.62], [0.17, 0.33, 0.27], skin);
    b.ball([s * 0.19, -0.08, 0.6], [0.14, 0.3, 0.2], skin);
  }
  b.limb([0, 0.08, 0.72], [0, 0.78, 1.12], 0.25, 0.155, B.patch === 2 ? dark : fur, 14);
  for (let i = 0; i < 6; i++) {
    const u = i / 5;
    b.tuft([0, lerp(0.3, 0.92, u), lerp(0.62, 0.98, u)], [0, 0.55, -1], 0.14 + 0.09 * B.hair, 0.075, dark);
    b.tuft([0, lerp(-0.02, 0.62, u), lerp(0.93, 1.2, u)], [0, -1, 0.35], 0.12 + 0.13 * B.hair, 0.08, belly);
  }
  // Pañuelo del color del jugador, bien grande: es lo que la distingue.
  b.add(torus(0.225, 0.075), color, { p: [0, 0.4, 0.9], r: [-1.05, 0, 0] });
  b.add(new THREE.ConeGeometry(0.24, 0.42, 4), color, { p: [0, 0.12, 1.1], r: [Math.PI - 0.25, 0, 0], s: [1, 1, 0.35] });
  // La bandera enrollada a la grupa, camino de la cima.
  const r = new Part();
  for (const [i, c] of ['#ffffff', '#0f6fc0', '#ffcc00'].entries()) r.limb([-0.36 + i * 0.24, 0.44, -0.42], [-0.12 + i * 0.24, 0.44, -0.42], 0.1, 0.1, c, 12);
  for (const s of [-1, 1]) r.limb([s * 0.36, 0.44, -0.42], [s * 0.5, 0.44, -0.42], 0.035, 0.035, '#8a5a30', 8);
  const roll = put(r, goat);
  b.add(torus(0.41, 0.03), '#4a2614', { p: [0, 0.02, -0.42], s: [1, 1.08, 1] });
  if (gear === 'cencerro') {
    b.add(torus(0.24, 0.045), '#7a4020', { p: [0, 0.24, 0.98], r: [-1.05, 0, 0] });
    b.add(cyl(0.13, 0.22, 0.36, 16), '#e8a92e', { p: [0, -0.16, 1.2] });
    b.add(torus(0.21, 0.035), '#b87818', { p: [0, -0.33, 1.2], r: [HALF, 0, 0] });
    b.ball([0, -0.38, 1.2], 0.07, '#6b4210', [0, 0, 0], 8);
  }
  if (gear === 'timple') {
    b.add(blob((v) => v.set(v.x * 0.1, v.y * 0.2 * (1 - 0.18 * Math.cos(v.z * 6)), v.z * 0.33)), '#c9803c', { p: [0.44, 0.12, -0.05], r: [0.25, 0, 0] });
    b.ball([0.54, 0.14, 0.02], [0.02, 0.07, 0.07], '#2a1408', [0, 0, 0], 12);
    b.limb([0.44, 0.2, 0.22], [0.44, 0.38, 0.82], 0.045, 0.035, '#6b3a18', 8);
    b.add(new THREE.BoxGeometry(0.07, 0.1, 0.16), '#3a1c0a', { p: [0.44, 0.4, 0.88], r: [-0.3, 0, 0] });
    b.add(torus(0.43, 0.025), '#ff5a5f', { p: [0, 0.02, 0.05], r: [0, 0.3, 0] });
  }
  put(b, goat);

  const head = joint(goat, 0, 0.88, 1.16);
  const h = new Part();
  h.add(
    blob((v) => {
      const u = (v.z + 1) / 2;
      const k = 1 - 0.48 * u ** 1.4;
      v.set(v.x * 0.195 * k, v.y * 0.225 * k + 0.03 * Math.sin(u * 3), v.z * 0.4 + 0.15);
    }, 24, 18),
    (v) => (v.z > 0.46 ? '#3a2430' : Math.abs(v.x) < 0.045 && v.y > 0 ? belly : v.y < -0.1 ? belly : B.patch === 2 || (Math.abs(v.x) > 0.1 && v.z > 0.12 && v.y > 0.02) ? dark : fur),
    { r: [0.34, 0, 0] },
  );
  for (const s of [-1, 1]) {
    h.ball([s * 0.045, -0.1, 0.565], [0.024, 0.02, 0.02], '#12080e', [0, 0, 0], 8);
    h.ball([s * 0.15, 0.1, 0.14], [0.08, 0.12, 0.12], '#ffe14a', [0, s * 0.35, 0], 16);
    h.add(new THREE.BoxGeometry(0.03, 0.046, 0.16), '#14090f', { p: [s * 0.224, 0.1, 0.165], r: [0, s * 0.35, 0] });
    h.ball([s * 0.15, 0.205, 0.13], [0.085, 0.035, 0.125], dark, [0.1, s * 0.35, -s * 0.25], 10);
    h.add(blob((v) => v.set(v.x * 0.25 * B.ear, v.y * 0.035 - Math.abs(v.x) * 0.02, v.z * 0.095 * (1 - 0.35 * v.x * s))), (v) => (v.z > -0.02 && Math.abs(v.x) > 0.24 ? '#ff9fae' : fur), { p: [s * (0.12 + 0.24 * B.ear), 0.04, -0.06], r: [0.5, -s * 0.15, -s * (0.42 + (B.ear - 1) * 0.8)] });
    const n = 12;
    const ring = new THREE.Color(horn).multiplyScalar(0.72).getStyle();
    for (let i = 0; i < n; i++) {
      const u = i / n;
      h.limb(HORN[B.horn](s, u, B.hornLen), HORN[B.horn](s, (i + 1.15) / n, B.hornLen), lerp(0.09, 0.022, u) * (i % 2 ? 1 : 1.2), lerp(0.09, 0.018, (i + 1) / n), i % 2 ? horn : ring, 8);
    }
  }
  h.tuft([0, 0.2, 0.02], [0, 0.6, 1], 0.14 + 0.1 * B.hair, 0.1, dark);
  if (gear === 'gnomo') {
    h.ball([0, 0.36, -0.06], [0.13, 0.13, 0.12], '#2f78f0', [0, 0, 0], 14);
    h.ball([0, 0.52, -0.05], 0.1, '#f3c39c', [0, 0, 0], 14);
    h.ball([0, 0.515, 0.055], 0.032, '#ff8a7a', [0, 0, 0], 8);
    h.add(new THREE.ConeGeometry(0.1, 0.2, 10), '#ffffff', { p: [0, 0.41, 0.045], r: [Math.PI, 0, 0], s: [1, 1, 0.6] });
    for (const s of [-1, 1]) {
      h.ball([s * 0.04, 0.55, 0.04], 0.015, '#1b1218', [0, 0, 0], 6);
      h.ball([s * 0.12, 0.37, 0.03], 0.045, '#f3c39c', [0, 0, 0], 8);
    }
    h.add(new THREE.ConeGeometry(0.135, 0.36, 16), '#e8303f', { p: [0, 0.76, -0.07], r: [-0.12, 0, 0] });
  } else if (gear === 'flores') {
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * TAU;
      const at = [Math.cos(a) * 0.19, 0.24 + Math.sin(a) * -0.03, Math.sin(a) * 0.17 - 0.02];
      for (let q = 0; q < 5; q++) h.ball([at[0] + Math.cos(q * 1.257) * 0.05, at[1] + 0.02, at[2] + Math.sin(q * 1.257) * 0.05], 0.036, ['#ff4d8d', '#ffb02e', '#ffffff', '#c056ff'][k % 4], [0, 0, 0], 7);
      h.ball([at[0], at[1] + 0.045, at[2]], 0.026, '#ffe14a', [0, 0, 0], 6);
    }
  } else if (gear === 'gafas') {
    for (const s of [-1, 1]) {
      h.ball([s * 0.195, 0.11, 0.17], [0.05, 0.14, 0.16], '#12101c', [0, s * 0.35, 0], 16);
      h.ball([s * 0.232, 0.16, 0.21], [0.02, 0.03, 0.05], '#8fd8ff', [0, s * 0.35, 0], 8);
      h.limb([s * 0.19, 0.18, 0.06], [s * 0.17, 0.16, -0.2], 0.02, 0.02, '#ff4d8d', 6);
    }
    h.limb([-0.18, 0.2, 0.26], [0.18, 0.2, 0.26], 0.025, 0.025, '#ff4d8d', 8);
  } else if (gear === 'casco') {
    h.add(new THREE.SphereGeometry(0.27, 22, 12, 0, TAU, 0, HALF), (v) => (Math.abs(v.x) < 0.05 ? '#ffffff' : '#ff5a1f'), { p: [0, 0.14, -0.02], r: [0.12, 0, 0], s: [1, 0.95, 1.12] });
    h.add(torus(0.275, 0.025), '#c93a0c', { p: [0, 0.15, -0.02], r: [HALF + 0.12, 0, 0], s: [1, 1.12, 1] });
    h.add(cyl(0.06, 0.07, 0.08), '#fff6c8', { p: [0, 0.26, 0.28], r: [HALF, 0, 0] });
  }
  put(h, head);

  const jaw = joint(head, 0, -0.1, 0.12);
  const j = new Part();
  j.ball([0, -0.075, 0.2], [0.085, 0.055, 0.23], belly, [0.34, 0, 0]);
  for (let i = 0; i < 7; i++) j.tuft([(i - 3) * 0.024, -0.13, 0.12 + (i % 3) * 0.05], [(i - 3) * 0.05, -1, 0.12], 0.4 + 0.05 * B.hair - Math.abs(i - 3) * 0.07, 0.055, i % 2 ? belly : dark);
  if (gear === 'hinojo') sprig(j, [0, -0.06, 0.4], 1);
  put(j, jaw);

  const tail = joint(goat, 0, 0.24, -0.86);
  put(new Part().tuft([0, 0, 0], [0, 1, -0.55], 0.4, 0.09, dark).tuft([0, 0.02, -0.03], [0, 0.7, -1], 0.3, 0.07, belly), tail);

  const legs = [];
  for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    const hip = joint(goat, sx * 0.2, -0.24, sz > 0 ? 0.6 : -0.64);
    put(new Part().limb([0, 0.1, 0], [0, -0.48, 0], sz > 0 ? 0.13 : 0.165, 0.07, B.patch === 2 && sz > 0 ? dark : fur), hip);
    const knee = joint(hip, 0, -0.48, 0);
    const p = new Part();
    p.ball([0, 0, 0.01], [0.085, 0.088, 0.088], dark, [0, 0, 0], 10);
    p.limb([0, 0, 0], [0, -0.5, 0], 0.066, 0.056, dark);
    for (const d of [-1, 1]) p.add(cyl(0.045, 0.062, 0.13, 7), '#1b1218', { p: [d * 0.037, -0.56, 0.025], s: [0.8, 1, 1.35] });
    put(p, knee);
    legs.push({ hip, knee, sx, sz });
  }

  // Alitas y aureola: solo cuando va de alma.
  const angel = joint(goat, 0, 0, 0);
  const w = new Part();
  w.add(torus(0.24, 0.035), '#ffe45c', { p: [0, 1.95, 1.05], r: [HALF, 0, 0] });
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) w.ball([s * (0.45 + i * 0.17), 0.45 + i * 0.14, -0.05 - i * 0.03], [0.17, 0.3 - i * 0.035, 0.05], '#ffffff', [0, 0, -s * 0.7], 10);
  put(w, angel);
  angel.visible = false;
  return { root, roll, spin, goat, head, jaw, tail, legs, angel };
}

function sprig(p, [x, y, z], k) {
  for (const [s, len, up] of [[1, 0.74, 0.28], [1, 0.56, 0.02], [-1, 0.42, 0.1]]) {
    const end = [x + s * len * k, y + up * k, z + 0.16 * k];
    p.limb([x - s * 0.05, y, z], end, 0.022, 0.014, '#58b83a', 6);
    for (let i = 1; i < 6; i++) {
      const u = i / 6;
      for (const d of [-1, 1]) p.tuft([lerp(x, end[0], u), lerp(y, end[1], u), lerp(z, end[2], u)], [s * 0.7, d * 0.8, 0.3 * d], 0.17, 0.014, i % 2 ? '#7ddc4a' : '#46a032');
    }
    for (let i = 0; i < 9; i++) {
      const a = (i / 8) * TAU;
      const r = i === 8 ? 0 : 0.095;
      p.ball([end[0] + s * 0.05, end[1] + 0.03 + Math.cos(a) * r, end[2] + Math.sin(a) * r], 0.036, '#ffe02e', [0, 0, 0], 6);
    }
  }
}

/** Mata de hinojo que da el súper brinco. */
export function fennel() {
  const p = new Part();
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4;
    const top = [Math.cos(a) * 0.22, 0.55 + (i % 3) * 0.12, Math.sin(a) * 0.22];
    p.limb([0, 0, 0], top, 0.03, 0.018, '#4fae35', 6);
    for (let k = 0; k < 6; k++) p.ball([top[0] + Math.cos(k * 1.05) * 0.09, top[1] + 0.03, top[2] + Math.sin(k * 1.05) * 0.09], 0.042, '#ffe02e', [0, 0, 0], 6);
    for (let k = 0; k < 5; k++) p.tuft([top[0] * 0.5, top[1] * (0.25 + k * 0.12), top[2] * 0.5], [Math.cos(k * 2 + i), 0.5, Math.sin(k * 2 + i)], 0.2, 0.016, k % 2 ? '#7ddc4a' : '#46a032');
  }
  return p.finish(null, [0, 0, 0], null).geometry;
}

export function dropModel(root) {
  root.traverse((o) => o.geometry?.dispose());
  root.removeFromParent();
}

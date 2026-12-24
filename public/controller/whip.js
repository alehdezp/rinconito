// Golpe de muñeca: mide lo más fuerte que se ha girado el móvil desde que se
// pulsó el botón. Lo usa el minigolf.
const SOFT = 130; // °/s
const HARD = 820;
export const swingPower = (peak) => Math.max(0.1, Math.min(1, ((peak - SOFT) / (HARD - SOFT)) ** 1.1 || 0));
const force = (s) => Math.max(s.rot, s.acc * 24);

export class Whip {
  constructor(motion) {
    this.motion = motion;
    this.t0 = 0;
  }

  start() {
    this.t0 = performance.now();
    this.fired = false;
    this.motion.startSwing();
  }

  peak() {
    let top = 0;
    let topT = 0;
    let first = 0;
    for (const s of this.motion.swing || []) {
      if (s.t < this.t0 + 40) continue; // el propio toque mueve un poco el móvil
      const v = force(s);
      if (v > SOFT + 40 && !first) first = s.t;
      if (v > top) {
        top = v;
        topT = s.t;
      }
    }
    return { top, topT, first };
  }

  /** Llamar en cada tick: devuelve la fuerza (0..1) una vez, al pasar el punto
   *  más fuerte. Así no hay que acertar con el momento de soltar. */
  poll() {
    if (this.fired) return null;
    const now = performance.now();
    const { top, topT, first } = this.peak();
    const last = this.motion.swing?.at(-1);
    const cur = last ? force(last) : 0;
    if (!first || !(cur < top * 0.6 || now - first > 170) || now - topT <= 15) return null;
    this.fired = true;
    return swingPower(top);
  }

  /** Al soltar el botón: fuerza, 'tap' (toque corto) o 'weak' (sin golpe). */
  release() {
    if (this.fired) return null;
    this.fired = true;
    const { top } = this.peak();
    if (top > SOFT + 40) return swingPower(top);
    return performance.now() - this.t0 < 350 ? 'tap' : 'weak';
  }
}

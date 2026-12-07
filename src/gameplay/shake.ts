// Camera shake (specs/35-graphics.md#camera-shake): blasts nearby, hard landings and crashes
// jolt the view. A "trauma" from 0 to 1 builds with each jolt and drains away; the view turns
// by its square, so small jolts barely show and big ones really rattle.

export const shakeRules = {
  /** The most the view turns at full trauma, degrees (roll gets 60% of it). */
  maxDegrees: 3,
  /** Trauma lost per second. */
  decay: 1.4,
  /** A vehicle blowing up or a shell: trauma at the blast, and how far it reaches, m. */
  big: 0.9,
  bigReach: 90,
  /** A rocket's or grenade's burst. */
  small: 0.55,
  smallReach: 40,
  /** Landing on foot: no shake under this fall speed, m/s, full at `landingFull`. */
  landingSoft: 8,
  landingFull: 20,
  landing: 0.8,
  /** A crash: no shake under this impact, m/s, full at `crashFull`. */
  crashSoft: 5,
  crashFull: 30,
  crash: 0.75,
  /** A T. rex's footfall: trauma right under it, how far it's felt (m), and the most its steps build to. */
  stomp: 0.6,
  stompReach: 50,
  stompMost: 0.75,
  /** How fast the view jitters, Hz. */
  rate: 17,
};

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export class Shake {
  trauma = 0;
  /** Less motion asked for (the browser's reduced-motion setting): no shake at all. */
  reduced = false;
  private time = 0;

  private add(amount: number, most = 1) {
    if (amount > 0) this.trauma = Math.max(this.trauma, Math.min(most, this.trauma + amount));
  }

  /**
   * A T. rex's footfall `distance` m away (specs/45-mesozoic-mountain.md#footfalls): a jolt within
   * its reach, harder the nearer; steps in quick succession build up, but only to `stompMost`.
   */
  footfall(distance: number) {
    const r = shakeRules;
    this.add(r.stomp * clamp01(1 - distance / r.stompReach) ** 1.2, r.stompMost);
  }

  /** A blast `distance` m away; `big` for a vehicle blowing up or a shell. */
  blast(distance: number, big: boolean) {
    const r = shakeRules;
    const reach = big ? r.bigReach : r.smallReach;
    this.add((big ? r.big : r.small) * clamp01(1 - distance / reach));
  }

  /** Landing on foot after falling at `speed` m/s. */
  landing(speed: number) {
    const r = shakeRules;
    this.add(r.landing * clamp01((speed - r.landingSoft) / (r.landingFull - r.landingSoft)));
  }

  /** The vehicle you're in hitting something at `impact` m/s. */
  crash(impact: number) {
    const r = shakeRules;
    this.add(r.crash * clamp01((impact - r.crashSoft) / (r.crashFull - r.crashSoft)));
  }

  /** Steps `dt` seconds: the view's turn now, degrees. */
  update(dt: number) {
    this.time += dt;
    const k = this.reduced ? 0 : this.trauma * this.trauma * shakeRules.maxDegrees;
    this.trauma = Math.max(0, this.trauma - shakeRules.decay * dt);
    if (k === 0) return { pitch: 0, yaw: 0, roll: 0 };
    // Three out-of-step wobbles, each a pair of sines, so the shake never looks like a loop.
    const w = 2 * Math.PI * shakeRules.rate * this.time;
    const wobble = (a: number, b: number) => (Math.sin(w * a + b) + Math.sin(w * a * 1.73 + b * 2.1)) / 2;
    return { pitch: k * wobble(1, 0.3), yaw: k * wobble(0.87, 1.9), roll: 0.6 * k * wobble(0.71, 4.2) };
  }
}

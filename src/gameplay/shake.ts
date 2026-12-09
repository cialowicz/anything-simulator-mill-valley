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
  /**
   * A T. rex's footfall (specs/45-mesozoic-mountain.md#footfalls): not trauma's jitter but a slow,
   * heavy jolt of its own, this many degrees right under it, felt this far (m), never building
   * past `stompMost` degrees; it swings at `stompRate` Hz and dies away over `stompFade` s.
   */
  stomp: 0.75,
  stompReach: 70,
  stompMost: 1.5,
  stompRate: 4,
  stompFade: 0.15,
  /** How fast the view jitters, Hz. */
  rate: 17,
};

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export class Shake {
  trauma = 0;
  /** Less motion asked for (the browser's reduced-motion setting): no shake at all. */
  reduced = false;
  private time = 0;
  /** The footfall's jolt: how big (degrees) and how long since it landed, s. */
  private jolt = 0;
  private joltAge = 0;

  private add(amount: number, most = 1) {
    if (amount > 0) this.trauma = Math.max(this.trauma, Math.min(most, this.trauma + amount));
  }

  /**
   * A T. rex's footfall `distance` m away (specs/45-mesozoic-mountain.md#footfalls): a jolt within
   * its reach, harder the nearer; steps in quick succession build up, but only to `stompMost`.
   */
  footfall(distance: number) {
    const r = shakeRules;
    const a = r.stomp * clamp01(1 - distance / r.stompReach) ** 1.2;
    if (a <= 0) return;
    // What's left of the last one, and a little more, but never past the most.
    const left = this.jolt * Math.exp(-this.joltAge / r.stompFade);
    this.jolt = Math.min(r.stompMost, Math.max(a, left + a * 0.25));
    this.joltAge = 0;
  }

  /** How big the footfall's jolt is now, degrees, as it dies away. */
  get stomp() {
    return this.jolt * Math.exp(-this.joltAge / shakeRules.stompFade);
  }

  /** A blast `distance` m away; `big` for a vehicle blowing up or a shell. */
  blast(distance: number, big: boolean) {
    const r = shakeRules;
    const reach = big ? r.bigReach : r.smallReach;
    this.add((big ? r.big : r.small) * clamp01(1 - distance / reach));
  }

  /** An aftershock's ground shaking (specs/57-rescues.md#earthquake-at-tam-high): held at `strength` (0–1) while it lasts. */
  quake(strength: number) {
    this.add(strength * 0.1, strength * 0.6);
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
    const r = shakeRules;
    const k = this.reduced ? 0 : this.trauma * this.trauma * r.maxDegrees;
    this.trauma = Math.max(0, this.trauma - r.decay * dt);
    // A footfall: the view dips with the ground and swings back, slowly, dying away.
    this.joltAge += dt;
    const fade = Math.exp(-this.joltAge / r.stompFade);
    if (fade < 0.01) this.jolt = 0;
    const j = this.reduced || this.jolt === 0 ? 0 : this.jolt * fade * Math.cos(2 * Math.PI * r.stompRate * this.joltAge);
    if (k === 0 && j === 0) return { pitch: 0, yaw: 0, roll: 0 };
    // Three out-of-step wobbles, each a pair of sines, so the shake never looks like a loop.
    const w = 2 * Math.PI * r.rate * this.time;
    const wobble = (a: number, b: number) => (Math.sin(w * a + b) + Math.sin(w * a * 1.73 + b * 2.1)) / 2;
    return { pitch: k * wobble(1, 0.3) - j, yaw: k * wobble(0.87, 1.9), roll: 0.6 * k * wobble(0.71, 4.2) + 0.25 * j };
  }
}

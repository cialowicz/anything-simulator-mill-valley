// Rain on the windshield (specs/35-graphics.md#rain-on-the-windshield): drops land on the glass
// of a closed car or a cockpit as you look out through it, run down it standing still, are
// blown up it at speed, and dry off once the rain stops; a car's wipers sweep them away. In
// screen units: x and y from 0 to 1, y down.

export const windshieldRules = {
  /** Drops landing per second in a downpour, and the most at once. */
  rate: 30,
  most: 90,
  /** Seconds a drop lasts before it dries or runs off. */
  life: 6,
  /** Speed, m/s, past which the airflow beats gravity and drops run up the glass. */
  airflow: 9,
  /** Seconds for one sweep of the wipers, there and back. */
  wipe: 1.2,
  /** Where the wipers pivot (screen units) and how long they are. */
  pivot: [0.5, 1.12] as const,
  reach: 0.95,
};

export interface Drop {
  x: number;
  y: number;
  /** Radius, as a share of the screen's height. */
  r: number;
  /** Speed down (positive) or up the glass, screen heights per second; 0 while it clings. */
  vy: number;
  vx: number;
  age: number;
}

export class Windshield {
  drops: Drop[] = [];
  /** The wiper arm's angle from flat right (0) to flat left (π), or -1 parked. */
  wiper = -1;
  private wipeTime = 0;
  private pending = 0;

  constructor(private seed = 1) {}

  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  /** Steps `dt` s in `rain` (0–1) at `speed` m/s ahead, with the wipers on or off. */
  update(dt: number, s: { rain: number; speed: number; wipers: boolean }) {
    const r = windshieldRules;
    this.pending += dt * r.rate * s.rain;
    while (this.pending >= 1) {
      this.pending -= 1;
      if (this.drops.length >= r.most) continue;
      this.drops.push({ x: this.random(), y: this.random(), r: 0.004 + this.random() * 0.007, vy: 0, vx: 0, age: 0 });
    }
    // Airflow up the glass grows with speed; gravity pulls the bigger drops down.
    const air = Math.max(0, (Math.abs(s.speed) - r.airflow) / 20);
    for (const d of this.drops) {
      d.age += dt;
      const heavy = d.r > 0.008;
      if (air > 0) {
        d.vy = -(0.08 + air * 0.5) * (heavy ? 1.3 : 1);
        d.vx = (d.x - 0.5) * air * 0.4;
      } else d.vy = heavy ? 0.05 : 0;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
    }
    // The wipers sweep from one side to the other and back, clearing what they pass over.
    if (s.wipers || this.wiper >= 0) {
      this.wipeTime += dt;
      const phase = (this.wipeTime % r.wipe) / r.wipe;
      const before = this.wiper;
      this.wiper = Math.PI * (phase < 0.5 ? phase * 2 : 2 - phase * 2);
      if (before >= 0) {
        const lo = Math.min(before, this.wiper),
          hi = Math.max(before, this.wiper);
        const [px, py] = r.pivot;
        this.drops = this.drops.filter((d) => {
          const dx = d.x - px,
            dy = py - d.y;
          const angle = Math.atan2(dy, -dx);
          return !(Math.hypot(dx, dy) < r.reach && angle >= lo - 0.06 && angle <= hi + 0.06);
        });
      }
      // Parked once the sweep is done and they're off.
      if (!s.wipers && phase < 0.05 && this.wipeTime > r.wipe * 0.5) {
        this.wiper = -1;
        this.wipeTime = 0;
      }
    }
    this.drops = this.drops.filter((d) => d.age < r.life && d.y > -0.05 && d.y < 1.05 && d.x > -0.05 && d.x < 1.05);
  }
}

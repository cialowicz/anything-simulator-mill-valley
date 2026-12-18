// Shared by the force model, cockpit and exterior effects (spec 72).
import { clamp, type V3 } from '../physics/math';

const ramp = (x: number, low: number, high: number) => clamp((x - low) / (high - low), 0, 1);

export const edgeShade = (g: number) => 0.6 * ramp(g, 4, 9);

export function buffetLevel(alpha: number, load: number, power: number, jet: boolean) {
  const stall = ramp(alpha, 0.8, 1);
  return jet ? Math.max(stall, 0.5 * ramp(load, 0.8, 1)) : stall * (0.5 + 0.5 * power);
}

export const moistureAt = (precipitation: number, fog: number, height: number, top: number, soft: number) =>
  Math.max(precipitation, fog * ramp(top - height, 0, Math.max(0.01, soft)));

export const trailStrength = (moisture: number, speedRatio: number, g: number) =>
  ramp(moisture, 0.2, 0.8) * ramp(speedRatio, 0.85, 1.5) * ramp(g, 0.8, 3);

export const wingMist = (moisture: number, g: number, alpha: number) => (0.35 + 0.65 * moisture) * ramp(g, 4, 7) * ramp(alpha, 0.7, 0.95);

export const tremor = (t: number) => 0.6 * Math.sin(t * 52) + 0.4 * Math.sin(t * 81);

export class Trail {
  readonly points: { x: number; y: number; z: number; age: number; strength: number }[] = [];
  private elapsed = 0;

  step(dt: number, tip: V3, strength: number, windX: number, windZ: number) {
    const points = this.points;
    for (const p of points) {
      p.age += dt;
      p.x += windX * dt;
      p.z += windZ * dt;
    }
    while (points.length && points[0].age >= 1.5) points.shift();
    this.elapsed += dt;
    if (this.elapsed < 1 / 60 || (!strength && !points.at(-1)?.strength)) return;
    this.elapsed = 0;
    points.push({ x: tip.x, y: tip.y, z: tip.z, age: 0, strength });
  }
}

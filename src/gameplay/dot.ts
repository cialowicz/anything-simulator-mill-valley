// The times inside the blue cookie tin (specs/71-grandma-dots-speedboat-trip.md).
import type { Course } from './challenges';

export const lid = { first: 53, second: 103, finish: 162 };
const gateTimes = [0, 15, 29, lid.first, 77, lid.second, 139, lid.finish];

/** Keep the following turn in view at any heading, allowing for its marker and border. */
export function boatMapScale(p: { x: number; z: number }, preview: { x: number; z: number }, height: number) {
  return Math.max(3, Math.min(56, Math.hypot(preview.x - p.x, preview.z - p.z) / (height / 2 - 10)));
}

export function splitGap(time: number, target: number) {
  const delta = Math.round(time * 10) - Math.round(target * 10);
  return delta === 0 ? 'Level' : `${(Math.abs(delta) / 10).toFixed(1)} s ${delta < 0 ? 'ahead' : 'behind'}`;
}

export function dashResult(time: number, gates: number): { line: string; record?: number } {
  if (gates !== 7) return { line: `${gates} / 7 · All 7 gates needed for the record` };
  const rounded = Math.round(time * 10) / 10;
  if (rounded === lid.finish) return { line: 'Ruth · Dead even. Split the last cookie?' };
  const gap = splitGap(time, lid.finish);
  if (rounded > lid.finish) return { line: `${gap} · Dot · You should’ve heard Ruth cheering for you. I’m beginning to wonder whose side she’s on.` };
  return { line: `${gap} · Dot · Ruth, get a pencil. We’ve got a third name for the lid.`, record: rounded };
}

/** Cubic Hermite segments meet at each gate with a shared velocity normal to its plane.
 * The sisters accelerate from rest, then carry racing speed across the timed gates. */
export function pacePose(course: Course, time: number) {
  if (course.id !== 'goldenGate' || time >= lid.finish) return null;
  const i = gateTimes.findIndex(t => t > time) - 1;
  const dt = gateTimes[i + 1] - gateTimes[i];
  const u = (time - gateTimes[i]) / dt;
  const b = course.rings[i];
  const a = course.rings[i - 1];
  const start = course.start;
  const ease = u * u * (3 - 2 * u);
  const axis = (p: number, q: number, v: number, w: number) => {
    const d = q - p;
    const left = v * dt, right = w * dt;
    return {
      position: p + d * ease + u * (1 - u) * ((1 - u) * left - u * right),
      velocity: 6 * u * (1 - u) * d + (1 - 4 * u + 3 * u * u) * left + (3 * u * u - 2 * u) * right,
      acceleration: (6 - 12 * u) * d + (6 * u - 4) * left + (6 * u - 2) * right,
    };
  };
  const x = axis(a?.x ?? start.x + 8 * Math.cos(start.yaw), b.x, a ? a.dx * 38 : 0, b.dx * 38);
  const z = axis(a?.z ?? start.z - 8 * Math.sin(start.yaw), b.z, a ? a.dz * 38 : 0, b.dz * 38);
  const speed = Math.hypot(x.velocity, z.velocity);
  const lateral = (x.velocity * z.acceleration - z.velocity * x.acceleration) / (Math.max(1, speed) * dt * dt);
  return { x: x.position, z: z.position, yaw: speed ? Math.atan2(-x.velocity, -z.velocity) : start.yaw, bank: Math.max(-0.28, Math.min(0.28, lateral / 10)) };
}

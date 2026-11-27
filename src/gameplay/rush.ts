// The rush of speed (specs/35-graphics.md#speed): how strongly to widen the view and draw
// speed lines, 0–1, for how fast you're going and in what. Everyday speeds show nothing.

export const rushRules = {
  /** Airplanes and helicopters: none under `planeFrom` m/s, full at `planeFull`. */
  planeFrom: 90,
  planeFull: 230,
  /** On the ground or water: none under `groundFrom`, up to `groundMost` at `groundFull`. */
  groundFrom: 33,
  groundFull: 60,
  groundMost: 0.5,
  /** Steelsuit boosting: none under `boostFrom`, full at `boostFull`. */
  boostFrom: 12,
  boostFull: 50,
  /** Degrees the view widens at full rush. */
  fov: 12,
  /** Speed lines show above this rush. */
  lines: 0.25,
};

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export function rush(m: { kind: 'foot' | 'car' | 'boat' | 'plane'; speed: number; boost?: boolean }) {
  const r = rushRules;
  const v = Math.abs(m.speed);
  if (m.kind === 'plane') return clamp01((v - r.planeFrom) / (r.planeFull - r.planeFrom));
  if (m.kind === 'foot') return m.boost ? clamp01((v - r.boostFrom) / (r.boostFull - r.boostFrom)) : 0;
  return r.groundMost * clamp01((v - r.groundFrom) / (r.groundFull - r.groundFrom));
}

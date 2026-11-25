// What each graphics level draws on top of the scene (bloom, ambient occlusion, grading and
// shadow reach), and the blue haze over the far hills. See specs/35-graphics.md.
import type { QualityLevel } from '../settings';
import type { Rgb, Sky } from './sky';

export interface Post {
  /** Bloom intensity, 0 for none. */
  bloom: number;
  ssao: boolean;
  grading: { contrast: number; saturation: number } | null;
  shadows: { distance: number; cascades: number };
}

/** The finish for a graphics level, `night` 0 (day) to 1 (night): bloom is stronger at night. */
export function postFor(level: QualityLevel, night: number): Post {
  if (level !== 'high') return { bloom: 0, ssao: false, grading: null, shadows: { distance: 75, cascades: 2 } };
  return {
    bloom: 0.012 + 0.028 * night,
    ssao: true,
    grading: { contrast: 1, saturation: 1.1 },
    shadows: { distance: 200, cascades: 3 },
  };
}

const blueHaze: Rgb = [0.62, 0.74, 0.9];

/** Far terrain fades to this: bluer than the horizon by day, the horizon itself at night. */
export function hazeColor(sky: Sky): Rgb {
  const k = 0.4 * sky.daylight * (1 - sky.fog * 0.7);
  return k <= 0 ? sky.horizon : (sky.horizon.map((v, i) => v + (blueHaze[i] - v) * k) as Rgb);
}

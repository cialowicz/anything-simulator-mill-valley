// Every vehicle's steady circle and step steer against the pre-cleanup Physical measurements
// (specs/67-dynamics-lab.md#acceptance-checks). Generating the report never overwrites this fixture.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { quick, quickFigures } from '../../src/lab/bench';
import { physicalAids, physicalRaw } from '../../src/lab/aids';
import { labVehicles } from '../../src/lab/vehicles';

type Figure = 'skidpad' | 'gradient' | 'steeringGradient' | 'responseTime' | 'yawGain';
type Baseline = Record<'physical' | 'physicalRaw', Record<Figure, number>>;
const saved: Record<string, Baseline> = JSON.parse(readFileSync('tests/fixtures/driving/physical.json', 'utf8'));

describe('handling matches the saved lab results', () => {
  it('covers the whole lab fleet', () => {
    expect(Object.keys(saved).sort()).toEqual(labVehicles().map(([key]) => key).sort());
  });

  it.each(labVehicles().map(([key, spec]) => [key, spec] as const))('%s', (key, spec) => {
    const was = saved[key];
    expect(was, `${key} needs reviewed Physical measurements`).toBeDefined();
    for (const [mode, aids] of [['physical', physicalAids()], ['physicalRaw', physicalRaw()]] as const) {
      const now = quickFigures(quick(spec, aids));
      const then = was[mode];
      const near = (name: Figure, tolerance: number) => {
        expect(now[name]).toBeTypeOf('number');
        expect(Math.abs(now[name]! - then[name]), `${key} ${mode} ${name}: ${now[name]} now, ${then[name]} saved`).toBeLessThanOrEqual(tolerance);
      };
      near('skidpad', 0.02);
      near('gradient', 0.15);
      near('steeringGradient', 0.15);
      near('responseTime', 0.02);
      near('yawGain', 0.03 * Math.abs(then.yawGain));
    }
  });
});

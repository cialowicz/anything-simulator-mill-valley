// The airfield's jet is a TS-11 Iskra, flying as the A-37B did (specs/05-flight.md#the-ts-11-iskra).
import { describe, expect, it } from 'vitest';
import { specs, type PlaneSpec } from '../../src/gameplay/vehicles';
import { seatPoints } from '../../src/gameplay/seats';
import { autopilotRules, loadLimits } from '../../src/physics/plane';
import { planeModel } from '../../src/world/models/vehicles';

const jet = specs.jet as PlaneSpec;

/** The model's body triangles: corners and each face's color. */
function faces() {
  const body = planeModel(jet).body;
  const p = body.positions,
    c = body.colors;
  const out: { v: number[][]; rgb: number[] }[] = [];
  for (let i = 0; i < p.length / 3; i += 3)
    out.push({
      v: [0, 1, 2].map((k) => [p[(i + k) * 3], p[(i + k) * 3 + 1], p[(i + k) * 3 + 2]]),
      rgb: [0, 1, 2].map((k) => c[i * 4 + k]),
    });
  return out;
}

describe('the TS-11 Iskra', () => {
  it('is named and sized as the real one', () => {
    expect(jet.name).toBe('TS-11 Iskra');
    expect(jet.style).toBe('iskra');
    expect(jet.length).toBeCloseTo(11.17, 2);
    expect(jet.wingspan).toBeCloseTo(10.06, 2);
    expect(jet.height).toBeCloseTo(3.5, 2);
  });

  it('flies exactly as the A-37B did', () => {
    expect({
      mass: jet.mass,
      wingArea: jet.wingArea,
      thrust: jet.thrust,
      thrustFade: jet.thrustFade,
      liftSlope: jet.liftSlope,
      liftZero: jet.liftZero,
      maxLift: jet.maxLift,
      dragZero: jet.dragZero,
      induced: jet.induced,
      retract: jet.retract,
      handling: jet.handling,
    }).toEqual({
      mass: 3800,
      wingArea: 17.1,
      thrust: 25400,
      thrustFade: 900,
      liftSlope: 5.0,
      liftZero: 0.4,
      maxLift: 1.7,
      dragZero: 0.025,
      induced: 0.06,
      retract: 5,
      handling: { adverseYaw: 0.15, dihedral: 0.3, overbank: 0.8, spiral: 0.6 },
    });
    expect(loadLimits.iskra).toBe(6);
    expect(autopilotRules.maxBank.iskra).toBeCloseTo((60 * Math.PI) / 180);
  });

  it('seats two, one behind the other on the centerline', () => {
    const seats = seatPoints(jet);
    expect(seats).toHaveLength(2);
    expect(seats[0][0]).toBe(0);
    expect(seats[1][0]).toBe(0);
    expect(seats[1][2]).toBeGreaterThan(seats[0][2] + 0.7);
    expect(seats[1][1]).toBeGreaterThanOrEqual(seats[0][1]);
  });

  it('has one jet nozzle, under its tail boom', () => {
    expect(jet.exhausts).toHaveLength(1);
    const [x, y, z] = jet.exhausts![0];
    expect(x).toBe(0);
    expect(z).toBeGreaterThan(1.5);
    // The boom behind the nozzle runs higher than the nozzle's center.
    const boom = faces().filter((f) => f.v.every((v) => Math.abs(v[0]) < 0.5 && v[2] > z + 0.5 && v[2] < z + 2));
    expect(boom.length).toBeGreaterThan(0);
    expect(Math.min(...boom.flatMap((f) => f.v.map((v) => v[1])))).toBeGreaterThan(y + 0.2);
  });

  it('has a plain wingtip, no tip tanks', () => {
    const tips = faces().flatMap((f) => f.v).filter((v) => Math.abs(v[0]) > jet.wingspan / 2 - 0.5);
    expect(tips.length).toBeGreaterThan(0);
    const ys = tips.map((v) => v[1]);
    // A tip tank stands half a metre tall; the Iskra's tip is a thin wing section.
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(0.2);
  });

  it('wears the red and white checkerboard on its fin', () => {
    const fin = faces().filter((f) => f.v.every((v) => v[1] > 2.5));
    const red = fin.filter(({ rgb: [r, g, b] }) => r > 150 && g < 80 && b < 80);
    const white = fin.filter(({ rgb: [r, g, b] }) => r > 225 && g > 225 && b > 225);
    expect(red.length).toBeGreaterThan(0);
    expect(white.length).toBeGreaterThan(0);
  });
});

import { describe, expect, it } from 'vitest';
import { KaiRide, kaiRules, type KaiView } from '../../src/gameplay/kai';

// Ranger Kai rides along up the Old Railroad Grade and shoots out of the window
// (specs/22-story.md#ranger-kai-rides-along).
const post = { x: 0, z: 0 };
const view = (more: Partial<KaiView> = {}): KaiView => ({ on: true, hero: false, taken: false, post, you: { x: 10, z: 0 }, driving: null, vehicle: () => null, ...more });
const car = (id: string, x: number, z: number, seats = 3, fit = true) => ({ id, x, z, seats, fit });
const always = () => 0;
const never = () => 0.99;

describe('Ranger Kai', () => {
  it('gets into a vehicle with a free seat that comes within 30 m of him, during The Nest only', () => {
    const kai = new KaiRide();
    expect(kai.step(0.1, view({ on: false, driving: car('a', 5, 0) }), [], always).joined).toBeFalsy();
    expect(kai.aboard).toBeNull();
    expect(kai.step(0.1, view({ driving: car('a', kaiRules.board + 5, 0) }), [], always).joined).toBeFalsy();
    expect(kai.step(0.1, view({ driving: car('bike', 5, 0, 0) }), [], always).joined).toBeFalsy();
    expect(kai.step(0.1, view({ driving: car('a', 20, 0) }), [], always).joined).toBe(true);
    expect(kai.aboard).toBe('a');
    expect(kai.with).toBe(true);
  });

  it("doesn't come with a superhero, or when another player has him", () => {
    const kai = new KaiRide();
    expect(kai.step(0.1, view({ hero: true, driving: car('a', 5, 0) }), [], always).joined).toBeFalsy();
    expect(kai.step(0.1, view({ taken: true, driving: car('a', 5, 0) }), [], always).joined).toBeFalsy();
    expect(kai.with).toBe(false);
  });

  it('shoots the nearest monster within 45 m of your vehicle, no faster than every 0.9 s', () => {
    const kai = new KaiRide();
    const a = car('a', 5, 0);
    kai.step(0.1, view({ driving: a }), [], always);
    const foes = [
      { id: 1, x: 5 + 40, z: 0 },
      { id: 2, x: 5, z: 20 },
      { id: 3, x: 5 + kaiRules.range + 3, z: 0 },
    ];
    const first = kai.step(0.1, view({ driving: a }), foes, always).shot;
    expect(first?.target.id).toBe(2);
    expect(first?.hit).toBe(true);
    expect(first?.from).toMatchObject({ x: 5, z: 0 });
    const times: number[] = [];
    for (let k = 1; k <= 30; k++) if (kai.step(0.1, view({ driving: a }), foes, always).shot) times.push(k * 0.1);
    expect(times.length).toBeGreaterThanOrEqual(2);
    expect(times.length).toBeLessThanOrEqual(Math.ceil(3 / kaiRules.every));
    for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBeGreaterThan(kaiRules.every - 0.05);
    // He misses now and then.
    for (let t = 0; t < 1; t += 0.1) {
      const s = kai.step(0.1, view({ driving: a }), foes, never).shot;
      if (s) expect(s.hit).toBe(false);
    }
    // Nobody in reach: nothing.
    const none = new KaiRide();
    none.step(0.1, view({ driving: a }), [], always);
    for (let t = 0; t < 3; t += 0.1) expect(none.step(0.1, view({ driving: a }), [foes[2]], always).shot).toBeUndefined();
  });

  it('waits in the vehicle you left and covers you within 60 m, and moves to your next one if his is wrecked', () => {
    const kai = new KaiRide();
    const a = car('a', 5, 0);
    kai.step(0.1, view({ driving: a }), [], always);
    const left = (fit: boolean) => (id: string) => (id === 'a' ? { x: 5, z: 0, fit } : null);
    // On foot 30 m away: he shoots from the car.
    const near = kai.step(1, view({ you: { x: 35, z: 0 }, vehicle: left(true) }), [{ id: 1, x: 30, z: 5 }], always).shot;
    expect(near?.from).toMatchObject({ x: 5, z: 0 });
    // Too far from it: he can't help.
    for (let t = 0; t < 3; t += 0.1) expect(kai.step(0.1, view({ you: { x: 5 + kaiRules.wait + 20, z: 0 }, vehicle: left(true) }), [{ id: 1, x: 10, z: 5 }], always).shot).toBeUndefined();
    // Wrecked: he gets out, and into the next one you drive, wherever.
    kai.step(0.1, view({ vehicle: left(false) }), [], always);
    expect(kai.aboard).toBeNull();
    expect(kai.with).toBe(true);
    kai.step(0.1, view({ driving: car('b', 900, 0), vehicle: left(false) }), [], always);
    expect(kai.aboard).toBe('b');
  });

  it("is back at his place once the mission ends", () => {
    const kai = new KaiRide();
    kai.step(0.1, view({ driving: car('a', 5, 0) }), [], always);
    expect(kai.with).toBe(true);
    kai.step(0.1, view({ on: false, driving: car('a', 5, 0) }), [], always);
    expect(kai.with).toBe(false);
    expect(kai.aboard).toBeNull();
  });
});

// Every way the game puts you somewhere starts you at rest (docs/review-2026-11-29.md, code
// health finding 3): eleven hand-written resets each cleared a different few of the walker's
// passing states, and the ones they missed came back as bugs.
import { describe, expect, it } from 'vitest';
import { walkerAtRest, type Simulation, type Walker } from '../../src/gameplay/simulation';
import { Wanted, type Cell } from '../../src/gameplay/wanted';
import { Quat, V3 } from '../../src/physics/math';
import { dt, hold, testGame } from './helpers';

/** The walker's passing states: each one something you're doing on foot that a move must end. */
const passing = ['tumble', 'lying', 'lyingDoll', 'fall', 'swing', 'fling', 'flight', 'jet', 'glide', 'grapple', 'slide', 'deck', 'launch', 'stance'] as const;

/** Caught in the middle of everything at once. */
function dirty(game: Simulation) {
  Object.assign(game.walker, {
    vy: 3,
    speed: 2,
    forward: 2,
    side: 1,
    airborne: true,
    underwater: true,
    tumble: { velocity: new V3(1, 1, 1) },
    getUp: 0.3,
    lying: new Quat(0, 0, 0, 1),
    lyingDoll: {},
    fall: { vx: 1, vz: 1, opened: false, open: 0 },
    swing: { anchor: new V3(0, 50, 0) },
    fling: { vx: 4, vz: 4 },
    flight: { velocity: new V3(1, 0, 0) },
    jet: { velocity: new V3(0, 3, 0) },
    glide: { vx: 1, vz: 1, time: 2 },
    grapple: { to: new V3(0, 9, 0) },
    launch: { vx: 50, vz: 50 },
    crouch: 0.6,
    slide: { vx: 2, vz: 0 },
    deck: { id: 'nowhere', x: 0, z: 0, h: 0, vy: 0, yaw: 0, wx: 0, wz: 0 },
    stance: { gear: 'skis', turn: 0, brake: false, push: 0, scrub: 0 },
    help: 0.5,
    helpedUp: true,
  } as unknown as Partial<Walker>);
}

function expectAtRest(w: Walker, what: string) {
  for (const k of passing) expect(w[k] ?? null, `${what}: ${k}`).toBeNull();
  expect(w.getUp, what).toBe(1);
  expect(w.vy, what).toBe(0);
  expect(w.crouch ?? 0, what).toBe(0);
  expect(w.airborne, what).toBe(false);
  expect(w.underwater, what).toBe(false);
  expect(w.help, what).toBeUndefined();
  expect(w.helpedUp ?? false, what).toBe(false);
}

describe('putting the walker somewhere', () => {
  it('has one at-rest state that clears every passing state', () => {
    const rest = walkerAtRest();
    for (const k of passing) expect(k in rest, k).toBe(true);
  });

  it('starts you at rest when a match places you', () => {
    const game = testGame();
    game.resume();
    dirty(game);
    game.binoculars = 6;
    game.place({ x: 50, z: 20, yaw: 1 });
    expectAtRest(game.walker, 'place');
    expect(game.binoculars).toBe(0);
    expect(game.walker).toMatchObject({ x: 50, z: 20, yaw: 1, swimming: false });
  });

  it('starts you at rest when you come to after a knockout', () => {
    const game = testGame();
    game.resume();
    dirty(game);
    (game as unknown as { wakeUp(): void }).wakeUp();
    expectAtRest(game.walker, 'waking up');
  });

  it('starts you at rest getting out of a vehicle, and blown out of one', () => {
    const game = testGame();
    game.resume();
    Object.assign(game.walker, { x: 4, z: 0 });
    game.interact();
    expect(game.mode).toBe('maluch');
    dirty(game);
    game.interact();
    expect(game.mode).toBe('foot');
    expectAtRest(game.walker, 'getting out');
    game.interact();
    expect(game.mode).toBe('maluch');
    dirty(game);
    (game as unknown as { blowOut(e: unknown): void }).blowOut(game.current);
    expect(game.mode).toBe('foot');
    // Thrown out tumbling, but nothing else carried over.
    expect(game.walker.tumble).not.toBeNull();
    for (const k of passing.filter((k) => k !== 'tumble')) expect(game.walker[k] ?? null, k).toBeNull();
  });

  it('starts you at rest in the cell when busted, letting go of whatever you held over your head', () => {
    const cell: Cell = { x: 60, z: 0, yaw: 0, half: 1.5, door: { x: 60, z: -3, yaw: 0 } };
    const game = testGame();
    game.resume();
    const wanted = new Wanted({ nodes: [], edges: [], route: () => null } as unknown as ConstructorParameters<typeof Wanted>[0], cell);
    game.wanted = wanted;
    const car = game.entry('pickup')!;
    game.held = car;
    dirty(game);
    (wanted as unknown as { bust(sim: Simulation): void }).bust(game);
    expectAtRest(game.walker, 'busted');
    expect(game.held).toBeNull();
    expect(Math.hypot(game.walker.x - cell.x, game.walker.z - cell.z)).toBeLessThan(0.01);
  });

  it('starts you at rest taking shelter and coming out', () => {
    const game = testGame();
    game.resume();
    game.sheltersAt = { huts: [{ x: 30, z: 30, yaw: 0, door: 0 }], watchtowers: [] } as unknown as Simulation['sheltersAt'];
    dirty(game);
    game.takeShelter({ kind: 'hut', i: 0 });
    expectAtRest(game.walker, 'sheltering');
    dirty(game);
    game.leaveShelter();
    expectAtRest(game.walker, 'out of shelter');
  });

  it('leaves you able to walk off after any of them', () => {
    const game = testGame();
    game.resume();
    dirty(game);
    game.place({ x: 50, z: 20, yaw: 0 });
    hold(game, ['KeyW'], 1);
    expect(game.walker.z).toBeLessThan(20 - 2);
    hold(game, [], dt);
  });
});

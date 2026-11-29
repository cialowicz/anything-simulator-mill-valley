import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Kind, parseMap, type MapJson } from '../../src/world/map';
import { TownHost } from '../../src/net/town-host';
import { TownFeed, parseTownEvent, type TownEvent } from '../../src/net/town-net';
import { SharedTown } from '../../src/net/shared-town';
import { mirrorById, type EntityNet, type Grip, type SharedKind } from '../../src/net/kinds';
import { townSystems } from '../../src/gameplay/town-setup';
import { heldPose, parsePose, type FootPose } from '../../src/net/presence';
import type { LobbyClient } from '../../src/net/client';
import type { Town } from '../../src/gameplay/town';
import { V3 } from '../../src/physics/math';
import { dt, hold, testGame } from './helpers';
import { readTerrain } from './map-files';

// A kind made up for the test: rocks, which can be hit and can grab a player.
interface Rock {
  id: number;
  x: number;
  y: number;
  z: number;
  /** Damage taken. */
  hurt: number;
}

function rocks() {
  const things: Rock[] = [];
  const kind: SharedKind = {
    name: 'rocks',
    on: ['rock'],
    range: 100,
    pack: (near) => things.filter(near).map((r) => ({ i: r.id, x: r.x, y: r.y, z: r.z, h: 0, v: 0 })),
    targets: (x, z, range) =>
      things
        .filter((r) => Math.hypot(r.x - x, r.z - z) <= range + 1)
        .map((r) => ({ kind: 'animal' as const, x: r.x, z: r.z, y0: r.y, y1: r.y + 1, radius: 1, ref: { on: 'rock', id: r.id }, hit: (damage: number) => (r.hurt += damage) })),
    mirror: (list) =>
      mirrorById(
        things,
        list,
        (n: EntityNet) => ({ id: n.i, x: 0, y: 0, z: 0, hurt: 0 }),
        (r, n) => Object.assign(r, { x: n.x, y: n.y, z: n.z }),
      ),
    grip: (id) => {
      const r = things.find((q) => q.id === id);
      return r ? { x: r.x, y: r.y + 3, z: r.z, yaw: 1 } : null;
    },
    clear: () => void (things.length = 0),
  };
  return { things, kind };
}

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const foot = (x: number, z: number, y = 0): FootPose => ({ k: 'foot', x, y, z, yaw: 0, fw: 0, sd: 0, vy: 0, air: false, swim: false, dive: false, fall: 0, open: 0, w: null, pitch: 0, tq: null });

describe('a kind of thing made up in a test', () => {
  const server = rocks();
  /** Stepped by the server: what it does to the players. */
  let onStep: ((town: Town) => void) | null = null;
  server.kind.step = (_dt, town) => onStep?.(town);
  const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
  const host = new TownHost(world, { extra: () => [server.kind] });
  const at = host.world.edges.find((e) => e.kind === Kind.Residential)!.points[0];
  const y = host.world.ground(at.x, at.z, 500).y;
  const sam = foot(at.x, at.z, y);
  server.things.push({ id: 1, x: at.x + 5, y, z: at.z, hurt: 0 }, { id: 2, x: at.x + 500, y, z: at.z, hurt: 0 });
  host.pose('sam', sam, 1);
  host.step(1 / 30, 1);

  const device = rocks();
  const feed = new TownFeed();
  const sent: TownEvent[] = [];
  let now = 1;
  const client = { town: feed, serverNow: () => now, townEvent: (e: TownEvent) => sent.push(e) } as unknown as LobbyClient;
  const sim = testGame();
  const systems = townSystems(host.world, { cars: 50, people: 80, benches: [], night: () => false });
  const shared = new SharedTown(systems, () => client, sim, [device.kind]);
  const step = () => shared.step(1 / 60, { ...sim.town(), vehicles: [] });

  it('is sent to a player near it, and not to one far off', () => {
    const list = host.snapshot('sam')!.rocks as EntityNet[];
    expect(list.map((r) => r.i)).toEqual([1]);
  });

  it('blends between snapshots and mirrors onto a device', () => {
    const first = host.snapshot('sam')!;
    feed.add(1, first);
    feed.add(1.1, { ...first, rocks: [{ i: 1, x: at.x + 7, y, z: at.z, h: 0, v: 0 }] });
    expect((feed.at(1.05 + 0.15)!.rocks as EntityNet[])[0].x).toBeCloseTo(at.x + 6);
    now = 2;
    step();
    expect(device.things).toEqual([{ id: 1, x: at.x + 7, y, z: at.z, hurt: 0 }]);
  });

  it('takes a hit dealt on the device, for everyone', () => {
    shared.hit({ on: 'rock', id: 1 }, 30, { x: 1, z: 0 }, new V3(at.x + 5, y, at.z), false);
    const event = parseTownEvent(sent.at(-1));
    expect(event).toMatchObject({ k: 'hit', on: 'rock', id: 1, dmg: 30 });
    host.event('sam', event!);
    expect(server.things[0].hurt).toBe(30);
    // A kind nobody has does nothing, and a malformed one isn't accepted.
    host.event('sam', { ...event!, k: 'hit', on: 'ghost' } as TownEvent);
    expect(server.things[0].hurt).toBe(30);
    expect(parseTownEvent({ ...event, on: 'Not a kind!' })).toBeNull();
  });

  it('can grab a player and drop them', () => {
    onStep = (town) => town.players[0].grab('rock', 1);
    host.step(1 / 30, 1.1);
    expect(host.effects('sam')).toContainEqual({ k: 'grab', on: 'rock', id: 1 });
    onStep = (town) => town.players[0].drop(new V3(4, 2, 0));
    host.step(1 / 30, 1.2);
    expect(host.effects('sam')).toContainEqual({ k: 'drop', v: [4, 2, 0] });
    onStep = null;
  });

  it('finds a held player’s grip on the device', () => {
    expect(shared.grip('rock', 1)).toEqual({ x: at.x + 7, y: y + 3, z: at.z, yaw: 1 });
    expect(shared.grip('rock', 9)).toBeNull();
    expect(shared.grip('ghost', 1)).toBeNull();
    shared.apply([{ k: 'grab', on: 'rock', id: 1 }]);
    expect(sim.grabbed).toEqual({ on: 'rock', id: 1 });
    shared.apply([{ k: 'drop', v: [4, 2, 0] }]);
    expect(sim.grabbed).toBeNull();
  });

  it('clears on leaving the shared town', () => {
    shared.clear();
    expect(device.things).toEqual([]);
  });
});

describe('a held player', () => {
  const held = () => {
    const sim = testGame();
    const grip: { at: Grip | null } = { at: { x: 20, y: 6, z: -4, yaw: 0.5 } };
    sim.grips = (on, id) => (on === 'rock' && id === 1 ? grip.at : null);
    sim.resume();
    sim.step(dt, new Set());
    expect(sim.grab({ on: 'rock', id: 1 })).toBe(true);
    sim.step(dt, new Set());
    return { sim, grip };
  };

  it('hangs where the holder has them, and can’t walk, travel or reset', () => {
    const { sim, grip } = held();
    expect([sim.walker.x, sim.walker.y, sim.walker.z]).toEqual([20, 6, -4]);
    expect(sim.helpless).toBe(true);
    grip.at = { x: 22, y: 7, z: -4, yaw: 0.5 };
    hold(sim, ['KeyW'], 0.5);
    expect([sim.walker.x, sim.walker.y, sim.walker.z]).toEqual([22, 7, -4]);
    sim.travel({ x: 400, z: 400, yaw: 0 });
    sim.reset();
    sim.step(dt, new Set());
    expect(sim.walker.x).toBe(22);
    expect(sim.grabbed).not.toBeNull();
  });

  it('is thrown clear by a drop', () => {
    const { sim } = held();
    sim.release(new V3(6, 2, 0));
    expect(sim.grabbed).toBeNull();
    expect(sim.walker.tumble).not.toBeNull();
    hold(sim, [], 3);
    expect(sim.walker.x).toBeGreaterThan(22);
    expect(sim.walker.y).toBeLessThan(1);
  });

  it('is free once the holder has been gone for a second', () => {
    const { sim, grip } = held();
    grip.at = null;
    hold(sim, [], 0.5);
    expect(sim.grabbed).not.toBeNull();
    hold(sim, [], 0.6);
    expect(sim.grabbed).toBeNull();
  });

  it('is free on waking from a knockout, and at a match spawn', () => {
    const bitten = held().sim;
    bitten.hurt(1000, true);
    hold(bitten, [], 1);
    // Out cold, but still in its grip.
    expect(bitten.knockedOut).toBeGreaterThan(0);
    expect(bitten.grabbed).not.toBeNull();
    hold(bitten, [], 4);
    expect(bitten.knockedOut).toBe(0);
    expect(bitten.grabbed).toBeNull();
    const spawned = held().sim;
    spawned.place({ x: 5, z: 5, yaw: 0 });
    expect(spawned.grabbed).toBeNull();
  });

  it('can only be taken on foot', () => {
    const sim = testGame();
    sim.resume();
    sim.step(dt, new Set());
    sim.interact();
    expect(sim.mode).not.toBe('foot');
    expect(sim.grab({ on: 'rock', id: 1 })).toBe(false);
    expect(sim.grabbed).toBeNull();
  });

  it('names the holder in their pose, and others draw them at it', () => {
    const pose = foot(1, 2, 3);
    expect(parsePose({ ...pose, gb: ['rock', 4] })).toMatchObject({ gb: ['rock', 4] });
    for (const gb of [['Rock!', 4], ['rock', -1], ['rock'], 'rock']) expect(parsePose({ ...pose, gb }), JSON.stringify(gb)).not.toHaveProperty('gb');
    const grips = (on: string, id: number) => (on === 'rock' && id === 4 ? { x: 10, y: 11, z: 12, yaw: 2 } : null);
    expect(heldPose({ ...pose, gb: ['rock', 4] }, grips)).toMatchObject({ x: 10, y: 11, z: 12, yaw: 2 });
    // Its holder unseen here, or not held: where the pose says.
    expect(heldPose({ ...pose, gb: ['rock', 5] }, grips)).toMatchObject({ x: 1, y: 3, z: 2 });
    expect(heldPose(pose, grips)).toBe(pose);
  });
});

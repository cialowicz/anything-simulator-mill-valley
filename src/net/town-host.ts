// The shared town on the server: the townspeople, traffic, wildlife, monsters and police,
// stepped for everyone in the lobby from their poses, with a snapshot of the NPCs near each
// player and the events their devices send applied for all. Loaded by `npm run lan` through
// Vite, so it may import the game's own code. See specs/31-multiplayer.md#one-town-for-everyone.
import { V3 } from '../physics/math';
import { parseMap, type MapJson, type MillValley } from '../world/map';
import { Forest } from '../world/trees';
import { ParkObstacles, layOutParks } from '../world/parks';
import { skyAt } from '../gameplay/sky';
import { spanOf, specs, type ModelId } from '../gameplay/vehicles';
import { townSystems } from '../gameplay/town-setup';
import { arenaGeometry } from '../gameplay/arena';
import { StoryWorld } from '../gameplay/story-world';
import { storyMap } from '../gameplay/story-map';
import { millValleyLayout } from '../gameplay/fleet';
import { garageSpots } from '../gameplay/garage';
import { blastRules, blastTargets } from '../gameplay/explosions';
import type { PartyProgress } from './party';
import type { PartyWorld } from './lobby';
import type { ArenaBases, ArenaId } from './lobby';
import type { TakenCar } from '../gameplay/simulation';
import { poseFootprint, type Town, type TownPlayer, type TownVehicle } from '../gameplay/town';
import type { Person } from '../gameplay/traffic';
import type { Ragdoll } from '../gameplay/ragdoll';
import { presenceRules, type NetPose } from './presence';
import { benchPhases, townNetRules, type TownEffect, type TownEvent, type TownSnapshot } from './town-net';

/** Where Red's and Blue's flags fly in each arena, for the lobby's capture the flag. */
export function arenaBases(world: MillValley): ArenaBases {
  const out: ArenaBases = {};
  for (const id of ['downtown', 'airfield', 'school'] as ArenaId[]) out[id] = arenaGeometry(world, id).bases;
  return out;
}

/** The map from its two files. */
export function mapFrom(json: MapJson, binary: ArrayBuffer) {
  return parseMap(json, binary);
}

export const townHostRules = {
  /** Steps a second. */
  rate: 30,
  /** The single-player numbers the town starts from (Medium). */
  cars: 50,
  people: 80,
};

interface Seat {
  pose: NetPose;
  time: number;
  effects: TownEffect[];
}

const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** A rag doll for the wire: its pelvis, and the 16 points relative to it. */
function dollNet(doll: Ragdoll | null | undefined) {
  if (!doll) return {};
  const c = doll.center;
  return { dc: [r2(c.x), r2(c.y), r2(c.z)] as [number, number, number], rd: doll.relative() };
}

export class TownHost {
  readonly systems: ReturnType<typeof townSystems>;
  /** Co-op: the story's monsters, for the party. */
  readonly story: StoryWorld;
  private seats = new Map<string, Seat>();
  /** Seconds the town has run. */
  time = 0;
  /** The town clock's hour, for night. */
  hour = 14;
  /** Server time of the last step. */
  private now = 0;

  static fromMap(json: MapJson, binary: ArrayBuffer) {
    return new TownHost(parseMap(json, binary));
  }

  constructor(readonly world: MillValley) {
    const forest = new Forest(world);
    const parks = layOutParks(world);
    const parkSolid = new ParkObstacles(parks, (x, z) => world.terrain.heightAt(x, z));
    world.obstacles = (x, z, r) => [...forest.trunks(x, z, r), ...parkSolid.near(x, z, r)];
    this.systems = townSystems(world, {
      cars: townHostRules.cars,
      people: townHostRules.people,
      benches: parks.pieces.filter((p) => p.kind === 'bench').map(({ x, z, yaw }) => ({ x, z, yaw })),
      night: () => skyAt(this.hour).lightsOn,
    });
    const layout = millValleyLayout(world, forest);
    this.story = new StoryWorld(storyMap(world, layout, garageSpots(world), this.systems.monsters.options.safe), this.systems.monsters);
  }

  /** The story's monsters for the party at `progress`, for the players in the town now. */
  storyStep(dt: number, progress: PartyProgress): { events: { news: string; advance?: PartyProgress['step'] }[]; world: PartyWorld } {
    const players = [...this.seats.values()].filter((s) => this.now - s.time <= presenceRules.stale).map((s) => ({ x: s.pose.x, z: s.pose.z }));
    const events = this.story.step(dt, this.time, players, progress);
    const s = this.story;
    return {
      events,
      world: { wave: s.waveOn, left: s.waveLeft(), nest: s.nestHealth(), goo: s.goo.map((g) => ({ id: g.id, x: r2(g.x), z: r2(g.z) })) },
    };
  }

  takeGoo(id: number) {
    return this.story.takeGoo(id);
  }

  storyReset() {
    this.story.reset();
  }

  /** A player's newest pose, at server time `time`. */
  pose(id: string, pose: NetPose, time: number) {
    const seat = this.seats.get(id);
    if (seat) Object.assign(seat, { pose, time });
    else this.seats.set(id, { pose, time, effects: [] });
  }

  leave(id: string) {
    this.seats.delete(id);
  }

  /** The players in the town at server time `now`: seated and heard from lately. */
  private town(now: number): Town {
    const players: TownPlayer[] = [];
    const vehicles: TownVehicle[] = [];
    for (const [id, seat] of this.seats) {
      if (now - seat.time > presenceRules.stale) continue;
      const p = seat.pose;
      const effect = (e: TownEffect) => {
        // A backlog nobody collects stays short.
        if (seat.effects.length < 32) seat.effects.push(e);
      };
      const player: TownPlayer = {
        id,
        x: p.x,
        y: p.y,
        z: p.z,
        yaw: p.yaw,
        speed: p.k === 'ride' ? p.speed : p.k === 'foot' ? Math.hypot(p.fw, p.sd) : 0,
        foot: p.k === 'foot' ? { x: p.x, y: p.y, z: p.z } : null,
        helpless: p.k === 'foot' && p.tq !== null,
        vehicle: null,
        hurt: (n) => effect({ k: 'hurt', n }),
        tumble: (v, m) => effect({ k: 'tumble', v: [v.x, v.y, v.z], ...(m ? { m } : {}) }),
        offense: (what) => effect({ k: 'offense', what }),
        thump: (s) => effect({ k: 'thump', s }),
        damageVehicle: (n) => effect({ k: 'damage', n }),
        shoveVehicle: (v) => effect({ k: 'shove', v: [v.x, v.y, v.z] }),
      };
      if (p.k === 'ride' && p.model in specs) {
        const model = p.model as ModelId;
        const forward = new V3(-Math.sin(p.yaw), 0, -Math.cos(p.yaw));
        const v: TownVehicle = {
          circles: poseFootprint(model, p.x, p.y, p.z, p.yaw),
          position: new V3(p.x, p.y + 0.6, p.z),
          forward,
          right: new V3(-forward.z, 0, forward.x),
          velocity: forward.scale(p.speed),
          speed: p.speed,
          sleeping: Math.abs(p.speed) < 0.1,
          width: spanOf(specs[model]),
          body: null,
          driver: player,
          reported: true,
          siren: p.siren,
        };
        player.vehicle = v;
        vehicles.push(v);
      }
      players.push(player);
    }
    const traffic = this.systems.traffic;
    return {
      time: this.time,
      world: this.world,
      players,
      vehicles,
      onRunway: (x, z) => this.world.onRunway(x, z),
      alarm: (x, z, r) => traffic.alarm(x, z, r),
    };
  }

  /** Steps the town `dt` seconds at server time `now`; with nobody in it, it rests. */
  step(dt: number, now: number) {
    this.now = now;
    const town = this.town(now);
    if (!town.players.length) return;
    this.time += dt;
    town.time = this.time;
    const s = this.systems;
    // The first player in finds the town already busy around them, as in single player.
    if (!s.traffic.cars.length && !s.traffic.people.length) s.traffic.spawnAll(town.players[0], 25, 700);
    s.traffic.step(dt, town);
    s.wildlife.step(dt, town);
    s.monsters.step(dt, town);
    s.police.step(dt, town);
    // Cars that blew up knock over and damage the NPCs round them; each device hurts its own player.
    for (const b of s.traffic.explosions.splice(0)) {
      const r = blastRules.vehicle.radius + 3;
      const near = [...s.traffic.targets(b.x, b.z, r), ...s.wildlife.targets(b.x, b.z, r), ...s.monsters.targets(b.x, b.z, r), ...s.police.targets(b.x, b.z, r)];
      blastTargets(near, new V3(b.x, b.y, b.z), blastRules.vehicle);
      s.traffic.alarm(b.x, b.z, blastRules.alarm);
    }
  }

  /** What the town did to player `id` since last asked. */
  effects(id: string): TownEffect[] {
    const seat = this.seats.get(id);
    if (!seat || !seat.effects.length) return [];
    const out = seat.effects;
    seat.effects = [];
    return out;
  }

  /** The NPCs near player `id`, or null if they aren't in the town. */
  snapshot(id: string): TownSnapshot | null {
    const seat = this.seats.get(id);
    if (!seat) return null;
    const { x, z } = seat.pose;
    const near = (a: { x: number; z: number }, range: number) => Math.hypot(a.x - x, a.z - z) <= range;
    const r = townNetRules.ranges;
    const s = this.systems;
    return {
      t: r3(s.traffic.time),
      cars: s.traffic.cars
        .filter((c) => near(c, r.cars))
        .map((c) => ({
          i: c.id,
          s: c.style,
          p: c.paint,
          x: r2(c.x),
          y: r2(c.y),
          z: r2(c.z),
          h: r3(c.yaw),
          pi: r3(c.pitch),
          v: r2(c.speed),
          ...(c.siren ? { sr: 1 as const } : {}),
          ...(c.disabled ? { ds: 1 as const } : {}),
          ...(c.fire > 0 ? { fi: 1 as const } : {}),
          ...(c.burnt ? { bu: 1 as const } : {}),
          ...(c.crushed ? { cr: 1 as const } : {}),
          ...(c.webbed > 0 ? { wb: r2(c.webbed) } : {}),
        })),
      people: s.traffic.people.filter((p) => near(p, r.people)).map(personNet),
      animals: s.wildlife.animals
        .filter((a) => near(a, r.wild))
        .map((a) => ({ i: a.id, sp: a.species, k: a.kind, x: r2(a.x), y: r2(a.y), z: r2(a.z), h: r3(a.yaw), v: r2(a.speed), st: a.state, t: r2(a.timer), g: a.group.state })),
      monsters: s.monsters.monsters
        .filter((m) => near(m, r.wild))
        .map((m) => ({ i: m.id, k: m.kind, x: r2(m.x), y: r2(m.y), z: r2(m.z), h: r3(m.yaw), v: r2(m.speed), st: m.state, t: r2(Math.min(m.timer, 1e6)), ...dollNet(m.doll) })),
      officers: s.police.officers.map((o) => ({ i: o.id, x: r2(o.x), y: r2(o.y), z: r2(o.z), h: r3(o.yaw), v: r2(o.speed), ...(o.down > 0 ? { dn: r2(o.down) } : {}), ...(o.webbed ? { wb: r2(o.webbed) } : {}), ...dollNet(o.doll) })),
      planes: (s.traffic.air?.planes ?? []).map((p) => ({ x: r2(p.x), y: r2(p.y), z: r2(p.z), h: r3(p.yaw), pi: r3(p.pitch), bk: r3(p.bank), pr: r2(p.propeller) })),
    };
  }

  /**
   * Applies what player `id`'s device says they did. Returns the car they took, for a take
   * (null if it's gone or not theirs to take), and nothing otherwise.
   */
  event(id: string, e: TownEvent): { took: TakenCar | null } | void {
    const seat = this.seats.get(id);
    if (!seat) return e.k === 'take' ? { took: null } : undefined;
    const s = this.systems;
    const close = (a: { x: number; z: number } | undefined) => !!a && Math.hypot(a.x - seat.pose.x, a.z - seat.pose.z) <= townNetRules.reach;
    switch (e.k) {
      case 'struck': {
        const v = new V3(e.v[0], e.v[1], e.v[2]);
        if (e.on === 'person') {
          if (close(s.traffic.people.find((p) => p.id === e.id))) s.traffic.strikePerson(e.id, v);
        } else {
          const o = s.police.officers.find((q) => q.id === e.id);
          if (o && close(o) && o.down <= 0) s.police.knock(o, v, { vehicle: true, away: new V3(-v.z, 0, v.x).normalize() });
        }
        return;
      }
      case 'hit': {
        const where = { x: e.at[0], z: e.at[2] };
        if (!close(where)) return;
        const all = [...s.traffic.targets(where.x, where.z, 3), ...s.wildlife.targets(where.x, where.z, 3), ...s.monsters.targets(where.x, where.z, 3), ...s.police.targets(where.x, where.z, 3)];
        const target = all.find((t) => t.ref?.on === e.on && t.ref.id === e.id);
        target?.hit(e.dmg, { x: e.push[0], z: e.push[1] }, new V3(e.at[0], e.at[1], e.at[2]), e.melee, e.w as never);
        return;
      }
      case 'bump': {
        const car = s.traffic.cars.find((c) => c.id === e.id);
        if (car && close(car)) {
          if (!car.disabled) car.stunned = 3;
          car.speed = 0;
        }
        return;
      }
      case 'crush': {
        // A player's tank drove over it.
        const car = s.traffic.cars.find((c) => c.id === e.id);
        if (car && close(car)) s.traffic.crushCar(car);
        return;
      }
      case 'alarm':
        if (close(e)) s.traffic.alarm(e.x, e.z, e.r);
        return;
      case 'menace':
        if (close({ x: e.o[0], z: e.o[2] })) s.traffic.menace(new V3(e.o[0], e.o[1], e.o[2]), new V3(e.d[0], e.d[1], e.d[2]).normalize(), e.r);
        return;
      case 'siren':
        s.traffic.siren(e.id, e.on);
        return;
      case 'take': {
        const car = s.traffic.cars.find((c) => c.id === e.id);
        // A chase may call a patrol car from out of sight; a carjacker must be at the door.
        if (!car || (e.why === 'carjack' && !close(car))) return { took: null };
        return { took: (e.why === 'carjack' ? s.traffic.takeCar(e.id) : s.traffic.removeCar(e.id)) ?? null };
      }
    }
  }
}

function personNet(p: Person) {
  const dog = p.dog;
  return {
    i: p.id,
    x: r2(p.x),
    y: r2(p.y),
    z: r2(p.z),
    h: r3(p.yaw),
    v: r2(p.speed),
    l: p.look,
    ...(p.child ? { c: 1 as const } : {}),
    ...(p.cycle ? { cy: p.cycle } : {}),
    ...(p.officer ? { o: 1 as const } : {}),
    ...(p.held > 0 ? { hd: r2(p.held) } : {}),
    ...(p.webbed > 0 ? { wb: r2(p.webbed) } : {}),
    ...(dog?.webbed ? { dw: r2(dog.webbed) } : {}),
    ...(p.panic > 0 ? { pn: r2(p.panic) } : {}),
    ...(p.down > 0 ? { dn: r2(p.down) } : {}),
    ...(p.hop > 0 ? { hp: r2(p.hop) } : {}),
    ...(p.bench ? { b: [p.bench.index, p.bench.seat, benchPhases.indexOf(p.bench.phase)] as [number, number, number] } : {}),
    ...(dog ? { d: [r2(dog.x), r2(dog.y), r2(dog.z), r3(dog.yaw), r2(dog.speed), dog.look, r2(dog.down)] as [number, number, number, number, number, number, number] } : {}),
    ...(p.fallen ? { f: [r2(p.fallen.x), r2(p.fallen.y), r2(p.fallen.z), r3(p.fallen.yaw)] as [number, number, number, number] } : {}),
    ...dollNet(p.doll),
  };
}

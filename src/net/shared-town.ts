// This device's side of the shared town: the server's snapshots written into the game's own
// NPC systems (so everything that draws, collides with and shoots at them works as before),
// hits this device deals predicted at once and told to the server, and the server's word on
// what the town did to you. See specs/31-multiplayer.md#one-town-for-everyone.
import { V3 } from '../physics/math';
import { specs, type CarStyle } from '../gameplay/vehicles';
import { Ragdoll } from '../gameplay/ragdoll';
import type { Boom, Npcs, Simulation, TakenCar } from '../gameplay/simulation';
import type { SharedTownLink, TargetRef, Town } from '../gameplay/town';
import type { NpcCar, Person, Traffic } from '../gameplay/traffic';
import type { Animal, AnimalState, Group, Species, Wildlife } from '../gameplay/animals';
import type { Monster, MonsterKind, MonsterState, Monsters } from '../gameplay/monsters';
import type { PoliceForce } from '../gameplay/police';
import type { AnimalKind } from '../world/models';
import type { LobbyClient } from './client';
import { benchPhases, townNetRules, type NetTakenCar, type TownEffect, type TownEvent, type TownSnapshot } from './town-net';

export interface TownSystems {
  traffic: Traffic;
  wildlife: Wildlife;
  monsters: Monsters;
  police: PoliceForce;
}

/** Server monsters' ids here start at this, apart from the story's own. */
const serverMonster = 1_000_000;

const doll = (height: number, dc?: [number, number, number], rd?: number[]) => (dc && rd ? Ragdoll.fromPoints(height, new V3(dc[0], dc[1], dc[2]), rd) : null);

export class SharedTown implements Npcs, SharedTownLink {
  /** Cars this device took out of traffic, left out of the mirror until the server drops them. */
  private taken = new Map<number, number>();
  /** People this device knocked over, by id: until when (game time) its own fall stands. */
  private predicted = new Map<number, number>();
  private time = 0;
  /** NPC cars seen in one piece, by id, so a blown-up one explodes here only once. */
  private unburnt = new Set<number>();
  /** NPC cars the server blew up, for the simulation to blast this device's player with. */
  readonly explosions: Boom[] = [];

  constructor(
    private readonly sys: TownSystems,
    private readonly client: () => LobbyClient | null,
    private readonly sim: Simulation,
  ) {}

  private send(e: TownEvent) {
    this.client()?.townEvent(e);
  }

  // ---------------------------------------------------------------------------------------
  // Mirroring

  step(dt: number, town: Town) {
    this.time += dt;
    const client = this.client();
    const s = client?.town.at(client.serverNow());
    if (!s) return;
    this.mirror(s, dt);
    // A mission's own monsters fight on here.
    this.sys.monsters.step(dt, town, true);
    // Your own vehicles against the people as drawn: they fall now, and the server hears of it.
    const mine = town.vehicles.filter((v) => v.body);
    for (const p of this.sys.traffic.runOver(mine)) {
      this.predicted.set(p.id, this.time + townNetRules.predict);
      const v = p.doll!.velocity();
      const hit = mine.reduce((best, m) => (Math.hypot(m.position.x - p.x, m.position.z - p.z) < Math.hypot(best.position.x - p.x, best.position.z - p.z) ? m : best));
      this.send({ k: 'struck', on: 'person', id: p.id, v: [hit.velocity.x || v.x, 0, hit.velocity.z || v.z] });
    }
  }

  private mirror(s: TownSnapshot, dt: number) {
    const { traffic, wildlife, monsters, police } = this.sys;
    traffic.time = s.t;
    // Cars taken here stay out until the server has dropped them for good.
    for (const [id, until] of this.taken) if (this.time > until) this.taken.delete(id);
    const cars = new Map(traffic.cars.map((c) => [c.id, c]));
    traffic.cars.length = 0;
    for (const n of s.cars) {
      if (this.taken.has(n.i)) continue;
      let car = cars.get(n.i);
      if (!car || car.style !== n.s) car = blankCar(traffic, n.i, n.s as CarStyle);
      Object.assign(car, { paint: n.p, x: n.x, y: n.y, z: n.z, yaw: n.h, pitch: n.pi, speed: n.v, siren: !!n.sr, disabled: !!n.ds, fire: n.fi ? 1 : 0, burnt: !!n.bu, crushed: !!n.cr, webbed: n.wb ?? 0 });
      traffic.cars.push(car);
      // Seen whole and now blown up: the server set it off, so this device sees the fireball
      // and hurts its own player. One already burnt when it came in sight just lies there.
      if (!n.bu) this.unburnt.add(n.i);
      else if (this.unburnt.delete(n.i)) this.explosions.push({ x: n.x, y: n.y + car.height * 0.5, z: n.z, remote: true });
    }
    // Out of sight, it may burn without us: forget it until it's seen whole again.
    if (this.unburnt.size > s.cars.length) {
      const sent = new Set(s.cars.map((n) => n.i));
      for (const id of this.unburnt) if (!sent.has(id)) this.unburnt.delete(id);
    }
    traffic.rebuildBoxes();

    const people = new Map(traffic.people.map((p) => [p.id, p]));
    traffic.people.length = 0;
    for (const n of s.people) {
      let p = people.get(n.i);
      const mine = this.predicted.get(n.i);
      if (p && mine !== undefined) {
        // Knocked over here: its own fall plays until the server says they're down too.
        if (this.time < mine && !n.rd) {
          if (p.doll) {
            p.doll.step(dt, traffic.world, []);
            const c = p.doll.center;
            Object.assign(p, { x: c.x, z: c.z, y: c.y });
          }
          traffic.people.push(p);
          continue;
        }
        this.predicted.delete(n.i);
      }
      p ??= blankPerson(traffic, n.i);
      Object.assign(p, {
        x: n.x,
        y: n.y,
        z: n.z,
        yaw: n.h,
        speed: n.v,
        look: n.l,
        child: !!n.c,
        cycle: (n.cy ?? null) as Person['cycle'],
        officer: !!n.o,
        held: n.hd ?? 0,
        webbed: n.wb ?? 0,
        panic: n.pn ?? 0,
        down: n.dn ?? 0,
        hop: n.hp ?? 0,
        bench: n.b ? { index: n.b[0], seat: n.b[1], phase: benchPhases[n.b[2]] ?? 'go', time: 0 } : null,
        fallen: n.f ? { x: n.f[0], y: n.f[1], z: n.f[2], yaw: n.f[3] } : null,
        doll: doll(n.c ? 1.2 : 1.75, n.dc, n.rd),
      });
      if (n.d) {
        const [x, y, z, yaw, speed, look, down] = n.d;
        p.dog ??= { x, y, z, yaw, speed, look, sniff: { side: 0.8, back: 0.5, time: 0 }, down };
        Object.assign(p.dog, { x, y, z, yaw, speed, look, down, webbed: n.dw ?? 0 });
      } else p.dog = null;
      traffic.people.push(p);
    }

    const animals = new Map(wildlife.animals.map((a) => [a.id, a]));
    wildlife.animals.length = 0;
    wildlife.groups.length = 0;
    for (const n of s.animals) {
      const a = animals.get(n.i) ?? blankAnimal(n.i, n.sp as Species, n.k as AnimalKind);
      Object.assign(a, { x: n.x, y: n.y, z: n.z, yaw: n.h, speed: n.v, state: n.st as AnimalState, timer: n.t });
      a.group.state = n.g as Group['state'];
      wildlife.animals.push(a);
      wildlife.groups.push(a.group);
    }

    // The story's own monsters (a mission's wave) stay this device's; the rest are the server's,
    // numbered apart from them.
    const story = monsters.monsters.filter((m) => m.tag);
    const ms = new Map(monsters.monsters.filter((m) => !m.tag).map((m) => [m.id, m]));
    monsters.monsters.length = 0;
    monsters.groups.length = 0;
    for (const m of story) {
      monsters.monsters.push(m);
      if (!monsters.groups.includes(m.group)) monsters.groups.push(m.group);
    }
    for (const n of s.monsters) {
      const id = serverMonster + n.i;
      let m = ms.get(id);
      if (!m || m.kind !== n.k) m = blankMonster(id, n.k as MonsterKind);
      Object.assign(m, { x: n.x, y: n.y, z: n.z, yaw: n.h, speed: n.v, state: n.st as MonsterState, timer: n.t, doll: doll(1.8, n.dc, n.rd) });
      monsters.monsters.push(m);
      monsters.groups.push(m.group);
    }

    for (const n of s.officers) {
      const o = police.officers.find((q) => q.id === n.i);
      if (o) Object.assign(o, { x: n.x, y: n.y, z: n.z, yaw: n.h, speed: n.v, down: n.dn ?? 0, webbed: n.wb ?? 0, doll: doll(1.8, n.dc, n.rd) });
    }

    const planes = traffic.air?.planes ?? [];
    s.planes.forEach((n, i) => {
      if (planes[i]) Object.assign(planes[i], { x: n.x, y: n.y, z: n.z, yaw: n.h, pitch: n.pi, bank: n.bk, propeller: n.pr });
    });
  }

  /** Leaving the shared town: the mirrored NPCs go, and the device's own town takes over. */
  clear() {
    const { traffic, wildlife, monsters } = this.sys;
    traffic.clear();
    wildlife.animals.length = 0;
    wildlife.groups.length = 0;
    // The story's own monsters stay.
    for (const m of monsters.monsters.filter((m) => !m.tag)) monsters.monsters.splice(monsters.monsters.indexOf(m), 1);
    for (const g of monsters.groups.filter((g) => !g.members.some((m) => m.tag))) monsters.groups.splice(monsters.groups.indexOf(g), 1);
    this.taken.clear();
    this.predicted.clear();
  }

  // ---------------------------------------------------------------------------------------
  // What you do to the town

  hit(ref: TargetRef, damage: number, push: { x: number; z: number }, point: V3, melee: boolean, weapon?: string) {
    let id = ref.id;
    if (ref.on === 'monster') {
      // A story monster is this device's alone.
      if (id < serverMonster) return;
      id -= serverMonster;
    }
    if (ref.on === 'person') this.predicted.set(ref.id, this.time + townNetRules.predict);
    this.send({ k: 'hit', on: ref.on, id, dmg: damage, push: [push.x, push.z], at: [point.x, point.y, point.z], melee, ...(weapon ? { w: weapon } : {}) });
  }

  obstacles(x: number, z: number, radius: number) {
    return this.sys.traffic.obstacles(x, z, radius).map((b) => {
      const car = (b as { car?: NpcCar }).car;
      return {
        ...b,
        onHit: () => {
          b.onHit?.();
          if (car) this.send({ k: 'bump', id: car.id });
        },
        // Flattened here at once, and on the server for everyone.
        crush: b.crush
          ? () => {
              b.crush?.();
              if (car) this.send({ k: 'crush', id: car.id });
            }
          : undefined,
      };
    });
  }

  carAt(x: number, z: number, reach: number) {
    return this.sys.traffic.carAt(x, z, reach);
  }

  /** Takes a car here at once (the server confirms, or someone else got it first). */
  private take(id: number, why: 'carjack' | 'chase'): TakenCar | undefined {
    const traffic = this.sys.traffic;
    const car = traffic.cars.find((c) => c.id === id);
    if (!car) return undefined;
    traffic.cars.splice(traffic.cars.indexOf(car), 1);
    traffic.rebuildBoxes();
    this.taken.set(id, this.time + 5);
    this.send({ k: 'take', id, why });
    return { style: car.style, paint: car.paint, x: car.x, y: car.y, z: car.z, yaw: car.yaw, speed: car.speed };
  }

  takeCar(id: number) {
    return this.take(id, 'carjack');
  }

  removeCar(id: number) {
    return this.take(id, 'chase');
  }

  targets(x: number, z: number, range: number) {
    return this.sys.traffic.targets(x, z, range);
  }

  alarm(x: number, z: number, radius: number) {
    this.send({ k: 'alarm', x, z, r: radius });
  }

  menace(origin: V3, dir: V3, range: number) {
    this.send({ k: 'menace', o: [origin.x, origin.y, origin.z], d: [dir.x, dir.y, dir.z], r: range });
  }

  cops() {
    return this.sys.traffic.cops();
  }

  siren(id: number, on: boolean) {
    this.sys.traffic.siren(id, on);
    this.send({ k: 'siren', id, on });
  }

  /** What the town did to you, from the server. */
  apply(list: TownEffect[]) {
    const sim = this.sim;
    for (const e of list)
      switch (e.k) {
        case 'hurt':
          sim.hurt(e.n);
          break;
        case 'tumble':
          // Nothing knocks Mr. Hangreen over.
          if (sim.hero !== 'hangreen') sim.tumble(new V3(e.v[0], e.v[1], e.v[2]), e.m);
          break;
        case 'offense':
          sim.offense(e.what);
          break;
        case 'thump':
          sim.thump(e.s);
          break;
        case 'damage':
          if (sim.current) sim.damageVehicle(sim.current, e.n);
          break;
        case 'shove': {
          const b = sim.current?.physics.body;
          if (b) {
            b.wake();
            b.velocity = b.velocity.add(new V3(e.v[0], e.v[1], e.v[2]));
          }
          break;
        }
        case 'shot':
          // A rival's hit in a match: game.ts hands it to match play.
          break;
        case 'help':
          // A friend helping you up in co-op: game.ts hands it to help-up.
          break;
      }
  }

  /** The server's answer to a take: nothing to do if it agreed; if someone else got it, it's theirs. */
  took(_id: number, _car: NetTakenCar | null) {}
}

/** A car to mirror the server's, with its body from its style. */
function blankCar(traffic: Traffic, id: number, style: CarStyle): NpcCar {
  const spec = specs[style];
  return {
    id,
    edge: traffic.network.edges[0],
    forward: true,
    s: 0,
    lane: 0,
    laneIndex: 0,
    speed: 0,
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    pitch: 0,
    style,
    paint: spec.paint,
    length: spec.length,
    width: spec.width,
    height: spec.height,
    stunned: 0,
    webbed: 0,
    waiting: 0,
    ghost: 0,
    blockedBy: null,
    next: null,
    turning: false,
    turn: null,
    travelled: 0,
    temper: 'cautious',
    avoid: 0,
    calm: 0,
    stopWait: 0,
    cleared: null,
    yellow: null,
    annoyed: 0,
    lastHonk: -Infinity,
    health: 100,
    disabled: false,
    fire: 0,
    burnt: false,
    siren: false,
    yieldWait: 0,
    crossWait: 0,
    parkedWait: 0,
    stranded: false,
    pullOver: 0,
    emergency: 0,
    shaken: 0,
    dwell: 0,
    served: null,
    parkAt: null,
    lookedFor: null,
    crushed: false,
  };
}

function blankPerson(traffic: Traffic, id: number): Person {
  return {
    id,
    edge: traffic.network.edges[0],
    forward: true,
    s: 0,
    side: 0,
    baseSide: 0,
    pace: 1.3,
    speed: 0,
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    phase: 0,
    child: false,
    look: 0,
    push: { x: 0, z: 0 },
    hop: 0,
    hush: 0,
    hopX: 0,
    hopZ: 0,
    lift: 0,
    calm: 0,
    waiting: 0,
    dog: null,
    cycle: null,
    officer: false,
    down: 0,
    panic: 0,
    held: 0,
    webbed: 0,
    bench: null,
    rest: 5,
    threat: { x: 0, z: 0 },
    doll: null,
    react: 0.5,
    alarm: 0,
    fallen: null,
    dest: null,
    crossing: false,
    curb: 0,
    linger: 0,
  };
}

function blankAnimal(id: number, species: Species, kind: AnimalKind): Animal {
  const group: Group = { id, type: species === 'coyote' ? 'coyote' : species === 'lion' ? 'lion' : 'deer', home: { x: 0, z: 0 }, members: [], state: 'calm', timer: 0 };
  const a: Animal = {
    id,
    species,
    kind,
    group,
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    speed: 0,
    state: 'graze',
    timer: 0,
    target: null,
    radius: species === 'fawn' ? 0.3 : 0.45,
    lastBite: -Infinity,
    mother: null,
    heading: { x: 0, z: -1 },
    health: 100,
  };
  group.members.push(a);
  return a;
}

function blankMonster(id: number, kind: MonsterKind): Monster {
  const m: Monster = {
    id,
    kind,
    group: { id, kind: kind === 'smallSlime' ? 'slime' : kind, home: { x: 0, z: 0 }, members: [] },
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    speed: 0,
    health: 100,
    state: 'wander',
    timer: 0,
    cooldown: 0,
    lost: 0,
    target: null,
    wanderTimer: 0,
  };
  m.group.members.push(m);
  return m;
}

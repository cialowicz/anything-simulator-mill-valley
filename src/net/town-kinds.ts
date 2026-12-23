// The shared town's kinds of things (kinds.ts): townspeople and their dogs, cars, animals,
// monsters and the officers at the police station. The server and each device build the list
// on their own town systems; a new kind is added to it here or passed in beside it.
// See specs/31-multiplayer.md#one-town-for-everyone.
import { toughnessOf } from '../gameplay/explosions';
import { hash01 } from './objects';
import type { HorseState, Horses } from '../gameplay/horses';
import { seaRules, type SeaKind, type SeaLife } from '../gameplay/sealife';
import { V3 } from '../physics/math';
import { specs, type CarStyle } from '../gameplay/vehicles';
import { Ragdoll } from '../gameplay/ragdoll';
import type { NpcCar, Person, Traffic } from '../gameplay/traffic';
import type { Animal, AnimalState, Group, Species, Wildlife } from '../gameplay/animals';
import type { Monster, MonsterKind, MonsterState, Monsters } from '../gameplay/monsters';
import type { PoliceForce } from '../gameplay/police';
import type { Dino, DinoCall, Dinosaurs, DinoState } from '../gameplay/dinosaurs';
import type { DinoSpecies } from '../world/models/dinosaurs';
import type { AnimalKind } from '../world/models';
import { mirrorById, type SharedKind } from './kinds';
import { autumnRelayKinds } from './autumn-relay';
import { benchPhases, townNetRules, type AnimalNet, type CarNet, type EntityNet, type MonsterNet, type OfficerNet, type DogNet, type PersonNet } from './town-net';

export interface TownSystems {
  traffic: Traffic;
  wildlife: Wildlife;
  monsters: Monsters;
  police: PoliceForce;
  /** Mesozoic Mountain's, on a map with the park. */
  dinos?: Dinosaurs | null;
  /** Bald Hill's wild dinosaurs, a herd of their own, on a map with the island. */
  baldHill?: Dinosaurs | null;
  /** The bay's fish, sharks, rays, seals and crabs. */
  sealife?: SeaLife;
  /** Horse Hill's herd, on a map with the stable. */
  horses?: Horses | null;
}

/** Server monsters' ids on a device start at this, apart from the story's own. */
export const serverMonster = 1_000_000;

const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** A rag doll for the wire: its pelvis, and the 16 points relative to it. */
function dollNet(doll: Ragdoll | null | undefined) {
  if (!doll) return {};
  const c = doll.center;
  return { dc: [r2(c.x), r2(c.y), r2(c.z)] as [number, number, number], rd: doll.relative() };
}

const doll = (height: number, dc?: [number, number, number], rd?: number[]) => (dc && rd ? Ragdoll.fromPoints(height, new V3(dc[0], dc[1], dc[2]), rd) : null);

/** Traffic's targets that are `on` one of these. */
const fromTraffic = (traffic: Traffic, on: string[]) => (x: number, z: number, range: number) => traffic.targets(x, z, range).filter((t) => on.includes(t.ref!.on));

/** Townspeople and their dogs. */
function people(traffic: Traffic) {
  /**
   * People and dogs this device hit, by `on:id` (a dog shares its owner's id): until when (its
   * seconds) its own fall stands, and its own cry stands for the server's.
   */
  const predicted = new Map<string, number>();
  /** Cries this device's own hits made, by `on:id`: until when the server's cry for the same hit is left unplayed. */
  const cried = new Map<string, number>();
  const on = ['person', 'dog'];
  const predict = (id: number, time: number, what = 'person') => {
    predicted.set(`${what}:${id}`, time + townNetRules.predict);
    cried.set(`${what}:${id}`, time + townNetRules.predict);
    for (const [key, until] of cried) if (until < time) cried.delete(key);
  };
  return {
    name: 'people',
    on,
    range: townNetRules.ranges.people,
    pack: (near) => traffic.people.filter(near).map(personNet),
    targets: fromTraffic(traffic, on),
    predict: (id, time, what) => predict(id, time, what),
    // On the server: their cries and yelps, for the snapshot's events.
    drain: () => traffic.cries.splice(0).map((c) => ({ k: c.who, i: c.id, e: c.what, x: c.x, z: c.z })),
    // On a device: a cry the server heard, from where they are here, unless this device's own hit already cried.
    heard(e, time) {
      const mine = cried.get(`${e.k}:${e.i}`);
      if (mine !== undefined && time < mine) return;
      const p = traffic.people.find((q) => q.id === e.i);
      const at = e.k === 'dog' ? p?.dog : p;
      if (!p || !at || (e.e !== 'hurt' && e.e !== 'startled' && e.e !== 'yelp')) return;
      traffic.cries.push({ who: e.k === 'dog' ? 'dog' : 'person', what: e.e, x: at.x, z: at.z, id: p.id, child: p.child, look: p.look, choice: hash01(`${e.k}:${e.i}`, e.n) });
    },
    mirror(list, { dt, time }) {
      const have = new Map(traffic.people.map((p) => [p.id, p]));
      traffic.people.length = 0;
      for (const n of list as PersonNet[]) {
        let p = have.get(n.i);
        const mine = predicted.get(`person:${n.i}`);
        if (p && mine !== undefined) {
          // Knocked over here: its own fall plays until the server says they're down too.
          if (time < mine && !n.rd) {
            if (p.doll) {
              p.doll.step(dt, traffic.world, []);
              const c = p.doll.center;
              Object.assign(p, { x: c.x, z: c.z, y: c.y });
            }
            traffic.people.push(p);
            continue;
          }
          predicted.delete(`person:${n.i}`);
        }
        p ??= blankPerson(traffic, n.i);
        writePerson(p, n);
        traffic.people.push(p);
      }
    },
    // Your own vehicles against the people as drawn: they fall now, and the server hears of it.
    local(_dt, town, send, time) {
      const mine = town.vehicles.filter((v) => v.body);
      for (const p of traffic.runOver(mine)) {
        predict(p.id, time);
        const v = p.doll!.velocity();
        const hit = mine.reduce((best, m) => (Math.hypot(m.position.x - p.x, m.position.z - p.z) < Math.hypot(best.position.x - p.x, best.position.z - p.z) ? m : best));
        send({ k: 'struck', on: 'person', id: p.id, v: [hit.velocity.x || v.x, 0, hit.velocity.z || v.z] });
      }
    },
    clear: () => {
      predicted.clear();
      cried.clear();
    },
  } satisfies SharedKind;
}

/** Traffic's cars. */
function cars(traffic: Traffic) {
  /** Seconds on this device, and cars it took out of traffic, left out until the server drops them. */
  let now = 0;
  const taken = new Map<number, number>();
  /** NPC cars seen in one piece, by id, so a blown-up one explodes here only once. */
  const unburnt = new Set<number>();
  return {
    name: 'cars',
    // The airplanes overhead are hit as traffic too; the snapshot's own list carries them.
    on: ['car', 'plane'],
    range: townNetRules.ranges.cars,
    pack: (near) => traffic.cars.filter(near).map(carNet),
    targets: fromTraffic(traffic, ['car', 'plane']),
    /** Keeps car `id`, taken here, out of the mirror until the server has had time to drop it. */
    hide: (id: number) => void taken.set(id, now + 5),
    mirror(list, { time, clock, boom }) {
      now = time;
      traffic.time = clock;
      for (const [id, until] of taken) if (time > until) taken.delete(id);
      const have = new Map(traffic.cars.map((c) => [c.id, c]));
      traffic.cars.length = 0;
      for (const n of list as CarNet[]) {
        if (taken.has(n.i)) continue;
        let car = have.get(n.i);
        if (!car || car.style !== n.s) car = blankCar(traffic, n.i, n.s as CarStyle);
        Object.assign(car, { paint: n.p, x: n.x, y: n.y, z: n.z, yaw: n.h, pitch: n.pi ?? 0, speed: n.v, siren: !!n.sr, disabled: !!n.ds, fire: n.fi ? 1 : 0, burnt: !!n.bu, crushed: !!n.cr, webbed: n.wb ?? 0, health: n.hp ?? toughnessOf[n.s as CarStyle] });
        traffic.cars.push(car);
        // Seen whole and now blown up: the server set it off, so this device sees the fireball
        // and hurts its own player. One already burnt when it came in sight just lies there.
        if (!n.bu) unburnt.add(n.i);
        else if (unburnt.delete(n.i)) boom({ x: n.x, y: n.y + car.height * 0.5, z: n.z, remote: true });
      }
      // Out of sight, it may burn without us: forget it until it's seen whole again.
      if (unburnt.size > list.length) {
        const sent = new Set(list.map((n) => n.i));
        for (const id of unburnt) if (!sent.has(id)) unburnt.delete(id);
      }
      traffic.rebuildBoxes();
    },
    // Traffic's own clear takes its townspeople with it.
    clear() {
      traffic.clear();
      taken.clear();
    },
  } satisfies SharedKind & { hide(id: number): void };
}

/** Deer, coyotes and mountain lions. */
function animals(wildlife: Wildlife): SharedKind {
  /** Animals this device hit, by id: until when (its seconds) the server's cry for that hit is left unplayed. */
  const cried = new Map<number, number>();
  return {
    name: 'animals',
    on: ['animal'],
    range: townNetRules.ranges.wild,
    pack: (near) =>
      wildlife.animals.filter(near).map((a) => ({ i: a.id, sp: a.species, k: a.kind, x: r2(a.x), y: r2(a.y), z: r2(a.z), h: r3(a.yaw), v: r2(a.speed), st: a.state, t: r2(a.timer), g: a.group.state, hp: r2(a.health), gt: r2(a.gait ?? 0) })),
    targets: (x, z, range) => wildlife.targets(x, z, range),
    predict(id, time) {
      cried.set(id, time + townNetRules.predict);
      for (const [key, until] of cried) if (until < time) cried.delete(key);
    },
    // On the server: their snorts, bites, pounces and cries, for the snapshot's events.
    drain: () => wildlife.calls.splice(0).map((c) => ({ k: 'animal', i: c.id, e: c.what, x: c.x, z: c.z })),
    // On a device: a call the server heard, from the animal as drawn here, unless this device's own hit already cried.
    heard(e, time) {
      if ((cried.get(e.i) ?? -Infinity) > time) return;
      const a = wildlife.animals.find((q) => q.id === e.i);
      if (!a || (e.e !== 'alarm' && e.e !== 'attack' && e.e !== 'hurt')) return;
      wildlife.calls.push({ species: a.species, what: e.e, x: a.x, z: a.z, id: a.id, choice: hash01(`animal:${e.i}`, e.n) });
    },
    mirror(list) {
      mirrorById(
        wildlife.animals,
        list as AnimalNet[],
        (n) => blankAnimal(n.i, n.sp as Species, n.k as AnimalKind),
        (a, n) => {
          Object.assign(a, { x: n.x, y: n.y, z: n.z, yaw: n.h, speed: n.v, state: n.st as AnimalState, timer: n.t, health: n.hp ?? a.health, gait: n.gt });
          a.group.state = n.g as Group['state'];
        },
      );
      wildlife.groups.length = 0;
      for (const a of wildlife.animals) wildlife.groups.push(a.group);
    },
    clear() {
      wildlife.animals.length = 0;
      wildlife.groups.length = 0;
      cried.clear();
    },
  };
}

/** The town's monsters. A story mission's own stay this device's, numbered below the server's. */
function monsters(system: Monsters): SharedKind {
  return {
    name: 'monsters',
    on: ['monster'],
    range: townNetRules.ranges.wild,
    pack: (near) =>
      system.monsters.filter(near).map((m) => ({ i: m.id, k: m.kind, x: r2(m.x), y: r2(m.y), z: r2(m.z), h: r3(m.yaw), v: r2(m.speed), st: m.state, t: r2(Math.min(m.timer, 1e6)), hp: r2(m.health), ...(m.windup ? { wu: r2(m.windup) } : {}), ...(m.flinch ? { fl: r2(m.flinch) } : {}), ...dollNet(m.doll) })),
    targets: (x, z, range) => system.targets(x, z, range),
    remoteId: (id) => (id < serverMonster ? null : id - serverMonster),
    // On the server: their attacks, for the snapshot's events.
    drain: () => [
      ...system.events.splice(0).map((e) => ({ k: 'monster', i: e.id, e: 'attack', x: e.x, z: e.z })),
      ...system.slams.splice(0).map((e) => ({ k: 'monster', i: e.id, e: 'slam', x: e.x, z: e.z })),
    ],
    // On a device: an attack, from the monster as drawn here.
    heard(e) {
      const m = system.monsters.find((q) => q.id === serverMonster + e.i);
      if (m && e.e === 'slam') system.slams.push({ x: e.x ?? m.x, z: e.z ?? m.z, id: m.id });
      if (m && e.e === 'attack') system.events.push({ kind: m.kind, x: m.x, z: m.z, id: m.id, choice: hash01(`monster:${e.i}`, e.n) });
    },
    mirror(list) {
      const story = system.monsters.filter((m) => m.tag);
      const have = new Map(system.monsters.filter((m) => !m.tag).map((m) => [m.id, m]));
      system.monsters.length = 0;
      system.groups.length = 0;
      for (const m of story) {
        system.monsters.push(m);
        if (!system.groups.includes(m.group)) system.groups.push(m.group);
      }
      for (const n of list as MonsterNet[]) {
        const id = serverMonster + n.i;
        let m = have.get(id);
        if (!m || m.kind !== n.k) m = blankMonster(id, n.k as MonsterKind);
        Object.assign(m, { x: n.x, y: n.y, z: n.z, yaw: n.h, speed: n.v, state: n.st as MonsterState, timer: n.t, health: n.hp ?? m.health, windup: n.wu ?? 0, flinch: n.fl ?? 0, doll: doll(1.8, n.dc, n.rd) });
        system.monsters.push(m);
        system.groups.push(m.group);
      }
    },
    // A mission's own monsters fight on here.
    local: (dt, town) => system.step(dt, town, true),
    clear() {
      for (const m of system.monsters.filter((m) => !m.tag)) system.monsters.splice(system.monsters.indexOf(m), 1);
      for (const g of system.groups.filter((g) => !g.members.some((m) => m.tag))) system.groups.splice(system.groups.indexOf(g), 1);
    },
  };
}

/** The officers on duty at the police station: always the same ones, wherever they are. */
function officers(police: PoliceForce): SharedKind {
  return {
    name: 'officers',
    on: ['officer'],
    range: townNetRules.ranges.wild,
    pack: (near) => police.officers.filter(near).map((o) => ({ i: o.id, x: r2(o.x), y: r2(o.y), z: r2(o.z), h: r3(o.yaw), v: r2(o.speed), ...(o.down > 0 ? { dn: r2(o.down) } : {}), ...(o.webbed ? { wb: r2(o.webbed) } : {}), ...dollNet(o.doll) })),
    targets: (x, z, range) => police.targets(x, z, range),
    mirror(list) {
      for (const n of list as OfficerNet[]) {
        const o = police.officers.find((q) => q.id === n.i);
        if (o) Object.assign(o, { x: n.x, y: n.y, z: n.z, yaw: n.h, speed: n.v, down: n.dn ?? 0, webbed: n.wb ?? 0, doll: doll(1.8, n.dc, n.rd) });
      }
    },
    clear() {},
  };
}

/** Today's kinds, on these systems. */
export function townKinds(systems: TownSystems) {
  return {
    people: people(systems.traffic),
    cars: cars(systems.traffic),
    animals: animals(systems.wildlife),
    monsters: monsters(systems.monsters),
    officers: officers(systems.police),
    ...(systems.dinos ? { dinos: dinoKind(systems.dinos) } : {}),
    ...(systems.baldHill ? { baldhill: dinoKind(systems.baldHill) } : {}),
    ...(systems.sealife ? { sea: seaKind(systems.sealife) } : {}),
    ...(systems.horses ? { horses: horseKind(systems.horses) } : {}),
    // Autumn's leaf piles, pumpkins, Halloween props and scares, passed on as events.
    ...autumnRelayKinds(),
  };
}

/** A horse on the wire, by its place in the roster: its state and gait. */
interface HorseNet extends EntityNet {
  st: HorseState;
  gt?: number;
}

/**
 * Horse Hill's herd (specs/44-horses.md): the server's. A horse a player rides is theirs: it
 * follows their updates at the server, is left out here, and others draw it from the rider.
 * Which horses you've tamed stays yours.
 */
export function horseKind(herd: Horses): SharedKind {
  return {
    name: 'horses',
    on: ['horse'],
    range: townNetRules.ranges.wild,
    pack: (near) =>
      herd.horses.flatMap((h, i) => (h.state === 'remote' || !near(h) ? [] : [{ i, x: r2(h.x), y: r2(h.y), z: r2(h.z), h: r3(h.yaw), v: r2(h.speed), st: h.state, ...(h.gait !== undefined ? { gt: r2(h.gait) } : {}) }])),
    targets: (x, z, range) => herd.targets(x, z, range),
    step: (dt, town) => herd.step(dt, town),
    // Those in range, as the server has them; yours (ridden here) and others' mounts are left to their riders.
    mirror(list) {
      for (const n of list as HorseNet[]) {
        const h = herd.horses[n.i];
        if (!h || h === herd.riding || h.state === 'remote') continue;
        Object.assign(h, { x: n.x, y: n.y, z: n.z, yaw: n.h, speed: n.v, state: n.st, ...(n.gt !== undefined ? { gait: n.gt } : {}) });
      }
    },
    clear() {},
  };
}

/** A sea creature on the wire: its kind, and seconds left knocked out. */
interface SeaNet extends EntityNet {
  k: SeaKind;
  dn?: number;
}

/** The bay's sea life (specs/20-water.md): the server's, around every player. */
export function seaKind(life: SeaLife): SharedKind {
  return {
    name: 'sea',
    on: ['sea'],
    range: seaRules.despawn,
    pack: (near) =>
      life.creatures.filter(near).map((c) => ({ i: c.id, k: c.kind, x: r2(c.x), y: r2(c.y), z: r2(c.z), h: r3(c.yaw), v: r2(c.speed), ...(c.down > 0 ? { dn: r2(c.down) } : {}) })),
    targets: (x, z, range) => life.targets(x, z, range),
    step: (dt, town) => life.step(dt, town),
    mirror(list) {
      mirrorById(
        life.creatures,
        list as SeaNet[],
        (n) => ({ id: n.i, kind: n.k, x: n.x, y: n.y, z: n.z, yaw: n.h, speed: n.v, target: null, timer: 0, school: null, offset: { x: 0, y: 0, z: 0 }, breath: 0, down: 0 }),
        (c, n) => Object.assign(c, { kind: n.k, x: n.x, y: n.y, z: n.z, yaw: n.h, speed: n.v, down: n.dn ?? 0 }),
      );
      life.schools.length = 0;
    },
    // Back to this device's own, which fill in around you again.
    clear() {
      life.creatures.length = 0;
      life.schools.length = 0;
    },
  };
}

/** A dinosaur on the wire. */
interface DinoNet extends EntityNet {
  sp: string;
  st: string;
  /** Young; its paddock; seconds left in its state. */
  yg?: 1;
  p: number;
  t: number;
  /** For drawing it the same everywhere: how far it has walked (its gait), seconds in its state, its stamina (0–1). */
  w?: number;
  sn?: number;
  sm?: number;
}

/**
 * A herd of dinosaurs (specs/45-mesozoic-mountain.md#dinosaurs): Mesozoic Mountain's, `dinos`,
 * or another under its own name (Bald Hill's, `baldhill`), hit and held by that name.
 */
export function dinoKind(system: Dinosaurs): SharedKind {
  const on = system.name ?? 'dino';
  return {
    name: on === 'dino' ? 'dinos' : on,
    on: [on],
    range: townNetRules.ranges.wild,
    pack: (near) =>
      system.dinos
        .filter(near)
        .map((d) => ({ i: d.id, sp: d.species, st: d.state, p: d.paddock, t: r2(Math.min(d.timer, 1e6)), x: r2(d.x), y: r2(d.y), z: r2(d.z), h: r3(d.yaw), v: r2(d.speed), w: r2(d.distance), sn: r2(Math.min(d.since, 1e6)), sm: r2(d.stamina), ...(d.young ? { yg: 1 as const } : {}) })),
    targets: (x, z, range) => system.targets(x, z, range),
    step: (dt, town) => system.step(dt, town),
    grip: (id) => system.grip(id),
    use: (id, by) => void system.feed(id, by),
    // On the server: its calls (a roar at the fence, a pack's snarls, a bellow when hit again),
    // for the snapshot's events. Footfalls every device works out for itself.
    drain: () => system.calls.splice(0).flatMap((c) => (c.what === 'step' ? [] : [{ k: on, i: c.id, e: c.what, x: c.x, z: c.z }])),
    // On a device: a call, from the dinosaur as drawn here.
    heard(e) {
      const d = system.dinos.find((q) => q.id === e.i);
      if (d) system.calls.push({ id: d.id, species: d.species, what: e.e as DinoCall['what'], x: d.x, z: d.z, choice: hash01(`dino:${e.i}`, e.n) });
    },
    mirror(list) {
      mirrorById(
        system.dinos,
        list as DinoNet[],
        (n) => blankDino(n),
        (d, n) =>
          Object.assign(d, { species: n.sp as DinoSpecies, young: !!n.yg, paddock: n.p, x: n.x, y: n.y, z: n.z, yaw: n.h, speed: n.v, state: n.st as DinoState, timer: n.t, distance: n.w ?? d.distance, since: n.sn ?? d.since, stamina: n.sm ?? d.stamina }),
      );
    },
    // The device's own come back where they started.
    clear: () => system.reset(),
  };
}

function blankDino(n: DinoNet): Dino {
  return { pack: 0, home: null, holding: null, prey: null, id: n.i, species: n.sp as DinoSpecies, young: !!n.yg, paddock: n.p, x: n.x, y: n.y, z: n.z, yaw: n.h, speed: n.v, state: n.st as DinoState, timer: n.t, since: 0, distance: 0, target: null, foe: null, stamina: 1, calm: 0, struck: false };
}

function carNet(c: NpcCar): CarNet & EntityNet {
  return {
    i: c.id,
    s: c.style,
    p: c.paint,
    x: r2(c.x),
    y: r2(c.y),
    z: r2(c.z),
    h: r3(c.yaw),
    // To 0.01 rad (0.6°), finer than shows on a car, and left out when level: a busy downtown
    // snapshot with every car in range was over its budget (tests/unit/wire-budget.test.ts).
    ...(r2(c.pitch) ? { pi: r2(c.pitch) } : {}),
    v: r2(c.speed),
    ...(c.siren ? { sr: 1 as const } : {}),
    ...(c.disabled ? { ds: 1 as const } : {}),
    ...(c.health < toughnessOf[c.style] ? { hp: r2(c.health) } : {}),
    ...(c.fire > 0 ? { fi: 1 as const } : {}),
    ...(c.burnt ? { bu: 1 as const } : {}),
    ...(c.crushed ? { cr: 1 as const } : {}),
    ...(c.webbed > 0 ? { wb: r2(c.webbed) } : {}),
  };
}

function personNet(p: Person): PersonNet {
  const dog = p.dog;
  return {
    i: p.id,
    x: r2(p.x),
    y: r2(p.y),
    z: r2(p.z),
    h: r3(p.yaw),
    v: r2(p.speed),
    l: p.look,
    gt: r2(p.gait ?? 0),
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
    ...(dog ? { d: [r2(dog.x), r2(dog.y), r2(dog.z), r3(dog.yaw), r2(dog.speed), dog.look, r2(dog.down), r2(dog.gait ?? 0)] as DogNet } : {}),
    ...(p.fallen ? { f: [r2(p.fallen.x), r2(p.fallen.y), r2(p.fallen.z), r3(p.fallen.yaw)] as [number, number, number, number] } : {}),
    ...dollNet(p.doll),
  };
}

function writePerson(p: Person, n: PersonNet) {
  Object.assign(p, {
    x: n.x,
    y: n.y,
    z: n.z,
    yaw: n.h,
    speed: n.v,
    gait: n.gt,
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
    const [x, y, z, yaw, speed, look, down, gait] = n.d;
    p.dog ??= { x, y, z, yaw, speed, look, sniff: { side: 0.8, back: 0.5, time: 0 }, down };
    Object.assign(p.dog, { x, y, z, yaw, speed, look, down, webbed: n.dw ?? 0, gait });
  } else p.dog = null;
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
    trail: null,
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

import type { DinoAction } from '../gameplay/play-dino';
// This device's side of the shared town: the server's snapshots written into the game's own
// NPC systems (so everything that draws, collides with and shoots at them works as before),
// hits this device deals predicted at once and told to the server, and the server's word on
// what the town did to you. See specs/31-multiplayer.md#one-town-for-everyone.
import { V3 } from '../physics/math';
import type { Boom, Npcs, Simulation, TakenCar } from '../gameplay/simulation';
import type { SharedTownLink, TargetRef, Town } from '../gameplay/town';
import type { NpcCar } from '../gameplay/traffic';
import type { LobbyClient } from './client';
import type { SharedKind } from './kinds';
import { townKinds, type TownSystems } from './town-kinds';
import { townNetRules, type NetTakenCar, type TownEffect, type TownEvent, type TownSnapshot } from './town-net';
import { EventLog } from './objects';

export type { TownSystems };

export class SharedTown implements Npcs, SharedTownLink {
  private time = 0;
  /** NPC cars the server blew up, for the simulation to blast this device's player with. */
  readonly explosions: Boom[] = [];
  private readonly built: ReturnType<typeof townKinds>;
  /** Every kind of thing mirrored here (kinds.ts). */
  readonly kinds: SharedKind[];

  constructor(
    private readonly sys: TownSystems,
    private readonly client: () => LobbyClient | null,
    private readonly sim: Simulation,
    extra: SharedKind[] = [],
  ) {
    this.built = townKinds(sys);
    this.kinds = [...Object.values(this.built), ...extra];
  }

  private readonly send = (e: TownEvent) => this.client()?.townEvent(e);

  private kindFor(on: string) {
    return this.kinds.find((k) => k.on.includes(on));
  }

  // ---------------------------------------------------------------------------------------
  // Mirroring

  step(dt: number, town: Town) {
    this.time += dt;
    const client = this.client();
    const s = client?.town.at(client.serverNow());
    if (!s) return;
    this.mirror(s, dt);
    // What the server's things did once, each played when its time comes, drawn as late as the town.
    this.events.add(client!.town.takeEvents());
    for (const e of this.events.due(client!.serverNow() - townNetRules.delay)) {
      // A predator's bite on another player: blood where they are (your own, your device draws).
      if (e.k === 'bite') {
        if (e.p !== client!.id && e.x !== undefined && e.z !== undefined) this.sim.sawBite(e.e, { x: e.x, z: e.z });
      } else this.kindFor(e.k)?.heard?.(e, this.time);
    }
    for (const k of this.kinds) k.local?.(dt, town, this.send, this.time);
  }

  /** The server's one-off events heard so far, each played once. */
  private readonly events = new EventLog();

  dinoAction(a: DinoAction) {
    this.send({ k: 'dino', ...a });
  }

  private lastDino = 0;
  private fallen = new Set<number>();
  private mirrorDinos(data: TownSnapshot['dino']) {
    const town = this.sim.dinoTown;
    town.food = data?.food.map((f) => ({ ...f })) ?? [];
    for (const e of data?.effects ?? [])
      if (e.id > this.lastDino) {
        town.effects.push(e);
        this.lastDino = e.id;
      }
    const f = this.sim.furniture;
    if (!f || (!this.fallen.size && !data?.fallen.length)) return;
    const next = new Set<number>();
    for (const [id, dx, dz, angle] of data?.fallen ?? []) {
      const p = f.poles[id];
      if (!p) continue;
      next.add(id);
      if (p.state === 'up') {
        Object.assign(p, { state: angle >= Math.PI / 2 ? 'down' : 'falling', fallX: dx, fallZ: dz, angle, downFor: 0 });
        f.changed.add(p);
      }
      p.downFor = p.state === 'down' ? 0 : p.downFor;
    }
    for (const id of this.fallen)
      if (!next.has(id)) {
        const p = f.poles[id];
        Object.assign(p, { state: 'up', angle: 0 });
        f.changed.add(p);
      }
    this.fallen = next;
  }

  private mirror(s: TownSnapshot, dt: number) {
    this.sim.sharedPets = s.pets ?? [];
    if (s.dino || this.fallen.size || this.sim.dinoTown.food.length) this.mirrorDinos(s.dino);
    const frame = { dt, time: this.time, clock: s.t, boom: (b: Boom) => void this.explosions.push(b) };
    for (const k of this.kinds) k.mirror((s[k.name] ?? []) as Parameters<SharedKind['mirror']>[0], frame);
    // Airplanes keep their order, so they're matched by it.
    const planes = this.sys.traffic.air?.planes ?? [];
    s.planes.forEach((n, i) => {
      const p = planes[i];
      if (!p) return;
      const state = n.st === 1 ? 'down' : n.st === 2 ? 'gone' : 'flying';
      // Seen going down and now gone: it blew up where it came down, here too.
      if (state === 'gone' && p.state === 'down') this.explosions.push({ x: n.x, y: n.y + 1, z: n.z, remote: true });
      Object.assign(p, { x: n.x, y: n.y, z: n.z, yaw: n.h, pitch: n.pi, bank: n.bk, propeller: n.pr, state });
    });
  }

  /** Leaving the shared town: the mirrored things go, and the device's own town takes over. */
  clear() {
    this.mirrorDinos(undefined);
    this.lastDino = 0;
    for (const k of this.kinds) k.clear();
  }

  /** Where a player held by the server's number `id` of what `on` names hangs, as drawn here. */
  grip(on: string, id: number) {
    return this.kindFor(on)?.grip?.(id) ?? null;
  }

  // ---------------------------------------------------------------------------------------
  // What you do to the town

  hit(ref: TargetRef, damage: number, push: { x: number; z: number }, point: V3, melee: boolean, weapon?: string) {
    const kind = this.kindFor(ref.on);
    // A story monster, say, is this device's alone.
    const id = kind?.remoteId ? kind.remoteId(ref.id) : ref.id;
    if (!kind || id === null) return;
    kind.predict?.(ref.id, this.time, ref.on);
    // Centimeters are plenty, and keep a batch of blast hits small.
    const r2 = (v: number) => Math.round(v * 100) / 100;
    this.send({ k: 'hit', on: ref.on, id, dmg: r2(damage), push: [r2(push.x), r2(push.z)], at: [r2(point.x), r2(point.y), r2(point.z)], melee, ...(weapon ? { w: weapon } : {}) });
  }

  /** Uses something in the town (feeding a brachiosaurus): the server does it. */
  use(ref: TargetRef) {
    this.send({ k: 'use', on: ref.on, id: ref.id });
  }

  obstacles(x: number, z: number, radius: number) {
    return this.sys.traffic.obstacles(x, z, radius).map((b) => {
      const car = (b as { car?: NpcCar }).car;
      return {
        ...b,
        onHit: (from?: { x: number; z: number }) => {
          b.onHit?.(from);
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

  carAt(x: number, z: number, reach: number, yaw?: number) {
    return this.sys.traffic.carAt(x, z, reach, yaw);
  }

  /** Takes a car here at once (the server confirms, or someone else got it first). */
  private take(id: number, why: 'carjack' | 'chase'): TakenCar | undefined {
    const traffic = this.sys.traffic;
    const car = traffic.cars.find((c) => c.id === id);
    if (!car) return undefined;
    traffic.cars.splice(traffic.cars.indexOf(car), 1);
    traffic.rebuildBoxes();
    this.built.cars.hide(id);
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
        case 'cop':
          // Another player hit one of your chasing cruisers (specs/31-multiplayer.md#one-town-for-everyone).
          sim.hitEscort(e.vid, e.n, { x: e.push[0], z: e.push[1] });
          break;
        case 'wear':
          // Another player hit a car of yours you left standing (specs/31-multiplayer.md#vehicles-everyone-shares).
          sim.hitOwn(e.vid, e.n, { x: e.push[0], z: e.push[1] });
          break;
        case 'bitten':
          sim.bitten(e.by, e.n);
          break;
        case 'grab':
          sim.grab({ on: e.on, id: e.id });
          break;
        case 'drop':
          sim.release(new V3(e.v[0], e.v[1], e.v[2]));
          break;
      }
  }

  /**
   * The server's answer to a take: nothing to do if it agreed. If someone else got it first,
   * it's theirs: this device's copy goes, with you out of it if you were driving it.
   */
  took(id: number, car: NetTakenCar | null) {
    if (!car) this.sim.lostCar(id, 'Someone else took that car first');
  }
}

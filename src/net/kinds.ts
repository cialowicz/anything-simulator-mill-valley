// A kind of thing in the shared town: everything the snapshots, mirroring and hit routing
// need to know about it, so a new kind is one more of these in the list (town-kinds.ts) and
// nothing else in the networking changes. The server uses one built on its town's systems,
// each device another built on its own. See specs/31-multiplayer.md#kinds-of-things-in-the-shared-town-planned.
import type { Boom, Target } from '../gameplay/simulation';
import type { Town } from '../gameplay/town';
import type { EntityNet, TownEvent } from './town-net';
import type { ObjectEvent } from './objects';

export type { EntityNet };

/** Where on its holder a held player hangs, and which way they face. */
export interface Grip {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/** What a device knows while writing a snapshot into its own systems. */
export interface MirrorFrame {
  dt: number;
  /** Seconds this device has been mirroring. */
  time: number;
  /** The town's own clock in the snapshot. */
  clock: number;
  /** Something the server blew up, to blast this device's player with. */
  boom(b: Boom): void;
}

export interface SharedKind {
  /** Its list in the snapshot: letters only, and not 't' or 'planes'. */
  readonly name: string;
  /** The `TargetRef.on` names that are its own. */
  readonly on: readonly string[];
  /** Sent to players within this, m. */
  readonly range: number;
  /** On the server: those for which `near` holds, packed for the wire. */
  pack(near: (thing: { x: number; z: number }) => boolean): EntityNet[];
  /** On a device: writes the snapshot's list into this device's system. */
  mirror(list: EntityNet[], frame: MirrorFrame): void;
  /** On a device: leaving the shared town, the mirrored ones go. */
  clear(): void;
  /** On the server: steps its own system, if nothing else does. */
  step?(dt: number, town: Town): void;
  /** What shots, swings and blasts can hit near (x, z). */
  targets?(x: number, z: number, range: number): Target[];
  /** Where a player held by the server's number `id` hangs, or null if it isn't here. */
  grip?(id: number): Grip | null;
  /** On the server: a player at `by` uses number `id` (feeds it, say). */
  use?(id: number, by: { x: number; z: number }): void;
  /** On a device, after every kind is mirrored: what happens here (your vehicle running into one). */
  local?(dt: number, town: Town, send: (e: TownEvent) => void, time: number): void;
  /** The server's number for a hit's `id`, or null if it's this device's alone. */
  remoteId?(id: number): number | null;
  /** A hit dealt on this device on number `id` of what `on` names, before the server says so. */
  predict?(id: number, time: number, on: string): void;
  /** On the server: what its things did once since last asked (a cry, a yelp), for the snapshot's events. */
  drain?(): { k: string; i: number; e: string; x: number; z: number }[];
  /** On a device: one of its events, when its time comes (`k` one of its `on` names). */
  heard?(e: ObjectEvent, time: number): void;
}

/**
 * Makes `things` match the snapshot's list by number: kept ones are updated where they are,
 * new ones made, and those no longer listed dropped.
 */
export function mirrorById<T extends { id: number }, N extends EntityNet>(things: T[], list: N[], create: (n: N) => T, apply: (thing: T, n: N) => void) {
  const have = new Map(things.map((t) => [t.id, t]));
  things.length = 0;
  for (const n of list) {
    const thing = have.get(n.i) ?? create(n);
    apply(thing, n);
    things.push(thing);
  }
}

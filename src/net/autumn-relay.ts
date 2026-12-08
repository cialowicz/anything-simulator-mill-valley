// Autumn's shared moments in the shared town (specs/52-autumn.md): a leaf pile burst, a pumpkin
// smashed, a Halloween prop broken, a haunted-house scare set off, a trick-or-treat door knocked on. The server keeps no state for
// them: it hears a player's `use`, passes it on to everyone near as an event, and each device does
// the same thing to its own copy (every device builds the same piles, pumpkins and houses).
import type { SharedKind } from './kinds';
import { townNetRules } from './town-net';

/** The `use` names autumn relays, each its own kind (its snapshot list is always empty). */
export const autumnRelayOn = ['leafpile', 'pumpkin', 'halloween', 'haunted', 'doorstep'] as const;
export type AutumnRelayOn = (typeof autumnRelayOn)[number];

type Handler = (on: AutumnRelayOn, id: number) => void;
let handler: Handler | null = null;

/** On a device: what to do when another player (or this one, echoed) used `on` number `id`. */
export function onAutumnUse(h: Handler | null) {
  handler = h;
}

function relayKind(on: AutumnRelayOn): SharedKind {
  const queued: { id: number; x: number; z: number }[] = [];
  return {
    // Snapshot list names are letters only, and differ from the `on` names' kinds elsewhere.
    name: `autumn${on}`,
    on: [on],
    range: townNetRules.ranges.people,
    pack: () => [],
    mirror() {},
    clear() {},
    // On the server: remembered until the step's events are drained.
    use(id, by) {
      if (queued.length < 64) queued.push({ id, x: by.x, z: by.z });
    },
    drain: () => queued.splice(0).map((q) => ({ k: on, i: q.id, e: 'use', x: q.x, z: q.z })),
    heard(e) {
      if (e.e === 'use') handler?.(on, e.i);
    },
  };
}

/** Autumn's relays, by kind name, for `townKinds` on the server and every device. */
export function autumnRelayKinds(): Record<string, SharedKind> {
  return Object.fromEntries(autumnRelayOn.map((on) => [`autumn${on}`, relayKind(on)]));
}

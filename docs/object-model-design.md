# Object model design (2026-11-29)

Step 2 of the unified object model. Built on the [inventory](object-model-inventory.md). Goal:
every kind of thing — people, dogs, deer, horses, dinosaurs, monsters, traffic, police, the
Apache and every other vehicle — takes damage one way, and every device shows and plays the
same actions, animation, sounds and lights at the same moment. Nothing here is built yet.

## Principles

1. **Send little, derive the rest.** The wire carries authoritative state and rare events. Animation clip and phase, footsteps, engine pitch, siren wail, flashing lights and ambient calls are worked out on each device from that state and the shared clock, by pure functions every device runs the same way.
2. **One owner per object.** Damage goes to the owner; state comes from the owner. Playing alone, the device is the owner of everything (the "host" role), so single player runs the same code.
3. **Composition, not a class tree.** A kind is a small record of parts it opts into (identity, health, action, events, presentation). The registry rejects, at compile time, a kind missing a part it needs.
4. **Migrate one kind at a time.** Each moved kind passes the conformance tests; the old path stays until its last user moves.

## Identity

- Every object has a key `kind:id`, the same on every device.
  - **Server-owned:** a number from one server counter, **never reused**. Today a respawned car or person keeps its id while becoming "someone new" (`gameplay/traffic.ts:1495`); it gets a fresh id instead. Airplanes get ids instead of array positions.
  - **Player-owned:** `owner/local` (e.g. `p3/police-chase-2`), as chase cars already are.
  - **Map-placed** (fleet vehicles, parked spots, anchored sloops, horses' roster, park cast): their fixed layout id.
- Keys are strings on the wire only where they must be; numbers stay numbers.

## Ownership

| Owner | Kinds |
| --- | --- |
| Server (host when alone) | Townspeople, dogs, traffic, officers, wildlife, monsters, dinosaurs, airplanes; later horses, sea life, parked cars and the park cast move here |
| A player's device | Their body; the vehicle they drive; their chase and roadblock; their story-mission monsters; a horse they ride |
| Server as record-keeper | Idle town vehicles: the server keeps each one's damage and resting place (no physics); a device simulates it while someone drives it or it's knocked about nearby |

- **Transfers** are explicit messages, each carrying the object's whole state, not just its position:
  - claiming a town vehicle (driver becomes owner) and releasing it (state back to the server's record: position, condition, burning, burnt, dents);
  - a chase taking a car from traffic (device becomes owner) and the chase ending (the car goes back to traffic, not just vanishing);
  - mounting and dismounting a horse.
- An owner that disconnects hands everything back to the server's record as last known.

## State: three kinds of data

| Kind | Examples | On the wire | On a device |
| --- | --- | --- | --- |
| **Continuous** | position, heading, speed, rotation | As today: poses at 15 Hz, snapshots at 10 Hz | Blended, drawn 0.15 s behind |
| **Discrete** | action (`walk`, `flee`, `lunge`, `roar`, `bucking`, `carried`, `down`, `burning`, `engine on`), flags (siren, lights, brake, gear), health share | `st` (small code) + `since` (server seconds, as an offset in ms from the message's time) + health in 1/255 steps | Switches exactly at `since`; animation phase counts from `since` on the shared clock |
| **One-off events** | bark, yelp, roar, horn, crash, door, splash, bite, hurt cry | `[id, code, t, n]` in the kind's list in the snapshot (or in the pose for player-owned objects); kept in messages for 0.5 s so a missed message doesn't lose them | Played once at `t` on the shared clock; repeats ignored by `(key, n)` |

- **Clock:** every `since` and event time is server seconds. Devices already have `serverNow()` (`net/client.ts:182`) and draw at `serverNow() − 0.15`. Alone, the device's own clock stands in.
- **Health on the wire** means a device's own prediction of a hit runs against the true number, not a made-up 100 (fixing the fake defeats in the inventory).

## Damage: one hit message

- `hit { target: key, owner, n, push, at, w, seq }`, sent with the next pose, summed per target.
- The **server routes** it: applies it if it owns the target, forwards it to the owning device otherwise (as `cop` does today). It drops a hit:
  - on a target that isn't in the owner's latest state,
  - from farther than the weapon's range (`matchRules.ranges`) plus slack, or melee beyond reach,
  - over the weapon's damage cap.
- `seq` per sender lets the server drop a repeat.
- **Each kind's `damage(points, push, from)` is its own** (vehicles wear, fire, explode; coyotes lose health and are defeated; people are knocked over with no health), but it's reached one way.
- **Collisions** become hits too: your vehicle bumping another player's police car, or their car, sends a hit with the impact's points, like a crash on your own.
- **Prediction:** the hitting device shows the hit at once (as today for people), against the true health, until the owner's state arrives (0.6 s).
- **As built (2026-11-30):** one route per kind of owner. Hits on the server's things go as town events (`hit`, routed by kind, predicted). Hits on what another player's device runs (them in a match, their chasing cruiser) go as one `hit` message the server checks per target and passes on (it replaced `pvp` and `cop`). Collisions (`struck`, `bump`, `crush`) stay their own: they carry velocities and different rules.

## Presentation: derived, same everywhere

- **Each kind has a pure `present(state, now)`** → `{ clip, phase, loops, lights }`:
  - `clip`: which animation (walk, run, lunge, roar, flop, sit…).
  - `phase`: `frac(seed + (now − since) × rate(speed))`, with `seed` from the key, not creation order (today's `Animator` seed `peopleMade++ % 97`, `engine/actors.ts:807`). Gait stays locked to the shared clock while the action holds, softly corrected toward it when speed changes.
  - `loops`: sounds that play while a state holds (engine, siren, fire roar, rotor), with pitch from state.
  - `lights`: headlights, brake lamps, beacons (phase from `now`), nav lights (off when crashed).
- **Ambient sounds without bandwidth:** a server-owned object's bark, growl, howl or snort comes from `hash(key, floor(now / period)) < chance` on every device, so all devices pick the same moment and the same object with nothing sent. Events are only for what the simulation decides (a bite, a hit, a horn).
- **Variants:** which recording and what pitch come from `hash(key, event n)`, not `Math.random` (`audio/samples.ts:197`).
- **Lint:** `Math.random` is banned in `src/engine`, `src/audio` and presentation code. A purely local effect (rain drops, smoke puffs) is allowed with a reason comment.
- **Hero-relative behavior** (waving, looking at you) aims at the nearest player, so everyone sees the same person waved at.

## Size

- Adding `st`, `since` and health is about 6–10 B per object: a downtown snapshot goes from ~21.3 KB to ~22.5 KB (~10/s). Events are rare and small. Device messages stay under the 3900-character pose budget, with events kept ahead of shots when cutting.
- Not in scope: delta-compressing snapshots, which would cut the ~210 KB/s per player most. Noted for later.

## Registry

```ts
interface ObjectKind<T> {
  name: string;                       // its list in the snapshot
  key(t: T): number | string;
  owner: 'server' | 'player';
  health?: { of(t: T): number; damage(t: T, points: number, push: Push, from: Point): void };
  action: { of(t: T): { st: number; since: number } };
  events?: { drain(): ObjectEvent[] };
  present(state: WireState, now: number): Presentation;
  // as SharedKind today: pack, mirror, targets, range
}
```

`SharedKind` (`net/kinds.ts`) grows into this; the compiler rejects a kind missing a required part.

## Tests (step 3, written before the code)

1. **A hit lands once:** a hit on each migrated kind changes its health or action exactly once on its owner, and not from out of range, on a target the owner doesn't have, or over the weapon's cap.
2. **State agrees:** after a hit, every device's mirror shows the owner's health and action within one snapshot.
3. **Randomized agreement:** two devices fire, blast and bump at random for 30 s of game time; at the end every object's health and action agree everywhere.
4. **Same fingerprint:** two devices fed the same messages produce the same per-object fingerprint every frame: action, clip, phase (within 0.05), loops playing, lights.
5. **Size:** the largest realistic snapshot and pose stay within their budgets.
6. **Lint:** `Math.random` fails the lint in presentation code.

## First three kinds (step 4)

| Kind | Why | Proves |
| --- | --- | --- |
| Another player's police | Player-owned | Hits and **bumps** routed to a device; siren, lights and engine derived; dents and leaving sent |
| Dogs | Server-owned, simple | Barks derived from the shared clock, yelps as events, gait locked, the owner-freeze bug gone |
| A dinosaur | Server-owned, complex | Roar and attack as action state, stride locked, bites as events, stamina on the wire |

Then stop, measure, and list what's left to move.

## Decisions (2026-11-29)

1. **Ambient sounds come from a shared hash** of the object's key and the shared clock: nothing sent, the same everywhere.
2. **Waves and look-at aim at the nearest player**, so everyone sees the same person waved at.
3. **The server keeps idle town vehicles as records** (damage and resting place), handed over in full on claim and release; physics only near players.

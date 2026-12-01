# Object model inventory (2026-11-29)

Step 1 of the unified object model: how every kind of thing in the game takes damage, who
simulates it, what reaches other devices, and what makes two players side by side see or hear
something different. Traced through the code (file:line, `src/` unless marked) and measured on
the real map. Nothing here is changed yet.

## Measured on the wire

The server's town on the real map with two players downtown, after 30 s (in-process, `TownHost`):

| Message | Size | Rate | Per player |
| --- | --- | --- | --- |
| Town snapshot (server → device) | 21.3 KB: 68 cars × 98 B, 113 people × 80 B, 46 animals × 113 B, 3 airplanes | 10/s | **~210 KB/s** down |
| Pose on foot (device → server → everyone) | 183 B | 15/s | 2.7 KB/s up, relayed to every other player |
| Pose driving (damage, siren, turret) | 247 B | 15/s | 3.7 KB/s |
| Pose driving + 4 shots + 4 chase cars | 1.5 KB | bursts | |

- Device messages are capped at 4096 B by the server (`server/lobby-server.ts:42`), counted in JS string length by the client (`net/outbox.ts:29`). Snapshots have no cap.
- Poses, shots and chase cars go to everyone with no distance filter; NPCs only within 900 m (cars), 420 m (people), 600 m (animals, monsters, dinosaurs) (`net/town-net.ts:16`).
- Adding per-object action state (`state` + `since`) costs about 6–10 B per object; one-off events cost more each but are rare. The snapshot, not the pose, is where size matters.

## Who simulates what

| Who | What |
| --- | --- |
| **The server** (shared town) | Townspeople and their dogs, traffic cars and buses, station officers, wildlife, monsters (but story missions' are the device's), dinosaurs, the three town airplanes, shared values, match score |
| **One player's device** | Their own body and vehicle (damage `cd/fi/bt/dn` in the pose), their rockets, their police chase and roadblock, their offenses, their ridden horse, story-mission monsters |
| **Every device separately** | Horses (seed 44), sea life (seed 12), parked cars, the anchored sailboats, the park cast (Officer Brooks), story characters and activity givers, street furniture |

Identity: NPC ids come from one counter on the server and are **recycled** when a car or person respawns somewhere else (`gameplay/traffic.ts:1495–1512`); airplanes are matched by **array index**; fleet vehicles by layout id; chase cars by `owner + vid`.

## The inventory

Damage → how it's hurt. Sent → what reaches other devices today. Drawn from → whether animation, sound and lights come from shared state or this device's own.

### People

| Kind | Damage | Who | Sent | Animation | Sounds | Differs side by side |
| --- | --- | --- | --- | --- | --- | --- |
| Townsperson | Knocked over (rag doll, 3 s; 2 s melee), webbed, carried and thrown; no health (`traffic.ts:1131`) | Server | 21 fields: position, heading, speed, look, down, webbed, panic, held, bench, dog, rag doll points (`town-net.ts:65`) | Walk phase, idle sway and glances from an `Animator` seeded by creation order (`engine/actors.ts:807`); waves and look-at aim at *this* device's hero (`actors.ts:1580`) | Hurt/startled cries made where the sim runs (`traffic.ts:1044`) | Steps out of sync; each player sees them wave at *them*; only the hitter hears the cry; rag dolls step at 10 Hz (not blended); carried people look like they're walking |
| Dog | Knocked over 2 s, webbed, carried; owner panics (`traffic.ts:1266`) | Server | `d` = position, heading, speed, look, down (+ webbed) | Speed/down/wag; sit-and-sniff from a local timer (`engine/animals.ts:161`) | Yelp where hit; ambient barks rolled with `Math.random` on each device (`engine/game.ts:1310`) | Different dogs bark at different times; only the hitter hears the yelp; **hitting a dog freezes its owner 0.6 s then snaps** (`net/town-kinds.ts:63`) |
| Cyclist | As townsperson; bike lies at 82° | Server | As townsperson + `f` | Pedals from speed; wheel spin local | None | Minor |
| Station officer | Knocked over, webbed, carried (`gameplay/police.ts:364`) | Server | Position, heading, speed, down, webbed, rag doll | As townsperson | **No cry when hit, even alone** | Hitter sees them snap upright (no prediction) |
| Story character, activity giver | Not hittable | Each device | Nothing | Face/wave at this device's hero; "!" from this device's progress | Biscuit's bark on a local timer | Each player sees them face *them*; different "!" |
| Park cast (Brooks) | Not hittable | **Each device**, around its own player | Nothing | — | Brooks' darts heard only locally | Each player has their own Brooks in a different place; **N players = N Brookses darting the shared dinosaurs** |
| Another player on foot | Their device (tumble, hurt; matches) | Their device | Pose: position, gait, air/swim/dive, weapon, aim, rag doll, emote, reload… | From the pose; tumble seed not sent (others use seed 1) | Only their shots, swings, blasts, honks | **No footsteps, grunts, splashes or swim strokes** for others; tumbling limbs differ |

### Animals and creatures

| Kind | Damage | Who | Sent | Animation | Sounds | Differs side by side |
| --- | --- | --- | --- | --- | --- | --- |
| Deer, fawn | Knocked down 2 s; flee (`gameplay/animals.ts:315`) | Server | Species, position, heading, speed, state, timer, group (`town-net.ts:96`) | State/speed shared; gait phase and grazing glances seeded by creation order (`engine/animals.ts:45`) | Snort on alarm: **server only, never heard** (`animals.ts:395`); hurt cry only by the hitter | Legs out of step; snorts silent |
| Coyote, lion | Health 40/120, defeated at 0, group flees (`animals.ts:254`) | Server | As deer; **not health** (mirrors 100) | As deer | Bite, pounce: **never heard** (`animals.ts:494, 526`); night howl rolled per device (`game.ts:1314`) | Attacks are silent; howls differ |
| Horse | Knocked down 2 s; bolts from shots; never hurt (`gameplay/horses.ts:466`) | **Each device** (seed 44); a ridden one by its rider | Only a ridden horse: herd index + speed (`engine/remote-players.ts:545`) | Others see a ridden horse as `remote`: never bucking or wary | Hoofbeats and snort/whinny only for your own ride; voice uses `Math.random` (`gameplay/horse-voice.ts:14`) | Unridden horses wander apart; a bucking horse looks calm to others; remote rider silent |
| Monster | Health with weapon multipliers; knocked down; defeated; slimes split (`gameplay/monsters.ts:233`) | Server (story waves: the device) | Kind, position, heading, speed, state, timer, rag doll; **not health** | Gait seed by creation order; slime wobble from local time (`engine/monsters.ts:71`) | Attack sound: **server only, never heard** (`monsters.ts:556`); ambient growls `Math.random` per device (`game.ts:1299`) | Different growls at different times; claws silent; **a hit runs a fake defeat (health 100) whose slimes vanish next frame** |
| Dinosaur | Stamina → asleep (for good from the gunship); flees or turns on its foe (`gameplay/dinosaurs.ts:787`) | Server | Species, state, phase, timer, position, heading, speed, yaw; **not stamina** (mirrors 1) | State/speed shared; stride and idle timers `Math.random` (`engine/dinos.ts:16, 19`) | Voices from the renderer on state changes (heard everywhere); the sim's own calls thrown away (`game.ts:1307`); T. rex footfalls from distance walked here | Roars line up; strides and footfalls don't; bite blood shows to others only once the victim is knocked out (`gameplay/simulation.ts:4430`) |
| Sea life | Knocked out 15 s (new today) | **Each device** (seed 12) | Nothing; a hit (`ref.on = 'sea'`) matches no shared kind and is dropped | Wiggle time from local clock | None | Entirely different fish and sharks |

### Vehicles

| Kind | Damage | Who | Sent | Motion, lights | Sounds | Differs side by side |
| --- | --- | --- | --- | --- | --- | --- |
| Vehicle a player drives | Wear → fire → explode; dents; crashes; crushed; sunk (`gameplay/simulation.ts:3605, 4104, 4200`) | Driver's device | 15 Hz pose: model, paint, position, rotation, speed, throttle, steer, siren, ramp, gear, turret, sail, condition, burning, burnt, dent count; dents and horn as one-off effects (`engine/remote-players.ts:133`) | Others: wheels at rest (no suspension), rotors spin at a **constant rate even landed or burnt** (`remote-players.ts:325`), propeller from speed not engine, brake lamps guessed from slowing, headlights always on at night, nav lights on even when crashed | Others hear engine (from throttle), horn, siren. **Not** its turret motor, crashes, doors, splash, gear horn, fire roar; every aircraft is one generic drone | Most motion details and every sound but engine/horn/siren |
| Idle town vehicle (fleet, incl. the 14 anchored sloops) | As above | **Each device has its own copy**; a driver "claims" it (`net/lobby.ts:264`) | On release, only its last position and rotation (`lobby.ts:281`) | Boats bob on each device's own wave clock | — | **A car you wreck comes back pristine for the next driver**; shots and blasts damage each device's copy separately; an empty plane after a bail-out crashes in different places |
| NPC traffic car / bus | Health → fire → explode; crushed; bumps only stun; no dents, no crash damage (`gameplay/traffic.ts:1376`) | Server | Style, paint, position, heading, pitch, speed, siren, stalled, fire, burnt, crushed, webbed (`town-net.ts:42`); **not health** | Wheel spin only (no steering); brake lamps from speed; beacon phase local | Engine guessed from speed; **NPC horns never sent** (`traffic.ts:1885, 2065`) | Horns silent; a mirror's predicted health drifts; two players can carjack the same car |
| Town airplane | Health → dives → explodes → back in 60 s (new today) | Server | Position, heading, pitch, bank, propeller, state; matched by index | Nav-light flash local; smoke drift from a stale fall velocity | Generic drone | Minor |
| Another player's police chase / roadblock | Shots and blasts via `cop` (new today) | Owner's device | Pose in `es` (first thing cut when a pose is too big) | Beacon phase local | Siren heard; **engines silent** | **Bumping one does nothing and is no offense** (`engine/remote-fx.ts:149`); dents never sent; a retired cruiser vanishes for others within 1 s while its owner still sees it; the server's traffic ignores cruisers |
| Parked car | Woken real by distance or a hit (new today); local damage | **Each device** | Nothing | — | — | **Someone driving one leaves the scenery copy in place on everyone else's screen**, plus the moving car |
| Another player's own vehicle as a target | Outside a match: can't be shot. In a match: hits hurt the player, never the vehicle (`gameplay/match-play.ts:96`) | Their device | — | — | — | Collisions damage only your own side |

## Bugs found on the way

| Bug | Where | Effect |
| --- | --- | --- |
| **Server memory leak**: sound and event queues are filled by the server's town but only emptied by a device's sound or story code | `traffic.honks`, `monsters.events`, `monsters.defeats`, `monsters.arrivals`, `dinos.calls` (no cap); `server/` never drains them | The LAN server's memory grows for as long as it runs |
| Dog hit prediction keys on the owner's id | `net/town-kinds.ts:63` | Owner and dog freeze 0.6 s, then snap |
| No hit prediction for officers | `net/town-kinds.ts:219` | Hit officer snaps upright until the server's rag doll arrives |
| Mirrored health/stamina are made up (100, 1) | `town-kinds.ts:462, 476, 268` | A device's local hit runs against wrong numbers: fake defeats, slime splits, sleeps for a frame |
| Rag doll heights differ server vs mirror (1.3/1.72 vs 1.2/1.75) | `town-kinds.ts:341`, `traffic.ts:1136` | Slight doll mismatch |
| Each device runs its own park cast | `engine/park.ts:105` | N players' Brookses all dart the same shared dinosaurs |
| Server-made sounds never sent | cries, calls, monster attacks, NPC honks | Most creature and NPC sounds are silent in the shared town, or heard only by the hitter |
| Released town vehicles lose their damage | `net/lobby.ts:281` keeps only position | A wreck comes back pristine for the next driver |
| Bumping another player's police car: no damage, no offense | `engine/remote-fx.ts:149` (no `onHit`, no police flag) | Free rams |
| A driven parked car is drawn twice for others | no `vid` for parked cars (`remote-players.ts:142`) | Ghost scenery copy |
| Remote helicopter rotors always spin | `engine/remote-players.ts:325` | Landed or burnt Apaches spin their rotors for others |
| NPC car mirror health never reset | `net/town-kinds.ts:122` | Local predictions drift |

## What makes screens disagree, by cause

1. **Sounds made where the simulation runs.** In the shared town that's the server, which plays nothing and sends nothing. Fix: one-off events in the snapshot.
2. **Random rolls on each device.** Barks, growls, howls, horse calls, sample variants and pitch (`game.ts:1299, 1310, 1314`; `audio/samples.ts:197`; `horse-voice.ts:14`). Fix: seeded by object id + shared clock, or made on the server as events.
3. **Animation phase from local counters.** Animator seeds by creation order, local timers for gait, idle, wobble and stride. Fix: seed by object id, phase from `since` on the shared clock.
4. **Action state not sent.** Carried, bucking, attacking, health/stamina. Fix: `state` + `since` per object.
5. **Whole kinds run on every device.** Horses, sea life, the park cast, parked cars and the idle fleet (incl. its damage). Fix: move to the server or give each an owner, and carry full state on release.
6. **Motion and lights guessed for others.** Rotors, propellers, brake lamps, headlights, nav lights and beacons are inferred or run on local timers; remote vehicles make only engine, horn and siren sounds. Fix: send the few real flags (engine on, brake, lights) and derive the rest from state + shared clock.
7. **Hero-relative behavior.** Waves and look-at aim at the local hero. Acceptable, but should aim at the *nearest player* so everyone agrees.

A shared clock exists already: every device has `serverNow()` (`net/client.ts:182`) with draw delay 0.15 s, accurate to LAN latency. The town's own clock `t` rides in every snapshot.

## Status after the first three kinds (2026-11-29)

Moved onto the object model ([design](object-model-design.md)):

| Done | What changed | Tests |
| --- | --- | --- |
| Server events | Cries and dog yelps (and bites) go out with snapshots for 0.5 s, played once everywhere; a device's own predicted hit isn't played twice | `objects.test.ts`, `object-events.test.ts` |
| Ambient calls | Dog barks, monster growls, coyote howls from key + shared clock | `objects.test.ts`, `dog-sync.test.ts` |
| Dogs | Gait phase sent and eased onto; seeded by id; blended between snapshots; owner-freeze bug fixed | `dog-sync.test.ts`, `object-events.test.ts` |
| Dinosaurs | Walked distance, time in state, stamina sent and blended; pose, calls and footfalls from them + shared clock; bites seen by everyone | `dino-sync.test.ts`, `object-events.test.ts` |
| Other players' police | Shots, blasts and **rams** damage them (an offense); lights on the shared clock; engines heard; leaving cruisers kept until gone | `escort-hits.test.ts` |
| Lint | `Math.random` banned in `src/engine`, `src/audio` | lint |
| Server leak | Unplayed sound/event queues emptied each step | `town-host.test.ts` |

Size: a busy downtown snapshot went from 21,317 to 21,384 characters.

Second round (2026-11-30): wildlife and monster sounds as events, with their health on the wire (`df5e7f3`); townspeople's walk cycle sent and eased onto, and townspeople and story characters noticing the nearest player (`5151b6f`); town vehicles kept by the server with their damage, worst-only for idle damage, home after 10 minutes untouched (`df9ca9e`).

Third round (2026-11-30): sea life (`db668bb`) and Horse Hill's herd (`8e2e9fd`) run on the server; the park cast is one for everyone, each companion with one player whose device runs them.

Fourth round (2026-11-30): vehicles' brake pedal, rotor spool, engine and lights sent instead of guessed (`8b7be12`); the same recording and pitch everywhere for shared things' sounds (`ec60411`); hits on other players' things in one message.

Fifth round (2026-11-30): traffic cars' health (`2ff5ca7`); other players' crashes and ridden horses' calls and hoofbeats (`fe68be3`); dinosaurs' walked distance counted once (a bug from the first round, `6f22500`); dinosaurs' calls while hunting and fighting, heard at all for the first time, and wild animals' gait (`eefd854`).

A fresh audit of the code (2026-11-30) found what's still different between two players side by side:

| Priority | What | Where |
| --- | --- | --- |
| ~~High~~ done | Another player's own car, a car they carjacked, or a parked car they drove vanishes for everyone else once they get out; a driven parked car also leaves its scenery copy behind | own vehicles kept by the lobby (`own`, `m`, `pt`), parked cars are town vehicles by spot |
| ~~High~~ done | The park storm's lightning, thunder and silhouettes come at different moments on each screen | strikes from the shared clock (`gameplay/storm.ts`) |
| ~~Medium~~ done | Other players' footsteps, hurt grunts, splashes, swim strokes, jet pack, landing thuds, eye beam, bullet impacts and their burning vehicle's roar are heard only by them | `gameplay/others-heard.ts`, pose `hn` |
| Accepted | Others' shots, explosions and swings play a random recording of the right weapon on each screen (the user is fine with that: the kind matches) | `audio/sound.ts` |
| Medium | Traffic cars' horns are never sent (silent in the shared town) | `gameplay/traffic.ts:1903, 2083` |
| Medium | Walk cycles of monsters, station officers, the park cast and other players on foot aren't sent; idle sway, glances and waves (each screen's own "greeted") differ | `engine/monsters.ts:75`, `engine/police-actors.ts:34`, `gameplay/animation.ts:402` |
| Medium | Grazing heads and tail swishes run on each screen's own timers | `gameplay/animal-motion.ts:252, 317` |
| Medium | Knocked-over street furniture and felled trees are each screen's own | `engine/game.ts:1251, 1595` |
| Low | Rag dolls step at 10 Hz (not blended); cyclists' pedals; traffic cruisers' beacons and every nav light's phase; sea life wiggle; slime wobble; a dog sitting; brush fires; waves and boat bob on each screen's clock; one airplane drone for every aircraft | various |

Browser tests: the two-player browser suite couldn't be run reliably on this machine under load (see the session notes); the new behavior is covered by in-process two-device unit tests. CI runs the browser suite on push.

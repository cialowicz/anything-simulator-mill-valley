# Health, bailing out, and carjacking

**Status** — Approved and implemented

Your character can get hurt now. Jump out of a speeding car and you tuck and roll, or flop down the road like a rag doll. The faster you were going, the more it hurts. Health creeps back while you rest. Walk up to any slow or stopped car in traffic and take it. Most drivers stop when you step in front of them, some steer around you, and once in a while somebody floors it.

## Health

- You normally have 100 health, shown as the bar labeled **Health** in the top-left panel. In a vehicle you drive, the vehicle's [condition](14-car-damage.md#condition) is the bar labeled **Vehicle** just above it, so the two are never mixed up. A red flash shows each hit.
- Health normally regenerates at 1.5 per second once you have gone 5 seconds without getting hurt.
  A [pet cat](79-pets.md) raises the maximum to 125 and halves the current character's healing delay.
  The bar and first-aid kits use the same maximum.
- What hurts, with speeds in m/s:

| Cause | Damage |
| --- | --- |
| Bailing out of a car faster than 4 m/s | 0.45 × (speed − 4)² |
| Getting hit by a car faster than 3 m/s | 0.45 × speed² |
| Crashing a car into a wall or vehicle faster than 8 m/s | 5 × (impact − 8) |
| Crashing an airplane | 30 |
| Landing from a fall faster than 9 m/s, or slamming into a wall while tumbling faster than 6 m/s | 6 × (speed − limit) |

- For 1.5 s after a hit, only a harder hit counts, and only for what it adds. One crash counts once, but a scrape doesn't shield you from the bus that follows it, and a car still knocks you down. Waking up, or being helped up, keeps you safe from everything for those 1.5 s.
- At 0 health you are **knocked out**: on foot you fall where you stand as a rag doll, and any vehicle you were in stays where it is. After 3 s you wake up on the starting sidewalk with full health. In co-op with friends in the game you stay down for 30 s so one can [help you up](31-multiplayer.md#helping-each-other-up).

## Getting out at speed

- In any moving vehicle including a passenger seat, [tap **E** twice within 450 ms](72-flight-effects.md). Once stopped, press it once. You leave by the driver's door, or by the other door if that side is blocked. You carry the car's velocity plus a small push away from it.
- Below 4 m/s you simply step out. Faster, you **ragdoll**: you tumble end over end with your limbs flailing, and slide to a stop. The same goes for falling off a bike or a horse, and for landing a parachute too fast. (There used to be a tuck and roll from 4 to 11 m/s, one rolling ball, but on a hill it rolled on to the bottom. Only a raptor's shove still rolls you, and that ball stops on a slope too.)
- Being hit by a car faster than 3 m/s knocks you down as a jointed [rag doll](34-ragdolls.md), at any speed.
- A tumble has real motion. You fall under gravity, bounce off the ground, slide with friction, and get pushed off walls and trees. A ragdoll is a jointed body of 16 points (see [rag dolls](34-ragdolls.md)). Once it has settled, you get back up over one second, facing your direction of travel. You can't walk while tumbling, and the camera follows in third person.
- **Getting up sooner.** A tumble lasts 4 s at most, even sliding down a steep hill: then you stop where you are and get up. After its first second, once you've slowed under 2 m/s, pressing a move key (W, A, S, D) or Space gets you up at once. Knocked out, you still wait to wake.
- A ragdoll rolls onto its back or front before it comes to rest. It doesn't stop propped up on one side.
- No hand, foot or head sinks into the ground during a tumble or while getting up. The drawn body is raised just enough that every limb end clears the ground under it.
- **Stepping out sets the parking brake.** Leave a car below 4 m/s (stopped, or still rolling slowly) and you put the brakes on as you go: it stops within a couple of meters and stays put, even on a 40% hill. Only a slope too slippery for its tires to hold (ice) lets it slide. A car parked with its brakes on that's barely creeping counts as stopped, because the tires' friction eases off near a standstill and would otherwise let it creep down a steep hill for good.
- Bail out faster than that and nobody is driving the abandoned car. It coasts and slows gently, and rolls downhill if it's on a slope.
- Airplanes still need to be stopped on the ground before you get out. A crashed airplane always lets you climb out of the wreck. To reset it, climb back in and press **Delete**.

## Carjacking

- On foot, come within 3 m of the driver's door of an NPC car going 3 m/s or slower. The prompt shows **E · Take the Sedan**, or whatever the car is.
- Pressing **E** puts you in the driver's seat at the car's current speed and in its own color. The driver jumps out, shouts "Hey, that's my car!", and walks off along the sidewalk. Traffic soon replaces the car somewhere else.
- A taken car is set down on the road it was driving on, even beside a bridge overhead. **Delete** puts it back there the same way.
- A taken car becomes one of your vehicles. It stays where you leave it, you can get in and out like any other, and **Delete** returns it to where you took it. Up to eight taken cars stick around, counting cars [thrown out of traffic](06-living-town.md#traffic) in crashes. One more clears out the farthest one you aren't in.

## How drivers react to you

Every NPC driver has a temperament, picked when the car appears:

| Temperament | Share | When you or your parked vehicle block the lane |
| --- | --- | --- |
| Cautious | 60% | Stops and waits, keeping at least 5 m back. |
| Bold | 30% | Slows to 4 m/s, swerves around you with at least 1 m to spare, then returns to the lane. Bold drivers also swerve around pedestrians, but never around other NPC cars. |
| Reckless | 10% | If you're on foot within 15 m ahead, they speed up and drive into you. After hitting you, they drive on as if they were cautious. |

## More lifelike movement

People have knees and elbows now. Arms and legs are each split into two segments that bend at the joint.

- **Walking and running:** the stride lengthens and quickens with speed. The knee bends on the swing forward. Arms swing opposite the legs, with elbows bent more when running. The body bobs twice per stride, and you lean forward when running, with a little hip twist. Walking backwards plays the stride in reverse.
- **Standing:** a gentle breathing sway with relaxed arms.
- **Jumping:** knees tucked and arms raised in the air, then a short squat on landing. A long fall flails the arms.
- **Swimming:** arm strokes and kicking legs.
- **Tumbling:** a tight ball for a tuck and roll, or loose flailing limbs for a ragdoll. Getting up blends from lying down to standing.
- Pedestrians use the same walk cycle. [Body animation](33-animation.md) adds the loose idle, crossfades between poses and how weapons are held.

## Who's aboard

Passengers can't be seen inside a car, so while anyone but you is riding, the vehicle panel (top left) lists them under **Aboard**, each with a colored dot: a taxi fare or the ambulance's hiker, seaplane tourists, Biscuit, your police recruits, Mesozoic Mountain's [Dr. Vance, Jamie and Officer Brooks](45-mesozoic-mountain.md#the-people), and the story's riders. In [multiplayer](31-multiplayer.md#riding-together), other players are listed too, in their player colors: driving, everyone riding in your vehicle; riding along, the driver (marked *driving*) first, then the other passengers. On foot there's no list.

## What E does

<a id="what-e-does"></a>In a vehicle, **E** gets you out, except under a time trial or rally stage's start gate, where it [starts the race](24-activities.md#time-trials) and the prompt says so.

On foot, **E** does one thing at a time, the first of these that applies, and the prompt always names that same thing: open your parachute while falling; get off the horse you're riding; come out of a shelter; help up a friend lying within reach; the island story's action; go into a shelter nearby; talk to someone; strap on a jet pack; visit a shop; mount a horse; take, enter or board the nearest vehicle, or ask an officer along; feed a brachiosaurus. The key and the prompt read the same list (`eAction`), so they can't drift apart: on horseback beside a barber's, the prompt says **E · Get off**, and E does.

Where two are within reach, the nearer wins over the list's order in these cases, so E does what you're standing at:
- Talking to someone and a vehicle's door, a jet pack or a gear rack: the nearer wins (as before).
- What the season or a giver adds by name with a place of its own (Birch, Hal, the autumn bike racks) goes before a person or a jet pack when it's nearer, and steps aside for a nearer vehicle door (`extraAction`'s `distance`). Before, an autumn bike rack's **Ride** won within 4.5 m of it even standing at a hang glider's door at Gardner's east launch or Mayor's Lookout, and Wren won over a nearer Birch.
- At the Bolinas farm stand, Farmer Dale, starting the haul at the scale and starting it at the stand: the nearest (`standOffer`). Before, Dale came first.
Offers with no place of their own (Santa's rescue, a lost hiker) keep their turn in the list. Measured over every fixed E target on the map (372, December 2026), these were the only places where E picked something farther than another target in reach; elsewhere two or more overlap only in rows of vehicles, where the nearest door already wins.

## Being put somewhere

Whenever the game moves you rather than you moving yourself (getting out of a vehicle, a ride's end or a jump from it, the start sidewalk, being blown out, a match's start, a knockout's slump and waking up, being grabbed, a shelter, climbing aboard a boat's deck from the water, the cell when busted and its door when let out), you start standing at rest: not falling, under a canopy, swinging or flung, flying, on a jet pack, gliding or on a grapple, tumbling, lying or getting up, crouched, sliding on ice, on skis or skates, aboard a boat, or helping or being helped up. Fast travel and a match's start (`Simulation.place`) also lower the binoculars. Anything Mr. Hangreen holds over his head drops where it is, except climbing aboard a deck. Each move then adds what it needs, such as swimming out of a door into the water or falling from a ride in the air. One list of those states (`walkerAtRest` in `src/gameplay/simulation.ts`) and one way of placing you (`placeWalker`) carry this out.

## Acceptance checks

These checks are unit tests in `tests/unit/player.test.ts`, `tests/unit/animation.test.ts`, and `tests/unit/traffic.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Being put somewhere (`walker-resets.test.ts`) | With every passing state set at once, a match's start, waking up, getting out, being blown out (tumbling, nothing else), the bust (with a held car let go) and a shelter in and out each leave you at rest, and you can walk off after. |
| Damage and recovery | Damage follows the table, respects the 1.5 s grace period, and regenerates only after 5 s. Within the grace a 40-point hit after a 5-point one costs 35 more, and a 15 m/s car just after a scrape still knocks you down (`player.test.ts`, `player-collisions.test.ts`). At 0 health the player wakes on the start sidewalk with 100 health after 3 s. |
| Bail out | Leaving a car at 2 m/s steps out unharmed. At 8 m/s you ragdoll with 7 damage. At 20 m/s you ragdoll with 115 damage, which knocks you out. The car keeps coasting. Each tumble comes to rest and you get up with control restored. |
| Parking brake (`player.test.ts`, `car-physics.test.ts`) | Stepping out of a car rolling at 0, 1 or 3 m/s on flat ground or a 15% or 30% slope, it stops within 2 m and stays still. Every four-wheeler left with its brakes on holds on a 30% and a 40% grade for 30 s and falls asleep, and slides on a 30% icy one. |
| Bail out on a hill (`player.test.ts`) | Thrown downhill at 6–14 m/s on slopes up to 70%, you're up within 5 s (4 s down, 1 s rising) and within 40 m. A raptor's shove (a tuck) on a 35% slope stops too. Pressing W once you've slowed gets you up before the body would have settled; pressed in the first second, it doesn't. |
| Tumble physics | A tumbling body stays above the ground, can't pass through a wall, and slows to a stop on flat ground. A ragdoll ends lying flat, with both its head-to-hips line and its shoulder line within 20° of level. A car hit at 5 m/s is a ragdoll, which settles before you get up. |
| Limbs clear the ground | The posed skeleton puts a standing body's soles at its feet and head at its height. A thigh raised 90° puts the foot in front. A body lying sunk into flat or sloped ground is raised until every contact point is above the ground beneath it. |
| Players aboard (`seats.test.ts`) | Driving, the Aboard list names every player seated in your vehicle, front seat first. Riding along, it names the driver first as *(driving)*, then the other passengers, never you. On foot, or with no one else aboard, it's empty; a driver who left still leaves the passengers listed. |
| Labeled bars (e2e, `14-car-damage.spec.ts`) | In the Maluch the **Vehicle** bar reads 100%; after the wall it reads the car's condition and turns amber or red, the speed panel doesn't mention condition, and after **Delete** it's back to 100%. |
| Crashed aircraft | After an airplane crash, **E** leaves the wreck on foot. Climbing back in and pressing **Delete** resets it. |
| The nearest wins (`simulation.test.ts`, `bolinas.test.ts`) | A seasonal offer 1 m off with the Maluch's door under your feet: E takes the car; 0.5 m off, 2 m from the door: the offer; one with no distance still goes before the door. With someone to talk to 2 m off, an offer 3 m off waits and one 1 m off goes first. At the farm stand: just in front of the counter, Dale; beside the scale, the haul there; behind the counter by the stand's middle, the stand's haul; 20 m off, nothing. |
| What E does (`horses.test.ts`) | On horseback beside a barber's, E's action is getting off, and E gets you off without visiting the shop; off the horse beside it, E's action is the visit, and E visits. |
| Carjacking | Next to a stopped NPC car, the prompt names it. **E** turns it into a playable car with the same style, paint, position, and speed. The NPC car leaves the traffic list, a pedestrian appears beside it, and traffic refills. A seventh taken car removes the oldest. |
| Driver temperaments | With the player in the lane, a cautious car stops at least 5 m back. A bold car passes with at least 1 m of clearance and keeps going. A reckless car hits the player, who tumbles and takes damage. |
| Animation | Legs swing in opposite phase. Knees only bend backward and elbows only forward. Running swings wider and leans farther than walking. An airborne pose tucks the knees. Standing still stays near neutral. Tumble poses differ by mode. |
| In the browser (e2e) | Bail out of the Maluch at speed: the health bar drops, then recovers. Then walk up to an NPC car stopped for you and take it. |
| Aboard (`activities.test.ts`, `park-company.test.ts`, e2e) | A fare, tourists or Biscuit riding are listed only while aboard; the park's companions when they ride with you; nothing on foot. |

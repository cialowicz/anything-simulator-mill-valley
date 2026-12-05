# Wanted and jail

**Status** — Approved and implemented

The police from [spec 29](29-police.md) keep the peace. Speed past a cop and you'll be told to pull over. Carjack, hit someone or attack the police where a cop can see, and they give chase. Get caught and you spend a minute in a cell at the station. Nobody shoots: cruisers chase, block the road and, in the end, ram.

## Who's watching

- **Cops** are the patrol cars in traffic, officers walking the beat, the two officers on duty at the station, and the cruisers in a chase.
- A cop **sees you** within 60 m with nothing in the way: no hill, no building. Cruisers in a chase keep track of you out to 150 m.
- Nobody chases you in the air. Airplanes never get pulled over, and once you're flying the police lose sight of you. On foot, flying on a jet pack or as a hero, gliding, swinging or under a parachute counts as flying.

## Pull over

- Drive a car or bike at more than twice the road's speed limit (its posted `maxspeed` where the map has one, see [traffic](06-living-town.md#traffic)) where a cop sees you, and you're told **Pull over!** with a 5 s countdown. A patrol car that saw you switches on its lights and siren.
- **Excused.** Out on a [job](42-jobs.md) (pizza, taxi, ambulance, tours, fires, the C-130's drops) or one of the sergeant's missions, or with your own lights and siren on, you're never pulled over for speeding: a job's three stars take about twice the route's speed. Anything else you do still counts.

| Road | Limit | Pulled over above |
| --- | --- | --- |
| Highway | 65 mph | 114 mph |
| Main road | 40 mph | 70 mph |
| Secondary road | 34 mph | 59 mph |
| Minor road | 29 mph | 51 mph |
| Ramp | 31 mph | 55 mph |
| Residential street | 22 mph | 39 mph |

- Off the roads, and on service roads, tracks and paths, nobody pulls you over for speed.
- **Stop** (under 2 mph) within the 5 s and you get a warning: **Warning: slow down!** The lights go off, and nobody pulls you over again for 30 s.
- **Keep going**, or commit one of the offenses below, and it's a chase.

## Offenses that start a chase at once

Each starts a chase only when a cop sees you at that moment.

| Offense | What counts |
| --- | --- |
| Carjacking | Taking a car from traffic. |
| Attacking the police | Hitting an officer, a cruiser in traffic or a chasing cruiser (yours, or another player's in the shared town) with a weapon, or ramming a cruiser in traffic or another player's chasing cruiser. The officer you hit always sees it. |
| Hitting townspeople | Hitting a person with a weapon. |
| Taking down the police | Knocking out an officer (with a weapon, a blast, or running them down), or wrecking a police car (a patrol car in traffic with a weapon or a blast; a cruiser in the chase however you wear it down after hitting it, until it's wrecked or burning). Like attacking the police, they always know. It starts the chase at ★★★. |

## The chase

- One cruiser chases you at first: the patrol car that told you to pull over, or else the nearest one in traffic within 300 m. If there's none, a cruiser arrives on a road 150–300 m away, out of your sight.
- A chasing cruiser that's burnt out, blown up, wrecked or sunk drops out: it no longer sees or catches you, and another is sent.
- Chasing cruisers have their lights and siren on. They're real cars, like yours: they follow you off the road and bump into things. You can't get into one.
- **It escalates.** The wanted level, shown as stars, rises to ★★ after 30 s that a cop can see you (hidden, the clock stops, so the stars don't climb while you wait it out). The clock goes no further: only **taking down the police** does, one star each. The first takedown puts you at ★★★ at once, the second at ★★★★.

| When | Stars | What happens |
| --- | --- | --- |
| The chase starts | ★ | One cruiser chases you. |
| Seen for 30 s | ★★ | A second cruiser joins. |
| A police takedown | ★★★ | Half as many again: a third cruiser joins. And a roadblock: two cruisers parked across your road 200–300 m ahead, lights flashing (once you're on a road, if you weren't). |
| A second takedown | ★★★★ | Twice as many: six cruisers chase you, and they all ram you instead of pulling up beside you. |

- **Making it worse.** What you do during a chase brings ★★ nearer, as if that much more time had passed: ramming a chasing cruiser, a roadblock or a patrol car, or hitting an officer, 15 s; hurting someone or taking another car where a cop sees it, 10 s. At most one counts every 3 s, so one long shove is one offense.

- Before they start ramming, cruisers keep a safe distance behind you (6 m plus about 0.8 s of travel), slow down as they close, and pull up beside you when you stop.
- More than 60 m from where they're headed, cruisers follow the roads there (re-planning every 3 s, and waiting as long before trying again when there's no way by road), slowing for the bends. Closer in, they drive straight at you.
- While a cop can see you, every cruiser heads for you. While none can, they search: each drives out from where they think you are along its own line, the first the way you were facing, the others fanned 40° and 80° to either side of it (a sixth goes back the other way), reaching farther the longer you've been gone. They don't all park where they lost you, so hiding works only somewhere a passing cruiser won't see you.
- **The more stars, the harder they look.** Losing them takes longer, they search faster and farther, and from two stars they think ahead:

| Stars | Hidden to lose them | Search pace | Search reaches | They search from |
| --- | --- | --- | --- | --- |
| ★ | 15 s | 8 m/s | 150 m | Where you were last seen. |
| ★★ | 30 s | 10 m/s | 250 m | Where you'd have got to: 4 s on from where you were last seen, the way you were going at your speed then (at most 120 m on). |
| ★★★ | 45 s | 12 m/s | 350 m | As ★★, and **tip-offs**: every 15 s you stay hidden, someone tells them roughly where you are (50 m off), **Someone tipped off the police!**, and the search starts over from there. |
| ★★★★ | 60 s | 14 m/s | 450 m | As ★★★, with a tip-off every 10 s. |

- Nobody can tip them off about you in the air.
- A cruiser stuck for 2 s (barely moving with the throttle down) backs up and tries again. One more than 300 m from where it's headed (you, or the point on its search line), or stuck for 10 s, is moved to a road out of your sight near there. New cruisers arrive near where they're searching.
- The goal line reads **Wanted ★★ · Lose them** while a cop can see you, and **Wanted ★★ · Hidden: 14 s** while none can, counting down to an escape (from 15 s at ★ to 60 s at ★★★★).

## Getting away, or getting caught

- No fast travel while a cop is after you, or while you're being pulled over.
- **Escape:** no cop sees you for as long as your stars call for: 15, 30, 45 or 60 s. **You lost them!** The chasing cruisers switch off their sirens and leave, and the roadblock goes once it's out of your sight.
- **Caught:** kept under 3 mph for 3 s with a cruiser or an officer within 8 m, in a vehicle or on foot. On foot, an officer on foot within 4 m for 3 s catches you even while you move. Being knocked out counts as stopped. The cop must be within 3 m of your height: not underneath you while you fly or stand on a bridge or roof.
- **Busted!** Then:
  - You're put in the cell at the station.
  - The vehicle you were in goes home (a car you took goes back to traffic).
  - Any activity, time trial or race in progress ends.
  - The chase ends, and the cruisers leave.

## Jail

- The cell is a small barred cage, 3 m square, beside the Mill Valley Police Department, on clear ground near its door, away from where the station's cruisers park, with room in front of its door. It's always there.
- While you're in it you can walk around inside, but not leave it. Weapons are put away, and you can't fast travel, reset, or get into anything.
- The goal line counts down: **In jail · 0:42**.
- After 1 minute the door opens: **Free to go. Drive safely!** You stand outside the cell door.

## Acceptance checks

These are unit tests in `tests/unit/wanted.test.ts`, on a flat test town with one long straight road and a cop placed as each check needs, except where marked.

| Check | Pass condition |
| --- | --- |
| Wrecked cruisers (`wanted.test.ts`) | A pursuer set burning leaves the chase and another comes; stopped beside the wreck with no other cop near, you aren't caught. |
| Roadblock later (`wanted.test.ts`) | Off the road at 60 s, no roadblock; back on the road, it goes up within 2 s. |
| Route waits (`wanted.test.ts`) | A route that can't be found is asked for once a second's driving, not every step. |
| Hovering (`wanted.test.ts`) | Steelsuit hovering 5 m up over a cruiser that pulls up under him for 12 s isn't busted. |
| Speed limits | Just over twice each road's limit triggers a pull-over; 1.9 times doesn't. Off the road nothing does, and nor does an airplane at any speed. |
| Seen | A cop 50 m away pulls you over. One 80 m away, or with a building between you, doesn't. |
| Pull over | Stopping within 5 s gives the warning, switches the patrol car's lights off, and no pull-over follows for 30 s. Not stopping starts a chase with that patrol car as the first pursuer. |
| Offenses | Carjacking and hitting a person each start a chase when a cop sees it, and not when none does. Hitting an officer always does: they saw you. |
| Escalation | One pursuer at the start and two from 30 s; still two, and no roadblock, at 100 s. Knock out an officer: three, and a roadblock of two cruisers across the road ahead. Wreck a chasing cruiser you shot: six ramming pursuers. The stars go 1, 2, 3, 4. Hidden, they don't rise. |
| Takedowns (`wanted.test.ts`) | Knocking out an officer starts a chase at ★★★; hitting one with a web doesn't count as a takedown, nor does hitting one already down. Running an officer down counts. Wrecking a patrol car in traffic with a weapon counts. A cruiser in the chase that wrecks without your having hit it doesn't. |
| Excused (`wanted.test.ts`, `activities.test.ts`) | At 2.5 times the limit past an officer, on a job or with your siren on, you aren't pulled over. A job or mission running counts as on duty; a time trial or the lost dog doesn't. |
| Making it worse (`wanted.test.ts`) | Ramming the chasing cruiser at 8 m/s brings ★★ more than 15 s nearer. Hurting someone twice at once counts once (10 s); once more 3 s later, the stars are at two well before 30 s. |
| Searching (`wanted.test.ts`) | Six cruisers chasing you on foot, unseen for 15 s with you hidden far off: at least one is more than 60 m past where you were last seen, and every two are more than 25 m apart. |
| Pursuers | On the flat town, a cruiser starting 80 m behind you while you drive at 15 m/s comes within 25 m in 20 s. When you stop, it stops within 8 m of you without hitting you faster than 3 m/s. You can't get into it. |
| By the roads | On an L of road around a solid city block, a cruiser 200 m away by road drives around the block and catches you within 30 s, without hitting anything hard or being moved. |
| Escape | At ★, 15 s with no cop seeing you ends the chase with **You lost them!**. Being seen again first restarts the count. Unseen, the cruisers head for where you were last seen. Flying counts as unseen. |
| Longer with more stars (`wanted.test.ts`) | Hidden at ★★★★, still wanted after 55 s, the goal line counting down from 60 s; lost at 60 s. At ★★, still wanted at 25 s, lost at 30 s. |
| Thinking ahead (`wanted.test.ts`) | Last seen driving north at 20 m/s at ★★, the search starts 80 m north of there; at ★ it starts where you were seen. Hidden 8 s, the search lines reach more than 30 m farther at ★★★★ than at ★. |
| Tip-offs (`wanted.test.ts`) | Hidden 1 km from where you were seen at ★★★★: after 10 s, **Someone tipped off the police!** and the search starts within 60 m of you, and the cruisers, all more than 1 km off before, are brought in within 400 m. At ★★ there's no tip-off, nor at ★★★★ in the air. |
| In the browser, longer hiding | `tests/e2e/32-wanted.spec.ts`: wanted at ★★★★, out of sight, the goal line reads **Hidden: 5x s** (or 60). |
| Caught on foot | Standing still while a cruiser pulls up beside you, or walking around within 4 m of an officer, gets you busted. |
| Busted | 3 s stopped beside a pursuer puts you in the cell, sends your vehicle home and ends the chase. In jail you can't leave the cell, enter a vehicle, use weapons or travel. After 60 s you're outside the cell with **Free to go**. |
| In the browser | `tests/e2e/32-wanted.spec.ts`: hit an officer at the station in front of the other, see **Wanted ★**, a cruiser arrives with its siren on, stop and get **Busted!**, see the countdown in the cell, and walk out when it ends. |

# Wanted and jail

**Status** — Approved and implemented

The police from [spec 29](29-police.md) keep the peace. Speed past a cop and you'll be told to pull over. Carjack, hit someone or attack the police where a cop can see, and they give chase. Get caught and you spend a minute in a cell at the station. The police never shoot: cruisers chase, block the road and, in the end, ram. Cause enough trouble, though, and the [military comes in](#five-stars-the-military), and they do.

## Who's watching

- **Cops** are the patrol cars in traffic, officers walking the beat, the two officers on duty at the station, the cruisers [called to look around](#someone-calls-the-police), and the cruisers in a chase.
- A cop **sees you** within 60 m with nothing in the way: no hill, no building. Cruisers in a chase keep track of you out to 150 m.
- Nobody chases you in the air, until [★★★★★](#five-stars-the-military). Airplanes never get pulled over, and once you're flying the police lose sight of you. On foot, flying on a jet pack or as a hero, gliding, swinging or under a parachute counts as flying.
- [In a police cruiser or a fire engine](#police-fire-and-military-vehicles), nobody comes after you at all.
- In a chase at ★ or ★★, keeping still [in a bush](#hiding-in-the-bushes) hides you from any cop more than 8 m away.

## Pull over

- Drive a car or bike at more than twice the road's speed limit (its posted `maxspeed` where the map has one, see [traffic](06-living-town.md#traffic)) where a cop sees you, and you're told **Pull over!** with a 5 s countdown. A patrol car that saw you switches on its lights and siren.
- **Excused.** Out on a [job](42-jobs.md) (pizza, taxi, ambulance, tours, fires, the C-130's drops) or one of the sergeant's missions, or with your own lights and siren on, you're never pulled over for speeding: a job's three stars take about twice the route's speed. Anything else you do still counts.
- **Racing**, the police [leave you alone altogether](#racing).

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
- On a story mission, you can [honk your way out](#official-mayoral-business) of a pull-over too.

## Offenses that start a chase at once

Each starts a chase only when a cop sees you at that moment.

| Offense | What counts |
| --- | --- |
| Carjacking | Taking a car from traffic. |
| Attacking the police | Hitting an officer, a cruiser in traffic or a chasing cruiser (yours, or another player's in the shared town) with a weapon, or ramming a cruiser in traffic (hitting it at more than 5 m/s, 11 mph: a nudge in traffic doesn't count) or another player's chasing cruiser. The officer you hit always sees it. |
| Hitting townspeople | Hitting a person with a weapon. |
| Taking down the police | Knocking out an officer (with a weapon, a blast, or running them down), or wrecking a police car (a patrol car in traffic with a weapon or a blast; a cruiser in the chase, or called to look around, however you wear it down after hitting it, blasts included, until it's wrecked or burning; any of them driven over by the tank). Each counts once. Like attacking the police, they always know. It starts the chase at ★★★. |
| Wrecking a car | Wrecking or setting alight a car in traffic, or one parked about town, with a weapon, a blast or a power, or driving over it in the tank. Your own vehicles, and the ones left about town for you to use, don't count. |

## Police, fire and military vehicles

- **In a police cruiser or a fire engine** (the downtown pumper or the wildland engine), siren on or not, you're one of theirs. Nothing you do in one starts a chase: not running someone over, not ramming or wrecking a car or a cruiser. You're never pulled over, no one calls the police about you, and cruisers already [called to look around](#someone-calls-the-police) don't go after you. Taking a cruiser from traffic counts as being in it.
- **In a military vehicle** (a Humvee, the tank, the Apache, the F-16 or the AC-130) you're never pulled over for speeding. That's all: run people over or blow things up, and the police are called, chase you and escalate as they would anyone, up to [five stars](#five-stars-the-military).
- **A chase already on carries on**: getting into any of these doesn't shake off the police, and what you do to them then counts as usual.
- Get out, and you're like anyone else again.
- Anything else, the Cal Fire tanker included, gets no pass beyond the one for speeding above.

## Racing

The police never go after you in a race (`racing` in `src/gameplay/simulation.ts`).

- **What counts:** a [time trial](24-activities.md#time-trials) or [rally stage](85-rally-stages.md), from its countdown to the finish; a [Formula session](64-formula-racing.md); a [timed lap](83-ridge-lap-times.md) of Lagunitas Ridge; a [flight](43-flight-challenges.md) or [speedboat](47-speedboat-challenges.md) challenge; a ski or mountain bike run; and the [Dipsea](60-dipsea.md).
- **Nothing you do in one** gets you pulled over, starts a chase or has someone call the police: not speeding, not clipping a patrol car, not running someone over.
- **As it starts**, a pull-over is dropped, and cruisers [called to look around](#someone-calls-the-police) drive off.
- **After it ends**, nobody pulls you over for 30 s, so you can cross the line flat out and slow down. Offenses count again at once.
- **No hiding in a race.** With the police already chasing you, you can't start one: **Not with the police after you**. A lap of Lagunitas Ridge starts by itself at the line, and there a chase already on carries on.

## Someone calls the police

With so few cops about, most trouble goes unseen. Not for long: cause enough of it and someone calls the police, who come to look around.

- **Trouble that nobody from the police sees** adds up: hitting a person, 1; taking a car from traffic, 1; wrecking a car, 2. Each kind counts at most once every 2 s (one blast through a crowd is one), and each counts for a minute. It counts in the air too: the police can't see you up there, but someone still calls.
- **At 2, someone calls it in.** So one car blown up, two people hit or two cars taken in a minute. **📞 Someone called the police! Get out of sight.** The count starts again from nothing.
- **Two cruisers come to look,** with no lights or siren, from roads 250–400 m from where you were, out of your sight. They drive there at an easy 10 m/s (22 mph), by the roads.
- **Once one gets there** (within 40 m), they look around: each drives out from the spot along its own line (the first the way you were facing, the second the other way, the third and fourth to either side), out to 120 m at 6 m/s, then round it.
- **Another call while they look**, from more trouble, sends one more cruiser (at most four), brings the look to where you are now, and starts its time again.
- **They give up** 2 minutes after the last call: **The police stopped looking.** They drive off and go once you can't see them.
- **If one of them sees you** (the way any cop does: within 60 m, nothing in the way; still in a bush, only from within 8 m; never in the air), **it's a chase at ★**, and every cruiser that came joins it, sirens on. The rest is the usual [chase](#the-chase), [mayoral pass](#official-mayoral-business) included.
- They're the police: hitting or ramming one is attacking the police, and doing something in front of one is seen.
- Nothing builds up during a chase (it has its own [heat](#the-chase)), in jail, or in a match. A match starting sends them away at once.

## The chase

- One cruiser chases you at first: the patrol car that told you to pull over, or else the nearest one in traffic within 300 m. If there's none, a cruiser arrives on a road 150–300 m away, out of your sight.
- A chasing cruiser that's burnt out, blown up, wrecked or sunk drops out: it no longer sees or catches you, and another is sent.
- Chasing cruisers have their lights and siren on. They're real cars, like yours: they follow you off the road and bump into things. You can't get into one.
- The message says what to try: **Police! Quick, hide in the bushes!** at ★, **Police! Honk: you're on official mayoral business** when [the pass](#official-mayoral-business) would work, and **Police! Lose them, or pull over and give up** for a chase that starts at ★★★.
- **At ★ they go easy.** The cruiser drives at no more than three-quarters throttle and 80% of its top speed, about as fast as a family car, so a quick car can get away.
- **It escalates.** The wanted level, shown as stars, rises to ★★ after 45 s that a cop can see you (hidden, the clock stops, so the stars don't climb while you wait it out). The clock goes no further: only **taking down the police** does, one star each. The first takedown puts you at ★★★ at once, the second at ★★★★.

| When | Stars | What happens |
| --- | --- | --- |
| The chase starts | ★ | One cruiser chases you. |
| Seen for 45 s | ★★ | A second cruiser joins. |
| A police takedown | ★★★ | Half as many again: a third cruiser joins. And a roadblock: two cruisers parked across your road 200–300 m ahead, lights flashing (once you're on a road, if you weren't), slid across the road clear of any wall or building beside it, or just the one that fits. Cruisers that join at once come from spots at least 20 m apart where the roads allow. |
| A second takedown | ★★★★ | Twice as many: six cruisers chase you, and they all ram you instead of pulling up beside you. |
| Ten more takedowns (twelve in the chase) | ★★★★★ | [The military](#five-stars-the-military): Humvees, two Apaches and Spooky, all shooting at you. |

- **Making it worse.** What you do during a chase brings ★★ nearer, as if that much more time had passed: ramming a chasing cruiser, a roadblock or a patrol car, or hitting an officer, 15 s; hurting someone, taking another car or wrecking one where a cop sees it, 10 s. At most one counts every 3 s, so one long shove is one offense.

- Before they start ramming, cruisers keep a safe distance behind you (6 m plus about 0.8 s of travel), slow down as they close, and pull up beside you when you stop.
- Cops check sight every 250 ms, carrying any fraction of a frame into the next check. A stranded or distant cruiser can move to a new approach road only after a fresh check. If you slipped out of view, it uses the search area around your last sighting.
- **They follow your trail.** While they see you driving, a cruiser more than 20 m back follows the way you drove, bend for bend, as long as it's within 15 m of it (the last 600 m or so are kept, a point every 5 m). By the roads' own routes it kept to the one-way streets, and went round the block after you.
- Otherwise, more than 60 m from where they're headed, cruisers follow the roads there (re-planning every 3 s, and waiting as long before trying again when there's no way by road). Closer in, they drive straight at you, unless a building or hill stands in the straight line (looked at twice a second): then they keep to the roads round it, until they're within 15 m.
- **How they drive** (`roadDriving` in `src/gameplay/wanted.ts`, shared with [the sergeant's missions](42-jobs.md#the-sergeants-missions)): they slow in time for each bend by how tight the road really is there, judged over 20 m of it, so a long curve drawn as many small bends counts too. They take it at up to 65% of the car's cornering rating, less on a slippery road. Facing the wrong way, they turn round at 5.5 m/s, within the street.
- **What gets away.** Over the hills at ★★ and up, a family car driven briskly doesn't shake a cruiser; a quick car opens a gap, and a sports car driven well gets clear. At ★ they all have it easier.
- While a cop can see you, every cruiser heads for you. While none can, they search: each drives out from where they think you are along its own line, the first the way you were facing, the others fanned 40° and 80° to either side of it (a sixth goes back the other way), reaching farther the longer you've been gone. They don't all park where they lost you, so hiding works only somewhere a passing cruiser won't see you.
- **The more stars, the harder they look.** Losing them takes longer, they search faster and farther, and from two stars they think ahead:

| Stars | Hidden to lose them | Search pace | Search reaches | They search from |
| --- | --- | --- | --- | --- |
| ★ | 12 s | 8 m/s | 150 m | Where you were last seen. |
| ★★ | 30 s | 10 m/s | 250 m | Where you'd have got to: 4 s on from where you were last seen, the way you were going at your speed then (at most 120 m on). |
| ★★★ | 45 s | 12 m/s | 350 m | As ★★, and **tip-offs**: every 15 s you stay hidden, someone tells them roughly where you are (50 m off), **Someone tipped off the police!**, and the search starts over from there. |
| ★★★★ | 60 s | 14 m/s | 450 m | As ★★★, with a tip-off every 10 s. |

- Nobody can tip them off about you in the air.
- A cruiser stuck for 2 s (barely moving with the throttle down) backs up and tries again. One more than 300 m from where it's headed (you, or the point on its search line), or stuck for 10 s in all, is moved to a road out of your sight near there. The time stuck wears off again, a second a second, while it drives on faster than 3 m/s, so getting stuck now and then long ago doesn't count. New cruisers arrive near where they're searching.
- The goal line reads **Wanted ★★ · Lose them** while a cop can see you, and **Wanted ★★ · Hidden: 14 s** while none can, counting down to an escape (from 12 s at ★ to 60 s at ★★★★). Hidden in a bush, it reads **Wanted ★ · In the bushes: 9 s**. While [the pass](#official-mayoral-business) would work, a cop seeing you, it reads **Wanted ★ · Honk: official business**.

## Hiding in the bushes

At ★ and ★★, a bush is as good as a wall.

- **In a bush** means your middle (yours on foot or on horseback, your vehicle's otherwise) is inside a bush's leaves, and you're keeping still: slower than 1 m/s. Moving, the leaves shake and give you away.
- Hidden in a bush, a cop sees you only from within 8 m. Farther off, they've lost you, and the usual count to an escape runs.
- From ★★★ up, bushes hide you no better than open ground.
- Bushes grow wild on the hillsides and in the scrub at the edge of town, never right beside a road or in the middle of town. Finding one is up to you.

## Official mayoral business

On the story's business for Mayor Rosa, the police let you off, if you ask.

- **When:** while a story mission is under way: after you first talk to the mayor, until the end of the act (not between the acts, nor once the story is over). In co-op, the party's story counts.
- **How:** in a vehicle, honk the horn (**H**, or **Horn** on a touch screen; a bicycle's bell works too) while you're being pulled over, or while a cop can see you in a chase. You call out, and the police call off the chase: **📣 "Sorry, official mayoral business!" · "Oh! Carry on, then."** The pull-over or chase ends as though you'd stopped for a warning: the cruisers switch off their sirens and leave, and nobody pulls you over for 30 s.
- **Unless you went for the police.** Attacking or taking down the police (hitting or ramming an officer or a cruiser) in this chase voids the pass for the rest of it: the horn does nothing. The next chase, if you leave the police alone, the pass works again.
- Unseen (searching for you), they can't hear you; and on foot there's no horn.

## Five stars: the military

Only a real rampage gets here: **ten more police takedowns at ★★★★**, twelve in one chase (★★★ and ★★★★ are the first two). Wrecking the military's own vehicles counts too. **Military coming in!**

| Unit | How many | What it does |
| --- | --- | --- |
| **Humvee** | 3, in place of the cruisers, which pull back and leave it to the military | Drives after you like a cruiser, but holds back about 25 m instead of ramming, its roof gunner firing the M249 in bursts. |
| **Apache** | 2 | Flies in low (60 m over the ground) and circles you about 250 m out, nose on you, firing the 30 mm chain gun in bursts and a pair of Hydra rockets every so often. |
| **Spooky** (the AC-130) | 1 | Circles you a kilometer out and about 650 m up, left wing in, firing its 105 mm howitzer every 8 s. |

- **They always know where you are.** Watched from the air, you can't hide, and flying doesn't hide you either: the Apaches and Spooky go after airplanes, helicopters and jet packs too. Nobody tips anyone off; there's no need.
- **Survivable for a while.** Every gunner needs a clear line to you, and fires in bursts with pauses between. The farther you are and the faster you move, the more they miss; standing still in the open is the worst thing you can do. Shells and rockets are aimed where you're going, but loosely: drive fast and turn, and they land behind you.

| Weapon | Fires | A round that hits you | Chance a round hits (still, close in) |
| --- | --- | --- | --- |
| Humvee M249 (out to 200 m) | Bursts of 8, 2.5 s apart | 4 on foot, 12 wear to a vehicle | 30% |
| Apache chain gun (out to 600 m) | Bursts of 6, 3 s apart | 6 on foot, 20 wear to a vehicle | 25% |
| Apache Hydra rockets (out to 600 m) | A pair every 10 s, 150 m/s | A blast: 35 at its middle, 7 m out | Aimed where you'll be, 10 m off on average |
| Spooky 105 mm (out to 2 km) | One shell every 8 s, the first 8 s after it arrives, 470 m/s | A blast: 100 at its middle, 12 m out | Aimed where you'll be, 20 m off on average |

- **A round's chance** falls off with distance (to 40% of it at the gun's reach), and with your speed: halved at 10 m/s, a third at 20 m/s. Shells and rockets land farther off the faster you go (half again at 20 m/s).
- Their hits, rounds and blasts alike, count against your health the way most hits do: several in a moment hurt no more than the worst of them (`healthRules.grace`). In a vehicle, a round wears it down and you take a fifth of the round's damage; a blast wears it as any blast does. An armored car or a tank lasts much longer.
- **Their own fire** never wrecks their own vehicles, and never counts as your offense: people their shells knock over aren't on your record.
- **The military doesn't arrest anyone**: stopping beside a Humvee doesn't get you caught. **Knocked out at ★★★★★**, though, and you're **Busted!**, wherever you are.
- **Shooting them down.** Every Humvee, Apache and Spooky can be hit like any vehicle; a wrecked one you hit is a takedown. An Apache brought down falls burning out of the sky; another comes in 30 s later. A wrecked Humvee is replaced like a cruiser. Spooky is the only one: shoot it down and it isn't replaced.

### Holding out

- The goal line reads **Wanted ★★★★★ · Hold out 3:12**, counting down from 4 minutes.
- **Survive 4 minutes** and **You held them off! The military pulls out.** The Humvees turn their guns away and park where they are (going once you can't see them), the aircraft fly off, and the chase drops back to ★★★★: six ramming cruisers come back, to lose the usual way. Ten more takedowns bring them back.
- Being busted, losing them some other way, or a match starting ends it all at once, as for any chase.

### Seen by others

In the shared town, the Humvees and aircraft chasing you are drawn for other players with your cruisers, who can shoot them as they can your cruisers. Only you are shot at.

## Getting away, or getting caught

- No fast travel while a cop is after you, or while you're being pulled over.
- **Escape:** no cop sees you for as long as your stars call for: 12, 30, 45 or 60 s. **You lost them!** The chasing cruisers switch off their sirens and leave, and the roadblock goes once it's out of your sight.
- **Caught:** kept under 3 mph for 3 s (4 s at ★) with a cruiser or an officer within 8 m, in a vehicle or on foot. On foot, an officer on foot within 4 m for as long catches you even while you move. Being knocked out counts as stopped. The cop must be within 3 m of your height: not underneath you while you fly or stand on a bridge or roof.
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
| Roadblock clear, cruisers apart (`wanted.test.ts`) | With a wall along the road, no roadblock cruiser stands in it. The three cruisers that join at four stars are more than 15 m apart. |
| Driving by the road (`road-driver.test.ts`) | A cruiser takes a half circle of 45 m radius drawn 4° at a time within 3 m of its line, after doing over 28 m/s on the straight. Facing the wrong way in a 16 m gap between houses, a cruiser and a sports car turn round without hitting them. On the real map, behind a sedan driven briskly along Miller Avenue, Panoramic Highway and Camino Alto, a cruiser is within 150 m at least 90% of the time. |
| Route waits (`wanted.test.ts`) | A route that can't be found is asked for once a second's driving, not every step. |
| Hovering (`wanted.test.ts`) | Steelsuit hovering 5 m up over a cruiser that pulls up under him for 12 s isn't busted. |
| Speed limits | Just over twice each road's limit triggers a pull-over; 1.9 times doesn't. Off the road nothing does, and nor does an airplane at any speed. |
| Seen | A cop 50 m away pulls you over. One 80 m away, or with a building between you, doesn't. |
| Pull over | Stopping within 5 s gives the warning, switches the patrol car's lights off, and no pull-over follows for 30 s. Not stopping starts a chase with that patrol car as the first pursuer. |
| Offenses | Carjacking and hitting a person each start a chase when a cop sees it, and not when none does. Hitting an officer always does: they saw you. |
| Wrecking a car (`wanted.test.ts`) | Blowing up a car in traffic where an officer sees it starts a chase at ★; one of your own vehicles doesn't. |
| Calls (`wanted.test.ts`) | Nobody watching: hitting one person, or taking one car, brings no call; hitting two (2 s apart) does, with **Someone called the police!** and two quiet cruisers 250–400 m away, out of sight. Blowing up one car does too. Hitting one person, waiting 60 s, then another, doesn't. |
| Coming slowly (`wanted.test.ts`) | Called to you 300 m away down the street, they take more than 20 s to get within 40 m of where you were, and are never moved closer. |
| Spotted (`wanted.test.ts`) | Standing where you were when they reach it: a chase at ★, with both cruisers as pursuers, sirens on. Hidden in the walled courtyard 150 m off for 2 minutes after the call: no chase, **The police stopped looking**, and they go. |
| More calls (`wanted.test.ts`) | Two more people hit while they look: a third cruiser, and the look starts again from where you are. Never more than four. |
| Calls and matches (`wanted.test.ts`) | Calling off the police (a match starting) drops the cruisers that came to look at once. |
| In the browser, a call | `tests/e2e/32-wanted.spec.ts`: two townspeople hit with nobody from the police about: **Someone called the police!**, and two police cars drawn in the town, sirens off. |
| Escalation | One pursuer at the start and two from 45 s; still two, and no roadblock, at 100 s. Knock out an officer: three, and a roadblock of two cruisers across the road ahead. Wreck a chasing cruiser you shot: six ramming pursuers. The stars go 1, 2, 3, 4. Hidden, they don't rise. |
| Going easy at ★ (`wanted.test.ts`) | At ★ a chasing cruiser on an open street never goes above three-quarters throttle nor 80% of its top speed; at ★★ it uses full throttle. |
| Nudges (`wanted.test.ts`) | Bumping a patrol car in traffic at 3 m/s starts no chase; ramming it at 8 m/s does. |
| Bushes (`wanted.test.ts`) | At ★, standing still in a bush 30 m from an officer in plain view: unseen, **In the bushes**, and lost after 12 s. Walking through it, or 6 m from the officer, seen. At ★★★, the bush doesn't hide you. In a car, stopped with its middle in a bush, unseen; rolling through it, seen. |
| Mayoral pass (`wanted.test.ts`) | On a story mission, in a car: honking while pulled over clears it with the mayoral message and 30 s grace; honking in a ★ chase a cop can see ends it, and the cruiser switches off its siren. Off the story, or after hitting an officer in this chase, or unseen, the horn changes nothing; the next chase it works again. The chase's message and goal line say to honk only when it would work. |
| On the story (`story.test.ts`) | The pass is on from the second mission through the last of each act, and off before the first talk with the mayor, between the acts and after the end. |
| In the browser, the pass | `tests/e2e/32-wanted.spec.ts`: on a story mission in a car, chased at ★ with the goal line saying to honk, **H** ends the chase with **official mayoral business**. |
| Takedowns (`wanted.test.ts`) | Knocking out an officer starts a chase at ★★★; hitting one with a web doesn't count as a takedown, nor does hitting one already down. Running an officer down counts. Wrecking a patrol car in traffic with a weapon counts. A cruiser in the chase that wrecks without your having hit it doesn't. |
| Excused (`wanted.test.ts`, `activities.test.ts`) | At 2.5 times the limit past an officer, on a job or with your siren on, you aren't pulled over. A job or mission running counts as on duty; a time trial or the lost dog doesn't. |
| Racing (`wanted.test.ts`, `activities.test.ts`) | In a race, 2.5 times the limit past an officer and every offense, seen or not: no pull-over, chase or call. A pull-over or a call under way as it starts is dropped, its siren off. For 30 s after, speeding is let off, but hitting someone in front of an officer is a chase. A chase already on carries on. A time trial won't start or restart while you're wanted. |
| In the browser, racing | `tests/e2e/32-wanted.spec.ts`: E in a start gate while wanted starts nothing; once the police are gone it starts the trial, and running into the police during it leaves you unwanted. After the trial ends, the same is a chase. |
| Police, fire and military vehicles (`wanted.test.ts`) | In a cruiser or either fire engine, siren off, beside an officer: 2.5 times the limit, a person hit, a car wrecked, an officer knocked out: no pull-over, no chase, no call; called cruisers that see you don't chase. In a Humvee or the tank, 2.5 times the limit is let off too, but in any military vehicle wrecking a car is a chase if seen and a call if not. In a pickup, or out of the cruiser, hitting a person is a chase. A chase already on isn't ended by getting in one. |
| Every wrecked cruiser counts, once (`wanted.test.ts`) | A chasing cruiser wrecked by one shot, by a tank shell's blast, or driven over by the tank is one takedown each; by the military's own blast, none. Twelve blown up one after another: ★★★★★. One called to look around, blown up: ★★★. A patrol car in traffic driven over: one takedown; any other car: a car wrecked. |
| In the browser, on the sergeant's mission | `tests/e2e/42-jobs.spec.ts`: on the getaway in the station's cruiser, running someone down beside the officers leaves you unwanted, with the mission's goal line still up. |
| Making it worse (`wanted.test.ts`) | Ramming the chasing cruiser at 8 m/s brings ★★ more than 15 s nearer. Hurting someone twice at once counts once (10 s); once more 3 s later, the stars are at two well before 45 s. |
| Searching (`wanted.test.ts`) | Six cruisers chasing you on foot, unseen for 15 s with you hidden far off: at least one is more than 60 m past where you were last seen, and every two are headed for search spots more than 25 m apart (where they are on the way depends on the roads they share: two can drive in line). |
| Pursuers | On the flat town, a cruiser starting 80 m behind you while you drive at 15 m/s comes within 25 m in 20 s. When you stop, it stops within 8 m of you without hitting you faster than 3 m/s. You can't get into it. |
| By the roads | On an L of road around a solid city block, a cruiser 200 m away by road drives around the block and catches you within 30 s, without hitting anything hard or being moved. |
| Escape | At ★, 12 s with no cop seeing you ends the chase with **You lost them!**. Being seen again first restarts the count. Unseen, the cruisers head for where you were last seen. Flying counts as unseen. |
| Longer with more stars (`wanted.test.ts`) | Hidden at ★★★★, still wanted after 55 s, the goal line counting down from 60 s; lost at 60 s. At ★★, still wanted at 25 s, lost at 30 s. |
| Thinking ahead (`wanted.test.ts`) | Last seen driving north at 20 m/s at ★★, the search starts 80 m north of there; at ★ it starts where you were seen. Hidden 8 s, the search lines reach more than 30 m farther at ★★★★ than at ★. |
| Tip-offs (`wanted.test.ts`) | Hidden 1 km from where you were seen at ★★★★: after 10 s, **Someone tipped off the police!** and the search starts within 60 m of you, and the cruisers, all more than 1 km off before, are brought in within 400 m. At ★★ there's no tip-off, nor at ★★★★ in the air. |
| In the browser, longer hiding | `tests/e2e/32-wanted.spec.ts`: wanted at ★★★★, out of sight, the goal line reads **Hidden: 5x s** (or 60). |
| Caught on foot | Standing still while a cruiser pulls up beside you, or walking around within 4 m of an officer, gets you busted. |
| Busted | 4 s stopped beside a pursuer at ★ puts you in the cell, sends your vehicle home and ends the chase. In jail you can't leave the cell, enter a vehicle, use weapons or travel. After 60 s you're outside the cell with **Free to go**. |
| Five stars (`strike-force.test.ts`) | Eleven takedowns: still ★★★★. The twelfth: ★★★★★, three Humvees as the only pursuers, two Apaches and one Spooky flying, with **Military coming in!**. |
| Holding back (`strike-force.test.ts`) | Humvees chasing you, standing on the flat town, stay more than 12 m away (they stop about 30 m off; blasts throw you about), and you aren't caught. |
| Flying them (`strike-force.test.ts`) | After 20 s, each Apache is within 400 m of you and 40–90 m over the ground; Spooky is 700–1300 m from you and more than 500 m up. Neither has hit the ground. |
| Their fire (`strike-force.test.ts`) | Standing still in the open on foot, three Humvees, two Apaches and Spooky knock you out in 15–90 s (about 20 s, as tuned). Driving a Humvee at 25 m/s across open ground, you're not knocked out within 60 s. Their bursts and shells never wear their own vehicles (only bumping each other does), and the people they knock over don't add to your record. |
| Cover (`strike-force.test.ts`) | Behind a building from the only Humvee, nothing hits you. |
| No hiding (`strike-force.test.ts`) | At ★★★★★, flying or hidden for 120 s, still ★★★★★. |
| Outlasting (`strike-force.test.ts`) | 240 s at ★★★★★ (your health kept up): **You held them off!**, ★★★★, no aircraft chasing and no Humvee shooting. |
| Busted (`strike-force.test.ts`) | Knocked out at ★★★★★ far from any cop: **Busted!**, in the cell, and every aircraft gone. |
| Shot down (`strike-force.test.ts`) | An Apache you hit and wreck falls, is a takedown, and another arrives 30 s later. Spooky shot down isn't replaced. |
| In the browser, a tank's rampage | `tests/e2e/32-wanted.spec.ts`: in the station's tank, a takedown starts a chase, and shells bursting on the cruisers that come bring **Wanted ★★★★★ · Hold out**. |
| In the browser, five stars | `tests/e2e/32-wanted.spec.ts`: set at twelve takedowns, the goal line reads **Wanted ★★★★★ · Hold out**, and an Apache and Spooky are in the air. |
| In the browser | `tests/e2e/32-wanted.spec.ts`: hit an officer at the station in front of the other, see **Wanted ★**, a cruiser arrives with its siren on, stop and get **Busted!**, see the countdown in the cell, and walk out when it ends. |

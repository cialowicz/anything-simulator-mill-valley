# Mesozoic Mountain

**Status** — Approved. All seven phases are implemented.

Angel Island becomes a dinosaur park built around Mount Livermore. By day you can tour it. Start the island story and a storm rolls in over the whole map, the power fails, the fences drop, and you have to cross the island to turn everything back on. It plays alone or in co-op.

Our own park: our own name, badge, paint patterns, story and set pieces. Nothing is taken from an existing film or game.

## The island

The island is everything within 1.75 km of its middle. It's the park's alone:

- **No town on it.** No traffic, townspeople or parked cars, and the town's monsters never come onto it.
- **The location panel** says **Mesozoic Mountain** off the island's named roads.
- **One way in by fast travel:** **Mesozoic Mountain Landing** at Ayala Cove, listed under Around Marin. The Angel Island Barracks place, its two Apaches and its two Humvees are gone.
- **The roads are clear of buildings.** Where a mapped building's footprint reaches onto a road you can drive (Fort McDowell's service road ran right through one), the building gives way: one that only juts onto it is moved back just clear of it (0.5 m), and one the road runs through is split in two either side of the road, each part kept if it's more than 20 m². Off the island, buildings stand as mapped.

### The landing

- **Ayala Cove Marina:** a dock with a speedboat, a bowrider and a jet ski. It's not a fast-travel place of its own.
- **The park gate** stands across the road up from the cove: two stone pillars, **MESOZOIC MOUNTAIN** in block letters with the park's badge, and room for a Humvee to drive through.
- Two tour cars and a ranger truck wait by the arrival.

**The badge** is our own: an amber disc with a dark, white-capped mountain and a long-necked dinosaur's head over it.

### Garrisons

Fort McDowell (the East Garrison) and Camp Reynolds each have a helipad with a park helicopter (an MD 500, unarmed) on it, a watchtower, a ranger truck and a rescue truck.

### Vehicles

| Vehicle | Body | Paint |
| --- | --- | --- |
| Tour car | SUV | Yellow below, fading to green above, with a red roof |
| Ranger truck | Off-roader | Tan with a red hood |
| Rescue truck | Humvee | Tan with a red hood |

**Spares,** so a car the dinosaurs have wrecked is never far from another: a tour car outside each ranger hut that has no park vehicle within 150 m (the ones by the paddocks), and a ranger truck pulled over beside Perimeter Road wherever there's no park vehicle within 400 m. That's eight on the real map: five by huts and three on the road. They stand off the road, out of the paddocks and clear of the fallen tree, the fork and the gate.

All three wear the park's markings, our own: three slanting red claw marks along each side, and the badge on each front door. Other players see the same paint. A garage's paint replaces it.

**One powerful vehicle:** a single Apache, at Point Blunt, unlocked by restoring the power. It's the only thing on the island that can bring a dinosaur down for good. Before the story is finished there is no Apache on the island.

### Paddocks and fences

| Paddock | Where | For |
| --- | --- | --- |
| Brachiosaur Valley | The southeast bench | Brachiosaurus, parasaurolophus |
| Parasaur Hollow | Beside the road out of the landing, about 300 m in | Parasaurolophus |
| Triceratops Flats | The west slope | Triceratops |
| Stegosaur Ridge | East of the summit | Stegosaurus |
| Rex Paddock | West of the summit | The T. rex |
| Raptor Pen | The south slope | Raptors |

- Each is ringed by a **4 m electric fence**: posts, five wires and yellow warning plates, following the ground. It's solid to vehicles and people on foot, with no gaps. No trees grow within 3 m of it.
- **No fence crosses a path.** Paddocks keep at least 5 m clear of every road, fire track, path and trail on the island, so while the fences are live you can walk or drive any of them past the pens. They also keep clear of buildings, the summit's jet pack rack, viewpoints and golden acorns.
- The hum of a live fence, and switching the power off, come with the storm (phase 5).

**Exhibit signs** stand beside the road at every paddock, naming it, and at two more exhibits that never show anything: **Ankylosaur Glen** and **Iguanodon Grove**, on the road out of the landing. Trees are cleared round the signs, and between the road and Parasaur Hollow so you can see in.

**Shelters** (ranger huts and watchtowers you can hide in) come with the predators (phase 4). Nothing can reach you inside a hut with its door shut.

## Dinosaurs

The seven land species can also be [played in free roam](76-play-as-a-dinosaur.md). A player dinosaur is independent of these herds.

A watching T. rex raises its neck and settles its gaze. On the run its neck loads twice per stride while the head turns back to steady the gaze. The jaw opens with the hunting snarl every four seconds and the running roar every seven seconds, using the same elapsed state time as the calls. The bite event still takes precedence. A stalking raptor keeps its muzzle forward. At launch its tail base moves first, with the tip following 80 ms later.

They're the park's own, the same ones in the same paddocks every time. They move only while someone is within 600 m of the island. Alone they're this device's; on the home network, the server's, for everyone.

- **They stay in their paddocks** while the fences are live, and never walk through one, in either direction.
- **With the power out, they all get out.** Every penned dinosaur breaks out just outside its fence, never within 40 m of a player, and roams there. When the power returns, the plant eaters walk home by themselves; the T. rex and raptors have to be lured.
- **They're solid.** Cars and people bump into them; you can walk under a brachiosaurus between its legs.
- **Buildings stop them, and so do the others.** One that meets a building slides along its wall, as animals do; head on into it (within about 6°), it's blocked as at a fence and thinks again. Two on the ground closer than their sizes allow are each pushed half the overlap apart, unless that would take one through a fence, into water or into a building; one that's asleep or holding someone stays put and the other moves the whole way. Pteranodons and mosasaurs aren't pushed.
- **Putting one to sleep.** Every weapon and superpower takes its toll, and a dinosaur that has taken enough lies down asleep for 30 seconds, then gets up as good as new. Big ones take far more. A dinosaur that's hit is annoyed: a gentle one moves away, a triceratops charges.
- **Motion** is made in code. Land dinosaurs take [longer strides](76-play-as-a-dinosaur.md#running-strides) as they accelerate, with the same cadence as their playable counterparts. The young brachiosaur counts its shorter steps before the shared gait wraps every eight strides. Over the same wrap the swimming mosasaur adds seven tail cycles and five paddle cycles to its continuous time-based motion, keeping both smooth at the seam.
- **Calls are [recorded](10-sound.md#recorded-sounds):** see [calls](#calls). A triceratops' stamp is synthesized, as are all of them until the recordings load.

### Calls

| Who | Doing what | Call |
| --- | --- | --- |
| T. rex | First seen (each [sighting](#sightings), [the fork](#the-fork)), and heard from far off while it's out | A **cry**: a screech and a growl together, deep, carrying 700 m. Out of its paddock with nobody within 150 m, now and then (about once a minute, the same moment for everyone), it cries from wherever it is. |
| T. rex | Prowling | A growl |
| T. rex | Hunting someone it has noticed | A deep **snarl**, again every 4 s while it hunts |
| T. rex | [Chasing your car](#the-chase), ramming, at a fence, biting | A sharp screech over a lower **roar**, repeated every 7 s in a chase. The scariest moments (the chase's first burst, [the gate](#the-chase)) are its cry instead |
| Raptors | Stalking, hunting, lunging | A snarl when stalking and a rough growl when hunting or lunging |
| Pteranodon | Circling, diving | Shrieks |
| Brachiosaurus | Fed; hit and moving off | A very low bellow (the bellow pitched down); grazing, now and then a deep rumble |
| Triceratops | Warning you off; hit | A deep snort (a horse's snort pitched well down) with its stamp; a low bellow when hit |
| Stegosaurus | Grazing, fed; hit | A grunting snort (a reindeer's, pitched down); a bellow when hit |
| Parasaurolophus | A predator near; hit | Its **honk**, a deep trumpeting call through its crest (slugzilla's grazer call, Freesound, CC0); the same call quicker and higher when hit; grazing, now and then a low mewing call (a reindeer's, pitched down) |

Every call of a T. rex plays 3 dB louder than its level in the table of voices, and its footfall's recording 3 dB louder too, set by ear in the [sound lab](10-sound.md#sound-lab); a raptor’s snarl and growl stay at their usual levels.

The T. rex roar and raptor growl use the same recordings in the park, on Bald Hill and in [Play as a dinosaur](76-play-as-a-dinosaur.md).

Grazing plant eaters call now and then, each about every half minute, within 150 m of you, the same moments for everyone.

### Plant eaters

| Dinosaur | How many | Size (long, tall) | What it does |
| --- | --- | --- | --- |
| Brachiosaurus | 3, one young | 22 m, 12 m | Ambles and browses high up. Comes over to look at someone by its fence. **E** feeds it: it brings its head down to you. |
| Parasaurolophus | 5 | 9 m, 4 m | Keeps together, and honks when a predator is near |
| Triceratops | 3 | 8 m, 3 m | Grazes. Get within 18 m and it stamps a warning; stay and it charges: on foot you're sent flying, and a car is thrown and damaged. |
| Stegosaurus | 2 | 9 m, 4 m | Grazes. Come within 7 m behind it and its spiked tail swings. |

### Predators

The [T. rex, raptor and compy](../docs/model-review-2026-12-13/index.html#craft-raptor) have staggered teeth of unequal length around the front and sides of both jaws. Each tooth root enters the mouth surface, with the tip visible beyond it when open. Raptors and compys have rounded pupils and colored irises. Keep the existing head and jaw joints, rest pivots, movement and bite timing. The complete models stay within 1,600, 1,500 and 850 triangles respectively. Check attachment on both jaws in [the geometry tests](../tests/unit/predator-mouth.test.ts).

| Dinosaur | How many | What it does | How you stay safe |
| --- | --- | --- | --- |
| T. rex (12 m) | 1 | Hunts what moves or makes noise: someone walking within 45 m, a moving car within 90 m. Its [footfalls](#footfalls) boom and shake the view. On foot, it picks you up in its jaws, shakes you and bites; a car it rams. At a fence it can't pass, it roars. | Stay still (it notices you only within 9 m, a parked car within 14 m), creep with **C**, or hide |
| Raptors (human-sized) | 2 packs of 3 | Spot anyone in the open within 45 m, still or not, and [hunt as a pack](#raptors). | Huts and towers, a car, a horn or a gunshot |
| Pteranodons | 3 | Patrol the summit and ridges. [Now and then one comes for someone on foot](#pteranodons). | Hear the shriek; shoot it, or get in a car or a shelter |
| Compys (small) | 2 bands of 5 | Creep up on someone standing still and nip | Walk or run at them and they scatter |
| Mosasaur (13 m) | 1 | Patrols the deep water off the island, takes swimmers and bumps boats | Stay out of the water |

The paddocks hold the T. rex and raptors while the power is on; the pteranodons, compys and mosasaur roam free.

### Raptors

Each pack thinks as one. It spots you if any of the three can see you, and they call back and forth as they work.

- **Surrounding.** They spread into a half ring around you on the side they come from, about 12 m off.
- **If you stand still,** they stop and stare, then creep in a step at a time, closing the ring.
- **If you walk,** they keep the ring and keep pace.
- **If you run,** they give chase at 8.4 m/s, a little faster than you can run: one straight after you while the other two swing wide to cut you off. (Heroes who run faster can get away.)
- **Striking.** When the ring has closed, or one catches up with you, **one** lunges: the one you're least looking at.

There's always a way out:

- **A warning first.** They stalk for at least 4 seconds before the first lunge.
- **One at a time.** After a lunge, hit or miss, the pack pulls back and holds off for 7 seconds.
- **Never while you're down.** No raptor or compy goes for someone tumbling, getting up or held, or for 5 seconds after they're up again. Raptors back off a few meters and circle, so you can run, climb into a car or shoot.
- **A horn or a gunshot** scatters them for a moment, and they regroup farther out.

#### At the generator

The red fuel can has a raised open grip under the height of its spout. Keep the existing pickup, collision box and story triggers.

While you work on the generator they come in rounds, and they don't give up:

- **Scouts, cutting you off:** 4.5 seconds after someone takes the fuel can (2 seconds after the shapes below), if they're still more than 30 m from the generator, the two scouts spring out of the trees 22 m ahead of them on the way to it, one to either side of the line, snarling, and come for them. Anyone already near the generator with the can doesn't meet them.
- **When it's filled:** two more raptors come out about 80 m off (the scouts, if they haven't come yet). They prowl up and test you.
- **The pack:** once it's primed, as you start on the breakers, **the rest** come out from the other side (four more, or two after the fuel-can ambush), with any of the earlier ones that are still awake.
- **They come back:** a raptor that's been scattered or has lost sight of you doesn't wander off. Every 6 seconds, any that aren't hunting set off slowly toward the nearest player near the generator. Only putting them to sleep (30 seconds) stops them for a while, and the pack's arrival wakes the scouts.

Before they come, two things warn you:

- **Dead deer:** a doe and a buck lie on their sides beside the walk from the generator to the fuel can, there from the power cut until the story ends. With Settings → Blood and gore on, they lie in pools of blood with red wounds; with it off, there's no blood at all. Walking or driving within 15 m of them, your companions say what did it.
- **Shapes in the trees:** 2.5 seconds after someone takes the fuel can, a bolt strikes behind the treeline the scouts will come from, and three raptors stand there in its flash, about 50 m from the generator, looking at you, gone when the flash is. Everyone sees them, at the same moment.

### Pteranodons

An attack always gives warning, and they're rare:

1. **Circle.** It flies over to you, shrieks, and circles 20 m around you, about 13 m up, for 7 seconds, shrieking again every couple of seconds. This is your chance to shoot or hide.
2. **Dive.** Then it shrieks once more and dives, carries you off and drops you.

- **How often:** none comes for you in your first 30–60 seconds on the island. After one does, none comes for you again for 90–180 seconds. Only one at a time goes for each player.
- **Shooting one:** any hit, while it's circling, diving or carrying you, scares it off. It drops you if it has you, flies away, and none comes for you for 3 minutes. Hit it enough and it falls asleep, like any dinosaur. Its whole wingspan counts as a hit.
- **Hiding** in a car, hut or water calls it off.

### Shelters

- **Ranger huts** stand by the landing, Fort McDowell and each paddock but Parasaur Hollow. **E** at the door hides you inside: nothing finds or reaches you. **E** comes out.
- **Watchtowers** at the garrisons: **E** at the foot climbs to the platform, out of reach (and you can still shoot). **E** climbs down.

## Being attacked

- A T. rex or the mosasaur holds you in its jaws and bites you in half. Raptors, compys and pteranodons draw blood. It's cartoon blood on low-poly bodies: a burst of drops that splash where they land, and the two halves of your character.
- Knocked out by a dinosaur, you wake in the last ranger hut you hid in, or at the landing.
- **Settings → Blood and gore** (on by default) turns all of it off: no blood and no halves, only the toss and the usual knockout. It's each device's own, so players in one game can choose differently.
- Children are never shown bloodied or bitten, whatever the setting.
- This is the one exception to [weapons](18-weapons.md)' no-gore rule, which still holds everywhere else.
- **Superheroes** take more from the T. rex and mosasaur than from anything in town: their toughness counts half. A T. rex can't pick up Mr. Hangreen, who is bitten where he stands.

### Reach

A dinosaur reaches only what's beside it: someone flying over a T. rex or a raptor pack is out of reach, and more than 12 m above, they aren't noticed ([reach](15-animals.md#reach)). Pteranodons fly, so they can still come for someone in the air; the mosasaur takes only who is at the water.

## Weapons on the island

Every weapon and superpower only puts a dinosaur to sleep for 30 seconds, and a big one takes many hits (a T. rex 900 points of damage, a raptor 120, a compy one shot). A predator hit comes after you; one put to sleep lets go of whoever it holds.

The one exception is the park's own Apache: a dinosaur its chain gun or rockets bring down stays down until the park is reset (the island story starting or ending, or a reload).

## The people

Four characters of our own. What they say appears in a caption at the bottom of the screen with their name; urgent lines (the power cut, the chase) cut in over chatter, and what to do next is never dropped. On a touch screen the caption names buttons, not keys: "press E" reads "tap Use" ([what people say](30-touch-controls.md#what-people-say)).

| Who | Where | What they do |
| --- | --- | --- |
| **Mr. Pemberton**, the founder | By the ranger post | Greets you, welcomes you when the story starts ("we spared no expense!"), and talks the tour and story through over the radio (📻) once you've left |
| **Dr. Vance**, a paleontologist who studies things going wrong | By the post, then **with you** for the story | Explains the dinosaurs, worries about the systems, notices the weather, and tells you how to work the generator and get away from predators |
| **Jamie**, a stranded hiker | By the hut at Triceratops Flats | Comes with you when asked on foot (**E**), or climbs in when you stop a vehicle beside them; rides along whenever you drive |
| **Officer Brooks**, park security | With Jamie | Comes along, and **shoots tranquilizer darts** at any predator after you within 28 m: three put a raptor to sleep. She can't fight off a T. rex, and she doesn't fire into a fenced pen. |

- **Following:** companions walk behind you and ride along unseen when you're in a vehicle, listed under [Aboard](08-player-and-carjacking.md#whos-aboard). Picked up from a vehicle, none of them is left standing beside it; Officer Brooks' darts fly from the vehicle. Left waiting more than 60 m away, Jamie and Officer Brooks aren't aboard a vehicle you take somewhere else: you have to come back for them. Dr. Vance catches up if you get far ahead. Jamie and Officer Brooks wait if left far behind on foot.
- **The tour:** the founder narrates each exhibit and stop and the scientist answers; at the empty exhibits the scientist asks whether the park has any dinosaurs at all. Quiet stretches get more chatter.
- **The helicopters:** walk up to one of the park's helicopters (within 12 m) or climb in while the storm blows, and your companions say flying in this is madness: no seeing 80 m ahead, the wind, the lightning. Said once, and again if you come back to it two minutes later.
- **The story:** everyone remarks on the gathering weather, the power cut, the chase, each step at the generator, the raptors, the strays, the radio and the dawn. Bites, a T. rex nearby and raptors closing in draw warnings and advice.
- **Picking them up:** stop a vehicle on the ground (under 1.5 m/s) within 10 m of Jamie and Officer Brooks and they climb in, with no need to get out. During the tour, from the moment you're within 80 m of them or have seen Triceratops Flats, the objective reads **Pick up Jamie and Officer Brooks** and points at them until they're with you; it gives way to the crossing once the tour is over.
- **Starting the story** puts Jamie and Officer Brooks back by Triceratops Flats, your first stop, even if you brought them home before. Brought to the landing during the story, the job counts, and they stay with you until the story ends.
- **In the shared town** there's one Jamie and Officer Brooks, and one Dr. Vance, for everyone. Jamie and Officer Brooks go with whoever picks them up while nobody has them; everyone sees them follow that player, and sees Officer Brooks aim and her darts fly (only the device of the player she's with fires them, so the dinosaurs take each dart once). Brought to the landing, the job counts for everyone. Dr. Vance comes along with the host when the story starts, and goes over to another player who's at least 20 m nearer him. A player who leaves frees the ones they had. Alone, each player has their own, as before.

## Night and dawn

The island story is a night tour. Whatever the [Time of day](12-day-and-night.md#the-clock) setting or the clock says, it's night from the start of the story until the danger is over, so the lamps light your way and their going dark is unmistakable.

- **Nightfall:** starting the story, the sky wheels round to 10:30 pm over about 10 seconds. If it's already deep night (9 pm to 4:30 am), the hour you have is kept. It holds there; the clock in the location panel shows it.
- **A bright moon:** moonlight and ambient light are lifted a little, so dinosaurs can be made out, and the gathering storm doesn't darken the night further.
- **Storm mist:** the morning [marine layer](12-day-and-night.md#marine-layer) stays away, but a mist comes in with the storm, over the whole map. How far you see in it is the story's own, the same on every graphics setting and whatever the weather's haze. It closes in as the storm [grows](#how-fierce): about 2 km as the tour starts, 450 m after the second stop, 80 m once the storm breaks (about five of the [arrows on the road](#directions)) and **70 m at its height** (the generator and the escape), so headlights and lightning matter. Far hills fade into it, the sky low over them goes the mist's gray as it thickens (no ridgeline shows against the sky beyond the mist), and a lightning flash lights it from within, so a [glimpse](#glimpses) of a T. rex shows dark against it. It thins with the storm at dawn.
- **Dawn:** when the story is finished, the storm clears slowly (70 seconds) and the sun comes up over about a minute, into a clear morning. On **Cycle** the day carries on from there. A **Night** setting just stays night. Other pinned times are restored.
- **Quitting** the story brings the usual time back within a few seconds.
- **Together:** everyone in the game sees the same night, including someone who joins partway through. When the danger is over the server sets the shared clock to morning, so everyone sees the same sunrise.

## Lights

The park is lit, so you can see the moment its power fails:

- **Road lamps:** low lanterns every 36 m or so along Perimeter Road, Fire Road and the road up from the landing, and along the tracks within 200 m of a ranger hut, so the road by each tour stop is lit when the power goes.
- **Exhibit lights:** floodlights at each exhibit sign, and porch lamps on the ranger huts.
- **Fence lights:** an amber lamp on top of every third fence post.

Each lamp shines with a soft halo, day or night, and at night the road lamps and floodlights throw [pools of light](12-day-and-night.md#streetlights) on the ground. While the power is on they're all lit. When it fails they flicker for a moment and every one goes dark. As the generator's breakers go in they come back a set at a time: the road, then the exhibits, then the fences.

While the power is out, a red lamp blinks over the fuel can, and then over the generator, until it's running.

## The tour

The story's first step is a tour in your own vehicle: **Triceratops Flats**, then **Brachiosaur Valley**, then **Stegosaur Ridge**. As you come within 400 m of a stop, its herd wanders over to the road side, so there's something to see. On the way out of the landing you pass Parasaur Hollow, then two empty exhibits.

**The weather turns** as you go, a little more at each stop ([how fierce](#how-fierce)). As the tour sets off, faint lightning flickers now and then far out over the bay, its thunder a low rumble long after. After the first stop the sky darkens, the wind picks up and the flashes come more often; after the second it's heavy and dim, with spots of rain, and the lightning is nearer, brighter and more frequent, its thunder louder. It doesn't ground anything yet. The [storm](#the-storm) breaks at the third stop, and moments later lightning strikes right by Stegosaur Ridge and [the power fails](#the-power-cut).

## The storm

- The island story's storm comes over **the whole map** within half a minute, whatever the Weather setting: wind to 21 m/s, rain, big waves, low haze, lightning and thunder. A flash lights everything, and its thunder follows at the speed of sound. Over the island a flash may show a [glimpse](#glimpses) of a T. rex.
- **It breaks, then strikes:** see [the power cut](#the-power-cut).
- **A tree comes down** across Perimeter Road on the way back from Fort McDowell to the landing, about 1.3 km out from the fort: its torn-up root plate down the slope on the seaward side, its trunk slanting across the road, and its crown stopping short of the bank on the other side. That leaves a gap of about 3.3 m between the crown and the bank, room for a tour car or a Humvee with a meter or so to spare (about one and a half of them wide), so you slow down and squeeze through. There's no way round the root end. It's there while the storm blows.
- While it blows, nothing takes off: airplanes only taxi, helicopters and the jet pack stay down. Anything already in the air is buffeted and told to land.
- Boats can't cross a ring 150 m outside the island: they're pushed back to the side they came from.
- It clears within 20 seconds if you quit the story, and over 70 seconds at [dawn](#night-and-dawn); then the Weather setting applies again. Superheroes' own powers still work.
- **One storm for everyone.** Its strikes come at moments and places set by the shared clock, as often and as far off as [how fierce](#how-fierce) it is. Every player sees each flash at the same moment and hears its thunder after their own distance from the strike, at the speed of sound. The strike that breaks it comes as everyone sees the storm break. A glimpse is placed off to one side of where you look, so it's yours, but it's chosen by the strike: players side by side looking the same way see the same shape.

### The power cut

The storm breaks with the third stop seen, the lamps still lit. 2.5 seconds later a bolt hits beside that stop (about 40 m off the road, on the far side from the park's middle): a full flash and a crack of thunder at once, and you watch the lamps along the road stutter and go dark. The objective says the lights just went out while everyone works out what happened ("...that's odd. The lights just..." / "That bolt hit the line. The power's out. So are the fences."); only then, 14 seconds after the strike, does the crossing start, with the new goal and someone saying to drive to the generator at Fort McDowell.

- **In the dark:** with the lamps along the road and by the stop lit until then, you see them die. Road lamps stand along Fire Road and the tracks by every ranger hut, so the road you came in on goes dark too.
- **Together:** the power is the server's; every player sees the bolt and the lamps die at once, and hears the same lines.

### How fierce

The story sets how fierce the storm is, and it works up to that over a few seconds (a full storm in 30). Lightning comes in four kinds by how fierce it is; each kind's flashes are one in each so many seconds, within the first few of them, chosen by the shared clock:

| Fierceness | Lightning | Flash | Flash to thunder |
| --- | --- | --- | --- |
| Under 0.12 | None | | |
| 0.12 and up | One in each 30 s (within 10), 5–7 km off | Faint (0.12) | 15–20 s |
| 0.25 and up | One in each 20 s (within 8), 3.5–4.9 km off | Dim (0.22) | 10–14 s |
| 0.4 and up | One in each 15 s (within 6), 2–3.4 km off | Under half (0.38) | 6–10 s |
| 0.6 and up | One in each 11 s (within 5), 0.9–2 km off | Bright (0.7) | 3–6 s |
| 0.8 and up | One in each 8 s (within 4), 300 m–1.2 km off | Full | 1–3.5 s |
| 0.95 and up | One in each 6 s (within 4), 40–700 m off | Full | Under 2 s, at times none to speak of |

| Step | Fierceness |
| --- | --- |
| The tour, setting off | 0.15 |
| After the first stop | 0.3 |
| After the second | 0.45 |
| The power cut | 0.6 |
| The crossing | 0.85 |
| The generator | 1 |
| The escape | 1 |
| The round-up | 0.85 |
| The radio | 0.75 |
| Camp Reynolds | 0.65 |

So it rolls in: through the tour the lightning is far out over the bay and its thunder a low roll long after each flash; it comes nearer at each stop; once the storm breaks it's all around, a second or so between flash and thunder; and at its height (the generator and the escape) the crack comes with the flash or hardly after it.

Only full flashes show a [glimpse](#glimpses). The story's own [sightings](#sightings) bring their own bolt. A far flash lights up the sky and mist, but hardly the land around you (that by the cube of its brightness).

### Thunder

Thunder is [recorded](10-sound.md#recorded-sounds) (Pixabay: a big close clap, a middling strike, a thunderstorm in rain and a long dry distant roll), chosen by how far off the strike was, and heard from the way it struck:

| Distance | Recording | Loudness | Sound |
| --- | --- | --- | --- |
| Under 350 m | A **clap** (2 variants) | Full out to 400 m | Sharp and bright, little echo |
| 350 m–1.6 km | A **strike** (2 variants) | About 2.5 dB softer at each doubling of the distance past 400 m | Duller, echoing off the hills more |
| Past 1.6 km | A **roll** (3 variants) | Its recording played 3 dB up on the strike's; down to about a third of that at 7 km, still heard over the rain | Low and muffled (its highs fall off with distance, to 550 Hz), half of it the hills' long echo |

Each is played a little higher or lower. All three play 3 dB louder than loudness leveling first set them (−6, −7.3 and −4.3 LUFS), and every strike 3 dB up on that again, so 6 dB in all, set by ear in the [sound lab](10-sound.md#sound-lab). Until the recordings load (they load the first time the storm or the island is near), a synthesized rumble stands in.

### Glimpses

A T. rex silhouette, there for one flash and gone. It's a rare scare, never a thing you can catch out:

- At most **3 in a storm**, at least 45 seconds apart. A full flash looks at up to 24 spots for one, so one usually shows when it may.
- **Ahead, among the trees, out in the mist:** 38–50 m off (at least 30% of it showing through the mist at its height), a little to one side of where you look (0.15–0.4 radians, never dead ahead), with at least two trees within 12 m of it and nothing between you and it (as for a [sighting](#sightings)), and at least 15 m off every road and path, so it's never in your way. Never out in the open.
- It lasts **one flash** and doesn't come back to the same spot. Drive within 35 m and it isn’t drawn.
- None while the real T. rex is within 200 m, or is [chasing you](#the-chase), or in the lull between its bursts.

### Sightings

Besides the storm's chance glimpses, the story shows you the T. rex on purpose, twice on the crossing, before it ever comes for you:

- **When:** 12 seconds into the crossing (unless someone has already got within 200 m of Fort McDowell); then at [the fork](#the-fork).
- **What:** a bolt strikes beyond it and, in its flash, a T. rex stands 26–42 m off, inside the mist, a tenth to a third of a radian to one side of where you're looking, so it's in view as you drive (on dry ground, at least 6 m off every road and path, never within 25 m of you, and in plain sight: no hill, building, pole or tree within 2 m of the line from your eyes to its head), crying out. A story's bolt flickers on for over a second (three bright stabs, never quite dark between), long enough to see it; it's gone when the flash is. Everyone sees a flash, each their own T. rex in their own view.
- **Waiting for a view:** with nowhere in sight just then (deep in the woods), it waits, looking again four times a second as you move on, until somewhere is; after 10 seconds without, the bolt strikes and it roars from somewhere unseen. Along the crossing there's somewhere in sight within 120 m of every point of the road.
- **Said:** your companions react to each one, and the HUD keeps pointing at Fort McDowell.
- The third sighting is the [raptors at the generator](#at-the-generator), shown whether or not the second came.

### The fork

About 1 km into the crossing, Perimeter Road, on its way north to Fort McDowell, splits from a service road that climbs to the fort the other way. The two leave barely 50° apart, the T. rex's branch bearing left, so both lie ahead as you drive up to the junction. Both reach the fort, the service road less than 150 m longer.

- **Waiting there:** as the crossing starts, the real T. rex is placed standing in the road 30 m down the left branch, Perimeter Road's, facing the junction, instead of off in the trees. That's the way the directions and the arrows on the road first point. It holds there through the crossing: it turns to watch anyone within 150 m, and doesn't hunt or chase. A car that comes within 20 m of it makes it roar (again every 6 s while the car stays close); someone on foot within 15 m it hunts as usual, standing still or not.
- **Seen:** when someone comes within 30 m of the junction, a bolt strikes beyond it and in the long flash it cries out, standing in the road dead ahead (the second [sighting](#sightings), for everyone). Your companions shout to go right, that road gets to the fort too.
- **The way changes:** from then on the [directions](#directions), the route on the maps and the arrows on the road keep off the T. rex's road and take the right branch, passing it some 24 m off.
- **After:** once the generator is reached it walks off toward the fallen tree, where the [chase](#the-chase) starts from later.

### The chase

With the power back on, you [escape](#the-story-blackout) from Fort McDowell to the landing at Ayala Cove, about 3.2 km by road, and the T. rex comes after you in two bursts, **whatever you're in or on**: a car, a bike, a horse, on foot or as a hero. In a car it's meant to be close and frightening, never unfair: it stays right behind you whatever you do, and only hurts you if you stop. Out of one, being caught is a real consequence.

- **First burst:** once someone is on the move on land, 150 m or more from the generator (driving a car or bike at least 5 m/s, or out of any vehicle, on foot, a horse or as a hero, at least 1.5 m/s), it bursts out about 35 m **behind** them in the flash of a bolt, crying out (screech and roar), and follows the line they took, so it never cuts a corner or turns up in front. The screen shakes with its footfalls, the HUD says not to stop ("The T. rex is behind you! Don't stop!"), and your companions shout.
- **The tree:** it keeps on your tail until you come within 8 m of the [fallen tree](#the-storm). There it stops short and roars: it can't follow you through the gap.
- **The lull:** it isn't gone. It hangs back about 130 m along your line, out in the mist, where you can still hear and feel its footfalls but hardly see it. It doesn't ram. Your companions wonder if you've lost it.
- **Second burst:** after you've driven 500 m more, a bolt strikes and it bursts out of the trees about 35 m behind you, from the high side of the road, for the run down to the landing.
- **Pace:** up to 20 m/s (72 km/h). It tries to stay about 18 m behind, matching your speed. Drive slowly and it closes right up behind you; floor it and it falls back a little, but once it's 110 m back, out of sight, it makes up the ground unseen to 100 m, so it's never lost. It **rams** you (6% damage and a shove, then drops back a moment) only if your car is all but stopped (under 2 m/s) and it's within 7 m.
- **Out of a vehicle** (on foot, on a horse, a hero) it doesn't hold back: it closes in at 1.5 m/s faster than you're going (at least 7 m/s, up to its top 20 m/s), and when it's within 7 m and its jaws reach you, it **catches** you: picks you up, shakes you and bites, as when it [hunts](#being-attacked), so you're knocked out and wake in the last ranger hut you hid in, or at the landing. Mr. Hangreen, too heavy to pick up, is bitten where he stands. From 35 m back a runner has about 20 seconds to get into a car or a hut. Only a hero faster than it, or flying out of its reach, gets away.
- **Roaring:** it roars as it bursts out, and again every 7 seconds while it's on your tail.
- **The kill:** on the second burst, as the car it's after comes within 30 m of the road beside Parasaur Hollow, a parasaurolophus bolts out across the road 10 m behind the car, between it and the T. rex. The T. rex leaves the car for it, catches it in a few strides and bites three times, 0.8 s apart, roaring, while it honks high; each bite throws blood with gore on. On the third it goes down, and the T. rex stands over it, feeding. It lies there for the rest of the story, in a pool of blood with gore on (just lying there with it off). Your companions shout about it, and the HUD says to keep going to the landing.
- **At the landing:** reaching the landing (within 70 m of the ranger post) while it feeds, your companions talk it over for 14 seconds. Then it comes for you after all: out of the mist up the road you drove, to just outside the gate, where it stops short as below, and they say it won't come into the lights. The escape is over once it has run off.
- **It ends at the gate:** when your car passes through the park's gate on the road down to the landing (within 12 m of it, or within 70 m of the ranger post), it doesn't follow. It runs on to just outside the gate, 8 m short of it, and stops; turns side on, its head toward you; and after a second screeches and roars (its cry), while a bolt strikes behind it and its long flash shows it black in the gateway. Three seconds later it turns and runs off back up the road at full speed toward its paddock. Then the escape is over once it's 100 m from everyone, or 20 seconds later.
- **Getting out doesn't stop it:** it comes on after you on foot, as above, so a wrecked car means a dash for a hut or [another car](#vehicles); one you get into it chases as a car. Hiding in a hut, or getting onto or over the water (swimming, in a boat, or a hero flying out over the bay), calls the burst off, as does catching you: the next burst comes after you've gone 500 m more. Put to sleep, it bursts out again when it wakes. Anyone else is left alone; it's after one player.

## The story: Blackout

Start it at the **ranger post** by the landing (the map board with the park's lamps). The HUD shows what to do and the minimap points there; a **motion tracker** marks dinosaurs on the move within 150 m.

### Directions

The way to each step is shown as for any [objective](13-navigation.md#on-screen), and more plainly, since the island's roads have no names for the sign to call out:

- **Before the story,** anywhere on the island, the objective is **Start the island story at the ranger post**, pointing at the map board, instead of whatever the town's story wants on the mainland.
- **Each step is named:** the next tour stop (Triceratops Flats, Brachiosaur Valley, Stegosaur Ridge), Fort McDowell on the crossing, the fuel can and the generator, the Ayala Cove landing on the escape, the radio mast, Camp Reynolds and Point Blunt. The objective's distance and the sign's last leg (**Arrive at Triceratops Flats**) use the name. On the tour the objective says what to do, **Opening night: drive to tour stop 2 of 3**, with the stop's name and distance under it, and at each of the first two stops Mr. Pemberton names the next: the first one in tour order you haven't seen yet, the one the objective points to, since the stops count in any order ("Next stop: Triceratops Flats!", or with one left "Last stop after this: Brachiosaur Valley!"). At the last one he names none.
- **Arrows on the road.** Driving to one, orange arrows hover over the road along the next 160 m of the route the minimap draws, every 15 m, pointing the way to go, as on the [snowplow runs](48-seasons.md#the-snowplow). They follow the route when it's worked out again, and go when you arrive, get out, fly, take a boat, or pick another place under Directions.

| Step | What you do |
| --- | --- |
| Opening night | [Tour the park](#the-tour): visit the ranger huts by Triceratops Flats, Brachiosaur Valley and Stegosaur Ridge, at [night](#night-and-dawn), as the weather turns |
| The storm | It breaks as you reach the third: the power fails, the fences drop, a tree comes down across Perimeter Road, and [every dinosaur gets out](#dinosaurs), the T. rex well away to the north |
| The crossing | Get to the generator at Fort McDowell. No chase yet: your companions talk the tension up, and the T. rex shows itself twice in lightning flashes ([sightings](#sightings)) |
| The generator | Take the fuel can by the hut, fill it, prime it twice and throw three breakers (**E** each, on foot). The HUD says each step and its key, and to get out of your vehicle first. On the way to the can lie [dead deer](#at-the-generator), and once you have it, raptors stand in a flash. Then they come in [rounds](#at-the-generator): two scouts once it's filled, the pack at the breakers. Each breaker lights a lamp on the post |
| The escape | The power's back and the fences are live. Get back to a car and drive to the landing at Ayala Cove, with [the T. rex after you](#the-chase) whatever you're in or on, squeezing past the fallen tree on the way |
| The round-up | The plant eaters walk home, and the strays (T. rex and raptors) prowl just outside their own paddocks. [Flare them home](#the-round-up) |
| The radio | Restore the radio mast on the summit |
| Camp Reynolds | Shelter in the camp's hut for 15 seconds while the storm blows itself out |
| Dawn | The storm clears and your Apache waits above Point Blunt, kept for good |

- **Tools:** a car's horn sends raptors and compys within 30 m running (gunshots do too), flares lure strays, and every weapon works as a tranquilizer.

### Saving your place

Playing alone, how far you are through Blackout is saved in the browser as you go (`anything-simulator.blackout.v1`, a [progress](41-menus.md#your-save) save). A reload picks the story up at the start of the step you were on, wherever you are, with the minimap pointing the way as before:

- **The tour** keeps the stops you've visited.
- **The power cut and the crossing** pick up at the crossing: the storm on, the power out, every dinosaur out of its paddock and the T. rex at the fork. Its sightings come again.
- **At the generator** the fuel can, the fill, the primes and the breakers you've done are kept, with the storm on, the power out and the dinosaurs out again.
- **The escape** starts again from wherever you are: the T. rex comes after you once you're on the move away from the fort.
- **The round-up** brings every stray out again, just outside its own pen.
- **The radio and Camp Reynolds** pick up as they were; the 15 seconds in the hut start over.

Ending the story from the menu, or finishing it, clears the save; **Start over** clears it with the rest of your progress. Anything unreadable starts fresh. On the home network the server's story is everyone's and nothing is saved here; back alone, your own picks up again.

### The round-up

A stray only goes home to its **own** pen, following a flare.

- **Flares:** every ranger and every park vehicle carries them, as many as you need. At the fence of a stray's own pen (within 12 m, so from a car pulled up on the road beside it too), with that stray within 150 m, **E** throws one over, and the prompt says so ("E · Throw a flare out of the window"). In a vehicle, E throws it out of the window instead of getting out, so the safe way is to drive up alongside the fence. Not in a vehicle on fire or burnt out: there E gets you out, as anywhere. That's any vehicle, a Humvee with its gun too (its gun is aimed by looking and fired as usual, and E stays the flare), and from a passenger's seat as well as the driver's; on a touch screen, **Use** throws it.
- **Where:** the objective names the nearest stray and says where to go ("Lure the T. rex home · go to the red lamp", "Lure the raptors home · go to the red lamp"), and points at the spot on that pen's fence nearest the stray, labelled with the pen's name. Within 40 m of it, the objective says what to do there: "At the red lamp, press E: throw a flare". The red emergency lamp blinks over that spot. The marker is never on the dinosaur itself.
- **The wrong pen:** at the fence of another pen, the HUD says that no stray of this pen is near, and names the pen to go to.
- **A flare** burns red where it lands, inside the pen, for 20 seconds. The stray goes after it, and the HUD says it's home and how many are still out.
- **Taught:** when the round-up starts, Dr. Vance explains flares, the own-pen rule, and to stay in the car near the T. rex.
- **X** twice ends the story and puts the park back, as does the pause menu's **End the island story** button or fast travel off it, each asked first ([Ending early](24-activities.md#ending-early)). An Apache already earned stays.

## Bald Hill's wild dinosaurs

Out on Bald Hill, the island in Phoenix Inlet ([the map](03-mill-valley-map.md)), a second herd lives free, with no fence, paddock, story or park: a surprise for whoever lands there. It's a herd of its own (`src/gameplay/bald-hill.ts`), apart from the park's, so either can be changed without the other.

- **Who:** two brachiosaurs, three parasaurolophuses, two triceratops, two stegosaurs, a pack of three raptors and a T. rex. Each kind keeps together, wandering within 90 m of where it's living on dry ground. They start with the T. rex on the summit and the raptors on the wooded slope west of it.
- **They explore the island.** Nine haunts are spread over it, from the north finger to the south shoulder. Every 2–5 minutes each kind moves on to another haunt, one no other kind holds and not one of the last three it lived at, and lives there. They find their way over dry ground, round the coves and through the island's narrow neck.
- **Nobody lives there.** No town traffic or townspeople go onto the island (anywhere within 950 m of its summit, which takes in all its trails and none of the mainland across the water), even with you standing on it: it's the dinosaurs'.
- **Found, not listed:** no fast travel, no row on the Activities tab and nothing on the map's lists. You get there by boat ([Phoenix Landing](40-watercraft.md#phoenix-landing) is across the water), by air, or swimming.
- **Loose, as the park's are in the storm:** the plant eaters graze, honk, charge and swing; the T. rex and the raptors hunt whoever they notice, as [the predators](#predators) do. A brachiosaurus can be fed. Weapons put one to sleep, and the park's Apache puts one down for good.
- **The hunters get hungry.** The T. rex is hungry 1–2½ minutes after the herd wakes and again 4–7 minutes after it last fed; the raptor pack after 45 seconds to 2 minutes, and again 3–5 minutes after feeding. Hungry, with nobody to hunt, a hunter goes for the nearest plant eater it can see, 120 m for the T. rex and 80 m for the raptors, never a brachiosaurus; with none in sight, its kind moves to the haunt nearest the plant eaters. A hunter knocked out on a hunt was beaten: it gives up, isn't hungry again for 2 minutes and keeps clear of that kind for 10.
- **The chase.** The T. rex runs at 9 m/s and bites hard; the raptors run at 10 m/s, the nearest straight at it and the others to either side, biting one after another. A plant eater brought down lies asleep for 30 seconds while its hunters feed at it, heads down, for 20; then they're fed, and it gets up and goes. They give up after 40 seconds, or once it's farther off than they can see.
- **Prey run or fight back.** A plant eater being hunted, or with a hunter on the chase within 40 m, runs from it, a parasaurolophus honking and the others bellowing, turning along the shore where the water's in the way. A triceratops stands its ground instead, stamping, and charges a hunter within 20 m and gores it; a stegosaurus swings its tail at one behind it, enough to put a raptor down; a brachiosaurus just walks away.
- **Rivals.** The T. rex goes for any raptor within 25 m, hungry or not, and one bite puts a raptor down; the raptors keep away from it, unless it's weakened, under 40% of its strength (from a triceratops, a stegosaurus or your weapons): then a hungry pack mobs it.
- **People come first.** A hunter after a dinosaur turns on someone it notices within 30 m, and the raptors on whoever their pack is after, as the park's do.
- **Called off, it stays at home.** One sent home (a T. rex giving up a chase on a car) walks back toward its home and keeps it: with no paddock to go into, it goes on wandering from there.
- **Knocked out by one,** you come to at Phoenix Landing across the water (`You come to at Phoenix Landing.`), not at Mesozoic Mountain.
- **Only Bald Hill's** explore and hunt each other: the park's herd is as it was.
- **They move only while someone is within 600 m of the island**, are solid, call and step as the park's do, and aren't in the [field guide](#extras), which is the park's.
- **Two off-roaders** wait on the island, facing up the hill: one on a shoulder above the east shore, across the water from Phoenix Landing, and one on the flat by the houses at its north-east end.
- **Playing together:** on the home network they're the server's, shared as a kind of their own (`baldhill`), with ids apart from the park's dinosaurs.

## Extras

Each player's own, saved in the browser, and listed in the journal (**J**) under Mesozoic Mountain.

- **Field guide:** each kind of dinosaur is added, with a fact about it, the first time you're within 40 m. With [`?discover=off`](22-story.md#items-and-discoveries) in the address nothing is added, and no "New in your field guide" line covers the prompt.
- **Photo safari:** **P** with a dinosaur within 60 m and 25° of your view takes its picture for the guide (marked 📷).
- **Amber:** eight glowing pieces hidden by the huts and on the summit; walk into one to collect it.
- **Ranger jobs:** feed three brachiosaurs; bring Jamie the hiker and Officer Brooks from Triceratops Flats to the landing ([the people](#the-people)); collect all the amber; photograph every kind.

## Playing together

Every phase works alone and on the home network. Others see you hidden in a hut, up a tower, held, bitten (with blood if their own setting allows) or creeping. The dinosaurs, fences, gates, hut doors, power, storm and story progress are the server's, shared by everyone, as the town's NPCs are now ([kinds and shared state](31-multiplayer.md#kinds-of-things-in-the-shared-town)). The story is co-op only: it can't start during deathmatch or capture the flag. Anyone may start it; the chat says who; the host may end it.

## Limits

- Dinosaurs are simulated and drawn only near players, so the town costs no more than before. Measure the page's memory on a touch screen before and after each phase.
- Models are made in code ([low-poly look](07-low-poly-look.md)). Thunder is synthesized, as the rain is. The dinosaurs' calls are short recordings, credited in [ASSET_CREDITS.md](../public/ASSET_CREDITS.md).

## Phases

Built in order, each with its checks; playtested together at the end.

1. Shared kinds and shared state in the networking, with nothing new to see.
2. The park: landing, marina, vehicles, fences, garrisons, fast travel.
3. Plant eaters.
4. Predators, shelters, being attacked, the gore setting.
5. The storm.
6. Blackout, and the Apache.
7. Extras.

## Checks

| Check | Pass condition |
| --- | --- |
| The island (`mesozoic.test.ts`) | On the real map: no town traffic or parked car on any island road, monsters' safe area covers it, and the shore of Tiburon is outside it. |
| Bald Hill's herd (`bald-hill.test.ts`) | On the real map: the herd is two brachiosaurs, three parasaurolophuses, two triceratops, two stegosaurs, three raptors in one pack and a T. rex, every one starting on dry ground on the island, each kind's home apart from the others', with ids apart from the park's and its own name on what it can be hit by. None moves with nobody within 600 m. With someone standing on the island, in 5 minutes none leaves dry ground or goes more than 150 m from its home, and the T. rex comes after someone walking near the summit. Nine haunts or more, all on the island and at least 150 m apart, reach from its north finger to its south shoulder; over 45 minutes with the hunters never hungry, every kind lives at four haunts or more, getting within 60 m of each, and none ever leaves the island. A hungry T. rex runs down a parasaurolophus 50 m off, which runs, and feeds at it, and then isn't hungry; a hungry raptor pack does the same, all three feeding. A triceratops gores a hungry T. rex coming for it; the T. rex goes for a raptor within 25 m, which runs; a hungry pack mobs a weakened T. rex; a T. rex after a parasaurolophus turns on someone walking within 30 m; the park's herd never hunts its own. A brachiosaurus can be fed and any of them put to sleep; the park's herd is the same as before, and has no T. rex or raptors on Bald Hill. Two off-roaders stand on the island on dry, level ground off any road, one on the east shore across the water from Phoenix Landing and one by the houses at the north-east end. |
| Bald Hill, nobody about (`bald-hill.test.ts`) | The summit and every haunt are on Bald Hill, Phoenix Landing isn't, and no paved road touches it. With the town filled in around someone on the summit, and after a minute of traffic, no car or townsperson is on it. |
| Bald Hill, home and the wake-up (`bald-hill.test.ts`) | Every one sent home goes on for a minute without error and keeps a home. Knocked out by one on the island, you come to within 1.5 km of Phoenix Landing, off the island, told so. |
| Bald Hill shared (`bald-hill.test.ts`) | Bald Hill's herd is its own kind, `baldhill`, apart from the park's `dinos`: it packs and mirrors its own dinosaurs, and a hit or a grip by its name reaches them. |
| Getting there | The landing is the island's only fast-travel place, on dry, level ground within 150 m of Ayala Cove's dock. The marina has a speedboat, bowrider and jet ski and is not a place. No Apache, and no Angel Island Barracks. |
| Exhibits and lamps (`park-tour.test.ts`) | Eight signs beside the road, Parasaur Hollow seen from it; road lamps along Perimeter Road, never on a road or in a pen; fence lamps on posts; all well formed and in budget. |
| Gate and garrisons | The gate stands across the road up from the cove, its opening wider than a Humvee. Each helipad is on level ground with an MD 500 on it, and each garrison has a ranger truck, a rescue truck and a watchtower. |
| Vehicles | Two tour cars and a ranger truck wait within 60 m of the arrival, all in park paint. On the real map every ranger hut has a park vehicle within 150 m, no point of Perimeter Road is more than 500 m from one, and none stands on a road, in a paddock, or near the fallen tree, the fork or the gate. Each livery colors the body as the table says, wears the claw marks and badge, keeps the body's shape, and other paints are untouched. |
| Paddocks | All six are on the island and dry, apart from each other, at least 5 m clear of every road, track, path and trail, and clear of buildings, the jet pack rack, viewpoints and acorns. Fence runs join into a closed ring, each 6 m or shorter, solid to a car and to someone on foot, and no tree stands within 3 m. |
| Signs and props | The gate reads MESOZOIC MOUNTAIN. Gate, watchtower and fence are well formed and in budget, and their colliders match what's drawn. |
| Plant eaters (`dinosaurs.test.ts`) | Thirteen in all, each in its own paddock, standing on the ground. After ten minutes of game time with a player at the fence, every one is still inside its paddock, and they have moved. With nobody near the island they rest. |
| Temper (`dinosaurs.test.ts`) | A triceratops warns, then charges a player within 18 m, who is hurt and thrown; a car it hits is damaged. A stegosaurus swings at a player behind it, not in front. A brachiosaurus lowers its head to be fed. A predator nearby makes the parasaurolophus honk. |
| The people (`park-banter.test.ts`, `park-company.test.ts`) | Lines play one at a time, urgent ones cutting in, only from those there; each moment of the tour and story says its own once. Companions follow and ride; the officer shoots only predators after you within reach, not into pens. |
| Night and dawn (`park-night.test.ts`, `lobby-server.test.ts`) | Night falls at the start and holds, a joiner sees it at once, dawn rises slowly to the clock's morning and quitting returns the time; the storm's mist closes in step by step with how fierce the storm is (110 m at its height), the same on every graphics setting from the tour's start and thinning high up; the server sets the shared clock to morning when the story ends on Cycle. |
| The tour (`park-story.test.ts`, `storm.test.ts`) | The stops come in order; each stop's herd comes over as you near; the storm grows as the tour sets off and after the first and second stops, its lightning faint and far at first, then nearer, brighter and more often, never grounding anything; it breaks at the third with a strike beside it, and is fiercest at the generator. |
| Escapes (`dinosaurs.test.ts`, `park-story.test.ts`) | With the fences live, no dinosaur outside a pen walks into one. When the story cuts the power every penned dinosaur is outside its fence, none within 40 m of a player, and stays out; when it returns the plant eaters walk back in. |
| Footfalls (`dino-motion.test.ts`, `dino-sound.test.ts`, `dino-sync.test.ts`, `shake.test.ts`) | A step sounds each time a T. rex's foot plants as drawn, sparse walking slowly, about 85–90 a minute at full chase and never over 95 at any speed, the same moments on every device, with no step skipped or doubled as it speeds up or slows; running, each foot is down for no more than 4.2 m of ground and the body rises between footfalls; the thud is most of it up close and the echo far off, both fading with distance; a near step jolts the view more than a far one, a jolt dies away before the next step, steps are felt out to 70 m and close by never build past 1.5°. |
| Calls (`dino-sound.test.ts`) | Each state has its call, as the calls table says, the plant eaters each their own; the T. rex growls as it prowls, snarls hunting (again and again), roars chasing (again and again) and cries out far off; grazing plant eaters and a T. rex out of its paddock call now and then, the same moments for everyone; a circling pteranodon shrieks again and again; every recorded call is a listed sample at a sensible level, pitch and range. |
| Pteranodons (`predators.test.ts`) | One circles at least 5 s, shrieking, before it dives; none comes too soon after you arrive or after the last; only one at a time per player; a hit while circling or carrying sends it off, drops you and buys 3 minutes; hiding calls it off. |
| Sleep (`dinosaurs.test.ts`) | Enough hits put a dinosaur to sleep, a brachiosaurus far more than a parasaurolophus; it wakes after 30 s with its strength back. One the park Apache brings down stays down until the park is reset. |
| On the network (`dinosaurs.test.ts`) | The server's dinosaurs reach a player near the island, mirror onto their device where the server has them, and a hit there counts on the server. |
| Predators (`predators.test.ts`) | The T. rex notices a moving player but not a still or hidden one, picks one up and bites, rams a car, can't pick up anyone too heavy, and roars at its fence. Raptors spread into a half ring, stare and creep up on someone still, run down someone running with flankers cutting ahead, call to each other, strike one at a time from out of view, warn first, and never strike someone down or just up (`raptor-pack.test.ts`). A pteranodon carries someone off and drops them, not from shelter. Compys nip someone still and run from someone running. The mosasaur takes a swimmer and stays in deep water. |
| Being attacked (`predators.test.ts`) | A T. rex bite ends you, in halves with gore on and with no blood with it off. A raptor draws blood without halving. You wake in the last hut you hid in, or at the landing; hidden, nothing reaches you. A superhero takes more from a T. rex, and Mr. Hangreen can't be grabbed. |
| Glimpses (`glimpses.test.ts`) | No more than three a storm, 45 s apart, out in the mist a little to the side of ahead, among trees and in plain sight, clear of roads and the real T. rex, found among several spots when the first won't do; each lasts one flash and is never drawn close. A sighting always stands, nearer and in view, clear of roads, and only in plain sight (no hill, wall or tree on the line to its head); with nowhere in sight it looks again four times a second, and after 10 s roars unseen. |
| Sightings (`park-story.test.ts`, `park-banter.test.ts`, `storm.test.ts`) | The first on the crossing at its time, none once someone is near the fort; the second at the fork; the raptors' once the fuel can is taken; each said once; a story's bolt lights it for over a second. |
| The fork (`park-story.test.ts`, `mesozoic.test.ts`) | On the real map the fork is on the drive from the third stop to the fort, the T. rex's spot 20–40 m down the branch that drive first takes, nearly dead ahead as you come up; keeping off that branch there's another way to the fort under 150 m longer that passes it more than 15 m off, also ahead as you come up. With the crossing, the T. rex stands there facing the junction and stays, hunting no one in a car; it roars at a car within 20 m; nearing the junction shows the sighting; reaching the generator sends it off. |
| The chase (`chase.test.ts`, `park-story.test.ts`) | Never on the crossing. On the escape it starts once someone drives, rides or runs away from the fort, behind them, and not for someone standing about; follows its line and keeps up, closing in on a slow car but ramming only a stopped one; catches up unseen when left far behind; stops at the tree and hangs back in the lull without ramming; bursts out again 500 m on; roars again and again on your tail; on the second burst past Parasaur Hollow it leaves the car for a parasaurolophus and kills it with three bites, feeds, and once you've reached the landing and talked it over comes to the gate; at the gate it stops short outside it, stands side on and roars, then runs off, and the round-up follows once it's away. Out of a vehicle it keeps after you, closes in faster than you run and catches you; a hut or the water makes the burst wait. |
| The fallen tree (`mesozoic.test.ts`) | On the real map it lies on the escape's road; a car can get past it only through a gap 3–3.6 m wide between its crown and the bank, and not round its root end. |
| Dead deer (`mesozoic.test.ts`) | Each lies on dry ground near the walk from the generator to the fuel can, off the road and clear of the hut, generator and tower. |
| The storm (`storm.test.ts`, `storm-grounding.test.ts`) | It rolls in over 30 s and out over 20 s; strikes flash and thunder follows by distance; each kind of lightning comes as often, as far off and as bright as its table says, far off with long delays as the tour sets off and nearer at each stop, some of it at its height under half a second from flash to thunder; thunder is heard from the strike's way, a clap close by, a strike farther and a roll far off, quieter, duller and more echo the farther; it overrides any weather setting and lets go of it. Airplanes and helicopters can't take off; boats can't cross the ring either way. |
| Directions (`blackout.test.ts`, `navigation.test.ts`) | Before the story the objective points at the ranger post; each step's objective is named for its place. Arrows lie along a route every 15 m, starting 7.5 m in, each pointing along its stretch, and the shown ones run from just behind you to 160 m ahead. A route kept off some roads takes another way, or none. On the real map, every step is reachable by car from the one before. |
| Blackout (`blackout.test.ts`, `park-story.test.ts`) | Each step happens only in reach and in order, from the ranger post through the tour, storm, generator, escape, round-up, radio and camp to the Apache, which is kept. The T. rex breaks out with the power; at the generator two raptor scouts come once it's filled and the other four from the other side once it's primed, waking the scouts, and any that lose you come back while you work; a flare over the fence brings a stray home to stay. The round-up points at the fence of the nearest stray's own pen, never at the stray, names another pen at its fence, and says where a flare lands. Only the host ends it on the home network; ending puts the dinosaurs back. |
| Saving your place (`park-story.test.ts`, `blackout.test.ts`) | Each step saves what a reload needs and the power cut saves as the crossing; off and done save nothing; a save picks up each step with the storm, power and fences as that step has them, the generator's tasks kept and the dinosaurs out again where the step wants them; anything unreadable or out of range is refused. |
| Extras (`park-extras.test.ts`) | Every species has a guide entry; amber lies dry and open outside the paddocks and is collected once; seeing and photographing note the species, only when facing it; feeding and leading the visitor home tick their jobs; left waiting far behind, they don't come along in a car taken elsewhere (nor count as aboard); it's saved, and anything unreadable starts fresh. |
| Models (`dino-models.test.ts`) | Each part of each is well formed (finite, and every face's normal agreeing with its winding: the pterosaur's notched wing membranes had a face inside out each until filled as outlines), within 2,500 triangles, at its size, feet on the ground; walking, its feet keep pace with its speed. |
| In the browser, the story (e2e) | Blackout from the ranger post to the Apache: the objective pointing at the ranger post before it starts, the first stop named on the sign, orange arrows on the road ahead of a tour car driving there, the founder's welcome, the storm breaking with the lamps lit, a bolt putting them out and the crew's lines before the new goal, the lamps coming back, the T. rex sighted in a flash on the crossing, the T. rex in the road at the fork and the directions keeping off its road once it's seen, the mist closing in to 70 m at the generator on Low graphics, night falling, the darkening sky, Jamie and Officer Brooks climbing into a tour car stopped beside them, the dead deer in blood with gore on and without it off, three raptors in a flash once the fuel can is taken (the second T. rex sighting skipped by getting there first), the generator's instructions, back to the landing for the round-up, a flare thrown out of a car's window at the marked fence and the morning after. |
| In the browser, the chase (e2e) | Driving away from the generator after the last breaker brings the T. rex, with the objective and captions saying so, its footfalls heard and felt; reaching the landing ends it and starts the round-up. |
| In the browser, the dinosaurs (e2e) | Feed a brachiosaurus, hide in a hut, and be bitten with and without blood. |
| In the browser, Bald Hill (e2e) | Standing on Bald Hill, its dinosaurs are drawn, the T. rex among them, with an off-roader on the island you can get into, and Bald Hill is no fast-travel place. A hungry T. rex runs down a parasaurolophus nearby and feeds at it. |
| In the browser (e2e) | Fast travel to Mesozoic Mountain Landing shows Mesozoic Mountain (or Perimeter Road), a tour car you can get into, and no Angel Island Barracks in the menu. A car driven at a fence stops at it. |

## Footfalls

The legs of walking dinosaurs now follow the final hip height, including the torso's tilt during a charge and the raptor's crouch. A warning stamp releases one forefoot. The raptor loads its legs before the lunge and the compy switches between quick looks and a steady gaze. The pteranodon eases from flapping through glides and folds its wings into a dive. The mosasaur sweeps its front paddles before its rear pair.

The T. rex closes its jaw on the same local or replicated bite event that plays the crunch. The head recoils and settles over half a second. A feeding rex stays low even after five seconds, without inventing bites between events. The animation changes no damage or escape timing. See [motion checks](../tests/unit/dinosaur-actions.test.ts).

The [rex animation](62-models-and-motion.md#review-log) keeps the stride clock below. Its hips stay low through takeoff, the knees bend to keep the supporting sole on level ground, and the tail tip follows the base by an eighth of a stride. In the roar pose the neck dips before the jaws open and settles as they close. The heavier skull, splayed toes and moving jaw use the same ten joints.

A T. rex is heard before it's seen. Each time one of its feet comes down, as drawn, there's a stomp:

- **In time with its legs:** a step as each foot plants, two to a stride. Walking, its stride is about 4 m (a step every 2 m), so prowling slowly the steps come a second or more apart. Running (over 6.4 m/s) it lengthens its stride rather than quickening it, like a heavy animal and not a jogger: from about 68 steps a minute as it breaks into a run to about **88 a minute at full chase** (20 m/s, a 13.6 m step), against a jogger's 160. Each foot is down only as long as its leg can reach (about 4 m of ground), so a long running stride is mostly in the air: the body rises between footfalls and drops onto each one, heavily.
- **The stomp** is a recorded one (dragon-studio's colossal footsteps, from Pixabay), cut into two variants, driven hard and leveled loud so it carries on small speakers, each played a little higher or lower. A running step lands a little harder than a walking one.
- **Near or far:** far off it's mostly echo, low and booming, with no telling where it is; as it comes closer the echo gives way to the thud itself, sharper and louder, until close up it's nearly all thud. The echo is the hills' long one, whatever the surroundings. Heard out to 450 m, its echo to 700 m.

| Distance | Thud | Echo |
| --- | --- | --- |
| Under 25 m | Nearly all of it | A little |
| 25–120 m | Fading | Taking over, and deeper |
| Past 120 m | Faint | Most of it, muffled |

- **Felt:** within 70 m each step jolts the view, harder the nearer it is: about two thirds of a degree from 10 m away. Each jolt is a slow, heavy one that dies away before the next step, not a jitter; even close behind you the steps never build past 1.5° (and none with reduced motion).
- **The same for everyone:** each device hears the steps from the T. rex's walked distance and speed as its owner keeps them, so every player hears and feels them as its feet come down.

## Sounds of what they do

Besides the call each dinosaur gives as it changes what it's doing, the calls it makes while doing it are heard too: a T. rex roaring at a fence it can't get past (every 6 s) and as it rams your car, the mosasaur's roar as it grabs a swimmer, a raptor pack's snarls to each other, and a plant eater's bellow when it's hit again as it flees. A call that comes with a change of state isn't heard twice. In the shared town every player hears them, the same recordings.

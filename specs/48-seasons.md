# Seasons

**Status** — Approved, with the [decisions](#decisions) below. All five phases are built in a first pass, with what's left marked *(not yet)* where it's described. Built so far:
- the Season setting (shared by the host in multiplayer) and the winter day, with lights that follow its sunset
- winter weather, with falling snow and hail, and the town's snow
- the snow share and the snow drawn on the ground, roofs, trees and roads
- grip by condition and tires, deep snow's drag, and walking in snow
- no brush fires in winter, and Lytton Square's three redwoods (in both seasons)
- winter's sounds: hail, the wind and the snowy hush synthesized; 21 recordings (footsteps, skis, skates, ice, the plow, sleigh bells, Santa, presents, the crowd) loaded only in winter; handbells by the carolers
- the ice on Richardson Bay: solid, thin at its edge, breaking under heavy things, drawn by the bay's water shader
- skating, slipping on ice on foot, and racks of skates and snowshoes, with rows on the Activities tab
- snow tires and chains in the garage, and snow camo
- snowmobiles
- snow on the roads by its rule, drawn and felt alike, the snowplow clearing them, and traffic driving for the conditions
- skiing on the skis from the launches' racks, steered with A/D, a snowplow on S, climbing uphill, the gear drawn on you and snow spraying in turns
- snow thrown up by wheels, tracks, skis and the plow; snow banks beside plowed swaths; snow tires and chains drawn
- in the shared town: plowed streets, the snowmobiles, plow and sleigh, and skis, skates and snowshoes on others
- the festive trees with crowds and carolers, lights on Lytton Square's redwoods, holiday lights on houses and yard trees (each bulb glowing), wreaths and garlands downtown
- Santa's rescue (three groups of reindeer close by the sleigh, Hal driving the runners up), held at night start to finish, the sleigh, and a round that sprays presents over Mill Valley before Santa flies off

The game gets a second season: **winter**. Everything that exists today is **summer**, and summer stays exactly as it is. Winter covers Marin in snow, deep on Mt. Tamalpais and a dusting downtown. It freezes Richardson Bay from its mouth up to Mill Valley, and the creeks, makes the roads slippery, decorates Mill Valley and Tiburon, and brings snowmobiles, skis, skates, snowshoes, a snowplow and Santa.

It never really snows in Mill Valley. This is for fun: how snow looks and feels is tuned by eye and by play, not to real snowfall data. The systems underneath are real, though. Snow has a depth everywhere, tires pack it, plows clear it, and every feature reads from that one layer instead of faking its own.

A season is data that the game's systems read, not code scattered through them. Summer is today's values. Winter is a second set. A later autumn or spring should be a third set plus whatever genuinely new it brings.

## Phases

| Phase | What | Check-in shows |
| --- | --- | --- |
| 1 | The season setting, the winter day, winter weather, the snow layer and how it looks, grip by condition, walking in snow, the audit of existing systems, the sound list and loading sounds by season | Screenshots of the same viewpoints in summer and winter, ASCII snow map, summer screenshots unchanged, iPad memory and frame time |
| 2 | Ice on the bay and creeks, ice skating, snowshoes, snow camo, winter clothes, snow tires and chains, snowmobiles | Skating and snowmobiling on the bay, ASCII ice map, driving tests |
| 3 | Snow on the roads (packing, ice, plowing), the snowplow challenges, the skiing challenges | A plowed route staying plowed, every ski run played to a medal by a scripted skier |
| 4 | Festive towns: the trees, the crowds, carolers, holiday lights on houses, wreaths | Both towns at dusk |
| 5 | Santa: the rescue, the reindeer, the sleigh and the present drops | The whole quest, alone and in co-op |

Each phase ends with its unit tests, unchanged summer screenshots, iPad memory and frame time within budget, and its part of `48-seasons.spec.ts`. New activities go on the [Activities tab](46-activities-tab.md#keeping-it-current) in the same change.

## The season

- **A Season setting** with **Summer** and **Winter**, a toggle always in view beside Play ([menus](41-menus.md#next-to-play)) and saved with the [settings](09-settings.md). The default is Summer. It changes the world at once, with no reload: the snow, ice, lights and weather switch over in one frame, behind a brief fade.
- It's saved with the other settings. In multiplayer the host sets it, like Time of day and Weather. It travels in the town clock (`SkyState`, `LocalSky` and the `sky` message, `src/net/town-clock.ts`), and joiners see the host's.
- **What a season holds** (one record per season, `src/gameplay/seasons.ts`):
  - day length and sun path
  - the weather kinds and their odds
  - the snow line and amounts
  - which water freezes
  - light schedules relative to sunset
  - which activities, decorations and townspeople's clothes are in play
  - which sounds load

  Summer's record reproduces today's numbers exactly. Every system takes its numbers from the current season rather than from its own constants.

### The winter day

The clock has no date today: `sky.ts` hard-codes a summer day (sun up 6 am to 8 pm, 60° at noon). Each season now gives its own.

| | Summer (today) | Winter |
| --- | --- | --- |
| Sunrise | 6:00 | 7:20 |
| Sunset | 20:00 | 16:55 |
| Sun at noon | 60° | 29°, low in the south |
| Pinned **Sunset** time setting | 19:45 | 16:40 |

- The light schedules in `src/gameplay/night-lights.ts` (windows, porch lights, streetlights, early risers) become offsets from sunset and sunrise. With summer's 20:00 sunset they give today's hours exactly.
- The low winter sun makes long shadows all day. Shadows of buildings and hills cover more of the ground, which is where black ice forms (see [roads](#snow-on-the-roads)).

### Winter weather

Winter has its own kinds in place of summer's:

| Kind | Odds | Wind (m/s) | Falls | Haze |
| --- | --- | --- | --- | --- |
| Sunny | 0.45 | 2 | Nothing | 0 |
| Snowy | 0.35 | 4 | Snow | 0.6 |
| Stormy | 0.17 | 16 | Hail, with gusts | 0.8 |
| Thundersnow | 0.03 | 16 | Snow (0.8) and hail (0.5), with lightning and thunder ([thunderstorms](20-water.md#thunderstorms)) | 0.9 |

- The same kind of seeded schedule as today (it changes every 2–5 game hours and blends over 20 minutes), so every device agrees without sending it. Winter has its own schedule from its own seed, so summer's draws exactly as before. Unlike summer's, it may pick the same kind twice running, so the odds are each kind's share of the time.
- The Weather setting's choices follow the season: Changing, Sunny, Foggy, Snowy, Stormy and Thundersnow in winter. They are the same setting values as summer's Changing, Clear, Foggy, Windy, Stormy and Thunderstorm, relabeled, so saved settings and the `sky` message are unchanged.
- **Snow** falls as slow, drifting flakes, using the rain's particle system with its own shape, speed and sway. They drift with the wind and are thicker the heavier it falls.
- **Hail** falls as small white pellets that bounce off the ground, roofs and cars, and lie for a while as a thin white skin that makes roads slick ([slush](#grip)). Gusts push on cars and aircraft as the island story's storm does (`storm.ts` gusts).
- **Weather kinds gain a `falls` field** (`none | rain | snow | hail`) next to `wind`, `rain` and `haze`, and amounts `snow` and `hail` beside `rain`. Summer's table is unchanged and its kinds fall rain. The weather's own `falls` is whichever falls hardest at the moment.
- **The island story's storm** brings hail instead of rain in winter.
- **The horizon fades** into the sky in every season, more in winter's haze and falling snow ([specs/35-graphics.md](35-graphics.md#distance-haze)), so fogged land melts into the sky instead of meeting it in a hard horizontal line.

## The snow layer

### Where snow lies

Each spot has a **snow share** from 0 (never any) to 1 (the most there is). It is art-directed from four things, each tuned by eye:

- **Height.** 0.12 at 20 m, rising smoothly to 1 at 500 m. Downtown Mill Valley gets a dusting, the ridges are white and Tam's summit is deep.
- **The shore.** It fades to 0 over the last 40 m to the water, so the bay's edge is bare, wet ground.
- **Facing.** North-facing slopes get up to 30% more and south-facing up to 30% less. The terrain mesh already works out `north` and `steep` in `groundColor()`.
- **Slope and cover.**
  - Slopes steeper than 35° hold less snow, and those over 50° none (cliffs and rock stay dark).
  - Under tree canopy (`wood` cover) there's half as much, so a forest floor is patchy.
  - Wetland and sand hold none.
  - Water is handled by the [ice](#ice) instead.

The share is worked out from data the game already has (height, the terrain normal and cover), so nothing new ships in the map pack. One function gives it on the CPU and the same recipe in the shader, and a test checks that they agree.

### How deep it is

- **The town's snow** is one amount, in cm at share 1. It's deterministic from the weather schedule, so every device works out the same value from the game hours without anything being sent.
  - Winter starts with 45 cm.
  - It grows 8 cm per game hour while snowing, and 1 cm per hour in a hailstorm.
  - It shrinks 1.5 cm per daylight hour in sunny weather.
  - It stays between 25 cm (winter always looks wintry) and 90 cm.
  - It is worked out over the last 48 game hours of the schedule from a fixed start, so it needs no saved state.
- **Depth at a spot** = share × the town's snow. Summit depth runs 25–90 cm. Downtown gets 3–11 cm.
- **Local changes** (packing, ice, plowing and ruts) apply to roads only. See [snow on the roads](#snow-on-the-roads).

### How it looks

Snow is drawn by shaders. There is no new geometry.

- **A snow mask** goes in `lowPolyMaterial()`'s shader chunks (`src/engine/meshes.ts`), next to the cloud shadows' world-space mask:
  - **Coverage:** how upward-facing the surface is × the snow share × how deep the snow is.
  - **Color:** blends the surface toward a snow white with a faint blue in shadow.
  - **Thin snow** (under about 10 cm) breaks up into patches with a noise, so ground shows through instead of a flat tint. Downtown's 3–11 cm is a patchy dusting.
  - **The patches stay on what they lie on.** The ground, the roads and the far ground take the noise at their place in the world. Everything drawn with the shared material (`lowPolyMaterial()` and its clones: cars, people, animals, props, buildings) takes it in the model's own frame, so the snow on a car's roof rides along with the car instead of sliding over it as it drives, turns or climbs. Instanced trees, which never move, take it in the world, so two trees of the same shape don't wear the same patches.
  - **Thin snow is rough, deep snow smooth, as outdoors.** The thinner the snow, the more raggedly its patches end: a finer noise 17 cm across wanders their edges (fully on bare ground, none from 10 cm). On Medium, High and Ultra a dusting is grainy too, with grain 9 cm across (up to 9%) and clumps 60 cm across (up to 6%) in its white, fading out between 3 and 20 cm deep; deep snow has only soft drifts 7 m across (up to 2.5%), fading in from 10 to 40 cm. Like the [surface detail](35-graphics.md#surface-detail), each fades out with distance and keeps the snow's white on average. (`snowLook` in `src/gameplay/surface-detail.ts`.)
- **The terrain** carries its snow share per vertex in the vertex color's alpha, built with the mesh, not shipped. The terrain is always depth layer 0, so its own material (`terrainMaterial()`) skips the depth-layer pull that reads the alpha elsewhere.
- **The shore** fade is looked for only on ground lower than 15 m, by rings of 5 m out to 50 m. Higher ground that close to the water is steep and holds little: at most a trace on the made-up north coast's steep shores and the cliff tops its roads run along.
- **Other surfaces work it out in the shader** from height and the normal:
  - **Roofs:** pitched roofs under 45° and flat roofs hold snow.
  - **Trees:** crowns are white on their upper faces.
  - **Vehicles:** a white layer on their roofs and hoods only while it snows and for a while after (see [Snow on vehicles](#snow-on-vehicles)), and never on their glass.
- **Roads** show their condition: fresh snow, packed (dull grey-white with ruts), slush (wet grey), ice (dark and glossy with a cold sheen) or plowed (wet, dark asphalt with snow banked along the edges).
- **Covered.** The far view (`farMaterial`, the far ground's `diffusePS`) and `glowMaterial` replace or skip the shared shader code. The far ground gets the terrain's snow blend under its painted roads, so far hills look snowy. The far buildings and trees are clones of the shared material and carry its blend. Lamps (`glowMaterial`) get no snow.
- **Overlays get no snow.** The pools of light under headlights and lamps (`poolMaterial`), the soft ground shadows (`groundShadowMaterial`) and skid marks and ski grooves (`darkenMaterial`) are clones of the shared material that add onto or darken what's under them. They're unlit, but the ambient light still reaches their albedo, so with the snow blend a car's headlight pool painted its own snow patches over the road as it moved. They take their plain black albedo instead.
- **Summer draws exactly as before:** with no town snow the blend returns the surface's color untouched.
- **Ice must be seen before it's felt.** Icy road is darker and glossier than wet road. Under headlights and streetlights it glints, and at the edge of an icy patch there's a visible line of frost. Your HUD's surface label says "Icy pavement".
- **Footprints and tire tracks** show behind you in snow deeper than 5 cm, as short-lived dark marks. They're cosmetic and local only.
- **Snow thrown up** (`snowDebris` and `skiSpray` in `src/gameplay/graphics.ts`, drawn by `SurfaceEffects`): wheels driving faster than 4 m/s through snow deeper than 2 cm throw a fan of white powder and clumps behind them, most in powder, less on packed snow and slush, none off ice. A snowmobile's track throws a rooster tail (2.2× as much, higher). The snowplow's blade throws the snow it clears off to its right in an arc. Skis spray as they scrub (above).

### Snow on vehicles

Snow on cars, trucks, boats and aircraft (`vehicleMaterial()`, `carSnowRules` in `src/gameplay/snow.ts`) comes and goes with the snowfall instead of lying all winter like the snow on the ground:

- **It settles while it snows.** Once it has been snowing for 30 s it starts to settle on them, covering them over the next 20 s. A flurry shorter than 30 s leaves nothing. A plow run's storm counts as snowing.
- **It stays until the sun or a sunny sky melts it.** Once the snow stops, it stays on them through the night. After sunrise, or under a sunny sky, it melts away over 90 s, thinning into patches as it goes. In summer there's none.
- **Never on the glass.** Windshields, windows and canopies stay clear. The dark panel under a car’s windows shares that flag so snow stays out of the [cabin](58-seat-view.md#interiors). A car's panes are known by vertex (the same ones that break, [specs/14-car-damage.md](14-car-damage.md#broken-glass)); on other vehicles, faces painted in the glass's colors. Each such vertex gets 128 added to its depth layer, which the shared vertex shader reads as "no snow" and takes off again before pulling it by its layer (`src/world/models/glass.ts`). Depth layers in use stay under 64, which marks [shiny paint](50-vehicle-silhouettes.md#paint-and-glass) the same way.
- It's the same amount on every vehicle, local to each device, and only how it looks: grip and handling don't change.

### Graphics levels

Snow is drawn at every level. Low skips the frost line and the thin-snow noise. The thin-snow patches and the tire tracks on packed roads read their noise from the [surface detail's noise texture](35-graphics.md#surface-detail), one lookup a layer, rather than working it out for every pixel. Snow and ice never cost more than 1 ms per frame on the reference iPad over summer at the same place.

## Grip

Grip today is a table by surface (pavement, dirt, grass, sand, mud, water: `src/physics/world.ts`), blended toward a wet table by one wetness amount. Winter adds **condition** as a second axis and **tires** as a third. These replace today's separate multipliers in one place.

- **Conditions:** dry, wet, slush, packed snow, ice, powder. Summer uses only dry and wet, blended by wetness exactly as now.
- **Where conditions come from:**
  - On roads, from their [state](#snow-on-the-roads).
  - Off roads, from the snow depth: under 2 cm it's the ground's own (wet in winter), 2–15 cm is packed, and deeper is powder.
- **Grip on pavement**, as a share of dry grip and tuned for fun:

  | Condition | Standard tires | Snow tires | Chains |
  | --- | --- | --- | --- |
  | Dry | 1 | 0.95 | 0.8 |
  | Wet | today's wet values | 1.0 × wet | 0.8 × wet |
  | Slush | 0.5 | 0.65 | 0.55 |
  | Packed snow | 0.3 | 0.45 | 0.52 |
  | Ice | 0.12 | 0.2 | 0.35 |
  | Powder | 0.35 | 0.5 | 0.55 |

  Other ground (dirt, grass and so on) under snow uses the condition's value, so snow evens out what's beneath it. Chains' slush and packed values sit below their wet grip (0.8 × 0.7 = 0.56), so grip falls from dry to ice on every set of tires.
- **Until the roads' own state is built** ([phase 3](#snow-on-the-roads)): roads with a snow share of 0.15 or more are packed snow (5 cm at most), and lower ones are wet, or slush while it snows or hails. Bare ground in winter is damp (wetness at least 0.6).
- **Snow and slush count as loose ground** for all-wheel drive's and knobby tires' bonus. Ice doesn't.
- **On snow and ice a tire lets go gently** past its peak, as on dry ground, rather than suddenly as on wet pavement, so a slide comes back.
- **Rolling drag:**
  - Powder adds drag rising with depth: 0.2 of the weight per m past 15 cm.
  - Snow deeper than a vehicle's ground clearance drags on its belly as well (1.8 × the square of the snow above it, in m, as a share of its weight, building up to 3 m/s), so a low sports car bogs down where a pickup or Humvee pushes through.
  - All-wheel drive keeps its 1.15 loose-ground bonus in snow.
- **Chains** cap a car at 50 km/h (above that they slap and the car shakes). They rattle.
- **Ice is recoverable.** Off the throttle and gently countersteered, a car sliding on ice at up to 60 km/h always comes back straight within 3 s, as long as it doesn't hit anything. Ice is meant to be fun, not a trap.
- **Planes, gliders and helicopters** on the ground use the same table. A plane on skids or floats is unaffected by snow.
- **Boats** are unaffected by snow, but [ice](#ice) is solid to them.

## Walking and running in snow

- **On foot, by depth.**
  - Snow slows you: deeper than 10 cm, walking and running speed fall to 80% at 30 cm and 55% at 60 cm.
  - **Snowshoes** keep you at 95% at any depth, but you're 85% on bare ground or pavement.
- **Footsteps** sound by condition: a soft squeak in powder, a crunch on packed snow, a scuff on ice ([sound list](#sound)).
- **On ice** without skates you slide: you speed up and slow down at 30% of the usual rate, and turning hard while running knocks you over (a tumble, like the [ragdolls](34-ragdolls.md)). You get straight back up.
- **Heroes** are affected like anyone. Flying, web swinging and the jet pack are unaffected.

## Ice

### Where it freezes

- **Richardson Bay, inside a half-circle.** The ice's edge is a half-circle across the bay's mouth from Sausalito to Belvedere Island: its diameter runs from the Sausalito shore (about 4216, 5177) to Belvedere Island's (about 6236, 5954), so its middle is at about (5226, 5566) and its radius 1,080 m.
  - Inside the half-circle, toward the Golden Gate, the water stays open. Sausalito's downtown waterfront, Dunphy Park, the Sausalito Yacht Club and Schoonmaker Point stay on open water.
  - All of Richardson Bay's outline (`src/gameplay/water.ts`) farther than that from the middle freezes: everything from about Sausalito's north end and Belvedere's west shore up to Mill Valley, Strawberry and Tiburon's Blackie's Pasture.
  - Raccoon Strait, the Tiburon waterfront and the rest of the bay stay open.
- **The channel.** An 80 m-wide channel stays open from the open water up the bay to the seaplane base (3041, 3068). A straight line would cross Sausalito's land, so it follows the water through (3650, 3300) and (4800, 3650) to (5226, 4500), inside the half-circle. Its middle leg runs 1.2 km straight, for a floatplane's takeoff run, which needs 500 m. Clipper Yacht Harbor and Richardson Bay Marina have 50 m-wide leads into it (Clipper's round the east end of its breakwater, through (4385, 3945), (4445, 3905) and (4445, 3830)), and ice is kept clear within 60 m of every dock and the seaplane dock, so every boat can still leave its dock. The edges along the channel and leads are thin ice like the half-circle's.
- **How it's worked out:** once, the first time winter comes, on a 10 m grid over the bay (`IceField`, `src/gameplay/ice.ts`): whether each cell is ice, and how far it is from open water (two chamfer passes). The physics reads the grid, and the bay's water shader reads it as a texture. The middle of the half-circle is on Sausalito's land; only its water matters.
- **Creeks** freeze where their snow share is over 0.1 (everything but the lowest reaches, about 16 m up): the creek shader draws frosty blue-grey ice there in winter. A frozen creek is ice underfoot and under wheels across its ribbon's 1.6 m (`CreekIce`, `src/gameplay/creek-ice.ts`, judged by the same height share as the shader): you slip on it on foot, skate on it in skates, and tires find ice's grip. Roads over a creek keep the road's own state. Redwood Creek keeps running through Muir Woods' sheltered canyon, inside a circle round the coho's redds, for [the salmon count](55-muir-woods.md#salmon-count-winter-only). *(Ponds don't freeze yet.)*
- **The rest of the bay and the Pacific** stay open.

### How ice behaves

- **Solid** to walkers, skaters, cars, snowmobiles and horses. Horses won't step onto it, as they won't wade too deep. It's solid to boats too: they bump off its edge like a shore.
- **Thin at the edge.** Ice is thick enough for anything more than 60 m in from its edge. Within that last 60 m (thin ice):
  - it creaks under anything heavier than 400 kg
  - it cracks, with a visible crack and a loud snap, and drops a car or anything over 1,500 kg through into the water after 2 s on it
  - walkers, skaters and snowmobiles are safe until the last 20 m.
  
  A vehicle that goes through sinks as any vehicle does in water today, and you can drown in it.
- **A ceiling.** Under the ice you can't surface. You must swim back to open water or a hole you made. The HUD shows your breath as it does when diving.
- **Waves and wakes** are off under ice: the Gerstner grid and wake rings fade out over the last 20 m to the edge.
- **How it looks:** pale, slightly blue, glossy where it's bare, with snow drifts on it and darker grey near the thin edge, and a frosty line where it meets open water. A cracked hole stays open for 10 game minutes, then refreezes. The bay's water shader draws it, so it needs no mesh of its own. Waves fade out under it.
- **What's under it stays under it:** the reefs, kelp and the sunken sailboat lie on the bay floor below the ice, as in summer, even where the town is drawn after the bay froze; nothing on the floor stands on the ice or sticks up through it.
- **So does what swims there.** Fish, sharks, rays, seals and crabs keep to the floor below the ice too, never to its top. Under the ice nothing's middle comes within 0.7 m of the water, so no fin or back shows through: seals come up for air only that far, and a knocked-out one floats up to just under the ice.
- **Its edge is a shore:** anything in the water at it (a boat's hull, a swimmer) is pushed back as by a bank. What's on top stands on it; what's below it (a diver) passes under.
- **Boats caught in it are frozen in.** A hull with no open water within its reach (the sailboats [at anchor](40-watercraft.md#where-they-are) out in the bay, or a boat afloat there as winter comes) is held fast where it floats: it doesn't drift, turn, motor or sail, and the ice doesn't push it anywhere. Only a hull at the very edge, with open water within its reach, is pushed back out to it. *(Before, the push-out took a hull deep in the ice its whole distance to open water every step, toward the shore as often as not, and threw the anchored sailboats into the hills and the sky.)*
- **Sounds** (synthesized until `iceCrack` and `iceCreak` are recorded): a sharp snap with a boom under it and smaller cracks running off; a low groan with a whine over it, at most every 2.5 s.

## Ice skating

- **Skate racks** stand on the shore at **Bayfront Park** in Mill Valley (about 2019, 1321) and **Blackie's Pasture** in Tiburon (about 5066, 1126), each by frozen ice: on the dry ground nearest the water from the place, 8 m back from it (Blackie's point is 150 m inland). **E** at a rack puts them on, **E** there again puts them back, and walking 400 m from the rack returns them. The racks (`src/gameplay/winter-gear.ts`) stand only in winter, and in summer any gear you wear goes home.
- **On ice** you skate:
  - **W** pushes off in strides up to 8.8 m/s, and you glide almost without slowing (0.06 m/s² of loss).
  - **A**/**D** carve, and the blades bring your way round to where you face.
  - **S** is a hockey stop (5 m/s²).
  - **Space** jumps as on foot.
- **Off ice** you walk on your skates slowly (50%).
- No challenge. It's for fun. Each skate and snowshoe rack has a row under [Outdoors](69-outdoors-and-seasons.md) with a **Go in Winter** action outside winter.

## Clothes

- **Snow camo** joins the character creator's camo choices (`camos` in `src/gameplay/character.ts`): white with grey and pale blue blotches.
- **Winter wear** for the character: the creator already has a jacket top and a beanie, so winter adds none of its own.
- **Townspeople** wear coats in winter, half of them beanies (no scarves yet). Their look is picked as now, with a winter layer over it: the same people in coats and long trousers. Their voices stay their summer look's. Officers keep their uniform. Cyclists dress for the season like everyone walking, and changing the season never leaves anyone in the other season's clothes.
- **Snowshoes** come from racks at **Pantoll** (about −4973, 310) and **Mountain Home** (about −2524, −395). They're worn like skates. They're also a choice of footwear in the character creator (**Boots**: Shoes, Army boots, Snowshoes), worn in any season and working just like the racks' in snow.

## Cars in winter

### Snow tires and chains

- **Tires** is a new choice in the [garage](21-garage.md): **Standard**, **Snow tires** and **Chains**. It applies to cars, trucks and SUVs. Bikes, military vehicles and repairs-only vehicles keep standard tires.
- It's saved with your car (`CarChoice` in `src/gameplay/your-car.ts`). In summer the choice is kept but has no effect, except that chains still cap the speed.
- In the garage it's a Tires row (Standard, Snow tires, "Chains (50 km/h top)"), shown only for cars that take them (`takesTires` in `src/gameplay/your-car.ts`).
- Above 50 km/h on chains the engine stops pushing, so the car settles at the cap.
- Snow tires have a chunkier tread: dark blocks round it. Chains show as steel cross links over the tread, joined by a chain down each side (`tireDressModel` in `src/world/models/winter.ts`), on any car, yours or not, fitted with them.

### Snowmobiles

- **A two-seat snowmobile.** It's a car-kind vehicle with tracks (like the tank's, without pivot steering) and steering skis in front. The rider sits astride, as on a dirt bike.
- **Numbers:**
  - 280 kg and 90 hp.
  - Top speed 30 m/s (67 mph) on snow or ice.
  - On bare ground or pavement it scrapes along at no more than 6 m/s, grinding. *(Sparks not drawn yet.)*
  - It floats on powder (no belly drag or powder drag at any depth). It runs on snow tires' grip, and its track drives its whole length with 1.6 times a car tire's bite, so it reaches 25 m/s over 60 cm of powder.
  - A safety flag on a whip stands off the back, 1.75 m up. The passenger sits behind the rider.
- **Sound:** the dirt bike's recorded single over the modeled one, kicked into life and winding down with it ([sound](#sound)).
- **Where:**
  - two at **East Peak**'s parking lot
  - two at **Pantoll**
  - one at **Bayfront Park**, for the ice
  
  They're parked beside the road at each place (Bayfront Park has none near, so on the open ground), appear only in winter, and go when summer comes unless you're on one. In the shared town every device parks the same ones, so the server's claims move them like any town vehicle; the plow and Santa's sleigh too.

## Snow on the roads

Roads have a **state** on top of the snow under them:

- **Fresh snow** builds on a road at the depth around it while it snows.
- **Packed.** Traffic packs it. Busy roads (by their class) pack within an hour of snowfall stopping, and quiet streets stay fresh longer. Your own car packs the cells it drives over.
- **Black ice.**
  - Packed snow and slush turn to ice from 21:00 to 9:00 wherever the road is shaded by the low sun (north-facing, or under trees; beside tall buildings isn't worked out). By day snow in the shade stays slush.
  - Bridge decks always freeze at night. *(Felt, not yet drawn: the shader can't tell a deck.)*
- **Plowed.** A plowed road is wet pavement with snow banked on both sides. It stays clear until it snows again, then refills from that time. As built the banks are drawn, not modeled: the road cells beside a plowed swath are bright, freshly piled white (the road shader looks one cell each way in the plowed texture), and the blade throws snow off to its right as it goes.
- **Slush.** Low roads with a snow share under 0.15 turn to slush by day and drain to wet pavement after 2 hours without snow.

Road state lives in 5 m road cells (`src/gameplay/snow-roads.ts`). The rule is worked out wherever it's needed, from the cell (its snow share, shade, deck, road class) and the weather (the town's snow, how hard it falls, hours since it last did, the hour), by the physics on the CPU and by the road shader on the GPU alike. Only cells that differ from the rule are stored: plowed cells, with when they were plowed. A plowed cell is wet pavement until snow falls again, then fills with what's fallen since (`Weather.snowfall`). The shader reads the plowed cells from a 512 × 512-cell texture (2.56 km) around the camera, redrawn when they change or each game minute. Cells your own car packs aren't kept: the rule packs every road soon after snow stops anyway.

In multiplayer the server should own that list: plowing sends the cells it clears, the server applies and relays them, and a joiner gets the whole list (`PlowedRoads.take`). It's a new message, because `SharedState` sends everything on every change and suits a handful of values, not thousands of cells. As built it shares the blade's strokes rather than cells: the plowing device sends a stroke for every 4 m of blade travel (from, to, and the game hour), batched once a second (`plow`, at most 40 strokes); the server keeps strokes within 60 m of where it has the plower (20,000 at most), passes them on to everyone else (`plowed`), and sends them all to a joiner, and again to a player reconnecting, whose device starts its list over rather than adding them a second time; each device clears the cells from the strokes with the same rule. It isn't saved: a reload starts with the rule.

### Traffic and townspeople

- **Traffic drives for the conditions** on fresh or packed snow, slush and ice, looking at the road under each car every half second:
  - speeds down to 70%
  - following gaps up to 160%
  - braking and junction approaches limited by the condition's grip (`trafficBraking` in `src/gameplay/traffic.ts`): a dry tire stops a traffic car at up to 11 m/s² (its stamped braking), times the condition's share of it on standard tires. Drivers plan to use 60% of that slowing for a junction, a stop or the end of the road (3 m/s² on a dry road as before, 2 on packed snow, 0.8 on ice), never brake harder than all of it (8 m/s², or 11 stamping, on a dry road as before), and take a turn no faster than the grip holds them round it (8 m round a sharp corner, 14 m round a gentle one): 5 and 7 m/s on a dry road as before, about 3.2 and 4.3 on ice.
- **Traffic skids.** A traffic car crossing an ice patch above 10 m/s may wobble through a short scripted slide, then recover. It rarely bumps something. *(Not yet.)*
- **Pedestrians** on icy sidewalks sometimes slip and fall (a small ragdoll knock, `Traffic.knock` with no vehicle) and get up again: at most one in view per minute. *(Not yet.)*

## Skiing

- **Skis** come from a rack at each hang-gliding launch:
  - Gardner Lookout's east and west launches
  - Mayor's Lookout
  
  Snowshoe racks stand at Pantoll and Mountain Home. Skis are worn like the jet pack: **E** at the rack, **G** to set them down, and 3 km from their rack sends them back, past the foot of the longest run (snowshoes and skates go back at 400 m). *(They went back at 400 m too, which took them off you halfway down the West Run.)*
  - **G** takes off whatever you wear (skis, skates or snowshoes) once you've landed, and sets it down where you stand, drawn lying on the ground (`gearDown`); at its own rack it hangs it back up. **E** beside it puts it back on. Taking a pair off a rack instead, or walking 400 m from it, sends the set-down pair home, as does summer. On foot in gear the key hints show its keys and G, the touch ⋯ menu has "Take off the skis", and the menu's Controls tab has Skis and skates. *(G was in the spec but not built: there was no way to take skis off away from their rack.)*
- **On skis** (`ski` in `src/gameplay/winter-gear.ts`):
  - Gravity carries you down the slope, along the way the skis point. You glide on snow deeper than 5 cm (or ice) with little friction (0.04 of your weight, plus air drag).
  - **A**/**D** steer the skis (100°/s); the mouse turns them too, as it turns you on foot. The edges hold: speed across the skis is taken out quickly (5/s), 40% of it carried round into the new way and the rest scrubbed into the snow. So every turn costs speed, the harder the more, a held turn drags a little more (0.2 × speed), and turning the skis across your way is a hockey stop. Across the slope the edges hold you and you hardly move.
  - **S** is the snowplow ("pizza"): tips together, tails apart, braking 3 m/s² plus 0.35 × speed, so it stops you on a moderate slope and holds you to about 4–5 m/s on a 30° one.
  - **W** poles you along the flat, up to 4 m/s. Pointing uphill, **W** climbs at a walk: you scoot up a gentle slope (under 10°, 2.2 m/s), herringbone up a steeper one (a reverse snowplow, tips out, 1.3 m/s, up to 25°), and sidestep beyond (0.5 m/s). Pointing uphill you never slide back: slowed to a stop, the skis hold you there.
  - **Space** jumps as on foot, from the slope you're on (down it, you're already dropping with it), and you carry your speed through the air; off a lip you leave going the way the slope went. Landing, only your speed into the slope counts, and the snow and your knees take 4 m/s more of it than on foot (13 m/s for a person); the rest carries on down the slope. *(A hard landing counted all your speed down, so a jump off a trail across a steep run killed you.)*
  - On bare ground the skis scrape and stop you quickly (6 m/s²).
  - **The body** poses on the skis rather than striding: knees bent and leaning forward with a pole in each hand, rolling into turns, the wedge in a snowplow, a diagonal stride with pole plants scooting uphill, tips out stepping up a herringbone, both poles together on the flat. The skis lie along the slope and turn with each leg. Skates and snowshoes show on your feet too, and skating has its own low stride and a braced hockey stop.
  - **Snow sprays** off the skis as they scrub, thrown out to the outside of the turn, more the harder the turn or the snowplow; skates throw shaved ice when they stop.
  - The HUD says what you're doing: skiing, schussing, carving, snowplow, scooting uphill, herringbone climb, sidestepping up.
  - Trees, rocks and walls are solid: you slide along what you meet, keeping only your speed along it. Stopped by one from over 8 m/s (on skis or skates) you tumble.
- **The runs** are traced down from each launch (`traceRun` in `src/gameplay/skiing.ts`): steepest descent over the terrain, held to slopes of 8–35°, threading 1.5 m clear of trunks and bushes (Tam's woods are dense) and 1.5 m of buildings, crossing roads, and ending where nothing is left within 80° of straight down or the snow thins (under 3 cm at the town's starting 45 cm). As built they're about 1.1 km (West Run) and 100 m (Mayor's Drop, from a low lookout). *(Spec was 12–35° and 6 m clear; the map's woods and slopes don't allow it.)*
  - **The Cascade Run** is led instead (`via` in `skiRunDefs`): from Gardner's east launch it follows Cascade Creek down to Cascade Park, about 2.6 km and 700 m down. Each step heads for the creek 40 m on while dropping, never steeper than 35° nor rising more than 1.2 m (a hump in the creek bed, carried over on your speed), clear of buildings; it goes through the trees, which its glade clears, and over the town's thin snow at the bottom, which its packed snow covers. Lower down it runs in the creek's ravine. It was the East Face, which stopped after 200 m where the fall line met another creek; a best on that doesn't count for this.
  - **Packed snow.** Each run holds at least 0.35 of the snow (16 cm at the town's starting 45) within 5 m of its line (`packSnow` in `src/gameplay/snow.ts`, the terrain's `snowFloor`), so it's skiable and drawn white down to its foot through the town's dusting. The terrain is redrawn where it's packed.
  - **Glades.** In winter the woods are thinned down each run so you can see ahead (`Forest.setGlades` in `src/world/trees.ts`, `gladeRules`): once the runs are traced, no bush stands within 16 m of a run's line, no tree whose crown reaches within 5 m of it, and of the trees left out to 16 m about half stand (chosen by hashing where each stands, so every device and the LAN server cut the same ones). From anywhere on a run, the run 40 m on is in sight past every trunk, bush and crown. The cut trees are gone from the physics and the far view too, and grow back in summer. *(Before, Tam's woods hid the way ahead from most of the West Run.)*
  - Gates are pairs of flags.
  - A run's line is drawn in the snow as a slightly packed groove you can follow. *As built (`grooveMesh` in `src/world/models/winter.ts`):* a 1.6 m strip draped 5 cm over the ground down the whole run, shading the snow faintly blue-grey and darker at its walls, with two ski tracks down it; it darkens what's under it, so the snow shows through.
- **Birch**, a ski patroller in a red jacket, stands at Gardner Lookout in winter. E puts you at the top of the first run you haven't won gold on, skis on, and times you: gates in order (60 m apart, closer on a short run), the finish within 20 m of the run's end, scored to 100 (70 for gates, 30 for time against par at 11 m/s), with medals at 50, 70 and 90. Bests are saved, and Birch has a skiing row under Outdoors. *(No blue ? or choice of run yet.)* The three challenges:

| Challenge | From | Scoring |
| --- | --- | --- |
| Cascade Run | Gardner's east launch, down Cascade Creek to Cascade Park | Gates in order, time against par |
| West Run | Gardner's west launch, toward Stinson Beach | The longest run: gates and time |
| Mayor's Drop | Mayor's Lookout, down toward downtown | A short, steep slalom: gates and clean finish |

A missed gate is lost points, not the end. A fall keeps the gates so far.

## The snowplow

- **The plow truck:** a public works dump truck in safety orange with an angled blade in front, a sander behind and an amber light bar. It's a car-kind vehicle as heavy and steady as the fire engine, on snow tires. Driven faster than 1 m/s, its blade clears the road cells in a 3.4 m swath under it. *(The snow thrown to the right and the banks aren't drawn yet.)* It parks on the nearest street to the Westamerica Bank in winter (not a service lane), at least 25 m from the street's ends and facing the longer way along it.
- **Hal**, the public works driver, stands with a blue **?** in winter beside the plow truck, on the nearest open ground off its right side, wherever it parks (within 12 m of it). Its home is the service lane beside the Westamerica Bank building downtown, about (207, 75), but it parks on the street nearest there, a block north; Hal used to stay by the bank, 52 m from it across the buildings. The parking lot by Dell Lane was the other candidate, but no road reaches it on the map: the nearest is 53 m away. Hal gives three challenges:

| Challenge | Route | Scoring |
| --- | --- | --- |
| Morning Run | Downtown's streets around Lytton Square before the shops open | Share of the route cleared, time, nothing hit |
| School Hill | A steep residential route up the hill, icy at the start | Share cleared, no slides into parked cars |
| Panoramic | Up the Panoramic Highway toward Pantoll, deep snow | Share cleared, time |

- *As built (`src/gameplay/plow-runs.ts`):* E at Hal starts the first route without gold. A route is the paved streets nearest its middle, up to its length (downtown round Lytton Square, 1.6 km; the hill above downtown, 1.4 km; the Panoramic toward Pantoll, 2.2 km), sampled every 5 m. Done at 95% cleared, scored to 100 (75 for the share cleared, 25 for time against par), with medals; bests are saved, and Hal has a row on the Activities tab. *(Nothing-hit and no-slides scoring aren't built yet.)*
- **A plow run is always in a snowstorm** (`plowStormRules` in `src/gameplay/plow-runs.ts`), whatever the weather was, so there's snow on the streets to clear. It's this player's own, like the island story's storm: the shared schedule, the town's snow and other players' weather don't change.
  - Starting a run brings it in over 8 s (`Weather.plowStorm`, 0–1): snow falling as hard as it can, no hail, the wind up to 8 m/s and the haze to 0.75. It eases out over 20 s once the run ends, or at once in summer.
  - Every road not plowed during the run lies under 12 cm of fresh powder (`RoadWeather.deep`), even downtown's low streets that are only ever slush, and the ground and roofs everywhere hold at least 12 cm (`snowUnder`'s floor, the shaders' `uSnow.z`), so the town is white. Both scale with the storm.
  - Streets plowed before the run are snowed over: starting one forgets the plowed cells from before it on this device. Cells plowed during the run stay clear while its storm lasts (they don't refill from the schedule's snow), so you see the road open up behind the blade; when it's over they count as plowed at that moment and refill from then. *(Before, a run downtown cleared slush 1–3 cm deep, and plowed streets refilled within 30 s whenever the schedule was snowing.)*
- **The route is one drive** (`plowRoute`'s `path`): from where the plow is when the run starts, starting ahead of it the way it faces (an end behind it counts as 150 m farther), it takes the route's streets one after another, going straight on where it can, and crosses to the next street left by the shortest road when one runs out (dead ends are driven back out). Every street is driven once; a street it can't reach (a one-way into nowhere) is left off the route. Par is that drive at 6 m/s, plus 30 s.
- **Following it** (`PlowTry.guide`): a cursor follows you along the drive, moving up to wherever you are within the next 60 m of it (or anywhere in the next stretch between streets, if you take your own way across), and past what's already plowed. Off the plow, the objective says to take it. In the plow, near the cursor (within 40 m):
  - orange arrows hover 0.35 m over the road for the next 160 m of the drive, every 15 m, all pointing the way you'll drive, round the corners with it, following the road's slope. They're 70% opaque, unlit, and drawn with a material of their own that snow never covers (`arrowMaterial` in `src/engine/plow-arrows.ts`). *(They lay 3.5 cm over the road in a copy of the shared material, which carries its snow: in the run's storm the snow covered them.)*
  - the directions sign calls the drive's own turns (“Turn left onto Throckmorton Ave · 40 m”), and the next 500 m of it is the route line on the minimap and the big map (the HUD follows the objective's `way` instead of routing to its target);
  - the rest of the route is traced on both maps in orange.
  Farther from the cursor, the objective says to drive to the route and points to the cursor, and the HUD routes you there as to any place. Once the cursor reaches the end with streets still to clear, the objective points to the nearest of them. *(Before, the objective pointed at whichever unplowed spot was nearest as the crow flies, so it jumped from street to street and the directions re-routed every few meters, and arrows lay on every street of the route pointing whichever way the map had drawn it, so neighbouring streets pointed opposite ways.)*
- **The route** shows on the minimap and as arrows on the road.
- **A cleared route stays cleared** afterwards for everyone, refilling only as it snows. Traffic visibly drives faster on it.
- **Out of the challenges**, anyone can drive the plow and clear roads.

## Festive towns

### The trees

- **Mill Valley's tree:** a 12 m fir in the Depot plaza, at about (13, 64): 37.90592° N, 122.54786° W. It's in the plaza's park area, 19 m from Miller Avenue, 33 m from the fountain, with no building within 12 m. It has strings of colored lights spiraling up it and a star on top.
- **Tiburon's tree:** a 10 m fir on Shoreline Park's green by the harbor, at about (8150, 3715): 37.87312° N, 122.45522° W. Its two benches are 9 m to the south, and a footpath is 9 m away.
- **Lytton Square's redwoods:** strings of warm white lights wound up their trunks and through their lower crowns, up to about 12 m.
- The firs and their lights stand in winter only (`src/engine/festive-actors.ts`); the lights shine from the half hour before sunset until midnight. *(The firs aren't solid yet: you can walk through them.)*

### Lytton Square's redwoods

These are a fix to the map, in both seasons. The real square has a few very tall coast redwoods in the narrow planted divider of Throckmorton Avenue. The map has two trees there from the scan, at about (−5, 7) and (−11.5, 12), but it classifies them as eucalyptus and makes them only 27 and 22 m tall.

- **They become redwoods**, 38 and 34 m tall.
- **A third redwood**, 30 m tall, joins them at about (−15.5, 15.5), further along the strip. The strip is about 6 m wide, with Throckmorton Avenue on both sides.
- The changes are made when the map loads, from a short list of landmark trees in code (`landmarkTrees` in `src/world/map.ts`), so the map doesn't need rebuilding. Each replaces any scanned tree within 3 m of it, taking the first one's place in the list so every other tree keeps its index; one with nothing to replace is added at the end.
- Their trunks follow the usual rule for trees beside roads: drawn narrower until they're 0.3 m clear of the road.
- In summer they're plain redwoods. In winter they carry the lights above and snow on their upper boughs.
- Either tree may move up to 8 m to clear benches, paths or furniture by 4 m.
- The lights come on at sunset and go off at midnight. They're bright enough to read from the hills on High.

### People around them

*As built:* the crowd is ordinary townspeople visiting spots round each tree the way they visit park benches (`festiveSpots` in `src/gameplay/festive.ts`, `crowdVisit` in `src/gameplay/traffic.ts`): twelve spots per tree in loose rings 5–11 m out on open ground, each holding a pair standing side by side facing the tree; at Mill Valley's, two of them are the carolers'. While the crowd is out, people passing within 60 m walk over (90%) and stand 1½–3½ minutes, half of those picking somewhere new head for a tree within 500 m, and when it ends they drift home. They're joined to the benches, so the shared town shares them like a bench visit. A third of the crowd chat (talking gestures); the carolers "sing" with the same gesture, with synthesized handbells playing "Jingle Bells" by them, and the crowd's murmur plays round the trees. When the trees light up, a cheer goes up. About two in five of the rest hold a paper cup of cocoa at the chest (`crowdCup`, the same people on every device), lifting it to the mouth for 1.4 s in every 7. The carolers hold songbooks open in both hands and sway in time, once a second (the `sip` and `sing` gestures in `src/gameplay/animation.ts`); between the recorded carols they sing the handbells' tune themselves ([sound](#sound)). Anyone knocked down drops what they held.

- **A crowd:** from sunset until 2½ hours after (about 16:55 to 19:30), 20 to 30 townspeople gather around each tree. They stand in loose groups, some holding cups, chatting with the park's [banter](45-mesozoic-mountain.md), and drift home after.
- **Carolers:** a group of four stands near Mill Valley's tree, singing while the crowd is there.
- They're ordinary townspeople: hittable as cartoon knockouts like anyone, and they scatter if there's trouble.

### Lights on houses

- **Who has them:** about a quarter of houses, picked deterministically per house. Picks are denser on downtown and Tiburon streets and sparser up the hills.
- **The look:** strings along the roof eaves and the porch, either all warm white or all multicolored per house. A few houses also light the bushes or tree in their yard.
- **How they switch:** they're a new lit kind beside the porch lights, switched by draw range like windows (`LitWindows`, `SwitchedLights`), so switching costs nothing. They come on over the half hour before sunset and go off over 23:00 to 1:00 (`holidayShare`). In summer none are lit, and unlit ones aren't drawn.
- Which houses (`src/world/holiday-lights.ts`): 32% of houses below 40 m, falling to 12% above 200 m, about a quarter in all. The bulbs (14 cm) hang along the eaves with a little sag, 0.55 m apart.
- **Yard trees:** about a third of lit houses (35%) also wind a string round the nearest tree or bush within 8 m of their walls (under 20 m tall): 56 bulbs spiraling up its crown in the house's colors, switched with the house.
- **Each bulb glows:** a soft disc of its color drawn additively round it, a bright core fading to nothing at 0.65 m (`bulbGlow`, `bulbGlowMaterial`). On houses it's one upright disc along the eaves (kept light for the iPad: a house's string adds about 3,800 vertices); round the trees, the redwoods and the garlands, two crossed discs. The festive trees' stars shine with a halo.

### Decorations

Wreaths hang on downtown streetlights and garlands on shopfronts in both towns (`src/world/decorations.ts`), within 450 m of Lytton Square and of Tiburon's downtown (about 7900, 3500), in winter only.
- **Wreaths:** every streetlight there carries one, 3.6 m up, facing the street; it goes while its pole is knocked down.
- **Garlands:** each commercial building there gets one along its wall facing the nearest street (at least 4 m long, with open ground in front), swagged between hooks every 2.4 m, 4.2 m up or just under the eaves, with red bows and warm bulbs every 0.8 m that glow from dusk with the trees' lights.

## Santa

### The rescue

*As built (`src/gameplay/santa.ts`, `src/engine/santa-actors.ts`), simpler than the plan below in places, and quickened on 2026-12-06 after a playthrough found it tedious:* the sleigh lies on the nearest open ground to (−4180, −1620) with no trees within 20 m and a clear run ahead, which is the West Peak's open top. Santa is dug out with a press of E. The eight reindeer wait in **three groups** (3, 3 and 2) **within 150 m of the sleigh** (under 0.1 mile), the groups' middles 70–130 m out and roughly a third of the way round from each other, each reindeer within 8 m of its group's middle on open dry ground. Walk up to any reindeer of a group and press E, and the **whole group** falls in behind you, galloping along in a loose pair-by-pair line (and keeping up on a snowmobile); each counts as home once within 15 m of the sleigh, and the objective then points to the sleigh, or to the next group. The ones following you aren't saved: after a reload they're back with their group.

With all eight home, **Hal drives up**: Santa radios him and he parks the plow on the road nearest the crash (Ridgecrest, about 180 m below it), standing beside it on dry ground, with the objective pointing to him. Talk to him for the runners, walk them back up and E at the sleigh fits them. Hal and his plow stay up there until the runners are on, then he's back by the plow downtown (his plow routes are offered only there). A new E action in the simulation (`extraAction`) carries these, and the HUD's objective points the way. The rescue has a card in Stories all year and offers **Go in Winter** outside winter. Alone, the rescue is your own. In co-op it's the party's (`PartyProgress.santa`, src/net/party.ts): the step and the reindeer home are merged on the server (the later step, every reindeer anyone has brought home), kept in the party save, and starting the party's story over keeps it. Each step and reindeer home goes to the server (a `santa` message), the lobby's chat says who brought one home, and everyone's objective follows. A reindeer someone else brings home stops following you. Your own save keeps your own rescue while you play the party's, and the delivery round's score stays your own. The reindeer following someone aren't shared: others see them where they bolted to until they're home. Others see your sleigh fly as any vehicle.

**Night, start to finish.** The whole mission is at night. Talking to Juniper wheels the sky round to 10:30 pm over 10 s (unless it's already deep night) and it holds there, whatever the clock or the Time of day setting says, through the rescue, the round and the drop-off, the way the [second act](49-the-tide-things.md#the-missions) holds its night (`ParkNight`). When Santa flies off, the sun comes up as it does after the island story: alone, the clock moves on to morning; together, the sky eases back to the town's. A round flown again later brings the night back for its length. In co-op each device holds the night while the party's rescue is under way, and for its own round.

- **The crash.** A sleigh has crash-landed in the snow below Tam's West Peak, its runners broken, and its eight reindeer have bolted.
- **Juniper, an elf** in a green coat, waits at Pantoll with a blue **?** in winter and asks for your help.
- **Finding Santa.** You find Santa at the crash. He's the folklore figure: red suit, white beard, boots. He's unhurt and stuck in the snow, so you dig him out by holding E.
- **The reindeer.** Round them up from the three groups close by the sleigh. Each group you reach follows you home.
- **Fixing the sleigh.** Hal brings new runners up in the plow.
- **Progress** is saved with the activities (a new `ActivityProgress` field: reindeer found, runners, sleigh ready). A reload keeps the reindeer you've found at the sleigh.

### The sleigh

*As built:* a plane on the gyrocopter's physics (`style: 'sleigh'`) whose rotor is the reindeer's magic, always at full, so it never stalls and settles gently when slow. The magic also lifts on its own (`magicRules` in `src/physics/plane.ts`), so it flies level as slow as a walking pace, and it takes off within 40 m of snow at full throttle with the yoke back. Its model is the sleigh with the team out ahead on its traces. Each reindeer is drawn on its own and gallops (`src/gameplay/reindeer-gait.ts`): legs swinging from the hips in a transverse gallop's order (left hind, right hind, then left fore, right fore, 0.62 rad either way), the body bounding up to 28 cm and rocking, about 1.8–2.8 strides a second, always at full gallop in the air and by speed on the ground, standing still at rest; each pair a little out of step with the next. Others see the team gallop too. The reindeer following you home gallop the same way. Its recorded sleigh bells loop faster and louder with the throttle over the wind (the quick high ping stands in until they load), and shake as it lifts off and lands. It parks by the crash once its runners are on, in winter, and at Pantoll after the first round (once Santa is back from his trip).

- **What it is:** a wooden sleigh with a gold-trimmed red body and a sack of presents behind the seat, pulled by eight reindeer in pairs on long traces. Santa rides beside you. It seats two: in co-op a friend can ride along.
- **Holiday lights:** a string of bulbs in the houses' holiday colors (red, green, blue, gold, pink, in turn) runs down both sides along the gold rim, across the raised back and the front scroll, and under both traces in the gaps between the reindeer. By day they're colored bulbs; at night they glow, each with a soft halo, parked or flying (the vehicle's lamps and halos). The crashed sleigh carries them unlit.
- **Flying:**
  - It flies like the gyrocopter, with the yoke or mouse aim and **W**/**S** for speed. The reindeer run faster or slower and the bells ring faster.
  - It never stalls. Slowed right down (the reindeer resting) it settles gently at 3 m/s.
  - It flies level as slow as **15 mph** (6.7 m/s) and slower, on the reindeer's magic: a lift of its own along the sleigh's up, as a share of the weight, that tops the wing's lift at a centered yoke up to the weight. So a centered yoke holds about level while slow (within 1 m/s up or down from 8 to 16 m/s). It fades as the wing takes over and is gone by about 23 m/s (1.5 times the wing's stall speed), so it cruises as before, 15–35 m/s.
  - In the air the magic comes in by 3 m/s through the air, so slowed below that it settles. On its runners it lifts only as the reindeer gallop for the take-off: none below 4 m/s or half throttle, all of it by 7 m/s at full throttle, so a parked or taxiing sleigh stays on its runners whatever the wind.
  - The controls bite as on an aircraft whose stall speed is 5 m/s in the air, so it answers the yoke at a crawl; on its runners they bite as before.
  - It takes off from a run of under 40 m on snow, full throttle and the yoke back.
  - **The reindeer rein in** with the throttle closed: in the air they slow the sleigh by 3 m/s², fading out as the throttle opens to 10% and below 5 m/s (`magicRules.rein`). So S to idle with the yoke back, or held level by mouse aim, slows it from 35 m/s to under 15 m/s within 8 s (the first of it traded for height as the nose comes up), and it stays under 20 m/s instead of diving back to speed. Slow flight on a little throttle is left alone.
  - It lands on its runners anywhere flat enough.
  - The reindeer gallop in the air (the horses' gallop on our rig) and their bells jingle.
  - **The team bends as it turns.** It's hitched in a chain of four links, a pair to each, with its stretch of the traces and their bulbs; each link bends a little at its hitch by how fast the sleigh is turning (`bendRules` in `src/gameplay/reindeer-gait.ts`). Turning, the leaders swing into the turn: at each joint 0.3 s × the yaw rate, plus 0.012 rad for each m/s² the turn pulls the team round (the yaw rate × the speed), at most 0.15 rad. So a sharp turn on the ground bends it as much as a gentle one at speed: at 30 m/s in a 30° bank (only 0.19 rad/s) the leaders swing about 29° off the sleigh's line, and a 45° bank at 25 m/s reaches the most, about 34°. Pulling up they rise (0.25 s × the pitch rate plus 0.012 rad per m/s² of the pull-up, at most 0.12 rad); rolling they twist into the roll, the leaders most (0.15 s × the roll rate, at most 0.2 rad). The joint by the sleigh swings to its bend in about 0.25 s and each one out lags 0.8 times that again, so the bend ripples out to the leaders and settles back as the turn ends. It's measured from how the drawn sleigh turns, so others' sleighs, the airfield's and Santa's departing one bend too.
- **Dropping presents:** **Space** or the **left mouse button** (Fire) flings them out in a spray while held, 25 a second, in a round or just flying (see [the delivery challenge](#the-delivery-challenge)). Each one is a small wrapped box with a bow, in mixed colors.
  - It falls under gravity with its throw and the sleigh's speed and drifts with the wind.
  - A present landing on or by a lit house in a round counts for that house.
  - One that misses lands where it falls, and in the water it floats.

### The sleigh at the airfield

The [second Iskra](80-richardson-bay-apron.md) beside the Cessna stays all year. In winter the Iskra nearest the center aisle at Richardson Bay Airfield is put away, and a sleigh with its eight reindeer stands on its spot instead, facing the runway: Santa's sleigh as above, with no Santa and nothing to do first. Walk up, press **E · Enter Santa's sleigh** and fly it anywhere. It has no part in the rescue or the delivery rounds: those stay with Santa's own sleigh on the mountain.

*As built (`src/gameplay/airfield-sleigh.ts`, swapped in `src/engine/game-winter.ts`):* the airfield's sleigh (id `airfield-sleigh`) parks on the Iskra's parking spot; the Iskra is kept out of the world (`Simulation.lock`). Swapping either way waits on you: the one going out of season goes once you're not aboard, at once if it's on its spot (within 15 m of it), or else once you're 150 m from where you left it; the one coming in parks only once nothing of the other is left within 15 m of the spot. So the Iskra you're flying when winter comes is still yours, and comes back where you leave it the next summer. In summer the airfield's sleigh flies home the same way and the Iskra is back. In a shared town every device makes the same swap, and the sleigh moves as the snowmobiles do.

### The delivery challenge

*As built (reworked 2026-12-06 into a mass drop):* one round, **Mill Valley**, offered by Santa by his sleigh (it brings the night if it isn't already). Santa asks you to cover the town: every house with holiday lights within 1 km of Lytton Square (about 620) is a target, and a house counts once a present lands within 9 m of its middle. In the town the lit houses glow on their own at night, and a gold star pops up over each house as it's reached.

- **Where to deliver, on the maps.** Through the round the minimap and the big map show the town's edge as a dashed gold ring (1 km round Lytton Square), and every target house as a small red dot that turns gold once it's reached (`hud.deliveries`), so the houses still waiting are easy to find.
- **What Santa says** (`roundBriefing`). Starting the round: *"Santa: Ho ho ho! Will you help me with my first stop tonight, Mill Valley? Every house with its holiday lights on gets a present: they're the red dots inside the gold ring on your map. Then I'm off to the rest of the world!"* Ten seconds later: *"Santa: Hold Space or the mouse button over the rooftops, and out of the sack they go! One that lands on a lit house or right beside it counts, and a gold star twinkles over it. 180 houses in 5 minutes, and we'll be right on schedule!"* On touch the second names the **Presents** button.
- **Leaving town** (`outsideRound`). More than 50 m past the ring, Santa says *"Santa: Whoa there, Dasher! We've flown right out of town. Turn back: the houses are all inside the gold ring."*, once each time you leave (you're back once inside the ring), and while you're out the objective reads `… · turn back to town` and points to the nearest house not yet reached (`nearestWaiting`). The round starts by Santa's sleigh out on the mountain, so until you first reach the ring the objective reads `… · fly down to town` and points the same way, and Santa says nothing.

- **The spray.** Holding **Space** or the **left mouse button** (the **Presents** button on touch) flings presents out of the sack, **25 a second**, each thrown sideways up to 12 m/s either way across the sleigh's track, ±3 m/s along it and up to 4 m/s up, on top of the sleigh's own velocity. From 60 m they come down in a band about 70 m wide. The sack holds 6,000, more than a round can throw.
- **The tally.** The objective reads `Presents: 87 houses · goal 180 · 3:12 left` through the round.
- **Score** to 100: houses reached against the goal of **180**, so medals fall at 90 (bronze), 126 (silver) and 162 (gold). The round lasts **300 s** (5 minutes; it was 4 until a playtest on 2026-12-12 reached 77 houses in them), or ends as soon as the goal is reached.
- **The drop-off.** When the round ends, Santa asks you to land (`Land the sleigh to drop Santa off`). Once the sleigh is on the ground and nearly still, you're set down beside it, Santa laughs his ho-ho-ho, the bells shake, and the sleigh takes off on its own: it runs ahead, climbs away at 25 m/s with its team galloping and its lights lit, and is gone after 25 s, off to finish his trip. If you're not aboard when the round ends, it leaves from wherever it is. Then the night ends.
- **Afterwards** Santa, his sleigh and the team are back at Pantoll (open ground near Juniper) once you've been 600 m from there (or at once if you take the round's **Go** on the Activities tab), to fly again or to fly the round again for a better score. Its row on the Activities tab under Around town shows the best and medal.
- **Free flight.** Flying Santa's sleigh or the airfield's at any time, outside a round, Space or the mouse button throws presents the same way just for fun; they count for nothing.
- **How they look.** Every present in the air and on the ground is one instanced draw (a small wrapped box with a bow, in mixed colors): falling, and lying where it landed for 15 s before it's gone, at most 1,500 at once (the oldest go first). In the water they float. Each lands with a thump, a few at a time.

Presents fall with their velocity, ease toward the wind's and land where they fall. Santa laughs at each step of the rescue, at the start of a round and at every 25 houses reached; presents whoosh off and thump down. The two other rounds of the first pass (Strawberry and Belvedere, and a storm over the hills) are gone: Santa's round is just Mill Valley. Old saves keep their Mill Valley best.

## Sound

Winter needs about **35 sounds**.

- **Loaded only in winter.** They load and decode when the season turns to winter and are released in summer, so summer's memory doesn't grow. This is the first case for not decoding everything at startup ([review finding 6.19](../docs/review-2026-11-29.md)), and builds that.
- **Synthesized where possible:**
  - **Wind:** weather-driven winter wind (today's wind is only your own speed): a rushing, gusting bed with a whistle, in the rain synth (`howl`). A breeze on a sunny day, a gale in a hailstorm. Inside a vehicle only the rush comes through.
  - **Hail:** on roofs, cars and the ground, as a second voice in the rain synth (`rain-dsp.ts`): hard knocks that ring a little, louder on a roof. Without hail or wind the rain draws its random numbers exactly as before.
  - **Footsteps in snow and on ice**, until `stepSnow`, `stepPacked` and `stepIce` load: powder squeaks softly over a muffled thump, packed snow crunches in a few quick grains, ice scuffs. Slush uses the soft step.
  - **The snowmobile engine:** modeled, until the dirt bike's recording loads (below).
  - **A snowy hush:** the mix's ambience cutoff falls to 3.5 kHz and the street and canyon echo lose 60% at 40 cm of snow around you. Snow keeps the crickets away and halves the birds.
  - **Handbells:** a synthesized handbell tune of a public-domain carol at the trees ("Jingle Bells", 1857). The composition is public domain; a recording would need its own license, so we play it ourselves.
  - **The carolers' voices:** with the handbells, the carolers sing the tune an octave under the bells and a third under that, each part two sawtooth voices 14 cents apart with a shared 5.2 Hz vibrato, through an "oh" vowel's two formants (450 and 800 Hz). Synthesized, so it wants an audition.
- **Recorded sounds:** CC0 from Freesound, or Pixabay files you audition by ear and drop in Downloads. They're credited in `ASSET_CREDITS.md`, peak-leveled masters, with loudness evened per set. Lengths respect `samples.test.ts`: one-shots up to 2 s, loops 1.5–6 s (engines and other loops) or 5–15 s (ambience).

*As built:* the rows below are Freesound CC0 recordings (registered as `winterSamples`, `winterLoops`, `winterAmbience` and `winterSongs` in `src/audio/samples.ts`; sources and cuts in `scripts/build-sounds.mjs`), except where the user picked better ones by ear (2026-12-01), from Pixabay (Pixabay Content License) unless said: footsteps walking in powder, running in snow (a new set, `stepSnowRun`), on packed snow and on an icy crust; the tires on snow (Robinhood76's car on frosted snow, CC BY-NC 4.0); ice cracking (`iceCrack`) and shattering as something goes through (`iceBreak`, a new set); skating's glide; the plow at work (`plowScrape`, a snowplow truck); low jingle bells shaken (`bellsShake`) and jingling as reindeer trot after you (`bellsTrot`, a new loop); the reindeer's snorts and mews (`reindeer`, a new set); and the carolers' songs (below). The CC0 picks were chosen and cut by analysis, not by ear, so they want an audition. Not found: **chains** (no CC0 recording of snow chains exists; chains are silent). Stand-ins left: `iceCreak` is a frozen lake's low booms, `plowClunk` a heavy metal object dropped.

**Carols** are songs, played through rather than looped (`winterSongs`, 15–45 s each): moises.valencia's "We wish you a merry Christmas" (27.7 s, CC BY-NC 4.0) and 37 s of a Salvation Army band's carol recorded at a Sainsbury's (Walter_Odington, CC0), each easing in and out. They load the first time the carolers are heard (not with the rest of winter, since together they decode to about 5.7 MB), play where the carolers stand, one after the other with a chorus of the synthesized handbells between, and are let go in summer. Two recordings are under CC BY-NC 4.0 (non-commercial, credit required); LICENSE and `ASSET_CREDITS.md` list them as exceptions to the MIT License.

Shipped MP3s total 2.8 MB and masters 14.8 MB: the caps are 4 MB shipped and 18 MB masters (raised from 15 MB for the carols).

How they play: `SoundSystem.setSeason` (`src/audio/sound.ts`) decodes winter's sets, loops and ambience when the season turns to winter and stops and lets go of them in summer, so summer decodes exactly what it did. Footsteps in snow pick `stepSnow` (walking in powder and slush), `stepSnowRun` (running in snow), `stepPacked`, `stepIce` or `snowshoe` (synthesized until loaded); skis and skates hiss by speed (`winterMix` in `src/audio/mix.ts`) with no footsteps, a hard carve plays `skiTurn`, a skate's push `skatePush` and a hockey stop `skateStop`; your tires crunch in snow by speed; the plow scrapes while its blade clears snow; ice cracks and creaks are recorded; the crowd murmurs within 80 m of a tree while it's out, and cheers (with a shake of bells) when the lights come on. The plow's blade clangs (`plowClunk`) when the plow hits something. Thin ice cracks as something heavy starts through it and shatters as it goes. A reindeer within 40 m (following you, by the sleigh, or out where it bolted) snorts or mews every 4–14 s; reached, it snorts and shakes its bells, and the bells jingle while reindeer trot after you and shake as one comes home, as a round starts, and as the sleigh lifts off and lands.

**The snowmobile's engine** is the dirt bike's single (`engines.single`, until now the snowmobile fell back to a car's four), and both now play a recorded dirt bike (orationstudios, Pixabay): a 3 s loop of it running, sped up from 0.75 to 1.5 times as recorded with the revs and louder with the gas, carrying three quarters of the sound over the model; kicked into life as you get on (`bikeStart`) and winding down as you get off (`bikeStop`). The plow truck runs the big trucks' recorded diesel.

| Sound | Kind | Length × variants | Source to try first | Notes |
| --- | --- | --- | --- | --- |
| `stepSnow` | One-shot | 0.4 s × 6 | Freesound CC0 "footsteps snow" | Powder: soft squeak |
| `stepPacked` | One-shot | 0.35 s × 6 | Freesound CC0 "snow crunch footstep" | Packed: crunch |
| `stepIce` | One-shot | 0.3 s × 4 | Freesound CC0 "ice footstep" / "scuff" | |
| `snowshoe` | One-shot | 0.45 s × 4 | Freesound CC0 "snowshoe" | Else: stepPacked plus a lower thump |
| `skiTurn` | One-shot | 1.2 s × 3 | Freesound CC0 "ski turn" / "ski carve" | Spray on a hard carve |
| `skatePush` | One-shot | 0.6 s × 4 | Freesound CC0 "ice skate" | |
| `skateStop` | One-shot | 1.0 s × 2 | Freesound CC0 "hockey stop" | |
| `iceCrack` | One-shot | 1.5 s × 4 | Freesound CC0 "ice crack lake" | Thin ice breaking |
| `iceCreak` | One-shot | 2 s × 3 | Freesound CC0 "frozen lake" / "ice creak" | Warning under weight |
| `plowClunk` | One-shot | 0.8 s × 2 | Freesound CC0 "metal scrape hit" | Blade on a curb |
| `bellsShake` | One-shot | 1.5 s × 3 | Freesound CC0 "sleigh bells" | Reindeer starting and stopping |
| `reindeer` | One-shot | 1 s × 4 | Freesound CC0 "deer snort" / "reindeer" | Grunts and snorts |
| `santaLaugh` | One-shot | 2 s × 3 | Freesound CC0 "ho ho ho" | If nothing fits, record our own |
| `presentDrop` | One-shot | 0.5 s × 3 | Freesound CC0 "whoosh small" | |
| `presentLand` | One-shot | 0.4 s × 4 | Freesound CC0 "box thump snow" | |
| `crowdCheer` | One-shot | 2 s × 1 | Freesound CC0 "small crowd cheer" | When a tree lights |
| `tiresSnow` | Loop | 3 s | Freesound CC0 "car driving snow" | Rolling crunch, by speed |
| `chains` | Loop | 2 s | Freesound CC0 "snow chains" | Rattle, by wheel speed |
| `plowScrape` | Loop | 3 s | Freesound CC0 "snow plow" | Blade on the road |
| `skiGlide` | Loop | 3 s | Freesound CC0 "skiing" | Hiss, by speed |
| `skateGlide` | Loop | 3 s | Freesound CC0 "ice skating glide" | |
| `bellsRun` | Loop | 3 s | Freesound CC0 "sleigh bells loop" | While the reindeer run, by pace |
| `crowdMurmur` | Ambience | 10 s | Freesound CC0 "crowd murmur outdoor" | Around the trees at dusk |
| `carolers` | Songs | 15–45 s × 2 | A recording of a public-domain carol | Played through, handbells between |

**What it costs**, estimated from the lengths above:

| | Today | Winter adds | Proposed cap (today's) |
| --- | --- | --- | --- |
| Shipped MP3s | 2.1 MB | about 0.75 MB (92 s at 64 kbit/s) | 4 MB (3 MB) |
| WAV masters | 9.7 MB | about 4.1 MB | 18 MB (10 MB), raised from 15 MB for the carols |
| Decoded, in memory | about 12 MB | about 8 MB, in winter only | Summer unchanged |

A new test checks that summer decodes exactly the sounds it does today and that winter sounds are released when the season returns to summer. The caps are set from the measured sizes once the sounds are in.

## The audit: existing things in winter

| What | In winter |
| --- | --- |
| [Driving](04-driving-physics.md), [bikes](17-bikes.md), [military vehicles](39-military-vehicles.md) | Grip by condition and tires, belly drag in deep snow. Bikes on ice: 0.12 grip, so they slide; dirt bikes' knobby bonus applies in snow. |
| [Traffic](11-traffic-control.md) | Slower, longer gaps, short scripted skids on ice ([above](#traffic-and-townspeople)). |
| [Parked cars](28-parked-cars.md) | Snow on roofs and hoods, deeper up the hills. |
| [Police](29-police.md), [wanted](32-wanted.md) | Police drive by the same winter rules as traffic, so chases are slipperier for both. |
| [Townspeople](06-living-town.md), [ragdolls](34-ragdolls.md) | Coats and beanies. Slip on icy sidewalks. |
| [Animals](15-animals.md) | Deer, coyotes and lions slow to 70% in snow deeper than 30 cm. Deer tracks show in the snow. |
| [Horses](44-horses.md) | 70% speed in snow deeper than 30 cm, and won't step onto ice. |
| [Water](20-water.md), [watercraft](40-watercraft.md) | Ice over most of Richardson Bay and the creeks. Boats bump off the ice. A channel and leads keep every dock reachable. Swimming in open water is unchanged. |
| [Speedboat challenges](47-speedboat-challenges.md) | Each launch, gate and handoff must sit in open water in winter. The slalom and dash remain open when upper Richardson Bay freezes. Any course that can't is unavailable in winter (`Activities.frozen`), and with none left Grandma Dot says the cove's iced in. |
| [Seaplane tours](42-jobs.md), [seaplane base](40-watercraft.md) | The base's lead stays open. Every tour's landing spot is in open water. |
| [Brush fires](42-jobs.md) | None in winter. Chief Ruiz says the hills are too wet to burn. |
| [Flight challenges](43-flight-challenges.md) | Unchanged. Thermals are 70% as strong. The landing targets sit under snow but stay flat and open. |
| [Mesozoic Mountain](45-mesozoic-mountain.md) | Angel Island gets snow by the same rule (Mt. Livermore's top is white). The island story's storm brings snow and hail instead of rain in winter. Dinosaurs are unaffected. |
| [Story](22-story.md), [missions](42-jobs.md) | Unchanged, playable in either season. |
| [Night lights](12-day-and-night.md) | Follow the earlier sunset. |
| [Sound](10-sound.md) | Footsteps by condition, the snowy hush, hail and winter wind. |
| [Multiplayer](31-multiplayer.md) | Season in the town clock. Plowed strokes through the server. The winter vehicles shared like town vehicles; your gear and how you ski in your pose (`gr`); the crowds as bench visits. Everything else is worked out on each device from the clock. |
| Swimming | Unchanged. It's a game. |

## Discoveries

Things found while building winter that are worth doing but that winter doesn't need. They go here and wait for a decision at the next check-in rather than being done along the way. Bugs are fixed right away and noted in the commit, not here.

- *(none yet)*

## Decisions

Decided 2026-11-30:

1. **The season** is a setting. Summer is the default.
2. **The trees:**
   - Mill Valley's stands in the Depot plaza.
   - Lytton Square's divider holds tall redwoods in both seasons, lit in winter. Its two scanned trees become redwoods and a third is added.
   - Tiburon's stands on the green by the harbor (Shoreline Park).
   
   These are the user's coordinates, checked against the map.
3. **Santa** has the folklore look and eight reindeer.
4. **The plow** waits by the Westamerica Bank building. The user's other choice, the parking lot, has no road to it on the map.
5. **Santa's voice:** if no CC0 "ho ho ho" fits, the user records one.
6. **Sound caps:** shipped MP3s up to 4 MB and masters up to 15 MB, raised further if needed.
7. **The ice** spreads from a half-circle across the bay's mouth, Sausalito to Belvedere Island, up to Mill Valley. A channel stays open to the seaplane base and the marinas inside.

## Open questions

None at the moment.

## Acceptance checks

| Check | Pass condition |
| --- | --- |
| Summer unchanged (`seasons.test.ts`, screenshots) | With Season on Summer, every existing unit test passes unchanged. The screenshot script's summer shots match today's pixel for pixel, except where Lytton Square's new redwoods are in view. Summer's sun, light schedules, weather odds and grip tables equal today's values. *Measured 2026-12-01 against the build before the snow (668ec0f, with the signal fix), at a frozen clock: Tam's summit identical; views over the town differ in 0.1% of pixels, isolated ones far off, because the terrain now draws with its own material (its vertex alpha carries the snow share), which reorders the opaque draws and so how distant depth ties fall. That's the same kind of noise as z-fighting and isn't visible. Tests changed only where a new vehicle had to be listed or left out (the snowmobile on pavement, the plow among the town's cars), and one test's type annotation.* |
| The setting (`settings.test.ts`) | Season is Summer or Winter and defaults to Summer. Unknown values load as Summer. In multiplayer, the host's season reaches a joiner within one clock share. |
| The winter day (`sky.test.ts`) | In winter the sun rises at 7:20 and sets at 16:55, ±5 min, and stands 28–30° at noon. Porch lights come on half an hour before sunset in both seasons. |
| Winter weather (`weather.test.ts`) | Winter's kinds are Sunny, Snowy and Stormy with odds 0.45, 0.35 and 0.20 over 1,000 days of the schedule, ±0.03. Snowy falls snow and Stormy hail. Two devices with the same game hours agree on the kind and the town's snow. |
| The town's snow (`snow.test.ts`) | It starts at 45 cm, grows while snowing, melts only in sunny daylight, and stays within 25–90 cm. It's a function of game hours alone. |
| Where snow lies (`snow.test.ts`) | On the real map: share ≥ 0.95 on Tam's summit, 0.1–0.2 at Lytton Square, 0 on ground under 15 m within 10 m of the water. A north-facing slope holds more than a south-facing one at the same height. A cliff over 50° holds none. Under trees there's half as much as in the open beside them. The CPU and shader recipes agree within 0.02 at 1,000 sampled points. |
| Snow's look (`surface-detail.test.ts`) | A 3 cm dusting varies more than 12% in its white, within its grain and clumps, averaging white; 60 cm of snow only within its 2.5% drifts, with spots 5 cm apart differing under 0.3%. From 10 cm the patches' noise is the two broad layers alone; at 2 cm their edges wander by more than 0.15, within the ragged share, and not at all far off. Every snow shader declares the shared noise texture once and works out no noise from sines. |
| Traffic's braking (`traffic.test.ts`) | Driving up a street to its end on packed snow and on ice, a traffic car never brakes harder than the condition's grip allows, is slower 30 m from the end on packed snow than dry and slower still on ice, and turns round more than 1 m/s slower on ice than dry. On a dry road its turns and planned braking are as before. |
| The plow route's drive (`snow-roads.test.ts`) | On a grid of streets, the drive starts at the street end nearest the plow ahead of it, takes every route street exactly once, joins up end to end, follows one-way streets, and crosses only on streets off the route. Arrows every 15 m point along the drive, each a unit vector. On the real map every route's drive is connected and covers at least 90% of the route's streets. |
| The plow route's arrows (`plow-arrows.test.ts`) | Each arrow hovers 0.35 m over the ground under every corner of it, in its orange, and its material is 70% opaque, unlit, doesn't write depth, and has no snow in its shader. |
| Following the plow route (`snow-roads.test.ts`) | Driving along the drive moves the cursor with you; standing still leaves it; jumping 300 m ahead doesn't. Plowed stretches are skipped. The way ahead starts at the cursor, is at most 500 m, and calls the drive's next turn. With the drive done and streets left, the target is the nearest of them. |
| The plow run's storm (`weather.test.ts`, `snow-roads.test.ts`) | With the storm at 1, winter weather snows at 1 with no hail, wind 8, haze 0.75, and the kind is Snowy; the town's snow and the schedule are unchanged; summer ignores it. A road cell under the storm's 12 cm is powder 12 cm deep even with a snow share of 0.05, and a cell plowed during the run is clear. Snow off the road is at least 12 cm deep. |
| Ski grooves (`skiruns.test.ts`) | Each run's groove lies 5 cm over the ground and within 0.95 m of the run's line all the way down. |
| The team galloping (`santa.test.ts`) | At rest the legs hang straight. At a gallop each leg swings at least 0.3 rad both ways and no more than 0.62; the right hind lands 5–20% of a stride after the left, the fore pair 30–60% after the hind; the body bounds. Strides are none standing on the ground, at least 1.5 a second in the air, faster with speed, at most 3. The sleigh's model has eight reindeer in four pairs out ahead, and its body holds no reindeer. |
| Co-op rescue (`party.test.ts`, `lobby.test.ts`, `santa.test.ts`, `lobby-protocol.test.ts`) | Merged rescues take the later step and every reindeer home; a restart keeps the rescue; a broken one is refused. In co-op the quest plays the party's rescue, sends each change, merges the server's without going back, stops a reindeer following you once it's home, and leaves your own save's rescue alone; the delivery round still counts in your own save. |
| The crowd's cups and songbooks (`animation.test.ts`) | A cup is held upright in front, between the chest and the chin, lifted near the mouth now and then but under half the time. Carolers hold a songbook in both hands in front of the chest, swaying more than 4° side to side. |
| The carolers' voices (`sound-system.test.ts`) | Each handbell note is sung by sawtooth voices between 200 and 420 Hz, the first note E4 over C4, two voices each, through band-pass formants, each voice ending with its note. |
| Frozen creeks (`ice.test.ts`) | On the real map, every creek segment's middle is ice where the height share there is over 0.1 and not where it's under; 4 m to the side is not. The lowest reaches stay open, and most of the creeks freeze. |
| Grip (`surface-grip.test.ts`) | For each tire, grip falls from dry to wet to slush to packed to ice. Snow tires beat standard tires on slush, packed snow, ice and powder by at least 30%. Chains beat both on ice. With winter off, every existing car, bike and wet-ground test is unchanged. |
| Recovering on ice (`surface-grip.test.ts`) | A sedan on standard tires sliding sideways on ice at 60 km/h, off the throttle and countersteering, is straight within 3 s on an empty road. |
| Deep snow (`surface-grip.test.ts`) | In 60 cm of powder a sports car bogs below 5 m/s, while a pickup and a Humvee keep moving. A snowmobile reaches 25 m/s. On pavement a snowmobile tops out at 6 m/s. |
| On foot (`player.test.ts`) | At 60 cm, running speed is 55% without snowshoes and 95% with them. On ice, a hard turn at a run tumbles you, and you get up. |
| The ice (`ice.test.ts`) | On the real map in winter, Richardson Bay is frozen beyond 1,080 m of the mouth's middle and open within it. Off Bayfront Park and Blackie's Pasture it's frozen. Off Dunphy Park and the Sausalito Yacht Club it's open. Raccoon Strait and the Tiburon waterfront are open. Every marina dock and the seaplane base has open water to the open bay, and the seaplane channel has a straight, open 500 m run. Creeks above share 0.1 are frozen. Summer has no ice. |
| Frozen in (`ice.test.ts`) | On the real map in winter, all 14 sailboats at anchor floated there and stepped 10 s stay within 0.5 m of their spot, upright, with no impact, and one with its motor on and its sails up doesn't move. A hull just past the ice's edge is pushed back toward open water by no more than its width. |
| Thin ice (`ice.test.ts`) | A sedan 30 m from the edge goes through within 3 s. A skater there doesn't. A sedan 100 m in never does. A swimmer under the ice can't surface. |
| Skating (`ice.test.ts`) | On skates, W reaches 8–9 m/s on ice, a glide loses less than 10% of its speed in 5 s, and S stops within 4 m from 6 m/s. |
| Road state (`snow-roads.test.ts`) | A plowed cell is wet pavement until snow falls again, then refills. A shaded cell's packed snow is ice at 2:00 and slush at noon. Bridge decks are icy at night. Plowed cells reach a second client and a late joiner; a client reconnecting has each stroke once (`lobby-server.test.ts`, `lobby-client.test.ts`). |
| Traffic in winter (`traffic.test.ts`) | On packed snow traffic's top speed is at most 70% of summer's, and its following gap is at least 1.5 times as long. |
| Ski runs (`skiing.test.ts`) | Each run starts at its launch, keeps to slopes of 12–35° along its line, has no tree or building within 6 m of it, and ends near a road. A scripted skier finishes all three, through every gate, without a fall. |
| Cascade Run and packed snow (`skiruns.test.ts`) | The Cascade Run ends at Cascade Park, over 2 km long, never steeper than 35° or rising more than 1.2 m a step, clear of buildings, within 60 m of the creek once on it. Every point of it has snow deep enough to glide on, though its foot has only a dusting; 30 m off it the snow is unchanged. |
| Landing on skis (`skiing.test.ts`) | A jump off a trail's level bed onto a 31° slope at 12 and 20 m/s lands upright, keeping 80% of the speed and losing under 15 health; leaving a crest you stay with the slope. Skis stay on 2.5 km from their rack and go home past 3 km; skates go home at 400 m. |
| Taking gear off (`skiing.test.ts`, `touch-layout.test.ts`, `48-seasons.spec.ts`) | G sets skis down where you stand and E puts them back on; G at their rack hangs them up; G waits until you land; set-down skis go home 400 m away. The ⋯ menu offers "Take off the skis" on G. In the browser the hint shows G, G draws the skis on the snow, and E puts them back on. |
| Glades (`skiruns.test.ts`, `town-host.test.ts`) | No bush within 16 m of a run's line and no crown within 5 m in winter, about half the trees beside it left; the run 40 m on always in sight; the trunks gone from the physics and the far view, on the LAN server too; all grown back in summer. |
| Hal by the plow (`snow-roads.test.ts`) | On the real map, Hal stands within 12 m of where the plow parks, off the road. |
| Plow (`snowplow.test.ts`) | Driving the plow along a route clears the cells under its blade. A scripted driver clears each challenge's route to a gold medal. |
| Lights (`festive.test.ts`) | 20–30% of houses have lights, with more downtown than on the hills. Lights are on from sunset to 23:00 and off by 1:00. Mill Valley's tree stands within 8 m of (13, 64) and Tiburon's within 8 m of (8150, 3715), on level ground, at least 4 m clear of roads, paths, benches, furniture and buildings, with its crown clear of the small oaks around it. Three redwoods 30–38 m tall stand in Lytton Square's divider in both seasons, with no eucalyptus left there and no part of their trunks over the road. They carry lights only in winter. A crowd of 20–30 gathers around each tree at dusk and is gone by 20:00. |
| Santa (`santa.test.ts`) | The reindeer can each be reached on foot and led to the sleigh. On the real map they stand in three groups of 3, 3 and 2, every one within 150 m of the sleigh on dry ground, each within 8 m of its group's middle and the groups at least 60 m apart; E by any of a group brings the whole group, and three trips bring all eight home. With all eight home Hal stands within 12 m of a road and within 300 m of the crash, E there gives the runners, and once they're fitted he's back by the plow downtown. The night holds from Juniper's talk to the drop-off and not before or after; a round flown again holds it too. The sleigh never stalls: slowed right down with the yoke back and the reindeer resting, it sinks under 4 m/s. It flies level by mouse aim at 6.7 m/s (15 mph), within 5 m of height over 20 s; with the yoke centered at 8, 12 and 16 m/s it stays within 1 m/s of level; hands off by Arcade it holds its height within 5 m from 6.7 to 25 m/s, and with the reindeer resting sinks under 6 m/s; at full throttle it still passes 35 m/s, the magic gone by 25 m/s. With the throttle closed over 2 s from 35 m/s, the yoke half or fully back, or mouse aim or Arcade held level, it's under 15 m/s within 8 s and under 20 m/s after. Parked on snow it stays on its runners, and it lifts off within 40 m at under 15 m/s. The team is four links of a pair each, hitched one ahead of the next with its stretch of the traces and their bulbs; each joint bends with the turn rate (right, pulling up, rolling right), more at speed (30 m/s in a 30° bank swings the leaders past 20°), only so far, the lead joints lagging, and the drawn links bend the same way as a turning entity. A present dropped at 25 m/s from 60 m with no spray lands within 10 m of where its fall line predicts. Progress saves and loads, and bad data is dropped. |
| The spray (`santa.test.ts`) | Space or the left mouse button (`Mouse0`) throws presents, nothing else does. Holding it for 2 s throws 45–55 presents. Thrown from 60 m at 30 m/s along x, they land across a band at least 50 m wide in z and no wider than 100 m. The same throws in free flight (no round) land the same way and reach nothing. |
| The round (`santa.test.ts`) | Mill Valley's targets are every lit house within 1 km of Lytton Square. A present landing within 9 m of a house's middle reaches it, and one present can reach two houses side by side. The score is houses reached against the goal, to 100: 90 houses are 50, 180 are 100. The round ends when the goal is reached or after 300 s. Old saves keep their Mill Valley best and lose the other rounds'. Santa's briefing, in his own voice, names the gold ring on the map, the red dots, how a present counts, the goal and 5 minutes, and on touch names no key or the mouse. You're out of town only more than 50 m past the ring, and back once inside it; the way back points to the nearest house not yet reached. |
| Where to deliver (`48-seasons.spec.ts`) | Starting by the sleigh the objective reads `fly down to town` and Santa gives his briefing, not the warning. Through a round the big map draws the gold ring and the houses' dots, the reached ones gold. Back out 1.5 km from Lytton Square after being in town, the objective reads `turn back to town` and Santa says so. |
| The drop-off (`santa.test.ts`) | After a round the finale asks you to land; airborne it waits; landed and nearly still it sets you down; then the departing sleigh climbs and runs on, at least 300 m away and 80 m up after 20 s, and is gone after 25 s. Not aboard, it leaves at once. Santa is away from Pantoll until you've been 600 m from it. |
| Touch (`touch-layout.test.ts`) | Flying a sleigh, the Space button reads **Presents**; on the ground it's **Brake**. |
| Under the ice (`bay-props.test.ts`, `sealife.test.ts`) | With the bay frozen, each reef and kelp spot's ground from above is the ice top, but the prop stands on the floor below it; a prop on land stands on the ground as before. Kelp grows only deeper than its tallest frond plus 0.5 m. With the ground over the water the ice's top, every creature stays between the floor and 0.7 m under the water for 30 s, with seals breathing and a knocked-out fish floating up; rays and crabs keep to the floor. |
| The sleigh's lights (`santa.test.ts`) | The sleigh's model has glowing lamps and halos in at least four of the houses' holiday colors, down both sides above the rim and out along the traces more than 6 m ahead (on the team's links). |
| The sleigh at the airfield (`airfield-sleigh.test.ts`) | Its spot is the Iskra's, facing the same way. In winter, a parked Iskra on its spot goes at once and the sleigh parks there; aboard the Iskra it stays and no sleigh parks over it; left away from the spot it goes once you're 150 m off, and the sleigh parks once the spot is clear. Summer is the mirror: the sleigh goes and the Iskra comes back. Nothing changes once each season's vehicle is out. |
| Sounds (`samples.test.ts`) | Every winter sound has a master and a credit, and loops wrap cleanly. Summer decodes exactly today's set. Switching to winter decodes the winter set, and switching back releases it. The shipped and master sizes are under the new caps. |
| iPad | On the reference iPad, winter at downtown Mill Valley and on Tam's summit runs within 1 ms per frame of summer there, and uses no more than 10 MB more memory (measured with footprint). |
| Activities tab (`activity-list.test.ts`) | Birch, Hal, the skate and snowshoe racks have rows, and Juniper's rescue a card on the [Stories tab](41-menus.md#stories). Rows for winter-only activities say "Winter". |
| In the browser (`48-seasons.spec.ts`) | Switch Season to Winter in the settings and see snow on the ground. Drive on an icy road and see "Icy pavement". Fit snow tires in the garage. Skate on the bay at Bayfront Park. Take a ski challenge from Birch and pass the first gate. See no bush by the West Run in winter, and the woods back by it in summer. Plow a few cells and see them clear. Watch the tree light at sunset. Talk to Juniper and see the night fall and hold at noon. Find the first group of reindeer and see all of it follow you. At Richardson Bay Airfield find Santa's sleigh where the Iskra was, board it, take off and fling presents with Space, then with the mouse button; turn and see the team bend; fly level at 15 mph; and slow from 30 m/s with S and the yoke back. Start Santa's round at noon, see it held at night, and when it ends be set down while Santa flies off and the sun comes up. Switch back to Summer and see the snow gone and the Iskra back. |

## Model references

The sleigh has swept gold runners and a raised, light-lined rim. Its detached form omits the harness. The flying team uses the same four pairs and leg pivots. The snowmobile shows its skis and track while the four simulated contacts remain hidden. See [spec 50](50-vehicle-silhouettes.md) for the comparison views and budgets.

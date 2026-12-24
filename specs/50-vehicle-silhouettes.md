# 50 · Vehicle proportions and silhouettes

**Implemented following review.** Scope covers the 47 vehicle IDs below and Santa’s reindeer. Open the [comparison gallery](../docs/vehicle-comparison/index.html) for the five views and measurements.

## What changes in the game

Given a vehicle ID, paint and animation state, the existing procedural builder returns a model with the reference’s recognizable outline, glazing and characteristic details. The same shape appears in the gallery, parked fleet, traffic and player vehicles. No runtime images, imported meshes, new materials, extra draw calls or changes to save/network IDs.

The [vehicle specs](../src/gameplay/vehicles.ts) remain authoritative for length, width or span, height, wheelbase, track, wheel radius, clearance, contact points, seat/eye positions and moving-part pivots. Keep handling, collision shapes, buoyancy, camera, animation and controls unchanged. Fit the reference inside those constraints. For example, the Neon keeps its 3.7 m game length even if its roof and trunk need compressing. Report irreconcilable differences for review before changing any constraint.

The sheets supersede the SRT-4, G20, 2020 Civic and Tahoe references in [spec 07](07-low-poly-look.md). Replace their photo-specific angle targets with measured, fitted targets. Retain the existing first-person clearance, wheel travel, soft shading, creases and anti-flicker checks. Preserve paint overrides, park liveries and functional lights. Use black as the pickup’s default paint to match Marty’s truck. Keep other defaults and omit badges, lettering and fine tread unless already present.

## How to fit and verify a shape

1. Before editing a builder, record independent reference data per ID. Trace the three straight views in the linked PNG, marking the outer contour, visible openings and at least five defining landmarks across the views. Include the cues in the table. Store sparse normalized points, view bounds, anchors and any exclusions as test fixtures. Exclude shadows, reflections and perspective-only details.
2. Align the side profile to the ground or hull datum. For wheeled vehicles, map nose, axle centers and tail to their game positions by piecewise linear interpolation. Fit other bodies to their specified length and height. Use front and rear views for width, shoulders and taper. Fit appendages separately where the game defines them outside the main envelope. Use the two oblique views to resolve depth and cross-sections. Keep functional asymmetry even if the image mirrors it.
3. Compare the actual assembled mesh to the fitted reference in three level orthographic projections. Use one fixed scale and origin per model, without resizing the output to pass. For each solid body, require silhouette intersection-over-union of at least **0.85 in each view**. For each marked landmark, require horizontal and vertical error each ≤ **5% of the corresponding fitted view extent**. Compare glass boundaries as landmarks even where they do not affect the outline.
4. For sparse structures such as bicycle frames, glider wires, rotors, rails, antlers and rigging, use endpoints, centerlines and opening widths with the same 5% tolerance instead of area overlap. Identify these parts in fixtures before implementation. Check counts, placement and orientation of signature features separately. Never exclude a missing feature to pass.
5. Capture all five views before and after at identical framing, neutral lighting and fixed pose. Compare the two oblique views visually against the sheet for taper, stance, negative space and recognizable details at both gallery and gameplay size. Keep a model unchanged if it already passes. Record deviations and the reason beside the comparison.

Use straight wheels, resting suspension, lowered landing gear, closed doors and ramps, stationary rotors and hoisted sails for comparisons where applicable. Use the game’s blade counts, door sides and attachment locations when the generated angles disagree. The Hilux lamps face forward with dark backs. Check both Land Rover spares without obstructing the driver’s view.

## Closer fit

**Requested 2026-12-04, after review of the fitted fleet.** The fitted cars still read as generic: one slab body, glass in a thin strip on a shelf, small wheels, missing black trim. The town cars now take their real proportions and follow their sheets more densely. The Golf went first as a pilot (approved 2026-12-04); the other eleven cars, then the other families, followed it.

- **Real proportions.** Each town car takes its real counterpart's length, width, height, wheelbase and wheel size, from published figures. Mass, power and handling numbers stay as they were; the driving checks must still pass. This supersedes "the vehicle specs remain authoritative" above for these dimensions on the cars that are refitted. Shape is still fitted to the sheet, which runs taller than the real cars: the sheet is scaled to the real car's bounds, not the other way round.
- **Dense masks.** Each refitted car's three straight views are cut from its sheet by colour into outline, glass and black trim (bumpers, flares, strips, grille, tires), framed by the car's own bounds (end views by the body's width, mirrors left out) and stored as [fixtures](../tests/fixtures/vehicles/sheets/). The model's three views are drawn the same way, depth-buffered, painted a red the classes can't mistake. A refitted car's coarse end outline in the [targets](../tests/fixtures/vehicles/targets.ts) is read off its sheet too, since the shared one doesn't fit a narrow greenhouse on a wide body. The tools are in [scripts/vehicles/sheets](../scripts/vehicles/sheets/): `fixture.py` writes a fixture from a sheet, and `export.mjs` with `score.py` scores a model and draws a review image of where it misses (reference, model, outline and glass overlaid, black trim overlaid).
- **Acceptance per refitted car.** In each view: outline overlap at least **0.93**, glass at least **0.80**, black trim at least **0.45** (wheels left out of the trim). A squashed greenhouse must fail the glass check. The coarse checks above, the strict triangle caps and the first-person checks still apply. The 110%-of-baseline limit does not: the waist, flares, mirrors and black trim the closer fit asks for cost a few hundred triangles (the Golf's body went from 1,318 to about 1,720 of its 1,800).
- **Limits per vehicle.** Each refitted vehicle's limits are listed in [the sheets fixture](../tests/fixtures/vehicles/sheets.ts) (`closerFit`), as one number for every view or one per view (front, side, rear). A class a sheet can't show, such as glass on an open boat, is not scored. Where a car falls short of 0.93 / 0.80 / 0.45, the reason is written beside it. The F30's and the Civic's blue paint reads as glass. The Crown Victoria's black paint catches the light, and its end views are drawn wider at the roof. The pickup's black paint can't be told from its trim, and its side view is drawn in perspective. The RS6's tinted side glass reads as black. The Cayman's sheet shows its wrapped windshield through the side. The Sienna's sheet draws its tires wider than the real ones. The other families are scored on outline first. Their sheets' glass and trim are often drawn in a way a colour test can't read:
  - **Fixed-wing aircraft** are framed by their whole extents, with the spinning propeller left out.
  - **Bikes** are scored on outline, paint and black trim. Their wheels count as solid discs side on, and the masks grow by two cells before comparing, since the frames are a cell or two thick.
  - **Boats** stand on their hull's bottom and count what their rails and stays enclose.
  - **Rotorcraft, the glider, the sleigh (and its lead reindeer), the snowmobile and the plow** are scored on outline only, through `thingScores`.
  - **The heavy land vehicles and the Maluch** (`band` fits) frame their end views by the widest the vehicle is between 12% and 55% of its height, as their sheets do. Their glass isn't scored where the sheet has no rear window.
  - **The Nightcar and the Webcar** keep their own designs. Their sheets show well-known film and comic cars, and the game doesn't copy those.
  - **The wildland engine** ([wildfires](42-jobs.md#wildfires)) is an original design with no sheet: its coarse outline is traced from its own drawing's dimensions, and it's held to the coarse checks and the strict caps like the other heavy land vehicles.
- **Cutting a fixture.** `fixture.py <sheet> <id> [flags]` records its flags in the fixture, so it can be cut again the same way. The flags are:
  - **Kind:** `--bike` or `--boat` (`--faint` for a hull the shadow's own grey).
  - **Glass:** `--tint`, `--glass-sat` and `--glass-lum` for paints that pass for glass.
  - **Shapes:** `--white` for white paint near the backdrop, `--chrome` for a chrome grille, `--fin` for a roof antenna, and `--roll-bar` for sky seen through a roll bar or an open frame.
  - **The floor:** `--floor-cut`, `--reflection` and `--floor` for the floor under a car.
  - **Pale or heavy vehicles:**
    - `--light` finds the backdrop by flooding in from the border, for a white bus on the pale backdrop. `--light-floor` adds the floor seen under its body.
    - `--shadow` drops a heavy contact shadow.
    - `--tires`, `--blobs` and `--axles=A,B` find the side view's tires where the rims don't stand out. `--wheel-cols` fills spoke gaps over the wheels only.

  - **Aircraft** are cut by `air.py fixture <sheet> <id>`, which also reads sheets with all three straight views in the top row. `--silver` is for silver paint the backdrop's own grey (the TS-11): anything a fifth darker than the backdrop counts, and the floor line, drawn a tenth up the wheels, is cut away.

  Per-sheet colour settings that only the Explorer, the One Ten and the Hilux need sit in `extract.py`'s `OPTIONS`.
- **Seats and traffic.** In a narrow cab, three abreast are spaced out from the driver, a shoulder's width (0.36 m) apart. A traffic car stands on the road under its axles, not under its nose and tail ([spec 06](06-living-town.md)). A long body over a humped bridge's crest otherwise sits above the deck.
- **What the builder gains.** The body's side can lean in above its widest line (tumblehome), the side glass's frame and roof rail can be thinner, bumpers sit at the sheet's heights, black arch flares and side strips are drawn where the car has them, the sills can stand above the underbody, the C-pillar can slant across the side glass, a sail under the A-pillar can carry door mirrors, and black panels can sit under the bumpers. Each is opt-in per shape, so cars not yet refitted keep their look.

## Close-up cars

A car near the camera is drawn better than the ones in traffic: shiny paint and glass on every car, and a detailed body on those built for it. Traffic farther off keeps the models above, so the town costs what it did.

### Paint and glass

- **Which cars.** Every car built from the shapes above, in its own paint, at every graphics level. Burnt-out cars are matte soot.
- **Reflections.** Paint and glass reflect the sky and a line of trees round the horizon, worked out in the shader from the direction alone: no picture of the surroundings, no extra pass and no extra draw calls. The tree line slides along the car as it moves. Seen edge-on they reflect strongly; face-on, paint hardly at all and glass about a quarter.
- **The sky they reflect is the game's.** It takes the horizon's color, a deeper blue overhead in clear weather and gray under cloud, so a car dims with the evening and doesn't glow at night.
- **Paint looks deep.** Its color is a little richer face-on and darker as it turns away, with a tight highlight from the sun. Bumpers, trim, tires, lamps and plates stay as they were.
- **Marked by vertex.** A painted vertex has 64 added to its depth layer, as glass has 128 ([snow on vehicles](48-seasons.md#snow-on-vehicles)). The shader takes the flags off before it uses the layer. Black plastic is never marked, so a black car's paint shines and its bumpers don't.
- **Snow covers it.** Where snow lies there's no reflection.
- **Finishes.** A garage can change a car's [finish](21-garage.md#wheels-stripes-plates-and-finishes) to metallic, pearl, matte or chrome: one number per car, read by the same shader.

### Detailed bodies

- **When.** Within 8 body half-lengths of the camera, as with [rich models](62-models-and-motion.md#integrate-rich-on-high-and-ultra), a car with a detailed body swaps to it, and swaps back beyond 10. The body is one mesh either way, so the draw calls don't change.
- **Same car.** It keeps the plain model's size, stance, wheels, seats, lamps and glass panes, so nothing about driving, damage or the view from the seat changes. Dents and broken windows show on both.
- **Which cars.** Every car built from the [shapes above](#closer-fit), the two [rally cars](86-rally-cars.md) included, in its own paint: the compact, coupe, Golf GTI, GRP-B, Maluch, minivan, off-roader, pickup, police car, RS Wagon, sedan, sports car, SUV, wagon and WR-C, and the Nightcar. Fire engines, buses, motorcycles and others have [bodies of their own](#other-vehicles-up-close); other trucks, the cruiser and pedal bikes, the Formula cars and the Webcar keep their own builders' models. Mesozoic Mountain's cars, whose markings are painted on the plain body, keep that one.
- **One kit builds them** ([close-kit.ts](../src/world/models/close-kit.ts)). It reads the car's own profile, then sweeps one smooth wall round its plan and lays a hood, trunk, roof and glass over it. Each car adds its own lamps, grille, bumpers, trim and wheels ([close-cars.ts](../src/world/models/close-cars.ts)). The Golf came first and keeps its own body ([close-car.ts](../src/world/models/close-car.ts)).
- **What each shows up close**, against its [sheet](../docs/vehicle-references/index.html): round wheel arches; headlamps with bowls or projectors set into the nose; grilles and intakes with depth; taillights in their own colors; seals round the windows; shut lines for the doors, hood and trunk; handles, wipers, mirrors, a plate and exhausts; and wheels of its own pattern with a brake disc behind.
- **No maker's names or badges.** A plain ring or chevron stands where a badge would.
- **Reversing lamps.** Where a car's taillight has a clear lens of its own, that lens lights. On the rest the [reversing light](35-graphics.md#headlights) sits in the brake lamp.
- **Limit.** 10,000 triangles for the body and 1,500 a wheel.
- **Checked** in `tests/unit/car-paint.test.ts`, for every one: size, stance, panes, lamps, budget, room for the wheels, that no paint covers a window, and that the rally cars' tailpipes end where their flames start.

### Other vehicles up close

**Requested 2026-12-21**, after the cars: the same treatment for the vehicles that aren't built from a car's shape, one group at a time: fire engines and buses; the aircraft; the Humvee, tractor, plow and RS Tron; then the motorcycles, scooter, snowmobile, jet ski and boats. The Formula 88, truck cab, cruiser, bicycles, sailboat, hang glider, sleigh and tank keep the bodies they have.

- **The same rules as [the cars](#detailed-bodies).** At every graphics level, swapped by distance, with the plain model's size, stance, wheels, lights, moving parts and seats, no maker's names, and the same draw calls.
- **The seat.** From inside a car, truck or bus you see its plain body. An aircraft keeps its detailed one, so its windows are glass there too and clear away with the rest.
- **Mesozoic Mountain's marked trucks and tour cars** keep their plain bodies up close: the park's markings are painted on them.
- **Built on skins** ([close-skin.ts](../src/world/models/close-skin.ts)). A body is a few curved skins, a cab's wall or a fuselage, and everything on one is a flat outline laid on it: windows set in rubber, shut lines, lamps, shutters, vents and stripes. Pipes, rails and turned parts are shaded round.
- **Limit.** 14,000 triangles for a truck's, bus's or aircraft's body, 10,000 for anything smaller, and 1,500 a wheel.
- **Fire engines and buses** ([close-trucks.ts](../src/world/models/close-trucks.ts)). The pumper has roller shutters, a pump panel with gauges and valves, a ladder and a hose bed; the wildland engine a brush guard, a winch and a hose reel; the city bus a lit route sign, folding doors and its engine's louvers; the school bus its stop arm, crossing mirrors and SCHOOL BUS over both ends. The light bars, stop lights and water cannons are swapped with the body. The school bus's body starts behind its front wheel, as on its sheet, where the plain one's stands over it.
- **Humvee, plow and tractor** ([close-land.ts](../src/world/models/close-land.ts)). The Humvee has its wide hood with a vent, a slotted grille behind a guard, X-braced doors, and the gun between shields with armored glass; the plow a ribbed dump bed open on top, a sander, and a curved blade braced behind; the tractor a rounded hood and mudguards, a roll bar, and a wagon of planks with tied bales.
- **RS Tron** ([close-raid.ts](../src/world/models/close-raid.ts)). The plain body's own sections drawn through with rounded edges, in an angular grey livery with its number, and with coil-overs and wishbones in the open arches. Its windows still break.
- **Aircraft** ([close-air.ts](../src/world/models/close-air.ts) holds the kit). The Cessna, Cub, Beaver, F-16, Iskra, both C-130s, MD 500 and Apache: rounded fuselages with framed windows; airfoil wings with their ailerons, elevators and rudders cut from them on the same hinges; propellers and rotors with twisted blades, in the same disc and blur; legs with their links; intakes, nozzles and stores with depth; and frames round the windows seen from the seat. The C-130's hold stays open over its ramp. Wings span wide, so an aircraft changes at a longer distance than a car. An ejected canopy leaves the plain open cockpit.
- **Motorcycles, scooter and snowmobile** ([close-bikes.ts](../src/world/models/close-bikes.ts), [close-saddle.ts](../src/world/models/close-saddle.ts)). The dirt bike has its fork, engine, exhaust, chain and knobbed tires on wire wheels; the sport bike a full fairing with slim lamps and a smoked screen, disc brakes and cast wheels; the scooter its leg shield, floor, enclosed engine and chrome rack; the snowmobile a sculpted hood, sprung skis and a lugged track round its wheels. The rider's seat, grips and footrests are where they were. The cruiser and pedal bikes stay plain.
- **Powerboats** ([close-boats.ts](../src/world/models/close-boats.ts)). The speedboat, flybridge cruiser, bowrider, Sea Pickle and jet ski are drawn smoothly through their plain hulls' lines, so they float and sit in the water the same. The speedboat has a curved windshield, a white stripe down a crowned foredeck, a louvered hatch and two drives; the cruiser a rounded saloon with mullions, a flybridge with a wind deflector and hardtop, and a bow rail; the bowrider and Sea Pickle framed glass, molded seats and a cowled outboard; the jet ski a painted hood, stepped saddle and jet nozzle. The sailboat keeps its plain hull and gains only fittings.
- **Military paint stays flat**: the F-16, Spooky, Apache and Humvee don't reflect the sky.
- **In traffic too.** Buses and trucks are few, so those in traffic also change up close, sharing one mesh for each paint. Cars in traffic, met by the dozen, stay plain.
- **Paint shines** on the plain fire engines, buses and plow too, so they don't dull as they change.
- **Checked** in `tests/unit/close-vehicles.test.ts`: size, mounts, moving parts, budget, lamps, glass, that nothing shows through, and room for the wheels; and for the aircraft, their hinges, blades, fit to their sheets, the view from the seat and the open hold; for the bikes, the saddle and grips; and for the boats, a closed hull and a clear helm.

## Triangle and rendering limits

The table records default **body** triangles measured from `vehicleModel(specs[id])` in the working tree on 2026-12-04. Separate wheels, sails, animated assemblies and reindeer are excluded. Recheck the baseline before implementation and flag any drift.

| Mesh | Strict upper bound in triangles |
|---|---:|
| Road and tracked vehicle body, including snowmobile | 1,800 |
| Bicycle or motorcycle body | 1,200 |
| Profile-built car wheel | 300 |
| Aircraft or sleigh body | 3,000 |
| Watercraft body | 2,500 |
| Mainsail and jib combined | 200 |

Keep all stricter existing tests and the existing park-livery allowance. **Additional limit** for each default body and each complete vehicle is at most 110% of its own baseline, rounded down, subject to the strict caps above. Count every rendered instance of wheels, moving parts and all eight reindeer, even when meshes are shared. Compare like-for-like states and variants. Record total triangles and draw calls before editing.

Reshape existing sections first. Spend triangles on changes of contour, wheel openings and distinctive appendages. Use vertex colors and shared normals for surface detail. Remove hidden geometry only when it stays hidden through the full animation. The pickup has room for just seven additional body triangles under the strict cap. Reallocate existing faces before adding lamps. If a target cannot fit, bring the comparison and cost back for review.

## Reference checklist

Each ID opens its source sheet. The listed cues are required visual checks.

| Game ID and reference | Baseline body triangles | Defining features |
|---|---:|---|
| [`hatchback`](../docs/vehicle-references/hatchback-vw-golf-mk2-gti.png) | 1318 | Mk2 Golf GTI · upright three-door hatch, sloped tail, four round lamps |
| [`compact`](../docs/vehicle-references/compact-dodge-neon.png) | 1408 | 1996 Dodge Neon · arched cab-forward roof, short trunk, oval lamps |
| [`sedan`](../docs/vehicle-references/sedan-bmw-f30.png) | 1344 | BMW F30 · long hood, rear-set cabin, paired grille |
| [`police`](../docs/vehicle-references/police-ford-crown-victoria.png) | 1428 | Crown Victoria · long rear deck, push bar, roof lights |
| [`coupe`](../docs/vehicle-references/coupe-honda-civic-si.png) | 1336 | 1999 Civic Si · two-door roof arc, quarter glass, small spoiler |
| [`sport`](../docs/vehicle-references/sport-porsche-718-gt4.png) | 1356 | 718 Cayman GT4 · raised fenders, teardrop canopy, fixed wing |
| [`minivan`](../docs/vehicle-references/minivan-toyota-sienna.png) | 1280 | 2016 Sienna · sloping nose, long sliding-door glass, upright hatch |
| [`suv`](../docs/vehicle-references/suv-ford-explorer.png) | 1332 | 2017 Explorer · high square nose, dark pillars, roof rails |
| [`wagon`](../docs/vehicle-references/wagon-mercedes-s123.png) | 1390 | W123 estate · upright grille, long level roof, tall rear glass |
| [`rs6`](../docs/vehicle-references/rs6-audi-rs6-avant.png) | 1458 | C8 Avant · low roof, flared shoulders, raked hatch |
| [`rstron`](../docs/vehicle-references/audi-rs-q-e-tron-exterior.png) | 1508 | RS Q e-tron rally-raid car, added 2026-12-04 ([spec 51](51-rs-tron.md)) · open arches, roof scoop and fin, long-travel suspension; coarse trace only |
| `grpb` | 1793 | GRP-B rally coupe, added 2026-12-21 ([spec 86](86-rally-cars.md)) · short square body, box arches, air dam, full-width tail wing; no sheet, outlined from its own dimensions |
| `wrc` | 1789 | WR-C rally sedan, added 2026-12-21 ([spec 86](86-rally-cars.md)) · hood scoop, roof vent, trunk wing, mild flares; no sheet, outlined from its own dimensions |
| [`offroad`](../docs/vehicle-references/offroad-land-rover-110.png) | 1630 | 1985 One Ten · upright five-door body, flat hood spare and vertical rear spare |
| [`pickup`](../docs/vehicle-references/pickup-toyota-hilux.png) | 1792 | Marty’s Hilux · lifted stance, extended cab, open bed, four lamps over cab and two on front bar |
| [`plane`](../docs/vehicle-references/air/cessna-172.png) | 778 | Strut-braced high wing, tricycle gear |
| [`cub`](../docs/vehicle-references/air/super-cub.png) | 1020 | Slim tandem cabin, paired floats |
| [`beaver`](../docs/vehicle-references/air/beaver.png) | 1104 | Round radial cowling, broad cabin, paired floats |
| [`spooky`](../docs/vehicle-references/air/spooky.png) | 782 | The Hercules shape ([reference](../docs/vehicle-references/air/hercules.png)): high straight wing, four nacelles, tall fin, ramp; dark finish and the howitzer's asymmetric details. The plain `cargo` C-130 is gone ([cargo plane](27-cargo-plane.md)). |
| `tanker` | 782 | The same Hercules shape and reference as `spooky`, without the howitzer's mount: white, with the Cal Fire tanker's red fin, stripes and lettering (thin paint panels that don't change the outline). |
| [`glider`](../docs/vehicle-references/air/hang-glider.png) | 276 | Swept delta, kingpost, triangular control frame |
| [`gyro`](../docs/vehicle-references/air/gyrocopter.png) | 428 | Open tandem pod, pusher, mast, low tail boom |
| [`md500`](../docs/vehicle-references/air/md-500.png) | 716 | Egg canopy, slender boom, skids |
| [`apache`](../docs/vehicle-references/air/apache.png) | 678 | Stepped tandem canopy, cheek fairings, stub wings |
| [`f16`](../docs/vehicle-references/air/falcon.png) | 998 | Bubble canopy, chin intake, swept wings, single fin |
| [`jet`](../docs/vehicle-references/air/ts-11-iskra.png) | — | TS-11 Iskra (replaced the A-37B on 2026-12-07; its own new baseline) · long tandem canopy, pod-and-boom fuselage, root intakes, single nozzle under the boom, mid-mounted tailplane, no tip tanks |
| [`maluch`](../docs/vehicle-references/land/maluch.png) | 1666 | Short boxy cabin, rear vents |
| [`nightcar`](../docs/vehicle-references/land/nightcar.png) | 1380 | Long tapered nose, swept fins, central exhaust |
| [`webcar`](../docs/vehicle-references/land/webcar.png) | 1266 | Single open seat, high arches, chunky wheels, wing |
| [`bmx`](../docs/vehicle-references/land/bmx.png) | 328 | Low frame, small wheels, raised crossbar |
| [`roadBike`](../docs/vehicle-references/land/road-bike.png) | 368 | Thin tires, drop bars, high saddle |
| [`mountainBike`](../docs/vehicle-references/land/mountain-bike.png) | 328 | Sloping top tube, wide bars, thick tires |
| [`scooter`](../docs/vehicle-references/land/scooter.png) | 228 | Step-through floor, curved leg shield |
| [`dirtBike`](../docs/vehicle-references/land/dirt-bike.png) | 252 | High mudguard, slim saddle, tall fork |
| [`sportBike`](../docs/vehicle-references/land/sport-bike.png) | 252 | Full fairing, low bars, raised tail |
| [`cruiser`](../docs/vehicle-references/land/cruiser.png) | 264 | Low seat, swept bars, raked fork |
| [`humvee`](../docs/vehicle-references/land/humvee.png) | 300 | Wide square hood, low cab |
| [`tank`](../docs/vehicle-references/land/abrams.png) | 684 | Low tracked hull, angular turret outline |
| [`fireEngine`](../docs/vehicle-references/land/fire-engine.png) | 576 | Flat cab, roof ladder, side lockers |
| [`bus`](../docs/vehicle-references/land/city-bus.png) | 396 | Flat nose, continuous left windows, right doors |
| [`schoolBus`](../docs/vehicle-references/land/school-bus.png) | 360 | Projecting hood, rub rails, left stop arm |
| [`runabout`](../docs/vehicle-references/water/bowrider.png) | 683 | Open bow, split windscreen, single outboard |
| [`seaPickle`](../docs/vehicle-references/water/sea-pickle.png) | 683 | Shared bowrider hull, green finish, existing bow fixture |
| [`speedboat`](../docs/vehicle-references/water/speedboat.png) | 1195 | Long closed foredeck, aft cockpit, deep V |
| [`jetski`](../docs/vehicle-references/water/jet-ski.png) | 320 | Pointed cowl, narrow saddle, rear step |
| [`sloop`](../docs/vehicle-references/water/sailboat.png) | 516 | Single mast, two sails, fin keel |
| [`yacht`](../docs/vehicle-references/water/flybridge.png) | 620 | Stepped cabin, open upper helm, swim platform |
| [`sleigh`](../docs/vehicle-references/winter/sleigh.png) | 768 | Raised back, curled runners, two-seat bench, sack and rim lights |
| [`snowmobile`](../docs/vehicle-references/winter/snowmobile.png) | 312 | Two front skis, long saddle, single rear track |
| [`plow`](../docs/vehicle-references/winter/snowplow.png) | 400 | Angled yellow blade, high steel bed, rear spreader |

Compare the [reindeer](../docs/vehicle-references/winter/reindeer.png) separately in a standing pose. Preserve articulated legs, antlers, pale rump and bell collar. Use the [team panorama](../docs/vehicle-references/winter/team.png) for formation only. Keep the game’s traces, four pairs spaced 2 m between rows, approximately 3 m sleigh and 13.5 m full length. Verify both the detached sleigh and animated team.

## Delivery and acceptance

- [x] After approval, capture baselines and write unit tests first for reference coverage, fitted contours, landmarks, counts and budgets. Verify failures on mismatched models and on a deliberately distorted shape.
- [x] Start with the F30, Explorer, Land Rover and Hilux to exercise cabin fitting, spares and the tightest budget. Reuse the existing lofted car shells in [the model builders](../src/world/models/vehicles.ts). Finish the remaining cars, then aircraft, winter, watercraft and other land vehicles in reviewable batches.
- [x] After each batch, add browser checks using the actual rendered meshes. Check player, traffic and parked variants where supported, first-person sightlines, full steering and suspension travel, moving parts and lights. Check the floatplanes on water, the cargo ramp open, sails swung and the sleigh in flight.
- [x] Produce a comparison gallery and per-ID report with three overlap scores where applicable, landmark errors, triangle and draw-call deltas, and visual review status. All 47 IDs and the reindeer must pass or have an explicitly approved exception.
- [x] Run unit and end-to-end regression suites. Update spec 07, affected vehicle specs, the roadmap and this checklist. Keep reference PNGs and comparison tooling out of the production bundle.

## Implementation notes

The per-ID report includes the original sheet, two sets of five rest-pose views, fitted mask overlays, maximum landmark error and triangle deltas. The procedural meshes use their default paint. The offline captures omit engine lighting, translucent effects and shadows. The browser regression reads the game’s vertex buffers and compares them with the builders.

- **Contour scope.** Front and rear orthographic silhouettes are mirrored. The [targets](../tests/fixtures/vehicles/targets.ts) share end profiles for related shapes. Ground vehicles use the assembled outline. Aircraft use the first fuselage loft, ending at the hold opening on the Hercules. Boats use the primary hull. Sparse structures and selected appendages use [landmarks](../tests/fixtures/vehicles/landmarks.ts). The tests cannot establish exact agreement to the original pixels or verify every detail.
- **Fitting.** Target positions were refined during implementation where the game’s fixed tail heights, contact points or attachment locations conflicted with the illustrations. The ship hulls retain the game’s beam and draft. Interior joins can be hidden by the outer contour. Those landmarks use projected triangle edges. Mask bounds stay fixed across changes.
- **Geometry.** The minimum scored overlap is 85.34% and the largest measured landmark error is 4.98%. Across one of each default vehicle, body triangles rose from 39,819 to 40,246. Fully instanced triangles fell from 89,701 to 89,192, including optional lighting geometry. The count of drawable instances fell from 395 to 391. This measures potential mesh submissions, without counting engine batching, shadow passes or the rest of the scene.
- **Visual review.** Checked all five projections of the fleet and reindeer at thumbnail size. The Fiat, Humvee, MD 500 and A-37B retain their original main silhouettes. Cars retain their existing eye points and game dimensions. The glider’s tip drop is limited to 23 cm. The snowmobile keeps its flag. The pickup’s six lamps have dark backs. The sleigh uses the original leg pivots and traces in flight and omits the traces when detached.

The production build, type checking, lint and all 3,683 unit tests passed. The fleet check passed in Chromium and Firefox. The full Chromium run passed. During the Firefox run, both proportional touch-stick tests failed on this version and on the unchanged base commit `4e597db`. The multiplayer sound test passed on retry. The full Firefox run was still in progress at commit time.

### Rear trim and wheels · 13 December 2026

[Compare the fitted cars](../docs/model-review-2026-12-13/README.md#rear-views). On the sedan, pickup and Maluch, keep the plate against the tail above the bumper, a narrow dark edge around each rear lens and the light faces clear of the body. Close the gap above the sedan valance and stop the Maluch side stripe between the wheel arches. Keep the existing silhouette targets, wheel mounts and suspension travel. With spokes, both sides of the wheel have a recessed dish, a raised rim and a distinct tire shoulder within one shared mesh under 300 triangles.

### Civilian exteriors · 13 December 2026

The [exterior review](../docs/model-review-2026-12-13/README.md#civilian-exteriors) compares default assemblies. Check that the pedal bike rims close against both tire shoulders, sport bike wheels have open spokes, bus lenses show with brakes off, the runabout trim follows the gunwale and floatplane highlights retain their hue. The MD 500 door posts remain solid while the bubble carries the seat-view glass flag. The checks in `civilian-exteriors.test.ts` include the assembled triangle and draw limits.

### Traffic suspension · 13 December 2026

Keep road pitch and heading on each wheel, remove the additional body pitch and roll from the wheel mounts, and bound the combined load by the available fender clearance. Check the hubs against the road plane to within 1 cm, even while braking in a turn. Use each model’s steering flags for remote rides. Return the mainsail and jib to the boom angles after luffing ends, even if the boom is stationary. [See the comparison](../docs/model-review-2026-12-13/README.md#traffic-suspension-and-exterior-motion).

## Reproducing the review

Run from the project root with the project’s Node dependencies and Python with NumPy and Pillow. These scripts are offline development tools. The baseline renders, bounds and triangle counts are frozen.

```sh
npx vitest run tests/unit/vehicle-silhouettes.test.ts tests/unit/models.test.ts
node scripts/vehicles/export.mjs | python3 scripts/vehicles/gallery.py after
node scripts/vehicles/measure.mjs --masks | python3 scripts/vehicles/report.py
npm run build
npx playwright test 50-vehicle-silhouettes
```

The development gallery accepts `?only=spooky&ramp=open`, `?only=sloop&sail=25`, `?only=pickup&rise=full&steer=30` and `?only=offroad&view=eye`. The production game and comparison gallery use the same procedural geometry.

### Front lighting · 14 December

The Maluch, sedan and pickup have recessed, split reflectors inside a dark seal and a sloping silver lip. Lit inserts overlap the glass, clear the divider and remain inside the seal. The [sedan](../docs/model-review-2026-12-13/index.html#craft-sedan) has five blades per grille opening. Below the bumper, a low central intake sits between two higher openings with passive fog lenses. Return their edges into the painted nose and keep each lens on the slope of its opening. The sedan body including this trim stays within 1,600 triangles. Keep the lamp centers, running-light switching, collision dimensions and wheel travel. Each body stays in one draw below 1,800 triangles.

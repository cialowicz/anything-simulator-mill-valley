# Roadmap

## Completed

- [Project scaffold and build pipeline](specs/00-project-scaffold.md) — Local PlayCanvas development, unit tests, static builds, and browser tests.
- [Initial gameplay build](specs/01-browser-prototype.md) — Explore the block on foot or by car, race the pickup, and fly and land at the airstrip.
- [Walk up and take the wheel](specs/02-vehicle-switching.md) — Drive eleven independently parked ground vehicles and fly either aircraft. The build includes all thirteen textured models.
- [Mill Valley map](specs/03-mill-valley-map.md) — Real OpenStreetMap streets, trails, and buildings on real elevation data, with graded roads, bridges, the Old Railroad Grade time trial, and Richardson Bay Airfield.
- [Driving physics](specs/04-driving-physics.md) — Rigid-body cars with sprung wheels, center of gravity, weight transfer, tire slip, handbrake drifts, and surface grip.
- [Flight](specs/05-flight.md) — Lift, drag, stalls, and thrust, with mouse-aim steering, tail-strike protection, and landing and crash rules.
- [A living town](specs/06-living-town.md) — NPC traffic that follows lanes and yields, pedestrians who dodge, pattern and sightseeing airplanes, and sailboats.
- [Low-poly look](specs/07-low-poly-look.md) — Every model generated in code, flat-shaded with gradients and no textures, plus a dev model gallery.
- [Health, bailing out, and carjacking](specs/08-player-and-carjacking.md) — Health and knockouts, tuck-and-roll and ragdoll bail-outs, taking cars from traffic, cautious, bold, and reckless drivers, jointed walk, run, and jump animation, and yoke-style, gentler mouse flying.

- [Settings](specs/09-settings.md) — Low, Medium and High graphics, traffic on or off, mouse sensitivity, yoke-style flying, volume and time of day, applied at once and remembered by the browser.
- [Sound](specs/10-sound.md) — Synthesized engines with a five-speed gearbox, tire squeal and crunch, wind, propeller and jet, horns, crash thumps, footsteps, honking NPC drivers and passing traffic.
- [Traffic lights and stop signs](specs/11-traffic-control.md) — Mill Valley's real signals and stop signs from OpenStreetMap, plus stops where side streets meet bigger roads. NPC drivers obey them in their own style.
- [Day and night](specs/12-day-and-night.md) — A 24-minute day with a moving sun, sunset colors, stars, lit windows, streetlights, headlights, and a marine layer mornings and evenings.
- [Directions](specs/13-navigation.md) — A* routes along streets or trails to any place, turn-by-turn calls, the route on the minimap, and a big map on Tab.
- [Car damage](specs/14-car-damage.md) — Condition lost in crashes, dents where you hit, steam, then smoke and lost power, a wrecked engine, and Delete to tow it back.
- [Animals](specs/15-animals.md) — Dogs on leashes with a quarter of the townspeople, grazing deer herds with fawns, coyote packs and mountain lions that hunt a player on foot, all knocked over by cars. NPC traffic keeps off the airfield.
- [Your character](specs/16-character.md) — A character creator for name, body, hair, facial hair, glasses and clothes, saved in the browser, plus the real barbers and clothes shops around town for a restyle.
- [Bicycles and motorcycles](specs/17-bikes.md) — A BMX, road bike, mountain bike, scooter, dirt bike, sport bike and cruiser to ride, with leaning, a seated rider, traction control, and townspeople riding in traffic and on trails.
- [Weapons](specs/18-weapons.md) — A bat, pistol, shotgun and rifle on foot, with magazines, reloads, a shoulder camera and rifle scope. Anything can be hit as a cartoon knockout: people fall and get up, crowds scatter, cars stall and smoke, and coyotes and mountain lions fade away.
- [The story](specs/22-story.md) — "The Night Things": six townspeople with scripted conversations give nine missions, from scouting monster sightings and collecting slime samples to defending Tam Valley Elementary and destroying the nest on Mt. Tamalpais; plus discoveries, golden acorns, first-aid kits, a journal and saved progress.
- [Real building heights](specs/03-mill-valley-map.md) — 90% of buildings take their height from Microsoft's imagery-based building footprints, with roof rises and eaves to match; every fast-travel place now has a car parked nearby.
- [LiDAR roofs](specs/03-mill-valley-map.md) — About a third of buildings get their real roof (flat, gable or hip, with its eaves, rise and ridge direction) fitted to USGS LiDAR points.
- [Garages and car weapons](specs/21-garage.md) — Mill Valley's real repair shops, tire shops and car dealers are garages: stop on the pad to repair and reload, and fit twin machine guns or a rocket pod, a ram plate, armor plates and paint, all free.
- [Detailed buildings](specs/07-low-poly-look.md) — Close up, houses get gable and hip roofs with eaves (crossing gables on L and T shapes), framed windows with sills and shutters, front doors with steps and porch roofs facing the street, trim and chimneys; shops get storefronts, awnings, sign bands, parapets and rooftop units.
- [Smoother terrain](specs/03-mill-valley-map.md) — A 5 m terrain grid from finer elevation tiles, lightly blurred, with smoother road profiles, so cars drive the hills without scraping.
- [Water, weather and diving](specs/20-water.md) — Changing weather with wind, storms and rain; a wave-shaded Richardson Bay with ripples, shore foam and flowing creeks; a deepened bay floor with reefs, kelp, a sunken sailboat and sea life; diving with a breath bar; vehicles that sink and drivers who must get out.
- [Monsters](specs/19-monsters.md) — Zombie packs, night runners, brutes and splitting slimes beyond the safe areas of downtown, the airfield and Tam Valley Elementary, each with its own strengths and weaknesses, glowing eyes at night, groans, and a warning when they're near.
- Bridges and grip — Bridge decks meet their roads without a step and lift clear in the middle, with low railings; cars have 30% more grip.
- Fixes — Tam Valley Elementary as a fast-travel spot; firmer shocks on the trucks and SUV; roads cut exactly along the terrain so hills never poke through; each frame advances the game, which ends the shudder at speed on 120 Hz screens.
- Polish — Ragdolls settle flat and no limb sinks into the ground. A side-view check of the walk, run and jump. The Firefox browser tests are confirmed to draw on the GPU.
- [Modeled engines](specs/10-sound.md) — Engines built from cylinder firing pulses through an exhaust pipe in an AudioWorklet: a Maluch twin, inline fours, a burbling cross-plane V8, motorcycle singles, a sport-bike four and a V-twin cruiser, with clutch slip, shift cuts, a rev limiter, overrun pops and passing traffic on the same model.
- [Recorded sounds](specs/10-sound.md#recorded-sounds) — CC0 recordings for the pistol, shotgun, rifle and car machine guns (The Free Firearm Sound Library), the rocket burst, bat hits, crashes, and hard or soft footsteps by surface, with random variants and pitch, about 1 MB in all.
- [Activities](specs/24-activities.md) — Four time trials on real roads (Miller Avenue, Panoramic Highway, Camino Alto and the Blithedale Ridge fire road) with gold, silver and bronze times from each route's bends, finding Maya's runaway dog Biscuit by his barking, pizza delivery shifts for Chef Gio at D'Angelos with a timer and stars, and photos of Mt. Tamalpais, Richardson Bay and downtown from the town's peaks and lookouts, kept in a journal album.
- [Real trees and parks](specs/23-parks-and-trees.md) — 280,000 trees and 120,000 shrubs found in the USGS LiDAR scan, each at its real spot, height and spread, as redwoods, oaks, bay laurels and eucalyptus, with single-crown stand-ins in the distance. The town's 110 mapped sports pitches drawn with their lines, nets, hoops, goals and backstops, 23 playgrounds filled with equipment, and park benches and picnic tables, all solid.
- [Your car, and vehicles that go home](specs/25-your-car.md) — A vehicle you leave goes back to its parking spot, repaired, once you can't see it or its spot, and cars taken from traffic go back to traffic. Make any car or bike yours at a garage or from the pause menu; it waits at the start and the browser remembers it.
- [Over the hill to the coast](specs/03-mill-valley-map.md) — The map grows to 17.8 × 9.7 km: west over Mt. Tamalpais to Stinson Beach and the Pacific, south to Muir Beach, east across Richardson Bay to Sausalito, each town a fast-travel spot with a car waiting and a safe area. The [Pacific](specs/20-water.md#the-pacific) rolls in a long swell that breaks into surf on open beaches, while Bolinas Lagoon and the bay stay sheltered.
- [Stinson Beach Airport](specs/03-mill-valley-map.md#grading-an-airfield-into-the-hills) — A Shelter Cove-style 900 m coastal runway (14/32) between Stinson Beach's park and the surf, carved into the real terrain with a fitted grade and cut and fill slopes out to the natural ground, with an apron, hangar, Cessna, Airport Road up to Shoreline Highway, and fast travel. Landings count on either runway.
- [Street furniture and bushes](specs/26-street-furniture.md) — Streetlights, stop signs, signal poles and the shops' and garages' signs are solid: a slow bump stops you, a fast hit knocks them flat (they stand back up out of sight). Bushes rustle as you push through. Parked cars and bikes no longer start in a bush, and A/D work the rudder in the air.
- [The cargo plane and the parachute](specs/27-cargo-plane.md) — A four-turboprop C-130 Hercules on the Richardson Bay apron: lower its ramp with B, drive a car or bike into the hold, fly it anywhere and drive it out, or jump out the back in flight and float down under a parachute while the empty plane flies on.
- [Parked cars](specs/28-parked-cars.md) — About 3,000 cars parked around town, half on the shoulder of residential streets and in driveways, in every model and twelve colors (never the same model and color close together), drawn as scenery and turning into real cars you can take when you're near.
- [Police](specs/29-police.md) — Black-and-white cruisers with red-and-blue light bars on patrol in traffic and parked at the Mill Valley Police Department, two officers on duty at its door, and officers in uniform walking downtown. Take a cruiser and L runs its lights and siren.
- [US units](specs/13-navigation.md#units-on-screen) — Speeds in mph; distances in feet under a tenth of a mile and miles beyond; altitude, height above the sea and depth in feet; climb in feet per minute.
- [Wanted and jail](specs/32-wanted.md) — Cops who see you going 75% over the limit pull you over; carjacking, hitting people or attacking the police in their sight starts a chase. Real cruisers follow the roads to you, escalate (more cruisers, a roadblock, then ramming) and never shoot. Hide for 20 s to lose them, or get busted and spend a minute in the barred cell at the station.
- [Steadier handling](specs/04-driving-physics.md) — Every vehicle has a cornering rating (sports car 1.0 g, hot hatch 0.95 g, SUV 0.8 g…) that full steering holds at any speed: the front tires' slip is limited, stability control keeps the rear planted, and A/D ease in more gently at speed. With Ackermann geometry, traction control and grippier rear tires, full lock no longer spins them, but there's still a little skidding for fun: a squeal turning in hard, slides on dirt and grass, and power slides in the sports car, coupe and police cruiser. Bikes stay upright through turns without wobbling, and lean by their path ([bikes](specs/17-bikes.md)). Airplanes skid steadily on full rudder and settle level when it's released ([flight](specs/05-flight.md)).
- [Sound in space](specs/10-sound.md#sound-in-space) — Town sounds placed ahead, behind, above or below with HRTF panning; Doppler on passing cars and a new drone from the pattern airplanes; street and canyon echoes from impulse responses made in code, blended by the buildings and hillsides around you.
- [Recorded engines, cries and crashes](specs/10-sound.md) — The Cessna plays a real Cessna 172 cruise loop at its engine's RPM, the C-130 four detuned, offset turboprop loops across its wings, and the A-37 a jet turbine. Crashes layer metal, glass and falling debris over a low thud. Townspeople cry out, dogs bark and yelp, deer snort, coyotes snarl and howl at night, the mountain lion snarls, and zombies, brutes and slimes groan, roar and squelch, all from CC0 and public-domain recordings. Bicycles tick their freewheel and ring a real bell; motorcycles rev quicker and rawer with valve clatter.
- [Playing on the home network](specs/00-project-scaffold.md#playing-on-the-home-network) — `npm run lan` serves the game over HTTPS to iPads on the Wi-Fi, with a setup page to trust its certificate; [Play and Pause on touch screens](specs/30-touch-controls.md) without mouse capture; and a `?stats` overlay with the frame rate, slowest frame and draw calls.
- [Touch controls](specs/30-touch-controls.md#the-layout) — like Minecraft on the iPad: a movement stick, drag to look, buttons that change on foot, in cars and planes, a ☰ options menu and a ⋯ actions menu; prompts name buttons instead of keys.
- [The lobby](specs/31-multiplayer.md) — With `npm run lan`, Join game opens a lobby of up to 12 players: names, a host who picks Co-op, Deathmatch or Capture the flag and the arena, Red and Blue teams, Ready, Start and End game, a chat, and seats kept for 60 s through a dropped connection.
- [In the town together](specs/31-multiplayer.md#in-the-town-together) — Everyone who has joined the lobby sees the others in their town, 15 updates a second blended smoothly: walking, swimming, under a parachute, riding bikes, driving and flying, with name tags in their colors, dots on the minimap and big map, chat in the game on Enter or T, and Go to beside each player in the lobby.
- [Holding weapons right](specs/33-animation.md) — Both hands on every weapon by arm IK: the pistol out in front, the shotgun and rifle shouldered with the left shoulder leading, the bat over the shoulder and swung two-handed from right to left; the gun follows your aim and recoil, and its flash starts at the muzzle. Poses crossfade instead of snapping, and people idle loosely, shift their weight, glance around, step sideways when strafing and lead turns with the head.
- [Motion from clips](specs/33-animation.md#motion-from-clips-phase-2) — Walking, jogging, sprinting, jumping, swimming and zombie shambling play CC0 animation clips from Quaternius' Universal Animation Library, retargeted onto our people by a script: blended by speed and kept in step, with feet planted on the ground, the front crawl at the surface and treading water when still.
- [Animals that move like animals](specs/15-animals.md#models-and-motion) — Knees and hocks, feet planted on the ground by a gait planner and reached by IK, so nothing slides; a four-beat walk, a trot, a gallop and a deer's bound that blend by speed; grazing deer with heads down and white tails up as they flee, coyotes carrying their heads low, a crouching, tail-flicking lion that stretches out to pounce, dogs that wag, sniff and sit, knocked-over animals that lie loose and roll back up; and leashes held in the owner's hand, sagging when slack.
- [People with more character](specs/33-animation.md#models-phase-4) — Hips and a chest that turn against each other (the clips re-baked to match), faces with eyes, pupils, brows, ears and a mouth, mitten hands with thumbs, shoes with soles and toe caps; T-shirts, long sleeves, tank tops, hoodies and open jackets, pants, shorts and skirts, beanies and sun hats, and backpacks, in the creator and on townspeople, plus seniors with gray hair and a slight stoop.
- [Townspeople who react](specs/33-animation.md#interactions-phase-5) — People turn their heads to watch you and some wave; story characters turn to face you, wave, and gesture as you talk; a gun pointed at someone holds them up (hands raised, or cowering for children and seniors) until they run; carjacked drivers are dragged out onto the road; the knocked-over get up smoothly; and townspeople stop to sit on park benches for a while.
- [Smooth flying over the ocean](specs/06-living-town.md#traffic) — Flying out over the Pacific or the open bay no longer drops the frame rate to single digits. Far from every road, each NPC car and pedestrian used to search the whole road network for a respawn spot every step; now one search per step is shared and the rest wait. Flying over town also runs about twice as fast.
- [README and player's guide](docs/how-to-play.md) — A new README with screenshots of driving, flying, the C-130 and parachute, zombies at dusk, the police, diving and the surf, plus a player's guide covering every vehicle, weapon, monster, mission, activity and key.
- [Solid where it's drawn](specs/23-parks-and-trees.md#trees-from-the-scan) — Cars and people stop at what they see: tree trunks (each bay laurel stem too) are measured from the drawn tree; park equipment, benches, props and poles get circles and turned boxes fitted to their models; car footprints fill out their corners; the airfields' hangars, towers, pumps and windsocks and the race gates are solid; and streetlights and signs on hills, which were passable, now stand solid.
- [No flicker](specs/07-low-poly-look.md) — Roads, windows, trim and paint stop z-fighting, with camera-relative projection, depth layers and a 0.3 m third-person near plane. Bay water fades clear at the waterline and wins near ties with the shore.
- [Riding together](specs/31-multiplayer.md#riding-together) — In multiplayer, walk up to a car someone else is driving and ride along: SUVs, sedans and hatchbacks seat 5, the minivan 7, the pickup 3, the sports car and A-37 2, the Cessna 4, the C-130 12 (and you can jump from its open ramp), with pillion seats on motorcycles. Whoever joined first keeps a contested seat.
- [Audi RS 6 Avant](specs/04-driving-physics.md) — A 441 kW twin-turbo V8 estate with all-wheel drive that corners at 0.98 g and seats five. One waits downtown, and they turn up in traffic and parked around town.
- [Drivetrains and reverse](specs/04-driving-physics.md) — Front drive pushes a little wide on the throttle, rear drive tucks in a little, and all-wheel drive stays neutral and grips far better on dirt and steep hills. Reverse is twice as brisk, up to 20 mph. The C-130's chase camera pulls back to 40 m, outside the airplane.
- [Smooth roads](specs/03-mill-valley-map.md#world-layout) — Roads are graded whole through their junctions and footpath crossings, bigger roads first so side streets meet them without humps, with a final evening-out pass and heights stored to 1.25 cm: humps and dips over 10 cm on main roads drop from 8% of the road to under 0.5%. Slip roads are graded too, and steering turns in a little quicker in cars.
- [Traffic that follows the rules](specs/06-living-town.md#traffic) — Real lane counts and posted speed limits from OpenStreetMap, with wider multi-lane roads and lane lines painted to match, and reversed one-way streets the right way round. Drivers get into the left lane to turn left and the right lane to turn right, merge only into a gap, pass stalled cars, wait for oncoming traffic before turning left, give way to cross traffic at stop signs and unsigned junctions (first come, first served, then yield to the right), turn right on red after stopping, and wait their turn to merge. Fixes: traffic no longer jams for good downtown behind your parked cars (drivers go round an empty one and route around blocked streets), a swerving driver mid-turn no longer drifts off sideways, cars no longer rear-end each other round tight corners, and a one-way dead end sends a car back to traffic instead of teleporting it.
- [One time of day](specs/31-multiplayer.md#one-time-of-day) — In the lobby, the server keeps one town clock and weather schedule for everyone, the host's Time of day and Weather settings apply to all (announced in the chat), and the first player in brings their own clock so the sky doesn't jump.
- [Bail out and new keys](specs/05-flight.md) — E bails out of any airplane in flight and E again opens the parachute; R reloads, and Delete (Backspace) resets.
- [Aircraft lights](specs/05-flight.md#lights) — Red and green wingtip lights and a white tail light, a flashing red beacon and double-flashing white strobes in the air on every aircraft, with night halos that show airplanes from across town.

## In progress

Building in phases, with a check-in after each:

1. ~~Airfield off-limits to traffic, dogs and wild animals.~~ Done.
2. ~~Character creator, and barber shops to change your look.~~ Done, plus bicycles and motorcycles.
3. ~~Weapons: bat, pistol, shotgun and rifle. Anything can be hit, as cartoon knockouts with no gore.~~ Done.
4. ~~Zombies in slow packs, and other monsters outside the core areas.~~ Done.
5. ~~Flowing water that reacts to weather and movement, swimming and diving with things to see underwater, and drowning in a sunk vehicle.~~ Done.
6. ~~Repair shops that add guns, rockets and ram plates to cars.~~ Done.
7. ~~Goals: discoveries, items, missions, scripted NPC conversations, and a plot to protect the town from the monsters.~~ Done.

Better sound, in phases with a check-in after each:

1. ~~Modeled engines.~~ Done.
2. ~~Recorded CC0 samples for gunshots, explosions, impacts and footsteps by surface.~~ Done.
3. ~~3D sound: HRTF panning, reverb from code-made impulse responses, and Doppler for passing cars and planes.~~ Done.
4. ~~Recorded airplane engines, voices for townspeople, animals and monsters, heavier crashes, bicycle freewheel and bell, rawer motorcycles.~~ Done.

Vehicles, the coast and the police, in phases with a check-in after each:

1. ~~Vehicles go home once out of sight; make any car or bike yours (garage or pause menu).~~ Done.
2. ~~A bigger map: west past Mt. Tam to Stinson Beach and the coast, south to Muir Beach, southeast to Sausalito. The Pacific with swell and surf.~~ Done.
3. ~~A Shelter Cove-style airport at Stinson Beach, its runway graded into the hills behind the beach.~~ Done.
4. ~~A four-propeller cargo plane: a rear ramp to drive a car or bike in and out, and a parachute to jump out the open ramp.~~ Done, with solid, knockable street furniture, rustling bushes, the rudder on A/D, no cars spawning in bushes, and parked cars around town.
5. ~~Police cars in traffic and at the Mill Valley Police Department, drivable with lights and siren, and officers on foot.~~ Done.
6. ~~Wanted and jail. A cop who sees you going 75% over the limit says "Pull over!": stop within 5 s for a warning, or it's a chase. Carjacking, attacking police or hitting townspeople in a cop's sight start a chase at once. Chases escalate (more cars at 30 s, roadblocks at 60 s, ramming at 90 s); nobody shoots. Caught = kept stopped beside a cop for 3 s; escape = out of sight for 20 s. Jail is a cell at the station with a 1-minute countdown; your car goes home, an activity in progress ends. No chases in the air.~~ Done.
7. Recruit up to 2 officers at the station who follow you, ride along and fight monsters (they leave if you're busted), and a sergeant's missions: Getaway, Escort and Roadblock.

Playing together on the home network, in phases with a check-in after each:

0. ~~HTTPS on the home network (`npm run lan`), Play on touch screens, and a frame-stats overlay, to try the game on the iPads.~~ Done; next is trying it on the iPads.
1. ~~Touch controls laid out like Minecraft on the iPad: a movement stick bottom left, drag anywhere else to look, and buttons bottom right that follow what you're doing; a ☰ options menu (map, journal, chat, sound, pause), and a ⋯ actions menu (view, reset, horn, lights and siren, ramp, photo, end activity, weapons).~~ Done. Settings and the lobby stay in the Pause menu. There's no headlight switch in the game yet (lamps come on at night).
2. The town's NPC systems (traffic, people, animals, sea life, parked cars, monsters, air traffic, signals, police) step for a list of players rather than one, with single-player unchanged.
3. A server on the Mac:
   - ~~The server and the lobby: Join game, names, the host, game type and arena, teams, ready, start and end, and chat.~~ Done.
   - ~~Other players walking, riding, driving and flying in your town, with name tags, on the map, chat in the game, and Go to a player.~~ Done.
   - One shared town run on the server (traffic, people, animals, parked cars), and claiming vehicles.
4. Deathmatch and capture the flag in arenas near the spawn areas, with vehicles allowed.
5. Co-op missions with one shared party save.

Characters, animation and interactions, in phases with a check-in after each:

1. ~~Holding things right: arm IK onto each weapon's grips, the weapon in the hand, aim and recoil, crossfades between poses, and a looser idle, walk and turn.~~ Done.
2. ~~Motion from clips: walk, run, jump, swim and zombie clips from Quaternius' CC0 Universal Animation Library 1 and 2, baked onto our jointed rig by a script.~~ Done; strafing and the idle stay procedural, since the packs have no strafe and their idles stand like fighters.
3. ~~Animals: knees and hocks, feet planted by a gait planner and reached by IK, blended walk, trot, gallop and bound, grazing, sniffing, sitting, stalking and pouncing, loose knockdowns, and leashes held in the owner's hand with sag.~~ Done; the CC0 animal packs only come as FBX without deer, coyotes or lions, so animals move procedurally.
4. ~~Models: hips and chest that twist apart, hands and feet with shape, faces, and more variety among townspeople.~~ Done.
5. ~~Interactions: townspeople notice you and wave, story characters face you and gesture as they talk, people put their hands up or cower at gunpoint, carjacked drivers are dragged out, and people sit on park benches.~~ Done.

## Ideas for next time

- A radio with code-made music.
- Collectibles at real landmarks that unlock vehicles and paint colors.
- More challenges: precision landings and a downhill run.
- A parachute, mountain bikes for the fire roads, and sailing.
- Building interiors and shop signs downtown.
- Gamepad and touch controls.


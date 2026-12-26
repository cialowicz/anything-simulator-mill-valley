# Military vehicles

**Status** — Approved; building in phases ([military plan](../ROADMAP.md)): the Humvee and the tank (phase 4), the Apache (phase 5), the F-16 (phase 6)

Armed vehicles parked at [Bolinas Mesa Air Base](38-military-base.md), with a few more at Richardson Bay Airfield and the Mill Valley Police Department. Each carries its weapon on a turret that swings to wherever you look, and fires with a click. Hits are cartoon knockouts as with every other weapon ([weapons](18-weapons.md)), and shells explode through the [explosions](36-explosions.md) system.

## The vehicles

| | Humvee | M1 Abrams tank |
| --- | --- | --- |
| Size | 4.84 × 2.3 m, 1.9 m to the roof | 7.9 × 3.66 m hull, 2.44 m to the turret roof, its gun reaching 2.2 m past the hull's nose |
| Weight and power | 2.6 t, 161 kW, four-wheel drive | 40 t, 1.265 MW, tracks |
| Top speed | 31 m/s (70 mph) | 19 m/s (42 mph) |
| Off road | [Knobby tires](../docs/dynamics-lab/rotation.md#long-travel-trucks-and-utility-vehicles) with 1.45× grip on dirt, grass and mud | Tracks: 1.5× grip on dirt, grass and mud |
| Seats | 4 | 4 |
| Toughness ([explosions](36-explosions.md#toughness)) | 700 points: it takes two RPG rockets or tank shells before it burns | 6000 points: near indestructible, about 13 RPG rockets or 15 shells |
| Weapon | M249 light machine gun on a ring on the roof | 120 mm cannon in a turret |
| Paint | Olive drab | Desert tan |

## Driving

- **The Humvee** drives like any car or truck ([driving physics](04-driving-physics.md)): it steers its front wheels, and corners and climbs like the off-roader.
- **The tank steers its tracks.** It has no steered wheels: **A** and **D** turn the hull left and right, at up to 0.7 rad/s standing still (it pivots in place) and easing to 0.45 rad/s at speed. **A** always swings the nose left, going forward or back. While turning, its tracks grip 60% less, so the hull can scrub round. **W** and **S** drive and reverse as in a car, and **Space** brakes.

## Crushing things

- **The tank drives over smaller vehicles.** Moving faster than 1 m/s, it drives over any vehicle of 3 t or less (every car, pickup, SUV and motorcycle, and the Humvee) instead of stopping against it: the moment it touches one, that vehicle is flattened (drawn at 35% of its height) and wrecked, but not set alight; a townsperson's driver gets out and runs. The tank keeps going over what's left. Buses, the fire engine and other tanks it doesn't drive over: it pushes them by mass as any crash does ([car damage](14-car-damage.md#condition)), so a bus standing in its way is thrown out of traffic and shoved ahead of it. In a shared town, the car is flattened for everyone. A wrecked car of yours stays flat until it's towed or repaired.
- **It knocks trees down.** Trees just ahead of it as it moves (just behind it, backing up) fall the way it's going, as when Mr. Hangreen fells them, so it drives on through.

## The turret

- **Where you look is where it points.** The turret swings toward the camera's crosshair: the point where a line from the camera through the middle of the screen first meets something, or 500 m out. It turns at its slew rate and raises its gun within its elevation limits, so the tank's heavy turret lags behind a quick look. The turret's yaw is measured from the hull, so it turns with the hull and stays on target only as fast as it can slew.
- **A crosshair** marks the middle of the screen while you drive one, and the weapon panel shows the weapon (with **Reloading…** while the cannon reloads). Where the crosshair is past what the gun can swing to (beyond its yaw limits either side, or above or below its elevation), it turns into a **red X**: the gun stops at its limit, and still fires from there. This goes for every vehicle gun the crosshair aims: the Humvee's, the tank's, the Apache's chin gun and the AC-130's howitzer, flying it or from the gunner's seat.
- **The gunner's view.** Behind the vehicle (not in first person), the chase camera looks along your aim instead of at the vehicle: from behind and above, through a point 1.8 m over its roof, with the camera 3.4 m farther back than the vehicle is long. The crosshair's line of sight passes over the vehicle, which shows below it, so you can aim at things far away without the vehicle in the way. The look's pitch stops at 20° down and 34° up, as far as the view goes.
- **Ammunition never runs out.**
- **The gunner's seat.** A gun can be manned from a seat other than the driver's: the [Sea Pickle](49-the-tide-things.md#dees-boat)'s M249, from the seat beside the helm. In co-op a friend riding there aims it where they look and fires it with a click, from its muzzle, as the driver would; the turret follows their aim on the driver's screen (it's sent in their seat's pose) and the driver's clicks don't fire it. Alone, or with that seat empty, the driver aims and fires it as usual. Its gun dips to 25° down, to reach the water by the bow.

| Weapon | Slew | Elevation | Fire | Damage | Range | Spread |
| --- | --- | --- | --- | --- | --- | --- |
| M249 light machine gun | 3 rad/s | −10° to +45° | Hold to fire, one bullet every 0.075 s | 12 per bullet, as the car's machine guns ([garage](21-garage.md)) | 300 m | 1° |
| 120 mm cannon | 0.7 rad/s | −8° to +20° | One shell, then 4 s to reload | A blast 9 m in radius: 400 at the center, a 14 m/s shove, enough to blow up any car at once; three shells blow up a Humvee | 1500 m | 0 |

- **Shells** leave the muzzle at 300 m/s along the gun and fly straight until they hit something or reach 1500 m, then burst in a fireball as big as a vehicle's explosion. The firing kicks the tank back a little, and the boom carries across town.

## Sounds

Recorded (credited in [ASSET_CREDITS.md](../public/ASSET_CREDITS.md)), over synthesized layers that stand in until they load:

| Sound | Recording | How it plays |
| --- | --- | --- |
| Humvee engine | A V8 diesel idling at 640 RPM, a loop of ten turns | From as recorded at idle up to 1.85× at the 3400 RPM redline, louder with the gas down, over a quiet synthesized diesel. The fire engine and the buses play it too |
| Tank engine | An M1 Abrams's gas turbine idling (US Army) | Its whine climbs to 1.45× at the redline, a little more with the gas down, over a low synthesized rumble |
| Machine gun | A full-power 7.62 mm rifle report with its long tail, pitched down | Every round, with a low thump; the tails run together into a roar |
| Cannon | A tank firing, and a US Army cannon | A deep boom you feel under the recording |
| Shell bursting | A tank exploding, and US Army artillery | A deep rumble and roar under the recording, heard 500 m away |
| Apache chain gun | A 25 mm chain gun's round (US Marines) | Every round, with a thump |
| F-16 Vulcan | An M61A2 firing on an F-35, looped, and the end of its burst | The burst as recorded while the click is held, over a quieter synthesized 100 Hz buzz (its six barrels' rate); the burst's end and echo when you let go |
| Apache rotor | A UH-1 Huey hovering overhead, looped | Its blades booming at full rotor speed, slower as the rotor winds up, under a synthesized four-blade buzz |
| Hydra rockets and Sidewinders | An M142 HIMARS rocket and a Hellfire missile launching (US Army) | Each launch, the rockets a little higher, over a low thump |
| Explosions | US military blasts, and an explosion with falling debris | A rocket's burst, or a vehicle blowing up with a long roar under it ([explosions](36-explosions.md)) |
| Sidewinder seeker | Synthesized | A low growl around 400 Hz while locking, a steady high tone at 1600 Hz once locked |
| Turret motor | Synthesized: a buzzing saw through a resonant filter | While the turret turns: the tank's hydraulics hum around 120 Hz, the Apache's electric chin turret whines around 420 Hz, each higher and louder the faster it slews. The Humvee's ring is turned by hand, so it's quiet. |
- Firing either weapon makes townspeople within 60 m run, as a gunshot does, and it's the police's business as any shooting is ([wanted](32-wanted.md#police-fire-and-military-vehicles)).
- **No garage parts.** A car shop ([garage](21-garage.md)) repairs either, but opens no parts menu: they come armed, so it fits no guns, rockets, armor or ram plate.
- **Multiplayer:** other players see your turret and gun turn. As with the car weapons, your shots and blasts hit the shared town's NPCs and, in a match, other players.

## The Apache

An AH-64 Apache attack helicopter: two seats in tandem, a four-bladed rotor 14.6 m across, stub wings carrying rocket pods, and a chain gun in a turret under its chin.

- **Flying.** It flies exactly as the MD 500 does: Pro or Arcade, the mouse is the cyclic and **A/D** the pedals ([flight controls](59-flight-controls.md#helicopters-pro-and-arcade)); by mouse aim ([flight](05-flight.md#the-helicopter)), look down to fly forward, the mouse turns it, and **A/D** sidestep in a hover and swing the nose in forward flight. The collective is on **W/S** and **Space** hovers. It's bigger and heavier: 15.5 m long, 3.9 m tall, 7 t. Its drag grows with its size (as the 2/3 power of its weight), so it's a little faster than the MD 500, cruising at about 90 m/s (200 mph) nose down at full collective. It stands on two main wheels and a tail wheel, sliding no more than the MD 500's skids.
- **The M230 30 mm chain gun** swings in its chin turret to the point under the crosshair, at 2.5 rad/s, up to 100° either side of the nose, from 60° below the nose to 11° above it. **Click** fires (hold for more): one round every 0.1 s, 1200 m reach, 0.5° spread. Each round hits for 25 and bursts in a little 2.5 m blast (25 at its center, a 3 m/s shove), so it chews through cars and knocks over whatever is near where it lands.
- **Looking around.** Hold the **right mouse button** (on touch, drag to look) to look around without steering: the camera turns on its own, the helicopter holds its heading and cyclic, and the gun follows your look. Letting go looks ahead again. Flown Pro or Arcade, the view otherwise looks along the nose, so the gun points ahead until you look around.
- **Hydra rockets.** **Q**, the secondary action ([flight controls](59-flight-controls.md#bindings)), fires an unguided rocket straight along the nose from the pods, left and right in turn, one every 0.25 s while held. Each flies at 150 m/s for up to 1500 m and bursts like the car's rockets (5 m, 90 at the center).
- Ammunition never runs out. Toughness 400 points. The weapon panel reads **M230 chain gun · Q rockets**, and a crosshair shows.

## The F-16

An F-16 Fighting Falcon: a single-seat fighter with a bubble canopy, a chin intake, cropped-delta wings with a Sidewinder on each wingtip, one tall fin, and a 20 mm Vulcan cannon in its left wing root.

- **Flying.** It flies as the other airplanes do ([flight](05-flight.md)), but fast: 15 m long, 10 m across its wingtip missiles, 4.9 m tall, 12 t, with 95.25 kN at full dry throttle and 127 kN with [afterburner](72-flight-effects.md) selected by pressing W again at 100% on 27.9 m² of wing. It lifts off at about 75 m/s, rolls at 3.5 rad/s, and tops out near 440 m/s low down. The engine spools up and down slowly, as the Iskra's does. **G** raises and lowers its gear in 4 s ([retractable gear](05-flight.md#retractable-gear)).
- **The M61 Vulcan** fires straight along the nose, where the flight display's nose marker is. **Click** fires (hold for more): its six barrels buzz at 100 rounds a second, and in the game a round flies every 0.03 s. Each hits for 25 and bursts in a little 2 m blast (12 at its center, a 2 m/s shove), out to 1000 m, with 0.35° spread.
- **AIM-9 Sidewinders.** The heat-seeker is off, and silent, until you hold **Q**, the secondary action. Then it looks along the nose for a vehicle (a car, truck, tank, helicopter or airplane, or another player's vehicle; people and animals are too cool to see) between 100 m and 3 km away and within 12° of the nose. Kept within its cone for 1 s, with a missile ready, it **locks**. It keeps the lock until the target is more than 20° off the nose or out of range. A box marks the target on screen: dashed while locking, solid once locked. It growls low while locking and sings a high tone once locked.
- **Letting go of Q** with a lock fires at it. Without one, it only puts the seeker away. A quick tap, under 0.3 s, fires straight along the nose. Getting out, ejecting, pausing or a cut to black puts the seeker away and fires nothing. (It used to be on the whole time you flew, and its tone never stopped if you ejected with a lock.)
- **In flight.** Sidewinders leave from the wingtips, left and right in turn, one every 1.5 s. One leaves at the airplane's speed plus 20 m/s and speeds up at 400 m/s² to 550 m/s. Locked, it steers to intercept by proportional navigation (navigation constant 4), turning at up to 30 g. It bursts when it passes within 6 m of its target, hits anything, or has flown 5 km (9 m blast, 350 at the center, a 12 m/s shove: a car is gone, a Humvee badly hurt, a tank barely scratched). Fired by a tap, it flies straight. If its target vanishes, it flies on straight.
- Ammunition never runs out. Toughness 200 points. The weapon panel reads **M61 Vulcan · Q Sidewinder**, with **· Searching…**, **· Locking…** or **· LOCK, let go to fire** after it while Q is held.

### Seeing the missiles

A Sidewinder can be followed from the rail to its target, 3 km off or more, by day and by night.

- **The missile** is the one on the wingtip: 2.9 m long, pale, with its four fins fore and aft. From 40 m away it's drawn larger than life, up to 3 times.
- **Its motor** glares white-hot in an orange ring at the tail, with a short flame, for the whole flight. From 30 m away it's drawn larger with distance, up to 70 times, so it stays a bright dot about 1° across, wider than the crosshair's middle, out to 2 km.
- **Its smoke** is an unbroken white trail from the rail to the nozzle, which hangs in the air for 4 s, spreading from 0.6 m to about 5 m across as it thins, and drifts with the wind. It stays after the missile bursts. It's lit by the day, so it isn't bright at night. Far off it's never drawn thinner than the eye can see, and within 40 m of the camera it thins out, so it doesn't hide what's ahead.
- Other players see your missiles the same way. The Apache's, the cars' and Steelsuit's small rockets and the shells keep their grey puffs.

## The TS-11 Iskra's cannon and rockets

The [Iskra](05-flight.md#the-ts-11-iskra) carries a single 23 mm cannon low on the right of its nose and a rocket pod under each wing, as the armed Iskras did ([Wikipedia](https://en.wikipedia.org/wiki/PZL_TS-11_Iskra)).

- **The NR-23 cannon** fires straight along the nose, where the flight display's nose marker is. **Click** fires (hold for more): a round every 0.075 s, out to 1000 m, with 0.3° spread. Each hits for 30 and bursts in a little 2 m blast (15 at its center, a 2 m/s shove): fewer, heavier rounds than the F-16's Vulcan. It shows and sounds as the Apache's chain gun does.
- **Rockets.** **Q** fires the [Apache's rockets](#the-apache) from the same pods, drawn at 55% of the size (the Iskra is smaller, and bigger ones would spoil its outline against [its sheet](50-vehicle-silhouettes.md)): along the nose, left and right in turn, one every 0.25 s while held, bursting the same. They leave at 150 m/s more than the airplane is flying, since the jet would otherwise catch them up.
- Other players see and hear both. Ammunition never runs out. The weapon panel reads **NR-23 cannon · Q rockets** and the keys **Click cannon · Q rockets**. On a touch screen there are **Fire** and **Rockets** buttons; on a gamepad, A and X.

## The AC-130

- **Spooky** is the C-130 Hercules as a gunship: the same airplane and flying ([cargo plane](27-cargo-plane.md)), in dark gray, with a **105 mm howitzer** firing out its left side from a mount bulging from the fuselage. It parks on the air base's apron between the big hangars and the runway. It keeps the Hercules's ramp and hold: a car drives aboard and you can jump out the back. The Hercules on the Richardson Bay apron is the Cal Fire tanker now, without the gun ([cargo plane](27-cargo-plane.md)).
- **The gunner's seat.** In the air, **K** takes you to the gun, and the airplane flies itself: a gentle left-hand circle (a pylon turn) around a point off the left wing, at the height and speed it had (at least 75 m/s), banked about 32°, the throttle holding the speed; the circle is that speed's turning circle, 0.7–1.6 km across. The view is from beside the gun, zoomed to 30°, looking out the left side and down; the mouse turns it up to 50° either way of straight out and from 80° down to 5° down, and the gun follows the crosshair at 0.9 rad/s. **K** again takes you back to flying; landing or crashing ends the circle too. On the ground, K says "Take off first".
- **The howitzer** fires one shell per click, from the pilot's seat or the gunner's, every 3 s, only in the air (on the ground a click says "Take off first": its shell would burst within reach of the airplane). Flying it, the gun follows the crosshair as far as it can, so ahead it stops 40° forward of straight out the left side and 5° down, and the crosshair shows a red X ([the turret](#the-turret)); the gunner's seat is where to aim it properly. Each shell leaves at 470 m/s, flies up to 5 km and bursts where it lands, as the tank's shell does but bigger (450 damage, 12 m, 15 m/s shove). It sounds like the tank's cannon. Other players see the gun turn, the shell fly and burst.
- On a touch screen, ⋯ has **Gunner** (and **Fly** once there), and a **Fire** button shows flying it and at the gun (with **Drop** in Aim's place flying one of Jo's drops).

## At the base

- Three Humvees and three tanks stand in a row on the grounds in front of the motor pool, noses toward the runway. Each goes home there like any parked vehicle.
- Three Apaches stand on the three helipads at the east end of the flight line.
- Three F-16s stand in the three westernmost aircraft shelters, noses out toward the runway.

## At Richardson Bay Airfield

The detachment faces the runway on the [Richardson Bay apron](80-richardson-bay-apron.md).

- Two F-16s stand 19 m apart between the tanker and the center aisle.
- Two Apaches line up behind the Iskras, followed by the MD 500 and gyrocopter toward the tower.
- Two Humvees park beside the SUV in the same rear row, clear of the gate.

Each sits wholly on the apron, at least 1 m beyond every other vehicle's reach and 2 m from every building. Every airplane on the apron has a clear way straight ahead to the runway, as wide as its wingspan and 2 m more each side, and the parallel taxiway is clear for the turn toward Runway 31.

## At the police station

A tank and a Humvee park out front of the Mill Valley Police Department, after its two cruisers: on level, dry ground off the street, within 60 m of the door, facing it, clear of the officers' posts and the other vehicles by their reach (both halves of their lengths and a meter).

## Acceptance checks

| Check | Pass condition |
| --- | --- |
| The AC-130 (`military-vehicles.test.ts`) | It's the C-130 as a gunship with the howitzer's numbers, a gun aimed out the left side and a gun model. Its gun keeps to 50° either way of the left side. K on the ground does nothing; in the air it takes the gunner's seat, with the circle's middle off the left wing, and after 20 s it holds within 80 m of its height and 250 m of its circle; K again ends it. At the gun one click fires one shell out the left and downward, the next not before 3 s, and the shell bursts on the ground. Flying it (the Richardson Bay one, id `cargo`) a click fires too, out the left and downward, one per 3 s; on the ground it doesn't fire. Aiming ahead while flying it, the gun can't reach; at the gunner's seat looking out the left side and down it can. |
| The AC-130 at the base (`military-base.test.ts`) | It stands on the apron facing the runway, its wings and nose clear of every building, vehicle and the runway. |
| Specs (`tests/unit/military-vehicles.test.ts`) | Each has the sizes, weights, powers, top speeds, seats and toughness above, and its weapon's numbers. |
| The Humvee drives (`car-physics.test.ts`) | It passes every car test: settling level, reaching its top speed, cornering at its rating, backing up, climbing a 25% grade, keeping its wheels down on a rutted fire road. |
| The tank turns on its tracks | Standing still, holding **A** turns it more than 70° left in 2 s while it moves less than 1.5 m; **D** turns it right. At full throttle it reaches 17–20 m/s on level pavement and climbs a 25% dirt grade from a stop. Holding **A** at speed swings its heading left. It settles level on its tracks. |
| The turret aims | In the game, with the look turned 90° right, the Humvee's turret reaches it within 1 s and the tank's takes over 1.5 s but gets there within 3 s; looking up 30°, the tank's gun stops at 20°, and the crosshair is out of its reach (a red X), as it isn't at 10°; out of the tank there's no red X. |
| The machine gun | Holding the click in the Humvee fires about 13 bullets a second along the turret, shown and heard as its own gun, knocks over a person 30 m away in its line, and sends people within 60 m running. |
| The cannon | One click fires one shell from the muzzle along the gun at 300 m/s, heard as a cannon; holding the click fires the next only after 4 s. A shell at a parked car 80 m away sets it on fire or blows it up, and knocks over a person beside it. One shell badly hurts a parked Humvee 80 m away without setting it alight; three blow it up, the shell's own burst a heavy one. |
| The gunner's view (`chase-camera.test.ts`) | Behind a Humvee or a tank, at any heading and at pitches from 34° down to 17° up, the middle of the view stays more than 0.3 m above the model wherever it crosses over it; the camera is outside and behind it, and the vehicle's middle shows 7° to 26° from the middle of the view. |
| Sounds (`sound.test.ts`, `samples.test.ts`) | The Humvee has a diesel and the tank a turbine; each plays its recording at idle as recorded, faster and louder at the redline (no more than twice as fast), louder than the synthesized engine under it, the fire engine and both buses play the diesel too, and no other car plays one. A turret's motor is silent standing still, and higher and louder the faster it slews; the tank's is hydraulic, the Apache's electric (more than twice as high), and the Humvee has none. The Apache plays the Huey loop (not the MD 500's), rising with the rotor and louder than the MD 500's; the Vulcan's recorded loop plays as recorded only while firing, louder than its synthesized buzz. The new recordings ship as mono WAVs, all the sounds together under 5 MB. |
| No garage parts | Stopping either at a garage repairs it but opens no menu. |
| Models (`models.test.ts`) | Both are well formed, in budget and at their sizes; each has a turret whose gun points forward along −z at rest. |
| At the base (`military-base.test.ts`) | Three Humvees and three tanks park on the grounds in front of the motor pool, clear of every building and of each other. |
| Multiplayer (`presence.test.ts`) | A ride pose carries the turret's yaw and the gun's pitch. |
| The Apache (`military-vehicles.test.ts`) | It's a 2-seat helicopter with a 4-bladed 14.6 m rotor, 7 t, toughness 400. Parked, it rests level on its wheels with the rotor still; with someone aboard, full collective lifts it off once the rotor spools up. Nose down at full collective it cruises at 75–100 m/s, no faster. Its gun swings to a look 60° to the right, but stops at 100° when asked for 130°, and stops at 60° down; past those limits the crosshair is out of its reach (a red X). Holding the click fires about 10 rounds a second from under the chin; a round bursting beside a person knocks them over. Holding **Q** fires about 4 rockets a second, left and right pods in turn, along the nose at 150 m/s. Holding the right button turns the look without changing the heading the helicopter holds. Its model is well formed, with a rotor, a tail rotor and a chin gun pointing forward. |
| The F-16 (`military-vehicles.test.ts`) | It's a 1-seat jet of 12 t, toughness 200, with retractable gear (4 s). Full throttle down a runway lifts it off within 1200 m, and in level flight it passes 300 m/s. Holding the click fires about 33 rounds a second from the left wing root along the nose; a round bursting beside a person knocks them over, and a second's burst takes a good fifth off a Humvee. |
| Crushing (`military-vehicles.test.ts`, `town-host.test.ts`) | Driving at an NPC sedan stopped in its way, the tank goes on past it at over 4 m/s, and the sedan is flattened and wrecked but not on fire; a bus isn't flattened, but pushed ahead of it out of traffic. It drives over a parked car of yours too, leaving it flat at 0%. Moving, it knocks down the trees just ahead of it, falling the way it goes; a Humvee doesn't. In a shared town, the crush goes to the server, which flattens the car and sends it flat. |
| Sidewinders (`missiles.test.ts`) | The seeker picks the target nearest the nose within 12° and 3 km (not one 15° off, nor one 4 km out or 50 m away). In the game, the seeker stays off until Q is held; then a car 1 km ahead locks after 1 s, not before; turning 25° away loses the lock. Let go before a lock, nothing fires; right after a launch, it doesn't lock until the next missile is ready. Ejecting, getting out, pausing or a cut with a lock puts the seeker off and fires nothing. Locked, letting go sends a missile that hits a car driving across its path 1.5 km away and blows it up; a tap fires one straight along the nose. Missiles leave the wingtips in turn, 1.5 s apart. |
| Missile smoke (`missiles.test.ts`) | Points at most 10 m apart at 15, 60 and 120 frames a second. It stays after the missile bursts, drifts with the wind and is gone 4 s later. Two missiles' trails stay apart when the first bursts. It holds still while paused, and never outgrows its mesh. |
| The Iskra's weapons (`military-vehicles.test.ts`) | One cannon ahead of the pilot and a rocket pod under each wing, outboard of the wheels. Holding the click fires 13–15 rounds in a second from the nose along it and wears a Humvee down; letting go stops it. Flying at 180 m/s, holding **Q** fires 3–5 rockets in a second, left and right in turn, along the nose and at least 100 m/s faster than the jet. A wreck fires neither. |
| F-16s at the base (`military-base.test.ts`) | Three F-16s stand inside the three westernmost shelters, noses toward the runway, their wings and tails clear of the shelter walls. |
| Richardson Bay (`military-base.test.ts`) | Two Humvees, two Apaches and two F-16s stand wholly on the apron, facing the runway, off the runway, clear of its buildings by 2 m and of every other vehicle by 1 m beyond both reaches. Every airplane there has a clear way straight ahead to the runway, its wingspan and 2 m each side wide, and the Iskra's lane along the parallel taxiway is clear to the apron's end and 200 m on. |
| The police station (`police.test.ts`) | A tank and a Humvee park within 60 m of the station's door, off the road, out of buildings, on ground level within 0.6 m, clear of the officers and the other cars. |
| Apaches at the base (`military-base.test.ts`) | Three Apaches stand on the three helipads, their rotors clear of every building and of each other. |
| In the browser (e2e) | Fast-travel to the base, get into a tank: its turbine plays, and the line of sight starts more than 1 m over its turret. Look right: the turret turns, its motor whirring. Click: a shell flies, the panel shows **Reloading…** and the cannon (or the shell's burst) is heard. Get into an Apache: the panel shows the chain gun. Aboard an F-16 in its shelter, its long line of keys fits on the screen. At Richardson Bay Airfield there are two F-16s, two Apaches and two Humvees, and an F-16 there shows its Vulcan. A Sidewinder fired from it leaves smoke that's still there after it's gone. In the Iskra beside them, the panel shows its cannon and rockets, a held click fires the cannon and Q a rocket. The police station has its tank and Humvee. |

# Military vehicles

**Status** — Approved; building in phases ([military plan](../ROADMAP.md)): the Humvee and the tank (phase 4), the Apache (phase 5)

Armed vehicles parked at [Bolinas Mesa Air Base](38-military-base.md). Each carries its weapon on a turret that swings to wherever you look, and fires with a click. Hits are cartoon knockouts as with every other weapon ([weapons](18-weapons.md)), and shells explode through the [explosions](36-explosions.md) system.

## The vehicles

| | Humvee | M1 Abrams tank |
| --- | --- | --- |
| Size | 4.84 × 2.3 m, 1.9 m to the roof | 7.9 × 3.66 m hull, 2.44 m to the turret roof, its gun reaching 2.2 m past the hull's nose |
| Weight and power | 2.6 t, 140 kW, four-wheel drive | 40 t, 1.1 MW, tracks |
| Top speed | 31 m/s (70 mph) | 19 m/s (42 mph) |
| Off road | Knobby tires: 1.35× grip on dirt, grass and mud | Tracks: 1.5× grip on dirt, grass and mud |
| Seats | 4 | 4 |
| Toughness ([explosions](36-explosions.md#toughness)) | 220 points | 900 points |
| Weapon | M249 light machine gun on a ring on the roof | 120 mm cannon in a turret |
| Paint | Olive drab | Desert tan |

## Driving

- **The Humvee** drives like any car or truck ([driving physics](04-driving-physics.md)): it steers its front wheels, and corners and climbs like the off-roader.
- **The tank steers its tracks.** It has no steered wheels: **A** and **D** turn the hull left and right, at up to 0.7 rad/s standing still (it pivots in place) and easing to 0.45 rad/s at speed. **A** always swings the nose left, going forward or back. While turning, its tracks grip 60% less, so the hull can scrub round. **W** and **S** drive and reverse as in a car, and **Space** brakes.

## The turret

- **Where you look is where it points.** The turret swings toward the camera's crosshair: the point where a line from the camera through the middle of the screen first meets something, or 500 m out. It turns at its slew rate and raises its gun within its elevation limits, so the tank's heavy turret lags behind a quick look. The turret's yaw is measured from the hull, so it turns with the hull and stays on target only as fast as it can slew.
- **A crosshair** marks the middle of the screen while you drive one, and the weapon panel shows the weapon (with **Reloading…** while the cannon reloads).
- **Ammunition never runs out.**

| Weapon | Slew | Elevation | Fire | Damage | Range | Spread |
| --- | --- | --- | --- | --- | --- | --- |
| M249 light machine gun | 3 rad/s | −10° to +45° | Hold to fire, one bullet every 0.075 s | 12 per bullet, as the car's machine guns ([garage](21-garage.md)) | 300 m | 1° |
| 120 mm cannon | 0.7 rad/s | −8° to +20° | One shell, then 4 s to reload | A blast 8 m across: 180 at the center, a 12 m/s shove | 1500 m | 0 |

- **Shells** leave the muzzle at 300 m/s along the gun and fly straight until they hit something or reach 1500 m, then burst like a rocket but bigger. The firing kicks the tank back a little, and the boom carries across town.
- Firing either weapon makes townspeople within 60 m run, as a gunshot does, and it's the police's business as any shooting is ([wanted](32-wanted.md)).
- **No garage parts.** A car shop ([garage](21-garage.md)) repairs either, but opens no parts menu: they come armed, so it fits no guns, rockets, armor or ram plate.
- **Multiplayer:** other players see your turret and gun turn. As with the car weapons, your shots and blasts hit the shared town's NPCs and, in a match, other players.

## The Apache

An AH-64 Apache attack helicopter: two seats in tandem, a four-bladed rotor 14.6 m across, stub wings carrying rocket pods, and a chain gun in a turret under its chin.

- **Flying.** It flies exactly as the MD 500 does ([flight](05-flight.md#the-helicopter)): the collective on **W/S**, look down to fly forward, the mouse turns it, **A/D** sidestep and **Space** hovers. It's bigger and heavier: 15.5 m long, 3.9 m tall, 7 t. It stands on two main wheels and a tail wheel, sliding no more than the MD 500's skids.
- **The M230 30 mm chain gun** swings in its chin turret to the point under the crosshair, at 2.5 rad/s, up to 100° either side of the nose, from 60° below the nose to 11° above it. **Click** fires (hold for more): one round every 0.1 s, 1200 m reach, 0.5° spread. Each round hits for 25 and bursts in a little 2.5 m blast (25 at its center, a 3 m/s shove), so it chews through cars and knocks over whatever is near where it lands.
- **Looking around.** Hold the **right mouse button** to look around without steering: the camera turns on its own, the helicopter holds its heading and cyclic, and the gun follows your look. Letting go looks ahead again.
- **Hydra rockets.** **F** fires an unguided rocket straight along the nose from the pods, left and right in turn, one every 0.25 s while held. Each flies at 150 m/s for up to 1500 m and bursts like the car's rockets (5 m, 90 at the center).
- Ammunition never runs out. Toughness 400 points. The weapon panel reads **M230 chain gun · F rockets**, and a crosshair shows.

## At the base

- Three Humvees and three tanks stand in a row on the grounds in front of the motor pool, noses toward the runway. Each goes home there like any parked vehicle.
- Three Apaches stand on the three helipads at the east end of the flight line.

## Acceptance checks

| Check | Pass condition |
| --- | --- |
| Specs (`tests/unit/military-vehicles.test.ts`) | Each has the sizes, weights, powers, top speeds, seats and toughness above, and its weapon's numbers. |
| The Humvee drives (`car-physics.test.ts`) | It passes every car test: settling level, reaching its top speed, cornering at its rating, backing up, climbing a 25% grade, keeping its wheels down on a rutted fire road. |
| The tank turns on its tracks | Standing still, holding **A** turns it more than 70° left in 2 s while it moves less than 1.5 m; **D** turns it right. At full throttle it reaches 17–20 m/s on level pavement and climbs a 25% dirt grade from a stop. Holding **A** at speed swings its heading left. It settles level on its tracks. |
| The turret aims | In the game, with the look turned 90° right, the Humvee's turret reaches it within 1 s and the tank's takes over 1.5 s but gets there within 3 s; looking up 30°, the tank's gun stops at 20°. |
| The machine gun | Holding the click in the Humvee fires about 13 bullets a second along the turret, knocks over a person 30 m away in its line, and sends people within 60 m running. |
| The cannon | One click fires one shell from the muzzle along the gun at 300 m/s; holding the click fires the next only after 4 s. A shell at a parked car 80 m away sets it on fire or blows it up, and knocks over a person beside it. |
| No garage parts | Stopping either at a garage repairs it but opens no menu. |
| Models (`models.test.ts`) | Both are well formed, in budget and at their sizes; each has a turret whose gun points forward along −z at rest. |
| At the base (`military-base.test.ts`) | Three Humvees and three tanks park on the grounds in front of the motor pool, clear of every building and of each other. |
| Multiplayer (`presence.test.ts`) | A ride pose carries the turret's yaw and the gun's pitch. |
| The Apache (`military-vehicles.test.ts`) | It's a 2-seat helicopter with a 4-bladed 14.6 m rotor, 7 t, toughness 400. Parked, it rests level on its wheels with the rotor still; with someone aboard, full collective lifts it off once the rotor spools up. Its gun swings to a look 60° to the right, but stops at 100° when asked for 130°, and stops at 60° down. Holding the click fires about 10 rounds a second from under the chin; a round bursting beside a person knocks them over. Holding **F** fires about 4 rockets a second, left and right pods in turn, along the nose at 150 m/s. Holding the right button turns the look without changing the heading the helicopter holds. Its model is well formed, with a rotor, a tail rotor and a chin gun pointing forward. |
| Apaches at the base (`military-base.test.ts`) | Three Apaches stand on the three helipads, their rotors clear of every building and of each other. |
| In the browser (e2e) | Fast-travel to the base, get into a tank, look right: the turret turns. Click: a shell flies and the panel shows **Reloading…**. Get into an Apache: the panel shows the chain gun. |

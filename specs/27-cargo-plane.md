# The cargo plane and the parachute

**Status** — Approved and implemented

A four-propeller C-130 Hercules waits on the Richardson Bay apron: Tanker 122, a white and red Cal Fire air tanker that drops fire retardant ([below](#retardant)). It's big, heavy and slow, and needs most of a runway. Lower its rear ramp and you can drive a car or bike straight into the hold, fly it to Stinson Beach, and drive it out again. Or open the ramp in the air and jump, with a parachute. Spooky, the AC-130 gunship, is the same airplane with a howitzer, at the air base ([military vehicles](39-military-vehicles.md#the-ac-130)).

## The airplane

| | C-130 Hercules |
| --- | --- |
| Size | 29.8 m long, 40.4 m wingspan, 11.6 m tall. A high wing 5.6 m up, four turboprops, a tall fin, and a rear ramp under the upswept tail. |
| Weight and power | 40 t, with 135 kN of static thrust from its four propellers. |
| Take-off | Lifts off at about 50 m/s, within 800 m with full throttle and the aim raised 10°. |
| Handling | Rolls at up to 0.7 rad/s, and turns slowly. The rudder and mouse aim work as on the other airplanes ([spec 05](05-flight.md)). |
| Landing | Lands on either runway like the others, and brakes to a stop within 800 m of touching down. |
| Sound | A deep, steady turboprop drone. |
| Chase camera | 40 m back and 14 m up (`chase` in its spec), outside the airframe and high enough to look over the tail fin at the whole airplane. The Cessna's camera stays 14.5 m back and the TS-11 Iskra's 19 m (the A-37B's was 17 m). |
| Seats | 12: the pilot and copilot in the cockpit, and 10 along the walls of the hold ([riding together](31-multiplayer.md#riding-together)). |
| Where | On the Richardson Bay Airfield apron, beside the Cessna, nose toward the runway. Like every vehicle, it goes home once you leave it out of sight. |
| Which one | The Cal Fire tanker (model `tanker`, named **C-130 Cal Fire tanker**). It took over from Spooky here, keeping the vehicle id `cargo`, so Jo's drops, the pumpkin haul and saved places know it as before. The ramp, the hold and the parachute work in it as below; it has no gun. |
| Livery | White, with a red tail fin, a red stripe along each side of the fuselage from nose to ramp, and red propeller spinners and engine fronts. **CAL FIRE** in white on the stripe on each side, just behind the cockpit, and **122** in white on each side of the red fin. An original paint scheme after the real one: the tanker's tank is inside the hold, so nothing hangs under the belly. |

- Its body is solid along the whole fuselage. Its wings are solid only at wing height, so cars drive underneath them.

## The ramp

- **B** lowers or raises the ramp, on the ground or in the air. It takes 3 s. The HUD shows **Ramp open** while it's down.

## Taking a car along

| Doing this | Happens |
| --- | --- |
| Drive a car or bike up to the lowered ramp of a stopped cargo plane, slower than 6 m/s, heading within 60° of the plane's nose | The vehicle rolls up the ramp into the hold over 2 s and parks there, and you take the pilot's seat. The HUD says **Loaded the (vehicle) · B closes the ramp**. |
| Fly with a vehicle in the hold | It rides along inside. Nothing can hit it, it can't be taken, and it never goes home on its own. |
| On the ground, stopped, ramp down, with a vehicle aboard: press **E** | The vehicle rolls down the ramp, and you're in it, behind the plane. |
| Press **E** with the ramp up | You get out on foot as usual. The vehicle stays aboard. |

- The hold takes one vehicle at a time. Every car and bike fits.
- If you're put somewhere else while a vehicle rolls in or out (busted, knocked out, a fast trip), it still finishes rolling, and you stay where you were put.
- The prompt names what you can do: **E · Drive the (vehicle) out**.

## Jumping

- In the air with the ramp down, [**E** twice](72-flight-effects.md) jumps out the back. With the ramp up, you bail out beside the cockpit, as from any airplane ([spec 05](05-flight.md)). You fall, steering a little with **WASD**, speeding up to a terminal velocity of 120 mph (53.6 m/s).
- In Fire Season's [Smokejumpers](63-fire-season.md#smokejumpers) you're on your feet in the hold in flight, and walk out off the ramp.
- A fresh **E** opens the parachute (**Space** works too, but only a fresh press: Space still held from a helicopter's Hover doesn't open it). It never opens by itself, however low you jump: open it in time or hit the ground hard. It fills over 1.5 s and within 3 s you're sinking under 6 m/s.
- The canopy is a steerable ram-air wing with a flight model of its own ([spec 54](54-steerable-canopy.md)): hands up it glides 10 m/s forward and 4.5 m/s down; **A** and **D** bank and turn, **W** dives and speeds up, and **S** brakes and flares. It drifts with the wind.
- You land on your feet, or swim if you come down in water. A building's roof is ground too: you land on top of it and can walk around up there (step off its edge and you fall). Coming down beside a building, its walls stop you, so you never end up inside it. Hitting the ground faster than 12 m/s without the parachute is a knockout, as any hard fall is. Coming in fast sideways hurts too, as jumping out of a moving car does: past 4 m/s across the ground you tumble and take 0.45 × (speed − 4)², so a bail-out skimming the ground at 70 m/s knocks you out. Under a full canopy landing is gentler, and a flare softer still ([spec 54](54-steerable-canopy.md#landing)).
- Anyone on foot can stand on a roof. Superheroes land on roofs from a glide, a swing or a flight, and a fall or knockdown up there stays on top of it.
- The empty plane flies on, wings level, holding its heading and the height you left it at, with at least 70% throttle. It goes home with anything in its hold once it's out of sight.
- The HUD shows **Free fall · E opens the parachute**, then **Parachute · A/D turn · W dive · S flare**.

## Retardant

The tanker carries fire retardant, as much as you like: it never runs out.

- Hold the **click** to drop it, the tanker's primary action ([flight controls](59-flight-controls.md#bindings)): a stream of red retardant pours from the belly, a burst every 0.1 s while it's held. On a touch screen, **Retardant** is a held button in Fire's place. **B** is still the ramp. (Until 10 December it was held on **U**.)
- Each burst leaves the belly at the airplane's speed, slows as it falls (it's a heavy liquid, not a bomb) and lands well behind the release point. From 60 m up at 60 m/s it lands within about 2.5 s, 40–120 m ahead of where it left.
- Where a burst lands, it coats the ground for 12 m around: any fire there goes out (patches of a fire, and burning vehicles), and a wildfire can't spread onto coated ground for the rest of that fire ([air attack](42-jobs.md#air-attack)). Coated wildfire ground shows red.
- It works on the ground too (it lands at once, around the airplane). Other aircraft have no retardant: a click fires their gun, if they have one.
- The HUD's flying line adds **Click drops retardant** in the tanker.

## Acceptance checks

These are unit tests in `tests/unit/cargo-plane.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Put elsewhere mid-roll (`cargo-plane.test.ts`) | Moved away on foot while the car rolls into the hold: it ends up aboard, and you stay on foot where you were put. |
| Still while it rolls (`cargo-plane.test.ts`) | Holding W while the car rolls into the hold doesn't move you. |
| Take-off and landing | The Hercules lifts off between 45 and 56 m/s within 800 m. It touches down gently and stops within 800 m. |
| Solid body, open wings | A car hits the fuselage anywhere along its length, but drives under a wing untouched. |
| Ramp | B takes 3 s to lower or raise it. It works on the ground and in the air. |
| Loading | A car at 4 m/s heading for the lowered ramp is taken aboard and you're the pilot. At 8 m/s, broadside, or with the ramp up, it isn't. A second vehicle isn't taken while one is aboard. |
| Carried | In flight, the car stays in the hold, ignores collisions, can't be entered, and isn't sent home. |
| Driving out | E with the ramp down on the ground rolls the car out behind the plane with you in it. E with the ramp up leaves you on foot and the car aboard. |
| Parachute | Double E with the ramp down in the air drops you in free fall out the back; with the ramp up, out beside the cockpit. E again, or a fresh press of Space, opens the parachute (Space held since before the jump doesn't), which slows you to under 6 m/s of sink within 3 s. It never opens by itself: from 600 m without it you reach 120 mph (52.5–53.7 m/s) and are knocked out on the ground. A/D turn, W dives and S brakes ([spec 54](54-steerable-canopy.md#acceptance-checks)). You land on your feet. A 20 m/s fall onto the ground without it knocks you out. Landing at 3 m/s sideways leaves you unhurt and standing; at 15 m/s you tumble and lose 40–60 health, as leaving a car at 15 m/s does; at 70 m/s you're knocked out. Under a full canopy, hands up, you land unhurt. |
| Rooftops | Under the parachute over a 12 m building, braking with S, you land on its roof, on your feet, and can walk on it; walking off its edge, you fall to the ground. Falling past its wall, you're pushed out and land on the ground outside it, never inside. A knockdown on the roof stays on the roof. |
| Empty plane | The plane holds its height within 30 m and its heading within 10° for 20 s after you jump. |
| The tanker at Richardson Bay (`fleet-aircraft.test.ts`) | The Hercules on the apron (id `cargo`) is the Cal Fire tanker, with the ramp and hold and no gun; Spooky is only at the air base. |
| Retardant | Holding the click in the tanker at 60 m and 60 m/s drops bursts every 0.1 s that land within 5 s, 50–110 m beyond where each left; one landing on a fire puts out its patches within 12 m and a burning car there; a wildfire's ground there is coated. Letting go stops it. A click in Spooky drops none. |
| Every hold works (`bolinas.test.ts`) | Pumpkins load into the tanker's hold as into Spooky's. |
| Chase camera (`chase-camera.test.ts`) | For every airplane in level flight, the chase camera is outside the airframe's bounding box grown by 2 m, at least 2 m behind the tail, and the middle of the view passes over the top of the tail fin. The C-130's sits farther back than the airplane is long. |
| In the browser | `tests/e2e/27-cargo-plane.spec.ts`: drive the Maluch into the tanker, fly it, land, and drive out; then jump with the parachute and land. Parachute onto a downtown roof: you're standing on top of the building. |

# Touch controls

[Moving exits and afterburner](72-flight-effects.md) — Tap **Use** twice within 450 ms while moving or airborne. Both jets eject. Tap **AB** at full F-16 throttle to turn the burner on or off.

The game plays on touch screens such as the iPad, laid out like Minecraft on the iPad. This spec grows with the touch controls themselves. Phase 0 of [playing together](../ROADMAP.md) covers starting and pausing.

## Which controls a device gets

How Play (or Resume) is pressed decides:

- **A tap with a finger or an Apple Pencil** plays with touch controls.
- **A click with a mouse or trackpad** captures the mouse. So does an iPad with a Magic Keyboard when its trackpad presses Play.
- **Buttons that press Play for you** (a place in the Locations tab, an activity's or a story's button) go by the press on them the same way: a tapped place keeps touch controls, on a laptop with a touch screen too.
- **A press with no pointer**, such as Enter on a focused button, goes by the device's main pointer. A coarse main pointer (`(pointer: coarse)`) means touch; anything else means the mouse.

The device's other pointers (`any-pointer`) don't count. iPads that support the Apple Pencil report a fine pointer even with no Pencil nearby. Going by that, the first build tried to capture a mouse the iPad didn't have, and Play did nothing.

`?input=touch` or `?input=mouse` in the address overrides the choice, for testing on any device. `?input=touch` also starts on a touch screen's settings (Arcade flying, Medium graphics unless picked), as a tablet would.

## Starting and pausing

| Input | Expected result |
| --- | --- |
| Tap **Play** on a touch device | The game starts without capturing the mouse. The menu hides and the HUD shows. Sound starts, since the tap counts as a user gesture. |
| On a laptop with a touch screen (fine main pointer), tap Play, pause, and tap a place in the Locations tab | The touch controls stay; the mouse isn't captured. |
| Tap the **Pause** button (top center, as in Minecraft; touch devices only) | The game pauses and the menu returns, with Play reading **Resume**. |
| Close a dialogue, the journal, the garage or the character creator | The game resumes the same way it started: with mouse capture on a mouse device, without it on a touch device. |
| Switch apps or lock the screen | The game pauses, as it does with a mouse. |

On a mouse device, nothing changes. Play captures the mouse, and Esc or losing capture pauses the game.

## The layout

Laid out like Minecraft on the iPad. The controls show only while playing with touch, and the HUD moves out of their way. The minimap and status panel go to the top left, the speed panel sits above the buttons, and the keyboard hint line is hidden.

| Where | Control | What it does |
| --- | --- | --- |
| Bottom left | **Movement stick** | Touch anywhere in its corner and drag: the stick centers where your thumb lands ([how far you push](#how-far-you-push)). On foot it walks in 8 directions, and pushing it all the way forward runs (Shift), except wearing the jet pack, where Shift is **Hover** and has its own button. In a car it's gas, brake or reverse, and steering, each as far as it's pushed. In an airplane flown Pro or Arcade (Settings, **Flying**; Arcade at first) it's the yoke alone, rolling and pitching and centering when let go ([flight controls](59-flight-controls.md#on-touch)). By mouse aim it asks for a taxi speed on the ground ([taxiing by touch](05-flight.md#taxiing-by-touch)) and is the throttle in the air, and it steers on the ground and is the rudder in the air, as much as you push it sideways ([how far you push](#how-far-you-push)). Under a parachute it dives forward, brakes and flares back, and turns sideways, each as far as it's pushed ([spec 54](54-steerable-canopy.md)). The knob springs back when you let go. |
| Anywhere else on the screen | **Look** | Drag to turn the view four times as far per pixel as the mouse. At 100% mouse sensitivity, an 80 px drag on foot turns 0.8 radians (about 46°) horizontally or vertically, up to the view limits. The sensitivity setting scales both. In Mouse aim flight, dragging steers the aim circle at the usual mouse rate. In Pro or Arcade, dragging looks around and the view springs back after. |
| Left of the buttons (above them, held upright) | **Throttle and rudder** lever | Flying a powered aircraft Pro or Arcade only: the throttle, up from idle's dashed mark a quarter up; below it, the wheel brakes on the ground (it turns red and reads BRK); pushed sideways, toward the arrows either side of its knob, the rudder, springing back. The power stays where it's left ([flight controls](59-flight-controls.md#on-touch)). |
| Bottom right, big | **Jump** | Space while held. Its label follows what it does: **Jump** on foot, **Up** while swimming, **Chute** in free fall, **Handbrake** in a car, **Brake** in a plane. |
| Bottom right | **Use** | E: talk, enter or take a vehicle, shop, get out. Glows while there's something to use. |
| Bottom right | **Fire** (**Swing** with the bat, **Punch** with nothing in hand) | The left mouse button while held. At the [chunkin' cannon](52-autumn.md) it's **Fire** whatever is in hand, and builds the pressure, with no Aim, Reload or Weapon. Shown on foot (not while swimming or falling), in a car with a mounted weapon, at the helm of a boat with a gun (the *Sea Pickle*), in a friend's gunner's seat, or [riding](18-weapons.md#while-riding) with the pistol out. |
| Bottom right | **Aim** | Toggles the right mouse button. Shown with a gun in hand, riding too. |
| Fire's and Aim's places | **An aircraft's actions** | Its primary action (the click) in Fire's place and its secondary (Q) in Aim's, named for what they do ([flight controls](59-flight-controls.md#steps)): **Fire** for a gun or the AC-130's howitzer, **Retardant** in the Cal Fire tanker ([cargo plane](27-cargo-plane.md#retardant)); **Rockets** in the Apache and the Iskra, **Missile** in the F-16, and **Drop** while a crate can go out the C-130's open ramp ([cargo drops](42-jobs.md#cargo-drops)). Fire's are held; Drop is a tap. |
| Bottom right | **Reload** | R. Shown with a gun in hand. |
| Bottom right | **Weapon** | Cycles holstered, bat, pistol, shotgun, rifle and RPG on foot. On a bike or horse it draws and puts away the pistol. Through binoculars it zooms in a step, and from 12× goes round to 3× ([binoculars](18-weapons.md)). |
| Bottom right | **Dive** | C while held. Shown while swimming. |
| Bottom right | **Nightcar** / **Webcar** | F: calls the hero's car to his side (specs/37-superheroes.md). Shown on foot as Brooding Benevolent Billionaire or Webshot, not while swimming or falling. It takes Aim's place, which heroes never need. |
| Bottom right | **Down** | C while held: Steelsuit descends. Shown while he flies. |
| Bottom right | **Horn** (**Bell** on a bicycle) | H. Shown in a car without a mounted weapon, and on a bike without the pistol out. |
| Bottom right | **Retry** | Delete, as ⋯'s Reset. Shown while a time trial or challenge can be started again ([racing again](24-activities.md#time-trials)): driving, in a boat or aircraft, and on foot (unclipped from the glider, wearing the jet pack, on the Canopy Line). With a car or boat on its side or roof it reads **Upright** instead, presses R, and turns it back onto its wheels (specs/04-driving-physics.md). |
| Bottom right | **⋯ Actions** | Opens [contextual actions](78-touch-actions.md). Hidden when empty. |
| Beside ⋯ | **Flaps**, **Gear** | F and G while piloting an airplane with flaps or retractable gear, respectively. |
| Top | **View** | The eye changes view (V), including for passengers. |
| Top | **Emotes** | The hand opens Wave, Point, Cheer and Hands up on foot in multiplayer. |
| Top center | **❚❚ Pause** | Pauses, as Esc does. |
| Left of Pause | **☰ Menu** | Opens the options menu. |
| Right of Pause | **Chat** | Opens the chat line. Shown only while in the lobby. |

### As a superhero

A hero has powers in place of weapons (specs/37-superheroes.md), and the buttons name them:

| Button | As a hero |
| --- | --- |
| **Fire** | Named for the power picked: **Web**, **Slash** (claws), **Fire** (blasters), **Missile**, **Blast** (eye beam), **Throw** (wingblades), **Grapple**, **Smash**, **Pound**, and **Grab** for Mr. Hangreen's throw until he holds something, then **Throw**. **Punch** with the power put away. |
| **Weapon** | **Power**: cycles his powers and putting them away. |
| **Jump** | Steelsuit: **Jump** on the ground, **Fly** in the air, **Up** while flying. Brooding Benevolent Billionaire: **Jump** on the ground, **Glide** in the air, **Fold** while gliding. Mr. Hangreen: **Leap** (tap to jump, hold to leap). |

Several fingers work at once. You can walk, look and jump together.

A control holds its finger until it lifts. Dragging off a button doesn't let go of it, and a look drag that crosses a button still looks. Buttons appear and disappear only as the situation changes, never under a finger that's pressing one. A tap presses a button once, even when the press changes the buttons: tapping Weapon or Power steps one weapon or power, though it relabels Fire.

## How far you push

The stick presses keys (W, A, S, D and Shift) for everything, and in a vehicle it also says how far it's pushed, so a small push makes a small correction instead of full lock or full throttle.

**Where it starts.** Touch anywhere on the ring or in its corner of the screen (the left 45%, below the top 40%). The stick centers where your thumb lands. A touch nearer an edge than the resting ring's radius puts it as close as it fits, and the push starts from there. If a compact ring expands, its center can move inward to keep it on screen. The push still starts from the original point, with full input at the screen edge if it is closer than the active radius. The stick goes back to its place when you let go.

**Its reach** is the active ring's radius. The diameter and thumb travel are 1.8× their previous sizes. The ring is 252 px across on tablets and larger screens and 201.6 px on [phones](#phones). Full input takes 126 px and 100.8 px respectively. A forward drag of 70 px on a tablet or 56 px on a phone now gives about 49.5% forward input. The knob stops at the ring.

**How far it reads.** Within 12% of the reach, nothing. Past that, the push grows evenly to its full size at the ring, in any direction. Its output is square, not round: the way it's pushed is stretched out to the square's edge, so anywhere on the ring within 45° of straight up is full forward, and the ring's diagonal is full forward and full sideways at once. Sliding the thumb along the top of the ring keeps full gas and steers from straight ahead to full lock. Past the ring it reads as at the ring.

**A gentle center.** Sideways, the push is eased: 0.4 x + 0.6 x³ of it, so the first half of the way gives a little over a quarter of the steering, for small corrections, and the ring is still full. In a car, truck or bike the easing straightens out with speed, from that up to 10 m/s to 0.7 x + 0.3 x³ by 30 m/s: half way is 0.275 slow and 0.39 at highway speed, where a car turns only so fast at its grip and a quarter of the steering felt like nothing (2026-12-05).

| In | A sideways push | A push forward or back |
| --- | --- | --- |
| A car, truck or bike | Steers that share of the hardest turn its tires hold at this speed ([steering by speed](#steering-by-speed)) | Gas that much; back brakes that hard, and once stopped, reverses at that much gas |
| A tank | Steers that far, as on the keys | As a car |
| A powerboat | Steers that far | The throttle that much, ahead or astern |
| A sailboat | Steers that far | Hauls the sail in or lets it out, as before |
| An airplane, the gyrocopter or the sleigh on its wheels | Steers the nose wheel that far, and eases the taxi speed toward a walking pace to turn in | A taxi speed ([taxiing by touch](05-flight.md#taxiing-by-touch)) |
| An airplane in the air | Rudder that far | Raises or lowers the throttle, as before |
| The hang glider on your feet | Turns you that fast | Runs, as before |
| Hang gliding in Arcade or Pro | Banks | Pitches after centering the launch push |
| A helicopter | Sidesteps that fast in a hover; flying forward, swings the nose that fast ([the pedals](05-flight.md#the-helicopter)) | Raises or lowers the collective, as before |

### Steering by speed

On the keys and on a stick alike, a car corners only as hard as its tires grip: the front wheels turn only so far past the way the front of the car is going ([driving physics](04-driving-physics.md)). Past about 8 m/s that's less than full lock, and at 30 m/s it's a few degrees. With steering as a share of full lock, the whole of the steering a car could use at 25–35 m/s lay within 7% of the push, 3–4 px of thumb, and every car reached its grip by 10%; at 15 m/s by 20%.

So by stick (not on the keys, which are all or nothing), steering is a share of the hardest steady turn the tires hold at this speed: the front wheels' angle for a turn at the car's cornering rating at that speed ([which rises a little with speed](04-driving-physics.md#grip-at-speed)), from its wheelbase and speed, with a little more for the tires' slip, and never more than full lock. Full push is that turn at any speed, and the eased push a share of it, eased less the faster it goes ([a gentle center](#how-far-you-push)). Slow, below about 8 m/s, it's full lock as before. The car still eases the wheel in and out, bites in a little turning in hard, and never corners past its grip. A tank's steering turns its hull, so it isn't scaled.

| Pushed sideways, past the dead band | How hard it corners, of the most it can at that speed (sedan, sports car, pickup, bus, sport bike) |
| --- | --- |
| All the way | At least 90%, at 10, 20 and 30 m/s |
| Half way | 15–45% at 10 m/s (eased to 0.275); 35–60% at 30 m/s (eased to 0.39) |
| A tenth | Under 10% at 10 m/s; under 12% at 30 m/s |

### The old stick

`?steer=old` in the address brings back the stick as it was, for comparing the two in [playtests](#drive-log): fixed in its place, full at 56 px everywhere, a dead band of 15% each way (sideways, and forward or back) growing evenly and separately to 1, no easing, and steering as a share of full lock. Its ring's diagonal reads 66% of each, and full gas with full lock took the thumb 79 px out, past the ring.

Before the stick read how far it's pushed, any sideways push past 22.5° from straight up or down was full lock, full rudder or full steering, and any push forward was full gas. A slight drift on a straight road meant swerving, and pulling out of a parking spot meant a lurch.

## Drive log

A tool for playtesting the driving controls, by touch or on the keys: `?drivelog` in the address records how you drive, and the pause menu saves it as a file. Without it nothing is recorded and nothing changes.

**What it records.** While you drive a car, truck or bike (not a boat or aircraft), 30 times a second of game time:

| Field | What |
| --- | --- |
| `t` | Game seconds since the page loaded |
| `v` | The vehicle's id |
| `touch` | Driving by touch (else the keys) |
| `fx`, `fy` | Where the finger on the stick is from where the push starts, px (right and down positive), or none |
| `px`, `py` | The stick's push, each way -1…1, as the car reads it ([how far you push](#how-far-you-push)), or none |
| `keys` | The driving keys held: `W`, `A`, `S`, `D`, `R` for Shift (run), `H` for Space (handbrake). An arrow key counts as the letter it stands in for |
| `steer`, `gas`, `brake` | What the car is asked for: steering -1…1, gas -1…1 (negative is reverse), brake 0…1 |
| `wheel` | The steering as the car eases it in and out, -1…1 |
| `speed` | m/s, negative backing up |
| `x`, `z`, `yaw` | Where the car is and which way it points |
| `g` | How hard it's turning: its sideways acceleration, as a share of its cornering rating |
| `trial`, `clock`, `gate` | In a time trial, its id, its clock and the next gate's index |

It keeps the newest 20 minutes.

**Runs.** Each [time trial](24-activities.md#time-trials) driven while recording is a run, from the end of the countdown until it's finished or abandoned. A run records whether it finished, its time, the gates passed, and these measures:

| Measure | What |
| --- | --- |
| `time` | The finish time, s, or none if abandoned |
| `offRoad` | Seconds with the car's middle farther from the route's center line than the road's half-width |
| `meanOffset`, `maxOffset` | How far from the center line, on average and at most, m |
| `atRim` | Seconds with the finger at or past the stick's reach (touch only) |
| `fullBoth` | Seconds asking for at least 95% steering one way and 95% gas at once |
| `gripLimited` | Seconds turning at 90% of the cornering rating or more |
| `reversals` | Steering reversals a minute: the eased steering changing direction by at least 0.02 (about 1° at the front wheels), the standard measure of how hard a driver works to hold a line |

**Saving.** With `?drivelog` the pause menu has a **Save drive log** button (with the number of runs). It saves `drive-log-<date>.json`: the device's screen size and pixel ratio, the stick's reach, dead band and scheme (`new` or `old`), every sample, and each run with its trial's route (the center line and half-widths) and its measures. On an iPad, Safari asks to download it, and it goes to Files.

## Phones

Phones get a smaller version of the same controls, so the panels leave more of the view. A phone here is a screen up to 520 px wide held upright, or up to 500 px tall held sideways. iPads and wider screens don't change.

On a phone, the panels' words are smaller and their padding tighter, the minimap is narrower, and the stick and buttons are smaller and closer to the edges. When space is tight the resting ring shrinks to clear buttons or instruments and expands to its full size on contact. The main buttons stay at least 56 px across and the flight switches and **⋯** at least 44 px, and **Jump** stays the biggest.

The panels, the prompt and the controls never overlap, even with long texts in all of them, and the panels (the minimap, status, mission, speed and ammo panels, the directions and the prompt) cover at most a fifth of the screen held upright and a quarter held sideways. Before this, they covered about a quarter held upright and 40–54 % held sideways, where they piled on top of each other and on the stick.

The status panel grows in a vehicle, with the labeled **Vehicle** bar above **Health** ([car damage](14-car-damage.md#condition)), and with the [Aboard](08-player-and-carjacking.md#whos-aboard) list. The ammo panel under it moves down to stay 6 px clear (`clearBelow` in `src/gameplay/hud-layout.ts`), so riding a bike with the pistol out, or driving an armed pickup, the two never overlap.

### Held upright

| Where | What |
| --- | --- |
| Top right | **View**, **❚❚**, **☰**, **Chat** and **Emotes**, then the mission, the speed panel and the directions under them |
| Top left | A narrow minimap, the [forecast](20-water.md#the-forecast) and the place and time under it, then the status panel and the ammo |
| Bottom | The stick and buttons, with **Weapon** beside **⋯** and **Reload** above the stick to leave room for the larger ring |
| Above the stick | The prompt, on the left, wrapping to stay clear of the buttons, so the middle of the view stays clear |
| Above the buttons, in from the right edge | Flying by the yoke, the throttle and rudder lever, with room for a thumb on both sides of it ([flight controls](59-flight-controls.md#on-touch)) |
| Above the controls | What someone is saying |

The view opens up on a screen taller than it's wide. The camera's lens is set by its angle up and down (60°), which held upright left only about 37° across, like a telephoto lens. There it opens up to see as far across as a square screen would, up to 80° up and down (about 52° across on a phone), and a zoom (binoculars, a rifle's scope, a gunner's sight) stays the same zoom across.

The mission's objective is set a little smaller than the other panels' headings, so a long one keeps to one line in most fonts. The panels then stay within a fifth of the screen with fonts wider than the game's own, such as the browsers' fallbacks on Linux.

### Held sideways

A phone held sideways in Safari has less than 300 px of height left under the address and tab bars, so everything sits along the edges and the middle stays clear.

| Where | What |
| --- | --- |
| Top left | The minimap, and the stick below it |
| Top, right of the minimap | The speed panel (its details on one line), the status panel and the ammo |
| Top center | **☰** and **❚❚**, and the directions under them |
| Top right | The mission, kept to two lines' worth of width |
| Bottom right | The buttons in three columns, **⋯** above **Fire** |
| Left of the buttons | Flying by the yoke, the throttle and rudder lever, right beside **Use**, where the thumb reaches it. **Retry** moves up beside **⋯** to make room |
| Bottom center | The prompt, between the stick and the buttons (or the lever), and what someone is saying above it |

The menus that open from **☰** and **⋯** scroll if they're taller than the screen. The game menu is compact too, with the title on one line, smaller words, and **Play** level with the top of the choices beside it, so **Play** is in view without scrolling.

## Full screen

| Device | How |
| --- | --- |
| iPad, Android, a computer | A small **⤢** button in the very top right corner fills the screen, and as **⤡** leaves it again (as does the system's own gesture). It shows on the menu and while playing with touch, not while the mouse is captured. **Full screen** in the Settings tab does the same. Both are offered only where the browser can do it. |
| iPhone | Safari on the iPhone doesn't let a page hide its bars. The game is a web app instead: the menu says, under **Play**, to tap **Share**, then **Add to Home Screen**, and start the game from its icon. It then opens with no Safari bars, filling the screen held sideways. A game started from the Home Screen keeps its own save, apart from Safari's. |
| Started from the Home Screen | Nothing is offered. |

With the corner button showing, whatever sits in the top right corner (the mission panel, or **❚❚** on a phone held upright) moves over to leave it clear.

The web app's manifest names the game, gives it an icon and opens it full screen in any orientation.

## The first time

The first time you play by touch on a device, a tip over the middle of the screen says where the controls are: the stick moves you, dragging anywhere else looks, **Use**, the eye for View, and **⋯** and **☰ Menu** for more. Looking around works through it. **Got it** dismisses it for good, and it goes by itself after 15 s of play.

On a touch screen the menu's **Controls** tab shows the touch controls (the stick, looking, the buttons, **⋯**, **☰ Menu** and **❚❚**) instead of the keys.

In the browser (e2e, `30-touch-controls.spec.ts`): playing by touch the first time, the tip shows; **Got it** hides it, Controls, under Settings, shows the touch controls and not the keys, and resuming doesn't bring it back.

## Menus

Tapping a menu item does the action and closes the menu. Tapping anywhere outside the menu closes it.

**☰ Menu:** Map (Tab), Journal (J), Chat (T, only in the lobby), Sound on/off (M), and Pause.

**Tapping the minimap** opens [the big map](13-navigation.md#the-big-map), as **Map** does. A tap is a finger that lands on the minimap's panel and lifts within 0.4 s, having moved less than 12 px. A longer press or a drag there looks around (or moves the stick, where the panel reaches into the stick's zone), as anywhere else.

**⋯ Actions**, depending on what you're in:

| Item | Key | When |
| --- | --- | --- |
| Night vision | N | Wearing goggles |
| Horn | H | In a car with a mounted weapon, or on a bike with the pistol out, where Horn has no button |
| Lights & siren | L | In a police car |
| Ramp | B | In a plane with a ramp |
| Photo | P | On foot |
| Binoculars | B | On foot |
| Weapons → Put away, Bat, Pistol, Shotgun, Rifle, RPG | 0–5 | On foot |
| Weapons → Put away, Pistol | 0, 2 | On a bike or horse |
| Powers → Put away, then each power by name | 0, then 1 on | On foot as a hero |
| Reset | Backspace | Except passengers |
| End activity | X | Except passengers |

## Prompts

The center prompt names buttons rather than keys, such as "Use · Enter the Sedan" instead of "E · Enter the Sedan", "Reset · Tow the car back", "Use · Open the parachute" and "Retry · Race again". **Chute** (Space) opens it too.

So does the objective panel's flying hints ([the HUD in the air](05-flight.md#the-hud-in-the-air)): "W throttle" reads "stick forward for power", "A/D water rudders" "sideways to steer", the collective's "W" "stick forward", "S" to stop "stick back", "Space" to brake "hold Brake", "E to unclip" "Use to unclip", "hold W" on a launch "hold the stick forward", and a crash's "Press Delete" "Reset in ⋯". Flown Pro or Arcade, they name the stick and lever instead: "Pull the stick back to take off · throttle lever up", "sideways to steer" on the water, and "lever to idle" to stop. A test runs every flying hint, as a touch screen shows it, for a key.

## What people say

Job givers, instructors and the story's people name the buttons too, where on a keyboard they'd name keys or the mouse: Chief Ruiz says the lights and siren are in **⋯** and to hold **Fire** to spray and drag to aim; Jo opens the ramp from **⋯** and **Drop** pushes the crate out; Air Boss Vega says to hold **Retardant** to drop; Frank Fontaine says to hold the stick all the way up for take-off power and drag up to climb (flying Pro or Arcade, to push the throttle lever all the way up and pull the stick back); and the jet pack course says **Thrust** burns full, **Hover** holds your height and the stick leans you. Mesozoic Mountain's people, in their caption, say "tap Use" where they'd say "press E". A test reads every giver's lines, every course's briefing, every story line at every step and every line of Mesozoic Mountain's scenes, as a touch screen would show them, for a key or the mouse.

## The page

On a touch screen, the page doesn't zoom, scroll, select text or show the long-press callout while you're playing.

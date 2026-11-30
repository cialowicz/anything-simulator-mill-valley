# Touch controls

The game plays on touch screens such as the iPad, laid out like Minecraft on the iPad. This spec grows with the touch controls themselves. Phase 0 of [playing together](../ROADMAP.md) covers starting and pausing.

## Which controls a device gets

How Play (or Resume) is pressed decides:

- **A tap with a finger or an Apple Pencil** plays with touch controls.
- **A click with a mouse or trackpad** captures the mouse. So does an iPad with a Magic Keyboard when its trackpad presses Play.
- **Buttons that press Play for you** (a place in the Travel tab, an activity's button) go by the press on them the same way: a tapped place keeps touch controls, on a laptop with a touch screen too.
- **A press with no pointer**, such as Enter on a focused button, goes by the device's main pointer. A coarse main pointer (`(pointer: coarse)`) means touch; anything else means the mouse.

The device's other pointers (`any-pointer`) don't count. iPads that support the Apple Pencil report a fine pointer even with no Pencil nearby. Going by that, the first build tried to capture a mouse the iPad didn't have, and Play did nothing.

`?input=touch` or `?input=mouse` in the address overrides the choice, for testing on any device.

## Starting and pausing

| Input | Expected result |
| --- | --- |
| Tap **Play** on a touch device | The game starts without capturing the mouse. The menu hides and the HUD shows. Sound starts, since the tap counts as a user gesture. |
| On a laptop with a touch screen (fine main pointer), tap Play, pause, and tap a place in the Travel tab | The touch controls stay; the mouse isn't captured. |
| Tap the **Pause** button (top center, as in Minecraft; touch devices only) | The game pauses and the menu returns, with Play reading **Resume**. |
| Close a dialogue, the journal, the garage or the character creator | The game resumes the same way it started: with mouse capture on a mouse device, without it on a touch device. |
| Switch apps or lock the screen | The game pauses, as it does with a mouse. |

On a mouse device, nothing changes. Play captures the mouse, and Esc or losing capture pauses the game.

## The layout

Laid out like Minecraft on the iPad. The controls show only while playing with touch, and the HUD moves out of their way. The minimap and status panel go to the top left, the speed panel sits above the buttons, and the keyboard hint line is hidden.

| Where | Control | What it does |
| --- | --- | --- |
| Bottom left | **Movement stick** | Drag the knob. On foot it walks in 8 directions, and pushing it all the way forward runs (Shift). In a car it's gas, brake or reverse, and steering. In a plane it's throttle and rudder. In a parachute it's faster, slower and turning. The knob springs back when you let go. |
| Anywhere else on the screen | **Look** | Drag to look around, at the same speed as the mouse, scaled by the mouse setting. In a plane, it moves the aim circle like the mouse does. |
| Bottom right, big | **Jump** | Space while held. Its label follows what it does: **Jump** on foot, **Up** while swimming, **Chute** in free fall, **Brake** in a car or plane. |
| Bottom right | **Use** | E: talk, enter or take a vehicle, shop, get out. Glows while there's something to use. |
| Bottom right | **Fire** (**Swing** with the bat, **Punch** with nothing in hand) | The left mouse button while held. Shown on foot (not while swimming or falling), in a car with a mounted weapon, or [riding](18-weapons.md#while-riding) with the pistol out. |
| Bottom right | **Aim** | Toggles the right mouse button. Shown with a gun in hand, riding too. |
| Bottom right | **Reload** | R. Shown with a gun in hand. |
| Bottom right | **Weapon** | Cycles holstered, bat, pistol, shotgun, rifle and RPG on foot. On a bike or horse it draws and puts away the pistol. |
| Bottom right | **Dive** | C while held. Shown while swimming. |
| Bottom right | **Nightcar** / **Webcar** | F: calls the hero's car to his side (specs/37-superheroes.md). Shown on foot as Brooding Benevolent Billionaire or Webshot, not while swimming or falling. It takes Aim's place, which heroes never need. |
| Bottom right | **Down** | C while held: Steelsuit descends. Shown while he flies. |
| Bottom right | **Horn** (**Bell** on a bicycle) | H. Shown in a car without a mounted weapon, and on a bike without the pistol out. |
| Bottom right | **Retry** | R. Shown in a car, truck or bike while a time trial can be raced again (specs/24-activities.md). With the vehicle on its side or roof it reads **Upright** instead, and turns it back onto its wheels (specs/04-driving-physics.md). |
| Bottom right | **⋯ Actions** | Opens the actions menu. |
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

## Phones held upright

On a screen up to 520 px wide and taller than it is wide, the same controls are rearranged so nothing overlaps, and the panels and prompt use smaller text. Wider screens, iPads included, don't change.

| Where | What |
| --- | --- |
| Top right | **❚❚**, **☰** and **Chat**, then the mission, the speed panel and the directions under them |
| Top left | A narrow minimap, the place and time wrapping under it, then the status panel and the ammo |
| Bottom | The stick and buttons, closer to the edges, with **Weapon** and **Reload** clear of the stick |
| Above the controls | The prompt, as wide as it needs |

## Menus

Tapping a menu item does the action and closes the menu. Tapping anywhere outside the menu closes it.

**☰ Menu:** Map (Tab), Journal (J), Chat (T, only in the lobby), Sound on/off (M), and Pause.

**⋯ Actions**, depending on what you're in:

| Item | Key | When |
| --- | --- | --- |
| View | V | Always |
| Reset | Backspace | Always |
| Horn | H | In a car with a mounted weapon, or on a bike with the pistol out, where Horn has no button |
| Lights & siren | L | In a police car |
| Gear | G | In an airplane with retractable gear |
| Ramp | B | In a plane with a ramp |
| Photo | P | On foot |
| Binoculars | B | On foot |
| End activity | X | Always |
| Put away, Bat, Pistol, Shotgun, Rifle, RPG | 0–5 | On foot |
| Put away, Pistol | 0, 2 | On a bike or horse |
| Put away, then each of his powers by name | 0, then 1 on | On foot as a hero, in place of the weapons |

## Prompts

The center prompt names buttons rather than keys, such as "Use · Enter the Sedan" instead of "E · Enter the Sedan", "Reset · Tow the car back", "Use · Open the parachute" and "Retry · Race again". **Chute** (Space) opens it too.

## The page

On a touch screen, the page doesn't zoom, scroll, select text or show the long-press callout while you're playing.

# Gamepad

Play with a controller: steering, gas and the yoke by how far you push, on a computer or an iPad. Any controller the browser reports with the [standard layout](https://w3c.github.io/gamepad/#remapping) works, over USB or Bluetooth. Buttons are named here as on an Xbox controller; on screen they're named for yours, PlayStation and Nintendo controllers included.

## Whichever you touched last

There's nothing to switch on. Press a button or push a stick and the gamepad has the game; press a key, click or touch the screen and that does. The words on screen follow.

- **Without the mouse.** A gamepad plays without capturing the mouse, which a browser only allows after a click. Resumed by the gamepad, the pointer is hidden over the game, and a click on the game captures the mouse as Resume would. If the mouse was already captured, it stays so.
- **On a touch screen** the on-screen stick and buttons go while the gamepad is in use. A touch brings them back.
- **Sound** needs one click, tap or key press on the page, which browsers don't count a gamepad's buttons as. Started by the gamepad alone, the game says **Press a key or click once for sound** until you have.
- **In another window**, the gamepad does nothing here.
- **Unplugged** (or its battery flat) while it's in use, everything it held is let go and the game pauses.

## Sticks and triggers

A stick says nothing within 15% of its middle, so a worn one doesn't drift, and is full at 95%. The triggers say nothing below 8%.

| | On foot | Driving, boats | Flying |
| --- | --- | --- | --- |
| Left stick | Walk, all the way forward to run | Steer | The yoke, or a helicopter's cyclic: back raises the nose (or as set by **Pull back to climb**). It centers when you let go. On the ground it steers too |
| Right stick | Look | Glance around; let go and you look ahead again. With a turret, it aims | Look around |
| RT | Fire, swing or punch | Gas | Throttle or collective up |
| LT | Aim | Brake, then reverse | Throttle down; on the ground, the wheel brakes |
| LB, RB | The weapon or power before, and after | Aim, and fire | Rudder or pedals |

- **Steering** uses the touch stick's curve: gentle round the middle, straighter at speed, with only the sideways push counting. Gas and brakes go as far as the trigger does.
- **Mouse aim.** With Airplanes or Helicopters on Mouse aim, the left stick moves the aim.
- **The AC-130's gun**, a turret, or a gun drawn on a bike or horse is aimed with the right stick.
- **The look sensitivity** setting counts for the right stick too.

## Buttons

The buttons come from what the [touch controls](30-touch-controls.md) offer in the same situation, each kind of button always in the same place, so a new job or vehicle gets its button on both at once.

| | On foot | Driving, boats | Flying |
| --- | --- | --- | --- |
| A | Jump (and leap, glide, swim up, open the parachute) | Handbrake, hop, or a sailboat's motor | The main weapon, or retardant |
| B | Dive, sneak, hover, push | Horn or bell | Brake, hover, or presents |
| X | Reload | Reload | The second weapon, or a drop |
| Y | Use: talk, get in | Get out | Get out |
| D-pad up | Binoculars, or a hero's car | Lights and siren | Landing gear |
| D-pad right | | Draw the pistol, or the next leg | Flaps |
| D-pad down | Retry | Retry, or turn it upright | Retry |
| D-pad left | The More menu | The More menu | The More menu |

Everywhere: the right stick's click switches the view, **Back** opens the map and **Start** pauses.

**The More menu** is a short list over the game, which goes on: night vision, the ramp, photo, weapons or powers by name, emotes when others are there, the journal, sound, and last, where a quick press won't reach them, reset and end activity. The D-pad moves, A picks, B closes it. End activity [asks first](24-activities.md#ending-early): the menu stays, and A again ends it.

As a dinosaur: A its special move, B unused, RT chomps, LT stomps, Y roars.

## Menus

In the menus, the shops, a conversation, the journal and every other panel:

- The **D-pad or left stick** moves to the nearest button that way, drawn with a ring. Held, it repeats.
- **A** presses it. **B** closes the panel, or in the pause menu goes back to the game. **Start** resumes.
- On a slider or a list, left and right change it.
- **LB and RB** change the menu's tab. The **right stick** scrolls.
- On the big map, the stick moves it, LT and RT zoom, and B or Back closes it.

A browser's own dialogs (ending what's running to travel, starting over, picking a save file) and typing need the keyboard, mouse or screen.

## On screen

The prompt, the objective, the strip of keys and what people say name the gamepad's buttons while it's in use. The Controls page has a Gamepad section.

## Code

- `src/controls/pad-layout.ts`: pure. The layout, dead zones, which button does what, the names, and the words.
- `src/controls/gamepad.ts`: reads the gamepad once a frame and presses keys, sets the stick and turns the view through the same doors as touch. `Simulation.pad` carries what flying needs beyond the stick.
- `src/controls/menu-pad.ts`: moving about in menus.

## Verification

- `tests/unit/pad-layout.test.ts`: dead zones and curves, every situation's buttons without two on one, that every touch button has a place, names by maker, the words (no prompt left naming a key), and the nearest button each way.
- `tests/unit/pad-flight.test.ts`: in the simulation, half a trigger gives half the gas; the yoke, throttle, rudder and brakes by how far; nothing during a [cut](63-fire-season.md#no-dull-drives).
- `tests/e2e/87-gamepad.spec.ts`: with a made-up gamepad, from the menu into the game without the mouse, into a car, gas and steering by degrees, the prompt's words, the More menu, pause and resume, and back to the keys.

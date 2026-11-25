# Touch controls

The game plays on touch screens such as the iPad, laid out like Minecraft on the iPad. This spec grows with the touch controls themselves. Phase 0 of [playing together](../ROADMAP.md) covers starting and pausing.

## Which controls a device gets

How Play (or Resume) is pressed decides:

- **A tap with a finger or an Apple Pencil** plays with touch controls.
- **A click with a mouse or trackpad** captures the mouse. So does an iPad with a Magic Keyboard when its trackpad presses Play.
- **A press with no pointer**, such as Enter on a focused button, goes by the device's main pointer. A coarse main pointer (`(pointer: coarse)`) means touch; anything else means the mouse.

The device's other pointers (`any-pointer`) don't count. iPads that support the Apple Pencil report a fine pointer even with no Pencil nearby. Going by that, the first build tried to capture a mouse the iPad didn't have, and Play did nothing.

`?input=touch` or `?input=mouse` in the address overrides the choice, for testing on any device.

## Starting and pausing

| Input | Expected result |
| --- | --- |
| Tap **Play** on a touch device | The game starts without capturing the mouse. The menu hides and the HUD shows. Sound starts, since the tap counts as a user gesture. |
| Tap the **Pause** button (top center, as in Minecraft; touch devices only) | The game pauses and the menu returns, with Play reading **Resume**. |
| Close a dialogue, the journal, the garage or the character creator | The game resumes the same way it started: with mouse capture on a mouse device, without it on a touch device. |
| Switch apps or lock the screen | The game pauses, as it does with a mouse. |

On a mouse device, nothing changes. Play captures the mouse, and Esc or losing capture pauses the game.

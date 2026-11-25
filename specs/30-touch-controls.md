# Touch controls

The game plays on touch screens such as the iPad, laid out like Minecraft on the iPad. This spec grows with the touch controls themselves. Phase 0 of [playing together](../ROADMAP.md) covers starting and pausing.

## Which controls a device gets

A device uses touch controls when it has a touch screen and no fine pointer such as a mouse or trackpad. In CSS media-query terms, that's `(pointer: coarse)` without `(any-pointer: fine)`. An iPad with a Magic Keyboard or a mouse keeps the keyboard and mouse controls, including mouse capture.

`?input=touch` or `?input=mouse` in the address overrides the choice, for testing on any device.

## Starting and pausing

| Input | Expected result |
| --- | --- |
| Tap **Play** on a touch device | The game starts without capturing the mouse. The menu hides and the HUD shows. Sound starts, since the tap counts as a user gesture. |
| Tap the **Pause** button (top center, as in Minecraft; touch devices only) | The game pauses and the menu returns, with Play reading **Resume**. |
| Close a dialogue, the journal, the garage or the character creator | The game resumes the same way it started: with mouse capture on a mouse device, without it on a touch device. |
| Switch apps or lock the screen | The game pauses, as it does with a mouse. |

On a mouse device, nothing changes. Play captures the mouse, and Esc or losing capture pauses the game.

# Touch actions

**Status** — Approved and implemented. Revises [touch controls](30-touch-controls.md) and [multiplayer emotes](31-multiplayer.md#emotes).

## What a tap does

| Situation | Input | Result |
| --- | --- | --- |
| View changes allowed, including as a passenger | Tap the eye beside the top menu | Change the camera once, just like V. Keep the full-screen corner clear. |
| On foot in multiplayer, when emotes are allowed | Tap the waving hand next to Chat | Show Wave, Point, Cheer and Hands up. Tap one to send it once and close the panel. Hide the hand in solo play and vehicles. |
| On foot with weapons available | Tap Weapon | Keep quick cycling. With binoculars raised, keep zooming. |
| Choosing a particular weapon | Tap ⋯ then Weapons | Show Put away, Bat, Pistol, Shotgun, Rifle and RPG. A choice acts once and closes the panel. Back returns to ⋯. |
| Hero or one-handed rider | Open Powers or Weapons under ⋯ | Show only that hero’s powers or the rider’s pistol, plus Put away. Keep the existing quick action. |
| Piloting a plane | Tap Flaps or Gear directly beside the flight controls | Advance flaps one notch (full wraps to up) or toggle retractable gear, using the existing F and G actions. Each button stays visible only on aircraft with that equipment. No pilot controls for passengers. |
| Driving a car | Hold Handbrake | Apply the existing Space handbrake until released. Keep aircraft Brake, Hover, Motor and bike-specific actions distinct. |

On foot in multiplayer, the usual ⋯ menu has five items — Photo, Binoculars, Weapons, Reset and End activity. Put Reset and End activity last to separate them from common actions. Keep applicable extras such as **Skip the drive** ([the story](22-story.md#skipping-a-dull-drive), first in the list while there's one to skip), **Next mission** or **Try again** ([Fire Season](63-fire-season.md#the-story), likewise), Night vision, Ramp and Lights & siren. Remove the moved items from ⋯ and hide it when empty.

## Interaction and checks

- Only one panel opens at a time. Tap outside to dismiss without acting. Pause or leave the relevant mode to clear stale choices. Keep an existing stick or lever drag alive while another finger taps.
- Use named buttons for View and Emotes, with at least 44 × 44 CSS px touch targets. Keep the top controls clear of the minimap, objective and full-screen control. Fit panels within the viewport and scroll long lists.
- Unit tests cover the table, including fixed gear, no flaps, mounted weapons and passenger restrictions. Browser tests exercise the actions and check for clipped or overlapping controls at 1232 × 720, 390 × 844 and 844 × 390, including the armed F-16 at full power.
- Update Settings help, first-play hints where affected, the player guide, related specs and roadmap in the same change.

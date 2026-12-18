# Play as a dinosaur

**Status** — Approved and implemented. Extends [Play as](37-superheroes.md#picking-a-hero)
and reuses the [Mesozoic Mountain dinosaurs](45-mesozoic-mountain.md#dinosaurs).

Walk into Lytton Square as a T. rex, roar and watch people scatter. Someone
drops a sandwich. Chomp it, flatten a stop sign with a stomp, then try the
same thing as a knee-high Compy. No missions, hunger meter, score or unlocks.

## Pick a dinosaur

- In both the start and pause menus, **You → Play as** offers **Human**,
  **Superhero** and **Dinosaur**. Select **Dinosaur** to reveal the seven
  land species below, each with its name and a one-line hint about how it plays.
  Show only the selected category's list. Browsing leaves the player unchanged.
- Pick a species to become it immediately. Mark the current choice, remember
  it with the character and restore it on reload. Default to Human for a new
  player or invalid dinosaur. Preserve existing character and superhero saves.
  Human restores your own look. Picking a hero restores that hero's powers and
  suit colors. Never combine forms.
- **Activities → Play as a dinosaur** opens the same picker without moving
  the player or starting a challenge. Support keyboard and touch throughout.
- Start at the chosen location or change on foot where you stand. Find the
  nearest clear ground within 20 m if the new body won't fit. If none fits,
  keep the old form and say “Find more open ground.” Leave the wild herds,
  park fences, field guide and Blackout progress alone.

## Seven ways to make trouble

Use the existing adult models, walks, turns, run speeds and collision radii.
Match the stride to ground speed. Scale the chase camera to keep the head,
feet and path ahead visible. Let the player look around with mouse or touch.
Use normal on-foot movement and sprint controls. Stop at solid obstacles and
the deep-water boundary. Allow wading. Pteranodon and Mosasaur are outside
this land-based selection.

| Dinosaur | Run speed | Roar sound | Roar radius | Stomp radius |
| --- | ---: | --- | ---: | ---: |
| T. rex | 11 m/s | Sharp call over a low roar | 40 m | 6 m |
| Raptor | 10 m/s | Growl with a snarl | 20 m | 2 m |
| Triceratops | 9 m/s | Snort | 25 m | 5 m |
| Stegosaurus | 4 m/s | Grunt | 20 m | 5 m |
| Brachiosaurus | 3 m/s | Deep bellow | 35 m | 8 m |
| Parasaurolophus | 7 m/s | Honk | 30 m | 4 m |
| Compy | 6 m/s | Chirp | 6 m | 1 m |

### Running strides

Count a stride from one foot planting to that same foot planting again. At
full speed, use about 39 strides per minute for Brachiosaurus, 53 for
Stegosaurus, 60 for Triceratops (70 during a charge), 68 for Parasaurolophus,
110 for Raptor and 156 for Compy. Preserve the existing T. rex gait.
Use the same motion for players and herds. Lengthen the stride smoothly
as speed increases and lift each foot before it exceeds the leg’s reach.
At 10 m/s, a Raptor covers about 5.45 m per stride.

## Space and sprint

Hold **Shift** to sprint at the listed speed. Tap **Space** or the named
touch button on the ground for the species' move. A held key never triggers
a second move. Use gravity in flight and let a jumper land on a car roof or
picnic table and walk off again. Tall walls still block jumps.

| Dinosaur | Move | Expected result on level ground |
| --- | --- | --- |
| Raptor | Leap | Rise 3 m and cover over 10 m at a sprint, clearing cars and low fences. |
| Compy | Jump | Spring up 1.6 m onto a picnic table or car hood. |
| T. rex | Hop | Rise 0.65 m. Landing triggers one full stomp with a boom. |
| Parasaurolophus | Running jump | Rise 1.25 m while moving forward. Prompt a stationary player to run first. |
| Triceratops | Charge | Lower the horns and rush straight ahead at 15 m/s for up to 1 second. Scatter people and flatten breakable signs along the way. Stop at a solid obstacle. |
| Stegosaurus | Tail swing | Sweep a 120° arc behind you out to 7 m. Scatter people and topple breakable signs in the arc, leaving those in front alone. |
| Brachiosaurus | Rear up | Lift both front feet and crash down once after a longer windup, with a 12 m stomp. |

## Controls and reactions

Show these actions in Controls, the HUD and as labeled touch buttons. Each
press starts one action. Ignore repeats and overlapping actions until the
animation ends. Measure radii on the ground from the dinosaur's center,
including the edge. Respect sound settings and use the existing T. rex
footfall shake as the upper limit for a stomp.

| Input | What happens |
| --- | --- |
| **R · Roar** | Lift the head, open the jaws and play the species' call once. Upright nearby townspeople flee for 8 seconds. Up to three pedestrians, nearest first, drop a sandwich each. Someone who fled on sight can drop food on the first roar, once per scare. |
| **Left click · Chomp** | Dip the head and snap the jaws. Take the nearest visible sandwich within 2 m horizontally of the lowered snout, ahead of the body. Show it at the mouth, crunch and scatter crumbs, then remove it. With no sandwich, a plant eater can pull a mouthful of leaves from a bush in the same reach. Rustle the bush and scatter leaves, leaving it intact. Otherwise just snap at the air. |
| **Right click · Stomp** | Raise a foot and slam it down. At contact, kick up dust, play a thud and briefly shake the view in proportion to size. Nearby townspeople scatter. Triceratops, Stegosaurus, Brachiosaurus and T. rex also topple standing stop signs and streetlights in range, away from the impact. Use [normal recovery](26-street-furniture.md#what-stands-on-the-street). A Compy makes a little puff and a tap. |

Triceratops, Stegosaurus, Brachiosaurus and Parasaurolophus eat leaves.
Every species eats sandwiches. Show a bite hint when food is in reach.
Uneaten sandwiches vanish after 30 seconds. Keep at most 24 in town, removing
the oldest first.

### Fear and damage

- On sight of a player dinosaur or an awake land dinosaur in either herd,
  pedestrians, officers on foot, wildlife and mobile monsters flee. Sight
  range is the roar radius with a 15 m minimum. Walls block sight. Zombies
  never target a dinosaur, even if it was human a moment ago.
- Chomp hits one reachable creature ahead at the snap, even if there’s food
  nearby. Stomp hits every creature in range once at impact, including
  a T. rex landing and Brachiosaurus crashing down. Walls and floors protect
  targets. Roaring alone deals no damage.
- Use existing hit reactions for people, monsters, animals and wild dinosaurs.
  A T. rex can defeat a 60-health zombie in one hit. A Compy needs several.
  No eating people, damage to other players, wanted stars or scoring.
  The LAN host applies the same hits once.

## Switching and playing together

- While transformed, hide the human model, equipment, weapons and powers.
  Replace jump and attack with the actions above. Keep the menu, map and
  land destinations available. Clear pending actions when changing form,
  travelling or getting knocked out. Wake up as the selected dinosaur.
- In a vehicle, airborne, swimming, riding or in an active mission, event or
  competitive match, explain how to return to free roam before transforming.
  A competitive match temporarily suspends an existing dinosaur choice.
  For driving, equipment or starting a mission as a dinosaur, point back to
  **You → Play as**. Never silently quit an activity or discard progress.
- In LAN free roam, show each player's species, movement and actions, including
  to late joiners. The town host resolves panic, food drops, bites and fallen
  signs once for everyone. A late joiner sees current food and props without
  replaying old sounds. Keep player dinosaurs separate from the two AI herds.

## Acceptance checks

| Input | Expected result |
| --- | --- |
| Browse Dinosaur as a hero and resume without choosing | Same hero and powers. Reopen the menu to see the active form. |
| Pick each species, run, turn, stop and reload | One correctly scaled dinosaur, matching speed and call, no human rider or duplicate body. The choice survives reload. |
| Roar as a Compy with people 5, 6 and 7 m away | The first two flee and drop food. The third stays calm. Holding R plays one chirp. |
| Bite with one sandwich behind, one in reach ahead and one behind a wall | Only the reachable one disappears. Two simultaneous bites consume it once. |
| Chomp at a bush as a Stegosaurus, then a Raptor | Leaves and a rustle for the first, an empty snap for the second. |
| Stomp as a T. rex with stop signs 6 and 7 m away and a traffic signal 3 m away | Only the nearer sign falls, once, when the foot lands. Switching to Human before impact cancels it. |
| Change from a Compy to a Brachiosaurus in a narrow alley | Place the larger body on nearby clear ground or keep the Compy and explain why. |
| Return to Human, then pick a superhero | Original outfit and normal controls return, then the chosen hero's suit and powers. No dinosaur actions remain. |

## Delivery checklist

- [x] Review and approve this spec.
- [x] Before implementation, write failing Vitest tests for selection and saves,
      movement, reach, action timing, panic, food lifetime and limits, switching
      and shared town state. Cover the boundary cases above.
- [x] Implement free roam, menus, controls, animation, audio and LAN behavior.
- [x] After implementation, add `tests/e2e/76-play-as-a-dinosaur.spec.ts`
      covering start and pause menus, keyboard, touch, eating a snack downtown,
      stomping and returning to Human. Exercise two players seeing the same
      events in the shared LAN fixture in `tests/e2e/31-multiplayer.spec.ts`.
- [x] Check camera framing for the smallest and largest species. Run unit,
      type, lint, build and end-to-end checks. Update the player guide,
      related specs, Activities list and roadmap.
- [x] Check sprint cadence and supporting foot contact for all six adjusted species.
- [x] Check the T. rex roar and Raptor growl for the player and both herds.
- [x] Check sight, escape, bite and stomp damage, and LAN host authority.

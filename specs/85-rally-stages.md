# Rally Stages

**Status** — Implemented

Three timed stages on the mountain roads round [Lagunitas Ridge](64-formula-racing.md), with a co-driver's pace notes on screen. They're long, narrow and mostly downhill, and they're made for the [Default driving model](82-driving-model.md). Two [rally cars](86-rally-cars.md), the GRP-B and the WR-C, wait side by side at the start of each.

## The stages

| Stage | Roads | Surface | Length |
| --- | --- | --- | --- |
| Alpine Dam Hairpins | Fairfax-Bolinas Road, down from Bolinas Ridge and over the long bridge to the dam | Tarmac | 4.0 km |
| Rock Spring Drop | Lagunitas-Rock Spring Fire Road, down to the edge of the circuit | Dirt | 4.0 km |
| Ridgecrest to Laurel Dell | Ridgecrest Boulevard along the ridge, then off it onto the Laurel Dell Fire Road | Tarmac, then dirt | 5.8 km |

A stage is a [time trial](24-activities.md#time-trials), and starts, saves, shows splits, ends, gives you [your best run's ghost](24-activities.md#ghosts) to chase and races again (**Delete**) the same way, in any car, truck or bike. These are different:

- **Its route** follows one road after another, between chosen points, either way along each.
- **Its road is level from side to side.** The map's build levels the stages' roads at least 8.5 m either side of the middle, where other roads get 2 m past their edge ([graded roads](03-mill-valley-map.md)). The ground is triangles on a 5 m grid, and on a steep hillside a corner past the narrower strip tipped the car up to 20° on the Alpine Dam Hairpins. The dips and crests along the road are left in.
- **Checkpoints** stand every 400 m or so.
- **Its times** allow for quicker driving than a trial's: 9 m/s² sideways, 4.5 pulling, 7 braking, up to 40 m/s on tarmac and 28 on dirt. Gold is within 120% of that, silver 140% and bronze 175%. A tidy run with no big mistakes takes gold.

## Pace notes

- **Every bend is called before you reach it**, about four seconds ahead and never less than 60 m, with the one after it: "Left 3 · 260 ft", "then Right 5".
- **The number says how tight it is**, 1 the tightest to 6 the fastest. A tight bend that turns back on itself is a "Hairpin".

  | | Hairpin | 1 | 2 | 3 | 4 | 5 | 6 |
  | --- | --- | --- | --- | --- | --- | --- | --- |
  | Radius | under 25 m, turning 120° or more | under 15 m | 25 m | 40 m | 60 m | 90 m | 150 m |

- **A change of surface is called too:** "Onto dirt", "Onto tarmac".
- The arrow bends the way the road does. Notes from 1 to 3 and hairpins show orange: slow down.
- They take the direction arrow's place during a stage, and never take the mouse or a touch.

## Finding them

The Activities tab's **Racing & time trials** section lists each stage ("Alpine Dam Hairpins · Rally stage", so searching for *rally* finds all three) with your medal and best time. It brings both cars back to the start and puts you beside the GRP-B, with the WR-C next to it. The minimap shows a checkered flag at each start.

[Driving points](84-driving-points.md) count on a stage.

## Verification

- `tests/unit/rally.test.ts` checks each route (its roads, length, surface, that it's level from side to side and that nothing stands in it), the medal times' order, that a simple driver on the Default model finishes each stage in both rally cars within the silver time, and the pace notes: a bend's side and number, hairpins, surface changes and what's called when.
- `tests/unit/activity-list.test.ts` checks that both cars stand at each start, off the road, clear of each other and of bushes, and that the row brings both back.
- `tests/e2e/85-rally-stages.spec.ts` goes to a stage from the Activities tab, starts it, and reads its pace notes and first checkpoint.

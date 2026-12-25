# Starting titles

Every mission, job, challenge and race says what it is and where as it starts, as [Fire Season](63-fire-season.md#no-dull-drives) does.

- **When you're put somewhere else**, it's the cut: the screen goes black with the title on it. That's as it was, for Fire Season and time trials.
- **When you're already there**, the title comes up over the game for 3.5 seconds: the name large, and the place under it. Nothing stops and the controls stay yours, since blacking out the road to say **Pizza shift** would be in the way.

## What gets one

- Whatever X would end: the jobs and shifts, the sergeant's missions, time trials, flight and speedboat challenges, rescues, Mesozoic Mountain's story, plow and ski runs, the mountain bike runs, trick-or-treating, the farm's games, Formula racing and the Dipsea.
- **The story's missions**, both acts, each time one begins: **Sightings**, **The Nest**, **Glow Watch**. The endings aren't missions and get none.

## Rules

- Once each start. The same one again within a minute of its end, as by **Retry**, goes without, and so does loading a save with a mission under way.
- Never on top of a cut, nor just after one that already said it.
- The place is the one the location panel names. When it's in the title already, it isn't said twice.
- With both starting at once, a job's title comes before the story's.
- It fades in and out, or just shows and goes with less motion asked for. It's under the prompts and never takes a click or a touch.

## Verification

- `tests/unit/start-title.test.ts`: once per start, none on loading, retrying or after a cut, the story's missions but not its endings, and the words.
- `tests/e2e/88-starting-titles.spec.ts`: a pizza shift's title shows over the game with the controls still working, and goes.

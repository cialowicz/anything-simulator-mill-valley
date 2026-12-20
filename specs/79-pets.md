# Pet stores and companions

**Status** — Approved and implemented at four existing commercial buildings.

Pick a companion at a pet store and head out together. A dog runs ahead to
intercept a zombie. A parrot on your shoulder buys you time to escape a pack.
For a night hike, take a jar of fireflies and watch the trail light up around you.

## Four stores

Fit each store directly to a ground-floor wall of an existing commercial
building. Keep the roof, upper windows, footprint and neighboring businesses
intact. A glazed front door separates two lit display windows. Put a golden
retriever and a cat in one, a rabbit and a perched parrot in the other.
Use the adoption models, visible behind glass from the sidewalk. Window pets
are scenery and never join combat. A striped awning, paw sign, shop name and
water bowl identify the entrance. Keep its approach clear of traffic and trees.

| Store | Neighborhood |
| --- | --- |
| Depot Pets | Downtown Mill Valley, near the Depot |
| Tam Valley Pets | Tam Valley |
| Strawberry Pets | Strawberry |
| Larkspur Pets | Larkspur |

Mark each entrance with a paw on the big map and minimap. List all four by
name and neighborhood under [Activities → Around town](46-activities-tab.md).
List **Adopt a pet** above the individual shops so a search for “pet” finds
the shortcut first. On **Go**, measure straight-line map distance from the
player's current position to each door. Use the closest store, keeping the
first in the table on a tie. Arrive on foot facing its door at the same spot
as the named shop's **Go**. Keep the current companion until the player
chooses one inside the adoption menu.

## Take a pet home

| Input | Expected result |
| --- | --- |
| Approach within 3 m on foot as a human or superhero | Show **E · Meet the pets at [store name]** or the touch **Use** action. Walking past or driving by leaves the store closed. |
| Press **E** or tap **Use** | Show all five pets at every store, each with a model preview and one sentence explaining its ability. Mark the current companion. Pause solo play while browsing. |
| Browse and close | Keep the current pet and health unchanged. Resume control without triggering another interaction. |
| Choose **Adopt** | Equip that pet for free, close the panel and show it beside or on the player. Replace the previous pet and its benefit immediately. Only one pet can be active. |
| Choose **Dismiss** in the **No pet** row at any store | Remove the companion and its benefit. A later visit can adopt any pet again. |
| Reload or restore a save | Remember the choice with the [character](41-menus.md#your-save), including through **Start over**. Missing or unknown choices mean no pet. |

## Five companions

All abilities work automatically. Use simulation time for cooldowns. Changing
pets or entering a vehicle never resets a cooldown early.

| Pet | What it does | Acceptance example |
| --- | --- | --- |
| **Dog** | Runs to the nearest eligible attacker within 8 m of its owner. Lunges and bites one target within 1.5 m of the dog for 20 damage, at most once per second. Returns when no target qualifies. | A fresh 60-health zombie takes three bites. A 40-health coyote takes two. A deer standing closer takes none. |
| **Cat** | Raises maximum health from 100 to 125. Halves the wait after the last hit before natural healing starts. Keeps the current character's healing rate. | A human starts recovering after 2.5 s instead of 5 s, still at 1.5 health/s. At 110 health, a first-aid kit heals to 125. |
| **Parrot** | Perches on a shoulder. When an eligible attacker comes within 6 m, it flares its wings and squawks. All eligible attackers in range stop moving and attacking for 2 s. Deals no damage. | Two pursuing coyotes at 4 m and 6 m both stop. A third at 7 m keeps coming. A new squawk requires 12 s from the last one and a threat in range. Show the wing flare even with sound off. |
| **Fireflies in a jar** | A glass jar swings from the player's belt. When the [town lights](12-day-and-night.md) come on, moving fireflies cast a steady, warm pool of light in every direction, fading to zero at 8 m. | At **Night**, the ground 4 m behind and ahead of the player visibly brightens, including on Low. At **Noon** the jar remains visible with no light cast. Both hands stay free. |
| **Rabbit** | Bounds alongside the player and increases ordinary on-foot sprint speed by 20%. | On level pavement a human sprints at 9 m/s instead of 7.5 m/s. Walking stays at 4.2 m/s. Swimming, jumping, vehicles, special powers and race times receive no boost. |

**Protecting the player.** Count zombies, runners, brutes, slimes, small slimes
and scuttlers chasing the owner, coyotes chasing them and mountain lions stalking
or pouncing at them. Require a clear path and check range again at the instant
of the bite or squawk. Skip downed, restrained, carried or defeated targets.
Leave people, other players, pets, peaceful wildlife, bosses and mission objects
alone. Use normal defeat and mission credit rules for dog bites. A squawk
interrupts a pounce and lets the animal resume hunting after the pause.

**Cat health.** Equipping the cat at 80 health leaves you at 80/125. Removing
it clamps 110 to 100 and leaves 80 unchanged. The health bar, healing, kits
and full-health respawns use the active maximum. Damage, hit protection,
knockout duration and co-op revival timing stay unchanged.

## Staying together

- The dog, cat and rabbit aim for a spot 1–2 m behind and to one side of
  the player. Follow the player's route around corners, match the gait to
  speed and settle into a distinct idle animation when stopped. On a clear
  path, settle within 2 s of the player stopping if not defending them.
- Follow terrain and bridge decks. Never walk through walls, push actors,
  block doors, take damage or become a target. If stuck for 3 s or over 15 m
  behind, rejoin on clear ground within 3 m, preferably behind the player.
  Retry if there is no safe spot. Fast travel brings the pet directly along.
- While riding, driving, swimming, flying or knocked out, hide the pet and
  suspend its actions. Keep the cat's health benefit during travel. Resume
  on foot. Keep shoulder and belt models clear of aiming and seat views.
- During dinosaur play, competitive matches and timed races, hide pets and
  disable all bonuses. Restore the saved choice afterward using the same
  health rules as switching pets. No pet management during these modes.
- In a [shared town](31-multiplayer.md), other players see the companion.
  Only its owner gets the personal bonuses. The host resolves bites and
  squawks once for everyone. Leaving removes that player's pet.

## Delivery checks

- [x] Review and approve the store locations, roster and ability rules.
- [x] Write failing unit tests first for all four real-map entrances, selection,
  saves, following and recovery, threat filtering, range and cooldown boundaries,
  health changes, light timing, movement and mode transitions.
- [x] Implement stores, pets, controls, lighting and shared-town behavior.
  Verify existing shops, wildlife, health and race rules still pass.
- [x] After implementation add `tests/e2e/79-pets.spec.ts`. Visit all four
  shops, adopt and switch via keyboard and touch, reload, dismiss, travel,
  encounter threats and verify each ability. Check a second player sees the
  same dog attack and parrot interruption.
- [x] Inspect daylight and nighttime views on Low and High, including a trail,
  a corner and a bridge. Update the [guide](../docs/how-to-play.md), related
  specs and [roadmap](../ROADMAP.md) with verified results.
- [x] Test **Adopt a pet** from all four neighborhoods and at a tie between
  two doors. In Chromium, search for “pet” and press Enter from Larkspur
  and Strawberry in the same session, then open the correct shop each time.

## Verification

The targeted unit run passed 401 tests across 18 files. Chromium checks covered
keyboard and emulated touch adoption, saving and dismissal, all four doors and
two players sharing encounters. Visual checks covered the [storefront](../docs/screenshots/depot-pets.jpg)
in daylight and after dark, the dog on Old Railroad Grade and the firefly jar
on the Fairfax-Bolinas Road bridge with the light on and off.

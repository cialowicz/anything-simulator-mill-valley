# Outdoors and seasonal activities

**Status** — Implemented alongside the [speedboat move](46-activities-tab.md#the-tab).

## Outdoors

Put **Outdoors** immediately after **Racing & time trials** in Activities. Players can choose a sport or a relaxed outing here. Keep Grandma Dot under Racing, the Canopy Line in Muir Woods and holiday events in Around town. Each activity appears once.

| Row, in order | Season | Where Go takes you |
| --- | --- | --- |
| Mountain biking on Mt. Tam · Birch | Autumn | Gardner Lookout, beside Birch for the downhill runs |
| Skiing on Mt. Tam · Birch | Winter | Gardner Lookout, beside Birch for the ski runs |
| Ice skating · Bayfront Park | Winter | The skate rack at Bayfront Park |
| Ice skating · Blackie's Pasture | Winter | The skate rack at Blackie's Pasture |
| Snowshoes · Pantoll | Winter | The rack at Pantoll |
| Snowshoes · Mountain Home | Winter | The rack at Mountain Home |
| Sailing · Sausalito Yacht Club | All | On the dock facing the [sailboat](40-watercraft.md#sailing), within boarding range |
| Ride and tame horses | All | Horse Hill Stables |
| The Dipsea | Summer | Marshal June at Lytton Square |

Move the existing rows from Around town with their records, icons and actions intact. Sailing is a new shortcut to an existing boat. Use the club because its [water stays open in winter](48-seasons.md). Leave an occupied boat with its skipper. If no boat is available, show **Boat in use** and disable Go.

## Finding and choosing an activity

- Show all nine Outdoors rows in every season. Apply the same visibility rule to every seasonal row in Activities and every card in Stories, both before play and when paused. Keep each in its own tab. Locations, the journal and in-world availability stay as they are.
- Show the required season in text alongside progress. Include season names in Activities search and in the accessible name of each seasonal action. Section counts reflect search results. Browsing, searching and focusing a row never change the world.
- In solo play, keep the usual action when the current season works. Otherwise name the change on the button, for example **Go in Winter**. Click, tap and Enter all take the same path. Keep the manual season toggle.
- Check locks and travel restrictions first. Preserve the existing prompt to end an activity. If blocked or cancelled, stay in the menu with the same season, settings, position and progress. Do not run destination or arrival effects.
- On acceptance, apply the target season through the existing season setting, wait until the destination is ready, then travel or start once. Keep the new season selected and saved. Preserve time and weather settings. Do not switch back when the activity ends.
- Only change season for an explicit seasonal requirement. Keep weather restrictions, story prerequisites and medal requirements. Keep [Fire Season](63-fire-season.md) in summer or autumn when already there. From winter, offer its available action in summer.
- In multiplayer the [host controls the season](48-seasons.md). Guests see off-season rows with **Host must switch to Winter** or the equivalent, with no launch action. Ask the host before changing the season for everyone. Warn if this will end a [Dipsea race](60-dipsea.md). Combine with any leave prompt so there is one decision.

## Acceptance checks

| Input | Expected result |
| --- | --- |
| Search for `Mt Tam` in summer | Both Birch rows appear under Outdoors with their season and existing bests. Summer stays selected. |
| Choose skating in summer, then mountain biking in winter | Arrive first at a usable winter rack, then beside autumn Birch. Reloading keeps autumn. |
| Choose sailing in winter | Board the sloop from the dock with Use. Winter stays selected. |
| Select The Dipsea from autumn | Summer is active. June offers the race from 6 to 11 am and explains when to return at other times. |
| Cancel leaving a taxi shift for skiing | The shift continues in the original season and the menu stays open. |
| View Santa's delivery before the rescue | Its prerequisite is visible with no Go. Santa's story offers **Go in Winter** on the Stories tab outside winter. |
| Choose an autumn trick-or-treat round from summer | The round starts exactly once after arrival. |
| Guest browses skiing in summer, then host accepts a switch | Only the host can initiate the change. Both see winter. Only the host travels. |

Unit tests in `activity-list.test.ts` and `icons.test.ts` check grouping, search, boarding and season decisions. Browser tests cover launches in `69-outdoors-and-seasons.spec.ts`, cancellation in `46-activities-tab.spec.ts` and the shared season in `31-multiplayer.spec.ts`.

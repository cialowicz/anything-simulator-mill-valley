# Speedboat challenges

**Status** — Approved and implemented

Grandma Dot is out of powdered sugar, and she needs it for her famous cookies. You have a 100 mph speedboat. Three challenges on the water, scored to 100 points and medals like the [flight challenges](43-flight-challenges.md).

## Grandma Dot

- She stands at the end of the dock at the **Corinthian Yacht Club** in Tiburon, gray-haired, in a lavender cardigan, with a blue **?** while she has something for you. Talk to her with **E**.
- She offers her three challenges, each with your best, and a short briefing before **Let's go!**.
- While you're on the sugar run, she waves you in.
- She's on the [Activities tab](46-activities-tab.md) under **Speedboat challenges**, with your medals, and **Go** stands you beside her.

## Starting and stopping

As for flight challenges ([starting](43-flight-challenges.md#starting)):

- **Let's go!** puts you at the helm of the speedboat moored at Richardson Bay Marina, repaired, stopped on the water off the marina and facing down the course. Not during a match, while wanted, knocked out or held. A running activity ends first.
- Getting out of the boat abandons the run, and **X** quits it. **Delete** races it again while it runs, and for 30 s after it ends ([racing again](24-activities.md#time-trials)). A capsized boat rights itself on **R**. Touch screens show **Retry** (Upright while capsized).
- The weather is whatever it is: a rough day makes a harder run.

## Buoy gates

A gate is two buoys 28 m apart. Pass between them, going the right way, to count it. The next gate's buoys are bright gold, those after it orange, and gates you've passed or skipped are taken away. The gold beacon, the minimap and the HUD point at the next gate, then at the finish.

## The challenges

| Challenge | Level | Course | Finish | Points |
| --- | --- | --- | --- | --- |
| **Grandma's Sugar Run** | 1 | From Richardson Bay Marina down the bay, round the tip of Belvedere and up to Grandma's dock, about 6 km, with 5 gates to show the way (worth nothing) | Stop (under 2 m/s) within 25 m of the end of her dock | Sugar 60, time 40 |
| **Dot's Slalom** | 2 | Her old race course: 10 gates weaving across upper Richardson Bay, 40 m either side of the line | Through the last gate | Gates 60, time 40 |
| **Golden Gate Dash** | 3 | Her record run: down Richardson Bay and the Sausalito waterfront to Horseshoe Cove, 7 gates | Through the last gate | Gates 60, time 40 |

Every gate and the straight line between one and the next is over water deep enough for the boat, clear of piers and houseboats.

## The sugar

- Three white sacks of **powdered sugar** ride in the cockpit.
- **It spills when the boat is thrown about**: hard turns, slams off the waves, knocking into things. The boat's acceleration, smoothed over 0.2 s, is measured, and while it's over 0.6 g (6 m/s²) the sugar loses 1.2% a second for each m/s² over. Opening the throttle straight on calm water spills nothing; full rudder at speed loses several percent a second.
- Each spill puffs white over the stern. The HUD shows how much is left, and Grandma's sugar gets a warning at every 10% lost.
- A capsized boat loses the lot, and the run ends.

## Scoring

- **Gates**: the share flown through.
- **Sugar**: the share left, only if delivered.
- **Time**: full points at or under par, none at twice par, only on finishing.
- Medals at **50** (bronze), **70** (silver) and **90** (gold). A run gives up at twice par plus 60 s.
- Your best score and medal for each are saved with the other activities, and listed in the journal. The results card shows each part.
- **Grandma's verdict** on delivery depends on the sugar: at least 90% "Not a grain out of place! Cookies at four.", at least 50% "Some's missing, dear, but it'll do for a small batch.", above none "That's hardly enough to dust one cookie.", and none "You've brought me an empty sack, sweetheart."

## Acceptance checks

These are unit tests in `tests/unit/speedboat-challenges.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Courses | On the real map there are the three, levels 1 to 3, their parts adding to 100. Every gate, the start and each leg between them is over water at least 1.5 m deep and clear of anything solid. |
| Grandma | She stands on her dock over the water, within 40 m of the sugar's finish, and the speedboat used is at Richardson Bay Marina. Without the docks there are no boat challenges and she isn't placed. |
| Gates | Gates count in order, a skipped one is lost, and passing outside one doesn't count. The slalom ends through its last gate, timed. |
| Delivery | The sugar run ends only stopped within the finish, not passing through at speed. Points are the sugar left and the time. |
| Sugar | Steady speed and gentle turns spill nothing. A hard turn spills more the longer it lasts, and a knock spills some at once. Capsizing spills it all and ends the run. |
| Handling it | A speedboat driven straight at full throttle on calm water spills under 1%; weaving at full rudder for 10 s spills over 20%. |
| Driveable | An autopilot steering for each gate finishes every course on the real map; taking its turns gently it earns at least silver on the sugar run. |
| In the game | Talking to Grandma and going puts you in the speedboat at the start. Getting out abandons it. Delete starts it over. Finishing saves the best. |
| Saving | Saved bests load back. |
| Activities tab (`activity-list.test.ts`) | A Speedboat challenges section lists Grandma with your medals, and Go puts you beside her. |
| Touch (`touch-layout.test.ts`) | In a boat during or just after a challenge, there's a Retry button. |
| In the browser (e2e, `47-speedboat-challenges.spec.ts`) | Talk to Grandma Dot and take the sugar run: you're in the speedboat, the HUD shows the sugar and the gates, the sacks ride aboard, and driving moves you toward the first gate. Stopping at her dock with the sugar shows the results card. |

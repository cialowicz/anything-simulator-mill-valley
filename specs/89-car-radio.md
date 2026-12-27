# Car radio

**Status** — Approved and implemented

Get in the Maluch, press **/** and drive down to the waterfront with Radio Sausalito on. Get out, take off in the Cessna, and it comes back on with the same station. When Mayor Rosa calls, the music dips.

## At the wheel

| | Keyboard | Touch | Gamepad |
| --- | --- | --- | --- |
| On or off | **/** | the panel's power button | **More → Radio**, then a station or **Off** |
| Station before, after | **,** and **.** | the panel's arrows | the same list |
| Any station | | **⋯ → Radio**, then the station or **Off** | the same list |

- **What has one**: cars, rally cars, trucks, vans, buses, emergency vehicles, and every aircraft you sit in, for whoever's driving or flying and for a passenger. Not the Formula cars, tank, tractor, snowmobile, two-wheelers, boats or hang glider (`hasRadio`).
- **/** turns it on at once, with nothing to confirm. It starts **off**, so nothing connects to a station until you ask.
- **,** and **.** go round the list, wrapping at both ends, one station a press. With the radio off they only say how to turn it on.
- **It goes with you from vehicle to vehicle**, aircraft included: the same station, on or off as you left it. On foot, or in something without a radio, it's quiet, and it picks up again in the next one that has it. It lasts until the page is reloaded; nothing is saved.
- Each player has their own radio, even sharing a ride. Nothing about it goes to other players.
- The keys are in the [bindings](../src/controls/bindings.ts). Firefox opens its quick find on **/**, so the game keeps that key to itself while you play.
- <a id="the-first-time"></a>**The first time** you get in something with a radio, a tip says how to turn it on and change stations, in the words of what you're playing with, for 9 s. It takes no clicks and doesn't stop the game, and waits for a [starting title](88-starting-titles.md) to go. It's shown once on each device, and goes early once you've turned the radio on.

## The panel

A small panel of its own (`src/engine/car-radio.ts`), while you're in something with a radio.

- **Off**, it's only the power button, so it hardly covers the road. **On**, it has the power button, the arrows, the station's name and, under it, the [song](#the-song). In place of the song: **Tuning…** until it plays, **No signal** when it can't, or **Tap for sound**.
- **By touch** the buttons are at least 44 px, and work with another finger on the stick.
- **With the keys** they're labelled **/**, **,** and **.** instead, since the mouse is steering the view.
- **On a gamepad** there are no buttons: it shows the station and song while the radio's on, and nothing while it's off.
- **On a phone** it's shallower. What doesn't fit ends in `…`.
- **Its place.** It goes beside the speed panel, or the next panel with room (`freeSpot`), clear of the other panels, the prompt and the touch controls, and off your car and the road ahead unless the screen's too small. It stays there until something covers it, so it doesn't jump about. With no room for all of it there's just the power button. The power button is at the right-hand end, so it's in the same place on and off.
- It goes while the game's paused, while a cut has the screen black, and behind an open **⋯** menu.

### The song

Some stations say what they're playing in a way a web page may read: **KEXP**, **BFF.fm** and **TruckersFM**. The panel shows `Skating · Andrew Bird`, asking the station's own server as it starts playing and every 20 s after, only while it's playing and the game isn't paused. It can run a little ahead of or behind the music. While someone's talking, when the answer makes no sense or doesn't come, and for the other stations, it says what the station is: `Jazz from San Mateo`.

The others: KCSM and KPFA name the song in the stream itself, but their servers don't let a page read that part. Radio Sausalito's does, and was blank on December 26, 2026. KQED, KALW and KWMR sent no song, and OOC Radio sends none.

## Stations

Live streams, each from the station's own server, with no account. The address, and how loud it was when measured on December 26, 2026, are in `src/gameplay/car-radio.ts`.

| Station | What you hear | Loudness |
| --- | --- | --- |
| [Radio Sausalito](https://radiosausalito.org) | Jazz and Southern Marin news | −15.0 LUFS |
| [KWMR](https://kwmr.org) | West Marin talk and music | −19.0 |
| [KCSM 91.1](https://kcsm.org) | Jazz from San Mateo | −12.9 |
| [BFF.fm](https://bff.fm) | Independent San Francisco DJs | −19.7 |
| [KALW 91.7](https://www.kalw.org) | Local news, culture and music | −14.2 |
| [KEXP](https://www.kexp.org) | Indie rock and new music | −16.4 |
| [KPFA 94.1](https://kpfa.org) | Public affairs and eclectic music | −21.6 |
| [KQED 88.5](https://www.kqed.org) | News and public affairs | −14.4 |
| [TruckersFM](https://www.truckers.fm) | Pop and driving shows | −8.5 |
| [OOC Radio](https://oocradio.com) | Hits, for gamers | −7.9 |

**Left out**

- LTBR.FM: [its music is AI-generated](https://www.ltbr.fm/rights), and we don't want that.
- Radio Raxxla: nothing found says how its music is made.
- [SomaFM](https://somafm.com/legal/tos.html): its terms rule out other people's apps.
- KFJC, KPOO, KZSU and KALX: their servers don't let a page mix their audio (no CORS header), so they couldn't be levelled, dipped or muted with the game.
- KDFC: the address found returns 404.

These are live and unfiltered: a station can play an ad or a swear word. None of them has been asked about being in a game. [SomaFM aside](#stations), none was found to forbid it, but ask before giving the game a wider audience.

## Sound

- One `<audio>` element goes through the game's own mixer, straight to [the way out](10-sound.md#cabin): the Volume setting, **M**, pausing and going under water all apply to it. It doesn't echo, and the car's body doesn't muffle it.
- **Radio volume** in [Settings](09-settings.md#options), 0 to 100%, starts at 70%. It's on top of Volume. There the radio is well over your engine idling or coasting and the sounds of the town, and about level with it at full gas. (It started 3 dB quieter, and got lost under the engine.)
- <a id="levelling"></a>**Every station plays equally loud.** They differ by 14 dB as broadcast. The radio measures what it's playing the way the ear hears it (the K weighting of BS.1770) and eases its gain toward −13 LUFS, by no more than 14 dB down or 12 dB up. It starts from the loudness in the table, so there's no jump on tuning in, and follows over about 10 s, so songs keep their own louds and softs. Quiet passages count for little, and silence for nothing: a pause isn't turned up.
- During a [story radio call](10-sound.md#the-radio) it drops by 12 dB over about 80 ms and comes back over about 400 ms when the call ends. A second call straight after keeps it down.

## Connection

- It connects only while the radio's on and you're in the vehicle. Off, getting out, changing station and hiding the page disconnect at once. It's always live, never catching up on what was buffered.
- Paused, muted or turned down to nothing, it stays connected, silent, for 20 s, so a look at the map doesn't lose the station. Then it disconnects, and tunes in again when you're back.
- **It reconnects by itself.** After an error, 8 s without starting or 8 s of nothing new, it tries again after 1, 2, 4, 8 and 16 s, then every 30 s. It says **Tuning…**, and **No signal** from the third failure on. Changing the station or turning it off and on tries at once. The game never waits for it.
- A browser may refuse to start sound without a click, tap or key press, as after starting with a gamepad. It then says **Press a key for sound** (**Tap for sound** on a touch screen), and the next one starts it.

## Verification

| What | Where |
| --- | --- |
| Which vehicles have a radio; on, off and round the stations; the station going with you from vehicle to vehicle; the touch and gamepad lists; the tip's words and showing once | `car-radio.test.ts` |
| Finding the panel a place; reading each station's song, and nonsense; asking every 20 s, only while playing, and ignoring a late answer from the station before | `radio-panel.test.ts` |
| One stream at a time, late events from the station before ignored, retries and their waits, a refused start, silence without sound, staying connected through a short pause | `radio-stream.test.ts` |
| Levelling: every station within 1 dB of the others at the start and after a change, silence not turned up, limits. The dip for a call, and two calls in a row | `radio-stream.test.ts`, `sound-system.test.ts` |
| Nothing connects until **/**; the tip; stations round; steering while it plays; pausing; getting out; the same station in an airplane, with the panel clear of the flight controls; no signal and back; the panel's buttons by touch, its song, and its place on an iPad, phones and a computer; the volume setting. Local made-up audio, no station contacted | `tests/e2e/89-car-radio.spec.ts` |

Not in the automated tests: the real stations. On December 26, 2026 all ten were tuned to in the built game, in Chromium: each started within 2 s and was heard through the mixer. Do that again when an address changes: a server can answer and still not allow mixing, as BFF.fm's usual address does. Not yet tried in Safari or on an iPad.

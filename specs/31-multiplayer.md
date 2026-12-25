# Playing together

Up to 12 players on the home network play in one game, served from the Mac by `npm run lan`. Each player uses a browser, and the iPads use Safari. This spec grows phase by phase (see the [roadmap](../ROADMAP.md)). So far it covers the server, the lobby, seeing each other in the town, riding together, and one shared town with the same traffic, people and animals for everyone.

The [Formula grid](64-formula-racing.md#4-from-the-menu-to-the-flag) is optional in a shared town. Each client drives its own car. The server manages entry, numbers, start time, AI, [race contact](70-formula-contact-and-ghost.md#racing-wheel-to-wheel), ordered gate crossings, results and a 15-second disconnect grace period.

## The server

`npm run lan` builds the game and serves it over HTTPS, as described in [Playing on the home network](00-project-scaffold.md#playing-on-the-home-network). The same port also carries the game's live connection, a WebSocket at `/ws`.

- **`GET /net`** answers `{"lobby": true}`. The game asks for it at startup. A copy of the game served anywhere else, such as a static host or `npm run preview`, gets no answer, so it shows no **Join game** button and plays alone exactly as before.
- **Every message is JSON.** The server checks each one's shape and drops anything else.
  - A message over 4 KB closes the connection.
  - A player sends at most 120 messages a second, and the rest of that second is dropped before it's even read. A "taken in" (below) never counts and is never dropped. The game itself keeps well under that (see [Staying within the limit](#staying-within-the-limit)).
  - Messages over 1 KB (the shared town's snapshots, the lobby) go compressed, at zlib's fastest level, to every browser (they all ask for it).
- **At most 32 connections at once,** seated or not (twelve seats, with room for reloads); past that a new one is turned away until some go. A connection that hasn't said hello within 5 seconds is closed.
- **The lobby goes out at most 15 times a second, and only when it changed.** The first change goes straight away; changes within the next 1/15 s go together once it's up, with any new chat lines. Toggling ready 50 times a second had sent the whole lobby to everyone each time.
- **Damage is kept only for the town's own vehicles:** the fleet, as every device lays it out, and the parked cars. Made-up names had filled the lobby's list of vehicles and pushed out real ones.
- **Every 10 seconds the server pings each connection.** One that hasn't answered the previous ping, and hasn't sent anything since, is treated as disconnected. Anything a device sends counts as an answer: a browser reads a ping only as fast as its page takes in what came before it, so a page busy drawing (a slow iPad) could miss two pings while still sending its updates 15 times a second, and was dropped mid-game.
- **One bad message doesn't stop the server, or a page.** A message, a town step or a send of snapshots that throws is logged and skipped; the lobby, the match and the party carry on. A page passes over a message it throws on (from a newer or broken server) and takes in the rest.
- **A page that stops taking messages in** (frozen, its socket still open) gets no more of others' poses once 256 KB are waiting for it, rather than piling them up in the server's memory.
- **Vehicle models are looked up only among the game's own.** A model named after something every object has ("constructor", "toString") matches nothing.

## Joining

The start menu shows **Join game** next to Play when the server answers. Join game opens the lobby in place of the menu.

| Input | Expected result |
| --- | --- |
| Join game | Connects and takes a seat under the name from the character creator, or the name used last time. |
| The 13th player joins | Seats stay as they were. That player sees "The game is full (12 players)." |
| A dropped connection, such as an iPad going to sleep | The player shows as *away*. Reconnecting within 60 seconds takes back the same seat: name, team, host. After 60 seconds the seat is freed and the lobby says the player left. |
| Leave | Gives up the seat at once and goes back to the start menu. |

A browser tab remembers its seat with a random token kept in the tab's session storage. Two tabs on one device are two players. A duplicated tab copies that storage, token and all; so a tab with a token from storage asks the other tabs whether it's theirs, and if it is, takes a fresh one before joining, rather than the two taking each other's seat in turn. The server never sends anyone's token to other players.

**A stable LAN session.** At startup the host copies the built game to a temporary directory and serves that copy. The welcome message, page, scripts and shared town map use the same build even if a test or another build replaces `dist`. A normal exit removes the copy. Restart the host to switch versions.

**An out-of-date page.** The server tells each page which build of the game it serves (the built entry script's name, which carries a content hash). A page running an older build, left open while the Mac's game was updated, shows "The game on the Mac was updated. Reload to play together." with a **Reload** button, over the lobby and the game alike. Until it reloads it can't share the town properly, since it runs the old code. Pages from before this check can't show it; reload them by hand once.

## Names

- A name is trimmed, with runs of spaces collapsed and control characters removed.
- It is cut to 16 characters. An empty name becomes "Player".
- A name already taken, ignoring case, gets a number: "Sam", "Sam 2", "Sam 3".
- Changing your name in the lobby is remembered by the browser for next time.

## The host

The first player to join is the host, marked with a crown. Only the host can:

- pick the game type and arena
- shuffle the teams
- start the game, and end it

When the host leaves, or the host's seat is freed after 60 seconds away, the player who has been in the lobby longest and is still connected becomes host (anyone, if everyone is away). The chat says so.

## Game types, arenas and teams

| Game type | Arena | Teams |
| --- | --- | --- |
| **Co-op** (the default) | None. The whole town, with missions from the shared story. | None. Everyone is on one side. |
| **Deathmatch** | Downtown Mill Valley, Richardson Bay Airfield or Tam Valley Elementary | None. Everyone for themselves. |
| **Capture the flag** | Downtown Mill Valley, Richardson Bay Airfield or Tam Valley Elementary | Red and Blue |

- **Changing the type** to capture the flag puts each player on the smaller team, in the order they joined. Ties go to Red.
- **Joining a capture-the-flag game** also puts you on the smaller team.
- **Players can switch teams themselves** while in the lobby, not once the game has started (nor can the host shuffle them then).
- **Shuffle** deals the players out to Red and Blue at random, as evenly as possible.
- **Downtown Mill Valley** is the arena until the host picks another. The arena is kept when the type changes.

## Ready, start and end

- Each player taps **Ready**. Changing the game type or the arena makes everyone not ready.
- The host's **Start** works only when every connected player is ready. Capture the flag also needs at least one connected player on each team. Otherwise Start explains what's missing.
- **Starting** shows everyone **Enter game** with the game type and arena. Each device needs a tap of its own, so that sound can start and a mouse can be captured. A player who joins during a game sees the same button.
- **Ending the game** (host only) takes everyone back to the lobby and makes everyone not ready.
- **The lobby button** in the start menu, reading Join game or Lobby once you've joined, opens the lobby again from the pause menu.

Entering a game puts everyone in the same town, as described in [In the town together](#in-the-town-together). Deathmatch and capture the flag are played as in [Matches](#matches); co-op missions arrive in phase 5.

## Chat

The lobby has a chat. A message is up to 200 characters, and longer text is cut.

- A player can send 5 messages in any 5 seconds. Past that, the sender sees "Slow down".
- The server keeps the last 50 lines and sends them to anyone who joins.
- System lines tell everyone when someone joins, leaves, becomes host, or starts or ends a game.
- Messages are shown as plain text, never as HTML.

## In the town together

In free roam, [player dinosaurs](76-play-as-a-dinosaur.md) send their species, move, gait and animation time with the on-foot pose. The host resolves panic, sandwiches and toppled signs. New arrivals see current food and fallen signs without replaying past calls.

Once you've joined the lobby, everyone else who has joined appears in your town, and you in theirs. This holds whether or not a game has started.

### What each device sends

Your device sends where you are 15 times a second, even while paused, whatever its frame rate (what's left of each frame carries over to the next; after a hitch it sends one, not a burst). Each update has your position and heading, plus one of these:

- **On foot:** your walking speeds, jumping, swimming, diving, parachute, the weapon in your hand and its aim, a reload under way (its progress), aiming down the sights, binoculars up, and a tumble or knockout as your body's center and orientation, with a [rag doll](34-ragdolls.md)'s 16 points relative to its pelvis. [Riding](18-weapons.md#while-riding) a horse or bike with the pistol out, where it aims too.
- **In a vehicle:** its model, paint and [looks](21-garage.md#wheels-stripes-plates-and-finishes) (wheels, stripes, plate and finish), its position and rotation exactly as your screen draws it (a bike's lean included), its speed and steering, its siren and cargo ramp, and its damage: its condition, whether it's on fire or burnt out, and how many dents it has.

The server checks every update: numbers must be finite and inside the map, and names come from fixed lists. Each update is stamped with the server's clock when it arrives. Fifteen times a second, the server passes the new updates on to everyone else. Each update can carry what you fired and set off since the last, your rockets in flight and the police cars chasing you (see [What everyone sees and hears](#what-everyone-sees-and-hears)).

### How others are drawn

- **Smooth motion:** others are drawn 150 ms behind the newest update, blended between the two updates on either side. Headings take the short way around, and a vehicle's rotation is blended along the shortest arc.
- **Big moves:** a move of more than 50 m between two updates, such as a teleport, jumps straight there instead of sliding.
- **Characters:** each player looks like their own character from the creator. A player's look goes to the server on joining and whenever it changes.
- **On foot** they walk, run, jump, swim, dive, hang under a parachute, carry their weapon and tumble as they do on their own screen. Their hands move as on their own screen too: a bat swings, fists punch, claws swipe and jab, a gun kicks back with each shot, comes up to the eye to aim down the sights and dips to reload, and binoculars go up to the eyes ([animation](33-animation.md)).
- **In a car or plane** you see the vehicle, with spinning wheels or propellers, steered front wheels, the siren's lights and the ramp. Its damage shows as on its driver's screen ([car damage](14-car-damage.md)): steam, then smoke, from the engine as its condition drops, flames while it burns, a sooty shell once it's blown up, and each dent it takes pressed into the body where it hit, in step with the vehicle as drawn: a dent arrives as it's taken, but others are drawn a moment behind, so it waits until the drawn vehicle counts it (up to 2 s). Pressed in on arrival, one taken just after getting in was lost, and others were smoothed out again at once as if repaired. Getting into a vehicle that's already dented sends its last dozen dents; one repaired or towed back is smooth again. **On a bike or motorcycle** their character rides it, holding out the pistol if they have it [drawn](18-weapons.md#while-riding). **In a boat** their character sits at the helm, and a sailboat's boom swings out (and its sails flap) as on their screen ([watercraft](40-watercraft.md)).
- **Name tags** hang just above heads, or a vehicle's roof, within 150 m, underlined in the player's color. The big map covers them.
- **What they're up to** shows as an icon before the name: 🔒 in jail, 💫 knocked out, 🚨 wanted by the police, 🏁 in an activity (a time trial, a delivery, a photo hunt), or 💬 typing in the chat; only the one that matters most, in that order. Each update carries it.
- **Leaving:** a player who stops sending for 3 seconds, or whose seat is away, disappears until they send again. The 3 seconds count against the newest news from the server, not the device's clock, so a device that stalled for a moment (its messages still waiting) doesn't lose everyone, or the ride it's in.

Each player has a color, from a palette of 12 in seating order. In capture the flag, players take their team's color instead.

- **Solid vehicles.** Other players' vehicles are solid, where your screen draws them: your vehicle bounces off theirs as off a car in traffic (their device does the same with yours), and on foot they shove you aside, or knock you down if they're moving fast. Other players on foot aren't solid. Shots hit other players only in a match (see [Matches](#matches)).
- **Heard.** Other players' vehicles sound like yours. The nearest one within 30 m, or the nearest car in traffic if that's nearer, plays its engine at its driver's throttle (each update carries it); their aircraft are heard overhead, [each with its own engine](10-sound.md#other-aircraft), and their horns and sirens are their vehicle's own.
- One of the town's vehicles someone else drives leaves your town while they drive it (see [Vehicles everyone shares](#vehicles-everyone-shares)).

### Emotes

- **Z** opens a picker for 3 seconds, shown in the prompt: **1 Wave · 2 Point · 3 Cheer · 4 Hands up**. While it's open, 1–4 pick an emote instead of a weapon. On a touch screen, tap the waving hand beside Chat to choose one while playing together on foot.
- Picking one puts away what's in your hand and plays it: a wave (2.5 s), pointing straight ahead (2 s), both fists pumping overhead (3 s) or hands up (4 s). It stops early if you walk off, get in something, jump, swim or are knocked down, and can't start then.
- Each update on foot carries the emote playing, and others see your character do it ([animation](33-animation.md)). You see it too, in third person.

### Riding together

Several players can ride in one vehicle. Whoever gets in first drives it, and the others ride along as passengers.

| Vehicle | Seats | Vehicle | Seats |
| --- | --- | --- | --- |
| Minivan | 7 | Fiat 126p, compact, coupe | 4 |
| RS Wagon, SUV, hatchback, sedan, wagon, police cruiser, off-roader | 5 | Trail pickup (one bench) | 3 |
| C-130 Hercules (2 in the cockpit, 10 in the hold) | 12 | Sports car (side by side) | 2 |
| Cessna 172 | 4 | Scooter, sport bike, cruiser (a pillion seat) | 2 |
| de Havilland Beaver | 6 | Piper Super Cub, TS-11 Iskra (one behind the other) | 2 |
| | | Bicycles, dirt bike | 1 |

Every vehicle's count is `seats` in `src/gameplay/vehicles.ts`. The driver's seat is seat 0. The front passenger seat is seat 1, then the back rows from left to right.

- **Getting in.** Walk up to a vehicle another player is driving and the prompt reads, for example, "E · Enter SUV with Sam". It's offered within 3 m of a door, while the vehicle is going under 1.5 m/s, and on the ground. Pressing E takes the free seat nearest to you. Their vehicle wins over the parked copy of it on your device. A full vehicle offers nothing.
- **Riding.** You can't drive or shoot. Fast travel (or **Go to**) takes you out of your seat and away. The chase camera follows the vehicle as your screen draws it, and `V` switches to the view from your seat. The touch screen shows only Use (to get out) and the actions menu. The message line says "Riding with Sam · E to get out".
- **What you send.** A seat pose names the driver and your seat number, along with where your seat is, for the map and your name tag. The server checks it like any other pose: the driver's id is a short word and the seat is a whole number from 1 to 15.
- **Two players, one seat.** If two passengers take the same seat at once, whoever joined the lobby first keeps it. The other moves to the next free seat, or is put out beside the vehicle if there's none ("No seat left").
- **Getting out.** [Use E twice while moving or airborne](72-flight-effects.md). Iskra passengers eject independently and also get a parachute when their pilot ejects. In other vehicles E puts you out beside your seat's door, on your own feet. Out of a car moving faster than 4 m/s you tumble, as a driver does. In an airplane in the air, you bail out beside your seat's door in free fall, and from the C-130's hold with its ramp down, out the back, as the pilot can. In any other vehicle in the air, you're told "Land before exiting".
- **When the ride ends.** If the driver gets out, drives off in another vehicle, leaves, or isn't seen for 15 seconds, you're put out where your seat was ("Your ride's over"). The driver you ride with gets 15 seconds rather than everyone's 3, so a stall or a Wi-Fi hiccup on their device holds the car still instead of dropping you on the road; a driver whose seat goes away (disconnected) still ends the ride at once. If you're knocked out, you slump out beside it.
- **How passengers are drawn.** Inside cars and airplanes, passengers are hidden, as drivers are. On a motorcycle's pillion seat, the passenger sits behind the rider. The driver sees "Sam hopped in" when someone takes a seat. Since passengers can't be seen inside, everyone in the vehicle lists the others under [Aboard](08-player-and-carjacking.md#whos-aboard), in their player colors, with the driver marked *driving*.
- **What a passenger hears.** The vehicle's own engine, as its driver hears it: its revs follow the driver's throttle and its speed, through the gears, and its siren wails when on. A passenger still sees no speedometer.

| Check | Pass condition |
| --- | --- |
| Seat counts and places (`seats.test.ts`) | Every vehicle has the seats in the table. Each seat is inside the vehicle and at least 0.35 m from every other, and seat 0 is the driver's eye. The C-130's passengers sit in the hold, and a pillion rider sits behind the rider. |
| Taking a seat (`seats.test.ts`) | The free seat nearest you, never the driver's, or none when it's full. Of two players in one seat, whoever joined first keeps it, and the other moves to the next free seat or has none. |
| Who is here (`presence.test.ts`) | A player 3 s behind the newest news from the server is gone; a device whose clock ran on through a stall, with no newer news, still sees them. The driver you ride with stays for 15 s, unless their seat is away; out of the car, 3 s again. |
| Out of date (`build.test.ts`, `lobby-server.test.ts`) | The build is the entry script's hashed name. The server's welcome carries its build; a client running another says it's out of date, and one running the same doesn't. |
| Heard and solid (`remote-sound.test.ts`, `player-collisions.test.ts`) | A car you ride in plays its own engine at its driver's throttle (guessed from its speed when an update lacks it); an airplane drones as one. The nearest engine within 30 m is chosen from traffic and players alike. Your car driving into another player's stops against it, and a fast one knocks you down on foot. An update's throttle is kept between 0 and 1. |
| Friends (`presence.test.ts`) | Everyone is a friend in co-op and before a game starts. In capture the flag only your own team, and no one when you have no team. In deathmatch no one. |
| Edge tabs (`edge-tags.test.ts`) | A friend on the minimap has no tab. One due north, east, south or west gets a tab centered outside that side, its stem at the middle; one off a corner sits on the side its line leaves by, near the corner. Every tab covers its stem's spot and stays within its side. Two friends in the same direction: the nearer keeps the spot, the farther moves out a row; with one row, the two overlap, both names showing. Friends a little apart along a side slide clear, the nearer keeping its spot. Three crowding one side overlap evenly, each in front of the one before it, every name and stem showing. Friends in one spot share a tab with "+N". Too little room puts the tabs over the frame. A tab behind never shows past the end of the one in front, and a long name is cut at 84 pixels. The distance uses the game's units. |
| Edge tabs in the browser (e2e) | In co-op, two players 400 m apart each see the other's tab outside the minimap, on its right and left side, with a distance. Going to the other puts them on the minimap, and the tab goes. |
| Seat poses (`presence.test.ts`) | A seat pose is accepted with only its known fields. A bad driver id or a seat outside 1–15 is refused. Poses blend within one seat, and hold across a change of seat or driver. |
| Wound headings and fast moves (`presence.test.ts`) | A heading wound past many turns is wrapped to within half a turn, and a speed past its range is cut to it; neither drops the update, which would make its player vanish from other screens. A value that isn't a number still does. |
| Riding along (`passengers.test.ts`) | Offered within 3 m of a door, ahead of the parked copy, but not while the vehicle moves, flies or is full. You ride in your seat as it moves, and can't drive, shoot, travel or reset. Getting out works beside your seat's door, tumbling over 4 m/s. An airplane in the air says to land, and the C-130's open ramp drops you in free fall. A ride that ends puts you out where you were. A contested seat moves you or puts you out. A knockout slumps you out. Touch shows only Use and the actions menu. |
| Riding together in the browser (e2e) | One player takes the RS Wagon's wheel. The other is offered "RS Wagon with (name)", gets in beside them, and the driver sees "(name) hopped in". The passenger is carried over 10 m as the car drives, and gets out on foot beside the car. While they ride, the driver's Aboard list names the passenger and the passenger's names the driver as *driving*. |


### The map

Other players show on the minimap and the big map (Tab) as dots in their color, with their names on the big map.

**Tabs on the minimap's edge.** A friend who is off the minimap gets a tab on the outside of the minimap's frame, like a folder's tab, in the direction they are, so you can head their way without opening the big map. A tab reads, for example, **Mom 0.4 mi**: their name and how far they are across the ground, in the same units as Directions. A short stem in their color runs from the tab to the frame and points at the exact spot where the line from you toward them leaves the minimap (heading up, as the minimap is: the minimap turns with you). The tab's edge facing the map is in their color, like their name tag.

- **Who's a friend.** Everyone in co-op, and everyone before a game starts, whatever type is picked. In capture the flag, only your own team. In deathmatch, no one: a match doesn't tell you where your rivals are.
- **Only off the map.** A friend whose dot shows on the minimap, more than 4 pixels inside its edge, has no tab. Zoom changes with what you're in (on foot, driving or flying), so a tab comes and goes with it.
- **Which side.** Above the minimap for friends to the north, below it for the south, and on its left or right side for the west or east. Tabs above and below read across. Tabs on the sides stand on end, as on a book's spine: the right side's read downward and the left side's upward. A tab stays within its side's length, so tabs on different sides never meet.
- **Over its stem.** A tab always covers the spot its stem points at, at least 6 pixels from either end. Within that it sits centered on the spot if it can.
- **Overlapping.** The nearest friend is placed first. Tabs on one row slide along their side to stay clear of each other, the farther friend's tab moving first, so the nearest keeps its spot when it can. Where there isn't room, they overlap as browser tabs do: each tab's end tucks behind the next one along, which is in front, by the same amount for all of them, as little as the room allows. So a tab's start, its name, shows, and a tab behind never shows past the end of the one in front. A tab that would hide a name or a stem on its row moves out a row instead, away from the minimap, with a longer stem passing behind the tabs nearer the frame. If no row has room for it, it goes on the innermost row where every name shows, or failing that, where the most of them shows.
- **Rows.** A side has as many rows (up to 3) as fit between the frame and the screen's edge or the next panel. Where not even one fits, as at the left on a phone, the tabs overlap the frame instead of leaving the screen. Below, they lie on the map's own bottom edge instead, so they don't cover the [forecast](20-water.md#the-forecast) or the place and time.
- **Together in one tab.** Friends in the same spot, such as a car's driver and passengers, share one tab: the nearest's name and how many more, as **Arthur +2 9.4 mi**, with the edge facing the map striped in all their colors. Friends count as in the same spot when their stems are within 3 pixels and their distances differ by under 30 m or 5%.
- **The objective** has a tab too, gold with a star ([straight there](13-navigation.md#straight-there)), alone and together. It's placed before any friend's and shared with none.
- **Long names** are cut short with "…" past 84 pixels (about 14 letters), and so that a tab fits its side. The distance always shows in full on a tab that nothing is in front of.
- **On a small screen** the minimap shrinks but the tabs keep their size.

### Chat in the game

- **Enter or T** opens a chat line at the bottom of the screen. Enter sends, and Esc closes it without sending. With a mouse, Esc also lets go of the mouse, as browsers always do, so the game pauses. The game keeps running while you type, and your keys go to the chat line, not the game.
- On touch screens, chat from the lobby for now. A chat button comes with the touch controls (phase 1).
- **The last 5 chat lines** show above the minimap. Each fades after 10 seconds.
- The same chat shows in the lobby.

### Going to another player

The lobby lists a **Go to** button beside each other player who is in the town.

- **Go to** takes you there on foot and back into the game. You land 3 m behind them, facing the same way, on the ground under them, or on the water's surface where that's higher. If they're flying, you land below them.
- **From a vehicle,** as with fast travel, you're popped out of it and go.
- The chat tells everyone, for example "Leo went to Sam."
- **No Go to in a match:** during deathmatch or capture the flag, the Go to buttons are hidden.

### One time of day

Everyone in the lobby shares one town clock, kept by the server, so the sun, the town's lights, the marine layer and the weather are the same on every screen.

- **The server keeps the clock.** It starts at 2 pm when the server starts and runs one game hour per real minute, like the single-player day. The weather follows the same seeded schedule as in single player, from the game hours since the server's clock started, so it changes at the same moment for everyone.
- **The host sets it.** The host's Time of day and Weather settings apply to everyone: a pinned time (morning, noon, sunset or night) holds there, and Cycle runs on from wherever the clock is. Changing either setting tells the server, which tells everyone at once, and the chat says so, for example "Dad set the time to sunset", "Dad let the day go by", "Dad set the weather to stormy" or "Dad let the weather change". A host's settings go out when they first come in, not each time their connection comes back: someone who took over as host doesn't reset everyone's sky by reconnecting.
- **The first player in brings their clock.** When a player is seated in an empty lobby, which makes them the host, the server's clock takes their time of day, game hours and settings, so the host's sky doesn't jump.
- Other players' own Time of day and Weather settings stay saved in their browser but don't apply while they're in the lobby. The settings show "Set by the host" beside them. Leaving the lobby puts their own settings back, carrying on from the shared hour.
- **Staying in step.** The server sends the clock on joining, on every change, and every 10 seconds, stamped with its time. Each device runs the clock on between updates against the server's time, so pausing, a slow frame or a sleeping iPad never leaves it behind.
- Only the host can change the clock. Anyone else's change is refused with "Only the host can do that."
- **Two moves anyone can bring on.** The island story's dawn moves a cycling clock to morning for everyone ([spec 45](45-mesozoic-mountain.md)). In autumn, anyone going trick-or-treating or to the haunted house outside Halloween's evening moves it to dusk for everyone, from a pinned time too, and the chat says who went where ([spec 52](52-autumn.md#r7--halloween-together)).
- **A slower morning for the Dipsea.** While anyone's racing it, a cycling clock goes at the race's pace, 4 minutes of day to a minute, for everyone ([spec 60](60-dipsea.md#together)).

| Check | Pass condition |
| --- | --- |
| Clock math (`town-clock.test.ts`) | The clock starts at 2 pm and gains an hour a minute, wrapping at midnight. Pinning holds the hour; going back to the cycle runs on from the pinned hour. Game hours for the weather keep counting through any setting. A state sent at one time gives the same hour later by adding the time since. |
| Host only (`lobby.test.ts`) | The host's change applies and is announced. Anyone else's is refused and changes nothing. The first player seated in an empty lobby seeds the clock with their hour, game hours and settings; later players don't. |
| Reconnecting host (`lobby-server.test.ts`) | Sam, who took over as host from Dad, reconnects: the sky stays Dad's night and storm, not Sam's own noon. |
| Duplicated tab (`seat-token.test.ts`) | A reload keeps the token; a copy of a tab's storage in a second tab gets a fresh one, and the first tab keeps its own. |
| Host handover (`lobby.test.ts`) | With the host gone and the next-longest-seated player away, the host goes to the next one who's here. |
| Messages (`lobby-protocol.test.ts`) | A sky message with known time and weather settings, and an hour from 0 to 24 and game hours of 0 or more if given, is accepted with only its known fields. Unknown settings or bad numbers are refused. |
| Over the network (`lobby-server.test.ts`) | A joining player gets the clock. When the host pins the time to night, another player's clock reads 11 pm. Every player's hour agrees within a game minute. |
| In the browser (e2e) | Two players in the lobby. The host sets Time of day to Night, and the other player's sky turns to night with the town's lights on, while that player's own setting stays Cycle. |

## One town for everyone

A player on foot can bring a [pet](79-pets.md). The owner sends the active
species. The host moves each companion, resolves bites and squawks against
the host's attackers, and sends nearby players the companion's pose and action.
A player leaving takes their pet with them. Pets sit out matches.

In the lobby, everyone shares one town. The server runs the townspeople, their dogs, the traffic and its police, the wildlife and the monsters, and every device draws the same ones in the same places. Playing alone, or from a copy of the game with no server, the device runs its own town as before.

### A town for a list of players

The town's NPC systems serve a list of players. Single player is a list of one, so nothing changes there.

- **Spawning.** Cars, people, animals and monsters appear around the players, in the same rings as before (cars 250–800 m away, people 110–340 m). Each new one goes to the player with the fewest of that kind near them, so a player who drives off alone soon has a town around them too.
- **Leaving.** An NPC leaves only once it's farther than its despawn distance from *every* player (cars 900 m, people 420 m, as before).
- **How many.** The town holds the single-player numbers for one player. Each further player adds half again, up to twice the single-player numbers: 2 players get 1.5×, 3 or more get 2×. The server uses Medium's 50 cars and 80 people as the base.
- **Reacting.** Townspeople notice, dodge and stop for every player on foot or driving. Cars stop for every player's vehicle and every player on foot. Dogs and wild animals react to the nearest player, and monsters chase the nearest player they can see.
- **What the town does to a player** goes to that player: a dog's bite or a monster's blow hurts them, a brute knocks them over, a monster's claws damage their vehicle, and running someone over thumps their car and, in a cop's sight, starts a chase for them alone.

### The server runs the town

- **`npm run lan` starts the town** with the lobby. It loads the same map the game uses and steps the town 30 times a second for the players in it: seated, connected, and sending poses in the last 3 seconds. With nobody in the town it rests.
- **Snapshots.** Ten times a second, each player gets the NPCs near them: cars within 900 m, people and dogs within 420 m, animals and monsters within 600 m, and all air traffic. Each one has an id, its position, heading and speed, and what it's doing (walking, fleeing, lying down, its siren). Someone knocked down sends their [rag doll](34-ragdolls.md)'s 16 points. A device gets its next snapshot only after telling the server it has taken in the last, so a slow device gets fewer, never a growing backlog that holds up the lobby's own messages.
- **Drawing.** As with players, each device draws the town 150 ms behind the newest snapshot, blended between the two around it. Something that moved over 50 m between snapshots (respawned) jumps there. One that's gone from the snapshots for 1 second leaves.
- **Between packets.** Match IDs within each kind once per pair of snapshots. Each step still blends positions at its own time and checks whether missing NPCs have expired. A future snapshot cannot bring a missing NPC back early. Changing pairs in either direction must use the corresponding matches.
- **What's solid.** The server's townspeople, animals and monsters bump into the same things as on every device: the buildings, tree trunks, the parks, everything built into the map (the airfields' buildings, the lookout, the stable, Mesozoic Mountain's buildings and fences, the seawall, the lighthouse, Muir Woods) and, in winter, the festive firs (one list of sources, `src/world/obstacle-sources.ts`, shared with the game). Street furniture knocked down and stood up again is each device's own, so the server's don't bump into it.
- **Signals and the sea.** The traffic signals already run on the shared town clock. Fish and sea creatures stay on each device; nobody can touch them.

### What you do to the town

Your device works out what you hit, against the town as it draws it, and tells the server, which applies it for everyone:

| You | The server |
| --- | --- |
| Run into someone in your vehicle | Knocks them down as a rag doll, launched with your vehicle's speed and direction. In a cop's sight it's an offense for you. |
| Run into an NPC car | Stops it, and stuns it for 3 s. |
| Shoot or hit someone, an animal or a monster | Applies the damage and knockdown from your weapon. |
| Fire a gun | People within its alarm radius run. |
| Aim at townspeople | Those in front of the gun put their hands up. |
| Take an NPC car (carjack) | Takes it out of traffic and puts its driver on the sidewalk. Your device takes it at once, without waiting, so you drive off as in single player. The server gives it to the first player to ask. A second asking at the same moment is told so: they're put out beside their copy, which goes, with "Someone else took that car first". |
| Start a time trial or rally stage | [Clears its road](24-activities.md#a-clear-road) of traffic, people and animals for everyone until your race ends or you leave. Taken only from somebody by its start gate. |

- **Your hits show at once.** Someone your car runs into, or you shoot or swing at, falls on your screen at once, as in single player; the server's rag doll takes over when its snapshots say they're down (within 0.6 s).
- **Offenses are your device's.** Whether a cop saw you run someone over or attack someone is decided on your device, against the cops as it draws them, as in single player. An officer at the station knocked flying by a player's vehicle is the server's call, and it tells that player.
- **A chase is yours, seen by all.** The police cars chasing you come out of traffic for you (as a take does) and your device drives them, as in single player. Everyone else sees them chase you (see [What everyone sees and hears](#what-everyone-sees-and-hears)).
- **Someone else's police can be hit.** Your shots, swings and blasts hurt the cruisers chasing another player, and their roadblock, as they would your own chasers: a round wears one by 30% of its damage, a blast by its full force where it caught it, with its shove. Your device sends each hit to the server inside your next update, summed for each cruiser, with hits on players in a match (one entry for each thing another player's device runs); the server checks the cruiser is in that player's latest update and within 950 m of where it has you, and passes it on to that player, whose device wears its cruiser down. Its damage (smoke, fire, a burnt-out shell) shows to everyone with their next updates. Running into one hits it too: the wear a crash at that speed does to your own car, and a shove away from you. Hitting or ramming one is attacking the police: you're wanted, as for any cruiser. A cruiser that's wrecked or leaving stays in its owner's updates, and can still be hit, until it goes.
- **Missions stay on your device.** Monsters a story mission brings (a wave, a nest) are your device's own, alongside the town's; co-op missions come in phase 5.
- **Traffic setting.** In the shared town the traffic is everyone's: your Traffic setting applies again when you leave the lobby.

Every event is checked like a pose: known kinds, ids of NPCs that exist, finite numbers inside the map, and a speed no more than a vehicle's top speed. An event about an NPC more than 30 m from the sender's last pose is dropped, except a shot's or a blast's hit: those count up to 950 m away (nothing is sent to a device from farther), whether the hit reports a point on its target or a blast's center up to 20 m from it.

| Check | Pass condition |
| --- | --- |
| How far hits count (`town-host.test.ts`) | A punch from 40 m does nothing; a rifle shot from 200 m knocks them down, and one from past 950 m doesn't. A blast centered 5 m from someone 60 m off knocks them down. |

### Vehicles everyone shares

The town's own vehicles (your fleet, parked around town) are shared too.

- **Which.** Every vehicle the town starts with (the pickup, the planes, the helicopters, the parked town cars) and every [car parked](28-parked-cars.md) along the streets and in driveways (by its spot), but not your own car (the Maluch you start beside, which each player has) and not cars taken from traffic or chasing you. A device sends the vehicle's id with its pose while it drives one.
- **Your own vehicles.** Your car, and a car you take from traffic, are yours: your pose names them as yours, and the server keeps each under your name (with its model, paint and looks) once you get out, where you left it and as you left it. Everyone else sees it standing there, solid, smoking or burning as it was, until you drive it again. They can shoot it, blast it and run into it: each hit goes to your device (checked by the server: one you've left, within 950 m of them), which wears and shoves your car as its own hits would, without making them wanted. Your device then tells the server its new damage, and where it stands while it's still moving, so it smokes, burns, blows up and lies where it ended up on every screen. Nobody else can take one, they never go home on their own, and they go when you leave the game. The server keeps up to 7 of each player's, letting the oldest go.
- **Claiming.** Getting into one of the town's vehicles claims it. While someone drives it, the parked copy disappears from everyone else's town and they see the driver's instead. Nobody else can get in as its driver; they're offered a passenger seat.
- **Two at once.** If two players get into the same one at the same moment, the server gives it to whoever's update reached it first. The other is put out beside it at once, with "Sam got in first", and sees Sam's instead. Before, both drove a copy of it, and the second took it over when the first got out.
- **The server keeps each town vehicle's state.** Left by its driver, it stays where they left it and as they left it: its condition, burning or burnt out. Damaged while it stands idle (shot, caught in a blast), each device that sees it tells the server, which keeps the worst anyone saw: a copy mended out of one player's sight mends nobody else's. Every device draws it as the server keeps it, and sends no kept vehicle home on its own. A kept vehicle that blows up elsewhere is a charred shell here, without a second blast. One left alone for 10 minutes goes home, mended, for everyone (when each player can't see it), as alone.
- **Where it's left.** When its driver gets out, the vehicle stays where they left it, on everyone's screen. The server remembers where each one was last left, and a player joining later finds them there.
- **Traffic steers round it.** The server's town hears once a second of every vehicle players have left standing (the town's, a parked car moved, or a player's own), with its model, where it stands and which way it faces. Its NPC cars treat each like an empty parked car in single player: they wait behind one left in their lane, steer round it after 2 s, or pass it by changing lane, and plan around a street it blocks. A vehicle damaged at home, never driven, isn't listed: the town already knows its spot.

### Staying within the limit

Every device stays in the shared town however hard its player plays. Holding a gun, firing a chain gun or a Vulcan, hitting several players or cruisers at once, and blowing things up all stay well inside the server's 120 messages a second.

- **One batch of town events per update.** What you do to the town goes out at most 15 times a second, with your pose, as one message of up to 20 events. More waits for the next batch.
- **Batches fit.** A batch stays under the server's 4 KB limit too: what doesn't fit waits for the next, and hits are sent to the centimeter.
- **Aiming is sent 4 times a second.** A gun held up at people (they put their hands up for 3 s) goes out at most every 0.25 s, the newest aim only.
- **Gunshots' alarms are merged.** Alarms within 30 m of each other in one batch go out as one, with the biggest radius. A batch has at most 4.
- **Hits ride in the update.** What you hit of things other players' devices run (players in a match, their chasing cruisers, their cars left standing) goes inside your next update, summed for each one, at most 16 of them; more wait for the next. Hits are the last thing cut to fit the 4 KB limit, and any cut wait too. Before, each target took a message of its own, and hitting two at once with a fast gun took a device past the limit, which then dropped whatever came next: a knockout, the story, a carjack.
- **Snapshots never stall.** A device takes in each snapshot before getting the next, so a slow device gets fewer, never a backlog. Its "taken in" is never counted against the limit or dropped, even from a device that sends too much, so it can't be left waiting for a snapshot that never comes. If none comes for a second all the same, the device asks again.
- **A stalled page isn't a lost town.** Whether the shared town is still coming is judged against the newest news heard from the server, as players are, so a page frozen for a few seconds doesn't tear its town down and build its own for a frame.
- With the most a device sends (15 updates and 15 batches a second, besides its "taken in"s), there's plenty of room left for chat, the lobby, a knockout and the story.

### What everyone sees and hears

Each update a device sends carries what its player did since the last one. The server passes it on with the update, and other devices play it 150 ms behind, as they draw the player.

- **Shots.** Each shot's weapon, muzzle and where it ended, and what it hit. Others see its flash, tracer and puff of dust, sparks or "pow", and hear the gunshot from where it was fired, fading out with distance (heavy guns and cannon carry 500 m, hand guns 250 m). Fast guns send at most 4 shots of each weapon per update. That's enough for the tracers to look the same and still keeps the message small.
- **Rockets in flight.** Every rocket, missile and shell of yours in flight: where it is and how fast it's going. Others see it fly, with its smoke trail, carried on along its velocity between updates. A Sidewinder is marked as one, for its [longer smoke](39-military-vehicles.md#seeing-the-missiles). One missing from updates for 0.3 s is gone.
- **Explosions.** Every blast your weapons or your vehicles set off: others see its fire and smoke and hear its boom. A car in traffic that blows up is the server's, and each device sees that one from the snapshots, so it isn't sent twice.
- **Horns.** Your horn or bicycle bell, heard where you are.
- **Crashes.** Each crash your vehicles have, with its choice of recordings and delays, heard where it happened as you heard it.
- **Where your bullets strike.** Each shot's hit is heard where it lands, as yours: metal on a vehicle, a thud on flesh, a ricochet or debris off the world.
- **Dents.** Each new dent in the vehicle you drive: where and which way, in its own frame, and how deep. Dents are kept when an update has too many shots.
- **Swings.** Each swing of your bat, punch, or Wolfclaw's swipe or jab: which hand, and where it landed if it hit something. Others see your body swing it, hear the whoosh (and the crack where it landed), and see the "pow" there. Swings are kept when an update has too many shots.
- **Police chasing you.** The cruisers in your chase and your roadblock, up to 4, with their models, positions, rotations, speeds and lights. Others see them drive, solid like other players' vehicles, with lights flashing and sirens wailing.
- <a id="hearing-each-other"></a>**Hearing each other.** What a player does on foot is heard where they are, worked out on each device from their pose, with nothing more sent: a footstep each 0.75 m walking (1.15 m running, on whatever ground they're on), a stroke each 1.6 m swum at the surface, a splash as they go in (harder the faster they fell), a thud as they land hard, a grunt each time they're hurt (their update carries when they were last hurt), and the crackle of an eye beam. The nearest other player's jet pack roars where they fly, and a vehicle of theirs on fire, driven or left, crackles like any fire. All of it fades with distance and shifts with motion ([spec 10](10-sound.md#distance)).
- **Only seen and heard.** None of this hurts anyone on another device. What your shots and blasts do to the town goes to the server as events (above), hits on another player's police go to that player ([above](#one-town-for-everyone)), and in a match, hits on players go as before.
- **The weather and the time of day** are already everyone's (see [One time of day](#one-time-of-day)).
- Each update stays under the server's 4 KB limit. If it would be over, the oldest shots are left out first, then the rockets.

| Check | Pass condition |
| --- | --- |
| Batching town events (`outbox.test.ts`) | A gun held up for a second at 60 frames a second sends at most 4 aims, the newest. Alarms within 30 m merge, keeping the biggest radius; far apart they don't; a batch has at most 4. Other events keep their order. A batch has at most 20 events, and the rest wait. |
| Sending effects (`outbox.test.ts`) | At most 4 shots per weapon in an update, the newest. Blasts, horns and swings are kept. An update with many shots and rockets stays under 4 KB. A swing's move, hand and landing point are checked; an unknown move or hand, or a point off the map, is refused. |
| Emotes (`emotes.test.ts`, `touch-layout.test.ts`, `presence.test.ts`) | Z opens the picker, and only then does 1–4 pick (5 doesn't); it closes after 3 s. Each emote plays for its time; walking, or no longer being free on foot, stops it, and it can't open then. Playing together, the hand menu on foot lists each emote; alone, or in a car, they don't. An update carries an emote, and an unknown one is left out. |
| Dents in step (`early-dents.test.ts`) | A friend's dents are held until the pose drawn counts them, then pressed in once, oldest first; held more than 2 s they're dropped, and at most the last dozen are held. |
| Damage (`presence.test.ts`, `outbox.test.ts`) | A vehicle's condition, fire, burnt shell and dent count are carried; out of range or the wrong type, they're left out. A dent's point, direction and depth are sent in the vehicle's frame, kept over shots, and one off the car, not a direction or deeper than 30 cm is refused. |
| Status (`presence.test.ts`) | Jail shows over knocked out, over wanted, over an activity, over typing; each has an icon. Any kind of update carries it, an unknown one is left out (not the whole update), and a blend keeps the nearer update's. |
| Hands (`presence.test.ts`) | A reload's progress, aiming down the sights and binoculars are carried; out of range or the wrong type they're left out, not the whole update. A reload blends along; aiming and binoculars switch halfway. |
| Messages (`lobby-protocol.test.ts`) | A batch of up to 20 valid town events is accepted and a bad one is dropped from it. An update with shots, blasts, a horn, rockets and chase cars is accepted with only their known fields. Unknown weapons, bad numbers, over 4 chase cars or a chase car that isn't a vehicle pose are refused. |
| Busy, not gone (`lobby-server.test.ts`) | With pings every 40 ms and neither answering, a device that keeps sending stays connected, and one that has gone quiet is dropped. |
| Staying in the town (`lobby-server.test.ts`) | A device aiming and firing every frame for 3 s still gets its snapshots, and its shared town stays on. A device sending 200 messages a second, far past the limit, still gets its snapshots, and its shared town stays on. |
| The limit (`lobby-server.test.ts`) | In one second, 300 "taken in"s and 100 poses still let a chat line through; past 120, the rest of the second is dropped. |
| Connections (`lobby-server.test.ts`) | A connection that never says hello is closed (5 s; quicker in the test), one that does stays. Past the limit (32; three in the test) a new connection is turned away, and taken again once one goes. |
| The lobby, batched (`lobby-server.test.ts`) | 100 ready toggles in half a second send the lobby at most 12 times, ending as it ended; sending the same again sends nothing. |
| Town vehicles only (`lobby-server.test.ts`, `town-host.test.ts`) | Damage told of made-up vehicles isn't kept; the fleet's and parked cars' is. The server's town knows the fleet's ids and parked cars ('parked-N'), and nothing made up. |
| A message a page can't take (`lobby-client.test.ts`) | One that throws is passed over, and a chat line after it still arrives. |
| Compression (`lobby-server.test.ts`) | A connection that asks for compression gets it, and a welcome over 1 KB arrives whole. |
| Hitting someone else's police (`lobby-server.test.ts`, `escort-hits.test.ts`) | A round on another player's chasing cruiser, as drawn here, sends 30% of its damage for that cruiser with the next update, summed with the other hits on it, and makes you wanted; a blast beside one sends its full force there and a shove away from it. The server passes a hit on to the cruiser's owner only if the cruiser is in their latest update and within 950 m of the shooter. Driving into one at 12 m/s sends the wear of that crash and a shove away from you, and makes you wanted; a nudge sends nothing. The owner's cruiser takes it: wears down, and blows up once it's had enough. A wrecked cruiser beside its owner stays in their updates and can still be hit. |
| Passed on (`lobby-server.test.ts`) | One player's shot, blast, rocket and chase car reach the other with their update, and no effect is passed on twice. |
| In the browser (e2e) | Two players near each other. One fires a pistol, and the other's screen shows that shot. One punches, swings a bat, fires, aims, reloads and raises binoculars, and the other's screen draws each on their body. They cheer, and the other's screen draws it. One's car takes a dent and smokes, then catches fire, and the other's screen shows the dent, the smoke and the flames. Opening the chat puts 💬 before their name on the other's screen, and being knocked out 💫. |

### Checks

| Check | Pass condition |
| --- | --- |
| A list of players (`town.test.ts`) | The nearest of two players and their distance. Something within range of either player isn't far from all; past both, it is. With no players, everything is far. |
| Two players far apart (`traffic.test.ts`) | With two players 3 km apart, each has cars and people around them after 30 s. A car near either player stays; one near neither respawns. The counts are 1.5× single player's. |
| Reacting per player (`traffic.test.ts`, `monsters.test.ts`, `animals.test.ts`) | A car stops for the second player on foot in its lane. A monster goes for the player nearer to it, and its blow hurts that player, not the other. A dog bites the player beside it. Running someone over is an offense for the player driving, not the other. |
| Single player unchanged | All existing traffic, animals, monsters, police and sea life tests pass unchanged. |
| Snapshots (`town-net.test.ts`) | A snapshot holds only NPCs within range of its player. Reading it back gives the same positions, headings and states, and a fallen person's 16 doll points. Blending two snapshots puts a car halfway between them halfway in time; a jump of over 50 m doesn't blend; an id missing for 1 s is gone. |
| Events (`town-net.test.ts`) | A hit on a person in range knocks them down; one 40 m away, on a made-up id, or with a speed of 500 m/s is dropped. Two players taking one car: the first gets it, the second gets nothing. |
| Losing a take (`player.test.ts`) | A car the server agrees you took stays yours. One it gave someone else first: you're put out beside it with "Someone else took that car first", and it goes; one you'd already got out of goes too. |
| Two at once (`player.test.ts`, e2e) | Put out of a town vehicle someone else claimed, you're beside it on foot with "Sam got in first", and its copy here then goes. In the browser: two players get into the Audi at once; the one the server didn't give it to is out beside it, and the other drives on. |
| Claiming (`lobby.test.ts`) | A player who gets into the Maluch claims it; another player can't drive it while it's claimed. Getting out frees it and keeps where it was left; a player who joins later is told. |
| Traffic steers round left vehicles (`lobby.test.ts`, `lobby-server.test.ts`, `town-host.test.ts`) | The lobby lists each vehicle left standing with its model and where it stands, a player's own too, but not one being driven or one only damaged at home. The server passes the list to its town. An NPC car coming up on a sedan left in its lane stops short of it or steers round it, and never drives into it. |
| Kept state (`lobby.test.ts`, `vehicle-records.test.ts`, `escort-hits.test.ts`) | A vehicle left burning at 35% is kept so; idle damage keeps only the worst seen, none while someone drives it; a record goes after 10 minutes untouched. Damage done here to an idle town vehicle is noted for the server, but not to the one you drive. A record lowers condition, sets it burning, or leaves a charred shell without a blast, and never mends; a kept vehicle doesn't go home out of sight. One player's report reaches the other's view through the server. |
| Events (`objects.test.ts`, `object-events.test.ts`) | A hurt cry goes out with the snapshots for half a second and only to players within range; a device plays it once, from the person who cried, though several snapshots carry it, and not at all if its own hit already cried. |
| Vehicles as they are (`vehicle-state.test.ts`) | A driven car's update says its brake pedal, off and then on; a parked one's says nothing. A helicopter's says its rotor spool, an airplane's its engine, and its lights off once crashed. Out of range, they're left out of the update rather than the update dropped. |
| Park cast (`park-cast.test.ts`) | Jamie and Officer Brooks, and Dr. Vance, go to whoever takes them while nobody has them; only that player hands them on or lets them go; bringing them home counts only from them. Each device knows whether one is its own, another player's or nobody's; Dr. Vance goes over only to a player clearly nearer him. A player's cast and Officer Brooks' darts go out with their pose (checked, within the limit) and reach the others; leaving frees what they had. |
| Horses (`object-events.test.ts`) | By Horse Hill, every device draws the server's horses in the same places and states and keeps its own tamed ones; a hit from a device knocks one down at the server and it's drawn down; a rider's horse follows their updates at the server, bucking with them, and is left out of the snapshot; each horse's gait goes out with it. |
| Ridden horses and crashes (`shared-sounds.test.ts`) | A ridden horse's calls come at the same moments, snort or whinny alike, on two devices drawing at different rates, about one every 12–35 s, a quarter whinnies. Hoofbeats fall four to a walking stride and one to a galloping stride of its gait. The same crash gives the same layers at the same delays; a crash goes out with a pose, checked. |
| Vehicles left behind (`left-vehicles.test.ts`) | A player's own or taken car is kept under their name once they get out: model, paint, where, and damage. Nobody else can take it; it never expires; it goes when they leave; at most 7 per player. Others draw it standing where it was left, engine off, as damaged; not while it's driven. A parked car someone else drives empties its spot here and stands where it's left, and the server's record of its damage reaches it once it's woken. Shots, blasts and crashes on another player's left car go to its owner without being an offense; the owner's device wears and shoves it (not one they drive), and reports it; the server passes on hits only on a car that player has left, from within 950 m, and keeps only the owner's reports, worse damage only, with where it stands. |
| Hearing each other (`others-heard.test.ts`, `sound-system.test.ts`) | Another player's steps fall every 0.75 m walking and 1.15 m running, none standing, in the air, tumbling, riding, flying or across a jump; a splash as they go in, then strokes every 1.6 m (none diving); a thud landing hard, not soft; a grunt each time they're hurt, not on first sight; the beam every 0.15 s. Sounds far off lose their highs; coming toward you they rise in pitch and going away they fall, by 343/(343 ∓ v), and your own sounds never shift. |
| Dinosaur calls and wild animals' steps (`object-events.test.ts`, `dinosaurs.test.ts`) | A T. rex roaring at the fence (no change of state) reaches the device once, with its choice of recording; a deer's gait goes out with it and the device has it. A dinosaur's walked distance counts the ground it covers once. |
| Traffic cars' health (`object-events.test.ts`) | A car damaged at the server has the same health on the device; an undamaged one's isn't sent and is full there. |
| Sea life (`object-events.test.ts`) | Out in the bay, the creatures the server has around a swimmer are the ones their device draws, in the same places; a hit from the device knocks one out at the server, and the device draws it knocked out. |
| Wildlife and monsters (`object-events.test.ts`) | A deer's hurt cry reaches the device once, and not at all from a hit the device made itself; a zombie's attack reaches the device, from the zombie as drawn there; a coyote's and a brute's health come through. |
| Ambient calls (`objects.test.ts`, `dog-sync.test.ts`) | Two devices drawing at different frame rates hear the same dogs bark at the same moments over two minutes, and only dogs within reach. |
| No dice in what's drawn (lint) | `Math.random` in `src/engine` or `src/audio` fails the lint, but for the purely local touches that say why. |
| On the wire (`wire-budget.test.ts`) | A busy downtown snapshot with two players stays under 24 KB: 10% over its size before (21.3 KB), with room for one knocked-down person's rag-doll pose, since traffic sometimes knocks someone down while it's measured. A pose with four chase cars and four shots stays under the 3900-character limit; one on foot under 250. |
| The same recording (`samples.test.ts`, `object-events.test.ts`) | The same choice gives the same recording at the same pitch; over many, every recording and the whole ±6% range come up. A cry played on a device carries the choice made from the server's event. |
| Townspeople (`people-sync.test.ts`, `object-events.test.ts`) | The walk cycle the server keeps turns as the animator's does. Two devices drawing a person at different rates, one starting 10 s late, keep their steps within 0.05 of a cycle through standing, walking, running and slowing. Each person's cycle goes out with them. The person noticed is the nearest player on foot, whichever device asks. |
| Dinosaurs (`dino-sync.test.ts`) | A T. rex's stamina, walked distance and time in its state come through the snapshots. Two devices drawing it at different rates, one starting 7 s late, give it the same pose at the same moments; they hear its roar and its footfalls in the same order within a frame, about one footfall per 2.2 m. |
| Bites (`object-events.test.ts`) | A bite on Sam goes out as an event; another device with gore on shows blood where Sam was; Sam's own device and a device with gore off show none from it. |
| Gait (`dog-sync.test.ts`, `object-events.test.ts`) | Two devices drawing a dog at different rates, one starting 10 s late, keep its legs within 0.05 of a cycle of each other through standing, walking and trotting. Each dog's gait goes out with it. Hitting a dog doesn't hold its owner still. |
| Nothing piles up (`town-host.test.ts`) | Horns, cries, animal and dinosaur calls, monster attacks, defeats and arrivals, and officers' shots, which only a device plays or reads, don't build up on the server: hundreds left over are gone after a step. In co-op the story empties monster defeats and arrivals itself, after the step, so it still reads the defeats a player's shots made between steps. |
| A shot between steps still counts (`town-host.test.ts`) | A player's shot that finishes the co-op nest arrives between the town's steps, and the story still sees it: the nest is destroyed and the party goes home, rather than the nest fading and coming back whole. |
| On the network (`lobby-server.test.ts`) | Two players on the server get snapshots with the same cars, near each of them. A device that never says it took in a snapshot gets no second one. |
| In the browser (e2e) | Two players near each other see the same townsperson in the same place within 2 m. One runs them over, and the other sees them fall. |

## Kinds of things in the shared town

The shared town is built from a list of kinds of things, so that something new, such as [Mesozoic Mountain](45-mesozoic-mountain.md)'s dinosaurs, is shared without changing the networking.

### Kinds

- **One description per kind** (`kinds.ts`): its name, which hits are its own, how far from a player it's sent, how its things are packed for the wire and written back on a device, and what a shot can hit. Optionally: a step on the server, something to do on a device after mirroring (your vehicle running into one), and where on each thing a held player hangs.
- **Today's kinds** (townspeople and their dogs, cars, animals, monsters, officers, dinosaurs, sea life, horses) are the list in `town-kinds.ts`. A new one is added to that list.
- The snapshot, blending, mirroring, clearing, hit routing and blasts work from the list. What only traffic does (taking a car, bumping or crushing it, alarms, aiming, sirens) stays as it is. Airplanes, which are matched by their order, stay as they are.

### The same sights and sounds everywhere

Every device shows and plays the same thing at the same moment, from what the server sends and the shared clock ([design](../docs/object-model-design.md)).

- **One-off events.** What the server's things do once (a townsperson's hurt or startled cry, a dog's yelp, an animal's alarm snort, bite, pounce or hurt cry, a monster's attack, a dinosaur's call made without a change of state) goes out with every snapshot for half a second, stamped with the server's clock and numbered, to players within 900 m. Each device plays each once, when its time comes, drawn as late as the town (0.15 s). A device that already showed its own hit on a person, dog or animal (its own cry) doesn't play the server's cry for it again. Animals', monsters' and traffic cars' health goes out with them (a car's only once it's damaged), so a device's own hit counts against the real number.
- **Ambient calls from the shared clock.** A dog's bark, a monster's growl and a coyote's howl at night come from each animal's key and the shared clock: every device hears the same animal at the same moment, with nothing sent. Each dog has a 25% chance to bark in each 4 s, heard within 30 m; each monster 50% in each 2.5 s, within 40 m; each coyote 15% in each 25 s, anywhere.
- **The same recording.** Where a sound comes from one of the shared town's things (a cry, a yelp, an animal's call, a monster's attack or growl, a bark, a howl, a dinosaur's call or footfall), which recording plays and at what pitch comes from the thing's key and the sound's number, so every player hears the same one. Your own sounds, heard only by you, still vary at random.
- **Wild animals' steps.** Each deer's, coyote's and lion's gait goes out with it, as a dog's does; devices start each from its id and ease its legs onto it.
- **Townspeople's steps.** Each person's walk cycle is kept where they're simulated and goes out with them; every device eases their legs onto it and starts their steps and glances from their id, so they step in time on every screen. They watch, wave at and turn to the nearest player on foot, and so do story characters, so everyone sees the same person noticed.
- **Dinosaurs.** Each one's walked distance (its gait, starting over every 8 strides so the legs never jump), seconds in its state and stamina go out with it and blend between snapshots like its position. Every device poses it from those and its breathing from the shared clock (set apart by its id), so it takes the same pose everywhere, however late a device started drawing it. Its call when its state changes or comes round again, and a T. rex's footfall each time its walked distance passes another 2.2 m, come from those same numbers. A device's own hit on one counts against its real stamina.
- **Other players' vehicles as they are.** Each update says what the driver's screen has: a car's brake pedal (the lamps light and hold as they do for the driver), a helicopter's or gyrocopter's rotor spool, an airplane's engine (its propeller turns with it) and whether its navigation lights are powered (off once crashed). Others draw those rather than guessing from speed: a landed helicopter's rotor winds down, a crashed airplane goes dark.
- **Other players' police** flash their lights in step on every screen (from the shared clock), and their engines are heard like any car's.
- **Bites.** A predator's bite on a player goes out to everyone as an event: other players see blood where it happened (with their gore setting on); the bitten player's own device draws it as before.
- **Gait.** A dog's legs step to its gait phase, kept with it where it's simulated and sent with it; each device eases its legs onto it, and starts each dog's stride and glances from its id rather than the order dogs were drawn. A dog walks smoothly between snapshots.

### Shared state

Things that don't move (power, fences, doors, a story's stage) are **named values the server owns**: true or false, a number, or a short word.

- Each name is declared with its first value. A value can only change to one of the same type.
- A player's device may **ask** for a change, but only to a name that lets players ask, and only if its rule agrees (by who asks and where they stand). Everything else only the server changes.
- Every change goes to everyone, and a player joining later gets all the values.

### Held players

The town can **grab** a player on foot: one of its things holds or carries them.

- Held, you hang where your holder has you. You can't walk, shoot, use anything or fast travel.
- You're free again when it drops you (thrown, in a tumble), when it has been gone for a second, when you wake from a knockout, or when a match puts you at a spawn.
- Your updates say what holds you, and other devices draw you on that thing as they draw it, not where your last update had you.

| Check | Pass condition |
| --- | --- |
| Unchanged | Every existing multiplayer unit and browser test passes without changes to what it expects. |
| A new kind (`shared-kinds.test.ts`) | A kind made up in the test appears in a player's snapshot when near and not when far, blends, mirrors onto a device, takes a hit sent from the device and clears, with no change to `town-net.ts`, `town-host.ts` or `shared-town.ts`. |
| Shared state (`shared-state.test.ts`, `lobby-server.test.ts`) | Unknown names, wrong types and server-only names are refused, as is a change the rule rejects. A change allowed reaches every player and a later joiner. Only well-formed requests are accepted. |
| Held players (`shared-kinds.test.ts`) | The server's grab reaches that player's device. Held, they follow the holder and can't walk, travel or reset. A drop throws them clear; a holder gone for a second, a wake from a knockout or a match spawn frees them. Their pose names the holder, a bad one is left out, and another device draws them at the holder. |

## Matches

Deathmatch and capture the flag are played in the shared town, in an arena around the place the host picked. Vehicles are allowed.

### The arena

| Arena | Center |
| --- | --- |
| Downtown Mill Valley | Lytton Square (the start) |
| Richardson Bay Airfield | The airfield's arrival spot by the apron |
| Tam Valley Elementary | The sidewalk outside the school |

- **Its edge** is a circle 200 m from the center, drawn on the minimap and the big map.
- **Leaving it**, on foot or in a vehicle, shows "Back to the arena! 5" counting down. Still outside after 5 seconds, you're knocked out, with no one credited.
- **Bases (capture the flag).** Red's and Blue's bases face each other across the center, 100–160 m apart, each on dry ground outside any building, on a street where there is one. Each base flies its team's flag.
- **Spawn points.** Ten for deathmatch, spread 30–150 m from the center; four per team within 25 m of its base. All on dry ground outside buildings.

### Starting and ending

- **Start.** When the host starts a match, every player in the town is put at a spawn point (their team's in capture the flag), with full health, every weapon loaded, and no police after them. A player who enters later starts the same way.
- **Length.** 10 minutes. Deathmatch is won by the first to 15 knockouts; capture the flag by the first team to 3 captures. When time runs out, the most knockouts (or captures) wins; equal scores tie.
- **The end.** The result shows to everyone for 10 seconds ("Red wins 3–1!", "Sam wins with 15!", "A tie!"), and the chat says it too. Then everyone is back in the lobby, not ready, still in the town where they stand. The host can end a match early at any time.

### Fighting

- **Others are targets.** In a match, other players can be hit by every weapon and by fists, where they're drawn on your screen: on foot, a body like a townsperson's; in a vehicle, its body. Your device works out the hit and tells the server, which passes it to them. Damage is the weapon's own (bat 34, pistol 20, shotgun 9 a pellet, rifle 70, fists 12). The 1.5-second grace that spares you from bites stacking up doesn't apply to other players' hits.
- **Running people over.** Your vehicle running into another player on foot at over 4 m/s hits them for 12 for each m/s over 4, and throws them as a townsperson would be. Once a second at most for the same player.
- **Teams.** In capture the flag, teammates' hits do nothing.
- **What the server checks.** A hit only counts during a match, between players neither of whom is knocked out, on a player of the other team (in capture the flag), within the weapon's range plus 20 m of where the server last had them (300 m for vehicles' weapons), and for no more than 200.
- **What a device sends.** A hit on a player is never sent as more than 200 (an RPG's direct hit counts as 200 rather than being refused), and a gun fired from a vehicle (not the pistol from a bike or a horse) is sent as the vehicle's, with the vehicle's reach. Hits go out inside the next pose, one entry for each player and weapon with the damage summed (and still no more than 200), so a fast gun doesn't take a device past the limit and lose its poses and knockouts. Running someone over goes the same way.
- **A dropped connection.** While your device reconnects (keeping its seat), the match goes on as last heard: you aren't sent back to a spawn or healed when it comes back.
- **Knocked out.** At no health you're knocked out (as anywhere) and your device tells the server who did it: whoever last hit you in the 10 seconds before, if anyone. The chat says "Sam knocked out Leo" (or "Leo was knocked out"). A knockout told again while the player is still out counts for nothing. After 3 seconds you come back at a spawn point (in capture the flag, your team's) away from the others where possible, with full health and weapons loaded.
- **No police.** Nothing done in a match is an offense, and no chase starts.

### Capture the flag

The server decides everything about the flags from the poses players send.

- **Taking.** A player who comes within 3 m of the other team's flag (at its base or where it was dropped) takes it. "Sam took the Blue flag!" They carry it on foot or in a vehicle, and it's drawn on them.
- **Capturing.** Carrying it within 4 m of their own base while their own flag is at home scores a capture for their team, and both flags are home again. "Sam captured the Blue flag! Red 1–0."
- **Dropping.** A carrier who is knocked out, leaves, or is away drops the flag where they were. A dropped flag goes back to its base after 30 seconds, or at once when a player of its own team comes within 3 m ("Leo returned the Red flag").
- **Seeing them.** Each flag is a pole with a cloth in its team's color, at its base, where it was dropped, or over its carrier, and shows on the minimap and the big map.

### The scoreboard

During a match the HUD shows the time left and the score: in deathmatch, the top three and your own knockouts; in capture the flag, "Red 1 – 0 Blue" and where each flag is (home, carried, dropped).

### Checks

| Check | Pass condition |
| --- | --- |
| Arenas (`arena.test.ts`, real map) | Each arena's bases are 100–160 m apart, within the arena, on dry ground outside buildings. Ten deathmatch spawns and four per team, all within the arena on dry ground outside buildings, team spawns within 25 m of their base. |
| Scoring (`match.test.ts`) | A knockout credits the hitter, not a teammate or nobody. Deathmatch ends at 15 knockouts with the winner, or at 10 minutes with the most, or a tie. The end shows for 10 s, then the lobby is back, not ready. |
| Flags (`match.test.ts`) | A Blue player near the Red flag takes it; near their own base with their flag home, captures it (score 1–0, flags home). A carrier knocked out drops it there; a Red player near it returns it; left alone it returns after 30 s. Three captures win. A carrier who leaves drops it. |
| Hits (`match.test.ts`) | A hit within range during a match passes on; one from too far, between teammates, by or on a knocked-out player, outside a match, or over 200 is dropped. A knockout told again while the player is still out counts once. |
| Sending hits (`match-play.test.ts`) | An RPG's 450 goes as 200; a pistol shot on foot as the pistol's; a car's guns as the vehicle's. |
| Hits batched (`lobby-client.test.ts`, `escort-hits.test.ts`, `outbox.test.ts`) | Six car-gun hits on one player and twelve on another, a bat swing and two on a cruiser go inside the next pose, one message, as four entries: 150, 200 (capped), 34 and 20; none on the pose after. Past 16 targets, the rest go with the next pose. The server takes a pose's hits only as a short list of known kinds with numbers in bounds, and a hit sent on its own not at all. With the most hits, a busy pose still fits under 4 KB, its hits whole. |
| Reconnecting (`lobby-server.test.ts`) | A player whose connection drops is reconnecting, with the game as last heard, until they're back or give up. |
| Pacing and fitting (`presence.test.ts`, `outbox.test.ts`, `lobby-server.test.ts`) | Poses go 14–15.5 a second at 30, 45 and 60 frames a second, one after a hitch. Forty unrounded blast hits go out in batches each under the limit. A page whose clock jumps 3 s still has its shared town. |
| Asking again (`lobby-server.test.ts`) | With one "taken in" lost, snapshots start coming again within a couple of seconds. |
| On the network (`lobby-server.test.ts`) | One player's hit reaches the other as damage with the shooter's id; their knockout scores for the shooter and is announced. |
| On the device (`match-play.test.ts`) | A match start puts you at a spawn with full health and weapons loaded. Others' hits hurt you without the grace; at no health you report who did it and come back at a spawn after 3 s. Outside the arena for 5 s knocks you out. Nothing in a match is an offense. |
| In the browser (e2e) | Two players start capture the flag at Downtown Mill Valley and appear at their bases. Red shoots Blue down and the score shows it; Blue's flag is taken and captured, and the scoreboard reads Red 1 – 0 Blue on both screens. |

## Co-op

In co-op, everyone in the lobby plays [the story](22-story.md) together, with one party save kept on the Mac. Each player's own story in single player is untouched: co-op never reads or writes it.

### One party save

- **Saved safely.** The save is written to a temporary file and moved into place, so a crash while writing leaves the old one whole, and a save still waiting to be written (a second after a change) is written when the server stops, Ctrl+C included.
- **The party's progress** is the story's progress: the mission, the sightings checked, the slime samples held, the golden acorns and the places discovered. The server keeps it in `.cache/party-save.json` beside the game, so the party carries on the next time `npm run lan` runs. A missing or broken file starts the story fresh.
- **Everyone's device runs the story** for what its own player does: talking to people, checking sightings, picking up acorns and samples, discovering places, and getting a weapon fitted. When its progress changes, it sends it to the server.
- **The server merges** what it hears: the later mission wins (with its slime count), and sightings, acorns and discoveries are added together, each once. The second act's missions follow the first's ([The Tide Things](49-the-tide-things.md)): the green glows spotted on Glow Watch, the egg clusters smashed on Tide Pools, the rafts sunk on Run the Bay and the pods popped on The Dive are added together the same way (the server pops a pod for whoever swims into it), the Tide Mother's stages won are the furthest of anyone's, she and her barnacles and brood are the server's (it tells everyone where she is and how she stands), Tide Pools' clusters and scuttlers and Run the Bay's pods and swimmers are the server's like the first act's monsters, a friend can man the Sea Pickle's gun from the seat beside the helm ([gunner's seat](39-military-vehicles.md#the-turret)), and Pilot Frank (and Dee on The Dive) rides with one player at a time, as Ranger Kai does. Then everyone gets the party's progress and carries on from there. So when Leo talks to Dr. Patel, everyone's mission moves on; when Sam finds an acorn, it's found for everyone.
- **First-aid kits** stay each player's own: picked up, carried (three at most) and used for that player alone.
- **Messages** for the party's progress go to everyone: "New mission: collect 3 slime samples" shows on every screen, and the chat says who did it ("Leo found a golden acorn").

### The story's monsters, shared

With the shared town, the server runs the story's monsters too, so everyone fights the same ones:

- **The creek's slimes** wait by the creek while the party needs samples and anyone is within 600 m. Each defeated slime leaves a sample on the ground for anyone to pick up (once); it melts after 60 s.
- **The school's wave** starts when anyone comes within 120 m of the school during "Hold the Line". The objective counts the monsters left for everyone; three reaching the school restart it; defeating all twelve moves the party on.
- **The nest** appears when anyone is within 400 m during "The Nest", and sends out helpers while anyone is within 100 m. Destroying it moves the party on.
- Without the shared town (`LAN_TOWN=off`), each device runs these as in single player, and the progress is still shared.

### Helping each other up

- **Down for a friend.** In co-op, with anyone else in the game, a knockout (anywhere but in the water, where nobody can pull you up) keeps you on the ground for 30 seconds instead of 3, lying where your rag doll fell. The screen dims less than for a plain knockout, so you can watch a friend come, and the prompt says "Waiting for a friend to help you up · 24 s · Space to wake up downtown" (Jump on a touch screen) from the start, in place of the usual "Knocked out!". After 30 seconds, or on Space after the first second, you wake up downtown as before. Outside co-op, or alone in it, a knockout is 3 seconds as always.
- **Helping.** On foot within 2 m of a friend lying on the ground, knocked out or just knocked over, the prompt says "E · Help Leo up" (Use on a touch screen), ahead of a car door, a shop or someone to talk to. E turns you to face them, puts away your weapon and plays the [help-up move](33-animation.md#helping-a-friend-up): you bend down, take their hands and pull them up, standing still for its 2 seconds ("Helping Leo up…"). Knocked over yourself, it stops.
- **Being helped.** When the helper's hands reach yours, 0.6 s in, you rise where you lay, turning to face them, over 1.2 s, reaching up to their hands ("Leo helped you up!"). Out of a knockout you come back with at least half your health, your weapons and everything else as they were. Help that arrives when you're already up, under water, or still flying through the air is ignored.
- **The server checks** that co-op is on, both are in the game, the helper is on their feet and within 4 m of the friend's body, and the friend is lying down and not already getting up. Then it tells the friend who's helping and where they stand.
- **Everyone sees it.** The helper's pose carries how far through the move they are, and a rising player's carries how far up they are, how their body lay and whether a friend is pulling them up, so others see both bend and rise. Anyone getting up, helped or not, now rises on others' screens instead of standing at once.

### Starting over

- The host's **New story** (on the Stories tab) restarts the party's story for everyone, after a confirmation. Others can't. Each restart begins a new run of the party's story: a device still on an earlier run takes the new one as it is, and what it sends from the old run is ignored, so the restart sticks. Only the host's restart, on the server, starts a new run: progress a device sends from a later run than the party's is refused (a made-up one had wiped the party's progress, and a huge one broke its save).

### Checks

| Check | Pass condition |
| --- | --- |
| Starting over sticks (`party.test.ts`, `lobby.test.ts`, `story.test.ts`) | A later run replaces an earlier one, whichever is merged into which. After the host's restart, a device's progress from the old run changes nothing on the server, and a device further on in the old run takes the new one. A device's progress from a later run than the party's is refused; from its own run it merges. |
| Merging (`party.test.ts`) | The later mission wins, with its slime count; on the same mission the higher count wins. Sightings, acorns and discoveries are joined, each once. A party save reads back; a broken one starts fresh. The party's mission list is the story's. |
| The party on the server (`lobby.test.ts`) | Co-op starts from the party save; a player's progress merges in and everyone's view carries it; outside co-op it's ignored; the host's restart resets it, anyone else's is refused. |
| Keeps going (`lobby-server.test.ts`) | A town step that throws every time is logged, and chat still goes round. Closing the server with a save waiting writes it, through a temporary file that's gone afterwards. |
| The story's monsters on the server (`story-world.test.ts`) | Slimes wait at the creek for a player near it; a defeated one leaves a sample that one player picks up. The wave starts for a player near the school, restarts after three arrive, and moves the party on when all are defeated. The nest appears for a player within 400 m and moves the party on when destroyed. |
| On the device (`story.test.ts`) | In co-op the story plays from the party's progress, keeps its own first-aid kits, sends its changes, and leaves the single-player save alone; out of co-op it's back to the single-player save. |
| In the browser (e2e) | Two players start co-op. One talks to Mayor Rosa, and the other's objective changes to the sightings. |
| Helping up (`help-up.test.ts`) | In co-op with others a knockout lasts 30 s, else 3 s; Space after a second wakes you downtown. A friend lying within 2 m is offered, not one farther, a step above, or while you're down; E faces them, tells them, and holds you still for 2 s, ahead of a car door; knocked over, it stops. Helped, a knocked-out player rises where they lay 0.6 s later, facing the helper, with at least 50 health, over 1.2 s, and walks again. A friend knocked over but not out rises too. Help when standing or flying through the air is ignored. |
| In the water (`help-up.test.ts`) | Knocked out swimming in co-op, you're down the usual 3 s, not waiting for a friend. |
| Helping up on the network (`help-net.test.ts`) | Poses carry the helper's progress and a rise from where the body lay; values that don't look right are left out. The server passes help on only in co-op, from someone standing within 4 m to a friend lying down and not getting up, with where the helper stands. |
| Helping up in the browser (e2e) | Two players in co-op: one is knocked out and waits; the other, beside them, sees "Help … up", presses E and bends down; the first is up where they lay, with health, not downtown. |

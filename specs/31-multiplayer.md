# Playing together

Up to 12 players on the home network play in one game, served from the Mac by `npm run lan`. Each player uses a browser, and the iPads use Safari. This spec grows phase by phase (see the [roadmap](../ROADMAP.md)). So far it covers the server, the lobby, seeing each other in the town, and riding together. A shared town, with the same traffic, people and animals for everyone, comes next.

## The server

`npm run lan` builds the game and serves it over HTTPS, as described in [Playing on the home network](00-project-scaffold.md#playing-on-the-home-network). The same port also carries the game's live connection, a WebSocket at `/ws`.

- **`GET /net`** answers `{"lobby": true}`. The game asks for it at startup. A copy of the game served anywhere else, such as a static host or `npm run preview`, gets no answer, so it shows no **Join game** button and plays alone exactly as before.
- **Every message is JSON.** The server checks each one's shape and drops anything else.
  - A message over 4 KB closes the connection.
  - A player sends at most 20 messages a second, and the rest are dropped.
- **Every 10 seconds the server pings each connection.** One that hasn't answered the previous ping is treated as disconnected.

## Joining

The start menu shows **Join game** next to Play when the server answers. Join game opens the lobby in place of the menu.

| Input | Expected result |
| --- | --- |
| Join game | Connects and takes a seat under the name from the character creator, or the name used last time. |
| The 13th player joins | Seats stay as they were. That player sees "The game is full (12 players)." |
| A dropped connection, such as an iPad going to sleep | The player shows as *away*. Reconnecting within 60 seconds takes back the same seat: name, team, host. After 60 seconds the seat is freed and the lobby says the player left. |
| Leave | Gives up the seat at once and goes back to the start menu. |

A browser tab remembers its seat with a random token kept in the tab's session storage. Two tabs on one device are two players. The server never sends anyone's token to other players.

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

When the host leaves, or the host's seat is freed after 60 seconds away, the player who has been in the lobby longest becomes host. The chat says so.

## Game types, arenas and teams

| Game type | Arena | Teams |
| --- | --- | --- |
| **Co-op** (the default) | None. The whole town, with missions from the shared story. | None. Everyone is on one side. |
| **Deathmatch** | Downtown Mill Valley, Richardson Bay Airfield or Tam Valley Elementary | None. Everyone for themselves. |
| **Capture the flag** | Downtown Mill Valley, Richardson Bay Airfield or Tam Valley Elementary | Red and Blue |

- **Changing the type** to capture the flag puts each player on the smaller team, in the order they joined. Ties go to Red.
- **Joining a capture-the-flag game** also puts you on the smaller team.
- **Players can switch teams themselves** while in the lobby.
- **Shuffle** deals the players out to Red and Blue at random, as evenly as possible.
- **Downtown Mill Valley** is the arena until the host picks another. The arena is kept when the type changes.

## Ready, start and end

- Each player taps **Ready**. Changing the game type or the arena makes everyone not ready.
- The host's **Start** works only when every connected player is ready. Capture the flag also needs at least one connected player on each team. Otherwise Start explains what's missing.
- **Starting** shows everyone **Enter game** with the game type and arena. Each device needs a tap of its own, so that sound can start and a mouse can be captured. A player who joins during a game sees the same button.
- **Ending the game** (host only) takes everyone back to the lobby and makes everyone not ready.
- **The lobby button** in the start menu, reading Join game or Lobby once you've joined, opens the lobby again from the pause menu.

Entering a game puts everyone in the same town, as described in [In the town together](#in-the-town-together). The rules of deathmatch and capture the flag arrive in phase 4, and co-op missions in phase 5.

## Chat

The lobby has a chat. A message is up to 200 characters, and longer text is cut.

- A player can send 5 messages in any 5 seconds. Past that, the sender sees "Slow down".
- The server keeps the last 50 lines and sends them to anyone who joins.
- System lines tell everyone when someone joins, leaves, becomes host, or starts or ends a game.
- Messages are shown as plain text, never as HTML.

## In the town together

Once you've joined the lobby, everyone else who has joined appears in your town, and you in theirs. This holds whether or not a game has started.

### What each device sends

Your device sends where you are 15 times a second, even while paused. Each update has your position and heading, plus one of these:

- **On foot:** your walking speeds, jumping, swimming, diving, parachute, the weapon in your hand and its aim, and a tumble or knockout as your body's center and orientation, with a [rag doll](34-ragdolls.md)'s 16 points relative to its pelvis.
- **In a vehicle:** its model and paint, its position and rotation exactly as your screen draws it (a bike's lean included), its speed and steering, and its siren and cargo ramp.

The server checks every update: numbers must be finite and inside the map, and names come from fixed lists. Each update is stamped with the server's clock when it arrives. Fifteen times a second, the server passes the new updates on to everyone else. A player sends at most 40 messages a second, which leaves room for chat on top of 15 updates.

### How others are drawn

- **Smooth motion:** others are drawn 150 ms behind the newest update, blended between the two updates on either side. Headings take the short way around, and a vehicle's rotation is blended along the shortest arc.
- **Big moves:** a move of more than 50 m between two updates, such as a teleport, jumps straight there instead of sliding.
- **Characters:** each player looks like their own character from the creator. A player's look goes to the server on joining and whenever it changes.
- **On foot** they walk, run, jump, swim, dive, hang under a parachute, carry their weapon and tumble as they do on their own screen.
- **In a car or plane** you see the vehicle, with spinning wheels or propellers, steered front wheels, the siren's lights and the ramp. **On a bike or motorcycle** their character rides it.
- **Name tags** hang just above heads, or a vehicle's roof, within 150 m, underlined in the player's color. The big map covers them.
- **Leaving:** a player who stops sending for 3 seconds, or whose seat is away, disappears until they send again.

Each player has a color, from a palette of 12 in seating order. In capture the flag, players take their team's color instead.

For now, others are only drawn: they aren't solid, and shots pass through them. A car someone else is driving still sits parked on your device too. Both change with the shared town (phase 3) and the games (phase 4).

### Riding together

Several players can ride in one vehicle. Whoever gets in first drives it, and the others ride along as passengers.

| Vehicle | Seats | Vehicle | Seats |
| --- | --- | --- | --- |
| Minivan | 7 | Fiat 126p, compact, coupe | 4 |
| Audi RS 6, SUV, hatchback, sedan, wagon, police cruiser, off-roader | 5 | Trail pickup (one bench) | 3 |
| C-130 Hercules (2 in the cockpit, 10 in the hold) | 12 | Sports car, A-37 (side by side) | 2 |
| Cessna 172 | 4 | Scooter, sport bike, cruiser (a pillion seat) | 2 |
| de Havilland Beaver | 6 | Piper Super Cub (one behind the other) | 2 |
| | | Bicycles, dirt bike | 1 |

Every vehicle's count is `seats` in `src/gameplay/vehicles.ts`. The driver's seat is seat 0. The front passenger seat is seat 1, then the back rows from left to right.

- **Getting in.** Walk up to a vehicle another player is driving and the prompt reads, for example, "E · Enter SUV with Sam". It's offered within 3 m of a door, while the vehicle is going under 1.5 m/s, and on the ground. Pressing E takes the free seat nearest to you. Their vehicle wins over the parked copy of it on your device. A full vehicle offers nothing.
- **Riding.** You can't drive, shoot, or fast travel. The chase camera follows the vehicle as your screen draws it, and `V` switches to the view from your seat. The touch screen shows only Use (to get out) and the actions menu. The message line says "Riding with Sam · E to get out".
- **What you send.** A seat pose names the driver and your seat number, along with where your seat is, for the map and your name tag. The server checks it like any other pose: the driver's id is a short word and the seat is a whole number from 1 to 15.
- **Two players, one seat.** If two passengers take the same seat at once, whoever joined the lobby first keeps it. The other moves to the next free seat, or is put out beside the vehicle if there's none ("No seat left").
- **Getting out.** E puts you out beside your seat's door, on your own feet. Out of a car moving faster than 4 m/s you tumble, as a driver does. In an airplane in the air, you bail out beside your seat's door in free fall, and from the C-130's hold with its ramp down, out the back, as the pilot can. In any other vehicle in the air, you're told "Land before exiting".
- **When the ride ends.** If the driver gets out, drives off in another vehicle, leaves, or isn't seen for 3 seconds, you're put out where your seat was ("Your ride's over"). If you're knocked out, you slump out beside it.
- **How passengers are drawn.** Inside cars and airplanes, passengers are hidden, as drivers are. On a motorcycle's pillion seat, the passenger sits behind the rider. The driver sees "Sam hopped in" when someone takes a seat.
- **For now** a passenger hears the town but not the vehicle's engine, and sees no speedometer.

| Check | Pass condition |
| --- | --- |
| Seat counts and places (`seats.test.ts`) | Every vehicle has the seats in the table. Each seat is inside the vehicle and at least 0.35 m from every other, and seat 0 is the driver's eye. The C-130's passengers sit in the hold, and a pillion rider sits behind the rider. |
| Taking a seat (`seats.test.ts`) | The free seat nearest you, never the driver's, or none when it's full. Of two players in one seat, whoever joined first keeps it, and the other moves to the next free seat or has none. |
| Seat poses (`presence.test.ts`) | A seat pose is accepted with only its known fields. A bad driver id or a seat outside 1–15 is refused. Poses blend within one seat, and hold across a change of seat or driver. |
| Riding along (`passengers.test.ts`) | Offered within 3 m of a door, ahead of the parked copy, but not while the vehicle moves, flies or is full. You ride in your seat as it moves, and can't drive, shoot, travel or reset. Getting out works beside your seat's door, tumbling over 4 m/s. An airplane in the air says to land, and the C-130's open ramp drops you in free fall. A ride that ends puts you out where you were. A contested seat moves you or puts you out. A knockout slumps you out. Touch shows only Use and the actions menu. |
| Riding together in the browser (e2e) | One player takes the Audi's wheel. The other is offered "Audi RS 6 Avant with (name)", gets in beside them, and the driver sees "(name) hopped in". The passenger is carried over 10 m as the car drives, and gets out on foot beside the car. |


### The map

Other players show on the minimap and the big map (Tab) as dots in their color, with their names on the big map.

### Chat in the game

- **Enter or T** opens a chat line at the bottom of the screen. Enter sends, and Esc closes it without sending. With a mouse, Esc also lets go of the mouse, as browsers always do, so the game pauses. The game keeps running while you type, and your keys go to the chat line, not the game.
- On touch screens, chat from the lobby for now. A chat button comes with the touch controls (phase 1).
- **The last 5 chat lines** show above the minimap. Each fades after 10 seconds.
- The same chat shows in the lobby.

### Going to another player

The lobby lists a **Go to** button beside each other player who is in the town.

- **Go to** takes you there on foot and back into the game. You land 3 m behind them, facing the same way, on the ground under them, or on the water's surface where that's higher. If they're flying, you land below them.
- **You must be on foot,** as with fast travel. Otherwise the game says "Park and step out first" and you stay put.
- The chat tells everyone, for example "Leo went to Sam."
- **No Go to in a match:** during deathmatch or capture the flag, the Go to buttons are hidden.

### One time of day

Everyone in the lobby shares one town clock, kept by the server, so the sun, the town's lights, the marine layer and the weather are the same on every screen.

- **The server keeps the clock.** It starts at 2 pm when the server starts and runs one game hour per real minute, like the single-player day. The weather follows the same seeded schedule as in single player, from the game hours since the server's clock started, so it changes at the same moment for everyone.
- **The host sets it.** The host's Time of day and Weather settings apply to everyone: a pinned time (morning, noon, sunset or night) holds there, and Cycle runs on from wherever the clock is. Changing either setting tells the server, which tells everyone at once, and the chat says so, for example "Dad set the time to sunset", "Dad let the day go by", "Dad set the weather to stormy" or "Dad let the weather change".
- **The first player in brings their clock.** When a player is seated in an empty lobby, which makes them the host, the server's clock takes their time of day, game hours and settings, so the host's sky doesn't jump.
- Other players' own Time of day and Weather settings stay saved in their browser but don't apply while they're in the lobby. The settings show "Set by the host" beside them. Leaving the lobby puts their own settings back, carrying on from the shared hour.
- **Staying in step.** The server sends the clock on joining, on every change, and every 10 seconds, stamped with its time. Each device runs the clock on between updates against the server's time, so pausing, a slow frame or a sleeping iPad never leaves it behind.
- Only the host can change the clock. Anyone else's change is refused with "Only the host can do that."

| Check | Pass condition |
| --- | --- |
| Clock math (`town-clock.test.ts`) | The clock starts at 2 pm and gains an hour a minute, wrapping at midnight. Pinning holds the hour; going back to the cycle runs on from the pinned hour. Game hours for the weather keep counting through any setting. A state sent at one time gives the same hour later by adding the time since. |
| Host only (`lobby.test.ts`) | The host's change applies and is announced. Anyone else's is refused and changes nothing. The first player seated in an empty lobby seeds the clock with their hour, game hours and settings; later players don't. |
| Messages (`lobby-protocol.test.ts`) | A sky message with known time and weather settings, and an hour from 0 to 24 and game hours of 0 or more if given, is accepted with only its known fields. Unknown settings or bad numbers are refused. |
| Over the network (`lobby-server.test.ts`) | A joining player gets the clock. When the host pins the time to night, another player's clock reads 11 pm. Every player's hour agrees within a game minute. |
| In the browser (e2e) | Two players in the lobby. The host sets Time of day to Night, and the other player's sky turns to night with the town's lights on, while that player's own setting stays Cycle. |

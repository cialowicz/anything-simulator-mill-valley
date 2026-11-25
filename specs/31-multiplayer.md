# Playing together

Up to 12 players on the home network play in one game, served from the Mac by `npm run lan`. Each player uses a browser, and the iPads use Safari. This spec grows phase by phase (see the [roadmap](../ROADMAP.md)). So far it covers the server, the lobby, and seeing each other in the town. A shared town, with the same traffic, people and animals for everyone, comes next.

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

- **On foot:** your walking speeds, jumping, swimming, diving, parachute, the weapon in your hand and its aim, and a tumble or knockout as your body's center and orientation.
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

# Playing together

Up to 12 players on the home network play in one game, served from the Mac by `npm run lan`. Each player uses a browser, and the iPads use Safari. This spec grows phase by phase (see the [roadmap](../ROADMAP.md)). So far it covers the server and the lobby. Seeing each other in the town comes next.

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

For now, entering a game takes each player into the town on their own. Deathmatch and capture the flag arrive in phase 4 and co-op in phase 5.

## Chat

The lobby has a chat. A message is up to 200 characters, and longer text is cut.

- A player can send 5 messages in any 5 seconds. Past that, the sender sees "Slow down".
- The server keeps the last 50 lines and sends them to anyone who joins.
- System lines tell everyone when someone joins, leaves, becomes host, or starts or ends a game.
- Messages are shown as plain text, never as HTML.

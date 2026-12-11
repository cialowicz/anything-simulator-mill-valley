# Superheroes

**Status** — All five phases implemented

Play as a superhero instead of a regular person. You're a regular person unless you choose otherwise. The menu asks whether you play as a **Human** or a **Superhero**, and a superhero is one of six: Webshot, Wolfclaw, Eyeblast, Steelsuit, Brooding Benevolent Billionaire and Mr. Hangreen. All six are original characters, named for their powers. Each has his own suit, built in code like everyone else (see [the low-poly look](07-low-poly-look.md)), and his own powers. Heroes work in multiplayer: other players see your suit, and your powers hit their townspeople and them in a match.

Hits stay cartoon knockouts, as with [weapons](18-weapons.md): people fall over and get up, monsters and dangerous animals fade away, and cars stall, burn and blow up.

## Picking a hero

- The menu's **You** tab has a **Play as** row with **Human** and **Superhero**. Human is the default. Picking **Superhero** shows the six heroes, each with his name and one line on his powers, and picking one makes you that hero at once.
- The choice works from the start menu and from the pause menu, which is the same menu. **Human** turns you back into your own character.
- The choice is saved in the browser with your character and loads at startup. An unknown hero falls back to Human.
- The **Character** creator still edits your own human look. While it's open you see yourself out of costume.
- A hero's suit colors are changed at the **Suit Station** in Vindicators Viewtower's lobby, which can also pick the hero. A note under the heroes says so, with a **Go** button to the tower ([spec 56](56-suit-station.md)).

## Every hero

- **Powers only.** Heroes don't carry the bat, pistol, shotgun, rifle or RPG. **1**, **2**… pick the hero's powers in order, **0** or **Q** puts them away, and the mouse wheel cycles through them. With nothing picked, the trigger throws a hero's punch.
- A hero starts with his first power ready (Webshot's webs, Wolfclaw's claws).
- Each hero has his own height, toughness, healing, speed, jump and punch. The health bar still runs from 0 to 100; a tough hero loses less of it from each hit.
- A hero lands safely from his own jumps. Each hero has a landing speed he can take without getting hurt.
- Heroes still drive, fly, swim, dive and skydive like anyone else. Getting into a vehicle (or a friend's) ends a web swing, a flight, a glide or a grapple, and drops whatever Mr. Hangreen holds; so does changing hero.

| Hero | Height | Damage taken | Heals | Walk · run | Jump | Lands safely up to | Punch |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Human | yours | all of it | 1.5 a second, 5 s after a hit | 4.2 · 7.5 m/s | 4.6 m/s | 9 m/s | 12, light shove |
| Webshot | 1.78 m | 60% | 4 a second, after 3 s | 4.8 · 11 m/s | 9 m/s | 35 m/s | 25, shove 3 m/s |
| Wolfclaw | 1.60 m | 70% | 25 a second, after 1 s | 4.6 · 9.5 m/s | 6.5 m/s | 16 m/s | 30, shove 4 m/s |
| Eyeblast | 1.88 m | 80% | 3 a second, after 4 s | 4.4 · 8.5 m/s | 5.5 m/s | 12 m/s | 18, shove 2 m/s |
| Steelsuit | 1.90 m | 35% | 3 a second, after 4 s | 4.2 · 8.5 m/s | 5 m/s | 30 m/s | 35, shove 5 m/s |
| Brooding Benevolent Billionaire | 1.88 m | 75% | 2 a second, after 5 s | 4.4 · 9 m/s | 8.86 m/s (4 m high) | 14 m/s | 28, shove 3 m/s |
| Mr. Hangreen | 2.60 m | 25% | 6 a second, after 3 s | 5 · 13.5 m/s | 9 m/s (4 m), and leaps | 40 m/s | 80, shove 10 m/s |

## The suits

Every suit has the same jointed body as everyone else, so it walks, runs, swims, tumbles and ragdolls the same way. Faces that show keep your skin tone.

- **Webshot** — red with blue sides, arms and legs, thin black web lines, a black spider on the chest, and a full red mask with big white eye lenses rimmed in black.
- **Wolfclaw** — yellow with blue shoulders, sides and gloves, black tiger stripes down the sides, a red belt, and a blue cowl with tall pointed fins, his face showing below it. Three silver claws come out of each fist when he draws them.
- **Eyeblast** — dark blue with a yellow harness and belt, a cowl showing his face and hair, and a red ruby visor across his eyes.
- **Steelsuit** — red armor with gold arms and legs, a gold faceplate with glowing slit eyes, and a glowing power core in the chest.
- **Brooding Benevolent Billionaire** — gray with a black bat on the chest, a yellow utility belt, black gloves and boots, a black cowl with pointed ears that shows his jaw, and a black cape down his back.
- **Mr. Hangreen** — green skin, huge shoulders and arms, dark messy hair, and torn purple shorts. He's 2.6 m tall.

The cowls (Wolfclaw's, Eyeblast's and the Billionaire's) fit over the whole back and sides of the head, the ears and the neck, in the cowl's color, leaving only the lower face bare ([headgear](07-low-poly-look.md#people)).

## Wolfclaw (phase 1)

- **1** draws the claws (they're out when you become him), and **Q** sheathes them. Click to slash, every 0.3 s. Each slash does 60 damage and shoves 5 m/s, and two wreck a sedan.
- Slashes alternate a **lunging swipe** and a **jab**, switching hands: swipe right, jab left, swipe left, jab right.
  - A swipe winds the claws up high and out to the side, then cuts down and across in front as his shoulders turn through. He lunges onto that foot, a 0.9 m step forward over 0.18 s. It reaches 1.8 m in a 140° arc.
  - A jab drives the claws straight out from the shoulder, his body leaning in behind it. It reaches 2.2 m in a narrow 50° arc.
  - The other hand stays up on guard.
- **Fast healing.** He heals 25 points a second, starting 1 s after a hit.
- **Super strength.** His punches hit and shove harder than a human's (see the table).

## Webshot (phase 2)

**1** is his webs, ready when you become him, and **F** calls the Webcar. What a click does depends on where you aim.

### Webs

- Aiming no more than 12° above the horizon, a click shoots a web along the crosshair, up to 30 m, every 0.4 s. It stops at the first thing it meets, like a bullet, and ties that up:

| What it hits | Tied up |
| --- | --- |
| A townsperson or a police officer | Wrapped in a web cocoon, standing, for 8 s, then they break free and run away for 8 s |
| A dog, deer, coyote or mountain lion | Wrapped for 8 s, standing still. A coyote or lion can't bite. Then it runs off |
| A zombie, runner or slime | Held in a cocoon for 6 s: it can't move or attack |
| A brute | Held for 3 s |
| The nest | Nothing |
| An NPC car | Stops dead with its windshield webbed over for 6 s, then drives on |
| Another player, in a match | Stuck in place for 1.5 s (it counts as 1 point of damage); caught in the air, they drop to the ground first |

- A web does no damage. Webbing something again starts its time over. Any other hit (a punch, a car) works as usual and tears the web off.
- Webbing a person or an officer in a cop's sight is an offense, like hitting them.

### Swinging

- **Hold** the click while aiming more than 12° above the horizon: a line shoots up to an anchor high in the sky ahead, out of sight above the screen, and you swing on it.
- The anchor is 18 m ahead along your heading (nearer overhead, down to 9 m, the higher you look), 28 m above the ground there, and never less than 45° above you, so it's always off the top of the screen. The line never lets you swing lower than 1 m above the ground under the anchor, and it reels in for the first 0.35 s (and until it's that short), yanking you up.
- A new line kicks you forward 7 m/s and up 3 m/s from the ground, or forward 3 m/s in the air.
- Gravity swings you, and he pumps along the swing by himself (4 m/s²). **W** pumps harder (9 m/s²), **S** stops pumping, and **A**/**D** lean you sideways (3 m/s²). Pumping only works within 22 m of the ground and at least 8 m below the anchor, so chained swings stay about rooftop high. The mouse turns you, and the next line goes where you face. Your top speed is 35 m/s.
- **Let go** to fly off with your speed and a little lift (2 m/s up). In the air, look up and hold again to shoot a new line and keep swinging. Your speed carries you until you land, and you can steer a little (2 m/s²). Webshot lands safely up to 35 m/s.
- Buildings and hills stop you as they stop anyone on foot, and you can land in the water and swim.
- Your arm reaches up along the line.

### In multiplayer

- Other players see your swing line, and anyone tied up in a cocoon, on their screens too.
- In a shared town, webs go to the server like any hit. Townspeople, animals, monsters, officers and cars stay tied up for everyone, and their cocoons come with the town's updates.

### The Webcar

- **F**, on foot, calls the Webcar, the way Brooding Benevolent Billionaire calls the Nightcar: it pulls up 3.5 m to his right with its side in reach, facing his way, on the first clear spot it finds (else his left, a little farther out on either side but never with its door more than 3 m from him, or ahead or behind). If it's already out, it comes to him the same way, good as new: repaired, put out if it was burning, its guns full. Nobody else can call it.
- It looks like a chunky toy car: a rounded red body with black web lines and big fenders over fat blue wheels with webbed hubs, a blue bumper all the way round, Webshot's white mask eyes rimmed in black on the front corners as headlights, a blue hood plate with a black spider and studs round it, a blue webbed grille, a big blue wing on two struts over the tail, and an open blue cockpit.
- It's open-topped with **one seat, in the middle**, and he's in plain view driving it: seated in the cockpit from the chest up, in his suit, seen from outside by him and other players. In first person you look out from that seat.
- 260 kW drives all four wheels: quick off the line, 60 m/s flat out, cornering at 1.05 g, and 160 points of toughness. No guns.

## Steelsuit (phase 3)

**1** is his blasters (ready when you become him) and **2** his missiles.

### Flying

- **Jump, then press Space again in the air** to fly. In flight he hovers: gravity doesn't pull him down.
- **W**/**S** fly forward and back and **A**/**D** sideways, at up to 14 m/s, toward where you face. **Space** climbs and **C** descends, at up to 9 m/s. Let go and he slows to a hover (in about half a second).
- **Shift** with **W** boosts, speeding up to 60 m/s. By mouse aim, and on a touch screen, he flies the way you look, up or down too. Flown Pro or Arcade with a mouse, he flies like an aircraft: the mouse is a yoke that banks him and pulls his nose round, and **A**/**D** are a light rudder ([flight controls](59-flight-controls.md#steelsuits-boost)).
- He leans into the way he's moving, up to 25° when cruising. Boosting, he flies flat out, head first, along his path, belly down, and banks into a turn like a plane: his back tilts toward the inside of the turn by as much as the turn pulls him sideways against gravity, up to 70°. Flames burn under his boots, and under his palms when hovering.
- **Sound.** His boots and palms roar like rockets ([thrusters](10-sound.md#your-vehicle)): softest coming down, steady hovering, harder cruising and climbing, and at full roar boosting, brighter the faster he goes, with the wind rising. Taking off and kicking into a boost light the burners with a deep whump. Other players hear him where he flies.
- **Land** by coming down onto the ground without holding Space; he walks off. Coming down faster than his safe landing (30 m/s) hurts. Touching the water drops him in to swim.
- Buildings and hills stop him, as anyone on foot. He can fly up to 1,500 m above the sea.
- A big blast knocks him out of the air.

### Blasters and missiles

- While he has a power picked, on the ground or hovering, the camera looks over his shoulder with a crosshair, like a gun; boosting, it follows behind.
- **Blasters** (**1**): a click fires a bright bolt from his palm along the crosshair, up to 80 m, every 0.3 s, his arm thrown out after it. It does 30 damage and shoves what it hits 8 m/s. People within 40 m run, as from a gunshot.
- **Missiles** (**2**): a click fires a missile from alternate shoulders toward whatever is under the crosshair, every 1 s. It flies like an RPG rocket and bursts like the car's rocket pod's (5 m, 90 at the center; smaller than the RPG's), and can hurt him close up.
- In a match, a blaster bolt does 18 to another player; missiles count as RPG rockets.

### Seen by others

- Other players see him fly: leaning, flat out when boosting, with his boot flames.

## Eyeblast (phase 3)

**1** is his eye beam, ready when you become him.

- **Hold** the click to fire a steady red beam from his visor along the crosshair, up to 60 m. Let go and it stops. While he has it picked, the camera looks over his shoulder with a crosshair, like a gun.
- The beam stops at the first thing it meets, like a bullet: a wall, the ground, a vehicle, a person or an animal.
- Every 0.15 s the beam hits what it's on for 12 damage and shoves it 6 m/s away from him: people are knocked over and stay down while it holds them, coyotes and monsters wear down, and cars take damage until they stall and burn.
- People within 40 m run, as from a gunshot.
- While firing he holds two fingers to the side of his visor, and his head turns with the beam. A red glow shines at his visor and sparks fly where it hits.
- In a match, each hit on another player does 7.

### Seen by others

- Other players see his beam, from his visor to where it ends.

## Brooding Benevolent Billionaire (phase 4)

**1** is his wingblades (ready when you become him), **2** his grappling gun, and **F** calls the Nightcar.

### Wingblades

- A click throws a wingblade along the crosshair, every 0.5 s. It flies at 35 m/s, spinning, up to 40 m, and the first thing it meets takes 25 damage and a 4 m/s shove: people are knocked over, and animals, monsters and cars are hurt. Then (or at the end of its flight) it flies back to his hand at 25 m/s.
- In a match a wingblade does 15 to another player.

### Gliding

- In the air, **Space** opens his cape into wings and he glides; **Space** again folds it and he drops. Landing folds it too.
- Gliding, he flies the way he faces at 12 m/s, sinking 2.5 m/s. **W** dives (17 m/s, sinking 4.5 m/s), and **S** slows him (7 m/s, sinking 1.8 m/s). The mouse turns him. He reaches the speed he's after in about a second.
- He leans forward into the glide with his arms out holding the cape's wings wide.
- Buildings stop him, and touching the water drops him in to swim.

### The grappling gun

- With **2** picked, a click fires the grappling gun along the crosshair at a wall or the ground up to 45 m away. Nothing to grab (sky, too far): nothing happens.
- The line pulls him to the point at 24 m/s. Hooked on a building's wall, he's pulled up to just above the top of the wall, 1.5 m over its edge. On arrival he's launched up 7 m/s and forward 6 m/s, and his cape opens into a glide.
- The line shows from his hand to the hook, for him and other players.

### The Nightcar

- **F**, on foot, calls the Nightcar: a long, low, black armored car with bat-wing fins, big rear tires and a jet exhaust. It pulls up beside him, 3.5 m to his right with its door in reach, facing his way, on the first clear spot it finds (else his left, ahead or behind). If it's already out, it comes to him the same way, good as new: repaired, put out if it was burning, its guns full. Nobody else can call it.
- On a touch screen, the **Nightcar** button calls it, as **Webcar** does for Webshot (specs/30-touch-controls.md).
- It seats 2, with 520 kW driving the rear wheels, 1.15 g cornering, a 90 m/s top speed, and 250 points of toughness. It comes with twin machine guns fitted.

### Seen by others

- Other players see him glide with his wings out, his grappling line, and the Nightcar.

## Mr. Hangreen (phase 5)

**1** is his smash (ready when you become him), **2** his ground pound and **3** his throw.

### Big

- He's 2.6 m tall and bumps into things as a big body: 0.6 m around and 2.5 m high. Knocked out, he falls as a rag doll his own size.
- **Nothing in town knocks him over.** A car, bike or truck that runs into him stops dead against him as against a wall, bouncing back a little and taking three times its speed in damage, and he stays on his feet. NPC cars stall where they hit him. Being run over in a match and a brute's charge don't knock him over either. Only explosions do.

### Leaping

- **Tap Space** and he jumps 4 m (9 m/s).
- **Hold Space** on the ground and he crouches, charging; let go and he leaps the way he faces. Held 0.25 s it's a small leap (12 m/s up, 8 m/s ahead); held 1 s or more, a huge one (22 m/s up, 22 m/s ahead): about 25 m high and 100 m across. In the air **W**/**A**/**S**/**D** steer a little.
- Landing faster than 14 m/s sends out a **shockwave** that throws everything nearby, as a ground pound does, sized by how hard he came down (full size at 25 m/s). He's never hurt by his own landings below 40 m/s.

### Smash, pound and throw

- **Smash** (**1**): click to punch with either fist, every 0.4 s: 80 damage and a 10 m/s shove, reaching 1.9 m in front. It knocks poles flat and fells trees it hits.
- **Ground pound** (**2**): a click slams both fists into the ground, every 1.2 s: a shockwave out to 8 m that does up to 60 damage and shoves up to 12 m/s, falling off with distance. People and animals go flying, cars are shoved and damaged, poles within 4 m fall. In the air, a click dives him straight down at 35 m/s, and he lands in a pound out to 10 m with up to 80 damage. A dive into deep water just ends. He's never hurt by his own pound, and dust rings out from it.
- **Throw** (**3**): a click picks up whatever is nearest within 3.5 m in front of him and lifts it over his head: a car or a bike (parked, your own, or one in traffic, its driver jumping out), a townsperson (a rider comes off their bike) or a police officer, a dog, a deer, coyote or mountain lion, or a monster (not the nest). A second click throws it along the crosshair.
  - A car or bike flies at 28 m/s, rising 6 m/s, tumbling. It crashes, dents and burns like any car, and knocks over whoever it hits.
  - People, officers, zombies, runners and brutes lie across his hands as rag dolls and fly as them at 22 m/s, rising 6 m/s; a thrown monster loses 30. Picking up a person or an officer in a cop's sight is an offense.
  - Dogs, deer, coyotes, lions and slimes fly at 22 m/s, rising 6 m/s, until they come down (a wall stops them), knocked over where they land; a coyote, lion or slime is hurt by twice its landing speed (at most 80).
  - He walks with it overhead; switching power, or getting knocked out, drops it. In a shared town, a thrown person, animal or monster is knocked flying on the server too.
- In a match, his smash does 15, a pound up to 25.

### Smashing through

- Running at more than 6 m/s, he bowls over whatever's in front of him every 0.25 s: 40 damage and a 9 m/s shove to people, animals, monsters and cars within 1.3 m in a 140° arc ahead.
- Running into a tree (faster than 4 m/s) fells it: it tips over the way he's going and lies there, and he runs on through. Felled trees stand back up a minute and a half later, once he's 150 m away. Poles, signs and signals go down as when a car hits them.
- Buildings still stop him.

### Seen by others

- Other players see his leaps, his pounds (as a ring of dust) and a car he's holding or has just thrown. Felled trees and knocked poles are each player's own.

## In multiplayer

- Your hero goes out with your look, so other players see your suit, and Wolfclaw's drawn claws.
- In a shared town, your powers' hits on townspeople, animals, monsters and NPC cars go to the server, as weapon hits do.
- **Matches are evened out.** In deathmatch and capture the flag, a hero takes at least 75% of each hit, heals at most 6 points a second, starting at least 2 s after a hit, and each power's hits on other players do its match damage: claws 30, any hero's punch 15. The server checks each power's reach like a weapon's.

## Acceptance checks

These checks are unit tests in `tests/unit/heroes.test.ts`, `tests/unit/character.test.ts` and `tests/unit/models.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Into a seat (`web.test.ts`, `hangreen.test.ts`) | Webshot swinging gets into a car: the line is gone, and after a drive he gets out by the car, not pulled back. Mr. Hangreen holding a car who becomes Human drops it. |
| Calling a wreck (`billionaire.test.ts`) | The Nightcar, called again after it was set burning, comes repaired, not burning, with full guns, and doesn't blow up. |
| Saving the choice | A saved hero reloads, and an unknown one loads as Human. An old save with no hero loads as Human. |
| Every suit builds | Every suit makes a well-formed, deterministic model with the same parts as a person. Its soles are at the ground and its head's top is within 8 cm of the hero's height, allowing for Wolfclaw's fins and Brooding Benevolent Billionaire's ears. A suit ignores your clothes but keeps your skin where the face shows. |
| Powers only | As a hero, **2** to **4** don't pick a gun. As Wolfclaw, **1** draws the claws and **Q** sheathes them. |
| Claws | A slash hits someone 1.5 m in front and shoves them, and misses someone 1.5 m behind. Holding the trigger slashes every 0.3 s: swipe right, jab left, swipe left, jab right. A swipe lunges him about 0.9 m forward and hits someone well off to the side in front; the jab that follows reaches someone 2.6 m ahead of where he started. Two slashes wreck an NPC sedan. |
| Hero stats | A hero walks, runs and jumps at his speeds, and lands safely from his own jump. He loses his share of each hit. Wolfclaw heals 25 a second, starting 1 s after a hit. |
| Matches | In a match, a hero takes at least 75% of each hit and heals no faster than 6 a second. Claws on another player do 30. The server accepts a claw hit from 2.2 m and refuses one from 30 m. |
| In multiplayer | A look with a hero goes out and comes back with it. A foot pose with drawn claws parses, and one with an unknown weapon doesn't. |
| Webs | Aimed level, a click webs someone 10 m ahead: they stand in a cocoon, don't fall, and break free and run 8 s later. A webbed NPC car stops dead and loses no toughness. A webbed coyote can't bite, and runs off after 8 s. A zombie is held 6 s, a brute 3 s, and the nest not at all. Webs reach 30 m and fire every 0.4 s. Aimed up, a click doesn't shoot a web. |
| Swinging | Holding the click while looking up lifts Webshot off the ground and carries him forward, never farther from the anchor than the line. The anchor is ahead and high above, and never so low that the swing would touch the ground. Letting go keeps his speed in the air, and he lands unhurt. Holding again in the air starts a new swing. Aimed level, holding doesn't swing. |
| Webbed in a match | A web on another player in a match does 1 damage, named "web", and a player it hits can't move for 1.5 s; one webbed in mid-jump comes down rather than hanging there. The server accepts a web from 30 m. |
| Webs over the network | A webbed person's, dog's, car's and officer's time left, and a webbed animal's or monster's state, go out with the town and come back. A foot pose with a swing line's anchor, or tied up, parses. |
| Flying | As Steelsuit, Space in the air takes off; on the ground Space only jumps. In flight he hovers in place with no keys, climbs on Space and descends on C at 9 m/s, cruises at 14 m/s on W, and boosts toward where he looks (up too) to 60 m/s with Shift and W. Coming down onto the ground without Space lands him unhurt; a boost into the ground faster than 30 m/s hurts. A wall stops him. Another hero can't fly. |
| Blasters and missiles | A blaster bolt hits someone 20 m ahead and knocks them over, does 30 to a coyote, and fires every 0.3 s. A missile flies toward the crosshair and bursts, every 1 s, from alternate shoulders. In a match, a bolt on another player does 18, named "blaster"; the server accepts one from 80 m. |
| Banking | Boosting straight, he doesn't bank. Turning left, his left side dips and his back tilts left (and right for right); a sharper turn banks more, never past 70°. He faces along his path, belly down, not where he looks. |
| Flying over the network | A foot pose that's hovering or boosting parses. |
| Eye beam | As Eyeblast, the beam is ready. Held 1 s at someone 15 m ahead, it hits 7 times (every 0.15 s) and knocks them over; it's there while held and gone when let go. One hit does 12 to a coyote. Held 2 s on an NPC sedan, it stalls it. A wall stops it: someone behind isn't hit, and the beam ends at the wall. In a match each hit on another player does 7, named "beam"; the server accepts one from 60 m. A foot pose with the beam's end parses. |
| Wingblades | As Brooding Benevolent Billionaire, a click throws a wingblade that knocks over someone 15 m ahead, then comes back to his hand and is gone. Every 0.5 s. It does 25 to a coyote. In a match it does 15 to another player, named "wingblade"; the server takes one from 40 m. |
| Gliding | Space in the air opens the cape: he sinks about 2.5 m/s and flies 12 m/s the way he faces; W dives faster and S floats slower. Space folds it and he falls. He lands unhurt from a glide. On the ground Space only jumps, and another hero can't glide. |
| The grappling gun | Aimed at a 12 m wall 20 m ahead, the grapple pulls him to just above its top, launches him and opens his cape. Aimed at the sky, nothing happens. |
| The Webcar | As Webshot, F calls it 3.5 m to his right, facing his way, and again after he's walked away. With posts 2.5 m either side of him, it pulls up farther out and he can still get in; Brooding Benevolent Billionaire's F calls the Nightcar instead, and another hero's F calls neither. Its spec is quick, seats 1 in the middle, drives all four wheels, has no guns and 160 toughness. Its model builds with its seat in the middle under the eye, and it's open so the driver is drawn. |
| The Nightcar | F calls it 3.5 m to his right, facing his way; F again brings it back to him after he's walked away. Another hero's F doesn't. Its spec is fast, tough, seats 2 and has the machine guns; its model builds. A foot pose that's gliding, or grappling with the hook's point, parses. |
| In the browser (e2e), Brooding Benevolent Billionaire | As Brooding Benevolent Billionaire, F calls the Nightcar and E gets in. On foot, a wingblade knocks over a person ahead. |
| Mr. Hangreen | He collides 0.6 m around. A tap jumps 4 m; held 1 s, a leap goes 20 m or more high and 60 m or more ahead, and lands unhurt in a shockwave that knocks someone 4 m away over. His smash knocks someone over and does 80 to a monster. A pound throws someone 5 m away and shoves a parked car, and doesn't hurt him; in the air it dives him down. Grabbing a car 3 m in front lifts it over his head; throwing sends it flying along the crosshair, and it lands 20 m or more away. He picks up a parked bike the same way. Someone 1.8 m in front is lifted over his head (above 2.3 m) and thrown, landing knocked over more than 10 m away. A deer is carried above 2 m and lands knocked over more than 10 m away. A thrown zombie flies more than 8 m and is hurt. A car rolling into him at 15 m/s doesn't knock him over: it stops (under 4 m/s) and is damaged, and nothing the town does tumbles him. Running at a tree fells it, and he passes where it stood. A knocked-out Mr. Hangreen's rag doll is 2.6 m tall. A foot pose with a pound count and a held car parses. |
| In the browser (e2e), Mr. Hangreen | As Mr. Hangreen, a ground pound knocks over a person beside him, and holding Space then letting go leaps him high. |
| In the browser (e2e), Eyeblast | As Eyeblast, hold the click at a person ahead: the beam shows and they fall over. |
| In the browser (e2e), Steelsuit | As Steelsuit, jump and press Space: he takes off, climbs on Space, and lands. A blaster bolt knocks over a person ahead. |
| In the browser (e2e) | As Webshot, click at a person ahead: they're wrapped in a cocoon. Look up and hold: you swing up off the street and forward, then let go and land. F calls the Webcar and E gets in. |
| In the browser (e2e), phase 1 | Pick **Superhero**, then **Wolfclaw**: the suit shows and the choice survives a reload. Press **1** and slash a person beside you: they fall over. Pick **Human**: your own character is back. |

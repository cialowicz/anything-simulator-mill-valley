# Your character

**Status** — Approved and implemented

Make the hero your own. A character creator in the menu sets your name, body, hair, face, clothes and army gear. The real barbers, hair salons and clothes shops around Mill Valley let you restyle on the go. The browser remembers your character and your [pet](79-pets.md), including through outfit changes.

## The creator

- The menu has a **Character** button. It opens the creator beside a slowly turning view of your character in the world, and every change shows right away.
- **Name:** up to 16 letters, numbers and spaces. People will use it in conversations later.
- **Body:** skin tone (7), height from 1.30 m to 1.95 m, and build from slim to broad.
- **Hair:** 10 styles (short, long, buzz cut, curly, ponytail, mohawk, bald, cap, beanie, sun hat), 8 hair colors, and facial hair (none, stubble, mustache, full beard).
- **Face:** glasses (none, round, square, sunglasses).
- **Clothes:** a top (T-shirt, long sleeves, tank top, hoodie, or an open jacket over the shirt) in one of 10 shirt colors, a jacket color (6), bottoms (pants, shorts or a skirt) in 6 colors, shoes (5), a hat color (6) for the cap, beanie or sun hat, and a backpack or none.
- **Surprise me** rolls a random look. **Done** returns to the menu.
- **Army gear:** camouflage, army boots, an army belt, an army helmet and night vision goggles, each on its own (below).
- Each choice has **‹ ›** buttons and shows its current value. Height and build use sliders.

## Army gear

Five rows under **Gear**, also available in clothes shops. All start off.

| Row | Choices | Look |
| --- | --- | --- |
| Camouflage | None, Woodland, Desert | The top, sleeves, jacket and bottoms take a blotchy pattern instead of their colors. The Shirt, Jacket and Pants color rows show **Camo** and are off. |
| Boots | Shoes, Army boots | Tall laced boots over the ankle, black (tan with desert camo). The Shoes color row is off. |
| Belt | None, Army belt | A web belt with a buckle and pouches. |
| Helmet | None, Army helmet, and Crew helmet once [Fire Season](63-fire-season.md#the-story) has earned it | A helmet with a chin strap, olive, or in your camouflage. The crew's is a hotshot's, yellow and scuffed. It takes the place of a cap, beanie or sun hat; long hair and ponytails still show. |
| Night vision | None, Goggles | Goggles pushed up on the helmet, or on a head strap without one. |

- A superhero's suit replaces the clothes, so gear doesn't show (or work) while you play as one.
- Others in multiplayer see your gear. The lobby accepts a look of up to 32 entries.

### Night vision

- Wearing the goggles, **N** flips them down, and **N** again pushes them up. On a touch screen, **Night vision** is in the **⋯** menu.
- Down, the view turns green. **The goggles only help at night:** in the dark the ambient light, sky and fog are raised so you can see. By day they're far too bright: the picture glares and washes out, more the lighter it is, until you push them up. They work on foot, in vehicles and on horseback. The HUD and maps keep their colors.
- The goggles on your character move down over the eyes. (Others see them up.)
- Closing the creator after putting goggles on says **Press N for night vision**. Without goggles, **N** does nothing.
- Taking the goggles off, or putting on a superhero's suit, turns night vision off. It isn't saved: every visit starts with them up. The character creator shows normal colors.

## Saving

- Your character is saved in the browser's local storage whenever it changes, and loaded at startup. With nothing saved, or with something unreadable, you start as the green-capped hero. Values out of range are clamped, and unknown choices fall back to the hero's. A character saved before tops, bottoms and backpacks existed loads in a T-shirt and pants with no backpack, and one saved before army gear has none of it. **Surprise me** now and then rolls a piece of army gear.

## Shops around town

- Every barber and hair salon from OpenStreetMap gets a red-white-and-blue barber pole on the sidewalk in front. There are 13 in the map area. Every clothes and shoe shop gets a clothing rack. There are 35.
- On foot, within 3 m of a pole or rack, the prompt reads **E · Get a haircut at Russ' Barber Shop** or **E · Try on clothes at …**. When a shop has no name, it uses "the barber" or "the shop".
- **E** pauses the game and opens the creator showing only that shop's section: hair and facial hair at a barber, clothes and glasses at a clothes shop. **Done** goes straight back to playing.
- A shop's prompt only wins over a vehicle's when the shop is closer.
- The **Suit Station** in Vindicators Viewtower's lobby opens the creator's **Suit** section: the hero you play and his suit's colors ([spec 56](56-suit-station.md)).

## Acceptance checks

These checks are unit tests in `tests/unit/character.test.ts`, `tests/unit/models.test.ts`, and `tests/unit/mill-valley.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Saving | Empty, broken or throwing storage gives the hero's look. Out-of-range values are clamped and unknown choices fall back. A saved look reloads unchanged, and names are trimmed to 16 allowed characters. |
| Every look builds | Every hair style, facial hair, glasses, top, bottoms and backpack choice, at every height and build, makes a well-formed, deterministic model. Its soles are at the ground and the top of its head is within 8 cm of its height, allowing for a mohawk and a sun hat's crown. |
| Choices change the model | Different hair styles, beards and glasses each change the head mesh. Tops change the chest and arms, bottoms the hips and legs, and a backpack the chest. Height scales the body. |
| Shop spots | The real map has at least 10 barber spots and 25 clothes spots, each standable on the sidewalk within 40 m of its shop. |
| Visiting a shop | On foot beside a shop spot, the prompt names it, and **E** asks the game to open that shop's section. Inside a car, or with a closer vehicle, it doesn't. |
| In the browser (e2e) | Open **Character**, pick a new hair style and shirt, a hoodie, shorts and a backpack, and see the hero's look change. After a reload it's still there. Walk to a barber and press **E**, and the creator opens on the hair section. |
| Army gear saves | Each gear choice round-trips, unknown ones fall back to none, and a whole look passes the lobby's check. |
| Army gear builds | Every gear choice builds a well-formed, deterministic model at the smallest and tallest sizes, soles on the ground and top within 8 cm of the height. Camouflage paints the clothes in several pattern colors and leaves skin alone; boots reach higher than shoes; the helmet, belt and goggles change the head or hips; goggles move down when in use. |
| Night vision | Only goggles toggle it; taking them off turns it off. At night it raises the ambient light and sky; at noon it leaves them as they are, and the picture's brightness is at least double the night's. Touch play offers it in **⋯** only with goggles on. |
| Army gear in the browser (e2e) | Put on camouflage, boots, belt, helmet and goggles in the creator, close it, press **N** and see the view turn green; press it again and it clears. |

## Creator navigation

In the full creator, group the existing controls under Body, Face, Clothes,
Gear and Costume. Open on Body. Switching categories preserves edits and
keeps Done and Surprise me available. On a phone in portrait orientation,
dock the panel below the preview and let the rows scroll independently. A new costume starts on First.
Shop filters and the Suit Station keep their existing scope. In You, show
Human, Superhero and [Dinosaur](76-play-as-a-dinosaur.md) as a single segmented Play as control like Season.
Show **Character** and **Racing gear** only while the Human tab is selected, including when browsing other forms before choosing one. Selecting Superhero reveals the hero list. Dinosaur reveals the species list. Choosing Human restores the
ordinary character. See [Formula driver gear](75-formula-driver-gear.md)
for the separate helmet and racing suit picker.

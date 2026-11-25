# Your character

**Status** — Approved and implemented

Make the hero your own. A character creator in the menu sets your name, body, hair, face and clothes. The real barbers, hair salons and clothes shops around Mill Valley let you restyle on the go. The browser remembers your character.

## The creator

- The menu has a **Character** button. It opens the creator beside a slowly turning view of your character in the world, and every change shows right away.
- **Name:** up to 16 letters, numbers and spaces. People will use it in conversations later.
- **Body:** skin tone (7), height from 1.30 m to 1.95 m, and build from slim to broad.
- **Hair:** 10 styles (short, long, buzz cut, curly, ponytail, mohawk, bald, cap, beanie, sun hat), 8 hair colors, and facial hair (none, stubble, mustache, full beard).
- **Face:** glasses (none, round, square, sunglasses).
- **Clothes:** a top (T-shirt, long sleeves, tank top, hoodie, or an open jacket over the shirt) in one of 10 shirt colors, a jacket color (6), bottoms (pants, shorts or a skirt) in 6 colors, shoes (5), a hat color (6) for the cap, beanie or sun hat, and a backpack or none.
- **Surprise me** rolls a random look. **Done** returns to the menu.
- Each choice has **‹ ›** buttons and shows its current value. Height and build use sliders.

## Saving

- Your character is saved in the browser's local storage whenever it changes, and loaded at startup. With nothing saved, or with something unreadable, you start as the green-capped hero. Values out of range are clamped, and unknown choices fall back to the hero's. A character saved before tops, bottoms and backpacks existed loads in a T-shirt and pants with no backpack.

## Shops around town

- Every barber and hair salon from OpenStreetMap gets a red-white-and-blue barber pole on the sidewalk in front. There are 13 in the map area. Every clothes and shoe shop gets a clothing rack. There are 35.
- On foot, within 3 m of a pole or rack, the prompt reads **E · Get a haircut at Russ' Barber Shop** or **E · Try on clothes at …**. When a shop has no name, it uses "the barber" or "the shop".
- **E** pauses the game and opens the creator showing only that shop's section: hair and facial hair at a barber, clothes and glasses at a clothes shop. **Done** goes straight back to playing.
- A shop's prompt only wins over a vehicle's when the shop is closer.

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

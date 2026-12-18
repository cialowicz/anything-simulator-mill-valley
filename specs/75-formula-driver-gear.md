# Formula 88 · Helmets and racing suits

**Status** — Approved and implemented. Extends [Your character](16-character.md),
[Formula racing](64-formula-racing.md) and [multiplayer](31-multiplayer.md).

## Choose your gear

Open **You → Human → Racing gear** from the main or pause menu, or **Racing gear**
in the Formula garage. Use the same picker everywhere. All six designs are
available from the start, on keyboard and touch. No race, shop or unlock required.

- Give **Helmet** and **Racing suit** independent choices. Each has **Match car**
  and the six named liveries. Start both on **Match car**. **Match both to car**
  restores the two automatic choices in one action.
- Show the full driver and a close-up of the helmet. Rotate the preview to
  inspect the back. Use labeled color swatches with a visible selection mark.
  Preview changes immediately. **Apply** saves both choices and returns to the
  previous screen. **Cancel** or Escape discards the preview.
- Add independent **Wear helmet outside the car** and **Wear suit outside the
  car** switches, both off initially. A player can walk around the paddock in
  the suit with the helmet off. Changing gear never changes the car's paint.
- Allow edits during Practice and races without leaving the car. In a live LAN
  race also offer the picker directly from the timing panel. Keep the race
  clock and position updates running while this picker is open and show
  **Race continues**. Preserve normal pause and network timeout rules.

## Six sponsor-free designs

Use the existing Formula paint definitions for each team's colors. Give the
late-1980s full-face helmets a dark wraparound visor, a defined chin bar, vents
and a stripe visible from the chase camera. Give the one-piece suits a high
collar, shoulder tabs, contrasting side panels, gloves, cuffs and racing boots.
Keep the graphics legible at game scale without lettering or advertising.

| Car livery | Helmet | Suit |
| --- | --- | --- |
| White and vermilion | White shell with a vermilion chevron over the crown | White with vermilion shoulders and diagonal hip panels |
| Golden yellow | Yellow with a navy band and twin crown stripes | Yellow with navy sleeves and side seams |
| Four colors | Green crown, yellow brow, red chin and blue sides | Green chest, yellow shoulders, red waist and blue legs |
| Scarlet | Scarlet with a narrow cream stripe and black chin | Scarlet with black sides and fine gold piping |
| Blue and white | White with a broad blue center stripe and red edging | Blue with white chest and sleeves and a red belt |
| Black and gold | Black with twin gold pinstripes | Black with gold shoulders and gold stripes down the legs |

## Acceptance checks

| Input | Expected result |
| --- | --- |
| Select Golden yellow, then Scarlet in the garage | Both automatic pieces follow the preview. Garage cancellation leaves the last driven livery unchanged. |
| Set a Black and gold helmet and an automatic suit, then change car livery | The helmet stays black and gold. Only the suit follows the car. A fixed suit works independently too. |
| Choose Match car away from the garage | Use the current race livery, otherwise the last confirmed Formula livery, defaulting to White and vermilion. The free-drive Formula 88 uses its own base livery while driving. |
| Drive in chase view, switch to the cockpit, then exit | The seated driver wears the selected helmet, shoulders and gloves. The helmet never blocks the driver's view. On foot, show only the pieces enabled for outside wear. No duplicate driver or floating helmet. |
| Wear either piece on foot and then turn it off | Cover conflicting hair, hats, glasses or garments while worn. Restore the saved look and equipment when removed. Special costumes, superhero forms and required activity uniforms take priority outside the Formula car. |
| Open Character with a helmet or racing suit enabled on foot | Preview the same gear as on foot. Identify the covered controls and disable only those covered by the equipped pieces. Opening and closing the creator preserves the outfit. |
| Choose **Remove racing gear** in Human or Character | Clear both outside-wear switches immediately, restore everyday controls and show the saved clothes. Keep both in-car choices. The change persists on resume and reload. |
| Apply new gear mid-lap | Update the driver in place. Preserve speed, pose, race number, lap, tire heat, ghost and standings. The change alone never advances the clock, resets a car or invalidates a lap. |
| Two LAN drivers with identical paint choose different helmets | Both screens show the correct drivers, including after an edit or late join. AI matches its car. The Practice ghost remains translucent blue. |
| Reload, import an older save or supply an invalid choice | Valid choices persist with the character. Missing or invalid pieces use Match car and missing switches default off. Blocked storage retains choices for the session. |

## Verification

- [x] Before implementation, test independent selection, automatic matching, appearance precedence, storage and LAN validation.
- [x] After implementation, test menu and garage edits, on-foot wear, a mid-lap change, persistence and two-client synchronization. Check all six designs, cockpit clearance and touch layout.
- [x] Reuse driver geometry and existing preview resources. Check repeated changes and exits for retained mesh growth on mobile WebKit. Update the player guide, character and racing specs, and roadmap.

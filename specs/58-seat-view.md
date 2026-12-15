# The view from the seat

**Status** — Built (2026-12-09).

First person in a vehicle (**V**) should let you see where you're going. An audit on 2026-12-09 found that in several vehicles you couldn't: the gyrocopter's windscreen filled the view, the Humvee's, buses' and fire engine's windows were dark panels, the tank's own gun sat in front of your eyes, and the boats' windscreens were solid bands. Cars could be seen out of, but their dashboards were flat dark slabs with a chevron for a wheel.

This spec covers what you see from a seat: the glass, where the eye sits, and a simple interior that matches the low-poly look. It changes nothing in third person or in how anyone else sees your vehicle.

## Glass

- From the seat (first person, driver or passenger), the glass of the vehicle you're in isn't drawn at all. The frames, pillars and roof around it still are, so the cabin keeps its shape.
- Everyone else, and you in third person, see the glass as before.
- Rain on the windshield ([spec 35](35-graphics.md#rain-on-the-windshield)) still beads and runs where the glass would be, and the wipers still sweep it. It shows wherever you look out through glass: not from a bike, a boat's helm, an open car or cockpit, or the tank's hatch (`looksThroughGlass`).
- How: the vehicle you're in swaps to a copy of the vehicle material that discards glass-marked fragments (`seatMaterial`), and back when you leave the seat. Nothing changes per frame and no other vehicle is touched.
- Glass is the shared glass colour, a car's panes, and any other window painted in a glass gradient (the gyrocopter's windscreen, the boats' screens). It's already marked for snow ([spec 48](48-seasons.md#snow-on-vehicles)), and the same mark hides it from the seat.
- A window's frame is drawn as a rim round the glass, never as a dark panel behind it, so nothing is left blocking the view once the glass is hidden.

## Where the eye sits

- **Tank**: in the commander's hatch on the turret roof, head and shoulders out, the hatch lid open behind. The view turns with the turret, so you look and aim along the gun, which runs out ahead below your eyes.
- **Bikes and motorcycles**: about 0.6 m behind the grips and 0.3–0.4 m above them (lower on the cruiser, under its height), the view tipped 10° down, so the bars and grips show at the bottom of the view when you look straight ahead.
- **Humvee**: the seat raised to 1.66 m, over the hood's bulge. **Apache**: in the front cockpit. **Night car**: low and to the left, between the canopy frames. **Snowplow**: in its day cab (the eye had been 1.6 m ahead of the windshield, over the hood).
- Everywhere else the eye stays where it is unless something solid is in front of it. Then the blocker moves (a lower instrument panel, a thinner frame) rather than the eye.

## Interiors

The painted shell of a car has a dark panel under the windows. In the seat view it used to cut through the steering wheel and cover the footwell. Hide that panel with the glass using the same vertex flag. A five-sided lining closes the footwell and the sides of the cabin for the driver. The exterior mesh, eye position, gauges and wheel mounts stay in place. Check the Maluch, sedan and pickup at downward angles from 35° to 88° and sweep left and right under the dash.

A small shared kit (`src/world/models/interior.ts`), built the first time you look out from a vehicle's seat and drawn only then. Traffic, parked cars and other players' vehicles never carry it. The style follows the RS Tron's cockpit: dark charcoal, accents in the body's paint, and gauges and screens that glow on their own (the glow material, day and night).

It has two layers. A model fits its own cockpit where it knows its shape (`VehicleModel.cockpit`): the shaped cars their dash and wheel, the airplanes and the MD 500 their panel and yoke or stick. These moved out of the bodies everyone draws, so traffic draws fewer triangles. The rest is found by feeling round the cabin from the eye: walls, roof and floor.

- **Closed cars, vans, trucks, buses, the Humvee, the fire engine and the plow**: a two-tone dash (dark top overhanging a lighter face); two round lit gauges in a hooded pod behind the wheel, sized to stay under the eye line; a lit screen standing on the dash; a round three-spoke wheel with a badge in the body's paint, its rim no more than 2 cm over the dash top so the gauges show over it (bigger and flatter in a bus or the fire engine); door cards with a stripe of body paint at the top and an armrest; a headliner under a solid roof; a rear-view mirror; a floor if the body has none; and the seat beside the driver in a car with one. In the night car the dash sits under the long hood, out of sight.
- **Military**: the same in olive drab (the Humvee, the Apache and the F-16).
- **Airplanes**: a glareshield over a lighter panel with five round lit gauges in front of the pilot, and a yoke (Cessna, AC-130) or stick (A-37B, F-16, Cub, Beaver).
- **Helicopters**: the same panel, and a cyclic stick. The Apache, with no panel of its own, gets one under its nose line.
- **F-16**: a head-up display glowing green over the panel.
- **None**: bikes, boats, open seats (the tractor, the snowmobile, the web car, the hang glider, the gyrocopter, the sleigh), the RS Tron (its cockpit is its body) and the tank's hatch.

## Acceptance checks

Unit tests (`tests/unit/seat-view.test.ts`) cast sight lines from each vehicle's eye through its model at rest, ignoring glass and drawing only faces turned toward the eye, as the renderer does:

- **Ahead**: of the lines 40° either side of straight ahead and from 2° below to 10° above level, at least 85% get out clear in every vehicle. The sloop is the exception (its mast, boom and mainsail are on the centreline ahead of the helm) and needs 50%.
- **Nothing at your nose**: no face turned toward the eye lies within the near clip (0.12 m) of it and within 50° of straight ahead, where the clip would cut it as you look round.
- **The tank's hatch**: the eye turns with the turret and the gun is below it.
- **Handlebars**: on every bike, some of each grip is inside the first-person view looking straight ahead.
- **Interiors**: every closed vehicle's interior has something within 1.5 m below the eye line straight ahead (a dash or panel), and nothing of it rises into the ahead check.

- **Which have one**: closed cabins and cockpits do; bikes, boats, open seats and the hatch don't. Only the F-16 glows a HUD.
- **No glass to rain on** from the tank's hatch, a bike, a boat, the web car or the gyrocopter; there is from a car, the Humvee, a bus, an airplane, the Apache and the RS Tron.

An e2e test (`58-seat-view.spec.ts`) gets into a car: from the seat its glass is hidden and its interior shown, and from the chase camera the other way round. In the tank, the eye is on the turret roof over 3 m up, with no interior, and swings round with the turret as you look right.

## Phases

- [x] 1. Sight-line tests for every vehicle.
- [x] 2. Glass hidden from the seat.
- [x] 3. Eyes and blockers moved: the tank's hatch, the bikes, window frames as rims, lower panels.
- [x] 4. The interior kit.
- [x] 5. E2E, ROADMAP.

### Cockpit control movement · 14 December

On entering first person, the cabin's opaque draw contains a fixed panel and one movable control. Only the wheel rim, spokes and hub turn around the column. A plane's yoke turns with roll and travels with pitch. A stick pivots at its base. Helicopters use cyclic input or the assisted command. The glowing instruments stay on the existing separate draw. Returning to chase view suspends control updates. Check right steering, return to center and the camera transition in Chromium. Test pitch and roll on the Cessna in the actor suite. A level view may crop the wheel on small screens. Looking down shows the complete control.

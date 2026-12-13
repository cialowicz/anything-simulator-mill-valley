# Body animation

**Status** — Approved and implemented (all five phases)

People in town should move like people: hands that hold what they carry, poses that flow into each other, and a body that never quite freezes. This spec grows in phases, with a check-in after each (see the [roadmap](../ROADMAP.md)):

1. **Holding things right:** arms reach the weapon's grips, the weapon sits in the hand, and every change of pose blends smoothly. Idle, walking and turning loosen up.
2. **Motion from clips:** walk, run, strafe, idle, jump, swim and sit clips from Quaternius' CC0 Universal Animation Library, baked onto our jointed rig.
3. **Animals:** knees and hocks, feet planted by a gait planner and reached by IK, blended gaits, and each species' own behaviors; leashes held in the owner's hand. See [animals](15-animals.md#models-and-motion).
4. **Models:** hips and chest that twist apart, hands and feet with shape, faces, and more variety among townspeople.
5. **Interactions:** townspeople face you, wave and gesture as they talk, put their hands up or cower, and carjackings open the door and pull the driver out.

## Holding weapons (phase 1)

- The weapon is held in the right hand and moves with it. Each weapon has grip points: a right-hand grip, a left-hand support grip, a stock butt on the shotgun and rifle, and a muzzle.
- Arms are posed with two-bone inverse kinematics. Each arm reaches from its shoulder to its grip, bending only at the elbow, with the elbow pointing the way the stance calls for. A grip out of reach slides back along the gun until the left hand can reach it, so short and tall characters both hold every weapon.
- **Pistol:** held out in both hands in front of the chest, a little right of center and below the eyes. The left hand cups the right.
- **Shotgun and rifle:** the butt sits in the right shoulder, and the torso turns about 25° so the left shoulder leads. The right elbow is out to the side, the left hand is on the pump or the fore-end, and the head turns to face forward and tilts onto the stock.
- **Aiming:** the gun points along your aim. Aiming up or down swings it about the chest (pistol) or the shoulder (long guns). The torso leans a little with the aim and the head follows it.
- **Recoil** kicks the gun back and up, and the hands go with it.
- **Down the sights** (right button, or Aim on a touch screen): the pistol comes up to the eye line under the right eye, and a long gun's stock comes up and in to the cheek, the head dropping onto it. It eases in, never snapping.
- **Reloading** dips the muzzle toward the ground (to about 35–45° down) and brings it back up by the end; meanwhile the left hand leaves its grip for the magazine under the gun (the pistol's grip) and returns. The right hand never lets go.
- **Binoculars** go up to the eyes in both hands. Others see this (in first person you look through them instead).
- **Bat:** held in both hands, the right hand above the left, resting up and back over the right shoulder. A swing winds the torso to the right, sweeps the bat from your right side across the front to your left, and wraps it up over the left shoulder.
- The muzzle flash and tracer start at the gun's real muzzle when you're in third person.

## Blending (phase 1)

- Switching between standing, airborne, swimming, riding, tumbling, getting up, holding a weapon and swinging crossfades the joints over 0.08–0.25 s, so no joint snaps. The hips' height doesn't blend, so landings still squat at once.
- A weapon crossfades in and out with the arms that hold it.

## Moving naturally (phase 1)

- **Idle:** feet a little apart, a slow weight shift from leg to leg with the other knee eased, breathing, arms hanging slightly forward with soft elbows, and the head glancing around every few seconds. Every person is offset in time so crowds don't move together.
- **Walking and running:** the arms swing a beat behind the legs. The torso twists and rolls with the stride, and the head stays steadier than the torso. The landing knee gives a little as it takes the weight.
- **Strafing:** the legs step sideways rather than only twisting the torso.
- **Turning:** the head leads into the turn, and a running body leans into it.

### Starts, stops and turns

On foot with free hands, a step from rest to 6 m/s tips the chest forward by 4–7 degrees. Braking reverses that motion. At 30, 60 and 120 Hz the extra pitch settles below 0.2 degrees in a second. The arms lag and the head compensates to within 2 degrees. Share part of the turn with the shoulders while keeping the same total gaze direction. Leave the pelvis, foot heights and cycle phase alone. Start without a jolt if the first frame is already moving and reset the response across gestures, riding, jumping and other special poses. [Compare the poses](../docs/model-review-2026-12-13/index.html#people).

## Motion from clips (phase 2)

The conversation clip faces the listener after compensating for the recorded speaker’s sideways stance. A small time offset changes the pace between phrases. A shoulder turn, chin dip and forearm emphasis layer over it before the usual gaze tracking. The legs keep the standing pose.

- Walking, running, jumping, swimming and zombie shambling play recorded clips from Quaternius' [Universal Animation Library](https://opengameart.org/content/universal-animation-library) and [Universal Animation Library 2](https://opengameart.org/content/universal-animation-library-2) (Standard editions, CC0), baked onto our jointed people by `scripts/bake-clips.mjs` into `src/gameplay/clips.json`, 30 frames a second.
- **Baking:** each source frame is read as joint positions (waist, neck, shoulders, elbows, wrists, hip joints, knees and ankles) and the pelvis's and head's turns. The hips turn with the pelvis, and the chest runs from the waist to the neck with the shoulders across it, both measured from the source's T-pose. Each arm and leg points from joint to joint, and its elbow or knee bends in the plane of the two bones. A nearly straight limb takes its twist from the source bone, through an axis calibrated on the clips' bent frames.
- **Moving:** pedestrians' pace plays the walk, the hero's walk (4.2 m/s) the jog, and Shift (7.5 m/s) the sprint, blending between neighbors by speed and between the walk and the idle as you start and stop. All cycles stay in step, matched where the left foot reaches forward. Each plays faster or slower with speed, between 0.6 and 1.5 times its own pace, and a shorter person steps quicker. Walking backward plays the cycle in reverse, and strafing blends in the side-step.
- **Feet on the ground:** standing and moving, the hips sit at the height that puts the lower foot on the ground, whatever the pose and the body's proportions.
- **Idle:** the packs' idles all stand in a fighter's staggered stance, turned 19° with one foot 20 cm ahead, which looks wrong on townsfolk waiting at a crossing. Standing keeps the relaxed idle from phase 1, and zombies sway with the zombie idle. The head still glances around and leads turns.
- **Jumping:** the jump's tucked airborne loop, then the landing clip from its touchdown, fading into whatever comes next. A long fall still flails.
- **Swimming:** the front crawl when moving, with the back just under the surface (diving, it swims flat at depth), and treading water when still.
- **Zombies:** shamble with the zombie walk and sway with the zombie idle. Runners and brutes keep their own gaits.
- Also baked for later phases: talking, arms folded, on the phone, nodding yes, shaking no, sitting down, sitting, standing up, a hit, and getting up off the ground.
- Holding a weapon, riding, tumbling and getting up after a tumble keep their own poses from phase 1.

## Animals (phase 3)

- Quaternius' CC0 animal packs only come as binary FBX, with basic clips for a dog and a wolf and no deer, coyote or mountain lion, so animals move procedurally. The [animals spec](15-animals.md#models-and-motion) describes how.
- A townsperson walking a dog holds the leash in the right hand: the arm reaches toward the dog by IK, with the elbow down, and stops swinging.

## Models (phase 4)

- **Hips and chest.** The torso is two parts: the hips, and a chest that turns and bends on them at the waist. Arms and head ride on the chest. Walking turns the shoulders against the hips. The clips are baked with the split: the hips follow the source's pelvis, and the chest follows the shoulders and neck. A shouldered long gun turns the chest more than the hips.
- **Faces.** White eyes with dark pupils, eyebrows in the hair color, ears, a nose and a mouth. Children's eyes are bigger.
- **Hands and feet.** Each hand is a mitten with its fingers together and a thumb, which points forward when the arm hangs. Shoes have a darker sole and a rounded toe cap.
- **Clothes.** Tops: a T-shirt (bare forearms), long sleeves, a tank top (bare arms), a hoodie (long sleeves, a hood and a front pocket), or an open jacket over the shirt. Bottoms: pants, shorts (bare shins) or a skirt (bare legs). Hats: the cap, a beanie or a sun hat, in the hat color. A backpack on the back. All are in the [character creator](16-character.md).
- **Townspeople.** Each rolls a top, bottoms, hat and sometimes a backpack. About one adult in eight is a senior, with gray or white hair, who stoops a little forward. A broad build has a belly.

## Interactions (phase 5)

- **Noticing you.** On foot within 6 m, townspeople who aren't busy turn their heads, and a little their shoulders, to watch you, up to 70° either way. About one in four waves the first time you come close: the right hand goes up and waves for 1.5 s. Once you're 15 m away they may wave again next time. In the shared town they notice the nearest player on foot, so everyone sees the same person watched and waved at.
- **Story characters** turn to face you within 8 m and wave the first time you come. While you talk with one, they gesture with the arms and shoulders of the talking clip, standing in their own relaxed stance. With others about, they turn to the nearest player on foot.
- **At gunpoint.** Aiming a pistol, shotgun or rifle on foot at a townsperson within 20 m (within 1.2 m of your line of aim) holds them up: they stop and raise their hands, while children and seniors cower, crouching with their arms over their heads. After 3 s, or at once when a gun goes off, they run away for 8 s. Officers are never held up.
- **Carjacking.** The driver is dragged out of the car: they land on the road by the driver's door, lie there for a second, scramble up and run. (The cars don't have opening doors.)
- **Getting up.** A knocked-over townsperson rises over 0.8 s instead of popping up.
- **Benches.** A townsperson walking within 12 m of a park bench with a free seat sometimes (one in three, no more than once every 2 minutes) walks over and sits for 15 to 40 s, with the sitting clip, then walks back to the path and carries on. A bench seats two side by side. Anyone held up, scared or hit gets up at once. Townspeople walking dogs, riding bikes or on patrol don't sit.

## Helping a friend up

In co-op, a player can help a friend lying on the ground back up (the rules are in [Helping each other up](31-multiplayer.md#helping-each-other-up)). The move takes 2 s and plays the same on every screen:

- **Bending down** (0–0.6 s). The helper faces the friend, lowers any weapon, squats with the knees bent and leans well forward, reaching both hands down in front of them, about 0.4 m off the ground and 0.65 m ahead.
- **Taking hold** (0.6–0.75 s). The hands stay down at the friend's.
- **Pulling up** (0.75–2 s). The helper straightens, leaning back a little through the middle of the pull, the hands coming up and in toward the chest as the friend rises.
- **The friend** starts rising when the helper's hands reach theirs, over 1.2 s instead of the usual 1, turning from where they lie to face the helper. Their right arm reaches up and ahead to the helper's hands, and lets go over the last third of the rise.

## Acceptance checks

These checks are unit tests in `tests/unit/animation.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Arm IK | A reachable target is reached within 1 mm, with the elbow bent toward its pole and bending only forward. An unreachable target leaves the arm straight and pointing at it. Euler angles round-trip through the same convention PlayCanvas uses. |
| Hands on the gun | For the pistol, shotgun and rifle, aiming from −0.6 to 0.6 rad, standing or walking, at heights from 1.30 m to 1.95 m: the right hand is within 1 cm of its grip, the left hand is within 3 cm of the gun between its two grips, and the gun points along the aim within 3°. |
| Long guns shouldered | The butt is within 8 cm of the right shoulder, and the torso is turned left shoulder forward. |
| Aim and recoil | Aiming up raises the muzzle. Recoil moves the gun back and up. |
| Down the sights | For each gun, the eye is at least 4 cm nearer the line along the gun's top than at the hip, with the hands still on their grips. |
| Reloading | Halfway through, the muzzle is over 10 cm lower than when aiming and the left hand is off its grip, below the right grip; the right hand stays on. At the end, the muzzle is back within 2 cm. |
| Binoculars | Both hands within 25 cm of the head and in front of the face, with the binoculars there too. |
| Point and cheer | Pointing puts the right hand over 45 cm ahead of its shoulder, within 20 cm of its height. Cheering holds both hands above 92% of the body's height, pumping more than 6 cm. |
| Bat | At rest the bat points up and back, with the right hand within 1 cm and the left within 3 cm of their grips. A swing moves the tip from your right, across the front, to your left, while the torso turns the same way. |
| Smooth changes | Picking up a gun while walking, putting it away, jumping and landing never turn a limb joint more than 15° from one frame to the next at 60 fps. |
| Idle | Standing still stays within 25° of neutral, but isn't frozen: the head turns more than 4° over 10 s. Two people standing together don't move in step. |
| Walking | The head turns less than the torso through the stride, and the torso rolls. Strafing swings the legs sideways. |
| Turning | Turning left turns the head left, and turning right turns it right. |
| Retargeting (`tests/unit/clips.test.ts`) | Poses built on our own skeleton, read back as source points, give back the same joint rotations within 0.5°, straight limbs included. |
| Baked clips (`tests/unit/clips.test.ts`) | Every clip is there at 30 frames a second, each frame a hip height and three angles for each joint. Knees bend only backward and elbows only forward. Looping clips end where they start. The walk swings the legs in opposite phase, and the jump's loop tucks the knees. |
| Clip playback | At 1.3, 4.2 and 7.5 m/s a stride lasts about as long as the walk, jog and sprint clips. Standing, walking and running keep the lower sole within 1 cm of the ground. Swimming forward lies flat and rises to the surface (not when diving), and treading water stays upright. A zombie walks hunched. |
| Hips and chest (`tests/unit/models.test.ts`, `tests/unit/animation.test.ts`) | Every person has a chest on the hips, with the arms and head on the chest. Walking turns the chest against the hips. Re-baked clips round-trip the chest's turn on the hips within 0.5°. |
| Faces, hands and shoes (`tests/unit/models.test.ts`) | Every head has white eyes, dark pupils in front of them, and ears beside it. Every hand has a thumb ahead of the palm. Every shoe's toe reaches ahead of the shin and has a darker sole. |
| Clothes (`tests/unit/models.test.ts`) | A T-shirt shows skin on the forearm and long sleeves don't. A tank top shows skin on the upper arm. Shorts show skin on the shin and pants don't. A skirt shows skin on the thigh. A backpack reaches behind the chest. |
| Townspeople (`tests/unit/models.test.ts`) | Out of 200 adults, every top, bottoms and hat style appears, some have backpacks, and between 5% and 20% are seniors, all with gray or white hair. A senior stoops forward more than a younger adult standing still. |
| Gestures (`tests/unit/animation.test.ts`) | Looking at a point to the right turns the head right, within 70°, and to the left turns it left. A wave raises the right hand above the head and moves it side to side. Hands up raises both palms above the head; cowering lowers the head below 75% of its standing height with the hands beside it. Talking moves the arms over time while the legs stand as when idle. Sitting holds the thighs within 20° of level. |
| Held up (`tests/unit/traffic.test.ts`) | A townsperson 10 m down the line of aim stops, and one 3 m to the side, one 30 m away and an officer don't. After 3 s the held-up person runs away, and a gunshot sends them running at once. |
| Carjacked (`tests/unit/traffic.test.ts`) | The driver starts on the ground within 2.5 m of the car, then gets up and runs away. |
| Benches (`tests/unit/traffic.test.ts`) | With a bench beside a busy sidewalk, within 5 minutes someone sits on it, still and within 0.6 m of a seat, facing the bench's way; never more than two at once; later they walk back to their path. Alarmed, a sitter runs at once. |
| Helping up (`tests/unit/help-up.test.ts`) | At the grasp both of the helper's hands are below 0.6 m and more than 0.4 m ahead, the torso tipped forward more than 25° and the knees bent more than 60°, with the lower sole within 8 cm of the ground. Through the pull the right hand rises over 0.2 m, and at the end the torso is within 10° of upright. A weapon in hand isn't drawn while helping. A friend being helped reaches their right arm within 25° of the way to the helper's hands; a plain rise doesn't. |
| In the browser (e2e, `tests/e2e/33-animation.spec.ts`) | Take out the shotgun: both of the hero's hands are on it, and its muzzle is in front of the hero and points where you aim. Fire: the muzzle flash starts at that muzzle. Walk with W: the knees swing past each other. Swim forward in the bay: the torso lies flat. Aim the pistol at a townsperson: they stop with both hands above their head. |

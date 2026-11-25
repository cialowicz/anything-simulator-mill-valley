# Body animation

**Status** — Phase 1 approved and implemented

People in town should move like people: hands that hold what they carry, poses that flow into each other, and a body that never quite freezes. This spec grows in phases, with a check-in after each (see the [roadmap](../ROADMAP.md)):

1. **Holding things right:** arms reach the weapon's grips, the weapon sits in the hand, and every change of pose blends smoothly. Idle, walking and turning loosen up.
2. **Motion from clips:** walk, run, strafe, idle, jump, swim and sit clips from Quaternius' CC0 Universal Animation Library, baked onto our jointed rig.
3. **Models:** hips and chest that twist apart, hands and feet with shape, faces, and more variety among townspeople.
4. **Interactions:** townspeople face you, wave and gesture as they talk, put their hands up or cower, and carjackings open the door and pull the driver out.

## Holding weapons (phase 1)

- The weapon is held in the right hand and moves with it. Each weapon has grip points: a right-hand grip, a left-hand support grip, a stock butt on the shotgun and rifle, and a muzzle.
- Arms are posed with two-bone inverse kinematics. Each arm reaches from its shoulder to its grip, bending only at the elbow, with the elbow pointing the way the stance calls for. A grip out of reach slides back along the gun until the left hand can reach it, so short and tall characters both hold every weapon.
- **Pistol:** held out in both hands in front of the chest, a little right of center and below the eyes. The left hand cups the right.
- **Shotgun and rifle:** the butt sits in the right shoulder, and the torso turns about 25° so the left shoulder leads. The right elbow is out to the side, the left hand is on the pump or the fore-end, and the head turns to face forward and tilts onto the stock.
- **Aiming:** the gun points along your aim. Aiming up or down swings it about the chest (pistol) or the shoulder (long guns). The torso leans a little with the aim and the head follows it.
- **Recoil** kicks the gun back and up, and the hands go with it.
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

## Acceptance checks

These checks are unit tests in `tests/unit/animation.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Arm IK | A reachable target is reached within 1 mm, with the elbow bent toward its pole and bending only forward. An unreachable target leaves the arm straight and pointing at it. Euler angles round-trip through the same convention PlayCanvas uses. |
| Hands on the gun | For the pistol, shotgun and rifle, aiming from −0.6 to 0.6 rad, standing or walking, at heights from 1.30 m to 1.95 m: the right hand is within 1 cm of its grip, the left hand is within 3 cm of the gun between its two grips, and the gun points along the aim within 3°. |
| Long guns shouldered | The butt is within 8 cm of the right shoulder, and the torso is turned left shoulder forward. |
| Aim and recoil | Aiming up raises the muzzle. Recoil moves the gun back and up. |
| Bat | At rest the bat points up and back, with the right hand within 1 cm and the left within 3 cm of their grips. A swing moves the tip from your right, across the front, to your left, while the torso turns the same way. |
| Smooth changes | Picking up a gun while walking, putting it away, jumping and landing never turn a limb joint more than 15° from one frame to the next at 60 fps. |
| Idle | Standing still stays within 25° of neutral, but isn't frozen: the head turns more than 4° over 10 s. Two people standing together don't move in step. |
| Walking | The head turns less than the torso through the stride, and the torso rolls. Strafing swings the legs sideways. |
| Turning | Turning left turns the head left, and turning right turns it right. |
| In the browser (e2e, `tests/e2e/33-animation.spec.ts`) | Take out the shotgun: both of the hero's hands are on it, and its muzzle is in front of the hero and points where you aim. Fire: the muzzle flash starts at that muzzle. |

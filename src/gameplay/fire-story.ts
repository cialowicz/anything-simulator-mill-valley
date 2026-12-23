// Fire Season, the story (specs/63-fire-season.md#the-story): its eight missions in order, what's
// said between them. Homecoming is in homecoming.ts.
import type { FireJob } from './activities';

/** How far you've got: the next mission, 8 once it's finished; and what's carried along. */
export interface FireStoryProgress {
  step: number;
  /** You have the crew helmet, kept through playing it again. */
  helmet?: boolean;
  /** You've painted one of the crew at some point. */
  painted?: boolean;
}

export interface FireStoryMission {
  job: FireJob;
  name: string;
  /** Who brings it up, if you talk to them. */
  giver: 'hollis' | 'vega' | null;
  /** How long it's been, on the cut's title. */
  when: string;
  /** What they say of it. */
  pitch: string;
  /** Said once it's won. */
  after: string;
  /** It ends with you on foot among the crew: it goes straight on, and this is why you're waiting. */
  wait?: string;
}

export const fireStoryMissions: readonly FireStoryMission[] = [
  {
    job: 'firstSmoke',
    name: 'First Smoke',
    giver: 'hollis',
    when: '',
    pitch: "I need a pair of eyes up at Gardner Lookout. It's dry, it's blowing, and I don't like it. Find me the smoke before it's a fire.",
    after: "📻 Hollis: Forecast's in. Wind, heat, and dry lightning on the way. Get some sleep, rookie. Air Boss Vega wants you in Tanker 122.",
  },
  {
    job: 'redFlag',
    name: 'Red Flag Day',
    giver: 'vega',
    when: 'Two days later',
    pitch: "So you're the rookie Hollis told me about. Tanker 122 is yours. There's lightning all over the mountain, and nobody else to send. Show me what you've got.",
    after: "📻 Vega: There's one more, behind the ridge, where nobody could see it. It's been burning all afternoon. Too big for one tanker. That one's going to be ours.",
  },
  {
    job: 'smokejumpers',
    name: 'Smokejumpers',
    giver: 'vega',
    when: 'The next morning',
    pitch: "There's no road to it. Teo Tran's hotshots are going in by parachute, and they want to see who's flying for them. You're jumping too.",
    after: '📻 Vega: Your ride’s here, 122. Teo’s crew will be right up against that fire by this afternoon, and they want you over them.',
    wait: 'Your ride back to Tanker 122 is coming',
  },
  {
    job: 'dangerClose',
    name: 'Danger Close',
    giver: 'vega',
    when: 'That afternoon',
    pitch: "Teo's crew is cutting line right beside it, and they want retardant closer than I like. They asked for you by name. Well, by number.",
    after: '📻 Teo: That’s line I’d sleep behind. The wind’s meant to turn tomorrow. I don’t like it.',
  },
  {
    job: 'burnover',
    name: 'Burnover',
    giver: 'vega',
    when: 'The next day',
    pitch: "The wind's turned. Teo's crew is out on a hill with fire on every side of it. Get up there. Now.",
    after: '📻 Teo: Everybody’s out. Everybody. But we lost the ridge, and there’s only one left between it and town.',
  },
  {
    job: 'backburn',
    name: 'Backburn',
    giver: 'hollis',
    when: 'Two days later',
    pitch: "Too much smoke to fly. So it's you, me and a drip torch, on the last ridge above town. We burn it first, or the fire does.",
    after: '📻 Hollis: The line held! One more night. Teo’s been shouting for four days, though, and there’s no voice left. Somebody else has to run the radio.',
    wait: 'One more night on the ridge',
  },
  {
    job: 'radio',
    name: 'You Have the Radio',
    giver: 'vega',
    when: 'That night',
    pitch: "This is the last of it. The smoke's lifted, so I'm flying 122 myself, and you're down there with the crew. You know what it looks like from up here. Tell me where.",
    after: '📻 Vega: It’s out. All of it. Every house still standing, and every one of you walking. Go home, rookie. I hear somebody wants to see you in Lytton Square.',
    wait: 'Look at all those lights',
  },
  { job: 'homecoming', name: 'Homecoming', giver: null, when: 'A week later', pitch: '', after: '' },
];

export const fireStoryRules = {
  /** What's said once a mission's won comes this long after its own last word, then what's next, s. */
  pause: 1,
  after: 8,
  next: 7,
  /** What's next stays on the HUD, with Y to go on to it, this long after a win, s. */
  offer: 120,
  /** The forecast's weather comes back over this long, s. */
  ease: 20,
  /** How orange the smoke turns the daylight, 0–1, by mission. */
  smoke: { burnover: 0.5, backburn: 0.65, radio: 0.5 } as Partial<Record<FireJob, number>>,
  /** Homecoming: near enough to Teo; gone, m; the weather breaks over this long, s; and how long before sunset, h. */
  hello: 4,
  left: 150,
  breaks: 25,
  before: 1.2,
  /** They cheer this long once you have the helmet, s. */
  cheer: 9,
};

/** A saved story put right; undefined for none. */
export function loadFireStory(raw: unknown): FireStoryProgress | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const { step, helmet, painted } = raw as Record<string, unknown>;
  if (!Number.isInteger(step) || (step as number) < 0 || (step as number) > fireStoryMissions.length) return undefined;
  return { step: step as number, ...(helmet === true ? { helmet } : {}), ...(painted === true ? { painted } : {}) };
}

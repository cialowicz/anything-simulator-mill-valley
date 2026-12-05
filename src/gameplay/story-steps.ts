// The story's steps, in order: the first act, "The Night Things" (specs/22-story.md), to its end
// at 'done', then the second, "The Tide Things" (specs/49-the-tide-things.md). Kept apart from
// story.ts so the story's world can read them without importing the story.

export const stepIds = ['meet', 'scout', 'report', 'samples', 'gear', 'defend', 'source', 'nest', 'home', 'done', 'sea', 'glow', 'pools', 'boat', 'bay', 'dive', 'mother', 'homecoming', 'over'] as const;
export type StepId = (typeof stepIds)[number];

/** The second act's steps built so far, from its first. */
export const actTwoSteps = stepIds.slice(stepIds.indexOf('sea'));
/** How many missions the second act has, all told (specs/49-the-tide-things.md#the-missions). */
export const actTwoMissions = 8;
/** How many missions the first act has. */
export const actOneMissions = stepIds.indexOf('done');

/** The first act is over: its ending heard, and maybe the second act under way. */
export const actOneOver = (step: StepId) => stepIds.indexOf(step) >= stepIds.indexOf('done');
/** Playing the second act. */
export const inActTwo = (step: StepId) => stepIds.indexOf(step) > stepIds.indexOf('done');
/**
 * On the story's business for the mayor: a mission under way, from after the first talk with
 * her to the end of each act (specs/32-wanted.md#official-mayoral-business).
 */
export const onMayoralBusiness = (step: StepId) => step !== 'meet' && step !== 'done' && step !== 'over';

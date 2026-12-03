// The story's radio calls (specs/10-sound.md#the-radio): who's calling, read from the message,
// and the pitch the recorded chatter plays at for them, so each sounds their own.

/** Each speaker's voice: the recorded chatter's playback rate (deeper below 1). */
export const radioVoices: Record<string, number> = {
  'Coach Sam': 0.88,
  'Ranger Kai': 0.93,
  'Pilot Frank': 0.97,
  Dee: 1.05,
  'Mayor Rosa': 1.08,
  'Dr. Patel': 1.12,
};

/** Who's speaking in a radio message (`📻 Coach Sam: …`), or null if it isn't one. */
export function radioSpeaker(text: string): string | null {
  const m = /^📻 ([^:]+):/.exec(text);
  return m ? m[1] : null;
}

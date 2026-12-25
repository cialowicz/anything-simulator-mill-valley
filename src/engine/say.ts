// What the HUD and people say about keys, in the words of what you're playing with: the keys as
// written, a touch screen's buttons (specs/30-touch-controls.md) or a gamepad's (specs/87-gamepad.md).
import { padPrompt, padSpeech } from '../controls/pad-layout';
import { touchPrompt, touchSpeech } from '../controls/touch-layout';

/** The gamepad that has the game, by the name the browser gives it, or undefined. */
export const padId = () => document.body.dataset.pad;

/** A prompt or objective; `touch`, playing by touch; `yoke`, flying by it. */
export function sayPrompt(text: string, touch: boolean, yoke = false) {
  const pad = padId();
  return pad !== undefined ? padPrompt(text, yoke, pad) : touch ? touchPrompt(text, yoke) : text;
}

/** A line someone says; `yoke`, airplanes fly Pro or Arcade. */
export function saySpeech(text: string, touch: boolean, yoke = false) {
  const pad = padId();
  return pad !== undefined ? padSpeech(text, yoke, pad) : touch ? touchSpeech(text, yoke) : text;
}

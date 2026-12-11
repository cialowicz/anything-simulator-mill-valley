// The silence encoded in front of each one-shot and song (scripts/encode-sounds.mjs), kept
// apart so tests can read it without running the encoder.

/**
 * How much silence goes in front of a one-shot or song, in samples. Encoded from the codec's
 * first frame, with no bits saved up, an attack came out rough: over its first 26 ms the codec's
 * error was a median 11.5 dB worse than over the rest of the sound. Where the attack lands in the
 * codec's 576-sample blocks matters as much as the silence: behind 1152 samples (a whole frame) it
 * was still 6.3 dB worse, behind 1008 (or 432) 0.2 dB, as clean as the rest. The game cuts it back
 * out like a loop's lead-in.
 */
export const shotPad = 1008;
/**
 * The few one-shots whose main hit comes 20 ms or more after a quiet start, where 1008 samples
 * put that hit badly in the codec's blocks (pre-echo smeared into the quiet start: the icy step
 * 0.3 dB, the pump 2.7, the second cannon 4.4, the second bell 8.7). Their own lead-ins, found
 * by trying every 144 samples from 0 to 1152, bring each back over 10 dB.
 */
export const shotPads: Readonly<Record<string, number>> = { 'bell-2': 864, 'cannon-2': 720, 'pump-1': 864, 'step-ice-1': 720 };

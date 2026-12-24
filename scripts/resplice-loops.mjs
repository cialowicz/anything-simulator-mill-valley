// Cuts a loop's master again so it wraps evenly (scripts/loops.mjs), from the master itself: the
// full recordings aren't kept. The first 0.3 s of a master cut the old way is its crossfade, so
// the loop is made from the rest, which is the recording as it was, and comes out a little shorter.
//
//   node scripts/resplice-loops.mjs loop-turboprop …
//
// A name may give the length of one turn of its cycle, s, for a sound that must keep whole
// turns (the V8's lope): loop-v8-idle=0.16667. Encode them afterward: node scripts/encode-sounds.mjs <names…>
import { readFileSync, writeFileSync } from 'node:fs';
import { readWav, writeWav } from './wav.mjs';
import { bestLength, levelPeak, splice, wrap } from './loops.mjs';

const masters = new URL('../sound-masters/', import.meta.url);
/** The fades and starting points tried, s, and the most the length gives up to line up. */
const fades = [0.03, 0.06, 0.12, 0.2],
  starts = [0, 0.02, 0.05, 0.1, 0.2],
  slack = 0.25;
/** A loop no shorter than this, s (tests/unit/samples.test.ts). */
const shortest = 1.55;

for (const arg of process.argv.slice(2)) {
  const [name, turn] = arg.split('=');
  const file = new URL(`${name}.wav`, masters);
  const { samples, rate } = readWav(readFileSync(file));
  const was = wrap(samples, rate);
  const x = samples.slice(Math.round(0.3 * rate));
  let best = null;
  for (const seconds of fades)
    for (const start of starts) {
      const fade = Math.round(seconds * rate),
        from = Math.round(start * rate);
      let longest = x.length - from - fade,
        give = Math.round(slack * rate);
      if (turn) {
        // Whole turns, give or take 1.5% of one.
        const one = Number(turn) * rate,
          off = Math.round(one * 0.015);
        longest = Math.min(longest, Math.round(Math.floor((longest - off) / one) * one) + off);
        give = 2 * off;
      }
      if (longest - give < shortest * rate) continue;
      const { length, like } = bestLength(x, from, longest, give, fade);
      const out = splice(x, from, length, fade);
      const { dip, swell } = wrap(out, rate);
      const off = Math.max(dip, swell);
      if (!best || off < best.off - 0.05 || (off <= best.off + 0.05 && like > best.like)) best = { out, off, dip, swell, like };
    }
  if (!best) throw new Error(`${name} is too short to cut again`);
  writeFileSync(file, writeWav(levelPeak(best.out), rate));
  console.log(`${name}: dip ${was.dip.toFixed(1)} → ${best.dip.toFixed(1)} dB, swell ${was.swell.toFixed(1)} → ${best.swell.toFixed(1)} dB, ${(samples.length / rate).toFixed(2)} → ${(best.out.length / rate).toFixed(2)} s, alike ${best.like.toFixed(2)}`);
}

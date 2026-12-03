// Ends every one-shot and song master in sound-masters/ where it falls silent (audibleLength in
// wav.mjs), in place, as build-sounds.mjs now does when it cuts them: for masters whose source
// recordings aren't on hand. Cuts the 16-bit data as it is, so what's kept is unchanged. Loops
// keep their length. Then re-encodes the ones it shortened (encode-sounds.mjs).
//
//   node scripts/trim-masters.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { audibleLength } from './wav.mjs';

const masters = new URL('../sound-masters/', import.meta.url);
const trimmed = [];
for (const file of readdirSync(masters).filter((f) => f.endsWith('.wav') && !f.startsWith('loop-'))) {
  const url = new URL(file, masters);
  const wav = readFileSync(url);
  // The masters are written by wav.mjs: a 44-byte header, then mono 16-bit samples.
  const rate = wav.readUInt32LE(24);
  const count = wav.readUInt32LE(40) / 2;
  const samples = new Float32Array(count);
  for (let i = 0; i < count; i++) samples[i] = wav.readInt16LE(44 + i * 2) / 32768;
  const keep = audibleLength(samples, rate);
  if (keep >= count) continue;
  const out = Buffer.from(wav.subarray(0, 44 + keep * 2));
  out.writeUInt32LE(36 + keep * 2, 4);
  out.writeUInt32LE(keep * 2, 40);
  // The last 5 ms ramped to nothing, as trimTail does.
  const ramp = Math.round(0.005 * rate);
  for (let i = 0; i < ramp; i++) out.writeInt16LE(Math.round((out.readInt16LE(44 + (keep - 1 - i) * 2) * i) / ramp), 44 + (keep - 1 - i) * 2);
  writeFileSync(url, out);
  trimmed.push({ name: file.slice(0, -4), cut: (count - keep) / rate });
}
for (const t of trimmed) console.log(`${t.name}  -${(t.cut * 1000).toFixed(0)} ms`);
console.log(`${trimmed.length} masters shortened by ${trimmed.reduce((s, t) => s + t.cut, 0).toFixed(2)} s`);
if (trimmed.length) execFileSync(process.execPath, [new URL('./encode-sounds.mjs', import.meta.url).pathname, ...trimmed.map((t) => t.name)], { stdio: 'inherit' });

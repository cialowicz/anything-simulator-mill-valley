// Minimal WAV reading and writing for the sound build: PCM 16/24/32-bit or float 32-bit in,
// mono 16-bit PCM out.

/** Reads a WAV file's samples, mixed down to mono, as a Float32Array in -1…1. */
export function readWav(buffer) {
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') throw new Error('not a WAV file');
  let format = null,
    data = null;
  for (let at = 12; at + 8 <= buffer.length; ) {
    const id = buffer.toString('ascii', at, at + 4);
    const size = buffer.readUInt32LE(at + 4);
    const body = at + 8;
    if (id === 'fmt ') {
      let tag = buffer.readUInt16LE(body);
      // WAVE_FORMAT_EXTENSIBLE keeps the real format in its sub-format GUID.
      if (tag === 0xfffe) tag = buffer.readUInt16LE(body + 24);
      format = { tag, channels: buffer.readUInt16LE(body + 2), rate: buffer.readUInt32LE(body + 4), bits: buffer.readUInt16LE(body + 14) };
    } else if (id === 'data') data = buffer.subarray(body, Math.min(buffer.length, body + size));
    at = body + size + (size % 2);
  }
  if (!format || !data) throw new Error('WAV file has no fmt or data chunk');
  const { tag, channels, rate, bits } = format;
  const bytes = bits / 8;
  const frames = Math.floor(data.length / (bytes * channels));
  const read =
    tag === 3 && bits === 32
      ? (o) => data.readFloatLE(o)
      : tag === 1 && bits === 16
        ? (o) => data.readInt16LE(o) / 32768
        : tag === 1 && bits === 24
          ? (o) => data.readIntLE(o, 3) / 8388608
          : tag === 1 && bits === 32
            ? (o) => data.readInt32LE(o) / 2147483648
            : null;
  if (!read) throw new Error(`unsupported WAV format ${tag}/${bits}-bit`);
  const samples = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    for (let c = 0; c < channels; c++) sum += read((i * channels + c) * bytes);
    samples[i] = sum / channels;
  }
  return { samples, rate };
}

/** Encodes mono samples in -1…1 as a 16-bit PCM WAV file. */
export function writeWav(samples, rate) {
  const out = Buffer.alloc(44 + samples.length * 2);
  out.write('RIFF', 0);
  out.writeUInt32LE(36 + samples.length * 2, 4);
  out.write('WAVEfmt ', 8);
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(1, 22);
  out.writeUInt32LE(rate, 24);
  out.writeUInt32LE(rate * 2, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write('data', 36);
  out.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), 44 + i * 2);
  return out;
}

/**
 * How many of `samples` (at `rate`) to keep: up to 10 ms past the last 10 ms that rises above
 * -60 dB of the loudest 10 ms. Past that a fade is inaudible, and every second kept costs
 * memory once decoded (specs/10-sound.md#recorded-sounds).
 */
export function audibleLength(samples, rate) {
  const window = Math.round(0.01 * rate);
  const levels = [];
  for (let i = 0; i + window <= samples.length; i += window) {
    let sum = 0;
    for (let j = i; j < i + window; j++) sum += samples[j] * samples[j];
    levels.push(Math.sqrt(sum / window));
  }
  const floor = Math.max(...levels) * 10 ** (-60 / 20);
  let last = levels.length - 1;
  while (last > 0 && !(levels[last] > floor)) last--;
  return Math.min(samples.length, (last + 2) * window);
}

/** `samples` ended where they fall silent (`audibleLength`), the last 5 ms ramped to nothing so it ends without a click. */
export function trimTail(samples, rate) {
  const keep = audibleLength(samples, rate);
  if (keep >= samples.length) return samples;
  const out = samples.slice(0, keep);
  const ramp = Math.round(0.005 * rate);
  for (let i = 0; i < ramp; i++) out[keep - 1 - i] *= i / ramp;
  return out;
}

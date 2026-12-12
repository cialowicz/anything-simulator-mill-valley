// The map build's cached stages (specs/03-mill-valley-map.md#rebuilding-quickly): what the
// build works out from the raw sources alone, kept in .cache/map/stages/ so a rebuild after a
// change to the shaping, the roads or the scenery skips it. Each stage is a JSON file (its key,
// anything small, and the list of its arrays) beside one binary file per array. A stage whose
// key doesn't match what the build asks for is ignored and written again.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';

const kinds = { f32: Float32Array, f64: Float64Array, u8: Uint8Array };

/** A short digest of everything a stage depends on: strings, numbers, arrays and objects. */
export function stageKey(...parts) {
  const hash = createHash('sha256');
  for (const part of parts) hash.update(typeof part === 'string' ? `s${part.length}:${part}` : `j${JSON.stringify(part)}`);
  return hash.digest('hex').slice(0, 32);
}

/** A building footprint's key: a digest of its corners exactly, so any change to it misses. */
export function ringKey(ring) {
  const coords = new Float64Array(ring.length * 2);
  ring.forEach((p, i) => ((coords[i * 2] = p.x), (coords[i * 2 + 1] = p.z)));
  return createHash('sha256').update(new Uint8Array(coords.buffer)).digest('hex').slice(0, 24);
}

/**
 * The stage `name` from `dir` (a file URL ending in /), if it was written with `key`:
 * `{ meta, arrays }`, each array as the typed array it was saved as. Otherwise null.
 */
export async function readStage(dir, name, key) {
  let head;
  try {
    head = JSON.parse(await readFile(new URL(`${name}.json`, dir), 'utf8'));
  } catch {
    return null;
  }
  if (head.key !== key) return null;
  const arrays = {};
  try {
    for (const [part, { kind, length }] of Object.entries(head.arrays)) {
      const bytes = await readFile(new URL(`${name}.${part}.bin`, dir));
      const Type = kinds[kind];
      if (bytes.byteLength !== length * Type.BYTES_PER_ELEMENT) return null;
      // A view if the bytes are aligned for it (a big file's are), else a copy.
      arrays[part] =
        bytes.byteOffset % Type.BYTES_PER_ELEMENT === 0
          ? new Type(bytes.buffer, bytes.byteOffset, length)
          : new Type(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    }
  } catch {
    return null;
  }
  return { meta: head.meta, arrays };
}

/** Writes the stage `name` to `dir` under `key`: `meta` as JSON, each typed array as its own file. */
export async function writeStage(dir, name, key, meta, arrays) {
  await mkdir(dir, { recursive: true });
  // The old stage stops counting before any of its arrays is replaced.
  await rm(new URL(`${name}.json`, dir), { force: true });
  const head = { key, meta, arrays: {} };
  for (const [part, array] of Object.entries(arrays)) {
    const kind = Object.keys(kinds).find((k) => array instanceof kinds[k]);
    if (!kind) throw new Error(`Stage ${name}: ${part} isn't a Float32Array, Float64Array or Uint8Array`);
    head.arrays[part] = { kind, length: array.length };
    // Written aside and moved into place, so an interrupted build leaves no half a stage.
    const file = new URL(`${name}.${part}.bin`, dir);
    await writeFile(new URL(`${name}.${part}.bin.part`, dir), new Uint8Array(array.buffer, array.byteOffset, array.byteLength));
    await rename(new URL(`${name}.${part}.bin.part`, dir), file);
  }
  // The JSON last: a stage counts only once all its arrays are in place.
  await writeFile(new URL(`${name}.json.part`, dir), JSON.stringify(head));
  await rename(new URL(`${name}.json.part`, dir), new URL(`${name}.json`, dir));
}

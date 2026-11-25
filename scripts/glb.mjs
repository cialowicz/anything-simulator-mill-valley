// A small reader for binary glTF (.glb) files: the JSON chunk, the binary chunk, and typed
// views of accessors. Enough to read node hierarchies and animation samplers.

const componentArrays = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const componentCounts = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
// Normalized integer components scale back to -1..1 or 0..1.
const normalizers = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };

/** Parses a .glb file's bytes into its JSON and binary chunks. */
export function readGlb(bytes) {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (data.getUint32(0, true) !== 0x46546c67) throw new Error('Not a binary glTF file');
  let offset = 12,
    json = null,
    bin = null;
  while (offset < bytes.byteLength) {
    const length = data.getUint32(offset, true);
    const type = data.getUint32(offset + 4, true);
    const chunk = bytes.subarray(offset + 8, offset + 8 + length);
    if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(chunk));
    else if (type === 0x004e4942) bin = chunk;
    offset += 8 + length;
  }
  if (!json) throw new Error('No JSON chunk');
  return { json, bin };
}

/** An accessor's values as a flat Float32Array and its component count. */
export function accessor(gltf, index) {
  const { json, bin } = gltf;
  const a = json.accessors[index];
  const n = componentCounts[a.type];
  const out = new Float32Array(a.count * n);
  if (a.bufferView === undefined) return { values: out, size: n };
  const view = json.bufferViews[a.bufferView];
  const Array_ = componentArrays[a.componentType];
  const element = Array_.BYTES_PER_ELEMENT;
  const stride = view.byteStride || n * element;
  const base = bin.byteOffset + (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const data = new DataView(bin.buffer);
  const getters = {
    5120: (o) => data.getInt8(o),
    5121: (o) => data.getUint8(o),
    5122: (o) => data.getInt16(o, true),
    5123: (o) => data.getUint16(o, true),
    5125: (o) => data.getUint32(o, true),
    5126: (o) => data.getFloat32(o, true),
  };
  const get = getters[a.componentType];
  const scale = a.normalized ? normalizers[a.componentType] : 0;
  for (let i = 0; i < a.count; i++)
    for (let k = 0; k < n; k++) {
      const v = get(base + i * stride + k * element);
      out[i * n + k] = scale ? Math.max(-1, v / scale) : v;
    }
  return { values: out, size: n };
}

/**
 * Every animation as named channels: for each node index, its translation, rotation and scale
 * keyframes ({ times, values, size, interpolation }).
 */
export function animations(gltf) {
  return (gltf.json.animations ?? []).map((anim) => {
    const channels = new Map();
    let duration = 0;
    for (const ch of anim.channels) {
      const sampler = anim.samplers[ch.sampler];
      const times = accessor(gltf, sampler.input).values;
      const { values, size } = accessor(gltf, sampler.output);
      duration = Math.max(duration, times[times.length - 1] ?? 0);
      const node = ch.target.node;
      if (!channels.has(node)) channels.set(node, {});
      channels.get(node)[ch.target.path] = { times, values, size, interpolation: sampler.interpolation ?? 'LINEAR' };
    }
    return { name: anim.name, duration, channels };
  });
}

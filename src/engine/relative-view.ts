// Camera-relative transforms. The map spans about 18 km, so world positions run to thousands of
// meters. Multiplying them by the usual view-projection matrix in the GPU's 32-bit floats loses
// about one part in ten million of their size: millimeters to centimeters of depth, enough to make
// a road, its paint and its junction patch, or a wall and its windows, flicker against each other
// even close up. Projecting each point's offset from the camera instead keeps every number
// small, so depth stays precise wherever you are on the map.

/**
 * The view-projection for points given relative to the camera's position: `proj` times the
 * inverse of the camera's rotation, with no translation. Both are column-major 4×4 matrices,
 * `cameraWorld` being the camera's world transform (rotation and position, no scale).
 */
export function relativeViewProjection(proj: ArrayLike<number>, cameraWorld: ArrayLike<number>, out: number[] = Array(16)) {
  // The view's rotation is the transpose of the camera's.
  const view = [
    cameraWorld[0], cameraWorld[4], cameraWorld[8], 0,
    cameraWorld[1], cameraWorld[5], cameraWorld[9], 0,
    cameraWorld[2], cameraWorld[6], cameraWorld[10], 0,
    0, 0, 0, 1,
  ];
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += proj[k * 4 + r] * view[c * 4 + k];
      out[c * 4 + r] = sum;
    }
  return out;
}

/** Maximum horizontal excursion in metres. Close draw bounds include this much slack. */
export const crownReach = 0.42;

/** One vector per frame for the whole forest. Two different wave speeds keep gusts irregular. */
export function treeWind(out: Float32Array, time: number, wind: number, direction: number) {
  const reach = Math.min(1, Math.max(0, wind / 16)) * crownReach;
  out[0] = Math.cos(direction) * reach;
  out[1] = Math.sin(direction) * reach;
  out[2] = (time * 1.9) % (2 * Math.PI);
  out[3] = (time * 3.7) % (2 * Math.PI);
}

// Bend by world height above the root. Apply before the shared main/depth projection.
// Fallen trunks stay still and motion fades out before the close mesh disappears.
export const swayVS = `
#if defined(FORWARD_PASS) || defined(PREPASS_PASS)
  vec3 rootW = dModelMatrix[3].xyz;
  float reach = 1.0 - smoothstep(0.55, 0.95, distance(rootW, uRelOrigin) / max(uCloseTrees, 1.0));
  float bend = smoothstep(1.7, 18.0, dPositionW.y - rootW.y);
  float phase = dot(rootW.xz, vec2(0.13, 0.081));
  float lag = phase - 0.85 * bend;
  float gust = 0.42 + 0.40 * sin(lag - uTreeWind.z) + 0.18 * sin(lag * 2.8 - uTreeWind.w);
  dPositionW.xz += uTreeWind.xy * (bend * reach * gust * step(0.1, dModelMatrix[1].y));
#endif
`;

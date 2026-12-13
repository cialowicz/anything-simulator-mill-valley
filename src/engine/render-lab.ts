// Only the render-lab build reads these options. Never change a player's saved quality.
import { DEVICETYPE_WEBGL2, DEVICETYPE_WEBGPU } from 'playcanvas';

export function labOptions(search: string) {
  const params = new URLSearchParams(search);
  const gpu = params.get('backend') === 'webgpu';
  return gpu
    ? { deviceTypes: [DEVICETYPE_WEBGPU, DEVICETYPE_WEBGL2], glslangUrl: './glslang.js', twgslUrl: './twgsl.js' }
    : { deviceTypes: [DEVICETYPE_WEBGL2] };
}

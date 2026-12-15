// The spinning assembly replaces its own sharp mesh. No ghost entities,
// screen-space blur pass, dynamic vertex buffers or per-aircraft materials.
import { BLEND_NORMAL, type Mesh, type MeshInstance, type StandardMaterial } from 'playcanvas';
import { sweepAmount, sweepAngle, type Sweep } from '../world/models/blade-sweep';
import { seatMaterial, snowSpaceVS, vehicleMaterial } from './meshes';

let moving: StandardMaterial | undefined;

function sweepMaterial() {
  if (moving) return moving;
  const m = vehicleMaterial().clone() as StandardMaterial;
  m.blendType = BLEND_NORMAL;
  m.depthWrite = false;
  m.opacityVertexColor = true;
  m.opacityVertexColorChannel = 'a';
  const chunks = m.getShaderChunks('glsl');
  chunks.set('litUserDeclarationVS', snowSpaceVS + '\nuniform vec4 uBladeSweep;\n');
  // In this mesh alpha describes the sweep, never a depth layer. Contract
  // each arc toward its blade at low speed. The signed distance gives a
  // soft trailing edge and a much shorter leading edge in either view.
  chunks.set('litUserMainEndVS', `
    vSnowP = vec4(vertex_position.xyz, 0.0);
    #ifdef VERTEX_COLOR
      float tag = floor(vertex_color.a * 255.0 + 0.5);
      #ifdef FORWARD_PASS
        float amount = uBladeSweep.w;
        float fade = smoothstep(0.0, 0.84, amount);
        if (tag < 253.5) {
          float stepAlong = (tag - 126.0) * 0.01;
          float angle = stepAlong * ${sweepAngle} * (amount - 1.0);
          vec3 axis = normalize(uBladeSweep.xyz);
          float radius = length(vertex_position.xyz) / length(uBladeSweep.xyz);
          vec3 pos = vertex_position.xyz * cos(angle) + cross(axis, vertex_position.xyz) * sin(angle);
          vec4 world = matrix_model * vec4(pos, 1.0);
          gl_Position = projectRelative(world);
          float edge = stepAlong > 0.0 ? stepAlong / 0.17 : -stepAlong;
          // A shorter sweep at the root leaves more of the blade visible.
          float density = mix(0.55, 0.34, fade) * mix(1.58, 1.0, radius);
          vVertexColor.a = (1.0 - smoothstep(0.0, 1.0, edge)) * density;
        } else {
          gl_Position = projectRelative(vec4(dPositionW, 1.0));
          vVertexColor.a = tag > 254.5 ? 1.0 : mix(1.0, 0.16, fade);
        }
      #else
        // The real blade still casts its original shadow. The trail never does.
        if (tag < 253.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      #endif
    #endif
  `);
  m.update();
  return moving = m;
}

/** Only the uniform changes during a spin. Keep the opaque original at rest. */
export class BladeMotion {
  private sharp: Mesh;
  private readonly params = new Float32Array(4);
  constructor(private readonly instance: MeshInstance, private readonly profile: Sweep, private blurred: () => Mesh) {
    this.sharp = instance.mesh!;
    this.params['xyz'.indexOf(profile.axis)] = profile.radius;
  }

  /** A detail change may happen mid-sweep. Keep the current angle, material and uniform. */
  replace(sharp: Mesh, blurred: () => Mesh) {
    this.sharp = sharp;
    this.blurred = blurred;
    this.instance.mesh = this.params[3] ? blurred() : sharp;
  }

  update(engine: number, rotor: number, collective: number, seated: boolean) {
    const { axis } = this.profile;
    const amount = sweepAmount(axis, axis === 'z' ? engine : rotor, collective);
    const previous = this.params[3];
    if (amount <= 0.025) {
      if (!previous) return;
      this.instance.mesh = this.sharp;
      this.instance.material = seated ? seatMaterial() : vehicleMaterial();
      this.instance.deleteParameter('uBladeSweep');
      this.params[3] = 0;
      return;
    }
    this.params[3] = amount;
    if (!previous) {
      this.instance.mesh = this.blurred();
      this.instance.material = sweepMaterial();
      this.instance.setParameter('uBladeSweep', this.params);
    }
  }
}

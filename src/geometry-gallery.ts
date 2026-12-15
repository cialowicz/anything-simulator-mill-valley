// Repeatable framing, independent of the bounding box of a particular variant.
import { type AppBase, Entity } from 'playcanvas';
import { meshEntity } from './engine/meshes';
import { studyParts, type Subject } from './geometry-study';

type Shot = [height: number, z: number, distance: number];
const shots: Record<Subject, { full: Shot; close: Shot; spacing: number }> = {
  rex: { full: [2.93, 1.15, 15.4], close: [4.75, -3.57, 4.2], spacing: 12.5 },
  brachio: { full: [5.96, 1.4, 30.6], close: [11.65, -8.31, 3.55], spacing: 24 },
  chestnut: { full: [1.17, -0.1, 4.53], close: [2, -1.14, 1.68], spacing: 3.6 },
  plane: { full: [1.4, 0.64, 13.6], close: [1.16, -1.46, 5.2], spacing: 12 },
};

export function mountGeometry(app: AppBase, camera: Entity, params: URLSearchParams) {
  const subject = params.get('only') as Subject;
  if (!Object.hasOwn(shots, subject)) return false;
  const level = params.get('geometry');
  const shot = shots[subject];
  const parts = studyParts(subject, level === 'maximum' || level === 'rich' ? level : 'current');
  const root = new Entity(subject);
  const joints = new Map<string, Entity>();
  for (const p of parts) {
    const e = meshEntity(app.graphicsDevice, p.name, p.mesh);
    (p.parent ? joints.get(p.parent)! : root).addChild(e);
    e.setLocalPosition(...p.at);
    e.setLocalEulerAngles(p.name === 'jaw' ? -23 : p.pitch * 180 / Math.PI, 0, 0);
    if (p.name === 'blade') e.setLocalEulerAngles(0, 0, 34);
    joints.set(p.name, e);
  }
  const dense = params.get('count') === '12';
  const group = new Entity('Study');
  app.root.addChild(group);
  for (let i = 0; i < (dense ? 12 : 1); i++) {
    const copy = i === 0 ? root : root.clone();
    group.addChild(copy);
    if (dense) copy.setLocalPosition((i % 4 - 1.5) * shot.spacing, 0, (Math.floor(i / 4) - 1) * shot.spacing);
  }
  const frame = (angle: number, pitch: number, close: boolean) => {
    const [y, z, distance] = close && !dense ? shot.close : shot.full;
    const d = dense ? shot.spacing * 5.3 : distance;
    const a = angle * Math.PI / 180, p = pitch * Math.PI / 180;
    camera.setPosition(Math.sin(a) * Math.cos(p) * d, y + Math.sin(p) * d, z - Math.cos(a) * Math.cos(p) * d);
    camera.lookAt(0, y, z);
  };
  const angle = Number(params.get('angle') ?? 55);
  const pitch = Number(params.get('pitch') ?? (dense ? 47 : 10));
  const close = params.has('close');
  frame(angle, pitch, close);
  const triangles = parts.reduce((sum, part) => sum + part.mesh.triangleCount, 0);
  document.querySelector('#help')!.textContent = subject + ' · ' + triangles + ' triangles × ' + group.children.length;
  Object.assign(window, { geometryStudy: { app, frame, triangles, copies: group.children.length,
    draws: () => app.stats.drawCalls.total } });
  app.start();
  return true;
}

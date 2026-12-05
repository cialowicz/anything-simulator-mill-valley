// node scripts/vehicles/sheets/export.mjs id... > out.jsonl: posed triangles with vertex colors, per id,
// painted red (PAINT=0x...) so score.py's classes can't mistake the paint for glass or trim.
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
const root = fileURLToPath(new URL('../../..', import.meta.url));
const server = await createServer({ root, configFile: false, logLevel: 'error', server: { middlewareMode: true, watch: null, ws: false }, optimizeDeps: { noDiscovery: true } });
try {
  const { specs } = await server.ssrLoadModule('/src/gameplay/vehicles.ts');
  const { vehicleModel } = await server.ssrLoadModule('/src/world/models/vehicles.ts');
  const { assemble, vertices } = await server.ssrLoadModule('/src/gallery-parts.ts');
  const { scoringSpec, airParts, blades } = await server.ssrLoadModule('/tests/fixtures/vehicles/sheets.ts');
  for (const id of process.argv.slice(2)) {
    const spec = specs[id];
    // An aircraft: scored without its blades (air.py masks their discs), with its lamp lenses.
    const air = spec.kind === 'plane';
    const model = vehicleModel(air ? scoringSpec(spec) : { ...spec, paint: Number(process.env.PAINT ?? 0xc83c3c) });
    const parts = (air ? airParts(model) : assemble(model).filter((p) => !['effect', 'beam', 'halo'].includes(p.name)))
      .map((p) => ({ name: p.name, v: vertices(p).flat().map((x) => +x.toFixed(4)), c: Array.from(p.mesh.colors, (x) => +x.toFixed(3)) }));
    console.log(JSON.stringify({ id, spec: { length: spec.length, width: spec.width, height: spec.height, wheelbase: spec.wheelbase, wheelRadius: spec.wheelRadius }, wheels: model.wheels.map((w) => ({ p: w.position, r: w.radius })), ...(air ? { blades: blades(model) } : {}), parts }));
  }
} finally {
  await server.close();
}

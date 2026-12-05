// Stream posed triangle soup for the offline comparison gallery.
import { createServer } from 'vite';
const server = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true },
});
try {
  const { specs } = await server.ssrLoadModule('/src/gameplay/vehicles.ts');
  const { vehicleModel } = await server.ssrLoadModule('/src/world/models/vehicles.ts');
  const { assemble, vertices, budget } = await server.ssrLoadModule('/tests/fixtures/vehicles/project.ts');
  for (const [id, spec] of Object.entries(specs)) {
    const model = vehicleModel(spec);
    const parts = assemble(model)
      .filter((p) => p.name !== 'effect')
      .map((p) => ({ name: p.name, v: vertices(p), color: p.mesh.colors }));
    console.log(JSON.stringify({ id, spec, budget: budget(model), parts, wheels: model.wheels }));
  }
} finally {
  await server.close();
}

import { createServer } from 'vite';
const server = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true },
});
try {
  const { specs } = await server.ssrLoadModule('/src/gameplay/vehicles.ts');
  const { vehicleModel } = await server.ssrLoadModule('/src/world/models/vehicles.ts');
  const { compare } = await server.ssrLoadModule('/tests/fixtures/vehicles/compare.ts');
  const { landmarkErrors } = await server.ssrLoadModule('/tests/fixtures/vehicles/landmarks.ts');
  const { budget } = await server.ssrLoadModule('/tests/fixtures/vehicles/project.ts');
  for (const [id, s] of Object.entries(specs)) {
    const m = vehicleModel(s);
    const scores = compare(id, m).map(({ view, iou, errors, distances, actual, goal }) => {
      const mask = process.argv.includes('--masks') ? Buffer.from(actual.map((n, i) => n + goal[i] * 2)).toString('base64') : undefined;
      return { view, iou, errors, distances, mask };
    });
    console.log(
      JSON.stringify({
        id,
        ...budget(m),
        scores,
        landmarks: landmarkErrors(id, m),
        deer: id === 'sleigh' ? landmarkErrors('reindeer', m) : undefined,
      }),
    );
  }
} finally {
  await server.close();
}

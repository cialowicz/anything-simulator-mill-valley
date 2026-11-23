# Project scaffold and build pipeline

The scaffold establishes the local development and test workflow for Anything Simulator. The [gameplay spec](01-browser-prototype.md) remains a draft for approval.

| Input | Expected result |
| --- | --- |
| `npm ci` with Node.js 24 | Install the exact dependencies in `package-lock.json`. |
| `npm run dev` | Start Vite and open the app at the printed local URL. A PlayCanvas WebGL 2 scene renders a simple cube and displays **PlayCanvas ready**. |
| `npm run build` | Type-check the source and tests, then generate a static site in `dist/`. |
| `npm run preview` after a build | Serve the static build locally. |
| `npm test` | Run the Vitest unit tests. The startup checks cover successful initialization and a readable failure state. |
| `npm run test:e2e` with Playwright Chromium installed | Build the app, start a local preview server, and run the startup smoke test against the static build. |
| Push to `main` on GitHub or manually run **Build and test** | Install from the lockfile, run unit and browser tests, and retain `dist/` as a workflow artifact on success. |

The scaffold keeps engine startup, future controls and gameplay, world files, and static assets in separate folders. It uses a placeholder scene to verify startup. Walking, camera controls, terrain, racing, and flight are tracked in the gameplay spec.

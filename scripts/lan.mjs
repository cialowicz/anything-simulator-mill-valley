// `npm run lan`: serves the built game over HTTPS to devices on the home network (port 8443),
// with the lobby's WebSocket at /ws on the same port, plus a plain-HTTP setup page (port 8080)
// for downloading and trusting the local authority. LAN_PORT, LAN_SETUP_PORT and LAN_OUT_DIR
// (the built game, `dist` by default) override the defaults, for tests; LAN_TOWN=off turns off the shared town.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { createServer as createVite, preview } from 'vite';
import { attachLobby } from '../server/lobby-server.ts';
import { snapshotBuild } from '../server/lan-build.ts';
import { terrainLayout, unpackTerrain } from '../src/world/map-pack.ts';
import { altNames, bonjourName, ensureCert, lanAddresses } from './lan-cert.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const gamePort = Number(process.env.LAN_PORT ?? 8443);
const setupPort = Number(process.env.LAN_SETUP_PORT ?? 8080);
const session = snapshotBuild(root + (process.env.LAN_OUT_DIR ?? 'dist'));
process.once('exit', session.dispose);

const host = bonjourName();
const addresses = lanAddresses();
const files = ensureCert(root + '.cache/lan-cert', altNames({ host, addresses }));
const ca = readFileSync(files.ca);
const gameUrl = `https://${host}:${gamePort}`;

const escape = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const setupPage = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Anything Simulator setup</title>
<style>body{font:18px/1.5 -apple-system,system-ui,sans-serif;max-width:36rem;margin:2rem auto;padding:0 1rem;color:#1d2420;background:#f4f1e8}
a.button{display:inline-block;padding:.6rem 1rem;border-radius:.5rem;background:#26332a;color:#fff;text-decoration:none}li{margin:.6rem 0}</style></head>
<body><h1>Anything Simulator</h1>
<p>Do this once on each iPad, so it trusts the game on this Mac.</p>
<ol>
<li><a class="button" href="/lan-ca.crt">Download certificate</a> and tap <b>Allow</b>.</li>
<li>In Settings, tap <b>Profile Downloaded</b>, then <b>Install</b>.</li>
<li>Go to <b>Settings › General › About › Certificate Trust Settings</b> and turn on <b>Anything Simulator LAN CA</b>.</li>
<li>Play: <a href="${escape(gameUrl)}">${escape(gameUrl)}</a></li>
</ol></body></html>`;

createServer((req, res) => {
  if (req.url === '/lan-ca.crt') {
    res.writeHead(200, { 'content-type': 'application/x-x509-ca-cert', 'content-disposition': 'attachment; filename="anything-simulator-lan-ca.crt"' });
    return res.end(ca);
  }
  if (req.url === '/' || req.url === '/index.html') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(setupPage);
  }
  res.writeHead(404).end();
}).listen(setupPort, '0.0.0.0');

/** The game asks for /net to learn that a lobby is here and show Join game. */
const netCheck = {
  name: 'lobby-check',
  configurePreviewServer(server) {
    server.middlewares.use('/net', (_req, res) => {
      res.setHeader('content-type', 'application/json');
      res.setHeader('cache-control', 'no-store');
      res.end('{"lobby":true}');
    });
  },
};

const server = await preview({
  root,
  configFile: root + 'vite.config.ts',
  plugins: [netCheck],
  build: { outDir: session.dir },
  preview: {
    host: '0.0.0.0',
    port: gamePort,
    strictPort: true,
    https: { cert: readFileSync(files.cert), key: readFileSync(files.key) },
    // Accept the Bonjour name and the IP addresses as the Host header.
    allowedHosts: true,
  },
});
// The shared town runs the game's own code, which Vite loads for Node; the map comes from the
// build. LAN_TOWN=off leaves each device to run its own town, as before the shared town.
const loader = await createVite({ root, configFile: root + 'vite.config.ts', server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error' });
const { TownHost, arenaBases, mapFrom } = await loader.ssrLoadModule('/src/net/town-host.ts');
await loader.close();
const data = session.dir + '/data/mill-valley';
const json = JSON.parse(readFileSync(data + '.json', 'utf8'));
const binary = unpackTerrain(gunzipSync(readFileSync(data + '.pack.bin')), terrainLayout(json));
const world = mapFrom(json, binary.buffer.slice(binary.byteOffset, binary.byteOffset + binary.byteLength));
const town = process.env.LAN_TOWN !== 'off' ? new TownHost(world) : undefined;
// The build served, so a page left open from before an update knows to reload.
const build = session.build;
const hub = attachLobby(server.httpServer, { town, arenas: arenaBases(world), partyFile: process.env.LAN_PARTY_FILE ?? root + '.cache/party-save.json', build });
// Ctrl+C: the party save, if it's waiting to be written, is written first.
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    hub.close();
    process.exit(0);
  });

console.log(`
Anything Simulator on the home network
  Play:   ${gameUrl}${addresses.map((a) => `\n          https://${a}:${gamePort}`).join('')}
  Setup:  http://${host}:${setupPort}   (once per device, to trust the certificate)
Ctrl+C to stop.
`);

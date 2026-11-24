// `npm run lan`: serves the built game over HTTPS to devices on the home network (port 8443),
// plus a plain-HTTP setup page (port 8080) for downloading and trusting the local authority.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';
import { altNames, bonjourName, ensureCert, lanAddresses } from './lan-cert.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const gamePort = Number(process.env.LAN_PORT ?? 8443);
const setupPort = Number(process.env.LAN_SETUP_PORT ?? 8080);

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

await preview({
  root,
  configFile: root + 'vite.config.ts',
  preview: {
    host: '0.0.0.0',
    port: gamePort,
    strictPort: true,
    https: { cert: readFileSync(files.cert), key: readFileSync(files.key) },
    // Accept the Bonjour name and the IP addresses as the Host header.
    allowedHosts: true,
  },
});

console.log(`
Anything Simulator on the home network
  Play:   ${gameUrl}${addresses.map((a) => `\n          https://${a}:${gamePort}`).join('')}
  Setup:  http://${host}:${setupPort}   (once per device, to trust the certificate)
Ctrl+C to stop.
`);

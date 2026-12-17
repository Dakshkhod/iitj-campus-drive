import { createServer } from 'node:http';
import { createServer as createSecureServer } from 'node:https';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { networkInterfaces } from 'node:os';
import { createMultiplayer } from './multiplayer.mjs';
import { selfSignedCertificate } from './self-signed.mjs';
import { fileURLToPath } from 'node:url';
import { cloudBrokers } from '../dist/js/relay.js';

const root = fileURLToPath(new URL('../dist', import.meta.url));
const args = process.argv.slice(2);
const lan = args.includes('--lan');
const host = lan ? '0.0.0.0' : '127.0.0.1';
const port = Number(process.env.IITJ_GAME_PORT || args.find(value => !value.startsWith('--')) || 4173);
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  console.error('Pass a port number between 0 and 65535.');
  process.exit(1);
}
const addresses = lan ? Object.entries(networkInterfaces()).flatMap(([name, entries]) =>
  entries.filter(address => address.family === 'IPv4' && !address.internal && !address.address.startsWith('169.254.'))
    .map(address => ({ name, ip: address.address }))
) : [];
addresses.sort((a, b) => Number(/wi-?fi|wireless/i.test(b.name)) - Number(/wi-?fi|wireless/i.test(a.name)));
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.bin': 'application/octet-stream', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8'
};
// Kept in step with the headers in vercel.json.
const securityHeaders = {
  'Content-Security-Policy': [
    "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
    "font-src 'self'", "connect-src 'self' " + cloudBrokers.map(url => new URL(url).origin).join(' '),
    "worker-src 'self' blob:", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'"
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(self), geolocation=(), payment=()',
  'Cross-Origin-Opener-Policy': 'same-origin'
};
const multiplayer = createMultiplayer(
  () => addresses[0] && 'http://' + addresses[0].ip + ':' + server.address().port,
  () => secureServer?.address()?.port
);
const respond = async (request, response) => {
  for (const [name, value] of Object.entries(securityHeaders)) response.setHeader(name, value);
  try {
    const url = new URL(request.url, 'http://localhost');
    if (await multiplayer.handle(request, response, url)) return;
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end('Method not allowed');
      return;
    }
    const path = decodeURIComponent(url.pathname);
    // Dotfiles are never part of the game; refuse them along with null bytes.
    if (path.includes('\0') || /(^|[\\/])\./.test(path)) {
      response.writeHead(404).end('Not found');
      return;
    }
    const file = resolve(root, '.' + (path === '/' ? '/index.html' : path));
    if (!file.startsWith(root + sep)) {
      response.writeHead(403).end('Forbidden');
      return;
    }
    const entry = await stat(file);
    if (!entry.isFile()) throw new Error('Expected a file');
    response.writeHead(200, {
      'Content-Type': types[extname(file)] || 'application/octet-stream',
      'Content-Length': entry.size, 'Cache-Control': 'no-cache'
    });
    if (request.method === 'HEAD') response.end();
    else createReadStream(file).on('error', () => response.destroy()).pipe(response);
  } catch {
    if (!response.headersSent) response.writeHead(404);
    response.end('Not found');
  }
};
const server = createServer(respond);
// Same game and rooms over HTTPS, one port up: browsers keep the microphone off on plain http pages.
const secureServer = lan ? createSecureServer(selfSignedCertificate(addresses.map(address => address.ip)), respond) : null;
secureServer?.on('error', error => console.error('Voice chat over Wi-Fi is unavailable: ' + error.message));
server.on('error', error => { console.error(error.message); process.exitCode = 1; });
server.on('close', () => multiplayer.close());
server.listen(port, host, () => {
  const actualPort = server.address().port;
  console.log('IITJ Campus Drive  http://127.0.0.1:' + actualPort);
  for (const { name, ip } of addresses) console.log(name + '  http://' + ip + ':' + actualPort);
  if (lan && !addresses.length) console.log('No active IPv4 network address was found.');
  secureServer?.listen(port ? port + 1 : 0, host, () => {
    if (!addresses[0]) return;
    console.log('\nFor voice chat  https://' + addresses[0].ip + ':' + secureServer.address().port);
    console.log('The browser warns about the certificate once: choose Advanced, then continue to the page.');
  });
});

import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { networkInterfaces } from 'node:os';
import { createMultiplayer } from './multiplayer.mjs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../dist', import.meta.url));
const args = process.argv.slice(2);
const lan = args.includes('--lan');
const host = lan ? '0.0.0.0' : '127.0.0.1';
const port = Number(process.env.IITJ_GAME_PORT || args.find(value => !value.startsWith('--')) || 4173);
const addresses = lan ? Object.entries(networkInterfaces()).flatMap(([name, entries]) =>
  entries.filter(address => address.family === 'IPv4' && !address.internal && !address.address.startsWith('169.254.'))
    .map(address => ({ name, ip: address.address }))
) : [];
addresses.sort((a, b) => Number(/wi-?fi|wireless/i.test(b.name)) - Number(/wi-?fi|wireless/i.test(a.name)));
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.bin': 'application/octet-stream', '.woff2': 'font/woff2', '.svg': 'image/svg+xml'
};
const multiplayer = createMultiplayer(() => addresses[0] && 'http://' + addresses[0].ip + ':' + server.address().port);
const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://localhost');
    if (await multiplayer.handle(request, response, url)) return;
    const path = decodeURIComponent(url.pathname);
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
    else createReadStream(file).pipe(response);
  } catch {
    if (!response.headersSent) response.writeHead(404);
    response.end('Not found');
  }
});
server.on('error', error => { console.error(error.message); process.exitCode = 1; });
server.on('close', () => multiplayer.close());
server.listen(port, host, () => {
  const actualPort = server.address().port;
  console.log('IITJ Campus Drive  http://127.0.0.1:' + actualPort);
  for (const { name, ip } of addresses) console.log(name + '  http://' + ip + ':' + actualPort);
  if (lan && !addresses.length) console.log('No active IPv4 network address was found.');
});
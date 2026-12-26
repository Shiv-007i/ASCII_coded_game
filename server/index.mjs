import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { createHub, ownPage } from '../kit/hub.mjs';
import { ensureCert, lanAddresses } from './network.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const DEV = process.argv.includes('--dev');
// On the internet (PUBLIC=1) the hosting company gives one port and does the https itself, and every game gets a room of its own.
const PUBLIC = process.env.PUBLIC === '1';
const PORT = Number(process.env.PORT) || 3220; // this laptop: plain http, localhost counts as secure
const PHONE_PORT = Number(process.env.PHONE_PORT) || 8444; // phones: https, or tilt stays silent
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.json': 'application/json' };
const PAGES = { '/': '/index.html', '/multiplayer': '/index.html', '/demo': '/index.html', '/play': '/play.html' };

const vite = DEV && await (await import('vite')).createServer({ root: ROOT, appType: 'mpa', server: { middlewareMode: true, hmr: false, allowedHosts: true, fs: { deny: ['.certs/**', '.env*', '.git/**', '.gemini-team/**'] } } });

const ROOM = /^[\w-]{12}$/, MOST_ROOMS = 200; // the name of a room is its only key, so it is long and random
const rooms = new Map(); // name -> { hub, empty }. At home there is one room, with no name.
function hubOf(name) {
  if (PUBLIC ? !ROOM.test(name) : name) return null;
  let room = rooms.get(name);
  if (!room) {
    if (rooms.size >= MOST_ROOMS) { // full: a room nobody is in makes place
      const old = [...rooms].find(([, r]) => !r.hub.size); if (!old) return null;
      old[1].hub.close(); rooms.delete(old[0]);
    }
    rooms.set(name, room = { hub: createHub(), empty: false });
  }
  return room.hub;
}
// A room nobody has been in for two rounds of this is swept away. Until then a lost phone finds its seat again.
setInterval(() => { for (const [name, room] of rooms) { const was = room.empty; room.empty = !room.hub.size; if (was && room.empty) { room.hub.close(); rooms.delete(name); } } }, 120_000).unref();

async function handle(req, res, isPhone) {
  const url = new URL(req.url, 'http://x'), room = url.searchParams.get('room') ?? '';
  if (isPhone && url.pathname === '/') return res.writeHead(302, { Location: '/play' }).end();
  if (PUBLIC && PAGES[url.pathname] === '/play.html' && !ROOM.test(room)) return res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Open the game on a laptop and scan the code on its screen.');
  if (PUBLIC && url.pathname === '/api/join') { // room: the one this screen had before it was reloaded
    const name = ROOM.test(room) ? room : randomBytes(9).toString('base64url'), link = `https://${req.headers.host}/play?room=${name}`;
    return res.writeHead(200, { 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-store' }).end(JSON.stringify([{ link, room: name, qr: await QRCode.toString(link, { type: 'svg', margin: 1 }) }]));
  }
  if (url.pathname === '/api/join') {
    const links = await Promise.all(lanAddresses().map(async (ip) => {
      const link = `https://${ip}:${PHONE_PORT}/play`;
      return { link, qr: await QRCode.toString(link, { type: 'svg', margin: 1 }) };
    }));
    return res.writeHead(200, { 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-store' }).end(JSON.stringify(links));
  }
  let page;
  try { page = PAGES[url.pathname] ?? decodeURIComponent(url.pathname); } catch { return res.writeHead(400).end(); }
  if (/^\/+(\.|@fs)/.test(path.posix.normalize(page.replaceAll('\\', '/')))) return res.writeHead(403).end(); // private files, such as the certificate key
  if (vite) { req.url = (PAGES[url.pathname] ?? url.pathname) + url.search; return vite.middlewares(req, res); }
  const file = path.join(DIST, page);
  if (!file.startsWith(DIST + path.sep)) return res.writeHead(403).end();
  fs.readFile(file, (err, body) => {
    if (err) return res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': page.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' }).end(body); // assets carry a fingerprint in their name
  });
}

if (!DEV && !fs.existsSync(DIST)) { console.error('Run "npm start" so the game is built first.'); process.exit(1); }

const guard = (isPhone) => (req, res) => handle(req, res, isPhone).catch((e) => { console.error(e); if (!res.headersSent) res.writeHead(500); res.end(); });
const servers = [[http.createServer(guard(false)), PORT, process.env.HOST ?? (PUBLIC ? '0.0.0.0' : '127.0.0.1')]];
if (!PUBLIC) servers.push([https.createServer(await ensureCert(path.join(ROOT, '.certs')), guard(true)), PHONE_PORT, '0.0.0.0']);
for (const [server, port, address] of servers) {
  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => {}); // a stranger hanging up must not stop everybody's game
    let hub = null;
    try { const url = new URL(req.url, 'http://x'); hub = url.pathname === '/ws' && ownPage(req) && hubOf(PUBLIC ? url.searchParams.get('room') ?? '' : ''); } catch { /* not an address */ }
    if (hub) hub.upgrade(req, socket, head); else socket.destroy();
  });
  server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `Port ${port} is busy. Is the game already running?` : e); process.exit(1); });
  await new Promise((done) => server.listen(port, address, done));
}
console.log(`\n  Game (open on this laptop):  http://localhost:${PORT}`);
if (!PUBLIC) for (const ip of lanAddresses()) console.log(`  Phone:                       https://${ip}:${PHONE_PORT}/play`);
if (!PUBLIC) console.log('\n  If Windows asks about the firewall, choose Allow, or phones cannot connect.\n');

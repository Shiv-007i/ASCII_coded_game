import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { createHub } from '../kit/hub.mjs';
import { ensureCert, lanAddresses } from './network.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const DEV = process.argv.includes('--dev');
const PORT = Number(process.env.PORT) || 3220; // this laptop: plain http, localhost counts as secure
const PHONE_PORT = Number(process.env.PHONE_PORT) || 8444; // phones: https, or tilt stays silent
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.json': 'application/json' };
const PAGES = { '/': '/index.html', '/play': '/play.html' };

const vite = DEV && await (await import('vite')).createServer({ root: ROOT, appType: 'mpa', server: { middlewareMode: true, hmr: false, allowedHosts: true, fs: { deny: ['.certs/**', '.env*', '.git/**', '.gemini-team/**'] } } });

async function handle(req, res, isPhone) {
  const url = new URL(req.url, 'http://x');
  if (isPhone && url.pathname === '/') return res.writeHead(302, { Location: '/play' }).end();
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
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(body);
  });
}

if (!DEV && !fs.existsSync(DIST)) { console.error('Run "npm start" so the game is built first.'); process.exit(1); }

const hub = createHub();
const guard = (isPhone) => (req, res) => handle(req, res, isPhone).catch((e) => { console.error(e); if (!res.headersSent) res.writeHead(500); res.end(); });
const servers = [[http.createServer(guard(false)), PORT, process.env.HOST ?? '127.0.0.1'], [https.createServer(await ensureCert(path.join(ROOT, '.certs')), guard(true)), PHONE_PORT, '0.0.0.0']];
for (const [server, port, address] of servers) {
  server.on('upgrade', (req, socket, head) => (req.url === '/ws' ? hub.upgrade(req, socket, head) : socket.destroy()));
  server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `Port ${port} is busy. Is the game already running?` : e); process.exit(1); });
  await new Promise((done) => server.listen(port, address, done));
}
console.log(`\n  Game (open on this laptop):  http://localhost:${PORT}`);
for (const ip of lanAddresses()) console.log(`  Phone:                       https://${ip}:${PHONE_PORT}/play`);
console.log('\n  If Windows asks about the firewall, choose Allow, or phones cannot connect.\n');

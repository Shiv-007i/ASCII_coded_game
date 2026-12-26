import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import test from 'node:test';
import WebSocket from 'ws';

const PORT = 3297, at = `http://127.0.0.1:${PORT}`;
// An open connection that remembers what it was told.
const join = (room, hello, origin = at) => new Promise((ok, no) => {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws?room=${room}`, { headers: { origin } }); ws.heard = [];
  ws.on('message', (m) => ws.heard.push(JSON.parse(m))); ws.on('close', (code) => { ws.code = code; }); ws.on('error', no);
  ws.on('open', () => { ws.send(JSON.stringify(hello)); setTimeout(ok, 80, ws); });
});

test('on the internet every game has its own room', { skip: !fs.existsSync('dist') && 'needs npm run build' }, async (t) => {
  const server = spawn(process.execPath, ['server/index.mjs'], { env: { ...process.env, PUBLIC: '1', PORT }, stdio: ['ignore', 'pipe', 'inherit'] });
  t.after(() => server.kill());
  await new Promise((ok, no) => { server.stdout.once('data', ok); server.once('exit', no); });

  const [a] = await (await fetch(`${at}/api/join`)).json(), [b] = await (await fetch(`${at}/api/join`)).json();
  assert.notEqual(a.room, b.room); assert.ok(a.link.endsWith(`/play?room=${a.room}`) && a.link.startsWith('https://') && a.qr.includes('<svg'));
  assert.equal((await (await fetch(`${at}/api/join?room=${a.room}`)).json())[0].room, a.room); // reloaded
  assert.notEqual((await (await fetch(`${at}/api/join?room=../x`)).json())[0].room, '../x');

  assert.equal((await fetch(`${at}/play`)).status, 400); assert.equal((await fetch(`${at}/play?room=${a.room}`)).status, 200);
  for (const path of ['/multiplayer', '/demo']) assert.match(await (await fetch(at + path)).text(), /id="view"/, path);
  for (const path of ['/.certs/cert.json', '/..%2f..%2fpackage.json', '/server/index.mjs']) assert.ok((await fetch(at + path)).status >= 400, path);

  // Models are sent once and small, and only asked after from then on.
  const model = '/engine/kage.glb', real = fs.statSync('dist' + model).size, first = await fetch(at + model), tag = first.headers.get('etag');
  assert.equal(first.headers.get('content-encoding'), 'gzip'); assert.equal((await first.arrayBuffer()).byteLength, real); // fetch unpacks it
  const again = await fetch(at + model, { headers: { 'If-None-Match': tag } }); assert.equal(again.status, 304); assert.equal((await again.arrayBuffer()).byteLength, 0);
  assert.equal((await fetch(at + model, { headers: { 'If-None-Match': 'W/"old"', 'Accept-Encoding': 'identity' } })).headers.get('content-encoding'), null);
  assert.equal((await fetch(`${at}/engine`)).status, 404);

  const screenA = await join(a.room, { t: 'host', players: 2 }), screenB = await join(b.room, { t: 'host', players: 2 });
  const phone = await join(a.room, { t: 'phone', secret: null });
  assert.equal(screenA.code, undefined); // the second game did not push the first one out
  assert.equal(phone.heard[0].t, 'seat'); assert.ok(screenA.heard.some((m) => m.t === 'join')); assert.equal(screenB.heard.length, 0);
  // The introduction: what each side says about its line reaches the other, and only the other.
  screenA.send(JSON.stringify({ t: 'rtc', to: 0, sdp: { type: 'offer', sdp: 'x'.repeat(3000) } })); phone.send(JSON.stringify({ t: 'rtc', ice: 1 })); await new Promise((ok) => setTimeout(ok, 80));
  assert.equal(phone.heard.find((m) => m.t === 'rtc').sdp.type, 'offer'); assert.equal(screenA.heard.find((m) => m.t === 'rtc').seat, 0); assert.equal(screenB.heard.length, 0);
  await assert.rejects(join('guess', { t: 'host' })); await assert.rejects(join(a.room, { t: 'host' }, 'https://elsewhere.example'));
  await new Promise((done) => { const s = net.connect(PORT, '127.0.0.1', () => s.write('GET // HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n')); s.on('close', done); s.on('error', done); }); // nonsense
  assert.equal((await fetch(at)).status, 200); // and it is still there
  // Two hundred strangers: some turned away, some that come and go. Neither may keep a player out, nor take the rooms people are in.
  const name = (i) => `stranger${String(i).padStart(4, '0')}`;
  await Promise.allSettled(Array.from({ length: 205 }, (_, i) => join(name(i), { t: 'host' }, 'https://elsewhere.example')));
  for (let wave = 0; wave < 3; wave++) { await Promise.all(Array.from({ length: 70 }, (_, i) => join(name(300 + wave * 70 + i), { t: 'x' }).then((ws) => new Promise((ok) => { ws.on('close', ok); ws.close(); })))); }
  const late = await join(name(999), { t: 'host', players: 2 }); assert.equal(late.readyState, 1); assert.equal(screenA.readyState, 1); assert.equal(phone.readyState, 1);
  for (const ws of [screenA, screenB, phone, late]) ws.close();
});

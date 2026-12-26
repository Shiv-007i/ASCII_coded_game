import assert from 'node:assert/strict';
import test from 'node:test';

test('a screen that lost the phones to another window hears of it, waits, and can take them back', async () => {
  const opened = [], later = globalThis.setTimeout, every = globalThis.setInterval;
  globalThis.WebSocket = class { readyState = 1; sent = []; constructor() { opened.push(this); } send(m) { this.sent.push(JSON.parse(m)); } }; globalThis.location = { protocol: 'http:', host: 'x' };
  globalThis.setInterval = () => 0; globalThis.setTimeout = (f) => f(); // no waiting
  try {
    const { PhoneHost } = await import('../kit/host.js'), host = new PhoneHost({ players: 2 }); let heard = 0; host.addEventListener('replaced', () => heard++);
    opened[0].onclose({ code: 4002 }); assert.equal(heard, 1); assert.equal(opened.length, 1); // does not fight for them by itself
    host.takeBack(); assert.equal(opened.length, 2); opened[1].onopen(); assert.equal(opened[1].sent[0].t, 'host');
    opened[1].onclose({ code: 1006 }); assert.equal(opened.length, 3); // bad Wi-Fi: tries again
  } finally { globalThis.setTimeout = later; globalThis.setInterval = every; }
});

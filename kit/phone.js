// The phone's side of the kit: joining, stick, buttons, reconnecting.
import { direct } from './direct.js';

const KEY = 'tilt-seat-secret';
const store = { // private tabs can refuse storage; the seat then simply is not remembered
  get() { try { return localStorage.getItem(KEY); } catch { return null; } },
  set(v) { try { localStorage.setItem(KEY, v); } catch { /* not remembered */ } },
};

export class PhonePad extends EventTarget {
  x = 0; y = 0; buttons = 0; seat = null;
  #link = null; #presses = Array(12).fill(0); #turned = [0, 0]; #sent = '';
  #n = 0; #lastSend = 0; #started = false;

  /** Call from a tap: fullscreen, wake lock and vibration all need one. */
  async start() {
    this.#started = true;
    this.#open(); // before asking for fullscreen: some browsers never answer that
    setInterval(() => this.#send(), 16); // keeps held buttons alive
    try { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); } catch { /* still playable */ }
    try { await screen.orientation.lock('landscape'); } catch { /* the page asks them to turn it */ }
    this.#stayAwake();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') { this.#stayAwake(); if (this.ws?.readyState > 1) this.#open(); }
      else { this.buttons = 0; this.#send(true); }
    });
  }

  press(bit, down) {
    const next = down ? this.buttons | bit : this.buttons & ~bit;
    if (next === this.buttons) return;
    for (let i = 0; i < 12; i++) if (next & ~this.buttons & (1 << i)) this.#presses[i]++; // counted, so a tap shorter than the Wi-Fi's breath still arrives
    this.buttons = next;
    this.#send(true);
  }

  /** A thumb stick: both axes, -1 to 1. */
  stick(x, y) { this.x = x; this.y = y; this.#send(!x && !y); }
  /** A finger dragged over the camera pad: how far since the last call. */
  look(dx, dy) { this.#turned[0] += dx; this.#turned[1] += dy; this.#send(); }

  async #stayAwake() { try { this.lock = await navigator.wakeLock.request('screen'); } catch { /* low battery */ } }
  #emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }

  #open() {
    const ws = this.ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws${location.search}`); // on a public server the scanned address names the room
    ws.onopen = () => ws.send(JSON.stringify({ t: 'phone', secret: store.get() }));
    ws.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      if (msg.t === 'rtc') {
        if (msg.sdp?.type === 'offer') { this.#link?.close(); this.#link = direct((m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); }, () => {}); }
        this.#link?.hear(msg);
      } else if (msg.t === 'ping') ws.send(JSON.stringify({ t: 'pong', id: msg.id }));
      else if (msg.t === 'seat') { store.set(msg.secret); this.seat = msg.seat; this.#emit('seat', msg); }
      else if (msg.t === 'buzz') { if (!globalThis.kageQuiet) navigator.vibrate?.(msg.p); } // the page may have switched it off
      else if (msg.t === 'tell') this.#emit('tell', msg.data);
      else this.#emit(msg.t, msg);
    };
    ws.onclose = (e) => {
      if (ws !== this.ws) return;
      this.seat = null; this.#link?.close(); this.#link = null;
      this.#emit('lost', { replaced: e.code === 4001 });
      if (e.code !== 4001) setTimeout(() => { if (ws === this.ws) this.#open(); }, 500);
    };
  }

  // The whole state every time, so a lost or skipped message fixes itself with the next one.
  #send(now = false) {
    const t = performance.now();
    if (!this.#started || this.seat === null || this.ws?.readyState !== 1) return;
    if (!now && t - this.#lastSend < 14) return;
    // Totals, not changes: whatever goes missing is made good by the next message. Unchanged news is only repeated now and then,
    // so two phones do not crowd each other out.
    const news = { x: +this.x.toFixed(3), y: +this.y.toFixed(3), b: this.buttons, c: this.#presses, l: this.#turned.map((v) => +v.toFixed(4)) }, same = JSON.stringify(news);
    if (same === this.#sent && t - this.#lastSend < 60) return;
    this.#sent = same; this.#lastSend = t;
    const text = JSON.stringify({ t: 'in', n: ++this.#n, ...news });
    this.#link?.send(text);
    if (this.ws.bufferedAmount < 400) this.ws.send(text); // Wi-Fi is behind: old steering is worthless, skip it
  }
}

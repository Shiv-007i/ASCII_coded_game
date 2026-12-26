// The game's side of the phone kit. Games only hear: joined, left, and the current input of a seat.
import { direct } from './direct.js';

export const BUTTON = { A: 1, B: 2, C: 4, D: 8, E: 16 }; // right thumb, left thumb, then small ones

const SILENT_MS = 700; // no news for this long means let go of everything

export class PhoneHost extends EventTarget {
  // room: only on a public server, where many games share one address.
  constructor({ players = 1, room = '' } = {}) {
    super();
    this.players = players; this.room = room;
    this.seats = new Map();
    this.connected = false;
    this.#open();
    setInterval(() => this.#ping(), 500);
  }

  #open() {
    const ws = this.ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws${this.room && `?room=${this.room}`}`);
    ws.onopen = () => { this.connected = true; this.#send({ t: 'host', players: this.players }); };
    ws.onmessage = (e) => this.#read(JSON.parse(e.data));
    ws.onclose = (e) => {
      this.connected = false;
      for (const seat of [...this.seats.keys()]) this.#leave(seat);
      if (e.code === 4002) this.#emit('replaced');
      else setTimeout(() => this.#open(), 800);
    };
  }

  /** After 'replaced': this screen wants the phones back. The other one is told in turn. */
  takeBack() { this.#open(); }

  #send(msg) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(msg)); }
  #emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }
  #leave(seat) { this.seats.get(seat)?.link.close(); if (this.seats.delete(seat)) this.#emit('leave', { seat }); }

  #read(msg) {
    if (msg.t === 'join') {
      const { seat } = msg; this.seats.get(seat)?.link.close();
      const link = direct((m) => this.#send({ ...m, to: seat }), (text) => { let m; try { m = JSON.parse(text); } catch { return; } if (m?.t === 'in') this.#read({ ...m, seat }); }, true);
      this.seats.set(seat, { link, n: -1, x: 0, y: 0, buttons: 0, shakes: null, presses: null, turned: null, tapped: 0, drag: [0, 0], at: -1e9, rtts: [], sent: new Map(), rate: 0, count: 0 });
      this.#emit('join', { seat: msg.seat, back: msg.back });
    } else if (msg.t === 'gone') this.#leave(msg.seat);
    const s = this.seats.get(msg.seat);
    if (!s) return;
    if (msg.t === 'rtc') s.link.hear(msg);
    else if (msg.t === 'in' && msg.n > s.n) { // each message comes twice, straight and through the server: the first one counts
      const shaken = s.shakes !== null && msg.k > s.shakes;
      // Presses are counted by the phone. A count that grew means a press, even if it was over before we looked.
      if (Array.isArray(msg.c)) { if (s.presses) msg.c.forEach((v, i) => { if (i < 12 && v > s.presses[i]) s.tapped |= 1 << i; }); s.presses = msg.c.slice(0, 12); }
      if (Array.isArray(msg.l)) { if (s.turned) for (const i of [0, 1]) s.drag[i] += Math.max(-1, Math.min(1, (+msg.l[i] || 0) - s.turned[i])); s.turned = [+msg.l[0] || 0, +msg.l[1] || 0]; }
      Object.assign(s, { n: msg.n, x: Math.max(-1, Math.min(1, +msg.x || 0)), y: Math.max(-1, Math.min(1, +msg.y || 0)), buttons: msg.b | 0, shakes: msg.k | 0, at: performance.now() });
      s.count++;
      if (shaken) this.#emit('shake', { seat: msg.seat });
    } else if (msg.t === 'pong' && s.sent.has(msg.id)) {
      s.rtts.push(performance.now() - s.sent.get(msg.id));
      s.sent.delete(msg.id);
      if (s.rtts.length > 40) s.rtts.shift();
    }
  }

  // Each seat is timed on its own, so one slow phone cannot hide behind a fast one.
  #ping() {
    const now = performance.now();
    for (const [seat, s] of this.seats) {
      s.rate = s.count * 2;
      s.count = 0;
      const id = Math.random().toString(36).slice(2, 8);
      s.sent.set(id, now);
      if (s.sent.size > 10) s.sent.delete(s.sent.keys().next().value);
      this.#send({ t: 'ping', to: seat, id });
    }
  }

  /** { x: -1..1, y: -1..1, buttons, tapped, drag } for a seat, or null. Buttons release by themselves when the phone goes quiet.
   *  tapped: pressed since the last call. drag: how far the camera pad was dragged since then. Ask once per frame. */
  input(seat) {
    const s = this.seats.get(seat);
    if (!s) return null;
    const live = performance.now() - s.at < SILENT_MS;
    const { tapped, drag } = s; s.tapped = 0; s.drag = [0, 0];
    return { x: live ? s.x : 0, y: live ? s.y : 0, buttons: live ? s.buttons : 0, tapped, drag, live };
  }

  /** Is this phone talking to us without the detour through the server? */
  isDirect(seat) { return !!this.seats.get(seat)?.link.open; }

  stats(seat) {
    const s = this.seats.get(seat);
    if (!s) return null;
    const sorted = [...s.rtts].sort((a, b) => a - b);
    return { rate: s.rate, rtt: sorted[sorted.length >> 1] ?? null, worst: sorted.at(-1) ?? null };
  }

  buzz(seat, pattern) { this.#send({ t: 'buzz', to: seat, p: pattern }); }
  /** Anything the phone page wants to show. The kit passes it along unread. */
  tell(seat, data) { this.#send({ t: 'tell', to: seat, data }); }
}

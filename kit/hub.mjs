// Joins phones to one game screen. Knows about seats and messages, nothing about the game.
import { randomBytes } from 'node:crypto';
import { WebSocketServer } from 'ws';

const RECLAIM_MS = 120_000; // how long a lost phone's seat is kept for it

// Only pages we served may connect, not any website open on this laptop.
export function ownPage(req) { try { return new URL(req.headers.origin).host === req.headers.host; } catch { return false; } } // no origin: not a browser page

export function createHub() {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 8192 });
  let host = null;
  let maxPlayers = 1;
  const seats = []; // seat number -> { secret, socket, lostAt }

  const send = (ws, msg) => { if (ws?.readyState === 1) ws.send(JSON.stringify(msg)); };

  function takeSeat(secret) {
    const mine = seats.findIndex((s) => s && s.secret === secret);
    if (mine >= 0 && mine < maxPlayers) return mine;
    for (let i = 0; i < maxPlayers; i++) {
      const s = seats[i];
      if (!s || (!s.socket && Date.now() - s.lostAt > RECLAIM_MS)) return i;
    }
    // Nobody is waiting on an empty seat more than someone standing here now.
    const lost = seats.findIndex((s, i) => i < maxPlayers && !s.socket);
    return lost;
  }

  function seatPhone(ws, msg) {
    const secret = typeof msg.secret === 'string' && msg.secret.length === 32 ? msg.secret : randomBytes(16).toString('hex');
    const seat = takeSeat(secret);
    if (seat < 0) return send(ws, { t: 'full' });
    const old = seats[seat];
    const back = old?.secret === secret;
    if (back && old.socket && old.socket !== ws) { old.socket.seat = undefined; old.socket.close(4001, 'replaced'); }
    seats[seat] = { secret, socket: ws, lostAt: 0 };
    ws.seat = seat;
    send(ws, { t: 'seat', seat, secret, host: host?.readyState === 1 });
    send(host, { t: 'join', seat, back });
  }

  function setHost(ws, msg) {
    if (host && host !== ws) host.close(4002, 'another screen took over');
    host = ws;
    ws.isHost = true;
    maxPlayers = Math.min(4, Math.max(1, msg.players | 0));
    seats.forEach((s, seat) => {
      if (!s?.socket) return;
      if (seat < maxPlayers) { send(host, { t: 'join', seat, back: true }); send(s.socket, { t: 'host', on: true }); }
      else { s.socket.seat = undefined; send(s.socket, { t: 'full' }); seats[seat] = null; }
    });
  }

  wss.on('connection', (ws) => {
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => {});
    ws.on('message', (raw) => {
      let msg;
      try { msg = JSON.parse(raw); } catch { return; }
      if (!msg || typeof msg !== 'object') return;
      if (ws.isHost) {
        // The game may talk to one seat: ping, buzz, status.
        if (Number.isInteger(msg.to)) send(seats[msg.to]?.socket, msg);
      } else if (msg.t === 'host') setHost(ws, msg);
      else if (msg.t === 'phone') seatPhone(ws, msg);
      else if (ws.seat !== undefined && (msg.t === 'in' || msg.t === 'pong' || msg.t === 'rtc')) send(host, { ...msg, seat: ws.seat });
    });
    ws.on('close', () => {
      if (ws === host) {
        host = null;
        seats.forEach((s) => send(s?.socket, { t: 'host', on: false }));
      } else if (ws.seat !== undefined && seats[ws.seat]?.socket === ws) {
        Object.assign(seats[ws.seat], { socket: null, lostAt: Date.now() });
        send(host, { t: 'gone', seat: ws.seat });
      }
    });
  });

  // A phone that walks out of Wi-Fi never says goodbye, so ask.
  const beat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false;
      ws.ping();
    }
  }, 4000);
  beat.unref();

  return {
    upgrade(req, socket, head) {
      if (!ownPage(req)) return socket.destroy();
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws));
    },
    get size() { return wss.clients.size; },
    close() { clearInterval(beat); wss.clients.forEach((c) => c.terminate()); wss.close(); },
  };
}

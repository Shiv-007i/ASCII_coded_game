import dgram from 'node:dgram';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import selfsigned from 'selfsigned';

const VIRTUAL = /vethernet|virtualbox|vmware|wsl|docker|tailscale|zerotier|loopback/i;

// Ask the system which address it would use to go out. Connecting a UDP socket sends nothing.
const outgoing = await new Promise((done) => {
  const s = dgram.createSocket('udp4');
  s.on('error', () => done(null));
  s.connect(53, '192.0.2.1', () => { const { address } = s.address(); s.close(); done(address); });
});

/** Addresses a phone could reach, best guess first. PUBLIC_IP wins, for Docker. */
export function lanAddresses() {
  if (process.env.PUBLIC_IP) return [process.env.PUBLIC_IP];
  const all = Object.entries(os.networkInterfaces())
    .flatMap(([name, list]) => list.map((a) => ({ name, ...a })))
    .filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.'));
  // 192.168.56.x is VirtualBox's own network, whatever the adapter is called.
  const real = all.filter((a) => !VIRTUAL.test(a.name) && !a.address.startsWith('192.168.56.'));
  return (real.length ? real : all).map((a) => a.address).sort((a, b) => (b === outgoing) - (a === outgoing));
}

/** A home-made certificate, kept so each phone only has to accept it once. */
export async function ensureCert(dir) {
  const file = path.join(dir, 'cert.json');
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (saved.until > Date.now()) return saved;
  } catch { /* first run */ }
  const until = new Date(Date.now() + 365 * 864e5);
  const pems = await selfsigned.generate([{ name: 'commonName', value: 'tilt-race.local' }], { keyType: 'ec', algorithm: 'sha256', notAfterDate: until });
  const made = { key: pems.private, cert: pems.cert, until: +until };
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(made), { mode: 0o600 });
  return made;
}

// Pure tilt and shake maths. No DOM, so it runs in tests and on the phone alike.
const RAD = Math.PI / 180;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * How far the right end of the screen is dipped, in degrees (+ = right end down).
 * Works for any grip, flat like a tray or upright like a wheel, because it only
 * asks where "up" is relative to the screen's own left-right axis.
 */
export function bankDegrees(beta, gamma, screenAngle) {
  const upX = -Math.cos(beta * RAD) * Math.sin(gamma * RAD);
  const upY = Math.sin(beta * RAD);
  const a = screenAngle * RAD;
  const upAlongRight = upX * Math.cos(a) - upY * Math.sin(a);
  return -Math.asin(clamp(upAlongRight, -1, 1)) / RAD;
}

/** Degrees of bank to -1..1 steering: small dead zone, gentle centre, full lock at `lock`. */
export function shapeSteer(deg, { dead = 2, lock = 34, curve = 1.35 } = {}) {
  const a = Math.abs(deg);
  if (a <= dead) return 0;
  return Math.sign(deg) * Math.pow(Math.min(1, (a - dead) / (lock - dead)), curve);
}

/** One Euro filter (Casiez et al.): smooth when still, almost no lag when moving. */
export class OneEuro {
  constructor(minCutoff = 1.6, beta = 0.06, dCutoff = 1) {
    Object.assign(this, { minCutoff, beta, dCutoff, x: null, dx: 0, t: 0 });
  }
  reset() { this.x = null; this.dx = 0; }
  next(value, ms) {
    if (this.x === null) { this.x = value; this.t = ms; return value; }
    const dt = Math.max(0.001, (ms - this.t) / 1000);
    this.t = ms;
    const alpha = (cut) => 1 / (1 + 1 / (2 * Math.PI * cut * dt));
    this.dx += alpha(this.dCutoff) * ((value - this.x) / dt - this.dx);
    this.x += alpha(this.minCutoff + this.beta * Math.abs(this.dx)) * (value - this.x);
    return this.x;
  }
}

/** A shake is two hard jolts in opposite directions close together, so one bump never counts. */
export class ShakeDetector {
  constructor({ jolt = 14, windowMs = 450, coolMs = 700, holdMs = 220 } = {}) {
    Object.assign(this, { jolt, windowMs, coolMs, holdMs, last: null, firedAt: -1e9, roughAt: -1e9 });
  }
  /** Acceleration without gravity, in m/s². Returns true at the moment a shake is recognised. */
  next(x, y, z, ms) {
    if (Math.hypot(x, y, z) < this.jolt) return false;
    this.roughAt = ms;
    const prev = this.last;
    const reversed = prev && ms - prev.ms < this.windowMs && prev.x * x + prev.y * y + prev.z * z < 0;
    this.last = { x, y, z, ms };
    if (!reversed || ms - this.firedAt < this.coolMs) return false;
    this.firedAt = ms;
    return true;
  }
  /** While true, steering should hold its last value: the hand is shaking, not steering. */
  isRough(ms) { return ms - this.roughAt < this.holdMs; }
}

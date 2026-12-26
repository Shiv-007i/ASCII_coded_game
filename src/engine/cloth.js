// Moves everything that hangs on a character of the pipeline: bones called spring_<name><strip>_<number>.
// Strips of one name are woven together into a sheet. The sheet has weight, keeps its size, catches the air and lies on the body.
//   const cloth = createCloth(gltf.scene, { wind });  before any animation is played; wind: the one of wind.js, or none
//   mixer.update(dt); cloth.update(dt);             every frame, in this order
//   cloth.settle();                                   after the character was put somewhere else: hangs the cloth anew, 0.3 s in one piece
//   await cloth.settleGently();                       the same in small slices, so that a page does not freeze; no update() until it is done
//   cloth.carry();                                    turned or moved while nobody saw him: the cloth goes along as it hangs, at once
import * as THREE from 'three';

let PART = 1 / 240,
  ROUNDS = 5;
const FRAME = 1 / 60;
// For weaker computers: bigger steps and fewer corrections. Looser, and less than half the work.
export function clothCare(level) {
  PART = level > 1 ? 1 / 120 : 1 / 240;
  ROUNDS = level > 2 ? 3 : level > 1 ? 4 : 5;
}
// from bone to bone: how thick the body is there with its trousers and sleeves on
const BODY = [
  ['LeftUpLeg', 'LeftLeg', 0.135, 0.15],
  ['RightUpLeg', 'RightLeg', 0.135, 0.15],
  ['LeftLeg', 'LeftFoot', 0.15, 0.06],
  ['RightLeg', 'RightFoot', 0.15, 0.06],
  ['Hips', 'Spine2', 0.15, 0.14],
  ['LeftArm', 'LeftForeArm', 0.09, 0.09],
  ['RightArm', 'RightForeArm', 0.09, 0.09],
  ['LeftForeArm', 'LeftHand', 0.09, 0.05],
  ['RightForeArm', 'RightHand', 0.09, 0.05],
  ['sheath', 'sheathtip', 0.035, 0.03],
];
// hold: how much of its built shape the cloth remembers, at the top and at the free end. air: how strongly the wind takes it.
// wave: how high waves run down it when air streams along it. follow: how much of the body's movement it gets for free. weight: 1 is cloth,
//     less is silk
const KINDS = {
  cape: { over: 0.035, thick: 0.024, hold: [0.1, 0.0004], air: 10, wave: 5.5, follow: 0.3 },
  coat: { hold: [0.12, 0.0022], air: 8, wave: 4, follow: 0.38 },
  front: { thick: 0.02, hold: [0.13, 0.004], air: 5, wave: 1.6 },
  apron: { thick: 0.026, hold: [0.13, 0.004], air: 5, wave: 1.6 },
  // the long ends of the scarf weigh next to nothing and remember no shape
  tail: { over: 0.05, hold: [0.03, 0], air: 13, wave: 9, follow: 0.24, weight: 0.5, fastest: 7 },
  scarf: { hold: [0.05, 0.001], air: 8, wave: 3, follow: 0.3 },
  strip: { thick: 0.034, hold: [0.1, 0.002], air: 6, wave: 2, follow: 0.42 },
  sash: { thick: 0.034, hold: [0.1, 0.002], air: 6, wave: 2, follow: 0.42 },
  other: { hold: [0.1, 0.002], air: 6, wave: 2, follow: 0.42, weight: 1 },
};

// The true shape of what the cloth lies on, taken from the model: for each limb, how far the skin or the clothes on it reach from the bone,
// row by row and all the way round. Cloth between two points sags a little, so the shape is a finger thicker than the model.
const ROWS = 9,
  ROUND = 20,
  OVER = 0.014,
  LIMBS = [
    ['Hips', 'Spine'],
    ['Spine', 'Spine1'],
    ['Spine1', 'Spine2'],
    ['Spine2', 'Neck', 'LeftShoulder', 'RightShoulder'],
    ['LeftUpLeg', 'LeftLeg'],
    ['RightUpLeg', 'RightLeg'],
    ['LeftLeg', 'LeftFoot'],
    ['RightLeg', 'RightFoot'],
    ['LeftArm', 'LeftForeArm'],
    ['RightArm', 'RightForeArm'],
    ['LeftForeArm', 'LeftHand'],
    ['RightForeArm', 'RightHand'],
    ['sheath', 'sheathtip'],
  ];
function corners(root) {
  const out = [],
    v = new THREE.Vector3();
  root.traverse((m) => {
    if (!m.isSkinnedMesh) return;
    const j = m.geometry.attributes.skinIndex,
      w = m.geometry.attributes.skinWeight;
    m.updateWorldMatrix(true, false);
    for (let i = 0; i < j.count; i++) {
      let k = 0;
      for (let q = 1; q < 4; q++) if (w.getComponent(i, q) > w.getComponent(i, k)) k = q;
      const bone = m.skeleton.bones[j.getComponent(i, k)];
      if (!/^spring_/.test(bone.name)) {
        m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld);
        out.push({ bone: bone.name.replace(/^mixamorig:?/, ''), x: v.x, y: v.y, z: v.z });
      }
    }
  });
  return out;
}
function shapes(limb, list) {
  const V = () => new THREE.Vector3(),
    by = new Map();
  for (const c of list) {
    if (!by.has(c.bone)) by.set(c.bone, []);
    by.get(c.bone).push(c);
  }
  return LIMBS.filter(([a, b]) => limb[a] && limb[b])
    .map(([a, b, ...more]) => {
      const here = [a, ...more].flatMap((n) => by.get(n) ?? []);
      if (here.length < 12) return null;
      const p = V().setFromMatrixPosition(limb[a].matrixWorld),
        axis = V().setFromMatrixPosition(limb[b].matrixWorld).sub(p).normalize(),
        u = V().set(Math.abs(axis.x) > 0.8 ? 0 : 1, 0, Math.abs(axis.x) > 0.8 ? 1 : 0);
      u.addScaledVector(axis, -u.dot(axis)).normalize();
      const v = V().crossVectors(axis, u);
      const at = here.map((c) => {
          const d = V().set(c.x, c.y, c.z).sub(p),
            x = d.dot(u),
            y = d.dot(v);
          return [d.dot(axis), Math.hypot(x, y), (Math.atan2(y, x) / (Math.PI * 2) + 1) % 1];
        }),
        lo = Math.min(...at.map((c) => c[0])),
        hi = Math.max(...at.map((c) => c[0])),
        raw = new Float32Array(ROWS * ROUND),
        out = new Float32Array(ROWS * ROUND);
      for (const [h, d, turn] of at) {
        const row = Math.min(ROWS - 1, Math.floor(((h - lo) / (hi - lo)) * ROWS)),
          k = row * ROUND + (Math.floor(turn * ROUND) % ROUND);
        raw[k] = Math.max(raw[k], d);
      }
      // fields without a corner take over from their neighbours; then every field looks one step round, so nothing sticks out between two
      for (let n = 0; n < 6; n++)
        for (let r = 0; r < ROWS; r++)
          for (let c = 0; c < ROUND; c++) {
            const k = r * ROUND + c;
            if (raw[k]) continue;
            const l = raw[r * ROUND + ((c + ROUND - 1) % ROUND)],
              q = raw[r * ROUND + ((c + 1) % ROUND)],
              up = raw[Math.max(0, r - 1) * ROUND + c],
              down = raw[Math.min(ROWS - 1, r + 1) * ROUND + c],
              some = [l, q, up, down].filter(Boolean);
            if (some.length) raw[k] = some.reduce((x, y) => x + y) / some.length;
          }
      for (let r = 0; r < ROWS; r++)
        for (let c = 0; c < ROUND; c++) {
          const x = raw[r * ROUND + c],
            l = raw[r * ROUND + ((c + ROUND - 1) % ROUND)],
            q = raw[r * ROUND + ((c + 1) % ROUND)];
          out[r * ROUND + c] = Math.max(x, (l + q + x) / 3);
        }
      const turn = limb[a].getWorldQuaternion(new THREE.Quaternion()).invert();
      axis.applyQuaternion(turn);
      u.applyQuaternion(turn);
      v.applyQuaternion(turn);
      return {
        bone: limb[a],
        name: a,
        arm: /Arm/.test(a),
        lo,
        hi,
        far: Math.max(...out) + 0.08,
        table: out,
        axis,
        u,
        v,
        now: [V(), V(), V(), V()],
        was: [V(), V(), V(), V()],
        is: [V(), V(), V(), V()],
      };
    })
    .filter(Boolean);
}

export function createCloth(
  root,
  { gravity = 7.5, breeze = 1.15, follow = 0.45, kinds = {}, wind: blow = null, body = null } = {},
) {
  root.updateWorldMatrix(true, true);
  const V = () => new THREE.Vector3(),
    bones = [],
    limb = {};
  root.traverse((o) => {
    if (o.isBone) {
      const n = o.name.match(/^spring_([A-Za-z]+?)(\d*)_(\d+)$/);
      if (n) bones.push({ bone: o, name: n[1], strip: +(n[2] || 0), row: +n[3] });
      else limb[o.name.replace(/^mixamorig:?/, '')] = o;
    }
  });

  // ---------- points: the head of every bone and the free end of every strip
  const points = [],
    strips = new Map();
  const point = (at, strip, row, anchor) => {
    const p = {
      x: at.clone(),
      seen: at.clone(),
      old: at.clone(),
      rest: at.clone(),
      goal: at.clone(),
      strip,
      row,
      anchor,
      held: row === 0,
      links: 0,
    };
    points.push(p);
    return p;
  };
  for (const b of bones.sort((a, c) => a.name.localeCompare(c.name) || a.strip - c.strip || a.row - c.row)) {
    const key = `${b.name}|${b.strip}`;
    if (!strips.has(key))
      strips.set(key, {
        name: b.name,
        number: b.strip,
        bones: [],
        points: [],
        anchor: b.bone.parent,
        kind: { ...KINDS.other, ...KINDS[Object.keys(KINDS).find((k) => b.name.startsWith(k))], ...kinds[b.name] },
      });
    const s = strips.get(key);
    s.bones.push(b.bone);
    s.points.push(point(V().setFromMatrixPosition(b.bone.matrixWorld), s, b.row, s.anchor));
  }
  for (const s of strips.values()) {
    const last = s.bones.at(-1),
      before = s.bones.at(-2) ?? last;
    s.points.push(
      point(
        V()
          .set(0, before === last ? 0.15 : last.position.length(), 0)
          .applyMatrix4(last.matrixWorld),
        s,
        s.bones.length,
        s.anchor,
      ),
    );
    s.side = strips.get(`${s.name}|${s.number + 1}`);
    s.other = strips.get(`${s.name}|${s.number - 1}`);
    if (s.other) s.other.side = s;
    s.points.forEach((p, i) => {
      p.far = i / (s.points.length - 1);
      p.hold = s.kind.hold[0] + (s.kind.hold[1] - s.kind.hold[0]) * Math.sqrt(p.far);
    });
  }
  const anchors = [...new Set([...strips.values()].map((s) => s.anchor))].map((bone) => ({
    bone,
    now: bone.matrixWorld.clone(),
    was: bone.matrixWorld.clone(),
    step: new THREE.Matrix4(),
  }));
  for (const p of points) {
    p.anchor = anchors.find((a) => a.bone === p.anchor);
    p.local = p.x.clone().applyMatrix4(p.anchor.now.clone().invert());
  }

  // ---------- threads: down a strip, across to the next, and both diagonals
  const threads = [],
    thread = (a, b, give, slack = 1) => threads.push({ a, b, length: a.x.distanceTo(b.x) * slack, give });
  for (const s of strips.values())
    s.points.forEach((p, i) => {
      if (i) thread(s.points[i - 1], p, 1);
      if (i > 1) thread(s.points[i - 2], p, 0.12);
      const q = s.side?.points;
      if (!q) return;
      if (q[i]) thread(p, q[i], 0.9);
      if (q[i + 1]) thread(p, q[i + 1], 0.35);
      if (i && q[i - 1]) thread(p, q[i - 1], 0.35);
    });
  // a fold has a smallest size: woven cloth never lies flat on itself, so it cannot stay crumpled in a ball
  const folds = [];
  for (const s of strips.values())
    if (s.side || s.other)
      s.points.forEach((p, i) => {
        const fold = (b, k) => b && folds.push({ a: p, b, least: p.x.distanceTo(b.x) * k });
        fold(s.points[i + 2], 0.72);
        fold(s.side?.side?.points[i], 0.5);
      });
  // no point gets further from its strip's top than the cloth is long
  for (const s of strips.values())
    s.points.reduce((sum, p, i) => {
      if (i) sum += p.x.distanceTo(s.points[i - 1].x);
      p.reach = sum;
      s.long = sum;
      return sum;
    }, 0);
  [...new Set([...strips.values()].map((s) => s.name))].forEach((n, i) => {
    for (const s of strips.values()) if (s.name === n) s.seed = i * 1.9;
  });

  const walls = BODY.filter(([a, b]) => limb[a] && limb[b]).map(([a, b, r0, r1]) => ({
    a: limb[a],
    b: limb[b],
    r0,
    r1,
    p: V(),
    q: V(),
    p0: V(),
    q0: V(),
    pn: V(),
    qn: V(),
  }));
  const near = V(),
    along = V(),
    push = V(),
    speed = V(),
    goal = V(),
    normal = V(),
    e1 = V(),
    e2 = V(),
    air = V(),
    wind = V(),
    mean = V();
  const between = (w, x) => {
    along.subVectors(w.q, w.p);
    const t = Math.min(1, Math.max(0, push.subVectors(x, w.p).dot(along) / along.lengthSq()));
    near.copy(w.p).addScaledVector(along, t);
    return t;
  };
  const readWalls = () => {
    for (const w of walls) {
      w.p0.copy(w.pn);
      w.q0.copy(w.qn);
      w.pn.setFromMatrixPosition(w.a.matrixWorld);
      w.qn.setFromMatrixPosition(w.b.matrixWorld);
    }
  };
  readWalls();
  readWalls();
  for (const w of walls) {
    w.p.copy(w.pn);
    w.q.copy(w.qn);
  }
  // cloth that was built closer to the body than that may stay so close
  for (const p of points)
    p.room = walls.map((w) => {
      const t = between(w, p.x);
      const d = near.distanceTo(p.x),
        leg = /Leg/.test(w.a.name) && p.strip.name !== 'cape';
      return Math.min(w.r0 + (w.r1 - w.r0) * t + (leg ? 0.02 : 0), leg ? d + 0.012 : d * 0.97);
    });
  // arms only push the cape: everything else hangs too far down for them, or starts under them
  for (const p of points)
    walls.forEach((w, i) => {
      if (/Arm|Hand/.test(w.a.name) && p.strip.name !== 'cape') p.room[i] = 0;
    });

  // ---------- with a model at hand, its own shape takes the place of the tubes
  const limbs = shapes(limb, body ?? corners(root)),
    turnOf = new THREE.Quaternion(),
    rel = V();
  const readLimbs = () => {
    for (const l of limbs) {
      l.now.forEach((v, i) => l.was[i].copy(v));
      l.now[0].setFromMatrixPosition(l.bone.matrixWorld);
      l.bone.getWorldQuaternion(turnOf);
      l.now[1].copy(l.axis).applyQuaternion(turnOf);
      l.now[2].copy(l.u).applyQuaternion(turnOf);
      l.now[3].copy(l.v).applyQuaternion(turnOf);
    }
  };
  readLimbs();
  readLimbs();
  for (const l of limbs) l.now.forEach((v, i) => l.is[i].copy(v));
  // how far x lies under the surface of a limb; `rel` then points out of it
  function under(l, x, extra) {
    const [o, n, u, v] = l.is,
      dx = x.x - o.x,
      dy = x.y - o.y,
      dz = x.z - o.z,
      h = dx * n.x + dy * n.y + dz * n.z;
    if (h < l.lo - 0.02 || h > l.hi + 0.02) return 0;
    const a = dx * u.x + dy * u.y + dz * u.z,
      b = dx * v.x + dy * v.y + dz * v.z,
      dd = a * a + b * b,
      most = l.far + extra;
    if (dd > most * most || dd < 1e-10) return 0;
    const d = Math.sqrt(dd),
      row = Math.min(ROWS - 1.001, Math.max(0, ((h - l.lo) / (l.hi - l.lo)) * ROWS - 0.5)),
      c = (Math.atan2(b, a) / 6.283185307 + 1) * ROUND - 0.5,
      r0 = row | 0,
      c0 = c | 0,
      q = row - r0,
      k = c - c0,
      T = l.table,
      i = r0 * ROUND,
      e = c0 % ROUND,
      g = (c0 + 1) % ROUND;
    const reach =
      (T[i + e] * (1 - k) + T[i + g] * k) * (1 - q) + (T[i + ROUND + e] * (1 - k) + T[i + ROUND + g] * k) * q;
    if (reach <= 0.02 || reach + extra <= d) return 0;
    rel.set((dx - h * n.x) / d, (dy - h * n.y) / d, (dz - h * n.z) / d);
    return reach + extra - d;
  }
  if (limbs.length) {
    walls.length = 0;
    const reaches = (l, p) => !/Arm/.test(l.name) || /^(cape|tail|scarf)/.test(p.strip.name);
    // what was built closer than that may stay as close as it was built
    for (const p of points)
      p.near = limbs
        .filter((l) => reaches(l, p))
        .map((l) => ({
          l,
          soft: l.arm || (l.name === 'sheath' && p.strip.name.startsWith('cape')),
          extra: (p.strip.kind.over ?? 0) * p.far + (p.strip.kind.thick ?? OVER),
          less: 0,
        }))
        .map((n) => {
          n.less = Math.max(0, under(n.l, p.x, n.extra));
          return n;
        });
  }
  // the middle of every woven field is held out of the body too, and takes its four corners along
  const fields = !limbs.length
    ? []
    : [...strips.values()]
        .filter((s) => s.side)
        .flatMap((s) =>
          s.points
            .slice(1)
            .map((p, i) => ({ c: [s.points[i], p, s.side.points[i], s.side.points[i + 1]].filter(Boolean), x: V() }))
            .filter((f) => f.c.length === 4),
        );
  const middle = (f) => f.x.set(0, 0, 0).add(f.c[0].x).add(f.c[1].x).add(f.c[2].x).add(f.c[3].x).multiplyScalar(0.25);
  for (const f of fields) {
    middle(f);
    f.near = f.c[1].near.map(({ l, soft, extra }) => ({
      l,
      soft,
      extra: extra - 0.004,
      less: Math.max(0, under(l, f.x, extra - 0.004)),
    }));
  }
  function keepOut() {
    stayBehind();
    for (const p of points)
      if (!p.held)
        for (const n of p.close) {
          let d = under(n.l, p.x, n.extra) - n.less;
          if (d <= 0) continue;
          if (n.soft && backs.length) {
            aside();
            d *= 0.3;
            p.x.addScaledVector(rel, d);
            p.old.addScaledVector(rel, d);
            continue;
          }
          p.x.addScaledVector(rel, d);
          p.old.addScaledVector(rel, d * 0.85).lerp(p.x, 0.12);
          p.touched = true;
        }
    // a corner belongs to four fields: each gives its share, or together they overshoot
    for (const f of fields) {
      middle(f);
      for (const n of f.close) {
        let d = under(n.l, f.x, n.extra) - n.less;
        if (d <= 0) continue;
        if (n.soft && backs.length) {
          aside();
          d *= 0.3;
        }
        for (const p of f.c)
          if (!p.held) {
            p.x.addScaledVector(rel, d * 0.35);
            p.old.addScaledVector(rel, d * 0.35);
          }
        f.x.addScaledVector(rel, d * 0.35);
      }
    }
  }

  // a cloak belongs to the back: however fast he spins, it does not fly over the shoulder to the front (he is built looking along +z)
  const backs = limb.Spine2 ? points.filter((p) => p.strip.name.startsWith('cape') && !p.held) : [],
    chestTurn0 = limb.Spine2?.getWorldQuaternion(new THREE.Quaternion()).invert(),
    front = V();
  function stayBehind() {
    if (!backs.length) return;
    front.set(0, 0, 1).applyQuaternion(chestTurn0).applyQuaternion(limb.Spine2.getWorldQuaternion(turnOf));
    near.setFromMatrixPosition(limb.Spine2.matrixWorld);
    for (const p of backs) {
      const d = rel.subVectors(p.x, near).dot(front) - 0.03;
      if (d > 0) {
        p.x.addScaledVector(front, -d);
        p.old.addScaledVector(front, -d * 0.9);
      }
    }
  }
  // an arm pushes cloth backwards, never into the chest: caught between the two it would tremble
  const aside = () => {
    const k = rel.dot(front);
    if (k > -0.6) rel.addScaledVector(front, -0.6 - k).normalize();
  };
  // ---------- one garment over the other: how far the lower one reaches from the middle of the body, seen from above, height by height
  const STACK = ['coat', 'cape', 'tail'],
    layers = STACK.map((n) => ({
      points: points.filter((p) => p.strip.name.startsWith(n) && p.row),
      fields: fields.filter((f) => f.c[1].strip.name.startsWith(n)),
    })),
    HIGH = 12,
    WAYS = 28,
    TALL = 1.5,
    map = new Float32Array(HIGH * WAYS);
  const place = (x, o) => {
    const h = ((x.y - o.y + 1) / TALL) * HIGH,
      dx = x.x - o.x,
      dz = x.z - o.z;
    return h < 0 || h >= HIGH
      ? -1
      : (h | 0) * WAYS + (Math.floor((Math.atan2(dz, dx) / 6.283185307 + 1) * WAYS) % WAYS);
  };
  function layer() {
    const o = near.setFromMatrixPosition(limb.Hips.matrixWorld);
    map.fill(0);
    const lay = (x) => {
      const k = place(x, o);
      if (k < 0) return;
      const d = Math.hypot(x.x - o.x, x.z - o.z),
        row = k - (k % WAYS),
        c = k % WAYS;
      for (const n of [k, row + ((c + 1) % WAYS), row + ((c + WAYS - 1) % WAYS)])
        map[n] = Math.max(map[n], d - (n === k ? 0 : 0.012));
    };
    const lift = (x) => {
      const dx = x.x - o.x,
        dz = x.z - o.z,
        d = Math.hypot(dx, dz) || 1e-6,
        h = ((x.y - o.y + 1) / TALL) * HIGH - 0.5,
        w = (Math.atan2(dz, dx) / 6.283185307 + 1) * WAYS - 0.5,
        h0 = Math.floor(h),
        w0 = Math.floor(w);
      if (h0 < 0 || h0 >= HIGH - 1) return 0;
      const q = h - h0,
        k = w - w0,
        a = h0 * WAYS,
        e = w0 % WAYS,
        g = (w0 + 1) % WAYS,
        far =
          (map[a + e] * (1 - k) + map[a + g] * k) * (1 - q) + (map[a + WAYS + e] * (1 - k) + map[a + WAYS + g] * k) * q,
        more = far + 0.04 - d;
      rel.set(dx / d, 0, dz / d);
      return far && more > 0 && more < 0.3 ? Math.min(more * 0.35, 0.02) : 0;
    };
    layers.forEach((l, i) => {
      if (i) {
        for (const p of l.points) {
          const d = lift(p.x);
          if (d) {
            if (i === 1 && backs.length) aside();
            p.x.addScaledVector(rel, d);
            p.old.addScaledVector(rel, d);
          }
        }
        for (const f of l.fields) {
          const d = lift(middle(f));
          if (d && i === 1 && backs.length) aside();
          if (d)
            for (const p of f.c)
              if (!p.held) {
                p.x.addScaledVector(rel, d * 0.35);
                p.old.addScaledVector(rel, d * 0.35);
              }
        }
      }
      for (const p of l.points) lay(p.x);
      for (const f of l.fields) lay(middle(f));
    });
  }

  let clock = 0;
  const { rests, basis } = (() => {
    const r = new Map(),
      m = new THREE.Matrix4(),
      x = V(),
      y = V(),
      z = V();
    // which way a bone lies: down its strip, and across to its neighbours if it has any
    const lie = (s, i, out) => {
      y.subVectors(s.points[i + 1].seen, s.points[i].seen).normalize();
      const l = (s.other ?? s).points,
        q = (s.side ?? s).points,
        k = (w) => w[Math.min(i, w.length - 1)].seen,
        k1 = (w) => w[Math.min(i + 1, w.length - 1)].seen;
      x.subVectors(k(q), k(l)).add(z.subVectors(k1(q), k1(l)));
      if (x.lengthSq() < 1e-8) return false;
      z.crossVectors(x, y).normalize();
      x.crossVectors(y, z);
      out.setFromRotationMatrix(m.makeBasis(x, y, z));
      return true;
    };
    for (const s of strips.values())
      s.bones.forEach((b, i) => {
        const q = new THREE.Quaternion(),
          woven = lie(s, i, q),
          world = b.getWorldQuaternion(new THREE.Quaternion());
        r.set(b, {
          woven,
          turn: woven ? q.invert().multiply(world) : null,
          down: V()
            .subVectors(s.points[i + 1].x, s.points[i].x)
            .normalize(),
          world,
          inAnchor: s.anchor.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world),
        });
      });
    return { rests: r, basis: lie };
  })();

  function part(dt, share) {
    const keep = 1 - 0.6 * dt;
    for (const w of walls) {
      w.p.lerpVectors(w.p0, w.pn, share);
      w.q.lerpVectors(w.q0, w.qn, share);
    }
    for (const l of limbs) l.is.forEach((v, i) => v.lerpVectors(l.was[i], l.now[i], share));
    for (const p of points) {
      p.goal.copy(p.from).lerp(p.to, share);
      if (p.held) {
        p.old.copy(p.x);
        p.x.copy(p.goal);
        continue;
      }
      speed.subVectors(p.x, p.old).multiplyScalar(keep / dt);
      // inner friction: neighbours on a strip slow each other down. It takes the trembling away and leaves the flowing
      const up_ = p.strip.points[p.row - 1],
        low = p.strip.points[p.row + 1] ?? up_;
      mean
        .addVectors(up_.x, low.x)
        .sub(up_.old)
        .sub(low.old)
        .multiplyScalar(0.5 / dt);
      speed.lerp(mean, Math.min(0.45, 34 * dt));
      if (p.touched) {
        speed.multiplyScalar(1 - Math.min(0.5, 9 * dt));
        p.touched = false;
      }
      // air presses on the flat of the cloth, hardly on its edge; a single ribbon has no flat
      const s = p.strip,
        l = s.other?.points[p.row] ?? p,
        q = s.side?.points[p.row] ?? p,
        above = s.points[p.row - 1];
      air
        .set(
          wind.x + 0.5 * breeze * Math.sin(clock * 2.3 + p.x.z * 4 + p.x.y * 3),
          0.15 * breeze * Math.sin(clock * 3.1 + p.x.x * 5),
          wind.z + 0.5 * breeze * Math.sin(clock * 1.9 + p.x.x * 4 - p.x.y * 2),
        )
        .sub(speed);
      let drag = s.kind.air * dt;
      if (l !== q) {
        normal.crossVectors(e1.subVectors(q.x, l.x), e2.subVectors(p.x, above.x)).normalize();
        // the side it shows to the air changes smoothly, also where it twists
        p.side = (p.side ?? normal.clone()).lerp(normal, Math.min(1, 12 * dt));
        normal.copy(p.side);
        if (normal.lengthSq() > 1e-4) normal.multiplyScalar(1 / Math.max(0.35, normal.length()));
        const flat = air.dot(normal);
        speed
          .addScaledVector(normal, flat * Math.min(0.5, drag * (0.6 + 0.4 * Math.abs(flat))))
          .addScaledVector(air, drag * 0.12);
        // a flag: air that streams along the cloth sends waves down it, faster and higher the faster it streams
        const stream = Math.max(0, Math.min(7, air.length()) - 1.1); // in calm air it hangs
        speed.addScaledVector(
          normal,
          Math.sin(p.far * s.long * 7.5 - clock * 9 + s.number * 0.5 + s.seed) * stream * s.kind.wave * p.far * dt,
        );
      } else speed.addScaledVector(air, Math.min(0.5, drag * 0.5));
      speed.y -= gravity * (s.kind.weight ?? 1) * dt;
      speed.clampLength(0, s.kind.fastest ?? 16);
      p.old.copy(p.x);
      p.x.addScaledVector(speed, dt).lerp(p.goal, Math.min(0.5, p.hold * 60 * dt));
    }
    for (let round = 0; round < ROUNDS; round++) {
      for (const t of threads) {
        const a = t.a,
          b = t.b;
        push.subVectors(b.x, a.x);
        const d = push.length(),
          off = (d - t.length) * t.give;
        // cloth folds easily and stretches hardly at all
        if (d < 1e-6) continue;
        push.multiplyScalar((off * (off < 0 && t.give < 1 ? 0.25 : 1)) / d);
        if (a.held && b.held) continue;
        if (a.held) b.x.sub(push);
        else if (b.held) a.x.add(push);
        else {
          a.x.addScaledVector(push, 0.5);
          b.x.addScaledVector(push, -0.5);
        }
      }
      for (const t of folds) {
        push.subVectors(t.b.x, t.a.x);
        const d = push.length();
        if (d >= t.least || d < 1e-6) continue;
        push.multiplyScalar((t.least - d) / d);
        if (t.a.held) {
          if (!t.b.held) t.b.x.add(push);
        } else if (t.b.held) t.a.x.sub(push);
        else {
          t.a.x.addScaledVector(push, -0.5);
          t.b.x.addScaledVector(push, 0.5);
        }
      }
      for (const p of points) {
        if (p.held) continue;
        for (let i = 0; i < walls.length; i++) {
          if (!p.room[i]) continue;
          between(walls[i], p.x);
          const d = near.distanceTo(p.x);
          if (d < p.room[i] && d > 1e-6) {
            // pushed aside, not kicked: the push itself gives it hardly any speed
            e1.copy(p.x);
            p.x
              .sub(near)
              .multiplyScalar(p.room[i] / d)
              .add(near);
            p.old.addScaledVector(e1.sub(p.x), -0.85);
            // it does not slide freely over other cloth
            p.old.lerp(p.x, 0.12);
            p.touched = true;
          }
        }
        const top = p.strip.points[0].x,
          d = top.distanceTo(p.x);
        if (d > p.reach)
          p.x
            .sub(top)
            .multiplyScalar(p.reach / d)
            .add(top);
      }
      if (limbs.length && round === ROUNDS - 1) {
        stayBehind();
        layer();
        keepOut();
      }
    }
  }

  const world = new THREE.Quaternion(),
    parent = new THREE.Quaternion(),
    swing = new THREE.Quaternion(),
    inverse = new THREE.Matrix4(),
    down = V(),
    one = V().set(1, 1, 1);
  // What is shown follows what was reckoned: at once when cloth flies, slowly when it only quivers by millimetres. Seen from the body, or
  //     it would lag behind him
  function show(dt) {
    for (const p of points) {
      if (p.held || !dt) {
        p.seen.copy(p.x);
        continue;
      }
      p.seen.applyMatrix4(p.anchor.step);
      const d = p.seen.distanceTo(p.x),
        k = Math.min(1, (d / 0.05) ** 1.6 + 0.03);
      p.seen.lerp(p.x, 1 - (1 - k) ** (dt * 60));
    }
  }
  function dress() {
    for (const s of strips.values())
      s.bones.forEach((bone, i) => {
        const r = rests.get(bone);
        if (r.woven && basis(s, i, world)) world.multiply(r.turn);
        else {
          s.anchor.getWorldQuaternion(world).multiply(r.inAnchor);
          down.set(0, 1, 0).applyQuaternion(world);
          world.premultiply(
            swing.setFromUnitVectors(down, goal.subVectors(s.points[i + 1].seen, s.points[i].seen).normalize()),
          );
        }
        bone.parent.getWorldQuaternion(parent);
        bone.position.copy(s.points[i].seen).applyMatrix4(inverse.copy(bone.parent.matrixWorld).invert());
        bone.quaternion.copy(parent.invert()).multiply(world);
        bone.scale.copy(one);
        bone.updateWorldMatrix(false, false);
      });
  }

  // shoulder plates hang from the shoulder: they go where the upper arm points, but do not turn when it twists
  const chest = limb.Spine2 && {
      bone: limb.Spine2,
      back: limb.Spine2.getWorldQuaternion(new THREE.Quaternion()).invert(),
    },
    spot = (o, v) => v.setFromMatrixPosition(o.matrixWorld);
  const plates = ['Left', 'Right']
    .filter((s) => chest && limb[`plate${s}`] && limb[`${s}ForeArm`])
    .map((s) => {
      const bone = limb[`plate${s}`],
        arm = limb[`${s}Arm`],
        elbow = limb[`${s}ForeArm`],
        top = spot(arm, V());
      return {
        bone,
        arm,
        elbow,
        built: spot(elbow, V()).sub(top).normalize(),
        turn: bone.getWorldQuaternion(new THREE.Quaternion()),
        off: spot(bone, V()).sub(top),
      };
    });
  function hangPlates() {
    for (const p of plates) {
      chest.bone.getWorldQuaternion(world).multiply(chest.back);
      goal.copy(p.built).applyQuaternion(world);
      spot(p.arm, near);
      world.premultiply(swing.setFromUnitVectors(goal, spot(p.elbow, down).sub(near).normalize()));
      p.bone.position
        .copy(p.off)
        .applyQuaternion(world)
        .add(near)
        .applyMatrix4(inverse.copy(p.bone.parent.matrixWorld).invert());
      p.bone.quaternion.copy(p.bone.parent.getWorldQuaternion(parent).invert()).multiply(world).multiply(p.turn);
      p.bone.updateWorldMatrix(false, false);
    }
  }

  function frame(dt) {
    clock += dt;
    // gusts come and go
    const gust = breeze * (1 + 0.8 * Math.sin(clock * 0.7) * Math.sin(clock * 0.31 + 1));
    if (blow) {
      near.setFromMatrixPosition(root.matrixWorld);
      const g = blow.gust(near.x, near.z),
        b = blow.uniforms.uBreeze.value;
      wind.set(b.x, 0, b.y).multiplyScalar(0.5 + g * 3.2);
    } else wind.set(gust, 0, 0.45 * gust);
    readWalls();
    readLimbs();
    // only limbs that are near can be touched in this picture
    for (const q of limbs.length ? [points, fields] : [])
      for (const p of q)
        p.close = p.near.filter(({ l }) => {
          const a = rel.subVectors(p.x, l.now[0]),
            h = Math.min(l.hi, Math.max(l.lo, a.dot(l.now[1])));
          return a.addScaledVector(l.now[1], -h).lengthSq() < (l.far + 0.22) ** 2;
        });
    for (const a of anchors) {
      a.was.copy(a.now);
      a.now.copy(a.bone.matrixWorld);
      a.step.copy(a.was).invert().premultiply(a.now);
    }
    for (const p of points) {
      p.from = (p.from ?? V()).copy(p.local).applyMatrix4(p.anchor.was);
      p.to = (p.to ?? V()).copy(p.local).applyMatrix4(p.anchor.now);
      // part of the body's own movement is given to the cloth for free, or a sprint would tear it off his back
      if (!p.held) {
        const k = (p.strip.kind.follow ?? follow) * (1 - 0.6 * p.far);
        push.copy(p.x).applyMatrix4(p.anchor.step).sub(p.x).multiplyScalar(k);
        p.x.add(push);
        p.old.add(push);
      }
    }
    const parts = Math.max(2, Math.min(9, Math.round(dt / PART)));
    for (let i = 1; i <= parts; i++) part(dt / parts, i / parts);
    if (limbs.length) {
      stayBehind();
      layer();
      keepOut();
      keepOut();
    } // whatever the threads pulled back in at the very end
  }

  function hangNew() {
    root.updateWorldMatrix(true, true);
    readWalls();
    readWalls();
    readLimbs();
    readLimbs();
    for (const a of anchors) {
      a.now.copy(a.bone.matrixWorld);
      a.was.copy(a.now);
    }
    for (const p of points) p.old.copy(p.x.copy(p.local).applyMatrix4(p.anchor.now));
  }
  const hung = () => {
      hangPlates();
      show(0);
      dress();
    },
    HANG = 150;
  function settle() {
    hangNew();
    for (let i = 0; i < HANG; i++) frame(FRAME);
    hung();
  }
  async function settleGently(slice = 8) {
    hangNew();
    let begin = performance.now();
    for (let i = 0; i < HANG; i++) {
      frame(FRAME);
      if (performance.now() - begin > slice) {
        await new Promise((go) => setTimeout(go));
        begin = performance.now();
      }
    }
    hung();
  }
  function carry() {
    root.updateWorldMatrix(true, true);
    readWalls();
    readWalls();
    readLimbs();
    readLimbs();
    for (const a of anchors) {
      a.was.copy(a.now);
      a.now.copy(a.bone.matrixWorld);
      a.step.copy(a.was).invert().premultiply(a.now);
      a.was.copy(a.now);
    }
    for (const p of points) {
      p.x.applyMatrix4(p.anchor.step);
      p.old.copy(p.x);
    }
    hung();
  }

  return {
    points,
    strips,
    settle,
    settleGently,
    carry,
    update(seconds) {
      root.updateWorldMatrix(true, true);
      // put somewhere else, not walked there
      if (
        anchors.some(
          (a) => goal.setFromMatrixPosition(a.now).distanceTo(down.setFromMatrixPosition(a.bone.matrixWorld)) > 1.2,
        )
      )
        return settle();
      // after a long pause the cloth only makes up for a twentieth of a second
      if (seconds > 0) {
        frame(Math.min(seconds, 0.05));
        show(Math.min(seconds, 0.05));
      }
      hangPlates();
      dress();
    },
  };
}

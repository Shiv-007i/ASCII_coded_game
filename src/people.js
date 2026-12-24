// What people wear and how they look, as mathematics instead of pictures: patterns, faces and hair are worked out for every pixel.
// They stay sharp at any distance, need no memory, and when a pattern gets finer than a pixel it fades into its own average,
// so nothing flickers behind the curtain.
// aWear: (u, v, what, which colour). what: 0 skin, 1 to 11 a pattern, 19 plain cloth, 20 the face, 21 hair, 22 wood and other things.
export const PEOPLE = /* glsl */ `
varying vec4 vWear;
uniform vec3 uMotif[4], uIris, uIrisLow, uHair, uLip;
uniform vec4 uLook;  // gaze x, gaze y, closed 0..1, smile -1..1
uniform vec4 uMouth; // open 0..1, half width, round 0..1, lips 0..1
uniform vec4 uBrows; // raised, tilted, thick, blush
uniform vec4 uEyes;  // distance from the middle, height on the face, half width, half height
uniform vec4 uAge;   // old, lashes, moustache, chin beard
uniform float uFringe; // how much hair hangs over the forehead
varying vec3 vRight, vAhead; // where the head points

float ring(float d, float w, float aa){ return smoothstep(w + aa, w - aa, abs(d)); }
// One motif of an old Japanese cloth. p: metres on the cloth, already scaled to one repeat per unit.
float motif(int k, vec2 p, float aa){
  if (k == 1) { // seigaiha: waves behind waves
    float base = floor(p.y / .25); for (int j = 2; j >= 0; j--) { float r = base - float(j), o = .5 * mod(r, 2.), cx = floor(p.x - o + .5) + o, d = length(p - vec2(cx, r * .25)); if (d < .5) return ring(fract(d * 6.) - .5, .17, aa * 6.); } return 0.; }
  if (k == 2) { // asanoha: hemp leaves, a net of triangles with a star in each
    p *= mat2(1., 0., -.57735, 1.1547); vec2 c = floor(p), f = p - c; float up = step(1., f.x + f.y); vec3 b = up > .5 ? vec3(1. - f.y, 1. - f.x, f.x + f.y - 1.) : vec3(f.x, f.y, 1. - f.x - f.y);
    float lo = min(b.x, min(b.y, b.z)), hi = max(b.x, max(b.y, b.z)), mid = 1. - lo - hi; return max(smoothstep(.045 + aa, .045 - aa, lo), smoothstep(.05 + aa, .05 - aa, mid - lo)); }
  if (k == 3) { vec2 f = fract(p); float d = 9.; for (int i = 0; i < 4; i++) d = min(d, abs(length(f - vec2(i & 1, i >> 1)) - .7071)); return smoothstep(.05 + aa, .05 - aa, d); } // shippo: seven treasures
  if (k == 4) { vec2 s = smoothstep(-aa, aa, abs(fract(p * .5) - .5) - .25); return s.x + s.y - 2. * s.x * s.y; } // ichimatsu: checks
  if (k == 5) return max(ring(fract(p.x) - .5, .16, aa), ring(fract(p.x + .27) - .5, .035, aa)); // shima: a broad and a fine stripe
  if (k == 6) { float col = floor(p.x), x = fract(p.x) - .5, y = p.y * .5 + (mod(col, 2.) > .5 ? .5 : 0.) + abs(x) * .55; return (1. - smoothstep(.25 - aa, .25 + aa, abs(fract(y) - .5))) * smoothstep(.5, .5 - aa * 2., abs(x)); } // yagasuri: arrow feathers
  if (k == 7) { p.y *= 1.1547; vec2 a = mod(p, vec2(1., 1.732)) - vec2(.5, .866), b = mod(p + vec2(.5, .866), vec2(1., 1.732)) - vec2(.5, .866); vec2 g = dot(a, a) < dot(b, b) ? a : b; g = abs(g); float h = .5 - max(g.x, dot(g, vec2(.5, .866))); return max(smoothstep(.05 + aa, .05 - aa, h), ring(h - .2, .028, aa)); } // kikko: tortoise shell
  if (k == 8) { // sakura: blossoms blown over the cloth
    vec2 c = floor(p), f = fract(p) - .5; float v = 0.; f -= (vec2(hash(c), hash(c + 5.1)) - .5) * .5; float a = atan(f.y, f.x) + hash(c + 2.) * 6., r = length(f) / (.3 + .16 * hash(c + 9.)), w = cos(a * 5.), petal = .62 + .3 * abs(cos(a * 2.5)) - .12 * smoothstep(.93, 1., w);
    v = smoothstep(petal + aa * 3., petal - aa * 3., r); return v * (1. - .75 * smoothstep(.2 + aa * 3., .2 - aa * 3., r)) * step(.3, hash(c + 17.)); }
  if (k == 9) { float y = p.y + sin(p.x * 3.1) * .16 + sin(p.x * 1.3 + 2.) * .2; return ring(fract(y * 2.) - .5, .09, aa * 2.) * smoothstep(-.3, .3, sin(p.x * 1.7 + floor(y * 2.) * 2.3)); } // ryusui: running water
  if (k == 10) { vec2 f = abs(fract(p + vec2(0., .5 * mod(floor(p.x), 2.))) - .5); return max(smoothstep(.05 + aa, .05 - aa, f.x) * step(f.y, .2), smoothstep(.05 + aa, .05 - aa, f.y) * step(f.x, .2)); } // kasuri: small woven crosses
  vec2 f = fract(p + vec2(.5 * mod(floor(p.y), 2.), 0.)) - .5; return ring(length(f) - .22, .09, aa); // kanoko: tied and dyed dots
}

// Eyes, brows, nose and mouth. q: a drawing board of 256 by 256 over the front of the head, y downwards.
void visage(vec2 q, vec2 deep, inout vec3 c, inout float wet){
  float aa = clamp(max(fwidth(q.x), fwidth(q.y)), .15, 3.) * .75 + .15; vec3 ink = vec3(.018, .011, .016), fold = c * vec3(.62, .42, .38);
  float old = uAge.x, smile = max(uLook.w, 0.), sad = max(-uLook.w, 0.);
  for (int i = 0; i < 2; i++) {
    float s = i == 0 ? -1. : 1., w = uEyes.z, h = uEyes.w; vec2 p = q - vec2(128. + s * uEyes.x, uEyes.y); p.x *= s; p.y += p.x * (.07 + .05 * uAge.y) - sad * p.x * .1;
    float x = p.x / w, arch = max(1. - x * x, 0.), open = 1. - uLook.z, H = h * open, top = -H * pow(arch, .55) + (1. - open) * h * .42 * arch, bot = H * .8 * pow(arch, .8) * (1. - smile * .55) + (1. - open) * h * .42 * arch;
    // blush, then the shade the lid throws on the skin
    c = mix(c, c * vec3(1.12, .62, .58), uBrows.w * exp(-dot((p - vec2(9., h + 16.)) / vec2(19., 9.), (p - vec2(9., h + 16.)) / vec2(19., 9.))));
    c = mix(c, fold, .34 * smoothstep(10., 0., abs(p.y - top + 5.)) * step(abs(x), 1.15));
    float inside = smoothstep(aa, -aa, max(top - p.y, p.y - bot)) * smoothstep(1. + aa / w, 1. - aa / w, abs(x));
    if (inside > 0.) {
      vec3 e = vec3(.9, .86, .87); vec2 g = p + deep * vec2(s, 1.) - vec2(uLook.x * s * w * .3 - w * .04, h * .04 + uLook.y * h * .26), n = g / vec2(w * .63, h * .98); /* deep: the iris lies behind the lids, so it slides when you walk around */ float d = length(n), a = atan(n.y, n.x);
      vec3 iris = mix(uIris * .16, uIris, smoothstep(-.75, .25, n.y)); iris = mix(iris, uIrisLow, smoothstep(.05, .95, n.y) * .9); iris *= .84 + .3 * vnoise(vec2(a * 5., d * 2.5)); iris *= smoothstep(1.02, .78, d) * .8 + .2;
      iris = mix(iris, ink, smoothstep(.44 + aa / w * 1.4, .44 - aa / w * 1.4, length(n * vec2(1., .82))));
      e = mix(e, iris, smoothstep(1. + aa / w * 1.6, 1. - aa / w * 1.6, d)); e *= mix(.38, 1., smoothstep(top + h * .12, top + h * .62, p.y)); e += uIrisLow * .5 * smoothstep(.35, .0, length((g - vec2(0., h * .5)) / vec2(w * .55, h * .5)));
      e = mix(e, vec3(1.25), smoothstep(1. + aa / 4., 1. - aa / 4., length((g - vec2(-s * w * .24, -h * .36)) / vec2(w * .2, h * .24)))); e = mix(e, vec3(1.05), .8 * smoothstep(1. + aa / 2.5, 1. - aa / 2.5, length((g - vec2(s * w * .2, h * .42)) / vec2(w * .1, h * .1))));
      c = mix(c, e, inside); wet = inside;
    }
    // the upper lid carries the whole look; it grows thicker outwards and ends in a small wing
    float t = mix(2.1, 3.5, uAge.y) * (.55 + .6 * smoothstep(-1., 1., x)), edge = smoothstep(1.1, 1., abs(x)); c = mix(c, ink, edge * smoothstep(t + aa, t - aa, abs(p.y - top + t * .45)));
    vec2 wing = p - vec2(w * .96, top * 0. - 1.); float along = clamp(dot(wing, normalize(vec2(1., -.62))) / 10., 0., 1.); c = mix(c, ink, max(uAge.y, .35) * smoothstep(2.4 * (1. - along) + aa, 2.4 * (1. - along) - aa, length(wing - normalize(vec2(1., -.62)) * along * 10.)));
    c = mix(c, fold, .55 * smoothstep(1.05, .7, abs(x)) * ring(p.y - bot - .8, .7, aa) * step(.1, open)); c = mix(c, fold, (.4 + .3 * old) * smoothstep(1.05, .6, abs(x)) * ring(p.y - top + 6.5 + old * 1.5, .8 + old * .5, aa));
    // brow
    vec2 b = p - vec2(0., -h - 13. - uBrows.x * 7. - old * 2.); float bx = b.x / (w + 4.), line = -6.5 * (1. - bx * bx) * (1. - .4 * uAge.w) - uBrows.y * bx * 5. + sad * bx * 5.; float thick = uBrows.z * (.32 + .22 * smoothstep(1.1, -.6, bx)); c = mix(c, uHair * .8, .93 * smoothstep(1.12, .92, abs(bx)) * smoothstep(thick + aa, thick - aa, abs(b.y - line)));
    if (old > 0.) { for (int k = 0; k < 3; k++) { vec2 l = p - vec2(w + 7., -5. + float(k) * 6.); c = mix(c, fold, .5 * old * smoothstep(9., 3., abs(l.x - 3.)) * ring(l.y + l.x * (.45 - float(k) * .4), .7, aa)); }
      vec2 m = q - vec2(128. + s * 23., 197.); m.x *= s; c = mix(c, fold, .55 * old * smoothstep(20., 12., abs(m.y - 6.)) * ring(m.x - 2. - m.y * .22 + m.y * m.y * .012, .9, aa)); }
  }
  // nose: one small light on the tip, a soft shade under it
  c = mix(c, min(c * 1.28, vec3(1.)), .7 * smoothstep(1., .2, length((q - vec2(128., 189.)) / vec2(4.6, 5.5)))); c = mix(c, fold, .75 * smoothstep(1., .55, length((q - vec2(128., 200.)) / vec2(9.5, 3.4)))); for (float s = -1.; s < 2.; s += 2.) c = mix(c, fold * .6, .7 * smoothstep(1., .4, length((q - vec2(128. + s * 5.2, 198.6)) / vec2(2.8, 1.5))));
  // mouth
  vec2 m = q - vec2(128., 219.5); float W = uMouth.y * (1. - .45 * uMouth.z) * (1. + .25 * smile), mx = m.x / W, bend = (smile * 5.5 - sad * 4.) * (1. - mx * mx) - smile * 2.; float gap = uMouth.x * 10. * (1. + uMouth.z * .35) * sqrt(max(1. - mx * mx, 0.));
  float hole = smoothstep(aa, -aa, abs(m.y - bend - gap * .35) - gap) * step(.02, uMouth.x) * step(abs(mx), 1.); c = mix(c, c * mix(vec3(1.), uLip, uMouth.w), .85 * smoothstep(1.05, .75, abs(mx)) * smoothstep(5. + gap + aa, 3. + gap, abs(m.y - bend - .8 - gap * .35)));
  c = mix(c, mix(vec3(.17, .018, .02), vec3(.62, .2, .19), smoothstep(0., gap + .1, m.y - bend)), hole); c = mix(c, vec3(.85, .82, .8), hole * smoothstep(-gap * .15, -gap * .5, m.y - bend - gap * .35) * step(.35, uMouth.x));
  c = mix(c, fold * .45, (1. - hole) * smoothstep(1.02, .85, abs(mx)) * ring(m.y - bend, .75 + .35 * (1. - abs(mx)), aa)); c = mix(c, fold, .35 * smoothstep(7., 3., abs(m.x)) * ring(m.y - 9. - gap, .9, aa));
  c = mix(c, min(c * 1.35 + .03, vec3(1.)), (.3 + .5 * uMouth.w) * (1. - hole) * smoothstep(1., .3, length((m - vec2(0., 5.4 + gap)) / vec2(W * .42, 1.5)))); // wet light on the lower lip
  if (uAge.z > 0.) { float y = q.y - 210.5 - .02 * m.x * m.x + 1.2 * smoothstep(3., 0., abs(m.x)); c = mix(c, uHair, uAge.z * smoothstep(25., 20., abs(m.x)) * smoothstep(3.4 + aa, 3.4 - aa, abs(y) + max(abs(m.x) - 9., 0.) * .2) * (.75 + .5 * vnoise(q * vec2(.9, .2)))); }
  if (uAge.w > 0.) { vec2 g = q - vec2(128., 244.); c = mix(c, uHair, uAge.w * smoothstep(1.05, .9, length(g / vec2(13., 17.)) + (vnoise(q * vec2(.8, .15)) - .5) * .3) * step(-9., g.y)); }
}
// How much light falls on this spot of a face. As in hand-made anime games the edge of the shadow is designed, not computed:
// a clean line down the face, a shadow beside the nose, a triangle of light left on the far cheek, and the hair's shadow on the brow.
float facelight(vec2 q, vec3 light){
  float l = dot(light, vRight), turn = atan(abs(l), dot(light, vAhead)), s = l < 0. ? -1. : 1.; vec2 m = vec2((q.x - 128.) / 1280. * s, (128. - q.y) / 1085.);
  float d = m.x - mix(-.118, .11, smoothstep(.2, 2.3, turn)) + m.y * .1, on = smoothstep(.3, .7, turn);
  vec2 t = (m - vec2(-.043, -.047)) / vec2(.021, .02); d += .05 * exp(-dot(t, t)) * on;
  vec2 k = (m - vec2(-.03, -.012)) / vec2(.02, .016); d -= .03 * exp(-dot(k, k)) * on;
  float wide = .0165 * smoothstep(-.012, -.062, m.y) * smoothstep(-.074, -.064, m.y); d -= .12 * on * smoothstep(0., .0025, -m.x) * smoothstep(0., .003, wide + m.x);
  d -= .16 * smoothstep(-.108, -.128, m.y);
  float lock = abs(fract(m.x * 34. + .3) - .5) * 2., hair = .034 - .013 * lock - .06 * m.x * m.x / .01 * .3; d -= .2 * uFringe * smoothstep(-.002, .002, m.y - hair);
  return smoothstep(-.0045, .0045, d);
}
// Returns the colour of this spot, bends the normal along threads and strands, and says how wet or silky it is.
vec3 dressed(vec3 base, inout vec3 N, inout float silk){
  int what = int(vWear.z + .5); vec2 p = vWear.xy; vec3 c = base; if (what == 0 || what == 22) return c;
  if (what == 20) { if (vWear.w > 0.) { vec3 V = normalize(uEye - vP), up = cross(vAhead, vRight); visage(p, vec2(-dot(V, vRight), dot(V, up)) * 7., c, silk); } return c; }
  if (what == 23) return c;
  if (what == 21) { float s = p.x * 46., a = vnoise(vec2(s, p.y * 2.)), f = smoothstep(1.2, .3, fwidth(s)); vec3 across = normalize(cross(N, vec3(0., 1., .001))); N = normalize(N + across * (a - .5) * .9 * f); c *= mix(1., .72 + .5 * a, f); silk = .8 * f + .2; return c; }
  float aa = max(fwidth(p.x), fwidth(p.y)); vec2 w = p * 520.; float fine = smoothstep(.0032, .0008, aa); N = normalize(N + normalize(cross(N, vec3(0., 1., .001))) * sin(w.x) * .09 * fine + vec3(0., 1., 0.) * sin(w.y) * .07 * fine); c *= 1. - .1 * fine * (.5 + .5 * sin(w.x) * sin(w.y));
  if (what < 19) { float size = what == 8 ? 6.5 : what == 9 ? 6. : what == 5 ? 13. : what == 6 ? 15. : what == 10 ? 17. : what == 11 ? 24. : what == 2 ? 13. : what == 4 ? 17. : 11.; float q = aa * size, v = motif(what, p * size, q * .6); v = mix(v, .34, smoothstep(.22, .75, q)); int k = int(vWear.w + .5); c = mix(c, uMotif[k], v * .88); silk = .25 + v * .45; }
  return c;
}`;

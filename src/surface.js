import * as THREE from 'three';

// One set of uniforms and one lighting function shared by everything in the hidden world.
// Output: rgb = light, a = what this is (see ID in kit.js), so the curtain knows what it looks at.
const V3 = () => new THREE.Vector3();
export const U = {
  uTime: { value: 0 }, uWind: { value: 1 }, uGust: { value: 0 },
  uSunDir: { value: V3() }, uSun: { value: V3() }, uSky: { value: V3() }, uBounce: { value: V3() },
  uFog: { value: V3() }, uZenith: { value: V3() }, uVoid: { value: V3() }, uRim: { value: V3() },
  uFogDensity: { value: 0.01 }, uLantern: { value: 0 }, uDisc: { value: 0.1 },
  uLights: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, -999, 0, 0)) },
  uShadow: { value: null }, uShadowMatrix: { value: new THREE.Matrix4() }, uShadowHim: { value: null }, uShadowHimMatrix: { value: new THREE.Matrix4() }, uShadowPass: { value: 0 },
  // The two fighters, and the light they throw on the letters.
  uHero: { value: V3() }, uRival: { value: new THREE.Vector3(0, -999, 0) }, uHeroFire: { value: new THREE.Vector3(1, 0.62, 0.27).multiplyScalar(0.42) }, uRivalFire: { value: V3() }, uEye: { value: V3() },
  uTrail: { value: Array.from({ length: 10 }, () => new THREE.Vector4(0, -999, 0, 0)) },
  uSpirit: { value: 1 }, // 1 behind the curtain, 0 without it
  uMap: { value: null }, uDepth: { value: null }, uScreen: { value: new THREE.Vector2() },
  uShock: { value: new THREE.Vector4() }, // x, z, radius, strength of a blow against the ground
};

export const COMMON = /* glsl */ `
uniform float uTime, uWind, uGust, uFogDensity, uLantern, uShadowPass;
uniform vec3 uSunDir, uSun, uSky, uBounce, uFog, uVoid, uRim, uHero, uRival, uEye;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y);
}
// Wide waves rolling across the land: calm between, strong inside. uGust is the travelled distance.
float gust(vec2 p){
  vec2 q = p - vec2(.83, .55) * uGust;
  return smoothstep(.3, .75, vnoise(q * .055) * .7 + vnoise(q * .16 + 9.) * .3) * uWind;
}`;

export const LIGHTING = /* glsl */ `
uniform vec4 uLights[8];
uniform sampler2D uShadow, uShadowHim; // the land, which stands still, and the samurai
uniform mat4 uShadowMatrix, uShadowHimMatrix;
float shadowAt(vec3 P, vec3 N){
  vec4 at = vec4(P + N * .05, 1.); vec3 s = (uShadowMatrix * at).xyz, h = (uShadowHimMatrix * at).xyz;
  float a = hash(gl_FragCoord.xy) * 3.14, land = 1., him = 1.; vec2 o = vec2(cos(a), sin(a));
  if (all(greaterThan(s, vec3(0.))) && all(lessThan(s, vec3(1.)))) {
    vec2 e = smoothstep(vec2(.5), vec2(.4), abs(s.xy - .5)), w = o * 1.1 / 2048.;
    land = mix(1., step(s.z - .0005, texture2D(uShadow, s.xy + w).r) * .5 + step(s.z - .0005, texture2D(uShadow, s.xy - w).r) * .5, e.x * e.y);
  }
  if (all(greaterThan(h, vec3(0.))) && all(lessThan(h, vec3(1.)))) { vec2 w = o * 1.2 / 768.; him = step(h.z - .0005, texture2D(uShadowHim, h.xy + w).r) * .5 + step(h.z - .0005, texture2D(uShadowHim, h.xy - w).r) * .5; }
  return min(land, him);
}
vec3 shade(vec3 albedo, vec3 N, vec3 P, float wrap, float through, float rim){
  vec3 V = normalize(uEye - P);
  float nl = dot(N, uSunDir);
  float sh = shadowAt(P, N);
  vec3 light = uSun * sh * max((nl + wrap) / (1. + wrap), 0.);
  light += mix(uBounce, uSky, N.y * .5 + .5);
  // Sun shining through leaves and blades towards the camera.
  light += uSun * sh * through * pow(max(dot(-V, uSunDir), 0.), 3.);
  for (int i = 0; i < 8; i++) {
    vec3 d = uLights[i].xyz - P;
    float r2 = dot(d, d);
    light += vec3(1., .5, .17) * uLantern * uLights[i].w * (.35 + .65 * max(dot(N, d) / sqrt(r2 + .01), 0.)) * 5. / (1. + r2 * .55);
  }
  float edge = pow(clamp(1. - dot(N, V), 0., 1.), 3.6);
  return albedo * light + uRim * edge * rim * mix(.45, 1., sh);
}
// Mist by distance, then the world dissolving into emptiness far from the heart.
vec3 atmosphere(vec3 c, vec3 P){
  float d = distance(P, uEye);
  float f = 1. - exp(-pow(d * uFogDensity, 1.5));
  f *= mix(1., .55, smoothstep(0., 14., P.y));
  c = mix(c, uFog, f);
  // Emptiness is dark underfoot, but reads as mist from afar.
  vec3 empty = mix(uVoid, uFog, .75 * smoothstep(25., 120., d));
  return mix(c, empty, smoothstep(74., 146., length(P.xz)));
}
// Anything standing between the camera and a fighter dissolves instead of hiding him.
bool covers(vec3 P, vec3 who){
  vec3 a = who + vec3(0., 1.1, 0.) - uEye;
  float len = length(a); a /= len;
  float t = dot(P - uEye, a);
  if (t > len - .9) return false;
  float r = length(P - uEye - a * max(t, 0.));
  return r < mix(.75, 1.5, hash(floor(gl_FragCoord.xy * .5)));
}
bool hides(vec3 P){
  if (uShadowPass > .5) return false;
  if (distance(P, uEye) < mix(1.1, 2.8, hash(floor(gl_FragCoord.xy * .5) + 5.))) return true;
  return covers(P, uHero) || (uRival.y > -900. && covers(P, uRival));
}`;

// pattern: a texture painted onto the colour (see fabric.js). Its gold glows behind the curtain.
// own: { uAura, uHit }, what belongs to one fighter only.
const NOBODY = { uAura: { value: new THREE.Vector4() }, uHit: { value: 0 } };
export const makeSurface = (pattern, own = NOBODY) => new THREE.ShaderMaterial({
  uniforms: { ...U, ...own, ...(pattern && { uPattern: { value: pattern } }) },
  defines: pattern ? { PATTERN: 1 } : {},
  vertexColors: true,
  side: THREE.DoubleSide,
  vertexShader: COMMON + /* glsl */ `
    attribute vec3 aMat;
    varying vec3 vCol, vN, vP; varying vec2 vMat;
    #ifdef PATTERN
      varying vec2 vUv;
    #endif
    void main(){
      #ifdef PATTERN
        vUv = uv;
      #endif
      vec4 p = vec4(position, 1.); vec3 n = normal;
      #ifdef USE_INSTANCING
        p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
      #endif
      vec4 w = modelMatrix * p;
      float g = aMat.z > 0. ? gust(w.xz) : 0.;
      w.xz += vec2(.83, .55) * aMat.z * (.12 + g * 1.05 + sin(uTime * 2.1 + w.x * .6 + w.z * .4) * .16 * (.2 + g));
      // Whole trees lean together with their leaves.
      if (aMat.x == 4. || aMat.x == 5.) w.xz += vec2(.83, .55) * position.y * position.y * .0055 * (.25 + gust(w.xz) + .12 * sin(uTime * 1.1 + w.x));
      vCol = color * (1. + g * .25); vN = mat3(modelMatrix) * n; vN /= max(length(vN), 1e-4); vP = w.xyz; vMat = aMat.xy;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: COMMON + LIGHTING + /* glsl */ `
    uniform vec3 uZenith;
    varying vec3 vCol, vN, vP; varying vec2 vMat;
    uniform float uSpirit, uHit; uniform vec4 uAura; // colour and strength
    #ifdef PATTERN
      uniform sampler2D uPattern; varying vec2 vUv;
    #endif
    void main(){
      vec3 dye = vCol; float thread = 0.; // thread: how much of this spot is gold embroidery
      #ifdef PATTERN
        vec4 art = texture2D(uPattern, vUv); dye = mix(vCol, art.rgb, art.a);
        thread = art.a * smoothstep(.45, .85, art.r) * max(smoothstep(.2, .5, art.r - art.b), smoothstep(.2, .4, art.b - art.r) * .8); // gold, or ice
      #endif
      float id = floor(vMat.x + .5);
      bool hero = vMat.x > 9.5 && vMat.x < 11.5, leaf = id == 4.;
      if (!hero && hides(vP)) discard;
      // Normals can cancel out to nothing on thin parts; normalising zero would give NaN.
      vec3 N = normalize(vN + vec3(0., 1e-4, 0.));
      if (!gl_FrontFacing && !leaf) N = -N;
      vec3 c = shade(dye, N, vP, leaf ? .5 : .15, leaf ? .9 : hero ? .25 : 0., id == 11. ? .12 : hero ? .5 : id == 7. ? .45 : .1);
      // The samurai carries his own soft light, so he never sinks into the dark.
      if (hero) c += dye * (uRim * .62 + uSky * 1.4) * (.3 + .7 * max(dot(N, normalize(uEye - vP)), 0.)) * (id == 11. ? 1.5 : 1.) * (1. - uSpirit);
      // Behind the curtain he is lit like a painting: moonlight from one side, fire from the other, silk that shines.
      if (hero && uSpirit > 0.) {
        vec3 V = normalize(uEye - vP), side = normalize(cross(vec3(0., 1., 0.), V)), M = N;
        #ifdef PATTERN
          // Woven cloth: fine threads catch the light one by one.
          vec2 weave = vUv * vec2(230., 260.); M = normalize(N + side * sin(weave.x) * .045 + vec3(0., 1., 0.) * sin(weave.y) * .045);
        #endif
        vec3 moon = normalize(side * -.75 + vec3(0., .75, 0.) + V * .55), fire = normalize(side * .85 + vec3(0., .1, 0.) + V * .35);
        float soft = pow(max(dot(N, moon) * .5 + .5, 0.), 2.2), warm = pow(max(dot(N, fire) * .5 + .5, 0.), 3.);
        vec3 lit = dye * (vec3(.62, .78, 1.25) * soft * .95 + vec3(1.5, .72, .3) * warm * .75 + vec3(.05, .06, .11));
        float shine = pow(max(dot(M, normalize(moon + V)), 0.), 22.), glint = pow(max(dot(M, normalize(fire + V)), 0.), 34.);
        lit += (vec3(.5, .62, .95) * shine + vec3(1., .55, .22) * glint) * mix(.16, 1.5, thread) * mix(vec3(1.), dye * 2., thread);
        float rim = pow(1. - max(dot(N, V), 0.), 4.);
        lit += rim * mix(mix(vec3(.25, .6, 1.25), vec3(1.4, .6, .2), smoothstep(-.4, .4, dot(N, side))), uAura.rgb * 1.3, min(uAura.w, 1.)) * (id == 11. ? .5 : 1.25);
        for (int i = 0; i < 8; i++) { vec3 d = uLights[i].xyz - vP; float r2 = dot(d, d); lit += dye * vec3(1., .55, .2) * uLights[i].w * max(dot(N, d) / sqrt(r2 + .01), 0.) * 7. / (1. + r2 * .4); }
        lit += dye * thread * 1.15; // the gold glows by itself
        c = mix(c, lit * 1.22 + dye * vec3(.03, .035, .06), uSpirit);
      }
      // In a duel each fighter glows in his own colour, and flashes when he is struck.
      if (hero) { float edge = 1. - max(dot(N, normalize(uEye - vP)), 0.); c += uAura.rgb * uAura.w * edge * edge * edge * .6 + mix(vec3(1.), uAura.rgb, .3) * uHit * (.5 + edge); }
      c += vCol * vMat.y * mix(.5, 2.6, clamp(uLantern, 0., 1.));
      if (id == 12.) { // polished metal: mirrors sky, ground and sun
        vec3 R = reflect(normalize(vP - uEye), N);
        vec3 env = mix(mix(uFog, uZenith, smoothstep(0., .6, R.y)), uFog * .18, smoothstep(.05, -.25, R.y));
        c = vCol * (c * .25 + env * 1.1) + uSun * (pow(max(dot(R, uSunDir), 0.), 90.) * 3. + pow(max(dot(R, uSunDir), 0.), 8.) * .25);
      }
      if (!hero) c = atmosphere(c, vP);
      gl_FragColor = vec4(c, id);
    }`,
});
export const surface = makeSurface();

// Golden hour: the sun is low but not gone. Warm light from behind, cool blue left in the sky above.
const c = (hex, k = 1) => { const q = new THREE.Color(hex); return new THREE.Vector3(q.r * k, q.g * k, q.b * k); };
for (const [k, v] of Object.entries({
  uSunDir: new THREE.Vector3(0.25, 0.25, -1).normalize(), uSun: c('#ffb765', 2.9), uSky: c('#8f93b8', 0.42), uBounce: c('#a8602e', 0.3),
  uFog: c('#f29a4a', 0.6), uZenith: c('#3f5f92', 0.5), uVoid: c('#120a07'), uRim: c('#ffdca6', 1.5),
  uFogDensity: 0.0062, uLantern: 0.62, uDisc: 0.07,
})) U[k].value = v;

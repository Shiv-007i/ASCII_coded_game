import * as THREE from 'three';

// One set of uniforms and one lighting function shared by everything in the hidden world.
// Output: rgb = light, a = what this is (see ID in kit.js), so the curtain knows what it looks at.
const V3 = () => new THREE.Vector3();
export const U = {
  uTime: { value: 0 }, uWind: { value: 1 }, uGust: { value: 0 },
  uSunDir: { value: V3() }, uSun: { value: V3() }, uSky: { value: V3() }, uBounce: { value: V3() },
  uFog: { value: V3() }, uZenith: { value: V3() }, uVoid: { value: V3() }, uRim: { value: V3() },
  uFogDensity: { value: 0.01 }, uLantern: { value: 0 }, uDisc: { value: 0.1 }, uStars: { value: 0 },
  uLights: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, -999, 0, 0)) },
  uShadow: { value: null }, uShadowMatrix: { value: new THREE.Matrix4() }, uShadowPass: { value: 0 },
  uHero: { value: V3() }, uEye: { value: V3() },
  uTrail: { value: Array.from({ length: 10 }, () => new THREE.Vector4(0, -999, 0, 0)) },
  uMap: { value: null },
};

export const COMMON = /* glsl */ `
uniform float uTime, uWind, uGust, uFogDensity, uLantern, uShadowPass;
uniform vec3 uSunDir, uSun, uSky, uBounce, uFog, uVoid, uRim, uHero, uEye;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y);
}
// Wide waves rolling across the land: calm between, strong inside. uGust is the travelled distance.
float gust(vec2 p){
  vec2 q = p - vec2(.83, .55) * uGust;
  return smoothstep(.38, .85, vnoise(q * .055) * .7 + vnoise(q * .16 + 9.) * .3) * uWind;
}`;

export const LIGHTING = /* glsl */ `
uniform vec4 uLights[8];
uniform sampler2D uShadow;
uniform mat4 uShadowMatrix;
float shadowAt(vec3 P, vec3 N){
  vec3 s = (uShadowMatrix * vec4(P + N * .09, 1.)).xyz;
  if (any(lessThan(s, vec3(0.))) || any(greaterThan(s, vec3(1.)))) return 1.;
  float lit = 0.;
  for (int i = 0; i < 4; i++) {
    float a = (float(i) + hash(gl_FragCoord.xy)) * 1.571;
    vec2 o = vec2(cos(a), sin(a)) * (.6 + float(i) * .5) / 2048.;
    lit += step(s.z - .0016, texture2D(uShadow, s.xy + o).r);
  }
  vec2 e = smoothstep(vec2(.5), vec2(.4), abs(s.xy - .5));
  return mix(1., lit * .25, e.x * e.y);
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
    float flick = .9 + .1 * sin(uTime * (7. + float(i)) + float(i) * 4.);
    light += vec3(1., .5, .17) * uLantern * flick * uLights[i].w * (.35 + .65 * max(dot(N, d) / sqrt(r2 + .01), 0.)) * 5. / (1. + r2 * .55);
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
// Anything standing between the camera and the samurai dissolves instead of hiding him.
bool hides(vec3 P){
  if (uShadowPass > .5) return false;
  if (distance(P, uEye) < mix(1.1, 2.8, hash(floor(gl_FragCoord.xy * .5) + 5.))) return true;
  vec3 a = uHero + vec3(0., 1.1, 0.) - uEye;
  float len = length(a); a /= len;
  float t = dot(P - uEye, a);
  if (t > len - .9) return false;
  float r = length(P - uEye - a * max(t, 0.));
  return r < mix(.75, 1.5, hash(floor(gl_FragCoord.xy * .5)));
}`;

export const surface = new THREE.ShaderMaterial({
  uniforms: U,
  vertexColors: true,
  side: THREE.DoubleSide,
  vertexShader: COMMON + /* glsl */ `
    attribute vec3 aMat;
    varying vec3 vCol, vN, vP; varying vec2 vMat;
    void main(){
      vec4 p = vec4(position, 1.); vec3 n = normal;
      #ifdef USE_INSTANCING
        p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
      #endif
      vec4 w = modelMatrix * p;
      float g = aMat.z > 0. ? gust(w.xz) : 0.;
      w.xz += vec2(.83, .55) * aMat.z * (g * .55 + sin(uTime * 1.7 + w.x * .6 + w.z * .4) * .05 * (.3 + g));
      vCol = color * (1. + g * .25); vN = mat3(modelMatrix) * n; vN /= max(length(vN), 1e-4); vP = w.xyz; vMat = aMat.xy;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: COMMON + LIGHTING + /* glsl */ `
    varying vec3 vCol, vN, vP; varying vec2 vMat;
    void main(){
      float id = floor(vMat.x + .5);
      bool hero = id > 9.5 && id < 12.5, leaf = id == 4.;
      if (!hero && hides(vP)) discard;
      // Normals can cancel out to nothing on thin parts; normalising zero would give NaN.
      vec3 N = normalize(vN + vec3(0., 1e-4, 0.));
      if (!gl_FrontFacing && !leaf) N = -N;
      vec3 c = shade(vCol, N, vP, leaf ? .5 : .15, leaf ? .9 : hero ? .25 : 0., id == 11. ? .12 : hero ? .75 : id == 7. ? .45 : .1);
      // The samurai carries his own soft light, so he never sinks into the dark.
      if (hero) c += vCol * (uRim * .62 + uSky * 1.4) * (.3 + .7 * max(dot(N, normalize(uEye - vP)), 0.)) * (id == 11. ? 1.5 : 1.);
      c += vCol * vMat.y * mix(.5, 2.6, clamp(uLantern, 0., 1.));
      if (!hero) c = atmosphere(c, vP);
      gl_FragColor = vec4(c, id);
    }`,
});

// Day, evening and night. Every value is blended, so any moment in between also works.
const c = (hex, k = 1) => { const q = new THREE.Color(hex); return [q.r * k, q.g * k, q.b * k]; };
const dir = (x, y, z) => new THREE.Vector3(x, y, z).normalize().toArray();
export const TIMES = {
  day: {
    uSunDir: dir(-0.55, 0.62, -0.4), uSun: c('#fff1d6', 1.25), uSky: c('#cfdbe0', 0.62), uBounce: c('#b8a688', 0.4),
    uFog: c('#ece4d3'), uZenith: c('#d9d8cf'), uVoid: c('#eee6d6'), uRim: c('#ffffff', 0.1),
    uFogDensity: 0.0125, uLantern: 0.12, uDisc: 0.045, uStars: 0, paper: 1, exposure: 1,
  },
  evening: {
    uSunDir: dir(0.2, 0.185, -1), uSun: c('#ff9140', 2.5), uSky: c('#7a5566', 0.34), uBounce: c('#5a2c1c', 0.2),
    uFog: c('#a2491d', 0.5), uZenith: c('#1a0d14', 0.5), uVoid: [0, 0, 0], uRim: c('#ffb273', 1.7),
    uFogDensity: 0.0088, uLantern: 0.75, uDisc: 0.105, uStars: 0, paper: 0, exposure: 1,
  },
  night: {
    uSunDir: dir(-0.42, 0.5, -0.8), uSun: c('#7fa2d8', 0.34), uSky: c('#2b3d63', 0.16), uBounce: c('#101828', 0.1),
    uFog: c('#101b30', 0.55), uZenith: c('#04060c', 0.5), uVoid: [0, 0, 0], uRim: c('#a9c8ff', 0.95),
    uFogDensity: 0.0105, uLantern: 1.35, uDisc: 0.05, uStars: 1, paper: 0, exposure: 1,
  },
};

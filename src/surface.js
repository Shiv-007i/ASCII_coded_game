import * as THREE from 'three';
import { PEOPLE } from './people.js';
import { LAKE } from './world/terrain.js';

// One set of uniforms and one lighting function shared by everything in the hidden world.
// Output: rgb = light, a = what this is (see ID in kit.js), so the curtain knows what it looks at.
const V3 = () => new THREE.Vector3();
export const U = {
  uTime: { value: 0 }, uWind: { value: 1 }, uGust: { value: 0 },
  uSunDir: { value: V3() }, uSun: { value: V3() }, uSky: { value: V3() }, uBounce: { value: V3() },
  uFog: { value: V3() }, uZenith: { value: V3() }, uVoid: { value: V3() }, uRim: { value: V3() },
  uLake: { value: LAKE ? 1 : 0 }, // 1: the night lake of the duel, 0: the old land at dusk
  uStill: { value: 0 }, // 1 during a film shot: nothing dissolves in front of the camera
  uTruth: { value: 0 }, // 1: the Clear Eye is open. No roofs, no lanterns, ten years of snow
  uWinter: { value: 0 }, // 1: the snowy road before the village
  uRuin: { value: 0 }, // 1: ten years have come over the houses. Roofs broken, wood grey, moss
  uOut: { value: 0 }, // 0..1: how many lanterns have gone out, one by one
  uFogDensity: { value: 0.01 }, uLantern: { value: 0 }, uDisc: { value: 0.1 },
  uLights: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, -999, 0, 0)) },
  uShadow: { value: null }, uShadowMatrix: { value: new THREE.Matrix4() }, uShadowHim: { value: null }, uShadowHimMatrix: { value: new THREE.Matrix4() }, uShadowPass: { value: 0 },
  // The two fighters, and the light they throw on the letters.
  uHero: { value: V3() }, uRival: { value: new THREE.Vector3(0, -999, 0) }, uHeroFire: { value: new THREE.Vector3(1, 0.62, 0.27).multiplyScalar(0.42) }, uRivalFire: { value: V3() }, uEye: { value: V3() },
  uTrail: { value: Array.from({ length: 10 }, () => new THREE.Vector4(0, -999, 0, 0)) },
  uCrisp: { value: 0 }, // 1 while the characters are drawn a second time, in full sharpness
  uSpirit: { value: 1 }, // 1 behind the curtain, 0 without it
  uMap: { value: null }, uDepth: { value: null }, uScreen: { value: new THREE.Vector2() },
  uShock: { value: new THREE.Vector4() }, // x, z, radius, strength of a blow against the ground
};

export const COMMON = /* glsl */ `
uniform float uTime, uWind, uGust, uFogDensity, uLantern, uShadowPass, uWinter;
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
// The colour of a field of grass seen as a whole. The far blades and the ground between them share it.
vec3 turf(vec2 p){ return mix(vec3(.115, .118, .042), vec3(.19, .16, .062), smoothstep(.28, .74, vnoise(p * .042 + 2.3))) * mix(.9, 1.1, vnoise(p * .35)); }
uniform vec4 uLights[8]; uniform float uStill;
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
  return mix(c, empty, smoothstep(74., 146., length(P.xz)) * (1. - uWinter));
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
  if (uShadowPass > .5 || uStill > .5) return false;
  if (distance(P, uEye) < mix(1.1, 2.8, hash(floor(gl_FragCoord.xy * .5) + 5.))) return true;
  return covers(P, uHero) || (uRival.y > -900. && covers(P, uRival));
}`;

// pattern: a texture painted onto the colour (see fabric.js). Its gold glows behind the curtain.
// own: { uAura, uHit }, what belongs to one fighter only.
const NOBODY = { uAura: { value: new THREE.Vector4() }, uHit: { value: 0 } };
// Characters are drawn like anime: light falls in steps, metal reflects a painted sky, cloth lets the sun through, a bright rim
// and a dark contour. solid: the body, whose aMat.z means metal instead of wind.
// people: clothes, faces and hair come from people.js. picture: the pattern is the whole look of a finished model (bark, leaves with holes).
export const makeSurface = (pattern, own = NOBODY, solid = false, people = false, picture = false) => new THREE.ShaderMaterial({
  uniforms: { ...U, ...own, ...(pattern && { uPattern: { value: pattern } }) },
  defines: { ...(pattern && { PATTERN: 1 }), ...(solid && { SOLID: 1 }), ...(people && { PEOPLE: 1 }), ...(picture && { PICTURE: 1 }) },
  vertexColors: true,
  side: THREE.DoubleSide,
  vertexShader: COMMON + /* glsl */ `
    attribute vec3 aMat; uniform float uRuin;
    varying vec3 vCol, vN, vP; varying vec3 vMat;
    #ifdef PATTERN
      varying vec2 vUv;
    #endif
    #ifdef PEOPLE
      attribute vec4 aWear; varying vec4 vWear; varying vec3 vRight, vAhead; uniform vec4 uLook;
    #endif
    #include <skinning_pars_vertex>
    void main(){
      #ifdef PEOPLE
        vWear = aWear;
      #endif
      #ifdef PATTERN
        vUv = uv;
      #endif
      vec4 p = vec4(position, 1.); vec3 n = normal;
      #ifdef PEOPLE
        if (aWear.z == 23.) p.y -= aWear.x * uLook.z; // lashes go down with the lid
      #endif
      #ifdef USE_INSTANCING
        p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
      #endif
      #ifdef USE_SKINNING
        mat4 bones = skinWeight.x * getBoneMatrix(skinIndex.x) + skinWeight.y * getBoneMatrix(skinIndex.y) + skinWeight.z * getBoneMatrix(skinIndex.z) + skinWeight.w * getBoneMatrix(skinIndex.w);
        bones = bindMatrixInverse * bones * bindMatrix; p = bones * p; n = mat3(bones) * n;
      #endif
      #ifdef PEOPLE
        mat3 pose = mat3(modelMatrix);
        #ifdef USE_SKINNING
          pose = pose * mat3(bones);
        #endif
        vRight = normalize(pose * vec3(1., 0., 0.)); vAhead = normalize(pose * vec3(0., 0., 1.));
      #endif
      vec4 w = modelMatrix * p;
      #if !defined(USE_SKINNING) && !defined(USE_INSTANCING)
        if (uRuin > 0. && (aMat.x == 6. || aMat.x == 7. || aMat.x == 9.)) { float sag = smoothstep(2.2, 6.5, w.y - 1.); w.y -= uRuin * sag * (.35 + 1.5 * vnoise(w.xz * .16)); w.xz += uRuin * sag * (vec2(vnoise(w.xz * .11 + 5.), vnoise(w.xz * .11 + 9.)) - .5) * 1.1; } // roofs sink
      #endif
      #ifdef SOLID
        float g = 0.;
      #else
      float g = aMat.z > 0. ? gust(w.xz) : 0.;
      w.xz += vec2(.83, .55) * aMat.z * (.12 + g * 1.05 + sin(uTime * 2.1 + w.x * .6 + w.z * .4) * .16 * (.2 + g));
      #endif
      // Whole trees lean together with their leaves.
      if (aMat.x == 4. || aMat.x == 5.) w.xz += vec2(.83, .55) * position.y * position.y * .0055 * (.25 + gust(w.xz) + .12 * sin(uTime * 1.1 + w.x));
      vec3 paint = color;
      #ifdef USE_INSTANCING_COLOR
        if (aMat.x == 4. && instanceColor.r + instanceColor.g > 0.) paint = instanceColor * dot(color, vec3(.3, .59, .11)) * 2.4; // the same tree in another colour
      #endif
      vCol = paint * (1. + g * .25); vN = mat3(modelMatrix) * n; vN /= max(length(vN), 1e-4); vP = w.xyz; vMat = aMat;
      #ifdef USE_INSTANCING_COLOR
        if (aMat.x == 4.) vMat.y = max(vMat.y, dot(instanceColor, vec3(.3, .59, .11)) * .1); // pale leaves keep a little of the last light
      #endif
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: COMMON + LIGHTING + /* glsl */ `
    uniform vec3 uZenith;
    varying vec3 vCol, vN, vP; varying vec3 vMat;
    uniform float uSpirit, uHit, uCrisp; uniform sampler2D uDepth; uniform vec2 uScreen; uniform vec4 uAura; // colour and strength
    #ifdef PATTERN
      uniform sampler2D uPattern; varying vec2 vUv;
    #endif
    uniform float uFade, uTruth, uRuin, uOut;
    #ifdef PEOPLE
      ${PEOPLE}
    #endif
    void main(){
      vec3 dye = vCol; float thread = 0.; // thread: how much of this spot is gold embroidery
      #ifdef PATTERN
        vec4 art = texture2D(uPattern, vUv);
        #ifdef PICTURE
          if (vMat.x == 4. && art.a < .45) discard; dye = vCol * art.rgb; art.a = 0.; if (vMat.x > 9.5 && vMat.x < 11.5) { float top = max(art.r, art.b), dull = min(min(art.r, art.g), art.b); thread = smoothstep(.45, .85, (top - dull) / max(top, .05)) * smoothstep(.12, .5, top) * .55; } // burning and frozen hems glow
        #else
          dye = mix(vCol, art.rgb, art.a);
        #endif
        thread = art.a * smoothstep(.45, .85, art.r) * max(smoothstep(.2, .5, art.r - art.b), smoothstep(.2, .4, art.b - art.r) * .8); // gold, or ice
      #endif
      float id = floor(vMat.x + .5);
      bool hero = vMat.x > 9.5 && vMat.x < 11.5, leaf = id == 4.;
      if (!hero && hides(vP)) discard;
      if (uRuin > 0. && leaf) { if (vnoise(vP.xz * 2.6 + vP.y * 3.1) > 1. - .9 * uRuin) discard; dye = mix(dye, vec3(dot(dye, vec3(.3, .59, .11))) * vec3(.62, .55, .46), uRuin * .9); } // the blossoms are gone
      // Time breaks a house from the top: big holes in roofs, bites out of walls, and the wood around them black.
      if (uRuin > 0. && !hero && (id == 6. || id == 7. || id == 9.)) {
        float up = vP.y - 1., n = vnoise(vP.xz * .42 + 3.7) * .62 + vnoise(vP.xz * 1.9 + vP.y * 1.3) * .28 + vnoise(vP.xy * 6.) * .1, lost = uRuin * (id == 7. ? .56 : id == 9. ? .62 : .43) * smoothstep(1.1, id == 9. ? 1.6 : 3.6, up);
        if (n < lost) discard;
        float worn = dot(dye, vec3(.3, .59, .11)); dye = mix(dye, vec3(worn) * vec3(.72, .74, .78) * .8, uRuin * .82); dye *= mix(1., .28, uRuin * smoothstep(.09, .0, n - lost) * step(.001, lost));
        dye = mix(dye, vec3(.1, .13, .07), uRuin * .6 * smoothstep(.45, .8, normalize(vN).y) * smoothstep(.45, .6, vnoise(vP.xz * 1.4)));
      }
      if (uTruth > .5 && (id == 7. || (id == 9. && vMat.y > .05))) discard;
      float gone = 1.; if (uFade > 0.) { gone = vnoise(vP.xz * 11. + vP.y * 5.) * .55 + vnoise(vP.xy * 23. + vP.z * 19.) * .45 - uFade * 1.15 + .08; if (gone < 0.) discard; } // somebody leaves: he comes apart into light
      if (!hero && id != 9.) dye = mix(dye, vec3(.74, .79, .92), uWinter * (id == 5. ? .15 : leaf ? .45 : 1.) * smoothstep(.3, .75, normalize(vN).y * (gl_FrontFacing ? 1. : -1.) + (vnoise(vP.xz * 3.) - .5) * .5));
      // The second, sharp drawing of a character: whatever the world hides stays hidden.
      if (uCrisp > .5) { float z = textureLod(uDepth, gl_FragCoord.xy / uScreen, 0.).r; if (.1 * 900. / (900. - gl_FragCoord.z * 899.9) > .1 * 900. / (900. - z * 899.9) + .3) discard; }
      #ifdef SOLID
        float metal = vMat.z;
      #else
        float metal = 0.;
      #endif
      // Normals can cancel out to nothing on thin parts; normalising zero would give NaN.
      vec3 N = normalize(vN + vec3(0., 1e-4, 0.));
      if (!gl_FrontFacing && !leaf) N = -N;
      #ifdef PEOPLE
        float silk = 0.; dye = dressed(dye, N, silk); bool flesh = vWear.z < .5 || vWear.z > 19.5 && vWear.z < 20.5;
      #endif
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
        #ifdef PEOPLE
          if (flesh) M = normalize(mix(M, V, .28)); // skin is soft: light wraps around it
        #endif
        vec3 moon = normalize(side * -.75 + vec3(0., .75, 0.) + V * .55), fire = normalize(side * .85 + vec3(0., .1, 0.) + V * .35);
        // Two steps of light with soft edges, cool in the shade and clean in the light. His own colour tints the shade.
        float key = dot(M, moon) * .5 + .5, fromFire = dot(M, fire) * .5 + .5, facing = max(dot(N, V), 0.);
        float band = smoothstep(.40, .52, key) * .62 + smoothstep(.76, .84, key) * .38;
        #ifdef PEOPLE
          if (vWear.z > 19.5 && vWear.z < 20.5) band = mix(band, facelight(vWear.xy, moon) * .9, smoothstep(.0, .035, vWear.w));
        #endif
        vec3 cool = mix(vec3(.4, .43, .7), uAura.rgb * .35 + vec3(.32, .33, .5), min(uAura.w, 1.) * .4);
        #ifdef PEOPLE
          if (flesh) cool = vec3(.74, .53, .6); // blood shows in the shade of skin: warm, never grey
        #endif
        vec3 lit = dye * mix(cool, vec3(1.35, 1.36, 1.46), band); float ember = .5;
        #ifdef PEOPLE
          if (flesh) { lit = dye * mix(cool * .92, mix(vec3(1.42, 1.36, 1.36), vec3(1.13, 1.09, 1.1), smoothstep(.12, .5, dye.g)), band); ember = .3; }
        #endif
        lit += dye * vec3(1.35, .62, .24) * smoothstep(.62, .78, fromFire) * ember;
        // Cloth: a silky sheen across the weave, and the low sun shining through it from behind.
        float shine = pow(max(dot(M, normalize(moon + V)), 0.), 26.), glint = pow(max(dot(M, normalize(fire + V)), 0.), 40.);
        #ifdef PATTERN
          vec3 T = normalize(cross(N, vec3(0., 1., 0.)) + vec3(1e-3)); float th = dot(T, normalize(moon + V)); lit += dye * vec3(.7, .82, 1.1) * pow(sqrt(max(1. - th * th, 0.)), 24.) * .16 * band;
          lit += dye * vec3(1.5, .7, .35) * pow(max(dot(-V, uSunDir), 0.), 2.) * (.25 + .75 * abs(dot(N, uSunDir))) * .55;
        #endif
        lit += (vec3(.5, .62, .95) * shine + vec3(1., .55, .22) * glint) * mix(.12, 1.5, thread) * mix(vec3(1.), dye * 2., thread);
        #ifdef PEOPLE
          lit += (vec3(.55, .66, 1.) * pow(max(dot(M, normalize(moon + V)), 0.), 18.) + vec3(1., .6, .3) * pow(max(dot(M, normalize(fire + V)), 0.), 24.)) * silk * mix(.32, .16, step(.5, 1. - silk)) * (.4 + dye); if (flesh) lit += dye * vec3(.5, .12, .06) * smoothstep(.18, 0., abs(key - .46)); // blood glows where light ends
          if (vWear.z > 20.5 && vWear.z < 21.5) { float bow = dot(normalize(M + vec3(0., 1., 0.) * .15), normalize(moon + V)); lit += (dye * 2.2 + .05) * vec3(.8, .9, 1.2) * smoothstep(.72, .9, bow) * smoothstep(1., .93, bow) * .9; } // the ring of light on black hair
        #endif
        // Lacquer, steel and gold mirror a painted evening: dark ground, a burning horizon, a cold sky, one hard highlight.
        if (metal > .02) {
          vec3 R = reflect(-V, N); float up = R.y + .12 * sin(R.x * 5. + R.z * 4.);
          vec3 sky = mix(vec3(.05, .045, .09), mix(vec3(1.7, .75, .32), uAura.rgb * 1.5 + .16, min(uAura.w, 1.) * .75), smoothstep(-.32, -.04, up)); sky = mix(sky, vec3(.42, .52, .95), smoothstep(.02, .22, up)); sky = mix(sky, vec3(1.25, 1.35, 1.6), smoothstep(.62, .78, up));
          vec3 plate = dye * (.28 + 1.5 * sky) + sky * .1 + vec3(1.2, 1.25, 1.4) * smoothstep(.93, .97, dot(R, moon));
          lit = mix(lit, plate, metal);
        }
        // A thin bright edge where the light catches him, and just inside it the ink of the contour.
        float edge = 1. - facing, rim = smoothstep(.66, .82, edge);
        lit *= 1. - .55 * smoothstep(.5, .66, edge) * (1. - metal * .6);
        if (vMat.y > -.5) lit += rim * .8 * mix(mix(vec3(.3, .62, 1.2), vec3(1.4, .62, .22), smoothstep(-.4, .4, dot(N, side))), uAura.rgb * 1.5 + .12, min(uAura.w, 1.)) * (id == 11. ? .5 : .95);
        vec3 lamps = vec3(0.); // right beside a lantern a face is warm, not white
        for (int i = 0; i < 8; i++) { vec3 d = uLights[i].xyz - vP; float r2 = dot(d, d); lamps += vec3(1., .55, .2) * uLights[i].w * max(dot(N, d) / sqrt(r2 + .01), 0.) * 5. / (1. + r2 * .4); }
        lit += dye * lamps / (1. + lamps.r * 1.2);
        lit += dye * thread * 1.15; // the gold glows by itself
        c = mix(c, lit * 1.4 + dye * vec3(.03, .035, .06), uSpirit);
      }
      // In a duel each fighter glows in his own colour, and flashes when he is struck.
      if (hero) { float edge = 1. - max(dot(N, normalize(uEye - vP)), 0.); c += uAura.rgb * uAura.w * edge * edge * edge * .6 + mix(vec3(1.), uAura.rgb, .3) * uHit * (.5 + edge); }
      if (vMat.y < -.5) c = vCol * mix(.55, 1.5, clamp(normalize(vN).y * .5 + .5 + dot(normalize(vN), uSunDir) * .25, 0., 1.)) * (vec3(.75, .75, .95) + uFog * .9) * (1. + uTruth * .5); // the falling mountain: matte rock that no mist can hide
      c += vCol * max(vMat.y, 0.) * mix(.5, 2.6, clamp(uLantern, 0., 1.)) * (hero || leaf ? 1. : step(uOut, hash(floor(vP.xz * .7) + 3.) * .97 + .02)); // every lantern has its own moment to go out
      if (id == 12. || id == 18.) { // polished metal: mirrors sky, ground and sun
        vec3 R = reflect(normalize(vP - uEye), N);
        vec3 env = mix(mix(uFog, uZenith, smoothstep(0., .6, R.y)), uFog * .18, smoothstep(.05, -.25, R.y));
        c = vCol * (c * .25 + env * 1.1) + uSun * (pow(max(dot(R, uSunDir), 0.), 90.) * 3. + pow(max(dot(R, uSunDir), 0.), 8.) * .25);
        if (id == 12.) c += vCol * max(vMat.y, 0.) * (1.1 + .25 * sin(uTime * 9. + vP.y * 14.)); // a burning or frozen blade
      }
      if (uFade > 0.) c += vec3(1.5, 1.05, .55) * smoothstep(.16, 0., gone);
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

import * as THREE from 'three';
import { COMMON, U } from '../surface.js';

// The sky over the lake: a red moon, far too large, behind torn bands of ink, and mountains that stand in mist one behind the other.
export function createLakeSky() {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(400, 48, 32), new THREE.ShaderMaterial({
    uniforms: U, side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position.z = gl_Position.w * .99999; }',
    fragmentShader: COMMON + /* glsl */ `
      uniform float uDisc; varying vec3 vDir;
      float fbm(vec2 p){ float v = 0., a = .5; for (int i = 0; i < 5; i++) { v += a * vnoise(p); p = mat2(.8, .6, -.6, .8) * p * 2.03 + 17.1; a *= .5; } return v; }
      float ridge(float a, float seed, float rough){ return vnoise(vec2(a * 3.1 + seed, seed)) * .6 + vnoise(vec2(a * 8.3 + seed * 2., 3.)) * .28 + vnoise(vec2(a * 23. * rough + seed, 7.)) * .12; }
      void main(){
        vec3 d = normalize(vDir), S = normalize(uSunDir); float up = d.y, ang = acos(clamp(dot(d, S), -1., 1.)), near = exp(-ang * 1.5), id = 0.;
        vec3 col = mix(vec3(.30, .055, .075), vec3(.085, .05, .16), smoothstep(-.02, .32, up)); col = mix(col, vec3(.018, .014, .05), smoothstep(.22, .85, up));
        col = mix(col * vec3(.55, .75, 1.35), col, clamp(near * 1.7 + .12, 0., 1.)); // away from the moon the night is blue
        col += vec3(1., .10, .07) * (near * .13 + exp(-ang * 5.) * .34);
        // Stars, only where the sky is dark.
        vec2 cell = floor(d.xz / (abs(d.y) + .35) * 90.); float star = step(.9965, hash(cell)) * smoothstep(.2, .55, up); col += vec3(.7, .8, 1.) * star * (.5 + .5 * sin(uTime * 2. + hash(cell + 3.) * 40.));
        // The moon: a disc with old seas on it, darker towards its foot.
        float disc = smoothstep(uDisc * 1.004, uDisc * .985, ang);
        if (disc > 0.) { vec3 R = normalize(cross(vec3(0., 1., 0.), S)), T = cross(S, R); vec2 m = vec2(dot(d, R), dot(d, T)) / uDisc; float sea = fbm(m * 2.1 + 4.), rim = length(m);
          vec3 moon = mix(vec3(3.1, .21, .10), vec3(1.35, .065, .045), smoothstep(.38, .68, sea)) * (1. - .35 * rim * rim) * mix(.62, 1.12, smoothstep(-1., .7, m.y)); col = mix(col, moon, disc); id = disc > .5 ? 14. : 0.; }
        // Torn bands of ink drift over it.
        vec2 q = vec2(atan(d.x, -d.z) * 2.2 + uTime * .006, up * 9.); float band = fbm(q * vec2(1., 1.6)), torn = smoothstep(.52, .74, band + .16 * sin(up * 21. + q.x * 1.7)) * smoothstep(.02, .10, up) * smoothstep(.75, .3, up);
        vec3 ink = mix(vec3(.05, .022, .05), vec3(.62, .13, .1), near * smoothstep(.75, .52, band)); col = mix(col, ink, torn * mix(.55, .82, disc)); if (torn > .55) id = 0.;
        // Mountains, layer behind layer.
        float a = atan(d.x, -d.z);
        for (int i = 0; i < 4; i++) { float k = float(i), h = (.155 - k * .034) * (.35 + ridge(a * (1.2 + k * .5), 3. + k * 7.7, 1. + k * .4)) * mix(.55, 1.15, smoothstep(.08, .75, abs(a))) ;
          if (up < h) { float mist = smoothstep(h, -.01, up); vec3 rock = mix(vec3(.17, .045, .075), vec3(.022, .014, .035), k / 3.); rock = mix(rock * vec3(.6, .85, 1.5), rock, clamp(near * 1.6 + .15, 0., 1.)); col = mix(rock, mix(vec3(.34, .07, .08), vec3(.10, .07, .19), 1. - clamp(near * 1.8, 0., 1.)), mist * (.75 - k * .12)); id = 15.; } }
        col *= mix(.27, .36, disc); col += (hash(gl_FragCoord.xy) - .5) / 400.; gl_FragColor = vec4(max(col, 0.), id);
      }`,
  }));
  mesh.renderOrder = 3; mesh.frustumCulled = false; return mesh;
}

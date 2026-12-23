import * as THREE from 'three';
import { U } from './surface.js';

// The fire around a fighter: sparks that climb along him and a ring of light at his feet.
// The graphics card moves everything, so it costs the processor nothing.
export class Aura {
  group = new THREE.Group();
  constructor(color, n = 80) {
    const c = new THREE.Color(color); // two mixes: deep at the edge, almost white inside
    this.u = { uAt: { value: new THREE.Vector3() }, uPower: { value: 0 }, uColor: { value: c }, uTime: U.uTime, uDepth: U.uDepth, uScreen: U.uScreen };
    const light = (vertexShader, fragmentShader) => new THREE.ShaderMaterial({ uniforms: this.u, vertexShader, fragmentShader, side: THREE.DoubleSide, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending });
    const seeds = new Float32Array(n * 3).map((_, i) => { const x = Math.sin((i + 1) * 78.233) * 43758.5453; return x - Math.floor(x); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(seeds, 3));
    this.flames = new THREE.Points(g, light(/* glsl */ `
      uniform vec3 uAt; uniform float uTime, uPower; varying float vL, vS;
      void main(){
        vec3 s = position; float life = fract(uTime * (.4 + s.y * .5) + s.z * 7.), a = s.x * 6.283 + uTime * (.5 + s.z) + life * 1.4;
        vec3 p = uAt + vec3(cos(a), 0., sin(a)) * mix(.68, .42, life) * (.75 + .5 * s.y) + vec3(0., .05 + life * (1.5 + s.y * .9), 0.);
        vec4 e = viewMatrix * vec4(p, 1.); vS = s.y; vL = uPower * smoothstep(0., .12, life) * (1. - life);
        gl_Position = projectionMatrix * e; gl_PointSize = clamp((90. + 130. * s.y) * (1. - life * .6) / -e.z, 2., 60.);
      }`, /* glsl */ `
      uniform sampler2D uDepth; uniform vec2 uScreen; uniform vec3 uColor; varying float vL, vS;
      void main(){
        if (texture2D(uDepth, gl_FragCoord.xy / uScreen).r < gl_FragCoord.z) discard;
        vec2 q = (gl_PointCoord - .5) * vec2(3.4, 1.5); float f = exp(-dot(q, q) * 5.);
        gl_FragColor = vec4(mix(uColor, vec3(1.), f * f * .35) * f * vL * .3, 1.);
      }`));
    this.ring = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4).rotateX(-Math.PI / 2), light(/* glsl */ `
      uniform vec3 uAt; varying vec2 v; void main(){ v = position.xz / 1.7; gl_Position = projectionMatrix * viewMatrix * vec4(position + uAt + vec3(0., .04, 0.), 1.); }`, /* glsl */ `
      uniform sampler2D uDepth; uniform vec2 uScreen; uniform vec3 uColor; uniform float uTime, uPower; varying vec2 v;
      void main(){
        float r = length(v), a = atan(v.y, v.x); if (r > 1. || texture2D(uDepth, gl_FragCoord.xy / uScreen).r < gl_FragCoord.z - .0006) discard;
        float edge = exp(-pow((r - .55) * 22., 2.)), marks = step(.5, fract(a * 12. / 6.283 + uTime * .12)) * exp(-pow((r - .66) * 30., 2.));
        gl_FragColor = vec4(uColor * (edge * .9 + marks * .7 + exp(-r * 4.5) * .3 * (1. - r)) * uPower * .7, 1.);
      }`));
    this.flames.frustumCulled = this.ring.frustumCulled = false; this.group.add(this.ring, this.flames); this.group.visible = false;
  }
  // power: 0..1 is normal, more is rage.
  update(at, power) { this.group.visible = power > 0.01; this.u.uAt.value.copy(at); this.u.uPower.value = power; }
}

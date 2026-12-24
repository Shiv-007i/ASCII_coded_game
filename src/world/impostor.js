import * as THREE from 'three';
import { ID } from '../kit.js';
import { U, COMMON, LIGHTING } from '../surface.js';

const VIEWS = 8;
const MAX_ATLAS = 2048;
const PITCH = (8 * Math.PI) / 180;
const COS_P = Math.cos(PITCH);
const SIN_P = Math.sin(PITCH);
const PAD = 1.06;

function chooseAtlas(kinds) {
  const total = Math.max(1, kinds) * VIEWS;
  let cell = 256;
  while (cell > 32) {
    const perRow = Math.floor(MAX_ATLAS / cell);
    const rows = Math.ceil(total / perRow);
    if (rows * cell <= MAX_ATLAS) break;
    cell >>= 1;
  }
  const cols = Math.min(total, Math.floor(MAX_ATLAS / cell));
  const rows = Math.ceil(total / cols);
  return { cell, cols, rows, atlasW: cols * cell, atlasH: rows * cell };
}

function measureKind(geo) {
  geo.computeBoundingBox();
  const box = geo.boundingBox;
  const pos = geo.attributes.position;
  const col = geo.attributes.color;
  const mat = geo.attributes.aMat;
  let maxR = 0.25;
  let lr = 0, lg = 0, lb = 0, ln = 0;
  let ar = 0, ag = 0, ab = 0;
  const n = pos.count;
  for (let i = 0; i < n; i++) {
    const r = Math.hypot(pos.getX(i), pos.getZ(i));
    if (r > maxR) maxR = r;
    if (col) {
      const cr = col.getX(i), cg = col.getY(i), cb = col.getZ(i);
      ar += cr; ag += cg; ab += cb;
      if (mat && Math.abs(mat.getX(i) - ID.LEAF) < 0.5) {
        lr += cr; lg += cg; lb += cb; ln++;
      }
    }
  }
  const minY = box.min.y, maxY = box.max.y;
  const centerY = 0.5 * (minY + maxY);
  const halfW = maxR * PAD;
  const halfH = (0.5 * (maxY - minY) * COS_P + maxR * SIN_P) * PAD;
  const quadCenterY = centerY * COS_P;
  const bg = ln > 0
    ? new THREE.Vector3(lr / ln, lg / ln, lb / ln)
    : n > 0 && col
      ? new THREE.Vector3(ar / n, ag / n, ab / n)
      : new THREE.Vector3(0.2, 0.28, 0.12);
  return { maxR, minY, maxY, centerY, halfW, halfH, quadCenterY, bg };
}

export function createImpostors(geometries, max = 2400) {
  const kindCount = geometries.length;
  const info = geometries.map(measureKind);
  const { cell, cols, atlasW, atlasH } = chooseAtlas(kindCount);

  const rt = new THREE.WebGLRenderTarget(atlasW, atlasH, {
    count: 2,
    type: THREE.UnsignedByteType,
    format: THREE.RGBAFormat,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
    stencilBuffer: false,
  });
  for (const tex of rt.textures) {
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.colorSpace = THREE.NoColorSpace;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  }

  const bounds = info.length
    ? info.map((m) => new THREE.Vector4(m.halfW, m.halfH, m.quadCenterY, 0))
    : [new THREE.Vector4(1, 1, 1, 0)];

  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
    -1, -1, 0,
     1, -1, 0,
     1,  1, 0,
    -1,  1, 0,
  ]), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([
    0, 0,
    1, 0,
    1, 1,
    0, 1,
  ]), 2));
  geo.setIndex([0, 1, 2, 0, 2, 3]);

  const iPosArr = new Float32Array(max * 4);
  const iKindArr = new Float32Array(max * 3);
  const iTintArr = new Float32Array(max * 4);
  const iPos = new THREE.InstancedBufferAttribute(iPosArr, 4).setUsage(THREE.DynamicDrawUsage);
  const iKind = new THREE.InstancedBufferAttribute(iKindArr, 3).setUsage(THREE.DynamicDrawUsage);
  const iTint = new THREE.InstancedBufferAttribute(iTintArr, 4).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iPos', iPos);
  geo.setAttribute('iKind', iKind);
  geo.setAttribute('iTint', iTint);
  geo.instanceCount = 0;

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      ...U,
      uAtlas: { value: rt.textures[0] },
      uNormalAtlas: { value: rt.textures[1] },
      uBounds: { value: bounds },
      uGrid: { value: new THREE.Vector4(cols, cell / atlasW, cell / atlasH, cell) },
      uMaxLod: { value: Math.max(0, Math.log2(cell) - 2) },
    },
    side: THREE.DoubleSide,
    depthTest: true,
    depthWrite: true,
    vertexShader: COMMON + /* glsl */ `
      attribute vec4 iPos;
      attribute vec3 iKind;
      attribute vec4 iTint;
      uniform vec4 uBounds[${bounds.length}];
      varying vec2 vUv;
      varying vec3 vP;
      varying vec3 vView;
      varying vec4 vTint;
      varying float vKind;
      varying float vRotY;
      void main() {
        if (uShadowPass > .5) {
          gl_Position = vec4(2., 2., 2., 1.);
          vUv = vec2(0.); vP = vec3(0.); vView = vec3(0.); vTint = vec4(0.); vKind = 0.; vRotY = 0.;
          return;
        }
        int k = int(iKind.x + .5);
        vec4 b = uBounds[k];
        vec3 base = iPos.xyz;
        float sc = iPos.w;
        vec2 toCam = uEye.xz - base.xz;
        float d = length(toCam);
        vec2 fwd = d > 1e-4 ? toCam / d : vec2(0., 1.);
        vec2 right = vec2(fwd.y, -fwd.x);
        float f = fract((atan(fwd.x, fwd.y) - iKind.y) / 6.28318530718) * 8.;
        float v0 = floor(f);
        vec3 w = base;
        w.xz += right * (position.x * b.x * sc);
        w.y += (b.z + position.y * b.y) * sc;
        float h = smoothstep(.3, 1., uv.y);
        float g = gust(base.xz);
        w.xz += vec2(.83, .55) * (h * h) * sc * (.03 * uWind + g * .35 + sin(uTime * 1.1 + base.x) * .05 * (.25 * uWind + g));
        w.xz += fwd * ((iKind.z - .5) * .2);
        vUv = uv;
        vP = w;
        vView = vec3(v0, mod(v0 + 1., 8.), f - v0);
        vTint = iTint;
        vKind = float(k);
        vRotY = iKind.y;
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
      }`,
    fragmentShader: COMMON + LIGHTING + /* glsl */ `
      uniform float uRuin;
      uniform sampler2D uAtlas, uNormalAtlas;
      uniform vec4 uGrid;
      uniform float uMaxLod;
      varying vec2 vUv;
      varying vec3 vP;
      varying vec3 vView;
      varying vec4 vTint;
      varying float vKind;
      varying float vRotY;
      void main() {
        if (uShadowPass > .5) discard;
        float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
        float viewIdx = dither < vView.z ? vView.y : vView.x;
        float idx = vKind * 8. + floor(viewIdx + .5);
        float col = mod(idx, uGrid.x);
        float row = floor(idx / uGrid.x);
        float halfTx = .5 / uGrid.w;
        vec2 cellUv = clamp(vUv, vec2(halfTx), vec2(1. - halfTx));
        vec2 atlasUv = (vec2(col, row) + cellUv) * uGrid.yz;
        vec2 px = vUv * uGrid.w;
        float lod = clamp(.5 * log2(max(max(dot(dFdx(px), dFdx(px)), dot(dFdy(px), dFdy(px))), 1e-6)), 0., uMaxLod);
        vec4 alb = textureLod(uAtlas, atlasUv, lod);
        if (alb.a < .45) discard;
        vec4 nrm = textureLod(uNormalAtlas, atlasUv, lod);
        bool leaf = (nrm.a / max(alb.a, .01)) > .75;
        vec3 nLoc = nrm.xyz * 2. - 1.;
        float cr = cos(vRotY), sr = sin(vRotY);
        vec3 N = normalize(vec3(nLoc.x * cr + nLoc.z * sr, nLoc.y, -nLoc.x * sr + nLoc.z * cr) + vec3(0., 1e-4, 0.));
        vec3 dye = alb.rgb;
        if (leaf && vTint.a > 0.) {
          float lum = dot(dye, vec3(.2126, .7152, .0722));
          dye = mix(dye, vTint.rgb * lum * 2.4, vTint.a);
        }
        dye = mix(dye, vec3(.74, .79, .92), uWinter * (leaf ? .45 : .15) * smoothstep(.3, .75, N.y + (vnoise(vP.xz * 3.) - .5) * .5));
        if (uRuin > 0. && leaf) { if (vnoise(vP.xz * 2.6 + vP.y * 3.1) > 1. - .75 * uRuin) discard; dye = mix(dye, vec3(dot(dye, vec3(.3, .59, .11))) * vec3(.62, .55, .46), uRuin * .9); }
        vec3 c = shade(dye, N, vP, leaf ? .5 : .15, leaf ? .9 : 0., .1);
        if (leaf) c += dye * vTint.a * dot(vTint.rgb, vec3(.3, .59, .11)) * .1 * mix(.5, 2.6, clamp(uLantern, 0., 1.)); // as in surface.js
        c = atmosphere(c, vP);
        gl_FragColor = vec4(c, leaf ? ${ID.LEAF}. : ${ID.TRUNK}.);
      }`,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.visible = false;

  const prevClearColor = new THREE.Color();
  const prevViewport = new THREE.Vector4();
  const prevScissor = new THREE.Vector4();

  function bake(renderer) {
    if (!kindCount) return;
    const prevRT = renderer.getRenderTarget();
    renderer.getClearColor(prevClearColor);
    const prevClearAlpha = renderer.getClearAlpha();
    renderer.getViewport(prevViewport);
    renderer.getScissor(prevScissor);
    const prevScissorTest = renderer.getScissorTest();
    const prevAutoClear = renderer.autoClear;

    const bgGeo = new THREE.PlaneGeometry(2, 2);
    const bgMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: { uBg: { value: new THREE.Vector3() } },
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        void main() {
          gl_Position = vec4(position.xy, 0.9999, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uBg;
        layout(location = 0) out vec4 outColor;
        layout(location = 1) out vec4 outNormal;
        void main() {
          outColor = vec4(uBg, 0.0);
          outNormal = vec4(0.5, 0.85, 0.5, 0.0);
        }`,
    });
    const bgMesh = new THREE.Mesh(bgGeo, bgMat);
    bgMesh.frustumCulled = false;
    const bgScene = new THREE.Scene();
    bgScene.add(bgMesh);
    const bgCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    const bakeMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexColors: true,
      side: THREE.DoubleSide,
      depthTest: true,
      depthWrite: true,
      vertexShader: /* glsl */ `
        in vec3 aMat;
        out vec3 vCol;
        out vec3 vN;
        out float vLeaf;
        void main() {
          vCol = color;
          vN = normal;
          vLeaf = step(3.5, aMat.x) * step(aMat.x, 4.5);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        in vec3 vCol;
        in vec3 vN;
        in float vLeaf;
        layout(location = 0) out vec4 outColor;
        layout(location = 1) out vec4 outNormal;
        void main() {
          vec3 n = normalize(vN + vec3(0.0, 1e-4, 0.0));
          if (!gl_FrontFacing) n = -n;
          outColor = vec4(vCol, 1.0);
          outNormal = vec4(n * 0.5 + 0.5, vLeaf > 0.5 ? 1.0 : 0.5);
        }`,
    });
    const treeMesh = new THREE.Mesh(geometries[0], bakeMat);
    treeMesh.frustumCulled = false;
    const bakeScene = new THREE.Scene();
    bakeScene.add(treeMesh);
    const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.5, 100);

    renderer.autoClear = false;
    renderer.setRenderTarget(rt);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, atlasW, atlasH);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, true, false);

    for (let k = 0; k < kindCount; k++) {
      const m = info[k];
      treeMesh.geometry = geometries[k];
      bgMat.uniforms.uBg.value.copy(m.bg);
      const dist = m.maxR + (m.maxY - m.minY) + 4;
      ortho.left = -m.halfW;
      ortho.right = m.halfW;
      ortho.top = m.halfH;
      ortho.bottom = -m.halfH;
      ortho.near = 0.5;
      ortho.far = dist * 2;
      ortho.updateProjectionMatrix();

      for (let v = 0; v < VIEWS; v++) {
        const idx = k * VIEWS + v;
        const cx = (idx % cols) * cell;
        const cy = Math.floor(idx / cols) * cell;
        const ang = (v * Math.PI * 2) / VIEWS;
        ortho.position.set(
          Math.sin(ang) * COS_P * dist,
          m.centerY + SIN_P * dist,
          Math.cos(ang) * COS_P * dist
        );
        ortho.lookAt(0, m.centerY, 0);
        ortho.updateMatrixWorld();

        renderer.setViewport(cx, cy, cell, cell);
        renderer.setScissor(cx, cy, cell, cell);
        renderer.setScissorTest(true);
        renderer.render(bgScene, bgCam);
        renderer.render(bakeScene, ortho);
      }
    }

    renderer.setRenderTarget(prevRT);
    renderer.setClearColor(prevClearColor, prevClearAlpha);
    renderer.setViewport(prevViewport);
    renderer.setScissor(prevScissor);
    renderer.setScissorTest(prevScissorTest);
    renderer.autoClear = prevAutoClear;

    bgGeo.dispose();
    bgMat.dispose();
    bakeMat.dispose();
  }

  let count = 0;
  function begin() {
    count = 0;
  }

  function push(kind, tree, tint) {
    if (count >= max) return;
    const i4 = count * 4, i3 = count * 3;
    const rotY = tree.rotY || 0;
    const s = Math.sin(tree.x * 12.9898 + tree.z * 78.233 + rotY * 37.719) * 43758.5453;
    iPosArr[i4] = tree.x;
    iPosArr[i4 + 1] = tree.y;
    iPosArr[i4 + 2] = tree.z;
    iPosArr[i4 + 3] = tree.scale ?? 1;
    iKindArr[i3] = kind;
    iKindArr[i3 + 1] = rotY;
    iKindArr[i3 + 2] = s - Math.floor(s);
    if (!tint) {
      iTintArr[i4] = 1; iTintArr[i4 + 1] = 1; iTintArr[i4 + 2] = 1; iTintArr[i4 + 3] = 0;
    } else if (tint.isColor) {
      iTintArr[i4] = tint.r; iTintArr[i4 + 1] = tint.g; iTintArr[i4 + 2] = tint.b; iTintArr[i4 + 3] = 1;
    } else if (tint.isVector4) {
      iTintArr[i4] = tint.x; iTintArr[i4 + 1] = tint.y; iTintArr[i4 + 2] = tint.z; iTintArr[i4 + 3] = tint.w;
    } else if (tint.length !== undefined) {
      iTintArr[i4] = tint[0]; iTintArr[i4 + 1] = tint[1]; iTintArr[i4 + 2] = tint[2]; iTintArr[i4 + 3] = tint.length > 3 ? tint[3] : 1;
    } else {
      iTintArr[i4] = tint.r ?? 1; iTintArr[i4 + 1] = tint.g ?? 1; iTintArr[i4 + 2] = tint.b ?? 1; iTintArr[i4 + 3] = tint.amount ?? tint.a ?? 1;
    }
    count++;
  }

  function end() {
    geo.instanceCount = count;
    mesh.visible = count > 0;
    if (!count) return;
    iPos.clearUpdateRanges();
    iPos.addUpdateRange(0, count * 4);
    iPos.needsUpdate = true;
    iKind.clearUpdateRanges();
    iKind.addUpdateRange(0, count * 3);
    iKind.needsUpdate = true;
    iTint.clearUpdateRanges();
    iTint.addUpdateRange(0, count * 4);
    iTint.needsUpdate = true;
  }

  return { mesh, bake, begin, push, end };
}

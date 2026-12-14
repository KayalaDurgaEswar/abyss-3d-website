import * as THREE from 'three';
import { GPUComputationRenderer } from 'three/addons/misc/GPUComputationRenderer.js';
import { env, envUniforms } from './glsl.js';
import { rng } from './noise.js';

// Up to 1,048,576 fish, simulated entirely on the GPU (position + velocity textures,
// ping-ponged every frame). They circle in bait balls, drift with the current, flee
// your cursor, scatter from the whale and recoil from sonar pings.
export const SCHOOLS = [
  new THREE.Vector3(-7, -92, -30),
  new THREE.Vector3(10, -116, -36),
  new THREE.Vector3(-3, -138, -42),
];

const velocityShader = /* glsl */ `
  uniform float uTime, uDelta;
  uniform vec3 uC0, uC1, uC2;
  uniform vec3 uRayO, uRayD;
  uniform float uRayOn;
  uniform vec3 uPred;
  uniform float uPredR;
  uniform vec3 uPingPos;
  uniform float uPingR, uPingA;

  vec3 flow(vec3 p){
    float t = uTime * 0.35;
    return vec3(
      sin(p.y * 0.11 + t) + sin(p.z * 0.07 - t * 0.6),
      sin(p.z * 0.09 + t * 0.8) * 0.5,
      sin(p.x * 0.10 - t * 0.7) + sin(p.y * 0.06 + t)
    );
  }

  void main(){
    vec2 uv = gl_FragCoord.xy / resolution.xy;
    vec4 P = texture2D(texturePosition, uv);
    vec4 V = texture2D(textureVelocity, uv);
    vec3 p = P.xyz;
    vec3 v = V.xyz;
    float seed = V.w;

    float sel = fract(seed * 3.0);
    vec3 c = sel < 0.333 ? uC0 : (sel < 0.666 ? uC1 : uC2);
    float roamer = step(0.93, fract(seed * 17.31));

    vec3 d = p - c;
    vec2 dh = d.xz;
    float rh = length(dh) + 1e-4;
    float targetR = mix(3.0 + fract(seed * 7.13) * 11.0, 22.0 + fract(seed * 5.7) * 18.0, roamer);
    float dir = fract(seed * 2.17) < 0.85 ? 1.0 : -1.0;

    vec3 acc = vec3(0.0);
    acc += normalize(vec3(-d.z, 0.0, d.x) + 1e-4) * 5.5 * dir;                // circle the ball
    acc += -vec3(dh.x, 0.0, dh.y) / rh * (rh - targetR) * 1.1;                   // hold the ring
    acc.y += -(d.y - (fract(seed * 3.7) - 0.5) * mix(16.0, 30.0, roamer)) * 0.55; // hold the layer
    acc += flow(p * 0.6) * 2.2;

    // the cursor: a ray from the camera; fish flee sideways from it
    vec3 w = p - uRayO;
    float tt = max(dot(w, uRayD), 0.0);
    vec3 away = w - uRayD * tt;
    float dist = length(away) + 1e-4;
    acc += away / dist * smoothstep(7.0, 0.0, dist) * 140.0 * uRayOn;

    // predator (the whale)
    vec3 pd = p - uPred;
    float pl = length(pd) + 1e-4;
    acc += pd / pl * smoothstep(uPredR, 0.0, pl) * 90.0;

    // sonar shockwave
    vec3 sd = p - uPingPos;
    float sl = length(sd) + 1e-4;
    acc += sd / sl * exp(-abs(sl - uPingR) * 0.8) * 60.0 * uPingA;

    v += acc * uDelta;
    float sp = length(v);
    float cruise = 5.0 + fract(seed * 5.1) * 3.0;
    float newSp = mix(sp, cruise, 1.0 - exp(-0.8 * uDelta));
    newSp = clamp(newSp, 1.5, 22.0);
    v = v / max(sp, 1e-4) * newSp;
    gl_FragColor = vec4(v, seed);
  }
`;

const positionShader = /* glsl */ `
  uniform float uDelta;
  void main(){
    vec2 uv = gl_FragCoord.xy / resolution.xy;
    vec4 P = texture2D(texturePosition, uv);
    vec4 V = texture2D(textureVelocity, uv);
    vec3 p = P.xyz + V.xyz * uDelta;
    float phase = P.w + uDelta * (4.0 + length(V.xyz) * 1.4);
    gl_FragColor = vec4(p, mod(phase, 628.3185));
  }
`;

export function createFish(renderer, shared, size = 1024) {
  const gpu = new GPUComputationRenderer(size, size, renderer);
  if (!renderer.capabilities.isWebGL2) gpu.setDataType(THREE.HalfFloatType);
  const pos0 = gpu.createTexture();
  const vel0 = gpu.createTexture();
  const r = rng(99);
  const pa = pos0.image.data;
  const va = vel0.image.data;
  for (let i = 0; i < size * size; i++) {
    const seed = r();
    const sel = (seed * 3) % 1;
    const c = sel < 0.333 ? SCHOOLS[0] : sel < 0.666 ? SCHOOLS[1] : SCHOOLS[2];
    const a = r() * Math.PI * 2;
    const rad = 3 + r() * 14;
    pa[i * 4] = c.x + Math.cos(a) * rad;
    pa[i * 4 + 1] = c.y + (r() - 0.5) * 16;
    pa[i * 4 + 2] = c.z + Math.sin(a) * rad;
    pa[i * 4 + 3] = r() * 100;
    va[i * 4] = -Math.sin(a) * 5;
    va[i * 4 + 1] = 0;
    va[i * 4 + 2] = Math.cos(a) * 5;
    va[i * 4 + 3] = seed;
  }
  const velVar = gpu.addVariable('textureVelocity', velocityShader, vel0);
  const posVar = gpu.addVariable('texturePosition', positionShader, pos0);
  gpu.setVariableDependencies(velVar, [posVar, velVar]);
  gpu.setVariableDependencies(posVar, [posVar, velVar]);
  const vu = velVar.material.uniforms;
  Object.assign(vu, {
    uTime: { value: 0 },
    uDelta: { value: 0.016 },
    uC0: { value: SCHOOLS[0].clone() },
    uC1: { value: SCHOOLS[1].clone() },
    uC2: { value: SCHOOLS[2].clone() },
    uRayO: { value: new THREE.Vector3() },
    uRayD: { value: new THREE.Vector3(0, 0, -1) },
    uRayOn: { value: 0 },
    uPred: { value: new THREE.Vector3(999, 999, 999) },
    uPredR: { value: 16 },
    uPingPos: shared.uPingPos,
    uPingR: shared.uPingR,
    uPingA: shared.uPingA,
  });
  posVar.material.uniforms.uDelta = { value: 0.016 };
  const err = gpu.init();
  if (err) console.error(err);

  // --- render: a tiny laterally-compressed fish, 4 triangles
  const v = [
    // nose, top, joint
    0, 0, 0.5, 0, 0.13, 0.08, 0, 0, -0.28,
    // nose, joint, bottom
    0, 0, 0.5, 0, 0, -0.28, 0, -0.11, 0.08,
    // tail
    0, 0, -0.24, 0, 0.16, -0.52, 0, 0, -0.42,
    0, 0, -0.24, 0, 0, -0.42, 0, -0.16, -0.52,
  ];
  const base = new THREE.BufferGeometry();
  base.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', base.getAttribute('position'));
  const refs = new Float32Array(size * size * 2);
  for (let i = 0; i < size * size; i++) {
    refs[i * 2] = ((i % size) + 0.5) / size;
    refs[i * 2 + 1] = (Math.floor(i / size) + 0.5) / size;
  }
  geo.setAttribute('aRef', new THREE.InstancedBufferAttribute(refs, 2));
  geo.instanceCount = size * size;

  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      ...envUniforms(shared),
      tPos: { value: null },
      tVel: { value: null },
      uVis: { value: 1 },
    },
    vertexShader: /* glsl */ `
      ${env}
      attribute vec2 aRef;
      uniform sampler2D tPos, tVel;
      uniform float uTime;
      varying vec3 vN;
      varying vec3 vWorld;
      varying float vLocalY;
      varying float vDepth;
      varying float vSeed;
      void main(){
        vec4 P = texture2D(tPos, aRef);
        vec4 V = texture2D(tVel, aRef);
        vec3 fwd = normalize(V.xyz + vec3(0.0, 0.0, 1e-4));
        vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), fwd));
        vec3 up = cross(fwd, side);
        vec3 lp = position;
        float behind = clamp((0.2 - lp.z) / 0.7, 0.0, 1.0);
        lp.x += sin(P.w - lp.z * 7.0) * 0.2 * behind;
        float s = 0.2 + fract(V.w * 13.7) * 0.22;
        vec3 wp = P.xyz + (side * lp.x + up * lp.y + fwd * lp.z) * s;
        vN = side;
        vWorld = wp;
        vLocalY = lp.y;
        vSeed = V.w;
        vec4 mv = viewMatrix * vec4(wp, 1.0);
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      ${env}
      uniform float uVis;
      varying vec3 vN;
      varying vec3 vWorld;
      varying float vLocalY;
      varying float vDepth;
      varying float vSeed;
      void main(){
        vec3 N = normalize(vN);
        vec3 V = normalize(cameraPosition - vWorld);
        if (dot(N, V) < 0.0) N = -N;
        // countershading: dark back, silver belly
        vec3 base = mix(vec3(0.55, 0.65, 0.72), vec3(0.04, 0.09, 0.14), smoothstep(-0.05, 0.12, vLocalY));
        vec3 R = reflect(-V, N);
        float flash = pow(max(R.y, 0.0), 6.0);                       // reflected daylight from above
        float ambient = 0.25 + 0.75 * uSun;
        vec3 col = base * ambient * 0.55 + vec3(0.75, 0.95, 1.0) * flash * 1.4 * uSun;
        col += vec3(0.9, 0.95, 1.0) * torch(vWorld, N) * 1.2;
        col = mix(col, uFogColor, fogFactor(vDepth));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;

  return {
    object: mesh,
    count: size * size,
    uniforms: mat.uniforms,
    sim: vu,
    setCount(n) { geo.instanceCount = n; },
    get drawn() { return geo.instanceCount; },
    step(dt, time) {
      vu.uTime.value = time;
      vu.uDelta.value = dt;
      posVar.material.uniforms.uDelta.value = dt;
      gpu.compute();
      mat.uniforms.tPos.value = gpu.getCurrentRenderTarget(posVar).texture;
      mat.uniforms.tVel.value = gpu.getCurrentRenderTarget(velVar).texture;
    },
  };
}

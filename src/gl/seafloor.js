import * as THREE from 'three';
import { noise, env, envUniforms, softPoint } from './glsl.js';
import { fbm, smoothstep, rng } from './noise.js';

export const FLOOR_Y = -330;
export const TRENCH = { z: -58, half: 36, depth: 100 };

export function floorHeight(x, z) {
  let h = FLOOR_Y + fbm(x * 0.03, z * 0.03, 5) * 7 + fbm(x * 0.15 + 9, z * 0.15, 3) * 1.4;
  const tz = Math.abs(z - TRENCH.z);
  const inside = smoothstep(TRENCH.half, TRENCH.half - 12, tz);
  const terrace = fbm(x * 0.06 + 3, z * 0.2, 4);
  h -= inside * (TRENCH.depth + terrace * 14);
  // jagged walls
  h += inside * (1 - inside) * 4 * fbm(x * 0.2, z * 0.4, 3) * 10;
  return h;
}

export const VENTS = [
  { x: -15, z: 6, h: 24, r: 1.7 },
  { x: 10, z: -4, h: 30, r: 2.0 },
  { x: 22, z: 14, h: 18, r: 1.5 },
  { x: -27, z: -9, h: 21, r: 1.6 },
  { x: 2, z: 20, h: 12, r: 1.2 },
];

const ventGlsl = (n) => /* glsl */ `
  uniform vec3 uVents[${n}];
  float ventLight(vec3 wp){
    float l = 0.0;
    for (int i = 0; i < ${n}; i++){
      vec3 d = wp - uVents[i];
      l += 30.0 / (1.0 + dot(d, d) * 0.08);
    }
    return l;
  }
`;

export function createSeafloor(shared, quality = 1) {
  const group = new THREE.Group();
  const ventPos = VENTS.map((v) => new THREE.Vector3(v.x, floorHeight(v.x, v.z) + 1.5, v.z));

  // ---- terrain (baked once)
  const W = 300, D = 260;
  const geo = new THREE.PlaneGeometry(W, D, Math.round(260 * quality), Math.round(240 * quality));
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, -40);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, floorHeight(p.getX(i), p.getZ(i)));
  geo.computeVertexNormals();

  const floorMat = new THREE.ShaderMaterial({
    uniforms: { ...envUniforms(shared), uVents: { value: ventPos }, uHeat: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      varying vec3 vN;
      varying float vDepth;
      void main(){
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vN = normal;
        vec4 mv = viewMatrix * wp;
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      ${noise}
      ${env}
      ${ventGlsl(VENTS.length)}
      uniform float uHeat, uTime;
      varying vec3 vWorld;
      varying vec3 vN;
      varying float vDepth;
      void main(){
        vec3 N = normalize(vN);
        float rock = voronoi(vWorld.xz * 0.35 + vWorld.y * 0.1);
        float grain = snoise(vWorld * 0.8) * 0.5 + 0.5;
        float flat_ = smoothstep(0.6, 0.95, N.y);
        vec3 sediment = vec3(0.32, 0.3, 0.27);
        vec3 basalt = vec3(0.09, 0.1, 0.12);
        vec3 albedo = mix(basalt, sediment, flat_ * (0.6 + 0.4 * grain)) * (0.7 + rock * 0.5);
        float t = torch(vWorld, N);
        float vl = ventLight(vWorld) * uHeat;
        vec3 col = albedo * (vec3(0.9, 0.95, 1.0) * t * 2.2 + vec3(1.0, 0.45, 0.15) * vl * 0.08 + 0.012);
        col += vec3(0.25, 0.8, 1.0) * sonar(vWorld) * 0.25;
        // white bacterial mats near the vents
        col += vec3(0.6, 0.62, 0.55) * smoothstep(0.6, 1.2, vl * 0.08) * flat_ * (t + 0.05) * grain;
        col = mix(col, uFogColor, fogFactor(vDepth));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const floor = new THREE.Mesh(geo, floorMat);
  floor.frustumCulled = false;
  group.add(floor);

  // ---- chimneys (black smokers)
  const r = rng(3);
  const chimneyGeos = VENTS.map((v, i) => {
    const pts = [];
    for (let k = 0; k <= 24; k++) {
      const t = k / 24;
      const rad = v.r * (1.25 - t * 0.55) * (0.85 + 0.3 * Math.abs(Math.sin(t * 9 + i))) + (t > 0.92 ? 0.25 : 0);
      pts.push(new THREE.Vector2(Math.max(rad, 0.3), t * v.h));
    }
    pts.push(new THREE.Vector2(0.2, v.h));
    const g = new THREE.LatheGeometry(pts, 20);
    const gp = g.attributes.position;
    for (let k = 0; k < gp.count; k++) {
      const x = gp.getX(k), y = gp.getY(k), z = gp.getZ(k);
      const n = fbm(x * 0.6 + i * 10, y * 0.5 + z * 0.6, 3);
      gp.setX(k, x * (1 + n * 0.45));
      gp.setZ(k, z * (1 + n * 0.45));
    }
    g.computeVertexNormals();
    g.translate(v.x, floorHeight(v.x, v.z) - 1, v.z);
    return g;
  });
  const chimneyMat = new THREE.ShaderMaterial({
    uniforms: { ...envUniforms(shared), uVents: { value: ventPos }, uHeat: { value: 0 } },
    vertexShader: floorMat.vertexShader,
    fragmentShader: /* glsl */ `
      ${noise}
      ${env}
      ${ventGlsl(VENTS.length)}
      uniform float uHeat, uTime;
      varying vec3 vWorld;
      varying vec3 vN;
      varying float vDepth;
      void main(){
        vec3 N = normalize(vN);
        float cracks = 1.0 - smoothstep(0.0, 0.08, voronoi(vec2(atan(vWorld.x, vWorld.z) * 4.0, vWorld.y * 0.9) + vWorld.xz * 0.3));
        float hot = cracks * (0.5 + 0.5 * snoise(vec3(vWorld.xz * 0.5, uTime * 0.6)));
        vec3 albedo = vec3(0.06, 0.055, 0.06) * (0.6 + 0.4 * snoise(vWorld * 1.3));
        float t = torch(vWorld, N);
        float vl = ventLight(vWorld) * uHeat;
        vec3 col = albedo * (vec3(1.0) * t * 2.0 + vec3(1.0, 0.5, 0.2) * vl * 0.05 + 0.02);
        col += vec3(1.0, 0.32, 0.06) * hot * 2.6 * uHeat;
        col = mix(col, uFogColor, fogFactor(vDepth));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  chimneyGeos.forEach((g) => {
    const m = new THREE.Mesh(g, chimneyMat);
    m.frustumCulled = false;
    group.add(m);
  });

  // ---- plumes (shimmering hot water + black smoke, rising)
  const PER = Math.round(1400 * quality);
  const pn = VENTS.length * PER;
  const pPos = new Float32Array(pn * 3);
  const pRnd = new Float32Array(pn * 4);
  VENTS.forEach((v, i) => {
    const top = floorHeight(v.x, v.z) - 1 + v.h;
    for (let k = 0; k < PER; k++) {
      const j = i * PER + k;
      pPos.set([v.x, top, v.z], j * 3);
      pRnd.set([r(), r(), r(), r()], j * 4);
    }
  });
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  pg.setAttribute('aRand', new THREE.BufferAttribute(pRnd, 4));
  const plumeMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { ...envUniforms(shared), uHeat: { value: 0 } },
    vertexShader: /* glsl */ `
      ${noise}
      ${env}
      attribute vec4 aRand;
      uniform float uTime, uPixelRatio, uHeat;
      varying vec3 vC;
      varying float vA;
      void main(){
        float life = fract(uTime * (0.07 + aRand.x * 0.05) + aRand.y);
        float h = life * 34.0;
        vec3 p = position;
        float spread = 0.4 + life * 6.0;
        float a = aRand.z * 6.2831 + uTime * 0.3;
        p += vec3(cos(a) * spread * aRand.w, h, sin(a) * spread * aRand.w);
        p.x += snoise(vec3(p.xz * 0.1, uTime * 0.2 + aRand.y)) * life * 5.0;
        p.z += snoise(vec3(p.zx * 0.1, uTime * 0.2 + 4.0)) * life * 5.0;
        p.x += life * life * 6.0; // a gentle current bends the plumes
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float depth = -mv.z;
        float hot = 1.0 - smoothstep(0.0, 0.25, life);
        vC = mix(vec3(0.12, 0.1, 0.1), vec3(1.0, 0.42, 0.1), hot) + vec3(0.8) * torch(p, vec3(0.0)) * 0.4;
        vA = sin(life * 3.14159) * (0.35 + hot) * uHeat * (1.0 - fogFactor(depth));
        gl_PointSize = clamp((1.0 + life * 7.0) * 30.0 * uPixelRatio / max(depth, 0.5), 0.0, 90.0 * uPixelRatio);
      }
    `,
    fragmentShader: /* glsl */ `
      ${softPoint}
      varying vec3 vC;
      varying float vA;
      void main(){ gl_FragColor = vec4(vC, softDisc(gl_PointCoord) * vA * 0.22); }
    `,
  });
  const plumes = new THREE.Points(pg, plumeMat);
  plumes.frustumCulled = false;
  group.add(plumes);

  // ---- giant tube worms around the vents
  const WN = Math.round(520 * quality);
  const wormGeo = new THREE.CylinderGeometry(0.07, 0.09, 1, 6, 6, true);
  wormGeo.translate(0, 0.5, 0);
  const wD = new Float32Array(WN * 4);
  const wP = new Float32Array(WN * 3);
  for (let k = 0; k < WN; k++) {
    const v = VENTS[k % VENTS.length];
    const a = r() * Math.PI * 2;
    const rad = v.r * 1.3 + Math.pow(r(), 1.5) * 7;
    const x = v.x + Math.cos(a) * rad, z = v.z + Math.sin(a) * rad;
    wP.set([x, floorHeight(x, z) - 0.2, z], k * 3);
    wD.set([1 + r() * 2.6, r() * 10, 0.7 + r() * 0.8, r()], k * 4);
  }
  wormGeo.setAttribute('aP', new THREE.InstancedBufferAttribute(wP, 3));
  wormGeo.setAttribute('aD', new THREE.InstancedBufferAttribute(wD, 4));
  const wormMat = new THREE.ShaderMaterial({
    uniforms: { ...envUniforms(shared), uHeat: { value: 0 }, uVents: { value: ventPos } },
    vertexShader: /* glsl */ `
      attribute vec3 aP;
      attribute vec4 aD;
      uniform float uTime;
      varying vec3 vWorld;
      varying vec3 vN;
      varying float vT;
      varying float vDepth;
      void main(){
        vec3 p = position;
        float t = p.y;
        vT = t;
        p.xz *= aD.z;
        p.y *= aD.x;
        p.x += sin(uTime * 0.9 + aD.y) * t * t * 0.35;
        p.z += cos(uTime * 0.7 + aD.y) * t * t * 0.25;
        vec3 wp = aP + p;
        vWorld = wp;
        vN = normalize(vec3(normal.x, 0.2, normal.z));
        vec4 mv = viewMatrix * vec4(wp, 1.0);
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      ${env}
      ${ventGlsl(VENTS.length)}
      uniform float uHeat, uTime;
      varying vec3 vWorld;
      varying vec3 vN;
      varying float vT;
      varying float vDepth;
      void main(){
        float plume = smoothstep(0.86, 0.92, vT);
        vec3 albedo = mix(vec3(0.85, 0.82, 0.75), vec3(1.0, 0.08, 0.06), plume);
        float t = torch(vWorld, normalize(vN));
        float vl = ventLight(vWorld) * uHeat;
        vec3 col = albedo * (t * 1.8 + vl * 0.035 + 0.02) + vec3(1.0, 0.1, 0.05) * plume * 0.25 * uHeat;
        col = mix(col, uFogColor, fogFactor(vDepth));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const worms = new THREE.InstancedMesh(wormGeo, wormMat, WN);
  worms.frustumCulled = false;
  group.add(worms);

  const heatTargets = [floorMat.uniforms, chimneyMat.uniforms, plumeMat.uniforms, wormMat.uniforms];
  return {
    object: group,
    ventPos,
    setHeat(v) { heatTargets.forEach((u) => (u.uHeat.value = v)); },
  };
}

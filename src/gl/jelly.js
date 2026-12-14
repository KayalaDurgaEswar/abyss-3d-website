import * as THREE from 'three';
import { noise, env, envUniforms } from './glsl.js';
import { rng } from './noise.js';

// Bioluminescent jellyfish: pulsing instanced bells + trailing line tentacles.
const PALETTE = ['#ff3fd0', '#3ff2ff', '#8d6bff', '#ff7a5c', '#5cffb2'].map((c) => new THREE.Color(c));

export function createJellies(shared, count = 44) {
  const r = rng(5);
  const group = new THREE.Group();
  const jellies = [];
  for (let i = 0; i < count; i++) {
    let x, z;
    do {
      x = (r() - 0.5) * 60;
      z = -60 + r() * 75;
    } while (Math.abs(x) < 7 && z > -14);
    jellies.push({
      pos: new THREE.Vector3(x, -158 - r() * 82, z),
      scale: 0.8 + Math.pow(r(), 2) * 2.4,
      phase: r() * 10,
      color: PALETTE[Math.floor(r() * PALETTE.length)],
      rate: 0.6 + r() * 0.5,
    });
  }

  // --- bells
  const bellGeo = new THREE.SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, Math.PI * 0.56);
  const iData = new Float32Array(count * 4);
  const iCol = new Float32Array(count * 3);
  const iPos = new Float32Array(count * 3);
  jellies.forEach((j, i) => {
    iData.set([j.scale, j.phase, j.rate, i], i * 4);
    iCol.set([j.color.r, j.color.g, j.color.b], i * 3);
    iPos.set([j.pos.x, j.pos.y, j.pos.z], i * 3);
  });
  bellGeo.setAttribute('aData', new THREE.InstancedBufferAttribute(iData, 4));
  bellGeo.setAttribute('aCol', new THREE.InstancedBufferAttribute(iCol, 3));
  bellGeo.setAttribute('aPos', new THREE.InstancedBufferAttribute(iPos, 3));

  const pulseFn = /* glsl */ `
    float pulse(float t){ float x = fract(t); return pow(sin(min(x * 2.2, 1.0) * 3.14159), 2.0); }
    vec3 jellyOffset(float phase, float rate, float t){
      float cyc = t * rate + phase;
      // swim upward a bit on each contraction, drift
      return vec3(sin(t * 0.13 + phase) * 1.5, floor(cyc) * 0.0 + sin(cyc * 6.2831 - 1.0) * 0.25 + sin(t * 0.1 + phase) * 2.0, cos(t * 0.11 + phase) * 1.5);
    }
  `;

  const bellMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { ...envUniforms(shared), uVis: { value: 0 } },
    vertexShader: /* glsl */ `
      ${env}
      ${pulseFn}
      attribute vec4 aData;
      attribute vec3 aCol;
      attribute vec3 aPos;
      uniform float uTime;
      varying vec3 vN;
      varying vec3 vWorld;
      varying vec3 vLocal;
      varying vec3 vCol;
      varying float vDepth;
      varying float vPulse;
      void main(){
        float pl = pulse(uTime * aData.z + aData.y);
        vPulse = pl;
        vec3 p = position;
        float rim = 1.0 - clamp(p.y, 0.0, 1.0);
        p.xz *= 1.0 - pl * 0.22 * (0.4 + rim);
        p.y *= 0.75 + pl * 0.15;
        p.y -= rim * rim * 0.25 * (1.0 - pl);
        // ruffled margin
        float ang = atan(p.z, p.x);
        p.y += sin(ang * 8.0 + uTime * 2.0) * 0.04 * rim;
        vLocal = p;
        vec3 wp = aPos + jellyOffset(aData.y, aData.z, uTime) + p * aData.x;
        vWorld = wp;
        vN = normalize(normal);
        vCol = aCol;
        vec4 mv = viewMatrix * vec4(wp, 1.0);
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      ${noise}
      ${env}
      uniform float uVis, uTime;
      varying vec3 vN;
      varying vec3 vWorld;
      varying vec3 vLocal;
      varying vec3 vCol;
      varying float vDepth;
      varying float vPulse;
      void main(){
        vec3 V = normalize(cameraPosition - vWorld);
        float fres = pow(1.0 - abs(dot(normalize(vN), V)), 2.0);
        float ang = atan(vLocal.z, vLocal.x);
        float canals = pow(abs(cos(ang * 4.0)), 30.0) * smoothstep(0.9, 0.1, vLocal.y);
        float gonads = smoothstep(0.35, 0.0, abs(length(vLocal.xz) - 0.35)) * smoothstep(0.4, 0.9, vLocal.y);
        float rim = smoothstep(0.12, 0.0, vLocal.y);
        float spots = smoothstep(0.75, 0.95, snoise(vLocal * 6.0 + uTime * 0.2));
        float glow = fres * 0.9 + canals * 0.8 + gonads * 0.6 + rim * 1.4 + spots * 0.4;
        glow *= 0.55 + vPulse * 0.9;
        vec3 col = vCol * glow + vec3(1.0) * torch(vWorld, vec3(0.0)) * fres * 0.6;
        float a = clamp(glow, 0.0, 1.5) * 0.55 * uVis * (1.0 - fogFactor(vDepth) * 0.85);
        gl_FragColor = vec4(col * 1.3, a);
      }
    `,
  });
  const bells = new THREE.InstancedMesh(bellGeo, bellMat, count);
  bells.frustumCulled = false;
  group.add(bells);

  // --- tentacles (line segments, all positions computed in the shader)
  const TENT = 10, SEG = 26;
  const n = count * TENT * SEG * 2;
  const aJ = new Float32Array(n * 3); // jelly pos
  const aD = new Float32Array(n * 4); // scale, phase, rate, k
  const aS = new Float32Array(n * 2); // s, length
  const aC = new Float32Array(n * 3);
  let w = 0;
  jellies.forEach((j) => {
    for (let k = 0; k < TENT; k++) {
      const len = j.scale * (4 + r() * 7) * (k % 3 === 0 ? 1.5 : 1);
      for (let s = 0; s < SEG; s++) {
        for (const e of [s, s + 1]) {
          aJ.set([j.pos.x, j.pos.y, j.pos.z], w * 3);
          aD.set([j.scale, j.phase, j.rate, k + r() * 0.3], w * 4);
          aS.set([e / SEG, len], w * 2);
          aC.set([j.color.r, j.color.g, j.color.b], w * 3);
          w++;
        }
      }
    }
  });
  const tg = new THREE.BufferGeometry();
  tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  tg.setAttribute('aJ', new THREE.BufferAttribute(aJ, 3));
  tg.setAttribute('aD', new THREE.BufferAttribute(aD, 4));
  tg.setAttribute('aS', new THREE.BufferAttribute(aS, 2));
  tg.setAttribute('aC', new THREE.BufferAttribute(aC, 3));
  const tMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { ...envUniforms(shared), uVis: { value: 0 } },
    vertexShader: /* glsl */ `
      ${env}
      ${pulseFn}
      attribute vec3 aJ;
      attribute vec4 aD;
      attribute vec2 aS;
      attribute vec3 aC;
      uniform float uTime;
      varying vec3 vC;
      varying float vA;
      void main(){
        float pl = pulse(uTime * aD.z + aD.y);
        float ang = aD.w / ${TENT.toFixed(1)} * 6.28318;
        float rr = aD.x * 0.85 * (1.0 - pl * 0.2);
        vec3 root = aJ + jellyOffset(aD.y, aD.z, uTime) + vec3(cos(ang) * rr, -0.15 * aD.x, sin(ang) * rr);
        float s = aS.x;
        vec3 p = root;
        p.y -= s * aS.y * (0.85 + pl * 0.15);
        float sway = s * s;
        p.x += sin(uTime * 1.1 - s * 5.0 + aD.y + aD.w) * sway * aS.y * 0.12;
        p.z += cos(uTime * 0.9 - s * 4.0 + aD.y * 1.3 + aD.w) * sway * aS.y * 0.12;
        p.xz += (root.xz - aJ.xz) * s * 0.4; // fan out
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        vC = aC;
        vA = (1.0 - s) * (0.35 + pl * 0.4) * (1.0 - fogFactor(-mv.z) * 0.85);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uVis;
      varying vec3 vC;
      varying float vA;
      void main(){ gl_FragColor = vec4(vC * 1.4, vA * uVis); }
    `,
  });
  const tentacles = new THREE.LineSegments(tg, tMat);
  tentacles.frustumCulled = false;
  group.add(tentacles);

  return { object: group, bellUniforms: bellMat.uniforms, tentUniforms: tMat.uniforms };
}

// The torch: a soft volumetric cone that follows the cursor.
export function createTorch(shared) {
  const H = 70;
  const geo = new THREE.ConeGeometry(12, H, 48, 8, true);
  geo.translate(0, -H / 2, 0); // tip at origin, opening towards -y
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { ...envUniforms(shared), uVis: { value: 0 } },
    vertexShader: /* glsl */ `
      varying float vAlong;
      varying vec3 vN;
      varying vec3 vWorld;
      void main(){
        vAlong = -position.y / ${H.toFixed(1)};
        vN = normalize(mat3(modelMatrix) * normal);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      ${noise}
      uniform float uTime, uVis;
      varying float vAlong;
      varying vec3 vN;
      varying vec3 vWorld;
      void main(){
        vec3 V = normalize(cameraPosition - vWorld);
        float edge = pow(abs(dot(normalize(vN), V)), 1.5);
        float fall = pow(1.0 - vAlong, 1.8) * smoothstep(0.0, 0.08, vAlong);
        float dust = 0.75 + 0.25 * snoise(vWorld * 0.25 + vec3(0.0, uTime * 0.3, 0.0));
        float a = edge * fall * dust * 0.075 * uVis;
        gl_FragColor = vec4(vec3(0.75, 0.92, 1.0), a);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return { object: mesh, uniforms: mat.uniforms };
}

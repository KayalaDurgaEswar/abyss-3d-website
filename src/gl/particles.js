import * as THREE from 'three';
import { env, envUniforms, softPoint } from './glsl.js';
import { rng } from './noise.js';

// Marine snow: a box of drifting particles that wraps around the camera forever.
// Lit by daylight, the torch and sonar pings. A fraction are bioluminescent plankton
// that flare when your cursor beam passes near them.
export function createSnow(shared, count = 26000) {
  const r = rng(11);
  const BOX = 70;
  const pos = new Float32Array(count * 3);
  const rnd = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    pos.set([r() * BOX, r() * BOX, r() * BOX], i * 3);
    rnd.set([r(), r(), r(), r()], i * 4);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aRand', new THREE.BufferAttribute(rnd, 4));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      ...envUniforms(shared),
      uCam: { value: new THREE.Vector3() },
      uRayO: { value: new THREE.Vector3() },
      uRayD: { value: new THREE.Vector3(0, 0, -1) },
      uPlankton: { value: 0 },
      uVis: { value: 1 },
    },
    vertexShader: /* glsl */ `
      ${env}
      attribute vec4 aRand;
      uniform float uTime, uPixelRatio, uPlankton;
      uniform vec3 uCam, uRayO, uRayD;
      varying vec3 vC;
      varying float vA;
      const float BOX = ${BOX.toFixed(1)};
      void main(){
        vec3 p = position;
        p.y -= uTime * (0.15 + aRand.x * 0.35);           // sinking snow
        p.x += sin(uTime * 0.3 + aRand.y * 30.0) * 0.6;
        p.z += cos(uTime * 0.25 + aRand.z * 30.0) * 0.6;
        // wrap into a box centred on the camera
        p = mod(p - uCam + BOX * 0.5, BOX) - BOX * 0.5 + uCam;

        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float depth = -mv.z;

        float day = uSun * 0.55;
        float tl = torch(p, vec3(0.0)) * 1.3;
        float ping = sonar(p) * 2.5;
        // plankton flare near the cursor ray
        float isPlankton = step(0.82, aRand.w) * uPlankton;
        vec3 w = p - uRayO;
        float tt = max(dot(w, uRayD), 0.0);
        float dRay = length(w - uRayD * tt);
        float flare = isPlankton * smoothstep(5.0, 0.0, dRay) * (0.6 + 0.4 * sin(uTime * 8.0 + aRand.y * 40.0));
        float idle = isPlankton * 0.18 * (0.5 + 0.5 * sin(uTime * (0.5 + aRand.z) + aRand.x * 50.0));

        vC = vec3(0.75, 0.88, 1.0) * (day + tl) + vec3(0.4, 0.9, 1.0) * ping + vec3(0.1, 0.95, 1.0) * (flare * 3.0 + idle);
        float edge = 1.0 - smoothstep(BOX * 0.38, BOX * 0.5, length(p - uCam));
        vA = edge * (1.0 - fogFactor(depth) * 0.9) * (0.25 + aRand.z * 0.75);
        float size = (0.6 + pow(aRand.y, 4.0) * 2.0) * (1.0 + flare * 1.5 + tl * 0.2);
        gl_PointSize = clamp(size * 26.0 * uPixelRatio / max(depth, 0.5), 0.0, 22.0 * uPixelRatio);
      }
    `,
    fragmentShader: /* glsl */ `
      ${softPoint}
      uniform float uVis;
      varying vec3 vC;
      varying float vA;
      void main(){
        gl_FragColor = vec4(vC, softDisc(gl_PointCoord) * vA * uVis);
      }
    `,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return { object: points, uniforms: mat.uniforms };
}

// Bubbles: rise past the camera; stream faster when you dive fast; burst on entry.
export function createBubbles(shared, count = 900) {
  const r = rng(23);
  const BOX = 36;
  const pos = new Float32Array(count * 3);
  const rnd = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    pos.set([r() * BOX, r() * BOX, r() * BOX], i * 3);
    rnd.set([r(), r(), r(), r()], i * 4);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aRand', new THREE.BufferAttribute(rnd, 4));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      ...envUniforms(shared),
      uCam: { value: new THREE.Vector3() },
      uRise: { value: 0 },
      uAmount: { value: 0.2 },
    },
    vertexShader: /* glsl */ `
      ${env}
      attribute vec4 aRand;
      uniform float uTime, uPixelRatio, uRise, uAmount;
      uniform vec3 uCam;
      varying float vA;
      const float BOX = ${BOX.toFixed(1)};
      void main(){
        vec3 p = position;
        p.y += uRise * (0.6 + aRand.x * 0.8);
        p.x += sin(uTime * 3.0 + aRand.y * 40.0) * 0.12;
        p = mod(p - uCam + BOX * 0.5, BOX) - BOX * 0.5 + uCam;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float depth = -mv.z;
        float on = step(aRand.w, uAmount);
        vA = on * (1.0 - smoothstep(BOX * 0.3, BOX * 0.5, length(p - uCam))) * (1.0 - fogFactor(depth));
        gl_PointSize = clamp((0.3 + aRand.z * 1.2) * 40.0 * uPixelRatio / max(depth, 0.6), 0.0, 30.0 * uPixelRatio);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uSun;
      varying float vA;
      void main(){
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c);
        if (d > 0.5) discard;
        float rim = smoothstep(0.32, 0.48, d) * smoothstep(0.5, 0.46, d);
        float spec = smoothstep(0.12, 0.0, length(c - vec2(-0.16, -0.16)));
        float a = (rim * 0.7 + spec * 0.9 + 0.04) * vA;
        gl_FragColor = vec4(vec3(0.8, 0.95, 1.0) * (0.3 + uSun * 0.45), a * 0.8);
      }
    `,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return { object: points, uniforms: mat.uniforms };
}

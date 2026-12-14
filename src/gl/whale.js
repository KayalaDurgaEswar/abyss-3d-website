import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { noise, env, envUniforms } from './glsl.js';

// A procedural blue whale, built from a lathe body, pectoral fins and flukes.
// Every vertex carries "along" (0 = tail, 1 = snout) so the shader can undulate it.
const LENGTH = 34;

function addAlong(geo, fn) {
  const p = geo.attributes.position;
  const a = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) a[i] = fn(p.getX(i), p.getY(i), p.getZ(i));
  geo.setAttribute('aAlong', new THREE.BufferAttribute(a, 1));
  return geo;
}

function buildWhale() {
  // body profile: radius along the length (y in lathe space, tail at y=0)
  const pts = [];
  const N = 48;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    let r = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.62)), 0.9) * 2.6;
    r *= 0.25 + 0.75 * Math.min(1, t * 3.2);
    r = Math.max(r, 0.04);
    pts.push(new THREE.Vector2(r, t * LENGTH));
  }
  const body = new THREE.LatheGeometry(pts, 40);
  body.rotateX(Math.PI / 2); // length now along +z... lathe y -> z
  body.scale(1, 0.82, 1);
  body.translate(0, 0, -LENGTH * 0.5);
  // head flattening (rostrum)
  const bp = body.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    const z = bp.getZ(i), y = bp.getY(i);
    const t = (z + LENGTH * 0.5) / LENGTH;
    if (t > 0.78) bp.setY(i, y * (1 - (t - 0.78) * 1.2) + (t - 0.78) * 0.8);
    if (y < 0 && t > 0.45 && t < 0.9) bp.setY(i, y * 1.12); // throat
  }
  body.computeVertexNormals();
  addAlong(body, (x, y, z) => (z + LENGTH * 0.5) / LENGTH);

  // flukes: a crescent shape, horizontal
  const fluke = new THREE.Shape();
  fluke.moveTo(0, 0);
  fluke.bezierCurveTo(1.5, -0.6, 4.2, -1.4, 5.8, -3.2);
  fluke.bezierCurveTo(4.6, -2.4, 2.4, -2.2, 0, -1.3);
  fluke.bezierCurveTo(-2.4, -2.2, -4.6, -2.4, -5.8, -3.2);
  fluke.bezierCurveTo(-4.2, -1.4, -1.5, -0.6, 0, 0);
  const flukeGeo = new THREE.ExtrudeGeometry(fluke, { depth: 0.12, bevelEnabled: false, curveSegments: 16 });
  flukeGeo.rotateX(Math.PI / 2);
  flukeGeo.translate(0, 0, -LENGTH * 0.5 + 0.4);
  addAlong(flukeGeo, (x, y, z) => Math.min((z + LENGTH * 0.5) / LENGTH, 0.0) - 0.0);

  // pectoral fins
  const fin = new THREE.Shape();
  fin.moveTo(0, 0);
  fin.bezierCurveTo(1.2, -0.6, 3.6, -1.6, 5.2, -2.6);
  fin.bezierCurveTo(3.4, -1.0, 1.2, 0.4, 0, 0.6);
  const finL = new THREE.ExtrudeGeometry(fin, { depth: 0.1, bevelEnabled: false, curveSegments: 12 });
  finL.rotateX(Math.PI / 2);
  finL.rotateZ(-0.35);
  finL.translate(1.6, -1.1, LENGTH * 0.18);
  const finR = finL.clone();
  finR.scale(-1, 1, 1);
  const finAlong = (x, y, z) => 0.66 + Math.abs(x) * 0.001;
  addAlong(finL, finAlong);
  addAlong(finR, finAlong);

  const parts = [body, flukeGeo, finL, finR].map((g) => {
    const ng = g.index ? g.toNonIndexed() : g;
    ng.deleteAttribute('uv');
    if (!ng.attributes.normal) ng.computeVertexNormals();
    return ng;
  });
  return mergeGeometries(parts, false);
}

export function createWhale(shared) {
  const geo = buildWhale();
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { ...envUniforms(shared), uSwim: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute float aAlong;
      uniform float uSwim;
      varying vec3 vN;
      varying vec3 vWorld;
      varying vec3 vLocal;
      varying float vDepth;
      void main(){
        vec3 p = position;
        float tail = 1.0 - aAlong;
        float wave = sin(uSwim - aAlong * 4.0);
        p.y += wave * tail * tail * 1.9;
        vLocal = p;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorld = wp.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        vec4 mv = viewMatrix * wp;
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      ${noise}
      ${env}
      varying vec3 vN;
      varying vec3 vWorld;
      varying vec3 vLocal;
      varying float vDepth;
      void main(){
        vec3 N = normalize(vN);
        vec3 V = normalize(cameraPosition - vWorld);
        if (dot(N, V) < 0.0) N = -N;
        float top = max(N.y, 0.0);
        float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
        float mottle = 0.75 + 0.25 * snoise(vLocal * 0.7);
        vec3 skin = mix(vec3(0.05, 0.08, 0.11), vec3(0.16, 0.2, 0.24), smoothstep(-0.2, 0.6, N.y)) * mottle;
        vec3 col = skin * (0.25 + uSun * 0.9 * top);
        col += vec3(0.4, 0.7, 0.85) * rim * top * uSun * 0.6;
        // ventral grooves
        float grooves = smoothstep(0.85, 1.0, abs(sin(vLocal.x * 9.0))) * step(vLocal.y, -0.6) * step(2.0, vLocal.z);
        col *= 1.0 - grooves * 0.35;
        col += vec3(0.9) * torch(vWorld, N) * 0.6;
        col = mix(col, uFogColor, fogFactor(vDepth));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return { object: mesh, uniforms: mat.uniforms, length: LENGTH };
}

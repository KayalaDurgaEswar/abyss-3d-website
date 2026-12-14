import * as THREE from 'three';
import { noise, env, envUniforms } from './glsl.js';
import { fbm } from './noise.js';

// The thing at the bottom. A colossal head filling the trench, dotted with photophores
// that wake in sequence, and an eye that opens, tracks your torch, and narrows in its light.
export const HEAD = { center: new THREE.Vector3(0, -404, -74), radii: new THREE.Vector3(34, 15, 20) };
export const EYE_R = 3.4;

export function createLeviathan(shared) {
  const group = new THREE.Group();
  group.position.copy(HEAD.center);

  // ---- head
  const geo = new THREE.SphereGeometry(1, 160, 96);
  const p = geo.attributes.position;
  const rx = HEAD.radii.x, ry = HEAD.radii.y, rz = HEAD.radii.z;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const ridges = fbm(v.x * 3 + 4, v.y * 3 + v.z * 2, 4) * 0.08 + Math.pow(Math.abs(Math.sin(v.x * 14 + v.y * 3)), 6) * 0.015;
    // brow ridge over the eye socket
    const eyeDir = new THREE.Vector3(0.0, 0.18, 1).normalize();
    const brow = Math.exp(-Math.pow(v.distanceTo(new THREE.Vector3(0, 0.42, 0.9)) * 4.2, 2)) * 0.12;
    // socket: push the surface back around the eye
    const sock = Math.exp(-Math.pow(v.distanceTo(eyeDir) * 5.5, 2)) * 0.1;
    const s = 1 + ridges + brow - sock;
    p.setXYZ(i, v.x * rx * s, v.y * ry * s, v.z * rz * s);
  }
  geo.computeVertexNormals();
  const headMat = new THREE.ShaderMaterial({
    uniforms: {
      ...envUniforms(shared),
      uWake: { value: 0 },
      uOpen: { value: 0 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorld;
      varying vec3 vN;
      varying vec3 vLocal;
      varying float vDepth;
      void main(){
        vec3 pos = position * (1.0 + sin(uTime * 0.45) * 0.006); // slow breath
        vLocal = pos;
        vec4 wp = modelMatrix * vec4(pos, 1.0);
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
      uniform float uWake, uOpen, uTime;
      varying vec3 vWorld;
      varying vec3 vN;
      varying vec3 vLocal;
      varying float vDepth;
      void main(){
        vec3 N = normalize(vN);
        vec3 V = normalize(cameraPosition - vWorld);
        vec3 u = normalize(vLocal / vec3(${rx.toFixed(1)}, ${ry.toFixed(1)}, ${rz.toFixed(1)}));
        float lon = atan(u.x, u.z);
        float lat = asin(clamp(u.y, -1.0, 1.0));

        // overlapping scales
        vec2 sc = vec2(lon * 26.0, lat * 22.0);
        float cell = voronoi(sc);
        float scale = smoothstep(0.0, 0.6, cell);
        vec3 albedo = mix(vec3(0.02, 0.025, 0.03), vec3(0.09, 0.1, 0.11), scale) * (0.8 + 0.2 * snoise(vLocal * 0.3));

        float t = torch(vWorld, N);
        float rim = pow(1.0 - max(dot(N, V), 0.0), 4.0);
        vec3 col = albedo * (t * 1.3 + 0.015) + vec3(0.05, 0.25, 0.3) * rim * 0.25 * uWake;
        float spec = pow(max(dot(reflect(-V, N), normalize(cameraPosition - vWorld)), 0.0), 40.0) * t * scale;
        col += vec3(0.6, 0.8, 0.9) * spec * 0.5;

        // photophores: rows of lights that wake up from the edges towards the eye
        float glow = 0.0;
        for (int k = 0; k < 4; k++){
          float rowLat = -0.25 + float(k) * 0.16;
          float dLat = abs(lat - rowLat - sin(lon * 3.0) * 0.04);
          float f = fract(lon * (10.0 + float(k) * 2.0));
          float dot_ = smoothstep(0.011, 0.0, dLat) * smoothstep(0.055, 0.0, abs(f - 0.5));
          float order = abs(lon) / 3.14159;                        // 0 at the front
          float on = smoothstep(order - 0.02, order + 0.03, uWake * 1.1 - 0.08);
          float blink = 0.6 + 0.4 * sin(uTime * 2.0 - lon * 6.0 + float(k));
          glow += dot_ * on * blink;
        }
        // a ring of lights around the eye
        vec3 eyeDir = normalize(vec3(0.0, 0.18, 1.0));
        float ed = acos(clamp(dot(u, eyeDir), -1.0, 1.0));
        float ringAng = atan(dot(u, vec3(0.0, 1.0, 0.0)), dot(u, vec3(1.0, 0.0, 0.0)));
        float ring = smoothstep(0.012, 0.0, abs(ed - 0.36)) * smoothstep(0.12, 0.0, abs(fract(ringAng * 2.5) - 0.5));
        glow += ring * smoothstep(0.6, 1.0, uWake) * (0.7 + 0.3 * sin(uTime * 3.0 + ringAng * 4.0));

        col += vec3(0.1, 0.95, 1.0) * glow * 1.1;
        col += vec3(0.25, 0.8, 1.0) * sonar(vWorld) * 0.3;
        col = mix(col, uFogColor, fogFactor(vDepth));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const head = new THREE.Mesh(geo, headMat);
  head.frustumCulled = false;
  group.add(head);

  // ---- eye
  const eyeDir = new THREE.Vector3(0.0, 0.18, 1).normalize();
  const eyeLocal = eyeDir.clone().multiply(HEAD.radii).multiplyScalar(0.93);
  const eyeMat = new THREE.ShaderMaterial({
    uniforms: {
      ...envUniforms(shared),
      uGaze: { value: new THREE.Vector3(0, 0, 1) },
      uOpen: { value: 0 },
      uPupil: { value: 0.3 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vL;
      varying vec3 vWorld;
      varying float vDepth;
      void main(){
        vL = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vec4 mv = viewMatrix * wp;
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      ${noise}
      ${env}
      uniform vec3 uGaze;
      uniform float uOpen, uPupil, uTime;
      varying vec3 vL;
      varying vec3 vWorld;
      varying float vDepth;
      void main(){
        vec3 n = normalize(vL);
        vec3 V = normalize(cameraPosition - vWorld);

        // eyelids: an almond opening on the front of the sphere (fixed to the head)
        float lidShape = max(1.0 - n.x * n.x / 0.78, 0.0);
        float halfH = uOpen * 0.62 * sqrt(lidShape);
        float lidEdge = abs(n.y + 0.04) - halfH;
        float open = smoothstep(0.02, -0.02, lidEdge) * step(0.0, n.z);

        // iris in the gaze frame
        vec3 g = normalize(uGaze);
        vec3 t1 = normalize(cross(g, vec3(0.0, 1.0, 0.0)));
        vec3 t2 = cross(t1, g);
        vec2 q = vec2(dot(n, t1), dot(n, t2));
        float facing = dot(n, g);
        float r = length(q);
        float ang = atan(q.y, q.x);
        float irisR = 0.66;
        float fib = snoise(vec3(ang * 7.0, r * 18.0, uTime * 0.15)) * 0.5 + 0.5;
        fib = mix(fib, snoise(vec3(ang * 22.0, r * 40.0, 1.0)) * 0.5 + 0.5, 0.4);
        vec3 iris = mix(vec3(0.95, 0.32, 0.02), vec3(1.0, 0.72, 0.22), smoothstep(0.1, irisR, r));
        iris *= 0.55 + fib * 0.8;
        iris = mix(iris, vec3(0.3, 0.05, 0.0), smoothstep(irisR - 0.12, irisR, r));       // limbal ring
        float pupil = length(vec2(q.x / uPupil, q.y / 0.58));
        float inPupil = smoothstep(1.0, 0.92, pupil) * step(0.0, facing);
        vec3 sclera = mix(vec3(0.08, 0.02, 0.015), vec3(0.18, 0.03, 0.02), snoise(n * 9.0) * 0.5 + 0.5);
        float inIris = smoothstep(irisR, irisR - 0.02, r) * step(0.0, facing);
        vec3 eye = mix(sclera, iris * 0.8, inIris);
        eye = mix(eye, vec3(0.0), inPupil);
        // wet highlights
        vec3 R = reflect(-V, n);
        eye += vec3(1.0) * pow(max(dot(R, normalize(vec3(0.3, 0.6, 1.0))), 0.0), 160.0) * 1.2 * uOpen;
        eye += vec3(0.8, 0.9, 1.0) * torch(vWorld, n) * 0.2;

        // lid skin
        vec3 lid = vec3(0.025, 0.028, 0.03) * (0.8 + 0.2 * snoise(n * 20.0)) * (0.3 + torch(vWorld, n) * 2.0);
        lid += vec3(1.0, 0.5, 0.1) * smoothstep(0.06, 0.0, abs(lidEdge)) * uOpen * 0.6 * step(0.0, n.z);
        vec3 col = mix(lid, eye, open);
        col = mix(col, uFogColor, fogFactor(vDepth));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const eye = new THREE.Mesh(new THREE.SphereGeometry(EYE_R, 96, 64), eyeMat);
  eye.position.copy(eyeLocal);
  eye.frustumCulled = false;
  group.add(eye);

  const eyeWorld = new THREE.Vector3();
  return {
    object: group,
    headUniforms: headMat.uniforms,
    eyeUniforms: eyeMat.uniforms,
    eyeWorld() {
      return eye.getWorldPosition(eyeWorld);
    },
  };
}

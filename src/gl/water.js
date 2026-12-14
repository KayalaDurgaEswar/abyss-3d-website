import * as THREE from 'three';
import { noise, env, envUniforms } from './glsl.js';
import { rng } from './noise.js';

export const SUN_DIR = new THREE.Vector3(0.25, 1, -0.35).normalize();

// The water volume itself: a dome that follows the camera. Bright above, black below,
// tinted by depth. Near the surface it shows Snell's window and a wobbling sun.
export function createDome(shared) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      ...envUniforms(shared),
      uUp: { value: new THREE.Color() },
      uMid: { value: new THREE.Color() },
      uDown: { value: new THREE.Color() },
      uCamY: { value: 0 },
      uSunDir: { value: SUN_DIR },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main(){
        vDir = position;
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }
    `,
    fragmentShader: /* glsl */ `
      ${noise}
      uniform vec3 uUp, uMid, uDown, uSunDir;
      uniform float uTime, uSun, uCamY;
      varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir);
        vec3 col = mix(uMid, uUp, smoothstep(-0.05, 0.85, d.y));
        col = mix(col, uDown, smoothstep(0.0, -0.7, d.y));
        // sun glow seen through the water column
        float s = max(dot(d, uSunDir), 0.0);
        float shallow = exp(uCamY * 0.045);
        col += vec3(0.75, 0.95, 1.0) * (pow(s, 8.0) * 0.18 + pow(s, 90.0) * 0.5) * shallow * uSun;
        // drifting murk
        float m = snoise(vec3(d * 3.0 + uTime * 0.02));
        col *= 0.92 + m * 0.08;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 32), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return { object: mesh, uniforms: mat.uniforms };
}

// The underside of the sea surface.
export function createSurface(shared) {
  const geo = new THREE.PlaneGeometry(700, 700, 1, 1);
  geo.rotateX(Math.PI / 2); // facing down
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { ...envUniforms(shared), uSunDir: { value: SUN_DIR } },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      varying float vDepth;
      void main(){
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
      uniform vec3 uSunDir;
      uniform float uTime;
      varying vec3 vWorld;
      varying float vDepth;
      void main(){
        vec2 p = vWorld.xz;
        float t = uTime;
        float e = 0.6;
        float h  = snoise(vec3(p * 0.06, t * 0.25)) + snoise(vec3(p * 0.18, t * 0.4)) * 0.4;
        float hx = snoise(vec3((p + vec2(e, 0.0)) * 0.06, t * 0.25)) + snoise(vec3((p + vec2(e, 0.0)) * 0.18, t * 0.4)) * 0.4;
        float hz = snoise(vec3((p + vec2(0.0, e)) * 0.06, t * 0.25)) + snoise(vec3((p + vec2(0.0, e)) * 0.18, t * 0.4)) * 0.4;
        vec3 N = normalize(vec3((h - hx) * 1.6, -1.0, (h - hz) * 1.6)); // pointing down into the water
        vec3 V = normalize(vWorld - cameraPosition); // camera -> surface (upwards)
        float cosI = dot(V, -N);
        // Snell's window: beyond ~48.6 deg the surface becomes a mirror of the deep
        float window = smoothstep(0.62, 0.72, cosI);
        vec3 refr = refract(V, -N, 1.33);
        float sun = pow(max(dot(normalize(refr), uSunDir), 0.0), 40.0);
        vec3 sky = mix(vec3(0.45, 0.8, 0.95), vec3(0.85, 0.97, 1.0), smoothstep(0.7, 1.0, cosI));
        vec3 inside = sky * 0.38 + vec3(1.0, 0.98, 0.9) * sun * 1.2;
        vec3 mirror = uFogColor * 0.9;
        vec3 col = mix(mirror, inside, window);
        // caustic shimmer
        float c = pow(1.0 - abs(snoise(vec3(p * 0.35, t * 0.6))), 6.0);
        col += vec3(0.6, 0.9, 1.0) * c * 0.2 * window;
        col = mix(col, uFogColor, fogFactor(vDepth) * 0.85);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0;
  mesh.frustumCulled = false;
  return { object: mesh, uniforms: mat.uniforms };
}

// God rays: soft cylindrical billboards hanging from the surface.
export function createShafts(shared, count = 34) {
  const r = rng(7);
  const base = new THREE.PlaneGeometry(1, 1, 1, 12);
  base.translate(0, -0.5, 0); // top at y=0
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  geo.attributes.position = base.attributes.position;
  geo.attributes.uv = base.attributes.uv;
  const data = new Float32Array(count * 4);
  const data2 = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    data.set([(r() - 0.5) * 90, -10 - r() * 70, 1.5 + r() * 7, 55 + r() * 70], i * 4); // x, z, width, length
    data2.set([r(), 0.4 + r() * 0.6], i * 2);
  }
  geo.setAttribute('aShaft', new THREE.InstancedBufferAttribute(data, 4));
  geo.setAttribute('aShaft2', new THREE.InstancedBufferAttribute(data2, 2));
  geo.instanceCount = count;

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { ...envUniforms(shared), uVis: { value: 1 }, uSunDir: { value: SUN_DIR } },
    vertexShader: /* glsl */ `
      attribute vec4 aShaft;
      attribute vec2 aShaft2;
      uniform vec3 uSunDir;
      varying vec2 vUv;
      varying float vSeed;
      varying float vStrength;
      varying float vDepth;
      void main(){
        vUv = uv;
        vSeed = aShaft2.x;
        vStrength = aShaft2.y;
        vec3 top = vec3(aShaft.x, 0.0, aShaft.y);
        // shaft axis tilted along the sun
        vec3 axis = normalize(-uSunDir + vec3(0.0, 0.0, 0.0));
        vec3 along = top + axis * (-position.y) * aShaft.w;
        // cylindrical billboard: width perpendicular to the axis and the view
        vec3 toCam = normalize(cameraPosition - along);
        vec3 side = normalize(cross(axis, toCam));
        vec3 wp = along + side * position.x * aShaft.z * (1.0 + (-position.y) * 0.6);
        vec4 mv = viewMatrix * vec4(wp, 1.0);
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      ${noise}
      ${env}
      uniform float uVis, uTime;
      varying vec2 vUv;
      varying float vSeed;
      varying float vStrength;
      varying float vDepth;
      void main(){
        float across = 1.0 - abs(vUv.x - 0.5) * 2.0;
        across = pow(across, 2.2);
        float down = vUv.y; // 1 at the surface, 0 at the tip
        float fall = pow(down, 1.6);
        float flicker = 0.55 + 0.45 * snoise(vec3(vSeed * 40.0, vUv.y * 2.0, uTime * 0.35));
        float a = across * fall * flicker * vStrength * 0.16 * uVis;
        a *= smoothstep(0.0, 8.0, vDepth); // fade when the camera is inside
        a *= 1.0 - fogFactor(vDepth) * 0.6;
        gl_FragColor = vec4(vec3(0.7, 0.95, 1.0), a);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return { object: mesh, uniforms: mat.uniforms };
}

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// Bloom -> tone map -> underwater lens (refraction wobble, chromatic fringe, vignette, grain)
export function createPost(renderer, scene, camera) {
  const size = renderer.getSize(new THREE.Vector2());
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.7, 0.6, 0.22);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const lens = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      uTime: { value: 0 },
      uWobble: { value: 1 },
      uAberration: { value: 0.0015 },
      uVignette: { value: 0.7 },
      uGrain: { value: 0.05 },
      uFlash: { value: 0 },
      uShake: { value: 0 },
      uAspect: { value: size.x / size.y },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform float uTime, uWobble, uAberration, uVignette, uGrain, uFlash, uShake, uAspect;
      varying vec2 vUv;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){
        vec2 uv = vUv;
        uv += vec2(sin(uv.y * 22.0 + uTime * 1.3), cos(uv.x * 18.0 + uTime * 1.1)) * 0.0012 * uWobble;
        uv += vec2(sin(uTime * 61.0), cos(uTime * 53.0)) * 0.004 * uShake;
        vec2 c = uv - 0.5;
        float r2 = dot(c * vec2(uAspect, 1.0), c * vec2(uAspect, 1.0)) / (uAspect * uAspect * 0.25 + 0.25);
        vec2 off = c * uAberration * (1.0 + r2 * 4.0);
        vec3 col;
        col.r = texture2D(tDiffuse, uv + off).r;
        col.g = texture2D(tDiffuse, uv).g;
        col.b = texture2D(tDiffuse, uv - off).b;
        col *= 1.0 - smoothstep(0.25, 1.1, r2) * uVignette;
        col += (hash(vUv * 1000.0 + fract(uTime) * 100.0) - 0.5) * uGrain;
        col += uFlash;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  composer.addPass(lens);
  return {
    bloom,
    lens: lens.uniforms,
    setSize(w, h, pr) {
      composer.setPixelRatio(pr);
      composer.setSize(w, h);
      bloom.resolution.set(w / 2, h / 2);
      lens.uniforms.uAspect.value = w / h;
    },
    render() { composer.render(); },
  };
}

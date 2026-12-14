import * as THREE from 'three';
import { createDome, createSurface, createShafts } from './water.js';
import { createSnow, createBubbles } from './particles.js';
import { createFish, SCHOOLS } from './fish.js';
import { createWhale } from './whale.js';
import { createJellies, createTorch } from './jelly.js';
import { createSeafloor } from './seafloor.js';
import { createLeviathan } from './leviathan.js';
import { createPost } from './post.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// One continuous dive. Every 3 control points = one zone, so c (0..5) -> t = c / 5.
const PATH = [
  [V(0, -8, 6), V(2, 3, -22)],
  [V(0, -16, 6), V(0, -4, -30)],
  [V(2, -38, 4), V(0, -48, -40)],
  [V(0, -62, 4), V(-2, -80, -35)],
  [V(-4, -86, 6), V(-4, -94, -30)],
  [V(5, -112, 6), V(8, -118, -34)],
  [V(0, -150, 4), V(0, -162, -40)],
  [V(-3, -178, 8), V(0, -190, -35)],
  [V(3, -208, 20), V(0, -222, -25)],
  [V(0, -240, 40), V(0, -275, 5)],
  [V(-4, -272, 36), V(0, -318, 4)],
  [V(4, -292, 26), V(0, -326, -2)],
  [V(0, -302, -12), V(0, -352, -52)],
  [V(0, -326, -34), V(0, -380, -62)],
  [V(0, -376, -38), V(0, -398, -70)],
  [V(0, -398, -38), V(0, -404, -74)],
];

// Real depths (metres) of the zone boundaries
export const ZONE_DEPTHS = [0, 200, 1000, 4000, 6000, 10935];

// Water colour keyframes at c = 0..5
const WATER = [
  { fog: '#0b5f7a', density: 0.016, up: '#4fb6d4', mid: '#146f8a', down: '#032336', sun: 1.0 },
  { fog: '#073f5b', density: 0.021, up: '#2b90b4', mid: '#0a4866', down: '#021624', sun: 0.55 },
  { fog: '#021422', density: 0.026, up: '#0a2c48', mid: '#031624', down: '#01070e', sun: 0.08 },
  { fog: '#00060d', density: 0.02, up: '#02080f', mid: '#00040a', down: '#000205', sun: 0.0 },
  { fog: '#000409', density: 0.016, up: '#01050a', mid: '#000307', down: '#000103', sun: 0.0 },
  { fog: '#000205', density: 0.014, up: '#000205', mid: '#000104', down: '#000000', sun: 0.0 },
].map((w) => ({ ...w, fog: new THREE.Color(w.fog), up: new THREE.Color(w.up), mid: new THREE.Color(w.mid), down: new THREE.Color(w.down) }));

const clamp01 = (x) => Math.min(Math.max(x, 0), 1);
const smooth = (e0, e1, x) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
const damp = (a, b, l, dt) => a + (b - a) * (1 - Math.exp(-l * dt));

export function createWorld(canvas, { mobile }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  const pr = Math.min(window.devicePixelRatio, mobile ? 1.4 : 1.6);
  renderer.setPixelRatio(pr);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.05, 3000);
  camera.position.copy(PATH[0][0]);

  const shared = {
    uTime: { value: 0 },
    uPixelRatio: { value: pr },
    uFogColor: { value: new THREE.Color() },
    uFogDensity: { value: 0.02 },
    uSun: { value: 1 },
    uTorchPos: { value: new THREE.Vector3() },
    uTorchDir: { value: new THREE.Vector3(0, 0, -1) },
    uTorchOn: { value: 0 },
    uPingPos: { value: new THREE.Vector3() },
    uPingR: { value: 0 },
    uPingA: { value: 0 },
  };

  const dome = createDome(shared);
  const surface = createSurface(shared);
  const shafts = createShafts(shared, mobile ? 20 : 34);
  const snow = createSnow(shared, mobile ? 12000 : 26000);
  const bubbles = createBubbles(shared, mobile ? 500 : 900);
  const fish = createFish(renderer, shared, mobile ? 512 : 1024);
  const whale = createWhale(shared);
  const jellies = createJellies(shared, mobile ? 28 : 44);
  const torch = createTorch(shared);
  const floor = createSeafloor(shared, mobile ? 0.6 : 1);
  const lev = createLeviathan(shared);

  scene.add(dome.object, surface.object, shafts.object, fish.object, whale.object, jellies.object,
    floor.object, lev.object, snow.object, bubbles.object, torch.object);

  const post = createPost(renderer, scene, camera);
  const posCurve = new THREE.CatmullRomCurve3(PATH.map((p) => p[0]), false, 'catmullrom', 0.5);
  const tgtCurve = new THREE.CatmullRomCurve3(PATH.map((p) => p[1]), false, 'catmullrom', 0.5);

  // scratch
  const camPos = new THREE.Vector3(), camTgt = new THREE.Vector3(), look = new THREE.Vector3();
  const fwd = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3();
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const rayDir = new THREE.Vector3(0, 0, -1);
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
  const DOWN = new THREE.Vector3(0, -1, 0);
  const gaze = new THREE.Vector3(0, 0, 1);
  const water = { fog: new THREE.Color(), up: new THREE.Color(), mid: new THREE.Color(), down: new THREE.Color(), density: 0, sun: 0 };
  let bubbleRise = 0;
  let pupil = 0.3;
  let blinkT = 0, nextBlink = 6;
  let openPrev = 0;
  let shake = 0;
  let pingT = 99;
  const state = { depth: 0, eyeOpen: 0, heartbeat: 0 };

  function sampleWater(c) {
    const i = Math.min(Math.floor(c), 4);
    const f = smooth(0, 1, c - i);
    const a = WATER[i], b = WATER[i + 1];
    water.fog.copy(a.fog).lerp(b.fog, f);
    water.up.copy(a.up).lerp(b.up, f);
    water.mid.copy(a.mid).lerp(b.mid, f);
    water.down.copy(a.down).lerp(b.down, f);
    water.density = a.density + (b.density - a.density) * f;
    water.sun = a.sun + (b.sun - a.sun) * f;
  }

  function ping() {
    pingT = 0;
    shared.uPingPos.value.copy(camera.position);
  }

  function update(s) {
    const { c, vel, time, dt } = s;
    shared.uTime.value = time;
    const zi = Math.min(Math.floor(c), 4);
    state.depth = ZONE_DEPTHS[zi] + (ZONE_DEPTHS[zi + 1] - ZONE_DEPTHS[zi]) * (c - zi);

    // ---- camera
    const t = clamp01(c / 5);
    posCurve.getPoint(t, camPos);
    tgtCurve.getPoint(t, camTgt);
    fwd.subVectors(camTgt, camPos).normalize();
    right.crossVectors(fwd, THREE.Object3D.DEFAULT_UP).normalize();
    up.crossVectors(right, fwd).normalize();
    const par = 0.7;
    camera.position.copy(camPos).addScaledVector(right, s.mx * par).addScaledVector(up, -s.my * par * 0.6);
    camera.position.y += Math.sin(time * 0.6) * 0.15; // gentle bob
    look.copy(camTgt).addScaledVector(right, s.mx * 3).addScaledVector(up, -s.my * 2);
    camera.lookAt(look);
    camera.rotateZ(Math.sin(time * 0.37) * 0.012 - s.mx * 0.03);
    camera.updateMatrixWorld();

    // ---- cursor ray (world)
    ndc.set(s.rawX, -s.rawY);
    ray.setFromCamera(ndc, camera);
    if (s.pointerActive) rayDir.lerp(ray.ray.direction, 1 - Math.exp(-14 * dt)).normalize();
    else rayDir.lerp(camera.getWorldDirection(tmp), 1 - Math.exp(-3 * dt)).normalize();

    // ---- water
    sampleWater(c);
    shared.uFogColor.value.copy(water.fog);
    shared.uFogDensity.value = water.density;
    shared.uSun.value = water.sun;
    renderer.setClearColor(water.fog);
    dome.object.position.copy(camera.position);
    dome.uniforms.uUp.value.copy(water.up);
    dome.uniforms.uMid.value.copy(water.mid);
    dome.uniforms.uDown.value.copy(water.down);
    dome.uniforms.uCamY.value = camera.position.y;

    // ---- surface & god rays
    surface.object.visible = c < 1.3;
    shafts.object.visible = c < 1.6;
    shafts.uniforms.uVis.value = 1 - smooth(0.5, 1.5, c);

    // ---- torch
    const torchOn = smooth(1.75, 2.1, c);
    shared.uTorchOn.value = torchOn;
    shared.uTorchPos.value.copy(camera.position);
    shared.uTorchDir.value.copy(rayDir);
    torch.object.visible = torchOn > 0.01;
    torch.object.position.copy(camera.position).addScaledVector(up, -0.5).addScaledVector(right, 0.6);
    torch.object.quaternion.setFromUnitVectors(DOWN, rayDir);
    torch.uniforms.uVis.value = torchOn * (1 - smooth(4.3, 4.9, c) * 0.6);

    // ---- sonar
    pingT += dt;
    shared.uPingR.value = pingT * 45;
    shared.uPingA.value = Math.exp(-pingT * 1.1) * (pingT < 4 ? 1 : 0);

    // ---- particles
    snow.uniforms.uCam.value.copy(camera.position);
    snow.uniforms.uRayO.value.copy(camera.position);
    snow.uniforms.uRayD.value.copy(rayDir);
    snow.uniforms.uPlankton.value = smooth(1.6, 2.2, c);
    const descend = Math.max(vel, 0);
    bubbleRise += dt * (2.2 + descend * 30);
    bubbles.uniforms.uRise.value = bubbleRise;
    bubbles.uniforms.uCam.value.copy(camera.position);
    bubbles.object.visible = c < 2.4;
    bubbles.uniforms.uAmount.value = Math.min(1,
      0.12 * (1 - smooth(0.6, 1.8, c)) + s.burst + Math.min(Math.abs(vel), 1) * 0.6 * (1 - smooth(1.6, 2.4, c)));

    // ---- fish
    const fishVis = c > 0.45 && c < 2.35;
    fish.object.visible = fishVis;
    if (fishVis) {
      const sim = fish.sim;
      sim.uC0.value.copy(SCHOOLS[0]).add(tmp.set(Math.sin(time * 0.11) * 4, Math.sin(time * 0.17) * 2, Math.cos(time * 0.09) * 3));
      sim.uC1.value.copy(SCHOOLS[1]).add(tmp.set(Math.cos(time * 0.08) * 5, Math.sin(time * 0.13) * 2, Math.sin(time * 0.1) * 3));
      sim.uC2.value.copy(SCHOOLS[2]).add(tmp.set(Math.sin(time * 0.07) * 4, Math.cos(time * 0.12) * 2, Math.cos(time * 0.08) * 4));
      sim.uRayO.value.copy(camera.position);
      sim.uRayD.value.copy(rayDir);
      sim.uRayOn.value = s.pointerActive ? 1 : 0;
      fish.step(Math.min(dt, 1 / 30), time);
    }

    // ---- whale (crosses the twilight zone; the school parts around it)
    const wp = smooth(0.8, 1.9, c);
    whale.object.visible = c > 0.7 && c < 2.1;
    if (whale.object.visible) {
      whale.object.position.set(-85 + wp * 170 + Math.sin(time * 0.1) * 3, camera.position.y - 7 + Math.sin(time * 0.2) * 1.5, -50);
      whale.object.rotation.set(Math.sin(time * 0.3) * 0.04, Math.PI / 2, Math.sin(time * 0.2) * 0.05);
      whale.uniforms.uSwim.value = time * 1.1;
      fish.sim.uPred.value.copy(whale.object.position);
    } else fish.sim.uPred.value.set(999, 999, 999);

    // ---- jellies
    const jv = smooth(1.6, 2.05, c) * (1 - smooth(2.8, 3.2, c));
    jellies.object.visible = jv > 0.001;
    jellies.bellUniforms.uVis.value = jv;
    jellies.tentUniforms.uVis.value = jv;

    // ---- abyss floor + vents
    floor.object.visible = c > 2.45;
    floor.setHeat(smooth(2.55, 3.0, c));

    // ---- the leviathan
    lev.object.visible = c > 3.5;
    const wake = smooth(3.9, 4.65, c);
    let open = smooth(4.7, 4.95, c);
    if (open > 0.98) {
      blinkT += dt;
      if (blinkT > nextBlink) {
        const b = (blinkT - nextBlink) / 0.32;
        open *= Math.abs(Math.cos(Math.min(b, 1) * Math.PI)); // close and reopen
        if (b >= 1) { blinkT = 0; nextBlink = 4 + Math.random() * 5; }
      }
    } else blinkT = 0;
    if (open - openPrev > 0.004 && c < 4.97) shake = Math.min(shake + dt * 3, 1);
    openPrev = open;
    shake = damp(shake, 0, 2.5, dt);
    state.eyeOpen = open;
    state.heartbeat = wake;
    lev.headUniforms.uWake.value = wake;
    lev.eyeUniforms.uOpen.value = open;
    if (lev.object.visible) {
      const eyeW = lev.eyeWorld();
      const dist = camera.position.distanceTo(eyeW);
      tmp.copy(camera.position).addScaledVector(rayDir, dist * 0.9); // what you're pointing at
      tmp2.subVectors(tmp, eyeW).normalize();
      tmp.subVectors(camera.position, eyeW).normalize();
      tmp2.lerp(tmp, 0.6).normalize(); // it looks at you, drawn towards your light
      tmp2.x += Math.sin(time * 2.3) * Math.sin(time * 0.7) * 0.02; // micro-saccades
      gaze.lerp(tmp2, 1 - Math.exp(-5 * dt)).normalize();
      lev.eyeUniforms.uGaze.value.copy(gaze);
      const lit = smooth(0.965, 0.995, rayDir.dot(tmp.subVectors(eyeW, camera.position).normalize())) * shared.uTorchOn.value;
      pupil = damp(pupil, 0.34 - lit * 0.27, 4, dt);
      lev.eyeUniforms.uPupil.value = pupil;
    }

    // ---- lens & bloom
    post.lens.uTime.value = time;
    post.lens.uWobble.value = 1 - smooth(3, 5, c) * 0.5;
    post.lens.uVignette.value = 0.55 + smooth(1, 3, c) * 0.4;
    post.lens.uAberration.value = 0.0012 + Math.min(Math.abs(vel), 1) * 0.006;
    post.lens.uShake.value = shake;
    post.bloom.strength = 0.35 + smooth(1.2, 2.3, c) * 0.45 - open * 0.25;
    post.render();
  }

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    post.setSize(w, h, renderer.getPixelRatio());
  }

  function warmup() {
    const vis = [];
    scene.traverse((o) => { vis.push([o, o.visible]); o.visible = true; });
    fish.step(0.016, 0);
    renderer.compile(scene, camera);
    vis.forEach(([o, v]) => (o.visible = v));
  }

  return {
    update, resize, warmup, ping, state, scene, camera, renderer, fish,
    flash: post.lens.uFlash,
  };
}

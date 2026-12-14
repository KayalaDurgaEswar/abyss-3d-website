// Shared GLSL chunks for ABYSS

export const noise = /* glsl */ `
vec3 mod289(vec3 x){return x - floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x - floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159 - 0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C = vec2(1.0/6.0, 1.0/3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i  = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(
            i.z + vec4(0.0, i1.z, i2.z, 1.0))
          + i.y + vec4(0.0, i1.y, i2.y, 1.0))
          + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0)*2.0 + 1.0;
  vec4 s1 = floor(b1)*2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2,p2), dot(p3,p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m*m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));
}
float hash12(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * .1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 hash22(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
// cellular (F1) for scales / rock
float voronoi(vec2 x){
  vec2 n = floor(x), f = fract(x);
  float md = 8.0;
  for (int j = -1; j <= 1; j++)
  for (int i = -1; i <= 1; i++){
    vec2 g = vec2(float(i), float(j));
    vec2 o = hash22(n + g);
    vec2 r = g + o - f;
    md = min(md, dot(r, r));
  }
  return sqrt(md);
}
`;

// Underwater fog + light environment shared by every custom material.
// uSun: how much daylight survives at this depth (1 at surface, 0 in the dark)
// Torch: a cone light from the camera along the cursor ray.
export const env = /* glsl */ `
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uSun;
uniform vec3 uTorchPos;
uniform vec3 uTorchDir;
uniform float uTorchOn;
uniform vec3 uPingPos;
uniform float uPingR;
uniform float uPingA;
float fogFactor(float d){
  float f = uFogDensity * d;
  return 1.0 - exp(-f * f);
}
// returns light intensity of the torch at world point wp with normal n (pass n = vec3(0) for no-normal)
float torch(vec3 wp, vec3 n){
  vec3 L = wp - uTorchPos;
  float dist = length(L);
  L /= max(dist, 1e-4);
  float cosA = dot(L, uTorchDir);
  float cone = smoothstep(0.90, 0.975, cosA);
  float fall = 1.0 / (1.0 + dist * dist * 0.0035);
  float lam = dot(n, n) > 0.0 ? max(dot(n, -L), 0.0) * 0.85 + 0.15 : 1.0;
  return cone * fall * lam * uTorchOn;
}
float sonar(vec3 wp){
  float d = distance(wp, uPingPos);
  return exp(-abs(d - uPingR) * 0.9) * uPingA;
}
`;

export const softPoint = /* glsl */ `
float softDisc(vec2 pc){
  float d = length(pc - 0.5);
  float a = smoothstep(0.5, 0.0, d);
  return a * a;
}
`;

// list of uniforms every env-using material should receive
export function envUniforms(shared) {
  return {
    uTime: shared.uTime,
    uFogColor: shared.uFogColor,
    uFogDensity: shared.uFogDensity,
    uSun: shared.uSun,
    uTorchPos: shared.uTorchPos,
    uTorchDir: shared.uTorchDir,
    uTorchOn: shared.uTorchOn,
    uPingPos: shared.uPingPos,
    uPingR: shared.uPingR,
    uPingA: shared.uPingA,
    uPixelRatio: shared.uPixelRatio,
  };
}

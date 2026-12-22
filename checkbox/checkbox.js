/* AquaTank UI, Checkbox: <aquatank-checkbox>. Done jobs float.
   One file, no dependencies. github.com/brajesh31-dev/aquatank-ui (code MIT)
   SFX by elevenlabs.io. The embedded audio is excluded from MIT.
   Built by tools/build.mjs from src/, art/ and sounds/. Edit those, not this file. */
// ==== the shared core
if (!window.AquaTank?.Control) (() => {
'use strict';
// AquaTank engine. One WebGL2 context draws every tank, then copies each picture into that control's own canvas.
// World units are CSS pixels: x right, y up, z toward you. Each frame a tank goes through three passes:
//   1. inside   fish, plants, bubbles drawn flat into a texture that also remembers depth
//   2. caustics a net of sun rays bent through the vessel, landing on the wall behind it
//   3. glass    one ray per pixel: into the glass, through water, off the underside of the surface, out the back
// ---- src/core/engine.js
const NX = 64,
  NZ = 8,
  MAXV = 3,
  SP = 16,
  F = 520,
  WALL = 30,
  CR = 1.5;
const dpr = () => Math.min(scene.cap || 2, window.devicePixelRatio || 1);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x),
  lerp = (a, b, t) => a + (b - a) * t,
  rnd = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
const scene = { night: 0, goal: 0, still: false, aa: 2, cap: 2, hold: false, muted: false };
// turn the measured room so that its window stands up on the left, a little above eye level (column-major, world -> room)
const ROOM = (() => {
  const nrm = (v) => {
      const l = Math.hypot(...v);
      return v.map((x) => x / l);
    },
    cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    base = (f) => {
      f = nrm(f);
      const r = nrm(cr([0, 1, 0], f));
      return [r, cr(f, r), f];
    },
    W = base([-0.8, 0.3, 0.62]),
    a = (0.608 - 0.5) * 2 * Math.PI,
    E = base([Math.sin(a), 0, -Math.cos(a)]),
    m = [];
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) m.push(W[0][c] * E[0][r] + W[1][c] * E[1][r] + W[2][c] * E[2][r]);
  return new Float32Array(m);
})();

const COMMON = `
precision highp float; precision highp int; precision highp sampler2D;
uniform int uN; uniform vec4 uBox[${MAXV}], uShp[${MAXV}], uWat[${MAXV}]; // box: centre, half size | shape: corner, edge round, half depth, cut height | water: level, floor, lamp, -
uniform vec4 uView; // width, height, origin x, origin y (from the bottom)
uniform vec2 uEye; uniform float uT, uNight; uniform sampler2D uH;
const float F = ${F}.;
float sd(vec2 p, int i) { vec4 b = uBox[i]; float r = uShp[i].x; vec2 q = abs(p - b.xy) - b.zw + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
float zf(float d, int i) { float re = uShp[i].y; d = clamp(d, 0., re); return uShp[i].z - re + sqrt(max(0., re * re - (re - d) * (re - d))); }
float zAt(vec2 p, int i) { return zf(-sd(p, i), i); }
vec3 nrm(vec2 p, int i) { const vec2 e = vec2(.6, 0.); return normalize(vec3(zAt(p - e.xy, i) - zAt(p + e.xy, i), zAt(p - e.yx, i) - zAt(p + e.yx, i), 1.2)); }
float wave(int i, vec2 q) { vec4 b = uBox[i]; vec2 k = clamp(vec2((q.x - b.x) / b.z, q.y / uShp[i].z) * .5 + .5, 0., 1.);
  return texture(uH, vec2((.5 + k.x * ${NX - 1}.) / ${NX}., (float(i) * ${NZ}. + .5 + k.y * ${NZ - 1}.) / ${NZ * MAXV}.)).r; }
vec2 proj(vec3 P) { return uEye + (P.xy - uEye) * F / (F - P.z); }
vec4 clipP(vec2 s) { return vec4((s + uView.zw) / uView.xy * 2. - 1., 0., 1.); }
float cau(vec2 p) { p = mod(p * .055, 6.2831) - 250.; vec2 i = p; float c = 1.;
  for (int n = 0; n < 4; n++) { float t = uT * .55 * (1. - 3.5 / float(n + 1)); i = p + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x)); c += 1. / length(vec2(p.x / (sin(i.x + t) / .005), p.y / (cos(i.y + t) / .005))); }
  c = 1.17 - pow(c / 4., 1.4); return clamp(pow(abs(c), 8.), 0., 1.6); }
float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + 1.), f.x), f.y); }
float fb(vec2 p) { return vn(p) * .5 + vn(p * 2.1 + 7.) * .27 + vn(p * 4.3 + 3.) * .15 + vn(p * 9.1) * .08; }
`;

// ---------- pass 1: things inside
const LIT = `
uniform float uLamp; uniform float uWet; uniform vec4 uDeep; // deep: water colour, haze per px
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
vec3 lightOn(vec3 N, vec3 P, float top) {
  vec3 L = normalize(vec3(-.42, .72, .62)); float day = .56 + .5 * max(dot(N, L), 0.) + .10 * N.y;
  float fall = clamp(1. - (top - P.y) / 210., .3, 1.); float nl = (.30 + .85 * max(N.y * .72 + N.z * .42, 0.)) * fall;
  return mix(vec3(day), vec3(1.38, 1.32, 1.18) * nl * uLamp + vec3(.018, .028, .045), uNight); }
void put(vec3 c, float a, vec3 P) { c = mix(c, uDeep.rgb * mix(1., .55 * uLamp, uNight), uWet * clamp((46. - P.z) * uDeep.a, 0., .62)); o0 = vec4(c * a, a); o1 = a > .04 ? vec4(P.z, 0., 0., 1.) : vec4(0.); }
`;
const FISH_VS = `#version 300 es
${COMMON}
layout(location=0) in vec2 aUV; layout(location=1) in vec4 aP; layout(location=2) in vec3 aN;
// mode 0 body: aP = along, up, half width, -   1 middle fins: aP.x = distance outside the body, aP.y = above or below   2 paired fin: aP = root along, root up, across, down   3 eye: aP = direction
uniform vec4 uSp[${SP}]; uniform mat3 uR; uniform vec3 uPos; uniform float uL, uSide, uYc; uniform vec4 uLive; // phase, beat, breath, mouth
uniform vec4 uBall; uniform vec4 uFin; uniform vec2 uGill; uniform vec4 uSpan; uniform int uMode; // ball: along, up, half width there, radius   fin: splay, twist, root out, shift forward   gill: along, nose
out vec2 vUV; out vec3 vN, vP, vT, vF; out vec2 vX;
vec4 node(float s) { s = clamp(s, 0., 1.) * ${SP - 1}.; int i = min(int(s), ${SP - 2}); return mix(uSp[i], uSp[i + 1], s - float(i)); }
void main() {
  vUV = aUV; vX = vec2(0.); vF = vec3(0.); float s = aP.x, y = aP.y, z = aP.z, fwd = 0.; vec3 n = aN; // n: forward, up, out
  if (uMode == 0) {
    float g = smoothstep(uGill.x - .09, uGill.x - .006, s) * (1. - smoothstep(uGill.x - .004, uGill.x + .012, s)); z *= 1. + g * (.05 + .10 * uLive.z);
    float m = 1. - smoothstep(0., .040, s - uGill.y); fwd = m * .007 * uLive.w; y -= uLive.w * .012 * m * step(y, uBall.y - .012); vF = vec3(z, y, s); vX.y = aP.w;
  } else if (uMode == 1) { s = aUV.x; float o = aP.x, w = sin(uLive.x - s * 9. - o * 7.) * (.05 + .55 * uLive.y); y = (uYc - aUV.y) * .5664; z = o * w * .42 * smoothstep(0., .05, o) + (s > .7 ? (s - .7) * abs(y) * 1.1 * sin(uLive.x - 7.4) * uLive.y : 0.); n = vec3(-w * .5, 0., 1.); vX.x = o; vX.y = aP.y;
  } else if (uMode == 2) { float b = aP.w, a = uFin.x + uFin.y * (aP.z - .5) + b * b * .30 * uFin.y; float d = b; s = aP.x - uFin.w; y = aP.y - cos(a) * d; z = uFin.z + sin(a) * d; n = vec3(-uFin.y * .5, sin(a), cos(a)); vX.x = d; }
  else { s = uBall.x; }
  vec4 k = node(s); vec2 side = normalize(vec2(-k.z, k.w)) * uSide, fw = normalize(k.wz);
  if (uMode == 3) { vec3 d = aP.xyz * uBall.w; fwd = d.x; y = uBall.y + d.y; z = uBall.z + d.z; }
  vec3 q = vec3(k.x + side.x * z * uL + fw.x * fwd * uL, y * uL, k.y + side.y * z * uL + fw.y * fwd * uL);
  n = vec3(fw.x * n.x + side.x * n.z, n.y, fw.y * n.x + side.y * n.z);
  vN = uR * normalize(n); vT = uR * vec3(fw.x, 0., fw.y); vP = uPos + uR * q; gl_Position = clipP(proj(vP)); gl_Position.z = clamp((uPos.z - vP.z) / uL - (uMode == 1 && aUV.x > uSpan.w - .09 ? .05 : 0.), -.99, .99);
}`;
const FISH_FS = `#version 300 es
${COMMON}${LIT}
in vec2 vUV; in vec3 vN, vP, vT, vF; in vec2 vX; uniform sampler2D uTex, uFace, uEnv; uniform mat3 uRoom; uniform float uTop; uniform int uMode; uniform vec4 uBall; uniform vec4 uLive; uniform vec2 uGill; uniform vec4 uCut, uSpan;
vec3 room(vec3 d, float lod) { d = uRoom * d; vec3 e = textureLod(uEnv, vec2(atan(d.x, -d.z) * .1591549 + .5, acos(clamp(d.y, -1., 1.)) * .3183099), lod).rgb; vec3 c = (exp2(e * 8.98015) - 1.) / 8.;
  return mix(c, c * vec3(.010, .017, .030) + uLamp * vec3(.62, .92, .90) * (.06 + 1.6 * smoothstep(.55, .98, d.y)), uNight); }
float hgt(vec2 u) { vec4 a = textureLod(uTex, u, 1.), b = textureLod(uTex, u, 4.); return dot(a.rgb - b.rgb, vec3(.33)); }
void main() {
  vec3 V = normalize(vec3(uEye, F) - vP), N = normalize(vN), T = normalize(vT); float face = dot(N, V), body = float(uMode == 0 || uMode == 3);
  vec4 c = texture(uTex, vUV, -.7); vec3 al; float a = c.a, gl = 0.;
  if (uMode == 0) { if (!gl_FrontFacing && face < 0.) discard; if (c.a < .8) { vec4 q = textureLod(uTex, vUV, 4.5); c = mix(q / max(q.a, .02), c, c.a); c.a = 1.; } al = c.rgb / c.a; a = clamp(face / max(fwidth(face), .02) + .5, 0., 1.);
    // the brow, snout and chin come from a photograph taken head-on
    float y = vF.y, top = uSpan.x, bot = uSpan.y, ny = uSpan.z; float fy = y > uBall.y ? mix(.49, .0, (y - uBall.y) / (top - uBall.y)) : y > ny ? mix(.605, .49, (y - ny) / (uBall.y - ny)) : mix(1., .605, (y - bot) / (ny - bot));
    vec3 S3 = normalize(cross(T, normalize(vN))); float out1 = vX.y; float w = smoothstep(.80, .45, out1) * smoothstep(.26, .14, vF.z - uGill.y); vec3 f = texture(uFace, vec2(.5 + vF.x * 4.0, clamp(fy, .02, .98)), -.5).rgb; al = mix(al, f, w);
    float eps = .0022; vec2 g = vec2(hgt(vUV + vec2(eps, 0.)) - hgt(vUV - vec2(eps, 0.)), hgt(vUV + vec2(0., eps * 1.77)) - hgt(vUV - vec2(0., eps * 1.77))) * (1. - w); g = clamp(g * 2.6, -.5, .5); vec3 Bt = cross(N, T); if (Bt.y < 0.) Bt = -Bt; N = normalize(N + T * g.x + Bt * g.y); gl = smoothstep(uGill.x - .01, uGill.x + .06, vF.z);
  } else if (uMode == 3) { if (face < 0. && !gl_FrontFacing) discard; al = c.rgb / max(c.a, .05); a = clamp(face / max(fwidth(face), .02) + .5, 0., 1.); }
  else { if (uMode == 1 && vX.y < 0. && vUV.x > uCut.x && vUV.x < uCut.y) discard; if (uMode == 1) { if (vUV.x < .25) discard; if (vUV.x > uSpan.w - .09) a *= mix(1., smoothstep(uSpan.w - .075, uSpan.w - .005, vUV.x), smoothstep(.012, .0, vX.x)); } else a *= smoothstep(.022, .055, vX.x); if (a < .012) discard; al = c.rgb / max(c.a, .012); if (face < 0.) { N = -N; face = -face; } a = 1. - pow(1. - min(a, .985), min(2.6, 1. / max(face, .1))); } // a fin seen edge-on is more solid
  if (a < .012) discard;
  al = pow(al, vec3(1.16)); vec3 L = lightOn(N, vP, uTop); float ca = cau(vec2(vP.x + vP.y * .3, vP.z * 1.3 - vP.y * .75)) * uWet;
  L *= mix(1., .92 + .85 * ca, .35 + .65 * clamp(N.y + .55, 0., 1.));
  vec3 col; float fr = pow(1. - clamp(dot(N, V), 0., 1.), 5.);
  if (body > .5) { L *= mix(1., mix(.84, 1., smoothstep(-.75, .25, N.y)), 1. - uNight * .5); L += mix(vec3(.10, .075, .04), vec3(.02), uNight) * smoothstep(.1, -.8, N.y); // the gravel throws a little warm light up at the belly
    col = pow(max(al * L * 1.17, 0.), vec3(2.2)); vec3 R = reflect(-V, N); float lum = dot(al, vec3(.33));
    if (uMode == 3) { vec3 c0 = normalize(vN), r2 = reflect(-V, c0); col = col * .92 + (.022 + .5 * fr) * min(room(r2, 0.), vec3(40.)); }
    else col += min(room(R, 3.6), vec3(9.)) * (vec3(.012) + pow(al, vec3(1.6)) * mix(.05, .20, gl) + .25 * fr) * mix(.7, 1., uWet); // wet skin, and the metal under the scales
  } else { vec3 th = al * al * mix(vec3(1.), vec3(1.0, .97, .88) * uLamp, uNight); col = pow(max(al * L * 1.22, 0.), vec3(2.2)) + pow(max(al, 0.), vec3(2.4)) * .30 * mix(1., uLamp * .7, uNight) + (.010 + .10 * fr) * min(room(reflect(-V, N), 3.5), vec3(6.)); }
  put(pow(col, vec3(.4545)), a, vP);
}`;
const QUAD_VS = `#version 300 es
${COMMON}
layout(location=0) in vec2 aUV; uniform vec3 uPos; uniform vec4 uQ; uniform int uMode; out vec2 vUV; out vec3 vP; // q: width, height, angle / sway, extra
void main() { vUV = aUV; vec2 c = aUV - .5; vec3 P = uPos;
  if (uMode == 1) { float y = aUV.y; P += vec3((c.x * uQ.x) + (uQ.z + sin(uT * .9 + uPos.x + y * 2.4) * 3.2) * y * y + sin(uT * 1.7 + y * 5. + c.x * 4.) * 1.1 * y, y * uQ.y, sin(uT * .6 + c.x * 5.) * 4. * y); }
  else if (uMode == 3) P += vec3(c.x * uQ.x, (aUV.y - 1.) * uQ.y, 0.);
  else P += vec3(c * uQ.xy, 0.);
  vP = P; gl_Position = clipP(proj(P)); }`;
const QUAD_FS = `#version 300 es
${COMMON}${LIT}
in vec2 vUV; in vec3 vP; uniform vec3 uPos; uniform vec4 uQ; uniform int uMode; uniform sampler2D uTex; uniform float uTop;
void main() {
  if (uMode == 0) { vec2 c = (vUV - .5) * 2.; float a = uQ.z, r = length(c); mat2 m = mat2(cos(a), -sin(a), sin(a), cos(a)); vec4 t = texture(uTex, m * c * vec2(.5, -.5) + .5); if (t.a < .01) discard;
    vec3 N = normalize(vec3(c, sqrt(max(.05, 1. - r * r)))); vec3 al = t.rgb / t.a; put(pow(al, vec3(.95)) * 1.75 * lightOn(N, vP, uTop) * (1. + .7 * cau(vP.xz + vP.y * .4) * max(N.y, 0.)) + vec3(.02, .05, .01) * pow(r, 4.), t.a, vP + vec3(0., 0., N.z * uQ.x * .4)); }
  else if (uMode == 1) { vec4 t = texture(uTex, vec2(vUV.x, 1. - vUV.y)); if (t.a < .01) discard; vec3 al = t.rgb / t.a; put(pow(al, vec3(1.35)) * lightOn(vec3(0., .4, .8), vP, uTop) * (.62 + .55 * vUV.y) * (1. + .5 * cau(vP.xy)), t.a, vec3(vP.xy, uPos.z)); }
  else if (uMode == 2) { // hand net: a hoop seen edge-on, a mesh bag below, a wire handle above
    vec2 p = (vUV - .5) * uQ.xy; float hoopY = uQ.w, rx = uQ.x * .46, a = 0.; vec3 c = vec3(.16, .42, .30); vec2 q = p - vec2(0., hoopY);
    float bag = 1. - q.y * q.y / 0.8 / (rx * rx); float hw = rx * sqrt(max(0., 1. - pow(max(0., -q.y) / (rx * 1.15), 2.2)));
    if (q.y < 0. && abs(q.x) < hw) { vec2 g = vec2(q.x / max(hw, 1.) * 9., q.y / 3.1 + q.x * q.x / (rx * rx) * 1.4); vec2 l = abs(fract(g) - .5); float w = smoothstep(.34, .5, max(l.x, l.y)); a = .10 + .55 * w; a = max(a, .8 * smoothstep(2., .4, hw - abs(q.x))); }
    float e = abs(length(q * vec2(1., 5.)) - rx) ; float hoop = smoothstep(2.6, 1., e * (abs(q.x) > rx * .92 ? .5 : .7)); 
    float hd = smoothstep(1.7, .7, abs(p.x)) * step(hoopY + rx * .18, p.y); float mt = max(hoop, hd); if (mt > .01) { c = mix(c, vec3(.62, .66, .68) * (.6 + .6 * smoothstep(1., -1., p.x * hd)), mt); a = max(a, mt); }
    if (a < .01) discard; put(c * lightOn(vec3(0., .5, .8), vP, uTop), a, vP); }
  else { // poured water
    float x = vUV.x * 2. - 1., w = .62 + .12 * sin(vP.y * .11 + uT * 21.) + .08 * sin(vP.y * .23 + uT * 34.); w *= mix(1., .8, vUV.y) ; float d = abs(x) / w; if (d > 1.3) discard; float soft = smoothstep(1.12, .82, d); d = min(d, 1.);
    float e = pow(d, 5.), g = pow(max(0., 1. - abs(x + .3 * w) * 5.), 2.) + .5 * pow(max(0., 1. - abs(x - .45 * w) * 8.), 2.); g *= .55 + .45 * sin(vP.y * .31 + uT * 40.);
    vec3 c = mix(mix(vec3(.72, .84, .85), vec3(.10, .15, .17), uNight), mix(vec3(.30, .42, .44), vec3(.02), uNight), e) + g * mix(1., .5, uNight); put(c, clamp(.40 + .45 * e + g * .4, 0., 1.) * soft, vP); }
}`;
const DOT_VS = `#version 300 es
${COMMON}
layout(location=0) in vec4 aP; layout(location=1) in vec4 aK; uniform float uPx; out vec4 vK; out vec3 vP; out float vR; // k: type, seed, alpha, spin
void main() { vK = aK; vP = aP.xyz; vR = aP.w * uPx * F / (F - aP.z); gl_Position = clipP(proj(aP.xyz)); gl_PointSize = vR * 2. + 2.; }`;
const DOT_FS = `#version 300 es
${COMMON}${LIT}
in vec4 vK; in vec3 vP; in float vR; uniform float uTop;
void main() { vec2 c = (gl_PointCoord * 2. - 1.) * vec2(1., -1.) * (vR + 1.) / vR; float r = length(c), aa = clamp((1. - r) * vR + .5, 0., 1.); int k = int(vK.x + .5); vec3 L = lightOn(vec3(0., .3, .9), vP, uTop);
  if (k == 0) put(vec3(.95, 1., .92) * L, vK.z * smoothstep(1., .1, r), vP);
  else if (k == 1 || k == 3) { if (aa <= 0.) discard; vec3 N = vec3(c, sqrt(max(0., 1. - r * r))); float e = smoothstep(.62, 1., r), sp = smoothstep(.30, .12, length(c - vec2(-.38, .42))), lo = smoothstep(.55, .9, r) * max(0., dot(c, normalize(vec2(.5, -.8))));
    if (k == 1) put(vec3(1.) * (.75 + sp) * L * 1.15, aa * clamp(.08 + .55 * e * (.55 + .45 * c.y) + sp * .95 + lo * .4, 0., 1.) * vK.z, vP);
    else put(mix(mix(vec3(.74, .85, .86), vec3(.46, .58, .60), e), vec3(1.), sp + lo * .8) * L, aa * clamp(.34 + .26 * e + sp + lo * .6, 0., 1.) * vK.z, vP); }
  else { float a = vK.w; mat2 m = mat2(cos(a), -sin(a), sin(a), cos(a)); vec2 q = m * c; q.y /= .35 + .6 * abs(sin(a * 1.7 + vK.y * 9.)); float ed = length(q) * (1. + .28 * (vn(normalize(q + 1e-4) * 2.3 + vK.y * 31.) - .5)); float al = clamp((.86 - ed) * vR + .5, 0., 1.); if (al < .01) discard;
    vec3 fc = vK.y < .4 ? vec3(.72, .16, .06) : vK.y < .72 ? vec3(.80, .47, .10) : vec3(.30, .38, .10); put(fc * (.75 + .5 * vn(q * 4. + vK.y * 9.)) * L * 1.1, al, vP); } }`;

// ---------- pass 2: sun rays through the vessel onto the wall
const CAU_VS = `#version 300 es
${COMMON}
uniform int uI; uniform ivec2 uG; uniform float uCpx; out float vW;
const vec3 S = normalize(vec3(.44, -.62, -1.));
vec3 land(vec2 p) { // one sun ray, in through the front, out through the back: where it meets the wall (z: did it get there)
  vec4 b = uBox[uI]; float lv = uWat[uI].x + wave(uI, vec2(p.x, 0.)), hd = uShp[uI].z, zw = -hd - ${WALL}.; vec3 P = vec3(p, zAt(p, uI)); if (sd(p, uI) > -.5 || p.y > uShp[uI].w) return vec3(0.);
  if (p.y > lv) return vec3((P + S * ((zw - P.z) / S.z)).xy, .75);
  float k = exp((p.y - lv) * .018); vec2 g = vec2(wave(uI, vec2(p.x + 2., 0.)) - wave(uI, vec2(p.x - 2., 0.)), 0.) * .5 * k; float t = uT; vec2 q = p * .052;
  g += .030 * vec2(cos(q.x * 2.1 + q.y * 1.2 + t * 1.1) + .8 * cos(q.x * 3.7 - q.y * 2.3 - t * 1.4) + .6 * sin(q.x * 1.3 + q.y * 4.1 + t * .9), sin(q.y * 2.4 - q.x * 1.1 + t * .8) + .7 * cos(q.y * 3.9 + q.x * 2.6 - t * 1.2));
  vec3 N = normalize(nrm(p, uI) + vec3(g, 0.)), r = refract(S, N, 1. / 1.33); float T = (P.z + zAt(p, uI)) / -r.z; for (int i = 0; i < 4; i++) { vec2 e = P.xy + r.xy * T; T = (P.z + zAt(e, uI)) / -r.z; }
  vec3 Q = P + r * T, B = nrm(Q.xy, uI); B.z = -B.z; vec3 o = refract(r, -B, 1.33); if (dot(o, o) < .1 || o.z > -.3) return vec3(0.); return vec3((Q + o * ((zw - Q.z) / o.z)).xy, smoothstep(.3, .62, -o.z) + .001); }
void main() { vec4 b = uBox[uI]; ivec2 c = ivec2(gl_VertexID % uG.x, gl_VertexID / uG.x); vec2 st = 2. * b.zw / vec2(uG), p = b.xy - b.zw + (vec2(c) + .5) * st; vec3 a = land(p); gl_Position = vec4(2., 2., 0., 1.); gl_PointSize = 1.; vW = 0.; if (a.z < .02) return;
  vec3 u = land(p + vec2(st.x, 0.)), v = land(p + vec2(0., st.y)); float sp = max(u.z > 0. ? length(u.xy - a.xy) : st.x, v.z > 0. ? length(v.xy - a.xy) : st.y); float raw = sp; sp = clamp(sp, 1.5, 11.); // wide apart: soft and faint, close together: small and bright
  gl_Position = clipP(a.xy); gl_PointSize = sp * 3.2 * uCpx; vW = a.z * st.x * st.y / (sp * max(sp, raw)) * .62 * smoothstep(34., 14., raw); }`;
const CAU_FS = `#version 300 es
precision highp float; in float vW; out vec4 o;
void main() { vec2 q = gl_PointCoord * 2. - 1.; float r = dot(q, q); if (r > 1.) discard; r = 1. - r; o = vec4(vW * r * r); }`;

// ---------- pass 3: glass
const FULL_VS = `#version 300 es
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0., 1.); }`;
const GLASS_FS = `#version 300 es
${COMMON}
uniform sampler2D uIn, uZ, uC, uGrav, uAlg, uEnv; uniform mat3 uRoom; uniform vec2 uInS, uCS; uniform float uPx, uAlgOn, uFade; uniform vec3 uPage, uDay; uniform vec4 uDeep; uniform vec3 uLay[44]; uniform int uLn, uSheets, uAA; out vec4 O;
const vec3 S = normalize(vec3(.44, -.62, -1.)); const float NG = 1.5, NW = 1.333;
vec3 lin(vec3 c) { return pow(max(c, 0.), vec3(2.2)); }   // all glass maths is done in linear light, so a window at 40x the wall reflects like one
vec3 dsp(vec3 c) { return pow(max(c, 0.), vec3(.4545)); }
vec2 iuv(vec2 s, float sheet) { vec2 q = clamp((s + uView.zw) / uView.xy, .002, .998); return vec2(q.x + sheet, q.y) * uInS; } // the picture of the inside has several sheets side by side, so a fish cannot cut a hole in the plant behind it
vec3 envL(vec3 d, float lod) { // a real room, measured: one tall window with curtains up on the left, pale walls
  d = uRoom * d; vec3 e = textureLod(uEnv, vec2(atan(d.x, -d.z) * .1591549 + .5, acos(clamp(d.y, -1., 1.)) * .3183099), lod).rgb; vec3 c = (exp2(e * 8.98015) - 1.) / 8.;
  float la = uWat[0].z; vec3 n = c * vec3(.010, .017, .030) + vec3(.0012, .0022, .0034) + la * (vec3(.62, .92, .90) * (.05 * smoothstep(.35, .95, d.y) + .9 * smoothstep(.90, .985, d.y)) + vec3(.010, .050, .056) * smoothstep(.15, -.8, d.y));
  return mix(c, n, uNight); }
vec3 env(vec3 d) { return envL(d, 0.); }
float schl(float c, float f0) { return f0 + (1. - f0) * pow(clamp(1. - c, 0., 1.), 5.); }
vec2 sdg(vec2 p, int i) { vec4 b = uBox[i]; float r = uShp[i].x; vec2 a = p - b.xy, q = abs(a) - b.zw + r, s = vec2(a.x < 0. ? -1. : 1., a.y < 0. ? -1. : 1.); if (q.x > 0. && q.y > 0.) return s * normalize(q); return q.x > q.y ? vec2(s.x, 0.) : vec2(0., s.y); }
vec3 nm(vec2 p, int i) { float re = uShp[i].y, k = clamp((re - max(0., -sd(p, i))) / re, 0., .9995); return vec3(sdg(p, i) * k, sqrt(1. - k * k)); }
float cutS(vec2 p, int i) { return max(sd(p, i), p.y - uShp[i].w); }
float caus(vec2 p) { vec2 cu = (p + uView.zw) / uView.xy; if (cu.x <= 0. || cu.x >= 1. || cu.y <= 0. || cu.y >= 1.) return 0.; return textureLod(uC, cu * uCS, 0.).r; }
vec3 wall(vec2 p) { // what the sun and the lamps do to the wall behind the tanks. Glass full of water throws a light shadow with a dark rim: most of the light gets through, it is only moved
  float m = 0., rim = 0., glow = 0.; vec2 cc = p; float bd = 1e5; for (int i = 0; i < uN; i++) { vec2 off = S.xy / -S.z * (uShp[i].z * .8 + ${WALL}.); float s = cutS(p - off, i), k = smoothstep(13., -13., s); m = max(m, k * mix(1., .40, smoothstep(0., min(uBox[i].w, 60.) * .9, -s))); if (s < bd) { bd = s; cc = uBox[i].xy + off; }
    float r = max(0., cutS(p, i)); glow += uWat[i].z * exp(-r * r / (950. * min(1., uBox[i].w / 44.))) * .5; float c0 = max(0., cutS(p - vec2(3., -5.), i)); rim = max(rim, exp(-c0 * c0 / 60.)); }
  vec2 e = min(p + uView.zw, uView.xy - p - uView.zw); float ed = smoothstep(0., 22., min(e.x, e.y));
  float lid = 0.; for (int i = 0; i < uN; i++) lid = max(lid, uBox[i].y + uBox[i].w); vec3 c = vec3(0.); vec2 px = p - cc;
  for (float k = 0.; k < 6.; k++) { float a = k * 2.39996; vec2 j = vec2(cos(a), sin(a)) * sqrt(k / 6.) * 1.7; c += vec3(caus(cc + px * .994 + j), caus(p + j), caus(cc + px * 1.006 + j)); } c /= 6.; c = c / (1. + .45 * c) * smoothstep(lid + 14., lid - 26., p.y);
  float of = 0.; for (int s = 0; s < uSheets; s++) of = max(of, textureLod(uIn, iuv(p - vec2(12., -17.), float(s)), 2.5).a); for (int i = 0; i < uN; i++) of *= smoothstep(-4., 2., cutS(p - vec2(12., -17.), i)); of *= 1. - m; m = max(m, of * .8);
  float lampN = uWat[0].z; vec3 day = vec3(.700, .728, .742) + vec3(.300, .272, .258) * ((1. - m) + c * vec3(1.02, 1.03, 1.0) * .85); day *= 1. - .10 * rim; vec3 ngt = vec3(1.) + (glow * vec3(1.2, 2.3, 2.3) + c * vec3(1.9, 2.9, 2.8) * lampN);
  return uPage * mix(vec3(1.), mix(day, vec3(1.), uNight), ed) + vec3(.052, .068, .084) * (ngt - 1.) * uNight * ed; }
vec3 world(vec3 P, vec3 d) { // where a ray goes once it has left the glass: the wall close behind, or past it into the room
  if (d.z > -.03) return env(d); float t = (-uShp[0].z - ${WALL}. - P.z) / d.z; vec2 q = P.xy + d.xy * t; float far = length(q - P.xy); if (far > 700.) return env(d); return mix(lin(wall(q)), env(d), smoothstep(110., 620., far)); }
vec4 march(vec3 ro, vec3 rd, float te) { // everything inside sits near a known depth, so step from one depth to the next, front to back, and settle on the exact spot
  vec4 acc = vec4(0.); if (rd.z > -.03) return acc; float lt = -1e4, ls = -1.;
  for (int k = 0; k < uLn; k++) { vec3 l = uLay[k]; float t = (l.x - ro.z) / rd.z;
    if (l.y < 0.) { if (t < l.y * .45 || t > te - l.y * .45) continue; vec2 q = iuv(proj(ro + rd * t), l.z); vec4 z = textureLod(uZ, q, 0.); if (z.a < .02 || abs(z.r / z.a - l.x) > -l.y) continue; vec4 c = textureLod(uIn, q, 0.); acc += (1. - acc.a) * vec4(lin(c.rgb / max(c.a, 1e-3)) * c.a, c.a); if (acc.a > .97) break; continue; } // a fish: one picture standing at its own depth, whole from every side
    if (t < -l.y || t > te + l.y) continue; float T = clamp(t, 0., te); bool ok = false;
    for (int j = 0; j < 3; j++) { vec4 z = textureLod(uZ, iuv(proj(ro + rd * T), l.z), 0.); if (z.a < .5) { ok = false; break; } float zz = z.r / z.a; if (abs(zz - l.x) > l.y) { ok = false; break; } float n = (zz - ro.z) / rd.z; if (n < -1. || n > te + 1.) { ok = false; break; } T = clamp(n, 0., te); ok = true; }
    if (ok) { vec4 c = textureLod(uIn, iuv(proj(ro + rd * T), l.z), 0.); if (c.a > .02 && !(ls == l.z && abs(T - lt) < 5.)) { acc += (1. - acc.a) * vec4(lin(c.rgb / c.a) * c.a, c.a); lt = T; ls = l.z; if (acc.a > .97) break; } } } // fins are see-through, so keep going until the ray is full
  return acc; }
vec3 gravel(vec3 P, int i, bool top) { vec2 q = top ? vec2(P.x, -P.z * .62) + 13. : P.xy; vec3 g = texture(uGrav, q / 92.).rgb; g = pow(g, vec3(1.25)); float dep = top ? 0. : clamp((uWat[i].y - P.y + 3.) / 30., 0., 1.);
  float c = cau(P.xz * 1.1 + P.y); return lin(g * mix(vec3(1.25) * (1. + .9 * c * (1. - dep)) * mix(1., .62, dep), vec3(1.0, .96, .84) * uWat[i].z * (.5 + .8 * c * (1. - dep)) * mix(.9, .35, dep) + .012, uNight)); }
float lev(int i, vec3 P) { return uWat[i].x + wave(i, P.xz); }
vec3 rip(int i, vec3 Q) { vec2 e = vec2(1.6, 0.); vec3 M = normalize(vec3(lev(i, Q - e.xyy) - lev(i, Q + e.xyy), 3.2, (lev(i, Q - e.yyx) - lev(i, Q + e.yyx)) * .5)); M.xz += (vec2(vn(Q.xz * .16 + uT * .9), vn(Q.zx * .16 - uT * .8)) - .5) * .045; return normalize(M); }
vec3 back(vec3 Q, vec3 rr, int i, float n) { // light thrown back by the far wall of the glass comes out of the front again: this is the window seen small and upside down
  float t = (zAt(Q.xy, i) - Q.z) / max(.08, rr.z); for (int j = 0; j < 3; j++) t = mix(t, (zAt(Q.xy + rr.xy * t, i) - Q.z) / max(.08, rr.z), .8); vec3 E = Q + rr * t, o = refract(rr, -nm(E.xy, i), n); return dot(o, o) < .1 ? env(rr) * .5 : env(o); }
vec3 glass(vec2 p, int i, bool mouth) {
  float d = -sd(p, i), re = uShp[i].y, th = clamp(uBox[i].w * .040, 1.9, 4.8), ri = max(re - th, re * .5); vec2 xy = p; float z0 = 0.; for (int j = 0; j < 3; j++) { z0 = zAt(xy, i); xy = uEye + (p - uEye) * (F - z0) / F; } vec3 P = vec3(xy, z0), rd0 = normalize(P - vec3(uEye, F)), N = nm(xy, i);
  if (dot(N, rd0) > -.02) N = normalize(N - rd0 * (dot(N, rd0) + .02));
  float lampL = mix(1., uWat[i].z, uNight), tr = 1.; vec3 col = vec3(0.), ro, rd; bool wet = false, thru = false; float lf = -1e4, men = 0., keep = 1.; vec3 xP = vec3(0.), xD = vec3(0., 0., -1.), xT = vec3(0.);
  if (mouth) { ro = vec3(uEye, F) + rd0 * ((uShp[i].w - uEye.y) / rd0.y); rd = rd0; }
  else { // in through the outer face, across the thickness, through the inner face
    float f1 = schl(-dot(N, rd0), .04); col += f1 * env(reflect(rd0, N)); tr = 1. - f1;
    vec3 C = P - N * re, g = refract(rd0, N, 1. / NG); float bq = re * dot(N, g), disc = bq * bq - (re * re - ri * ri); if (disc < 0.) { vec3 E = P - 2. * bq * g, NE = (E - C) / re, o = refract(g, -NE, NG); xP = E; xD = dot(o, o) < .1 ? reflect(g, -NE) : o; xT = vec3(tr); thru = true; }
    else {
    vec3 Pi = P + g * (-bq - sqrt(disc)), Ni = (Pi - C) / ri; men = 2.4 * exp(-max(0., d - 1.) / 3.); lf = lev(i, Pi) + men; wet = Pi.y < lf;
    float edge = abs(Pi.y - lf); if (!wet && Pi.y - lf < 2.6) { float k = 1. - (Pi.y - lf) / 2.6; Ni = normalize(Ni + vec3(0., 1.1 * k * k, 0.)); } // the water climbs the glass a little: a thin bent line
    if (!wet && uBox[i].w > 30.) { vec2 gq = xy / 9.5, ci = floor(gq); float h = h1(ci + 3.7), hy = (Pi.y - lf) / uBox[i].w; if (h < .30 - hy * .30 && d > 5. && Pi.y - lf > 6.) { vec2 cp = (ci + .28 + .44 * vec2(h1(ci + 9.), h1(ci + 21.))) * 9.5; float r = .9 + 2.0 * h1(ci + 40.) * h1(ci + 55.); vec2 q = (xy - cp) / r / vec2(1., 1.12); float l = dot(q, q); if (l < 1.) Ni = normalize(Ni - vec3(q * 1.0, 0.) * smoothstep(1., .72, l)); } } // drops left behind above the line
    float fi = 0.; rd = refract(g, Ni, wet ? NG / NW : NG);
    if (dot(rd, rd) < .1) { vec3 g2 = reflect(g, Ni), oc = Pi - C; float b2 = dot(oc, g2), t = -b2 + sqrt(max(0., b2 * b2 + re * re - dot(oc, oc))); vec3 E = Pi + g2 * t, o = refract(g2, -(E - C) / re, NG); xP = E; xD = dot(o, o) < .1 ? g2 * vec3(1., 1., 0.) + vec3(0., 0., .01) : o; xT = tr * vec3(.90, .97, .95); thru = true; } else {
    fi = wet ? .0035 : schl(-dot(g, Ni), .04); vec3 r2 = refract(reflect(g, Ni), -N, NG); if (dot(r2, r2) > .1) col += tr * fi * env(r2); tr *= 1. - fi; ro = Pi; tr *= exp((bq + sqrt(disc)) * .004); } } }
  vec3 bP = vec3(0.), bD = vec3(0., 0., 1.), bT = vec3(0.); float bN = 1., path = 0.; vec3 sc = lin(uDeep.rgb * mix(vec3(1.02, 1.05, 1.05), vec3(.16, .50, .56) * lampL, uNight)); const vec3 AB = vec3(.0015, .0004, .0005);
  if (!thru) for (int k = 0; k < 4; k++) {
    float tb = (ro.z + zAt(ro.xy, i)) / max(.05, -rd.z); for (int j = 0; j < 4; j++) { vec2 e = ro.xy + rd.xy * tb; tb = mix(tb, (ro.z + zAt(e, i)) / max(.05, -rd.z), .8); }
    if (rd.z > -.04) tb = 160.;
    float te = tb; int hit = 0; vec3 E = ro + rd * tb; float f0 = ro.y - lev(i, ro) + (wet ? -.05 : .05) - (k == 0 ? men : 0.), f1 = E.y - lev(i, E);
    if (wet ? f1 > 0. : f1 < 0.) { float a = 0., b = tb, fa = f0, fb1 = f1, t = 0.; for (int j = 0; j < 5; j++) { t = clamp(a + (b - a) * fa / (fa - fb1), a, b); vec3 M = ro + rd * t; float fm = M.y - lev(i, M); if (fm * fa > 0.) { a = t; fa = fm; } else { b = t; fb1 = fm; } } te = t; hit = 1; }
    float fl = uWat[i].y; if (fl > uBox[i].y - uBox[i].w) { float hh = fl + (fb(vec2((ro.x + rd.x * 20.) * .11, 3.)) - .5) * 7.; if (k == 0 && ro.y < hh) { te = 0.; hit = 2; } else if (rd.y < 0.) { float tf = max(0., (fl - 2. - ro.y) / rd.y); if (tf < te) { te = tf; hit = 2; } } }
    vec4 o = te > .5 ? march(ro, rd, te) : vec4(0.);
    if (wet) { vec3 ab = exp(-(path + te * .5) * AB); col += tr * o.rgb * ab; tr *= 1. - o.a; float s = 1. - exp(-te * uDeep.a * mix(.24, 1.9, uNight)); float shaft = 1. + mix(.10, .9, uNight) * (cau(vec2((ro.x + rd.x * te * .5) * .8 - ro.y * .5, 40.)) - .3) * clamp(1. - (uWat[i].x - ro.y) / 90., 0., 1.); col += tr * s * sc * shaft * mix(1., .22 + 1.5 * exp(-max(0., uWat[i].x - ro.y - rd.y * te * .5) / max(16., uBox[i].w * .75)), uNight); tr *= 1. - s; path += te; }
    else { col += tr * o.rgb; tr *= 1. - o.a; }
    if (tr < .01) break; vec3 Q = ro + rd * te; vec3 ab = exp(-path * AB);
    if (hit == 2) { col += tr * ab * gravel(Q, i, te > .5); tr = 0.; break; }
    if (hit == 1) { vec3 M = rip(i, Q); float ln = smoothstep(2.2, .4, (Q.z + zAt(Q.xy, i)) * abs(rd.y));
      if (wet) { vec3 q = refract(rd, -M, NW); float fr = dot(q, q) < .1 ? 1. : schl(dot(q, M), .02); if (fr > .5) { rd = reflect(rd, -M); if (rd.z > -.05) { bP = Q; bD = rd; bT = tr * ab; bN = NW; tr = 0.; break; } } else { tr *= 1. - fr; rd = q; wet = false; } }
      else { float fr = schl(dot(-rd, M), .02); col += tr * fr * envL(reflect(rd, M), 1.); tr *= 1. - fr; if (ln > 0.) { col += tr * ln * .55 * lin(vec3(.40, .47, .48)) * mix(1., .10, uNight); tr *= 1. - ln * .55; } rd = refract(rd, M, 1. / NW); wet = true; }
      ro = Q + rd * .05; continue; }
    vec3 B = nm(Q.xy, i); B.z = -B.z; float n = wet ? NW : 1.; vec3 q = wet ? refract(rd, -B, NW) : rd; float fb0 = dot(q, q) < .1 ? 1. : schl(dot(q, B), .045);
    float dl = smoothstep(1.7, .2, abs(Q.y - lev(i, Q) - .6)); if (fb0 < .995) { xP = Q; xD = q; xT = tr * ab * (1. - .336 * dl) * (1. - fb0); } bP = Q; bD = reflect(rd, -B); bT = tr * ab * exp(-te * AB) * fb0; bN = n; tr = 0.; break; }
  if (!thru) col += tr * sc * .6; if (bT.x + bT.y > 1e-3) col += bT * back(bP, bD, i, bN); if (xT.x + xT.y > 1e-4) col += xT * world(xP, xD); if (mouth || thru) return col;
  if (uAlgOn > .5) { vec4 b = uBox[i]; vec2 k = (xy - b.xy) / b.zw * .5 + .5; float a = texture(uAlg, k).r; if (P.y > lf - 1.) a = 0.; float g = fb(xy * .085 + 11.), g2 = vn(xy * .75), g3 = vn(vec2(xy.x * .5, xy.y * .06)); float den = smoothstep(.95 - a * .95, 1.25 - a * .75, g * .95 + g2 * .16 + a * .18);
    vec3 ac = lin(mix(vec3(.13, .19, .035), vec3(.30, .33, .07), g2 * .5 + g * .6) * mix(1.15, .8 * lampL + .01, uNight)); float f1 = schl(-dot(N, rd0), .04); col = mix(col, ac * (1. - f1) + f1 * env(reflect(rd0, N)), den * (.80 + .14 * g3)); }
  float dy = P.y - lf; if (uWat[i].y + 2. < lf) { col *= 1. - .50 * smoothstep(1.5, .1, abs(dy + .3)); col += smoothstep(1.3, .1, abs(dy + 2.1)) * .16 * mix(vec3(1.), vec3(.10, .32, .34) * lampL, uNight); }
  if (P.y < lf - 6. && uBox[i].w > 40.) { vec2 gq = xy / 13., ci = floor(gq); if (h1(ci + 77.) < .05 && d > 8.) { vec2 cp = (ci + .3 + .4 * vec2(h1(ci + 5.), h1(ci + 6.))) * 13.; float r = .8 + 1.0 * h1(ci + 8.), l = length(xy - cp) / r; vec2 q = (xy - cp) / r; float a = smoothstep(1.25, .9, l); col = mix(col, col * mix(1.15, .55, smoothstep(.45, 1., l)), a * .8); col += a * smoothstep(.5, .15, length(q - vec2(-.35, .4))) * .8 * mix(1., .10 * lampL, uNight); } } // air caught on the glass
  col *= mix(vec3(1.), mix(vec3(.60, .72, .71), vec3(.75), uNight), smoothstep(2.0, .2, d) * .75);
  return col; }
vec4 dry(vec2 p, int i) { // what is seen directly and not through the glass: above the rim, or outside the vessel
  vec4 o = vec4(0.); for (int s = 0; s < uSheets; s++) { vec4 z = textureLod(uZ, iuv(p, float(s)), 0.); if (z.a < .5) continue; vec2 q = uEye + (p - uEye) * (F - z.r / z.a) / F; if (q.y < uShp[i].w - 8. && sd(q, i) < 0.) continue; vec4 c = textureLod(uIn, iuv(p, float(s)), 0.); o = o * (1. - c.a) + c; }
  return o * smoothstep(uView.y - uView.w, uView.y - uView.w - uFade, p.y) * smoothstep(-uView.w, -uView.w + uFade * 1.6, p.y); }
float lipY(float x, int i, float side) { float z = zf(-sd(vec2(x, uShp[i].w), i), i) * side; return uEye.y + (uShp[i].w - uEye.y) * F / (F - z); }
vec4 lip(vec2 p, int i, float side) { // the melted rim: a bent glass rod you can see the room through, upside down
  float inX = -sd(vec2(p.x, uShp[i].w), i), r = clamp(uBox[i].w * .026, 1.5, 3.1) * (side > 0. ? 1. : .86); if (inX < -r - 1.) return vec4(0.);
  float dy = p.y - lipY(p.x, i, side), z = F - (uShp[i].w - uEye.y) * F / (p.y - uEye.y), dd = abs(dy); // nearest point on the loop, found from above and from the side, so the ends close round
  if (z * side > -1.) { float az = max(0., abs(z) - uShp[i].z + uShp[i].y), re = uShp[i].y, h = max(0., uShp[i].w - uBox[i].y - uBox[i].w + uShp[i].x); if (az < re) { float q = uShp[i].x - re + sqrt(re * re - az * az); if (q > h) { float ex = uBox[i].z - uShp[i].x + sqrt(q * q - h * h), dx = abs(abs(p.x - uBox[i].x) - ex); dd = inX < 0. ? dx : dd * dx / max(1e-3, length(vec2(dd, dx))); } else if (inX < 0.) return vec4(0.); } else if (inX < 0.) return vec4(0.); } else if (inX < 0.) return vec4(0.);
  float t = dd / r * (dy < 0. ? -1. : 1.); float a = clamp((1. - dd / r) * r * uPx + .5, 0., 1.); if (a <= 0.) return vec4(0.); t = clamp(t, -.98, .98);
  vec3 h = nm(vec2(p.x, uShp[i].w), i); h = normalize(vec3(h.x, 0., h.z * side) * side + vec3(0., 0., .02)); vec3 P = vec3(p.x, uShp[i].w, 0.), rd0 = normalize(P - vec3(uEye, F)), T = cross(vec3(0., 1., 0.), h), N = normalize(vec3(0., 1., 0.) * t + h * sqrt(1. - t * t)); if (dot(N, rd0) > -.05) N = normalize(N - rd0 * (dot(N, rd0) + .05));
  vec3 g = refract(rd0, N, 1. / NG), gp = g - T * dot(g, T); float L = -2. * dot(N, gp) / dot(gp, gp); vec3 M = normalize(N + gp * L), o = refract(g, -M, NG); if (dot(o, o) < .1) o = reflect(g, -M); float fr = schl(-dot(N, rd0), .04);
  return vec4(dsp(world(P, o) * vec3(.80, .90, .88) * (1. - fr) + fr * env(reflect(rd0, N))), a); }
vec4 shade(vec2 p) {
  int i = 0; float best = 1e5; for (int j = 0; j < uN; j++) { float s = sd(p, j); if (s < best) { best = s; i = j; } }
  float cut = uShp[i].w; bool open = cut < uBox[i].y + uBox[i].w - .5; float yf = open ? lipY(p.x, i, 1.) : 1e4, yb = open ? lipY(p.x, i, -1.) : 1e4; float s = open ? max(best, p.y - max(yf, yb)) : best, aa = clamp(.5 - s * uPx, 0., 1.);
  vec3 w = wall(p); vec3 pg = uPage; vec3 hi = step(pg, w); vec3 al3 = mix((pg - w) / pg, (w - pg) / (1. - pg), hi); float al = clamp(max(al3.x, max(al3.y, al3.z)), 0., 1.); vec4 bg = vec4(clamp(w - pg * (1. - al), 0., 1.), al);
  vec4 ob = dry(p, i); vec4 outc = bg * (1. - ob.a) + ob; outc.a = min(1., bg.a * (1. - ob.a) + ob.a);
  vec4 L[2]; L[0] = L[1] = vec4(0.); if (open && p.y > min(yf, yb) - 8.) for (int k = 0; k < 2; k++) L[k] = lip(p, i, float(k) * 2. - 1.);
  if (aa > 0.) { bool above = open && p.y > yf; vec3 g = min(dsp(glass(p, i, above)), 1.); if (above) { vec4 lb = L[0]; g = mix(g, min(lb.rgb, 1.), lb.a); g = g * (1. - ob.a) + ob.rgb; } outc = mix(outc, vec4(g, 1.), aa); }
  else if (open) { vec4 lb = L[0]; lb.a *= 1. - ob.a; outc = mix(outc, vec4(min(lb.rgb, 1.), 1.), lb.a); }
  if (open) { vec4 l = L[1]; outc = mix(outc, vec4(min(l.rgb, 1.), 1.), l.a); }
  return outc; }
void main() { vec2 p = gl_FragCoord.xy / uPx - uView.zw; vec4 c = vec4(0.); for (int k = 0; k < uAA; k++) c += shade(p + (uAA > 1 ? vec2(.25, .125) * (1. - 2. * float(k)) / uPx : vec2(0.))); O = c / float(uAA); }`;

// ---------- context, programs, textures
let gl,
  glc,
  P = {},
  tex = {},
  fbo = {},
  mesh = {},
  maxW = 0,
  maxH = 0,
  maxS = 0;
const U = (p, n) => (p.u[n] ??= gl.getUniformLocation(p.p, n));
function prog(vs, fs) {
  const p = gl.createProgram(),
    sh = [
      [gl.VERTEX_SHADER, vs],
      [gl.FRAGMENT_SHADER, fs],
    ].map(([t, s]) => {
      const o = gl.createShader(t);
      gl.shaderSource(o, s);
      gl.compileShader(o);
      gl.attachShader(p, o);
      return o;
    });
  gl.linkProgram(p);
  return { p, sh, u: {} };
}
async function settle(list) {
  const x = gl.getExtension('KHR_parallel_shader_compile');
  if (x)
    while (!gl.isContextLost() && list.some((q) => !gl.getProgramParameter(q.p, x.COMPLETION_STATUS_KHR)))
      await new Promise((r) => setTimeout(r, 25));
  if (gl.isContextLost()) return;
  for (const q of list)
    if (!gl.getProgramParameter(q.p, gl.LINK_STATUS)) throw new Error(q.sh.map((o) => gl.getShaderInfoLog(o)).join('') || gl.getProgramInfoLog(q.p));
}
const imgs = {},
  art = {},
  fetching = {};
let shapes = {};
const need = (names) =>
  Promise.all(
    names.map(
      (n) =>
        (fetching[n] ??= (async () => {
          const im = new Image();
          im.src = art[n];
          await im.decode();
          imgs[n] = im;
          if (gl && P.glass && !gl.isContextLost()) upload(n);
        })()),
    ),
  );
function upload(n) {
  if (tex[n]) return;
  tex[n] = imageTex(imgs[n], n === 'gravel' || n === 'room');
}
function imageTex(im, repeat) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, im);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
  const a = gl.getExtension('EXT_texture_filter_anisotropic');
  if (a) gl.texParameterf(gl.TEXTURE_2D, a.TEXTURE_MAX_ANISOTROPY_EXT, 4);
  return t;
}
function target(w, h, fmt, mip) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texStorage2D(gl.TEXTURE_2D, mip ? 5 : 1, fmt, w, h);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}
function grid(nx, ny) {
  const v = [],
    e = [],
    w = nx + 1;
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) v.push(i / nx, j / ny);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const a = j * w + i;
      e.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
    }
  return { v, e };
}
function vao(attrs, idx) {
  const a = gl.createVertexArray();
  gl.bindVertexArray(a);
  attrs.forEach(([data, n], i) => {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, n, gl.FLOAT, false, 0, 0);
  });
  const b = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { a, n: idx.length };
}
// The picture of a fish becomes a solid one: a closed body lofted from its outline, thin middle fins, paired fins cut from the same picture, and two eyes.
const FISH = {
  orange: { eye: [0.0867, 0.5191, 0.0112], gill: 0.2, A: [0.236, 0.255, 0.322, 0.34], B: [0.325, 0.345, 0.445, 0.446] },
  sarasa: { eye: [0.0817, 0.542, 0.0103], gill: 0.188, A: [0.222, 0.19, 0.284, 0.29], B: [0.286, 0.302, 0.402, 0.404] },
  calico: { eye: [0.1053, 0.516, 0.0132], gill: 0.222, A: [0.212, 0.186, 0.31, 0.312], B: [0.314, 0.334, 0.46, 0.462] },
};
function fishMesh(k) {
  const T = shapes[k],
    M = FISH[k],
    A = 0.5664,
    Y = (v) => (0.52 - v) * A,
    len = T.root - T.nose;
  const at = (arr, u) => {
    const f = clamp(u, 0, 1) * 32,
      i = Math.min(31, f | 0),
      t = f - i,
      p = (j) => arr[clamp(j, 0, 32)],
      a = p(i - 1),
      b = p(i),
      c = p(i + 1),
      d = p(i + 2);
    return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  };
  const wid = [
    [0, 0.027],
    [0.03, 0.04],
    [0.08, 0.056],
    [0.15, 0.067],
    [0.25, 0.075],
    [0.35, 0.075],
    [0.45, 0.065],
    [0.55, 0.046],
    [0.62, 0.029],
    [0.68, 0.013],
    [0.72, 0.004],
    [1, 0.004],
  ];
  const hw = (u) => {
    const s = clamp(((u - T.nose) / len) * 0.7, 0, 1);
    for (let i = 1; i < wid.length; i++)
      if (s <= wid[i][0]) {
        const [a, x] = wid[i - 1],
          [b, y] = wid[i],
          q = (s - a) / (b - a);
        return lerp(x, y, q);
      }
    return 0;
  };
  const NU = 60,
    NT = 40,
    cap = 0.02,
    uv = [],
    P = [],
    idx = [],
    ring = (i) => {
      const q = i / NU;
      return T.nose + (len + 0.012) * (q < 0.25 ? q * q * 2.2 + q * 0.15 : 0.175 + (q - 0.25) * 1.1);
    };
  const pt = (u, j) => {
    const th = (j / NT) * Math.PI * 2,
      r = Math.min(1, (u - T.nose) / cap),
      e = Math.sqrt(Math.max(0, 1 - (1 - r) ** 2)),
      uu = Math.max(u, T.nose + cap * 0.6),
      t = at(T.top, uu),
      b = at(T.bot, uu),
      m = lerp((T.top[0] + T.bot[0]) / 2, (t + b) / 2, Math.min(1, r)),
      h = ((b - t) / 2) * 1.015 * e,
      w = hw(uu) * e,
      s = Math.sin(th),
      c = Math.cos(th);
    return { u, v: m - h * s, y: Y(m - h * s), z: w * Math.sign(c) * Math.abs(c) ** 0.88, tv: m - h * s * 0.91, tu: Math.max(u, T.nose + 0.01) };
  };
  for (let i = 0; i <= NU; i++)
    for (let j = 0; j <= NT; j++) {
      const u = Math.min(ring(i), T.root + 0.012),
        p = pt(u, j);
      uv.push(p.tu, p.tv);
      P.push(p);
      if (i < NU && j < NT) {
        const a = i * (NT + 1) + j,
          b = a + NT + 1;
        idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  const pos = [],
    nor = [];
  for (let i = 0; i <= NU; i++)
    for (let j = 0; j <= NT; j++) {
      const g = (a, b) => P[clamp(a, 0, NU) * (NT + 1) + ((b + NT) % NT)],
        o = P[i * (NT + 1) + j],
        a = g(i - 1, j),
        b = g(i + 1, j),
        c = g(i, j - 1),
        d = g(i, j + 1),
        ax = -(b.u - a.u),
        ay = b.y - a.y,
        az = b.z - a.z,
        cy = d.y - c.y,
        cz = d.z - c.z;
      let n = [ay * cz - az * cy, -ax * cz, ax * cy];
      const l = Math.hypot(...n);
      n = l < 1e-9 || i === 0 ? [1, 0, 0] : n.map((x) => x / l);
      if (i && n[1] * (o.y - Y(at(T.top, o.u) / 2 + at(T.bot, o.u) / 2)) + n[2] * o.z < 0) n = n.map((x) => -x);
      pos.push(o.u, o.y, o.z, Math.abs(n[2]));
      nor.push(...n);
    }
  const body = vao(
      [
        [uv, 2],
        [pos, 4],
        [nor, 3],
      ],
      idx,
    ),
    g = grid(64, 40),
    sp = [],
    z3 = (n) => new Array(n).fill(0);
  for (let i = 0; i < g.v.length; i += 2) {
    const u = g.v[i],
      v = g.v[i + 1],
      t = at(T.top, u),
      b = at(T.bot, u),
      past = Math.max(0, u - T.root);
    sp.push(Math.max(t - v, v - b, 0) + past * 0.6, v < (t + b) / 2 ? 1 : -1, 0, 0);
  }
  const fin = ([l0, l1, r0, r1], sh) => {
    const f = grid(8, 12),
      q = [],
      w = [];
    for (let i = 0; i < f.v.length; i += 2) {
      const a = f.v[i],
        d = f.v[i + 1],
        um = lerp(l0, r0, a),
        v0 = at(T.bot, um) + 0.004,
        v = lerp(v0, 0.985, d),
        u = lerp(lerp(l0, l1, d), lerp(r0, r1, d), a);
      q.push(u, v);
      w.push(u, Y(at(T.bot, um - sh)) + 0.03, a, (v - v0) * A * 1.06 + 0.008);
    }
    return vao(
      [
        [q, 2],
        [w, 4],
        [z3((f.v.length / 2) * 3), 3],
      ],
      f.e,
    );
  };
  const [eu, ev, er] = M.eye,
    R = er * 2.15,
    ey = grid(20, 10),
    eq = [],
    ed = [];
  for (let i = 0; i < ey.v.length; i += 2) {
    const a = ey.v[i] * Math.PI * 2,
      p = ey.v[i + 1] * Math.PI * 0.5,
      d = [Math.cos(a) * Math.sin(p), Math.sin(a) * Math.sin(p), Math.cos(p)];
    eq.push(eu - d[0] * R, ev - (d[1] * R) / A);
    ed.push(...d, 0);
  }
  const yy = (v) => Y(v),
    hh = (u) => {
      const t = at(T.top, u),
        b = at(T.bot, u),
        q = clamp((ev - (t + b) / 2) / ((b - t) / 2), -1, 1);
      return hw(u) * Math.sqrt(1 - q * q);
    };
  const en = [];
  for (let i = 0; i < ed.length; i += 4) en.push(ed[i], ed[i + 1], ed[i + 2]);
  const root = (r, th) => {
    const u = (r[0] + r[2]) / 2;
    return hw(u) * Math.cos(th);
  };
  const mt = Math.min(...T.top.slice(0, 20)),
    mb = Math.max(...T.bot.slice(0, 20));
  return {
    body,
    mid: vao(
      [
        [g.v, 2],
        [sp, 4],
        [z3((g.v.length / 2) * 3), 3],
      ],
      g.e,
    ),
    A: fin(M.A, 0.03),
    B: fin(M.B, 0),
    eye: vao(
      [
        [eq, 2],
        [ed, 4],
        [en, 3],
      ],
      ey.e,
    ),
    ball: [eu, yy(ev), hh(eu) - R * 0.5, R],
    gill: [M.gill, T.nose],
    cut: [Math.min(M.A[0], M.A[1]) - 0.015, Math.max(M.B[2], M.B[3]) + 0.014, 0, 0],
    span: [Y(mt), Y(mb), Y((T.top[0] + T.bot[0]) / 2) - 0.004, T.root],
    outA: root(M.A, 0.75),
    outB: root(M.B, 1.1),
  };
}
async function build() {
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float'))
    throw new Error('This browser cannot draw the tanks (no float targets).');
  const made = {
    fish: prog(FISH_VS, FISH_FS),
    quad: prog(QUAD_VS, QUAD_FS),
    dot: prog(DOT_VS, DOT_FS),
    cau: prog(CAU_VS, CAU_FS),
    glass: prog(FULL_VS, GLASS_FS),
  };
  P = {};
  tex = {};
  await settle(Object.values(made));
  if (gl.isContextLost()) return;
  for (const n in imgs) upload(n);
  tex.h = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex.h);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R16F, NX, NZ * MAXV);
  for (const [k, v] of [
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
    [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
  ])
    gl.texParameteri(gl.TEXTURE_2D, k, v);
  tex.alg = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex.alg);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, 96, 16);
  for (const [k, v] of [
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
    [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
  ])
    gl.texParameteri(gl.TEXTURE_2D, k, v);
  mesh = {};
  const g = grid(8, 16);
  mesh.quad = vao([[g.v, 2]], g.e);
  const a = gl.createVertexArray(),
    b = gl.createBuffer();
  gl.bindVertexArray(a);
  gl.bindBuffer(gl.ARRAY_BUFFER, b);
  for (let i = 0; i < 2; i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16);
  }
  gl.bindVertexArray(null);
  mesh.dots = { a, b };
  mesh.none = gl.createVertexArray();
  fbo = {};
  sized = 0;
  P = made;
}
let sized = 0;
function targets() {
  const k = dpr(),
    w = Math.ceil(maxW * k),
    h = Math.ceil(maxH * k),
    ws = Math.ceil(maxS * k) + 4,
    key = [w, h, ws].join();
  if (sized === key) return;
  sized = key;
  glc.width = w;
  glc.height = h;
  for (const n of ['in', 'c'])
    if (fbo[n]) {
      if (fbo[n].f.rb) gl.deleteRenderbuffer(fbo[n].f.rb);
      gl.deleteFramebuffer(fbo[n].f);
      fbo[n].t.forEach((t) => gl.deleteTexture(t));
    }
  const mk = (w, h, fm, mip) => {
    const t = fm.map((f, i) => {
        const x = target(w, h, f, mip && !i);
        if (i) {
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        }
        return x;
      }),
      f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    if (mip && fm.length > 1) {
      const r = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, r);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, r);
      f.rb = r;
    }
    t.forEach((x, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, x, 0));
    gl.drawBuffers(t.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    return { f, t, w, h };
  };
  fbo.in = mk(ws, h, [gl.RGBA16F, gl.RGBA16F], true);
  fbo.c = mk(Math.ceil(maxW * CR), Math.ceil(maxH * CR), [gl.RGBA16F], true);
}
const tanks = [];
let starting;
// one WebGL context for the whole page, made when the first control needs it
const start = () =>
  (starting ??= (async () => {
    glc = document.createElement('canvas');
    glc.width = glc.height = 8;
    gl = glc.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('This browser has no WebGL 2.');
    glc.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      P = {};
    });
    glc.addEventListener('webglcontextrestored', () => build().catch(() => {}));
    await build();
    requestAnimationFrame(loop);
  })());

// ---------- a tank: water, contents, and one frame of drawing
class Tank {
  // o: canvas, w, h (canvas size), ox, oy (where the world origin sits, from the top left), eye [x, y], vessels [{ x, y, hw, hh, r, re, hd, cut, level, floor }]
  constructor(o) {
    Object.assign(
      this,
      {
        eye: [0, 0],
        deep: [0.7, 0.9, 0.885, 0.0013],
        fade: 26,
        fish: [],
        dots: [],
        things: [],
        lampOn: 1,
        sheets: 1,
        vis: true,
        wake: 0,
        t: rnd(50),
        hooks: [],
        page: [0.835, 0.855, 0.848],
      },
      o,
    );
    maxW = Math.max(maxW, this.w);
    maxH = Math.max(maxH, this.h);
    maxS = Math.max(maxS, this.w * this.sheets);
    this.ctx = this.canvas.getContext('2d');
    this.canvas.style.width = this.w + 'px';
    this.canvas.style.height = this.h + 'px';
    this.V = this.vessels.map((v) => ({
      r: 0,
      re: v.r,
      cut: 1e4,
      floor: -1e4,
      slope: 0,
      ...v,
      H: new Float32Array(NX * NZ),
      Q: new Float32Array(NX * NZ),
    }));
    this.hbuf = new Float32Array(NX * NZ * MAXV);
    this.motes = Array.from({ length: Math.round(this.V.reduce((a, v) => a + v.hw * v.hh, 0) / 420) }, () => {
      const i = Math.floor(rnd(this.V.length)),
        v = this.V[i];
      return { i, x: v.x + rnd(-1, 1) * v.hw * 0.85, y: v.y + rnd(-1, 1) * v.hh * 0.85, z: rnd(-1, 1) * v.hd * 0.7, s: rnd(9), r: rnd(0.35, 0.8) };
    });
    tanks.push(this);
    this.eyes = new IntersectionObserver((e) => (this.vis = e.at(-1).isIntersecting), { rootMargin: '80px' });
    this.eyes.observe(this.canvas);
  }
  stop() {
    this.eyes.disconnect();
    const i = tanks.indexOf(this);
    if (i >= 0) tanks.splice(i, 1);
  }
  sd(v, x, y) {
    const qx = Math.abs(x - v.x) - v.hw + v.r,
      qy = Math.abs(y - v.y) - v.hh + v.r;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - v.r;
  }
  zf(v, d) {
    d = clamp(d, 0, v.re);
    return v.hd - v.re + Math.sqrt(Math.max(0, v.re * v.re - (v.re - d) ** 2));
  }
  cell(v, x, z) {
    return (
      clamp(Math.round(((z / v.hd) * 0.5 + 0.5) * (NZ - 1)), 0, NZ - 1) * NX +
      clamp(Math.round((((x - v.x) / v.hw) * 0.5 + 0.5) * (NX - 1)), 0, NX - 1)
    );
  }
  surf(v, x, z = 0) {
    return v.level + v.H[this.cell(v, x, z)];
  }
  // push the surface: a dent of `a` px, `r` px wide
  poke(v, x, z, a, r = 7) {
    const dx = (2 * v.hw) / (NX - 1),
      dz = (2 * v.hd) / (NZ - 1);
    for (let j = 0; j < NZ; j++)
      for (let i = 0; i < NX; i++) {
        const X = v.x - v.hw + i * dx - x,
          Z = -v.hd + j * dz - z;
        v.H[j * NX + i] -= a * Math.exp(-(X * X + Z * Z * 0.5) / (r * r));
      }
  }
  slosh(v, s) {
    v.slope = clamp(v.slope + s, -0.6, 0.6);
  }
  water(v, dt) {
    const { H, Q } = v,
      dx = (2 * v.hw) / (NX - 1),
      dz = (2 * v.hd) / (NZ - 1),
      h = 1 / 240,
      c = Math.min(240, (0.55 * Math.min(dx, dz)) / h),
      c2 = c * c;
    v.left = (v.left || 0) + dt;
    const n = Math.min(9, Math.floor(v.left / h));
    v.left = Math.min(h, v.left - n * h);
    let s = 0; // fixed steps: a wave speed that follows the frame rate makes uneven frames pump the water up into spikes
    for (let k = 0; k < n; k++) {
      for (let j = 0; j < NZ; j++)
        for (let i = 0; i < NX; i++) {
          const a = j * NX + i,
            m = H[a],
            l = i ? H[a - 1] : m + v.slope * dx,
            r = i < NX - 1 ? H[a + 1] : m - v.slope * dx,
            u = j ? H[a - NX] : m,
            d = j < NZ - 1 ? H[a + NX] : m;
          Q[a] += c2 * ((l + r - 2 * m) / (dx * dx) + (u + d - 2 * m) / (dz * dz)) * h;
        }
      const dm = Math.exp(-1.5 * h);
      for (let a = 0; a < H.length; a++) {
        Q[a] *= dm;
        H[a] += Q[a] * h;
      }
    }
    for (let j = 0; j < NZ; j++)
      for (let i = 1; i < NX - 1; i++) {
        const a = j * NX + i;
        H[a] += ((H[a - 1] + H[a + 1]) * 0.5 - H[a]) * Math.min(0.5, dt * 5);
      }
    for (const x of H) s += x;
    s /= H.length;
    for (let a = 0; a < H.length; a++) H[a] = clamp(H[a] - s, -16, 16);
    v.slope *= Math.exp(-dt * 9);
  }
  bubble(x, y, z, r = 1.6, i = 0) {
    this.dots.push({ k: 1, x, y, z, r, i, s: rnd(9), a: 1, vy: 0 });
  }
  splash(v, x, z, n, pow) {
    const y = this.surf(v, x, z);
    for (let i = 0; i < n; i++)
      this.dots.push({
        k: 3,
        x: x + rnd(-4, 4),
        y: y + 2,
        z: z + rnd(-6, 6),
        r: rnd(0.8, 2.5),
        vx: rnd(-1, 1) * pow * 0.32,
        vy: rnd(0.45, 1) * pow,
        vz: rnd(-30, 30),
        a: 1,
        i: this.V.indexOf(v),
      });
    for (let i = 0; i < n * 0.7; i++) this.bubble(x + rnd(-8, 8), y - rnd(4, 22), z + rnd(-8, 8), rnd(0.7, 2.1), this.V.indexOf(v));
  }
  flake(x, y, z = rnd(-8, 8), i = 0) {
    const f = { k: 2, x, y, z, r: rnd(2, 3.2), vx: rnd(-14, 14), vy: rnd(-30, 0), a: 1, s: rnd(1), w: rnd(6), i, age: 0, soak: rnd(1.6, 4.5) };
    this.dots.push(f);
    return f;
  }
  step(dt) {
    this.t += dt;
    for (const v of this.V) this.water(v, dt);
    for (const f of this.fish) f.step(dt);
    this.tick?.(dt);
    for (const d of this.dots) {
      const v = this.V[d.i],
        top = this.surf(v, d.x, d.z);
      if (d.k === 1) {
        d.vy += (34 + d.r * 14 - d.vy) * Math.min(1, dt * 5);
        d.y += d.vy * dt;
        d.x += Math.sin(this.t * 7 + d.s) * 7 * dt;
        const e = -this.sd(v, d.x, d.y);
        if (e < d.r + 3) d.x += Math.sign(v.x - d.x) * (d.r + 3 - e) * 0.5;
        if (d.y > top - d.r * 0.4) {
          d.pop = (d.pop || 0) + dt;
          d.y = top - d.r * 0.4;
          d.vy = 0;
          if (d.pop > 0.12 + d.s * 0.06) d.a = 0;
        }
      } else if (d.k === 3) {
        d.vy -= 1300 * dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.z += d.vz * dt;
        const e = -this.sd(v, d.x, d.y);
        if (e > 0 && d.y < v.y - v.hh + 5) d.a = 0;
        if (d.y < top && d.vy < 0) {
          if (e > 0) this.poke(v, d.x, d.z, d.r * 0.5, 3);
          d.a = 0;
        } else if (d.y < v.cut && e < 3 && e > -30 && v.cut < 9e3) {
          d.x += Math.sign(v.x - d.x) * (3 - e);
          d.vx *= -0.2;
        }
      } else if (d.k === 2) {
        d.age += dt;
        if (d.y > top + 0.5) {
          d.vy -= 560 * dt;
          d.vy = Math.max(d.vy, -230);
          d.w += dt * 6;
          if (d.y + d.vy * dt <= top) {
            this.poke(v, d.x, d.z, 0.9, 4);
            d.vy = 0;
            d.y = top;
            d.vx *= 0.3;
            this.onland?.(d);
          }
        } else if (d.age < d.soak) {
          d.y = top;
          d.vx *= Math.exp(-dt * 1.5);
          d.w += dt * 0.4;
        } else {
          d.vy += (-15 - d.vy) * dt * 2;
          d.vx = Math.sin(this.t * 2 + d.s * 20) * 9;
          d.w += dt * 1.2;
        }
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        const e = -this.sd(v, d.x, d.y),
          under = d.y < top + 4;
        if (under && e < 5) d.x += Math.sign(v.x - d.x) * Math.min(3, 5 - e) * 0.4;
        const bed = Math.max(v.floor + 2, v.y - v.hh + 7);
        if (under && d.y < bed) {
          d.vy = d.vx = 0;
          d.y = bed;
        }
        if (d.age > 14) d.a = 0;
      }
    }
    if (this.dots.some((d) => d.a <= 0)) this.dots = this.dots.filter((d) => d.a > 0);
  }
  draw() {
    if (!P.glass || gl.isContextLost()) return false;
    targets();
    const k = dpr(),
      W = Math.round(this.w * k),
      H = Math.round(this.h * k),
      n = this.V.length,
      oyB = this.h - this.oy;
    if (this.canvas.width !== W || this.canvas.height !== H) {
      this.canvas.width = W;
      this.canvas.height = H;
    }
    const box = [],
      shp = [],
      wat = [],
      N = scene.night;
    for (const v of this.V) {
      box.push(v.x, v.y, v.hw, v.hh);
      shp.push(v.r, v.re, v.hd, v.cut);
      wat.push(v.level, v.floor, lerp(1, this.lampOn, N), 0);
    }
    this.V.forEach((v, i) => this.hbuf.set(v.H, i * NX * NZ));
    gl.bindTexture(gl.TEXTURE_2D, tex.h);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NX, NZ * MAXV, gl.RED, gl.FLOAT, this.hbuf);
    const use = (p) => {
      gl.useProgram(p.p);
      gl.uniform1i(U(p, 'uN'), n);
      gl.uniform4fv(U(p, 'uBox'), box);
      gl.uniform4fv(U(p, 'uShp'), shp);
      gl.uniform4fv(U(p, 'uWat'), wat);
      gl.uniform4f(U(p, 'uView'), this.w, this.h, this.ox, oyB);
      gl.uniform2f(U(p, 'uEye'), ...this.eye);
      gl.uniform1f(U(p, 'uT'), this.t);
      gl.uniform1f(U(p, 'uNight'), N);
      gl.uniform1f(U(p, 'uLamp'), this.lampOn);
      gl.uniform4f(U(p, 'uDeep'), ...this.deep);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, tex.h);
      gl.uniform1i(U(p, 'uH'), 1);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(U(p, 'uTex'), 0);
      return p;
    };
    // 1. inside
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo.in.f);
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const list = [...this.things.filter((t) => !t.off).map((t) => ({ z: t.z, t })), ...this.fish.map((f) => ({ z: f.z, f }))].sort(
      (a, b) => a.z - b.z,
    );
    let cur = null;
    const dots = (lo, hi) => {
      const a = [];
      for (const m of this.motes) {
        if (m.z < lo || m.z >= hi) continue;
        const v = this.V[m.i],
          y = m.y + Math.sin(this.t * 0.23 + m.s) * 9,
          x = m.x + Math.sin(this.t * 0.31 + m.s * 3) * 8;
        if (y < this.surf(v, x) - 3 && y > v.floor && -this.sd(v, x, y) > 5) a.push(x, y, m.z, m.r, 0, 0, 0.22, 0);
      }
      for (const d of this.dots) if (d.z >= lo && d.z < hi) a.push(d.x, d.y, d.z, d.r, d.k, d.k === 2 ? d.s : 0, d.a, d.w || 0);
      if (!a.length) return;
      const p = use(P.dot);
      cur = p;
      gl.uniform1f(U(p, 'uPx'), k);
      gl.uniform1f(U(p, 'uWet'), 0.5);
      gl.uniform1f(U(p, 'uTop'), this.V[0].level);
      gl.bindVertexArray(mesh.dots.a);
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.dots.b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a), gl.STREAM_DRAW);
      gl.drawArrays(gl.POINTS, 0, a.length / 8);
    };
    dots(-1e4, 0);
    for (const { t, f } of list) {
      gl.viewport(((t || f).sheet || 0) * W, 0, W, H);
      if (t) {
        const p = cur === P.quad ? cur : (cur = use(P.quad)),
          v = this.V[t.v || 0];
        gl.uniform1i(U(p, 'uMode'), t.mode);
        gl.uniform3f(U(p, 'uPos'), t.x, t.y, t.z);
        gl.uniform4f(U(p, 'uQ'), t.w, t.h, t.a || 0, t.e || 0);
        gl.uniform1f(U(p, 'uWet'), t.dry ? 0 : 1);
        gl.uniform1f(U(p, 'uTop'), v.level);
        gl.bindTexture(gl.TEXTURE_2D, tex[t.tex || 'marimo']);
        gl.bindVertexArray(mesh.quad.a);
        gl.drawElements(gl.TRIANGLES, mesh.quad.n, gl.UNSIGNED_SHORT, 0);
      } else {
        const p = cur === P.fish ? cur : (cur = use(P.fish)),
          v = this.V[f.v],
          m = (mesh[f.kind] ??= fishMesh(f.kind));
        gl.useProgram(p.p);
        gl.uniform4fv(U(p, 'uSp'), f.spine);
        gl.uniformMatrix3fv(U(p, 'uR'), false, f.R);
        gl.uniform3f(U(p, 'uPos'), f.x, f.y, f.z);
        gl.uniform1f(U(p, 'uL'), f.L);
        gl.uniform1f(U(p, 'uYc'), 0.52);
        gl.uniform1f(U(p, 'uWet'), f.y < this.surf(v, f.x, f.z) ? 1 : 0);
        gl.uniform1f(U(p, 'uTop'), v.level);
        gl.uniform4f(U(p, 'uLive'), f.phase, f.amp, f.breath, f.gape);
        gl.uniform4f(U(p, 'uBall'), ...m.ball);
        gl.uniform2f(U(p, 'uGill'), ...m.gill);
        gl.uniform4f(U(p, 'uCut'), ...m.cut);
        gl.uniform4f(U(p, 'uSpan'), ...m.span);
        gl.uniformMatrix3fv(U(p, 'uRoom'), false, ROOM);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, tex[f.kind + '-front']);
        gl.uniform1i(U(p, 'uFace'), 2);
        gl.activeTexture(gl.TEXTURE7);
        gl.bindTexture(gl.TEXTURE_2D, tex.room);
        gl.uniform1i(U(p, 'uEnv'), 7);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, tex[f.kind]);
        const near = f.R[8] >= 0 ? 1 : -1,
          part = (o, mode, s) => {
            gl.uniform1i(U(p, 'uMode'), mode);
            gl.uniform1f(U(p, 'uSide'), s);
            gl.bindVertexArray(o.a);
            gl.drawElements(gl.TRIANGLES, o.n, gl.UNSIGNED_SHORT, 0);
          },
          fin = (o, s, a, tw, out, sh) => {
            gl.uniform4f(U(p, 'uFin'), a, tw, out, sh);
            part(o, 2, s);
          },
          i = (s) => (s > 0 ? 0 : 1);
        gl.enable(gl.DEPTH_TEST);
        gl.depthMask(true);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        part(m.body, 0, 1);
        part(m.eye, 3, 1);
        part(m.eye, 3, -1);
        gl.depthMask(false);
        for (const s of [-near, near]) {
          if (s === near) part(m.mid, 1, 1);
          fin(m.B, s, 0.42 + 0.1 * Math.sin(this.t * 1.7 + f.seed + s), 0.1, m.outB, 0);
          fin(m.A, s, f.pec[i(s)], f.row[i(s)], m.outA, 0.03);
        }
        gl.depthMask(true);
        gl.disable(gl.DEPTH_TEST);
      }
    }
    gl.viewport(0, 0, W, H);
    dots(0, 1e4);
    gl.bindTexture(gl.TEXTURE_2D, fbo.in.t[0]);
    gl.generateMipmap(gl.TEXTURE_2D);
    // 2. caustics
    const cw = Math.round(this.w * CR),
      ch = Math.round(this.h * CR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo.c.f);
    gl.viewport(0, 0, cw, ch);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.blendFunc(gl.ONE, gl.ONE);
    let p = use(P.cau);
    gl.uniform1f(U(p, 'uCpx'), CR);
    gl.bindVertexArray(mesh.none);
    for (let i = 0; i < n; i++) {
      const v = this.V[i],
        st = Math.sqrt((4 * v.hw * v.hh) / (scene.aa > 1 ? 9000 : 5000)),
        gx = Math.ceil((2 * v.hw) / st),
        gy = Math.ceil((2 * v.hh) / st);
      gl.uniform1i(U(p, 'uI'), i);
      gl.uniform2i(U(p, 'uG'), gx, gy);
      gl.drawArrays(gl.POINTS, 0, gx * gy);
    }
    gl.bindTexture(gl.TEXTURE_2D, fbo.c.t[0]);
    gl.generateMipmap(gl.TEXTURE_2D);
    // 3. glass
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.disable(gl.BLEND);
    p = use(P.glass);
    const bind = (u, t, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.uniform1i(U(p, u), i);
    };
    bind('uIn', fbo.in.t[0], 2);
    bind('uZ', fbo.in.t[1], 3);
    bind('uC', fbo.c.t[0], 4);
    bind('uGrav', tex.gravel || tex.room, 5);
    bind('uEnv', tex.room, 7);
    gl.uniformMatrix3fv(U(p, 'uRoom'), false, ROOM);
    gl.uniform1i(U(p, 'uAA'), scene.aa);
    bind('uAlg', tex.alg, 6);
    if (this.algae) {
      gl.activeTexture(gl.TEXTURE6);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 96, 16, gl.RED, gl.UNSIGNED_BYTE, this.algae);
    }
    const lay = [];
    for (const f of this.fish) lay.push([f.z, -f.L * 0.62, f.sheet || 0]);
    for (const t of this.things) if (!t.off) lay.push([t.z, t.mode ? 2 : t.w * 0.5, t.sheet || 0]);
    if (this.dots.length) for (const q of [0.45, 0.15, -0.15, -0.45]) lay.push([this.V[0].hd * q, this.V[0].hd * 0.16, 0]);
    lay.sort((a, b) => b[0] - a[0]);
    gl.uniform1i(U(p, 'uSheets'), this.sheets);
    gl.uniform1i(U(p, 'uLn'), Math.min(44, lay.length));
    if (lay.length) gl.uniform3fv(U(p, 'uLay'), lay.slice(0, 44).flat());
    gl.uniform1f(U(p, 'uAlgOn'), this.algae ? 1 : 0);
    gl.uniform2f(U(p, 'uInS'), W / fbo.in.w, H / fbo.in.h);
    gl.uniform2f(U(p, 'uCS'), cw / fbo.c.w, ch / fbo.c.h);
    gl.uniform1f(U(p, 'uPx'), k);
    gl.uniform1f(U(p, 'uFade'), this.fade);
    gl.uniform3f(U(p, 'uPage'), ...this.page);
    gl.bindVertexArray(mesh.none);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE0);
    const c = this.ctx;
    c.globalCompositeOperation = 'copy';
    c.drawImage(glc, 0, glc.height - H, W, H, 0, 0, W, H);
  }
}

let last = 0,
  slow = 0,
  seen = 0;
// a slow machine gives up the second sample first, then sharpness. It never climbs back, so the picture cannot flicker between the two
function ease(ms) {
  if (scene.hold || ms > 120 || ms <= 0) return;
  seen++;
  slow += (ms - slow) * 0.04;
  if (seen < 70 || slow < 21) return;
  if (scene.aa > 1) scene.aa = 1;
  else if (dpr() > 1) scene.cap = Math.max(1, dpr() - 0.5);
  else return;
  seen = 0;
  slow = 0;
}
function frame(now) {
  if (tanks.some((t) => t.vis)) ease(now - last);
  const dt = Math.min(0.034, Math.max(0, (now - last) / 1000));
  last = now;
  dusk(dt);
  for (const t of [...tanks]) {
    if (!t.vis || (scene.still && !(t.wake > 0) && t.drawn)) continue;
    t.wake = Math.max(0, t.wake - dt);
    for (const h of [...t.hooks]) h(dt);
    t.step(dt);
    if (t.draw() !== false && !t.drawn) {
      t.drawn = true;
      t.onfirst?.();
    }
  }
}
function loop(now) {
  if (!scene.manual) frame(now);
  requestAnimationFrame(loop);
}
// A goldfish: a bending spine, burst-and-coast swimming, and a short list of things it cares about.
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)),
  G = 1500;
class Fish {
  constructor(tank, o = {}) {
    Object.assign(
      this,
      {
        tank,
        v: 0,
        kind: 'orange',
        L: 60,
        z: 0,
        yaw: rnd() < 0.5 ? 0 : Math.PI,
        pitch: 0,
        roll: 0,
        speed: 0,
        vy: 0,
        turn: 0,
        bend: 0,
        phase: rnd(6),
        amp: 0.05,
        mode: 'wander',
        next: 0,
        fear: 0,
        pep: 1,
        home: null,
        seed: rnd(100),
      },
      o,
    );
    const v = tank.V[this.v];
    this.x ??= v.x + rnd(-0.5, 0.5) * v.hw;
    this.y ??= v.y;
    this.goal = { x: this.x, y: this.y, z: this.z };
    this.spine = new Float32Array(SP * 4);
    this.R = new Float32Array(9);
    this.pec = [0.6, 0.6];
    this.row = [0, 0];
    this.breath = 0;
    this.gape = 0;
    this.pose(0);
    if (tank.sheets > 1) {
      const n = Array(tank.sheets - 1).fill(0);
      for (const o of tank.fish) n[o.sheet - 1]++;
      this.sheet = 1 + n.indexOf(Math.min(...n));
    }
    tank.fish.push(this);
  }
  get vessel() {
    return this.tank.V[this.v];
  }
  get mouth() {
    return { x: this.x + this.R[0] * this.L * 0.34, y: this.y + this.R[1] * this.L * 0.34 - this.L * 0.02 };
  }
  go(x, y, speed = 160, z = 0) {
    this.mode = 'go';
    this.goal = { x, y, z };
    this.vmax = speed;
  }
  // dropped in from above
  drop(y, vx = 0) {
    this.y = y;
    this.mode = 'air';
    this.vup = -120;
    this.vx = vx;
    this.out = true;
    this.air = 0;
    this.jump = { to: this.v };
    this.pitch = -0.5;
    return this;
  }
  wander() {
    this.mode = 'wander';
    this.next = 0;
  }
  // the C-start: a hard bend away from the scare, then off
  startle(x, y, k = 1) {
    if (this.mode === 'air' || this.mode === 'net') return;
    this.fear = 1;
    const away = this.x >= x ? 1 : -1,
      v = this.vessel;
    this.kick = 0.09;
    this.goal = {
      x: clamp(this.x + away * v.hw * rnd(0.6, 1.2), v.x - v.hw * 0.7, v.x + v.hw * 0.7),
      y: clamp(this.y + (this.y >= y ? 1 : -1) * rnd(4, 14), v.y - v.hh * 0.6, v.level - this.L * 0.25),
      z: rnd(-0.4, 0.4) * v.hd,
    };
    if (this.mode !== 'go') {
      this.mode = 'dart';
      this.next = rnd(0.5, 0.9);
    }
    this.vmax = 420 * k;
  }
  // out of one bowl and into the next, over both rims
  leap(to, done) {
    const a = this.vessel,
      b = this.tank.V[to],
      x1 = b.x,
      y1 = b.level,
      apex = Math.max(a.cut, b.cut) + this.L * 0.36 + 6 + Math.abs(b.x - a.x) * 0.05;
    this.mode = 'crouch';
    this.next = 0.16;
    this.jump = { to, x1, y1, apex, done };
    this.goal = { x: a.x - Math.sign(b.x - a.x) * a.hw * 0.25, y: a.y - a.hh * 0.3, z: 0 };
    this.vmax = 260;
    this.kick = 0.1;
  }
  step(dt) {
    const { tank: T, L } = this,
      v = this.vessel;
    this.next -= dt;
    this.fear = Math.max(0, this.fear - dt * 0.8);
    const top = T.surf(v, this.x, this.z);
    if (this.mode === 'net') {
      this.amp = lerp(this.amp, 0.5, dt * 8);
      this.phase += dt * 34;
      this.bend = Math.sin(this.phase * 0.3) * 0.5;
      this.yaw += wrap((Math.cos(this.yaw) > 0 ? 0.5 : Math.PI - 0.5) - this.yaw) * dt * 5;
      this.pitch = lerp(this.pitch, 0.1, dt * 6);
      this.pose(dt);
      return;
    }
    if (this.mode === 'crouch') {
      if (this.next <= 0) {
        const j = this.jump,
          up = Math.sqrt(2 * G * Math.max(8, j.apex - this.y)),
          tt = up / G + Math.sqrt((2 * Math.max(4, j.apex - j.y1)) / G);
        this.mode = 'air';
        this.vx = (j.x1 - this.x) / tt;
        this.vup = up;
        this.out = false;
        this.air = 0;
      }
    }
    if (this.mode === 'air') {
      const j = this.jump;
      this.air += dt;
      this.vup -= G * dt;
      this.x += this.vx * dt;
      this.y += this.vup * dt;
      this.z = lerp(this.z, 0, dt * 14);
      const f = Math.cos(this.yaw),
        want = this.vx >= 0 ? 0 : Math.PI;
      this.yaw += wrap(want - this.yaw) * Math.min(1, dt * 22);
      this.pitch = lerp(this.pitch, clamp(Math.atan2(this.vup, Math.abs(this.vx) + 60), -1.25, 1.25), Math.min(1, dt * 20));
      this.amp = lerp(this.amp, 0.42, dt * 12);
      this.phase += dt * 42;
      this.bend = lerp(this.bend, 0, dt * 8);
      if (!this.out && this.y > v.level) {
        this.out = true;
        T.poke(v, this.x, 0, -9, 10);
        T.splash(v, this.x, 0, 9, 230);
        T.onsplash?.('out', this);
      }
      if (this.vup < 0 && this.out && this.y < T.V[j.to].level + L * 0.05) {
        this.v = j.to;
        const w = this.vessel;
        T.poke(w, this.x, 0, 13, 11);
        T.splash(w, this.x, 0, 14, 260);
        T.slosh(w, Math.sign(this.vx) * 0.25);
        T.onsplash?.('in', this);
        this.mode = 'go';
        this.speed = 200;
        this.vy = -170;
        this.goal = { x: w.x + Math.sign(this.vx) * w.hw * 0.3, y: w.y - w.hh * 0.25, z: 0 };
        this.vmax = 240;
        this.next = 0.5;
        this.after = 0.6;
        j.done?.();
      }
      this.pose(dt);
      return;
    }
    if (this.after > 0 && (this.after -= dt) <= 0) this.wander();
    const deep = top - v.floor,
      low = v.floor > -9e3 ? v.floor : v.y - v.hh;
    if (top - low < L * 0.3) {
      // not enough water left to stand up in
      this.mode = 'stranded';
      this.roll = lerp(this.roll, 1.15, dt * 4);
      this.pitch = lerp(this.pitch, 0, dt * 6);
      this.speed *= Math.exp(-dt * 4);
      this.vup = (this.vup || 0) - 700 * dt;
      this.y += this.vup * dt;
      const fl = low + L * 0.055 + 2;
      if (this.y < fl) {
        this.y = fl;
        this.vup = 0;
        if (this.next <= 0) {
          this.next = rnd(0.18, 0.75);
          this.vup = rnd(30, 85);
          this.flop = rnd() < 0.5 ? 1 : -1;
          T.onflop?.(this);
        }
      }
      this.flop = (this.flop || 0) * Math.exp(-dt * 5);
      this.bend = lerp(this.bend, this.flop * 1.3, dt * 18);
      this.phase += dt * 5;
      this.amp = lerp(this.amp, 0.06, dt * 4);
      this.contain(dt);
      this.pose(dt);
      return;
    }
    if (this.mode === 'stranded') {
      this.mode = 'wander';
      this.next = 0;
      this.vup = 0;
    }
    this.roll = lerp(this.roll, 0, dt * 4);
    // choose
    let g = this.goal,
      vmax = this.vmax || 60;
    const food = T.dots.filter((d) => d.k === 2 && d.i === this.v && !d.dead && -T.sd(v, d.x, d.y) > 4 && d.y < top + 26);
    if (food.length && this.mode !== 'go' && this.mode !== 'dart' && this.mode !== 'crouch') {
      const m = this.mouth;
      let best = 1e9,
        pick = null;
      for (const d of food) {
        const k = Math.hypot(d.x - m.x, (d.y - m.y) * 1.2) + (d.by && d.by !== this ? 70 : 0);
        if (k < best) {
          best = k;
          pick = d;
        }
      }
      pick.by = this;
      const s = Math.sign(pick.x - this.x) || 1;
      g = { x: pick.x - s * L * 0.31, y: Math.min(pick.y - L * 0.05, top - L * 0.1), z: pick.z };
      vmax = 190 * this.pep;
      if (Math.hypot(pick.x - m.x, pick.y - m.y) < 7 + L * 0.08) {
        pick.a = 0;
        pick.dead = true;
        this.gulp = 0.22;
        T.poke(v, pick.x, 0, 1.6, 5);
        T.bubble(m.x, m.y, this.z, rnd(0.8, 1.6), this.v);
        T.oneat?.(this, pick);
      }
      this.eating = 0.4;
    } else if (this.mode === 'wander' || (this.mode === 'dart' && this.next <= 0)) {
      if (this.mode === 'dart') {
        this.mode = 'wander';
        this.next = 0;
      }
      if (this.next <= 0) {
        this.next = rnd(1.4, 4.6);
        const h = this.home,
          span = Math.max(4, v.hw - L * 0.3),
          yl = low + L * 0.24,
          yh = Math.min(top - L * 0.22, v.y + v.hh - L * 0.2);
        this.goal = h
          ? { x: h.x + rnd(-h.r, h.r), y: h.y + rnd(-1, 1) * Math.min(h.r * 0.5, h.ry ?? 7), z: rnd(-0.3, 0.3) * v.hd }
          : { x: v.x + rnd(-1, 1) * span, y: yh > yl ? rnd(yl, yh) : (yl + yh) / 2, z: rnd(-0.55, 0.55) * v.hd };
        this.vmax = rnd(26, 62) * this.pep;
      }
      g = this.goal;
      vmax = this.vmax;
      const c = T.curious;
      if (c && !h1Busy(this) && this.fear <= 0) {
        g = { x: c.x - Math.sign(c.x - this.x || 1) * L * 0.32, y: clamp(c.y, low + L * 0.2, top - L * 0.2), z: v.hd * 0.35 };
        vmax = 75;
      }
    }
    // steer
    const dx = g.x - this.x,
      dz = g.z - this.z,
      dist = Math.hypot(dx, dz * 0.7),
      rest = dist < L * 0.1;
    const face = this.face ?? (Math.cos(this.yaw) >= 0 ? 1 : -1);
    let want = rest ? (face > 0 ? 0 : Math.PI) + Math.sin(T.t * 0.5 + this.seed) * 0.28 : Math.atan2(clamp(dz, -L * 0.5, L * 0.5) * 0.8, dx);
    if (this.stare) want = Math.PI / 2 + (this.x < v.x ? -0.72 : 0.72) + Math.sin(T.t * 0.7) * 0.1;
    let dy = wrap(want - this.yaw);
    if (Math.abs(dy) > 2.2) {
      const s = Math.sin(this.yaw + 0.001);
      dy = (Math.cos(this.yaw) > 0 ? 1 : -1) * Math.abs(dy);
      if (this.z > v.hd * 0.3) dy = -dy;
      if (Math.abs(this.turn) > 1.5) dy = Math.sign(this.turn) * Math.abs(dy);
    }
    const scared = this.kick > 0 || this.mode === 'dart' || vmax > 220;
    this.kick = Math.max(0, (this.kick || 0) - dt);
    const tw = clamp(dy * (scared ? 13 : 5), -1, 1) * Math.min(scared ? 15 : vmax > 120 ? 9 : 4.6, Math.abs(dy) * (scared ? 16 : 6));
    this.turn = lerp(this.turn, tw, Math.min(1, dt * (scared ? 22 : 8)));
    this.yaw = wrap(this.yaw + this.turn * dt);
    this.bend = lerp(this.bend, clamp(this.turn * 0.13, -1.25, 1.25), Math.min(1, dt * 16));
    const beat = this.mode === 'wander' && !this.eating ? 0.45 + 0.75 * Math.max(0, Math.sin(T.t * 2.3 + this.seed)) : 1;
    const line = Math.max(0, Math.cos(dy));
    const sp = rest ? 0 : Math.min(vmax * beat, dist * (scared ? 7 : 3.2)) * line * line;
    const push = Math.max(0, sp - this.speed);
    this.speed = lerp(this.speed, sp, Math.min(1, dt * (sp > this.speed ? (scared ? 16 : 5) : scared ? 5 : 1.9)));
    this.eating = Math.max(0, (this.eating || 0) - dt);
    this.vy = lerp(
      this.vy,
      clamp((g.y - this.y) * 3.2, -vmax * 0.8 - 12, vmax * 0.8 + 12) + Math.sin(T.t * 1.3 + this.seed) * 1.6,
      Math.min(1, dt * (scared ? 12 : 4)),
    );
    this.pitch = lerp(
      this.pitch,
      clamp(Math.atan2(this.vy, Math.max(this.speed, 46)) * 0.8 + (this.eating ? 0.28 : 0), -0.75, 0.8),
      Math.min(1, dt * 7),
    );
    this.x += Math.cos(this.yaw) * Math.cos(this.pitch * 0.5) * this.speed * dt;
    this.z += Math.sin(this.yaw) * this.speed * dt;
    this.y += this.vy * dt;
    const drive = clamp(push / 90, 0, 1);
    this.amp = lerp(this.amp, 0.05 + drive * 0.34 + clamp((this.speed / L) * 0.055, 0, 0.26), Math.min(1, dt * 9));
    this.phase += dt * (3.4 + drive * 16 + (this.speed / L) * 6.5);
    if (this.mode === 'wander' && !this.home)
      for (const o of T.fish)
        if (o !== this && o.v === this.v && o.mode === 'wander') {
          const a = (this.x - o.x) / (L * 0.8),
            b = (this.y - o.y) / (L * 0.42),
            q = 1 - a * a - b * b;
          if (q > 0) {
            this.y += (this.y >= o.y ? 1 : -1) * q * 26 * dt;
            this.z += (this.z >= o.z ? 1 : -1) * q * 20 * dt;
          }
        } // give each other room
    const nearTop = top - this.y;
    if (nearTop < L * 0.32 && this.speed > 25) T.poke(v, this.x, this.z, this.speed * dt * 0.035, 9);
    this.contain(dt);
    this.pose(dt);
  }
  contain(dt) {
    const T = this.tank,
      v = this.vessel,
      L = this.L;
    for (let it = 0; it < 2; it++)
      for (const [k, m] of [
        [0.33, L * 0.085],
        [0, L * 0.185],
        [-0.34, L * 0.12],
      ]) {
        const x = this.x + Math.cos(this.yaw) * L * k,
          y = this.y + Math.sin(this.pitch) * L * k,
          d = -T.sd(v, x, y),
          need = m + 2.5 + (v.re >= v.hh && v.hw === v.hh ? v.hh * 0.07 : k && v.re < v.hh ? v.re * 0.4 : 0);
        if (d < need && y < v.cut) {
          const e = 1,
            gx = T.sd(v, x + e, y) - T.sd(v, x - e, y),
            gy = T.sd(v, x, y + e) - T.sd(v, x, y - e),
            l = Math.hypot(gx, gy) || 1;
          this.x -= (gx / l) * (need - d);
          this.y -= (gy / l) * (need - d);
        }
        const z = this.z + Math.sin(this.yaw) * L * k,
          zm = Math.max(0, T.zf(v, Math.max(d, need)) - L * 0.09 - 2);
        if (Math.abs(z) > zm) this.z -= (z - Math.sign(z) * zm) * 0.8;
      }
    if (this.mode === 'stranded' || this.mode === 'net' || this.mode === 'crouch') return;
    const hi = T.surf(v, this.x, this.z) - L * (0.13 - (this.eating ? 0.05 : 0));
    if (this.y > hi) {
      this.y = hi;
      this.vy = Math.min(0, this.vy);
    }
    const lo = v.floor + L * 0.23;
    if (this.y < lo) {
      this.y = Math.min(lo, hi);
      this.vy = Math.max(0, this.vy);
    }
  }
  pose(dt) {
    const { L, spine: S } = this,
      n = SP - 1,
      ang = (s) =>
        this.bend * (0.42 - s) * 1.5 -
        this.amp * (0.05 + 1.25 * s * s) * Math.sin(5.4 * s - this.phase) -
        this.amp * 0.1 * Math.sin(-this.phase + 1.2);
    let x = 0,
      z = 0;
    const px = [],
      pz = [];
    for (let i = 0; i <= n; i++) {
      const a = ang(i / n);
      S[i * 4 + 2] = Math.sin(a);
      S[i * 4 + 3] = Math.cos(a);
      px.push(x);
      pz.push(z);
      const b = ang((i + 0.5) / n);
      x -= (Math.cos(b) * L) / n;
      z -= (Math.sin(b) * L) / n;
    }
    const c = 0.35 * n,
      i0 = c | 0,
      f = c - i0,
      cx = lerp(px[i0], px[i0 + 1], f),
      cz = lerp(pz[i0], pz[i0 + 1], f);
    for (let i = 0; i <= n; i++) {
      S[i * 4] = px[i] - cx;
      S[i * 4 + 1] = pz[i] - cz;
    }
    const cy = Math.cos(this.yaw),
      sy = Math.sin(this.yaw),
      cp = Math.cos(this.pitch),
      sp = Math.sin(this.pitch),
      fx = cy * cp,
      fy = sp,
      fz = sy * cp;
    let ux = -cy * sp,
      uy = cp,
      uz = -sy * sp,
      sx = -sy,
      syy = 0,
      sz = cy;
    const cr = Math.cos(this.roll * (sz >= 0 ? 1 : -1)),
      sr = Math.sin(this.roll * (sz >= 0 ? 1 : -1));
    const u2 = [ux * cr + sx * sr, uy * cr + syy * sr, uz * cr + sz * sr],
      s2 = [sx * cr - ux * sr, syy * cr - uy * sr, sz * cr - uz * sr];
    this.R.set([fx, fy, fz, ...u2, ...s2]);
    // paired fins row when it hovers and fold back against the body at speed; gills and mouth breathe together
    const idle = clamp(1 - this.speed / 90, 0.1, 1),
      w = this.tank.t * (2.3 + this.fear * 5) + this.seed;
    for (const i of [0, 1]) {
      const q = w + i * 2.4;
      this.pec[i] = 0.3 + idle * (0.52 + 0.34 * Math.sin(q)) + this.fear * 0.3;
      this.row[i] = idle * 0.55 * Math.cos(q);
    }
    const br = this.tank.t * (3.2 + this.fear * 6 + this.speed * 0.02) + this.seed * 3;
    this.breath = 0.5 + 0.5 * Math.sin(br);
    const want =
      this.mode === 'air' || this.mode === 'net' || this.mode === 'stranded'
        ? 0.8 + 0.4 * Math.sin(br * 1.7)
        : this.gulp > 0
          ? 1.8
          : 0.3 + 0.3 * Math.sin(br + 1.4);
    if (this.gulp > 0) this.gulp -= dt;
    this.gape = lerp(this.gape, want, Math.min(1, dt * 18));
  }
}
const h1Busy = (f) => f.eating > 0;
// ---- src/core/sound.js
// Recorded water and glass: short cues, and three running loops (scraping, pouring, draining).
// Nothing is decoded until the first tap or key press, because a browser will not play before that.
const cuts = {},
  buf = {},
  beds = {},
  heard = {};
let ac, bus;
const bytes = async (uri) => {
  if (!uri.startsWith('data:')) return (await fetch(uri)).arrayBuffer();
  const s = atob(uri.slice(uri.indexOf(',') + 1)),
    a = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
  return a.buffer;
};
const decode = () => {
  if (ac)
    for (const n in cuts)
      if (!(n in buf)) {
        buf[n] = null;
        bytes(cuts[n])
          .then((b) => ac.decodeAudioData(b))
          .then(
            (b) => (buf[n] = b),
            () => {},
          );
      }
};
function wakeSound() {
  if (scene.muted) return;
  if (!ac) {
    try {
      ac = new (window.AudioContext || window.webkitAudioContext)();
    } catch {
      return;
    }
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 3;
    bus = ac.createGain();
    bus.gain.value = 0.8;
    bus.connect(comp).connect(ac.destination);
  }
  decode();
  if (ac.state === 'suspended') ac.resume();
}
const chain = (b, loop) => {
  const s = ac.createBufferSource(),
    v = ac.createGain(),
    p = ac.createStereoPanner();
  s.buffer = b;
  s.loop = loop;
  s.connect(v).connect(p).connect(bus);
  return { s, v, p };
};
const sound = {
  // one short cue: name, loudness, left to right, speed
  play(n, g = 1, pan = 0, rate = 1) {
    if (scene.muted || !ac || !buf[n]) return;
    const t = ac.currentTime;
    if (t - (heard[n] || 0) < 0.045) return;
    heard[n] = t;
    const c = chain(buf[n], false);
    c.s.playbackRate.value = rate;
    c.v.gain.value = g;
    c.p.pan.value = pan;
    c.s.start();
  },
  // a loop that is told its loudness every frame; it starts and stops itself. `who` keeps two controls on one page apart
  bed(n, g, pan = 0, rate = 1, who = '') {
    if (!ac || !buf[n]) return;
    const k = n + who;
    let b = beds[k];
    if (scene.muted) g = 0;
    if (!b) {
      if (g < 0.01) return;
      b = beds[k] = chain(buf[n], true);
      b.v.gain.value = 0;
      b.s.start(0, Math.random() * buf[n].duration);
    }
    b.v.gain.setTargetAtTime(g, ac.currentTime, 0.05);
    b.s.playbackRate.setTargetAtTime(rate, ac.currentTime, 0.1);
    b.p.pan.value = pan;
    if (g < 0.004) {
      b.s.stop(ac.currentTime + 0.4);
      delete beds[k];
    }
  },
};
// ---- src/core/control.js
// What every control shares: a tank behind a real button or input, day and night, sizing, and the wiring for forms.
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const wakeAll = (s) => {
  for (const t of tanks) t.wake = Math.max(t.wake, s);
};
const still = () => {
  scene.still = calm.matches;
  wakeAll(0.5);
};
calm.addEventListener('change', still);
still();
addEventListener('pointerdown', wakeSound, true);
addEventListener('keydown', wakeSound, true);

// The glass is see-through, so it has to know what colour the page behind it is. Any CSS colour works: a canvas translates it.
const seen1 = new Map(),
  swatch = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
function pageBehind(el) {
  for (let n = el; n; n = n.parentElement || n.getRootNode().host) {
    const c = getComputedStyle(n).backgroundColor;
    let v = seen1.get(c);
    if (!v) {
      swatch.canvas.width = swatch.canvas.height = 1;
      swatch.fillStyle = c;
      swatch.fillRect(0, 0, 1, 1);
      const d = swatch.getImageData(0, 0, 1, 1).data;
      v = d[3] < 128 ? 'none' : [0, 1, 2].map((i) => clamp(d[i] / 255, 0.02, 0.985));
      if (seen1.size > 400) seen1.clear();
      seen1.set(c, v);
    }
    if (v !== 'none') return v;
  }
  return [0.985, 0.985, 0.985];
}
// Night: 0 is day, 1 is lights out. The page can follow along with the CSS variable --aquatank-night or the class "aquatank-night".
let beat = 0;
const showNight = () => document.documentElement.style.setProperty('--aquatank-night', scene.night.toFixed(4));
const isDark = (p) => p[0] * 0.3 + p[1] * 0.59 + p[2] * 0.11 < 0.2;
const repaint = () => {
  for (const t of tanks)
    if (t.vis) {
      const p = pageBehind(t.el);
      if (p.some((x, i) => x !== t.page[i])) {
        t.page = p;
        t.el.shade(p);
        t.wake = Math.max(t.wake, 0.1);
      }
    }
};
function setNight(v) {
  scene.chosen = true;
  scene.goal = clamp(+v || 0, 0, 1);
  document.documentElement.classList.toggle('aquatank-night', scene.goal > 0.5);
  if (!P.glass) {
    scene.night = scene.goal;
    showNight();
  }
  dispatchEvent(new CustomEvent('aquatank-night', { detail: scene.goal }));
}
function dusk(dt) {
  const d = scene.goal - scene.night;
  if (d) {
    scene.night = Math.abs(d) < 0.002 ? scene.goal : scene.night + d * Math.min(1, dt * (scene.still ? 60 : 4.5));
    showNight();
    repaint();
    if (scene.still) wakeAll(0.1);
  } else if ((beat += dt) > 0.4) {
    beat = 0;
    repaint();
  }
}

const pill = (w, h, level, more) => ({ x: 0, y: 0, hw: w / 2, hh: h / 2, r: h / 2, re: h / 2, hd: h / 2, level, ...more });
const trough = (w, h, r, cut, level, more) => ({ x: 0, y: 0, hw: w / 2, hh: h / 2, r, re: Math.min(r, 14), hd: h * 0.46, cut, level, ...more });
const bowl = (R, more) => ({ x: 0, y: 0, hw: R, hh: R, r: R, re: R, hd: R, cut: R * 0.7, level: R * 0.5, floor: -R * 0.6, ...more });

const BASE = `
:host { display: block; position: relative; width: 100%; -webkit-tap-highlight-color: transparent; }
:host([hidden]), [hidden] { display: none !important; }
:host(:disabled), :host([disabled]) { opacity: .45; }
* { box-sizing: border-box; margin: 0; }
.stage { position: relative; --n: max(var(--aquatank-night, 0), var(--dark, 0)); --k: calc(var(--n) * 100%); --ink: color-mix(in srgb, #cfe6e6 var(--k), #17393c); --soft: color-mix(in srgb, #86a5a8 var(--k), #4a6365); --focus: color-mix(in srgb, #ffb070 var(--k), #b8430a); color: var(--ink); }
button, input { font: inherit; color: inherit; } button { background: none; border: 0; padding: 0; cursor: pointer; touch-action: manipulation; } button:disabled { cursor: default; }
:focus-visible { outline: 3px solid var(--focus); outline-offset: 7px; }
.tank { position: absolute; pointer-events: none; max-width: none; opacity: 0; transition: opacity .5s; } .live .tank { opacity: 1; }
/* until the glass is ready, and for good in a browser without WebGL 2, the control is a plain tinted shape that still works */
.flat { position: absolute; inset: 0; border-radius: inherit; overflow: hidden; pointer-events: none; background: color-mix(in srgb, #0d3a42 var(--k), #c3dcda); box-shadow: inset 0 0 0 1.5px color-mix(in srgb, #3f7a80 var(--k), #7fa3a3); transition: opacity .5s; opacity: 0; } .plain .flat { opacity: 1; }
.flat i { position: absolute; background: #ee6a1c; border-radius: 50%; transition: all .3s; }
@media (prefers-reduced-motion: reduce) { * { transition-duration: .01s !important; } }`;

class Control extends HTMLElement {
  static formAssociated = true;
  static get observedAttributes() {
    return ['disabled', 'label', ...(this.watch || [])];
  }
  constructor() {
    super();
    const k = this.constructor;
    this.root = this.attachShadow({ mode: 'open', delegatesFocus: true });
    this.internals = this.attachInternals();
    this.tanks = [];
    this.root.innerHTML = `<style>${BASE}${k.W ? `:host { max-width: ${k.W}px; } .stage { width: ${k.W}px; height: ${k.H}px; }` : ''}${k.css || ''}</style><div class="stage">${k.html}</div>`;
    this.stage = this.$('.stage');
    this.build();
    this.addEventListener('click', (e) => {
      if (e.composedPath()[0] === this && !this.off) this.press?.();
    }); // a <label for> outside clicks the element itself
  }
  $(s) {
    return this.root.querySelector(s);
  }
  $$(s) {
    return [...this.root.querySelectorAll(s)];
  }
  build() {}
  get off() {
    return this.matches(':disabled') || this.hasAttribute('disabled');
  }
  get disabled() {
    return this.hasAttribute('disabled');
  }
  set disabled(v) {
    this.toggleAttribute('disabled', !!v);
  }
  get form() {
    return this.internals.form;
  }
  get name() {
    return this.getAttribute('name') || '';
  }
  set name(v) {
    this.setAttribute('name', v);
  }
  num(n, d) {
    const v = parseFloat(this.getAttribute(n));
    return Number.isFinite(v) ? v : d;
  }
  text(n, d) {
    return this.getAttribute(n) ?? d;
  }
  // the words a screen reader says: the label attribute, or a <label> pointed at the element, or a plain default
  said(d) {
    return (
      this.getAttribute('label') || this.getAttribute('aria-label') || [...this.internals.labels].map((l) => l.textContent.trim()).join(' ') || d
    );
  }
  fire(type, detail) {
    this.dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true, detail }));
  }
  attributeChangedCallback(n, a, b) {
    if (a === b) return;
    if (this.ready1) {
      this.changed?.(n, b);
      this.dress();
    }
  }
  shade(p = pageBehind(this)) {
    this.stage.style.setProperty('--dark', isDark(p) ? 1 : 0);
  } // light words on a dark page, whatever the lamps are doing
  formDisabledCallback() {
    this.dress();
  }
  formResetCallback() {
    this.reset?.();
    this.dress();
  }
  dress() {
    const off = this.off;
    for (const e of this.$$('[data-main]')) e.disabled = off;
    this.show?.();
  }
  connectedCallback() {
    const k = this.constructor;
    if (!this.ready1) {
      this.ready1 = true;
      const early = {};
      for (const p of k.props || [])
        if (Object.hasOwn(this, p)) {
          early[p] = this[p];
          delete this[p];
        }
      this.reset?.();
      Object.assign(this, early);
    }
    this.dress();
    this.shade();
    if (k.W) {
      this.fit = new ResizeObserver(() => {
        const w = this.wide || k.W,
          z = Math.min(1, this.clientWidth / w);
        if (z > 0) this.stage.style.zoom = z;
      });
      this.fit.observe(this);
    }
    const turn = (this.turn = {});
    const names = ['room', ...k.art.flatMap((n) => (shapes[n] ? [n, n + '-front'] : [n]))];
    const slow = setTimeout(() => turn === this.turn && !this.tanks.length && this.stage.classList.add('plain'), 400);
    Promise.all([need(names), start()])
      .then(() => {
        if (turn !== this.turn) return;
        this.make();
        for (const t of this.tanks)
          t.onfirst = () => {
            clearTimeout(slow);
            this.stage.classList.add('live');
            this.stage.classList.remove('plain');
            this.fire('ready');
          };
      })
      .catch((e) => {
        this.stage.classList.add('plain');
        console.warn('AquaTank: drawn flat, because the tank could not start.', e);
      });
  }
  disconnectedCallback() {
    this.turn = null;
    this.fit?.disconnect();
    for (const t of this.tanks) {
      t.hush?.();
      t.stop();
      t.canvas.remove();
    }
    this.tanks = [];
    this.stage.classList.remove('live');
  }
  // put a tank behind an element: the world origin is the middle of that element
  tank(el, o) {
    const z = this.stage.style.zoom;
    this.stage.style.zoom = '';
    const c = document.createElement('canvas'),
      w = el.offsetWidth,
      h = el.offsetHeight,
      { l = 40, r = 62, t = 40, b = 62 } = o.pad || {};
    c.className = 'tank';
    c.setAttribute('aria-hidden', 'true');
    el.prepend(c);
    this.stage.style.zoom = z;
    const T = new Tank({ canvas: c, w: w + l + r, h: h + t + b, ox: l + w / 2, oy: t + h / 2, page: pageBehind(this), ...o });
    c.style.left = -l + 'px';
    c.style.top = -t + 'px';
    T.el = this;
    T.id = Math.random().toString(36).slice(2);
    this.tanks.push(T);
    this.T = T;
    if (!scene.chosen) {
      if (isDark(T.page)) {
        setNight(1);
        scene.night = 1;
        showNight();
      }
      scene.chosen = true;
    }
    T.at = (e) => {
      const b = c.getBoundingClientRect();
      return { x: ((e.clientX - b.left) / b.width) * T.w - T.ox, y: T.oy - ((e.clientY - b.top) / b.height) * T.h };
    };
    T.pan = () => {
      const b = c.getBoundingClientRect();
      return clamp(((b.left + b.width / 2) / innerWidth) * 2 - 1, -1, 1) * 0.5;
    };
    T.say = (n, g = 1, rate = 1) => sound.play(n, g, T.pan(), rate);
    T.bed = (n, g, rate) => sound.bed(n, g, T.pan(), rate, T.id);
    T.up = (s = 2.5) => (T.wake = Math.max(T.wake, s));
    T.onsplash = (k, f) => T.say(k === 'in' ? 'plop' : 'leap', clamp(f.L / 80, 0.45, 1), (60 / f.L) * 0.25 + 0.8);
    T.oneat = () => T.say('gulp', 0.5, rnd(0.9, 1.25));
    T.onflop = () => T.say('flop', 0.5, rnd(0.9, 1.15));
    // hold still over the glass and a fish comes to look; move fast or tap and it is gone
    if (!o.shy) {
      let still = 0,
        lx = 0,
        ly = 0,
        over = false;
      el.onpointermove = (e) => {
        if (e.pointerType === 'touch') return;
        const p = T.at(e),
          v = Math.hypot(p.x - lx, p.y - ly);
        lx = p.x;
        ly = p.y;
        over = true;
        if (v > 3) {
          still = 0;
          T.curious = null;
        }
        if (v > 60 && !T.busy) for (const f of T.fish) if (Math.hypot(f.x - p.x, f.y - p.y) < f.L) f.startle(p.x, p.y, 0.7);
      };
      el.onpointerleave = () => {
        over = false;
        T.curious = null;
      };
      T.hooks.push((dt) => {
        if (over && (still += dt) > 0.55 && !T.busy) T.curious = { x: lx, y: ly };
      });
    }
    return T;
  }
}

// a hand net: down, under the fish, up and out
function net(T, f, top, done) {
  const v = T.V[f.v],
    w = f.L * 1.05,
    n = { mode: 2, x: f.x, y: top, z: 6, w, h: 260, e: -260 / 2 + w * 0.62, dry: true, sheet: f.sheet };
  T.things.push(n);
  let t = 0,
    wet = false,
    off = 0;
  const hoop = () => n.y + n.e;
  T.nets = (T.nets || 0) + 1;
  T.say('net', 0.5);
  T.up(4);
  const tick = (dt) => {
    t += dt;
    T.up(0.2);
    const down = clamp(t / 0.42, 0, 1),
      up = clamp((t - 0.56) / 0.75, 0, 1);
    if (down < 1) {
      const e = 1 - (1 - down) ** 3;
      n.x = lerp(n.x, f.x, dt * 14);
      n.y = lerp(top, f.y - n.e + f.L * 0.14, e);
      n.z = f.z + 4;
    } else {
      if (f.mode !== 'net') {
        f.mode = 'net';
        f.stare = false;
        off = f.y - (hoop() - f.L * 0.2);
      }
      n.y += (80 + 760 * up * up) * up * dt * 1.6;
      f.x = lerp(f.x, n.x, dt * 14);
      off *= Math.exp(-dt * 9);
      f.y = hoop() - f.L * 0.2 + off;
      f.z = lerp(f.z, 0, dt * 6);
    }
    const s = T.surf(v, n.x),
      under = hoop() - w * 0.4 < s && hoop() < s + 6;
    if (under !== wet) {
      wet = under;
      T.poke(v, n.x, 0, wet ? 7 : -8, 12);
      T.splash(v, n.x, 0, wet ? 4 : 9, wet ? 120 : 170);
      T.say(wet ? 'plop' : 'drip', wet ? 0.4 : 0.8, 1.2);
    }
    if (!wet && up > 0 && rnd() < dt * 26)
      T.dots.push({ k: 3, x: f.x + rnd(-10, 10), y: f.y - f.L * 0.2, z: 0, r: rnd(0.8, 1.7), vx: 0, vy: -20, vz: 0, a: 1, i: f.v });
    if (hoop() > top + 30) {
      T.things.splice(T.things.indexOf(n), 1);
      T.fish.splice(T.fish.indexOf(f), 1);
      T.hooks.splice(T.hooks.indexOf(tick), 1);
      T.nets--;
      done?.();
    }
  };
  T.hooks.push(tick);
}

// window.AquaTank: the switches a page may want, and what the controls are built from
const had = window.AquaTank || {};
const AquaTank = {
  Control,
  Tank,
  Fish,
  net,
  pill,
  trough,
  bowl,
  scene,
  tanks,
  sound,
  clamp,
  lerp,
  rnd,
  frame,
  // each control file brings its own pictures and sounds; the ones that are already here are kept
  add(o) {
    for (const n in o.art) art[n] ??= o.art[n];
    for (const n in o.sounds) cuts[n] ??= o.sounds[n];
    Object.assign(shapes, o.shapes);
    decode();
  },
  define(name, k) {
    const tag = 'aquatank-' + name;
    if (!customElements.get(tag)) customElements.define(tag, k);
  },
  get muted() {
    return scene.muted;
  },
  set muted(v) {
    scene.muted = !!v;
    if (!v) wakeSound();
  },
  get night() {
    return scene.goal;
  },
  set night(v) {
    setNight(v);
  },
};
window.AquaTank = AquaTank;
if (had.muted) AquaTank.muted = true;
if ('night' in had) AquaTank.night = had.night;
})();

// ==== its pictures and sounds
AquaTank.add({
art: {
'room': 'data:image/webp;base64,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',
'marimo': 'data:image/webp;base64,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',
},
sounds: {
fizz: 'data:audio/mpeg;base64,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3kDzJTmqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqiQABQRBhCIIoEs8VuXp2TM2rBDuXp/Wq1BDS1VNO7bm53ZnjcqWLLi83Kmji2dpOLKKLi42al4tSREkJAgI8y4trj/ZqWco4trZ2dmf7mzTvG5U1JxxZi7E4WsRFTi6iaSZwsXUbduSjdTyUatZZOrkhIipRA2w8yKgqCwOg6Dgjhvv7KNf3K0hUEzLhdn1CwuK1UxBTUU0LjBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/+5TEk4PSRZ6tJhk14AAANIAAAARVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVU=',
sink: 'data:audio/mpeg;base64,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3YISldTyDLDCyvG6HiWGJHlVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVQAgqwgJCaTEFYIx0DYyJJZWgXOSJESJEiRRNIkaqv5kiRJEiRIlWuaSBgEAgESrXokSJJVsycSOS3mkSIMFEiVbJEFBgEAgokl+bRxJKkqp3x5852k0FCQCASM55IkSJEiRnXNIkSJEijTyRAIBAIBAJKtmSJEiRJEqqqr02nUcSOJJEUXyqOJEgUiRRnK5KTSJpGZn9/OPPntVVVVU/1VUSCQU32gUFBQUGUxBTUU0LjBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/+5TEn4PVWcDmxhTKCAAANIAAAARVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVU=',
},
shapes: {}
});
// ==== src/controls/checkbox.js
(() => {
'use strict';
// A checkbox. A moss ball sinks when the job is waiting and floats when it is done.
const { Control, rnd } = AquaTank;
AquaTank.define(
  'checkbox',
  class extends Control {
    static art = ['marimo'];
    static watch = ['checked'];
    static props = ['checked'];
    static html =
      '<label><span class="cube"><span class="flat"><i></i></span><input type="checkbox" data-main></span><span class="text"><slot></slot></span></label>';
    static css = `
label { display: flex; align-items: center; gap: 20px; cursor: pointer; padding: 7px 0; } .text { font-size: 18px; transition: color .3s; } label:has(:checked) .text { color: var(--soft); }
.cube { position: relative; width: 50px; height: 50px; flex: none; border-radius: 11px; } input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; } .cube:has(:focus-visible) { outline: 3px solid var(--focus); outline-offset: 5px; border-radius: 12px; }
.flat i { width: 20px; height: 20px; left: 15px; top: 25px; background: #4c8a2c; } .cube:has(:checked) .flat i { top: 8px; }`;
    build() {
      const i = (this.inp = this.$('input'));
      i.addEventListener('change', (e) => {
        e.stopPropagation();
        this.show();
        this.float?.(true);
        this.fire('input', { checked: this.checked });
        this.fire('change', { checked: this.checked });
      });
      i.addEventListener('input', (e) => e.stopPropagation());
    }
    press() {
      this.inp.click();
    }
    get checked() {
      return this.inp.checked;
    }
    set checked(v) {
      if (this.inp.checked !== !!v) {
        this.inp.checked = !!v;
        this.float?.();
      }
      this.show();
    }
    get value() {
      return this.text('value', 'on');
    }
    set value(v) {
      this.setAttribute('value', v);
    }
    reset() {
      this.checked = this.hasAttribute('checked');
    }
    changed(n) {
      if (n === 'checked') this.reset();
    }
    show() {
      const own = this.getAttribute('label') || (this.textContent.trim() ? '' : this.said('Checkbox'));
      if (own) this.inp.setAttribute('aria-label', own);
      else this.inp.removeAttribute('aria-label');
      this.internals.setFormValue(this.checked ? this.value : null);
    }
    make() {
      const inp = this.inp,
        T = this.tank(this.$('.cube'), {
          shy: true,
          eye: [0, 70],
          pad: { l: 40, r: 46, t: 40, b: 46 },
          vessels: [{ x: 0, y: 0, hw: 25, hh: 25, r: 11, re: 10, hd: 20, cut: 21, level: 13 }],
        }),
        v = T.V[0],
        b = { mode: 0, x: rnd(-3, 3), y: inp.checked ? 5 : -9.5, z: 0, w: 20, h: 20, a: rnd(6) },
        own = rnd(6);
      T.things.push(b);
      let vy = 0,
        w = 0,
        fizz = 0;
      this.float = (loud) => {
        const on = inp.checked;
        fizz = on ? 0.9 : 0;
        w = (on ? 1 : -1) * rnd(1.4, 2.6);
        vy = on ? 24 : -8;
        if (loud) T.say(on ? 'fizz' : 'sink', 0.7, rnd(0.92, 1.1));
        T.up(3);
      };
      T.tick = (dt) => {
        const on = inp.checked,
          top = T.surf(v, b.x) - 6.5,
          goal = on ? top + Math.sin(T.t * 1.4 + own) * 0.5 : -9.5;
        vy += ((goal - b.y) * (on ? 34 : 26) - vy * 6.4) * dt;
        b.y = Math.max(-10, b.y + vy * dt);
        b.a += w * dt;
        w *= Math.exp(-dt * 1.1);
        b.x += (Math.sin(T.t * 0.7 + own * 2) * 3.5 - b.x) * dt;
        if (Math.abs(b.y - top) < 6 && Math.abs(vy) > 8) T.poke(v, b.x, 0, -vy * dt * 0.5, 8);
        fizz -= dt;
        if (fizz > 0 && rnd() < dt * 34) T.bubble(b.x + rnd(-8, 8), b.y + rnd(-4, 8), rnd(2, 12), rnd(0.6, 1.4));
        else if (on && rnd() < dt * 0.5) T.bubble(b.x + rnd(-7, 7), b.y + 4, 8, 0.7);
      };
    }
  },
);
})();

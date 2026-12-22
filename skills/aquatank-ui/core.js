// The shared core of AquaTank UI: the glass and water, the fish, the sound, and the class every control extends.
// Written by tools/build.mjs from src/core/. See SKILL.md for how to use it.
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

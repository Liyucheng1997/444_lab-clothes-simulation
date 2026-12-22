// 丝袜：规则网格上的 XPBD 解算 + 由真实针织参数推出来的材质；同一套几何上的皮肤材质也在这里（两者要共用覆盖率）
import * as THREE from 'three';
import { makeKnit, COURSE, D_SCALE } from './knit.js';

export const WALES = 400;                                   // 一圈的针数，真实裤袜机就是 400 针左右
const smooth = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };

// ==================================================================== 解算
export class LegCloth {
  constructor(meta, pos, nrm, leg, sdf, sdfGrad) {
    const { cols: C, rows: R, subdiv: K, simCols: SC, simRows: SR, length } = meta.leg;
    Object.assign(this, { C, R, SC, SR, length, leg, sdf, sdfGrad, n: SC * SR });
    const n = this.n, base = leg * C * R * 3;
    this.rest = new Float32Array(n * 3); this.rn = new Float32Array(n * 3);
    for (let r = 0; r < SR; r++) for (let c = 0; c < SC; c++) for (let k = 0; k < 3; k++) {
      const s = base + (r * K * C + c * K) * 3 + k, d = (r * SC + c) * 3 + k; this.rest[d] = pos[s]; this.rn[d] = nrm[s];
    }
    this.x = this.rest.slice(); this.p = this.rest.slice(); this.v = new Float32Array(n * 3);
    this.w = new Float32Array(n).fill(1); this.free = new Float32Array(n).fill(1);     // free：1 可动，0 固定或被捏住
    this.fixed = new Uint8Array(n); this.disp = new Float32Array(n * 4);
    this.toe = Math.floor(meta.vampRow / K);
    for (let i = 0; i < n; i++) if (i < SC * 2 || i >= SC * this.toe) this.fixed[i] = 1;
    // 约束：横、纵、两条斜向
    const a = [], b = [], soft = [];
    for (let r = 0; r < SR; r++) for (let c = 0; c < SC; c++) {
      const i = r * SC + c, e = r * SC + (c + 1) % SC;
      a.push(i); b.push(e); soft.push(1);
      if (r < SR - 1) { a.push(i, i, e); b.push(i + SC, e + SC, i + SC); soft.push(0.8, 2.2, 2.2); }
    }
    this.E = a.length; this.e0 = new Uint32Array(a); this.e1 = new Uint32Array(b); this.es = new Float32Array(soft); this.eL = new Float32Array(this.E);
    for (let e = 0; e < this.E; e++) {
      const i = a[e] * 3, j = b[e] * 3, q = this.rest;
      this.eL[e] = 0.985 * Math.hypot(q[i] - q[j], q[i + 1] - q[j + 1], q[i + 2] - q[j + 2]);
    }
    this.idx = new Uint32Array((SR - 1) * SC * 6);
    for (let r = 0, k = 0; r < SR - 1; r++) for (let c = 0; c < SC; c++) {
      const i = r * SC + c, e = r * SC + (c + 1) % SC, t = leg ? [i, i + SC, e, e, i + SC, e + SC] : [i, e, i + SC, e, e + SC, i + SC];
      for (const q of t) this.idx[k++] = q;
    }
    this.soft = 1; this.awake = 0; this.dirty = true;
  }
  reset() { this.x.set(this.rest); this.p.set(this.rest); this.v.fill(0); this.w.fill(1); this.free.fill(1); this.disp.fill(0); this.awake = 0; this.dirty = true; }
  step(dt, grab) {
    if (grab) this.awake = 90; else if (this.awake <= 0) return;
    this.awake--; this.dirty = true;
    const { rest, rn, x, p, v, w, free, fixed, e0, e1, es, eL, SC, SR } = this;
    if (grab) { const r = (grab.ids[0] / SC) | 0; this.lo = Math.max(0, r - 42); this.hi = Math.min(SR - 1, r + 42); }       // 只解算手指上下约 28 厘米，其余部分贴着腿不动
    const n0 = this.lo * SC, n = this.hi * SC, E0 = this.lo * SC * 4, E = this.hi * SC * 4 - SC * 3;                          // 约束按行排列，每行 4×SC 条；最后一行只留横向的
    // 锚定：丝袜靠弹力和摩擦贴在腿上，只有手指周围的一片被带离皮肤；拉得越远，带起来的范围越大
    if (grab) {
      const gc = grab.centre, pull = Math.hypot(grab.target.x - gc[0], grab.target.y - gc[1], grab.target.z - gc[2]);
      const r0 = Math.min(0.018 + 0.55 * pull, 0.105), r1 = r0 + 0.02 + 0.35 * Math.min(pull, 0.16);
      for (let i = n0; i < n; i++) {
        const dx = rest[i * 3] - gc[0], dy = (rest[i * 3 + 1] - gc[1]) * 0.72, dz = rest[i * 3 + 2] - gc[2];
        w[i] += (smooth(r0, r1, Math.sqrt(dx * dx + dy * dy + dz * dz)) - w[i]) * 0.35;
      }
    } else for (let i = n0; i < n; i++) w[i] += (1 - w[i]) * 0.16;

    const SUB = 8, h = dt / SUB, keep = 0.2, VMAX = 0.004 / h, LIM = 1.5, sweep = (this.tick = (this.tick | 0) + 1) & 1;   // 尼龙几乎没有惯性：每个子步只保留两成速度，松手就“啪”地贴回去，不会晃荡
    for (let s = 0; s < SUB; s++) {
      for (let i = n0; i < n; i++) {
        if (fixed[i]) continue;
        const j = i * 3;
        p[j] = x[j]; p[j + 1] = x[j + 1]; p[j + 2] = x[j + 2];
        x[j] += v[j] * h; x[j + 1] += v[j + 1] * h; x[j + 2] += v[j + 2] * h;
      }
      if (grab) for (let k = 0; k < grab.ids.length; k++) {
        const j = grab.ids[k] * 3;
        x[j] = grab.target.x + grab.off[k * 3]; x[j + 1] = grab.target.y + grab.off[k * 3 + 1]; x[j + 2] = grab.target.z + grab.off[k * 3 + 2];
      }
      for (let q = E0; q < E; q++) {                                             // 逐帧正反交替扫描，误差不会往一个方向堆
        const e = sweep ? E - 1 - (q - E0) : q, a = e0[e], b = e1[e], ja = a * 3, jb = b * 3;
        const wa = fixed[a] ? 0 : free[a], wb = fixed[b] ? 0 : free[b], ws = wa + wb;
        if (ws === 0) continue;
        const dx = x[jb] - x[ja], dy = x[jb + 1] - x[ja + 1], dz = x[jb + 2] - x[ja + 2];
        const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9, L = eL[e], k = this.soft * es[e], lim = L * LIM;
        if (l < L && es[e] > 2) continue;                                       // 织物受压直接起皱，不抵抗
        const c = l > lim ? (l - lim) / (l * (ws + 0.12)) + (lim - L) / (l * (ws + k)) : (l - L) / (l * (ws + k));
        x[ja] += dx * c * wa; x[ja + 1] += dy * c * wa; x[ja + 2] += dz * c * wa;
        x[jb] -= dx * c * wb; x[jb + 1] -= dy * c * wb; x[jb + 2] -= dz * c * wb;
      }
      for (let i = n0; i < n; i++) {
        if (fixed[i] || free[i] === 0) continue;
        const j = i * 3, wi = w[i];
        if (wi > 0.004) {
          const k = wi * wi / (wi * wi + 1.6);
          x[j] += (rest[j] - x[j]) * k; x[j + 1] += (rest[j + 1] - x[j + 1]) * k; x[j + 2] += (rest[j + 2] - x[j + 2]) * k;
        }
        const ox = x[j] - rest[j], oy = x[j + 1] - rest[j + 1], oz = x[j + 2] - rest[j + 2], hgt = ox * rn[j] + oy * rn[j + 1] + oz * rn[j + 2];
        let gx, gy, gz, push = 0;
        if (ox * ox + oy * oy + oz * oz < 1e-4) { if (hgt < 0) { push = -hgt; gx = rn[j]; gy = rn[j + 1]; gz = rn[j + 2]; } }   // 贴身时用自己的切平面，比距离场精确
        else { const d = this.sdf(x[j], x[j + 1], x[j + 2]); if (d < 0.001) { const g = this.sdfGrad(x[j], x[j + 1], x[j + 2]); push = 0.001 - d; gx = g[0]; gy = g[1]; gz = g[2]; } }
        if (push > 0) {
          x[j] += gx * push; x[j + 1] += gy * push; x[j + 2] += gz * push;
          const mx = x[j] - p[j], my = x[j + 1] - p[j + 1], mz = x[j + 2] - p[j + 2], mn = mx * gx + my * gy + mz * gz, fr = 0.35;
          x[j] -= (mx - gx * mn) * fr; x[j + 1] -= (my - gy * mn) * fr; x[j + 2] -= (mz - gz * mn) * fr;
        }
        const vx = (x[j] - p[j]) / h * keep, vy = (x[j + 1] - p[j + 1]) / h * keep, vz = (x[j + 2] - p[j + 2]) / h * keep, vl = Math.sqrt(vx * vx + vy * vy + vz * vz), vk = vl > VMAX ? VMAX / vl : 1;
        v[j] = vx * vk; v[j + 1] = vy * vk; v[j + 2] = vz * vk;
      }
    }
    if (!grab && this.awake < 30) for (let i = n0 * 3; i < n * 3; i++) x[i] += (rest[i] - x[i]) * 0.2;      // 最后抚平
    if (!grab && this.awake === 0) { x.set(rest); v.fill(0); }
  }
  writeDisp(out) {                                                               // 位移场：渲染网格在着色器里用三次样条取样，粗网格也没有棱角
    const { n, x, rest } = this, o = this.leg * n * 4;
    for (let i = 0; i < n; i++) { out[o + i * 4] = x[i * 3] - rest[i * 3]; out[o + i * 4 + 1] = x[i * 3 + 1] - rest[i * 3 + 1]; out[o + i * 4 + 2] = x[i * 3 + 2] - rest[i * 3 + 2]; }
    this.dirty = false;
  }
}

// ==================================================================== 几何
export function legGeometry(meta, pos, nrm, ao, leg) {
  const { cols: C, rows: R, length } = meta.leg, D = C + 1, n = D * R, o = leg * C * R;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 3), V = new Float32Array(n * 3), uv = new Float32Array(n * 2), A = new Float32Array(n);
  const at = (r, c, k) => pos[(o + r * C + ((c % C) + C) % C) * 3 + k], ds = length / (R - 1);
  for (let r = 0; r < R; r++) for (let c = 0; c < D; c++) {
    const i = r * D + c, s = o + r * C + c % C, r0 = Math.max(0, r - 1), r1 = Math.min(R - 1, r + 1);
    for (let k = 0; k < 3; k++) {
      P[i * 3 + k] = pos[s * 3 + k]; N[i * 3 + k] = nrm[s * 3 + k];
      U[i * 3 + k] = (at(r, c + 1, k) - at(r, c - 1, k)) * C / 2; V[i * 3 + k] = (at(r1, c, k) - at(r0, c, k)) / ((r1 - r0) * ds);
    }
    uv[i * 2] = c / C; uv[i * 2 + 1] = r * ds; A[i] = ao[s] / 255;
  }
  const idx = new Uint32Array((R - 1) * C * 6);
  for (let r = 0, k = 0; r < R - 1; r++) for (let c = 0; c < C; c++) {
    const i = r * D + c, t = leg ? [i, i + D, i + 1, i + 1, i + D, i + D + 1] : [i, i + 1, i + D, i + 1, i + D + 1, i + D];
    for (const q of t) idx[k++] = q;
  }
  const g = new THREE.BufferGeometry(), set = (name, a, s) => g.setAttribute(name, new THREE.BufferAttribute(a, s));
  set('position', P, 3); set('normal', N, 3); set('aTu', U, 3); set('aTv', V, 3); set('uv', uv, 2); set('aAo', A, 1);
  g.setIndex(new THREE.BufferAttribute(idx, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, 0), 2);
  return g;
}

// ==================================================================== 着色器
const VERT = `
#include <common>
#include <shadowmap_pars_vertex>
#ifdef NAIL
attribute vec3 aRose; attribute float aNail; varying float vNail; varying vec3 vRose;
#endif
attribute vec3 aTu, aTv; attribute float aAo;
uniform highp sampler2D uDisp; uniform float uWear, uLeg, uTopS, uCuff, uLen, uShell; uniform vec2 uSim;
varying vec3 vN, vU, vW, vViewPosition, vObj; varying vec2 vUvS; varying float vLu, vLv, vAo, vLift, vRu;
vec4 bw(float t){ float a = 1. - t; return vec4(a*a*a, 3.*t*t*t - 6.*t*t + 4., 3.*a*a*a - 6.*a*a + 4., t*t*t) / 6.; }
vec4 bd(float t){ float a = 1. - t; return vec4(-a*a, 3.*t*t - 4.*t, -3.*a*a + 4.*a, t*t) * .5; }
void main(){
  #ifdef FOOT
    vec3 n = normal;
    vec3 P = position + normal * (mix(.0011, .0005, smoothstep(.23, .279, position.y)) * uShell);
    vUvS = uv; vLv = 1.; vAo = aAo; vLift = 0.; vObj = position;
    #ifdef NAIL
      vNail = aNail; vRose = aRose;
      vLu = .235; vRu = vLu; vU = vec3(0.); vW = vec3(0.);
    #else
      vLu = clamp(length(aTu), .095, .44); vRu = vLu;
      vU = normalize(normalMatrix * aTu); vW = normalize(normalMatrix * (-aTv));
    #endif
    vN = normalize(normalMatrix * n);
  #else
  // 三次 B 样条取位移及其导数
  float fc = uv.x * uSim.x, fr = uv.y / uLen * (uSim.y - 1.);
  float ic = floor(fc), ir = floor(fr); vec4 wx = bw(fc - ic), wy = bw(fr - ir), dx = bd(fc - ic), dy = bd(fr - ir);
  vec3 D = vec3(0.), Du = vec3(0.), Dv = vec3(0.);
  for (int j = 0; j < 4; j++) { int r = int(clamp(ir - 1. + float(j), 0., uSim.y - 1.) + uLeg * uSim.y);
    for (int i = 0; i < 4; i++) { vec3 q = texelFetch(uDisp, ivec2(int(mod(ic - 1. + float(i), uSim.x)), r), 0).xyz;
      D += q * wx[i] * wy[j]; Du += q * dx[i] * wy[j]; Dv += q * wx[i] * dy[j]; } }
  Du *= uSim.x; Dv *= (uSim.y - 1.) / uLen;
  vec3 tu = aTu + Du * uShell, tv = aTv + Dv * uShell, c0 = cross(aTu, aTv); float sg = sign(dot(c0, normal));
  vec3 n0 = normalize(c0) * sg, n1 = normalize(cross(tu, tv)) * sg, n = normalize(normal + (n1 - n0));
  // 袜口：松紧带把皮肤勒进去一点，上缘的肉微微鼓出来
  float q = (uv.y - uTopS - uCuff * .5) / .013, b = (uv.y - uTopS + .016) / .016, on = uWear * step(.02, uTopS);
  float sq = on * (-.0019 * exp(-q * q * .5) + .0011 * exp(-b * b * .5));
  float dsq = on * (.0019 * q / .013 * exp(-q * q * .5) - .0011 * b / .016 * exp(-b * b * .5));
  n = normalize(n - normalize(aTv) * dsq);
  vec3 P = position + normal * (sq + uShell * (.0005 + .0007 * on * smoothstep(uCuff + .003, uCuff - .001, uv.y - uTopS))) + D * uShell;
  vUvS = uv; vLu = length(tu); vRu = length(aTu); vLv = length(tv) / max(length(aTv), 1e-4); vAo = aAo; vLift = length(D); vObj = position;
  vN = normalize(normalMatrix * n); vU = normalize((modelViewMatrix * vec4(tu, 0.)).xyz); vW = normalize((modelViewMatrix * vec4(-tv, 0.)).xyz);
  #endif
  vec4 mv = modelViewMatrix * vec4(P, 1.); vViewPosition = -mv.xyz; gl_Position = projectionMatrix * mv;
  #if defined(FOOT) && !defined(NAIL)
    // Keep fine intersections of the skinned mesh and the knitted envelope inside the shell.
    gl_Position.z -= .00042 * (1. - smoothstep(.243, .28, position.y));
  #endif
  vec3 transformedNormal = vN; vec4 worldPosition = modelMatrix * vec4(P, 1.);
  #include <shadowmap_vertex>
}`;

const COMMON = `
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
varying vec3 vN, vU, vW, vViewPosition, vObj; varying vec2 vUvS; varying float vLu, vLv, vAo, vLift, vRu;
uniform sampler2D uLut, uPat, uMask; uniform vec3 uSky, uGround, uColor;
uniform float uYarn, uTopS, uCuff, uLen, uLeg, uPatAmt, uRib, uSeam, uShoe, uToeS, uWear, uAmb; uniform vec2 uPatRep, uNet;
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n21(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f); return mix(mix(h21(i), h21(i + vec2(1,0)), f.x), mix(h21(i + vec2(0,1)), h21(i + 1.), f.x), f.y); }
float h31(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float n31(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + 1.), f.x), f.y), f.z); }
// 噪声细到像素以下就淡成平均值，避免闪烁
float fine(vec2 p){ vec2 w = fwidth(p); return mix(n21(p), .5, smoothstep(.35, .95, max(w.x, w.y))); }
// 线圈的等效大小（以毫米计）：腿粗的地方每针被撑宽。同样的针数，脚踝最密，大腿最透
float cellMM(){ float ru = max(vRu, .001), circ = .34 * pow(ru / .34, .55) * max(vLu, .001) / ru; return sqrt(circ / ${WALES}. * .000580 * max(vLv, .01) / ${COURSE}) * 1000.; }
float meanCov(float yarn){ return texture2D(uLut, vec2(yarn / cellMM() / ${D_SCALE}, .5)).r; }
float patAt(vec2 k){ return uPatAmt > 0. ? texture2D(uPat, vec2(k.x * uPatRep.x, k.y / uPatRep.y)).r : 0.; }
float cuffAt(float s){ return step(.02, uTopS) * smoothstep(uCuff + .0006, uCuff - .0006, s - uTopS); }
vec3 ambient(vec3 N){ vec3 up = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz); return mix(uGround, uSky, .5 + .5 * dot(N, up)) * uAmb; }
// 大面积柔光箱的软阴影：旋转的螺旋采样
float softShadow(){
  #if NUM_DIR_LIGHT_SHADOWS > 0
  vec4 c = vDirectionalShadowCoord[0]; vec3 p = c.xyz / c.w; float a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2832, s = 0.;
  for (int i = 0; i < 28; i++) { float r = sqrt((float(i) + .5) / 28.), t = float(i) * 2.39996 + a; s += step(p.z - .0012 - .0022 * r, unpackRGBAToDepth(texture2D(directionalShadowMap[0], p.xy + vec2(cos(t), sin(t)) * r * .0088))); }
  return s / 28.;
  #else
  return 1.;
  #endif
}
float skirtShade(){ return mix(.3, 1., smoothstep(.86, .69, vObj.y)); }
// 渔网：两组斜线到像素的真实距离（米）
vec2 netDist(vec2 k, out vec4 dir){
  float a = k.x * uNet.x + k.y / uNet.y, b = k.x * uNet.x - k.y / uNet.y; vec2 g = vec2(uNet.x / vLu, 1. / (uNet.y * vLv)); float l = length(g);
  dir = vec4(-g.y, -g.x, g.y, -g.x) / l; return abs(vec2(a - round(a), b - round(b))) / l; }
`;

const SKIN = COMMON + `
uniform vec3 uSkin;
#ifdef NAIL
uniform vec3 uPolish; uniform float uPaint; varying float vNail; varying vec3 vRose;
#endif
void main(){
  if (uShoe > .5 && vUvS.y > uToeS) discard;
  vec3 V = normalize(vViewPosition), N = normalize(vN);
  // 毛孔与极浅的皮纹
  float px = length(fwidth(vObj)); vec3 q = vObj * 2600.; float fd = smoothstep(.0009, .0001, px);
  vec3 g = vec3(n31(q + vec3(.7,0,0)) - n31(q - vec3(.7,0,0)), n31(q + vec3(0,.7,0)) - n31(q - vec3(0,.7,0)), n31(q + vec3(0,0,.7)) - n31(q - vec3(0,0,.7)));
  N = normalize(N - (viewMatrix * vec4(g, 0.)).xyz * .13 * fd);
  float s = vUvS.y, u = vUvS.x, front = smoothstep(.25, .42, abs(u - .5) < .5 ? .5 - abs(u - .5) : 0.);
  float knee = exp(-pow((vObj.y - .528) / .034, 2.)) * front, low = smoothstep(.2, .02, vObj.y);
  float blotch = n31(vObj * 38.) * .55 + n31(vObj * 95.) * .3 + n31(vObj * 260.) * .15 - .5;
  vec3 alb = uSkin * (1. + .10 * blotch);
  alb *= mix(vec3(1.), vec3(1.03, .88, .86), clamp(.5 * knee + .5 * low + .55 * blotch + .1, 0., 1.));
  float vein = smoothstep(.055, .0, abs(n31(vObj * vec3(26., 9., 26.) + 4.) - .5)) * (1. - front) * smoothstep(.05, .3, vObj.y);
  alb *= mix(vec3(1.), vec3(.93, .97, .985), vein * .5);
  // 被丝袜盖住的地方：光要先穿过纱线才到皮肤
  float cov = 0.;
  if (uWear > .5) {
    float in_ = smoothstep(uTopS - .0004, uTopS + .0004, s), pat = patAt(vUvS);
    if (uNet.x > 0. && cuffAt(s) < .5) { vec4 d; vec2 n = netDist(vUvS + vec2(.0011, -.0006), d); float e = .0016 + fwidth(s); cov = .75 * max(smoothstep(e, .0002, n.x), smoothstep(e, .0002, n.y)); }
    else cov = mix(meanCov(uYarn), .93, max(pat * uPatAmt, cuffAt(s)));
    vec3 mk = texture2D(uMask, vec2((u + uLeg) * .5, s / uLen)).rgb; cov *= in_ * mk.r * mix(.3, 1., mk.b);
    alb *= 1. - .35 * step(.02, uTopS) * smoothstep(.006, .0, uTopS - s) * (1. - in_);     // 袜口压出的一道阴影
  }
  cov *= smoothstep(.05, .0, vLift);
  vec3 through = mix(vec3(1.), mix(uColor, vec3(1.), .12), cov * .8);
  float sh = softShadow(), ao = clamp(vAo, .001, 1.) * skirtShade(); vec3 aoC = pow(vec3(ao), vec3(.75, 1., 1.08));   // 皮下散射让阴影边缘偏红
  vec3 dif = ambient(N) * aoC, spec = vec3(0.);
  for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
    vec3 L = directionalLights[i].direction, H = normalize(L + V); float nl = dot(N, L);
    vec3 wrap = vec3(.38, .2, .13), d = clamp((nl + wrap) / (1. + wrap), 0., 1.); d *= d * .35 + .65;
    vec3 shc = i == 0 ? pow(vec3(sh + 1e-4), vec3(.72, 1., 1.1)) : vec3(mix(.35, 1., ao));
    dif += directionalLights[i].color * d * shc * RECIPROCAL_PI;
    float nh = max(dot(N, H), 0.), nv = max(dot(N, V), .05), F = .028 + .97 * pow(1. - clamp(dot(V, H), 0., 1.), 5.);
    float a1 = .19, a2 = .045, D1 = a1 / (PI * pow(nh * nh * (a1 - 1.) + 1., 2.)), D2 = a2 / (PI * pow(nh * nh * (a2 - 1.) + 1., 2.));
    spec += directionalLights[i].color * F * (.75 * D1 + .25 * D2) * clamp(nl, 0., 1.) / (4. * mix(nv, 1., .4)) * (i == 0 ? sh : ao);
  }
  vec3 col = alb * dif * through + spec * (1. - .85 * cov) * (1. - .3 * blotch);
  col += uSky * uAmb * .05 * pow(1. - clamp(dot(N, V), 0., 1.), 4.) * ao * (1. - cov);
  gl_FragColor = vec4(col, 1.);
  if (uShoe < .5) col *= mix(vec3(1.,.945,1.065), vec3(1.), smoothstep(.3,.52,vObj.y));
  gl_FragColor.rgb = col;
  #ifdef NAIL
    // Restore Rose Lab's display-space light bake and two glossy nail highlights.
    vec3 nn = inverseTransformDirection(N, viewMatrix);
    vec3 eye = inverseTransformDirection(V, viewMatrix);
    vec3 key = normalize(vec3(-2.45,3.,1.62) - vObj / .106);
    float facing = clamp(.52 + .48 * dot(nn, key), 0., 1.);
    float shine = max(0., dot(nn, normalize(eye + key)));
    vec3 rose = mix(vRose, vec3(.82,.555,.472)*max(.24,vRose.r), .045);
    rose += .021 + .029 * pow(shine,14.) + .032 * pow(1.-clamp(dot(nn,eye),0.,1.),3.);
    rose += .019*(n31(vObj*3400.)-.5) + .012*(n31(vObj*760.)-.5) + .009*(h21(gl_FragCoord.xy)-.5);
    vec3 nail = mix(vec3(.69,.443,.405),vec3(.985,.82,.775),facing);
    nail = mix(nail, pow(uPolish,vec3(.4545)) * (.68+.48*facing), uPaint);
    nail += .24*pow(shine,53.)+.13*pow(max(0.,dot(nn,normalize(eye+vec3(.6,.64,.5)))),80.);
    rose = mix(rose, nail, vNail);
    // Invert the studio post pass before the stocking blends in linear space.
    vec3 rgb = pow(clamp((rose+.055)/1.055,.0,.999),vec3(2.4));
    rgb = mix(rgb, .22-.78*log(max(vec3(.0001),(1.-rgb)/.78)), step(.22,rgb));
    rgb *= mix(uSkin / vec3(.896,.624,.485),vec3(1.),vNail);
    gl_FragColor.rgb = mix(rgb * through, col, smoothstep(.195,.270,vObj.y));
  #endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const FABRIC = COMMON + `
uniform sampler2D uKnit; uniform float uGloss, uLoose, uDen; uniform vec2 uTexel;
float kk(vec3 T, vec3 H, float s){ float t = dot(T, H); return exp(-t * t / (2. * s * s)); }
// 细褶：脚踝前、膝窝、膝盖上方，合身的丝袜在这些地方总会堆出几道
float crease(vec2 k){
  float f = .5 - abs(k.x - .5), y = vObj.y, a = 0.;                          // f：0 腿后，.5 腿前
  float ank = exp(-pow((y - .158) / .024, 2.)) * smoothstep(.12, .5, f), pop = exp(-pow((y - .545) / .036, 2.)) * smoothstep(.2, .0, f), kn = exp(-pow((y - .592) / .022, 2.)) * smoothstep(.2, .5, f) * .35;
  float ach = exp(-pow((y - .165) / .03, 2.)) * smoothstep(.16, .0, f) * .5, m = ank + pop + kn + ach; if (m < .01) return 0.;
  float wob = n21(vec2(k.x * 9., k.y * 26.)) * 1.7 + n21(vec2(k.x * 26., k.y * 60.) + 7.) * .5, w = sin((k.y / .0088 + wob * 1.5) * 6.2832);
  return m * uLoose * .6 * (w * .5 + .5) * (w * .5 + .5) * smoothstep(.25, .75, n21(vec2(k.x * 13. + 3., k.y * 70.))); }
void main(){
  float s = vUvS.y, u = vUvS.x;
  if (s < uTopS || (uShoe > .5 && s > uToeS)) discard;
  vec2 muv = vec2((clamp(u, .001, .999) + uLeg) * .5, s / uLen); vec3 dmg = texture2D(uMask, muv).rgb; float intact = dmg.r;
  if (intact < .02) discard;
  vec3 V = normalize(vViewPosition), N = normalize(vN); if (dot(N, V) < 0.) N = -N;
  vec3 U = normalize(vU - N * dot(vU, N)), W = normalize(vW - N * dot(vW, N) - U * dot(vW, U));
  float cuff = cuffAt(s), press = smoothstep(.03, .003, vLift);
  // —— 细褶与罗纹：改变法线，也改变疏密
  float e = .0007, cr = 0., crs = 0.;
  if (uLoose > .0) { cr = crease(vUvS) * press; crs = (crease(vUvS + vec2(0., e)) * press - cr) / e; }
  N = normalize(N + W * crs * .00095);
  float ribN = mix(uRib, 84., cuff), ribV = .5, ribOn = max(step(1., uRib), cuff);
  if (ribOn > .5) { float ph = u * ribN, fw = fwidth(ph), k = smoothstep(.55, .2, fw), c = cos(6.2832 * ph); ribV = mix(.5, smoothstep(-.75, .35, c), k); N = normalize(N + U * sin(6.2832 * ph) * k * smoothstep(-1., -.2, c) * .75); }
  float nv = clamp(dot(N, V), .06, 1.);

  // —— 纱线
  float mm = cellMM(), pat = patAt(vUvS), dense = pat * uPatAmt;
  float grad = 1.;
  float seam = 0., su = min(u, 1. - u) * vLu;
  if (uSeam > .5) { float pw = fwidth(s); seam = smoothstep(.0011 + pw * .6, .0011 - pw * .3, su); dense = max(dense, seam); }
  float yarn = uYarn * (1. + .9 * dense + 1.1 * cuff) * (1. + .05 * (fine(vec2(u * 33., s * 2600.)) - .5));
  yarn *= 1. + .22 * smoothstep(uToeS - .03, uToeS, s);
  vec2 kc = vec2(u * ${WALES}., s / .00058); vec2 fw = fwidth(kc); float foot = max(fw.x, fw.y * ${COURSE});     // 一个像素盖住多少针
  float r = yarn / mm, near = smoothstep(.62, .24, foot);
  float mean = meanCov(yarn), cov = mean; vec4 kn = vec4(1., .5, .5, .5); float round_ = 1., strand = 0., under = 0.;
  if (near > 0.) {
    kn = texture2D(uKnit, kc * .5); float d = kn.r * ${D_SCALE}, aa = max(foot * .55, .012);
    float thick = r * mix(1., 1.35, 1. - nv);                                 // 斜看时纱线的圆柱侧面也挡光
    float crisp = smoothstep(thick + aa, thick - aa, d); round_ = mix(1., sqrt(max(1. - pow(min(d / max(thick, 1e-3), 1.), 2.), .08)) * mix(.62, 1., kn.a), near);
    // 凑得足够近时：一根纱线其实是几十根细丝并成的，边缘蓬松、半透明；纱线还会在皮肤上落下淡淡的影子
    float mic = smoothstep(.075, .028, foot), q = d / max(thick, 1e-3), fz = n21(kc * 9.);
    strand = mic * (.55 * cos(q * 10. + 5. * n21(kc * 1.7)) + .6 * (n21(vec2(kc.x * 26. * abs(cos(6.2832 * kn.b)) + q * 6., kc.y * 7.)) - .5));
    crisp *= 1. - mic * smoothstep(.45, 1.1, q + .35 * (fz - .5)) * .55; crisp = max(crisp, mic * .22 * smoothstep(thick * 1.55, thick, d + .03 * (fz - .5)));
    under = near * press * .34 * smoothstep(thick * 1.9 + aa, thick * .4, texture2D(uKnit, kc * .5 + vec2(.055, .05)).r * ${D_SCALE});
    cov = mix(mean, crisp, near);
  }
  // —— 织物不是绝对均匀的：每条纵行、每圈横列、每一小片都略有疏密
  float cloud = n21(vec2(u * 14., s * 34.)) * .6 + n21(vec2(u * 38., s * 90.)) * .4 - .5, streak = (fine(vec2(u * 260., s * 22.)) + fine(vec2(u * 90., s * 9.))) * .5 - .5, ring = fine(vec2(u * 5., s * 1150.)) - .5, grain = fine(vec2(u * 260., s * 1000.)) - .5;
  float uneven = .17 * cloud + .20 * streak + .09 * ring + .25 * grain;
  uneven *= mix(.35, 1., smoothstep(.1, .6, nv));
  cov = clamp(cov * (1. + uneven * mix(1., .4, near)), 0., 1.);
  cov = mix(cov, mix(.97, cov, .3 * near), max(dense, cuff));
  if (uRib > .5) cov = mix(cov * mix(.78, 1., ribV), cov, near * .5);
  cov = mix(cov, 1. - (1. - cov) * (1. - .55 * clamp(cr, 0., 1.)), .8);
  // —— 斜着看要穿过更多纱线：边缘自然变深，这是丝袜最重要的特征
  float T = pow(1. - min(cov, .995), mix(pow(nv, -1.22), mix(1., pow(nv, -.8), .5), near));
  float alpha = 1. - T;
  vec3 yarnT = U; float tw = 0.;
  // —— 渔网
  vec4 nd; float rope = 0.;
  if (uNet.x > 0. && cuff < .5) {
    vec2 q = netDist(vUvS, nd); float R0 = .00034 + .00016 * uDen / 40., pw = length(vec2(fwidth(u) * vLu, fwidth(s) * vLv)), kn_ = exp(-dot(q, q) / (R0 * R0 * 5.)); R0 *= 1. + .75 * kn_;
    vec2 m = smoothstep(vec2(R0 + pw * .6), vec2(R0 - pw * .6), q) * clamp(R0 * 2. / pw, 0., 1.); rope = max(m.x, m.y);
    vec2 td = q.x < q.y ? nd.xy : nd.zw; yarnT = normalize(U * td.x + W * td.y); vec3 B = cross(yarnT, N);
    float qd = min(q.x, q.y) / R0; round_ = mix(1., sqrt(max(1. - qd * qd, .1)), smoothstep(R0 * 1.4, R0 * .4, pw));
    tw = fine(vec2(dot(td, vec2(u * vLu, -s)) * 2600. + qd, qd * 2.)) - .5; alpha = rope * .97; cov = alpha;
  }
  // —— 抽丝：线圈脱散后只剩横向的细丝，一格一格像梯子
  float lad = (1. - dmg.b) * step(uNet.x, 0.), fray = (1. - dmg.g) * intact;
  if (lad > .01) {
    float k = s / .00105 + .7 * n21(vec2(u * 150., s * 120.)), fk = fwidth(k), ln = abs(fract(k) - .5), rung = mix(smoothstep(.10 + fk * .7, .10 - fk * .7, ln), .2, smoothstep(.35, .9, fk));
    rung = max(rung, .85 * fray); alpha = mix(alpha, rung * mix(.72, .95, 1. - nv), lad); cov = mix(cov, rung, lad); yarnT = U;
  }
  alpha = mix(alpha, max(alpha, .82), fray * (1. - lad) * .7);
  // —— 破洞边缘：断开的纱线缩成一道卷边
  float lip = 0.;
  { vec2 t = uTexel * 1.5; lip = 1. - min(min(texture2D(uMask, muv + vec2(t.x, 0.)).r, texture2D(uMask, muv - vec2(t.x, 0.)).r), min(texture2D(uMask, muv + vec2(0., t.y)).r, texture2D(uMask, muv - vec2(0., t.y)).r)); lip *= smoothstep(.3, .8, intact); }
  alpha = mix(alpha, max(alpha, .78), lip * (.35 + .65 * n21(vUvS * vec2(170., 420.)))); alpha *= intact;

  // —— 光照：把纱线当成细圆柱。绕腿走向的圈弧给出沿腿纵向的一道光，圈柱给出横向铺开的柔光
  float sh = softShadow(), ao = mix(1., clamp(vAo, .001, 1.), press) * skirtShade();
  vec2 ax = kn.gb * 2. - 1.; float ang = .5 * atan(ax.y, ax.x); vec3 Tn = normalize(U * cos(ang) + W * sin(ang));
  vec3 dif = ambient(N) * ao, spec = vec3(0.); float wid = mix(.34, .15, uGloss), pileW = 1. - uGloss;
  for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
    vec3 L = directionalLights[i].direction, H = normalize(L + V); float nl = dot(N, L), vis = i == 0 ? sh : ao;
    dif += directionalLights[i].color * clamp((nl + .3) / 1.3, 0., 1.) * vis * RECIPROCAL_PI;
    float lit = smoothstep(-.08, .55, nl) * vis, nh = max(dot(N, H), 0.);
    float far = .62 * kk(uNet.x > 0. ? yarnT : U, H, wid) * pow(nh, 3.) + .38 * .5 * (kk(normalize(W + U * .42), H, wid * 1.3) + kk(normalize(W - U * .42), H, wid * 1.3)) * pow(nh, 7.);
    float close = kk(Tn, H, wid) * pow(nh, 4.) * 1.15;
    spec += directionalLights[i].color * mix(far, close, near) * lit;
    spec += directionalLights[i].color * .12 * pileW * pow(1. - nv, 3.) * clamp(nl + .4, 0., 1.) * vis * .4;    // 哑光绒面的边缘柔光
  }
  float glint = 1. + 1.1 * grain + .8 * streak + .5 * ring + (near > 0. ? near * 1.2 * (fine(vec2(u * 5200., s * 5200.)) - .5) : 0.);
  round_ *= 1. + .8 * strand;
  vec3 alb = (uColor + vec3(.009, .0094, .0102) * (1. - .6 * dense)) * (1. + .5 * uneven + .4 * tw) * mix(1., round_, .75) * mix(1., .72, dense * .3) * mix(.72, 1., ribOn > .5 ? ribV : 1.);
  alb *= 1. - .25 * clamp(cr, 0., 1.);
  vec3 tint = mix(vec3(1.), uColor / max(max(uColor.r, max(uColor.g, uColor.b)), .02), .35);
  vec3 col = alb * dif + spec * tint * glint * round_ * mix(.03, .24, uGloss) * (.55 + .45 * smoothstep(.0, .3, cov)) * mix(1., .5, max(cuff, dense));
  col += lip * uColor * dif * .3;
  under *= intact * (1. - lad) * step(uNet.x, 0.); float outA = alpha + (1. - alpha) * under; col *= alpha / max(outA, 1e-3);
  gl_FragColor = vec4(col, clamp(outA, 0., .995));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function makeMaterials(meta, dispTex, maskTex, maskSize) {
  const { tex, lutTex } = makeKnit(), L = meta.leg, ds = L.length / (L.rows - 1), v = (value) => ({ value });
  const U = {                                                                   // 两条腿、皮肤与丝袜共用
    uDisp: v(dispTex), uSim: v(new THREE.Vector2(L.simCols, L.simRows)), uLen: v(L.length), uKnit: v(tex), uLut: v(lutTex), uPat: v(null), uMask: v(maskTex), uTexel: v(maskSize),
    uSky: v(new THREE.Color()), uGround: v(new THREE.Color()), uAmb: v(1), uColor: v(new THREE.Color()), uSkin: v(new THREE.Color()),
    uYarn: v(0.05), uDen: v(20), uTopS: v(0), uCuff: v(0.03), uPatAmt: v(0), uPatRep: v(new THREE.Vector2(10, 0.04)), uRib: v(0), uSeam: v(0), uNet: v(new THREE.Vector2()),
    uPaint: v(0), uPolish: v(new THREE.Color()), uShoe: v(1), uToeS: v(meta.toeRow * ds), uWear: v(1), uGloss: v(0.5), uLoose: v(0.5) };
  const make = (frag, leg, shell, extra) => {
    const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, lights: true, uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...extra });
    Object.assign(m.uniforms, U, { uLeg: v(leg), uShell: v(shell), receiveShadow: v(true) }); return m;
  };
  return { U,
    foot: (leg) => make(SKIN, leg, 0, { defines: { FOOT: 1, NAIL: 1 } }),
    sock: (leg) => make(FABRIC, leg, 1, { defines: { FOOT: 1 }, transparent: true, depthWrite: false }),
    skin: (leg) => make(SKIN, leg, 0, {}), fabric: (leg) => make(FABRIC, leg, 1, { transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: false }) };
}
// D 数 -> 纱线半径（毫米）
export const yarnRadius = (D) => 0.0084 * Math.pow(D, 0.68);

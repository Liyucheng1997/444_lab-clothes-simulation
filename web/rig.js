// 腿的骨架：髋 — 膝 — 踝 — 五趾。脚的位置和朝向由动作给出，膝和髋用两段 IK 反求，所以脚能真正踩在地上。
// 顶点在着色器里变形（POSE_GLSL）；点选脚和贴地计算用同一套公式在 CPU 上算（footPoint）。
import * as THREE from 'three';

const NONE = [0, 0, 0, 0, 0];
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const clamp = THREE.MathUtils.clamp, smooth = THREE.MathUtils.smoothstep;
export const KNEE = [0.470, 0.578];                          // 膝的过渡区（腿的静止坐标）
const BALL_Z = 0.091, HEEL_Z = -0.032;                       // 踮脚时绕跖球滚动，勾脚时绕足跟滚动
// 赤脚站立：脚踝的平面位置和外旋角。左右略有前后差，站姿才不呆板
const STAND = [{ x: -0.071, z: 0.016, yaw: 0.17 }, { x: 0.071, z: -0.006, yaw: 0.13 }];

export const POSE_GLSL = `
uniform vec4 uQT, uQS, uQF, uQR; uniform vec3 uK, uK1, uA, uA1, uPR; uniform float uFloorY;
vec3 qrot(vec4 q, vec3 v){ vec3 t = 2. * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
vec4 qmix(vec4 a, vec4 b, float t){ return normalize(mix(a, dot(a, b) < 0. ? -b : b, t)); }
#ifdef FOOT
attribute float aPhi; attribute vec4 aJoint, aWeight; uniform vec4 uToeQ[18], uToeD[18];
vec4 gToe, gLeg; vec3 gT;
void poseInit(){                                             // 脚趾用对偶四元数，弯曲处不塌；踝在小腿和脚之间逐点插值
  vec4 d = vec4(0.); gToe = vec4(0.);
  for (int i = 0; i < 4; i++) { int j = int(aJoint[i] + .5); gToe += uToeQ[j] * aWeight[i]; d += uToeD[j] * aWeight[i]; }
  float l = length(gToe); gToe /= l; d /= l; gT = 2. * (gToe.w * d.xyz - d.w * gToe.xyz + cross(gToe.xyz, d.xyz));
  gLeg = qmix(uQS, uQF, aPhi);
}
vec3 posePoint(vec3 p){ p = uA1 + qrot(gLeg, qrot(gToe, p) + gT - uA); float h = p.y - uFloorY; p.y = uFloorY + .5 * (h + sqrt(h * h + 4e-7)); return p; }   // 踩实的地方脚底被压平
vec3 poseDir(vec3 v){ return qrot(gLeg, qrot(gToe, v)); }
vec3 restPoint(vec3 p){ return qrot(uQR, p) + uPR; }
#else
vec4 gLeg;
void poseInit(){ gLeg = qmix(uQT, uQS, 1. - smoothstep(${KNEE[0]}, ${KNEE[1]}, position.y)); }
vec3 posePoint(vec3 p){ return uK1 + qrot(gLeg, p - uK); }
vec3 poseDir(vec3 v){ return qrot(gLeg, v); }
vec3 restPoint(vec3 p){ return p; }
#endif
`;

export const neutralFoot = () => ({ x: 0, z: 0, lift: 0, yaw: 0, pitch: 0, roll: 0, fan: 0, curl: [0, 0, 0, 0, 0] });
export const neutralBody = () => ({ x: 0, y: 0, z: 0, tilt: 0 });

export function createRig(data) {
  const legs = data.legs.map((L, k) => {
    const s = L.side, m = (p) => new THREE.Vector3(p[0] * s, p[1], p[2]);
    const restQ = new THREE.Quaternion().fromArray(L.quat), restP = new THREE.Vector3().fromArray(L.pos);
    const ankle = m(data.pivots[0]), hip = new THREE.Vector3().fromArray(L.hip), knee = new THREE.Vector3().fromArray(L.knee), A = ankle.clone().applyQuaternion(restQ).add(restP);
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(restQ).setY(0).normalize();
    const v4 = (n) => Array.from({ length: n }, () => new THREE.Vector4(0, 0, 0, n > 1 ? 0 : 1)), v = (value) => ({ value });
    const U = { uQT: v(v4(1)[0]), uQS: v(v4(1)[0]), uQR: v(new THREE.Vector4(...L.quat)), uPR: v(restP), uK: v(knee), uK1: v(knee.clone()) };
    const F = { uQF: v(v4(1)[0]), uQS: v(v4(1)[0]), uA: v(ankle), uA1: v(A.clone()), uQR: U.uQR, uPR: U.uPR, uToeQ: v(v4(18)), uToeD: v(v4(18)), uFloorY: v(0) };
    F.uToeQ.value.forEach((q) => q.set(0, 0, 0, 1));
    return { k, s, hip, knee, A, ankle, restQ, restP, fwd, l1: knee.distanceTo(hip), l2: A.distanceTo(knee), pivots: data.pivots.map(m), legUniforms: U, footUniforms: F,
      hip1: hip.clone(), knee1: knee.clone(), ankle1: A.clone(), qT: Q(), qS: Q(), qF: Q(), inv: { t: Q(), s: Q() }, sole: null, ground: 1, reach: [0, 0, 0, 0, 0] };
  });
  const floor = data.floor, standY = legs.map((l) => l.ankle.y - floor);
  const body = { x: 0, y: 0, z: 0 };                          // 骨盆相对原姿势的位移
  let shoe = null;                                            // 穿着的平底鞋；16 号骨是鞋头，17 号是拖鞋后半
  // 赤脚时骨盆降到腿几乎伸直的高度；两腿取较低的一侧
  const baseY = Math.min(...legs.map((l, k) => standY[k] + Math.sqrt(((l.l1 + l.l2) * .9965) ** 2 - (STAND[k].x - l.hip.x) ** 2 - (STAND[k].z - .0 - l.hip.z) ** 2) - l.hip.y));

  // —— 脚趾：每根趾 跖趾、近节、远节 三个关节依次相乘，存成对偶四元数
  const q0 = Q(), q1 = Q(), rq = Q(), t0 = V(), t1 = V(), tmp = V(), tmp2 = V();
  const THONG = [-.10, .035, .03, .025, .015];               // 人字拖的柱子夹在大脚趾和二趾之间，把脚趾撑开一点
  const hinge = V(), Ds_ = (d, a) => d.set(.5 * (t0.x * a.w + t0.y * a.z - t0.z * a.y), .5 * (t0.y * a.w + t0.z * a.x - t0.x * a.z), .5 * (t0.z * a.w + t0.x * a.y - t0.y * a.x), -.5 * (t0.x * a.x + t0.y * a.y + t0.z * a.z));
  function toes(l, p, ext) {
    const Qs = l.footUniforms.uToeQ.value, Ds = l.footUniforms.uToeD.value;
    if (shoe) {                                                // 鞋头整片弯折；拖鞋后半比脚跟落后一点
      ext *= shoe.flex; hinge.set(shoe.mtp[0] * l.s, shoe.mtp[1], shoe.mtp[2]);
      for (const [i, a] of [[16, -ext], [17, -(shoe.lag ?? 0) * Math.max(0, p.pitch)]]) { rq.setFromAxisAngle(X, a); t0.copy(hinge).applyQuaternion(rq).negate().add(hinge); Qs[i].set(rq.x, rq.y, rq.z, rq.w); Ds_(Ds[i], Qs[i]); }
      p = { ...p, fan: shoe.closed ? 0 : p.fan * .4, curl: p.curl.map((c) => (shoe.closed ? 0 : c < 0 ? c * .8 : c * .25)) };
    }
    for (let t = 0; t < 5; t++) {
      const c = p.curl[t], up = Math.min(c, 0), dn = Math.max(c, 0);
      const bend = [-ext + l.reach[t] + up * .85 + dn * .42, up * .10 + dn * (t ? .80 : .62) + ext * .10, dn * .45 + ext * .05]; if (shoe?.flat) { bend[0] += .10; bend[1] -= t ? .34 : .10; bend[2] -= t ? .16 : 0; }                    // 宽鞋头里脚趾放平
      q0.identity(); t0.set(0, 0, 0);
      for (let j = 0; j < 3; j++) {
        const i = 1 + t * 3 + j, pv = l.pivots[i];
        rq.setFromAxisAngle(X, bend[j]); if (!j) rq.premultiply(q1.setFromAxisAngle(Y, l.s * ((t - 1.6) * .085 * p.fan + (shoe?.thong ? THONG[t] : 0))));
        t1.copy(pv).applyQuaternion(rq).negate().add(pv).applyQuaternion(q0); t0.add(t1); q0.multiply(rq);
        const w = q0.w < 0 ? -1 : 1; Qs[i].set(q0.x * w, q0.y * w, q0.z * w, q0.w * w);
        Ds_(Ds[i], Qs[i]);
      }
    }
  }
  // 与 POSE_GLSL 里的 poseInit / posePoint 相同
  function footPoint(l, data, i, out) {
    const Qs = l.footUniforms.uToeQ.value, Ds = l.footUniforms.uToeD.value, { joint, weight, phi } = data; let x = 0, y = 0, z = 0, w = 0, a = 0, b = 0, c = 0, d = 0;
    for (let j = i * 4; j < i * 4 + 4; j++) { const g = weight[j]; if (!g) continue; const q = Qs[joint[j]], e = Ds[joint[j]]; x += q.x * g; y += q.y * g; z += q.z * g; w += q.w * g; a += e.x * g; b += e.y * g; c += e.z * g; d += e.w * g; }
    const n = 1 / Math.sqrt(x * x + y * y + z * z + w * w); x *= n; y *= n; z *= n; w *= n; a *= n; b *= n; c *= n; d *= n;
    out.set(data.pos[i * 3] * (data.mirrored ? 1 : l.s), data.pos[i * 3 + 1], data.pos[i * 3 + 2]).applyQuaternion(q0.set(x, y, z, w));
    out.x += 2 * (w * a - d * x + y * c - z * b) - l.ankle.x; out.y += 2 * (w * b - d * y + z * a - x * c) - l.ankle.y; out.z += 2 * (w * c - d * z + x * b - y * a) - l.ankle.z;
    const f = l.footUniforms, qs = f.uQS.value, qf = f.uQF.value, sg = qs.dot(qf) < 0 ? -1 : 1, t = phi[i];
    q0.set(qs.x + (qf.x * sg - qs.x) * t, qs.y + (qf.y * sg - qs.y) * t, qs.z + (qf.z * sg - qs.z) * t, qs.w + (qf.w * sg - qs.w) * t).normalize();
    return out.applyQuaternion(q0).add(l.ankle1);
  }
  function bindSole(data) {                                   // 贴地只看脚底最低的几百个点
    const ids = []; for (let i = 0; i < data.phi.length; i++) if (data.phi[i] > .98 && data.pos[i * 3 + 1] < floor + .012) ids.push(i);
    const toe = (i) => { for (let j = i * 4; j < i * 4 + 4; j++) if (data.joint[j] && data.weight[j] > 150) return ((data.joint[j] - 1) / 3) | 0; return -1; };
    const part = (t, max) => { const a = ids.filter((i) => toe(i) === t); return a.filter((_, i) => i % Math.ceil(a.length / max) === 0); };
    const ball = part(-1, 200), toePads = [0, 1, 2, 3, 4].map((t) => part(t, 36)), all = ball.concat(...toePads);
    legs.forEach((l) => { l.ball = ball; l.toePads = toePads; l.sole = all; l.data = data; });
  }

  function wearShoe(s) {
    shoe = s; if (!s) return;
    const y = s.data.pos, n = s.data.phi.length; let low = 9; for (let i = 0; i < n; i++) low = Math.min(low, y[i * 3 + 1]);
    const ids = []; for (let i = 0; i < n; i++) if (y[i * 3 + 1] < low + .009) ids.push(i);
    s.ids = ids.filter((_, i) => i % Math.ceil(ids.length / 420) === 0);
  }

  const M0 = new THREE.Matrix4(), M1 = new THREE.Matrix4(), ax = V(), ay = V(), az = V();
  function frame(m, dir, fwd) { ay.copy(dir).normalize(); ax.crossVectors(ay, fwd).normalize(); az.crossVectors(ax, ay); return m.makeBasis(ax, ay, az); }
  function aim(out, d0, f0, d1, f1) { frame(M0, d0, f0); frame(M1, d1, f1); return out.setFromRotationMatrix(M1.multiply(M0.transpose())); }

  function solve(feet, hips) {
    // 1. 脚：绕跖球或足跟滚动，再压到地面上
    legs.forEach((l, k) => {
      const p = feet[k], st = STAND[k], yaw = l.s * (st.yaw + p.yaw);
      l.ground = 1 - smooth(p.lift, .002, .035);
      const ext = Math.max(0, p.pitch) * l.ground;             // 踮脚时脚趾留在地面，跖趾关节反折
      toes(l, p, ext);
      l.qF.setFromAxisAngle(Y, yaw).multiply(q0.setFromAxisAngle(X, p.pitch)).multiply(q1.setFromAxisAngle(Z, l.s * p.roll));
      const pz = p.pitch > 0 ? BALL_Z : HEEL_Z, py = floor + (p.pitch > 0 ? .013 : .026);
      tmp.set(0, py - l.ankle.y, pz - l.ankle.z);              // 踝 -> 支点，未旋转
      tmp2.copy(tmp).applyQuaternion(q0.setFromAxisAngle(Y, yaw));
      l.ankle1.set(st.x + l.s * p.x, standY[k], st.z + p.z).add(tmp2).sub(tmp.applyQuaternion(l.qF));
      l.footUniforms.uQF.value.copy(l.qF); l.footUniforms.uQS.value.copy(l.qF);
      const lowest = (ids) => { let low = 1; for (const i of ids) low = Math.min(low, footPoint(l, shoe?.data ?? l.data, i, tmp).y); return low; };
      if (shoe) { l.reach.fill(0); toes(l, p, ext); l.ankle1.y += p.lift - lowest(shoe.ids); }
      else if (l.sole) {                                       // 先让跖球 / 足跟着地，再逐根调整脚趾，使趾腹也落在地面上
        const relax = { ...p, curl: NONE }; l.reach.fill(0); toes(l, relax, ext);
        const base = lowest(l.ball), w = l.ground * smooth(p.pitch, -.06, .0), len = [.036, .033, .030, .027, .023];
        for (let pass = 0; pass < 3; pass++) { for (let t = 0; t < 5; t++) l.reach[t] = clamp(l.reach[t] + (lowest(l.toePads[t]) - base) / len[t] * w, -.5, .5); toes(l, relax, ext); }
        toes(l, p, ext);
        l.ankle1.y += p.lift - lowest(l.sole) - .0011 * l.ground;           // 承重时软组织压下去约 1 毫米
      }
    });
    // 2. 骨盆：跟着支撑脚升降、前移，并且不超过腿长
    const rise = Math.min(...legs.map((l, k) => l.ankle1.y - standY[k])), adv = legs.map((l, k) => l.ankle1.z - STAND[k].z - feet[k].z);
    body.x = hips.x; body.z = hips.z + .85 * Math.min(...adv) + .12 * Math.max(...adv); body.y = baseY + hips.y + rise;
    legs.forEach((l, k) => { l.hip1.copy(l.hip); l.hip1.x += body.x; l.hip1.z += body.z; l.hip1.y += l.s * hips.tilt; });
    for (const l of legs) { const r = (l.l1 + l.l2) * .9985, d2 = (l.hip1.x - l.ankle1.x) ** 2 + (l.hip1.z - l.ankle1.z) ** 2; body.y = Math.min(body.y, l.ankle1.y + Math.sqrt(Math.max(r * r - d2, .01)) - l.hip1.y); }
    // 3. 两段 IK：膝盖朝脚尖方向弯
    legs.forEach((l, k) => {
      l.hip1.y += body.y;
      const yaw = l.s * (STAND[k].yaw * .75 + feet[k].yaw * .55), f = tmp2.set(Math.sin(yaw), 0, Math.cos(yaw)).clone();
      const d = tmp.subVectors(l.ankle1, l.hip1).clone(), len = clamp(d.length(), .3, (l.l1 + l.l2) * .9999); d.normalize();
      const a = clamp((l.l1 * l.l1 + len * len - l.l2 * l.l2) / (2 * l.l1 * len), -1, 1), b = f.clone().addScaledVector(d, -f.dot(d)).normalize();
      l.knee1.copy(l.hip1).addScaledVector(d, l.l1 * a).addScaledVector(b, l.l1 * Math.sqrt(1 - a * a));
      aim(l.qT, t0.subVectors(l.knee, l.hip), l.fwd, t1.subVectors(l.knee1, l.hip1), f);
      aim(l.qS, t0.subVectors(l.A, l.knee), l.fwd, t1.subVectors(l.ankle1, l.knee1), f);
    });
    write();
  }
  function write() {
    for (const l of legs) {
      const U = l.legUniforms, F = l.footUniforms;
      U.uQT.value.copy(l.qT); U.uQS.value.copy(l.qS); U.uK1.value.copy(l.knee1);
      F.uQF.value.copy(l.qF); F.uQS.value.copy(q0.copy(l.qS).multiply(l.restQ)); F.uA1.value.copy(l.ankle1);
      l.inv.t.copy(l.qT).conjugate(); l.inv.s.copy(l.qS).conjugate();
    }
  }
  function rest() {                                           // 高跟鞋：回到建模时的站姿
    body.x = body.y = body.z = 0;
    for (const l of legs) { l.hip1.copy(l.hip); l.knee1.copy(l.knee); l.ankle1.copy(l.A); l.qT.identity(); l.qS.identity(); l.qF.copy(l.restQ); }
    write();
  }
  // 腿的静止坐标 <-> 当前姿势（丝袜解算在静止坐标里做，抓取时要换算）
  function legQuat(l, y, out) { const w = 1 - smooth(y, ...KNEE), sg = l.qT.dot(l.qS) < 0 ? -1 : 1; return out.set(l.qT.x + (l.qS.x * sg - l.qT.x) * w, l.qT.y + (l.qS.y * sg - l.qT.y) * w, l.qT.z + (l.qS.z * sg - l.qT.z) * w, l.qT.w + (l.qS.w * sg - l.qT.w) * w).normalize(); }
  const poseLeg = (k, p, y = p.y) => p.sub(legs[k].knee).applyQuaternion(legQuat(legs[k], y, q0)).add(legs[k].knee1);
  const unposeLeg = (k, p, y) => p.sub(legs[k].knee1).applyQuaternion(legQuat(legs[k], y, q0).conjugate()).add(legs[k].knee);
  // 骨盆坐标里的一点 -> 大腿静止坐标：裙子的碰撞用
  function thigh(x, y, z, out) {
    const l = legs[x + body.x < (l0x() + l1x()) / 2 ? 0 : 1], q = l.inv.t, vx = x + body.x - l.hip1.x, vy = y + body.y - l.hip1.y, vz = z + body.z - l.hip1.z;
    const tx = 2 * (q.y * vz - q.z * vy), ty = 2 * (q.z * vx - q.x * vz), tz = 2 * (q.x * vy - q.y * vx), w = 1 - smooth(y, .83, .93);
    out[0] = x + (vx + q.w * tx + q.y * tz - q.z * ty + l.hip.x - x) * w; out[1] = y + (vy + q.w * ty + q.z * tx - q.x * tz + l.hip.y - y) * w; out[2] = z + (vz + q.w * tz + q.x * ty - q.y * tx + l.hip.z - z) * w;
  }
  const l0x = () => legs[0].hip1.x, l1x = () => legs[1].hip1.x;
  return { legs, body, floor, join: data.join, STAND, solve, rest, footPoint, bindSole, poseLeg, unposeLeg, thigh, wearShoe };
}

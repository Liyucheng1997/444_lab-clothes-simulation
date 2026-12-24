// 上半身：脊柱、头颈、双臂和手指的姿势，表情和视线。手的位置给目标点，肘和肩由两段 IK 反求；所有量都过弹簧，拖动、动作、碰触可以随时互相打断
import * as THREE from 'three';

const { sin, cos, PI, max, min, abs, floor, hypot } = Math, TAU = PI * 2;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp, smooth = THREE.MathUtils.smoothstep;
const ease = (x) => { x = clamp(x, 0, 1); return x * x * x * (10 - 15 * x + 6 * x * x); };
const key = (t, k) => { if (t <= k[0]) return k[1]; for (let i = 2; i < k.length; i += 2) if (t <= k[i]) return lerp(k[i - 1], k[i + 1], ease((t - k[i - 2]) / (k[i] - k[i - 2]))); return k[k.length - 1]; };
const hash = (n) => { const x = sin(n * 127.1 + 11.7) * 43758.5453; return x - floor(x); }, drift = (t, s) => (sin(t * .83 + s * 5.1) + .62 * sin(t * 1.37 + s * 2.3) + .38 * sin(t * 2.29 + s * 7.7)) / 2;

// ------------------------------------------------------------------ 手势：五指弯曲（拇指到小指，0 自然，1 握紧，负数伸直），张开，拇指内收
export const HANDS = {
  relax: { name: '放松', c: [.06, .10, .16, .22, .28], s: 0, t: .10 }, open: { name: '张开', c: [-.18, -.22, -.22, -.22, -.20], s: .85, t: -.35 }, flat: { name: '并拢', c: [.05, -.20, -.20, -.20, -.18], s: -.25, t: .35 },
  fist: { name: '握拳', c: [.75, 1, 1, 1, 1], s: -.1, t: .75 }, yeah: { name: '比耶', c: [.85, -.22, -.22, 1, 1], s: .9, t: .95 }, thumb: { name: '点赞', c: [-.45, 1, 1, 1, 1], s: 0, t: -.55 },
  point: { name: '指', c: [.7, -.22, .95, 1, 1], s: 0, t: .7 }, ok: { name: 'OK', c: [.42, .62, -.10, -.18, -.20], s: .5, t: .62 }, heart: { name: '指心', c: [.10, .50, 1, 1, 1], s: 0, t: .45 }, cup: { name: '捧心', c: [-.25, .46, .50, .56, .62], s: -.3, t: -.45 }, elegant: { name: '兰花', c: [.20, .02, .34, .26, .02], s: .45, t: .30 },
};
// ------------------------------------------------------------------ 表情
export const FACES = {
  calm: { name: '平静', u: { mouthSmileLeft: .24, mouthSmileRight: .24, cheekSquintLeft: .12, cheekSquintRight: .12, browInnerUp: .10 } }, smile: { name: '微笑', u: { mouthSmileLeft: .50, mouthSmileRight: .50, cheekSquintLeft: .55, cheekSquintRight: .55, eyeSquintLeft: .25, eyeSquintRight: .25, browInnerUp: .15 } },
  laugh: { name: '大笑', u: { mouthSmileLeft: .78, mouthSmileRight: .78, jawOpen: .22, mouthUpperUpLeft: .25, mouthUpperUpRight: .25, cheekSquintLeft: .9, cheekSquintRight: .9, eyeSquintLeft: .65, eyeSquintRight: .65, browOuterUpLeft: .2, browOuterUpRight: .2 } },
  surprise: { name: '惊讶', u: { jawOpen: .36, mouthFunnel: .30, eyeWideLeft: .8, eyeWideRight: .8, browInnerUp: .8, browOuterUpLeft: .7, browOuterUpRight: .7 } }, pout: { name: '嘟嘴', u: { mouthPucker: .85, browInnerUp: .35, cheekPuff: .25 } },
  wink: { name: '眨眼', u: { eyeBlinkLeft: 1, cheekSquintLeft: .8, mouthSmileLeft: .85, mouthSmileRight: .6, browOuterUpRight: .3 } }, angry: { name: '生气', u: { browDownLeft: .9, browDownRight: .9, eyeSquintLeft: .3, eyeSquintRight: .3, mouthPressLeft: .5, mouthPressRight: .5, mouthFrownLeft: .5, mouthFrownRight: .5, noseSneerLeft: .2, noseSneerRight: .2 } },
  sad: { name: '难过', u: { browInnerUp: 1, mouthFrownLeft: .9, mouthFrownRight: .9, eyeSquintLeft: .15, eyeSquintRight: .15, mouthPucker: .1 } }, shy: { name: '害羞', u: { mouthSmileLeft: .5, mouthSmileRight: .5, mouthPressLeft: .3, mouthPressRight: .3, browInnerUp: .4, eyeSquintLeft: .25, eyeSquintRight: .25 } },
};
const REACT = {                                                                   // 碰一下的反应：[名称, 表情, 持续秒数, 身体动作(目标, u 0..1, 左右)]
  scalp: ['摸摸头', { eyeBlinkLeft: .95, eyeBlinkRight: .95, mouthSmileLeft: .55, mouthSmileRight: .55, browInnerUp: .25 }, 1.6, (g, e, s) => { g.head[0] += .12 * e; g.head[2] += .10 * s * e; }],
  hair: ['头发', { mouthSmileLeft: .3, mouthSmileRight: .3 }, 1.2, (g, e, s) => { g.head[2] -= .12 * s * e; g.head[1] += .16 * s * e; }],
  forehead: ['额头', { browInnerUp: .8, browOuterUpLeft: .5, browOuterUpRight: .5, eyeWideLeft: .3, eyeWideRight: .3 }, 1.1, (g, e) => { g.head[0] -= .13 * e; }],
  eye: ['眼睛', { eyeBlinkLeft: 1, eyeBlinkRight: 1, cheekSquintLeft: .7, cheekSquintRight: .7, noseSneerLeft: .4, noseSneerRight: .4 }, 1.0, (g, e, s) => { g.head[0] -= .08 * e; g.head[1] -= .16 * s * e; }],
  nose: ['鼻子', { noseSneerLeft: 1, noseSneerRight: 1, browDownLeft: .35, browDownRight: .35, eyeSquintLeft: .7, eyeSquintRight: .7, mouthSmileLeft: .3, mouthSmileRight: .3 }, 1.2, (g, e) => { g.head[0] -= .10 * e; }],
  mouth: ['嘴', { mouthPucker: .8, browInnerUp: .4 }, 1.1, (g, e) => { g.head[0] -= .06 * e; }],
  chin: ['下巴', { mouthPressLeft: .5, mouthPressRight: .5, mouthSmileLeft: .3, mouthSmileRight: .3 }, 1.2, (g, e) => { g.head[0] -= .20 * e; }],
  cheek: ['脸颊', { mouthSmileLeft: .5, mouthSmileRight: .5, cheekPuff: .55, eyeSquintLeft: .3, eyeSquintRight: .3 }, 1.4, (g, e, s) => { g.head[1] -= .20 * s * e; g.head[2] -= .06 * s * e; }],
  ear: ['耳朵', { browInnerUp: .5, eyeSquintLeft: .5, eyeSquintRight: .5, mouthSmileLeft: .35, mouthSmileRight: .35 }, 1.2, (g, e, s) => { g.head[2] -= .26 * s * e; g.arm[s > 0 ? 0 : 1].shrug += .5 * e; }],
  neck: ['脖子', { eyeSquintLeft: .8, eyeSquintRight: .8, mouthSmileLeft: .7, mouthSmileRight: .7, jawOpen: .14 }, 1.4, (g, e, s) => { g.arm[0].shrug += e; g.arm[1].shrug += e; g.head[0] += .14 * e; g.head[2] += .12 * s * e; }],
  shoulder: ['肩膀', { browOuterUpLeft: .5, browOuterUpRight: .5, mouthSmileLeft: .3, mouthSmileRight: .3 }, 1.6, (g, e, s) => { g.head[1] += .75 * s * e; g.spine[1] += .14 * s * e; g.arm[s > 0 ? 0 : 1].shrug -= .3 * e; }],
  upperarm: ['上臂', { browInnerUp: .3 }, 1.1, (g, e, s) => { g.arm[s > 0 ? 0 : 1].p.x += .07 * s * e; g.arm[s > 0 ? 0 : 1].p.y += .02 * e; g.head[1] += .30 * s * e; g.spine[2] += .03 * s * e; }],
  elbow: ['手肘', { browOuterUpLeft: .3, browOuterUpRight: .3 }, 1.0, (g, e, s) => { const a = g.arm[s > 0 ? 0 : 1]; a.p.y += .12 * e; a.p.z += .13 * e; }],
  forearm: ['前臂', { mouthSmileLeft: .2, mouthSmileRight: .2 }, 1.3, (g, e, s) => { const a = g.arm[s > 0 ? 0 : 1]; a.p.lerp(V(.21 * s, 1.10, .24), e * .8); a.fd.lerp(V(-.5 * s, .3, .8), e); a.pn.lerp(V(-.1 * s, -1, .2), e); g.head[0] += .12 * e; g.head[1] += .18 * s * e; }],
  wrist: ['手腕', {}, 1.2, (g, e, s, u) => { const a = g.arm[s > 0 ? 0 : 1]; a.roll += .8 * sin(u * TAU * 1.5) * e; }],
  hand: ['手背', { mouthSmileLeft: .4, mouthSmileRight: .4 }, 1.3, (g, e, s) => { g.arm[s > 0 ? 0 : 1].c = HANDS.open.c.map((v, i) => lerp(g.arm[s > 0 ? 0 : 1].c[i], v, e)); g.arm[s > 0 ? 0 : 1].spread += .8 * e; }],
  palm: ['手心', { mouthSmileLeft: .8, mouthSmileRight: .8, jawOpen: .12, cheekSquintLeft: .4, cheekSquintRight: .4 }, 1.2, (g, e, s) => { const a = g.arm[s > 0 ? 0 : 1]; a.p.lerp(V(.21 * s, 1.36, .26), e); a.fd.lerp(V(.05 * s, 1, .05), e); a.pn.lerp(V(-.05 * s, 0, 1), e); a.c = a.c.map((v, i) => lerp(v, HANDS.flat.c[i], e)); }],
  back: ['后背', { browOuterUpLeft: .5, browOuterUpRight: .5 }, 1.5, (g, e, s) => { g.head[1] += .85 * s * e; g.spine[1] += .22 * s * e; g.spine[0] -= .05 * e; }],
  body: ['上身', { browInnerUp: .3, browDownLeft: .2, browDownRight: .2, mouthPressLeft: .4, mouthPressRight: .4 }, 1.4, (g, e, s, u) => { g.spine[0] -= .07 * e; g.head[1] += .22 * sin(u * TAU * 2) * e; }],      // 往后让一让，摇摇头
  waist: ['腰', { mouthSmileLeft: .8, mouthSmileRight: .8, jawOpen: .22, eyeSquintLeft: .7, eyeSquintRight: .7 }, 1.4, (g, e, s, u) => { g.spine[2] -= (.13 + .03 * sin(u * 30)) * s * e; g.arm[s > 0 ? 0 : 1].p.y += .05 * e; g.head[2] += .10 * s * e; }],
};
export const PART_NAMES = Object.fromEntries(Object.entries(REACT).map(([k, v]) => [k, v[0]]));

export function createPose(B, rig, bodyGroup) {
  const { heads, tails, ix, bones, parents } = B, nb = parents.length, G = heads.map(() => Q()), P = heads.map((h) => h.clone()), I = Q();
  while (G.length < bones.length) { G.push(Q()); P.push(V()); }
  const SIDE = ['L', 'R'], sg = [1, -1], spineB = ['spine05', 'spine04', 'spine03', 'spine02', 'spine01'].map(ix), SW = [.14, .22, .26, .22, .16], neckB = ['neck01', 'neck02', 'neck03', 'head'].map(ix), NW = [.16, .17, .19, .48];
  const M0 = new THREE.Matrix4(), M1 = new THREE.Matrix4(), ax = V(), ay = V(), az = V();
  const frame = (m, d, n) => { ay.copy(d).normalize(); ax.crossVectors(ay, n).normalize(); az.crossVectors(ax, ay); return m.makeBasis(ax, ay, az); };
  const aim = (out, d0, n0, d1, n1) => { frame(M0, d0, n0); frame(M1, d1, n1); return out.setFromRotationMatrix(M1.multiply(M0.transpose())); };

  // ------------------------------------------------------------------ 每只手臂的静止量
  const arms = SIDE.map((S, k) => {
    const b = (n) => ix(`${n}.${S}`), o = { S, s: sg[k], cl: b('clavicle'), sh: b('shoulder01'), u1: b('upperarm01'), u2: b('upperarm02'), l1: b('lowerarm01'), l2: b('lowerarm02'), wr: b('wrist') };
    const sp = heads[o.u1], el = heads[o.l1], w = heads[o.wr], k3 = heads[b('finger3-1')]; o.len1 = sp.distanceTo(el); o.len2 = el.distanceTo(w); o.uDir = V().subVectors(el, sp).normalize(); o.fDir = V().subVectors(w, el).normalize(); o.hinge = V().crossVectors(o.uDir, o.fDir).normalize(); o.fd = V().subVectors(k3, w).normalize();
    o.pn = V().crossVectors(V().subVectors(heads[b('finger5-1')], w), V().subVectors(heads[b('finger2-1')], w)).normalize();
    // 手指自然弯向手心：据此确定手心朝向
    const j1 = heads[b('finger3-1')], j2 = heads[b('finger3-2')], j3 = heads[b('finger3-3')], tp = tails[b('finger3-3')], d1 = V().subVectors(j2, j1).normalize(), d2 = V().subVectors(tp, j3).normalize(); if (d2.addScaledVector(d1, -d2.dot(d1)).dot(o.pn) < 0) o.pn.negate(); o.pn.addScaledVector(o.fd, -o.pn.dot(o.fd)).normalize();
    o.fingers = [1, 2, 3, 4, 5].map((f) => { const j = [1, 2, 3].map((q) => b(`finger${f}-${q}`)), dir = V().subVectors(heads[j[1]], heads[j[0]]).normalize(), tw = f === 1 ? V().subVectors(heads[b('finger3-1')], heads[j[0]]).normalize().multiplyScalar(.75).addScaledVector(o.pn, .55) : o.pn; return { j, dir, axis: V().crossVectors(dir, tw).normalize(), par: f === 1 ? o.wr : b(`metacarpal${f - 1}`) }; });
    o.mc = [1, 2, 3, 4].map((q) => b(`metacarpal${q}`)); return o;
  });

  // ------------------------------------------------------------------ 姿势目标
  const arm0 = (k) => { const s = sg[k]; return { p: V(.240 * s, .912, .030), pole: V(.12 * s, -.1, -1), fd: V(.10 * s, -1, .10), pn: V(-.93 * s, -.05, -.25), c: [...HANDS.relax.c], spread: 0, thumb: .1, shrug: 0, roll: 0 }; };
  const neutral = () => ({ spine: [0, 0, 0], head: [0, 0, 0], arm: [arm0(0), arm0(1)] });
  const setHand = (a, id, w = 1) => { const h = HANDS[id]; a.c = a.c.map((v, i) => lerp(v, h.c[i], w)); a.spread = lerp(a.spread, h.s, w); a.thumb = lerp(a.thumb, h.t, w); };
  const setArm = (g, k, w, p, fd, pn, hand, pole) => { const a = g.arm[k], s = sg[k]; a.p.lerp(V(p[0] * s, p[1], p[2]), w); if (fd) a.fd.lerp(V(fd[0] * s, fd[1], fd[2]), w); if (pn) a.pn.lerp(V(pn[0] * s, pn[1], pn[2]), w); if (pole) a.pole.lerp(V(pole[0] * s, pole[1], pole[2]), w); if (hand) setHand(a, hand, w); return a; };

  // 动作：t 是秒；只写目标，弹簧负责连贯
  const MOVES = {
    free: ['自由摆姿', () => {}],
    idle: ['自然', (g, t) => { const s = floor(t / 7.3), u = t - s * 7.3; g.head[1] += .16 * (hash(s) - .5) * 2 * key(u, [1, 0, 2, 1, 5, 1, 6.2, 0]); g.head[2] += .035 * drift(t * .5, 2); g.arm.forEach((a, k) => { a.p.x += .006 * drift(t * .6, k + 3); a.p.z += .010 * drift(t * .5, k + 8); a.c = a.c.map((v, i) => v + .05 * drift(t * .7 + i * .5, k * 3 + i)); }); }],
    wave: ['挥手', (g, t) => { const w = sin(t * 7.2); const a = setArm(g, 1, 1, [.265 + .035 * w, 1.40, .15], [.05 + .34 * w, 1, .06], [0, 0, 1], 'open', [.75, -1, -.25]); a.c = a.c.map((v, i) => v + .06 * sin(t * 7.2 - .9 - i * .1)); g.head[2] += .07; g.head[1] -= .06; g.spine[2] += .025 * sin(t * 1.8); }, 'smile'],
    hips: ['叉腰', (g, t) => { for (const k of [0, 1]) setArm(g, k, 1, [.196, 1.052, .020], [-.55, -.50, .62], [-.72, .10, -.62], 'relax', [1, .05, -.62]); g.spine[1] += .07 * sin(t * .7); g.head[1] += .12 * sin(t * .7 + .6); g.head[2] -= .04; }, 'smile'],
    stretch: ['伸懒腰', (g, t) => { const u = t % 7, e = key(u, [.2, 0, 2.0, 1, 4.2, 1, 5.8, 0]), m = key(u, [0, 0, 1, 1, 2.2, 0]); for (const k of [0, 1]) { const a = setArm(g, k, e, [.075, 1.772, .02], [-.15, 1, .0], [-.55, .1, .8], 'open', [1, .2, .35]); a.p.z += .16 * m * (1 - e * .5); a.shrug += .8 * e; } g.spine[0] -= .17 * e; g.head[0] -= .20 * e; g.spine[2] += .07 * e * sin(u * 1.7); }, (u) => (u % 7 > 1.4 && u % 7 < 4.6 ? { eyeBlinkLeft: .92, eyeBlinkRight: .92, jawOpen: .42, mouthFunnel: .15, browInnerUp: .4 } : null)],
    heart: ['比心', (g, t) => { const b = .5 + .5 * sin(t * 3); for (const k of [0, 1]) setArm(g, k, 1, [.066, 1.262 + .010 * b, .240], [-.16, 1, .20], [-1, -.05, .06], 'cup', [1, -.75, -.1]); g.head[2] += .10 * sin(t * 1.5); g.spine[0] -= .03; }, 'smile'],
    yeah: ['比耶', (g, t) => { setArm(g, 1, 1, [.158, 1.475, .165], [-.06, 1, .10], [0, -.05, 1], 'yeah', [.9, -1, -.1]); g.head[2] += .13 + .03 * sin(t * 2); g.head[1] -= .10; g.spine[2] += .05; }, 'wink'],
    think: ['托腮', (g, t) => { setArm(g, 1, 1, [.078, 1.405, .205], [-.22, 1, -.42], [-.45, .15, -.88], 'point', [.55, -1, .15]); setArm(g, 0, 1, [-.045, 1.135, .195], [-1, .12, .10], [-.05, 1, -.25], 'relax', [.8, -.7, .1]); g.head[0] += .05 + .03 * sin(t * .8); g.head[2] -= .10; g.head[1] += .14 * sin(t * .55); }, 'calm'],
    clap: ['鼓掌', (g, t) => { const o = .5 + .5 * cos(t * 13); for (const k of [0, 1]) setArm(g, k, 1, [.036 + .055 * o, 1.262, .235], [-.10, .72, .70], [-1, .05, .04], 'flat', [.9, -.8, -.1]); g.head[0] += .03 * sin(t * 6.5); }, 'laugh'],
    bow: ['鞠躬', (g, t) => { const u = t % 5.5, e = key(u, [.3, 0, 1.4, 1, 2.6, 1, 3.8, 0]); g.spine[0] += .72 * e; g.head[0] += .22 * e; for (const k of [0, 1]) setArm(g, k, max(.6, e), [.080, .985, .190], [-.45, -.9, .10], [-.10, -.10, -1], 'flat', [.6, -.2, -.6]); }, 'smile'],
    fixhair: ['理头发', (g, t) => { const u = t % 6, e = key(u, [.1, 0, 1.0, 1, 4.2, 1, 5.3, 0]), d = key(u, [1.1, 0, 3.6, 1]); setArm(g, 1, e, [.128 + .03 * d, 1.590 - .30 * d, .070 - .02 * d], [-.32, .55 - .9 * d, -.55 + .3 * d], [-.92, 0, -.25], 'elegant', [1, -.55, .1]); g.head[2] += .16 * e; g.head[1] -= .18 * e; g.head[0] += .06 * e; }, 'smile'],
    nails: ['看手', (g, t) => { const r = .35 * sin(t * 1.1); const a = setArm(g, 1, 1, [.120, 1.300, .285], [-.62, .80, .12], [-.10 + r * .5, .12, 1], 'elegant', [.9, -1, -.1]); a.c = a.c.map((v, i) => v + .12 * sin(t * 1.6 - i * .55)); setArm(g, 0, 1, [.03, 1.115, .215], [-1, .25, .15], [0, .6, -.8], 'relax', [.9, -.7, 0]); g.head[0] += .17; g.head[1] -= .10; g.head[2] -= .06; }, 'calm'],
    sway: ['随拍摇摆', (g, t) => { const b = t * TAU * .85; g.spine[2] += .085 * sin(b); g.spine[1] += .15 * sin(b + .5); g.head[2] -= .10 * sin(b + .2); g.head[0] += .05 * sin(b * 2); [0, 1].forEach((k) => { const w = sin(b + k * PI); setArm(g, k, 1, [.195 + .03 * w, 1.165 + .075 * w, .195 + .02 * cos(b)], [-.35, .55, .75], [-.75, -.55, .15], 'relax', [1, -.6, -.35]); g.arm[k].shrug += .2 * max(0, w); }); }, 'smile'],
  };

  // ------------------------------------------------------------------ 弹簧
  const dims = 3 + 3 + 2 * 21, x = new Float64Array(dims), v = new Float64Array(dims), goalV = new Float64Array(dims);
  const flat = (g, o) => { let i = 0; for (const a of g.spine) o[i++] = a; for (const a of g.head) o[i++] = a; for (const a of g.arm) { for (const q of [a.p, a.pole, a.fd.normalize(), a.pn.normalize()]) { o[i++] = q.x; o[i++] = q.y; o[i++] = q.z; } for (const c of a.c) o[i++] = c; o[i++] = a.spread; o[i++] = a.thumb; o[i++] = a.shrug; o[i++] = a.roll; } };
  const now = neutral(), unflat = () => { let i = 0; for (let k = 0; k < 3; k++) now.spine[k] = x[i++]; for (let k = 0; k < 3; k++) now.head[k] = x[i++]; for (const a of now.arm) { for (const q of [a.p, a.pole, a.fd, a.pn]) { q.set(x[i], x[i + 1], x[i + 2]); i += 3; } for (let k = 0; k < 5; k++) a.c[k] = x[i++]; a.spread = x[i++]; a.thumb = x[i++]; a.shrug = x[i++]; a.roll = x[i++]; } };
  const stiff = new Float64Array(dims).fill(9); { let i = 0; for (; i < 3; i++) stiff[i] = 7; for (; i < 6; i++) stiff[i] = 9; for (let k = 0; k < 2; k++) { for (let q = 0; q < 12; q++) stiff[i++] = 10; for (let q = 0; q < 5; q++) stiff[i++] = 17 - q; for (let q = 0; q < 4; q++) stiff[i++] = 12; } }

  // ------------------------------------------------------------------ 状态
  let mode = 'idle', T = 0, life = 0, react = null, drag = null, blink = 1.5, face = 'calm', wantLook = true; const fingerTap = [], hold = { spine: [0, 0, 0], head: [0, 0, 0], arm: [null, null], hand: [null, null] }, gaze = V(0, 1.5, 3), eyeRot = [0, 0], face_ = {}, look = V(0, 1.56, 3), quick = { v: 1 };
  const q0 = Q(), q1 = Q(), q2 = Q(), q3 = Q(), qa = Q(), t0 = V(), t1 = V(), t2 = V(), t3 = V(), e0 = new THREE.Euler();
  const put = (b, par, dq) => { G[b].copy(G[par]).multiply(dq); P[b].subVectors(heads[b], heads[par]).applyQuaternion(G[par]).add(P[par]); };
  const at = (b, p, out) => out.subVectors(p, heads[b]).applyQuaternion(G[b]).add(P[b]);

  function solve() {
    const b = rig.body, root = 0; G[root].setFromEuler(e0.set(0, 0, 0)); P[root].copy(heads[root]).add(t0.set(b.x, b.y, b.z));
    const [sx, sy, sz] = now.spine, sway = -b.x * 1.1; let par = root;
    spineB.forEach((bi, i) => { q0.setFromEuler(e0.set(sx * SW[i], sy * SW[i], (sz + sway) * SW[i], 'YXZ')); put(bi, par, q0); par = bi; });
    const chest = par, br = sin(life * 1.45); let hp = chest;
    neckB.forEach((bi, i) => { q0.setFromEuler(e0.set(now.head[0] * NW[i], now.head[1] * NW[i], (now.head[2] - sway * .7) * NW[i], 'YXZ')); put(bi, hp, q0); hp = bi; });
    arms.forEach((A, k) => {
      const a = now.arm[k], s = A.s;
      // 锁骨：手举高时肩膀跟着上提、外旋
      t1.copy(a.p).sub(heads[A.u1]); const el = clamp((t1.y + .05) / .35, 0, 1), fwd = clamp(t1.z / .30, -.4, 1); q0.setFromEuler(e0.set(0, -s * (.10 * fwd + .12 * clamp(-t1.x * s / .2, 0, 1)), s * (.30 * el + .16 * a.shrug + .012 * br)));
      put(A.cl, chest, q0); q1.setFromEuler(e0.set(0, 0, s * (.16 * el + .06 * a.shrug))); put(A.sh, A.cl, q1); P[A.u1].subVectors(heads[A.u1], heads[A.sh]).applyQuaternion(G[A.sh]).add(P[A.sh]);
      const S = P[A.u1]; at(chest, a.p, t0); const d = t1.subVectors(t0, S); let len = clamp(d.length(), .10, (A.len1 + A.len2) * .9985); d.normalize();
      const pole = t2.copy(a.pole).applyQuaternion(G[chest]); pole.addScaledVector(d, -pole.dot(d)).normalize(); const c = clamp((A.len1 ** 2 + len * len - A.len2 ** 2) / (2 * A.len1 * len), -1, 1);
      const E = t3.copy(S).addScaledVector(d, A.len1 * c).addScaledVector(pole, A.len1 * Math.sqrt(1 - c * c)).clone(), W = S.clone().addScaledVector(d, len), ud = V().subVectors(E, S).normalize(), fd = V().subVectors(W, E).normalize(), hinge = V().crossVectors(ud, fd); if (hinge.lengthSq() < 1e-6) hinge.crossVectors(pole, d).negate(); hinge.normalize();
      // 上臂：先算不带自转的摆动，自转在两段之间摊开
      aim(q0, A.uDir, A.hinge, ud, hinge); q1.setFromUnitVectors(t0.copy(A.uDir).applyQuaternion(G[A.sh]), ud).multiply(G[A.sh]); G[A.u1].copy(q1).slerp(q0, .45); G[A.u2].copy(q0); P[A.u2].subVectors(heads[A.u2], heads[A.u1]).applyQuaternion(G[A.u1]).add(S);
      aim(q1, A.fDir, A.hinge, fd, hinge); P[A.l1].copy(E); P[A.wr].copy(W);
      // 手：指向和掌心给定；前臂靠腕的一半跟着旋
      const F = t0.copy(a.fd).applyQuaternion(G[chest]).normalize(), N = t1.copy(a.pn).applyQuaternion(G[chest]); if (a.roll) N.applyAxisAngle(F, a.roll * s);
      const bend = F.angleTo(fd); if (bend > 1.15) F.lerp(fd, 1 - 1.15 / bend).normalize(); aim(q2, A.fd, A.pn, F, N);
      q3.copy(q1).invert().premultiply(q2); const ax_ = t2.copy(fd), tw = 2 * Math.atan2(q3.x * ax_.x + q3.y * ax_.y + q3.z * ax_.z, q3.w), wrap = clamp(tw > PI ? tw - TAU : tw < -PI ? tw + TAU : tw, -2.3, 2.3);
      G[A.l1].setFromAxisAngle(fd, wrap * .25).multiply(q1); G[A.l2].setFromAxisAngle(fd, wrap * .70).multiply(q1); P[A.l2].subVectors(heads[A.l2], heads[A.l1]).applyQuaternion(q1).add(E); G[A.wr].copy(q2);
      A.E = E; A.W = W; for (const m of A.mc) put(m, A.wr, I);
      const tap = fingerTap[k];
      A.fingers.forEach((f, i) => {
        let cu = a.c[i]; if (tap) { const w = [1, .34, .12, .04, 0][abs(i - tap.i)], u = tap.t / .9; cu += w * .85 * key(u, [0, 0, .16, 1, .30, .8, .52, -.30, .74, .06, 1, 0]); } cu = clamp(cu, -.5, 1.15);
        const up = min(cu, 0), dn = max(cu, 0), ang = i ? [up * .85 + dn * 1.30, up * .55 + dn * 1.55, up * .35 + dn * .95] : [dn * .40 + up * .5, dn * .70 + up * .55, dn * .95 + up * .55]; let p = f.par;
        for (let j = 0; j < 3; j++) { q0.setFromAxisAngle(f.axis, ang[j]); if (!j) { q1.setFromAxisAngle(A.pn, i ? s * (i - 2) * -.115 * a.spread * (1 - dn * .8) : 0); if (!i) q1.setFromAxisAngle(A.fd, s * -.62 * a.thumb).multiply(q3.setFromAxisAngle(A.pn, s * .30 * a.thumb)); q0.premultiply(q1); } put(f.j[j], p, q0); p = f.j[j]; }
      });
    });
    for (let i = 0; i < nb; i++) M0.makeTranslation(-heads[i].x, -heads[i].y, -heads[i].z), bones[i].matrixWorld.compose(P[i], G[i], t0.set(1, 1, 1)).multiply(M0);
    // 腿：裤装用；和 rig.js 里的大腿、小腿是同一组旋转
    SIDE.forEach((S, k) => { const l = rig.legs[1 - k]; for (const [n, q] of [['upperleg01.', l.qT], ['shank.', l.qS]]) { M0.makeTranslation(-l.knee.x, -l.knee.y, -l.knee.z); bones[ix(n + S)].matrixWorld.compose(l.knee1, q, t0.set(1, 1, 1)).multiply(M0); } });
    B.headGroup.matrix.copy(bones[ix('head')].matrixWorld); B.headGroup.matrixWorldNeedsUpdate = true;
  }

  // ------------------------------------------------------------------ 表情与视线
  function expression(dt, pointer) {
    const goal = { ...FACES[face].u }, m = MOVES[mode], mf = typeof m[2] === 'function' ? m[2](T) : m[2] && face === 'calm' ? FACES[m[2]].u : null; if (mf) Object.assign(goal, mf);
    if (react) { const e = key(react.t / react.d, [0, 0, .12, 1, .7, 1, 1, 0]); for (const u of Object.keys(goal)) goal[u] *= 1 - e; for (const [u, w] of Object.entries(REACT[react.id][1])) goal[u] = (goal[u] ?? 0) + w * e; }
    blink -= dt; let bl = 0; if (blink < 0) { bl = key(-blink, [0, 0, .07, 1, .10, 1, .22, 0]); if (blink < -.24) blink = 1.8 + 3.6 * Math.random() * (Math.random() < .15 ? .1 : 1); }
    // 视线：看着鼠标（或镜头），头跟一部分，眼睛补上剩下的
    if (wantLook && pointer) gaze.copy(pointer); else gaze.set(0, 1.56, 3); if (react && ['hand', 'palm', 'forearm', 'wrist'].includes(react.id)) gaze.copy(arms[react.s > 0 ? 0 : 1].W); if (mode === 'nails') gaze.copy(arms[1].W).add(t0.set(0, .08, 0));
    look.lerp(gaze, 1 - Math.exp(-dt * 9)); q0.copy(G[ix('head')]).invert(); t0.copy(look).sub(at(ix('head'), t1.set(0, B.eyes[0].y, B.eyes[0].z), t2)).applyQuaternion(q0);
    const yaw = clamp(Math.atan2(t0.x, max(t0.z, .15)), -.55, .55), pitch = clamp(-Math.atan2(t0.y, hypot(t0.x, max(t0.z, .15))), -.30, .36); eyeRot[0] += (yaw - eyeRot[0]) * (1 - Math.exp(-dt * 24)); eyeRot[1] += (pitch - eyeRot[1]) * (1 - Math.exp(-dt * 24));
    const jit = .006 * sin(floor(life * 1.7) * 12.9); B.balls.forEach((e) => { e.rotation.set(eyeRot[1] + jit * .5, eyeRot[0] + jit, 0, 'YXZ'); });
    const dn = clamp(eyeRot[1] / .36, 0, 1), up = clamp(-eyeRot[1] / .30, 0, 1); for (const s of ['Left', 'Right']) { goal['eyeLookDown' + s] = dn * .55; goal['eyeLookUp' + s] = up * .6; goal['eyeBlink' + s] = max(goal['eyeBlink' + s] ?? 0, bl); }
    for (const u of Object.keys(B.units)) { const w = goal[u] ?? 0, r = u.startsWith('eyeBlink') ? 34 : u.startsWith('eyeLook') ? 24 : 9; face_[u] = (face_[u] ?? 0) + (w - (face_[u] ?? 0)) * (1 - Math.exp(-dt * r)); B.units[u] = face_[u]; }
    B.eyeU.uLidY.value = .40 - .42 * max(face_.eyeBlinkLeft, face_.eyeBlinkRight) * .5 - .12 * dn + .06 * up; B.applyUnits();
  }

  function step(dt, pointer) {
    T += dt; life += dt; const g = neutral(); MOVES[mode][1](g, T); g.spine[0] += .010 * sin(life * 1.45); g.head[0] -= .006 * sin(life * 1.45);
    for (let k = 0; k < 3; k++) { g.spine[k] += hold.spine[k]; g.head[k] += hold.head[k]; }
    hold.arm.forEach((h, k) => { if (h) { const a = g.arm[k]; a.p.copy(h.p); if (h.pole) a.pole.copy(h.pole); if (h.fd) a.fd.copy(h.fd); if (h.pn) a.pn.copy(h.pn); if (h.roll) a.roll += h.roll; } }); hold.hand.forEach((h, k) => { if (h) { const a = g.arm[k]; if (h.id) setHand(a, h.id); if (h.c) a.c = a.c.map((v, i) => v + h.c[i]); } });
    if (wantLook && pointer && !drag) { const h = P[ix('head')]; g.head[1] += clamp(Math.atan2(pointer.x - h.x, max(pointer.z - h.z, .4)), -.5, .5) * .38; g.head[0] -= clamp(Math.atan2(pointer.y - h.y - .05, max(pointer.z - h.z, .6)), -.3, .3) * .30; }
    if (react) { react.t += dt; const u = react.t / react.d; if (u >= 1) react = null; else REACT[react.id][3](g, key(u, [0, 0, .16, 1, .62, 1, 1, 0]), react.s, u); }
    fingerTap.forEach((f, k) => { if (f) { f.t += dt; if (f.t > .9) fingerTap[k] = null; } });
    flat(g, goalV); const n = max(1, Math.ceil(dt * 120)), h = dt / n, sp = quick.v; for (let q = 0; q < n; q++) for (let i = 0; i < dims; i++) { const w = stiff[i] * sp; v[i] += (w * w * (goalV[i] - x[i]) - 1.7 * w * v[i]) * h; x[i] += v[i] * h; }
    unflat(); solve(); expression(dt, pointer);
  }

  // ------------------------------------------------------------------ 拖动
  const inv = Q(), tm = V();
  const toChest = (w, out) => { const c = ix('spine01'); return out.copy(w).sub(P[c]).applyQuaternion(inv.copy(G[c]).invert()).add(heads[c]); };
  function freeze() {                                                              // 从动作切到自由摆姿时，保持当前的手的位置
    if (mode === 'free') return; const g = neutral(); MOVES[mode][1](g, T); mode = 'free'; hold.spine = [...g.spine]; hold.head = [...g.head]; g.arm.forEach((a, k) => { hold.arm[k] = { p: a.p.clone(), pole: a.pole.clone(), fd: a.fd.clone(), pn: a.pn.clone() }; const r = HANDS.relax.c; hold.hand[k] ??= { c: a.c.map((v, i) => v - r[i]) }; });
  }
  function grabPart(part, s, world, finger) {
    drag = { part, s, k: s > 0 ? 0 : 1, start: world.clone(), finger, moved: false }; drag.spine = [...hold.spine]; drag.head = [...hold.head]; return drag;
  }
  function dragTo(world, dx, dy) {
    if (!drag) return; if (!drag.moved) { if (hypot(dx, dy) < 5) return; drag.moved = true; freeze(); drag.spine = [...hold.spine]; drag.head = [...hold.head]; const a = hold.arm[drag.k]; drag.p = a.p.clone(); drag.pole = a.pole.clone(); drag.curl = hold.hand[drag.k]?.c?.[drag.finger] ?? 0; }
    const { part, k, s } = drag, a = hold.arm[k];
    if (part === 'finger') { const h = hold.hand[k] ??= { c: [0, 0, 0, 0, 0] }; h.c ??= [0, 0, 0, 0, 0]; h.c[drag.finger] = clamp(drag.curl + dy / 90, -.5, 1); return; }
    if (['hand', 'palm', 'wrist', 'forearm'].includes(part)) {
      toChest(world, tm).sub(toChest(drag.start, t3)).add(drag.p); const S = heads[arms[k].u1]; t0.subVectors(tm, S); const L = (arms[k].len1 + arms[k].len2) * .99; if (t0.length() > L) t0.setLength(L); if (abs(t0.x + S.x) < .16 && t0.z < .13 && t0.y + S.y < 1.47) t0.z = .13;         // 手不穿进身体
      a.p.copy(S).add(t0); const h = clamp((a.p.y - .95) / .35, 0, 1); a.fd.set(.10 * s - .10 * h * s, lerp(-1, 1, h), .10 + .55 * h * (1 - h) * 4 * .5); a.pn.set(lerp(-.93, -.10, h) * s, -.05, lerp(-.25, 1, h)); a.pole.set(lerp(.35, .75, h) * s, lerp(-.1, -1, h), lerp(-1, -.2, h)); return;
    }
    if (part === 'elbow' || part === 'upperarm') { a.pole.copy(drag.pole).normalize().add(t0.subVectors(world, drag.start).multiplyScalar(6)); a.p.copy(drag.p).addScaledVector(t0.subVectors(world, drag.start), .45); return; }
    if (['body', 'back', 'waist', 'shoulder'].includes(part)) { hold.spine = [clamp(drag.spine[0] + dy / 420, -.35, .75), clamp(drag.spine[1] + dx / 300, -.75, .75), clamp(drag.spine[2] - (part === 'waist' || part === 'shoulder' ? dx / 420 : 0), -.35, .35)]; return; }
    hold.head = [clamp(drag.head[0] + dy / 260, -.55, .55), clamp(drag.head[1] + dx / 200, -.95, .95), clamp(drag.head[2] - (part === 'ear' || part === 'cheek' ? dx / 420 : 0), -.42, .42)];
  }
  function drop() { const d = drag; drag = null; if (d && !d.moved) { if (d.part === 'finger') { fingerTap[d.k] = { i: d.finger, t: 0 }; } else touch(d.part, d.s); } return d; }
  function touch(id, s) { if (REACT[id]) react = { id, s, t: 0, d: REACT[id][2] }; }
  function choose(id) { mode = id; T = 0; hold.spine = [0, 0, 0]; hold.head = [0, 0, 0]; hold.arm = [null, null]; hold.hand = hold.hand.map((h) => (h?.id ? { id: h.id } : null)); if (id === 'free') { mode = 'idle'; freeze(); } }
  flat(neutral(), x); unflat(); solve();
  return { MOVES, step, choose, grabPart, dragTo, drop, touch, arms, G, P, at, quick, snap() { const g = neutral(); MOVES[mode][1](g, T); flat(g, x); v.fill(0); }, seek(t) { T = t; }, get mode() { return mode; }, get drag() { return drag; }, face: (id) => { face = id; }, get faceId() { return face; }, hand: (id, k) => { for (const q of k == null ? [0, 1] : [k]) hold.hand[q] = id ? { id } : null; }, look: (on) => { wantLook = on; }, get react() { return react; }, set react(r) { react = r; } };
}

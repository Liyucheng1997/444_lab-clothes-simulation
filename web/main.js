// 实时布料模拟：薄丝袜（XPBD 弹性薄膜 + 距离场碰撞 + 摩擦锚定，可拉破）与百褶裙（XPBD 布料 + 褶皱记忆 + 阵风）
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const $ = (id) => document.getElementById(id);
const meta = await (await fetch('data/meta.json')).json();
const bin = async (n) => (await fetch('data/' + n)).arrayBuffer();
const [bodyPos, bodyNrm, bodyIdx, stPos, stIdx, sdfRaw] = await Promise.all([
  bin('body_pos.bin'), bin('body_nrm.bin'), bin('body_idx.bin'),
  bin('stocking_pos.bin'), bin('stocking_idx.bin'), bin('sdf.bin')]);

// ------------------------------------------------------------------ 距离场
const SD = meta.sdf, [NX, NY, NZ] = SD.dims, [OX, OY, OZ] = SD.origin, CELL = SD.cell;
const sdfData = new Float32Array(NX * NY * NZ);
{ const s = new Int16Array(sdfRaw), k = SD.range / 32767; for (let i = 0; i < s.length; i++) sdfData[i] = s[i] * k; }
function sdf(x, y, z) {
  let fx = (x - OX) / CELL, fy = (y - OY) / CELL, fz = (z - OZ) / CELL;
  fx = fx < 0 ? 0 : fx > NX - 1.001 ? NX - 1.001 : fx;
  fy = fy < 0 ? 0 : fy > NY - 1.001 ? NY - 1.001 : fy;
  fz = fz < 0 ? 0 : fz > NZ - 1.001 ? NZ - 1.001 : fz;
  const ix = fx | 0, iy = fy | 0, iz = fz | 0, tx = fx - ix, ty = fy - iy, tz = fz - iz;
  const i0 = ix + NX * (iy + NY * iz), i1 = i0 + NX * NY, d = sdfData;
  const a = d[i0] + (d[i0 + 1] - d[i0]) * tx, b = d[i0 + NX] + (d[i0 + NX + 1] - d[i0 + NX]) * tx;
  const c = d[i1] + (d[i1 + 1] - d[i1]) * tx, e = d[i1 + NX] + (d[i1 + NX + 1] - d[i1 + NX]) * tx;
  const ab = a + (b - a) * ty, ce = c + (e - c) * ty;
  return ab + (ce - ab) * tz;
}
const G = [0, 0, 0];
function sdfGrad(x, y, z) {
  const e = CELL * 0.5;
  let gx = sdf(x + e, y, z) - sdf(x - e, y, z), gy = sdf(x, y + e, z) - sdf(x, y - e, z), gz = sdf(x, y, z + e) - sdf(x, y, z - e);
  const l = Math.hypot(gx, gy, gz) || 1; G[0] = gx / l; G[1] = gy / l; G[2] = gz / l;
}

// ------------------------------------------------------------------ 场景：影棚背景、环境反射、布光
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
{ // 背景：屏幕空间的径向渐变，亮斑落在腿后方偏下
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d');
  const gr = g.createRadialGradient(215, 370, 10, 256, 300, 430);
  gr.addColorStop(0, '#8d99a6'); gr.addColorStop(0.3, '#64717e'); gr.addColorStop(0.62, '#3b4652'); gr.addColorStop(1, '#1a2028');
  g.fillStyle = gr; g.fillRect(0, 0, 512, 512);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; scene.background = t;
}
{ // 环境反射：搭一个有几块柔光箱的小影棚，烘成环境贴图
  const env = new THREE.Scene();
  env.add(new THREE.Mesh(new THREE.BoxGeometry(12, 12, 12), new THREE.MeshBasicMaterial({ color: 0x1b222a, side: THREE.BackSide })));
  const box = (w, h, x, y, z, k, tint = 0xffffff) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0.6, 0); env.add(m);
  };
  box(3.2, 4.2, -3.6, 2.2, 3.4, 7);            // 主柔光箱：左前
  box(1.2, 4.5, 4.4, 1.6, -2.6, 9, 0xcfe2ff);  // 轮廓灯条：右后
  box(1.2, 4.5, -4.4, 1.6, -3.0, 5, 0xcfe2ff); // 轮廓灯条：左后
  box(5, 5, 0, 5.6, 0, 1.6);                   // 顶光
  box(4, 2.5, 3.5, 0.6, 3.5, 1.2, 0xffe9d8);   // 右前补光
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(env, 0.03).texture; pm.dispose();
}
const camera = new THREE.PerspectiveCamera(26, innerWidth / innerHeight, 0.05, 30);
camera.position.set(0.12, 0.66, 2.05);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.55, 0); controls.enableDamping = true; controls.minDistance = 0.3; controls.maxDistance = 4;
controls.maxPolarAngle = Math.PI * 0.52; controls.update();

const KEY_DIR = new THREE.Vector3(-0.55, 0.62, 0.9).normalize(), RIM_DIR = new THREE.Vector3(0.9, 0.3, -0.55).normalize();
scene.add(new THREE.HemisphereLight(0xdfe6ff, 0x2a2420, 0.22));
const key = new THREE.DirectionalLight(0xfff1e4, 2.1); key.position.copy(KEY_DIR).multiplyScalar(3.2).add(new THREE.Vector3(0, 0.5, 0));
key.target.position.set(0, 0.5, 0); scene.add(key.target);
key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.004; key.shadow.radius = 5;
Object.assign(key.shadow.camera, { left: -0.9, right: 0.9, top: 0.9, bottom: -0.9, near: 0.5, far: 6 });
scene.add(key);
for (const [x, k] of [[1.7, 1.5], [-1.7, 0.8]]) { const l = new THREE.DirectionalLight(0xd6e4ff, k); l.position.set(x, 1.0, -1.5); scene.add(l); }
const fill = new THREE.DirectionalLight(0xffe6d6, 0.35); fill.position.set(1.6, 0.5, 1.6); scene.add(fill);

const floor = new THREE.Mesh(new THREE.CircleGeometry(3, 48), new THREE.ShadowMaterial({ opacity: 0.32 }));   // 地面只留影子
floor.rotation.x = -Math.PI / 2; floor.position.y = -0.002; floor.receiveShadow = true; scene.add(floor);

const NOISE3 = `
float h31(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float vnoise(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }
`;

const bodyGroup = new THREE.Group(); scene.add(bodyGroup);
{
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bodyPos), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(bodyNrm), 3));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(bodyIdx), 1));
  const m = new THREE.MeshPhysicalMaterial({ color: 0xe6b9a5, roughness: 0.5, sheen: 0.4, sheenColor: 0xff8f78, sheenRoughness: 0.55,
    specularIntensity: 0.55, envMapIntensity: 0.55 });
  m.onBeforeCompile = (sh) => {                       // 程序化肤色：膝盖与大腿内侧泛红、低频色斑、毛孔级的粗糙度起伏
    sh.vertexShader = 'varying vec3 vObj;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    sh.fragmentShader = 'varying vec3 vObj;\nfloat skKnee;\n' + NOISE3 + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        float ax = abs(vObj.x), front = smoothstep(-.01, .05, vObj.z);
        skKnee = exp(-pow((vObj.y - .475) / .05, 2.)) * front;
        float inner = smoothstep(.10, .02, ax) * smoothstep(.45, .8, vObj.y);
        float heel = smoothstep(.06, .0, vObj.y);
        float blotch = vnoise(vObj * 34.) * .6 + vnoise(vObj * 90.) * .4 - .5;
        diffuseColor.rgb *= mix(vec3(1.), vec3(1.07, .86, .84), clamp(.6 * skKnee + .28 * inner + .4 * heel + .35 * blotch, 0., 1.));
        diffuseColor.rgb *= 1. + .05 * blotch;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + (vnoise(vObj * 900.) - .5) * .16 - .06 * skKnee, .3, .8);`);
  };
  const mesh = new THREE.Mesh(g, m); mesh.castShadow = mesh.receiveShadow = true; bodyGroup.add(mesh);
}

// ------------------------------------------------------------------ 通用：法线与拉伸
function computeNormals(idx, x, nrm, restArea, stretch, cnt) {
  nrm.fill(0); if (stretch) stretch.fill(0);
  for (let t = 0, f = 0; t < idx.length; t += 3, f++) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = x[b] - x[a], uy = x[b + 1] - x[a + 1], uz = x[b + 2] - x[a + 2];
    const vx = x[c] - x[a], vy = x[c + 1] - x[a + 1], vz = x[c + 2] - x[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    nrm[a] += nx; nrm[a + 1] += ny; nrm[a + 2] += nz; nrm[b] += nx; nrm[b + 1] += ny; nrm[b + 2] += nz; nrm[c] += nx; nrm[c + 1] += ny; nrm[c + 2] += nz;
    if (stretch) { const s = Math.hypot(nx, ny, nz) * 0.5 / restArea[f]; stretch[idx[t]] += s; stretch[idx[t + 1]] += s; stretch[idx[t + 2]] += s; }
  }
  for (let i = 0, n = nrm.length / 3; i < n; i++) {
    const l = Math.hypot(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]) || 1;
    nrm[i * 3] /= l; nrm[i * 3 + 1] /= l; nrm[i * 3 + 2] /= l;
    if (stretch) stretch[i] /= cnt[i];
  }
}
const smooth = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };

// ------------------------------------------------------------------ 丝袜（在人体局部坐标系中解算）
const ST = (() => {
  const rest = new Float32Array(stPos), idx = new Uint32Array(stIdx), n = rest.length / 3;
  const x = rest.slice(), p = rest.slice(), v = new Float32Array(n * 3), nrm = new Float32Array(n * 3);
  const w = new Float32Array(n).fill(1), fixed = new Uint8Array(n), grabbed = new Uint8Array(n);
  const stretch = new Float32Array(n).fill(1), cnt = new Float32Array(n), restArea = new Float32Array(idx.length / 3);
  for (let i = 0; i < n; i++) if (rest[i * 3 + 1] > 0.888 || rest[i * 3 + 1] < 0.004) fixed[i] = 1;
  const seen = new Set(), ea = [], eb = [];
  for (let t = 0, f = 0; t < idx.length; t += 3, f++) {
    const tri = [idx[t], idx[t + 1], idx[t + 2]];
    for (let k = 0; k < 3; k++) {
      const a = tri[k], b = tri[(k + 1) % 3], key2 = a < b ? a * n + b : b * n + a;
      if (!seen.has(key2)) { seen.add(key2); ea.push(a); eb.push(b); }
      cnt[a]++;
    }
  }
  const E = ea.length, e0 = new Uint32Array(ea), e1 = new Uint32Array(eb), eL = new Float32Array(E);
  for (let e = 0; e < E; e++) eL[e] = 0.97 * Math.hypot(rest[e0[e] * 3] - rest[e1[e] * 3], rest[e0[e] * 3 + 1] - rest[e1[e] * 3 + 1], rest[e0[e] * 3 + 2] - rest[e1[e] * 3 + 2]);
  computeNormals(idx, rest, nrm, null, null, null);
  for (let t = 0, f = 0; t < idx.length; t += 3, f++) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = rest[b] - rest[a], uy = rest[b + 1] - rest[a + 1], uz = rest[b + 2] - rest[a + 2];
    const vx = rest[c] - rest[a], vy = rest[c + 1] - rest[a + 1], vz = rest[c + 2] - rest[a + 2];
    restArea[f] = Math.max(0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx), 1e-9);
  }
  return { rest, idx, n, x, p, v, nrm, w, fixed, grabbed, stretch, cnt, restArea, E, e0, e1, eL, edgeSoft: 1.0 };
})();

const MARGIN = 0.0016, STRAIN_LIMIT = 1.55;
function stepStocking(dt, grab) {
  const { rest, n, x, p, v, w, fixed, grabbed, E, e0, e1, eL } = ST;
  // 锚定权重：抓取点周围自由，越远越被“摩擦”固定在腿上；拉得越远，被带起的范围越大
  if (grab) {
    const gc = grab.centre, pull = Math.hypot(grab.target.x - gc[0], grab.target.y - gc[1], grab.target.z - gc[2]);
    const r0 = Math.min(0.05 + 0.6 * pull, 0.17), r1 = r0 + 0.08;
    for (let i = 0; i < n; i++) {
      const dx = rest[i * 3] - gc[0], dy = (rest[i * 3 + 1] - gc[1]) * 0.75, dz = rest[i * 3 + 2] - gc[2];
      const t = smooth(r0, r1, Math.sqrt(dx * dx + dy * dy + dz * dz));
      w[i] += (t - w[i]) * 0.35;
    }
  } else for (let i = 0; i < n; i++) w[i] += (1 - w[i]) * Math.min(1, dt * 5);

  const SUB = 8, h = dt / SUB, soft = ST.edgeSoft, damp = Math.pow(grab ? 0.02 : 0.09, h);     // 速度阻尼：松手后阻尼小一些，回弹更脆
  for (let s = 0; s < SUB; s++) {
    for (let i = 0; i < n; i++) {
      const j = i * 3;
      if (fixed[i]) { x[j] = p[j] = rest[j]; x[j + 1] = p[j + 1] = rest[j + 1]; x[j + 2] = p[j + 2] = rest[j + 2]; continue; }
      p[j] = x[j]; p[j + 1] = x[j + 1]; p[j + 2] = x[j + 2];
      x[j] += v[j] * h; x[j + 1] += v[j + 1] * h; x[j + 2] += v[j + 2] * h;
    }
    if (grab) for (let k = 0; k < grab.ids.length; k++) {
      const j = grab.ids[k] * 3;
      x[j] = grab.target.x + grab.off[k * 3]; x[j + 1] = grab.target.y + grab.off[k * 3 + 1]; x[j + 2] = grab.target.z + grab.off[k * 3 + 2];
    }
    for (let e = 0; e < E; e++) {                                               // 弹性边
      const a = e0[e], b = e1[e], ja = a * 3, jb = b * 3;
      const wa = (fixed[a] || grabbed[a]) ? 0 : 1, wb = (fixed[b] || grabbed[b]) ? 0 : 1;
      if (wa + wb === 0) continue;
      const dx = x[jb] - x[ja], dy = x[jb + 1] - x[ja + 1], dz = x[jb + 2] - x[ja + 2];
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
      // 尼龙的应变硬化：小变形时很软，拉到极限长度后变硬，拉伸因此向四周扩散而不是集中在指尖
      const lim = eL[e] * STRAIN_LIMIT, c = l > lim ? (l - lim) / (l * (wa + wb)) + (lim - eL[e]) / (l * (wa + wb + soft)) : (l - eL[e]) / (l * (wa + wb + soft));
      x[ja] += dx * c * wa; x[ja + 1] += dy * c * wa; x[ja + 2] += dz * c * wa;
      x[jb] -= dx * c * wb; x[jb + 1] -= dy * c * wb; x[jb + 2] -= dz * c * wb;
    }
    for (let i = 0; i < n; i++) {
      if (fixed[i] || grabbed[i]) continue;
      const j = i * 3, wi = w[i];
      if (wi > 0.01) {                                                           // 锚定弹簧
        const k = wi / (wi + 6.0);
        x[j] += (rest[j] - x[j]) * k; x[j + 1] += (rest[j + 1] - x[j + 1]) * k; x[j + 2] += (rest[j + 2] - x[j + 2]) * k;
      }
      const d = sdf(x[j], x[j + 1], x[j + 2]);                                    // 与腿碰撞
      if (d < MARGIN) {
        sdfGrad(x[j], x[j + 1], x[j + 2]);
        const push = MARGIN - d; x[j] += G[0] * push; x[j + 1] += G[1] * push; x[j + 2] += G[2] * push;
        const mx = x[j] - p[j], my = x[j + 1] - p[j + 1], mz = x[j + 2] - p[j + 2], mn = mx * G[0] + my * G[1] + mz * G[2];
        const fr = 0.25;                                                          // 切向摩擦
        x[j] -= (mx - G[0] * mn) * fr; x[j + 1] -= (my - G[1] * mn) * fr; x[j + 2] -= (mz - G[2] * mn) * fr;
      }
      if (x[j + 1] < 0.001) x[j + 1] = 0.001;
      v[j] = (x[j] - p[j]) / h * damp; v[j + 1] = (x[j + 1] - p[j + 1]) / h * damp; v[j + 2] = (x[j + 2] - p[j + 2]) / h * damp;
    }
  }
}

// 每条腿的中轴线（按高度分段统计），用来把丝袜展开成“绕腿角度 × 高度”的圆柱坐标：针织纹理和破洞遮罩都画在这张图上
const YMAX = 0.92, AX = (() => {
  const B = 93, cx = new Float32Array(B), cz = new Float32Array(B), rr = new Float32Array(B), cn = new Float32Array(B), r = ST.rest;
  const bin = (y) => Math.min(B - 1, Math.max(0, Math.round(y * 100)));
  for (let i = 0; i < ST.n; i++) { const b = bin(r[i * 3 + 1]); cx[b] += Math.abs(r[i * 3]); cz[b] += r[i * 3 + 2]; cn[b]++; }
  for (let b = 0; b < B; b++) { if (cn[b]) { cx[b] /= cn[b]; cz[b] /= cn[b]; } else if (b) { cx[b] = cx[b - 1]; cz[b] = cz[b - 1]; } }
  for (let pass = 0; pass < 3; pass++) for (const a of [cx, cz]) { const c = a.slice(); for (let b = 1; b < B - 1; b++) a[b] = (c[b - 1] + 2 * c[b] + c[b + 1]) / 4; }
  const at = (a, y) => { const f = Math.min(B - 1.001, Math.max(0, y * 100)), i = f | 0; return a[i] + (a[i + 1] - a[i]) * (f - i); };
  cn.fill(0);
  for (let i = 0; i < ST.n; i++) { const y = r[i * 3 + 1], b = bin(y); rr[b] += Math.hypot(Math.abs(r[i * 3]) - at(cx, y), r[i * 3 + 2] - at(cz, y)); cn[b]++; }
  for (let b = 0; b < B; b++) rr[b] = cn[b] ? rr[b] / cn[b] : (b ? rr[b - 1] : 0.05);
  return { cx: (y) => at(cx, y), cz: (y) => at(cz, y), r: (y) => at(rr, y) };
})();
const legUV = (x, y, z) => ({ side: x < 0 ? 0 : 1, u: Math.atan2(Math.abs(x) - AX.cx(y), z - AX.cz(y)) / (2 * Math.PI) + 0.5, v: y / YMAX });

// 破洞遮罩：左半张是左腿、右半张是右腿。R = 剩余纱线，G 变暗 = 松脱起毛的线头
const MW = 1024, MH = 2048, maskCanvas = document.createElement('canvas'); maskCanvas.width = MW * 2; maskCanvas.height = MH;
const maskCtx = maskCanvas.getContext('2d'); maskCtx.fillStyle = '#fff'; maskCtx.fillRect(0, 0, MW * 2, MH);
const maskTex = new THREE.CanvasTexture(maskCanvas); maskTex.generateMipmaps = false; maskTex.minFilter = maskTex.magFilter = THREE.LinearFilter;
const stamp = document.createElement('canvas'); stamp.width = 512; stamp.height = 1024; const sp = stamp.getContext('2d');
let holes = 0;
function tearAt(pos, pullY) {
  const { side, u, v } = legUV(pos[0], pos[1], pos[2]);
  let seed = (Math.floor(u * 9173 + v * 6151) + holes * 97) | 0;
  const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const sx = MW / (2 * Math.PI * AX.r(pos[1])), sy = MH / YMAX;
  const rx = (0.013 + 0.008 * rnd()) * sx, ry = (0.022 + 0.014 * rnd() + Math.min(0.012, Math.abs(pullY) * 0.08)) * sy;
  sp.globalCompositeOperation = 'source-over'; sp.fillStyle = '#fff'; sp.fillRect(0, 0, 512, 1024);
  sp.save(); sp.translate(256, 512); sp.rotate((rnd() - 0.5) * 0.12); sp.globalCompositeOperation = 'darken';
  // 抽丝：洞口上下的纵向脱线，每一道由一格格残留的横丝组成，越远越细
  const lanes = 9 + Math.floor(rnd() * 6), span = rx * 0.86, off = (rnd() - 0.5) * 0.8, longDown = pullY > 0 ? rnd() < 0.7 : rnd() < 0.3;
  for (const sg of [-1, 1]) {
    const long = (sg > 0) === longDown;
    for (let l = 0; l < lanes; l++) {
      const x0 = -span + 2 * span * l / lanes, x1 = -span + 2 * span * (l + 1) / lanes, xm = (x0 + x1) / 2, lw = x1 - x0;
      const env = Math.exp(-Math.pow(xm / span - off * sg, 2) / 0.45);
      const root = ry * 0.8 * Math.sqrt(Math.max(0.04, 1 - (xm / rx) ** 2)), len = ry * (0.5 + (long ? 4.4 : 2.2) * env) * (0.65 + 0.6 * rnd());
      const lean = -0.2 * xm / (ry * 5);
      for (let d = 0, j = 0; d < len; j++) {
        const t = d / len, step = 4.5 * (0.75 + 0.65 * rnd()), inset = lw * (0.08 + 0.1 * rnd() + 0.3 * smooth(0.5, 1, t));
        const tone = Math.round(28 + 70 * rnd() + 150 * smooth(0.4, 1, t));
        sp.fillStyle = `rgb(${tone},255,255)`;
        sp.fillRect(x0 + inset + lean * d, sg > 0 ? root + d : -(root + d) - step, lw - 2 * inset, step);
        d += step + (j % 5 === 1 ? 1.3 : 0.35) + 0.4 * rnd();
      }
      sp.strokeStyle = 'rgb(235,90,255)'; sp.lineWidth = 0.7;                 // 脱线两侧收紧的纱线
      sp.beginPath(); sp.moveTo(x0, sg * root); sp.lineTo(x0 + lean * len, sg * (root + len)); sp.stroke();
    }
  }
  const ph = rnd() * 6.28;                                                    // 洞口：边缘不规则的椭圆
  sp.beginPath();
  for (let k = 0; k <= 96; k++) {
    const a = k / 96 * 6.2832, ruf = 1 + 0.08 * Math.sin(3 * a + ph) + 0.04 * Math.cos(5 * a - ph * 0.3) + 0.025 * Math.cos(9 * a + ph * 2) + 0.015 * Math.sin(19 * a + ph);
    const x = Math.cos(a) * rx * ruf, y = Math.sin(a) * ry * ruf + x * 0.07; if (k) sp.lineTo(x, y); else sp.moveTo(x, y);
  }
  sp.closePath(); sp.fillStyle = 'rgb(0,255,255)'; sp.fill();
  sp.globalCompositeOperation = 'source-over';                                // 几根没断的横丝挂在洞口上
  for (let k = 0, nb = 2 + Math.floor(rnd() * 4); k < nb; k++) {
    const f = (rnd() * 2 - 1) * 0.9, w = rx * Math.sqrt(1 - f * f), y = ry * f, sl = (rnd() - 0.5) * 7;
    sp.strokeStyle = 'rgba(175,40,255,.95)'; sp.lineWidth = 1 + rnd();
    sp.beginPath(); sp.moveTo(-1.03 * w, y); sp.bezierCurveTo(-0.4 * w, y + sl, 0.3 * w, y + 2 + sl, 1.03 * w, y + sl * 0.7); sp.stroke();
  }
  sp.restore();
  maskCtx.save(); maskCtx.beginPath(); maskCtx.rect(side * MW, 0, MW, MH); maskCtx.clip(); maskCtx.globalCompositeOperation = 'darken';
  for (const wrap of [-MW, 0, MW]) maskCtx.drawImage(stamp, side * MW + u * MW + wrap - 256, (1 - v) * MH - 512);   // 跨过腿后的接缝
  maskCtx.restore(); maskTex.needsUpdate = true; holes++;
}
function repairStocking() { maskCtx.globalCompositeOperation = 'source-over'; maskCtx.fillStyle = '#fff'; maskCtx.fillRect(0, 0, MW * 2, MH); maskTex.needsUpdate = true; holes = 0; }

// 丝袜材质：纱线覆盖率模型（斜看更密、拉开更透）+ 沿腿方向拉长的各向异性高光 + 针织细节 + 破洞遮罩
const stUniforms = { uCov: { value: 0.37 }, uGloss: { value: 1 }, uMask: { value: maskTex },
  uKey: { value: KEY_DIR }, uRim: { value: RIM_DIR }, uTexel: { value: new THREE.Vector2(1 / (MW * 2), 1 / MH) } };
const stGeo = new THREE.BufferGeometry();
stGeo.setAttribute('position', new THREE.BufferAttribute(ST.x, 3).setUsage(THREE.DynamicDrawUsage));
stGeo.setAttribute('normal', new THREE.BufferAttribute(ST.nrm, 3).setUsage(THREE.DynamicDrawUsage));
stGeo.setAttribute('stretch', new THREE.BufferAttribute(ST.stretch, 1).setUsage(THREE.DynamicDrawUsage));
stGeo.setAttribute('rest', new THREE.BufferAttribute(ST.rest, 3));
{ const ax = new Float32Array(ST.n * 2); for (let i = 0; i < ST.n; i++) { const y = ST.rest[i * 3 + 1]; ax[i * 2] = AX.cx(y); ax[i * 2 + 1] = AX.cz(y); }
  stGeo.setAttribute('axis', new THREE.BufferAttribute(ax, 2)); }
stGeo.setIndex(new THREE.BufferAttribute(ST.idx, 1));
stGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, 0), 3);
const stMat = new THREE.MeshPhysicalMaterial({
  color: 0x141417, roughness: 0.55, sheen: 0.3, sheenColor: 0x8a8c96, sheenRoughness: 0.4, specularIntensity: 0.35, envMapIntensity: 0.5,
  transparent: true, side: THREE.DoubleSide, depthWrite: false });
stMat.onBeforeCompile = (sh) => {
  Object.assign(sh.uniforms, stUniforms);
  sh.vertexShader = 'attribute float stretch;\nattribute vec3 rest;\nattribute vec2 axis;\nvarying float vStretch;\nvarying vec3 vRest;\nvarying vec2 vAxis;\nvarying vec3 vWale;\n' +
    sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvStretch = stretch; vRest = rest; vAxis = axis; vWale = normalize((modelViewMatrix * vec4(0., 1., 0., 0.)).xyz);');
  sh.fragmentShader = `uniform float uCov, uGloss; uniform sampler2D uMask; uniform vec3 uKey, uRim; uniform vec2 uTexel;
    varying float vStretch; varying vec3 vRest; varying vec2 vAxis; varying vec3 vWale;
    float h21(vec2 p){ p = fract(p * vec2(.1031, .11369)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
    float n21(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + 1.), f.x), f.y); }
    // 周期条纹：频率超过像素采样率时淡出，避免摩尔纹
    float band(float ph){ float w = fwidth(ph); return cos(6.2831853 * ph) * exp(-3.2 * w * w); }
    // 沿针织纵行拉长的高光（各向异性高斯瓣）
    float strip(vec3 L, vec3 V, vec3 N, vec3 W, vec3 T, float across, float along){
      vec3 H = normalize(L + V); vec2 s = vec2(dot(H, T) / across, dot(H, W) / along);
      return exp(-dot(s, s)) * smoothstep(-.15, .3, dot(N, L)) * smoothstep(.16, .7, dot(N, H)); }
    vec3 stSpec;
    ` + sh.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      vec3 Vv = normalize(vViewPosition);
      float facing = max(abs(dot(Vv, normal)), .05);
      vec2 dl = vec2(abs(vRest.x) - vAxis.x, vRest.z - vAxis.y);
      float uu = atan(dl.x, dl.y) / 6.2831853 + .5;
      vec2 muv = vec2((step(0., vRest.x) + clamp(uu, .002, .998)) * .5, vRest.y / ${YMAX.toFixed(2)});
      vec3 dmg = texture2D(uMask, muv).rgb;
      float intact = dmg.r;
      if (intact < .02) discard;
      float cutL = 1. - texture2D(uMask, muv - vec2(2.5 * uTexel.x, 0.)).r, cutR = 1. - texture2D(uMask, muv + vec2(2.5 * uTexel.x, 0.)).r;
      float cutD = 1. - texture2D(uMask, muv - vec2(0., 2.5 * uTexel.y)).r, cutU = 1. - texture2D(uMask, muv + vec2(0., 2.5 * uTexel.y)).r;
      float lip = max(max(cutL, cutR), max(cutU, cutD)) * smoothstep(.3, .8, intact);     // 洞口边缘堆起来的纱线更密
      float fray = (1. - dmg.g) * intact;
      // 针织细节：横向线圈行 + 纵行 + 纱线粗细不匀
      vec2 yarn = vec2(uu * 250., vRest.y * 760.);
      float knit = band(yarn.y + .24 * cos(6.2831853 * yarn.x)) * .55 + band(2. * yarn.x + abs(fract(yarn.y) - .5)) * .45;
      float wale = band(uu * 160. + .1 * sin(vRest.y * 82.));
      float slub = (n21(vec2(uu * 47., vRest.y * 1300.)) - .5) * exp(-fwidth(vRest.y) * 1800.);
      float ext = clamp(vStretch - 1., -.3, 5.), pull = max(ext, 0.), kept = 1. / (1. + 2.6 * ext);
      float dens = 1. - pow(1. - uCov, 1. / pow(facing, .71));                            // 斜着看要穿过更多纱线
      dens += .04 * knit + .08 * slub;
      dens = mix(dens, .93, lip * (.5 + .13 * knit));
      dens = 1. - pow(1. - clamp(dens, .001, .992), kept);                                // 拉开后单位面积的纱线变少
      dens += .09 * wale * (1. - kept) * sqrt(kept);                                      // 拉开时纵行的丝一根根显出来
      diffuseColor.a = clamp(dens * intact, 0., .98);
      diffuseColor.rgb *= 1. + .25 * knit + .35 * slub;
      vec3 W = vWale - normal * dot(vWale, normal); W /= max(length(W), 1e-4); vec3 T = cross(W, normal);
      vec3 Lk = normalize((viewMatrix * vec4(uKey, 0.)).xyz), Lr = normalize((viewMatrix * vec4(uRim, 0.)).xyz);
      float soft = strip(Lk, Vv, normal, W, T, .48, .86), silk = strip(Lk, Vv, normal, W, T, .2, .72), rim = strip(Lr, Vv, normal, W, T, .24, .76);
      float glint = clamp(1. + .4 * knit + .34 * slub, .5, 1.55), graze = pow(1. - facing, 2.3);
      stSpec = uGloss * ((vec3(.2, .19, .195) * soft + vec3(.15, .145, .148) * silk) * glint + vec3(.1, .22, .27) * rim)
        + vec3(.08, .08, .09) * graze * mix(.5, 1., uGloss) + vec3(.03, .045, .046) * min(pull, 1.4) + .06 * wale * (1. - kept)
        + fray * (vec3(.07) + vec3(.22, .2, .19) * (soft + rim + .4 * graze) * glint) + vec3(.06) * lip;`)
    .replace('#include <opaque_fragment>', 'outgoingLight += stSpec;\n#include <opaque_fragment>');
};
const stMesh = new THREE.Mesh(stGeo, stMat); stMesh.frustumCulled = false; stMesh.renderOrder = 2; stMesh.receiveShadow = true; bodyGroup.add(stMesh);
const wireIdx = new Uint32Array(ST.E * 2); for (let e = 0; e < ST.E; e++) { wireIdx[e * 2] = ST.e0[e]; wireIdx[e * 2 + 1] = ST.e1[e]; }
const wireGeo = new THREE.BufferGeometry(); wireGeo.setAttribute('position', stGeo.getAttribute('position')); wireGeo.setIndex(new THREE.BufferAttribute(wireIdx, 1));
const wire = new THREE.LineSegments(wireGeo, new THREE.LineBasicMaterial({ color: 0xcfd6dd, transparent: true, opacity: 0.4 }));
wire.frustumCulled = false; wire.visible = false; wire.renderOrder = 3; bodyGroup.add(wire);

// ------------------------------------------------------------------ 百褶裙（世界坐标系中解算）
const SK = (() => {
  const NP = 30, SEG = 6, ROWS = 34, cols = NP * SEG, n = cols * (ROWS + 1), YTOP = 0.975, LEN = 0.285;
  const rest = new Float32Array(n * 3), uv = new Float32Array(n * 2), fold = new Float32Array(n), mem = new Float32Array(n), hem = new Float32Array(n);
  for (let r = 0; r <= ROWS; r++) {
    const vv = r / ROWS, flare = Math.pow(vv, 0.62);
    const rx = 0.152 + 0.11 * flare, ry = 0.106 + 0.119 * flare, depth = 0.0015 + 0.019 * Math.pow(vv, 0.8);
    for (let k = 0; k < cols; k++) {
      const th = 2 * Math.PI * k / cols, saw = (k % SEG) / (SEG - 1), c = Math.cos(th), s = Math.sin(th);
      let nx = c / rx, nz = -s / ry; const nl = Math.hypot(nx, nz); nx /= nl; nz /= nl;
      const i = r * cols + k, o = depth * (saw - 0.5);
      rest[i * 3] = rx * c + nx * o; rest[i * 3 + 1] = YTOP - LEN * vv; rest[i * 3 + 2] = -(ry * s + 0.004) + nz * o;
      uv[i * 2] = k / cols; uv[i * 2 + 1] = 1 - vv;
      fold[i] = saw; mem[i] = 5 + 26 * (1 - vv) * (1 - vv); hem[i] = Math.pow(vv, 1.3);
    }
  }
  const tris = [], cons = [];
  const dist = (a, b) => Math.hypot(rest[a * 3] - rest[b * 3], rest[a * 3 + 1] - rest[b * 3 + 1], rest[a * 3 + 2] - rest[b * 3 + 2]);
  const add = (a, b, soft) => cons.push([a, b, dist(a, b), soft]);
  for (let r = 0; r <= ROWS; r++) for (let k = 0; k < cols; k++) {
    const i = r * cols + k, k1 = (k + 1) % cols, k2 = (k + 2) % cols;
    add(i, r * cols + k1, 0.0);                                       // 经纬
    if (r < ROWS) { add(i, i + cols, 0.0); add(i, (r + 1) * cols + k1, 0.3); add(r * cols + k1, i + cols, 0.3); }   // 斜向（抗剪）
    add(i, r * cols + k2, 0.6);                                       // 横向抗弯：保持褶子
    if (r < ROWS - 1) add(i, i + 2 * cols, 3.0);                       // 纵向抗弯
    if (r < ROWS) { const a = i, b = r * cols + k1, c = i + cols, d = (r + 1) * cols + k1; tris.push(a, c, b, b, c, d); }
  }
  const C = cons.length, c0 = new Uint32Array(C), c1 = new Uint32Array(C), cL = new Float32Array(C), cS = new Float32Array(C);
  cons.forEach((q, i) => { c0[i] = q[0]; c1[i] = q[1]; cL[i] = q[2]; cS[i] = q[3]; });
  const pinned = new Uint8Array(n); for (let i = 0; i < cols * 2; i++) pinned[i] = 1;
  return { n, cols, ROWS, rest, uv, fold, mem, hem, calm: null, idx: new Uint32Array(tris), x: rest.slice(), p: rest.slice(), v: new Float32Array(n * 3),
    nrm: new Float32Array(n * 3), pinned, grabbed: new Uint8Array(n), C, c0, c1, cL, cS };
})();

const wind = { strength: 0, t: 0 }, gust = new Float32Array(SK.n);
function stepSkirt(dt, grab, ang, cone) {
  const { n, x, p, v, nrm, rest, pinned, grabbed, C, c0, c1, cL, cS, mem, hem, calm } = SK;
  const SUB = 10, h = dt / SUB, ca = Math.cos(ang), sa = Math.sin(ang), SM = 0.007, W = wind.strength;
  wind.t += dt;
  // 阵风：风的前沿沿风向依次扫过各个褶子，所以裙摆是一波一波地动，而不是整体平移
  if (W > 0) for (let i = 0, t = wind.t; i < n; i++) {
    const along = 0.954 * x[i * 3] - 0.301 * x[i * 3 + 2];
    gust[i] = W * (0.55 + 0.45 * Math.sin(1.9 * (t - along * 1.6)) + 0.22 * Math.sin(5.3 * (t - along * 2.6) + 1));
  }
  for (let s = 0; s < SUB; s++) {
    for (let i = 0; i < n; i++) {
      const j = i * 3;
      if (pinned[i]) {                                                 // 腰部跟随身体转动
        p[j] = x[j]; p[j + 1] = x[j + 1]; p[j + 2] = x[j + 2];
        x[j] = rest[j] * ca + rest[j + 2] * sa; x[j + 1] = rest[j + 1]; x[j + 2] = -rest[j] * sa + rest[j + 2] * ca; continue;
      }
      let wx = 0, wy = 0, wz = 0, lift = 0;
      if (W > 0) {
        const g = gust[i];
        wx = g * 0.95; wy = g * 0.12; wz = -g * 0.3; lift = 0.11 * hem[i] * g * g;         // 灌进裙底的气流把下摆托起来
      }
      // 空气：风与阻力只作用在法线方向（布面受力）
      const rvx = wx - v[j], rvy = wy - v[j + 1], rvz = wz - v[j + 2];
      const f = (rvx * nrm[j] + rvy * nrm[j + 1] + rvz * nrm[j + 2]) * 7.0 * h;
      v[j] += nrm[j] * f; v[j + 1] += nrm[j + 1] * f + (lift - 9.8) * h; v[j + 2] += nrm[j + 2] * f;
      if (calm) {                                                      // 褶皱记忆：熨过的褶子会慢慢回到垂坠时的形状
        const m = mem[i] * h;
        v[j] += (calm[j] * ca + calm[j + 2] * sa - x[j]) * m; v[j + 1] += (calm[j + 1] - x[j + 1]) * m; v[j + 2] += (-calm[j] * sa + calm[j + 2] * ca - x[j + 2]) * m;
      }
      p[j] = x[j]; p[j + 1] = x[j + 1]; p[j + 2] = x[j + 2];
      x[j] += v[j] * h; x[j + 1] += v[j + 1] * h; x[j + 2] += v[j + 2] * h;
    }
    if (grab) for (let k = 0; k < grab.ids.length; k++) {
      const j = grab.ids[k] * 3;
      x[j] = grab.target.x + grab.off[k * 3]; x[j + 1] = grab.target.y + grab.off[k * 3 + 1]; x[j + 2] = grab.target.z + grab.off[k * 3 + 2];
    }
    for (let e = 0; e < C; e++) {
      const a = c0[e], b = c1[e], ja = a * 3, jb = b * 3;
      const wa = (pinned[a] || grabbed[a]) ? 0 : 1, wb = (pinned[b] || grabbed[b]) ? 0 : 1;
      if (wa + wb === 0) continue;
      const dx = x[jb] - x[ja], dy = x[jb + 1] - x[ja + 1], dz = x[jb + 2] - x[ja + 2];
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
      const c = (l - cL[e]) / (l * (wa + wb + cS[e]));
      x[ja] += dx * c * wa; x[ja + 1] += dy * c * wa; x[ja + 2] += dz * c * wa;
      x[jb] -= dx * c * wb; x[jb + 1] -= dy * c * wb; x[jb + 2] -= dz * c * wb;
    }
    for (let i = 0; i < n; i++) {
      if (pinned[i] || grabbed[i]) continue;
      const j = i * 3;
      const lx = x[j] * ca - x[j + 2] * sa, lz = x[j] * sa + x[j + 2] * ca;        // 转到人体局部坐标查距离场
      const d = sdf(lx, x[j + 1], lz);
      if (d < SM) {
        sdfGrad(lx, x[j + 1], lz);
        const gx = G[0] * ca + G[2] * sa, gz = -G[0] * sa + G[2] * ca, push = SM - d;
        x[j] += gx * push; x[j + 1] += G[1] * push; x[j + 2] += gz * push;
        const mx = x[j] - p[j], my = x[j + 1] - p[j + 1], mz = x[j + 2] - p[j + 2], mn = mx * gx + my * G[1] + mz * gz, fr = 0.12;
        x[j] -= (mx - gx * mn) * fr; x[j + 1] -= (my - G[1] * mn) * fr; x[j + 2] -= (mz - gz * mn) * fr;
      }
      if (cone) {                                                      // 被拉起的丝袜（近似为圆锥）把裙摆顶开
        const ax = cone.cx - cone.tx, ay = cone.cy - cone.ty, az = cone.cz - cone.tz, al = ax * ax + ay * ay + az * az;
        const qx = x[j] - cone.tx, qy = x[j + 1] - cone.ty, qz = x[j + 2] - cone.tz;
        const tt = (qx * ax + qy * ay + qz * az) / al;
        if (tt > 0 && tt < 1) {
          const rx = qx - ax * tt, ry = qy - ay * tt, rz = qz - az * tt, rl = Math.sqrt(rx * rx + ry * ry + rz * rz) || 1e-6;
          const rad = 0.01 + cone.r * tt * 0.4;
          if (rl < rad) { const k = (rad - rl) / rl * 0.2; x[j] += rx * k; x[j + 1] += ry * k; x[j + 2] += rz * k; }
        }
      }
      if (x[j + 1] < 0.004) x[j + 1] = 0.004;
      v[j] = (x[j] - p[j]) / h * 0.9995; v[j + 1] = (x[j + 1] - p[j + 1]) / h * 0.9995; v[j + 2] = (x[j + 2] - p[j + 2]) / h * 0.9995;
    }
  }
}
// 先在重力下垂坠一遍：第一帧就是自然下垂的样子，之后的“褶皱记忆”也以它为准
computeNormals(SK.idx, SK.x, SK.nrm, null, null, null);
for (let i = 0; i < 110; i++) { stepSkirt(1 / 60, null, 0, null); if (i % 8 === 7) computeNormals(SK.idx, SK.x, SK.nrm, null, null, null); }
SK.calm = SK.x.slice(); SK.v.fill(0); wind.t = 0;

const SKIRTS = [['藏青', '#1c2334', 0x161c2a, 0x7d8db5], ['炭灰', '#2d2e33', 0x232428, 0x9a9ca6], ['红格', '#7c1f2b', 0x5a1620, 0xd99aa2]];
const skCanvas = document.createElement('canvas'); skCanvas.width = 2048; skCanvas.height = 512;
function paintSkirt(style) {
  const c = skCanvas, g = c.getContext('2d'), W = c.width, H = c.height;
  g.globalCompositeOperation = 'source-over'; g.fillStyle = SKIRTS[style][1]; g.fillRect(0, 0, W, H);
  const band = (v0, v1, col) => { g.fillStyle = col; g.fillRect(0, v0 * H, W, (v1 - v0) * H); };
  if (style === 2) {                                                    // 苏格兰格：每个褶一组经线，再叠上纬线
    for (let k = 0; k < 30; k++) {
      const x = k / 30 * W, w = W / 30;
      g.fillStyle = 'rgba(14,18,40,.62)'; g.fillRect(x + w * 0.08, 0, w * 0.34, H);
      g.fillStyle = 'rgba(10,40,26,.5)'; g.fillRect(x + w * 0.58, 0, w * 0.2, H);
      g.fillStyle = 'rgba(236,224,180,.75)'; g.fillRect(x + w * 0.9, 0, 2, H);
    }
    for (let k = 0; k < 4; k++) {
      const y = (k + 0.2) / 4;
      band(y, y + 0.085, 'rgba(14,18,40,.55)'); band(y + 0.125, y + 0.175, 'rgba(10,40,26,.45)'); band(y + 0.215, y + 0.221, 'rgba(236,224,180,.7)');
    }
  } else { band(0.855, 0.885, '#e6e2d8'); band(0.915, 0.945, '#e6e2d8'); }
  const img = g.getImageData(0, 0, W, H), d = img.data;                  // 毛呢的颗粒
  for (let i = 0; i < d.length; i += 4) { const nz = (Math.random() - 0.5) * 16; d[i] += nz; d[i + 1] += nz; d[i + 2] += nz; }
  g.putImageData(img, 0, 0);
}
paintSkirt(0);
const skTex = new THREE.CanvasTexture(skCanvas); skTex.colorSpace = THREE.SRGBColorSpace; skTex.wrapS = THREE.RepeatWrapping; skTex.anisotropy = 8;
const weaveTex = (() => {                                               // 斜纹织法的凹凸
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), img = g.createImageData(64, 64);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const v = 128 + 70 * Math.sin((x + y) * Math.PI / 4) * (0.6 + 0.4 * Math.sin(x * Math.PI / 2)) + (Math.random() - 0.5) * 50, i = (y * 64 + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(170, 36); t.anisotropy = 8; return t;
})();
const skGeo = new THREE.BufferGeometry();
skGeo.setAttribute('position', new THREE.BufferAttribute(SK.x, 3).setUsage(THREE.DynamicDrawUsage));
skGeo.setAttribute('normal', new THREE.BufferAttribute(SK.nrm, 3).setUsage(THREE.DynamicDrawUsage));
skGeo.setAttribute('uv', new THREE.BufferAttribute(SK.uv, 2));
skGeo.setAttribute('fold', new THREE.BufferAttribute(SK.fold, 1));
skGeo.setIndex(new THREE.BufferAttribute(SK.idx, 1));
skGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, 0), 3);
const skMat = new THREE.MeshPhysicalMaterial({ map: skTex, bumpMap: weaveTex, bumpScale: 0.5, roughness: 0.92, sheen: 0.7, sheenColor: SKIRTS[0][3], sheenRoughness: 0.55,
  specularIntensity: 0.2, envMapIntensity: 0.35, side: THREE.DoubleSide });
skMat.onBeforeCompile = (sh) => {                                        // 褶子内侧照不到光：按褶内位置压暗，越靠下摆褶越深
  sh.vertexShader = 'attribute float fold;\nvarying float vFold;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFold = fold;');
  sh.fragmentShader = 'varying float vFold;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
    float inFold = 1. - vFold; diffuseColor.rgb *= 1. - .72 * inFold * inFold * smoothstep(.02, .5, 1. - vMapUv.y);`);
};
const skMesh = new THREE.Mesh(skGeo, skMat);
skMesh.frustumCulled = false; skMesh.castShadow = skMesh.receiveShadow = true; scene.add(skMesh);
computeNormals(SK.idx, SK.x, SK.nrm, null, null, null);
const beltMat = new THREE.MeshPhysicalMaterial({ color: SKIRTS[0][2], roughness: 0.9, sheen: 0.6, sheenColor: SKIRTS[0][3], sheenRoughness: 0.5, side: THREE.DoubleSide });
{ // 腰带
  const pts = []; for (let k = 0; k <= 96; k++) { const th = 2 * Math.PI * k / 96; pts.push(new THREE.Vector3(0.156 * Math.cos(th), 0, -(0.110 * Math.sin(th) + 0.004))); }
  const g = new THREE.BufferGeometry(), pos = [], ind = [];
  pts.forEach((q, k) => { pos.push(q.x, 0.988, q.z, q.x * 1.012, 0.952, q.z * 1.012); if (k < 96) ind.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 2, k * 2 + 1, k * 2 + 3); });
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ind); g.computeVertexNormals();
  const belt = new THREE.Mesh(g, beltMat); belt.castShadow = true; bodyGroup.add(belt);
  // 上衣下摆：盖住腰部以上的截面
  const top = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.115, 64, 1, false), new THREE.MeshPhysicalMaterial({ color: 0xe6e1d8, roughness: 0.95, sheen: 0.5, sheenColor: 0xffffff }));
  top.scale.set(0.150, 1, 0.105); top.position.set(0, 1.035, -0.004); top.castShadow = true; bodyGroup.add(top);
}
function setSkirt(style) { paintSkirt(style); skTex.needsUpdate = true; skMat.sheenColor.setHex(SKIRTS[style][3]); beltMat.color.setHex(SKIRTS[style][2]); beltMat.sheenColor.setHex(SKIRTS[style][3]); }

// ------------------------------------------------------------------ 声音：撕裂（一小段带颗粒感的噪声）
let actx = null;
function ripSound() {
  if (!$('sound').checked) return;
  try {
    actx ??= new AudioContext();
    const n = Math.floor(actx.sampleRate * 0.26), buf = actx.createBuffer(1, n, actx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) { const t = i / n; d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 2.4) * (0.45 + 0.55 * Math.pow(Math.sin(t * 70 + 3 * Math.sin(t * 9)), 2)); }
    const src = actx.createBufferSource(), bp = actx.createBiquadFilter(), gain = actx.createGain();
    src.buffer = buf; bp.type = 'bandpass'; bp.frequency.value = 3400; bp.Q.value = 0.6; gain.gain.value = 0.3;
    src.connect(bp).connect(gain).connect(actx.destination); src.start();
  } catch (e) { /* 没有音频设备时静默 */ }
}

// ------------------------------------------------------------------ 交互：抓取、拉破
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(), plane = new THREE.Plane(), tmp = new THREE.Vector3();
let grab = null, tension = 0;
const tearLimit = () => 0.32 - 0.14 * +$('stiff').value + 0.001 * +$('denier').value;      // 越紧、越薄的丝袜越容易拉破
function setRay(ev) { mouse.set(ev.clientX / innerWidth * 2 - 1, -(ev.clientY / innerHeight) * 2 + 1); ray.setFromCamera(mouse, camera); }
renderer.domElement.addEventListener('pointerdown', (ev) => {
  if (ev.button !== 0) return;
  setRay(ev);
  const hit = ray.intersectObjects([stMesh, skMesh], false)[0];
  if (!hit) return;
  const isSt = hit.object === stMesh, S = isSt ? ST : SK;
  const local = isSt ? bodyGroup.worldToLocal(hit.point.clone()) : hit.point.clone();
  let best = hit.face.a, bd = 1e9;
  for (const i of [hit.face.a, hit.face.b, hit.face.c]) { const d = Math.hypot(S.x[i * 3] - local.x, S.x[i * 3 + 1] - local.y, S.x[i * 3 + 2] - local.z); if (d < bd) { bd = d; best = i; } }
  if (S.pinned?.[best] || S.fixed?.[best]) return;
  const src = isSt ? ST.rest : SK.x, R = isSt ? 0.02 : 0.022, ids = [], off = [];
  const cx = src[best * 3], cy = src[best * 3 + 1], cz = src[best * 3 + 2];
  for (let i = 0; i < S.n; i++) {
    if (S.pinned?.[i] || S.fixed?.[i]) continue;
    const dx = src[i * 3] - cx, dy = src[i * 3 + 1] - cy, dz = src[i * 3 + 2] - cz;
    if (dx * dx + dy * dy + dz * dz < R * R) { ids.push(i); off.push(dx, dy, dz); S.grabbed[i] = 1; }
  }
  const start = new THREE.Vector3(S.x[best * 3], S.x[best * 3 + 1], S.x[best * 3 + 2]);
  grab = { isSt, ids, off, centre: [cx, cy, cz], start, target: start.clone() };
  plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(tmp).clone(), hit.point);
  controls.enabled = false; try { renderer.domElement.setPointerCapture(ev.pointerId); } catch (e) { /* 合成事件没有可捕获的指针 */ } renderer.domElement.style.cursor = 'grabbing';
  $('hint').classList.add('gone');
}, true);
renderer.domElement.addEventListener('pointermove', (ev) => {
  if (!grab) return;
  setRay(ev);
  if (!ray.ray.intersectPlane(plane, tmp)) return;
  if (grab.isSt) bodyGroup.worldToLocal(tmp);
  const d = tmp.clone().sub(grab.start), max = grab.isSt ? tearLimit() : 0.5, len = d.length();
  tension = Math.min(1, len / max);
  if (grab.isSt && len >= max && grab.centre[1] > 0.07 && grab.centre[1] < 0.85) {          // 拉过头：丝袜破了，手里的那块弹回去
    tearAt(grab.centre, d.y); ripSound(); $('repair').hidden = false; release(); return;
  }
  if (len > max) d.setLength(max);
  grab.target.copy(grab.start).add(d);
});
function release() {
  if (!grab) return;
  (grab.isSt ? ST : SK).grabbed.fill(0); grab = null; controls.enabled = true; renderer.domElement.style.cursor = '';
}
addEventListener('pointerup', release); addEventListener('pointercancel', release);

// ------------------------------------------------------------------ 面板
const COLORS = [['墨黑', 0x17171a, 0x8a8c96, 1], ['肤色', 0xb98f76, 0xffd9c2, 0.7], ['象牙白', 0xe6e2da, 0xffffff, 0.45], ['烟灰', 0x55575f, 0xc4c6d0, 0.85], ['酒红', 0x4a0f1a, 0xff8a9c, 0.9]];
const swatches = (box, list, hex, pick) => list.forEach((item, i) => {
  const d = document.createElement('div'); d.className = 'sw' + (i === 0 ? ' on' : ''); d.title = item[0]; d.style.background = hex(item);
  d.onclick = () => { pick(item, i); box.querySelectorAll('.sw').forEach((q) => q.classList.remove('on')); d.classList.add('on'); };
  box.appendChild(d);
});
swatches($('colors'), COLORS, (c) => '#' + c[1].toString(16).padStart(6, '0'), ([, col, sheen, gloss]) => { stMat.color.setHex(col); stMat.sheenColor.setHex(sheen); stUniforms.uGloss.value = gloss; });
swatches($('skirts'), SKIRTS, (c) => c[1], (_, i) => setSkirt(i));
$('denier').oninput = (e) => { const D = +e.target.value; stUniforms.uCov.value = 0.33 + 0.008 * D; $('denierV').textContent = D + ' D'; };
$('denier').oninput({ target: $('denier') });
$('stiff').oninput = (e) => { ST.edgeSoft = 0.15 + (1 - e.target.value) * 4; };
$('stiff').oninput({ target: $('stiff') });
$('wind').oninput = (e) => { wind.strength = +e.target.value; };
$('wind').oninput({ target: $('wind') });
$('wire').onchange = (e) => { wire.visible = e.target.checked; };
let twistT = -1;
$('twist').onclick = () => { twistT = 0; };
$('repair').onclick = () => { repairStocking(); $('repair').hidden = true; };
$('reset').onclick = () => {
  ST.x.set(ST.rest); ST.p.set(ST.rest); SK.x.set(SK.calm); SK.p.set(SK.calm);
  for (const S of [ST, SK]) { S.v.fill(0); S.grabbed.fill(0); }
  ST.w.fill(1); stAwake = 2; twistT = -1; bodyGroup.rotation.y = 0; grab = null; controls.enabled = true; $('repair').onclick();
};
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

// ------------------------------------------------------------------ 主循环
$('loading').remove();
const clock = new THREE.Clock(); let acc = 0, frames = 0, fpsT = 0, shownTension = 0, stAwake = 30, stDirty = true;
function frame() {
  const real = Math.min(clock.getDelta(), 0.05), dt = 1 / 60;
  acc = Math.min(acc + real, dt * 2);
  while (acc >= dt) {
    acc -= dt;
    if (twistT >= 0) { twistT += dt; bodyGroup.rotation.y = 0.8 * Math.sin(twistT * 4.6) * Math.exp(-twistT * 0.85); if (twistT > 5) { twistT = -1; bodyGroup.rotation.y = 0; } }
    if (grab && grab.isSt) stAwake = 150;                                // 丝袜回弹停稳后就不再解算，省下一半的计算量
    if (stAwake > 0) { stAwake--; stDirty = true; stepStocking(dt, grab && grab.isSt ? grab : null); }
    let cone = null;
    if (grab && grab.isSt) {
      const a = bodyGroup.rotation.y, ca = Math.cos(a), sa = Math.sin(a), g = grab.target, c = grab.centre;
      const pull = Math.hypot(g.x - c[0], g.y - c[1], g.z - c[2]);
      if (pull > 0.03) cone = { tx: g.x * ca + g.z * sa, ty: g.y, tz: -g.x * sa + g.z * ca, cx: c[0] * ca + c[2] * sa, cy: c[1], cz: -c[0] * sa + c[2] * ca, r: Math.min(0.05 + 0.6 * pull, 0.17) };
    }
    stepSkirt(dt, grab && !grab.isSt ? grab : null, bodyGroup.rotation.y, cone);
  }
  if (stDirty) {
    stDirty = false; computeNormals(ST.idx, ST.x, ST.nrm, ST.restArea, ST.stretch, ST.cnt);
    stGeo.attributes.position.needsUpdate = stGeo.attributes.normal.needsUpdate = stGeo.attributes.stretch.needsUpdate = true;
  }
  computeNormals(SK.idx, SK.x, SK.nrm, null, null, null);
  skGeo.attributes.position.needsUpdate = skGeo.attributes.normal.needsUpdate = true;
  if (!grab) tension *= 0.8;                                             // 张力条
  if (Math.abs(tension - shownTension) > 0.004) {
    shownTension = tension; const el = $('tension');
    el.classList.toggle('show', tension > 0.03); el.firstElementChild.style.width = (tension * 100).toFixed(1) + '%';
    el.classList.toggle('hot', !!grab && grab.isSt && tension > 0.8);
  }
  controls.update(); renderer.render(scene, camera);
  frames++; fpsT += real; if (fpsT > 0.5) { $('fps').textContent = Math.round(frames / fpsT) + ' FPS'; frames = 0; fpsT = 0; }
  requestAnimationFrame(frame);
}
window.__sim = { ST, SK, grabState: () => grab, camera, controls, bodyGroup, stepStocking, stepSkirt, tearAt, legUV, repairStocking };
frame();

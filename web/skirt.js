// 百褶裙：XPBD 布料 + 褶皱记忆 + 阵风（世界坐标系中解算）
import * as THREE from 'three';

// 名称, 面料底色, 腰带色, 绒毛高光色
export const SKIRTS = [['藏青', '#1c2334', 0x161c2a, 0x7d8db5], ['炭灰', '#2d2e33', 0x232428, 0x9a9ca6], ['红格', '#7c1f2b', 0x5a1620, 0xd99aa2],
  ['驼色', '#a07a50', 0x7d5c3a, 0xe2c39a], ['黑色', '#131316', 0x0f0f12, 0x6b6d78], ['米白', '#d9d2c4', 0xc4bcad, 0xffffff]];

export function createSkirt({ sdf, sdfGrad, computeNormals, scene, bodyGroup, len = 0.292, rows = 34, sub = 10 }) {
const SK = (() => {
  const NP = 30, SEG = 6, ROWS = rows, cols = NP * SEG, n = cols * (ROWS + 1), YTOP = 1.030, LEN = len, SHORT = len / 0.292;
  const rest = new Float32Array(n * 3), uv = new Float32Array(n * 2), fold = new Float32Array(n), mem = new Float32Array(n), hem = new Float32Array(n);
  for (let r = 0; r <= ROWS; r++) {
    const vv = r / ROWS, flare = Math.pow(vv, 0.62);
    const rx = 0.1335 + 0.1285 * flare * (1 + .10 * (SHORT - 1)), ry = 0.0935 + 0.1315 * flare * (1 + .10 * (SHORT - 1)), depth = 0.0015 + 0.019 * Math.pow(vv, 0.8);
    for (let k = 0; k < cols; k++) {
      const th = 2 * Math.PI * k / cols, saw = (k % SEG) / (SEG - 1), c = Math.cos(th), s = Math.sin(th);
      let nx = c / rx, nz = -s / ry; const nl = Math.hypot(nx, nz); nx /= nl; nz /= nl;
      const i = r * cols + k, o = depth * (saw - 0.5);
      rest[i * 3] = rx * c + nx * o; rest[i * 3 + 1] = YTOP - LEN * vv; rest[i * 3 + 2] = -(ry * s - 0.008 * (1 - vv)) + nz * o;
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
function stepSkirt(dt, grab, ang, cone, shove, balls) {                            // shove：骨盆移动时裙子因惯性落后的速度增量
  const { n, x, p, v, nrm, rest, pinned, grabbed, C, c0, c1, cL, cS, mem, hem, calm } = SK;
  const SUB = sub, h = dt / SUB, ca = Math.cos(ang), sa = Math.sin(ang), SM = 0.007, W = wind.strength;
  wind.t += dt;
  if (shove) for (let i = 0; i < n; i++) if (!pinned[i]) for (let k = 0; k < 3; k++) v[i * 3 + k] -= shove[k];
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
        const G = sdfGrad(lx, x[j + 1], lz);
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
      if (balls) for (const b of balls) {                              // 手和前臂碰到裙摆
        const qy = x[j + 1] - b.y; if (qy > b.r || qy < -b.r) continue; const qx = x[j] - b.x, qz = x[j + 2] - b.z, q2 = qx * qx + qy * qy + qz * qz; if (q2 >= b.r * b.r || q2 < 1e-9) continue;
        const k = (b.r / Math.sqrt(q2) - 1) * 0.5; x[j] += qx * k; x[j + 1] += qy * k; x[j + 2] += qz * k;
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
  } else if (style === 0) { band(0.855, 0.885, '#e6e2d8'); band(0.915, 0.945, '#e6e2d8'); }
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
  specularIntensity: 0.2, envMapIntensity: 0.6, side: THREE.DoubleSide });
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
  const pts = []; for (let k = 0; k <= 96; k++) { const th = 2 * Math.PI * k / 96; pts.push(new THREE.Vector3(0.1375 * Math.cos(th), 0, -(0.0975 * Math.sin(th) - 0.008))); }
  const g = new THREE.BufferGeometry(), pos = [], ind = [];
  pts.forEach((q, k) => { pos.push(q.x, 1.043, q.z, q.x * 1.012, 1.007, q.z * 1.012); if (k < 96) ind.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 2, k * 2 + 1, k * 2 + 3); });
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ind); g.computeVertexNormals();
  const belt = new THREE.Mesh(g, beltMat); belt.castShadow = true; bodyGroup.add(belt); belt.name = 'belt'; skMesh.userData.belt = belt;
}
function setSkirt(style) { paintSkirt(style); skTex.needsUpdate = true; skMat.sheenColor.setHex(SKIRTS[style][3]); beltMat.color.setHex(SKIRTS[style][2]); beltMat.sheenColor.setHex(SKIRTS[style][3]); }
return { SK, wind, stepSkirt, setSkirt, skMesh, skGeo };
}

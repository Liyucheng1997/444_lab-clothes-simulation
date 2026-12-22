// 针织结构：平针线圈的几何、平均覆盖率查找表、提花图案
import * as THREE from 'three';

// 一块贴图 = 2 纵行 × 2 横列的平针线圈。R = 到纱线中心线的距离，GB = 纱线走向（双角编码，便于 mipmap 平均），A = 纱线高低
export const COURSE = 0.68, D_SCALE = 0.42;              // 横列间距 / 纵行间距；距离编码的上限（以纵行间距为 1）
export function makeKnit() {
  const N = 256, W = 2, H = 2 * COURSE, data = new Uint8Array(N * N * 4), hist = new Float32Array(256);
  // 线圈中心线：腰窄头宽的 Ω 形，圈柱在前、圈弧在后，高度约 1.6 个横列，所以会套进上一行线圈里
  const M = 90, px = new Float32Array(M), py = new Float32Array(M), pz = new Float32Array(M), pa = new Float32Array(M);
  for (let k = 0; k < M; k++) {
    const t = k / M * 2 * Math.PI;
    px[k] = t / (2 * Math.PI) + 0.135 * Math.sin(2 * t); py[k] = -0.8 * COURSE * Math.cos(t); pz[k] = -Math.cos(2 * t);
    pa[k] = Math.atan2(0.8 * COURSE * Math.sin(t), 1 / (2 * Math.PI) + 0.27 * Math.cos(2 * t));
  }
  for (let iy = 0; iy < N; iy++) for (let ix = 0; ix < N; ix++) {
    const x = (ix + 0.5) / N * W, y = (iy + 0.5) / N * H; let best = 9, bs = 9, ang = 0, z = 0;
    for (let j = -2; j <= 3; j++) for (let k = 0; k < M; k++) {
      const dy = y - (j * COURSE + py[k]); if (dy > 0.45 || dy < -0.45) continue;
      let dx = x - px[k]; dx -= Math.round(dx);
      const d = Math.sqrt(dx * dx + dy * dy), s = d - 0.03 * pz[k];           // 交叉处取靠前的那根
      if (d < best) best = d;
      if (s < bs) { bs = s; ang = pa[k]; z = pz[k]; }
    }
    const i = (iy * N + ix) * 4, q = Math.min(255, Math.round(best / D_SCALE * 255));
    data[i] = q; data[i + 1] = 127.5 + 127 * Math.cos(2 * ang); data[i + 2] = 127.5 + 127 * Math.sin(2 * ang); data[i + 3] = 127.5 + 127 * z;
    hist[q]++;
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true; tex.anisotropy = 8; tex.needsUpdate = true;
  const lut = new Uint8Array(256 * 4); let acc = 0;                           // 纱线半径 -> 平均覆盖率（远看时用）
  for (let i = 0; i < 256; i++) { acc += hist[i]; lut.fill(Math.round(acc / (N * N) * 255), i * 4, i * 4 + 4); }
  const lutTex = new THREE.DataTexture(lut, 256, 1, THREE.RGBAFormat); lutTex.magFilter = lutTex.minFilter = THREE.LinearFilter; lutTex.needsUpdate = true;
  return { tex, lutTex };
}

// 提花图案：白 = 加密的花纹。每块绕腿重复 repU 次，纵向长 lenV 米；腿粗的地方花纹自然被撑大
const T = 512;
const star = (g, x, y, n, r0, r1, a0 = 0) => { g.beginPath(); for (let k = 0; k < n * 2; k++) { const a = a0 + k * Math.PI / n, r = k % 2 ? r1 : r0; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g.closePath(); g.fill(); };
const flower = (g, x, y, r, n, rot) => {
  for (let k = 0; k < n; k++) {
    g.save(); g.translate(x, y); g.rotate(rot + k / n * 6.2832);
    g.beginPath(); g.moveTo(0, r * 0.16); g.bezierCurveTo(r * 0.55, r * 0.3, r * 0.5, r * 0.98, 0, r); g.bezierCurveTo(-r * 0.5, r * 0.98, -r * 0.55, r * 0.3, 0, r * 0.16); g.fill();
    g.globalCompositeOperation = 'destination-out'; g.lineWidth = r * 0.045; g.beginPath(); g.moveTo(0, r * 0.3); g.lineTo(0, r * 0.78); g.stroke();
    g.restore();
  }
  g.beginPath(); g.arc(x, y, r * 0.13, 0, 7); g.fill();
};
const leaf = (g, x, y, r, a) => { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(r * 0.42, r * 0.5, 0, r); g.quadraticCurveTo(-r * 0.42, r * 0.5, 0, 0); g.fill(); g.restore(); };
const wrap = (fn) => { for (const dx of [-T, 0, T]) for (const dy of [-T, 0, T]) fn(dx, dy); };
export const PATTERNS = {
  dots(g) { wrap((dx, dy) => { for (const [x, y] of [[128, 128], [384, 384]]) { g.beginPath(); g.arc(x + dx, y + dy, 47, 0, 7); g.fill(); } }); },
  stripes(g) { g.fillRect(196, 0, 120, T); },
  argyle(g) {
    g.globalAlpha = 0.62; g.beginPath(); g.moveTo(256, 14); g.lineTo(498, 256); g.lineTo(256, 498); g.lineTo(14, 256); g.closePath(); g.fill(); g.globalAlpha = 1;
    g.lineWidth = 11; g.setLineDash([26, 15]); g.beginPath(); g.moveTo(0, 0); g.lineTo(T, T); g.moveTo(T, 0); g.lineTo(0, T); g.stroke(); g.setLineDash([]);
  },
  floral(g) {
    g.lineCap = 'round'; g.lineWidth = 9;
    wrap((dx, dy) => {
      g.save(); g.translate(dx, dy);
      g.beginPath(); g.moveTo(150, 170); g.bezierCurveTo(300, 210, 200, 330, 372, 398); g.moveTo(372, 398); g.bezierCurveTo(470, 440, 440, 560, 662, 682); g.stroke();
      flower(g, 150, 160, 98, 6, 0.3); flower(g, 372, 404, 74, 5, 0.9); flower(g, 404, 120, 40, 5, 0.1); flower(g, 92, 420, 44, 5, 0.6);
      for (const [x, y, r, a] of [[262, 238, 66, -1.9], [238, 288, 62, 0.9], [300, 352, 52, 2.5], [452, 462, 60, -1.2], [462, 520, 58, 0.7], [404, 168, 62, 0.4], [430, 150, 48, -1.0], [96, 372, 50, 3.0], [60, 440, 46, 1.6]]) leaf(g, x, y, r, a);
      g.restore();
    });
  },
  stars(g) { wrap((dx, dy) => { star(g, 128 + dx, 140 + dy, 4, 96, 24, 0); star(g, 384 + dx, 396 + dy, 4, 62, 17, 0); g.beginPath(); g.arc(384 + dx, 120 + dy, 13, 0, 7); g.arc(128 + dx, 390 + dy, 13, 0, 7); g.fill(); }); },
};
export function makePattern(name) {
  const c = document.createElement('canvas'); c.width = c.height = T; const g = c.getContext('2d');
  g.fillStyle = g.strokeStyle = '#fff'; PATTERNS[name]?.(g);
  const o = document.createElement('canvas'); o.width = o.height = T; const h = o.getContext('2d'); h.fillStyle = '#000'; h.fillRect(0, 0, T, T); h.drawImage(c, 0, 0);
  const t = new THREE.CanvasTexture(o); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16; return t;
}

// 款式表。d 默认 D 数；gloss 光泽；rib 罗纹条数；net 渔网格数
export const STYLES = [
  { id: 'plain', name: '素面薄款', d: 20, gloss: 0.45 },
  { id: 'nude', name: '隐形超薄', d: 8, gloss: 0.3 },
  { id: 'shine', name: '珠光亮面', d: 30, gloss: 1.0 },
  { id: 'velvet', name: '天鹅绒', d: 70, gloss: 0.08 },
  { id: 'dots', name: '波点', d: 15, gloss: 0.4, pat: 'dots', rep: [13, 0.036], amt: 0.9 },
  { id: 'stripes', name: '细竖条', d: 15, gloss: 0.5, pat: 'stripes', rep: [46, 0.05], amt: 0.62 },
  { id: 'argyle', name: '菱格', d: 20, gloss: 0.35, pat: 'argyle', rep: [8, 0.062], amt: 0.72 },
  { id: 'floral', name: '花卉提花', d: 15, gloss: 0.45, pat: 'floral', rep: [5, 0.076], amt: 0.8 },
  { id: 'stars', name: '星芒', d: 20, gloss: 0.55, pat: 'stars', rep: [9, 0.05], amt: 0.85 },
  { id: 'seam', name: '背缝', d: 15, gloss: 0.5, seam: 1 },
  { id: 'net', name: '小网眼', d: 40, gloss: 0.3, net: [46, 0.0122] },
  { id: 'rib', name: '罗纹针织', d: 100, gloss: 0.12, rib: 58 },
];

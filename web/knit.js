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
const wrap = (fn) => { for (const dx of [-2 * T, -T, 0, T]) for (const dy of [-T, 0, T]) fn(dx, dy); };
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
  // —— 字母款（文字都是通用词，不用品牌标志）。画布在腿上是上下颠倒的，所以由 TEXT 里的款式整张翻过来
  letters(g, word) {                                                             // 斜排满印：小而细长的粗体字，字距放松，沿腿约 7 厘米才一行，大片留白。整块约 11 × 14.5 厘米，先压扁再旋转，贴到腿上字形才不变形
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 43px "Arial Narrow", "Helvetica Neue", Arial, "Microsoft YaHei", sans-serif'; g.letterSpacing = '4px';
    const k = Math.min(1, 262 / g.measureText(word).width);
    for (const [x, y] of [[.25, .75], [.75, .25], [0, .5], [.5, 0]]) wrap((dx, dy) => { g.save(); g.translate(x * T + dx, y * T + dy); g.scale(1, .78); g.rotate(-.91); g.scale(k, Math.max(k, .8)); g.fillText(word, 2, 0); g.restore(); });
  },
  script(g) {                                                                    // 花体 Love 与爱心
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'italic 700 150px "Segoe Script", "Brush Script MT", cursive';
    wrap((dx, dy) => { for (const [x, y, a] of [[150, 130, -.2], [406, 386, -.2]]) { g.save(); g.translate(x + dx, y + dy); g.rotate(a); g.fillText('Love', 0, 0); g.restore(); } heart(g, 404 + dx, 128 + dy, 50, .2); heart(g, 148 + dx, 384 + dy, 50, -.15); });
  },
  sidetext(g, word) {                                                            // 小腿外侧一条顶天立地的大字，只印一处
    const W = 2048; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 330px "Arial Narrow", "Helvetica Neue", Arial, "Microsoft YaHei", sans-serif'; g.letterSpacing = '10px';
    const k = Math.min(1.1, W * .95 / g.measureText(word).width); g.save(); g.translate(W * .7, W * .5); g.rotate(Math.PI / 2); g.scale(k, Math.min(1, Math.max(k, .72))); g.fillText(word, 0, 0); g.restore();
  },
  hearts(g) { wrap((dx, dy) => { heart(g, 128 + dx, 128 + dy, 72, 0); heart(g, 384 + dx, 384 + dy, 72, 0); heart(g, 384 + dx, 128 + dy, 26, .3); heart(g, 128 + dx, 384 + dy, 26, -.3); }); },
  bows(g) {
    const bow = (x, y, r, a) => { g.save(); g.translate(x, y); g.rotate(a); for (const s of [-1, 1]) { g.save(); g.scale(s, 1); g.beginPath(); g.moveTo(r * .08, 0); g.bezierCurveTo(r * .4, -r * .75, r * 1.15, -r * .7, r, 0); g.bezierCurveTo(r * 1.1, r * .55, r * .45, r * .42, r * .08, 0); g.fill(); g.beginPath(); g.moveTo(r * .05, r * .08); g.quadraticCurveTo(r * .5, r * .55, r * .42, r * 1.15); g.lineTo(r * .66, r * .98); g.lineTo(r * .8, r * 1.1); g.quadraticCurveTo(r * .72, r * .4, r * .16, 0); g.fill(); g.restore(); }
      g.globalCompositeOperation = 'destination-out'; g.lineWidth = r * .07; g.beginPath(); g.arc(0, 0, r * .22, 0, 7); g.stroke(); g.globalCompositeOperation = 'source-over'; g.beginPath(); g.arc(0, 0, r * .19, 0, 7); g.fill(); g.restore(); };
    wrap((dx, dy) => { bow(140 + dx, 110 + dy, 92, -.08); bow(396 + dx, 366 + dy, 92, .08); g.beginPath(); for (const [x, y] of [[396, 100], [140, 372]]) { g.moveTo(x + dx + 10, y + dy); g.arc(x + dx, y + dy, 10, 0, 7); } g.fill(); });
  },
  hound(g) {                                                                     // 千鸟格：四格见方，斜向接出牙齿
    const q = T / 4; for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { g.save(); g.translate(i * T / 2, j * T / 2); g.scale(.5, .5); g.fillRect(0, 0, 2 * q, 2 * q);
      g.beginPath(); g.moveTo(2 * q, 0); g.lineTo(3 * q, 0); g.lineTo(2 * q, q); g.moveTo(3 * q, 0); g.lineTo(4 * q, 0); g.lineTo(2 * q, 2 * q); g.lineTo(2 * q, q); g.moveTo(0, 2 * q); g.lineTo(q, 2 * q); g.lineTo(0, 3 * q); g.moveTo(2 * q, 2 * q); g.lineTo(2 * q, 3 * q); g.lineTo(q, 4 * q); g.lineTo(0, 4 * q); g.fill(); g.restore(); }
  },
  leopard(g) {                                                                    // 每个斑是两三瓣不规则的墨块，围着一小片浅色；间隙里撒实心小点
    let s = 11; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const spot = (x, y, r) => {
      const a0 = rnd() * 6.283, n = 2 + (rnd() * 1.7 | 0), sq = .72 + .28 * rnd(), rot = rnd() * 3, ph = rnd() * 9, parts = [];
      for (let k = 0; k < n; k++) { const b = a0 + k / n * 6.283, e = b + 6.283 / n * (.62 + .22 * rnd()), out = [], inn = [];
        for (let t = 0; t <= 10; t++) { const a = b + (e - b) * t / 10, f = Math.sin(Math.PI * t / 10) ** .5, w = 1 + .16 * Math.sin(3 * a + ph) + .10 * Math.sin(5 * a - ph); out.push([a, r * w * (.72 + .28 * f)]); inn.unshift([a, r * w * (.66 - .24 * f + .08 * Math.sin(4 * a + ph))]); }
        parts.push(out.concat(inn)); }
      wrap((dx, dy) => { g.save(); g.translate(x + dx, y + dy); g.rotate(rot); g.scale(1, sq); for (const p of parts) { g.beginPath(); for (const [a, q] of p) g.lineTo(Math.cos(a) * q, Math.sin(a) * q); g.closePath(); g.fill(); } g.globalAlpha = .28; g.beginPath(); g.arc(0, 0, r * .55, 0, 7); g.fill(); g.restore(); });
    };
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const x = (i + .38 * rnd()) * T / 4, y = (j + .5 * (i % 2) + .34 * rnd()) * T / 4; spot(x, y, 42 + 16 * rnd()); const r = 6 + 6 * rnd(); wrap((dx, dy) => { g.beginPath(); g.ellipse(x + dx + 66, y + dy + 20 * ((i + j) % 3 - 1), r * 1.4, r, rnd() * 3, 0, 7); g.fill(); }); }
  },
  snow(g) {
    const flake = (x, y, r) => { g.lineCap = 'round'; for (let k = 0; k < 6; k++) { g.save(); g.translate(x, y); g.rotate(k * Math.PI / 3); g.lineWidth = r * .09; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, r); for (const [d, l] of [[.42, .24], [.68, .30]]) for (const m of [-1, 1]) { g.moveTo(0, r * d); g.lineTo(m * r * l, r * (d + l * .7)); } g.stroke(); g.restore(); } };
    wrap((dx, dy) => { flake(136 + dx, 140 + dy, 108); flake(392 + dx, 390 + dy, 84); flake(404 + dx, 118 + dy, 40); flake(130 + dx, 396 + dy, 46); g.beginPath(); for (const [x, y] of [[270, 40], [262, 268], [500, 256], [20, 270], [280, 480]]) { g.moveTo(x + dx + 9, y + dy); g.arc(x + dx, y + dy, 9, 0, 7); } g.fill(); });
  },
};
const heart = (g, x, y, r, a) => { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(0, r * .95); g.bezierCurveTo(-r * 1.5, -r * .05, -r * .8, -r * 1.05, 0, -r * .35); g.bezierCurveTo(r * .8, -r * 1.05, r * 1.5, -r * .05, 0, r * .95); g.fill(); g.restore(); };
// 有上下左右之分的图案：贴到腿上要翻正，左右腿镜像也要抵消（见 stocking.js 的 patAt）
export const TEXT = new Set(['letters', 'script', 'sidetext', 'hearts', 'bows']);
export const WORDS = { letters: 'PARISIENNE', sidetext: 'PARISIENNE' };                 // 文字可改的款式和默认文字
export function makePattern(name, word = WORDS[name]) {
  const T = name === 'sidetext' || name === 'letters' ? 2048 : name === 'script' ? 1024 : 512, k = name === 'sidetext' ? 1 : T / 512;
  const c = document.createElement('canvas'); c.width = c.height = T; const g = c.getContext('2d'); g.scale(k, k);
  g.fillStyle = g.strokeStyle = '#fff'; PATTERNS[name]?.(g, word);
  const o = document.createElement('canvas'); o.width = o.height = T; const h = o.getContext('2d'); h.fillStyle = '#000'; h.fillRect(0, 0, T, T); if (TEXT.has(name)) { h.translate(0, T); h.scale(1, -1); } h.drawImage(c, 0, 0);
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
  { id: 'letters', name: '斜排字母', d: 18, gloss: 0.35, pat: 'letters', rep: [3, 0.145], amt: 0.97 },
  { id: 'sidetext', name: '侧边字母', d: 20, gloss: 0.4, pat: 'sidetext', rep: [1, 0.35, 0.36], amt: 0.97, thumb: [620, .7] },
  { id: 'script', name: '花体 Love', d: 15, gloss: 0.45, pat: 'script', rep: [5, 0.074], amt: 0.92 },
  { id: 'hearts', name: '爱心', d: 15, gloss: 0.45, pat: 'hearts', rep: [10, 0.036], amt: 0.9 },
  { id: 'bows', name: '蝴蝶结', d: 15, gloss: 0.45, pat: 'bows', rep: [7, 0.054], amt: 0.9 },
  { id: 'hound', name: '千鸟格', d: 25, gloss: 0.25, pat: 'hound', rep: [10, 0.036], amt: 0.85 },
  { id: 'leopard', name: '豹纹', d: 20, gloss: 0.35, pat: 'leopard', rep: [4, 0.09], amt: 0.85 },
  { id: 'snow', name: '雪花', d: 40, gloss: 0.2, pat: 'snow', rep: [7, 0.054], amt: 0.9 },
  { id: 'seam', name: '背缝', d: 15, gloss: 0.5, seam: 1 },
  { id: 'net', name: '小网眼', d: 40, gloss: 0.3, net: [46, 0.0122] },
  { id: 'rib', name: '罗纹针织', d: 100, gloss: 0.12, rib: 58 },
];

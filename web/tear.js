// 拉破：破洞、抽丝、没断的横丝都画在一张展开图上（左半张 = 右腿，右半张 = 左腿；横向绕腿一圈，纵向沿腿往下）
import * as THREE from 'three';
const smooth = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };

export function createTears(length, circAt) {
// R = 剩余纱线，G 变暗 = 松脱起毛的线头，B 变暗 = 抽丝
const MW = 1024, MH = 2048, maskCanvas = document.createElement('canvas'); maskCanvas.width = MW * 2; maskCanvas.height = MH;
const maskCtx = maskCanvas.getContext('2d'); maskCtx.fillStyle = '#fff'; maskCtx.fillRect(0, 0, MW * 2, MH);
const maskTex = new THREE.CanvasTexture(maskCanvas); maskTex.flipY = false; maskTex.generateMipmaps = false; maskTex.minFilter = maskTex.magFilter = THREE.LinearFilter;
const stamp = document.createElement('canvas'); stamp.width = 512; stamp.height = 1024; const sp = stamp.getContext('2d');
let holes = 0;
function tearAt(side, u, s, pullY) {
  const v = 1 - s / length;
  let seed = (Math.floor(u * 9173 + v * 6151) + holes * 97) | 0;
  const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const sx = MW / circAt(side, s), sy = MH / length;
  const rx = (0.009 + 0.006 * rnd()) * sx, ry = (0.015 + 0.010 * rnd() + Math.min(0.012, Math.abs(pullY) * 0.08)) * sy;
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
      // B 变暗 = 线圈脱散：着色器会在这里只留下一格格横丝。越往末端越窄，最后收成一针
      const y = (d) => sg * (root * 0.9 + d), tip = lw * 0.12, xa = x0 + lw * 0.06, xb = x1 - lw * 0.06, xe = xm + lean * len;
      sp.fillStyle = 'rgb(255,255,0)'; sp.beginPath(); sp.moveTo(xa, y(0)); sp.lineTo(xa + lean * len * 0.6, y(len * 0.6)); sp.lineTo(xe - tip, y(len)); sp.lineTo(xe + tip, y(len)); sp.lineTo(xb + lean * len * 0.6, y(len * 0.6)); sp.lineTo(xb, y(0)); sp.fill();
      sp.strokeStyle = 'rgb(255,70,255)'; sp.lineWidth = 0.8;                 // 脱线两侧收紧的纱线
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
function repair() { maskCtx.globalCompositeOperation = 'source-over'; maskCtx.fillStyle = '#fff'; maskCtx.fillRect(0, 0, MW * 2, MH); maskTex.needsUpdate = true; holes = 0; }
return { tearAt, repair, tex: maskTex, texel: new THREE.Vector2(1 / (MW * 2), 1 / MH) };
}

// 蕾丝：花、叶、藤蔓画在一张图上（R 花瓣里的密实绣面，G 沿轮廓的粗线），底下的六角网眼由着色器按实际尺寸算
import * as THREE from 'three';

const TAU = Math.PI * 2;
export function makeLace(seed = 7) {
  const S = 2048, layers = [0, 1].map(() => { const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#000'; g.fillRect(0, 0, S, S); g.lineCap = g.lineJoin = 'round'; return g; }), [fill, line] = layers;
  let q = seed; const rnd = () => { q = (q * 16807) % 2147483647; return (q - 1) / 2147483646; };
  const wrap = (x, y, r, fn) => { for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) if (x + dx > -r && x + dx < S + r && y + dy > -r && y + dy < S + r) for (const g of layers) { g.save(); g.translate(x + dx, y + dy); fn(g, g === line); g.restore(); } };
  const shape = (g, isLine, path, w, dens = 215) => { g.beginPath(); path(g); if (isLine) { g.strokeStyle = '#fff'; g.lineWidth = w; g.stroke(); } else { g.fillStyle = `rgb(${dens},${dens},${dens})`; g.fill(); } };
  const flower = (x, y, r, petals, rot, inner = true) => wrap(x, y, r * 1.3, (g, L) => {
    for (let k = 0; k < petals; k++) { g.save(); g.rotate(rot + k / petals * TAU); const w = r * Math.sin(Math.PI / petals) * 1.12; shape(g, L, (c) => { c.moveTo(0, r * .20); c.bezierCurveTo(w * .75, r * .32, w * 1.12, r * .80, w * .34, r * .97); c.quadraticCurveTo(0, r * .86, -w * .34, r * .97); c.bezierCurveTo(-w * 1.12, r * .80, -w * .75, r * .32, 0, r * .20); }, r * .070);
      // 花瓣中间留一道镂空的脉
      if (L) { g.strokeStyle = '#fff'; g.lineWidth = r * .030; for (const a of [-.22, 0, .22]) { g.beginPath(); g.moveTo(w * a * .5, r * .30); g.lineTo(w * a * 1.9, r * .72); g.stroke(); } } else { g.fillStyle = '#000'; g.beginPath(); g.ellipse(0, r * .52, w * .10, r * .17, 0, 0, TAU); g.fill(); } g.restore(); }
    if (inner) { shape(g, L, (c) => c.arc(0, 0, r * .19, 0, TAU), r * .06, 255); if (!L) { g.fillStyle = '#000'; for (let k = 0; k < 6; k++) { g.beginPath(); g.arc(Math.cos(k * TAU / 6) * r * .10, Math.sin(k * TAU / 6) * r * .10, r * .030, 0, TAU); g.fill(); } } } });
  const leaf = (x, y, r, a) => wrap(x, y, r * 1.2, (g, L) => { g.rotate(a); shape(g, L, (c) => { c.moveTo(0, 0); c.quadraticCurveTo(r * .42, r * .42, 0, r); c.quadraticCurveTo(-r * .42, r * .42, 0, 0); }, r * .085, 190); if (L) { g.strokeStyle = '#fff'; g.lineWidth = r * .045; g.beginPath(); g.moveTo(0, r * .08); g.lineTo(0, r * .86); g.stroke(); } });
  const placed = []; const free = (x, y, r) => placed.every(([a, b, c]) => { let dx = Math.abs(x - a), dy = Math.abs(y - b); dx = Math.min(dx, S - dx); dy = Math.min(dy, S - dy); return Math.hypot(dx, dy) > r + c; });
  const put = (n, r0, r1, gap, fn) => { for (let k = 0, tries = 0; k < n && tries < 9000; tries++) { const x = rnd() * S, y = rnd() * S, r = r0 + (r1 - r0) * rnd(); if (!free(x, y, r * gap)) continue; placed.push([x, y, r * gap]); fn(x, y, r); k++; } };
  // 大花之间用藤蔓相连，藤上长叶
  put(34, 88, 112, 1.22, (x, y, r) => flower(x, y, r, 5 + (rnd() < .4), rnd() * TAU)); const big = placed.slice();
  const vine = (ax, ay, bx, by) => { const mx = (ax + bx) / 2 + (rnd() - .5) * 150, my = (ay + by) / 2 + (rnd() - .5) * 150; wrap(0, 0, S * 2, (g, L) => { if (!L) return; g.strokeStyle = '#fff'; g.lineWidth = 7.5; g.beginPath(); g.moveTo(ax, ay); g.quadraticCurveTo(mx, my, bx, by); g.stroke(); }); for (let t = .3; t < .8; t += .22) { const x = (1 - t) ** 2 * ax + 2 * t * (1 - t) * mx + t * t * bx, y = (1 - t) ** 2 * ay + 2 * t * (1 - t) * my + t * t * by, a = Math.atan2(by - ay, bx - ax); leaf((x + S) % S, (y + S) % S, 44 + 16 * rnd(), a - Math.PI / 2 + (rnd() < .5 ? .95 : -.95)); } };
  big.forEach(([x, y], i) => { const near = big.map(([a, b], j) => { let dx = a - x, dy = b - y; dx -= Math.round(dx / S) * S; dy -= Math.round(dy / S) * S; return [Math.hypot(dx, dy), j, dx, dy]; }).filter((e) => e[1] > i).sort((a, b) => a[0] - b[0]).slice(0, 2); for (const [d, , dx, dy] of near) if (d < 470) { const u = 1 / d; vine(x + dx * u * 80, y + dy * u * 80, x + dx - dx * u * 80, y + dy - dy * u * 80); } });
  put(42, 34, 46, 1.35, (x, y, r) => flower(x, y, r, 5, rnd() * TAU, false)); put(120, 9, 13, 2.6, (x, y, r) => wrap(x, y, r * 2, (g, L) => shape(g, L, (c) => c.arc(0, 0, r, 0, TAU), r * .5, 235)));
  const a = fill.getImageData(0, 0, S, S), b = line.getImageData(0, 0, S, S).data; for (let i = 0; i < b.length; i += 4) { a.data[i + 1] = b[i]; a.data[i + 2] = 0; a.data[i + 3] = 255; }
  fill.putImageData(a, 0, 0); const t = new THREE.CanvasTexture(fill.canvas); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t;
}

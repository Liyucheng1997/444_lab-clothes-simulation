// 平底鞋：几何来自 scripts/build_shoes.py，和脚共用骨架（rig.js）。拼片、车线、网布、帆布、麂皮、绒毛都按静止位置在着色器里画，放多大边缘都是锐的。
import * as THREE from 'three';
import { POSE_GLSL } from './rig.js';

// closed：脚趾被包住，不能单独动；flex：鞋头随脚弯折的程度；lag：拖鞋后跟离脚的程度
export const SHOES = {
  heels: { name: '高跟鞋', colors: [['黑漆皮', 0x0b0b0d], ['裸色', 0xc79a80], ['酒红', 0x4d0a16], ['白', 0xe9e5df]] },
  // 颜色依次是：名字、主料、拼料、鞋底、点缀
  court: { name: '厚底板鞋', closed: true, flex: .86, colors: [['全白', 0xf4f3ef, 0xf4f3ef, 0xf6f5f1, 0xeceae4], ['白绿', 0xf4f3ee, 0xf1efe9, 0xf4f1e8, 0x1f5a45], ['燕麦', 0xf0e9db, 0xd9c8ab, 0xf3ecdc, 0xb08d62], ['白粉', 0xf7f3f1, 0xefc9c8, 0xf8f4f0, 0xe2a4a6], ['黑白', 0x1a1a1c, 0x1a1a1c, 0xf1eee6, 0xf1eee6]] },
  trainer: { name: '德训鞋', closed: true, flex: .92, colors: [['白灰胶', 0xf1eee6, 0xb9b1a4, 0x7a5533, 0x23252a], ['奶白绿', 0xf0ead9, 0xd8ccb2, 0x94683c, 0x1f5b3f], ['黑胶', 0x1c1c1e, 0x3b3835, 0x855a32, 0xf0ece2], ['藏蓝', 0x24324f, 0x5d6b86, 0x7a5533, 0xf0ece2], ['酒红', 0xefe9de, 0xa07c74, 0x7a5533, 0x6d1e2a]] },
  canvas: { name: '帆布鞋', closed: true, flex: .93, colors: [['黑', 0x18181a, 0xf0e8d5, 0xf1e9d6, 0x18181a], ['米白', 0xeee6d5, 0xf3ecdc, 0xf3ecdc, 0x26262a], ['正红', 0x9e1f26, 0xf0e8d5, 0xf1e9d6, 0x18181a], ['藏青', 0x1f2b47, 0xf0e8d5, 0xf1e9d6, 0x18181a], ['橄榄绿', 0x5a5f42, 0xf0e8d5, 0xf1e9d6, 0x18181a]] },
  canvasMule: { name: '帆布半拖', closed: true, flex: .93, lag: .24 },
  boot: { name: '雪地靴', closed: true, flex: .82, colors: [['栗色', 0x8e6040, 0xf0e2c8, 0x634630, 0x9a6d4a], ['黑', 0x222124, 0x57545a, 0x29272a, 0x343236], ['灰', 0x7f7b78, 0xe2ddd6, 0x5d5a58, 0x8d8985], ['沙色', 0xc6a883, 0xf4ead8, 0x9b7f5e, 0xd1b693], ['巧克力', 0x553628, 0xd9c3a8, 0x3d281e, 0x634233]] },
  bootMule: { name: '雪地拖', closed: true, flex: .85, lag: .24 },
  clog: { name: '洞洞鞋', closed: true, flat: true, flex: .88, lag: .14, colors: [['白', 0xf2f0ea, 0xf2f0ea, 0xf2f0ea, 0x26262a], ['骨色', 0xe2d6c2, 0xe2d6c2, 0xe2d6c2, 0x5a4636], ['樱粉', 0xeab7bd, 0xeab7bd, 0xeab7bd, 0xf6eee9], ['薄荷', 0xa9cdbd, 0xa9cdbd, 0xa9cdbd, 0xf3f1ea], ['黑', 0x1c1c1e, 0x1c1c1e, 0x1c1c1e, 0x8b8b90], ['牛油果', 0xa9b97c, 0xa9b97c, 0xa9b97c, 0x1c1c1e]] },
  slide: { name: '凉拖', flex: .95, lag: .42, colors: [['黑', 0x1a1b1d, 0x1a1b1d, 0x222326], ['白', 0xece9e3, 0xece9e3, 0xf0ede7], ['奶咖', 0xb79a7e, 0xb79a7e, 0xc7ad92], ['雾粉', 0xdba9a6, 0xdba9a6, 0xe6bcb8], ['灰蓝', 0x7e93a8, 0x7e93a8, 0x91a5b8]] },
  fluffy: { name: '毛绒拖鞋', flex: .95, lag: .40, fur: 13, colors: [['奶油', 0xf1e4d2, 0xe9d8c2, 0xd9c3a8], ['樱粉', 0xf0bfc2, 0xf3ccce, 0xe5b0b2], ['浅灰', 0xc9c8cb, 0xd4d3d6, 0xb0afb3], ['巧克力', 0x6b4632, 0x7d5640, 0x5a3b2a], ['黑', 0x2a292c, 0x37363a, 0x222124]] },
};
SHOES.canvasMule.colors = SHOES.canvas.colors; SHOES.bootMule.colors = SHOES.boot.colors.map((c, i) => [...c, [0x8c1f26, 0x2f2f33, 0x4b5566, 0x7f9488, 0x40271c][i]]);       // 最后一个：鞋口织带和后跟提扣

const NOISE = `
float h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float h3(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f); return mix(mix(h2(i), h2(i + vec2(1,0)), f.x), mix(h2(i + vec2(0,1)), h2(i + 1.), f.x), f.y); }
float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + 1.), f.x), f.y), f.z); }
vec3 mainC, secC, soleC; float hgt, rgh, occ; vec3 P, NN; vec2 T;          // P：毫米，y 从脚底算起，x 外侧为正
float aaW(float d){ return max(fwidth(d), 1e-4); }
float over(float d){ float w = aaW(d); return smoothstep(-w, w, d); }        // d > 0 的一侧为 1
float band(float d, float half_){ return over(half_ - abs(d)); }
/** 一片叠在上面的皮料：d > 0 是片内。写厚度、压边的阴影，返回覆盖 */
float ply(float d, float thick, inout vec3 col, vec3 c){ float a = over(d); hgt = mix(hgt, 0., a * .85) + thick * smoothstep(-.35, .45, d); occ *= 1. - .30 * smoothstep(-2.0, 0., d) * (1. - a); col = mix(col, c, a); return a; }
/** 车线：离边 d 毫米的一条虚线，针脚压进皮面。run 是沿边的位置 */
void stitch(float d, float run, inout vec3 col, vec3 thread, float w){ float v = smoothstep(.9, .25, aaW(d)), l = smoothstep(w, w * .35, abs(d)), t = smoothstep(.08, .2, abs(fract(run / 2.7) - .5) * 1. ); t = smoothstep(.12, .26, .5 - abs(fract(run / 2.7) - .5)); hgt += (.20 * l * t - .22 * smoothstep(.8, .1, abs(d))) * v; col = mix(col, thread, l * t * mix(.45, .95, v)); }
float leather(vec3 p){ float a = n3(p * 1.7), b = n3(p * 4.1); return .055 * a + .03 * b; }
float L[8]; float run;
float seg(vec2 p, vec2 a, vec2 b){ p -= a; b -= a; return length(p - b * clamp(dot(p, b) / dot(b, b), 0., 1.)); }
/** 皮标上的压印字 WOOL，返回到笔画的距离（毫米） */
float word(vec2 p){ float d = 9.; vec2 q = p + vec2(7.4, 0.); d = min(d, min(min(seg(q, vec2(-2.2, 2.6), vec2(-1.1, -2.6)), seg(q, vec2(-1.1, -2.6), vec2(0., 1.4))), min(seg(q, vec2(0., 1.4), vec2(1.1, -2.6)), seg(q, vec2(1.1, -2.6), vec2(2.2, 2.6)))));
  for (int i = 0; i < 2; i++) { q = p + vec2(2.4 - float(i) * 5.2, 0.); d = min(d, abs(length(q * vec2(1.22, 1.)) - 2.6)); }
  q = p - vec2(7.2, 0.); return min(d, min(seg(q, vec2(-1.2, 2.6), vec2(-1.2, -2.6)), seg(q, vec2(-1.2, -2.6), vec2(1.5, -2.6)))); }
`;
// 每种材料一段：读 P / T / NN / L（烘好的画线距离），写 col、hgt（毫米）、rgh、occ
const DESIGN = {
  canvas: `
    vec3 col = mainC, thread = mix(vec3(.90, .87, .80), mainC * .7, step(.55, mainC.g)); run = T.x + T.y;
    { vec2 g = T * vec2(1.35, 1.35); vec2 f = fract(g), i = floor(g); float ov = mod(i.x + i.y, 2.), wv = mix(sin(f.x * 3.14159) * (.55 + .45 * abs(f.y - .5)), sin(f.y * 3.14159) * (.55 + .45 * abs(f.x - .5)), ov), vis = smoothstep(.55, .2, max(aaW(g.x), aaW(g.y))), slub = n2(vec2(T.x * .15, T.y * 2.2)) + n2(vec2(T.x * 2.2, T.y * .15)) - 1.;
      hgt += .15 * wv * vis; col *= (1. + .16 * slub) * mix(1., .80 + .28 * wv, vis); rgh = .96; }
    stitch(L[1] - 1.4, run, col, thread, .34); stitch(L[1] - 3.9, run, col, thread, .34); hgt += .45 * smoothstep(-.4, .5, L[1]);                      // 后帮压前帮，双线
    { float e = L[5]; float on = step(0., -L[2]); stitch(e - 1.0, run, col, thread, .30); if (L[2] < 0.) stitch(-L[2] - 1.6, run, col, thread, .30); }     // 眼片
    { float d = L[3]; hgt += .5 * smoothstep(-.3, .4, d); stitch(d - 1.2, P.y, col, thread, .30); }
    { float d = L[4]; hgt += .35 * smoothstep(3.6, 3.0, d); stitch(d - 3.9, T.x, col, thread, .30); }                                                    // 鞋口包边
    { float c = L[0], a = over(c); hgt = mix(hgt, 1.0 * smoothstep(-.2, 1.2, c), a); col = mix(col, soleC * (.97 + .04 * n3(P * .5)), a); rgh = mix(rgh, .46, a); float pip = band(c + .3, .85); col = mix(col, uAccent, pip); hgt += .35 * pip; occ *= 1. - .25 * smoothstep(-2.5, -.9, c) * (1. - a); }
    occ *= 1. + min(L[6] + .1, 0.) / 12.;                                                                                                               // 踩塌的后帮：褶子里和贴脚处压暗
    if (L[2] > 0. && L[0] < -2.) discard;`,
  leather: `
    vec3 col = mainC, th = mix(mainC * 1.06, mainC * .8, .5); run = T.x + T.y; rgh = .50; float grain = leather(P); vec3 suede = secC * (1. + .20 * (n3(P * vec3(.3, .2, .3)) - .5) + .12 * (n3(P * 2.8) - .5));
    if (uKind == 1) {
      { vec2 g = vec2(P.x - 6., P.z - 151.) / 5.4; g.x += .5 * mod(floor(g.y + .5), 2.); vec2 f = fract(g + .5) - .5; float r = length(f) * 5.4; if (L[0] > 4.) { float h = smoothstep(1.05, .7, r); hgt -= .7 * h; occ *= 1. - .75 * h; } }                      // 透气孔
      float v = 1. - over(L[0]);
      ply(min(L[1], -L[0]), .75, col, mainC); stitch(min(L[1], -L[0]) - 1.5, run, col, th, .28); if (L[1] > 0.) stitch(-L[0] - 3.6, run, col, th, .28);
      ply(L[6], .7, col, uAccent); stitch(L[6] - 1.2, run, col, uAccent * .82, .26);                                                                     // 侧面飘带
      ply(L[4], .75, col, secC); stitch(L[4] - 1.5, run, col, secC * .86, .28); ply(L[5], .75, col, uAccent); stitch(L[5] - 1.4, run, col, uAccent * .84, .26);
      ply(L[3], .8, col, mainC); stitch(L[3] - 1.5, run, col, th, .28); stitch(L[3] - 3.6, run, col, th, .28);
      float cl = smoothstep(17., 15.5, L[7]); hgt -= .5 * band(L[7] - 10.5, .5) * step(P.z, 40.); if (L[2] > 0.) discard;
    } else {
      { float t = ply(min(L[1], -L[3]), .7, col, suede); stitch(min(L[1], -L[3]) - 1.3, run, col, secC * .78, .28); rgh = mix(rgh, .95, t); for (int i = 0; i < 3; i++) { float q = length(vec2(P.z - 47. + float(i) * 1.2, P.y - 26. - float(i) * 6.5)); hgt -= .8 * smoothstep(1.3, .8, q); occ *= 1. - .8 * smoothstep(1.2, .7, q); } }      // 麂皮侧片与三个透气孔
      float h = over(L[4]); ply(L[4], .7, col, uAccent); stitch(L[4] - 1.4, run, col, uAccent * 1.25 + .04, .26);
      ply(L[3], .75, col, mainC); stitch(L[3] - 1.4, run, col, th, .26);
      float t = ply(L[0], .85, col, suede); stitch(L[0] - 1.3, run, col, secC * .78, .28); stitch(L[0] - 3.2, run, col, secC * .78, .28); rgh = mix(rgh, .95, t); grain = mix(grain, .10 * n3(P * 3.2), t);
      if (L[2] > 0.) discard;
    }
    hgt += grain; col *= .985 + .03 * n3(P * .35);
    for (int i = 0; i < 16; i++) { float d = length(P - uEye[i]); if (d < 3.) { hgt -= .8 * smoothstep(1.7, 1.1, d); occ *= 1. - .8 * smoothstep(1.6, .9, d); } }`,
  suede: `
    vec3 col = mainC; run = T.x + T.y; float nap = n3(P * vec3(.10, .07, .10)) * .55 + n3(P * vec3(.35, .25, .35)) * .45 - .5, grain = n3(P * 3.4) - .5, brush = n3(vec3(P.x * .05, P.y * .3, P.z * .05) + 4.) - .5;
    col *= 1. + .34 * nap + .16 * brush + .12 * grain * smoothstep(.6, .15, aaW(P.y)); rgh = .98; hgt += .07 * grain;
    vec3 thread = mix(mainC * 1.35 + .03, vec3(.75, .6, .42), .25);
    #define PIPE(d) { float q = d; float b = sqrt(max(0., 1. - (q * q) / 3.6)); hgt += 1.5 * b; float w = band(abs(q) - 2.0, .3); hgt -= .5 * smoothstep(.9, 0., abs(abs(q) - 2.2)); occ *= 1. - .28 * smoothstep(1.3, .1, abs(abs(q) - 2.5)); float z = smoothstep(.15, .3, .5 - abs(fract(run / 3.4) - .5)); col = mix(col, thread, smoothstep(1.0, .5, abs(abs(q) - .9)) * z * .75 * smoothstep(1., .3, aaW(q))); }
    if (uKind == 5) { if (L[1] > -4.) PIPE(L[1]) if (L[1] > 1.6) PIPE(L[0]) if (L[1] < -1.5) { hgt += .6 * smoothstep(-.4, .5, L[2]); occ *= 1. - .22 * smoothstep(-1.6, 0., L[2]) * step(L[2], 0.); stitch(L[2] - 1.4, run, col, thread, .3); }
      float b = L[3]; float t = over(8.5 - b); col = mix(col, uAccent * (1. + .2 * nap), t); hgt += .7 * smoothstep(9., 8., b); stitch(b - 7.3, T.x, col, thread, .3); }
    else { float b = L[1], braid = over(11.5 - b); if (braid < 1.) PIPE(-(L[0] - 2.))                                                                    // 中缝滚边
      if (braid > 0.) {                                                                                                                                 // 鞋口织带：深底上两道锯齿线，上下两条锁边
        float u = atan(L[3], L[2]) / 3.14159, zig = abs(fract(u) - .5) * 4. - 1., m = (b - 5.8) / 3.0, w = aaW(m), rib = .5 + .5 * sin(b * 5.2); vec3 q = uTrim * (.86 + .2 * rib), cr = vec3(.86, .80, .68);
        float a1 = smoothstep(.42 + w, .42 - w, abs(m - zig * .62 + .34)), a2 = smoothstep(.20 + w, .20 - w, abs(m - zig * .62 - .52)), tw = .80 + .26 * smoothstep(.1, .5, abs(fract(u * 9.) - .5));
        q = mix(q, mix(uTrim * .45, cr, .35) * tw, a2); q = mix(q, cr * tw, a1); hgt += (.45 * max(a1, a2) + .12 * rib + .35) * braid;
        float e = min(abs(b - 1.0), abs(b - 10.6)), ed = smoothstep(.95, .6, e); q = mix(q, mix(uTrim * .5, cr, .55) * (.7 + .4 * smoothstep(.12, .4, abs(fract(u * 5. + b * .35) - .5))), ed); hgt += .5 * ed * braid;
        col = mix(col, q, braid); occ *= 1. - .3 * smoothstep(13.5, 11.5, b) * (1. - braid); } }
    if (uKind == 5 && P.z < -20.) {                                                                                                                     // 后跟皮标：缝上去的一小块，压印
      vec2 g = vec2(-P.x * uSide, P.y - 27.); vec2 e = vec2(12.5, 7.6) - abs(g); float d = min(min(e.x, e.y), (e.x + e.y - 1.6) * .7071); vec3 tan_ = mix(vec3(.62, .43, .27), mainC, .25); float t = ply(d, .8, col, tan_ * (.94 + .12 * n3(P * .9))); rgh = mix(rgh, .62, t); stitch(d - 1.3, abs(e.x) < abs(e.y) ? g.y : g.x, col, tan_ * 1.5, .26); float w = word(g) ; hgt -= .45 * smoothstep(.75, .35, w) * t; col *= 1. - .55 * smoothstep(.75, .4, w) * t; }`,
  // 后跟提扣：雪地靴是同料麂皮，雪地拖是织带
  tab: `vec3 col; float e = uStrap.y - abs(T.x); if (uKind == 5) { float nap = n3(P * vec3(.35, .25, .35)) - .5; col = mainC * (1. + .25 * nap); rgh = .98; hgt += .07 * n3(P * 3.4); stitch(e - 1.4, T.y, col, mix(mainC * 1.35 + .03, vec3(.75, .6, .42), .25), .28); }
    else { vec2 g = vec2(T.x * 1.1, T.y * .9); float h = abs(fract(g.x) - .5), v = smoothstep(.8, .3, aaW(g.x)), tw = abs(fract(g.y + h * (mod(floor(g.x), 2.) < 1. ? 1. : -1.)) - .5) * 2.; col = uTrim * (1.05 - .30 * v * (1. - tw)); hgt += .22 * tw * v - .3 * smoothstep(.3, .5, h) * v; rgh = .86; hgt += .3 * smoothstep(1.5, .9, e); }
    { float q = min(abs(T.y - 8.), 9.); stitch(q, T.x, col, uKind == 5 ? mainC * 1.4 : uTrim * 1.5 + .02, .3); }`,
  // 洞洞鞋是带贴图的扫描模型：取贴图明暗再染色；铆钉不是绿的，单独上色
  clog: `vec3 t = texture2D(uMap, vS).rgb; float lum = dot(t, vec3(.2126, .7152, .0722)), body = smoothstep(.015, .05, t.g - t.b); vec3 col = mix(uAccent * (.75 + .25 * smoothstep(.0, .4, lum)), mainC * mix(.50, 1.05, smoothstep(.10, .50, lum)), body); rgh = mix(.38, .58, body); hgt += .03 * n3(P * 2.4);`,
  metal: `vec3 col = vec3(.78, .78, .80); rgh = .28;`,
  lining: `vec3 col = secC; rgh = 1.; if (uKind == 1 || uKind == 7) { if (L[2] > 0.) discard; col = mix(mainC, vec3(.86, .85, .82), .5); hgt += .12 * n2(T * 2.2); } else if (uKind == 2) { if (L[2] > 0. && L[0] < -2.) discard; col = vec3(.80, .70, .55) * (.9 + .15 * n2(T * 2.)); hgt += .1 * n2(T * 3.); } else { float w = n3(P * .55) * .55 + n3(P * 1.3) * .45; hgt += 1.8 * w; col *= .72 + .46 * w; } occ *= mix(.34, 1., smoothstep(34., 2., T.y));`,
  tongue: `vec3 col = mainC; rgh = .9; if (uKind == 2) { vec2 g = T * 1.35; vec2 f = fract(g) - .5; float w = smoothstep(.5, .1, length(f)) * smoothstep(.55, .2, max(aaW(g.x), aaW(g.y))); hgt += .14 * w; col *= .92 + .12 * w; } else { rgh = .55; hgt += leather(P); float e = abs(T.x); hgt -= .4 * band(e - 13., .5); stitch(e - 13., T.y, col, mainC * .85, .26); }`,
  lace: `vec3 col = uKind == 2 ? vec3(.92, .89, .82) : mix(vec3(.95, .945, .93), mainC, step(mainC.g, .2)); rgh = .9; { float a = T.x * 30., b = T.y * 1.15; float c = abs(fract(a + b) - .5) + abs(fract(a - b) - .5), v = smoothstep(.7, .25, aaW(b)); hgt += .16 * c * v; col *= mix(.95, .80 + .24 * c, v); }`,
  cup: `vec3 col = soleC; rgh = .55; { float y = P.y, top = 11.; hgt += .03 * n3(P * 1.8); hgt -= .55 * band(y - 7.6, .45); stitch(y - 7.6, T.x, col, soleC * .86, .3);
      float r = abs(fract(T.x / 4.2) - .5) * 4.2; float ends = max(smoothstep(118., 126., P.z), smoothstep(6., -2., P.z)); hgt -= .75 * smoothstep(.75, .35, r) * step(y, -7.) * step(-19., y) * ends; hgt -= .4 * band(y + 6., .4); }`,
  gum: `vec3 col = soleC * (.96 + .07 * n3(P * .4)); rgh = .52; { float y = P.y; hgt -= .5 * band(y - 4.6, .4); stitch(y - 4.6, T.x, col, soleC * 1.35 + .03, .3); vec2 g = vec2(T.x / 1.9, y / 1.9); vec2 f = abs(fract(vec2(g.x + g.y, g.x - g.y)) - .5); float v = smoothstep(.9, .3, aaW(g.x)); hgt += .30 * smoothstep(.08, .4, min(f.x, f.y)) * step(y, 2.2) * v; }`,
  foxing: `vec3 col = soleC * (.975 + .04 * n3(P * .3)); rgh = .50; { float y = P.y, bump_ = smoothstep(116., 118., P.z); hgt += .03 * n3(P * 1.6);
      float up = band(y - 10.6, .75), lo = band(y + 9.2, 1.5); col = mix(col, uAccent, max(up, lo) * (1. - bump_ * (1. - lo))); hgt += .35 * max(up, lo) - .3 * band(y - 3.4, .35) * (1. - bump_);
      if (P.z > 116.) { vec2 g = vec2(T.x, y) / 2.5; vec2 f = abs(fract(vec2(g.x + g.y, g.x - g.y)) - .5); hgt += .55 * smoothstep(.06, .4, min(f.x, f.y)) * smoothstep(-4.5, -3.5, y) * smoothstep(11.5, 10.5, y) * smoothstep(.9, .3, aaW(g.x)); hgt -= .4 * band(y - 12.2, .4) + .4 * band(y + 5., .4); }
      if (P.z < -44. && abs(P.x) < 9. && y > -6. && y < 12.) { float b = min(9. - abs(P.x), min(y + 6., 12. - y)); col = mix(col, uAccent, over(b)); hgt += .5 * smoothstep(0., .8, b); col = mix(col, soleC, band(b - 1.6, .3)); } }`,
  eva: `vec3 col = soleC; rgh = .82; { col *= .96 + .08 * n3(P * 1.3); hgt += .05 * n3(P * 2.); hgt -= .45 * band(P.y + 7.5, .4); }`,
  wrap: `vec3 col = uAccent * (1. + .26 * (n3(P * vec3(.14, .2, .14)) - .5) + .1 * (n3(P * 3.2) - .5)); rgh = .97; hgt += .07 * n3(P * 3.2); stitch(P.y - 10.2, T.x, col, uAccent * 1.4 + .03, .3);`,
  slide: `vec3 col = uKind == 3 ? mainC : soleC; rgh = .80; hgt += .05 * n3(P * 2.4) + .025 * n3(P * 6.);
    if (uKind == 3) { float on = vS.x, bed = vS.y, s = abs(T.x) / 70., m = min(P.z - 80. + 13. * s * s, 130. - 19. * s * s - P.z), v = smoothstep(.9, .35, aaW(T.x));                   // 一体发泡：鞋面一道道细棱，鞋垫有防滑点
      float rb = smoothstep(8., 10.5, m) * smoothstep(66., 58., abs(T.x)) * smoothstep(.5, .9, on), c = (fract(T.x / 4.6) - .5) * 4.6; hgt += 1.05 * rb * v * sqrt(max(0., 1. - c * c / 4.9)); occ *= 1. - .34 * rb * v * smoothstep(1.5, 2.3, abs(c));
      vec2 g = P.xz / 4.4; g.x += .5 * mod(floor(g.y), 2.); float dt = length(fract(g) - .5); hgt += .75 * bed * smoothstep(.36, .16, dt); occ *= 1. - .16 * bed * smoothstep(.30, .5, dt);
      float side = (1. - bed) * (1. - on) * smoothstep(.75, .4, abs(NN.y)); hgt -= .8 * side * (band(P.y + 7., .55) + band(P.y + 19.5, .55)); occ *= 1. - .35 * side * (band(P.y + 7., .55) + band(P.y + 19.5, .55)); }`,
  bed: `vec3 col = mix(soleC, mainC, .5); rgh = .82; if (uKind == 2) { col = vec3(.80, .70, .55); hgt += .1 * n2(P.xz * 2.4); rgh = .95; } else if (uKind == 8) { col = mainC * .95; vec2 g = P.xz / 5.; g.x += .5 * mod(floor(g.y), 2.); hgt += .8 * smoothstep(.36, .14, length(fract(g) - .5)); rgh = .66; } else { vec2 g = vec2(P.x * .5 + .25 * mod(floor(P.z / 2.31), 2.) * 2., P.z / 2.31); vec2 f = fract(g) - .5; if (uKind == 3) { hgt += .55 * smoothstep(.42, .2, length(f)); col *= .9 + .12 * smoothstep(.42, .2, length(f)); } else { float w = n3(P * .5) * .6 + n3(P * 1.4) * .4; hgt += 1.6 * w; col = secC * (.72 + .5 * w); rgh = 1.; } }`,
  plush: `vec3 col = secC * .55; rgh = 1.; occ *= .7;`,
  tread: `vec3 col = soleC * .8; rgh = .8;`,
};
const BAKED = ['canvas', 'leather', 'suede', 'lining'];
const KIND = { court: 1, canvas: 2, canvasMule: 2, slide: 3, fluffy: 4, boot: 5, bootMule: 6, trainer: 7, clog: 8 };
const GROUND = ['cup', 'gum', 'foxing', 'eva', 'slide', 'tread', 'clog'];

export async function createShoes({ rig, stage, group, mats, feet }) {
  const [J, buf] = await Promise.all([fetch('data/shoes.json').then((r) => r.json()), fetch('data/shoes.bin.gz').then((r) => new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())]);
  const T = { f: Float32Array, H: Uint16Array, B: Uint8Array, h: Int16Array, b: Int8Array }, get = ([o, n, t]) => new T[t](buf, o, n), FL = rig.floor, v = (value) => ({ value }), scaled = (a, k) => Float32Array.from(get(a), (x) => x / k);
  const colors = {}, sets = {};
  const flip = (a) => { const b = a.slice(); for (let i = 0; i < b.length; i += 3) b[i] = -b[i]; return b; };

  function textures(id) {                                                       // 拼片线的距离贴图：左右首尾相接
    const m = J.meta[id]?.tex; if (!m) return {}; const [w, h, ...parts] = m, make = (p) => { const t = new THREE.DataTexture(get(p).slice(), w, h, THREE.RGBAFormat); t.wrapS = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
    const a = make(parts[0]); return { uLa: v(a), uLb: v(parts[1] ? make(parts[1]) : a) };
  }
  let clogTex = null;
  function clogMaps() {                                                        // 洞洞鞋的贴图
    if (!clogTex) { const l = new THREE.TextureLoader(), t = (n, srgb) => { const x = l.load('data/' + n); x.flipY = false; x.anisotropy = 8; if (srgb) x.colorSpace = THREE.SRGBColorSpace; return x; }; clogTex = { uMap: v(t('clog_color.webp', true)), uBumpN: v(t('clog_normal.webp')) }; }
    return clogTex;
  }
  function uniforms(id, k) {
    const c = colors[id] ??= { uMain: v(new THREE.Color()), uSec: v(new THREE.Color()), uSoleC: v(new THREE.Color()), uAccent: v(new THREE.Color()), uTrim: v(new THREE.Color()), ...textures(id) }, m = J.meta[id] ?? {};
    const eye = Array.from({ length: 16 }, (_, i) => new THREE.Vector3(...(m.eyes?.[i] ?? [999, 999, 999])));
    return { ...rig.legs[k].footUniforms, ...c, ...(id === 'clog' ? clogMaps() : {}), uSide: v(rig.legs[k].s), uKind: v(KIND[id]), uEye: v(eye), uStrap: v(new THREE.Vector2(...(m.strap ?? [0, 0]).map((q) => q * 1000))),
      uBot: v(20), uBase: v(FL) };
  }
  const VERT = `#define FOOT
    ${POSE_GLSL}
    uniform float uSide, uBase; attribute vec2 aSt; varying vec3 vP, vNr; varying vec2 vT, vS;
`;
  function material(id, mat, k) {
    const thin = ['canvas', 'leather', 'suede'].includes(mat), shiny = { leather: .75, cup: .7, gum: .6, foxing: .65, clog: .6, metal: 1, slide: .45 }[mat] ?? .25;
    const m = new THREE.MeshPhysicalMaterial({ roughness: 1, metalness: mat === 'metal' ? .9 : 0, side: thin ? THREE.DoubleSide : THREE.FrontSide, envMapIntensity: .8, specularIntensity: shiny });
    if (mat === 'suede' || mat === 'wrap' || mat === 'tab') { Object.assign(m, { sheen: .55, sheenRoughness: .55 }); m.sheenColor.setHex(0xa08a78); }
    const u = uniforms(id, k), baked = BAKED.includes(mat) && !!u.uLa;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader = VERT + s.vertexShader.replace('#include <beginnormal_vertex>', 'poseInit(); vec3 objectNormal = poseDir(normal); vP = vec3(position.x * uSide, position.y - uBase, position.z) * 1000.; vNr = vec3(normal.x * uSide, normal.yz); vT = uv * 1000.; vS = aSt;').replace('#include <begin_vertex>', 'vec3 transformed = posePoint(position);');
      s.fragmentShader = `uniform vec3 uMain, uSec, uSoleC, uAccent, uTrim, uEye[16]; uniform sampler2D uLa, uLb, uMap, uBumpN; uniform vec2 uStrap; uniform float uBot, uSide; uniform int uKind; varying vec3 vP, vNr; varying vec2 vT, vS;\n${NOISE}\n` + s.fragmentShader
        .replace('#include <color_fragment>', `mainC = uMain; secC = uSec; soleC = uSoleC; hgt = 0.; rgh = .8; occ = 1.; P = vP; NN = normalize(vNr); T = vT;\n${baked ? 'vec4 qa = texture2D(uLa, vS) * 24. - 12., qb = texture2D(uLb, vS) * 24. - 12.; for (int i = 0; i < 4; i++) { L[i] = qa[i]; L[i + 4] = qb[i]; }' : ''}\n${DESIGN[mat]}\n occ *= mix(.55, 1., smoothstep(-uBot - 2., 16., P.y)); diffuseColor.rgb = col * occ;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rgh;')
        .replace('#include <normal_fragment_maps>', `${mat === 'clog' ? 'vec3 mn = texture2D(uBumpN, vS).xyz * 2. - 1.; { vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(vS), s1 = dFdy(vS); vec3 a1 = cross(q1, normal), a0 = cross(normal, q0), tt = a1 * s0.x + a0 * s1.x, bb = a1 * s0.y + a0 * s1.y; float dd = max(dot(tt, tt), dot(bb, bb)), sc = dd < 1e-24 ? 0. : inversesqrt(dd); mn.xy *= 1. - smoothstep(-46., -52., P.z) * smoothstep(36., 40., P.y) * smoothstep(36., 30., abs(P.x - 5.)); normal = normalize(tt * (mn.x * sc) + bb * (mn.y * sc) + normal * max(mn.z, .2)); }' : ''}{ vec3 pv = -vViewPosition, dx = dFdx(pv), dy = dFdy(pv), r1 = cross(dy, normal), r2 = cross(normal, dx); float det = dot(dx, r1), hh = hgt * .001; vec3 gr = sign(det) * (dFdx(hh) * r1 + dFdy(hh) * r2); float lim = abs(det) * 1.3 / max(length(gr), 1e-12); if (abs(det) > 1e-20) normal = normalize(abs(det) * normal - gr * min(1., lim)); }`);
    };
    m.customProgramCacheKey = () => 'shoe-' + mat; return m;
  }
  // 绒毛：同一张面往外叠二十几层，每层只留下一根根毛的截面
  const SHELLS = 26;
  function furMaterial(id, k) {
    const m = new THREE.MeshPhysicalMaterial({ roughness: 1, side: THREE.DoubleSide, envMapIntensity: .8, specularIntensity: .15, sheen: .6, sheenRoughness: .7 }), u = { ...uniforms(id, k), uFur: v(SHOES[id].fur / 1000) };
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader = VERT + 'attribute float aShell; uniform float uFur; varying float vF, vLen;\n' + s.vertexShader.replace('#include <beginnormal_vertex>', 'poseInit(); vec3 objectNormal = poseDir(normal); vP = vec3(position.x * uSide, position.y - uBase, position.z) * 1000.; vNr = normal; vT = uv * 1000.; vF = aShell; vLen = aSt.x;')
        .replace('#include <begin_vertex>', `vec3 transformed = posePoint(position); { vec3 c = sin(vP * vec3(.21, .17, .19) + vec3(0., 2., 4.)) + .6 * sin(vP.zxy * .47); vec3 d = normalize(objectNormal + .42 * aShell * (c * .5 + vec3(0., -.75, 0.))); transformed += d * uFur * aShell * aSt.x; transformed.y = max(transformed.y, uFloorY + .0008); }`);
      s.fragmentShader = `uniform vec3 uMain, uSec, uSoleC, uAccent, uTrim, uEye[16]; uniform int uKind; varying vec3 vP, vNr; varying vec2 vT; varying float vF, vLen;\n${NOISE}\n` + s.fragmentShader
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal), nonPerturbedNormal = normal; float faceDirection = 1.;')                      // 毛尖背对镜头时不翻法线，否则边缘会出黑点
        .replace('#include <color_fragment>', `vec3 fc = uKind == 4 ? uMain : uSec; vec2 q = vT + vLen * vF * 5. * (vec2(n2(vT * .16), n2(vT * .16 + 7.)) - .5); vec2 g = q * 1.7 + vLen * vF * 2.6 * (vec2(n2(q * .42 + 3.), n2(q * .42 + 11.)) - .5) + vLen * .5 * vec2(sin(vF * 7. + 6. * n2(q * .5)), cos(vF * 7. + 6. * n2(q * .5 + 9.)));      // 羊羔绒：一撮一撮往里卷
          vec2 c = floor(g), f = fract(g) - .5 - (vec2(h2(c), h2(c + 9.)) - .5) * .5; float clump = n2(q * .34 + 5.) * .65 + n2(q * .75 + 2.) * .35, len = (.80 + .20 * h2(c + 31.)) * (.62 + .46 * clump);
          float rad = .56 * pow(max(0., 1. - vF / len), .38), px = max(fwidth(g.x), fwidth(g.y)); if (vF > .02 && (vF > len || length(f) > mix(rad, .5 * step(.42 * vF, rad), smoothstep(.7, 1.8, px)))) discard;
          float dp = clamp(vF / (.62 + .46 * clump), 0., 1.); diffuseColor.rgb = pow(fc, vec3(1.6 - .6 * dp)) * mix(.34, 1.10, dp) * (.93 + .14 * h2(c + 3.)) * (.82 + .30 * clump);`);
    };
    m.customProgramCacheKey = () => 'shoe-fur'; return m;
  }
  function build(id) {
    const all = { groups: [], contact: null };
    for (const L of rig.legs) {
      const g = new THREE.Group(), mirror = L.s < 0; g.visible = false; group.add(g); all.groups.push(g);
      for (const p of J.shoes[id]) {
        const fur = p.mat === 'fur', b = fur ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry(), ix = get(p.index).slice(); if (mirror) for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]];
        const set = (n, a, s, norm) => b.setAttribute(n, new THREE.BufferAttribute(a, s, !!norm)), pos = scaled(p.pos, 1e5), nrm = get(p.nrm), n = pos.length / 3;
        set('position', mirror ? flip(pos) : pos, 3); set('normal', mirror ? flip(nrm) : nrm, 3, true); set('uv', scaled(p.uv, 5e4), 2); set('aPhi', get(p.phi), 1, true); set('aSt', p.st ? get(p.st) : new Uint16Array(n * 2), 2, true); set('aJoint', get(p.joint), 4); set('aWeight', get(p.weight), 4, true); b.setIndex(new THREE.BufferAttribute(ix, 1));
        if (fur) { b.instanceCount = SHELLS; b.setAttribute('aShell', new THREE.InstancedBufferAttribute(new Float32Array(SHELLS).map((_, i) => i / (SHELLS - 1)), 1)); }
        const mesh = new THREE.Mesh(b, fur ? furMaterial(id, L.k) : material(id, p.mat, L.k)); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = !fur; mesh.customDepthMaterial = mats.footDepth(L.k); g.add(mesh);
        if (GROUND.includes(p.mat)) stage.contact.add(mesh, mats.footUnder(L.k));
      }
    }
    // 贴地计算用鞋底的点
    const part = J.shoes[id].find((p) => ['cup', 'gum', 'foxing', 'eva', 'slide', 'clog'].includes(p.mat)); all.contact = { pos: scaled(part.pos, 1e5), phi: scaled(part.phi, 255), joint: get(part.joint), weight: get(part.weight) };
    return all;
  }
  // 藏在鞋里的皮肤和袜面不画
  for (const f of feet) for (const [mesh, key] of [[f.mesh, 'skin'], [f.fabric, 'hose']]) f.hide = { ...(f.hide ?? {}), [key]: { mesh, map: J.hide[key] } };
  let current = null; setTimeout(clogMaps, 1200);                              // 趁空闲先把洞洞鞋的贴图取来，第一次换上时不会闪
  return {
    holes: J.meta.clog.holes,
    show(id) {
      if (current) for (const g of sets[current].groups) g.visible = false;
      current = J.shoes[id] ? id : null;
      if (current) { sets[id] ??= build(id); for (const g of sets[id].groups) g.visible = true; }
      for (const f of feet) for (const { mesh, map } of Object.values(f.hide)) { const a = mesh.geometry.attributes.aHide; if (current) a.array.set(get(map[id])); else a.array.fill(0); a.needsUpdate = true; }
      rig.wearShoe(current ? { ...SHOES[id], data: sets[id].contact, mtp: J.mtp } : null);
    },
    color(id, [, a, b = a, c = b, d = b, e = d]) {
      uniforms(id, 0); const q = colors[id]; q.uMain.value.setHex(a); q.uSec.value.setHex(b); q.uSoleC.value.setHex(c); q.uAccent.value.setHex(d); q.uTrim.value.setHex(e);
    },
  };
}

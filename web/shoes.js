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
  maryjane: { name: '玛丽珍鞋', closed: true, flex: .90, bot: 21, gloss: 1, colors: [['黑漆皮', 0x0f0f11, 0xcbb79c, 0x141416, 0xc9c9cc], ['酒红', 0x530e1c, 0xcbb79c, 0x1a1214, 0xc9a866], ['奶白', 0xefe9de, 0xe2d3bd, 0xe8dfd0, 0xc9a866], ['樱粉', 0xe6b3b8, 0xf0dcd2, 0xead9cd, 0xc9c9cc], ['墨绿', 0x173527, 0xcbb79c, 0x141416, 0xc9a866]] },
  ballet: { name: '芭蕾鞋', closed: true, flex: .97, bot: 9, colors: [['米拼黑', 0xdcc6a6, 0xeadcc6, 0x2b2422, 0x141415], ['黑', 0x19191b, 0xcbb79c, 0x201d1d, 0x19191b], ['裸粉', 0xe7bfb4, 0xf0ded2, 0xb38a72, 0xe7bfb4], ['正红', 0xa5161f, 0xe2cdb4, 0x2b2422, 0xa5161f], ['银', 0xb9b8ba, 0xe6e0d6, 0x4c4846, 0x1a1a1c]] },
  loafer: { name: '乐福鞋', closed: true, flex: .84, bot: 23, colors: [['黑', 0x161618, 0xbfa583, 0x161617, 0x161618], ['酒红', 0x4a121a, 0xbfa583, 0x1b1516, 0x4a121a], ['栗棕', 0x6d4124, 0xd0b48e, 0x2c1f18, 0x6d4124], ['米白', 0xe9e1d0, 0xe6d6bd, 0xdccfb8, 0xe9e1d0], ['黑白', 0xeeeae1, 0xbfa583, 0x161617, 0x18181a]] },
  docs: { name: '马丁靴', closed: true, flex: .80, bot: 25, colors: [['黑', 0x151517, 0x8a6f52, 0x1c1a19, 0xd8b23c], ['樱桃红', 0x5a1118, 0x8a6f52, 0x241a18, 0xd8b23c], ['奶白', 0xece5d6, 0xd9c7ab, 0xe6dcc6, 0xcbb48c], ['深棕', 0x4b2f1f, 0xb49672, 0x2a1d16, 0xd8b23c], ['墨绿', 0x1f3a2c, 0x8a6f52, 0x1c1a19, 0xd8b23c]] },
  chelsea: { name: '切尔西靴', closed: true, flex: .82, bot: 23, colors: [['黑', 0x18181a, 0x9a7f60, 0x171718, 0x222224], ['深棕', 0x4d3020, 0xb49672, 0x241a15, 0x2b1d15], ['沙色麂皮', 0xb3946d, 0xd9c7ab, 0xc9ab84, 0x5b4732], ['灰', 0x6d6a69, 0xb9b0a4, 0x2a292a, 0x2c2b2d], ['奶白', 0xe8dfce, 0xd9c7ab, 0xdfd3bd, 0xc8b89e]] },
  canvasMule: { name: '帆布半拖', closed: true, flex: .93, lag: .24 },
  boot: { name: '雪地靴', closed: true, flex: .82, colors: [['栗色', 0x8e6040, 0xf0e2c8, 0x634630, 0x9a6d4a], ['黑', 0x222124, 0x57545a, 0x29272a, 0x343236], ['灰', 0x7f7b78, 0xe2ddd6, 0x5d5a58, 0x8d8985], ['沙色', 0xc6a883, 0xf4ead8, 0x9b7f5e, 0xd1b693], ['巧克力', 0x553628, 0xd9c3a8, 0x3d281e, 0x634233]] },
  bootMule: { name: '雪地拖', closed: true, flex: .72, lag: .12, fur: 13 },
  clog: { name: '洞洞鞋', closed: true, flat: true, flex: .88, lag: .14, colors: [['白', 0xf2f0ea, 0xf2f0ea, 0xf2f0ea, 0x26262a], ['骨色', 0xe2d6c2, 0xe2d6c2, 0xe2d6c2, 0x5a4636], ['樱粉', 0xeab7bd, 0xeab7bd, 0xeab7bd, 0xf6eee9], ['薄荷', 0xa9cdbd, 0xa9cdbd, 0xa9cdbd, 0xf3f1ea], ['黑', 0x1c1c1e, 0x1c1c1e, 0x1c1c1e, 0x8b8b90], ['牛油果', 0xa9b97c, 0xa9b97c, 0xa9b97c, 0x1c1c1e]] },
  // 依次是：带子、鞋垫、鞋底
  flip: { name: '人字拖', thong: true, flex: .95, lag: .46, bot: 17, colors: [['黑', 0x1b1c1e, 0x232427, 0x1b1c1e, 0xb9babd], ['海蓝', 0x1d3f74, 0xeceae4, 0x1d3f74, 0xf2f0ea], ['玫红', 0xc8406a, 0xf3c9d2, 0xc8406a, 0xfaf0f0], ['薄荷', 0x4fa58e, 0xeceae2, 0x4fa58e, 0xf4f2ec], ['沙金', 0xb08d5c, 0xe6d6bb, 0xc4a77c, 0xf0e4cc]] },
  flipFur: { name: '棉人字拖', thong: true, flex: .92, lag: .36, fur: 8, bot: 30, colors: [['燕麦', 0xe9dcc6, 0xefe5d4, 0xcdb595], ['焦糖', 0xa8703f, 0xeadcc4, 0x7d5434], ['浅灰', 0xb9b8bb, 0xdedde0, 0x8d8c90], ['豆沙粉', 0xd79c9b, 0xf0d5d2, 0xc08585], ['黑', 0x2b2a2d, 0x3a393d, 0x1f1f21]] },
  // 皮带、鞋垫、软木、外底
  cork: { name: '软木拖', flex: .72, lag: .30, bot: 24, colors: [['棕油皮', 0x6b4226, 0xb99c7a, 0xa9794c, 0x3a2a20], ['黑', 0x1d1c1e, 0xb39a7c, 0xa9794c, 0x1e1d1f], ['白', 0xece8e0, 0xcdb799, 0xb0855a, 0xe9e4da], ['沙灰麂皮', 0x9c8a78, 0xc0a88a, 0xa9794c, 0x4a3c32], ['军绿', 0x4e553c, 0xb99c7a, 0xa9794c, 0x2b2722]] },
  strappy: { name: '绑带凉鞋', flex: .94, bot: 15, colors: [['黑', 0x19191b, 0x2a292b, 0x2a2523, 0xcaa565], ['焦糖', 0x9a5f34, 0xc49a6e, 0x6e4629, 0xcaa565], ['奶白', 0xefe8dc, 0xe6d6bf, 0xc6a57e, 0xcaa565], ['裸粉', 0xdcaea0, 0xe8c9bb, 0xc39a80, 0xcaa565], ['酒红', 0x5e1622, 0x8a5a50, 0x3a1c1a, 0xcaa565]] },
  slide: { name: '凉拖', flex: .95, lag: .42, colors: [['黑', 0x1a1b1d, 0x1a1b1d, 0x222326], ['白', 0xece9e3, 0xece9e3, 0xf0ede7], ['奶咖', 0xb79a7e, 0xb79a7e, 0xc7ad92], ['雾粉', 0xdba9a6, 0xdba9a6, 0xe6bcb8], ['灰蓝', 0x7e93a8, 0x7e93a8, 0x91a5b8]] },
  fluffy: { name: '毛绒拖鞋', flex: .95, lag: .40, fur: 13, colors: [['奶油', 0xf1e4d2, 0xe9d8c2, 0xd9c3a8], ['樱粉', 0xf0bfc2, 0xf3ccce, 0xe5b0b2], ['浅灰', 0xc9c8cb, 0xd4d3d6, 0xb0afb3], ['巧克力', 0x6b4632, 0x7d5640, 0x5a3b2a], ['黑', 0x2a292c, 0x37363a, 0x222124]] },
};
SHOES.canvasMule.colors = SHOES.canvas.colors; SHOES.bootMule.colors = SHOES.boot.colors.map((c, i) => [c[0], c[1], [0xf8ead9, c[2], c[2], 0xf9f0e2, c[2]][i], [0x8d7154, 0x2b292c, 0x8b8784, 0xb79b77, 0x5c4232][i], c[4], [0x966c42, 0x232326, 0x6a6765, 0xb8976f, 0x523626][i]]);       // 松糕底和松紧带另配颜色

// 面板里的排列
export const SHELF = [
  ['拖鞋和凉鞋', ['flip', 'flipFur', 'slide', 'cork', 'strappy', 'clog', 'fluffy', 'bootMule', 'canvasMule']],
  ['单鞋和运动鞋', ['heels', 'maryjane', 'ballet', 'loafer', 'court', 'trainer', 'canvas']],
  ['靴子', ['docs', 'chelsea', 'boot']],
];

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
/** 字母 U、G、G，字高约 11，返回到笔画中线的距离 */
float ugg(vec2 p){ vec2 q = p + vec2(9.7, 0.); float d = q.y > -2. ? length(vec2(abs(q.x) - 3.1, max(q.y - 4.6, 0.))) : abs(length(vec2(q.x, q.y + 2.)) - 3.1);
  for (int i = 0; i < 2; i++) { q = p - vec2(float(i) * 9.7, 0.); float o = abs(length(vec2(q.x, max(abs(q.y) - 1.7, 0.))) - 3.1); if (q.x > .4 && q.y > -.5 && q.y < 2.5) o = min(length(q - vec2(3.0, 2.5)), length(q - vec2(3.1, -.5))); d = min(d, min(o, seg(q, vec2(.9, -.5), vec2(3.1, -.5)))); } return d; }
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
    else PIPE(-(L[0] - 2.))                                                                                                                             // 中缝滚边
    if (uKind == 5 && P.z < -20.) {                                                                                                                     // 后跟皮标：缝上去的一小块，压印
      vec2 g = vec2(-P.x * uSide, P.y - 27.); vec2 e = vec2(12.5, 7.6) - abs(g); float d = min(min(e.x, e.y), (e.x + e.y - 1.6) * .7071); vec3 tan_ = mix(vec3(.62, .43, .27), mainC, .25); float t = ply(d, .8, col, tan_ * (.94 + .12 * n3(P * .9))); rgh = mix(rgh, .62, t); stitch(d - 1.3, abs(e.x) < abs(e.y) ? g.y : g.x, col, tan_ * 1.5, .26); float w = ugg(g / .62) * .62 - .22; hgt -= .45 * smoothstep(.75, .35, w) * t; col *= 1. - .55 * smoothstep(.75, .4, w) * t; }`,
  // 雪地靴后跟的提扣：同料麂皮
  tab: `float e = uStrap.y - abs(T.x), nap = n3(P * vec3(.35, .25, .35)) - .5; vec3 col = mainC * (1. + .25 * nap); rgh = .98; hgt += .07 * n3(P * 3.4); stitch(e - 1.4, T.y, col, mix(mainC * 1.35 + .03, vec3(.75, .6, .42), .25), .28); stitch(min(abs(T.y - 8.), 9.), T.x, col, mainC * 1.4, .3);`,
  // 雪地拖后跟的松紧带：细罗纹，白边白字
  band: `float e = uStrap.y - abs(T.y), u = -T.x * uSide, v = smoothstep(.8, .3, aaW(T.x * 1.3)); vec3 white = vec3(.90, .87, .81); float per = 40., x = (fract(u / per + .5) - .5) * per, ink = max(over(1.25 - ugg(vec2(x, T.y) / 1.05) * 1.05), over(2.5 - e));
    float rib = abs(fract(T.x * 1.3) - .5) * 2., tw = abs(fract(T.y * 1.1 + .5 * step(.5, fract(T.x * .65))) - .5) * 2.; vec3 col = mix(uTrim, white, ink) * mix(1., .80 + .22 * rib + .06 * tw, v); hgt += .16 * rib * v + .10 * tw * v + .12 * ink; rgh = .9; hgt += .35 * smoothstep(1.2, .5, e);`,
  // 洞洞鞋是带贴图的扫描模型：取贴图明暗再染色；铆钉不是绿的，单独上色
  clog: `vec3 t = texture2D(uMap, vS).rgb; float lum = dot(t, vec3(.2126, .7152, .0722)), body = smoothstep(.015, .05, t.g - t.b); vec3 col = mix(uAccent * (.75 + .25 * smoothstep(.0, .4, lum)), mainC * mix(.50, 1.05, smoothstep(.10, .50, lum)), body); rgh = mix(.38, .58, body); hgt += .03 * n3(P * 2.4);`,
  metal: `vec3 col = uKind == 11 ? vec3(.62, .47, .27) : uKind == 12 || uKind == 13 ? uAccent : vec3(.78, .78, .80); rgh = .28;`,
  lining: `vec3 col = secC; rgh = 1.; if (uKind > 12) { if (uKind == 16 && L[2] > 0.) discard; rgh = .7; hgt += leather(P); float b = T.y * .8; stitch(b - 4., T.x, col, secC * .8, .22); if (uKind == 14) col = mix(uAccent, col, smoothstep(3.4, 3.8, T.y)); } else if (uKind == 1 || uKind == 7) { if (L[2] > 0.) discard; col = mix(mainC, vec3(.86, .85, .82), .5); hgt += .12 * n2(T * 2.2); } else if (uKind == 2) { if (L[2] > 0. && L[0] < -2.) discard; col = vec3(.80, .70, .55) * (.9 + .15 * n2(T * 2.)); hgt += .1 * n2(T * 3.); } else { float w = n3(P * .55) * .55 + n3(P * 1.3) * .45; hgt += 1.8 * w; col *= .72 + .46 * w; } occ *= mix(.34, 1., smoothstep(34., 2., T.y));`,
  tongue: `vec3 col = mainC; rgh = .9; if (uKind == 2) { vec2 g = T * 1.35; vec2 f = fract(g) - .5; float w = smoothstep(.5, .1, length(f)) * smoothstep(.55, .2, max(aaW(g.x), aaW(g.y))); hgt += .14 * w; col *= .92 + .12 * w; } else { rgh = .55; hgt += leather(P); float e = abs(T.x); hgt -= .4 * band(e - 13., .5); stitch(e - 13., T.y, col, mainC * .85, .26); }`,
  lace: `vec3 col = uKind == 2 ? vec3(.92, .89, .82) : uKind == 16 ? mix(vec3(.028, .027, .028), mainC * .95, step(.45, mainC.g)) : mix(vec3(.95, .945, .93), mainC, step(mainC.g, .2)); rgh = .9; { float a = T.x * 30., b = T.y * 1.15; float c = abs(fract(a + b) - .5) + abs(fract(a - b) - .5), v = smoothstep(.7, .25, aaW(b)); hgt += .16 * c * v; col *= mix(.95, .80 + .24 * c, v); }`,
  cup: `vec3 col = soleC; rgh = .55; { float y = P.y, top = 11.; hgt += .03 * n3(P * 1.8); hgt -= .55 * band(y - 7.6, .45); stitch(y - 7.6, T.x, col, soleC * .86, .3);
      float r = abs(fract(T.x / 4.2) - .5) * 4.2; float ends = max(smoothstep(118., 126., P.z), smoothstep(6., -2., P.z)); hgt -= .75 * smoothstep(.75, .35, r) * step(y, -7.) * step(-19., y) * ends; hgt -= .4 * band(y + 6., .4); }`,
  gum: `vec3 col = soleC * (.96 + .07 * n3(P * .4)); rgh = .52; { float y = P.y; hgt -= .5 * band(y - 4.6, .4); stitch(y - 4.6, T.x, col, soleC * 1.35 + .03, .3); vec2 g = vec2(T.x / 1.9, y / 1.9); vec2 f = abs(fract(vec2(g.x + g.y, g.x - g.y)) - .5); float v = smoothstep(.9, .3, aaW(g.x)); hgt += .30 * smoothstep(.08, .4, min(f.x, f.y)) * step(y, 2.2) * v; }`,
  foxing: `vec3 col = soleC * (.975 + .04 * n3(P * .3)); rgh = .50; { float y = P.y, bump_ = smoothstep(116., 118., P.z); hgt += .03 * n3(P * 1.6);
      float up = band(y - 10.6, .75), lo = band(y + 9.2, 1.5); col = mix(col, uAccent, max(up, lo) * (1. - bump_ * (1. - lo))); hgt += .35 * max(up, lo) - .3 * band(y - 3.4, .35) * (1. - bump_);
      if (P.z > 116.) { vec2 g = vec2(T.x, y) / 2.5; vec2 f = abs(fract(vec2(g.x + g.y, g.x - g.y)) - .5); hgt += .55 * smoothstep(.06, .4, min(f.x, f.y)) * smoothstep(-4.5, -3.5, y) * smoothstep(11.5, 10.5, y) * smoothstep(.9, .3, aaW(g.x)); hgt -= .4 * band(y - 12.2, .4) + .4 * band(y + 5., .4); }
      if (P.z < -44. && abs(P.x) < 9. && y > -6. && y < 12.) { float b = min(9. - abs(P.x), min(y + 6., 12. - y)); col = mix(col, uAccent, over(b)); hgt += .5 * smoothstep(0., .8, b); col = mix(col, soleC, band(b - 1.6, .3)); } }`,
  eva: `vec3 col = soleC; rgh = .82; { col *= .96 + .08 * n3(P * 1.3); hgt += .05 * n3(P * 2.); if (uKind == 5) hgt -= .45 * band(P.y + 7.5, .4); }`,
  wrap: `vec3 col = uAccent * (1. + .26 * (n3(P * vec3(.14, .2, .14)) - .5) + .1 * (n3(P * 3.2) - .5)); rgh = .97; hgt += .07 * n3(P * 3.2); stitch(P.y - 10.2, T.x, col, uAccent * 1.4 + .03, .3);`,
  slide: `vec3 col = uKind == 3 ? mainC : soleC; rgh = .80; hgt += .05 * n3(P * 2.4) + .025 * n3(P * 6.);
    if (uKind == 3) { float on = vS.x, bed = vS.y, s = abs(T.x) / 70., m = min(P.z - 80. + 13. * s * s, 130. - 19. * s * s - P.z), v = smoothstep(.9, .35, aaW(T.x));                   // 一体发泡：鞋面一道道细棱，鞋垫有防滑点
      float rb = smoothstep(8., 10.5, m) * smoothstep(66., 58., abs(T.x)) * smoothstep(.5, .9, on), c = (fract(T.x / 4.6) - .5) * 4.6; hgt += 1.05 * rb * v * sqrt(max(0., 1. - c * c / 4.9)); occ *= 1. - .34 * rb * v * smoothstep(1.5, 2.3, abs(c));
      vec2 g = P.xz / 4.4; g.x += .5 * mod(floor(g.y), 2.); float dt = length(fract(g) - .5); hgt += .75 * bed * smoothstep(.36, .16, dt); occ *= 1. - .16 * bed * smoothstep(.30, .5, dt);
      float side = (1. - bed) * (1. - on) * smoothstep(.75, .4, abs(NN.y)); hgt -= .8 * side * (band(P.y + 7., .55) + band(P.y + 19.5, .55)); occ *= 1. - .35 * side * (band(P.y + 7., .55) + band(P.y + 19.5, .55)); }`,
  bed: `vec3 col = mix(soleC, mainC, .5); rgh = .82; if (uKind == 2) { col = vec3(.80, .70, .55); hgt += .1 * n2(P.xz * 2.4); rgh = .95; } else if (uKind == 9) { col = secC; rgh = .74; vec2 g = vec2(P.x / 2.0, P.z / 3.4); g.y += .5 * mod(floor(g.x), 2.); vec2 f = fract(g) - .5; float v = smoothstep(.9, .3, aaW(g.x)), rim = smoothstep(.93, .90, vS.x); hgt += .5 * v * rim * smoothstep(.48, .2, length(f)); occ *= 1. - .14 * v * rim * smoothstep(.25, .5, length(f)); hgt -= .4 * band((vS.x - .915) * 40., .35); } else if (uKind == 11 || uKind == 12) { col = secC * (1. + .14 * (n3(P * .3) - .5) + .10 * (n3(P * 2.6) - .5)); rgh = uKind == 11 ? .95 : .55; hgt += .06 * n3(P * 3.); } else if (uKind == 8) { col = mainC * .95; vec2 g = P.xz / 5.; g.x += .5 * mod(floor(g.y), 2.); hgt += .8 * smoothstep(.36, .14, length(fract(g) - .5)); rgh = .66; } else { vec2 g = vec2(P.x * .5 + .25 * mod(floor(P.z / 2.31), 2.) * 2., P.z / 2.31); vec2 f = fract(g) - .5; if (uKind == 3) { hgt += .55 * smoothstep(.42, .2, length(f)); col *= .9 + .12 * smoothstep(.42, .2, length(f)); } else { float w = n3(P * .5) * .6 + n3(P * 1.4) * .4; hgt += 1.6 * w; col = secC * (.72 + .5 * w); rgh = 1.; } }`,
  // 皮带：T.x 沿带子，T.y 离中线；两边一道车线，切口露出底色。软木拖带头上打一排孔
  strap: `vec3 col = mainC; rgh = uKind == 13 ? .16 : uKind == 11 ? .58 : .44; { float hw = vS.x * 20., e = hw - abs(T.y); hgt += uKind == 13 ? .02 * n3(P * .8) : leather(P) * 1.3; vec3 th = mix(mainC * 1.2 + .02, mainC * .75, step(.5, mainC.g)); if (uKind == 11) { col *= 1. + .16 * (n3(P * vec3(.12)) - .5) + .08 * (n3(P * 2.4) - .5); if (hw < 12.) { float q = length(vec2((fract(T.x / 8. + .1) - .5) * 8., T.y)); float in_ = step(6., T.x) * step(T.x, vS.y * 400. - 12.); hgt -= .8 * smoothstep(1.7, 1.2, q) * in_; occ *= 1. - .85 * smoothstep(1.6, 1.0, q) * in_; } }
      if (uKind == 15) { col = uAccent * (1. + .05 * (n3(P * .4) - .5)); th = uAccent * 1.25 + .03; float a = abs(T.x), sl = min(10.5 - a, mix(3.4, 1.6, smoothstep(0., 10., a)) - abs(T.y)); hgt -= 1.2 * smoothstep(-.3, .4, sl); occ *= 1. - .85 * smoothstep(-.3, .4, sl); stitch(sl + 1.5, T.x, col, th, .22); }
      if (hw > 3.) stitch(e - (uKind == 11 ? 2.2 : 1.3), T.x, col, th, .27); col = mix(col, uKind == 15 ? uAccent * .7 : mix(secC, mainC, .55) * .8, over(.35 - e) * step(3., hw)); }`,
  // 浅口鞋的鞋面：漆皮玛丽珍、拼头芭蕾、乐福
  pump: `vec3 col = mainC, th = mix(mainC * 1.25 + .02, mainC * .78, step(.45, mainC.g)); run = T.x + T.y;
    if (uKind == 13) { rgh = .15; hgt += .10 * n3(P * vec3(.09, .12, .09)); float b = L[0]; hgt += .5 * smoothstep(3.0, 2.2, b); stitch(b - 3.6, T.x, col, th, .22); }
    else if (uKind == 14) { rgh = .46; hgt += leather(P) * .8; float c = L[1]; float a = ply(c, .45, col, uAccent); stitch(c - 1.2, run, col, uAccent * 1.2 + .03, .22); float b = L[0], t = over(3.6 - b); hgt += 1.1 * t * sqrt(max(0., 1. - pow(abs(b - 1.8) / 1.9, 2.))); occ *= 1. - .3 * smoothstep(1.4, 0., abs(b - 3.8)); col = mix(col, uAccent, t);
      float g = n2(vec2(T.x * .55, 2.)) - .5; hgt += .35 * g * smoothstep(9., 4., b) * step(3.6, b); }                                                    // 鞋口的松紧包边和它带起的细褶
    else { rgh = .36; hgt += leather(P) * .7; float ap = L[1], sd = L[2], v = smoothstep(.9, .3, aaW(ap)), off = step(sd, 0.);
      float s = smoothstep(.16, .34, .5 - abs(fract(run / 4.6) - .5)); hgt += .5 * s * smoothstep(2.2, .9, abs(ap)) * off * v; col = mix(col, th, .5 * s * smoothstep(1.5, .6, abs(ap)) * v * off); occ *= 1. - .30 * smoothstep(1.6, .2, abs(abs(ap) - 2.8)) * off;                   // 围边：一道棱，一针一针勒出坑
      float bk = L[4]; ply(bk, .5, col, mainC); stitch(bk - 1.3, run, col, th, .25);
      occ *= 1. - .30 * smoothstep(-2., 0., sd) * step(sd, 0.); col = mix(col, uAccent, over(sd)); stitch(sd - 1.5, T.x, col, uAccent * 1.25 + .03, .26); occ *= 1. - .8 * smoothstep(-.4, .6, L[3]); col = mix(col, mainC, over(L[3]));
      stitch(L[0] - 1.8, T.x, col, th, .26); }
    col *= .985 + .03 * n3(P * .35);`,
  // 马丁靴（16）和切尔西靴（17）的靴面
  bootleg: `vec3 col = mainC, th = uKind == 16 ? mix(mainC * 1.2 + .02, mainC * .8, step(.45, mainC.g)) : mainC * .8 + .02; run = T.x + T.y; rgh = uKind == 16 ? .34 : .62; float gr = leather(P);
    if (uKind == 16) { hgt += gr * .8 + .05 * n3(P * .5); float q = L[1]; ply(q, .8, col, mainC); stitch(q - 1.5, run, col, th, .27); stitch(q - 3.4, run, col, th, .27);
      float b = L[4]; ply(b, .5, col, mainC); stitch(b - 1.4, run, col, th, .26); ply(L[5], .6, col, mainC); stitch(L[5] - 1.4, T.y, col, th, .26);
      ply(L[3], .7, col, mainC); stitch(L[3] - 1.5, run, col, th, .27); if (L[3] > 0.) stitch(-L[2] - 2., run, col, th, .27); if (L[2] > 0.) discard;
      hgt -= .5 * band(L[0] - 11.5, .5); stitch(L[0] - 13., T.x, col, th, .26); }
    else { float nap = n3(P * vec3(.12, .09, .12)) * .6 + n3(P * vec3(.4, .3, .4)) * .4 - .5; col *= 1. + .16 * nap; hgt += .07 * n3(P * 3.2); float q = L[1]; ply(q, .6, col, mainC); stitch(q - 1.5, run, col, th, .26);
      float g = L[3], a = over(g), v = smoothstep(.8, .3, aaW(T.x * .62)); vec3 el = uAccent * mix(1., .72 + .5 * abs(fract(T.x * .62) - .5) * 2., v); stitch(-g - 1.8, run, col, th, .27); stitch(-g - 3.6, run, col, th, .27); hgt = mix(hgt, -.9 * smoothstep(-.3, .5, g) + .35 * v * abs(fract(T.x * .62) - .5) * 2., a); occ *= 1. - .35 * smoothstep(2.2, 0., g) * a; col = mix(col, el, a); rgh = mix(rgh, .95, a);
      stitch(L[0] - 2., T.x, col, th, .26); }
    col *= .985 + .03 * n3(P * .35);`,
  // 靴子的底：沿条上一圈车线，侧面几道横槽
  lug: `vec3 col = soleC; rgh = .46; { float y = P.y; hgt += .04 * n3(P * 1.8); float top = uKind == 16 ? 7.1 : 5.0; hgt -= .6 * band(y - (top - 3.2), .45); float s = smoothstep(.10, .26, .5 - abs(fract(T.x / (uKind == 16 ? 5.6 : 3.6)) - .5)); vec3 t = uKind == 16 ? uAccent : soleC * 1.6 + .05; col = mix(col, t, s * band(y - top, uKind == 16 ? .75 : .45)); hgt += .45 * s * band(y - top, .8);
    if (uKind == 16) { float r = abs(fract(y / 3.) - .5) * 3.; hgt -= .55 * smoothstep(.75, .35, r) * step(y, 1.8) * step(-12.5, y); } else hgt -= .45 * band(y + 11., .4); }`,
  // 软木：压紧的碎粒，底下一层橡胶
  cork: `vec3 col = soleC; rgh = .9; { float a = n3(P * 1.1), b = n3(P * 2.6 + 9.), c = n3(P * .5); col *= .74 + .34 * a + .22 * (b - .5) + .14 * (c - .5); float sp = smoothstep(.70, .80, n3(P * 1.7 + 30.)); col = mix(col, soleC * .34, sp * .8); hgt += .22 * a - .3 * sp; float up = over(P.y + 11.7); col = mix(uAccent * (.97 + .05 * n3(P * 1.2)), col, up); rgh = mix(.7, rgh, up); hgt *= mix(.15, 1., up); col = mix(col, secC, over(P.y - 5.6)); float r = abs(fract(T.x / 7.) - .5) * 7.; hgt -= .7 * smoothstep(.9, .4, r) * step(P.y, -18.); }`,
  // 薄皮底：上层包边，下层一层层叠起来的皮跟
  stack: `vec3 col = soleC; rgh = .5; { float y = P.y; float edge = uKind == 12 ? -3.6 : -1.2; col = mix(soleC * (.95 + .1 * n2(vec2(T.x * .1, y * 3.))), uKind == 12 ? mix(secC, mainC, .5) : mainC * .9, over(y - edge)); float l = band(fract(y / 3.) * 3. - 1.5, .16) * step(y, edge - 1.) * smoothstep(.8, .3, aaW(y)); hgt -= .2 * l; col *= 1. - .18 * l; hgt -= .4 * band(y - edge, .3); }`,
  // 带跟的橡胶底：上面一圈沿条
  block: `vec3 col = soleC; rgh = uKind == 13 ? .34 : .5; { float y = P.y; hgt += .04 * n3(P * 1.8); if (uKind == 13) { col = mix(col, mainC * .9 + .01, over(y - 1.6)); hgt -= .4 * band(y - 1.4, .35); } else { hgt -= .5 * band(y - 2.6, .4); float s = smoothstep(.12, .3, .5 - abs(fract(T.x / 3.6) - .5)); col = mix(col, soleC * 1.6 + .05, s * band(y - 4.8, .45) * .8); hgt += .3 * s * band(y - 4.8, .6); hgt -= .45 * band(y + 12., .4); } }`,
  // 包着绒布的软绳
  cord: `vec3 col = (uKind == 14 ? uAccent : mainC * .72); rgh = 1.; { vec2 g = vec2(T.x * 9., T.y * 1.1); float v = smoothstep(.8, .3, aaW(g.y)), c = abs(fract(g.x + g.y) - .5) * 2.; hgt += .2 * c * v; col *= .8 + .25 * c; }`,
  plush: `vec3 col = (uKind == 10 ? mix(secC, mainC, vS.y) : secC) * .55; rgh = 1.; occ *= .7;`,
  // 人字拖的带子：软橡胶，中间一道道细棱，两边留光边。T：离带子中线的距离、沿带子的长度；vS.x：带子半宽 / 20
  rubber: `vec3 col = mainC; rgh = .46; { float hw = vS.x * 20., e = hw - abs(T.x), on = smoothstep(.0, .5, NN.y + .35) * smoothstep(6., 13., T.y) * smoothstep(12., 18., P.y), v = smoothstep(.55, .2, aaW(T.y / 1.7)); float in_ = smoothstep(2.0, 2.6, e) * on;
      hgt -= .35 * band(e - 2.1, .3) * on; vec2 g = vec2(T.x / 1.5, T.y / 3.2); g.y += .5 * mod(floor(g.x), 2.); vec2 f = fract(g) - .5; hgt += .42 * smoothstep(.46, .2, length(f * vec2(1.15, 1.0))) * in_ * v; occ *= 1. - .18 * in_ * v * smoothstep(.25, .5, length(f)); hgt += .02 * n3(P * 5.); }`,
  // 夹层鞋底：上面一层和鞋垫同色，中间夹一线
  layers: `vec3 col = soleC; rgh = .62; { float y = P.y; col = mix(col, secC, over(y + 5.2)); float ln = band(y + 5.9, .75); col = mix(col, uAccent, ln); hgt -= .3 * (band(y + 5.1, .22) + band(y + 6.7, .22)); hgt += .05 * n3(P * 2.6); float r = abs(fract(T.x / 2.6) - .5) * 2.; hgt += .28 * smoothstep(.2, .7, r) * step(y, -9.) * step(-15.5, y) * smoothstep(.9, .3, aaW(T.x / 2.6)); }`,
  // 棉拖的厚底：细密的发泡，上沿一圈车线
  pad: `vec3 col = soleC * (.96 + .08 * n3(P * 1.3)); rgh = .8; { float y = P.y; hgt += .05 * n3(P * 2.2); hgt -= .5 * band(y + 14.5, .4); stitch(y + 11.8, T.x, col, soleC * 1.35 + .04, .32); hgt -= .5 * band(y + 17.2, .4); }`,
  tread: `vec3 col = soleC * .8; rgh = .8;`,
};
const BAKED = ['canvas', 'leather', 'suede', 'pump', 'bootleg', 'lining'];
const KIND = { court: 1, canvas: 2, canvasMule: 2, slide: 3, fluffy: 4, boot: 5, bootMule: 6, trainer: 7, clog: 8, flip: 9, flipFur: 10, cork: 11, strappy: 12, maryjane: 13, ballet: 14, loafer: 15, docs: 16, chelsea: 17 };
const GROUND = ['cup', 'gum', 'foxing', 'eva', 'slide', 'tread', 'clog', 'layers', 'pad', 'cork', 'stack', 'block', 'lug'];

export async function createShoes({ rig, stage, group, mats, feet }) {
  const J = await fetch('data/shoes.json').then((r) => r.json()), bufs = {}, loads = {};
  // 每款鞋一个文件，穿上时才取
  const load = (id) => loads[id] ??= !J.shoes[id] ? Promise.resolve() : fetch(`data/shoes/${id}.bin.gz`).then((r) => { if (!r.ok) throw new Error(r.status); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); }).then((b) => { bufs[id] = b; }, (e) => { delete loads[id]; throw e; });
  const T = { f: Float32Array, H: Uint16Array, B: Uint8Array, h: Int16Array, b: Int8Array }, getter = (id) => ([o, n, t]) => new T[t](bufs[id], o, n), FL = rig.floor, v = (value) => ({ value }), scaled = (a, k) => Float32Array.from(a, (x) => x / k);
  const colors = {}, sets = {};
  const flip = (a) => { const b = a.slice(); for (let i = 0; i < b.length; i += 3) b[i] = -b[i]; return b; };

  function textures(id) {                                                       // 拼片线的距离贴图：左右首尾相接
    const m = J.meta[id]?.tex; if (!m) return {}; const [w, h, ...parts] = m, get = getter(id), make = (p) => { const t = new THREE.DataTexture(get(p).slice(), w, h, THREE.RGBAFormat); t.wrapS = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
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
      uBot: v(id === 'bootMule' ? 44 : SHOES[id].bot ?? 20), uBase: v(FL) };
  }
  const VERT = `#define FOOT
    ${POSE_GLSL}
    uniform float uSide, uBase; attribute vec2 aSt; varying vec3 vP, vNr; varying vec2 vT, vS;
`;
  function material(id, mat, k) {
    const thin = ['canvas', 'leather', 'suede', 'pump', 'bootleg'].includes(mat), shiny = { leather: .75, cup: .7, gum: .6, foxing: .65, clog: .6, metal: 1, slide: .45, rubber: .55, layers: .5, pad: .4, strap: .7, pump: .8, bootleg: .75, block: .6, lug: .6, stack: .6 }[mat] ?? .25;
    const m = new THREE.MeshPhysicalMaterial({ roughness: 1, metalness: mat === 'metal' ? .9 : 0, side: thin ? THREE.DoubleSide : THREE.FrontSide, envMapIntensity: .8, specularIntensity: shiny });
    if (mat === 'suede' || mat === 'wrap' || mat === 'tab') { Object.assign(m, { sheen: .55, sheenRoughness: .55 }); m.sheenColor.setHex(0xa08a78); }
    if (SHOES[id].gloss && (mat === 'pump' || mat === 'strap')) Object.assign(m, { clearcoat: 1, clearcoatRoughness: .06, envMapIntensity: 1 });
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
      s.vertexShader = VERT + 'attribute float aShell; uniform float uFur; varying float vF, vLen, vOn;\n' + s.vertexShader.replace('#include <beginnormal_vertex>', 'poseInit(); vec3 objectNormal = poseDir(normal); vP = vec3(position.x * uSide, position.y - uBase, position.z) * 1000.; vNr = normal; vT = uv * 1000.; vF = aShell; vLen = aSt.x; vOn = aSt.y;')
        .replace('#include <begin_vertex>', `vec3 transformed = posePoint(position); { vec3 c = sin(vP * vec3(.21, .17, .19) + vec3(0., 2., 4.)) + .6 * sin(vP.zxy * .47); vec3 d = normalize(objectNormal + .42 * aShell * (c * .5 + vec3(0., -.75, 0.))); transformed += d * uFur * aShell * aSt.x; transformed.y = max(transformed.y, uFloorY + .0008); }`);
      s.fragmentShader = `uniform vec3 uMain, uSec, uSoleC, uAccent, uTrim, uEye[16]; uniform int uKind; varying vec3 vP, vNr; varying vec2 vT; varying float vF, vLen, vOn;\n${NOISE}\n` + s.fragmentShader
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal), nonPerturbedNormal = normal; float faceDirection = 1.;')                      // 毛尖背对镜头时不翻法线，否则边缘会出黑点
        .replace('#include <color_fragment>', `vec3 fc = uKind == 4 ? uMain : uKind == 10 ? mix(uSec, uMain, vOn) : uSec; vec2 q = vT + vLen * vF * 5. * (vec2(n2(vT * .16), n2(vT * .16 + 7.)) - .5); vec2 g = q * 1.7 + vLen * vF * 2.6 * (vec2(n2(q * .42 + 3.), n2(q * .42 + 11.)) - .5) + vLen * .5 * vec2(sin(vF * 7. + 6. * n2(q * .5)), cos(vF * 7. + 6. * n2(q * .5 + 9.)));      // 羊羔绒：一撮一撮往里卷
          vec2 c = floor(g), f = fract(g) - .5 - (vec2(h2(c), h2(c + 9.)) - .5) * .5; float clump = n2(q * .34 + 5.) * .65 + n2(q * .75 + 2.) * .35, len = (.80 + .20 * h2(c + 31.)) * (.62 + .46 * clump);
          float rad = .56 * pow(max(0., 1. - vF / len), .38), px = max(fwidth(g.x), fwidth(g.y)); if (vF > .02 && (vF > len || length(f) > mix(rad, .5 * step(.42 * vF, rad), smoothstep(.7, 1.8, px)))) discard;
          float dp = clamp(vF / (.62 + .46 * clump), 0., 1.); diffuseColor.rgb = pow(fc, vec3(1.6 - .6 * dp)) * mix(.34, 1.10, dp) * (.93 + .14 * h2(c + 3.)) * (.82 + .30 * clump);`);
    };
    m.customProgramCacheKey = () => 'shoe-fur'; return m;
  }
  function build(id) {
    const all = { groups: [], contact: null }, get = getter(id);
    for (const L of rig.legs) {
      const g = new THREE.Group(), mirror = L.s < 0; g.visible = false; group.add(g); all.groups.push(g);
      for (const p of J.shoes[id]) {
        const fur = p.mat === 'fur', b = fur ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry(), ix = get(p.index).slice(); if (mirror) for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]];
        const set = (n, a, s, norm) => b.setAttribute(n, new THREE.BufferAttribute(a, s, !!norm)), pos = scaled(get(p.pos), 1e5), nrm = get(p.nrm), n = pos.length / 3;
        set('position', mirror ? flip(pos) : pos, 3); set('normal', mirror ? flip(nrm) : nrm, 3, true); set('uv', scaled(get(p.uv), 5e4), 2); set('aPhi', get(p.phi), 1, true); set('aSt', p.st ? get(p.st) : new Uint16Array(n * 2), 2, true); set('aJoint', get(p.joint), 4); set('aWeight', get(p.weight), 4, true); b.setIndex(new THREE.BufferAttribute(ix, 1));
        if (fur) { b.instanceCount = SHELLS; b.setAttribute('aShell', new THREE.InstancedBufferAttribute(new Float32Array(SHELLS).map((_, i) => i / (SHELLS - 1)), 1)); }
        const mesh = new THREE.Mesh(b, fur ? furMaterial(id, L.k) : material(id, p.mat, L.k)); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = !fur; mesh.customDepthMaterial = mats.footDepth(L.k); g.add(mesh);
        if (GROUND.includes(p.mat)) stage.contact.add(mesh, mats.footUnder(L.k));
      }
    }
    // 贴地计算用鞋底的点
    const part = J.shoes[id].find((p) => GROUND.includes(p.mat) && p.mat !== 'tread'); all.contact = { pos: scaled(get(part.pos), 1e5), phi: scaled(get(part.phi), 255), joint: get(part.joint), weight: get(part.weight) };
    return all;
  }
  // 藏在鞋里的皮肤和袜面不画
  for (const f of feet) for (const [mesh, key] of [[f.mesh, 'skin'], [f.fabric, 'hose']]) f.hide = { ...(f.hide ?? {}), [key]: { mesh, key } };
  function wearHose(f, id) {                                                   // 人字拖把袜面夹进趾缝：换上另一份袜面，脱掉再换回来
    const g = f.fabric.geometry.attributes, m = id && J.meta[id].hose; if (!m && !f.flatHose) return;
    f.flatHose ??= [g.position.array.slice(), g.normal.array.slice()]; const s = f.mirror ? flip : (a) => a, get = m && getter(id);
    [[g.position, 1e5], [g.normal, 127]].forEach(([a, k], i) => { a.array.set(m ? s(scaled(get(m[i]), k)) : f.flatHose[i]); a.needsUpdate = true; });
  }
  let current = null; setTimeout(clogMaps, 1200);                              // 趁空闲先把洞洞鞋的贴图取来，第一次换上时不会闪
  return {
    holes: J.meta.clog.holes, load, loaded: (id) => !J.shoes[id] || !!bufs[id],
    async prefetch() { for (const id of Object.keys(J.shoes)) await load(id).catch(() => {}); },
    show(id) {
      if (current) for (const g of sets[current].groups) g.visible = false;
      current = J.shoes[id] ? id : null;
      if (current) { sets[id] ??= build(id); for (const g of sets[id].groups) g.visible = true; }
      for (const f of feet) for (const { mesh, key } of Object.values(f.hide)) { const a = mesh.geometry.attributes.aHide; if (current) a.array.set(getter(id)(J.hide[id][key])); else a.array.fill(0); a.needsUpdate = true; }
      for (const f of feet) wearHose(f, current);
      rig.wearShoe(current ? { ...SHOES[id], data: sets[id].contact, mtp: J.mtp } : null);
    },
    color(id, [, a, b = a, c = b, d = b, e = d]) {
      uniforms(id, 0); const q = colors[id]; q.uMain.value.setHex(a); q.uSec.value.setHex(b); q.uSoleC.value.setHex(c); q.uAccent.value.setHex(d); q.uTrim.value.setHex(e);
    },
  };
}

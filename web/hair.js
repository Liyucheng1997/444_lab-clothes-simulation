// 头发：几百根导向丝在 CPU 上解算（惯性、造型记忆、长度约束、碰头颈肩、可以用手拨），显卡再在相邻导向丝之间插出几万根发丝
import * as THREE from 'three';
import { COMMON } from './stocking.js';
import { loadPack } from './body.js';

export const HAIR_COLORS = [['自然黑', 0x15100e, 0x4a3a33], ['深棕', 0x24160f, 0x65462f], ['栗棕', 0x4a2a1a, 0xa8714a], ['焦糖', 0x7a4c2a, 0xd29a62], ['亚麻', 0xa98a62, 0xe8cfa2], ['雾灰', 0x6d6a6c, 0xc4c0c2], ['酒红', 0x3c0f14, 0x9c3f43], ['灰粉', 0x9a6a6c, 0xe4b3b2]];
const smooth = THREE.MathUtils.smoothstep, COUNT = 34000, CASTERS = 9000;

const HEAD = `uniform highp sampler2D uGuide; uniform vec3 uHeadP; uniform float uRows, uSpread, uWidth, uTie; uniform vec2 uPixel;
attribute vec2 aSeg; attribute vec4 aIds; attribute vec4 aRnd;
vec4 gp(float id, float r){ return texelFetch(uGuide, ivec2(int(r + .5), int(id + .5)), 0); }
vec4 g3(float r){ r = clamp(r, 0., uRows - 1.); return gp(aIds.x, r) * aIds.w + gp(aIds.y, r) * (1. - aIds.w) * .62 + gp(aIds.z, r) * (1. - aIds.w) * .38; }
// 行与行之间走 Catmull–Rom，弧线上看不出折角
vec4 at(float r, out vec3 T){ float i = floor(min(r, uRows - 1.001)), f = r - i; vec4 a = g3(i - 1.), b = g3(i), c = g3(i + 1.), d = g3(i + 2.); if (i < .5) a = 2. * b - c; vec4 k1 = .5 * (c - a), k2 = a - 2.5 * b + 2. * c - .5 * d, k3 = .5 * (d - a) + 1.5 * (b - c); T = normalize((k1 + 2. * k2 * f + 3. * k3 * f * f).xyz); return b + f * (k1 + f * (k2 + f * k3)); }
vec3 strand(float r, out vec3 T, out float ao, out float t){
  t = r / (uRows - 1.); vec4 p = at(r, T); ao = p.w;
  vec3 e1 = normalize(cross(T, vec3(.13, .97, .2))), e2 = cross(T, e1); float an = aRnd.x * 6.2832, rr = sqrt(aRnd.y), k = mix(1., .42, smoothstep(.15, 1., t) * step(.5, uTie) + .30 * smoothstep(.3, 1., t) * step(uTie, .5)) * mix(.75, 1., smoothstep(0., .06, t));
  if (uTie > .5) k *= mix(1., .35, exp(-pow((r - uTie) / 1.6, 2.)));
  vec3 o = (e1 * cos(an) + e2 * sin(an)) * rr * uSpread * k; float w = t * 9. + aRnd.z * 40.; o += (e1 * sin(w) + e2 * cos(w * 1.3 + 2.)) * .0016 * smoothstep(.1, .9, t) * (aRnd.w > .94 ? 4.2 : 1.);
  vec3 nr = normalize(gp(aIds.x, 0.).xyz - uHeadP); o -= nr * dot(o, nr) * (1. - smoothstep(.04, .30, t));            // 发根贴着头皮，不能悬空
  return p.xyz + o; }
`;
const VERT = `#include <common>
#include <shadowmap_pars_vertex>
${HEAD}
varying vec3 vN, vU, vW, vViewPosition, vObj; varying vec4 vMask; varying vec2 vUvS, vFold; varying float vLu, vLv, vAo, vLift, vRu, vH, vHide; varying float vCov, vRand;
void main(){
  vec3 T; float ao, t; vec3 P = strand(aSeg.x, T, ao, t); vec4 mv = modelViewMatrix * vec4(P, 1.); vec3 Tv = normalize(normalMatrix * T); vec3 side = normalize(cross(Tv, normalize(mv.xyz)));
  float w = uWidth * (.75 + .5 * aRnd.z) * mix(1., .30, smoothstep(.72, 1., t)) * mix(.35, 1., smoothstep(0., .05, t)), px = -mv.z * uPixel.y, ww = max(w, px * .62); vCov = 1.; mv.xyz += side * aSeg.y * ww * .5;
  vMask = vec4(1.); vFold = vec2(0.); vUvS = vec2(aSeg.y, t); vU = Tv; vW = side; vN = normalize(-mv.xyz); vLu = vLv = vRu = 1.; vAo = ao; vLift = vHide = 0.; vH = 1.5; vObj = P; vRand = aRnd.x; vViewPosition = -mv.xyz; gl_Position = projectionMatrix * mv;
  vec3 transformedNormal = vN; vec4 worldPosition = modelMatrix * vec4(P, 1.);
  #include <shadowmap_vertex>
}`;
const FRAG = COMMON + `
uniform vec3 uHair, uGlow, uHeadP; varying float vCov, vRand;
float lobe(vec3 T, vec3 H, float s){ float c = dot(T, H); return exp(-c * c / (2. * s * s)); }
void main(){
  vec3 V = normalize(vViewPosition), T = normalize(vU), S = normalize(vW); float t = vUvS.y; vec3 Nf = normalize(V - T * dot(V, T)); vec3 N = normalize(Nf * .75 + S * vUvS.x * .8);
  // 整体的体积感：用离头部中心的方向当大法线，细节由发丝自己的切线给
  vec3 big = normalize((viewMatrix * vec4(vObj - uHeadP, 0.)).xyz), Nb = normalize(mix(N, big, .62)); float r = fract(vRand * 91.7), r2 = fract(vRand * 37.3), ao = pow(clamp(vAo, .03, 1.), .85);
  vec3 base = uHair * (.72 + .56 * r) * mix(.62, 1.12, smoothstep(.0, .45, t)); base = mix(base, uGlow * .55, .10 + .16 * smoothstep(.3, 1., t) * r2);
  float sh = softShadow(); vec3 dif = ambient(Nb) * ao * .9, spec = vec3(0.); float sft = (r - .5) * .10;
  vec3 T1 = normalize(T + Nf * (-.085 + sft)), T2 = normalize(T + Nf * (.12 + sft * 1.6));
  for (int i = 0; i < NUM_DIR_LIGHTS; i++) { vec3 L = directionalLights[i].direction, H = normalize(L + V), c = directionalLights[i].color; float nl = dot(Nb, L), k = sqrt(max(1. - pow(dot(T, L), 2.), 0.)), vis = (i == 0 ? sh : 1.) * mix(ao, 1., .15), lit = smoothstep(-.35, .75, nl);
    dif += c * k * clamp((nl + .45) / 1.45, 0., 1.) * vis * RECIPROCAL_PI; spec += c * lit * vis * (lobe(T1, H, .075) * .036 + lobe(T2, H, .17) * uGlow * .22 * (.6 + .8 * r2)); spec += c * uGlow * pow(clamp(dot(-L, V) * .5 + .5, 0., 1.), 6.) * k * .10 * vis; }
  vec3 col = base * dif * 1.12 + spec * mix(.75, 1.1, r); gl_FragColor = vec4(col, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export async function createHair({ mats, group, stage }) {
  const { meta, part } = await loadPack('hair'), K = meta.points, styles = meta.styles, v = (value) => ({ value }), names = Object.keys(styles), MAXG = Math.max(...names.map((n) => styles[n].guides));
  const data = new Float32Array(MAXG * K * 4), tex = new THREE.DataTexture(data, K, MAXG, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true;
  const X = new Float32Array(MAXG * K * 3), O = new Float32Array(MAXG * K * 3), GOAL = new Float32Array(MAXG * K * 3); let style = names[0], rest = null, seg = null, chestW = null, n = 0, fresh = true;
  const seg_ = [], ind = []; const rowsAt = []; for (let r = 0; r < K - 1; r++) { rowsAt.push(r); if (r < 12) rowsAt.push(r + .5); } rowsAt.push(K - 1); const VR = rowsAt.length;
  for (let r = 0; r < VR; r++) { seg_.push(rowsAt[r], -1, rowsAt[r], 1); if (r) { const i = r * 2; ind.push(i - 2, i - 1, i, i - 1, i + 1, i); } }
  const build = (count) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(VR * 2 * 3), 3)); g.setAttribute('aSeg', new THREE.Float32BufferAttribute(seg_, 2)); g.setIndex(ind); g.setAttribute('aIds', new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4)); g.setAttribute('aRnd', new THREE.InstancedBufferAttribute(new Float32Array(count * 4).map(() => Math.random()), 4)); g.instanceCount = count; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.4, 0), 2); return g; };
  const geo = build(COUNT), cgeo = build(CASTERS), shared = { uGuide: v(tex), uRows: v(K), uSpread: v(.006), uTie: v(0), uPixel: v(new THREE.Vector2()) }, look = { uHair: v(new THREE.Color()), uGlow: v(new THREE.Color()), uHeadP: v(new THREE.Vector3(0, 1.6, 0)) };
  const mat = mats.custom(VERT, FRAG, { ...shared, ...look, uWidth: v(.00024) }, { side: THREE.DoubleSide, defines: { SHADOW_N: 7 } });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.renderOrder = 1; group.add(mesh);
  // 投影只用少量加粗的发丝
  const depth = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...shared, uHeadP: look.uHeadP, uWidth: v(.0011) }, vertexShader: `${HEAD} void main(){ vec3 T; float ao, t; vec3 P = strand(aSeg.x, T, ao, t); vec4 mv = modelViewMatrix * vec4(P, 1.); vec3 Tv = normalize(mat3(modelViewMatrix) * T); mv.xyz += normalize(cross(Tv, vec3(0., 0., 1.))) * aSeg.y * uWidth * .5; mv.z -= .004; gl_Position = projectionMatrix * mv; }`, fragmentShader: '#include <packing>\nvoid main(){ gl_FragColor = packDepthToRGBA(gl_FragCoord.z); }' });
  const caster = new THREE.Mesh(cgeo, new THREE.ShaderMaterial({ vertexShader: 'void main(){ gl_Position = vec4(2., 2., 2., 1.); }', fragmentShader: 'void main(){ gl_FragColor = vec4(0.); }' })); caster.customDepthMaterial = depth; caster.castShadow = true; caster.frustumCulled = false; group.add(caster);

  function setStyle(id) {
    style = id; const s = styles[id]; n = s.guides; rest = part[id + ':pos']; const nb = part[id + ':nb'], ao = part[id + ':ao']; seg = new Float32Array(n * K); chestW = new Float32Array(n * K); shared.uSpread.value = s.spread; shared.uTie.value = s.tie;
    for (let i = 0; i < n * K; i++) { const j = i * 3; data[i * 4 + 3] = ao[i] / 255; if (i % K) seg[i] = Math.hypot(rest[j] - rest[j - 3], rest[j + 1] - rest[j - 2], rest[j + 2] - rest[j - 1]); chestW[i] = .80 * smooth(1.50 - rest[j + 1], 0, .12); }
    // 刘海处每根导向丝分到的发丝少一半，均匀地透出额头
    const dens = part[id + ':dens'], pool = []; for (let k = 0; k < 4; k++) for (let i = 0; i < n; i++) if (dens[i] / 255 > (k + .5) / 4) pool.push(i);
    for (const g of [geo, cgeo]) { const a = g.attributes.aIds.array; for (let i = 0; i < g.instanceCount; i++) { const q = pool[i % pool.length], w = .30 + .70 * Math.random(); a[i * 4] = q; a[i * 4 + 1] = nb[q * 2]; a[i * 4 + 2] = nb[q * 2 + 1]; a[i * 4 + 3] = w; } g.attributes.aIds.needsUpdate = true; } fresh = true;
  }
  let grab = null, held = null; const tm = new THREE.Vector3(), tv = new THREE.Vector3();
  /** 射线碰到的头发：返回距离和抓住的点 */
  function pick(ray, limit = Infinity) {
    if (!mesh.visible) return null; const o = ray.origin, d = ray.direction; let best = null; for (let i = 0; i < n * K; i++) { if (i % K < 2) continue; const j = i * 3, x = X[j] - o.x, y = X[j + 1] - o.y, z = X[j + 2] - o.z, t = x * d.x + y * d.y + z * d.z, q = Math.hypot(x - d.x * t, y - d.y * t, z - d.z * t); if (q < .0075 && t < (best?.distance ?? limit)) best = { distance: t, i }; }
    if (best) best.point = new THREE.Vector3().fromArray(X, best.i * 3); return best;
  }
  function hold(hit) { const c = hit.point, ids = []; for (let i = 0; i < n * K; i++) { if (i % K < 3) continue; const d = Math.hypot(X[i * 3] - c.x, X[i * 3 + 1] - c.y, X[i * 3 + 2] - c.z); if (d < .034) ids.push([i, 1 - smooth(d, .012, .034), X[i * 3] - c.x, X[i * 3 + 1] - c.y, X[i * 3 + 2] - c.z]); } held = new Uint8Array(n); for (const [i] of ids) held[(i / K) | 0] = 1; grab = { ids, guides: [...new Set(ids.map(([i]) => (i / K) | 0))], target: c.clone(), start: c.clone() }; return grab; }

  const balls = Array.from({ length: 9 }, () => ({ x: 0, y: 0, z: 0, r: 0 })); let time = 0, acc = 0;
  function step(dt, pose, B, wind, inertia) {
    time += dt; const H = B.bones[B.ix('head')].matrixWorld.elements, C = B.bones[B.ix('spine01')].matrixWorld.elements, P = pose.P;
    for (let i = 0; i < n * K; i++) { const j = i * 3, x = rest[j], y = rest[j + 1], z = rest[j + 2], w = chestW[i], u = 1 - w; for (let c = 0; c < 3; c++) GOAL[j + c] = u * (H[c] * x + H[c + 4] * y + H[c + 8] * z + H[c + 12]) + w * (C[c] * x + C[c + 4] * y + C[c + 8] * z + C[c + 12]); }
    if (fresh) { X.set(GOAL); O.set(GOAL); fresh = false; }
    // 肩、上臂、胸背的碰撞球
    let b = 0; const ball = (p, r) => { const q = balls[b++]; q.x = p.x; q.y = p.y; q.z = p.z; q.r = r; }; for (const A of pose.arms) { ball(P[A.u1], .056); ball(tm.lerpVectors(P[A.u1], P[A.l1], .33), .050); ball(tm.lerpVectors(P[A.u1], P[A.l1], .66), .046); } pose.at(B.ix('neck02'), tv.set(0, 1.455, .005), tm); ball(tm, .050); pose.at(B.ix('spine01'), tv.set(0, 1.28, .025), tm); ball(tm, .100); pose.at(B.ix('head'), tv.set(0, 1.61, .015), tm); ball(tm, .078);
    acc = Math.min(acc + dt, 1 / 30); const h = 1 / 60;
    while (acc >= h) { acc -= h;
      const gust = wind * (.5 + .5 * Math.sin(time * 1.9) + .25 * Math.sin(time * 5.3 + 1));
      for (let g = 0; g < n; g++) { let r = g * K; const o = r * 3; for (let c = 0; c < 3; c++) { X[o + c] = O[o + c] = GOAL[o + c]; }
        for (let q = 1; q < K; q++) {
          const i = r + q, j = i * 3, t = q / (K - 1), k = q < 3 ? .9 : (.055 + .50 * (1 - t) * (1 - t)) * (held && held[g] ? .12 : 1), fly = gust * t * t * .000050 * (1 + .6 * Math.sin(g * 1.7 + time * 3.1)); let x = X[j], y = X[j + 1], z = X[j + 2], vx = (x - O[j]) * .935, vy = (y - O[j + 1]) * .935, vz = (z - O[j + 2]) * .935; O[j] = x; O[j + 1] = y; O[j + 2] = z;
          x += vx + fly - inertia[0] * t; y += vy + fly * .15; z += vz - fly * .35 - inertia[2] * t; x += (GOAL[j] - x) * k; y += (GOAL[j + 1] - y) * k; z += (GOAL[j + 2] - z) * k;
          if (q > 4) for (let s = 0; s < b; s++) { const e = balls[s], ex = x - e.x, ey = y - e.y, ez = z - e.z, d2 = ex * ex + ey * ey + ez * ez; if (d2 < e.r * e.r && d2 > 1e-8) { const d = Math.sqrt(d2), p = Math.min((e.r - d) / d, .25); x += ex * p; y += ey * p; z += ez * p; } }
          X[j] = x; X[j + 1] = y; X[j + 2] = z; } }
      if (grab) for (let it = 0; it < 4; it++) { for (const [i, w, a, c, d] of grab.ids) { const j = i * 3, k = w * .85; X[j] += (grab.target.x + a - X[j]) * k; X[j + 1] += (grab.target.y + c - X[j + 1]) * k; X[j + 2] += (grab.target.z + d - X[j + 2]) * k; } for (const g of grab.guides) { for (let q = K - 1; q > 1; q--) { const i = g * K + q, j = i * 3, dx = X[j - 3] - X[j], dy = X[j - 2] - X[j + 1], dz = X[j - 1] - X[j + 2], l = Math.hypot(dx, dy, dz), s = seg[i] / (l || 1); if (l > seg[i]) { X[j - 3] = X[j] + dx * s; X[j - 2] = X[j + 1] + dy * s; X[j - 1] = X[j + 2] + dz * s; } } limit(g); } }
      for (let g = 0; g < n; g++) limit(g);
    }
    function limit(g) { for (let q = 1; q < K; q++) { const i = g * K + q, j = i * 3, dx = X[j] - X[j - 3], dy = X[j + 1] - X[j - 2], dz = X[j + 2] - X[j - 1], l = Math.hypot(dx, dy, dz) || 1e-9, s = seg[i] / l; X[j] = X[j - 3] + dx * s; X[j + 1] = X[j - 2] + dy * s; X[j + 2] = X[j - 1] + dz * s; } }
    for (let i = 0; i < n * K; i++) { data[i * 4] = X[i * 3]; data[i * 4 + 1] = X[i * 3 + 1]; data[i * 4 + 2] = X[i * 3 + 2]; } tex.needsUpdate = true;
    const cam = stage.camera; shared.uPixel.value.set(0, 2 * Math.tan(cam.fov * Math.PI / 360) / (stage.renderer.domElement.height || 1)); pose.at(B.ix('head'), tv.set(0, 1.585, -.005), look.uHeadP.value);
  }
  setStyle(names[0]);
  return { mesh, caster, styles, meta, setStyle, setColor(a, b) { look.uHair.value.setHex(a); look.uGlow.value.setHex(b); }, step, pick, hold, get grab() { return grab; }, drop() { grab = held = null; }, reset() { fresh = true; }, get style() { return style; } };
}

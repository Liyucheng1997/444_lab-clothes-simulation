// 布料模拟：丝袜 × 百褶裙。这里是装配、交互和界面；丝袜见 stocking.js / knit.js，破洞见 tear.js，裙子见 skirt.js，影棚见 stage.js
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createStage, BACKDROPS } from './stage.js';
import { LegCloth, legGeometry, makeMaterials, UNDER_FRAG, yarnRadius } from './stocking.js';
import { STYLES, TEXT, WORDS, makePattern } from './knit.js';
import { createSkirt, SKIRTS } from './skirt.js';
import { createFoot, readFoot } from './foot.js';
import { createRig } from './rig.js';
import { createMotion } from './motion.js';
import { createTears } from './tear.js';
import { createShoes, SHOES, SHELF } from './shoes.js';
import { createPins } from './pins.js';

const $ = (id) => document.getElementById(id);
const [meta, rigData] = await Promise.all(['meta', 'rig'].map(async (n) => (await fetch('data/' + n + '.json')).json()));
const bin = async (n) => (await fetch('data/' + n + '.bin')).arrayBuffer();
const [legPosB, legNrmB, legAoB, shoePosB, shoeIdxB, sdfB, footB] = await Promise.all(['leg_pos', 'leg_nrm', 'leg_ao', 'shoe_pos', 'shoe_idx', 'sdf', 'foot'].map(bin));
const legPos = new Float32Array(legPosB), legNrm = new Float32Array(legNrmB), legAo = new Uint8Array(legAoB);

// ------------------------------------------------------------------ 距离场
const SD = meta.sdf, [NX, NY, NZ] = SD.dims, [OX, OY, OZ] = SD.origin, CELL = SD.cell;
const sdfData = new Float32Array(NX * NY * NZ);
{ const s = new Int16Array(sdfB), k = SD.range / 32767; for (let i = 0; i < s.length; i++) sdfData[i] = s[i] * k; }
const JOIN = rigData.join, rig = createRig(rigData), GROUP = [0, 0, 0];
let wear = 0, shoe = 'none', heels = false;                                       // wear：0 光脚 1 丝袜；高跟鞋沿用原来的固定站姿
// 静止姿势里的距离场（丝袜解算用）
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
const gradOf = (f) => { const G = [0, 0, 0], e = CELL * 0.5; return (x, y, z) => {
  const gx = f(x + e, y, z) - f(x - e, y, z), gy = f(x, y + e, z) - f(x, y - e, z), gz = f(x, y, z + e) - f(x, y, z - e);
  const l = Math.hypot(gx, gy, gz) || 1; G[0] = gx / l; G[1] = gy / l; G[2] = gz / l; return G; }; };
const sdfGrad = gradOf(sdf);
// 骨盆坐标里的距离场，大腿跟着当前姿势转（裙子用）
function hipSdf(x, y, z) { rig.thigh(x, y, z, GROUP); return sdf(GROUP[0], GROUP[1], GROUP[2]); }
const hipGrad = gradOf(hipSdf);
function computeNormals(idx, x, nrm) {
  nrm.fill(0);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = x[b] - x[a], uy = x[b + 1] - x[a + 1], uz = x[b + 2] - x[a + 2], vx = x[c] - x[a], vy = x[c + 1] - x[a + 1], vz = x[c + 2] - x[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    nrm[a] += nx; nrm[a + 1] += ny; nrm[a + 2] += nz; nrm[b] += nx; nrm[b + 1] += ny; nrm[b + 2] += nz; nrm[c] += nx; nrm[c + 1] += ny; nrm[c + 2] += nz;
  }
  for (let i = 0; i < nrm.length; i += 3) { const l = Math.hypot(nrm[i], nrm[i + 1], nrm[i + 2]) || 1; nrm[i] /= l; nrm[i + 1] /= l; nrm[i + 2] /= l; }
}

// ------------------------------------------------------------------ 场景
const stage = createStage(), { renderer, scene, camera } = stage;
const controls = new OrbitControls(camera, renderer.domElement);
Object.assign(controls, { enableDamping: true, dampingFactor: 0.07, minDistance: 0.07, maxDistance: 6, maxPolarAngle: Math.PI * 0.515, zoomToCursor: true, rotateSpeed: 0.7 });
const bodyGroup = new THREE.Group(), pelvis = new THREE.Group(); scene.add(bodyGroup); bodyGroup.add(pelvis);      // pelvis：裙腰、衬裙、上衣，跟着骨盆起落

const legs = [0, 1].map((k) => new LegCloth(meta, legPos, legNrm, k, sdf, sdfGrad));
const dispData = new Float32Array(legs[0].n * 2 * 4);
const dispTex = new THREE.DataTexture(dispData, meta.leg.simCols, meta.leg.simRows * 2, THREE.RGBAFormat, THREE.FloatType); dispTex.needsUpdate = true;
function circAt(leg, s) {                                                        // 沿腿 s 处的围长
  const { cols: C, rows: R, length } = meta.leg, o = (leg * C * R + Math.round(s / length * (R - 1)) * C) * 3; let c = 0;
  for (let i = 0; i < C; i++) { const a = o + i * 3, b = o + (i + 1) % C * 3; c += Math.hypot(legPos[a] - legPos[b], legPos[a + 1] - legPos[b + 1], legPos[a + 2] - legPos[b + 2]); }
  return c;
}
const tears = createTears(meta.leg.length, circAt);
const mats = makeMaterials(meta, dispTex, tears.tex, tears.texel, rig), U = mats.U;
const picks = [], feet = [], fabrics = [], pickPos = [], footData = readFoot(footB, rigData);
rig.bindSole(footData);
for (const k of [0, 1]) {
  const g = legGeometry(meta, legPos, legNrm, legAo, k);
  const skin = new THREE.Mesh(g, mats.skin(k)); skin.castShadow = skin.receiveShadow = true; skin.customDepthMaterial = mats.legDepth(k); skin.frustumCulled = false; bodyGroup.add(skin);
  const fab = new THREE.Mesh(g, mats.fabric(k)); fab.receiveShadow = true; fab.renderOrder = 2; fab.frustumCulled = false; bodyGroup.add(fab);
  fabrics.push(fab);
  const foot = createFoot(footData, k, mats, rig, g);
  feet.push(foot); bodyGroup.add(foot.mesh, foot.fabric, foot.pick);
  stage.contact.add(foot.mesh, mats.footUnder(k));
  // 解算网格：平时不显示，只用来做射线检测；勾选“线框”时画出来
  const posed = legs[k].x.slice(), pg = new THREE.BufferGeometry(); pickPos.push(posed); pg.setAttribute('position', new THREE.BufferAttribute(posed, 3).setUsage(THREE.DynamicDrawUsage));
  pg.setIndex(new THREE.BufferAttribute(legs[k].idx, 1)); pg.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, 0), 3);
  const pick = new THREE.Mesh(pg, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, wireframe: true, color: 0xffffff, transparent: true, opacity: 0.35 }));
  pick.visible = false; pick.userData.leg = k; pick.renderOrder = 3; pick.frustumCulled = false; bodyGroup.add(pick); picks.push(pick);
}
const pv = new THREE.Vector3();
function posePicks() {                                                           // 解算网格换算到当前姿势
  legs.forEach((l, k) => { const { x, rest, n } = l, out = pickPos[k]; for (let i = 0; i < n; i++) rig.poseLeg(k, pv.fromArray(x, i * 3), rest[i * 3 + 1]).toArray(out, i * 3); picks[k].geometry.attributes.position.needsUpdate = true; });
}

const HEELS = [['黑漆皮', 0x0b0b0d, 0.16, 1], ['裸色', 0xc79a80, 0.3, 0.7], ['酒红', 0x4d0a16, 0.2, 1], ['白', 0xe9e5df, 0.3, 0.6]];
const shoeMat = new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, clearcoatRoughness: 0.08, envMapIntensity: 1 });
const soleMat = new THREE.MeshPhysicalMaterial({ color: 0x15110f, roughness: 0.42, side: THREE.DoubleSide });
const shoes = new THREE.Group(); bodyGroup.add(shoes);
const underMat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'varying float vH; void main(){ vH = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: UNDER_FRAG });
{
  const p = new Float32Array(shoePosB), ix = new Uint32Array(shoeIdxB); let a = 0, b = 0;
  for (const [nv, ni, m] of meta.shoe) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p.slice(a * 3, (a + nv) * 3), 3));
    g.setIndex(new THREE.BufferAttribute(ix.slice(b, b + ni), 1)); g.computeVertexNormals(); a += nv; b += ni;
    const mesh = new THREE.Mesh(g, m ? soleMat : shoeMat); mesh.castShadow = mesh.receiveShadow = true; shoes.add(mesh); stage.contact.add(mesh, underMat);
  }
}
{ // 裙内的衬裙：深色不透明
  const S = 72, pos = [], ind = [], rows = [...meta.lining, [meta.lining.at(-1)[0], 0.001, 0.001, 0]];
  rows.forEach(([y, a, b, z], r) => {
    for (let k = 0; k < S; k++) {
      const t = k / S * Math.PI * 2; pos.push(a * Math.cos(t), y, b * Math.sin(t) + z);
      if (r) { const i = (r - 1) * S + k, e = (r - 1) * S + (k + 1) % S; ind.push(i, e, i + S, e, e + S, i + S); }
    }
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ind); g.computeVertexNormals();
  pelvis.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x17171b, roughness: 1, side: THREE.DoubleSide, envMapIntensity: 0.3 })));
}
const { SK, wind, stepSkirt, setSkirt, skMesh, skGeo } = createSkirt({ sdf: hipSdf, sdfGrad: hipGrad, computeNormals, scene, bodyGroup: pelvis });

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
const motion = createMotion(feet, bodyGroup, rig, fly);
let footGrab = false;
let grab = null, tension = 0, flight = null;
const state = { d: 20, tight: 0.6 };
const tearLimit = () => 0.215 - 0.06 * state.tight + 0.0005 * state.d;           // 越紧、越薄的丝袜越容易拉破
function setRay(ev) { mouse.set(ev.clientX / innerWidth * 2 - 1, -(ev.clientY / innerHeight) * 2 + 1); ray.setFromCamera(mouse, camera); }
const uvOf = (i) => { const { SC, SR, length } = legs[0]; return { u: (i % SC) / SC, s: ((i / SC) | 0) / (SR - 1) * length }; };
renderer.domElement.addEventListener('pointerdown', (ev) => {
  flight = null; if (ev.button !== 0) return;
  setRay(ev);
  if (grab || footGrab) return;
  if (pins.down(ev)) return;
  if (wear) posePicks();
  const hit = ray.intersectObjects(wear ? [...picks, skMesh] : [skMesh], false)[0];
  if (motion.down(ray, ev, hit?.distance ?? Infinity)) {
    footGrab = true; controls.enabled = false;
    renderer.domElement.setPointerCapture(ev.pointerId);
    renderer.domElement.style.cursor = 'grabbing'; $('hint').classList.add('gone');
    return;
  }
  if (!hit) return;
  const isSt = hit.object !== skMesh, cloth = isSt ? legs[hit.object.userData.leg] : SK, locked = isSt ? cloth.fixed : cloth.pinned;
  const local = isSt ? bodyGroup.worldToLocal(hit.point.clone()) : skMesh.worldToLocal(hit.point.clone()), seen = isSt ? pickPos[cloth.leg] : cloth.x;
  let best = hit.face.a, bd = 1e9;
  for (const i of [hit.face.a, hit.face.b, hit.face.c]) { const d = Math.hypot(seen[i * 3] - local.x, seen[i * 3 + 1] - local.y, seen[i * 3 + 2] - local.z); if (d < bd) { bd = d; best = i; } }
  if (locked[best] || (isSt && uvOf(best).s < U.uTopS.value + 0.01)) return;
  const src = isSt ? cloth.rest : cloth.x, R = isSt ? 0.0095 : 0.022, ids = [], off = [], cx = src[best * 3], cy = src[best * 3 + 1], cz = src[best * 3 + 2];
  for (let i = 0; i < cloth.n; i++) {
    if (locked[i]) continue;
    const dx = src[i * 3] - cx, dy = src[i * 3 + 1] - cy, dz = src[i * 3 + 2] - cz; if (dx * dx + dy * dy + dz * dz >= R * R) continue;
    ids.push(i);
    if (isSt) { cloth.free[i] = 0; off.push(dx * 0.6, dy * 0.6, dz * 0.6); } else { cloth.grabbed[i] = 1; off.push(dx, dy, dz); }     // 丝袜是用指尖捏起一小撮
  }
  const start = new THREE.Vector3(cloth.x[best * 3], cloth.x[best * 3 + 1], cloth.x[best * 3 + 2]);
  grab = { isSt, cloth, ids, off, centre: [cx, cy, cz], start, target: start.clone(), uv: isSt ? uvOf(best) : null, out: isSt ? new THREE.Vector3().fromArray(cloth.rn, best * 3) : null };
  plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(tmp).clone(), hit.point);
  controls.enabled = false; try { renderer.domElement.setPointerCapture(ev.pointerId); } catch (e) { /* 合成事件没有可捕获的指针 */ }
  renderer.domElement.style.cursor = 'grabbing'; $('hint').classList.add('gone');
}, true);
renderer.domElement.addEventListener('pointermove', (ev) => {
  if (footGrab) { motion.move(ev); return; }
  if (!grab) return;
  setRay(ev); if (!ray.ray.intersectPlane(plane, tmp)) return;
  if (grab.isSt) rig.unposeLeg(grab.cloth.leg, bodyGroup.worldToLocal(tmp), grab.centre[1]); else skMesh.worldToLocal(tmp);      // 解算在静止坐标里做
  const d = tmp.clone().sub(grab.start), len = d.length(), max = grab.isSt ? tearLimit() : 0.5;
  tension = Math.min(1, len / max);
  if (grab.isSt && len >= max) {                                                 // 拉过头：丝袜破了，手里的那块弹回去
    tears.tearAt(grab.cloth.leg, grab.uv.u, grab.uv.s, d.y); ripSound(); $('repair').hidden = false; release(); return;
  }
  if (len > max) d.setLength(max);
  if (grab.isSt) d.addScaledVector(grab.out, len * 0.5);                         // 手指捏起布料时总会往外提一点
  grab.target.copy(grab.start).add(d);
});
function release() {
  if (footGrab) { motion.release(); footGrab = false; controls.enabled = true; renderer.domElement.style.cursor = ''; }
  if (!grab) return;
  if (grab.isSt) grab.cloth.free.fill(1); else SK.grabbed.fill(0);
  grab = null; controls.enabled = true; renderer.domElement.style.cursor = '';
}
addEventListener('pointerup', release); addEventListener('pointercancel', release);

// ------------------------------------------------------------------ 镜头：绕着目标走弧线，不会从腿里穿过去
const VIEWS = {
  full: [[-0.62, 0.62, 2.78], [0, 0.505, 0]], back: [[0.75, 0.6, -2.75], [0, 0.505, 0]], side: [[-2.35, 0.55, 1.2], [0, 0.44, 0.03]],
  knee: [[-0.40, 0.56, 0.98], [-0.01, 0.46, 0.02]], foot: [[0.40, 0.43, 0.80], [0, 0.066, 0.05]], macro: [[-0.115, 0.415, 0.205], [-0.062, 0.40, 0.03]],
};
const sa = new THREE.Spherical(), sb = new THREE.Spherical();
function fly(name, instant) {
  const [p, t] = name === 'foot' && heels ? [[.444, .514, .892], [0, .068, .087]] : VIEWS[name], p1 = new THREE.Vector3(...p), t1 = new THREE.Vector3(...t);
  if (innerWidth <= 720) {                                                       // 手机上面板占了下半屏：退远一点，让同样的内容落进剩下的画面
    const k = (innerHeight - 60) / Math.max(160, $('panel').getBoundingClientRect().top - 60) * Math.tan(12 * Math.PI / 180) / Math.tan(camera.fov * Math.PI / 360);
    p1.sub(t1).multiplyScalar(Math.max(1, k)).add(t1);
  }
  if (name === 'foot') {
    const visibleWidth = innerWidth - (innerWidth > 720 && !$('panel').classList.contains('folded') ? 308 : 0);
    const distance = .365 * innerHeight / (2 * visibleWidth * Math.tan(camera.fov * Math.PI / 360));
    if (p1.distanceTo(t1) < distance) p1.sub(t1).setLength(distance).add(t1);
  }
  if (instant) { camera.position.copy(p1); controls.target.copy(t1); flight = null; return; }
  sa.setFromVector3(camera.position.clone().sub(controls.target)); sb.setFromVector3(p1.sub(t1));
  let dth = sb.theta - sa.theta; dth -= Math.round(dth / (2 * Math.PI)) * 2 * Math.PI;
  flight = { k: 0, t0: controls.target.clone(), t1, r0: Math.log(sa.radius), r1: Math.log(sb.radius), f0: sa.phi, f1: sb.phi, h0: sa.theta, dth };
}
function stepFlight(dt) {
  const f = flight; f.k = Math.min(1, f.k + dt / 1.1); const e = f.k * f.k * (3 - 2 * f.k);
  controls.target.lerpVectors(f.t0, f.t1, e);
  camera.position.setFromSphericalCoords(Math.exp(f.r0 + (f.r1 - f.r0) * e), f.f0 + (f.f1 - f.f0) * e, f.h0 + f.dth * e).add(controls.target);
  if (f.k >= 1) flight = null;
}
renderer.domElement.addEventListener('wheel', () => { flight = null; }, { passive: true });
for (const b of $('views').children) b.onclick = () => fly(b.dataset.v);

// ------------------------------------------------------------------ 面板
const COLORS = [['墨黑', 0x08080a], ['烟灰', 0x3d3d42], ['咖啡', 0x2e1a12], ['裸肤', 0xb57f60], ['奶茶', 0xcfa58a], ['象牙白', 0xeee8de], ['藏青', 0x0d1530], ['酒红', 0x3a0711], ['墨绿', 0x0c2419], ['藕粉', 0xd79aa0]];
const SKINS = [['白皙', 0xfbdcd2], ['自然', 0xe3b193], ['小麦', 0xbd8560], ['深色', 0x74462f]];
const LENGTHS = [['连裤袜', 0, 0.03], ['过膝袜', 0.262, 0.05], ['小腿袜', 0.445, 0.034], ['短袜', 0.69, 0.028]];      // 名称, 袜口位置（沿腿，米）, 罗口宽
const css = (h) => '#' + h.toString(16).padStart(6, '0');
let ready = false;
function swatches(box, list, hex, pick, on = 0) {
  list.forEach((item, i) => {
    const d = document.createElement('button'), h = hex(item); d.type = 'button'; d.className = 'sw' + (i === on ? ' on' : ''); d.title = item[0]; d.setAttribute('aria-label', item[0]);
    if (h) d.style.background = h; else d.classList.add('none');
    d.onclick = () => { pick(item, i); box.querySelectorAll('.sw').forEach((q) => q.classList.remove('on')); d.classList.add('on'); };
    box.appendChild(d); if (i === on) pick(item, i);
  });
}
const patCache = {}, words = { ...WORDS }, pattern = (n) => (patCache[n] ??= makePattern(n, words[n]));
let worded = null;
$('word').oninput = (e) => {                                                     // 改印在袜子上的字
  words[worded] = e.target.value.trim() || WORDS[worded]; const old = patCache[worded]; delete patCache[worded]; U.uPat.value = pattern(worded); old?.dispose(); drawCards();
};
function setDenier(D) { state.d = D; U.uDen.value = D; U.uYarn.value = yarnRadius(D); $('denier').value = D; $('denierV').textContent = D + ' D'; }
function setGloss(g) { U.uGloss.value = g; $('gloss').value = g; }
function setStyle(st) {
  setDenier(st.d); setGloss(st.gloss);
  U.uPatAmt.value = st.pat ? st.amt : 0; U.uPat.value = pattern(st.pat ?? 'none'); if (st.rep) U.uPatRep.value.set(st.rep[0], st.rep[1]); U.uPatOne.value.set(st.rep?.[2] ?? 0, st.rep?.[2] ? st.rep[2] + st.rep[1] : 0, +TEXT.has(st.pat));
  U.uRib.value = st.rib ?? 0; U.uSeam.value = st.seam ?? 0; U.uNet.value.set(...(st.net ?? [0, 0]));
  worded = st.pat in WORDS ? st.pat : null; $('wordRow').hidden = !worded; if (worded) { $('word').value = words[worded] === WORDS[worded] ? '' : words[worded]; $('word').placeholder = WORDS[worded]; }
  $('styleName').textContent = st.name;
  document.querySelectorAll('.card').forEach((q) => { const on = q.dataset.id === st.id; q.classList.toggle('on', on); q.setAttribute('aria-pressed', String(on)); });
}
function drawCards() {                                                           // 款式缩略图跟着袜子颜色和肤色一起变
  if (!ready) return;
  const col = U.uColor.value.getStyle(), skin = U.uSkin.value.getStyle();
  document.querySelectorAll('.card canvas').forEach((c, i) => {
    const st = STYLES[i], g = c.getContext('2d'), W = c.width, H = c.height;
    g.globalAlpha = 1; g.fillStyle = skin; g.fillRect(0, 0, W, H); g.fillStyle = g.strokeStyle = col;
    if (st.net) {
      g.lineWidth = 2.4; g.beginPath();
      for (let k = -8; k < 16; k++) { g.moveTo(k * 15, 0); g.lineTo(k * 15 + H * 0.62, H); g.moveTo(k * 15, 0); g.lineTo(k * 15 - H * 0.62, H); } g.stroke();
    } else { g.globalAlpha = Math.min(0.94, 1 - Math.pow(1 - 0.018, st.d * 1.35)); g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
    if (st.pat) {
      const o = document.createElement('canvas'), im = pattern(st.pat).image, [cut, cx] = st.thumb ?? [im.width, .5]; o.width = o.height = 512; const h = o.getContext('2d', { willReadFrequently: true }); if (TEXT.has(st.pat)) { h.translate(0, 512); h.scale(1, -1); }
      h.drawImage(im, im.width * cx - cut / 2, st.thumb ? 560 : 0, cut, cut, 0, 0, 512, 512); h.setTransform(1, 0, 0, 1, 0, 0);
      const px = h.getImageData(0, 0, 512, 512); for (let q = 0; q < px.data.length; q += 4) px.data[q + 3] = px.data[q]; h.putImageData(px, 0, 0);
      h.globalCompositeOperation = 'source-in'; h.fillStyle = col; h.fillRect(0, 0, 512, 512);
      const z = { stripes: 26, floral: 92, letters: 150, script: 84, sidetext: 96, leopard: 84 }[st.pat] ?? 56; g.globalAlpha = st.amt; for (let x = 0; x < W; x += z) for (let y = 0; y < H; y += z * (st.ar ?? 1)) g.drawImage(o, x, y, z, z * (st.ar ?? 1)); g.globalAlpha = 1;
    }
    if (st.seam) g.fillRect(W / 2 - 1.5, 0, 3, H);
    if (st.rib) { g.fillStyle = 'rgba(255,255,255,.13)'; for (let x = 0; x < W; x += 9) g.fillRect(x, 0, 4, H); }
    const sh = g.createLinearGradient(0, 0, W, 0);
    for (const [p, a] of [[0, 'rgba(0,0,0,.62)'], [0.24, 'rgba(0,0,0,.08)'], [0.42, `rgba(255,255,255,${0.05 + 0.42 * st.gloss})`], [0.62, 'rgba(0,0,0,.05)'], [1, 'rgba(0,0,0,.7)']]) sh.addColorStop(p, a);
    g.fillStyle = sh; g.fillRect(0, 0, W, H);
  });
}
for (const st of STYLES) {
  const b = document.createElement('button'), c = document.createElement('canvas'), s = document.createElement('span');
  b.type = 'button'; b.className = 'card'; b.dataset.id = st.id; c.width = 96; c.height = 104; s.textContent = st.name; b.append(c, s); b.onclick = () => setStyle(st); $('styles').appendChild(b);
}
swatches($('colors'), COLORS, (c) => css(c[1]), ([n, h]) => { U.uColor.value.setHex(h); $('colorName').textContent = n; drawCards(); });
swatches($('skins'), SKINS, (c) => css(c[1]), ([, h]) => { U.uSkin.value.setHex(h); drawCards(); });
swatches($('polish'), [['原色', null], ['玫瑰', 0xbb5863], ['红棕', 0x7d1d26], ['奶白', 0xfff0df], ['墨蓝', 0x172135], ['松绿', 0x266962]],
  c => c[1] && css(c[1]), ([, h]) => { U.uPaint.value = h ? 1 : 0; if (h) U.uPolish.value.setHex(h); });
const flats = await createShoes({ rig, stage, group: bodyGroup, mats, feet });
const pins = createPins({ rig, holes: flats.holes, group: bodyGroup, camera, dom: renderer.domElement, panel: $('pinPanel'), busy: (on) => { controls.enabled = !on; $('hint').classList.add('gone'); } });
const shoePick = {};
function shoeColors() {                                                          // 每种鞋各自记住选过的颜色
  $('shoes').replaceChildren(); $('shoeRow').hidden = shoe === 'none'; $('shoeName').textContent = SHOES[shoe]?.name ?? '不穿鞋'; if (shoe === 'none') return;
  swatches($('shoes'), heels ? HEELS : SHOES[shoe].colors, (c) => css(c[1]), (c, i) => {
    shoePick[shoe] = i; if (heels) { shoeMat.color.setHex(c[1]); shoeMat.roughness = c[2]; shoeMat.clearcoat = c[3]; } else flats.color(shoe, c);
  }, shoePick[shoe] ?? 0);
}
swatches($('skirts'), SKIRTS, (c) => c[1], (_, i) => setSkirt(i), 1);
swatches($('bgs'), BACKDROPS.map((b) => [b.name, b.hi]), (c) => css(c[1]), (_, i) => stage.setBackdrop(i, U));
let lengthChoice = 0;
function selectLength(i) {
  lengthChoice = i;
  const [, top, cuff] = LENGTHS[i];
  U.uTopS.value = top;
  U.uCuff.value = cuff;
  Array.from($('lengths').children).forEach((q, j) => q.classList.toggle('on', j === i));
}
LENGTHS.forEach(([name], i) => {
  const b = document.createElement('button'); b.type = 'button'; b.textContent = name; b.className = i ? '' : 'on'; $('lengths').appendChild(b);
  b.onclick = () => selectLength(i);
});
ready = true; setStyle(STYLES[0]); drawCards();
const bind = (id, fn) => { $(id).oninput = (e) => fn(+e.target.value); fn(+$(id).value); };
$('denier').oninput = (e) => setDenier(+e.target.value);
$('gloss').oninput = (e) => setGloss(+e.target.value);
bind('tight', (t) => { state.tight = t; U.uLoose.value = 1.15 - 1.05 * t; for (const l of legs) l.soft = 0.25 + (1 - t) * 2.6; });
bind('wind', (w) => { wind.strength = w; });
$('wire').onchange = (e) => { for (const p of picks) p.visible = !!wear && e.target.checked; };
$('fold').onclick = () => { const f = $('panel').classList.toggle('folded'); $('fold').setAttribute('aria-expanded', String(!f)); $('fold').textContent = f ? '展开' : '收起'; };
let twistT = -1;
$('twist').onclick = () => { twistT = 0; };
$('repair').onclick = () => { tears.repair(); $('repair').hidden = true; };
function dress(legwear, kind) {
  const was = heels, first = !shoePick.ready; release(); wear = legwear; shoe = kind; heels = kind === 'heels';
  const reframe = was !== heels && controls.target.y < .15;
  U.uWear.value = wear; U.uShoe.value = +heels; shoes.visible = heels; flats.show(kind); pins.show(kind === 'clog'); shoeColors();
  $('footPanel').hidden = heels; $('stockPanel').hidden = !wear;
  Array.from($('wear').children).forEach((b, i) => { b.classList.toggle('on', wear === i); b.setAttribute('aria-pressed', String(wear === i)); });
  $('shoeKinds').querySelectorAll('button').forEach((b) => { const on = b.dataset.id === shoe; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  motion.setWear(!heels, wear === 1, SHOES[kind]); if (heels) rig.rest(); selectLength(lengthChoice);
  for (const [k, l] of legs.entries()) {
    l.reset();
    const cut = Math.floor(JOIN / meta.leg.subdiv);
    l.fixed.fill(0, l.SC * 2); l.fixed.fill(1, l.SC * (heels ? l.toe : cut - 1));
    picks[k].geometry.setDrawRange(0, heels ? Infinity : cut * l.SC * 6);
    picks[k].visible = !!wear && $('wire').checked;
    fabrics[k].geometry.setDrawRange(0, heels ? Infinity : JOIN * meta.leg.cols * 6);
    fabrics[k].visible = !!wear;
    feet[k].mesh.visible = !heels; feet[k].fabric.visible = !heels && !!wear;
  }
  if (reframe) fly('foot');
  $('hint').textContent = wear ? '拖动丝袜或裙摆，滚轮放大查看针脚。' : heels ? '拖动裙摆，拖空白处旋转视角。' : SHOES[kind]?.closed ? '拖动鞋子摆姿，拖空白处旋转视角。' : '拖动脚趾或脚背摆姿，拖空白处旋转视角。';
  if (kind !== 'none' && controls.target.y > .3 && !first && was === heels && kind !== dress.last) fly('foot'); dress.last = kind; shoePick.ready = true;
}
Array.from($('wear').children).forEach((b, i) => { b.onclick = () => dress(i, shoe); });
let asked = 0;
async function pickShoe(id, b) {                                                 // 第一次穿要先取数据；取的过程中又点了别的，以最后一次为准
  const n = ++asked;
  if (!flats.loaded(id)) { b?.classList.add('busy'); try { await flats.load(id); } catch { if (n === asked) $('shoeName').textContent = '没有加载成功，再点一次'; return; } finally { b?.classList.remove('busy'); } }
  if (n === asked) dress(wear, id);
}
for (const [title, ids] of [['', ['none']], ...SHELF]) {
  if (title) { const h = document.createElement('small'); h.textContent = title; $('shoeKinds').appendChild(h); }
  for (const id of ids) { const b = document.createElement('button'); b.type = 'button'; b.dataset.id = id; b.textContent = SHOES[id]?.name ?? '不穿鞋'; b.onclick = () => pickShoe(id, b); $('shoeKinds').appendChild(b); }
}
dress(0, 'none');
$('reset').onclick = () => {
  motion.reset();
  release(); for (const l of legs) l.reset();
  SK.x.set(SK.calm); SK.p.set(SK.calm); SK.v.fill(0); twistT = -1; bodyGroup.rotation.y = 0; $('repair').onclick(); fly('full');
};

// ------------------------------------------------------------------ 主循环
fly('foot', true); $('loading').remove(); setTimeout(flats.prefetch, 1500);
const clock = new THREE.Clock(); let acc = 0, frames = 0, fpsT = 0, shownTension = 0, slow = 0, time = 0;
const shove = [0, 0, 0], lastPelvis = new THREE.Vector3(NaN), pelvisV = new THREE.Vector3(), pq = new THREE.Quaternion();
function followPelvis(dt) {                                                      // 裙腰跟着骨盆走，裙摆因惯性慢半拍
  const b = rig.body; pelvis.position.set(b.x, b.y, b.z); skMesh.position.copy(pelvis.position).applyAxisAngle(THREE.Object3D.DEFAULT_UP, bodyGroup.rotation.y);
  if (dt > 1e-4 && lastPelvis.x === lastPelvis.x) {
    const s = 1 / Math.max(dt, 1 / 120), n = [0, 1, 2].map((k) => THREE.MathUtils.clamp((skMesh.position.getComponent(k) - lastPelvis.getComponent(k)) * s, -.6, .6));
    n.forEach((v, k) => { shove[k] += (v - pelvisV.getComponent(k)) * .8; pelvisV.setComponent(k, v); });
  }
  if (dt > 1e-4 || lastPelvis.x !== lastPelvis.x) lastPelvis.copy(skMesh.position);
  const c = stage.contact; c.rotation = bodyGroup.rotation.y; c.centre.set(0, 0, 0); if (!heels) for (const l of rig.legs) c.centre.addScaledVector(l.ankle1, .5); c.centre.y = 0; c.centre.z += heels ? .08 : .05; c.centre.applyAxisAngle(THREE.Object3D.DEFAULT_UP, bodyGroup.rotation.y);
}
// 当前姿势下到身体表面的大致距离，只用来挡镜头
function bodyDist(x, y, z) {
  let d = 9; const b = rig.body;
  if (y > .9 + b.y) return sdf(x - b.x, y - b.y, z - b.z);
  for (const l of rig.legs) {
    if ((x < (l.hip1.x + l.ankle1.x) / 2 - l.s * .06) === (l.s > 0) && heels) continue;
    if (!heels && y < l.ankle1.y + .06) { pv.set(x, y, z).sub(l.ankle1).applyQuaternion(pq.copy(l.qF).conjugate()).add(l.ankle); d = Math.min(d, Math.hypot(Math.max(Math.abs(pv.x) - .026, 0), Math.max(Math.abs(pv.y - rig.floor - .03) - .014, 0), Math.max(Math.abs(pv.z - .046) - .09, 0)) - .018); if (y < .06) continue; }
    pv.set(x, y, z); rig.unposeLeg(l.k, pv, l.knee.y + (y - l.knee1.y)); if (heels || pv.y > rig.legs[l.k].A.y + .03) d = Math.min(d, sdf(pv.x, pv.y, pv.z));
  }
  return d;
}
const bodyGrad = gradOf(bodyDist);
let shift = null;
function layout() {                                                              // 面板占掉的地方不算画面：把腿摆到剩余区域的正中
  const r = $('panel').getBoundingClientRect(), wide = innerWidth > 720, open = !$('panel').classList.contains('folded');
  const tx = wide && open ? (innerWidth - r.left) / 2 : 0, ty = !wide && open ? (innerHeight - r.top) / 2 - 28 : 0;
  shift = shift ? [shift[0] + (tx - shift[0]) * 0.15, shift[1] + (ty - shift[1]) * 0.15] : [tx, ty];
  camera.setViewOffset(innerWidth, innerHeight, shift[0], shift[1], innerWidth, innerHeight);
}
function tick(real) {
  motion.step(real); pins.update(); followPelvis(real);
  const dt = 1 / 60; acc = Math.min(acc + real, dt * 2); time += real;
  while (acc >= dt) {
    acc -= dt;
    if (twistT >= 0) { twistT += dt; bodyGroup.rotation.y = 0.8 * Math.sin(twistT * 4.6) * Math.exp(-twistT * 0.85); if (twistT > 5) { twistT = -1; bodyGroup.rotation.y = 0; } }
    for (const l of legs) l.step(dt, grab && grab.cloth === l ? grab : null);
    let cone = null;
    if (grab && grab.isSt) {                                                     // 被拉起的丝袜把裙摆顶开
      const L = grab.cloth.leg, off = rig.body, y0 = grab.centre[1], g = rig.poseLeg(L, grab.target.clone(), y0).sub(off), c = rig.poseLeg(L, new THREE.Vector3().fromArray(grab.centre), y0).sub(off).toArray();
      const a = bodyGroup.rotation.y, ca = Math.cos(a), sn = Math.sin(a), pull = Math.hypot(g.x - c[0], g.y - c[1], g.z - c[2]);
      if (pull > 0.03) cone = { tx: g.x * ca + g.z * sn, ty: g.y, tz: -g.x * sn + g.z * ca, cx: c[0] * ca + c[2] * sn, cy: c[1], cz: -c[0] * sn + c[2] * ca, r: Math.min(0.05 + 0.6 * pull, 0.17) };
    }
    stepSkirt(dt, grab && !grab.isSt ? grab : null, bodyGroup.rotation.y, cone, shove);
    shove.fill(0);
  }
  legs.forEach((l, k) => { if (l.dirty) { l.writeDisp(dispData); dispTex.needsUpdate = true; } });
  if (picks[0].visible) posePicks();
  computeNormals(SK.idx, SK.x, SK.nrm); skGeo.attributes.position.needsUpdate = skGeo.attributes.normal.needsUpdate = true;
  if (!grab) tension *= 0.8;
  if (Math.abs(tension - shownTension) > 0.004) {
    shownTension = tension; const el = $('tension');
    el.classList.toggle('show', tension > 0.03); el.firstElementChild.style.width = (tension * 100).toFixed(1) + '%'; el.classList.toggle('hot', !!grab && grab.isSt && tension > 0.8);
  }
  layout();
  if (flight) stepFlight(real);
  controls.update();
  const p = bodyGroup.worldToLocal(tmp.copy(camera.position)), d = bodyDist(p.x, p.y, p.z);
  if (d < 0.05) { const g = bodyGrad(p.x, p.y, p.z), k = 0.05 - d; p.x += g[0] * k; p.y += g[1] * k; p.z += g[2] * k; camera.position.copy(bodyGroup.localToWorld(p)); }      // 镜头不钻进腿里
  stage.render(time);
}
function frame() {
  const raw = clock.getDelta(); tick(Math.min(raw, 0.05));
  frames++; fpsT += raw;
  if (fpsT > 0.5) {
    const f = frames / fpsT; $('fps').textContent = Math.round(f) + ' FPS'; frames = 0; fpsT = 0;
    if (document.hasFocus() && f > 6 && f < 28) { if (++slow > 6) { stage.lowerQuality(); slow = 0; } } else slow = 0;                                             // 持续掉帧就降分辨率
  }
  requestAnimationFrame(frame);
}
window.__sim = { dress, pickShoe,  legs, feet, motion, rig,  SK, U, camera, controls, bodyGroup, tears, tick, pins, fly, setStyle, STYLES, state, stage, grabState: () => grab };
frame();

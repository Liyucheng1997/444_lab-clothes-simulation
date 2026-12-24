// 洞洞鞋上的装饰扣：从面板拖到鞋孔上，松手就插好；再拖可以换孔，拖离鞋子就拿掉。装饰扣跟着鞋一起弯、一起抬。
import * as THREE from 'three';
import { CATALOG, CHARM_BY_ID, buildCharm, buildPreview, disposeCharm } from './charms.js';

const REACH = 34, SNAP = 13;                                                     // 拖动时吸附到孔的距离、直接点孔的距离（像素）

export function createPins({ rig, holes, group, camera, dom, panel, busy }) {
  const root = new THREE.Group(); root.visible = false; group.add(root);
  const state = { id: CATALOG[0].id, pal: 0 }, thumbs = new Map(), wp = new THREE.Vector3(), wn = new THREE.Vector3(), q = new THREE.Vector3(), M = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), sc = new THREE.Vector3();
  const ring = new THREE.RingGeometry(1.12, 1.62, 28), ringMat = new THREE.MeshBasicMaterial({ color: 0x2f7cf6, transparent: true, opacity: .75, side: THREE.DoubleSide, depthWrite: false }), hotMat = ringMat.clone(); hotMat.color.setHex(0xff8a3d); hotMat.opacity = 1;
  const slots = [];
  for (const l of rig.legs) holes.forEach((h, i) => {                            // 每个孔三个参考点：孔口、沿轴向外、往脚踝方向，用和鞋一样的骨骼权重带着走
    const n = new THREE.Vector3(...h.n), up = new THREE.Vector3(0, 0, -1).addScaledVector(n, n.z).normalize(), p = new THREE.Vector3(...h.p).addScaledVector(n, h.t / 2), pts = [p, p.clone().addScaledVector(n, .01), p.clone().addScaledVector(up, .01)];
    const s = { l, i, r: h.r, hole: { radius: h.r, thickness: h.t }, node: new THREE.Group(), ring: new THREE.Mesh(ring, ringMat), put: null, data: { pos: Float32Array.from(pts.flatMap((v) => v.toArray())), phi: [1, 1, 1], joint: [...h.j, ...h.j, ...h.j], weight: [...h.w, ...h.w, ...h.w] } };
    s.ring.scale.setScalar(h.r); s.ring.position.z = h.r * .85; s.ring.visible = false; s.ring.renderOrder = 4; s.node.matrixAutoUpdate = false; s.node.add(s.ring); root.add(s.node); slots.push(s);
  });

  function update() {
    if (!root.visible) return;
    for (const s of slots) {
      if (!s.put && !s.ring.visible && !s.ghost) continue; place(s);
    }
  }
  function place(s) {
    rig.footPoint(s.l, s.data, 0, wp); rig.footPoint(s.l, s.data, 1, a); rig.footPoint(s.l, s.data, 2, b); Z.subVectors(a, wp).normalize(); Y.subVectors(b, wp); Y.addScaledVector(Z, -Y.dot(Z)).normalize(); X.crossVectors(Y, Z); s.node.matrix.makeBasis(X, Y, Z).setPosition(wp); s.node.matrixWorldNeedsUpdate = true;
  }

  // —— 屏幕上找孔：朝着镜头、没被小腿挡住、离指针最近
  const seg = (o, d, p0, p1) => { let best = 9; for (let k = 0; k <= 12; k++) { q.lerpVectors(p0, p1, k / 12).sub(o); const t = q.dot(d); if (t > 0) best = Math.min(best, Math.sqrt(Math.max(q.lengthSq() - t * t, 0))); } return best; };
  function find(x, y, reach, want) {
    let hit = null, bd = reach; const r = dom.getBoundingClientRect(); group.updateMatrixWorld(true); const eye = group.worldToLocal(sc.copy(camera.position)).clone();
    for (const s of slots) {
      if (want && !want(s)) continue; place(s); wp.setFromMatrixPosition(s.node.matrix); wn.setFromMatrixColumn(s.node.matrix, 2); const v = eye.clone().sub(wp), far = v.length(); v.divideScalar(far); if (wn.dot(v) < .12) continue;
      if (rig.legs.some((l) => seg(wp.clone(), v, l.ankle1, l.knee1) < .034)) continue;
      const w = group.localToWorld(wp.clone()).project(camera), px = (w.x * .5 + .5) * r.width + r.left, py = (-w.y * .5 + .5) * r.height + r.top, d = Math.hypot(px - x, py - y), size = s.r * 1.7 / far / Math.tan(camera.fov * Math.PI / 360) * r.height / 2; if (d < Math.max(bd, want ? 0 : 0) || (d < size && d < bd + size)) { if (!hit || d < hit.d) { hit = { s, d }; bd = Math.min(bd, d); } }
    }
    return hit?.s ?? null;
  }

  function insert(s, id, pal) { pull(s); s.put = { id, pal, mesh: buildCharm(id, pal, s.hole) }; s.node.add(s.put.mesh); count(); }
  function pull(s) { if (!s.put) return null; const { id, pal, mesh } = s.put; s.node.remove(mesh); disposeCharm(mesh); s.put = null; count(); return { id, pal }; }

  // —— 拖动
  let drag = null;
  const over = (x, y) => { const e = document.elementFromPoint(x, y); return e === dom; };
  function ghost(s) {
    if (drag.over === s) return; const o = drag.over; if (o) { if (o.ghost) { o.node.remove(o.ghost); disposeCharm(o.ghost); o.ghost = null; } if (o.put) o.put.mesh.visible = true; o.ring.material = ringMat; }
    drag.over = s; if (s) { s.ghost = buildCharm(drag.id, drag.pal, s.hole); s.node.add(s.ghost); if (s.put) s.put.mesh.visible = false; s.ring.material = hotMat; } drag.el.style.opacity = s ? .25 : 1;
  }
  function start(id, pal, x, y, from) {
    const el = document.createElement('img'); el.src = thumb(id, pal); el.className = 'pin-ghost'; el.alt = ''; document.body.appendChild(el); drag = { id, pal, el, over: null, from }; for (const s of slots) s.ring.visible = true; move({ clientX: x, clientY: y });
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', cancel); dom.style.cursor = 'grabbing'; busy(true);
  }
  function move(e) { drag.el.style.transform = `translate(${e.clientX}px, ${e.clientY}px) translate(-50%, -50%)`; ghost(over(e.clientX, e.clientY) ? find(e.clientX, e.clientY, REACH) : null); }
  function finish(put) {
    removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', cancel); const d = drag, s = d.over; ghost(null); d.el.remove(); drag = null; for (const k of slots) k.ring.visible = false; dom.style.cursor = ''; busy(false);
    if (put && s) insert(s, d.id, d.pal); else if (!put && d.from) insert(d.from, d.id, d.pal);
  }
  const end = () => finish(true), cancel = () => finish(false);
  /** 按下后移动超过几个像素才算拖，否则是点 */
  function arm(e, onDrag, onTap) {
    const x = e.clientX, y = e.clientY, mv = (v) => { if (Math.hypot(v.clientX - x, v.clientY - y) > 5) { off(); onDrag(v); } }, up = () => { off(); onTap?.(); }, no = () => { off(); busy(false); }, off = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', no); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', no);
  }
  /** 画布上按下：按在装饰扣上就接管，返回 true；点空孔（没拖动）则插上当前选中的那款 */
  function down(e) {
    if (!root.visible || drag) return false; const s = find(e.clientX, e.clientY, SNAP, (k) => k.put);
    if (s) { busy(true); arm(e, (v) => { const c = pull(s); start(c.id, c.pal, v.clientX, v.clientY, s); }, () => { pull(s); busy(false); }); return true; }
    const h = find(e.clientX, e.clientY, SNAP, (k) => !k.put); if (h) { const x = e.clientX, y = e.clientY, up = (v) => { if (Math.hypot(v.clientX - x, v.clientY - y) < 5 && !h.put) insert(h, state.id, state.pal); }; addEventListener('pointerup', up, { once: true }); }
    return false;
  }

  // —— 面板：缩略图用一个临时的小渲染器画
  let small = null;
  function thumb(id, pal) {
    const key = id + pal; if (thumbs.has(key)) return thumbs.get(key);
    if (!small) {
      const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, .1, 20); r.setPixelRatio(1); r.setSize(144, 144); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05; cam.position.set(0, .3, 4.7); cam.lookAt(0, 0, .15);
      const room = new THREE.Scene(); room.add(new THREE.Mesh(new THREE.BoxGeometry(9, 9, 9), new THREE.MeshBasicMaterial({ color: 0x9a948c, side: THREE.BackSide }))); for (const [x, y, z] of [[-3, 3, 2.5], [3.4, 1.5, 2]]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 3), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 5, 5), side: THREE.DoubleSide })); p.position.set(x, y, z); p.lookAt(0, 0, 0); room.add(p); }
      const pm = new THREE.PMREMGenerator(r); scene.environment = pm.fromScene(room, .03).texture; pm.dispose(); const l = new THREE.DirectionalLight(0xffffff, 1.9); l.position.set(-1.4, 2, 2.6); scene.add(l, new THREE.HemisphereLight(0xffffff, 0x999080, .7)); small = { r, scene, cam };
    }
    const g = buildPreview(id, pal); g.rotation.set(-.30, .36, 0); small.scene.add(g); small.r.render(small.scene, small.cam); const url = small.r.domElement.toDataURL(); small.scene.remove(g); disposeCharm(g); thumbs.set(key, url); return url;
  }
  const grid = panel.querySelector('.pin-grid'), pals = panel.querySelector('.pin-pals'), num = panel.querySelector('em'); let built = false;
  function count() { const n = slots.filter((s) => s.put).length; num.textContent = n ? `已装 ${n} 个` : ''; }
  function choose(id, pal = id === state.id ? state.pal : 0) {
    state.id = id; state.pal = pal; for (const t of grid.children) { const on = t.dataset.id === id; t.classList.toggle('on', on); t.setAttribute('aria-pressed', String(on)); if (on) t.firstChild.src = thumb(id, pal); }
    const list = CHARM_BY_ID[id].palettes; pals.parentElement.hidden = list.length < 2;
    pals.replaceChildren(...list.map((c, i) => { const d = document.createElement('button'); d.type = 'button'; d.className = 'sw' + (i === pal ? ' on' : ''); d.setAttribute('aria-label', `配色 ${i + 1}`); d.style.background = c[1] ? `linear-gradient(135deg, ${c[0]} 50%, ${c[1]} 50%)` : c[0]; d.onclick = () => choose(id, i); return d; }));
  }
  function build() {
    built = true;
    for (const c of CATALOG) {
      const t = document.createElement('button'), im = document.createElement('img'), n = document.createElement('span'); t.type = 'button'; t.dataset.id = c.id; im.src = thumb(c.id, 0); im.alt = ''; im.draggable = false; n.textContent = c.name; t.append(im, n); t.onclick = () => choose(c.id);
      t.addEventListener('pointerdown', (e) => { if (e.button) return; if (t.hasPointerCapture?.(e.pointerId)) t.releasePointerCapture(e.pointerId); choose(c.id); arm(e, (v) => start(state.id, state.pal, v.clientX, v.clientY, null)); }); grid.appendChild(t);
    }
    choose(state.id, 0);
  }
  function random() {
    for (const s of slots) pull(s); const pool = [...CATALOG];
    for (const l of rig.legs) { const free = slots.filter((s) => s.l === l), n = 5 + Math.floor(Math.random() * 4); for (let i = 0; i < n; i++) { const s = free.splice(Math.floor(Math.random() * free.length), 1)[0], c = pool[Math.floor(Math.random() * pool.length)]; insert(s, c.id, Math.floor(Math.random() * c.palettes.length)); } }
  }
  panel.querySelector('.pin-random').onclick = random; panel.querySelector('.pin-clear').onclick = () => { for (const s of slots) pull(s); };
  return { show(on) { if (drag && !on) finish(false); root.visible = on; panel.hidden = !on; if (on && !built) build(); }, update, down, slots, insert, pull, random, find, get dragging() { return !!drag; } };
}

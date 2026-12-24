// 双脚动作。每个动作只描述“脚往哪放、怎么滚、脚趾怎么用力”，膝、髋和重心由 rig.js 反求。
// 自然感来自四处：人手式的缓动（起步慢、中段快、收得稳），脚趾比脚踝慢半拍，重心先移走脚才离地，每一轮的幅度和快慢都略有不同。
import * as THREE from 'three';
import { neutralBody, neutralFoot } from './rig.js';

const $ = id => document.getElementById(id);
const { sin, cos, PI, max, min, abs, floor } = Math, TAU = 2 * PI;
const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;

const ease = x => { x = clamp(x, 0, 1); return x * x * x * (10 - 15 * x + 6 * x * x); };      // 最小加加速度：人的肢体从一点移到另一点的速度曲线
/** 关键帧 [时刻, 数值, 时刻, 数值, …]，之间用 ease 过渡，两端保持 */
function key(t, k) {
  if (t <= k[0]) return k[1];
  for (let i = 2; i < k.length; i += 2) if (t <= k[i]) return lerp(k[i - 1], k[i + 1], ease((t - k[i - 2]) / (k[i] - k[i - 2])));
  return k[k.length - 1];
}
const hash = n => { const x = sin(n * 127.1 + 11.7) * 43758.5453; return x - floor(x); };
const drift = (t, s) => (sin(t * .83 + s * 5.1) + .62 * sin(t * 1.37 + s * 2.3) + .38 * sin(t * 2.29 + s * 7.7)) / 2;    // 站着不动时身体也在慢慢晃

// ctx: t 秒，n 轮数，on(k) 这只脚是否参与，both 是否双脚；f[k] 脚，b 身体。a 是幅度
const other = k => 1 - k, side = k => (k ? 1 : -1);
/** 双脚模式左右轮流，单脚模式只动选中的脚；返回 [脚, 这一轮内的时刻, 轮次] */
function turn(c, T) { const n = floor(c.t / T); return [c.both ? n % 2 : c.on(0) ? 0 : 1, c.t - n * T, n]; }
/** 重心移到支撑脚上，w 为 0..1 */
function shift(c, k, w, far = .034) { c.b.x += side(other(k)) * far * w; c.b.tilt += side(other(k)) * .0045 * w; }

const MOVES = [
  ['自由摆姿', () => {}],
  ['自然站立', c => {
    // 约 5 秒换一次重心，不承重的那只脚放松、脚跟微微离地
    const T = 5.4, n = floor(c.t / T), u = c.t - n * T, from = n % 2 ? 1 : -1, w = c.a * lerp(-from, from, ease(u / 1.5)) * (.75 + .25 * hash(n));
    c.b.x += .019 * w; c.b.tilt += .0035 * w; c.b.y -= .003 * c.a * (1 - abs(w));
    c.f.forEach((p, k) => {
      const free = max(0, -side(k) * w), q = c.on(k);
      p.pitch += q * free * (.055 + .04 * drift(c.t, k)); p.roll -= q * free * .03; p.z += q * .004 * free;
      const s = floor((c.t + k * 1.9) / 3.7), v = (c.t + k * 1.9) - s * 3.7, grip = hash(s * 3 + k) > .35 ? key(v, [.4, 0, .8, 1, 1.15, .85, 1.9, 0]) : 0;       // 偶尔动动脚趾
      p.curl = p.curl.map((x, i) => x + q * c.a * grip * (hash(s + k * 7) > .5 ? .20 : -.26) * (.5 + .5 * hash(s * 5 + i)));
    });
  }],
  ['脚尖点地', c => {
    const T = 3.3, [k, u, n] = turn(c, T), p = c.f[k], e = c.a * key(u, [0, 0, .42, 1, 2.65, 1, 3.15, 0]), big = .9 + .2 * hash(n);
    shift(c, k, e, .026); p.z += .030 * e; p.lift += .010 * c.a * (key(u, [.05, 0, .25, 1, .45, 0]) + key(u, [2.62, 0, 2.85, 1, 3.1, 0]));
    // 脚跟不动，前掌抬起再拍下：抬得慢、落得快
    const tap = big * (key(u, [.50, 0, .82, 1, .90, 1, 1.03, 0]) + .85 * key(u, [1.12, 0, 1.40, 1, 1.47, 1, 1.60, 0]) + .95 * key(u, [1.72, 0, 2.05, 1, 2.16, 1, 2.30, 0]));
    p.pitch -= .30 * c.a * tap; p.curl = p.curl.map(x => x - .42 * c.a * tap + .16 * c.a * (key(u, [1.0, 0, 1.06, 1, 1.25, 0]) + key(u, [2.27, 0, 2.33, 1, 2.6, 0])));
  }],
  ['交替踏步', c => {
    const T = 2.3, u = c.t / T;
    c.f.forEach((p, k) => {
      if (!c.on(k)) return;
      const x = (u + (c.both ? k * .5 : 0)) % 1, a = c.a * (.94 + .12 * hash(floor(u) * 2 + k));
      // 脚跟先离地，脚尖最后蹬开；落地时前掌先着地，脚跟再放下
      p.pitch += a * key(x, [.02, 0, .17, .56, .24, .50, .33, .20, .40, .17, .50, 0]);
      p.lift += .062 * a * key(x, [.13, 0, .265, 1, .39, 0]); p.z += .012 * a * key(x, [.10, 0, .26, 1, .42, 0]);
      p.curl = p.curl.map((v, i) => v + a * (.22 * key(x, [.14, 0, .22, 1, .34, 0]) - .20 * key(x, [.28, 0, .37, 1, .43, 0]) + .10 * key(x, [.44, 0, .52, 1, .66, 0])) * (1 - .06 * i));
      shift(c, k, c.a * key(x, [c.both ? -.10 : 0, 0, .13, 1, .37, 1, .52, 0]) + (c.both ? c.a * key(x, [.90, 0, 1.13, 1]) : 0));
    });
    c.b.y -= .004 * c.a * (.5 - .5 * cos(u * 2 * TAU));
  }],
  ['踮脚', c => {
    const T = 5.0, n = floor(c.t / T), u = c.t - n * T, h = c.a * (.93 + .14 * hash(n)), up = key(u, [.55, 0, 1.55, 1.05, 1.95, .98, 3.25, 1, 4.45, 0]), hold = key(u, [1.4, 0, 1.8, 1, 3.1, 1, 3.5, 0]);
    c.f.forEach((p, k) => {
      if (!c.on(k)) return;
      const wob = hold * (.018 * sin(c.t * 9.1 + k * 1.3) * sin(c.t * 2.3) + .022 * drift(c.t * 2.4, k));               // 踮着时靠小腿不停微调
      p.pitch += h * (.66 * up + wob); p.roll += h * (.05 * up + .5 * wob);
      p.curl = p.curl.map((v, i) => v + h * (.13 * hold * (1 + .5 * sin(c.t * 3.1 + i)) - .10 * key(u, [.25, 0, .6, 1, 1.1, 0]))); p.fan += .5 * h * up;
    });
    c.b.y -= .010 * c.a * key(u, [.10, 0, .48, 1, .95, 0]) + .006 * c.a * key(u, [4.2, 0, 4.5, 1, 4.95, 0]); c.b.x += .004 * hold * drift(c.t * 1.7, 3) * c.a;
    if (!c.both) shift(c, c.on(0) ? 0 : 1, .8 * c.a * key(u, [.1, 0, .8, 1, 4.1, 1, 4.8, 0]));
  }],
  ['脚趾波浪', c => {
    const T = 3.4;
    c.f.forEach((p, k) => {
      if (!c.on(k)) return;
      const t = c.t + (c.both ? k * .32 : 0), n = floor(t / T), u = t - n * T, h = c.a * (.9 + .2 * hash(n + k));
      p.curl = p.curl.map((v, i) => { const d = (4 - i) * .15; return v + h * (-.92 * key(u, [.15 + d, 0, .62 + d, 1, .86 + d, .92, 1.42 + d * 1.25, 0]) + .30 * key(u, [1.3 + d * 1.25, 0, 1.62 + d * 1.25, 1, 2.35, 0])); });      // 从小趾依次抬起，再依次按下
      p.fan += h * .55 * key(u, [.3, 0, 1.0, 1, 1.9, 0]); p.pitch -= .02 * h * key(u, [.2, 0, .9, 1, 1.8, 0]); p.roll += .018 * h * key(u, [.2, 0, .6, 1, 1.2, -.8, 2., 0]);
    });
  }],
  ['张趾伸展', c => {
    const T = 5.2;
    c.f.forEach((p, k) => {
      if (!c.on(k)) return;
      const t = c.t + (c.both ? k * .12 : 0), n = floor(t / T), u = t - n * T, h = c.a * (.93 + .12 * hash(n * 2 + k));
      const open = key(u, [.35, 0, 1.35, 1, 2.75, .94, 3.35, 0]), grip = key(u, [3.15, 0, 3.75, 1, 4.05, .9, 4.9, 0]), shake = open * .035 * sin(c.t * 21 + k) * key(u, [1.2, 0, 1.6, 1, 2.7, 1, 2.9, 0]);
      p.fan += h * (1.25 * open - .35 * grip); p.pitch -= h * (.05 * open + shake * .1);
      p.curl = p.curl.map((v, i) => v + h * (-(.72 + (i === 0 ? .1 : i === 4 ? .08 : 0)) * open + shake + (i ? .62 : .45) * grip));
    });
  }],
  ['脚踝绕环', c => {
    const T = 6.4, [k, u, n] = turn(c, T), p = c.f[k], e = c.a * key(u, [.15, 0, 1.0, 1, 5.35, 1, 6.2, 0]), r = c.a * key(u, [.7, 0, 1.5, 1, 4.75, 1, 5.5, 0]), dir = n % 4 < 2 ? 1 : -1;
    shift(c, k, min(1, 1.5 * key(u, [0, 0, .7, 1, 5.6, 1, 6.3, 0]) * c.a), .042);
    const th = dir * (TAU * max(0, u - .8) / 1.95 + .22 * sin(TAU * max(0, u - .8) / 1.95));                          // 向下时快、勾回时慢
    p.lift += .066 * e; p.z += .062 * e; p.x += .012 * e; p.pitch += .20 * e + r * .30 * sin(th); p.roll += r * .27 * cos(th); p.yaw += r * .16 * cos(th + .35);
    p.x += .006 * r * cos(th); p.lift += .004 * r * sin(th + .6);
    p.curl = p.curl.map((v, i) => v + .10 * e + r * .17 * sin(th - .75 - i * .10));                                    // 脚趾被带着走，慢半拍
  }],
  ['勾脚', c => {
    const T = 4.6, [k, u, n] = turn(c, T), p = c.f[k], out = c.a * key(u, [.25, 0, .95, 1, 3.75, 1, 4.4, 0]);
    shift(c, k, c.a * key(u, [0, 0, .5, 1, 4.0, 1, 4.6, 0]), .038);
    p.z += .105 * out; p.lift += .024 * c.a * (key(u, [.15, 0, .55, 1, .95, 0]) + key(u, [3.65, 0, 4.0, 1, 4.42, 0])); c.b.y -= .008 * out;
    const flex = c.a * (.93 + .14 * hash(n)) * (key(u, [.70, 0, 1.35, 1, 1.85, .96, 2.25, .38]) - .38 * key(u, [2.25, 0, 2.26, 1]) + key(u, [2.25, .38, 2.80, 1.06, 3.25, 1, 3.85, 0]) * (u > 2.25));      // 脚跟点地，前掌往回勾两次
    p.pitch -= .44 * flex; p.curl = p.curl.map((v, i) => v - (.50 - .04 * i) * flex); p.fan += .5 * flex;
  }],
  ['轻摆双脚', c => {
    // 以脚跟为轴，前掌几乎擦着地面左右摆
    const T = 3.0; c.f.forEach((p, k) => {
      if (!c.on(k)) return;
      const u = c.t / T - (c.both ? k * .035 : 0), n = floor(u * 2), v = (n % 2 ? 1 : -1) * lerp(-1, 1, ease((u * 2 - n) / .82)) * (.92 + .16 * hash(n)), go = sin(PI * clamp((u * 2 - n) / .82, 0, 1));
      const start = ease(c.t / .8); p.yaw += c.a * start * side(k) * .20 * v; p.pitch -= c.a * start * .075 * go; p.roll += c.a * start * side(k) * .035 * v * go; p.curl = p.curl.map((x, i) => x - c.a * start * (.16 + .02 * i) * go);
      c.b.x += (c.both ? .5 : 1) * .006 * v * c.a * start;
    });
  }],
  ['自然轻悬', c => {
    // 双腿自然下垂，不着地：脚因自重绷下去，随呼吸轻轻晃
    const e = 1;
    c.f.forEach((p, k) => {
      const w = TAU * c.t / 6.6 + k * 2.2, a = c.a * c.on(k);
      p.lift += .046 * e + a * .006 * sin(w * .5 + 1); p.pitch += .44 + a * (.085 * sin(w) + .03 * sin(w * 2.3 + k)); p.roll += .05 + a * .045 * sin(w - .5); p.yaw += -.02 + a * .06 * sin(w * .73 + 1.2);
      p.z += -.012 + a * .013 * sin(w - .35); p.x += a * .006 * sin(w * .73);
      p.curl = p.curl.map((v, i) => v - .42 + a * (.10 * sin(w - .9 - i * .16) + .05 * sin(w * 2.1 - i * .5))); p.fan += .12;
    });
  }],
];
const START = 1;

function select(box, i) {
  Array.from($(box).children).forEach((b, j) => {
    b.classList.toggle('on', i === j);
    b.setAttribute('aria-pressed', String(i === j));
  });
}

/** 二阶弹簧：跟随目标但带一点惯性，切换动作时也不会跳 */
function spring(s, i, goal, dt, w, z) {
  const n = max(1, Math.ceil(dt * 120)), h = dt / n;
  for (let q = 0; q < n; q++) { s.v[i] += (w * w * (goal - s.x[i]) - 2 * z * w * s.v[i]) * h; s.x[i] += s.v[i] * h; }
  return s.x[i];
}
const CH = ['x', 'z', 'lift', 'yaw', 'pitch', 'roll', 'fan'], BODY = ['x', 'y', 'z', 'tilt'];

export function createMotion(feet, body, rig, fly) {
  let mode = START, which = 1, elapsed = 0, life = 0, drag = null, game = null, enabled = true, sock = false, shoe = null;
  const manual = [neutralFoot(), neutralFoot()], taps = [0, 0], touches = [null, null];
  const state = () => ({ x: new Float64Array(12), v: new Float64Array(12) }), sp = [state(), state()], sb = state();
  const pose = [neutralFoot(), neutralFoot()], hips = neutralBody();
  const targets = rig.STAND.map((st, k) => {
    const ring = new THREE.Mesh(new THREE.RingGeometry(.058, .063, 72), new THREE.MeshBasicMaterial({ color: 0xffac43, transparent: true, depthWrite: false }));
    ring.rotation.x = -PI / 2; ring.position.set(st.x + side(k) * .012, .001, st.z + .062); ring.scale.setScalar(1); ring.visible = false; ring.renderOrder = -2; body.add(ring);
    return ring;
  });
  function choose(i) {
    mode = i; elapsed = 0;
    select('moves', i); $('moveName').textContent = MOVES[i][0];
    for (const p of manual) Object.assign(p, neutralFoot());
  }
  function stop(message = '') {
    game = null; $('game').hidden = true; $('result').textContent = message;
    $('challenge').textContent = '20 秒踩点'; $('challenge').classList.remove('on');
    targets.forEach(r => { r.visible = false; });
  }
  function reset() {
    stop(); choose(0); drag = null; taps.fill(0); touches.fill(null); which = 1; select('which', which);
  }
  MOVES.forEach(([name], i) => {
    const b = document.createElement('button'); b.textContent = name;
    b.onclick = () => { stop(); choose(i); };
    $('moves').append(b);
  });
  Array.from($('which').children).forEach((b, i) => {
    b.onclick = () => { stop(); which = i; select('which', i); };
  });
  $('tempo').oninput = () => { $('tempoV').textContent = $('tempo').value + '×'; };
  $('amount').oninput = () => { $('amountV').textContent = $('amount').value + '%'; };
  $('focusFoot').onclick = () => fly('foot');
  function cue(now) {
    game.side = Math.random() < .5 ? 0 : 1;
    game.start = now; game.deadline = now + max(520, 1250 - game.hits * 38);
    targets.forEach((r, k) => { r.visible = k === game.side; });
  }
  $('challenge').onclick = () => {
    if (game) { stop(); return; }
    reset(); fly('foot');
    const now = performance.now() + 1150;
    game = { end: now + 20000, hits: 0, streak: 0, best: 0, score: 0 };
    cue(now);
    $('game').hidden = false; $('challenge').textContent = '结束挑战'; $('challenge').classList.add('on');
    $('result').textContent = '点击亮圈里的脚，或按 A / D。连击可加分。';
  };
  function tap(k) {
    const now = performance.now();
    if (game) {
      if (now < game.start || now >= game.end) return;
      if (k === game.side && now <= game.deadline) {
        game.hits++; game.streak++;
        game.best = max(game.best, game.streak);
        game.score += 10 + min(10, game.streak - 1);
      } else game.streak = 0;
      cue(now + 170);
    }
    taps[k] = .42;
  }
  addEventListener('keydown', e => {
    if (!enabled || e.target.type === 'text' || e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.code === 'KeyA' || e.code === 'KeyD') tap(e.code === 'KeyA' ? 0 : 1);
    if (e.code === 'Escape') reset();
  });
  function down(ray, ev, limit) {
    if (!enabled) return false;
    let hit = null;
    for (const f of feet) { const h = ray.intersectObject(f.updatePick(), false)[0]; if (h && (!hit || h.distance < hit.distance)) hit = h; }
    if (!hit || hit.distance > limit) return false;
    const k = hit.object.userData.leg;
    if (game) tap(k);
    else {
      const toe = shoe?.closed ? -1 : feet[k].toeAt(hit.face.a);
      drag = { k, toe, moved: false, x: ev.clientX, y: ev.clientY, pitch: manual[k].pitch, yaw: manual[k].yaw, curl: manual[k].curl[toe] };
    }
    return true;
  }
  function move(ev) {
    if (!drag) return;
    const { k, toe, x, y, pitch, yaw, curl } = drag, p = manual[k];
    if (!drag.moved && Math.hypot(ev.clientX - x, ev.clientY - y) < 4) return;
    if (mode) choose(0);
    drag.moved = true;
    if (toe >= 0) p.curl[toe] = clamp(curl + (ev.clientY - y) / 85, -1, 1);
    else {
      p.pitch = clamp(pitch + (ev.clientY - y) / 260, -.42, .72);
      p.yaw = clamp(yaw + (ev.clientX - x) * side(k) / 420, -.30, .42);
    }
  }
  function release() {
    if (drag && !drag.moved) {
      if (drag.toe < 0) tap(drag.k);
      else touches[drag.k] = { toe: drag.toe, time: 0 };
    }
    drag = null;
  }
  function goalPose() {
    const f = [neutralFoot(), neutralFoot()], b = neutralBody(), on = k => +(which === 1 || which === k * 2);
    MOVES[mode][1]({ t: elapsed, a: +$('amount').value / 100, on, both: which === 1, f, b });
    // 底噪：呼吸和平衡，任何动作都叠一层
    b.x += .0022 * drift(life, 1); b.z += .0030 * drift(life * .9, 2); b.y += .0009 * sin(life * 1.45);
    f.forEach((p, k) => {
      p.roll += .006 * drift(life * 1.1, k + 4);
      p.curl = p.curl.map((v, i) => v + .016 * drift(life * 1.3 + i * .7, k * 5 + i));
      if (!mode) { const m = manual[k]; p.lift += m.lift; p.x += m.x; p.z += m.z; b.x -= side(k) * min(.05, m.lift * .5); p.pitch += m.pitch + .5 * smoothLift(m.lift); p.yaw += m.yaw; p.curl = p.curl.map((v, i) => v + m.curl[i]); }
    });
    return [f, b];
  }
  const smoothLift = l => THREE.MathUtils.smoothstep(l, .02, .2);
  let legGrab = null;
  function legDown(k) { if (!enabled) return false; legGrab = { k, moved: false, p: { ...manual[k] } }; return true; }
  function legMove(d, px) { if (!legGrab) return; if (!legGrab.moved) { if (px < 5) return; if (mode) choose(0); legGrab.moved = true; legGrab.p = { ...manual[legGrab.k] }; } const m = manual[legGrab.k], q = legGrab.p, s = side(legGrab.k); m.lift = clamp(q.lift + d.y, 0, .34); m.z = clamp(q.z + d.z, -.24, .30); m.x = clamp(q.x + d.x * s, -.03, .16); }
  function legUp() { const g = legGrab; legGrab = null; if (g && !g.moved) taps2[g.k] = .7; return g; }
  const taps2 = [0, 0];
  function step(dt) {
    if (!enabled) return;
    elapsed += dt * +$('tempo').value; life += dt;
    const now = performance.now();
    if (game && now >= game.end) stop(`得分 ${game.score} · 命中 ${game.hits} 次 · 最高连击 ${game.best}`);
    if (game) {
      if (now > game.deadline) { game.streak = 0; cue(now); }
      const fraction = clamp((now - game.start) / (game.deadline - game.start), 0, 1);
      const ring = targets[game.side]; ring.scale.setScalar(1.9 - .5 * fraction); ring.visible = now >= game.start;
      const label = now < game.start ? '准备' : game.side ? '右 · D' : '左 · A';
      $('game').innerHTML = `<b>${label}</b>${min(20, Math.ceil((game.end - now) / 1000))} 秒　${game.score} 分　×${game.streak}`;
    }
    const [f, b] = goalPose();
    f.forEach((goal, k) => {
      const touch = touches[k];
      if (touch) {                                             // 被碰的脚趾先缩一下再弹回，两旁的脚趾跟着动一点
        touch.time += dt;
        const t = touch.time / .95;
        if (t >= 1) touches[k] = null;
        else goal.curl = goal.curl.map((v, i) => clamp(v + (.95 * key(t, [0, 0, .16, 1, .30, .8, .52, -.30, .74, .06, 1, 0])) * [1, .34, .12, .04, 0][abs(i - touch.toe)], -1, 1));
      }
      if (taps[k] > 0) {                                       // 踩一下：前掌抬起、拍下
        taps[k] = max(0, taps[k] - dt);
        const u = 1 - taps[k] / .42, up = key(u, [0, 0, .42, 1, .52, 1, .82, 0]);
        goal.pitch -= up * .30; goal.curl = goal.curl.map(v => v - up * .35); b.x += side(other(k)) * .008 * up;
      }
      if (taps2[k] > 0) { taps2[k] = max(0, taps2[k] - dt); const u = 1 - taps2[k] / .7, up = key(u, [0, 0, .28, 1, .5, .6, 1, 0]); goal.z += .16 * up; goal.lift += .11 * up; goal.pitch -= .12 * up; b.x += side(other(k)) * .02 * up; }      // 膝跳反射
      if (sock) {                                              // 袜头把脚趾拢在一起，不能各动各的
        goal.fan *= .35;
        const mean = goal.curl.reduce((a, v) => a + v, 0) / 5;
        goal.curl = goal.curl.map(v => (.30 * v + .45 * mean) * (v < 0 ? .7 : 1));
      }
      const quick = taps[k] > 0 || game ? 1.5 : 1, p = pose[k];
      CH.forEach((c, i) => { p[c] = spring(sp[k], i, goal[c], dt, (c === 'fan' ? 13 : 21) * quick, c === 'lift' ? 1 : .88); });
      p.lift = max(0, p.lift);
      for (let i = 0; i < 5; i++) p.curl[i] = clamp(spring(sp[k], 7 + i, goal.curl[i], dt, (19 - 1.1 * i) * quick, .72), -1.1, 1.1);
    });
    BODY.forEach((c, i) => { hips[c] = spring(sb, i, b[c], dt, 13, 1); });
    rig.solve(pose, hips);
  }
  reset(); choose(START); step(1 / 60);
  return { down, move, release, legDown, legMove, legUp, step, reset, choose, pose, hips,
    seek(t) { elapsed = t; life = t; const [f, b] = goalPose(); f.forEach((g, k) => { CH.forEach((c, i) => { sp[k].x[i] = g[c]; sp[k].v[i] = 0; }); g.curl.forEach((v, i) => { sp[k].x[7 + i] = v; sp[k].v[7 + i] = 0; }); }); BODY.forEach((c, i) => { sb.x[i] = b[c]; sb.v[i] = 0; }); step(1e-4); },
    setWear(active, socks, kind) { enabled = active; sock = socks; shoe = kind ?? null; if (!enabled) reset(); else { if (!mode) choose(START); step(1e-4); } } };
}

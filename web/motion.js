import * as THREE from 'three';

const $ = id => document.getElementById(id);
const { sin, cos, PI } = Math;
const clamp = THREE.MathUtils.clamp;
const neutral = () => ({ pitch: 0, turn: 0, roll: 0, lift: 0, fan: 0, curl: [0, 0, 0, 0, 0] });
const moves = ['自由摆姿', '脚尖点地', '交替踏步', '踮脚', '脚趾波浪', '张趾伸展', '脚踝绕环', '勾脚', '轻摆双脚', '自然轻悬'];

function sample(mode, t, k, amount) {
  const p = neutral(), phase = t * PI + k * PI;
  const pulse = .5 - .5 * cos(phase), up = Math.max(0, sin(phase));
  switch (mode) {
    case 1: p.pitch = -.23 * pulse; p.curl.fill(-.24 * pulse); break;
    case 2: p.lift = .038 * up; p.pitch = .12 * up * cos(phase); p.turn = .045 * up; break;
    case 3: p.pitch = .36 * (.5 - .5 * cos(t * PI)); break;
    case 4: p.curl = p.curl.map((_, i) => .72 * sin(phase * 1.6 - i * .92)); p.lift = .012; break;
    case 5: p.fan = pulse; p.curl.fill(-.82 * pulse); break;
    case 6: p.turn = .19 * sin(phase); p.roll = .18 * sin(phase); p.pitch = -.17 * cos(phase); p.lift = .012; break;
    case 7: p.pitch = -.31 * pulse; p.curl.fill(-.42 * pulse); break;
    case 9: {
      // Rose Lab's seven-second offset idle cycle.
      const w = 2 * PI * t / 7 + k * PI;
      p.pitch = (1 + 3.5 * sin(w)) * PI / 180;
      p.turn = .044 * sin(w); p.roll = -.03 * sin(w);
      p.lift = .020 + .0063 * (1 - cos(w));
      p.fan = .08 * (1 - cos(w));
      p.curl = p.curl.map((_, i) => .05 + .07 * sin(w) + .06 * sin(2 * w - .68 * i));
      break;
    }
    case 8: p.turn = .17 * sin(phase); p.roll = .08 * sin(phase); break;
  }
  for (const key of ['pitch', 'turn', 'roll', 'lift', 'fan']) p[key] *= amount;
  p.curl = p.curl.map(v => v * amount);
  return p;
}

function select(box, i) {
  Array.from($(box).children).forEach((b, j) => {
    b.classList.toggle('on', i === j);
    b.setAttribute('aria-pressed', String(i === j));
  });
}

export function createMotion(feet, body, fly) {
  let mode = 0, which = 1, elapsed = 0, drag = null, game = null, enabled = true, sock = false;
  const manual = [neutral(), neutral()], current = [neutral(), neutral()], taps = [0, 0];
  const touches = [null, null];
  const targets = feet.map(({ anchor }, k) => {
    const ring = new THREE.Mesh(new THREE.RingGeometry(.055, .061, 72),
      new THREE.MeshBasicMaterial({ color: 0xffac43, transparent: true, depthWrite: false }));
    ring.rotation.x = -PI / 2;
    ring.position.set(anchor.x + (k ? .027 : -.027), .001, anchor.z + .094);
    ring.visible = false; body.add(ring);
    return ring;
  });
  const meshes = feet.map(foot => foot.mesh);
  function choose(i) {
    mode = i; elapsed = 0;
    select('moves', i); $('moveName').textContent = moves[i];
    for (const p of manual) Object.assign(p, neutral());
  }
  function stop(message = '') {
    game = null; $('game').hidden = true; $('result').textContent = message;
    $('challenge').textContent = '20 秒踩点'; $('challenge').classList.remove('on');
    targets.forEach(r => { r.visible = false; });
  }
  function reset() {
    stop(); choose(0); drag = null; taps.fill(0); touches.fill(null); which = 1; select('which', which);
  }
  moves.forEach((name, i) => {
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
    game.start = now; game.deadline = now + Math.max(520, 1250 - game.hits * 38);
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
        game.best = Math.max(game.best, game.streak);
        game.score += 10 + Math.min(10, game.streak - 1);
      } else game.streak = 0;
      cue(now + 170);
    }
    taps[k] = .34;
  }
  addEventListener('keydown', e => {
    if (!enabled || e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.code === 'KeyA' || e.code === 'KeyD') tap(e.code === 'KeyA' ? 0 : 1);
    if (e.code === 'Escape') reset();
  });
  function down(ray, ev, limit) {
    if (!enabled) return false;
    const hit = ray.intersectObjects(meshes, false)[0];
    if (!hit || hit.distance > limit) return false;
    const k = hit.object.userData.leg;
    if (game) tap(k);
    else {
      const toe = feet[k].toeAt(hit.face.a);
      drag = { k, toe, moved: false, x: ev.clientX, y: ev.clientY, pitch: manual[k].pitch, turn: manual[k].turn, curl: manual[k].curl[toe] };
    }
    return true;
  }
  function move(ev) {
    if (!drag) return;
    const { k, toe, x, y, pitch, turn, curl } = drag, p = manual[k];
    if (!drag.moved && Math.hypot(ev.clientX - x, ev.clientY - y) < 4) return;
    if (mode) choose(0);
    drag.moved = true;
    if (toe >= 0) p.curl[toe] = clamp(curl + (ev.clientY - y) / 85, -1, 1);
    else {
      p.pitch = clamp(pitch + (ev.clientY - y) / 310, -.32, .33);
      p.turn = clamp(turn + (ev.clientX - x) * (k ? 1 : -1) / 480, -.15, .32);
    }
  }
  function release() {
    if (drag && !drag.moved) {
      if (drag.toe < 0) tap(drag.k);
      else touches[drag.k] = { toe: drag.toe, time: 0 };
    }
    drag = null;
  }
  function step(dt) {
    if (!enabled) return;
    elapsed += dt * +$('tempo').value;
    const now = performance.now();
    if (game && now >= game.end) stop(`得分 ${game.score} · 命中 ${game.hits} 次 · 最高连击 ${game.best}`);
    if (game) {
      if (now > game.deadline) { game.streak = 0; cue(now); }
      const fraction = clamp((now - game.start) / (game.deadline - game.start), 0, 1);
      const ring = targets[game.side]; ring.scale.setScalar(1.34 - .4 * fraction); ring.visible = now >= game.start;
      const label = now < game.start ? '准备' : game.side ? '右 · D' : '左 · A';
      $('game').innerHTML = `<b>${label}</b>${Math.min(20, Math.ceil((game.end - now) / 1000))} 秒　${game.score} 分　×${game.streak}`;
    }
    feet.forEach((foot, k) => {
      const p = current[k];
      const goal = mode ? sample(mode, elapsed, k, which === 1 || which === k * 2 ? +$('amount').value / 100 : 0)
        : { ...manual[k], curl: manual[k].curl.slice() };
      const touch = touches[k];
      if (touch) {
        touch.time += dt;
        const t = touch.time / .65;
        if (t >= 1) touches[k] = null;
        else {
          const bend = sin(t * 2 * PI) * (1 - t);
          goal.curl[touch.toe] = clamp(goal.curl[touch.toe] + bend, -1, 1);
          goal.lift += .008 * sin(t * PI);
        }
      }
      if (taps[k] > 0) {
        taps[k] = Math.max(0, taps[k] - dt);
        const bounce = sin(taps[k] / .34 * PI);
        goal.lift += bounce * .018; goal.pitch -= bounce * .16;
      }
      if (sock) {
        // The connected toe box limits how far individual digits can separate.
        goal.fan *= .42;
        const mean = goal.curl.reduce((a, v) => a + v, 0) / 5;
        goal.curl = goal.curl.map(v => .34 * v + .45 * mean);
      }
      let dirty = false;
      function approach(a, b) {
        if (a === b) return a;
        dirty = true;
        return Math.abs(a - b) < .00005 ? b : THREE.MathUtils.lerp(a, b, 1 - Math.exp(-dt * 19));
      }
      for (const key of ['pitch', 'turn', 'roll', 'lift', 'fan']) p[key] = approach(p[key], goal[key]);
      p.curl = p.curl.map((v, i) => approach(v, goal.curl[i]));
      if (dirty) foot.pose(p);
    });
  }
  reset(); choose(9); feet.forEach((f, k) => f.pose(current[k]));
  return { down, move, release, step, reset,
    setWear(value) { enabled = value !== 2; sock = value === 1; if (!enabled) reset(); } };
}

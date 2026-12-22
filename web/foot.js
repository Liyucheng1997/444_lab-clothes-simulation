// Rose Lab mesh and skinning weights, see scripts/import_foot.py and data/Rose-Lab-LICENSE.txt.
import * as THREE from 'three';

export const JOIN = 273; // Last intact leg ring, above both malleoli.
const COLS = 64, STRIDE = COLS + 1;
const { smoothstep, lerp } = THREE.MathUtils;

export function readFoot(buffer) {
  const [n, count, rimCount, rows] = new Uint32Array(buffer, 0, 4), total = n + rows * COLS;
  let offset = 16;
  function take(type, size) {
    const a = new type(buffer, offset, size);
    offset += a.byteLength;
    return a;
  }
  const points = take(Float32Array, total * 3), axes = take(Float32Array, 66);
  const pivots = Array.from({ length: 22 }, (_, j) => new THREE.Vector3().fromArray(axes, j * 3));
  return { n, rows, total, points, pivots, uv: take(Float32Array, n * 2), course: take(Float32Array, rows),
    faces: take(Uint16Array, count), rim: take(Uint16Array, rimCount), joints: take(Uint8Array, total * 4),
    weights: take(Uint8Array, total * 4), nail: take(Uint8Array, n), light: take(Uint8Array, n * 3) };
}

function geometry(size, indices, mirror) {
  const g = new THREE.BufferGeometry();
  if (mirror) for (let i = 0; i < indices.length; i += 3) [indices[i], indices[i + 1]] = [indices[i + 1], indices[i]];
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(indices), 1));
  for (const [name, k] of Object.entries({ position: 3, uv: 2, aAo: 1 })) {
    g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(size * k), k));
  }
  g.attributes.aAo.array.fill(1);
  // A fixed bound allows accurate raycasts after poses change.
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .1, .08), .35);
  return g;
}

// Triangulate between two closed rings of different resolutions, preserving winding.
function bridge(indices, top, bottom) {
  const a = top.length, b = bottom.length;
  for (let i = 0, j = 0; i < a || j < b;) {
    const u = top[i % a], v = bottom[j % b];
    if ((i + 1) * b <= (j + 1) * a) indices.push(u, v, top[++i % a]);
    else indices.push(u, v, bottom[++j % b]);
  }
}

// Local soft contact patches complement the studio light's directional shadow.
function contact(points, n, x, z, width, depth) {
  let index = 0, nearest = Infinity;
  for (let i = 0; i < n * 3; i += 3) {
    const d = (points[i] - x) ** 2 + points[i + 1] ** 2 + (points[i + 2] - z) ** 2;
    if (d < nearest) { index = i; nearest = d; }
  }
  const material = new THREE.ShaderMaterial({
    uniforms: { strength: { value: 0 } }, transparent: true, depthWrite: false,
    vertexShader: `varying vec2 coord;
      void main(){coord=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 coord; uniform float strength;
      void main(){ gl_FragColor=vec4(.046,.025,.018,strength*max(0.,exp(-4.*dot(coord,coord))-.019)); }`
  });
  const patch = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), material);
  patch.rotation.x = -Math.PI / 2; patch.renderOrder = -3;
  function update(pos) {
    patch.position.set(pos[index], .0002, pos[index + 2]);
    material.uniforms.strength.value = .58 * Math.exp(-Math.max(0, pos[index + 1]) * 29);
  }
  return { patch, update };
}

export function createFoot(data, k, leg, mats, meta) {
  const { points, pivots, joints, weights, n, rows, total, rim, course } = data;
  const C = meta.leg.cols, D = C + 1, seam = JOIN * D, sign = k ? 1 : -1;
  if (C !== 3 * COLS) throw new Error("脚部接缝需要 192 列腿部网格");
  const ring = Array.from({ length: C }, (_, i) => i);
  const skinIdx = Array.from(data.faces), hoseIdx = [];
  bridge(skinIdx, ring.map(i => n + i), rim);
  // The fabric has a duplicated back seam for continuous knit coordinates.
  const end = rows * STRIDE;
  for (let c = 0; c < COLS; c++) {
    const a = end + c * 3;
    hoseIdx.push(a, c, a + 1, a + 1, c, c + 1, a + 1, c + 1, a + 2, a + 2, c + 1, a + 3);
    for (let r = 0; r < rows - 1; r++) {
      const i = r * STRIDE + c;
      hoseIdx.push(i, i + STRIDE, i + 1, i + 1, i + STRIDE, i + STRIDE + 1);
    }
  }
  const skin = geometry(n + C, skinIdx, !k), hose = geometry(end + D, hoseIdx, !k);
  const nail = new Uint8Array(n + C); nail.set(data.nail);
  skin.setAttribute('aNail', new THREE.BufferAttribute(nail, 1, true));
  const light = new Uint8Array((n + C) * 3); light.set(data.light);
  skin.setAttribute('aRose', new THREE.BufferAttribute(light, 3, true));
  for (const attr of ['aTu', 'aTv']) hose.setAttribute(attr, new THREE.BufferAttribute(new Float32Array((end + D) * 3), 3));
  const mesh = new THREE.Mesh(skin, mats.foot(k)), fabric = new THREE.Mesh(hose, mats.sock(k));
  const shadows = [contact(points, n, 0, -.024, .24, .26), contact(points, n, 0, .084, .23, .24),
    contact(points, n, 0, .135, .19, .16)];
  for (const shadow of shadows) mesh.add(shadow.patch);
  mesh.castShadow = mesh.receiveShadow = fabric.receiveShadow = true;
  mesh.userData.leg = k; fabric.renderOrder = 2;
  const base = points.slice(), posed = new Float32Array(base.length), fade = new Float32Array(total);
  const legPos = leg.attributes.position, legUV = leg.attributes.uv;
  const top = legUV.getY(seam), length = meta.leg.length;
  const courseAt = r => top + .007 + (length - top - .007) * (1 - course[r] / course[0]);
  const anchor = new THREE.Vector3();
  for (const c of ring) anchor.add(new THREE.Vector3().fromBufferAttribute(legPos, seam + c));
  anchor.divideScalar(C);
  // Blend the upper scan into matching points on the original calf, including its tilt.
  const rimIndex = new Map(Array.from(rim, (v, i) => [v, i]));
  const yaw = .067, co = Math.cos(yaw), sn = Math.sin(yaw);
  for (let i = 0; i < total; i++) {
    const a = i * 3, x = points[a], y = points[a + 1], z = points[a + 2];
    let u = (Math.atan2(-x, -z - .011) / (Math.PI * 2) + 1) % 1;
    const cloth = i >= n;
    if (cloth) {
      const targetU = (i - n) % COLS / COLS;
      const du = targetU - u;
      u = (1 + u + (du - Math.round(du)) * smoothstep(y, .18, .209)) % 1;
    }
    else if (rimIndex.has(i)) u = rimIndex.get(i) / rim.length;
    const height = (y - .143) / .067;
    const blend = rimIndex.has(i) ? 1 : smoothstep(height, 0, 1);
    const j = u * C, id = seam + Math.floor(j);
    const target = attr => lerp(attr.call(legPos, id), attr.call(legPos, id + 1), j % 1);
    const drop = rimIndex.has(i) ? .007 : Math.max(.007, .007 + (1 - height) * .127);
    const correction = smoothstep(y, .097, .21);
    const dx = sign * (x * co + z * sn), dz = z * co - x * sn;
    base[a] = lerp(anchor.x + sign * .006 + dx, target(legPos.getX), blend);
    base[a + 1] = lerp(y, target(legPos.getY) - drop, blend);
    base[a + 2] = lerp(anchor.z + .006 + dz, target(legPos.getZ), blend);
    fade[i] = rimIndex.has(i) ? 0 : 1 - correction;
    if (!cloth) {
      skin.attributes.uv.setXY(i, data.uv[i * 2], courseAt(data.uv[i * 2 + 1]));
    }
  }
  for (let r = 0; r < rows; r++) for (let c = 0; c <= COLS; c++) hose.attributes.uv.setXY(r * STRIDE + c, c / COLS, courseAt(r));
  for (const [g, offset, count] of [[skin, n, C], [hose, end, D]]) {
    for (let i = 0; i < count; i++) {
      g.attributes.position.copyAt(offset + i, legPos, seam + i);
      g.attributes.uv.copyAt(offset + i, legUV, seam + i);
      g.attributes.aAo.copyAt(offset + i, leg.attributes.aAo, seam + i);
    }
  }

  const matrices = pivots.map(() => new THREE.Matrix4()), bones = new Float32Array(22 * 16);
  const local = new THREE.Matrix4(), euler = new THREE.Euler(), delta = new THREE.Vector3();
  function rotate(index, parent, pitch, turn, roll = 0) {
    const p = pivots[index];
    local.makeRotationFromEuler(euler.set(pitch, turn, roll, 'YXZ'));
    local.setPosition(delta.copy(p).applyMatrix4(local).negate().add(p));
    if (parent < 0) matrices[index].copy(local);
    else matrices[index].multiplyMatrices(matrices[parent], local);
    matrices[index].toArray(bones, index * 16);
  }
  rotate(21, -1, 0, 0);
  function pose({ pitch, turn, roll, lift, curl, fan }) {
    rotate(0, -1, pitch, turn, roll);
    for (let t = 0; t < 5; t++) {
      const b = t * 4 + 1, v = curl[t];
      rotate(b, 0, .035 * v, 0);
      rotate(b + 1, b, v * .39 - Math.max(0, pitch) * .9, (t - 2) * fan * .069);
      rotate(b + 2, b + 1, v * (v > 0 ? (t ? .55 : .36) : .15), 0);
      rotate(b + 3, b + 2, v * (v > 0 ? .27 : .08), 0);
    }
    // Skin in bind space. Apply the same bone transforms to nails and shell.
    let floor = Infinity;
    for (let i = 0; i < total; i++) {
      const a = i * 3, x = points[a], y = points[a + 1], z = points[a + 2];
      let X = 0, Y = 0, Z = 0, sum = 0;
      for (let j = i * 4; j < i * 4 + 4; j++) {
        const w = weights[j], b = joints[j] * 16;
        if (!w) continue;
        X += w * (bones[b] * x + bones[b+4] * y + bones[b+8] * z + bones[b+12]);
        Y += w * (bones[b+1] * x + bones[b+5] * y + bones[b+9] * z + bones[b+13]);
        Z += w * (bones[b+2] * x + bones[b+6] * y + bones[b+10] * z + bones[b+14]);
        sum += w;
      }
      const dx = X / sum - x, dz = Z / sum - z;
      posed[a] = base[a] + sign * (dx * co + dz * sn);
      posed[a + 1] = base[a + 1] + Y / sum - y;
      posed[a + 2] = base[a + 2] + dz * co - dx * sn;
      if (i < n) floor = Math.min(floor, posed[a + 1]);
    }
    for (let i = 0; i < total; i++) posed[i * 3 + 1] += (.002 + lift - floor) * fade[i];
    for (const shadow of shadows) shadow.update(posed);
    skin.attributes.position.array.set(posed.subarray(0, n * 3));
    const { position: p, aTu, aTv } = hose.attributes;
    for (let r = 0; r < rows; r++) {
      const i = r * STRIDE, a = (n + r * COLS) * 3;
      p.array.set(posed.subarray(a, a + COLS * 3), i * 3);
      p.copyAt(i + COLS, p, i);
    }
    // Close both edges of the toe box even if their source weights differ slightly.
    const tip = end - STRIDE;
    for (let c = 0; c < COLS; c++) {
      const mate = (COLS + COLS / 2 - c) % COLS;
      if (c < mate) p.copyAt(tip + mate, p, tip + c);
    }
    for (let i = 0; i < end; i++) {
      const c = i % STRIDE, left = c ? i - 1 : i + COLS - 1, right = c < COLS ? i + 1 : i - COLS + 1;
      const prev = i < STRIDE ? end + c * 3 : i - STRIDE, next = i + STRIDE < end ? i + STRIDE : i;
      for (let a = 0; a < 3; a++) {
        aTu.array[i * 3 + a] = (p.array[right * 3 + a] - p.array[left * 3 + a]) * COLS / 2;
        aTv.array[i * 3 + a] = p.array[next * 3 + a] - p.array[prev * 3 + a];
      }
    }
    for (const attr of [aTu, aTv]) {
      for (let c = 0; c < D; c++) attr.copyAt(end + c, attr === aTu ? leg.attributes.aTu : leg.attributes.aTv, seam + c);
      attr.needsUpdate = true;
    }
    for (const [g, offset, count] of [[skin, n, C], [hose, end, D]]) {
      g.attributes.position.needsUpdate = true;
      g.computeVertexNormals();
      for (let i = 0; i < count; i++) g.attributes.normal.copyAt(offset + i, leg.attributes.normal, seam + i);
    }
    // Coincident vertices use separate UVs. Share their normals to keep shell offsets watertight.
    const normal = hose.attributes.normal;
    const merge = (a, b) => {
      delta.fromBufferAttribute(normal, a);
      delta.x += normal.getX(b); delta.y += normal.getY(b); delta.z += normal.getZ(b);
      delta.normalize();
      normal.setXYZ(a, delta.x, delta.y, delta.z); normal.copyAt(b, normal, a);
    };
    for (let i = 0; i < tip; i += STRIDE) merge(i, i + COLS);
    for (let c = 0; c < COLS; c++) {
      const mate = (COLS + COLS / 2 - c) % COLS;
      if (c < mate) merge(tip + c, tip + mate);
    }
    normal.copyAt(tip + COLS, normal, tip);
  }
  function toeAt(i) {
    const j = joints[i * 4];
    return j > 0 && j < 21 && points[i * 3 + 2] > .076 ? (j - 1) >> 2 : -1;
  }
  return { mesh, fabric, pose, toeAt, anchor };
}

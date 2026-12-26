// 脚部网格：扫描脚模已在 scripts/build_foot.py 里放平并接好小腿，这里只负责读取、镜像出另一只脚、点选。
import * as THREE from 'three';

export function readFoot(buffer, rig) {
  const T = { f: Float32Array, H: Uint16Array, B: Uint8Array };
  return Object.fromEntries(Object.entries(rig.parts).map(([name, [offset, size, type]]) => [name, new T[type](buffer, offset, size)]));
}

function flipX(a) { const b = a.slice(); for (let i = 0; i < b.length; i += 3) b[i] = -b[i]; return b; }
function geometry(index, mirror, list) {
  const g = new THREE.BufferGeometry(), ix = index.slice();
  if (mirror) for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]];
  g.setIndex(new THREE.BufferAttribute(ix, 1));
  for (const [name, a, k, norm] of list) g.setAttribute(name, new THREE.BufferAttribute(mirror && ['position', 'normal', 'aTu', 'aTv'].includes(name) ? flipX(a) : a, k, !!norm));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .1, 0), 1);
  return g;
}

export function createFoot(data, k, mats, rig, leg) {
  const L = rig.legs[k], mirror = L.s < 0, n = data.phi.length, ao = new Float32Array(n).map((_, i) => data.mask[i * 4] / 255), hao = data.hao.slice();
  // 接口一圈的遮蔽值以这条腿为准，差额在 4 厘米内化开，肤色才接得上
  const cols = 192, legAo = leg.attributes.aAo.array, row = rig.join * (cols + 1), top = leg.attributes.uv.getY(row), first = n - cols;
  for (const [value, uv] of [[ao, data.uv], [hao, data.huv]]) for (let i = 0; i < value.length; i++) {
    const w = 1 - THREE.MathUtils.smoothstep(uv[i * 2 + 1], top + .002, top + .045); if (!w) continue;
    const c = value === ao && i >= first ? i - first : Math.round(uv[i * 2] * cols) % cols; value[i] += (legAo[row + c] - data.mask[(first + c) * 4] / 255) * w;
  }
  const skin = geometry(data.index, mirror, [['position', data.pos, 3], ['normal', data.nrm, 3], ['uv', data.uv, 2], ['aAo', ao, 1], ['aPhi', data.phi, 1],
    ['aJoint', data.joint, 4], ['aWeight', data.weight, 4, true], ['aMask', data.mask, 4, true], ['aFold', data.fold, 2]]);
  const hose = geometry(data.hindex, mirror, [['position', data.hpos, 3], ['normal', data.hnrm, 3], ['uv', data.huv, 2], ['aAo', hao, 1], ['aPhi', data.hphi, 1],
    ['aJoint', data.hjoint, 4], ['aWeight', data.hweight, 4, true], ['aTu', data.htu, 3], ['aTv', data.htv, 3]]);
  for (const g of [skin, hose]) g.setAttribute('aHide', new THREE.BufferAttribute(new Uint8Array(g.attributes.position.count), 1, true));
  const mesh = new THREE.Mesh(skin, mats.foot(k)), fabric = new THREE.Mesh(hose, mats.sock(k));
  mesh.customDepthMaterial = mats.footDepth(k); mesh.castShadow = mesh.receiveShadow = fabric.receiveShadow = true;
  mesh.frustumCulled = fabric.frustumCulled = false; fabric.renderOrder = 2;

  // 点选：按下的那一刻才把整只脚摆到当前姿势做一次射线检测
  const posed = new THREE.BufferGeometry(), P = new Float32Array(n * 3), tmp = new THREE.Vector3();
  posed.setAttribute('position', new THREE.BufferAttribute(P, 3)); posed.setIndex(skin.index); posed.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 9);
  const pick = new THREE.Mesh(posed, new THREE.MeshBasicMaterial()); pick.visible = false; pick.userData.leg = k;
  function updatePick() { for (let i = 0; i < n; i++) rig.footPoint(L, data, i, tmp).toArray(P, i * 3); pick.updateMatrixWorld(); return pick; }
  function toeAt(i) { let best = 0, toe = -1; for (let j = i * 4; j < i * 4 + 4; j++) if (data.joint[j] && data.weight[j] > best) { best = data.weight[j]; toe = ((data.joint[j] - 1) / 3) | 0; } return best > 110 ? toe : -1; }
  return { mesh, fabric, pick, updatePick, toeAt, mirror };
}

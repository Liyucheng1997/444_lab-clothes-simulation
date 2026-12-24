// 洞洞鞋的装饰扣：16 款，搬自「213_Crocs鞋子」项目的 charms.js，几何和配色不变。
// 每个 build() 在单位空间里做：正面半径 1，从 z = 0 往 +Z（鞋外）长；装到孔上时整体缩放。
// 和原版不同的地方：宝石不用 transmission（会让整个场景多画一遍），buildCharm 把零件合并成最多三个网格。
import * as THREE from 'three';

// The shoe is 0.979 units long and a real clog is ~28cm, so 1 unit ~= 28.6cm.
// Real Jibbitz are ~13mm across and the vents ~10mm.
const FACE_TO_HOLE = 1.85;  // face radius / hole radius
const PEG_TO_HOLE = 0.72;   // peg squeezes into the hole

// ---------------------------------------------------------------- 2D shapes
function star(points = 5, inner = 0.48) {
  const s = new THREE.Shape();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? 1 : inner;
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    i === 0 ? s.moveTo(x, y) : s.lineTo(x, y);
  }
  s.closePath();
  return s;
}

function heart() {
  const s = new THREE.Shape();
  s.moveTo(0, -0.85);
  s.bezierCurveTo(-1.3, 0.15, -0.62, 1.15, 0, 0.42);
  s.bezierCurveTo(0.62, 1.15, 1.3, 0.15, 0, -0.85);
  return s;
}

function circle(r = 1) {
  return new THREE.Shape().absarc(0, 0, r, 0, Math.PI * 2, false);
}

function lightning() {
  const s = new THREE.Shape();
  s.moveTo(0.28, 1.0);
  s.lineTo(-0.62, 0.05);
  s.lineTo(-0.05, 0.05);
  s.lineTo(-0.3, -1.0);
  s.lineTo(0.66, 0.06);
  s.lineTo(0.06, 0.06);
  s.closePath();
  return s;
}

function moon() {
  const s = new THREE.Shape();
  s.absarc(0, 0, 1, Math.PI * 0.32, Math.PI * 1.68, false);
  s.absarc(0.44, 0, 0.9, Math.PI * 1.56, Math.PI * 0.44, true);
  return s;
}

function crown() {
  const s = new THREE.Shape();
  s.moveTo(-1, -0.55);
  s.lineTo(1, -0.55);
  s.lineTo(0.92, 0.5);
  s.lineTo(0.5, -0.02);
  s.lineTo(0, 0.62);
  s.lineTo(-0.5, -0.02);
  s.lineTo(-0.92, 0.5);
  s.closePath();
  return s;
}

function gem() {
  const s = new THREE.Shape();
  s.moveTo(0, 1);
  s.lineTo(0.85, 0.22);
  s.lineTo(0.52, -1);
  s.lineTo(-0.52, -1);
  s.lineTo(-0.85, 0.22);
  s.closePath();
  return s;
}

function pizza() {
  const s = new THREE.Shape();
  s.moveTo(0, -0.95);
  s.lineTo(-0.78, 0.72);
  s.quadraticCurveTo(0, 1.12, 0.78, 0.72);
  s.closePath();
  return s;
}

function strawberry() {
  const s = new THREE.Shape();
  s.moveTo(0, -1);
  s.bezierCurveTo(-0.95, -0.1, -0.8, 0.72, 0, 0.6);
  s.bezierCurveTo(0.8, 0.72, 0.95, -0.1, 0, -1);
  return s;
}

// Multi-blob silhouettes: overlapping sub-paths union visually once extruded.
function blobs(list) {
  const s = new THREE.Shape();
  list.forEach(([x, y, r], i) => {
    const p = new THREE.Path().absarc(x, y, r, 0, Math.PI * 2, false);
    if (i === 0) { s.curves.push(...p.curves); s.currentPoint.set(x + r, y); }
    else s.curves.push(...p.curves);
  });
  return s;
}

const flower = () => {
  const petals = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    petals.push([Math.cos(a) * 0.55, Math.sin(a) * 0.55, 0.45]);
  }
  petals.push([0, 0, 0.42]);
  return blobs(petals);
};

const cloud = () => blobs([
  [-0.55, -0.12, 0.44], [-0.05, 0.2, 0.56], [0.52, -0.06, 0.46], [0.1, -0.3, 0.5],
]);

function donut() {
  const s = circle(1);
  s.holes.push(new THREE.Path().absarc(0, 0, 0.34, 0, Math.PI * 2, true));
  return s;
}

// Four overlapping ellipses plus a body. Authored as ONE shape so plate() fits
// the whole silhouette; normalizing each wing on its own inflates them to
// radius 1 apiece and you get two blobs instead of a butterfly.
function butterfly() {
  const s = new THREE.Shape();
  const add = (x, y, rx, ry, rot) =>
    s.curves.push(...new THREE.Path().absellipse(x, y, rx, ry, 0, Math.PI * 2, false, rot).curves);
  add(-0.46, 0.3, 0.44, 0.54, 0.32);
  add(0.46, 0.3, 0.44, 0.54, -0.32);
  add(-0.4, -0.44, 0.34, 0.4, -0.26);
  add(0.4, -0.44, 0.34, 0.4, 0.26);
  add(0, 0, 0.13, 0.62, 0);
  return s;
}

// ------------------------------------------------------------- materials
function plastic(color, opts = {}) {
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(color),
    roughness: opts.roughness ?? 0.3,
    metalness: opts.metalness ?? 0,
    clearcoat: opts.clearcoat ?? 0.85,
    clearcoatRoughness: 0.2,
  });
}

function metal(color) {
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(color), roughness: 0.24, metalness: 1, clearcoat: 0.4,
  });
}

function gemMat(color) {
  const c = new THREE.Color(color);
  return new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.05, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.03, emissive: c, emissiveIntensity: 0.22, flatShading: true });
}

// ------------------------------------------------------------- extrusion
/**
 * Extrude a unit-authored shape and normalize its silhouette to radius 1, so
 * every charm reads the same visual size no matter how its outline was drawn.
 * XY is fitted; the authored depth is left alone.
 */
function plate(shape, opts = {}) {
  const depth = opts.depth ?? 0.5;
  const bevel = opts.bevel ?? 0.085;
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.02, depth - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: opts.curveSegments ?? 22,
  });
  g.computeBoundingBox();
  const b = g.boundingBox;
  const cx = (b.max.x + b.min.x) / 2;
  const cy = (b.max.y + b.min.y) / 2;
  const ext = Math.max(b.max.x - b.min.x, b.max.y - b.min.y) / 2;
  const k = 1 / ext;
  g.translate(-cx, -cy, 0);
  g.scale(k, k, 1);
  g.computeVertexNormals();
  return g;
}

/**
 * The bit that holds the charm in: a plug filling the vent, a peg through it,
 * and the flange that snaps behind the shell. Built in world units, since it
 * keys off the real hole rather than the charm's unit space.
 *
 * The plug is tinted to match the design because shaped charms (a bolt, a star,
 * a rainbow) don't cover a round vent -- without it you see daylight and bare
 * white peg around their edges. Real Jibbitz solve it the same way.
 */
function buildPost(holeR, thickness, tint) {
  const g = new THREE.Group();
  const white = plastic(0xf4f4f6, { roughness: 0.45, clearcoat: 0.3 });
  const pegR = holeR * PEG_TO_HOLE;
  const pegLen = thickness + holeR * 0.85;

  const plugLen = thickness + holeR * 0.22;
  const plug = new THREE.Mesh(
    new THREE.CylinderGeometry(holeR * 0.99, holeR * 0.93, plugLen, 20),
    plastic(tint, { roughness: 0.34 }),
  );
  plug.rotation.x = Math.PI / 2;
  plug.position.z = -plugLen / 2 + holeR * 0.06;
  g.add(plug);

  const peg = new THREE.Mesh(new THREE.CylinderGeometry(pegR, pegR * 0.94, pegLen, 14), white);
  peg.rotation.x = Math.PI / 2;
  peg.position.z = -pegLen / 2;
  g.add(peg);

  const flange = new THREE.Mesh(
    new THREE.CylinderGeometry(holeR * 1.12, pegR * 0.8, holeR * 0.4, 14), white,
  );
  flange.rotation.x = Math.PI / 2;
  flange.position.z = -pegLen - holeR * 0.08;
  g.add(flange);
  return g;
}

// ------------------------------------------------------------- catalogue
// Each `build(colors)` returns a group in UNIT SPACE: face radius 1, +Z outward.
export const CATALOG = [
  {
    id: 'star', name: '星星', tint: '#FFC53D',
    palettes: [['#FFC53D'], ['#FF7A45'], ['#FFF0A3'], ['#9254DE']],
    build: (c) => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(plate(star(5, 0.46), { depth: 0.46 }), plastic(c[0])));
      return g;
    },
  },
  {
    id: 'heart', name: '爱心', tint: '#FF4D6D',
    palettes: [['#FF4D6D'], ['#FF85C0'], ['#F5222D'], ['#FFFFFF']],
    build: (c) => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(plate(heart(), { depth: 0.5 }), plastic(c[0])));
      return g;
    },
  },
  {
    id: 'flower', name: '小花', tint: '#FF85C0',
    palettes: [['#FF85C0', '#FFD666'], ['#FFFFFF', '#FFC53D'], ['#B37FEB', '#FFF0A3'], ['#FF9C6E', '#FFFFFF']],
    build: (c) => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(plate(flower(), { depth: 0.42 }), plastic(c[0])));
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.3, 20, 14), plastic(c[1] ?? '#FFD666'));
      core.position.z = 0.4;
      core.scale.z = 0.62;
      g.add(core);
      return g;
    },
  },
  {
    id: 'smiley', name: '笑脸', tint: '#FFD666',
    palettes: [['#FFD666'], ['#FF9C6E'], ['#95DE64'], ['#69C0FF']],
    build: (c) => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(plate(circle(1), { depth: 0.46 }), plastic(c[0])));
      const ink = plastic('#2B2B2B', { clearcoat: 1 });
      for (const sx of [-1, 1]) {
        const e = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), ink);
        e.position.set(sx * 0.33, 0.27, 0.44);
        e.scale.z = 0.45;
        g.add(e);
      }
      const smile = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.075, 8, 22, Math.PI * 0.95), ink);
      smile.rotation.z = Math.PI * 1.025;
      smile.position.z = 0.42;
      smile.scale.z = 0.45;
      g.add(smile);
      return g;
    },
  },
  {
    id: 'lightning', name: '闪电', tint: '#FFC53D',
    palettes: [['#FFC53D'], ['#FFFFFF'], ['#40A9FF'], ['#FF4D4F']],
    build: (c) => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(plate(lightning(), { depth: 0.46 }), plastic(c[0])));
      return g;
    },
  },
  {
    id: 'moon', name: '月亮', tint: '#FFE58F',
    palettes: [['#FFE58F'], ['#D3ADF7'], ['#FFFFFF'], ['#FFC069']],
    build: (c) => {
      const g = new THREE.Group();
      const m = new THREE.Mesh(plate(moon(), { depth: 0.46 }), plastic(c[0]));
      m.rotation.z = -0.35;
      g.add(m);
      return g;
    },
  },
  {
    id: 'crown', name: '皇冠', tint: '#FFD700',
    palettes: [['#FFD700', '#FF4D6D'], ['#E8E8E8', '#40A9FF'], ['#FFA940', '#95DE64']],
    build: (c) => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(plate(crown(), { depth: 0.44 }), metal(c[0])));
      for (const x of [-0.45, 0, 0.45]) {
        const j = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), gemMat(c[1] ?? '#FF4D6D'));
        j.position.set(x, -0.28, 0.42);
        g.add(j);
      }
      return g;
    },
  },
  {
    id: 'gem', name: '宝石', tint: '#5CDBD3',
    palettes: [['#5CDBD3'], ['#FF85C0'], ['#B37FEB'], ['#FFD666']],
    build: (c) => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(plate(gem(), { depth: 0.72, bevel: 0.16 }), gemMat(c[0])));
      return g;
    },
  },
  {
    id: 'pizza', name: '披萨', tint: '#FFA940',
    palettes: [['#FFC069'], ['#FFD666']],
    build: (c) => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(plate(pizza(), { depth: 0.4 }), plastic('#F0A868')));
      const cheese = new THREE.Mesh(plate(pizza(), { depth: 0.22 }), plastic(c[0]));
      cheese.scale.setScalar(0.82);
      cheese.position.z = 0.28;
      g.add(cheese);
      const pep = plastic('#D9363E');
      for (const [x, y] of [[-0.26, 0.16], [0.28, 0.3], [0.02, -0.34], [0.3, -0.08]]) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.1, 12), pep);
        p.rotation.x = Math.PI / 2;
        p.position.set(x, y, 0.5);
        g.add(p);
      }
      return g;
    },
  },
  {
    id: 'paw', name: '爪印', tint: '#8C6E5D',
    palettes: [['#8C6E5D'], ['#FF9C6E'], ['#2B2B2B'], ['#FF85C0']],
    build: (c) => {
      // Separate meshes, not one merged shape: a real paw print has detached
      // toes, and unioning them into a single contour webs them to the pad.
      const g = new THREE.Group();
      const mat = plastic(c[0]);
      const disc = plate(circle(1), { depth: 0.38 });
      const pad = new THREE.Mesh(disc, mat);
      pad.scale.set(0.58, 0.5, 1);
      pad.position.y = -0.38;
      g.add(pad);
      for (const [x, y] of [[-0.66, 0.28], [-0.23, 0.66], [0.23, 0.66], [0.66, 0.28]]) {
        const toe = new THREE.Mesh(disc, mat);
        toe.scale.set(0.25, 0.29, 1);
        toe.position.set(x, y, 0);
        g.add(toe);
      }
      return g;
    },
  },
  {
    id: 'donut', name: '甜甜圈', tint: '#FF85C0',
    palettes: [['#FF85C0'], ['#B37FEB'], ['#5CDBD3'], ['#FFFFFF']],
    build: (c) => {
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.35, 14, 26), plastic('#F0A868'));
      base.position.z = 0.2;
      base.scale.z = 0.72;
      g.add(base);
      const icing = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.31, 14, 26), plastic(c[0]));
      icing.position.z = 0.34;
      icing.scale.z = 0.5;
      g.add(icing);
      const sprinkle = new THREE.CapsuleGeometry(0.04, 0.13, 3, 6);
      const cols = ['#FFFFFF', '#FFD666', '#5CDBD3'].map((x) => plastic(x));
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2 + 0.4;
        const sp = new THREE.Mesh(sprinkle, cols[i % 3]);
        sp.position.set(Math.cos(a) * 0.62, Math.sin(a) * 0.62, 0.46);
        sp.rotation.z = a * 1.7;
        g.add(sp);
      }
      return g;
    },
  },
  {
    id: 'rainbow', name: '彩虹', tint: '#FF7A45',
    palettes: [['#FF7A45']],
    build: () => {
      const g = new THREE.Group();
      ['#FF4D4F', '#FFA940', '#FFD666', '#95DE64', '#40A9FF', '#B37FEB'].forEach((col, i) => {
        const arc = new THREE.Mesh(
          new THREE.TorusGeometry(0.95 - i * 0.13, 0.062, 8, 24, Math.PI),
          plastic(col),
        );
        arc.position.set(0, -0.4, 0.26);
        arc.scale.z = 0.6;
        g.add(arc);
      });
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.12, 0.3), plastic('#FFFFFF'));
      base.position.set(0, -0.44, 0.26);
      g.add(base);
      return g;
    },
  },
  {
    id: 'strawberry', name: '草莓', tint: '#F5222D',
    palettes: [['#F5222D'], ['#FF85C0']],
    build: (c) => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(plate(strawberry(), { depth: 0.5 }), plastic(c[0])));
      const leaf = new THREE.Mesh(plate(star(5, 0.42), { depth: 0.16, bevel: 0.05 }), plastic('#52C41A'));
      leaf.scale.setScalar(0.34);
      leaf.position.set(0, 0.6, 0.3);
      g.add(leaf);
      const seed = plastic('#FFE58F');
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const s = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), seed);
        s.position.set(Math.cos(a) * 0.34, Math.sin(a) * 0.3 - 0.16, 0.46);
        g.add(s);
      }
      return g;
    },
  },
  {
    id: 'cloud', name: '白云', tint: '#E6F7FF',
    palettes: [['#FFFFFF'], ['#BAE7FF'], ['#FFD6E7']],
    build: (c) => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(plate(cloud(), { depth: 0.44 }), plastic(c[0], { roughness: 0.5, clearcoat: 0.4 })));
      return g;
    },
  },
  {
    id: 'butterfly', name: '蝴蝶', tint: '#69C0FF',
    palettes: [['#69C0FF'], ['#B37FEB'], ['#FF85C0'], ['#FFD666']],
    build: (c) => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(plate(butterfly(), { depth: 0.34, bevel: 0.06 }), plastic(c[0])));
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.62, 4, 10), plastic('#3A3A44'));
      body.position.z = 0.3;
      body.scale.z = 0.5;
      g.add(body);
      return g;
    },
  },
  {
    id: 'soccer', name: '足球', tint: '#FFFFFF',
    palettes: [['#FFFFFF']],
    build: () => {
      const g = new THREE.Group();
      const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 26, 18), plastic('#FFFFFF'));
      ball.position.z = 0.1;
      ball.scale.z = 0.5;
      g.add(ball);
      const dark = plastic('#2B2B2B');
      const patch = new THREE.CylinderGeometry(0.26, 0.26, 0.08, 5);
      for (const [ax, ay] of [[0, 0], [0.72, 0.46], [-0.72, 0.46], [0.68, -0.55], [-0.68, -0.55]]) {
        const p = new THREE.Mesh(patch, dark);
        const len = Math.hypot(ax, ay);
        p.rotation.x = Math.PI / 2;
        p.position.set(ax, ay, 0.1 + Math.sqrt(Math.max(0.04, 1 - len * len)) * 0.48);
        g.add(p);
      }
      return g;
    },
  },
];

export const CHARM_BY_ID = Object.fromEntries(CATALOG.map((c) => [c.id, c]));

/** 同类材质的零件合成一个网格，颜色写进顶点：两只鞋插满也只多几十次绘制 */
function merge(root) {
  root.updateMatrixWorld(true); const sets = new Map(), n3 = new THREE.Matrix3(), v = new THREE.Vector3();
  root.traverse((o) => {
    if (!o.isMesh) return; const m = o.material, key = m.flatShading ? 'gem' : m.metalness > .5 ? 'metal' : 'plastic', g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry; if (!sets.has(key)) sets.set(key, { m, pos: [], nrm: [], col: [], rgh: [] });
    const s = sets.get(key), p = g.attributes.position, q = g.attributes.normal; n3.getNormalMatrix(o.matrixWorld);
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); s.pos.push(v.x, v.y, v.z); v.fromBufferAttribute(q, i).applyMatrix3(n3).normalize(); s.nrm.push(v.x, v.y, v.z); s.col.push(m.color.r, m.color.g, m.color.b); }
    if (g !== o.geometry) g.dispose(); o.geometry.dispose();
  });
  const out = new THREE.Group();
  for (const { m, pos, nrm, col } of sets.values()) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const mat = m.clone(); if (m.flatShading) mat.emissive.copy(m.color); mat.color.set(0xffffff); mat.vertexColors = true; mat.envMapIntensity = .8; const q = new THREE.Mesh(g, mat); q.castShadow = q.receiveShadow = true; out.add(q);
  }
  return out;
}

/** 装到某个孔上的装饰扣：原点在鞋面上，+Z 朝鞋外。hole：{ radius, thickness }，米 */
export function buildCharm(id, palette, hole) {
  const def = CHARM_BY_ID[id], c = def.palettes[palette % def.palettes.length], root = new THREE.Group(), face = def.build(c);
  face.scale.setScalar(hole.radius * FACE_TO_HOLE); face.position.z = hole.radius * 0.06; root.add(face, buildPost(hole.radius, hole.thickness, c[0]));
  return merge(root);
}

/** 缩略图用的单位尺寸版本 */
export const buildPreview = (id, palette = 0) => { const d = CHARM_BY_ID[id], root = new THREE.Group(); root.add(d.build(d.palettes[palette % d.palettes.length])); return merge(root); };

export function disposeCharm(g) { g.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } }); }

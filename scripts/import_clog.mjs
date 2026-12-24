// 从「213_Crocs鞋子」项目导入洞洞鞋：减面、解压 -> scripts/clog_scan.bin，贴图 -> web/data/clog_*.webp
// 用法: node scripts/import_clog.mjs <213_Crocs鞋子 的路径>（借用那个项目的 node_modules），然后运行 build_shoes.py
import fs from 'fs'; import path from 'path'; import { createRequire } from 'module'; import { pathToFileURL, fileURLToPath } from 'url';
const src = path.resolve(process.argv[2]), need = createRequire(path.join(src, 'package.json')), load = (n) => import(pathToFileURL(need.resolve(n)).href), root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { NodeIO } = await load('@gltf-transform/core'), { EXTMeshoptCompression, KHRMaterialsVolume } = await load('@gltf-transform/extensions'), { weld, simplify } = await load('@gltf-transform/functions'), { MeshoptDecoder, MeshoptSimplifier } = await load('meshoptimizer'), sharp = (await load('sharp')).default;
await MeshoptDecoder.ready; await MeshoptSimplifier.ready;
const doc = await new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMaterialsVolume]).registerDependencies({ 'meshopt.decoder': MeshoptDecoder }).read(path.join(src, 'public/models/crocs.glb'));
await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: .5, error: .0012 }));
const p = doc.getRoot().listMeshes()[0].listPrimitives()[0], get = (n) => p.getAttribute(n), n = get('POSITION').getCount(), ix = p.getIndices().getArray(), P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2), e = [];
for (let i = 0; i < n; i++) { get('POSITION').getElement(i, e); P.set(e.slice(0, 3), i * 3); get('NORMAL').getElement(i, e); N.set(e.slice(0, 3), i * 3); get('TEXCOORD_0').getElement(i, e); U.set(e.slice(0, 2), i * 2); }
fs.writeFileSync(path.join(root, 'scripts/clog_scan.bin'), Buffer.concat([Buffer.from(new Uint32Array([n, ix.length]).buffer), ...[P, N, U, Uint32Array.from(ix)].map((a) => Buffer.from(a.buffer))]));
fs.copyFileSync(path.join(src, 'public/data/holes.json'), path.join(root, 'scripts/clog_holes.json'));       // 装饰扣的孔位
const m = p.getMaterial();
await sharp(m.getBaseColorTexture().getImage()).resize(1024).webp({ quality: 82 }).toFile(path.join(root, 'web/data/clog_color.webp'));
await sharp(m.getNormalTexture().getImage()).resize(1024).webp({ quality: 88 }).toFile(path.join(root, 'web/data/clog_normal.webp'));
console.log(n, '顶点', ix.length / 3, '面');

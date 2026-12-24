"""把 Microsoft Rocketbox（MIT 许可）里 Sports_Female_02 的头部取出来，存成 scripts/head_src.npz 和两张贴图。平时不用运行。
先用 Blender 转格式：blender -b -P scripts/fbx2npz.py -- Sports_Female_02_facial.fbx head_raw.npz
再运行：python scripts/import_head.py head_raw.npz <Textures 目录>
"""
import glob, os, sys
import numpy as np
from PIL import Image
from scipy.ndimage import binary_dilation, gaussian_filter, label
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from body_lib import HERE, OUT

d = np.load(sys.argv[1]); tex = sys.argv[2]; k = [x for x in d.files if x.endswith("|co")][0][:-2]
SHIFT = np.array([0, -.024, .064]); axes = lambda a: a[..., [0, 2, 1]] * [1, 1, -1]                 # Blender 的 Z 朝上 -> Y 朝上；眼睛对到原来的高度
co, tri, mat, uv, keys = axes(d[k + "co"]) + SHIFT, d[k + "tri"], d[k + "mat"], d[k + "uv"], [str(x) for x in d[k + "keys"]]
body = np.load(os.path.join(HERE, "body_src.npz")); UNITS = [str(u) for u in body["unitNames"]]
find = {x.split("_", 2)[2].lower(): i for i, x in enumerate(keys) if x.startswith("AK_")}; units = np.stack([axes(d[k + "sk"][find[u.lower()]] - d[k + "sk"][0]) for u in UNITS])
for side, au, sr in (("Left", "AU_12_L_LipCornerPuller", "SR_34_Mouth_Smile_Left"), ("Right", "AU_12_R_LipCornerPuller", "SR_35_Mouth_Smile_Right")):          # 原来的微笑太浅，用两组更完整的嘴角上提合成
    units[UNITS.index("mouthSmile" + side)] = sum(.85 * axes(d[k + "sk"][keys.index(q)] - d[k + "sk"][0]) for q in (au, sr))
_, first, weld = np.unique(np.round(co, 5), axis=0, return_index=True, return_inverse=True); weld = weld.ravel(); X, D = co[first], units[:, first]


def islands(T, U):
    key = np.c_[T.ravel(), np.round(U.reshape(-1, 2) * 4096).astype(int)]; _, c = np.unique(key, axis=0, return_inverse=True); c = c.reshape(-1, 3); m = c.max() + 1
    return connected_components(coo_matrix((np.ones(len(c) * 2), (np.r_[c[:, 0], c[:, 1]], np.r_[c[:, 1], c[:, 2]])), (m, m)), directed=False)[1][c[:, 0]]


H = mat == 1; T, U = weld[tri[H]], uv[H]; L = islands(T, U); big = np.bincount(L).argmax(); part = np.full(len(T), 1)                     # part：0 脸和头皮 1 口腔 2 眼球 3 马尾
for l in np.unique(L):
    q = L == l; m = U[q].mean((0, 1)); part[q] = 0 if l == big else 2 if .2 < m[0] < .34 and m[1] < .14 else 3 if m[0] > .4 else 1
O = mat == 2; c = co[tri].mean(1); O &= (c[:, 2] > .075) & (c[:, 1] > 1.55) & (c[:, 1] < 1.63) & (np.abs(c[:, 0]) < .055); print("脸", (part == 0).sum(), "口腔", (part == 1).sum(), "睫毛", O.sum())

# ---------------------------------------------------------------- 贴图：去掉画死在皮肤上的头发，换成我们自己的发丝
im = np.asarray(Image.open(glob.glob(os.path.join(tex, "*head_color.tga"))[0]).convert("RGB")).astype(np.float32) / 255; n = im.shape[0]; lum = im.mean(2); top = np.zeros((n, n), bool); top[:int(n * .52)] = True
dark = (gaussian_filter(lum, 1.5) < .40) & top; lab, _ = label(dark); seeds = np.r_[lab[int(n * .15), int(n * .10):int(n * .90)], lab[int(n * .30), [int(n * .12), int(n * .88)]]]; hair = np.isin(lab, np.setdiff1d(seeds, [0]))
yy, xx = np.mgrid[:n, :n] / n; face = ((xx - .5) / .118) ** 2 + ((yy - .345) / .112) ** 2 < 1; hair &= ~face                        # 眉眼以内一律保留
hair = binary_dilation(hair, iterations=14) & ~face; hair |= ((yy < .10) & top) | ((np.abs(xx - .5) > .298) & (yy < .50)) | ((np.abs(xx - .5) > .245) & (yy > .425) & (yy < .50)) | ((np.abs(xx - .5) > .19) & (yy < .332)) | ((np.abs(xx - .5) > .150) & (yy < .40) & (gaussian_filter(lum, 5) < .56) & ~((np.abs(xx - .5) > .212) & (yy > .335))); hair = np.clip(gaussian_filter(hair.astype(np.float32), 4) * 2, 0, 1) > .5; valid = (~hair & (lum > .25)).astype(np.float32); valid[int(n * .62):] = 0


def fill(a, w, lo=1.5):
    """由细到粗的加权模糊，逐层把洞补上"""
    out, done = np.zeros_like(a), np.zeros_like(w); s = lo
    while s < 420:
        g = gaussian_filter(w, s); v = np.stack([gaussian_filter(a[..., i] * w, s) for i in range(3)], -1) / np.maximum(g, 1e-6)[..., None]; k_ = np.clip(g * 6, 0, 1) * (1 - done); out += v * k_[..., None]; done += k_; s *= 1.8
    return out / np.maximum(done, 1e-6)[..., None]


small = lambda a: a[::4, ::4]; base = fill(small(im), small(valid)); base = np.stack([np.asarray(Image.fromarray(base[..., i]).resize((n, n), 3)) for i in range(3)], -1)
grain = im[int(n * .37):int(n * .43), int(n * .36):int(n * .42)]; grain = grain - np.stack([gaussian_filter(grain[..., i], 9) for i in range(3)], -1); gh, gw = grain.shape[:2]; g2 = np.concatenate([grain, grain[::-1]]); g2 = np.concatenate([g2, g2[:, ::-1]], 1); tile = np.tile(g2, (n // (2 * gh) + 1, n // (2 * gw) + 1, 1))[:n, :n]
a = gaussian_filter(hair.astype(np.float32), 5); a = np.clip(a * 2 - .15, 0, 1)[..., None]; clean = np.clip(im * (1 - a) + (base + tile * .9) * a, 0, 1)
w = (hair | (lum > .30)).astype(np.float32) * (yy < .66); lowf = np.stack([gaussian_filter(small(clean)[..., i] * small(w), 24) for i in range(3)], -1) / np.maximum(gaussian_filter(small(w), 24), 1e-3)[..., None]; ref = lowf[int(n * .38) // 4, int(n * .42) // 4]; gain = np.clip(ref / np.maximum(lowf, .05), .7, 1.6) ** .75         # 摄影光留下的大块明暗抹平，明暗交给实时光照
gain = np.stack([np.asarray(Image.fromarray(gain[..., i].astype(np.float32)).resize((n, n), 3)) for i in range(3)], -1); clean = np.where((yy < .60)[..., None], np.clip(clean * gain, 0, 1), clean)
brow = gaussian_filter((((np.abs(np.abs(xx - .5) - .067) / .052) ** 4 + ((yy - .252) / .026) ** 4) < 1).astype(np.float32), 8)[..., None] * np.clip((.60 - clean.mean(2, keepdims=True)) * 4, 0, 1); clean = clean * (1 - brow * .42) + np.array([.60, .43, .33]) * brow * .42            # 眉色放浅
skin = clean[int(n * .36):int(n * .43), int(n * .34):int(n * .42)].reshape(-1, 3); lin = np.where(skin < .04045, skin / 12.92, ((skin + .055) / 1.055) ** 2.4); mean = lin.mean(0); print("肤色均值", mean.round(3))
Image.fromarray((clean * 255).astype(np.uint8)).save(os.path.join(HERE, "head_color.png"))
nm = np.asarray(Image.open(glob.glob(os.path.join(tex, "*head_normal.tga"))[0]).convert("RGB")).astype(np.float32); wide = np.clip(gaussian_filter(binary_dilation(hair, iterations=16).astype(np.float32), 8), 0, 1)[..., None]; nm = nm * (1 - wide) + np.array([128, 128, 255]) * wide; Image.fromarray(nm.astype(np.uint8)).resize((1024, 1024), 3).save(os.path.join(HERE, "head_normal.png"))
hv = np.zeros(len(X)); ear = np.zeros(len(X)); f_ = part == 0; pu = U[f_].reshape(-1, 2); pi = np.clip((pu * [n, -n] + [0, n]).astype(int), 0, n - 1); np.maximum.at(hv, T[f_].ravel(), gaussian_filter(hair.astype(np.float32), 6)[pi[:, 1], pi[:, 0]]); ex, ey = np.abs(pu[:, 0] - .5), 1 - pu[:, 1]; np.maximum.at(ear, T[f_].ravel(), ((ex > .205) & (ex < .30) & (ey > .336) & (ey < .43)).astype(float))      # 每个顶点原来是不是头发 / 耳朵
op = Image.open(glob.glob(os.path.join(tex, "*opacity_color.tga"))[0]); w, h = op.size; u0, v0 = 0, 0; u1, v1 = .26, .13; op.crop((0, int(h * (1 - v1)), int(w * u1), h)).save(os.path.join(HERE, "head_lash.png")); lu = uv[O] / [u1, v1]
np.savez_compressed(os.path.join(HERE, "head_src.npz"), X=X.astype(np.float32), T=T, U=U.astype(np.float32), part=part, D=D.astype(np.float32), mean=mean, hair=hv, ear=ear, lashT=weld[tri[O]], lashU=lu.astype(np.float32))

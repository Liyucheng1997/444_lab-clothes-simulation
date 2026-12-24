"""网页版人物的头、颈、手臂和手：body_src.npz -> 对齐腿部骨架 -> 细分 -> 表情、甲面、遮蔽 -> web/data/body.*
躯干只留领口以上看得见的部分，其余由衣服撑起来（见 build_outfit.py）。用法: python scripts/build_body.py   （numpy + scipy + Pillow）
"""
import os
import numpy as np
from PIL import Image
from body_lib import HERE, OUT, Pack, Source, normals, occlusion, smooth, subdivide, top4, tris
from head_lib import CUT, merge

S = Source(); B = S.bones; ix = B.index
F0, T0 = S.mesh("body"); n0 = len(S.P)
F, M = subdivide(F0, n0); T, Mt = subdivide(T0, len(S.vt), linear=True)
P, vt = M @ S.P, Mt @ S.vt; W = np.clip(M @ S.W, 0, 1); N = normals(P, F)

# ---------------------------------------------------------------- 只导出穿好衣服仍可能露出来的皮肤
col = lambda names: W[:, [i for i, b in enumerate(B) if any(k in b for k in names)]].sum(1)
arm = col(("upperarm", "lowerarm", "wrist", "metacarpal", "finger")); head = col(("neck", "head"))
line = 1.262 + .035 * smooth(.05, .075, np.abs(P[:, 0])) - .11 * smooth(.100, .118, np.abs(P[:, 0])) + .035 * smooth(.02, -.05, P[:, 2]) * smooth(.12, .09, np.abs(P[:, 0]))          # 最低的领口（吊带）再往下 1.5 厘米
keepV = (arm > .35) | (P[:, 1] > line); keep = keepV[F].all(1) & ((P[F][..., 1].min(1) < CUT) | (arm[F].min(1) > .35)); F, T = F[keep], T[keep]      # 接口以上换成扫描质感的头（见 head_lib.py）

# ---------------------------------------------------------------- 贴图坐标：头、手各用一块贴图，其余部分走程序皮肤
c = P[F].mean(1); uvc = vt[T].mean(1); PX = 2048
isHandL = (uvc[:, 0] > .566) & (uvc[:, 1] < .198) & (np.abs(c[:, 0]) > .30) & (uvc[:, 0] < .766); isHandR = (uvc[:, 0] > .356) & (uvc[:, 0] < .56) & (uvc[:, 1] < .198) & (np.abs(c[:, 0]) > .30)
print("左手", isHandL.sum(), "右手", isHandR.sum(), "总", len(F))
key = F.ravel() * 10 ** 6 + T.ravel(); uk, inv = np.unique(key, return_inverse=True); vi, ti = uk // 10 ** 6, uk % 10 ** 6; Q = inv.reshape(-1, 4)
uv = vt[ti].copy(); tag = np.zeros(len(vi), int)                                    # tag：0 程序皮肤 1 头 2 手
for m, k in ((isHandL, 2), (isHandR, 2)): tag[Q[m].ravel()] = k
right = np.zeros(len(vi), bool); right[Q[isHandR].ravel()] = True
hu = np.where(right, 1.1245 - uv[:, 0], uv[:, 0])                                    # 右手的贴图和左手左右对称
A = np.zeros((len(vi), 2))
A[:, 0] = np.where(tag == 2, (hu * PX - 1168) / 396, 0); A[:, 1] = np.where(tag == 2, ((1 - uv[:, 1]) * PX - 1644) / 384, 0)
p, nr, w = P[vi], N[vi], W[vi]

# ---------------------------------------------------------------- 手指甲：每根手指末节背面的一小块，坐标 (沿指 0..1, 横向 -1..1)，边界在着色器里算
nail = np.full((len(vi), 3), [0., 9., 0.])
for s in "LR":
    fw, th = [S.heads[ix(f"finger{f}-3.{s}")] for f in range(1, 6)], None
    for f in range(1, 6):
        k = ix(f"finger{f}-3.{s}"); a, b = S.heads[k], S.tails[k]; pre = S.heads[ix(f"finger{f}-2.{s}")]; ax = b - a; L = np.linalg.norm(ax); ax /= L
        m = np.nonzero(w[:, k] > .5)[0]; r = p[m] - a; t = r @ ax; tip = t.max()
        # 背侧方向：屈曲平面里与指骨垂直、朝手背的一侧
        bend = np.cross(a - pre, b - a); bend /= np.linalg.norm(bend); up = np.cross(bend, ax); up /= np.linalg.norm(up)
        wr, mc = S.heads[ix(f"wrist.{s}")], S.heads[ix(f"finger3-1.{s}")]; knuckle = np.cross(S.heads[ix(f"finger5-1.{s}")] - wr, S.heads[ix(f"finger2-1.{s}")] - wr) * (1 if s == "L" else -1)
        if f > 1 and up @ knuckle < 0: up = -up
        side = np.cross(up, ax); x, y = r @ side, r @ up; half = np.abs(x[(t > tip * .4) & (t < tip * .85)]).max()
        nail[m, 0] = (t / tip - .50) / .50; nail[m, 1] = x / (half * .80); nail[m, 2] = np.clip((y - (y.max() * .10)) / (y.max() * .5), 0, 1)
nail[np.abs(nail[:, 1]) > 4, 2] = 0

# ---------------------------------------------------------------- 血色：鼻尖、脸颊、耳、指节、指尖；唇
g = lambda q, r: np.exp(-.5 * (((p - q) / r) ** 2).sum(1)); blush = np.zeros(len(p))
for s in "LR":
    for f in range(1, 6):
        for j in (1, 2, 3): blush += (.34 if j < 3 else .20) * g(S.heads[ix(f"finger{f}-{j}.{s}")], .008)
        blush += .38 * g(S.tails[ix(f"finger{f}-3.{s}")], .008)
    blush += .3 * g(S.heads[ix(f"lowerarm01.{s}")], .022)

# ---------------------------------------------------------------- 接上头：顶点、法线、权重、贴图坐标都接在身体后面
H = merge(P, N, W, arm); m0, m1 = len(p), len(H["P"]); hw = H["W"]; hw[:, ix("head")] += H["hi"]; tri = np.concatenate([tris(Q), H["F"] + m0])
p = np.concatenate([p, H["P"]]); nr = np.concatenate([nr, H["N"]]); w = np.concatenate([w, hw]); A = np.concatenate([A, np.c_[H["uv"][:, 0], 1 - H["uv"][:, 1]]]); tag = np.r_[tag, np.where(H["raw"], 3, 1)]; nail = np.concatenate([nail, np.tile([0., 9., 0.], (m1, 1))]); blush = np.r_[blush, np.zeros(m1)]
# 贴图占比：头在接口上方 4 厘米内、手在腕部 3 厘米内渐变到程序皮肤，接口看不出来
from scipy.spatial import cKDTree
texw = np.where(tag == 1, smooth(CUT + .002, CUT + .046, p[:, 1]), np.where(tag == 3, 1, np.where(tag == 2, smooth(.002, .034, cKDTree(p[tag == 0]).query(p)[0]), 0)))

# ---------------------------------------------------------------- 遮蔽
ao = occlusion(p, nr, p, np.c_[tri, tri[:, 2]]); hd = tag == 1; ao[hd] = 1 - (1 - ao[hd]) * .72; print("AO", ao.min().round(2), ao.mean().round(2))                  # 照片贴图里本来就有一点暗部，头上减轻

# ---------------------------------------------------------------- 表情：只存动得到的点；法线的变化一并存好
pk = Pack(); pk.add("pos", p, "f"); pk.add("nrm", np.round(nr * 32767), "h"); pk.add("uv", np.round(np.clip(A, 0, 1) * 65535), "H"); pk.add("tag", tag, "B"); i4, w4 = top4(w)
for name, a, t in (("bone", i4, "B"), ("weight", w4, "B"), ("ao", np.clip(ao, 0, 1) * 255, "B"), ("blush", np.clip(blush, 0, 1) * 255, "B"), ("nail", nail, "f"), ("texw", texw * 255, "B"), ("index", tri, "I")): pk.add(name, a, t)
# 点选用较粗的网格：身体用细分前的顶点，头用原模型的三角形对应到最近的点
first = np.full(len(P), -1); first[vi[::-1]] = np.arange(len(vi))[::-1]; ok = (first[F0] >= 0).all(1); near = cKDTree(H["P"]).query(H["X"])[1] + m0; hp = H["pick"]; hp = hp[H["X"][hp][..., 1].min(1) > CUT - .01]; pk.add("pick", np.concatenate([tris(first[F0[ok]]), near[hp]]), "I")
for name, d, dn in zip(S.unitNames, H["dP"], H["dN"]):
    m = np.nonzero(np.linalg.norm(d, axis=1) > 4e-5)[0]; pk.add(f"m:{name}:i", m + m0, "H"); pk.add(f"m:{name}:d", np.round(d[m] / 2e-6).clip(-32767, 32767), "h"); pk.add(f"m:{name}:n", np.round(dn[m] * 16000).clip(-32767, 32767), "h")
lx, lt, lu, lD = H["lash"]; pk.add("lashPos", lx, "f"); pk.add("lashIndex", lt, "I"); pk.add("lashUv", np.c_[lu[:, 0], 1 - lu[:, 1]], "f")
for name, d in zip(S.unitNames, lD):
    m = np.nonzero(np.linalg.norm(d, axis=1) > 4e-5)[0]
    if len(m): pk.add(f"lash:{name}:i", m, "H"); pk.add(f"lash:{name}:d", d[m] / 1e-6, "f")

save = lambda a, b, **k: Image.open(os.path.join(HERE, a)).save(os.path.join(OUT, b), method=6, **k)
save("head_color.png", "skin_head.webp", quality=90); save("head_normal.png", "skin_head_normal.webp", quality=88); save("head_lash.png", "lash.webp", quality=90); save("body_skin_hand.png", "skin_hand.webp", quality=90)
np.savez_compressed(os.path.join(HERE, "body_merged.npz"), P=p, N=nr, W=w, T=tri, head=np.r_[np.zeros(m0, bool), np.ones(m1, bool)] & (tag == 1))
eyes = H["eyes"]; mouth = H["corner"].mean(0); mouth[0] = 0; print("眼", eyes[0][0].round(4), eyes[0][1].round(4), "嘴", mouth.round(4), "头", m1)
pk.write("body", {"bones": B, "parents": [int(x) for x in S.d["parents"]], "heads": S.heads.round(5).tolist(), "tails": S.tails.round(5).tolist(), "units": S.unitNames, "eyes": [e[0].round(5).tolist() for e in eyes], "eyeRadius": round(float(eyes[0][1]), 5), "mouth": mouth.round(5).tolist(), "skinMean": H["mean"].round(4).tolist()})

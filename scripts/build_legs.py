"""网页版的腿：按解剖截面表塑形 -> 摆姿势（见 leg_shape.py） -> 导出规则网格、环境遮蔽和距离场到 web/data/。
用法: python scripts/build_legs.py          （只依赖 numpy + scipy，不需要 Blender）
"""
import json, os
import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator
from scipy.ndimage import gaussian_filter1d, map_coordinates
from scipy.spatial import cKDTree
from leg_shape import (COLS, OUT, POSES, ROWS, SIM_COLS, SIM_ROWS, SOLE, SUBDIV, canonical, grid_normals, mm, pose, smooth)

base, length = canonical()
legs, lifts = [], []
for args in POSES:
    q = pose(base, *args)
    lifts.append(SOLE - q[..., 1].min())
    q[..., 1] += lifts[-1]
    legs.append(q)
nrms = [grid_normals(q) for q in legs]

circ = np.linalg.norm(np.diff(np.concatenate([base, base[:, :1]], 1), axis=1), axis=-1).sum(1)
for name, h in (("大腿", .80), ("膝", .53), ("小腿", .405), ("踝", .19)):
    i = np.argmin(np.abs(base[:, 0, 1] - h) + (np.arange(ROWS) > ROWS * .85))
    print(name, "围 %.1f cm" % (circ[i] * 100))


# ---------------------------------------------------------------- 细跟浅口鞋：鞋面由脚的网格外扩而来，再加鞋底和鞋跟
def build_shoe():
    """在未摆姿势的脚上建模（毫米），返回 [(顶点, 三角形, 材质号)]，材质 0 鞋面 1 鞋底与鞋跟"""
    F = canonical(toes=False)[0] / mm
    Nf = grid_normals(F)
    top_z = [-70, -45, -20, 5, 35, 65, 95, 120, 138, 150, 158, 400]          # 鞋口曲线：侧面看的高度
    top_y = [127, 121, 99, 80, 64, 51, 42, 38.5, 38.5, 46, 70, 300]
    line = CubicSpline(top_z[:-1], top_y[:-1])
    above = F[..., 1] - np.where(F[..., 2] < 158, line(np.clip(F[..., 2], -70, 158)), 300)
    start = np.empty(COLS)
    for j in range(COLS):
        i = np.nonzero(above[:, j] > 0)[0].max()
        start[j] = i + above[i, j] / (above[i, j] - above[i + 1, j])
    start = gaussian_filter1d(start, 2.0, mode="wrap")
    K = 72
    t = np.linspace(0, 1, K)[:, None] ** 1.25
    ri = start[None] + (ROWS - 1 - start[None]) * t
    cj = np.repeat(np.arange(COLS)[None], K, 0)
    S = np.stack([map_coordinates(F[..., k], [ri, cj], order=1) for k in range(3)], -1)
    M = np.stack([map_coordinates(Nf[..., k], [ri, cj], order=1) for k in range(3)], -1)
    M /= np.linalg.norm(M, axis=-1, keepdims=True)
    sm = lambda A, a, b: np.stack([gaussian_filter1d(gaussian_filter1d(A[..., k], a, axis=1, mode="wrap"), b, axis=0, mode="nearest") for k in range(3)], -1)
    w = smooth(140, 160, S[..., 2])[..., None]                               # 鞋头不能把脚趾的形状印出来
    S = S * (1 - w) + sm(S, 9, 2) * w
    M = M * (1 - w) + sm(M, 9, 2) * w

    def last(P):                                                             # 鞋头加长收尖
        Q = P.copy(); e = np.clip((P[..., 2] - 150) / 57, 0, 1.1)
        Q[..., 2] += 24 * e ** 1.6
        Q[..., 0] = -7 + (P[..., 0] + 7) * (1 - 0.16 * e ** 2)
        Q[..., 1] = np.maximum(Q[..., 1], -2.2)
        return Q
    fat = 2.0 + 1.1 * (1 - smooth(-25, 20, S[..., 2]))[..., None] + 2.8 * w
    rim_in = last(S[2] + M[2] * 0.3); rim_a = last(S[0] + M[0] * 0.5); rim_b = last(S[0] + M[0] * (fat[0] - 0.4))
    body = last(S + M * fat)
    grid = np.concatenate([rim_in[None], rim_a[None], rim_b[None], body[1:]])
    r = grid.shape[0]
    tri = []
    for i in range(r - 1):
        a = i * COLS + np.arange(COLS); b = i * COLS + (np.arange(COLS) + 1) % COLS
        tri += [np.stack([a, a + COLS, b], 1), np.stack([b, a + COLS, b + COLS], 1)]
    parts = [(grid.reshape(-1, 3), np.concatenate(tri), 0)]

    # 鞋底：沿脚长取鞋面最低处的轮廓，做一片圆边薄板
    zs = np.linspace(-41, 230.5, 90); pts_ = body.reshape(-1, 3); rows_ = []
    for z in zs:
        q = pts_[np.abs(pts_[:, 2] - z) < 3.2]
        y0 = q[:, 1].min(); low = q[q[:, 1] < y0 + 6.5]
        rows_.append((y0, low[:, 0].min(), low[:, 0].max()))
    rows_ = np.array(rows_)
    rows_ = np.stack([gaussian_filter1d(rows_[:, k], 2.0) for k in range(3)], 1)
    prof = np.array([(-1, 2.6), (-1.02, 0.5), (-1.0, -1.2), (-0.92, -2.4), (-0.5, -2.7), (0, -2.7), (0.5, -2.7), (0.92, -2.4), (1.0, -1.2), (1.02, 0.5), (1, 2.6)])
    sole = np.empty((90, len(prof), 3))
    for i, z in enumerate(zs):
        y0, x0, x1 = rows_[i]; e = max((z - 212) / 18.5, (-28 - z) / 13, 0); endc = np.sqrt(max(1 - e * e, 0.003))
        sole[i, :, 0] = (x0 + x1) / 2 + prof[:, 0] * ((x1 - x0) / 2 * endc * (1 - 0.12 * np.exp(-((z - 45) / 32) ** 2)) + 0.4)
        sole[i, :, 1] = np.maximum(y0 + prof[:, 1], -SOLE / mm); sole[i, :, 2] = z
    m = len(prof)
    a = (np.arange(89)[:, None] * m + np.arange(m - 1)[None]).ravel()
    parts.append((sole.reshape(-1, 3), np.concatenate([np.stack([a, a + 1, a + m], 1), np.stack([a + 1, a + m + 1, a + m], 1)]), 1))

    # 鞋跟：顶面和鞋底后部的轮廓严丝合缝，往下收细，后缘微微内收
    def halfwidth(z):
        e = max((-28 - z) / 13, 0)
        return np.interp(z, zs, (rows_[:, 2] - rows_[:, 1]) / 2) * np.sqrt(max(1 - e * e, 0)) if z < 11 else 0
    mid = lambda z: np.interp(z, zs, (rows_[:, 1] + rows_[:, 2]) / 2)
    a = np.linspace(0, 2 * np.pi, 48, endpoint=False); ring = np.empty((48, 2))
    for k, t in enumerate(a):
        d = 0.0
        while d < 60 and abs(np.sin(t) * d + mid(-14) - mid(-14 + np.cos(t) * d)) < halfwidth(-14 + np.cos(t) * d): d += 0.1
        ring[k] = np.sin(t) * d, np.cos(t) * d
    ring = np.stack([gaussian_filter1d(ring[:, k], 1.2, mode="wrap") for k in range(2)], 1)
    # 高度, 半宽, 后半径, 中心z, 前半径, 像顶面轮廓的程度
    key = np.array([[66, 22, 24, -14, 24, 1.0], [60, 21, 22.5, -15.5, 22, .85], [52, 16.5, 18.5, -19.5, 15.5, .4], [42, 12, 13.6, -23.5, 10.8, .1], [26, 8.4, 9.6, -26.5, 7.4, 0], [10, 6.9, 7.6, -27.5, 6.0, 0], [2.5, 6.8, 7.4, -27.6, 5.9, 0], [2.4, 7.1, 7.7, -27.6, 6.2, 0], [-4.2, 7.1, 7.7, -27.6, 6.2, 0]])
    yy_ = np.concatenate([np.linspace(66, 2.6, 44), [2.4, -1, -4.2]])
    kk = PchipInterpolator(key[::-1, 0], key[::-1, 1:], axis=0)(yy_)
    ex = kk[:, :1] * np.sign(np.sin(a)) * np.abs(np.sin(a)) ** 0.9
    ez = np.cos(a) * np.where(np.cos(a) > 0, kk[:, 3:4], kk[:, 1:2])
    lk = kk[:, 4:5]
    heel = np.stack([mid(-14) + ex * (1 - lk) + ring[None, :, 0] * lk, np.repeat(yy_[:, None], 48, 1), kk[:, 2:3] + ez * (1 - lk) + ring[None, :, 1] * lk], -1)
    top_y_ = np.interp(heel[..., 2], zs, rows_[:, 0]) - 1.2
    heel[..., 1] += (top_y_ - 66) * np.clip((heel[..., 1] - 40) / 26, 0, 1)
    n = 48; tri = []
    for i in range(len(yy_) - 1):
        a_ = i * n + np.arange(n); b_ = i * n + (np.arange(n) + 1) % n
        tri += [np.stack([a_, a_ + n, b_], 1), np.stack([b_, a_ + n, b_ + n], 1)]
    parts.append((heel.reshape(-1, 3), np.concatenate(tri), 1))
    return parts


shoe = build_shoe()
sp, si, counts, off = [], [], [], 0
for args, lift in zip(POSES, lifts):
    for v, tri, mat in shoe:
        q = pose(v * mm, *args, rigid_foot=True); q[:, 1] += lift
        t_ = tri if args[0] > 0 else tri[:, ::-1]
        sp.append(q); si.append(t_); counts.append([len(q), t_.size, mat])
TOE_ROW = int(np.argmax(base[:, 0, 2] > 0.152))                             # 从这一行往后，脚完全包在鞋里
VAMP_ROW = int(np.argmax(base[:, COLS // 2, 2] > 0.118))

# ---------------------------------------------------------------- 骨盆处的衬裙（藏在短裙里，给裙子做碰撞体）
LIN = np.array([[1.10, .118, .084, 0], [1.045, .124, .088, 0], [0.99, .150, .100, .002], [0.93, .176, .112, .0], [0.88, .182, .114, .001], [0.825, .180, .110, .002]])
yy = np.linspace(LIN[-1, 0], LIN[0, 0], 60)
lin = PchipInterpolator(LIN[::-1, 0], LIN[::-1, 1:], axis=0)(yy)
a = np.linspace(0, 2 * np.pi, 96, endpoint=False)
lining = np.stack([lin[:, :1] * np.cos(a), np.repeat(yy[:, None], 96, 1), lin[:, 1:2] * np.sin(a) + lin[:, 2:]], -1)

# ---------------------------------------------------------------- 距离场
H = 0.006
lo = np.array([-0.27, -0.012, -0.24]); hi = np.array([0.27, 1.13, 0.25])
dims = np.ceil((hi - lo) / H).astype(int) + 1
g = np.stack(np.meshgrid(*[lo[k] + H * np.arange(dims[k]) for k in range(3)], indexing="ij"), -1)
pts = g.reshape(-1, 3)


def signed(points, normals):
    d, i = cKDTree(points).query(pts, workers=-1)
    plane = ((pts - points[i]) * normals[i]).sum(1)
    near = np.abs(plane) * 1.0
    return np.where(d < 0.02, np.sign(plane) * np.maximum(near, d * 0.0), np.sign(plane) * d)


def dense(P, N):                                                             # 加密采样点，减小最近点误差
    out_p, out_n = [], []
    for a_, b_ in ((0, 0), (0, .5), (.5, 0), (.5, .5)):
        f = lambda A: (A * (1 - a_) + np.roll(A, -1, 1) * a_)[:-1] * (1 - b_) + (A * (1 - a_) + np.roll(A, -1, 1) * a_)[1:] * b_
        out_p.append(f(P).reshape(-1, 3)); n = f(N).reshape(-1, 3); out_n.append(n / np.linalg.norm(n, axis=1, keepdims=True))
    return np.concatenate(out_p), np.concatenate(out_n)


field = np.full(len(pts), 1e9)
for q, n in zip(legs, nrms):
    field = np.minimum(field, np.maximum(signed(*dense(q, n)), pts[:, 1] - 0.89))     # 大腿顶端是开口的，往上不算身体
ell = np.stack([np.interp(pts[:, 1], yy, lin[:, k]) for k in range(3)], 1)
rad = np.hypot(pts[:, 0] / ell[:, 0], (pts[:, 2] - ell[:, 2]) / ell[:, 1])
side = (rad - 1) * np.minimum(ell[:, 0], ell[:, 1]) * np.where(rad > 1, 1.25, 1)
field = np.minimum(field, np.maximum(side, LIN[-1, 0] - pts[:, 1]))
field = field.reshape(dims)                                                  # [x][y][z]
RANGE = 0.3

# ---------------------------------------------------------------- 环境遮蔽：从每个顶点朝半球各方向沿距离场走
rng = np.random.default_rng(3)
dirs = rng.normal(size=(56, 3)); dirs /= np.linalg.norm(dirs, axis=1, keepdims=True)


def ao(P, N):
    p, n = P.reshape(-1, 3), N.reshape(-1, 3)
    acc, wsum = np.zeros(len(p)), np.zeros(len(p))
    for d in dirs:
        c = n @ d
        w = np.clip(c, 0, 1); vis = np.ones(len(p))
        for t in (0.012, 0.024, 0.045, 0.08, 0.13):
            q = p + n * 0.003 + d * t
            v = map_coordinates(field, ((q - lo) / H).T, order=1, mode="nearest")
            v = np.minimum(v, q[:, 1] + 0.004)                              # 地面
            vis = np.minimum(vis, np.clip(0.5 + v / (0.55 * t), 0, 1))
        acc += w * vis; wsum += w
    k = (acc / wsum).reshape(P.shape[:2])
    k = np.concatenate([k[:, -8:], k, k[:, :8]], 1)
    return gaussian_filter1d(gaussian_filter1d(k, 1.6, axis=1), 1.6, axis=0)[:, 8:-8]


occ = [ao(q, n) for q, n in zip(legs, nrms)]
print("AO", [(o.min().round(2), o.max().round(2)) for o in occ])

os.makedirs(OUT, exist_ok=True)
np.stack(legs).astype(np.float32).tofile(os.path.join(OUT, "leg_pos.bin"))
np.stack(nrms).astype(np.float32).tofile(os.path.join(OUT, "leg_nrm.bin"))
(np.clip(np.stack(occ), 0, 1) * 255).astype(np.uint8).tofile(os.path.join(OUT, "leg_ao.bin"))
(np.clip(field.transpose(2, 1, 0) / RANGE, -1, 1) * 32767).astype(np.int16).tofile(os.path.join(OUT, "sdf.bin"))
np.concatenate(sp).astype(np.float32).tofile(os.path.join(OUT, "shoe_pos.bin"))
np.concatenate(si).astype(np.uint32).tofile(os.path.join(OUT, "shoe_idx.bin"))
json.dump({
    "sdf": {"dims": [int(d) for d in dims], "origin": lo.tolist(), "cell": H, "range": RANGE},
    "leg": {"cols": COLS, "rows": ROWS, "subdiv": SUBDIV, "simCols": SIM_COLS, "simRows": SIM_ROWS, "length": round(float(length), 5)},
    "toeRow": TOE_ROW, "vampRow": VAMP_ROW, "shoe": counts,
    "lining": LIN.tolist(),
}, open(os.path.join(OUT, "meta.json"), "w"), indent=1)
print("导出完成", ROWS, "x", COLS, "length %.3f" % length)

"""平底鞋：厚底板鞋、德训鞋、帆布鞋、雪地靴、洞洞鞋、凉拖、毛绒拖鞋，以及露跟的帆布半拖、雪地拖 -> web/data/shoes.bin.gz + shoes.json
用法: python scripts/build_shoes.py          （先运行 build_foot.py；只依赖 numpy + scipy）

包脚的鞋由 shoe_form.py 按底样和轮廓线绷出来，拼片线烘成有符号距离贴图；拖鞋直接从脚面外扩。鞋和脚共用骨架：
0 脚身，16 鞋头（随跖趾关节弯折），17 拖鞋后半（走路时慢半拍离开脚跟）。
这里只管形状；鞋面的拼片、车线、网布、麂皮、绒毛都在 web/shoes.js 的着色器里按位置画。长度单位米，写死的数以毫米计。
"""
import gzip, json, os
import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator
from scipy.ndimage import gaussian_filter1d, map_coordinates
from scipy.spatial import cKDTree
from leg_shape import OUT, smooth
from shoe_form import COL as FC, ROW as FR, Boot, Upper, along, above, ahead, plan, pline, shape, smooth_curve, ss

mm = .001
info = json.load(open(os.path.join(OUT, "rig.json"))); raw = open(os.path.join(OUT, "foot.bin"), "rb").read()
read = lambda n: np.frombuffer(raw, {"f": "<f4", "H": "<u2", "B": "u1"}[info["parts"][n][2]], info["parts"][n][1], info["parts"][n][0])
FL = info["floor"]; R1 = 163
G = read("hpos")[:R1 * 65 * 3].reshape(R1, 65, 3)[:, :64].astype(float); PHI = read("hphi")[:R1 * 65].reshape(R1, 65)[:, :64].astype(float)
SKIN = read("pos").reshape(-1, 3).astype(float); PIV = np.array(info["pivots"]); MTP = PIV[1:14:3].mean(0)
G = G - [0, FL, 0]; SKIN = SKIN - [0, FL, 0]                                   # 从这里起脚底高度为 0
ROW, COL = 150, 128                                                          # 鞋面网格


def grid_normals(P, closed=True):
    du = np.roll(P, -1, 1) - np.roll(P, 1, 1) if closed else np.gradient(P, axis=1)
    n = np.cross(np.gradient(P, axis=0), du); n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-12
    return n


def blur(P, a, b):                                                           # a 绕圈，b 沿脚
    return np.stack([gaussian_filter1d(gaussian_filter1d(P[..., k], a, axis=1, mode="wrap"), b, axis=0, mode="nearest") for k in range(P.shape[-1])], -1)


# 脚的外轮廓：每个 z 处的左右边界和高度
zs = np.linspace(SKIN[:, 2].min(), SKIN[:, 2].max(), 120); lo, hi, top = [], [], []
for z in zs:
    q = SKIN[np.abs(SKIN[:, 2] - z) < 2.5 * mm]; w = q[q[:, 1] < 30 * mm]
    lo.append(w[:, 0].min()); hi.append(w[:, 0].max()); top.append(q[:, 1].max())
lo, hi, top = (gaussian_filter1d(np.array(a), 2.5) for a in (lo, hi, top)); Z0, Z1 = zs[0], zs[-1]


def hull(z, v):                                                               # 凸包上沿：足弓内凹处拉平
    keep = [0]
    for i in range(1, len(z)):
        while len(keep) > 1 and (v[keep[-1]] - v[keep[-2]]) * (z[i] - z[keep[-2]]) <= (v[i] - v[keep[-2]]) * (z[keep[-1]] - z[keep[-2]]): keep.pop()
        keep.append(i)
    return gaussian_filter1d(np.interp(z, z[keep], v[keep]), 3)
LO, HI = lo * .35 - hull(zs, -lo) * .65, hi * .35 + hull(zs, hi) * .65
_s = SKIN[SKIN[:, 1] < 30 * mm]; SOLE = cKDTree(_s[:, [0, 2]])
def under(x, z):                                                             # 脚底板离地的高度（足弓处不为零）
    d, i = SOLE.query(np.stack([x, z], -1), k=24); return np.where(d[..., 0] < 6 * mm, _s[i, 1].min(-1), 0)


def last(clear, toe, peak, boxy, height, power):
    """鞋楦：脚踝到足弓沿用脚形外扩 clear；跖球往前换成平滑的鞋头——长出 toe，尖端偏向 peak，断面是圆角盒子"""
    P = blur(G, .8, 1.2); N = grid_normals(P); N *= np.sign((N[:80] * (P - P.mean(1, keepdims=True))[:80]).sum()); N = blur(N, 2, 3); N /= np.linalg.norm(N, axis=-1, keepdims=True)
    P = P + N * clear; x, y, z = P[..., 0], P[..., 1], P[..., 2]; zone = smooth(-42 * mm, -18 * mm, z) * smooth(96 * mm, 74 * mm, z) * smooth(52 * mm, 16 * mm, y); c = (np.interp(z, zs, lo) + np.interp(z, zs, hi)) / 2
    f = np.clip((c - x) / (c - np.interp(z, zs, lo)), 0, 1); g = np.clip((x - c) / (np.interp(z, zs, hi) - c), 0, 1)
    P[..., 1] = y - under(x, z) * smooth(44 * mm, 2 * mm, y) * smooth(-42 * mm, -18 * mm, z); P[..., 0] = x + ((np.interp(z, zs, LO) - np.interp(z, zs, lo)) * f + (np.interp(z, zs, HI) - np.interp(z, zs, hi)) * g) * zone; P = blur(P, 1.2, 1.2)
    zb, ze = 62 * mm, Z1 + toe; z = P[..., 2]; w = smooth(40 * mm, 92 * mm, z)
    f = np.clip((z - zb) / (Z1 + clear - zb), 0, 1); z2 = np.where(z > zb, zb + f * (ze - zb), z); z2 = z * (1 - w) + z2 * w
    # 平面轮廓：在跖球处与脚同宽，往前按椭圆收拢
    zw = 100 * mm; l0, h0 = np.interp(zw, zs, LO) - clear, np.interp(zw, zs, HI) + clear
    e = np.clip((z2 - zw) / (ze - zw), 0, 1); cap = np.clip(1 - e ** power, 0, 1) ** (1 / power); mid = (l0 + h0) / 2 * (1 - e ** 1.5) + peak * e ** 1.5
    L = np.where(z2 < zw, np.interp(z2, zs, LO) - clear, mid - (mid - l0) * cap); H = np.where(z2 < zw, np.interp(z2, zs, HI) + clear, mid + (h0 - mid) * cap)
    T = np.interp(z2, zs, top) + clear; T = T * (1 - e) + height * e; T = T * (.45 + .55 * np.clip(1 - np.clip((z2 - (ze - 26 * mm)) / (26 * mm), 0, 1) ** 2.4, 0, 1) ** .5)
    cx, cy = (L + H) / 2, T * .42; a = np.arctan2(P[..., 1] - np.clip(np.interp(z, zs, top) * .42, 0, None), P[..., 0] - (np.interp(z, zs, lo) + np.interp(z, zs, hi)) / 2)
    ca, sa = np.cos(a), np.sin(a); hx, hy = np.maximum((H - L) / 2, .4 * mm), np.where(sa > 0, T - cy, cy + clear * .4)
    r = (np.abs(ca / hx) ** boxy + np.abs(sa / np.maximum(hy, .4 * mm)) ** boxy) ** (-1 / boxy)
    S = np.stack([cx + r * ca, cy + r * sa, z2], -1)
    return blur(P * (1 - w[..., None]) + S * w[..., None], .7, 1.0)


def settle(P, below, grow, heel=1.):
    """鞋帮下半截和鞋底对齐：后跟下沿不往里收，四周不超出鞋底轮廓。返回 (鞋楦, 鞋底轮廓)"""
    P = P.copy(); y, z = P[..., 1], P[..., 2]; ys = np.linspace(0, 60 * mm, 40); back = np.array([-z[np.abs(y - t) < 3 * mm].min() for t in ys]); full = np.maximum.accumulate(back[::-1])[::-1]; c = -15 * mm
    k = 1 + (np.interp(y, ys, (full + c) / (back + c)) - 1) * heel * smooth(-12 * mm, -30 * mm, z) * smooth(0, 5 * mm, y); k = np.clip(k, 1, 1.45); P[..., 0] *= 1 + (k - 1) * .8; P[..., 2] = c + (z - c) * k
    lp = outline(P, below, grow); q = P[..., [0, 2]].reshape(-1, 2); d, i = cKDTree(lp[0]).query(q); sd = ((q - lp[0][i]) * lp[1][i]).sum(1); over = np.clip(sd + grow + .4 * mm, 0, None) * smooth(40 * mm, 24 * mm, P[..., 1].ravel()) * (d < 25 * mm)
    q = q - lp[1][i] * over[:, None]; P[..., 0], P[..., 2] = q[:, 0].reshape(y.shape), q[:, 1].reshape(y.shape); return blur(P, .6, .8), lp


def sample(A, r, c):                                                         # 在网格上按 (行, 列) 三次插值，列首尾相接
    A = np.concatenate([A[:, -4:], A, A[:, :5]], 1); A = A.reshape(*A.shape[:2], -1)
    return np.stack([map_coordinates(A[..., k], [r, np.mod(c, 64) + 4], order=3, mode="nearest") for k in range(A.shape[-1])], -1)


def open_top(P, line, rows=ROW, cols=COL, pw=1.15):
    """沿鞋口线 y = line(z) 剪开，每一列从鞋口重新均匀取样到鞋尖"""
    cc = np.arange(cols) * 64 / cols; fine = np.arange(0, R1 - 1 + 1e-6, .1)
    S = sample(P, *np.meshgrid(fine, cc, indexing="ij")); above = S[..., 1] - line(S[..., 2]); start = np.empty(cols)
    for j in range(cols): k = np.nonzero(above[:, j] > 0)[0]; start[j] = fine[k.max()] if len(k) else 0
    start = gaussian_filter1d(start, 2, mode="wrap"); t = np.linspace(0, 1, rows)[:, None] ** pw
    r = start + (R1 - 1 - start) * t
    return r, np.repeat(cc[None], rows, 0)


def quads(rows, cols, closed=True, base=0):
    c = np.arange(cols if closed else cols - 1); r = np.arange(rows - 1)[:, None]; a = (r * cols + c).ravel(); b = (r * cols + (c + 1) % cols).ravel()
    return np.concatenate([np.stack([a, a + cols, b], 1), np.stack([b, a + cols, b + cols], 1)]) + base


def orient(P, tri, out):                                                     # 三角面朝外；out 是每个顶点大致的外方向
    n = np.cross(P[tri[:, 1]] - P[tri[:, 0]], P[tri[:, 2]] - P[tri[:, 0]])
    return tri if (n * out[tri[:, 0]]).sum() > 0 else tri[:, ::-1]


def vnormals(P, tri):
    f = np.cross(P[tri[:, 1]] - P[tri[:, 0]], P[tri[:, 2]] - P[tri[:, 0]]); N = np.zeros_like(P)
    for k in range(3):
        for a in range(3): N[:, a] += np.bincount(tri[:, k], f[:, a], len(P))
    return N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-20)


FOOTTREE = cKDTree(G.reshape(-1, 3))
def ankle(P): return PHI.ravel()[FOOTTREE.query(P)[1]]                       # 随踝弯曲的程度，取自最近的脚面
def bones(P, flap=None):
    """跖趾关节前后的分配；flap 为 True 时后半归拖鞋骨"""
    w = smooth(MTP[2] - 16 * mm, MTP[2] + 14 * mm, P[:, 2]); J = np.zeros((len(P), 4), int); W = np.zeros((len(P), 4)); J[:, 1] = 16; J[:, 2] = 17; W[:, 1] = w
    if flap is None: W[:, 0] = 1 - w
    else: W[:, 2] = (1 - w) * flap; W[:, 0] = (1 - w) * (1 - flap)
    return J, W


buf, shoes = bytearray(), {}
def put(a, fmt):
    a = np.ascontiguousarray(a, fmt)
    while len(buf) % 4: buf.append(0)
    o = [len(buf), int(a.size), {"<f4": "f", "<u2": "H", "<i2": "h", "i1": "b", "u1": "B"}[fmt]]; buf.extend(a.tobytes()); return o
fix = lambda a, k: np.clip(np.rint(np.asarray(a) * k), -32767, 32767)       # 位置存到 0.01 毫米，展开坐标 0.02 毫米，体积减半
def part(shoe, mat, P, tri, out, uv=None, flap=None, rigid=False, N=None, st=None):
    P = P.reshape(-1, 3); tri = orient(P, tri, out.reshape(-1, 3)); N = vnormals(P, tri) if N is None else N.reshape(-1, 3); J, W = bones(P, flap)
    phi = np.ones(len(P)) if rigid else ankle(P); uv = np.zeros((len(P), 2)) if uv is None else uv.reshape(-1, 2)
    assert len(P) < 65536
    q = {"mat": mat, "pos": put(fix(P + [0, FL, 0], 1e5), "<i2"), "nrm": put(np.rint(N * 127), "i1"), "uv": put(fix(uv, 5e4), "<i2"), "phi": put(np.rint(phi * 255), "u1"), "joint": put(J, "u1"), "weight": put(np.rint(W * 255), "u1"), "index": put(tri, "<u2")}
    if st is not None: q["st"] = put(np.rint(np.clip(st.reshape(-1, 2), 0, 1) * 65535), "<u2")
    shoes[shoe].append(q)


def arc_uv(P):                                                               # 以米计的展开坐标：u 绕圈，v 沿脚
    du = np.linalg.norm(np.diff(P, axis=1, prepend=P[:, :1]), axis=-1).mean(0).cumsum(); dv = np.linalg.norm(np.diff(P, axis=0, prepend=P[:1]), axis=-1).mean(1).cumsum()
    return np.stack(np.meshgrid(du, dv), -1)


def seam(P):                                                                 # 首尾多存一列，展开坐标不断
    return np.concatenate([P, P[:, :1]], 1)


strapped = lambda A: .8 * smooth(36 * mm, 6 * mm, A.reshape(-1, 3)[:, 1])         # 鞋带顶面贴着脚背走，两侧跟着鞋底
cup = lambda edge, base: (lambda xz, k, y: base * mm + (y - base * mm) * smooth(.62, 1, k) + 5.5 * mm * np.exp(-((xz[:, 1] - 28 * mm) / (22 * mm)) ** 2) * smooth(4 * mm, -28 * mm, xz[:, 0]) * smooth(1.02, .9, k))


def outline(P, below, grow, n=220):
    """鞋底的平面轮廓：取鞋面靠下部分的投影，外扩 grow，两端圆角"""
    q = P.reshape(-1, 3); e = q[q[:, 1] < 26 * mm]; q = q[q[:, 1] < below]; z0, z1 = e[:, 2].min() - grow, e[:, 2].max() + grow; z = np.linspace(z0, z1, 90); a, b = [], []
    for t in z:
        s = q[np.abs(q[:, 2] - np.clip(t, z0 + grow + 2 * mm, z1 - grow - 2 * mm)) < 5 * mm]; s = s if len(s) else e[np.argsort(np.abs(e[:, 2] - t))[:12]]; a.append(s[:, 0].min() - grow); b.append(s[:, 0].max() + grow)
    a, b = np.array(a), np.array(b); a, b = gaussian_filter1d(a * .4 - hull(z, -a) * .6, 3), gaussian_filter1d(b * .4 + hull(z, b) * .6, 3); m = (a + b) / 2; h = (b - a) / 2
    e = np.maximum(np.clip((z0 + 27 * mm - z) / (27 * mm), 0, 1), np.clip((z - z1 + 34 * mm) / (34 * mm), 0, 1)); h = h * np.sqrt(np.clip(1 - e ** 2.3, 0, 1)) + 1e-5
    loop = np.concatenate([np.stack([m - h, z], 1), np.stack([m + h, z], 1)[::-1]]); s = np.r_[0, np.linalg.norm(np.diff(np.r_[loop, loop[:1]], axis=0), axis=1).cumsum()]; t = np.arange(n) / n * s[-1]
    loop = np.stack([np.interp(t, s, np.r_[loop[:, k], loop[0, k]]) for k in range(2)], 1); loop = np.stack([gaussian_filter1d(loop[:, k], 1.6, mode="wrap") for k in range(2)], 1)
    g = np.roll(loop, -1, 0) - np.roll(loop, 1, 0); nn = np.stack([g[:, 1], -g[:, 0]], 1); nn /= np.linalg.norm(nn, axis=1, keepdims=True); nn *= np.sign((nn * (loop - loop.mean(0))).sum())
    return loop, nn, s[-1], np.stack([m, z], 1)


def sole(shoe, mat, loop, nn, length, mid, profile, spring=(3, 4), bed=None, flap=None, notch=None, tread="tread"):
    """鞋底：profile 是 [(外扩, 高度)…] 从上沿到底边，可以是 z 的函数；spring 鞋头、后跟离地多少毫米；bed(x, z) 给出鞋垫面高度"""
    z = loop[:, 1]; z0, z1 = z.min(), z.max(); lift = spring[0] * mm * smooth(z1 - 62 * mm, z1, z) ** 1.6 + spring[1] * mm * smooth(z0 + 34 * mm, z0, z) ** 1.6
    prof = np.array([profile(v) for v in z]) * mm; rings = []                                                                                    # (n, k, 2)
    for k in range(prof.shape[1]):
        p = loop + nn * prof[:, k, :1]; low = np.clip((prof[:, 0, 1] - prof[:, k, 1]) / (prof[:, 0, 1] - prof[:, -1, 1]), 0, 1); rings.append(np.column_stack([p[:, 0], prof[:, k, 1] + lift * low, p[:, 1]]))
    P = np.array(rings)
    if notch: P[-2:, :, 1] += notch(np.arange(len(loop)) / len(loop) * length / mm, z / mm)[None] * mm * np.array([.75, 1])[:, None]
    wall = seam(P); u = np.linspace(0, length, wall.shape[1]); hgt = np.r_[0, np.linalg.norm(np.diff(P.mean(1), axis=0), axis=-1) + np.abs(np.diff(P[..., 1].mean(1)))].cumsum()
    part(shoe, mat, wall, quads(*wall.shape[:2], closed=False), wall - [wall[..., 0].mean(), wall[..., 1].mean(), wall[..., 2].mean()], np.stack(np.meshgrid(u, hgt), -1), flap=flap, rigid=True)
    def disc(edge, height, up, name):                                        # 往中线收拢的一片：底面和鞋垫
        cx = np.column_stack([np.interp(edge[:, 2], mid[:, 1], mid[:, 0]), np.clip(edge[:, 2], z0 + 26 * mm, z1 - 30 * mm)]); R = []
        for k in np.linspace(1, 0, 12): xz = cx + (edge[:, [0, 2]] - cx) * k; R.append(np.column_stack([xz[:, 0], height(xz, k, edge[:, 1]), xz[:, 1]]))
        R = np.array(R); part(shoe, name, R, quads(*R.shape[:2]), np.tile([0, up, 0.], (R.size // 3, 1)), R[..., [0, 2]], flap=flap, rigid=True)
    disc(P[-1], lambda xz, k, y: y, -1, tread)
    if bed: disc(P[0], bed, 1, "bed")
    return P


def tube(shoe, mat, path, wid, thick, up, flap=None, sides=10):
    """扁鞋带：沿 path 扫一个扁椭圆，up 是每点的外法线"""
    path = np.asarray(path); t = np.gradient(path, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True); up = up - t * (up * t).sum(1, keepdims=True); up /= np.linalg.norm(up, axis=1, keepdims=True); side = np.cross(t, up)
    a = np.arange(sides) / sides * 2 * np.pi; w = np.broadcast_to(wid, len(path))[:, None, None]; ring = side[:, None] * (np.cos(a)[None, :, None] * w) + up[:, None] * (np.sin(a)[None, :, None] * thick); P = seam(path[:, None] + ring)
    s = np.r_[0, np.linalg.norm(np.diff(path, axis=0), axis=1).cumsum()]
    part(shoe, mat, P, quads(*P.shape[:2], closed=False), seam(ring), np.stack(np.meshgrid(np.linspace(0, 1, sides + 1), s), -1), flap=flap)


def spline(pts, n):
    pts = np.asarray(pts, float); s = np.r_[0, np.linalg.norm(np.diff(pts, axis=0), axis=1).cumsum()]; return CubicSpline(s, pts, axis=0)(np.linspace(0, s[-1], n))


def line(*pts):                                                              # 鞋口线：侧面看 z -> 高度（毫米）
    p = np.array(pts, float) * mm; f = PchipInterpolator(p[:, 0], p[:, 1]); return lambda z: f(np.clip(z, p[0, 0], p[-1, 0]))


meta = {}
hide = np.zeros((2, 4), object)
HP = read("hpos").reshape(-1, 3) - [0, FL, 0]
soft = lambda d: np.clip(.5 + d / (16 * mm), 0, 1)                          # 存成有符号距离，边界在 0.5 处，插值后是平滑的线
def cover(i, fn):                                                            # 被鞋遮住的皮肤和袜面不画，避免从鞋面里顶出来
    for k, Q in enumerate((SKIN, HP)): hide[k, i] = soft(fn(Q[:, 0], Q[:, 1], Q[:, 2]))

# ---------------------------------------------------------------- 包脚的鞋（毫米）
M = mm
def make(shoe, mat, U, layers, thick, lining="lining", mule=False, depth=30, full=False):
    """外层、里衬、鞋口卷边；layers 烘成贴图"""
    S, N = U.S, U.N; st = np.stack(np.meshgrid(np.arange(FC + 1) / FC, np.linspace(0, 1, FR)), -1); uv = np.stack([np.broadcast_to(np.r_[U.arc, U.arc[-1] + 3], (FR, FC + 1)), seam(np.concatenate([np.zeros((1, FC)), np.linalg.norm(np.diff(S, axis=0), axis=-1).cumsum(0)])[..., None])[..., 0]], -1) * M
    f = (lambda Q: strapped(Q * M)) if mule else (lambda Q: None); A = seam(S); part(shoe, mat, A * M, quads(FR, FC + 1, closed=False), seam(N), uv, flap=f(A), N=seam(N), st=st)
    th = thick * (1 - U.front * .75)[None, :, None]; ro = thick * (1 - ss(U.start - .02, U.start + .004, U.k) * .92)[None, :, None]; te = U.coords()["te"]; a = np.linspace(0, np.pi, 9)[:, None, None]; up = np.array([0, 1, 0.]) * (1 - U.front)[None, :, None] + N[-1:] * U.front[None, :, None] * 0
    tr = thick * (1 - .8 * ss(U.start - .09, U.start - .01, U.k))[None, :, None]; tr = np.where(U.start > 1, th, tr); roll = S[-1] - N[-1] * tr * (.5 - .5 * np.cos(a)) + up * ro * .5 * np.sin(a); k = 0 if full else int(FR * .30); inner = (S - N * th)[k:][::-1]; I = seam(np.concatenate([roll, inner[1:]])); In = seam(np.concatenate([N[-1:] * np.cos(a) + up * np.sin(a) + 1e-6, -N[k:][::-1][1:]])); In /= np.linalg.norm(In, axis=-1, keepdims=True)
    q = np.r_[np.full(9, FR - 1.), np.arange(k, FR)[::-1][1:]] / (FR - 1); st2 = np.stack(np.meshgrid(np.arange(FC + 1) / FC, q), -1); part(shoe, lining, I * M, quads(*I.shape[:2], closed=False), In, np.stack([np.broadcast_to(uv[0, :, 0], I.shape[:2]), np.broadcast_to(np.arange(len(I))[:, None] * .0012, I.shape[:2])], -1), flap=f(I), N=In, st=st2)
    T = U.bake(layers); meta.setdefault(shoe, {}); meta[shoe]["tex"] = [T.shape[1], T.shape[0], put(T[..., :4], "u1")] + ([put(T[..., 4:], "u1")] if len(layers) > 4 else [])


def fine(L, n=440):                                                          # 鞋底用更密的一圈点
    c = CubicSpline(np.arange(len(L) + 1), np.vstack([L, L[:1]]), bc_type="periodic")(np.arange(n) * len(L) / n); g = np.roll(c, -1, 0) - np.roll(c, 1, 0); m = np.stack([g[:, 1], -g[:, 0]], 1); m /= np.linalg.norm(m, axis=1, keepdims=True); return c, m * np.sign((m * (c - c.mean(0))).sum())
def under_sole(shoe, mat, pl, prof, **kw):
    L, _, length, mid = pl; c, n = fine(L); sole(shoe, mat, c * M, n, length * M, mid * M, prof, **kw)


def lace_up(shoe, U, zs, w, half, sink=1.6, tongue=(14, 2.2), eyelet=None, mule=False, slant=3.2):
    """鞋舌 + 一道道平直的鞋带（不打蝴蝶结，带头收进鞋里）。zs：每排眼孔的 z；w(z)：开口半宽；half：鞋带半宽"""
    f = (lambda Q: strapped(Q * M)) if mule else (lambda Q: None); C = np.linspace(-1, 1, 25); zt = np.linspace(zs[-1] + 13, U.zc + 1, 44); rows_ = []
    for z in zt: p, n = U.find(np.full(25, z), C * (w(z) + 7)); rows_.append(p - n * (sink + 1.0 * np.abs(C[:, None]) ** 2 * 1.2))
    F = np.array(rows_); d = F[-1] - F[-6]; d = d.mean(0) / np.linalg.norm(d.mean(0)); e = np.arange(1, 17)[:, None, None] / 16; E = F[-1] + d * e * tongue[0] + np.array([0, .25, 1]) * e ** 2 * 3.5 - d * (np.abs(C)[None, :, None] ** 3.2) * e * tongue[0] * .42
    T = np.concatenate([F, E]); clear_ = np.interp(T[..., 1], [70, 80, 90, 100, 110, 120, 140], [93, 79, 67, 57.5, 49, 43, 36]) + 2.2 - .008 * (T[..., 0] - 1) ** 2; T[..., 2] = np.maximum(T[..., 2], clear_)               # 鞋舌贴在脚背外面
    T = np.stack([gaussian_filter1d(T[..., k], 1.6, axis=0, mode="nearest") for k in range(3)], -1); n = grid_normals(T, closed=False); n *= np.sign((n[..., 1] + n[..., 2]).sum()); t = np.linspace(0, 1, len(T)); th = (.5 + tongue[1] * ss(.45, .95, t) * np.clip((1 - t) / .06, 0, 1) ** .5)[:, None, None] * np.sqrt(np.clip(1 - C ** 6, 0, 1))[None, :, None]
    Q = np.concatenate([T + n * th, (T - n * th)[:, ::-1]], 1); s_ = np.r_[0, np.linalg.norm(np.diff(T[:, 12], axis=0), axis=1).cumsum()]; part(shoe, "tongue", Q * M, quads(*Q.shape[:2]), np.concatenate([n, -n[:, ::-1]], 1), np.stack(np.meshgrid(np.r_[C, C[::-1]] * .02, s_ * M), -1), flap=f(Q))
    eyes = []
    for i, z in enumerate(zs):
        sl = slant * (1 if i < len(zs) - 1 else .3); W = w(z) + 4.2; c = np.linspace(-1, 1, 33); p, m = U.find(z + sl * np.abs(c) ** 1.6 * -1, c * W); h = np.interp(np.abs(c) * W, [0, w(z) - 1, w(z) + 1.2, W - 1.4, W], [.35, 1.15, 1.5, 1.05, -1.0])
        tube(shoe, "lace", (p + m * h[:, None]) * M, half * M, .62 * M, m, flap=f(p) if False else None); eyes += [U.find(z - sl, -W)[0][0], U.find(z - sl, W)[0][0]]
        if eyelet:
            for q, nn_ in (map(lambda a: (a[0][0], a[1][0]), (U.find(z - sl, -W), U.find(z - sl, W)))):
                a = np.linspace(0, 2 * np.pi, 19)[:-1]; b = np.linspace(0, 2 * np.pi, 9)[:-1]; x = np.cross(nn_, [0, 0, 1.]); x /= np.linalg.norm(x); y = np.cross(nn_, x); rad = x * np.cos(a)[:, None] + y * np.sin(a)[:, None]; R_ = q + nn_ * .25 + rad[:, None] * (eyelet + .85 * np.cos(b))[None, :, None] + nn_ * (.7 * np.sin(b))[None, :, None]; O = rad[:, None] * np.cos(b)[None, :, None] + nn_ * np.sin(b)[None, :, None]
                R_ = np.concatenate([R_, R_[:1]]); O = np.concatenate([O, O[:1]]); part(shoe, "metal", R_ * M, quads(*R_.shape[:2]), O)
    meta.setdefault(shoe, {})["eyes"] = [[float(v) for v in np.round(e, 2)] for e in eyes]


hides = {}
def conceal(shoe, collar, zc, inset=6):                                      # 藏在鞋里的皮肤：鞋口线以下、鞋口以前
    hides[shoe] = lambda x, y, z: np.where(z / M < zc, np.maximum(collar(z / M) - inset - y / M, z / M - zc + 4), np.minimum(z / M - zc + 4, 400)) * M

# —— 帆布鞋：平直的硫化底，细长低矮的鞋头，窄开口一直开到橡胶头跟前
PC = plan(pline((-47, -29), (-10, -31), (40, -27.5), (100, -33), (138, -33), (196, -28)), pline((-47, 29), (-10, 32), (40, 35), (88, 43), (128, 47.5), (196, 40)), -47, 196, 5, toe_r=50, toe_p=2.15)
RC = [(62, 98), (84, 81), (110, 62), (136, 48), (153, 41), (164, 36)]; zeyes = [70, 80.5, 91, 101.5, 112, 122.5, 133, 143]
def chuck(shoe, collar, mule):
    shoes[shoe] = []; L, n, _, mid = PC; U = Upper(L, n, mid, RC, collar, 62, pline((-47, .95), (0, 1.0), (24, 1.06), (42, 1.16), (62, 1.12)), front=15, dome=32, rise=.50, reach=.66, bulge=.8, lean=2.5); w = pline((62, 12), (100, 10), (146, 7)); front = pline((6, 74), (14, 82), (24, 99), (35, 122), (48, 141))
    make(shoe, "canvas", U, [lambda D: D["z"] - 158 - .010 * (D["x"] - 5) ** 2, lambda D: front(D["y"]) - D["z"], lambda D: np.minimum(w(D["z"]) - np.abs(D["rd"]), np.minimum(148 - D["z"], D["z"] - 25)), lambda D: np.minimum(7 - np.abs(D["x"]), -D["z"]), lambda D: D["te"], lambda D: np.minimum(w(D["z"]) + 11 - np.abs(D["rd"]), np.minimum(153 - D["z"], D["z"] - 25))], 1.8, mule=mule)
    lace_up(shoe, U, zeyes, w, 2.7, eyelet=2.6, tongue=(17, 1.0), mule=mule)
    top = lambda z: np.interp(z, [-.047, .10, .135, .165, .196], [15, 15, 16, 19, 20]) if not mule else np.interp(z, [-.047, -.02, .02, .10, .135, .165, .196], [7, 7, 14, 15, 16, 19, 20])
    under_sole(shoe, "foxing", PC, lambda z: [(-2.5, (t := top(z)) - .3), (.2, t), (1.1, t - .9), (1.5, t - 2.4), (1.6, 6), (1.6, -5), (1.6, -12), (1.1, -13.6), (-.2, -14.2), (-3, -14.3)], spring=(6, 1), bed=insole if mule else None, flap=1. if mule else None)
    return U
insole = lambda xz, k, y: np.where(xz[:, 1] < 60 * mm, cup(5, -.8)(xz, k, y), -1.5 * mm)
kc = pline((-47, 62), (-38, 59), (-18, 50), (8, 48), (32, 63), (50, 85), (62, 98)); chuck("canvas", kc, False); conceal("canvas", kc, 62)
km = pline((-47, 3), (-22, 3), (-10, 12), (6, 34), (26, 60), (46, 83), (62, 98)); chuck("canvasMule", km, True); inside = lambda top_, z0, zc=62: (lambda x, y, z: np.where(z / M < zc, np.minimum(top_(z / M) - 10 - y / M, z / M - z0), np.maximum(np.maximum(z / M - zc - 4, top_(zc) - 9 - y / M), np.interp(z / M, [zc, zc + 20], [-6, 8]))) * M); hides["canvasMule"] = inside(km, 6)

# —— 厚底板鞋：杯底厚实，鞋头饱满带透气孔，后跟高、鞋口软包
PA = plan(pline((-48, -30), (-10, -33), (40, -30), (100, -35), (138, -36), (197, -31)), pline((-48, 30), (-10, 34), (40, 38), (88, 46), (128, 50), (197, 44)), -48, 197, 6, toe_r=50, toe_p=2.35)
shoes["court"] = []; L, n, _, mid = PA; ka = pline((-48, 76), (-38, 74), (-20, 60), (4, 54), (28, 66), (46, 86), (60, 101)); U = Upper(L, n, mid, [(60, 101), (84, 86), (112, 68), (138, 54), (152, 47), (161, 42)], ka, 60, pline((-48, .94), (0, 1.0), (24, 1.06), (42, 1.16), (62, 1.12)), front=15, dome=36, rise=.62, reach=.60, bulge=1.6, lean=3); wa = pline((60, 13), (100, 11), (140, 8.5)); c = U.coords()
U.displace(2.6 * np.exp(-((c["te"] - 9) / 8) ** 2))
g1 = pline((4, 88), (18, 97), (34, 115), (48, 131), (60, 138)); g2 = pline((4, 20), (20, 16), (40, 0), (58, -18), (80, -30)); wing = shape((84, 8), (66, 21), (44, 33), (16, 42), (-22, 46), (-24, 53), (12, 53), (44, 46), (72, 31), (96, 8))
make("court", "leather", U, [lambda D: 26 * (1 - np.sqrt(((D["z"] - 151) / 21) ** 2 + (D["rd"] / 27) ** 2)), lambda D: D["z"] - g1(D["y"]), lambda D: np.minimum(wa(D["z"]) - np.abs(D["rd"]), np.minimum(141 - D["z"], D["z"] - 25)), lambda D: np.minimum(wa(D["z"]) + 13 - np.abs(D["rd"]), np.minimum(148 - D["z"], D["z"] - 25)), lambda D: g2(D["y"]) - D["z"], lambda D: np.minimum(D["y"] - 57 - .25 * (D["z"] + 48), -24 - D["z"]), wing, lambda D: D["te"]], 3.4)
lace_up("court", U, [69, 80, 91, 102, 113, 124, 135], wa, 3.3, tongue=(15, 3.4), slant=2.2)
under_sole("court", "cup", PA, lambda z: [(-2.5, (t := np.interp(z, [-.048, .05, .13, .17, .197], [13, 11, 13, 17, 19])) - .3), (.3, t), (1.6, t - .8), (2.4, t - 2.6), (2.6, 2), (2.9, -8), (3.0, -(h := np.interp(z, [-.048, .02, .12, .197], [23, 21, 18, 17])) + 3), (2.4, -h + .8), (.8, -h), (-3, -h)], spring=(8, 3)); conceal("court", ka, 60)

# —— 德训鞋：薄生胶底，麂皮 T 字鞋头，身形修长
PT = plan(pline((-47, -28.5), (-10, -30.5), (40, -27), (100, -33), (138, -33), (198, -27)), pline((-47, 28.5), (-10, 31.5), (40, 34.5), (88, 43), (128, 47), (198, 38)), -47, 198, 5, toe_r=56, toe_p=2.05)
shoes["trainer"] = []; L, n, _, mid = PT; kt = pline((-47, 71), (-38, 67), (-20, 53), (6, 49), (30, 63), (48, 84), (60, 98)); U = Upper(L, n, mid, [(60, 98), (84, 81), (112, 62), (138, 46), (154, 36), (165, 30)], kt, 60, pline((-47, .95), (0, 1.0), (24, 1.06), (42, 1.16), (62, 1.12)), front=15, dome=33, rise=.50, reach=.64, bulge=1.0, lean=3); c = U.coords(); U.displace(1.8 * np.exp(-((c["te"] - 8) / 7) ** 2))
wt = pline((60, 12), (100, 10), (142, 7)); g = pline((92, 2), (106, 10), (124, 21), (142, 31), (156, 37), (166, 48)); side_ = shape((20, 4), (24, 24), (33, 44), (44, 60), (58, 75), (72, 74), (72, 52), (68, 28), (66, 4)); g3 = pline((-47, 44), (-30, 43), (-12, 56))
make("trainer", "leather", U, [lambda D: np.maximum(np.minimum(D["z"] - 92, g(D["z"]) - D["y"]), np.minimum(np.interp(D["z"], [136, 168], [8.5, 15]) - np.abs(D["rd"]), D["z"] - 136)), side_, lambda D: np.minimum(wt(D["z"]) - np.abs(D["rd"]), np.minimum(137 - D["z"], D["z"] - 25)), lambda D: np.minimum(wt(D["z"]) + 11.5 - np.abs(D["rd"]), np.minimum(149 - D["z"], D["z"] - 25)), lambda D: np.minimum(D["y"] - g3(D["z"]), -20 - D["z"]), lambda D: D["te"]], 2.8)
lace_up("trainer", U, [69, 79, 89, 99, 109, 119, 129], wt, 2.9, tongue=(20, 2.6), slant=2.4)
under_sole("trainer", "gum", PT, lambda z: [(-2.5, (t := np.interp(z, [-.047, .05, .13, .17, .198], [10, 8, 9.5, 13, 15])) - .3), (.2, t), (1.3, t - .7), (1.9, t - 2.2), (2.1, 0), (2.0, -6), (1.5, -(h := np.interp(z, [-.047, .1, .198], [13, 11, 10])) + 1), (.2, -h), (-3, -h)], spring=(7, 2)); conceal("trainer", kt, 60)

# —— 雪地靴：直筒、圆鼓的鞋头，外翻缝线，靴口只露一线羊毛
PB = plan(pline((-54, -33), (-10, -36), (40, -33), (100, -38), (138, -38.5), (200, -33)), pline((-54, 33), (-10, 37), (40, 41), (88, 49), (128, 53), (200, 46)), -54, 200, 7, toe_r=58, toe_p=2.2, heel_r=38)
notch = lambda u, z: 2.6 * ss(.15, .35, np.abs((u / 12.5) % 1 - .5)) * (np.abs(z - 52) > 26)
EVA = lambda z: [(-3, 3), (1.6, 3.4), (2.3, 2), (2.4, -3), (2.5, -9), (2.2, -14.5), (1.4, -16.2), (-3, -16.4)]
WRAP = lambda z: [(-3, (t := np.interp(z, [-.054, .1, .165, .2], [11, 11, 12.5, 14])) - .6), (.2, t), (1.9, t - .9), (2.7, t - 3), (2.7, t - 5.6), (2.0, 3.4), (.6, 2.4), (-3, 2.4)]
shoes["boot"] = []; L, n, _, mid = PB
U = Boot(L, mid, [(200, 2), (201.5, 13), (199, 27), (190, 40), (173, 50), (150, 58), (124, 67), (100, 77), (81, 88), (68, 100), (60, 113), (57, 126), (57, 139)], [(-54, 2), (-54, 30), (-52, 70), (-52, 139)], (46, 57, -52)); c = U.coords(); a = np.arctan2(c["x"], c["z"])
U.displace(1.5 * np.exp(-((c["y"] - 92 - 5 * np.cos(a)) / 12) ** 2) * np.sin(c["y"] / 5.2 + .9 * np.sin(2 * a)) * (.6 + .4 * np.sin(3 * a + 1)) + 1.4 * np.sin(c["y"] / 21 + 2 * np.sin(a)) * ss(40, 80, c["y"]) * ss(136, 120, c["y"]))
vs = pline((10, 73), (30, 80), (48, 92), (62, 108)); hc = pline((-54, 70), (-36, 68), (-14, 54), (6, 36), (14, 30))
make("boot", "suede", U, [lambda D: np.where(D["z"] > 13, D["y"] - vs(D["z"]), 12), lambda D: D["z"] - 13, lambda D: np.where(D["z"] < 13, hc(D["z"]) - D["y"], -12), lambda D: D["te"]], 5, depth=40)
under_sole("boot", "wrap", PB, WRAP, spring=(0, 0)); under_sole("boot", "eva", PB, EVA, spring=(5, 2), notch=notch); hides["boot"] = lambda x, y, z: 128 * M - y

# —— 雪地拖：低口露跟，鞋口一圈织带刺绣，中缝一条滚边
shoes["bootMule"] = []; kb = pline((-54, 12), (-34, 11), (-14, 19), (14, 42), (42, 72), (67, 92)); U = Upper(L, n, mid, [(67, 92), (88, 84), (110, 74), (136, 63), (154, 53)], kb, 67, pline((-54, 1), (10, 1), (40, 1.08), (67, 1.06)), dome=46, rise=.62, reach=.62, bulge=2.2, tight=1.3, front=20)
make("bootMule", "suede", U, [lambda D: 2.0 - np.where(D["z"] > 150, np.minimum(np.abs(D["rd"]), np.abs(D["x"] - U.cx(D["z"]))), np.abs(D["rd"])), lambda D: D["te"], *along(U, 18)], 4.6, mule=True)
under_sole("bootMule", "wrap", PB, WRAP, spring=(0, 0), flap=1.); under_sole("bootMule", "eva", PB, EVA, spring=(5, 2), notch=notch, bed=lambda xz, k, y: cup(4, 1.5)(xz, k, y) - 1.5 * mm, flap=1.); hides["bootMule"] = inside(kb, 14, 66)

# —— 洞洞鞋：用「213_Crocs鞋子」项目的模型（import_clog.mjs 提取），这里只负责合脚：缩放、鞋垫找平、后跟带让开脚跟
shoes["clog"] = []; raw_ = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "clog_scan.bin"), "rb").read(); cn, cm = np.frombuffer(raw_, "<u4", 2); cp = np.frombuffer(raw_, "<f4", cn * 3, 8).reshape(-1, 3).astype(float); cu = np.frombuffer(raw_, "<f4", cn * 2, 8 + cn * 24).reshape(-1, 2); ci = np.frombuffer(raw_, "<u4", cm, 8 + cn * 32).reshape(-1, 3).astype(int)
SC, SH = 264., 1.06                                                          # 1 个模型单位 = 264 毫米，脚背处略抬高
bed_ = np.interp(cp[:, 0], [-.45, -.35, -.25, -.15, -.05, .05, .15, .25, .35, .45], [-.075, -.075, -.086, -.090, -.097, -.110, -.119, -.116, -.103, -.098]); lift_ = np.where(cp[:, 1] > bed_, cp[:, 1] - bed_, (cp[:, 1] - bed_) / (bed_ + .199) * .088)
Q = np.column_stack([-cp[:, 2] * SC + 7, lift_ * SC * np.where(lift_ > 0, SH, 1) - .6, (cp[:, 0] + .489) * SC - 56]); strap_ = ss(24, 40, Q[:, 1]) * ss(8, -22, Q[:, 2]); Q[:, 2] -= 7 * strap_
# 鞋面比脚背矮的地方平滑抬高：在 (x, z) 网格上比较两者的高度
from scipy.ndimage import gaussian_filter, maximum_filter
gx, gz = np.meshgrid(np.arange(-44, 60, 3.), np.arange(56, 200, 3.)); cells = np.column_stack([gx.ravel(), gz.ravel()])
def roof(P):                                                                 # 每格的最高点
    t = cKDTree(P[:, [0, 2]]); return np.array([P[k, 1].max() if k else 0 for k in t.query_ball_point(cells, 4.)]).reshape(gx.shape)
foot_ = roof(SKIN[SKIN[:, 1] > 15 * M] / M) - 9 * ss(118, 145, gz); lack = np.clip(foot_ - roof(Q[(Q[:, 1] > 12) & (Q[:, 2] > 50)]) + 5.5, 0, 16) * (foot_ > 20); lack *= 1 - .75 * ss(104, 130, gz); lack = gaussian_filter(maximum_filter(lack, 5), 3.0, mode="nearest")
at_ = lambda A, P: map_coordinates(A, [(P[:, 2] - 56) / 3, (P[:, 0] + 44) / 3], order=1, mode="nearest"); Q[:, 1] += at_(lack, Q) * ss(14, 40, Q[:, 1]) * ss(38, 62, Q[:, 2]); print("洞洞鞋鞋面最多抬高 %.1f mm" % lack.max())
room = gaussian_filter(roof(Q[(Q[:, 1] > 12) & (Q[:, 2] > 50)]), .6)
# 后跟带外侧磨平：同一位置的点（贴图接缝处有重复）先合并再抹
key, wi = np.unique(np.round(Q, 3), axis=0, return_inverse=True); wi = wi.ravel(); e_ = np.concatenate([wi[ci][:, [0, 1]], wi[ci][:, [1, 2]], wi[ci][:, [2, 0]]]); e_ = np.concatenate([e_, e_[:, ::-1]]); from scipy.sparse import coo_matrix, diags
A_ = coo_matrix((np.ones(len(e_)), (e_[:, 0], e_[:, 1])), shape=(len(key),) * 2).tocsr(); A_.data[:] = 1; A_ = diags(1 / np.maximum(A_.sum(1).A1, 1)) @ A_; band_ = (ss(36, 40, key[:, 1]) * ss(-46, -51, key[:, 2]) * ss(34, 28, np.abs(key[:, 0] - 5)))[:, None]
for _ in range(400): key = key + band_ * .6 * (A_ @ key - key)
Q = key[wi]; nk = vnormals(key, wi[ci]); nk[np.linalg.norm(nk, axis=1) < .5] = [0, 1, 0]
part("clog", "clog", Q * M, ci, nk[wi], flap=1 - .45 * strap_, rigid=True, N=nk[wi], st=cu)
hides["clog"] = lambda x, y, z: (lambda P: np.minimum(np.minimum(P[:, 1] - at_(room, P) + 15, P[:, 2] - 66), P[:, 1] - 30) * M)(np.column_stack([x, y, z]) / M)      # 贴着鞋面的脚背不画，免得动起来顶穿

# ---------------------------------------------------------------- 拖鞋
def slipper(shoe, z_front, z_back, thick, clear, prof, bedfn, grow, mat, flap=1.):
    shoes[shoe] = []; P = last(clear, 9 * mm, -8 * mm, 2.2, 30 * mm, 2.2); lp = outline(P, 16 * mm, grow - clear); sole(shoe, "slide", *lp, prof, spring=(3, 2.5), bed=bedfn, flap=flap)
    # 鞋面带：每一列在前后两条边之间取样，两侧插进鞋底
    cc = np.arange(COL) * 64 / COL; fine = np.arange(40, R1 - 1, .1); F = sample(P, *np.meshgrid(fine, cc, indexing="ij")); keep = [j for j in range(COL) if 64 * .16 < cc[j] < 64 * .84]; K = 44; rr = []
    for j in keep:
        side = abs(cc[j] - 32) / 16; zf, zb = z_front(side) * mm, z_back(side) * mm; zz = F[:, j, 2]; k = np.maximum.accumulate(zz); rr.append(np.interp(np.linspace(zb, zf, K), k, fine))
    rr = np.stack([gaussian_filter1d(q, 1.2) for q in np.array(rr).T]); S = sample(P, rr, np.repeat(cc[keep][None], K, 0))
    e = np.linspace(0, 1, K); dome = (np.clip(1 - np.abs(2 * e - 1) ** 14, 0, 1) ** .5)[:, None, None]
    def reach(edge, sgn):                                                    # 两侧再往下伸进鞋底里
        t = np.linspace(0, 1, 9)[1:, None, None]; zz = np.clip(edge[:, 2], lp[3][3, 1], lp[3][-4, 1]); side = lp[0][(lp[0][:, 0] - np.interp(lp[0][:, 1], lp[3][:, 1], lp[3][:, 0])) * sgn > 0]; o = np.argsort(side[:, 1]); x = np.interp(zz, side[o, 1], side[o, 0]) - sgn * 2.6 * mm
        goal = np.column_stack([x, np.full(len(x), -5 * mm), edge[:, 2]]); return (edge[None] * (1 - t) + goal[None] * t + np.array([sgn, 0, 0]) * (t * (1 - t)) * 6 * mm).transpose(1, 0, 2)
    sg = np.sign(S[K // 2, 0, 0] - S[K // 2, -1, 0]); S = np.concatenate([reach(S[:, 0], sg)[:, ::-1], S, reach(S[:, -1], -sg)], 1); S = np.stack([gaussian_filter1d(S[..., k], 1.5, axis=1, mode="nearest") for k in range(3)], -1)
    N = grid_normals(S, closed=False); N *= np.sign(N[K // 2, S.shape[1] // 2, 1])
    outer, inner = S + N * thick * dome, S + N * .3 * mm; A = np.concatenate([outer, inner[::-1]]); nn = np.concatenate([N, -N[::-1]])
    v = np.r_[0, np.linalg.norm(np.diff(S[:, S.shape[1] // 2], axis=0), axis=1).cumsum()]; u = np.r_[0, np.linalg.norm(np.diff(S[K // 2], axis=0), axis=1).cumsum()]; uv = np.stack(np.meshgrid(u - u[-1] / 2, np.r_[v, v[::-1]]), -1)
    part(shoe, mat, A, quads(*A.shape[:2], closed=False), nn, uv, flap=strapped(A), rigid=True)
    zf0, zb0 = z_front, z_back
    def covered(x, y, z): s = np.clip(np.abs(x - 6 * mm) / (40 * mm), 0, 1.2); return np.minimum(np.minimum(zf0(s) * mm - 9 * mm - z, z - zb0(s) * mm - 13 * mm), y - 9 * mm)
    meta[shoe] = {"strap": [float(v[-1]), float(u[-1])]}
    return covered, (outer, N, uv[:K])


slide_prof = lambda z: [(-5, 3.5), (-1.5, 5.2), (1.2, 5), (3.2, 2.6), (4, -3), (4, -(h := np.interp(z, [-.06, .1], [27, 20])) * .55), (3.4, -h * .82), (1.6, -h * .96), (-2, -h)]
c, _ = slipper("slide", lambda s: 108 - 15 * s ** 2, lambda s: 55 + 3 * s ** 2, 4.6 * mm, 1.0 * mm, slide_prof, cup(5, -.8), 4.5 * mm, "strap")
fluffy_prof = lambda z: [(-5, 3), (-1, 4.6), (2.2, 4), (4.2, 0), (4.6, -6), (4, -13), (2.4, -16.5), (-2, -17)]
c2, (O, ON, OUV) = slipper("fluffy", lambda s: 111 - 16 * s ** 2, lambda s: 47 + 4 * s ** 2, 5.5 * mm, 1.2 * mm, fluffy_prof, cup(4, -.8), 5 * mm, "plush")
part("fluffy", "fur", O, quads(*O.shape[:2], closed=False), ON, OUV, flap=strapped(O), rigid=True, N=ON)

# ---------------------------------------------------------------- 雪地靴
hides["slide"], hides["fluffy"] = c, c2
for shoe in ("slide", "fluffy"): meta.setdefault(shoe, {})
out = {"shoes": shoes, "meta": meta, "mtp": MTP.round(5).tolist(), "hide": {name: {n: put(np.rint(soft(f(Q[:, 0], Q[:, 1], Q[:, 2])) * 255), "u1") for n, f in hides.items()} for name, Q in (("skin", SKIN), ("hose", HP))}}
open(os.path.join(OUT, "shoes.bin.gz"), "wb").write(gzip.compress(bytes(buf), 9, mtime=0)); json.dump(out, open(os.path.join(OUT, "shoes.json"), "w"))
for n, ps in shoes.items(): print(n, "%d 部件 %d 顶点" % (len(ps), sum(p["phi"][1] for p in ps)))
print("%.2f MB，压缩后 %.2f MB" % (len(buf) / 1e6, os.path.getsize(os.path.join(OUT, "shoes.bin.gz")) / 1e6))

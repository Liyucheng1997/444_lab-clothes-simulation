"""平底鞋：厚底板鞋、德训鞋、帆布鞋、雪地靴、洞洞鞋、凉拖、毛绒拖鞋，以及露跟的帆布半拖、雪地拖 -> web/data/shoes.bin.gz + shoes.json
用法: python scripts/build_shoes.py          （先运行 build_foot.py；只依赖 numpy + scipy）

包脚的鞋由 shoe_form.py 按底样和轮廓线绷出来，拼片线烘成有符号距离贴图；帆布半拖的后帮由 crush.py 解算踩塌；凉拖和毛绒拖鞋是一整块，见 mold.py。鞋和脚共用骨架：
0 脚身，16 鞋头（随跖趾关节弯折），17 拖鞋后半（走路时慢半拍离开脚跟）。
这里只管形状；鞋面的拼片、车线、网布、麂皮、绒毛都在 web/shoes.js 的着色器里按位置画。长度单位米，写死的数以毫米计。
"""
import gzip, json, os
import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator
from scipy.ndimage import gaussian_filter, gaussian_filter1d, map_coordinates
from scipy.spatial import ConvexHull, cKDTree
from leg_shape import OUT, smooth
from crush import crush_cached
from mold import Grid, arc_across, plan_distance, smax, smin
from shoe_form import COL as FC, ROW as FR, Boot, Upper, above, ahead, plan, pline, shape, smooth_curve, ss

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
def make(shoe, mat, U, layers, thick, lining="lining", mule=False, depth=30, full=False, posed=None):
    """外层、里衬、鞋口卷边；layers 烘成贴图。posed：解算后的形状，画线仍按平整的鞋面量，跟着布一起皱"""
    T = U.bake(layers); meta.setdefault(shoe, {})
    if posed is not None:                                                    # 第 7 层：褶子和贴脚处的暗部
        flat__ = U.S; U.S = posed; nn_ = U.normals(); U.S = flat__; d_ = cKDTree(SKIN / M).query(posed)[0]; soft_ = lambda a, k: np.stack([gaussian_filter1d(gaussian_filter1d(a[..., i], k, axis=0, mode="nearest"), k * .6, axis=1, mode="wrap") for i in range(3)], -1)
        dent = ((soft_(posed, 3) - posed) * nn_).sum(-1); shade = (1 - .55 * ss(6, 1, d_)) * (1 - .6 * ss(.05, .7, dent)); shade = 1 - (1 - shade) * ss(50, 34, posed[..., 2])
        rr, qq = np.meshgrid(np.linspace(0, FR - 1, T.shape[0]), np.arange(T.shape[1]) * FC / T.shape[1], indexing="ij"); T[..., 6] = np.rint(map_coordinates(np.concatenate([shade, shade[:, :2]], 1), [rr, qq], order=1) * 127.5)
    meta[shoe]["tex"] = [T.shape[1], T.shape[0], put(T[..., :4], "u1")] + ([put(T[..., 4:], "u1")] if len(layers) > 4 else []); flat_, arc_ = (U.S, U.N), np.concatenate([np.zeros((1, FC)), np.linalg.norm(np.diff(U.S, axis=0), axis=-1).cumsum(0)])
    if posed is not None: U.S = posed; U.N = U.normals()
    S, N = U.S, U.N; st = np.stack(np.meshgrid(np.arange(FC + 1) / FC, np.linspace(0, 1, FR)), -1); uv = np.stack([np.broadcast_to(np.r_[U.arc, U.arc[-1] + 3], (FR, FC + 1)), seam(arc_[..., None])[..., 0]], -1) * M
    f = (lambda Q: np.maximum(strapped(Q * M), ss(36, 10, Q.reshape(-1, 3)[:, 2]))) if mule else (lambda Q: None); A = seam(S); part(shoe, mat, A * M, quads(FR, FC + 1, closed=False), seam(N), uv, flap=f(A), N=seam(N), st=st)
    th = thick * (1 - U.front * .75)[None, :, None]; ro = thick * (1 - ss(U.start - .02, U.start + .004, U.k) * .92)[None, :, None]; te = U.coords()["te"]; a = np.linspace(0, np.pi, 9)[:, None, None]; up = np.array([0, 1, 0.]) * (1 - U.front)[None, :, None] + N[-1:] * U.front[None, :, None] * 0
    tr = thick * (1 - .8 * ss(U.start - .09, U.start - .01, U.k))[None, :, None]; tr = np.where(U.start > 1, th, tr); roll = S[-1] - N[-1] * tr * (.5 - .5 * np.cos(a)) + up * ro * .5 * np.sin(a); k = 0 if full else int(FR * .30); inner = (S - N * th)[k:][::-1]; I = seam(np.concatenate([roll, inner[1:]])); In = seam(np.concatenate([N[-1:] * np.cos(a) + up * np.sin(a) + 1e-6, -N[k:][::-1][1:]])); In /= np.linalg.norm(In, axis=-1, keepdims=True)
    q = np.r_[np.full(9, FR - 1.), np.arange(k, FR)[::-1][1:]] / (FR - 1); st2 = np.stack(np.meshgrid(np.arange(FC + 1) / FC, q), -1); part(shoe, lining, I * M, quads(*I.shape[:2], closed=False), In, np.stack([np.broadcast_to(uv[0, :, 0], I.shape[:2]), np.broadcast_to(np.arange(len(I))[:, None] * .0012, I.shape[:2])], -1), flap=f(I), N=In, st=st2)
    U.S, U.N = flat_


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
SKN = read("nrm").reshape(-1, 3).astype(float); SKN /= np.linalg.norm(SKN, axis=1, keepdims=True); HEELBED = pline((-20, -4.8), (18, -4.8), (46, -1.5))      # 踩塌的后帮垫在脚跟下面，鞋垫让出位置
def chuck(shoe, collar, mule):
    shoes[shoe] = []; L, n, _, mid = PC; U = Upper(L, n, mid, RC, collar, 62, pline((-47, .95), (0, 1.0), (24, 1.06), (42, 1.16), (62, 1.12)), front=15, dome=32, rise=.50, reach=.66, bulge=.8, lean=2.5); w = pline((62, 12), (100, 10), (146, 7)); front = pline((6, 74), (14, 82), (24, 99), (35, 122), (48, 141))
    make(shoe, "canvas", U, [lambda D: D["z"] - 158 - .010 * (D["x"] - 5) ** 2, lambda D: front(D["y"]) - D["z"], lambda D: np.minimum(w(D["z"]) - np.abs(D["rd"]), np.minimum(148 - D["z"], D["z"] - 25)), lambda D: np.minimum(7 - np.abs(D["x"]), -D["z"]), lambda D: D["te"], lambda D: np.minimum(w(D["z"]) + 11 - np.abs(D["rd"]), np.minimum(153 - D["z"], D["z"] - 25))], 1.8, mule=mule, posed=(posed := crush_cached(U.S, L, SKIN / M, SKN, lambda x, z: HEELBED(z), lambda z: np.full(np.shape(z), 14.6)) if mule else None))
    lace_up(shoe, U, zeyes, w, 2.7, eyelet=2.6, tongue=(17, 1.0), mule=mule)
    top = lambda z: np.interp(z, [-.047, .10, .135, .165, .196], [15, 15, 16, 19, 20])
    under_sole(shoe, "foxing", PC, lambda z: [(-2.5, (t := top(z)) - .3), (.2, t), (1.1, t - .9), (1.5, t - 2.4), (1.6, 6), (1.6, -5), (1.6, -12), (1.1, -13.6), (-.2, -14.2), (-3, -14.3)], spring=(6, 1), bed=insole if mule else None, flap=1. if mule else None)
    return posed
insole = lambda xz, k, y: HEELBED(xz[:, 1] / M) * M
kc = pline((-47, 62), (-38, 59), (-18, 50), (8, 48), (32, 63), (50, 85), (62, 98)); chuck("canvas", kc, False); conceal("canvas", kc, 62)
posed = chuck("canvasMule", kc, True); inside = lambda top_, z0, zc=62: (lambda x, y, z: np.where(z / M < zc, np.minimum(top_(z / M) - 10 - y / M, z / M - z0), np.maximum(np.maximum(z / M - zc - 4, top_(zc) - 9 - y / M), np.interp(z / M, [zc, zc + 20], [-6, 8]))) * M)
edge_ = posed[-1][(posed[-1][:, 2] > -5) & (posed[-1][:, 2] < 64)]; kz = np.arange(8, 62, 4.); km = pline(*[(z, gaussian_filter1d([edge_[np.abs(edge_[:, 2] - q) < 5, 1].min() if (np.abs(edge_[:, 2] - q) < 5).any() else 14 for q in kz], 1)[i]) for i, z in enumerate(kz)], (62, 98)); hides["canvasMule"] = inside(km, 14); print("踩塌后的鞋口高度", [int(km(z)) for z in (10, 20, 30, 40, 50, 60)])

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

def ribbon(shoe, mat, path, half, thick, flap=None, sides=18):
    """后跟的提扣：一条扁带子沿侧视图 (z, y) 里的路径弯过去，正中在 x = 0"""
    c = smooth_curve(path, 90); t = np.gradient(c, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True); up = np.column_stack([np.zeros(90), t[:, 0], -t[:, 1]]); p = np.column_stack([np.zeros(90), c[:, 1], c[:, 0]]); a = np.arange(sides) / sides * 2 * np.pi; e = lambda v: np.sign(v) * np.abs(v) ** .45
    ring = np.array([1., 0, 0]) * (e(np.cos(a)) * half)[None, :, None] + up[:, None] * (e(np.sin(a)) * thick)[None, :, None]; ring[[0, -1]] *= .5; P = seam(p[:, None] + ring); s_ = np.r_[0, np.linalg.norm(np.diff(c, axis=0), axis=1).cumsum()]; o = seam(up[:, None] * np.sin(a)[None, :, None] + np.array([1., 0, 0]) * np.cos(a)[None, :, None])
    part(shoe, mat, P * M, quads(*P.shape[:2], closed=False), o, np.stack(np.broadcast_arrays(seam(ring)[..., 0], s_[:, None]), -1) * M, flap=None if flap is None else np.full(P.size // 3, flap)); meta.setdefault(shoe, {})["strap"] = [float(s_[-1] * M), float(half * M)]
heelz = lambda U, y: np.interp(y, U.S[:, 0, 1], U.S[:, 0, 2])              # 后跟正中外表面的 z
ribbon("boot", "tab", [(heelz(U, 88) - .6, 88), (heelz(U, 95) - .9, 95), (heelz(U, 102) - 2.2, 102), (heelz(U, 113) - 8.5, 113), (heelz(U, 126) - 9.5, 126), (heelz(U, 138) - 5.5, 139), (heelz(U, 139) + 2.5, 143.6), (heelz(U, 139) + 6.6, 138), (heelz(U, 139) + 6.4, 126)], 7.5, 1.0)

# —— 雪地拖：松糕底、鞋口一圈翻毛，后跟全露，靠一条松紧带勒住
shoes["bootMule"] = []; kb = pline((-54, 6), (-14, 6), (2, 13), (20, 40), (44, 74), (67, 92)); U = Upper(L, n, mid, [(67, 92), (88, 84), (110, 74), (136, 63), (154, 53)], kb, 67, pline((-54, 1), (10, 1), (40, 1.08), (67, 1.06)), dome=46, rise=.62, reach=.62, bulge=2.2, tight=1.3, front=20)
make("bootMule", "suede", U, [lambda D: 2.0 - (np.abs(D["rd"]) * (1 - (b6 := ss(122, 158, D["z"]))) + np.minimum(np.abs(D["rd"]), np.abs(D["x"] - U.cx(D["z"]))) * b6), lambda D: D["te"]], 4.6, mule=True)
tall = lambda z: np.interp(z, [-.054, .02, .12, .2], [45, 43, 39, 35]); notch6 = lambda u, z: 2.0 * ss(.18, .34, np.abs((u / 10.5) % 1 - .5))
under_sole("bootMule", "wrap", PB, WRAP, spring=(0, 0), flap=1.)
under_sole("bootMule", "eva", PB, lambda z: [(-3, 3), (1.4, 3.4), (2.1, 2), (2.2, -3), (2.6, -16), (3.2, -30), (3.4, -tall(z) + 6), (2.6, -tall(z) + 1), (1.6, -tall(z)), (-3, -tall(z) - .2)], spring=(13, 3), notch=notch6, bed=lambda xz, k, y: cup(4, 1.5)(xz, k, y) - 1.5 * mm, flap=1.); hides["bootMule"] = inside(kb, 14, 66)
def dense(A, k=5): r, q = np.meshgrid(np.linspace(0, A.shape[0] - 1, A.shape[0] * k), np.linspace(0, A.shape[1] - 1, A.shape[1] * k), indexing="ij"); return np.stack([map_coordinates(A[..., i], [r, q], order=1) for i in range(3)], -1).reshape(-1, 3)
c = U.coords(); lift6 = seam(U.S + U.N * 4.5); far6 = dense(np.repeat(seam(c["te"][..., None]), 3, -1))[:, 0]; cuff = dense(lift6); cuff = cuff[(far6 < 25) & (cuff[:, 1] > 15)]                              # 翻毛领：贴着鞋口、宽约三指的一条软垫
rim6 = smooth_curve([(a[0], a[1]) for a in (L - n * 5.)], 1200, closed=True); rim6 = np.column_stack([rim6[:, 0], np.full(1200, 10.5), rim6[:, 1]]); rim6 = rim6[rim6[:, 2] < 34]                                                # 鞋垫后缘露出的一圈羊毛
G_ = Grid((-62, -4, -66), (72, 118, 112), 2.4); q_ = np.stack([G_.x, G_.y, G_.z], -1).reshape(-1, 3); dist6 = lambda A: cKDTree(A).query(q_)[0].reshape(G_.x.shape); foot_ = G_.cloud(SKIN / M, SKN, blur=1.)
F = smax(smin(gaussian_filter(dist6(cuff), .8) - 6.5, gaussian_filter(dist6(rim6), .5) - 4., 5.), -(foot_ - .8), 3.); P, T, N = G_.surface(F); fuzz = np.clip((G_.at(foot_, P) - .6) / 10, .08, 1) * np.where(P[:, 2] < 4, .62 * ss(-.75, -.1, N[:, 1]), .35 + .65 * ss(-.95, -.35, N[:, 1])); a_ = np.abs(N); uvf = np.where((a_[:, 0] > a_[:, 1])[:, None], P[:, [2, 1]], P[:, [0, 2]])
fl6 = np.maximum(strapped(P * M), ss(36, 10, P[:, 2])); part("bootMule", "plush", P * M, T, N, uvf * M, flap=fl6, rigid=True, N=N); part("bootMule", "fur", P * M, T, N, uvf * M, flap=fl6, rigid=True, N=N, st=np.column_stack([fuzz, fuzz * 0]))
def heel_band(shoe, y0, y1, z1, half, thick, rows=11, cols=120):             # 松紧带：在一层层斜截面上取脚跟的凸包，绷直了绕过去
    K = np.concatenate([SKIN, HP]) / M; out = []                             # 穿不穿袜子都绷在外面
    for v in np.linspace(-1, 1, rows):
        mid_ = lambda z: y0 + (y1 - y0) * ss(-44, z1, z) + v * half; q = K[(np.abs(K[:, 1] - mid_(K[:, 2])) < 2.2) & (K[:, 2] < z1 + 24)]; h = q[ConvexHull(q[:, [0, 2]]).vertices][:, [0, 2]]; c0 = np.array([(h[:, 0].min() + h[:, 0].max()) / 2, 0.]); h = np.array([np.interp(np.linspace(0, len(h), 1200), np.arange(len(h) + 1), np.r_[h[:, i], h[0, i]]) for i in (0, 1)]).T
        h = np.stack([gaussian_filter1d(h[:, i], 14, mode="wrap") for i in (0, 1)], 1); h = h[h[:, 1] < z1]; o = np.argsort(np.arctan2(h[:, 0] - c0[0], -(h[:, 1] - z1))); h = h[o]; d = np.r_[0, np.linalg.norm(np.diff(h, axis=0), axis=1).cumsum()]; h = np.stack([np.interp(np.linspace(0, d[-1], cols), d, h[:, i]) for i in (0, 1)], 1); out.append(np.column_stack([h[:, 0], mid_(h[:, 1]), h[:, 1]]))
    S = np.array(out); S = np.stack([gaussian_filter1d(S[..., i], 1.5, axis=0, mode="nearest") for i in range(3)], -1); N = grid_normals(S, closed=False); N *= np.sign((N * (S - [0, 50, 0]) * [1, 0, 1]).sum()); e = (np.clip(1 - np.linspace(-1, 1, rows) ** 8, 0, 1) ** .5)[:, None, None]; A = np.concatenate([S + N * (1.7 + thick * e), (S + N * 1.2)[::-1]]); nn = np.concatenate([N, -N[::-1]])
    s_ = np.r_[0, np.linalg.norm(np.diff(S[rows // 2], axis=0), axis=1).cumsum()]; v_ = np.linspace(-half, half, rows); part(shoe, "band", A * M, quads(*A.shape[:2], closed=False), nn, np.stack(np.meshgrid(s_ - s_[-1] / 2, np.r_[v_, v_[::-1]]), -1) * M, flap=np.zeros(A.size // 3)); meta.setdefault(shoe, {})["strap"] = [float(s_[-1] * M), float(half * M)]
heel_band("bootMule", 57, 45, 36, 11.5, 1.5)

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
holes_ = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "clog_holes.json"))); fit_ = lambda p: np.column_stack([-p[:, 2] * SC + 7, (h_ := (p[:, 1] - np.interp(p[:, 0], [-.05, .05, .15, .25, .35, .45], [-.097, -.110, -.119, -.116, -.103, -.098])) * SC * SH - .6) + at_(lack, np.column_stack([-p[:, 2] * SC + 7, h_, (p[:, 0] + .489) * SC - 56])) * ss(14, 40, h_) * ss(38, 62, (p[:, 0] + .489) * SC - 56), (p[:, 0] + .489) * SC - 56])
hc_, ha_ = np.array([h["center"] for h in holes_]), np.array([h["axis"] for h in holes_]); a0 = fit_(hc_); ax_ = fit_(hc_ + ha_ * .01) - a0; ax_ /= np.linalg.norm(ax_, axis=1, keepdims=True); hj, hw = bones(a0 * M, np.ones(len(a0)))
meta["clog"] = {"holes": [{"p": (a0[i] * M + [0, FL, 0]).round(5).tolist(), "n": ax_[i].round(4).tolist(), "r": round(h["radius"] * SC * M, 5), "t": round(h["thickness"] * SC * M, 5), "w": hw[i].round(4).tolist(), "j": hj[i].tolist()} for i, h in enumerate(holes_) if h["axis"][1] > .5]}                      # 侧面的方形透气孔插不住，只要鞋面上的圆孔
print("洞洞鞋孔位到最近鞋面点的距离 mm：", np.round(cKDTree(Q).query(a0)[0], 1).tolist(), "半径", [round(h["radius"] * SC, 1) for h in holes_])
hides["clog"] = lambda x, y, z: (lambda P: np.minimum(np.minimum(P[:, 1] - at_(room, P) + 15, P[:, 2] - 66), P[:, 1] - 30) * M)(np.column_stack([x, y, z]) / M)      # 贴着鞋面的脚背不画，免得动起来顶穿

# ---------------------------------------------------------------- 拖鞋：整只是一块，见 mold.py
def molded(h, loop, nn, mid, rim, floor_, wall, zf, zb, gap, thick, edge, fillet, bow=7.):
    """rim：鞋垫窝边沿高度；floor_(z)：底面高度；wall：上沿圆角；zf / zb：鞋面前后沿 (离正中的比例, 高度) -> z；gap、thick：鞋面离脚的空隙和厚度"""
    G_ = Grid((loop[:, 0].min() - 17, -36, loop[:, 1].min() - 9), (loop[:, 0].max() + 17, 116, loop[:, 1].max() + 9), h); x, y, z = G_.x, G_.y, G_.z; X2, Z2 = x[:, 0], z[:, 0]; d2 = plan_distance(loop, nn, X2, Z2)
    arch = 5.5 * np.exp(-((Z2 - 28) / 22) ** 2) * ss(4, -28, X2); bed = -.7 + arch; top = bed + (rim - bed) * ss(-17, -4, d2); d3 = np.repeat(d2[:, None], y.shape[1], 1); swell = bow * (1 - ((y + 12) / 22) ** 2).clip(0, 1) * .25
    sole_ = smax(smax(d3 - swell, y - top[:, None], wall), floor_(z) - y, 5.); foot_ = G_.cloud(SKIN / M, SKN, blur=2.2); c = np.interp(z, mid[:, 1], mid[:, 0]); half = np.maximum(np.interp(z, mid[:, 1], [np.ptp(loop[np.abs(loop[:, 1] - t) < 6, 0]) / 2 if (np.abs(loop[:, 1] - t) < 6).any() else 10 for t in mid[:, 1]]), 10)
    rise = np.interp(Z2, zs / M, top_line) + gap - 1; q_ = ((np.abs(x - c + 3) / (half - thick + 1)) ** 2.3 + (np.clip(y, 0, None) / np.maximum(rise[:, None], 8)) ** 2.3) ** (1 / 2.3); vault = (q_ - 1) * np.minimum(half - thick, rise[:, None]) * .8 + 1.5; body = smin(smin(foot_ - gap, vault, 12.), smax(d3 + thick - 1.5, y - 6, 8.), 22.);                     # 鞋面是个宽一点的拱，不死贴脚背
    shell = np.abs(body - thick / 2) - thick / 2; s_ = np.clip(np.abs(x - c) / half, 0, 1.1); cut = np.maximum(z - zf(s_, y), zb(s_, y) - z); band = smax(smax(shell, cut, edge), -8 - y, 3.); band = smax(band, d3 - .8 - .45 * np.clip(y - 3, 0, None), 4.); F = smin(sole_, band, fillet)
    P, T, N = G_.surface(F); return G_, P, T, N, foot_, G_.at(band, P) - G_.at(sole_, P)
def flap_of(P): return 1 - ss(4, 38, P[:, 1])
lap = lambda f, b, up=9: lambda x, y, z: np.minimum(np.minimum(f(np.clip(np.abs(x / M - 7) / 46, 0, 1.1), y / M) - 11 - z / M, z / M - b(np.clip(np.abs(x / M - 7) / 46, 0, 1.1), y / M) - 11), y / M - up) * M

top_line = top / M

# —— 凉拖：厚实的发泡底，窝着脚的边沿，鞋面从鞋底里长出来
PL = plan(pline((-55, -35), (-10, -37), (40, -35), (100, -42), (138, -42.5), (192, -36)), pline((-55, 35), (-10, 38), (40, 44), (88, 54), (128, 58), (192, 50)), -57, 193, 8, toe_r=62, toe_p=2.3, heel_r=40); L, n, _, mid = PL
sf, sb = (lambda s, y: 130 - 19 * s ** 2 + 12 * np.exp(-(y + 2) / 11)), (lambda s, y: 80 - 13 * s ** 2 - 12 * np.exp(-(y + 2) / 12))
shoes["slide"] = []; G_, P, T, N, _, near_ = molded(1.7, L, n, mid, 8., lambda z: -29 + 7 * ss(125, 195, z) ** 1.5 + 3 * ss(-30, -58, z) ** 1.5 + 1.5 * ss(-20, 70, z), 13., sf, sb, 1.4, 8.4, 6.5, 9.)
on = ss(1.5, -3, near_) * ss(3, 9, P[:, 1]); face = ss(-11, -15, plan_distance(L, n, P[:, 0], P[:, 2])) * (N[:, 1] > .3) * ss(12, 9, P[:, 1]) * ss(2, 9, near_); U_ = arc_across(P, 7.); per = np.arctan2(P[:, 0] - 6, P[:, 2] - 68)
part("slide", "slide", P * M, T, N, np.column_stack([U_, P[:, 2]]) * M, flap=flap_of(P), rigid=True, N=N, st=np.column_stack([on, face])); meta["slide"] = {}; hides["slide"] = lap(sf, sb)

# —— 毛绒拖鞋：鞋面和鞋垫、鞋底侧面都包着毛，底下一层薄橡胶
PF = plan(pline((-55, -35), (-10, -37), (40, -35), (100, -42), (138, -42.5), (190, -36)), pline((-55, 35), (-10, 38), (40, 44), (88, 53), (128, 57), (190, 49)), -56, 190, 8, toe_r=60, toe_p=2.3, heel_r=40); L, n, _, mid = PF
ff, fb = (lambda s, y: 128 - 18 * s ** 2 + 5 * np.exp(-(y + 2) / 11)), (lambda s, y: 76 - 13 * s ** 2 - 5 * np.exp(-(y + 2) / 12))
shoes["fluffy"] = []; G_, P, T, N, foot_, near_ = molded(2.5, L, n, mid, 6., lambda z: np.full(np.shape(z), -15.) + 6 * ss(135, 192, z) ** 1.5, 11., ff, fb, 1.2, 9., 8., 8.)
room_ = G_.at(foot_, P); fuzz = np.clip((room_ - .4) / 9, .10, 1) * (1 - .5 * ss(-9, -14, P[:, 1])) * np.where(N[:, 1] < -.6, .15, 1); on = ss(2, -3, near_) * ss(3, 9, P[:, 1]); U_ = arc_across(P, 7.); a_ = np.abs(N); uvf = np.where((on > .5)[:, None], np.column_stack([U_, P[:, 2]]), np.where((a_[:, 1] > .7)[:, None], P[:, [0, 2]], np.column_stack([np.where(a_[:, 0] > a_[:, 2], P[:, 2], P[:, 0]), P[:, 1]])))
under_sole("fluffy", "slide", PF, lambda z: [(-6, -11), (-1.5, -11), (.2, -11.6), (.6, -13), (.6, -17), (.3, -20.5), (-1.2, -22), (-4, -22)], spring=(6, 2), flap=1.)
part("fluffy", "plush", P * M, T, N, uvf * M, flap=flap_of(P), rigid=True, N=N); part("fluffy", "fur", P * M, T, N, uvf * M, flap=flap_of(P), rigid=True, N=N, st=np.column_stack([fuzz, on])); meta["fluffy"] = {}; hides["fluffy"] = lap(ff, fb)

# ---------------------------------------------------------------- 写出
out = {"shoes": shoes, "meta": meta, "mtp": MTP.round(5).tolist(), "hide": {name: {n: put(np.rint(soft(f(Q[:, 0], Q[:, 1], Q[:, 2])) * 255), "u1") for n, f in hides.items()} for name, Q in (("skin", SKIN), ("hose", HP))}}
open(os.path.join(OUT, "shoes.bin.gz"), "wb").write(gzip.compress(bytes(buf), 9, mtime=0)); json.dump(out, open(os.path.join(OUT, "shoes.json"), "w"))
for n, ps in shoes.items(): print(n, "%d 部件 %d 顶点" % (len(ps), sum(p["phi"][1] for p in ps)))
print("%.2f MB，压缩后 %.2f MB" % (len(buf) / 1e6, os.path.getsize(os.path.join(OUT, "shoes.bin.gz")) / 1e6))

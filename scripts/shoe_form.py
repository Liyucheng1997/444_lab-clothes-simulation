"""按做鞋的思路成型：俯视底样 + 侧面轮廓线 -> 从底边往上绷出鞋面。单位毫米，y 从脚底算起，+x 外侧，+z 朝前。
鞋面网格：列 = 沿底样一圈（0 为后跟正中，先走内侧再绕过鞋头回到外侧），行 = 从底边到顶线。
顶线在鞋口处是鞋口线，往前两侧并到鞋面中线上，所以侧面轮廓就是画出来的那条线。"""
import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator
from scipy.ndimage import gaussian_filter1d, map_coordinates
from scipy.spatial import cKDTree

COL, ROW = 176, 64
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, float) - a) / (b - a), 0, 1))


def pline(*pts):                                                             # z -> 值，过点且不过冲
    p = np.array(pts, float); f = PchipInterpolator(p[:, 0], p[:, 1]); return lambda z: f(np.clip(z, p[0, 0], p[-1, 0]))


def smooth_curve(pts, n=400, closed=False):                                  # 过点的光滑曲线，按弧长均匀取样
    p = np.array(pts, float)
    if closed: p = np.vstack([p, p[:1]])
    s = np.r_[0, np.linalg.norm(np.diff(p, axis=0), axis=1).cumsum()]; c = CubicSpline(s, p, axis=0, bc_type="periodic" if closed else "natural")(np.linspace(0, s[-1], n * 4))
    a = np.r_[0, np.linalg.norm(np.diff(c, axis=0), axis=1).cumsum()]; t = np.linspace(0, a[-1], n + closed)[: n]; return np.stack([np.interp(t, a, c[:, k]) for k in range(p.shape[1])], 1)


def plan(med, lat, z0, z1, tip, heel_r=34, toe_r=46, toe_p=2.3, heel_p=2.2):
    """底样：med / lat 是 z -> 内外侧边线，两端按超椭圆收圆，鞋头尖点偏向 tip。返回等弧长的一圈点和外法线"""
    a = (1 - np.cos(np.linspace(0, np.pi, 700))) / 2; z = z0 + (z1 - z0) * a; l, h = med(z), lat(z); c, w = (l + h) / 2, (h - l) / 2
    e = np.clip((z0 + heel_r - z) / heel_r, 0, 1); w = w * (1 - e ** heel_p) ** (1 / heel_p); f = np.clip((z - z1 + toe_r) / toe_r, 0, 1); w = w * (1 - f ** toe_p) ** (1 / toe_p); c = c + (tip - c) * f ** 1.6
    loop = np.vstack([np.column_stack([c - w, z]), np.column_stack([c + w, z])[::-1][1:-1]]); s = np.r_[0, np.linalg.norm(np.diff(np.vstack([loop, loop[:1]]), axis=0), axis=1).cumsum()]
    # 列在左右两半各自等分，鞋头正中正好是第 COL/2 列
    half = s[len(z) - 1]; t = np.r_[np.linspace(0, half, COL // 2 + 1)[:-1], np.linspace(half, s[-1], COL // 2 + 1)[:-1]]
    L = np.stack([np.interp(t, s, np.r_[loop[:, k], loop[0, k]]) for k in range(2)], 1); L = np.stack([gaussian_filter1d(L[:, k], 1.0, mode="wrap") for k in range(2)], 1)
    g = np.roll(L, -1, 0) - np.roll(L, 1, 0); n = np.stack([g[:, 1], -g[:, 0]], 1); n /= np.linalg.norm(n, axis=1, keepdims=True); n *= np.sign((n * (L - L.mean(0))).sum())
    return L, n, s[-1], np.column_stack([np.interp(np.linspace(z0, z1, 90), z, c), np.linspace(z0, z1, 90)])


class Upper:
    def __init__(self, loop, nn, mid, ridge, collar, zc, neck, base=2.0, dome=34, rise=.60, reach=.62, bulge=1.5, lean=.0, front=30, tight=1.0, fan=None, loop_at=None):
        """ridge：中线轮廓点 [(z, y)…]，从鞋口前端到鞋头；collar：z -> 鞋口高度；zc：鞋口前端；neck(z) -> 鞋口处的内收比例；
        dome：鞋头圆顶的长度；rise / reach：侧墙挺立与鞋面平缓的程度"""
        j = np.arange(COL); B = loop; m = (COL - j) % COL; zb = (B[:, 1] + B[m, 1]) / 2; z1 = B[:, 1].max(); cx = np.interp(B[:, 1], mid[:, 1], mid[:, 0]); self.cx = lambda z: np.interp(z, mid[:, 1], mid[:, 0])
        R = smooth_curve(ridge, 300); k = np.minimum(j, m) / (COL / 2); start = np.interp(zc, zb[: COL // 2], k[: COL // 2]); front_ = ss(start - .02, start + .05, k)
        # 每一列对应中线上的哪一点：侧面同 z，靠近鞋头时逐渐退到圆顶后面
        zr = np.clip(zb - dome * ss(z1 - dome * 2.1, z1, zb), zc, None); mono = np.maximum.accumulate(R[:, 0]); par = np.interp(zr, mono + np.arange(300) * 1e-6, np.arange(300)); rz, ry = np.interp(par, np.arange(300), R[:, 0]), np.interp(par, np.arange(300), R[:, 1])
        if fan:                                                              # 靴子：一段侧墙的列散开绷到竖直的靴筒前面
            lim = np.interp(fan, zb[: COL // 2], np.arange(COL // 2)); at = np.interp(fan, mono + np.arange(300) * 1e-6, np.arange(300)); idx = np.minimum(j, m); par = np.where(zb < fan, np.clip((idx - start * COL / 2) / (lim - start * COL / 2), 0, 1) ** 1.15 * at, par); rz, ry = np.interp(par, np.arange(300), R[:, 0]), np.interp(par, np.arange(300), R[:, 1])
        z = B[:, 1]; kx = neck(z) * np.sqrt(np.clip(1 - np.clip((z - zc + front) / front, 0, 1) ** 2.1, 0, 1)); C = np.column_stack([cx + (B[:, 0] - cx) * kx, collar(z), z + lean * ss(0, -40, z)])
        if loop_at: C = loop_at(np.clip(k / start, 0, 1), np.where(j < COL / 2, -1., 1.))
        w = (k > start) if fan else (zb >= zc) | (k > start + .03); top = np.where(w[:, None], np.column_stack([self.cx(rz), ry, rz]), C); blend = (ss(start - .02, start, k) if fan else ss(zc - 5, zc + 3, zb))[:, None]; top = C * (1 - blend) + np.column_stack([self.cx(rz), ry, rz]) * blend
        on = np.interp(par, np.arange(300), np.gradient(R[:, 1]) / np.maximum(np.gradient(R[:, 0]), .25)); slope = np.clip(gaussian_filter1d(on, 3, mode="wrap"), -1.1, 0)                # 中线的坡度：两侧收到中线时要顺着它，鞋头才不起凹
        self.front = blend[:, 0] * (ss(0, .85 * at, par) if fan else 1); P0 = np.column_stack([B[:, 0], np.full(COL, base), B[:, 1]]); inward = top - P0; inward[:, 1] = 0; d = np.linalg.norm(inward, axis=1, keepdims=True); iu = inward / np.maximum(d, 1e-6); H = top[:, 1] - base
        out = np.column_stack([nn[:, 0], np.zeros(COL), nn[:, 1]]); bl = np.broadcast_to(bulge(z) if callable(bulge) else bulge, COL)[:, None]
        P1 = P0 + out * bl * 1.4 + np.array([0, 1, 0]) * (H * (rise * self.front + .40 * (1 - self.front)))[:, None]
        e = (iu + np.array([0, 1, 0]) * (slope * iu[:, 2])[:, None]) * self.front[:, None] + (np.array([0, 1, 0]) + iu * .25) * (1 - self.front)[:, None]; e /= np.linalg.norm(e, axis=1, keepdims=True); P2 = top - e * (d[:, 0] * reach * self.front + H * .38 * (1 - self.front))[:, None]
        t = np.linspace(0, 1, 200)[:, None, None]; S = (1 - t) ** 3 * P0 + 3 * t * (1 - t) ** 2 * P1 + 3 * t * t * (1 - t) * P2 + t ** 3 * top
        a = np.concatenate([np.zeros((1, COL)), np.linalg.norm(np.diff(S, axis=0), axis=-1).cumsum(0)]); q = np.linspace(0, 1, ROW); S = np.stack([np.stack([np.interp(q * a[-1, c], a[:, c], S[:, c, x]) for x in range(3)], 1) for c in range(COL)], 1)
        for x in range(3): S[1:, :, x] = gaussian_filter1d(S[:, :, x], 1.1 * tight, axis=1, mode="wrap")[1:]
        ridge_cols = k > start + .015; avg = (S[-1] + S[-1][m]) / 2; S[-1] = np.where(ridge_cols[:, None], avg, S[-1]); self.S = S; self.m, self.zc, self.B, self.k, self.start = m, zc, B, k, start; self.arc = np.linalg.norm(np.diff(B, axis=0, prepend=B[:1]), axis=1).cumsum()
        self.length = np.linalg.norm(np.diff(S, axis=0), axis=-1).sum(0); self.N = self.normals()

    def normals(self):
        S = self.S; du = np.roll(S, -1, 1) - np.roll(S, 1, 1); dv = np.gradient(S, axis=0); N = np.cross(dv, du); N /= np.linalg.norm(N, axis=-1, keepdims=True) + 1e-9
        N *= np.sign((N[:20] * (S - [0, 30, 60])[:20] * [1, 0, 1]).sum()); f = self.front[:, None]; c = N[-3] + N[-3][self.m]; c /= np.linalg.norm(c, axis=-1, keepdims=True) + 1e-9; N[-1] = c * f + N[-2] * (1 - f); N[-2] = N[-2] * (1 - f * .5) + N[-1] * f * .5
        return N / (np.linalg.norm(N, axis=-1, keepdims=True) + 1e-9)

    def fit(self, away, gap, hug=0., near=None):
        """合脚：鞋面离脚不到 gap 的地方撑出去；hug > 0 时鞋口附近松的地方往里收；near(P) 限定只动哪里。away(P) 返回离脚的距离和朝外的方向"""
        up = ss(2, 9, np.arange(ROW))[:, None]; even = lambda A: gaussian_filter1d(gaussian_filter1d(A, 1.6, axis=1, mode="wrap"), 1.4, axis=0, mode="nearest")
        for i in range(7):
            if i == 3:                                                       # 中途抹平一次，之后再把压回去的补出来
                for k in range(3): self.S[1:, :, k] = (self.S[1:, :, k] + gaussian_filter1d(gaussian_filter1d(self.S[..., k], 1., axis=1, mode="wrap"), .8, axis=0, mode="nearest")[1:]) / 2
            d, v = away(self.S); m = np.maximum(even(np.clip(gap - d, 0, 6)), np.clip(gap - d, 0, 6) * .6)
            if hug and i < 4: m = m - even(np.clip(d - gap, 0, 6) * np.exp(-(self.coords()["te"] / 11) ** 2) * (1 - self.front)) * hug
            self.S = self.S + v * [1, .5, 1] * (m * up * (1 if near is None else near(self.S)))[..., None]
        f = self.front[:, None] * (self.start < 1); self.S[-1] = self.S[-1] * (1 - f) + (self.S[-1] + self.S[-1][self.m]) / 2 * f; self.N = self.normals()

    def cut(self, f):
        """沿鞋口线裁开：f(P) > 0 的地方是口子。每一列从底边量到口子边，重新均匀取样；口子以前的列照旧并到鞋面中线"""
        t = np.linspace(0, ROW - 1, 1200); D = np.stack([map_coordinates(self.S[..., k], np.meshgrid(t, np.arange(COL), indexing="ij"), order=1) for k in range(3)], -1); v = f(D); v[t < 6] = -9; hit = (v > 0).any(0); r = np.where(hit, t[np.argmax(v > 0, 0)], ROW - 1.)
        half = np.minimum(np.arange(COL), self.m); first = half[~hit].min(); hit = half < first; r = np.where(hit, r, ROW - 1.); q = np.r_[r, r, r]; r = np.where(hit, gaussian_filter1d(q, .6)[COL: 2 * COL], r)
        a = np.concatenate([np.zeros((1, COL)), np.linalg.norm(np.diff(D, axis=0), axis=-1).cumsum(0)]); u = np.linspace(0, 1, ROW); S = np.zeros_like(self.S)
        for c in range(COL): e = np.interp(r[c], t, a[:, c]); S[:, c] = np.stack([np.interp(u * e, a[:, c], D[:, c, k]) for k in range(3)], 1)
        self.S = S; self.start = (first - .5) / (COL / 2); self.front = np.where(hit, 0., 1.); self.N = self.normals()

    def displace(self, h):                                                   # 真正的厚度（毫米），小细节交给法线
        self.S = self.S + self.N * h[..., None]; self.N = self.normals()

    def coords(self):
        """每个点的画线坐标：rd 离中线的弧长（带左右号），te 离鞋口边的弧长，z、y、x"""
        S = self.S; a = np.linalg.norm(np.diff(S, axis=0), axis=-1); top = np.concatenate([a[::-1].cumsum(0)[::-1], np.zeros((1, COL))]); side = np.where(np.arange(COL) < COL / 2, -1., 1.); f = self.front
        rd = top + np.abs(S[-1, :, 0] - self.cx(S[-1, :, 2])) * (self.k < self.start + .03); e = np.nonzero(self.k <= self.start + .004)[0]; e = np.r_[e[e >= COL / 2], e[e < COL / 2]]; e = S[-1][np.r_[e, e[:1]]] if len(e) == COL else S[-1][e]; t = np.arange(len(e)); e = np.stack([np.interp(np.linspace(0, len(e) - 1, len(e) * 12), t, e[:, i]) for i in range(3)], 1); te = cKDTree(e).query(S.reshape(-1, 3))[0].reshape(rd.shape); return dict(u=np.broadcast_to(self.arc, rd.shape), x=S[..., 0], y=S[..., 1], z=S[..., 2], rd=rd, te=te, side=np.broadcast_to(side, rd.shape), S=S)

    def bake(self, layers, w=576, h=176, reach=12.):
        """把画线函数烘成有符号距离贴图（毫米，内正外负，±reach）。layers：函数列表，最多 8 个"""
        c = self.coords(); r, q = np.meshgrid(np.linspace(0, ROW - 1, h), np.arange(w) * COL / w, indexing="ij"); up = lambda A: map_coordinates(np.concatenate([A, A[:, :2]], 1), [r, q], order=1)
        D = {k: up(v) for k, v in c.items() if k not in ("S", "side", "u")}; D["u"] = np.interp(q, np.arange(COL + 1), np.r_[self.arc, self.arc[-1] + 3]); D["side"] = np.where(q < COL / 2, -1., 1.); D["P"] = np.stack([up(c["S"][..., k]) for k in range(3)], -1); P = np.stack([up(c["S"][..., k]) for k in range(3)], -1); pu = np.roll(P, -1, 1) - np.roll(P, 1, 1); pv = np.gradient(P, axis=0) * 2
        E, F, Gm = (pu * pu).sum(-1), (pu * pv).sum(-1), (pv * pv).sum(-1); det = np.maximum(E * Gm - F * F, 1e-4); out = np.zeros((h, w, 8))
        for i, fn in enumerate(layers):
            if getattr(fn, "raw", False): out[..., i] = np.broadcast_to(fn(D), E.shape) * reach; continue          # 不是距离，原样存 -1..1
            f = np.broadcast_to(fn(D), E.shape); f = gaussian_filter1d(gaussian_filter1d(f, .8, axis=1, mode="wrap"), .8, axis=0, mode="nearest"); fu = np.roll(f, -1, 1) - np.roll(f, 1, 1); fv = np.gradient(f, axis=0) * 2
            g = np.sqrt(np.clip((Gm * fu * fu - 2 * F * fu * fv + E * fv * fv) / det, .04, 9)); out[..., i] = f / g      # 除以曲面上的梯度，得到真实距离
        return np.rint(np.clip(out / reach * .5 + .5, 0, 1) * 255).astype(np.uint8)

    def find(self, z, d):
        """中线上 z 处、往侧面走 d 毫米（负为内侧）的曲面点和法线"""
        c = self.coords(); a = np.stack([c["z"].ravel(), (c["rd"] * c["side"]).ravel()], 1); ok = np.abs(a[:, 1]) < 95; T = cKDTree(a[ok]); z, d = np.broadcast_arrays(np.asarray(z, float), np.asarray(d, float)); q = np.stack([z.ravel(), d.ravel()], 1); dist, i = T.query(q, k=8); w = 1 / (dist ** 2 + .05); w /= w.sum(1, keepdims=True)
        P = (self.S.reshape(-1, 3)[ok][i] * w[..., None]).sum(1); N = (self.N.reshape(-1, 3)[ok][i] * w[..., None]).sum(1); return P, N / np.linalg.norm(N, axis=1, keepdims=True)


class Boot(Upper):
    """直筒靴：一层层水平截面往上叠。front / back：正中前后轮廓 (z, y)，自下而上；tube：靴筒的 (半宽, 前, 后)"""
    def __init__(self, loop, mid, front, back, tube, taper=.24):
        j = np.arange(COL); m = (COL - j) % COL; k = np.minimum(j, m) / (COL / 2); side = np.where(j < COL / 2, -1., 1.); F = smooth_curve(front, 600); y = np.interp(np.linspace(0, 1, ROW), np.linspace(0, 1, 600), np.maximum.accumulate(F[:, 1])); zf = np.interp(y, np.maximum.accumulate(F[:, 1]) + np.arange(600) * 1e-7, F[:, 0]); zb = pline(*[(b, a) for a, b in back])(y)
        B = loop; b0, b1 = B[:, 1].min(), B[:, 1].max(); q = (B[:, 1] - b0) / (b1 - b0); cx = lambda z: np.interp(z, mid[:, 1], mid[:, 0]); self.cx = cx; S = np.zeros((ROW, COL, 3)); w, zt, zk = tube; phi = np.pi * k
        for i in range(ROW):
            z = zb[i] + q * (zf[i] - zb[i]); x = B[:, 0] * (1 - taper * ss(18, 78, y[i]) * ss(.25, .95, q)); g = ss(62, 122, y[i]); X = 2 + side * w * np.sin(phi) ** .9; Z = (zt + zk) / 2 - (zt - zk) / 2 * np.cos(phi); S[i] = np.column_stack([x * (1 - g) + X * g, np.full(COL, y[i]), z * (1 - g) + Z * g])
        for a in (0, 2): S[1:, :, a] = gaussian_filter1d(gaussian_filter1d(S[..., a], 1.6, axis=1, mode="wrap"), 1.0, axis=0, mode="nearest")[1:]
        self.S, self.m, self.zc, self.B, self.k, self.start, self.front = S, m, 60, B, k, 2., np.zeros(COL); self.arc = np.linalg.norm(np.diff(B, axis=0, prepend=B[:1]), axis=1).cumsum(); self.N = self.normals()



class LaceBoot(Boot):
    """正面开口的靴子：q 是沿正面中线从靴口往下量的长度，fd 是离正面中线的弧长"""
    def coords(self):
        c = super().coords(); S = self.S; h = COL // 2; s = np.r_[0, np.linalg.norm(np.diff(S[:, h], axis=0), axis=1).cumsum()]; e = np.linalg.norm(np.diff(S, axis=1), axis=-1); fd = np.zeros(S.shape[:2]); fd[:, h + 1:] = e[:, h:].cumsum(1); fd[:, :h] = e[:, :h][:, ::-1].cumsum(1)[:, ::-1]
        c["q"] = np.broadcast_to((s[-1] - s)[:, None], fd.shape); c["fd"] = fd; return c

    def find(self, q, d):
        c = self.coords(); a = np.stack([c["q"].ravel(), (c["fd"] * c["side"]).ravel()], 1); ok = np.abs(a[:, 1]) < 70; q, d = np.broadcast_arrays(np.asarray(q, float), np.asarray(d, float)); dist, i = cKDTree(a[ok]).query(np.stack([q.ravel(), d.ravel()], 1), k=8); w = 1 / (dist ** 2 + .05); w /= w.sum(1, keepdims=True)
        P = (self.S.reshape(-1, 3)[ok][i] * w[..., None]).sum(1); N = (self.N.reshape(-1, 3)[ok][i] * w[..., None]).sum(1); return P, N / np.linalg.norm(N, axis=1, keepdims=True)


def shape(*pts, n=240):
    """侧视图 (z, y) 里的一片：返回画线函数，内部为正"""
    c = smooth_curve(pts, n, closed=True); T = cKDTree(c)
    def f(D):
        q = np.stack([D["z"], D["y"]], -1).reshape(-1, 2); d = T.query(q)[0]; a, b = c, np.roll(c, -1, 0); inside = np.zeros(len(q), bool)
        for (x0, y0), (x1, y1) in zip(a, b):
            hit = (y0 > q[:, 1]) != (y1 > q[:, 1])
            if hit.any(): inside[hit] ^= q[hit, 0] < (x1 - x0) * (q[hit, 1] - y0) / (y1 - y0) + x0
        return np.where(inside, d, -d).reshape(D["z"].shape)
    return f
def above(*pts):                                                             # 侧视图里一条线以上为正；pts 按 z 递增
    g = pline(*pts); return lambda D: D["y"] - g(D["z"])
def ahead(*pts):                                                             # 一条线以前为正；pts 是 (y, z)，按 y 递增
    g = pline(*pts); return lambda D: D["z"] - g(D["y"])

"""把帆布鞋的后帮踩塌：后帮当成一块布，脚跟从后上方踩进去，把它往前、往下压在脚底下，褶子是解算出来的。单位毫米。
输入完整鞋面的网格 S（行 = 从底边到鞋口，列 = 绕底样一圈），返回踩塌后的网格；鞋面前半不动。"""
import hashlib, os, tempfile
import numpy as np
from scipy.interpolate import CubicSpline
from scipy.ndimage import gaussian_filter1d
from scipy.spatial import cKDTree

ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, float) - a) / (b - a), 0, 1))


def crush(S, loop, foot, foot_n, bed, rim, rows=30, z_free=(34, 50), thick=2.0, steps=520, iters=14, seed=3, bend=(.5, 2.6), full=.08, bump=12.):
    """foot / foot_n：脚的点云和法线；bed(x, z)：鞋垫高度；rim(z)：围条上沿高度"""
    R, C = S.shape[:2]; t = np.linspace(0, 1, rows); src = np.linspace(0, 1, R); X = CubicSpline(src, S, axis=0)(t); rest = X.copy(); n = rows * C; idx = np.arange(n).reshape(rows, C)
    w = 1 - ss(*z_free, X[..., 2]); w[X[..., 1] < rim(X[..., 2]) - 3] = 0; w[0] = 0; w = np.where(w < .02, 0, w); W = w.ravel(); rng = np.random.default_rng(seed); X = X.reshape(-1, 3); V = np.zeros_like(X)
    puff = ss(26, 6, rest[..., 2]) * ss(rim(0.) - 2, rim(0.) + 4, rest[..., 1]) * ss(40, 28, rest[..., 1])                                       # 后跟衬垫有厚度，折起来会鼓
    sets = []                                                               # 距离约束，按不共点分组
    def add(a, b, comp):
        a, b = a.ravel(), b.ravel(); k = (W[a] + W[b]) > 0; a, b = a[k], b[k]
        if len(a): sets.append((a, b, np.linalg.norm(rest.reshape(-1, 3)[a] - rest.reshape(-1, 3)[b], axis=1) * (1 + full * puff.ravel()[a]), comp))
    for k, comp in ((1, 0.), (2, bend[0]), (4, bend[1])):                            # 隔一个、隔四个点的约束充当抗弯
        for o in range(2 * k):
            r = np.arange(rows - k); r = r[(r // k) % 2 == (o >= k)]; r = r[r % k == o % k]; add(idx[r], idx[r + k], comp)
            c = np.arange(C); c = c[(c // k) % 2 == (o >= k)]; c = c[c % k == o % k]; add(idx[:, c], idx[:, (c + k) % C], comp)
    for o in range(2):
        r = np.arange(o, rows - 1, 2)
        for q in range(2): c = np.arange(q, C, 2); add(idx[r][:, c], idx[r + 1][:, (c + 1) % C], .06); add(idx[r + 1][:, c], idx[r][:, (c + 1) % C], .06)
    near = foot[:, 2] < 70; F = foot[near]; FN = foot_n[near]; tree = cKDTree(F); lt = cKDTree(loop); ln = np.roll(loop, -1, 0) - np.roll(loop, 1, 0); ln = np.stack([ln[:, 1], -ln[:, 0]], 1); ln /= np.linalg.norm(ln, axis=1, keepdims=True); ln *= np.sign((ln * (loop - loop.mean(0))).sum())
    # 旧布本来就不平：先给一点起伏，褶子从这些地方起
    act = np.nonzero(W > 0)[0]; wa = W[act]; X[act] += (np.stack([gaussian_filter1d(gaussian_filter1d(rng.normal(0, 1, (rows, C)), 1.6, axis=0), 2.0, axis=1, mode="wrap") for _ in range(3)], -1).reshape(-1, 3) * bump)[act] * wa[:, None]; r3 = rest.reshape(-1, 3); inv = np.full(n, -1); inv[act] = np.arange(len(act))
    for s in range(steps):
        u = min(1., s / (steps * .72)); off = np.array([0, 74 * (1 - u) ** 1.25, -40 * (1 - u) ** 1.1 * (u < 1)])                            # 脚跟的路径：从后上方斜着踩下来
        V *= .90; V[:, 1] -= .055; old = X.copy(); X = X + V * (W > 0)[:, None]; P = X[act]
        d, i = tree.query(P - off, k=4); near_ = d[:, 0] < 16; q = F[i]; nn = FN[i]; sd = ((P[:, None] - off - q) * nn).sum(-1); wt = 1 / (d + .3) ** 2; wt /= wt.sum(1, keepdims=True); base_n = (nn * wt[..., None]).sum(1); base_n /= np.linalg.norm(base_n, axis=1, keepdims=True) + 1e-9; plane = ((q + off) * wt[..., None]).sum(1)
        if s % 3 == 0:                                                       # 布和布之间隔开一个厚度
            pr = cKDTree(X[act]).query_pairs(thick * 1.35, output_type="ndarray"); pa, pb = act[pr[:, 0]], act[pr[:, 1]]; far = np.linalg.norm(r3[pa] - r3[pb], axis=1) > thick * 3.2; pa, pb = pa[far], pb[far]
        for it in range(iters):
            for a, b, L, comp in sets:
                D = X[b] - X[a]; l = np.linalg.norm(D, axis=1); wab = W[a] + W[b]; f = ((l - L) / (l * (wab + comp) + 1e-9))[:, None] * D; X[a] += f * W[a][:, None]; X[b] -= f * W[b][:, None]
            if len(pa):
                D = X[pb] - X[pa]; l = np.linalg.norm(D, axis=1) + 1e-6; g = (np.minimum(l - thick * 1.35, 0) / l * .35)[:, None] * D; np.add.at(X, pa, g * W[pa][:, None]); np.add.at(X, pb, -g * W[pb][:, None])
            P = X[act]; h = ((P - plane) * base_n).sum(1) - thick * .5; hit = near_ & (h < 0) & (h > -14); P[hit] -= base_n[hit] * h[hit, None]
            y0 = bed(P[:, 0], P[:, 2]) + thick * .5; dl, il = lt.query(P[:, [0, 2]]); out = ((P[:, [0, 2]] - loop[il]) * ln[il]).sum(1); low = P[:, 1] < rim(P[:, 2]) + .4; k = low & (out > -.6); P[k, 0] -= ln[il[k], 0] * (out[k] + .6); P[k, 2] -= ln[il[k], 1] * (out[k] + .6)
            P[:, 1] = np.maximum(P[:, 1], np.where(out < 0, y0, rim(P[:, 2]) + .4)); X[act] = P
        V = np.clip(X - old, -2.2, 2.2)
        if len(act):                                                         # 摩擦：贴着脚和鞋垫的地方带着走、不乱滑
            P = X[act]; con = near_ & (((P - plane) * base_n).sum(1) < thick * .5 + .4); V[act[con]] *= .35; V[act[P[:, 1] < y0 + .3]] *= .25
    X = X.reshape(rows, C, 3)
    for k in range(3): X[1:, :, k] = np.where(w[1:] > 0, gaussian_filter1d(gaussian_filter1d(X[..., k], .55, axis=1, mode="wrap"), .5, axis=0, mode="nearest")[1:], X[1:, :, k])
    Y = CubicSpline(t, X, axis=0)(src); m = CubicSpline(t, w, axis=0)(src)[..., None]; m = np.clip(m * 6, 0, 1); return S * (1 - m) + Y * m


def crush_cached(S, loop, foot, foot_n, bed, rim, **kw):
    """解算要二十来秒，输入和本文件都没变就用上次的结果"""
    z = np.arange(-50, 60.); h = hashlib.sha1(b"".join([np.round(a, 4).tobytes() for a in (S, loop, foot, foot_n, bed(z, z), rim(z))] + [open(__file__, "rb").read(), repr(kw).encode()])).hexdigest()[:16]
    p = os.path.join(tempfile.gettempdir(), "crush_%s.npy" % h)
    if os.path.exists(p): return np.load(p)
    Y = crush(S, loop, foot, foot_n, bed, rim, **kw); np.save(p, Y); return Y

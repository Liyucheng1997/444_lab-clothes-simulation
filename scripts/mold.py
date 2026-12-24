"""一体成型的拖鞋：鞋底、鞋垫窝、鞋面都写成到表面的距离，平滑地融在一起，再取等值面——像发泡模具一样没有拼缝。单位毫米。"""
import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates, zoom
from scipy.spatial import cKDTree

ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, float) - a) / (b - a), 0, 1))


def smin(a, b, k):
    h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)
def smax(a, b, k): return -smin(-a, -b, k)


def plan_distance(loop, nn, x, z):                                           # 到底样边线的距离，里面为负
    i = np.arange(len(loop)); f = np.linspace(0, len(loop), len(loop) * 8, endpoint=False); c = lambda A: np.stack([np.interp(f, np.r_[i, len(loop)], np.r_[A[:, k], A[0, k]]) for k in range(2)], 1); L, N = c(loop), c(nn)
    q = np.stack([x.ravel(), z.ravel()], 1); d, k = cKDTree(L).query(q); s = np.sign(((q - L[k]) * N[k]).sum(1)); return (d * s).reshape(x.shape)


class Grid:
    def __init__(self, lo, hi, h):
        self.lo, self.h = np.array(lo, float), h; self.n = [int(np.ceil((b - a) / h)) + 1 for a, b in zip(lo, hi)]; self.ax = [a + h * np.arange(k) for a, k in zip(lo, self.n)]; self.x, self.y, self.z = np.meshgrid(*self.ax, indexing="ij")

    def cloud(self, P, N, coarse=3, blur=1.6, reach=60):
        """点云到格点的有符号距离：粗网格上算，抹平脚趾缝，再插值回来"""
        idx = [np.linspace(0, k - 1, (k - 1) // coarse + 2) for k in self.n]; g = np.stack(np.meshgrid(*[a[0] + i * self.h for a, i in zip(self.ax, idx)], indexing="ij"), -1); d, i = cKDTree(P).query(g.reshape(-1, 3), k=6); v = g.reshape(-1, 3)[:, None] - P[i]; s = np.sign((v * N[i]).sum(-1).mean(1)); D = gaussian_filter((np.minimum(d[:, 0], reach) * s).reshape(g.shape[:3]), blur, mode="nearest")
        t = np.meshgrid(*[np.interp(np.arange(k), a, np.arange(len(a))) for k, a in zip(self.n, idx)], indexing="ij"); return map_coordinates(D, t, order=1, mode="nearest")

    def at(self, F, P, order=1): return map_coordinates(F, ((P - self.lo) / self.h).T, order=order, mode="nearest")

    def surface(self, F):
        """表面网：每个跨面的格子放一个点，再沿梯度贴到零面上。返回 点、三角形、法线"""
        s = F < 0; c = s[:-1, :-1, :-1].astype(np.int8); k = 0
        for a in (0, 1):
            for b in (0, 1):
                for d in (0, 1): k = k + s[a:s.shape[0] - 1 + a, b:s.shape[1] - 1 + b, d:s.shape[2] - 1 + d]
        cell = (k > 0) & (k < 8); ids = np.full(cell.shape, -1); ids[cell] = np.arange(cell.sum()); acc = np.zeros((cell.sum(), 3)); cnt = np.zeros(cell.sum()); Q = []
        for ax in range(3):
            A = np.moveaxis(F, ax, 0); S = np.moveaxis(s, ax, 0); I = np.moveaxis(ids, ax, 0); e = np.argwhere(S[:-1] != S[1:]); e = e[(e[:, 1] > 0) & (e[:, 2] > 0) & (e[:, 1] < A.shape[1] - 1) & (e[:, 2] < A.shape[2] - 1)]; i, j, m = e.T; f0, f1 = A[i, j, m], A[i + 1, j, m]; t = f0 / (f0 - f1); p = np.zeros((len(e), 3)); o = [q for q in range(3) if q != ax]; p[:, ax] = i + t; p[:, o[0]] = j; p[:, o[1]] = m
            q = np.stack([I[i, j - 1, m - 1], I[i, j, m - 1], I[i, j, m], I[i, j - 1, m]], 1)
            for r in range(4): np.add.at(acc, q[:, r], p); np.add.at(cnt, q[:, r], 1)
            flip = S[i, j, m] ^ (ax == 1); q[flip] = q[flip][:, ::-1]; Q.append(q)
        P = self.lo + self.h * acc / np.maximum(cnt, 1)[:, None]; Q = np.concatenate(Q); G = np.gradient(F, self.h)
        for _ in range(3): n = np.stack([self.at(g, P) for g in G], 1); P = P - n * (self.at(F, P) / np.maximum((n * n).sum(1), .2))[:, None] * .8
        n = np.stack([self.at(gaussian_filter(g, .6), P) for g in G], 1); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9
        T = np.concatenate([Q[:, [0, 1, 2]], Q[:, [0, 2, 3]]]); f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); bad = (f * n[T].mean(1)).sum(1) < 0; T[bad] = T[bad][:, ::-1]; return P, T, n


def arc_across(P, cx, y0=6., ref=(84, 108)):
    """鞋面横跨脚背方向的弧长坐标，0 在正中"""
    a = np.arctan2(P[:, 0] - cx, np.maximum(P[:, 1] - y0, -30)); m = (P[:, 2] > ref[0]) & (P[:, 2] < ref[1]) & (P[:, 1] > y0 - 4); r = np.hypot(P[:, 0] - cx, P[:, 1] - y0); b = np.linspace(-2, 2, 60); R = np.array([np.percentile(r[m & (np.abs(a - t) < .08)], 90) if (m & (np.abs(a - t) < .08)).any() else 45 for t in b]); from scipy.ndimage import gaussian_filter1d; R = gaussian_filter1d(R, 2)
    s = np.r_[0, np.hypot(np.diff(b) * (R[1:] + R[:-1]) / 2, np.diff(R)).cumsum()]; s -= np.interp(0, b, s); return np.interp(a, b, s)

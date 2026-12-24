"""把 head_src.npz 的头接到人体的脖子上。build_body.py 调用；结果另存 body_merged.npz，供 build_hair.py 使用。"""
import os
import numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.spatial import cKDTree
from body_lib import HERE, smooth

CUT, BLEND = 1.434, 1.482                                                            # 接口高度；往上到 BLEND 逐渐变回原来的脖子
SKULL = np.array([0, 1.612, .016])


def vnormals(X, T):
    n = np.zeros_like(X); c = np.cross(X[T[:, 1]] - X[T[:, 0]], X[T[:, 2]] - X[T[:, 0]])
    for i in range(3): np.add.at(n, T[:, i], c)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


class Tess:
    """Phong 细分：每条边切 k 段，顶点仍在原处，轮廓按法线鼓成圆弧"""
    def __init__(s, T, U, k):
        g = [(i, j) for i in range(k + 1) for j in range(k + 1 - i)]; idx = {q: n for n, q in enumerate(g)}; m = len(g); s.T, s.B = T, np.array([[1 - (i + j) / k, i / k, j / k] for i, j in g])
        tri = [t for i, j in g for t in ([(idx[i, j], idx[i + 1, j], idx[i, j + 1])] if i + j < k else []) + ([(idx[i + 1, j], idx[i + 1, j + 1], idx[i, j + 1])] if i + j < k - 1 else [])]
        F = (np.arange(len(T))[:, None, None] * m + np.array(tri)[None]).reshape(-1, 3); uv = np.einsum("pc,tcd->tpd", s.B, U).reshape(-1, 2); w = np.einsum("pc,tc->tp", s.B, np.zeros(T.shape)).ravel()
        # 焊接：同一条边上的点由两端顶点号和比例唯一确定
        key = np.sort((np.repeat(T, m, 0) + 1) * 1000003.0 * (np.tile(s.B, (len(T), 1)) > 1e-9) + np.round(np.tile(s.B, (len(T), 1)) * 720), 1); _, s.first, inv = np.unique(np.c_[key, np.round(uv * 8192)], axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); s.F, s.uv = inv[F], uv[s.first]
        _, s.geo = np.unique(key[s.first], axis=0, return_inverse=True); s.geo = s.geo.ravel(); s.src = np.repeat(T, m, 0)[s.first]; s.w = np.tile(s.B, (len(T), 1))[s.first]

    def __call__(s, X, a=.62, nor=None):
        n = vnormals(X, s.T) if nor is None else nor; x, nn = X[s.src], n[s.src]; p = (x * s.w[..., None]).sum(1); proj = p[:, None] - ((p[:, None] - x) * nn).sum(-1, keepdims=True) * nn; q = p * (1 - a) + a * (proj * s.w[..., None]).sum(1); N = (nn * s.w[..., None]).sum(1); return q, N / np.linalg.norm(N, axis=1, keepdims=True)


def sweeten(X):
    """把五官收得柔和一些：下颌线、嘴宽、鼻翼、眼形。幅度都在几毫米内，仍是二十多岁成年人的比例"""
    X = X.copy(); x, y, z = X.T; sx = np.sign(x); front = smooth(.00, .05, z); g = lambda c, r: np.exp(-.5 * (((np.stack([np.abs(X[:, 0]), X[:, 1], X[:, 2]], 1) - c) / r) ** 2).sum(1))
    # 下颌：耳下到下巴逐渐收窄，下巴略短
    jaw = smooth(1.552, 1.500, y) * smooth(1.455, 1.480, y) * smooth(-.02, .02, z); X[:, 0] -= x * jaw * (.075 + .055 * smooth(1.512, 1.488, y)); X[:, 1] += .0026 * smooth(1.510, 1.484, y) * front * smooth(1.455, 1.478, y)
    # 嘴：略窄，唇峰和下唇中间更饱满
    m = g([.0, 1.5190, .114], [.022, .011, .022]); X[:, 0] -= X[:, 0] * m * .13; X[:, 2] += .0011 * g([0, 1.5150, .120], [.010, .0045, .02]) + .0006 * g([0, 1.5240, .120], [.008, .003, .02]); X[:, 1] += .0012 * g([.024, 1.5195, .112], [.007, .006, .02])
    # 鼻：鼻翼收窄，鼻尖略抬、略短
    n = g([.012, 1.5490, .120], [.013, .011, .02]); X[:, 0] -= X[:, 0] * n * .17; t = g([0, 1.5520, .134], [.011, .010, .016]); X[:, 1] += .0016 * t; X[:, 0] -= X[:, 0] * g([0, 1.5680, .12], [.014, .016, .02]) * .08
    # 眼：以眼球为中心把睑裂略微放大，外眼角放平
    for s in (1, -1):
        c = np.array([.030 * s, 1.5886, .0932]); d = X - c; w = np.exp(-.5 * ((d / [.0175, .0115, .03]) ** 2).sum(1)) * (z > .07); X[:, 0] += d[:, 0] * w * .055; X[:, 1] += d[:, 1] * w * .15; X[:, 1] -= .0007 * np.exp(-.5 * (((X - [.043 * s, 1.588, .09]) / [.006, .006, .03]) ** 2).sum(1))
    X[:, 2] += .0014 * g([.034, 1.556, .098], [.014, .011, .03])                                              # 苹果肌
    return X


def merge(BP, BN, BW, arm):
    """BP / BN / BW：细分后的人体。返回头部各项数据"""
    h = np.load(os.path.join(HERE, "head_src.npz")); X, D, T, U, part = h["X"].astype(float), h["D"].astype(float), h["T"], h["U"].astype(float), h["part"]; use = np.nonzero((np.abs(BN).sum(1) > .1) & (arm < .2) & (BP[:, 1] > 1.34) & (np.abs(BP[:, 0]) < .12))[0]
    X = sweeten(X)
    # —— 头皮：原模型的颅顶是连头发一起塑的，收回到真人颅骨的大小
    from body_lib import Source
    az = np.degrees(np.arctan2(np.abs(X[:, 0]), X[:, 2] - SKULL[2])); line = np.interp(az, [0, 18, 34, 48, 60, 72, 82, 92, 104, 116, 130, 150, 180], [1.650, 1.650, 1.646, 1.636, 1.624, 1.608, 1.596, 1.590, 1.580, 1.562, 1.545, 1.530, 1.525])
    ear, hv = h["ear"], h["hair"]; tt = T[part == 0]; e = np.concatenate([tt[:, [0, 1]], tt[:, [1, 2]], tt[:, [2, 0]]]); e = np.concatenate([e, e[:, ::-1]]); cnt = np.maximum(np.bincount(e[:, 0], minlength=len(X)), 1)[:, None]; k_ = (np.clip(hv * 1.6, 0, 1) * (1 - ear) * (X[:, 1] > 1.50))[:, None]
    for _ in range(14): A = np.stack([np.bincount(e[:, 0], X[e[:, 1], i], len(X)) for i in range(3)], 1) / cnt; X = X + (A - X) * k_ * .6                # 原来刘海、鬓发压出来的棱抹平
    q = X - SKULL; r = np.linalg.norm(q, axis=1); e = q / np.array([.0765, .094, .0985]); target = r / np.linalg.norm(e, axis=1); w = smooth(-.012, .034, X[:, 1] - line) * (np.linalg.norm(q, axis=1) > .05) * (X[:, 1] > 1.50) * (1 - ear); new = np.minimum(r, target + .004); X = SKULL + q * ((r + (new - r) * w) / np.maximum(r, 1e-6))[:, None]
    # —— 脖子：接口处完全落在人体表面上
    zc = -.004; kd = cKDTree(np.c_[np.arctan2(BP[use, 0], BP[use, 2] - zc) * .06, BP[use, 1]]); rr = np.hypot(BP[use, 0], BP[use, 2] - zc)

    def snap(P):
        a = np.arctan2(P[:, 0], P[:, 2] - zc); d, j = kd.query(np.c_[a * .06, P[:, 1]], k=6); k = 1 / (d + .001); k /= k.sum(1, keepdims=True); R = (rr[j] * k).sum(1); N = (BN[use[j]] * k[..., None]).sum(1); return np.stack([np.sin(a) * R, P[:, 1], zc + np.cos(a) * R], 1), N / np.linalg.norm(N, axis=1, keepdims=True)
    main, mouth = Tess(T[part == 0], U[part == 0], 4), Tess(T[part == 1], U[part == 1], 2); blend = lambda P: (1 - smooth(CUT, BLEND, P[:, 1]))[:, None]

    def shape(X_):
        P, N = main(X_); S, SN = snap(P); k = blend(P); P = P * (1 - k) + (S + SN * .0002) * k; N = N * (1 - k) + SN * k; return P, N / np.linalg.norm(N, axis=1, keepdims=True)
    P, N = shape(X); mP, mN = mouth(X); keep = P[main.F][..., 1].min(1) > 1.418; F = main.F[keep]
    ids = np.unique(F); re = np.full(len(P), -1); re[ids] = np.arange(len(ids)); F = re[F]; P0 = np.concatenate([P[ids], mP]); N0 = np.concatenate([N[ids], mN]); F0 = np.concatenate([F, mouth.F + len(ids)]); uv = np.concatenate([main.uv[ids], mouth.uv]); raw = np.r_[np.zeros(len(ids), bool), np.ones(len(mP), bool)]; geo = np.r_[main.geo[ids], mouth.geo + main.geo.max() + 1]
    dP, dN = [], []
    for u in D:
        a, b = shape(X + u); c, e_ = mouth(X + u); dP.append(np.concatenate([a[ids], c]) - P0); dN.append(np.concatenate([b[ids], e_]) - N0)
    # —— 权重沿用人体在同一位置的
    d, j = cKDTree(BP[use]).query(P0, k=6); k = 1 / (d + .002); k /= k.sum(1, keepdims=True); W = (BW[use[j]] * k[..., None]).sum(1); hi = smooth(1.470, 1.500, P0[:, 1])[:, None]; W *= 1 - hi; 
    # 眼球：用中间一圈点拟合球面
    eye = np.unique(T[part == 2]); eyes = []
    for sg in (1, -1): q = X[eye][X[eye][:, 0] * sg > 0]; A = np.c_[2 * q, np.ones(len(q))]; s = np.linalg.lstsq(A, (q ** 2).sum(1), rcond=None)[0]; eyes.append((s[:3], np.sqrt(s[3] + (s[:3] ** 2).sum())))
    lashT, lashU = h["lashT"], h["lashU"].astype(float); lx = X[lashT].reshape(-1, 3); smile = [i for i, u in enumerate(np.load(os.path.join(HERE, "body_src.npz"))["unitNames"]) if str(u) in ("mouthSmileLeft", "mouthSmileRight")]; face = np.unique(T[part == 0]); corner = [X[face][np.linalg.norm(D[i][face], axis=1).argmax()] for i in smile]
    return dict(P=P0, N=N0, F=F0, uv=uv, raw=raw, geo=geo, dP=np.stack(dP), dN=np.stack(dN), W=W, hi=hi[:, 0], eyes=eyes, lash=(lx, np.arange(len(lx)).reshape(-1, 3), lashU.reshape(-1, 2), D[:, lashT].reshape(len(D), -1, 3)), corner=np.array(corner), mean=h["mean"], pick=T[part != 2], X=X)

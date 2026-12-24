"""程序生成头发的导向丝：从头皮长出，沿头形往下梳，再受重力垂落，遇到头、颈、肩就绕开。
每种发型 G 根导向丝 × K 个点，网页里再在相邻导向丝之间插出几万根发丝。用法: python scripts/build_hair.py
"""
import os
import numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.spatial import cKDTree
from body_lib import HERE, Pack, Source, smooth

S = Source(); _m = np.load(os.path.join(HERE, "body_merged.npz")); P, N, W, TRI, HEAD = _m["P"], _m["N"], _m["W"], _m["T"], _m["head"]                  # 先运行 build_body.py
B = S.bones; arm = W[:, [i for i, b in enumerate(B) if any(k in b for k in ("upperarm", "lowerarm", "wrist", "metacarpal", "finger", "upperleg"))]].sum(1)
use = (arm < .6) & (P[:, 1] > .95) & (np.abs(N).sum(1) > .1); BP, BN = P[use], N[use]
inner = (BP[:, 1] > 1.46) & (np.abs(BP[:, 0]) < .045) & (BP[:, 2] < .104) & (BP[:, 2] > .045) & (BP[:, 1] < 1.56)            # 口腔内壁不参与
BP, BN = BP[~inner], BN[~inner]; tree = cKDTree(BP)
rng = np.random.default_rng(11); C = np.array([0, 1.615, .012]); K = 24


def body_dist(q):
    d, i = tree.query(q, k=4, workers=-1); w = 1 / (d + 1e-4) ** 2; w /= w.sum(1, keepdims=True); p = (BP[i] * w[..., None]).sum(1); n = (BN[i] * w[..., None]).sum(1); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9
    return ((q - p) * n).sum(1), n


# ---------------------------------------------------------------- 发际线：方位角 -> 最低高度
AZ = [0, 18, 34, 48, 60, 72, 82, 92, 104, 116, 130, 150, 180]
LO = [1.6560, 1.6560, 1.6520, 1.6400, 1.6270, 1.6100, 1.5960, 1.5880, 1.5780, 1.5600, 1.5420, 1.5270, 1.5220]


def hairline(p): d = p - C; return p[:, 1] - np.interp(np.degrees(np.arctan2(np.abs(d[:, 0]), d[:, 2])), AZ, LO)


sc = HEAD & (hairline(P) > -.012) & (P[:, 1] > 1.505); T = TRI[sc[TRI].any(1) & HEAD[TRI].all(1)]; area = np.linalg.norm(np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]), axis=1)
ear = (np.abs(P[T].mean(1)[:, 0]) > .0785) & (P[T].mean(1)[:, 1] < 1.586); area[ear] = 0
print("头皮面积 cm2", area.sum() / 2 * 1e4)


def roots(n):
    """泊松圆盘式均匀取点"""
    t = rng.choice(len(T), n * 14, p=area / area.sum()); a, b = rng.random((2, n * 14)); f = a + b > 1; a[f], b[f] = 1 - a[f], 1 - b[f]; X = P[T[t, 0]] * (1 - a - b)[:, None] + P[T[t, 1]] * a[:, None] + P[T[t, 2]] * b[:, None]; Nn = N[T[t, 0]]; ok = hairline(X) > .0045 * rng.random(len(X)) ** 2; X, Nn = X[ok], Nn[ok]
    sel = [0]; d = np.linalg.norm(X - X[0], axis=1)
    for _ in range(n - 1): j = int(d.argmax()); sel.append(j); d = np.minimum(d, np.linalg.norm(X - X[j], axis=1))
    return X[sel], Nn[sel]


def unit(a): return a / (np.linalg.norm(a, axis=1, keepdims=True) + 1e-9)


def grow(R, Nr, length, steer, lift, steps=110, keep_out=None):
    """length 每根的长度；steer(q, s, v) 给出期望方向；lift(s) 离身体的距离"""
    n = len(R); h = length / steps; q = R.copy(); v = unit(Nr * .15 + steer(R, np.zeros(n), Nr) * .8); path = [q.copy()]
    for k in range(steps):
        s = (k + 1) * h; want = steer(q, s, v); v = unit(v * .72 + want * .28); q = q + v * h[:, None]
        for _ in range(2):
            d, nn = body_dist(q); L = lift(s); push = np.clip(L - d, 0, None); near = d < .06; q = q + nn * (push * near)[:, None]
            if keep_out: q = keep_out(q, s)
        v = unit(q - path[-1]); path.append(q.copy())
    X = np.stack(path, 1); X[:, 1:] = gaussian_filter1d(X, 4.5, axis=1, mode="nearest")[:, 1:]; d, nn = body_dist(X.reshape(-1, 3)); X = (X.reshape(-1, 3) + nn * np.clip(.0022 - d, 0, .02)[:, None] * (d > -.02)[:, None]).reshape(X.shape); X[:, 0] = R; seg = np.concatenate([np.zeros((n, 1)), np.cumsum(np.linalg.norm(np.diff(X, axis=1), axis=2), 1)], 1)
    u = np.linspace(0, 1, K) ** 1.40; out = np.stack([[np.interp(u * seg[i, -1], seg[i], X[i, :, c]) for c in range(3)] for i in range(n)]).transpose(0, 2, 1)
    return out


def face_guard(q, s):                                                     # 头发不能盖住脸：从眉心到下巴留出一个椭球
    e = (q - [0, 1.555, .085]) / [.064, .098, .075]; r = np.linalg.norm(e, axis=1); m = r < 1
    if m.any(): d = e[m].copy(); d[:, 1] *= .15; d[:, 2] *= .4; d[:, 0] += np.sign(d[:, 0] + 1e-6) * .2; d = unit(d); q[m] += d * ((1 - r[m]) * .05)[:, None]
    return q


def finish(name, X, layer, extra, airy=None):
    """相邻的两根（同侧）供插值；层次越靠里越暗"""
    R = X[:, 0]; side = np.sign(X[:, 6, 0]); t = cKDTree(np.concatenate([R * 1.0, X[:, 8] * .55, X[:, -1] * .25], 1)); _, j = t.query(np.concatenate([R, X[:, 8] * .55, X[:, -1] * .25], 1), k=5)
    nb = j[:, 1:3].copy()
    for i in range(len(X)):
        c = [q for q in j[i, 1:] if np.linalg.norm(X[q, -1] - X[i, -1]) < .07 and np.linalg.norm(R[q] - R[i]) < .03]; nb[i] = (c + [i, i])[:2]
    A = X.reshape(-1, 3); kd = cKDTree(A); cnt = np.zeros(len(A)); D = unit(A - np.stack([A[:, 0] * .15, np.clip(A[:, 1], 1.2, 1.615), np.full(len(A), .005)], 1))
    for r in (.012, .026, .044): cnt += kd.query_ball_point(A + D * r, r * .62, return_length=True, workers=-1)                    # 往外看被多少头发挡住
    ao = np.exp(-cnt / np.percentile(cnt, 88) * 1.25).reshape(X.shape[:2])
    pk.add(name + ":pos", X, "f"); pk.add(name + ":ao", ao * 255, "B"); pk.add(name + ":nb", nb, "H"); pk.add(name + ":dens", 255 * np.where(airy, .75, 1.) if airy is not None else np.full(len(X), 255.), "B"); info[name] = {"guides": len(X), **extra}
    print(name, X.shape, "最低", X[:, -1, 1].min().round(3), "ao", ao.min().round(2), ao.mean().round(2))


pk, info = Pack(), {}; PART = .014


def comb(R, Nr, back, out=1.0, wave=0., phase=None, bias=None):
    """从发缝往两边梳；bias：到肩部往前(+)还是往后(-)"""
    sgn = np.where(R[:, 0] > PART + .003 * np.sin(R[:, 2] * 900), 1., -1.)
    az_ = np.degrees(np.arctan2(np.abs(R[:, 0]), R[:, 2] - C[2])); out_ = out * (1 - .72 * smooth(105, 165, az_))
    def steer(q, s, v):
        d, n = body_dist(q); near = np.exp(-np.clip(d, 0, None) / .02) * (q[:, 1] > 1.50)
        side = np.stack([sgn * out_, np.full(len(q), -.55), np.full(len(q), -back) if np.isscalar(back) else -back], 1); side -= n * (side * n).sum(1, keepdims=True)
        fall = np.stack([np.zeros(len(q)), np.full(len(q), -1.), np.zeros(len(q))], 1); low = smooth(1.53, 1.43, q[:, 1])
        if bias is not None: on = low * smooth(.15, .55, n[:, 1]) * np.exp(-np.clip(d, 0, None) / .030); fall[:, 2] += bias * (.10 * low * (np.abs(q[:, 2] - .01) < .07) + on * 2.6); fall[:, 0] -= np.sign(q[:, 0]) * on * .30
        if bias is not None: fall[:, 0] += np.clip((np.where(bias > 0, sgn * .082, R[:, 0] * 1.55) - q[:, 0]) * 9, -.5, .5) * low
        t = np.clip(near * smooth(.0, .5, n[:, 1] + .35), 0, 1)[:, None]; w = side * t + fall * (1 - t)
        if wave: a = s * 6.2832 / .115 + phase; k = wave * smooth(.10, .20, s); w += np.stack([np.cos(a) * k, np.zeros(len(q)), np.sin(a * .9) * k], 1)
        return unit(w)
    return steer


# —— 长直发：发缝略偏，两鬓的头发搭在肩前，其余披在背后
EYE_Y = 1.5886                                                   # 刘海的长短按眼睛的高度定


def fringe_of(R, az, n):
    """额前的一片空气刘海：中间到眉下，两侧渐长、修饰鬓角。返回 (是否刘海, 长度, 走向)"""
    f = (az < 50) & (R[:, 2] > C[2] + .040 + .012 * rng.random(n)) & (R[:, 1] > 1.625); wisp = rng.random(n); ax = np.abs(R[:, 0]); end = EYE_Y + .012 - .034 * smooth(.026, .056, ax) - .007 * wisp; L = (R[:, 1] - end) + .020 + .25 * np.clip(R[:, 1] - 1.664, 0, 1)
    out = np.sign(R[:, 0]) * smooth(.018, .050, ax); fwd = np.stack([R[:, 0] * 1.4, np.full(n, -.45), np.full(n, .9)], 1); down = np.stack([R[:, 0] * .6 + out * .22, np.full(n, -1.), np.full(n, -.05)], 1); tip = np.stack([out * .10 - R[:, 0] * 1.0, np.full(n, -1.), np.full(n, -.42)], 1)

    def path(s):
        a, b = smooth(.010, .045, s)[:, None], smooth(.65, 1., s / L)[:, None]; return (fwd * (1 - a) + down * a) * (1 - b) + tip * b
    return f, L, path


def long_hair(name, n, base, wave, title, jitter=.05, bangs=False, curl=0., end=None):
    R, Nr = roots(n); az = np.degrees(np.arctan2(np.abs(R[:, 0]), R[:, 2] - C[2])); front = az < 74; layer = rng.random(n)
    L = base * (1 - jitter * rng.random(n)) + (R[:, 1] - 1.60) * .9 + np.where(front, .02, 0.); bias = np.where(front, .9, -.9)
    if end: L = R[:, 1] - end + .045 * smooth(1.62, 1.70, R[:, 1]) + .010 * rng.random(n)
    lift = lambda s: .0016 + (.0015 + .0085 * layer) * smooth(.0, .07, s) + .006 * smooth(.2, .35, s)
    side = comb(R, Nr, np.where(front, .30, .75), bias=bias); steer, guard, fr = side, face_guard, np.zeros(n, bool)
    if bangs:
        fr, Lf, path = fringe_of(R, az, n); lock = ~fr & (az > 40) & (az < 80) & (R[:, 1] < 1.665); L = np.where(fr, Lf, np.where(lock & (end is None), .20 + .05 * rng.random(n), L)); base_lift = lift; lift = lambda s: np.where(fr, .0012 + (.0045 + .0045 * layer) * smooth(.004, .05, s), base_lift(s)); guard = lambda q, s: np.where(fr[:, None], q, face_guard(q.copy(), s))
        def steer(q, s, v):
            w = side(q, s, v); nl = body_dist(q)[1]; drop_ = np.stack([np.sign(R[:, 0]) * .30 * np.exp(-s / .04), np.full(n, -1.), np.full(n, .22)], 1); drop_ -= nl * np.clip((drop_ * nl).sum(1), None, 0)[:, None]; w = np.where(lock[:, None], drop_, w); t = smooth(.70, 1., s / L)[:, None] * curl; w = w * (1 - t) + np.stack([-np.sign(q[:, 0]) * .8, np.full(n, -.7), np.where(front, .1, .5)], 1) * t; return unit(np.where(fr[:, None], path(s), w))
    X = grow(R, Nr, L, steer, lift, keep_out=guard)
    if wave:                                                                        # 卷度加在长好的发丝上：耳朵以下才起伏，一缕一缕同相
        s = np.concatenate([np.zeros((n, 1)), np.cumsum(np.linalg.norm(np.diff(X, axis=1), axis=2), 1)], 1); lock_ = np.round(R / .022); ph = (np.sin(lock_ @ [12.9, 78.2, 37.7]) * 43758.5) % 6.283; a = s * 6.2832 / .128 + ph[:, None] + rng.normal(0, .38, (n, 1)); k = wave * .027 * smooth(.09, .24, s) * ~fr[:, None]; D = np.gradient(X, axis=1); D /= np.linalg.norm(D, axis=2, keepdims=True) + 1e-9; e1 = np.cross(D, [0, 0, 1.]); e1 /= np.linalg.norm(e1, axis=2, keepdims=True) + 1e-9; X = X + (e1 * np.cos(a)[..., None] + np.cross(D, e1) * (.6 * np.sin(a))[..., None]) * k[..., None]
        d, nn = body_dist(X.reshape(-1, 3)); X = (X.reshape(-1, 3) + nn * np.clip(.003 - d, 0, .03)[:, None] * (d > -.03)[:, None]).reshape(X.shape); X[:, 0] = R
    finish(name, X, layer, {"title": title, "width": 1.0, "spread": .0085, "tie": 0}, fr); return X


long_hair("bangs", 940, .44, 0., "刘海长发", .04, bangs=True, curl=.5)
long_hair("airwave", 940, .45, .30, "刘海微卷", .07, bangs=True)
long_hair("long", 900, .47, 0., "中分长直发")
long_hair("wavy", 900, .49, .34, "中分微卷", .09)


# —— 波波头：长到下颌，发尾内扣
long_hair("bob", 900, 0, 0., "波波头", bangs=True, curl=1.1, end=1.462)


# —— 高马尾：全部往后脑梳，扎紧后散开垂下；鬓角留几缕
def pony():
    n = 900; R, Nr = roots(n); az = np.degrees(np.arctan2(np.abs(R[:, 0]), R[:, 2] - C[2])); tie = np.array([0, 1.672, -.088]); layer = rng.random(n)
    fr, Lf, path_ = fringe_of(R, az, n); wisp = ~fr & (az > 52) & (az < 76) & (hairline(R) < .014) & (rng.random(n) < .5); ang = rng.random(n) * 6.2832; rad = np.sqrt(rng.random(n)); X = np.empty((n, K, 3)); u = np.linspace(0, 1, K)
    # 前三分之一贴着头皮收到发圈，后三分之二从发圈抛出去
    k1 = 9; q = R.copy(); path = [R]
    for k in range(1, 41):
        t = k / 40; aim = R * (1 - t) + (tie + np.stack([np.cos(ang), np.sin(ang), np.zeros(n)], 1) * .009) * t; d, nn = body_dist(aim); lift = .003 + .006 * layer * np.sin(np.pi * t) + .004 * t; aim = aim + nn * np.clip(lift - d, 0, None)[:, None] * (d < .08)[:, None]
        for _ in range(3): d, nn = body_dist(aim); aim = aim + nn * np.clip(lift - d, 0, None)[:, None] * (d < .08)[:, None]
        path.append(aim)
    P1 = np.stack(path, 1)
    from scipy.ndimage import gaussian_filter1d
    P1[:, 1:-1] = gaussian_filter1d(P1, 2.2, axis=1, mode="nearest")[:, 1:-1]; X[:, :k1] = P1[:, np.round(np.linspace(0, 40, k1)).astype(int)]
    L = .36 * (1 - .12 * rng.random(n)); h = L / 60; q = P1[:, -1].copy(); off = np.stack([np.cos(ang) * rad, np.sin(ang) * rad], 1); v = unit(np.stack([off[:, 0] * .55, .30 + .4 * off[:, 1], np.full(n, -1.)], 1)); tail = [q.copy()]
    for k in range(60):
        s = k / 60; pull = np.stack([-q[:, 0] * 3.2 * smooth(.45, 1, s), np.full(n, -1.), .55 * smooth(.5, 1, s) * np.ones(n)], 1); v = unit(v * .90 + pull * .10 + np.stack([off[:, 0], np.zeros(n), off[:, 1]], 1) * .012); q = q + v * h[:, None]
        d, nn = body_dist(q); q = q + nn * np.clip(.012 - d, 0, None)[:, None] * (d < .06)[:, None]; tail.append(q.copy())
    X[:, k1:] = np.stack(tail, 1)[:, np.round(np.linspace(0, 60, K - k1 + 1)).astype(int)[1:]]
    if wisp.any(): i = np.nonzero(wisp)[0]; X[i] = grow(R[i], Nr[i], .15 + .05 * rng.random(len(i)), (lambda Ri: lambda q, s, v: unit(np.stack([np.sign(Ri[:, 0]) * .30 * np.exp(-s / .04), np.full(len(Ri), -1.), np.full(len(Ri), .15)], 1)))(R[i]), lambda s: .002 + .005 * smooth(0, .05, s), keep_out=face_guard)
    i = np.nonzero(fr)[0]; full = np.zeros(n)
    def sub_path(s): full[i] = s; return path_(full)[i]
    X[i] = grow(R[i], Nr[i], Lf[i], lambda q, s, v: unit(sub_path(s)), lambda s: .0012 + .006 * smooth(.004, .05, s))
    finish("pony", X, layer, {"title": "高马尾", "width": 1.0, "spread": .0045, "tie": k1 - 1, "tiePos": tie.tolist()}, fr)


pony()
pk.write("hair", {"points": K, "styles": info, "hairline": [AZ, LO], "centre": C.tolist()})

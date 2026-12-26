"""第二批鞋：人字拖、棉人字拖、软木拖、绑带凉鞋、玛丽珍鞋、芭蕾鞋、乐福鞋、马丁靴、切尔西靴。每个函数做一款，由 build_shoes.py 调用。单位毫米。
带子都是绷上去的：两头固定，中间当一根拉紧的绳子贴着脚背滑到最短，再往两边展开成带面。"""
import hashlib, os, tempfile
from shoe_kit import *

HOSE, HOSEN = HP / M, read("hnrm").reshape(-1, 3).astype(float); HOSEN = HOSEN / np.linalg.norm(HOSEN, axis=1, keepdims=True)          # 丝袜面把脚趾缝也盖住了，带子贴着它走，穿不穿袜子都合适
_cache = {}
def body(h=2.5):                                                             # 脚（连袜子）的距离场
    if "g" not in _cache:                                                    # 算一次要好几秒，脚没变就用上次的
        P, N = np.concatenate([HOSE, SKIN / M]), np.concatenate([HOSEN, SKN]); g = Grid((-62, -14, -80), (78, 170, 196), h); p = os.path.join(tempfile.gettempdir(), "footfield_%s.npy" % hashlib.sha1(P.tobytes() + N.tobytes() + repr((h, g.n)).encode()).hexdigest()[:16])
        if os.path.exists(p): f = np.load(p)
        else: f = g.cloud(P, N, coarse=1, blur=.7); q = p[:-4] + ".%d.npy" % os.getpid(); np.save(q, f); os.replace(q, p)
        _cache.update(g=g, f=f, n=[gaussian_filter(a, 1.2) for a in np.gradient(f, h)])
    return _cache["g"], _cache["f"], _cache["n"]
def away(P):                                                                 # 离脚的距离和朝外的方向
    g, f, n = body(); q = P.reshape(-1, 3); v = np.stack([g.at(a, q) for a in n], 1); v /= np.linalg.norm(v, axis=1, keepdims=True) + 1e-9; return g.at(f, q).reshape(P.shape[:-1]), v.reshape(P.shape)


def taut(pts, gap, n=100, steps=500, hold=False):
    """两头固定的绳子：反复拉直，碰到脚就推出来。pts 是大致走向，gap 离脚的距离；hold 时前后位置不变，只在横截面里绷紧"""
    X = smooth_curve(pts, n); a, b = X[0].copy(), X[-1].copy(); z0 = X[:, 2].copy()
    for i in range(steps):
        X[1:-1] = X[1:-1] * .3 + (X[:-2] + X[2:]) * .35; d, v = away(X); push = np.clip(gap - d, 0, 3); push[[0, -1]] = 0; X = X + v * push[:, None]
        if i % 25 == 24: s = np.r_[0, np.linalg.norm(np.diff(X, axis=0), axis=1).cumsum()]; X = np.stack([np.interp(np.linspace(0, s[-1], n), s, X[:, k]) for k in range(3)], 1); X[0], X[-1] = a, b
        if hold: X[:, 2] = z0
    return np.stack([gaussian_filter1d(X[:, k], 1.5, mode="nearest") for k in range(3)], 1)


def ribbon_sheet(C, half, gap, rows=13, up=None, settle_=6):
    """把中线展开成带面：half 是每点的半宽。返回 (行, 列, 3) 和朝外的法线"""
    n = len(C); half = np.broadcast_to(half, n); t = np.gradient(C, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True); _, v = away(C); v = np.stack([gaussian_filter1d(v[:, k], 4, mode="nearest") for k in range(3)], 1) if up is None else up; v = v - t * (v * t).sum(1, keepdims=True); v /= np.linalg.norm(v, axis=1, keepdims=True); side = np.cross(t, v)
    u = np.linspace(-1, 1, rows); S = C[None] + side[None] * (u[:, None] * half[None])[..., None]
    for _ in range(settle_):                                                 # 带面往脚上贴平
        d, w = away(S); S = S + w * np.clip(gap - d, 0, 4)[..., None] - w * (np.clip(d - gap, 0, 2) * .35 * (np.abs(u)[:, None] ** 2))[..., None]; S = np.stack([gaussian_filter1d(gaussian_filter1d(S[..., k], 1.2, axis=0, mode="nearest"), 1.6, axis=1, mode="nearest") for k in range(3)], -1)
    N = grid_normals(S, closed=False); N *= np.sign((N * v[None]).sum()); return S, N


def strap_field(g, sheets, r):
    """几片带面合成一个距离场（两侧圆边，半厚 r），并给出每个查询点对应的带面坐标"""
    q = np.stack([g.x, g.y, g.z], -1).reshape(-1, 3); D = np.full(len(q), 1e3)
    for S, _ in sheets: D = np.minimum(D, cKDTree(dense(S, 3)).query(q, distance_upper_bound=10, workers=2)[0])
    return np.minimum(D, 10).reshape(g.x.shape) - r
def strap_uv(P, sheets, halves):                                             # (离中线的距离, 从趾缝算起的长度), 半宽
    best = np.full(len(P), 1e9); uv = np.zeros((len(P), 2)); hw = np.zeros(len(P))
    for (S, _), half in zip(sheets, halves):
        R, C = S.shape[:2]; k = 3; s = np.r_[0, np.linalg.norm(np.diff(S[R // 2], axis=0), axis=1).cumsum()]; d_ = np.linspace(-1, 1, R)[:, None] * half[None]; Q = np.stack([d_, np.broadcast_to(s, (R, C)), np.broadcast_to(half, (R, C))], -1); d, i = cKDTree(dense(S, k)).query(P); m = d < best; best[m] = d[m]; q = dense(Q, k)[i][m]; uv[m] = q[:, :2]; hw[m] = q[:, 2]
    return uv, hw


POST = np.array([-1.5, 146.])                                                # 趾缝里的柱子 (x, z)
def arms(med, lat, half, gap, y_end, top=None):                              # 人字带的两条
    g, f, _ = body(); ys = np.arange(20, 70, .5); d = away(np.column_stack([np.full(len(ys), POST[0]), ys, np.full(len(ys), POST[1])]))[0]; y0 = ys[np.nonzero(d < gap)[0].max() + 1] if top is None else top; a = np.array([POST[0], y0, POST[1]]); out = []
    for (x, z), sx in ((med, -1), (lat, 1)): out.append(ribbon_sheet(C := taut([a, (POST[0] + sx * 14, y0 + 7, POST[1] - 22), (x * .75, y0 + 2, (z + POST[1]) / 2 - 8), (x + sx * 2, 22, z + 4), (x, y_end, z)], np.interp(np.linspace(0, 1, 100), [0, .28, .5], [gap + .8, gap + .8, gap])), half(np.linspace(0, 1, len(C))), np.interp(np.linspace(0, 1, 100), [0, .28, .5], [gap + .8, gap + .8, gap])))
    return a, out


def flip():
    # 人字拖：薄而平的发泡底，橡胶人字带从趾缝拉到脚两侧，插进鞋底
    PP = plan(pline((-55, -31), (-10, -33), (40, -31), (100, -39), (138, -40), (190, -34)), pline((-55, 31), (-10, 35), (40, 40), (88, 50), (128, 54), (190, 47)), -55, 189, 7, toe_r=60, toe_p=2.3, heel_r=38); L, n, _, mid = PP; shoes["flip"] = []
    half = lambda t: np.interp(t, [0, .12, .5, .82, 1], [3.6, 4.6, 7.2, 8.0, 6.0]); a, sheets = arms((-26, 68), (38, 62), half, 2.2, -3.); tuck("flip", sheets); g = Grid((-52, -9, 40), (66, 86, 166), 1.15); F = strap_field(g, sheets, 1.75)
    r = np.sqrt(((g.x - POST[0]) / 1.) ** 2 + ((g.z - POST[1]) / 1.35) ** 2); post = np.maximum(r - 2.7, g.y - a[1] - .5); knob = np.sqrt((g.x - a[0]) ** 2 + ((g.y - a[1]) * 1.5) ** 2 + ((g.z - a[2]) / 1.15) ** 2) - 4.6; base = np.maximum(r - 6.5, np.abs(g.y + .6) - 1.3)      # 柱子根部有一圈小垫
    F = smin(smin(smin(F, post, 3.5), knob, 3.), base, 2.); F = gaussian_filter(F, .6); P, T, N = g.surface(np.maximum(F, -7 - g.y)); uv, hw = strap_uv(P, sheets, [half(np.linspace(0, 1, 100))] * 2)
    part("flip", "rubber", P * M, T, N, uv * M, flap=flap_of(P), rigid=True, N=N, st=np.column_stack([hw / 20, hw * 0]))
    h = lambda z: np.interp(z, [-.055, .03, .12, .19], [17, 16, 14.5, 14]); under_sole("flip", "layers", PP, lambda z: [(-2.2, .3), (-.8, .9), (.3, .5), (.8, -.7), (.6, -5), (.3, -9), (.6, -h(z) + 2), (.1, -h(z) + .5), (-1.2, -h(z)), (-4, -h(z))], spring=(5, 2), flap=1., bed=lambda xz, k, y: -.9 * mm + (y + .9 * mm) * smooth(.86, 1, k)); print("趾缝上带子的高度 %.0f" % a[1])


def charts(P, T, pick, maps):
    """绒毛的展开坐标分片：每个三角形整个归一片，片与片交界处的点各存一份，毛才不会被拉成条。返回 点的来源、三角形、坐标"""
    c = pick(P[T].mean(1), T); key = T.astype(np.int64) * len(maps) + c[:, None]; k, inv = np.unique(key.ravel(), return_inverse=True); src, ch = k // len(maps), k % len(maps); uv = np.zeros((len(k), 2))
    for i, f in enumerate(maps): m = ch == i; uv[m] = f(P[src[m]])
    return src, inv.reshape(-1, 3), uv
def round_uv(sheet, half, r):                                                # 绕着带子一圈连续的坐标：到了边上接着往下绕
    S, N = sheet; R, C = S.shape[:2]; s = np.r_[0, np.linalg.norm(np.diff(S[R // 2], axis=0), axis=1).cumsum()]; A = np.concatenate([S, N, np.stack([np.linspace(-1, 1, R)[:, None] * half, np.broadcast_to(s, (R, C)), np.zeros((R, C))], -1)], -1); k = 3; D = np.concatenate([dense(A[..., i:i + 3], k) for i in (0, 3, 6)], 1); tree = cKDTree(D[:, :3])
    def f(P): q = D[tree.query(P)[1]]; v = P - q[:, :3]; h = (v * q[:, 3:6]).sum(1); e = np.linalg.norm(v - h[:, None] * q[:, 3:6], axis=1); return np.column_stack([q[:, 6] + np.sign(q[:, 6]) * r * np.arctan2(e, h), q[:, 7]])
    return f, tree


def tuck(shoe, sheets, depth=13., wide=4.6):
    """丝袜被柱子夹进趾缝：缝上面的袜面往下陷，带子底下的被压平，但不能陷进脚趾里"""
    P = HOSE.copy(); tree = cKDTree(SKIN / M); z = P[:, 2]; gap = np.interp(z, [130, 145, 150, 155, 160, 165, 172, 180], [-3, -1.6, .4, 1.8, 2.7, 3.6, 5, 6]); w = np.exp(-((P[:, 0] - gap) / wide) ** 2) * ss(126, 143, z) * ss(174, 158, z) * ss(-.2, .5, HOSEN[:, 1]); flat_ = ss(11, 5, np.min([cKDTree(dense(q, 2)).query(P)[0] for q, _ in sheets], 0))
    for _ in range(14):
        P[:, 1] -= w * depth / 14; P -= HOSEN * (flat_ * 3 / 14)[:, None]; d, i = tree.query(P, k=3); n = SKN[i]; sd = ((P[:, None] - (SKIN / M)[i]) * n).sum(-1).mean(1); n = n.mean(1); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9; P += n * (np.clip(.4 - sd, 0, 3) * ((w > .02) | (flat_ > .02)) * (d[:, 0] < 6))[:, None]
    T = read("hindex").reshape(-1, 3).astype(int); n0, n1 = vnormals(HOSE, T), vnormals(P, T); s = np.sign((n0 * HOSEN).sum()); m = ss(.02, .2, np.linalg.norm(P - HOSE, axis=1))[:, None]; N = HOSEN * (1 - m) + n1 * s * m; N /= np.linalg.norm(N, axis=1, keepdims=True)
    meta.setdefault(shoe, {})["hose"] = [put(shoe, fix(P * M + [0, FL, 0], 1e5), "<i2"), put(shoe, np.rint(N * 127), "i1")]


def flipFur():
    # 棉人字拖：厚底，鞋垫和宽人字带都包着短毛，趾缝里是一根包布的软绳
    PP = plan(pline((-56, -35), (-10, -37), (40, -35), (100, -42), (138, -42.5), (192, -36)), pline((-56, 35), (-10, 38), (40, 44), (88, 53), (128, 57), (192, 49)), -57, 192, 8, toe_r=61, toe_p=2.3, heel_r=40); L, n, _, mid = PP; shoes["flipFur"] = []
    hf = lambda t: np.interp(t, [0, .10, .32, .7, 1], [4, 7, 13, 17, 17]); half = hf(np.linspace(0, 1, 100)); a, sheets = arms((-29, 72), (42, 64), hf, 6.2, -2.); tuck("flipFur", sheets); g = Grid((L[:, 0].min() - 9, -22, L[:, 1].min() - 9), (L[:, 0].max() + 9, 98, L[:, 1].max() + 9), 2.3)
    d2 = plan_distance(L, n, g.x[:, 0], g.z[:, 0]); top = -.7 + 5.5 * np.exp(-((g.z[:, 0] - 28) / 22) ** 2) * ss(4, -28, g.x[:, 0]) + 5.5 * ss(-15, -4, d2); d3 = np.repeat(d2[:, None], g.y.shape[1], 1)
    pad = smax(smax(d3, g.y - top[:, None], 10.), -13. + 5 * ss(135, 192, g.z) ** 1.5 - g.y, 4.); strap = smax(strap_field(g, sheets, 5.0), d3 - 3., 4.); P, T, N = g.surface(smin(pad, strap, 5.)); dist, _ = away(P); on = ss(1.5, -2.5, g.at(strap, P) - g.at(pad, P))
    fuzz = np.clip((dist - .3) / 6.5, .14, 1) * (1 - .5 * ss(-7, -12, P[:, 1])) * np.where(N[:, 1] < -.6, .15, 1); (f1, t1), (f2, t2) = [round_uv(q, half, 5.) for q in sheets]
    def pick(q, T_): b = np.abs(N[T_].mean(1)); return np.where((on[T_].mean(1) > .5) & ((q[:, 2] < a[2] - 5) | (b[:, 1] > .75)), np.where(t1.query(q)[0] < t2.query(q)[0], 3, 4), np.where(b[:, 1] > .7, 0, np.where(b[:, 0] > b[:, 2], 1, 2)))
    src, T, uv = charts(P, T, pick, [lambda q: q[:, [0, 2]], lambda q: q[:, [2, 1]], lambda q: q[:, [0, 1]], f1, f2])
    under_sole("flipFur", "pad", PP, lambda z: [(-6, -9), (-1.5, -9), (.4, -9.8), (1.2, -11.5), (1.4, -16), (1.5, -24), (1.2, -28.5), (.2, -30), (-4, -30)], spring=(9, 3), flap=1., notch=lambda u, z: 1.6 * ss(.18, .34, np.abs((u / 9) % 1 - .5)))
    for m in ("plush", "fur"): part("flipFur", m, P[src] * M, T, N[src], uv * M, flap=flap_of(P[src]), rigid=True, N=N[src], st=np.column_stack([fuzz, on])[src])
    y = np.linspace(-3, a[1] + 1, 30); tube("flipFur", "cord", np.column_stack([np.full(30, POST[0]), y, POST[1] + 0 * y]) * M, 2.9 * M, 3.8 * M, np.tile([0, 0, 1.], (30, 1)))


def strap(shoe, mat, S, N, half, thick, lift=0., flap=None, ends=False, closed=False, st=1.):
    """有厚度的皮带面：外面、里面和两侧的圆边。half 是半宽；ends 时两头也收圆"""
    R, C = S.shape[:2]; u = np.linspace(-1, 1, R); s_ = np.r_[0, np.linalg.norm(np.diff(S[R // 2], axis=0), axis=1).cumsum()]; half = np.broadcast_to(half, C); e = np.clip(1 - np.abs(u) ** 7, 0, 1) ** .5
    A = np.concatenate([S + N * (lift + thick * (.35 + .65 * e))[:, None, None], (S + N * (lift + thick * .35 * (1 - e))[:, None, None])[::-1]]); nn = np.concatenate([N, -N[::-1]]); A = np.concatenate([A, A[:1]]); nn = np.concatenate([nn, nn[:1]])
    d = np.r_[u, u[::-1], u[:1]][:, None] * half; part(shoe, mat, A * M, quads(*A.shape[:2], closed=False), nn, np.stack([np.broadcast_to(s_ - (0 if ends else s_[-1] / 2), d.shape), d], -1) * M, flap=None if flap is None else flap(A.reshape(-1, 3)), st=np.stack([np.broadcast_to(half / 20 * st, d.shape), np.broadcast_to(s_[-1] / 400, d.shape)], -1))
def across(z, med, lat, half, gap, y_end=-4., over=0., n=100, rows=17):       # 横跨脚背的带子：z 正中的前后位置，med / lat 两头 (x, z)
    g = np.array([(med[0], y_end, med[1]), (med[0] - 1.5, 20, med[1]), (med[0] * .7, 50, (med[1] + z) / 2), (4, 80 + over, z), (lat[0] * .75, 46, (lat[1] + z) / 2), (lat[0] + 1.5, 18, lat[1]), (lat[0], y_end, lat[1])]); t = np.linspace(0, 1, n); return ribbon_sheet(taut(g, gap, n, 700, True), half(t) if callable(half) else half, gap, rows)
def on(sheet, half, t, d, h=0.):                                              # 带面上 (长度比例, 离中线毫米) 处的点和法线
    S, N = sheet; R, C = S.shape[:2]; c = np.clip(np.asarray(t, float), 0, 1) * (C - 1); w = np.interp(c, np.arange(C), np.broadcast_to(half, C)); q = [(np.clip(d / w, -1, 1) + 1) / 2 * (R - 1), c]; f = lambda A: np.stack([map_coordinates(A[..., k], q, order=1) for k in range(3)], -1); n = f(N); n /= np.linalg.norm(n, axis=-1, keepdims=True); return f(S) + n * np.asarray(h)[..., None], n
def buckle(shoe, sheet, half, t, w, l, lift, wire=1.1, prong=True):
    """方扣：圆角方框加一根针，贴着带面。w 横向半宽，l 沿带子的半长（毫米）"""
    S = sheet[0]; long_ = np.linalg.norm(np.diff(S[S.shape[0] // 2], axis=0), axis=1).sum(); a = np.linspace(0, 2 * np.pi, 49); e = lambda v: np.sign(v) * np.abs(v) ** .42; p, n = on(sheet, half, t + e(np.cos(a)) * l / long_, e(np.sin(a)) * w, lift); p[-1], n[-1] = p[0], n[0]
    tube(shoe, "metal", p * M, wire * M, wire * M, n, sides=12)
    if prong: q = np.linspace(-1, 1, 12); p, n = on(sheet, half, t + q * l / long_, q * 0, lift + .5 + .9 * (1 - q ** 2)); tube(shoe, "metal", p * M, .75 * M, .75 * M, n, sides=8)
def tongue_end(shoe, mat, sheet, half, t0, t1, w, lift, thick, n=60, rows=13, flap=None):   # 穿过扣子的带头：叠在上面的窄带，末端圆头
    t = np.linspace(t0, t1, n); k = np.clip((t1 - t) / (t1 - t0) * 6, 0, 1); hw = w * np.sqrt(np.clip(1 - (1 - k) ** 2.2, .02, 1)); d = np.linspace(-1, 1, rows)[:, None] * hw; S, N = on(sheet, half, np.broadcast_to(t, d.shape), d, np.full(d.shape, lift)); strap(shoe, mat, S, N, hw, thick, ends=True, flap=flap, st=1.); return S, N


def cork():
    # 软木拖：带边沿的软木鞋垫，两条可调的宽皮带
    PP = plan(pline((-56, -34), (-10, -36), (40, -33), (100, -40), (138, -41), (190, -36)), pline((-56, 34), (-10, 37), (40, 41), (88, 51), (128, 55), (190, 49)), -57, 191, 8, toe_r=58, toe_p=2.5, heel_r=39); L, n, _, mid = PP; shoes["cork"] = []; edge = lambda x, z: (lambda q: L[q])(cKDTree(L).query([x, z])[1])
    for z, m, l, w in ((119, (-60, 116), (70, 108), 17.5), (79, (-60, 78), (60, 70), 16.5)):
        m, l = edge(*m), edge(*l); half = np.interp(np.linspace(0, 1, 100), [0, .25, .5, .75, 1], [w, w, w - 1.5, w, w]); sh = across(z, (m[0] + 3.4, m[1]), (l[0] - 3.4, l[1]), half, 1.6, -3.); strap("cork", "strap", *sh, half, 2.6, flap=flap_of)
        tongue_end("cork", "strap", sh, half, .47, .80, 9.5, 2.6, 2.2, flap=flap_of); buckle("cork", sh, half, .66, 11.6, 7.5, 4.4, 1.25)
    under_sole("cork", "cork", PP, lambda z: [(-7, 3.0), (-4.5, 6.6), (-2.6, 7.6), (-.8, 7.2), (.4, 5.4), (.9, 2), (1.0, -6), (.8, -11.4), (1.5, -12), (1.6, -20), (1.2, -23), (.2, -24), (-4, -24)], spring=(7, 3), flap=1., bed=lambda xz, k, y: cup(3.0, -.8)(xz, k, y))


def rings(P0, y_of, half, rows, cols, gap, smooth_=16):
    """绕脚踝一整圈的带子：在一层层斜截面上取凸包。y_of(z) 是带子中线的高度"""
    K = np.concatenate([SKIN, HP]) / M; out = []
    for v in np.linspace(-1, 1, rows):
        q = K[np.abs(K[:, 1] - y_of(K[:, 2]) - v * half) < 1.8]; h = q[ConvexHull(q[:, [0, 2]]).vertices][:, [0, 2]]; h = np.stack([np.interp(np.linspace(0, len(h), 1600, endpoint=False), np.arange(len(h) + 1), np.r_[h[:, i], h[0, i]]) for i in (0, 1)], 1); h = np.stack([gaussian_filter1d(h[:, i], smooth_, mode="wrap") for i in (0, 1)], 1)
        c = np.array(P0); a = np.unwrap(np.arctan2(h[:, 0] - c[0], -(h[:, 1] - c[1]))); o = np.argsort(np.mod(a, 2 * np.pi)); a = np.mod(a, 2 * np.pi)[o]; h = h[o]; t = np.linspace(0, 2 * np.pi, cols); h = np.stack([np.interp(t, np.r_[a[-1] - 2 * np.pi, a, a[0] + 2 * np.pi], np.r_[h[-1, i], h[:, i], h[0, i]]) for i in (0, 1)], 1); out.append(np.column_stack([h[:, 0], y_of(h[:, 1]) + v * half, h[:, 1]]))
    S = np.array(out); S = np.stack([gaussian_filter1d(S[..., i], 1.2, axis=0, mode="nearest") for i in range(3)], -1); S[:, -1] = S[:, 0]; N = grid_normals(S[:, :-1]); N = np.concatenate([N, N[:, :1]], 1); N *= np.sign((N * (S - [c[0], 0, c[1]]) * [1, 0, 1]).sum()); return S + N * gap, N


def strappy():
    # 绑带凉鞋：薄底，脚趾前一条宽带，后跟一片包跟，脚踝一圈细带
    PP = plan(pline((-52, -29), (-10, -31.5), (40, -28), (100, -36), (138, -37), (186, -32)), pline((-52, 29), (-10, 33), (40, 36), (88, 47), (128, 51.5), (186, 45)), -52, 186, 6, toe_r=56, toe_p=2.4, heel_r=35); L, n, _, mid = PP; shoes["strappy"] = []; edge = lambda x, z: (lambda q: L[q])(cKDTree(L).query([x, z])[1])
    for z, m, l, w in ((125, (-60, 124), (70, 112), 11.),): m, l = edge(*m), edge(*l); half = np.full(100, w); sh = across(z, (m[0] + 2.6, m[1]), (l[0] - 2.6, l[1]), half, 1.4); strap("strappy", "strap", *sh, half, 2.0)
    y_ = pline((-60, 74), (-20, 78), (20, 86), (70, 100)); half = np.full(150, 4.6); sh = rings((2, -2), y_, 4.6, 11, 150, .9); strap("strappy", "strap", *sh, half, 1.8, closed=True); buckle("strappy", sh, half, .27, 5.9, 4.6, 2.2, .85)
    # 包跟：一层层水平截面，越往上越窄，后面正中翻出一个环套住踝带
    K = np.concatenate([SKIN, HP]) / M; ys = np.linspace(-1.5, 80, 36); a = np.linspace(-1, 1, 61); out = []
    for y in ys:
        q = K[(np.abs(K[:, 1] - max(y, 4)) < 2.) & (K[:, 2] < 40)]; h = q[ConvexHull(q[:, [0, 2]]).vertices][:, [0, 2]]; h = np.stack([np.interp(np.linspace(0, len(h), 1600, endpoint=False), np.arange(len(h) + 1), np.r_[h[:, i], h[0, i]]) for i in (0, 1)], 1); h = np.stack([gaussian_filter1d(h[:, i], 14, mode="wrap") for i in (0, 1)], 1); an = np.arctan2(h[:, 0] - 2, -(h[:, 1] + 10)); o = np.argsort(an); t = a * np.interp(y, [-2, 14, 40, 58, 68, 80], [1.75, 1.62, 1.12, .62, .34, .26]); out.append(np.column_stack([np.interp(t, an[o], h[o, 0]), np.full(61, y), np.interp(t, an[o], h[o, 1])]))
    S = np.array(out); S = np.stack([gaussian_filter1d(gaussian_filter1d(S[..., i], 1.4, axis=0, mode="nearest"), 1., axis=1, mode="nearest") for i in range(3)], -1); N = grid_normals(S, closed=False); N *= np.sign((N * (S - [2, 0, -10]) * [1, 0, 1]).sum()); S = S + N * (.7 + 2.6 * ss(66, 73, ys))[:, None, None]
    e = np.minimum(np.minimum(np.arange(61), 60 - np.arange(61))[None, :] / 4, (35 - np.arange(36))[:, None] / 2.5).clip(0, 1) ** .5; A = np.concatenate([S + N * (.4 + 1.3 * e)[..., None], S[:, ::-1]], 1); nn = np.concatenate([N, -N[:, ::-1]], 1); s_ = np.linalg.norm(S[:, 1:] - S[:, :-1], axis=-1).cumsum(1); s_ = np.concatenate([s_[:, :1] * 0, s_], 1); s_ -= s_[:, 30:31]; hw = s_[:, -1:]; uv = np.stack([np.broadcast_to(ys[:, None], s_.shape), s_], -1); uv = np.concatenate([uv, uv[:, ::-1]], 1); top = np.broadcast_to(hw / 20, (36, 122))
    part("strappy", "strap", A * M, quads(*A.shape[:2]), nn, uv * M, st=np.stack([top / 3, top * 0], -1))
    under_sole("strappy", "stack", PP, lambda z: [(-2.4, -.6), (-.8, .1), (.2, -.5), (.6, -1.8), (.4, -3.4), (.9, -4), (1.0, -(h := np.interp(z, [-.052, .19], [15, 13])) + 1.4), (.4, -h), (-3, -h)], spring=(5, 2), notch=lambda u, z: 6.5 * ss(14, 17, z) * ss(82, 60, z), bed=lambda xz, k, y: -.8 * mm + (y + .8 * mm) * smooth(.9, 1, k) + 4. * mm * np.exp(-((xz[:, 1] - 28 * mm) / (22 * mm)) ** 2) * smooth(4 * mm, -28 * mm, xz[:, 0]) * smooth(1., .85, k))


def turn(P, a, pv): c, s = np.cos(a), np.sin(a); y, z = P[:, 1] - pv[1], P[:, 2] - pv[2]; return np.column_stack([P[:, 0], pv[1] + y * c - z * s, pv[2] + y * s + z * c])
def bend_shoe(S, ext):                                                       # 踮脚时鞋头绕跖球折起来，和 rig.js 里的 16 号骨一样
    P = S.reshape(-1, 3); w = ss(MTP[2] / M - 16, MTP[2] / M + 14, P[:, 2])[:, None]; return (P * (1 - w) + turn(P, -ext, (MTP - [0, FL, 0]) / M) * w).reshape(S.shape)
def bend_foot(P, ext):                                                       # 同一姿势下的脚或袜面：每根脚趾绕自己的跖趾关节
    k = "h" if len(P) == len(HP) else ""; J, W = read(k + "joint").reshape(-1, 4), read(k + "weight").reshape(-1, 4) / 255.; Q = np.zeros_like(P); W = W / W.sum(1, keepdims=True)
    for b in range(16): w = (W * (J == b)).sum(1); Q = Q + w[:, None] * (turn(P, -ext, (PIV[1 + (b - 1) // 3 * 3] - [0, FL, 0]) / M) if b else P)
    return Q


def low_cut(shoe, med, lat, z0, z1, tip, ridge, last, side, zc, wide, round_, thick, layers, relief=None, room=.9, flex=.9, squar=2.6, **kw):
    """浅口鞋的共同做法：先绷出完整的鞋面，再沿鞋口线裁开。side：两侧和后跟的鞋口高度 z -> y；鞋口前端在 zc，收圆的一段长 round_，半宽 wide"""
    PP = plan(pline(*med), pline(*lat), z0, z1, tip, toe_r=kw.pop("toe_r", 54), toe_p=kw.pop("toe_p", 2.2)); L, n, _, mid = PP; shoes[shoe] = []; U = Upper(L, n, mid, ridge, pline(*last), ridge[0][0], pline((-49, .95), (0, 1.0), (24, 1.04), (42, 1.10), (62, 1.08)), front=15, **kw); y_ = pline(*side)
    def opening(P):
        x, y, z = P[..., 0], P[..., 1], P[..., 2]; e = np.clip((z - zc + round_) / round_, 0, 1); w = wide * (1 - e ** squar) ** (1 / squar) + np.where(z < zc - round_, (zc - round_ - z) * 1.5, 0) - np.clip(z - zc, 0, None); return smin(y - y_(z), w - np.abs(x - U.cx(z)), 12.)
    if relief: U.displace(relief(U.coords()))
    near = lambda P: ss(-26, -6, opening(P)); U.fit(away, thick + room, near=near); U.cut(opening); U.fit(away, thick + room, .5, near); make(shoe, "pump", U, layers(U), thick); poses = [(0., .9), (.35, .5), (.7, .5)]; shells = []
    for ext, spare in poses: S = bend_shoe(U.S, ext * flex); T = dense(S, 2); n = np.roll(S, -1, 1) - np.roll(S, 1, 1); n = np.cross(np.gradient(S, axis=0), n); n = dense(n * np.sign((n * U.N).sum(-1, keepdims=True)), 2); shells.append((ext, spare, cKDTree(T), n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-9)))
    def hide(x, y, z):                                                       # 鞋口以里的藏起来；鞋口边上只藏平放或踮脚时会顶出鞋面的那一点点
        P = np.stack([x, y, z], -1) / M; op = -opening(P); h = np.minimum(op - 13, 40)
        for ext, spare, tree, V in shells: q = bend_foot(P, ext); d, i = tree.query(q); out = ((q - tree.data[i]) * V[i]).sum(1) + thick + spare; h = np.maximum(h, np.minimum(np.where(d < 8, out, -9), op - 1.) * 4)
        return h * M
    hides[shoe] = hide; return PP, U
SLIM = (((-47, -28), (-10, -30), (40, -27), (100, -34), (138, -34.5), (194, -28)), ((-47, 28), (-10, 31), (40, 35), (88, 46), (128, 50.5), (194, 41)))
LAST = [(-47, 72), (-38, 69), (-20, 58), (6, 54), (30, 66), (48, 84), (60, 98)]
def heeled(top, h, arch, z0=.013, z1=.092, out=1.0, lug=0.):                 # 带跟的底：后跟和前掌着地，中间腰窝抬起
    def f(z): b = h - arch * ss(z0, z0 + .003, z) * ss(z1, z1 - .03, z) - lug; return top + [(out + .1, -.35 * b), (out, -b + 3), (out - .3, -b + .8), (out - 1.1, -b), (-3, -b)]
    return f


def maryjane():
    # 玛丽珍鞋：圆头漆皮，浅圆口，脚背一条细带加小方扣，矮粗跟
    PP, U = low_cut("maryjane", *SLIM, -48, 194, 6, [(60, 98), (84, 80), (110, 63), (134, 52), (150, 46), (162, 41)], LAST, [(-48, 59), (-38, 58), (-20, 50), (10, 43), (40, 40), (62, 43), (82, 48), (102, 46), (122, 42)], 122, 38, 52, 2.0, lambda U: [lambda D: D["te"]], dome=36, rise=.60, reach=.60, bulge=1.0, lean=2.5, toe_r=56, toe_p=2.3)
    half = np.full(100, 6.6); sh = across(74, (-29.5, 71), (40, 64), half, 1.3, 20.); strap("maryjane", "strap", *sh, half, 1.9); buckle("maryjane", sh, half, .70, 8.0, 5.8, 2.6, 1.0)
    under_sole("maryjane", "block", PP, heeled([(-2.5, 6.0), (.2, 6.3), (1.4, 5.6), (1.8, 4.2), (1.7, 2.0), (1.0, 1.2)], 21, 13), spring=(8, 1))


def ballet():
    # 芭蕾鞋：软羊皮，黑色小圆头拼色，鞋口包边、正中一个细蝴蝶结
    PP, U = low_cut("ballet", *SLIM, -47, 193, 6, [(60, 98), (84, 82), (110, 67), (134, 55.5), (150, 48.5), (163, 40.5)], LAST, [(-47, 55), (-38, 54), (-20, 46), (10, 39), (40, 35), (64, 38), (84, 41), (106, 40), (134, 36)], 134, 41, 62, 1.6, lambda U: [lambda D: D["te"], lambda D: D["z"] - 160 - .004 * (D["x"] - 6) ** 2], room=1.3, flex=.97, dome=33, rise=.54, reach=.63, bulge=.5, lean=2.5, toe_r=56, toe_p=2.2)
    p, n = U.find(np.array([137.]), np.array([0.])); p, n = p[0], n[0]; f = np.cross([1., 0, 0], n); f *= np.sign(f[2]); f /= np.linalg.norm(f); at = lambda q: p + n * 1.1 + np.outer(q[:, 0], [1., 0, 0]) + np.outer(q[:, 1], f) + np.outer(q[:, 2], n)
    for s in (-1, 1):
        q = smooth_curve([(0, 0, 1.2), (s * 5, -3.2, 2.0), (s * 11.5, -4.6, 1.8), (s * 14.5, -1.5, .8), (s * 11, 1.6, .5), (s * 5, .9, .8), (0, 0, .9)], 60); tube("ballet", "cord", at(q) * M, 1.0 * M, .9 * M, np.tile(n, (60, 1)))
        q = smooth_curve([(0, 0, 1.0), (s * 3, 4.5, .7), (s * 5.5, 10.5, .2), (s * 8, 15, .1)], 40); w = at(q); c, m = U.find(w[:, 2], w[:, 0] - U.cx(w[:, 2])); tube("ballet", "cord", (c + m * np.linspace(2.0, 1.0, 40)[:, None]) * M, 1.0 * M, .9 * M, m)
    q = np.column_stack([np.linspace(-2.2, 2.2, 12), np.zeros(12), 1.6 - .12 * np.linspace(-2.2, 2.2, 12) ** 2]); tube("ballet", "cord", at(q) * M, 2.0 * M, 1.7 * M, np.tile(n, (12, 1)))
    under_sole("ballet", "stack", PP, heeled([(-2.5, 1.6), (-.6, 1.9), (.2, 1.0), (.4, -.8), (.6, -1.4)], 9, 4.5, .012, .080, .7), spring=(5, 1))


def loafer():
    # 乐福鞋：鞋舌盖住脚背，横一条开了口的皮带，鞋头一圈手缝的围边，厚齿底
    U_cx = lambda z: np.interp(z, [60, 100, 160, 198], [1.5, 4., 6.5, 6.]); bar = lambda d: 96 - .0012 * d ** 2                       # 横带的前后位置：两侧略往后
    apron = lambda D: 25 * (1 - ((np.abs(D["x"] - U_cx(D["z"])) / np.interp(D["z"], [70, 105, 140], [21, 23, 25.5])) ** 2.6 + (np.clip(D["z"] - 116, 0, None) / 51) ** 2.6) ** (1 / 2.6))
    PP, U = low_cut("loafer", ((-48, -29), (-10, -31.5), (40, -28), (100, -34), (138, -34.5), (198, -29)), ((-48, 29), (-10, 32.5), (40, 36), (88, 45), (128, 49), (198, 41)), -49, 198, 6, [(56, 103), (76, 90), (92, 79), (112, 66), (136, 53), (150, 47), (164, 41)], [(-49, 72), (-38, 70), (-20, 59), (6, 55), (28, 66), (46, 88), (56, 103)], [(-49, 61), (-38, 60), (-18, 52), (8, 47), (28, 52), (48, 66), (62, 80), (72, 90)], 71, 25, 22, 2.6,
        lambda U: [lambda D: D["te"], apron, lambda D: 0 * D["z"] - 12, lambda D: 0 * D["z"] - 12, lambda D: -16 - D["z"] - .18 * (D["y"] - 30)], relief=lambda D: 1.0 * np.exp(-(apron(D) / 2.4) ** 2), squar=3., dome=36, rise=.60, reach=.60, bulge=1.2, lean=3, toe_r=54, toe_p=2.3)
    under_sole("loafer", "block", PP, heeled([(-2.5, 6.6), (.6, 6.9), (2.4, 6.5), (3.1, 5.6), (3.1, 3.6), (2.4, 2.6), (1.7, 2.2)], 22, 14, .013, .088, 1.8), spring=(9, 2), notch=lambda u, z: 2.2 * ss(.16, .30, np.abs((u / 11) % 1 - .5)))
    d = np.linspace(-1, 1, 90); u = np.linspace(-9.5, 9.5, 15); side = [(lambda q: q[np.argmin(np.abs(U.find(np.full(80, bar(q[40])), q)[0][:, 1] - 7.5))])(np.linspace(20, 92, 80) * s) for s in (-1, 1)]; d = np.where(d < 0, -d * side[0], d * side[1])       # 从一侧沿条绷到另一侧
    S, N = (np.stack(a) for a in zip(*[U.find(bar(d) + v, d) for v in u])); S = np.stack([gaussian_filter1d(gaussian_filter1d(S[..., k], 1.5, axis=0, mode="nearest"), 2.5, axis=1, mode="nearest") for k in range(3)], -1); N = grid_normals(S, closed=False); N *= np.sign((N * [0, 1, 0]).sum()); strap("loafer", "strap", S + N * 1.0, N, 9.5, 1.5)


DOCS = (((-51, -30), (-10, -32.5), (40, -30), (100, -35), (138, -35.5), (199, -30)), ((-51, 30), (-10, 33.5), (40, 38), (88, 46), (128, 50), (199, 42)))
def docs():
    # 马丁靴：八孔系带，圆头，黄色沿条车线，厚气垫底，靴口后面一条提带
    PP = plan(pline(*DOCS[0]), pline(*DOCS[1]), -51, 199, 6, toe_r=54, toe_p=2.3, heel_r=37); L, n, _, mid = PP; shoes["docs"] = []
    U = LaceBoot(L, mid, [(199, 2), (200.5, 13), (197, 27), (187, 39), (168, 48), (146, 55), (122, 63), (102, 73), (87, 85), (75, 98), (65, 112), (57, 127), (52, 143), (50, 160)], [(-51, 2), (-53, 28), (-50, 60), (-46, 100), (-46, 160)], (41, 50, -46), taper=.20); U.fit(away, 3.4); c = U.coords()
    U.displace(1.6 * np.exp(-((c["te"] - 6) / 5) ** 2) + .9 * np.exp(-((c["y"] - 92) / 13) ** 2) * np.sin(c["y"] / 4.6 + .8 * np.sin(2 * np.arctan2(c["x"], c["z"]))) * ss(30, 60, np.hypot(c["fd"], 0)) )
    w = pline((0, 10.5), (60, 9.5), (110, 7.5)); g = pline((4, 74), (18, 80), (34, 94), (48, 112), (60, 122)); end = 116.; h2 = pline((4, 12), (30, 6), (60, -8), (90, -20), (165, -26))
    make("docs", "bootleg", U, [lambda D: D["te"], lambda D: g(D["y"]) - D["z"], lambda D: np.minimum(w(D["q"]) - D["fd"], end - D["q"]), lambda D: np.minimum(w(D["q"]) + 13.5 - D["fd"], end + 9 - D["q"]), lambda D: h2(D["y"]) - D["z"], lambda D: np.minimum(8.5 - np.abs(D["x"] - 1), -30 - D["z"])], 3.0)
    U.zc = 0; lace_up("docs", U, [9, 23.5, 38, 52.5, 67, 81, 95, 108], w, 2.5, eyelet=2.3, tongue=(12, 1.8), slant=2.6, sink=3.0, clear=-20)
    under_sole("docs", "lug", PP, heeled([(-2.5, 9.6), (.8, 9.9), (3.0, 9.4), (3.7, 8.4), (3.7, 5.8), (3.0, 4.8), (2.4, 4.2), (2.9, 3.4)], 24, 11, .012, .088, 2.4), spring=(9, 2), notch=lambda u, z: 3.0 * ss(.14, .26, np.abs((u / 12) % 1 - .5)))
    ribbon("docs", "tab", [(heelz(U, 128) - .8, 128), (heelz(U, 140) - 1.2, 140), (heelz(U, 152) - 2.5, 152), (heelz(U, 159) - 5.5, 166), (heelz(U, 159) - 2, 176), (heelz(U, 159) + 3.5, 172), (heelz(U, 159) + 4.8, 160), (heelz(U, 159) + 4.8, 148)], 6.5, .9); hides["docs"] = lambda x, y, z: 146 * M - y


def chelsea():
    # 切尔西靴：没有鞋带，两侧各一片松紧，靴口前后有提带
    PP = plan(pline(*DOCS[0]), pline(*DOCS[1]), -51, 198, 6, toe_r=58, toe_p=2.15, heel_r=37); L, n, _, mid = PP; shoes["chelsea"] = []
    U = Boot(L, mid, [(198, 2), (199, 12), (195, 25), (184, 36), (165, 45), (143, 52), (120, 60), (99, 70), (83, 82), (70, 95), (61, 109), (55, 123), (51, 137), (50, 146)], [(-51, 2), (-53, 28), (-49, 60), (-45, 100), (-45, 146)], (39, 50, -45), taper=.22); U.fit(away, 3.2); c = U.coords(); U.displace(.8 * np.exp(-((c["y"] - 88) / 12) ** 2) * np.sin(c["y"] / 4.8 + np.sin(2 * np.arctan2(c["x"], c["z"]))) * ss(25, 60, c["z"]))
    gore = shape((-15, 160), (-14, 128), (-9, 98), (1, 78), (9, 76), (18, 88), (25, 112), (28, 138), (29, 160)); g = pline((4, 40), (30, 36), (76, 7)); make("chelsea", "bootleg", U, [lambda D: D["te"], lambda D: g(D["y"]) - D["z"], lambda D: 0 * D["z"] - 12, gore], 2.8)
    under_sole("chelsea", "lug", PP, heeled([(-2.5, 7.4), (.6, 7.7), (2.6, 7.2), (3.2, 6.2), (3.2, 4.0), (2.4, 3.0), (1.8, 2.4)], 22, 12, .012, .088, 0.), spring=(9, 2))
    f = lambda y: np.interp(y, U.S[:, FC // 2, 1], U.S[:, FC // 2, 2])
    ribbon("chelsea", "tab", [(heelz(U, 118) - .8, 118), (heelz(U, 130) - 1.2, 130), (heelz(U, 140) - 2.2, 140), (heelz(U, 145) - 5, 153), (heelz(U, 145) - 2, 162), (heelz(U, 145) + 3.2, 158), (heelz(U, 145) + 4.6, 146), (heelz(U, 145) + 4.6, 136)], 7, .9); hides["chelsea"] = lambda x, y, z: 133 * M - y

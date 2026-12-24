"""上衣、裤装、手套、项链的网格：在人体表面上按领口、袖口、下摆的曲线裁片，往外放出松量，再补上布边厚度。
用法: python scripts/build_outfit.py     （先运行 build_legs.py；依赖 numpy + scipy）
"""
import gzip, json, os
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import gaussian_filter1d, map_coordinates
from scipy.sparse import coo_matrix, csr_matrix
from scipy.spatial import cKDTree
from body_lib import OUT, Pack, Source, normals, occlusion, smooth, subdivide, top4

S = Source(); B = S.bones + ["shank.L", "shank.R"]; ix = B.index; n0 = len(S.P); nb = len(B)
F0, T0 = S.mesh("body"); F, M = subdivide(F0, n0); P = M @ S.P; N = normals(P, F); W = np.zeros((len(P), nb)); W[:, :len(S.bones)] = np.clip(M @ S.W, 0, 1)
TT, Mt = subdivide(T0, len(S.vt), linear=True); vt = Mt @ S.vt
tri_all = np.concatenate([F[:, [0, 1, 2]], F[:, [0, 2, 3]]]); uvt_all = np.concatenate([TT[:, [0, 1, 2]], TT[:, [0, 2, 3]]])
ARM = ("upperarm", "lowerarm", "wrist", "metacarpal", "finger"); col = lambda names: W[:, [i for i, b in enumerate(B) if any(k in b for k in names)]].sum(1)
arm, legw = col(ARM), col(("upperleg",)); sideS = np.where(P[:, 0] > 0, "L", "R")

# 沿手臂的弧长 sl（肩关节为 0，肘约 .24，腕约 .47）与绕臂的参考系
AXIS = {}
for s in "LR":
    a, b, c, d = S.heads[ix("upperarm01." + s)], S.heads[ix("lowerarm01." + s)], S.heads[ix("wrist." + s)], S.heads[ix("finger3-1." + s)]; AXIS[s] = np.array([a, b, c, d])
sl = np.full(len(P), -1.); rad = np.zeros(len(P))
for s, sg in (("L", 1), ("R", -1)):
    A = AXIS[s]; cum = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(A, axis=0), axis=1))]); m = np.nonzero(P[:, 0] * sg > 0)[0]; best = np.full(len(m), 9.); val = np.zeros(len(m))
    for k in range(3):
        u = A[k + 1] - A[k]; L = np.linalg.norm(u); u /= L; t = (P[m] - A[k]) @ u; tc = np.clip(t, -.3 if k == 0 else 0, 9 if k == 2 else L); d = np.linalg.norm(P[m] - A[k] - tc[:, None] * u, axis=1); g = d < best; best[g] = d[g]; val[g] = cum[k] + tc[g]
    sl[m] = val; rad[m] = best
ELBOW, WRIST = (np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(AXIS["L"], axis=0), axis=1))])[[1, 2]]); print("肘", ELBOW.round(3), "腕", WRIST.round(3))
slA = np.where(arm > .12, sl, -.05)
hole = .02 + .30 * (P[:, 1] - 1.30) - (np.abs(P[:, 0]) - .148)                       # 袖窿线：>0 在躯干一侧
tree = cKDTree(P); fine = np.nonzero(np.abs(N).sum(1) > .1)[0]


# ---------------------------------------------------------------- 衣服撑在“人台”上：抹掉体表细节，胸前架平，胸以下自然垂落
def dressform():
    A = coo_matrix((np.ones(len(F) * 4), (F.ravel(), np.roll(F, -1, 1).ravel())), (len(P),) * 2).tocsr(); A = A + A.T; A.data[:] = 1; A = csr_matrix((1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1), (np.arange(len(P)),) * 2), (len(P),) * 2) @ A
    m = (smooth(1.08, 1.15, P[:, 1]) * smooth(1.40, 1.33, P[:, 1]) * smooth(.02, .06, P[:, 2]) * smooth(.17, .14, np.abs(P[:, 0])) * (1 - smooth(.1, .5, arm)))[:, None]; Q = P.copy()
    for _ in range(90): Q = Q + (A @ Q - Q) * m * .8
    return Q


FORM = dressform(); ZC, YS, TH = .018, np.arange(.98, 1.44, .005), np.linspace(-np.pi, np.pi, 181)[:-1]
_t = np.nonzero((arm < .35) & (P[:, 1] > .96) & (P[:, 1] < 1.46) & (np.abs(N).sum(1) > .1))[0]; _q = P[_t]; _a, _r = np.arctan2(_q[:, 0], _q[:, 2] - ZC), np.hypot(_q[:, 0], _q[:, 2] - ZC)
_k = cKDTree(np.c_[np.concatenate([_a, _a + 2 * np.pi, _a - 2 * np.pi]) * .13, np.tile(_q[:, 1], 3)]); _d, _j = _k.query(np.stack(np.meshgrid(YS, TH, indexing="ij"), -1)[..., ::-1] * [.13, 1], k=6); _w = 1 / (_d + .002) ** 2; R0 = (np.tile(_r, 3)[_j] * _w).sum(-1) / _w.sum(-1)
HULL = R0.copy()
for i in range(len(YS)):                                                             # 每个高度取水平截面的凸包：布从最高处直接跨过去
    from scipy.spatial import ConvexHull
    pt = np.c_[np.sin(TH) * R0[i], np.cos(TH) * R0[i]]; h = pt[ConvexHull(pt).vertices]; e = np.roll(h, -1, 0) - h; dirs_ = np.c_[np.sin(TH), np.cos(TH)]; den = dirs_[:, None, 0] * e[None, :, 1] - dirs_[:, None, 1] * e[None, :, 0]; t = (h[None, :, 0] * e[None, :, 1] - h[None, :, 1] * e[None, :, 0]) / np.where(np.abs(den) < 1e-9, 1e-9, den); u = np.where(np.abs(e[None, :, 0]) > np.abs(e[None, :, 1]), (t * dirs_[:, None, 0] - h[None, :, 0]) / np.where(np.abs(e[None, :, 0]) < 1e-12, 1e-12, e[None, :, 0]), (t * dirs_[:, None, 1] - h[None, :, 1]) / np.where(np.abs(e[None, :, 1]) < 1e-12, 1e-12, e[None, :, 1])); ok = (t > 0) & (u > -1e-6) & (u < 1 + 1e-6); HULL[i] = np.where(ok, t, 0).max(1)
def hang(R, top_=1.36, low=1.03):
    """竖直方向也架平：肩到胸、胸到腰各拉成一条直线，胸点附近再磨圆"""
    from scipy.ndimage import gaussian_filter1d
    Q = R.copy(); m = np.nonzero((YS >= low) & (YS <= top_))[0]
    for j in range(R.shape[1]):
        p = [(YS[i], R[i, j]) for i in m]; up = []
        for q in p:
            while len(up) > 1 and (up[-1][0] - up[-2][0]) * (q[1] - up[-2][1]) - (up[-1][1] - up[-2][1]) * (q[0] - up[-2][0]) >= 0: up.pop()
            up.append(q)
        Q[m, j] = np.interp(YS[m], *zip(*up))
    G = gaussian_filter1d(gaussian_filter1d(Q, 6, axis=0, mode="nearest"), 5, axis=1, mode="wrap")
    from scipy.ndimage import grey_dilation, gaussian_filter
    short = grey_dilation(np.clip(R - .003 - G, 0, None), size=(13, 15), mode=("nearest", "wrap")); return G + gaussian_filter(short, (4, 5), mode=("nearest", "wrap"))      # 整片往外让，保证罩得住，又不把局部形状印出来


DROP = hang(HULL)


def on_form(k):
    """k：0 贴着人台 1 完全垂落"""
    from scipy.ndimage import gaussian_filter
    G = R0 * (1 - k) + DROP * k; G = gaussian_filter(np.concatenate([G[:, -12:], G, G[:, :12]], 1), (1.6, 2.4))[:, 12:-12]; a, rr = np.arctan2(FORM[:, 0], FORM[:, 2] - ZC), np.hypot(FORM[:, 0], FORM[:, 2] - ZC); gi = [(np.clip(FORM[:, 1], .98, 1.435) - .98) / .005, (a + np.pi) / (2 * np.pi) * 180]
    W0 = rr; W1 = map_coordinates(np.c_[G, G[:, :1]], gi, order=1); f = np.clip(W1 / np.maximum(W0, 1e-4), .6, 1.9); m = smooth(.35, .04, arm) * smooth(1.41, 1.34, P[:, 1]) * smooth(.94, 1.0, P[:, 1]); f = 1 + (f - 1) * m; Q = FORM.copy(); Q[:, 0] *= f; Q[:, 2] = ZC + (Q[:, 2] - ZC) * f; return Q


INNER = on_form(1.); INNER = INNER - normals(INNER, F) * .005                          # 遮蔽计算用的身体：缩进衣服里面


def clip(tri, phi, uvt=None):
    """只留 phi>0 的部分，边界落在 phi=0 的曲线上。返回 (三角形, 插值矩阵)"""
    phi = np.where(np.abs(phi) < .0009, .0009, phi); s = phi > 0; k = s[tri].sum(1); keep = tri[k == 3]; new, idx = [], {}
    n = len(phi)
    def cut(a, b):
        key = (a, b) if a < b else (b, a)
        if key not in idx: idx[key] = n + len(new); t = phi[key[0]] / (phi[key[0]] - phi[key[1]]); new.append((key[0], key[1], min(max(t, 0), 1)))
        return idx[key]
    out = []
    for t in tri[(k == 1) | (k == 2)]:
        for r in range(3):
            a, b, c = np.roll(t, -r)
            if s[a] and not s[b] and not s[c]: out.append((a, cut(a, b), cut(a, c))); break
            if s[a] and s[b] and not s[c]: d, e = cut(b, c), cut(a, c); out += [(a, b, d), (a, d, e)]; break
    T = np.concatenate([keep, np.array(out, int).reshape(-1, 3)]); new = np.array(new).reshape(-1, 3); q = len(new); r = np.arange(q)
    C = csr_matrix((np.concatenate([np.ones(n), 1 - new[:, 2], new[:, 2]]), (np.concatenate([np.arange(n), n + r, n + r]), np.concatenate([np.arange(n), new[:, 0], new[:, 1]]).astype(int))), (n + q, n))
    ids, inv = np.unique(T, return_inverse=True); return inv.reshape(-1, 3), C[ids]


def tnormals(X, T):
    n = np.zeros_like(X); k = np.cross(X[T[:, 1]] - X[T[:, 0]], X[T[:, 2]] - X[T[:, 0]])
    for i in range(3): np.add.at(n, T[:, i], k)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def laplace(T, n):
    e = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]); e = np.concatenate([e, e[:, ::-1]]); A = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)).tocsr(); A.data[:] = 1
    return csr_matrix((1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1), (np.arange(n), np.arange(n))), (n, n)) @ A


def rim(T):
    e = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]); k = e.min(1) * 10 ** 7 + e.max(1); _, i, c = np.unique(k, return_index=True, return_counts=True); return e[i[c == 1]]


def loosen(X, T, base, bn, gap, rounds, lam=.6, pin=None):
    """反复抹平再推回离身体 gap 以外：布料会架在凹处上，不会贴进去"""
    A = laplace(T, len(X)); e = rim(T); bd = np.unique(e); fix = np.zeros(len(X), bool); fix[bd] = True
    be = np.concatenate([e, e[:, ::-1]]); Ab = coo_matrix((np.ones(len(be)) * .5, (be[:, 0], be[:, 1])), (len(X), len(X))).tocsr()
    for _ in range(rounds):
        Y = A @ X; Y[bd] = (Ab @ X)[bd]; X = X + (Y - X) * lam; d = ((X - base) * bn).sum(1); X = X + bn * np.clip(gap - d, 0, None)[:, None]
        if pin is not None: X = pin(X)
    return X


WAIST = np.array([.1300, .0900]); WC = .008                                         # 裙腰内侧的椭圆（见 skirt.js）


def tuck(X, y0=1.035, y1=1.085, a=None):
    """下摆塞进裙腰：越往下越收进腰带椭圆里"""
    q = X.copy(); r = np.hypot(q[:, 0] / WAIST[0], (q[:, 2] - WC) / WAIST[1]); lim = 1 + 1.6 * smooth(y0, y1 + .05, q[:, 1]); k = np.where(r > lim, lim / r, 1.); k = np.where(a > .25, 1., k) if a is not None else k; q[:, 0] *= k; q[:, 2] = WC + (q[:, 2] - WC) * k; return q


pk, info = Pack(), {}


def export(name, X, T, w, coat, edge, part, thick=.0012, extra=None, ao=True, hem_in=True, uv=None):
    Nn = tnormals(X, T); Nn = Nn + 2 * (laplace(T, len(X)) @ Nn); Nn /= np.linalg.norm(Nn, axis=1, keepdims=True) + 1e-9; a = np.ones(len(X))
    if ao: a = occlusion(X, Nn, np.concatenate([X, INNER]), np.concatenate([np.c_[T, T[:, 2]], F + len(X)]), dirs=90, res=.003, bias=.006)
    e = rim(T); hemN = np.zeros(len(X))
    if hem_in:                                                                      # 布边：往里折出厚度
        b, inv = np.unique(e, return_inverse=True); inv = inv.reshape(-1, 2); m = len(X); mean = np.zeros_like(X); In = X[b] - Nn[b] * thick * 2
        X2 = np.concatenate([X, X[b], In]); T = np.concatenate([T, np.stack([e[:, 1], e[:, 0], m + len(b) + inv[:, 0]], 1), np.stack([e[:, 1], m + len(b) + inv[:, 0], m + len(b) + inv[:, 1]], 1)])
        T[-2 * len(e):][T[-2 * len(e):] < m] += 0; g = lambda q: np.concatenate([q, q[b], q[b]]); X = X2; w, edge, part, a, hemN = g(w), g(edge), g(part), g(a), g(hemN); a[-len(b):] *= .55; Nn = np.concatenate([Nn, Nn[b], -Nn[b]]);
        if uv is not None: uv = g(uv)
    i4, w4 = top4(w); pk.add(name + ":pos", X, "f"); pk.add(name + ":nrm", np.round(Nn * 32767), "h"); pk.add(name + ":bone", i4, "B"); pk.add(name + ":weight", w4, "B"); pk.add(name + ":ao", np.clip(a, 0, 1) * 255, "B")
    pk.add(name + ":edge", edge, "f"); pk.add(name + ":part", part, "B"); pk.add(name + ":index", T, "I")
    if uv is not None: pk.add(name + ":uv", uv, "f")
    info[name] = extra or {}; print(name, len(X), "点", len(T), "面")


BIG = 9.
frontness = smooth(-.03, .05, P[:, 2])                                               # 0 背面 1 正面


def neck_curve(front, back, width, power=2.):
    """领口高度随 |x| 变化：中间低、到肩线处抬高到肩上"""
    x = np.abs(P[:, 0]) / width; low = np.where(P[:, 2] > .012, front, back); slope = (1.50 - low) * power * np.clip(x, 0, 1.6) ** (power - 1) / width
    return (low + (1.50 - low) * np.clip(x, 0, 1.6) ** power - P[:, 1]) / np.sqrt(1 + slope ** 2)                    # 除以坡度，近似成到曲线的真实距离


def top(name, neck, sleeve, gap, rounds, drape, hem=1.012, slack=None, cuff_gap=None, coat=0, armhole=None, open_=None, thick=.0012, tucked=True, collar=None, title=""):
    phi_neck, phi_hem = neck, P[:, 1] - hem; phi = np.minimum(phi_neck, phi_hem); lim = [phi_neck, phi_hem]
    cuffs = (sleeve - slA) if sleeve else armhole; phi = np.minimum(phi, cuffs); lim.append(cuffs)
    if open_ is not None: phi = np.minimum(phi, open_); lim.append(open_)
    if sleeve: phi = np.where(arm > .12, np.where(sl > -.02, np.minimum(cuffs, np.maximum(phi_neck, .001)), phi), phi)
    E0 = lambda C: np.min([C @ np.clip(q, -1, 1) for q in lim], 0)
    usable = (legw < .9) & (P[:, 1] < 1.52); tri = tri_all[usable[tri_all].all(1)]; T, C = clip(tri, phi)
    form = on_form(drape); base = C @ form; bn = C @ normals(form, F); bn /= np.linalg.norm(bn, axis=1, keepdims=True) + 1e-9; w = C @ W; a = C @ arm; flat = (smooth(1.14, 1.08, base[:, 1]) * (a < .3))[:, None]; bn = bn * (1 - flat * [0, 1, 0]); bn /= np.linalg.norm(bn, axis=1, keepdims=True) + 1e-9; s = C @ slA; g = gap(base, s, a) if callable(gap) else np.full(len(base), gap)
    X = base + bn * g[:, None]; pin = (lambda q: tuck(q, a=a)) if tucked else None; X = loosen(X, T, base, bn, g, rounds, pin=pin)
    if slack: X = slack(X, base, s, a); X = pin(X) if pin else X
    for _ in range(3):                                                              # 露在外面的皮肤附近，按真实体表再让开一点，布边才不会陷进肉里
        d, j = skin_tree.query(X); h = ((X - SKIN[j]) * SKIN_N[j]).sum(1); X = X + SKIN_N[j] * (np.clip(.0032 + .008 * coat - h, 0, .02) * (d < .02) * smooth(.026, .008, E0(C)))[:, None]; X = X + (laplace(T, len(X)) @ X - X) * (.35 * (d < .02) * (E0(C) > .004))[:, None]
    r = smooth(1.13, 1.05, X[:, 1]) * (a < .3); w = w * (1 - r)[:, None]; w[:, 0] += r                                      # 腰线以下跟骨盆走，不从裙腰里滑出来
    E = np.stack([C @ np.clip(q, -1, 1) for q in lim[:4]] + [np.full(len(X), BIG)] * (4 - len(lim)), 1); part = np.where((C @ hole > 0) | (a < .2), 0, np.where(X[:, 0] > 0, 1, 2)) if sleeve else np.zeros(len(X), int)
    d, j = cKDTree(X).query(SKIN); pk.add(name + ":cover", (d < .034) * np.clip(E.min(1)[j] / .012, 0, 1) * 255, "B")                     # 衣服盖住的皮肤不画：存离布边的距离，着色器在 6 毫米处切开
    export(name, X, T, w, coat, E, part, thick, {"title": title, "sleeve": sleeve or 0, "coat": coat}); return X, T, w, C, base, bn


NECK_Z = .000; neck_line = lambda a: 1.432 - .052 * (.5 + .5 * np.cos(a)) ** 3; NECK_A = np.arctan2(P[:, 0], P[:, 2] - NECK_Z)
body_toc = json.load(open(os.path.join(OUT, "body.json")))["parts"]["pos"]; SKIN = np.frombuffer(gzip.open(os.path.join(OUT, "body.bin.gz")).read(), np.float32, body_toc[1], body_toc[0]).reshape(-1, 3); SKIN_N = N[tree.query(SKIN)[1]]; skin_tree = cKDTree(SKIN)
sleeve_u = lambda s: smooth(.02, .10, s)
# —— 背心（最里层，也可单穿）：宽肩带、圆领
top("tank", neck_curve(1.283, 1.318, .098, 3.), None, lambda b, s, a: np.full(len(b), .0032), 12, .75, armhole=np.minimum(PchipInterpolator([.9, 1.195, 1.225, 1.27, 1.33, 1.40, 1.5], [.30, .27, .162, .133, .120, .113, .110])(np.clip(P[:, 1], .9, 1.5)) - np.abs(P[:, 0]), (.30 - arm) * .10), title="背心")
# —— T 恤：圆领短袖，袖口微张
top("tee", neck_curve(1.358, 1.408, .086, 2.), .150, lambda b, s, a: .0055 + .0045 * smooth(1.20, 1.10, b[:, 1]) * (a < .3) + .010 * smooth(.04, .13, s) * (a > .3), 20, .80, title="T恤")
# —— 毛衣：半高领、长袖、落肩，袖子在腕上堆一点
def puff(X, b, s, a):
    k = (a > .5) * smooth(WRIST - .10, WRIST - .035, s) * smooth(WRIST + .012, WRIST - .018, s); d = X - b; d /= np.linalg.norm(d, axis=1, keepdims=True) + 1e-9; return X + d * (k * .007)[:, None]
top("knit", 1.452 - .012 * frontness - P[:, 1], WRIST + .006, lambda b, s, a: np.where(b[:, 1] > 1.395, .0060, .0070 + .0085 * smooth(1.30, 1.12, b[:, 1]) * (a < .3)) + .0075 * smooth(.08, .22, s) * smooth(WRIST, WRIST - .05, s) * (a > .3), 26, .95, slack=puff, thick=.0022, title="毛衣")
# —— 衬衫：翻领、门襟、袖克夫
X, T, w, C, base, bn = top("shirt", neck_line(NECK_A) + .004 - P[:, 1], WRIST - .004, lambda b, s, a: .0045 + .0062 * smooth(1.26, 1.12, b[:, 1]) * (a < .3) + .0080 * smooth(.08, .22, s) * smooth(WRIST - .012, WRIST - .06, s) * (a > .3), 24, .90, slack=puff, title="衬衫")
# —— 开衫：前开襟，外层，短款盖住裙腰
top("cardigan", neck_line(NECK_A) - .004 - P[:, 1], WRIST - .012, lambda b, s, a: .0170 + .0070 * smooth(1.26, 1.10, b[:, 1]) * (a < .3) + .0055 * sleeve_u(s) * smooth(WRIST, WRIST - .06, s) * (a > .3), 30, 1.0, hem=1.000, coat=1, open_=np.where(P[:, 2] > .02, np.abs(P[:, 0]) - .020 - .034 * smooth(1.10, 1.40, P[:, 1]), .3), tucked=False, thick=.0024, title="针织开衫")


# ---------------------------------------------------------------- 衬衫领：沿领口一圈立起来，再翻折下来，贴着肩颈
def collar():
    from scipy.ndimage import gaussian_filter1d
    n = 144; nk = np.nonzero((P[:, 1] > 1.33) & (P[:, 1] < 1.50) & (arm < .2) & (np.abs(P[:, 0]) < .115) & (np.abs(N).sum(1) > .1))[0]; az = np.arctan2(P[nk, 0], P[nk, 2] - NECK_Z); kd = cKDTree(np.c_[np.concatenate([az, az + 2 * np.pi, az - 2 * np.pi]) * .07, np.tile(P[nk, 1], 3)]); rr = np.tile(np.hypot(P[nk, 0], P[nk, 2] - NECK_Z), 3)
    def surf(t, y): d, j = kd.query(np.c_[t * .07, y], k=8); w = 1 / (d + .002); return (rr[j] * w).sum(1) / w.sum(1)
    def ring(front, dy, off, rmin=None):
        t = np.linspace(front, 2 * np.pi - front, n); a = np.arctan2(np.sin(t), np.cos(t)); y = neck_line(a) + dy(a); r = surf(a, y) + off; r = r if rmin is None else np.maximum(r, rmin); r = gaussian_filter1d(r, 4, mode="nearest"); return np.stack([np.sin(a) * r, gaussian_filter1d(y, 2, mode="nearest"), NECK_Z + np.cos(a) * r], 1), r
    rows = []; back = lambda a: smooth(.35, 1.4, np.abs(a)); pt = lambda a: np.exp(-((np.abs(a) - .42) / .30) ** 2)
    for h in np.linspace(-.004, .024, 6): q, r = ring(.055, lambda a: h * (.55 + .45 * back(a)) + 0 * a, .0050 + .05 * max(h, 0)); rows.append(q)
    top_r = r
    for k in np.linspace(0, 1, 12): q, r = ring(.055 + .16 * k, lambda a: .024 * (.55 + .45 * back(a)) + .0035 * np.sin(np.pi * min(k * 3, 1)) - k * (.040 + .022 * pt(a) + .002 * back(a)), .0158, top_r + .0035 * min(k * 5, 1)); rows.append(q)
    G = np.stack(rows); m = len(G); i, j = np.meshgrid(np.arange(m - 1), np.arange(n - 1), indexing="ij"); a = (i * n + j).ravel(); T = np.concatenate([np.stack([a, a + 1, a + n], 1), np.stack([a + 1, a + n + 1, a + n], 1)]); V = G.reshape(-1, 3)
    nn = tnormals(V, T); mid = len(V) - n // 2                                       # 外翻的一面朝外
    if (nn[mid] @ (V[mid] - [0, V[mid, 1], NECK_Z])) < 0: T = T[:, ::-1]
    _, q = tree_b.query(V); export("collar", V, T, W[fine[q]], 0, np.full((len(V), 4), BIG), np.zeros(len(V), int), .0008, {"title": "领"})


tree_b = cKDTree(P[fine]); collar()

# ---------------------------------------------------------------- 裤装：骨盆用人体，大腿往下贴到腿部网格上
meta = json.load(open(os.path.join(OUT, "meta.json"))); R_, C_ = meta["leg"]["rows"], meta["leg"]["cols"]; LEG = np.fromfile(os.path.join(OUT, "leg_pos.bin"), np.float32).reshape(2, R_, C_, 3).astype(float); cut = int(R_ * .80); LEG = LEG[:, :cut]
cy = LEG[..., 1].mean(2); cen = LEG.mean(2)


def on_leg(k, y, ang, off, hang=0.):
    r = np.interp(-y, -cy[k], np.arange(cut)); L = LEG[k]; c = np.stack([np.interp(r, np.arange(cut), cen[k][:, i]) for i in range(3)], 1); a0 = np.arctan2(L[:, :, 0] - cen[k][:, None, 0], L[:, :, 2] - cen[k][:, None, 2]); rr = np.hypot(L[:, :, 0] - cen[k][:, None, 0], L[:, :, 2] - cen[k][:, None, 2])
    tab = np.empty((cut, 128)); g = np.linspace(-np.pi, np.pi, 128, endpoint=False)
    for i in range(0, cut): o = np.argsort(a0[i]); tab[i] = np.interp(g, a0[i][o], rr[i][o], period=2 * np.pi)
    if hang:                                                                        # 直筒：小腿以下不跟着脚踝收细
        for i in range(1, cut): tab[i] = np.maximum(tab[i], tab[i - 1] - (cy[k][i - 1] - cy[k][i]) * (hang if cy[k][i] < .60 else 9))
    R = map_coordinates(np.c_[tab, tab[:, :1]], [r, (np.mod(ang + np.pi, 2 * np.pi)) / (2 * np.pi) * 128], order=1) + off; return np.stack([c[:, 0] + np.sin(ang) * R, y, c[:, 2] + np.cos(ang) * R], 1)


def bottoms(name, hem, gap, flare, rounds, title, hang=0.):
    """hem 裤脚高度；gap 臀部松量；flare(y) 裤管离腿的距离"""
    calf = W[:, ix("upperleg01.L")] + W[:, ix("upperleg01.R")]; use = (P[:, 1] < 1.10) & (arm < .1) & (P[:, 1] > .10); X0 = P.copy(); lg = np.nonzero(use & (P[:, 1] < .93) & (np.abs(N).sum(1) > .1))[0]
    ank = P[(P[:, 1] < .12), 1].mean() if False else .085
    for k, sg in ((0, -1), (1, 1)):
        m = lg[P[lg, 0] * sg > 0]; g = np.arange(.09, .95, .01); cg = []
        for h in g: z = P[m][np.abs(P[m, 1] - h) < .032]; cg.append([(z[:, 0].min() + z[:, 0].max()) / 2, (z[:, 2].min() + z[:, 2].max()) / 2])
        cg = gaussian_filter1d(np.array(cg), 2.5, axis=0, mode="nearest"); ctr = np.stack([np.interp(P[m, 1], g, cg[:, i]) for i in (0, 1)], 1)      # 腿的中心线
        y = P[m, 1]; t = smooth(.915, .800, y); y2 = y; ang = np.arctan2(P[m, 0] - ctr[:, 0], P[m, 2] - ctr[:, 1]); X0[m] = P[m] * (1 - t)[:, None] + on_leg(k, y2, ang, np.zeros(len(m)), hang) * t[:, None]
    phi = np.minimum(np.minimum(1.046 - P[:, 1], P[:, 1] - hem), np.where(use, 1, -1)); tri = tri_all[use[tri_all].all(1)]; T, Cc = clip(tri, phi); base = Cc @ X0; bn = tnormals(base, T); y = base[:, 1]
    g = np.where(y > .86, gap, gap + (flare(y) - gap) * smooth(.86, .74, y)); g = np.where(y > 1.0, .003, g); X = base + bn * np.minimum(g, .012)[:, None]
    X = loosen(X, T, base, bn, np.minimum(g, .012), rounds, pin=lambda q: tuck(q, 1.02, 1.05) if False else q)
    out = np.clip(g - .012, 0, None); hz = bn.copy(); hz[:, 1] = 0; X = X + hz / (np.linalg.norm(hz, axis=1, keepdims=True) + 1e-6) * out[:, None]
    r = np.hypot(X[:, 0] / .1365, (X[:, 2] - WC) / .0965); k = np.where(X[:, 1] > .985, 1 + (1.0 / np.maximum(r, 1e-6) - 1) * smooth(.985, 1.03, X[:, 1]), 1.); X[:, 0] *= k; X[:, 2] = WC + (X[:, 2] - WC) * k
    ys = X[:, 1]; th = 1 - smooth(.83, .95, ys); sh = 1 - smooth(.470, .578, ys); L = X[:, 0] > 0; mid = smooth(-.012, .012, X[:, 0]); w = np.zeros((len(X), nb)); w[:, 0] = 1 - th
    for s, q in (("L", mid), ("R", 1 - mid)): w[:, ix("upperleg01." + s)] = th * (1 - sh) * q; w[:, ix("shank." + s)] = th * sh * q
    E = np.stack([Cc @ (1.046 - P[:, 1]), Cc @ (P[:, 1] - hem), np.full(len(X), BIG), np.full(len(X), BIG)], 1); export(name, X, T, w, 0, E, np.where(X[:, 1] > .84, 0, np.where(L, 1, 2)), .0014, {"title": title, "hem": hem})


bottoms("shorts", .700, .0045, lambda y: .010 + .016 * smooth(.80, .70, y), 24, "短裤")
bottoms("jeans", .125, .0040, lambda y: .0085 + .004 * smooth(.50, .15, y), 24, "直筒长裤", .035)
bottoms("wide", .095, .0055, lambda y: .013 + .060 * smooth(.82, .12, y), 24, "阔腿裤", .02)

# ---------------------------------------------------------------- 手套：手部网格外扩一层，贴图坐标沿用手的展开图（手背、手心两片，缝在指侧）
handuv = vt.copy()


def glove(name, cuff, gap, title):
    ok = arm > .5; T3 = tri_all; m = ok[T3].all(1); T3, U3 = T3[m], uvt_all[m]
    key = T3.ravel().astype(np.int64) * 10 ** 6 + U3.ravel(); uk, inv = np.unique(key, return_inverse=True); vi, ui = uk // 10 ** 6, uk % 10 ** 6; T, C = clip(inv.reshape(-1, 3), sl[vi] - cuff)
    q = np.zeros((len(vi), 2)); u = vt[ui]; onhand = (u[:, 1] < .198) & (u[:, 0] > .355) & (u[:, 0] < .765); right = P[vi, 0] < 0; q[:, 0] = np.where(right, 1.1245 - u[:, 0], u[:, 0]) - .67; q[:, 1] = u[:, 1] - .10
    X = C @ (P[vi] + N[vi] * gap); w = C @ W[vi]; s = C @ sl[vi]; E = np.stack([s - cuff] + [np.full(len(X), BIG)] * 2 + [C @ onhand.astype(float)], 1)
    # 贴图坐标换成米：量一下展开图上单位长度对应的实际长度
    e = T3[onhand[inv.reshape(-1, 3)].all(1)]; f = inv.reshape(-1, 3)[onhand[inv.reshape(-1, 3)].all(1)]; k = np.median(np.linalg.norm(P[e[:, 0]] - P[e[:, 1]], axis=1) / np.maximum(np.linalg.norm(q[f[:, 0]] - q[f[:, 1]], axis=1), 1e-6)); uv = C @ (q * k)
    export(name, X, T, w, 0, E, np.where(X[:, 0] > 0, 1, 2), .0004, {"title": title, "cuff": float(cuff), "uvScale": float(k)}, hem_in=False, uv=uv)


glove("glove", WRIST - .022, .0008, "短手套"); glove("gloveLong", ELBOW + .045, .0009, "长手套")


def ruffle():
    """手套口的荷叶边：抽褶处一圈细，往外张开成波浪"""
    G, w, E, T, part = [], [], [], [], []; n, m = 288, 26
    for s, sg in (("L", 1), ("R", -1)):
        A = AXIS[s]; o = A[2]; ax = A[2] - A[1]; L = np.linalg.norm(ax); ax /= L; c = o - ax * .020; near = np.nonzero((arm > .5) & (np.abs((P - c) @ ax) < .006) & (P[:, 0] * sg > 0))[0]; e1 = np.cross(ax, [0, 0, 1.]); e1 /= np.linalg.norm(e1); e2 = np.cross(ax, e1); q = P[near] - c; aa = np.arctan2(q @ e2, q @ e1); rr = np.hypot(q @ e1, q @ e2); o_ = np.argsort(aa)
        th = np.linspace(-np.pi, np.pi, n + 1); r0 = np.interp(th, aa[o_], rr[o_], period=2 * np.pi); r0 = (r0 + np.roll(r0[:-1], 3)[np.arange(n + 1) % n] + np.roll(r0[:-1], -3)[np.arange(n + 1) % n]) / 3 + .0018; base_i = sum(len(g) for g in G)
        for i in range(m):
            v = i / (m - 1); wave = np.sin(th * 13 + .6 * np.sin(th * 3)) + .35 * np.sin(th * 21 + 1.7) + .25 * np.sin(th * 5); amp = .0010 + .0066 * v ** 1.2; r = r0 + .020 * v ** .85 + amp * wave; back = -.044 * v + .0035 * v * np.cos(th * 13 + .6 * np.sin(th * 3))
            G.append(c + np.outer(np.cos(th) * r, e1) + np.outer(np.sin(th) * r, e2) + np.outer(np.broadcast_to(back, th.shape), ax)); E.append(np.stack([np.full(n + 1, v), (th + np.pi) / (2 * np.pi), np.full(n + 1, BIG), np.zeros(n + 1)], 1)); part.append(np.full(n + 1, 1 if sg > 0 else 2)); ww = np.zeros((n + 1, nb)); hold = max(0, 1 - v * 2.2); ww[:, ix("lowerarm02." + s)] = 1 - .5 * hold; ww[:, ix("wrist." + s)] = .5 * hold; w.append(ww)
        i, j = np.meshgrid(np.arange(m - 1), np.arange(n), indexing="ij"); a = base_i + (i * (n + 1) + j).ravel(); T += [np.stack([a, a + 1, a + n + 1], 1), np.stack([a + 1, a + n + 2, a + n + 1], 1)]
    export("ruffle", np.concatenate(G), np.concatenate(T), np.concatenate(w), 0, np.concatenate(E), np.concatenate(part), 0, {}, ao=False, hem_in=False)


ruffle()


# ---------------------------------------------------------------- 项链：绕颈一圈、贴着皮肤垂到锁骨下的曲线，逐点带权重
def necklace(name, low, title):
    n = 240; t = np.linspace(-np.pi, np.pi, n, endpoint=False); f = .5 + .5 * np.cos(t); y = 1.425 - (1.425 - low) * f ** 1.6; q = np.stack([np.sin(t) * (.060 + .012 * np.sin(np.abs(t))), y, .004 + np.cos(t) * .10], 1)
    for _ in range(30):
        d, j = tree_b.query(q); p, nn = P[fine[j]], N[fine[j]]; h = ((q - p) * nn).sum(1); far = d > .004; q = np.where(far[:, None], q + (p - q) * .5 * np.array([1, .15, 1]), q); q = q + nn * np.clip(.0022 - h, 0, None)[:, None]; q = q * .5 + (np.roll(q, 1, 0) + np.roll(q, -1, 0)) * .25
    _, j = tree_b.query(q); i4, w4 = top4(W[fine[j]]); pk.add(name + ":curve", q, "f"); pk.add(name + ":normal", N[fine[j]], "f"); pk.add(name + ":cbone", i4, "B"); pk.add(name + ":cweight", w4, "B"); print(name, q[:, 1].min().round(3))


necklace("choker", 1.385, "短链"); necklace("chain", 1.325, "长链")
pk.write("outfit", {"bones": B, "items": info, "elbow": float(ELBOW), "wrist": float(WRIST), "axis": {s: AXIS[s].tolist() for s in "LR"}})

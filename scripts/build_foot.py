"""把绷脚的扫描脚模放平、和小腿接成一体，并烘焙皮肤细节 -> web/data/foot.bin + rig.json
用法: python scripts/build_foot.py          （只依赖 numpy + scipy）

输入 scripts/foot_scan.bin（由 import_foot.py 从 Rose Lab 提取）。扫描姿势是悬空绷脚约 25°，
不能直接踩地，所以这里先把脚踝转回 0°、脚趾放平，得到“赤脚站立”的静止姿势；运行时再从这个姿势出发摆动。
坐标与 leg_shape.py 的未摆姿势左腿一致（+x 外侧，小腿竖直），脚底另存高度 floor。
"""
import json, os, sys
import numpy as np
from scipy.ndimage import map_coordinates
from scipy.optimize import brentq
from scipy.sparse import coo_matrix, diags
from scipy.spatial import cKDTree
from scipy.spatial.transform import Rotation
from foot_detail import detail, petite, sculpt
from leg_shape import COLS, OUT, POSES, ROWS, SIM_COLS, SOLE, SUBDIV, canonical, grid_normals, pose, smooth

HERE = os.path.dirname(os.path.abspath(__file__))
JOIN = 294                                   # 从这一行起换成脚模；必须是 SUBDIV 的倍数，且在踝关节过渡区以上
ANKLE_SCAN = np.array([-.001, .131, -.006])  # 两踝连线的中点（扫描坐标）
SHIFT = np.array([.002, .008, .009])         # 扫描坐标 -> 腿坐标

# ---------------------------------------------------------------- 读扫描
raw = open(os.path.join(HERE, "foot_scan.bin"), "rb").read()
n, nf, nr, rows = np.frombuffer(raw, "<u4", 4); off = 16; total = n + rows * SIM_COLS
def take(t, c, w=1):
    global off
    a = np.frombuffer(raw, t, int(c), off); off += a.nbytes
    return a.reshape(-1, w) if w > 1 else a
P0 = take("<f4", total * 3, 3).astype(float); piv0 = take("<f4", 66, 3).astype(float)
uv0 = take("<f4", n * 2, 2); course = take("<f4", rows)
F = take("<u2", nf, 3).astype(int); rim = take("<u2", nr).astype(int)
J0 = take("u1", total * 4, 4).astype(int); W0 = take("u1", total * 4, 4) / 255.
nail = take("u1", n) / 255.
W0 /= W0.sum(1, keepdims=True)

phi = 1 - np.where(J0 == 21, W0, 0).sum(1)                                   # 踝的弯曲程度：0 小腿，1 脚
TOE = np.array([(j - 1) // 4 * 3 + (j - 1) % 4 - 1 + 1 if 0 < j < 21 and (j - 1) % 4 else 0 for j in range(22)])   # 22 根旧骨 -> 0 脚身，1..15 脚趾
J, W = TOE[J0], np.where(J0 == 21, 0, W0)
bulk = np.where(J == 0, W, 0).sum(1) + (1 - phi) * 1.0                        # 脚身的几份权重合并
J = np.where(J == 0, 0, J); W = np.where(J == 0, 0, W)
order = np.argsort(-W, axis=1)[:, :3]
J = np.column_stack([np.zeros(total, int), np.take_along_axis(J, order, 1)])
W = np.column_stack([bulk, np.take_along_axis(W, order, 1)]); W /= W.sum(1, keepdims=True)
pivots = np.array([ANKLE_SCAN] + [piv0[t * 4 + 2 + s] for t in range(5) for s in range(3)])


# ---------------------------------------------------------------- 蒙皮（和 rig.js 里的写法一一对应）
def toe_dq(piv, curl, fan):
    """curl[t] = (跖趾, 近节, 远节) 屈曲弧度，正为向下弯；返回 16 根骨的实部和对偶部（xyzw）"""
    Q, T = [np.array([0, 0, 0, 1.])], [np.zeros(3)]
    for t in range(5):
        R, tr = Rotation.identity(), np.zeros(3)
        for s in range(3):
            p = piv[1 + t * 3 + s]
            r = Rotation.from_euler("yx", [fan[t] if s == 0 else 0, curl[t][s]])
            tr = R.apply(p - r.apply(p)) + tr; R = R * r
            q = R.as_quat(); Q.append(q if q[3] >= 0 else -q); T.append(tr)
    Q, T = np.array(Q), np.array(T)
    D = .5 * np.column_stack([T * Q[:, 3:] + np.cross(T, Q[:, :3]), -(T * Q[:, :3]).sum(1)])
    return Q, D


def skin(P, J, W, Q, D):
    q = np.einsum("ij,ijk->ik", W, Q[J]); d = np.einsum("ij,ijk->ik", W, D[J])
    l = np.linalg.norm(q, axis=1, keepdims=True); q, d = q / l, d / l
    return Rotation.from_quat(q).apply(P) + 2 * (q[:, 3:] * d[:, :3] - d[:, 3:] * q[:, :3] + np.cross(q[:, :3], d[:, :3]))


def bend(P, phi, centre, pitch):                                             # 踝：小腿到脚之间逐点插值旋转，关节处不塌陷
    return Rotation.from_rotvec(np.outer(phi * pitch, [1, 0, 0])).apply(P - centre) + centre


# ---------------------------------------------------------------- 放平
S = np.arange(total) < n
heel = S & (P0[:, 2] < -.02); pad = S & (W[:, 0] > .4) & (np.abs(P0[:, 2] - .090) < .007)          # 足跟底、跖球正下方
level = lambda a: (lambda q: q[heel, 1].min() - q[pad, 1].min())(bend(P0, phi, ANKLE_SCAN, -a))
theta = brentq(level, .1, .8)
P = bend(P0, phi, ANKLE_SCAN, -theta)
full = Rotation.from_rotvec([-theta, 0, 0])
piv = full.apply(pivots - ANKLE_SCAN) + ANKLE_SCAN
ground = P[heel, 1].min()
# 跖球后缘此时略低于地面：脚底软组织被压平，越往脚背受影响越小
sole = (P[:, 1] < ground) & (W[:, 0] > .3); t2 = cKDTree(P[sole][:, [0, 2]]); dd, ii = t2.query(P[:, [0, 2]], k=6)
deep = (np.clip(ground - P[sole][:, 1], 0, None)[ii] * np.exp(-(dd / .006) ** 2)).sum(1) / (np.exp(-(dd / .006) ** 2).sum(1) + .02)
P[:, 1] += deep * smooth(.034, .0, P[:, 1] - ground + deep)
piv[1:, 1] += .0015
main_toe = np.where(W[:, 1:].sum(1) > .5, (J[np.arange(total), 1 + W[:, 1:].argmax(1)] - 1) // 3, -1)
curl = np.zeros((5, 3)); SHARE = np.array([1, .22, .12])
for t in range(5):                                                           # 每根脚趾各自转到趾腹刚好着地
    m = S & (main_toe == t)
    def gap(a):
        c = np.zeros((5, 3)); c[t] = a * SHARE
        return skin(P[m], J[m], W[m], *toe_dq(piv, c, np.zeros(5)))[:, 1].min() - ground
    a = np.linspace(-.1, .9, 41); g = np.array([gap(x) for x in a]); k = np.nonzero((g[:-1] > 0) & (g[1:] <= 0))[0]
    curl[t] = (brentq(gap, a[k[0]], a[k[0] + 1]) if len(k) else a[np.abs(g).argmin()]) * SHARE
print("放平：踝 %.1f°，跖趾" % np.degrees(theta), np.degrees(curl[:, 0]).round(1))
Q, D = toe_dq(piv, curl, np.zeros(5))
P = skin(P, J, W, Q, D)
piv = np.array([piv[0]] + [skin(piv[None, 1 + t * 3 + s], np.array([[1 + t * 3 + s, 0, 0, 0]]), np.array([[1., 0, 0, 0]]), Q, D)[0] for t in range(5) for s in range(3)])

# 踝前的皮肤在放平时被挤成一堆：按网格拉普拉斯抚平，幅度只在踝关节附近生效
def laplacian(count, tri):
    e = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]); e = np.concatenate([e, e[:, ::-1]])
    A = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(count, count)).tocsr(); A.data[:] = 1
    return diags(1 / np.maximum(A.sum(1).A1, 1)) @ A
def hose_faces():
    r, c = np.meshgrid(np.arange(rows - 1), np.arange(SIM_COLS), indexing="ij"); i = r * SIM_COLS + c; e = r * SIM_COLS + (c + 1) % SIM_COLS
    return np.concatenate([np.stack([i, i + SIM_COLS, e], -1).reshape(-1, 3), np.stack([e, i + SIM_COLS, e + SIM_COLS], -1).reshape(-1, 3)])
HF = hose_faces()
ease = np.exp(-((phi - .5) / .33) ** 2)
def relax(P, wt, times):
    for part, tri in ((slice(0, n), F), (slice(n, total), HF)):
        L = laplacian(part.stop - part.start, tri); q = P[part].copy(); w = wt[part][:, None]
        hold = np.zeros(len(q), bool)
        if part.start == 0: hold[rim] = True
        else: hold[:SIM_COLS] = True
        w = np.where(hold[:, None], 0, w)
        for _ in range(times):                                               # Taubin：去皱而不缩小
            q += .5 * w * (L @ q - q); q -= .52 * w * (L @ q - q)
        P[part] = q
    return P
P = relax(P, ease * smooth(-.02, .02, P[:, 2] - ANKLE_SCAN[2]) + .35 * ease, 60)

# ---------------------------------------------------------------- 接到小腿上
P += SHIFT; piv += SHIFT; ground += SHIFT[1]
base, length = canonical()
ring = base[JOIN]; y1 = ring[:, 1].mean()
assert y1 > .19 and np.ptp(ring[:, 1]) < .002
def leg_radius(y, ang, c):                                                   # 腿表面在高度 y、方位 ang 处离轴线的距离
    r = np.interp(-y, -base[:JOIN + 60, :, 1].mean(1), np.arange(JOIN + 60))
    rows_ = np.arange(JOIN + 60); q = base[:JOIN + 60] - np.array([c[0], 0, c[1]])
    A = np.unwrap(np.arctan2(-q[..., 0], -q[..., 2]), axis=1); R = np.hypot(q[..., 0], q[..., 2])
    grid = np.linspace(0, 2 * np.pi, 361)
    tab = np.stack([np.interp(grid, np.r_[A[i] - 2 * np.pi, A[i], A[i] + 2 * np.pi], np.tile(R[i], 3)) for i in rows_])
    return map_coordinates(tab, [r, ang / (2 * np.pi) * 360], order=1)
axis = np.array([0, -.002]); top0 = P[rim, 1].min()
d = P[:, [0, 2]] - axis; ang = np.arctan2(-d[:, 0], -d[:, 1]) % (2 * np.pi); rad = np.hypot(*d.T)
w = smooth(.160, .216, P[:, 1])
q = ring[::SUBDIV][:, [0, 2]] - axis; goal = np.tile(np.arctan2(-q[:, 0], -q[:, 1]) % (2 * np.pi), rows)                    # 袜面的列逐渐对齐小腿的针织纵行
turn = np.angle(np.exp(1j * (goal - ang[n:]))); ang[n:] = (ang[n:] + turn * smooth(.120, .205, P[n:, 1])) % (2 * np.pi)
P[:n, 1] += (y1 - .0022 - top0) * smooth(.165, top0, P[:n, 1])
hy = P[n:, 1].reshape(rows, SIM_COLS); crown = hy.max(0); hy = hy + (y1 - .0025 - crown) * smooth(.150, crown, hy); P[n:, 1] = hy.ravel()      # 袜面每一列各自收到接口下方
gap = np.where(S, 0, .0008 * smooth(y1 - .002, y1 - .07, P[:, 1]))
rad = rad * (1 - w) + (leg_radius(np.clip(P[:, 1], .16, None), ang, axis) + gap) * w
P[:, 0] = axis[0] - rad * np.sin(ang); P[:, 2] = axis[1] - rad * np.cos(ang)
P[rim, 1] = y1 - .0022
phi *= 1 - smooth(.165, .20, P[:, 1])

# ---------------------------------------------------------------- 雕细节：皮肤和袜面一起动
P = sculpt(P, P[:, 1] - ground)

# ---------------------------------------------------------------- 组装皮肤网格：扫描 + 接口的一圈腿顶点
def bridge(top, bottom):
    out, i, j, a, b = [], 0, 0, len(top), len(bottom)
    while i < a or j < b:
        u, v = top[i % a], bottom[j % b]
        if (i + 1) * b <= (j + 1) * a: i += 1; out.append((u, v, top[i % a]))
        else: j += 1; out.append((u, v, bottom[j % b]))
    return np.array(out)
ang_rim = np.arctan2(-(P[rim, 0]), -(P[rim, 2] - axis[1])) % (2 * np.pi)
rim = np.roll(rim, -np.argmin(np.minimum(ang_rim, 2 * np.pi - ang_rim)))
tri = np.concatenate([F, bridge(n + np.arange(COLS), rim)])
SK = np.concatenate([P[:n], ring])
def normals(P, tri):
    f = np.cross(P[tri[:, 1]] - P[tri[:, 0]], P[tri[:, 2]] - P[tri[:, 0]]); N = np.zeros_like(P)
    for k in range(3):
        for a in range(3): N[:, a] += np.bincount(tri[:, k], f[:, a], len(P))
    return N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-20)
N = normals(SK, tri)
h, blush, vein, fold = detail(SK[:n], N[:n], SK[:n, 1] - ground, piv, main_toe[:n], nail)
SK[:n] += N[:n] * h[:, None]; near = cKDTree(SK[:n]).query(P[n:])[1]; P[n:] += N[near] * h[near][:, None]
SK[:n] = petite(SK[:n], SK[:n, 1] - ground); P[n:] = petite(P[n:], P[n:, 1] - ground); piv[1:] = petite(piv[1:], piv[1:, 1] - ground); N = normals(SK, tri)
legN = grid_normals(base)
if (N[n:] * legN[JOIN]).sum() < 0: raise SystemExit("皮肤网格朝向反了")
near = cKDTree(base[JOIN - 6:JOIN + 9].reshape(-1, 3)).query(SK)[1]
w = smooth(y1 - .018, y1 - .003, SK[:, 1])[:, None]
N = N * (1 - w) + legN[JOIN - 6:JOIN + 9].reshape(-1, 3)[near] * w; N /= np.linalg.norm(N, axis=1, keepdims=True); N[n:] = legN[JOIN]
L = laplacian(len(SK), tri); nail_s = np.concatenate([nail, np.zeros(COLS)])          # 甲面边界抹圆，不留三角形锯齿
for _ in range(4): nail_s = .4 * nail_s + .6 * (L @ nail_s)
grow = lambda a, v: np.concatenate([a, np.broadcast_to(v, (COLS,) + a.shape[1:])])

# 袜面不能陷进皮肤。袜面网格比脚趾粗，光看顶点不够：反过来找每个皮肤点离它最近的袜面片，露出去多少就把那一片撑出去多少
H = P[n:].copy(); worst = 0; LH = laplacian(len(H), HF); free = smooth(y1 - .004, y1 - .060, H[:, 1])[:, None]; free[-SIM_COLS:] = .3
for _ in range(14):
    q = LH @ H; H += .5 * free * (q - H); q = LH @ H; H -= .5 * free * (q - H)                 # 先抚平，免得撑开时三角面翻折
    HNv = normals(H, HF)
    for _k in range(4): HNv = LH @ HNv + HNv
    HNv /= np.linalg.norm(HNv, axis=1, keepdims=True); c = H[HF].mean(1); HNv *= np.sign((HNv * (H - H.mean(0))).sum()); m = np.cross(H[HF[:, 1]] - H[HF[:, 0]], H[HF[:, 2]] - H[HF[:, 0]])
    m /= np.linalg.norm(m, axis=1, keepdims=True) + 1e-12; flip = (m * HNv[HF[:, 0]]).sum(1, keepdims=True); m *= np.sign(flip) * np.sign(np.median(flip)) * np.sign(np.median(flip))
    dist, i = cKDTree(c).query(SK[:n], k=3); out = ((SK[:n, None] - c[i]) * m[i]).sum(-1); j = np.abs(out).argmin(1)[:, None]                  # 取三片里平面距离最近的一片
    out = np.take_along_axis(out, j, 1)[:, 0]; i = np.take_along_axis(i, j, 1)[:, 0]
    facing = (N[:n] * m[i]).sum(1) > .3; push = np.where(facing & (out > -.0004) & (dist[:, 0] < .008), np.clip(out + .0004, 0, .003), 0)
    worst = max(worst, push.max()) if _ == 0 else worst
    need = np.zeros(len(H))
    for k in range(3): np.maximum.at(need, HF[i, k], push)
    need = np.maximum(need, LH @ need); H += HNv * need[:, None] * free
print("袜面撑开：最多 %.2f mm，剩余 %d 点" % (worst * 1000, (push > .0006).sum()))
print("袜面翻折的三角面 %d" % min((flip < 0).sum(), (flip > 0).sum()))

# ---------------------------------------------------------------- 遮蔽：2 毫米距离场里朝半球各方向走（不含地面，地面随动作变化，由着色器算）
cell = .002; lo = SK.min(0) - .02; dims = np.ceil((SK.max(0) + .02 - lo) / cell).astype(int) + 1
g = np.stack(np.meshgrid(*[lo[k] + cell * np.arange(dims[k]) for k in range(3)], indexing="ij"), -1).reshape(-1, 3).astype(np.float32)
C3 = SK[tri].mean(1); T3 = normals(SK, tri)[tri].mean(1)
dist, i = cKDTree(np.concatenate([SK, C3])).query(g, workers=-1, distance_upper_bound=.05)
PP, NN = np.concatenate([SK, C3, [[0, 0, 0]]]), np.concatenate([N, T3, [[0, 0, 0]]])
far = ~np.isfinite(dist); sgn = np.sign(((g - PP[i]) * NN[i]).sum(1)); field = np.where(far, .05, np.where(far, 0, dist) * sgn).reshape(dims)
rng = np.random.default_rng(5); dirs = rng.normal(size=(64, 3)); dirs /= np.linalg.norm(dirs, axis=1, keepdims=True)
acc = np.zeros(len(SK)); ws = np.zeros(len(SK))
for dd in dirs:
    c = np.clip(N @ dd, 0, 1); vis = np.ones(len(SK)); m = c > 0
    for t in (.003, .006, .011, .02, .034):
        v = map_coordinates(field, ((SK[m] + N[m] * .0012 + dd * t - lo) / cell).T, order=1, mode="nearest")
        vis[m] = np.minimum(vis[m], np.clip(.5 + v / (.6 * t), 0, 1))
    acc += c * vis; ws += c
ao = acc / ws
L = laplacian(len(SK), tri)
for _ in range(3): ao = .5 * ao + .5 * (L @ ao)
leg_ao = np.fromfile(os.path.join(OUT, "leg_ao.bin"), np.uint8).reshape(2, ROWS, COLS)[:, JOIN].mean(0) / 255
target = np.concatenate([leg_ao[(np.round(ang[:n] / (2 * np.pi) * COLS) % COLS).astype(int)], leg_ao])
w = smooth(y1 - .05, y1 - .004, SK[:, 1]); ao = ao * (1 - w) + target * w; ao[n:] = leg_ao
print("AO", ao.min().round(2), ao.max().round(2))

# ---------------------------------------------------------------- 展开坐标
top_s = JOIN * length / (ROWS - 1)
step0 = y1 - H.reshape(rows, SIM_COLS, 3)[0, :, 1].mean()                   # 袜面第一圈离接口多远
course_at = lambda c: top_s + step0 + (length - top_s - step0) * (1 - c / course[0])
hs = np.array([course_at(c) for c in course])
u = ang[:n] / (2 * np.pi)                                                    # 皮肤 u：踝以上用方位角，往下过渡到最近的袜面点
near = cKDTree(H).query(SK[:n])[1]; un = near % SIM_COLS / SIM_COLS; sn = hs[near // SIM_COLS]
sv = np.concatenate([sn, np.full(COLS, top_s)]); uu = np.concatenate([un, np.arange(COLS) / COLS])
for _ in range(6): sv[:n] = (.4 * sv + .6 * (L @ sv))[:n]

# 袜面：每圈首尾多存一列，图案不断；顶上接腿的一圈取 64 列
R1 = rows + 1; D1 = SIM_COLS + 1
G = np.concatenate([ring[None, ::SUBDIV], H.reshape(rows, SIM_COLS, 3)])
tip = G[-1].copy(); mate = (SIM_COLS + SIM_COLS // 2 - np.arange(SIM_COLS)) % SIM_COLS; G[-1] = (tip + tip[mate]) / 2      # 袜头缝合
hv = np.concatenate([[top_s], hs]); print('袜面第一圈间距 %.2f mm' % (step0 * 1000))
tu = (np.roll(G, -1, 1) - np.roll(G, 1, 1)) * SIM_COLS / 2
tv = np.stack([(G[min(r + 1, rows)] - G[max(r - 1, 0)]) / max(hv[min(r + 1, rows)] - hv[max(r - 1, 0)], 1e-4) for r in range(R1)])
HN = np.cross(tv, tu); HN /= np.linalg.norm(HN, axis=-1, keepdims=True) + 1e-12
HN *= np.sign((HN * (G - G.mean(1, keepdims=True))).sum())
HN[-1] = HN[-2] + HN[-2][mate]; HN[-1] /= np.linalg.norm(HN[-1], axis=-1, keepdims=True) + 1e-12; HN[-2] = HN[-2] * .6 + HN[-1] * .4; HN[0] = legN[JOIN, ::SUBDIV]
for r in range(1, 14): k = smooth(14, 0, r); HN[r] = HN[r] * (1 - k) + HN[0] * k; HN[r] /= np.linalg.norm(HN[r], axis=-1, keepdims=True)          # 接口下方的光泽和小腿连成一片
wrap = lambda a: np.concatenate([a, a[:, :1]], 1).reshape(-1, *a.shape[2:])
hu = np.tile(np.arange(D1) / SIM_COLS, (R1, 1))
hJ = np.concatenate([np.zeros((1, SIM_COLS, 4), int), J[n:].reshape(rows, SIM_COLS, 4)]); hW = np.concatenate([np.tile([1., 0, 0, 0], (1, SIM_COLS, 1)), W[n:].reshape(rows, SIM_COLS, 4)])
hW[-1] = hW[-1] * 0 + hW[-2]; hJ[-1] = hJ[-2]
hphi = np.concatenate([np.zeros((1, SIM_COLS)), phi[n:].reshape(rows, SIM_COLS)])
hao = ao[cKDTree(SK).query(G.reshape(-1, 3))[1]].reshape(R1, SIM_COLS)
hf = []
E0 = R1 * D1; c3 = np.arange(SIM_COLS) * SUBDIV + E0; c1 = np.arange(SIM_COLS)              # 接口一圈用腿的 192 列，和腿部袜面共用顶点，不留缝
for a, b, c in ((c3, D1 + c1, c3 + 1), (c3 + 1, D1 + c1, D1 + c1 + 1), (c3 + 1, D1 + c1 + 1, c3 + 2), (c3 + 2, D1 + c1 + 1, c3 + 3)): hf.append(np.stack([a, b, c], 1))
for r in range(1, R1 - 1):
    i = r * D1 + np.arange(SIM_COLS); hf += [np.stack([i, i + D1, i + 1], 1), np.stack([i + 1, i + D1, i + D1 + 1], 1)]
lap = lambda a: np.concatenate([a, a[:1]])
rtu = (np.roll(ring, -1, 0) - np.roll(ring, 1, 0)) * COLS / 2; rtv = (base[JOIN + 1] - base[JOIN - 1]) / (2 * length / (ROWS - 1))
hose = lambda a, extra: np.concatenate([wrap(a), lap(extra)])
VG, VN = hose(G, ring), hose(HN, legN[JOIN])
hf = np.concatenate(hf); a, b, c = (VG[hf[:, k]] for k in range(3))
if (np.cross(b - a, c - a) * VN[hf[:, 0]]).sum() < 0: hf = hf[:, ::-1]

# ---------------------------------------------------------------- 关节：把 build_legs 的站姿拆成 髋 / 膝 / 踝 与小腿的刚体变换
rig = []
for args in POSES:
    side = args[0]; q = pose(base, *args); lift = SOLE - q[..., 1].min(); q[..., 1] += lift
    A = (base[250:JOIN + 1:4] * [side, 1, 1]).reshape(-1, 3); B = q[250:JOIN + 1:4].reshape(-1, 3)
    R, res = Rotation.align_vectors(B - B.mean(0), A - A.mean(0)); t = B.mean(0) - R.apply(A.mean(0))
    assert res < .01, "接口处的小腿必须是刚体"
    rig.append({"side": side, "hip": (np.array(args[1]) + [0, lift, 0]).tolist(), "knee": R.apply([0, .522, -.006]).tolist(), "quat": R.as_quat().tolist(), "pos": t.tolist()})
    rig[-1]["knee"] = (R.apply([0, .522, -.006]) + t).tolist()

parts, buf = {}, bytearray()
def put(name, a, fmt):
    a = np.ascontiguousarray(a, fmt)
    while len(buf) % 4: buf.append(0)
    parts[name] = [len(buf), int(a.size), {"<f4": "f", "<u2": "H", "u1": "B"}[fmt]]; buf.extend(a.tobytes())
u8 = lambda a: np.clip(np.rint(a * 255), 0, 255)
put("pos", SK, "<f4"); put("nrm", N, "<f4"); put("uv", np.column_stack([uu, sv]), "<f4"); put("phi", grow(phi[:n], 0.), "<f4")
put("joint", grow(J[:n], [0, 0, 0, 0]), "u1"); put("weight", u8(grow(W[:n], [1., 0, 0, 0])), "u1")
put("mask", u8(np.column_stack([ao, nail_s, grow(blush, 0.), grow(vein, 0.)])), "u1")
put("fold", grow(fold, [0., 0.]), "<f4"); put("index", tri, "<u2")
put("hpos", VG, "<f4"); put("hnrm", VN, "<f4"); put("htu", hose(tu, rtu), "<f4"); put("htv", hose(tv, rtv), "<f4")
put("huv", np.column_stack([np.r_[hu.ravel(), np.arange(COLS + 1) / COLS], np.r_[np.repeat(hv, D1), np.full(COLS + 1, top_s)]]), "<f4"); put("hphi", np.r_[wrap(hphi), np.zeros(COLS + 1)], "<f4")
put("hjoint", hose(hJ, np.zeros((COLS, 4), int)), "u1"); put("hweight", u8(hose(hW, np.tile([1., 0, 0, 0], (COLS, 1)))), "u1"); put("hao", np.r_[wrap(hao), lap(leg_ao)], "<f4"); put("hindex", hf, "<u2")
open(os.path.join(OUT, "foot.bin"), "wb").write(buf)
json.dump({"join": JOIN, "floor": float(ground), "ankle": piv[0].tolist(), "pivots": piv.round(6).tolist(), "legs": rig, "parts": parts}, open(os.path.join(OUT, "rig.json"), "w"), indent=1)
print("导出 %d 顶点 / %d 面，袜面 %d，脚底 y=%.4f，踝高 %.1f mm，脚长 %.1f mm，%.2f MB" % (len(SK), len(tri), len(G) * SIM_COLS, ground, (piv[0, 1] - ground) * 1000, np.ptp(SK[:, 2]) * 1000, len(buf) / 1e6))

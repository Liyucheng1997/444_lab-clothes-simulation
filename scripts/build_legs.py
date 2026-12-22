"""网页版的腿：按解剖截面表塑形 -> 摆姿势 -> 导出规则网格、环境遮蔽和距离场到 web/data/。
用法: python scripts/build_legs.py          （只依赖 numpy + scipy，不需要 Blender）

坐标：Y 朝上，Z 朝前，单位米。每条腿是一张 行 × 列 的规则网格：
  列 = 绕腿一圈（从腿后正中的背缝开始，按弧长均分，所以针织纵行的间距处处均匀）
  行 = 从大腿根沿腿走到脚尖
"""
import json, os
import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator
from scipy.ndimage import gaussian_filter1d, map_coordinates
from scipy.spatial import cKDTree

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "web", "data")
SUBDIV = 3                       # 渲染网格比解算网格密几倍
SIM_COLS, SIM_ROWS = 64, 149
COLS, ROWS = SIM_COLS * SUBDIV, (SIM_ROWS - 1) * SUBDIV + 1
mm = 0.001

# ---------------------------------------------------------------- 截面表（毫米）
# 每行：截面中心高度 y、前后 z、截面倾角 phi（0=水平截面，90=竖直截面，用于脚），
# 四个方位的半径 前F 外L 后B 内M，四个斜向相对椭圆的胖瘦 前外 后外 后内 前内
T = np.array([
    # y    z   phi   F     L     B     M     kFL   kBL   kBM   kFM
    [905,  0,   0,  88,   88,   86,   78,   1.00, 1.00, 1.00, 1.00],
    [860,  0,   0,  89.5, 87,   84,   80,   1.01, 1.00, 1.00, 1.00],
    [800,  0,   0,  88,   82,   79,   79,   1.02, 1.00, 1.00, 1.00],
    [740,  0,   0,  84,   75.5, 73.5, 74,   1.03, 1.00, 1.00, 1.01],
    [680,  0,   0,  78,   68,   67,   67.5, 1.03, 1.00, 1.00, 1.03],
    [625,  0,   0,  70,   60,   60,   61,   1.03, 1.01, 1.01, 1.04],
    [585,  0,   0,  62.5, 54,   54,   56,   1.03, 1.03, 1.04, 1.04],
    [555,  0,   0,  58.5, 50.5, 50.5, 53,   1.03, 1.05, 1.06, 1.02],
    [530,  0,   0,  57,   48.5, 49,   51,   1.03, 1.06, 1.06, 1.02],
    [505,  0,   0,  54,   46.5, 49,   48.5, 1.03, 1.05, 1.05, 1.01],
    [480,  0,   0,  50,   45.5, 51,   47,   1.04, 1.04, 1.04, 0.99],
    [450,  0,   0,  46,   49.5, 58,   50.5, 1.05, 1.03, 1.05, 0.97],
    [415,  0,   0,  43,   51.5, 64,   53,   1.05, 1.02, 1.06, 0.96],
    [380,  0,   0,  40.5, 49,   63,   52.5, 1.05, 1.01, 1.06, 0.96],
    [340,  0,   0,  38.5, 42.5, 56,   46,   1.04, 1.00, 1.04, 0.96],
    [300,  0,   0,  36.5, 37,   48,   39.5, 1.03, 0.98, 1.00, 0.96],
    [260,  0,   0,  34.5, 32,   41,   33.5, 1.02, 0.94, 0.95, 0.97],
    [220,  0,   0,  32.5, 28,   36.5, 29,   1.01, 0.89, 0.89, 0.98],
    [185,  0,   0,  32,   26.5, 35,   27,   1.00, 0.85, 0.85, 0.99],
    [160,  0,  10,  34,   27.5, 37,   28,   1.00, 0.84, 0.84, 1.00],
    [138,  2,  24,  38,   29,   46,   29.5, 0.98, 0.86, 0.86, 0.98],
    [124,  8,  38,  41,   29.5, 58,   29,   0.96, 0.92, 0.92, 0.96],
    [110, 22,  52,  40,   30,   54,   28.5, 0.96, 1.00, 0.98, 0.96],
    [92,  48,  60,  35,   31,   40,   29.5, 0.97, 1.04, 0.98, 0.98],
    [71,  78,  62,  29.5, 35,   30,   33,   0.97, 1.08, 1.00, 1.00],
    [49, 106,  65,  25,   40,   28,   38,   0.97, 1.10, 1.05, 1.02],
    [31, 130,  73,  20.5, 43.5, 25,   43,   0.97, 1.12, 1.12, 1.04],
    [20.5,151, 83,  16.5, 42.5, 18.5, 43,   1.00, 1.12, 1.14, 1.06],
    [15, 170,  90,  13.5, 37.5, 13.5, 39.5, 1.03, 1.12, 1.14, 1.08],
    [13, 186,  90,  12,   29,   11.5, 34.5, 1.06, 1.10, 1.12, 1.08],
    [12, 198,  90,  9.5,  18,   9.5,  26,   1.06, 1.06, 1.08, 1.06],
    [12, 205,  90,  5,    8,    5.5,  13,   1.02, 1.02, 1.02, 1.02],
    [12, 207,  90,  0.6,  0.8,  0.6,  1.2,  1.0,  1.0,  1.0,  1.0],
])

# 局部起伏：(角度°, 高度mm, 角向宽°, 高向宽mm, 鼓起mm)。角度：0 前，90 外侧，180 后，270 内侧
BUMPS = [
    (0, 537, 21, 17, 4.6),  (0, 517, 14, 9, -0.6),                       # 髌骨
    (-36, 540, 13, 20, -2.4), (36, 541, 13, 20, -2.0),                   # 髌骨两侧的凹窝
    (-24, 505, 13, 11, 1.4), (24, 505, 13, 11, 1.2),                     # 髌下脂肪垫
    (2, 474, 12, 14, 2.0),                                               # 胫骨粗隆
    (-46, 592, 20, 30, 2.6), (40, 606, 22, 36, 1.2),                     # 股内侧肌、股外侧肌的下缘
    (0, 583, 26, 14, -1.4),                                              # 髌骨上方的浅凹
    (180, 540, 24, 30, -2.6), (142, 556, 12, 40, 2.4), (218, 556, 12, 40, 2.6),   # 腘窝与两侧肌腱
    (212, 402, 26, 42, 2.8), (150, 424, 24, 38, 2.0), (180, 415, 9, 46, -1.2),    # 腓肠肌内低外高，中间一道浅沟
    (-16, 370, 12, 95, -0.5), (6, 360, 12, 100, 0.4),                      # 胫骨前嵴
    (100, 236, 16, 60, 0.8),                                             # 腓骨长肌
]


def periodic_radius(tab, theta):
    """8 个方位的半径 -> 平滑闭合截面。theta 弧度，形状 (rows, n)"""
    F, L, B, M = tab[:, 3], tab[:, 4], tab[:, 5], tab[:, 6]
    diag = lambda a, b: a * b / np.sqrt((a * a + b * b) / 2)
    key = np.stack([F, diag(F, L) * tab[:, 7], L, diag(L, B) * tab[:, 8], B, diag(B, M) * tab[:, 9], M, diag(M, F) * tab[:, 10], F], 1)
    cs = CubicSpline(np.arange(9) * np.pi / 4, key, axis=1, bc_type="periodic")
    return cs(np.mod(theta, 2 * np.pi))


def canonical(toes=True):
    """未摆姿势的左腿（+x 为外侧）。返回 (ROWS, COLS, 3)"""
    c = T[:, :2]
    seg = np.hypot(*np.diff(c, axis=0).T)
    s = np.concatenate([[0], np.cumsum(seg)])
    fine = np.linspace(0, s[-1], 1600)
    tab = PchipInterpolator(s, T, axis=0)(fine)
    step = fine[1] - fine[0]
    # 抹掉分段插值在关键截面处的曲率突变，否则高光会出现横向折痕；脚尖保持原样
    keep = np.clip((s[-1] - fine) / 40, 0, 1)[:, None]
    tab = tab * (1 - keep) + gaussian_filter1d(tab, 9 / step, axis=0, mode="nearest") * keep
    th = np.linspace(0, 2 * np.pi, 720, endpoint=False)
    r = periodic_radius(tab, th)
    y = tab[:, 0][:, None]
    leg_part = np.clip((y - 175) / 30, 0, 1)
    for a, h, wa, wh, amp in BUMPS:
        d = np.angle(np.exp(1j * (th - np.radians(a)))) / np.radians(wa)
        r += amp * np.exp(-0.5 * d * d - 0.5 * ((y - h) / wh) ** 2) * leg_part
    phi = np.radians(tab[:, 2])[:, None]
    X = r * np.sin(th)
    f = r * np.cos(th)
    P = np.stack([X, y + f * np.sin(phi), tab[:, 1][:, None] + f * np.cos(phi)], -1)

    # 脚上的细节直接在空间里加：内踝高、外踝低，脚背伸肌腱，五个脚趾
    N = grid_normals(P)
    def ball(c, rad, amp):
        d = (P - np.array(c)) / np.array(rad)
        return amp * np.exp(-0.5 * (d ** 2).sum(-1))
    h = ball((-29, 146, -2), (12, 10.5, 9), 6.2) + ball((29, 137, -9), (12, 11, 8), 5.8)
    h += ball((-27, 122, -14), (14, 9, 12), -1.6) + ball((28, 116, -20), (14, 9, 10), -1.4)
    h += ball((24, 168, -20), (10, 22, 8), -1.2) + ball((-24, 172, -20), (10, 22, 8), -1.2)        # 跟腱两侧的凹陷
    h += ball((-40, 28, 132), (9, 10, 14), 2.2) + ball((41, 22, 118), (9, 9, 16), 1.6)              # 拇趾球、小趾侧
    foot = np.clip((P[..., 2] - 60) / 60, 0, 1) * np.clip(N[..., 1], 0, 1)
    for x0, a in () if not toes else ((-22, .9), (-9, .8), (3, .7), (15, .6)):
        h += a * foot * np.exp(-0.5 * ((P[..., 0] - x0) / 3.2) ** 2) * np.exp(-0.5 * ((P[..., 2] - 105) / 26) ** 2)
    toe = np.clip((P[..., 2] - 158) / 16, 0, 1) * np.clip((206 - P[..., 2]) / 10, 0, 1) * np.clip(0.35 + N[..., 1], 0, 1)
    for x0, w in () if not toes else ((-13.5, 2.6), (0.5, 2.2), (12.5, 2.0), (23, 1.9)):                               # 趾缝
        h -= 2.4 * toe * np.exp(-0.5 * ((P[..., 0] - x0) / w) ** 2)
    P = P + N * h[..., None]

    # 按弧长重新采样：列从腿后正中开始
    P = np.roll(P, -360, axis=1)
    rows = np.linspace(0, 1599, ROWS)
    closed = np.concatenate([P, P[:, :1]], 1)
    closed = np.stack([map_coordinates(closed[..., k], np.meshgrid(rows, np.arange(721), indexing="ij"), order=1) for k in range(3)], -1)
    out = np.empty((ROWS, COLS, 3))
    for i in range(ROWS):
        d = np.linalg.norm(np.diff(closed[i], axis=0), axis=1)
        a = np.concatenate([[0], np.cumsum(d)])
        t = np.arange(COLS) / COLS * a[-1]
        for k in range(3):
            out[i, :, k] = np.interp(t, a, closed[i, :, k])
    return out * mm, s[-1] * mm


def grid_normals(P, flip=1.0):
    du = np.roll(P, -1, 1) - np.roll(P, 1, 1)
    dv = np.gradient(P, axis=0)
    n = np.cross(dv, du) * flip
    n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-12
    c = P.mean(1, keepdims=True)
    return n if ((P - c) * n).sum() > 0 else -n


# ---------------------------------------------------------------- 姿势
def rot(axis, deg):
    a = np.radians(deg); c, s = np.cos(a), np.sin(a)
    return {"x": np.array([[1, 0, 0], [0, c, -s], [0, s, c]]), "y": np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]),
            "z": np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])}[axis]


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def pose(P, side, hip, adduct, knock, flex, bend, turn, rigid_foot=False):
    """side=+1 左腿；adduct 大腿内收，knock 小腿相对大腿外展，flex 屈髋，bend 屈膝，turn 脚尖外旋（度）"""
    Q = P.copy()
    y = P[..., 1]
    knee, ankle = np.array([0, 0.522, -0.006]), np.array([0, 0.138, 0.0])
    w_shank = 1 - smooth(0.470, 0.578, y)
    foot_y = y - 1.4 * np.maximum(0, P[..., 2] - 0.030) * (1 - smooth(0.22, 0.30, y))
    w_foot = 1 - smooth(0.120, 0.185, foot_y)
    if rigid_foot:
        w_foot, w_shank = np.ones_like(y), np.ones_like(y)
    R_foot = rot("x", -(bend - flex)) @ rot("z", (adduct - knock))
    Q = (1 - w_foot)[..., None] * P + w_foot[..., None] * ((P - ankle) @ R_foot.T + ankle)
    R_shank = rot("x", bend) @ rot("z", knock)
    Q = (1 - w_shank)[..., None] * Q + w_shank[..., None] * ((Q - knee) @ R_shank.T + knee)
    top = np.array([0, 0.90, 0])
    Q = (Q - top) @ (rot("y", turn) @ rot("x", -flex) @ rot("z", -adduct)).T
    Q[..., 0] *= side
    Q += np.array(hip)
    return Q


base, length = canonical()
POSES = [
    (-1, (-0.0865, 0.897, 0.004), 3.9, 2.0, 11.5, 21.0, 9.0),        # 右腿：放松，膝盖微屈向前
    (+1, (0.0865, 0.900, 0.000), 3.4, 2.6, 0.0, 1.0, 7.0),           # 左腿：承重
]
SOLE = 0.0042                                                               # 鞋底厚度：脚悬在地面上一点点
legs, lifts = [], []
for args in POSES:
    q = pose(base, *args)
    lifts.append(SOLE - q[..., 1].min())
    q[..., 1] += lifts[-1]
    legs.append(q)
nrms = [grid_normals(q) for q in legs]

circ = np.linalg.norm(np.diff(np.concatenate([base, base[:, :1]], 1), axis=1), axis=-1).sum(1)
for name, h in (("大腿", .80), ("膝", .53), ("小腿", .405), ("踝", .19)):
    i = np.argmin(np.abs(base[:, 0, 1] - h) + (np.arange(ROWS) > ROWS * .85))
    print(name, "围 %.1f cm" % (circ[i] * 100))


# ---------------------------------------------------------------- 细跟浅口鞋：鞋面由脚的网格外扩而来，再加鞋底和鞋跟
def build_shoe():
    """在未摆姿势的脚上建模（毫米），返回 [(顶点, 三角形, 材质号)]，材质 0 鞋面 1 鞋底与鞋跟"""
    F = canonical(toes=False)[0] / mm
    Nf = grid_normals(F)
    top_z = [-70, -45, -20, 5, 35, 65, 95, 120, 138, 150, 158, 400]          # 鞋口曲线：侧面看的高度
    top_y = [127, 121, 99, 80, 64, 51, 42, 38.5, 38.5, 46, 70, 300]
    line = CubicSpline(top_z[:-1], top_y[:-1])
    above = F[..., 1] - np.where(F[..., 2] < 158, line(np.clip(F[..., 2], -70, 158)), 300)
    start = np.empty(COLS)
    for j in range(COLS):
        i = np.nonzero(above[:, j] > 0)[0].max()
        start[j] = i + above[i, j] / (above[i, j] - above[i + 1, j])
    start = gaussian_filter1d(start, 2.0, mode="wrap")
    K = 72
    t = np.linspace(0, 1, K)[:, None] ** 1.25
    ri = start[None] + (ROWS - 1 - start[None]) * t
    cj = np.repeat(np.arange(COLS)[None], K, 0)
    S = np.stack([map_coordinates(F[..., k], [ri, cj], order=1) for k in range(3)], -1)
    M = np.stack([map_coordinates(Nf[..., k], [ri, cj], order=1) for k in range(3)], -1)
    M /= np.linalg.norm(M, axis=-1, keepdims=True)
    sm = lambda A, a, b: np.stack([gaussian_filter1d(gaussian_filter1d(A[..., k], a, axis=1, mode="wrap"), b, axis=0, mode="nearest") for k in range(3)], -1)
    w = smooth(140, 160, S[..., 2])[..., None]                               # 鞋头不能把脚趾的形状印出来
    S = S * (1 - w) + sm(S, 9, 2) * w
    M = M * (1 - w) + sm(M, 9, 2) * w

    def last(P):                                                             # 鞋头加长收尖
        Q = P.copy(); e = np.clip((P[..., 2] - 150) / 57, 0, 1.1)
        Q[..., 2] += 24 * e ** 1.6
        Q[..., 0] = -7 + (P[..., 0] + 7) * (1 - 0.16 * e ** 2)
        Q[..., 1] = np.maximum(Q[..., 1], -2.2)
        return Q
    fat = 2.0 + 1.1 * (1 - smooth(-25, 20, S[..., 2]))[..., None] + 2.8 * w
    rim_in = last(S[2] + M[2] * 0.3); rim_a = last(S[0] + M[0] * 0.5); rim_b = last(S[0] + M[0] * (fat[0] - 0.4))
    body = last(S + M * fat)
    grid = np.concatenate([rim_in[None], rim_a[None], rim_b[None], body[1:]])
    r = grid.shape[0]
    tri = []
    for i in range(r - 1):
        a = i * COLS + np.arange(COLS); b = i * COLS + (np.arange(COLS) + 1) % COLS
        tri += [np.stack([a, a + COLS, b], 1), np.stack([b, a + COLS, b + COLS], 1)]
    parts = [(grid.reshape(-1, 3), np.concatenate(tri), 0)]

    # 鞋底：沿脚长取鞋面最低处的轮廓，做一片圆边薄板
    zs = np.linspace(-41, 230.5, 90); pts_ = body.reshape(-1, 3); rows_ = []
    for z in zs:
        q = pts_[np.abs(pts_[:, 2] - z) < 3.2]
        y0 = q[:, 1].min(); low = q[q[:, 1] < y0 + 6.5]
        rows_.append((y0, low[:, 0].min(), low[:, 0].max()))
    rows_ = np.array(rows_)
    rows_ = np.stack([gaussian_filter1d(rows_[:, k], 2.0) for k in range(3)], 1)
    prof = np.array([(-1, 2.6), (-1.02, 0.5), (-1.0, -1.2), (-0.92, -2.4), (-0.5, -2.7), (0, -2.7), (0.5, -2.7), (0.92, -2.4), (1.0, -1.2), (1.02, 0.5), (1, 2.6)])
    sole = np.empty((90, len(prof), 3))
    for i, z in enumerate(zs):
        y0, x0, x1 = rows_[i]; e = max((z - 212) / 18.5, (-28 - z) / 13, 0); endc = np.sqrt(max(1 - e * e, 0.003))
        sole[i, :, 0] = (x0 + x1) / 2 + prof[:, 0] * ((x1 - x0) / 2 * endc * (1 - 0.12 * np.exp(-((z - 45) / 32) ** 2)) + 0.4)
        sole[i, :, 1] = np.maximum(y0 + prof[:, 1], -SOLE / mm); sole[i, :, 2] = z
    m = len(prof)
    a = (np.arange(89)[:, None] * m + np.arange(m - 1)[None]).ravel()
    parts.append((sole.reshape(-1, 3), np.concatenate([np.stack([a, a + 1, a + m], 1), np.stack([a + 1, a + m + 1, a + m], 1)]), 1))

    # 鞋跟：顶面和鞋底后部的轮廓严丝合缝，往下收细，后缘微微内收
    def halfwidth(z):
        e = max((-28 - z) / 13, 0)
        return np.interp(z, zs, (rows_[:, 2] - rows_[:, 1]) / 2) * np.sqrt(max(1 - e * e, 0)) if z < 11 else 0
    mid = lambda z: np.interp(z, zs, (rows_[:, 1] + rows_[:, 2]) / 2)
    a = np.linspace(0, 2 * np.pi, 48, endpoint=False); ring = np.empty((48, 2))
    for k, t in enumerate(a):
        d = 0.0
        while d < 60 and abs(np.sin(t) * d + mid(-14) - mid(-14 + np.cos(t) * d)) < halfwidth(-14 + np.cos(t) * d): d += 0.1
        ring[k] = np.sin(t) * d, np.cos(t) * d
    ring = np.stack([gaussian_filter1d(ring[:, k], 1.2, mode="wrap") for k in range(2)], 1)
    # 高度, 半宽, 后半径, 中心z, 前半径, 像顶面轮廓的程度
    key = np.array([[66, 22, 24, -14, 24, 1.0], [60, 21, 22.5, -15.5, 22, .85], [52, 16.5, 18.5, -19.5, 15.5, .4], [42, 12, 13.6, -23.5, 10.8, .1], [26, 8.4, 9.6, -26.5, 7.4, 0], [10, 6.9, 7.6, -27.5, 6.0, 0], [2.5, 6.8, 7.4, -27.6, 5.9, 0], [2.4, 7.1, 7.7, -27.6, 6.2, 0], [-4.2, 7.1, 7.7, -27.6, 6.2, 0]])
    yy_ = np.concatenate([np.linspace(66, 2.6, 44), [2.4, -1, -4.2]])
    kk = PchipInterpolator(key[::-1, 0], key[::-1, 1:], axis=0)(yy_)
    ex = kk[:, :1] * np.sign(np.sin(a)) * np.abs(np.sin(a)) ** 0.9
    ez = np.cos(a) * np.where(np.cos(a) > 0, kk[:, 3:4], kk[:, 1:2])
    lk = kk[:, 4:5]
    heel = np.stack([mid(-14) + ex * (1 - lk) + ring[None, :, 0] * lk, np.repeat(yy_[:, None], 48, 1), kk[:, 2:3] + ez * (1 - lk) + ring[None, :, 1] * lk], -1)
    top_y_ = np.interp(heel[..., 2], zs, rows_[:, 0]) - 1.2
    heel[..., 1] += (top_y_ - 66) * np.clip((heel[..., 1] - 40) / 26, 0, 1)
    n = 48; tri = []
    for i in range(len(yy_) - 1):
        a_ = i * n + np.arange(n); b_ = i * n + (np.arange(n) + 1) % n
        tri += [np.stack([a_, a_ + n, b_], 1), np.stack([b_, a_ + n, b_ + n], 1)]
    parts.append((heel.reshape(-1, 3), np.concatenate(tri), 1))
    return parts


shoe = build_shoe()
sp, si, counts, off = [], [], [], 0
for args, lift in zip(POSES, lifts):
    for v, tri, mat in shoe:
        q = pose(v * mm, *args, rigid_foot=True); q[:, 1] += lift
        t_ = tri if args[0] > 0 else tri[:, ::-1]
        sp.append(q); si.append(t_); counts.append([len(q), t_.size, mat])
TOE_ROW = int(np.argmax(base[:, 0, 2] > 0.152))                             # 从这一行往后，脚完全包在鞋里
VAMP_ROW = int(np.argmax(base[:, COLS // 2, 2] > 0.118))

# ---------------------------------------------------------------- 骨盆处的衬裙（藏在短裙里，给裙子做碰撞体）
LIN = np.array([[1.10, .118, .084, 0], [1.045, .124, .088, 0], [0.99, .150, .100, .002], [0.93, .176, .112, .0], [0.88, .182, .114, .001], [0.825, .180, .110, .002]])
yy = np.linspace(LIN[-1, 0], LIN[0, 0], 60)
lin = PchipInterpolator(LIN[::-1, 0], LIN[::-1, 1:], axis=0)(yy)
a = np.linspace(0, 2 * np.pi, 96, endpoint=False)
lining = np.stack([lin[:, :1] * np.cos(a), np.repeat(yy[:, None], 96, 1), lin[:, 1:2] * np.sin(a) + lin[:, 2:]], -1)

# ---------------------------------------------------------------- 距离场
H = 0.006
lo = np.array([-0.27, -0.012, -0.24]); hi = np.array([0.27, 1.13, 0.25])
dims = np.ceil((hi - lo) / H).astype(int) + 1
g = np.stack(np.meshgrid(*[lo[k] + H * np.arange(dims[k]) for k in range(3)], indexing="ij"), -1)
pts = g.reshape(-1, 3)


def signed(points, normals):
    d, i = cKDTree(points).query(pts, workers=-1)
    plane = ((pts - points[i]) * normals[i]).sum(1)
    near = np.abs(plane) * 1.0
    return np.where(d < 0.02, np.sign(plane) * np.maximum(near, d * 0.0), np.sign(plane) * d)


def dense(P, N):                                                             # 加密采样点，减小最近点误差
    out_p, out_n = [], []
    for a_, b_ in ((0, 0), (0, .5), (.5, 0), (.5, .5)):
        f = lambda A: (A * (1 - a_) + np.roll(A, -1, 1) * a_)[:-1] * (1 - b_) + (A * (1 - a_) + np.roll(A, -1, 1) * a_)[1:] * b_
        out_p.append(f(P).reshape(-1, 3)); n = f(N).reshape(-1, 3); out_n.append(n / np.linalg.norm(n, axis=1, keepdims=True))
    return np.concatenate(out_p), np.concatenate(out_n)


field = np.full(len(pts), 1e9)
for q, n in zip(legs, nrms):
    field = np.minimum(field, np.maximum(signed(*dense(q, n)), pts[:, 1] - 0.89))     # 大腿顶端是开口的，往上不算身体
ell = np.stack([np.interp(pts[:, 1], yy, lin[:, k]) for k in range(3)], 1)
rad = np.hypot(pts[:, 0] / ell[:, 0], (pts[:, 2] - ell[:, 2]) / ell[:, 1])
side = (rad - 1) * np.minimum(ell[:, 0], ell[:, 1]) * np.where(rad > 1, 1.25, 1)
field = np.minimum(field, np.maximum(side, LIN[-1, 0] - pts[:, 1]))
field = field.reshape(dims)                                                  # [x][y][z]
RANGE = 0.3

# ---------------------------------------------------------------- 环境遮蔽：从每个顶点朝半球各方向沿距离场走
rng = np.random.default_rng(3)
dirs = rng.normal(size=(56, 3)); dirs /= np.linalg.norm(dirs, axis=1, keepdims=True)


def ao(P, N):
    p, n = P.reshape(-1, 3), N.reshape(-1, 3)
    acc, wsum = np.zeros(len(p)), np.zeros(len(p))
    for d in dirs:
        c = n @ d
        w = np.clip(c, 0, 1); vis = np.ones(len(p))
        for t in (0.012, 0.024, 0.045, 0.08, 0.13):
            q = p + n * 0.003 + d * t
            v = map_coordinates(field, ((q - lo) / H).T, order=1, mode="nearest")
            v = np.minimum(v, q[:, 1] + 0.004)                              # 地面
            vis = np.minimum(vis, np.clip(0.5 + v / (0.55 * t), 0, 1))
        acc += w * vis; wsum += w
    k = (acc / wsum).reshape(P.shape[:2])
    k = np.concatenate([k[:, -8:], k, k[:, :8]], 1)
    return gaussian_filter1d(gaussian_filter1d(k, 1.6, axis=1), 1.6, axis=0)[:, 8:-8]


occ = [ao(q, n) for q, n in zip(legs, nrms)]
print("AO", [(o.min().round(2), o.max().round(2)) for o in occ])

os.makedirs(OUT, exist_ok=True)
np.stack(legs).astype(np.float32).tofile(os.path.join(OUT, "leg_pos.bin"))
np.stack(nrms).astype(np.float32).tofile(os.path.join(OUT, "leg_nrm.bin"))
(np.clip(np.stack(occ), 0, 1) * 255).astype(np.uint8).tofile(os.path.join(OUT, "leg_ao.bin"))
(np.clip(field.transpose(2, 1, 0) / RANGE, -1, 1) * 32767).astype(np.int16).tofile(os.path.join(OUT, "sdf.bin"))
np.concatenate(sp).astype(np.float32).tofile(os.path.join(OUT, "shoe_pos.bin"))
np.concatenate(si).astype(np.uint32).tofile(os.path.join(OUT, "shoe_idx.bin"))
json.dump({
    "sdf": {"dims": [int(d) for d in dims], "origin": lo.tolist(), "cell": H, "range": RANGE},
    "leg": {"cols": COLS, "rows": ROWS, "subdiv": SUBDIV, "simCols": SIM_COLS, "simRows": SIM_ROWS, "length": round(float(length), 5)},
    "toeRow": TOE_ROW, "vampRow": VAMP_ROW, "shoe": counts,
    "lining": LIN.tolist(),
}, open(os.path.join(OUT, "meta.json"), "w"), indent=1)
print("导出完成", ROWS, "x", COLS, "length %.3f" % length)

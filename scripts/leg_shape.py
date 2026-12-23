"""腿的截面表、塑形和摆姿势。build_legs.py（腿、鞋、距离场）和 build_foot.py（脚）共用。

坐标：Y 朝上，Z 朝前，单位米。每条腿是一张 行 × 列 的规则网格：
  列 = 绕腿一圈（从腿后正中的背缝开始，按弧长均分，所以针织纵行的间距处处均匀）
  行 = 从大腿根沿腿走到脚尖
"""
import os
import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator
from scipy.ndimage import gaussian_filter1d, map_coordinates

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


POSES = [
    (-1, (-0.0865, 0.897, 0.004), 3.9, 2.0, 11.5, 21.0, 9.0),        # 右腿：放松，膝盖微屈向前
    (+1, (0.0865, 0.900, 0.000), 3.4, 2.6, 0.0, 1.0, 7.0),           # 左腿：承重
]
SOLE = 0.0042                                                               # 鞋底厚度：脚悬在地面上一点点

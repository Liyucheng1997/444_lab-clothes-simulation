"""脚的细部：大形修正（跟腱收腰、足跟后凸）和皮下结构（伸肌腱、静脉、关节褶、血色分布）。单位米，y 从脚底算起。"""
import numpy as np
from leg_shape import smooth

mm = .001
bell = lambda x, c, w: np.exp(-((x - c) / w) ** 2)


def sculpt(P, y):
    """跟腱从侧面看应当内凹、从后面看应当收窄，足跟再圆圆地凸出来"""
    P = P.copy(); x, z = P[:, 0], P[:, 2]
    back = smooth(-.008, -.040, z)
    waist = bell(y, .116, .034)
    P[:, 2] += back * waist * 5.2 * mm - smooth(-.015, -.045, z) * bell(y, .031, .020) * 3.0 * mm
    P[:, 0] -= smooth(-.014, -.044, z) * waist * .24 * x
    # 踝骨与跟腱之间的凹陷；内踝略高、略靠前
    for s, cy, cz in ((-1, .083, -.030), (1, .076, -.033)):
        P[:, 0] -= s * smooth(.006, .02, s * x) * bell(y, cy, .017) * bell(z, cz, .011) * 1.6 * mm
    return P


def petite(P, y):
    """收短：足弓以前略缩短，脚趾再缩两成，前掌略收窄。踝以上不动，仍与小腿接得上"""
    P = P.copy(); x, z = P[:, 0].copy(), P[:, 2].copy(); low = 1 - smooth(.048, .100, y)
    toe = np.maximum(z - .118, 0); soft = toe * toe / (toe + .010)                                      # 从趾根起平滑地开始缩
    P[:, 2] = z - low * (.055 * np.maximum(z, 0) * smooth(0, .05, z) + .20 * soft)
    P[:, 0] = x * (1 - .05 * low * smooth(.02, .09, z))
    return P


def polyline(p, pts):
    """点到折线的平面距离，以及沿线的 0..1 参数"""
    pts = np.asarray(pts, float); seg = np.linalg.norm(np.diff(pts, axis=0), axis=1); s = np.r_[0, np.cumsum(seg)]
    best, par = np.full(len(p), 9.), np.zeros(len(p))
    for a, b, l, s0 in zip(pts[:-1], pts[1:], seg, s):
        t = np.clip(((p - a) @ (b - a)) / l ** 2, 0, 1); d = np.linalg.norm(p - a - t[:, None] * (b - a), axis=1); m = d < best
        best[m] = d[m]; par[m] = (s0 + t[m] * l) / s[-1]
    return best, par


def curve(*pts, n=24):
    """Catmull-Rom"""
    p = np.asarray(pts, float) * mm; p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]]); out = []
    for i in range(1, len(p) - 2):
        for t in np.linspace(0, 1, n, endpoint=False):
            out.append(.5 * (2 * p[i] + (p[i + 1] - p[i - 1]) * t + (2 * p[i - 1] - 5 * p[i] + 4 * p[i + 1] - p[i + 2]) * t * t + (3 * p[i] - p[i - 1] - 3 * p[i + 1] + p[i + 2]) * t ** 3))
    return np.array(out + [p[-2]])


def detail(P, N, y, piv, toe, nail):
    """返回 起伏(米)、血色、静脉、褶(沿趾坐标, 强度)。toe[i] = 所属脚趾，-1 为脚身"""
    x, z = P[:, 0], P[:, 2]; plan = P[:, [0, 2]]; up = smooth(.15, .75, N[:, 1]); skin = 1 - nail
    h = np.zeros(len(P)); blush = np.zeros(len(P)); vein = np.zeros(len(P)); fold = np.zeros((len(P), 2))
    root = np.array([-.004, .046])
    # 伸肌腱：从踝前散开到五根趾，拇长伸肌腱最明显
    for t, (amp, wid) in enumerate(((.30, 3.0), (.17, 2.4), (.16, 2.3), (.14, 2.3), (.08, 2.3))):
        a, b = root + [.0022 * t - .003, 0], piv[1 + t * 3][[0, 2]]
        d, s = polyline(plan, [a, a * .5 + b * .5 + [(t - 2) * .0009, 0], b, piv[2 + t * 3][[0, 2]]])
        h += amp * mm * bell(d, 0, wid * mm) * smooth(.12, .42, s) * smooth(1., .80, s) * up
        h -= .05 * mm * bell(d, 4.6 * mm, 2.2 * mm) * smooth(.45, .62, s) * smooth(.95, .8, s) * up
    # 静脉：足背静脉弓、内侧大隐静脉起始段和几条属支
    lines = [curve((-27, 82), (-15, 72), (0, 69), (14, 64), (27, 52)), curve((-27, 82), (-26, 58), (-24, 38), (-25, 18)), curve((27, 52), (24, 34), (19, 16)),
             curve((0, 69), (3, 54), (-3, 40), (-10, 26)), curve((14, 64), (18, 78), (17, 92)), curve((-6, 70), (-3, 84), (-6, 98)), curve((-20, 48), (-10, 53), (3, 54))]
    for line, a in zip(lines, (.75, .8, .5, .6, .45, .4, .4)):
        line = line + np.stack([np.sin(line[:, 1] * 190 + a * 9), np.cos(line[:, 0] * 230 + a * 7)], 1) * .0016
        d, s = polyline(plan, line); e = smooth(0, .12, s) * smooth(1, .86, s) * smooth(-.15, .45, N[:, 1]) * smooth(.03, .045, y)
        h += .10 * a * mm * bell(d, 0, 1.6 * mm) * e; vein = np.maximum(vein, a * bell(d, 0, 1.9 * mm) * e)
    # 趾背的关节褶、趾尖与关节的血色
    for t in range(5):
        m = toe == t
        for s in (1, 2) if t else (1,):
            c, e = piv[1 + t * 3 + s], (piv[2 + t * 3 + s] if s < 2 and t else None)
            ax = (e - c) if e is not None else (c - piv[t * 3 + s]); ax = ax / np.linalg.norm(ax); q = (P[m] - c) @ ax
            half = (4.6 if t == 0 else 3.4 if s == 1 else 2.8) * mm; dorsal = smooth(.1, .75, N[m] @ np.cross(ax, [1, 0, 0])) if np.cross(ax, [1, 0, 0])[1] > 0 else smooth(.1, .75, -(N[m] @ np.cross(ax, [1, 0, 0])))
            k = bell(q, 0, half) * dorsal * skin[m]; pick = k > fold[m, 1]; f = fold[m]; f[pick] = np.column_stack([q, k])[pick]; fold[m] = f
            blush[m] = np.maximum(blush[m], .55 * bell(q, 0, 1.3 * half) * dorsal)
        tip = piv[3 + t * 3]; ax = tip - piv[2 + t * 3]; ax /= np.linalg.norm(ax); q = (P[m] - tip) @ ax
        blush[m] = np.maximum(blush[m], .85 * smooth(-.004, .012, q))
        # 甲面：褶的两个通道改存 沿甲 0..1（甲根到甲尖）和 横向 -1..1
        g = m & (nail > .5); a = (P[g] - tip) @ ax; fit = np.polyfit(a, x[g], 1); b = x[g] - np.polyval(fit, a)
        rim = m & (np.linalg.norm(P - P[g].mean(0), axis=1) < np.linalg.norm(P[g] - P[g].mean(0), axis=1).max() + .002) & (fold[:, 1] < .05); a2 = (P[rim] - tip) @ ax
        fold[rim] = np.column_stack([(a2 - a.min()) / np.ptp(a), np.zeros(rim.sum())])
        fold[g] = np.column_stack([(a - a.min()) / np.ptp(a), b / np.abs(b).max()])
    blush = np.maximum(blush, .60 * smooth(.098, .140, z))                                                                              # 整个趾部都比脚背粉
    sole = smooth(-.2, -.8, N[:, 1])
    blush = np.maximum(blush, .75 * smooth(-.030, -.050, z) * smooth(.052, .022, y))                                                    # 足跟
    blush = np.maximum(blush, .60 * sole * np.clip(bell(z, .098, .022) + smooth(-.01, -.03, z), 0, 1))                                   # 跖球、跟底
    blush = np.maximum(blush, .50 * (bell(z, .100, .015) * bell(y, .020, .014) * smooth(.022, .032, np.abs(x))))                        # 第一、第五跖骨头外侧
    for c, a in (((-.036, .088, -.002), .32), ((.034, .078, -.012), .36)):                                                                # 内外踝
        blush = np.maximum(blush, a * np.exp(-(((x - c[0]) / .012) ** 2 + ((y - c[1]) / .014) ** 2 + ((z - c[2]) / .012) ** 2)))
    return h * skin, blush * skin, vein * skin, fold

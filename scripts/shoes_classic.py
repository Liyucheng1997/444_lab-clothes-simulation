"""第一批鞋：帆布鞋与踩跟半拖、厚底板鞋、德训鞋、雪地靴与雪地拖、洞洞鞋、凉拖、毛绒拖鞋。每个函数做一款（或共用鞋楦的两款），由 build_shoes.py 调用。单位毫米。"""
from shoe_kit import *
from crush import crush_cached


def canvas():
    # 帆布鞋：平直的硫化底，细长低矮的鞋头，窄开口一直开到橡胶头跟前
    PC = plan(pline((-47, -29), (-10, -31), (40, -27.5), (100, -33), (138, -33), (196, -28)), pline((-47, 29), (-10, 32), (40, 35), (88, 43), (128, 47.5), (196, 40)), -47, 196, 5, toe_r=50, toe_p=2.15)
    RC = [(62, 98), (84, 81), (110, 62), (136, 48), (153, 41), (164, 36)]; zeyes = [70, 80.5, 91, 101.5, 112, 122.5, 133, 143]
    HEELBED = pline((-20, -4.8), (18, -4.8), (46, -1.5))      # 踩塌的后帮垫在脚跟下面，鞋垫让出位置
    def chuck(shoe, collar, mule):
        shoes[shoe] = []; L, n, _, mid = PC; U = Upper(L, n, mid, RC, collar, 62, pline((-47, .95), (0, 1.0), (24, 1.06), (42, 1.16), (62, 1.12)), front=15, dome=32, rise=.50, reach=.66, bulge=.8, lean=2.5); w = pline((62, 12), (100, 10), (146, 7)); front = pline((6, 74), (14, 82), (24, 99), (35, 122), (48, 141))
        make(shoe, "canvas", U, [lambda D: D["z"] - 158 - .010 * (D["x"] - 5) ** 2, lambda D: front(D["y"]) - D["z"], lambda D: np.minimum(w(D["z"]) - np.abs(D["rd"]), np.minimum(148 - D["z"], D["z"] - 25)), lambda D: np.minimum(7 - np.abs(D["x"]), -D["z"]), lambda D: D["te"], lambda D: np.minimum(w(D["z"]) + 11 - np.abs(D["rd"]), np.minimum(153 - D["z"], D["z"] - 25))], 1.8, mule=mule, posed=(posed := crush_cached(U.S, L, SKIN / M, SKN, lambda x, z: HEELBED(z), lambda z: np.full(np.shape(z), 14.6)) if mule else None))
        lace_up(shoe, U, zeyes, w, 2.7, eyelet=2.6, tongue=(17, 1.0), mule=mule)
        top = lambda z: np.interp(z, [-.047, .10, .135, .165, .196], [15, 15, 16, 19, 20])
        under_sole(shoe, "foxing", PC, lambda z: [(-2.5, (t := top(z)) - .3), (.2, t), (1.1, t - .9), (1.5, t - 2.4), (1.6, 6), (1.6, -5), (1.6, -12), (1.1, -13.6), (-.2, -14.2), (-3, -14.3)], spring=(6, 1), bed=insole if mule else None, flap=1. if mule else None)
        return posed
    insole = lambda xz, k, y: HEELBED(xz[:, 1] / M) * M
    kc = pline((-47, 62), (-38, 59), (-18, 50), (8, 48), (32, 63), (50, 85), (62, 98)); chuck("canvas", kc, False); conceal("canvas", kc, 62)
    posed = chuck("canvasMule", kc, True)
    edge_ = posed[-1][(posed[-1][:, 2] > -5) & (posed[-1][:, 2] < 64)]; kz = np.arange(8, 62, 4.); km = pline(*[(z, gaussian_filter1d([edge_[np.abs(edge_[:, 2] - q) < 5, 1].min() if (np.abs(edge_[:, 2] - q) < 5).any() else 14 for q in kz], 1)[i]) for i, z in enumerate(kz)], (62, 98)); hides["canvasMule"] = inside(km, 14); print("踩塌后的鞋口高度", [int(km(z)) for z in (10, 20, 30, 40, 50, 60)])


def court():
    # 厚底板鞋：杯底厚实，鞋头饱满带透气孔，后跟高、鞋口软包
    PA = plan(pline((-48, -30), (-10, -33), (40, -30), (100, -35), (138, -36), (197, -31)), pline((-48, 30), (-10, 34), (40, 38), (88, 46), (128, 50), (197, 44)), -48, 197, 6, toe_r=50, toe_p=2.35)
    shoes["court"] = []; L, n, _, mid = PA; ka = pline((-48, 76), (-38, 74), (-20, 60), (4, 54), (28, 66), (46, 86), (60, 101)); U = Upper(L, n, mid, [(60, 101), (84, 86), (112, 68), (138, 54), (152, 47), (161, 42)], ka, 60, pline((-48, .94), (0, 1.0), (24, 1.06), (42, 1.16), (62, 1.12)), front=15, dome=36, rise=.62, reach=.60, bulge=1.6, lean=3); wa = pline((60, 13), (100, 11), (140, 8.5)); c = U.coords()
    U.displace(2.6 * np.exp(-((c["te"] - 9) / 8) ** 2))
    g1 = pline((4, 88), (18, 97), (34, 115), (48, 131), (60, 138)); g2 = pline((4, 20), (20, 16), (40, 0), (58, -18), (80, -30)); wing = shape((84, 8), (66, 21), (44, 33), (16, 42), (-22, 46), (-24, 53), (12, 53), (44, 46), (72, 31), (96, 8))
    make("court", "leather", U, [lambda D: 26 * (1 - np.sqrt(((D["z"] - 151) / 21) ** 2 + (D["rd"] / 27) ** 2)), lambda D: D["z"] - g1(D["y"]), lambda D: np.minimum(wa(D["z"]) - np.abs(D["rd"]), np.minimum(141 - D["z"], D["z"] - 25)), lambda D: np.minimum(wa(D["z"]) + 13 - np.abs(D["rd"]), np.minimum(148 - D["z"], D["z"] - 25)), lambda D: g2(D["y"]) - D["z"], lambda D: np.minimum(D["y"] - 57 - .25 * (D["z"] + 48), -24 - D["z"]), wing, lambda D: D["te"]], 3.4)
    lace_up("court", U, [69, 80, 91, 102, 113, 124, 135], wa, 3.3, tongue=(15, 3.4), slant=2.2)
    under_sole("court", "cup", PA, lambda z: [(-2.5, (t := np.interp(z, [-.048, .05, .13, .17, .197], [13, 11, 13, 17, 19])) - .3), (.3, t), (1.6, t - .8), (2.4, t - 2.6), (2.6, 2), (2.9, -8), (3.0, -(h := np.interp(z, [-.048, .02, .12, .197], [23, 21, 18, 17])) + 3), (2.4, -h + .8), (.8, -h), (-3, -h)], spring=(8, 3)); conceal("court", ka, 60)


def trainer():
    # 德训鞋：薄生胶底，麂皮 T 字鞋头，身形修长
    PT = plan(pline((-47, -28.5), (-10, -30.5), (40, -27), (100, -33), (138, -33), (198, -27)), pline((-47, 28.5), (-10, 31.5), (40, 34.5), (88, 43), (128, 47), (198, 38)), -47, 198, 5, toe_r=56, toe_p=2.05)
    shoes["trainer"] = []; L, n, _, mid = PT; kt = pline((-47, 71), (-38, 67), (-20, 53), (6, 49), (30, 63), (48, 84), (60, 98)); U = Upper(L, n, mid, [(60, 98), (84, 81), (112, 62), (138, 46), (154, 36), (165, 30)], kt, 60, pline((-47, .95), (0, 1.0), (24, 1.06), (42, 1.16), (62, 1.12)), front=15, dome=33, rise=.50, reach=.64, bulge=1.0, lean=3); c = U.coords(); U.displace(1.8 * np.exp(-((c["te"] - 8) / 7) ** 2))
    wt = pline((60, 12), (100, 10), (142, 7)); g = pline((92, 2), (106, 10), (124, 21), (142, 31), (156, 37), (166, 48)); side_ = shape((20, 4), (24, 24), (33, 44), (44, 60), (58, 75), (72, 74), (72, 52), (68, 28), (66, 4)); g3 = pline((-47, 44), (-30, 43), (-12, 56))
    make("trainer", "leather", U, [lambda D: np.maximum(np.minimum(D["z"] - 92, g(D["z"]) - D["y"]), np.minimum(np.interp(D["z"], [136, 168], [8.5, 15]) - np.abs(D["rd"]), D["z"] - 136)), side_, lambda D: np.minimum(wt(D["z"]) - np.abs(D["rd"]), np.minimum(137 - D["z"], D["z"] - 25)), lambda D: np.minimum(wt(D["z"]) + 11.5 - np.abs(D["rd"]), np.minimum(149 - D["z"], D["z"] - 25)), lambda D: np.minimum(D["y"] - g3(D["z"]), -20 - D["z"]), lambda D: D["te"]], 2.8)
    lace_up("trainer", U, [69, 79, 89, 99, 109, 119, 129], wt, 2.9, tongue=(20, 2.6), slant=2.4)
    under_sole("trainer", "gum", PT, lambda z: [(-2.5, (t := np.interp(z, [-.047, .05, .13, .17, .198], [10, 8, 9.5, 13, 15])) - .3), (.2, t), (1.3, t - .7), (1.9, t - 2.2), (2.1, 0), (2.0, -6), (1.5, -(h := np.interp(z, [-.047, .1, .198], [13, 11, 10])) + 1), (.2, -h), (-3, -h)], spring=(7, 2)); conceal("trainer", kt, 60)


def boot():
    # 雪地靴：直筒、圆鼓的鞋头，外翻缝线，靴口只露一线羊毛
    PB = plan(pline((-54, -33), (-10, -36), (40, -33), (100, -38), (138, -38.5), (200, -33)), pline((-54, 33), (-10, 37), (40, 41), (88, 49), (128, 53), (200, 46)), -54, 200, 7, toe_r=58, toe_p=2.2, heel_r=38)
    shoes["boot"] = []; L, n, _, mid = PB
    U = Boot(L, mid, [(200, 2), (201.5, 13), (199, 27), (190, 40), (173, 50), (150, 58), (124, 67), (100, 77), (81, 88), (68, 100), (60, 113), (57, 126), (57, 139)], [(-54, 2), (-54, 30), (-52, 70), (-52, 139)], (46, 57, -52)); c = U.coords(); a = np.arctan2(c["x"], c["z"])
    U.displace(1.5 * np.exp(-((c["y"] - 92 - 5 * np.cos(a)) / 12) ** 2) * np.sin(c["y"] / 5.2 + .9 * np.sin(2 * a)) * (.6 + .4 * np.sin(3 * a + 1)) + 1.4 * np.sin(c["y"] / 21 + 2 * np.sin(a)) * ss(40, 80, c["y"]) * ss(136, 120, c["y"]))
    vs = pline((10, 73), (30, 80), (48, 92), (62, 108)); hc = pline((-54, 70), (-36, 68), (-14, 54), (6, 36), (14, 30))
    make("boot", "suede", U, [lambda D: np.where(D["z"] > 13, D["y"] - vs(D["z"]), 12), lambda D: D["z"] - 13, lambda D: np.where(D["z"] < 13, hc(D["z"]) - D["y"], -12), lambda D: D["te"]], 5, depth=40)
    under_sole("boot", "wrap", PB, WRAP, spring=(0, 0)); under_sole("boot", "eva", PB, EVA, spring=(5, 2), notch=notch); hides["boot"] = lambda x, y, z: 128 * M - y

    ribbon("boot", "tab", [(heelz(U, 88) - .6, 88), (heelz(U, 95) - .9, 95), (heelz(U, 102) - 2.2, 102), (heelz(U, 113) - 8.5, 113), (heelz(U, 126) - 9.5, 126), (heelz(U, 138) - 5.5, 139), (heelz(U, 139) + 2.5, 143.6), (heelz(U, 139) + 6.6, 138), (heelz(U, 139) + 6.4, 126)], 7.5, 1.0)

    # —— 雪地拖：松糕底、鞋口一圈翻毛，后跟全露，靠一条松紧带勒住
    shoes["bootMule"] = []; kb = pline((-54, 6), (-14, 6), (2, 13), (20, 40), (44, 74), (67, 92)); U = Upper(L, n, mid, [(67, 92), (88, 84), (110, 74), (136, 63), (154, 53)], kb, 67, pline((-54, 1), (10, 1), (40, 1.08), (67, 1.06)), dome=46, rise=.62, reach=.62, bulge=2.2, tight=1.3, front=20)
    make("bootMule", "suede", U, [lambda D: 2.0 - (np.abs(D["rd"]) * (1 - (b6 := ss(122, 158, D["z"]))) + np.minimum(np.abs(D["rd"]), np.abs(D["x"] - U.cx(D["z"]))) * b6), lambda D: D["te"]], 4.6, mule=True)
    tall = lambda z: np.interp(z, [-.054, .02, .12, .2], [45, 43, 39, 35]); notch6 = lambda u, z: 2.0 * ss(.18, .34, np.abs((u / 10.5) % 1 - .5))
    under_sole("bootMule", "wrap", PB, WRAP, spring=(0, 0), flap=1.)
    under_sole("bootMule", "eva", PB, lambda z: [(-3, 3), (1.4, 3.4), (2.1, 2), (2.2, -3), (2.6, -16), (3.2, -30), (3.4, -tall(z) + 6), (2.6, -tall(z) + 1), (1.6, -tall(z)), (-3, -tall(z) - .2)], spring=(13, 3), notch=notch6, bed=lambda xz, k, y: cup(4, 1.5)(xz, k, y) - 1.5 * mm, flap=1.); hides["bootMule"] = inside(kb, 14, 66)
    c = U.coords(); lift6 = seam(U.S + U.N * 4.5); far6 = dense(np.repeat(seam(c["te"][..., None]), 3, -1))[:, 0]; cuff = dense(lift6); cuff = cuff[(far6 < 25) & (cuff[:, 1] > 15)]                              # 翻毛领：贴着鞋口、宽约三指的一条软垫
    rim6 = smooth_curve([(a[0], a[1]) for a in (L - n * 5.)], 1200, closed=True); rim6 = np.column_stack([rim6[:, 0], np.full(1200, 10.5), rim6[:, 1]]); rim6 = rim6[rim6[:, 2] < 34]                                                # 鞋垫后缘露出的一圈羊毛
    G_ = Grid((-62, -4, -66), (72, 118, 112), 2.4); q_ = np.stack([G_.x, G_.y, G_.z], -1).reshape(-1, 3); dist6 = lambda A: cKDTree(A).query(q_)[0].reshape(G_.x.shape); foot_ = G_.cloud(SKIN / M, SKN, blur=1.)
    F = smax(smin(gaussian_filter(dist6(cuff), .8) - 6.5, gaussian_filter(dist6(rim6), .5) - 4., 5.), -(foot_ - .8), 3.); P, T, N = G_.surface(F); fuzz = np.clip((G_.at(foot_, P) - .6) / 10, .08, 1) * np.where(P[:, 2] < 4, .62 * ss(-.75, -.1, N[:, 1]), .35 + .65 * ss(-.95, -.35, N[:, 1])); a_ = np.abs(N); uvf = np.where((a_[:, 0] > a_[:, 1])[:, None], P[:, [2, 1]], P[:, [0, 2]])
    fl6 = np.maximum(strapped(P * M), ss(36, 10, P[:, 2])); part("bootMule", "plush", P * M, T, N, uvf * M, flap=fl6, rigid=True, N=N); part("bootMule", "fur", P * M, T, N, uvf * M, flap=fl6, rigid=True, N=N, st=np.column_stack([fuzz, fuzz * 0]))
    heel_band("bootMule", 57, 45, 36, 11.5, 1.5)


def clog():
    # 洞洞鞋：用「213_Crocs鞋子」项目的模型（import_clog.mjs 提取），这里只负责合脚：缩放、鞋垫找平、后跟带让开脚跟
    shoes["clog"] = []; raw_ = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "clog_scan.bin"), "rb").read(); cn, cm = np.frombuffer(raw_, "<u4", 2); cp = np.frombuffer(raw_, "<f4", cn * 3, 8).reshape(-1, 3).astype(float); cu = np.frombuffer(raw_, "<f4", cn * 2, 8 + cn * 24).reshape(-1, 2); ci = np.frombuffer(raw_, "<u4", cm, 8 + cn * 32).reshape(-1, 3).astype(int)
    SC, SH = 264., 1.06                                                          # 1 个模型单位 = 264 毫米，脚背处略抬高
    bed_ = np.interp(cp[:, 0], [-.45, -.35, -.25, -.15, -.05, .05, .15, .25, .35, .45], [-.075, -.075, -.086, -.090, -.097, -.110, -.119, -.116, -.103, -.098]); lift_ = np.where(cp[:, 1] > bed_, cp[:, 1] - bed_, (cp[:, 1] - bed_) / (bed_ + .199) * .088)
    Q = np.column_stack([-cp[:, 2] * SC + 7, lift_ * SC * np.where(lift_ > 0, SH, 1) - .6, (cp[:, 0] + .489) * SC - 56]); strap_ = ss(24, 40, Q[:, 1]) * ss(8, -22, Q[:, 2]); Q[:, 2] -= 7 * strap_
    # 鞋面比脚背矮的地方平滑抬高：在 (x, z) 网格上比较两者的高度
    from scipy.ndimage import gaussian_filter, maximum_filter
    gx, gz = np.meshgrid(np.arange(-44, 60, 3.), np.arange(56, 200, 3.)); cells = np.column_stack([gx.ravel(), gz.ravel()])
    def roof(P):                                                                 # 每格的最高点
        t = cKDTree(P[:, [0, 2]]); return np.array([P[k, 1].max() if k else 0 for k in t.query_ball_point(cells, 4.)]).reshape(gx.shape)
    foot_ = roof(SKIN[SKIN[:, 1] > 15 * M] / M) - 9 * ss(118, 145, gz); lack = np.clip(foot_ - roof(Q[(Q[:, 1] > 12) & (Q[:, 2] > 50)]) + 5.5, 0, 16) * (foot_ > 20); lack *= 1 - .75 * ss(104, 130, gz); lack = gaussian_filter(maximum_filter(lack, 5), 3.0, mode="nearest")
    at_ = lambda A, P: map_coordinates(A, [(P[:, 2] - 56) / 3, (P[:, 0] + 44) / 3], order=1, mode="nearest"); Q[:, 1] += at_(lack, Q) * ss(14, 40, Q[:, 1]) * ss(38, 62, Q[:, 2]); print("洞洞鞋鞋面最多抬高 %.1f mm" % lack.max())
    room = gaussian_filter(roof(Q[(Q[:, 1] > 12) & (Q[:, 2] > 50)]), .6)
    # 后跟带外侧磨平：同一位置的点（贴图接缝处有重复）先合并再抹
    key, wi = np.unique(np.round(Q, 3), axis=0, return_inverse=True); wi = wi.ravel(); e_ = np.concatenate([wi[ci][:, [0, 1]], wi[ci][:, [1, 2]], wi[ci][:, [2, 0]]]); e_ = np.concatenate([e_, e_[:, ::-1]]); from scipy.sparse import coo_matrix, diags
    A_ = coo_matrix((np.ones(len(e_)), (e_[:, 0], e_[:, 1])), shape=(len(key),) * 2).tocsr(); A_.data[:] = 1; A_ = diags(1 / np.maximum(A_.sum(1).A1, 1)) @ A_; band_ = (ss(36, 40, key[:, 1]) * ss(-46, -51, key[:, 2]) * ss(34, 28, np.abs(key[:, 0] - 5)))[:, None]
    for _ in range(400): key = key + band_ * .6 * (A_ @ key - key)
    Q = key[wi]; nk = vnormals(key, wi[ci]); nk[np.linalg.norm(nk, axis=1) < .5] = [0, 1, 0]
    part("clog", "clog", Q * M, ci, nk[wi], flap=1 - .45 * strap_, rigid=True, N=nk[wi], st=cu)
    holes_ = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "clog_holes.json"))); fit_ = lambda p: np.column_stack([-p[:, 2] * SC + 7, (h_ := (p[:, 1] - np.interp(p[:, 0], [-.05, .05, .15, .25, .35, .45], [-.097, -.110, -.119, -.116, -.103, -.098])) * SC * SH - .6) + at_(lack, np.column_stack([-p[:, 2] * SC + 7, h_, (p[:, 0] + .489) * SC - 56])) * ss(14, 40, h_) * ss(38, 62, (p[:, 0] + .489) * SC - 56), (p[:, 0] + .489) * SC - 56])
    hc_, ha_ = np.array([h["center"] for h in holes_]), np.array([h["axis"] for h in holes_]); a0 = fit_(hc_); ax_ = fit_(hc_ + ha_ * .01) - a0; ax_ /= np.linalg.norm(ax_, axis=1, keepdims=True); hj, hw = bones(a0 * M, np.ones(len(a0)))
    meta["clog"] = {"holes": [{"p": (a0[i] * M + [0, FL, 0]).round(5).tolist(), "n": ax_[i].round(4).tolist(), "r": round(h["radius"] * SC * M, 5), "t": round(h["thickness"] * SC * M, 5), "w": hw[i].round(4).tolist(), "j": hj[i].tolist()} for i, h in enumerate(holes_) if h["axis"][1] > .5]}                      # 侧面的方形透气孔插不住，只要鞋面上的圆孔
    print("洞洞鞋孔位到最近鞋面点的距离 mm：", np.round(cKDTree(Q).query(a0)[0], 1).tolist(), "半径", [round(h["radius"] * SC, 1) for h in holes_])
    hides["clog"] = lambda x, y, z: (lambda P: np.minimum(np.minimum(P[:, 1] - at_(room, P) + 15, P[:, 2] - 66), P[:, 1] - 30) * M)(np.column_stack([x, y, z]) / M)      # 贴着鞋面的脚背不画，免得动起来顶穿


def slide():
    # 凉拖：厚实的发泡底，窝着脚的边沿，鞋面从鞋底里长出来
    PL = plan(pline((-55, -35), (-10, -37), (40, -35), (100, -42), (138, -42.5), (192, -36)), pline((-55, 35), (-10, 38), (40, 44), (88, 54), (128, 58), (192, 50)), -57, 193, 8, toe_r=62, toe_p=2.3, heel_r=40); L, n, _, mid = PL
    sf, sb = (lambda s, y: 130 - 19 * s ** 2 + 12 * np.exp(-(y + 2) / 11)), (lambda s, y: 80 - 13 * s ** 2 - 12 * np.exp(-(y + 2) / 12))
    shoes["slide"] = []; G_, P, T, N, _, near_ = molded(1.7, L, n, mid, 8., lambda z: -29 + 7 * ss(125, 195, z) ** 1.5 + 3 * ss(-30, -58, z) ** 1.5 + 1.5 * ss(-20, 70, z), 13., sf, sb, 1.4, 8.4, 6.5, 9.)
    on = ss(1.5, -3, near_) * ss(3, 9, P[:, 1]); face = ss(-11, -15, plan_distance(L, n, P[:, 0], P[:, 2])) * (N[:, 1] > .3) * ss(12, 9, P[:, 1]) * ss(2, 9, near_); U_ = arc_across(P, 7.); per = np.arctan2(P[:, 0] - 6, P[:, 2] - 68)
    part("slide", "slide", P * M, T, N, np.column_stack([U_, P[:, 2]]) * M, flap=flap_of(P), rigid=True, N=N, st=np.column_stack([on, face])); meta["slide"] = {}; hides["slide"] = lap(sf, sb)


def fluffy():
    # 毛绒拖鞋：鞋面和鞋垫、鞋底侧面都包着毛，底下一层薄橡胶
    PF = plan(pline((-55, -35), (-10, -37), (40, -35), (100, -42), (138, -42.5), (190, -36)), pline((-55, 35), (-10, 38), (40, 44), (88, 53), (128, 57), (190, 49)), -56, 190, 8, toe_r=60, toe_p=2.3, heel_r=40); L, n, _, mid = PF
    ff, fb = (lambda s, y: 128 - 18 * s ** 2 + 5 * np.exp(-(y + 2) / 11)), (lambda s, y: 76 - 13 * s ** 2 - 5 * np.exp(-(y + 2) / 12))
    shoes["fluffy"] = []; G_, P, T, N, foot_, near_ = molded(2.5, L, n, mid, 6., lambda z: np.full(np.shape(z), -15.) + 6 * ss(135, 192, z) ** 1.5, 11., ff, fb, 1.2, 9., 8., 8.)
    room_ = G_.at(foot_, P); fuzz = np.clip((room_ - .4) / 9, .10, 1) * (1 - .5 * ss(-9, -14, P[:, 1])) * np.where(N[:, 1] < -.6, .15, 1); on = ss(2, -3, near_) * ss(3, 9, P[:, 1]); U_ = arc_across(P, 7.); a_ = np.abs(N); uvf = np.where((on > .5)[:, None], np.column_stack([U_, P[:, 2]]), np.where((a_[:, 1] > .7)[:, None], P[:, [0, 2]], np.column_stack([np.where(a_[:, 0] > a_[:, 2], P[:, 2], P[:, 0]), P[:, 1]])))
    under_sole("fluffy", "slide", PF, lambda z: [(-6, -11), (-1.5, -11), (.2, -11.6), (.6, -13), (.6, -17), (.3, -20.5), (-1.2, -22), (-4, -22)], spring=(6, 2), flap=1.)
    part("fluffy", "plush", P * M, T, N, uvf * M, flap=flap_of(P), rigid=True, N=N); part("fluffy", "fur", P * M, T, N, uvf * M, flap=flap_of(P), rigid=True, N=N, st=np.column_stack([fuzz, on])); meta["fluffy"] = {}; hides["fluffy"] = lap(ff, fb)

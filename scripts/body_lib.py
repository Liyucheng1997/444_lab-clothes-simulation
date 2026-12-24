"""人物网格的公共部分：读取 body_src.npz、对齐腿部骨架、细分、遮蔽烘焙、打包。坐标：Y 朝上，Z 朝前，单位米。"""
import gzip, json, os
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from scipy.sparse import coo_matrix, csr_matrix, identity

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(os.path.dirname(HERE), "web", "data")
SCALE, HIP_Y, SHIFT_Z = .1075, .897, -.030            # 源模型单位是分米；髋关节对齐到腿部骨架的高度
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, float) - a) / (b - a), 0, 1))


class Source:
    def __init__(s):
        d = np.load(os.path.join(HERE, "body_src.npz")); s.d = d
        s.bones = [str(b) for b in d["bones"]]; hip = d["heads"][s.bones.index("upperleg01.L")]
        s.fit = lambda p: (p - [0, hip[1], 0]) * SCALE + [0, HIP_Y, SHIFT_Z]
        s.P = s.fit(d["P"].astype(float)); s.heads = s.fit(d["heads"]); s.tails = s.fit(d["tails"])
        s.units = d["units"].astype(float) * SCALE; s.unitNames = [str(x) for x in d["unitNames"]]
        s.W, s.group, s.faces, s.fuv, s.vt = d["W"].astype(float), d["group"], d["faces"], d["fuv"], d["vt"].astype(float)

    def mesh(s, name):
        m = np.isin(s.group, name if isinstance(name, (list, tuple)) else [name]); return s.faces[m], s.fuv[m]


def edges_of(F):
    e = np.stack([F, np.roll(F, -1, 1)], -1).reshape(-1, 2); k = np.sort(e, 1)
    u, inv = np.unique(k, axis=0, return_inverse=True); return u, inv.reshape(F.shape)


def subdivide(F, n, linear=False):
    """Catmull–Clark 一次。返回 (新四边形, 稀疏矩阵 S)，新顶点 = S @ 旧顶点；前 n 个仍是原来的顶点"""
    E, fe = edges_of(F); m, ne = len(F), len(E)
    fp = csr_matrix((np.full(m * 4, .25), (np.repeat(np.arange(m), 4), F.ravel())), (m, n))
    mid = csr_matrix((np.full(ne * 2, .5), (np.repeat(np.arange(ne), 2), E.ravel())), (ne, n))
    ef = csr_matrix((np.ones(m * 4), (fe.ravel(), np.repeat(np.arange(m), 4))), (ne, m)); cnt = np.asarray(ef.sum(1)).ravel(); inner = cnt == 2
    if linear: ep, vp = mid, identity(n, format="csr")
    else:
        D = lambda x: csr_matrix((x, (np.arange(len(x)), np.arange(len(x)))), (len(x), len(x)))
        ep = D(np.where(inner, .5, 1.)) @ mid + D(np.where(inner, .25, 0.)) @ (ef @ fp)
        vf = csr_matrix((np.ones(m * 4), (F.ravel(), np.repeat(np.arange(m), 4))), (n, m)); ve = csr_matrix((np.ones(ne * 2), (E.ravel(), np.repeat(np.arange(ne), 2))), (n, ne))
        val = np.asarray(vf.sum(1)).ravel(); onb = np.asarray(ve @ (~inner).astype(float)).ravel() > 0; k = np.maximum(val, 1)
        vb = csr_matrix((np.ones((~inner).sum() * 2), (E[~inner].ravel(), np.repeat(np.nonzero(~inner)[0], 2))), (n, ne)); I = identity(n, format="csr")
        vin = D(1 / k) @ (D(1 / k) @ (vf @ fp)) + D(2 / k) @ (D(1 / np.maximum(np.asarray(ve.sum(1)).ravel(), 1)) @ (ve @ mid)) + D((k - 3) / k) @ I
        nb = np.maximum(np.asarray(vb.sum(1)).ravel(), 1); vbo = .5 * I + D(.5 / nb) @ (vb @ mid)
        vp = D(np.where((val > 0) & ~onb, 1., 0.)) @ vin + D(np.where((val > 0) & onb, 1., 0.)) @ vbo + D(np.where(val == 0, 1., 0.)) @ I
    from scipy.sparse import vstack
    S = vstack([vp, ep, fp]).tocsr(); a = n + fe; c = n + ne + np.arange(m)
    Q = np.stack([np.stack([F[:, i], a[:, i], c, a[:, (i + 3) % 4]], 1) for i in range(4)], 1).reshape(-1, 4)
    return Q, S


def normals(P, F):
    n = np.zeros_like(P); a, b, c, d = (P[F[:, i]] for i in range(4)); k = np.cross(c - a, d - b)
    for i in range(4): np.add.at(n, F[:, i], k)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def tris(F):
    return np.concatenate([F[:, [0, 1, 2]], F[:, [0, 2, 3]]])


def top4(W):
    i = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, i, 1); w /= np.maximum(w.sum(1, keepdims=True), 1e-9); q = np.round(w * 255).astype(int); q[:, 0] += 255 - q.sum(1)
    return i.astype(np.uint8), np.clip(q, 0, 255).astype(np.uint8)


def occlusion(P, N, OP, OF, dirs=160, res=.0022, bias=.004, reach=None):
    """逐顶点环境遮蔽：从许多方向做正交深度图，看每个顶点是否被挡。OP / OF 是遮挡体"""
    rng = np.random.default_rng(5); k = np.arange(dirs) + .5; phi = np.arccos(1 - 2 * k / dirs); th = np.pi * (1 + 5 ** .5) * k
    D = np.stack([np.cos(th) * np.sin(phi), np.cos(phi), np.sin(th) * np.sin(phi)], 1)
    T = tris(OF); A, B, C = OP[T[:, 0]], OP[T[:, 1]], OP[T[:, 2]]; L = np.maximum(np.linalg.norm(B - A, axis=1), np.linalg.norm(C - A, axis=1)); K = np.clip(np.ceil(L / res * 1.1).astype(int), 1, 14)
    pts = []
    for q in np.unique(K):
        m = K == q; i, j = np.meshgrid(np.arange(q + 1), np.arange(q + 1)); g = i + j <= q; u, v = i[g] / q, j[g] / q
        pts.append((A[m][:, None] * (1 - u - v)[None, :, None] + B[m][:, None] * u[None, :, None] + C[m][:, None] * v[None, :, None]).reshape(-1, 3))
    S = np.concatenate(pts)

    def one(d):
        c = N @ d; use = c > .03; x = np.cross(d, [0, 1, 0] if abs(d[1]) < .9 else [1, 0, 0]); x /= np.linalg.norm(x); y = np.cross(d, x); sx, sy, px, py = S @ x, S @ y, P @ x, P @ y; lo = min(sx.min(), px.min()) - .01, min(sy.min(), py.min()) - .01
        g = lambda u, v: ((v - lo[1]) / res).astype(np.int64) * w_ + ((u - lo[0]) / res).astype(np.int64)
        w_ = int((max(sx.max(), px.max()) - lo[0]) / res) + 3; h_ = int((max(sy.max(), py.max()) - lo[1]) / res) + 3
        z = np.full(w_ * h_, -9.); sd = S @ d; o = np.argsort(sd); z[g(sx, sy)[o]] = sd[o]                                 # 由远到近依次写入，留下最近的
        q = P + N * .0015; h = z[g(q @ x, q @ y)] - q @ d; vis = 1 - smooth(bias * .5, bias * 1.5, h) * (1 if reach is None else 1 - smooth(reach * .6, reach, h))
        k = np.where(use, c, 0) * (.62 + .38 * d[1]); return k * vis, k

    acc = np.zeros(len(P)); tot = np.zeros(len(P))
    with ThreadPoolExecutor(min(8, os.cpu_count() or 4)) as pool:
        for a, t in pool.map(one, D): acc += a; tot += t
    return acc / np.maximum(tot, 1e-6)


class Pack:
    """把若干数组依次写进一个 .bin.gz，另存一份目录"""
    def __init__(s): s.buf, s.off, s.toc = [], 0, {}
    def add(s, name, a, t):
        a = np.ascontiguousarray(a, {"f": np.float32, "H": np.uint16, "h": np.int16, "B": np.uint8, "I": np.uint32}[t]); b = a.tobytes(); b += b"\0" * (-len(b) % 4)
        s.toc[name] = [s.off, int(a.size), t]; s.buf.append(b); s.off += len(b)
    def write(s, stem, extra):
        with open(os.path.join(OUT, stem + ".bin.gz"), "wb") as f: f.write(gzip.compress(b"".join(s.buf), 9, mtime=0))
        json.dump({"parts": s.toc, **extra}, open(os.path.join(OUT, stem + ".json"), "w"), ensure_ascii=False); print(stem, "%.2f MB -> %.2f MB" % (s.off / 1e6, os.path.getsize(os.path.join(OUT, stem + ".bin.gz")) / 1e6))

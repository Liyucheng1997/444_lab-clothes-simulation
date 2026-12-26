"""平底鞋 -> web/data/shoes/<款名>.bin.gz + web/data/shoes.json
用法: python scripts/build_shoes.py            全部重做（先运行 build_foot.py；只依赖 numpy + scipy）
      python scripts/build_shoes.py slide boot  只重做这几款，其余保持原样

形状在 shoes_classic.py 和 shoes_more.py 里，每款鞋一个函数；用到的工具在 shoe_kit.py。各款互不相干，分给几个进程同时做。
"""
import gzip, importlib, json, os, sys
from concurrent.futures import ProcessPoolExecutor

# 函数 -> 做出来的款式
MAKERS = {
    "shoes_classic": {"canvas": ["canvas", "canvasMule"], "court": ["court"], "trainer": ["trainer"], "boot": ["boot", "bootMule"], "clog": ["clog"], "slide": ["slide"], "fluffy": ["fluffy"]},
    "shoes_more": {f: [f] for f in ("flip", "flipFur", "cork", "strappy", "maryjane", "ballet", "loafer", "docs", "chelsea")},
}


def run(job):
    mod, fn = job; kit = importlib.import_module("shoe_kit"); np = kit.np; getattr(importlib.import_module(mod), fn)(); out = {}
    for n in MAKERS[mod][fn]:
        hide = kit.hides.get(n, lambda x, y, z: np.full(x.shape, -1.))
        hide = {k: kit.put(n, np.rint(kit.soft(hide(Q[:, 0], Q[:, 1], Q[:, 2])) * 255), "u1") for k, Q in (("skin", kit.SKIN), ("hose", kit.HP))}
        raw = bytes(kit.bufs[n]); out[n] = (kit.shoes[n], kit.meta.get(n, {}), hide, len(raw), gzip.compress(raw, 9, mtime=0))
    return out, kit.MTP.round(5).tolist()


if __name__ == "__main__":
    from leg_shape import OUT
    want = set(sys.argv[1:]); jobs = [(m, f) for m, fs in MAKERS.items() for f, names in fs.items() if not want or want & {f, *names}]
    unknown = want - {n for fs in MAKERS.values() for f, names in fs.items() for n in (f, *names)}
    if unknown: sys.exit("没有这些款式：%s" % "、".join(sorted(unknown)))
    path = os.path.join(OUT, "shoes.json"); J = json.load(open(path)) if want else {"shoes": {}, "meta": {}, "hide": {}}; os.makedirs(os.path.join(OUT, "shoes"), exist_ok=True)
    with ProcessPoolExecutor(min(4, len(jobs))) as ex:
        for out, mtp in ex.map(run, jobs):
            J["mtp"] = mtp
            for n, (parts, meta, hide, size, z) in out.items():
                J["shoes"][n], J["meta"][n], J["hide"][n] = parts, meta, hide; open(os.path.join(OUT, "shoes", n + ".bin.gz"), "wb").write(z)
                print(n, "%d 部件 %d 顶点，%.2f MB，压缩后 %.2f MB" % (len(parts), sum(p["phi"][1] for p in parts), size / 1e6, len(z) / 1e6), flush=True)
    json.dump(J, open(path, "w"))

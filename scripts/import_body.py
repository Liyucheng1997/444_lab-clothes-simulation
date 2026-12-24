"""从 MakeHuman / MPFB2 的开源资产（模型数据为 CC0）合成一位成年女性，存成 scripts/body_src.npz，供 build_body.py 使用。
平时不用运行。用法: python scripts/import_body.py <mpfb2 仓库> <faceunits01 解包目录> <皮肤贴图 png>
"""
import gzip, json, os, sys
import numpy as np

mpfb, faceunits, skin_png = sys.argv[1:4]
DATA = os.path.join(mpfb, "src", "mpfb", "data")
HERE = os.path.dirname(os.path.abspath(__file__))

# ---------------------------------------------------------------- 基础网格
v, vt, faces, fuv, group = [], [], [], [], []
g = ""
for line in open(os.path.join(DATA, "3dobjs", "base.obj")):
    s = line.split()
    if not s: continue
    if s[0] == "v": v.append([float(x) for x in s[1:4]])
    elif s[0] == "vt": vt.append([float(x) for x in s[1:3]])
    elif s[0] == "g": g = s[1]
    elif s[0] == "f" and not g.startswith("joint"):
        q = [x.split("/") for x in s[1:]]
        faces.append([int(a[0]) - 1 for a in q]); fuv.append([int(a[1]) - 1 for a in q]); group.append(g)
base, vt, faces, fuv, group = np.array(v), np.array(vt), np.array(faces), np.array(fuv), np.array(group)


def target(path):
    d = np.zeros_like(base)
    op = gzip.open if path.endswith(".gz") else open
    with op(path, "rt") as f:
        for line in f:
            s = line.split()
            if len(s) == 4 and s[0].isdigit(): d[int(s[0])] = [float(x) for x in s[1:]]
    return d


T = lambda name: target(os.path.join(DATA, "targets", name + ".target.gz"))
both = lambda d, name: T(f"{d}/l-{name}") + T(f"{d}/r-{name}")

# ---------------------------------------------------------------- 体型：成年女性（约 28 岁），偏修长
age = {"young": .95, "old": .05}
P = base.copy()
for a, wa in age.items():
    P += wa * (.52 * T(f"macrodetails/asian-female-{a}") + .48 * T(f"macrodetails/caucasian-female-{a}"))
    for w, ww in {"averageweight": .72, "minweight": .28}.items():
        P += wa * ww * T(f"macrodetails/universal-female-{a}-averagemuscle-{w}")
        P += wa * ww * .75 * T(f"macrodetails/proportions/female-{a}-averagemuscle-{w}-idealproportions")

    for w, ww in {"averageweight": .72, "minweight": .28}.items(): P += .60 * wa * ww * T(f"breast/female-{a}-averagemuscle-{w}-mincup-averagefirmness")

P += .30 * T("torso/measure-shoulder-dist-decr")
# 头部用 import_head.py 的扫描质感头模替换，这里只要身体、脖子和手

# ---------------------------------------------------------------- 表情（ARKit 命名）
UNITS = ["eyeBlinkLeft", "eyeBlinkRight", "eyeWideLeft", "eyeWideRight", "eyeSquintLeft", "eyeSquintRight", "browDownLeft", "browDownRight", "browInnerUp", "browOuterUpLeft", "browOuterUpRight",
         "jawOpen", "mouthSmileLeft", "mouthSmileRight", "mouthFrownLeft", "mouthFrownRight", "mouthPucker", "mouthFunnel", "mouthUpperUpLeft", "mouthUpperUpRight", "mouthLowerDownLeft", "mouthLowerDownRight",
         "mouthDimpleLeft", "mouthDimpleRight", "mouthPressLeft", "mouthPressRight", "mouthLeft", "mouthRight", "cheekPuff", "cheekSquintLeft", "cheekSquintRight", "noseSneerLeft", "noseSneerRight", "tongueOut",
         "eyeLookUpLeft", "eyeLookUpRight", "eyeLookDownLeft", "eyeLookDownRight"]
units = np.stack([target(os.path.join(faceunits, "targets", "faceunits", u + ".target")) for u in UNITS])

# ---------------------------------------------------------------- 骨架与权重（面部骨并到头，面部由表情形变驱动）
rig = json.load(open(os.path.join(DATA, "rigs/standard/rig.default.json"))); rig = rig.get("bones", rig)
weights = json.load(open(os.path.join(DATA, "rigs/standard/weights.default.json")))["weights"]
groups = json.load(open(os.path.join(DATA, "mesh_metadata/basemesh_vertex_groups.json")))


def place(spec):
    if spec["strategy"] == "CUBE": ids = [i for a, b in groups[spec["cube_name"]] for i in range(a, b + 1)]
    elif spec["strategy"] == "MEAN": ids = spec["vertex_indices"]
    else: ids = [spec["vertex_index"]]
    return P[ids].mean(0)


BONES = [("root", None), ("spine05", "root"), ("spine04", "spine05"), ("spine03", "spine04"), ("spine02", "spine03"), ("spine01", "spine02"), ("neck01", "spine01"), ("neck02", "neck01"), ("neck03", "neck02"), ("head", "neck03")]
for S in "LR":
    chain = ["clavicle", "shoulder01", "upperarm01", "upperarm02", "lowerarm01", "lowerarm02", "wrist"]
    BONES += [(f"{b}.{S}", "spine01" if i == 0 else f"{chain[i - 1]}.{S}") for i, b in enumerate(chain)]
    BONES += [(f"metacarpal{k}.{S}", f"wrist.{S}") for k in range(1, 5)]
    BONES += [(f"finger{f}-{j}.{S}", f"finger{f}-{j - 1}.{S}" if j > 1 else (f"wrist.{S}" if f == 1 else f"metacarpal{f - 1}.{S}")) for f in range(1, 6) for j in range(1, 4)]
    BONES += [(f"upperleg01.{S}", "root")]
names = [b for b, _ in BONES]


def owner(b):
    while b not in names:
        if b.startswith("breast"): return "spine02"
        if b.startswith("pelvis"): return "root"
        b = rig[b]["parent"]
    return b


W = np.zeros((len(base), len(BONES)), np.float32)
for b, list_ in weights.items():
    k = names.index(owner(b))
    for i, w in list_: W[i, k] += w
W /= np.maximum(W.sum(1, keepdims=True), 1e-6)
heads = np.array([place(rig[b]["head"]) for b in names]); tails = np.array([place(rig[b]["tail"]) for b in names])


out = dict(P=P.astype(np.float32), vt=vt.astype(np.float32), faces=faces.astype(np.int32), fuv=fuv.astype(np.int32), group=group, units=units.astype(np.float32), unitNames=np.array(UNITS),
           W=W, bones=np.array(names), parents=np.array([names.index(p) if p else -1 for _, p in BONES]), heads=heads, tails=tails)
np.savez_compressed(os.path.join(HERE, "body_src.npz"), **out)

# 皮肤贴图只取手的一块；身体其余部分用程序皮肤
from PIL import Image
im = Image.open(skin_png).convert("RGB"); assert im.size == (2048, 2048)
im.crop((1168, 1644, 1564, 2028)).save(os.path.join(HERE, "body_skin_hand.png"))
print("身高 %.2f dm" % np.ptp(P[:13380, 1]), "髋", heads[names.index("upperleg01.L")], "脚底", P[:13380, 1].min())

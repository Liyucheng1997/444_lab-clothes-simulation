"""Extract only the Rose Lab foot, rig and knitted shell into foot_scan.bin. Run after upstream edit.py, then run build_foot.py."""
import json
import sys
from pathlib import Path

import numpy as np
from scipy.spatial import cKDTree
from scipy.spatial.transform import Rotation

src = Path(sys.argv[1]) / 'editable'
out = Path(__file__).resolve().parent
scene = (src / 'scene.bin').read_bytes()
game = (src / 'game.html').read_text('utf8')
data, _ = json.JSONDecoder().raw_decode(game[game.index('{"names": ["Foot"'):])
foot = data['foot']
assert len(data['names']) == 22


def read(key, size):
    offset, count, dtype = key
    return np.frombuffer(scene, dtype, count, offset).reshape(-1, size)


# Rose Lab duet40 uses cake.bin frame 0 as its base pose. Bake that exact
# dual-quaternion skinning step once, before applying our interactive rotations.
frame = np.fromfile(src / 'cake.bin', '<f4').reshape(-1, 22, 7)[0]
quat, trans = frame[:, :4], frame[:, 4:]
dual = .5 * np.column_stack((trans * quat[:, 3:] + np.cross(trans, quat[:, :3]),
                             -np.sum(trans * quat[:, :3], axis=1)))
pivots = Rotation.from_quat(quat).apply(data['pivots']) + trans


def pose(points, joints, weights):
    real = quat[joints]
    signs = np.sign((real * real[:, :1]).sum(axis=2))
    w = weights * signs
    q = np.einsum('ij,ijk->ik', w, real)
    d = np.einsum('ij,ijk->ik', w, dual[joints])
    norm = np.linalg.norm(q, axis=1, keepdims=True)
    q, d = q / norm, d / norm
    return Rotation.from_quat(q).apply(points) + 2 * (
        q[:, 3:] * d[:, :3] - d[:, 3:] * q[:, :3] + np.cross(q[:, :3], d[:, :3]))


def world(points):
    x, y, z = (points - origin).T
    return .106 * np.column_stack((x, z, -y))


# Remove the upper calf and order its single open boundary.
pos = read(foot['pos'], 3)
faces = read(foot['ix'], 3)
posed = pose(pos, read(foot['joint'], 4), read(foot['weights'], 4))
origin = np.array([-.145, -.70, posed[:, 2].min()])
scan = world(posed)
faces = faces[scan[faces, 1].max(axis=1) < .210]
edges = np.concatenate([faces[:, [a, b]] for a, b in [(0, 1), (1, 2), (2, 0)]])
edges, counts = np.unique(np.sort(edges, axis=1), axis=0, return_counts=True)
rim = edges[(counts == 1) & (scan[edges[:, 0], 1] > .18)]
neighbors = {}
for a, b in rim:
    neighbors.setdefault(a, []).append(b)
    neighbors.setdefault(b, []).append(a)
loop = [rim[0, 0]]
while len(loop) < len(rim):
    loop.append(next(i for i in neighbors[loop[-1]] if i not in loop))
assert loop[0] in neighbors[loop[-1]]
ids, indices = np.unique(faces.ravel(), return_inverse=True)
ring = np.searchsorted(ids, loop)
skin = scan[ids]
print('Rose Lab bounds', skin.min(0), skin.max(0), 'rim', skin[ring].min(0), skin[ring].max(0))
angle = np.arctan2(-skin[ring, 0], -skin[ring, 2] - .011)
if np.diff(np.unwrap(angle)).mean() < 0:
    ring = ring[::-1]
    angle = angle[::-1]
ring = np.roll(ring, -np.argmin(np.abs(angle)))
light = read(foot['light'][0], 3)[ids]

# Source goes toe to shin, starting at instep. Match the back seam of legGeometry.
hose = np.fromfile(src / 'extra.bin', '<f4').reshape(-1, 64, 12)
hose = np.roll(hose[161::-1], 32, axis=1)
cloth = world(pose(hose[:, :, :3].reshape(-1, 3), hose[:, :, 3:7].reshape(-1, 4).astype(int),
                   hose[:, :, 7:11].reshape(-1, 4)))
print('sock', cloth.reshape(-1, 64, 3)[0, ::16])
# Map approximate fabric coordinates back to the skin for light absorption.
nearest = cKDTree(cloth).query(skin)[1]
uv = np.column_stack((nearest % 64 / 64, nearest // 64))
weights = np.vstack((read(foot['weights'], 4)[ids], hose[:, :, 7:11].reshape(-1, 4)))
joints = np.vstack((read(foot['joint'], 4)[ids], hose[:, :, 3:7].reshape(-1, 4)))
assert np.allclose(weights.sum(axis=1), 1) and joints.max() < 22
# One aligned file, no other upstream scenes or scripts needed at runtime.
arrays = dict(points=(np.vstack((skin, cloth)), 'f'), pivots=(world(pivots), 'f'),
              uv=(uv, 'f'), course=(hose[:, 0, 11], 'f'), faces=(indices, 'H'),
              rim=(ring, 'H'), joints=(joints, 'B'), weights=(np.rint(weights*255), 'B'),
              nail=(read(foot['nail'], 1)[ids], 'B'), light=(light, 'B'))
with (out / 'foot_scan.bin').open('wb') as stream:
    np.array([len(ids), len(indices), len(ring), len(hose)], '<u4').tofile(stream)
    for arr, fmt in arrays.values():
        np.asarray(arr, '<'+fmt).tofile(stream)

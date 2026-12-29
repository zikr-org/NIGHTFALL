#!/usr/bin/env python3
"""
Ground speed authored into a clip, measured off the file.

For each named clip: evaluate the skeleton by forward kinematics at every keyframe time, follow
the two ball/toe joints, and report the peak-to-peak travel of a foot along the walking axis
relative to the root. For an in-place loop that range is the distance the body covers per cycle,
so authored speed = range / duration.

Validated against clips whose speed is already known: survivor_final's Walk_Loop must come out at
1.360 m and its Run_Loop at 2.582 m.

    python3 scripts/clip-stride.py BODY.glb [clip ...]
"""
import json
import struct
import sys

import numpy as np

FWD = 2  # glTF is Y-up and Z-forward for these bodies; the report prints both axes so a
         # body authored sideways is visible rather than silently measured on the wrong axis.


def load(path):
    data = open(path, "rb").read()
    magic, version, length = struct.unpack("<III", data[:12])
    off = 12
    gltf, bin_chunk = None, None
    while off < length:
        clen, ctype = struct.unpack("<II", data[off:off + 8])
        chunk = data[off + 8: off + 8 + clen]
        if ctype == 0x4E4F534A:
            gltf = json.loads(chunk.decode("utf-8"))
        elif ctype == 0x004E4942:
            bin_chunk = chunk
        off += 8 + clen
    return gltf, bin_chunk


COMP = {5120: ("b", 1), 5121: ("B", 1), 5122: ("h", 2), 5123: ("H", 2), 5125: ("I", 4), 5126: ("f", 4)}
NCOMP = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def accessor(gltf, bin_chunk, index):
    acc = gltf["accessors"][index]
    fmt, size = COMP[acc["componentType"]]
    n = NCOMP[acc["type"]]
    count = acc["count"]
    bv = gltf["bufferViews"][acc["bufferView"]]
    start = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    stride = bv.get("byteStride") or size * n
    out = np.zeros((count, n), dtype=np.float64)
    for i in range(count):
        base = start + i * stride
        out[i] = struct.unpack_from("<" + fmt * n, bin_chunk, base)
    return out


def quat_matrix(q):
    x, y, z, w = q
    return np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ])


def measure(path, wanted=None):
    gltf, bin_chunk = load(path)
    nodes = gltf["nodes"]
    parent = {}
    for i, node in enumerate(nodes):
        for child in node.get("children", []):
            parent[child] = i
    names = [node.get("name", f"node{i}") for i, node in enumerate(nodes)]

    def find_joint(patterns):
        for i, name in enumerate(names):
            low = name.lower()
            if any(p in low for p in patterns):
                return i
        return None

    feet = [find_joint(["ball_l", "lefttoebase", "toe_l"]), find_joint(["ball_r", "righttoebase", "toe_r"])]
    feet = [f for f in feet if f is not None]
    root = next((i for i, node in enumerate(nodes) if i not in parent), 0)

    out = []
    for anim in gltf.get("animations", []):
        name = anim.get("name", "?")
        if wanted and name not in wanted:
            continue
        # channels: node -> (path -> accessor)
        tracks = {}
        times = set()
        for channel in anim["channels"]:
            node = channel["target"]["node"]
            path_name = channel["target"]["path"]
            sampler = anim["samplers"][channel["sampler"]]
            t = accessor(gltf, bin_chunk, sampler["input"])[:, 0]
            v = accessor(gltf, bin_chunk, sampler["output"])
            tracks.setdefault(node, {})[path_name] = (t, v)
            times.update(t.tolist())
        times = sorted(times)
        duration = times[-1] - times[0] if times else 0.0

        def sample(node, path_name, t):
            if node in tracks and path_name in tracks[node]:
                ts, vs = tracks[node][path_name]
                idx = int(np.argmin(np.abs(ts - t)))
                return vs[idx]
            return None

        def world(node, t, cache):
            if node in cache:
                return cache[node]
            node_def = nodes[node]
            trans = sample(node, "translation", t)
            if trans is None:
                trans = node_def.get("translation", [0, 0, 0])
            rot = sample(node, "rotation", t)
            if rot is None:
                rot = node_def.get("rotation", [0, 0, 0, 1])
            pos = np.array(trans, dtype=np.float64)
            if node in parent:
                pp, pr = world(parent[node], t, cache)
                pos = pp + pr @ pos
                rot_m = pr @ quat_matrix(rot)
            else:
                rot_m = quat_matrix(rot)
            cache[node] = (pos, rot_m)
            return cache[node]

        path_z, path_x, lift = [], [], []
        for t in times:
            cache = {}
            base = world(root, t, cache)[0]
            for foot in feet:
                pos = world(foot, t, cache)[0]
                path_z.append(pos[2] - base[2])
                path_x.append(pos[0] - base[0])
                lift.append(pos[1])
        z_range = max(path_z) - min(path_z)
        x_range = max(path_x) - min(path_x)
        ground = min(lift)
        speed = z_range / duration if duration else 0.0
        out.append({
            "clip": name,
            "duration": round(duration, 4),
            "forwardAxis": "Z",
            "strideM": round(z_range, 4),
            "sidewaysM": round(x_range, 4),
            "authoredSpeed": round(speed, 4),
            "lowestFootY": round(ground, 4),
        })
    return out


if __name__ == "__main__":
    path = sys.argv[1]
    wanted = set(sys.argv[2:]) or None
    for row in measure(path, wanted):
        print(json.dumps(row))

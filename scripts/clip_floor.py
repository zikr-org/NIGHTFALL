"""Exact skinned floor trace for a creature GLB, straight from the file.

Run this on every clip of every creature mesh before it goes into the game. It parses the
GLB, evaluates each animation clip frame by frame against the skin, and reports the lowest
vertex of the posed mesh over time: negative means the clip is under the floor, positive
means it floats above it.

That matters more with imported meshes than it did with the generated ones. A replacement
model brings its own skeleton and its own animation, so the offsets baked into the old
clips do not carry over, and a new clip can be authored with the feet below the origin or
above it. This is the check that catches it, and it is the reason it is a separate script
rather than a step inside the generator.

    python3 scripts/clip_floor.py public/models/crawler.glb      # trace for one file
    python3 -c "import sys; sys.path.insert(0,'scripts'); from clip_floor import analyse; \
                print(analyse('public/models/warden.glb'))"       # every clip at once

The contract a replacement mesh has to meet, and where this check fits, is in
docs/MODEL-SWAP.md.
"""
import json
import struct
import sys

import numpy as np


def load_glb(path):
    data = open(path, "rb").read()
    magic, version, length = struct.unpack("<III", data[:12])
    assert magic == 0x46546C67, "not a glb"
    offset, chunks = 12, {}
    while offset < length:
        clen, ctype = struct.unpack("<II", data[offset:offset + 8])
        chunks[ctype] = data[offset + 8:offset + 8 + clen]
        offset += 8 + clen
    return json.loads(chunks[0x4E4F534A].decode("utf-8")), chunks[0x004E4942]


COMPONENT = {5120: ("b", 1), 5121: ("B", 1), 5122: ("h", 2), 5123: ("H", 2), 5125: ("I", 4), 5126: ("f", 4)}
NCOMP = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def accessor(gltf, binary, index):
    acc = gltf["accessors"][index]
    fmt, size = COMPONENT[acc["componentType"]]
    n = NCOMP[acc["type"]]
    view = gltf["bufferViews"][acc["bufferView"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    count = acc["count"]
    stride = view.get("byteStride", size * n)
    out = np.zeros((count, n), dtype=np.float32)
    for i in range(count):
        chunk = binary[start + i * stride: start + i * stride + size * n]
        out[i] = np.frombuffer(chunk, dtype=np.dtype("<" + fmt))
    return out if n > 1 else out.reshape(-1)


def quat_to_mat(q):
    x, y, z, w = q
    n = x * x + y * y + z * z + w * w
    if n < 1e-12:
        return np.eye(4)
    s = 2.0 / n
    m = np.eye(4)
    m[0, 0] = 1 - s * (y * y + z * z)
    m[0, 1] = s * (x * y - z * w)
    m[0, 2] = s * (x * z + y * w)
    m[1, 0] = s * (x * y + z * w)
    m[1, 1] = 1 - s * (x * x + z * z)
    m[1, 2] = s * (y * z - x * w)
    m[2, 0] = s * (x * z - y * w)
    m[2, 1] = s * (y * z + x * w)
    m[2, 2] = 1 - s * (x * x + y * y)
    return m


def trs(t, r, s):
    m = quat_to_mat(r)
    m[:3, 0] *= s[0]
    m[:3, 1] *= s[1]
    m[:3, 2] *= s[2]
    m[:3, 3] = t
    return m


def sample_channel(times, values, t, is_quat):
    if t <= times[0]:
        return values[0]
    if t >= times[-1]:
        return values[-1]
    i = int(np.searchsorted(times, t) - 1)
    a, b = times[i], times[i + 1]
    u = 0.0 if b == a else (t - a) / (b - a)
    v0, v1 = values[i], values[i + 1]
    if is_quat:
        dot = float(np.dot(v0, v1))
        if dot < 0:
            v1 = -v1
        out = v0 * (1 - u) + v1 * u
        n = np.linalg.norm(out)
        return out / n if n > 0 else v0
    return v0 * (1 - u) + v1 * u


def analyse(path):
    gltf, binary = load_glb(path)
    nodes = gltf["nodes"]
    parent = {}
    for i, node in enumerate(nodes):
        for child in node.get("children", []):
            parent[child] = i

    # skin
    skin = gltf["skins"][0]
    joints = skin["joints"]
    ibm = accessor(gltf, binary, skin["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)

    # the single skinned primitive
    mesh = gltf["meshes"][0]
    prim = mesh["primitives"][0]
    pos = accessor(gltf, binary, prim["attributes"]["POSITION"])
    jnt = accessor(gltf, binary, prim["attributes"]["JOINTS_0"]).astype(np.int64)
    wgt = accessor(gltf, binary, prim["attributes"]["WEIGHTS_0"])

    # rest pose per node
    rest = []
    for node in nodes:
        t = np.array(node.get("translation", [0, 0, 0]), dtype=np.float32)
        r = np.array(node.get("rotation", [0, 0, 0, 1]), dtype=np.float32)
        s = np.array(node.get("scale", [1, 1, 1]), dtype=np.float32)
        rest.append(trs(t, r, s))

    def world(local_mats):
        out = [None] * len(nodes)
        order = sorted(range(len(nodes)), key=lambda i: (lambda f: f(f, i))(lambda f, x: 0 if x not in parent else f(f, parent[x]) + 1))
        for i in order:
            out[i] = local_mats[i] if i not in parent else out[parent[i]] @ local_mats[i]
        return out

    results = {}
    for anim in gltf.get("animations", []):
        times_all = [accessor(gltf, binary, s["input"]) for s in anim["samplers"]]
        end = max(float(t[-1]) for t in times_all)
        frames = 40
        trace = []
        extents = []
        for f in range(frames + 1):
            t = end * f / frames
            local = list(rest)
            for ch in anim["channels"]:
                node = ch["target"]["node"]
                path_name = ch["target"]["path"]
                sampler = anim["samplers"][ch["sampler"]]
                times = accessor(gltf, binary, sampler["input"])
                values = accessor(gltf, binary, sampler["output"])
                if path_name == "translation":
                    v = sample_channel(times, values, t, False)
                    m = local[node].copy()
                    m[:3, 3] = v
                    local[node] = m
                elif path_name == "rotation":
                    v = sample_channel(times, values, t, True)
                    m = local[node].copy()
                    rot = quat_to_mat(v)
                    scale = np.linalg.norm(m[:3, :3], axis=0)
                    m[:3, :3] = rot[:3, :3] * scale
                    local[node] = m
            mats = world(local)
            skin_mats = np.stack([mats[j] @ ibm[k] for k, j in enumerate(joints)])
            # skinned positions
            skinned = np.zeros_like(pos)
            for k in range(4):
                idx = jnt[:, k]
                w = wgt[:, k][:, None]
                m = skin_mats[idx]
                p = np.concatenate([pos, np.ones((len(pos), 1), dtype=np.float32)], axis=1)
                skinned += w * np.einsum("nij,nj->ni", m, p)[:, :3]
            trace.append(float(skinned[:, 1].min()))
            extents.append((
                float(skinned[:, 0].max() - skinned[:, 0].min()),
                float(skinned[:, 1].max() - skinned[:, 1].min()),
                float(skinned[:, 2].max() - skinned[:, 2].min()),
            ))
        results[anim.get("name", "?")] = {
            "duration": round(end, 2),
            "min": round(min(trace), 3),
            "max": round(max(trace), 3),
            "amplitude": round(max(trace) - min(trace), 3),
            "trace": [round(v, 3) for v in trace],
            # Pose envelope: widest, tallest and deepest the mesh gets during the clip. Two
            # clips with the same envelope read as the same silhouette to a player.
            "width": round(max(e[0] for e in extents), 2),
            "height": round(max(e[1] for e in extents), 2),
            "depth": round(max(e[2] for e in extents), 2),
        }
    return results


if __name__ == "__main__":
    path = sys.argv[1] if len(sys.argv) > 1 else "public/models/crawler.glb"
    out = analyse(path)
    print(json.dumps(out, indent=1))

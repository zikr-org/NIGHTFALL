"""Rig assembly, texture generation and clip sampling for NIGHTFALL monsters."""

import math

from monster_kit import (
    GltfBuilder, MeshBuilder, box, ellipsoid, mat_from_trs, mat_inverse, mat_mul,
    quat_from_euler, tube, plate,
)

SHAPES = {"tube": tube, "ellipsoid": ellipsoid, "box": box, "plate": plate}


def _noise(x, y, seed):
    n = (x * 374761393 + y * 668265263 + seed * 2246822519) & 0xFFFFFFFF
    n = (n ^ (n >> 13)) * 1274126177 & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFF) / 65535.0


ATLAS = 4
TILE_TONE = (0.035, 0.42)


def tile_tone(index):
    return TILE_TONE[0] + (TILE_TONE[1] - TILE_TONE[0]) * (index / float(ATLAS * ATLAS - 1))


def tone_tile(brightness):
    """Pick the atlas tile whose tone matches a part's authored brightness."""
    b = max(0.0, min(1.0, brightness))
    return int(round(b * (ATLAS * ATLAS - 1)))


def mottled_texture(width=512, height=512, seed=7, stain=0.55):
    """A stain-and-grain atlas: 16 tones, each with its own blotches, grain and crevice.

    One texture and one material, but a part can still be a pale gown or a dark head
    by pointing its UVs at a different tile. Nothing here is downloaded art.
    """
    pixels = bytearray()
    tile_w, tile_h = width // ATLAS, height // ATLAS
    for y in range(height):
        for x in range(width):
            tx, ty = x // tile_w, y // tile_h
            tone = tile_tone(ty * ATLAS + tx)
            u, v = (x % tile_w) / tile_w, (y % tile_h) / tile_h
            blotch = 0.0
            for (fx, fy, amp) in ((3.0, 2.0, 0.5), (7.0, 5.0, 0.28), (13.0, 11.0, 0.14)):
                blotch += amp * (0.5 + 0.5 * math.sin(6.2831 * (u * fx + 0.3 * math.sin(v * fy * 3.0)) + seed))
            blotch /= 0.92
            grain = (_noise(x, y, seed) * 0.45 + _noise(x // 3, y // 3, seed + 11) * 0.3
                     + _noise(x // 9, y // 9, seed + 23) * 0.25)
            streak = 0.5 + 0.5 * math.sin(6.2831 * (u * 18.0 + 0.15 * math.sin(v * 9.0)))
            # Coarse dark patches, the sort that read as soaked cloth or bruised skin.
            patch = _noise(x // 24, y // 24, seed + 41)
            # Crevices: the seam between parts darkens, so the body is not one smooth sheet.
            edge = min(u, 1.0 - u, v, 1.0 - v)
            crevice = 1.0 - max(0.0, 0.14 - edge) / 0.14
            value = 1.0 - stain * (0.34 * (1.0 - blotch) + 0.26 * (1.0 - grain)
                                   + 0.16 * (1.0 - streak) + 0.24 * patch)
            value *= 0.55 + 0.45 * crevice
            c = max(0.0, min(1.0, tone * (0.58 + 0.62 * value)))
            pixels.extend((int(c * 255), int(c * 255), int(c * 255), 255))
    return bytes(pixels)


class Rig:
    def __init__(self, bones):
        self.names = [b[0] for b in bones]
        self.index = {name: i for i, name in enumerate(self.names)}
        self.parent = []
        self.local = []
        self.bind_translation = []
        for name, parent, translation, rotation in bones:
            self.parent.append(self.index[parent] if parent else -1)
            self.local.append(mat_from_trs(translation, rotation))
            self.bind_translation.append(tuple(float(v) for v in translation))
        self.global_rest = []
        for i in range(len(bones)):
            if self.parent[i] < 0:
                self.global_rest.append(self.local[i])
            else:
                self.global_rest.append(mat_mul(self.global_rest[self.parent[i]], self.local[i]))

    def bone(self, name):
        return self.index[name]


def build_monster(spec, out_path):
    rig = Rig(spec["bones"])
    tone = float(spec.get("tone", 0.12))
    mb = MeshBuilder()
    for part in spec["parts"]:
        first_vertex = len(mb.positions)
        kind = part["shape"]
        args = dict(part)
        args.pop("shape")
        bone_spec = args.pop("bone")
        if isinstance(bone_spec, str):
            bone_indices = [rig.bone(bone_spec)]
        else:
            bone_indices = [rig.bone(b) for b in bone_spec]
        part_color = args.get("color", (1.0, 1.0, 1.0))
        detail = float(spec.get("detail", 1.0))
        if "segs" in args:
            args["segs"] = max(6, int(round(args["segs"] * detail)))
        if "rings" in args:
            args["rings"] = max(4, int(round(args["rings"] * detail)))
        if kind == "tube":
            args.setdefault("max_seg", 0.065)
        if kind in ("tube",):
            if len(bone_indices) == 1:
                args["bones"] = bone_indices * len(args["path"])
            elif len(bone_indices) != len(args["path"]):
                # Spread the chain across the sweep: each point takes the nearest bone.
                n, m = len(args["path"]), len(bone_indices)
                args["bones"] = [bone_indices[min(m - 1, i * m // n)] for i in range(n)]
            else:
                args["bones"] = bone_indices
        else:
            args["bone"] = bone_indices[0]
        SHAPES[kind](mb, **args)
        # One material, one texture: the part's tone is a tile of the atlas, so the
        # gown can be pale and the head dark without a second material.
        brightness = sum(part_color) / 3.0
        tile = tone_tile(brightness)
        tx, ty = tile % ATLAS, tile // ATLAS
        for i in range(first_vertex, len(mb.uvs)):
            u, v = mb.uvs[i]
            mb.uvs[i] = ((u % 1.0) * (1.0 / ATLAS) + tx / ATLAS,
                         (v % 1.0) * (1.0 / ATLAS) + ty / ATLAS)

    g = GltfBuilder(spec["id"])
    positions = mb.positions
    acc_pos = g.add_float_accessor([c for p in positions for c in p], "VEC3")
    acc_nrm = g.add_float_accessor([c for n in mb.normals for c in n], "VEC3")
    acc_uv = g.add_float_accessor([c for uv in mb.uvs for c in uv], "VEC2")
    acc_col = g.add_float_accessor([c for col in mb.colors for c in col], "VEC4")
    acc_jnt = g.add_uint_accessor([j for js in mb.joints for j in js], "VEC4", bits=16)
    acc_wgt = g.add_float_accessor([w for ws in mb.weights for w in ws], "VEC4")
    acc_idx = g.add_uint_accessor(mb.indices, "SCALAR", bits=16 if len(positions) < 65536 else 32)

    texture = mottled_texture(seed=spec.get("texture_seed", 7), stain=spec.get("stain", 0.55))
    g.add_png(512, 512, texture)
    g.materials.append({
        "name": spec["id"] + "_mat",
        "pbrMetallicRoughness": {
            "baseColorTexture": {"index": 0},
            "metallicFactor": 0.0,
            "roughnessFactor": 0.55,
        },
        "doubleSided": True,
    })
    g.meshes.append({
        "name": spec["id"] + "_mesh",
        "primitives": [{
            "attributes": {
                "POSITION": acc_pos, "NORMAL": acc_nrm, "TEXCOORD_0": acc_uv,
                "COLOR_0": acc_col, "JOINTS_0": acc_jnt, "WEIGHTS_0": acc_wgt,
            },
            "indices": acc_idx, "material": 0, "mode": 4,
        }],
    })

    # Node table: bones first (so joint indices are node indices), then the mesh node.
    bone_nodes = []
    for i, name in enumerate(rig.names):
        node = {"name": name}
        translation = spec["bones"][i][2]
        rotation = spec["bones"][i][3]
        node["translation"] = [float(v) for v in translation]
        if rotation and any(rotation):
            q = quat_from_euler(rotation)
            node["rotation"] = [float(v) for v in q]
        children = [j for j in range(len(rig.names)) if rig.parent[j] == i]
        if children:
            node["children"] = children
        g.nodes.append(node)
        bone_nodes.append(i)

    mesh_node = len(g.nodes)
    g.nodes.append({"name": spec["id"] + "_root", "mesh": 0, "skin": 0})

    ibms = []
    for i in range(len(rig.names)):
        ibms.extend(mat_inverse(rig.global_rest[i]))
    acc_ibm = g.add_float_accessor(ibms, "MAT4")
    g.skins.append({
        "name": spec["id"] + "_skin",
        "joints": bone_nodes,
        "inverseBindMatrices": acc_ibm,
        "skeleton": 0,
    })

    for clip_name, clip in spec["clips"].items():
        g.animations.append(_sample_clip(g, rig, spec["id"], clip_name, clip, mb))

    data = g.build(mesh_node, [0, mesh_node])
    with open(out_path, "wb") as handle:
        handle.write(data)
    return {
        "id": spec["id"],
        "tris": mb.tri_count(),
        "verts": len(positions),
        "bytes": len(data),
        "bones": len(rig.names),
        "clips": {name: clip["duration"] for name, clip in spec["clips"].items()},
    }



def _clip_lift(rig, mesh, samples):
    """Metres the hips must move so the clip's lowest posed vertex sits on y 0.

    Evaluates the skin exactly as the runtime does: bone locals from the clip's channels
    (a rotation channel replaces the bind rotation, a translation channel is bind plus
    offset), accumulated down the hierarchy, applied to the vertices with their own weights.
    Positive lifts a clip that dips under the floor; negative brings down one that floats
    above it. Constant for the whole clip, so the limbs move and the body does not.
    """
    rest_inverse = [mat_inverse(m) for m in rig.global_rest]
    # Only vertices authored low enough to reach the floor; the head cannot.
    low = [i for i, p in enumerate(mesh.positions) if p[1] < 0.75]
    if not low:
        return 0.0
    lowest = float("inf")
    for rot, loc in samples:
        local = []
        for i, name in enumerate(rig.names):
            r = rot.get(name)
            o = loc.get(name)
            if r is None and o is None:
                local.append(rig.local[i])
                continue
            t = list(rig.bind_translation[i])
            if o:
                t = [t[0] + o[0], t[1] + o[1], t[2] + o[2]]
            local.append(mat_from_trs(t, r or (0.0, 0.0, 0.0)))
        world = [None] * len(rig.names)
        for i in range(len(rig.names)):
            parent = rig.parent[i]
            world[i] = local[i] if parent < 0 else mat_mul(world[parent], local[i])
        skin = [mat_mul(world[i], rest_inverse[i]) for i in range(len(rig.names))]
        for v in low:
            px, py, pz = mesh.positions[v]
            joints = mesh.joints[v]
            weights = mesh.weights[v]
            y = 0.0
            for k in range(4):
                w = weights[k]
                if w <= 0.0:
                    continue
                m = skin[joints[k]]
                y += w * (m[1] * px + m[5] * py + m[9] * pz + m[13])
            if y < lowest:
                lowest = y
    return -lowest if math.isfinite(lowest) else 0.0


def _sample_clip(g, rig, monster_id, clip_name, clip, mesh=None):
    duration = float(clip["duration"])
    fps = float(clip.get("fps", 18))
    frames = max(2, int(round(duration * fps)) + 1)
    pose = clip["pose"]
    samples = []
    for f in range(frames):
        t = duration * f / (frames - 1)
        samples.append(pose(t / duration, t))

    # Ground the clip before anything is written: the hips carry a constant lift so the
    # pose's lowest vertex lands on y 0. Measured, never guessed.
    hips_name = rig.names[0]
    lift = _clip_lift(rig, mesh, samples) if mesh is not None else 0.0
    if mesh is not None:
        print(f"[ground] {monster_id} {clip_name}: hips {lift:+.3f} m")

    # Collect the bones this clip actually moves.
    touched = {}
    for rot, loc in samples:
        for name in rot:
            touched.setdefault(name, {"rot": False, "loc": False})["rot"] = True
        for name in loc:
            touched.setdefault(name, {"rot": False, "loc": False})["loc"] = True

    touched.setdefault(hips_name, {"rot": False, "loc": False})["loc"] = True

    channels = []
    samplers = []
    times = [duration * f / (frames - 1) for f in range(frames)]
    acc_time = g.add_float_accessor(times, "SCALAR")
    for name, flags in touched.items():
        bone = rig.bone(name)
        if flags["rot"]:
            values = []
            for rot, _ in samples:
                values.extend(quat_from_euler(rot.get(name, (0.0, 0.0, 0.0))))
            acc = g.add_float_accessor(values, "VEC4")
            samplers.append({"input": acc_time, "output": acc, "interpolation": "LINEAR"})
            channels.append({"sampler": len(samplers) - 1, "target": {"node": bone, "path": "rotation"}})
        if flags["loc"]:
            # Translation channels are bind + offset, never absolute: an absolute value
            # teleports the bone to the model origin and sinks the whole body through
            # the floor, which is exactly what the merged scene caught.
            values = []
            bind = rig.bind_translation[bone]
            shift = lift if name == hips_name else 0.0
            for _, loc in samples:
                offset = loc.get(name, (0.0, 0.0, 0.0))
                values.extend((bind[0] + offset[0], bind[1] + offset[1] + shift, bind[2] + offset[2]))
            acc = g.add_float_accessor(values, "VEC3")
            samplers.append({"input": acc_time, "output": acc, "interpolation": "LINEAR"})
            channels.append({"sampler": len(samplers) - 1, "target": {"node": bone, "path": "translation"}})
    return {"name": clip_name, "samplers": samplers, "channels": channels}


def rest_offset(bones, a, b):
    """Vector from bone a's rest position to bone b's, in mesh space (no rotation)."""
    index = {name: i for i, (name, _, _, _) in enumerate(bones)}
    positions = []
    for i, (_, parent, translation, _) in enumerate(bones):
        if parent:
            positions.append((positions[index[parent]][0] + translation[0],
                              positions[index[parent]][1] + translation[1],
                              positions[index[parent]][2] + translation[2]))
        else:
            positions.append(tuple(translation))
    pa, pb = positions[index[a]], positions[index[b]]
    return (pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2])

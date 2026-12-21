"""NIGHTFALL monster kit: a small, dependency-free glTF 2.0 (GLB) authoring library.

Everything here is code-generated geometry: no downloaded meshes, no recorded data.
The output is a single skinned mesh, one material, one generated texture, and a set
of animation clips, packed as a binary .glb that PlayCanvas loads as a container.

Design notes
------------
* Vertices are authored in mesh space at rest (feet at y=0, facing -Z).
* Each vertex is bound to one or two bones. A two-bone part blends along its own
  axis, which keeps elbows and knees from tearing without weight painting.
* A clip is sampled from a pose function, so motion is described by rhythm and math
  rather than by hand-keyed frames.
"""

import json
import math
import struct
import zlib

# ---------------------------------------------------------------- linear algebra

def mat_identity():
    return [1.0, 0, 0, 0, 0, 1.0, 0, 0, 0, 0, 1.0, 0, 0, 0, 0, 1.0]


def mat_mul(a, b):
    """Column-major 4x4 multiply: result = a * b."""
    out = [0.0] * 16
    for col in range(4):
        for row in range(4):
            s = 0.0
            for k in range(4):
                s += a[k * 4 + row] * b[col * 4 + k]
            out[col * 4 + row] = s
    return out


def mat_from_trs(t, r_deg=(0.0, 0.0, 0.0), s=(1.0, 1.0, 1.0)):
    x, y, z = [math.radians(v) * 0.5 for v in r_deg]
    cx, sx = math.cos(x), math.sin(x)
    cy, sy = math.cos(y), math.sin(y)
    cz, sz = math.cos(z), math.sin(z)
    qx = sx * cy * cz - cx * sy * sz
    qy = cx * sy * cz + sx * cy * sz
    qz = cx * cy * sz - sx * sy * cz
    qw = cx * cy * cz + sx * sy * sz
    return mat_from_quat(qx, qy, qz, qw, t, s)


def mat_from_quat(qx, qy, qz, qw, t=(0.0, 0.0, 0.0), s=(1.0, 1.0, 1.0)):
    xx, yy, zz = qx * qx, qy * qy, qz * qz
    xy, xz, yz = qx * qy, qx * qz, qy * qz
    wx, wy, wz = qw * qx, qw * qy, qw * qz
    m = [
        (1 - 2 * (yy + zz)) * s[0], (2 * (xy + wz)) * s[0], (2 * (xz - wy)) * s[0], 0.0,
        (2 * (xy - wz)) * s[1], (1 - 2 * (xx + zz)) * s[1], (2 * (yz + wx)) * s[1], 0.0,
        (2 * (xz + wy)) * s[2], (2 * (yz - wx)) * s[2], (1 - 2 * (xx + yy)) * s[2], 0.0,
        t[0], t[1], t[2], 1.0,
    ]
    return m


def mat_inverse(m):
    a = [[m[c * 4 + r] for c in range(4)] for r in range(4)]
    inv = [[1.0 if i == j else 0.0 for j in range(4)] for i in range(4)]
    for i in range(4):
        pivot = max(range(i, 4), key=lambda r: abs(a[r][i]))
        if abs(a[pivot][i]) < 1e-12:
            continue
        a[i], a[pivot] = a[pivot], a[i]
        inv[i], inv[pivot] = inv[pivot], inv[i]
        d = a[i][i]
        for j in range(4):
            a[i][j] /= d
            inv[i][j] /= d
        for r in range(4):
            if r == i:
                continue
            f = a[r][i]
            if f == 0.0:
                continue
            for j in range(4):
                a[r][j] -= f * a[i][j]
                inv[r][j] -= f * inv[i][j]
    out = [0.0] * 16
    for c in range(4):
        for r in range(4):
            out[c * 4 + r] = inv[r][c]
    return out


def quat_from_euler(deg):
    x, y, z = [math.radians(v) * 0.5 for v in deg]
    cx, sx = math.cos(x), math.sin(x)
    cy, sy = math.cos(y), math.sin(y)
    cz, sz = math.cos(z), math.sin(z)
    return (
        sx * cy * cz - cx * sy * sz,
        cx * sy * cz + sx * cy * sz,
        cx * cy * sz - sx * sy * cz,
        cx * cy * cz + sx * sy * sz,
    )


def lerp(a, b, t):
    return a + (b - a) * t


def smoothstep(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


# ------------------------------------------------------------------- primitives

class MeshBuilder:
    """Accumulates triangles with skin weights and per-part tone."""

    def __init__(self):
        self.positions = []
        self.normals = []
        self.uvs = []
        self.colors = []
        self.joints = []
        self.weights = []
        self.indices = []

    def add_vertex(self, pos, normal, uv, color, joints, weights):
        self.positions.append(pos)
        self.normals.append(normal)
        self.uvs.append(uv)
        self.colors.append((color[0], color[1], color[2], 1.0))
        j = list(joints)[:4] + [0] * (4 - len(joints))
        w = list(weights)[:4] + [0.0] * (4 - len(weights))
        total = sum(w) or 1.0
        self.joints.append(tuple(j))
        self.weights.append(tuple(v / total for v in w))
        return len(self.positions) - 1

    def add_tri(self, a, b, c):
        self.indices.extend((a, b, c))

    def tri_count(self):
        return len(self.indices) // 3


def _basis(axis):
    axis = _norm(axis)
    up = (0.0, 1.0, 0.0)
    if abs(axis[1]) > 0.95:
        up = (0.0, 0.0, 1.0)
    u = _norm(_cross(axis, up))
    v = _norm(_cross(axis, u))
    return u, v


def _norm(v):
    length = math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])
    if length < 1e-9:
        return (0.0, 0.0, 1.0)
    return (v[0] / length, v[1] / length, v[2] / length)


def _cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def _add(a, b):
    return (a[0] + b[0], a[1] + b[1], a[2] + b[2])


def _sub(a, b):
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def _scale(a, s):
    return (a[0] * s, a[1] * s, a[2] * s)


def tube(mb, path, radii, segs=10, color=(1, 1, 1), bones=None, blend=True,
         cap_start=True, cap_end=True, squash=1.0, uv_scale=(1.0, 1.0), max_seg=0.11):
    """Sweep a closed ring along a polyline.

    path   : list of (x, y, z) points, at least two.
    radii  : radius per point (float) or (rx, ry) per point.
    bones  : bone index per point; consecutive bones are blended along the sweep.
    """
    pts = [tuple(float(v) for v in p) for p in path]
    rs = []
    for r in radii:
        rs.append((float(r), float(r)) if isinstance(r, (int, float)) else (float(r[0]), float(r[1])))
    if bones and max_seg > 0:
        pts, rs, bones = _resample(pts, rs, bones, max_seg)
    n = len(pts)
    rings = []
    total_len = 0.0
    lengths = [0.0]
    for i in range(1, n):
        total_len += math.dist(pts[i - 1], pts[i])
        lengths.append(total_len)
    if total_len < 1e-6:
        total_len = 1.0

    for i, p in enumerate(pts):
        if i == 0:
            axis = _sub(pts[1], pts[0])
        elif i == n - 1:
            axis = _sub(pts[-1], pts[-2])
        else:
            axis = _sub(pts[i + 1], pts[i - 1])
        u_axis, v_axis = _basis(axis)
        rx, ry = rs[i]
        ring = []
        for s in range(segs):
            ang = 2.0 * math.pi * s / segs
            offset = _add(_scale(u_axis, math.cos(ang) * rx), _scale(v_axis, math.sin(ang) * ry * squash))
            pos = _add(p, offset)
            normal = _norm(_add(_scale(u_axis, math.cos(ang) / max(rx, 1e-5)),
                                _scale(v_axis, math.sin(ang) / max(ry, 1e-5))))
            uv = (s / segs * uv_scale[0], lengths[i] / total_len * uv_scale[1])
            if bones:
                if blend and i > 0 and bones[i] != bones[i - 1]:
                    # Half weight at the seam ring, so a joint bends instead of tearing.
                    j = (bones[i - 1], bones[i])
                    w = (0.5, 0.5)
                else:
                    j = (bones[i],)
                    w = (1.0,)
            else:
                j, w = (0,), (1.0,)
            ring.append(mb.add_vertex(pos, normal, uv, color, j, w))
        rings.append(ring)

    for i in range(n - 1):
        for s in range(segs):
            s2 = (s + 1) % segs
            a, b = rings[i][s], rings[i][s2]
            c, d = rings[i + 1][s2], rings[i + 1][s]
            mb.add_tri(a, b, c)
            mb.add_tri(a, c, d)

    if cap_start:
        _cap(mb, pts[0], _sub(pts[0], pts[1]), rs[0], segs, color, bones, 0)
    if cap_end:
        _cap(mb, pts[-1], _sub(pts[-1], pts[-2]), rs[-1], segs, color, bones, n - 1)


def _resample(pts, radii, bones, max_seg):
    """Insert rings so no sweep segment is longer than max_seg, for smoother bends."""
    out_p, out_r, out_b = [pts[0]], [radii[0]], [bones[0]]
    for i in range(1, len(pts)):
        a, b = pts[i - 1], pts[i]
        length = math.dist(a, b)
        steps = max(1, int(math.ceil(length / max_seg)))
        for k in range(1, steps + 1):
            t = k / steps
            out_p.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t))
            ra, rb = radii[i - 1], radii[i]
            out_r.append((ra[0] + (rb[0] - ra[0]) * t, ra[1] + (rb[1] - ra[1]) * t))
            out_b.append(bones[i])
    return out_p, out_r, out_b


def _cap(mb, center, outward, radius, segs, color, bones, index):
    axis = _norm(outward)
    u_axis, v_axis = _basis(axis)
    rx, ry = radius if isinstance(radius, tuple) else (radius, radius)
    c = mb.add_vertex(center, axis, (0.5, 0.5), color,
                      (bones[index],) if bones else (0,), (1.0,))
    ring = []
    for s in range(segs):
        ang = 2.0 * math.pi * s / segs
        offset = _add(_scale(u_axis, math.cos(ang) * rx), _scale(v_axis, math.sin(ang) * ry))
        pos = _add(center, offset)
        ring.append(mb.add_vertex(pos, axis, (0.5 + math.cos(ang) * 0.5, 0.5 + math.sin(ang) * 0.5),
                                  color, (bones[index],) if bones else (0,), (1.0,)))
    for s in range(segs):
        s2 = (s + 1) % segs
        mb.add_tri(c, ring[s2], ring[s])


def ellipsoid(mb, center, radii, segs=14, rings=9, color=(1, 1, 1), bone=0, uv_scale=(1.0, 1.0)):
    cx, cy, cz = center
    rx, ry, rz = radii
    grid = []
    for j in range(rings + 1):
        v = j / rings
        phi = math.pi * v
        row = []
        for s in range(segs):
            u = s / segs
            theta = 2.0 * math.pi * u
            x = math.sin(phi) * math.cos(theta)
            y = math.cos(phi)
            z = math.sin(phi) * math.sin(theta)
            pos = (cx + x * rx, cy + y * ry, cz + z * rz)
            normal = _norm((x / max(rx, 1e-5), y / max(ry, 1e-5), z / max(rz, 1e-5)))
            row.append(mb.add_vertex(pos, normal, (u * uv_scale[0], v * uv_scale[1]), color, (bone,), (1.0,)))
        grid.append(row)
    for j in range(rings):
        for s in range(segs):
            s2 = (s + 1) % segs
            a, b = grid[j][s], grid[j][s2]
            c, d = grid[j + 1][s2], grid[j + 1][s]
            mb.add_tri(a, b, c)
            mb.add_tri(a, c, d)


def box(mb, center, size, color=(1, 1, 1), bone=0, rot_y=0.0, rot_x=0.0, uv_scale=(1.0, 1.0)):
    hx, hy, hz = size[0] / 2, size[1] / 2, size[2] / 2
    corners = []
    for sx, sy, sz in ((-1, -1, -1), (1, -1, -1), (1, 1, -1), (-1, 1, -1),
                       (-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)):
        p = (sx * hx, sy * hy, sz * hz)
        if rot_x:
            a = math.radians(rot_x)
            p = (p[0], p[1] * math.cos(a) - p[2] * math.sin(a), p[1] * math.sin(a) + p[2] * math.cos(a))
        if rot_y:
            a = math.radians(rot_y)
            p = (p[0] * math.cos(a) + p[2] * math.sin(a), p[1], -p[0] * math.sin(a) + p[2] * math.cos(a))
        corners.append((center[0] + p[0], center[1] + p[1], center[2] + p[2]))
    faces = (
        (0, 1, 2, 3, (0, 0, -1)), (5, 4, 7, 6, (0, 0, 1)),
        (4, 0, 3, 7, (-1, 0, 0)), (1, 5, 6, 2, (1, 0, 0)),
        (3, 2, 6, 7, (0, 1, 0)), (4, 5, 1, 0, (0, -1, 0)),
    )
    for a, b, c, d, nrm in faces:
        idx = []
        for k, vi in enumerate((a, b, c, d)):
            uv = ((k in (1, 2)) * 1.0 * uv_scale[0], (k in (2, 3)) * 1.0 * uv_scale[1])
            idx.append(mb.add_vertex(corners[vi], nrm, uv, color, (bone,), (1.0,)))
        mb.add_tri(idx[0], idx[1], idx[2])
        mb.add_tri(idx[0], idx[2], idx[3])


def plate(mb, center, size, color, bone, tilt=0.0):
    """A thin flat card used for hems, straps and aprons."""
    box(mb, center, size, color, bone, rot_x=tilt)


# ------------------------------------------------------------------ GLB writing

class GltfBuilder:
    def __init__(self, name):
        self.name = name
        self.bin = bytearray()
        self.buffer_views = []
        self.accessors = []
        self.meshes = []
        self.nodes = []
        self.skins = []
        self.materials = []
        self.textures = []
        self.images = []
        self.samplers = []
        self.animations = []

    # -- binary --------------------------------------------------------------
    def _view(self, data, target=None):
        while len(self.bin) % 4:
            self.bin.append(0)
        offset = len(self.bin)
        self.bin.extend(data)
        view = {"buffer": 0, "byteOffset": offset, "byteLength": len(data)}
        if target is not None:
            view["target"] = target
        self.buffer_views.append(view)
        return len(self.buffer_views) - 1

    def _accessor(self, view, component_type, count, type_, minmax=None, normalized=False):
        acc = {"bufferView": view, "componentType": component_type, "count": count, "type": type_}
        if minmax:
            acc["min"], acc["max"] = minmax
        if normalized:
            acc["normalized"] = True
        self.accessors.append(acc)
        return len(self.accessors) - 1

    def add_float_accessor(self, values, type_, normalized=False):
        ncomp = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}[type_]
        flat = [float(v) for v in values]
        data = struct.pack("<%df" % len(flat), *flat)
        view = self._view(data, 34962)
        count = len(flat) // ncomp
        minmax = None
        if type_ in ("VEC3", "SCALAR"):
            mins = [min(flat[i::ncomp]) for i in range(ncomp)]
            maxs = [max(flat[i::ncomp]) for i in range(ncomp)]
            minmax = (mins, maxs)
        return self._accessor(view, 5126, count, type_, minmax)

    def add_uint_accessor(self, values, type_="SCALAR", bits=16):
        fmt = "<%d%s" % (len(values), "H" if bits == 16 else "I")
        data = struct.pack(fmt, *values)
        view = self._view(data, 34963 if type_ == "SCALAR" else 34962)
        comp = 5123 if bits == 16 else 5125
        return self._accessor(view, comp, len(values) // (4 if type_ == "VEC4" else 1), type_)

    def add_png(self, width, height, pixels):
        raw = bytearray()
        for y in range(height):
            raw.append(0)
            raw.extend(pixels[y * width * 4:(y + 1) * width * 4])
        def chunk(tag, payload):
            out = struct.pack(">I", len(payload)) + tag + payload
            out += struct.pack(">I", zlib.crc32(tag + payload) & 0xFFFFFFFF)
            return out
        header = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
        png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header)
        png += chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b"")
        view = self._view(png)
        self.images.append({"bufferView": view, "mimeType": "image/png"})
        self.samplers.append({"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497})
        self.textures.append({"sampler": 0, "source": 0})
        return 0

    # -- document ------------------------------------------------------------
    def build(self, mesh_node_index, scene_nodes):
        gltf = {
            "asset": {"version": "2.0", "generator": "nightfall-monster-kit"},
            "scene": 0,
            "scenes": [{"nodes": scene_nodes, "name": self.name}],
            "nodes": self.nodes,
            "meshes": self.meshes,
            "accessors": self.accessors,
            "bufferViews": self.buffer_views,
            "buffers": [{"byteLength": len(self.bin)}],
            "materials": self.materials,
        }
        if self.skins:
            gltf["skins"] = self.skins
        if self.textures:
            gltf["textures"] = self.textures
            gltf["images"] = self.images
            gltf["samplers"] = self.samplers
        if self.animations:
            gltf["animations"] = self.animations
        js = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
        while len(js) % 4:
            js += b" "
        while len(self.bin) % 4:
            self.bin.append(0)
        total = 12 + 8 + len(js) + 8 + len(self.bin)
        out = bytearray()
        out += struct.pack("<III", 0x46546C67, 2, total)
        out += struct.pack("<II", len(js), 0x4E4F534A) + js
        out += struct.pack("<II", len(self.bin), 0x004E4942) + bytes(self.bin)
        return bytes(out)

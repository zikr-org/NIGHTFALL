#!/usr/bin/env python3
"""Remap the survivor's eyeball UVs onto their own eye islands.

The shipped glb has both eyeballs' UVs scattered across the whole brown_eye atlas: the front-most
vertices - the pupils - land on uv (0.933, 0.931), which is blank pale grey above the top-right
eye. Every visible front pixel therefore samples background, so the eyes render white no matter
what the material or the lights do.

This maps each sphere onto its own island, radially, with the iris centred on the forward pole:
  theta = angle from the sphere's forward axis (+Z, the direction the eyes bulge)
  phi   = angle around that axis
  r     = theta/THETA_IRIS * r_iris inside the iris, then linear out to R_MAX at the back
  u,v   = island centre + r * (cos phi, sin phi)

The texture is a radial layout (iris in the middle, sclera and veins around it), which is why the
mapping is polar and not equirectangular.

Usage: python3 tools/eye-uv-remap.py <in.glb> <out.glb>
"""
import json
import math
import struct
import sys

# The eye material, by name rather than by index, so a re-export cannot silently target another.
EYE_MATERIAL = "Human.high-poly"
TEXTURE_NAME = "brown_eye"

# Island centres in the atlas, measured from the dark iris discs. Left sphere (x < 0) takes the
# lower-left eye, right sphere the upper-right one.
#
# v is measured with the image's TOP-left origin, which is what glTF UVs use. The iris discs sit at
# pixel (295, 726) and (721, 304) in a 1024 atlas, so their v values are 0.709 and 0.297 - NOT
# 1 - y/h. Getting that backwards puts both pupils on blank grey, which is the fault this file
# exists to fix, so it is written out rather than left as a subtraction someone can flip again.
ISLAND = {-1: (0.288, 0.709), 1: (0.704, 0.297)}
R_IRIS = 0.117      # iris radius in uv, measured as the dark disc's extent
R_MAX = 0.240       # furthest the sclera is allowed to reach from the island centre
THETA_IRIS = 0.62   # radians of sphere covered by the iris (35 degrees)
FORWARD = 2         # +Z is the direction the eyes bulge


def load_glb(path):
    data = open(path, "rb").read()
    magic, version, total = struct.unpack("<III", data[:12])
    if magic != 0x46546C67:
        raise SystemExit(f"{path} is not a glb")
    off = 12
    js = None
    binary = None
    while off < total:
        clen, ctype = struct.unpack("<II", data[off:off + 8])
        off += 8
        chunk = data[off:off + clen]
        off += clen
        if ctype == 0x4E4F534A:
            js = json.loads(chunk)
        elif ctype == 0x004E4942:
            binary = bytearray(chunk)
    return js, binary


def write_glb(path, js, binary):
    jsb = json.dumps(js, separators=(",", ":")).encode()
    jsb += b" " * ((4 - len(jsb) % 4) % 4)
    bb = bytes(binary) + b"\x00" * ((4 - len(binary) % 4) % 4)
    total = 12 + 8 + len(jsb) + 8 + len(bb)
    out = struct.pack("<III", 0x46546C67, 2, total)
    out += struct.pack("<II", len(jsb), 0x4E4F534A) + jsb
    out += struct.pack("<II", len(bb), 0x004E4942) + bb
    open(path, "wb").write(out)


def main(src, dst):
    js, binary = load_glb(src)
    acc = js["accessors"]
    views = js["bufferViews"]

    def read(i):
        a = acc[i]
        bv = views[a["bufferView"]]
        start = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
        comp = {5126: ("f", 4), 5123: ("H", 2), 5121: ("B", 1), 5125: ("I", 4)}[a["componentType"]]
        n = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
        stride = bv.get("byteStride") or comp[1] * n
        return [struct.unpack_from("<" + comp[0] * n, binary, start + k * stride) for k in range(a["count"])], start, stride

    mat_index = next((i for i, m in enumerate(js["materials"]) if m.get("name") == EYE_MATERIAL), None)
    if mat_index is None:
        raise SystemExit(f"no material named {EYE_MATERIAL}")
    prim = None
    for mesh in js["meshes"]:
        for p in mesh["primitives"]:
            if p.get("material") == mat_index and "TEXCOORD_0" in p["attributes"]:
                prim = p
                break
    if prim is None:
        raise SystemExit("no primitive with UVs on the eye material")

    pos, _, _ = read(prim["attributes"]["POSITION"])
    uv, uv_start, uv_stride = read(prim["attributes"]["TEXCOORD_0"])

    centres = {}
    for side in (-1, 1):
        pts = [p for p in pos if (p[0] < 0) == (side < 0)]
        n = len(pts)
        centres[side] = (sum(p[0] for p in pts) / n, sum(p[1] for p in pts) / n, sum(p[2] for p in pts) / n)

    remapped = 0
    for k, p in enumerate(pos):
        side = -1 if p[0] < 0 else 1
        c = centres[side]
        d = [p[i] - c[i] for i in range(3)]
        length = math.sqrt(sum(v * v for v in d)) or 1.0
        d = [v / length for v in d]
        theta = math.acos(max(-1.0, min(1.0, d[FORWARD])))
        phi = math.atan2(d[1], d[0])
        cu, cv = ISLAND[side]
        if theta <= THETA_IRIS:
            r = R_IRIS * (theta / THETA_IRIS)
        else:
            r = R_IRIS + (R_MAX - R_IRIS) * ((theta - THETA_IRIS) / (math.pi - THETA_IRIS))
        struct.pack_into("<ff", binary, uv_start + k * uv_stride,
                         cu + r * math.cos(phi), cv + r * math.sin(phi))
        remapped += 1

    write_glb(dst, js, binary)
    print(f"remapped {remapped} eye vertices from {src} to {dst}")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    main(sys.argv[1], sys.argv[2])

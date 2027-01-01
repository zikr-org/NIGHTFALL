#!/usr/bin/env python3
"""Feather a hair alpha map inside a glb, so the hairline stops being a staircase.

`PlayerRig.ts` forces every material whose name contains "short" to BLEND_NONE with alphaTest 0.5.
The survivor's hair (`Human.short02`) is caught by that rule, and its mask is near-binary - 57.9%
of the map is fully transparent and 59.9% sits below 128 - so the 0.5 isoline has almost no gradient
to follow and the hairline is cut as a hard stepped edge.

This blurs the alpha channel only (colour untouched), which gives the isoline a contour to follow.
The new image is APPENDED as a new bufferView and the image's bufferView index is repointed. Nothing
existing in the buffer is moved: rebuilding the whole BIN chunk is what made an earlier attempt fail
to load with "The source image could not be decoded", because a repacked view that is off by a byte
decodes as garbage while the JSON still validates.

Usage: python3 tools/hair-alpha-feather.py <in.glb> <out.glb> [blur_px]
"""
import io
import json
import struct
import sys

from PIL import Image, ImageFilter

IMAGE_NAME = "short02"     # the hair's diffuse map, by name rather than by index
DEFAULT_BLUR = 1.6         # pixels; Lilian's hair used 1.6 and read as a soft edge, not a fringe


def load(path):
    data = open(path, "rb").read()
    magic, _version, total = struct.unpack("<III", data[:12])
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


def write(path, js, binary):
    jsb = json.dumps(js, separators=(",", ":")).encode()
    jsb += b" " * ((4 - len(jsb) % 4) % 4)
    total = 12 + 8 + len(jsb) + 8 + len(binary)
    out = struct.pack("<III", 0x46546C67, 2, total)
    out += struct.pack("<II", len(jsb), 0x4E4F534A) + jsb
    out += struct.pack("<II", len(binary), 0x004E4942) + bytes(binary)
    open(path, "wb").write(out)


def main(src, dst, blur):
    js, binary = load(src)
    entry = next((im for im in js["images"] if IMAGE_NAME in (im.get("name") or "")), None)
    if entry is None:
        raise SystemExit(f"no image named like {IMAGE_NAME}")
    view = js["bufferViews"][entry["bufferView"]]
    start = view.get("byteOffset", 0)
    image = Image.open(io.BytesIO(bytes(binary[start:start + view["byteLength"]]))).convert("RGBA")
    alpha = image.split()[3].filter(ImageFilter.GaussianBlur(blur))
    feathered = image.copy()
    feathered.putalpha(alpha)
    buf = io.BytesIO()
    feathered.save(buf, format="PNG")
    payload = buf.getvalue()

    # Append, never repack. Every existing view keeps its offset, so nothing that already decoded
    # can stop decoding.
    while len(binary) % 4:
        binary.append(0)
    offset = len(binary)
    binary.extend(payload)
    while len(binary) % 4:
        binary.append(0)
    js["bufferViews"].append({"buffer": 0, "byteOffset": offset, "byteLength": len(payload)})
    entry["bufferView"] = len(js["bufferViews"]) - 1
    entry["mimeType"] = "image/png"
    js["buffers"][0]["byteLength"] = len(binary)

    write(dst, js, binary)
    print(f"feathered {IMAGE_NAME} alpha by {blur} px: {view['byteLength']} B -> {len(payload)} B, "
          f"appended at {offset}, wrote {dst}")


if __name__ == "__main__":
    if len(sys.argv) < 3:
        raise SystemExit(__doc__)
    main(sys.argv[1], sys.argv[2], float(sys.argv[3]) if len(sys.argv) > 3 else DEFAULT_BLUR)

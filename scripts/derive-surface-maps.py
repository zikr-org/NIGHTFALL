"""Derive normal and roughness maps for the hospital set from their own albedo.

The shipped normal maps were near-constant (std 0.12 to 2.81 on 0..255) and the wall roughness
map was uniformly rough (std 3.65), so the whole set behaved as flat colour with a scalar gloss.
This writes real maps at the same resolution the set already ships, so the GPU memory cost does
not change by a byte.

Usage: python3 scripts/derive-surface-maps.py [--dry]
"""
import sys
import numpy as np
from PIL import Image, ImageFilter

ROOT = "public/textures/hospital"
LEGACY = "public/textures"
DRY = "--dry" in sys.argv


NORMAL_SIZE = 512  # the set already ships its normal and roughness maps at 512


def load_gray(path, size=None):
    img = Image.open(path).convert("L")
    if size:
        img = img.resize((size, size), Image.LANCZOS)
    return np.asarray(img).astype(np.float32) / 255.0


def blur(a, radius):
    img = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))
    return np.asarray(img.filter(ImageFilter.GaussianBlur(radius))).astype(np.float32) / 255.0


def normal_from_height(height, strength, radius=1.2):
    """High-pass the height first.

    A photographed albedo carries a slow luminance tilt across the frame - vignetting, uneven
    light on the wall when it was shot - and differentiating that raw produces a normal map with
    one constant tilt, which reads as a permanent light from one side. Removing everything below
    a 12 px radius leaves the surface detail and drops the tilt.
    """
    hp = height - blur(height, 12.0)
    dx = (np.roll(hp, -1, axis=1) - np.roll(hp, 1, axis=1)) * 0.5
    dy = (np.roll(hp, -1, axis=0) - np.roll(hp, 1, axis=0)) * 0.5
    # Normalise the gradient to a target slope, so the same strength means the same bumpiness on
    # a soft plaster albedo and on a high-contrast terrazzo one.
    scale = strength / (np.std(np.concatenate([dx.ravel(), dy.ravel()])) + 1e-6)
    nx = -dx * scale
    ny = -dy * scale
    nz = np.ones_like(nx)
    length = np.sqrt(nx * nx + ny * ny + nz * nz)
    nx, ny, nz = nx / length, ny / length, nz / length
    rgb = np.stack([nx * 0.5 + 0.5, ny * 0.5 + 0.5, nz * 0.5 + 0.5], axis=-1)
    return np.clip(rgb * 255.0, 0, 255).astype(np.uint8)


def roughness_map(albedo, base, grime, speck, seed=7):
    """Low-frequency staining from the albedo itself, plus fine dirt, around a base value."""
    rng = np.random.default_rng(seed)
    low = blur(albedo, 9)
    low = (low - low.mean()) / (low.std() + 1e-6)
    fine = rng.normal(0, 1, albedo.shape).astype(np.float32)
    fine = blur(fine, 1.6)
    value = base + grime * low + speck * fine
    value = blur(value, 0.6)
    return np.clip(value * 255.0, 0, 255).astype(np.uint8)


def report(name, arr):
    g = arr.astype(np.float32)
    if g.ndim == 3:
        g = g.mean(axis=2)
    print(f"  {name:22s} {arr.shape[1]}x{arr.shape[0]} mean {g.mean():6.1f} std {g.std():5.2f}")


def save(name, arr):
    path = f"{ROOT}/{name}"
    if DRY:
        report(name, arr)
        return
    Image.fromarray(arr).save(path, quality=88, subsampling=0)
    report(name, arr)


print("deriving normal maps (height = albedo luminance)")
for name, strength in [("wall", 0.20), ("dado", 0.24), ("floor", 0.34), ("ceiling", 0.16)]:
    albedo = load_gray(f"{ROOT}/{name}-color.jpg", NORMAL_SIZE)
    save(f"{name}-normal.jpg", normal_from_height(albedo, strength))

print("deriving roughness maps")
save("wall-rough.jpg", roughness_map(load_gray(f"{ROOT}/wall-color.jpg", NORMAL_SIZE), 0.90, 0.05, 0.006, seed=11))
save("dado-rough.jpg", roughness_map(load_gray(f"{ROOT}/dado-color.jpg", NORMAL_SIZE), 0.52, 0.07, 0.008, seed=23))

# The ward walls and the corridor's pre-kit dressing still use the legacy /textures set, whose
# wall normal is std 7.7 and whose tiles carry no roughness variation. Same treatment, same
# resolution as shipped, so the ward and the kit stop looking like two different buildings'
# worth of surface.
print("deriving legacy set maps (wards, dressing)")
for name, strength in [("wall", 0.18), ("tiles", 0.26)]:
    albedo = load_gray(f"{LEGACY}/{name}-color.jpg", NORMAL_SIZE)
    save_legacy = normal_from_height(albedo, strength)
    Image.fromarray(save_legacy).save(f"{LEGACY}/{name}-normal.jpg", quality=88, subsampling=0)
    report(f"{name}-normal.jpg", save_legacy)
save_legacy = roughness_map(load_gray(f"{LEGACY}/wall-color.jpg", NORMAL_SIZE), 0.86, 0.06, 0.006, seed=31)
Image.fromarray(save_legacy).save(f"{LEGACY}/wall-rough.jpg", quality=88, subsampling=0)
report("wall-rough.jpg", save_legacy)
save_legacy = roughness_map(load_gray(f"{LEGACY}/tiles-color.jpg", NORMAL_SIZE), 0.55, 0.05, 0.008, seed=37)
Image.fromarray(save_legacy).save(f"{LEGACY}/tiles-rough.jpg", quality=88, subsampling=0)
report("tiles-rough.jpg", save_legacy)

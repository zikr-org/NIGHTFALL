"""The six NIGHTFALL monsters, defined as parameters for one generator.

Every monster is described here as data: a bone chain in mesh space, a set of parts
swept or stamped onto those bones, and a pose function per clip. Nothing is copied
between monsters: the skeleton shape is a shared convenience, the proportions,
silhouette and rhythm are per-monster.

Conventions: metres, feet at y = 0, the creature faces -Z (PlayCanvas forward), one
material, one generated texture, vertex colours carrying the tone.

Run:  python3 scripts/generate-monsters-glb.py [outdir]
"""

import math
import os
import sys

from monster_rig import build_monster

TAU = math.pi * 2.0


def sway(phase, amp, offset=0.0):
    return math.sin(TAU * (phase + offset)) * amp


def rise(phase, power=0.6):
    """A scare builds and releases across the clip instead of starting fully posed."""
    return math.sin(math.pi * min(1.0, max(0.0, phase))) ** power


def bone(name, parent, world, rot=(0.0, 0.0, 0.0)):
    return (name, parent, world, rot)


def build_bones(absolute):
    """Turn world-space joint positions into a parent-relative bone table."""
    world = {}
    table = []
    for name, parent, pos, rot in absolute:
        world[name] = pos
        if parent is None:
            table.append((name, None, pos, rot))
        else:
            p = world[parent]
            table.append((name, parent, (pos[0] - p[0], pos[1] - p[1], pos[2] - p[2]), rot))
    return table


def mid(a, b, t=0.5):
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t)


# --------------------------------------------------------------------- palette
# Values are kept low on purpose: the game's torch runs at intensity 4.2 and a pale
# 0.9 base blows out to white. These read as pale cloth and dead skin under it.

SKIN = (0.58, 0.53, 0.49)
SKIN_PALE = (0.68, 0.65, 0.61)
SKIN_GREY = (0.5, 0.5, 0.5)
GOWN = (0.56, 0.57, 0.54)
GOWN_DIRTY = (0.38, 0.37, 0.34)
CLOTH_DARK = (0.26, 0.27, 0.28)
UNIFORM = (0.62, 0.64, 0.66)
UNIFORM_DARK = (0.3, 0.33, 0.36)
RUBBER = (0.18, 0.19, 0.2)
BLOOD = (0.3, 0.05, 0.05)
METAL = (0.42, 0.45, 0.48)
HAIR = (0.14, 0.13, 0.13)


# ------------------------------------------------------------------ limb pieces

def arm(bone_shoulder, bone_elbow, bone_wrist, shoulder, elbow, wrist,
        r0=0.07, r1=0.055, r2=0.042, color=SKIN, segs=14, sleeve=None, fingers=True):
    """Upper arm, elbow ball and forearm, with an optional sleeve and fingers."""
    parts = []
    upper_color = sleeve if sleeve else color
    parts.append({"shape": "tube", "path": [shoulder, mid(shoulder, elbow, 0.5), elbow],
                  "radii": [r0 * 1.12, r0, r1], "bone": [bone_shoulder, bone_elbow],
                  "color": upper_color, "segs": segs})
    parts.append({"shape": "ellipsoid", "center": elbow, "radii": (r1 * 1.05, r1 * 1.05, r1 * 1.05),
                  "bone": bone_elbow, "color": color, "segs": 10, "rings": 8})
    parts.append({"shape": "tube", "path": [elbow, mid(elbow, wrist, 0.5), wrist],
                  "radii": [r1, r1 * 0.92, r2], "bone": [bone_elbow, bone_wrist],
                  "color": color, "segs": segs})
    if fingers:
        for offset in (-0.028, 0.0, 0.028):
            tip = (wrist[0] + offset * 1.6, wrist[1] - 0.09, wrist[2] - 0.035)
            parts.append({"shape": "tube", "path": [wrist, mid(wrist, tip, 0.55), tip],
                          "radii": [r2 * 0.5, r2 * 0.38, r2 * 0.2],
                          "bone": bone_wrist, "color": color, "segs": 6})
    return parts


def leg(bone_hip, bone_knee, bone_ankle, hip, knee, ankle, foot,
        r0=0.095, r1=0.075, r2=0.055, color=CLOTH_DARK, segs=14, foot_color=RUBBER,
        foot_size=(0.14, 0.09, 0.29)):
    return [
        {"shape": "tube", "path": [hip, mid(hip, knee, 0.5), knee],
         "radii": [r0, r0 * 0.92, r1], "bone": [bone_hip, bone_knee],
         "color": color, "segs": segs},
        {"shape": "ellipsoid", "center": knee, "radii": (r1, r1, r1),
         "bone": bone_knee, "color": color, "segs": 10, "rings": 8},
        {"shape": "tube", "path": [knee, mid(knee, ankle, 0.5), ankle],
         "radii": [r1 * 0.96, r1 * 0.82, r2], "bone": [bone_knee, bone_ankle],
         "color": color, "segs": segs},
        {"shape": "ellipsoid", "center": ankle, "radii": (r2, r2, r2),
         "bone": bone_ankle, "color": foot_color, "segs": 8, "rings": 6},
        {"shape": "box", "center": foot, "size": foot_size,
         "bone": bone_ankle, "color": foot_color},
    ]


def cloth_strips(center, radius, height, count, color, bone_name, width=0.07, phase=0.0):
    """Ragged strips hanging off a hem, so the silhouette is torn rather than coned."""
    parts = []
    for i in range(count):
        angle = TAU * i / count + phase
        x = center[0] + math.cos(angle) * radius
        z = center[2] + math.sin(angle) * radius
        drop = height * (0.7 + 0.3 * math.sin(i * 2.4))
        parts.append({"shape": "box", "center": (x, center[1] - drop * 0.5, z),
                      "size": (width, drop, 0.03), "bone": bone_name, "color": color,
                      "rot_y": -math.degrees(angle)})
    return parts


# -------------------------------------------------------------------- STALKER

def stalker():
    bones = build_bones([
        bone("root", None, (0, 0, 0)),
        bone("hips", "root", (0, 0.95, 0)),
        bone("spine", "hips", (0, 1.2, 0)),
        bone("chest", "spine", (0, 1.44, 0)),
        bone("neck", "chest", (0, 1.62, 0)),
        bone("head", "neck", (0, 1.74, 0)),
        bone("jaw", "head", (0, 1.71, -0.06)),
        bone("clav_l", "chest", (-0.09, 1.56, 0)),
        bone("arm_l", "clav_l", (-0.245, 1.55, 0)),
        bone("fore_l", "arm_l", (-0.3, 1.18, -0.02)),
        bone("hand_l", "fore_l", (-0.32, 0.9, -0.03)),
        bone("clav_r", "chest", (0.09, 1.56, 0)),
        bone("arm_r", "clav_r", (0.245, 1.55, 0)),
        bone("fore_r", "arm_r", (0.3, 1.18, -0.02)),
        bone("hand_r", "fore_r", (0.32, 0.9, -0.03)),
        bone("thigh_l", "hips", (-0.12, 0.95, 0)),
        bone("shin_l", "thigh_l", (-0.13, 0.5, 0.01)),
        bone("foot_l", "shin_l", (-0.13, 0.07, -0.02)),
        bone("thigh_r", "hips", (0.12, 0.95, 0)),
        bone("shin_r", "thigh_r", (0.13, 0.5, 0.01)),
        bone("foot_r", "shin_r", (0.13, 0.07, -0.02)),
    ])
    parts = [
        # Gown: shoulders wide and flat, waist pinched, hem flared and torn.
        # One lofted surface from hem to shoulders. The pinched waist is what stops
        # it reading as a cone; the hem flares past the knees.
        {"shape": "tube",
         "path": [(0, 1.63, 0), (0, 1.5, 0), (0, 1.34, 0), (0, 1.2, 0), (0, 1.05, 0),
                  (0, 0.9, 0), (0, 0.74, 0), (0, 0.58, 0), (0, 0.44, 0), (0, 0.34, 0)],
         "radii": [(0.18, 0.132), (0.19, 0.14), (0.175, 0.132), (0.163, 0.126), (0.172, 0.132),
                   (0.196, 0.15), (0.228, 0.172), (0.262, 0.196), (0.29, 0.212), (0.305, 0.22)],
         "bone": ["chest", "chest", "spine", "spine", "spine", "hips", "hips", "hips", "hips", "hips"],
         "color": GOWN, "segs": 22, "uv_scale": (2.0, 3.0), "cap_start": True, "cap_end": False},
        {"shape": "ellipsoid", "center": (0, 1.56, 0), "radii": (0.235, 0.1, 0.145),
         "bone": "chest", "color": GOWN, "segs": 16, "rings": 10},
        {"shape": "tube", "path": [(-0.05, 1.57, 0), (-0.245, 1.55, 0)], "radii": [0.085, 0.075],
         "bone": ["clav_l", "arm_l"], "color": GOWN, "segs": 10},
        {"shape": "tube", "path": [(0.05, 1.57, 0), (0.245, 1.55, 0)], "radii": [0.085, 0.075],
         "bone": ["clav_r", "arm_r"], "color": GOWN, "segs": 10},
        {"shape": "tube", "path": [(0, 1.6, 0), (0, 1.72, 0)], "radii": [0.078, 0.072],
         "bone": "neck", "color": SKIN, "segs": 12},
        {"shape": "tube", "path": [(0, 1.58, 0), (0, 1.67, 0)], "radii": [(0.14, 0.115), (0.115, 0.1)],
         "bone": "chest", "color": GOWN_DIRTY, "segs": 14, "cap_start": False},
        # A stretched oval, 0.336 tall against 0.208 wide, in the darkest cloth tone
        # instead of the pale skin one: a shape the scene lights, not a lit mannequin.
        # No eyes are baked in; the threat cue is separate emissive geometry that only
        # switches on in the hunt, so the face stays blank until it matters.
        {"shape": "ellipsoid", "center": (0, 1.805, -0.012), "radii": (0.104, 0.168, 0.116),
         "bone": "head", "color": (0.3, 0.28, 0.27), "segs": 22, "rings": 18},
        {"shape": "ellipsoid", "center": (0, 1.795, -0.072), "radii": (0.088, 0.112, 0.05),
         "bone": "head", "color": (0.34, 0.32, 0.3), "segs": 18, "rings": 14},
        {"shape": "ellipsoid", "center": (0, 1.72, -0.048), "radii": (0.07, 0.062, 0.058),
         "bone": "jaw", "color": (0.3, 0.28, 0.27), "segs": 16, "rings": 12},
        {"shape": "box", "center": (0, 1.735, -0.104), "size": (0.064, 0.009, 0.02),
         "bone": "jaw", "color": (0.06, 0.05, 0.05)},
        # Torn seams down the gown.
        {"shape": "box", "center": (0.02, 1.2, -0.13), "size": (0.05, 0.42, 0.02),
         "bone": "spine", "color": BLOOD},
        {"shape": "box", "center": (-0.06, 0.9, -0.15), "size": (0.07, 0.3, 0.02),
         "bone": "hips", "color": GOWN_DIRTY},
    ]
    parts += cloth_strips((0, 0.36, 0), 0.29, 0.12, 12, GOWN_DIRTY, "hips", width=0.06)
    for side, sign in (("l", -1), ("r", 1)):
        parts += arm(f"arm_{side}", f"fore_{side}", f"hand_{side}",
                     (sign * 0.245, 1.55, 0), (sign * 0.3, 1.18, -0.02), (sign * 0.32, 0.9, -0.03),
                     r0=0.072, r1=0.055, r2=0.042, color=SKIN, sleeve=GOWN)
        parts.append({"shape": "ellipsoid", "center": (sign * 0.32, 0.87, -0.035),
                      "radii": (0.052, 0.085, 0.048), "bone": f"hand_{side}", "color": SKIN_PALE,
                      "segs": 12, "rings": 8})
        parts += leg(f"thigh_{side}", f"shin_{side}", f"foot_{side}",
                     (sign * 0.12, 0.95, 0), (sign * 0.13, 0.5, 0.01), (sign * 0.13, 0.07, -0.02),
                     (sign * 0.13, 0.045, -0.1), r0=0.095, r1=0.072, r2=0.05,
                     color=SKIN_GREY, foot_color=SKIN_GREY)
        parts.append({"shape": "box", "center": (sign * 0.13, 0.3, 0.0), "size": (0.13, 0.22, 0.13),
                      "bone": f"shin_{side}", "color": BLOOD})

    def pose(phase, t, swing=1.0, lean=0.0, speed=1.0):
        p = TAU * phase
        step = math.sin(p)
        rot = {
            "hips": (lean * 0.3, sway(phase, 3.0), sway(phase, 2.2)),
            "spine": (lean * 0.4 + sway(phase, 1.4, 0.25), 0.0, 0.0),
            "chest": (lean * 0.3, sway(phase, 2.0, 0.5), sway(phase, 1.2, 0.5)),
            "neck": (-lean * 0.5, sway(phase, 3.0, 0.3), 0.0),
            "head": (-lean * 0.4 + math.sin(p * 0.5) * 3.0, sway(phase, 6.0, 0.15), sway(phase, 4.0, 0.2)),
            "thigh_l": (step * 24.0, 0.0, 0.0),
            "thigh_r": (-step * 24.0, 0.0, 0.0),
            "shin_l": (max(0.0, -step) * 34.0, 0.0, 0.0),
            "shin_r": (max(0.0, step) * 34.0, 0.0, 0.0),
            "arm_l": (-step * 16.0 - lean * 0.6, 0.0, -4.0),
            "arm_r": (step * 16.0 - lean * 0.6, 0.0, 4.0),
            "fore_l": (10.0 + abs(step) * 6.0, 0.0, 0.0),
            "fore_r": (10.0 + abs(step) * 6.0, 0.0, 0.0),
        }
        loc = {"hips": (0.0, abs(math.sin(p)) * 0.022 * speed, 0.0)}
        return rot, loc

    def scare_pose(phase, t):
        """The arms come up and out until the creature is a cross, not a column.

        The old scare raised the arms forward, which shortens the creature instead of
        making it taller: the walk already reads 1.97 m tall and 0.85 m wide, so a scare
        that reads the same shape is not a scare. Overhead the same arms add most of a
        metre above the head and take the width past 1.5 m, and the sleeves follow them.
        """
        r = rise(phase)
        rot = {
            "hips": (-3.0 * r, 0.0, 0.0),
            "spine": (-5.0 * r, 0.0, 0.0),
            "chest": (-4.0 * r, 0.0, 0.0),
            "neck": (-12.0 * r, 0.0, 0.0),
            "head": (-16.0 * r, sway(phase, 5.0), 0.0),
            "jaw": (-20.0 * r, 0.0, 0.0),
            "arm_l": (-152.0 * r, 0.0, -46.0 * r - 4.0),
            "arm_r": (-152.0 * r, 0.0, 46.0 * r + 4.0),
            "fore_l": (12.0 * r, 0.0, 0.0), "fore_r": (12.0 * r, 0.0, 0.0),
            "thigh_l": (-6.0 * r, 0.0, 0.0), "thigh_r": (-6.0 * r, 0.0, 0.0),
        }
        return rot, {"hips": (0.0, 0.0, 0.0)}

    clips = {
        "idle": {"duration": 5.0, "fps": 16, "pose": lambda ph, t: pose(ph, t, swing=0.12, lean=1.0)},
        "walk": {"duration": 2.3, "fps": 18, "pose": lambda ph, t: pose(ph, t, swing=1.0, lean=2.0)},
        "chase": {"duration": 1.1, "fps": 20, "pose": lambda ph, t: pose(ph, t, swing=1.7, lean=9.0, speed=1.6)},
        "scare": {"duration": 1.3, "fps": 20, "pose": scare_pose},
        "stun": {"duration": 1.4, "fps": 16, "pose": lambda ph, t: (
            {"spine": (14.0, 0, 0), "neck": (18.0, 0, 0), "head": (20.0, 0, 0),
             "arm_l": (-30.0, 0, -20.0), "arm_r": (-30.0, 0, 20.0)},
            {"hips": (0.0, -0.04, 0.0)})},
    }
    return {"id": "stalker", "detail": 1.45, "name": "THE STALKER", "bones": bones, "parts": parts,
            "clips": clips, "texture_seed": 3, "stain": 0.5, "roughness": 0.9}


# -------------------------------------------------------------------- CRAWLER

def crawler():
    bones = build_bones([
        bone("root", None, (0, 0, 0)),
        bone("hips", "root", (0, 0.5, 0.26)),
        bone("spine", "hips", (0, 0.54, -0.06)),
        bone("chest", "spine", (0, 0.52, -0.38)),
        bone("neck", "chest", (0, 0.44, -0.64)),
        bone("head", "neck", (0, 0.36, -0.8)),
        bone("jaw", "head", (0, 0.3, -0.9)),
        bone("clav_l", "chest", (-0.08, 0.5, -0.5)),
        bone("arm_l", "clav_l", (-0.24, 0.48, -0.54)),
        bone("fore_l", "arm_l", (-0.27, 0.16, -0.82)),
        bone("hand_l", "fore_l", (-0.29, 0.03, -1.0)),
        bone("clav_r", "chest", (0.08, 0.5, -0.5)),
        bone("arm_r", "clav_r", (0.24, 0.48, -0.54)),
        bone("fore_r", "arm_r", (0.27, 0.16, -0.82)),
        bone("hand_r", "fore_r", (0.29, 0.03, -1.0)),
        bone("thigh_l", "hips", (-0.15, 0.44, 0.4)),
        bone("shin_l", "thigh_l", (-0.18, 0.14, 0.66)),
        bone("foot_l", "shin_l", (-0.19, 0.04, 0.78)),
        bone("thigh_r", "hips", (0.15, 0.44, 0.4)),
        bone("shin_r", "thigh_r", (0.18, 0.14, 0.66)),
        bone("foot_r", "shin_r", (0.19, 0.04, 0.78)),
        bone("tail1", "hips", (0, 0.46, 0.5)),
        bone("tail2", "tail1", (0, 0.36, 0.78)),
        bone("tail3", "tail2", (0, 0.26, 1.0)),
    ])
    parts = [
        {"shape": "tube",
         "path": [(0, 0.5, 0.34), (0, 0.54, 0.08), (0, 0.55, -0.18), (0, 0.48, -0.46), (0, 0.42, -0.66)],
         "radii": [(0.2, 0.18), (0.24, 0.21), (0.23, 0.2), (0.18, 0.16), (0.13, 0.12)],
         "bone": ["hips", "spine", "chest", "chest"],
         "color": (0.52, 0.47, 0.43), "segs": 16, "uv_scale": (2.0, 3.0)},
        # Vertebrae: the first thing a torch finds in a dark corridor.
        {"shape": "tube",
         "path": [(0, 0.66, 0.3), (0, 0.69, 0.02), (0, 0.68, -0.26), (0, 0.58, -0.52)],
         "radii": [0.035, 0.042, 0.036, 0.024], "bone": ["hips", "spine", "chest", "chest"],
         "color": (0.72, 0.69, 0.64), "segs": 10},
        {"shape": "tube", "path": [(-0.1, 0.66, 0.24), (0.1, 0.66, 0.24)], "radii": [0.02, 0.02],
         "bone": "hips", "color": (0.66, 0.63, 0.58), "segs": 6},
        {"shape": "tube", "path": [(-0.1, 0.68, -0.05), (0.1, 0.68, -0.05)], "radii": [0.022, 0.022],
         "bone": "spine", "color": (0.66, 0.63, 0.58), "segs": 6},
        {"shape": "tube", "path": [(-0.09, 0.63, -0.34), (0.09, 0.63, -0.34)], "radii": [0.02, 0.02],
         "bone": "chest", "color": (0.66, 0.63, 0.58), "segs": 6},
        {"shape": "tube", "path": [(0, 0.44, -0.64), (0, 0.4, -0.74)], "radii": [(0.11, 0.1), (0.1, 0.09)],
         "bone": "neck", "color": (0.52, 0.47, 0.43), "segs": 12},
        # The head is the one part that has to read as a face at torch range, so it is
        # built as bone rather than as a ball: a cranium, a brow ridge cocked to one
        # side, sockets under it, cheekbones of different sizes, and a jaw that hangs
        # lower on the right with a mouth that runs too far up that cheek. Nothing
        # here is symmetric, and nothing is a circle.
        {"shape": "ellipsoid", "center": (0, 0.365, -0.815), "radii": (0.112, 0.098, 0.15),
         "bone": "head", "color": (0.6, 0.56, 0.51), "segs": 18, "rings": 14},
        # Brow: a sweep across the front, higher on the right than the left.
        {"shape": "tube",
         "path": [(-0.096, 0.368, -0.912), (-0.052, 0.378, -0.948), (0.0, 0.392, -0.958),
                  (0.056, 0.404, -0.946), (0.096, 0.386, -0.910)],
         "radii": [(0.024, 0.018), (0.032, 0.026), (0.034, 0.028), (0.030, 0.024), (0.022, 0.016)],
         "bone": "head", "color": (0.68, 0.64, 0.58), "segs": 12},
        # Sockets, sunk under the brow and not the same size.
        {"shape": "ellipsoid", "center": (-0.050, 0.350, -0.944), "radii": (0.034, 0.026, 0.022),
         "bone": "head", "color": (0.07, 0.06, 0.06), "segs": 12, "rings": 9},
        {"shape": "ellipsoid", "center": (0.048, 0.356, -0.939), "radii": (0.027, 0.021, 0.018),
         "bone": "head", "color": (0.07, 0.06, 0.06), "segs": 12, "rings": 9},
        # Cheekbones. The right one is swollen.
        {"shape": "ellipsoid", "center": (-0.082, 0.330, -0.902), "radii": (0.040, 0.032, 0.048),
         "bone": "head", "color": (0.64, 0.60, 0.55), "segs": 12, "rings": 9},
        {"shape": "ellipsoid", "center": (0.078, 0.320, -0.896), "radii": (0.052, 0.044, 0.056),
         "bone": "head", "color": (0.64, 0.60, 0.55), "segs": 12, "rings": 9},
        # Teeth, at three heights, so the upper jaw is not a clean edge either.
        {"shape": "box", "center": (-0.030, 0.286, -0.958), "size": (0.012, 0.018, 0.012),
         "bone": "head", "color": (0.72, 0.70, 0.64)},
        {"shape": "box", "center": (0.000, 0.283, -0.962), "size": (0.011, 0.022, 0.012),
         "bone": "head", "color": (0.72, 0.70, 0.64)},
        {"shape": "box", "center": (0.030, 0.291, -0.955), "size": (0.010, 0.015, 0.010),
         "bone": "head", "color": (0.72, 0.70, 0.64)},
        # Mandible: a line from ear to ear that dips lowest off-centre, so the jaw hangs.
        {"shape": "tube",
         "path": [(-0.072, 0.318, -0.880), (-0.030, 0.284, -0.932), (0.020, 0.272, -0.955),
                  (0.062, 0.300, -0.900)],
         "radii": [(0.028, 0.024), (0.024, 0.020), (0.020, 0.017), (0.024, 0.020)],
         "bone": "jaw", "color": (0.58, 0.54, 0.50), "segs": 12},
        # The mouth: a crooked slash that runs up the right cheek, plus the corner.
        {"shape": "box", "center": (0.004, 0.296, -0.951), "size": (0.100, 0.030, 0.020),
         "bone": "jaw", "color": (0.14, 0.03, 0.03), "rot_y": 6.0},
        {"shape": "box", "center": (0.062, 0.304, -0.928), "size": (0.044, 0.014, 0.014),
         "bone": "jaw", "color": (0.14, 0.03, 0.03), "rot_y": 24.0},
        # A torn lip hanging at that corner.
        {"shape": "ellipsoid", "center": (0.054, 0.276, -0.924), "radii": (0.016, 0.026, 0.014),
         "bone": "jaw", "color": (0.6, 0.34, 0.31), "segs": 10, "rings": 7},
        {"shape": "tube", "path": [(0, 0.46, 0.48), (0, 0.36, 0.76), (0, 0.26, 0.98), (0, 0.22, 1.12)],
         "radii": [0.08, 0.058, 0.04, 0.014], "bone": ["tail1", "tail2", "tail3", "tail3"],
         "color": (0.5, 0.45, 0.41), "segs": 10},
    ]
    for side, sign in (("l", -1), ("r", 1)):
        parts.append({"shape": "tube", "path": [(sign * 0.08, 0.5, -0.5), (sign * 0.24, 0.48, -0.54)],
                      "radii": [0.08, 0.07], "bone": [f"clav_{side}", f"arm_{side}"],
                      "color": (0.55, 0.5, 0.46), "segs": 10})
        parts += arm(f"arm_{side}", f"fore_{side}", f"hand_{side}",
                     (sign * 0.24, 0.48, -0.54), (sign * 0.27, 0.16, -0.82), (sign * 0.29, 0.03, -1.0),
                     r0=0.062, r1=0.05, r2=0.036, color=(0.58, 0.53, 0.48))
        parts.append({"shape": "ellipsoid", "center": (sign * 0.29, 0.02, -1.02),
                      "radii": (0.05, 0.03, 0.07), "bone": f"hand_{side}",
                      "color": (0.66, 0.63, 0.58), "segs": 10, "rings": 7})
        parts += leg(f"thigh_{side}", f"shin_{side}", f"foot_{side}",
                     (sign * 0.15, 0.44, 0.4), (sign * 0.18, 0.14, 0.66), (sign * 0.19, 0.04, 0.78),
                     (sign * 0.19, 0.03, 0.85), r0=0.06, r1=0.045, r2=0.03,
                     color=(0.5, 0.45, 0.41), foot_color=(0.4, 0.36, 0.33),
                     foot_size=(0.1, 0.06, 0.2))
        parts.append({"shape": "ellipsoid", "center": (sign * 0.17, 0.44, 0.42),
                      "radii": (0.09, 0.09, 0.09), "bone": f"thigh_{side}",
                      "color": (0.5, 0.45, 0.41), "segs": 10, "rings": 7})

    def pose(phase, t, swing=1.0, rear=0.0):
        p = TAU * phase
        pull = math.sin(p)
        rot = {
            "hips": (-rear, sway(phase, 2.0), sway(phase, 5.0)),
            "spine": (rear * 0.6, 0.0, sway(phase, 3.0, 0.2)),
            "chest": (rear * 0.5, 0.0, sway(phase, 2.0, 0.4)),
            "neck": (-rear * 1.2, 0.0, 0.0),
            "head": (-6.0 - rear * 0.4, sway(phase, 8.0), sway(phase, 3.0, 0.3)),
            "jaw": (-4.0 + abs(pull) * 5.0, 0, 0),
            "arm_l": (pull * 26.0 * swing, 0.0, -6.0),
            "arm_r": (-pull * 26.0 * swing, 0.0, 6.0),
            "fore_l": (-18.0 + pull * 16.0 * swing, 0, 0),
            "fore_r": (-18.0 - pull * 16.0 * swing, 0, 0),
            "hand_l": (pull * 12.0, 0, 0),
            "hand_r": (-pull * 12.0, 0, 0),
            "thigh_l": (-10.0 + sway(phase, 6.0), 0, 0),
            "thigh_r": (-10.0 - sway(phase, 6.0), 0, 0),
            "shin_l": (14.0, 0, 0), "shin_r": (14.0, 0, 0),
            "tail1": (0, 0, sway(phase, 14.0, 0.1)),
            "tail2": (0, 0, sway(phase, 18.0, 0.25)),
            "tail3": (0, 0, sway(phase, 22.0, 0.4)),
        }
        loc = {"hips": (0.0, abs(pull) * 0.02 * swing, -abs(pull) * 0.02 * swing)}
        return rot, loc

    def rear_pose(phase, t):
        """The scare, as a different shape from the crawl.

        The old scare was the crawl with the front pitched down, which read as "still
        crawling at you". This one lifts the front off the ground, brings the head up,
        opens the arms and whips the tail, so the silhouette changes instead of leaning.
        """
        rise = math.sin(math.pi * min(1.0, max(0.0, phase))) ** 0.7
        rot = {
            "hips": (46.0 * rise, 0.0, 0.0),
            "spine": (26.0 * rise, 0.0, 0.0),
            "chest": (18.0 * rise, 0.0, 0.0),
            # The chest is already 90 degrees up at the peak, so the neck and head have to
            # come back the other way or the face ends up pointing at the ceiling behind
            # the creature - which is what the first pass did, and it meant the player
            # never saw the head at the moment the head matters.
            "neck": (-30.0 * rise, 0.0, 0.0),
            "head": (-24.0 * rise, sway(phase, 6.0), 0.0),
            "jaw": (-22.0 * rise, 0.0, 0.0),
            "arm_l": (-24.0 * rise, 0.0, -34.0 * rise - 6.0),
            "arm_r": (-24.0 * rise, 0.0, 34.0 * rise + 6.0),
            "fore_l": (-40.0 * rise - 18.0 * (1.0 - rise), 0.0, 0.0),
            "fore_r": (-40.0 * rise - 18.0 * (1.0 - rise), 0.0, 0.0),
            "hand_l": (18.0 * rise, 0.0, 0.0),
            "hand_r": (18.0 * rise, 0.0, 0.0),
            "thigh_l": (-18.0 * rise, 0.0, 0.0),
            "thigh_r": (-18.0 * rise, 0.0, 0.0),
            "shin_l": (24.0 * rise, 0.0, 0.0),
            "shin_r": (24.0 * rise, 0.0, 0.0),
            "tail1": (-16.0 * rise, 0.0, sway(phase, 10.0)),
            "tail2": (-20.0 * rise, 0.0, sway(phase, 14.0)),
            "tail3": (-24.0 * rise, 0.0, sway(phase, 18.0)),
        }
        # Pitching up about the hips drops the tail, so the body rises by the same amount:
        # the pose is authored with its contacts at the origin, not 30 cm under it.
        loc = {"hips": (0.0, 0.35 * rise, -0.04 * rise)}
        return rot, loc

    clips = {
        "idle": {"duration": 4.4, "fps": 14, "pose": lambda ph, t: pose(ph, t, swing=0.15)},
        "walk": {"duration": 3.0, "fps": 16, "pose": lambda ph, t: pose(ph, t, swing=1.0)},
        "chase": {"duration": 0.8, "fps": 22, "pose": lambda ph, t: pose(ph, t, swing=1.8)},
        "scare": {"duration": 1.2, "fps": 20, "pose": rear_pose},
        "stun": {"duration": 1.2, "fps": 16, "pose": lambda ph, t: (
            {"hips": (8.0, 0, 0), "spine": (10.0, 0, 0), "neck": (18.0, 0, 0), "head": (22.0, 0, 0),
             "arm_l": (20.0, 0, -14.0), "arm_r": (20.0, 0, 14.0),
             "tail1": (0, 0, 30.0), "tail2": (0, 0, 40.0), "tail3": (0, 0, 50.0)},
            {"hips": (0.0, -0.05, 0.0)})},
    }
    return {"id": "crawler", "detail": 1.45, "name": "THE CRAWLER", "bones": bones, "parts": parts,
            "clips": clips, "texture_seed": 19, "stain": 0.62, "roughness": 0.75}


# -------------------------------------------------------------------- PRESENCE

def presence():
    bones = build_bones([
        bone("root", None, (0, 0, 0)),
        bone("hips", "root", (0, 1.18, 0)),
        bone("spine", "hips", (0, 1.44, 0)),
        bone("chest", "spine", (0, 1.7, 0)),
        bone("neck", "chest", (0, 1.9, 0)),
        bone("head", "neck", (0, 2.02, 0)),
        bone("clav_l", "chest", (-0.09, 1.78, 0)),
        bone("arm_l", "clav_l", (-0.22, 1.76, 0)),
        bone("fore_l", "arm_l", (-0.28, 1.3, -0.01)),
        bone("hand_l", "fore_l", (-0.3, 0.9, -0.02)),
        bone("clav_r", "chest", (0.09, 1.78, 0)),
        bone("arm_r", "clav_r", (0.22, 1.76, 0)),
        bone("fore_r", "arm_r", (0.28, 1.3, -0.01)),
        bone("hand_r", "fore_r", (0.3, 0.9, -0.02)),
        bone("thigh_l", "hips", (-0.1, 1.14, 0)),
        bone("shin_l", "thigh_l", (-0.1, 0.62, 0)),
        bone("foot_l", "shin_l", (-0.1, 0.05, -0.02)),
        bone("thigh_r", "hips", (0.1, 1.14, 0)),
        bone("shin_r", "thigh_r", (0.1, 0.62, 0)),
        bone("foot_r", "shin_r", (0.1, 0.05, -0.02)),
    ])
    parts = [
        # One unbroken column of cloth: no knees, no stride, no visible feet.
        {"shape": "tube",
         "path": [(0, 1.8, 0), (0, 1.55, 0), (0, 1.2, 0), (0, 0.8, 0), (0, 0.4, 0), (0, 0.05, 0)],
         "radii": [(0.17, 0.13), (0.19, 0.145), (0.2, 0.15), (0.24, 0.18), (0.31, 0.23), (0.38, 0.29)],
         "bone": ["chest", "spine", "hips", "hips", "hips", "hips"],
         "color": (0.4, 0.42, 0.44), "segs": 18, "uv_scale": (2.0, 4.0), "cap_end": False},
        {"shape": "ellipsoid", "center": (0, 1.74, 0), "radii": (0.2, 0.11, 0.14),
         "bone": "chest", "color": (0.4, 0.42, 0.44), "segs": 14, "rings": 9},
        {"shape": "tube", "path": [(-0.05, 1.77, 0), (-0.22, 1.76, 0)], "radii": [0.07, 0.06],
         "bone": ["clav_l", "arm_l"], "color": (0.4, 0.42, 0.44), "segs": 10},
        {"shape": "tube", "path": [(0.05, 1.77, 0), (0.22, 1.76, 0)], "radii": [0.07, 0.06],
         "bone": ["clav_r", "arm_r"], "color": (0.4, 0.42, 0.44), "segs": 10},
        {"shape": "tube", "path": [(0, 1.84, 0), (0, 1.94, 0)], "radii": [0.06, 0.055],
         "bone": "neck", "color": (0.5, 0.48, 0.46), "segs": 12},
        {"shape": "ellipsoid", "center": (0, 2.04, -0.005), "radii": (0.1, 0.145, 0.11),
         "bone": "head", "color": (0.55, 0.53, 0.5), "segs": 18, "rings": 14},
        # A veil of cloth over the face instead of features.
        {"shape": "tube", "path": [(0, 2.12, 0), (0, 1.94, -0.02)], "radii": [(0.115, 0.12), (0.105, 0.1)],
         "bone": "head", "color": (0.33, 0.35, 0.37), "segs": 14, "cap_end": False},
        {"shape": "box", "center": (0, 1.5, -0.16), "size": (0.03, 0.6, 0.02),
         "bone": "spine", "color": (0.22, 0.23, 0.24)},
    ]
    for side, sign in (("l", -1), ("r", 1)):
        # Sleeves that swallow the arms down to the fingers.
        parts.append({"shape": "tube",
                      "path": [(sign * 0.22, 1.76, 0), (sign * 0.25, 1.53, -0.01), (sign * 0.28, 1.3, -0.01)],
                      "radii": [0.09, 0.085, 0.1], "bone": [f"arm_{side}", f"fore_{side}"],
                      "color": (0.38, 0.4, 0.42), "segs": 12})
        parts.append({"shape": "tube", "path": [(sign * 0.28, 1.3, -0.01), (sign * 0.3, 0.95, -0.02)],
                      "radii": [0.095, 0.07], "bone": [f"fore_{side}", f"hand_{side}"],
                      "color": (0.38, 0.4, 0.42), "segs": 12, "cap_end": False})
        for offset in (-0.03, 0.0, 0.03):
            parts.append({"shape": "tube",
                          "path": [(sign * 0.3 + offset, 0.92, -0.02), (sign * 0.31 + offset, 0.78, -0.03)],
                          "radii": [0.011, 0.005], "bone": f"hand_{side}",
                          "color": (0.56, 0.54, 0.5), "segs": 6})
    parts += cloth_strips((0, 0.12, 0), 0.34, 0.1, 18, (0.3, 0.32, 0.34), "hips", width=0.09)

    def pose(phase, t, glide=1.0, lean=0.0):
        rot = {
            "hips": (lean * 0.2, 0.0, sway(phase, 2.4)),
            "spine": (lean * 0.3, 0.0, sway(phase, 1.6, 0.1)),
            "chest": (lean * 0.4, 0.0, sway(phase, 1.2, 0.2)),
            "neck": (-lean * 0.6, sway(phase, 4.0, 0.35), 0.0),
            "head": (-lean * 0.5, sway(phase, 9.0, 0.4), sway(phase, 5.0, 0.3)),
            "arm_l": (sway(phase, 4.0, 0.15) - lean * 0.3, 0.0, -3.0 - sway(phase, 3.0)),
            "arm_r": (sway(phase, 4.0, 0.65) - lean * 0.3, 0.0, 3.0 + sway(phase, 3.0, 0.5)),
            "fore_l": (sway(phase, 6.0, 0.3), 0, 0),
            "fore_r": (sway(phase, 6.0, 0.8), 0, 0),
            # The legs never take a step; they only trail inside the robe.
            "thigh_l": (sway(phase, 3.0, 0.2), 0, 0),
            "thigh_r": (sway(phase, 3.0, 0.7), 0, 0),
        }
        loc = {"hips": (sway(phase, 0.05 * glide), 0.0, 0.0)}
        return rot, loc

    clips = {
        "idle": {"duration": 7.0, "fps": 12, "pose": lambda ph, t: pose(ph, t, glide=0.4)},
        "walk": {"duration": 4.6, "fps": 14, "pose": lambda ph, t: pose(ph, t, glide=1.0)},
        "approach": {"duration": 3.0, "fps": 16, "pose": lambda ph, t: pose(ph, t, glide=0.7, lean=5.0)},
        "scare": {"duration": 1.6, "fps": 18, "pose": lambda ph, t: (
            {"spine": (-6.0, 0, 0), "neck": (-16.0, 0, 0), "head": (-18.0, 0, 0),
             "arm_l": (-24.0, 0, -34.0), "arm_r": (-24.0, 0, 34.0),
             "fore_l": (-10.0, 0, 0), "fore_r": (-10.0, 0, 0)},
            {"hips": (0.0, 0.1 * math.sin(math.pi * ph), 0.0)})},
        "stun": {"duration": 1.8, "fps": 12, "pose": lambda ph, t: (
            {"neck": (10.0, 0, 0), "head": (12.0, 0, 0), "arm_l": (6.0, 0, -8.0), "arm_r": (6.0, 0, 8.0)},
            {"hips": (0.0, -0.03, 0.0)})},
    }
    return {"id": "presence", "detail": 1.6, "name": "THE PRESENCE", "bones": bones, "parts": parts,
            "clips": clips, "texture_seed": 41, "stain": 0.45, "roughness": 0.95}


# ---------------------------------------------------------------------- NURSE

def keyed(phase, keys, smooth=False):
    """Sample a held-key curve: plateaus are what give the Nurse her hitch."""
    p = phase % 1.0
    for i in range(len(keys) - 1):
        p0, v0 = keys[i]
        p1, v1 = keys[i + 1]
        if p0 <= p <= p1:
            if p1 - p0 < 1e-6:
                return v1
            t = (p - p0) / (p1 - p0)
            if smooth:
                t = t * t * (3 - 2 * t)
            return v0 + (v1 - v0) * t
    return keys[-1][1]


def nurse():
    bones = build_bones([
        bone("root", None, (0, 0, 0)),
        bone("hips", "root", (0, 0.92, 0)),
        bone("spine", "hips", (0, 1.16, 0)),
        bone("chest", "spine", (0, 1.4, 0)),
        bone("neck", "chest", (0, 1.56, 0)),
        bone("head", "neck", (0, 1.66, 0)),
        bone("jaw", "head", (0, 1.63, -0.055)),
        bone("clav_l", "chest", (-0.08, 1.5, 0)),
        bone("arm_l", "clav_l", (-0.2, 1.49, 0)),
        bone("fore_l", "arm_l", (-0.24, 1.16, -0.06)),
        bone("hand_l", "fore_l", (-0.1, 1.0, -0.22)),
        bone("clav_r", "chest", (0.08, 1.5, 0)),
        bone("arm_r", "clav_r", (0.2, 1.49, 0)),
        bone("fore_r", "arm_r", (0.24, 1.16, -0.06)),
        bone("hand_r", "fore_r", (0.1, 1.0, -0.22)),
        bone("thigh_l", "hips", (-0.1, 0.9, 0)),
        bone("shin_l", "thigh_l", (-0.11, 0.48, 0.01)),
        bone("foot_l", "shin_l", (-0.11, 0.06, -0.02)),
        bone("thigh_r", "hips", (0.1, 0.9, 0)),
        bone("shin_r", "thigh_r", (0.11, 0.48, 0.01)),
        bone("foot_r", "shin_r", (0.11, 0.06, -0.02)),
    ])
    parts = [
        # Starched dress: narrow at the waist, flared at the knee, hard edges.
        {"shape": "tube",
         "path": [(0, 1.52, 0), (0, 1.36, 0), (0, 1.1, 0), (0, 0.86, 0), (0, 0.62, 0)],
         "radii": [(0.16, 0.11), (0.17, 0.12), (0.14, 0.105), (0.19, 0.14), (0.24, 0.18)],
         "bone": ["chest", "spine", "spine", "hips", "hips"],
         "color": UNIFORM, "segs": 16, "uv_scale": (2.0, 3.0), "cap_end": False},
        {"shape": "ellipsoid", "center": (0, 1.48, 0), "radii": (0.185, 0.09, 0.12),
         "bone": "chest", "color": UNIFORM, "segs": 14, "rings": 9},
        # Apron: a flat panel, the strongest read of the uniform at distance.
        {"shape": "box", "center": (0, 1.1, -0.145), "size": (0.28, 0.62, 0.02),
         "bone": "spine", "color": (0.72, 0.73, 0.72)},
        {"shape": "box", "center": (0, 1.32, -0.14), "size": (0.1, 0.14, 0.02),
         "bone": "chest", "color": (0.3, 0.3, 0.3)},
        {"shape": "tube", "path": [(0, 1.55, 0), (0, 1.63, 0)], "radii": [0.055, 0.05],
         "bone": "neck", "color": SKIN_PALE, "segs": 12},
        # The most human head of the six, and the worse for it: cheekbones, a nose,
        # sunken sockets and a mouth a little too wide.
        {"shape": "ellipsoid", "center": (0, 1.735, -0.012), "radii": (0.092, 0.128, 0.098),
         "bone": "head", "color": (0.62, 0.6, 0.56), "segs": 22, "rings": 16},
        {"shape": "ellipsoid", "center": (0, 1.69, -0.07), "radii": (0.072, 0.07, 0.05),
         "bone": "head", "color": (0.56, 0.54, 0.5), "segs": 18, "rings": 12},
        {"shape": "ellipsoid", "center": (-0.05, 1.755, -0.07), "radii": (0.032, 0.024, 0.03),
         "bone": "head", "color": (0.58, 0.56, 0.52), "segs": 12, "rings": 9},
        {"shape": "ellipsoid", "center": (0.05, 1.755, -0.07), "radii": (0.032, 0.024, 0.03),
         "bone": "head", "color": (0.58, 0.56, 0.52), "segs": 12, "rings": 9},
        {"shape": "box", "center": (0, 1.712, -0.1), "size": (0.026, 0.05, 0.028),
         "bone": "head", "color": (0.55, 0.53, 0.49)},
        {"shape": "box", "center": (0, 1.662, -0.094), "size": (0.078, 0.011, 0.02),
         "bone": "jaw", "color": (0.26, 0.05, 0.05)},
        # Starch cap with a brim: the read that says nurse before the face does.
        {"shape": "ellipsoid", "center": (0, 1.848, 0.0), "radii": (0.1, 0.046, 0.102),
         "bone": "head", "color": (0.66, 0.67, 0.65), "segs": 18, "rings": 12},
        {"shape": "box", "center": (0, 1.824, -0.1), "size": (0.176, 0.02, 0.05),
         "bone": "head", "color": (0.62, 0.63, 0.61)},
    ]
    for side, sign in (("l", -1), ("r", 1)):
        parts += arm(f"arm_{side}", f"fore_{side}", f"hand_{side}",
                     (sign * 0.2, 1.49, 0), (sign * 0.24, 1.16, -0.06), (sign * 0.1, 1.0, -0.22),
                     r0=0.058, r1=0.045, r2=0.035, color=UNIFORM, sleeve=UNIFORM, fingers=False)
        parts.append({"shape": "ellipsoid", "center": (sign * 0.08, 0.99, -0.24),
                      "radii": (0.045, 0.06, 0.055), "bone": f"hand_{side}", "color": SKIN_PALE,
                      "segs": 10, "rings": 7})
        parts += leg(f"thigh_{side}", f"shin_{side}", f"foot_{side}",
                     (sign * 0.1, 0.9, 0), (sign * 0.11, 0.48, 0.01), (sign * 0.11, 0.06, -0.02),
                     (sign * 0.11, 0.035, -0.09), r0=0.062, r1=0.05, r2=0.04,
                     color=(0.86, 0.86, 0.84), foot_color=(0.94, 0.94, 0.92),
                     foot_size=(0.1, 0.07, 0.24))

    left_keys = [(0.0, -20.0), (0.24, -20.0), (0.28, 8.0), (0.54, 8.0), (0.58, -20.0), (0.99, -20.0)]
    right_keys = [(0.0, 8.0), (0.24, 8.0), (0.28, -20.0), (0.54, -20.0), (0.58, 8.0), (0.99, 8.0)]

    def pose(phase, t, swing=1.0, haste=0.0):
        left = keyed(phase, left_keys) * swing
        right = keyed(phase, right_keys) * swing
        # The head never stops tilting, even while the body holds still.
        rot = {
            "hips": (0.0, 0.0, sway(phase, 1.6)),
            "spine": (haste * 6.0, 0.0, 0.0),
            "chest": (haste * 4.0, 0.0, sway(phase, 1.2, 0.2)),
            "neck": (0.0, sway(phase, 3.0, 0.1), 12.0),
            "head": (sway(phase, 3.0, 0.4), sway(phase, 5.0, 0.2), 16.0),
            "thigh_l": (left, 0, 0), "thigh_r": (right, 0, 0),
            "shin_l": (max(0.0, -left) * 0.9, 0, 0), "shin_r": (max(0.0, -right) * 0.9, 0, 0),
            "arm_l": (sway(phase, 3.0) - haste * 20.0, 0, -8.0),
            "arm_r": (sway(phase, 3.0, 0.5) - haste * 20.0, 0, 8.0),
            "fore_l": (-8.0, 0, 0), "fore_r": (-8.0, 0, 0),
        }
        loc = {"hips": (0.0, abs(math.sin(TAU * phase)) * 0.012, 0.0)}
        return rot, loc

    def scare_pose(phase, t):
        """She does not lunge, she unfolds: straightens out of the hitch and reaches up.

        Opening the arms sideways made her wider but no taller, which reads as opening up
        rather than rearing. Raising them takes her well past her own 1.89 m, and the head
        goes back with them so the face is still what the player sees.
        """
        r = rise(phase)
        rot = {
            "hips": (-2.0 * r, 0.0, 0.0),
            "spine": (-6.0 * r, 0.0, 0.0),
            "chest": (-5.0 * r, 0.0, 0.0),
            "neck": (-10.0 * r, 0.0, 0.0),
            "head": (-12.0 * r, sway(phase, 4.0), -6.0 * r),
            "jaw": (-26.0 * r, 0.0, 0.0),
            "arm_l": (150.0 * r, 0.0, -26.0 * r - 4.0),
            "arm_r": (150.0 * r, 0.0, 26.0 * r + 4.0),
            "fore_l": (14.0 * r, 0.0, 0.0), "fore_r": (14.0 * r, 0.0, 0.0),
            "thigh_l": (-4.0 * r, 0.0, 0.0), "thigh_r": (-4.0 * r, 0.0, 0.0),
        }
        return rot, {"hips": (0.0, 0.0, 0.0)}

    clips = {
        "idle": {"duration": 5.2, "fps": 14, "pose": lambda ph, t: pose(ph, t, swing=0.08)},
        "walk": {"duration": 3.2, "fps": 16, "pose": lambda ph, t: pose(ph, t, swing=1.0)},
        "chase": {"duration": 0.9, "fps": 22, "pose": lambda ph, t: pose(ph, t, swing=1.5, haste=1.0)},
        "scare": {"duration": 1.1, "fps": 20, "pose": scare_pose},
        "stun": {"duration": 1.5, "fps": 14, "pose": lambda ph, t: (
            {"neck": (-12.0, 0, 4.0), "head": (-14.0, 0, 6.0),
             "arm_l": (10.0, 0, -14.0), "arm_r": (10.0, 0, 14.0)},
            {"hips": (0.0, -0.03, 0.0)})},
    }
    return {"id": "nurse", "detail": 1.5, "name": "THE NURSE", "bones": bones, "parts": parts,
            "clips": clips, "texture_seed": 61, "stain": 0.4, "roughness": 0.7}


# -------------------------------------------------------------------- PATIENT

def patient():
    bones = build_bones([
        bone("root", None, (0, 0, 0)),
        bone("hips", "root", (0, 0.95, 0)),
        bone("spine", "hips", (0, 1.16, -0.06)),
        bone("chest", "spine", (0, 1.34, -0.16)),
        bone("neck", "chest", (0, 1.46, -0.24)),
        bone("head", "neck", (0, 1.54, -0.31)),
        bone("jaw", "head", (0, 1.5, -0.37)),
        bone("clav_l", "chest", (-0.08, 1.42, -0.18)),
        bone("arm_l", "clav_l", (-0.19, 1.4, -0.19)),
        bone("fore_l", "arm_l", (-0.22, 1.06, -0.2)),
        bone("hand_l", "fore_l", (-0.23, 0.78, -0.22)),
        bone("clav_r", "chest", (0.08, 1.42, -0.18)),
        bone("arm_r", "clav_r", (0.19, 1.4, -0.19)),
        bone("fore_r", "arm_r", (0.22, 1.06, -0.2)),
        bone("hand_r", "fore_r", (0.23, 0.78, -0.22)),
        bone("thigh_l", "hips", (-0.11, 0.93, 0)),
        bone("shin_l", "thigh_l", (-0.12, 0.5, 0.02)),
        bone("foot_l", "shin_l", (-0.12, 0.05, -0.01)),
        bone("thigh_r", "hips", (0.11, 0.93, 0)),
        bone("shin_r", "thigh_r", (0.12, 0.52, 0.02)),
        bone("foot_r", "shin_r", (0.12, 0.05, -0.01)),
    ])
    parts = [
        {"shape": "tube",
         "path": [(0, 1.4, -0.2), (0, 1.24, -0.12), (0, 1.06, -0.04), (0, 0.9, 0), (0, 0.68, 0)],
         "radii": [(0.19, 0.13), (0.2, 0.14), (0.17, 0.12), (0.19, 0.13), (0.23, 0.17)],
         "bone": ["chest", "spine", "spine", "hips", "hips"],
         "color": (0.6, 0.6, 0.57), "segs": 16, "uv_scale": (2.0, 3.0), "cap_end": False},
        {"shape": "ellipsoid", "center": (0, 1.4, -0.19), "radii": (0.2, 0.09, 0.13),
         "bone": "chest", "color": (0.6, 0.6, 0.57), "segs": 14, "rings": 9},
        {"shape": "box", "center": (0, 1.1, -0.19), "size": (0.06, 0.4, 0.02),
         "bone": "spine", "color": BLOOD},
        {"shape": "tube", "path": [(0, 1.44, -0.22), (0, 1.5, -0.28)], "radii": [0.06, 0.055],
         "bone": "neck", "color": SKIN_GREY, "segs": 12},
        {"shape": "ellipsoid", "center": (0, 1.56, -0.33), "radii": (0.095, 0.12, 0.105),
         "bone": "head", "color": (0.6, 0.57, 0.53), "segs": 18, "rings": 14},
        {"shape": "box", "center": (0, 1.51, -0.42), "size": (0.07, 0.05, 0.04),
         "bone": "jaw", "color": (0.25, 0.08, 0.08)},
        {"shape": "box", "center": (0, 1.6, -0.42), "size": (0.15, 0.025, 0.02),
         "bone": "head", "color": (0.22, 0.2, 0.2)},
        {"shape": "box", "center": (0, 1.57, -0.42), "size": (0.15, 0.02, 0.02),
         "bone": "head", "color": (0.22, 0.2, 0.2)},
        # Hospital band on the left wrist.
        {"shape": "tube", "path": [(-0.23, 0.82, -0.22), (-0.23, 0.86, -0.22)],
         "radii": [0.05, 0.05], "bone": "hand_l", "color": (0.85, 0.85, 0.8), "segs": 10},
    ]
    for side, sign in (("l", -1), ("r", 1)):
        parts += arm(f"arm_{side}", f"fore_{side}", f"hand_{side}",
                     (sign * 0.19, 1.4, -0.19), (sign * 0.22, 1.06, -0.2), (sign * 0.23, 0.78, -0.22),
                     r0=0.055, r1=0.042, r2=0.032, color=(0.58, 0.55, 0.5),
                     sleeve=(0.58, 0.58, 0.55), fingers=False)
        parts.append({"shape": "ellipsoid", "center": (sign * 0.23, 0.75, -0.23),
                      "radii": (0.04, 0.055, 0.045), "bone": f"hand_{side}",
                      "color": SKIN_GREY, "segs": 10, "rings": 7})
        # Bare legs below the gown, one thinner than the other.
        thin = 0.9 if side == "l" else 1.0
        parts += leg(f"thigh_{side}", f"shin_{side}", f"foot_{side}",
                     (sign * 0.11, 0.93, 0), (sign * 0.12, 0.5, 0.02), (sign * 0.12, 0.05, -0.01),
                     (sign * 0.12, 0.03, -0.08), r0=0.075 * thin, r1=0.06 * thin, r2=0.045 * thin,
                     color=(0.56, 0.53, 0.49), foot_color=(0.5, 0.47, 0.43),
                     foot_size=(0.11, 0.06, 0.24))

    left_keys = [(0.0, -14.0), (0.2, -14.0), (0.34, 6.0), (0.6, 6.0), (0.74, -14.0), (0.99, -14.0)]
    right_keys = [(0.0, 4.0), (0.16, 4.0), (0.3, -12.0), (0.52, -12.0), (0.7, 4.0), (0.99, 4.0)]

    def pose(phase, t, swing=1.0, haste=0.0):
        left = keyed(phase, left_keys, smooth=True) * swing
        right = keyed(phase, right_keys, smooth=True) * swing
        rot = {
            "hips": (0.0, sway(phase, 3.0), sway(phase, 4.0)),
            "spine": (6.0 + sway(phase, 2.0), 0.0, sway(phase, 2.0, 0.2)),
            "chest": (4.0, 0.0, sway(phase, 1.5, 0.4)),
            "neck": (6.0, sway(phase, 6.0, 0.2), 6.0),
            "head": (8.0 + sway(phase, 5.0, 0.3), sway(phase, 10.0), 12.0 + sway(phase, 6.0, 0.5)),
            "thigh_l": (left, 0, 0), "thigh_r": (right, 0, 0),
            "shin_l": (max(0.0, -left) * 1.2, 0, 0), "shin_r": (max(0.0, -right) * 1.2, 0, 0),
            "arm_l": (sway(phase, 8.0, 0.1) - haste * 14.0, 0, -6.0),
            "arm_r": (sway(phase, 5.0, 0.6) - haste * 14.0, 0, 6.0),
            "fore_l": (12.0 + sway(phase, 6.0, 0.2), 0, 0),
            "fore_r": (8.0 + sway(phase, 4.0, 0.7), 0, 0),
        }
        loc = {"hips": (0.0, abs(math.sin(TAU * phase)) * 0.018, 0.0)}
        return rot, loc

    def scare_pose(phase, t):
        """It stops shuffling and comes up to its full height with its arms out.

        The old scare hunched it further, which made it shorter than its own walk - a
        thing shrinking at you. Straightening the hunched spine and lifting the arms
        takes it past its walk height instead, and the head comes up off the chest.
        """
        r = rise(phase)
        rot = {
            "hips": (-4.0 * r, 0.0, 0.0),
            "spine": (-16.0 * r, 0.0, 0.0),
            "chest": (-10.0 * r, 0.0, 0.0),
            "neck": (-14.0 * r, 0.0, 0.0),
            "head": (-14.0 * r, sway(phase, 6.0), -8.0 * r),
            "jaw": (-24.0 * r, 0.0, 0.0),
            "arm_l": (-126.0 * r, 0.0, -34.0 * r - 6.0),
            "arm_r": (-126.0 * r, 0.0, 34.0 * r + 6.0),
            "fore_l": (10.0 * r, 0.0, 0.0), "fore_r": (10.0 * r, 0.0, 0.0),
            "thigh_l": (-6.0 * r, 0.0, 0.0), "thigh_r": (-6.0 * r, 0.0, 0.0),
        }
        return rot, {"hips": (0.0, 0.0, 0.0)}

    clips = {
        "idle": {"duration": 5.6, "fps": 12, "pose": lambda ph, t: pose(ph, t, swing=0.1)},
        "walk": {"duration": 3.4, "fps": 14, "pose": lambda ph, t: pose(ph, t, swing=1.0)},
        "chase": {"duration": 1.2, "fps": 18, "pose": lambda ph, t: pose(ph, t, swing=1.4, haste=1.0)},
        "scare": {"duration": 1.2, "fps": 18, "pose": scare_pose},
        "stun": {"duration": 1.5, "fps": 12, "pose": lambda ph, t: (
            {"spine": (14.0, 0, 0), "neck": (16.0, 0, 0), "head": (20.0, 0, 0),
             "arm_l": (8.0, 0, -10.0), "arm_r": (8.0, 0, 10.0)},
            {"hips": (0.0, -0.05, 0.0)})},
    }
    return {"id": "patient", "detail": 1.45, "name": "THE PATIENT", "bones": bones, "parts": parts,
            "clips": clips, "texture_seed": 83, "stain": 0.6, "roughness": 0.85}


# --------------------------------------------------------------------- WARDEN

def warden():
    bones = build_bones([
        bone("root", None, (0, 0, 0)),
        bone("hips", "root", (0, 1.25, 0)),
        bone("spine", "hips", (0, 1.58, 0)),
        bone("chest", "spine", (0, 1.92, 0)),
        bone("neck", "chest", (0, 2.14, 0)),
        bone("head", "neck", (0, 2.26, 0)),
        bone("jaw", "head", (0, 2.2, -0.08)),
        bone("clav_l", "chest", (-0.12, 2.04, 0)),
        bone("arm_l", "clav_l", (-0.34, 2.0, 0)),
        bone("fore_l", "arm_l", (-0.4, 1.5, -0.02)),
        bone("hand_l", "fore_l", (-0.42, 1.12, -0.03)),
        bone("clav_r", "chest", (0.12, 2.04, 0)),
        bone("arm_r", "clav_r", (0.34, 2.0, 0)),
        bone("fore_r", "arm_r", (0.4, 1.5, -0.02)),
        bone("hand_r", "fore_r", (0.42, 1.12, -0.03)),
        bone("thigh_l", "hips", (-0.18, 1.2, 0)),
        bone("shin_l", "thigh_l", (-0.19, 0.66, 0.01)),
        bone("foot_l", "shin_l", (-0.19, 0.09, -0.03)),
        bone("thigh_r", "hips", (0.18, 1.2, 0)),
        bone("shin_r", "thigh_r", (0.19, 0.66, 0.01)),
        bone("foot_r", "shin_r", (0.19, 0.09, -0.03)),
    ])
    parts = [
        # A slab of a body: wide chest, straight sides, no waist to speak of.
        {"shape": "tube",
         "path": [(0, 2.08, 0), (0, 1.92, 0), (0, 1.6, 0), (0, 1.3, 0), (0, 0.95, 0), (0, 0.7, 0)],
         "radii": [(0.34, 0.2), (0.36, 0.22), (0.32, 0.2), (0.31, 0.2), (0.34, 0.22), (0.37, 0.24)],
         "bone": ["chest", "chest", "spine", "hips", "hips", "hips"],
         "color": (0.3, 0.32, 0.34), "segs": 18, "uv_scale": (2.0, 3.0), "cap_end": False},
        {"shape": "ellipsoid", "center": (0, 2.02, 0), "radii": (0.4, 0.13, 0.22),
         "bone": "chest", "color": (0.32, 0.34, 0.36), "segs": 18, "rings": 10},
        # Rubber apron down the front: the one bright shape on the silhouette.
        # A rubber apron with a shape: bib, waist, skirt, straps, a pocket.
        {"shape": "tube", "path": [(0, 1.88, -0.235), (0, 1.7, -0.245), (0, 1.52, -0.248)],
         "radii": [(0.2, 0.012), (0.21, 0.014), (0.185, 0.012)],
         "bone": ["chest", "spine"], "color": (0.46, 0.39, 0.31), "segs": 12},
        {"shape": "tube", "path": [(0, 1.52, -0.252), (0, 1.16, -0.256), (0, 0.82, -0.25)],
         "radii": [(0.185, 0.012), (0.23, 0.016), (0.27, 0.014)],
         "bone": ["spine", "hips"], "color": (0.44, 0.37, 0.29), "segs": 12},
        {"shape": "box", "center": (0, 1.34, -0.268), "size": (0.2, 0.16, 0.02),
         "bone": "spine", "color": (0.36, 0.3, 0.24)},
        {"shape": "tube", "path": [(-0.14, 1.92, -0.23), (-0.16, 1.62, -0.24)],
         "radii": [0.022, 0.018], "bone": "chest", "color": (0.3, 0.26, 0.21), "segs": 6},
        {"shape": "tube", "path": [(0.14, 1.92, -0.23), (0.16, 1.62, -0.24)],
         "radii": [0.022, 0.018], "bone": "chest", "color": (0.3, 0.26, 0.21), "segs": 6},
        {"shape": "box", "center": (0, 2.0, -0.21), "size": (0.52, 0.24, 0.04),
         "bone": "chest", "color": (0.28, 0.29, 0.3)},
        {"shape": "tube", "path": [(0, 2.1, 0), (0, 2.2, 0)], "radii": [0.09, 0.085],
         "bone": "neck", "color": (0.34, 0.33, 0.31), "segs": 12},
        # Small head, flat mask: the wrong size for the body.
        {"shape": "ellipsoid", "center": (0, 2.3, -0.01), "radii": (0.11, 0.13, 0.12),
         "bone": "head", "color": (0.5, 0.48, 0.44), "segs": 16, "rings": 12},
        {"shape": "box", "center": (0, 2.29, -0.115), "size": (0.19, 0.19, 0.04),
         "bone": "head", "color": (0.62, 0.6, 0.55)},
        {"shape": "box", "center": (0, 2.33, -0.135), "size": (0.15, 0.03, 0.02),
         "bone": "head", "color": (0.1, 0.1, 0.1)},
        {"shape": "box", "center": (0, 2.24, -0.135), "size": (0.11, 0.03, 0.02),
         "bone": "head", "color": (0.1, 0.1, 0.1)},
        {"shape": "box", "center": (0, 2.05, 0.02), "size": (0.36, 0.1, 0.3),
         "bone": "chest", "color": (0.24, 0.25, 0.26)},
        {"shape": "tube", "path": [(-0.2, 1.98, -0.2), (-0.16, 1.5, -0.22)],
         "radii": [0.025, 0.02], "bone": "chest", "color": METAL, "segs": 6},
        {"shape": "tube", "path": [(0.2, 1.98, -0.2), (0.16, 1.5, -0.22)],
         "radii": [0.025, 0.02], "bone": "chest", "color": METAL, "segs": 6},
    ]
    for side, sign in (("l", -1), ("r", 1)):
        parts.append({"shape": "tube", "path": [(sign * 0.1, 2.03, 0), (sign * 0.34, 2.0, 0)],
                      "radii": [0.13, 0.12], "bone": [f"clav_{side}", f"arm_{side}"],
                      "color": (0.3, 0.32, 0.34), "segs": 12})
        parts += arm(f"arm_{side}", f"fore_{side}", f"hand_{side}",
                     (sign * 0.34, 2.0, 0), (sign * 0.4, 1.5, -0.02), (sign * 0.42, 1.12, -0.03),
                     r0=0.115, r1=0.095, r2=0.08, color=(0.3, 0.32, 0.34),
                     sleeve=(0.3, 0.32, 0.34), fingers=False, segs=14)
        parts.append({"shape": "ellipsoid", "center": (sign * 0.42, 1.06, -0.04),
                      "radii": (0.095, 0.11, 0.085), "bone": f"hand_{side}",
                      "color": (0.42, 0.4, 0.37), "segs": 12, "rings": 8})
        parts += leg(f"thigh_{side}", f"shin_{side}", f"foot_{side}",
                     (sign * 0.18, 1.2, 0), (sign * 0.19, 0.66, 0.01), (sign * 0.19, 0.09, -0.03),
                     (sign * 0.19, 0.055, -0.11), r0=0.15, r1=0.12, r2=0.09,
                     color=(0.22, 0.23, 0.24), foot_color=(0.14, 0.15, 0.16),
                     foot_size=(0.2, 0.11, 0.34))
    parts += cloth_strips((0, 0.7, 0), 0.34, 0.12, 12, (0.24, 0.25, 0.26), "hips", width=0.1)

    def pose(phase, t, swing=1.0, haste=0.0):
        p = TAU * phase
        step = math.sin(p)
        rot = {
            "hips": (haste * 4.0, sway(phase, 2.0), sway(phase, 3.4)),
            "spine": (haste * 5.0, 0.0, sway(phase, 1.6, 0.2)),
            "chest": (haste * 3.0, sway(phase, 2.0), sway(phase, 1.2, 0.4)),
            "neck": (-haste * 3.0, 0.0, 0.0),
            "head": (-haste * 4.0 + sway(phase, 1.5, 0.3), sway(phase, 4.0), sway(phase, 2.0, 0.2)),
            "thigh_l": (step * 18.0, 0, 0), "thigh_r": (-step * 18.0, 0, 0),
            "shin_l": (max(0.0, -step) * 22.0, 0, 0), "shin_r": (max(0.0, step) * 22.0, 0, 0),
            "arm_l": (-step * 10.0 - haste * 18.0, 0, -6.0),
            "arm_r": (step * 10.0 - haste * 18.0, 0, 6.0),
            "fore_l": (8.0, 0, 0), "fore_r": (8.0, 0, 0),
        }
        loc = {"hips": (sway(phase, 0.03), abs(math.sin(p)) * 0.012, 0.0)}
        return rot, loc

    clips = {
        "idle": {"duration": 6.0, "fps": 12, "pose": lambda ph, t: pose(ph, t, swing=0.1)},
        "walk": {"duration": 2.6, "fps": 16, "pose": lambda ph, t: pose(ph, t, swing=1.0)},
        "chase": {"duration": 1.0, "fps": 20, "pose": lambda ph, t: pose(ph, t, swing=1.5, haste=1.0)},
        "scare": {"duration": 1.4, "fps": 18, "pose": lambda ph, t: (
            {"spine": (-6.0, 0, 0), "chest": (-4.0, 0, 0), "neck": (-10.0, 0, 0),
             "head": (-8.0, 0, 0), "jaw": (-14.0, 0, 0),
             "arm_l": (-150.0, 0, -14.0), "arm_r": (-150.0, 0, 14.0),
             "fore_l": (-20.0, 0, 0), "fore_r": (-20.0, 0, 0),
             "thigh_l": (-6.0, 0, 0), "thigh_r": (-6.0, 0, 0)},
            {"hips": (0.0, 0.04 * math.sin(math.pi * ph), -0.05 * math.sin(math.pi * ph))})},
        "stun": {"duration": 1.6, "fps": 12, "pose": lambda ph, t: (
            {"spine": (10.0, 0, 0), "neck": (12.0, 0, 0), "head": (14.0, 0, 0),
             "arm_l": (-10.0, 0, -24.0), "arm_r": (-10.0, 0, 24.0)},
            {"hips": (0.0, -0.06, 0.0)})},
    }
    return {"id": "warden", "detail": 1.45, "name": "THE WARDEN", "bones": bones, "parts": parts,
            "clips": clips, "texture_seed": 97, "stain": 0.55, "roughness": 0.8}


MONSTERS = [stalker, crawler, presence, nurse, patient, warden]


def main():
    outdir = sys.argv[1] if len(sys.argv) > 1 else "public/models"
    os.makedirs(outdir, exist_ok=True)
    report = []
    for factory in MONSTERS:
        spec = factory()
        path = os.path.join(outdir, spec["id"] + ".glb")
        report.append(build_monster(spec, path))
    for row in report:
        print("%-9s tris=%5d verts=%5d bones=%2d bytes=%7d clips=%s" % (
            row["id"], row["tris"], row["verts"], row["bones"], row["bytes"],
            ",".join("%s:%.1fs" % (k, v) for k, v in row["clips"].items())))


if __name__ == "__main__":
    main()

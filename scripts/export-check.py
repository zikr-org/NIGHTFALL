#!/usr/bin/env python3
"""Compare a creature GLB against the baseline the tree already holds.

Usage: export-check.py BASELINE EXPORTED

The BASELINE is always the file currently in the tree, never a candidate that has
been delivered and not landed: that way the baseline describes the tree rather than
anyone's intentions, and it moves only when a file lands.

What is compared, and what each difference means:

  animations  compared as a SUPERSET, keyed by name and normalised (the exporter
              appends _<armature>). Every clip in the baseline must still be present,
              so a removed or renamed clip is a FAILURE. A clip the baseline does not
              have is expected work and passes.
  materials   the set IN USE must match. A material in the source that no primitive
              uses is dropped by the exporter and is not a loss; a material in use
              that the export does not use is a FAILURE (this is how the patient lost
              both slipper materials on a no-op round trip).
  meshes      names and the material each primitive uses must match.
  skin joints joint counts must match.
  faces       the surface itself. A mesh that comes back with fewer faces than the
              baseline has lost geometry and is a FAILURE.
  vertices    bookkeeping, not surface: an exporter welds duplicate vertices (fewer,
              same faces) and splits seam vertices (more, same faces), and both are
              legitimate. Vertex deltas are reported next to the face count so a drop
              that is a weld can be told from a drop that is a loss, and the failure
              is on the face count rather than on this.

Exit 0 = pass, 1 = structural difference, 2 = usage error, 3 = a file could not be
read (a gate that cannot open a file fails loudly; it never skips).
"""
import json, struct, sys, re


class Unreadable(Exception):
    pass


def load(path):
    try:
        d = open(path, 'rb').read()
    except OSError as e:
        raise Unreadable('%s: %s' % (path, e))
    if len(d) < 20:
        raise Unreadable('%s: too short to be a GLB' % path)
    magic, ver, length = struct.unpack('<III', d[0:12])
    if magic != 0x46546C67:
        raise Unreadable('%s: not a GLB (magic %#x)' % (path, magic))
    jlen = struct.unpack('<I', d[12:16])[0]
    try:
        return json.loads(d[20:20 + jlen]), len(d)
    except Exception as e:
        raise Unreadable('%s: chunk is not JSON (%s)' % (path, e))


def norm_anim(name):
    """Strip the armature suffix the exporter appends: Attack -> Attack_Human.rig.001.

    Only the trailing segment may go. A regex greedy over underscores ate the
    clip's own name as well - Patient_Gather_Human.rig.001 came back as Patient -
    which is how the gate failed a file whose clips were all present.
    """
    parts = (name or '').split('_')
    for i in range(len(parts) - 1, 0, -1):
        if 'rig' in parts[i]:
            return '_'.join(parts[:i])
    return name or ''


def summary(path):
    j, size = load(path)
    acc = j.get('accessors', [])
    mats = j.get('materials', [])
    used = set()
    meshes = []
    for m in j.get('meshes', []):
        prims = []
        verts = faces = 0
        for p in m.get('primitives', []):
            mi = p.get('material')
            used.add(mi)
            pa = p['attributes'].get('POSITION')
            if pa is not None:
                verts += acc[pa].get('count', 0)
            if 'indices' in p:
                faces += acc[p['indices']].get('count', 0) // 3
            prims.append(mats[mi].get('name') if mi is not None and mi < len(mats) else None)
        meshes.append((m.get('name'), tuple(sorted(p for p in prims if p)), verts, faces))
    return {
        'path': path,
        'bytes': size,
        'materials_in_use': sorted(mats[i].get('name') for i in used if i is not None and i < len(mats)),
        'materials_unused': sorted(m.get('name') for i, m in enumerate(mats) if i not in used),
        'meshes': sorted(meshes),
        'animations': sorted(norm_anim(a.get('name')) for a in j.get('animations', [])),
        'animations_raw': sorted(a.get('name') or '' for a in j.get('animations', [])),
        'skin_joints': [len(s.get('joints', [])) for s in j.get('skins', [])],
        'nodes': len(j.get('nodes', [])),
    }


def main():
    if len(sys.argv) != 3:
        print(__doc__)
        return 2
    try:
        a, b = summary(sys.argv[1]), summary(sys.argv[2])
    except Unreadable as e:
        print('FAIL - cannot read: %s' % e)
        return 3

    bad = 0
    print('baseline: %s (%d bytes)' % (a['path'], a['bytes']))
    print('export:   %s (%d bytes)' % (b['path'], b['bytes']))

    # animations: superset
    lost = sorted(set(a['animations']) - set(b['animations']))
    new = sorted(set(b['animations']) - set(a['animations']))
    if lost:
        bad += 1
        print('DIFF animations - %d clip(s) in the baseline are gone or renamed:' % len(lost))
        for x in lost:
            print('   missing from export: %s' % x)
    if new:
        print('new animations (expected, pass): %s' % ', '.join(new))
    print('animations: baseline %d, export %d, new %d, missing %d'
          % (len(a['animations']), len(b['animations']), len(new), len(lost)))
    # The comparison above is on meaning, and it is the right comparison for pass or fail. The game
    # does not compare meaning: clipNames.ts matches the literal string, so a clip whose suffix was
    # applied twice - Attack_Human.rig.001_Human.rig.001 - normalises clean and is unresolvable in
    # play. The raw names, both files, every run: one line that lets a person see it.
    print('animations raw baseline: %s' % (a['animations_raw'],))
    print('animations raw export:   %s' % (b['animations_raw'],))

    for k in ('materials_in_use', 'skin_joints'):
        if a[k] != b[k]:
            bad += 1
            print('DIFF %s' % k)
            for x in sorted(set(map(str, a[k])) - set(map(str, b[k]))):
                print('   only in baseline: %s' % x)
            for x in sorted(set(map(str, b[k])) - set(map(str, a[k]))):
                print('   only in export: %s' % x)

    am = {m[0]: m[1] for m in a['meshes']}
    bm = {m[0]: m[1] for m in b['meshes']}
    if set(am) != set(bm):
        bad += 1
        print('DIFF mesh names')
        for x in sorted(set(am) - set(bm)):
            print('   only in baseline: %s' % x)
        for x in sorted(set(bm) - set(am)):
            print('   only in export: %s' % x)
    for name in sorted(set(am) & set(bm)):
        if am[name] != bm[name]:
            bad += 1
            print('DIFF mesh %s primitive materials' % name)
            print('   baseline: %s' % (am[name],))
            print('   export:   %s' % (bm[name],))

    # faces are the surface; vertices are bookkeeping and move with welds and seam splits
    af = {m[0]: m[3] for m in a['meshes']}
    bf = {m[0]: m[3] for m in b['meshes']}
    av = {m[0]: m[2] for m in a['meshes']}
    bv = {m[0]: m[2] for m in b['meshes']}
    for name in sorted(set(af) & set(bf)):
        if bf[name] < af[name]:
            bad += 1
            print('DIFF mesh %s lost faces: baseline %d, export %d' % (name, af[name], bf[name]))
        if bv[name] != av[name]:
            kind = 'weld' if bv[name] < av[name] else 'seam split'
            print('%s on %s: %d -> %d vertices (%+d), faces %d -> %d'
                  % (kind, name, av[name], bv[name], bv[name] - av[name], af[name], bf[name]))
    # Every mesh, every run, whether or not it moved: a vertex count that grows on a no-op round
    # trip is invisible to a rule that only fails on faces, and after three passes it is thousands
    # of vertices of debt. This does not fail on vertices - the seam split is legitimate - it just
    # makes the number visible so somebody can ask about it.
    for name in sorted(set(av) & set(bv)):
        print('vertices %-28s %6d -> %6d (%+d)' % (name, av[name], bv[name], bv[name] - av[name]))

    print('unused in baseline (dropped by the exporter, not a loss): %s' % (a['materials_unused'] or 'none'))
    print('geometry baseline %s' % ([(m[0], m[2], m[3]) for m in sorted(a['meshes'])],))
    print('geometry export   %s' % ([(m[0], m[2], m[3]) for m in sorted(b['meshes'])],))
    print('RESULT: %s' % ('FAIL - %d structural difference(s)' % bad if bad else 'PASS - structure matches'))
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())

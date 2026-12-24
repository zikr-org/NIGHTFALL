#!/usr/bin/env python3
"""Where in Patient_Lunge the hit would fire, measured on the clip.

Usage: lunge-measure.py [model.glb] [clip] [start_separation_m]

Reads the skeleton animation straight out of the GLB - no engine, no renderer - and
prints, per frame, how far the hips have travelled, how far the nearer fingertip
(index tip, not the wrist) reaches forward from the hips, and the hip height.

From that it prints the frame at which a 0.6 m capsule surface-to-surface test
fires for a given sum of capsule radii, and the sum of radii each frame needs.
The point of the exercise: a test that measures centre to centre with no radius
allowance can never fire on a lunge that ends 0.74 m away.
"""
import json, struct, math, sys

path = 'public/models/patient.glb'
d = open(path, 'rb').read()
jl = struct.unpack('<I', d[12:16])[0]
j = json.loads(d[20:20+jl])
bin_off = 20 + jl + 8
bin_chunk = d[bin_off:]

def acc_data(i):
    a = j['accessors'][i]
    bv = j['bufferViews'][a['bufferView']]
    off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    n = a['count']
    ncomp = {'SCALAR':1,'VEC3':3,'VEC4':4}[a['type']]
    fmt = '<' + 'f' * (n * ncomp)
    vals = struct.unpack_from(fmt, bin_chunk, off)
    if ncomp == 1: return [vals[k] for k in range(n)]
    return [vals[k*ncomp:(k+1)*ncomp] for k in range(n)]

nodes = j['nodes']
parent = {}
for i, n in enumerate(nodes):
    for c in n.get('children', []):
        parent[c] = i

def mat_mul(a, b):
    return [[sum(a[r][k]*b[k][c] for k in range(4)) for c in range(4)] for r in range(4)]

def trs_matrix(t, r, s):
    x, y, z, w = r
    xx, yy, zz = x*x, y*y, z*z
    xy, xz, yz, wx, wy, wz = x*y, x*z, y*z, w*x, w*y, w*z
    m = [[1-2*(yy+zz), 2*(xy-wz), 2*(xz+wy), 0],
         [2*(xy+wz), 1-2*(xx+zz), 2*(yz-wx), 0],
         [2*(xz-wy), 2*(yz+wx), 1-2*(xx+yy), 0],
         [0, 0, 0, 1]]
    for r_ in range(3):
        for c in range(3):
            m[r_][c] *= s[c]
        m[r_][3] = t[r_]
    return m

IDENT = [[1,0,0,0],[0,1,0,0],[0,0,1,0],[0,0,0,1]]

anim = None
for a in j['animations']:
    if a.get('name') == 'Patient_Lunge':
        anim = a
if anim is None:
    print('no Patient_Lunge'); sys.exit(1)

times = None
chans = []
for ch in anim['channels']:
    s = anim['samplers'][ch['sampler']]
    t = acc_data(s['input'])
    v = acc_data(s['output'])
    if times is None: times = t
    chans.append((ch['target']['node'], ch['target']['path'], t, v))

frames = sorted({round(x, 5) for _, _, ts, _ in chans for x in ts})
def sample(ts, vs, t):
    if t <= ts[0]: return vs[0]
    if t >= ts[-1]: return vs[-1]
    for k in range(1, len(ts)):
        if t <= ts[k]:
            f = (t - ts[k-1]) / (ts[k] - ts[k-1]) if ts[k] > ts[k-1] else 0
            a, b = vs[k-1], vs[k]
            if isinstance(a, tuple):
                if len(a) == 4:  # quaternion nlerp (small steps, fine for measurement)
                    dot = sum(x*y for x, y in zip(a, b))
                    if dot < 0: b = tuple(-x for x in b); dot = -dot
                    out = tuple(a[i] + (b[i]-a[i])*f for i in range(4))
                    ln = math.sqrt(sum(x*x for x in out)) or 1
                    return tuple(x/ln for x in out)
                return tuple(a[i] + (b[i]-a[i])*f for i in range(len(a)))
            return a + (b-a)*f
    return vs[-1]

def world_pos(node_idx, t):
    chain = []
    n = node_idx
    while n is not None:
        chain.append(n); n = parent.get(n)
    m = IDENT
    for n in reversed(chain):
        nd = nodes[n]
        tr = nd.get('translation', [0,0,0]); ro = nd.get('rotation', [0,0,0,1]); sc = nd.get('scale', [1,1,1])
        for (node_i, path_, ts, vs) in chans:
            if node_i != n: continue
            val = sample(ts, vs, t)
            if path_ == 'translation': tr = val
            elif path_ == 'rotation': ro = val
            elif path_ == 'scale': sc = val
        m = mat_mul(m, trs_matrix(tr, ro, sc))
    return (m[0][3], m[1][3], m[2][3])

def find(name):
    for i, n in enumerate(nodes):
        if n.get('name') == name: return i
    return None

hips = find('mixamorig:Hips'); li = find('mixamorig:LeftHandIndex3'); ri = find('mixamorig:RightHandIndex3')
print('nodes:', hips, li, ri, 'frames:', len(frames), 'times', frames[0], '->', frames[-1])

p0 = world_pos(hips, frames[0])
rows = []
for k, t in enumerate(frames):
    h = world_pos(hips, t)
    l = world_pos(li, t); r = world_pos(ri, t)
    dx, dz = h[0]-p0[0], h[2]-p0[2]
    trav = math.hypot(dx, dz)
    # reach of the closer fingertip, measured horizontally from the hips, in the direction of travel
    ux, uz = (dx/trav, dz/trav) if trav > 1e-6 else (0.0, 0.0)
    def fwd(p): return (p[0]-h[0])*ux + (p[2]-h[2])*uz
    reach = max(fwd(l), fwd(r))
    tip = max(math.hypot(l[0]-h[0], l[2]-h[2]), math.hypot(r[0]-h[0], r[2]-h[2]))
    rows.append((k+1, round(t,3), round(trav,3), round(reach,3), round(tip,3), round(h[1],3)))

print('frame  t     travelled  reach_fwd  tip_dist  hips_y')
for r in rows:
    print('%5d %5.3f %9.3f %10.3f %9.3f %7.3f' % r)

start = 1.7
print()
for rad_sum in (0.0, 0.3, 0.6):
    first = None
    for (fr, t, trav, reach, tip, hy) in rows:
        centre = start - trav
        if centre - rad_sum <= 0.6:
            first = fr; break
    print('capsule radii sum %.1f -> centre-to-centre test fires at frame %s' % (rad_sum, first))
first_tip = None
for (fr, t, trav, reach, tip, hy) in rows:
    if (start - trav - reach) <= 0.6:
        first_tip = fr; break
print('fingertip to player centre <= 0.6 m at frame', first_tip)
print('final centre-to-centre', round(start - rows[-1][2], 3), 'final fingertip gap', round(start - rows[-1][2] - rows[-1][3], 3))

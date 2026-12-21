"""Convertible tops for cars whose spec sets CONVERTIBLE (the Kitsune): roof variants rf08 and rf09.

Both stand in for the car's greenhouse (Canopy, Glass_Canopy, hidden while they are fitted) and
run a timeline t = 0 (top up) .. 1 (top down) that web/js/tops.js plays back exactly as checked here:

* rf08 soft top: the cloth top has the greenhouse's own shape. As it opens, every point of it swings
  back about a pivot low in the rear quarters, each row through its own angle and the front rows
  first, so the roof lifts off the windscreen, folds back and settles in a bundle on the rear deck.
  The door windows wind down first and stay down.
* rf09 targa hard top: the rear screen and its sails (the hoop) tilt up about their back edge, the
  roof panel lifts out, swings back and stows under them, and the hoop settles back over it. The
  door windows drop while it works and come back up.

Moving parts follow keyframes [t, y, z, angle] of their pivot (Blender axes, angle about X, +
lifts the front), eased between keys with smoothstep: the same formula as tops.js. The door glass
slides straight down and the app clips it at the belt line (the door's own skin hides it there).
"""
import math
import os
import bmesh
import bpy
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from cc_lib import MB, mb_box, lerp, kfs
from cc_spec import C

WIN = (0.0, 0.16)          # soft top: the door windows wind down in this part of the timeline
SOFT_FOLD = (0.14, 1.0)    # and the top folds in this part
SAMPLES = [i / 40 for i in range(41)]
SKIN = 0.0012              # the tops sit this far proud of the greenhouse they replace


def zb(y):
    return kfs(C.ZBELT, y)


def smooth(u):
    u = max(0.0, min(1.0, u))
    return u * u * (3 - 2 * u)


def path_at(path, t):
    """[y, z, angle] at t along keyframes [[t, y, z, a], ...] (eased between keys)."""
    if t <= path[0][0]:
        return list(path[0][1:])
    for k0, k1 in zip(path, path[1:]):
        if t <= k1[0]:
            u = smooth((t - k0[0]) / max(k1[0] - k0[0], 1e-9))
            return [lerp(a, b, u) for a, b in zip(k0[1:], k1[1:])]
    return list(path[-1][1:])


def pose_matrix(path, rest, t):
    """World matrix moving a part from its rest pivot pose to its pose at t."""
    y, z, a = path_at(path, t)
    return (Matrix.Translation((0, y, z)) @ Matrix.Rotation(math.radians(a), 4, 'X') @
            Matrix.Translation((0, -rest[0], -rest[1])))


def win_drop(t, kind):
    """Share of the way down the door windows are at t."""
    if kind == 'soft':
        return smooth((t - WIN[0]) / (WIN[1] - WIN[0]))
    return min(smooth(t / 0.12), 1 - smooth((t - 0.86) / 0.14))


# ---------------------------------------------------------------- soft top deformation
class SoftFold:
    def __init__(self, yp, zp, yF, yR, phiF, phiR, stagger, deck, puff):
        self.yp, self.zp, self.yF, self.yR = yp, zp, yF, yR
        self.phiF, self.phiR = math.radians(phiF), math.radians(phiR)
        self.stagger, self.deck, self.puff = stagger, deck, puff

    def props(self):
        return {'pivot': [self.yp, self.zp], 'rows': [self.yF, self.yR],
                'phi': [math.degrees(self.phiF), math.degrees(self.phiR)], 'stagger': self.stagger,
                'deck': [c for p in self.deck for c in p], 'puff': self.puff, 'fold': list(SOFT_FOLD)}

    def deck_z(self, y):
        d = self.deck                      # [(y, z)] from the front backwards
        if y >= d[0][0]:
            return d[0][1]
        for (ya, za), (yb, zb_) in zip(d, d[1:]):
            if yb <= y <= ya:
                return lerp(za, zb_, (y - ya) / (yb - ya))
        return d[-1][1]

    def at(self, p, t):
        e = max(0.0, min(1.0, (t - SOFT_FOLD[0]) / (SOFT_FOLD[1] - SOFT_FOLD[0])))
        x, y, z = p
        u = max(0.0, min(1.0, (self.yF - y) / (self.yF - self.yR)))
        er = smooth((e - self.stagger * u) / (1 - self.stagger))
        if er <= 0:
            return Vector(p)
        ry, rz = y - self.yp, z - self.zp
        r = math.hypot(ry, rz)
        phi0 = math.atan2(rz, ry)
        if phi0 < -math.pi / 2:
            phi0 += 2 * math.pi
        a = phi0 + (lerp(self.phiF, self.phiR, u) - phi0) * er
        y2, z2 = self.yp + r * math.cos(a), self.zp + r * math.sin(a)
        # the cloth bunches as it folds: a soft rise through the middle of the bundle
        z2 += self.puff * math.sin(math.pi * u) * er
        floor = self.deck_z(y2) + 0.014
        if z2 < floor:
            z2 = lerp(z2, floor, min(1.0, er * 3))
        return Vector((x, y2, z2))


# ---------------------------------------------------------------- pieces
def greenhouse(parts, mat_map, pred=None):
    """The greenhouse (canopy and its glass) as one MB in car space, nudged SKIN outwards."""
    o = MB()
    for ob in (parts['canopy'], parts['glass_canopy']):
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        bm.transform(ob.matrix_world)
        bm.normal_update()
        mats = [m.name for m in ob.data.materials]
        keep = [f for f in bm.faces if pred is None or pred(f.calc_center_median(), f.normal, mats[f.material_index])]
        vid = {}
        for f in keep:
            ids = []
            for v in f.verts:
                if v.index not in vid:
                    vid[v.index] = o.add_v(v.co + v.normal * SKIN)
                ids.append(vid[v.index])
            o.f.append(tuple(ids))
            m = mats[f.material_index]
            o.fm.append(mat_map.get(m, m))
        bm.free()
    return o


def bvh_of_obs(obs):
    verts, polys = [], []
    for ob in obs:
        mw = ob.matrix_world
        off = len(verts)
        verts.extend([mw @ v.co for v in ob.data.vertices])
        polys.extend([[off + i for i in p.vertices] for p in ob.data.polygons])
    return BVHTree.FromPolygons(verts, polys)


def header_bar(parts):
    """The windscreen's top rail, tucked under the front edge of the roof (seen with the top down)."""
    bvh = bvh_of_obs([parts['canopy']])
    y0 = C.WS_TOP - 0.006
    xs = []
    for k in range(57):
        x = lerp(-0.72, 0.72, k / 56)
        hit = bvh.ray_cast(Vector((x, y0, 2.0)), Vector((0, 0, -1)), 3.0)
        if hit[0] is not None and hit[1].z > 0.5:
            xs.append((x, hit[0].z))
    o = MB()
    rows = []
    for x, z in xs:
        top = z - 0.006
        rows.append([o.add_v((x, y0 + 0.004, top)), o.add_v((x, y0 - 0.032, top - 0.004)),
                     o.add_v((x, y0 - 0.032, top - 0.028)), o.add_v((x, y0 + 0.004, top - 0.026))])
    for a, b in zip(rows, rows[1:]):
        for k in range(4):
            k2 = (k + 1) % 4
            o.add_f((a[k], b[k], b[k2], a[k2]), 'paint_body' if k == 0 else 'trim_black')
    o.add_f(list(reversed(rows[0])), 'trim_black')
    o.add_f(rows[-1], 'trim_black')
    return o


def greenhouse_foot(parts):
    """Outermost x of the greenhouse's bottom edge along the car: [(y, x)]."""
    can = parts['canopy']
    mw = can.matrix_world
    low = [mw @ v.co for v in can.data.vertices]
    low = [p for p in low if p.z < zb(p.y) + 0.03]
    out = []
    for k in range(41):
        y = lerp(C.DOOR_REAR_Y, C.BOOT_FRONT, k / 40)
        near = [abs(p.x) for p in low if abs(p.y - y) < 0.04]
        out.append((y, max(near) if near else 0.78))
    return out


def deck_panel(parts, y_front, y_rear, cut_x, cut_y, mat='paint_body'):
    """Rear deck where the greenhouse stood: belt height at its edges, a gentle crown, the cockpit
    cut out ahead of cut_y inside |x| < cut_x, and a lip down into the cockpit."""
    foot = greenhouse_foot(parts)

    def xe(y):
        for (ya, xa), (yb, xb) in zip(foot, foot[1:]):
            if yb <= y <= ya:
                return lerp(xa, xb, (y - ya) / (yb - ya)) - 0.004
        return foot[-1][1] - 0.004
    o = MB()
    ny, nx = 22, 24
    rows, ys = [], []
    for i in range(ny + 1):
        y = lerp(y_front, y_rear, i / ny)
        w = xe(y)
        ys.append(y)
        rows.append([o.add_v((lerp(-w, w, k / nx), y, zb(y) - 0.002))
                     for k in range(nx + 1)])
    cut = lambda c: abs(c.x) < cut_x and c.y > cut_y
    for i in range(ny):
        for k in range(nx):
            q = (rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k])
            c = sum((Vector(o.v[j]) for j in q), Vector()) / 4
            if not cut(c):
                o.add_f(tuple(reversed(q)), mat)
    return o


def door_sills(parts):
    """A rubber seal along the top of each door's skin, under the glass (seen once it is down)."""
    out = {}
    for side, sx in (('l', -1), ('r', 1)):
        d = parts['door_' + side]
        mw = d.matrix_world
        top = [mw @ v.co for v in d.data.vertices]
        top = [p for p in top if p.z > zb(p.y) - 0.012]
        if not top:
            continue
        y0, y1 = min(p.y for p in top) + 0.025, max(p.y for p in top) - 0.025
        o = MB()
        rows = []
        for k in range(25):
            y = lerp(y0, y1, k / 24)
            near = [p for p in top if abs(p.y - y) < 0.04]
            xo = max(abs(p.x) for p in near) if near else 0.8
            z = zb(y)
            rows.append([o.add_v((sx * (xo - 0.006), y, z - 0.016)), o.add_v((sx * (xo - 0.006), y, z - 0.003)),
                         o.add_v((sx * (xo - 0.07), y, z - 0.003)), o.add_v((sx * (xo - 0.07), y, z - 0.016))])
        for a, b in zip(rows, rows[1:]):
            for k in range(3):
                f = (a[k], b[k], b[k + 1], a[k + 1])
                o.add_f(f if sx > 0 else tuple(reversed(f)), 'rubber')
        out[side] = o
    return out


def window_slide():
    """The door glass winds down along its own slope (it leans in with the tumblehome) until all of
    it is under the belt; the app clips it at a plane just below the belt, fitted along the door.
    Stored on DoorWin_*: win_dir [outwards, down] (unit, in the car's cross-section), win_dist (m)
    and win_clip [a, b] (Blender z = a + b * y)."""
    import numpy as np
    w = bpy.data.objects['DoorWin_R']
    mw = w.matrix_world
    names = [m.name for m in w.data.materials]
    idx = {i for p in w.data.polygons if names[p.material_index] == 'glass' for i in p.vertices}
    P = [mw @ w.data.vertices[i].co for i in idx]
    m, q = np.polyfit([p.z for p in P], [abs(p.x) for p in P], 1)     # |x| = m z + q
    d = Vector((-m, -1.0)).normalized()
    allv = [mw @ v.co for v in w.data.vertices]
    dist = max((p.z - zb(p.y) + 0.006) / -d.y for p in allv)
    ys = [C.DOOR_REAR_Y + (C.DOOR_FRONT_Y - C.DOOR_REAR_Y) * k / 20 for k in range(21)]
    b, a = np.polyfit(ys, [zb(y) for y in ys], 1)
    for side in ('L', 'R'):
        o = bpy.data.objects['DoorWin_' + side]
        o['win_dir'] = [float(d.x), float(d.y)]
        o['win_dist'] = float(dist)
        o['win_clip'] = [float(a) - 0.004, float(b)]
    return float(d.x), float(d.y), float(dist)


def window_drop():
    """How far the door glass travels to be below the belt line."""
    top = 0.0
    for side in ('L', 'R'):
        w = bpy.data.objects['DoorWin_' + side]
        top = max(top, max((w.matrix_world @ v.co).z for v in w.data.vertices))
    low = min(zb(y) for y in (C.DOOR_REAR_Y, C.DOOR_FRONT_Y))
    return top - low + 0.012


def _seg(parent, name, rest, mb, path):
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = 0.05
    bpy.context.scene.collection.objects.link(e)
    e.parent = parent
    bpy.context.view_layer.update()
    e.matrix_world = Matrix.Translation((0, rest[0], rest[1]))
    e['path'] = [c for k in path for c in k]
    e['rest'] = list(rest)
    bpy.context.view_layer.update()
    ob = mb.to_obj(name.replace('TopSeg_', 'Top_'), parent=e, recalc=True)   # mb is in car space
    return e, ob


# ---------------------------------------------------------------- the two tops
SOFT = None
TARGA = {}


def soft_fold():
    deck = [(y, zb(y) + 0.025) for y in [C.DOOR_REAR_Y - 0.02 - 0.05 * k for k in range(16)]]
    return SoftFold(yp=-0.50, zp=0.80, yF=C.WS_TOP, yR=C.BOOT_FRONT, phiF=171.0, phiR=178.5, stagger=0.3,
                    deck=deck, puff=0.05)


def build_tops(slot_empty, root, parts, add_variant, labels):
    global SOFT
    drop = window_drop()
    print('door glass slides (%.3f, %.3f) x %.3f m' % window_slide())
    header = header_bar(parts)
    # ---- rf08: soft top
    SOFT = soft_fold()
    base = MB().extend(header).extend(deck_panel(parts, C.DOOR_REAR_Y - 0.004, C.BOOT_FRONT - 0.004, 0.66, -0.66))
    v = add_variant(slot_empty, 'roof__rf08', None, base, labels['rf08'],
                    {'top': 'soft', 'hide': 'Canopy,Glass_Canopy', 'win_drop': drop, 'win': list(WIN)})
    cloth = greenhouse(parts, {'paint_roof': 'top_fabric', 'paint_body': 'top_fabric', 'trim_black': 'top_fabric'})
    st = cloth.to_obj('SoftTop', parent=v, recalc=True)
    for k, val in SOFT.props().items():
        st[k] = val
    # ---- rf09: targa hard top
    rw = C.RW_TOP
    zr = lambda y: kfs(C.ZROOF, y)
    is_roof = lambda c, n, m: c.y > rw + 0.004 and (c.y > C.DOOR_REAR_Y or c.z > zr(c.y) - 0.07) and m != 'glass'
    paint = {'paint_roof': 'paint_hardtop', 'paint_body': 'paint_hardtop'}
    roof_mb = greenhouse(parts, paint, is_roof)
    hoop_mb = greenhouse(parts, paint, lambda c, n, m: not is_roof(c, n, m))
    ys = [p[1] for p in roof_mb.v]
    roof_rest = ((min(ys) + max(ys)) / 2, zr((min(ys) + max(ys)) / 2) - 0.03)
    hoop_rest = (C.BOOT_FRONT - 0.035, zb(C.BOOT_FRONT) + 0.004)   # just behind and above its back edge
    hoop_path = [[0.0, *hoop_rest, 0.0], [0.10, *hoop_rest, 0.0], [0.32, *hoop_rest, 30.0], [0.68, *hoop_rest, 30.0],
                 [0.88, *hoop_rest, 0.0], [1.0, *hoop_rest, 0.0]]
    stow = TARGA.get('stow') or targa_stow(roof_mb, hoop_mb, roof_rest)
    TARGA['stow'] = stow
    ry, rz = roof_rest
    roof_path = [[0.0, ry, rz, 0.0], [0.30, ry, rz, 0.0], [0.40, ry - 0.02, rz + 0.07, 2.0],
                 [0.52, ry - 0.30, rz + 0.12, 12.0], [0.62, stow[0] + 0.06, stow[1] + 0.12, 26.0],
                 [0.70, stow[0], stow[1], stow[2]], [1.0, stow[0], stow[1], stow[2]]]
    floor = mb_box((0, (C.BOOT_FRONT - 0.66) / 2, 0.70), (1.24, -0.66 - C.BOOT_FRONT - 0.02, 0.02), 'carpet')
    v = add_variant(slot_empty, 'roof__rf09', None, MB().extend(header).extend(floor), labels['rf09'],
                    {'top': 'targa', 'hide': 'Canopy,Glass_Canopy', 'win_drop': drop})
    _seg(v, 'TopSeg_hoop', hoop_rest, hoop_mb, hoop_path)
    _seg(v, 'TopSeg_roof', roof_rest, roof_mb, roof_path)


def targa_stow(roof_mb, hoop_mb, roof_rest):
    """Where the roof panel lies under the rear screen: parallel to it, as close under it as it
    goes without touching."""
    y0, z0 = C.RW_TOP, kfs(C.ZROOF, C.RW_TOP)
    y1, z1 = C.BOOT_FRONT, zb(C.BOOT_FRONT)
    ang = math.degrees(math.atan2(z0 - z1, y0 - y1))
    mid = Vector(((y0 + y1) / 2, (z0 + z1) / 2))
    n = Vector((-(z0 - z1), y0 - y1)).normalized()     # up and back, off the screen
    hb = BVHTree.FromPolygons([Vector(p) for p in hoop_mb.v], [list(f) for f in hoop_mb.f])
    for gap in [0.05 + 0.01 * k for k in range(30)]:
        c = mid - n * gap
        M = (Matrix.Translation((0, c.x, c.y)) @ Matrix.Rotation(math.radians(ang), 4, 'X') @
             Matrix.Translation((0, -roof_rest[0], -roof_rest[1])))
        rb = BVHTree.FromPolygons([M @ Vector(p) for p in roof_mb.v], [list(f) for f in roof_mb.f])
        if not rb.overlap(hb):
            return (c.x, c.y + 0.0, ang)
    return (mid.x, mid.y - 0.3, ang)


# ---------------------------------------------------------------- fitment
def check(parts, slots, record, ov, bvh_world, mesh_children, door_open, hinges):
    """Every sampled moment of both tops against the car around them."""
    obj = bpy.data.objects
    groups = {'body': [parts['body']], 'windscreen': [parts['glass']], 'interior': [obj['Interior']],
              'wipers': [obj['Wipers']],
              'boot': [o for o in mesh_children(hinges['boot']) if '__' not in o.name and not o.name.endswith('_x')],
              'doors': [o for s in ('l', 'r') for o in mesh_children(hinges['door_' + s])
                        if not o.name.startswith('DoorWin_')],
              'tails': [o for v in slots['taillight'].children for o in mesh_children(v)]}
    groups.update({v.name: mesh_children(v) for v in slots['spoiler'].children if '__' in v.name})
    fixed = {k: bvh_world(obs) for k, obs in groups.items()}

    DIAG = {}

    def where(b, f, key):
        if key in DIAG or not os.environ.get('CC_DIAG'):
            return
        pairs = b.overlap(f)[:400]
        DIAG[key] = pairs
        print('DIAG', key, len(pairs))

    def against(b, extra):
        hits = {k: ov(b, f) for k, f in list(fixed.items()) + list(extra.items())}
        return {k: n for k, n in hits.items() if n}
    for code in ('rf08', 'rf09'):
        v = obj['roof__' + code]
        own = bvh_world([v])
        if code == 'rf08':
            st = obj['SoftTop']
            mw = st.matrix_world
            rest = [mw @ p.co for p in st.data.vertices]
            polys = [list(p.vertices) for p in st.data.polygons]
            bad, worst = [], 0
            for t in SAMPLES:
                b = BVHTree.FromPolygons([SOFT.at(p, t) for p in rest], polys)
                h = against(b, {'own': own})
                if h:
                    bad.append('%.3f:%s' % (t, h))
            record('soft top folding (%d moments) vs body, glass, cabin, doors, deck, boot, spoilers' % len(SAMPLES),
                   len(bad), ' '.join(bad[::4]))
            # the bundle stays on the car: nothing behind the boot lid's front quarter or above 1.1 m
            end = [SOFT.at(p, 1.0) for p in rest]
            record('soft top folded: bundle on the rear deck (y %.2f..%.2f, z <= %.2f)' % (
                min(p.y for p in end), max(p.y for p in end), max(p.z for p in end)),
                0 if min(p.y for p in end) > C.BOOT_FRONT - 0.25 and max(p.z for p in end) < 1.12 else 1)
        else:
            segs = {e.name: e for e in v.children if e.name.startswith('TopSeg_')}
            meshes = {k: mesh_children(e) for k, e in segs.items()}
            bad = []
            for t in SAMPLES:
                bs = {}
                for k, e in segs.items():
                    p = e['path']
                    path = [p[i:i + 4] for i in range(0, len(p), 4)]
                    bs[k] = bvh_world(meshes[k], pose_matrix(path, e['rest'], t))
                h = {}
                for k, b in bs.items():
                    for g, n in against(b, {'own': own}).items():
                        h[k[7:] + '/' + g] = n
                n = ov(bs['TopSeg_hoop'], bs['TopSeg_roof'])
                if n:
                    h['hoop/roof'] = n
                if h:
                    bad.append('%.3f:%s' % (t, h))
            record('targa top moving (%d moments) vs body, glass, cabin, doors, boot, spoilers and itself' % len(SAMPLES),
                   len(bad), ' '.join(bad[::4]))

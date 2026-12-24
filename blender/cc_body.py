"""CharCars base body: a lofted subdivision cage for an original 3-door hot hatch.

The cage is a ring of profile points (rows j0..j19 per side) swept through stations along Y.
Every cage face is tagged with a region ("object:material") in index space, so panel cut lines
(doors, bonnet, tailgate, bumpers, glass) follow cage edges exactly after subdivision.
"""
import math
import bpy
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from cc_lib import kf, kfs, lerp, mat, new_obj, box_uv, MB

from cc_spec import C

# ---------------------------------------------------------------- the car being built (cc_spec)
WHEELBASE_F, WHEELBASE_R = C.WHEELBASE_F, C.WHEELBASE_R
AXLE_Z, TRACK_X, ARCH_R, WHEEL_R = C.AXLE_Z, C.TRACK_X, C.ARCH_R, C.WHEEL_R
DOOR_FRONT_Y, DOOR_REAR_Y = C.DOOR_FRONT_Y, C.DOOR_REAR_Y
HINGE_DOOR, HINGE_BONNET, HINGE_BOOT = C.HINGE_DOOR, C.HINGE_BONNET, C.HINGE_BOOT
ST, W, ZBOT, ZSILL, ZBT, ZHL, ZSH = C.ST, C.W, C.ZBOT, C.ZSILL, C.ZBT, C.ZHL, C.ZSH
ZBELT, ZROOF, ZDECK, WRE, G = C.ZBELT, C.ZROOF, C.ZDECK, C.WRE, C.G
NROW = C.NROW
OFF_F, OFF_R = C.OFF_F, C.OFF_R
classify = C.classify
CREASE_ROWS = C.CREASE_ROWS
# x offsets of the side rows j1..j10 from the half-width, and the step in to the glasshouse at the belt
SIDE_DX = getattr(C, 'SIDE_DX', (-0.30, -0.07, -0.024, -0.007, 0.0, 0.004, 0.004, 0.001, -0.006, -0.021))
TUMBLE = getattr(C, 'TUMBLE', 0.045)
# last word on every cage point: TWEAK(row, station y, station s, x, y, z) -> (x, y, z), for a car whose
# surfaces the shared profile cannot draw (hips, wedges, flat sides)
TWEAK = getattr(C, 'TWEAK', None)


def profile(y, s):
    """Right-half profile points j0..j19 as (x, z) and per-row y."""
    w = kfs(W, y)
    zbot = kf(ZBOT, y)
    zsill = kf(ZSILL, y)
    zbt = kf(ZBT, y)
    zhl = kf(ZHL, y)
    zsh = kfs(ZSH, y)
    zb = kfs(ZBELT, y)
    zr = kfs(ZROOF, y)
    zc = kfs(ZDECK, y)
    wre = kf(WRE, y)
    g = kf(G, y)
    wb = w - TUMBLE
    P = []
    P.append((0.0, zbot))
    d = SIDE_DX
    P.append((w + d[0], zbot))
    P.append((w + d[1], zbot + 0.004))
    P.append((w + d[2], zbot + 0.034))
    P.append((w + d[3], zsill))
    z7 = zbt
    z5 = lerp(zsill, z7, 0.36)
    z6 = lerp(zsill, z7, 0.70)
    P.append((w + d[4], z5))
    P.append((w + d[5], z6))
    P.append((w + d[6], z7))
    P.append((w + d[7], zhl))
    P.append((w + d[8], zsh))
    P.append((w + d[9], zsh + 0.38 * (zb - zsh)))
    P.append((wb, zb))
    # cabin layout (greenhouse)
    zre = zr - 0.08
    c12 = (wb - 0.018, zb + 0.022)
    c15 = (wre, zre)
    cab = [c12]
    for t in (1 / 3, 2 / 3):
        bulge = 0.012 * math.sin(math.pi * t)
        cab.append((lerp(c12[0], c15[0], t) + bulge, lerp(c12[1], c15[1], t)))
    cab.append(c15)
    cab.append((wre - 0.018, zr - 0.045))
    cab.append((wre - 0.075, zr - 0.012))
    cab.append((0.36, zr - 0.002))
    cab.append((0.0, zr))
    # deck layout (bonnet / tail deck)
    zE = zb + 0.012
    xe = wb - 0.03
    xs = [xe, wb - 0.045, wb - 0.06, wb - 0.075, wb - 0.09, wb - 0.11, 0.40, 0.0]
    deck = [(x, zc - (zc - zE) * (max(0.0, x) / xe) ** 2.2) for x in xs]
    for a, b in zip(deck, cab):
        P.append((lerp(a[0], b[0], g), lerp(a[1], b[1], g)))
    assert len(P) == NROW
    # scale width and compute per-row y
    out = []
    for j, (x, z) in enumerate(P):
        yy = y
        if s < 1.0:
            # plan-view superellipse corner: base station (s=1) to the row's tip
            n = getattr(C, 'SE_N', 2.5)
            f = (1 - s ** n) ** (1 / n)
            if y > 0:
                yb, yf = C.NOSE_BASE_Y, C.NOSE_Y + OFF_F[j]
            else:
                yb, yf = C.TAIL_BASE_Y, C.TAIL_Y - OFF_R[j]
            yy = yb + (yf - yb) * f
        if TWEAK is not None:
            out.append(TWEAK(j, y, s, x * s, yy, z))
        else:
            out.append((x * s, yy, z))
    return out



def build_cage(station_fn=profile):
    """Return (bm, regions list). Face material index = index in regions list."""
    bm = bmesh.new()
    rings = []
    for (y, s) in ST:
        P = station_fn(y, s)
        ring = [bm.verts.new(p) for p in P]                 # right j0..j19
        for j in range(NROW - 2, 0, -1):                     # left j18..j1
            x, yy, z = P[j]
            ring.append(bm.verts.new((-x, yy, z)))
        rings.append(ring)
    regions = []
    rid = {}
    nr = len(rings[0])
    for i in range(len(ST) - 1):
        ym = 0.5 * (ST[i][0] + ST[i + 1][0])
        for k in range(nr):
            k2 = (k + 1) % nr
            if k < NROW - 1:
                j, side = k, 1
            else:
                j, side = (2 * NROW - 3) - k, -1
            reg = classify(ym, j, side)
            if reg not in rid:
                rid[reg] = len(regions)
                regions.append(reg)
            a, b, c, d = rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k]
            if side > 0:
                f = bm.faces.new((a, d, c, b))
            else:
                f = bm.faces.new((a, d, c, b))
            f.material_index = rid[reg]
    # crease character lines along length
    cl = bm.edges.layers.float.get('crease_edge') or bm.edges.layers.float.new('crease_edge')
    for i in range(len(ST) - 1):
        for j, cv in CREASE_ROWS.items():
            for side_k in (j, (2 * NROW - 2) - j):
                if side_k >= nr:
                    continue
                e = bm.edges.get((rings[i][side_k], rings[i + 1][side_k]))
                if e:
                    e[cl] = cv
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    # drop zero-area faces produced at the collapsed ends
    bad = [f for f in bm.faces if f.calc_area() < 1e-9]
    bmesh.ops.delete(bm, geom=bad, context='FACES')
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm, regions


def cage_object(name='BodyCage', station_fn=profile):
    bm, regions = build_cage(station_fn)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for r in regions:
        me.materials.append(mat('R_' + r))
    ob = new_obj(name, me)
    return ob, regions


def subdivide(ob, levels=2):
    m = ob.modifiers.new('sub', 'SUBSURF')
    m.levels = levels
    m.render_levels = levels
    m.uv_smooth = 'NONE'
    m.boundary_smooth = 'ALL'
    if hasattr(m, 'use_limit_surface'):
        m.use_limit_surface = False
    m.use_creases = True
    from cc_lib import apply_mods
    apply_mods(ob)
    for p in ob.data.polygons:
        p.use_smooth = True


# ---------------------------------------------------------------- arch cutting
ARCHES = [(WHEELBASE_F, 1), (WHEELBASE_F, -1), (WHEELBASE_R, 1), (WHEELBASE_R, -1)]


def cut_arches(bm, regions, liner_mb):
    """Delete body faces inside each wheel-arch circle, snap the cut to a clean circle and build
    a wheel-well liner (into liner_mb)."""
    body_ids = {i for i, r in enumerate(regions) if r.startswith('body:')}
    skin = BVHTree.FromBMesh(bm) if getattr(C, 'ARCH_PROJECT', False) else None
    for (yc, sx) in ARCHES:
        kill = []
        for f in bm.faces:
            if f.material_index not in body_ids:
                continue
            c = f.calc_center_median()
            if c.x * sx < 0.5:
                continue
            if (c.y - yc) ** 2 + (c.z - AXLE_Z) ** 2 < ARCH_R ** 2:
                kill.append(f)
        bmesh.ops.delete(bm, geom=kill, context='FACES')
        bm.verts.ensure_lookup_table()
        # boundary verts of this hole
        bverts = set()
        for e in bm.edges:
            if e.is_boundary:
                for v in e.verts:
                    d = math.hypot(v.co.y - yc, v.co.z - AXLE_Z)
                    if v.co.x * sx > 0.5 and d < ARCH_R + 0.04:
                        bverts.add(v)
        for v in bverts:
            if v.co.x * sx > 0.66:
                dy, dz = v.co.y - yc, v.co.z - AXLE_Z
                d = math.hypot(dy, dz)
                v.co.y = yc + dy / d * ARCH_R
                v.co.z = AXLE_Z + dz / d * ARCH_R
                if skin is not None:           # wings that curve in over the wheel: stay on the skin
                    h = skin.ray_cast(Vector((3.0 * sx, v.co.y, v.co.z)), Vector((-sx, 0, 0)))[0]
                    if h is not None and abs(h.x - v.co.x) < 0.08:
                        v.co.x = h.x
            else:
                v.co.x = 0.5 * sx if abs(v.co.x) < 0.56 else v.co.x
        # liner: angular sweep matching the side boundary
        side = sorted([v for v in bverts if v.co.x * sx > 0.66],
                      key=lambda v: math.atan2(v.co.z - AXLE_Z, v.co.y - yc))
        build_liner(liner_mb, yc, sx, side, bm)


WELL_DEEP = 0.06     # how far the wheel well rises above the arch lip, inboard of it (room to tuck)


def build_liner(mb, yc, sx, side_verts, bm=None):
    """Arch liner: lines only the arch itself (front-bottom, over the top, to rear-bottom).
    Its outer edge follows the body's own arch edge, tucked 6 mm inside it, so it never shows past the
    wheel arch. Inboard of a 24 mm lip the well steps up by up to WELL_DEEP (staying 12 mm under the
    body's skin), the space a lowered, cambered wheel tucks its tyre into."""
    if not side_verts:
        return
    from mathutils import Vector as V
    from mathutils.bvhtree import BVHTree
    bvh = BVHTree.FromBMesh(bm) if bm is not None else None

    def ang(co):
        a = math.atan2(co.z - AXLE_Z, co.y - yc)
        return a + 2 * math.pi if a < -math.pi / 2 else a   # unwrap: the arch runs from ~0 over the top to ~pi
    pts = sorted(((ang(v.co), abs(v.co.x)) for v in side_verts), key=lambda t: t[0])
    a0, a1 = pts[0][0], pts[-1][0]

    def x_at(a):
        if a <= pts[0][0]:
            return pts[0][1]
        for (pa, px), (qa, qx) in zip(pts, pts[1:]):
            if pa <= a <= qa:
                t = (a - pa) / max(qa - pa, 1e-9)
                return px + (qx - px) * t
        return pts[-1][1]

    def well_r(a, xo):
        r = ARCH_R + 0.003 + WELL_DEEP
        if bvh is None:
            return r
        d = V((0, math.cos(a), math.sin(a)))
        for x in (0.565, (0.565 + xo) / 2, xo):
            hit = bvh.ray_cast(V((x * sx, yc, AXLE_Z)) + d * 0.2, d, 1.0)
            if hit[0] is not None:
                r = min(r, hit[3] + 0.2 - 0.012)
        return max(r, ARCH_R + 0.003)
    n = 40
    xin = 0.565 * sx
    outer, mid_lo, mid, inner = [], [], [], []
    for k in range(n + 1):
        a = lerp(a0, a1, k / n)
        # the deep well fades in from the arch's ends, so the bottom edges stay where they were
        fade = min(1.0, math.sin(max(0.0, min(math.pi, a))) / 0.5)
        xo = x_at(a) - 0.006
        xm = xo - 0.010
        r0 = ARCH_R + 0.003
        r1 = r0 + (well_r(a, xm) - r0) * fade
        ca, sa = math.cos(a), math.sin(a)
        outer.append(mb.add_v((xo * sx, yc + ca * r0, AXLE_Z + sa * r0)))
        mid_lo.append(mb.add_v((xm * sx, yc + ca * r0, AXLE_Z + sa * r0)))
        mid.append(mb.add_v((xm * sx, yc + ca * r1, AXLE_Z + sa * r1)))
        inner.append(mb.add_v((xin, yc + ca * r1, AXLE_Z + sa * r1)))
    for rows in ((outer, mid_lo), (mid_lo, mid), (mid, inner)):
        A, Bq = rows
        for k in range(n):
            f = (A[k], A[k + 1], Bq[k + 1], Bq[k])
            mb.add_f(f if sx > 0 else tuple(reversed(f)), 'arch_liner')
    # inner wall (fan) closing the arch from the inboard side
    c = mb.add_v((xin, yc, AXLE_Z - 0.05))
    for k in range(n):
        f = (inner[k], inner[k + 1], c)
        mb.add_f(f if sx > 0 else tuple(reversed(f)), 'arch_liner')


# ---------------------------------------------------------------- panel gaps
def shrink_boundary(bm, dist):
    bm.verts.ensure_lookup_table()
    moves = {}
    for v in bm.verts:
        if not v.is_boundary:
            continue
        acc = Vector()
        for f in v.link_faces:
            d = f.calc_center_median() - v.co
            if d.length > 1e-9:
                acc += d.normalized()
        if acc.length < 1e-9:
            continue
        n = v.normal
        acc = acc - n * acc.dot(n)
        if acc.length < 1e-9:
            continue
        moves[v] = acc.normalized() * dist
    for v, d in moves.items():
        v.co += d


REAL_MAT = {
    'body:paint': 'paint_body', 'body:roof': 'paint_roof', 'body:trim': 'trim_black', 'body:under': 'under',
    'bonnet:paint': 'paint_bonnet', 'door_l:paint': 'paint_door_l', 'door_r:paint': 'paint_door_r',
    'door_l:trim': 'trim_black', 'door_r:trim': 'trim_black', 'door_l:glass': 'glass', 'door_r:glass': 'glass',
    'boot:paint': 'paint_boot', 'boot:glass': 'glass', 'fbumper:paint': 'paint_fbumper',
    'rbumper:paint': 'paint_rbumper', 'glass:glass': 'glass',
    'rdoor_l:paint': 'paint_rdoor_l', 'rdoor_r:paint': 'paint_rdoor_r', 'rdoor_l:trim': 'trim_black',
    'rdoor_r:trim': 'trim_black', 'rdoor_l:glass': 'glass', 'rdoor_r:glass': 'glass', 'boot:trim': 'trim_black',
}


def split_regions(ob, regions, gap=0.0025):
    """Split the subdivided body into one bmesh per object group. Returns {group: (bm, [mat names])}."""
    src = bmesh.new()
    src.from_mesh(ob.data)
    groups = {}
    for i, r in enumerate(regions):
        g = r.split(':')[0]
        if g == 'hole':
            g = r  # keep each hole separate
        groups.setdefault(g, []).append(i)
    out = {}
    for g, ids in groups.items():
        bm = src.copy()
        keep = set(ids)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index not in keep], context='FACES')
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
        out[g] = bm
    src.free()
    return out


def bm_to_named_obj(bm, name, regions, gap=0.0, parent=None, sharp_deg=None):
    if gap:
        bm.normal_update()
        shrink_boundary(bm, gap)
    me = bpy.data.meshes.new(name)
    fidx = [f.material_index for f in bm.faces]
    bm.to_mesh(me)
    bm.free()
    # remap material slots to real materials
    used = sorted(set(fidx))
    names = [REAL_MAT.get(regions[i], 'trim_black') for i in used]
    uniq = []
    for n in names:
        if n not in uniq:
            uniq.append(n)
    remap = {i: uniq.index(REAL_MAT.get(regions[i], 'trim_black')) for i in used}
    me.materials.clear()
    for n in uniq:
        me.materials.append(mat(n))
    for p, i in zip(me.polygons, fidx):
        p.material_index = remap[i]
        p.use_smooth = True
    ob = new_obj(name, me)
    box_uv(ob)
    if sharp_deg is not None:
        from cc_lib import sharpen
        sharpen(ob, sharp_deg)   # crisp creases on sculpted panels
    if parent is not None:
        from cc_lib import world_to_local_shift
        world_to_local_shift(ob, parent)
    return ob

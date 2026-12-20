"""CharCars base body: a lofted subdivision cage for an original 3-door hot hatch.

The cage is a ring of profile points (rows j0..j19 per side) swept through stations along Y.
Every cage face is tagged with a region ("object:material") in index space, so panel cut lines
(doors, bonnet, tailgate, bumpers, glass) follow cage edges exactly after subdivision.
"""
import math
import bpy
import bmesh
from mathutils import Vector
from cc_lib import kf, kfs, lerp, mat, new_obj, box_uv, MB

# ---------------------------------------------------------------- key dimensions (metres)
WHEELBASE_F = 1.29      # front axle y
WHEELBASE_R = -1.26     # rear axle y
AXLE_Z = 0.315
TRACK_X = 0.77
ARCH_R = 0.372
WHEEL_R = 0.315

DOOR_FRONT_Y = 0.85
DOOR_REAR_Y = -0.58
HINGE_DOOR = (0.832, 0.842, 0.62)
HINGE_BONNET = (0.0, 0.905, 0.99)
HINGE_BOOT = (0.0, -1.488, 1.402)

ST = [(-1.935, 0.0), (-1.932, 0.30), (-1.925, 0.56), (-1.915, 0.80), (-1.900, 0.93), (-1.875, 0.985),
      (-1.84, 1), (-1.80, 1), (-1.78, 1), (-1.72, 1), (-1.63, 1), (-1.55, 1), (-1.50, 1), (-1.42, 1),
      (-1.30, 1), (-1.15, 1), (-1.00, 1), (-0.80, 1), (-0.66, 1), (-0.62, 1), (-0.58, 1), (-0.54, 1),
      (-0.40, 1), (-0.20, 1), (-0.05, 1), (0.10, 1), (0.30, 1), (0.50, 1), (0.70, 1), (0.81, 1),
      (0.85, 1), (0.89, 1), (1.00, 1), (1.15, 1), (1.30, 1), (1.45, 1), (1.60, 1), (1.74, 1),
      (1.80, 1), (1.86, 0.995), (1.91, 0.975), (1.95, 0.935), (1.985, 0.86), (2.01, 0.73), (2.03, 0.50),
      (2.04, 0.26), (2.045, 0.0)]

W = [(-1.935, 0.862), (-1.84, 0.878), (-1.60, 0.898), (-1.26, 0.908), (-0.95, 0.896), (-0.60, 0.874),
     (0.0, 0.868), (0.85, 0.874), (1.29, 0.894), (1.74, 0.880), (1.91, 0.862), (2.045, 0.842)]
ZBOT = [(-1.935, 0.30), (-1.90, 0.265), (-1.80, 0.225), (-1.63, 0.19), (1.66, 0.19), (1.86, 0.205), (2.045, 0.235)]
ZSILL = [(-1.935, 0.34), (-1.84, 0.32), (-1.72, 0.30), (1.74, 0.30), (2.0, 0.32), (2.045, 0.33)]
ZBT = [(-2.0, 0.625), (-1.0, 0.62), (1.5, 0.59), (2.045, 0.55)]
ZHL = [(-2.0, 0.725), (0.0, 0.70), (1.74, 0.655), (2.045, 0.615)]
ZSH = [(-1.935, 0.855), (-1.5, 0.862), (0.0, 0.832), (0.85, 0.808), (1.6, 0.765), (2.045, 0.70)]
ZBELT = [(-1.935, 0.995), (-1.84, 1.022), (-1.5, 1.017), (-0.6, 0.976), (0.85, 0.936), (1.4, 0.886),
         (1.91, 0.812), (2.045, 0.765)]
ZROOF = [(-1.5, 1.398), (-1.0, 1.428), (-0.5, 1.434), (-0.05, 1.422)]
ZDECK = [(-1.935, 1.028), (-1.84, 1.052), (0.85, 0.997), (1.4, 0.945), (1.91, 0.85), (2.045, 0.785)]
WRE = [(-1.5, 0.676), (-0.6, 0.700), (-0.05, 0.694)]
G = [(-1.935, 0), (-1.84, 0), (-1.50, 1), (-0.05, 1), (0.85, 0), (2.1, 0)]

NROW = 20

# front/rear face shaping: per-row y offset applied as (1-s) at collapse stations
OFF_F = [-0.03, -0.02, -0.005, 0.02, 0.034, 0.038, 0.034, 0.02, 0.0, -0.02, -0.04, -0.06, -0.08,
         -0.088, -0.094, -0.098, -0.10, -0.102, -0.104, -0.105]
OFF_R = [-0.02, -0.012, 0.0, 0.018, 0.028, 0.03, 0.026, 0.016, 0.006, 0.0, -0.006, -0.012, -0.02,
         -0.024, -0.028, -0.03, -0.032, -0.034, -0.035, -0.036]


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
    wb = w - 0.045
    P = []
    P.append((0.0, zbot))
    P.append((w - 0.30, zbot))
    P.append((w - 0.07, zbot + 0.004))
    P.append((w - 0.024, zbot + 0.034))
    P.append((w - 0.007, zsill))
    z7 = zbt
    z5 = lerp(zsill, z7, 0.36)
    z6 = lerp(zsill, z7, 0.70)
    P.append((w, z5))
    P.append((w + 0.004, z6))
    P.append((w + 0.004, z7))
    P.append((w + 0.001, zhl))
    P.append((w - 0.006, zsh))
    P.append((w - 0.021, zsh + 0.38 * (zb - zsh)))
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
            n = 2.5
            f = (1 - s ** n) ** (1 / n)
            if y > 0:
                yb, yf = 1.80, 2.045 + OFF_F[j]
            else:
                yb, yf = -1.84, -1.935 - OFF_R[j]
            yy = yb + (yf - yb) * f
        out.append((x * s, yy, z))
    return out


def classify(ym, j, side):
    S = 'l' if side < 0 else 'r'
    if ym > 2.03 and 8 <= j <= 11:
        return 'hole:grille'
    if ym > 1.74 and j < 8:
        return 'fbumper:paint'
    if ym < -1.78 and j < 7:
        return 'rbumper:paint'
    if j <= 1:
        return 'body:under'
    if 1.91 < ym < 2.03 and 8 <= j < 12:
        return 'hole:headlight_' + S
    if 0.89 < ym < 1.91 and j >= 12:
        return 'bonnet:paint'
    if 0.85 < ym < 0.89 and j >= 15:
        return 'body:trim'
    if DOOR_REAR_Y < ym < DOOR_FRONT_Y and 4 <= j <= 15:
        d = 'door_' + S
        if 12 <= j <= 14 and -0.54 < ym < 0.81:
            return d + ':glass'
        if j >= 11:
            return d + ':trim'
        return d + ':paint'
    if -1.15 < ym < -0.62 and 12 <= j <= 14:
        return 'glass:glass'
    if -1.15 < ym < -0.58 and 11 <= j <= 15:
        return 'body:trim'
    if -0.05 < ym < 0.85 and j >= 17:
        return 'glass:glass'
    if -1.50 < ym < -0.05 and j >= 16:
        return 'body:roof'
    if -1.915 < ym < -1.50 and j >= 16:
        if -1.80 < ym < -1.55 and j >= 17:
            return 'boot:glass'
        return 'boot:paint'
    if ym < -1.915 and j >= 7:
        return 'boot:paint'
    if -1.915 < ym < -1.72 and 8 <= j <= 10:
        return 'hole:taillight_' + S
    return 'body:paint'


CREASE_ROWS = {9: 0.75, 3: 0.35, 11: 0.35, 4: 0.2, 16: 0.25}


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
            else:
                v.co.x = 0.5 * sx if abs(v.co.x) < 0.56 else v.co.x
        # liner: angular sweep matching the side boundary
        side = sorted([v for v in bverts if v.co.x * sx > 0.66],
                      key=lambda v: math.atan2(v.co.z - AXLE_Z, v.co.y - yc))
        build_liner(liner_mb, yc, sx, side)


def build_liner(mb, yc, sx, side_verts):
    """Arch liner: a band that lines only the arch itself (front-bottom, over the top, to rear-bottom).
    Its outer edge follows the body's own arch edge, tucked 6 mm inside it, so it never shows past the
    wheel arch."""
    if not side_verts:
        return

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
    n = 40
    xin = 0.565 * sx
    outer, inner = [], []
    for k in range(n + 1):
        a = lerp(a0, a1, k / n)
        y = yc + math.cos(a) * (ARCH_R + 0.003)
        z = AXLE_Z + math.sin(a) * (ARCH_R + 0.003)
        outer.append(mb.add_v(((x_at(a) - 0.006) * sx, y, z)))
        inner.append(mb.add_v((xin, y, z)))
    for k in range(n):
        f = (outer[k], outer[k + 1], inner[k + 1], inner[k])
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

"""Side and top variants: 10 side skirts, 10 arch/wing treatments, 10 bonnets.

Fitment rules:
- Skirts live below z = 0.285 (door bottom is 0.30) between the arch edges, so doors open over them.
- Arch kits follow the fixed wheel-arch circles (R = 0.372) between 8 and 172 degrees and taper at
  the ends so they stay clear of bumpers, skirts and the door shut line.
- Bonnets keep the bonnet outline and hinge; only the inner surface is reshaped or added to.
"""
import math
import bmesh
from mathutils import Vector, Matrix
import cc_shape as S
from cc_lib import MB, mb_box, mb_cyl, mb_lathe, mb_extrude_poly, lerp, smooth
from cc_details import side_x, top_z
from cc_body import shrink_boundary, WHEELBASE_F, WHEELBASE_R, AXLE_Z, ARCH_R
from cc_var_front import bvh_of_bm, bump

SKIRT_Y = (0.915, -0.885)
SKIRT_Z = 0.275


# ---------------------------------------------------------------- skirts
def make_skirt(ctx, code):
    bvh = ctx['body_bvh']
    P = 'paint_skirts'
    label = ''
    n = 36
    prof = None
    extra_r = MB()
    if code == 'sk00':
        label = 'Stock sill trim'
        prof = [(-0.004, 0.0), (0.008, -0.01), (0.014, -0.04), (0.012, -0.07), (0.0, -0.082), (-0.05, -0.086),
                (-0.12, -0.08)]
    elif code == 'sk01':
        label = 'Flat blade'
        prof = [(-0.004, 0.0), (0.01, -0.012), (0.016, -0.06), (0.05, -0.072), (0.052, -0.082), (0.0, -0.084),
                (-0.12, -0.082)]
    elif code == 'sk02':
        label = 'Stepped'
        prof = [(-0.004, 0.0), (0.012, -0.008), (0.02, -0.035), (0.024, -0.04), (0.04, -0.045), (0.042, -0.085),
                (0.03, -0.096), (-0.12, -0.09)]
    elif code == 'sk03':
        label = 'Winglet'
        prof = [(-0.004, 0.0), (0.01, -0.01), (0.018, -0.055), (0.06, -0.068), (0.062, -0.078), (0.0, -0.082),
                (-0.12, -0.08)]
    elif code == 'sk04':
        label = 'Vented'
        prof = [(-0.004, 0.0), (0.018, -0.012), (0.032, -0.05), (0.034, -0.095), (0.02, -0.105), (-0.12, -0.1)]
    elif code == 'sk05':
        label = 'Rally guard'
        prof = [(-0.004, 0.0), (0.02, -0.01), (0.03, -0.03), (0.03, -0.08), (0.015, -0.095), (-0.12, -0.092)]
    elif code == 'sk06':
        label = 'Carbon blade'
        prof = [(-0.004, 0.0), (0.008, -0.012), (0.012, -0.065), (0.07, -0.072), (0.07, -0.08), (0.0, -0.082),
                (-0.12, -0.08)]
    elif code == 'sk07':
        label = 'Nineties kit'
        prof = [(-0.004, 0.0), (0.03, -0.01), (0.045, -0.04), (0.046, -0.06), (0.04, -0.063), (0.046, -0.068),
                (0.044, -0.11), (0.025, -0.125), (-0.12, -0.115)]
    elif code == 'sk08':
        label = 'Extreme aero'
        prof = [(-0.004, 0.0), (0.012, -0.012), (0.03, -0.06), (0.09, -0.07), (0.092, -0.08), (0.0, -0.085),
                (-0.12, -0.08)]
    elif code == 'sk09':
        label = 'Rock sliders'
    o = MB()
    for sx in (1, -1):
        side = MB()
        if prof:
            rows = []
            for i in range(n + 1):
                t = i / n
                y = lerp(SKIRT_Y[0], SKIRT_Y[1], t)
                xa = side_x(bvh, y, SKIRT_Z, 1) or 0.87
                e = smooth(t / 0.06) * smooth((1 - t) / 0.06)
                e = 0.35 + 0.65 * e
                rows.append([side.add_v((xa + dx * e, y, SKIRT_Z + dz * (0.6 + 0.4 * e))) for (dx, dz) in prof])
            k = len(prof)
            for i in range(n):
                for j in range(k - 1):
                    side.add_f((rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]),
                               'carbon' if code in ('sk06',) and j in (3, 4) else P)
            side.add_f(list(reversed(rows[0])), P)
            side.add_f(rows[-1], P)
        xa = side_x(bvh, 0.0, SKIRT_Z, 1) or 0.87
        if code == 'sk03':
            for yy in (-0.84, -0.76):
                side.extend(mb_extrude_poly([(yy, SKIRT_Z - 0.072), (yy - 0.05, SKIRT_Z - 0.072), (yy - 0.05, SKIRT_Z - 0.02)],
                                            -0.003, 0.003, 'carbon', plane='yz', at=xa + 0.05))
        elif code == 'sk04':
            for yy in (-0.55, -0.62, -0.69, -0.76):
                side.extend(mb_box((xa + 0.034, yy, SKIRT_Z - 0.06), (0.004, 0.04, 0.05), 'mesh_dark', bevel=0.002))
        elif code == 'sk05':
            fl = MB()
            fl.extend(mb_box((xa - 0.06, 0.875, 0.16), (0.18, 0.008, 0.2), 'rubber', bevel=0.003))
            fl.extend(mb_box((xa - 0.06, 0.879, 0.11), (0.15, 0.004, 0.04), 'interior_accent'))
            side.extend(fl)
        elif code == 'sk06':
            for yy in (0.88, -0.85):
                side.extend(mb_extrude_poly([(yy - 0.02, SKIRT_Z - 0.075), (yy + 0.02, SKIRT_Z - 0.075),
                                             (yy + 0.0, SKIRT_Z - 0.03)], -0.003, 0.003, 'carbon', plane='yz',
                                            at=xa + 0.066))
        elif code == 'sk07':
            pass
        elif code == 'sk08':
            for yy in (0.5, 0.0, -0.5):
                side.extend(mb_extrude_poly([(yy + 0.06, 0), (yy - 0.06, 0), (yy - 0.04, 0.035)], -0.003, 0.003,
                                            'carbon', plane='yz', at=xa + 0.06).transformed(
                    Matrix.Translation((0, 0, SKIRT_Z - 0.07))))
        elif code == 'sk09':
            y0, y1 = 0.82, -0.8
            zz = 0.2
            side.extend(mb_cyl((xa + 0.05, y0, zz), (xa + 0.05, y1, zz), 0.022, 'metal_dark', seg=12))
            for yy in (0.7, 0.0, -0.7):
                side.extend(mb_box((xa, yy, zz), (0.1, 0.05, 0.02), 'metal_dark'))
            for yy in (y0, y1):
                side.extend(mb_cyl((xa + 0.05, yy, zz), (xa - 0.04, yy + (0.08 if yy > 0 else -0.08), zz + 0.0),
                                   0.022, 'metal_dark', seg=12))
        o.extend(side if sx > 0 else side.mirrored_x())
    return o, label


SK_CODES = ['sk%02d' % i for i in range(10)]


# ---------------------------------------------------------------- arches
def arch_points(bvh, yc, a, r, sx=1):
    """Point on (or just off) the body side at arch angle a, radial offset r from the arch circle."""
    rr = ARCH_R + max(r, 0.003)
    y = yc + math.cos(a) * rr
    z = AXLE_Z + math.sin(a) * rr
    x = side_x(bvh, y, z, 1)
    if x is None:
        x = 0.89
    return Vector((x, y, z)), Vector((0, math.cos(a), math.sin(a)))


def make_arches(ctx, code):
    bvh = ctx['body_bvh']
    P = 'paint_arches'
    label = ''
    track = 0.0
    a0, a1 = math.radians(8), math.radians(172)
    n = 44
    mat = P
    prof = None
    segmented = False
    box = False
    open_back = False
    if code == 'ar00':
        label = 'Stock trim'
        prof = [(0.0, 0.012), (0.004, 0.006), (0.006, -0.002), (0.0, -0.01), (-0.012, -0.012)]
        mat = 'trim_black'
    elif code == 'ar01':
        label = 'Smooth flare'
        prof = [(0.0, 0.07), (0.008, 0.045), (0.018, 0.016), (0.022, 0.0), (0.014, -0.012), (-0.012, -0.014)]
        track = 0.012
    elif code == 'ar02':
        label = 'Riveted overfender'
        prof = [(0.0, 0.075), (0.03, 0.07), (0.045, 0.04), (0.048, 0.0), (0.04, -0.012), (-0.012, -0.014)]
        track = 0.03
    elif code == 'ar03':
        label = 'Boxed arch'
        prof = [(0.0, 0.06), (0.028, 0.05), (0.035, 0.0), (0.028, -0.012), (-0.012, -0.014)]
        box = True
        track = 0.022
    elif code == 'ar04':
        label = 'Wide flare and vent'
        prof = [(0.0, 0.09), (0.015, 0.06), (0.04, 0.02), (0.05, 0.0), (0.04, -0.012), (-0.012, -0.014)]
        track = 0.035
    elif code == 'ar05':
        label = 'Segmented overfender'
        prof = [(0.0, 0.085), (0.05, 0.08), (0.075, 0.04), (0.078, 0.0), (0.066, -0.012), (-0.012, -0.014)]
        segmented = True
        track = 0.05
    elif code == 'ar06':
        label = 'Rally trims and flaps'
        prof = [(0.0, 0.02), (0.01, 0.012), (0.014, 0.0), (0.006, -0.012), (-0.012, -0.012)]
        mat = 'rubber'
        track = 0.005
    elif code == 'ar07':
        label = 'Pumped widebody'
        prof = [(0.0, 0.16), (0.02, 0.11), (0.045, 0.05), (0.056, 0.012), (0.05, -0.006), (-0.012, -0.014)]
        track = 0.04
    elif code == 'ar08':
        label = 'Vented wings'
        prof = [(0.0, 0.03), (0.01, 0.018), (0.014, 0.0), (0.006, -0.012), (-0.012, -0.012)]
        track = 0.008
    elif code == 'ar09':
        label = 'Open-back race'
        prof = [(0.0, 0.08), (0.04, 0.075), (0.065, 0.03), (0.068, 0.0), (0.055, -0.012), (-0.012, -0.014)]
        open_back = True
        track = 0.045
    o = MB()
    for (yc, front) in ((WHEELBASE_F, True), (WHEELBASE_R, False)):
        side = MB()
        rows = []
        aa1 = a1
        if open_back and front:
            aa1 = math.radians(120)
        steps = 7 if segmented else n
        for i in range(steps + 1):
            a = lerp(a0, aa1, i / steps)
            e = smooth((a - a0) / math.radians(28)) * smooth((aa1 - a) / math.radians(28))
            e = 0.3 + 0.7 * e
            boxk = 1.0
            if box:
                # widen toward the top corners for a squared outline
                boxk = 1.0 + 0.9 * abs(math.sin(2 * a)) ** 1.5
            row = []
            rmax = 1.0
            if front and math.cos(a) < 0:
                # keep the front kit clear of the door shut line (door swings forward ~3 cm)
                rmax = max(0.0, (yc - 0.905) / -math.cos(a) - ARCH_R)
            for (dn, dr) in prof:
                r = min(dr * e * boxk, rmax) if dr > 0 else dr
                p, rad = arch_points(bvh, yc, a, r)
                edge_x = arch_points(bvh, yc, a, 0.003)[0].x
                if r < 0:
                    p = Vector((edge_x, yc + math.cos(a) * (ARCH_R + r), AXLE_Z + math.sin(a) * (ARCH_R + r)))
                p = p + Vector((dn * e - 0.003, 0, 0))
                row.append(side.add_v(p))
            rows.append(row)
        k = len(prof)
        for i in range(len(rows) - 1):
            for j in range(k - 1):
                side.add_f((rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]), mat)
        side.add_f(rows[0], mat)
        side.add_f(list(reversed(rows[-1])), mat)
        # extras
        if code == 'ar02' or code == 'ar05':
            for i in range(0, 15):
                a = lerp(a0 + 0.15, a1 - 0.15, i / 14)
                p, _ = arch_points(bvh, yc, a, 0.05)
                side.extend(mb_cyl(p + Vector((0.035 if code == 'ar02' else 0.06, 0, 0)),
                                   p + Vector((0.05 if code == 'ar02' else 0.075, 0, 0)), 0.005, 'metal', seg=6))
        if code == 'ar04' and front:
            for k2 in range(4):
                y = 0.935 + k2 * 0.024
                p = Vector((side_x(bvh, y, 0.6, 1) or 0.89, y, 0.6))
                side.extend(mb_box((p.x - 0.002, y, 0.6), (0.01, 0.012, 0.1), 'trim_black', bevel=0.003))
            p = Vector((side_x(bvh, 0.97, 0.6, 1) or 0.89, 0.97, 0.6))
            side.extend(mb_box((p.x - 0.004, 0.97, 0.6), (0.006, 0.1, 0.12), 'mesh_dark'))
        if code == 'ar06' and front:
            side.extend(mb_box((0.80, 0.935, 0.13), (0.18, 0.008, 0.18), 'rubber', bevel=0.003))
        if code == 'ar08' and front:
            for k2 in range(5):
                y = 1.06 + k2 * 0.05
                z = top_z(bvh, 0.79, y) or 0.88
                side.extend(mb_box((0.79, y, z + 0.002), (0.07, 0.016, 0.01), 'trim_black', bevel=0.003))
        if code == 'ar09' and front:
            for k2 in range(3):
                a = math.radians(130 + k2 * 14)
                p, rad = arch_points(bvh, yc, a, 0.03)
                side.extend(mb_box((p.x + 0.02, p.y, p.z), (0.04, 0.006, 0.07), 'carbon'))
        o.extend(side)
    full = MB()
    full.extend(o)
    full.extend(o.mirrored_x())
    return full, label, track


AR_CODES = ['ar%02d' % i for i in range(10)]


# ---------------------------------------------------------------- bonnets
def scoop(bvh_b, cx, y_front, y_back, w, h, facing=1, mat='paint_bonnet', mouth='mesh_dark'):
    """A bonnet scoop: lofted hood over the bonnet surface, open toward `facing` (+1 front)."""
    o = MB()
    n = 12
    m = 10
    rows = []
    for i in range(n + 1):
        t = i / n                        # 0 at back, 1 at mouth
        y = lerp(y_back, y_front, t) if facing > 0 else lerp(y_front, y_back, 1 - t)
        hh = h * smooth(t / 0.7)
        ww = w * (0.75 + 0.25 * t)
        row = []
        for j in range(m + 1):
            s = j / m
            ang = math.pi * s
            x = cx - math.cos(ang) * ww / 2
            zs = top_z(bvh_b, x, y) or 0.95
            z = zs - 0.004 + math.sin(ang) ** 0.6 * hh
            row.append(o.add_v((x, y, z)))
        rows.append(row)
    for i in range(n):
        for j in range(m):
            o.add_f((rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]), mat)
    # mouth: rim + dark recess
    last = rows[-1]
    y_m = lerp(y_back, y_front, 1.0) if facing > 0 else y_front
    inner = []
    for j in range(m + 1):
        v = o.add_v(Vector(o.v[last[j]]) - Vector((0, 0.06 * facing, 0)) +
                    (Vector((cx, 0, 0)) - Vector((o.v[last[j]][0], 0, 0))) * 0.1)
        inner.append(v)
    for j in range(m):
        o.add_f((last[j], last[j + 1], inner[j + 1], inner[j]), 'trim_black')
    o.add_f(list(inner), mouth)
    return o


def louvres(cx, cy, w, l, count, bvh_b, mat='trim_black', angle=35, along='y', drop=0.012):
    o = MB()
    for k in range(count):
        t = (k + 0.5) / count
        if along == 'y':
            y = cy - l / 2 + l * t
            z = (top_z(bvh_b, cx, y) or 0.95) - drop
            b = mb_box((cx, y, z), (w - 0.01, 0.006, 0.02), mat)
            o.extend(b.transformed(Matrix.Translation((cx, y, z)) @ Matrix.Rotation(math.radians(angle), 4, 'X')
                                   @ Matrix.Translation((-cx, -y, -z))))
        else:
            x = cx - w / 2 + w * t
            z = (top_z(bvh_b, x, cy) or 0.95) - 0.012
            b = mb_box((x, cy, z), (0.006, l - 0.01, 0.02), mat)
            o.extend(b.transformed(Matrix.Translation((x, cy, z)) @ Matrix.Rotation(math.radians(angle), 4, 'Y')
                                   @ Matrix.Translation((-x, -cy, -z))))
    return o


def make_bonnet(ctx, code):
    bm = ctx['bn_stock'].copy()
    bm.normal_update()
    shrink_boundary(bm, 0.0022)
    bm.normal_update()
    kd = S.boundary_kd(bm)
    extra = MB()
    label = ''

    def lift(fn, fall=0.09):
        S.deform(bm, lambda c: (0, 0, fn(c.x, c.y)), fall, kd)

    def cutv(polys, depth=0.04, back='mesh_dark', both=True):
        ps = []
        for p in polys:
            ps.append(p)
            if both and min(u for u, v in p) > 0.01:
                ps.append(S.mirror_u(p))
        extra.extend(S.cut(bm, ps, 'z', 1, depth, 'trim_black', back, min_dot=0.5))

    if code == 'bn00':
        label = 'Stock'
    elif code == 'bn01':
        label = 'Power bulge'
        lift(lambda x, y: 0.038 * bump(x, y, 0, 1.3, 0.34, 0.5) ** 0.7, 0.12)
    elif code == 'bn02':
        label = 'Twin vents'
        cutv([S.rect(0.42, 1.52, 0.2, 0.14, r=0.02)])
    elif code == 'bn03':
        label = 'NACA duct'
        def naca(x, y):
            if not (1.25 < y < 1.65):
                return 0.0
            t = (1.65 - y) / 0.4          # 0 at front, 1 at rear
            half = lerp(0.04, 0.12, t)
            k = smooth((half - abs(x)) / 0.02)
            return -0.03 * k * t
        lift(naca, 0.05)
        cutv([S.rect(0, 1.255, 0.22, 0.03, r=0.006)], depth=0.05, both=False)
    elif code == 'bn04':
        label = 'Centre scoop'
    elif code == 'bn05':
        label = 'Rally scoop'
    elif code == 'bn06':
        label = 'Heat extractor'
        cutv([S.trap(0, 1.55, 1.25, 0.5, 0.7, r=0.03)], depth=0.02, both=False)
        S.deform(bm, lambda c: (0, 0, 0.012 * bump(c.x, c.y, 0, 1.4, 0.5, 0.35)), 0.1, kd)
    elif code == 'bn07':
        label = 'Cowl induction'
        lift(lambda x, y: 0.03 * bump(x, y, 0, 1.15, 0.28, 0.3), 0.1)
    elif code == 'bn08':
        label = 'Twin nostrils'
    elif code == 'bn09':
        label = 'Louvred race'
        polys = []
        for (cx, cy) in ((0.48, 1.62), (0.48, 1.36)):
            polys.append(S.rect(cx, cy, 0.18, 0.18, r=0.015))
        cutv(polys, depth=0.02)
    bm.normal_update()
    bvh_b = bvh_of_bm(bm)
    if code == 'bn02':
        for sx in (1, -1):
            extra.extend(louvres(0.42 * sx, 1.52, 0.2, 0.14, 6, bvh_b))
    elif code == 'bn04':
        extra.extend(scoop(bvh_b, 0.0, 1.62, 1.3, 0.32, 0.05))
    elif code == 'bn05':
        extra.extend(scoop(bvh_b, 0.0, 1.35, 1.0, 0.5, 0.1, mouth='mesh_honeycomb'))
    elif code == 'bn06':
        extra.extend(louvres(0.0, 1.40, 0.6, 0.3, 9, bvh_b, mat='trim_gloss', angle=30, drop=0.006))
    elif code == 'bn07':
        extra.extend(scoop(bvh_b, 0.0, 1.0, 1.28, 0.42, 0.055, facing=-1, mouth='mesh_dark'))
    elif code == 'bn08':
        for sx in (1, -1):
            extra.extend(scoop(bvh_b, 0.26 * sx, 1.72, 1.5, 0.14, 0.035))
    elif code == 'bn09':
        for sx in (1, -1):
            for cy in (1.62, 1.36):
                extra.extend(louvres(0.48 * sx, cy, 0.18, 0.18, 7, bvh_b, mat='trim_black', angle=40, drop=0.006))
    return bm, extra, label


BN_CODES = ['bn%02d' % i for i in range(10)]

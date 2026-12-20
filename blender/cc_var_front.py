"""Front-end variants: 10 front bumpers, 10 splitters, 10 grilles.

Fitment rules (see fitment.json written by build_car.py):
- Front bumpers keep their whole boundary (the body interface) fixed; deformation fades to zero
  within 8 cm of it, and the lower edge (z < 0.27) is fixed so every splitter fits every bumper.
- Splitters follow the common lower-edge outline sampled from the stock bumper.
- Grilles fill the fixed upper grille aperture in the nose.
"""
import math
from mathutils import Vector, Matrix
import cc_shape as S
from cc_lib import MB, mb_box, mb_cyl, mb_lathe, mb_tube, mb_extrude_poly, lerp, smooth
from cc_details import bvh_of, face_y
from cc_body import shrink_boundary


def oy(out, x):
    """Interpolated outline y at x."""
    best = min(out, key=lambda p: abs(p[0] - x))
    return best[1]


def bump(x, z, cx, cz, sx, sz):
    return math.exp(-((x - cx) / sx) ** 2 - ((z - cz) / sz) ** 2)


def lowfix(z, z0=0.265, z1=0.33):
    return smooth((z - z0) / (z1 - z0))


# ---------------------------------------------------------------- feature parts
def fog_lamp(x, z, yface, r=0.035, round_=True, w=0.09, h=0.04):
    o = MB()
    y = yface - 0.006
    if round_:
        o.extend(mb_lathe([(r + 0.008, -0.02), (r + 0.008, 0.004), (r, 0.006), (r * 0.6, 0.0), (0, -0.004)],
                          'trim_chrome', seg=20, axis='y', center=(x, y, z)))
        o.extend(mb_lathe([(r, 0.006), (r * 0.7, 0.012), (0, 0.014)], 'lens_clear', seg=20, axis='y', center=(x, y, z)))
        o.extend(mb_cyl((x, y, z), (x, y + 0.004, z), r * 0.45, 'lamp_led', seg=12))
    else:
        o.extend(mb_box((x, y - 0.008, z), (w + 0.014, 0.03, h + 0.014), 'trim_black', bevel=0.005))
        o.extend(mb_box((x, y + 0.006, z), (w, 0.006, h), 'lens_clear', bevel=0.003))
        o.extend(mb_box((x, y + 0.002, z), (w * 0.8, 0.004, h * 0.4), 'lamp_led'))
    return o


def canard(xs, z, ctx, bvh, length=0.11, chord=0.13, angle=12, thick=0.006, mat='carbon'):
    """Flat dive plane on a front corner (built for the right side then mirrored by caller)."""
    # find the corner surface: ray from front-right diagonal
    o = MB()
    origin = Vector((1.5, 3.2, z))
    d = Vector((-0.6, -1, 0)).normalized()
    hit = bvh.ray_cast(origin, d)
    if not hit[0]:
        return o
    p = hit[0]
    n = Vector((hit[1].x, hit[1].y, 0)).normalized()
    t = Vector((0, 0, 1)).cross(n).normalized()          # along surface, horizontal
    length = length * 0.6
    poly = [(0, -chord / 2), (length, -chord * 0.3), (length, chord * 0.05), (0, chord / 2)]
    rot = Matrix.Rotation(math.radians(angle), 4, t)
    for (a, b) in poly:
        pass
    vs = []
    for (a, b) in poly:
        q = p - n * 0.01 + n * a + t * b
        vs.append(q)
    top = [o.add_v(v + Vector((0, 0, thick / 2))) for v in vs]
    bot = [o.add_v(v - Vector((0, 0, thick / 2))) for v in vs]
    o.add_f(top, mat)
    o.add_f(list(reversed(bot)), mat)
    for i in range(4):
        i2 = (i + 1) % 4
        o.add_f((top[i], bot[i], bot[i2], top[i2]), mat)
    # tilt about the attach point
    M = Matrix.Translation(p) @ Matrix.Rotation(math.radians(angle), 4, t) @ Matrix.Translation(-p)
    return o.transformed(M)


def fins(us, v0, v1, yfun, depth, thick=0.008, mat='trim_black'):
    o = MB()
    for u in us:
        yf = yfun(u, (v0 + v1) / 2)
        o.extend(mb_box((u, yf - depth / 2, (v0 + v1) / 2), (thick, depth, v1 - v0), mat))
    return o


def hbar(u0, u1, v, yfun, h=0.018, depth=0.03, mat='paint_fbumper', inset=0.005):
    yf = yfun((u0 + u1) / 2, v)
    return mb_box(((u0 + u1) / 2, yf - inset - depth / 2, v), (u1 - u0, depth, h), mat, bevel=0.004)


# ---------------------------------------------------------------- front bumpers
def make_fb(ctx, code):
    bm = ctx['fb_stock'].copy()
    bm.normal_update()
    shrink_boundary(bm, 0.0022)
    bm.normal_update()
    kd = S.boundary_kd(bm)
    extra = MB()
    P = 'paint_fbumper'

    def protrude(fn):
        S.deform(bm, lambda c: (0, fn(c.x, c.z) * lowfix(c.z), 0) if c.y > 1.85 else None, 0.09, kd)

    def cutf(polys, depth=0.05, back='mesh_dark', both=True, **kw):
        ps = []
        for p in polys:
            ps.append(p)
            if both and min(u for u, v in p) > 0.01:
                ps.append(S.mirror_u(p))
        extra.extend(S.cut(bm, ps, 'y', 1, depth, 'trim_black', back, **kw))

    plate_z = 0.40
    label = ''
    if code == 'fb00':
        label = 'Stock'
        cutf([S.trap(0, 0.285, 0.425, 0.66, 0.74, r=0.03)], back='mesh_honeycomb', both=False)
        cutf([S.rect(0.64, 0.36, 0.13, 0.075, r=0.025)], depth=0.03, back='trim_black')
        plate_z = 0.47
    elif code == 'fb01':
        label = 'Sport'
        protrude(lambda x, z: 0.018 * bump(x, z, 0, 0.36, 0.6, 0.1))
        cutf([S.trap(0, 0.275, 0.44, 0.92, 1.0, r=0.035)], back='mesh_honeycomb', both=False)
        cutf([S.rect(0.69, 0.40, 0.07, 0.17, r=0.03)], depth=0.06)
        plate_z = 0.50
    elif code == 'fb02':
        label = 'Tri-intake'
        protrude(lambda x, z: 0.02 * bump(x, z, 0.55, 0.36, 0.2, 0.12) + 0.02 * bump(x, z, -0.55, 0.36, 0.2, 0.12))
        cutf([S.hexagon(0, 0.36, 0.56, 0.16, r=0.01)], back='mesh_honeycomb', both=False)
        cutf([[(0.40, 0.29), (0.74, 0.29), (0.70, 0.45), (0.46, 0.38)]], back='mesh_dark')
        plate_z = 0.50
    elif code == 'fb03':
        label = 'Air curtain'
        cutf([S.rect(0, 0.335, 1.1, 0.13, r=0.04)], back='mesh_honeycomb', both=False)
        cutf([S.rect(0.735, 0.44, 0.035, 0.2, r=0.015)], depth=0.08, back='trim_black')
        plate_z = 0.49
    elif code == 'fb04':
        label = 'Rally'
        protrude(lambda x, z: -0.012 * bump(x, z, 0, 0.36, 0.8, 0.12))
        cutf([S.rect(0, 0.33, 0.5, 0.09, r=0.02)], back='mesh_dark', both=False)
        cutf([S.rect(0.45, 0.33, 0.14, 0.06, r=0.02)], back='mesh_dark')
        plate_z = 0.46
    elif code == 'fb05':
        label = 'Time attack'
        protrude(lambda x, z: 0.03 * bump(x, z, 0.62, 0.34, 0.2, 0.14) + 0.03 * bump(x, z, -0.62, 0.34, 0.2, 0.14))
        cutf([S.trap(0, 0.27, 0.47, 1.22, 1.12, r=0.04)], back='mesh_honeycomb', both=False, depth=0.07)
        plate_z = 0.53
    elif code == 'fb06':
        label = 'Retro'
        protrude(lambda x, z: 0.022 * bump(x, z, 0, 0.4, 0.9, 0.18) * (1 - 0.4 * abs(x)))
        cutf([S.rect(0, 0.335, 0.7, 0.07, r=0.006)], back='mesh_dark', both=False)
        cutf([S.rect(0.6, 0.335, 0.16, 0.07, r=0.006)], depth=0.03, back='trim_black')
        plate_z = 0.45
    elif code == 'fb07':
        label = 'Hex mesh'
        cutf([S.hexagon(0, 0.355, 0.9, 0.2, r=0.008)], back='mesh_honeycomb', both=False, depth=0.06)
        cutf([[(0.56, 0.29), (0.74, 0.29), (0.74, 0.46), (0.62, 0.42)]], back='mesh_honeycomb')
        plate_z = 0.52
    elif code == 'fb08':
        label = 'DTM'
        protrude(lambda x, z: 0.015 * bump(x, z, 0, 0.3, 0.9, 0.08))
        cutf([S.rect(0, 0.36, 0.78, 0.15, r=0.02)], back='mesh_honeycomb', both=False)
        cutf([S.circle(0.64, 0.37, 0.05, 20)], depth=0.12, back='trim_black')
        plate_z = 0.52
    elif code == 'fb09':
        label = 'Widebody extreme'
        protrude(lambda x, z: 0.045 * bump(x, z, 0.66, 0.36, 0.16, 0.16) + 0.045 * bump(x, z, -0.66, 0.36, 0.16, 0.16)
                 + 0.012 * bump(x, z, 0, 0.32, 0.3, 0.06))
        cutf([[(-0.42, 0.28), (0.42, 0.28), (0.3, 0.45), (0.0, 0.40), (-0.3, 0.45)]], back='mesh_honeycomb',
             both=False, depth=0.07)
        cutf([[(0.52, 0.29), (0.76, 0.30), (0.76, 0.48), (0.5, 0.40)]], back='mesh_dark', depth=0.08)
        plate_z = 0.53
    bm.normal_update()
    bvh = bvh_of_bm(bm)

    def yf(x, z):
        y = face_y(bvh, x, z)
        return y if y is not None else 2.0

    # ---- bolt-on features (need the final surface)
    if code == 'fb00':
        for sx in (1, -1):
            extra.extend(fog_lamp(0.64 * sx, 0.36, yf(0.64 * sx, 0.36) - 0.02, r=0.028))
    elif code == 'fb01':
        for v in (0.33, 0.39):
            extra.extend(hbar(-0.44, 0.44, v, yf, h=0.012, mat='trim_gloss', inset=0.012))
    elif code == 'fb02':
        for sx in (1, -1):
            for v in (0.33, 0.37):
                extra.extend(hbar(0.46 * sx, 0.70 * sx, v, yf, h=0.01, mat='trim_gloss', inset=0.015)
                             if sx > 0 else hbar(-0.70, -0.46, v, yf, h=0.01, mat='trim_gloss', inset=0.015))
    elif code == 'fb03':
        extra.extend(hbar(-0.5, 0.5, 0.335, yf, h=0.02, mat=P, inset=0.006))
    elif code == 'fb04':
        # light bar with twin spot lamps + tow strap
        y0 = yf(0, 0.48) + 0.05
        extra.extend(mb_cyl((-0.42, y0, 0.505), (0.42, y0, 0.505), 0.012, 'metal_dark', seg=10))
        for sx in (1, -1):
            extra.extend(mb_cyl((0.25 * sx, y0 - 0.06, 0.505), (0.25 * sx, y0, 0.505), 0.01, 'metal_dark', seg=8))
            extra.extend(mb_lathe([(0.0, -0.06), (0.07, -0.05), (0.085, 0.0), (0.088, 0.012), (0.075, 0.016)],
                                  'trim_black', seg=24, axis='y', center=(0.22 * sx, y0 + 0.02, 0.56)))
            extra.extend(mb_lathe([(0.075, 0.016), (0.05, 0.026), (0.0, 0.03)], 'lens_clear', seg=24, axis='y',
                                  center=(0.22 * sx, y0 + 0.02, 0.56)))
            extra.extend(mb_cyl((0.22 * sx, y0 + 0.02, 0.56), (0.22 * sx, y0 + 0.03, 0.56), 0.05, 'lamp_led', seg=16))
        extra.extend(mb_box((0.33, yf(0.33, 0.3) + 0.004, 0.27), (0.04, 0.012, 0.07), 'caliper'))
    elif code == 'fb05':
        for sx in (1, -1):
            for (z, L_, a) in ((0.42, 0.13, 10), (0.34, 0.1, 6)):
                c = canard(1, z, ctx, bvh, length=L_, angle=a)
                extra.extend(c if sx > 0 else c.mirrored_x())
    elif code == 'fb06':
        for v in (0.315, 0.335, 0.355):
            extra.extend(hbar(-0.33, 0.33, v, yf, h=0.006, mat='trim_chrome', inset=0.004))
        for sx in (1, -1):
            extra.extend(fog_lamp(0.6 * sx, 0.335, yf(0.6 * sx, 0.335) - 0.02, round_=False, w=0.14, h=0.05))
    elif code == 'fb07':
        for sx in (1, -1):
            extra.extend(mb_box((0.79 * sx, yf(0.76 * sx, 0.36) - 0.06, 0.36), (0.008, 0.12, 0.16), 'carbon'))
    elif code == 'fb08':
        extra.extend(hbar(-0.39, 0.39, 0.36, yf, h=0.016, mat=P, inset=0.01))
        for sx in (1, -1):
            c = canard(1, 0.45, ctx, bvh, length=0.09, angle=8)
            extra.extend(c if sx > 0 else c.mirrored_x())
    elif code == 'fb09':
        for sx in (1, -1):
            for (z, L_, a) in ((0.47, 0.16, 12), (0.4, 0.13, 8), (0.33, 0.1, 4)):
                c = canard(1, z, ctx, bvh, length=L_, angle=a)
                extra.extend(c if sx > 0 else c.mirrored_x())
            for v in (0.34, 0.39, 0.44):
                extra.extend(hbar(0.55, 0.74, v, yf, h=0.008, mat='carbon', inset=0.02) if sx > 0 else
                             hbar(-0.74, -0.55, v, yf, h=0.008, mat='carbon', inset=0.02))
    plate_y = yf(0, plate_z) + 0.009
    return bm, extra, label, (0, plate_y, plate_z)


def bvh_of_bm(bm):
    from mathutils.bvhtree import BVHTree
    return BVHTree.FromBMesh(bm)


FB_CODES = ['fb%02d' % i for i in range(10)]


# ---------------------------------------------------------------- splitters
def splitter_outline(ctx, n=41):
    """Lower front outline of the stock bumper: list of (x, y) at the bottom edge height."""
    bvh = ctx['fb_bvh']
    pts = []
    z = ctx['fb_lip_z']
    for i in range(n):
        x = lerp(-0.82, 0.82, i / (n - 1))
        y = face_y(bvh, x, z + 0.012)
        if y is None:
            continue
        pts.append((x, y))
    return pts


def plate_from_outline(out, z, ext_fn, thick, mat, back=-0.12, u0=-1, u1=1, under=None, rows=7):
    """Plate: rear edge `back` m behind the outline, front edge pushed by ext_fn(x). The top surface
    conforms to the bumper underside (under(x, y) -> z) so it never cuts into the bumper."""
    o = MB()
    pts = [p for p in out if u0 <= p[0] <= u1]

    def zt(x, y):
        zz = z
        if under is not None:
            zu = under(x, y)
            if zu is not None:
                zz = min(z, zu - 0.0015)
        return zz
    T, Bt = [], []
    for (x, y) in pts:
        e = ext_fn(x)
        tr, br = [], []
        for k in range(rows + 1):
            bk = back(x) if callable(back) else back
            yy = lerp(y + bk, y + e, k / rows)
            zz = zt(x, yy)
            tr.append(o.add_v((x, yy, zz)))
            br.append(o.add_v((x, yy, zz - thick)))
        T.append(tr)
        Bt.append(br)
    n = len(pts)
    for i in range(n - 1):
        for k in range(rows):
            o.add_f((T[i][k], T[i + 1][k], T[i + 1][k + 1], T[i][k + 1]), mat)
            o.add_f((Bt[i][k + 1], Bt[i + 1][k + 1], Bt[i + 1][k], Bt[i][k]), mat)
        o.add_f((T[i][rows], T[i + 1][rows], Bt[i + 1][rows], Bt[i][rows]), mat)
        o.add_f((Bt[i][0], Bt[i + 1][0], T[i + 1][0], T[i][0]), mat)
    for i in (0, n - 1):
        for k in range(rows):
            f = (T[i][k], T[i][k + 1], Bt[i][k + 1], Bt[i][k])
            o.add_f(f if i == 0 else tuple(reversed(f)), mat)
    return o


def make_splitter(ctx, code):
    """Splitters hang from the common lower lip. Plates conform to the stock underside (unchanged on
    every bumper) and anything rising toward the bumper stays in front of / below its face."""
    out = [p for p in splitter_outline(ctx) if abs(p[0]) <= 0.74]
    z = ctx['fb_lip_z']
    bvh = ctx['fb_bvh']

    def under(x, y):
        zs = []
        for b in (bvh, ctx['body_bvh']):
            hit = b.ray_cast(Vector((x, y, -1.0)), Vector((0, 0, 1)))
            if hit[0]:
                zs.append(hit[0].z)
        return min(zs) if zs else None

    def plate(zz, ext, thick, mat, back=-0.1, u0=-1, u1=1):
        return plate_from_outline(out, zz, ext, thick, mat, back=back, u0=u0, u1=u1, under=under)

    def fy(x, zz):
        y = face_y(bvh, x, zz)
        return y if y is not None else oy(out, x)

    def strut(x, ext):
        y0 = oy(out, x)
        zs = under(x, y0 + ext * 0.6) or z
        zs = min(zs, z) - 0.002
        top = (x, fy(x, z + 0.03) + 0.014, z + 0.028)
        return mb_cyl((x, y0 + ext * 0.6, zs), top, 0.005, 'metal', seg=6)

    def fin(x, ext, h, mat):
        y0 = max([oy(out, x)] + [fy(x, z + h * k / 6) for k in range(1, 7)]) + 0.008
        return mb_extrude_poly([(y0, z - 0.004), (y0 + ext, z - 0.004), (y0 + ext * 0.8, z - 0.004 + h),
                                (y0, z - 0.004 + h * 0.4)], -0.003, 0.003, mat, plane='yz', at=x)
    P = 'paint_splitter'
    o = MB()
    label = ''

    def taper(x, e, edge=0.66):
        return e * (1 - 0.6 * smooth((abs(x) - edge) / 0.08))
    if code == 'fs00':
        label = 'Rubber lip'
        o.extend(plate(z, lambda x: taper(x, 0.025), 0.012, 'rubber', back=-0.04))
    elif code == 'fs01':
        label = 'Flat blade'
        o.extend(plate(z, lambda x: taper(x, 0.06), 0.01, P))
        for sx in (1, -1):
            o.extend(fin(0.72 * sx, 0.05, 0.02, P))
    elif code == 'fs02':
        label = 'Three piece'
        o.extend(plate(z, lambda x: 0.05, 0.01, P, u0=-0.3, u1=0.3))
        o.extend(plate(z, lambda x: taper(x, 0.065), 0.01, P, u0=0.33, u1=1))
        o.extend(plate(z, lambda x: taper(x, 0.065), 0.01, P, u0=-1, u1=-0.33))
    elif code == 'fs03':
        label = 'Strutted plate'
        o.extend(plate(z, lambda x: taper(x, 0.10), 0.012, P, back=-0.2))
        for sx in (1, -1):
            for x in (0.25, 0.55):
                o.extend(strut(x * sx, 0.1))
    elif code == 'fs04':
        label = 'Endplate wings'
        o.extend(plate(z, lambda x: taper(x, 0.07), 0.01, P))
        for sx in (1, -1):
            o.extend(fin(0.735 * sx, 0.07, 0.05, P))
    elif code == 'fs05':
        label = 'Smile lip'
        o.extend(plate(z, lambda x: 0.075 - 0.05 * (x / 0.8) ** 2, 0.012, P))
        for sx in (1, -1):
            for x in (0.2, 0.42):
                xx = x * sx
                y = oy(out, xx)
                o.extend(mb_box((xx, y + 0.04, z - 0.03), (0.006, 0.06, 0.03), P))
    elif code == 'fs06':
        label = 'Double tier'
        o.extend(plate(z, lambda x: taper(x, 0.05), 0.008, P))
        o.extend(plate(z - 0.035, lambda x: taper(x, 0.1, 0.6), 0.008, P, back=-0.08, u0=-0.7, u1=0.7))
        for sx in (1, -1):
            xx = 0.68 * sx
            y = oy(out, xx)
            o.extend(mb_box((xx, y + 0.04, z - 0.026), (0.008, 0.06, 0.034), P))
    elif code == 'fs07':
        label = 'Time attack plate'
        # deep undertray, cut back at the corners to clear the front tyres on the widest track
        o.extend(plate(z, lambda x: 0.15, 0.014, P, back=lambda x: -0.35 + max(0.0, abs(x) - 0.5) * 1.1))
        for sx in (1, -1):
            o.extend(fin(0.735 * sx, 0.15, 0.09, P))
            for xx in (0.3, 0.6):
                o.extend(strut(xx * sx, 0.15))
    elif code == 'fs08':
        label = 'Rally skid plate'
        o.extend(plate(z - 0.03, lambda x: taper(x, -0.01, 0.55), 0.006, 'metal', back=-0.24, u0=-0.6, u1=0.6))
        for x in (-0.4, -0.2, 0.0, 0.2, 0.4):
            y = oy(out, x)
            o.extend(mb_cyl((x, y - 0.1, z - 0.037), (x, y - 0.1, z - 0.041), 0.008, 'metal_dark', seg=8))
        for sx in (1, -1):
            y = oy(out, 0.55 * sx)
            o.extend(mb_box((0.55 * sx, y + 0.01, z - 0.03), (0.03, 0.02, 0.01), 'metal'))
    elif code == 'fs09':
        label = 'Blade with dive planes'
        o.extend(plate(z, lambda x: taper(x, 0.08, 0.6) + 0.02, 0.01, P))
        side = MB()
        for (zz, L_) in ((0.36, 0.09), (0.42, 0.07)):
            # dive planes mounted on the outer corner, clear of every bumper's corner surface
            x = 0.70
            y = max(fy(x, zz), fy(x, 0.34)) + 0.06
            pl = mb_extrude_poly([(0, 0.0), (L_, 0.02), (L_, 0.03), (0, 0.045)], -0.003, 0.003, P, plane='xy', at=zz)
            side.extend(pl.transformed(Matrix.Translation((x, y - 0.03, 0))))
            side.extend(mb_box((x + 0.01, y - 0.01, zz - 0.03), (0.006, 0.02, 0.06), 'trim_black'))
        o.extend(side)
        o.extend(side.mirrored_x())
    return o, label


SPLIT_CODES = ['fs%02d' % i for i in range(10)]


# ---------------------------------------------------------------- grilles
def make_grille(ctx, code):
    """Fill the nose grille aperture. Returns MB."""
    poly = ctx['grille_poly']        # (x, z) outline of the aperture
    bvh = ctx['grille_bvh']

    def yat(x, z, d=0.015):
        y = face_y(bvh, x, z)
        if y is None:
            y = ctx['grille_y']
        return y - d
    us = [p[0] for p in poly]
    vs = [p[1] for p in poly]
    u0, u1, v0, v1 = min(us), max(us), min(vs), max(vs)
    o = MB()
    label = ''
    # surround frame following the aperture
    frame_mat = 'trim_gloss'
    inner = S.shrink_poly(poly, 0.018)
    if code in ('gr00', 'gr05'):
        frame_mat = 'trim_chrome'

    def frame(mat_, w=0.012):
        f = MB()
        n = len(poly)
        outer = S.shrink_poly(poly, 0.006)   # stays clear of the headlight recesses that share the aperture edge
        a = [f.add_v((p[0], yat(p[0], p[1], -0.003), p[1])) for p in outer]
        inn = S.shrink_poly(poly, 0.006 + w)
        b = [f.add_v((p[0], yat(p[0], p[1], 0.002), p[1])) for p in inn]
        c = [f.add_v((p[0], yat(p[0], p[1], 0.03), p[1])) for p in inn]
        for i in range(n):
            i2 = (i + 1) % n
            f.add_f((a[i], a[i2], b[i2], b[i]), mat_)
            f.add_f((b[i], b[i2], c[i2], c[i]), mat_)
        return f
    o.extend(frame(frame_mat))

    def bars_h(n, h, mat_, d=0.02, depth=0.025, skip=None):
        for k in range(n):
            v = lerp(v0, v1, (k + 0.5) / n)
            for (a, b) in S.hspans(inner, v):
                if b - a < 0.01:
                    continue
                c = ((a + b) / 2, yat((a + b) / 2, v, d) - depth / 2, v)
                o.extend(mb_box(c, (b - a, depth, h), mat_, bevel=min(0.003, h / 3)))

    def bars_v(n, w, mat_, d=0.02, depth=0.025, tilt=0.0):
        for k in range(n):
            u = lerp(u0, u1, (k + 0.5) / n)
            for (a, b) in S.vspans(inner, u):
                c = (u, yat(u, (a + b) / 2, d) - depth / 2, (a + b) / 2)
                bx = mb_box((0, 0, 0), (w, depth, b - a), mat_, bevel=min(0.003, w / 3))
                M = Matrix.Translation(c) @ Matrix.Rotation(tilt, 4, 'Z')
                o.extend(bx.transformed(M))

    def cells(pitch_u, pitch_v, shape_fn, stagger=True, poly_=None):
        area = poly_ or inner
        k = 0
        v = v0 + pitch_v / 2
        row = 0
        while v < v1:
            u = u0 + pitch_u / 2 + (pitch_u / 2 if (stagger and row % 2) else 0)
            while u < u1:
                if S.inside(area, u, v):
                    o.extend(shape_fn(u, v))
                u += pitch_u
            v += pitch_v
            row += 1

    def hex_ring(u, v, r=0.016, t=0.004, mat_='trim_gloss', d=0.02):
        hr = MB()
        y = yat(u, v, d)
        outer = [(u + math.cos(math.pi / 3 * k + math.pi / 6) * r, v + math.sin(math.pi / 3 * k + math.pi / 6) * r)
                 for k in range(6)]
        innr = [(u + math.cos(math.pi / 3 * k + math.pi / 6) * (r - t), v + math.sin(math.pi / 3 * k + math.pi / 6) * (r - t))
                for k in range(6)]
        A = [hr.add_v((p[0], y, p[1])) for p in outer]
        B = [hr.add_v((p[0], y, p[1])) for p in innr]
        Bk = [hr.add_v((p[0], y - 0.012, p[1])) for p in innr]
        for i in range(6):
            i2 = (i + 1) % 6
            hr.add_f((A[i], A[i2], B[i2], B[i]), mat_)
            hr.add_f((B[i], B[i2], Bk[i2], Bk[i]), mat_)
        return hr

    def badge(u=0.0, v=None, r=0.03):
        v = (v0 + v1) / 2 if v is None else v
        y = yat(u, v, -0.006)
        b = MB()
        b.extend(mb_lathe([(r, -0.012), (r, 0.0), (r - 0.004, 0.004), (0.0, 0.006)], 'badge', seg=24, axis='y',
                          center=(u, y, v)))
        b.extend(mb_lathe([(r - 0.007, 0.0045), (r - 0.012, 0.0065), (0.0, 0.007)], 'interior_accent', seg=24,
                          axis='y', center=(u, y, v)))
        return b

    if code == 'gr00':
        label = 'Stock bars'
        bars_h(4, 0.012, 'trim_gloss')
        bars_h(1, 0.004, 'interior_accent', d=0.006, depth=0.004)
        o.extend(badge())
    elif code == 'gr01':
        label = 'Honeycomb'
        cells(0.03, 0.026, lambda u, v: hex_ring(u, v))
        o.extend(badge(0.0, None, 0.026))
    elif code == 'gr02':
        label = 'Vertical slats'
        bars_v(22, 0.008, 'trim_gloss')
    elif code == 'gr03':
        label = 'Diamond mesh'
        cells(0.034, 0.022, lambda u, v: mb_box((u, yat(u, v, 0.02), v), (0.02, 0.012, 0.012), 'trim_gloss')
              .transformed(Matrix.Translation((u, yat(u, v, 0.02), v)) @ Matrix.Rotation(math.radians(45), 4, 'Y')
                           @ Matrix.Translation((-u, -yat(u, v, 0.02), -v))), poly_=S.shrink_poly(poly, 0.032))
    elif code == 'gr04':
        label = 'Single bar'
        bars_h(1, 0.03, 'trim_gloss', d=0.01)
        bars_h(1, 0.005, 'caliper', d=0.004, depth=0.004)
        o.extend(mb_box(((u0 + u1) / 2, yat(0, (v0 + v1) / 2, 0.035), (v0 + v1) / 2), (u1 - u0 - 0.13, 0.01, v1 - v0 - 0.03),
                        'mesh_honeycomb'))
    elif code == 'gr05':
        label = 'Chrome egg crate'
        bars_h(3, 0.008, 'trim_chrome', depth=0.024)
        bars_v(12, 0.008, 'trim_chrome', depth=0.024)
    elif code == 'gr06':
        label = 'Split with divider'
        bars_h(5, 0.006, 'trim_gloss')
        o.extend(mb_box((0, yat(0, (v0 + v1) / 2, 0.0), (v0 + v1) / 2), (0.06, 0.03, v1 - v0), 'paint_fbumper',
                        bevel=0.008))
        o.extend(badge(0.0, None, 0.022))
    elif code == 'gr07':
        label = 'Punched plate'
        o.extend(mb_box((0, yat(0, (v0 + v1) / 2, 0.02), (v0 + v1) / 2), (u1 - u0 - 0.02, 0.006, v1 - v0 - 0.016),
                        'trim_satin'))
        cells(0.03, 0.026, lambda u, v: mb_cyl((u, yat(u, v, 0.0165), v), (u, yat(u, v, 0.0155), v), 0.009,
                                               'mesh_dark', seg=10))
    elif code == 'gr08':
        label = 'Angled louvres'
        bars_v(16, 0.006, 'carbon', depth=0.035, tilt=math.radians(35))
    elif code == 'gr09':
        label = 'Wire mesh'
        o.extend(mb_box((0, yat(0, (v0 + v1) / 2, 0.025), (v0 + v1) / 2), (u1 - u0 - 0.02, 0.004, v1 - v0 - 0.016),
                        'mesh_wire'))
        bars_h(1, 0.006, 'interior_accent', d=0.012, depth=0.006)
    return o, label


GRILLE_CODES = ['gr%02d' % i for i in range(10)]

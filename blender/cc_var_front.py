"""Front-end variants: 10 front bumpers, 10 splitters, 10 grilles.

Fitment rules (see blender/fit/<car>.json written by build_car.py):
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
import cc_sculpt as K
import cc_faces as FC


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
def _front_region(c):
    """Only the forward-facing nose of the bumper is sculpted; its sides by the wheels stay put."""
    return smooth((c.y - 1.84) / 0.08)


def bar_across(bvh, u0, u1, v, h, depth, mat, inset=0.0, n=18):
    """A bar running across the face at height v that follows the surface curvature (never floats)."""
    def sample(u, vv):
        p, nrm = K.front_pt(bvh, u, vv)
        if p is None:
            return None, None
        return p - Vector((0, inset, 0)), Vector((0, 1, 0))
    path = K.sample_line(sample, (u0, v), (u1, v), n)
    return K.strip(path, h / 2, depth, mat) if len(path) > 1 else MB()


def make_fb(ctx, code):
    bm = ctx['fb_stock'].copy()
    if code != 'fb00':
        K.refine(bm, 0.03)
    bm.normal_update()
    shrink_boundary(bm, 0.0022)
    bm.normal_update()
    kd = S.boundary_kd(bm)
    extra = MB()
    P = 'paint_fbumper'

    def shape(fn, falloff=0.03, low=0.25):
        reg = lambda c: _front_region(c) * smooth((c.z - low) / 0.04)
        K.sculpt(bm, fn, 'y', 1, falloff, reg, kd)

    def cutf(polys, depth=0.05, back='mesh_dark', both=True, **kw):
        ps = []
        for p in polys:
            ps.append(p)
            if both and min(u for u, v in p) > 0.01:
                ps.append(S.mirror_u(p))
        extra.extend(S.cut(bm, ps, 'y', 1, depth, 'trim_black', back, **kw))

    plate_z = 0.40
    label = ''
    pre = {}

    def snapshot():
        bm.normal_update()
        pre['bvh'] = K.bvh_bm(bm)

    if code == 'fb00':
        label = 'Cheeky grin'
        # one wide grin with upturned ends; round lamps sit like dimples above its corners
        K.refine(bm, 0.022)
        snapshot()
        cutf([FC.grin(0.66, 0.285, 0.375, 0.085, 0.05, power=2.6, tip=0.05)], depth=0.06, back='mesh_honeycomb', both=False)
        plate_z = 0.49
    elif code == 'fb01':
        label = 'Sport chevron'
        # a sharp V crease runs from the corners down to the centre; everything under it is sunk
        shape(K.total(
            K.plateau([(-0.82, 0.53), (0.0, 0.45), (0.82, 0.53), (0.82, 0.60), (0.0, 0.52), (-0.82, 0.60)], 0.022, 0.014),
            K.plateau([(-0.76, 0.27), (0.76, 0.27), (0.76, 0.49), (0.0, 0.415), (-0.76, 0.49)], -0.022, 0.016)))
        snapshot()
        cutf([S.trap(0, 0.29, 0.385, 0.62, 0.50)], back='mesh_honeycomb', both=False)
        cutf([[(0.40, 0.29), (0.72, 0.29), (0.72, 0.455), (0.62, 0.43)]], depth=0.06, back='mesh_dark')
        plate_z = 0.535
    elif code == 'fb02':
        label = 'Trident'
        # three intakes split by two raised body-colour blades that lean outwards
        shape(K.total(
            K.plateau([(-0.78, 0.265), (0.78, 0.265), (0.78, 0.47), (-0.78, 0.47)], -0.024, 0.016),
            K.mirror(K.plateau([(0.20, 0.25), (0.29, 0.25), (0.37, 0.56), (0.27, 0.56)], 0.058, 0.016))))
        snapshot()
        cutf([S.trap(0, 0.285, 0.45, 0.34, 0.26)], back='mesh_honeycomb', both=False, depth=0.07)
        cutf([[(0.34, 0.285), (0.72, 0.285), (0.72, 0.43), (0.38, 0.45)]], depth=0.07, back='mesh_honeycomb')
        plate_z = 0.52
    elif code == 'fb03':
        label = 'Air blade'
        # one huge full-width mouth with a floating body-colour blade and corner air curtains
        shape(K.total(
            K.plateau([(-0.78, 0.265), (0.78, 0.265), (0.78, 0.48), (-0.78, 0.48)], -0.03, 0.014),
            K.mirror(K.plateau([(0.73, 0.30), (0.83, 0.30), (0.83, 0.56), (0.73, 0.56)], -0.018, 0.014))))
        snapshot()
        cutf([S.rect(0, 0.37, 1.36, 0.15, r=0.03)], back='mesh_honeycomb', both=False, depth=0.07)
        cutf([S.rect(0.775, 0.43, 0.03, 0.2, r=0.012)], depth=0.08, back='trim_black')
        plate_z = 0.53
    elif code == 'fb04':
        label = 'Rally'
        # boxy: the rounded nose is pulled out to a flat slab with crisp edges
        def flat(u, v, cur):
            w = 1.0 - smooth((abs(u) - 0.56) / 0.16)
            return max(0.0, 2.085 - cur) * w
        flat.wants_current = True
        shape(flat, 0.03)
        shape(K.band(0.27, 0.335, -0.02, 0.014))
        snapshot()
        cutf([S.rect(0, 0.30, 0.56, 0.03, r=0.006)], back='mesh_dark', both=False)
        cutf([S.rect(0.5, 0.30, 0.16, 0.03, r=0.006)], back='mesh_dark')
        plate_z = 0.44
    elif code == 'fb05':
        label = 'Time attack'
        # a chin shelf jutting forward under a crisp crease, with deep side intakes
        shape(K.total(
            K.step((0.9, 0.355), (-0.9, 0.355), 0.05, 0.016),
            K.mirror(K.plateau([(0.42, 0.285), (0.80, 0.285), (0.80, 0.53), (0.50, 0.47)], -0.03, 0.015))))
        snapshot()
        cutf([S.trap(0, 0.37, 0.47, 0.70, 0.56)], back='mesh_honeycomb', both=False, depth=0.07)
        cutf([[(0.46, 0.30), (0.76, 0.30), (0.76, 0.50), (0.53, 0.455)]], back='mesh_honeycomb', depth=0.08)
        plate_z = 0.545
    elif code == 'fb06':
        label = 'Retro chrome'
        # the face is sunk back behind a big chrome bumper bar
        shape(K.band(0.27, 0.57, -0.03, 0.035))
        snapshot()
        cutf([S.rect(0, 0.30, 0.6, 0.032, r=0.006)], back='mesh_dark', both=False)
        plate_z = 0.505
    elif code == 'fb07':
        label = 'Armour plate'
        # a faceted pyramid nose with sharp diagonal creases and a hexagon mouth
        # angular armour plates sweep in from the corners above a hexagon mouth
        shape(K.total(K.mirror(K.plateau([(0.06, 0.575), (0.74, 0.585), (0.74, 0.50), (0.30, 0.445)], 0.026, 0.014)),
                      K.mirror(K.plateau([(0.52, 0.27), (0.80, 0.27), (0.80, 0.47)], -0.035, 0.015))))
        snapshot()
        cutf([S.hexagon(0, 0.33, 0.78, 0.10)], back='mesh_honeycomb', both=False, depth=0.06)
        cutf([[(0.57, 0.285), (0.77, 0.285), (0.77, 0.46)]], back='mesh_honeycomb', depth=0.06)
        plate_z = 0.50
    elif code == 'fb08':
        label = 'DTM big mouth'
        # a raised lip rings one big rounded mouth, with round brake ducts in the corners
        shape(K.total(
            K.plateau(S.rect(0, 0.38, 1.18, 0.25, r=0.06), 0.028, 0.016),
            K.plateau(S.rect(0, 0.38, 1.06, 0.17, r=0.05), -0.04, 0.015)))
        snapshot()
        cutf([S.rect(0, 0.38, 1.0, 0.13, r=0.045)], back='mesh_honeycomb', both=False, depth=0.07)
        cutf([S.circle(0.71, 0.40, 0.045, 24)], depth=0.12, back='trim_black')
        plate_z = 0.555
    elif code == 'fb09':
        label = 'Widebody fangs'
        # fangs: the corners stab forward as angular teeth around a snarling mouth
        shape(K.total(
            K.mirror(K.plateau([(0.50, 0.53), (0.79, 0.55), (0.79, 0.27), (0.68, 0.27)], 0.042, 0.02)),
            K.plateau([(-0.6, 0.265), (0.6, 0.265), (0.6, 0.49), (-0.6, 0.49)], -0.02, 0.015)))
        snapshot()
        cutf([[(-0.46, 0.285), (0.46, 0.285), (0.40, 0.45), (0.13, 0.385), (-0.13, 0.385), (-0.40, 0.45)]],
             back='mesh_honeycomb', both=False, depth=0.07)
        cutf([[(0.55, 0.30), (0.70, 0.30), (0.74, 0.47)]], back='mesh_dark', depth=0.08)
        plate_z = 0.53
    bm.normal_update()
    bvh = bvh_of_bm(bm)
    bpre = pre.get('bvh', bvh)

    def yf(x, z):
        y = face_y(bvh, x, z)
        return y if y is not None else 2.0

    # ---- bolt-on features (need the final surface)
    if code == 'fb00':
        for sx in (1, -1):
            extra.extend(fog_lamp(0.585 * sx, 0.372, yf(0.585 * sx, 0.372) - 0.03, r=0.026))
        extra.extend(bar_across(bpre, -0.50, 0.50, 0.337, 0.008, 0.012, 'trim_red', inset=0.016, n=24))
    elif code == 'fb01':
        extra.extend(bar_across(bpre, -0.30, 0.30, 0.337, 0.012, 0.012, 'trim_gloss', inset=0.012))
    elif code == 'fb02':
        for sx in (1, -1):
            extra.extend(fog_lamp(0.55 * sx, 0.40, yf(0.55 * sx, 0.40) - 0.045, round_=False, w=0.11, h=0.026))
    elif code == 'fb03':
        extra.extend(bar_across(bpre, -0.62, 0.62, 0.37, 0.034, 0.02, P, inset=0.012, n=24))
    elif code == 'fb04':
        # steel bash bar, light bar with twin spot lamps, tow strap
        y0 = yf(0, 0.48) + 0.05
        extra.extend(mb_cyl((-0.42, y0, 0.505), (0.42, y0, 0.505), 0.012, 'metal_dark', seg=10))
        for sx in (1, -1):
            extra.extend(mb_cyl((0.25 * sx, y0 - 0.06, 0.505), (0.25 * sx, y0, 0.505), 0.01, 'metal_dark', seg=8))
            extra.extend(mb_lathe([(0.0, -0.06), (0.07, -0.05), (0.085, 0.0), (0.088, 0.012), (0.075, 0.016)],
                                  'trim_black', seg=24, axis='y', center=(0.22 * sx, y0 + 0.02, 0.56)))
            extra.extend(mb_lathe([(0.075, 0.016), (0.05, 0.026), (0.0, 0.03)], 'lens_clear', seg=24, axis='y',
                                  center=(0.22 * sx, y0 + 0.02, 0.56)))
            extra.extend(mb_cyl((0.22 * sx, y0 + 0.02, 0.56), (0.22 * sx, y0 + 0.03, 0.56), 0.05, 'lamp_led', seg=16))
        extra.extend(mb_box((0.33, yf(0.33, 0.37) + 0.004, 0.37), (0.04, 0.012, 0.07), 'caliper'))
        # lower bash plate across the slab
        extra.extend(bar_across(bvh, -0.5, 0.5, 0.355, 0.03, 0.006, 'metal'))
    elif code == 'fb05':
        for sx in (1, -1):
            for (z, L_, a) in ((0.46, 0.13, 10), (0.38, 0.1, 6)):
                c = canard(1, z, ctx, bvh, length=L_, angle=a)
                extra.extend(c if sx > 0 else c.mirrored_x())
    elif code == 'fb06':
        # chrome bar with rubber insert and overriders
        bar = bar_across(bpre, -0.80, 0.80, 0.405, 0.075, 0.05, 'trim_chrome', inset=-0.004, n=32)
        extra.extend(bar)
        extra.extend(bar_across(bpre, -0.78, 0.78, 0.405, 0.022, 0.056, 'rubber', inset=-0.004, n=32))
        for sx in (1, -1):
            x = 0.26 * sx
            y = yf(x, 0.405) + 0.05
            extra.extend(mb_box((x, y + 0.015, 0.40), (0.05, 0.04, 0.13), 'trim_chrome', bevel=0.015))
            extra.extend(fog_lamp(0.6 * sx, 0.315, yf(0.6 * sx, 0.315) - 0.02, r=0.032))
    elif code == 'fb07':
        for sx in (1, -1):
            for k in range(3):
                x = (0.62 + k * 0.045) * sx
                extra.extend(mb_box((x, yf(x, 0.36) - 0.03, 0.36), (0.006, 0.06, 0.10), 'carbon'))
    elif code == 'fb08':
        extra.extend(bar_across(bpre, -0.46, 0.46, 0.38, 0.022, 0.02, P, inset=0.03))
        for sx in (1, -1):
            c = canard(1, 0.50, ctx, bvh, length=0.09, angle=8)
            extra.extend(c if sx > 0 else c.mirrored_x())
    elif code == 'fb09':
        for sx in (1, -1):
            for (z, L_, a) in ((0.47, 0.16, 12), (0.4, 0.13, 8), (0.33, 0.1, 4)):
                c = canard(1, z, ctx, bvh, length=L_, angle=a)
                extra.extend(c if sx > 0 else c.mirrored_x())
    # number plate: sits just proud of the most forward point under it, on a black plinth if needed
    ys = [yf(x, z) for x in (-0.26, -0.13, 0.0, 0.13, 0.26) for z in (plate_z - 0.05, plate_z, plate_z + 0.05)]
    plate_y = max(ys) + 0.009
    extra.extend(K.flat_backing(lambda x, z: K.front_pt(bvh, x, z), -0.25, 0.25, plate_z - 0.05, plate_z + 0.05,
                                plate_y - 0.007))
    ctx.setdefault('fb_env', []).append(bvh)
    eb = K.bvh_mb(extra)
    if eb is not None:
        ctx['fb_env'].append(eb)
    return bm, extra, label, (0, plate_y, plate_z)


def bvh_of_bm(bm):
    from mathutils.bvhtree import BVHTree
    return BVHTree.FromBMesh(bm)


FB_CODES = ['fb%02d' % i for i in range(10)]


# ---------------------------------------------------------------- splitters
# the shared splitters are drawn for the hatch and refitted to other noses by x scale and z offset
from cc_spec import C as _C
CHIN_ENV = getattr(_C, 'CHIN_ENV', False)
KX = getattr(_C, 'SPLIT_KX', 1.0)
DZ = getattr(_C, 'SPLIT_DZ', 0.0)
GAP = getattr(_C, 'SPLIT_GAP', 0.0015)       # clearance under the bumper's underside

def splitter_outline(ctx, n=41):
    """Lower front outline of the stock bumper: list of (x, y) at the bottom edge height."""
    bvh = ctx['fb_bvh']
    pts = []
    z = ctx['fb_lip_z']
    for i in range(n):
        x = lerp(-0.82 * KX, 0.82 * KX, i / (n - 1))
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
                zz = min(z, zu - GAP)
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
    out = [p for p in splitter_outline(ctx) if abs(p[0]) <= 0.74 * KX]
    z = ctx['fb_lip_z']
    bvh = ctx['fb_bvh']

    def under(x, y):
        zs = []
        for b in [bvh, ctx['body_bvh']] + (ctx.get('fb_env', []) if CHIN_ENV else []):
            hit = b.ray_cast(Vector((x, y, -1.0)), Vector((0, 0, 1)))
            if hit[0]:
                zs.append(hit[0].z)
        return min(zs) if zs else None

    def plate(zz, ext, thick, mat, back=-0.1, u0=-1, u1=1):
        return plate_from_outline(out, zz, ext, thick, mat, back=back, u0=u0, u1=u1, under=under)

    env = ctx.get('fb_env') or [bvh]

    def fy(x, zz):
        # most forward surface of ANY front bumper (and its bolt-ons) at this point
        ys = [face_y(b, x, zz) for b in env]
        ys = [y for y in ys if y is not None]
        return max(ys) if ys else oy(out, x)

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
    xe = max(p[0] for p in out)          # the plate's outer end (right side)

    def plate_top(x, y):
        # across the endplate's whole thickness
        zs = [under(xx, y) for xx in (x - 0.003, x, x + 0.004)]
        zs = [q for q in zs if q is not None]
        return min([z] + [q - GAP for q in zs])

    def clear_top(x, y, zmax, margin=0.007):
        # highest point above the plate at (x, y) that stays in front of every front bumper
        zz = plate_top(x, y)
        step = 0.002
        while zz + step <= zmax and y > fy(x, zz + step) + margin and y > fy(x + 0.004, zz + step) + margin:
            zz += step
        return zz

    def endplate_end(e, back, h, thick=0.01, y_front=None, sweep=True):
        # a vertical endplate capping the plate's right end: as deep as the plate, sitting on it, its
        # top sweeping up towards the front only where it is clear of every bumper
        x = xe
        y0 = oy(out, x)
        yb = y0 + (back(x) if callable(back) else back) + 0.012
        yf = max(y0 + e, y_front or -9) + 0.006
        n = 30
        bot, top, clr = [], [], []
        for k in range(n + 1):
            y = lerp(yb, yf, k / n)
            zp = plate_top(x, y)
            u = k / n
            want = zp + h * ((0.3 + 0.7 * smooth(u * 1.15)) if sweep else 1.0)
            clr.append((zp, min(want, clear_top(x, y, want))))
            bot.append((y, zp - thick - 0.012))
        # the edge between two samples must clear the bumper at both, so each takes the lower
        for k in range(n + 1):
            zp, c = clr[k]
            if k:
                c = min(c, clr[k - 1][1])
            if k < n:
                c = min(c, clr[k + 1][1])
            top.append((lerp(yb, yf, k / n), max(zp, c)))
        # round the top front corner a little
        y_, z_ = top[-1]
        top[-1] = (y_, max(bot[-1][1] + 0.02, min(z_, top[-2][1]) - h * 0.2))
        poly = bot + list(reversed(top))
        return mb_extrude_poly(poly, -0.003, 0.004, P, plane='yz', at=x), (yb, yf, top)

    def endplates(e, back, h, **kw):
        side, info = endplate_end(e, back, h, **kw)
        return side, info

    def taper(x, e, edge=0.66):
        return e * (1 - 0.6 * smooth((abs(x) - edge * KX) / 0.08))
    if code == 'fs00':
        label = 'Rubber lip'
        o.extend(plate(z, lambda x: taper(x, 0.025), 0.012, 'rubber', back=-0.04))
    elif code == 'fs01':
        label = 'Flat blade'
        o.extend(plate(z, lambda x: taper(x, 0.06, 0.74), 0.01, P))
        ep, _ = endplates(taper(xe, 0.06, 0.74), -0.1, 0.022)
        o.extend(ep); o.extend(ep.mirrored_x())
    elif code == 'fs02':
        label = 'Three piece'
        o.extend(plate(z, lambda x: 0.05, 0.01, P, u0=-0.3 * KX, u1=0.3 * KX))
        o.extend(plate(z, lambda x: taper(x, 0.065), 0.01, P, u0=0.33 * KX, u1=1))
        o.extend(plate(z, lambda x: taper(x, 0.065), 0.01, P, u0=-1, u1=-0.33 * KX))
    elif code == 'fs03':
        label = 'Strutted plate'
        o.extend(plate(z, lambda x: taper(x, 0.10), 0.012, P, back=-0.2))
        for sx in (1, -1):
            for x in (0.25, 0.55):
                o.extend(strut(x * KX * sx, 0.1))
    elif code == 'fs04':
        label = 'Endplate wings'
        o.extend(plate(z, lambda x: 0.07, 0.01, P))
        ep, _ = endplates(0.07, -0.1, 0.06)
        o.extend(ep); o.extend(ep.mirrored_x())
    elif code == 'fs05':
        label = 'Smile lip'
        o.extend(plate(z, lambda x: 0.075 - 0.05 * (x / (0.8 * KX)) ** 2, 0.012, P))
        for sx in (1, -1):
            for x in (0.2, 0.42):
                xx = x * KX * sx
                y = oy(out, xx)
                o.extend(mb_box((xx, y + 0.04, z - 0.03), (0.006, 0.06, 0.03), P))
    elif code == 'fs06':
        label = 'Double tier'
        o.extend(plate(z, lambda x: taper(x, 0.05), 0.008, P))
        o.extend(plate(z - 0.035, lambda x: taper(x, 0.1, 0.6), 0.008, P, back=-0.08, u0=-0.7 * KX, u1=0.7 * KX))
        for sx in (1, -1):
            xx = 0.68 * KX * sx
            y = oy(out, xx)
            o.extend(mb_box((xx, y + 0.04, z - 0.026), (0.008, 0.06, 0.034), P))
    elif code == 'fs07':
        label = 'Time attack plate'
        # deep undertray, cut back at the corners to clear the front tyres on the widest track
        bk = lambda x: -getattr(_C, 'SPLIT_BACK', 0.35) + max(0.0, abs(x) - 0.5 * KX) * 1.1
        o.extend(plate(z, lambda x: 0.15, 0.014, P, back=bk))
        ep, _ = endplates(0.15, bk, 0.10, thick=0.014)
        o.extend(ep); o.extend(ep.mirrored_x())
        for sx in (1, -1):
            for xx in (0.3, 0.6):
                o.extend(strut(xx * KX * sx, 0.15))
    elif code == 'fs08':
        label = 'Rally skid plate'
        o.extend(plate(z - 0.03, lambda x: taper(x, -0.01, 0.55), 0.006, 'metal', back=-0.24, u0=-0.6 * KX, u1=0.6 * KX))
        for x in (-0.4 * KX, -0.2 * KX, 0.0, 0.2 * KX, 0.4 * KX):
            y = oy(out, x)
            o.extend(mb_cyl((x, y - 0.1, z - 0.037), (x, y - 0.1, z - 0.041), 0.008, 'metal_dark', seg=8))
        for sx in (1, -1):
            y = oy(out, 0.55 * KX * sx)
            o.extend(mb_box((0.55 * KX * sx, y + 0.01, z - 0.03), (0.03, 0.02, 0.01), 'metal'))
    elif code == 'fs09':
        label = 'Blade with dive planes'
        # two dive planes on each corner, carried by an endplate on the end of the blade: they stand
        # ahead of every bumper's corner, so they are always visibly mounted
        planes = ((0.032, 0.075, 0.068, 9), (0.066, 0.058, 0.056, 6))     # (height above plate, span, chord, dive deg)
        y0 = oy(out, xe)
        yq = []
        for (dz, L_, ch, _) in planes:
            zz = z + dz
            yq.append(max(fy(xe + L_ * t, zz + d) for t in (0.0, 0.25, 0.5, 0.75, 1.0) for d in (-0.012, 0.0, 0.012)) + 0.012)
        yfront = max(q + p[2] for q, p in zip(yq, planes))
        e_end = max(0.1, yfront - y0)
        ext = lambda x: 0.1 + (e_end - 0.1) * smooth((abs(x) - 0.5 * KX) / (0.2 * KX))
        o.extend(plate(z, ext, 0.01, P))
        side, _ = endplates(e_end, -0.1, planes[-1][0] + 0.03, y_front=yfront, sweep=False)
        for (dz, L_, ch, ang), yb in zip(planes, yq):
            zz = z + dz
            x0 = xe + 0.003
            pl = mb_extrude_poly([(x0, yb), (x0 + L_, yb + ch * 0.45), (x0 + L_, yb + ch * 0.9), (x0, yb + ch)],
                                 -0.0028, 0.0028, P, plane='xy', at=zz)
            yc = yb + ch * 0.5
            side.extend(pl.transformed(Matrix.Translation((0, yc, zz)) @ Matrix.Rotation(math.radians(-ang), 4, 'X')
                                       @ Matrix.Translation((0, -yc, -zz))))
        o.extend(side)
        o.extend(side.mirrored_x())
    return o, label


SPLIT_CODES = ['fs%02d' % i for i in range(10)]


# ---------------------------------------------------------------- grilles
def _bm_to_mb(bm, mat):
    o = MB()
    idx = {}
    for v in bm.verts:
        idx[v] = o.add_v(v.co.copy())
    for f in bm.faces:
        o.add_f(tuple(idx[v] for v in f.verts), mat)
    return o


def grille_tools(ctx, o):
    """Grille-building helpers bound to the output MB `o` (shared by every car's grilles)."""
    poly = ctx['grille_poly']        # (x, z) outline of the aperture
    bvh = ctx['grille_bvh']

    def yat(x, z, d=0.015):
        y = face_y(bvh, x, z)
        if y is None:
            y = ctx['grille_y']
        return y - d
    us = [p[0] for p in poly]
    vs = [p[1] for p in poly]
    U0, U1, V0, V1 = min(us), max(us), min(vs), max(vs)
    VC = (V0 + V1) / 2

    def frame(outline, mat_, w=0.012, out=0.006):
        f = MB()
        n = len(outline)
        outer = S.shrink_poly(outline, out)
        a = [f.add_v((p[0], yat(p[0], p[1], -0.003), p[1])) for p in outer]
        inn = S.shrink_poly(outline, out + w)
        b = [f.add_v((p[0], yat(p[0], p[1], 0.002), p[1])) for p in inn]
        c = [f.add_v((p[0], yat(p[0], p[1], 0.03), p[1])) for p in inn]
        for i in range(n):
            i2 = (i + 1) % n
            f.add_f((a[i], a[i2], b[i2], b[i]), mat_)
            f.add_f((b[i], b[i2], c[i2], c[i]), mat_)
        return f

    def nose(mat_, openings, fn=None, depth=0.032, back='mesh_dark', gap=0.005):
        """Shaped nose panel with the given openings (polys in x, z)."""
        bm = ctx['grille_bm'].copy()
        K.refine(bm, 0.014)
        bm.normal_update()
        shrink_boundary(bm, gap)
        bm.normal_update()
        kd = S.boundary_kd(bm)
        if fn is not None:
            K.sculpt(bm, fn, 'y', 1, 0.015, None, kd, adapt=0.008)
        walls = S.cut(bm, openings, 'y', 1, depth, 'trim_black', back)
        bm.normal_update()
        o.extend(_bm_to_mb(bm, mat_))
        o.extend(walls)

    def bars_h(area, n, h, mat_, d=0.02, depth=0.025):
        a_v = [p[1] for p in area]
        v0, v1 = min(a_v), max(a_v)
        for k in range(n):
            v = lerp(v0, v1, (k + 0.5) / n)
            for (a, b) in S.hspans(area, v):
                if b - a < 0.01:
                    continue
                c = ((a + b) / 2, yat((a + b) / 2, v, d) - depth / 2, v)
                o.extend(mb_box(c, (b - a, depth, h), mat_, bevel=min(0.003, h / 3)))

    def bars_v(area, n, w, mat_, d=0.02, depth=0.025, tilt=0.0):
        a_u = [p[0] for p in area]
        u0, u1 = min(a_u), max(a_u)
        for k in range(n):
            u = lerp(u0, u1, (k + 0.5) / n)
            for (a, b) in S.vspans(area, u):
                if b - a < 0.01:
                    continue
                c = (u, yat(u, (a + b) / 2, d) - depth / 2, (a + b) / 2)
                bx = mb_box((0, 0, 0), (w, depth, b - a), mat_, bevel=min(0.003, w / 3))
                o.extend(bx.transformed(Matrix.Translation(c) @ Matrix.Rotation(tilt, 4, 'Z')))

    def cells(area, pitch_u, pitch_v, shape_fn, stagger=True):
        a_u = [p[0] for p in area]
        a_v = [p[1] for p in area]
        u0, u1, v0, v1 = min(a_u), max(a_u), min(a_v), max(a_v)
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

    def badge(u=0.0, v=None, r=0.03, d=-0.006):
        v = VC if v is None else v
        y = yat(u, v, d)
        b = MB()
        b.extend(mb_lathe([(r, -0.012), (r, 0.0), (r - 0.004, 0.004), (0.0, 0.006)], 'badge', seg=24, axis='y',
                          center=(u, y, v)))
        b.extend(mb_lathe([(r - 0.007, 0.0045), (r - 0.012, 0.0065), (0.0, 0.007)], 'interior_accent', seg=24,
                          axis='y', center=(u, y, v)))
        return b

    def punched(area, pu, pv, r, d=0.012, mat_='trim_satin'):
        """Punched plate: rows of square tiles, each with a real round hole, centred in every row of the
        area and following the surface; row ends are closed with plain plate."""
        def samp(u, v):
            p, n = K.front_pt(bvh, u, v)
            if p is None:
                return None, None
            return p - Vector((0, d, 0)), n
        a_v = [p[1] for p in area]
        v0, v1 = min(a_v), max(a_v)
        nrows = int((v1 - v0) / pv)
        vstart = (v0 + v1) / 2 - nrows * pv / 2
        for row in range(nrows):
            vc = vstart + (row + 0.5) * pv
            sp_lo = S.hspans(area, vc - pv / 2 + 1e-4)
            sp_hi = S.hspans(area, vc + pv / 2 - 1e-4)
            if not sp_lo or not sp_hi:
                continue
            a = max(sp_lo[0][0], sp_hi[0][0])
            b = min(sp_lo[0][1], sp_hi[0][1])
            n = int((b - a) / pu) - (row % 2)
            if n < 1:
                continue
            ustart = (a + b) / 2 - n * pu / 2
            for k in range(n):
                o.extend(K._punched_cell(samp, ustart + (k + 0.5) * pu, vc, pu, pv, r, 0.0, mat_, 'mesh_dark', 12))
            for (e0, e1) in ((a, ustart), (ustart + n * pu, b)):
                if e1 - e0 > 0.002:
                    o.extend(K.surface_plate(samp, S.rect((e0 + e1) / 2, vc, e1 - e0, pv), 0.0, mat_, res=0.006))
        # dark back plate behind the holes
        o.extend(K.surface_plate(lambda u, v: (lambda p, n: (p - Vector((0, d + 0.012, 0)), n) if p is not None
                                               else (None, None))(*K.front_pt(bvh, u, v)),
                                 area, 0.0, 'mesh_dark', res=0.02))

    from types import SimpleNamespace
    return SimpleNamespace(poly=poly, bvh=bvh, U0=U0, U1=U1, V0=V0, V1=V1, VC=VC, yat=yat, frame=frame, nose=nose, bars_h=bars_h, bars_v=bars_v, cells=cells, hex_ring=hex_ring, badge=badge, punched=punched)


def make_grille(ctx, code):
    """Nose grille. Stock fills the whole aperture; the others fit a shaped nose panel (a copy of the
    aperture's own surface, so it sits flush with the body and keeps the seam) with a differently
    shaped opening, and fill that opening with an insert."""
    o = MB()
    label = ''
    g = grille_tools(ctx, o)
    poly, bvh, U0, U1, V0, V1, VC = g.poly, g.bvh, g.U0, g.U1, g.V0, g.V1, g.VC
    yat, frame, nose, bars_h, bars_v, cells, hex_ring, badge, punched = g.yat, g.frame, g.nose, g.bars_h, g.bars_v, g.cells, g.hex_ring, g.badge, g.punched
    full = S.shrink_poly(poly, 0.018)
    if code == 'gr00':
        label = 'Pinstripe'
        # gloss slats running into the lamp masks, a red pinstripe top and bottom, the badge to one side
        o.extend(frame(poly, 'trim_gloss', w=0.006, out=0.001))
        bars_h(S.shrink_poly(poly, 0.006), 6, 0.011, 'trim_gloss', d=0.012)
        for (v, x1) in ((0.634, 0.402), (0.768, 0.402)):
            path = K.sample_line(lambda u, w: (lambda p, n: (p + Vector(n) * 0.0006, n) if p is not None else (None, None))(*K.front_pt(bvh, u, w)),
                                 (-x1, v), (x1, v), 26)
            o.extend(K.strip(path, 0.0032, 0.003, 'trim_red'))
        o.extend(badge(-0.24, None, 0.026, d=-0.004))
    elif code == 'gr01':
        label = 'Hex badge'
        # one big hexagon mouth in a gloss-black nose
        hx = S.hexagon(0, VC, 0.62, 0.14)
        nose('trim_gloss', [hx])
        cells(S.shrink_poly(hx, 0.008), 0.03, 0.026, lambda u, v: hex_ring(u, v))
        o.extend(badge(0.0, None, 0.026, d=0.0))
    elif code == 'gr02':
        label = 'Twin kidneys'
        # two tall rounded kidneys split by a body-colour nose
        kid = S.rect(0.12, VC, 0.17, 0.13, r=0.035)
        nose('paint_fbumper', [kid, S.mirror_u(kid)],
             fn=K.ridge((0.0, V0), (0.0, V1), 0.008, 0.05))
        for k_ in (kid, S.mirror_u(kid)):
            bars_v(S.shrink_poly(k_, 0.006), 7, 0.007, 'trim_chrome', d=0.012)
    elif code == 'gr03':
        label = 'Shield'
        # a shield that narrows to the bumper, in a body-colour nose
        sh = [(-0.37, 0.768), (0.37, 0.768), (0.30, 0.69), (0.12, 0.632), (-0.12, 0.632), (-0.30, 0.69)]
        nose('paint_fbumper', [sh])
        cells(S.shrink_poly(sh, 0.01), 0.034, 0.022,
              lambda u, v: mb_box((u, yat(u, v, 0.02), v), (0.02, 0.012, 0.012), 'trim_gloss')
              .transformed(Matrix.Translation((u, yat(u, v, 0.02), v)) @ Matrix.Rotation(math.radians(45), 4, 'Y')
                           @ Matrix.Translation((-u, -yat(u, v, 0.02), -v))))
        o.extend(badge(0.0, 0.73, 0.022, d=0.004))
    elif code == 'gr04':
        label = 'LED slot'
        # closed, smooth body-colour nose with a thin light bar and a low slot
        top = S.rect(0, 0.748, 0.74, 0.016, r=0.006)
        low = S.rect(0, 0.648, 0.5, 0.022, r=0.008)
        nose('paint_fbumper', [top, low], depth=0.02)
        o.extend(mb_box((0, yat(0, 0.748, 0.008), 0.748), (0.72, 0.006, 0.008), 'lamp_led', bevel=0.002))
        bars_h(S.shrink_poly(low, 0.003), 1, 0.012, 'mesh_honeycomb', d=0.012, depth=0.004)
    elif code == 'gr05':
        label = 'Retro egg crate'
        er = S.rect(0, VC, 0.74, 0.12, r=0.05)
        nose('paint_fbumper', [er])
        o.extend(frame(er, 'trim_chrome', w=0.01, out=-0.004))
        ar = S.shrink_poly(er, 0.012)
        bars_h(ar, 3, 0.008, 'trim_chrome', depth=0.024)
        bars_v(ar, 12, 0.008, 'trim_chrome', depth=0.024)
    elif code == 'gr06':
        label = 'Twin port'
        pr = S.rect(0.21, VC, 0.31, 0.12, r=0.02)
        nose('trim_gloss', [pr, S.mirror_u(pr)])
        for p_ in (pr, S.mirror_u(pr)):
            bars_h(S.shrink_poly(p_, 0.006), 5, 0.006, 'trim_satin', d=0.014)
        o.extend(badge(0.0, None, 0.022, d=0.0))
    elif code == 'gr07':
        label = 'Punched plate'
        o.extend(frame(poly, 'trim_gloss'))
        punched(S.rect(0, 0.698, 0.77, 0.132, r=0.03), 0.03, 0.026, 0.0095)
    elif code == 'gr08':
        label = 'Snarl'
        # an angular, downturned snarl under a sharp brow
        sn = [(-0.355, 0.758), (0.355, 0.758), (0.30, 0.64), (0.10, 0.672), (-0.10, 0.672), (-0.30, 0.64)]
        nose('paint_fbumper', [sn], fn=K.step((-0.9, 0.772), (0.9, 0.772), 0.008, 0.006))
        bars_v(S.shrink_poly(sn, 0.008), 16, 0.006, 'carbon', depth=0.03, tilt=math.radians(35))
    elif code == 'gr09':
        label = 'Rally lamps'
        o.extend(frame(poly, 'trim_gloss'))
        o.extend(mb_box((0, yat(0, VC, 0.025), VC), (U1 - U0 - 0.02, 0.004, V1 - V0 - 0.016), 'mesh_wire'))
        for sx in (1, -1):
            x = 0.22 * sx
            y = yat(x, VC, 0.0)
            o.extend(mb_lathe([(0.0, -0.03), (0.05, -0.025), (0.06, 0.0), (0.062, 0.01), (0.052, 0.014)],
                              'trim_black', seg=24, axis='y', center=(x, y, VC)))
            o.extend(mb_lathe([(0.052, 0.014), (0.035, 0.022), (0.0, 0.025)], 'lens_clear', seg=24, axis='y',
                              center=(x, y, VC)))
            o.extend(mb_cyl((x, y + 0.006, VC), (x, y + 0.016, VC), 0.034, 'lamp_led', seg=16))
            o.extend(mb_box((x, y - 0.035, VC), (0.02, 0.02, 0.02), 'metal_dark'))
    return o, label


GRILLE_CODES = ['gr%02d' % i for i in range(10)]

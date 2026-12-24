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
from cc_spec import C as _S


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


def corner_line(bvh, z, step=0.008):
    """The bumper's plan outline at height z round its right front corner, as (point, outward normal)
    pairs from the middle of the nose to the side. Its convex hull, so intakes and creases are bridged."""
    c = Vector((0.30, _S.NOSE_BASE_Y - 0.20, z))
    pts = []
    for d in range(-40, 116, 2):
        a = math.radians(d)
        o = Vector((math.sin(a), math.cos(a), 0))
        h = bvh.ray_cast(c + o * 2.5, -o)[0]
        if h is not None and (h - c).dot(o) > 0.05:
            pts.append((h.x, h.y))
    hull = []
    for p in pts:                                      # clockwise from the nose: keep right turns only
        while len(hull) > 1 and ((hull[-1][0] - hull[-2][0]) * (p[1] - hull[-2][1]) - (hull[-1][1] - hull[-2][1]) * (p[0] - hull[-2][0])) >= 0:
            hull.pop()
        hull.append(p)
    line = []
    for a, b in zip(hull, hull[1:]):
        k = max(1, int(math.dist(a, b) / step))
        line += [Vector((lerp(a[0], b[0], i / k), lerp(a[1], b[1], i / k), z)) for i in range(k)]
    line.append(Vector((*hull[-1], z)))
    for _ in range(3):
        line = line[:1] + [(p + q * 2 + r) / 4 for p, q, r in zip(line, line[1:], line[2:])] + line[-1:]
    out = []
    for i, p in enumerate(line):
        t = (line[min(i + 3, len(line) - 1)] - line[max(i - 3, 0)]).normalized()
        out.append((p, Vector((-t.y, t.x, 0))))
    return out


def canard(xs, z, ctx, bvh, length=0.11, chord=None, angle=12, thick=0.005, mat='carbon'):
    """A dive plane that wraps the right front corner: its root follows the bumper's own curve, it grows out
    of the nose to its full width and climbs towards the wheel, with its outer edge curled up a little.
    (`length` sets its width, `angle` how steeply it climbs; the caller mirrors it.)"""
    o = MB()
    span = 0.020 + length * 0.42
    chord = chord or 0.13 + length * 0.75
    rise = chord * math.tan(math.radians(angle * 1.2 + 2))
    lo, hi = corner_line(bvh, z - rise / 2), corner_line(bvh, z + rise / 2)
    y_end = _S.WHEELBASE_F + _S.ARCH_R + 0.105         # clear of the widest arch kit

    def walk(line):
        """(point, normal) at distance 0..chord along the corner"""
        # start where the nose has turned about 30 degrees towards the side
        i0 = next((i for i, (_, n) in enumerate(line) if n.x > 0.5), len(line) // 2)
        d, acc = [0.0], 0.0
        for a, b in zip(line, line[1:]):
            acc += (b[0] - a[0]).length
            d.append(acc)
        end = next((d[i] for i in range(len(line) - 1, 0, -1) if line[i][0].y > y_end), d[-1])
        s0 = min(d[i0], end - chord)

        def at(s):
            s = max(0.0, s0 + s)
            i = next((i for i in range(len(d) - 1) if d[i + 1] >= s), len(d) - 2)
            t = (s - d[i]) / max(1e-6, d[i + 1] - d[i])
            return line[i][0].lerp(line[i + 1][0], t), line[i][1].lerp(line[i + 1][1], t).normalized()
        return at
    A, B = walk(lo), walk(hi)
    n, m = 20, 5
    top, bot = [], []
    for i in range(n + 1):
        t = i / n
        (p, u), (q, w) = A(t * chord), B(t * chord)
        p, nn = p.lerp(q, t), u.lerp(w, t).normalized()
        wide = span * (0.10 + 0.90 * smooth(t / 0.55)) * (1 - 0.10 * smooth((t - 0.86) / 0.14))
        r0, r1 = [], []
        for j in range(m + 1):
            v = j / m
            c = p + nn * lerp(-0.012, wide, v) + Vector((0, 0, 0.16 * wide * v ** 3))
            r0.append(o.add_v(c + Vector((0, 0, thick / 2))))
            r1.append(o.add_v(c - Vector((0, 0, thick / 2 * (1 - 0.4 * v)))))
        top.append(r0)
        bot.append(r1)
    for i in range(n):
        for j in range(m):
            o.add_f((top[i][j], top[i + 1][j], top[i + 1][j + 1], top[i][j + 1])[::-1], mat)
            o.add_f((bot[i][j], bot[i + 1][j], bot[i + 1][j + 1], bot[i][j + 1]), mat)
        for j, flip in ((0, False), (m, True)):
            q = (top[i][j], top[i + 1][j], bot[i + 1][j], bot[i][j])
            o.add_f(q[::-1] if flip else q, mat)
    for i, flip in ((0, True), (n, False)):
        for j in range(m):
            q = (top[i][j], top[i][j + 1], bot[i][j + 1], bot[i][j])
            o.add_f(q[::-1] if flip else q, mat)
    return o


def fins(us, v0, v1, yfun, depth, thick=0.008, mat='trim_black'):
    o = MB()
    for u in us:
        yf = yfun(u, (v0 + v1) / 2)
        o.extend(mb_box((u, yf - depth / 2, (v0 + v1) / 2), (thick, depth, v1 - v0), mat))
    return o


def slot_blades(pre, us, v0, v1, depth, inset=0.012, thick=0.007, mat='carbon'):
    """Upright blades inside an opening: their front edges run just under the bumper's own (uncut) surface."""
    o = MB()
    for u in us:
        vs = [lerp(v0, v1, i / 6) for i in range(7)]
        front = [(face_y(pre, u, v), v) for v in vs]
        if any(y is None for y, _ in front):
            continue
        front = [(y - inset, v) for y, v in front]
        y1 = min(y for y, _ in front) - depth
        o.extend(mb_extrude_poly(front + [(y1, v1), (y1, v0)], -thick / 2, thick / 2, mat, plane='yz', at=u))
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
        shape(flat, 0.075)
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
        y0, xl, zl = yf(0.375, 0.48) + 0.05, 0.375, 0.485
        for sx in (1, -1):
            extra.extend(mb_box((xl * sx, y0 - 0.030, zl - 0.062), (0.045, 0.075, 0.020), 'metal_dark', bevel=0.004))
            extra.extend(mb_lathe([(0.0, -0.06), (0.07, -0.05), (0.085, 0.0), (0.088, 0.012), (0.075, 0.016)],
                                  'trim_black', seg=24, axis='y', center=(xl * sx, y0 + 0.02, zl)))
            extra.extend(mb_lathe([(0.075, 0.016), (0.05, 0.026), (0.0, 0.03)], 'lens_clear', seg=24, axis='y',
                                  center=(xl * sx, y0 + 0.02, zl)))
            extra.extend(mb_cyl((xl * sx, y0 + 0.02, zl), (xl * sx, y0 + 0.03, zl), 0.05, 'lamp_led', seg=16))
        extra.extend(mb_box((0.30, yf(0.30, 0.355) + 0.008, 0.335), (0.04, 0.012, 0.075), 'caliper'))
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

SIDE_END = _S.WHEELBASE_F + _S.ARCH_R + 0.105      # the plate runs round the corner to here, clear of every arch kit


def splitter_line(ctx, n=44):
    """The bumper's bottom edge from the middle of the nose, round the right corner and back along its
    side: evenly spaced (point, outward normal), points on the plan at the lip's height."""
    z = ctx['fb_lip_z']
    bvh = ctx['fb_bvh']
    pts = []
    for x in [0.33 * i / 11 for i in range(11)]:
        y = face_y(bvh, x, z + 0.012)
        if y is not None:
            pts.append(Vector((x, y, z)))
    line = [p for p, _ in corner_line(bvh, z + 0.012) if p.x > 0.33 and p.y > SIDE_END - 0.01]
    pts += [Vector((p.x, p.y, z)) for p in line]
    d = [0.0]
    for a, b in zip(pts, pts[1:]):
        d.append(d[-1] + (b - a).length)
    out = []
    for i in range(n + 1):
        s = d[-1] * i / n
        k = next((k for k in range(len(d) - 1) if d[k + 1] >= s - 1e-9), len(d) - 2)
        out.append(pts[k].lerp(pts[k + 1], (s - d[k]) / max(1e-6, d[k + 1] - d[k])))
    for _ in range(4):
        out = out[:1] + [(p + q * 2 + r) / 4 for p, q, r in zip(out, out[1:], out[2:])] + out[-1:]
    res = []
    for i, p in enumerate(out):
        if i == 0:
            nn = Vector((0, 1, 0))
        else:
            t = (out[min(i + 1, n)] - out[i - 1]).normalized()
            nn = Vector((-t.y, t.x, 0))
        res.append((p, nn))
    return res


def make_splitter(ctx, code):
    """Splitters follow the bumper's bottom edge all the way round the front corners and back towards the
    wheels. They hang below the stock underside (the same on every bumper); anything standing up from the
    plate stays clear of every bumper and of what is bolted to it."""
    right = splitter_line(ctx)
    n = len(right) - 1
    line = [(Vector((-p.x, p.y, p.z)), Vector((-m.x, m.y, 0))) for p, m in reversed(right[1:])] + right
    ts = [i / n - 1 for i in range(2 * n + 1)]          # -1 at the left end, 0 at the nose, 1 at the right end
    z = ctx['fb_lip_z']
    bvh = ctx['fb_bvh']
    env = ctx.get('fb_env') or [bvh]
    P = 'paint_splitter'
    corner = max(ts[n:], key=lambda t: right[round(t * n)][1].dot(Vector((0.7071, 0.7071, 0))))    # where it turns

    def under(x, y):
        zs = []
        for b in [bvh, ctx['body_bvh']] + (ctx.get('fb_env', []) if CHIN_ENV else []):
            hit = b.ray_cast(Vector((x, y, -1.0)), Vector((0, 0, 1)))
            if hit[0]:
                zs.append(hit[0].z)
        return min(zs) if zs else None

    def roof(q):
        """The lowest metal over q, whichever bumper is fitted."""
        zs = [h.z for b in env + [bvh, ctx['body_bvh']] for h in [b.ray_cast(Vector((q.x, q.y, -1.0)), Vector((0, 0, 1)))[0]] if h is not None]
        return min(zs) if zs else z

    def at(t):
        """Point and normal of the outline at t, by interpolation"""
        f = min(max((t + 1) * n, 0.0), 2 * n - 1e-6)
        i = int(f)
        return line[i][0].lerp(line[i + 1][0], f - i), line[i][1].lerp(line[i + 1][1], f - i).normalized()

    def deck(back, ext):
        """The plate's height at each step: just under the lowest metal above it, in one smooth sweep."""
        zs = []
        for t, (p, m) in zip(ts, line):
            low = z
            for k in range(9):
                q = p + m * lerp(-back(t), ext(t), k / 8)
                u = under(q.x, q.y)
                if u is not None:
                    low = min(low, u - GAP)
            zs.append(low)
        for w in (2, 2):
            low = [min(zs[max(0, i - w):i + w + 1]) for i in range(len(zs))]
            zs = [min(a, sum(low[max(0, i - w):i + w + 1]) / len(low[max(0, i - w):i + w + 1])) for i, a in enumerate(zs)]
        return zs

    def plate(ext, thick, mat, back=0.09, t0=-1.0, t1=1.0, drop=0.0, lift=0.0, rows=5, web=True):
        """ext(t): how far it stands out. lift: how far its outer edge curls up. Returns mesh and deck heights."""
        o = MB()
        bk = back if callable(back) else (lambda t: back)
        zs = deck(bk, ext)
        steps = [t0] + [t for t in ts if t0 + 1e-6 < t < t1 - 1e-6] + [t1]
        T, B = [], []
        for t in steps:
            p, m = at(t)
            f = min(max((t + 1) * n, 0.0), 2 * n - 1e-6)
            zz = lerp(zs[int(f)], zs[int(f) + 1], f - int(f)) - drop
            r0, r1 = [], []
            for k in range(rows + 1):
                s = k / rows
                q = p + m * lerp(-bk(t), ext(t), s)
                h = lift * (abs(t) ** 2) * smooth((s - 0.72) / 0.28)
                edge = 0.35 * thick if k == rows else 0.0         # a slim leading edge
                r0.append(o.add_v((q.x, q.y, zz + h - edge)))
                r1.append(o.add_v((q.x, q.y, zz + h - thick + edge)))
            T.append(r0)
            B.append(r1)
        for i in range(len(steps) - 1):
            for k in range(rows):
                o.add_f((T[i][k], T[i + 1][k], T[i + 1][k + 1], T[i][k + 1]), mat)
                o.add_f((B[i][k + 1], B[i + 1][k + 1], B[i + 1][k], B[i][k]), mat)
            o.add_f((T[i][rows], T[i + 1][rows], B[i + 1][rows], B[i][rows]), mat)
            o.add_f((B[i][0], B[i + 1][0], T[i + 1][0], T[i][0]), mat)
        for i in (0, -1):
            for k in range(rows):
                q = (T[i][k], T[i][k + 1], B[i][k + 1], B[i][k])
                o.add_f(q if i == 0 else q[::-1], mat)
        if web:                                       # a mounting strip closes the gap up to the bumper, set back in its shadow
            foot, head = [], []
            for t in steps:
                p, m = at(t)
                f = min(max((t + 1) * n, 0.0), 2 * n - 1e-6)
                q = p - m * min(bk(t) * 0.6, 0.020)
                foot.append((q, m, lerp(zs[int(f)], zs[int(f) + 1], f - int(f)) - 0.002))
                head.append(roof(q))
            low = [min(head[max(0, i - 1):i + 2]) for i in range(len(head))]
            rows_ = [[o.add_v((a.x, a.y, zz)) if k < 2 else o.add_v((a.x, a.y, max(zz + 0.001, h - 0.0015)))
                      for k, a in enumerate((q - m * 0.004, q, q, q - m * 0.004))] for (q, m, zz), h in zip(foot, low)]
            for r0, r1 in zip(rows_, rows_[1:]):
                for j in range(4):
                    o.add_f((r0[j], r1[j], r1[(j + 1) % 4], r0[(j + 1) % 4]), 'rubber')
            o.add_f(tuple(rows_[0]), 'rubber')
            o.add_f(tuple(reversed(rows_[-1])), 'rubber')
        return o, zs

    def ends(e_front, e_side, e_tip=None, tip=0.08):
        """Full depth across the nose, easing round the corner to e_side, and to e_tip right at the end."""
        e_tip = e_side if e_tip is None else e_tip
        return lambda t: lerp(lerp(e_front, e_side, smooth((abs(t) - corner + 0.12) / 0.24)), e_tip, smooth((abs(t) - 1 + tip) / tip))

    def ceiling(q, z0, top):
        """The highest anything may stand at q, below every bumper and what is bolted to it."""
        for b in env + [ctx['body_bvh']]:
            for dx, dy in ((0, 0), (0.004, 0), (-0.004, 0), (0, 0.006), (0, -0.006)):
                h = b.ray_cast(Vector((q.x + dx, q.y + dy, z0 + 0.001)), Vector((0, 0, 1)), 0.4)[0]
                if h is not None:
                    top = min(top, h.z - 0.008)
        return top

    def fence(ext, zs, h, t0, inset=0.004, thick=0.006, mat=P, drop=0.012):
        """An endplate standing on the plate's outer edge, from just round the corner to its end: its top rises
        in one sweep and its back edge leans. Returns the mesh and a sampler of its outer face."""
        o = MB()
        steps = [lerp(t0, 1.0, i / 22) for i in range(23)]
        raw = []
        for t in steps:
            p, m = at(t)
            f = min((t + 1) * n, 2 * n - 1e-6)
            zz = lerp(zs[int(f)], zs[int(f) + 1], f - int(f))
            q = p + m * (ext(t) - inset)
            u = (t - t0) / (1 - t0)
            want = zz + h * smooth(u / 0.62)
            raw.append((q, m, zz, max(zz + 0.001, ceiling(q, zz, want))))
        tops = [r[3] for r in raw]
        low = [min(tops[max(0, i - 2):i + 3]) for i in range(len(tops))]
        tops = [min(a, sum(low[max(0, i - 2):i + 3]) / len(low[max(0, i - 2):i + 3])) for i, a in enumerate(tops)]
        rows = []
        for (q, m, zz, _), t_ in zip(raw, tops):
            a, b = q - m * thick / 2, q + m * thick / 2
            rows.append([o.add_v((a.x, a.y, zz - drop)), o.add_v((b.x, b.y, zz - drop)), o.add_v((b.x, b.y, t_ - 0.0015)), o.add_v((q.x, q.y, t_)), o.add_v((a.x, a.y, t_ - 0.0015))])
        for r0, r1 in zip(rows, rows[1:]):
            for j in range(5):
                q = (j + 1) % 5
                o.add_f((r0[j], r1[j], r1[q], r0[q]), mat)
        o.add_f(tuple(rows[0]), mat)
        o.add_f(tuple(reversed(rows[-1])), mat)

        def face(u):
            f = min(max(u, 0.0), 1.0) * 22
            i = min(int(f), 21)
            g = f - i
            return raw[i][0].lerp(raw[i + 1][0], g) + raw[i][1] * thick / 2, raw[i][1], lerp(raw[i][2], raw[i + 1][2], g), lerp(tops[i], tops[i + 1], g)
        return o, face

    def both(o, side):
        o.extend(side)
        o.extend(side.mirrored_x())

    def strut(t, ext, zs, up=0.062):
        """A turnbuckle from the plate to the face of the bumper."""
        o = MB()
        p, m = at(t)
        zz = zs[round((t + 1) * n)]
        a = p + m * ext(t) * 0.72
        def metal(h):
            ys = [face_y(b, p.x + dx, h + dz) for b in env for dx in (-0.009, 0.0, 0.009) for dz in (-0.006, 0.0, 0.007, 0.014)]
            return max([y for y in ys if y is not None] or [p.y])
        # clear of every chin and shelf on the way up: stand it off, and if the plate has no room left, shorten it
        for _ in range(8):
            top = Vector((p.x, metal(z + up) + 0.006, z + up))
            foot = Vector((a.x, max(a.y, top.y + 0.012), zz + 0.001))
            off = max(metal(lerp(foot.z, top.z, k / 24)) + 0.013 - lerp(foot.y, top.y, k / 24) for k in range(22))
            if off > 0:
                foot.y += off
                top.y += off
            if foot.y < p.y + ext(t) * 0.95 or up < 0.03:
                break
            up -= 0.006
        if foot.y > p.y + ext(t) * 0.95:
            return o                                  # a shelf in the way on some bumper: no strut here
        a = foot
        o.extend(mb_cyl(a, top, 0.0042, 'metal', seg=10))
        o.extend(mb_cyl(a.lerp(top, 0.30), a.lerp(top, 0.70), 0.0072, 'metal_dark', seg=6))
        o.extend(mb_cyl(a, a + Vector((0, 0, 0.006)), 0.009, 'metal_dark', seg=10))
        return o
    o = MB()
    if code == 'fs00':
        label = 'Rubber lip'
        m, _ = plate(ends(0.022, 0.016, 0.004), 0.012, 'rubber', back=0.03)
        o.extend(m)
    elif code == 'fs01':
        label = 'Flat blade'
        m, _ = plate(ends(0.060, 0.034, 0.006, 0.16), 0.010, P)
        o.extend(m)
    elif code == 'fs02':
        label = 'Three piece'
        for t0, t1, e in ((-0.36, 0.36, lambda t: 0.050), (0.39, 1.0, ends(0.068, 0.044, 0.010, 0.14)), (-1.0, -0.39, ends(0.068, 0.044, 0.010, 0.14))):
            m, _ = plate(e, 0.010, P, t0=t0, t1=t1)
            o.extend(m)
    elif code == 'fs03':
        label = 'Strutted plate'
        ext = ends(0.10, 0.052, 0.012, 0.14)
        m, zs = plate(ext, 0.012, P, back=0.14)
        o.extend(m)
        for x in (0.22, 0.50):
            both(o, strut(min((t for t in ts if t > 0), key=lambda t: abs(at(t)[0].x - x * KX)), ext, zs))
    elif code == 'fs04':
        label = 'Endplate wings'
        ext = ends(0.070, 0.058)
        m, zs = plate(ext, 0.010, P)
        o.extend(m)
        f, _ = fence(ext, zs, 0.070, corner - 0.06)
        both(o, f)
    elif code == 'fs05':
        label = 'Smile lip'
        m, _ = plate(ends(0.066, 0.050, 0.010, 0.14), 0.011, P, lift=0.034, rows=9)
        o.extend(m)
    elif code == 'fs06':
        label = 'Double tier'
        m, zs = plate(ends(0.050, 0.030, 0.006, 0.14), 0.008, P)
        o.extend(m)
        e2 = lambda t: ends(0.088, 0.060, 0.012, 0.14)(t)
        m, _ = plate(e2, 0.008, P, drop=0.030, web=False)
        o.extend(m)
        for t in (0.16, 0.44, 0.72):                   # short posts between the two, set back from the edge
            t = min(ts, key=lambda q: abs(q - t))
            p, mm = at(t)
            zz = zs[round((t + 1) * n)]
            q = p + mm * 0.022
            both(o, mb_cyl((q.x, q.y, zz - 0.031), (q.x, q.y, zz - 0.007), 0.007, 'metal_dark', seg=12))
    elif code == 'fs07':
        label = 'Time attack plate'
        # a deep undertray, cut back round the corners to clear the front tyres on the widest track
        ext = ends(0.145, 0.085)
        deep = getattr(_C, 'SPLIT_BACK', 0.35)
        m, zs = plate(ext, 0.014, P, back=lambda t: max(0.05, deep - max(0.0, at(t)[0].x if t > 0 else -at(t)[0].x, 0.5 * KX) * 1.1 + 0.55 * KX))
        o.extend(m)
        f, _ = fence(ext, zs, 0.105, corner - 0.10, thick=0.008)
        both(o, f)
        for x in (0.28, 0.56):
            both(o, strut(min((t for t in ts if t > 0), key=lambda t: abs(at(t)[0].x - x * KX)), ext, zs, up=0.072))
    elif code == 'fs08':
        label = 'Rally skid plate'
        out = lambda x: at(min((t for t in ts if t >= 0), key=lambda t: abs(at(t)[0].x - abs(x))))[0].y
        lim = max(t for t in ts if at(t)[0].x <= 0.62 * KX)
        m, zs = plate(lambda t: -0.012, 0.006, 'metal', back=0.24, t0=-lim, t1=lim, drop=0.012, web=False)
        o.extend(m)
        for x in (-0.4 * KX, -0.2 * KX, 0.0, 0.2 * KX, 0.4 * KX):
            t = min(ts, key=lambda q: abs(at(q)[0].x - x))
            for d in (0.05, 0.20):
                o.extend(mb_cyl((x, out(x) - d, zs[round((t + 1) * n)] - 0.0175), (x, out(x) - d, zs[round((t + 1) * n)] - 0.0225), 0.009, 'metal_dark', seg=12))
    elif code == 'fs09':
        label = 'Blade with dive planes'
        # an endplate at each corner carries two dive planes that reach out past the wheel's line
        ext = ends(0.090, 0.050)
        m, zs = plate(ext, 0.010, P)
        o.extend(m)
        side, face = fence(ext, zs, 0.092, corner - 0.08)
        for v, u0, u1, wide in ((0.36, 0.30, 0.98, 0.050), (0.88, 0.46, 0.98, 0.040)):
            rows = []
            for i in range(15):
                k = i / 14
                p, mm, zz, zt = face(lerp(u0, u1, k))
                top = min(zt - 0.004, zz + 0.092 * v)
                h = max(zz + 0.012, top) + 0.010 * (k - 1)
                w = wide * (0.06 + 0.94 * smooth(k / 0.6))
                q = p + mm * w
                p = p - mm * 0.003
                rows.append([side.add_v((p.x, p.y, h + 0.0022)), side.add_v((q.x, q.y, h + 0.0022 + w * 0.10)), side.add_v((q.x, q.y, h - 0.0012 + w * 0.10)), side.add_v((p.x, p.y, h - 0.0022))])
            for r0, r1 in zip(rows, rows[1:]):
                for j in range(4):
                    q = (j + 1) % 4
                    side.add_f((r0[j], r1[j], r1[q], r0[q]), P)
            side.add_f(tuple(rows[0]), P)
            side.add_f(tuple(reversed(rows[-1])), P)
        both(o, side)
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

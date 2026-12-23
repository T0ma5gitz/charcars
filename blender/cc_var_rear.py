"""Rear-end variants: 10 rear bumpers, 10 exhaust systems, 10 spoilers.

Fitment rules:
- Every rear bumper keeps its body interface fixed and opens the same lower exhaust zone
  (|x| <= 0.62, z <= 0.37), so every exhaust fits every bumper. Diffuser fins only sit at
  x = +-0.22, +-0.30 and +-0.62, which no exhaust uses.
- Exhaust tips end on the common tip plane (y = rear_tip_y) and connect to the fixed silencer.
- Spoilers mount on the tailgate behind the hinge line so the boot still opens.
"""
import math
from mathutils import Vector, Matrix
import cc_shape as S
from cc_lib import MB, mb_box, mb_cyl, mb_lathe, mb_tube, mb_extrude_poly, lerp, smooth
from cc_details import face_y, top_z
from cc_body import shrink_boundary
from cc_var_front import bvh_of_bm, bump
import cc_sculpt as K

from cc_spec import C as _C
EX_DY = getattr(_C, 'EX_DY', 0.0)       # refit of the shared exhaust kit to other tails
EX_DZ = getattr(_C, 'EX_DZ', 0.0)
ZONE_X = getattr(_C, 'EX_ZONE_X', 0.62)
ZONE_Z = 0.37 + EX_DZ
ZONE_Y = -1.80 + EX_DY + getattr(_C, 'EX_ZONE_DY', 0.0)
FIN_X = (0.22, 0.30)


def exhaust_zone(bm, ctx):
    """Open the common exhaust zone in a rear bumper and return the housing parts."""
    kill = []
    for f in bm.faces:
        c = f.calc_center_median()
        if abs(c.x) < ZONE_X and c.z < ZONE_Z and c.y < ZONE_Y:
            kill.append(f)
    was = {v for v in bm.verts if v.is_boundary}
    import bmesh
    bmesh.ops.delete(bm, geom=kill, context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    for v in bm.verts:
        if v.is_boundary and v not in was:
            if abs(v.co.x) > ZONE_X - 0.035 and v.co.z < ZONE_Z - 0.01:
                v.co.x = math.copysign(ZONE_X, v.co.x)
            elif v.co.z > ZONE_Z - 0.04:
                v.co.z = ZONE_Z
    bm.normal_update()
    o = MB()
    yb = ctx['rear_face_y']
    # ceiling, side walls and front wall of the exhaust tunnel
    o.extend(mb_box((0, (yb + 0.02 + ZONE_Y) / 2, ZONE_Z + 0.002), (2 * ZONE_X, abs(yb + 0.02 - ZONE_Y), 0.006), 'trim_black'))
    for sx in (1, -1):
        o.extend(mb_box((sx * (ZONE_X + 0.002), (yb + 0.02 + ZONE_Y) / 2, 0.315 + EX_DZ), (0.006, abs(yb + 0.02 - ZONE_Y), 0.11),
                        'trim_black'))
    return o


def _rear_region(c):
    """Only the rear-facing part of the bumper is sculpted; its sides by the wheels stay put."""
    return smooth((-c.y - 1.84) / 0.07) * smooth((c.z - 0.235) / 0.04)


def bar_rear(bvh, u0, u1, v, h, depth, mat, inset=0.0, n=18):
    """A bar across the rear face at height v that follows the surface (never floats)."""
    def sample(u, vv):
        p, nrm = K.front_pt(bvh, u, vv, front=False)
        if p is None:
            return None, None
        return p + Vector((0, inset, 0)), Vector((0, -1, 0))
    path = K.sample_line(sample, (u0, v), (u1, v), n)
    return K.strip(path, h / 2, depth, mat) if len(path) > 1 else MB()


def make_rb(ctx, code):
    bm = ctx['rb_stock'].copy()
    if code != 'rb00':
        K.refine(bm, 0.03)
    bm.normal_update()
    shrink_boundary(bm, 0.0022)
    bm.normal_update()
    kd = S.boundary_kd(bm)
    extra = MB()
    P = 'paint_rbumper'

    def shape(fn, falloff=0.03):
        K.sculpt(bm, fn, 'y', -1, falloff, _rear_region, kd)

    def cutr(polys, depth=0.05, back='mesh_dark', both=True):
        ps = []
        for p in polys:
            ps.append(p)
            if both and min(u for u, v in p) > 0.01:
                ps.append(S.mirror_u(p))
        extra.extend(S.cut(bm, ps, 'y', -1, depth, 'trim_black', back))

    label = ''
    if code == 'rb01':
        label = 'Sport step'
        # the lower half steps back under a crisp shelf; reflectors sit in sunk corner notches
        shape(K.total(K.step((0.9, 0.45), (-0.9, 0.45), -0.03, 0.012),
                      K.mirror(K.plateau([(0.70, 0.47), (0.77, 0.47), (0.77, 0.60), (0.70, 0.60)], -0.014, 0.01))))
    elif code == 'rb02':
        label = 'V-cut'
        # a sharp chevron: everything under a V running from the corners to the centre is sunk
        shape(K.total(
            K.plateau([(-0.84, 0.25), (0.84, 0.25), (0.84, 0.53), (0.0, 0.41), (-0.84, 0.53)], -0.03, 0.016),
            K.plateau([(-0.84, 0.545), (0.0, 0.425), (0.84, 0.545), (0.84, 0.575), (0.0, 0.455), (-0.84, 0.575)],
                      0.014, 0.012)))
        cutr([[(0.645, 0.27), (0.82, 0.27), (0.82, 0.50)]], depth=0.07, back='mesh_honeycomb')
    elif code == 'rb03':
        label = 'Rally'
        # boxy: the rounded tail is pulled out to a flat slab with crisp edges
        def flat(u, v, cur):
            w = 1.0 - smooth((abs(u) - 0.58) / 0.16)
            return max(0.0, cur - 1.975) * w
        flat.wants_current = True
        shape(flat)
        shape(K.band(0.39, 0.425, -0.018, 0.012))
    elif code == 'rb04':
        label = 'Rain light'
        # a deep central channel for an F1-style rain light, split side facets and vertical slots
        shape(K.total(
            K.plateau([(-0.075, 0.375), (0.075, 0.375), (0.075, 0.605), (-0.075, 0.605)], -0.032, 0.012),
            K.mirror(K.plateau([(0.12, 0.40), (0.60, 0.40), (0.66, 0.58), (0.12, 0.58)], 0.016, 0.014))))
        cutr([S.rect(0.70 + k * 0.035, 0.45, 0.014, 0.16, r=0.006) for k in range(3)], depth=0.06, back='mesh_dark')
    elif code == 'rb05':
        label = 'Retro chrome'
        shape(K.band(0.40, 0.585, -0.024, 0.03))
    elif code == 'rb06':
        label = 'Widebody blocks'
        # angular corner blocks stand proud, each with a big vent punched through
        shape(K.mirror(K.plateau([(0.55, 0.27), (0.85, 0.27), (0.85, 0.585), (0.62, 0.585)], 0.035, 0.016)))
        cutr([[(0.665, 0.31), (0.80, 0.31), (0.80, 0.53), (0.70, 0.53)]], depth=0.09, back='mesh_honeycomb')
    elif code == 'rb07':
        label = 'Clean light bar'
        shape(K.plateau([(-0.80, 0.455), (0.80, 0.455), (0.80, 0.505), (-0.80, 0.505)], -0.03, 0.008))
    elif code == 'rb08':
        label = 'Time attack'
        # cut-away corners expose the diffuser; a sharp ridge runs across the top
        shape(K.total(K.ridge((-0.78, 0.52), (0.78, 0.52), 0.02, 0.035),
                      K.step((0.9, 0.43), (-0.9, 0.43), -0.02, 0.014)))
        cutr([[(0.64, 0.25), (0.83, 0.25), (0.83, 0.40), (0.64, 0.46)]], depth=0.14, back='carbon')
    elif code == 'rb09':
        label = 'Armour plate'
        shape(K.total(K.mirror(K.plateau([(0.05, 0.585), (0.78, 0.59), (0.78, 0.50), (0.34, 0.455), (0.05, 0.50)],
                                         0.024, 0.014)),
                      K.mirror(K.plateau([(0.62, 0.27), (0.84, 0.27), (0.84, 0.47)], -0.03, 0.014))))
        cutr([S.hexagon(0.75, 0.40, 0.11, 0.09, r=0.004)], depth=0.06, back='mesh_honeycomb')
    else:
        label = 'Stock'
    extra.extend(exhaust_zone(bm, ctx))
    bm.normal_update()
    bvh = bvh_of_bm(bm)

    def yf(x, z):
        y = face_y(bvh, x, z, front=False)
        return y if y is not None else -1.95

    def samp(u, v):
        return K.front_pt(bvh, u, v, front=False)

    yb = ctx['rear_face_y']

    def floor(back=0.0, mat='trim_black', z0=0.205, z1=0.225):
        return mb_extrude_poly([(-ZONE_X, -1.80), (ZONE_X, -1.80), (ZONE_X, yb - back), (-ZONE_X, yb - back)],
                               z0 - 0.004, z0 + 0.004, mat, plane='xy', at=0.0)

    def diff_fins(xs, h=0.14, back=0.0, mat='trim_black', z0=0.21):
        o = MB()
        for x in xs:
            for sx in ((1, -1) if x > 0 else (1,)):
                o.extend(mb_extrude_poly([(-1.80, z0), (yb - back, z0), (yb - back, z0 + h), (-1.80, z0 + 0.03)],
                                         -0.003, 0.003, mat, plane='yz', at=x * sx))
        return o

    def reflector(x, z, w, h, mat='lens_red', both=True, lift=0.0004):
        o = MB()
        for sx in ((1, -1) if both else (1,)):
            o.extend(K.surface_plate(samp, S.rect(x * sx, z, w, h, r=min(w, h) * 0.3), 0.004, mat, res=0.008,
                                     lift=lift, side_mat='trim_black'))
        return o

    if code == 'rb00':
        extra.extend(floor(-0.03))
        extra.extend(reflector(0.70, 0.44, 0.12, 0.02))
    elif code == 'rb01':
        extra.extend(floor(0.02))
        extra.extend(diff_fins([0.30], h=0.12, back=0.03))
        extra.extend(reflector(0.735, 0.535, 0.03, 0.1))
    elif code == 'rb02':
        extra.extend(floor(0.06, 'carbon'))
        extra.extend(diff_fins([0.22, 0.30, 0.61], h=0.16, back=0.07, mat='carbon'))
        extra.extend(reflector(0.70, 0.40, 0.05, 0.014))
    elif code == 'rb03':
        extra.extend(floor(0.0, 'metal', z0=0.2))
        for sx in (1, -1):
            flap = MB()
            flap.extend(mb_box((0.80, -1.67, 0.17), (0.2, 0.008, 0.22), 'rubber', bevel=0.003))
            flap.extend(mb_box((0.80, -1.674, 0.12), (0.17, 0.004, 0.04), 'interior_accent'))
            flap.extend(mb_box((0.80, -1.67, 0.28), (0.2, 0.03, 0.02), 'metal_dark'))
            extra.extend(flap if sx > 0 else flap.mirrored_x())
        extra.extend(reflector(0.66, 0.52, 0.06, 0.06))
        # tow eye bracket on the slab
        y = yf(0.45, 0.47)
        extra.extend(mb_box((0.45, y + 0.004, 0.47), (0.05, 0.02, 0.06), 'caliper', bevel=0.004))
        extra.extend(bar_rear(bvh, -0.5, 0.5, 0.407, 0.02, 0.006, 'metal'))
    elif code == 'rb04':
        extra.extend(floor(0.03, 'carbon'))
        extra.extend(diff_fins([0.30], h=0.13, back=0.04, mat='carbon'))
        extra.extend(reflector(0.0, 0.49, 0.06, 0.15, 'trim_black', both=False))
        extra.extend(reflector(0.0, 0.49, 0.036, 0.12, 'lamp_red', both=False, lift=0.0042))
    elif code == 'rb05':
        extra.extend(floor())
        extra.extend(bar_rear(bvh, -0.80, 0.80, 0.49, 0.06, 0.045, 'trim_chrome', inset=0.004, n=32))
        extra.extend(bar_rear(bvh, -0.78, 0.78, 0.49, 0.018, 0.05, 'rubber', inset=0.004, n=32))
        for sx in (1, -1):
            x = 0.30 * sx
            y = yf(x, 0.49) - 0.045
            extra.extend(mb_box((x, y - 0.012, 0.48), (0.05, 0.035, 0.12), 'trim_chrome', bevel=0.014))
            extra.extend(K.surface_plate(samp, S.circle(0.68 * sx, 0.43, 0.03, 20), 0.005, 'lens_red', res=0.008,
                                         lift=0.0004, side_mat='trim_chrome'))
    elif code == 'rb06':
        extra.extend(floor(0.06, 'carbon'))
        extra.extend(diff_fins([0.22, 0.30, 0.61], h=0.15, back=0.07, mat='carbon'))
        extra.extend(reflector(0.73, 0.56, 0.14, 0.014))
    elif code == 'rb07':
        extra.extend(floor(0.0, 'paint_rbumper'))
        extra.extend(bar_rear(bvh, -0.77, 0.77, 0.48, 0.02, 0.008, 'lamp_red', n=32))
    elif code == 'rb08':
        extra.extend(floor(0.16, 'carbon', z0=0.2))
        extra.extend(diff_fins([0.22, 0.30, 0.61], h=0.2, back=0.17, mat='carbon', z0=0.2))
        extra.extend(reflector(0.0, 0.47, 0.06, 0.12, 'trim_black', both=False))
        extra.extend(reflector(0.0, 0.47, 0.036, 0.1, 'lamp_red', both=False, lift=0.0042))
    elif code == 'rb09':
        extra.extend(floor(0.03))
        extra.extend(diff_fins([0.30], h=0.12, back=0.03))
        extra.extend(reflector(0.70, 0.43, 0.05, 0.014))
    return bm, extra, label


RB_CODES = ['rb%02d' % i for i in range(10)]


# ---------------------------------------------------------------- exhausts
def tip(kind, x, z, size, y_end, mat='exhaust_tip', length=0.22, cut=0.0):
    """Exhaust tip pointing -Y ending at y_end. size: radius (round) or (w, h)."""
    o = MB()
    y0 = y_end + length
    if kind in ('round', 'rolled', 'slash'):
        r = size
        seg = 24
        rows = []
        prof = [(r, 0.0), (r, length - 0.01), (r + 0.004, length), (r - 0.004, length + 0.004), (r - 0.006, length - 0.02),
                (r - 0.006, 0.02)]
        if kind == 'rolled':
            prof = [(r, 0.0), (r, length - 0.03), (r + 0.01, length - 0.01), (r + 0.006, length + 0.004),
                    (r - 0.003, length), (r - 0.005, length - 0.02), (r - 0.005, 0.02)]
        for k in range(seg):
            a = 2 * math.pi * k / seg
            ring = []
            for (rr, t) in prof:
                yy = y0 - t
                if kind == 'slash' and t > length - 0.05:
                    yy -= cut * (math.sin(a) + 1) / 2 - cut
                ring.append(o.add_v((x + math.cos(a) * rr, yy, z + math.sin(a) * rr)))
            rows.append(ring)
        n = len(prof)
        for k in range(seg):
            k2 = (k + 1) % seg
            for i in range(n - 1):
                m = mat if i < n - 2 else 'exhaust_inner'
                o.add_f((rows[k][i], rows[k2][i], rows[k2][i + 1], rows[k][i + 1]), m)
        disc = [o.add_v((x + math.cos(2 * math.pi * k / seg) * (size - 0.006), y_end + 0.02,
                         z + math.sin(2 * math.pi * k / seg) * (size - 0.006))) for k in range(seg)]
        o.add_f(disc, 'exhaust_inner')
    elif kind in ('oval', 'square', 'hex'):
        w, h = size
        if kind == 'oval':
            pts = [(math.cos(2 * math.pi * k / 28) * w / 2, math.sin(2 * math.pi * k / 28) * h / 2) for k in range(28)]
        elif kind == 'hex':
            pts = [(math.cos(math.pi / 3 * k) * w / 2, math.sin(math.pi / 3 * k) * h / 2) for k in range(6)]
        else:
            pts = S.rect(0, 0, w, h, r=0.012)
        n = len(pts)
        outer0 = [o.add_v((x + u, y0, z + v)) for (u, v) in pts]
        outer1 = [o.add_v((x + u, y_end, z + v)) for (u, v) in pts]
        sc = 0.82
        inner1 = [o.add_v((x + u * sc, y_end, z + v * sc)) for (u, v) in pts]
        inner0 = [o.add_v((x + u * sc, y_end + 0.03, z + v * sc)) for (u, v) in pts]
        for i in range(n):
            i2 = (i + 1) % n
            o.add_f((outer0[i], outer0[i2], outer1[i2], outer1[i]), mat)
            o.add_f((outer1[i], outer1[i2], inner1[i2], inner1[i]), mat)
            o.add_f((inner1[i], inner1[i2], inner0[i2], inner0[i]), 'exhaust_inner')
        o.add_f(inner0, 'exhaust_inner')
    return o


def pipe_to(x, z, y_tip, length):
    """Connector from the silencer outlet to a tip."""
    o = MB()
    sx = 0.25 if x > 0.05 else (-0.25 if x < -0.05 else 0.0)
    a = Vector((sx, -1.62 + EX_DY, 0.27 + EX_DZ))
    b = Vector((x, y_tip + length + 0.01, z))
    o.extend(mb_cyl(a, b, 0.026, 'metal', seg=12))
    return o


def make_exhaust(ctx, code):
    y = ctx['rear_tip_y']
    o = MB()
    flames = []
    label = ''
    z = 0.285 + EX_DZ

    def add(kind, x, zz, size, mat='exhaust_tip', length=0.2, cut=0.0, fr=None):
        o.extend(tip(kind, x, zz, size, y, mat, length, cut))
        o.extend(pipe_to(x, zz, y, length))
        r = size if isinstance(size, float) else min(size) / 2
        flames.append(((x, y - 0.005, zz), fr or r))
    if code == 'ex00':
        label = 'Stock single'
        add('round', -0.45, z, 0.034, mat='metal')
    elif code == 'ex01':
        label = 'Twin round'
        for sx in (1, -1):
            add('round', 0.45 * sx, z, 0.043)
    elif code == 'ex02':
        label = 'Centre twin'
        for sx in (1, -1):
            add('round', 0.085 * sx, z, 0.04)
    elif code == 'ex03':
        label = 'Quad round'
        for sx in (1, -1):
            for x in (0.40, 0.50):
                add('round', x * sx, z, 0.036)
    elif code == 'ex04':
        label = 'Twin oval'
        for sx in (1, -1):
            add('oval', 0.46 * sx, z, (0.13, 0.068))
    elif code == 'ex05':
        label = 'Twin square'
        for sx in (1, -1):
            add('square', 0.46 * sx, z, (0.12, 0.06), mat='trim_gloss')
    elif code == 'ex06':
        label = 'Burnt slash-cut'
        for sx in (1, -1):
            add('slash', 0.46 * sx, z, 0.046, mat='exhaust_burnt', cut=0.04)
    elif code == 'ex07':
        label = 'Centre cannon'
        add('rolled', 0.0, z, 0.056, length=0.24)
    elif code == 'ex08':
        label = 'Stacked quad'
        for sx in (1, -1):
            for zz in (0.258 + EX_DZ, 0.318 + EX_DZ):
                add('round', 0.46 * sx, zz, 0.026, mat='exhaust_burnt')
    elif code == 'ex09':
        label = 'Centre triple hex'
        for x in (-0.075, 0.0, 0.075):
            add('hex', x, z, (0.068, 0.06), mat='trim_satin')
    return o, flames, label


EX_CODES = ['ex%02d' % i for i in range(10)]


# ---------------------------------------------------------------- spoilers
def airfoil(chord, thick, n=10, camber=0.04):
    """Closed airfoil outline in (y back, z up) with leading edge at origin, chord toward -y."""
    up, lo = [], []
    for i in range(n + 1):
        t = i / n
        tt = 1 - math.cos(t * math.pi / 2) if t < 0.5 else t
        yt = thick * (0.2969 * math.sqrt(max(tt, 0)) - 0.126 * tt - 0.3516 * tt ** 2 + 0.2843 * tt ** 3 - 0.1036 * tt ** 4) * 5
        yc = camber * chord * 4 * tt * (1 - tt)
        up.append((-tt * chord, yc + yt * chord))
        lo.append((-tt * chord, yc - yt * chord))
    return up + list(reversed(lo[1:-1]))


def wing(span, chord, y_le, z, mat='paint_spoiler', thick=0.1, aoa=8, camber=0.05):
    prof = airfoil(chord, thick, camber=camber)
    ca, sa = math.cos(math.radians(aoa)), math.sin(math.radians(aoa))
    prof = [(y * ca - zz * sa, y * sa + zz * ca) for (y, zz) in prof]   # nose up = negative aoa
    o = MB()
    n = len(prof)
    xs = [-span / 2, span / 2]
    rings = []
    for x in xs:
        rings.append([o.add_v((x, y_le + y, z + zz)) for (y, zz) in prof])
    for k in range(n):
        k2 = (k + 1) % n
        o.add_f((rings[0][k], rings[0][k2], rings[1][k2], rings[1][k]), mat)
    o.add_f(rings[0], mat)
    o.add_f(list(reversed(rings[1])), mat)
    return o


def endplate(x, poly, mat='paint_spoiler', t=0.006):
    return mb_extrude_poly(poly, -t / 2, t / 2, mat, plane='yz', at=x)


def make_spoiler(ctx, code):
    bvh = ctx['boot_bvh']

    def zt(x, y):
        # at the tailgate's outer corners a probe can miss the panel: step in until it lands (a fixed
        # fallback height there pulled the ducktail's end corners up into spikes)
        for k in range(60):
            z = top_z(bvh, x - math.copysign(0.004 * k, x), y)
            if z is not None:
                return z
        return 1.38

    o = MB()
    P = 'paint_spoiler'
    label = ''

    def roof_lip(length, drop=0.0, thick=0.035, half=0.64, y0=-1.505, kick=0.0, mat=P):
        """Sweep along x hugging the tailgate top edge."""
        lip = MB()
        n = 24
        rows = []
        for i in range(n + 1):
            x = lerp(-half, half, i / n)
            edge = smooth((half - abs(x)) / 0.07)
            z0 = zt(x, y0 - 0.005)
            L_ = length * (0.6 + 0.4 * edge)
            prof = [(y0, z0 - 0.004), (y0 - 0.03, z0 + thick * 0.55 * edge + 0.004),
                    (y0 - L_ * 0.7, z0 + thick * 0.5 * edge - drop * 0.6 + kick * 0.5),
                    (y0 - L_, z0 - drop + kick * edge + 0.004), (y0 - L_ + 0.01, z0 - drop - 0.006),
                    (y0 - L_ * 0.5, z0 - drop * 0.5 - 0.012), (y0 - 0.06, zt(x, y0 - 0.06) - 0.002)]
            rows.append([lip.add_v((x, yy, zz)) for (yy, zz) in prof])
        k = len(rows[0])
        for i in range(n):
            for j in range(k):
                j2 = (j + 1) % k
                lip.add_f((rows[i][j], rows[i + 1][j], rows[i + 1][j2], rows[i][j2]), mat)
        lip.add_f(list(reversed(rows[0])), mat)
        lip.add_f(rows[-1], mat)
        return lip

    if code == 'sp00':
        label = 'Stock lip'
        o.extend(roof_lip(0.09, drop=0.01))
    elif code == 'sp01':
        label = 'Extended roof'
        o.extend(roof_lip(0.2, drop=0.03, thick=0.045))
        for sx in (1, -1):
            o.extend(endplate(0.645 * sx, [(-1.51, zt(0.6, -1.52) - 0.01), (-1.71, zt(0.6, -1.52) - 0.05),
                                           (-1.78, zt(0.6, -1.52) - 0.24), (-1.70, zt(0.6, -1.52) - 0.18),
                                           (-1.53, zt(0.6, -1.52) - 0.03)], P, t=0.01))
    elif code == 'sp02':
        label = 'Ducktail'
        o.extend(roof_lip(0.07, drop=0.0))
        duck = MB()
        n = 20
        rows = []
        y0 = -1.83
        # as wide as the tailgate's top is at every point of the profile (its corners round off)
        hw = 0.62
        while hw > 0.4 and any(top_z(bvh, hw, yy) is None for yy in (y0 + 0.03, y0, y0 - 0.06, y0 - 0.085)):
            hw -= 0.005
        hw = min(hw - 0.01, 0.56)   # and clear of the shut line, where the flank meets the tailgate
        n = 28
        for i in range(n + 1):
            x = lerp(-hw, hw, i / n)
            # towards each end the lip both lowers and draws back, melting into the tailgate's corner
            e = smooth((hw - abs(x)) / 0.14)
            r = 0.15 + 0.85 * smooth((hw - abs(x)) / 0.18)
            z0 = zt(x, y0)
            prof = [(y0 + 0.03, zt(x, y0 + 0.03) - 0.002), (y0, z0 + 0.012 * e), (y0 - 0.07 * r, z0 + 0.05 * e + 0.003 * r),
                    (y0 - 0.085 * r, z0 + 0.046 * e), (y0 - 0.06 * r, zt(x, y0 - 0.06 * r) - 0.002)]
            rows.append([duck.add_v((x, yy, zz)) for (yy, zz) in prof])
        for i in range(n):
            for j in range(5):
                j2 = (j + 1) % 5
                duck.add_f((rows[i][j], rows[i + 1][j], rows[i + 1][j2], rows[i][j2]), P)
        duck.add_f(list(reversed(rows[0])), P)
        duck.add_f(rows[-1], P)
        o.extend(duck)
    elif code == 'sp03':
        label = 'Mid-glass wing'
        o.extend(roof_lip(0.08, drop=0.01))
        yl = -1.66
        zg = zt(0, yl - 0.08)
        o.extend(wing(1.08, 0.15, yl, zg + 0.09, thick=0.08, aoa=4))
        for sx in (1, -1):
            o.extend(mb_box((0.42 * sx, yl - 0.08, zg + 0.045), (0.012, 0.07, 0.09), 'trim_black'))
    elif code == 'sp04':
        label = 'Pedestal GT wing'
        o.extend(roof_lip(0.08, drop=0.01))
        yl = -1.62
        zw = 1.53
        o.extend(wing(1.42, 0.22, yl, zw))
        for sx in (1, -1):
            x = 0.36 * sx
            o.extend(endplate(0.71 * sx, [(yl + 0.02, zw - 0.05), (yl - 0.26, zw - 0.07), (yl - 0.27, zw + 0.06),
                                          (yl - 0.02, zw + 0.06)]))
            zb = zt(x, -1.6)
            o.extend(mb_extrude_poly([(-1.56, zb - 0.01), (-1.66, zb - 0.06), (-1.72, zw), (-1.6, zw)], -0.008, 0.008,
                                     'trim_black', plane='yz', at=x))
    elif code == 'sp05':
        label = 'Swan neck wing'
        o.extend(roof_lip(0.07, drop=0.01))
        yl = -1.64
        zw = 1.5
        o.extend(wing(1.46, 0.24, yl, zw, camber=0.06))
        for sx in (1, -1):
            x = 0.33 * sx
            zb = zt(x, -1.58)
            path = [(-1.57, zb - 0.01), (-1.60, zb + 0.08), (-1.66, zw + 0.12), (-1.72, zw + 0.14), (-1.75, zw + 0.06),
                    (-1.73, zw + 0.03), (-1.70, zw + 0.1), (-1.66, zw + 0.09), (-1.62, zb + 0.07), (-1.6, zb - 0.01)]
            o.extend(mb_extrude_poly(path, -0.008, 0.008, 'trim_black', plane='yz', at=x))
            o.extend(endplate(0.73 * sx, [(yl + 0.02, zw - 0.06), (yl - 0.28, zw - 0.06), (yl - 0.29, zw + 0.05),
                                          (yl + 0.0, zw + 0.03)]))
    elif code == 'sp06':
        label = 'Dual element'
        o.extend(roof_lip(0.08, drop=0.01))
        yl = -1.6
        zw = 1.5
        o.extend(wing(1.46, 0.2, yl, zw, aoa=6))
        o.extend(wing(1.46, 0.1, yl - 0.18, zw + 0.06, aoa=28, thick=0.09, mat='carbon'))
        for sx in (1, -1):
            o.extend(endplate(0.735 * sx, [(yl + 0.03, zw - 0.07), (yl - 0.3, zw - 0.06), (yl - 0.31, zw + 0.13),
                                           (yl - 0.05, zw + 0.06)], 'carbon'))
            x = 0.38 * sx
            zb = zt(x, -1.6)
            o.extend(mb_extrude_poly([(-1.56, zb - 0.01), (-1.66, zb - 0.06), (-1.70, zw), (-1.6, zw)], -0.008, 0.008,
                                     'trim_black', plane='yz', at=x))
    elif code == 'sp07':
        label = 'Rally roof blade'
        o.extend(roof_lip(0.30, drop=0.0, thick=0.05, kick=0.03))
        for sx in (1, -1):
            z0 = zt(0.6, -1.52)
            o.extend(endplate(0.655 * sx, [(-1.51, z0 + 0.03), (-1.82, z0 + 0.03), (-1.82, z0 - 0.12),
                                           (-1.62, z0 - 0.25), (-1.53, z0 - 0.06)], P, t=0.012))
        o.extend(mb_box((0, -1.80, zt(0, -1.6) + 0.045), (1.26, 0.006, 0.02), 'carbon'))
    elif code == 'sp08':
        label = 'Time attack'
        o.extend(roof_lip(0.08, drop=0.01))
        yl = -1.64
        zw = 1.62
        o.extend(wing(1.68, 0.3, yl, zw, aoa=10, camber=0.07, mat='carbon'))
        o.extend(mb_box((0, yl - 0.3, zw + 0.03), (1.68, 0.006, 0.03), 'paint_spoiler'))
        for sx in (1, -1):
            o.extend(endplate(0.845 * sx, [(yl + 0.06, zw - 0.14), (yl - 0.36, zw - 0.12), (yl - 0.38, zw + 0.14),
                                           (yl - 0.12, zw + 0.14), (yl + 0.04, zw + 0.02)], 'paint_spoiler', t=0.008))
            x = 0.4 * sx
            zb = zt(x, -1.6)
            o.extend(mb_extrude_poly([(-1.56, zb - 0.01), (-1.70, zb - 0.07), (-1.80, zw), (-1.62, zw)], -0.01, 0.01,
                                     'trim_black', plane='yz', at=x))
    elif code == 'sp09':
        label = 'Window louvres'
        o.extend(roof_lip(0.12, drop=0.02))
        for k in range(7):
            y = lerp(-1.56, -1.78, k / 6)
            z = zt(0, y) + 0.035
            o.extend(mb_box((0, y, z), (1.14, 0.045, 0.006), 'trim_black').transformed(
                Matrix.Translation((0, y, z)) @ Matrix.Rotation(math.radians(-30), 4, 'X') @ Matrix.Translation((0, -y, -z))))
    return o, label


SP_CODES = ['sp%02d' % i for i in range(10)]

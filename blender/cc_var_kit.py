"""Scaffolding for each car's own variant designs (var_<car>.py).

The hatch's variants (cc_var_front/rear/side) were written before there was more than one car and
keep their own code. The other cars design their front bumpers, rear bumpers, grilles, bonnets and
spoilers with the same sculpt and cut toolkit through the helpers here, which read the car spec
instead of hatch numbers. The fitment rules are the same as the hatch's:
- bumpers keep their body interface (boundary) and lower lip fixed, so every splitter fits;
- rear bumpers open the shared exhaust zone and keep diffuser fins off the exhaust tip positions;
- bonnets keep their outline and hinge; spoilers sit on the boot lid and open with it.
"""
import math
from mathutils import Vector, Matrix
import cc_shape as S
import cc_sculpt as K
from cc_lib import MB, mb_box, mb_cyl, mb_lathe, mb_extrude_poly, lerp, smooth
from cc_details import face_y, top_z
from cc_body import shrink_boundary
from cc_var_front import bvh_of_bm, bar_across, fog_lamp, canard, grille_tools
from cc_var_rear import exhaust_zone, bar_rear, wing, endplate, ZONE_X, ZONE_Z, ZONE_Y
from cc_var_side import scoop, blade_louvres
from cc_spec import C

# exhaust tips use |x| in [0.045, 0.125] and [0.364, 0.536]; diffuser fins must avoid those
FIN_FREE = (0.18, 0.22, 0.26, 0.30, 0.58)


class Panel:
    """A variant panel being shaped: a refined copy of the stock panel with sculpt and cut helpers."""

    def __init__(self, stock, code, axis, sign, region=None, refine=0.03, min_dot=0.04):
        bm = stock.copy()
        if not code.endswith('00'):
            K.refine(bm, refine)
        bm.normal_update()
        shrink_boundary(bm, 0.0022)
        bm.normal_update()
        self.bm, self.kd, self.axis, self.sign, self.region = bm, S.boundary_kd(bm), axis, sign, region
        self.extra = MB()
        self.pre = None
        self.bvh = None
        self.min_dot = min_dot

    def shape(self, fn, falloff=0.03):
        K.sculpt(self.bm, fn, self.axis, self.sign, falloff, self.region, self.kd)

    def snapshot(self):
        self.bm.normal_update()
        self.pre = bvh_of_bm(self.bm)

    def cut(self, polys, depth=0.05, back='mesh_dark', both=True, wall='trim_black'):
        ps = []
        for p in polys:
            ps.append(p)
            if both and min(u for u, v in p) > 0.01:
                ps.append(S.mirror_u(p))
        self.extra.extend(S.cut(self.bm, ps, self.axis, self.sign, depth, wall, back, min_dot=self.min_dot))

    def done(self):
        self.bm.normal_update()
        self.bvh = bvh_of_bm(self.bm)
        if self.pre is None:
            self.pre = self.bvh
        return self.bvh

    def add(self, mb):
        self.extra.extend(mb)

    def mirrored(self, mb):
        """Add mb (built for the right side) and its mirror."""
        self.extra.extend(mb)
        self.extra.extend(mb.mirrored_x())


# ---------------------------------------------------------------- front bumpers
def front_panel(ctx, code):
    low = C.FB_LOW_Z

    def reg(c):
        return smooth((c.y - C.FB_FACE_Y) / 0.08) * smooth((c.z - low) / 0.04)
    return Panel(ctx['fb_stock'], code, 'y', 1, reg)


def front_finish(ctx, P, plate_z, plate_w=0.25):
    """Number plate on a black plinth just proud of the face, and the envelope the splitters avoid."""
    bvh = P.bvh

    def yf(x, z):
        y = face_y(bvh, x, z)
        return y if y is not None else C.NOSE_Y
    ys = [yf(x, z) for x in (-plate_w - 0.01, -0.13, 0.0, 0.13, plate_w + 0.01)
          for z in (plate_z - 0.05, plate_z, plate_z + 0.05)]
    plate_y = max(ys) + 0.009
    P.add(K.flat_backing(lambda x, z: K.front_pt(bvh, x, z), -plate_w, plate_w, plate_z - 0.05, plate_z + 0.05,
                         plate_y - 0.007))
    ctx.setdefault('fb_env', []).append(bvh)
    eb = K.bvh_mb(P.extra)
    if eb is not None:
        ctx['fb_env'].append(eb)
    return (0, plate_y, plate_z)


def yfront(bvh, x, z):
    y = face_y(bvh, x, z)
    return y if y is not None else C.NOSE_Y


def lamp_pod(x, z, y, r=0.05, mat='trim_black'):
    """Round driving lamp in a short pod, facing forward, front at y."""
    o = MB()
    o.extend(mb_lathe([(0.0, -0.05), (r * 0.8, -0.045), (r, -0.01), (r + 0.003, 0.004), (r - 0.006, 0.008)],
                      mat, seg=24, axis='y', center=(x, y - 0.008, z)))
    o.extend(mb_lathe([(r - 0.006, 0.008), (r * 0.6, 0.016), (0.0, 0.019)], 'lens_clear', seg=24, axis='y',
                      center=(x, y - 0.008, z)))
    o.extend(mb_cyl((x, y - 0.004, z), (x, y + 0.004, z), r * 0.62, 'lamp_led', seg=16))
    return o


def tow_hook(x, z, y, front=True, mat='caliper'):
    d = 1 if front else -1
    o = MB()
    o.extend(mb_box((x, y - 0.02 * d, z), (0.03, 0.05, 0.03), 'metal_dark'))
    ring = MB()
    seg = 16
    for i in range(seg):
        a0 = 2 * math.pi * i / seg
        a1 = 2 * math.pi * (i + 1) / seg
        p0 = (x, y + d * (0.03 + 0.03 * (1 - math.cos(a0))), z + 0.03 * math.sin(a0))
        p1 = (x, y + d * (0.03 + 0.03 * (1 - math.cos(a1))), z + 0.03 * math.sin(a1))
        ring.extend(mb_cyl(p0, p1, 0.007, mat, seg=6))
    o.extend(ring)
    return o


def strap(x, z, y, front=True):
    """Fabric tow strap with a bolted bracket."""
    d = 1 if front else -1
    o = MB()
    o.extend(mb_box((x, y + 0.004 * d, z), (0.045, 0.008, 0.05), 'metal_dark', bevel=0.004))
    o.extend(mb_box((x, y + 0.012 * d, z - 0.055), (0.035, 0.004, 0.12), 'caliper'))
    return o


# ---------------------------------------------------------------- rear bumpers
def rear_panel(ctx, code):
    low = C.RB_LOW_Z

    def reg(c):
        return smooth((-c.y + C.RB_FACE_Y) / 0.07) * smooth((c.z - low) / 0.04)
    return Panel(ctx['rb_stock'], code, 'y', -1, reg)


class Rear:
    """Bolt-on helpers for a finished rear bumper."""

    def __init__(self, ctx, P):
        self.P = P
        self.bvh = P.bvh
        self.yb = ctx['rear_face_y']

    def yf(self, x, z):
        y = face_y(self.bvh, x, z, front=False)
        return y if y is not None else self.yb

    def samp(self, u, v):
        return K.front_pt(self.bvh, u, v, front=False)

    def floor(self, back=0.0, mat='trim_black', z0=None):
        z0 = C.EX_FLOOR_Z if z0 is None else z0
        return mb_extrude_poly([(-ZONE_X, ZONE_Y), (ZONE_X, ZONE_Y), (ZONE_X, self.yb - back), (-ZONE_X, self.yb - back)],
                               z0 - 0.004, z0 + 0.004, mat, plane='xy', at=0.0)

    def fins(self, xs, h=0.14, back=0.0, mat='trim_black', z0=None):
        z0 = C.EX_FLOOR_Z if z0 is None else z0
        h = min(h, ZONE_Z - z0 - 0.004)
        o = MB()
        for x in xs:
            for sx in ((1, -1) if x > 0 else (1,)):
                o.extend(mb_extrude_poly([(ZONE_Y, z0), (self.yb - back, z0), (self.yb - back, z0 + h), (ZONE_Y, z0 + 0.03)],
                                         -0.003, 0.003, mat, plane='yz', at=x * sx))
        return o

    def reflector(self, x, z, w, h, mat='lens_red', both=True, lift=0.0004, side='trim_black', r=None):
        o = MB()
        rr = min(w, h) * 0.3 if r is None else r
        for sx in ((1, -1) if both else (1,)):
            o.extend(K.surface_plate(self.samp, S.rect(x * sx, z, w, h, r=rr), 0.004, mat, res=0.008,
                                     lift=lift, side_mat=side))
        return o

    def round_lamp(self, x, z, r, mat='lens_red', both=True, side='trim_chrome'):
        o = MB()
        for sx in ((1, -1) if both else (1,)):
            o.extend(K.surface_plate(self.samp, S.circle(x * sx, z, r, 20), 0.005, mat, res=0.008, lift=0.0004,
                                     side_mat=side))
        return o

    def bar(self, u0, u1, v, h, depth, mat, inset=0.0, n=24):
        return bar_rear(self.bvh, u0, u1, v, h, depth, mat, inset=inset, n=n)


# ---------------------------------------------------------------- bonnets
def bonnet_panel(ctx, code):
    return Panel(ctx['bn_stock'], code, 'z', 1, None, refine=0.05, min_dot=0.2)


def naca_creases(xc, w0, w1, y0, y1, wall=0.012):
    """Crease lines of a pair of NACA ducts, w0 half-wide at the front (y1) and w1 at the back (y0)."""
    out = []
    for sx in (1, -1):
        poly = [((xc - w0) * sx, y1), ((xc + w0) * sx, y1), ((xc + w1) * sx, y0), ((xc - w1) * sx, y0)]
        us = [p[0] for p in poly]
        sd = (lambda q: (lambda u, v: K.sd_poly(q, u, v)))(poly)
        side = (lambda s: (lambda u, v: lerp(w0, w1, max(0.0, min(1.0, (y1 - v) / (y1 - y0)))) - abs(u * s - xc)))(sx)
        bb = (min(us), max(us), y0, y1)
        out += [(sd, 0.0, bb), (side, wall, bb)]
    return out


def pins(P, pts):
    """Bonnet pins at (x, y) points, sitting on the surface."""
    for (x, y) in pts:
        for sx in (1, -1):
            p, n = K.top_pt(P.bvh, x * sx, y)
            if p is not None:
                P.add(mb_cyl(p - Vector((0, 0, 0.002)), p + Vector((0, 0, 0.012)), 0.018, 'metal', seg=14))
                P.add(mb_cyl(p + Vector((0, 0, 0.012)), p + Vector((0, 0, 0.016)), 0.008, 'metal_dark', seg=10))


def louvre_panel(P, cx, cy, w, l, count, mat='trim_black', angle=35):
    P.add(blade_louvres(lambda x, y: K.top_pt(P.pre, x, y), cx, cy, w, l, count, mat=mat, angle=angle))


# ---------------------------------------------------------------- spoilers
class Deck:
    """Boot lid surface helpers for spoilers."""

    def __init__(self, ctx):
        self.bvh = ctx['boot_bvh']
        self.edge = C.DECK_EDGE_Y

    def zt(self, x, y):
        z = top_z(self.bvh, x, y)
        if z is None:
            z = top_z(self.bvh, x * 0.9, y)
        return z if z is not None else top_z(self.bvh, 0.0, y) or 1.0

    def lip(self, length, half, drop=0.0, thick=0.035, kick=0.0, y0=None, mat='paint_spoiler', taper=0.07, n=28):
        """Lip swept along x on the trailing edge of the deck, hugging it."""
        y0 = self.edge + 0.03 if y0 is None else y0
        lip = MB()
        rows = []
        for i in range(n + 1):
            x = lerp(-half, half, i / n)
            e = smooth((half - abs(x)) / taper)
            z0 = self.zt(x, y0 - 0.005)
            L_ = length * (0.6 + 0.4 * e)
            prof = [(y0, z0 - 0.004), (y0 - 0.03, z0 + thick * 0.55 * e + 0.004),
                    (y0 - L_ * 0.7, z0 + thick * 0.5 * e - drop * 0.6 + kick * 0.5),
                    (y0 - L_, z0 - drop + kick * e + 0.004), (y0 - L_ + 0.01, z0 - drop - 0.006),
                    (y0 - L_ * 0.5, z0 - drop * 0.5 - 0.012), (y0 - 0.03, self.zt(x, y0 - 0.03) - 0.002)]
            rows.append([lip.add_v((x, yy, zz)) for (yy, zz) in prof])
        k = len(rows[0])
        for i in range(n):
            for j in range(k):
                j2 = (j + 1) % k
                lip.add_f((rows[i][j], rows[i + 1][j], rows[i + 1][j2], rows[i][j2]), mat)
        lip.add_f(list(reversed(rows[0])), mat)
        lip.add_f(rows[-1], mat)
        return lip

    def duck(self, y0, rise, half, length=0.09, mat='paint_spoiler', n=24):
        """Ducktail: the trailing edge sweeps up into a kicked lip."""
        o = MB()
        rows = []
        for i in range(n + 1):
            x = lerp(-half, half, i / n)
            e = smooth((half - abs(x)) / 0.1)
            z0 = self.zt(x, y0)
            prof = [(y0 + 0.14, self.zt(x, y0 + 0.14) - 0.002), (y0 + 0.05, z0 + rise * 0.3 * e),
                    (y0 - length * 0.6, z0 + rise * e + 0.003), (y0 - length, z0 + rise * e * 0.96),
                    (y0 - length + 0.004, z0 + rise * e * 0.8 - 0.006), (y0 - 0.01, self.zt(x, y0 - 0.01) - 0.002)]
            rows.append([o.add_v((x, yy, zz)) for (yy, zz) in prof])
        k = len(rows[0])
        for i in range(n):
            for j in range(k):
                j2 = (j + 1) % k
                o.add_f((rows[i][j], rows[i + 1][j], rows[i + 1][j2], rows[i][j2]), mat)
        o.add_f(list(reversed(rows[0])), mat)
        o.add_f(rows[-1], mat)
        return o

    def post(self, x, y_base, y_top, z_top, w=0.016, mat='trim_black', rake=0.06):
        """Wing upright from the deck at (x, y_base) to the wing at (y_top, z_top)."""
        zb = self.zt(x, y_base)
        return mb_extrude_poly([(y_base + 0.04, zb - 0.01), (y_base - 0.06, zb - 0.01), (y_top - rake, z_top),
                                (y_top + 0.06, z_top)], -w / 2, w / 2, mat, plane='yz', at=x)

    def swan(self, x, y_base, y_top, z_top, mat='trim_black'):
        zb = self.zt(x, y_base)
        path = [(y_base + 0.03, zb - 0.01), (y_base, zb + 0.08), (y_top + 0.03, z_top + 0.12), (y_top - 0.03, z_top + 0.14),
                (y_top - 0.06, z_top + 0.06), (y_top - 0.04, z_top + 0.03), (y_top - 0.01, z_top + 0.1),
                (y_top + 0.03, z_top + 0.09), (y_base + 0.04, zb + 0.07), (y_base + 0.06, zb - 0.01)]
        return mb_extrude_poly(path, -0.008, 0.008, mat, plane='yz', at=x)


def plate_plinth(P, plate_z, w=0.25):
    """Rear bumpers here never carry the plate (it is on the boot lid); kept for symmetry."""
    return None

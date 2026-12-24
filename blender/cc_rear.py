"""Rear bumpers and diffusers, for every car.

A rear bumper is about its own form: each design below reshapes the panel (plan shape, contours, how
high it is cut) and / or carries a real bumper of its own (a beam swept round the tail, tubes, pods).
Everything under the tail belongs to the diffuser slot instead, so any of the ten diffusers goes with
any bumper and any exhaust.

Fitment rules:
- Every bumper opens the same exhaust zone (|x| < ZONE_X, z < ZONE_Z, y < ZONE_Y) and nothing of it
  dips below ZONE_Z inside |x| < ZONE_X.
- Diffusers stay inside that zone or behind the furthest-out bumper, and keep fins out of the exhaust
  lanes: |x| < 0.14 and 0.35 .. 0.545. Trays pass under the lanes at EX_FLOOR_Z.
- Heights are given as t in 0..1 between the top of the zone and the bumper's top edge (`H`), so a
  design fits a tall hatch and a low roadster.
"""
import math
import bmesh
from mathutils import Vector, Matrix
import cc_shape as S
import cc_sculpt as K
from cc_lib import MB, mb_box, mb_cyl, mb_lathe, mb_extrude_poly, lerp, smooth
from cc_var_front import bvh_of_bm
from cc_var_kit import rear_panel, tow_hook, strap
from cc_var_rear import exhaust_zone, ZONE_X, ZONE_Z, ZONE_Y, EX_DZ
from cc_spec import C, CAR

RB_CODES = ['rb%02d' % i for i in range(10)]
DF_CODES = ['df%02d' % i for i in range(10)]
PB = 'paint_rbumper'
FLOOR = C.EX_FLOOR_Z


# ---------------------------------------------------------------- geometry helpers
def closed(mb):
    """Turn a closed MB's faces outwards."""
    vol = 0.0
    for f in mb.f:
        a = Vector(mb.v[f[0]])
        for i in range(1, len(f) - 1):
            vol += a.dot(Vector(mb.v[f[i]]).cross(Vector(mb.v[f[i + 1]])))
    if vol < 0:
        mb.f = [tuple(reversed(f)) for f in mb.f]
    return mb


def rr(d0, d1, z0, z1, r=0.01, n=4):
    """Rounded rectangle section in (out, up)."""
    return S.rounded_poly([(d0, z0), (d1, z0), (d1, z1), (d0, z1)], r, n)


def ring(d, z, r, n=16):
    return [(d + math.cos(2 * math.pi * k / n) * r, z + math.sin(2 * math.pi * k / n) * r) for k in range(n)]


def tube(pts, r, mat, seg=12):
    """Round tube through points, with balls at the joints."""
    o = MB()
    for a, b in zip(pts, pts[1:]):
        o.extend(mb_cyl(a, b, r, mat, seg=seg))
    for p in pts[1:-1]:
        o.extend(mb_lathe([(0.0, -r)] + [(math.cos(a) * r, math.sin(a) * r) for a in (-1.0, -0.5, 0.0, 0.5, 1.0)] + [(0.0, r)],
                          mat, seg=seg, axis='z', center=tuple(p)))
    return o


class Path:
    """A plan curve round the tail, from the centre line to the right-hand side; mirrored for s < 0."""

    def __init__(self, pts):
        self.p = [Vector((x, y)) for x, y in pts]
        self.s = [0.0]
        for a, b in zip(self.p, self.p[1:]):
            self.s.append(self.s[-1] + (b - a).length)
        self.end = self.s[-1]

    def _at(self, s):
        s = min(max(s, 0.0), self.end)
        for i in range(len(self.s) - 1):
            if s <= self.s[i + 1]:
                t = (s - self.s[i]) / max(1e-9, self.s[i + 1] - self.s[i])
                return self.p[i].lerp(self.p[i + 1], t)
        return self.p[-1]

    def at(self, s, w=0.03):
        a = abs(s)
        p = self._at(a)
        q0 = self._at(a - w) if a >= w else Vector((-self._at(w - a).x, self._at(w - a).y))
        t = (self._at(a + w) - q0)
        if t.length < 1e-6:
            t = Vector((1, 0))
        t.normalize()
        n = Vector((t.y, -t.x))
        return (p, n) if s >= 0 else (Vector((-p.x, p.y)), Vector((-n.x, n.y)))

    def s_of_x(self, x):
        for i in range(len(self.p) - 1):
            if self.p[i + 1].x >= x:
                return self.s[i] + (x - self.p[i].x) / max(1e-9, self.p[i + 1].x - self.p[i].x) * (self.s[i + 1] - self.s[i])
        return self.end


def straight(y, half, r, back):
    """A straight-across plan with rounded corners running `back` metres forwards along the sides."""
    pts = [(half * k / 12, y) for k in range(12)]
    pts = [p for p in pts if p[0] < half - r]
    pts += [(half - r + r * math.sin(a), y + r - r * math.cos(a)) for a in [math.pi / 2 * k / 8 for k in range(9)]]
    return Path(pts + [(half, y + r + back)])


class Tail:
    """One rear bumper being designed."""

    def __init__(self, ctx, code):
        self.ctx, self.code = ctx, code
        self.P = rear_panel(ctx, code)
        self.zt = ctx['rb_top_z']
        self.yb = ctx['rear_face_y']
        self.bvh = None
        self.chops = None

    def H(self, t):
        return lerp(ZONE_Z, self.zt, t)

    def top(self, u):
        """Height of the seam under the lamps and the boot at x = +-u."""
        T = self.ctx['rb_top_line']
        u = abs(u)
        if u >= T[-1][0]:
            return T[-1][1]
        for (a, za), (b, zb) in zip(T, T[1:]):
            if u <= b:
                return lerp(za, zb, (u - a) / max(1e-9, b - a))
        return T[-1][1]

    def shape(self, *fns, wall=0.014):
        """Sculpt; every shape ends on two clean lines just under the top seam."""
        fn = K.total(*fns) if len(fns) > 1 else fns[0]
        want = getattr(fn, 'wants_current', False)
        sd = lambda u, v: self.top(u) - 0.005 - v

        def g(u, v, cur=0.0):
            w = min(1.0, max(0.0, sd(u, v) / wall))
            return (w * (fn(u, v, cur) if want else fn(u, v))) if w > 0 else 0.0
        g.wants_current = want
        g.creases = list(getattr(fn, 'creases', [])) + [(sd, 0.0, None), (sd, wall, None)]
        self.P.shape(g, 0.004)
        self.bvh = None

    def flat(self, out, half=0.62, blend=0.16, zlo=None, zhi=None):
        """Pull the face out to a flat plane `out` metres behind the tail's furthest point."""
        y0 = -self.yb + out

        def fn(u, v, cur):
            w = 1.0 - smooth((abs(u) - half) / blend)
            if zlo is not None:
                w *= smooth((v - zlo) / 0.012) * (1 - smooth((v - zhi) / 0.012))
            return max(0.0, y0 - cur) * w
        fn.wants_current = True
        self.shape(fn)

    @property
    def skin(self):
        if self.bvh is None:
            self.P.bm.normal_update()
            self.bvh = bvh_of_bm(self.P.bm)
        return self.bvh

    def cut(self, polys, depth=0.06, back='mesh_dark', both=True, wall='trim_black'):
        self.skin                                   # bolt-ons sit on the uncut skin
        self.P.cut(polys, depth=depth, back=back, both=both, wall=wall)

    def add(self, mb, both=False):
        self.P.add(mb)
        if both:
            self.P.add(mb.mirrored_x())

    def yf(self, x, z):
        p, _ = K.front_pt(self.skin, x, z, front=False)
        return p.y if p is not None else self.yb + 0.03

    def out(self, zs=(0.15, 0.5, 0.85), xs=(0.0, 0.3, 0.55)):
        return min(self.yf(x, self.H(t)) for x in xs for t in zs)

    def path(self, z):
        """The tail's own contour at height z, wrapped round both corners as far as the wheel arch."""
        b, xc, yc = self.skin, 0.58, self.yb + 0.34
        pts = []

        def ray(o, d):
            h = b.ray_cast(Vector((o[0], o[1], z)), Vector((d[0], d[1], 0)), 3.0)
            if h[0] is not None:
                pts.append((h[0].x, h[0].y))
        for k in range(21):
            ray((xc * k / 20, -4.0), (0, 1))
        for k in range(1, 18):
            a = math.pi / 2 * k / 18
            d = (math.sin(a), -math.cos(a))
            ray((xc + d[0] * 1.5, yc + d[1] * 1.5), (-d[0], -d[1]))
        y = yc
        while y < C.RB_SEAM - 0.03:
            ray((2.0, y), (-1, 0))
            y += 0.04
        # keep it running forwards round the corner
        out = [pts[0]]
        for p in pts[1:]:
            if p[0] >= out[-1][0] - 0.004 or p[1] > out[-1][1]:
                out.append(p)
        return Path(out)

    def beam(self, path, sec, s0=None, s1=None, mat=PB, taper=0.0, plan=None, lift=None, scale=None, step=0.022, edge=None):
        """Sweep the (out, up) section along the path from s0 to s1. taper: length over which each end
        shrinks into the skin; plan(s): extra reach; lift(s): height change; scale(s): size of the
        part standing out; edge: {section edge index: material}."""
        s1 = path.end if s1 is None else s1
        s0 = -s1 if s0 is None else s0
        n = max(2, int(abs(s1 - s0) / step))
        o = MB()
        rows = []
        for i in range(n + 1):
            s = lerp(s0, s1, i / n)
            p, nn = path.at(s)
            k = 1.0
            if taper:
                k = lerp(0.0, 1.0, min(1.0, min(abs(s - s0), abs(s1 - s)) / taper)) ** 0.5
            if scale:
                k *= scale(s)
            e = plan(s) if plan else 0.0
            dz = lift(s) if lift else 0.0
            row = []
            for (d, z) in sec:
                dd = d * k + e if d > 0 else d
                q = p + nn * dd
                row.append(o.add_v((q.x, q.y, z + dz)))
            rows.append(row)
        m = len(sec)
        for a, b in zip(rows, rows[1:]):
            for j in range(m):
                j2 = (j + 1) % m
                o.add_f((a[j], a[j2], b[j2], b[j]), (edge or {}).get(j, mat))
        o.add_f(tuple(reversed(rows[0])), mat)
        o.add_f(tuple(rows[-1]), mat)
        return closed(o)

    def bar(self, z, h, d, mat=PB, r=None, wrap=None, **kw):
        """The common case: a rounded bar of height h standing d proud, wrapped round the tail."""
        pth = self.path(z)
        self.P.add(self.beam(pth, rr(-0.03, d, z - h / 2, z + h / 2, min(h, d) * 0.45 if r is None else r),
                             s1=pth.end if wrap is None else wrap, mat=mat, **kw))
        return pth

    def plate(self, poly, mat, t=0.004, both=True, side='trim_black', res=0.010):
        for q in ((poly, S.mirror_u(poly)) if both else (poly,)):
            self.P.add(K.surface_plate(lambda u, v: K.front_pt(self.skin, u, v, front=False), q, t, mat, res=res,
                                       lift=0.0004, side_mat=side))

    def refl(self, x, t, w, h, mat='lens_red', both=True, side='trim_black', r=None):
        self.plate(S.rect(x, self.H(t), w, h, r=min(w, h) * 0.3 if r is None else r), mat, both=both, side=side)

    def lamp(self, x, t, r, mat='lens_red', side='trim_chrome'):
        self.plate(S.circle(x, self.H(t), r, 24), mat, t=0.006, side=side, res=0.004)

    def chop(self, t, corner=None):
        """Cut the tail off higher up: below H(t) at the middle, H(corner) at the corners, the painted
        skin is gone and a dark inner skin stands 3 cm further in."""
        self.chopped = True
        bm = self.P.bm
        zc0, zc1 = self.H(t), self.H(t if corner is None else corner)
        yl = C.RB_FACE_Y + 0.16

        def zc(co):
            return lerp(zc0, zc1, smooth((abs(co.x) - 0.45) / 0.40))
        self.skin
        bm.normal_update()
        o = MB()
        # the inner skin, as one closed sheet so that all of it faces the right way
        inner = [f for f in bm.faces for c in [f.calc_center_median()]
                 if c.z < zc(c) + 0.05 and c.y < yl + 0.12 and not (abs(c.x) < ZONE_X + 0.05 and c.z < ZONE_Z + 0.005)]
        idx = [{}, {}]
        for f in inner:
            for v in f.verts:
                for k, d in enumerate((0.030, 0.034)):
                    if v not in idx[k]:
                        idx[k][v] = o.add_v(v.co - v.normal * d)
            o.add_f(tuple(idx[0][v] for v in f.verts), 'trim_black')
            o.add_f(tuple(idx[1][v] for v in reversed(f.verts)), 'trim_black')
        uses = {}
        for f in inner:
            for e in f.edges:
                uses.setdefault(e, []).append(f)
        for e, fs in uses.items():
            if len(fs) == 1:
                a, c = e.verts
                o.add_f((idx[0][a], idx[1][a], idx[1][c], idx[0][c]), 'trim_black')
        kill = [f for f in bm.faces if f.calc_center_median().z < zc(f.calc_center_median()) and f.calc_center_median().y < yl]
        was = {v for v in bm.verts if v.is_boundary}
        bmesh.ops.delete(bm, geom=kill, context='FACES')
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
        rim = [v for v in bm.verts if v.is_boundary and v not in was]
        for v in rim:
            if v.co.y > yl - 0.035 and v.co.z < zc(v.co) - 0.02:
                v.co.y = yl                       # the upright edge behind the wheel
            else:
                v.co.z = zc(v.co)
        # a returned edge, so the skin reads as a panel with thickness
        rs = set(rim)
        for e in list(bm.edges):
            if e.is_boundary and e.verts[0] in rs and e.verts[1] in rs:
                a, b = e.verts
                mid = e.link_faces[0].calc_center_median() - (a.co + b.co) / 2
                up = mid.normalized() * 0.0015
                q = [a.co, b.co, b.co - b.normal * 0.012, a.co - a.normal * 0.012]
                lo, hi = [o.add_v(x) for x in q], [o.add_v(x + up) for x in q]
                o.add_f(tuple(lo), PB)
                o.add_f(tuple(reversed(hi)), PB)
                for i in range(4):
                    o.add_f((lo[(i + 1) % 4], lo[i], hi[i], hi[(i + 1) % 4]), PB)
        bm.normal_update()
        self.P.add(o)

    def finish(self, label):
        self.P.add(exhaust_zone(self.P.bm, self.ctx, getattr(self, 'chopped', False)))
        self.P.done()
        env = self.ctx.setdefault('rb_env', [])
        env.append(self.P.bvh)
        e = K.bvh_mb(self.P.extra)
        if e is not None:
            env.append(e)
        return self.P.bm, self.P.extra, label


# ================================================================ the designs
def stock_rocket(b):
    # one soft shelf with the red pinstripe from the face running round it
    b.shape(K.step((0.95, b.H(0.60)), (-0.95, b.H(0.60)), 0.014, 0.012))
    b.bar(b.H(0.60) + 0.012, 0.005, 0.0045, 'trim_red', r=0.001)
    b.refl(0.70, 0.26, 0.12, 0.022)


def stock_ronin(b):
    b.shape(K.step((0.95, b.H(0.50)), (-0.95, b.H(0.50)), 0.010, 0.006))
    b.bar(b.H(0.62), 0.030, 0.012, 'rubber')
    b.refl(0.70, 0.22, 0.15, 0.024)


def stock_kitsune(b):
    b.shape(K.ridge((-0.86, b.H(0.45)), (0.86, b.H(0.45)), 0.012, 0.10))
    b.plate([(0.64 + math.cos(a) * 0.055, b.H(0.50) + math.sin(a) * 0.020) for a in [2 * math.pi * k / 28 for k in range(28)]], 'lens_red')


def chrome_blade(b, z=0.66, h=0.082, d=0.055, riders=0.36):
    # one deep chrome blade wrapped right round both corners
    zz = b.H(z)
    b.beam_path = p = b.path(zz)
    sec = [(-0.03, zz - h / 2), (d * 0.62, zz - h / 2), (d, zz - h * 0.16), (d, zz + h * 0.16), (d * 0.62, zz + h / 2), (-0.03, zz + h / 2)]
    b.add(b.beam(p, sec, mat='trim_chrome', taper=0.02))
    if riders:
        for sx in (1, -1):
            x = riders * sx
            b.add(mb_box((x, b.yf(x, zz) - d - 0.004, zz - 0.012), (0.044, 0.036, h + 0.045), 'trim_chrome', bevel=0.015))


def split_chrome(b, x0=0.40, z=0.62, h=0.092, d=0.05):
    # two little chrome quarter bumpers, bare paint between them
    zz = b.H(z)
    p = b.path(zz)
    s = p.s_of_x(x0)
    for (a, c) in ((s, p.end), (-p.end, -s)):
        b.add(b.beam(p, rr(-0.03, d, zz - h / 2, zz + h / 2, 0.018, 5), a, c, 'trim_chrome'))
    for sx in (1, -1):
        x = (x0 + 0.012) * sx
        b.add(mb_box((x, b.yf(x, zz) - d - 0.002, zz), (0.046, 0.04, h + 0.05), 'trim_chrome', bevel=0.017))


def pontoon(b, r=0.075, z=0.50, mat=PB, line=None):
    # a fat, round, body-coloured roll across the whole tail
    r = min(r, (b.zt - ZONE_Z) * 0.40)
    zz = b.H(z)
    p = b.path(zz)
    sec = [(-0.03, zz - r)] + [(math.sin(a) * r * 1.05, zz - math.cos(a) * r) for a in [math.pi * k / 12 for k in range(13)]] + [(-0.03, zz + r)]
    b.add(b.beam(p, sec, mat=mat, taper=0.12))
    if line:
        b.add(b.beam(p, rr(r * 0.98, r * 1.05 + 0.007, zz - 0.006, zz + 0.006, 0.002, 2), -p.end + 0.13, p.end - 0.13, line))


def impact(b, d=0.10, h=0.12, z=0.48, mat='trim_satin', stripe='trim_chrome'):
    # federal impact bumper: a straight, square beam on two rubber bellows, well clear of the tail
    zz = b.H(z)
    y = b.out() - d
    w = max(p.x for p in b.path(zz).p)
    p = straight(y, w + 0.012, 0.06, 0.16)
    b.add(b.beam(p, rr(-0.055, 0.0, zz - h / 2, zz + h / 2, 0.012), mat=mat))
    b.add(b.beam(p, rr(-0.002, 0.006, zz - 0.016, zz + 0.016, 0.003, 2), mat=stripe, s1=p.end - 0.01))
    for sx in (1, -1):
        x = 0.42 * sx
        y1 = b.yf(x, zz) + 0.03
        for k in range(5):
            ya, yb = lerp(y + 0.056, y1, k / 5), lerp(y + 0.056, y1, (k + 0.8) / 5)
            b.add(mb_box((x, (ya + yb) / 2, zz), (0.13, abs(yb - ya), h * 0.66), 'rubber', bevel=0.004))
        b.add(mb_box((x, (y + 0.04 + y1) / 2, zz), (0.10, abs(y1 - y - 0.04), h * 0.5), 'rubber'))
        b.add(mb_box((0.28 * sx, y - 0.004, zz), (0.05, 0.03, h + 0.03), 'rubber', bevel=0.012))


def box_tail(b, out=0.035, vents='mesh_dark'):
    # the tail squared off to a slab with hard corners and square vents
    b.flat(out, 0.66, 0.10)
    b.shape(K.band(b.H(0.40), b.H(0.52), -0.014, 0.004))
    if vents:
        b.cut([S.rect(0.560, b.H(0.46), 0.120, (b.zt - ZONE_Z) * 0.46, r=0.006)], depth=0.09, back=vents)


def rally(b):
    # a bolted-on metal plate, tow straps, mud flaps
    b.flat(0.020, 0.62, 0.14)
    z0, z1 = b.H(0.06), b.H(0.52)
    y = b.out() - 0.004
    pl = [(-0.60, z0), (0.60, z0), (0.66, z1 - 0.03), (0.60, z1), (-0.60, z1), (-0.66, z1 - 0.03)]
    b.add(closed(mb_extrude_poly(pl, y - 0.006, y + 0.05, 'metal', plane='xz', at=0.0)))
    for k in range(9):
        x = lerp(-0.56, 0.56, k / 8)
        for z in (z0 + 0.018, z1 - 0.018):
            b.add(mb_cyl((x, y - 0.012, z), (x, y - 0.004, z), 0.008, 'metal_dark', seg=8))
    for x in (-0.36, 0.36):
        b.add(strap(x, z1 + 0.012, y - 0.004, front=False))
    fy = C.WHEELBASE_R - C.ARCH_R - 0.045
    for sx in (1, -1):
        b.add(mb_box((C.TRACK_X * sx, fy, 0.185), (0.20, 0.008, 0.22), 'rubber', bevel=0.003))
        b.add(mb_box((C.TRACK_X * sx, fy - 0.005, 0.13), (0.17, 0.004, 0.04), 'trim_red'))
        b.add(mb_box((C.TRACK_X * sx, fy, 0.295), (0.20, 0.03, 0.02), 'metal_dark'))


def chevron(b, d=0.070, rows=2):
    # stacked arrowheads pointing down, each one standing over the next
    h = (b.zt - ZONE_Z)
    fns = []
    for k in range(rows):
        t = 0.96 - k * 0.92 / rows
        lo = 0.92 / rows
        z = lambda q: b.H(q)
        fns.append(K.plateau([(-0.90, z(t)), (0.0, z(t) - h * 0.30), (0.90, z(t)), (0.90, z(t - lo * 0.55)), (0.0, z(t - lo * 0.55) - h * 0.30),
                              (-0.90, z(t - lo * 0.55))], d * (1 - 0.18 * k), 0.010))
    b.shape(*fns)
    b.refl(0.74, 0.10, 0.07, 0.02)


def boat_tail(b, d=0.10, keel=True):
    # drawn out to a point behind the car, with a crisp keel down the middle
    def fn(u, v):
        t = max(0.0, 1 - abs(u) / 0.86)
        tv = (v - ZONE_Z) / (b.zt - ZONE_Z)
        return d * t ** 1.15 * (0.55 + 0.45 * math.sin(math.pi * min(1, max(0, tv))))
    fn.creases = [(lambda u, v: u, 0.0, None)]
    b.shape(fn)
    if keel:
        z = b.H(0.5)
        p = b.path(z)
        b.add(b.beam(p, rr(-0.02, 0.006, z - 0.006, z + 0.006, 0.002, 2), mat='trim_chrome', taper=0.05))


def black_block(b, d=0.050):
    # the classic hot-hatch bumper: a deep block of black plastic with a red line pressed into it
    h = b.zt - ZONE_Z
    z0, z1 = b.H(0.10), b.H(0.86)
    zz = (z0 + z1) / 2
    zr = lerp(z0, z1, 0.60)
    p = b.path(zz)
    sec = [(-0.04, z0), (d * 0.70, z0), (d, z0 + 0.016), (d, zr - 0.012), (d - 0.010, zr - 0.008), (d - 0.010, zr + 0.008), (d, zr + 0.012),
           (d, z1 - 0.014), (d * 0.72, z1), (-0.04, z1)]
    b.add(b.beam(p, sec, mat='rubber', taper=0.03))
    b.add(b.beam(p, rr(d - 0.016, d - 0.004, zr - 0.006, zr + 0.006, 0.002, 2), -p.end + 0.04, p.end - 0.04, 'trim_red'))
    for q in (0.16, 0.30):
        z = lerp(z0, z1, q) + 0.010
        b.add(b.beam(p, rr(d - 0.004, d + 0.007, z - 0.006, z + 0.006, 0.002, 2), -p.end + 0.10, p.end - 0.10, 'rubber'))


def light_channel(b, t0=0.36, t1=0.66, mat='lamp_red', d=-0.05, chrome=False):
    # one deep trench right across the tail with a full-width light at the back of it
    z0, z1 = b.H(t0), b.H(t1)
    b.shape(K.total(K.plateau([(-0.79, z0), (0.79, z0), (0.79, z1), (-0.79, z1)], d, 0.005),
                    K.ridge((-0.84, z1 + 0.012), (0.84, z1 + 0.012), 0.014, 0.022)))
    zz = (z0 + z1) / 2
    n = 22
    for k in range(n):
        x0 = lerp(-0.74, 0.74, k / n) + 0.004
        b.plate(S.rect(x0 + 0.74 / n - 0.004, zz, 1.48 / n - 0.010, (z1 - z0) * 0.42, r=0.003), mat, t=0.012, both=False)


def bash_bar(b, x1=0.74):
    # no bumper at all: the cut-off tail, and the car's crash beam showing, drilled for lightness
    b.chop(0.72, 0.60)
    zz, h = b.H(0.38), 0.088
    y = b.yb - 0.012
    p = straight(y, x1, 0.12, 0.05)
    b.add(b.beam(p, rr(-0.045, 0.0, zz - h / 2, zz + h / 2, 0.008), mat='metal'))
    for k in range(13):
        s = lerp(-x1 + 0.13, x1 - 0.13, k / 12)
        b.add(mb_lathe([(0.026, 0.004), (0.030, 0.0), (0.022, -0.006), (0.0, -0.006)], 'metal_dark', seg=18, axis='y', center=(s, y - 0.001, zz)))
    for x in (-0.42, 0.42):
        b.add(mb_box((x, y + 0.13, zz), (0.09, 0.20, 0.07), 'metal_dark', bevel=0.006))
    b.add(tow_hook(0.24, zz, y + 0.012, front=False, mat='trim_red'))


def facets(b, d=0.075):
    # a stealth jet's tail: big flat planes with hard edges, bolted over the stock skin
    X = [0.0, 0.30, 0.62, 0.86]
    T = [0.03, 0.40, 0.95]
    D = [[0.35, 0.10, 0.75, 0.0], [0.55, 1.00, 0.45, 0.0], [1.00, 0.35, 0.70, 0.0]]      # reach, by height then x
    y0 = b.out()
    P = []
    for j, t in enumerate(T):
        row = []
        for i, x in enumerate(X):
            z = min(b.H(t), b.top(x) - 0.008)
            y = min(y0 - d * D[j][i], b.yf(min(x, 0.70), z) - 0.012) if i < 3 else b.path(z)._at(b.path(z).s_of_x(0.80)).y - 0.004
            if i == 3:                                 # the planes run out to a blunt point on the corner
                z = lerp(z, b.H(0.48), 0.62)
            row.append(Vector((x if i < 3 else 0.805, y, z)))
        P.append(row)
    o = MB()

    def tri(a, c, e, mat=PB):
        if (c - a).cross(e - a).length > 1e-8:
            o.add_f(tuple(o.add_v(q) for q in (a, c, e)), mat)
    for j in range(2):
        for i in range(3):
            a, c, e, f = P[j][i], P[j][i + 1], P[j + 1][i + 1], P[j + 1][i]
            if (i + j) % 2:
                tri(a, c, f), tri(c, e, f)
            else:
                tri(a, c, e), tri(a, e, f)
    back = lambda q: Vector((q.x - (0.02 if q.x > 0.8 else 0), b.yb + 0.09 if q.x < 0.8 else q.y + 0.07, q.z))
    for i in range(3):
        for (r, flip) in ((P[0], True), (P[2], False)):
            a, c = (r[i + 1], r[i]) if flip else (r[i], r[i + 1])
            tri(a, c, back(c)), tri(a, back(c), back(a))
    for sx in (1, -1):
        q = MB()
        q.extend(o)
        b.add(q if sx == 1 else q.mirrored_x())
    # two slits of light under the brow
    for sx in (1, -1):
        m = [P[1][1].lerp(P[1][2], k) for k in (0.12, 0.88)]
        b.add(closed(MB_slit(m, sx)))


def MB_slit(m, sx):
    """A thin light along the edge between two points."""
    o = MB()
    rows = [[o.add_v((q.x * sx, q.y + dy, q.z + dz)) for (dy, dz) in ((-0.007, -0.005), (-0.007, 0.005), (0.02, 0.005), (0.02, -0.005))] for q in m]
    for j in range(4):
        o.add_f((rows[0][j], rows[0][(j + 1) % 4], rows[1][(j + 1) % 4], rows[1][j]), 'lamp_red')
    o.add_f(tuple(rows[0]), 'trim_black')
    o.add_f(tuple(reversed(rows[1])), 'trim_black')
    return o


def undercut(b, d=0.075, t=0.42, chrome=True):
    # the lower half slides out like a drawer, a hard shadow under the lamps
    b.shape(K.step((0.95, b.H(t)), (-0.95, b.H(t)), d, 0.008))
    z = b.H(t) - 0.006
    if chrome:
        p = b.path(z - 0.02)
        b.add(b.beam(p, rr(-0.02, 0.008, z - 0.018, z - 0.006, 0.003, 2), mat='trim_chrome'))
    b.refl(0.62, t - 0.24, 0.22, 0.018)


def vip(b):
    # long, low and formal: a deep overhanging lip under the lamps, bright lines, slim light
    b.shape(K.plateau([(-0.95, b.H(0.40)), (0.95, b.H(0.40)), (0.95, b.H(0.96)), (-0.95, b.H(0.96))], 0.060, 0.014))
    z = b.H(0.43)
    p = b.path(z)
    b.add(b.beam(p, rr(-0.02, 0.010, z - 0.005, z + 0.007, 0.003, 2), mat='trim_chrome'))
    b.refl(0.0, 0.70, 0.90, 0.010, 'lamp_red', both=False)


def gills(b, n=5):
    # sharp gill slits sweeping round each corner, like something that breathes
    b.shape(K.mirror(K.plateau([(0.40, b.H(0.10)), (0.90, b.H(0.10)), (0.90, b.H(0.92)), (0.52, b.H(0.92))], 0.030, 0.012)))
    ps = []
    h = (b.zt - ZONE_Z)
    for k in range(n):
        x = 0.500 + k * 0.066
        ps.append([(x, b.H(0.18)), (x + 0.026, b.H(0.18)), (x + 0.070, b.H(0.84)), (x + 0.044, b.H(0.84))])
    b.cut(ps, depth=0.07, back='trim_black')


def kaido(b):
    # two thin shelves, one over the other, with round lamps in the gap: a street-racer biplane
    b.shape(K.band(b.H(0.30), b.H(0.74), -0.045, 0.006))
    for t, d in ((0.86, 0.085), (0.18, 0.105)):
        z = b.H(t)
        p = b.path(z)
        b.add(b.beam(p, [(-0.03, z - 0.012), (d, z - 0.007), (d + 0.006, z), (d, z + 0.007), (-0.03, z + 0.012)], mat=PB, taper=0.16))
        b.add(b.beam(p, rr(d - 0.004, d + 0.010, z - 0.004, z + 0.004, 0.002, 2), -p.end + 0.19, p.end - 0.19, 'trim_chrome'))
    r = min(0.034, (b.zt - ZONE_Z) * 0.17)
    for x in (0.34, 0.44, 0.64):
        b.lamp(x, 0.52, r)


def jets(b, x=0.62, r=None, mat='metal'):
    # a jet nozzle set in each corner: petals round a glowing core
    h = b.zt - ZONE_Z
    r = min(0.092, h * 0.43) if r is None else r
    zc = b.H(0.50)

    def fn(u, v):
        q = math.hypot(abs(u) - x, v - zc)
        return 0.070 * (1 - smooth((q - r * 1.05) / 0.10))
    b.shape(fn)
    y = min(b.yf(x + dx, zc) for dx in (-r, 0.0, r)) - 0.004
    b.cut([S.circle(x, zc, r, 32)], depth=0.10, back='trim_black')
    o = MB()
    n = 12
    for k in range(n):
        a = 2 * math.pi * (k + 0.5) / n
        w = math.pi / n * 0.86
        rows = []
        for (yy, rad) in ((y - 0.016, r * 0.80), (y + 0.03, r * 0.955), (y + 0.085, r * 0.97)):
            rows.append([o.add_v((x + math.cos(a + q) * rad, yy, zc + math.sin(a + q) * rad)) for q in (-w, 0.0, w)] +
                        [o.add_v((x + math.cos(a + q) * (rad - 0.006), yy, zc + math.sin(a + q) * (rad - 0.006))) for q in (w, 0.0, -w)])
        for p0, p1 in zip(rows, rows[1:]):
            for j in range(6):
                o.add_f((p0[j], p0[(j + 1) % 6], p1[(j + 1) % 6], p1[j]), mat)
        o.add_f(tuple(rows[0]), mat)
    o.extend(mb_lathe([(r * 0.70, 0.0), (r * 0.70, 0.006), (r * 0.40, 0.006), (r * 0.40, 0.0)], 'lamp_red', seg=32, axis='y', center=(x, y + 0.060, zc), close=True))
    o.extend(mb_lathe([(r * 0.30, 0.03), (r * 0.18, 0.0), (0.0, -0.022)], 'metal_dark', seg=24, axis='y', center=(x, y + 0.050, zc)))
    o.extend(mb_lathe([(r * 0.96, 0.012), (r * 0.96, -0.012), (r * 1.09, -0.006), (r * 1.13, 0.012)], 'trim_gloss', seg=40, axis='y', center=(x, y + 0.004, zc)))
    b.add(o, both=True)


def waist(b, d=0.055, strip='trim_gloss'):
    # hollowed out: a deep smooth scallop runs round the tail, pinched in the middle
    h = b.zt - ZONE_Z

    def fn(u, v):
        t = (v - ZONE_Z) / h
        c = 0.52
        q = (t - c) / 0.44
        return -d * (1 - q * q) ** 2 if abs(q) < 1 else 0.030 * min(1.0, (abs(q) - 1) / 0.12)
    b.shape(fn)
    z = b.H(0.52)
    p = b.path(z)
    if strip:
        b.add(b.beam(p, rr(-0.02, 0.010, z - 0.016, z + 0.016, 0.004, 3), mat=strip, s1=p.end - 0.10))
    b.refl(0.60, 0.52, 0.18, 0.012, 'lamp_red')


def tube_frame(b, mat='trim_red'):
    # bumper deleted: a caged tube frame over the cut tail
    b.chop(0.90, 0.80)
    za, zb = b.H(0.12), b.H(0.76)
    y = b.yb - 0.030
    w = 0.74
    r = 0.017
    for z in (za, zb):
        b.add(tube([(-w - 0.02, b.yb + 0.16, z), (-w + 0.08, y, z), (w - 0.08, y, z), (w + 0.02, b.yb + 0.16, z)], r, mat))
    for x in (0.66, 0.30):
        b.add(mb_cyl((x, y, za), (x, y, zb), r * 0.86, mat, seg=12), both=True)
    b.add(mb_cyl((0.30, y, zb), (0.0, y, za), r * 0.8, mat, seg=12), both=True)
    b.add(mb_cyl((0.66, y, za), (0.30, y, zb), r * 0.8, mat, seg=12), both=True)
    for x in (0.48,):
        b.add(mb_cyl((x, y + 0.004, (za + zb) / 2), (x, y + 0.16, (za + zb) / 2), r * 0.8, 'metal_dark', seg=10), both=True)


def katana(b):
    # layered blades: three thin, curved swords laid across each other, sharp at the ends
    b.shape(K.plateau([(-0.95, b.H(0.10)), (0.95, b.H(0.10)), (0.95, b.H(0.90)), (-0.95, b.H(0.90))], -0.030, 0.012))
    for t, d, curve, m in ((0.80, 0.060, -0.030, PB), (0.52, 0.085, 0.0, 'trim_gloss'), (0.22, 0.110, 0.034, PB)):
        z = b.H(t)
        p = b.path(z)
        e = p.end
        b.add(b.beam(p, [(-0.045, z - 0.010), (d * 0.7, z - 0.011), (d, z), (-0.045, z + 0.016)], -e + 0.05, e - 0.05, m, taper=0.34,
                     lift=lambda s, c=curve: c * (abs(s) / e) ** 2))


def hoops(b, mat='trim_chrome'):
    # two polished hoops guard the lamps; nothing at all in the middle
    b.shape(K.ridge((-0.86, b.H(0.30)), (0.86, b.H(0.30)), 0.016, 0.07))
    z0, z1 = b.H(0.10), b.H(0.92)
    for sx in (1, -1):
        pts = []
        y = b.out() - 0.055
        for k in range(25):
            a = 2 * math.pi * k / 24
            c, s = math.cos(a), math.sin(a)
            u = 0.60 + 0.150 * math.copysign(abs(c) ** 0.62, c)
            v = (z0 + z1) / 2 + (z1 - z0) / 2 * math.copysign(abs(s) ** 0.62, s)
            pts.append(Vector((u * sx, y + max(0.0, (u - 0.60)) * 0.35, v)))
        b.add(tube(pts, 0.013, mat))
        for u in (0.51, 0.69):
            for v in (z0, z1):
                b.add(mb_cyl((u * sx, y + max(0, u - 0.60) * 0.35, v), (u * sx, b.yf(u * sx, v) + 0.02, v), 0.010, mat, seg=10))


def whiskers(b):
    # a little fox face: three polished whiskers fan out from the middle and run past each corner
    h = b.zt - ZONE_Z
    b.shape(K.ridge((-0.86, b.H(0.50)), (0.86, b.H(0.50)), 0.026, h * 0.42))
    for (t, up) in ((0.62, 0.26), (0.48, 0.0), (0.34, -0.22)):
        z = b.H(t)
        p = b.path(z)
        a, e = p.s_of_x(0.17), p.end - 0.03
        sec = [(-0.05, z - 0.007), (0.016, z - 0.007), (0.024, z), (0.016, z + 0.007), (-0.05, z + 0.007)]
        for (s0, s1) in ((a, e), (-e, -a)):
            b.add(b.beam(p, sec, s0, s1, 'trim_chrome', taper=0.05, lift=lambda s, u=up: u * h * ((abs(s) - a) / (e - a)) ** 1.3,
                         plan=lambda s: 0.012 + 0.030 * ((abs(s) - a) / (e - a)) ** 2))
    zc = b.H(0.52)
    nose = [(-0.062, zc + 0.024), (0.062, zc + 0.024), (0.018, zc - 0.028), (-0.018, zc - 0.028)]
    y = b.yf(0.0, zc)
    b.add(closed(mb_extrude_poly(S.rounded_poly(nose, 0.012, 4), y - 0.020, y + 0.02, 'trim_gloss', plane='xz', at=0.0)))


def fox_tail(b):
    # a thick tail drapes across the car, high at the corners and low in the middle, tipped in white
    h = b.zt - ZONE_Z
    r = h * 0.20
    z = b.H(0.78)
    p = b.path(z)
    e = p.end - 0.02
    sec = [(-0.05, z - r)] + [(math.sin(a) * 0.082, z - math.cos(a) * r) for a in [math.pi * k / 14 for k in range(15)]] + [(-0.05, z + r)]
    drop = lambda s: -h * 0.52 * (1 - min(1.0, abs(s) / 0.86) ** 1.8)
    fat = lambda s: 0.25 + 0.75 * (1 - min(1.0, abs(s) / e) ** 2)
    q = 0.17
    b.add(b.beam(p, sec, q, e, PB, lift=drop, scale=fat, step=0.016))
    b.add(b.beam(p, sec, -e, -q, PB, lift=drop, scale=fat, step=0.016))
    b.add(b.beam(p, sec, -q, q, 'stripe', lift=drop, scale=fat, step=0.016))
    b.refl(0.70, 0.20, 0.08, 0.020)


def mesh_tail(b, back='mesh_honeycomb'):
    # a body-coloured frame round one huge mesh panel
    b.shape(K.plateau([(-0.80, b.H(0.12)), (0.80, b.H(0.12)), (0.74, b.H(0.88)), (-0.74, b.H(0.88))], -0.012, 0.010))
    b.cut([S.rounded_poly([(-0.74, b.H(0.18)), (0.74, b.H(0.18)), (0.69, b.H(0.82)), (-0.69, b.H(0.82))], 0.03, 5)], depth=0.03, back=back, both=False)
    y = b.yb - 0.004
    b.add(mb_cyl((-0.23, y + 0.016, b.H(0.5)), (-0.23, y + 0.004, b.H(0.5)), 0.030, 'trim_red', seg=24))


def ribs(b, n=9, mat=PB, span=0.80, d=0.040):
    # upright ribs across the whole tail
    zc, h = b.H(0.50), (b.zt - ZONE_Z) * 0.80
    b.shape(K.plateau(S.rect(0, zc, span * 2 + 0.05, h, r=0.02), -0.020, 0.010))
    for k in range(n):
        x = lerp(-span, span, k / (n - 1))
        ys = [b.yf(x, zc + h * q) for q in (-0.45, 0.0, 0.45)]
        y0, y1 = max(ys) + 0.012, min(ys) - d
        pts = [(y0, zc - h * 0.44), (y1 + 0.012, zc - h * 0.44), (y1, zc - h * 0.36), (y1, zc + h * 0.30), (y1 + 0.030, zc + h * 0.44), (y0, zc + h * 0.44)]
        b.add(closed(mb_extrude_poly(pts, -0.011, 0.011, mat, plane='yz', at=x)))


def slats(b, n=6, mat=PB):
    # wide horizontal strakes, edge to edge: the tail as one big grille
    b.shape(K.plateau(S.rect(0, b.H(0.50), 1.70, (b.zt - ZONE_Z) * 0.90, r=0.02), -0.040, 0.012))
    for k in range(n):
        z = b.H(lerp(0.10, 0.90, k / (n - 1)))
        p = b.path(z)
        t = (b.zt - ZONE_Z) * 0.034
        b.add(b.beam(p, [(-0.03, z - t), (0.030, z - t), (0.046, z), (0.030, z + t), (-0.03, z + t)], mat=mat, s1=p.end - 0.06, taper=0.06))


def roll_pan(b):
    # everything shaved: one clean barrel curve from the lamps to the floor
    h = b.zt - ZONE_Z

    def fn(u, v):
        t = min(1.0, max(0.0, (v - ZONE_Z) / h))
        return 0.060 * math.sin(math.pi * (0.15 + 0.85 * t)) * (1 - 0.35 * (abs(u) / 0.9) ** 2)
    b.shape(fn)


def nerf_bar(b, mat='metal_dark'):
    # a single fat tube, bent round the corners, on two short legs
    z = b.H(0.52)
    y = b.out() - 0.060
    w = max(p.x for p in b.path(z).p) + 0.004
    pts = [(-w, y + 0.24, z), (-w, y + 0.10, z), (-w + 0.07, y + 0.02, z), (-w + 0.16, y, z), (w - 0.16, y, z), (w - 0.07, y + 0.02, z), (w, y + 0.10, z), (w, y + 0.24, z)]
    b.add(tube([Vector(p) for p in pts], 0.028, mat, seg=16))
    for x in (0.33, -0.33):
        b.add(mb_cyl((x, y, z), (x, b.yf(x, z) + 0.02, z), 0.020, mat, seg=12))
    b.add(tow_hook(0.0, b.H(0.18), b.yf(0.0, b.H(0.18)) + 0.008, front=False, mat='trim_red'))


def knuckles(b):
    # four square knuckles punched out of each side, two high and two low
    h = b.zt - ZONE_Z
    ps = []
    for k in range(4):
        x = 0.235 + k * 0.165
        ps.append(K.plateau([(x - 0.068, b.H(0.16)), (x + 0.068, b.H(0.16)), (x + 0.060, b.H(0.84)), (x - 0.060, b.H(0.84))], 0.052 - 0.004 * k, 0.018))
    b.shape(K.mirror(K.total(*ps)))
    b.refl(0.0, 0.5, 0.16, 0.045, 'lamp_red', both=False)


def wheelie(b):
    # drag-strip wheelie bars: long braced tubes to a pair of small wheels just off the ground
    b.chop(0.42, 0.30)
    # straight out over the longest diffuser first, then down to the wheels
    y0, ym, y1 = b.yb + 0.10, b.yb - 0.37, b.yb - 0.74
    x, zw = 0.45, 0.195
    za, zb = b.H(0.72), ZONE_Z + 0.030
    A = [Vector((x, y0, za)), Vector((x, ym, lerp(za, zb, 0.25))), Vector((x, y1, zw + 0.040))]
    B = [Vector((x, y0, zb)), Vector((x, ym + 0.03, zb)), Vector((x, y1, zw))]
    for q in (A, B):
        b.add(tube(q, 0.014, 'trim_red'), both=True)
    b.add(mb_cyl(A[1], B[1], 0.010, 'trim_red', seg=8), both=True)
    b.add(mb_cyl(A[1].lerp(A[2], 0.5), B[1].lerp(B[2], 0.4), 0.010, 'trim_red', seg=8), both=True)
    c = A[1].lerp(A[2], 0.72)
    b.add(mb_cyl((-x, c.y, c.z), (x, c.y, c.z), 0.012, 'trim_red', seg=12))
    b.add(mb_cyl((x - 0.020, y1, zw), (x + 0.020, y1, zw), 0.070, 'rubber', seg=28), both=True)
    b.add(mb_cyl((x - 0.022, y1, zw), (x + 0.022, y1, zw), 0.038, 'metal', seg=20), both=True)
    b.refl(0.74, 0.78, 0.10, 0.026)


def bustle(b, d=0.085):
    # the top half swells out in a heavy brow over a sunken lower half
    h = b.zt - ZONE_Z

    def fn(u, v):
        t = (v - ZONE_Z) / h
        if t > 0.40:
            q = min(1.0, (t - 0.40) / 0.60)
            return d * math.sin(math.pi * min(1.0, 0.5 + 0.5 * q)) ** 0.8
        return -0.030
    fn.creases = [(lambda u, v: v - b.H(0.40), 0.0, None)]
    b.shape(fn)
    z = b.H(0.40) + 0.008
    p = b.path(z + 0.03)
    b.add(b.beam(p, rr(-0.05, 0.004, z - 0.012, z + 0.002, 0.003, 2), mat='trim_chrome', taper=0.04))
    b.refl(0.56, 0.18, 0.30, 0.024)


def stock_razor(b):
    # a flat wall: one knife-cut line, and black strakes let into the lower corners
    K.refine(b.P.bm, 0.022)
    b.shape(K.ridge((0.95, b.H(0.66)), (-0.95, b.H(0.66)), 0.010, 0.022))
    for k in range(3):
        b.refl(0.735, 0.16 + 0.16 * k, 0.22, 0.012, mat='trim_black')
    b.refl(0.40, 0.30, 0.22, 0.020)


def blades(b, n=4, d=0.080):
    # full-width blades wrapped round both corners, each one standing further out than the one above
    zz = [lerp(b.H(0.10), b.H(0.88), k / (n - 1)) for k in range(n)]
    p = b.path((zz[0] + zz[-1]) / 2)
    b.add(b.beam(p, rr(-0.03, 0.006, zz[0] - 0.012, zz[-1] + 0.010, 0.004, 2), mat='trim_black', taper=0.04))
    for k, z in enumerate(zz):
        q = lerp(d, d * 0.45, k / (n - 1))
        b.add(b.beam(p, [(-0.02, z - 0.007), (q - 0.004, z - 0.010), (q, z - 0.007), (q, z - 0.003), (-0.02, z + 0.009)], mat=PB, taper=0.05))


def neon_tail(b):
    # a black screen with lines of light running to a vanishing point
    z0, z1 = b.H(0.08), b.H(0.86)
    b.shape(K.plateau([(-0.80, z0), (0.80, z0), (0.70, z1), (-0.70, z1)], -0.022, 0.005))
    b.plate([(-0.785, z0 + 0.004), (0.785, z0 + 0.004), (0.690, z1 - 0.004), (-0.690, z1 - 0.004)], 'trim_gloss', t=0.002, both=False, res=0.03)
    h = z1 - z0
    for t in (0.10, 0.36, 0.58, 0.76, 0.90):
        w = lerp(0.765, 0.695, t)
        n = 12
        for k in range(n):
            a, c = lerp(-w, w, k / n), lerp(-w, w, (k + 1) / n)
            b.plate(S.rect((a + c) / 2, z0 + h * t, c - a - 0.001, 0.0045), 'lamp_red', t=0.004, both=False)
    for k in range(1, 8):
        xa, xb = 0.102 * k, 0.102 * k * 0.88
        b.plate([(xa - 0.002, z0 + 0.008), (xa + 0.002, z0 + 0.008), (xb + 0.002, z1 - 0.008), (xb - 0.002, z1 - 0.008)], 'lamp_red', t=0.0035)


def skeleton(b):
    # no skin: the space frame, the gearbox cradle and two dampers, for the mechanics to get at
    b.chop(0.80, 0.70)
    y = b.yb + 0.004
    z0, z1 = b.H(0.10), b.H(0.62)
    T = lambda pts, r=0.013, m='trim_red': b.add(tube([Vector(p) for p in pts], r, m))
    T([(-0.76, y + 0.05, z1), (-0.64, y, z1), (0.64, y, z1), (0.76, y + 0.05, z1)], 0.016)
    T([(-0.70, y + 0.03, z0), (-0.62, y, z0), (0.62, y, z0), (0.70, y + 0.03, z0)], 0.016)
    for sx in (1, -1):
        for x0, x1 in ((0.10, 0.30), (0.50, 0.30), (0.50, 0.66)):
            T([(x0 * sx, y, z0), (x1 * sx, y, z1)], 0.011)
        T([(0.64 * sx, y, z1), (0.64 * sx, y + 0.20, z1 + 0.01)], 0.013)
        # dampers with their springs, mounted across the frame
        a, c = Vector((0.36 * sx, y + 0.065, z0 + 0.03)), Vector((0.58 * sx, y + 0.065, z1 + 0.005))
        b.add(mb_cyl(a, c, 0.012, 'metal', seg=12))
        for k in range(9):
            q0, q1 = a.lerp(c, 0.16 + 0.075 * k), a.lerp(c, 0.20 + 0.075 * k)
            b.add(mb_cyl(q0, q1, 0.026, 'interior_accent', seg=16))
    b.add(tow_hook(0.0, z0 + 0.012, y - 0.010, front=False, mat='trim_red'))


def boomerang(b, d=0.065):
    # one swept chevron that hangs lowest in the middle and rises to both corners
    z = b.H(0.46)
    p = b.path(z)
    up = lambda s: (b.H(0.74) - b.H(0.26)) * min(1.0, abs(s) / 0.90) - (z - b.H(0.26))
    h = 0.024
    b.add(b.beam(p, [(-0.03, z - h), (d * 0.55, z - h), (d, z - 0.007), (d, z + 0.007), (d * 0.55, z + h), (-0.03, z + h)], lift=up, taper=0.10))
    b.add(b.beam(p, rr(d - 0.012, d + 0.003, z - 0.0035, z + 0.0035, 0.001, 2), -0.72, 0.72, 'lamp_red', lift=up))


def turbine_row(b):
    # six small exhaust-fan nozzles let into a black band
    z = b.H(0.48)
    r = (b.zt - ZONE_Z) * 0.30
    b.shape(K.plateau(S.rect(0, z, 1.44, r * 2.7, r=0.02), 0.030, 0.012))
    y0 = b.out(zs=(0.48,), xs=(0.0, 0.35, 0.60))
    b.plate(S.rect(0, z, 1.40, r * 2.45, r=0.016), 'trim_gloss', t=0.003, both=False, res=0.03)
    for x in (0.135, 0.375, 0.615):
        yy = b.yf(x, z) - 0.004
        o = mb_lathe([(r, 0.012), (r, -0.016), (r * 0.90, -0.020), (r * 0.84, -0.012), (r * 0.80, 0.002)], 'metal', seg=36, axis='y', center=(x, yy, z))
        o.extend(mb_cyl((x, yy + 0.004, z), (x, yy - 0.0015, z), r * 0.84, 'trim_black', seg=30))
        for k in range(10):
            a = 2 * math.pi * k / 10
            m = mb_box((r * 0.52, 0, 0), (r * 0.62, 0.003, r * 0.20), 'metal_dark')
            o.extend(m.transformed(Matrix.Translation((x, yy - 0.008, z)) @ Matrix.Rotation(a, 4, 'Y') @ Matrix.Rotation(math.radians(28), 4, 'X')))
        o.extend(mb_lathe([(r * 0.24, 0.0), (r * 0.17, -0.010), (0.0, -0.014)], 'trim_red', seg=20, axis='y', center=(x, yy - 0.006, z)))
        b.add(o, both=True)


def box_haunch(b):
    # the two corners stand out as solid blocks with a wide mesh gap between them
    z0, z1 = b.H(0.06), b.H(0.90)
    b.shape(K.mirror(K.plateau([(0.50, z0), (0.92, z0), (0.92, z1), (0.54, z1)], 0.075, 0.006)))
    b.cut([S.trap(0, z0 + 0.006, z1 - 0.006, 0.95, 1.02, r=0.004)], depth=0.05, back='mesh_honeycomb', both=False)
    b.refl(0.68, 0.32, 0.20, 0.022)


# which ten each car gets, from plain to wild (labels are what the app shows)
DESIGNS = {
    'hatch': [('Stock', stock_rocket), ('Bubble', lambda b: pontoon(b, 0.085, line='trim_red')), ('Retro chrome', lambda b: chrome_blade(b, 0.52, 0.066, 0.05, 0.30)),
              ('Chevron', chevron), ('Rally plate', rally), ('Light bar', light_channel), ('Big bumper', impact), ('Black block', black_block),
              ('Stealth', facets), ('Bash bar', bash_bar)],
    'saloon': [('Stock', stock_ronin), ('Drawer', undercut), ('VIP', vip), ('Touring box', box_tail), ('Hollow', waist), ('Gills', gills),
               ('Kaido', kaido), ('Afterburner', jets), ('Katana', katana), ('Drift cage', tube_frame)],
    'coupe': [('Stock', stock_kitsune), ('Quarter chrome', lambda b: split_chrome(b, 0.38, 0.60, 0.070, 0.045)), ('Boat tail', boat_tail), ('Hoops', hoops),
              ('Dumpling', lambda b: pontoon(b, 0.072, 0.50)), ('Fox tail', fox_tail), ('Mesh tail', mesh_tail), ('Whiskers', whiskers), ('Nine ribs', ribs),
              ('Tube racer', lambda b: tube_frame(b, 'metal'))],
    'razor': [('Stock', stock_razor), ('Blades', blades), ('Neon grid', neon_tail), ('Boomerang', boomerang), ('Export bumper', lambda b: black_block(b, 0.095)),
              ('Turbines', turbine_row), ('Box haunch', box_haunch), ('Stealth', facets), ('Moonshot', lambda b: jets(b, 0.62, mat='metal_dark')), ('Skeleton', skeleton)],
    'muscle': [('Chrome blade', chrome_blade), ('Split chrome', split_chrome), ('Roll pan', roll_pan), ('Nerf bar', nerf_bar),
               ('Park bench', lambda b: impact(b, 0.105, 0.115, 0.55, 'trim_chrome', 'rubber')), ('Heavy brow', bustle), ('Strakes', slats), ('Knuckles', knuckles),
               ('Rocket sled', lambda b: jets(b, 0.60, mat='trim_chrome')), ('Wheelie bars', wheelie)],
}


def prepare(ctx):
    """Numbers every rear design reads."""
    ctx['rb_top_z'] = max(v.co.z for v in ctx['rb_stock'].verts if abs(v.co.x) < 0.35 and v.co.y < ctx['rear_face_y'] + 0.12) - 0.004
    ctx['rb_bvh'] = bvh_of_bm(ctx['rb_stock'])
    # the seam's height across the tail (it can fall away towards the corners)
    vs = [v.co for v in ctx['rb_stock'].verts if v.is_boundary and v.co.z > ZONE_Z + 0.06 and v.co.y < ctx['rear_face_y'] + 0.30]
    line = []
    for k in range(24):
        u = 0.04 * k
        near = [c.z for c in vs if abs(abs(c.x) - u) < 0.035]
        if near:
            line.append((u, min(near)))
    ctx['rb_top_line'] = line


def make_rb(ctx, code):
    label, fn = (ctx.get('rb_designs') or DESIGNS[CAR])[int(code[2:])]
    b = Tail(ctx, code)
    fn(b)
    return b.finish(label)


# ================================================================ diffusers
SIDE = ZONE_X - 0.018                          # where the outermost strake stands
LANES = {'c': (-0.138, 0.138), 'r': (0.352, 0.546), 'l': (-0.546, -0.352)}     # where exhausts can come out


def spread(a, b, n):
    return [lerp(a, b, i / n) for i in range(n + 1)]


class Under:
    """One diffuser being designed. `o` is always there; `fill[lane]` closes or dresses an exhaust outlet
    and is only shown while the fitted exhaust doesn't use that lane."""

    def __init__(self, ctx):
        self.ctx = ctx
        self.yb = ctx['rear_face_y']
        self.o = MB()
        self.fill = {k: MB() for k in LANES}

    def edge(self, x):
        """The stock tail's own line just above the opening."""
        p, _ = K.front_pt(self.ctx['rb_bvh'], min(abs(x), 0.70), ZONE_Z + 0.02, front=False)
        return p.y if p is not None else self.yb

    def add(self, mb, both=False, to=None):
        o = self.o if to is None else self.fill[to]
        o.extend(mb)
        if both:
            o.extend(mb.mirrored_x())

    def sheet(self, z, mat, ext=0.0, x0=-(ZONE_X - 0.012), x1=ZONE_X - 0.012, t=0.007, nx=48, ny=10, y0=None):
        """A moulded sheet: z(x, k) with k 0 at the front of the zone and 1 at the trailing edge."""
        y0 = ZONE_Y - 0.008 if y0 is None else y0
        ex = ext if callable(ext) else (lambda x: ext)
        rows = []
        for i in range(nx + 1):
            x = lerp(x0, x1, i / nx)
            ye = self.edge(x) - ex(x)
            rows.append([(x, lerp(y0, ye, j / ny), z(x, j / ny)) for j in range(ny + 1)])
        self.o.extend(shell(rows, mat, (0, 0, t)))

    def fin(self, x, mat, h=0.13, ext=0.0, z0=None, t=0.007, y0=None, h0=0.02, nose=0.0, both=True, holes=0, to=None):
        """An upright strake: h tall at the back, h0 at the front, reaching ext past the tail."""
        z0 = FLOOR if z0 is None else z0
        top = min(z0 + h, ZONE_Z - 0.008)
        ya, ye = (ZONE_Y - 0.008 if y0 is None else y0), self.edge(x) - ext
        pts = [(ya, z0)] + [(ye + nose, z0), (ye, z0 + nose * 0.5), (ye, top - nose * 0.4), (ye + nose * 0.8, top), (lerp(ya, ye, 0.55), top - 0.012), (ya, z0 + h0)]
        q = []
        for p in pts:
            if not q or (abs(p[0] - q[-1][0]) + abs(p[1] - q[-1][1])) > 1e-4:
                q.append(p)
        f = closed(mb_extrude_poly(q, -t / 2, t / 2, mat, plane='yz', at=x))
        for k in range(holes):
            y = ye + 0.050 + k * 0.066
            r = min(0.018, (top - z0) * 0.24)
            f.extend(mb_cyl((x - t / 2 - 0.0012, y, (z0 + top) / 2), (x + t / 2 + 0.0012, y, (z0 + top) / 2), r, 'trim_black', seg=16))
        self.add(f, both and to is None, to)

    def lane_fins(self, mat, centre, side, **kw):
        """Strakes that carry on across the outlets nothing comes out of."""
        for x in centre:
            self.fin(x, mat, to='c', **kw)
        for x in side:
            self.fin(x, mat, to='r', **kw)
            self.fin(-x, mat, to='l', **kw)

    def valance(self, mat, z0, proud=0.0, ribs=0, lip=0.0):
        """The bumper carried on down to its lower edge, with arched outlets for the exhausts."""
        zt = ZONE_Z - 0.002
        zh = min(FLOOR + 0.150, zt - 0.010)             # clears the tallest tip

        def own(x, z):
            for dz in (0.0, 0.01, 0.02, 0.03, 0.05, 0.08):
                p, _ = K.front_pt(self.ctx['rb_bvh'], math.copysign(ZONE_X + 0.010, x), z + dz, front=False)
                if p is not None:
                    return p.y
            return self.edge(x)

        def skin(xs, low, to=None):
            rows = []
            for x in xs:
                y = self.edge(x) + 0.003 - proud
                turn = smooth((abs(x) - (ZONE_X - 0.055)) / 0.050)       # out at its ends it meets the bumper's own curve
                zl = low(x)
                if zl > z0 + 0.05:
                    row = [(x, y, zt), (x, y, lerp(zt, zl, 0.5)), (x, y, zl), (x, y + 0.012, zl + 0.001), (x, y + 0.055, zl + 0.001), (x, y + 0.060, zl + 0.001)]
                else:
                    row = [(x, y, zt), (x, y - lip * 0.4, lerp(zt, z0, 0.55)), (x, y - lip, z0 + 0.030), (x, y - lip + 0.006, z0 + 0.013), (x, y - lip + 0.020, z0 + 0.003), (x, y + 0.060, z0)]
                row = [(px, min(ZONE_Y - 0.014, lerp(py, max(py, own(px, pz) + 0.002), turn)), pz) for (px, py, pz) in row]
                rows.append(row)
            sk = shell(rows, mat, None, 0.005)
            sk.v = [(q[0], q[1], min(q[2], zt)) for q in sk.v]            # its top edge stays under the bumper
            self.add(sk, to=to)
        # solid between the outlets, the arch over each outlet, and the plug for it
        W = ZONE_X - 0.004
        edges = [(-W, LANES['l'][0]), (LANES['l'][1], LANES['c'][0]), (LANES['c'][1], LANES['r'][0]), (LANES['r'][1], W)]
        for (a, c) in edges:
            skin(spread(a, c, 8), lambda x: z0)
        for k, (a, c) in LANES.items():
            R = 0.045

            def low(x, a=a, c=c):
                d = min(x - a, c - x)
                return zh - (R - math.sqrt(max(0.0, R * R - (R - d) ** 2)) if d < R else 0.0)
            bend = [R * (1 - math.cos(math.radians(9 * q))) for q in range(11)]       # even steps round each corner
            skin([a + d for d in bend] + spread(a + R, c - R, 6)[1:-1] + [c - d for d in reversed(bend)], low)
            skin(spread(a, c, 8), lambda x: z0, to=k)
            # the sides of the outlet run back into the dark
            for x, sx in ((a, 1), (c, -1)):
                y = self.edge(x) + 0.003 - proud
                # (shaped to stay behind the skin, which rolls under at the bottom)
                side = [(y + 0.002, zh - R), (y + 0.002, z0 + 0.036), (y + 0.010, z0 + 0.018), (y + 0.024, z0 + 0.007), (y + 0.078, z0 + 0.005), (y + 0.078, zh - R)]
                lo, hi = sorted((x, x - sx * 0.006))
                self.add(closed(mb_extrude_poly(side, lo, hi, mat, plane='yz')))
        for q in range(ribs):
            z = lerp(z0 + 0.036, zt - 0.010, (q + 0.5) / ribs)
            for (a, c) in edges[1:3]:
                rows = [[(x, self.edge(x) - proud - lip * 0.6 + dy, z + dz) for (dy, dz) in ((0.004, -0.004), (-0.010, -0.002), (-0.010, 0.002), (0.004, 0.004))] for x in [lerp(a + 0.014, c - 0.014, i / 6) for i in range(7)]]
                self.add(shell(rows, 'trim_gloss', None, 0.0))
        self.sheet(lambda x, k: z0 + 0.004, 'trim_black', ext=-0.050, t=0.006, ny=3)


def shell(rows, mat, up=None, t=0.0):
    """A sheet through rows of points, given thickness: `up` offsets the back skin, else it goes t inwards
    (forwards); t = 0 with no `up` closes each row into a solid bar."""
    o = MB()
    n, m = len(rows), len(rows[0])
    A = [[o.add_v(p) for p in r] for r in rows]
    if up is None and t == 0.0:
        for a, b in zip(A, A[1:]):
            for j in range(m):
                o.add_f((a[j], a[(j + 1) % m], b[(j + 1) % m], b[j]), mat)
        o.add_f(tuple(A[0]), mat)
        o.add_f(tuple(reversed(A[-1])), mat)
        return closed(o)
    if up is None:
        B = []
        for r in rows:
            q = []
            for j, p in enumerate(r):
                a, b = Vector(r[max(0, j - 1)]), Vector(r[min(m - 1, j + 1)])
                d = (b - a)
                nn = Vector((0, -d.z, d.y))
                nn = nn.normalized() if nn.length > 1e-9 else Vector((0, 1, 0))
                q.append(o.add_v(Vector(p) + nn * t))
            B.append(q)
    else:
        B = [[o.add_v((p[0] - up[0], p[1] - up[1], p[2] - up[2])) for p in r] for r in rows]
    for i in range(n - 1):
        for j in range(m - 1):
            o.add_f((A[i][j], A[i + 1][j], A[i + 1][j + 1], A[i][j + 1]), mat)
            o.add_f((B[i][j], B[i][j + 1], B[i + 1][j + 1], B[i + 1][j]), mat)
    rim = [(i, 0) for i in range(n - 1)] + [(n - 1, j) for j in range(m - 1)] + [(i, m - 1) for i in range(n - 1, 0, -1)] + [(0, j) for j in range(m - 1, 0, -1)]
    for a, b in zip(rim, rim[1:] + rim[:1]):
        o.add_f((A[a[0]][a[1]], B[a[0]][a[1]], B[b[0]][b[1]], A[b[0]][b[1]]), mat)
    return closed(o)


def make_diffuser(ctx, code):
    U = Under(ctx)
    i = int(code[2:])
    z0 = FLOOR
    if i == 0:
        label = 'Smooth'
        U.valance(PB, z0 + 0.012)
    elif i == 1:
        label = 'Black valance'
        U.valance('trim_black', z0 + 0.004, proud=0.004, ribs=4, lip=0.018)
    elif i == 2:
        label = 'Twin strake'
        U.sheet(lambda x, k: z0, 'trim_black', ext=0.012)
        U.fin(0.25, 'trim_satin', h=0.12, ext=0.020, t=0.014, nose=0.02)
        U.fin(SIDE, 'trim_black', h=0.12, ext=0.0, t=0.010, nose=0.02)
        U.lane_fins('trim_satin', (0.0,), (0.45,), h=0.12, ext=0.020, t=0.014, nose=0.02)
    elif i == 3:
        label = 'Sport'
        U.sheet(lambda x, k: z0, 'trim_gloss', ext=0.040)
        for x in (0.17, 0.25, 0.33):
            U.fin(x, 'trim_gloss', h=0.135, ext=0.050, t=0.009, nose=0.024)
        U.fin(SIDE, 'trim_gloss', h=0.135, ext=0.035, t=0.010, nose=0.024)
        U.lane_fins('trim_gloss', (-0.085, 0.0, 0.085), (0.41, 0.49), h=0.135, ext=0.050, t=0.009, nose=0.024)
        U.add(mb_box((0.25, U.edge(0.25) - 0.042, z0 + 0.010), (0.18, 0.006, 0.012), 'trim_red'), both=True)
    elif i == 4:
        label = 'Twin tunnel'
        # two smooth tunnels rise out of a carbon floor, one each side of the middle outlet
        def zz(x, k):
            q = (abs(x) - 0.246) / 0.096
            return z0 + (0.128 * smooth(k * 1.05) * (1 - q * q) ** 0.55 if abs(q) < 1 else 0.0)
        U.sheet(zz, 'carbon', ext=0.050, nx=100, ny=14)
        U.fin(0.246, 'carbon', h=0.10, ext=0.030, t=0.006, nose=0.02)
        U.fin(SIDE, 'carbon', h=0.13, ext=0.020, t=0.007, nose=0.03)
        U.lane_fins('carbon', (-0.07, 0.07), (0.45,), h=0.12, ext=0.040, t=0.007, nose=0.04)
    elif i == 5:
        label = 'Shark fins'
        U.sheet(lambda x, k: z0, 'trim_gloss', ext=0.030)
        def shark(x, e, to=None):
            ye = U.edge(x)
            zt = ZONE_Z - 0.010
            pts = [(ZONE_Y - 0.008, z0), (ye - 0.030, z0), (ye - e * 0.55, z0 + 0.020), (ye - e, zt - 0.012), (ye - e * 0.50, zt), (ye + 0.03, zt - 0.010), (ZONE_Y - 0.008, z0 + 0.02)]
            U.add(closed(mb_extrude_poly(pts, -0.006, 0.006, PB, plane='yz', at=x)), both=to is None, to=to)
        reach = lambda x: 0.155 - 0.170 * x
        for x in (0.165, 0.246, 0.327, SIDE):
            shark(x, reach(x))
        for x in (-0.082, 0.0, 0.082):
            shark(x, reach(abs(x)), 'c')
        for x in (0.408, 0.490):
            shark(x, reach(x), 'r')
            shark(-x, reach(x), 'l')
    elif i == 6:
        label = 'Formula'
        # a stepped carbon floor with a race rain light in each side
        U.sheet(lambda x, k: z0 - 0.002 + 0.0 * k, 'carbon', ext=0.080)
        for x in (0.160, 0.332):
            U.fin(x, 'carbon', h=0.14, ext=0.085, t=0.007, nose=0.03)
        U.fin(SIDE, 'carbon', h=0.14, ext=0.060, t=0.007, nose=0.03)
        U.lane_fins('carbon', (-0.075, 0.0, 0.075), (0.45,), h=0.14, ext=0.085, t=0.007, nose=0.03)
        zc = (z0 + ZONE_Z) / 2
        ye = U.edge(0.246) - 0.030
        U.add(mb_box((0.246, ye + 0.022, zc), (0.078, 0.050, 0.118), 'trim_black', bevel=0.008), both=True)
        for r in range(5):
            for c in range(3):
                U.add(mb_box((0.246 + (c - 1) * 0.022, ye - 0.004, zc + (r - 2) * 0.021), (0.016, 0.006, 0.015), 'lamp_red'), both=True)
        for k in range(3):
            U.add(mb_box((0.246, U.edge(0.246) - 0.075 + k * 0.012, z0 + 0.012 + k * 0.012), (0.160, 0.030, 0.005), 'carbon'), both=True)
    elif i == 7:
        label = 'Venetian'
        # stacked blades between end plates, each stepped back over the last
        U.sheet(lambda x, k: z0, 'carbon', ext=0.130)
        for x in (0.152, 0.340):
            U.fin(x, 'trim_gloss', h=0.15, ext=0.125, t=0.008, nose=0.03)
        U.fin(SIDE, 'trim_gloss', h=0.15, ext=0.105, t=0.008, nose=0.03)
        def blades(x, w, to=None):
            for k in range(4):
                z = z0 + 0.030 + 0.030 * k
                if z > ZONE_Z - 0.016:
                    break
                y = U.edge(x) - 0.095 + 0.022 * k
                bl = mb_box((0, 0, 0), (w, 0.062, 0.006), 'carbon', bevel=0.002)
                U.add(bl.transformed(Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(-16), 4, 'X')), to=to)
                U.add(mb_box((x, y - 0.030, z + 0.0085), (w, 0.004, 0.006), 'trim_red'), to=to)
        blades(0.246, 0.184)
        blades(-0.246, 0.184)
        blades(0.0, 0.276, 'c')
        blades(0.450, 0.190, 'r')
        blades(-0.450, 0.190, 'l')
    elif i == 8:
        label = 'GT race'
        U.sheet(lambda x, k: z0 - 0.002, 'carbon', ext=lambda x: 0.190 - 0.05 * (abs(x) / 0.6) ** 2)
        for x in (0.152, 0.215, 0.278, 0.340):
            U.fin(x, 'metal', h=0.15, ext=0.170, t=0.006, nose=0.045)
        U.fin(SIDE, 'carbon', h=0.16, ext=0.140, t=0.009, nose=0.03)
        U.lane_fins('metal', (-0.105, -0.035, 0.035, 0.105), (0.41, 0.48), h=0.15, ext=0.170, t=0.006, nose=0.045)
        for sx in (1, -1):
            U.add(mb_box((0.45 * sx, U.edge(0.45) - 0.150, z0 + 0.012), (0.20, 0.005, 0.026), 'trim_red'))
        U.add(mb_box((0.0, U.edge(0.0) - 0.184, z0 + 0.012), (0.28, 0.005, 0.026), 'trim_red'))
        for x in (0.246, -0.246):
            U.add(mb_cyl((x, U.edge(x) - 0.150, z0 + 0.004), (x, U.edge(x) + 0.03, ZONE_Z - 0.008), 0.006, 'metal', seg=10))
    else:
        label = 'Time attack'
        # far out behind the car, wider than the tail, drilled strakes and tall end plates
        env = ctx.get('rb_env') or [ctx['rb_bvh']]

        def under(x, y, z):
            for bv in env:
                h = bv.ray_cast(Vector((x, y, -1.0)), Vector((0, 0, 1)))
                if h[0] is not None:
                    z = min(z, h[0].z - 0.010)
            return z
        zl = min([z0 - 0.004] + [under(x, U.yb + dy, z0) for x in (0.64, 0.70, 0.76, 0.80, 0.815) for dy in (0.24, 0.18, 0.12, 0.10, 0.05, 0.0, -0.05, -0.1)])
        U.sheet(lambda x, k: lerp(z0 - 0.004, zl, smooth((abs(x) - (ZONE_X - 0.010)) / 0.03)), 'carbon', ext=0.300, x0=-0.800, x1=0.800, t=0.009, nx=64, y0=ZONE_Y - 0.008 if ZONE_Y < C.WHEELBASE_R - C.WHEEL_R - 0.10 else C.WHEELBASE_R - C.WHEEL_R - 0.10)
        U.lane_fins('carbon', (-0.10, -0.035, 0.035, 0.10), (0.41, 0.48), h=0.16, ext=0.285, t=0.006, nose=0.05, holes=3)
        for x in (0.152, 0.215, 0.278, 0.340, SIDE):
            U.fin(x, 'carbon', h=0.16, ext=0.285, t=0.006, nose=0.05, holes=3)
        yo = U.yb - 0.135                                      # behind every bumper
        ye = U.edge(0.70) - 0.305
        pts = [(U.yb + 0.10, zl - 0.03), (ye, zl - 0.03), (ye - 0.02, zl + 0.20), (yo - 0.02, zl + 0.16), (yo, zl + 0.012), (U.yb + 0.10, zl + 0.008)]

        U.add(closed(mb_extrude_poly(pts, -0.005, 0.005, 'trim_gloss', plane='yz', at=0.806)), both=True)
        for k in range(3):
            y = lerp(yo - 0.045, ye + 0.030, k / 2)
            U.add(mb_box((0.8118, y, zl + 0.098), (0.0012, 0.016, 0.075), 'trim_red'), both=True)
        for x in (0.246, -0.246):
            U.add(mb_cyl((x, U.edge(x) - 0.250, z0 + 0.004), (x, U.edge(x) + 0.03, ZONE_Z - 0.008), 0.006, 'metal', seg=10))
    return U.o, U.fill, label

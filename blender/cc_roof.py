"""Roof slot: sunroofs, scoops, fins, a light bar, a rack and a carbon skin, all shaped to each car's
own roof (paint_roof faces), and on the Kitsune two convertible tops (cc_tops).

Variants (`roof__rfNN`): rf00 stock (nothing added) .. rf07; rf08 soft top and rf09 targa hard top
come from cc_tops on cars whose spec sets CONVERTIBLE.
"""
import math
import bmesh
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from cc_lib import MB, mb_box, mb_cyl, mb_lathe, lerp

RF_CODES = ['rf00', 'rf01', 'rf02', 'rf03', 'rf04', 'rf05', 'rf06', 'rf07']
RF_LABELS = {
    'rf00': 'Stock roof', 'rf01': 'Tilting sunroof', 'rf02': 'Panoramic glass', 'rf03': 'Rally roof scoop',
    'rf04': 'Vortex fins', 'rf05': 'Light bar', 'rf06': 'Roof rack', 'rf07': 'Carbon roof',
    'rf08': 'Soft top', 'rf09': 'Targa hard top',
}


class Roof:
    """The car's roof: a BVH of its paint_roof faces, its extent and width along the car."""

    def __init__(self, obs):
        verts, polys, self.faces = [], [], []
        for ob in obs:
            me, mw = ob.data, ob.matrix_world
            for p in me.polygons:
                if me.materials[p.material_index].name != 'paint_roof':
                    continue
                off = len(verts)
                verts.extend([mw @ me.vertices[i].co for i in p.vertices])
                polys.append(list(range(off, off + len(p.vertices))))
        self.verts = verts
        self._polys = polys
        self.bvh = BVHTree.FromPolygons(verts, polys)
        ys = [v.y for v in verts]
        self.y0, self.y1 = min(ys), max(ys)        # rear and front edges
        self.len = self.y1 - self.y0
        self.yc = (self.y0 + self.y1) / 2
        # half width of the roof's flat-ish top (where the roof turns down at the cant rails)
        self._w = []
        for k in range(13):
            y = lerp(self.y0, self.y1, k / 12)
            xs = [abs(v.x) for v in verts if abs(v.y - y) < self.len / 14]
            self._w.append((y, max(xs) if xs else 0.5))

    def hw(self, y):
        w = self._w
        if y <= w[0][0]:
            return w[0][1]
        for (ya, wa), (yb, wb) in zip(w, w[1:]):
            if ya <= y <= yb:
                return lerp(wa, wb, (y - ya) / max(yb - ya, 1e-9))
        return w[-1][1]

    def hit(self, x, y):
        loc, n, _, _ = self.bvh.ray_cast(Vector((x, y, 3.0)), Vector((0, 0, -1)), 5.0)
        if loc is None:
            # off the edge: nearest point
            loc, n, _, _ = self.bvh.find_nearest(Vector((x, y, 1.2)))
        if n.z < 0:
            n = -n
        return loc, n

    def P(self, x, y, h):
        loc, n = self.hit(x, y)
        return loc + n * h


def squircle(a, b, n, t):
    c, s = math.cos(t), math.sin(t)
    return (a * math.copysign(abs(c) ** (2 / n), c), b * math.copysign(abs(s) ** (2 / n), s))


def squircle_pts(a, b, n, seg):
    """seg points evenly spaced along a superellipse (a plain parameter sweep bunches them at the
    corners and leaves long chords along the sides that would cut into a curved roof)."""
    N = 2000
    raw = [squircle(a, b, n, 2 * math.pi * i / N) for i in range(N + 1)]
    acc = [0.0]
    for p, q in zip(raw, raw[1:]):
        acc.append(acc[-1] + math.hypot(q[0] - p[0], q[1] - p[1]))
    out, j = [], 0
    for k in range(seg):
        L = acc[-1] * k / seg
        while acc[j + 1] < L:
            j += 1
        t = (L - acc[j]) / max(acc[j + 1] - acc[j], 1e-12)
        out.append((lerp(raw[j][0], raw[j + 1][0], t), lerp(raw[j][1], raw[j + 1][1], t)))
    return out


def pad(R, cx, cy, a, b, n, h, m, wall=None, rings=6, seg=56, h_edge=None, base=0.0012, wall_m=None):
    """A thin panel lying on the roof: superellipse outline (half sizes a across, b along), top h
    above the roof (h_edge at its rim), sides down to just above the roof."""
    o = MB()
    he = h if h_edge is None else h_edge
    c = o.add_v(R.P(cx, cy, h))
    ring = squircle_pts(a, b, n, seg)
    rows = []
    for k in range(1, rings + 1):
        f = k / rings
        hh = lerp(h, he, f ** 3)
        row = [o.add_v(R.P(cx + x * f, cy + y * f, hh)) for x, y in ring]
        rows.append(row)
    for j in range(seg):
        o.add_f((c, rows[0][j], rows[0][(j + 1) % seg]), m)
    for k in range(rings - 1):
        for j in range(seg):
            j2 = (j + 1) % seg
            o.add_f((rows[k][j], rows[k + 1][j], rows[k + 1][j2], rows[k][j2]), m)
    bot = [o.add_v(R.P(cx + x * 1.004, cy + y * 1.004, base)) for x, y in ring]
    for j in range(seg):
        j2 = (j + 1) % seg
        o.add_f((rows[-1][j], bot[j], bot[j2], rows[-1][j2]), wall_m or wall or m)
    return o


def ring_pad(R, cx, cy, a0, b0, a1, b1, n, h, m, seg=56, base=0.0016):
    """A flat frame on the roof between two superellipses."""
    o = MB()
    inner_t, outer_t, inner_b, outer_b = [], [], [], []
    r0, r1 = squircle_pts(a0, b0, n, seg), squircle_pts(a1, b1, n, seg)
    for j in range(seg):
        (x0, y0), (x1, y1) = r0[j], r1[j]
        inner_t.append(o.add_v(R.P(cx + x0, cy + y0, h)))
        outer_t.append(o.add_v(R.P(cx + x1, cy + y1, h)))
        inner_b.append(o.add_v(R.P(cx + x0 * 0.996, cy + y0 * 0.996, base)))
        outer_b.append(o.add_v(R.P(cx + x1 * 1.004, cy + y1 * 1.004, base)))
    for j in range(seg):
        j2 = (j + 1) % seg
        o.add_f((inner_t[j], outer_t[j], outer_t[j2], inner_t[j2]), m)
        o.add_f((outer_t[j], outer_b[j], outer_b[j2], outer_t[j2]), m)
        o.add_f((inner_b[j], inner_t[j], inner_t[j2], inner_b[j2]), m)
    return o


def strip(R, x0, x1, y, w, h, m, n=40, base=0.0008):
    """A low bar lying across the roof from x0 to x1 at y, w wide (half), h tall."""
    o = MB()
    rows = []
    for i in range(n + 1):
        x = lerp(x0, x1, i / n)
        rows.append([o.add_v(R.P(x, y + dy, hh)) for dy, hh in ((-w, base), (-w, h), (w, h), (w, base))])
    for i in range(n):
        for k in range(3):
            o.add_f((rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k]), m)
    o.add_f(list(reversed(rows[0])), m)
    o.add_f(rows[-1], m)
    return o


def frame_at(R, x, y):
    """Local frame on the roof at (x, y): origin on the surface, z = normal, y = forwards."""
    loc, n = R.hit(x, y)
    fwd = Vector((0, 1, 0))
    fwd = (fwd - n * fwd.dot(n)).normalized()
    side = fwd.cross(n).normalized()
    return Matrix((side, fwd, n)).transposed().to_4x4(), loc


def placed(mb, R, x, y, dz=0.0):
    M3, loc = frame_at(R, x, y)
    return mb.transformed(Matrix.Translation(loc + M3.to_3x3() @ Vector((0, 0, dz))) @ M3)


# ---------------------------------------------------------------- designs
def sunroof(R, panoramic=False, inset=0.0):
    o = MB()
    if panoramic:
        cy = R.yc - R.len * 0.02
        b = R.len * 0.5 - 0.055 - inset          # inset: for a roof whose corners round off early
        a = min(R.hw(cy) - 0.075, R.hw(cy + b * 0.8) - 0.07, R.hw(cy - b * 0.8) - 0.07) - inset
        n = 7
        o.extend(pad(R, cx=0, cy=cy, a=a, b=b, n=n, h=0.0035, m='roof_glass', wall='trim_black', rings=8, seg=72))
        o.extend(ring_pad(R, 0, cy, a, b, a + 0.014, b + 0.014, n, 0.004, 'trim_black', seg=128))
        # a slim bar across the middle where the two glass panels meet
        o.extend(strip(R, -a, a, cy, 0.009, 0.0045, 'trim_black'))
        return o
    # tilting sunroof: smoked glass panel, its rear edge popped up a touch, in a black frame
    cy = R.y1 - R.len * 0.36
    a = min(0.34, R.hw(cy) - 0.12)
    b = min(0.21, R.len * 0.24)
    o.extend(pad(R, 0, cy, a, b, 6, 0.0045, 'roof_glass', wall='trim_black', rings=7, seg=64))
    o.extend(ring_pad(R, 0, cy, a, b, a + 0.016, b + 0.016, 6, 0.005, 'trim_black', seg=64))
    # deflector lip along the front edge
    lip = MB()
    xs = [lerp(-a * 0.92, a * 0.92, k / 16) for k in range(17)]
    top, bot = [], []
    for x in xs:
        p = R.P(x, cy + b + 0.03, 0.0006)
        top.append(lip.add_v(p + Vector((0, -0.004, 0.012))))
        bot.append(lip.add_v(p))
    for k in range(16):
        lip.add_f((bot[k], bot[k + 1], top[k + 1], top[k]), 'trim_black')
        lip.add_f((top[k], top[k + 1], bot[k + 1], bot[k]), 'trim_black')
    o.extend(lip)
    return o


def scoop(R):
    """Rally roof scoop: a raised intake on the front of the roof, its mouth facing forwards."""
    o = MB()
    L, n = 0.40, 14
    yf = R.y1 - 0.07
    rows = []
    for i in range(n + 1):
        t = i / n
        y = yf - L * t
        hgt = 0.062 * (1 - t ** 1.6) + 0.0006
        w = lerp(0.15, 0.10, t)
        prof = []
        for k in range(9):
            u = k / 8
            ang = math.pi * u
            x = -math.cos(ang) * w
            # rounded top, sides flaring down to the roof
            z = hgt * (math.sin(ang) ** 0.45)
            prof.append(o.add_v(R.P(x, y, max(z, 0.0006))))
        rows.append(prof)
    for i in range(n):
        for k in range(8):
            o.add_f((rows[i][k], rows[i + 1][k], rows[i + 1][k + 1], rows[i][k + 1]), 'paint_roof')
    # mouth: a dark recess with a grille
    mouth = rows[0]
    back = []
    for k, vi in enumerate(mouth):
        p = Vector(o.v[vi])
        q = p + Vector((0, -0.07, 0))
        q.z = max(q.z - (0.008 if 0 < k < 8 else 0.0), R.P(q.x, q.y, 0.0015).z)
        back.append(o.add_v(q))
    for k in range(8):
        o.add_f((mouth[k + 1], mouth[k], back[k], back[k + 1]), 'mesh_dark')
    c = o.add_v(sum((Vector(o.v[v]) for v in back), Vector()) / len(back))
    for k in range(8):
        o.add_f((back[k + 1], back[k], c), 'mesh_dark')
    # lip around the mouth
    for k in range(1, 7):
        a, b = Vector(o.v[mouth[k]]), Vector(o.v[mouth[k + 1]])
        o.extend(mb_cyl(a + Vector((0, 0.002, 0)), b + Vector((0, 0.002, 0)), 0.005, 'trim_black', seg=6))
    return o


def fins(R):
    """Vortex generators: a row of small fins along the back of the roof."""
    o = MB()
    y = R.y0 + 0.075
    hw = R.hw(y) - 0.07
    n = 9
    for i in range(n):
        x = lerp(-hw, hw, i / (n - 1))
        fin = MB()
        # a right-angled triangle, 7 cm long and 4 cm tall, 5 mm thick
        pts = [(0.0, 0.0), (-0.07, 0.0), (-0.07, 0.04)]
        a = [fin.add_v((-0.0025, py, pz)) for (py, pz) in pts]
        b = [fin.add_v((0.0025, py, pz)) for (py, pz) in pts]
        fin.add_f((a[0], a[2], a[1]), 'paint_roof')
        fin.add_f((b[0], b[1], b[2]), 'paint_roof')
        for k in range(3):
            k2 = (k + 1) % 3
            fin.add_f((a[k], a[k2], b[k2], b[k]), 'paint_roof')
        base = mb_box((0, -0.035, 0.0015), (0.016, 0.08, 0.003), 'paint_roof')
        fin.extend(base)
        toe = math.radians(9) * (1 if x > 0 else -1) if abs(x) > 0.02 else 0.0
        fin = fin.transformed(Matrix.Translation((0, 0.035, 0)) @ Matrix.Rotation(toe, 4, 'Z') @ Matrix.Translation((0, -0.035, 0)))
        o.extend(placed(fin.transformed(Matrix.Translation((0, 0.035, 0.0008))), R, x, y))
    return o


def light_bar(R):
    """Four round spot lamps on a bar across the front of the roof."""
    o = MB()
    y = R.y1 - 0.10
    hw = min(R.hw(y) - 0.10, 0.52)
    bar = MB()
    bar.extend(mb_box((0, 0, 0.055), (hw * 2, 0.035, 0.03), 'trim_black', bevel=0.008))
    for s in (-1, 1):
        bar.extend(mb_box((s * (hw - 0.04), -0.01, 0.022), (0.04, 0.07, 0.04), 'trim_black', bevel=0.006))
    pods = 4
    for i in range(pods):
        x = lerp(-hw * 0.72, hw * 0.72, i / (pods - 1))
        # pod: a short can facing forwards with a clear lens and a glowing reflector
        c = (x, 0.012, 0.085)
        bar.extend(mb_lathe([(0.0, -0.05), (0.052, -0.05), (0.058, -0.04), (0.058, 0.01), (0.054, 0.016)],
                            'trim_black', seg=28, axis='y', center=c))
        bar.extend(mb_lathe([(0.0, 0.004), (0.05, 0.004)], 'lamp_led', seg=28, axis='y', center=c))
        bar.extend(mb_lathe([(0.052, 0.006), (0.03, 0.016), (0.0, 0.018)], 'lens_clear', seg=28, axis='y', center=c))
        bar.extend(mb_box((x, 0.0185, 0.085), (0.09, 0.003, 0.006), 'trim_black'))
        bar.extend(mb_box((x, -0.035, 0.05), (0.03, 0.03, 0.04), 'trim_black', bevel=0.005))
    o.extend(placed(bar.transformed(Matrix.Translation((0, 0, 0.0006))), R, 0, y))
    return o


def rack(R):
    """Roof rack: two rails on feet along the roof's edges, three crossbars."""
    o = MB()
    ya, yb = R.y0 + 0.10, R.y1 - 0.08     # the feet stay on the flat of the roof
    n = 12
    for s in (-1, 1):
        pts = []
        for i in range(n + 1):
            y = lerp(ya, yb, i / n)
            x = s * (R.hw(y) - 0.09)
            pts.append(R.P(x, y, 0.045))
        for a, b in zip(pts, pts[1:]):
            o.extend(mb_cyl(a, b, 0.011, 'trim_satin', seg=10))
        for i in (0, n // 2, n):
            y = lerp(ya, yb, i / n)
            x = s * (R.hw(y) - 0.09)
            o.extend(placed(mb_box((0, 0, 0.022), (0.03, 0.042, 0.045), 'trim_black', bevel=0.008)
                            .transformed(Matrix.Translation((0, 0, 0.003))), R, x, y))
        # the rails' ends turn down towards the roof and stop just short of it
        for p, y, dy in ((pts[0], ya, -0.02), (pts[-1], yb, 0.02)):
            q = R.P(s * (R.hw(y + dy) - 0.09), y + dy, 0.026)
            o.extend(mb_cyl(p, Vector((q.x, q.y, min(q.z, p.z - 0.01))), 0.011, 'trim_satin', seg=10))
    for t in (0.18, 0.5, 0.82):
        y = lerp(ya, yb, t)
        w = R.hw(y) - 0.09
        zl, zr = R.P(-w, y, 0.0).z, R.P(w, y, 0.0).z
        z = max(zl, zr) + 0.062
        o.extend(mb_box((0, y, z), (2 * w + 0.04, 0.032, 0.018), 'metal_dark', bevel=0.006))
    return o


def carbon_skin(R):
    """A carbon roof: a second skin laid over the roof panel."""
    o = MB()
    # rebuild faces from the BVH's polygons: lift each vertex along its averaged normal
    from collections import defaultdict
    acc = defaultdict(Vector)
    key = lambda p: (round(p.x, 5), round(p.y, 5), round(p.z, 5))
    for poly in R._polys:
        a, b, c = (R.verts[poly[0]], R.verts[poly[1]], R.verts[poly[2]])
        nn = (b - a).cross(c - a)
        if nn.z < 0:
            nn = -nn
        for i in poly:
            acc[key(R.verts[i])] += nn
    vid = {}
    for poly in R._polys:
        ids = []
        for i in poly:
            k = key(R.verts[i])
            if k not in vid:
                n = acc[k].normalized()
                vid[k] = o.add_v(R.verts[i] + n * 0.0016)
            ids.append(vid[k])
        a, b, c = (Vector(o.v[ids[0]]), Vector(o.v[ids[1]]), Vector(o.v[ids[2]]))
        if (b - a).cross(c - a).z < 0:
            ids = list(reversed(ids))
        o.add_f(ids, 'carbon')
    return o


def make_roof(R, code):
    if code == 'rf00':
        return MB()
    if code == 'rf01':
        return sunroof(R)
    if code == 'rf02':
        return sunroof(R, panoramic=True)
    if code == 'rf03':
        return scoop(R)
    if code == 'rf04':
        return fins(R)
    if code == 'rf05':
        return light_bar(R)
    if code == 'rf06':
        return rack(R)
    if code == 'rf07':
        return carbon_skin(R)
    raise KeyError(code)

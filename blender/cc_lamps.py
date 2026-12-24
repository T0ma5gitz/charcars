"""Swappable headlights and taillights.

Every car has a lens patch per lamp (`hole:headlight_r` ... in its body layout). A LampFrame maps that
patch to a flat 2D frame: u runs across the lamp towards the outside of the car, v runs up, and n is
the patch's mean outward normal. Designs are laid out in (u, v) and built from a few elements (round
reflectors, projectors, LED strips, rings, plates) that sit just under the lens, so no design ever
reaches beyond the lamp's own opening: every design fits every bumper, bonnet and grille.

The right-hand lamp is built and mirrored for the left. Materials:
  lamp_led      main beam (lights on)          lamp_red      tail / brake (tail lights on)
  lamp_sig      white light signature          lamp_sig_red  red light signature
  lamp_amber    indicators                     lamp_chrome   reverse lamps / reflectors
  lens_clear / lens_red / lens_smoke / lens_yellow    outer lenses
  lens_beam      a round headlight's own lens: glows with the lights on
The signature materials are switched on their own (photo mode's Signature toggle).

hl06 is the lamp that moves, and each car has its own: pop-ups that rise out of the bonnet (cc_popup),
shutters flush with the body, or folding doors in a deep-set face (hideaway). Its moving parts hang under
hinge empties `PopUp_*` whose local X is the hinge axis; the web app turns them by the empty's `open`
angle (radians) when the lights come on.
"""
import math
import bmesh
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

from cc_lib import MB, mb_lathe
import cc_shape as S
from cc_sculpt import strip

TAU = math.pi * 2


# ---------------------------------------------------------------- frame
class LampFrame:
    """2D layout frame for one lens patch (built from the right-hand patch)."""

    def __init__(self, bm, cell=0.004, face_dot=0.5):
        bm.normal_update()
        area, n, c = 0.0, Vector(), Vector()
        for f in bm.faces:
            a = f.calc_area()
            area += a
            n += f.normal * a
            c += f.calc_center_median() * a
        n.normalize()
        c /= max(area, 1e-9)
        h = Vector((0, 0, 1)).cross(n).normalized()
        if h.x < 0:
            h = -h
        up = n.cross(h).normalized()
        if up.z < 0:
            up = -up
        self.bm, self.n, self.h, self.up, self.c = bm, n, h, up, c
        self.shrink = 0.65
        self.bvh = BVHTree.FromBMesh(bm)
        us = [(v.co - c).dot(h) for v in bm.verts]
        vs = [(v.co - c).dot(up) for v in bm.verts]
        self.ub = (min(us), max(us))
        self.vb = (min(vs), max(vs))
        # rasterise the part of the patch that faces forward (the wrap round a corner is left out)
        self.cell = cell
        nu = int((self.ub[1] - self.ub[0]) / cell) + 3
        nv = int((self.vb[1] - self.vb[0]) / cell) + 3
        self.nu, self.nv = nu, nv
        self.inn = [[False] * nu for _ in range(nv)]
        outs = KDTree(nu * nv)
        k = 0
        for j in range(nv):
            for i in range(nu):
                u, v = self.cuv(i, j)
                p, nn = self.hit(u, v)
                ok = p is not None and nn.dot(n) > face_dot
                self.inn[j][i] = ok
                if not ok:
                    outs.insert((u, v, 0), k)
                    k += 1
        outs.balance()
        self.dist = [[0.0] * nu for _ in range(nv)]
        for j in range(nv):
            for i in range(nu):
                if self.inn[j][i]:
                    u, v = self.cuv(i, j)
                    self.dist[j][i] = outs.find((u, v, 0))[2] - cell * 0.5
        self._rects = {}

    # -- coordinates
    def cuv(self, i, j):
        return self.ub[0] + (i - 1) * self.cell, self.vb[0] + (j - 1) * self.cell

    def hit(self, u, v):
        o = self.c + self.h * u + self.up * v + self.n * 0.4
        p, nn, _, _ = self.bvh.ray_cast(o, -self.n, 1.0)
        return (p, nn) if p is not None else (None, None)

    def P(self, u, v, d=0.0):
        """Surface point at (u, v) pushed d along n (negative = into the lamp)."""
        p, _ = self.hit(u, v)
        if p is None:
            q = self.c + self.h * u + self.up * v
            near, _, _, _ = self.bvh.find_nearest(q)
            p = q + self.n * (near - self.c).dot(self.n)
        return p + self.n * d

    def depth_at(self, u, v):
        return (self.P(u, v) - self.c).dot(self.n)

    def D(self, u, v):
        i = int(round((u - self.ub[0]) / self.cell)) + 1
        j = int(round((v - self.vb[0]) / self.cell)) + 1
        if 0 <= j < self.nv and 0 <= i < self.nu:
            return self.dist[j][i]
        return -1.0

    def inside(self, u, v, m=0.0):
        return self.D(u, v) >= m

    def M(self, u, v, d=0.0, rot=0.0):
        """Matrix placing a local element (x across, y up, z out) at (u, v), d along n."""
        R = Matrix((self.h, self.up, self.n)).transposed().to_4x4()
        if rot:
            R = R @ Matrix.Rotation(rot, 4, 'Z')
        return Matrix.Translation(self.P(u, v, d)) @ R

    # -- regions
    def rect(self, m=0.01):
        """Largest axis-aligned rectangle of cells at least m inside -> (u0, u1, v0, v1)."""
        if m in self._rects:
            return self._rects[m]
        nu, nv = self.nu, self.nv
        hgt = [0] * nu
        best = (0, None)
        for j in range(nv):
            for i in range(nu):
                hgt[i] = hgt[i] + 1 if self.dist[j][i] >= m else 0
            st = []
            for i in range(nu + 1):
                hh = hgt[i] if i < nu else 0
                start = i
                while st and st[-1][1] >= hh:
                    s0, s1 = st.pop()
                    a = s1 * (i - s0)
                    if a > best[0]:
                        best = (a, (s0, i - 1, j - s1 + 1, j))
                    start = s0
                st.append((start, hh))
        i0, i1, j0, j1 = best[1]
        u0, v0 = self.cuv(i0, j0)
        u1, v1 = self.cuv(i1, j1)
        self._rects[m] = (u0, u1, v0, v1)
        return self._rects[m]

    def star(self, m=0.01, n=64):
        """Star-shaped outline of the region at least m inside, around the centre of rect(m)."""
        u0, u1, v0, v1 = self.rect(m)
        cu, cv = (u0 + u1) / 2, (v0 + v1) / 2
        out = []
        for k in range(n):
            a = TAU * k / n
            du, dv = math.cos(a), math.sin(a)
            r = 0.0
            while r < 0.6 and self.inside(cu + du * (r + self.cell * 0.5), cv + dv * (r + self.cell * 0.5), m):
                r += self.cell * 0.5
            out.append((cu + du * r, cv + dv * r))
        for _ in range(2):
            out = [((out[k - 1][0] + 2 * out[k][0] + out[(k + 1) % n][0]) / 4,
                    (out[k - 1][1] + 2 * out[k][1] + out[(k + 1) % n][1]) / 4) for k in range(n)]
        return out

    def span(self, v, m=0.01):
        """(u_min, u_max) of the region at least m inside along the row v."""
        us = [self.ub[0] + i * self.cell * 0.5 for i in range(int((self.ub[1] - self.ub[0]) / (self.cell * 0.5)) + 1)]
        ins = [u for u in us if self.inside(u, v, m)]
        return (min(ins), max(ins)) if ins else (0.0, 0.0)

    def top(self, u, m=0.01):
        v = self.vb[1]
        while v > self.vb[0] and not self.inside(u, v, m):
            v -= self.cell * 0.5
        return v

    def bottom(self, u, m=0.01):
        v = self.vb[0]
        while v < self.vb[1] and not self.inside(u, v, m):
            v += self.cell * 0.5
        return v

    def uv_of(self, p):
        d = Vector(p) - self.c
        return d.dot(self.h), d.dot(self.up)


# ---------------------------------------------------------------- element primitives (local: z out)
def _ring_pts(r, seg, a0=0.0, a1=TAU):
    full = abs(a1 - a0 - TAU) < 1e-6
    cnt = seg if full else seg + 1
    return [(r * math.cos(a0 + (a1 - a0) * k / seg), r * math.sin(a0 + (a1 - a0) * k / seg)) for k in range(cnt)], full


ZV = Vector((0, 0, 1))


def disc(r, mat, z=0.0, seg=24):
    o = MB()
    c = o.add_v((0, 0, z))
    pts, _ = _ring_pts(r, seg)
    idx = [o.add_v((x, y, z)) for x, y in pts]
    for k in range(seg):
        o.add_f((c, idx[k], idx[(k + 1) % seg]), mat)
    return orient(o, ZV)


def annulus(r0, r1, mat, z=0.0, seg=28, a0=0.0, a1=TAU):
    o = MB()
    p0, full = _ring_pts(r0, seg, a0, a1)
    p1, _ = _ring_pts(r1, seg, a0, a1)
    i0 = [o.add_v((x, y, z)) for x, y in p0]
    i1 = [o.add_v((x, y, z)) for x, y in p1]
    for k in range(seg):
        k2 = (k + 1) % len(i0)
        o.add_f((i0[k], i1[k], i1[k2], i0[k2]), mat)
    return orient(o, ZV)


def tube(r, z0, z1, mat, seg=28, mode='out'):
    o = MB()
    pts, _ = _ring_pts(r, seg)
    a = [o.add_v((x, y, z0)) for x, y in pts]
    b = [o.add_v((x, y, z1)) for x, y in pts]
    for k in range(seg):
        k2 = (k + 1) % seg
        o.add_f((a[k], a[k2], b[k2], b[k]), mat)
    return orient(o, ZV, mode)


def ring(r0, r1, z0, z1, mat, seg=28):
    """Solid ring (bezel): front face at z1, outer and inner walls down to z0."""
    o = annulus(r0, r1, mat, z1, seg)
    o.extend(tube(r1, z0, z1, mat, seg))
    o.extend(tube(r0, z0, z1, mat, seg, 'in'))
    return o


def cup(r, depth, mat, z=0.0, seg=28, rings=5):
    """Reflector bowl, rim at z, bottom at z - depth (paraboloid)."""
    prof = [(r * (1 - i / rings), z - depth * (1 - (1 - i / rings) ** 2) * 1.0) for i in range(rings + 1)]
    prof = [(rr, zz) for rr, zz in prof]
    # lathe around local z: mb_lathe axis='z' puts (r, a) at (r cos, r sin, a)
    return orient(mb_lathe([(max(rr, 1e-4), zz) for rr, zz in prof], mat, seg=seg, axis='z'), ZV, 'in')


def dome(r, hgt, mat, z=0.0, seg=28, rings=4):
    prof = [(r * (1 - i / rings), z + hgt * (1 - (1 - i / rings) ** 2)) for i in range(rings + 1)]
    return orient(mb_lathe([(max(rr, 1e-4), zz) for rr, zz in prof], mat, seg=seg, axis='z'), ZV)


def flat_poly(poly, mat, z=0.0):
    """Flat convex-ish polygon (fan from centroid)."""
    o = MB()
    cu = sum(p[0] for p in poly) / len(poly)
    cv = sum(p[1] for p in poly) / len(poly)
    c = o.add_v((cu, cv, z))
    idx = [o.add_v((u, v, z)) for u, v in poly]
    for k in range(len(idx)):
        o.add_f((c, idx[k], idx[(k + 1) % len(idx)]), mat)
    return orient(o, ZV)


def slab(poly, z0, z1, mat, side=None):
    o = flat_poly(poly, mat, z1)
    n = len(poly)
    a = [o.add_v((u, v, z0)) for u, v in poly]
    b = [o.add_v((u, v, z1)) for u, v in poly]
    for k in range(n):
        k2 = (k + 1) % n
        o.add_f((a[k], a[k2], b[k2], b[k]), side or mat)
    return orient(o, ZV)


def projector(r, mat_core='lamp_led', z=0.0, barrel=0.03, bezel='trim_chrome'):
    """Projector: chrome barrel, black shroud, lit core and a clear dome lens. Front at z."""
    o = MB()
    o.extend(ring(r * 0.86, r, z - barrel, z, bezel))
    o.extend(annulus(r * 0.6, r * 0.86, 'trim_black', z - 0.006))
    o.extend(disc(r * 0.6, mat_core, z - 0.012))
    o.extend(dome(r * 0.78, r * 0.32, 'lens_clear', z - 0.006))
    return o


def round_lamp(r, core='lamp_led', z=0.0, lens='lens_clear', cup_mat='trim_chrome', bezel='trim_chrome',
               bulb=0.26, cup_depth=0.45):
    """Round sealed-beam style lamp: bezel, reflector bowl, bulb and a domed lens. A headlight's lens
    (`lens_beam`) glows all over with the lights on."""
    if core == 'lamp_led' and lens == 'lens_clear':
        lens = 'lens_beam'
    o = MB()
    o.extend(ring(r, r + 0.006, z - 0.02, z, bezel, seg=32))
    o.extend(cup(r, r * cup_depth, cup_mat, z - 0.004, seg=32))
    o.extend(dome(r * bulb, r * bulb * 0.8, core, z - 0.004 - r * cup_depth * 0.8, seg=16))
    o.extend(dome(r, r * 0.14, lens, z - 0.006, seg=32))
    return o


# ---------------------------------------------------------------- surface-following parts
def led_path(F, pts, d, mat, w=0.0035, thick=0.003, n=None):
    """LED strip along a (u, v) polyline, sitting d below the lens."""
    path = []
    dense = []
    for (a, b) in zip(pts, pts[1:]):
        L = math.hypot(b[0] - a[0], b[1] - a[1])
        k = max(1, int(L / 0.008))
        for i in range(k):
            t = i / k
            dense.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
    dense.append(pts[-1])
    ps = [F.P(u, v, d - thick) for u, v in dense]
    for i, p in enumerate(ps):
        q0, q1 = ps[max(0, i - 1)], ps[min(len(ps) - 1, i + 1)]
        path.append((p, F.n, q1 - q0))
    return strip(path, w, thick, mat)


def led_loop(F, poly, d, mat, w=0.003, thick=0.003):
    return led_path(F, list(poly) + [poly[0]], d, mat, w, thick)


def plate(F, poly, d, mat, res=0.014):
    """Surface-following sheet over a (u, v) polygon, d along n from the surface (negative = inside).
    Rows are clipped to the polygon exactly, so its outline is smooth."""
    o = MB()
    vs = [p[1] for p in poly]
    va, vb = min(vs) + 1e-4, max(vs) - 1e-4
    nv = max(2, int((vb - va) / res) + 1)
    us = [p[0] for p in poly]
    nu = max(2, int((max(us) - min(us)) / res) + 1)
    rows = []
    for j in range(nv + 1):
        v = va + (vb - va) * j / nv
        sp = S.hspans(poly, v)
        if not sp:
            rows.append(None)
            continue
        a, b = sp[0][0], sp[-1][1]
        rows.append([o.add_v(F.P(a + (b - a) * i / nu, v, d)) for i in range(nu + 1)])
    for r0, r1 in zip(rows, rows[1:]):
        if r0 is None or r1 is None:
            continue
        for i in range(nu):
            o.add_f((r0[i], r0[i + 1], r1[i + 1], r1[i]), mat)
    return o


def plate_holes(F, d, mat, holes, res=0.007):
    """Sheet over the whole lens patch with round holes (u, v, r) left open. Cells inside a hole are
    dropped and the vertices around it are pushed out onto the circle; vertices off the patch are
    pulled onto its edge, so both outlines stay clean."""
    o = MB()
    u0, u1 = F.ub
    v0, v1 = F.vb
    nu = int((u1 - u0) / res) + 2
    nv = int((v1 - v0) / res) + 2
    vid = {}

    def V(i, j):
        if (i, j) not in vid:
            u, v = u0 + i * res, v0 + j * res
            for hu, hv, hr in holes:
                dd = math.hypot(u - hu, v - hv)
                if dd < hr:
                    u, v = hu + (u - hu) / max(dd, 1e-6) * hr, hv + (v - hv) / max(dd, 1e-6) * hr
            p, _ = F.hit(u, v)
            if p is None:
                p, _, _, _ = F.bvh.find_nearest(F.c + F.h * u + F.up * v)
            vid[(i, j)] = o.add_v(p + F.n * d)
        return vid[(i, j)]

    for j in range(nv):
        for i in range(nu):
            u, v = u0 + (i + 0.5) * res, v0 + (j + 0.5) * res
            corners = [(u0 + (i + a) * res, v0 + (j + b) * res) for a, b in ((0, 0), (1, 0), (1, 1), (0, 1))]
            if all(F.hit(cu, cv)[0] is None for cu, cv in corners):
                continue
            if any(math.hypot(u - hu, v - hv) < hr for hu, hv, hr in holes):
                continue
            o.add_f((V(i, j), V(i + 1, j), V(i + 1, j + 1), V(i, j + 1)), mat)
    return o


def clip_u(poly, u, keep_right=True):
    sw = [(v, w) for w, v in poly]
    return [(w, v) for v, w in clip_v(sw, u, keep_right)]


def clip_v(poly, v, keep_above=True):
    """Clip a polygon by the line v = const."""
    out = []
    n = len(poly)
    ins = (lambda p: p[1] >= v) if keep_above else (lambda p: p[1] <= v)
    for k in range(n):
        a, b = poly[k], poly[(k + 1) % n]
        ia, ib = ins(a), ins(b)
        if ia:
            out.append(a)
        if ia != ib:
            t = (v - a[1]) / (b[1] - a[1])
            out.append((a[0] + (b[0] - a[0]) * t, v))
    return out


def wrap_faces(F, mat, offset, pred=None, dot=0.5):
    """Copy the lens-patch faces that wrap round the corner (not facing along n)."""
    from cc_details import bm_faces_mb
    return bm_faces_mb(F.bm, mat, offset=offset, filt=lambda f: f.normal.dot(F.n) <= dot and
                       (pred is None or pred(*F.uv_of(f.calc_center_median()))))


def faces_by(F, bm, mat, offset, pred):
    """Copy lens-patch faces whose projected centre (u, v) passes pred."""
    from cc_details import bm_faces_mb
    return bm_faces_mb(bm, mat, offset=offset, filt=lambda f: pred(*F.uv_of(f.calc_center_median())))


# ---------------------------------------------------------------- orientation
def orient(mb, n, mode='out'):
    """Make faces visible from outside the lamp. 'out'/'in': faces that face along n point out (+n);
    walls point away from / towards the part's centre. 'all': the whole part is flipped or not by
    the majority of its n-facing faces (for strips and sheets, which are consistently wound)."""
    if not mb.f:
        return mb
    cen = Vector()
    for p in mb.v:
        cen += Vector(p)
    cen /= len(mb.v)
    info = []
    for f in mb.f:
        ps = [Vector(mb.v[i]) for i in f]
        nn = Vector()
        for i in range(len(ps)):
            nn += ps[i].cross(ps[(i + 1) % len(ps)])
        fc = sum(ps, Vector()) / len(ps)
        info.append((nn.normalized() if nn.length > 1e-14 else None, fc))
    if mode == 'all':
        score = sum((1 if nn.dot(n) > 0 else -1) for nn, _ in info if nn is not None and abs(nn.dot(n)) > 0.3)
        if score < 0:
            mb.f = [tuple(reversed(f)) for f in mb.f]
        return mb
    nf = []
    for f, (nn, fc) in zip(mb.f, info):
        if nn is None:
            nf.append(f)
            continue
        k = nn.dot(n)
        if abs(k) > 0.3:
            flip = k < 0
        else:
            lat = fc - cen
            lat -= n * lat.dot(n)
            s = nn.dot(lat)
            flip = (s < 0) if mode == 'out' else (s > 0)
        nf.append(tuple(reversed(f)) if flip else f)
    mb.f = nf
    return mb


class Lamp:
    """Accumulates the elements of one lamp. Primitives come pre-oriented; sheets, strips and copies
    of the lens patch are oriented as they are added."""

    def __init__(self, F):
        self.F = F
        self.mb = MB()

    def add(self, mb, mode='all'):
        self.mb.extend(orient(mb, self.F.n, mode) if mode else mb)
        return self

    def at(self, el, u, v, d=0.0, rot=0.0):
        M = self.F.M(u, v, d, rot=rot)
        o = el.transformed(M)
        if M.determinant() < 0:            # a front lamp's (across, up, out) axes are left-handed
            o.f = [tuple(reversed(f)) for f in o.f]
        self.mb.extend(o)
        return self


def housing(F, depth, back='trim_black', wall='trim_black'):
    from cc_details import recess
    return recess(F.bm, depth, wall, back, shrink=F.shrink, inset=0.003)


# ---------------------------------------------------------------- headlights
HL_CODES = ['hl%02d' % i for i in range(10)]
TL_CODES = ['tl%02d' % i for i in range(10)]
HL_LABELS = {'hl00': 'Factory', 'hl01': 'Twin Round', 'hl02': 'Quad Projector', 'hl03': 'Slit LED',
             'hl04': 'Angel Eyes', 'hl05': 'Twin Eye GT', 'hl06': 'Pop-Up', 'hl07': 'Rally Yellow',
             'hl08': 'Retro Square', 'hl09': 'Laser Blade'}
TL_LABELS = {'tl00': 'Factory', 'tl01': 'Quad Rounds', 'tl02': 'Roadster Grid', 'tl03': 'Smoked LED',
             'tl04': 'Clear Rounds', 'tl05': 'Honeycomb', 'tl06': '3D Blades', 'tl07': 'Halo Ring',
             'tl08': 'Retro Chrome', 'tl09': 'Race Strips'}


def lens(F, mat):
    from cc_details import bm_faces_mb
    return bm_faces_mb(F.bm, mat, offset=0.0005)


def head_design(F, code):
    """Right-hand headlight for one design (not hl00/hl06). Returns an MB."""
    L = Lamp(F)
    u0, u1, v0, v1 = F.rect(0.012)
    W, H = u1 - u0, v1 - v0
    uc, vc = (u0 + u1) / 2, (v0 + v1) / 2
    star = F.star(0.01)
    if code == 'hl01':          # twin round: two chrome reflector bowls, sig crescents under them
        L.add(lens(F, 'lens_clear')).add(housing(F, 0.05, 'trim_black'), 'in')
        r = min(H * 0.4, W * 0.2)
        for t, rr in ((0.27, r * 0.92), (0.72, r)):
            u = u0 + W * t
            v = vc + H * 0.06
            L.at(round_lamp(rr, bulb=0.22), u, v, -0.008)
            L.at(annulus(rr + 0.009, rr + 0.0145, 'lamp_sig', 0, 24, math.radians(205), math.radians(335)), u, v, -0.006)
        L.add(plate(F, star, -0.03, 'trim_black'))
    elif code == 'hl02':        # quad projector with LED lashes over each
        L.add(lens(F, 'lens_clear')).add(housing(F, 0.05, 'trim_gloss'), 'in')
        r = min(H * 0.27, W * 0.095)
        for k in range(4):
            u = u0 + W * (0.13 + 0.245 * k)
            v = vc - H * 0.08
            L.at(projector(r), u, v, -0.008)
            L.add(led_path(F, [(u - r * 0.9, v + r + 0.012), (u + r * 0.9, v + r + 0.02)], -0.006, 'lamp_sig', w=0.0026))
        L.add(plate(F, star, -0.032, 'trim_gloss'))
    elif code == 'hl03':        # slit: smoked, blacked out, one thin LED line along the top edge
        L.add(lens(F, 'lens_smoke')).add(housing(F, 0.05, 'trim_gloss'), 'in')
        pts = [(u, F.top(u, 0.014) - 0.012) for u in [u0 + W * t for t in (0.0, 0.2, 0.4, 0.6, 0.8, 1.0)]]
        L.add(led_path(F, pts, 0.0022, 'lamp_sig', w=0.0042))   # let into the lens: smoke would grey it
        r = min(H * 0.3, W * 0.12)
        L.at(projector(r, bezel='trim_satin'), u1 - r * 1.4, vc - H * 0.15, -0.008)
        L.add(plate(F, star, -0.034, 'trim_gloss'))
    elif code == 'hl04':        # angel eyes: two projectors ringed by halos
        L.add(lens(F, 'lens_clear')).add(housing(F, 0.05, 'trim_black'), 'in')
        r = min(H * 0.26, W * 0.13)
        for t in (0.28, 0.72):
            u = u0 + W * t
            L.at(projector(r), u, vc, -0.01)
            L.at(ring(r * 1.45, r * 1.45 + 0.0055, -0.006, 0, 'lamp_sig', seg=36), u, vc, -0.008)
            L.at(annulus(r * 1.45 + 0.0055, r * 1.8, 'trim_chrome', 0, 36), u, vc, -0.014)
        L.add(plate(F, star, -0.03, 'trim_black'))
    elif code == 'hl05':        # twin eye GT: angular twin projectors with a boomerang LED below
        L.add(lens(F, 'lens_clear')).add(housing(F, 0.055, 'trim_black'), 'in')
        r = min(H * 0.27, W * 0.13)
        L.at(round_lamp(r * 1.05, bulb=0.2, cup_depth=0.35), u0 + W * 0.27, vc + H * 0.12, -0.008)
        L.at(projector(r * 0.92), u0 + W * 0.63, vc + H * 0.12, -0.008)
        vb = v0 + 0.012
        L.add(led_path(F, [(u0 + 0.004, vb + 0.01), (u0 + W * 0.12, vb), (u0 + W * 0.82, vb),
                           (u1 - 0.006, vb + H * 0.5)], -0.006, 'lamp_sig', w=0.0032))
        ab = [(u1 - W * 0.1, v1 - H * 0.42), (u1 - 0.002, v1 - H * 0.42), (u1 - 0.002, v1 - 0.004), (u1 - W * 0.1, v1 - 0.004)]
        L.add(plate(F, ab, -0.01, 'lamp_amber', res=0.006))
        L.add(plate(F, star, -0.034, 'trim_chrome'))
    elif code == 'hl07':        # rally: two big yellow rounds on a black face, white DRL strip below
        L.add(lens(F, 'lens_clear')).add(housing(F, 0.05, 'trim_black'), 'in')
        r = min(H * 0.42, W * 0.22)
        for t in (0.26, 0.74):
            u = u0 + W * t
            L.at(round_lamp(r * 0.94, lens='lens_yellow', bezel='trim_chrome', bulb=0.24), u, vc + H * 0.05, -0.008)
        L.add(led_path(F, [(u0 + W * 0.08, v0 + 0.006), (u1 - W * 0.08, v0 + 0.006)], -0.006, 'lamp_sig', w=0.0024))
        L.add(plate(F, star, -0.042, 'trim_black'))
    elif code == 'hl08':        # retro square: two rectangular chrome reflectors, full-width parker
        L.add(lens(F, 'lens_clear')).add(housing(F, 0.05, 'trim_black'), 'in')
        hh = H * 0.34
        for t in (0.26, 0.74):
            u = u0 + W * t
            ww = W * 0.22
            box = S.rect(0, 0, ww * 2, hh * 2, 0.006)
            el = slab(box, -0.025, -0.022, 'trim_chrome')
            b = 0.006                       # the chrome surround: four bars round an open reflector
            for cx, cy, bw, bh in ((0, hh + b / 2, ww * 2 + b * 2, b), (0, -hh - b / 2, ww * 2 + b * 2, b),
                                   (ww + b / 2, 0, b, hh * 2), (-ww - b / 2, 0, b, hh * 2)):
                el.extend(slab([(cx - bw / 2, cy - bh / 2), (cx + bw / 2, cy - bh / 2), (cx + bw / 2, cy + bh / 2), (cx - bw / 2, cy + bh / 2)],
                               -0.024, -0.003, 'trim_chrome'))
            for k in range(-3, 4):
                y = k * hh * 0.27
                el.extend(slab(S.rect(0, y, ww * 1.9, 0.0018), -0.0105, -0.009, 'trim_satin'))
            for k in range(-4, 5):
                el.extend(slab(S.rect(k * ww * 0.21, 0, 0.0014, hh * 1.9), -0.011, -0.0095, 'trim_satin'))
            el.extend(dome(min(ww, hh) * 0.42, 0.006, 'lamp_led', -0.021, 20))
            el.extend(annulus(min(ww, hh) * 0.42, min(ww, hh) * 0.52, 'trim_black', -0.0215, 20))
            el.extend(flat_poly(box, 'lens_beam', -0.006))
            L.at(el, u, vc + H * 0.12, 0.0)
        L.add(led_path(F, [(u0 + 0.006, v0 + 0.008), (u1 - 0.006, v0 + 0.008)], -0.006, 'lamp_sig', w=0.0042))
        L.add(plate(F, star, -0.03, 'trim_black'))
    elif code == 'hl09':        # laser blade: hooked LED blades and one projector
        L.add(lens(F, 'lens_clear')).add(housing(F, 0.05, 'trim_gloss'), 'in')
        r = min(H * 0.28, W * 0.12)
        L.at(projector(r), u1 - W * 0.2, vc + H * 0.08, -0.008)
        for k in range(4):
            ua = u0 + W * (0.06 + 0.14 * k)
            L.add(led_path(F, [(ua, v1 - 0.006), (ua + W * 0.07, vc - H * 0.05), (ua + W * 0.22, v0 + 0.006)],
                           -0.006 - 0.003 * k, 'lamp_sig', w=0.0024))
        L.add(plate(F, star, -0.03, 'trim_gloss'))
    return L.mb


def hideaway(F, inset):
    """The pop-up for a face with deep-set lamps: twin round lamps behind two body-coloured doors just
    inside the tunnel's mouth. The upper one folds back under the roof of the tunnel, the lower one onto
    its floor. Returns (fixed MB, [(door MB, hinge point, open angle)])"""
    fixed = head_design(F, 'hl01')
    u0, u1, v0, v1 = F.rect(0.006)
    full = F.star(0.012)
    vm = (min(v for _, v in full) + max(v for _, v in full)) / 2
    return fixed, half_doors(F, full, vm, Vector((0, inset - 0.014, 0)))


def half_doors(F, full, vm, fwd):
    """Two painted doors that fill the lamp opening between them, meeting at v = vm, moved forward by `fwd`.
    Each folds in about its outer edge. Returns [(door MB, hinge point, open angle)]."""
    from cc_body import shrink_boundary
    T = 0.006
    doors = []
    mid = F.c + F.up * vm
    for up in (True, False):
        bm = F.bm.copy()
        shrink_boundary(bm, 0.004)
        side = F.up if up else -F.up
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=mid + side * 0.0012,
                               plane_no=side, clear_inner=True)
        bm.normal_update()
        m = MB()
        vi = {v: (m.add_v(v.co + fwd), m.add_v(v.co + fwd - F.n * T)) for v in bm.verts}
        for f in bm.faces:
            m.add_f([vi[v][0] for v in f.verts], 'paint_body')
            m.add_f([vi[v][1] for v in reversed(f.verts)], 'trim_black')
        far = max((v.co - mid).dot(side) for v in bm.verts)
        for e in bm.edges:
            if e.is_boundary:
                a, b = e.verts
                # a bright edge where the two doors meet
                seam = max((v.co - mid).dot(side) for v in e.verts) < 0.003
                m.add_f((vi[a][0], vi[b][0], vi[b][1], vi[a][1]), 'trim_chrome' if seam else 'trim_black')
        out = [v.co for v in bm.verts if (v.co - mid).dot(side) > far - 0.012]
        hinge = sum(out, Vector()) / len(out) + side * (far - sum((p - mid).dot(side) for p in out) / len(out) - 0.003) - F.n * T + fwd
        bm.free()
        doors.append((m, hinge, math.radians(-84 if up else 84)))
    return doors


# ---------------------------------------------------------------- taillights
def tail_design(F, code):
    L = Lamp(F)
    u0, u1, v0, v1 = F.rect(0.01)
    W, H = u1 - u0, v1 - v0
    uc, vc = (u0 + u1) / 2, (v0 + v1) / 2
    star = F.star(0.008)
    tall = H > 1.5 * W          # an upright cluster: what sits side by side elsewhere is stacked here
    if code == 'tl01':          # quad rounds: two big round lamps per side on a gloss black garnish
        r = min(H * 0.46, W * 0.235)
        cs = [(u0 + W * 0.255, vc), (u0 + W * 0.745, vc)]
        if tall:
            r = min(H * 0.225, W * 0.43)
            cs = [(uc, vc + H * 0.24), (uc, vc - H * 0.24)]
        L.add(plate_holes(F, 0.0005, 'trim_gloss', [(u, v, r + 0.003) for u, v in cs]))
        L.add(housing(F, 0.05, 'trim_black'), 'in')
        for u, v in cs:
            el = MB()
            el.extend(ring(r - 0.002, r + 0.007, -0.022, 0.0012, 'trim_chrome', seg=32))
            el.extend(annulus(r * 0.56, r - 0.002, 'lamp_sig_red', -0.01, 40))
            el.extend(annulus(r * 0.47, r * 0.56, 'trim_chrome', -0.012, 40))
            el.extend(dome(r * 0.47, r * 0.08, 'lamp_red', -0.016, 32))
            el.extend(disc(r * 0.1, 'lamp_chrome', -0.016 + r * 0.08 + 0.0005, 12))
            el.extend(dome(r - 0.002, r * 0.1, 'lens_clear', -0.006, 40))
            L.at(el, u, v, 0.0)
    elif code == 'tl02':        # roadster grid: red, amber and clear bands split into cells
        vr, va = v0 + H * 0.5, v0 + H * 0.24
        L.add(faces_by(F, F.bm, 'lens_red', 0.0005, lambda u, v: v >= va))
        L.add(faces_by(F, F.bm, 'lens_clear', 0.0005, lambda u, v: v < va))
        L.add(housing(F, 0.04, 'trim_black'), 'in')
        full = F.star(0.005)
        L.add(plate(F, clip_v(full, vr), -0.012, 'lamp_sig_red', res=0.008))
        L.add(plate(F, clip_v(clip_v(full, vr - 0.003, False), va), -0.012, 'lamp_amber', res=0.008))
        lo = clip_v(full, va - 0.003, False)
        L.add(plate(F, [p for p in lo], -0.012, 'lamp_red', res=0.008))
        L.add(plate(F, [(uc - W * 0.08, v0 + 0.002), (uc + W * 0.08, v0 + 0.002), (uc + W * 0.08, va - 0.006),
                        (uc - W * 0.08, va - 0.006)], -0.0115, 'lamp_chrome', res=0.006))
        # the grid: black dividers just under the lens
        for t in (0.17, 0.34, 0.5, 0.66, 0.83):
            u = u0 + W * t
            L.add(led_path(F, [(u, F.bottom(u, 0.007)), (u, F.top(u, 0.007))], -0.002, 'trim_black', w=0.0018, thick=0.008))
        for v in (vr, va):
            a, b = F.span(v, 0.007)
            L.add(led_path(F, [(a, v), (b, v)], -0.002, 'trim_black', w=0.002, thick=0.009))
    elif code == 'tl03':        # smoked with an LED outline and a bar through the middle
        L.add(lens(F, 'lens_smoke')).add(housing(F, 0.04, 'trim_gloss'), 'in')
        L.add(led_loop(F, F.star(0.012), -0.006, 'lamp_sig_red', w=0.003))
        L.add(led_path(F, [(u0 + W * 0.12, vc), (u1 - W * 0.1, vc + (0 if tall else H * 0.06))], -0.008, 'lamp_red', w=min(H * 0.08, W * 0.12)))
        L.add(plate(F, star, -0.02, 'trim_gloss'))
    elif code == 'tl04':        # clear lens, chrome housing, big red round + amber + reverse rounds
        L.add(lens(F, 'lens_clear')).add(housing(F, 0.045, 'trim_chrome'), 'in')
        r = min(H * 0.42, W * 0.26)
        r2 = min(r * 0.62, H * 0.24)
        at = ((u0 + W * 0.3, vc), (u1 - W * 0.24, vc + H * 0.22), (u1 - W * 0.24, vc - H * 0.24))
        if tall:
            r = min(H * 0.17, W * 0.38)
            r2 = r * 0.74
            at = ((uc, vc + H * 0.26), (uc, vc - H * 0.085), (uc, vc - H * 0.345))
        L.at(round_lamp(r, core='lamp_red', lens='lens_red', bulb=0.3, cup_depth=0.3), *at[0], -0.008)
        L.at(annulus(r + 0.008, r + 0.013, 'lamp_sig_red', 0, 36), *at[0], -0.008)
        L.at(round_lamp(r2, core='lamp_amber', lens='lens_clear', bulb=0.4, cup_depth=0.3), *at[1], -0.008)
        L.at(round_lamp(r2, core='lamp_chrome', lens='lens_clear', bulb=0.4, cup_depth=0.3), *at[2], -0.008)
        L.add(plate(F, star, -0.03, 'trim_chrome'))
    elif code == 'tl05':        # honeycomb cells
        L.add(lens(F, 'lens_smoke')).add(housing(F, 0.04, 'trim_black'), 'in')
        cw = 0.024
        hexr = cw * 0.5
        rows = int(H / (cw * 0.87)) + 2
        for j in range(-1, rows + 1):
            v = v0 + j * cw * 0.87
            off = cw * 0.5 if j % 2 else 0.0
            u = u0 - cw + off
            while u < u1 + cw:
                if F.inside(u, v, hexr + 0.01):
                    hx = [(math.cos(TAU * k / 6 + TAU / 12) * hexr * 0.86, math.sin(TAU * k / 6 + TAU / 12) * hexr * 0.86) for k in range(6)]
                    L.at(slab(hx, -0.004, 0.0, 'lamp_sig_red', 'trim_black'), u, v, -0.008)
                u += cw
        L.add(plate(F, star, -0.016, 'lamp_red'))
    elif code == 'tl06':        # stacked 3D blades
        L.add(lens(F, 'lens_clear')).add(housing(F, 0.045, 'trim_gloss'), 'in')
        nb = 9 if tall else 4
        bh = H * 4 / nb                 # blades as thick for their pitch as on the wide clusters
        for k in range(nb):
            v = v0 + H * (0.14 + 0.24 * k) if not tall else v0 + H * (0.07 + 0.86 * k / (nb - 1))
            ua, ub = u0 + W * 0.04, u1 - W * 0.04
            pts = [(ua, v - bh * 0.04), (ub, v + bh * 0.05)]
            dense = [(pts[0][0] + (pts[1][0] - pts[0][0]) * t / 10, pts[0][1] + (pts[1][1] - pts[0][1]) * t / 10) for t in range(11)]
            path = []
            for i, (u, vv) in enumerate(dense):
                p = F.P(u, vv, -0.006 - 0.02 * (1 - i / 10))
                path.append(p)
            seg = [(p, F.n, path[min(len(path) - 1, i + 1)] - path[max(0, i - 1)]) for i, p in enumerate(path)]
            L.add(strip(seg, bh * 0.035, 0.003, 'lamp_sig_red'))
            L.add(strip([(p - F.n * 0.004, nn, t) for p, nn, t in seg], bh * 0.05, 0.003, 'trim_chrome'))
        L.add(plate(F, star, -0.034, 'lamp_red'))
    elif code == 'tl07':        # single halo ring per side
        L.add(lens(F, 'lens_clear')).add(housing(F, 0.045, 'trim_gloss'), 'in')
        r = min(H * 0.43, W * 0.3)
        u = u0 + W * 0.45
        if tall:                        # the ring up high, the indicator a bar beneath it
            r, u, vc = min(H * 0.24, W * 0.41), uc, vc + H * 0.17
        el = MB()
        el.extend(ring(r * 0.82, r, -0.012, -0.004, 'lamp_sig_red', seg=32))
        el.extend(annulus(r, r + 0.008, 'trim_chrome', -0.006, 40))
        el.extend(dome(r * 0.55, r * 0.1, 'lamp_red', -0.018, 32))
        el.extend(cup(r * 0.82, 0.012, 'trim_chrome', -0.012, 32))
        L.at(el, u, vc, 0.0)
        if tall:
            L.add(led_path(F, [(u0 + W * 0.12, v0 + H * 0.17), (u1 - W * 0.12, v0 + H * 0.17)], -0.008, 'lamp_amber', w=H * 0.028))
            L.add(led_path(F, [(u0 + W * 0.12, v0 + H * 0.08), (u1 - W * 0.12, v0 + H * 0.08)], -0.008, 'lamp_chrome', w=H * 0.018))
        else:
            L.add(led_path(F, [(u + r + 0.014, vc - H * 0.12), (u1 - 0.004, vc - H * 0.12)], -0.008, 'lamp_amber', w=H * 0.06))
        L.add(plate(F, star, -0.03, 'trim_gloss'))
    elif code == 'tl08':        # retro chrome: red lens with chrome ribs over it, amber outboard
        L.add(lens(F, 'lens_red')).add(housing(F, 0.04, 'trim_black'), 'in')
        full = F.star(0.005)
        L.add(plate(F, clip_u(full, u0 + W * 0.69, False), -0.012, 'lamp_red'))
        L.add(plate(F, clip_u(full, u0 + W * 0.7, True), -0.012, 'lamp_amber'))
        n = max(3, int(H / 0.02))
        for k in range(1, n):
            v = v0 + H * k / n
            ua, ub = F.span(v, 0.016)
            L.add(led_path(F, [(ua, v), (ub, v)], -0.0012, 'trim_chrome', w=0.0022, thick=0.0018))
        L.add(led_path(F, [(u0 + 0.006, v0 + 0.002), (u1 - 0.006, v0 + 0.002)], -0.006, 'lamp_sig_red', w=0.0025))
    elif code == 'tl09':        # race strips: blacked out, an L of red LED and a square rain light
        L.add(lens(F, 'lens_smoke')).add(housing(F, 0.04, 'trim_black'), 'in')
        L.add(led_path(F, [(u0 + 0.004, v1 - 0.006), (u1 - 0.008, v1 - 0.006), (u1 - 0.008, v0 + 0.006)], -0.006, 'lamp_sig_red', w=0.0035))
        s = min(H, W) * 0.22
        L.add(plate(F, S.rect(u0 + W * 0.36, vc - H * 0.06, s * 2, s * 1.4), -0.008, 'lamp_red', res=0.006))
        L.add(plate(F, star, -0.02, 'trim_black'))
    return L.mb

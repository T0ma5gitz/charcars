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
import cc_sculpt as K

from cc_spec import C as _C
# the shared kit is drawn for the hatch; other cars refit it by mapping y (SK_A, SK_B), z offsets and x offsets
SK_A = getattr(_C, 'SK_A', 1.0)
SK_B = getattr(_C, 'SK_B', 0.0)
SK_DZ = getattr(_C, 'SK_DZ', 0.0)
PIPES = getattr(_C, 'SIDE_PIPES', False)         # rock sliders become side pipes
SKIRT_Y = (0.915 * SK_A + SK_B, -0.885 * SK_A + SK_B)
SKIRT_Z = 0.275 + SK_DZ
AR_DY = WHEELBASE_F - 1.29          # 0 on the hatch
AR_DZ = AXLE_Z - 0.315
AR_DX = getattr(_C, 'TRACK_X', 0.77) - 0.77
AR_DOOR = getattr(_C, 'AR_DOOR', 0.905)          # arch kits stop short of the front door shut line
AR_RDOOR = getattr(_C, 'AR_RDOOR', None)         # ... and of the rear door's, on four-door cars


def SY(y):
    return y * SK_A + SK_B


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
        if PIPES:
            label = 'Side pipes'
            prof = [(-0.004, 0.0), (0.008, -0.01), (0.014, -0.04), (0.012, -0.07), (0.0, -0.082), (-0.05, -0.086), (-0.12, -0.08)]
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
        X = lambda y: side_x(bvh, y, SKIRT_Z, 1) or 0.87        # the sill's own line, which bows along the car
        xa = X(0.0)

        def upright(ys, dzs, dx, mat, t=0.0035):
            """A fin standing along the blade, bent to the sill's line: ys/dzs are its outline."""
            pts = list(zip(ys, dzs))
            a = [side.add_v((X(SY(y)) + dx - t, SY(y), SKIRT_Z + dz)) for y, dz in pts]
            b = [side.add_v((X(SY(y)) + dx + t, SY(y), SKIRT_Z + dz)) for y, dz in pts]
            side.add_f(a, mat)
            side.add_f(b[::-1], mat)
            for i in range(len(pts)):
                j = (i + 1) % len(pts)
                side.add_f((a[j], a[i], b[i], b[j]), mat)
        if code == 'sk03':                             # a winglet curls up at the back of the blade
            upright([-0.52, -0.77, -0.775, -0.755, -0.72, -0.64], [-0.074, -0.074, -0.012, -0.008, -0.014, -0.046], 0.0555, P)
        elif code == 'sk04':                           # five gills low down ahead of the rear wheel
            for k in range(5):
                y0 = -0.46 - 0.062 * k
                face = lambda y, dz: Vector((X(SY(y)) + lerp(0.0325, 0.0345, (-dz - 0.050) / 0.045), SY(y), SKIRT_Z + dz))
                slot = [(y0, -0.052), (y0 - 0.034, -0.052), (y0 - 0.050, -0.092), (y0 - 0.016, -0.092)]
                a = [side.add_v(face(y, dz) + Vector((0.0010, 0, 0))) for y, dz in slot]
                b = [side.add_v(face(y, dz) - Vector((0.0040, 0, 0))) for y, dz in slot]
                side.add_f(a, 'mesh_dark')
                side.add_f(b[::-1], 'mesh_dark')
                for i in range(4):
                    side.add_f((a[(i + 1) % 4], a[i], b[i], b[(i + 1) % 4]), 'mesh_dark')
                # its hood: flush at the front, standing out over the slot at the back
                hood = [face(y, dz) + Vector((dx, 0, 0)) for y, dz, dx in ((y0 + 0.022, -0.050, -0.001), (y0 - 0.006, -0.050, 0.0075), (y0 - 0.006, -0.050, -0.002))]
                foot = [face(y, dz) + Vector((dx, 0, 0)) for y, dz, dx in ((y0 + 0.006, -0.094, -0.001), (y0 - 0.022, -0.094, 0.0075), (y0 - 0.022, -0.094, -0.002))]
                h, g = [side.add_v(q) for q in hood], [side.add_v(q) for q in foot]
                side.add_f(h, P)
                side.add_f(g[::-1], P)
                for i in range(3):
                    side.add_f((h[(i + 1) % 3], h[i], g[i], g[(i + 1) % 3]), P)
        elif code == 'sk05':
            fl = MB()
            xf = X(SY(0.875))
            fl.extend(mb_box((xf - 0.06, SY(0.875), 0.16 + SK_DZ), (0.18, 0.008, 0.2), 'rubber', bevel=0.003))
            fl.extend(mb_box((xf - 0.06, SY(0.879), 0.11 + SK_DZ), (0.15, 0.004, 0.04), 'interior_accent'))
            side.extend(fl)
        elif code == 'sk06':                           # a small fence at each end of the carbon blade
            upright([0.70, 0.79, 0.785, 0.755], [-0.076, -0.076, -0.040, -0.034], 0.0655, 'carbon')
            upright([-0.66, -0.76, -0.765, -0.735], [-0.076, -0.076, -0.024, -0.020], 0.0655, 'carbon')
        elif code == 'sk08':                           # shark fins along the blade
            for yy in (0.52, 0.18, -0.16, -0.50):
                upright([yy + 0.075, yy - 0.075, yy - 0.070, yy - 0.045, yy - 0.005], [-0.074, -0.074, -0.028, -0.026, -0.046], 0.070, 'carbon')
        elif code == 'sk09' and PIPES:
            # a fat chrome pipe under a slotted heat shield, fed out of the front wing, turned out at the end
            zz, r = SKIRT_Z - 0.050, 0.036
            ys = [SY(0.80), SY(0.66), SY(-0.55), SY(-0.72)]
            xs = [side_x(bvh, y, SKIRT_Z, 1) or 0.87 for y in ys]
            pts = [Vector((xs[0] - 0.03, ys[0], zz)), Vector((xs[1] + 0.045, ys[1], zz)), Vector((xs[2] + 0.045, ys[2], zz)),
                   Vector((xs[3] + 0.075, ys[3], zz - 0.004))]
            for a, b in zip(pts, pts[1:]):
                side.extend(mb_cyl(a, b, r, 'trim_chrome', seg=22))
            for p in pts[1:3]:
                side.extend(mb_lathe([(0.0, -r)] + [(math.cos(q) * r, math.sin(q) * r) for q in (-1.2, -0.8, -0.4, 0.0, 0.4, 0.8, 1.2)] + [(0.0, r)],
                                     'trim_chrome', seg=22, axis='z', center=tuple(p)))
            d = (pts[3] - pts[2]).normalized()
            side.extend(mb_cyl(pts[3] - d * 0.002, pts[3] + d * 0.0015, r * 0.86, 'trim_black', seg=22))
            n2 = 20
            for i in range(n2):
                t = (i + 0.5) / n2
                y = lerp(ys[1] - 0.05, ys[2] + 0.05, t)
                x = lerp(pts[1].x, pts[2].x, (y - ys[1]) / (ys[2] - ys[1]))
                side.extend(mb_box((x + r * 0.62, y, zz), (0.034, abs(ys[1] - ys[2] - 0.1) / n2 * 0.62, 0.052), 'trim_satin', bevel=0.005))
            for yy in (SY(0.40), SY(0.05), SY(-0.30)):
                xa2 = side_x(bvh, yy, SKIRT_Z, 1) or 0.87
                side.extend(mb_box((xa2 + 0.004, yy, zz), (0.05, 0.022, 0.03), 'metal_dark'))
        elif code == 'sk09':
            y0, y1 = SY(0.82), SY(-0.8)
            zz = 0.2 + SK_DZ
            rail = [SY(v) for v in (0.82, 0.55, 0.28, 0.0, -0.27, -0.54, -0.80)]
            for a, b in zip(rail, rail[1:]):           # bowed to the sill, like everything else down here
                side.extend(mb_cyl((X(a) + 0.05, a, zz), (X(b) + 0.05, b, zz), 0.022, 'metal_dark', seg=12))
            for yy in (SY(0.7), SY(0.0), SY(-0.7)):
                side.extend(mb_box((X(yy), yy, zz), (0.1, 0.05, 0.02), 'metal_dark'))
            for yy in (y0, y1):
                side.extend(mb_cyl((X(yy) + 0.05, yy, zz), (X(yy) - 0.04, yy + (0.08 if yy > 0 else -0.08), zz + 0.0),
                                   0.022, 'metal_dark', seg=12))
        o.extend(side if sx > 0 else side.mirrored_x())
    return o, label


SK_CODES = ['sk%02d' % i for i in range(10)]


# ---------------------------------------------------------------- arches
class ArchSkin:
    """The bodywork round one wheel, walked outward from the arch's edge. at(a, s) is the point s metres
    along the skin at arch angle a, and its normal. On a low nose the wing folds flat over the wheel and
    ends at the bonnet's shut line, so measuring straight up would run off into thin air. The angles run
    a little past the axle line at both ends, down to the bottom of the bumper and of the sill."""
    STEP, REACH = 0.004, 0.20
    D0, D1 = -24, 204

    def __init__(self, bvh, yc, front):
        self.c = Vector((0, yc, AXLE_Z))
        self.lines = [self._walk(bvh, math.radians(d)) for d in range(self.D0, self.D1 + 1)]
        # the bodywork's own ends: the last angles, going down each side, with metal behind the arch's edge
        lo, hi = 40 - self.D0, 140 - self.D0
        # (where the metal turns under, its side jumps inwards from one degree to the next)
        flush = lambda i, j: bool(self.lines[j]) and self.lines[i][0][0].x - self.lines[j][0][0].x < 0.012
        while lo > 0 and flush(lo, lo - 1):
            lo -= 1
        while hi < len(self.lines) - 1 and flush(hi, hi + 1):
            hi += 1
        self.a0, self.a1 = math.radians(lo + self.D0 + 1.5), math.radians(hi + self.D0 - 1.5)
        for i in range(len(self.lines)):
            self.lines[i] = self.lines[i] or self.lines[min(max(i, lo), hi)]
        room = []
        for i, line in enumerate(self.lines):
            a = math.radians(i + self.D0)
            r, ca = (len(line) - 1) * self.STEP - 0.010, math.cos(a)
            if math.sin(a) < 0.15:                     # by the sill and the bumper's end: along the ground, not down
                r = max(r, 0.05)
            if front and ca < 0:
                r = min(r, (yc - AR_DOOR) / -ca - ARCH_R)
            if not front and AR_RDOOR is not None and ca > 0:
                r = min(r, (AR_RDOOR - yc) / ca - ARCH_R)
            if AXLE_Z + math.sin(a) * ARCH_R < SKIRT_Z + 0.03:      # beside the end of a side skirt
                edge = SKIRT_Y[0] + 0.004 if front else SKIRT_Y[1] - 0.004
                if front and ca < 0:
                    r = min(r, (yc - edge) / -ca - ARCH_R)
                if not front and ca > 0:
                    r = min(r, (edge - yc) / ca - ARCH_R)
            room.append(max(0.002, r))
        # the room there is, evened out so that a kit's edge runs in one clean sweep
        w, m = 12, len(room)
        low = [min(room[max(0, d - w):d + w + 1]) for d in range(m)]
        for _ in range(2):
            low = [sum(low[max(0, d - w // 2):d + w // 2 + 1]) / len(low[max(0, d - w // 2):d + w // 2 + 1]) for d in range(m)]
        self.room = low

    def _walk(self, bvh, a):
        rad = Vector((0, math.cos(a), math.sin(a)))
        pn = rad.cross(Vector((1, 0, 0))).normalized()
        p, n = bvh.ray_cast(self.c + rad * (ARCH_R + 0.003) + Vector((3, 0, 0)), Vector((-1, 0, 0)))[:2]
        if p is None or p.x < 0.6:
            return [] if math.sin(a) < 0.5 else [(self.c + rad * (ARCH_R + 0.003) + Vector((0.89, 0, 0)), Vector((1, 0, 0)))]
        line, prev = [(p, n)], rad
        while (len(line) - 1) * self.STEP < self.REACH:
            m = (n - pn * n.dot(pn)).normalized()
            t = pn.cross(m).normalized()
            t = -t if t.dot(prev) < 0 else t
            goal = p + t * self.STEP
            q, qn = bvh.find_nearest(goal)[:2]
            if q is None or (q - goal).length > 0.003:
                break                                  # the panel's edge
            p, n, prev = q - pn * (q - self.c).dot(pn), qn, t
            line.append((p, n))
        # softer normals, so what stands on the skin doesn't show its facets
        return [(q, sum((line[j][1] for j in range(max(0, i - 3), min(len(line), i + 4))), Vector()).normalized())
                for i, (q, _) in enumerate(line)]

    def _on(self, i, s):
        line = self.lines[i]
        f = min(max(s / self.STEP, 0.0), len(line) - 1.0)
        i = min(int(f), max(0, len(line) - 2))
        (p, n), (q, m) = line[i], line[min(i + 1, len(line) - 1)]
        return p.lerp(q, f - i), n.lerp(m, f - i)

    def _deg(self, a):
        d = min(max(math.degrees(a), self.D0), self.D1) - self.D0
        i = min(int(d), len(self.lines) - 2)
        return i, d - i

    def at(self, a, s):
        i, f = self._deg(a)
        (p, n), (q, m) = self._on(i, s), self._on(i + 1, s)
        return p.lerp(q, f), n.lerp(m, f).normalized()

    def space(self, a):
        i, f = self._deg(a)
        return lerp(self.room[i], self.room[i + 1], f)


def box_reach(a, w):
    """How far a boxed arch's outer line stands off the round opening at angle a: a rounded square."""
    k = 3.4
    c, s = abs(math.cos(a)), max(0.0, math.sin(a))
    return (ARCH_R + w) / (c ** k + s ** k) ** (1 / k) - ARCH_R


def round_profile(prof):
    """A flare's section with its corners rounded off, leaving the body on its own line."""
    pts = [Vector((dn, dr)) for dn, dr in prof]
    ctl = [Vector((0.0, pts[0].y * 1.3))] + pts + [pts[-1]]
    out = []
    for i in range(1, len(ctl) - 2):
        p0, p1, p2, p3 = ctl[i - 1:i + 3]
        for k in range(4 if i < len(ctl) - 3 else 1):
            t = k / 4
            out.append(0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
    return [(max(0.0, q.x), q.y) if q.y > 0 else (q.x, q.y) for q in out] + [prof[-1]]


def arch_flare(skin, prof, a0, a1, steps, mat, box=False, flat=1, end=0.05, fade=38, open_end=False):
    """A flare that grows out of the skin: its foot lies along the bodywork and it's squeezed where the panel
    is narrow. It runs down to the bottom of the opening at both ends, thinning to `end` of its size over
    `fade` degrees. flat > 1 makes straight-edged segments, whose foot still follows the skin that many times
    between two corners. open_end leaves the flare full size at a1 and hollow, as an air outlet."""
    m = MB()
    wmax = max(dr for _, dr in prof)
    fade = math.radians(fade)

    def section(a):
        e = smooth((a - a0) / fade) * (1.0 if open_end else smooth((a1 - a) / fade))
        e = end + (1 - end) * e
        wide = (box_reach(a, wmax) if box else wmax) * e
        fit = min(1.0, skin.space(a) / wide)
        rad = Vector((0, math.cos(a), math.sin(a)))
        edge, _ = skin.at(a, 0.0)
        row = []
        for dn, dr in prof:
            if dr > 0:
                s = dr / wmax * wide * fit
                p, n = skin.at(a, s)
                out = Vector((1, 0, 0)).lerp(n, min(1.0, s / 0.05)).normalized()
                p = p + out * (dn * e) - n * (0.003 if dn == 0 else 0.0)
            else:
                p = Vector((edge.x + dn * e - 0.003, 0, 0)) + skin.c + rad * (ARCH_R + dr)
            row.append(p)
        return row
    rows = []
    for i in range(steps * flat + 1):
        row = section(lerp(a0, a1, i / (steps * flat)))
        k = i % flat
        if k:
            c0, c1 = (section(lerp(a0, a1, q / steps)) for q in (i // flat, i // flat + 1))
            row = [row[0]] + [u.lerp(v, k / flat) for u, v in zip(c0[1:], c1[1:])]
        if flat > 1:                                   # a straight edge may not cut across the end of a side skirt
            fr = skin.c.y > 0
            lim = SKIRT_Y[0] + 0.004 if fr else SKIRT_Y[1] - 0.004
            for q in row:
                if q.z < SKIRT_Z + 0.035 and (q.y < skin.c.y if fr else q.y > skin.c.y):
                    q.y = max(q.y, lim) if fr else min(q.y, lim)
        rows.append([m.add_v(q) for q in row])
    for r0, r1 in zip(rows, rows[1:]):
        for j in range(len(prof) - 1):
            m.add_f((r0[j], r1[j], r1[j + 1], r0[j + 1]), mat)
    m.add_f(rows[0], mat)
    if not open_end:
        m.add_f(list(reversed(rows[-1])), mat)
        return m
    # the hollow end: a rim, walls going back inside, and the dark beyond
    last = [Vector(m.v[i]) for i in rows[-1]]
    mid = sum(last, Vector()) / len(last)
    back = Vector((0, math.sin(a1), -math.cos(a1)))              # forwards along the arch
    rim = [m.add_v(p + (mid - p).normalized() * min(0.007, (mid - p).length * 0.4)) for p in last]
    deep = [m.add_v(Vector(m.v[i]) + back * 0.030) for i in rim]
    n = len(last)
    for j in range(n):
        q = (j + 1) % n
        m.add_f((rows[-1][q], rows[-1][j], rim[j], rim[q]), mat)
        m.add_f((rim[q], rim[j], deep[j], deep[q]), 'trim_black')
    m.add_f(list(reversed(deep)), 'mesh_dark')
    return m


def louvre_panel_at(on, a0, a1, s0, s1, slats, paint, lean=0.0, rise=0.0065):
    """A louvred panel set into a curved panel: on(a, s) -> point and normal. A dark opening with rounded
    corners inside a raised lip, crossed by blades that stand up at their back edges. a0..a1 runs along the
    arch, s0..s1 away from the wheel; `lean` rakes the panel's ends (radians across its depth)."""
    o = MB()
    rad = 0.012
    span = abs(a1 - a0) * (ARCH_R + (s0 + s1) / 2)

    def P(u, v, h):
        """u along the panel, v across it (both 0..1), h above the surface"""
        s = lerp(s0, s1, v)
        p, n = on(lerp(a0, a1, u) + lean * (v - 0.5), s)
        return p + n * h
    outline = S.rounded_poly([(0, 0), (span, 0), (span, s1 - s0), (0, s1 - s0)], rad, 4)
    dense = []
    for q0, q1 in zip(outline, outline[1:] + outline[:1]):
        k = max(1, int(math.dist(q0, q1) / 0.012))
        dense += [(lerp(q0[0], q1[0], i / k), lerp(q0[1], q1[1], i / k)) for i in range(k)]
    uv = [(u / span, v / (s1 - s0)) for u, v in dense]

    def grow(q, d):                                    # the outline moved out by d metres
        cu, cv = q[0] - 0.5, q[1] - 0.5
        return (0.5 + cu * (1 + 2 * d / span), 0.5 + cv * (1 + 2 * d / (s1 - s0)))
    # the dark opening, as a fan of rings that follows the surface
    nu, nv = max(6, int(span / 0.012)), 6
    grid = []
    for j in range(nv + 1):
        v = j / nv
        dv = min(v, 1 - v) * (s1 - s0)
        cut = (rad - math.sqrt(max(0.0, rad ** 2 - (rad - dv) ** 2))) / span if dv < rad else 0.0
        grid.append([[o.add_v(P(lerp(cut, 1 - cut, i / nu), v, h)) for i in range(nu + 1)] for h in (0.0012, -0.002)])
    for g0, g1 in zip(grid, grid[1:]):                 # (a closed slab: Blender can only tell the outside of closed shapes)
        for i in range(nu):
            o.add_f((g0[0][i], g0[0][i + 1], g1[0][i + 1], g1[0][i]), 'mesh_dark')
            o.add_f((g0[1][i + 1], g0[1][i], g1[1][i], g1[1][i + 1]), 'mesh_dark')
        o.add_f((g0[1][0], g0[0][0], g1[0][0], g1[1][0]), 'mesh_dark')
        o.add_f((g0[0][nu], g0[1][nu], g1[1][nu], g1[0][nu]), 'mesh_dark')
    for g, flip in ((grid[0], False), (grid[-1], True)):
        for i in range(nu):
            q = (g[1][i], g[1][i + 1], g[0][i + 1], g[0][i])
            o.add_f(tuple(reversed(q)) if flip else q, 'mesh_dark')
    # the lip: a low rounded ring round it
    sec = [(0.007, -0.002), (0.0045, 0.0032), (0.0015, 0.0042), (-0.0015, 0.0034), (-0.002, -0.002)]
    rings = [[o.add_v(P(*grow(q, d), h)) for q in uv] for d, h in sec]
    for r0, r1 in zip(rings, rings[1:] + rings[:1]):
        for i in range(len(uv)):
            j = (i + 1) % len(uv)
            o.add_f((r0[i], r0[j], r1[j], r1[i]), paint)
    # blades: low at the front, standing up at the back, so air is drawn out behind them
    for k in range(slats):
        u0 = (k + 0.18) / slats
        u1 = (k + 0.86) / slats
        rows = []
        for i in range(9):
            v = lerp(0.03, 0.97, i / 8)
            rows.append([o.add_v(P(u0, v, 0.0014)), o.add_v(P(lerp(u0, u1, 0.55), v, rise * 0.72)), o.add_v(P(u1, v, rise)), o.add_v(P(u1, v, rise - 0.002)),
                         o.add_v(P(lerp(u0, u1, 0.7), v, 0.0008))])
        for r0, r1 in zip(rows, rows[1:]):
            for j in range(5):
                q = (j + 1) % 5
                o.add_f((r0[j], r0[q], r1[q], r1[j]), paint)
        o.add_f(list(reversed(rows[0])), paint)
        o.add_f(rows[-1], paint)
    return facing_out(o, on, a0, a1, s0, s1)


def facing_out(o, on, a0, a1, s0, s1):
    """Turn a panel's faces the right way round, whichever way its angles were given."""
    p, n = on((a0 + a1) / 2, (s0 + s1) / 2)
    e = 0.01
    du, dv = on((a0 + a1) / 2 + math.copysign(e, a1 - a0), (s0 + s1) / 2)[0] - p, on((a0 + a1) / 2, (s0 + s1) / 2 + e)[0] - p
    if du.cross(dv).dot(n) < 0:
        o.f = [tuple(reversed(f)) for f in o.f]
    return o


def arch_extras(side, code, front, skin, a0, a1):
    """Rivets, vents, flaps and louvres, set on the flare itself."""
    kit = K.bvh_mb(side)

    def on_kit(a, s):
        p, n = skin.at(a, s)
        out = (Vector((1, 0, 0)) + n).normalized()
        h = kit.ray_cast(p + out * 0.3, -out)
        if h[0] is None or (h[0] - p).dot(out) < 0:
            return p, n
        # its own slope, evened out over a couple of centimetres
        ns = [h[1]]
        for da, ds in ((0.03, 0), (-0.03, 0), (0, 0.012), (0, -0.012)):
            q, m = skin.at(a + da, max(0.0, s + ds))
            g = kit.ray_cast(q + out * 0.3, -out)
            if g[0] is not None and (g[0] - q).dot(out) > 0 and g[1].dot(h[1]) > 0.5:
                ns.append(g[1])
        return h[0], sum(ns, Vector()).normalized()
    deg = math.radians
    if code in ('ar02', 'ar05'):
        n = 13
        for i in range(n):
            a = lerp(max(a0, 0) + deg(14), min(a1, math.pi) - deg(14), i / (n - 1))
            w = skin.space(a)
            if w < 0.030:                              # no flat left to rivet
                continue
            p, nn = on_kit(a, min(0.042 if code == 'ar02' else 0.060, w * 0.62))
            side.extend(mb_cyl(p - nn * 0.002, p + nn * 0.0032, 0.0062, 'metal', seg=12))
    if code == 'ar04' and front:                       # louvres let into the crown of the flare, behind the wheel's centre
        b0, b1 = deg(96), deg(136)
        w = min(skin.space(lerp(b0, b1, i / 8)) for i in range(9))
        side.extend(louvre_panel_at(on_kit, b0, b1, 0.016, min(0.062, w * 0.80), 6, 'paint_arches', lean=0.05))
    if code == 'ar06' and front:
        side.extend(mb_box((0.80 + AR_DX, 0.935 + AR_DY + getattr(_C, 'AR_FLAP_DY', 0.0), 0.13 + AR_DZ), (0.18, 0.008, 0.18), 'rubber', bevel=0.003))
    if code == 'ar08':                                 # louvres in the wing itself, over the wheel's crown
        # centred over the crown, or on a low wing where the flank still has the height for them
        s0, half, best = 0.036, 24, None
        for off in range(0, 46, 3):
            for mid in ((97 + off, 97 - off) if front else (83 - off, 83 + off)):
                if not 45 <= mid <= 128:
                    continue
                w = min(skin.space(deg(mid + half * (i / 4 - 1))) for i in range(9))
                if best is None or w > best[0] + 0.004:
                    best = (w, mid)
            if best[0] > 0.080:
                break
        w, mid = best
        s1 = min(0.092, w - 0.004)
        if s1 - s0 < 0.030:
            s0 = 0.029
        if s1 - s0 > 0.018:
            side.extend(louvre_panel_at(skin.at, deg(mid - half), deg(mid + half), s0, s1, 9, 'paint_arches', lean=0.04))


def make_arches(ctx, code):
    bvh = ctx['body_bvh']
    P = 'paint_arches'
    n = 88
    mat = P
    kw = {}
    LIP = [(-0.012, -0.004)]
    if code == 'ar00':
        label, track, mat = 'Stock trim', 0.0, 'trim_black'
        prof = [(0.0, 0.013), (0.0055, 0.007), (0.0075, -0.002), (0.001, -0.010)] + LIP
        kw = dict(end=0.6, fade=20)
    elif code == 'ar01':
        label, track = 'Smooth flare', 0.012
        prof = round_profile([(0.0, 0.07), (0.008, 0.045), (0.018, 0.016), (0.022, 0.0), (0.014, -0.012)] + LIP)
        kw = dict(end=0.18, fade=46)
    elif code == 'ar02':
        label, track = 'Riveted overfender', 0.03
        prof = [(0.0, 0.078), (0.006, 0.075), (0.030, 0.068), (0.045, 0.040), (0.048, 0.0), (0.040, -0.012)] + LIP
        kw = dict(end=0.45, fade=34)
    elif code == 'ar03':
        label, track = 'Boxed arch', 0.022
        prof = [(0.0, 0.052), (0.026, 0.045), (0.036, 0.036), (0.038, 0.0), (0.030, -0.012)] + LIP
        kw = dict(box=True, end=0.5, fade=30)
    elif code == 'ar04':
        label, track = 'Wide flare and vent', 0.035
        prof = round_profile([(0.0, 0.10), (0.018, 0.070), (0.040, 0.028), (0.050, 0.0), (0.040, -0.012)] + LIP)
        kw = dict(end=0.18, fade=46)
    elif code == 'ar05':
        label, track = 'Segmented overfender', 0.05
        prof = [(0.0, 0.085), (0.05, 0.08), (0.075, 0.04), (0.078, 0.0), (0.066, -0.012)] + LIP
        n = 8
        kw = dict(flat=8, end=0.12, fade=46)
    elif code == 'ar06':
        label, track, mat = 'Rally trims and flaps', 0.005, 'rubber'
        prof = [(0.0, 0.026), (0.008, 0.023), (0.013, 0.012), (0.015, 0.0), (0.008, -0.012)] + LIP
        kw = dict(end=0.6, fade=20)
    elif code == 'ar07':
        label, track = 'Pumped widebody', 0.04
        prof = round_profile([(0.0, 0.15), (0.020, 0.105), (0.045, 0.048), (0.056, 0.012), (0.050, -0.006)] + LIP)
        kw = dict(end=0.18, fade=50)
    elif code == 'ar08':
        label, track = 'Vented wings', 0.008
        prof = round_profile([(0.0, 0.030), (0.010, 0.018), (0.014, 0.0), (0.006, -0.012)] + LIP)
        kw = dict(end=0.5, fade=24)
    elif code == 'ar09':
        label, track = 'Open-back race', 0.045
        prof = [(0.0, 0.083), (0.010, 0.080), (0.042, 0.070), (0.064, 0.032), (0.068, 0.0), (0.056, -0.012)] + LIP
        kw = dict(end=0.40, fade=36)
    o = MB()
    for (yc, front) in ((WHEELBASE_F, True), (WHEELBASE_R, False)):
        skin = ArchSkin(bvh, yc, front)
        a0, a1 = skin.a0, skin.a1
        if code == 'ar09' and front:
            # the flare stops behind the wheel's crown, open like a race car's; a plain lip finishes the arch below it
            cut = math.radians(134)
            side = arch_flare(skin, prof, a0, cut, n * 2 // 3, mat, open_end=True, **kw)
            side.extend(arch_flare(skin, round_profile([(0.0, 0.026), (0.009, 0.016), (0.012, 0.0), (0.006, -0.012)] + LIP),
                                   math.radians(130), a1, n // 3, mat, end=0.5, fade=14))
        else:
            side = arch_flare(skin, prof, a0, a1, n, mat, **kw)
        arch_extras(side, code, front, skin, a0, a1)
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


def blade_louvres(sample, cx, cy, w, l, count, mat='trim_black', angle=35, thick=0.004):
    """Louvre blades across an opening of w (x) by l (y) centred on (cx, cy). Each blade follows the
    surface sampled by sample(x, y) -> (point, normal) (the panel before it was cut), so the blades
    sit flush under the surface instead of floating above or sinking below it."""
    o = MB()
    pitch = l / count
    chord = pitch * 1.25
    a = math.radians(angle)
    e = chord * math.cos(a) / 2 + 0.004
    drop = chord * math.sin(a) / 2 + 0.002
    for k in range(count):
        y = lerp(cy - l / 2 + e, cy + l / 2 - e, k / max(1, count - 1))
        path = K.sample_line(sample, (cx - w / 2 + 0.006, y), (cx + w / 2 - 0.006, y), 8)
        if len(path) > 1:
            o.extend(K.blade(path, chord, thick, angle, mat, drop))
    return o


def make_bonnet(ctx, code):
    bm = ctx['bn_stock'].copy()
    if code != 'bn00':
        K.refine(bm, 0.05)
    bm.normal_update()
    shrink_boundary(bm, 0.0022)
    bm.normal_update()
    kd = S.boundary_kd(bm)
    extra = MB()
    label = ''
    pre = {}

    def shape(fn, falloff=0.04):
        K.sculpt(bm, fn, 'z', 1, falloff, None, kd)

    def snapshot():
        bm.normal_update()
        pre['bvh'] = bvh_of_bm(bm)

    def cutv(polys, depth=0.03, back='mesh_dark', both=True):
        ps = []
        for p in polys:
            ps.append(p)
            if both and min(u for u, v in p) > 0.01:
                ps.append(S.mirror_u(p))
        extra.extend(S.cut(bm, ps, 'z', 1, depth, 'trim_black', back, min_dot=0.5))

    def presample(x, y):
        return K.top_pt(pre['bvh'], x, y)

    if code == 'bn00':
        label = 'Stock'
    elif code == 'bn01':
        label = 'Power dome'
        # a flat-topped, chamfered dome that narrows toward the nose
        shape(K.plateau([(-0.34, 0.97), (0.34, 0.97), (0.21, 1.74), (-0.21, 1.74)], 0.032, 0.04))
    elif code == 'bn02':
        label = 'Twin gills'
        # sharp creases run down each side; raked vents with real louvre blades sit between them
        shape(K.mirror(K.plateau([(0.27, 1.38), (0.52, 1.38), (0.47, 1.66), (0.24, 1.66)], -0.012, 0.01)))
        snapshot()
        cutv([S.rect(0.38, 1.52, 0.18, 0.22, r=0.01)], depth=0.03)
    elif code == 'bn03':
        label = 'NACA duct'
        # a sunk, wedge-shaped NACA duct that deepens toward the windscreen
        def naca(u, v):
            t = max(0.0, min(1.0, (1.72 - v) / 0.40))
            half = lerp(0.05, 0.13, t)
            d = half - abs(u)
            if v > 1.72 or v < 1.30 or d <= 0:
                return 0.0
            return -0.026 * t * min(1.0, d / 0.012)
        sdn = lambda u, v: K.sd_poly([(-0.05, 1.72), (0.05, 1.72), (0.13, 1.30), (-0.13, 1.30)], u, v)
        naca.creases = [(sdn, 0.0, (-0.13, 0.13, 1.30, 1.72)), (sdn, 0.012, (-0.13, 0.13, 1.30, 1.72))]
        shape(naca)
        cutv([S.rect(0, 1.318, 0.22, 0.026, r=0.006)], depth=0.025, both=False)
    elif code == 'bn04':
        label = 'Shark spine'
        # a raised centre section with a knife-edge spine and two stepped side creases
        shape(K.mirror(K.plateau([(0.40, 0.98), (0.70, 0.98), (0.65, 1.60), (0.43, 1.60)], -0.012, 0.012)))
    elif code == 'bn05':
        label = 'Rally scoop'
        shape(K.mirror(K.plateau([(0.44, 1.00), (0.74, 1.00), (0.71, 1.60), (0.48, 1.60)], -0.01, 0.012)))
    elif code == 'bn06':
        label = 'Heat extractor'
        # a sunk trapezoid panel with a full louvred extractor punched through it
        shape(K.plateau([(-0.36, 1.33), (0.36, 1.33), (0.28, 1.66), (-0.28, 1.66)], -0.016, 0.012))
        snapshot()
        cutv([S.rect(0, 1.495, 0.46, 0.22, r=0.012)], depth=0.02, both=False)
    elif code == 'bn07':
        label = 'Cowl induction'
        # an angular raised cowl that opens toward the windscreen
        shape(K.plateau([(-0.30, 0.97), (0.30, 0.97), (0.22, 1.48), (-0.22, 1.48)], 0.03, 0.05))
    elif code == 'bn08':
        label = 'Twin nostrils'
        # two sunk triangular nostrils at the nose, each with a vent at its deep end
        shape(K.mirror(K.plateau([(0.13, 1.80), (0.42, 1.80), (0.25, 1.50)], -0.022, 0.012)))
        cutv([[(0.18, 1.77), (0.37, 1.77), (0.25, 1.62)]], depth=0.03, back='mesh_honeycomb')
    elif code == 'bn09':
        label = 'Louvred race'
        # twin spine ridges and four louvred vent panels
        shape(K.total(K.mirror(K.ridge((0.16, 0.98), (0.16, 1.76), 0.01, 0.03)),
                      K.mirror(K.plateau([(0.36, 1.19), (0.60, 1.19), (0.60, 1.62), (0.36, 1.62)], -0.01, 0.01))))
        snapshot()
        polys = [S.rect(0.48, cy, 0.18, 0.16, r=0.012) for cy in (1.50, 1.30)]
        cutv(polys, depth=0.02)
    bm.normal_update()
    bvh_b = bvh_of_bm(bm)
    # (hl06's lids lie in the front corners, x 0.48 to 0.75 ahead of y 1.64: every design keeps off them)
    if code == 'bn02':
        for sx in (1, -1):
            extra.extend(K.bulge(bvh_b, 1.00, 1.63, lambda t: sx * lerp(0.62, 0.545, t), lambda t: 0.034, 0.013, 0.025, 0.09, 0.07, nt=2))
            extra.extend(blade_louvres(presample, 0.38 * sx, 1.52, 0.18, 0.22, 6))
    elif code == 'bn04':
        extra.extend(K.bulge(bvh_b, 0.97, 1.77, lambda t: 0.0, lambda t: lerp(0.27, 0.14, t), 0.018, 0.014, 0.05, 0.03))
        extra.extend(K.bulge(bvh_b, 0.98, 1.75, lambda t: 0.0, lambda t: 0.030, 0.034, 0.027, 0.10, 0.06, nt=2))
    elif code == 'bn05':
        extra.extend(scoop(bvh_b, 0.0, 1.35, 1.0, 0.5, 0.1, mouth='mesh_honeycomb'))
        for sx in (1, -1):
            # bonnet pins sit on the surface near the front
            p, n = K.top_pt(bvh_b, 0.38 * sx, 1.76)
            if p is not None:
                extra.extend(mb_cyl(p - Vector((0, 0, 0.002)), p + Vector((0, 0, 0.012)), 0.018, 'metal', seg=14))
                extra.extend(mb_cyl(p + Vector((0, 0, 0.012)), p + Vector((0, 0, 0.016)), 0.008, 'metal_dark', seg=10))
    elif code == 'bn06':
        extra.extend(blade_louvres(presample, 0.0, 1.495, 0.46, 0.22, 8, mat='trim_gloss', angle=30))
    elif code == 'bn07':
        extra.extend(scoop(bvh_b, 0.0, 1.0, 1.28, 0.36, 0.04, facing=-1, mouth='mesh_dark'))
    elif code == 'bn09':
        for sx in (1, -1):
            for cy in (1.50, 1.30):
                extra.extend(blade_louvres(presample, 0.48 * sx, cy, 0.18, 0.16, 5, angle=40))
    return bm, extra, label


BN_CODES = ['bn%02d' % i for i in range(10)]

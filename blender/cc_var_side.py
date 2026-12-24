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
AR_GILL_Z = getattr(_C, 'AR_GILL_Z', 0.745)
ARCH_WRAP = getattr(_C, 'ARCH_WRAP', False)      # low wings that fold over the wheel: see ArchSkin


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
        xa = side_x(bvh, 0.0, SKIRT_Z, 1) or 0.87
        if code == 'sk03':
            for yy in (SY(-0.84), SY(-0.76)):
                side.extend(mb_extrude_poly([(yy, SKIRT_Z - 0.072), (yy - 0.05, SKIRT_Z - 0.072), (yy - 0.05, SKIRT_Z - 0.02)],
                                            -0.003, 0.003, 'carbon', plane='yz', at=xa + 0.05))
        elif code == 'sk04':
            for yy in (SY(-0.55), SY(-0.62), SY(-0.69), SY(-0.76)):
                side.extend(mb_box((xa + 0.034, yy, SKIRT_Z - 0.06), (0.004, 0.04, 0.05), 'mesh_dark', bevel=0.002))
        elif code == 'sk05':
            fl = MB()
            fl.extend(mb_box((xa - 0.06, SY(0.875), 0.16 + SK_DZ), (0.18, 0.008, 0.2), 'rubber', bevel=0.003))
            fl.extend(mb_box((xa - 0.06, SY(0.879), 0.11 + SK_DZ), (0.15, 0.004, 0.04), 'interior_accent'))
            side.extend(fl)
        elif code == 'sk06':
            for yy in (SY(0.88), SY(-0.85)):
                side.extend(mb_extrude_poly([(yy - 0.02, SKIRT_Z - 0.075), (yy + 0.02, SKIRT_Z - 0.075),
                                             (yy + 0.0, SKIRT_Z - 0.03)], -0.003, 0.003, 'carbon', plane='yz',
                                            at=xa + 0.066))
        elif code == 'sk07':
            pass
        elif code == 'sk08':
            for yy in (SY(0.5), SY(0.0), SY(-0.5)):
                side.extend(mb_extrude_poly([(yy + 0.06, 0), (yy - 0.06, 0), (yy - 0.04, 0.035)], -0.003, 0.003,
                                            'carbon', plane='yz', at=xa + 0.06).transformed(
                    Matrix.Translation((0, 0, SKIRT_Z - 0.07))))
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
            side.extend(mb_cyl((xa + 0.05, y0, zz), (xa + 0.05, y1, zz), 0.022, 'metal_dark', seg=12))
            for yy in (SY(0.7), SY(0.0), SY(-0.7)):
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


class ArchSkin:
    """The bodywork round one wheel, walked outward from the arch's edge. at(a, s) is the point s metres
    along the skin at arch angle a, and its normal. On a low nose the wing folds flat over the wheel and
    ends at the bonnet's shut line, so measuring straight up (arch_points) would run off into thin air."""
    STEP, REACH = 0.004, 0.20

    def __init__(self, bvh, yc, front):
        self.c = Vector((0, yc, AXLE_Z))
        self.lines = [self._walk(bvh, math.radians(d)) for d in range(0, 181)]
        room = []
        for d, line in enumerate(self.lines):
            r, ca = (len(line) - 1) * self.STEP - 0.010, math.cos(math.radians(d))
            if front and ca < 0:
                r = min(r, (yc - AR_DOOR) / -ca - ARCH_R)
            if not front and AR_RDOOR is not None and ca > 0:
                r = min(r, (AR_RDOOR - yc) / ca - ARCH_R)
            room.append(max(0.0, r))
        # the room there is, evened out so that a kit's edge runs in one clean sweep
        low = [min(room[max(0, d - 7):d + 8]) for d in range(181)]
        self.room = [sum(low[max(0, d - 7):d + 8]) / len(low[max(0, d - 7):d + 8]) for d in range(181)]

    def _walk(self, bvh, a):
        rad = Vector((0, math.cos(a), math.sin(a)))
        pn = rad.cross(Vector((1, 0, 0))).normalized()
        p, n = bvh.ray_cast(self.c + rad * (ARCH_R + 0.003) + Vector((3, 0, 0)), Vector((-1, 0, 0)))[:2]
        if p is None:
            return [(self.c + rad * (ARCH_R + 0.003) + Vector((0.89, 0, 0)), Vector((1, 0, 0)))]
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

    def _on(self, d, s):
        line = self.lines[d]
        f = min(max(s / self.STEP, 0.0), len(line) - 1.0)
        i = min(int(f), max(0, len(line) - 2))
        (p, n), (q, m) = line[i], line[min(i + 1, len(line) - 1)]
        return p.lerp(q, f - i), n.lerp(m, f - i)

    def at(self, a, s):
        d = min(max(math.degrees(a), 0.0), 180.0)
        i = min(int(d), 179)
        (p, n), (q, m) = self._on(i, s), self._on(i + 1, s)
        return p.lerp(q, d - i), n.lerp(m, d - i).normalized()

    def space(self, a):
        d = min(max(math.degrees(a), 0.0), 180.0)
        i = min(int(d), 179)
        return lerp(self.room[i], self.room[i + 1], d - i)


def wrapped_arch(skin, prof, a0, a1, steps, mat, box, soft, flat=1):
    """A flare that grows out of the skin: its foot lies along the bodywork, it's squeezed where the panel
    is narrow, and it fades into the arch's edge at both ends. flat > 1 makes straight-edged segments,
    whose foot still follows the skin that many times between two corners."""
    m = MB()
    if soft:                                           # rounded sections, leaving the body on its own line
        pts = [Vector((dn, dr)) for dn, dr in prof]
        ctl = [Vector((0.0, pts[0].y * 1.3))] + pts + [pts[-1]]
        out = []
        for i in range(1, len(ctl) - 2):
            p0, p1, p2, p3 = ctl[i - 1:i + 3]
            for k in range(4 if i < len(ctl) - 3 else 1):
                t = k / 4
                out.append(0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
        prof = [(max(0.0, q.x), q.y) if q.y > 0 else (q.x, q.y) for q in out] + [prof[-1]]
    def section(a):
        e = smooth((a - a0) / math.radians(38)) * smooth((a1 - a) / math.radians(38))
        e = 0.05 + 0.95 * e
        boxk = 1.0 + 0.9 * abs(math.sin(2 * a)) ** 1.5 if box else 1.0
        wide = max(dr for _, dr in prof) * e * boxk
        fit = min(1.0, skin.space(a) / wide)
        rad = Vector((0, math.cos(a), math.sin(a)))
        edge, _ = skin.at(a, 0.0)
        row = []
        for dn, dr in prof:
            if dr > 0:
                s = dr * e * boxk * fit
                p, n = skin.at(a, s)
                out = Vector((1, 0, 0)).lerp(n, min(1.0, s / 0.05)).normalized()
                p = p + out * (dn * e) - n * 0.003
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
        rows.append([m.add_v(q) for q in row])
    for r0, r1 in zip(rows, rows[1:]):
        for j in range(len(prof) - 1):
            m.add_f((r0[j], r1[j], r1[j + 1], r0[j + 1]), mat)
    m.add_f(rows[0], mat)
    m.add_f(list(reversed(rows[-1])), mat)
    return m


def wrapped_extras(side, code, front, skin, a0, a1):
    """Rivets, vents, gills and fins for a wrapped arch, set on the flare itself."""
    kit = K.bvh_mb(side)

    def on_kit(a, s):
        p, n = skin.at(a, s)
        out = (Vector((1, 0, 0)) + n).normalized()
        h = kit.ray_cast(p + out * 0.3, -out)
        return (h[0], h[1]) if h[0] is not None else (p, n)

    def ribbon(path, half_w, thick, mat):
        ps = [p for p, _ in path]
        side.extend(K.strip([(p, n, ps[min(i + 1, len(ps) - 1)] - ps[max(0, i - 1)]) for i, (p, n) in enumerate(path)], half_w, thick, mat))
    deg = math.radians
    if code in ('ar02', 'ar05'):
        for i in range(15):
            a = lerp(a0 + 0.15, a1 - 0.15, i / 14)
            p, n = on_kit(a, min(0.035 if code == 'ar02' else 0.055, skin.space(a) * 0.55))
            side.extend(mb_cyl(p - n * 0.002, p + n * 0.004, 0.005, 'metal', seg=8))
    if code == 'ar04' and front:                       # slots through the back of the flare
        for k in range(4):
            a = deg(126 + k * 8)
            w = skin.space(a)
            path = [on_kit(a, lerp(0.10, 0.62, i / 7) * min(w, 0.09)) for i in range(8)]
            ribbon(path, 0.0075, 0.0012, 'mesh_dark')
    if code == 'ar06' and front:
        side.extend(mb_box((0.80 + AR_DX, 0.935 + AR_DY + getattr(_C, 'AR_FLAP_DY', 0.0), 0.13 + AR_DZ), (0.18, 0.008, 0.18), 'rubber', bevel=0.003))
    if code == 'ar08' and front:                       # three gills sweeping round behind the wheel's crown
        for k in range(3):
            s, b0, b1 = 0.050 + 0.024 * k, 116 + 5 * k, 146
            path = [skin.at(deg(lerp(b0, b1, i / 12)), s) for i in range(13)]
            ribbon(path, 0.0075, 0.0012, 'mesh_dark')
            path = [skin.at(deg(lerp(b0, b1, i / 12)), s + 0.0095) for i in range(13)]
            ribbon(path, 0.003, 0.006, 'paint_arches')
    if code == 'ar09' and front:                       # the open back of the arch: a dark vent under low blades
        b0, b1 = 133, 163
        grid = []
        for i in range(17):
            a = deg(lerp(b0, b1, i / 16))
            w = min(0.066, skin.space(a))
            pts = [skin.at(a, lerp(0.004, w, j / 6)) for j in range(7)]
            grid.append([side.add_v(p + n * 0.0015) for p, n in pts])
        for g0, g1 in zip(grid, grid[1:]):
            for j in range(6):
                side.add_f((g0[j], g1[j], g1[j + 1], g0[j + 1]), 'mesh_dark')
        for k in range(5):
            a = deg(lerp(b0, b1, k / 4))
            t = Vector((0, -math.sin(a), math.cos(a))) * 0.003
            w = min(0.066, skin.space(a)) + 0.003
            foot = [skin.at(a, lerp(0.0, w, q)) for q in (0.0, 0.25, 0.5, 0.75, 1.0)]
            sec = [p - n * 0.003 for p, n in foot] + [p + n * h for (p, n), h in zip(reversed(foot), (0.004, 0.011, 0.013, 0.013, 0.012))]
            lo, hi = [side.add_v(q - t) for q in sec], [side.add_v(q + t) for q in sec]
            side.add_f(lo, 'carbon')
            side.add_f(list(reversed(hi)), 'carbon')
            for i in range(len(sec)):
                j = (i + 1) % len(sec)
                side.add_f((lo[i], hi[i], hi[j], lo[j]), 'carbon')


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
        prof = [(0.0, 0.012), (0.004, 0.006), (0.006, -0.002), (0.0, -0.01), (-0.012, -0.004)]
        mat = 'trim_black'
    elif code == 'ar01':
        label = 'Smooth flare'
        prof = [(0.0, 0.07), (0.008, 0.045), (0.018, 0.016), (0.022, 0.0), (0.014, -0.012), (-0.012, -0.004)]
        track = 0.012
    elif code == 'ar02':
        label = 'Riveted overfender'
        prof = [(0.0, 0.075), (0.03, 0.07), (0.045, 0.04), (0.048, 0.0), (0.04, -0.012), (-0.012, -0.004)]
        track = 0.03
    elif code == 'ar03':
        label = 'Boxed arch'
        prof = [(0.0, 0.06), (0.028, 0.05), (0.035, 0.0), (0.028, -0.012), (-0.012, -0.004)]
        box = True
        track = 0.022
    elif code == 'ar04':
        label = 'Wide flare and vent'
        prof = [(0.0, 0.09), (0.015, 0.06), (0.04, 0.02), (0.05, 0.0), (0.04, -0.012), (-0.012, -0.004)]
        track = 0.035
    elif code == 'ar05':
        label = 'Segmented overfender'
        prof = [(0.0, 0.085), (0.05, 0.08), (0.075, 0.04), (0.078, 0.0), (0.066, -0.012), (-0.012, -0.004)]
        segmented = True
        track = 0.05
    elif code == 'ar06':
        label = 'Rally trims and flaps'
        prof = [(0.0, 0.02), (0.01, 0.012), (0.014, 0.0), (0.006, -0.012), (-0.012, -0.004)]
        mat = 'rubber'
        track = 0.005
    elif code == 'ar07':
        label = 'Pumped widebody'
        prof = [(0.0, 0.16), (0.02, 0.11), (0.045, 0.05), (0.056, 0.012), (0.05, -0.006), (-0.012, -0.004)]
        track = 0.04
    elif code == 'ar08':
        label = 'Vented wings'
        prof = [(0.0, 0.03), (0.01, 0.018), (0.014, 0.0), (0.006, -0.012), (-0.012, -0.004)]
        track = 0.008
    elif code == 'ar09':
        label = 'Open-back race'
        prof = [(0.0, 0.08), (0.04, 0.075), (0.065, 0.03), (0.068, 0.0), (0.055, -0.012), (-0.012, -0.004)]
        open_back = True
        track = 0.045
    o = MB()
    for (yc, front) in ((WHEELBASE_F, True), (WHEELBASE_R, False)):
        side = MB()
        rows = []
        aa1 = a1
        if open_back and front:
            aa1 = math.radians(120)
        if ARCH_WRAP:
            skin = ArchSkin(bvh, yc, front)
            if open_back and front:
                aa1 = math.radians(128)
            side = wrapped_arch(skin, prof, a0, aa1, 7 if segmented else 2 * n, mat, box, code in ('ar01', 'ar04', 'ar07'), 8 if segmented else 1)
            wrapped_extras(side, code, front, skin, a0, aa1)
            o.extend(side)
            continue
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
                rmax = max(0.0, (yc - AR_DOOR) / -math.cos(a) - ARCH_R)
            if not front and AR_RDOOR is not None and math.cos(a) > 0:
                rmax = max(0.0, (AR_RDOOR - yc) / math.cos(a) - ARCH_R)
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
        # extras: everything is placed on the real surface of this kit (or the body under it)
        kit_bvh = K.bvh_mb(side)

        def ssamp(y, z):
            best = (None, None)
            for b in (kit_bvh, bvh):
                if b is None:
                    continue
                p, nrm = K.hit_dir(b, (3.0, y, z), (-1, 0, 0))
                if p is not None and (best[0] is None or p.x > best[0].x):
                    best = (p, nrm)
            return best
        if code == 'ar02' or code == 'ar05':
            for i in range(0, 15):
                a = lerp(a0 + 0.15, a1 - 0.15, i / 14)
                rr = ARCH_R + (0.035 if code == 'ar02' else 0.055)
                y = yc + math.cos(a) * rr
                z = AXLE_Z + math.sin(a) * rr
                p, nrm = ssamp(y, z)
                if p is None:
                    continue
                nrm = Vector(nrm).normalized()
                side.extend(mb_cyl(p - nrm * 0.002, p + nrm * 0.004, 0.005, 'metal', seg=8))
        if code == 'ar04' and front:
            # dark vent behind the front wheel with conforming slats
            yv0, yv1, zv0, zv1 = 0.93 + AR_DY, 1.02 + AR_DY, 0.55 + AR_DZ, 0.65 + AR_DZ

            def vs(u, v):
                return ssamp(u, v)
            side.extend(K.surface_plate(vs, S.rect((yv0 + yv1) / 2, (zv0 + zv1) / 2, yv1 - yv0, zv1 - zv0, r=0.01),
                                        0.002, 'mesh_dark', res=0.01, lift=0.0005))
            for k2 in range(4):
                y = lerp(yv0 + 0.012, yv1 - 0.012, k2 / 3)
                path = K.sample_line(lambda u, v: ssamp(v, u), (zv0 + 0.006, y), (zv1 - 0.006, y), 6)
                if len(path) > 1:
                    side.extend(K.strip(path, 0.005, 0.008, 'trim_black'))
        if code == 'ar06' and front:
            side.extend(mb_box((0.80 + AR_DX, 0.935 + AR_DY + getattr(_C, 'AR_FLAP_DY', 0.0), 0.13 + AR_DZ), (0.18, 0.008, 0.18), 'rubber', bevel=0.003))
        if code == 'ar08' and front:
            # three raked gills on the wing above the arch, each a dark slot with a body-colour lip
            for k2 in range(3):
                z = AR_GILL_Z + k2 * 0.026
                ya, yb_ = 1.12 + AR_DY + k2 * 0.02, 1.40 + AR_DY + k2 * 0.02
                path = K.sample_line(lambda u, v: ssamp(u, v), (ya, z), (yb_, z), 10)
                if len(path) > 1:
                    side.extend(K.strip(path, 0.007, 0.0015, 'mesh_dark'))
                path = K.sample_line(lambda u, v: ssamp(u, v), (ya, z + 0.009), (yb_, z + 0.009), 10)
                if len(path) > 1:
                    side.extend(K.strip(path, 0.003, 0.007, P))
        if code == 'ar09' and front:
            for k2 in range(3):
                a = math.radians(130 + k2 * 14)
                rr = ARCH_R + 0.03
                p, nrm = ssamp(yc + math.cos(a) * rr, AXLE_Z + math.sin(a) * rr)
                if p is None:
                    continue
                side.extend(mb_box((p.x + 0.018, p.y, p.z), (0.04, 0.006, 0.07), 'carbon'))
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

"""The Outlaw's own variants: 10 front bumpers, 10 grilles, 10 bonnets, 10 spoilers.

Late-sixties American fastback: chrome blades, drag-strip and road-race hardware, engines through the
bonnet. Coordinates are metres: u = x across the car, v = z up (faces), or (x, y) on the bonnet. The
bumper face runs z 0.26 .. 0.58 under the lamp tunnel; the grille sits at the back of the tunnel.
See cc_var_kit for the fitment rules.
"""
import math
from mathutils import Vector, Matrix
import cc_shape as S
import cc_sculpt as K
import cc_faces as FC
from cc_lib import MB, mb_box, mb_cyl, mb_lathe, mb_tube, mb_extrude_poly, lerp, smooth
from cc_var_kit import (front_panel, front_finish, yfront, lamp_pod, tow_hook, strap, rear_panel, Rear,
                        bonnet_panel, pins, louvre_panel, Deck, bar_across, fog_lamp, canard, grille_tools,
                        exhaust_zone, wing, endplate, scoop)
from cc_spec import C as _C
import cc_rear as RR

FB_CODES = ['fb%02d' % i for i in range(10)]
GRILLE_CODES = ['gr%02d' % i for i in range(10)]
BN_CODES = ['bn%02d' % i for i in range(10)]
SP_CODES = ['sp%02d' % i for i in range(10)]
FLOOR = _C.EX_FLOOR_Z


def _canards(P, ctx, bvh, specs):
    for (z, L_, a) in specs:
        c = canard(1, z, ctx, bvh, length=L_, angle=a)
        P.add(c)
        P.add(c.mirrored_x())


# ================================================================ front bumpers
def front_beam(bvh, z, sec, mat='trim_chrome', x0=None, side=1, trim=0.0):
    """A bumper blade swept round the nose and both corners as far as the wheel arch (from x0 outwards on
    one side if x0 is given). sec is the (out, up) section."""
    xc, yc = 0.58, _C.NOSE_Y - 0.34
    pts = []

    def ray(o, d):
        h = bvh.ray_cast(Vector((o[0], o[1], z)), Vector((d[0], d[1], 0)), 3.0)
        if h[0] is not None:
            pts.append((h[0].x, -h[0].y))
    for k in range(21):
        ray((xc * k / 20, 4.0), (0, -1))
    for k in range(1, 18):
        a = math.pi / 2 * k / 18
        ray((xc + math.sin(a) * 1.5, yc + math.cos(a) * 1.5), (-math.sin(a), -math.cos(a)))
    y = yc
    while y > _C.FB_SEAM + 0.02:
        ray((2.0, y), (-1, 0))
        y -= 0.03
    out = [pts[0]]
    for p in pts[1:]:
        if p[0] >= out[-1][0] - 0.004 or p[1] > out[-1][1]:
            out.append(p)
    path = RR.Path(out)
    e = path.end - trim
    s = (-e, e) if x0 is None else ((path.s_of_x(x0), e) if side > 0 else (-e, -path.s_of_x(x0)))
    b = RR.Tail.beam(None, path, sec, s[0], s[1], mat, taper=0.02 if x0 is None else 0.0)
    b.v = [Vector((v[0], -v[1], v[2])) for v in b.v]
    return RR.closed(b)


def make_fb(ctx, code):
    P = front_panel(ctx, code)
    PB = 'paint_fbumper'
    plate_z, plate_w, label = 0.42, 0.27, ''
    if code == 'fb00':
        label = 'Chrome blade'
        K.refine(P.bm, 0.03)
        P.snapshot()
        P.cut([S.rect(0, 0.315, 1.05, 0.055, r=0.02)], depth=0.05, back='mesh_dark', both=False)
        plate_z = 0.425
    elif code == 'fb01':
        label = 'Road racer'
        # a wide air dam with a round brake duct each side
        P.shape(K.total(K.step((0.95, 0.455), (-0.95, 0.455), -0.012, 0.012), K.mirror(K.plateau(S.circle(0.66, 0.36, 0.085, 28), -0.016, 0.01))))
        P.snapshot()
        P.cut([S.trap(0, 0.285, 0.435, 1.02, 0.90, r=0.02)], depth=0.08, back='mesh_honeycomb', both=False)
        P.cut([S.circle(0.66, 0.36, 0.062, 28)], depth=0.12, back='trim_black')
        plate_z = 0.515
    elif code == 'fb02':
        label = 'Split chrome'
        P.shape(K.plateau(S.rect(0, 0.40, 0.90, 0.24, r=0.03), -0.014, 0.014))
        P.snapshot()
        P.cut([S.rect(0, 0.40, 0.80, 0.18, r=0.03)], depth=0.06, back='mesh_wire', both=False)
        plate_z = 0.545
    elif code == 'fb03':
        label = 'Shaved'
        P.shape(K.total(K.ridge((-0.86, 0.43), (0.86, 0.43), 0.014, 0.10)))
        P.snapshot()
        P.cut([S.rect(0, 0.325, 0.90, 0.028, r=0.012)], depth=0.05, back='trim_black', both=False)
        plate_z = 0.40
    elif code == 'fb04':
        label = 'Strip chin'
        P.shape(K.total(K.step((0.95, 0.40), (-0.95, 0.40), 0.022, 0.012)))
        P.snapshot()
        P.cut([S.rect(0.26, 0.335, 0.34, 0.07, r=0.03)], depth=0.08, back='mesh_wire')
        plate_z = 0.50
    elif code == 'fb05':
        label = 'Push bar'
        P.shape(K.band(0.36, 0.50, -0.016, 0.014))
        P.snapshot()
        P.cut([S.rect(0, 0.43, 1.10, 0.09, r=0.012)], depth=0.06, back='mesh_wire', both=False)
        plate_z = 0.304                               # under the cage, in full view
        plate_w = 0.26
    elif code == 'fb06':
        label = 'Night race'
        P.shape(K.plateau(S.rect(0, 0.41, 1.36, 0.21, r=0.02), -0.022, 0.014))
        P.snapshot()
        P.cut([S.rect(0, 0.41, 1.24, 0.15, r=0.02)], depth=0.09, back='trim_black', both=False)
        plate_z = 0.535
    elif code == 'fb07':
        label = 'Pro touring'
        P.shape(K.total(K.ridge((-0.88, 0.50), (0.88, 0.50), 0.016, 0.03),
                        K.mirror(K.plateau([(0.52, 0.30), (0.80, 0.30), (0.80, 0.46), (0.60, 0.46)], -0.024, 0.014))))
        P.snapshot()
        P.cut([S.trap(0, 0.29, 0.445, 0.92, 0.70, r=0.02)], depth=0.09, back='mesh_honeycomb', both=False)
        P.cut([[(0.56, 0.315), (0.775, 0.315), (0.775, 0.445), (0.625, 0.445)]], depth=0.08, back='mesh_honeycomb')
        plate_z = 0.535
    elif code == 'fb08':
        label = 'Shark mouth'
        # a painted fighter-plane grin: real teeth in a deep red-lipped mouth
        K.refine(P.bm, 0.018)
        P.snapshot()
        P.cut([FC.grin(0.72, 0.29, 0.45, 0.17, 0.075, power=1.8, tip=0.02)], depth=0.10, back='trim_black', both=False)
        plate_z = 0.53
        plate_w = 0.26
    elif code == 'fb09':
        label = 'Bareknuckle'
        P.shape(K.total(K.mirror(K.plateau([(0.44, 0.55), (0.84, 0.555), (0.84, 0.28), (0.60, 0.28)], 0.04, 0.018)),
                        K.plateau(S.rect(0, 0.38, 0.86, 0.22, r=0.02), -0.022, 0.012)))
        P.snapshot()
        P.cut([[(-0.40, 0.285), (0.40, 0.285), (0.36, 0.47), (0.12, 0.41), (-0.12, 0.41), (-0.36, 0.47)]], depth=0.08,
              back='mesh_honeycomb', both=False)
        P.cut([[(0.53, 0.32), (0.72, 0.32), (0.76, 0.50)]], depth=0.08, back='mesh_dark')
        plate_z = 0.535
    bvh = P.done()
    pre = P.pre
    yf = lambda x, z: yfront(bvh, x, z)
    if code == 'fb00':
        z, h, d = 0.535, 0.082, 0.050
        P.add(front_beam(pre, z, [(-0.03, z - h / 2), (d * 0.62, z - h / 2), (d, z - h * 0.16), (d, z + h * 0.16), (d * 0.62, z + h / 2), (-0.03, z + h / 2)]))
        P.add(front_beam(pre, z, [(d - 0.01, z - 0.005), (d + 0.004, z - 0.005), (d + 0.004, z + 0.005), (d - 0.01, z + 0.005)], mat='trim_satin', trim=0.02))
        for sx in (1, -1):
            x = 0.33 * sx
            P.add(mb_box((x, yf(x, 0.50) + 0.056, 0.500), (0.045, 0.034, 0.125), 'trim_chrome', bevel=0.014))
            P.add(K.surface_plate(lambda u, v: K.front_pt(bvh, u, v), S.rect(0.655 * sx, 0.40, 0.13, 0.05, r=0.02), 0.006,
                                  'lamp_amber', res=0.01, lift=0.0004, side_mat='trim_chrome'))
    elif code == 'fb01':
        P.add(bar_across(pre, -0.46, 0.46, 0.36, 0.014, 0.014, PB, inset=0.03, n=24))
    elif code == 'fb02':
        for sx in (1, -1):
            P.add(front_beam(pre, 0.515, RR.rr(-0.03, 0.052, 0.4675, 0.5625, 0.018, 5), x0=0.47, side=sx))
            x = 0.485 * sx
            P.add(mb_box((x, yf(x, 0.49) + 0.050, 0.485), (0.045, 0.04, 0.155), 'trim_chrome', bevel=0.016))
            P.add(fog_lamp(0.30 * sx, 0.40, yf(0.30 * sx, 0.40) - 0.045, r=0.045))
    elif code == 'fb04':
        for sx in (1, -1):
            P.add(tow_hook(0.50 * sx, 0.33, yf(0.50 * sx, 0.33) - 0.006, mat='trim_red'))
    elif code == 'fb05':
        # welded tube cage standing off the face, with four round lamps
        y0 = max(yf(x, z) for x in (-0.5, 0, 0.5) for z in (0.31, 0.44, 0.55)) + 0.055
        T = lambda a, b, r=0.021: P.add(mb_cyl(a, b, r, 'metal_dark', seg=14))
        for z in (0.375, 0.545):
            T((-0.62, y0, z), (0.62, y0, z))
            for sx in (1, -1):
                T((0.62 * sx, y0, z), (0.74 * sx, yf(0.74 * sx, z) - 0.01, z))
        for x in (-0.62, -0.31, 0.31, 0.62):
            T((x, y0, 0.375), (x, y0, 0.545), 0.016)
        for x in (-0.46, 0.46):
            T((x, y0, 0.46), (x, yf(x, 0.36) - 0.01, 0.355), 0.016)
        for x in (-0.465, -0.155, 0.155, 0.465):
            P.add(lamp_pod(x, 0.46, y0 + 0.012, r=0.062))
    elif code == 'fb06':
        yy = min(yf(x, 0.50) for x in (-0.5, 0.0, 0.5))
        for x in (0.155, 0.46):
            P.mirrored(lamp_pod(x, 0.41, yy + 0.006, r=0.066))
        P.add(bar_across(pre, -0.60, 0.60, 0.41, 0.02, 0.012, 'metal_dark', inset=0.05, n=24))
    elif code == 'fb07':
        yc = min(yf(x, 0.47) for x in (-0.3, 0, 0.3)) - 0.075
        P.add(mb_box((0, yc, 0.37), (0.66, 0.05, 0.12), 'metal_dark'))
        for k in range(13):
            P.add(mb_box((0, yc + 0.026, 0.316 + k * 0.009), (0.64, 0.004, 0.003), 'metal'))
        for sx in (1, -1):
            P.add(bar_across(bvh, 0.60 * sx, 0.79 * sx, 0.462, 0.007, 0.006, 'lamp_sig', inset=-0.001, n=10))
    elif code == 'fb08':
        # teeth along both lips, tips meeting in the middle; a red lip round the mouth
        lo = lambda t: 0.29 + 0.17 * abs(t) ** 1.8
        hi = lambda t: 0.45 + 0.075 * abs(t) ** 1.8
        samp = lambda u, v: (lambda p, n: (p - Vector((0, 0.012, 0)), Vector((0, 1, 0))) if p is not None else (None, None))(*K.front_pt(pre, u, v))
        n = 15
        for k in range(n):
            t0, t1 = lerp(-0.90, 0.90, k / n), lerp(-0.90, 0.90, (k + 1) / n)
            tm = (t0 + t1) / 2
            gap = hi(tm) - lo(tm)
            for (e, sgn, frac) in ((hi, -1, 0.52), (lo, 1, 0.42)):
                a, b = (t0 * 0.72, e(t0) + 0.004 * -sgn), (t1 * 0.72, e(t1) + 0.004 * -sgn)
                c = (tm * 0.72, e(tm) + sgn * gap * frac)
                q = []
                for (x, z) in (a, b, c):
                    p, _ = samp(x, z)
                    q.append(p if p is not None else Vector((x, yf(x, z) - 0.012, z)))
                tooth = MB()
                fr = [tooth.add_v(p) for p in q]
                bk = [tooth.add_v(p - Vector((0, 0.016, 0))) for p in q]
                tooth.add_f(fr, 'stripe'); tooth.add_f(list(reversed(bk)), 'stripe')
                for i in range(3):
                    j = (i + 1) % 3
                    tooth.add_f((fr[i], fr[j], bk[j], bk[i]), 'stripe')
                P.add(tooth)
        for e, off in ((lo, -0.009), (hi, 0.009)):
            path = []
            for k in range(41):
                t = lerp(-0.985, 0.985, k / 40)
                p, nn = K.front_pt(pre, t * 0.72, e(t) + off)
                if p is not None:
                    path.append((p, Vector(nn)))
            path = [(p, n, path[min(len(path) - 1, i + 1)][0] - path[max(0, i - 1)][0]) for i, (p, n) in enumerate(path)]
            P.add(K.strip(path, 0.008, 0.004, 'trim_red'))
    elif code == 'fb09':
        _canards(P, ctx, bvh, [(0.50, 0.14, 12), (0.41, 0.11, 8)])
    plate = front_finish(ctx, P, plate_z, plate_w)
    return P.bm, P.extra, label, plate


# ================================================================ grilles (at the back of the tunnel)
def make_grille(ctx, code):
    o = MB()
    g = grille_tools(ctx, o)
    poly, VC = g.poly, g.VC
    W2 = max(p[0] for p in poly)
    full = S.shrink_poly(poly, 0.010)
    mesh = lambda m, d=0.03: o.extend(mb_box((0, g.yat(0, VC, d), VC), (2 * W2 - 0.012, 0.004, 0.15), m))
    label = ''

    def star(u, v, r, mat_='trim_chrome'):
        y = g.yat(u, v, -0.012)
        pts = []
        for k in range(10):
            a = math.pi / 2 + math.pi * k / 5
            q = r if k % 2 == 0 else r * 0.42
            pts.append((u + math.cos(a) * q, v + math.sin(a) * q))
        return mb_extrude_poly(pts, y - 0.014, y, mat_, plane='xz')
    if code == 'gr00':
        label = 'Deep slats'
        mesh('mesh_dark')
        g.bars_h(full, 7, 0.0056, 'trim_satin', d=0.016, depth=0.012)
        o.extend(star(-0.21, VC, 0.044))
    elif code == 'gr01':
        label = 'Egg crate'
        g.bars_h(full, 5, 0.006, 'trim_chrome', d=0.014, depth=0.02)
        g.bars_v(full, 18, 0.006, 'trim_chrome', d=0.014, depth=0.02)
    elif code == 'gr02':
        label = 'Honeycomb'
        mesh('mesh_dark', 0.034)
        g.cells(full, 0.034, 0.029, lambda u, v: g.hex_ring(u, v, r=0.018))
        o.extend(star(0.0, VC, 0.05, 'trim_red'))
    elif code == 'gr03':
        label = 'Split nose'
        a = S.rect(0.195, VC, 0.27, 0.125, r=0.02)
        g.nose('paint_fbumper', [a, S.mirror_u(a)], fn=K.ridge((0.0, 0.55), (0.0, 0.78), 0.03, 0.05), depth=0.03)
        for p_ in (a, S.mirror_u(a)):
            g.bars_h(S.shrink_poly(p_, 0.006), 5, 0.007, 'trim_gloss', d=0.012)
    elif code == 'gr04':
        label = 'Chrome teeth'
        mesh('mesh_dark', 0.036)
        g.bars_v(full, 13, 0.026, 'trim_chrome', d=0.004, depth=0.034)
    elif code == 'gr05':
        label = 'Red line'
        o.extend(g.frame(S.rect(0, VC, 2 * W2 - 0.03, 0.135, r=0.012), 'trim_red', w=0.007, out=0.0))
        mesh('mesh_honeycomb', 0.022)
        o.extend(star(0.20, VC, 0.036, 'trim_red'))
    elif code == 'gr06':
        label = 'Blackout'
        g.nose('trim_gloss', [S.rect(0, VC, 0.56, 0.018, r=0.007)], depth=0.02)
    elif code == 'gr07':
        label = 'Bullet plate'
        o.extend(g.frame(poly, 'metal_dark'))
        g.punched(S.rect(0, VC, 2 * W2 - 0.04, 0.13, r=0.01), 0.034, 0.032, 0.011)
    elif code == 'gr08':
        label = 'Driving lamps'
        mesh('mesh_wire', 0.03)
        for sx in (1, -1):
            o.extend(lamp_pod(0.16 * sx, VC, g.yat(0.16 * sx, VC, -0.012), r=0.060, mat='trim_chrome'))
    elif code == 'gr09':
        label = 'Billet'
        g.bars_h(full, 9, 0.0095, 'metal', d=0.008, depth=0.022)
    return o, label


# ================================================================ bonnets
YE = 1.43          # the engine's middle


def _bug_catcher(P, zb):
    """A supercharger through the bonnet: ribbed blower case, drive pulleys and belt, a three-hole scoop."""
    o = MB()
    y0, y1 = YE - 0.24, YE + 0.24
    o.extend(mb_box((0, YE + 0.04, zb + 0.02), (0.44, 0.74, 0.035), 'trim_black', bevel=0.01))
    o.extend(mb_box((0, YE, zb + 0.095), (0.27, 0.48, 0.15), 'metal', bevel=0.045))
    for k in range(11):
        y = lerp(y0 + 0.02, y1 - 0.02, k / 10)
        o.extend(mb_box((0, y, zb + 0.095), (0.29, 0.009, 0.162), 'metal', bevel=0.004))
    # drive: a big crank pulley, a small blower pulley and the toothed belt
    yb = y1 + 0.055
    za, r0, r1 = zb + 0.11, 0.075, 0.048
    o.extend(mb_cyl((0, y1 - 0.01, za), (0, yb + 0.035, za), 0.022, 'metal', seg=16))
    o.extend(mb_cyl((0, yb - 0.035, za), (0, yb + 0.035, za), r0, 'metal', seg=32))
    o.extend(mb_lathe([(r0 + 0.004, -0.030), (r0 + 0.010, -0.030), (r0 + 0.010, 0.030), (r0 + 0.004, 0.030)], 'rubber', seg=36, axis='y', center=(0, yb, za)))
    for sx in (1, -1):
        o.extend(mb_box(((r0 + 0.004) * sx * 0.96, yb, za - 0.065), (0.007, 0.06, 0.13), 'rubber'))
    # injector hat
    zt = zb + 0.17
    o.extend(mb_box((0, YE, zt + 0.02), (0.25, 0.42, 0.04), 'metal_dark', bevel=0.012))
    hat = MB()
    prof = [(YE - 0.21, zt + 0.035), (YE + 0.19, zt + 0.035), (YE + 0.23, zt + 0.062), (YE + 0.23, zt + 0.150), (YE + 0.10, zt + 0.158), (YE - 0.21, zt + 0.085)]
    hat.extend(mb_extrude_poly(prof, -0.155, 0.155, 'trim_chrome', plane='yz', at=0.0))
    o.extend(hat)
    for x in (-0.098, 0.0, 0.098):
        o.extend(mb_cyl((x, YE + 0.225, zt + 0.106), (x, YE + 0.2335, zt + 0.106), 0.041, 'trim_black', seg=24))
        o.extend(mb_cyl((x, YE + 0.234, zt + 0.106), (x, YE + 0.2365, zt + 0.106), 0.036, 'trim_red', seg=24))
        o.extend(mb_box((x, YE + 0.238, zt + 0.106), (0.07, 0.003, 0.005), 'metal'))
    return o


def _stacks(zb):
    """Eight velocity stacks in two rows on a polished manifold."""
    o = MB()
    o.extend(mb_box((0, YE, zb + 0.015), (0.44, 0.60, 0.03), 'trim_black', bevel=0.01))
    o.extend(mb_box((0, YE, zb + 0.045), (0.34, 0.52, 0.05), 'metal', bevel=0.016))
    for sx in (1, -1):
        for i in range(4):
            y = lerp(YE - 0.195, YE + 0.195, i / 3)
            M = Matrix.Translation((0.095 * sx, y, zb + 0.065)) @ Matrix.Rotation(math.radians(9 * sx), 4, 'Y')
            t = mb_lathe([(0.032, 0.0), (0.032, 0.10), (0.036, 0.125), (0.050, 0.143), (0.053, 0.147), (0.047, 0.146), (0.030, 0.122), (0.027, 0.06)],
                         'trim_chrome', seg=28, axis='z')
            t.extend(mb_lathe([(0.029, 0.07), (0.0, 0.07)], 'trim_black', seg=20, axis='z'))
            o.extend(t.transformed(M))
    for sx in (1, -1):
        o.extend(mb_cyl((0.19 * sx, YE - 0.24, zb + 0.06), (0.19 * sx, YE + 0.24, zb + 0.06), 0.011, 'trim_red', seg=10))
    return o


def make_bonnet(ctx, code):
    P = bonnet_panel(ctx, code)
    label = ''
    if code == 'bn00':
        label = 'Twin nostrils'
        K.refine(P.bm, 0.05)
        P.shape(K.total(K.ridge((0.0, 0.76), (0.0, 2.02), 0.010, 0.22),
                        K.mirror(K.plateau([(0.18, 1.62), (0.40, 1.62), (0.38, 2.00), (0.20, 2.00)], -0.012, 0.02))))
        P.snapshot()
        P.cut([S.rect(0.29, 1.80, 0.12, 0.26, r=0.02)], depth=0.02)
    elif code == 'bn01':
        label = 'Power bulge'
    elif code == 'bn02':
        label = 'Shaker'
    elif code == 'bn03':
        label = 'Cowl hood'
    elif code == 'bn04':
        label = 'Supercharger'
    elif code == 'bn05':
        label = 'Ram air'
        P.shape(K.ridge((0.0, 0.78), (0.0, 2.2), 0.012, 0.06))
    elif code == 'bn06':
        label = 'Six pack'
        P.shape(K.plateau([(-0.44, 0.90), (0.44, 0.90), (0.38, 2.0), (-0.38, 2.0)], 0.012, 0.03))
    elif code == 'bn07':
        label = 'Twin stripes'
    elif code == 'bn08':
        label = 'Louvred'
        P.shape(K.mirror(K.plateau([(0.16, 1.00), (0.58, 1.00), (0.52, 1.98), (0.16, 1.98)], -0.010, 0.012)))
        P.snapshot()
        P.cut([S.rect(0.35, 1.25, 0.28, 0.36, r=0.01), S.rect(0.34, 1.74, 0.26, 0.36, r=0.01)], depth=0.02)
    elif code == 'bn09':
        label = 'Velocity stacks'
    P.done()
    top = lambda x, y: K.top_pt(P.bvh, x, y)[0].z
    if code == 'bn00':
        for sx in (1, -1):
            louvre_panel(P, 0.29 * sx, 1.80, 0.12, 0.26, 5, mat='trim_black', angle=34)
    elif code == 'bn01':
        P.add(K.bulge(P.bvh, 0.80, 2.08, lambda t: 0.0, lambda t: lerp(0.34, 0.20, t), 0.036, 0.060, 0.16, 0.10))
        P.add(K.bulge(P.bvh, 0.80, 2.14, lambda t: 0.0, lambda t: 0.030, 0.046, 0.022, 0.10, 0.10, nt=2))
    elif code == 'bn02':
        for sx in (1, -1):
            P.add(K.bulge(P.bvh, 0.80, 2.16, lambda t: sx * lerp(0.52, 0.40, t), lambda t: 0.036, 0.013, 0.026, 0.10, 0.08, nt=2))
        P.add(mb_box((0, 1.36, top(0, 1.36) + 0.002), (0.52, 0.66, 0.012), 'trim_black', bevel=0.004))
        P.add(scoop(P.bvh, 0.0, 1.62, 1.08, 0.42, 0.105, mat='trim_satin', mouth='mesh_honeycomb'))
        P.add(mb_box((0, 1.622, top(0, 1.62) + 0.055), (0.012, 0.012, 0.085), 'trim_red'))
    elif code == 'bn03':
        # rises towards the windscreen, where its mouth faces back
        P.add(K.bulge(P.bvh, 0.775, 1.98, lambda t: 0.0, lambda t: lerp(0.38, 0.24, t), 0.062, 0.070, 0.75))
        z3 = top(0, 0.775)
        P.add(mb_box((0, 0.7735, z3 + 0.031), (0.60, 0.004, 0.040), 'mesh_dark', bevel=0.0015))
        pins(P, [(0.66, 2.16)])
    elif code == 'bn04':
        zb = max(top(x, y) for x in (-0.2, 0, 0.2) for y in (YE - 0.3, YE, YE + 0.3)) - 0.012
        P.add(_bug_catcher(P, zb))
        pins(P, [(0.66, 2.16)])
    elif code == 'bn05':
        for sx in (1, -1):
            P.add(scoop(P.bvh, 0.30 * sx, 1.70, 1.14, 0.26, 0.070, mouth='mesh_honeycomb'))
    elif code == 'bn06':
        P.add(scoop(P.bvh, 0.0, 1.86, 1.06, 0.68, 0.085, mat='trim_satin', mouth='mesh_honeycomb'))
        pins(P, [(0.68, 2.16), (0.68, 0.86)])
    elif code == 'bn07':
        for sx in (1, -1):
            P.add(K.surface_plate(lambda u, v: K.top_pt(P.bvh, u, v), [(0.05 * sx, 0.745), (0.24 * sx, 0.745), (0.24 * sx, 2.285), (0.05 * sx, 2.285)][::sx],
                                  0.0010, 'stripe', res=0.05, lift=0.0006))
        pins(P, [(0.66, 2.16)])
    elif code == 'bn08':
        for sx in (1, -1):
            louvre_panel(P, 0.35 * sx, 1.25, 0.28, 0.36, 8, mat='paint_bonnet', angle=32)
            louvre_panel(P, 0.34 * sx, 1.74, 0.26, 0.36, 8, mat='paint_bonnet', angle=32)
        pins(P, [(0.68, 2.14)])
    elif code == 'bn09':
        for sx in (1, -1):
            P.add(K.bulge(P.bvh, 0.80, 2.16, lambda t: sx * lerp(0.50, 0.40, t), lambda t: 0.032, 0.011, 0.024, 0.10, 0.08, nt=2))
        zb = max(top(x, y) for x in (-0.2, 0, 0.2) for y in (YE - 0.3, YE, YE + 0.3)) - 0.012
        P.add(_stacks(zb))
    return P.bm, P.extra, label


# ================================================================ spoilers
def make_spoiler(ctx, code):
    D = Deck(ctx)
    o = MB()
    PS = 'paint_spoiler'
    E = D.edge
    label = ''
    if code == 'sp00':
        label = 'Tail flick'
        o.extend(D.lip(0.045, 0.78, thick=0.022))
    elif code == 'sp01':
        label = 'Ducktail'
        o.extend(D.duck(E + 0.03, 0.085, 0.82, length=0.075))
    elif code == 'sp02':
        label = 'Pedestal'
        yl, zw = E + 0.16, D.zt(0, E + 0.1) + 0.095
        o.extend(wing(1.62, 0.17, yl, zw, thick=0.11, aoa=6, camber=0.03))
        for x in (0.70, 0.24):
            for sx in (1, -1):
                o.extend(D.post(x * sx, E + 0.09, yl - 0.08, zw, w=0.05, mat=PS, rake=0.05))
    elif code == 'sp03':
        label = 'Sky wing'
        # superspeedway: two swept fins as tall as the roof and a wing right across the top
        yl, zw = E + 0.02, 1.58
        o.extend(wing(1.70, 0.21, yl, zw, thick=0.11, aoa=5, camber=0.05))
        for sx in (1, -1):
            x = 0.80 * sx
            zb = D.zt(x * 0.97, E + 0.25)
            pts = [(E + 0.40, zb - 0.006), (E + 0.04, D.zt(x * 0.97, E + 0.04) - 0.006), (yl - 0.235, zw + 0.015), (yl - 0.02, zw + 0.055), (yl + 0.03, zw + 0.02)]
            o.extend(mb_extrude_poly(pts, -0.016, 0.016, PS, plane='yz', at=x))
            o.extend(mb_box((x, E + 0.22, zb + 0.004), (0.10, 0.36, 0.012), 'trim_satin', bevel=0.004))
    elif code == 'sp04':
        label = 'Drag chute'
        yl, zw = E + 0.16, D.zt(0, E + 0.1) + 0.20
        o.extend(wing(1.44, 0.24, yl, zw, thick=0.08, aoa=10, camber=0.04))
        for sx in (1, -1):
            o.extend(endplate(0.72 * sx, [(yl + 0.03, zw - 0.08), (yl - 0.28, zw - 0.06), (yl - 0.29, zw + 0.08), (yl - 0.02, zw + 0.04)], 'trim_red'))
            o.extend(D.post(0.44 * sx, E + 0.12, yl - 0.09, zw, w=0.012, mat='metal'))
        # the parachute, packed in its bag behind the deck on two tubes
        zc = D.zt(0, E) + 0.050
        o.extend(mb_cyl((-0.10, E + 0.16, zc - 0.03), (-0.10, E - 0.20, zc - 0.03), 0.011, 'metal', seg=10))
        o.extend(mb_cyl((0.10, E + 0.16, zc - 0.03), (0.10, E - 0.20, zc - 0.03), 0.011, 'metal', seg=10))
        o.extend(mb_box((0, E - 0.17, zc + 0.055), (0.27, 0.20, 0.17), 'trim_red', bevel=0.045))
        for x in (-0.07, 0.07):
            o.extend(mb_box((x, E - 0.17, zc + 0.055), (0.022, 0.206, 0.176), 'interior_trim', bevel=0.045))
        o.extend(mb_cyl((0, E - 0.27, zc + 0.06), (0, E - 0.285, zc + 0.06), 0.022, 'metal', seg=14))
    elif code == 'sp05':
        label = 'GT wing'
        yl, zw = E + 0.22, 1.25
        o.extend(D.lip(0.04, 0.74, thick=0.018))
        o.extend(wing(1.58, 0.25, yl, zw))
        for sx in (1, -1):
            o.extend(endplate(0.79 * sx, [(yl + 0.02, zw - 0.07), (yl - 0.29, zw - 0.09), (yl - 0.30, zw + 0.07), (yl - 0.02, zw + 0.06)]))
            o.extend(D.post(0.42 * sx, E + 0.17, yl - 0.1, zw))
    elif code == 'sp06':
        label = 'Swan neck'
        yl, zw = E + 0.24, 1.22
        o.extend(wing(1.60, 0.26, yl, zw, camber=0.06))
        for sx in (1, -1):
            # rises ahead of the wing and hooks over onto its top
            x, yb = 0.36 * sx, E + 0.38
            zb, c = D.zt(x, yb), yl - 0.10
            o.extend(mb_extrude_poly([(yb + 0.05, zb - 0.01), (yb + 0.02, zb + 0.10), (yl + 0.055, zw + 0.03), (yl + 0.02, zw + 0.085), (c, zw + 0.095),
                                      (c - 0.05, zw + 0.075), (c - 0.05, zw + 0.022), (c + 0.03, zw + 0.022), (c + 0.03, zw + 0.055), (yl - 0.005, zw + 0.050),
                                      (yl + 0.025, zw + 0.01), (yb - 0.03, zb + 0.09), (yb - 0.05, zb - 0.01)], -0.008, 0.008, 'trim_black', plane='yz', at=x))
            o.extend(endplate(0.80 * sx, [(yl + 0.02, zw - 0.06), (yl - 0.30, zw - 0.06), (yl - 0.31, zw + 0.05), (yl, zw + 0.03)]))
    elif code == 'sp07':
        label = 'Carbon gurney'
        o.extend(D.lip(0.13, 0.82, thick=0.03, kick=0.03, mat='carbon'))
    elif code == 'sp08':
        label = 'Dual element'
        yl, zw = E + 0.22, 1.24
        o.extend(wing(1.60, 0.21, yl, zw, aoa=6))
        o.extend(wing(1.60, 0.10, yl - 0.19, zw + 0.06, aoa=28, thick=0.09, mat='carbon'))
        for sx in (1, -1):
            o.extend(endplate(0.805 * sx, [(yl + 0.03, zw - 0.08), (yl - 0.30, zw - 0.07), (yl - 0.31, zw + 0.13), (yl - 0.05, zw + 0.07)], 'carbon'))
            o.extend(D.post(0.44 * sx, E + 0.19, yl - 0.1, zw))
    elif code == 'sp09':
        label = 'Luggage rack'
        y0, y1 = E + 0.50, E + 0.10
        zr = max(D.zt(x, y) for x in (0.0, 0.52) for y in (y0, y1)) + 0.05
        for sx in (1, -1):
            x = 0.52 * sx
            for yy in (y0, y1):
                o.extend(mb_cyl((x, yy, D.zt(x, yy) - 0.002), (x, yy, zr), 0.009, 'trim_chrome', seg=10))
            o.extend(mb_cyl((x, y0 + 0.02, zr), (x, y1 - 0.02, zr), 0.010, 'trim_chrome', seg=10))
        for k in range(6):
            y = lerp(y0, y1, k / 5)
            o.extend(mb_box((0, y, zr), (1.04, 0.022, 0.008), 'trim_chrome', bevel=0.003))
    return o, label

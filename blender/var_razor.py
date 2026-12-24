"""The Razor's own variants: 10 front bumpers, 10 nose panels, 10 front lids, 10 spoilers, and its
louvred engine cover.

Eighties exotic: flat planes, hard black slots, blades, wedges and neon. Coordinates are metres:
u = x across the car, v = z up (faces), or (x, y) on the lid. The bumper face runs z 0.17 .. 0.39 under
the lamp line; the nose panel is the 6 cm strip between the lamps. The front lid has the luggage under
it, not an engine, so nothing pokes through. The pop-ups take x 0.36 .. 0.62, y 1.60 .. 1.92.
See cc_var_kit for the fitment rules.
"""
import math
from mathutils import Vector, Matrix
import cc_shape as S
import cc_sculpt as K
from cc_lib import MB, mb_box, mb_cyl, mb_lathe, mb_extrude_poly, lerp, smooth
from cc_var_kit import (front_panel, front_finish, yfront, lamp_pod, tow_hook, strap, bonnet_panel, pins, louvre_panel,
                        Deck, bar_across, canard, grille_tools, wing, endplate, scoop, blade_louvres)
from cc_spec import C as _C
from cc_var_front import slot_blades
import cc_rear as RR

FB_CODES = ['fb%02d' % i for i in range(10)]
GRILLE_CODES = ['gr%02d' % i for i in range(10)]
BN_CODES = ['bn%02d' % i for i in range(10)]
SP_CODES = ['sp%02d' % i for i in range(10)]


# ================================================================ the engine cover (part of the stock car)
COVER = dict(x=0.36, y=(-0.72, -1.58), blades=9)


def boot_detail(bm):
    """Opens the engine cover and lays black louvres in it; slats the panel between the tail lamps.
    Changes the boot's bmesh and returns the added parts."""
    y1, y0 = COVER['y']
    hx = COVER['x']
    bm.normal_update()
    pre = K.bvh_bm(bm)
    samp = lambda x, y: K.top_pt(pre, x, y)
    o = MB()
    hole = [(-hx, y1), (-hx + 0.05, y0), (hx - 0.05, y0), (hx, y1)]
    o.extend(S.cut(bm, [hole], 'z', 1, 0.022, 'trim_black', 'mesh_dark', min_dot=0.5, back=False))
    n = COVER['blades']
    w = lambda y: hx - 0.05 * (y1 - y) / (y1 - y0)
    for k in range(n):
        yf = lerp(y1, y0, (k + 0.10) / n)
        yr = lerp(y1, y0, (k + 1.12) / n)
        rows = []
        for i in range(13):
            t = lerp(-1, 1, i / 12)
            za = samp(t * w(yf) * 0.98, yf)[0].z
            zb = samp(t * w(yr) * 0.98, max(yr, y0 + 0.004))[0].z
            a = Vector((t * (w(yf) - 0.004), yf, za + 0.026))
            b = Vector((t * (w(yr) - 0.004), yr, zb - 0.004))
            rows.append([a + Vector((0, 0.004, -0.006)), a, b, b - Vector((0, 0, 0.006))])
        o.extend(RR.shell(rows, 'trim_satin' if k == 0 else 'trim_black', None, 0.0))
    # painted side strips frame the louvres
    # slats across the panel between the lamps, broken by the number plate
    face = lambda u, v: K.front_pt(pre, u, v, front=False)
    z0, z1 = _C.TAIL_SLATS
    for k in range(6):
        z = lerp(z0, z1, (k + 0.5) / 6)
        for (a, b) in ((-0.445, -0.285), (0.285, 0.445)):
            rows = []
            for i in range(9):
                x = lerp(a, b, i / 8)
                p, _ = face(x, z)
                if p is None:
                    continue
                rows.append([(x, p.y + 0.004, z - 0.009), (x, p.y - 0.013, z - 0.006), (x, p.y - 0.013, z + 0.001), (x, p.y + 0.004, z + 0.007)])
            if len(rows) > 1:
                o.extend(RR.shell(rows, 'trim_satin', None, 0.0))
    return o


# ================================================================ front bumpers
def _beam(bvh, z, sec, mat, **kw):
    from var_muscle import front_beam
    return front_beam(bvh, z, sec, mat, **kw)


def make_fb(ctx, code):
    P = front_panel(ctx, code)
    PB = 'paint_fbumper'
    plate_z, plate_w, label = 0.300, 0.27, ''
    R, Mi, T = S.rect, K.mirror, K.total
    if code == 'fb00':
        label = 'Doorstop'
        K.refine(P.bm, 0.03)
        P.snapshot()
        P.cut([[(0.34, 0.235), (0.74, 0.245), (0.74, 0.300), (0.34, 0.300)]], depth=0.05, back='mesh_dark')
    elif code == 'fb01':
        label = 'Box dam'
        P.shape(T(K.step((0.95, 0.312), (-0.95, 0.312), 0.050, 0.006)))
        P.snapshot()
        P.cut([R(0.47, 0.262, 0.30, 0.062, r=0.006)], depth=0.10, back='mesh_honeycomb')
        plate_z = 0.355
    elif code == 'fb02':
        label = 'Arrowhead'
        prow = lambda u, v: 0.070 * max(0.0, 1 - abs(u) / 0.80) * min(1.0, max(0.0, (0.378 - v) / 0.020))
        prow.creases = [(lambda u, v: v - 0.358, 0.0, None), (lambda u, v: v - 0.378, 0.0, None)]
        P.shape(prow, 0.004)
        P.snapshot()
        P.cut([[(0.36, 0.340), (0.77, 0.340), (0.77, 0.236)]], depth=0.07, back='mesh_dark')
        plate_z, plate_w = 0.275, 0.26
    elif code == 'fb03':
        label = 'Fangs'
        P.shape(Mi(K.plateau([(0.50, 0.385), (0.58, 0.20), (0.86, 0.20), (0.86, 0.385)], 0.034, 0.010)))
        P.snapshot()
        P.cut([[(0.565, 0.362), (0.612, 0.225), (0.655, 0.225), (0.622, 0.362)], [(0.675, 0.362), (0.700, 0.225), (0.745, 0.225), (0.745, 0.362)]], depth=0.08, back='trim_black')
    elif code == 'fb04':
        label = 'Endurance'
        P.shape(K.plateau(S.trap(0, 0.215, 0.375, 1.52, 1.40, r=0.015), -0.018, 0.010))
        P.snapshot()
        P.cut([S.trap(0, 0.222, 0.368, 1.46, 1.36, r=0.012)], depth=0.10, back='trim_black', both=False)
        plate_z, plate_w = 0.295, 0.26
    elif code == 'fb05':
        label = 'Five blades'
        P.shape(K.plateau(R(0, 0.302, 1.56, 0.146, r=0.006), -0.034, 0.006))
        P.snapshot()
    elif code == 'fb06':
        label = 'Neon grid'
        P.shape(K.plateau([(-0.76, 0.215), (0.76, 0.215), (0.68, 0.372), (-0.68, 0.372)], -0.030, 0.006))
        P.snapshot()
        P.cut([[(-0.745, 0.222), (0.745, 0.222), (0.672, 0.366), (-0.672, 0.366)]], depth=0.012, back='trim_gloss', both=False)
        plate_z, plate_w = 0.295, 0.26
    elif code == 'fb07':
        label = 'Export bumper'
        K.refine(P.bm, 0.03)
        P.snapshot()
        P.cut([R(0, 0.222, 0.90, 0.030, r=0.008)], depth=0.05, back='mesh_dark', both=False)
        plate_z = 0.310
    elif code == 'fb08':
        label = 'Shovel'
        P.shape(T(K.step((0.95, 0.262), (-0.95, 0.262), 0.065, 0.010), K.plateau([(-0.72, 0.285), (0.72, 0.285), (0.62, 0.366), (-0.62, 0.366)], -0.030, 0.010)))
        P.snapshot()
        P.cut([[(-0.68, 0.293), (0.68, 0.293), (0.595, 0.358), (-0.595, 0.358)]], depth=0.09, back='mesh_honeycomb', both=False)
        plate_z, plate_w = 0.325, 0.26
    elif code == 'fb09':
        label = 'Night raid'
        P.shape(Mi(K.plateau(R(0.50, 0.290, 0.46, 0.165, r=0.02), -0.014, 0.010)))
        P.snapshot()
        P.cut([R(0.50, 0.290, 0.42, 0.140, r=0.02)], depth=0.09, back='trim_black')
        plate_z, plate_w = 0.300, 0.255
    bvh = P.done()
    pre = P.pre
    yf = lambda x, z: yfront(bvh, x, z)
    yp = lambda x, z: yfront(pre, x, z)
    face = lambda u, v: K.front_pt(pre, u, v)
    if code == 'fb00':
        for sx in (1, -1):
            for z in (0.254, 0.268, 0.282):
                P.add(bar_across(pre, 0.355 * sx, 0.725 * sx, z, 0.0055, 0.012, 'trim_satin', inset=0.010, n=14))
            P.add(K.surface_plate(face, R(0.70 * sx, 0.345, 0.15, 0.026, r=0.003), 0.004, 'lamp_amber', res=0.01, lift=0.0004, side_mat='trim_black'))
    elif code == 'fb01':
        for sx in (1, -1):
            P.add(slot_blades(P.pre, [x * sx for x in (0.40, 0.47, 0.54)], 0.229, 0.295, 0.04, inset=0.006, mat='trim_black'))
    elif code == 'fb03':
        for sx in (1, -1):
            P.add(bar_across(bvh, 0.60 * sx, 0.83 * sx, 0.376, 0.006, 0.006, 'trim_red', inset=-0.001, n=10))
    elif code == 'fb04':
        yy = min(yp(x, 0.295) for x in (0.42, 0.66)) - 0.004
        for x, r in ((0.375, 0.052), (0.505, 0.060), (0.635, 0.052)):
            q = MB()
            q.extend(mb_lathe([(0.0, -0.05), (r * 0.8, -0.045), (r, -0.01), (r + 0.004, 0.004), (r - 0.005, 0.009)], 'trim_satin', seg=28, axis='y', center=(x, yy - 0.012, 0.295)))
            q.extend(mb_lathe([(r - 0.006, 0.006), (r * 0.6, 0.014), (0.0, 0.017)], 'lens_yellow', seg=28, axis='y', center=(x, yy - 0.012, 0.295)))
            P.mirrored(q)
    elif code == 'fb05':
        # five full-width blades, wider and further forward towards the bottom, over a black recess
        P.add(K.surface_plate(lambda u, v: K.front_pt(bvh, u, v), R(0, 0.302, 1.52, 0.134, r=0.004), 0.0015, 'trim_black', res=0.03, lift=0.0005))
        for k in range(5):
            z = lerp(0.250, 0.358, k / 4)
            P.add(bar_across(bvh, -0.752, 0.752, z, 0.0125, 0.040, PB, inset=-lerp(0.034, 0.030, k / 4), n=36))
        plate_z = 0.290
    elif code == 'fb06':
        # a perspective grid of light running to the horizon
        q = lambda x, z: (lambda p: p - Vector((0, 0.0085, 0)))(K.front_pt(pre, x, z)[0])
        def line(pts, m, w=0.0024):
            path = []
            for (x, z) in pts:
                p, n = K.front_pt(pre, x, z)
                if p is not None:
                    path.append((p - Vector((0, 0.0095, 0)), Vector(n)))
            path = [(p, n, path[min(len(path) - 1, i + 1)][0] - path[max(0, i - 1)][0]) for i, (p, n) in enumerate(path)]
            P.add(K.strip(path, w, 0.003, m))
        for z in (0.232, 0.262, 0.290, 0.316, 0.338, 0.356):
            h = lerp(0.735, 0.680, (z - 0.222) / 0.144)
            line([(lerp(-h, h, i / 40), z) for i in range(41)], 'lamp_sig')
        for k in range(1, 8):
            for sx in (1, -1):
                xa, xb = 0.098 * k, 0.098 * k * 0.86
                if k == 0 and sx < 0:
                    continue
                line([(lerp(xa, xb, i / 8) * sx, lerp(0.226, 0.362, i / 8)) for i in range(9)], 'lamp_sig', 0.0020)
    elif code == 'fb07':
        # the big black safety bumper of export-market cars, on two rams
        z, h, d = 0.330, 0.092, 0.095
        P.add(_beam(pre, z, [(-0.02, z - h / 2), (d - 0.018, z - h / 2), (d, z - h / 2 + 0.018), (d, z - 0.008), (d - 0.007, z - 0.004), (d - 0.007, z + 0.004), (d, z + 0.008),
                             (d, z + h / 2 - 0.012), (d - 0.012, z + h / 2), (-0.02, z + h / 2)], 'rubber'))
        P.add(_beam(pre, z, [(d - 0.012, z - 0.003), (d - 0.003, z - 0.003), (d - 0.003, z + 0.003), (d - 0.012, z + 0.003)], 'trim_red', trim=0.03))
        for sx in (1, -1):
            x = 0.40 * sx
            P.add(mb_box((x, yp(x, z) + d + 0.006, z), (0.075, 0.034, 0.128), 'rubber', bevel=0.012))
    elif code == 'fb08':
        for x in (0.20, 0.40):
            for sx in (1, -1):
                P.add(mb_box((x * sx, yp(x, 0.325) - 0.03, 0.325), (0.006, 0.05, 0.066), 'trim_black'))
        P.add(bar_across(pre, -0.80, 0.80, 0.2745, 0.004, 0.006, 'trim_red', inset=0.002, n=36))
    elif code == 'fb09':
        for x in (0.405, 0.595):
            P.mirrored(lamp_pod(x, 0.290, yp(x, 0.290) + 0.024, r=0.064))
        for sx in (1, -1):
            P.add(strap(0.80 * sx, 0.300, yf(0.80 * sx, 0.300) - 0.002))
    if code == 'fb07':
        # the plate hangs on the bumper's face
        y = max(yp(x, 0.33) for x in (0.0, 0.26)) + 0.095 + 0.004
        ctx.setdefault('fb_env', []).append(bvh)
        ctx['fb_env'].append(K.bvh_mb(P.extra))
        return P.bm, P.extra, label, (0, y, 0.330)
    return P.bm, P.extra, label, front_finish(ctx, P, plate_z, plate_w)


# ================================================================ nose panels (between the lamps)
def make_grille(ctx, code):
    o = MB()
    g = grille_tools(ctx, o)
    poly, VC = g.poly, g.VC
    W2 = max(p[0] for p in poly)
    H = g.V1 - g.V0
    full = S.shrink_poly(poly, 0.004)
    label = ''

    def skin(mat, d=0.010, area=None):
        def samp(u, v):
            p, n = K.front_pt(g.bvh, u, v)
            return (p - Vector((0, d, 0)), n) if p is not None else (None, None)
        o.extend(K.surface_plate(samp, full if area is None else area, 0.0, mat, res=0.02))
        return samp

    def bit(area, mat, d=0.004, t=0.006, res=0.012):
        def samp(u, v):
            p, n = K.front_pt(g.bvh, u, v)
            return (p - Vector((0, d + t, 0)), n) if p is not None else (None, None)
        o.extend(K.surface_plate(samp, area, t, mat, res=res, side_mat='trim_black'))
    W = W2 - 0.012
    if code == 'gr00':
        label = 'Light blade'
        skin('trim_gloss', 0.006)
        bit(S.rect(0, VC + 0.010, 2 * W, 0.0075), 'lamp_sig', d=0.0, t=0.004)
    elif code == 'gr01':
        label = 'Blackout'
        skin('trim_gloss', 0.002)
    elif code == 'gr02':
        label = 'Scanner'
        skin('trim_gloss', 0.010)
        n = 22
        for k in range(n):
            u = lerp(-0.27, 0.27, (k + 0.5) / n)
            bit(S.rect(u, VC, 0.0185, 0.018, r=0.002), 'lamp_red', d=0.002)
    elif code == 'gr03':
        label = 'Equaliser'
        skin('trim_black', 0.014)
        bars = [2, 3, 5, 4, 3, 5, 4, 2, 3, 4, 5, 3, 2]
        for k, h in enumerate(bars):
            u = lerp(-W + 0.03, W - 0.03, k / (len(bars) - 1))
            for q in range(5):
                v = lerp(g.V0 + 0.012, g.V1 - 0.012, q / 4)
                bit(S.rect(u, v, 0.042, H / 5 - 0.0065), ('lamp_red' if q > 3 else 'lamp_amber' if q > 1 else 'lamp_sig') if q < h else 'trim_gloss', d=0.004, t=0.004)
    elif code == 'gr04':
        label = 'Shaved nose'
        g.nose('paint_fbumper', [S.rect(0, VC - H * 0.20, 0.46, 0.008, r=0.003)], depth=0.02)
    elif code == 'gr05':
        label = 'Knife slats'
        skin('mesh_dark', 0.030)
        g.bars_h(full, 5, 0.0045, 'trim_satin', d=0.004, depth=0.022)
    elif code == 'gr06':
        label = 'Honeycomb'
        skin('mesh_dark', 0.030)
        g.cells(S.shrink_poly(full, 0.010), 0.029, 0.0205, lambda u, v: g.hex_ring(u, v, r=0.0135, t=0.003, d=0.008))
    elif code == 'gr07':
        label = 'Twin ducts'
        a = S.rounded_poly([(0.085, VC - H * 0.30), (W - 0.03, VC - H * 0.30), (W - 0.05, VC + H * 0.28), (0.125, VC + H * 0.28)], 0.006, 4)
        g.nose('paint_fbumper', [a, S.mirror_u(a)], depth=0.05)
    elif code == 'gr08':
        label = 'Chevrons'
        skin('trim_gloss', 0.010)
        for k in range(5):
            for sx in (1, -1):
                u = 0.050 + 0.078 * k
                q = [(u * sx, g.V0 + 0.008), ((u + 0.026) * sx, g.V0 + 0.008), ((u + 0.062) * sx, g.V1 - 0.008), ((u + 0.036) * sx, g.V1 - 0.008)]
                bit(q, 'trim_red' if k < 2 else 'stripe', d=0.003)
    elif code == 'gr09':
        label = 'Bare metal'
        g.nose('trim_satin', [S.rect(x, VC, 0.038, 0.038, r=0.0185) for x in [lerp(-0.33, 0.33, k / 8) for k in range(9)]], depth=0.02)
    return o, label


# ================================================================ the front lid
def make_bonnet(ctx, code):
    P = bonnet_panel(ctx, code)
    label = ''
    Mi, T = K.mirror, K.total
    if code == 'bn00':
        label = 'Twin crease'
        K.refine(P.bm, 0.04)
        P.shape(Mi(K.step((0.285, 0.96), (0.165, 2.14), -0.012, 0.010)))
        P.snapshot()
        P.cut([S.trap(0, 1.02, 1.16, 0.44, 0.42, r=0.01)], depth=0.02, both=False)
    elif code == 'bn01':
        label = 'Flush ducts'
        # two low-drag ducts that dive into the skin and widen towards the screen
        K.refine(P.bm, 0.03)
        P.snapshot()
        half = lambda y: 0.020 + 0.082 * smooth((1.50 - y) / 0.28) ** 1.3
        ys = [1.50 - 0.02 * k for k in range(17)]
        P.cut([[(0.186 - half(y), y) for y in ys] + [(0.186 + half(y), y) for y in reversed(ys)]], depth=0.03, back='trim_black', wall='paint_bonnet')
    elif code == 'bn02':
        label = 'Sunken lane'
        P.shape(K.plateau([(-0.30, 0.955), (0.30, 0.955), (0.18, 2.13), (-0.18, 2.13)], -0.024, 0.010))
    elif code == 'bn03':
        label = 'Extractor'
        # one huge vent behind the radiator, its air thrown up and over the screen
        P.shape(K.plateau([(-0.33, 1.08), (0.33, 1.08), (0.33, 1.45), (-0.33, 1.45)], -0.018, 0.012))
        P.snapshot()
        P.cut([S.trap(0, 1.12, 1.415, 0.58, 0.62, r=0.012)], depth=0.05, back='mesh_honeycomb', both=False)
    elif code == 'bn04':
        label = 'Spine'
    elif code == 'bn05':
        label = 'Heat sink'
        P.shape(K.plateau([(-0.27, 1.02), (0.27, 1.02), (0.27, 1.92), (-0.27, 1.92)], -0.018, 0.004))
    elif code == 'bn06':
        label = 'Double louvre'
        P.shape(Mi(K.plateau(S.rect(0.43, 1.27, 0.32, 0.46, r=0.01), -0.008, 0.010)))
        P.snapshot()
        P.cut([S.rect(0.43, 1.27, 0.27, 0.41, r=0.008)], depth=0.02)
    elif code == 'bn07':
        label = 'Chevron paint'
    elif code == 'bn08':
        label = 'Facets'
        # cut like a gem: stacked wedges, each narrower and higher than the last
        P.shape(T(K.plateau([(-0.330, 0.965), (0.330, 0.965), (0.130, 2.050), (-0.130, 2.050)], 0.013, 0.030),
                  K.plateau([(-0.235, 0.985), (0.235, 0.985), (0.075, 1.930), (-0.075, 1.930)], 0.015, 0.050),
                  K.plateau([(-0.125, 1.000), (0.125, 1.000), (0.030, 1.700), (-0.030, 1.700)], 0.013, 0.026)))
    elif code == 'bn09':
        label = 'Fast fill'
        P.shape(Mi(K.plateau(S.circle(0.155, 1.22, 0.092, 32), -0.012, 0.010)))
    P.done()
    samp = lambda u, v: K.top_pt(P.bvh, u, v)
    top = lambda x, y: samp(x, y)[0].z
    if code == 'bn00':
        louvre_panel(P, 0, 1.09, 0.42, 0.14, 4, mat='trim_black', angle=30)
    elif code == 'bn02':
        P.add(K.surface_plate(samp, [(-0.265, 0.985), (0.265, 0.985), (0.158, 2.06), (-0.158, 2.06)], 0.0010, 'trim_satin', res=0.05, lift=0.0006))
        for sx in (1, -1):
            P.add(K.surface_plate(samp, [(0.285 * sx, 0.985), (0.292 * sx, 0.985), (0.180 * sx, 2.06), (0.173 * sx, 2.06)][::sx], 0.0010, 'trim_red', res=0.05, lift=0.0010))
    elif code == 'bn03':
        for x in (-0.20, -0.10, 0.0, 0.10, 0.20):
            P.add(mb_extrude_poly([(1.125, top(x, 1.06) - 0.040), (1.41, top(x, 1.46) - 0.040), (1.41, top(x, 1.46) - 0.010), (1.125, top(x, 1.06) - 0.012)], -0.003, 0.003, 'trim_black', plane='yz', at=x))
        pins(P, [(0.68, 2.02)])
    elif code == 'bn05':
        for k in range(17):
            x = lerp(-0.245, 0.245, k / 16)
            pts = [(y, top(x, y)) for y in [lerp(1.045, 1.895, i / 10) for i in range(11)]]
            poly = [(y, z - 0.002) for y, z in pts] + [(y, z + 0.017) for y, z in reversed(pts[1:-1])]
            P.add(mb_extrude_poly(poly, -0.0035, 0.0035, 'trim_satin', plane='yz', at=x))
    elif code == 'bn06':
        for sx in (1, -1):
            louvre_panel(P, 0.43 * sx, 1.27, 0.27, 0.41, 9, mat='paint_bonnet', angle=30)
    elif code == 'bn07':
        for k in range(4):
            y0 = 1.02 + 0.150 * k
            w = lerp(0.60, 0.34, k / 3)
            for sx in (1, -1):
                q = [(0.0, y0 + 0.20), (0.0, y0 + 0.285), (w * sx, y0 + 0.085), (w * sx, y0)]
                P.add(K.surface_plate(samp, q[::-sx], 0.0010, 'trim_red' if k == 3 else 'stripe', res=0.04, lift=0.0006))
    elif code == 'bn04':
        P.add(K.bulge(P.bvh, 0.960, 2.045, lambda t: 0.0, lambda t: lerp(0.075, 0.040, t), 0.040, 0.030, 0.30, 0.05))
        for sx in (1, -1):
            P.add(K.bulge(P.bvh, 0.965, 2.03, lambda t: sx * lerp(0.300, 0.190, t), lambda t: 0.030, 0.012, 0.022, 0.12, 0.05, nt=2))
    elif code == 'bn09':
        for sx in (1, -1):
            p, n = samp(0.155 * sx, 1.22)
            z = p.z
            P.add(mb_lathe([(0.066, -0.010), (0.066, 0.012), (0.060, 0.018), (0.040, 0.018), (0.036, 0.024), (0.0, 0.026)], 'metal', seg=32, axis='z', center=(0.155 * sx, 1.22, z)))
            P.add(mb_lathe([(0.071, -0.010), (0.071, 0.006), (0.066, 0.008)], 'trim_red', seg=32, axis='z', center=(0.155 * sx, 1.22, z)))
            P.add(mb_box((0.155 * sx, 1.22, z + 0.028), (0.020, 0.105, 0.007), 'trim_red', bevel=0.003))
        P.add(K.surface_plate(samp, S.circle(0, 1.72, 0.20, 48), 0.0010, 'stripe', res=0.03, lift=0.0006))
        pins(P, [(0.68, 2.02), (0.70, 1.02)])
    return P.bm, P.extra, label


# ================================================================ spoilers
def _swept_wing(D, half, chord, yc, zc, sweep, tip=0.7, rise=0.0, mat='paint_spoiler', aoa=6, thick=0.09, n=20, camber=0.03):
    """A wing whose ends sweep back by `sweep` (an arrowhead seen from above)."""
    from cc_var_rear import airfoil
    ca, sa = math.cos(math.radians(aoa)), math.sin(math.radians(aoa))
    o = MB()
    rows = []
    for i in range(n + 1):
        x = lerp(-half, half, i / n)
        t = abs(x) / half
        c = chord * lerp(1.0, tip, t)
        prof = [(y * ca - z * sa, y * sa + z * ca) for (y, z) in airfoil(c, thick, camber=camber)]
        rows.append([o.add_v((x, yc - sweep * t + y, zc + rise * t + z)) for (y, z) in prof])
    m = len(rows[0])
    for a, b in zip(rows, rows[1:]):
        for k in range(m):
            k2 = (k + 1) % m
            o.add_f((a[k], a[k2], b[k2], b[k]), mat)
    o.add_f(rows[0], mat)
    o.add_f(list(reversed(rows[-1])), mat)
    return RR.closed(o)


def make_spoiler(ctx, code):
    D = Deck(ctx)
    o = MB()
    PS = 'paint_spoiler'
    E = D.edge
    label = ''
    z0 = D.zt(0, E + 0.05)
    if code == 'sp00':
        label = 'Knife edge'
        o.extend(D.lip(0.040, 0.80, thick=0.016, mat='trim_black'))
    elif code == 'sp01':
        label = 'Delta wing'
        # the arrowhead every bedroom poster had, on two thick pylons
        zw = z0 + 0.205
        o.extend(_swept_wing(D, 0.86, 0.36, E + 0.26, zw, 0.24, tip=0.62, rise=0.012))
        for sx in (1, -1):
            x = 0.46 * sx
            zb = D.zt(x, E + 0.20)
            o.extend(mb_extrude_poly([(E + 0.34, zb - 0.008), (E + 0.03, D.zt(x, E + 0.03) - 0.008), (E - 0.07, zw + 0.004), (E + 0.09, zw + 0.010)], -0.017, 0.017, PS, plane='yz', at=x))
            o.extend(endplate(0.862 * sx, [(E + 0.05, zw - 0.030), (E - 0.21, zw - 0.034), (E - 0.23, zw + 0.052), (E + 0.0, zw + 0.044)]))
    elif code == 'sp02':
        label = 'Hoop'
        # one unbroken blade: up out of the haunches and straight across
        zw = z0 + 0.145
        c0, c1 = E + 0.17, E - 0.03
        sec = [(c0, -0.006), (c0 - 0.03, 0.012), (c1, 0.018), (c1 - 0.004, 0.010), (c0 - 0.03, -0.010)]
        path = []
        X = 0.80
        zb = D.zt(X, E + 0.10) - 0.012
        for k in range(5):
            path.append((lerp(X + 0.004, X - 0.010, k / 4), lerp(zb, zw - 0.05, k / 4), 1.0))
        for k in range(1, 7):
            a = math.pi / 2 * k / 6
            path.append((X - 0.010 - 0.05 * (1 - math.cos(a)), zw - 0.05 + 0.05 * math.sin(a), 0))
        pts = [(x, z) for x, z, _ in path]
        pts = pts + [(-x, z) for x, z in reversed(pts)]
        rows = []
        for i, (x, z) in enumerate(pts):
            q0, q1 = pts[max(0, i - 1)], pts[min(len(pts) - 1, i + 1)]
            tx, tz = q1[0] - q0[0], q1[1] - q0[1]
            L_ = math.hypot(tx, tz) or 1
            nx, nz = tz / L_, -tx / L_
            rows.append([o.add_v((x + nx * h, y, z + nz * h)) for (y, h) in sec])
        m = len(sec)
        h = MB(); h.v = o.v
        for a, b in zip(rows, rows[1:]):
            for k in range(m):
                o.add_f((a[k], a[(k + 1) % m], b[(k + 1) % m], b[k]), PS)
        o.add_f(tuple(rows[0]), PS); o.add_f(tuple(reversed(rows[-1])), PS)
        o = RR.closed(o)
    elif code == 'sp03':
        label = 'Twin fins'
        for sx in (1, -1):
            x = 0.70 * sx
            pts = [(E + 0.62, D.zt(x, E + 0.62) - 0.008), (E + 0.02, D.zt(x, E + 0.02) - 0.008), (E - 0.10, z0 + 0.250), (E + 0.03, z0 + 0.265)]
            o.extend(mb_extrude_poly(pts, -0.010, 0.010, PS, plane='yz', at=x))
            o.extend(mb_box((x + 0.0115 * sx, E - 0.015, z0 + 0.19), (0.003, 0.045, 0.012), 'lamp_red'))
        o.extend(D.lip(0.045, 0.66, thick=0.018))
    elif code == 'sp04':
        label = 'Long tail'
        # an endurance racer: a full-width wing low between two long fins
        zw = z0 + 0.120
        o.extend(wing(1.58, 0.26, E + 0.06, zw, thick=0.09, aoa=5, camber=0.04))
        for sx in (1, -1):
            x = 0.795 * sx
            o.extend(mb_extrude_poly([(E + 0.50, D.zt(x, E + 0.50) - 0.006), (E + 0.02, D.zt(x, E + 0.02) - 0.006), (E - 0.23, z0 - 0.02), (E - 0.23, zw + 0.060), (E + 0.08, zw + 0.060)],
                                     -0.007, 0.007, PS, plane='yz', at=x))
        o.extend(mb_extrude_poly([(E + 0.16, z0 - 0.006), (E + 0.02, z0 - 0.006), (E - 0.10, zw + 0.004), (E + 0.03, zw + 0.004)], -0.008, 0.008, 'trim_black', plane='yz', at=0))
    elif code == 'sp05':
        label = 'Race wing'
        yl, zw = E + 0.16, z0 + 0.330
        o.extend(wing(1.70, 0.27, yl, zw, camber=0.06, mat='carbon'))
        o.extend(wing(1.70, 0.085, yl - 0.265, zw + 0.055, aoa=30, thick=0.09, mat=PS))
        for sx in (1, -1):
            o.extend(endplate(0.853 * sx, [(yl + 0.04, zw - 0.10), (yl - 0.36, zw - 0.09), (yl - 0.37, zw + 0.13), (yl - 0.06, zw + 0.08)]))
            o.extend(D.post(0.36 * sx, E + 0.16, yl - 0.09, zw, w=0.012, rake=0.07))
    elif code == 'sp06':
        label = 'Boomerang'
        # swept the other way: the tips reach forward over the haunches
        zw = z0 + 0.110
        o.extend(_swept_wing(D, 0.84, 0.17, E + 0.10, zw, -0.26, tip=0.75, rise=-0.030, mat='carbon'))
        for sx in (1, -1):
            x = 0.30 * sx
            o.extend(D.post(x, E + 0.16, E + 0.09, zw + 0.002, w=0.020, mat=PS, rake=0.02))
    elif code == 'sp07':
        label = 'Split flaps'
        for sx in (1, -1):
            w = wing(0.62, 0.20, E + 0.10, z0 + 0.075, thick=0.08, aoa=22, camber=0.02)
            o.extend(w.transformed(Matrix.Translation((0.46 * sx, 0, 0))))
            for x in (0.24, 0.66):
                o.extend(mb_cyl((x * sx, E + 0.045, D.zt(x * sx, E + 0.045) - 0.004), (x * sx, E - 0.030, z0 + 0.118), 0.009, 'metal', seg=12))
                o.extend(mb_cyl((x * sx, E + 0.045, D.zt(x * sx, E + 0.045) - 0.004), (x * sx, E + 0.015, z0 + 0.052), 0.014, 'metal_dark', seg=12))
    elif code == 'sp08':
        label = 'Light blade'
        o.extend(D.duck(E + 0.03, 0.070, 0.82, length=0.070))
        n = 24
        rows = []
        for i in range(n + 1):
            x = lerp(-0.70, 0.70, i / n)
            e = smooth((0.82 - abs(x)) / 0.1)
            zt = D.zt(x, E + 0.03) + 0.070 * e
            y = E + 0.03 - 0.070
            rows.append([(x, y + 0.004, zt - 0.014), (x, y - 0.005, zt - 0.014), (x, y - 0.005, zt - 0.004), (x, y + 0.004, zt - 0.004)])
        o.extend(RR.shell(rows, 'lamp_red', None, 0.0))
    elif code == 'sp09':
        label = 'Biplane'
        for (dy, dz, c, m) in ((0.10, 0.130, 0.20, PS), (-0.02, 0.270, 0.20, PS)):
            o.extend(wing(1.52, c, E + dy + 0.04, z0 + dz, thick=0.08, aoa=7, camber=0.04, mat=m))
        for sx in (1, -1):
            o.extend(mb_extrude_poly([(E + 0.30, D.zt(0.768 * sx, E + 0.30) - 0.006), (E + 0.06, D.zt(0.768 * sx, E + 0.06) - 0.006), (E - 0.22, z0 + 0.255), (E - 0.20, z0 + 0.325), (E + 0.04, z0 + 0.300)],
                                     -0.007, 0.007, 'trim_red', plane='yz', at=0.768 * sx))
        for x in (-0.25, 0.25):
            o.extend(mb_extrude_poly([(E + 0.20, z0 - 0.006), (E + 0.06, z0 - 0.006), (E - 0.10, z0 + 0.272), (E - 0.02, z0 + 0.272)], -0.004, 0.004, 'trim_black', plane='yz', at=x))
    return o, label

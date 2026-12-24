"""The Kitsune's own variants: 10 front bumpers, 10 rear bumpers, 10 grilles, 10 bonnets, 10 spoilers.

The Kitsune is a small two-seat hardtop roadster coupe: a low rounded nose with a smiling mouth, a
clamshell bonnet over a front-mid four, a short tail. Its kit runs from period roadster options
(chrome, luggage rack) through club and touge builds to time attack. Coordinates are metres:
u = x across the car, v = z up (front and rear faces), or (x, y) on the bonnet.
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

FB_CODES = ['fb%02d' % i for i in range(10)]


def _canards(P, ctx, bvh, specs):
    for (z, L_, a) in specs:
        c = canard(1, z, ctx, bvh, length=L_, angle=a)
        P.add(c)
        P.add(c.mirrored_x())


# ================================================================ front bumpers
def make_fb(ctx, code):
    P = front_panel(ctx, code)
    PB = 'paint_fbumper'
    plate_z = 0.445
    plate_w = 0.25
    label = ''
    if code == 'fb00':
        label = 'Stock smile'
        # a big open smile
        K.refine(P.bm, 0.022)
        P.snapshot()
        P.cut([FC.grin(0.47, 0.248, 0.366, 0.118, 0.03, power=2.2, tip=0.014)], depth=0.06, back='mesh_dark', both=False)
        plate_z = 0.452
        plate_w = 0.262
    elif code == 'fb01':
        label = 'Roadster sport'
        # a wider smile over a crisp little lip, round fogs set in its ends
        P.shape(K.step((0.9, 0.27), (-0.9, 0.27), 0.018, 0.008))
        P.snapshot()
        P.cut([S.rect(0, 0.33, 0.78, 0.10, r=0.048)], depth=0.06, back='mesh_honeycomb', both=False)
    elif code == 'fb02':
        label = 'Club'
        # a raised-rim trapezoid mouth with small side slots
        P.shape(K.plateau(S.trap(0, 0.25, 0.42, 0.92, 0.74, r=0.03), 0.016, 0.01))
        P.snapshot()
        P.cut([S.trap(0, 0.265, 0.40, 0.80, 0.64, r=0.025)], depth=0.07, back='mesh_honeycomb', both=False)
        P.cut([S.rect(0.56, 0.35, 0.10, 0.022, r=0.008)], depth=0.04, back='trim_black')
        plate_z = 0.465
    elif code == 'fb03':
        label = 'Retro chrome'
        # a small oval mouth under a sunk band that carries a chrome bar and overriders
        P.shape(K.band(0.37, 0.47, -0.016, 0.012))
        P.snapshot()
        P.cut([S.rect(0, 0.30, 0.40, 0.07, r=0.034)], depth=0.05, back='mesh_wire', both=False)
        plate_z = 0.30
        plate_w = 0.2
    elif code == 'fb04':
        label = 'Fox snout'
        # the centre of the nose is drawn out into a pointed prow with an intake raked in each cheek
        P.shape(K.total(K.ridge((0.0, 0.26), (0.0, 0.52), 0.04, 0.32),
                        K.mirror(K.plateau([(0.26, 0.26), (0.66, 0.26), (0.62, 0.42), (0.34, 0.36)], -0.022, 0.012))))
        P.snapshot()
        P.cut([[(0.29, 0.275), (0.63, 0.275), (0.60, 0.40), (0.36, 0.35)]], depth=0.07, back='mesh_honeycomb')
        plate_z = 0.44
        plate_w = 0.2
    elif code == 'fb05':
        label = 'Touge'
        # three openings: a centre slot and two round brake ducts, under a sunk lower step
        P.shape(K.total(K.step((0.9, 0.36), (-0.9, 0.36), -0.016, 0.01),
                        K.mirror(K.plateau(S.circle(0.55, 0.32, 0.07, 24), -0.018, 0.01))))
        P.snapshot()
        P.cut([S.rect(0, 0.31, 0.50, 0.06, r=0.02)], depth=0.06, back='mesh_honeycomb', both=False)
        P.cut([S.circle(0.55, 0.32, 0.045, 24)], depth=0.12, back='trim_black')
    elif code == 'fb06':
        label = 'Endurance'
        # twin round driving lamps let into the corners beside a wide mouth
        P.shape(K.mirror(K.plateau(S.circle(0.56, 0.37, 0.075, 28), -0.03, 0.012)))
        P.snapshot()
        P.cut([S.rect(0, 0.31, 0.64, 0.08, r=0.03)], depth=0.06, back='mesh_honeycomb', both=False)
    elif code == 'fb07':
        label = 'Track day'
        # one big square mouth with an oil cooler, a bright tow hook and small dive planes
        P.shape(K.plateau(S.rect(0, 0.35, 0.92, 0.19, r=0.02), -0.02, 0.012))
        P.snapshot()
        P.cut([S.rect(0, 0.35, 0.82, 0.14, r=0.016)], depth=0.1, back='trim_black', both=False)
        plate_z = 0.475
    elif code == 'fb08':
        label = 'Time attack'
        # a chin shelf juts forward under a crisp crease, with deep corner intakes
        P.shape(K.total(K.step((0.9, 0.32), (-0.9, 0.32), 0.045, 0.014),
                        K.mirror(K.plateau([(0.40, 0.28), (0.76, 0.28), (0.76, 0.48), (0.48, 0.44)], -0.03, 0.014))))
        P.snapshot()
        P.cut([S.trap(0, 0.335, 0.41, 0.58, 0.48, r=0.02)], depth=0.07, back='mesh_honeycomb', both=False)
        P.cut([[(0.44, 0.30), (0.72, 0.30), (0.72, 0.46), (0.50, 0.425)]], depth=0.08, back='mesh_honeycomb')
        plate_z = 0.465
        plate_w = 0.2
    elif code == 'fb09':
        label = 'Widebody aggressor'
        # angular fangs stab forward at the corners around a snarling mouth
        P.shape(K.total(K.mirror(K.plateau([(0.42, 0.48), (0.74, 0.50), (0.74, 0.25), (0.58, 0.25)], 0.04, 0.018)),
                        K.plateau(S.rect(0, 0.34, 0.84, 0.18, r=0.02), -0.022, 0.012)))
        P.snapshot()
        P.cut([[(-0.38, 0.27), (0.38, 0.27), (0.34, 0.42), (0.10, 0.37), (-0.10, 0.37), (-0.34, 0.42)]],
              depth=0.07, back='mesh_honeycomb', both=False)
        P.cut([[(0.48, 0.29), (0.62, 0.29), (0.66, 0.44)]], depth=0.08, back='mesh_dark')
        plate_z = 0.465
        plate_w = 0.2
    bvh = P.done()
    pre = P.pre

    def yf(x, z):
        return yfront(bvh, x, z)

    if code == 'fb00':
        P.add(bar_across(pre, -0.36, 0.36, 0.328, 0.009, 0.012, 'trim_chrome', inset=0.02, n=20))
        for sx in (1, -1):
            x = 0.60 * sx
            P.add(K.surface_plate(lambda u, v: K.front_pt(bvh, u, v), S.circle(x, 0.392, 0.024, 24), 0.005,
                                  'lamp_amber', res=0.008, lift=0.0004, side_mat='trim_black'))
    elif code == 'fb01':
        for sx in (1, -1):
            P.add(fog_lamp(0.30 * sx, 0.33, yf(0.30 * sx, 0.33) - 0.03, r=0.03))
    elif code == 'fb02':
        P.add(bar_across(pre, -0.30, 0.30, 0.335, 0.012, 0.012, PB, inset=0.03))
    elif code == 'fb03':
        P.add(bar_across(pre, -0.76, 0.76, 0.42, 0.05, 0.04, 'trim_chrome', inset=-0.004, n=32))
        P.add(bar_across(pre, -0.74, 0.74, 0.42, 0.014, 0.044, 'rubber', inset=-0.004, n=32))
        for sx in (1, -1):
            x = 0.32 * sx
            y = yf(x, 0.42) + 0.04
            P.add(mb_box((x, y + 0.012, 0.41), (0.045, 0.035, 0.11), 'trim_chrome', bevel=0.014))
    elif code == 'fb04':
        P.add(bar_across(pre, -0.06, 0.06, 0.30, 0.006, 0.006, 'trim_chrome', inset=-0.002, n=6))
    elif code == 'fb05':
        P.add(bar_across(pre, -0.22, 0.22, 0.31, 0.01, 0.01, 'trim_gloss', inset=0.02))
    elif code == 'fb06':
        for sx in (1, -1):
            x = 0.56 * sx
            P.add(lamp_pod(x, 0.37, yf(x, 0.37) + 0.012, r=0.052))
    elif code == 'fb07':
        yc = min(yf(x, z) for x in (-0.38, 0, 0.38) for z in (0.30, 0.40)) - 0.06
        P.add(mb_box((0, yc, 0.35), (0.6, 0.045, 0.11), 'metal_dark'))
        for k in range(11):
            P.add(mb_box((0, yc + 0.024, 0.302 + k * 0.0096), (0.58, 0.004, 0.003), 'metal'))
        P.add(tow_hook(0.30, 0.43, yf(0.30, 0.43) - 0.008))
        _canards(P, ctx, bvh, [(0.40, 0.07, 8)])
    elif code == 'fb08':
        _canards(P, ctx, bvh, [(0.44, 0.12, 10), (0.37, 0.09, 6)])
    elif code == 'fb09':
        _canards(P, ctx, bvh, [(0.45, 0.14, 12), (0.38, 0.11, 8), (0.31, 0.08, 4)])
    plate = front_finish(ctx, P, plate_z, plate_w)
    return P.bm, P.extra, label, plate


# ================================================================ rear bumpers
RB_CODES = ['rb%02d' % i for i in range(10)]
FLOOR = _C.EX_FLOOR_Z


def make_rb(ctx, code):
    P = rear_panel(ctx, code)
    label = 'Stock'
    if code == 'rb01':
        label = 'Sport'
        P.shape(K.step((0.9, 0.40), (-0.9, 0.40), -0.02, 0.01))
    elif code == 'rb02':
        label = 'Retro chrome'
        P.shape(K.band(0.40, 0.50, -0.018, 0.014))
    elif code == 'rb03':
        label = 'Diffuser'
        P.shape(K.plateau([(-0.84, 0.22), (0.84, 0.22), (0.84, 0.46), (0.0, 0.38), (-0.84, 0.46)], -0.028, 0.014))
    elif code == 'rb04':
        label = 'Club'
        P.shape(K.mirror(K.plateau(S.rect(0.70, 0.42, 0.13, 0.12, r=0.02), -0.016, 0.008)))
        P.cut([S.rect(0.70, 0.42, 0.09, 0.08, r=0.016)], depth=0.07, back='mesh_honeycomb')
    elif code == 'rb05':
        label = 'Rain light'
        P.shape(K.total(K.plateau(S.rect(0, 0.44, 0.13, 0.16), -0.026, 0.01),
                        K.mirror(K.plateau([(0.11, 0.37), (0.56, 0.37), (0.62, 0.51), (0.11, 0.51)], 0.014, 0.012))))
    elif code == 'rb06':
        label = 'Track'
        P.shape(K.mirror(K.plateau([(0.54, 0.24), (0.84, 0.24), (0.84, 0.50), (0.62, 0.50)], -0.035, 0.012)))
        P.cut([[(0.60, 0.27), (0.80, 0.27), (0.80, 0.46), (0.66, 0.46)]], depth=0.1, back='mesh_wire')
    elif code == 'rb07':
        label = 'Fox tail'
        # the tail is drawn back to a centre point, split by a ridge, with a notch under each lamp
        P.shape(K.total(K.ridge((0.0, 0.36), (0.0, 0.53), 0.035, 0.34),
                        K.mirror(K.plateau([(0.52, 0.40), (0.80, 0.40), (0.80, 0.50), (0.60, 0.50)], -0.016, 0.01))))
    elif code == 'rb08':
        label = 'Time attack'
        P.shape(K.total(K.ridge((-0.78, 0.47), (0.78, 0.47), 0.016, 0.03),
                        K.step((0.9, 0.40), (-0.9, 0.40), -0.018, 0.012)))
        P.cut([[(0.62, 0.23), (0.82, 0.23), (0.82, 0.37), (0.62, 0.42)]], depth=0.14, back='carbon')
    elif code == 'rb09':
        label = 'Widebody'
        P.shape(K.total(K.mirror(K.plateau([(0.50, 0.22), (0.84, 0.22), (0.84, 0.52), (0.58, 0.52)], 0.032, 0.014)),
                        K.plateau(S.rect(0, 0.44, 0.12, 0.12), -0.018, 0.008)))
        P.cut([[(0.61, 0.27), (0.79, 0.27), (0.79, 0.47), (0.65, 0.47)]], depth=0.09, back='mesh_honeycomb')
    P.add(exhaust_zone(P.bm, ctx))
    P.done()
    R = Rear(ctx, P)
    if code == 'rb00':
        P.add(R.floor(-0.03))
        P.add(R.reflector(0.68, 0.43, 0.10, 0.022))
    elif code == 'rb01':
        P.add(R.floor(0.02))
        P.add(R.fins([0.30], h=0.1, back=0.03))
        P.add(R.reflector(0.66, 0.46, 0.12, 0.018))
    elif code == 'rb02':
        P.add(R.floor())
        P.add(R.bar(-0.78, 0.78, 0.45, 0.05, 0.04, 'trim_chrome', inset=0.004, n=32))
        P.add(R.bar(-0.76, 0.76, 0.45, 0.014, 0.044, 'rubber', inset=0.004, n=32))
        for sx in (1, -1):
            x = 0.30 * sx
            y = R.yf(x, 0.45) - 0.04
            P.add(mb_box((x, y - 0.012, 0.44), (0.045, 0.035, 0.1), 'trim_chrome', bevel=0.014))
        P.add(R.round_lamp(0.62, 0.38, 0.025))
    elif code == 'rb03':
        P.add(R.floor(0.07, 'carbon'))
        P.add(R.fins([0.18, 0.26, 0.58], h=0.14, back=0.08, mat='carbon'))
        P.add(R.reflector(0.66, 0.44, 0.08, 0.014))
    elif code == 'rb04':
        P.add(R.floor(0.03, 'paint_rbumper'))
        P.add(R.fins([0.26], h=0.1, back=0.03, mat='paint_rbumper'))
        P.add(R.reflector(0.50, 0.46, 0.08, 0.016))
    elif code == 'rb05':
        P.add(R.floor(0.03, 'carbon'))
        P.add(R.fins([0.30], h=0.12, back=0.04, mat='carbon'))
        P.add(R.reflector(0.0, 0.44, 0.06, 0.12, 'trim_black', both=False))
        P.add(R.reflector(0.0, 0.44, 0.036, 0.1, 'lamp_red', both=False, lift=0.0042))
    elif code == 'rb06':
        P.add(R.floor(0.08, 'carbon'))
        P.add(R.fins([0.22], h=0.12, back=0.09, mat='carbon'))
        P.add(tow_hook(0.0, 0.42, R.yf(0.0, 0.42) + 0.01, front=False))
    elif code == 'rb07':
        P.add(R.floor(0.02))
        P.add(R.fins([0.22, 0.30], h=0.11, back=0.03))
        P.add(R.reflector(0.70, 0.45, 0.10, 0.03, side='trim_black'))
    elif code == 'rb08':
        P.add(R.floor(0.15, 'carbon', z0=FLOOR - 0.01))
        P.add(R.fins([0.22, 0.30, 0.58], h=0.18, back=0.16, mat='carbon', z0=FLOOR - 0.01))
        P.add(R.reflector(0.0, 0.44, 0.06, 0.1, 'trim_black', both=False))
        P.add(R.reflector(0.0, 0.44, 0.036, 0.08, 'lamp_red', both=False, lift=0.0042))
    elif code == 'rb09':
        P.add(R.floor(0.11, 'carbon'))
        P.add(R.fins([0.18, 0.26, 0.30, 0.58], h=0.16, back=0.12, mat='carbon'))
        P.add(R.reflector(0.0, 0.44, 0.03, 0.09, 'lamp_red', both=False, lift=0.0005))
    return P.bm, P.extra, label


# ================================================================ grilles
GRILLE_CODES = ['gr%02d' % i for i in range(10)]


def make_grille(ctx, code):
    o = MB()
    g = grille_tools(ctx, o)
    poly, VC = g.poly, g.VC
    full = S.shrink_poly(poly, 0.014)
    label = ''
    if code == 'gr00':
        label = 'Button nose'
        # no grille: smooth bodywork with a round badge, the smile below does the breathing
        g.nose('paint_body', [], gap=-0.0021)
        o.extend(g.badge(0.0, VC + 0.004, 0.03, d=-0.006))
    elif code == 'gr01':
        label = 'Chrome bar'
        o.extend(g.frame(poly, 'trim_gloss'))
        o.extend(mb_box((0, g.yat(0, VC, 0.024), VC), (0.52, 0.004, 0.08), 'mesh_wire'))
        g.bars_h(full, 1, 0.014, 'trim_chrome', d=0.006, depth=0.02)
    elif code == 'gr02':
        label = 'Shaved'
        g.nose('paint_fbumper', [S.rect(0, 0.532, 0.36, 0.01, r=0.004)], depth=0.02)
        o.extend(g.badge(0.0, 0.575, 0.026, d=-0.008))
    elif code == 'gr03':
        label = 'Honeycomb'
        o.extend(g.frame(poly, 'trim_gloss'))
        g.cells(full, 0.026, 0.022, lambda u, v: g.hex_ring(u, v, r=0.013))
    elif code == 'gr04':
        label = 'Twin port'
        pr = S.rect(0.14, VC, 0.22, 0.06, r=0.028)
        g.nose('trim_gloss', [pr, S.mirror_u(pr)])
        for p_ in (pr, S.mirror_u(pr)):
            g.bars_h(S.shrink_poly(p_, 0.006), 3, 0.005, 'trim_satin', d=0.012)
    elif code == 'gr05':
        label = 'Egg crate'
        o.extend(g.frame(poly, 'trim_chrome', w=0.01))
        g.bars_h(full, 2, 0.007, 'trim_chrome', depth=0.022)
        g.bars_v(full, 10, 0.007, 'trim_chrome', depth=0.022)
    elif code == 'gr06':
        label = 'Fox eyes'
        # two slanted slots in a body-colour nose, like a fox mask
        eye = [(0.05, 0.535), (0.24, 0.545), (0.25, 0.60), (0.10, 0.575)]
        g.nose('paint_fbumper', [eye, S.mirror_u(eye)], depth=0.03, back='mesh_honeycomb')
    elif code == 'gr07':
        label = 'Punched plate'
        o.extend(g.frame(poly, 'trim_gloss'))
        g.punched(S.rect(0, VC, 0.52, 0.084, r=0.02), 0.026, 0.024, 0.008)
    elif code == 'gr08':
        label = 'Carbon vanes'
        o.extend(g.frame(poly, 'carbon', w=0.012))
        g.bars_v(S.shrink_poly(poly, 0.03), 14, 0.006, 'carbon', depth=0.026, tilt=math.radians(30))
    elif code == 'gr09':
        label = 'Rally lamp'
        o.extend(g.frame(poly, 'trim_gloss'))
        o.extend(mb_box((0, g.yat(0, VC, 0.026), VC), (0.52, 0.004, 0.08), 'mesh_wire'))
        y = g.yat(0.0, VC, 0.004)
        o.extend(mb_lathe([(0.0, -0.03), (0.036, -0.026), (0.043, 0.0), (0.045, 0.008), (0.038, 0.011)],
                          'trim_black', seg=24, axis='y', center=(0.0, y, VC)))
        o.extend(mb_lathe([(0.038, 0.011), (0.026, 0.017), (0.0, 0.019)], 'lens_clear', seg=24, axis='y',
                          center=(0.0, y, VC)))
        o.extend(mb_cyl((0.0, y + 0.004, VC), (0.0, y + 0.012, VC), 0.024, 'lamp_led', seg=16))
    return o, label


# ================================================================ bonnets
BN_CODES = ['bn%02d' % i for i in range(10)]


def make_bonnet(ctx, code):
    P = bonnet_panel(ctx, code)
    label = ''
    if code == 'bn00':
        label = 'Stock'
    elif code == 'bn01':
        label = 'Power dome'
        P.shape(K.plateau([(-0.30, 0.86), (0.30, 0.86), (0.20, 1.62), (-0.20, 1.62)], 0.028, 0.045))
    elif code == 'bn02':
        label = 'Centre louvres'
        P.shape(K.plateau([(-0.30, 1.36), (0.30, 1.36), (0.24, 1.64), (-0.24, 1.64)], -0.012, 0.01))
        P.snapshot()
        P.cut([S.rect(0, 1.50, 0.42, 0.2, r=0.01)], depth=0.02, both=False)
    elif code == 'bn03':
        label = 'Twin NACA'
        def naca(u, v):
            t = max(0.0, min(1.0, (1.64 - v) / 0.36))
            half = lerp(0.03, 0.08, t)
            d = half - abs(abs(u) - 0.26)
            if v > 1.64 or v < 1.28 or d <= 0:
                return 0.0
            return -0.022 * t * min(1.0, d / 0.012)
        P.shape(naca)
        P.snapshot()
        P.cut([S.rect(0.26, 1.298, 0.13, 0.022, r=0.006)], depth=0.02)
    elif code == 'bn04':
        label = 'Side gills'
        # raked gills along both flanks of the clamshell, behind the front wheels' tops
        P.shape(K.mirror(K.plateau([(0.50, 0.90), (0.70, 0.90), (0.70, 1.12), (0.52, 1.12)], -0.012, 0.01)))
        P.snapshot()
        P.cut([S.rect(0.60, 1.01, 0.14, 0.18, r=0.01)], depth=0.02)
    elif code == 'bn05':
        label = 'Cowl'
        P.shape(K.plateau([(-0.28, 0.84), (0.28, 0.84), (0.20, 1.34), (-0.20, 1.34)], 0.03, 0.055))
    elif code == 'bn06':
        label = 'Forward scoop'
        P.shape(K.mirror(K.ridge((0.36, 0.86), (0.30, 1.70), 0.008, 0.03)))
    elif code == 'bn07':
        label = 'Fox ears'
        # two raised blisters over the cam covers run either side of a sunk centre trough
        P.shape(K.total(K.mirror(K.plateau([(0.12, 0.86), (0.34, 0.86), (0.30, 1.56), (0.14, 1.56)], 0.024, 0.03)),
                        K.plateau([(-0.09, 0.88), (0.09, 0.88), (0.07, 1.62), (-0.07, 1.62)], -0.008, 0.015)))
    elif code == 'bn08':
        label = 'Race pins'
        P.shape(K.total(K.ridge((0.0, 0.86), (0.0, 1.70), 0.01, 0.06),
                        K.mirror(K.plateau([(0.30, 1.34), (0.56, 1.34), (0.54, 1.62), (0.32, 1.62)], -0.012, 0.01))))
        P.snapshot()
        P.cut([S.rect(0.43, 1.48, 0.18, 0.2, r=0.01)], depth=0.02)
    elif code == 'bn09':
        label = 'Extractor'
        P.shape(K.total(K.mirror(K.ridge((0.42, 0.86), (0.36, 1.70), 0.012, 0.035)),
                        K.plateau([(-0.30, 1.32), (0.30, 1.32), (0.26, 1.68), (-0.26, 1.68)], -0.014, 0.012)))
        P.snapshot()
        P.cut([S.rect(0, 1.50, 0.44, 0.28, r=0.012)], depth=0.02, both=False)
    P.done()
    if code == 'bn02':
        louvre_panel(P, 0.0, 1.50, 0.42, 0.2, 7, mat='trim_gloss', angle=32)
    elif code == 'bn04':
        for sx in (1, -1):
            louvre_panel(P, 0.60 * sx, 1.01, 0.14, 0.18, 6, angle=40)
    elif code == 'bn05':
        P.add(scoop(P.bvh, 0.0, 0.86, 1.14, 0.34, 0.04, facing=-1, mouth='mesh_dark'))
    elif code == 'bn06':
        P.add(scoop(P.bvh, 0.0, 1.42, 1.06, 0.36, 0.06, mouth='mesh_honeycomb'))
    elif code == 'bn08':
        for sx in (1, -1):
            louvre_panel(P, 0.43 * sx, 1.48, 0.18, 0.2, 5, angle=40)
        pins(P, [(0.58, 1.66)])
    elif code == 'bn09':
        louvre_panel(P, 0.0, 1.50, 0.44, 0.28, 9, mat='trim_black', angle=34)
        pins(P, [(0.6, 1.66), (0.6, 0.9)])
    return P.bm, P.extra, label


# ================================================================ spoilers
SP_CODES = ['sp%02d' % i for i in range(10)]


def make_spoiler(ctx, code):
    D = Deck(ctx)
    o = MB()
    PS = 'paint_spoiler'
    E = D.edge
    label = ''
    if code == 'sp00':
        label = 'Stock lip'
        o.extend(D.lip(0.04, 0.66, thick=0.018))
    elif code == 'sp01':
        label = 'Ducktail'
        o.extend(D.duck(E + 0.03, 0.06, 0.72, length=0.06))
    elif code == 'sp02':
        label = 'Boot rack'
        # a chrome luggage rack: two rails on four feet with cross slats
        y0, y1 = E + 0.52, E + 0.08
        for sx in (1, -1):
            x = 0.46 * sx
            pts = [(x, y0, D.zt(x, y0) + 0.004), (x, y0 - 0.03, D.zt(x, y0) + 0.045), (x, y1 + 0.03, D.zt(x, y1) + 0.045),
                   (x, y1, D.zt(x, y1) + 0.004)]
            for a, b in zip(pts, pts[1:]):
                o.extend(mb_cyl(a, b, 0.008, 'trim_chrome', seg=10))
            for (yy) in (y0, y1):
                o.extend(mb_cyl((x, yy, D.zt(x, yy) - 0.002), (x, yy, D.zt(x, yy) + 0.008), 0.016, 'rubber', seg=12))
        for k in range(5):
            y = lerp(y0 - 0.05, y1 + 0.05, k / 4)
            z = max(D.zt(0.46, y), D.zt(0, y)) + 0.045
            o.extend(mb_box((0, y, z), (0.92, 0.028, 0.008), 'trim_chrome', bevel=0.003))
    elif code == 'sp03':
        label = 'Bridge wing'
        yl, zw = E + 0.18, D.zt(0, E + 0.1) + 0.11
        o.extend(wing(1.30, 0.14, yl, zw, thick=0.09, aoa=4, camber=0.03))
        for sx in (1, -1):
            o.extend(D.post(0.58 * sx, E + 0.1, yl - 0.07, zw, w=0.045, mat=PS, rake=0.04))
    elif code == 'sp04':
        label = 'GT wing'
        yl, zw = E + 0.20, 1.12
        o.extend(D.lip(0.04, 0.62, thick=0.018))
        o.extend(wing(1.44, 0.22, yl, zw))
        for sx in (1, -1):
            o.extend(endplate(0.72 * sx, [(yl + 0.02, zw - 0.06), (yl - 0.26, zw - 0.08), (yl - 0.27, zw + 0.06),
                                          (yl - 0.02, zw + 0.06)]))
            o.extend(D.post(0.36 * sx, E + 0.15, yl - 0.1, zw))
    elif code == 'sp05':
        label = 'Swan neck'
        yl, zw = E + 0.22, 1.10
        o.extend(wing(1.46, 0.24, yl, zw, camber=0.06))
        for sx in (1, -1):
            o.extend(D.swan(0.32 * sx, E + 0.22, yl - 0.08, zw))
            o.extend(endplate(0.73 * sx, [(yl + 0.02, zw - 0.06), (yl - 0.28, zw - 0.06), (yl - 0.29, zw + 0.05),
                                          (yl, zw + 0.03)]))
    elif code == 'sp06':
        label = 'Dual element'
        yl, zw = E + 0.20, 1.12
        o.extend(wing(1.46, 0.19, yl, zw, aoa=6))
        o.extend(wing(1.46, 0.09, yl - 0.17, zw + 0.055, aoa=28, thick=0.09, mat='carbon'))
        for sx in (1, -1):
            o.extend(endplate(0.735 * sx, [(yl + 0.03, zw - 0.07), (yl - 0.28, zw - 0.06), (yl - 0.29, zw + 0.12),
                                           (yl - 0.05, zw + 0.06)], 'carbon'))
            o.extend(D.post(0.38 * sx, E + 0.17, yl - 0.1, zw))
    elif code == 'sp07':
        label = 'Carbon gurney'
        o.extend(D.lip(0.12, 0.72, thick=0.03, kick=0.025, mat='carbon'))
        o.extend(mb_box((0, E - 0.065, D.zt(0, E) + 0.042), (1.28, 0.004, 0.022), PS))
    elif code == 'sp08':
        label = 'Time attack'
        yl, zw = E + 0.22, 1.22
        o.extend(wing(1.62, 0.3, yl, zw, aoa=10, camber=0.07, mat='carbon'))
        o.extend(mb_box((0, yl - 0.3, zw + 0.03), (1.62, 0.006, 0.03), PS))
        for sx in (1, -1):
            o.extend(endplate(0.815 * sx, [(yl + 0.06, zw - 0.13), (yl - 0.36, zw - 0.11), (yl - 0.38, zw + 0.13),
                                           (yl - 0.12, zw + 0.13), (yl + 0.04, zw + 0.02)], PS, t=0.008))
            o.extend(D.post(0.40 * sx, E + 0.2, yl - 0.12, zw, w=0.02))
    elif code == 'sp09':
        label = 'Hoop wing'
        # a single bent hoop carries a slim blade
        yl, zw = E + 0.16, 1.06
        o.extend(wing(1.22, 0.16, yl, zw, thick=0.08, aoa=5, camber=0.04, mat='carbon'))
        pts = []
        for i in range(13):
            t = i / 12
            x = lerp(-0.56, 0.56, t)
            z = D.zt(x, E + 0.06) + (zw - 0.01 - D.zt(0, E + 0.06)) * math.sin(math.pi * t) ** 0.35
            pts.append((x, E + 0.06, z))
        for a, b in zip(pts, pts[1:]):
            o.extend(mb_cyl(a, b, 0.012, 'trim_black', seg=10))
    return o, label

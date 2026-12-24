"""The Ronin's own variants: 10 front bumpers, 10 rear bumpers, 10 grilles, 10 bonnets, 10 spoilers.

The Ronin is a 90s Japanese four-door sports saloon: a tall, flat, square nose and tail, a long bonnet
and a flat boot deck. Its kit runs from factory options through VIP, drift, Group A and kaido racer
to full time attack. Coordinates are metres: u = x across the car, v = z up (front and rear faces),
or (x, y) on the bonnet. See cc_var_kit for the fitment rules.
"""
import math
from mathutils import Vector, Matrix
import cc_shape as S
import cc_sculpt as K
from cc_lib import MB, mb_box, mb_cyl, mb_lathe, mb_extrude_poly, lerp, smooth
from cc_var_kit import (front_panel, front_finish, yfront, lamp_pod, tow_hook, strap, rear_panel, Rear,
                        bonnet_panel, pins, louvre_panel, Deck, bar_across, fog_lamp, canard, grille_tools,
                        exhaust_zone, wing, endplate, scoop, FIN_FREE)
from cc_var_front import fins as fin_row

# ================================================================ front bumpers
FB_CODES = ['fb%02d' % i for i in range(10)]
LIP = 0.27        # the lower lip stays put under every bumper so every splitter fits


def make_fb(ctx, code):
    P = front_panel(ctx, code)
    PB = 'paint_fbumper'
    plate_z = 0.47
    plate_w = 0.25
    label = ''
    if code == 'fb00':
        label = 'Scowl'
        # a mouth that turns down at the corners, its lip creased over the top; a slashed duct each side
        K.refine(P.bm, 0.03)
        P.shape(K.plateau([(-0.60, 0.262), (0.60, 0.262), (0.44, 0.445), (-0.44, 0.445)], -0.014, 0.012))
        P.snapshot()
        P.cut([[(-0.555, 0.275), (-0.36, 0.30), (0.36, 0.30), (0.555, 0.275), (0.405, 0.428), (-0.405, 0.428)]],
              depth=0.085, back='trim_black', both=False)
        P.cut([[(0.655, 0.285), (0.775, 0.30), (0.775, 0.455), (0.735, 0.445)]], depth=0.05, back='mesh_dark')
        plate_z = 0.52
    elif code == 'fb01':
        label = 'Tourer'
        # a crisp chin shelf and three intakes split by body-colour bars, fogs in the outer pair
        P.shape(K.step((0.9, 0.315), (-0.9, 0.315), 0.022, 0.01))
        P.snapshot()
        P.cut([S.rect(0, 0.40, 0.44, 0.075, r=0.018)], depth=0.06, back='mesh_honeycomb', both=False)
        P.cut([S.rect(0.47, 0.40, 0.17, 0.075, r=0.018)], depth=0.05, back='mesh_honeycomb')
        plate_z = 0.525
    elif code == 'fb02':
        label = 'Kouki'
        # facelift: one big raised-rim trapezoid mouth, vertical lamp slots in the corners
        mouth = S.trap(0, 0.285, 0.47, 0.84, 0.70, r=0.03)
        P.shape(K.total(K.plateau(S.trap(0, 0.27, 0.49, 0.94, 0.80, r=0.04), 0.018, 0.012),
                        K.mirror(K.plateau(S.rect(0.70, 0.42, 0.09, 0.22, r=0.02), -0.016, 0.01))))
        P.snapshot()
        P.cut([mouth], depth=0.07, back='mesh_honeycomb', both=False)
        P.cut([S.rect(0.70, 0.42, 0.045, 0.17, r=0.012)], depth=0.03, back='trim_black')
        plate_z = 0.545
    elif code == 'fb03':
        label = 'VIP'
        # the whole lower half juts forward under a chrome-edged slot that runs corner to corner
        P.shape(K.total(K.step((0.9, 0.43), (-0.9, 0.43), 0.04, 0.02),
                        K.band(0.30, 0.37, -0.012, 0.008)))
        P.snapshot()
        P.cut([S.rect(0, 0.335, 1.26, 0.04, r=0.015)], depth=0.05, back='mesh_dark', both=False)
        plate_z = 0.53
    elif code == 'fb04':
        label = 'Drift missile'
        # a huge sunk mouth showing a front-mount intercooler, a tow strap hung off the corner
        P.shape(K.plateau(S.rect(0, 0.395, 1.22, 0.25, r=0.03), -0.022, 0.014))
        P.snapshot()
        P.cut([S.rect(0, 0.395, 1.10, 0.19, r=0.02)], depth=0.12, back='trim_black', both=False)
        plate_z = 0.555
    elif code == 'fb05':
        label = 'Group A'
        # touring car: recessed square brake ducts, a slot mouth with a centre bar, a deep lip
        P.shape(K.total(K.step((0.9, 0.305), (-0.9, 0.305), 0.03, 0.008),
                        K.mirror(K.plateau(S.rect(0.655, 0.43, 0.16, 0.15, r=0.01), -0.02, 0.008))))
        P.snapshot()
        P.cut([S.rect(0.655, 0.43, 0.115, 0.105, r=0.01)], depth=0.12, back='trim_black')
        P.cut([S.rect(0, 0.375, 0.74, 0.09, r=0.012)], depth=0.06, back='mesh_wire', both=False)
        plate_z = 0.515
    elif code == 'fb06':
        label = 'Kaido'
        # kaido racer: the nose below the headlights shoves 9 cm forward as a long flat-faced shelf
        P.shape(K.step((0.9, 0.49), (-0.9, 0.49), 0.09, 0.03))
        P.snapshot()
        P.cut([S.rect(0, 0.30, 0.96, 0.034, r=0.012)], depth=0.04, back='mesh_dark', both=False)
        plate_z = 0.41
    elif code == 'fb07':
        label = 'Time attack'
        # a raised arrow-head prow splits two huge angular intakes
        P.shape(K.total(K.plateau([(-0.24, 0.27), (0.24, 0.27), (0.13, 0.61), (-0.13, 0.61)], 0.03, 0.012),
                        K.mirror(K.plateau([(0.30, 0.27), (0.80, 0.27), (0.80, 0.55), (0.36, 0.55)], -0.03, 0.014))))
        P.snapshot()
        P.cut([[(0.33, 0.29), (0.76, 0.29), (0.76, 0.525), (0.385, 0.525)]], depth=0.09, back='mesh_honeycomb')
        plate_z = 0.555
        plate_w = 0.2
    elif code == 'fb08':
        label = 'Street fang'
        # two body-colour fangs stab down through a full-width snarl
        P.shape(K.total(K.plateau(S.rect(0, 0.39, 1.56, 0.25, r=0.02), -0.025, 0.014),
                        K.mirror(K.plateau([(0.30, 0.255), (0.39, 0.255), (0.48, 0.60), (0.37, 0.60)], 0.05, 0.014))))
        P.snapshot()
        P.cut([[(-0.27, 0.29), (0.27, 0.29), (0.32, 0.49), (0.12, 0.45), (-0.12, 0.45), (-0.32, 0.49)]],
              depth=0.08, back='mesh_honeycomb', both=False)
        P.cut([[(0.46, 0.29), (0.76, 0.29), (0.76, 0.48), (0.51, 0.48)]], depth=0.08, back='mesh_dark')
        plate_z = 0.56
    elif code == 'fb09':
        label = 'Widebody GT'
        # a jutting lower shelf, one giant mouth with a floating crossbar, air curtains in the corners
        P.shape(K.total(K.step((0.9, 0.315), (-0.9, 0.315), 0.045, 0.012),
                        K.plateau(S.rect(0, 0.43, 1.30, 0.23, r=0.03), -0.03, 0.014),
                        K.mirror(K.plateau(S.rect(0.745, 0.47, 0.07, 0.24, r=0.012), -0.02, 0.01))))
        P.snapshot()
        P.cut([S.rect(0, 0.43, 1.16, 0.165, r=0.028)], depth=0.1, back='mesh_honeycomb', both=False)
        P.cut([S.rect(0.745, 0.47, 0.03, 0.2, r=0.01)], depth=0.1, back='trim_black')
        plate_z = 0.575
    bvh = P.done()
    pre = P.pre

    def yf(x, z):
        return yfront(bvh, x, z)

    # ---- bolt-ons, all placed on the finished surface
    if code == 'fb00':
        # an intercooler fills the mouth
        yc = min(yf(x, z) for x in (-0.38, 0, 0.38) for z in (0.31, 0.42)) - 0.05
        P.add(mb_box((0, yc, 0.36), (0.72, 0.05, 0.115), 'metal_dark'))
        for k in range(12):
            P.add(mb_box((0, yc + 0.026, 0.308 + k * 0.0095), (0.70, 0.004, 0.003), 'metal'))
    elif code == 'fb01':
        for sx in (1, -1):
            P.add(fog_lamp(0.47 * sx, 0.40, yf(0.47 * sx, 0.40) - 0.03, r=0.03))
    elif code == 'fb02':
        for sx in (1, -1):
            x = 0.70 * sx
            P.add(mb_box((x, yf(x, 0.42) - 0.014, 0.42), (0.03, 0.01, 0.15), 'lamp_led', bevel=0.003))
        P.add(bar_across(pre, -0.36, 0.36, 0.385, 0.012, 0.01, 'trim_gloss', inset=0.02))
    elif code == 'fb03':
        P.add(bar_across(pre, -0.64, 0.64, 0.358, 0.008, 0.008, 'trim_chrome', inset=-0.002, n=32))
        P.add(bar_across(pre, -0.64, 0.64, 0.312, 0.008, 0.008, 'trim_chrome', inset=-0.002, n=32))
        for sx in (1, -1):
            P.add(bar_across(bvh, 0.42 * sx, 0.74 * sx, 0.475, 0.008, 0.006, 'lamp_led', inset=-0.002, n=10))
    elif code == 'fb04':
        # intercooler core with end tanks, sitting behind the opening
        yc = min(yf(x, z) for x in (-0.5, 0, 0.5) for z in (0.33, 0.46)) - 0.06
        P.add(mb_box((0, yc, 0.395), (1.04, 0.05, 0.16), 'metal_dark'))
        for k in range(16):
            z = 0.322 + k * 0.0097
            P.add(mb_box((0, yc + 0.026, z), (1.02, 0.004, 0.0028), 'metal'))
        for sx in (1, -1):
            P.add(mb_box((0.535 * sx, yc, 0.395), (0.04, 0.07, 0.18), 'metal', bevel=0.01))
        P.add(strap(0.62, 0.36, yf(0.62, 0.36)))
    elif code == 'fb05':
        P.add(bar_across(pre, -0.36, 0.36, 0.375, 0.016, 0.02, PB, inset=0.02))
        for sx in (1, -1):
            P.add(canard(1, 0.52, ctx, bvh, length=0.08, angle=8) if sx > 0 else
                  canard(1, 0.52, ctx, bvh, length=0.08, angle=8).mirrored_x())
    elif code == 'fb06':
        # chrome edge on the shelf and big round driving lamps standing on it
        P.add(bar_across(bvh, -0.82, 0.82, 0.468, 0.012, 0.01, 'trim_chrome', inset=-0.003, n=32))
        for sx in (1, -1):
            x = 0.50 * sx
            y = yf(x, 0.56) + 0.03
            P.add(lamp_pod(x, 0.545, y, r=0.048))
            P.add(mb_box((x, y - 0.03, 0.495), (0.02, 0.03, 0.03), 'metal_dark'))
    elif code == 'fb07':
        for sx in (1, -1):
            for (z, L_, a) in ((0.52, 0.15, 12), (0.44, 0.12, 8), (0.36, 0.09, 4)):
                c = canard(1, z, ctx, bvh, length=L_, angle=a)
                P.add(c if sx > 0 else c.mirrored_x())
        P.add(fin_row([0.45, 0.55, 0.65], 0.30, 0.51, lambda u, v: yf(u, v), 0.05, mat='carbon'))
        P.add(fin_row([-0.45, -0.55, -0.65], 0.30, 0.51, lambda u, v: yf(u, v), 0.05, mat='carbon'))
    elif code == 'fb08':
        P.add(tow_hook(0.6, 0.34, yf(0.6, 0.34) - 0.01))
    elif code == 'fb09':
        P.add(bar_across(pre, -0.56, 0.56, 0.43, 0.03, 0.03, PB, inset=0.035, n=28))
        for sx in (1, -1):
            for (z, L_, a) in ((0.55, 0.14, 10), (0.47, 0.11, 6)):
                c = canard(1, z, ctx, bvh, length=L_, angle=a)
                P.add(c if sx > 0 else c.mirrored_x())
    plate = front_finish(ctx, P, plate_z, plate_w=plate_w)
    return P.bm, P.extra, label, plate


# ================================================================ rear bumpers
RB_CODES = ['rb%02d' % i for i in range(10)]


def make_rb(ctx, code):
    P = rear_panel(ctx, code)
    label = 'Stock'
    if code == 'rb01':
        label = 'Tourer'
        # the lower half steps in under a shelf; reflectors stand in vertical notches at the corners
        P.shape(K.total(K.step((0.9, 0.45), (-0.9, 0.45), -0.025, 0.01),
                        K.mirror(K.plateau(S.rect(0.735, 0.52, 0.06, 0.12, r=0.01), -0.012, 0.008))))
    elif code == 'rb02':
        label = 'VIP'
        # a long tail: everything below the light line pushed back, a chrome strip on the step
        P.shape(K.step((0.9, 0.47), (-0.9, 0.47), 0.045, 0.02))
    elif code == 'rb03':
        label = 'Diffuser'
        # a deep V sunk into the lower half opens onto a five-fin carbon diffuser
        P.shape(K.plateau([(-0.86, 0.24), (0.86, 0.24), (0.86, 0.52), (0.0, 0.42), (-0.86, 0.52)], -0.03, 0.014))
    elif code == 'rb04':
        label = 'Kaido'
        # the tail shoves out as a flat shelf with a chrome nose and four round reflectors
        P.shape(K.step((0.9, 0.52), (-0.9, 0.52), 0.075, 0.03))
    elif code == 'rb05':
        label = 'Group A'
        # square cooling vents punched through the corners, mud flaps behind the wheels
        P.shape(K.mirror(K.plateau(S.rect(0.72, 0.46, 0.15, 0.14, r=0.01), -0.016, 0.008)))
        P.cut([S.rect(0.72, 0.46, 0.11, 0.10, r=0.008)], depth=0.08, back='mesh_wire')
    elif code == 'rb06':
        label = 'Rain light'
        # a deep centre channel carries a race rain light, raised side facets, slotted corners
        P.shape(K.total(K.plateau(S.rect(0, 0.48, 0.15, 0.22), -0.03, 0.01),
                        K.mirror(K.plateau([(0.12, 0.39), (0.60, 0.39), (0.66, 0.58), (0.12, 0.58)], 0.016, 0.012))))
        P.cut([S.rect(0.70 + k * 0.036, 0.46, 0.014, 0.15, r=0.006) for k in range(3)], depth=0.06)
    elif code == 'rb07':
        label = 'Time attack'
        # cut-away corners show the diffuser; a knife ridge runs across under the lights
        P.shape(K.total(K.ridge((-0.80, 0.53), (0.80, 0.53), 0.02, 0.035),
                        K.step((0.9, 0.44), (-0.9, 0.44), -0.02, 0.012)))
        P.cut([[(0.64, 0.25), (0.84, 0.25), (0.84, 0.42), (0.64, 0.47)]], depth=0.14, back='carbon')
    elif code == 'rb08':
        label = 'Drift'
        # chopped corners with open mesh, the bumper sunk around a bright tow hook
        P.shape(K.mirror(K.plateau([(0.56, 0.27), (0.86, 0.27), (0.86, 0.58), (0.66, 0.58)], -0.04, 0.012)))
        P.cut([[(0.62, 0.30), (0.82, 0.30), (0.82, 0.54), (0.69, 0.54)]], depth=0.1, back='mesh_wire')
    elif code == 'rb09':
        label = 'Widebody GT'
        # angular corner blocks stand proud with big vents; a tall diffuser and rain light
        P.shape(K.total(K.mirror(K.plateau([(0.52, 0.25), (0.86, 0.25), (0.86, 0.59), (0.60, 0.59)], 0.035, 0.016)),
                        K.plateau(S.rect(0, 0.49, 0.13, 0.16), -0.02, 0.008)))
        P.cut([[(0.63, 0.30), (0.80, 0.30), (0.80, 0.54), (0.67, 0.54)]], depth=0.09, back='mesh_honeycomb')
    P.add(exhaust_zone(P.bm, ctx))
    P.done()
    R = Rear(ctx, P)
    if code == 'rb00':
        P.add(R.floor(-0.03))
        P.add(R.bar(-0.80, 0.80, 0.50, 0.026, 0.006, 'rubber', inset=-0.002))
        P.add(R.reflector(0.70, 0.43, 0.14, 0.024))
    elif code == 'rb01':
        P.add(R.floor(0.02))
        P.add(R.fins([0.30], h=0.12, back=0.03))
        P.add(R.reflector(0.735, 0.52, 0.03, 0.1))
    elif code == 'rb02':
        P.add(R.floor(0.04))
        P.add(R.bar(-0.84, 0.84, 0.462, 0.01, 0.012, 'trim_chrome', inset=0.004, n=32))
        P.add(R.bar(-0.56, 0.56, 0.40, 0.006, 0.006, 'lamp_red', inset=-0.002, n=28))
    elif code == 'rb03':
        P.add(R.floor(0.08, 'carbon'))
        P.add(R.fins([0.18, 0.26, 0.58], h=0.15, back=0.09, mat='carbon'))
        P.add(R.reflector(0.0, 0.47, 0.05, 0.1, 'trim_black', both=False))
        P.add(R.reflector(0.0, 0.47, 0.03, 0.08, 'lamp_red', both=False, lift=0.0042))
    elif code == 'rb04':
        P.add(R.floor(0.0, 'metal'))
        P.add(R.bar(-0.84, 0.84, 0.497, 0.012, 0.01, 'trim_chrome', inset=0.004, n=32))
        for x in (0.32, 0.68):
            P.add(R.round_lamp(x, 0.43, 0.03))
    elif code == 'rb05':
        P.add(R.floor(0.0, 'metal'))
        for sx in (1, -1):
            flap = MB()
            y = -1.72
            flap.extend(mb_box((0.79, y, 0.18), (0.2, 0.008, 0.22), 'rubber', bevel=0.003))
            flap.extend(mb_box((0.79, y - 0.004, 0.13), (0.17, 0.004, 0.04), 'interior_accent'))
            flap.extend(mb_box((0.79, y, 0.29), (0.2, 0.03, 0.02), 'metal_dark'))
            P.add(flap if sx > 0 else flap.mirrored_x())
        P.add(strap(0.30, 0.44, R.yf(0.30, 0.44), front=False))
        P.add(R.reflector(0.56, 0.52, 0.08, 0.02))
    elif code == 'rb06':
        P.add(R.floor(0.03, 'carbon'))
        P.add(R.fins([0.30], h=0.13, back=0.04, mat='carbon'))
        P.add(R.reflector(0.0, 0.48, 0.07, 0.15, 'trim_black', both=False))
        P.add(R.reflector(0.0, 0.48, 0.04, 0.12, 'lamp_red', both=False, lift=0.0042))
    elif code == 'rb07':
        P.add(R.floor(0.16, 'carbon', z0=C_FLOOR - 0.01))
        P.add(R.fins([0.22, 0.30, 0.60], h=0.2, back=0.17, mat='carbon', z0=C_FLOOR - 0.01))
        P.add(R.reflector(0.0, 0.47, 0.06, 0.12, 'trim_black', both=False))
        P.add(R.reflector(0.0, 0.47, 0.036, 0.1, 'lamp_red', both=False, lift=0.0042))
    elif code == 'rb08':
        P.add(R.floor(0.06, 'carbon'))
        P.add(R.fins([0.26], h=0.12, back=0.07, mat='carbon'))
        P.add(tow_hook(0.0, 0.43, R.yf(0.0, 0.43) + 0.01, front=False))
    elif code == 'rb09':
        P.add(R.floor(0.12, 'carbon'))
        P.add(R.fins([0.18, 0.26, 0.30, 0.58], h=0.18, back=0.13, mat='carbon'))
        P.add(R.reflector(0.0, 0.49, 0.03, 0.12, 'lamp_red', both=False, lift=0.0005))
        P.add(R.reflector(0.40, 0.56, 0.14, 0.014))
    return P.bm, P.extra, label


from cc_spec import C as _C
C_FLOOR = _C.EX_FLOOR_Z


# ================================================================ grilles
GRILLE_CODES = ['gr%02d' % i for i in range(10)]


def make_grille(ctx, code):
    o = MB()
    g = grille_tools(ctx, o)
    poly, VC = g.poly, g.VC
    full = S.shrink_poly(poly, 0.016)
    label = ''
    if code == 'gr00':
        label = 'War mask'
        # a narrow shield nose, pinched at the chin, between brows that run down into it
        sh = [(-0.215, 0.722), (0.215, 0.722), (0.15, 0.638), (-0.15, 0.638)]
        g.nose('paint_body', [sh], fn=K.mirror(K.ridge((0.30, 0.70), (0.04, 0.742), 0.007, 0.02)), depth=0.03, gap=0.0003)
        g.bars_v(S.shrink_poly(sh, 0.006), 13, 0.005, 'trim_gloss', d=0.012, tilt=math.radians(25))
        o.extend(g.badge(0.0, 0.682, 0.027, d=0.0))
    elif code == 'gr01':
        label = 'Black mesh'
        o.extend(g.frame(poly, 'trim_gloss'))
        o.extend(mb_box((0, g.yat(0, VC, 0.022), VC), (0.58, 0.004, 0.11), 'mesh_wire'))
        o.extend(g.badge(0.0, VC, 0.024, d=-0.004))
    elif code == 'gr02':
        label = 'VIP chrome'
        o.extend(g.frame(poly, 'trim_chrome', w=0.016))
        g.bars_v(full, 18, 0.008, 'trim_chrome', d=0.012, depth=0.026)
        o.extend(g.badge(0.0, VC, 0.034, d=-0.012))
    elif code == 'gr03':
        label = 'Kouki'
        top = S.rect(0, 0.735, 0.62, 0.014, r=0.005)
        low = S.rect(0, 0.665, 0.56, 0.06, r=0.018)
        g.nose('paint_fbumper', [top, low], depth=0.025)
        o.extend(mb_box((0, g.yat(0, 0.735, 0.008), 0.735), (0.60, 0.006, 0.007), 'lamp_led', bevel=0.002))
        g.cells(S.shrink_poly(low, 0.006), 0.026, 0.022, lambda u, v: g.hex_ring(u, v, r=0.013))
    elif code == 'gr04':
        label = 'Shaved'
        g.nose('paint_fbumper', [S.rect(0, 0.632, 0.5, 0.012, r=0.005)], depth=0.02)
        o.extend(g.badge(0.0, 0.695, 0.03, d=-0.008))
    elif code == 'gr05':
        label = 'Egg crate'
        o.extend(g.frame(poly, 'trim_chrome', w=0.01))
        g.bars_h(full, 3, 0.008, 'trim_chrome', depth=0.024)
        g.bars_v(full, 11, 0.008, 'trim_chrome', depth=0.024)
    elif code == 'gr06':
        label = 'Twin slot'
        a = S.rect(0, 0.715, 0.58, 0.032, r=0.012)
        b = S.rect(0, 0.655, 0.58, 0.032, r=0.012)
        g.nose('trim_gloss', [a, b])
        for p_ in (a, b):
            g.bars_h(S.shrink_poly(p_, 0.004), 1, 0.006, 'trim_satin', d=0.012)
        o.extend(g.badge(0.0, 0.685, 0.018, d=-0.002))
    elif code == 'gr07':
        label = 'Punched plate'
        o.extend(g.frame(poly, 'trim_gloss'))
        g.punched(S.rect(0, VC, 0.62, 0.11, r=0.02), 0.028, 0.025, 0.009)
    elif code == 'gr08':
        label = 'Carbon vanes'
        o.extend(g.frame(poly, 'carbon', w=0.014))
        g.bars_v(S.shrink_poly(poly, 0.034), 18, 0.006, 'carbon', depth=0.03, tilt=math.radians(-32))
    elif code == 'gr09':
        label = 'Red line honeycomb'
        o.extend(g.frame(poly, 'trim_gloss'))
        g.cells(full, 0.028, 0.024, lambda u, v: g.hex_ring(u, v, r=0.014))
        o.extend(mb_box((0, g.yat(0, 0.629, -0.002), 0.629), (0.64, 0.006, 0.006), 'caliper'))
        o.extend(g.badge(0.0, VC, 0.026, d=-0.006))
    return o, label


# ================================================================ bonnets
BN_CODES = ['bn%02d' % i for i in range(10)]


def make_bonnet(ctx, code):
    P = bonnet_panel(ctx, code)
    label = ''
    if code == 'bn00':
        label = 'Stock'
    elif code == 'bn01':
        label = 'Power bulge'
        P.shape(K.plateau([(-0.36, 1.10), (0.36, 1.10), (0.24, 2.02), (-0.24, 2.02)], 0.03, 0.045))
    elif code == 'bn02':
        label = 'Twin vents'
        # two sunk vent pockets near the nose, with real louvre blades, and swage lines along the wings
        P.shape(K.total(K.mirror(K.plateau([(0.18, 1.74), (0.46, 1.74), (0.43, 2.02), (0.20, 2.02)], -0.014, 0.01)),
                        K.mirror(K.ridge((0.60, 1.12), (0.58, 2.12), 0.008, 0.03))))
        P.snapshot()
        P.cut([S.rect(0.315, 1.88, 0.19, 0.2, r=0.01)], depth=0.03)
    elif code == 'bn03':
        label = 'Centre scoop'
        P.shape(K.mirror(K.ridge((0.28, 1.12), (0.24, 2.10), 0.01, 0.03)))
    elif code == 'bn04':
        label = 'Heat extractor'
        # a big sunk trapezoid over the engine with a full louvred extractor
        P.shape(K.plateau([(-0.40, 1.34), (0.40, 1.34), (0.32, 1.78), (-0.32, 1.78)], -0.016, 0.012))
        P.snapshot()
        P.cut([S.rect(0, 1.56, 0.54, 0.3, r=0.012)], depth=0.02, both=False)
    elif code == 'bn05':
        label = 'Cowl induction'
        P.shape(K.plateau([(-0.34, 1.08), (0.34, 1.08), (0.24, 1.70), (-0.24, 1.70)], 0.035, 0.06))
    elif code == 'bn06':
        label = 'Knife creases'
        # two knife-edge ridges run the length of a sunk centre trough
        P.shape(K.total(K.mirror(K.ridge((0.30, 1.08), (0.22, 2.16), 0.018, 0.04)),
                        K.plateau([(-0.18, 1.10), (0.18, 1.10), (0.13, 2.16), (-0.13, 2.16)], -0.01, 0.02)))
    elif code == 'bn07':
        label = 'Twin NACA'
        def naca(u, v):
            t = max(0.0, min(1.0, (2.02 - v) / 0.42))
            half = lerp(0.035, 0.09, t)
            d = half - abs(abs(u) - 0.30)
            if v > 2.02 or v < 1.60 or d <= 0:
                return 0.0
            return -0.024 * t * min(1.0, d / 0.012)
        P.shape(naca)
        P.snapshot()
        P.cut([S.rect(0.30, 1.618, 0.15, 0.024, r=0.006)], depth=0.025)
    elif code == 'bn08':
        label = 'Vented race'
        # three raked vents a side over the exhaust manifold and turbos, a centre spine, bonnet pins
        P.shape(K.total(K.ridge((0.0, 1.10), (0.0, 2.12), 0.01, 0.06),
                        K.mirror(K.plateau([(0.30, 1.38), (0.62, 1.38), (0.62, 1.98), (0.36, 1.98)], -0.012, 0.01))))
        P.snapshot()
        P.cut([S.rect(0.48, cy, 0.2, 0.13, r=0.01) for cy in (1.50, 1.68, 1.86)], depth=0.02)
    elif code == 'bn09':
        label = 'Carbon dome'
        # a tall flat-topped dome with gills either side, carbon centre panel, pinned down
        P.shape(K.total(K.plateau([(-0.30, 1.10), (0.30, 1.10), (0.22, 1.92), (-0.22, 1.92)], 0.045, 0.05),
                        K.mirror(K.plateau([(0.44, 1.56), (0.68, 1.56), (0.66, 1.88), (0.46, 1.88)], -0.012, 0.01))))
        P.snapshot()
        P.cut([S.rect(0.56, 1.72, 0.16, 0.26, r=0.01)], depth=0.02)
    P.done()
    if code == 'bn02':
        for sx in (1, -1):
            louvre_panel(P, 0.315 * sx, 1.88, 0.19, 0.2, 6)
    elif code == 'bn03':
        P.add(scoop(P.bvh, 0.0, 1.62, 1.20, 0.42, 0.075, mouth='mesh_honeycomb'))
    elif code == 'bn04':
        louvre_panel(P, 0.0, 1.56, 0.54, 0.3, 9, mat='trim_gloss', angle=30)
    elif code == 'bn05':
        P.add(scoop(P.bvh, 0.0, 1.10, 1.42, 0.40, 0.045, facing=-1, mouth='mesh_dark'))
    elif code == 'bn07':
        pass
    elif code == 'bn08':
        for sx in (1, -1):
            for cy in (1.50, 1.68, 1.86):
                louvre_panel(P, 0.48 * sx, cy, 0.2, 0.13, 4, angle=40)
        pins(P, [(0.62, 2.10)])
    elif code == 'bn09':
        for sx in (1, -1):
            louvre_panel(P, 0.56 * sx, 1.72, 0.16, 0.26, 7, angle=38)
        P.add(K.surface_plate(lambda x, y: K.top_pt(P.bvh, x, y),
                              [(-0.18, 1.18), (0.18, 1.18), (0.13, 1.86), (-0.13, 1.86)], 0.002, 'carbon', res=0.03,
                              lift=0.0006))
        pins(P, [(0.55, 2.08), (0.55, 1.14)])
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
        o.extend(D.lip(0.05, 0.70, drop=-0.002, thick=0.02))
    elif code == 'sp01':
        label = 'Ducktail'
        o.extend(D.duck(E + 0.04, 0.055, 0.76, length=0.06))
    elif code == 'sp02':
        label = 'Factory wing'
        # a 90s bridge wing on two body-colour stalks, a brake light along its trailing edge
        yl, zw = E + 0.20, D.zt(0, E + 0.1) + 0.13
        o.extend(wing(1.40, 0.15, yl, zw, thick=0.09, aoa=4, camber=0.03))
        o.extend(mb_box((0, yl - 0.148, zw + 0.004), (0.5, 0.008, 0.01), 'lamp_red'))
        for sx in (1, -1):
            x = 0.62 * sx
            o.extend(D.post(x, E + 0.12, yl - 0.07, zw, w=0.05, mat=PS, rake=0.04))
    elif code == 'sp03':
        label = 'Lip and gurney'
        o.extend(D.lip(0.12, 0.76, drop=0.0, thick=0.03, kick=0.02))
        o.extend(mb_box((0, E - 0.065, D.zt(0, E) + 0.038), (1.36, 0.004, 0.024), 'carbon'))
    elif code == 'sp04':
        label = 'GT wing'
        yl, zw = E + 0.20, 1.30
        o.extend(D.lip(0.05, 0.70, thick=0.02))
        o.extend(wing(1.56, 0.24, yl, zw))
        for sx in (1, -1):
            o.extend(endplate(0.78 * sx, [(yl + 0.02, zw - 0.06), (yl - 0.28, zw - 0.08), (yl - 0.29, zw + 0.06),
                                          (yl - 0.02, zw + 0.06)]))
            o.extend(D.post(0.40 * sx, E + 0.16, yl - 0.1, zw))
    elif code == 'sp05':
        label = 'Swan neck'
        yl, zw = E + 0.24, 1.28
        o.extend(wing(1.58, 0.26, yl, zw, camber=0.06))
        for sx in (1, -1):
            o.extend(D.swan(0.36 * sx, E + 0.24, yl - 0.08, zw))
            o.extend(endplate(0.79 * sx, [(yl + 0.02, zw - 0.06), (yl - 0.3, zw - 0.06), (yl - 0.31, zw + 0.06),
                                          (yl, zw + 0.03)]))
    elif code == 'sp06':
        label = 'Kaido tower'
        # a kaido racer's wing on chrome stilts, far above the roofline
        yl, zw = E + 0.16, 1.62
        o.extend(wing(1.50, 0.2, yl, zw, aoa=14, camber=0.05))
        for sx in (1, -1):
            x = 0.46 * sx
            zb = D.zt(x, E + 0.1)
            o.extend(mb_cyl((x, E + 0.10, zb - 0.01), (x, yl - 0.08, zw - 0.01), 0.014, 'trim_chrome', seg=12))
            o.extend(mb_cyl((x, E + 0.20, zb - 0.01), (x, yl - 0.08, zw - 0.01), 0.010, 'trim_chrome', seg=10))
            o.extend(endplate(0.75 * sx, [(yl + 0.03, zw - 0.05), (yl - 0.24, zw - 0.09), (yl - 0.25, zw + 0.08),
                                          (yl - 0.02, zw + 0.05)]))
    elif code == 'sp07':
        label = 'Dual element'
        yl, zw = E + 0.22, 1.30
        o.extend(D.lip(0.05, 0.70, thick=0.02))
        o.extend(wing(1.58, 0.2, yl, zw, aoa=6))
        o.extend(wing(1.58, 0.1, yl - 0.18, zw + 0.06, aoa=28, thick=0.09, mat='carbon'))
        for sx in (1, -1):
            o.extend(endplate(0.795 * sx, [(yl + 0.03, zw - 0.07), (yl - 0.3, zw - 0.06), (yl - 0.31, zw + 0.13),
                                           (yl - 0.05, zw + 0.06)], 'carbon'))
            o.extend(D.post(0.42 * sx, E + 0.18, yl - 0.1, zw))
    elif code == 'sp08':
        label = 'Time attack'
        yl, zw = E + 0.22, 1.40
        o.extend(wing(1.74, 0.32, yl, zw, aoa=10, camber=0.07, mat='carbon'))
        o.extend(mb_box((0, yl - 0.32, zw + 0.03), (1.74, 0.006, 0.03), PS))
        for sx in (1, -1):
            o.extend(endplate(0.875 * sx, [(yl + 0.06, zw - 0.14), (yl - 0.38, zw - 0.12), (yl - 0.40, zw + 0.14),
                                           (yl - 0.12, zw + 0.14), (yl + 0.04, zw + 0.02)], PS, t=0.008))
            o.extend(D.post(0.44 * sx, E + 0.2, yl - 0.12, zw, w=0.02))
    elif code == 'sp09':
        label = 'Rally blade'
        # a flat high-mount blade whose deep endplates run down to the deck
        yl, zw = E + 0.16, 1.18
        o.extend(wing(1.56, 0.22, yl, zw, thick=0.06, aoa=2, camber=0.01))
        for sx in (1, -1):
            z0 = D.zt(0.76, E + 0.05)
            o.extend(endplate(0.785 * sx, [(yl + 0.03, zw + 0.03), (yl - 0.25, zw + 0.03), (yl - 0.25, z0 + 0.02),
                                           (yl - 0.06, z0 + 0.01), (yl + 0.03, zw - 0.08)], PS, t=0.012))
    return o, label

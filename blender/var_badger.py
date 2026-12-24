"""The Badger's own parts. Where the road cars get aero, this one gets hardware: winch bumpers and bull
bars, bash plates (the splitter slot), side steps (skirts), a loaded roof, tailgate gear (spoiler) and
rear guards (diffuser), ten of each.

Coordinates are metres. Face: the bumper panel runs z 0.51 .. 0.78, the grille 0.79 .. 1.00 between
x = +-0.52, the lamps outside it, all on y = 1.90. The tailgate (z 0.71 up) swings sideways across
everything behind it, so no rear bumper stands above z 0.70. The live axles stay on the ground when the
body is lifted: bash plates end ahead of the steering gear and guards behind the rear axle.
"""
import math
from mathutils import Vector, Matrix
import cc_shape as S
import cc_sculpt as K
import cc_rear as RR
import cc_var_side as VS
from cc_lib import MB, mb_box, mb_cyl, mb_lathe, mb_extrude_poly, lerp, smooth
from cc_details import side_x
from cc_var_kit import front_panel, front_finish, yfront, tow_hook, bonnet_panel, louvre_panel, Deck, grille_tools, wing, endplate, scoop
from cc_offroad import (tube, fbeam, plan_block, shackle, hook, winch, spot, tread, jerrycan, shovel, axe, case, roll_bag, wheel_at, letters)
from cc_rear import rr, shell, closed
from cc_spec import C

CODES = lambda p: ['%s%02d' % (p, i) for i in range(10)]
FB_CODES, GRILLE_CODES, BN_CODES, SP_CODES = CODES('fb'), CODES('gr'), CODES('bn'), CODES('sp')
SPLIT_CODES, SK_CODES, RF_CODES, DF_CODES = CODES('fs'), CODES('sk'), CODES('rf'), CODES('df')
Y = 1.905                       # just ahead of the bumper panel


# ================================================================ front bumpers
def make_fb(ctx, code):
    P = front_panel(ctx, code)
    PB = 'paint_fbumper'
    R = S.rect
    if code == 'fb03':
        K.refine(P.bm, 0.03)
        P.snapshot()
        P.cut([S.rounded_poly([(0.555, 0.545), (0.800, 0.585), (0.800, 0.755), (0.500, 0.755)], 0.012, 4)], depth=0.075, back='trim_black')
    elif code == 'fb04':
        P.shape(K.plateau(R(0, 0.655, 1.56, 0.185, r=0.03), 0.050, 0.030))
        P.snapshot()
        P.cut([R(0, 0.600, 0.72, 0.050, r=0.012)], depth=0.06, back='mesh_honeycomb', both=False)
        P.cut([S.circle(0.640, 0.655, 0.052, 28)], depth=0.05, back='trim_black')
    bvh = P.done()
    yp = lambda x, z: yfront(P.pre, x, z)
    plate = (0, Y + 0.09, 0.625)
    arms = lambda y, z=0.63, x=0.36, m='metal_dark': [P.add(mb_box((x * sx, (y + 1.87) / 2, z), (0.060, y - 1.87, 0.085), m, bevel=0.006)) for sx in (1, -1)]
    if code == 'fb00':
        label = 'Steel channel'
        y, z, h = Y + 0.075, 0.640, 0.125
        P.add(fbeam(y, 0.880, 0.030, 0.045, [(-0.070, z - h / 2), (0.0, z - h / 2), (0.0, z + h / 2), (-0.070, z + h / 2), (-0.070, z + h / 2 - 0.007), (-0.007, z + h / 2 - 0.007),
                                             (-0.007, z - h / 2 + 0.007), (-0.070, z - h / 2 + 0.007)], 'metal'))
        arms(y - 0.006)
        for sx in (1, -1):
            P.add(mb_box((0.855 * sx, y - 0.028, z), (0.060, 0.072, h + 0.016), 'rubber', bevel=0.010))
            P.add(shackle(0.52 * sx, y - 0.012, z + 0.006))
            for x in (0.33, 0.39):
                P.add(mb_cyl((x * sx, y - 0.002, z), (x * sx, y + 0.007, z), 0.011, 'metal_dark', seg=6))
        plate = (0, y + 0.006, z)
    elif code == 'fb01':
        label = 'Winch bumper'
        P.add(plan_block([(0.870, 1.795), (0.835, 1.930), (0.480, 2.065)], 0.540, 0.705, 'trim_black'))
        P.add(plan_block([(0.500, 1.905), (0.440, 2.055)], 0.700, 0.716, 'metal_dark'))
        P.add(winch(1.985, 0.764, w=0.50))
        y = 2.065
        P.add(mb_box((0, y + 0.006, 0.688), (0.200, 0.016, 0.060), 'metal', bevel=0.006))
        P.add(mb_box((0, y + 0.0145, 0.688), (0.130, 0.002, 0.018), 'trim_black'))
        P.add(hook(0.010, y + 0.012, 0.690))
        for sx in (1, -1):
            P.add(shackle(0.400 * sx, y - 0.010, 0.640))
            P.add(mb_box((0.655 * sx, 2.004, 0.625), (0.190, 0.012, 0.026), 'lamp_amber', bevel=0.004).transformed(
                Matrix.Translation((0.655 * sx, 2.004, 0.625)) @ Matrix.Rotation(math.radians(-20.8 * sx), 4, 'Z') @ Matrix.Translation((-0.655 * sx, -2.004, -0.625))))
        plate = (0, y + 0.006, 0.598)
    elif code == 'fb02':
        label = 'Bull bar'
        y, z, m = Y + 0.10, 0.630, 'trim_chrome'
        P.add(fbeam(y, 0.880, 0.055, 0.045, rr(-0.085, 0.0, z - 0.060, z + 0.060, 0.016), 'trim_black'))
        arms(y - 0.02)
        yy, r = y - 0.020, 0.0245
        P.add(tube([(0.40, yy, 0.67), (0.40, yy + 0.030, 0.98), (0.34, yy + 0.035, 1.045), (-0.34, yy + 0.035, 1.045), (-0.40, yy + 0.030, 0.98), (-0.40, yy, 0.67)], r, m))
        P.add(tube([(0.40, yy + 0.022, 0.86), (-0.40, yy + 0.022, 0.86)], r * 0.8, m))
        for sx in (1, -1):
            P.add(tube([(0.40 * sx, yy + 0.028, 0.965), (0.76 * sx, yy - 0.004, 0.965), (0.845 * sx, yy - 0.030, 0.900), (0.845 * sx, yy - 0.030, 0.67)], r * 0.85, m))
            P.add(mb_box((0.19 * sx, yy + 0.012, 0.885), (0.03, 0.03, 0.030), 'metal_dark'))
            P.add(spot(0.19 * sx, yy + 0.030, 0.950, 0.072, face='lens_clear', mat=m))
        plate = (0, y + 0.006, z)
    elif code == 'fb03':
        label = 'Stubby'
        P.add(plan_block([(0.560, 1.880), (0.520, 1.975), (0.440, 2.010)], 0.545, 0.720, PB))
        P.add(tube([(0.44, 1.985, 0.715), (0.36, 1.985, 0.775), (-0.36, 1.985, 0.775), (-0.44, 1.985, 0.715)], 0.018, 'trim_black'))
        for sx in (1, -1):
            P.add(shackle(0.350 * sx, 2.000, 0.665))
            P.add(spot(0.690 * sx, 1.858, 0.665, 0.050, face='lens_clear'))
            P.add(tube([(0.53 * sx, 1.925, 0.560), (0.80 * sx, 1.865, 0.580)], 0.014, 'metal_dark'))
        plate = (0, 2.016, 0.625)
    elif code == 'fb04':
        label = 'City'
        for sx in (1, -1):
            yy = yp(0.640, 0.655) - 0.012
            q = mb_lathe([(0.049, -0.02), (0.049, 0.004), (0.040, 0.007)], 'trim_chrome', seg=28, axis='y', center=(0.640 * sx, yy, 0.655))
            q.extend(mb_lathe([(0.0, 0.0), (0.041, 0.002)], 'lamp_led', seg=24, axis='y', center=(0.640 * sx, yy, 0.655)))
            q.extend(mb_lathe([(0.041, 0.006), (0.0, 0.013)], 'lens_clear', seg=24, axis='y', center=(0.640 * sx, yy, 0.655)))
            P.add(q)
        P.add(K.surface_plate(lambda u, v: K.front_pt(bvh, u, v), R(0, 0.556, 1.20, 0.020, r=0.006), 0.010, 'trim_satin', res=0.02, lift=0.0004, side_mat='trim_black'))
        plate = (0, max(yp(x, z) for x in (0, 0.2, 0.26) for z in (0.63, 0.69, 0.74)) + 0.006, 0.688)
    elif code == 'fb05':
        label = 'Rally lamps'
        y, z = Y + 0.085, 0.600
        P.add(tube([(0.84, 1.840, z), (0.78, y - 0.03, z), (0.66, y, z), (-0.66, y, z), (-0.78, y - 0.03, z), (-0.84, 1.840, z)], 0.030, 'trim_black', seg=18))
        P.add(tube([(0.58, y, z), (0.53, y - 0.012, 0.715), (-0.53, y - 0.012, 0.715), (-0.58, y, z)], 0.020, 'trim_black'))
        arms(y, z, 0.36)
        for x in (-0.420, -0.140, 0.140, 0.420):
            P.add(mb_box((x, y - 0.012, 0.735), (0.026, 0.030, 0.040), 'metal_dark'))
            P.add(spot(x, y + 0.022, 0.838, 0.098, face='lens_yellow', cover='trim_black'))
        plate = (0, y + 0.034, z)
    elif code == 'fb06':
        label = 'Chrome beam'
        y, z, h = Y + 0.080, 0.640, 0.135
        sec = [(-0.09, z - h / 2)] + [(math.cos(a) * 0.026 - 0.026, z + math.sin(a) * h / 2) for a in [math.pi * (k / 10 - 0.5) for k in range(11)]] + [(-0.09, z + h / 2)]
        P.add(fbeam(y, 0.885, 0.070, 0.040, sec, 'trim_chrome', edge={11: 'trim_black'}))
        P.add(fbeam(y, 0.885, 0.070, 0.030, rr(-0.004, 0.0035, z - 0.012, z + 0.012, 0.002, 2), 'rubber'))
        arms(y - 0.05)
        for sx in (1, -1):
            P.add(mb_box((0.400 * sx, y - 0.006, z + 0.006), (0.055, 0.060, h + 0.055), 'trim_chrome', bevel=0.020))
            P.add(spot(0.620 * sx, y - 0.030, 0.785 - 0.012, 0.055, face='lens_clear', mat='trim_chrome'))
        plate = (0, y + 0.006, z)
    elif code == 'fb07':
        label = 'Stinger'
        P.add(plan_block([(0.850, 1.800), (0.780, 1.930), (0.420, 2.020)], 0.545, 0.690, 'metal_dark'))
        for x in lerpn(-0.68, 0.68, 6):
            yy = 2.021 if abs(x) < 0.42 else 2.021 - (abs(x) - 0.42) * 0.25
            if abs(x) > 0.30:
                P.add(mb_cyl((x, yy - 0.010, 0.620), (x, yy + 0.002, 0.620), 0.028, 'trim_black', seg=20))
        P.add(tube([(0.42, 1.950, 0.68), (0.30, 2.030, 0.80), (0.10, 2.135, 1.000), (0.0, 2.150, 1.030), (-0.10, 2.135, 1.000), (-0.30, 2.030, 0.80), (-0.42, 1.950, 0.68)], 0.030, 'trim_red', seg=18))
        P.add(tube([(0.245, 2.060, 0.856), (-0.245, 2.060, 0.856)], 0.020, 'trim_red'))
        P.add(tube([(0.0, 2.150, 1.025), (0.0, 1.985, 0.68)], 0.020, 'trim_red'))
        plate = (0, 2.027, 0.605)
    elif code == 'fb08':
        label = 'Tugboat'
        y, z, r = Y + 0.150, 0.650, 0.092
        sec = [(-0.150, z - r * 0.9)] + [(-r + math.cos(a) * r, z + math.sin(a) * r) for a in [math.pi * (k / 14 - 0.5) for k in range(15)]] + [(-0.150, z + r * 0.9)]
        P.add(fbeam(y, 0.900, 0.110, 0.0, sec, 'rubber'))
        for x in (-0.66, -0.36, 0.36, 0.66):
            yy = y - r
            for dx in (-0.021, 0.0, 0.021):
                pts = [(x + dx, yy + math.cos(a) * (r + 0.006), z + math.sin(a) * (r + 0.006)) for a in [math.pi * (k / 10 - 0.5) for k in range(11)]]
                P.add(tube([(x + dx, 1.885, z - r - 0.003)] + pts + [(x + dx, 1.885, z + r + 0.003)], 0.0105, 'canvas', seg=8))
        plate = (0, y + 0.008, z)
    else:
        label = 'Snow plough'
        # a curved blade in a shallow V, carried on two arms, with a rubber edge along the bottom
        prof = [(0.050, 0.285), (0.012, 0.330), (-0.018, 0.400), (-0.028, 0.480), (-0.022, 0.560), (0.000, 0.640), (0.045, 0.715), (0.085, 0.752)]
        yb = lambda x: 2.330 - 0.24 * (abs(x) / 1.0) ** 1.25
        xs = [lerp(-1.0, 1.0, k / 32) for k in range(33)]
        P.add(shell([[(x, yb(x) + d, z) for d, z in prof] for x in xs], PB, (0, 0.012, 0)))
        P.add(shell([[(x, yb(x) + d, z) for d, z in ((0.056, 0.225), (0.055, 0.265), (0.054, 0.300))] for x in xs], 'rubber', (0, 0.014, 0)))
        for sx in (1, -1):
            for x in (0.0, 0.33, 0.66, 0.98):
                if x or sx > 0:
                    q = [(yb(x) + d - 0.012, z) for d, z in prof]
                    P.add(closed(mb_extrude_poly(q + [(yb(x) - 0.075, 0.70), (yb(x) - 0.085, 0.34)], -0.007, 0.007, 'metal_dark', plane='yz', at=x * sx)))
            P.add(tube([(0.36 * sx, 1.880, 0.600), (0.36 * sx, 2.060, 0.560), (0.40 * sx, 2.225, 0.460)], 0.030, 'metal_dark', seg=14))
            P.add(mb_cyl((0.24 * sx, 1.890, 0.690), (0.24 * sx, 2.100, 0.640), 0.026, 'trim_black', seg=16))
            P.add(mb_cyl((0.24 * sx, 2.090, 0.642), (0.24 * sx, 2.262, 0.600), 0.013, 'metal', seg=12))
            P.add(mb_cyl((0.975 * sx, yb(0.975) + 0.060, 0.735), (0.975 * sx, yb(0.975) + 0.060, 1.060), 0.008, 'trim_red', seg=10))
            P.add(mb_lathe([(0.0, -0.022), (0.016, -0.014), (0.022, 0.0), (0.016, 0.014), (0.0, 0.022)], 'lamp_amber', seg=16, axis='z', center=(0.975 * sx, yb(0.975) + 0.060, 1.075)))
        plate = (0, yp(0, 0.62) + 0.008, 0.625)
    ctx.setdefault('fb_env', []).append(bvh)
    e = K.bvh_mb(P.extra)
    if e is not None:
        ctx['fb_env'].append(e)
    return P.bm, P.extra, label, plate


def lerpn(a, b, n):
    return [lerp(a, b, k / (n - 1)) for k in range(n)]


# ================================================================ grilles
def make_grille(ctx, code):
    o = MB()
    g = grille_tools(ctx, o)
    VC, V0, V1 = g.VC, g.V0, g.V1
    H = V1 - V0
    full = S.shrink_poly(g.poly, 0.006)
    W = max(p[0] for p in full)
    PG = 'paint_body'

    def skin(mat, d=0.014, area=None, t=0.0, lift=0.0):
        def samp(u, v):
            p, n = K.front_pt(g.bvh, u, v)
            return (p - Vector((0, d, 0)), n) if p is not None else (None, None)
        o.extend(K.surface_plate(samp, full if area is None else area, t, mat, res=0.03, lift=lift, side_mat='trim_black'))
        return samp
    if code == 'gr00':
        label = 'Slotted'
        # pressed from the body itself: nine tall slots
        g.nose(PG, [S.rect(x, VC, 0.050, H * 0.74, r=0.0245) for x in lerpn(-0.404, 0.404, 9)], depth=0.035)
    elif code == 'gr01':
        label = 'Chicken wire'
        skin('trim_black', 0.040)
        o.extend(g.frame(full, 'trim_satin', w=0.020, out=0.002))
        yy = g.yat(0, VC, 0.010)
        a = S.shrink_poly(full, 0.018)
        x1, z0, z1 = max(p[0] for p in a), min(p[1] for p in a), max(p[1] for p in a)
        h, p = z1 - z0, 0.052
        n = int((2 * x1 + h) / p) + 1
        for s in (1, -1):
            for k in range(n):
                x = -x1 - h + (k + 0.5) * p
                q0, q1 = (x, z0), (x + h, z1)
                if q0[0] < -x1:
                    q0 = (-x1, z0 + (-x1 - x))
                if q1[0] > x1:
                    q1 = (x1, z0 + (x1 - x))
                if q1[0] - q0[0] > 0.02:
                    o.extend(mb_cyl((q0[0] * s, yy + 0.003 * s, q0[1]), (q1[0] * s, yy + 0.003 * s, q1[1]), 0.0034, 'metal', seg=6))
    elif code == 'gr02':
        label = 'Five bars'
        skin('mesh_dark', 0.036)
        g.bars_h(S.shrink_poly(full, 0.008), 5, 0.021, PG, d=-0.004, depth=0.030)
        g.bars_v(full, 2, 0.012, 'trim_black', d=0.006, depth=0.02)
    elif code == 'gr03':
        label = 'Name plate'
        skin('mesh_honeycomb', 0.012)
        skin('trim_black', 0.030)
        o.extend(letters('BADGER', 0.90, H * 0.56, 0.018, 'paint_fbumper').transformed(Matrix.Translation((0, g.yat(0, VC, 0.012), VC))))
        o.extend(g.frame(full, 'trim_black', w=0.012, out=0.002))
    elif code == 'gr04':
        label = 'Badger face'
        # the white blaze down the middle, black either side
        skin('trim_gloss', 0.004)
        skin('stripe', 0.0, [(-0.120, V0 + 0.008), (0.120, V0 + 0.008), (0.185, V1 - 0.008), (-0.185, V1 - 0.008)], t=0.004)
        for sx in (1, -1):
            for k in range(4):
                z = lerp(V0 + 0.045, V1 - 0.045, k / 3)
                skin('mesh_dark', 0.0025, S.rect(0.355 * sx, z, 0.24, 0.014, r=0.006), t=0.001)
    elif code == 'gr05':
        label = 'Light bar'
        skin('trim_black', 0.030)
        g.bars_h(full, 2, 0.020, 'trim_satin', d=0.004, depth=0.02)
        yy = g.yat(0, VC, 0.0)
        o.extend(mb_box((0, yy - 0.006, VC), (0.900, 0.036, 0.062), 'trim_gloss', bevel=0.008))
        for x in lerpn(-0.411, 0.411, 16):
            o.extend(mb_box((x, yy + 0.0135, VC), (0.044, 0.004, 0.044), 'lamp_led', bevel=0.0015))
    elif code == 'gr06':
        label = 'Teeth'
        skin('trim_black', 0.035)
        yy = g.yat(0, VC, 0.004)
        n = 11
        for k in range(n):
            x = lerp(-0.452, 0.452, k / (n - 1))
            for top in (True, False):
                xx = x if top else x + 0.0452
                if not top and k == n - 1:
                    continue
                z0, z1 = (V1 - 0.010, VC - 0.018) if top else (V0 + 0.010, VC + 0.018)
                ring = [o.add_v((xx + dx, yy + dy, z0)) for dx, dy in ((-0.036, -0.012), (0.0, 0.010), (0.036, -0.012))]
                tip = o.add_v((xx, yy - 0.006, z1))
                for a, b in ((0, 1), (1, 2), (2, 0)):
                    o.add_f((ring[a], ring[b], tip), 'stripe')
                o.add_f(tuple(ring), 'stripe')
    elif code == 'gr07':
        label = 'Egg crate'
        skin('mesh_dark', 0.045)
        g.bars_h(S.shrink_poly(full, 0.006), 4, 0.008, 'trim_chrome', d=0.004, depth=0.034)
        g.bars_v(S.shrink_poly(full, 0.006), 15, 0.007, 'trim_chrome', d=0.004, depth=0.034)
        o.extend(g.frame(full, 'trim_chrome', w=0.014, out=0.001))
    elif code == 'gr08':
        label = 'Armour'
        g.nose('metal_dark', [S.circle(x + (0.033 if r % 2 else 0.0), VC + (r - 1) * 0.052, 0.0175, 18) for r in range(3) for x in lerpn(-0.462, 0.396 if r % 2 else 0.462, 14 if r % 2 else 15)], depth=0.022)
        for sx in (1, -1):
            for z in (V0 + 0.018, V1 - 0.018):
                for x in (0.10, 0.30, 0.50):
                    y = g.yat(x * sx, z, 0.0)
                    o.extend(mb_cyl((x * sx, y - 0.003, z), (x * sx, y + 0.006, z), 0.008, 'metal', seg=6))
    else:
        label = 'Radiator guard'
        # bare fins behind three round bars
        skin('trim_black', 0.050)
        g.bars_v(full, 46, 0.004, 'trim_satin', d=0.030, depth=0.016)
        for z in lerpn(V0 + 0.045, V1 - 0.045, 3):
            yy = g.yat(0, z, 0.0) + 0.004
            o.extend(tube([(-W + 0.012, yy - 0.05, z), (-W + 0.034, yy, z), (W - 0.034, yy, z), (W - 0.012, yy - 0.05, z)], 0.0145, 'trim_red'))
    return o, label


# ================================================================ bonnets
def make_bonnet(ctx, code):
    P = bonnet_panel(ctx, code)
    label = ''
    if code == 'bn00':
        label = 'Clamshell'
        K.refine(P.bm, 0.04)
        P.shape(K.plateau([(-0.44, 0.84), (0.44, 0.84), (0.44, 1.79), (-0.44, 1.79)], 0.018, 0.022))
    elif code == 'bn02':
        label = 'Power dome'
    elif code == 'bn03':
        label = 'Louvres'
        P.shape(K.mirror(K.plateau(S.rect(0.36, 1.30, 0.40, 0.70, r=0.02), -0.008, 0.010)))
        P.snapshot()
        P.cut([S.rect(0.36, 1.30, 0.34, 0.64, r=0.01)], depth=0.022)
    P.done()
    samp = lambda u, v: K.top_pt(P.bvh, u, v)
    top = lambda x, y: samp(x, y)[0].z
    if code == 'bn00':
        for sx in (1, -1):            # rubber catches at the front corners
            z = top(0.70 * sx, 1.74)
            P.add(mb_box((0.70 * sx, 1.74, z + 0.008), (0.050, 0.110, 0.018), 'rubber', bevel=0.006))
            P.add(mb_box((0.70 * sx, 1.74, z + 0.019), (0.020, 0.070, 0.008), 'metal', bevel=0.003))
    elif code == 'bn01':
        label = 'Spare on top'
        y, z = 1.31, top(0, 1.31)
        P.add(mb_lathe([(0.0, -0.01), (0.20, -0.01), (0.20, 0.030), (0.0, 0.030)], 'rubber', seg=30, axis='z', center=(0, y, z)))
        P.add(wheel_at(0, y, z + 0.128, r=0.36, w=0.195, tread_='groove', face='up'))
        for a in (math.pi / 4, -math.pi / 4):
            c, s = math.cos(a), math.sin(a)
            Q = [(0.44, 0.006), (0.385, 0.110), (0.345, 0.222), (0.20, 0.240), (-0.20, 0.240), (-0.345, 0.222), (-0.385, 0.110), (-0.44, 0.006)]
            pts = [Vector((c * d, y + s * d, (z if h > 0.05 else top(c * d, y + s * d)) + h)) for d, h in Q]
            rows = [[p + Vector((-s * q, c * q, 0)) for q in (-0.017, 0.017)] for p in pts]
            P.add(shell(rows, 'canvas', (0, 0, 0.004)))
    elif code == 'bn02':
        P.add(K.bulge(P.bvh, 0.80, 1.815, lambda t: 0.0, lambda t: lerp(0.34, 0.27, t), 0.060, 0.050, 0.16, 0.10))
        P.add(K.bulge(P.bvh, 0.82, 1.780, lambda t: 0.0, lambda t: lerp(0.19, 0.13, t), 0.082, 0.030, 0.30, 0.16))
    elif code == 'bn03':
        for sx in (1, -1):
            louvre_panel(P, 0.36 * sx, 1.30, 0.34, 0.64, 13, mat='paint_bonnet', angle=30)
    elif code == 'bn04':
        label = 'Tread plates'
        for sx in (1, -1):
            for (ya, yb) in ((0.80, 1.28), (1.31, 1.79)):
                yc, xc = (ya + yb) / 2, 0.610 * sx
                za, zb = top(xc, ya), top(xc, yb)
                x0, x1 = top(0.48 * sx, yc), top(0.74 * sx, yc)
                pitch, roll = math.atan2(zb - za, yb - ya), math.atan2((x1 - x0) * sx, 0.26)
                M = Matrix.Translation((xc, yc, max(top(xx * sx, yy) for xx in (0.48, 0.61, 0.74) for yy in (ya, yc, yb)) - 0.0005)) @ Matrix.Rotation(pitch, 4, 'X') @ Matrix.Rotation(-roll, 4, 'Y')
                P.add(tread(0, 0, 0.300, yb - ya, 0.0, 'metal', pitch=0.050, t=0.008).transformed(M))
        P.add(mb_box((0, 1.70, top(0, 1.70) + 0.012), (0.16, 0.030, 0.024), 'trim_black', bevel=0.008))
    elif code == 'bn05':
        label = 'Badger stripes'
        # the animal's own markings: a black stripe back over each eye
        for sx in (1, -1):
            q = [(0.30, 0.775), (0.62, 0.775), (0.795, 1.76), (0.795, 1.835), (0.42, 1.835), (0.42, 1.76)]
            P.add(K.surface_plate(samp, [(x * sx, y) for x, y in q][::sx], 0.0010, 'trim_gloss', res=0.05, lift=0.0006))
        P.add(K.surface_plate(samp, [(-0.24, 0.775), (0.24, 0.775), (0.36, 1.835), (-0.36, 1.835)], 0.0010, 'stripe', res=0.05, lift=0.0006))
    elif code == 'bn06':
        label = 'Cooling towers'
        for sx in (1, -1):
            for y in (1.10, 1.50):
                z = min(top(x * sx, yy) for x in (0.20, 0.48) for yy in (y - 0.14, y + 0.14))
                q = [(-0.140, -0.006), (0.140, -0.006), (0.105, 0.062), (-0.140, 0.092)]
                P.add(closed(mb_extrude_poly([(y + a, z + b) for a, b in q], -0.150, 0.150, 'paint_bonnet', plane='yz', at=0.34 * sx)))
                M = Matrix.Translation((0.34 * sx, y - 0.0175, z + 0.0772)) @ Matrix.Rotation(math.atan2(-0.030, 0.245), 4, 'X')
                P.add(mb_box((0, 0, 0.0), (0.250, 0.200, 0.006), 'trim_black').transformed(M))
                for k in range(5):
                    P.add(mb_box((0, 0, 0), (0.246, 0.026, 0.004), 'trim_satin').transformed(M @ Matrix.Translation((0, (k - 2) * 0.038, 0.007)) @ Matrix.Rotation(math.radians(24), 4, 'X')))
    elif code == 'bn07':
        label = 'Ram scoop'
        P.add(scoop(P.bvh, 0.0, 1.64, 0.92, 0.52, 0.135))
        for x in (-0.10, 0.0, 0.10):
            z = top(x, 1.62)
            P.add(mb_box((x, 1.600, z + 0.052), (0.008, 0.03, 0.105), 'trim_black'))
    elif code == 'bn08':
        label = 'Camp tools'
        z = max(top(x, y) for x in (-0.5, 0, 0.5) for y in (1.0, 1.3, 1.6))
        for q, y, x0 in ((shovel(1.02), 1.22, -0.50), (axe(0.86), 1.46, -0.44)):
            P.add(q.transformed(Matrix.Translation((x0, y, z + 0.036))))
        for x in (-0.28, 0.20):
            P.add(mb_box((x, 1.36, z + 0.008), (0.050, 0.44, 0.024), 'trim_black', bevel=0.004))
            for y in (1.22, 1.46):
                P.add(mb_box((x, y, z + 0.052), (0.034, 0.070, 0.006), 'canvas', bevel=0.002))
                for s in (1, -1):
                    P.add(mb_box((x, y + 0.033 * s, z + 0.034), (0.034, 0.005, 0.040), 'canvas'))
    elif code == 'bn09':
        label = 'Armour plate'
        for (x0, x1, y0, y1) in ((-0.70, -0.245, 0.83, 1.78), (0.245, 0.70, 0.83, 1.78), (-0.215, 0.215, 0.83, 1.28), (-0.215, 0.215, 1.31, 1.78)):
            q = S.rounded_poly([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], 0.035, 3)
            P.add(K.surface_plate(samp, q, 0.010, 'metal_dark', res=0.08, lift=0.0005))
            nx, ny = max(2, round((x1 - x0) / 0.20)), max(2, round((y1 - y0) / 0.20))
            for i in range(nx + 1):
                for j in range(ny + 1):
                    if 0 < i < nx and 0 < j < ny:
                        continue
                    x, y = lerp(x0 + 0.030, x1 - 0.030, i / nx), lerp(y0 + 0.030, y1 - 0.030, j / ny)
                    zz = top(x, y)
                    P.add(mb_cyl((x, y, zz + 0.006), (x, y, zz + 0.0165), 0.011, 'metal', seg=8, r1=0.007))
    return P.bm, P.extra, label


# ================================================================ tailgate gear
def make_spoiler(ctx, code):
    D = Deck(ctx)
    o = MB()
    PS = 'paint_spoiler'
    yf = min(v for v in [face_back(D.bvh, x, z) for x in (0.0, 0.3, 0.6) for z in (0.80, 0.95, 1.08)] if v is not None) - 0.002      # the tailgate's face
    ygl = lambda z: (face_back(D.bvh, 0.30, z) or -1.75)
    X, Z = 0.170, 1.110

    def carrier(y=yf):
        for a in (0.6, 2.54, -0.6, -2.54):
            o.extend(mb_box((X + 0.10 * math.cos(a), y - 0.010, Z - 0.13 + 0.09 * math.sin(a)), (0.07, 0.024, 0.05), 'metal_dark', bevel=0.004))
        o.extend(mb_cyl((X, y, Z - 0.05), (X, y - 0.05, Z - 0.02), 0.075, 'metal_dark', seg=20))
    if code == 'sp00':
        label = 'Spare wheel'
        carrier()
        o.extend(wheel_at(X, yf - 0.030 - 0.118, Z))
    elif code == 'sp01':
        label = 'Hard cover'
        carrier()
        c = (X, yf - 0.030, Z)
        r = 0.378
        o.extend(mb_lathe([(0.0, 0.0), (r - 0.02, 0.0), (r, -0.020), (r, -0.105), (r, -0.190), (r - 0.012, -0.214), (r - 0.040, -0.226)] + [(q, -0.240 + 0.014 * q / (r - 0.04)) for q in lerpn(0.285, 0.0, 7)], PS, seg=60, axis='y', center=c))
        o.extend(mb_lathe([(r + 0.0005, -0.150), (r + 0.004, -0.152), (r + 0.004, -0.170), (r + 0.0005, -0.172)], 'trim_satin', seg=60, axis='y', center=c))
        # a badger's stripes across the disc
        for s in (1, -1):
            rows = []
            for v in lerpn(-0.285, 0.285, 21):
                t = (v + 0.285) / 0.57
                a, b = lerp(0.055, 0.080, t), lerp(0.125, 0.190, t)
                rows.append([(X + s * u, c[1] - 0.2425 + 0.014 * math.hypot(u, v) / (r - 0.04), Z + v) for u in lerpn(a, b, 5)])
            o.extend(shell(rows, 'trim_gloss', (0, -0.004, 0)))
    elif code == 'sp02':
        label = 'Jerrycans'
        y = yf - 0.115
        for x, m in ((0.055, 'canvas'), (0.430, 'trim_red')):
            o.extend(jerrycan(m).transformed(Matrix.Translation((x, y, 0.800))))
        for z in (0.790, 1.010):
            o.extend(tube([(-0.135, yf + 0.004, z), (-0.135, y - 0.095, z), (0.620, y - 0.095, z), (0.620, yf + 0.004, z)], 0.0115, 'trim_black', seg=10))
        for x in (0.055, 0.430):
            o.extend(mb_box((x, y - 0.005, 0.790), (0.34, 0.19, 0.012), 'metal_dark'))
        for x in (-0.135, 0.243, 0.620):
            o.extend(mb_cyl((x, y - 0.095, 0.790), (x, y - 0.095, 1.010), 0.0095, 'trim_black', seg=10))
    elif code == 'sp03':
        label = 'Roof ladder'
        zz = [0.770, 1.150, 1.300, 1.780]
        yy = [yf - 0.060, yf - 0.060, yf - 0.050, ygl(1.78) - 0.055]
        for x in (0.200, 0.560):
            o.extend(tube([(x, yf + 0.006, 0.765)] + [(x, a, b) for a, b in zip(yy, zz)] + [(x, ygl(1.80) + 0.004, 1.805)], 0.0145, 'trim_satin', seg=12))
        for z in lerpn(0.86, 1.70, 5):
            y = yy[1] if z < 1.2 else lerp(yy[2], yy[3], (z - 1.30) / 0.48) if z > 1.30 else yy[2] - 0.005
            o.extend(mb_box((0.380, y, z), (0.352, 0.034, 0.018), 'trim_black', bevel=0.005))
    elif code == 'sp04':
        label = 'Tool wall'
        y = yf - 0.022
        o.extend(closed(mb_extrude_poly(S.rounded_poly([(-0.130, 0.760), (0.660, 0.760), (0.660, 1.120), (-0.130, 1.120)], 0.02, 3), y - 0.004, y + 0.004, 'metal_dark', plane='xz', at=0.0)))
        for x in (-0.09, 0.62):
            for z in (0.80, 1.08):
                o.extend(mb_cyl((x, yf + 0.004, z), (x, y - 0.010, z), 0.012, 'metal', seg=10))
        F = lambda x, z, a, dy: Matrix.Translation((x, y - dy, z)) @ Matrix.Rotation(-a, 4, 'Y') @ Matrix.Rotation(math.pi / 2, 4, 'X')
        o.extend(shovel(0.82).transformed(F(-0.100, 1.055, 0.0, 0.030)))
        o.extend(axe(0.66).transformed(F(-0.080, 0.930, 0.0, 0.026)))
        # the red high-lift jack along the bottom
        o.extend(mb_box((0.265, y - 0.026, 0.815), (0.720, 0.020, 0.034), 'trim_red', bevel=0.003))
        for x in lerpn(-0.06, 0.56, 12):
            o.extend(mb_cyl((x, y - 0.037, 0.815), (x, y - 0.0345, 0.815), 0.008, 'trim_black', seg=10))
        o.extend(mb_box((0.460, y - 0.034, 0.830), (0.090, 0.046, 0.075), 'metal_dark', bevel=0.008))
        for x, z in ((0.10, 1.055), (0.44, 1.055), (0.12, 0.930), (0.40, 0.930), (0.02, 0.815)):
            o.extend(mb_box((x, y - 0.028, z), (0.030, 0.056, 0.046), 'rubber', bevel=0.005))
    elif code == 'sp05':
        label = 'Roof peak'
        rows = []
        zt = 1.842
        for x in lerpn(-0.660, 0.660, 29):
            e = smooth((0.660 - abs(x)) / 0.10)
            zt = 1.842 - 0.026 * (abs(x) / 0.66) ** 4
            y0 = -1.712
            rows.append([(x, y0, zt - 0.004), (x, y0 - 0.10, zt + 0.004 * e), (x, y0 - 0.13 - 0.05 * e, zt - 0.006), (x, y0 - 0.125 - 0.05 * e, zt - 0.020), (x, y0 - 0.05, zt - 0.036), (x, y0 - 0.010, zt - 0.040)])
        o.extend(shell(rows, PS, None, 0.0))
        o.extend(mb_box((0, -1.8955, 1.829), (0.30, 0.004, 0.008), 'lamp_red'))
    elif code == 'sp06':
        label = 'Cargo box'
        o.extend(case(0.740, 0.300, 0.400).transformed(Matrix.Translation((0.265, yf - 0.180, 0.880))))
        for x in (0.02, 0.51):
            o.extend(closed(mb_extrude_poly([(yf + 0.004, 0.745), (yf - 0.33, 0.862), (yf - 0.33, 0.880), (yf + 0.004, 0.880)], -0.012, 0.012, 'metal_dark', plane='yz', at=x)))
    elif code == 'sp07':
        label = 'Clean gate'
        o.extend(mb_box((0.56, yf - 0.010, 1.030), (0.150, 0.024, 0.050), 'trim_black', bevel=0.007))
        o.extend(mb_box((0.56, yf - 0.024, 1.030), (0.110, 0.012, 0.018), 'metal', bevel=0.004))
        for z in (0.91, 1.08):
            o.extend(mb_box((-0.660, yf - 0.007, z), (0.110, 0.016, 0.045), 'trim_black', bevel=0.004))
    elif code == 'sp08':
        label = 'Double stack'
        carrier()
        for k in range(2):
            o.extend(wheel_at(X, yf - 0.030 - 0.118 - 0.250 * k, Z, tread_='mud' if k else 'groove'))
    else:
        label = 'Barn door wing'
        yl, zw = -1.735, 2.080
        o.extend(wing(1.44, 0.30, yl, zw, camber=0.055, mat=PS, aoa=8))
        for sx in (1, -1):
            o.extend(endplate(0.723 * sx, [(yl + 0.04, zw - 0.10), (yl - 0.36, zw - 0.09), (yl - 0.37, zw + 0.12), (yl - 0.04, zw + 0.06)], mat='trim_gloss'))
            x = 0.500 * sx
            o.extend(closed(mb_extrude_poly([(ygl(1.70) + 0.004, 1.690), (ygl(1.81) + 0.004, 1.815), (yl - 0.05, zw + 0.004), (yl - 0.20, zw + 0.010), (ygl(1.70) - 0.10, 1.820)], -0.007, 0.007, 'trim_black', plane='yz', at=x)))
    return o, label


def face_back(bvh, x, z):
    h = bvh.ray_cast(Vector((x, -4.0, z)), Vector((0, 1, 0)), 4.0)
    return h[0].y if h[0] is not None else None


# ================================================================ bash plates (splitter slot)
def _bash(w0, w1, mat, prof=((1.905, 0.492), (1.780, 0.436), (1.600, 0.372), (1.450, 0.340)), t=0.007, n=12):
    """A folded plate from under the bumper back towards the axle, w0 wide at the nose and w1 at the back."""
    rows = []
    for i in range(n + 1):
        u = lerp(-1, 1, i / n)
        rows.append([(u * lerp(w0, w1, k / (len(prof) - 1)), y, z) for k, (y, z) in enumerate(prof)])
    return shell(rows, mat, (0, 0, t))


def _on(prof, y):
    for (ya, za), (yb, zb) in zip(prof, prof[1:]):
        if ya >= y >= yb:
            return lerp(za, zb, (ya - y) / (ya - yb)), math.atan2(za - zb, ya - yb)
    return prof[-1][1], 0.0


def make_splitter(ctx, code):
    o = MB()
    P = 'paint_splitter'
    pr = ((1.905, 0.492), (1.780, 0.436), (1.600, 0.372), (1.450, 0.340))

    def studs(pts, r=0.011, mat='metal_dark'):
        for x, y in pts:
            z, a = _on(pr, y)
            q = mb_cyl((0, 0, -0.0125), (0, 0, -0.002), r, mat, seg=6)
            o.extend(q.transformed(Matrix.Translation((x, y, z - 0.0005)) @ Matrix.Rotation(a, 4, 'X')))
    if code == 'fs00':
        label = 'Chin strip'
        o.extend(mb_box((0, 1.880, 0.480), (1.36, 0.030, 0.030), 'rubber', bevel=0.007))
    elif code == 'fs01':
        label = 'Alloy skid'
        o.extend(_bash(0.50, 0.40, 'metal'))
        for x in lerpn(-0.36, 0.36, 5):
            q = [(y, z - 0.004) for y, z in pr] + [(y, z - 0.017) for y, z in reversed(pr)]
            o.extend(closed(mb_extrude_poly([(1.885, q[0][1] - 0.008)] + q[1:-1] + [(1.885, q[0][1] - 0.021)], -0.013, 0.013, 'metal', plane='yz', at=x * 0.95)))
        studs([(x, y) for x in (-0.44, 0.44) for y in (1.84,)] + [(x, 1.50) for x in (-0.40, 0.40)])
    elif code == 'fs02':
        label = 'Drilled plate'
        o.extend(_bash(0.50, 0.38, P))
        for j, y in enumerate((1.845, 1.720, 1.600, 1.490)):
            n = 5 if j % 2 == 0 else 4
            for x in lerpn(-0.34, 0.34, n) if n == 5 else lerpn(-0.255, 0.255, n):
                z, a = _on(pr, y)
                M = Matrix.Translation((x * lerp(1, 0.86, j / 3), y, z)) @ Matrix.Rotation(a, 4, 'X')
                o.extend(mb_cyl((0, 0, -0.0088), (0, 0, -0.002), 0.036, 'trim_black', seg=24).transformed(M))
                o.extend(mb_lathe([(0.036, -0.007), (0.036, -0.0115), (0.042, -0.0115), (0.044, -0.007)], P, seg=24, axis='z').transformed(M))
    elif code == 'fs03':
        label = 'Tube guard'
        o.extend(tube([(-0.60, 1.820, 0.440), (-0.54, 1.930, 0.462), (0.54, 1.930, 0.462), (0.60, 1.820, 0.440)], 0.0225, 'trim_black'))
        for x in lerpn(-0.40, 0.40, 5):
            o.extend(tube([(x, 1.930, 0.462), (x * 0.96, 1.800, 0.415), (x * 0.86, 1.470, 0.350)], 0.0165, 'trim_black'))
        o.extend(tube([(-0.37, 1.470, 0.350), (0.37, 1.470, 0.350)], 0.0165, 'trim_black'))
    elif code == 'fs04':
        label = 'Red tongue'
        pq = ((2.010, 0.496), (1.920, 0.452), (1.700, 0.396), (1.520, 0.352))
        o.extend(_bash(0.27, 0.36, 'trim_red', pq, t=0.010))
        for sx in (1, -1):
            o.extend(mb_cyl((0.150 * sx, 1.962, 0.462), (0.150 * sx, 1.962, 0.4635), 0.034, 'trim_black', seg=24))
            o.extend(tow_hook(0.330 * sx, 1.905, 0.462, mat='trim_red'))
    elif code == 'fs05':
        label = 'Tread apron'
        o.extend(_bash(0.56, 0.42, 'metal', ((1.915, 0.400), (1.780, 0.385), (1.600, 0.360), (1.450, 0.340))))
        o.extend(tread(0, 0.446, 1.130, 0.094, 1.918, 'metal', pitch=0.040, plane='xz'))
    elif code == 'fs06':
        label = 'Air dam'
        lip = lambda x: 0.488 - 0.045 * abs(x / 0.72) ** 4           # the bumper's foot rises towards the corners' back edge
        rows = [[(x, 1.885 - 0.10 * abs(x / 0.72) ** 4 + dy, z) for dy, z in ((0.0, lip(x)), (0.004, 0.430), (0.016, 0.340), (0.030, 0.318))] for x in lerpn(-0.72, 0.72, 33)]
        o.extend(shell(rows, 'rubber', (0, 0.008, 0)))
        for x in lerpn(-0.60, 0.60, 13):
            y = 1.885 - 0.10 * abs(x / 0.72) ** 4
            o.extend(closed(mb_extrude_poly([(y - 0.002, lip(x) - 0.004), (y + 0.008, lip(x) - 0.006), (y + 0.022, 0.342), (y + 0.010, 0.342)], -0.004, 0.004, 'rubber', plane='yz', at=x)))
    elif code == 'fs07':
        label = 'Night plate'
        o.extend(_bash(0.50, 0.38, 'trim_black'))
        o.extend(mb_box((0, 1.915, 0.470), (0.960, 0.036, 0.040), 'trim_gloss', bevel=0.007))
        for x in lerpn(-0.4375, 0.4375, 15):
            o.extend(mb_box((x, 1.9335, 0.470), (0.050, 0.004, 0.024), 'lamp_led', bevel=0.001))
    elif code == 'fs08':
        label = 'Venetian'
        for sx in (1, -1):
            q = [(y, z + 0.012) for y, z in pr] + [(y, z - 0.026) for y, z in reversed(pr)]
            q[0], q[-1] = (1.905, 0.494), (1.905, 0.452)
            o.extend(closed(mb_extrude_poly(q, -0.006, 0.006, 'metal_dark', plane='yz', at=0.44 * sx)))
        for y in lerpn(1.860, 1.490, 7):
            z, a = _on(pr, y)
            o.extend(mb_box((0, 0, 0), (0.872, 0.052, 0.006), P, bevel=0.002).transformed(Matrix.Translation((0, y, z - 0.006)) @ Matrix.Rotation(a - math.radians(30), 4, 'X')))
    else:
        label = 'Desert raid'
        pq = ((1.990, 0.496), (1.900, 0.440), (1.660, 0.376), (1.450, 0.332))
        o.extend(_bash(0.54, 0.44, P, pq, t=0.012, n=20))
        for sx in (1, -1):
            o.extend(closed(mb_extrude_poly([(2.000, 0.498), (1.900, 0.424), (1.660, 0.358), (1.650, 0.402), (1.860, 0.494)], -0.006, 0.006, 'trim_gloss', plane='yz', at=0.546 * sx)))
            o.extend(_strip_on(pq, 0.150 * sx, 0.060, 'trim_red'))
        o.extend(_strip_on(pq, 0.0, 0.150, 'stripe'))
        for sx in (1, -1):
            o.extend(shackle(0.400 * sx, 1.965, 0.452))
    return o, label


def _strip_on(prof, x, w, mat):
    q = [(y, z - 0.0125) for y, z in prof] + [(y, z - 0.0150) for y, z in reversed(prof)]
    return closed(mb_extrude_poly(q, -w / 2, w / 2, mat, plane='yz', at=x))


# ================================================================ side steps (skirts slot)
def make_skirt(ctx, code):
    """Everything hangs below the doors' bottom edge (z 0.51) between the two arches."""
    bvh = ctx['body_bvh']
    x0 = side_x(bvh, 0.03, 0.475, 1) or 0.85
    y1, y0 = 0.680, -0.610                     # front and rear ends
    ym = (y0 + y1) / 2
    L_ = y1 - y0
    P = 'paint_skirts'
    s = MB()

    def brackets(x, z, ys=(0.52, 0.03, -0.46), w=0.045, m='metal_dark', h=0.026):
        for y in ys:
            s.extend(mb_box(((x + 0.55) / 2, y, z), (x - 0.55, w, h), m, bevel=0.004))
    if code == 'sk00':
        label = 'Sill strip'
        s.extend(mb_box((x0 + 0.002, ym, 0.478), (0.030, L_, 0.030), 'rubber', bevel=0.007))
    elif code == 'sk01':
        label = 'Rock sliders'
        s.extend(mb_box((x0 - 0.012, ym, 0.455), (0.060, L_, 0.062), 'metal_dark', bevel=0.008))
        X = x0 + 0.095
        s.extend(tube([(x0, y1 - 0.02, 0.450), (X, y1 - 0.12, 0.450), (X, y0 + 0.12, 0.450), (x0, y0 + 0.02, 0.450)], 0.024, 'metal_dark'))
        for y in lerpn(y0 + 0.24, y1 - 0.24, 4):
            s.extend(mb_cyl((x0, y, 0.450), (X, y, 0.450), 0.018, 'metal_dark', seg=12))
    elif code == 'sk02':
        label = 'Running board'
        poly = S.rounded_poly([(x0 - 0.05, y0), (x0 + 0.110, y0 + 0.060), (x0 + 0.130, y0 + 0.13), (x0 + 0.130, y1 - 0.13), (x0 + 0.110, y1 - 0.060), (x0 - 0.05, y1)], 0.03, 4)
        s.extend(closed(mb_extrude_poly(poly, 0.418, 0.440, 'trim_black', plane='xy', at=0.0)))
        for k in range(6):
            s.extend(mb_box((x0 + 0.018 + 0.018 * k, ym, 0.4415), (0.008, L_ - 0.34, 0.005), 'rubber'))
        s.extend(mb_box((x0 + 0.1315, ym, 0.429), (0.006, L_ - 0.28, 0.012), 'trim_satin', bevel=0.002))
        brackets(x0 + 0.06, 0.408)
    elif code == 'sk03':
        label = 'Chrome bars'
        X = x0 + 0.070
        s.extend(tube([(x0 - 0.06, y1, 0.465), (X - 0.03, y1 - 0.03, 0.445), (X, y1 - 0.09, 0.435), (X, y0 + 0.09, 0.435), (X - 0.03, y0 + 0.03, 0.445), (x0 - 0.06, y0, 0.465)], 0.037, 'trim_chrome', seg=22))
        for y in (0.36, -0.22):
            s.extend(mb_box((X, y, 0.468), (0.066, 0.280, 0.014), 'rubber', bevel=0.006))
        brackets(X, 0.435, ys=(0.50, -0.42))
    elif code == 'sk04':
        label = 'Tread steps'
        s.extend(tread(ym, 0.465, L_ - 0.02, 0.062, x0 + 0.004, 'metal', pitch=0.040, plane='yz'))
        for ya, yb in ((0.05, y1 - 0.05), (y0 + 0.05, 0.0)):
            s.extend(tread(x0 + 0.055, (ya + yb) / 2, 0.150, yb - ya, 0.424, 'metal', pitch=0.044, t=0.012))
        brackets(x0 + 0.06, 0.406, ys=(0.56, 0.12, -0.08, -0.48))
    elif code == 'sk05':
        label = 'Side pipes'
        for k, z in enumerate((0.470, 0.405)):
            X = x0 + 0.040
            s.extend(tube([(x0 - 0.08, y1 - 0.01 - 0.03 * k, z), (X, y1 - 0.10 - 0.03 * k, z), (X, y0 + 0.13, z), (X + 0.055, y0 + 0.03, z)], 0.029, 'trim_chrome', seg=18))
            d = Vector((0.055, -0.10, 0)).normalized()
            p = Vector((X + 0.055, y0 + 0.03, z))
            s.extend(mb_cyl(p - d * 0.002, p + d * 0.0012, 0.0245, 'exhaust_inner', seg=18))
        for y in lerpn(y0 + 0.22, y1 - 0.22, 11):
            s.extend(mb_box((x0 + 0.066, y, 0.4375), (0.014, 0.046, 0.125), 'trim_black', bevel=0.004))
        brackets(x0 + 0.03, 0.438, ys=(0.44, -0.36))
    elif code == 'sk06':
        label = 'Street sills'
        rows = []
        for y in lerpn(y0, y1, 41):
            e = smooth((y - y0) / 0.10) * smooth((y1 - y) / 0.10)
            k = lerp(0.25, 1.0, e)
            rows.append([(x0 + dx * k, y, 0.498 + dz * lerp(0.6, 1.0, e)) for dx, dz in ((-0.040, 0.0), (0.012, -0.002), (0.050, -0.026), (0.062, -0.060), (0.040, -0.108), (-0.040, -0.118))])
        s.extend(shell(rows, P, None, 0.0))
        s.extend(mb_box((x0 + 0.0595, ym, 0.437), (0.006, L_ - 0.30, 0.010), 'trim_satin', bevel=0.002))
    elif code == 'sk07':
        label = 'Hoop steps'
        for y in (0.30, -0.28):
            X = x0 + 0.030
            s.extend(tube([(x0 - 0.05, y + 0.190, 0.480), (X, y + 0.175, 0.440), (X + 0.02, y + 0.150, 0.330), (X + 0.02, y - 0.150, 0.330), (X, y - 0.175, 0.440), (x0 - 0.05, y - 0.190, 0.480)], 0.0165, 'trim_black'))
            s.extend(mb_box((X + 0.018, y, 0.334), (0.085, 0.270, 0.022), 'trim_black', bevel=0.006))
            for dy in (-0.10, -0.05, 0.0, 0.05, 0.10):
                s.extend(mb_box((X + 0.018, y + dy, 0.3465), (0.070, 0.014, 0.004), 'interior_accent'))
        s.extend(mb_box((x0 - 0.004, ym, 0.480), (0.034, L_, 0.028), 'trim_black', bevel=0.007))
    elif code == 'sk08':
        label = 'Tree sliders'
        X = x0 + 0.075
        s.extend(tube([(x0 - 0.02, y1 - 0.01, 0.462), (X, y1 - 0.13, 0.462), (X, -0.26, 0.462), (X + 0.075, y0 + 0.09, 0.468), (X + 0.055, y0 + 0.01, 0.468), (x0 - 0.02, y0 + 0.02, 0.462)], 0.028, 'trim_red', seg=16))
        q = [(x0 - 0.05, y1 - 0.06), (x0 + 0.055, y1 - 0.14), (x0 + 0.055, -0.26), (x0 + 0.115, y0 + 0.09), (x0 - 0.05, y0 + 0.05)]
        s.extend(closed(mb_extrude_poly(q, 0.452, 0.460, 'metal_dark', plane='xy', at=0.0)))
        for y in lerpn(-0.42, 0.46, 9):
            s.extend(mb_cyl((x0 + 0.012, y, 0.4500), (x0 + 0.012, y, 0.4615), 0.024, 'trim_black', seg=18))
        s.extend(mb_box((x0 - 0.020, ym, 0.448), (0.055, L_ - 0.06, 0.060), 'metal_dark', bevel=0.006))
    else:
        label = 'Light steps'
        s.extend(mb_box((x0 + 0.040, ym, 0.440), (0.150, L_ - 0.04, 0.026), 'trim_gloss', bevel=0.008))
        s.extend(mb_box((x0 + 0.1155, ym, 0.440), (0.004, L_ - 0.10, 0.009), 'lamp_sig', bevel=0.001))
        for y in (0.33, -0.27):
            s.extend(mb_box((x0 + 0.045, y, 0.4535), (0.090, 0.300, 0.004), 'rubber', bevel=0.001))
            s.extend(mb_box((x0 + 0.045, y, 0.4557), (0.012, 0.250, 0.002), 'lamp_amber'))
        brackets(x0 + 0.02, 0.424)
    s.extend(s.mirrored_x())
    return s, label


# ================================================================ arches: the shared set, plus what grows out of the wings
def make_arches(ctx, code):
    o, label, track = VS.make_arches(ctx, code)
    bvh = ctx['body_bvh']
    if code == 'ar03':
        label = 'Snorkel'
        o.extend(snorkel(bvh, -1))
    elif code == 'ar06':
        label = 'Rubber arches'
    elif code == 'ar09':
        label = 'Twin stacks'
        for sx in (1, -1):
            y, r = -0.555, 0.036
            x = 0.952 * sx
            o.extend(tube([(0.870 * sx, y, 0.930), (x - 0.012 * sx, y, 0.940), (x, y, 0.985), (x, y, 1.960), (x, y - 0.050, 2.050)], r, 'trim_chrome', seg=20))
            d = Vector((0, -0.05, 0.09)).normalized()
            p = Vector((x, y - 0.050, 2.050))
            o.extend(mb_cyl(p - d * 0.002, p + d * 0.0012, r * 0.86, 'exhaust_inner', seg=20))
            o.extend(mb_lathe([(r + 0.001, -0.24), (r + 0.010, -0.235), (r + 0.010, 0.235), (r + 0.001, 0.24)], 'trim_satin', seg=20, axis='z', center=(x, y, 1.34)))
            for k in range(7):
                for a in (0.0, 0.7, -0.7):
                    c = Vector((x + math.cos(a) * (r + 0.010) * sx, y + math.sin(a) * (r + 0.010), 1.16 + 0.06 * k))
                    n = Vector((math.cos(a) * sx, math.sin(a), 0))
                    o.extend(mb_cyl(c - n * 0.002, c + n * 0.0008, 0.0105, 'trim_black', seg=10))
            xs = side_x(bvh, y, 1.09, 1)
            if xs:
                o.extend(mb_box(((xs + 0.93) / 2 * sx, y, 1.09), (0.93 - xs + 0.02, 0.030, 0.030), 'metal_dark'))
    return o, label, track


def snorkel(bvh, sx):
    """A raised intake up the windscreen pillar: out of the cowl, along the pillar, a head facing forwards."""
    o = MB()
    m = 'plastic_black'
    pts = []
    for z in lerpn(1.290, 1.830, 7):
        t = (z - 1.155) / (1.846 - 1.155)
        y = lerp(0.700, 0.360, t)                # the screen's edge at this height
        x = side_x(bvh, y - 0.030, z, 1) or lerp(0.82, 0.744, t)
        pts.append((min(x, lerp(0.84, 0.75, t)) - 0.006, y + 0.054, z))
    top = Vector(pts[-1])
    # it starts at a moulded box on the wing's flank, ahead of the door, and climbs to the pillar
    fl = lambda y, z: side_x(bvh, y, z, 1) or 0.86
    x0, x1 = fl(1.02, 0.985), fl(0.86, 1.03)
    path = [(x0 + 0.006, 1.02, 0.990), (x1 + 0.022, 0.870, 1.035), (max(fl(0.80, 1.09), x1 - 0.01) + 0.032, 0.795, 1.105), (pts[0][0] + 0.030, 0.756, 1.205)] + pts[1:] + [(top.x, top.y - 0.012, 1.900)]
    o.extend(tube(path, 0.0290, m, seg=16))
    o.extend(mb_box((x0 + 0.004, 1.030, 0.985), (0.052, 0.230, 0.120), m, bevel=0.016))
    for k in range(4):
        o.extend(mb_box((x0 + 0.0305, 1.075, 0.955 + 0.020 * k), (0.004, 0.110, 0.008), 'mesh_dark'))
    for y, z in ((0.935, 0.945), (0.935, 1.025), (1.125, 0.945), (1.125, 1.025)):
        o.extend(mb_cyl((x0 + 0.026, y, z), (x0 + 0.033, y, z), 0.008, 'metal', seg=6))
    h = Vector((top.x, top.y - 0.012, 1.945))
    o.extend(mb_box(h, (0.110, 0.120, 0.120), m, bevel=0.024))
    o.extend(mb_box(h + Vector((0, 0.0605, 0)), (0.078, 0.004, 0.084), 'mesh_dark'))
    for k in range(4):
        o.extend(mb_box(h + Vector((0, 0.064, -0.030 + 0.020 * k)), (0.080, 0.008, 0.005), m))
    for i in (2, 5):
        p = Vector(pts[i])
        o.extend(mb_lathe([(0.0285, -0.012), (0.0335, -0.012), (0.0335, 0.012), (0.0285, 0.012)], 'metal', seg=18, axis='z', center=tuple(p)))
    return o if sx > 0 else o.mirrored_x()


# ================================================================ roof
RF_LABELS = dict(zip(RF_CODES, ('Bare roof', 'Expedition rack', 'Spot lamps', 'Glass roof', 'Roof tent', 'Canoe', 'Surf trip', 'Light blade', 'Storm chaser', 'Ski box')))


def make_roof(R, code):
    import cc_roof as RF
    o = MB()
    ZR = max(v.z for v in R.verts)
    foot = lambda x, y: R.P(x, y, 0.0).z

    def feet(ys, x, z, m='trim_black'):
        for y in ys:
            for sx in (1, -1):
                zz = max(foot(x * sx + dx, y + dy) for dx in (-0.018, 0, 0.018) for dy in (-0.023, 0, 0.023)) + 0.0012
                o.extend(mb_box((x * sx, y, (zz + z) / 2), (0.036, 0.046, z - zz), m, bevel=0.007))

    def bars(ys, z, w=0.660, m='trim_black'):
        feet(ys, w - 0.045, z)
        for y in ys:
            o.extend(mb_box((0, y, z), (2 * w, 0.046, 0.024), m, bevel=0.008))

    def tray(y0, y1, z, w=0.660, slats=9, rail=0.095, m='trim_black'):
        feet(lerpn(y0 + 0.10, y1 - 0.10, 3), w - 0.050, z)
        for y in lerpn(y0 + 0.03, y1 - 0.03, slats):
            o.extend(mb_box((0, y, z), (2 * w, 0.040, 0.016), m, bevel=0.004))
        for zz, r in ((z, 0.0145), (z + rail, 0.0145)):
            if zz > z and not rail:
                continue
            o.extend(tube([(w, y0, zz), (w, y1, zz), (-w, y1, zz), (-w, y0, zz), (w, y0, zz)], r, m, seg=10))
        if rail:
            for x, y in [(sx * w, y) for sx in (1, -1) for y in lerpn(y0, y1, 5)] + [(x, y) for x in lerpn(-w, w, 4)[1:-1] for y in (y0, y1)]:
                o.extend(mb_cyl((x, y, z), (x, y, z + rail), 0.0095, m, seg=8))
    if code == 'rf01':
        z = ZR + 0.062
        tray(-1.560, 0.160, z)
        t = z + 0.009
        o.extend(case(0.52, 0.56, 0.24).transformed(Matrix.Translation((0.330, -1.200, t))))
        o.extend(case(0.52, 0.40, 0.18, 'canvas').transformed(Matrix.Translation((0.330, -0.690, t))))
        o.extend(roll_bag(1.16, 0.115).transformed(Matrix.Translation((0, -0.130, t))))
        for k, m in enumerate(('trim_red', 'canvas', 'canvas')):
            o.extend(jerrycan(m).transformed(Matrix.Translation((-0.340, -1.380 + 0.175 * k, t))))
        o.extend(shovel(0.98).transformed(Matrix.Translation((-0.560, -0.950, t + 0.020)) @ Matrix.Rotation(math.pi / 2, 4, 'Z')).transformed(Matrix.Translation((0.27, 0.02, 0))))
    elif code == 'rf02':
        z = ZR + 0.045
        y = 0.215
        o.extend(tube([(0.640, y - 0.01, foot(0.625, y) + 0.030), (0.610, y, z), (-0.610, y, z), (-0.640, y - 0.01, foot(0.625, y) + 0.030)], 0.018, 'trim_black'))
        for x in lerpn(-0.500, 0.500, 5):
            o.extend(mb_box((x, y - 0.004, z + 0.022), (0.026, 0.030, 0.040), 'metal_dark'))
            o.extend(spot(x, y + 0.020, z + 0.122, 0.096, face='lens_yellow'))
    elif code == 'rf03':
        return RF.sunroof(R, panoramic=True, inset=0.065)
    elif code == 'rf04':
        z = ZR + 0.060
        bars((-1.400, -0.650, 0.080), z)
        t = z + 0.012
        o.extend(mb_box((0, -0.660, t + 0.020), (1.260, 1.660, 0.040), 'trim_black', bevel=0.010))
        rows = []
        for y in lerpn(-1.480, 0.160, 25):
            e = min(1.0, min(y + 1.480, 0.160 - y) / 0.10)
            k = math.sqrt(max(0.0, 1 - (1 - e) ** 2))
            h = 0.080 + 0.155 * k + 0.010 * math.sin(9 * y)
            w = 0.560 + 0.050 * k
            rows.append([(-w, y, t + 0.038), (-w - 0.004, y, t + h * 0.62), (-w * 0.93, y, t + h * 0.92), (-w * 0.45, y, t + h), (0, y, t + h * 1.02), (w * 0.45, y, t + h), (w * 0.93, y, t + h * 0.92),
                         (w + 0.004, y, t + h * 0.62), (w, y, t + 0.038)])
        o.extend(shell(rows, 'canvas', None, 0.0))
        for y in (-1.160, -0.660, -0.160):
            k = [r for r in rows if abs(r[0][1] - y) < 0.04][0]
            o.extend(shell([[(p[0] * 1.008, y - 0.024, p[2] + (0.004 if 0 < i < 8 else 0)) for i, p in enumerate(k)], [(p[0] * 1.008, y + 0.024, p[2] + (0.004 if 0 < i < 8 else 0)) for i, p in enumerate(k)]],
                           'trim_black', (0, 0, 0.012)))
        for x in (0.30, 0.56):          # its folded ladder, strapped along the top
            o.extend(mb_box((x - 0.10, -0.660, t + 0.264), (0.024, 1.180, 0.030), 'trim_satin', bevel=0.005))
        for y in lerpn(-1.18, -0.14, 7):
            o.extend(mb_box((0.330, y, t + 0.266), (0.250, 0.028, 0.020), 'trim_satin', bevel=0.004))
    elif code == 'rf05':
        z = ZR + 0.070
        bars((-1.150, 0.120), z)
        t = z + 0.012
        L_ = 1.37
        yc = -0.310
        rows = []
        for i in range(37):
            u = lerp(-1, 1, i / 36)
            w = 0.395 * max(0.0, 1 - abs(u) ** 2.4) ** 0.72 + 0.006
            sheer = 0.085 * abs(u) ** 3          # the ends dip as it lies upside down
            h = 0.300 * max(0.02, 1 - abs(u) ** 7) + 0.0
            rows.append([(math.cos(a) * w, yc + u * L_, t + 0.004 - sheer + (h + sheer * 0.6) * math.sin(a) ** 0.62) for a in [math.pi * k / 14 for k in range(15)]])
        hull = shell(rows, 'trim_red', None, 0.006)
        o.extend(hull)
        for s in (1, -1):               # wooden gunwales and keel
            o.extend(tube([Vector(r[0 if s > 0 else -1]) + Vector((0, 0, 0.004)) for r in rows[1:-1:2]], 0.013, 'wood', seg=8))
        o.extend(tube([Vector(r[7]) + Vector((0, 0, 0.003)) for r in rows[1:-1:2]], 0.010, 'wood', seg=8))
        for y in (-1.150, 0.120):
            u = (y - yc) / L_
            w = 0.395 * (1 - abs(u) ** 2.4) ** 0.72 + 0.006
            pts = [(math.cos(a) * (w + 0.008), y, t + 0.004 + 0.308 * math.sin(a) ** 0.62) for a in [math.pi * k / 14 for k in range(15)]]
            o.extend(shell([[(p[0], y - 0.018, p[2]) for p in pts], [(p[0], y + 0.018, p[2]) for p in pts]], 'trim_black', (0, 0, 0.003)))
        for sx in (1, -1):
            x = 0.545 * sx
            o.extend(mb_cyl((x, -1.16, t + 0.020), (x, 0.24, t + 0.020), 0.0145, 'wood', seg=10))
            o.extend(closed(mb_extrude_poly(S.rounded_poly([(x - 0.075, -1.64), (x + 0.075, -1.64), (x + 0.060, -1.20), (x, -1.12), (x - 0.060, -1.20)], 0.03, 3), t + 0.014, t + 0.026, 'wood', plane='xy', at=0.0)))
    elif code == 'rf06':
        z = ZR + 0.060
        bars((-1.200, -0.050), z)
        t = z + 0.014
        for (x, yc, L_, W_, k, m, m2) in ((-0.300, -0.62, 1.42, 0.275, 0, 'stripe', 'trim_red'), (0.300, -0.66, 1.16, 0.270, 0, 'interior_accent', 'stripe')):
            rows, top = [], []
            for i in range(41):
                u = lerp(-1, 1, i / 40)
                w = W_ * max(0.0, 1 - abs(u) ** (2.1 if u > 0 else 3.0)) ** 0.62 + 0.002
                rock = 0.075 * max(0.0, u) ** 3 + 0.020 * max(0.0, -u) ** 3
                th = 0.030 * max(0.05, 1 - abs(u) ** 6)
                y = yc + u * L_
                rows.append([(x - w, y, t + 0.034 + rock), (x - w * 0.8, y, t + 0.034 + rock - th * 0.8), (x, y, t + 0.034 + rock - th), (x + w * 0.8, y, t + 0.034 + rock - th * 0.8),
                             (x + w, y, t + 0.034 + rock), (x + w * 0.8, y, t + 0.034 + rock + th * 0.8), (x, y, t + 0.034 + rock + th), (x - w * 0.8, y, t + 0.034 + rock + th * 0.8)])
                top.append((y, rock + th, w))
            o.extend(shell(rows, m, None, 0.0))
            for dx, ww in ((0.0, 0.010), (0.085, 0.030)):
                o.extend(shell([[(x + dx - ww, y, t + 0.036 + h - 0.0002 - abs(dx) * 0.045), (x + dx + ww, y, t + 0.036 + h - 0.0002 - (abs(dx) + ww) * 0.045)] for y, h, w in top if w > dx + ww + 0.03], m2, (0, 0, 0.003)))
        for y in (-1.200, -0.050):
            o.extend(shell([[(x, y + d, zz) for x, zz in ((-0.600, t), (-0.570, t + 0.060), (-0.300, t + 0.0705), (0.0, t + 0.062), (0.300, t + 0.0705), (0.570, t + 0.060), (0.600, t))] for d in (-0.020, 0.020)], 'trim_black', (0, 0, 0.003)))
    elif code == 'rf07':
        y = 0.250
        rows = []
        z = ZR + 0.058
        n = 33
        f = lambda x: y - 0.110 * (abs(x) / 0.62) ** 2
        for x in lerpn(-0.620, 0.620, n):
            rows.append([(x, f(x) - 0.036, z - 0.030), (x, f(x) + 0.030, z - 0.034), (x, f(x) + 0.034, z + 0.034), (x, f(x) - 0.036, z + 0.028)])
        o.extend(shell(rows, 'trim_gloss', None, 0.0))
        for x in lerpn(-0.570, 0.570, 20):
            o.extend(mb_box((0, 0, 0), (0.044, 0.006, 0.044), 'lamp_led', bevel=0.002).transformed(Matrix.Translation((x, f(x) + 0.0335, z)) @ Matrix.Rotation(-math.atan(2 * 0.110 * x / 0.62 ** 2), 4, 'Z')))
        for sx in (1, -1):
            x = 0.560 * sx
            zz = max(foot(x + a, f(x) - 0.012 + b) for a in (-0.02, 0, 0.02) for b in (-0.025, 0, 0.025)) + 0.001
            o.extend(mb_box((x, f(x) - 0.012, (zz + z - 0.028) / 2 + 0.001), (0.040, 0.050, z - 0.028 - zz), 'trim_black', bevel=0.005))
        rows = [[(x, f(x) - 0.055, foot(x, f(x) - 0.055) + 0.005), (x, f(x) - 0.030, z - 0.034)] for x in lerpn(-0.52, 0.52, 21)]
        o.extend(shell(rows, 'trim_black', (0, 0.004, 0)))
    elif code == 'rf08':
        z = ZR + 0.062
        tray(-1.560, 0.120, z, rail=0.0, slats=13)
        t = z + 0.009
        for x in lerpn(-0.480, 0.480, 4):       # lamps ahead, a beacon either side, the spare and a mast behind
            o.extend(mb_box((x, 0.130, t + 0.014), (0.024, 0.026, 0.036), 'metal_dark'))
            o.extend(spot(x, 0.150, t + 0.090, 0.066, face='lens_clear'))
        for sx in (1, -1):
            c = (0.560 * sx, -0.080, t)
            o.extend(mb_lathe([(0.0, 0.0), (0.050, 0.0), (0.050, 0.018), (0.0, 0.018)], 'trim_black', seg=24, axis='z', center=c))
            o.extend(mb_lathe([(0.044, 0.016), (0.044, 0.070), (0.034, 0.088), (0.0, 0.094)], 'lamp_amber', seg=24, axis='z', center=c))
        o.extend(wheel_at(-0.200, -1.080, t + 0.118, face='up'))
        o.extend(case(0.40, 0.60, 0.20, 'metal_dark').transformed(Matrix.Translation((0.420, -0.560, t))))
        o.extend(mb_cyl((0.500, -1.300, t), (0.500, -1.300, t + 0.560), 0.010, 'metal', seg=10))
        for a in range(3):                      # wind gauge
            b = 2 * math.pi * a / 3
            p = Vector((0.500 + math.cos(b) * 0.090, -1.300 + math.sin(b) * 0.090, t + 0.560))
            o.extend(mb_cyl((0.500, -1.300, t + 0.560), p, 0.005, 'metal', seg=8))
            o.extend(mb_lathe([(0.0, -0.030), (0.020, -0.022), (0.030, 0.0), (0.0, 0.004)], 'trim_red', seg=14, axis='z', center=tuple(p)))
        o.extend(mb_lathe([(0.0, 0.0), (0.085, 0.0), (0.110, 0.034), (0.100, 0.070), (0.055, 0.098), (0.0, 0.105)], 'stripe', seg=30, axis='z', center=(0.400, -1.050, t)))
    elif code == 'rf09':
        z = ZR + 0.060
        bars((-1.150, -0.050), z)
        t = z + 0.010
        for s, x in ((1, 0.0),):
            rows = []
            for i in range(33):
                u = i / 32
                y = lerp(-1.560, 0.400, u)
                e = math.sin(math.pi * min(1.0, u * 1.6) / 2) ** 0.45 if u < 0.625 else 1.0
                nose = max(0.0, 1 - max(0.0, (u - 0.40) / 0.60) ** 2.2)
                h = 0.265 * e * (0.16 + 0.84 * nose) + 0.004
                w = 0.395 * (0.55 + 0.45 * e) * (0.52 + 0.48 * nose ** 0.6)
                rows.append([(x + math.cos(a) * w * (1.0 if math.sin(a) >= 0 else 0.96), y, t + 0.050 + (h if math.sin(a) >= 0 else 0.050) * math.copysign(abs(math.sin(a)) ** 0.55, math.sin(a))) for a in [2 * math.pi * k / 24 for k in range(24)]])
            o.extend(shell(rows, 'trim_gloss', None, 0.0))
            for sx in (0, 12):
                o.extend(tube([Vector(r[sx]) for r in rows[::2]], 0.0065, 'trim_satin', seg=6))
        for sx in (1, -1):
            for y0, x, m in ((-1.40, 0.505, 'trim_red'), (-1.40, 0.580, 'trim_red')):
                rows = [[(x * sx - 0.030, y, zz), (x * sx + 0.030, y, zz)] for y, zz in [(lerp(-1.42, 0.36, k / 20), t + 0.030 + 0.090 * max(0.0, k / 20 - 0.86) ** 1.0 / 0.14) for k in range(21)]]
                o.extend(shell(rows, m, (0, 0, 0.010)))
    return o


# ================================================================ rear bumpers (nothing above z 0.70)
def _straight(b, out, half=0.880, r=0.030, back=0.050):
    return RR.straight(b.out() - out, half, r, back)


def _arms(b, y, z=0.645, x=0.42):
    for sx in (1, -1):
        b.add(mb_box((x * sx, (y + b.yb + 0.03) / 2, z), (0.055, abs(b.yb + 0.03 - y), 0.070), 'metal_dark', bevel=0.005))


def rb_channel(b):
    p, z, h = _straight(b, 0.080), 0.644, 0.100
    y = b.out() - 0.080
    b.add(b.beam(p, [(-0.068, z - h / 2), (0.0, z - h / 2), (0.0, z + h / 2), (-0.068, z + h / 2), (-0.068, z + h / 2 - 0.007), (-0.007, z + h / 2 - 0.007), (-0.007, z - h / 2 + 0.007), (-0.068, z - h / 2 + 0.007)], mat='metal'))
    _arms(b, y + 0.008)
    for sx in (1, -1):
        b.add(mb_box((0.855 * sx, y + 0.028, z), (0.060, 0.072, h + 0.010), 'rubber', bevel=0.010))
        b.add(mb_box((0.700 * sx, y - 0.004, z), (0.130, 0.010, 0.030), 'lens_red', bevel=0.003))


def rb_quarters(b):
    z, h, d = 0.645, 0.090, 0.060
    p = b.path(z)
    s0, s1 = p.s_of_x(0.46), p.s_of_x(0.84) + 0.045
    for a, c in ((s0, s1), (-s1, -s0)):
        b.add(b.beam(p, rr(-0.03, d, z - h / 2, z + h / 2, 0.018, 5), a, c, 'trim_chrome'))
    for sx in (1, -1):
        b.add(mb_box((0.474 * sx, b.yf(0.474, z) - d - 0.002, z), (0.046, 0.04, h + 0.012), 'trim_chrome', bevel=0.017))


def rb_city(b):
    z, r = 0.645, 0.050
    p = b.path(z)
    s1 = p.s_of_x(0.84) + 0.050
    sec = [(-0.03, z - r)] + [(math.sin(a) * r * 1.2, z - math.cos(a) * r) for a in [math.pi * k / 12 for k in range(13)]] + [(-0.03, z + r)]
    b.add(b.beam(p, sec, -s1, s1, RR.PB, taper=0.09))
    b.plate(S.rect(0, 0.644, 1.10, 0.014, r=0.004), 'trim_satin', both=False, res=0.03)


def rb_step(b):
    y = b.out()
    poly = S.rounded_poly([(-0.840, y + 0.03), (-0.840, y - 0.12), (-0.760, y - 0.215), (0.760, y - 0.215), (0.840, y - 0.12), (0.840, y + 0.03)], 0.015, 3)
    b.add(closed(mb_extrude_poly(poly, 0.612, 0.676, 'trim_black', plane='xy', at=0.0)))
    b.add(tread(0, y - 0.100, 1.500, 0.190, 0.680, 'metal', pitch=0.046))
    for x in lerpn(-0.60, 0.60, 5):
        b.add(mb_cyl((x, y - 0.210, 0.644), (x, y - 0.2165, 0.644), 0.021, 'metal_dark', seg=20))
    for sx in (1, -1):
        b.add(mb_box((0.700 * sx, y - 0.2155, 0.644), (0.095, 0.008, 0.030), 'lens_red', bevel=0.003))


def rb_hoops(b):
    y, m = b.out(), 'trim_red'
    for z, d in ((0.612, 0.100), (0.676, 0.100)):
        b.add(tube([(0.845, -1.765, z), (0.815, y - d + 0.04, z), (0.750, y - d, z), (-0.750, y - d, z), (-0.815, y - d + 0.04, z), (-0.845, -1.765, z)], 0.0205, m, seg=14))
    for x in lerpn(-0.66, 0.66, 7):
        b.add(mb_cyl((x, y - 0.100, 0.612), (x, y - 0.100, 0.676), 0.015, m, seg=10))
    for sx in (1, -1):
        b.add(mb_cyl((0.42 * sx, y + 0.03, 0.644), (0.42 * sx, y - 0.100, 0.644), 0.020, m, seg=12))


def rb_recovery(b):
    y = b.out()
    b.add(plan_block([(0.870, -1.790), (0.820, y - 0.050), (0.480, y - 0.140)][::1], 0.598, 0.696, 'trim_black'))
    yy = y - 0.140
    b.add(mb_box((0, yy - 0.006, 0.648), (0.180, 0.016, 0.052), 'metal', bevel=0.005))
    b.add(mb_box((0, yy - 0.0145, 0.648), (0.115, 0.002, 0.016), 'trim_black'))
    b.add(hook(0.008, yy - 0.012, 0.652, d=-1))
    for sx in (1, -1):
        b.add(shackle(0.330 * sx, yy + 0.010, 0.660, front_=False))
        b.add(mb_cyl((0.660 * sx, y - 0.050, 0.648), (0.660 * sx, y - 0.0985, 0.648), 0.034, 'trim_black', seg=24))
        b.add(mb_cyl((0.660 * sx, y - 0.098, 0.648), (0.660 * sx, y - 0.103, 0.648), 0.030, 'lens_red', seg=24))


def rb_chrome(b):
    p, z, h = _straight(b, 0.085, 0.885, 0.070, 0.030), 0.645, 0.106
    y = b.out() - 0.085
    sec = [(-0.09, z - h / 2)] + [(math.cos(a) * 0.024 - 0.024, z + math.sin(a) * h / 2) for a in [math.pi * (k / 10 - 0.5) for k in range(11)]] + [(-0.09, z + h / 2)]
    b.add(b.beam(p, sec, mat='trim_chrome', edge={11: 'trim_black'}))
    b.add(b.beam(p, rr(-0.004, 0.0035, z - 0.010, z + 0.010, 0.002, 2), mat='rubber'))
    for sx in (1, -1):
        b.add(mb_box((0.400 * sx, y + 0.006, z), (0.055, 0.058, h + 0.004), 'trim_chrome', bevel=0.018))


def rb_tug(b):
    r = 0.052
    z = 0.646
    y = b.out() - 0.110
    p = RR.straight(y, 0.895, 0.085, 0.0)
    sec = [(-0.110, z - r)] + [(-0.045 + math.cos(a) * 0.045, z + math.sin(a) * r) for a in [math.pi * (k / 12 - 0.5) for k in range(13)]] + [(-0.110, z + r)]
    b.add(b.beam(p, sec, mat='rubber'))
    for x in (-0.66, -0.34, 0.0, 0.34, 0.66):
        for dx in (-0.019, 0.0, 0.019):
            q = [(x + dx, y + 0.045 - math.cos(a) * 0.050, z + math.sin(a) * (r + 0.002)) for a in [math.pi * (k / 8 - 0.5) for k in range(9)]]
            b.add(tube(q, 0.0095 if abs(dx) else 0.0100, 'canvas', seg=8))


def rb_sleeper(b):
    y = b.out()
    b.add(mb_box((0, y - 0.062, 0.646), (1.720, 0.125, 0.096), 'wood', bevel=0.008))
    for x in (-0.80, -0.42, 0.42, 0.80):
        b.add(mb_box((x, y - 0.062, 0.646), (0.055, 0.133, 0.103), 'metal_dark', bevel=0.003))
        for z in (0.622, 0.670):
            b.add(mb_cyl((x, y - 0.127, z), (x, y - 0.137, z), 0.011, 'metal', seg=6))
    for sx in (1, -1):
        b.add(mb_box((0.610 * sx, y - 0.1265, 0.646), (0.110, 0.008, 0.030), 'lens_red', bevel=0.003))


def rb_crawler(b):
    b.chop(0.30, 0.86)
    y = b.yb
    b.add(tube([(0.800, -1.640, 0.560), (0.790, y - 0.02, 0.612), (0.560, y - 0.075, 0.640), (-0.560, y - 0.075, 0.640), (-0.790, y - 0.02, 0.612), (-0.800, -1.640, 0.560)], 0.026, 'metal_dark', seg=16))
    for sx in (1, -1):
        b.add(mb_box((0.42 * sx, y - 0.030, 0.645), (0.070, 0.12, 0.070), 'metal_dark', bevel=0.005))
        b.add(shackle(0.42 * sx, y - 0.085, 0.660, front_=False))


RB_DESIGNS = [('Steel channel', rb_channel), ('Quarter chrome', rb_quarters), ('City', rb_city), ('Tread step', rb_step), ('Red hoops', rb_hoops),
              ('Recovery', rb_recovery), ('Chrome beam', rb_chrome), ('Tugboat', rb_tug), ('Railway sleeper', rb_sleeper), ('Rock crawler', rb_crawler)]


# ================================================================ rear guards (diffuser slot)
def make_diffuser(ctx, code):
    """Hangs under the exhausts (which leave at z 0.46 .. 0.55): whatever crosses their lanes stays below
    0.446, or goes into a lane's own fill."""
    U = RR.Under(ctx)
    i = int(code[2:])
    e = U.yb

    def member(m='metal_dark', z=0.418, y=-1.775):
        U.add(mb_box((0, y, z), (1.180, 0.060, 0.050), m, bevel=0.007))
        for sx in (1, -1):
            U.add(mb_box((0.605 * sx, y, 0.500), (0.012, 0.055, 0.170), m, bevel=0.003))
    ramp = ((e - 0.005, 0.437), (-1.760, 0.420), (-1.620, 0.378), (-1.470, 0.338))

    def plate(mat, w0=0.585, w1=0.40, t=0.007, prof=ramp):
        U.add(shell([[(u * lerp(w0, w1, k / 3), y, z) for k, (y, z) in enumerate(prof)] for u in lerpn(-1, 1, 13)], mat, (0, 0, t)))
        for sx in (1, -1):
            U.add(mb_box((0.578 * sx, -1.800, 0.512), (0.010, 0.050, 0.140), 'metal_dark', bevel=0.003))
    if i == 0:
        label = 'Crossmember'
        member()
    elif i == 1:
        label = 'Tow hitch'
        member()
        U.add(mb_box((0, -1.850, 0.412), (0.062, 0.190, 0.050), 'trim_black', bevel=0.005))
        U.add(mb_box((0, e - 0.130, 0.408), (0.048, 0.150, 0.026), 'metal_dark', bevel=0.005))
        U.add(mb_lathe([(0.0, -0.012), (0.018, -0.012), (0.018, 0.014), (0.012, 0.024), (0.021, 0.034), (0.0255, 0.050), (0.021, 0.066), (0.010, 0.074), (0.0, 0.0755)], 'trim_chrome', seg=22, axis='z', center=(0, e - 0.170, 0.424)))
        for sx in (1, -1):
            U.add(shackle(0.250 * sx, e + 0.030, 0.425, front_=False, mat='trim_red'))
        U.add(mb_cyl((0.250, -1.790, 0.520), (0.250, e + 0.004, 0.520), 0.036, 'trim_black', seg=20))
        U.add(mb_cyl((0.250, e + 0.005, 0.520), (0.250, e - 0.004, 0.520), 0.031, 'trim_satin', seg=20))
    elif i == 2:
        label = 'Mud flaps'
        member('trim_black')
        for sx in (1, -1):
            x, y = 0.748 * sx, -1.632
            U.add(mb_box((x, y, 0.295), (0.235, 0.008, 0.310), 'rubber', bevel=0.003))
            U.add(mb_box((x, y, 0.445), (0.240, 0.018, 0.022), 'metal', bevel=0.004))
            U.add(mb_box((x, y - 0.005, 0.170), (0.200, 0.004, 0.030), 'trim_red'))
            for k in (-1, 0, 1):
                U.add(closed(mb_extrude_poly([(x + k * 0.062 - 0.022, 0.225), (x + k * 0.062 + 0.008, 0.225), (x + k * 0.062 + 0.022, 0.325), (x + k * 0.062 - 0.008, 0.325)], y - 0.0062, y - 0.0035, 'stripe', plane='xz', at=0.0)))
    elif i == 3:
        label = 'Alloy ramp'
        plate('metal')
        for x in lerpn(-0.46, 0.46, 7):
            q = [(y, z - 0.004) for y, z in ramp] + [(y, z - 0.018) for y, z in reversed(ramp)]
            U.add(closed(mb_extrude_poly(q, -0.012, 0.012, 'metal', plane='yz', at=x * 0.80)))
    elif i == 4:
        label = 'Drilled guard'
        plate(PB_)
        for j, y in enumerate((-1.830, -1.735, -1.640, -1.545)):
            for x in lerpn(-0.42, 0.42, 6 if j % 2 else 7):
                a = math.atan2(-0.040, 0.16) if j < 2 else math.atan2(-0.045, 0.145)
                M = Matrix.Translation((x * lerp(1.0, 0.82, j / 3), y, _zr(ramp, y))) @ Matrix.Rotation(a, 4, 'X')
                U.add(mb_cyl((0, 0, -0.0095), (0, 0, -0.002), 0.026, 'trim_black', seg=20).transformed(M))
    elif i == 5:
        label = 'Recovery eyes'
        member('trim_black')
        for sx in (1, -1):
            x = 0.250 * sx
            U.add(mb_box((x, -1.840, 0.500), (0.090, 0.170, 0.060), 'metal_dark', bevel=0.006))
            pts = [(x, e - 0.012 - 0.052 * (1 - math.cos(a)), 0.500 + 0.052 * math.sin(a)) for a in [2 * math.pi * k / 18 for k in range(19)]]
            U.add(tube(pts, 0.0145, 'trim_red', seg=12))
        chain = lerpn(-0.24, 0.24, 13)      # a slack chain between them
        for k, x in enumerate(chain):
            z = 0.368 + 0.055 * (x / 0.24) ** 2
            q = tube([(0.022 * math.cos(a), 0.012 * math.sin(a), 0) for a in [2 * math.pi * j / 10 for j in range(11)]], 0.0042, 'metal', seg=6)
            U.add(q.transformed(Matrix.Translation((x, e + 0.020, z)) @ Matrix.Rotation(-math.atan(2 * 0.055 * x / 0.24 ** 2), 4, 'Y') @ Matrix.Rotation(math.pi / 2 * (k % 2), 4, 'X')))
    elif i == 6:
        label = 'Rollers'
        member('trim_black')
        for y, z, r in ((e - 0.030, 0.386, 0.050), (e + 0.110, 0.350, 0.050)):
            n = 9
            for k in range(n):
                x = lerp(-0.50, 0.50, k / (n - 1))
                U.add(mb_lathe([(0.0, -0.052), (r * 0.86, -0.052), (r, -0.040), (r, 0.040), (r * 0.86, 0.052), (0.0, 0.052)], 'trim_red' if k % 2 else 'rubber', seg=20, axis='x', center=(x, y, z)))
        for sx in (1, -1):
            U.add(closed(mb_extrude_poly([(-1.745, 0.446), (-1.745, 0.330), (e - 0.040, 0.360), (e - 0.060, 0.410), (e + 0.020, 0.446)], -0.006, 0.006, 'metal_dark', plane='yz', at=0.568 * sx)))
    elif i == 7:
        label = 'Drop step'
        member('trim_black')
        y = e - 0.110
        for sx in (1, -1):
            U.add(tube([(0.270 * sx, -1.770, 0.420), (0.270 * sx, e + 0.02, 0.400), (0.270 * sx, y, 0.305)], 0.018, 'trim_black'))
        U.add(tread(0, y, 0.760, 0.150, 0.298, 'metal', pitch=0.044, t=0.014))
        U.add(mb_box((0, y - 0.078, 0.298), (0.766, 0.010, 0.022), 'trim_red', bevel=0.003))
    elif i == 8:
        label = 'Rock lights'
        plate('trim_black')
        for x in lerpn(-0.50, 0.50, 6):
            U.add(mb_box((x, e - 0.004, 0.424), (0.120, 0.034, 0.034), 'trim_gloss', bevel=0.007))
            U.add(mb_box((x, e - 0.0215, 0.424), (0.092, 0.003, 0.016), 'lamp_red', bevel=0.001))
    else:
        label = 'Full armour'
        pq = ((e - 0.095, 0.437), (-1.790, 0.412), (-1.620, 0.366), (-1.470, 0.326))
        plate('metal_dark', 0.584, 0.46, 0.012, pq)
        for sx in (1, -1):
            U.add(closed(mb_extrude_poly([(e - 0.100, 0.440), (-1.790, 0.404), (-1.560, 0.346), (-1.560, 0.400), (-1.760, 0.566), (e - 0.050, 0.566)], -0.006, 0.006, 'trim_gloss', plane='yz', at=0.590 * sx)))
            U.add(shackle(0.250 * sx, e - 0.060, 0.505, front_=False))
            U.add(mb_box((0.250 * sx, e + 0.02, 0.505), (0.085, 0.130, 0.070), 'metal_dark', bevel=0.006))
        for x in lerpn(-0.54, 0.54, 10):
            U.add(mb_cyl((x, e - 0.092, 0.4335), (x, e - 0.135, 0.4335), 0.0085, 'trim_red', seg=10, r1=0.002))
        for lane, xs in (('c', (0.0,)), ('r', (0.449,)), ('l', (-0.449,))):
            for x in xs:
                U.add(mb_box((x, e - 0.030, 0.512), (0.180, 0.012, 0.100), 'metal_dark', bevel=0.003), to=lane)
                for dz in (-0.028, 0.0, 0.028):
                    U.add(mb_box((x, e - 0.0365, 0.512 + dz), (0.140, 0.002, 0.012), 'trim_black'), to=lane)
    return U.o, U.fill, label


PB_ = 'paint_rbumper'


def _zr(prof, y):
    for (ya, za), (yb, zb) in zip(prof, prof[1:]):
        if ya <= y <= yb:
            return lerp(za, zb, (y - ya) / (yb - ya))
    return prof[0][1]

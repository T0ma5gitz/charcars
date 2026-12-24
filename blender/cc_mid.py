"""A mid-engined car's two bays: the luggage tub in the nose, and the engine behind the seats."""
import math
from mathutils import Vector, Matrix
from cc_lib import MB, mb_box, mb_cyl, mb_lathe, lerp


def tub(k):
    """Carpeted luggage tub under the bonnet, with straps, a tool roll and the fluid caps behind it."""
    o = MB()
    y0, y1, wx, z0, z1 = k['firewall'], k['nose'], k['wing_x'], k['floor'], k['top']
    yc, ln = (y0 + y1) / 2, y1 - y0
    o.extend(mb_box((0, yc, z0), (2 * wx, ln, 0.02), 'carpet'))
    # walls follow the falling bonnet
    zt = lambda y: lerp(z1, k.get('nose_top', z1 - 0.20), (y - y0) / ln)
    for sx in (1, -1):
        m = MB()
        p = [(y0, z0), (y1, z0), (y1, zt(y1)), (y0, zt(y0))]
        a = [m.add_v((wx * sx, y, z)) for y, z in p]
        b = [m.add_v(((wx + 0.02) * sx, y, z)) for y, z in p]
        m.add_f(a, 'carpet'); m.add_f(list(reversed(b)), 'metal_dark')
        for i in range(4):
            j = (i + 1) % 4
            m.add_f((a[i], b[i], b[j], a[j]), 'trim_black')
        o.extend(m)
    o.extend(mb_box((0, y0, (z0 + zt(y0)) / 2), (2 * wx, 0.02, zt(y0) - z0), 'carpet'))
    o.extend(mb_box((0, y1, (z0 + zt(y1)) / 2), (2 * wx, 0.02, zt(y1) - z0), 'carpet'))
    # a fitted case with two straps, a tool roll, and a space-saver's hub under its cover
    ch = min(0.17, zt(yc) - z0 - 0.09)
    o.extend(mb_box((-0.16, y0 + 0.23, z0 + 0.02 + ch / 2), (0.62, 0.34, ch), 'interior_main', bevel=0.02))
    for x in (-0.33, 0.01):
        o.extend(mb_box((x, y0 + 0.23, z0 + 0.022 + ch / 2), (0.035, 0.348, ch + 0.006), 'interior_accent', bevel=0.012))
    o.extend(mb_box((-0.16, y0 + 0.405, z0 + ch * 0.62), (0.13, 0.012, 0.022), 'trim_chrome', bevel=0.004))
    o.extend(mb_cyl((0.24, y0 + 0.24, z0 + 0.06), (0.50, y0 + 0.24, z0 + 0.06), 0.045, 'interior_trim', seg=16))
    for x in (0.30, 0.44):
        o.extend(mb_cyl((x - 0.01, y0 + 0.24, z0 + 0.06), (x + 0.01, y0 + 0.24, z0 + 0.06), 0.047, 'interior_accent', seg=16))
    return o


def v12(yf, yr, z0=0.30):
    """A sixty-degree V12, gearbox behind it: red crackle covers, six intake trumpets a side over a
    pair of plenums, and headers that sweep down and back."""
    o = MB()
    yc, L_ = (yf + yr) / 2, yf - yr
    o.extend(mb_box((0, yc, z0 + 0.10), (0.30, L_, 0.22), 'metal', bevel=0.02))
    o.extend(mb_box((0, yc, z0 - 0.02), (0.34, L_ - 0.04, 0.09), 'metal_dark', bevel=0.02))
    for q in range(6):
        y = lerp(yf - 0.05, yr + 0.05, q / 5)
        o.extend(mb_box((0, y, z0 + 0.06), (0.325, 0.012, 0.12), 'metal', bevel=0.004))
    for sx in (1, -1):
        M = Matrix.Translation((0.155 * sx, yc, z0 + 0.225)) @ Matrix.Rotation(math.radians(30 * sx), 4, 'Y')
        o.extend(mb_box((0, 0, 0), (0.16, L_ - 0.02, 0.15), 'metal', bevel=0.012).transformed(M))
        o.extend(mb_box((0, 0, 0.095), (0.150, L_ - 0.04, 0.045), 'trim_red', bevel=0.016).transformed(M))
        for q in range(5):
            o.extend(mb_box(((q - 2) * 0.022, 0, 0.119), (0.007, L_ - 0.12, 0.006), 'metal').transformed(M))
        for i in range(6):
            y = lerp(yf - 0.07, yr + 0.07, i / 5)
            # trumpets lean over the vee from each bank
            a, b = Vector((0.115 * sx, y, z0 + 0.29)), Vector((0.050 * sx, y, z0 + 0.365))
            o.extend(mb_cyl(a, b, 0.021, 'metal', seg=12))
            o.extend(mb_cyl((0.255 * sx, y, z0 + 0.20), (0.325 * sx, y - 0.03, z0 + 0.13), 0.019, 'metal', seg=10))
            o.extend(mb_cyl((0.325 * sx, y - 0.03, z0 + 0.13), (0.345 * sx, lerp(y, yr, 0.6), z0 + 0.03), 0.019, 'metal', seg=10))
            o.extend(mb_cyl((0.02 * sx, yr + 0.02, z0 + 0.33), (0.165 * sx, y, z0 + 0.335), 0.0040, 'interior_accent', seg=6))
        o.extend(mb_cyl((0.345 * sx, yc, z0 + 0.02), (0.30 * sx, yr - 0.20, z0 - 0.02), 0.036, 'metal', seg=14))
        # the plenum along the top of each side
        o.extend(mb_box((0.056 * sx, yc, z0 + 0.400), (0.100, L_ - 0.06, 0.075), 'metal', bevel=0.030))
        o.extend(mb_box((0.056 * sx, yc, z0 + 0.440), (0.050, L_ - 0.20, 0.008), 'trim_red', bevel=0.003))
        o.extend(mb_cyl((0.056 * sx, yf - 0.02, z0 + 0.40), (0.056 * sx, yf + 0.035, z0 + 0.40), 0.034, 'metal_dark', seg=16))
    for (x, z, r) in ((0.0, 0.06, 0.075), (0.16, 0.22, 0.055), (-0.16, 0.22, 0.055), (0.0, 0.22, 0.045)):
        o.extend(mb_cyl((x, yf + 0.005, z0 + z), (x, yf + 0.030, z0 + z), r, 'metal_dark', seg=22))
    # transaxle and clutch housing
    o.extend(mb_lathe([(0.0, 0.0), (0.17, 0.0), (0.17, -0.05), (0.12, -0.16), (0.0, -0.16)], 'metal', seg=24, axis='y', center=(0, yr, z0 + 0.04)))
    o.extend(mb_box((0, yr - 0.27, z0 + 0.03), (0.22, 0.30, 0.20), 'metal', bevel=0.03))
    return o


def bay(k):
    o = tub(k)
    yf, yr = k['engine']
    zc, wx = k.get('engine_z', 0.32), k.get('bay_x', 0.60)
    y1, y0 = yf + 0.06, k.get('bay_rear', -1.86)
    o.extend(v12(yf - 0.02, yr, zc))
    # the bay itself: a firewall with a small window, dark inner wings with the coil-over towers, floor
    zt = k.get('bay_top', 0.80)
    o.extend(mb_box((0, y1, (0.22 + zt) / 2), (2 * wx, 0.02, zt - 0.22), 'metal_dark'))
    for sx in (1, -1):
        o.extend(mb_box((wx * sx, (y0 + y1) / 2, (0.36 + zt) / 2), (0.02, y1 - y0, zt - 0.36), 'metal_dark'))
        o.extend(mb_box(((wx - 0.10) * sx, (y0 + y1) / 2, 0.46), (0.045, y1 - y0, 0.045), 'interior_accent', bevel=0.008))
        # cross tubes of the space frame, and an oil tank or header tank in each rear corner
        o.extend(mb_cyl(((wx - 0.05) * sx, y1 - 0.03, zt - 0.04), (0.30 * sx, yr - 0.34, zt - 0.06), 0.016, 'interior_accent', seg=12))
        o.extend(mb_box(((wx - 0.12) * sx, yr - 0.22, 0.60), (0.18, 0.22, 0.18), 'coolant' if sx > 0 else 'metal', bevel=0.03))
        o.extend(mb_cyl(((wx - 0.12) * sx, yr - 0.22, 0.69), ((wx - 0.12) * sx, yr - 0.22, 0.715), 0.03, 'trim_black', seg=14))
        # air boxes fed by the side intakes
        o.extend(mb_box(((wx - 0.10) * sx, yf - 0.20, 0.62), (0.16, 0.34, 0.20), 'plastic_black', bevel=0.03))
        o.extend(mb_cyl(((wx - 0.12) * sx, yf - 0.10, zc + 0.38), (0.056 * sx, yf + 0.018, zc + 0.40), 0.034, 'hose', seg=14))
    o.extend(mb_box((0, (y0 + y1) / 2, 0.20), (2 * wx, y1 - y0, 0.015), 'metal_dark'))
    # a black bulkhead behind the tail panel, so nothing shines through its shut lines
    o.extend(mb_box((0, k.get('tail_wall', -1.955), 0.60), (1.56, 0.012, 0.40), 'trim_black'))
    o.extend(mb_cyl((-(wx - 0.02), yr - 0.36, zt - 0.05), (wx - 0.02, yr - 0.36, zt - 0.05), 0.016, 'interior_accent', seg=12))
    return o.transformed(Matrix.Translation((0, 0, k.get('dz', 0.0))))


def drivetrain(o, B, k):
    """Underside, engine end: transaxle, half shafts and a short exhaust into a transverse silencer."""
    yr, z0 = B.WHEELBASE_R, k.get('floor_z', 0.14)
    o.extend(mb_box((0.0, yr, 0.30), (0.24, 0.30, 0.18), 'metal_dark', bevel=0.04))
    for sx in (1, -1):
        for a, b in (((0.33 * sx, k['collector_y'], z0 + 0.09), (0.30 * sx, yr - 0.20, z0 + 0.10)),
                     ((0.30 * sx, yr - 0.20, z0 + 0.10), (0.25 * sx, k['silencer_y'] + 0.10, 0.27))):
            o.extend(mb_cyl(a, b, 0.032, 'metal', seg=12))
        o.extend(mb_box((0.27 * sx, 0.30, z0 + 0.03), (0.42, 0.10, 0.05), 'under'))
    o.extend(mb_box((0.0, 0.55, z0 + 0.03), (0.22, 1.3, 0.05), 'metal_dark', bevel=0.015))      # coolant and cable tunnel

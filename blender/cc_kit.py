"""Fixed details for the cars that followed the hatch, laid out from each car's spec (C.KIT):
door mirrors, handles, wipers, door cards, the cabin, a longitudinal engine bay and a rear-drive
chassis. The hatch keeps its own hand-placed versions in cc_details.

Every piece that touches the body is placed from the real surface (side_x / top_z ray casts), so the
same code fits a tall saloon and a low coupe.
"""
import math
from mathutils import Vector, Matrix
from cc_lib import MB, mb_box, mb_cyl, mb_tube, mb_lathe, lerp
from cc_details import side_x, top_z, coil, seat, recline
import cc_body as B


# ---------------------------------------------------------------- outside
def mirror(sx, bvh, y, z, reach=0.11, style='round'):
    """Door mirror on a short arm from the door's front upper corner. Built for the right side."""
    x0 = side_x(bvh, y, z - 0.02, 1) or 0.86
    o = MB()
    o.extend(mb_box((x0 + 0.006, y + 0.02, z - 0.005), (0.026, 0.085, 0.046), 'trim_black', bevel=0.008))
    c = Vector((x0 + reach, y - 0.005, z + 0.03))
    o.extend(mb_box(((x0 + c.x) / 2, y, z + 0.008), (reach - 0.02, 0.028, 0.02), 'trim_black', bevel=0.006))
    shell_mat = 'paint_mirrors'
    if style == 'chrome':
        # small round chrome bullet on a bright stalk
        prof = [(0.0, 0.05), (0.018, 0.044), (0.036, 0.026), (0.045, 0.004), (0.046, -0.012)]
        sxr, szr = 1.12, 1.0
        shell_mat = 'trim_chrome'
    elif style == 'truck':
        # a tall square box
        sq = 7.0
        prof = [(0.0, 0.034), (0.040, 0.033), (0.062, 0.022), (0.068, 0.0), (0.069, -0.022)]
        sxr, szr = 1.12, 1.42
    elif style == 'aero':
        # slim, angular housing for the coupe
        prof = [(0.0, 0.03), (0.026, 0.029), (0.046, 0.018), (0.054, 0.0), (0.055, -0.016)]
        sxr, szr = 1.45, 0.72
    else:
        prof = [(0.0, 0.035), (0.03, 0.033), (0.055, 0.022), (0.065, 0.0), (0.066, -0.02)]
        sxr, szr = 1.32, 0.86
    seg = 24
    rows = []
    shell = MB()
    if style == 'truck':
        seg = 40
        cs = lambda a: math.copysign(abs(math.cos(a)) ** (2 / sq), math.cos(a))
        sn = lambda a: math.copysign(abs(math.sin(a)) ** (2 / sq), math.sin(a))
    else:
        cs, sn = math.cos, math.sin
    for k in range(seg + 1):
        a = 2 * math.pi * k / seg
        rows.append([shell.add_v((c.x + cs(a) * r * sxr, c.y + yy, c.z + sn(a) * r * szr)) for (r, yy) in prof])
    for k in range(seg):
        for i in range(len(prof) - 1):
            shell.add_f((rows[k][i], rows[k + 1][i], rows[k + 1][i + 1], rows[k][i + 1]), shell_mat)
    o.extend(shell)
    gl = MB()
    rr = prof[-1][0] - 0.004
    ring = [gl.add_v((c.x + cs(2 * math.pi * k / seg) * rr * sxr, c.y + prof[-1][1] + 0.001,
                      c.z + sn(2 * math.pi * k / seg) * rr * szr)) for k in range(seg)]
    gl.add_f(list(reversed(ring)), 'trim_chrome')
    o.extend(gl)
    o.extend(mb_box((c.x + 0.02, c.y + 0.02, c.z - rr * szr + 0.004), (0.07, 0.02, 0.006), 'lamp_amber'))
    return o if sx > 0 else o.mirrored_x()


def door_handle(sx, bvh, y, z, style='pull'):
    x = side_x(bvh, y, z, 1) or 0.86
    o = MB()
    if style == 'chrome':
        o.extend(mb_box((x + 0.010, y, z), (0.012, 0.15, 0.016), 'trim_chrome', bevel=0.005))
        o.extend(mb_cyl((x - 0.004, y + 0.06, z), (x + 0.012, y + 0.06, z), 0.012, 'trim_chrome', seg=14))
        o.extend(mb_box((x + 0.002, y - 0.06, z), (0.01, 0.02, 0.014), 'trim_chrome', bevel=0.003))
    elif style == 'flap':
        # flush flap handle with a body-colour paddle in a dark recess (90s saloon)
        o.extend(mb_box((x - 0.002, y, z), (0.012, 0.15, 0.04), 'mesh_dark', bevel=0.006))
        o.extend(mb_box((x + 0.003, y + 0.006, z + 0.002), (0.008, 0.12, 0.028), 'trim_chrome', bevel=0.005))
    else:
        o.extend(mb_box((x + 0.004, y, z), (0.012, 0.12, 0.022), 'trim_black', bevel=0.005))
        o.extend(mb_box((x + 0.0, y + 0.004, z), (0.006, 0.14, 0.034), 'mesh_dark', bevel=0.004))
    return o if sx > 0 else o.mirrored_x()


def wipers(glass_bvh, arms):
    """Wiper arms resting on the glass: arms = [(x_pivot, y_pivot, x_tip, y_tip), ...]."""
    o = MB()
    for (x0, y0, x1, y1) in arms:
        n = 8
        pts = []
        for k in range(n + 1):
            t = k / n
            x, y = lerp(x0, x1, t), lerp(y0, y1, t)
            z = top_z(glass_bvh, x, y)
            if z is None:
                continue
            pts.append(Vector((x, y, z + 0.014)))
        if len(pts) < 5:
            continue
        for a, b in zip(pts, pts[1:]):
            o.extend(mb_cyl(a, b, 0.0055, 'trim_black', seg=6))
        o.extend(mb_box(tuple(pts[0]), (0.03, 0.03, 0.02), 'trim_black', bevel=0.006))
        # blade: a thin strip along the last two thirds
        for a, b in zip(pts[3:], pts[4:]):
            o.extend(mb_cyl(a - Vector((0, 0, 0.007)), b - Vector((0, 0, 0.007)), 0.004, 'rubber', seg=4))
    return o


def door_card(sx, y0, y1, x_in, z_belt, accent=True):
    """Inner trim of one door between y0 (rear) and y1 (front)."""
    o = MB()
    L_ = y1 - y0
    yc = (y0 + y1) / 2
    o.extend(mb_box((x_in, yc - L_ * 0.06, z_belt - 0.26), (0.07, L_ * 0.42, 0.05), 'interior_trim', bevel=0.02))
    o.extend(mb_box((x_in + 0.015, y1 - L_ * 0.22, z_belt - 0.17), (0.04, 0.11, 0.03), 'trim_chrome', bevel=0.008))
    o.extend(mb_box((x_in + 0.025, yc - L_ * 0.08, z_belt - 0.50), (0.035, L_ * 0.5, 0.15), 'carpet', bevel=0.02))
    o.extend(mb_box((x_in + 0.03, yc, z_belt - 0.42), (0.03, L_ * 0.78, 0.28), 'interior_main', bevel=0.02))
    if accent:
        o.extend(mb_box((x_in + 0.007, yc, z_belt - 0.09), (0.02, L_ * 0.82, 0.012), 'interior_accent'))
    o.extend(mb_box((x_in + 0.02, yc, z_belt - 0.03), (0.04, L_ * 0.9, 0.04), 'interior_trim', bevel=0.01))
    return o if sx > 0 else o.mirrored_x()


# ---------------------------------------------------------------- cabin
def steering_wheel(c, tilt_deg=-22, r=0.185):
    sw = MB()
    seg = 32
    tube = []
    for k in range(seg + 1):
        a = 2 * math.pi * k / seg
        ring = []
        for kk in range(8):
            b = 2 * math.pi * kk / 8
            rr = r + 0.016 * math.cos(b)
            ring.append(sw.add_v((math.cos(a) * rr, 0.016 * math.sin(b), math.sin(a) * rr)))
        tube.append(ring)
    for k in range(seg):
        for kk in range(8):
            k2 = (kk + 1) % 8
            sw.add_f((tube[k][kk], tube[k + 1][kk], tube[k + 1][k2], tube[k][k2]), 'interior_trim')
    sw.extend(mb_box((0, 0.01, 0), (0.12, 0.05, 0.1), 'interior_trim', bevel=0.02))
    sw.extend(mb_box((0, 0.0, r), (0.02, 0.034, 0.01), 'interior_accent'))
    for a in (0, math.pi, -math.pi / 2):
        sw.extend(mb_box((math.cos(a) * r * 0.55, 0.01, math.sin(a) * r * 0.55),
                         (r - 0.005 if a != -math.pi / 2 else 0.04, 0.02, 0.03 if a != -math.pi / 2 else r - 0.02),
                         'interior_trim'))
    c = Vector(c)
    return sw.transformed(Matrix.Translation(c) @ Matrix.Rotation(math.radians(tilt_deg), 4, 'X'))


def bucket(cx, cy, z=0.30, w=0.50, lean=20):
    """Deep sports bucket with tall bolsters and a harness slot (coupe)."""
    o = MB()
    o.extend(mb_box((cx, cy, z), (w * 0.6, 0.46, 0.09), 'interior_main', bevel=0.03))
    for s in (-1, 1):
        o.extend(mb_box((cx + s * w * 0.4, cy, z + 0.06), (w * 0.18, 0.48, 0.18), 'interior_main', bevel=0.04))
    back = MB()
    back.extend(mb_box((0, 0, 0.32), (w * 0.6, 0.09, 0.62), 'interior_main', bevel=0.03))
    for s in (-1, 1):
        back.extend(mb_box((s * w * 0.42, 0.04, 0.32), (w * 0.17, 0.17, 0.62), 'interior_main', bevel=0.045))
        back.extend(mb_box((s * 0.07, 0.045, 0.56), (0.035, 0.006, 0.07), 'mesh_dark'))
    back.extend(mb_box((0, 0.046, 0.30), (0.05, 0.004, 0.5), 'interior_accent'))
    o.extend(back.transformed(recline(cx, cy - 0.25, z + 0.01, lean)))
    o.extend(mb_box((cx, cy, z - 0.07), (w * 0.5, 0.40, 0.06), 'metal_dark'))
    return o


def interior(k):
    """Cabin from layout dict k (see the car specs). dz lifts the whole layout (tall cars)."""
    o = _interior(k)
    if k.get('grab'):
        import cc_offroad
        o.extend(cc_offroad.cabin_extras(k))
    return o.transformed(Matrix.Translation((0, 0, k['dz']))) if k.get('dz') else o


def _interior(k):
    o = MB()
    fl = k['floor']                                  # (y0, y1, z)
    o.extend(mb_box((0, (fl[0] + fl[1]) / 2, fl[2]), (1.56, fl[1] - fl[0], 0.02), 'carpet'))
    o.extend(mb_box((0, (fl[0] + fl[1]) / 2 + 0.1, fl[2] + 0.07), (0.24, fl[1] - fl[0] - 0.2, 0.14), 'carpet',
                    bevel=0.035))                    # transmission tunnel
    ys = k['seat_y']
    for sx in (1, -1):
        if k.get('buckets'):
            o.extend(bucket(0.36 * sx, ys, z=k.get('seat_z', 0.30), lean=k.get('lean', 20)))
        else:
            o.extend(seat(0.37 * sx, ys, lean=k.get('lean')))
    if k.get('rear_y') is not None:
        lean = k.get('rear_lean', 18)
        o.extend(seat(0.0, k['rear_y'], accent=False, rear=True, width=1.3, lean=lean))
        # rear centre armrest and headrests, on the backrest
        extra = mb_box((0.0, 0.06, 0.25), (0.12, 0.08, 0.3), 'interior_main', bevel=0.03)
        for x in (-0.42, 0.42):
            extra.extend(mb_box((x, 0.01, 0.635), (0.24, 0.08, 0.13), 'interior_main', bevel=0.035))
        o.extend(extra.transformed(recline(0.0, k['rear_y'] - 0.27, 0.38, lean)))
    # dashboard
    dy, dz = k['dash']                               # front face y and top z
    dash = MB()
    dash.extend(mb_box((0, dy + 0.18, dz - 0.10), (1.56, 0.36, 0.2), 'interior_main', bevel=0.06))
    dash.extend(mb_box((0, dy + 0.08, dz - 0.22), (1.46, 0.2, 0.14), 'interior_trim', bevel=0.04))
    dash.extend(mb_box((0, dy + 0.30, dz + 0.02), (1.46, 0.2, 0.06), 'interior_trim', bevel=0.02))
    dash.extend(mb_box((0, dy + 0.12, dz - 0.33), (0.26, 0.2, 0.30), 'interior_trim', bevel=0.03))
    # centre console: three round gauges (90s) or a screen
    if k.get('gauges'):
        for x in (-0.07, 0.0, 0.07):
            dash.extend(mb_lathe([(0.03, 0.0), (0.03, 0.012), (0.0, 0.012)], 'trim_gloss', seg=16, axis='y',
                                 center=(x, dy + 0.005, dz - 0.04)))
            dash.extend(mb_box((x, dy - 0.009, dz - 0.04), (0.004, 0.002, 0.024), 'interior_accent'))
    else:
        dash.extend(mb_box((0, dy + 0.02, dz - 0.02), (0.26, 0.02, 0.13), 'trim_gloss', bevel=0.01))
    for vx in (-0.62, -0.13, 0.13, 0.62):
        dash.extend(mb_box((vx, dy + 0.003, dz - 0.16), (0.12, 0.01, 0.04), 'interior_accent', bevel=0.006))
    sw = k['wheel']                                  # steering wheel centre (driver at +x, RHD)
    dash.extend(mb_box((sw[0], dy + 0.10, dz + 0.04), (0.36, 0.16, 0.08), 'interior_trim', bevel=0.03))
    dash.extend(mb_box((sw[0], dy + 0.025, dz + 0.005), (0.3, 0.01, 0.09), 'trim_gloss', bevel=0.01))
    o.extend(dash)
    o.extend(steering_wheel(sw))
    o.extend(mb_cyl(Vector(sw) + Vector((0, 0.03, 0)), (sw[0], dy + 0.16, dz - 0.14), 0.03, 'interior_trim', seg=10))
    # gear lever and handbrake
    gy = k['gear_y']
    o.extend(mb_cyl((0.0, gy, fl[2] + 0.13), (0.0, gy - 0.03, fl[2] + 0.28), 0.008, 'metal', seg=8))
    o.extend(mb_lathe([(0.0, 0.0), (0.025, 0.01), (0.026, 0.03), (0.0, 0.045)], 'interior_trim', seg=12,
                      axis='z', center=(0.0, gy - 0.03, fl[2] + 0.275)))
    o.extend(mb_box((0.0, gy - 0.26, fl[2] + 0.16), (0.04, 0.2, 0.04), 'interior_trim', bevel=0.012))
    # behind the seats: parcel shelf and boot floor, or a bulkhead for a two-seater
    if k.get('shelf'):
        sy0, sy1, sz = k['shelf']
        o.extend(mb_box((0, (sy0 + sy1) / 2, sz), (1.34, sy1 - sy0, 0.015), 'carpet'))
        for sx in (1, -1):
            o.extend(mb_lathe([(0.0, 0.0), (0.07, 0.0), (0.075, 0.012), (0.0, 0.016)], 'mesh_dark', seg=16,
                              axis='z', center=(0.42 * sx, (sy0 + sy1) / 2, sz + 0.008)))
    if k.get('bulkhead'):
        by, bz = k['bulkhead']
        o.extend(mb_box((0, by, (fl[2] + bz) / 2), (1.4, 0.03, bz - fl[2]), 'carpet'))
        if k.get('hoop'):
            # harness bar between the seats and the bulkhead
            o.extend(mb_cyl((-0.62, by + 0.045, bz + 0.02), (0.62, by + 0.045, bz + 0.02), 0.019, 'interior_accent', seg=12))
    if k.get('boot_floor'):
        by0, by1, bz = k['boot_floor']
        o.extend(mb_box((0, (by0 + by1) / 2, bz), (1.3, by1 - by0, 0.02), 'carpet'))
    # rear-view mirror under the header
    my, mz = k['rv_mirror']
    o.extend(mb_box((0, my, mz), (0.24, 0.03, 0.065), 'interior_trim', bevel=0.012))
    if k.get('rv_on_screen'):     # convertibles: the mirror hangs off the windscreen, not the roof
        o.extend(mb_cyl((0, my - 0.004, mz + 0.02), (0, my + 0.004, mz + 0.058), 0.008, 'interior_trim', seg=6))
    else:
        o.extend(mb_cyl((0, my - 0.02, mz + 0.02), (0, my - 0.1, mz + 0.09), 0.008, 'interior_trim', seg=6))
    return o


# ---------------------------------------------------------------- engine bay (longitudinal)
def v8(yf, yr):
    """A big carburetted V8: finned chrome rocker covers in a vee, a round chrome air cleaner on top,
    ignition leads, a belt drive with a six-blade fan and tubular headers."""
    o = MB()
    yc, L_ = (yf + yr) / 2, yf - yr
    o.extend(mb_box((0, yc, 0.44), (0.34, L_, 0.24), 'metal_dark', bevel=0.02))
    o.extend(mb_box((0, yc, 0.615), (0.20, L_ - 0.10, 0.10), 'metal', bevel=0.02))                 # intake manifold
    for sx in (1, -1):
        M = Matrix.Translation((0.185 * sx, yc, 0.575)) @ Matrix.Rotation(math.radians(38 * sx), 4, 'Y')
        o.extend(mb_box((0, 0, 0.0), (0.15, L_ - 0.03, 0.15), 'metal_dark', bevel=0.015).transformed(M))
        o.extend(mb_box((0, 0, 0.098), (0.125, L_ - 0.07, 0.055), 'trim_chrome', bevel=0.02).transformed(M))
        for q in range(7):
            o.extend(mb_box(((q - 3) * 0.014, 0, 0.128), (0.005, L_ - 0.16, 0.008), 'trim_chrome').transformed(M))
        for i in range(4):
            y = lerp(yf - 0.10, yr + 0.10, i / 3)
            # headers sweeping down and back to a collector, a lead from the distributor to each plug
            a, b, c = (0.30 * sx, y, 0.50), (0.39 * sx, y - 0.03, 0.44), (0.40 * sx, lerp(y, yr, 0.45), 0.36)
            o.extend(mb_cyl(a, b, 0.021, 'metal', seg=10))
            o.extend(mb_cyl(b, c, 0.021, 'metal', seg=10))
            o.extend(mb_cyl((0.02 * sx, yr + 0.05, 0.72), (0.20 * sx, y, 0.715), 0.0045, 'trim_red', seg=6))
        o.extend(mb_cyl((0.40 * sx, yc, 0.36), (0.36 * sx, yr - 0.05, 0.28), 0.036, 'metal', seg=12))
    # four-barrel carburettor under a round chrome air cleaner with a red element
    o.extend(mb_box((0, yc + 0.03, 0.685), (0.15, 0.17, 0.05), 'metal', bevel=0.01))
    c = (0.0, yc + 0.03, 0.0)
    o.extend(mb_lathe([(0.0, 0.712), (0.150, 0.712), (0.158, 0.718), (0.150, 0.724)], 'trim_chrome', seg=40, axis='z', center=c))
    o.extend(mb_lathe([(0.143, 0.722), (0.143, 0.748)], 'trim_red', seg=40, axis='z', center=c))
    o.extend(mb_lathe([(0.150, 0.747), (0.158, 0.753), (0.148, 0.762), (0.03, 0.768), (0.0, 0.768)], 'trim_chrome', seg=40, axis='z', center=c))
    o.extend(mb_lathe([(0.012, 0.766), (0.012, 0.778), (0.0, 0.780)], 'trim_chrome', seg=12, axis='z', center=c))
    o.extend(mb_cyl((0, yr + 0.05, 0.62), (0, yr + 0.05, 0.73), 0.042, 'plastic_black', seg=16))         # distributor
    # belt drive and fan
    for (x, z, r) in ((0.0, 0.40, 0.085), (0.0, 0.56, 0.07), (0.17, 0.60, 0.045), (-0.17, 0.58, 0.05)):
        o.extend(mb_cyl((x, yf + 0.02, z), (x, yf + 0.05, z), r, 'metal', seg=24))
    for q in range(6):
        a = 2 * math.pi * q / 6
        o.extend(mb_box((0, 0, 0.10), (0.06, 0.006, 0.13), 'metal').transformed(
            Matrix.Translation((0, yf + 0.085, 0.56)) @ Matrix.Rotation(a, 4, 'Y') @ Matrix.Rotation(0.5, 4, 'Z')))
    o.extend(mb_cyl((0, yf + 0.05, 0.56), (0, yf + 0.10, 0.56), 0.03, 'metal_dark', seg=14))
    o.extend(mb_cyl((0.08, yf - 0.02, 0.66), (0.24, yf + 0.20, 0.64), 0.024, 'hose', seg=12))           # top hose
    return o


def engine_bay(k):
    """Front-mid longitudinal engine. k: firewall y, radiator y, inner wing x, tower y, cylinders."""
    if k.get('style') == 'mid':
        import cc_mid
        return cc_mid.bay(k)
    o = MB()
    fw, rad, wx, ty = k['firewall'], k['radiator'], k['wing_x'], k['tower_y']
    top = k['top']                                    # strut-tower top z
    ln = rad - fw
    zt = top + 0.06                                   # firewall top, under the scuttle
    base = k.get('base', 0.37)
    o.extend(mb_box((0, fw, (base - 0.08 + zt) / 2), (1.46, 0.03, zt - (base - 0.08)), 'metal_dark'))
    o.extend(mb_box((0, fw + 0.05, top - 0.01), (1.4, 0.1, 0.04), 'mesh_dark'))     # scuttle grille
    for sx in (1, -1):
        wt = k.get('wing_top', top)
        o.extend(mb_box((wx * sx, (fw + rad) / 2, (base + wt) / 2), (0.03, ln, wt - base), 'metal_dark'))
        o.extend(mb_lathe([(0.0, top), (0.07, top), (0.075, top - 0.04), (0.1, top - 0.22)], 'metal_dark', seg=16,
                          axis='z', center=((wx - 0.06) * sx, ty, 0)))
        for q in range(3):
            a = 2 * math.pi * q / 3
            p = ((wx - 0.06) * sx + math.cos(a) * 0.045, ty + math.sin(a) * 0.045, top + 0.002)
            o.extend(mb_cyl(p, (p[0], p[1], p[2] + 0.02), 0.008, 'metal', seg=6))
    o.extend(mb_tube((-(wx - 0.06), ty, top + 0.03), ((wx - 0.06), ty, top + 0.03), 0.018, 0.014, 'interior_accent', seg=12))
    for sx in (1, -1):
        o.extend(mb_box(((wx - 0.06) * sx, ty, top + 0.02), (0.1, 0.1, 0.012), 'interior_accent', bevel=0.004))
    # radiator pack and fan
    rz = k.get('rad_z', 0.52)
    o.extend(mb_box((0, rad, rz), (1.3, 0.05, 0.36), 'metal_dark'))
    o.extend(mb_box((0, rad - 0.04, rz), (1.14, 0.035, 0.3), 'mesh_dark'))
    o.extend(mb_box((0, rad - 0.09, rz), (0.44, 0.06, 0.36), 'metal_dark', bevel=0.01))
    o.extend(mb_lathe([(0.0, 0.0), (0.16, 0.0), (0.16, 0.02)], 'plastic_black', seg=24, axis='y',
                      center=(0, rad - 0.125, rz)))
    eng = MB()
    walls = o
    o = eng
    # engine: block + head with one coil per cylinder, running fore-aft behind the front axle
    n = k['cyl']
    blk = k['block']                                  # (y_front, y_rear)
    yf, yr = blk
    yc = (yf + yr) / 2
    L_ = yf - yr
    if k.get('style') == 'v8':
        o.extend(v8(yf, yr))
        o.extend(mb_box((0.0, (yr + fw) / 2, 0.40), (0.26, abs(yr - fw) + 0.02, 0.24), 'metal_dark', bevel=0.03))
        o.extend(mb_box((0.50, fw + 0.20, 0.60), (0.18, 0.24, 0.18), 'battery', bevel=0.01))
        o.extend(mb_box((-0.50, fw + 0.18, 0.62), (0.13, 0.16, 0.13), 'coolant', bevel=0.02))
        walls.extend(o.transformed(Matrix.Translation((0, 0, k.get('dz', 0.0)))))
        return walls
    o.extend(mb_box((0.0, yc, 0.46), (0.30, L_, 0.28), 'metal', bevel=0.02))
    o.extend(mb_box((0.0, yc, 0.64), (0.26, L_ - 0.04, 0.09), 'metal_dark', bevel=0.02))
    o.extend(mb_box((0.0, yc, 0.705), (0.22, L_ - 0.08, 0.05), 'engine_cover', bevel=0.02))
    for i in range(n):
        y = lerp(yf - 0.08, yr + 0.08, i / max(1, n - 1))
        o.extend(mb_box((0.0, y, 0.74), (0.05, 0.07, 0.03), 'interior_accent', bevel=0.006))
        # intake runners up and over to a plenum on the left
        o.extend(mb_cyl((-0.13, y, 0.62), (-0.22, y, 0.70), 0.022, 'metal', seg=10))
        # exhaust manifold on the right
        o.extend(mb_cyl((0.15, y, 0.5), (0.24, y, 0.44), 0.02, 'metal_dark', seg=8))
    o.extend(mb_box((-0.24, yc, 0.72), (0.1, L_ - 0.1, 0.1), 'metal', bevel=0.03))          # plenum
    o.extend(mb_cyl((-0.24, yf - 0.02, 0.72), (-0.24, yf + 0.12, 0.70), 0.045, 'metal', seg=14))   # throttle body
    o.extend(mb_box((0.0, yf + 0.03, 0.47), (0.26, 0.04, 0.26), 'metal_dark', bevel=0.02))   # timing cover
    o.extend(mb_cyl((0.0, yf + 0.05, 0.40), (0.0, yf + 0.08, 0.40), 0.07, 'metal_dark', seg=20))  # crank pulley
    o.extend(mb_cyl((0.24, yc + 0.1, 0.44), (0.27, yr, 0.30), 0.03, 'metal_dark', seg=10))   # manifold collector
    if k.get('turbos'):
        for i, yt in enumerate(k['turbos']):
            o.extend(mb_lathe([(0.0, -0.045), (0.055, -0.045), (0.068, 0.0), (0.055, 0.045), (0.0, 0.045)], 'metal',
                              seg=16, axis='x', center=(0.30, yt, 0.50)))
            o.extend(mb_cyl((0.30, yt, 0.55), (0.30, yt + 0.06, 0.66), 0.03, 'hose', seg=10))
        # intercooler pipes from the turbos to a front-mounted cooler and back to the throttle
        o.extend(mb_cyl((0.30, k['turbos'][0] + 0.06, 0.64), (0.35, rad - 0.15, 0.40), 0.032, 'metal', seg=10))
        o.extend(mb_cyl((-0.35, rad - 0.15, 0.40), (-0.24, yf + 0.12, 0.70), 0.032, 'metal', seg=10))
    o.extend(mb_box((0.0, (yr + fw) / 2, 0.40), (0.24, abs(yr - fw) + 0.02, 0.22), 'metal_dark', bevel=0.03))  # bellhousing
    # air box, battery, washer and coolant
    ab = k.get('airbox', (-0.46, rad - 0.28))
    o.extend(mb_box((ab[0], ab[1], 0.66), (0.24, 0.28, 0.16), 'plastic_black', bevel=0.03))
    o.extend(mb_cyl((ab[0] + 0.1, ab[1] - 0.1, 0.66), (-0.24, yf + 0.14, 0.70), 0.035, 'hose', seg=12))
    bt = k.get('battery', (0.46, fw + 0.18))
    o.extend(mb_box((bt[0], bt[1], 0.62), (0.18, 0.24, 0.18), 'battery', bevel=0.01))
    o.extend(mb_box((bt[0], bt[1], 0.715), (0.18, 0.24, 0.012), 'interior_accent'))
    o.extend(mb_box((-0.47, fw + 0.16, 0.66), (0.12, 0.16, 0.14), 'coolant', bevel=0.02))
    o.extend(mb_cyl((-0.47, fw + 0.16, 0.73), (-0.47, fw + 0.16, 0.75), 0.025, 'plastic_black', seg=10))
    o.extend(mb_cyl((0.06, yc, 0.73), (0.06, yc, 0.75), 0.022, 'coolant', seg=10))          # oil filler
    walls.extend(eng.transformed(Matrix.Translation((0, 0, k.get('dz', 0.0)))))
    return walls


# ---------------------------------------------------------------- underside (rear-wheel drive)
def underside(k):
    if k.get('style') == '4x4':
        import cc_offroad
        return cc_offroad.chassis(k, B)
    o = MB()
    yf, yr = B.WHEELBASE_F, B.WHEELBASE_R
    z0 = k.get('floor_z', 0.17)
    sil_y = k['silencer_y']
    mid = k.get('mid')
    if mid:
        import cc_mid
        cc_mid.drivetrain(o, B, k)
    else:
        # twin exhaust runs from the manifold collector to a transverse silencer behind the rear axle
        for sx in (1, -1):
            x = 0.1 * sx
            path = [(0.24 if sx > 0 else 0.2, k['collector_y'], 0.30), (x, k['collector_y'] - 0.3, z0 - 0.01),
                    (x, yr + 0.55, z0 - 0.01), (x + 0.05 * sx, yr + 0.15, z0 + 0.06), (0.25 * sx, sil_y + 0.2, 0.25)]
            for a, b in zip(path, path[1:]):
                o.extend(mb_cyl(a, b, 0.028, 'metal', seg=12))
            o.extend(mb_lathe([(0.0, -0.13), (0.07, -0.13), (0.075, 0.13), (0.0, 0.13)], 'metal', seg=14, axis='y',
                              center=(x, (yf + yr) / 2 - 0.3, z0 - 0.005)))       # resonators
    o.extend(mb_lathe([(0.0, -0.36), (0.11, -0.36), (0.12, -0.33), (0.12, 0.33), (0.11, 0.36), (0.0, 0.36)],
                      'metal_dark', seg=18, axis='x', center=(0.0, sil_y, 0.27)))
    # gearbox, driveshaft and differential
    gy = k['gearbox_y']
    if not mid:
        o.extend(mb_box((0.0, gy, 0.30), (0.22, 0.5, 0.2), 'metal_dark', bevel=0.04))
        o.extend(mb_cyl((0.0, gy - 0.25, 0.27), (0.0, yr + 0.18, 0.29), 0.035, 'metal', seg=12))
    o.extend(mb_lathe([(0.0, -0.12), (0.12, -0.1), (0.13, 0.0), (0.12, 0.1), (0.0, 0.12)], 'metal_dark', seg=18,
                      axis='y', center=(0.0, yr, 0.31)))
    for sx in (1, -1):
        o.extend(mb_cyl((0.1 * sx, yr, 0.31), ((B.TRACK_X - 0.12) * sx, yr, B.AXLE_Z), 0.022, 'metal', seg=10))
        o.extend(mb_cyl((0.25 * sx, yf, 0.28), ((B.TRACK_X - 0.12) * sx, yf, B.AXLE_Z), 0.016, 'metal_dark', seg=10))
    o.extend(mb_box((0.0, yr, 0.24), (1.1, 0.14, 0.06), 'metal_dark'))                  # rear subframe
    o.extend(mb_box((0.0, yf, 0.21), (1.1, 0.12, 0.05), 'metal_dark'))                  # front subframe
    # heat shield and tunnel
    if not mid:
        o.extend(mb_box((0.0, (gy + yr) / 2, z0 + 0.01), (0.28, gy - yr - 0.6, 0.02), 'metal'))
        # fuel tank ahead of the rear axle
        o.extend(mb_box((0.0, yr + 0.55, z0 + 0.06), (0.9, 0.38, 0.08), 'plastic_black', bevel=0.025))
    # suspension at each corner: wishbones, coil-overs
    for sx in (1, -1):
        for (ya, top_z) in ((yf, k.get('front_top', 0.78)), (yr, k.get('rear_top', 0.66))):
            o.extend(mb_box(((B.TRACK_X - 0.3) * sx, ya + 0.05, 0.2), (0.34, 0.06, 0.03), 'metal_dark'))
            o.extend(mb_box(((B.TRACK_X - 0.34) * sx, ya - 0.05, 0.5), (0.26, 0.05, 0.03), 'metal_dark'))
            o.extend(coil(((B.TRACK_X - 0.2) * sx, ya - 0.06, 0.36), 0.05, top_z - 0.44, 5, 0.007))
            o.extend(mb_cyl(((B.TRACK_X - 0.2) * sx, ya - 0.06, 0.3), ((B.TRACK_X - 0.2) * sx, ya - 0.06, top_z),
                            0.02, 'metal_dark', seg=10))
        o.extend(mb_box((0.5 * sx, (yf + yr) / 2, z0 + 0.005), (0.08, yf - yr - 1.0, 0.04), 'under'))   # sill rails
    for y in (0.5, -0.3):
        o.extend(mb_box((0, y, z0 + 0.005), (1.3, 0.06, 0.02), 'under'))
    o.extend(mb_tube((0.3, k['tow_y'], 0.26), (0.3, k['tow_y'] + 0.03, 0.26), 0.02, 0.012, 'metal', seg=10))
    return o


# ---------------------------------------------------------------- lamps
def _lamp_frame(bm):
    from mathutils import Vector as V
    bm.normal_update()
    cen, nrm = V(), V()
    for f in bm.faces:
        cen += f.calc_center_median()
        nrm += f.normal
    cen /= max(1, len(bm.faces))
    nrm.normalize()
    xs = [abs(v.co.x) for v in bm.verts]
    zs = [v.co.z for v in bm.verts]
    return cen, nrm, min(xs), max(xs), min(zs), max(zs)


def _surface_point(bm, x, z, nrm):
    """Point on the lamp lens nearest (x, z), along its mean normal."""
    from mathutils.bvhtree import BVHTree
    t = BVHTree.FromBMesh(bm)
    o = Vector((x, 0, z)) + nrm * 5.0
    o.y = 5.0 if nrm.y > 0 else -5.0
    hit = t.ray_cast(Vector((x, o.y, z)), Vector((0, -1 if nrm.y > 0 else 1, 0)))
    return hit[0], (hit[1] if hit[1] is not None else nrm)


def _projector(p, n, r, depth=0.035):
    from cc_details import _align_y
    o = MB()
    q = p - n * depth
    o.extend(mb_cyl(q - n * 0.02, q, r, 'trim_chrome', seg=20, r1=r * 0.88))
    o.extend(mb_lathe([(r * 0.76, 0.0), (r * 0.58, r * 0.25), (0.0, r * 0.36)], 'lens_clear', seg=16, axis='y',
                      center=(0, 0, 0)).transformed(Matrix.Translation(q) @ _align_y(n)))
    o.extend(mb_lathe([(r * 0.5, -0.004), (0.0, -0.004)], 'lamp_led', seg=14, axis='y',
                      center=(0, 0, 0)).transformed(Matrix.Translation(q) @ _align_y(n)))
    return o


def headlight(bm, sx, style):
    from cc_details import bm_faces_mb, recess
    o = MB()
    o.extend(bm_faces_mb(bm, 'lens_clear', offset=0.0005))
    o.extend(recess(bm, 0.055, 'trim_black', 'trim_black'))
    cen, nrm, x0, x1, z0, z1 = _lamp_frame(bm)
    zc = (z0 + z1) / 2
    # amber indicator where the lamp wraps round the corner
    o.extend(bm_faces_mb(bm, 'lamp_amber', offset=-0.008, filt=lambda f: abs(f.normal.x) > 0.62))
    if style == 'triple':
        # three small projectors in a chrome reflector strip, a thin DRL along the bottom edge
        o.extend(bm_faces_mb(bm, 'trim_chrome', offset=-0.04, filt=lambda f: abs(f.normal.x) <= 0.62))
        o.extend(bm_faces_mb(bm, 'lamp_sig', offset=-0.01,
                             filt=lambda f: z0 + 0.006 < f.calc_center_median().z < z0 + 0.018 and abs(f.normal.x) <= 0.62))
        for t in (0.14, 0.40, 0.66):
            x = lerp(x0, x1, t) + 0.02
            p, n = _surface_point(bm, x * sx, zc + 0.006, nrm)
            if p is not None:
                o.extend(_projector(p, Vector(n), 0.026))
    else:
        # oval: one big projector ringed by an LED halo
        x = lerp(x0, x1, 0.42)
        p, n = _surface_point(bm, x * sx, zc, nrm)
        if p is not None:
            n = Vector(n)
            o.extend(_projector(p, n, 0.036, depth=0.03))
            from cc_details import _align_y
            ring = MB()
            seg = 28
            a_ = [ring.add_v((math.cos(2 * math.pi * i / seg) * 0.05, 0, math.sin(2 * math.pi * i / seg) * 0.05)) for i in range(seg)]
            b_ = [ring.add_v((math.cos(2 * math.pi * i / seg) * 0.043, 0, math.sin(2 * math.pi * i / seg) * 0.043)) for i in range(seg)]
            for i in range(seg):
                i2 = (i + 1) % seg
                ring.add_f((a_[i], a_[i2], b_[i2], b_[i]), 'lamp_sig')
            o.extend(ring.transformed(Matrix.Translation(p - n * 0.02) @ _align_y(n)))
        o.extend(bm_faces_mb(bm, 'trim_black', offset=-0.045, filt=lambda f: abs(f.normal.x) <= 0.62))
    return o


def taillight(bm, sx, style):
    from cc_details import bm_faces_mb, recess
    o = MB()
    o.extend(bm_faces_mb(bm, 'lens_red', offset=0.0005))
    o.extend(recess(bm, 0.04, 'trim_black', 'trim_black', shrink=0.65, inset=0.003))
    cen, nrm, x0, x1, z0, z1 = _lamp_frame(bm)
    zc = (z0 + z1) / 2
    if style == 'bar':
        # ribbed red bar with a clear reverse lamp and amber indicator band, 90s style
        o.extend(bm_faces_mb(bm, 'lamp_red', offset=-0.012, filt=lambda f: f.calc_center_median().z > zc))
        o.extend(bm_faces_mb(bm, 'lamp_amber', offset=-0.014,
                             filt=lambda f: f.calc_center_median().z <= zc and abs(f.calc_center_median().x) > lerp(x0, x1, 0.55)))
        o.extend(bm_faces_mb(bm, 'lamp_chrome', offset=-0.016,
                             filt=lambda f: f.calc_center_median().z <= zc and abs(f.calc_center_median().x) <= lerp(x0, x1, 0.55)))
        o.extend(bm_faces_mb(bm, 'lamp_sig_red', offset=-0.008,
                             filt=lambda f: z1 - 0.022 < f.calc_center_median().z < z1 - 0.008))
        for k in range(1, 5):
            z = lerp(z0, z1, k / 5)
            o.extend(bm_faces_mb(bm, 'trim_black', offset=-0.004,
                                 filt=lambda f, z=z: abs(f.calc_center_median().z - z) < 0.004))
    else:
        # twin round lamps per side on a dark panel
        o.extend(bm_faces_mb(bm, 'trim_black', offset=-0.018))
        for t in (0.3, 0.72):
            x = lerp(x0, x1, t)
            p, n = _surface_point(bm, x * sx, zc, nrm)
            if p is None:
                continue
            n = Vector(n)
            from cc_details import _align_y
            r = min(0.042, (z1 - z0) * 0.42)
            o.extend(mb_lathe([(r, -0.012), (r, 0.0), (r * 0.82, 0.003), (r * 0.3, 0.004), (0.0, 0.004)], 'lamp_red',
                              seg=24, axis='y', center=(0, 0, 0)).transformed(Matrix.Translation(p - n * 0.008) @ _align_y(n)))
            o.extend(mb_lathe([(r + 0.006, -0.012), (r + 0.006, 0.001), (r, 0.001)], 'trim_chrome', seg=24, axis='y',
                              center=(0, 0, 0)).transformed(Matrix.Translation(p - n * 0.008) @ _align_y(n)))
            o.extend(mb_lathe([(r * 0.97, 0.0046), (r * 0.78, 0.0046)], 'lamp_sig_red', seg=24, axis='y',
                              center=(0, 0, 0)).transformed(Matrix.Translation(p - n * 0.008) @ _align_y(n)))
    return o

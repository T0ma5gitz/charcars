"""The off-roader's hardware: ladder chassis, live axles, cabin fittings and the bits its parts share.

The live axles are an object of their own (LiveAxles): they stay with the wheels when the body is
lifted on its springs, where everything in Underside goes up with it."""
import math
from mathutils import Vector, Matrix
from cc_lib import MB, mb_box, mb_cyl, mb_lathe, lerp
from cc_details import coil


def tube(pts, r, mat, seg=14, ball=True):
    """A bent tube through pts, with round joints."""
    o = MB()
    P = [Vector(p) for p in pts]
    for a, b in zip(P, P[1:]):
        o.extend(mb_cyl(a, b, r, mat, seg=seg))
    if ball:
        for p in P[1:-1]:
            o.extend(mb_lathe([(0.0, -r)] + [(math.cos(q) * r, math.sin(q) * r) for q in (-1.1, -0.7, -0.3, 0.1, 0.5, 0.9, 1.25)] + [(0.0, r)],
                              mat, seg=seg, axis='z', center=tuple(p)))
    return o


def chassis(k, B):
    """Ladder frame, gearbox and transfer box, prop shafts' upper ends, tank and exhaust."""
    o = MB()
    yf, yr = B.WHEELBASE_F, B.WHEELBASE_R
    z = 0.445
    for sx in (1, -1):
        o.extend(mb_box((0.43 * sx, 0.0, z), (0.075, 3.30, 0.10), 'metal_dark', bevel=0.010))
        for y in (0.45, 0.0, -0.40):                       # outriggers to the sills
            o.extend(mb_box((0.60 * sx, y, z + 0.005), (0.30, 0.06, 0.055), 'under'))
        for y in (yf, yr):                                 # spring towers
            o.extend(mb_cyl((0.43 * sx, y, 0.50), (0.43 * sx, y, 0.72), 0.085, 'metal_dark', seg=18))
        # dampers
        for y, d in ((yf, 0.13), (yr, -0.13)):
            o.extend(mb_cyl((0.53 * sx, y + d, 0.44), (0.50 * sx, y + d * 0.7, 0.72), 0.026, 'interior_accent', seg=12))
    for y in (1.60, 0.62, -0.62, -1.62):
        o.extend(mb_box((0, y, z), (0.86, 0.07, 0.07), 'metal_dark', bevel=0.008))
    o.extend(mb_box((0.0, 0.50, 0.50), (0.24, 0.60, 0.20), 'metal', bevel=0.04))
    o.extend(mb_box((0.08, 0.02, 0.46), (0.36, 0.30, 0.18), 'metal', bevel=0.04))                # transfer box
    o.extend(mb_box((0.0, 0.10, 0.355), (0.62, 0.62, 0.012), 'metal'))                           # its guard
    o.extend(mb_box((-0.02, -0.92, 0.50), (0.70, 0.36, 0.13), 'plastic_black', bevel=0.03))
    # exhaust along the left rail to a silencer ahead of the rear axle, then up and over it
    o.extend(tube([(-0.26, 0.95, 0.52), (-0.30, 0.40, 0.415), (-0.30, -0.36, 0.415)], 0.028, 'metal', seg=12))
    o.extend(mb_lathe([(0.0, -0.20), (0.065, -0.20), (0.072, -0.17), (0.072, 0.17), (0.065, 0.20), (0.0, 0.20)], 'metal', seg=18,
                      axis='y', center=(-0.30, -0.52, 0.415)))
    o.extend(tube([(-0.30, -0.72, 0.42), (-0.30, -0.98, 0.58), (-0.30, -1.34, 0.58), (-0.30, -1.56, 0.50)], 0.026, 'metal', seg=12))
    for sx in (1, -1):
        o.extend(mb_box((0.43 * sx, k['tow_y'], 0.50), (0.03, 0.05, 0.05), 'trim_red', bevel=0.008))
    return o


def live_axles(B):
    o = MB()
    yf, yr, z = B.WHEELBASE_F, B.WHEELBASE_R, B.AXLE_Z
    xe = B.TRACK_X - 0.115
    for y, dx, s in ((yf, 0.17, 1), (yr, 0.10, -1)):
        o.extend(mb_cyl((-xe, y, z), (xe, y, z), 0.040, 'metal_dark', seg=16))
        o.extend(mb_lathe([(0.0, -0.115), (0.075, -0.105), (0.120, -0.055), (0.132, 0.0), (0.120, 0.055), (0.075, 0.105), (0.0, 0.115)],
                          'metal_dark', seg=26, axis='y', center=(dx, y, z)))
        o.extend(mb_lathe([(0.0, 0.0), (0.095, 0.0), (0.102, 0.010 * s), (0.060, 0.030 * s), (0.0, 0.034 * s)][::1 if s > 0 else -1], 'trim_red', seg=24, axis='y',
                          center=(dx, y + 0.098 * s, z)))
        # prop shaft to the transfer box
        o.extend(mb_cyl((dx, y - 0.10 * s, z), (0.09, 0.02 + 0.16 * s, 0.455), 0.026, 'metal', seg=12))
        for sx in (1, -1):
            o.extend(mb_cyl(((xe - 0.03) * sx, y, z), (xe * sx, y, z), 0.085, 'metal_dark', seg=18))
            o.extend(mb_box((0.43 * sx, y - 0.24 * s, z + 0.005), (0.04, 0.46, 0.05), 'metal_dark', bevel=0.012))     # radius arms
    # track rod, drag link and a yellow steering damper
    o.extend(mb_cyl((-xe + 0.04, yf + 0.15, z - 0.02), (xe - 0.04, yf + 0.15, z - 0.02), 0.014, 'metal', seg=10))
    o.extend(mb_cyl((-0.42, yf + 0.18, z + 0.03), (-0.08, yf + 0.18, z + 0.03), 0.024, 'interior_accent', seg=12))
    return o


def springs(B):
    """The coils and dampers, drawn from their seats on the axles (z = 0): the app stretches them as the body lifts."""
    o = MB()
    for y, s in ((B.WHEELBASE_F, 1), (B.WHEELBASE_R, -1)):
        for sx in (1, -1):
            o.extend(coil((0.43 * sx, y, 0.0), 0.058, 0.20, 5, 0.0095))
            o.extend(mb_cyl((0.43 * sx, y - 0.10 * s, 0.0), (0.43 * sx, y - 0.10 * s, 0.20), 0.024, 'interior_accent', seg=14))
    return o


def cabin_extras(k):
    """A grab bar across the dash and a second, short gear lever."""
    o = MB()
    dy, dz = k['dash']
    o.extend(tube([(-0.62, dy + 0.02, dz - 0.03), (-0.60, dy - 0.05, dz), (-0.22, dy - 0.05, dz), (-0.20, dy + 0.02, dz - 0.03)], 0.013, 'interior_accent', seg=10))
    gy, fz = k['gear_y'], k['floor'][2]
    o.extend(mb_cyl((-0.07, gy - 0.06, fz + 0.13), (-0.07, gy - 0.10, fz + 0.22), 0.007, 'metal', seg=8))
    o.extend(mb_lathe([(0.0, 0.0), (0.020, 0.008), (0.021, 0.024), (0.0, 0.036)], 'trim_red', seg=12, axis='z', center=(-0.07, gy - 0.10, fz + 0.215)))
    return o


# ================================================================ hardware the Badger's parts share
def front(mb):
    """A beam swept with the tail's tools, turned round to face forwards."""
    from cc_rear import closed
    return closed(mb.transformed(Matrix.Diagonal((1, -1, 1, 1))))


def fbeam(y, half, r, back, sec, mat, **kw):
    """A straight bumper beam with rounded ends across the nose, its face at y; sec in (out, up)."""
    import cc_rear as RR
    p = RR.straight(-y, half, r, back)
    return front(RR.Tail.beam(None, p, sec, mat=mat, **kw))


def plan_block(pts, z0, z1, mat, bevel=0.0):
    """A folded steel box: its plan (x, y) for the right-hand side, mirrored, between z0 and z1."""
    from cc_rear import closed
    from cc_lib import mb_extrude_poly
    poly = list(pts) + [(-x, y) for x, y in reversed(pts)]
    return closed(mb_extrude_poly(poly, z0, z1, mat, plane='xy', at=0.0))


def shackle(x, y, z, front_=True, r=0.030, mat='trim_red'):
    """A bow shackle hanging from a welded eye."""
    d = 1 if front_ else -1
    o = mb_box((x, y + 0.020 * d, z), (0.020, 0.060, 0.050), 'metal_dark', bevel=0.004)
    pts = [(x + math.cos(a) * r, y + 0.040 * d, z - 0.030 + math.sin(a) * r * 1.25) for a in [math.pi * (0.25 + 1.5 * k / 10) + math.pi / 2 for k in range(11)]]
    o.extend(tube(pts, 0.0085, mat, seg=8))
    o.extend(mb_cyl((x - 0.030, y + 0.040 * d, z), (x + 0.030, y + 0.040 * d, z), 0.008, 'metal', seg=10))
    return o


def hook(x, y, z, d=1, mat='trim_red'):
    """A winch hook on its fairlead."""
    o = tube([(x, y, z), (x, y + 0.030 * d, z), (x + 0.014, y + 0.052 * d, z - 0.012), (x + 0.006, y + 0.062 * d, z - 0.040), (x - 0.020, y + 0.052 * d, z - 0.044),
              (x - 0.024, y + 0.044 * d, z - 0.022)], 0.0085, mat, seg=8)
    return o


def winch(y, z, w=0.40, r=0.045):
    """Electric winch: rope drum between a motor and a gearbox."""
    o = MB()
    n = 12
    for k in range(n):
        x = lerp(-w * 0.24, w * 0.24, (k + 0.5) / n)
        o.extend(mb_lathe([(0.0, -w * 0.021), (r * 0.76, -w * 0.021), (r * 0.86, 0.0), (r * 0.76, w * 0.021), (0.0, w * 0.021)], 'trim_red', seg=16, axis='x', center=(x, y, z)))
    for sx, l, m in ((1, 0.27, 'trim_gloss'), (-1, 0.25, 'metal_dark')):
        x0, x1 = sx * w * 0.25, sx * (w * 0.25 + w * l)
        o.extend(mb_cyl((x0, y, z), (x1, y, z), r, m, seg=22))
        o.extend(mb_cyl((x0, y, z), (x0 + sx * 0.008, y, z), r * 1.12, 'metal', seg=22))
    o.extend(mb_box((0.0, y - 0.004, z + r * 0.98), (w * 0.52, r * 0.7, 0.010), 'metal_dark', bevel=0.003))
    return o


def spot(x, y, z, r=0.085, face='lens_yellow', cover=None, d=1, mat='trim_black'):
    """A big round driving lamp on a stalk-free can, facing d (+1 forwards)."""
    rev = 1 if d > 0 else -1
    P = [(0.0, -0.075), (r * 0.55, -0.070), (r * 0.92, -0.030), (r, 0.0), (r, 0.014), (r - 0.007, 0.018)]
    o = mb_lathe([(a, b * d) for a, b in P][::rev], mat, seg=30, axis='y', center=(x, y, z))
    o.extend(mb_lathe([(0.0, 0.004 * d), (r - 0.008, 0.010 * d)][::rev], 'lamp_led', seg=28, axis='y', center=(x, y, z)))
    o.extend(mb_lathe([(r - 0.006, 0.016 * d), (r * 0.6, 0.026 * d), (0.0, 0.030 * d)][::rev], face, seg=28, axis='y', center=(x, y, z)))
    if cover:
        o.extend(mb_box((x, y + 0.031 * d, z), (r * 1.7, 0.004, 0.012), cover))
        o.extend(mb_box((x, y + 0.031 * d, z), (0.012, 0.004, r * 1.7), cover))
    return o


def tread(cx, cy, w, l, z, mat='metal', pitch=0.042, t=0.006, plane='xy', base=True):
    """Chequer plate: a sheet with raised lozenges, lying flat (xy) or standing (xz facing +y at y = z, yz facing +x)."""
    o = MB()
    if base:
        o.extend(mb_box((0, 0, 0), (w, l, t), mat, bevel=min(0.002, t * 0.3)))
    nx, ny = max(1, int((w - 0.012) / pitch)), max(1, int((l - 0.012) / pitch))
    for i in range(nx):
        for j in range(ny):
            x, y = (i + 0.5 - nx / 2) * pitch, (j + 0.5 - ny / 2) * pitch
            a = math.radians(45 if (i + j) % 2 else -45)
            c, s = math.cos(a), math.sin(a)
            L_, W_ = pitch * 0.40, pitch * 0.12
            b = [o.add_v((x + u * c - v * s, y + u * s + v * c, t / 2 - 0.0005)) for u, v in ((-L_, 0), (0, -W_), (L_, 0), (0, W_))]
            top = [o.add_v((x + u * c - v * s, y + u * s + v * c, t / 2 + 0.0030)) for u, v in ((-L_ * .7, 0), (0, -W_ * .6), (L_ * .7, 0), (0, W_ * .6))]
            o.add_f(tuple(top), mat)
            for k in range(4):
                q = (k + 1) % 4
                o.add_f((b[k], b[q], top[q], top[k]), mat)
    if plane == 'xy':
        return o.transformed(Matrix.Translation((cx, cy, z)))
    if plane == 'xz':       # local z -> +y (d=+1 forwards), local y -> world z
        return o.transformed(Matrix.Translation((cx, z, cy)) @ Matrix(((-1, 0, 0, 0), (0, 0, 1, 0), (0, 1, 0, 0), (0, 0, 0, 1))))
    return o.transformed(Matrix.Translation((z, cx, cy)) @ Matrix(((0, 0, 1, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1))))


def jerrycan(mat='canvas'):
    """A 20 litre can, 0.34 wide (x), 0.15 deep (y), standing on z = 0, its pressed face towards -y."""
    import cc_shape as S
    from cc_lib import mb_extrude_poly
    from cc_rear import closed
    body = S.rounded_poly([(-0.170, 0.0), (0.170, 0.0), (0.170, 0.355), (0.105, 0.420), (-0.170, 0.420)], 0.030, 4)
    o = closed(mb_extrude_poly(body, -0.068, 0.068, mat, plane='xz', at=0.0))
    inner = S.shrink_poly(body, 0.014)
    o.extend(closed(mb_extrude_poly(inner, -0.077, 0.077, mat, plane='xz', at=0.0)))
    for sy in (1, -1):
        for a in (1, -1):
            p, q = Vector((-0.115, 0.0775 * sy, 0.19 - 0.105 * a)), Vector((0.115, 0.0775 * sy, 0.19 + 0.105 * a))
            o.extend(mb_cyl(p, q, 0.009, mat, seg=8))
    for y in (-0.040, 0.0, 0.040):
        o.extend(tube([(-0.100, y, 0.418), (-0.095, y, 0.455), (0.040, y, 0.455), (0.050, y, 0.418)], 0.0085, mat, seg=8))
    o.extend(mb_cyl((0.137, 0, 0.375), (0.168, 0, 0.412), 0.028, 'metal_dark', seg=14))
    return o


def shovel(L_=0.98):
    """Along +x from the grip to the blade tip, flat on z = 0."""
    from cc_lib import mb_extrude_poly
    from cc_rear import closed
    a = L_ - 0.27
    o = mb_cyl((0.06, 0, 0), (a + 0.02, 0, 0), 0.0135, 'wood', seg=12)
    o.extend(mb_cyl((0.012, -0.055, 0), (0.012, 0.055, 0), 0.0125, 'wood', seg=10))
    o.extend(tube([(0.012, -0.050, 0), (0.070, 0, 0), (0.012, 0.050, 0)], 0.008, 'metal_dark', seg=8))
    bl = [(a, -0.020), (a + 0.030, -0.095), (a + 0.19, -0.092), (a + 0.250, -0.040), (a + 0.270, 0.0), (a + 0.250, 0.040), (a + 0.19, 0.092), (a + 0.030, 0.095), (a, 0.020)]
    o.extend(closed(mb_extrude_poly(bl, -0.004, 0.004, 'metal_dark', plane='xy', at=0.0)))
    o.extend(mb_cyl((a - 0.06, 0, 0), (a + 0.10, 0, 0.004), 0.018, 'metal_dark', seg=12, r1=0.008))
    return o


def axe(L_=0.82):
    from cc_lib import mb_extrude_poly
    from cc_rear import closed
    o = mb_box((L_ / 2, 0, 0), (L_, 0.034, 0.022), 'wood', bevel=0.008)
    hd = [(L_ - 0.075, -0.030), (L_ - 0.015, -0.030), (L_ - 0.010, 0.060), (L_ + 0.020, 0.135), (L_ - 0.110, 0.135), (L_ - 0.080, 0.060)]
    o.extend(closed(mb_extrude_poly(hd, -0.012, 0.012, 'trim_red', plane='xy', at=0.0)))
    o.extend(closed(mb_extrude_poly([(L_ - 0.110, 0.134), (L_ + 0.020, 0.134), (L_ + 0.028, 0.160), (L_ - 0.118, 0.160)], -0.006, 0.006, 'metal', plane='xy', at=0.0)))
    return o


def case(w, l, h, mat='metal'):
    """A ribbed aluminium case standing on z = 0."""
    o = mb_box((0, 0, h / 2), (w, l, h), mat, bevel=0.010)
    for k in range(5):
        y = (k - 2) * l / 5.6
        o.extend(mb_box((0, y, h / 2), (w + 0.008, l * 0.055, h + 0.008), mat, bevel=0.003))
    for k in range(3):
        x = (k - 1) * w / 3.2
        o.extend(mb_box((x, 0, h / 2 - 0.004), (w * 0.045, l + 0.008, h * 0.96), mat, bevel=0.003))
    o.extend(mb_box((0, 0, h * 0.80), (w + 0.010, l + 0.010, 0.006), 'trim_black'))
    for sx in (1, -1):
        for sy in (1, -1):
            o.extend(mb_box((sx * w * 0.24, sy * (l / 2 + 0.007), h * 0.78), (0.030, 0.012, 0.050), 'trim_satin', bevel=0.003))
    return o


def roll_bag(l, r, mat='canvas'):
    """A canvas roll along x with two straps, resting on z = 0."""
    P = [(0.0, -l / 2), (r * 0.80, -l / 2), (r, -l / 2 + r * 0.25), (r * 1.01, 0.0), (r, l / 2 - r * 0.25), (r * 0.80, l / 2), (0.0, l / 2)]
    o = mb_lathe(P, mat, seg=22, axis='x', center=(0, 0, r))
    for sx in (1, -1):
        o.extend(mb_lathe([(r * 0.9, -0.018), (r + 0.005, -0.018), (r + 0.005, 0.018), (r * 0.9, 0.018)], 'trim_black', seg=22, axis='x', center=(sx * l * 0.28, 0, r)))
    return o


def wheel_at(x, y, z, r=0.38, w=0.225, back=True, tread_='mud', face='out', fn=None):
    """A real spare wheel standing on the tailgate, its outer face to the rear ('up': lying flat)."""
    import cc_wheels as WH
    m = WH.tyre(dict(r=r, w=w, tread=tread_, shoulder=0.014))
    m.extend((fn or WH.al_wagon)())
    if face == 'up':
        M = Matrix.Translation((x, y, z)) @ Matrix.Rotation(-math.pi / 2, 4, 'Y')
    else:
        M = Matrix.Translation((x, y, z)) @ Matrix.Rotation(-math.pi / 2, 4, 'Z')
    return m.transformed(M)


def letters(text, w, h, depth, mat):
    """Bold raised letters centred on the origin in (x, z), standing out along +y, read from the front."""
    import bpy
    cu = bpy.data.curves.new('txt', 'FONT')
    cu.body = text
    cu.align_x, cu.align_y = 'CENTER', 'CENTER'
    cu.offset = 0.028
    cu.extrude = 0.5
    cu.resolution_u = 3
    ob = bpy.data.objects.new('txt', cu)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    vs = [v.co.copy() for v in me.vertices]
    x0, x1 = min(v.x for v in vs), max(v.x for v in vs)
    y0, y1 = min(v.y for v in vs), max(v.y for v in vs)
    o = MB()
    for v in vs:
        # seen from the front the car's +x is on the left
        o.add_v((-((v.x - x0) / (x1 - x0) - 0.5) * w, (v.z / 1.0 + 0.5) * depth, ((v.y - y0) / (y1 - y0) - 0.5) * h))
    for p in me.polygons:
        o.add_f(tuple(p.vertices), mat)
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(me)
    bpy.data.curves.remove(cu)
    return o

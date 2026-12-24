"""Wheels: tyre, brakes and ten original alloy designs.

All wheel parts are built for the RIGHT side with the axle along +X (outer face at +X), centred
at the origin. The web app mirrors them (scale.x = -1) for the left side.
"""
import math
from mathutils import Vector
from cc_lib import MB, mb_lathe, mb_cyl, lerp

RIM_R = 0.2285     # 18 inch bead seat
TYRE_R = 0.315
TYRE_W = 0.225


def tyre(spec=None):
    """The car's tyre. spec (from the car, C.TYRE / C.TYRE_REAR): r outside radius, w width, line='red' a
    period stripe on the sidewall, tread='road' | 'groove' | 'mud'. The bead always fits the 18 inch rim."""
    if spec:
        return own_tyre(**spec)
    h = TYRE_W / 2
    prof = [(0.223, -h + 0.012), (0.232, -h), (0.262, -h - 0.003), (0.292, -h + 0.002), (0.307, -h + 0.014),
            (0.3145, -h + 0.035), (0.3155, -0.05), (0.3158, 0.0), (0.3155, 0.05), (0.3145, h - 0.035),
            (0.307, h - 0.014), (0.292, h - 0.002), (0.262, h + 0.003), (0.232, h), (0.223, h - 0.012)]
    m = mb_lathe(prof, 'tyre', seg=56, axis='x')
    # tread grooves: four shallow circumferential rings (inner liner closes the tyre)
    inner = mb_lathe([(0.223, h - 0.012), (0.215, 0.0), (0.223, -h + 0.012)], 'tyre', seg=56, axis='x')
    return m.extend(inner)


def own_tyre(r=0.315, w=0.225, line=None, tread='groove', shoulder=0.022, wrinkle=False):
    h = w / 2
    side = r - 0.232
    prof = [(0.223, -h + 0.012), (0.232, -h), (0.232 + side * 0.4, -h - 0.004), (r - 0.03, -h + 0.001), (r - 0.010, -h + 0.012),
            (r - 0.0015, -h + shoulder + 0.012)]
    grooves = [-0.52, -0.18, 0.18, 0.52] if tread == 'groove' else []
    for g in grooves:
        x = g * (h - shoulder)
        prof += [(r, x - 0.0045), (r - 0.007, x - 0.003), (r - 0.007, x + 0.003), (r, x + 0.0045)]
    if not grooves:
        prof += [(r, 0.0)]
    prof += [(rr, -xx) for (rr, xx) in reversed(prof[:6])]
    m = mb_lathe(prof, 'tyre', seg=64, axis='x')
    if wrinkle:         # a drag slick's soft sidewall
        for i, (vx, vy, vz) in enumerate(m.v):
            q = math.hypot(vy, vz)
            k = math.sin(math.pi * min(1.0, max(0.0, (q - 0.236) / (r - 0.262))))
            m.v[i] = (vx + math.copysign(0.0045, vx) * k * (math.sin(18 * math.atan2(vz, vy) + q * 90) - 1.0), vy, vz)
    m.extend(mb_lathe([(0.223, h - 0.012), (0.215, 0.0), (0.223, -h + 0.012)], 'tyre', seg=48, axis='x'))
    if line:
        a, b = 0.232 + side * 0.50, 0.232 + side * 0.50 + 0.007
        for sx in (1, -1):
            m.extend(mb_lathe([(a, (h + 0.0052) * sx), (b, (h + 0.0050) * sx)][::sx], 'tyre_line', seg=64, axis='x'))
    if tread == 'mud':
        # chunky staggered blocks that run over the shoulder
        n = 26
        for k in range(n):
            for row, (x0, x1, dep) in enumerate(((-h + 0.004, -h * 0.42, 0.011), (-h * 0.34, h * 0.02, 0.009),
                                                 (h * 0.10, h * 0.40, 0.009), (h * 0.48, h - 0.004, 0.011))):
                a0 = 2 * math.pi * (k + (0.5 if row % 2 else 0.0)) / n
                da = 2 * math.pi / n * 0.31
                vs = []
                for rr in (r - 0.012, r + dep):
                    for (xx, aa) in ((x0, a0 - da), (x1, a0 - da * 0.8 + 0.03), (x1, a0 + da * 0.8 + 0.03), (x0, a0 + da)):
                        q = rr - (0.006 if rr > r and row in (0, 3) and xx in (-h + 0.004, h - 0.004) else 0.0)
                        vs.append(m.add_v((xx, math.cos(aa) * q, math.sin(aa) * q)))
                a_, b_ = vs[:4], vs[4:]
                m.add_f(tuple(b_), 'tyre')
                for i in range(4):
                    j = (i + 1) % 4
                    m.add_f((a_[i], a_[j], b_[j], b_[i]), 'tyre')
    return m


def brake_disc():
    m = mb_lathe([(0.165, -0.046), (0.165, -0.020), (0.08, -0.020), (0.08, -0.046)], 'brake_disc',
                 seg=40, axis='x', close=True)
    hat = mb_lathe([(0.082, -0.022), (0.082, 0.006), (0.0, 0.006)], 'metal_dark', seg=24, axis='x')
    m.extend(hat)
    # cross-drilled look: small dark dots ring
    for k in range(24):
        a = 2 * math.pi * k / 24
        for r in (0.115, 0.14):
            aa = a + (0.06 if r > 0.13 else 0)
            p = Vector((-0.0195, math.cos(aa) * r, math.sin(aa) * r))
            m.extend(mb_cyl(p, p + Vector((0.001, 0, 0)), 0.0045, 'metal_dark', seg=6))
    return m


def caliper():
    """Four-pot style caliper wrapped around the rear of the disc."""
    m = MB()
    a0, a1 = math.radians(140), math.radians(200)
    n = 10
    rows = []
    for i in range(n + 1):
        a = lerp(a0, a1, i / n)
        c, s = math.cos(a), math.sin(a)
        bulge = 0.006 * math.sin(math.pi * i / n)
        ring = []
        for (r, x) in ((0.118, -0.064), (0.118, 0.006), (0.192 + bulge, 0.010), (0.198 + bulge, -0.03),
                       (0.192 + bulge, -0.068)):
            ring.append(m.add_v((x, c * r, s * r)))
        rows.append(ring)
    for i in range(n):
        for k in range(5):
            k2 = (k + 1) % 5
            m.add_f((rows[i][k], rows[i + 1][k], rows[i + 1][k2], rows[i][k2]), 'caliper')
    m.add_f(list(reversed(rows[0])), 'caliper')
    m.add_f(rows[-1], 'caliper')
    return m


# ---------------------------------------------------------------- rim building blocks
def barrel(face_x=0.104, lip_mat='rim', dish=None):
    """Rim barrel with outer lip. dish=(r_in, x_face) adds a flat stepped dish ring."""
    prof = [(0.214, -0.112), (0.229, -0.113), (0.231, -0.104), (0.221, -0.094), (0.211, -0.07),
            (0.209, 0.04), (0.214, 0.075)]
    mats = ['rim'] * (len(prof))
    m = mb_lathe(prof, 'rim', seg=48, axis='x')
    lip = [(0.214, 0.075), (0.224, 0.092), (0.2335, face_x - 0.004), (0.2335, face_x + 0.004),
           (0.226, face_x + 0.007), (0.214, face_x + 0.002)]
    m.extend(mb_lathe(lip, lip_mat, seg=48, axis='x'))
    if dish:
        r_in, xd = dish
        d = [(0.214, face_x + 0.002), (0.21, xd + 0.004), (r_in + 0.004, xd + 0.002), (r_in, xd - 0.006),
             (r_in - 0.004, xd - 0.02)]
        m.extend(mb_lathe(d, lip_mat, seg=48, axis='x'))
    return m


def hub(x_face=0.06, r=0.078, cap_mat='rim', nuts=5):
    m = mb_lathe([(r, x_face - 0.035), (r, x_face - 0.004), (r - 0.006, x_face), (0.04, x_face + 0.004),
                  (0.0, x_face + 0.006)], 'rim', seg=32, axis='x')
    m.extend(mb_lathe([(0.03, x_face + 0.004), (0.029, x_face + 0.012), (0.0, x_face + 0.014)], cap_mat, seg=24,
                      axis='x'))
    for k in range(nuts):
        a = 2 * math.pi * k / nuts + math.pi / 2
        p = Vector((x_face - 0.002, math.cos(a) * 0.056, math.sin(a) * 0.056))
        m.extend(mb_cyl(p, p + Vector((0.016, 0, 0)), 0.0095, 'metal', seg=6))
    return m


def spoke(ang, r0, r1, w0, w1, th, x0, x1, mat='rim', n=8, curve=0.0, bevel=0.004, xback=None):
    """A radial spoke from r0 to r1 at angle ang (radians, in the Y-Z wheel plane).
    w = tangential width, th = depth along X, x0/x1 = front-face X at r0/r1, curve = tangential bow (m)."""
    m = MB()
    secs = []
    for i in range(n + 1):
        u = i / n
        r = lerp(r0, r1, u)
        a = ang + (curve * math.sin(math.pi * u) / max(r, 0.01))
        c, s = math.cos(a), math.sin(a)
        rad = Vector((0, c, s))
        tan = Vector((0, -s, c))
        w = lerp(w0, w1, u) / 2
        xf = lerp(x0, x1, u)
        xb = xf - th if xback is None else xback
        base = rad * r
        b = min(bevel, w * 0.4)
        pts = [(xf, -w + b), (xf, w - b), (xf - b, w), (xb, w), (xb, -w), (xf - b, -w)]
        secs.append([m.add_v(base + Vector((px, 0, 0)) + tan * pt) for (px, pt) in pts])
    k = len(secs[0])
    for i in range(n):
        for j in range(k):
            j2 = (j + 1) % k
            m.add_f((secs[i][j], secs[i + 1][j], secs[i + 1][j2], secs[i][j2]), mat)
    m.add_f(list(reversed(secs[0])), mat)
    m.add_f(secs[-1], mat)
    return m


def rooted(sp, ang, r1, w1, x1, mat='rim', r_to=0.2315):
    """A spoke that ends at the rim, plus a short root carrying it out under the lip into the barrel
    wall, so no gap opens between its tip and the rim at any viewing angle."""
    m = sp
    m.extend(spoke(ang, r1 - 0.004, r_to, w1, w1 * 1.12, 0.0, x1, x1 + 0.003, mat=mat, n=2, xback=0.084))
    return m


def rivets(r, x, count, size=0.0045, mat='metal'):
    m = MB()
    for k in range(count):
        a = 2 * math.pi * k / count
        p = Vector((x, math.cos(a) * r, math.sin(a) * r))
        m.extend(mb_cyl(p - Vector((0.003, 0, 0)), p + Vector((0.003, 0, 0)), size, mat, seg=6))
    return m


# ---------------------------------------------------------------- designs
def al_oem_twin5():
    m = barrel()
    for k in range(5):
        a = 2 * math.pi * k / 5 + math.pi / 2
        for d in (-0.075, 0.075):
            m.extend(rooted(spoke(a + d, 0.06, 0.213, 0.026, 0.02, 0.03, 0.07, 0.098, curve=-d * 0.08), a + d, 0.213, 0.02, 0.098))
    return m.extend(hub(0.07))


def al_classic5():
    m = barrel()
    for k in range(5):
        a = 2 * math.pi * k / 5 + math.pi / 2
        m.extend(rooted(spoke(a, 0.06, 0.213, 0.075, 0.048, 0.034, 0.055, 0.098), a, 0.213, 0.048, 0.098))
    return m.extend(hub(0.058))


def al_ten():
    m = barrel()
    for k in range(10):
        a = 2 * math.pi * k / 10 + math.pi / 2
        m.extend(rooted(spoke(a, 0.065, 0.213, 0.03, 0.022, 0.028, 0.07, 0.097), a, 0.213, 0.022, 0.097))
    return m.extend(hub(0.07))


def al_cross_mesh():
    m = barrel(face_x=0.106, lip_mat='rim_lip', dish=(0.19, 0.098))
    for k in range(10):
        a = 2 * math.pi * k / 10 + math.pi / 2
        m.extend(spoke(a, 0.07, 0.195, 0.014, 0.012, 0.022, 0.066, 0.094, curve=0.035))
        m.extend(spoke(a, 0.07, 0.195, 0.014, 0.012, 0.022, 0.068, 0.096, curve=-0.035))
    m.extend(rivets(0.2015, 0.104, 24, 0.004))
    return m.extend(hub(0.068, cap_mat='rim_lip'))


def al_turbofan():
    m = barrel()
    m.extend(mb_lathe([(0.211, 0.088), (0.20, 0.09), (0.09, 0.078), (0.075, 0.074)], 'rim', seg=48, axis='x'))
    for k in range(16):
        a = 2 * math.pi * k / 16
        m.extend(spoke(a, 0.085, 0.2, 0.008, 0.012, 0.02, 0.092, 0.104, curve=0.05, mat='rim_lip'))
    # cooling slots shadows
    for k in range(16):
        a = 2 * math.pi * (k + 0.5) / 16
        m.extend(spoke(a, 0.11, 0.18, 0.012, 0.02, 0.004, 0.0905, 0.0965, curve=0.04, mat='mesh_dark'))
    return m.extend(hub(0.074, cap_mat='rim_lip'))


def al_y6():
    m = barrel()
    for k in range(6):
        a = 2 * math.pi * k / 6 + math.pi / 2
        m.extend(spoke(a, 0.065, 0.135, 0.04, 0.03, 0.03, 0.062, 0.08))
        for d in (-0.13, 0.13):
            m.extend(rooted(spoke(a + d * 0.55, 0.13, 0.213, 0.026, 0.022, 0.028, 0.08, 0.098, curve=0.0), a + d * 0.55, 0.213, 0.022, 0.098))
    return m.extend(hub(0.062))


def al_dish8():
    m = barrel(face_x=0.112, lip_mat='rim_lip', dish=(0.165, 0.104))
    for k in range(8):
        a = 2 * math.pi * k / 8 + math.pi / 2
        m.extend(spoke(a, 0.06, 0.17, 0.036, 0.03, 0.03, 0.03, 0.098))
    m.extend(rivets(0.18, 0.106, 20, 0.0045))
    return m.extend(hub(0.03))


def al_rally6():
    m = barrel(face_x=0.1)
    m.extend(mb_lathe([(0.211, 0.082), (0.196, 0.086), (0.17, 0.086), (0.165, 0.07)], 'rim', seg=48, axis='x'))
    for k in range(6):
        a = 2 * math.pi * k / 6 + math.pi / 2
        m.extend(spoke(a, 0.06, 0.172, 0.062, 0.07, 0.04, 0.084, 0.086, bevel=0.008))
    return m.extend(hub(0.084, r=0.082))


def al_fifteen():
    m = barrel()
    for k in range(15):
        a = 2 * math.pi * k / 15 + math.pi / 2
        m.extend(rooted(spoke(a, 0.068, 0.213, 0.016, 0.014, 0.024, 0.072, 0.099, bevel=0.003), a, 0.213, 0.014, 0.099))
    return m.extend(hub(0.072))


def al_split7():
    m = barrel()
    for k in range(7):
        a = 2 * math.pi * k / 7 + math.pi / 2
        m.extend(rooted(spoke(a, 0.06, 0.213, 0.05, 0.03, 0.03, 0.064, 0.098, curve=0.045), a, 0.213, 0.03, 0.098))
        m.extend(spoke(a + 0.02, 0.09, 0.2, 0.006, 0.004, 0.012, 0.079, 0.1, curve=0.045, mat='mesh_dark'))
    return m.extend(hub(0.064))


ALLOYS = [
    ('al00', 'Stock twin five', al_oem_twin5),
    ('al01', 'Classic five', al_classic5),
    ('al02', 'Ten spoke', al_ten),
    ('al03', 'Cross mesh', al_cross_mesh),
    ('al04', 'Turbofan', al_turbofan),
    ('al05', 'Y-spoke six', al_y6),
    ('al06', 'Deep dish eight', al_dish8),
    ('al07', 'Rally six', al_rally6),
    ('al08', 'Fifteen spoke', al_fifteen),
    ('al09', 'Split seven', al_split7),
]


# ---------------------------------------------------------------- the Outlaw's own
def al_magnum():
    """Five fat, square-shouldered spokes, dark between them, in a polished rim."""
    m = barrel(lip_mat='trim_chrome')
    for k in range(5):
        a = 2 * math.pi * k / 5 + math.pi / 2
        m.extend(rooted(spoke(a, 0.05, 0.213, 0.072, 0.060, 0.045, 0.070, 0.090), a, 0.213, 0.060, 0.090))
        m.extend(spoke(a, 0.10, 0.195, 0.026, 0.020, 0.010, 0.0725, 0.0900, mat='trim_black'))
    return m.extend(hub(0.070, r=0.070, cap_mat='trim_chrome'))


def al_steelie():
    """Painted steel wheel: a ring of round holes and a chrome dog-dish cap."""
    m = barrel(lip_mat='trim_chrome')
    m.extend(mb_lathe([(0.214, 0.030), (0.200, 0.040), (0.165, 0.052), (0.120, 0.046), (0.100, 0.040)], 'rim', seg=48, axis='x'))
    m.extend(mb_lathe([(0.112, 0.040), (0.106, 0.052), (0.094, 0.050), (0.070, 0.066), (0.030, 0.078), (0.0, 0.080)], 'trim_chrome', seg=40, axis='x'))
    for k in range(12):
        a = 2 * math.pi * k / 12
        p = Vector((0.0480, math.cos(a) * 0.150, math.sin(a) * 0.150))
        m.extend(mb_cyl(p - Vector((0.012, 0, 0)), p + Vector((0.0045, 0, 0)), 0.0165, 'trim_black', seg=18))
    return m


def al_drag():
    """Drag pack: a flat polished centre with five big round holes, on skinnies and slicks."""
    m = barrel(lip_mat='metal')
    m.extend(mb_lathe([(0.214, 0.020), (0.196, 0.018), (0.180, 0.026), (0.060, 0.030)], 'metal', seg=48, axis='x'))
    for k in range(5):
        a = 2 * math.pi * k / 5 + math.pi / 2
        p = Vector((0.020, math.cos(a) * 0.128, math.sin(a) * 0.128))
        m.extend(mb_cyl(p, p + Vector((0.0105, 0, 0)), 0.036, 'trim_black', seg=28))
        m.extend(mb_lathe([(0.036, 0.0), (0.036, 0.013), (0.040, 0.013), (0.041, 0.0)], 'metal', seg=28, axis='x', center=tuple(p)))
        b = a + math.pi / 5
        q = Vector((0.026, math.cos(b) * 0.198, math.sin(b) * 0.198))
        m.extend(mb_cyl(q - Vector((0.008, 0, 0)), q + Vector((0.006, 0, 0)), 0.007, 'trim_red', seg=10))
    return m.extend(hub(0.044, r=0.062, cap_mat='trim_red'))


# ---------------------------------------------------------------- the Razor's own
def _pierced(x, r0, r1, holes, th, mat='rim', seg=64):
    """A flat wheel centre between radii r0 and r1 with real round holes [(angle, radius, r)]."""
    import bmesh
    bm = bmesh.new()

    def loop(c, r, n):
        vs = [bm.verts.new((x, c[0] + math.cos(2 * math.pi * k / n) * r, c[1] + math.sin(2 * math.pi * k / n) * r)) for k in range(n)]
        return vs, [bm.edges.new((vs[k], vs[(k + 1) % n])) for k in range(n)]
    loops = [loop((0, 0), r1, seg), loop((0, 0), r0, 32)] + [loop((math.cos(a) * d, math.sin(a) * d), r, 28) for a, d, r in holes]
    bmesh.ops.triangle_fill(bm, use_beauty=True, use_dissolve=False, edges=[e for _, es in loops for e in es])
    bm.verts.ensure_lookup_table()
    bm.verts.index_update()
    m = MB()
    idx = [m.add_v(v.co) for v in bm.verts]
    for f in bm.faces:
        vs = [v for v in f.verts]
        n = (vs[1].co - vs[0].co).cross(vs[2].co - vs[0].co)
        m.add_f(tuple(idx[v.index] for v in (vs if n.x > 0 else reversed(vs))), mat)
    for k, (vs, _) in enumerate(loops):
        if k == 1:
            continue
        a = [m.add_v(v.co) for v in vs]
        b = [m.add_v(v.co - Vector((th, 0, 0))) for v in vs]
        for i in range(len(vs)):
            j = (i + 1) % len(vs)
            m.add_f((a[i], b[i], b[j], a[j]) if k else (a[i], a[j], b[j], b[i]), mat)
    bm.free()
    return m


def al_dial():
    """Five big round holes in a flat disc: the wheel every wedge wore."""
    m = barrel()
    H = [(2 * math.pi * k / 5 + math.pi / 2, 0.142, 0.047) for k in range(5)]
    m.extend(_pierced(0.080, 0.060, 0.213, H, 0.034))
    for a, d, r in H:
        m.extend(mb_lathe([(r + 0.0002, -0.002), (r + 0.002, 0.0035), (r + 0.008, 0.0035), (r + 0.010, -0.001)], 'rim_lip', seg=28, axis='x',
                          center=(0.080, math.cos(a) * d, math.sin(a) * d)))
    return m.extend(hub(0.080, r=0.062, cap_mat='rim_lip'))


def al_turbine():
    """Twenty raked blades under a flat ring, like the face of a jet engine."""
    m = barrel(lip_mat='rim_lip')
    m.extend(mb_lathe([(0.211, 0.080), (0.205, 0.092), (0.190, 0.092), (0.186, 0.080)], 'rim', seg=48, axis='x'))
    for k in range(20):
        a = 2 * math.pi * k / 20
        m.extend(spoke(a, 0.070, 0.192, 0.010, 0.026, 0.026, 0.078, 0.088, curve=0.030, bevel=0.003))
    m.extend(mb_lathe([(0.080, 0.055), (0.080, 0.078), (0.060, 0.092), (0.020, 0.104), (0.0, 0.106)], 'rim_lip', seg=36, axis='x'))
    return m


def al_star_dish():
    """A five-point star sunk deep in a wide polished dish, held by a ring of bolts."""
    m = barrel(face_x=0.112, lip_mat='rim_lip', dish=(0.150, 0.030))
    for k in range(5):
        a = 2 * math.pi * k / 5 + math.pi / 2
        m.extend(spoke(a, 0.045, 0.158, 0.070, 0.030, 0.026, 0.052, 0.040, bevel=0.006))
    m.extend(rivets(0.166, 0.032, 30, 0.004))
    return m.extend(hub(0.052, r=0.060))


# ---------------------------------------------------------------- the Badger's own
def al_wagon():
    """Eight flat slabs of steel welded into a deep rim: the off-road classic."""
    m = barrel(face_x=0.106, dish=(0.196, 0.060))
    for k in range(8):
        a = 2 * math.pi * (k + 0.5) / 8
        m.extend(spoke(a, 0.052, 0.204, 0.050, 0.092, 0.018, 0.066, 0.058, bevel=0.003))
    m.extend(mb_lathe([(0.066, 0.030), (0.066, 0.068), (0.060, 0.074), (0.040, 0.074), (0.038, 0.100), (0.033, 0.106), (0.0, 0.106)], 'rim', seg=32, axis='x'))
    for k in range(6):
        a = 2 * math.pi * k / 6
        p = Vector((0.074, math.cos(a) * 0.051, math.sin(a) * 0.051))
        m.extend(mb_cyl(p - Vector((0.004, 0, 0)), p + Vector((0.008, 0, 0)), 0.0068, 'metal', seg=6))
    return m


def al_beadlock():
    """A bolted clamp ring round a six-window dish."""
    m = barrel(face_x=0.106, lip_mat='metal')
    m.extend(mb_lathe([(0.2335, 0.104), (0.2335, 0.116), (0.228, 0.120), (0.200, 0.120), (0.196, 0.114), (0.196, 0.098)], 'rim_lip', seg=56, axis='x'))
    m.extend(rivets(0.2145, 0.121, 24, 0.0075, 'metal_dark'))
    H = []
    for k in range(6):
        a = 2 * math.pi * k / 6
        H += [(a - 0.17, 0.150, 0.0270), (a + 0.17, 0.150, 0.0270)]
    m.extend(_pierced(0.060, 0.050, 0.205, [h for i, h in enumerate(H) if i % 2 == 0], 0.020, mat='rim'))
    for k in range(6):
        m.extend(spoke(2 * math.pi * (k + 0.55) / 6, 0.066, 0.200, 0.024, 0.030, 0.020, 0.078, 0.086))
    m.extend(mb_lathe([(0.070, 0.040), (0.070, 0.070), (0.062, 0.078), (0.042, 0.078), (0.040, 0.108), (0.034, 0.114), (0.0, 0.114)], 'rim_lip', seg=32, axis='x'))
    return m


def al_farm():
    """A plain pressed steel wheel, one ring of holes and a chrome cap."""
    m = barrel(lip_mat='rim')
    m.extend(mb_lathe([(0.214, 0.028), (0.206, 0.040), (0.192, 0.044)], 'rim', seg=56, axis='x'))
    H = [(2 * math.pi * k / 14, 0.160, 0.0165) for k in range(14)]
    m.extend(_pierced(0.044, 0.100, 0.192, H, 0.010))
    m.extend(mb_lathe([(0.112, 0.043), (0.106, 0.060), (0.094, 0.066), (0.070, 0.066), (0.060, 0.088), (0.040, 0.096), (0.0, 0.098)], 'trim_chrome', seg=40, axis='x'))
    return m


OWN = {'badger': {'al00': ('Wagon eight', al_wagon), 'al05': ('Beadlock', al_beadlock), 'al09': ('Farm steel', al_farm)},
       'razor': {'al00': ('Phone dial', al_dial), 'al05': ('Turbine', al_turbine), 'al09': ('Deep star', al_star_dish)},
       'muscle': {'al00': ('Magnum five', al_magnum), 'al05': ('Steelie', al_steelie), 'al09': ('Drag pack', al_drag)}}


def alloys(car):
    own = OWN.get(car, {})
    return [(c,) + own.get(c, (label, fn)) for c, label, fn in ALLOYS]

"""Pop-up headlights that rise out of the bonnet (hl06 on cars whose spec has POPUP).

Shut, all you see is a body-coloured lid lying flush in the nose with a dark shut line round it, and
the ordinary lamp opening filled by a smooth painted panel with a small marker lamp. The lid hinges at
its rear edge; its front edge rises and brings up a solid pod: painted cheeks, a dark face set back
under the lid's lip and the lamp looking straight ahead. Down, the pod is out of sight under the bonnet
(it may overlap things there). It all belongs to the bonnet, so it opens with it.

POPUP = dict(x=(inner, outer), y=(hinge, front), sweep=how far the front edge falls back at the outer
end, r=corner radius, deg=opening angle, lamp='round' | 'square'). Built for the right side.
"""
import math
from mathutils import Vector, Matrix
from cc_lib import MB, mb_box, lerp
import cc_shape as S
import cc_sculpt as K
import cc_lamps as LP
from cc_body import shrink_boundary


def outline(sp, grow=0.0):
    (x0, x1), (y0, y1), sw = sp['x'], sp['y'], sp.get('sweep', 0.0)
    g = grow
    taper = sp.get('taper', 0.0)            # the rear edge is this much narrower at each end
    c = [(x0 + taper - g, y0 - g), (x1 - taper + g, y0 - g), (x1 + g, y1 - sw + g), (x0 - g, y1 + g)]
    return S.rounded_poly(c, sp.get('r', 0.02) + g)


def build(sp, bvh):
    """Returns (well MB fixed to the bonnet, pod MB in its closed place, hinge point, angle)."""
    samp = lambda u, v: K.top_pt(bvh, u, v)
    zs = lambda x, y: samp(x, y)[0].z
    LIFT, T = 0.0022, 0.0018
    well = K.surface_plate(samp, outline(sp, 0.0045), 0.0006, 'trim_black', res=0.014, lift=0.0006)
    poly = outline(sp)
    lid = K.surface_plate(samp, poly, T, 'paint_bonnet', res=0.012, lift=LIFT - T, side_mat='trim_black')
    (x0, x1), (y0, y1) = sp['x'], sp['y']
    xm = (x0 + x1) / 2
    hinge = Vector((xm, y0 + 0.004, zs(xm, y0 + 0.004) - 0.004))
    ang = math.radians(sp.get('deg', 44))
    up = Matrix.Translation(hinge) @ Matrix.Rotation(ang, 4, 'X') @ Matrix.Translation(-hinge)
    down = up.inverted()
    pod = lid.transformed(up)                      # everything below is drawn standing up
    # cheeks: from the lid's rim straight down to below the bonnet, painted outside and dark inside
    rim = []
    pts = S.ccw(poly)
    for i, a in enumerate(pts):                    # short steps, so the walls follow the crown
        b = pts[(i + 1) % len(pts)]
        n = max(1, int(math.dist(a, b) / 0.02))
        rim += [(lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n)) for k in range(n)]
    top = [up @ Vector((x, y, zs(x, y) + LIFT - T)) for x, y in rim]
    deep = lambda p: min(p.z, zs(p.x, max(p.y, y0)) - 0.035)
    low = [Vector((p.x, p.y, deep(p))) for p in top]
    fy = min(p.y for p, (x, y) in zip(top, rim) if y > y1 - sp.get('sweep', 0.0) - 0.004) - 0.012     # the face plate
    c = sum(top, Vector()) / len(top)
    walls = MB()
    for i in range(len(rim)):
        j = (i + 1) % len(rim)
        a, b, a2, b2 = top[i], top[j], low[i], low[j]
        if a.y > fy + 0.004 and b.y > fy + 0.004 and abs(a.x - b.x) > abs(a.y - b.y):
            # the front is open under the lid's lip: a slim painted chin edge only
            a2, b2 = a - Vector((0, 0, 0.007)), b - Vector((0, 0, 0.007))
        walls.add_f([walls.add_v(q) for q in (a, b, b2, a2)], 'paint_bonnet')
    inner = MB()
    for f in walls.f:
        q = [Vector(walls.v[i]) for i in f]
        q = [Vector((c.x + (p.x - c.x) * 0.985, p.y - 0.0015, p.z - 0.0012)) for p in q]
        inner.add_f([inner.add_v(p) for p in reversed(q)], 'trim_black')
    for m in (walls, inner):
        k = 1 if m is walls else -1
        for n_, f in enumerate(m.f):                # face the walls outwards (the lining inwards)
            q = [Vector(m.v[i]) for i in f]
            nn = (q[1] - q[0]).cross(q[2] - q[0])
            mid = sum(q, Vector()) / 4 - c
            mid.z = 0
            if nn.dot(mid) * k < 0:
                m.f[n_] = tuple(reversed(f))
    pod.extend(walls)
    pod.extend(inner)
    # the face, under the lid from cheek to cheek
    xa = max(p.x for p in top if p.x < xm and p.y > fy - 0.03 and p.y < fy + 0.012) if any(p.x < xm and fy - 0.03 < p.y < fy + 0.012 for p in top) else x0
    xb = min(p.x for p in top if p.x > xm and p.y > fy - 0.03 and p.y < fy + 0.012) if any(p.x > xm and fy - 0.03 < p.y < fy + 0.012 for p in top) else x1
    xa, xb = min(xa, x0 + 0.012), max(xb, x1 - 0.012)

    def lid_z(x):                                   # underside of the raised lid above the face
        lo, hi = y0, y1 + 0.02
        for _ in range(26):
            m = (lo + hi) / 2
            q = up @ Vector((x, m, zs(x, min(m, y1)) + LIFT - T))
            if q.y < fy:
                lo = m
            else:
                hi = m
        return q.z
    ztop = min(lid_z(lerp(xa, xb, t)) for t in (0.25, 0.5, 0.75))
    zlow = max(zs(lerp(xa, xb, t), fy) for t in (0.25, 0.5, 0.75))
    H, cx = ztop - zlow, (xa + xb) / 2
    fwd = Matrix(((1, 0, 0), (0, 0, 1), (0, -1, 0))).to_4x4()      # +z (a lamp's face) to +y, its up to +z
    zc = zlow + H * 0.5 - 0.003
    bays = [(xa, xb)] if sp.get('lamp', 'round') == 'round' else [(xa, cx), (cx, xb)]
    for (a, b) in bays:
        r = min(H * 0.5 - 0.016, (b - a) * 0.5 - (0.014 if len(bays) == 1 else 0.009))
        cu = (a + b) / 2
        pod.extend(holed(a, b, zlow - 0.035, lambda x: lid_z(x) - 0.001, cu, zc, r + 0.002, fy))
        M = Matrix.Translation((cu, fy + 0.007, zc)) @ fwd
        pod.extend(LP.orient(LP.round_lamp(r, bulb=0.24, cup_depth=0.32).transformed(M), Vector((0, 1, 0))))
    print('pop-up: rises %.0f mm, lamp opening %.0f mm high' % ((max(p.z for p in top) - max(zs(x, y) for x, y in rim)) * 1000, H * 1000))
    return well, pod.transformed(down), hinge, ang


def holed(x0, x1, z0, ztop, cx, cz, r, y, n=64):
    """The dark face plate round one lamp: from the lamp's rim out to the pod's cheeks, lid and floor."""
    m = MB()
    ang = sorted({2 * math.pi * k / n for k in range(n)} |
                 {math.atan2(z - cz, x - cx) % (2 * math.pi) for x in (x0, x1) for z in (z0, ztop(x))})
    ring = []
    for a in ang:
        c, s = math.cos(a), math.sin(a)
        t = min([((x1 if c > 0 else x0) - cx) / c] if abs(c) > 1e-6 else [9.0])
        if s < -1e-6:
            t = min(t, (z0 - cz) / s)
        elif s > 1e-6:
            q = t
            for _ in range(4):
                q = min(t, (ztop(min(max(cx + c * q, x0), x1)) - cz) / s)
            t = q
        ring.append((m.add_v((cx + c * r, y, cz + s * r)), m.add_v((cx + c * t, y, cz + s * t))))
    for a, b in zip(ring, ring[1:] + ring[:1]):
        m.add_f((a[0], b[0], b[1], a[1]), 'trim_black')
    return m


def blank(F, sp):
    """What fills the ordinary lamp opening: a painted panel on the body's own surface and a slim marker."""
    o = LP.Lamp(F)
    m = MB()
    vi = {v: m.add_v(v.co) for v in F.bm.verts}
    for f in F.bm.faces:
        m.add_f([vi[v] for v in f.verts], 'paint_body')
    o.mb.extend(m)
    u0, u1, v0, v1 = F.rect(0.012)
    cu, cv = sp.get('marker', (0.5, 0.42))
    w, h = min(0.095, (u1 - u0) * 0.42), min(0.024, (v1 - v0) * 0.26)
    u, v = lerp(u0, u1, cu), lerp(v0, v1, cv)
    pill = lambda g, a=0.0, b=0.0: S.rounded_poly([(u - w / 2 - g + a, v - h / 2 - g), (u + w / 2 + g - b, v - h / 2 - g), (u + w / 2 + g - b, v + h / 2 + g),
                                                   (u - w / 2 - g + a, v + h / 2 + g)], h / 2 + g - 0.001)
    o.add(LP.plate(F, pill(0.004), 0.0010, 'trim_black', res=0.006))
    o.add(LP.plate(F, pill(0.0, 0.0, w * 0.40), 0.0020, 'lamp_sig', res=0.005))
    o.add(LP.plate(F, pill(0.0, w * 0.66, 0.0), 0.0020, 'lamp_amber', res=0.005))
    return o.mb


def shutter(F, back=0.052):
    """The other answer, for a car with no lids in its bonnet: twin lamps set deep behind one painted
    shutter that fills the lamp opening flush with the bodywork. It draws back a little and drops down
    behind the bumper. Returns (fixed MB, shutter MB, how far it draws back, how far it drops)."""
    fixed = LP.Lamp(F)
    fixed.mb.extend(LP.head_design(F, 'hl01').transformed(Matrix.Translation(-F.n * back)))
    fixed.add(LP.housing(F, back + 0.03, 'trim_black'), 'in')
    bm = F.bm.copy()
    shrink_boundary(bm, 0.0012)
    bm.normal_update()
    m = MB()
    vi = {v: (m.add_v(v.co), m.add_v(v.co - v.normal * 0.004)) for v in bm.verts}
    for f in bm.faces:
        m.add_f([vi[v][0] for v in f.verts], 'paint_body')
        m.add_f([vi[v][1] for v in reversed(f.verts)], 'trim_black')
    for e in bm.edges:
        if e.is_boundary:
            a, b = e.verts
            m.add_f((vi[a][0], vi[b][0], vi[b][1], vi[a][1]), 'trim_black')
    z = [v.co.z for v in bm.verts]
    bm.free()
    return fixed.mb, m, -F.n * 0.014, Vector((0, 0, -(max(z) - min(z) + 0.012)))

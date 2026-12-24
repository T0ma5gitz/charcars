"""2D shape helpers and mesh surgery used by the part variants: polygons, point-in-polygon,
boundary-falloff deformation and clean cut-outs (intakes, vents) with recessed walls."""
import math
import bmesh
from mathutils import Vector
from mathutils.kdtree import KDTree
from cc_lib import MB, lerp, smooth


# ---------------------------------------------------------------- polygons (u, v)
def rounded_poly(corners, r, n=5):
    """Fillet each corner of a CCW polygon with radius r (clamped)."""
    out = []
    m = len(corners)
    for i in range(m):
        p0 = Vector(corners[i - 1])
        p1 = Vector(corners[i])
        p2 = Vector(corners[(i + 1) % m])
        a = (p0 - p1)
        b = (p2 - p1)
        la, lb = a.length, b.length
        a.normalize()
        b.normalize()
        rr = min(r, la * 0.45, lb * 0.45)
        if rr <= 1e-5:
            out.append(tuple(p1))
            continue
        s = p1 + a * rr
        e = p1 + b * rr
        for k in range(n + 1):
            t = k / n
            # quadratic bezier with control p1
            q = s * (1 - t) ** 2 + p1 * 2 * t * (1 - t) + e * t * t
            out.append((q.x, q.y))
    return out


def rect(cu, cv, w, h, r=0.0):
    c = [(cu - w / 2, cv - h / 2), (cu + w / 2, cv - h / 2), (cu + w / 2, cv + h / 2), (cu - w / 2, cv + h / 2)]
    return rounded_poly(c, r) if r > 0 else c


def trap(cu, v0, v1, w0, w1, r=0.0, skew=0.0):
    """Trapezoid: width w0 at v0 (bottom), w1 at v1 (top)."""
    c = [(cu - w0 / 2, v0), (cu + w0 / 2, v0), (cu + w1 / 2 + skew, v1), (cu - w1 / 2 + skew, v1)]
    return rounded_poly(c, r) if r > 0 else c


def circle(cu, cv, r, n=20):
    return [(cu + math.cos(2 * math.pi * k / n) * r, cv + math.sin(2 * math.pi * k / n) * r) for k in range(n)]


def hexagon(cu, cv, w, h, r=0.0):
    c = [(cu - w / 2, cv), (cu - w / 2 + h / 2 * 0.6, cv - h / 2), (cu + w / 2 - h / 2 * 0.6, cv - h / 2),
         (cu + w / 2, cv), (cu + w / 2 - h / 2 * 0.6, cv + h / 2), (cu - w / 2 + h / 2 * 0.6, cv + h / 2)]
    return rounded_poly(c, r) if r > 0 else c


def mirror_u(poly):
    return [(-u, v) for (u, v) in reversed(poly)]


def inside(poly, u, v):
    c = False
    n = len(poly)
    for i in range(n):
        u1, v1 = poly[i]
        u2, v2 = poly[(i + 1) % n]
        if (v1 > v) != (v2 > v):
            x = (u2 - u1) * (v - v1) / (v2 - v1) + u1
            if u < x:
                c = not c
    return c


def closest_on_poly(poly, u, v):
    best, bd = None, 1e9
    p = Vector((u, v))
    n = len(poly)
    for i in range(n):
        a = Vector(poly[i])
        b = Vector(poly[(i + 1) % n])
        ab = b - a
        t = max(0.0, min(1.0, (p - a).dot(ab) / max(ab.length_squared, 1e-12)))
        q = a + ab * t
        d = (q - p).length
        if d < bd:
            bd, best = d, q
    return best


def poly_area(poly):
    a = 0
    for i in range(len(poly)):
        u1, v1 = poly[i]
        u2, v2 = poly[(i + 1) % len(poly)]
        a += u1 * v2 - u2 * v1
    return a / 2


def ccw(poly):
    return poly if poly_area(poly) > 0 else list(reversed(poly))


# ---------------------------------------------------------------- plane mapping
# axis: which world axis the shape is projected along. 'y' => (u,v)=(x,z); 'z' => (x,y); 'x' => (y,z)
def uv_of(co, axis):
    if axis == 'y':
        return co.x, co.z
    if axis == 'z':
        return co.x, co.y
    return co.y, co.z


def set_uv(co, axis, u, v):
    if axis == 'y':
        co.x, co.z = u, v
    elif axis == 'z':
        co.x, co.y = u, v
    else:
        co.y, co.z = u, v


def axis_vec(axis, sign):
    return Vector({'x': (sign, 0, 0), 'y': (0, sign, 0), 'z': (0, 0, sign)}[axis])


# ---------------------------------------------------------------- deformation
def boundary_kd(bm):
    bv = [v.co.copy() for v in bm.verts if v.is_boundary]
    kd = KDTree(max(1, len(bv)))
    for i, c in enumerate(bv):
        kd.insert(c, i)
    kd.balance()
    return kd


def deform(bm, fn, falloff=0.08, kd=None):
    """Displace verts by fn(co) * w, w=0 on the mesh boundary (fitment edge), 1 beyond `falloff`."""
    kd = kd or boundary_kd(bm)
    moves = []
    for v in bm.verts:
        if v.is_boundary:
            continue
        _, _, d = kd.find(v.co)
        w = smooth(d / falloff)
        dv = fn(v.co)
        if dv is not None:
            moves.append((v, Vector(dv) * w))
    for v, d in moves:
        v.co += d
    bm.normal_update()


# ---------------------------------------------------------------- cut-outs
def cut(bm, polys, axis, sign, depth, wall_mat='trim_black', back_mat='mesh_dark', min_dot=0.25,
        back=True, zrange=None, filt=None):
    """Cut openings shaped by polys (in the plane normal to `axis`) through faces facing sign*axis.
    The new edge is snapped to the exact outline. Returns an MB with walls and a back plate."""
    bm.normal_update()
    dirv = axis_vec(axis, sign)
    out = MB()
    for poly in polys:
        poly = ccw(poly)
        # run mesh edges along the outline first, so the hole's edge is clean and nothing gets dragged to it
        from cc_sculpt import cut_iso, sd_poly
        us, vs = [p[0] for p in poly], [p[1] for p in poly]
        front = {v for v in bm.verts if v.normal.dot(dirv) > 0.0}
        pts = {tuple(v.co) for v in front}
        faces_out = lambda co: 1.0 if tuple(co) in pts else 0.0
        cut_iso(bm, (lambda u, v: sd_poly(poly, u, v), 0.0, (min(us), max(us), min(vs), max(vs))), axis, faces_out, pad=0.03)
        was_b = {v for v in bm.verts if v.is_boundary}
        kill = []
        for f in bm.faces:
            if f.normal.dot(dirv) < min_dot:
                continue
            c = f.calc_center_median()
            if filt and not filt(c):
                continue
            u, v = uv_of(c, axis)
            if inside(poly, u, v):
                kill.append(f)
        if not kill:
            continue
        bmesh.ops.delete(bm, geom=kill, context='FACES')
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
        new_b = [v for v in bm.verts if v.is_boundary and v not in was_b]
        for v in new_b:
            u, w = uv_of(v.co, axis)
            q = closest_on_poly(poly, u, w)
            if (q.x - u) ** 2 + (q.y - w) ** 2 < 0.02 ** 2:
                set_uv(v.co, axis, q.x, q.y)
        bm.normal_update()
        # order new boundary verts into a loop
        loop = order_loop(new_b)
        if len(loop) < 3:
            continue
        # walls: from the cut edge straight back along -dirv to a common plane
        pos = [v.co.dot(dirv) for v in loop]
        back_level = min(pos) - depth
        top = [out.add_v(v.co) for v in loop]
        bot = []
        for v in loop:
            c = v.co.copy()
            c += dirv * (back_level - c.dot(dirv))
            bot.append(out.add_v(c))
        n = len(loop)
        for i in range(n):
            i2 = (i + 1) % n
            out.add_f((top[i], top[i2], bot[i2], bot[i]), wall_mat)
        if back:
            out.add_f(list(reversed(bot)), back_mat)
            # an outer shell makes the pocket a closed solid, so its walls always face the viewer
            cen = sum((Vector(out.v[b]) for b in bot), Vector()) / n
            far, behind = [], 0.004 if 'mesh_dark' != back_mat else 0.001
            for b in bot:
                p = Vector(out.v[b])
                far.append(out.add_v(p + (p - cen).normalized() * 0.001 - dirv * behind))
            for i in range(n):
                i2 = (i + 1) % n
                out.add_f((top[i2], top[i], far[i], far[i2]), wall_mat)
            out.add_f(list(far), 'mesh_dark')           # (drawn from both sides: seen through a wire or honeycomb mesh)
    bm.normal_update()
    return out


def order_loop(verts):
    vs = set(verts)
    if not vs:
        return []
    start = verts[0]
    loop = [start]
    seen = {start}
    cur = start
    while True:
        nxt = None
        for e in cur.link_edges:
            if not e.is_boundary:
                continue
            o = e.other_vert(cur)
            if o in vs and o not in seen:
                nxt = o
                break
        if nxt is None:
            break
        loop.append(nxt)
        seen.add(nxt)
        cur = nxt
    return loop


def bm_to_mb(bm, matname):
    o = MB()
    bm.verts.index_update()
    for v in bm.verts:
        o.add_v(v.co)
    for f in bm.faces:
        o.add_f([v.index for v in f.verts], matname)
    return o


# ---------------------------------------------------------------- pattern fill helpers
def hspans(poly, v):
    """Horizontal intersections of the line v=const with a polygon -> list of (u0,u1)."""
    xs = []
    n = len(poly)
    for i in range(n):
        u1, v1 = poly[i]
        u2, v2 = poly[(i + 1) % n]
        if (v1 > v) != (v2 > v):
            xs.append((u2 - u1) * (v - v1) / (v2 - v1) + u1)
    xs.sort()
    return [(xs[i], xs[i + 1]) for i in range(0, len(xs) - 1, 2)]


def vspans(poly, u):
    sw = [(v, u_) for (u_, v) in poly]
    return hspans(sw, u)


def shrink_poly(poly, d):
    """Approximate inward offset (for centroid-ish convex shapes)."""
    cu = sum(p[0] for p in poly) / len(poly)
    cv = sum(p[1] for p in poly) / len(poly)
    out = []
    for (u, v) in poly:
        du, dv = u - cu, v - cv
        L = math.hypot(du, dv) or 1
        out.append((u - du / L * d, v - dv / L * d))
    return out

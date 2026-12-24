"""Angular sculpting toolkit for body-panel variants.

Every variant starts from a copy of its stock panel. The panel's boundary (its seam line with the
neighbouring panels) never moves:
- refine() only adds vertices at the midpoints of existing edges, so new boundary vertices lie
  exactly on the old seam segments;
- sculpt() weights every displacement by the distance to the boundary.

Shapes are built from 2D signed-distance primitives in the panel's projection plane with straight
(chamfered) profiles, so they read as crisp creases, plateaus and pockets rather than soft bumps.
Bolt-on pieces are made to sit on the real surface: helpers sample the surface under every vertex.
"""
import math
import bmesh
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from cc_lib import MB, lerp, smooth
import cc_shape as S


# ---------------------------------------------------------------- mesh refinement
def refine(bm, max_len=0.022, iters=3):
    """Split edges longer than max_len (repeatedly). Structured quads stay quads (grid fill)."""
    for _ in range(iters):
        long_e = [e for e in bm.edges if e.calc_length() > max_len]
        if not long_e:
            break
        bmesh.ops.subdivide_edges(bm, edges=long_e, cuts=1, use_grid_fill=True, smooth=0.0)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bm.normal_update()


# ---------------------------------------------------------------- 2D signed-distance primitives
def _seg_dist(p, a, b):
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / max(ab.length_squared, 1e-12)))
    return (a + ab * t - p).length


def sd_poly(poly, u, v):
    """Signed distance to a polygon: positive inside."""
    p = Vector((u, v))
    n = len(poly)
    d = min(_seg_dist(p, Vector(poly[i]), Vector(poly[(i + 1) % n])) for i in range(n))
    return d if S.inside(poly, u, v) else -d


def plateau(poly, h, bevel):
    """Raised (h>0) or sunken (h<0) flat area with straight chamfered walls of width `bevel`."""
    us = [p[0] for p in poly]
    vs = [p[1] for p in poly]
    bb = (min(us), max(us), min(vs), max(vs))

    def f(u, v):
        if u < bb[0] or u > bb[1] or v < bb[2] or v > bb[3]:
            return 0.0
        d = sd_poly(poly, u, v)
        return h * max(0.0, min(1.0, d / bevel)) if d > 0 else 0.0
    sd = lambda u, v: sd_poly(poly, u, v)
    f.creases = [(sd, 0.0, bb), (sd, bevel, bb)]
    return f


def ridge(a, b, h, width):
    """Sharp V ridge (or V groove for h<0) along segment a-b."""
    A, B = Vector(a), Vector(b)

    def f(u, v):
        d = _seg_dist(Vector((u, v)), A, B)
        return h * max(0.0, 1.0 - d / width)
    # cut along the crest and both feet; the crest needs a distance that changes sign across it
    t = (B - A).normalized()
    side = lambda u, v: (Vector((u, v)) - A).cross(t)
    foot = lambda u, v: _seg_dist(Vector((u, v)), A, B)
    bb = (min(A.x, B.x) - width, max(A.x, B.x) + width, min(A.y, B.y) - width, max(A.y, B.y) + width)
    f.creases = [(side, 0.0, bb), (foot, width, bb)]
    return f


def step(a, b, h, bevel):
    """Half-plane step: everything left of the directed line a->b is moved by h, with a chamfer."""
    A, B = Vector(a), Vector(b)
    t = (B - A).normalized()
    nrm = Vector((-t.y, t.x))

    def f(u, v):
        d = (Vector((u, v)) - A).dot(nrm)
        return h * max(0.0, min(1.0, d / bevel))
    sd = lambda u, v: (Vector((u, v)) - A).dot(nrm)
    f.creases = [(sd, 0.0, None), (sd, bevel, None)]
    return f


def band(v0, v1, h, bevel):
    """Horizontal band v0..v1 moved by h, chamfered top and bottom."""
    def f(u, v):
        d = min(v - v0, v1 - v)
        return h * max(0.0, min(1.0, d / bevel)) if d > 0 else 0.0
    sd = lambda u, v: min(v - v0, v1 - v)
    f.creases = [(sd, 0.0, None), (sd, bevel, None)]
    return f


def flat_to(target, strength=1.0):
    """Push toward a flat plane coordinate (used along the displacement axis): returns a function of
    (u, v, current) instead of (u, v)."""
    def f(u, v, cur):
        return (target - cur) * strength
    f.wants_current = True
    return f


def mirror(fn):
    """Symmetric in u."""
    def f(u, v):
        return fn(abs(u), v)
    def cut_both(sd, lv, bb):
        if bb is None:
            return [((lambda g: (lambda u, v: g(abs(u), v)))(sd), lv, None)]
        return [(sd, lv, bb), ((lambda g: (lambda u, v: g(-u, v)))(sd), lv, (-bb[1], -bb[0], bb[2], bb[3]))]
    f.creases = [c for q in getattr(fn, 'creases', []) for c in cut_both(*q)]
    return f


def total(*fns):
    def f(u, v):
        return sum(g(u, v) for g in fns)
    f.creases = [c for g in fns for c in getattr(g, 'creases', [])]
    return f


def biggest(*fns):
    def f(u, v):
        vals = [g(u, v) for g in fns]
        hi = max(vals)
        lo = min(vals)
        return hi if abs(hi) >= abs(lo) else lo
    f.creases = [c for g in fns for c in getattr(g, 'creases', [])]
    return f


# ---------------------------------------------------------------- applying a field
def sculpt(bm, fn, axis, sign, falloff=0.03, region=None, kd=None, adapt=0.0065):
    """Displace vertices along sign*axis by fn(u, v) where (u, v) is the projection used by cc_shape
    for that axis. region(co) -> weight 0..1 limits where it acts (e.g. only the front face).
    Weight is zero on the boundary and reaches 1 at `falloff` from it."""
    kd = kd or S.boundary_kd(bm)
    dirv = S.axis_vec(axis, sign)
    wants = getattr(fn, 'wants_current', False)
    if getattr(fn, 'creases', None):
        snap_creases(bm, fn.creases, axis, dirv, region, frac=0.22)
        for c in fn.creases:
            cut_iso(bm, c, axis, region)
    if adapt:
        # crease lines are exact after cut_iso; what is left to resolve is where the region/boundary
        # weights bend the field, which needs less resolution
        refine_along(bm, fn, axis, dirv, region, kd, falloff,
                     min_len=adapt * (2.0 if getattr(fn, 'creases', None) else 1.0))
    moves = []
    for v in bm.verts:
        if v.is_boundary:
            continue
        w = 1.0
        if region is not None:
            w = region(v.co)
            if w <= 0:
                continue
        _, _, d = kd.find(v.co)
        w *= smooth(d / falloff)
        if w <= 0:
            continue
        u, vv = S.uv_of(v.co, axis)
        if wants:
            dv = fn(u, vv, v.co.dot(dirv))
        else:
            dv = fn(u, vv)
        if dv:
            moves.append((v, dirv * (dv * w)))
    for v, d in moves:
        v.co += d
    bm.normal_update()


def _disp(co, fn, axis, dirv, region, kd, falloff, wants):
    w = 1.0
    if region is not None:
        w = region(co)
        if w <= 0:
            return 0.0
    _, _, d = kd.find(co)
    w *= smooth(d / falloff)
    if w <= 0:
        return 0.0
    u, vv = S.uv_of(co, axis)
    return w * (fn(u, vv, co.dot(dirv)) if wants else fn(u, vv))


def snap_creases(bm, creases, axis, dirv, region=None, frac=0.42):
    """Slide vertices that lie close to a crease line onto it (within the surface), so mesh edges run
    along the creases and the folds shade as clean straight lines."""
    bm.normal_update()
    src = BVHTree.FromBMesh(bm)
    moves = []
    eps = 1e-4
    for v in bm.verts:
        if v.is_boundary or any(e.is_boundary for e in v.link_edges):
            continue
        if region is not None and region(v.co) <= 0.02:
            continue
        L = min(e.calc_length() for e in v.link_edges)
        r = L * frac
        u, vv = S.uv_of(v.co, axis)
        best = None
        for (sd, lv, bb) in creases:
            if bb is not None and (u < bb[0] - r - lv or u > bb[1] + r + lv or vv < bb[2] - r - lv or vv > bb[3] + r + lv):
                continue
            val = sd(u, vv) - lv
            if abs(val) >= r or (best is not None and abs(val) >= abs(best[0])):
                continue
            gu = (sd(u + eps, vv) - sd(u - eps, vv)) / (2 * eps)
            gv = (sd(u, vv + eps) - sd(u, vv - eps)) / (2 * eps)
            g2 = gu * gu + gv * gv
            if g2 < 0.25:
                continue
            best = (val, u - val * gu / g2, vv - val * gv / g2)
        if best is None:
            continue
        nu, nv = best[1], best[2]
        c = v.co.copy()
        S.set_uv(c, axis, nu, nv)
        # re-project onto the original surface along the displacement axis
        hit = None
        for s_ in (1, -1):
            h = src.ray_cast(c + dirv * 0.2 * s_, -dirv * s_, 0.4)
            if h[0] is not None and (hit is None or (h[0] - v.co).length < (hit - v.co).length):
                hit = h[0]
        if hit is not None and (hit - v.co).length < L * 0.8:
            moves.append((v, hit))
    for v, c in moves:
        v.co = c
    bm.normal_update()


def cut_iso(bm, crease, axis, region=None, pad=0.05):
    """Cut the mesh along one crease line (an iso-line of a 2D distance field): every edge it crosses
    is split exactly on the line and the faces are split between those points, so the fold is a real
    straight mesh edge."""
    sd, lv, bb = crease
    pad = pad + abs(lv)
    val = {}
    for v in bm.verts:
        u, vv = S.uv_of(v.co, axis)
        if bb is not None and (u < bb[0] - pad or u > bb[1] + pad or vv < bb[2] - pad or vv > bb[3] + pad):
            continue
        if region is not None and region(v.co) <= 0.02:
            continue
        val[v] = sd(u, vv) - lv
    eps = 2e-4
    on = {v for v, s_ in val.items() if abs(s_) <= eps}
    for e in list(bm.edges):
        a, b = e.verts
        if a not in val or b not in val:
            continue
        sa, sb = val[a], val[b]
        if abs(sa) <= eps or abs(sb) <= eps or (sa > 0) == (sb > 0):
            continue
        t = sa / (sa - sb)
        if a.is_boundary and b.is_boundary and e.is_boundary:
            continue
        ne, nv = bmesh.utils.edge_split(e, a, t)
        val[nv] = 0.0
        on.add(nv)
    for f in list(bm.faces):
        vs = [v for v in f.verts if v in on]
        if len(vs) != 2:
            continue
        a, b = vs
        if any(b in (e.other_vert(a),) for e in a.link_edges):
            continue
        try:
            bmesh.utils.face_split(f, a, b)
        except ValueError:
            pass
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bm.normal_update()


def refine_along(bm, fn, axis, dirv, region, kd, falloff, min_len=0.0065, tol=0.0012, iters=4):
    """Adaptive refinement: split interior edges across which the displacement field is not linear
    (a crease or chamfer lies inside the edge), down to min_len. Flat areas and straight ramps stay
    coarse, so creases come out straight instead of stair-stepping along the original grid."""
    wants = getattr(fn, 'wants_current', False)
    for _ in range(iters):
        cache = {}

        def D(v):
            r = cache.get(v)
            if r is None:
                r = cache[v] = _disp(v.co, fn, axis, dirv, region, kd, falloff, wants)
            return r
        todo = []
        for e in bm.edges:
            if e.is_boundary:
                continue
            L = e.calc_length()
            if L < min_len * 1.6:
                continue
            a, b = e.verts
            da, db = D(a), D(b)
            dev = 0.0
            for t in (0.25, 0.5, 0.75):
                c = a.co.lerp(b.co, t)
                dm = _disp(c, fn, axis, dirv, region, kd, falloff, wants)
                dev = max(dev, abs(dm - (da + (db - da) * t)))
            if dev > tol:
                todo.append(e)
        if not todo:
            break
        bmesh.ops.subdivide_edges(bm, edges=todo, cuts=1, use_grid_fill=True, smooth=0.0)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bm.normal_update()


# ---------------------------------------------------------------- surface sampling
def bvh_bm(bm):
    return BVHTree.FromBMesh(bm)


def bvh_mb(mb):
    return BVHTree.FromPolygons([Vector(p) for p in mb.v], [list(f) for f in mb.f]) if mb.f else None


def hit_dir(bvh, origin, d):
    h = bvh.ray_cast(Vector(origin), Vector(d))
    return (h[0], h[1]) if h[0] is not None else (None, None)


def front_pt(bvhs, x, z, front=True):
    """Outermost surface point (largest y for front, smallest for rear) over several BVHs."""
    best = None
    for b in bvhs if isinstance(bvhs, (list, tuple)) else [bvhs]:
        if b is None:
            continue
        p, n = hit_dir(b, (x, 6.0 if front else -6.0, z), (0, -1 if front else 1, 0))
        if p is None:
            continue
        if best is None or (p.y > best[0].y if front else p.y < best[0].y):
            best = (p, n)
    return best if best else (None, None)


def top_pt(bvh, x, y):
    return hit_dir(bvh, (x, y, 4.0), (0, 0, -1))


def bulge(bvh, y0, y1, xc, half, h, bevel, front=0.10, rear=0.0, mat='paint_bonnet', nt=5):
    """A crisp raised panel swept along the bonnet from its rear end y0 to its front end y1. xc(t), half(t)
    are its centre and half width (t = 0 rear, 1 front); its sides are chamfers `bevel` wide, and the ends
    ramp down over `front` and `rear` metres. The rim is tucked just under the skin."""
    m = MB()
    ys = [y0, y1] + ([y0 + rear] if rear else []) + ([y1 - front] if front else [])
    ys += [lerp(y0 + rear, y1 - front, k / 24) for k in range(1, 24)]
    ys = sorted(set(ys))
    rows = []
    for y in ys:
        t = (y - y0) / (y1 - y0)
        up = 1.0
        if front and y > y1 - front:
            up = (y1 - y) / front
        if rear and y < y0 + rear:
            up = min(up, (y - y0) / rear)
        w = half(t) - bevel * 0.0
        inner = w - bevel
        us = [-w, -inner] + [lerp(-inner, inner, k / nt) for k in range(1, nt)] + [inner, w]
        # at a ramped end the flat top runs out to a mitred corner
        k_ = 1 - up
        row = []
        for i, u in enumerate(us):
            edge = i in (0, len(us) - 1)
            uu = u if edge else math.copysign(lerp(abs(u), abs(u) * w / inner, k_ * (abs(u) / inner)), u)
            x = xc(t) + uu
            q = top_pt(bvh, x, y)[0]
            z = q.z if q is not None else 0.0
            row.append(m.add_v((x, y, z + (h * up if not edge else 0.0) - (0.0015 if edge or up < 0.02 else 0.0))))
        rows.append(row)
    for a, b in zip(rows, rows[1:]):
        for i in range(len(a) - 1):
            m.add_f((a[i], a[i + 1], b[i + 1], b[i]), mat)
    if not rear:
        m.add_f(tuple(reversed(rows[0])), mat)
    return m


def side_pt(bvh, y, z, sx=1):
    return hit_dir(bvh, (3.0 * sx, y, z), (-sx, 0, 0))


# ---------------------------------------------------------------- conforming bolt-ons
def strip(path, half_w, thick, mat, up_fn=None, cap=True):
    """Ribbon/bar following a list of (point, normal, tangent) samples. Cross-section: width 2*half_w
    across the surface (perpendicular to tangent), thickness `thick` along the normal, starting at
    the given point (so it sits ON the surface)."""
    o = MB()
    rows = []
    for (p, n, t) in path:
        n = Vector(n).normalized()
        t = Vector(t).normalized()
        s = n.cross(t).normalized()
        if up_fn is not None:
            s = up_fn(s)
        q = Vector(p)
        rows.append([o.add_v(q - s * half_w), o.add_v(q + s * half_w),
                     o.add_v(q + s * half_w + n * thick), o.add_v(q - s * half_w + n * thick)])
    for i in range(len(rows) - 1):
        a, b = rows[i], rows[i + 1]
        for k in range(4):
            k2 = (k + 1) % 4
            o.add_f((a[k], a[k2], b[k2], b[k]), mat)
    if cap:
        o.add_f(list(reversed(rows[0])), mat)
        o.add_f(rows[-1], mat)
    return o


def blade(path, chord, thick, angle, mat, drop=0.0):
    """Louvre blade following a surface path [(point, normal, tangent)]: a thin plate of width `chord`
    tilted by `angle` (deg) about the path tangent, hung `drop` below the surface."""
    o = MB()
    rows = []
    for (p, n, t) in path:
        n = Vector(n).normalized()
        t = Vector(t).normalized()
        s = n.cross(t).normalized()
        R = Matrix.Rotation(math.radians(angle), 3, t)
        ss = R @ s
        nn = R @ n
        c = Vector(p) - n * drop
        rows.append([o.add_v(c - ss * chord / 2), o.add_v(c + ss * chord / 2),
                     o.add_v(c + ss * chord / 2 - nn * thick), o.add_v(c - ss * chord / 2 - nn * thick)])
    for i in range(len(rows) - 1):
        a, b = rows[i], rows[i + 1]
        for k in range(4):
            k2 = (k + 1) % 4
            o.add_f((a[k], a[k2], b[k2], b[k]), mat)
    o.add_f(list(reversed(rows[0])), mat)
    o.add_f(rows[-1], mat)
    return o


def sample_line(sample, a, b, n=16):
    """Sample a surface along a 2D line a->b. sample(u, v) -> (point, normal) or (None, None).
    Returns [(p, n, tangent)]."""
    pts = []
    for i in range(n + 1):
        t = i / n
        u = a[0] + (b[0] - a[0]) * t
        v = a[1] + (b[1] - a[1]) * t
        p, nrm = sample(u, v)
        if p is None:
            continue
        pts.append([p, nrm])
    out = []
    for i, (p, nrm) in enumerate(pts):
        q0 = pts[max(0, i - 1)][0]
        q1 = pts[min(len(pts) - 1, i + 1)][0]
        out.append((p, nrm, (q1 - q0)))
    return out


def surface_plate(sample, poly, thick, mat, res=0.02, lift=0.0, side_mat=None):
    """A plate covering a 2D polygon that follows the surface (top at surface + lift + thick).
    Rows are clipped to the polygon with hspans. Good for meshes, panels and stickers."""
    o = MB()
    us = [p[0] for p in poly]
    vs = [p[1] for p in poly]
    v0, v1 = min(vs), max(vs)
    nv = max(2, int((v1 - v0) / res))
    rows = []
    for i in range(nv + 1):
        v = v0 + (v1 - v0) * i / nv
        v = min(max(v, v0 + 1e-4), v1 - 1e-4)
        sp = S.hspans(poly, v)
        rows.append((v, sp[0] if sp else None))
    nu = max(2, int((max(us) - min(us)) / res))
    grid = []
    for (v, sp) in rows:
        if sp is None:
            grid.append(None)
            continue
        r = []
        for k in range(nu + 1):
            u = sp[0] + (sp[1] - sp[0]) * k / nu
            p, n = sample(u, v)
            if p is None:
                r = None
                break
            n = Vector(n).normalized()
            r.append((o.add_v(p + n * (lift + thick)), o.add_v(p + n * lift)))
        grid.append(r)
    for i in range(len(grid) - 1):
        a, b = grid[i], grid[i + 1]
        if a is None or b is None:
            continue
        for k in range(nu):
            o.add_f((a[k][0], a[k + 1][0], b[k + 1][0], b[k][0]), mat)
            o.add_f((a[k][1], b[k][1], b[k + 1][1], a[k + 1][1]), side_mat or mat)
    # rims
    valid = [g for g in grid if g is not None]
    if len(valid) >= 2:
        for g, rev in ((valid[0], False), (valid[-1], True)):
            for k in range(nu):
                f = (g[k][0], g[k][1], g[k + 1][1], g[k + 1][0])
                o.add_f(tuple(reversed(f)) if rev else f, side_mat or mat)
        for side in (0, -1):
            for i in range(len(valid) - 1):
                a, b = valid[i][side], valid[i + 1][side]
                f = (a[0], b[0], b[1], a[1])
                o.add_f(f if side == 0 else tuple(reversed(f)), side_mat or mat)
    return o


def perforated(sample, poly, pitch_u, pitch_v, hole_r, thick, mat, hole_mat='mesh_dark', stagger=True, seg=10):
    """Punched plate: tiles of a surface-conforming plate with a real round hole in each cell.
    Each cell is a square tile whose inner ring is the hole edge; cells outside `poly` are skipped
    and the plate is completed with plain tiles at the boundary rows."""
    o = MB()
    us = [p[0] for p in poly]
    vs = [p[1] for p in poly]
    u0, u1, v0, v1 = min(us), max(us), min(vs), max(vs)
    row = 0
    v = v0 + pitch_v / 2
    while v < v1:
        off = (pitch_u / 2) if (stagger and row % 2) else 0.0
        u = u0 + pitch_u / 2 + off - pitch_u
        while u < u1 + pitch_u:
            # every corner of the cell must be inside the outline
            cs = [(u - pitch_u / 2, v - pitch_v / 2), (u + pitch_u / 2, v - pitch_v / 2),
                  (u + pitch_u / 2, v + pitch_v / 2), (u - pitch_u / 2, v + pitch_v / 2)]
            if all(S.inside(poly, a, b) for (a, b) in cs):
                o.extend(_punched_cell(sample, u, v, pitch_u, pitch_v, hole_r, thick, mat, hole_mat, seg))
            u += pitch_u
        v += pitch_v
        row += 1
    return o


def _punched_cell(sample, u, v, pu, pv, r, thick, mat, hole_mat, seg):
    o = MB()
    # outer square perimeter sampled with `seg` points, matched one-to-one with the hole circle
    per = []
    for k in range(seg):
        a = 2 * math.pi * k / seg + math.pi / 4
        c, s = math.cos(a), math.sin(a)
        m = max(abs(c), abs(s))
        per.append((u + c / m * pu / 2, v + s / m * pv / 2))
    hole = [(u + math.cos(2 * math.pi * k / seg + math.pi / 4) * r, v + math.sin(2 * math.pi * k / seg + math.pi / 4) * r)
            for k in range(seg)]
    P, H, Hb = [], [], []
    for (a, b), (c, d) in zip(per, hole):
        p, n = sample(a, b)
        q, m = sample(c, d)
        if p is None or q is None:
            return MB()
        n = Vector(n).normalized()
        m = Vector(m).normalized()
        P.append(o.add_v(p + n * thick))
        H.append(o.add_v(q + m * thick))
        Hb.append(o.add_v(q - m * 0.004))
    for k in range(seg):
        k2 = (k + 1) % seg
        o.add_f((P[k], P[k2], H[k2], H[k]), mat)
        o.add_f((H[k], H[k2], Hb[k2], Hb[k]), hole_mat)
    return o


# ---------------------------------------------------------------- panel finishing
def flat_backing(sample_rect, x0, x1, z0, z1, y_front, mat='trim_black'):
    """Block that fills from the surface up to a flat plane (e.g. behind a number plate)."""
    from cc_lib import mb_box
    ys = []
    for i in range(5):
        for j in range(3):
            x = x0 + (x1 - x0) * i / 4
            z = z0 + (z1 - z0) * j / 2
            p, _ = sample_rect(x, z)
            if p is not None:
                ys.append(p.y)
    if not ys:
        return MB()
    ymin = min(ys) - 0.01
    if y_front - ymin < 0.004:
        return MB()
    return mb_box(((x0 + x1) / 2, (ymin + y_front) / 2, (z0 + z1) / 2), (x1 - x0, y_front - ymin, z1 - z0), mat,
                  bevel=0.003)

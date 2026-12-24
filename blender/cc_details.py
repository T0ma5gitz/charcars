"""Fixed details of the hero car: lights, grille cavity, mirrors, handles, wipers, plates, cabin,
engine bay and underside."""
import math
import bpy
import bmesh
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from cc_lib import MB, mb_box, mb_cyl, mb_tube, mb_lathe, mb_sweep, lerp, mat
import cc_body as B


def bvh_of(obs):
    """World-space BVH of one or more mesh objects."""
    bpy.context.view_layer.update()
    verts, polys = [], []
    for ob in obs:
        mw = ob.matrix_world
        off = len(verts)
        verts.extend([mw @ v.co for v in ob.data.vertices])
        polys.extend([[off + i for i in p.vertices] for p in ob.data.polygons])
    return BVHTree.FromPolygons(verts, polys)


def side_x(bvh, y, z, sx=1):
    """X of the body surface at (y,z) on side sx."""
    hit = bvh.ray_cast(Vector((2.0 * sx, y, z)), Vector((-sx, 0, 0)))
    return hit[0].x if hit[0] else None


def face_y(bvh, x, z, front=True):
    d = -1 if front else 1
    hit = bvh.ray_cast(Vector((x, 4.0 * -d, z)), Vector((0, d, 0)))
    return hit[0].y if hit[0] else None


def top_z(bvh, x, y):
    hit = bvh.ray_cast(Vector((x, y, 3.0)), Vector((0, 0, -1)))
    return hit[0].z if hit[0] else None


# ---------------------------------------------------------------- lamp assemblies from hole faces
def bm_faces_mb(bm, matname, offset=0.0, filt=None):
    """Copy faces of bm into an MB, optionally offset along vertex normals (negative = inward)."""
    bm.normal_update()
    o = MB()
    idx = {}
    for f in bm.faces:
        if filt and not filt(f):
            continue
        vs = []
        for v in f.verts:
            if v.index not in idx:
                idx[v.index] = o.add_v(v.co + v.normal * offset)
            vs.append(idx[v.index])
        o.add_f(vs, matname)
    return o


def boundary_loop(bm):
    """Ordered boundary vertex loop (largest) of bm."""
    bm.verts.ensure_lookup_table()
    edges = [e for e in bm.edges if e.is_boundary]
    nxt = {}
    for e in edges:
        a, b = e.verts
        nxt.setdefault(a, []).append(b)
        nxt.setdefault(b, []).append(a)
    seen = set()
    loops = []
    for start in nxt:
        if start in seen:
            continue
        loop = [start]
        seen.add(start)
        prev, cur = None, start
        while True:
            cands = [v for v in nxt[cur] if v is not prev and v not in seen]
            if not cands:
                break
            prev, cur = cur, cands[0]
            loop.append(cur)
            seen.add(cur)
        loops.append(loop)
    return max(loops, key=len)


def recess(bm, depth, wall_mat, back_mat, back=True, shrink=1.0, inset=0.0):
    """Walls from the hole boundary inward along vertex normals + a back plate. shrink < 1 tapers the
    housing: the back is scaled towards the hole's centre (keeps deep lamps clear of a neighbouring
    panel that tucks in behind the opening)."""
    bm.normal_update()
    loop = boundary_loop(bm)
    cen = sum((v.co for v in bm.verts), Vector()) / len(bm.verts)
    nrm = sum((f.normal * f.calc_area() for f in bm.faces), Vector()).normalized()

    def deep(v):
        q = v.co - v.normal * depth
        if shrink == 1.0:
            return q
        c = cen - nrm * depth
        d = q - c
        return c + (d - nrm * d.dot(nrm)) * shrink + nrm * d.dot(nrm)

    o = MB()
    def edge(v):
        if not inset:
            return v.co
        d = cen - v.co
        d -= nrm * d.dot(nrm)
        return v.co - nrm * inset + d.normalized() * inset

    outer = [o.add_v(edge(v)) for v in loop]
    inner = [o.add_v(deep(v)) for v in loop]
    n = len(loop)
    for i in range(n):
        i2 = (i + 1) % n
        o.add_f((outer[i], outer[i2], inner[i2], inner[i]), wall_mat)
    if back:
        if shrink == 1.0:
            o.extend(bm_faces_mb(bm, back_mat, offset=-depth))
        else:
            idx = {}
            for f in bm.faces:
                vs = []
                for v in f.verts:
                    if v.index not in idx:
                        idx[v.index] = o.add_v(deep(v))
                    vs.append(idx[v.index])
                o.add_f(vs, back_mat)
    return o


def headlight(bm, sx):
    bm.normal_update()
    o = MB()
    o.extend(bm_faces_mb(bm, 'lens_clear', offset=0.0005))
    o.extend(recess(bm, 0.055, 'trim_black', 'trim_black'))
    zs = [v.co.z for v in bm.verts]
    z0, z1 = min(zs), max(zs)
    # DRL ribbon along the lower edge and a thin upper eyebrow
    o.extend(bm_faces_mb(bm, 'lamp_sig', offset=-0.012,
                         filt=lambda f: z0 + 0.012 < f.calc_center_median().z < z0 + 0.03))
    o.extend(bm_faces_mb(bm, 'trim_chrome', offset=-0.03,
                         filt=lambda f: f.calc_center_median().z > z1 - 0.035))
    # projector: chrome bezel + lens dome at the most forward part of the lamp
    cen = Vector()
    nrm = Vector()
    fs = [f for f in bm.faces]
    for f in fs:
        cen += f.calc_center_median()
        nrm += f.normal
    cen /= len(fs)
    nrm.normalize()
    for k, (dx) in enumerate((-0.11, 0.0)):
        p = Vector((cen.x + dx * sx * -1, cen.y, cen.z + 0.005))
        # push to surface
        p = p - nrm * 0.035
        o.extend(mb_cyl(p - nrm * 0.02, p, 0.034, 'trim_chrome', seg=20, r1=0.03))
        o.extend(mb_lathe([(0.026, 0.0), (0.02, 0.008), (0.0, 0.012)], 'lens_clear', seg=16, axis='y',
                          center=(0, 0, 0)).transformed(Matrix.Translation(p) @ _align_y(nrm)))
    return o


def _align_y(n):
    """Rotation taking +Y to direction n."""
    return Vector((0, 1, 0)).rotation_difference(n).to_matrix().to_4x4()


def taillight(bm, sx):
    o = MB()
    o.extend(bm_faces_mb(bm, 'lens_red', offset=0.0005))
    o.extend(recess(bm, 0.04, 'trim_black', 'trim_black'))
    zs = [v.co.z for v in bm.verts]
    z0, z1 = min(zs), max(zs)
    zm = (z0 + z1) / 2
    o.extend(bm_faces_mb(bm, 'lamp_sig_red', offset=-0.01,
                         filt=lambda f: abs(f.calc_center_median().z - (z1 - 0.025)) < 0.009))
    o.extend(bm_faces_mb(bm, 'lamp_red', offset=-0.016,
                         filt=lambda f: abs(f.calc_center_median().z - (z0 + 0.03)) < 0.008))
    o.extend(bm_faces_mb(bm, 'trim_chrome', offset=-0.022,
                         filt=lambda f: abs(f.calc_center_median().z - zm) < 0.012))
    return o


# ---------------------------------------------------------------- mirrors, handles, wipers
def mirror(sx):
    """Door mirror at the front upper corner of the door (right side built, mirrored for left)."""
    base = Vector((0.835, 0.70, 0.955))
    o = MB()
    # sail / base plate
    o.extend(mb_box((0.845, 0.72, 0.955), (0.03, 0.08, 0.05), 'trim_black', bevel=0.008))
    o.extend(mb_box((0.875, 0.705, 0.965), (0.06, 0.03, 0.022), 'trim_black', bevel=0.006))
    # housing: lathe-like rounded shell, axis along -Y (faces rearward)
    c = Vector((0.945, 0.70, 0.985))
    prof = [(0.0, 0.035), (0.03, 0.033), (0.055, 0.022), (0.065, 0.0), (0.066, -0.02)]
    shell = MB()
    seg = 24
    rows = []
    for k in range(seg + 1):
        a = 2 * math.pi * k / seg
        ring = []
        for (r, yy) in prof:
            sxr = 1.35  # wider than tall
            ring.append(shell.add_v((c.x + math.cos(a) * r * sxr, c.y + yy, c.z + math.sin(a) * r * 0.85)))
        rows.append(ring)
    for k in range(seg):
        for i in range(len(prof) - 1):
            shell.add_f((rows[k][i], rows[k + 1][i], rows[k + 1][i + 1], rows[k][i + 1]), 'paint_mirrors')
    o.extend(shell)
    # glass face
    gl = MB()
    ring = [gl.add_v((c.x + math.cos(2 * math.pi * k / seg) * 0.062 * 1.35, c.y - 0.019,
                      c.z + math.sin(2 * math.pi * k / seg) * 0.062 * 0.85)) for k in range(seg)]
    gl.add_f(list(reversed(ring)), 'trim_chrome')
    o.extend(gl)
    # indicator strip
    o.extend(mb_box((c.x + 0.02, c.y + 0.02, c.z - 0.045), (0.07, 0.02, 0.006), 'lamp_amber'))
    return o if sx > 0 else o.mirrored_x()


def door_handle(sx, bvh):
    y, z = -0.36, 0.865
    x = side_x(bvh, y, z, 1) or 0.86
    o = MB()
    o.extend(mb_box((x + 0.004, y, z), (0.012, 0.12, 0.022), 'trim_black', bevel=0.005))
    o.extend(mb_box((x + 0.0, y + 0.004, z), (0.006, 0.14, 0.034), 'mesh_dark', bevel=0.004))
    return o if sx > 0 else o.mirrored_x()


def wipers():
    o = MB()
    for (x0, x1) in ((0.32, -0.22), (-0.36, -0.86)):
        p0 = Vector((x0, 0.86, 0.995))
        p1 = Vector((x1, 0.70, 1.03))
        o.extend(mb_cyl(p0, p1, 0.006, 'trim_black', seg=6))
        o.extend(mb_box((p0.x, p0.y, p0.z), (0.03, 0.03, 0.02), 'trim_black', bevel=0.006))
    return o


def plate_mesh(w=0.52, h=0.111, mat='plate'):
    """Plate in local XZ plane facing +Y, UV 0..1 for the text texture."""
    o = MB()
    o.extend(mb_box((0, -0.004, 0), (w + 0.01, 0.006, h + 0.01), 'trim_black', bevel=0.002))
    a = o.add_v((-w / 2, 0.0, -h / 2))
    b = o.add_v((w / 2, 0.0, -h / 2))
    c = o.add_v((w / 2, 0.0, h / 2))
    d = o.add_v((-w / 2, 0.0, h / 2))
    o.add_f((a, b, c, d), mat)
    return o


# ---------------------------------------------------------------- interior
def recline(cx, y, z, deg):
    """Where a backrest stands: x across, +y its front face, z up its length, tipped back (-Y) by deg."""
    return Matrix.Translation((cx, y, z)) @ Matrix.Rotation(math.radians(deg), 4, 'X')


def seat(cx, cy, accent=True, rear=False, width=0.5, lean=None):
    lean = lean if lean is not None else (18 if rear else 21)
    o = MB()
    w = width
    zc = 0.34 if not rear else 0.36
    # cushion
    o.extend(mb_box((cx, cy, zc), (w * 0.62, 0.48, 0.1), 'interior_main', bevel=0.03))
    for s in (-1, 1):
        o.extend(mb_box((cx + s * w * 0.4, cy, zc + 0.04), (w * 0.17, 0.5, 0.15), 'interior_main', bevel=0.035))
    # backrest (reclined)
    back = MB()
    back.extend(mb_box((0, 0, 0.3), (w * 0.62, 0.1, 0.56), 'interior_main', bevel=0.03))
    for s in (-1, 1):
        back.extend(mb_box((s * w * 0.41, 0.03, 0.28), (w * 0.16, 0.15, 0.58), 'interior_main', bevel=0.04))
    if accent:
        back.extend(mb_box((0, 0.051, 0.32), (0.06, 0.004, 0.46), 'interior_accent'))
    if not rear:
        back.extend(mb_box((0, 0.01, 0.68), (w * 0.5, 0.09, 0.13), 'interior_main', bevel=0.035))
    o.extend(back.transformed(recline(cx, cy - 0.27, zc + 0.02, lean)))
    if accent:
        o.extend(mb_box((cx, cy, zc + 0.051), (0.06, 0.4, 0.004), 'interior_accent'))
    if not rear:
        o.extend(mb_box((cx, cy, 0.25), (w * 0.5, 0.42, 0.07), 'metal_dark'))
    return o


def interior():
    o = MB()
    # carpet floor slightly above hull bottom
    o.extend(mb_box((0, -0.25, 0.215), (1.6, 2.2, 0.02), 'carpet'))
    o.extend(mb_box((0, -0.05, 0.27), (0.22, 1.1, 0.12), 'carpet', bevel=0.03))          # tunnel
    # front seats (RHD: driver at +x)
    for sx in (1, -1):
        o.extend(seat(0.37 * sx, -0.12))
    # rear bench
    o.extend(seat(0.0, -0.98, accent=False, rear=True, width=1.25))
    # dashboard
    dash = MB()
    dash.extend(mb_box((0, 0.66, 0.78), (1.62, 0.36, 0.2), 'interior_main', bevel=0.06))
    dash.extend(mb_box((0, 0.56, 0.66), (1.5, 0.2, 0.14), 'interior_trim', bevel=0.04))
    dash.extend(mb_box((0, 0.78, 0.9), (1.5, 0.2, 0.06), 'interior_trim', bevel=0.02))
    # centre stack + screen
    dash.extend(mb_box((0, 0.6, 0.55), (0.26, 0.2, 0.3), 'interior_trim', bevel=0.03))
    dash.extend(mb_box((0, 0.5, 0.86), (0.26, 0.02, 0.15), 'trim_gloss', bevel=0.01))
    # vents accents
    for vx in (-0.62, -0.12, 0.12, 0.62):
        dash.extend(mb_box((vx, 0.483, 0.74), (0.12, 0.01, 0.04), 'interior_accent', bevel=0.006))
    # instrument binnacle (driver side)
    dash.extend(mb_box((0.37, 0.58, 0.92), (0.36, 0.16, 0.08), 'interior_trim', bevel=0.03))
    dash.extend(mb_box((0.37, 0.505, 0.885), (0.3, 0.01, 0.09), 'trim_gloss', bevel=0.01))
    o.extend(dash)
    # steering wheel
    c = Vector((0.37, 0.43, 0.83))
    tilt = Matrix.Translation(c) @ Matrix.Rotation(math.radians(-22), 4, 'X')
    sw = MB()
    seg = 32
    tube = []
    for k in range(seg + 1):
        a = 2 * math.pi * k / seg
        ring = []
        for kk in range(8):
            b = 2 * math.pi * kk / 8
            r = 0.185 + 0.016 * math.cos(b)
            ring.append(sw.add_v((math.cos(a) * r, 0.016 * math.sin(b), math.sin(a) * r)))
        tube.append(ring)
    for k in range(seg):
        for kk in range(8):
            k2 = (kk + 1) % 8
            sw.add_f((tube[k][kk], tube[k + 1][kk], tube[k + 1][k2], tube[k][k2]), 'interior_trim')
    sw.extend(mb_box((0, 0.01, 0), (0.12, 0.05, 0.1), 'interior_trim', bevel=0.02))
    sw.extend(mb_box((0, 0.0, 0.185), (0.02, 0.034, 0.01), 'interior_accent'))
    for a in (0, math.pi, -math.pi / 2):
        sw.extend(mb_box((math.cos(a) * 0.1, 0.01, math.sin(a) * 0.1),
                         (0.18 if a != -math.pi / 2 else 0.04, 0.02, 0.03 if a != -math.pi / 2 else 0.16),
                         'interior_trim'))
    o.extend(sw.transformed(tilt))
    o.extend(mb_cyl(c + Vector((0, 0.03, 0)), Vector((0.37, 0.62, 0.72)), 0.03, 'interior_trim', seg=10))
    # gear lever + handbrake
    o.extend(mb_cyl((0.0, 0.25, 0.33), (0.0, 0.22, 0.48), 0.008, 'metal', seg=8))
    o.extend(mb_lathe([(0.0, 0.0), (0.025, 0.01), (0.026, 0.03), (0.0, 0.045)], 'interior_trim', seg=12,
                      axis='z', center=(0.0, 0.22, 0.475)))
    o.extend(mb_box((0.0, -0.02, 0.36), (0.04, 0.2, 0.04), 'interior_trim', bevel=0.012))
    # parcel shelf + boot floor
    o.extend(mb_box((0, -1.6, 1.0), (1.36, 0.42, 0.015), 'carpet'))
    o.extend(mb_box((0, -1.55, 0.5), (1.36, 0.6, 0.02), 'carpet'))
    # rear view mirror
    o.extend(mb_box((0, 0.10, 1.32), (0.24, 0.03, 0.065), 'interior_trim', bevel=0.012))
    o.extend(mb_cyl((0, 0.08, 1.34), (0, 0.0, 1.41), 0.008, 'interior_trim', seg=6))
    return o


def door_card(sx):
    o = MB()
    o.extend(mb_box((0.775, -0.05, 0.69), (0.07, 0.5, 0.05), 'interior_trim', bevel=0.02))
    o.extend(mb_box((0.79, 0.3, 0.78), (0.04, 0.12, 0.03), 'trim_chrome', bevel=0.008))
    o.extend(mb_box((0.80, -0.1, 0.45), (0.035, 0.5, 0.15), 'carpet', bevel=0.02))
    o.extend(mb_box((0.782, 0.15, 0.86), (0.02, 0.9, 0.012), 'interior_accent'))
    return o if sx > 0 else o.mirrored_x()


# ---------------------------------------------------------------- engine bay
def engine_bay():
    o = MB()
    # firewall + inner wings + radiator support
    o.extend(mb_box((0, 0.93, 0.62), (1.5, 0.03, 0.62), 'metal_dark'))
    for sx in (1, -1):
        o.extend(mb_box((0.63 * sx, 1.33, 0.6), (0.03, 0.82, 0.48), 'metal_dark'))
        # strut towers
        o.extend(mb_lathe([(0.0, 0.84), (0.07, 0.84), (0.075, 0.8), (0.1, 0.62)], 'metal_dark', seg=16, axis='z',
                          center=(0.57 * sx, 1.29, 0)))
        for k in range(3):
            a = 2 * math.pi * k / 3
            p = (0.57 * sx + math.cos(a) * 0.045, 1.29 + math.sin(a) * 0.045, 0.842)
            o.extend(mb_cyl(p, (p[0], p[1], p[2] + 0.02), 0.008, 'metal', seg=6))
    # strut brace (accent)
    o.extend(mb_tube((-0.57, 1.29, 0.87), (0.57, 1.29, 0.87), 0.018, 0.014, 'interior_accent', seg=12))
    for sx in (1, -1):
        o.extend(mb_box((0.57 * sx, 1.29, 0.86), (0.1, 0.1, 0.012), 'interior_accent', bevel=0.004))
    o.extend(mb_box((0, 1.78, 0.57), (1.4, 0.05, 0.38), 'metal_dark'))
    o.extend(mb_box((0, 1.74, 0.55), (1.2, 0.035, 0.32), 'mesh_dark'))          # radiator core
    o.extend(mb_box((0, 1.70, 0.55), (0.42, 0.06, 0.4), 'metal_dark', bevel=0.01))  # fan shroud
    o.extend(mb_lathe([(0.0, 0.0), (0.17, 0.0), (0.17, 0.02)], 'plastic_black', seg=24, axis='y',
                      center=(0, 1.665, 0.55)))
    # engine block, transverse four
    o.extend(mb_box((0.05, 1.36, 0.52), (0.58, 0.34, 0.34), 'metal', bevel=0.02))
    o.extend(mb_box((0.05, 1.36, 0.73), (0.56, 0.24, 0.1), 'engine_cover', bevel=0.03))
    for k in range(4):
        x = -0.17 + k * 0.145
        o.extend(mb_box((x, 1.36, 0.785), (0.07, 0.11, 0.02), 'interior_accent', bevel=0.006))   # coil packs
        # intake runners to rear plenum
        o.extend(mb_cyl((x, 1.27, 0.72), (x, 1.15, 0.7), 0.024, 'metal', seg=10))
    o.extend(mb_cyl((-0.25, 1.1, 0.7), (0.35, 1.1, 0.7), 0.06, 'metal', seg=16))                # plenum
    o.extend(mb_box((0.4, 1.36, 0.52), (0.18, 0.3, 0.3), 'metal_dark', bevel=0.02))          # gearbox (left?)
    # turbo + downpipe on the front face
    o.extend(mb_lathe([(0.0, -0.05), (0.06, -0.05), (0.075, 0.0), (0.06, 0.05), (0.0, 0.05)], 'metal',
                      seg=16, axis='x', center=(-0.12, 1.58, 0.52)))
    o.extend(mb_tube((-0.12, 1.58, 0.52), (-0.12, 1.62, 0.25), 0.035, 0.03, 'metal_dark', seg=12))
    # intake: airbox on the right front, pipe to turbo
    o.extend(mb_box((-0.44, 1.5, 0.66), (0.26, 0.3, 0.17), 'plastic_black', bevel=0.03))
    o.extend(mb_cyl((-0.33, 1.42, 0.66), (-0.14, 1.52, 0.56), 0.035, 'hose', seg=12))
    # battery + reservoirs
    o.extend(mb_box((0.44, 1.05, 0.62), (0.18, 0.24, 0.18), 'battery', bevel=0.01))
    o.extend(mb_box((0.44, 1.05, 0.715), (0.18, 0.24, 0.012), 'interior_accent'))
    o.extend(mb_box((-0.45, 1.05, 0.68), (0.12, 0.16, 0.14), 'coolant', bevel=0.02))
    o.extend(mb_cyl((-0.45, 1.05, 0.75), (-0.45, 1.05, 0.77), 0.025, 'plastic_black', seg=10))
    o.extend(mb_cyl((0.2, 1.42, 0.78), (0.2, 1.42, 0.80), 0.022, 'coolant', seg=10))       # oil cap
    # intercooler pipe across the front
    o.extend(mb_cyl((-0.12, 1.62, 0.45), (0.45, 1.66, 0.45), 0.03, 'metal', seg=10))
    return o


# ---------------------------------------------------------------- underside
def coil(center, r, h, turns, wire, mat='caliper'):
    o = MB()
    n = int(turns * 16)
    rows = []
    for i in range(n + 1):
        t = i / n
        a = 2 * math.pi * turns * t
        p = Vector((center[0] + math.cos(a) * r, center[1] + math.sin(a) * r, center[2] + h * t))
        ta = Vector((-math.sin(a) * r * 2 * math.pi * turns, math.cos(a) * r * 2 * math.pi * turns, h)).normalized()
        nn = Vector((math.cos(a), math.sin(a), 0))
        bb = ta.cross(nn)
        ring = []
        for k in range(6):
            b = 2 * math.pi * k / 6
            ring.append(o.add_v(p + (nn * math.cos(b) + bb * math.sin(b)) * wire))
        rows.append(ring)
    for i in range(n):
        for k in range(6):
            k2 = (k + 1) % 6
            o.add_f((rows[i][k], rows[i + 1][k], rows[i + 1][k2], rows[i][k2]), mat)
    return o


def underside():
    o = MB()
    # exhaust main run from downpipe to a rear transverse silencer
    path = [(-0.12, 1.62, 0.24), (-0.1, 1.2, 0.15), (0.0, 0.6, 0.15), (0.0, -0.6, 0.15), (0.0, -1.1, 0.17),
            (0.0, -1.45, 0.24)]
    for a, b in zip(path, path[1:]):
        o.extend(mb_cyl(a, b, 0.032, 'metal', seg=12))
    o.extend(mb_lathe([(0.0, -0.3), (0.11, -0.3), (0.12, -0.27), (0.12, 0.27), (0.11, 0.3), (0.0, 0.3)], 'metal_dark',
                      seg=18, axis='x', center=(0.0, -1.55, 0.27)))
    o.extend(mb_lathe([(0.0, -0.12), (0.075, -0.12), (0.08, 0.12), (0.0, 0.12)], 'metal', seg=14, axis='y',
                      center=(0.0, -0.1, 0.15)))                   # centre resonator
    # heat shields + tunnel
    o.extend(mb_box((0.0, 0.0, 0.18), (0.26, 1.6, 0.02), 'metal'))
    # fuel tank
    o.extend(mb_box((-0.32, -0.75, 0.21), (0.55, 0.45, 0.06), 'plastic_black', bevel=0.02))
    # sump + gearbox underside
    o.extend(mb_box((0.05, 1.36, 0.27), (0.42, 0.26, 0.12), 'metal_dark', bevel=0.02))
    # front subframe, control arms, driveshafts
    o.extend(mb_box((0.0, 1.22, 0.2), (1.1, 0.12, 0.05), 'metal_dark'))
    for sx in (1, -1):
        o.extend(mb_box((0.58 * sx, 1.25, 0.2), (0.32, 0.06, 0.03), 'metal_dark'))
        o.extend(mb_cyl((0.25 * sx, 1.32, 0.3), (0.72 * sx, 1.29, 0.315), 0.02, 'metal_dark', seg=10))
        o.extend(coil((0.6 * sx, 1.29, 0.42), 0.055, 0.32, 5, 0.007))
        o.extend(mb_cyl((0.6 * sx, 1.29, 0.36), (0.6 * sx, 1.29, 0.8), 0.022, 'metal_dark', seg=10))
        # rear springs + dampers
        o.extend(coil((0.56 * sx, -1.26, 0.3), 0.055, 0.25, 4, 0.007))
        o.extend(mb_cyl((0.52 * sx, -1.32, 0.28), (0.52 * sx, -1.32, 0.62), 0.02, 'metal_dark', seg=10))
        o.extend(mb_box((0.62 * sx, -1.0, 0.26), (0.06, 0.5, 0.06), 'metal_dark'))
    # rear twist beam
    o.extend(mb_cyl((-0.62, -1.24, 0.28), (0.62, -1.24, 0.28), 0.035, 'metal_dark', seg=12))
    # cross members
    for y in (0.4, -0.4):
        o.extend(mb_box((0, y, 0.185), (1.3, 0.06, 0.02), 'under'))
    # tow eye
    o.extend(mb_tube((0.3, 2.0, 0.26), (0.3, 2.03, 0.26), 0.02, 0.012, 'metal', seg=10))
    return o

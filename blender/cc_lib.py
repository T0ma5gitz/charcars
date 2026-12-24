"""CharCars Blender helpers: mesh building, materials, UVs, transforms.

Coordinate convention (Blender): +Y = car front, +X = car right, +Z = up, ground at z=0.
The glTF exporter converts to Y-up (+Y_blender -> -Z_gltf).
"""
import math
import bpy
import bmesh
from mathutils import Vector, Matrix

# ---------------------------------------------------------------- materials
# Material names are a contract with the web app (web/js/materials.js).
MAT_COLORS = {
    'paint_body': (0.9, 0.35, 0.05, 1), 'paint_roof': (0.9, 0.35, 0.05, 1),
    'paint_bonnet': (0.9, 0.35, 0.05, 1), 'paint_door_l': (0.9, 0.35, 0.05, 1),
    'paint_door_r': (0.9, 0.35, 0.05, 1), 'paint_boot': (0.9, 0.35, 0.05, 1),
    'paint_rdoor_l': (0.9, 0.35, 0.05, 1), 'paint_rdoor_r': (0.9, 0.35, 0.05, 1),
    'paint_fbumper': (0.9, 0.35, 0.05, 1), 'paint_rbumper': (0.9, 0.35, 0.05, 1),
    'paint_mirrors': (0.9, 0.35, 0.05, 1), 'paint_skirts': (0.9, 0.35, 0.05, 1),
    'paint_arches': (0.9, 0.35, 0.05, 1), 'paint_spoiler': (0.9, 0.35, 0.05, 1),
    'paint_splitter': (0.05, 0.05, 0.05, 1),
    'trim_black': (0.02, 0.02, 0.02, 1), 'trim_gloss': (0.01, 0.01, 0.01, 1),
    'trim_chrome': (0.8, 0.8, 0.8, 1), 'trim_satin': (0.3, 0.3, 0.32, 1),
    'plastic_black': (0.03, 0.03, 0.03, 1), 'under': (0.04, 0.04, 0.045, 1),
    'arch_liner': (0.02, 0.02, 0.02, 1), 'mesh_dark': (0.01, 0.01, 0.01, 1),
    'glass': (0.1, 0.12, 0.13, 0.4), 'lens_clear': (0.9, 0.9, 0.9, 0.2), 'lens_beam': (0.9, 0.9, 0.9, 0.2),
    'lens_red': (0.6, 0.02, 0.02, 0.7), 'lamp_chrome': (0.85, 0.85, 0.85, 1),
    'lamp_led': (1, 1, 1, 1), 'lamp_red': (1, 0.05, 0.03, 1), 'lamp_amber': (1, 0.5, 0.05, 1),
    'lamp_sig': (0.9, 0.95, 1, 1), 'lamp_sig_red': (1, 0.04, 0.03, 1),
    'lens_smoke': (0.05, 0.05, 0.06, 0.6), 'lens_yellow': (1, 0.8, 0.1, 0.55),
    'roof_glass': (0.02, 0.025, 0.03, 1), 'top_fabric': (0.06, 0.06, 0.065, 1), 'paint_hardtop': (0.8, 0.1, 0.1, 1),
    'interior_main': (0.08, 0.08, 0.09, 1), 'interior_trim': (0.05, 0.05, 0.055, 1),
    'interior_accent': (1.0, 0.52, 0.17, 1), 'carpet': (0.03, 0.03, 0.03, 1),
    'tyre': (0.03, 0.03, 0.03, 1), 'rim': (0.7, 0.7, 0.72, 1), 'rim_lip': (0.85, 0.85, 0.85, 1),
    'brake_disc': (0.4, 0.4, 0.4, 1), 'caliper': (0.9, 0.1, 0.05, 1),
    'metal': (0.55, 0.55, 0.57, 1), 'metal_dark': (0.15, 0.15, 0.16, 1),
    'engine_cover': (0.1, 0.1, 0.11, 1), 'exhaust_tip': (0.8, 0.8, 0.8, 1),
    'exhaust_burnt': (0.4, 0.3, 0.6, 1), 'exhaust_inner': (0.02, 0.02, 0.02, 1),
    'rubber': (0.02, 0.02, 0.02, 1), 'plate': (1, 1, 1, 1),
    'carbon': (0.05, 0.05, 0.05, 1), 'battery': (0.1, 0.1, 0.1, 1),
    'coolant': (0.9, 0.5, 0.1, 1), 'hose': (0.05, 0.05, 0.05, 1),
    'badge': (0.9, 0.9, 0.9, 1), 'trim_red': (0.75, 0.02, 0.02, 1), 'tyre_line': (0.7, 0.03, 0.03, 1),
    'stripe': (0.95, 0.95, 0.95, 1), 'canvas': (0.35, 0.31, 0.22, 1), 'wood': (0.35, 0.2, 0.1, 1),
}


def mat(name):
    m = bpy.data.materials.get(name)
    if m is None:
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        col = MAT_COLORS.get(name, (0.5, 0.5, 0.5, 1))
        bsdf = m.node_tree.nodes.get('Principled BSDF')
        if bsdf:
            bsdf.inputs['Base Color'].default_value = (col[0], col[1], col[2], 1)
            if 'metal' in name or 'chrome' in name or name in ('rim', 'rim_lip', 'exhaust_tip'):
                bsdf.inputs['Metallic'].default_value = 1.0
                bsdf.inputs['Roughness'].default_value = 0.25
            if col[3] < 1:
                bsdf.inputs['Alpha'].default_value = col[3]
                m.surface_render_method = 'BLENDED' if hasattr(m, 'surface_render_method') else None
            if name.startswith('lamp_'):
                bsdf.inputs['Emission Color'].default_value = (col[0], col[1], col[2], 1)
                bsdf.inputs['Emission Strength'].default_value = 2.0
    return m


# ---------------------------------------------------------------- curves
def kf(keys, x):
    """Piecewise-linear interpolation with clamping."""
    if x <= keys[0][0]:
        return keys[0][1]
    for (x0, y0), (x1, y1) in zip(keys, keys[1:]):
        if x <= x1:
            t = (x - x0) / (x1 - x0) if x1 != x0 else 0
            return y0 + (y1 - y0) * t
    return keys[-1][1]


def kfs(keys, x):
    """Piecewise interpolation with smoothstep easing between keys."""
    if x <= keys[0][0]:
        return keys[0][1]
    for (x0, y0), (x1, y1) in zip(keys, keys[1:]):
        if x <= x1:
            t = (x - x0) / (x1 - x0) if x1 != x0 else 0
            t = t * t * (3 - 2 * t)
            return y0 + (y1 - y0) * t
    return keys[-1][1]


def lerp(a, b, t):
    return a + (b - a) * t


def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- objects
def new_obj(name, mesh, parent=None, coll=None):
    ob = bpy.data.objects.new(name, mesh)
    (coll or bpy.context.scene.collection).objects.link(ob)
    if parent is not None:
        ob.parent = parent
    return ob


def empty(name, loc=(0, 0, 0), parent=None, size=0.1):
    """Empty at WORLD location loc (parents are translation-only empties)."""
    ob = bpy.data.objects.new(name, None)
    ob.empty_display_size = size
    bpy.context.scene.collection.objects.link(ob)
    if parent is not None:
        bpy.context.view_layer.update()
        ob.parent = parent
        ob.location = Vector(loc) - parent.matrix_world.translation
    else:
        ob.location = loc
    bpy.context.view_layer.update()
    return ob


def world_matrix(ob):
    """World matrix from the parent chain (matrix_world is stale until the view layer updates)."""
    m = ob.matrix_parent_inverse @ ob.matrix_basis
    return world_matrix(ob.parent) @ m if ob.parent is not None else ob.matrix_basis.copy()


def world_to_local_shift(ob, parent):
    """Re-express ob (whose mesh is in world space, ob at identity) under parent (an empty with only
    a translation) so the export is clean: shift mesh data by -parent world location."""
    pw = world_matrix(parent)
    inv = pw.inverted()
    if ob.data is not None and hasattr(ob.data, 'transform'):
        ob.data.transform(inv)
    ob.parent = parent
    ob.matrix_parent_inverse = Matrix.Identity(4)
    ob.matrix_basis = Matrix.Identity(4)


def bm_to_obj(bm, name, parent=None, smooth_shade=True, auto_smooth=None):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    if smooth_shade:
        for p in me.polygons:
            p.use_smooth = True
    ob = new_obj(name, me)
    if parent is not None:
        world_to_local_shift(ob, parent)
    return ob


class MB:
    """Tiny mesh builder that accumulates verts/faces with per-face material names."""

    def __init__(self):
        self.v = []
        self.f = []
        self.fm = []
        self.sharp = set()

    def add_v(self, p):
        self.v.append(tuple(p))
        return len(self.v) - 1

    def add_f(self, idx, m):
        self.f.append(tuple(idx))
        self.fm.append(m)

    def extend(self, other):
        off = len(self.v)
        self.v.extend(other.v)
        for f, m in zip(other.f, other.fm):
            self.f.append(tuple(i + off for i in f))
            self.fm.append(m)
        return self

    def transformed(self, M):
        o = MB()
        o.v = [tuple(M @ Vector(p)) for p in self.v]
        o.f = list(self.f)
        o.fm = list(self.fm)
        return o

    def mirrored_x(self):
        o = MB()
        o.v = [(-p[0], p[1], p[2]) for p in self.v]
        o.f = [tuple(reversed(f)) for f in self.f]
        o.fm = list(self.fm)
        return o

    def to_obj(self, name, parent=None, smooth_shade=True, merge=0.0, auto_smooth_deg=30, uv_scale=1.0,
               recalc=True, local=False):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.v, [], self.f)
        names = []
        for m in self.fm:
            if m not in names:
                names.append(m)
        for n in names:
            me.materials.append(mat(n))
        for p, m in zip(me.polygons, self.fm):
            p.material_index = names.index(m)
            p.use_smooth = smooth_shade
        me.validate()
        ob = new_obj(name, me)
        if merge > 0 or recalc:
            bm = bmesh.new()
            bm.from_mesh(me)
            if merge > 0:
                bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=merge)
            if recalc:
                bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            bm.to_mesh(me)
            bm.free()
        box_uv(ob, uv_scale)
        if auto_smooth_deg is not None:
            sharpen(ob, auto_smooth_deg)
        if parent is not None:
            if local:
                ob.parent = parent
            else:
                world_to_local_shift(ob, parent)
        return ob


def sharpen(ob, deg):
    """Mark edges sharper than `deg` as sharp and smooth the rest (custom split normals in glTF)."""
    me = ob.data
    bm = bmesh.new()
    bm.from_mesh(me)
    lim = math.radians(deg)
    for e in bm.edges:
        if len(e.link_faces) == 2:
            a = e.link_faces[0].normal.angle(e.link_faces[1].normal, 0)
            e.smooth = a < lim
        else:
            e.smooth = True
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(me)
    bm.free()


def box_uv(ob, scale=1.0):
    me = ob.data
    if not me.uv_layers:
        me.uv_layers.new(name='UVMap')
    uv = me.uv_layers.active.data
    for p in me.polygons:
        n = p.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        for li in p.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            if ax == 0:
                u, v = co.y, co.z
            elif ax == 1:
                u, v = co.x, co.z
            else:
                u, v = co.x, co.y
            # metres -> [0,1] (1 UV unit = 5 m) so the exporter can quantise; the app scales textures back
            uv[li].uv = (0.5 + u * scale * 0.2, 0.5 + v * scale * 0.2)


# ---------------------------------------------------------------- primitives (as MB)
def mb_box(c, s, m, bevel=0.0):
    """Axis-aligned box centred at c with size s. bevel>0 chamfers all edges."""
    o = MB()
    cx, cy, cz = c
    hx, hy, hz = s[0] / 2, s[1] / 2, s[2] / 2
    if bevel <= 0:
        for z in (-hz, hz):
            for y in (-hy, hy):
                for x in (-hx, hx):
                    o.add_v((cx + x, cy + y, cz + z))
        for f in ((0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)):
            o.add_f(f, m)
        return o
    # chamfered box via bmesh bevel
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((cx + v.co.x * s[0], cy + v.co.y * s[1], cz + v.co.z * s[2]))
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=2, affect='EDGES', profile=0.5)
    return mb_from_bm(bm, m)


def mb_from_bm(bm, m):
    o = MB()
    bm.verts.index_update()
    for v in bm.verts:
        o.add_v(v.co)
    for f in bm.faces:
        o.add_f([v.index for v in f.verts], m)
    bm.free()
    return o


def mb_cyl(p0, p1, r, m, seg=16, cap=True, r1=None, cap_m=None):
    """Cylinder (or cone with r1) between points p0 and p1."""
    o = MB()
    p0, p1 = Vector(p0), Vector(p1)
    ax = (p1 - p0)
    L = ax.length
    ax.normalize()
    t = ax.orthogonal().normalized()
    b = ax.cross(t)
    r1 = r if r1 is None else r1
    for k in range(seg):
        a = 2 * math.pi * k / seg
        d = t * math.cos(a) + b * math.sin(a)
        o.add_v(p0 + d * r)
        o.add_v(p1 + d * r1)
    for k in range(seg):
        k2 = (k + 1) % seg
        o.add_f((2 * k, 2 * k2, 2 * k2 + 1, 2 * k + 1), m)
    if cap:
        o.add_f([2 * k for k in reversed(range(seg))], cap_m or m)
        o.add_f([2 * k + 1 for k in range(seg)], cap_m or m)
    return o


def mb_tube(p0, p1, r_out, r_in, m, seg=20, m_in=None):
    """Hollow tube (pipe/exhaust tip)."""
    o = MB()
    p0, p1 = Vector(p0), Vector(p1)
    ax = (p1 - p0).normalized()
    t = ax.orthogonal().normalized()
    b = ax.cross(t)
    for k in range(seg):
        a = 2 * math.pi * k / seg
        d = t * math.cos(a) + b * math.sin(a)
        o.add_v(p0 + d * r_out)   # 4k
        o.add_v(p1 + d * r_out)   # 4k+1
        o.add_v(p0 + d * r_in)    # 4k+2
        o.add_v(p1 + d * r_in)    # 4k+3
    for k in range(seg):
        k2 = (k + 1) % seg
        a, b_ = 4 * k, 4 * k2
        o.add_f((a, b_, b_ + 1, a + 1), m)            # outer
        o.add_f((a + 3, b_ + 3, b_ + 2, a + 2), m_in or m)  # inner
        o.add_f((a + 1, b_ + 1, b_ + 3, a + 3), m)    # rim at p1
        o.add_f((a + 2, b_ + 2, b_, a), m)            # rim at p0
    return o


def mb_lathe(profile, m, seg=32, axis='x', center=(0, 0, 0), mats=None, close=False):
    """Revolve a 2D profile [(r, a), ...] around an axis. a = position along axis."""
    o = MB()
    cx, cy, cz = center
    n = len(profile)
    for k in range(seg):
        ang = 2 * math.pi * k / seg
        c, s = math.cos(ang), math.sin(ang)
        for (r, a) in profile:
            if axis == 'x':
                o.add_v((cx + a, cy + r * c, cz + r * s))
            elif axis == 'y':
                o.add_v((cx + r * c, cy + a, cz + r * s))
            else:
                o.add_v((cx + r * c, cy + r * s, cz + a))
    rng = n if close else n - 1
    for k in range(seg):
        k2 = (k + 1) % seg
        for i in range(rng):
            i2 = (i + 1) % n
            mm = mats[i] if mats else m
            o.add_f((k * n + i, k2 * n + i, k2 * n + i2, k * n + i2), mm)
    return o


def mb_extrude_poly(poly, z0, z1, m, plane='xz', at=0.0, m_side=None):
    """Extrude a 2D polygon (CCW) between depth z0..z1. plane 'xz' -> depth along y (at + z),
    plane 'xy' -> depth along z, plane 'yz' -> depth along x."""
    o = MB()
    n = len(poly)

    def P(u, v, d):
        if plane == 'xz':
            return (u, at + d, v)
        if plane == 'xy':
            return (u, v, at + d)
        return (at + d, u, v)
    for (u, v) in poly:
        o.add_v(P(u, v, z0))
    for (u, v) in poly:
        o.add_v(P(u, v, z1))
    o.add_f(list(range(n)), m)
    o.add_f([n + i for i in reversed(range(n))], m)
    for i in range(n):
        j = (i + 1) % n
        o.add_f((i, n + i, n + j, j), m_side or m)
    # fix orientation later via recalc
    return o


def mb_sweep(path, profile_fn, m, closed_profile=True, cap=False, mats=None):
    """Sweep: path is list of (point, tangent, up). profile_fn(i) -> list of 2D (u along side, v along up).
    Returns MB grid."""
    o = MB()
    rows = []
    for i, (p, t, up) in enumerate(path):
        p, t, up = Vector(p), Vector(t).normalized(), Vector(up)
        side = t.cross(up).normalized()
        up = side.cross(t).normalized()
        prof = profile_fn(i)
        row = []
        for (u, v) in prof:
            row.append(o.add_v(p + side * u + up * v))
        rows.append(row)
    n = len(rows[0])
    rng = n if closed_profile else n - 1
    for i in range(len(rows) - 1):
        for k in range(rng):
            k2 = (k + 1) % n
            mm = mats[k] if mats else m
            o.add_f((rows[i][k], rows[i][k2], rows[i + 1][k2], rows[i + 1][k]), mm)
    if cap:
        o.add_f(list(reversed(rows[0])), m)
        o.add_f(list(rows[-1]), m)
    return o


def recalc_normals(ob, inside=False):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if inside:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(ob.data)
    bm.free()


def apply_mods(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev)
    old = ob.data
    ob.modifiers.clear()
    ob.data = me
    me.name = ob.name
    if old.users == 0:
        bpy.data.meshes.remove(old)


def tri_count(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


def tyre_of(m):
    """The tyre at a wheel mount: cars with wider rears have a TyreRear."""
    rear = bpy.data.objects.get('TyreRear')
    return rear if rear is not None and m.y < 0 else bpy.data.objects['Tyre']

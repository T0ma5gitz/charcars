"""Bespoke body kits: three per car, each a one-piece reshape of the whole car below the belt line.

A kit is built from the car's own panels (body, wheel wells, doors, bonnet, boot) and a set of the
car's own part designs (bumpers, bonnet, grille, lamps, splitter, skirts, spoiler, exhaust), all
pushed through one smooth space warp: wide arches that swell out of the doors and quarters, a
longer, lower or bluffer nose, a stretched or ducktailed tail, dropped sills, a bonnet bulge or
side scallops. Because every panel goes through the same warp, the pieces still meet edge to edge,
so the kit reads as one continuous new shell; kit-only parts (canards, mud flaps, a
spot-lamp bar) are then fitted to the warped surface.

Above the belt the warp is zero, so the glass, cabin, roof parts and convertible tops are untouched.
Pieces that open are built per hinge (slots kitdoor_l/_r, kitrdoor_l/_r, kitbonnet, kitboot), so
doors, bonnet and boot still open. The main piece carries:
  hide   - fixed objects the kit stands in for (the stock body shell, doors, boot, handles)
  slots  - part slots it overrides (the app hides them and locks their menus)
  track  - how far the wheels move out under the arches
"""
import math
import numpy as np
import bpy
import bmesh
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
import cc_lib as L
from cc_lib import MB, mb_box, mb_cyl, kfs
from cc_spec import C, CAR

OVERRIDES = ['fbumper', 'rbumper', 'diffuser', 'bonnet', 'splitter', 'grille', 'skirts', 'arches', 'spoiler', 'headlight',
             'taillight', 'exhaust']
PIECE_SLOTS = ['kit', 'kitdoor_l', 'kitdoor_r', 'kitrdoor_l', 'kitrdoor_r', 'kitbonnet', 'kitboot']

# style presets; per-car designs below pick parts and tune them
WIDE = dict(flare=dict(A=0.085, shape=4.0, rin=0.02, rout=0.20), sill=dict(dx=0.07, dz=0.03),
            nose=dict(dy=0.10, dam=0.045), tail=dict(dy=0.06, dif=0.02))
SPEED = dict(flare=dict(A=0.045, shape=2.0, rin=0.0, rout=0.26), sill=dict(dx=0.03, dz=0.015),
             nose=dict(dy=0.16, drop=0.05, pinch=0.05, dam=0.015), tail=dict(dy=0.12), scallop=dict(d=0.03))
RALLY = dict(flare=dict(A=0.06, shape=5.0, rin=0.03, rout=0.15), width=0.02,
             nose=dict(dy=0.05, dam=-0.035), tail=dict(dy=0.03, dif=-0.03), bulge=dict(h=0.025, w=0.22))


def _kit(base, **kw):
    d = {k: dict(v) if isinstance(v, dict) else v for k, v in base.items()}
    for k, v in kw.items():
        if isinstance(v, dict) and isinstance(d.get(k), dict):
            d[k].update(v)
        else:
            d[k] = v
    return d


KITS = {
    'badger': [
        dict(code='k1', label='Desert Raid', track=0.05, addons=['flaps', 'rivets', 'snorkel'],      # wide, square and high at both ends
             parts=dict(fbumper='fb05', rbumper='rb04', diffuser='df04', bonnet='bn03', grille='gr01', headlight='hl01', taillight='tl01',
                        spoiler='sp08', splitter='fs09', skirts='sk08', arches='ar00', exhaust='ex03'),
             warp=_kit(RALLY, flare=dict(A=0.080, shape=4.0, rin=0.02, rout=0.15), nose=dict(dy=0.02, dam=-0.030), tail=dict(dy=0.0, dif=-0.03), bulge=dict(h=0.0, w=0.3))),
        dict(code='k2', label='Mud Monster', track=0.05, addons=['rivets', 'snorkel'],               # everything bolted on, everything black
             parts=dict(fbumper='fb01', rbumper='rb05', diffuser='df09', bonnet='bn09', grille='gr08', headlight='hl07', taillight='tl08',
                        spoiler='sp00', splitter='fs05', skirts='sk01', arches='ar00', exhaust='ex06'),
             warp=_kit(WIDE, flare=dict(A=0.090, shape=6.0, rin=0.02, rout=0.12), nose=dict(dy=0.0, dam=0.0), tail=dict(dy=0.0, dif=0.0), sill=dict(dx=0.03, dz=0.0))),
        dict(code='k3', label='Kerb King', track=0.045, addons=[],                        # the town car: smooth, wide, one colour
             parts=dict(fbumper='fb04', rbumper='rb02', diffuser='df03', bonnet='bn02', grille='gr02', headlight='hl02', taillight='tl02',
                        spoiler='sp01', splitter='fs07', skirts='sk06', arches='ar00', exhaust='ex05'),
             warp=_kit(WIDE, flare=dict(A=0.070, shape=2.6, rin=0.01, rout=0.22), nose=dict(dy=0.05, dam=0.03), tail=dict(dy=0.02, dif=0.02), sill=dict(dx=0.05, dz=0.02))),
    ],
    'razor': [
        dict(code='k1', label='Outrun', track=0.03, addons=['strakes'],          # longer, lower, bladed from end to end
             parts=dict(fbumper='fb05', rbumper='rb01', diffuser='df03', bonnet='bn02', grille='gr02', headlight='hl06', taillight='tl00',
                        spoiler='sp01', splitter='fs01', skirts='sk01', arches='ar00', exhaust='ex04'),
             warp=_kit(SPEED, nose=dict(dy=0.14, drop=0.02, pinch=0.04, dam=0.01), tail=dict(dy=0.10, duck=0.025), scallop=dict(d=0.0))),
        dict(code='k2', label='Turbo Wedge', track=0.06, addons=['rivets'],       # box-flared silhouette racer
             parts=dict(fbumper='fb01', rbumper='rb06', diffuser='df07', bonnet='bn03', grille='gr05', headlight='hl03', taillight='tl03',
                        spoiler='sp05', splitter='fs05', skirts='sk02', arches='ar00', exhaust='ex03'),
             warp=_kit(WIDE, flare=dict(A=0.095, shape=6.0, rin=0.02, rout=0.15), nose=dict(dy=0.06, dam=0.03), tail=dict(dy=0.05, dif=0.0),
                       sill=dict(dx=0.05, dz=0.02))),
        dict(code='k3', label='Le Sarthe', track=0.04, addons=['canards'],        # twenty-four hours, long tail
             parts=dict(fbumper='fb04', rbumper='rb03', diffuser='df08', bonnet='bn09', grille='gr01', headlight='hl02', taillight='tl02',
                        spoiler='sp04', splitter='fs03', skirts='sk01', arches='ar00', exhaust='ex01'),
             warp=_kit(SPEED, flare=dict(A=0.060, shape=2.4, rin=0.0, rout=0.24), nose=dict(dy=0.10, drop=0.0, pinch=0.02, dam=0.02), tail=dict(dy=0.22, duck=0.0),
                       scallop=dict(d=0.0))),
    ],
    'muscle': [
        dict(code='k1', label='Aero Warrior', track=0.03, addons=['strakes'],     # a long shovel nose and the tall wing
             parts=dict(fbumper='fb03', rbumper='rb02', diffuser='df03', bonnet='bn01', grille='gr06', headlight='hl03', taillight='tl03',
                        spoiler='sp03', splitter='fs04', skirts='sk01', arches='ar00', exhaust='ex04'),
             warp=_kit(SPEED, nose=dict(dy=0.30, drop=0.11, pinch=0.07, dam=0.02), tail=dict(dy=0.05))),
        dict(code='k2', label='Quarter Mile', track=0.05, addons=['rivets'],
             parts=dict(fbumper='fb04', rbumper='rb09', diffuser='df01', bonnet='bn04', grille='gr09', headlight='hl01', taillight='tl01',
                        spoiler='sp04', splitter='fs00', skirts='sk00', arches='ar00', exhaust='ex03'),
             warp=_kit(WIDE, flare=dict(A=0.075, shape=3.0, rin=0.02, rout=0.18), nose=dict(dy=0.03, dam=0.0),
                       tail=dict(dy=0.0, dif=0.0, duck=0.03), sill=dict(dx=0.02, dz=0.0))),
        dict(code='k3', label='Wasteland', track=0.045, addons=['flaps', 'rivets'],
             parts=dict(fbumper='fb05', rbumper='rb03', diffuser='df01', bonnet='bn09', grille='gr07', headlight='hl07', taillight='tl08',
                        spoiler='sp00', splitter='fs08', skirts='sk09', arches='ar00', exhaust='ex06'),
             warp=_kit(RALLY, nose=dict(dy=0.03, dam=-0.03))),
    ],
    'hatch': [
        dict(code='k1', label='Super Silhouette', track=0.06, addons=[],   # its bumper carries the dive planes
             parts=dict(fbumper='fb09', rbumper='rb08', diffuser='df09', bonnet='bn09', grille='gr07', headlight='hl03', taillight='tl09',
                        spoiler='sp08', splitter='fs07', skirts='sk08', arches='ar00', exhaust='ex07'),
             warp=_kit(WIDE)),
        dict(code='k2', label='Shark Speedline', track=0.03, addons=['strakes'],
             parts=dict(fbumper='fb03', rbumper='rb05', diffuser='df05', bonnet='bn04', grille='gr04', headlight='hl09', taillight='tl06',
                        spoiler='sp01', splitter='fs04', skirts='sk06', arches='ar00', exhaust='ex04'),
             warp=_kit(SPEED)),
        dict(code='k3', label='Gravel Raid', track=0.04, addons=['flaps', 'spots'],
             parts=dict(fbumper='fb04', rbumper='rb04', diffuser='df02', bonnet='bn05', grille='gr09', headlight='hl07', taillight='tl04',
                        spoiler='sp07', splitter='fs08', skirts='sk05', arches='ar00', exhaust='ex06'),
             warp=_kit(RALLY)),
    ],
    'saloon': [
        # four doors leave little side between the arches: bolt-on overfenders round the wheels, flat
        # doors and a skirt shelf under them, rather than one swell along the whole side
        dict(code='k1', label='Drift Missile', track=0.06, addons=['canards', 'rivets'],
             parts=dict(fbumper='fb04', rbumper='rb06', diffuser='df08', bonnet='bn04', grille='gr01', headlight='hl02', taillight='tl01',
                        spoiler='sp04', splitter='fs06', skirts='sk07', arches='ar00', exhaust='ex03'),
             warp=_kit(WIDE, flare=dict(A=0.08, shape=5.0, rin=0.02, rout=0.12), sill=dict(dx=0.0, dz=0.0),
                       shelf=dict(dx=0.065, h=0.06), seam=(0.015, 0.075), ledge=0.06,
                       tail=dict(dy=0.06, dif=0.02, duck=0.04))),
        dict(code='k2', label='Autobahn Longtail', track=0.025, addons=['strakes'],
             parts=dict(fbumper='fb02', rbumper='rb01', diffuser='df04', bonnet='bn06', grille='gr04', headlight='hl03', taillight='tl03',
                        spoiler='sp03', splitter='fs05', skirts='sk06', arches='ar00', exhaust='ex04'),
             warp=_kit(SPEED, tail=dict(dy=0.14, duck=0.04))),
        dict(code='k3', label='Group A Rally', track=0.04, addons=['flaps', 'spots'],
             parts=dict(fbumper='fb05', rbumper='rb03', diffuser='df02', bonnet='bn03', grille='gr05', headlight='hl07', taillight='tl04',
                        spoiler='sp09', splitter='fs08', skirts='sk05', arches='ar00', exhaust='ex06'),
             warp=_kit(RALLY)),
    ],
    'coupe': [
        dict(code='k1', label='Time Attack Widebody', track=0.06, addons=[],   # its bumper carries the dive planes
             parts=dict(fbumper='fb09', rbumper='rb09', diffuser='df09', bonnet='bn09', grille='gr08', headlight='hl05', taillight='tl09',
                        spoiler='sp08', splitter='fs07', skirts='sk08', arches='ar00', exhaust='ex02'),
             warp=_kit(WIDE, tail=dict(dy=0.06, dif=0.02, duck=0.03))),
        dict(code='k2', label='Fox Longtail', track=0.03, addons=['strakes'],
             parts=dict(fbumper='fb04', rbumper='rb05', diffuser='df05', bonnet='bn07', grille='gr06', headlight='hl03', taillight='tl06',
                        spoiler='sp07', splitter='fs04', skirts='sk06', arches='ar00', exhaust='ex04'),
             warp=_kit(SPEED, tail=dict(dy=0.15, duck=0.05))),
        dict(code='k3', label='Safari Roadster', track=0.04, addons=['flaps', 'spots'],
             parts=dict(fbumper='fb06', rbumper='rb03', diffuser='df01', bonnet='bn05', grille='gr09', headlight='hl01', taillight='tl04',
                        spoiler='sp02', splitter='fs08', skirts='sk09', arches='ar00', exhaust='ex06'),
             warp=_kit(RALLY)),
    ],
}


# ---------------------------------------------------------------- the warp
def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def kfs_np(keys, x):
    xs = np.array([k[0] for k in keys]); ys = np.array([k[1] for k in keys])
    i = np.clip(np.searchsorted(xs, x) - 1, 0, len(xs) - 2)
    t = np.clip((x - xs[i]) / (xs[i + 1] - xs[i]), 0, 1)
    t = t * t * (3 - 2 * t)
    return ys[i] + (ys[i + 1] - ys[i]) * t


def door_seam(y, ahead=(0.02, 0.13)):
    """1 away from the doors' leading edges, easing to 0 over them: a door swings out past the panel
    ahead of it, so the two must not be pushed out there. `ahead` is the ramp back up on the panel
    ahead of the gap."""
    m = np.ones_like(y)
    for D in [C.DOOR_FRONT_Y] + ([C.RDOOR_FRONT_Y] if getattr(C, 'REAR_DOORS', False) else []):
        m = m * (1 - ss(D - 0.20, D - 0.07, y) * (1 - ss(D + ahead[0], D + ahead[1], y)))
    return m


def bump(u):
    u = np.minimum(np.abs(u), 1.0)
    return (1 - u * u) ** 2


class Warp:
    """p -> p + D(p) for points in car space (Blender axes: x right, y forward, z up)."""

    def __init__(self, w, track):
        self.w, self.track = w, track
        self.yF, self.yR, self.az, self.R = C.WHEELBASE_F, C.WHEELBASE_R, C.AXLE_Z, C.ARCH_R
        self.nose, self.tail = C.NOSE_Y, C.TAIL_Y
        self.tx = C.TRACK_X
        self.bonnet_y = C.WHEELBASE_F - 0.5

    def __call__(self, P):
        P = np.asarray(P, dtype=np.float64)
        x, y, z = P[:, 0], P[:, 1], P[:, 2]
        ax, sx = np.abs(x), np.sign(x)
        w = self.w
        zb = kfs_np(C.ZBELT, y)
        hw = kfs_np(C.W, y)
        zs = kfs_np(C.ZSILL, y)
        lo = w.get('ledge', 0.0)                            # drops the swell's top edge below the shoulder
        low = 1 - ss(zb - 0.15 - lo, zb - 0.045 - lo, z)    # sides below the belt
        if getattr(C, 'ARCH_WRAP', False):
            # a low nose has the top of its front arch right under the belt: there the swell carries on over
            # the wheel, and dies away inwards across the wing (xr) instead of upwards
            over = (1 - ss(self.R + 0.02, self.R + 0.16, np.abs(y - self.yF))) * ss(C.DOOR_FRONT_Y + 0.05, C.DOOR_FRONT_Y + 0.18, y)
            low = np.maximum(low, over * (1 - ss(zb + 0.03, zb + 0.12, z)))
        under = 1 - ss(zb - 0.005, zb + 0.07, z)          # everything up to just over the belt
        xr = ss(self.tx - 0.10, self.tx + 0.08, ax)        # the wheel wells' inner walls stay put
        dx, dy, dz = np.zeros_like(x), np.zeros_like(x), np.zeros_like(x)
        out = []
        if 'flare' in w:
            f = w['flare']
            n = f['shape']
            for ay in (self.yF, self.yR):
                rho = (np.abs(y - ay) ** n + np.abs(z - self.az) ** n) ** (1 / n)
                out.append(f['A'] * (1 - ss(self.R + f['rin'], self.R + f['rout'], rho)))
        if 'sill' in w:
            s = w['sill']
            between = ss(self.yR + self.R * 0.4, self.yR + self.R + 0.15, y) * (1 - ss(self.yF - self.R - 0.15, self.yF - self.R * 0.4, y))
            m = (1 - ss(zs + 0.02, zs + 0.20, z))
            out.append(s['dx'] * m * np.maximum(between, 0.0) + 0 * x)
            dz -= s['dz'] * m * between * xr * door_seam(y, w.get('seam', (0.02, 0.13)))
        if w.get('width'):
            out.append(w['width'] * np.ones_like(x))
        p = 6.0
        if out:
            o = sum(np.maximum(t, 0) ** p for t in out) ** (1 / p)
            # the front doors swing out past the wings: the swell eases in to their leading edge
            o = o * door_seam(y, w.get('seam', (0.02, 0.13)))
        else:
            o = np.zeros_like(x)
        if 'shelf' in w:
            # a side-skirt shelf under the doors' bottom edge: it meets the flares, the doors stay flat
            sh = w['shelf']
            along = ss(self.yR + self.R - 0.10, self.yR + self.R + 0.02, y) * (1 - ss(self.yF - self.R - 0.02, self.yF - self.R + 0.10, y))
            o = (o ** p + (sh['dx'] * along * (1 - ss(zs - sh.get('h', 0.07), zs - 0.004, z))) ** p) ** (1 / p)
        dx += sx * o * xr * low
        if 'nose' in w:
            nn = w['nose']
            u = ss(self.yF + self.R + 0.02, self.nose, y)
            m = under
            dy += nn.get('dy', 0) * u * m
            lowz = 1 - ss(zs + 0.04, zs + 0.30, z)
            dz -= nn.get('dam', 0) * u * lowz
            dz -= nn.get('drop', 0) * u ** 1.5 * ss(zs + 0.20, zb, z) * m
            dx -= sx * nn.get('pinch', 0) * u ** 2 * np.clip(ax / np.maximum(hw, 0.3), 0, 1) * m
        if 'tail' in w:
            t = w['tail']
            u = ss(self.yR - self.R - 0.02, self.tail, y)
            dy -= t.get('dy', 0) * u * under
            lowz = 1 - ss(zs + 0.04, zs + 0.30, z)
            dz -= t.get('dif', 0) * u * lowz
            band = ss(zb - 0.12, zb - 0.01, z) * (1 - ss(zb + 0.02, zb + 0.09, z))
            dz += t.get('duck', 0) * u ** 2 * band
        if 'bulge' in w:
            b = w['bulge']
            hb = self.bonnet_y      # the bonnet's hinge line: its back edge must still swing clear
            win = ss(hb + 0.10, hb + 0.34, y) * (1 - ss(self.nose - 0.40, self.nose - 0.18, y))
            dz += b['h'] * bump(x / b['w']) * win * ss(zb - 0.10, zb - 0.03, z) * under
        if 'scallop' in w:
            s = w['scallop']
            yc = self.yR + self.R + 0.30
            zc = (self.az + kfs(C.ZBELT, yc)) / 2
            dx -= sx * s['d'] * bump((y - yc) / 0.26) * bump((z - zc) / 0.13) * ss(0.55, 0.80, ax)
        return np.stack([x + dx, y + dy, z + dz], axis=1)

    def point(self, p):
        return Vector(self(np.array([tuple(p)]))[0])


# ---------------------------------------------------------------- meshes
def mesh_children(ob):
    out = [ob] if ob.type == 'MESH' else []
    for c in ob.children:
        out += mesh_children(c)
    return out


def warped_mb(objs, W):
    """All of objs' faces in car space, warped, as one MB (materials by name, windings kept)."""
    bpy.context.view_layer.update()
    o = MB()
    for ob in objs:
        me = ob.data
        n = len(me.vertices)
        if not n or not me.polygons:
            continue
        co = np.empty(n * 3); me.vertices.foreach_get('co', co); co = co.reshape(n, 3)
        M = np.array(ob.matrix_world)
        co = co @ M[:3, :3].T + M[:3, 3]
        if ob.name == 'ArchLiners' and W is not IDENT and getattr(C, 'ARCH_WRAP', False):
            # the liner's rim sits just outside the arch's edge, behind the skin; where the swell makes the
            # skin lean in over the wheel it would come through, so it goes just inside the edge instead
            for ay in (C.WHEELBASE_F, C.WHEELBASE_R):
                rho = np.hypot(co[:, 1] - ay, co[:, 2] - C.AXLE_Z)
                rim = np.abs(rho - C.ARCH_R - 0.003) < 0.0008
                co[rim, 1] = ay + (co[rim, 1] - ay) * (C.ARCH_R - 0.003) / rho[rim]
                co[rim, 2] = C.AXLE_Z + (co[rim, 2] - C.AXLE_Z) * (C.ARCH_R - 0.003) / rho[rim]
        co = W(co)
        flip = ob.matrix_world.determinant() < 0
        names = [m.name if m else 'trim_black' for m in me.materials] or ['trim_black']
        off = len(o.v)
        o.v.extend(map(tuple, co.tolist()))
        for p in me.polygons:
            f = [off + i for i in p.vertices]
            o.f.append(tuple(reversed(f)) if flip else tuple(f))
            o.fm.append(names[p.material_index] if p.material_index < len(names) else names[0])
    return o


def outward(o):
    """o with its faces turned outwards (for the add-ons; the warped parts keep their own windings, as
    a recalculation guesses wrong on open panels and turns whole boot lids inside out)."""
    bm = bmesh.new()
    vs = [bm.verts.new(v) for v in o.v]
    out = MB()
    out.v = [tuple(v) for v in o.v]
    bm.verts.index_update()
    for f, m in zip(o.f, o.fm):
        try:
            face = bm.faces.new([vs[i] for i in f])
        except ValueError:
            continue
        face.material_index = len(out.fm)
        out.fm.append(m)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    out.f = [tuple(v.index for v in f.verts) for f in sorted(bm.faces, key=lambda f: f.material_index)]
    bm.free()
    return out


def bvh_mb(o):
    return BVHTree.FromPolygons([Vector(v) for v in o.v], [list(f) for f in o.f])


def skin_x(bvh, side, y, z):
    hit = bvh.ray_cast(Vector((side * 2.0, y, z)), Vector((-side, 0, 0)), 3.0)
    return hit[0].x if hit[0] is not None else None


def underside_z(bvh, x, y, z0=0.02):
    hit = bvh.ray_cast(Vector((x, y, z0)), Vector((0, 0, 1)), 1.2)
    return hit[0].z if hit[0] is not None else None


def front_y(bvh, x, z):
    hit = bvh.ray_cast(Vector((x, 4.0, z)), Vector((0, -1, 0)), 4.0)
    return hit[0].y if hit[0] is not None else None


def rear_y(bvh, x, z):
    hit = bvh.ray_cast(Vector((x, -4.0, z)), Vector((0, 1, 0)), 4.0)
    return hit[0].y if hit[0] is not None else None


# ---------------------------------------------------------------- kit-only parts
def canards(bvh, W):
    """Two dive planes on each front corner, rooted into the bumper's side."""
    o = MB()
    y0 = W.point((0, C.NOSE_Y - 0.16, 0.4)).y
    for s in (-1, 1):
        for k, (z, dy) in enumerate(((0.36, 0.0), (0.45, -0.04))):
            y = y0 + dy
            x = skin_x(bvh, s, y, z)
            if x is None:
                continue
            # each root corner is set into the skin where the skin actually is (the corner curves
            # away towards the nose, so one sample left the front of the plane floating)
            def root(yy, zz):
                xx = skin_x(bvh, s, yy, zz)
                return (x if xx is None else xx) - s * 0.014
            tipx = x + s * 0.075 - s * 0.01 * k
            rf, rb = root(y + 0.07, z + 0.012), root(y - 0.08, z - 0.022)
            pts = [(rf, y + 0.07, z + 0.012), (tipx, y + 0.045, z + 0.022), (tipx, y - 0.06, z - 0.01), (rb, y - 0.08, z - 0.022)]
            ids = [o.add_v(p) for p in pts] + [o.add_v((p[0], p[1], p[2] - 0.006)) for p in pts]
            for f in ((0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)):
                q = tuple(ids[i] for i in f)
                o.add_f(q if s > 0 else tuple(reversed(q)), 'carbon')
    return o


def flaps(bvh, W, track):
    """Rubber mud flaps behind every wheel."""
    o = MB()
    for ay in (C.WHEELBASE_F, C.WHEELBASE_R):
        y = ay - C.ARCH_R - 0.035
        for s in (-1, 1):
            xc = s * (C.TRACK_X + track)
            zt = [underside_z(bvh, xc + dx, y) for dx in (-0.08, 0.0, 0.08)]
            zt = [z for z in zt if z is not None and z < 0.6]
            top = (min(zt) if zt else 0.32) + 0.012
            o.extend(mb_box((xc, y, (0.075 + top) / 2), (0.19, 0.008, top - 0.075), 'rubber'))
            o.extend(mb_box((xc, y + 0.006, 0.105), (0.17, 0.006, 0.02), 'trim_satin'))
    return o


def rivets(bvh, W, k):
    """Bolt heads round each overfender, just inside its lip (none on the opening doors)."""
    o = MB()
    f = k['warp']['flare']
    n, r = f['shape'], C.ARCH_R + f['rin'] + 0.012
    gaps = [(C.DOOR_REAR_Y, C.DOOR_FRONT_Y)] + ([(C.RDOOR_REAR_Y, C.RDOOR_FRONT_Y)] if getattr(C, 'REAR_DOORS', False) else [])
    for ay in (C.WHEELBASE_F, C.WHEELBASE_R):
        for i in range(13):
            a = math.pi * i / 12
            c, sn = math.cos(a), math.sin(a)
            y = ay + r * math.copysign(abs(c) ** (2 / n), c)
            z = C.AXLE_Z + r * abs(sn) ** (2 / n)
            if z < kfs(C.ZSILL, y) + 0.05 or any(g0 - 0.015 < y < g1 + 0.015 for g0, g1 in gaps):
                continue
            for s in (-1, 1):
                hit = bvh.ray_cast(Vector((s * 2.0, y, z)), Vector((-s, 0, 0)), 3.0)
                if hit[0] is None or abs(hit[0].x) < C.TRACK_X:      # (past the top of a low wing)
                    continue
                nrm = hit[1] if hit[1].x * s > 0 else Vector((s, 0, 0))
                o.extend(mb_cyl(hit[0] - nrm * 0.002, hit[0] + nrm * 0.0045, 0.0075, 'metal', seg=8, r1=0.005))
    return o


def spots(bvh, W):
    """A bar of four round spot lamps across the front."""
    o = MB()
    z = 0.47
    ys = [front_y(bvh, x, z) for x in (-0.3, 0.0, 0.3)]
    ys = [y for y in ys if y is not None]
    if not ys:
        return o
    y = max(ys) + 0.045
    o.extend(mb_cyl((-0.56, y, z - 0.05), (0.56, y, z - 0.05), 0.012, 'metal_dark', seg=10))
    for x in (-0.47, -0.17, 0.17, 0.47):
        o.extend(mb_box((x, y - 0.005, z - 0.03), (0.02, 0.02, 0.04), 'metal_dark'))
        o.extend(mb_cyl((x, y - 0.035, z), (x, y + 0.03, z), 0.068, 'trim_black', seg=20))
        o.extend(mb_cyl((x, y + 0.03, z), (x, y + 0.036, z), 0.058, 'lamp_led', seg=20))
    # the bar's feet into the bumper
    for x in (-0.3, 0.3):
        fy = front_y(bvh, x, z - 0.05)
        if fy is not None:
            o.extend(mb_box((x, (fy + y) / 2 - 0.006, z - 0.05), (0.03, y - fy + 0.03, 0.025), 'metal_dark'))
    return o


def snorkel_on(parts):
    from var_badger import snorkel
    from cc_details import bvh_of
    return snorkel(bvh_of([parts['body']]), -1)


def strakes(bvh, bvh0, W):
    """Three blades across each side scallop, flush with the old skin: the hollow reads as an intake."""
    o = MB()
    yc = W.yR + W.R + 0.30
    zc = (W.az + kfs(C.ZBELT, yc)) / 2
    for s in (-1, 1):
        for dz in (-0.055, 0.0, 0.055):
            z = zc + dz
            rows = []
            for i in range(13):
                y = yc - 0.17 + 0.34 * i / 12
                xo, xw = skin_x(bvh0, s, y, z), skin_x(bvh, s, y, z)
                if xo is None or xw is None:
                    continue
                xi = xw - s * 0.008
                xo = xo if abs(xo) > abs(xw) + 0.004 else xw + s * 0.004
                rows.append([o.add_v((xi, y, z - 0.006)), o.add_v((xo, y, z - 0.006)),
                             o.add_v((xo, y, z + 0.006)), o.add_v((xi, y, z + 0.006))])
            for a, b in zip(rows, rows[1:]):
                for k in range(4):
                    f = (a[k], a[(k + 1) % 4], b[(k + 1) % 4], b[k])
                    o.add_f(f if s > 0 else tuple(reversed(f)), 'trim_black')
            if rows:
                o.add_f(tuple(rows[0]) if s < 0 else tuple(reversed(rows[0])), 'trim_black')
                o.add_f(tuple(reversed(rows[-1])) if s < 0 else tuple(rows[-1]), 'trim_black')
    return o


# ---------------------------------------------------------------- build
IDENT = lambda P: np.asarray(P, dtype=np.float64)
MBS = {}     # code -> piece -> (kit MB, the same faces unwarped), both in car space, for the checks


def variant(slots, slot, code):
    return bpy.data.objects[slot + '__' + code]


def build_kits(root, parts, slots, add_variant):
    """Kit slots and pieces; returns the kit designs built."""
    hinges = parts['hinges']
    pieces = {'kit': root, 'kitbonnet': hinges['bonnet'], 'kitboot': hinges['boot']}
    doors = [d for d in ('door_l', 'door_r', 'rdoor_l', 'rdoor_r') if d in hinges]
    for d in doors:
        pieces['kit' + d] = hinges[d]
    for k, parent in pieces.items():
        slots[k] = L.empty('Slot_' + k, parent.matrix_world.translation, parent)
    obj = bpy.data.objects
    shell = [parts['body'], obj['ArchLiners']] + [obj[n] for n in ('GrilleCavity', 'FaceTunnel', 'TailTunnel') if n in obj]
    # the floor, engine bay and cabin tub go through the warp too (as their own pieces, which the
    # stance check treats like the stock ones: only their ground clearance counts)
    ground = [obj[n] for n in ('Underside', 'EngineBay', 'Interior')]
    skins = {d: [parts[d]] + [o for o in mesh_children(hinges[d]) if o.name.startswith('Handle_')] for d in doors}
    hide = [o.name for o in shell + ground] + [o.name for d in doors for o in skins[d]] + [parts['boot'].name] + [o.name for o in parts.get('boot_extras', [])]
    built = []
    for k in KITS[CAR]:
        code, P = k['code'], k['parts']
        W = Warp(k['warp'], k['track'])
        W.bonnet_y = hinges['bonnet'].matrix_world.translation.y
        srcs = list(shell)
        for s in ('fbumper', 'rbumper', 'diffuser', 'splitter', 'grille', 'skirts', 'arches', 'headlight', 'taillight', 'exhaust'):
            if s == 'arches' and P[s] == 'ar00' and getattr(C, 'ARCH_WRAP', False):
                continue              # the stock arch's thin moulding breaks up over the swell
            got = mesh_children(variant(slots, s, P[s]))
            if s == 'diffuser':       # its outlets are filled in wherever this kit's exhaust doesn't come out
                lanes = variant(slots, 'exhaust', P['exhaust'])['lanes']
                got = [o for o in got if not (o.name.startswith('Fill_') and o.name[5] in lanes)]
            srcs += got
        main = warped_mb(srcs, W)
        MBS[code] = {'kit': (main, warped_mb(srcs, IDENT))}
        bvh = bvh_mb(main)
        gmb = {g.name: warped_mb([g], W) for g in ground}
        bvh0 = bvh_mb(MBS[code]['kit'][1])
        for a in k['addons']:
            main.extend(outward({'snorkel': lambda: snorkel_on(parts), 'canards': lambda: canards(bvh, W),
                         'flaps': lambda: flaps(bvh, W, k['track']), 'rivets': lambda: rivets(bvh, W, k), 'spots': lambda: spots(bvh, W), 'strakes': lambda: strakes(bvh, bvh0, W)}[a]()))
        ob = add_variant(slots['kit'], 'kit__' + code, None, main, k['label'],
                         {'track': k['track'], 'hide': ','.join(hide), 'slots': ','.join(OVERRIDES),
                          'parts': ','.join('%s:%s' % kv for kv in sorted(P.items()))}, recalc=False)
        for g in ground:
            gm = gmb[g.name]
            MBS[code]['ground:' + g.name] = (gm, warped_mb([g], IDENT))
            gm.to_obj('KitGround_%s__%s' % (g.name, code), parent=ob, recalc=False)
        pm = obj['PlateMount__' + P['fbumper']].matrix_world.translation
        L.empty('PlateMount__' + code, tuple(W.point(pm)), ob)
        for f in [c for c in variant(slots, 'exhaust', P['exhaust']).children if c.name.startswith('Flame__')]:
            e = L.empty('Flame__%s_%s' % (code, f.name.split('_')[-1]), tuple(W.point(f.matrix_world.translation)), ob)
            e['radius'] = f.get('radius', 0.035)
        srcs = {'kit' + d: skins[d] for d in doors}
        srcs['kitbonnet'] = mesh_children(variant(slots, 'bonnet', P['bonnet']))
        srcs['kitboot'] = [parts['boot']] + parts.get('boot_extras', []) + mesh_children(variant(slots, 'spoiler', P['spoiler']))
        made = {}
        for piece, src in srcs.items():
            mb = warped_mb(src, W)
            MBS[code][piece] = (mb, warped_mb(src, IDENT))
            made[piece] = add_variant(slots[piece], '%s__%s' % (piece, code), None, mb.extend(MB()), k['label'], recalc=False)
        boot = made['kitboot']
        pr = obj['PlateMount_R'].matrix_world.translation
        L.empty('PlateMountR__' + code, tuple(W.point(pr)), boot)
        built.append(k)
    return built


# ---------------------------------------------------------------- fitment
def _bvh(mb, M=None):
    V = [Vector(v) for v in mb.v]
    if M is not None:
        V = [M @ v for v in V]
    return BVHTree.FromPolygons(V, [list(f) for f in mb.f])


def check(parts, slots, record, ov, bvh_world, hinges, OPEN, hinge_matrix):
    """Every kit piece, with the opening ones closed and open, against its own other pieces, the
    cabin, glass, engine bay, floor and door fittings, and the tyres at the kit's track. Faces that
    already touched those parts on the stock car (the shell is welded to the floor and the engine
    bay, for one) are not counted: a check fails only on a contact the kit itself makes."""
    obj = bpy.data.objects
    doors = [d for d in ('door_l', 'door_r', 'rdoor_l', 'rdoor_r') if d in hinges]
    fixed_names = ['Glass_Fixed', 'Wipers'] + [n for n in ('Canopy', 'Glass_Canopy') if n in obj]
    fixed = {n: bvh_world([obj[n]]) for n in fixed_names}
    for d in doors:
        keep = [o for o in mesh_children(hinges[d]) if not o.name.startswith(('Handle_', 'Door_', 'RDoor_'))
                and '__' not in o.name]
        fixed['%s fittings' % d] = bvh_world(keep)
    tyre = lambda m: L.tyre_of(m)
    OPENM = {'kit' + d: hinge_matrix(hinges[d], *OPEN[d]) for d in doors}
    OPENM['kitbonnet'] = hinge_matrix(hinges['bonnet'], *OPEN['bonnet'])
    OPENM['kitboot'] = hinge_matrix(hinges['boot'], *OPEN['boot'])

    def new_pairs(a, b, a0, b0):
        """overlaps of a with b that a0 (a unwarped) with b0 did not already have"""
        if a is None or b is None:
            return []
        old = set(a0.overlap(b0)) if a0 is not None and b0 is not None else set()
        return [p for p in a.overlap(b) if p not in old]

    def where(mb, pairs):
        out = []
        for i, _ in pairs[:3]:
            if i < len(mb.f):
                c = sum((Vector(mb.v[j]) for j in mb.f[i]), Vector()) / len(mb.f[i])
                out.append('(%.2f %.2f %.2f %s)' % (c.x, c.y, c.z, mb.fm[i]))
        return ' '.join(out)

    for k in KITS[CAR]:
        code = k['code']
        lab = '%s %s' % (code, k['label'])
        P = {p: v for p, v in MBS[code].items() if not p.startswith('ground:')}
        G = {p[7:]: (_bvh(a), _bvh(b)) for p, (a, b) in MBS[code].items() if p.startswith('ground:')}
        states = {}       # (piece, state) -> (kit bvh, stock bvh, mb)
        for piece, (mb, mb0) in P.items():
            states[(piece, 'closed')] = (_bvh(mb), _bvh(mb0), mb)
            if piece in OPENM:
                states[(piece, 'open')] = (_bvh(mb, OPENM[piece]), _bvh(mb0, OPENM[piece]), mb)
        main, main0, mmb = states[('kit', 'closed')]
        bad = []
        for (piece, st), (b, b0, mb) in states.items():
            if piece == 'kit':
                continue
            pr = new_pairs(main, b, main0, b0)
            if pr:
                bad.append('%s %s:%d %s' % (piece, st, len(pr), where(mmb, pr)))
        record('kit %s: shell vs its doors, bonnet and boot (closed and open)' % lab, len(bad), ' | '.join(bad))
        if 'rdoor_l' in hinges:
            n = 0
            for s in 'lr':
                for st in ('open', 'closed'):
                    a, a0, _ = states[('kitdoor_' + s, st)]
                    b, b0, _ = states[('kitrdoor_' + s, st)]
                    n += len(new_pairs(a, b, a0, b0))
            record('kit %s: front doors vs rear doors (open and closed)' % lab, n)
        hits = []
        for (piece, st), (b, b0, mb) in states.items():
            for name, f in fixed.items():
                if name.startswith(piece[3:]) and 'fittings' in name:
                    continue          # a door's own card, mirror and glass ride with it
                pr = new_pairs(b, f, b0, f)
                if pr:
                    hits.append('%s %s/%s:%d %s' % (piece, st, name, len(pr), where(mb, pr)))
            for name, (g, g0) in G.items():
                pr = new_pairs(b, g, b0, g0)
                if piece == 'kit':     # the shell is welded to these: only the kit-only parts count
                    pr = [q for q in pr if q[0] >= len(P['kit'][1].f)]
                if pr:
                    hits.append('%s %s/%s:%d %s' % (piece, st, name, len(pr), where(mb, pr)))
        record('kit %s: every piece vs cabin, glass, engine bay, floor and door fittings' % lab, len(hits), ' | '.join(hits))
        tb = []
        for n in ('FL', 'FR', 'RL', 'RR'):
            m = obj['Wheel_' + n].matrix_world.translation
            sx = 1 if m.x > 0 else -1
            tb.append(bvh_world([tyre(m)], Matrix.Translation((m.x + sx * k['track'], m.y, m.z)) @ Matrix.Diagonal((sx, 1, 1, 1))))
        n = sum(len(t.overlap(states[(p, 'closed')][0])) for t in tb for p in P)
        record('kit %s: tyres (track +%.3f) vs every piece' % (lab, k['track']), n)

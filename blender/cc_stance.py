"""Stance limits: how far each part lets the body drop before anything touches a tyre or the ground.

The web app drops and rakes the body on its springs, cambers the wheels and changes the wheel size.
Plus-sizing keeps the tyre's outside diameter, so only drop, rake and camber move anything towards
anything else. For every variant (and the car's fixed parts) this finds the largest drop D at
three camber angles such that, with the body at

    (front drop, rear drop) = (D, D), (D, D - RAKE), (D - RAKE, D)

(slammed, slammed and raked either way: the app's rake only ever raises one end, by up to RAKE at
that axle) plus MARGIN for the engine's rocking, none of its faces cut a tyre at any arch kit's
track and none of its vertices goes below GROUND. Results are stored on each variant as the custom
property `drop` = [D at CAMBERS[0], D at CAMBERS[1], ...]; the app takes the smallest over the fitted
parts and interpolates between cambers.

The body's attitude for a (front, rear) drop is the same in Blender and in web/js/car.js
(`stanceMatrix` / `setStance`): pitch p = (dr - df) / (yf - yr) about a pivot on the centre line at
PIVOT_Z, then a lift l = -df - yf * p.
"""
import math
import numpy as np
import bpy
from mathutils import Matrix
from mathutils.bvhtree import BVHTree

PIVOT_Z = 0.36
CAMBERS = (0.0, 3.5, 7.0)   # degrees, negative camber (tops in)
RAKE = 0.05                 # metres an axle may be raised by the rake control
DCAP = 0.10                 # the most the suspension will ever drop
MARGIN = 0.005              # engine rock (the app scales it down as the car drops) and rounding
GROUND = 0.006


def stance_matrix(df, dr, yf, yr):
    p = (dr - df) / (yf - yr)
    lift = -df - yf * p
    return (Matrix.Translation((0, 0, lift + PIVOT_Z)) @ Matrix.Rotation(p, 4, 'X') @
            Matrix.Translation((0, 0, -PIVOT_Z)))


def camber_rot(deg):
    """Right-hand wheel (axle +X): the top leans in towards -X."""
    return Matrix.Rotation(math.radians(-deg), 4, 'Y')


def camber_lift(tyre_v, deg):
    """How far a cambered wheel rises so its lowest point stays on the ground (as car.js does)."""
    t = math.radians(deg)
    z2 = tyre_v[:, 0] * math.sin(t) + tyre_v[:, 2] * math.cos(t)
    return float(tyre_v[:, 2].min() - z2.min())


def _gather(obs):
    vs, polys, off = [], [], 0
    for ob in obs:
        if ob.type != 'MESH' or not len(ob.data.vertices):
            continue
        mw = np.array(ob.matrix_world)
        co = np.empty(len(ob.data.vertices) * 3)
        ob.data.vertices.foreach_get('co', co)
        co = co.reshape(-1, 3) @ mw[:3, :3].T + mw[:3, 3]
        vs.append(co)
        polys.extend([[off + i for i in p.vertices] for p in ob.data.polygons])
        off += len(co)
    if not vs:
        return None
    return np.concatenate(vs), polys


class PartSet:
    """A set of meshes, cropped to the faces that could ever reach a wheel."""

    def __init__(self, obs, wheel_zones, ground_only=()):
        g = _gather(obs)
        gg = _gather(list(ground_only))
        self.empty = g is None and gg is None
        if self.empty:
            return
        if g is None:
            V, polys = np.zeros((0, 3)), []
        else:
            V, polys = g
        allv = V if gg is None else np.concatenate([V, gg[0]])
        self.zmin = allv[:, 2]
        self.ys = allv[:, 1]
        keep = []
        for p in polys:
            P = V[p]
            for (x0, x1, y0, y1, z1) in wheel_zones:
                if (np.abs(P[:, 0]).max() >= x0 and np.abs(P[:, 0]).min() <= x1 and P[:, 1].max() >= y0
                        and P[:, 1].min() <= y1 and P[:, 2].min() <= z1):
                    keep.append(p)
                    break
        used = sorted({i for p in keep for i in p})
        remap = {o: n for n, o in enumerate(used)}
        self.V = V[used] if used else np.zeros((0, 3))
        self.P = [[remap[i] for i in p] for p in keep]

    def ground_ok(self, df, dr, yf, yr):
        p = (dr - df) / (yf - yr)
        lift = -df - yf * p
        # z' = lift + PIVOT + (y sin p + (z - PIVOT) cos p)
        z2 = lift + PIVOT_Z + self.ys * math.sin(p) + (self.zmin - PIVOT_Z) * math.cos(p)
        return z2.min() >= GROUND

    def bvh(self, M):
        if not self.P:
            return None
        m = np.array(M)
        v = self.V @ m[:3, :3].T + m[:3, 3]
        return BVHTree.FromPolygons(v.tolist(), self.P)


class Stance:
    def __init__(self, tracks):
        tyre = bpy.data.objects['Tyre']
        tv = np.empty(len(tyre.data.vertices) * 3)
        tyre.data.vertices.foreach_get('co', tv)
        self.tyre_v = tv.reshape(-1, 3)
        self.tyre_p = [list(p.vertices) for p in tyre.data.polygons]
        self.rear = None
        if 'TyreRear' in bpy.data.objects:
            me = bpy.data.objects['TyreRear'].data
            rv = np.empty(len(me.vertices) * 3)
            me.vertices.foreach_get('co', rv)
            self.rear = (rv.reshape(-1, 3), [list(p.vertices) for p in me.polygons])
        self.mounts = {}
        for n in ('FL', 'FR', 'RL', 'RR'):
            self.mounts[n] = bpy.data.objects['Wheel_' + n].matrix_world.translation.copy()
        self.yf = self.mounts['FR'].y
        self.yr = self.mounts['RR'].y
        self.lifts = [camber_lift(self.tyre_v, c) for c in CAMBERS]
        self._tyres = {}
        r = float(np.sqrt(self.tyre_v[:, 1] ** 2 + self.tyre_v[:, 2] ** 2).max())
        tx = self.mounts['FR'].x
        reach = r + DCAP + RAKE + 0.06
        self.zones = [(tx - 0.40, tx + 0.30, y - reach, y + reach, self.mounts['FR'].z + reach)
                      for y in (self.yf, self.yr)]
        self.tracks = sorted(set(round(t, 4) for t in tracks))

    def tyres(self, ci, track):
        key = (ci, round(track, 4))
        if key not in self._tyres:
            verts, polys = [], []
            for n, m in self.mounts.items():
                sx = 1 if m.x > 0 else -1
                M = (Matrix.Translation((m.x + sx * track, m.y, m.z + self.lifts[ci])) @
                     Matrix.Diagonal((sx, 1, 1, 1)) @ camber_rot(CAMBERS[ci]))
                mm = np.array(M)
                tv, tp = self.rear if self.rear and m.y < 0 else (self.tyre_v, self.tyre_p)
                v = tv @ mm[:3, :3].T + mm[:3, 3]
                off = len(verts)
                verts.extend(v.tolist())
                polys.extend([[off + i for i in p] for p in tp])
            self._tyres[key] = BVHTree.FromPolygons(verts, polys)
        return self._tyres[key]

    def ok(self, ps, D, ci, tracks):
        for df, dr in ((D, D), (D, D - RAKE), (D - RAKE, D)):
            df, dr = df + MARGIN, dr + MARGIN
            if not ps.ground_ok(df, dr, self.yf, self.yr):
                return False
            b = ps.bvh(stance_matrix(df, dr, self.yf, self.yr))
            if b is None:
                continue
            for t in tracks:
                if b.overlap(self.tyres(ci, t)):
                    return False
        return True

    def max_drop(self, ps, tracks):
        """[largest drop at each camber], 0.0 where even the stock height fails (reported)."""
        out = []
        if ps.empty:
            return [DCAP] * len(CAMBERS)
        for ci in range(len(CAMBERS)):
            hi = DCAP
            if self.ok(ps, hi, ci, tracks):
                out.append(hi)
                continue
            lo = 0.0
            if not self.ok(ps, 0.0, ci, tracks):
                out.append(-1.0)
                continue
            for _ in range(8):
                mid = (lo + hi) / 2
                if self.ok(ps, mid, ci, tracks):
                    lo = mid
                else:
                    hi = mid
            out.append(round(lo, 4))
        return out


def mesh_tree(ob):
    out = [ob] if ob.type == 'MESH' else []
    for c in ob.children:
        out += mesh_tree(c)
    return out


# chassis parts that sit inside the shell (and the suspension that reaches into the wheels by
# design): the arch liners close the wheel wells off from them, so they only need to clear the ground
GROUND_ONLY = ('EngineBay', 'Interior', 'Underside', 'LiveAxles', 'Springs')


def analyse(root, slots, extra_fixed_exclude=(), arch_slot='arches'):
    """Store `drop` on every variant; returns a report {name: drops} and the list of failures."""
    import time
    t0 = time.time()
    in_slot = set()
    for e in slots.values():
        for o in mesh_tree(e):
            in_slot.add(o.name)
    lib = bpy.data.objects['WheelLib']
    lib_obs = set(o.name for o in mesh_tree(lib))
    arches = [c for c in slots[arch_slot].children if '__' in c.name]
    tracks = [a.get('track', 0.0) for a in arches]
    kit_tracks = [c.get('track', 0.0) for e in slots.values() for c in e.children if 'track' in c and c not in arches]
    S = Stance(tracks + kit_tracks)
    fixed = [o for o in bpy.data.objects if o.type == 'MESH' and o.name not in in_slot and o.name not in lib_obs
             and o.name not in extra_fixed_exclude]
    fixed_ps = PartSet([o for o in fixed if o.name not in GROUND_ONLY], S.zones,
                       [o for o in fixed if o.name in GROUND_ONLY])
    report, bad = {}, []
    fixed_by_track = {}
    for a in arches:
        t = round(a.get('track', 0.0), 4)
        if t not in fixed_by_track:
            fixed_by_track[t] = S.max_drop(fixed_ps, [t])
        own = S.max_drop(PartSet(mesh_tree(a), S.zones), [t])
        d = [min(x, y) for x, y in zip(fixed_by_track[t], own)]
        a['drop'] = d
        report[a.name] = d
    every = [min(tracks), max(tracks)]
    for name, e in slots.items():
        if name == arch_slot:
            continue
        for v in [c for c in e.children if '__' in c.name]:
            tr = [v['track']] if 'track' in v else every
            if 'hide' in v:
                # stands in for fixed parts (a body kit's shell, a convertible top): measured with the
                # fixed parts it leaves in place
                hid = set(v['hide'].split(','))
                keep = [o for o in fixed if o.name not in hid]
                own = mesh_tree(v)
                gnd = [o for o in own if o.name.startswith('KitGround_')]
                ps = PartSet([o for o in own if o not in gnd] + [o for o in keep if o.name not in GROUND_ONLY], S.zones,
                             gnd + [o for o in keep if o.name in GROUND_ONLY])
            else:
                ps = PartSet(mesh_tree(v), S.zones)
            d = S.max_drop(ps, tr)
            v['drop'] = d
            report[v.name] = d
    for k, d in report.items():
        if min(d) < 0:
            bad.append(k)
    root['stance'] = {'cambers': list(CAMBERS), 'rake': RAKE, 'pivot': PIVOT_Z, 'lifts': S.lifts,
                      'yf': S.yf, 'yr': S.yr}
    print('stance analysed in %.1fs; min drop %.3f' % (time.time() - t0,
                                                        min(min(d) for d in report.values())))
    return report, bad

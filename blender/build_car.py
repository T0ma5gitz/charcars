"""Build the CharCars hero car and all swappable parts, save .blend and export GLB.

Run:  /opt/bvenv/bin/python blender/build_car.py   (Blender 5.x as the `bpy` module)
Outputs: blender/charcars.blend, blender/charcars-raw.glb (compressed to web/assets/charcars.glb), blender/fitment.json
"""
import os
import sys
import json
import math
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bpy
import bmesh
from mathutils import Vector, Matrix

import cc_lib as L
import cc_body as B
import cc_wheels as WH
import cc_details as D
import cc_shape as SH
import cc_var_front as VF
import cc_var_rear as VR
import cc_var_side as VS
from mathutils.bvhtree import BVHTree

ROOT = os.path.dirname(HERE)
OUT_GLB = os.path.join(HERE, 'charcars-raw.glb')   # compressed into web/assets/charcars.glb by gltf-transform
OUT_BLEND = os.path.join(HERE, 'charcars.blend')
STAGE = os.environ.get('CC_STAGE', 'all')


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def build_body(root):
    t0 = time.time()
    cage, regions = B.cage_object('BodyCage')
    B.subdivide(cage, 2)
    bm = bmesh.new()
    bm.from_mesh(cage.data)
    liner = L.MB()
    B.cut_arches(bm, regions, liner)
    bm.to_mesh(cage.data)
    bm.free()
    groups = B.split_regions(cage, regions)
    bpy.data.objects.remove(cage)

    parts = {}
    hinge_dl = L.empty('Hinge_Door_L', (-B.HINGE_DOOR[0], B.HINGE_DOOR[1], B.HINGE_DOOR[2]), root)
    hinge_dr = L.empty('Hinge_Door_R', B.HINGE_DOOR, root)
    hinge_bn = L.empty('Hinge_Bonnet', B.HINGE_BONNET, root)
    hinge_bt = L.empty('Hinge_Boot', B.HINGE_BOOT, root)
    bpy.context.view_layer.update()
    parts['hinges'] = dict(door_l=hinge_dl, door_r=hinge_dr, bonnet=hinge_bn, boot=hinge_bt)

    holes = {}
    for g, bmg in groups.items():
        if g.startswith('hole:'):
            holes[g[5:]] = bmg
            continue
        if g == 'body':
            parts['body'] = B.bm_to_named_obj(bmg, 'Body', regions, gap=0.0022, parent=root)
        elif g == 'glass':
            parts['glass'] = B.bm_to_named_obj(bmg, 'Glass_Fixed', regions, gap=0.003, parent=root)
        elif g == 'door_l':
            parts['door_l'] = B.bm_to_named_obj(bmg, 'Door_L', regions, gap=0.0022, parent=hinge_dl)
        elif g == 'door_r':
            parts['door_r'] = B.bm_to_named_obj(bmg, 'Door_R', regions, gap=0.0022, parent=hinge_dr)
        elif g == 'bonnet':
            parts['bonnet_bm'] = bmg      # variants derive from this
        elif g == 'boot':
            parts['boot'] = B.bm_to_named_obj(bmg, 'Boot', regions, gap=0.0022, parent=hinge_bt)
        elif g == 'fbumper':
            parts['fbumper_bm'] = bmg
        elif g == 'rbumper':
            parts['rbumper_bm'] = bmg
    parts['holes'] = holes
    parts['regions'] = regions
    liner.to_obj('ArchLiners', parent=root)
    print('body built in %.1fs' % (time.time() - t0))
    return parts


def export(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_apply=True,
                              export_yup=True, export_extras=True, export_cameras=False,
                              export_lights=False, use_visible=False, export_animations=False)


def build_details(root, parts):
    hinges = parts['hinges']
    bvh = D.bvh_of([parts['body']])
    for side, sx in (('l', -1), ('r', 1)):
        S = side.upper()
        D.headlight(parts['holes']['headlight_' + side], sx).to_obj('Headlight_' + S, parent=root)
        D.taillight(parts['holes']['taillight_' + side], sx).to_obj('Taillight_' + S, parent=root)
        hd = hinges['door_' + side]
        D.mirror(sx).to_obj('Mirror_' + S, parent=hd)
        D.door_handle(sx, bvh).to_obj('Handle_' + S, parent=hd)
        D.door_card(sx).to_obj('DoorCard_' + S, parent=hd)
    gb = parts['holes']['grille']
    D.recess(gb, 0.09, 'trim_black', 'mesh_dark').to_obj('GrilleCavity', parent=root)
    D.wipers().to_obj('Wipers', parent=root)
    D.interior().to_obj('Interior', parent=root)
    D.engine_bay().to_obj('EngineBay', parent=root)
    D.underside().to_obj('Underside', parent=root)
    # rear plate on the tailgate, front plate holder is per bumper
    yb = D.face_y(D.bvh_of([parts['boot']]), 0.0, 0.74, front=False)
    pr = L.empty('PlateMount_R', (0, yb - 0.006, 0.74), hinges['boot'])
    D.plate_mesh(mat='plate_rear').transformed(Matrix.Rotation(math.pi, 4, 'Z')).to_obj('Plate_R', parent=pr, local=True)
    pf = L.empty('PlateMount_F', (0, 2.07, 0.40), root)
    D.plate_mesh(mat='plate_front').to_obj('Plate_F', parent=pf, local=True)


def build_wheels(root):
    lib = L.empty('WheelLib', (0, 0, 0), root)
    WH.tyre().to_obj('Tyre', parent=lib, auto_smooth_deg=50, local=True)
    WH.brake_disc().to_obj('BrakeDisc', parent=lib, local=True)
    WH.caliper().to_obj('Caliper', parent=lib, local=True)
    for code, label, fn in WH.ALLOYS:
        ob = fn().to_obj('Alloy__' + code, parent=lib, auto_smooth_deg=35, local=True)
        ob['label'] = label
    for name, (y, sx) in (('FL', (B.WHEELBASE_F, -1)), ('FR', (B.WHEELBASE_F, 1)),
                          ('RL', (B.WHEELBASE_R, -1)), ('RR', (B.WHEELBASE_R, 1))):
        L.empty('Wheel_' + name, (B.TRACK_X * sx, y, B.AXLE_Z), root)


def bm_bvh(bm):
    return BVHTree.FromBMesh(bm)


def mesh_children(ob):
    out = [ob] if ob.type == 'MESH' else []
    for c in ob.children:
        out += mesh_children(c)
    return out


def bvh_world(obs, M=None):
    bpy.context.view_layer.update()
    verts, polys = [], []
    for ob in obs:
        mw = ob.matrix_world if M is None else M @ ob.matrix_world
        off = len(verts)
        verts.extend([mw @ v.co for v in ob.data.vertices])
        polys.extend([[off + i for i in p.vertices] for p in ob.data.polygons])
    return BVHTree.FromPolygons(verts, polys) if polys else None


def hinge_matrix(hinge, axis, deg):
    p = hinge.matrix_world.translation.copy()
    return Matrix.Translation(p) @ Matrix.Rotation(math.radians(deg), 4, axis) @ Matrix.Translation(-p)


OPEN = {'door_l': ('Z', -62), 'door_r': ('Z', 62), 'bonnet': ('X', 52), 'boot': ('X', -75)}


def add_variant(slot_empty, name, mesh_ob=None, extra=None, label='', props=None):
    """Attach a variant: mesh_ob (already parented) or an MB `extra` becomes the main object."""
    if mesh_ob is None:
        mesh_ob = extra.to_obj(name, parent=slot_empty)
    else:
        if extra is not None and extra.f:
            extra.to_obj(name + '_x', parent=mesh_ob)
    mesh_ob['label'] = label
    for k, v in (props or {}).items():
        mesh_ob[k] = v
    return mesh_ob


def build_variants(root, parts):
    hinges = parts['hinges']
    regions = parts['regions']
    holes = parts['holes']
    ctx = {}
    ctx['fb_stock'] = parts['fbumper_bm']
    ctx['rb_stock'] = parts['rbumper_bm']
    ctx['bn_stock'] = parts['bonnet_bm']
    ctx['body_bvh'] = D.bvh_of([parts['body']])
    ctx['boot_bvh'] = D.bvh_of([parts['boot']])
    ctx['fb_bvh'] = bm_bvh(ctx['fb_stock'])
    ctx['fb_lip_z'] = min(v.co.z for v in ctx['fb_stock'].verts if v.co.y > 1.98) + 0.004
    gb = holes['grille']
    loop = D.boundary_loop(gb)
    ctx['grille_poly'] = SH.ccw([(v.co.x, v.co.z) for v in loop])
    ctx['grille_bvh'] = bm_bvh(gb)
    ctx['grille_bm'] = gb
    ctx['grille_y'] = sum(v.co.y for v in gb.verts) / len(gb.verts)
    rbv = bm_bvh(ctx['rb_stock'])
    ctx['rear_face_y'] = D.face_y(rbv, 0.0, 0.42, front=False)
    ctx['rear_tip_y'] = ctx['rear_face_y'] - 0.018
    fit = {'front_lip_z': ctx['fb_lip_z'], 'rear_face_y': ctx['rear_face_y'], 'rear_tip_y': ctx['rear_tip_y'],
           'exhaust_zone': {'x': VR.ZONE_X, 'z': VR.ZONE_Z}, 'skirt_y': VS.SKIRT_Y, 'skirt_top_z': VS.SKIRT_Z,
           'arch_radius': B.ARCH_R, 'axle_z': B.AXLE_Z, 'wheelbase': [B.WHEELBASE_F, B.WHEELBASE_R],
           'track_x': B.TRACK_X, 'hinges': {k: list(h.matrix_world.translation) for k, h in hinges.items()},
           'open_deg': OPEN}
    slots = {}

    def slot(name, parent):
        e = L.empty('Slot_' + name, parent.matrix_world.translation, parent)
        slots[name] = e
        return e

    t0 = time.time()
    e = slot('fbumper', root)
    for code in VF.FB_CODES:
        bm, extra, label, plate = VF.make_fb(ctx, code)
        ob = B.bm_to_named_obj(bm, 'fbumper__' + code, regions, gap=0.0, parent=e, sharp_deg=30)
        add_variant(e, 'fbumper__' + code, ob, extra, label)
        L.empty('PlateMount__' + code, plate, ob)
    e = slot('rbumper', root)
    for code in VR.RB_CODES:
        bm, extra, label = VR.make_rb(ctx, code)
        ob = B.bm_to_named_obj(bm, 'rbumper__' + code, regions, gap=0.0, parent=e, sharp_deg=30)
        add_variant(e, 'rbumper__' + code, ob, extra, label)
    e = slot('bonnet', hinges['bonnet'])
    for code in VS.BN_CODES:
        bm, extra, label = VS.make_bonnet(ctx, code)
        ob = B.bm_to_named_obj(bm, 'bonnet__' + code, regions, gap=0.0, parent=e, sharp_deg=30)
        add_variant(e, 'bonnet__' + code, ob, extra, label)
    e = slot('splitter', root)
    for code in VF.SPLIT_CODES:
        mb, label = VF.make_splitter(ctx, code)
        add_variant(e, 'splitter__' + code, None, mb, label)
    e = slot('grille', root)
    for code in VF.GRILLE_CODES:
        mb, label = VF.make_grille(ctx, code)
        add_variant(e, 'grille__' + code, None, mb, label)
    e = slot('skirts', root)
    for code in VS.SK_CODES:
        mb, label = VS.make_skirt(ctx, code)
        add_variant(e, 'skirts__' + code, None, mb, label)
    e = slot('arches', root)
    for code in VS.AR_CODES:
        mb, label, track = VS.make_arches(ctx, code)
        add_variant(e, 'arches__' + code, None, mb, label, {'track': track})
    e = slot('spoiler', hinges['boot'])
    for code in VR.SP_CODES:
        mb, label = VR.make_spoiler(ctx, code)
        add_variant(e, 'spoiler__' + code, None, mb, label)
    e = slot('exhaust', root)
    for code in VR.EX_CODES:
        mb, flames, label = VR.make_exhaust(ctx, code)
        ob = add_variant(e, 'exhaust__' + code, None, mb, label)
        for i, (p, r) in enumerate(flames):
            fe = L.empty('Flame__%s_%d' % (code, i), p, ob)
            fe['radius'] = r
    print('variants built in %.1fs' % (time.time() - t0))
    return slots, fit, ctx


def check_fitment(parts, slots, fit):
    """Automated clipping / hinge clearance checks. Returns a report dict."""
    hinges = parts['hinges']
    rep = {'counts': {}, 'checks': []}
    for k, e in slots.items():
        rep['counts'][k] = len([c for c in e.children if '__' in c.name])
    rep['counts']['alloys'] = len([o for o in bpy.data.objects if o.name.startswith('Alloy__')])

    def ov(a, b):
        if a is None or b is None:
            return 0
        return len(a.overlap(b))

    def var_list(slot):
        return [c for c in slots[slot].children if '__' in c.name]

    body = bvh_world([parts['body']])
    glass = bvh_world([parts['glass']])
    door_open = {s: bvh_world(mesh_children(hinges['door_' + s]), hinge_matrix(hinges['door_' + s], *OPEN['door_' + s]))
                 for s in ('l', 'r')}
    doors_closed = bvh_world(mesh_children(hinges['door_l']) + mesh_children(hinges['door_r']))
    engine = bvh_world([bpy.data.objects['EngineBay']])

    def record(name, n, note=''):
        rep['checks'].append({'check': name, 'overlaps': n, 'ok': n == 0, 'note': note})

    for v in var_list('skirts') + var_list('arches'):
        obs = mesh_children(v)
        t = bvh_world(obs)
        n = ov(t, door_open['l']) + ov(t, door_open['r'])
        record('doors open vs %s' % v.name, n)
        record('doors closed vs %s' % v.name, ov(t, doors_closed))
    for v in var_list('spoiler'):
        obs = mesh_children(v)
        M = hinge_matrix(hinges['boot'], *OPEN['boot'])
        record('boot open: %s vs body+glass' % v.name, ov(bvh_world(obs, M), body) + ov(bvh_world(obs, M), glass))
        record('boot closed: %s vs body+glass' % v.name, ov(bvh_world(obs), body) + ov(bvh_world(obs), glass))
    for v in var_list('bonnet'):
        obs = mesh_children(v)
        M = hinge_matrix(hinges['bonnet'], *OPEN['bonnet'])
        record('bonnet open: %s vs body+glass' % v.name, ov(bvh_world(obs, M), body) + ov(bvh_world(obs, M), glass))
        record('bonnet closed: %s vs engine bay' % v.name, ov(bvh_world(obs), engine))
    ex = {v.name: bvh_world(mesh_children(v)) for v in var_list('exhaust')}
    for rb in var_list('rbumper'):
        t = bvh_world(mesh_children(rb))
        bad = [n for n, b in ex.items() if ov(t, b)]
        record('exhausts vs %s' % rb.name, len(bad), ', '.join(bad))
    sp = {v.name: bvh_world(mesh_children(v), Matrix.Translation((0, 0, -0.0015))) for v in var_list('splitter')}
    for fb in var_list('fbumper'):
        t = bvh_world([o for o in mesh_children(fb)])
        bad = [n for n, b in sp.items() if ov(t, b)]
        record('splitters vs %s' % fb.name, len(bad), ', '.join(bad))
    ar = {v.name: bvh_world(mesh_children(v)) for v in var_list('arches')}
    for other in var_list('skirts') + var_list('fbumper') + var_list('rbumper'):
        t = bvh_world(mesh_children(other))
        bad = [n for n, b in ar.items() if ov(t, b)]
        record('arches vs %s' % other.name, len(bad), ', '.join(bad))
    # bonnet extras vs windscreen/body when closed
    for v in var_list('bonnet'):
        obs = mesh_children(v)
        record('bonnet closed: %s vs body+glass' % v.name, ov(bvh_world(obs), body) + ov(bvh_world(obs), glass))
    # lamps vs front/rear parts
    heads = bvh_world([bpy.data.objects['Headlight_L'], bpy.data.objects['Headlight_R']])
    tails = bvh_world([bpy.data.objects['Taillight_L'], bpy.data.objects['Taillight_R']])
    for v in var_list('fbumper') + var_list('grille') + var_list('bonnet'):
        record('headlights vs %s' % v.name, ov(bvh_world(mesh_children(v)), heads))
    for v in var_list('rbumper') + var_list('exhaust'):
        record('taillights vs %s' % v.name, ov(bvh_world(mesh_children(v)), tails))
    # tyres at each corner (with the arch kit's track offset) vs body and every outer part
    tyre = bpy.data.objects['Tyre']
    for v in var_list('arches'):
        track = v.get('track', 0.0)
        tb = []
        for n in ('FL', 'FR', 'RL', 'RR'):
            m = bpy.data.objects['Wheel_' + n].matrix_world.translation
            sx = 1 if m.x > 0 else -1
            M = Matrix.Translation((m.x + sx * track, m.y, m.z)) @ Matrix.Diagonal((sx, 1, 1, 1))
            tb.append(bvh_world([tyre], M))
        others = [body, bvh_world(mesh_children(v))]
        n = sum(ov(t, o) for t in tb for o in others)
        record('tyres (track +%.3f) vs body + %s' % (track, v.name), n)
    tyres0 = []
    for n in ('FL', 'FR', 'RL', 'RR'):
        m = bpy.data.objects['Wheel_' + n].matrix_world.translation
        sx = 1 if m.x > 0 else -1
        tyres0.append(bvh_world([tyre], Matrix.Translation((m.x + sx * 0.05, m.y, m.z)) @ Matrix.Diagonal((sx, 1, 1, 1))))
    for v in var_list('skirts') + var_list('fbumper') + var_list('rbumper') + var_list('splitter'):
        t = bvh_world(mesh_children(v))
        record('tyres (widest track) vs %s' % v.name, sum(ov(t, tt) for tt in tyres0))
    rep['failed'] = [c for c in rep['checks'] if not c['ok']]
    return rep


def main():
    reset()
    root = L.empty('CharCar', (0, 0, 0))
    parts = build_body(root)
    build_details(root, parts)
    build_wheels(root)
    slots, fit, ctx = build_variants(root, parts)
    rep = check_fitment(parts, slots, fit)
    print('counts', rep['counts'])
    print('fitment checks: %d run, %d failed' % (len(rep['checks']), len(rep['failed'])))
    for f in rep['failed']:
        print('  FAIL', f['check'], f['overlaps'], f['note'])
    with open(os.path.join(HERE, 'fitment.json'), 'w') as fh:
        json.dump(fit, fh, indent=1, default=list)
    with open(os.path.join(HERE, 'fitment_report.json'), 'w') as fh:
        json.dump(rep, fh, indent=1)
    tris = sum(L.tri_count(o) for o in bpy.data.objects if o.type == 'MESH')
    print('triangles', tris)
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
    export(OUT_GLB)
    print('exported', OUT_GLB)


if __name__ == '__main__':
    main()

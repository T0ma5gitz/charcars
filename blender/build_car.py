"""Build one CharCars car and all its swappable parts, check fitment, save .blend and export GLB.

Run:  CC_CAR=<hatch|saloon|coupe> /opt/bvenv/bin/python blender/build_car.py   (Blender 5.x as `bpy`)
The car's spec is blender/car_<id>.py (via cc_spec); its own panel designs are blender/var_<id>.py
(the hatch's are cc_var_front/rear.py).
Outputs: blender/<id>.blend, blender/out/<id>-raw.glb (compressed to web/assets/cars/<id>.glb),
blender/fit/<id>.json (fitment dimensions) and blender/fit/<id>_report.json (the last check run).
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

from cc_spec import C, CAR

ROOT = os.path.dirname(HERE)
OUT_GLB = os.path.join(HERE, 'out', CAR + '-raw.glb')   # compressed into web/assets/cars/<car>.glb
OUT_BLEND = os.path.join(HERE, CAR + '.blend')
STAGE = os.environ.get('CC_STAGE', 'all')               # 'body': body, lamps and wheels only (quick look)
ONLY = [c for c in os.environ.get('CC_CODES', '').split(',') if c]   # quick look: only variants ending in these (no kits, no checks)


def pick(codes):
    return [c for c in codes if not ONLY or c[-2:] in ONLY]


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
    if getattr(C, 'REAR_DOORS', False):
        hx, hy, hz = C.HINGE_RDOOR
        parts['hinges']['rdoor_l'] = L.empty('Hinge_RDoor_L', (-hx, hy, hz), root)
        parts['hinges']['rdoor_r'] = L.empty('Hinge_RDoor_R', (hx, hy, hz), root)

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
        elif g in ('rdoor_l', 'rdoor_r'):
            parts[g] = B.bm_to_named_obj(bmg, 'RDoor_' + g[-1].upper(), regions, gap=0.0022,
                                         parent=parts['hinges'][g])
        elif g == 'bonnet':
            parts['bonnet_bm'] = bmg      # variants derive from this
        elif g == 'boot':
            hook = getattr(part_modules()['bn'], 'boot_detail', None)
            extra = hook(bmg) if hook else None         # louvres and the like, which ride on the lid
            if extra:
                parts['boot_extras'] = [extra.to_obj('BootDetail', parent=hinge_bt, recalc=False)]
            parts['boot'] = B.bm_to_named_obj(bmg, 'Boot', regions, gap=0.0022, parent=hinge_bt)
        elif g == 'fbumper':
            parts['fbumper_bm'] = bmg
        elif g == 'rbumper':
            parts['rbumper_bm'] = bmg
    inset_face(root, holes)
    parts['holes'] = holes
    parts['regions'] = regions
    liner.to_obj('ArchLiners', parent=root)
    print('body built in %.1fs' % (time.time() - t0))
    return parts


def inset_face(root, holes):
    """Deep-set lamps and grille (spec FACE_INSET / TAIL_INSET, metres): the lens patches and the grille
    aperture move back into the car, all together, and a tunnel joins them to the bodywork. Every lamp
    and grille design is laid out on those patches, so all of them sit deep on such a car."""
    for key, sign, names, nm in (('FACE_INSET', 1, ('headlight_l', 'grille', 'headlight_r'), 'FaceTunnel'),
                                 ('TAIL_INSET', -1, ('taillight_l', 'taillight_r'), 'TailTunnel')):
        d = getattr(C, key, 0.0)
        if not d:
            continue
        groups = [names] if sign > 0 else [(n,) for n in names]
        o = L.MB()
        for g in groups:
            bm = bmesh.new()
            for n in g:
                me = bpy.data.meshes.new('t')
                holes[n].to_mesh(me)
                bm.from_mesh(me)
                bpy.data.meshes.remove(me)
            bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
            bm.normal_update()
            loop = [v.co.copy() for v in D.boundary_loop(bm)]
            back = Vector((0, -d * sign, 0))
            k = len(loop)
            cz = sum(p.z for p in loop) / k
            trim = getattr(C, 'FACE_TRIM', 'trim_chrome')
            # a bright bead round the mouth, then dark walls straight back
            rings = []
            for off, lift in ((0.0, 0.0), (0.004, 0.0035), (-0.010, 0.0035), (-0.010, 0.0)):
                rings.append([o.add_v(p + Vector((0, off * sign, 0)) + Vector((0, 0, (lift if p.z < cz else -lift)))) for p in loop])
            rings.append([o.add_v(p + back) for p in loop])
            for r, (a, b) in enumerate(zip(rings, rings[1:])):
                m = trim if r < 3 else 'trim_black'
                for i in range(k):
                    j = (i + 1) % k
                    o.add_f((a[i], a[j], b[j], b[i]), m)
            if getattr(C, 'INSET_BACK', False):      # a dark plate closes the tunnel behind the lamps
                far = back.normalized() * max(3.4 * d, d + 0.062)       # behind the deepest lamp design
                deep = [o.add_v(p + far) for p in loop]
                for i in range(k):
                    j = (i + 1) % k
                    o.add_f((rings[-1][i], rings[-1][j], deep[j], deep[i]), 'trim_black')
                bm.verts.index_update()
                idx = [o.add_v(v.co + far) for v in bm.verts]
                for f in bm.faces:
                    o.add_f(tuple(idx[v.index] for v in f.verts), 'trim_black')
            bm.free()
        for n in names:
            for v in holes[n].verts:
                v.co.y -= d * sign
            holes[n].normal_update()
        ob = o.to_obj(nm, parent=root, recalc=False)
        for m in ob.data.materials:
            m.use_backface_culling = False


def split_obj(ob, pred, name, parent):
    """Move the faces of `ob` for which pred(world centre, material name) holds into a new object."""
    mw = ob.matrix_world
    me = ob.data
    mats = [m.name for m in me.materials]
    keep = [pred(mw @ p.center, mats[p.material_index]) for p in me.polygons]
    if not any(keep):
        return None
    new_me = me.copy()
    new = bpy.data.objects.new(name, new_me)
    bpy.context.scene.collection.objects.link(new)
    for target, sel in ((ob, lambda i: keep[i]), (new, lambda i: not keep[i])):
        bm = bmesh.new()
        bm.from_mesh(target.data)
        bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if sel(f.index)], context='FACES')
        bm.to_mesh(target.data)
        bm.free()
    new.parent = ob.parent
    new.matrix_parent_inverse = ob.matrix_parent_inverse.copy()
    new.matrix_basis = ob.matrix_basis.copy()
    if parent is not None and parent is not ob.parent:
        mwn = new.matrix_world.copy()
        new.parent = parent
        new.matrix_world = mwn
    bpy.context.view_layer.update()
    return new


def split_canopy(root, parts):
    """Convertible cars: the greenhouse behind the windscreen (roof, rear screen, sails and quarter
    glass) becomes Canopy / Glass_Canopy, and each door's window and frame DoorWin_L / _R, so a
    folding top can stand in for them."""
    zb = lambda y: L.kfs(C.ZBELT, y)
    above = lambda c: C.BOOT_FRONT - 0.01 < c.y < C.WS_TOP + 0.004 and c.z > zb(c.y) + 0.004
    parts['canopy'] = split_obj(parts['body'], lambda c, m: above(c), 'Canopy', root)
    parts['glass_canopy'] = split_obj(parts['glass'], lambda c, m: c.y < C.WS_TOP - 0.01, 'Glass_Canopy', root)
    for side in ('l', 'r'):
        d = parts['door_' + side]
        parts['doorwin_' + side] = split_obj(d, lambda c, m: c.z > zb(c.y) + 0.004, 'DoorWin_' + side.upper(),
                                             parts['hinges']['door_' + side])


def export(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_apply=True,
                              export_yup=True, export_extras=True, export_cameras=False,
                              export_lights=False, use_visible=False, export_animations=False)


def build_details(root, parts):
    if hasattr(C, 'KIT'):
        return build_details_kit(root, parts)
    hinges = parts['hinges']
    bvh = D.bvh_of([parts['body']])
    for side, sx in (('l', -1), ('r', 1)):
        S = side.upper()
        hd = hinges['door_' + side]
        D.mirror(sx).to_obj('Mirror_' + S, parent=hd)
        D.door_handle(sx, bvh).to_obj('Handle_' + S, parent=hd)
        D.door_card(sx).to_obj('DoorCard_' + S, parent=hd)
    build_lamps(root, parts, stock=False)
    # the arms lie on the windscreen, parked along its base, within its width
    import cc_kit as KT
    KT.wipers(D.bvh_of([parts['glass']]), [(0.34, 0.815, -0.2, 0.72), (-0.1, 0.815, -0.6, 0.745)]).to_obj('Wipers', parent=root)
    D.interior().to_obj('Interior', parent=root)
    D.engine_bay().to_obj('EngineBay', parent=root)
    D.underside().to_obj('Underside', parent=root)
    # rear plate on the tailgate, front plate holder is per bumper
    yb = D.face_y(D.bvh_of([parts['boot']]), 0.0, 0.74, front=False)
    pr = L.empty('PlateMount_R', (0, yb - 0.006, 0.74), hinges['boot'])
    D.plate_mesh(mat='plate_rear').transformed(Matrix.Rotation(math.pi, 4, 'Z')).to_obj('Plate_R', parent=pr, local=True)
    pf = L.empty('PlateMount_F', (0, 2.07, 0.40), root)
    D.plate_mesh(mat='plate_front').to_obj('Plate_F', parent=pf, local=True)


def build_details_kit(root, parts):
    """Fixed details of the cars laid out by their spec (cc_kit)."""
    import cc_kit as KT
    k = C.KIT
    hinges = parts['hinges']
    build_lamps(root, parts, stock=False)
    bvh = D.bvh_of([parts['body']] + [parts[d] for d in ('door_l', 'door_r', 'rdoor_l', 'rdoor_r') if d in parts])
    for side, sx in (('l', -1), ('r', 1)):
        S = side.upper()
        hd = hinges['door_' + side]
        KT.mirror(sx, bvh, *k['mirror'], style=k.get('mirror_style', 'round')).to_obj('Mirror_' + S, parent=hd)
        KT.door_handle(sx, bvh, *k['handle'], style=k.get('handle_style', 'pull')).to_obj('Handle_' + S, parent=hd)
        KT.door_card(sx, *k['card']).to_obj('DoorCard_' + S, parent=hd)
        if 'rdoor_' + side in hinges:
            hr = hinges['rdoor_' + side]
            KT.door_handle(sx, bvh, *k['rhandle'], style=k.get('handle_style', 'pull')).to_obj('RHandle_' + S, parent=hr)
            KT.door_card(sx, *k['rcard']).to_obj('RDoorCard_' + S, parent=hr)
    gl = D.bvh_of([parts['glass']])
    KT.wipers(gl, k['wipers']).to_obj('Wipers', parent=root)
    KT.interior(k['cabin']).to_obj('Interior', parent=root)
    KT.engine_bay(k['bay']).to_obj('EngineBay', parent=root)
    KT.underside(k['under']).to_obj('Underside', parent=root)
    if k['under'].get('style') == '4x4':
        import cc_offroad
        cc_offroad.live_axles(B).to_obj('LiveAxles', parent=root)
        cc_offroad.springs(B).to_obj('Springs', parent=root).location.z = B.AXLE_Z + 0.045
    pz, px = k['rear_plate_z'], k.get('rear_plate_x', 0.0)
    yb = D.face_y(D.bvh_of([parts['boot']]), px, pz, front=False)
    pr = L.empty('PlateMount_R', (px, yb - 0.006, pz), hinges['boot'])
    D.plate_mesh(mat='plate_rear').transformed(Matrix.Rotation(math.pi, 4, 'Z')).to_obj('Plate_R', parent=pr, local=True)
    pf = L.empty('PlateMount_F', (0, C.NOSE_Y + 0.03, 0.40), root)
    D.plate_mesh(mat='plate_front').to_obj('Plate_F', parent=pf, local=True)


def stock_lamp(parts, kind, side):
    """The car's own factory lamp (variant hl00 / tl00) for one side, as an MB."""
    import cc_kit as KT
    import cc_faces as FC
    own = (FC.factory_eye if kind == 'headlight' else FC.factory_tail)(CAR, parts['holes'][kind + '_r'])
    if own is not None:
        return own if side == 'r' else own.mirrored_x()
    lamps = getattr(C, 'LAMPS', None)
    sx = -1 if side == 'l' else 1
    hole = parts['holes'][kind + '_' + side]
    if lamps:
        return (KT.headlight if kind == 'headlight' else KT.taillight)(hole, sx, lamps[0 if kind == 'headlight' else 1])
    return (D.headlight if kind == 'headlight' else D.taillight)(hole, sx)


def build_lamps(root, parts, stock=True):
    """Grille cavity, and where the lamps' real lights go (LampPos_* empties at each lens centre).
    stock=True also builds the factory lamps as fixed objects (body preview stage only: in a full build
    the lamps are the headlight / taillight slots)."""
    for side in ('l', 'r'):
        for kind, tag in (('headlight', 'Head'), ('taillight', 'Tail')):
            bm = parts['holes'][kind + '_' + side]
            c = sum((v.co for v in bm.verts), Vector()) / len(bm.verts)
            L.empty('LampPos_%s_%s' % (tag, side.upper()), c, root)
            if stock:
                stock_lamp(parts, kind, side).to_obj('%slight_%s' % (tag, side.upper()), parent=root)
    D.recess(parts['holes']['grille'], 0.09, 'trim_black', 'mesh_dark').to_obj('GrilleCavity', parent=root)


def build_lamp_slots(slot, root, parts):
    """Headlight and taillight slots: ten designs each (cc_lamps), both sides in one variant.
    The variant object is the right-hand lamp; the left-hand lamp is its child Lamp_L__<code>."""
    import cc_lamps as LP
    import cc_faces as FC
    FH = LP.LampFrame(parts['holes']['headlight_r'])
    FT = LP.LampFrame(parts['holes']['taillight_r'])
    for kind, codes, labels, F in (('headlight', LP.HL_CODES, LP.HL_LABELS, FH),
                                   ('taillight', LP.TL_CODES, LP.TL_LABELS, FT)):
        e = slot(kind, root)
        for code in pick(codes):
            name = kind + '__' + code
            pods, label = None, ''
            if code in ('hl00', 'tl00'):
                own = CAR in (FC.EYES if kind == 'headlight' else FC.TAILS)      # cc_faces orients its own faces
                ob = stock_lamp(parts, kind, 'r').to_obj(name, parent=e, recalc=not own)
                stock_lamp(parts, kind, 'l').to_obj('Lamp_L__' + code, parent=ob, recalc=not own)
            else:
                label = labels[code]
                if code == 'hl06' and hasattr(C, 'POPUP') and CAR in FC.EYES and getattr(C, 'FACE_INSET', 0.0):
                    # the bonnet's lids are the lamps that move; the slim lights in the nose stay put
                    right = stock_lamp(parts, kind, 'r')
                elif code == 'hl06' and getattr(C, 'FACE_INSET', 0.0):
                    label = 'Hideaway'
                    right, pods = LP.hideaway(F, C.FACE_INSET)
                elif code == 'hl06' and hasattr(C, 'POPUP'):
                    from cc_popup import blank
                    right = blank(F, C.POPUP)
                elif code == 'hl06':
                    from cc_popup import shutter
                    label = 'Shutters'
                    right, panel, back, drop = shutter(F)
                else:
                    right = (LP.head_design if kind == 'headlight' else LP.tail_design)(F, code)
                ob = right.to_obj(name, parent=e, recalc=False)
                right.mirrored_x().to_obj('Lamp_L__' + code, parent=ob, recalc=False)
            ob['label'] = labels[code] if code != 'hl06' else label
            if label == 'Shutters' and code == 'hl06':
                for side, sx in (('R', 1), ('L', -1)):
                    he = L.empty('PopUp_' + side, (F.c.x * sx, F.c.y, F.c.z), ob)
                    # in the web app's axes: (x, z, -y)
                    he['back'] = [back.x * sx, back.z, -back.y]
                    he['slide'] = [drop.x * sx, drop.z, -drop.y]
                    (panel if sx > 0 else panel.mirrored_x()).to_obj('PopPod_' + side, parent=he, recalc=False)
            for k, (pod, hinge, ang) in enumerate(pods or []):
                for side, sx in (('R', 1), ('L', -1)):
                    M3 = Matrix.Diagonal((sx, 1, 1))
                    n, up = M3 @ F.n, M3 @ F.up
                    ax = n.cross(up).normalized()
                    rot = Matrix((ax, n, ax.cross(n))).transposed().to_4x4()
                    he = bpy.data.objects.new('PopUp_' + side + ('2' if k else ''), None)
                    he.empty_display_size = 0.05
                    bpy.context.scene.collection.objects.link(he)
                    he.parent = ob
                    he.matrix_basis = Matrix.Translation(M3 @ hinge) @ rot
                    he['open'] = ang
                    bpy.context.view_layer.update()
                    (pod if sx > 0 else pod.mirrored_x()).to_obj('PopPod_' + side + ('2' if k else ''), parent=he, recalc=False)


def build_popups(slot, hinges, ctx):
    """Pop-up lamps that rise out of the bonnet: a slot of their own on the bonnet's hinge, shown by the
    web app together with the headlight of the same code."""
    if not hasattr(C, 'POPUP') or not pick(['hl06']):
        return
    import cc_popup as PU
    well, pod, hinge, ang = PU.build(C.POPUP, bm_bvh(ctx['bn_stock']))
    e = slot('popup', hinges['bonnet'])
    both = L.MB()
    both.extend(well)
    both.extend(well.mirrored_x())
    ob = both.to_obj('popup__hl06', parent=e, recalc=False)
    ob['label'] = 'Pop-Up'
    for side, sx in (('R', 1), ('L', -1)):
        he = L.empty('PopUp_' + side, (hinge.x * sx, hinge.y, hinge.z), ob)
        he['open'] = ang
        (pod if sx > 0 else pod.mirrored_x()).to_obj('PopPod_' + side, parent=he, recalc=False)


def build_wheels(root):
    lib = L.empty('WheelLib', (0, 0, 0), root)
    ts, tr = getattr(C, 'TYRE', None), getattr(C, 'TYRE_REAR', None)
    WH.tyre(ts).to_obj('Tyre', parent=lib, auto_smooth_deg=50 if not ts else 32, local=True)
    if tr:
        WH.tyre(tr).to_obj('TyreRear', parent=lib, auto_smooth_deg=32, local=True)
    root['tyre_r'] = (ts or {}).get('r', 0.3158)
    # an alloy can bring its own tyres, no wider than the car's own (the checks use those)
    for code, (tf, trr) in getattr(C, 'ALLOY_TYRES', {}).items():
        WH.tyre(tf).to_obj('Tyre__' + code, parent=lib, auto_smooth_deg=32, local=True)
        WH.tyre(trr).to_obj('TyreRear__' + code, parent=lib, auto_smooth_deg=32, local=True)
    WH.brake_disc().to_obj('BrakeDisc', parent=lib, local=True)
    WH.caliper().to_obj('Caliper', parent=lib, local=True)
    for code, label, fn in WH.alloys(CAR):
        ob = fn().to_obj('Alloy__' + code, parent=lib, auto_smooth_deg=35, local=True)
        ob['label'] = label
    for name, (y, sx) in (('FL', (B.WHEELBASE_F, -1)), ('FR', (B.WHEELBASE_F, 1)),
                          ('RL', (B.WHEELBASE_R, -1)), ('RR', (B.WHEELBASE_R, 1))):
        L.empty('Wheel_' + name, (B.TRACK_X * sx, y, B.AXLE_Z), root)


def bm_bvh(bm):
    return BVHTree.FromBMesh(bm)


def mesh_children(ob):
    """ob and the meshes under it, leaving out body-kit pieces (which ride on the same hinges but
    stand in for the stock panels; cc_kits checks them)."""
    out = [ob] if ob.type == 'MESH' else []
    for c in ob.children:
        if not c.name.startswith('Slot_kit'):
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
    if not polys:
        return None
    t = BVHTree.FromPolygons(verts, polys)
    MIDS[id(t)] = (t, [sum((verts[i] for i in p), Vector()) / len(p) for p in polys])
    return t


MIDS = {}               # where each face of a checked shape is, so a clash can say where it happens


def hinge_matrix(hinge, axis, deg):
    p = hinge.matrix_world.translation.copy()
    return Matrix.Translation(p) @ Matrix.Rotation(math.radians(deg), 4, axis) @ Matrix.Translation(-p)


OPEN = getattr(C, 'OPEN', {'door_l': ('Z', -62), 'door_r': ('Z', 62), 'bonnet': ('X', 52), 'boot': ('X', -75)})


def add_variant(slot_empty, name, mesh_ob=None, extra=None, label='', props=None, recalc=True):
    """Attach a variant: mesh_ob (already parented) or an MB `extra` becomes the main object."""
    if mesh_ob is None:
        mesh_ob = extra.to_obj(name, parent=slot_empty, recalc=recalc)
    else:
        if extra is not None and extra.f:
            extra.to_obj(name + '_x', parent=mesh_ob)
    mesh_ob['label'] = label
    for k, v in (props or {}).items():
        mesh_ob[k] = v
    return mesh_ob


def part_modules():
    """Per-car designs for the car-specific slots; the rest comes from the shared cc_var modules."""
    import cc_rear as RR
    import cc_roof as RF
    if hasattr(C, 'PARTS'):
        import importlib
        M = importlib.import_module(C.PARTS)
        # a car can bring its own set for any of the shared slots too (the Badger does for all of them)
        own = lambda fn, shared: M if hasattr(M, fn) else shared
        return dict(fb=M, bn=M, gr=M, sp=M, fs=own('make_splitter', VF), sk=own('make_skirt', VS), ar=own('make_arches', VS),
                    rf=own('make_roof', RF), df=own('make_diffuser', RR))
    return dict(fb=VF, bn=VS, gr=VF, sp=VR, fs=VF, sk=VS, ar=VS, rf=RF, df=RR)


def build_variants(root, parts):
    PM = part_modules()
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
    ctx['fb_lip_z'] = min(v.co.z for v in ctx['fb_stock'].verts if v.co.y > C.NOSE_Y - 0.065) + 0.004
    gb = holes['grille']
    loop = D.boundary_loop(gb)
    ctx['grille_poly'] = SH.ccw([(v.co.x, v.co.z) for v in loop])
    ctx['grille_bvh'] = bm_bvh(gb)
    ctx['grille_bm'] = gb
    ctx['grille_y'] = sum(v.co.y for v in gb.verts) / len(gb.verts)
    rbv = bm_bvh(ctx['rb_stock'])
    ctx['rear_face_y'] = D.face_y(rbv, 0.0, getattr(C, 'REAR_FACE_Z', 0.42), front=False)
    ctx['rear_tip_y'] = ctx['rear_face_y'] - 0.018
    import cc_rear as RR
    RR.prepare(ctx)
    ctx['rb_designs'] = getattr(PM['fb'], 'RB_DESIGNS', None)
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
    for code in pick(PM['fb'].FB_CODES):
        bm, extra, label, plate = PM['fb'].make_fb(ctx, code)
        ob = B.bm_to_named_obj(bm, 'fbumper__' + code, regions, gap=0.0, parent=e, sharp_deg=30)
        add_variant(e, 'fbumper__' + code, ob, extra, label)
        L.empty('PlateMount__' + code, plate, ob)
    e = slot('rbumper', root)
    for code in pick(RR.RB_CODES):
        bm, extra, label = RR.make_rb(ctx, code)
        ob = B.bm_to_named_obj(bm, 'rbumper__' + code, regions, gap=0.0, parent=e, sharp_deg=30)
        add_variant(e, 'rbumper__' + code, ob, extra, label)
    e = slot('diffuser', root)
    for code in pick(RR.DF_CODES):
        mb, fill, label = PM['df'].make_diffuser(ctx, code)
        ob = add_variant(e, 'diffuser__' + code, None, mb, label)
        for lane, f in fill.items():
            if f.f:
                f.to_obj('Fill_%s_%s' % (lane, code), parent=ob, recalc=False)
    e = slot('bonnet', hinges['bonnet'])
    for code in pick(PM['bn'].BN_CODES):
        bm, extra, label = PM['bn'].make_bonnet(ctx, code)
        ob = B.bm_to_named_obj(bm, 'bonnet__' + code, regions, gap=0.0, parent=e, sharp_deg=30 if code == 'bn00' else 10)
        add_variant(e, 'bonnet__' + code, ob, extra, label)
    e = slot('splitter', root)
    for code in pick(VF.SPLIT_CODES):
        mb, label = PM['fs'].make_splitter(ctx, code)
        add_variant(e, 'splitter__' + code, None, mb, label)
    e = slot('grille', root)
    for code in pick(PM['gr'].GRILLE_CODES):
        mb, label = PM['gr'].make_grille(ctx, code)
        add_variant(e, 'grille__' + code, None, mb, label)
    e = slot('skirts', root)
    for code in pick(VS.SK_CODES):
        mb, label = PM['sk'].make_skirt(ctx, code)
        add_variant(e, 'skirts__' + code, None, mb, label)
    e = slot('arches', root)
    for code in pick(VS.AR_CODES):
        mb, label, track = PM['ar'].make_arches(ctx, code)
        add_variant(e, 'arches__' + code, None, mb, label, {'track': track})
    e = slot('spoiler', hinges['boot'])
    for code in pick(PM['sp'].SP_CODES):
        mb, label = PM['sp'].make_spoiler(ctx, code)
        add_variant(e, 'spoiler__' + code, None, mb, label)
    build_lamp_slots(slot, root, parts)
    build_popups(slot, hinges, ctx)
    import cc_roof as RF
    roof = RF.Roof([o for o in (parts['body'], parts.get('canopy')) if o is not None])
    ctx['roof'] = roof
    e = slot('roof', root)
    for code in pick(PM['rf'].RF_CODES):
        mb = PM['rf'].make_roof(roof, code)
        ob = add_variant(e, 'roof__' + code, None, mb, PM['rf'].RF_LABELS[code])
    if getattr(C, 'CONVERTIBLE', False):
        import cc_tops as TP
        TP.build_tops(e, root, parts, add_variant, RF.RF_LABELS)
    e = slot('exhaust', root)
    for code in pick(VR.EX_CODES):
        mb, flames, label = VR.make_exhaust(ctx, code)
        ob = add_variant(e, 'exhaust__' + code, None, mb, label)
        ob['lanes'] = exhaust_lanes(flames)
        for i, (p, r) in enumerate(flames):
            fe = L.empty('Flame__%s_%d' % (code, i), p, ob)
            fe['radius'] = r
    if ONLY:
        return slots, fit, ctx
    import cc_kits as KT
    t1 = time.time()
    KT.build_kits(root, parts, slots, add_variant)
    print('variants built in %.1fs (body kits %.1fs)' % (time.time() - t0, time.time() - t1))
    return slots, fit, ctx


def exhaust_lanes(flames):
    """Which of the diffuser's outlets ('l', 'c', 'r') an exhaust comes out of."""
    return ''.join(sorted({'c' if abs(p[0]) < 0.2 else ('r' if p[0] > 0 else 'l') for p, r in flames}))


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
        hit = a.overlap(b)
        if hit and id(a) in MIDS:
            q = MIDS[id(a)][1][hit[0][0]]
            where.append('%d at (%.3f, %.3f, %.3f)' % (len(hit), q.x, q.y, q.z))
        return len(hit)
    where = []

    def var_list(slot):
        return [c for c in slots[slot].children if '__' in c.name]

    body = bvh_world([parts['body']] + ([parts['canopy']] if parts.get('canopy') else []))
    glass = bvh_world([parts['glass']] + ([parts['glass_canopy']] if parts.get('glass_canopy') else []))
    dnames = [d for d in ('door_l', 'door_r', 'rdoor_l', 'rdoor_r') if d in hinges]
    door_open = {d: bvh_world(mesh_children(hinges[d]), hinge_matrix(hinges[d], *OPEN[d])) for d in dnames}
    doors_closed = bvh_world(sum((mesh_children(hinges[d]) for d in dnames), []))
    engine = bvh_world([bpy.data.objects['EngineBay']])

    def record(name, n, note=''):
        if n and where:
            note = '%s [%s]' % (note, '; '.join(where[:3]))
        where.clear()
        rep['checks'].append({'check': name, 'overlaps': n, 'ok': n == 0, 'note': note})
        if n and ONLY:
            print('  FAIL', name, n, note)

    for v in var_list('skirts') + var_list('arches'):
        obs = mesh_children(v)
        t = bvh_world(obs)
        n = sum(ov(t, door_open[d]) for d in dnames)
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
    df = {v.name: bvh_world(mesh_children(v)) for v in var_list('diffuser')}
    boot_up = bvh_world(mesh_children(hinges['boot']), hinge_matrix(hinges['boot'], *OPEN['boot']))
    for rb in var_list('rbumper'):
        t = bvh_world(mesh_children(rb))
        bad = [n for n, b in df.items() if ov(t, b)]
        record('diffusers vs %s' % rb.name, len(bad), ', '.join(bad))
        record('boot open vs %s' % rb.name, ov(t, boot_up))
    # an exhaust against each diffuser with only the outlets filled that it doesn't use
    for v in var_list('diffuser'):
        bad = []
        for x in var_list('exhaust'):
            obs = [o for o in mesh_children(v) if not (o.name.startswith('Fill_') and o.name[5] in x['lanes'])]
            if ov(bvh_world(obs), ex[x.name]):
                bad.append(x.name)
        record('exhausts vs %s' % v.name, len(bad), ', '.join(bad))
    sp = {v.name: bvh_world(mesh_children(v), Matrix.Translation((0, 0, -0.0015))) for v in var_list('splitter')}
    for fb in var_list('fbumper'):
        t = bvh_world([o for o in mesh_children(fb)])
        bad = [n for n, b in sp.items() if ov(t, b)]
        record('splitters vs %s' % fb.name, len(bad), ', '.join(bad))
    ar = {v.name: bvh_world(mesh_children(v)) for v in var_list('arches')}
    for bn in var_list('bonnet'):
        M = hinge_matrix(hinges['bonnet'], *OPEN['bonnet'])
        shut, up = bvh_world(mesh_children(bn)), bvh_world(mesh_children(bn), M)
        bad = [n for n, b in ar.items() if ov(shut, b) or ov(up, b)]
        record('arches vs %s, shut and open' % bn.name, len(bad), ', '.join(bad))
    for other in var_list('skirts') + var_list('fbumper') + var_list('rbumper'):
        t = bvh_world(mesh_children(other))
        bad = [n for n, b in ar.items() if ov(t, b)]
        record('arches vs %s' % other.name, len(bad), ', '.join(bad))
    # bonnet extras vs windscreen/body when closed
    for v in var_list('bonnet'):
        obs = mesh_children(v)
        record('bonnet closed: %s vs body+glass' % v.name, ov(bvh_world(obs), body) + ov(bvh_world(obs), glass))
    # lamps vs front/rear parts
    # every lamp design against every part around it
    heads = {v.name: bvh_world(mesh_children(v)) for v in var_list('headlight')}
    tails = {v.name: bvh_world(mesh_children(v)) for v in var_list('taillight')}
    for v in var_list('fbumper') + var_list('grille') + var_list('bonnet') + var_list('splitter'):
        t = bvh_world(mesh_children(v))
        bad = [n for n, b in heads.items() if ov(t, b)]
        record('headlights vs %s' % v.name, len(bad), ', '.join(bad))
    for v in var_list('rbumper') + var_list('exhaust') + var_list('spoiler'):
        t = bvh_world(mesh_children(v))
        bad = [n for n, b in tails.items() if ov(t, b)]
        record('taillights vs %s' % v.name, len(bad), ', '.join(bad))
    boot = mesh_children(hinges['boot'])
    boot = [o for o in boot if not any(o.name.startswith(s + '__') or o.name.startswith(s + '__')
                                       for s in ('spoiler',)) and '__' not in o.name and not o.name.endswith('_x')]
    for label, M in (('closed', None), ('open', hinge_matrix(hinges['boot'], *OPEN['boot']))):
        t = bvh_world(boot, M)
        bad = [n for n, b in tails.items() if ov(t, b)]
        record('taillights vs boot %s' % label, len(bad), ', '.join(bad))
    # pop-ups: raised against the glass; and their lids and shut lines lie on every bonnet's skin, with
    # nothing of the bonnet standing over them
    pods = [o for o in bpy.data.objects if o.name.startswith('PopPod_')]
    for p in pods:
        he = p.parent
        if 'open' not in he:
            continue
        mw = he.matrix_world
        record('%s raised vs glass' % p.name, ov(bvh_world([p], mw @ Matrix.Rotation(he['open'], 4, 'X') @ mw.inverted()), glass))
    lids = [o for o in bpy.data.objects if o.name.startswith('popup__')]
    if lids:
        rim = [v.co for v in lids[0].data.vertices]
        for v in var_list('bonnet'):
            t = bvh_world(mesh_children(v))
            zz = [(q, t.ray_cast(Vector((q.x, q.y, 3.0)), Vector((0, 0, -1)))[0]) for q in (lids[0].matrix_world @ q for q in rim)]
            bad = [q for q, h in zz if h is None or not -0.0005 < q.z - h.z < 0.006]
            record('pop-up lids lie on %s' % v.name, len(bad))
    # tyres at each corner (with the arch kit's track offset) vs body and every outer part
    tyre = lambda m: L.tyre_of(m)
    for v in var_list('arches'):
        track = v.get('track', 0.0)
        tb = []
        for n in ('FL', 'FR', 'RL', 'RR'):
            m = bpy.data.objects['Wheel_' + n].matrix_world.translation
            sx = 1 if m.x > 0 else -1
            M = Matrix.Translation((m.x + sx * track, m.y, m.z)) @ Matrix.Diagonal((sx, 1, 1, 1))
            tb.append(bvh_world([tyre(m)], M))
        others = [body, bvh_world(mesh_children(v))]
        n = sum(ov(t, o) for t in tb for o in others)
        record('tyres (track +%.3f) vs body + %s' % (track, v.name), n)
    tyres0 = []
    for n in ('FL', 'FR', 'RL', 'RR'):
        m = bpy.data.objects['Wheel_' + n].matrix_world.translation
        sx = 1 if m.x > 0 else -1
        tyres0.append(bvh_world([tyre(m)], Matrix.Translation((m.x + sx * 0.05, m.y, m.z)) @ Matrix.Diagonal((sx, 1, 1, 1))))
    for v in var_list('skirts') + var_list('fbumper') + var_list('rbumper') + var_list('splitter'):
        t = bvh_world(mesh_children(v))
        record('tyres (widest track) vs %s' % v.name, sum(ov(t, tt) for tt in tyres0))
    # roof parts: against the body and glass, the doors (open and closed), the boot and every spoiler
    # (closed and open), the wipers and the light bar's neighbours
    boot_M = hinge_matrix(hinges['boot'], *OPEN['boot'])
    roof_parts = [v for v in var_list('roof') if not v.get('top')]
    sp_closed = {v.name: bvh_world(mesh_children(v)) for v in var_list('spoiler')}
    sp_open = {v.name: bvh_world(mesh_children(v), boot_M) for v in var_list('spoiler')}
    boot_only = [o for o in mesh_children(hinges['boot']) if '__' not in o.name and not o.name.endswith('_x')]
    boot_c, boot_o = bvh_world(boot_only), bvh_world(boot_only, boot_M)
    wipers = bvh_world([bpy.data.objects['Wipers']])
    for v in roof_parts:
        t = bvh_world(mesh_children(v))
        if t is None:
            continue
        record('roof: %s vs body + glass + wipers' % v.name, ov(t, body) + ov(t, glass) + ov(t, wipers))
        record('roof: %s vs doors open + closed' % v.name, sum(ov(t, door_open[d]) for d in dnames) + ov(t, doors_closed))
        record('roof: %s vs boot closed + open' % v.name, ov(t, boot_c) + ov(t, boot_o))
        bad = [n for n in sp_closed if ov(t, sp_closed[n]) or ov(t, sp_open[n])]
        record('roof: %s vs spoilers (boot closed and open)' % v.name, len(bad), ', '.join(bad))
    import cc_kits as KT
    KT.check(parts, slots, record, ov, bvh_world, hinges, OPEN, hinge_matrix)
    if parts.get('canopy'):
        import cc_tops as TP
        TP.check(parts, slots, record, ov, bvh_world, mesh_children, door_open, hinges)
    rep['failed'] = [c for c in rep['checks'] if not c['ok']]
    return rep


def main():
    reset()
    root = L.empty('CharCar', (0, 0, 0))
    parts = build_body(root)
    if STAGE == 'body':
        if hasattr(C, 'KIT'):
            build_details_kit(root, parts)
        else:
            build_lamps(root, parts)
        build_wheels(root)
        for k in ('fbumper', 'rbumper', 'bonnet'):
            B.bm_to_named_obj(parts[k + '_bm'].copy(), 'Stock_' + k, parts['regions'], gap=0.0022,
                              parent=root if k != 'bonnet' else parts['hinges']['bonnet'])
        export(OUT_GLB)
        print('exported body preview', OUT_GLB)
        return
    build_details(root, parts)
    if getattr(C, 'CONVERTIBLE', False):
        split_canopy(root, parts)
    build_wheels(root)
    slots, fit, ctx = build_variants(root, parts)
    if ONLY:
        out = OUT_GLB.replace('-raw', '-quick')
        export(out)
        print('exported quick look', out)
        if os.environ.get('CC_CHECK'):                   # the same checks on just these variants
            try:
                check_fitment(parts, slots, fit)
            except KeyError as e:                        # no body kits in a quick build
                print('stopped at the kits', e)
        return
    rep = check_fitment(parts, slots, fit)
    import cc_stance as ST
    st, st_bad = ST.analyse(root, slots)
    rep['stance'] = st
    for k in st_bad:
        rep['checks'].append({'check': 'stance: %s at stock height' % k, 'overlaps': 1, 'ok': False, 'note': ''})
    rep['failed'] = [c for c in rep['checks'] if not c['ok']]
    print('counts', rep['counts'])
    print('fitment checks: %d run, %d failed' % (len(rep['checks']), len(rep['failed'])))
    for f in rep['failed']:
        print('  FAIL', f['check'], f['overlaps'], f['note'])
    os.makedirs(os.path.join(HERE, 'fit'), exist_ok=True)
    with open(os.path.join(HERE, 'fit', CAR + '.json'), 'w') as fh:
        json.dump(fit, fh, indent=1, default=list)
    with open(os.path.join(HERE, 'fit', CAR + '_report.json'), 'w') as fh:
        json.dump(rep, fh, indent=1)
    tris = sum(L.tri_count(o) for o in bpy.data.objects if o.type == 'MESH')
    print('triangles', tris)
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
    export(OUT_GLB)
    print('exported', OUT_GLB)


if __name__ == '__main__':
    main()

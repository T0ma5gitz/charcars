"""Factory faces: each car's own eyes, nose and mouth, so no two stock cars share an expression.

A car's lens patches and grille aperture stay where its body layout puts them (every bumper, bonnet and
lamp design depends on that). The factory lamps here do not fill the patch with a black box: the patch
is closed with flush bodywork (or a gloss mask) and a shaped eye is cut into it.

  Rocket   cheeky   big round eyes in a full-width gloss mask, red pinstripe, a grin with upturned ends
  Ronin    angry    slanted slits under a heavy brow, a narrow shield nose, a downturned mouth
  Kitsune  happy    wide oval eyes in smooth bodywork, no upper grille, a big open smile

Shapes are drawn in (x, z) for the right-hand side and mapped onto the surface.
"""
import math
from mathutils import Vector
from cc_lib import MB, lerp
import cc_shape as S
import cc_sculpt as K
import cc_lamps as LP
from cc_body import shrink_boundary


# ---------------------------------------------------------------- shapes (x, z)
def ellipse(cx, cz, rx, rz, tilt=0.0, n=44, p=2.0):
    out = []
    c, s = math.cos(tilt), math.sin(tilt)
    for k in range(n):
        a = 2 * math.pi * k / n
        ca, sa = math.cos(a), math.sin(a)
        x = math.copysign(abs(ca) ** (2 / p), ca) * rx
        z = math.copysign(abs(sa) ** (2 / p), sa) * rz
        out.append((cx + x * c - z * s, cz + x * s + z * c))
    return out


def grin(half, z_low, z_top, lift_low, lift_top, n=22, power=2.0, tip=0.012):
    """A mouth: its lower and upper lips are curves that rise (lift > 0, a smile) or fall (a frown)
    towards the ends at +-half."""
    lo, hi = [], []
    for k in range(n + 1):
        t = lerp(-1, 1, k / n)
        e = abs(t) ** power
        x = t * half
        zl, zh = z_low + lift_low * e, z_top + lift_top * e
        if zh - zl < tip:
            m = (zh + zl) / 2
            zl, zh = m - tip / 2, m + tip / 2
        lo.append((x, zl))
        hi.append((x, zh))
    return lo + list(reversed(hi))


# ---------------------------------------------------------------- eyes
def masked(F, polys, mat, depth=0.055, wall='trim_black', back='trim_black', res=0.0105):
    """The lens patch closed with a flush skin of `mat`, with the given (x, z) openings cut in it."""
    bm = F.bm.copy()
    K.refine(bm, res, iters=4)
    bm.normal_update()
    shrink_boundary(bm, 0.0003)        # meets the bodywork round it, so the skin reads as one panel
    bm.normal_update()
    walls = S.cut(bm, polys, 'y', 1, depth, wall, back, min_dot=0.12)
    o = S.bm_to_mb(bm, mat)
    bm.free()
    o.extend(walls)
    return o


def to_uv(F, poly):
    """(x, z) outline on the patch -> the lamp frame's (u, v)."""
    out = []
    for (x, z) in poly:
        p, _ = K.front_pt(F.bvh, x, z)
        if p is None:
            p, _, _, _ = F.bvh.find_nearest(Vector((x, F.c.y, z)))
        out.append(F.uv_of(p))
    return out


def uv_pt(F, x, z):
    return to_uv(F, [(x, z)])[0]


def rocket_eye(F):
    L = LP.Lamp(F)
    # the mask is gloss black and runs on into the grille
    cx, cz, r = 0.668, 0.713, 0.071
    c = uv_pt(F, cx, cz)
    L.add(LP.plate_holes(F, 0.0004, 'trim_gloss', [(c[0], c[1], r + 0.004)]))
    L.at(LP.ring(r - 0.001, r + 0.007, -0.03, 0.007, 'trim_chrome', seg=48), *c)
    L.at(LP.cup(r, r * 0.42, 'trim_chrome', -0.004, seg=48), *c)
    L.at(LP.annulus(r * 0.80, r * 0.93, 'lamp_sig', -0.006, 48), *c)
    L.at(LP.ring(r * 0.36, r * 0.42, -0.026, -0.008, 'trim_gloss', seg=28), *c)
    L.at(LP.dome(r * 0.36, r * 0.16, 'lamp_led', -0.018, seg=24), *c)
    L.at(LP.dome(r, r * 0.17, 'lens_clear', -0.002, seg=48), *c)
    # an orange blink at the corner
    a = [uv_pt(F, x, z) for (x, z) in ((0.775, 0.665), (0.812, 0.672), (0.812, 0.745), (0.775, 0.752))]
    L.add(LP.plate(F, a, 0.002, 'lamp_amber', res=0.008))
    # the red pinstripe carries on from the grille along the top and bottom of the mask
    for (za, zb) in ((0.634, 0.641), (0.768, 0.803)):
        L.add(LP.led_path(F, [uv_pt(F, x, lerp(za, zb, ((x - 0.40) / 0.40) ** 2)) for x in
                              [lerp(0.4235, 0.80, k / 14) for k in range(15)]], 0.0036, 'trim_red', w=0.0032, thick=0.003))
    return L.mb


def ronin_eye(F):
    L = LP.Lamp(F)
    # a slit that drops towards the grille: low and thin inboard, taller at the wing
    slit = S.rounded_poly([(0.345, 0.640), (0.62, 0.652), (0.835, 0.690), (0.812, 0.774), (0.60, 0.716), (0.345, 0.666)], 0.008, 4)
    L.mb.extend(masked(F, [slit], 'paint_body', depth=0.05))
    uv = to_uv(F, S.shrink_poly(slit, 0.003))
    L.add(LP.plate(F, uv, -0.004, 'lens_smoke', res=0.012))
    L.add(LP.plate(F, uv, -0.03, 'trim_gloss', res=0.02))
    # the brow: one hard line of light under the top edge
    L.add(LP.led_path(F, [uv_pt(F, x, z) for x, z in ((0.355, 0.662), (0.60, 0.704), (0.803, 0.758), (0.822, 0.698))],
                      -0.007, 'lamp_sig', w=0.0032))
    for (x, z, r) in ((0.60, 0.678, 0.0175), (0.675, 0.692, 0.0215), (0.755, 0.713, 0.0255)):
        L.at(LP.projector(r, bezel='trim_satin'), *uv_pt(F, x, z), d=-0.01)
    return L.mb


def kitsune_eye(F):
    L = LP.Lamp(F)
    eye = ellipse(0.622, 0.600, 0.136, 0.063, tilt=0.10, p=2.25)
    L.mb.extend(masked(F, [eye], 'paint_body', depth=0.05, wall='trim_chrome', back='trim_chrome'))
    uv = to_uv(F, S.shrink_poly(eye, 0.002))
    L.add(LP.plate(F, uv, -0.0015, 'lens_clear', res=0.012))
    L.add(LP.plate(F, uv, -0.034, 'trim_chrome', res=0.02))
    c = uv_pt(F, 0.603, 0.597)
    r = 0.047
    L.at(LP.ring(r, r + 0.005, -0.02, -0.006, 'trim_chrome', seg=40), *c)
    L.at(LP.annulus(r * 0.82, r, 'lamp_sig', -0.0075, 40), *c)
    L.at(LP.annulus(r * 0.56, r * 0.82, 'trim_gloss', -0.011, 36), *c)
    L.at(LP.dome(r * 0.56, r * 0.2, 'lamp_led', -0.013, seg=28), *c)
    c2 = uv_pt(F, 0.705, 0.614)
    L.at(LP.round_lamp(0.024, core='lamp_amber', lens='lens_clear', bulb=0.5, cup_depth=0.3), *c2, d=-0.008)
    return L.mb


def outlaw_eye(F):
    # two sealed beams per side at the back of the tunnel, over slats that run on from the grille
    L = LP.Lamp(F)
    u0, u1, v0, v1 = F.rect(0.004)
    r = 0.069
    cs = [uv_pt(F, 0.455, 0.664), uv_pt(F, 0.672, 0.664)]
    L.add(LP.plate(F, F.star(0.001, 96), -0.034, 'mesh_dark'))
    for k in range(7):
        v = v0 + (v1 - v0) * (k + 0.5) / 7
        L.add(LP.led_path(F, [(u0, v), (u1, v)], -0.022, 'trim_satin', w=0.0028, thick=0.010))
    for (u, v) in cs:
        L.at(LP.ring(r + 0.001, r + 0.011, -0.034, 0.010, 'trim_chrome', seg=44), u, v, 0.0)
        L.at(LP.cup(r + 0.001, r * 0.5, 'trim_chrome', 0.002, seg=44), u, v, 0.0)
        L.at(LP.annulus(r * 0.84, r * 0.95, 'lamp_sig', -0.001, 44), u, v, 0.0)
        L.at(LP.dome(r * 0.30, r * 0.2, 'lamp_led', -r * 0.38, seg=20), u, v, 0.0)
        L.at(LP.dome(r, r * 0.20, 'lens_clear', 0.004, seg=44), u, v, 0.0)
    a = [uv_pt(F, x, z) for (x, z) in ((0.780, 0.615), (0.835, 0.615), (0.835, 0.712), (0.780, 0.712))]
    L.add(LP.plate(F, a, -0.012, 'lamp_amber', res=0.01))
    return L.mb


def outlaw_tail(F):
    # three tall chrome-edged bars a side, deep in the tail
    L = LP.Lamp(F)
    u0, u1, v0, v1 = F.rect(0.004)
    W, H = u1 - u0, v1 - v0
    L.add(LP.plate(F, F.star(0.001, 96), -0.012, 'trim_gloss'))
    w = W * 0.255
    for k in range(3):
        uc = u0 + W * (0.17 + 0.33 * k)
        box = S.rect(0, 0, w, H * 0.80, 0.012)
        L.at(LP.slab(S.rect(0, 0, w + 0.014, H * 0.80 + 0.014, 0.016), -0.012, 0.014, 'trim_chrome'), uc, (v0 + v1) / 2)
        L.at(LP.slab(box, 0.0142, 0.019, 'lens_red', 'trim_chrome'), uc, (v0 + v1) / 2)
        L.at(LP.slab(S.rect(0, 0, w * 0.72, H * 0.66, 0.008), 0.0192, 0.0200, 'lamp_red'), uc, (v0 + v1) / 2)
        L.at(LP.slab(S.rect(0, 0, w * 0.16, H * 0.62, 0.004), 0.0202, 0.0208, 'lamp_sig_red'), uc, (v0 + v1) / 2)
    return L.mb


def razor_eye(F):
    # no eyes at all: a gloss black visor with one line of light that carries on across the nose,
    # and three flat LED blocks under it
    L = LP.Lamp(F)
    u0, u1, v0, v1 = F.rect(0.004)
    H = v1 - v0
    L.add(LP.plate(F, F.star(0.001, 96), -0.006, 'trim_gloss'))
    vm = to_uv(F, [(0.62, F.c.z + 0.010)])[0][1]
    L.add(LP.led_path(F, [(lerp(u0 + 0.004, u1 - 0.012, k / 20), vm) for k in range(21)], -0.002, 'lamp_sig', w=0.0038))
    W = u1 - u0
    flip = 1 if to_uv(F, [(0.80, F.c.z)])[0][0] > to_uv(F, [(0.60, F.c.z)])[0][0] else -1
    uc = (u0 + u1) / 2
    for k in range(3):
        u = uc + flip * W * (-0.24 + 0.215 * k)
        L.add(LP.plate(F, S.rect(u, vm - 0.0255, W * 0.185, 0.024, 0.003), -0.003, 'trim_chrome', res=0.008))
        L.add(LP.plate(F, S.rect(u, vm - 0.0255, W * 0.165, 0.017, 0.002), -0.0015, 'lamp_led', res=0.008))
    L.add(LP.plate(F, S.rect(uc + flip * W * 0.41, vm - 0.0255, W * 0.09, 0.024, 0.003), -0.002, 'lamp_amber', res=0.008))
    return L.mb


def razor_tail(F):
    # the lamps hide behind the black slats that run the full width of the tail, and glow through them
    L = LP.Lamp(F)
    u0, u1, v0, v1 = F.rect(0.004)
    L.add(LP.plate(F, F.star(0.001, 96), -0.020, 'trim_gloss'))
    z0, z1 = F.c.z - 0.145, F.c.z + 0.145
    n = 6
    H = v1 - v0
    vs = lambda t: v0 + H * t
    outer = 1 if to_uv(F, [(0.80, F.c.z)])[0][0] > to_uv(F, [(0.60, F.c.z)])[0][0] else -1
    W = u1 - u0
    uc = (u0 + u1) / 2
    L.add(LP.plate(F, S.rect(uc, vs(0.5), W * 0.94, H * 0.90, 0.006), -0.014, 'lens_red', res=0.02))
    for k in range(n + 1):
        v = vs(k / n)
        if 0 < k < n:
            for (a, b, m) in ((0.05, 0.60, 'lamp_red'), (0.62, 0.74, 'lamp_amber'), (0.76, 0.95, 'lamp_red')):
                q = [uc + outer * W * (t - 0.5) for t in (a, b)]
                L.add(LP.led_path(F, [(lerp(q[0], q[1], i / 8), v) for i in range(9)], -0.010, m, w=0.0085))
    for k in range(n):
        v = vs((k + 0.5) / n)
        L.add(LP.led_path(F, [(lerp(u0, u1, i / 14), v) for i in range(15)], 0.004, 'trim_satin', w=0.0085, thick=0.012))
    v = vs(0.965)
    L.add(LP.led_path(F, [(lerp(u0 + 0.006, u1 - 0.006, i / 14), v) for i in range(15)], -0.004, 'lamp_sig_red', w=0.0035))
    return L.mb


def badger_eye(F):
    # one honest round lamp a side, its top cut off by a straight steel brow: gruff, but on your side.
    # An amber lamp and a clear one sit stacked beside it.
    L = LP.Lamp(F)
    z = F.c.z
    cx, cz, r = 0.648, z - 0.004, 0.0865
    c = uv_pt(F, cx, cz)
    small = [(0.795, z + 0.042, 'lamp_amber'), (0.795, z - 0.046, 'lens_clear')]
    cs = [(uv_pt(F, x, zz), m) for x, zz, m in small]
    L.add(LP.plate_holes(F, 0.0006, 'trim_black', [(c[0], c[1], r + 0.008)] + [(q[0], q[1], 0.0305) for q, _ in cs]))
    L.at(LP.ring(r, r + 0.013, -0.02, 0.012, 'trim_chrome', seg=48), *c)
    L.at(LP.cup(r + 0.001, r * 0.46, 'trim_chrome', -0.002, seg=48), *c)
    L.at(LP.annulus(r * 0.86, r * 0.97, 'lamp_sig', -0.003, 48), *c)
    L.at(LP.dome(r * 0.30, r * 0.2, 'lamp_led', -r * 0.34, seg=22), *c)
    L.at(LP.dome(r, r * 0.20, 'lens_clear', 0.004, seg=48), *c)
    for q, m in cs:
        L.at(LP.ring(0.0265, 0.0325, -0.016, 0.008, 'trim_chrome', seg=30), *q)
        L.at(LP.cup(0.027, 0.012, 'trim_chrome', -0.002, seg=26), *q)
        L.at(LP.dome(0.026, 0.010, m, 0.002, seg=26), *q)
        if m == 'lens_clear':
            L.at(LP.dome(0.009, 0.006, 'lamp_led', -0.010, seg=16), *q)
    # the brow
    q = [uv_pt(F, x, zz) for x, zz in ((0.532, z + 0.050), (0.742, z + 0.066), (0.742, z + 0.098), (0.532, z + 0.098))]
    L.add(LP.plate(F, q, 0.0225, 'paint_body', res=0.02))
    q2 = [uv_pt(F, x, zz) for x, zz in ((0.532, z + 0.046), (0.742, z + 0.062), (0.742, z + 0.067), (0.532, z + 0.051))]
    L.add(LP.plate(F, q2, 0.0220, 'trim_black', res=0.02))
    return L.mb


def badger_tail(F):
    # three round lamps stacked up each corner post: stop, blink, reverse
    L = LP.Lamp(F)
    u0, u1, v0, v1 = F.rect(0.004)
    L.add(LP.plate(F, F.star(0.001, 96), -0.002, 'trim_black'))
    W, H = u1 - u0, v1 - v0
    r = min(W * 0.40, H * 0.142)
    zc = F.c.z
    xs = 0.803
    for dz, m, glow in ((0.095, 'lens_red', 'lamp_red'), (0.0, 'lamp_amber', None), (-0.095, 'lens_red', 'lamp_red')):
        q = uv_pt(F, xs, zc + dz)
        L.at(LP.ring(r, r + 0.0055, -0.008, 0.014, 'trim_chrome', seg=34), *q)
        if glow:
            L.at(LP.annulus(r * 0.50, r * 0.90, glow, 0.002, 34), *q)
            L.at(LP.annulus(r * 0.14, r * 0.38, 'lamp_sig_red', 0.002, 26), *q)
            L.at(LP.disc(r, 'trim_gloss', 0.001, seg=30), *q)
        L.at(LP.dome(r, r * 0.24, m, 0.008, seg=34), *q)
    return L.mb


EYES = {'badger': badger_eye, 'razor': razor_eye, 'hatch': rocket_eye, 'saloon': ronin_eye, 'coupe': kitsune_eye, 'muscle': outlaw_eye}
TAILS = {'badger': badger_tail, 'razor': razor_tail, 'muscle': outlaw_tail}


def factory_eye(car, bm_right):
    """The car's factory right-hand headlight (the left is its mirror), or None if it has no face here."""
    fn = EYES.get(car)
    return fn(LP.LampFrame(bm_right)) if fn else None


def factory_tail(car, bm_right):
    fn = TAILS.get(car)
    return fn(LP.LampFrame(bm_right)) if fn else None

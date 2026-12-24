"""Spec of the "Kitsune": an original small two-seat sports coupe with a fixed hardtop.

Low, short and wide-hipped: a long bonnet that dips between raised front wings, a cabin set well
back with a bubble roof and a fastback rear screen, a short tail, oval lamps that wrap round the
corners and a letterbox grille over a smiling mouth. Front-engined, rear-wheel drive with a
longitudinal four. Build with CC_CAR=coupe.
"""
ID = 'coupe'
NAME = 'Kitsune'

# ---------------------------------------------------------------- key dimensions (metres)
WHEELBASE_F = 1.20
WHEELBASE_R = -1.10
AXLE_Z = 0.315
TRACK_X = 0.74
ARCH_R = 0.372
WHEEL_R = 0.315

NOSE_BASE_Y, NOSE_Y = 1.72, 2.00
TAIL_BASE_Y, TAIL_Y = -1.78, -1.96
SE_N = 2.5


def end_y(s, base, tip):
    return base + (tip - base) * (1 - s ** SE_N) ** (1 / SE_N)


FB_SEAM = 1.70
RB_SEAM = -1.56
BONNET_REAR = 0.785
DOOR_FRONT_Y = 0.74
DOOR_REAR_Y = -0.42
WS_TOP = -0.10
RW_TOP = -0.60
BOOT_FRONT = -1.14
QUARTER = (-0.445, -0.70)
REAR_DOORS = False
CONVERTIBLE = True     # the greenhouse is split off so the roof slot can fit folding tops

HINGE_DOOR = (0.80, DOOR_FRONT_Y - 0.012, 0.52)
HINGE_BONNET = (0.0, BONNET_REAR + 0.012, 0.815)
HINGE_BOOT = (0.0, BOOT_FRONT - 0.012, 0.885)
OPEN = {'door_l': ('Z', -60), 'door_r': ('Z', 60), 'bonnet': ('X', 52), 'boot': ('X', -62)}

NOSE_S = [0.995, 0.98, 0.955, 0.91, 0.84, 0.74, 0.62, 0.50, 0.38, 0.22, 0.0]
TAIL_S = [0.995, 0.98, 0.955, 0.91, 0.84, 0.74, 0.62, 0.50, 0.36, 0.20, 0.0]
NOSE_ST = [(end_y(s, NOSE_BASE_Y, NOSE_Y), s) for s in NOSE_S]
TAIL_ST = [(end_y(s, TAIL_BASE_Y, TAIL_Y), s) for s in TAIL_S]
_n = lambda s: end_y(s, NOSE_BASE_Y, NOSE_Y)
_t = lambda s: end_y(s, TAIL_BASE_Y, TAIL_Y)
GRILLE_Y = 0.5 * (_n(0.38) + _n(0.50))        # letterbox grille: s < 0.44, rows 8-9
LAMP_IN = 0.5 * (_n(0.50) + _n(0.62))         # lamps: s 0.56 .. 0.99
LAMP_Y = 0.5 * (_n(0.98) + _n(0.995))
TL_IN = 0.5 * (_t(0.50) + _t(0.62))           # taillights: s > 0.56
TL_SIDE = -1.70

MID = [-1.78, -1.70, -1.62, RB_SEAM, -1.46, -1.32, BOOT_FRONT, -1.10, -0.96, -0.80, QUARTER[1], RW_TOP, -0.52,
       QUARTER[0], DOOR_REAR_Y, -0.38, -0.24, -0.10, 0.06, 0.24, 0.42, 0.58, 0.70, DOOR_FRONT_Y, BONNET_REAR,
       0.92, 1.06, 1.20, 1.36, 1.50, 1.62, FB_SEAM, 1.72]
ST = list(reversed(TAIL_ST)) + [(y, 1) for y in MID] + NOSE_ST

# wide hips over each axle, pinched at the doors
W = [(-1.96, 0.792), (-1.78, 0.832), (-1.46, 0.856), (-1.10, 0.866), (-0.72, 0.848), (-0.25, 0.834),
     (0.35, 0.836), (0.85, 0.852), (1.20, 0.862), (1.50, 0.852), (1.72, 0.832), (2.00, 0.792)]
ZBOT = [(-1.96, 0.28), (-1.92, 0.24), (-1.80, 0.20), (-1.62, 0.17), (1.58, 0.17), (1.84, 0.19), (2.00, 0.22)]
ZSILL = [(-1.96, 0.31), (-1.84, 0.29), (-1.66, 0.27), (1.66, 0.27), (1.94, 0.29), (2.00, 0.30)]
ZBT = [(-2.0, 0.535), (-1.0, 0.525), (1.2, 0.47), (2.0, 0.445)]
ZHL = [(-2.0, 0.630), (-0.6, 0.610), (1.0, 0.560), (2.0, 0.520)]
ZSH = [(-1.96, 0.715), (-1.3, 0.730), (-0.5, 0.700), (0.74, 0.660), (1.4, 0.630), (2.00, 0.590)]
ZBELT = [(-1.96, 0.832), (-1.78, 0.858), (-1.14, 0.872), (-0.42, 0.838), (0.74, 0.800), (1.20, 0.770),
         (1.72, 0.700), (2.00, 0.655)]
ZROOF = [(-0.60, 1.212), (-0.35, 1.236), (-0.10, 1.232)]
# the bonnet dips between the wing tops; the boot deck crowns slightly
ZDECK = [(-1.96, 0.856), (-1.78, 0.876), (-1.14, 0.882), (0.74, 0.808), (1.20, 0.770), (1.72, 0.700),
         (2.00, 0.668)]
WRE = [(-0.60, 0.548), (-0.30, 0.572), (-0.10, 0.568)]
G = [(-1.96, 0), (BOOT_FRONT, 0), (RW_TOP, 1), (WS_TOP, 1), (DOOR_FRONT_Y, 0), (2.05, 0)]

NROW = 20
OFF_F = [-0.040, -0.028, -0.010, 0.012, 0.022, 0.026, 0.024, 0.016, 0.004, -0.010, -0.024, -0.040, -0.062,
         -0.072, -0.080, -0.086, -0.090, -0.093, -0.095, -0.096]
OFF_R = [-0.034, -0.020, -0.004, 0.012, 0.020, 0.022, 0.018, 0.010, 0.002, -0.004, -0.010, -0.018, -0.036,
         -0.042, -0.046, -0.049, -0.051, -0.052, -0.053, -0.054]
CREASE_ROWS = {9: 0.55, 3: 0.35, 11: 0.5, 4: 0.2, 16: 0.25}
# flared wings: the lower body stands out further, the shoulder rolls in
SIDE_DX = (-0.30, -0.07, -0.026, -0.008, 0.0, 0.006, 0.008, 0.004, -0.008, -0.030)
TUMBLE = 0.05


def classify(ym, j, side):
    S = 'l' if side < 0 else 'r'
    if ym > GRILLE_Y and 8 <= j <= 9:
        return 'hole:grille'
    if ym > FB_SEAM and j < 8:
        return 'fbumper:paint'
    if ym < RB_SEAM and j < 7:
        return 'rbumper:paint'
    if j <= 1:
        return 'body:under'
    if LAMP_Y < ym < LAMP_IN and 8 <= j <= 10:
        return 'hole:headlight_' + S
    if BONNET_REAR < ym < LAMP_Y and j >= 12:
        return 'bonnet:paint'
    if DOOR_FRONT_Y < ym < BONNET_REAR and j >= 15:
        return 'body:trim'
    if DOOR_REAR_Y < ym < DOOR_FRONT_Y and 4 <= j <= 15:
        d = 'door_' + S
        if 12 <= j <= 14 and DOOR_REAR_Y + 0.04 < ym < DOOR_FRONT_Y - 0.04:
            return d + ':glass'
        if j >= 11:
            return d + ':trim'
        return d + ':paint'
    if WS_TOP < ym < DOOR_FRONT_Y and j >= 17:
        return 'glass:glass'
    if RW_TOP < ym < WS_TOP and j >= 16:
        return 'body:roof'
    if BOOT_FRONT < ym < RW_TOP and j >= 17:
        return 'glass:glass'
    if QUARTER[1] < ym < QUARTER[0] and 12 <= j <= 14:
        return 'glass:glass'
    if QUARTER[1] < ym < DOOR_REAR_Y and 11 <= j <= 15:
        return 'body:trim'
    if ym < TL_SIDE and ym > TL_IN and 8 <= j <= 10:
        return 'hole:taillight_' + S
    if ym < BOOT_FRONT and j >= 12:
        return 'boot:paint'
    if ym < TAIL_BASE_Y and j >= 7:
        return 'boot:paint'
    return 'body:paint'


# ---------------------------------------------------------------- fixed details (cc_kit)
LAMPS = ('oval', 'round')
KIT = dict(
    mirror=(0.58, 0.81), mirror_style='aero',
    handle=(-0.26, 0.74), handle_style='pull',
    card=(-0.38, 0.70, 0.72, 0.80),
    wipers=[(0.30, 0.70, -0.20, 0.53), (-0.32, 0.70, -0.80, 0.55)],
    cabin=dict(floor=(-0.66, 0.74, 0.19), seat_y=-0.08, lean=18, seat_z=0.27, buckets=True, rear_y=None,
               dash=(0.42, 0.73), wheel=(0.36, 0.26, 0.70), gear_y=0.18, bulkhead=(-0.62, 0.80), hoop=True,
               boot_floor=(-1.86, -1.20, 0.44), rv_mirror=(-0.04, 1.14), rv_on_screen=True, gauges=False),
    bay=dict(firewall=0.82, radiator=1.78, wing_x=0.62, tower_y=1.20, top=0.70, cyl=4, block=(1.50, 1.00),
             turbos=None, dz=-0.11, rad_z=0.44, airbox=(-0.44, 1.50), battery=(0.44, 0.98)),
    under=dict(silencer_y=-1.645, collector_y=1.0, gearbox_y=0.64, tow_y=1.92, floor_z=0.15,
               front_top=0.70, rear_top=0.62),
    rear_plate_z=0.66,
)

# rounded lids in the front corners of the bonnet, one big round lamp each (cc_popup)
POPUP = dict(x=(0.425, 0.655), y=(1.530, 1.742), sweep=0.022, r=0.036, taper=0.004, deg=45, lamp='round', marker=(0.45, 0.42))
# ---------------------------------------------------------------- variants
PARTS = 'var_coupe'
SPLIT_KX, SPLIT_DZ = 0.94, -0.021
EX_DY, EX_DZ, EX_ZONE_X = -0.025, -0.02, 0.60
EX_ZONE_DY = 0.06
SPLIT_GAP = 0.008
EX_FLOOR_Z = 0.19
REAR_FACE_Z = 0.40
SK_A = (0.825 + 0.725) / 1.8
SK_B = 0.825 - 0.915 * SK_A
SK_DZ = -0.032
AR_DOOR = DOOR_FRONT_Y + 0.055
ARCH_WRAP = True                  # the wings fold flat over the wheels up to the bonnet: arch kits follow them
AR_GILL_Z = AXLE_Z + ARCH_R + 0.05
FB_FACE_Y = NOSE_BASE_Y + 0.04
RB_FACE_Y = TAIL_BASE_Y
FB_LOW_Z = 0.235
RB_LOW_Z = 0.215
DECK_EDGE_Y = -1.855

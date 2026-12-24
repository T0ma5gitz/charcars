"""Spec of the "Badger": an original two-door off-roader.

A box on chunky tyres: slab sides, an upright windscreen, a flat clamshell bonnet and round lamps in a
slatted grille. A ladder chassis with live axles front and rear holds it high off the ground, and the
tailgate swings sideways with the spare wheel on its back. Its suspension goes up, not down.
Build with CC_CAR=badger.
"""
ID = 'badger'
NAME = 'Badger'

# ---------------------------------------------------------------- key dimensions (metres)
WHEELBASE_F = 1.22
WHEELBASE_R = -1.16
TYRE = dict(r=0.392, w=0.245, tread='mud', shoulder=0.014)
AXLE_Z = 0.402
WHEEL_R = 0.402
TRACK_X = 0.742
ARCH_R = 0.462

NOSE_BASE_Y, NOSE_Y = 1.80, 1.89
TAIL_BASE_Y, TAIL_Y = -1.80, -1.86
SE_N = 6.0                        # square corners


def end_y(s, base, tip):
    return base + (tip - base) * (1 - s ** SE_N) ** (1 / SE_N)


FB_SEAM = 1.715
RB_SEAM = -1.655
BONNET_REAR = 0.755
DOOR_FRONT_Y = 0.70
DOOR_REAR_Y = -0.47
WS_TOP = 0.36
RW_TOP = -1.70
BOOT_FRONT = -1.70
QUARTER = (-0.545, -1.60)
REAR_DOORS = False

HINGE_DOOR = (0.868, DOOR_FRONT_Y - 0.012, 0.80)
HINGE_BONNET = (0.0, BONNET_REAR + 0.012, 1.178)
HINGE_BOOT = (-0.756, TAIL_Y - 0.016, 0.95)
# the tailgate is a door: it swings out on its left-hand edge and takes the spare wheel with it
OPEN = {'door_l': ('Z', -62), 'door_r': ('Z', 62), 'bonnet': ('X', 52), 'boot': ('Z', -84)}

NOSE_S = [0.996, 0.985, 0.965, 0.925, 0.84, 0.74, 0.60, 0.50, 0.38, 0.22, 0.0]
TAIL_S = [0.996, 0.985, 0.965, 0.935, 0.86, 0.74, 0.60, 0.50, 0.36, 0.20, 0.0]
NOSE_ST = [(end_y(s, NOSE_BASE_Y, NOSE_Y), s) for s in NOSE_S]
TAIL_ST = [(end_y(s, TAIL_BASE_Y, TAIL_Y), s) for s in TAIL_S]
_n = lambda s: end_y(s, NOSE_BASE_Y, NOSE_Y)
_t = lambda s: end_y(s, TAIL_BASE_Y, TAIL_Y)
GRILLE_Y = LAMP_IN = _n(0.60)
LAMP_Y = 0.5 * (_n(0.965) + _n(0.985))
TL_IN = _t(0.86)
TL_OUT = 0.5 * (_t(0.985) + _t(0.996))

MID = [-1.80, -1.787, -1.755, -1.72, BOOT_FRONT, RB_SEAM, QUARTER[1], -1.40, -1.16, -0.92, -0.70, QUARTER[0], DOOR_REAR_Y,
       -0.42, -0.24, -0.04, 0.16, 0.30, WS_TOP, 0.44, 0.54, 0.66, DOOR_FRONT_Y, BONNET_REAR,
       0.84, 1.02, 1.22, 1.42, 1.60, FB_SEAM, 1.755, 1.80]
ST = list(reversed(TAIL_ST)) + [(y, 1) for y in MID] + NOSE_ST

W = [(-1.86, 0.872), (-1.60, 0.884), (0.0, 0.886), (1.40, 0.884), (1.80, 0.872), (1.89, 0.866)]
ZBOT = [(-1.86, 0.52), (-1.70, 0.475), (-1.60, 0.425), (1.62, 0.425), (1.78, 0.46), (1.89, 0.50)]
ZSILL = [(-1.86, 0.585), (-1.66, 0.545), (-1.50, 0.515), (1.60, 0.515), (1.89, 0.565)]
ZBT = [(-1.86, 0.710), (1.89, 0.715)]
ZHL = [(-1.86, 0.780), (1.89, 0.785)]
ZSH = [(-1.86, 1.010), (0.0, 1.015), (1.89, 1.005)]
ZBELT = [(-1.86, 1.150), (-1.0, 1.158), (0.0, 1.158), (0.70, 1.150), (1.89, 1.118)]
ZROOF = [(-1.70, 1.850), (-1.10, 1.866), (-0.40, 1.868), (0.36, 1.846)]
ZDECK = [(-1.86, 1.170), (0.70, 1.178), (1.30, 1.168), (1.89, 1.142)]
WRE = [(-1.70, 0.742), (-0.6, 0.750), (0.36, 0.744)]
G = [(-1.80, 0), (-1.787, 0.10), (-1.72, 0.90), (BOOT_FRONT, 1), (WS_TOP, 1), (DOOR_FRONT_Y, 0), (1.95, 0)]

NROW = 20
# flat faces: only the bumper's foot tucks under, and the bonnet's edge rolls over
OFF_F = [-0.040, -0.030, -0.016, -0.004, 0.004, 0.008, 0.008, 0.008, 0.008, 0.008, 0.006, 0.000, -0.012,
         -0.016, -0.020, -0.023, -0.026, -0.028, -0.029, -0.030]
OFF_R = [-0.030, -0.022, -0.010, 0.000, 0.004, 0.006, 0.006, 0.006, 0.006, 0.006, 0.005, 0.003, -0.004,
         -0.006, -0.008, -0.010, -0.011, -0.012, -0.012, -0.012]
CREASE_ROWS = {9: 0.55, 3: 0.55, 4: 0.55, 10: 0.45, 11: 0.85, 12: 0.75, 8: 0.35, 7: 0.35, 16: 0.55, 15: 0.45}
SIDE_DX = (-0.28, -0.060, -0.020, -0.006, -0.001, 0.000, 0.000, 0.000, 0.000, -0.010)
TUMBLE = 0.032
FACE_INSET = 0.022
TAIL_INSET = 0.004
INSET_BACK = True
FACE_TRIM = 'trim_black'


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
    if LAMP_Y < ym < LAMP_IN and 8 <= j <= 9:
        return 'hole:headlight_' + S
    if BONNET_REAR < ym < LAMP_Y and j >= 12:
        return 'bonnet:paint'
    if DOOR_FRONT_Y < ym < BONNET_REAR and j >= 15:
        return 'body:trim'
    if DOOR_REAR_Y < ym < DOOR_FRONT_Y and 4 <= j <= 15:
        d = 'door_' + S
        if 12 <= j <= 14 and DOOR_REAR_Y + 0.045 < ym < DOOR_FRONT_Y - 0.035:
            return d + ':glass'
        if j >= 11:
            return d + ':trim'
        return d + ':paint'
    if WS_TOP < ym < DOOR_FRONT_Y and j >= 17:
        return 'glass:glass'
    if RW_TOP < ym < WS_TOP and j >= 16:
        return 'body:roof'
    if QUARTER[1] < ym < QUARTER[0] and 12 <= j <= 14:
        return 'glass:glass'
    if QUARTER[0] < ym < DOOR_REAR_Y and 11 <= j <= 15:
        return 'body:trim'
    if ym < BOOT_FRONT and ym > TAIL_BASE_Y and j >= 16:
        return 'boot:glass' if j >= 17 and ym > -1.787 and ym < -1.72 else 'boot:paint'
    if TL_OUT > ym > TL_IN and ym < TAIL_BASE_Y and 7 <= j <= 9:
        return 'hole:taillight_' + S
    if ym < TL_IN and j >= 7:
        return 'boot:paint'
    return 'body:paint'


# ---------------------------------------------------------------- fixed details (cc_kit)
LAMPS = ('oval', 'bars3')
KIT = dict(
    mirror=(0.58, 1.20), mirror_style='truck',
    handle=(-0.33, 1.065), handle_style='pull',
    card=(-0.43, 0.66, 0.815, 1.150),
    wipers=[(0.30, 0.665, -0.12, 0.55), (-0.34, 0.665, -0.74, 0.55)],
    cabin=dict(dz=0.235, floor=(-1.62, 0.66, 0.225), seat_y=-0.08, rear_y=-0.92, dash=(0.33, 0.895), wheel=(0.37, 0.19, 0.87),
               gear_y=0.14, boot_floor=(-1.66, -1.18, 0.30), rv_mirror=(0.30, 1.50), rv_on_screen=True, gauges=True, grab=True),
    bay=dict(firewall=0.79, radiator=1.70, wing_x=0.64, tower_y=1.22, top=0.99, wing_top=1.02, base=0.46, cyl=6,
             block=(1.50, 0.90), rad_z=0.84, dz=0.215, turbos=[1.12]),
    under=dict(style='4x4', floor_z=0.36, tow_y=1.80),
    rear_plate_z=0.795, rear_plate_x=-0.42,
)

# ---------------------------------------------------------------- variants
PARTS = 'var_badger'
SPLIT_KX, SPLIT_DZ = 1.0, 0.20
EX_DY, EX_DZ, EX_ZONE_X = TAIL_Y + 1.935, 0.22, 0.62
SPLIT_GAP = 0.008
EX_ZONE_DY = 0.085
EX_FLOOR_Z = 0.44
AR_FLAP_DY = -0.090
SK_A = (0.72 + 0.66) / 1.8
SK_B = 0.72 - 0.915 * SK_A
SK_DZ = 0.225
AR_DOOR = DOOR_FRONT_Y + 0.045
AR_GILL_Z = AXLE_Z + ARCH_R + 0.03
FB_FACE_Y = NOSE_BASE_Y + 0.02
RB_FACE_Y = TAIL_BASE_Y
FB_LOW_Z = 0.50
RB_LOW_Z = 0.52
REAR_FACE_Z = 0.62
DECK_EDGE_Y = -1.84

"""Spec of the "Razor": an original eighties mid-engined wedge.

A doorstop: one straight rake from a knife-edge nose, up the bonnet and the windscreen, to a roof only
1.08 m off the road. The cabin sits far forward; behind it a V12 lies lengthways under a louvred cover
between two flying buttresses. The sides pinch behind the doors and step out again round a tall air
intake. The doors swing up like scissors, the luggage goes in the nose, and the tail is a black slatted
wall. Mid-engined, rear-wheel drive. Build with CC_CAR=razor.
"""
import math

ID = 'razor'
NAME = 'Razor'

# ---------------------------------------------------------------- key dimensions (metres)
WHEELBASE_F = 1.32
WHEELBASE_R = -1.20
TYRE = dict(r=0.322, w=0.225, line=None)
TYRE_REAR = dict(r=0.322, w=0.285, line=None)      # steamrollers
AXLE_Z = 0.322
WHEEL_R = 0.322
TRACK_X = 0.805
ARCH_R = 0.372

NOSE_BASE_Y, NOSE_Y = 2.00, 2.20
TAIL_BASE_Y, TAIL_Y = -1.98, -2.06
SE_N = 4.6


def end_y(s, base, tip):
    return base + (tip - base) * (1 - s ** SE_N) ** (1 / SE_N)


FB_SEAM = 1.76
RB_SEAM = -1.66
BONNET_REAR = 0.93
DOOR_FRONT_Y = 0.86
DOOR_REAR_Y = -0.44
WS_TOP = 0.02
RW_TOP = -0.50
BOOT_FRONT = -0.64
SAIL_END = RB_SEAM                 # where the buttresses run out into the tail deck
QUARTER = (-0.46, -0.48)
REAR_DOORS = False
MID_ENGINE = True

HINGE_DOOR = (0.86, DOOR_FRONT_Y - 0.075, 0.62)
HINGE_BONNET = (0.0, BONNET_REAR + 0.012, 0.79)
HINGE_BOOT = (0.0, BOOT_FRONT - 0.012, 0.925)
# scissor doors: they turn up and forwards about their front corner
OPEN = {'door_l': ('X', -62), 'door_r': ('X', -62), 'bonnet': ('X', 48), 'boot': ('X', -46)}

NOSE_S = [0.995, 0.98, 0.955, 0.91, 0.84, 0.74, 0.62, 0.50, 0.38, 0.22, 0.0]
TAIL_S = [0.995, 0.98, 0.955, 0.925, 0.84, 0.74, 0.62, 0.50, 0.36, 0.20, 0.0]
NOSE_ST = [(end_y(s, NOSE_BASE_Y, NOSE_Y), s) for s in NOSE_S]
TAIL_ST = [(end_y(s, TAIL_BASE_Y, TAIL_Y), s) for s in TAIL_S]
_n = lambda s: end_y(s, NOSE_BASE_Y, NOSE_Y)
_t = lambda s: end_y(s, TAIL_BASE_Y, TAIL_Y)
GRILLE_Y = LAMP_IN = _n(0.50)
LAMP_Y = 0.5 * (_n(0.98) + _n(0.995))
TL_IN = _t(0.50)
TL_OUT = 0.5 * (_t(0.955) + _t(0.98))

MID = [-1.98, -1.90, -1.82, -1.74, RB_SEAM, -1.52, -1.38, -1.20, -1.02, -0.86, -0.72, BOOT_FRONT, -0.585, -0.555,
       RW_TOP, -0.478, DOOR_REAR_Y, -0.39, -0.24, -0.10, WS_TOP, 0.16, 0.34, 0.52, 0.70, 0.82, DOOR_FRONT_Y, BONNET_REAR,
       1.04, 1.18, 1.32, 1.46, 1.62, FB_SEAM, 1.88, 1.95, 2.00]
ST = list(reversed(TAIL_ST)) + [(y, 1) for y in MID] + NOSE_ST

# narrow at the nose, pinched at the doors' trailing edge, very wide over the rear wheels
W = [(-2.06, 0.950), (-1.98, 0.965), (-1.60, 0.985), (-1.20, 0.990), (-0.80, 0.955), (-0.45, 0.905), (0.10, 0.905),
     (0.86, 0.925), (1.32, 0.945), (1.76, 0.930), (2.00, 0.905), (2.20, 0.880)]
ZBOT = [(-2.06, 0.27), (-2.00, 0.24), (-1.86, 0.20), (-1.62, 0.150), (1.70, 0.150), (1.95, 0.155), (2.20, 0.175)]
ZSILL = [(-2.06, 0.31), (-1.90, 0.29), (-1.66, 0.25), (1.72, 0.25), (2.00, 0.245), (2.20, 0.235)]
ZBT = [(-2.06, 0.530), (-1.0, 0.510), (0.6, 0.470), (1.30, 0.430), (2.20, 0.355)]
ZHL = [(-2.06, 0.640), (-0.5, 0.600), (0.6, 0.555), (1.30, 0.505), (2.20, 0.398)]
ZSH = [(-2.06, 0.800), (-1.20, 0.785), (-0.45, 0.740), (0.60, 0.665), (1.32, 0.615), (2.20, 0.474)]
ZBELT = [(-2.06, 0.915), (-1.60, 0.915), (-1.20, 0.905), (-0.45, 0.855), (0.60, 0.785), (0.93, 0.762), (1.32, 0.728),
         (1.70, 0.626), (2.00, 0.542), (2.20, 0.495)]
ZROOF = [(-0.50, 1.070), (-0.24, 1.080), (0.02, 1.066)]
ZDECK = [(-2.06, 0.948), (-1.66, 0.944), (-0.64, 0.925), (0.86, 0.792), (0.93, 0.778), (1.32, 0.690), (1.70, 0.600),
         (2.00, 0.546), (2.20, 0.502)]
WRE = [(-0.50, 0.520), (-0.24, 0.545), (0.02, 0.535)]
G = [(-2.06, 0), (BOOT_FRONT, 0), (-0.585, 0.30), (-0.555, 0.62), (RW_TOP, 1), (WS_TOP, 1), (DOOR_FRONT_Y, 0), (2.25, 0)]

NROW = 20
# a chisel: the nose's leading edge is its lamp line, the bumper rakes back under it
OFF_F = [-0.078, -0.070, -0.062, -0.052, -0.038, -0.025, -0.010, 0.004, 0.018, 0.014, 0.002, -0.012, -0.018,
         -0.022, -0.025, -0.027, -0.029, -0.031, -0.032, -0.033]
# the tail is cut off flat
OFF_R = [-0.060, -0.045, -0.020, 0.000, 0.010, 0.012, 0.010, 0.004, 0.000, 0.000, 0.004, 0.010, 0.012,
         0.012, 0.012, 0.012, 0.012, 0.012, 0.012, 0.012]
CREASE_ROWS = {9: 0.95, 3: 0.6, 11: 0.92, 4: 0.7, 5: 0.75, 10: 0.2, 12: 0.75, 16: 0.7, 14: 0.75, 15: 0.6, 8: 0.6, 7: 0.3}
SIDE_DX = (-0.30, -0.10, -0.062, -0.040, -0.006, -0.006, -0.002, 0.002, 0.010, -0.010)
TUMBLE = 0.036

INTAKE = (-0.478, -0.555)         # the step behind the doors: its face is the intake's mouth
INTAKE_OUT = 0.075
CHANNEL = 0.055
FACE_INSET = 0.006
TAIL_INSET = 0.012
INSET_BACK = True
ARCH_PROJECT = True
FACE_TRIM = 'trim_black'


def _lin(a, b, t):
    return a + (b - a) * t


def TWEAK(j, y, s, x, yy, z):
    # the haunch steps out behind the pinch, over the height of the intake, and fades back into the hip
    if 5 <= j <= 9 and y <= INTAKE[1] + 1e-6 and s >= 1:
        k = 1.0 if y > -0.60 else max(0.0, 1 - (-0.60 - y) / 0.60)
        k = k * k * (3 - 2 * k)
        x += INTAKE_OUT * k * {5: 0.80, 9: 0.55}.get(j, 1.0)
    # a channel sinks into the door towards its trailing edge and pours into the intake
    if 6 <= j <= 8 and INTAKE[0] - 1e-6 <= y < 0.55:
        k = (0.55 - y) / 1.0
        x -= CHANNEL * min(1.0, k) ** 1.4 * (0.75 if j == 8 else 1.0)
    # flying buttresses: the roof's edge runs on in one straight line to the tail, clear of the deck
    if SAIL_END - 1e-6 < y < RW_TOP - 1e-6 and 12 <= j <= 16:
        k = 1 - (RW_TOP - y) / (RW_TOP - SAIL_END)
        from cc_lib import kfs
        zd = kfs(ZDECK, y)
        zb = kfs(ZBELT, y)
        wb = kfs(W, y) - TUMBLE
        top = _lin(zd + 0.004, 1.040, k)
        xt = _lin(wb - 0.10, 0.535, k)
        if j == 12:
            x, z = wb - 0.018, zb + 0.020
        elif j == 13:
            x, z = _lin(wb - 0.03, xt, 0.42) + 0.006 * k, _lin(zb + 0.02, top, 0.42)
        elif j == 14:
            x, z = xt + 0.012, top - 0.006 * k
        elif j == 15:
            x, z = xt - 0.030, top
        else:
            x, z = xt - 0.045 - 0.030 * k, zd + 0.003
    elif SAIL_END - 1e-6 < y < BOOT_FRONT + 1e-6 and j == 17:
        x = min(x, 0.44)
    return (x, yy, z)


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
    if INTAKE[1] < ym < INTAKE[0] and 5 <= j <= 8:
        return 'body:trim'
    if BOOT_FRONT < ym < RW_TOP and j >= 17:
        return 'glass:glass'
    if BOOT_FRONT < ym < RW_TOP and j == 16:
        return 'body:trim'
    if RW_TOP < ym < DOOR_REAR_Y and 11 <= j <= 15:
        return 'body:trim'
    if TL_OUT > ym > TL_IN and ym < TAIL_BASE_Y and 7 <= j <= 9:
        return 'hole:taillight_' + S
    if SAIL_END < ym < BOOT_FRONT:
        return 'boot:paint' if j >= 17 else 'body:paint'
    if ym < SAIL_END and j >= 12:
        return 'boot:paint'
    if ym < TL_IN and j >= 7:
        return 'boot:trim' if j <= 9 else 'boot:paint'
    return 'body:paint'


# ---------------------------------------------------------------- fixed details (cc_kit)
LAMPS = ('triple', 'bar')
KIT = dict(
    mirror=(0.62, 0.79), mirror_style='aero',
    handle=(-0.30, 0.655), handle_style='pull',
    card=(-0.40, 0.80, 0.80, 0.77),
    wipers=[(0.05, 0.835, -0.40, 0.40)],            # one big arm sweeps the whole screen
    cabin=dict(floor=(-0.40, 0.92, 0.175), seat_y=0.07, seat_z=0.235, buckets=True, rear_y=None,
               dash=(0.55, 0.74), wheel=(0.36, 0.40, 0.70), gear_y=0.30, bulkhead=(-0.46, 0.84), hoop=False,
               rv_mirror=(0.10, 0.985), rv_on_screen=True, gauges=True),
    bay=dict(style='mid', firewall=0.95, nose=1.84, wing_x=0.55, floor=0.30, top=0.66, engine=(-0.62, -1.40), dz=0.0),
    under=dict(silencer_y=-1.74, collector_y=-0.9, gearbox_y=-1.45, tow_y=2.06, floor_z=0.135, mid=True,
               front_top=0.60, rear_top=0.74),
    rear_plate_z=0.66,
)

# ---------------------------------------------------------------- variants
PARTS = 'var_razor'
TAIL_SLATS = (0.545, 0.835)       # the slatted panel between the tail lamps
# twin square lamps a side under flush lids in the front lid
POPUP = dict(x=(0.36, 0.62), y=(1.615, 1.905), sweep=0.004, taper=0.0, r=0.010, deg=40, lamp='square')
SPLIT_KX, SPLIT_DZ = 1.02, -0.045
EX_DY, EX_DZ, EX_ZONE_X = TAIL_Y + 1.935, 0.0, 0.62
EX_ZONE_DY = 0.10
SPLIT_GAP = 0.008
EX_FLOOR_Z = 0.20
SK_A = (0.95 + 0.85) / 1.8
SK_B = 0.95 - 0.915 * SK_A
SK_DZ = -0.045
AR_DOOR = DOOR_FRONT_Y + 0.055
ARCH_WRAP = True                  # the wings fold flat over the wheels up to the bonnet: arch kits follow them
AR_GILL_Z = AXLE_Z + ARCH_R + 0.03
FB_FACE_Y = NOSE_BASE_Y + 0.04
RB_FACE_Y = TAIL_BASE_Y
FB_LOW_Z = 0.215
CHIN_ENV = True                   # splitters bow under every bumper's chin, not just the stock one's
RB_LOW_Z = 0.215
DECK_EDGE_Y = -2.00

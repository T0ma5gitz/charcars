"""Spec of the "Outlaw": an original late-sixties American fastback.

Long, flat bonnet and a short deck; a coke-bottle waist that swells into big haunches over the rear
axle; one roofline that falls straight from the windscreen to a flicked tail. The whole face is a deep
tunnel under the bonnet's edge with four round lamps at the back of it, and the tail lamps sit in the
same kind of recess. Chrome blade bumpers, a big V8 mounted lengthways, rear-wheel drive.
Build with CC_CAR=muscle.
"""
import math

ID = 'muscle'
NAME = 'Outlaw'

# ---------------------------------------------------------------- key dimensions (metres)
WHEELBASE_F = 1.44
WHEELBASE_R = -1.34
TYRE = dict(r=0.338, w=0.235, line='red')          # tall redline tyres
TYRE_REAR = dict(r=0.338, w=0.262, line='red')     # wider at the back
ALLOY_TYRES = {'al09': (dict(r=0.338, w=0.150, tread='groove'), dict(r=0.338, w=0.262, tread='slick', shoulder=0.010, wrinkle=True))}
AXLE_Z = 0.338
WHEEL_R = 0.338
TRACK_X = 0.800
ARCH_R = 0.398

NOSE_BASE_Y, NOSE_Y = 2.25, 2.38
TAIL_BASE_Y, TAIL_Y = -2.34, -2.44
SE_N = 3.6                        # square shoulders to the nose and tail


def end_y(s, base, tip):
    return base + (tip - base) * (1 - s ** SE_N) ** (1 / SE_N)


FB_SEAM = 2.02
RB_SEAM = -1.96
BONNET_REAR = 0.70
DOOR_FRONT_Y = 0.65
DOOR_REAR_Y = -0.60
WS_TOP = 0.02
RW_TOP = -0.74
BOOT_FRONT = -1.74
QUARTER = (-0.645, -1.03)
REAR_DOORS = False

HINGE_DOOR = (0.875, DOOR_FRONT_Y - 0.012, 0.60)
HINGE_BONNET = (0.0, BONNET_REAR + 0.012, 0.955)
HINGE_BOOT = (0.0, BOOT_FRONT - 0.012, 0.995)
OPEN = {'door_l': ('Z', -60), 'door_r': ('Z', 60), 'bonnet': ('X', 50), 'boot': ('X', -56)}

FACE_INSET = 0.105                # the lamps and grille sit this far back in their tunnel
TAIL_INSET = 0.055

NOSE_S = [0.995, 0.98, 0.955, 0.925, 0.84, 0.74, 0.62, 0.50, 0.38, 0.22, 0.0]
TAIL_S = [0.995, 0.98, 0.955, 0.925, 0.84, 0.74, 0.62, 0.50, 0.36, 0.20, 0.0]
NOSE_ST = [(end_y(s, NOSE_BASE_Y, NOSE_Y), s) for s in NOSE_S]
TAIL_ST = [(end_y(s, TAIL_BASE_Y, TAIL_Y), s) for s in TAIL_S]
_n = lambda s: end_y(s, NOSE_BASE_Y, NOSE_Y)
_t = lambda s: end_y(s, TAIL_BASE_Y, TAIL_Y)
GRILLE_Y = 0.5 * (_n(0.38) + _n(0.50))
LAMP_Y = 0.5 * (_n(0.925) + _n(0.955))        # blade-edged wings stand either side of the tunnel
TL_IN = 0.5 * (_t(0.36) + _t(0.50))
TL_OUT = 0.5 * (_t(0.925) + _t(0.955))
LAMP_END = 0.5 * (_n(0.98) + _n(0.995))

MID = [-2.34, -2.26, -2.14, -2.04, RB_SEAM, -1.86, BOOT_FRONT, -1.68, -1.52, -1.34, -1.18, QUARTER[1], -0.88, RW_TOP,
       QUARTER[0], DOOR_REAR_Y, -0.55, -0.40, -0.20, 0.02, 0.18, 0.36, 0.52, 0.61, DOOR_FRONT_Y, BONNET_REAR,
       0.86, 1.04, 1.24, 1.44, 1.64, 1.84, FB_SEAM, 2.12, 2.20, 2.25]
ST = list(reversed(TAIL_ST)) + [(y, 1) for y in MID] + NOSE_ST

# coke bottle: full at the nose, pinched at the door's trailing edge, swollen over the rear axle
W = [(-2.44, 0.905), (-2.34, 0.925), (-1.95, 0.958), (-1.34, 0.982), (-0.90, 0.950), (-0.45, 0.900), (0.20, 0.896),
     (0.65, 0.908), (1.44, 0.938), (2.00, 0.930), (2.25, 0.922), (2.38, 0.915)]
ZBOT = [(-2.44, 0.33), (-2.38, 0.29), (-2.22, 0.24), (-1.98, 0.205), (1.98, 0.205), (2.24, 0.22), (2.38, 0.25)]
ZSILL = [(-2.44, 0.37), (-2.30, 0.345), (-2.10, 0.32), (2.10, 0.32), (2.38, 0.34)]
ZBT = [(-2.44, 0.590), (-1.0, 0.560), (1.9, 0.520), (2.38, 0.500)]
ZHL = [(-2.44, 0.690), (0.0, 0.660), (1.9, 0.600), (2.38, 0.580)]
ZSH = [(-2.44, 0.800), (-1.34, 0.845), (-0.5, 0.765), (0.65, 0.752), (1.44, 0.745), (2.38, 0.712)]
# the hip: the belt drops along the door, then kicks up over the rear wheel
ZBELT = [(-2.44, 0.925), (-2.20, 0.955), (-1.70, 0.980), (-1.34, 0.985), (-1.00, 0.955), (-0.62, 0.888), (0.0, 0.878),
         (0.65, 0.892), (1.44, 0.868), (2.10, 0.832), (2.38, 0.808)]
ZROOF = [(-0.74, 1.268), (-0.40, 1.300), (0.02, 1.292)]
# the deck flicks up into a tail lip
ZDECK = [(-2.44, 0.990), (-2.34, 0.985), (-2.10, 0.972), (-1.74, 0.992), (0.65, 0.945), (1.44, 0.915), (2.10, 0.862),
         (2.38, 0.830)]
WRE = [(-0.74, 0.585), (-0.40, 0.610), (0.02, 0.604)]
G = [(-2.44, 0), (BOOT_FRONT, 0), (RW_TOP, 1), (WS_TOP, 1), (DOOR_FRONT_Y, 0), (2.45, 0)]

NROW = 20
# the bonnet's edge leans out over the face; the bumper stands under it
OFF_F = [-0.050, -0.040, -0.022, 0.000, 0.012, 0.014, 0.010, 0.000, -0.006, 0.006, 0.020, 0.030, 0.034,
         0.034, 0.033, 0.032, 0.031, 0.030, 0.030, 0.030]
OFF_R = [-0.060, -0.045, -0.024, 0.000, 0.012, 0.012, 0.006, -0.002, -0.004, 0.004, 0.014, 0.022, 0.026,
         0.026, 0.026, 0.026, 0.026, 0.026, 0.026, 0.026]
CREASE_ROWS = {9: 0.35, 3: 0.35, 10: 0.8, 11: 0.75, 4: 0.2, 12: 0.55, 16: 0.35, 8: 0.45}
SIDE_DX = (-0.30, -0.08, -0.036, -0.018, -0.010, -0.004, 0.000, 0.002, 0.004, -0.004)
TUMBLE = 0.030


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
    if ym > LAMP_Y and 8 <= j <= 9:
        return 'hole:headlight_' + S
    if BONNET_REAR < ym < LAMP_END and j >= 12:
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
    if BOOT_FRONT < ym < RW_TOP and j >= 17:
        return 'glass:glass'
    if QUARTER[1] < ym < QUARTER[0] and 12 <= j <= 13:
        return 'glass:glass'
    if QUARTER[0] < ym < DOOR_REAR_Y and 11 <= j <= 15:
        return 'body:trim'
    if TL_IN < ym < TL_OUT and ym < TAIL_BASE_Y and 8 <= j <= 9:
        return 'hole:taillight_' + S if ym < TL_OUT else 'body:paint'
    if ym < BOOT_FRONT and j >= 12:
        return 'boot:paint'
    if ym < TL_IN and j >= 7:
        return 'boot:paint'
    return 'body:paint'


# ---------------------------------------------------------------- fixed details (cc_kit)
LAMPS = ('triple', 'bars3')
KIT = dict(
    mirror=(0.50, 0.905), mirror_style='chrome',
    handle=(-0.42, 0.80), handle_style='chrome',
    card=(-0.56, 0.61, 0.80, 0.89),
    wipers=[(0.34, 0.60, -0.22, 0.44), (-0.36, 0.60, -0.88, 0.46)],
    cabin=dict(floor=(-1.12, 0.64, 0.235), seat_y=-0.26, rear_y=-0.93, dash=(0.36, 0.86), wheel=(0.37, 0.22, 0.80),
               gear_y=0.10, boot_floor=(-2.20, -1.40, 0.55), rv_mirror=(0.05, 1.205), gauges=True),
    bay=dict(firewall=0.73, radiator=2.10, wing_x=0.70, tower_y=1.44, top=0.80, wing_top=0.76, cyl=8, style='v8',
             block=(1.78, 1.08), rad_z=0.50),
    under=dict(silencer_y=-2.10, collector_y=1.1, gearbox_y=0.60, tow_y=2.24, floor_z=0.185),
    rear_plate_z=0.735,
)

# ---------------------------------------------------------------- variants
PARTS = 'var_muscle'
SPLIT_KX, SPLIT_DZ = 1.05, 0.004
EX_DY, EX_DZ, EX_ZONE_X = TAIL_Y + 1.935, 0.03, 0.62
EX_ZONE_DY = 0.12
SPLIT_GAP = 0.008
SPLIT_BACK = 0.27                 # the longest splitter's undertray
EX_STOCK = 'dual'
SIDE_PIPES = True
EX_FLOOR_Z = 0.232
SK_A = (1.036 + 0.936) / 1.8
SK_B = 1.036 - 0.915 * SK_A
SK_DZ = 0.016
AR_DOOR = DOOR_FRONT_Y + 0.055
AR_GILL_Z = AXLE_Z + ARCH_R + 0.045
FB_FACE_Y = NOSE_BASE_Y + 0.02
RB_FACE_Y = TAIL_BASE_Y
FB_LOW_Z = 0.26
RB_LOW_Z = 0.25
DECK_EDGE_Y = -2.36

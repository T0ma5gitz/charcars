"""Spec of the "Ronin": an original four-door Japanese sports saloon in a late-90s idiom.

Long bonnet, upright glasshouse with a crisp, level beltline, a short notchback boot, slim wraparound
headlights either side of a narrow grille, and wide taillights joined across the boot lid.
Rear-wheel drive with a longitudinal straight six. Build with CC_CAR=saloon.
"""
import math

ID = 'saloon'
NAME = 'Ronin'

# ---------------------------------------------------------------- key dimensions (metres)
WHEELBASE_F = 1.42      # front axle y
WHEELBASE_R = -1.30     # rear axle y
AXLE_Z = 0.315
TRACK_X = 0.76
ARCH_R = 0.372
WHEEL_R = 0.315

NOSE_BASE_Y, NOSE_Y = 2.20, 2.40
TAIL_BASE_Y, TAIL_Y = -2.22, -2.32
SE_N = 2.5              # plan-view superellipse exponent of the nose and tail corners


def end_y(s, base, tip):
    """Station y for a nose/tail station of plan scale s (same superellipse as cc_body.profile)."""
    return base + (tip - base) * (1 - s ** SE_N) ** (1 / SE_N)


# cut lines
FB_SEAM = 1.95          # front bumper meets the wing
RB_SEAM = -1.86         # rear bumper meets the quarter panel
BONNET_REAR = 1.035     # bonnet shut line at the scuttle
DOOR_FRONT_Y = 0.985    # front door leading edge
DOOR_REAR_Y = 0.0       # front door trailing edge (B-pillar)
RDOOR_FRONT_Y = -0.075  # rear door leading edge
RDOOR_REAR_Y = -0.885   # rear door trailing edge
WS_TOP = 0.16           # windscreen header
RW_TOP = -1.10          # rear window header
BOOT_FRONT = -1.60      # boot lid front edge (base of the rear window)
QUARTER = (-0.905, -1.17)  # fixed quarter window behind the rear door
REAR_DOORS = True

HINGE_DOOR = (0.842, DOOR_FRONT_Y - 0.012, 0.62)
HINGE_RDOOR = (0.846, RDOOR_FRONT_Y - 0.012, 0.62)
HINGE_BONNET = (0.0, BONNET_REAR + 0.012, 0.952)
HINGE_BOOT = (0.0, BOOT_FRONT - 0.012, 1.005)
OPEN = {'door_l': ('Z', -62), 'door_r': ('Z', 62), 'rdoor_l': ('Z', -64), 'rdoor_r': ('Z', 64),
        'bonnet': ('X', 50), 'boot': ('X', -58)}

# nose: s values (1 = full width). The lamps run from LAMP_S outwards; the grille sits inside it.
NOSE_S = [0.995, 0.98, 0.955, 0.91, 0.84, 0.74, 0.62, 0.50, 0.40, 0.26, 0.0]
TAIL_S = [0.995, 0.98, 0.955, 0.91, 0.84, 0.74, 0.62, 0.50, 0.38, 0.22, 0.0]
NOSE_ST = [(end_y(s, NOSE_BASE_Y, NOSE_Y), s) for s in NOSE_S]
TAIL_ST = [(end_y(s, TAIL_BASE_Y, TAIL_Y), s) for s in TAIL_S]
GRILLE_Y = 0.5 * (end_y(0.40, NOSE_BASE_Y, NOSE_Y) + end_y(0.50, NOSE_BASE_Y, NOSE_Y))   # grille: s < 0.45
LAMP_Y = 0.5 * (end_y(0.98, NOSE_BASE_Y, NOSE_Y) + end_y(0.995, NOSE_BASE_Y, NOSE_Y))     # lamps wrap to s 0.99
TL_IN = 0.5 * (end_y(0.38, TAIL_BASE_Y, TAIL_Y) + end_y(0.50, TAIL_BASE_Y, TAIL_Y))       # taillights: s > 0.44
TL_SIDE = -2.12          # taillights wrap round the corner to here

MID = [-2.22, -2.16, -2.10, -2.00, -1.92, RB_SEAM, -1.78, -1.68, BOOT_FRONT, -1.46, -1.30, QUARTER[1], RW_TOP, -1.04,
       -0.95, QUARTER[0], -0.885, -0.845, -0.70, -0.50, -0.30, -0.115, -0.075, 0.0, 0.04, 0.16, 0.30, 0.50, 0.70, 0.90, 0.945, 0.985,
       1.035, 1.20, 1.42, 1.62, 1.80, FB_SEAM, 2.06, 2.14, 2.20]
ST = list(reversed(TAIL_ST)) + [(y, 1) for y in MID] + NOSE_ST

W = [(-2.32, 0.848), (-2.22, 0.866), (-1.95, 0.880), (-1.30, 0.889), (-0.90, 0.883), (0.0, 0.878),
     (0.985, 0.879), (1.42, 0.889), (1.95, 0.882), (2.20, 0.868), (2.40, 0.848)]
ZBOT = [(-2.32, 0.30), (-2.28, 0.265), (-2.16, 0.222), (-1.96, 0.19), (1.98, 0.19), (2.26, 0.205), (2.40, 0.235)]
ZSILL = [(-2.32, 0.34), (-2.22, 0.32), (-2.08, 0.30), (2.10, 0.30), (2.36, 0.32), (2.40, 0.33)]
ZBT = [(-2.40, 0.600), (-1.0, 0.598), (1.9, 0.565), (2.40, 0.525)]
ZHL = [(-2.40, 0.705), (0.0, 0.692), (2.0, 0.664), (2.40, 0.628)]
ZSH = [(-2.32, 0.822), (-1.6, 0.830), (0.0, 0.808), (0.985, 0.795), (1.8, 0.760), (2.40, 0.690)]
ZBELT = [(-2.32, 0.952), (-2.22, 0.972), (-1.60, 0.985), (-0.90, 0.968), (0.0, 0.944), (0.985, 0.918),
         (1.6, 0.872), (2.22, 0.800), (2.40, 0.742)]
ZROOF = [(-1.10, 1.366), (-0.6, 1.394), (0.0, 1.402), (0.16, 1.392)]
ZDECK = [(-2.32, 0.978), (-2.22, 0.994), (-1.60, 1.004), (0.985, 0.968), (1.6, 0.925), (2.22, 0.822),
         (2.40, 0.768)]
WRE = [(-1.10, 0.636), (-0.50, 0.664), (0.16, 0.658)]
G = [(-2.32, 0), (BOOT_FRONT, 0), (RW_TOP, 1), (WS_TOP, 1), (DOOR_FRONT_Y, 0), (2.45, 0)]

NROW = 20
# front/rear face shaping per row: a flat, upright face with the bumper standing proud
OFF_F = [-0.035, -0.025, -0.008, 0.018, 0.030, 0.034, 0.030, 0.018, 0.004, -0.004, -0.012, -0.022, -0.040,
         -0.048, -0.054, -0.058, -0.060, -0.062, -0.063, -0.064]
OFF_R = [-0.030, -0.018, -0.004, 0.014, 0.024, 0.026, 0.022, 0.012, 0.004, 0.0, -0.004, -0.010, -0.028,
         -0.034, -0.038, -0.041, -0.043, -0.044, -0.045, -0.046]

CREASE_ROWS = {9: 0.85, 3: 0.35, 11: 0.45, 4: 0.2, 16: 0.3, 7: 0.25}


def classify(ym, j, side):
    S = 'l' if side < 0 else 'r'
    if ym > GRILLE_Y and 8 <= j <= 11:
        return 'hole:grille'
    if ym > FB_SEAM and j < 8:
        return 'fbumper:paint'
    if ym < RB_SEAM and j < 7:
        return 'rbumper:paint'
    if j <= 1:
        return 'body:under'
    if ym > LAMP_Y and 8 <= j <= 11:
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
    if RDOOR_REAR_Y < ym < RDOOR_FRONT_Y and 4 <= j <= 15:
        d = 'rdoor_' + S
        if 12 <= j <= 14 and RDOOR_REAR_Y + 0.04 < ym < RDOOR_FRONT_Y - 0.04:
            return d + ':glass'
        if j >= 11:
            return d + ':trim'
        return d + ':paint'
    if RDOOR_FRONT_Y < ym < DOOR_REAR_Y and 11 <= j <= 15:
        return 'body:trim'                        # blacked-out B-pillar
    if WS_TOP < ym < DOOR_FRONT_Y and j >= 17:
        return 'glass:glass'
    if RW_TOP < ym < WS_TOP and j >= 16:
        return 'body:roof'
    if BOOT_FRONT < ym < RW_TOP and j >= 17:
        return 'glass:glass'
    if QUARTER[1] < ym < QUARTER[0] and 12 <= j <= 14:
        return 'glass:glass'
    if QUARTER[1] < ym < RDOOR_REAR_Y and 11 <= j <= 15:
        return 'body:trim'
    if ym < TL_SIDE and ym > TL_IN and 8 <= j <= 9:
        return 'hole:taillight_' + S
    if ym < BOOT_FRONT and j >= 12:
        return 'boot:paint'
    if ym < TAIL_BASE_Y and j >= 7:
        return 'boot:paint'
    return 'body:paint'


# ---------------------------------------------------------------- fixed details (cc_kit)
SIDE_DX = (-0.30, -0.07, -0.024, -0.008, -0.002, 0.003, 0.004, 0.004, 0.002, -0.028)
LAMPS = ('triple', 'bar')
KIT = dict(
    mirror=(0.80, 0.93),                       # (y, z) of the mirror root at the door's front corner
    handle=(0.16, 0.86), rhandle=(-0.62, 0.87), handle_style='flap',
    card=(0.04, 0.95, 0.78, 0.93), rcard=(-0.84, -0.11, 0.78, 0.96),
    wipers=[(0.34, 0.95, -0.22, 0.80), (-0.36, 0.95, -0.88, 0.82)],
    cabin=dict(floor=(-1.10, 0.95, 0.215), seat_y=0.02, rear_y=-0.82, rear_lean=16, dash=(0.70, 0.88), wheel=(0.37, 0.56, 0.84),
               gear_y=0.42, shelf=(-1.52, -1.31, 1.0), boot_floor=(-2.15, -1.62, 0.50), rv_mirror=(0.24, 1.30),
               gauges=True),
    bay=dict(firewall=1.06, radiator=2.16, wing_x=0.66, tower_y=1.42, top=0.82, wing_top=0.77, cyl=6, block=(1.86, 1.16),
             turbos=(1.62, 1.34)),
    under=dict(silencer_y=-2.005, collector_y=1.2, gearbox_y=0.86, tow_y=2.30, floor_z=0.17),
    rear_plate_z=0.70,
)

# ---------------------------------------------------------------- variants
PARTS = 'var_saloon'           # this car's own bumpers, grilles, bonnets and spoilers
# refit of the shared kit (splitters, skirts, arches, exhausts are drawn for the hatch)
SPLIT_KX, SPLIT_DZ = 1.0, -0.008
EX_DY, EX_DZ, EX_ZONE_X = -0.385, 0.0, 0.62
EX_ZONE_DY = 0.07
SPLIT_GAP = 0.008
EX_FLOOR_Z = 0.205
SK_A = (1.045 + 0.925) / 1.8
SK_B = 1.045 - 0.915 * SK_A
SK_DZ = 0.0
AR_DOOR = DOOR_FRONT_Y + 0.055
AR_RDOOR = RDOOR_REAR_Y - 0.015
AR_GILL_Z = AXLE_Z + ARCH_R + 0.058
FB_FACE_Y = NOSE_BASE_Y + 0.04     # sculpting only touches the forward-facing nose and tail
RB_FACE_Y = TAIL_BASE_Y - 0.0
FB_LOW_Z = 0.25
RB_LOW_Z = 0.235
DECK_EDGE_Y = -2.235           # boot lid trailing edge (spoiler line)

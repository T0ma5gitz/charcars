"""Spec of the original CharCars car: a 3-door hot hatch ("Rocket").

Everything that makes this car this car lives here: dimensions, the body's profile curves, how cage
faces are split into panels, and the positions of fixed details. Build with CC_CAR=hatch (default).
"""
ID = 'hatch'
NAME = 'Rocket'

# ---------------------------------------------------------------- key dimensions (metres)
WHEELBASE_F = 1.29      # front axle y
WHEELBASE_R = -1.26     # rear axle y
AXLE_Z = 0.315
TRACK_X = 0.77
ARCH_R = 0.372
WHEEL_R = 0.315

DOOR_FRONT_Y = 0.85
DOOR_REAR_Y = -0.58
HINGE_DOOR = (0.832, 0.842, 0.62)
HINGE_BONNET = (0.0, 0.905, 0.99)
HINGE_BOOT = (0.0, -1.488, 1.402)

ST = [(-1.935, 0.0), (-1.932, 0.30), (-1.925, 0.56), (-1.915, 0.80), (-1.900, 0.93), (-1.875, 0.985),
      (-1.84, 1), (-1.80, 1), (-1.78, 1), (-1.72, 1), (-1.63, 1), (-1.55, 1), (-1.50, 1), (-1.42, 1),
      (-1.30, 1), (-1.15, 1), (-1.00, 1), (-0.80, 1), (-0.66, 1), (-0.62, 1), (-0.58, 1), (-0.54, 1),
      (-0.40, 1), (-0.20, 1), (-0.05, 1), (0.10, 1), (0.30, 1), (0.50, 1), (0.70, 1), (0.81, 1),
      (0.85, 1), (0.89, 1), (1.00, 1), (1.15, 1), (1.30, 1), (1.45, 1), (1.60, 1), (1.74, 1),
      (1.80, 1), (1.86, 0.995), (1.91, 0.975), (1.95, 0.935), (1.985, 0.86), (2.01, 0.73), (2.03, 0.50),
      (2.04, 0.26), (2.045, 0.0)]

W = [(-1.935, 0.862), (-1.84, 0.878), (-1.60, 0.898), (-1.26, 0.908), (-0.95, 0.896), (-0.60, 0.874),
     (0.0, 0.868), (0.85, 0.874), (1.29, 0.894), (1.74, 0.880), (1.91, 0.862), (2.045, 0.842)]
ZBOT = [(-1.935, 0.30), (-1.90, 0.265), (-1.80, 0.225), (-1.63, 0.19), (1.66, 0.19), (1.86, 0.205), (2.045, 0.235)]
ZSILL = [(-1.935, 0.34), (-1.84, 0.32), (-1.72, 0.30), (1.74, 0.30), (2.0, 0.32), (2.045, 0.33)]
ZBT = [(-2.0, 0.625), (-1.0, 0.62), (1.5, 0.59), (2.045, 0.55)]
ZHL = [(-2.0, 0.725), (0.0, 0.70), (1.74, 0.655), (2.045, 0.615)]
ZSH = [(-1.935, 0.855), (-1.5, 0.862), (0.0, 0.832), (0.85, 0.808), (1.6, 0.765), (2.045, 0.70)]
ZBELT = [(-1.935, 0.995), (-1.84, 1.022), (-1.5, 1.017), (-0.6, 0.976), (0.85, 0.936), (1.4, 0.886),
         (1.91, 0.812), (2.045, 0.765)]
ZROOF = [(-1.5, 1.398), (-1.0, 1.428), (-0.5, 1.434), (-0.05, 1.422)]
ZDECK = [(-1.935, 1.028), (-1.84, 1.052), (0.85, 0.997), (1.4, 0.945), (1.91, 0.85), (2.045, 0.785)]
WRE = [(-1.5, 0.676), (-0.6, 0.700), (-0.05, 0.694)]
G = [(-1.935, 0), (-1.84, 0), (-1.50, 1), (-0.05, 1), (0.85, 0), (2.1, 0)]

NROW = 20

# front/rear face shaping: per-row y offset applied as (1-s) at collapse stations
OFF_F = [-0.03, -0.02, -0.005, 0.02, 0.034, 0.038, 0.034, 0.02, 0.0, -0.02, -0.04, -0.06, -0.08,
         -0.088, -0.094, -0.098, -0.10, -0.102, -0.104, -0.105]
OFF_R = [-0.02, -0.012, 0.0, 0.018, 0.028, 0.03, 0.026, 0.016, 0.006, 0.0, -0.006, -0.012, -0.02,
         -0.024, -0.028, -0.03, -0.032, -0.034, -0.035, -0.036]


# nose/tail plan shape: stations with s < 1 sweep from the base station to the tip of each row
NOSE_BASE_Y, NOSE_Y = 1.80, 2.045
TAIL_BASE_Y, TAIL_Y = -1.84, -1.935
REAR_DOORS = False


def classify(ym, j, side):
    S = 'l' if side < 0 else 'r'
    if ym > 2.03 and 8 <= j <= 11:
        return 'hole:grille'
    if ym > 1.74 and j < 8:
        return 'fbumper:paint'
    if ym < -1.78 and j < 7:
        return 'rbumper:paint'
    if j <= 1:
        return 'body:under'
    if 1.91 < ym < 2.03 and 8 <= j < 12:
        return 'hole:headlight_' + S
    if 0.89 < ym < 1.91 and j >= 12:
        return 'bonnet:paint'
    if 0.85 < ym < 0.89 and j >= 15:
        return 'body:trim'
    if DOOR_REAR_Y < ym < DOOR_FRONT_Y and 4 <= j <= 15:
        d = 'door_' + S
        if 12 <= j <= 14 and -0.54 < ym < 0.81:
            return d + ':glass'
        if j >= 11:
            return d + ':trim'
        return d + ':paint'
    if -1.15 < ym < -0.62 and 12 <= j <= 14:
        return 'glass:glass'
    if -1.15 < ym < -0.58 and 11 <= j <= 15:
        return 'body:trim'
    if -0.05 < ym < 0.85 and j >= 17:
        return 'glass:glass'
    if -1.50 < ym < -0.05 and j >= 16:
        return 'body:roof'
    if -1.915 < ym < -1.50 and j >= 16:
        if -1.80 < ym < -1.55 and j >= 17:
            return 'boot:glass'
        return 'boot:paint'
    if ym < -1.915 and j >= 7:
        return 'boot:paint'
    if -1.915 < ym < -1.72 and 8 <= j <= 10:
        return 'hole:taillight_' + S
    return 'body:paint'


CREASE_ROWS = {9: 0.75, 3: 0.35, 11: 0.35, 4: 0.2, 16: 0.25}

RB_SEAM = -1.78
RB_FACE_Y = TAIL_BASE_Y
RB_LOW_Z = 0.235
EX_FLOOR_Z = 0.205
# square-cut lids in the front corners of the bonnet, twin lamps in each (cc_popup)
POPUP = dict(x=(0.485, 0.745), y=(1.650, 1.832), sweep=0.012, r=0.016, taper=0.0, deg=42, lamp='square', marker=(0.40, 0.45))

"""Which car is being built: CC_CAR=hatch|saloon|coupe (default hatch). Each car is a module
car_<id>.py holding its dimensions, body curves, panel layout and detail positions."""
import os
import importlib

CAR = os.environ.get('CC_CAR', 'hatch')
C = importlib.import_module('car_' + CAR)

"""Kitchen, dining, living, entry, pantry, laundry/mudroom and garage. The bedroom wing is in wing.py.
Robots, their enclosures and anything a robot moves are built by the web app; where they sit
we leave a BAKEONLY proxy so the bake still sees the occluder."""
import math
import random

import bpy
import bmesh
from mathutils import Vector, Matrix

from . import util as U
from . import furniture as F
from . import ph as P

RNG = random.Random(11)
H = 2.75
TOP = 0.914          # counter top
LAMPS = []           # (kind, x, y, z, watts, radius, extra) for the lamp bake


def lamp(kind, x, y, z, w, r=0.05, **kw):
    LAMPS.append(dict(kind=kind, x=x, y=y, z=z, w=w, r=r, **kw))


def proxy(name, x0, y0, z0, x1, y1, z1):
    return U.box('BAKEONLY_' + name, x0, y0, z0, x1, y1, z1, 'bake_block', zone=None, bakeonly=1)


def rot_for(facing):
    """Rotation that turns local +z toward a facing direction."""
    return {'+z': 0, '+x': 90, '-z': 180, '-x': -90}[facing]


# ------------------------------------------------------------------ kitchen pieces

def base_cab(name, x0, x1, z_wall, z_front, fronts, mat='cab_paint', axis='x', toe=0.1, top_y=0.884, pulls='brass'):
    """Run of base cabinets between s0..s1 along a wall; fronts: list of (s0, s1, kind) with kind
    drawers3 | doors2 | door1 | drawer_door. z_wall/z_front are the plan coordinates across the run."""
    specs = []
    mats = [mat, 'black_metal', pulls]
    zone = F.zone_at((x0 + x1) / 2, z_front) if axis == 'x' else F.zone_at(z_front, (x0 + x1) / 2)
    sgn = 1 if z_front > z_wall else -1

    def add(a0, a1, y0, y1, c0, c1, mi):
        if axis == 'x':
            specs.append((min(a0, a1), y0, min(c0, c1), max(a0, a1), y1, max(c0, c1), mi))
        else:
            specs.append((min(c0, c1), y0, min(a0, a1), max(c0, c1), y1, max(a0, a1), mi))
    # carcass and recessed toe kick
    add(x0, x1, toe, top_y, z_wall, z_front, 0)
    add(x0, x1, 0, toe, z_wall, z_front - sgn * 0.06, 1)
    g = 0.003

    def front_panel(a0, a1, y0, y1):
        # slab plus a 6 mm proud Shaker frame
        add(a0, a1, y0, y1, ff0, ff1, 0)
        for r in F.shaker_frame(a0, a1, y0, y1):
            add(r[0], r[1], r[2], r[3], ff1, ff1 + sgn * 0.006, 0)

    for front in fronts:
        a, b, kind = front[:3]
        skip = front[3] if len(front) > 3 else ()   # drawers the web app draws itself
        ff0, ff1 = z_front, z_front + sgn * 0.019
        if kind == 'drawers3':
            hs = [0.2, 0.28, 0.29]
        elif kind == 'drawer_door':
            hs = [0.16, 0.61]
        else:
            hs = [top_y - toe - 2 * g]
        y = toe + g
        for i, hh in enumerate(hs):
            if kind == 'doors2':
                mid = (a + b) / 2
                front_panel(a + g, mid - g / 2, y, y + hh - g)
                front_panel(mid + g / 2, b - g, y, y + hh - g)
                for m, d in ((mid - 0.035, -1), (mid + 0.035, 1)):
                    add(m - 0.006, m + 0.006, y + hh - 0.22, y + hh - 0.06, ff1, ff1 + sgn * 0.022, 2)
            elif i in skip:
                pass
            else:
                front_panel(a + g, b - g, y, y + hh - g)
                cm = (a + b) / 2
                if kind == 'door1':
                    add(b - 0.045, b - 0.033, y + hh - 0.22, y + hh - 0.06, ff1, ff1 + sgn * 0.022, 2)
                else:
                    pw = min(0.18, (b - a) * 0.35)
                    py = y + hh / 2 if hh < 0.4 else y + hh - 0.07
                    add(cm - pw / 2, cm + pw / 2, py - 0.006, py + 0.006, ff1, ff1 + sgn * 0.022, 2)
            y += hh
    return U.boxes(name, specs, mats, zone=zone, bevel=0.0025, segs=1, collide=1)


def counter(name, rects, mat='quartz', y0=0.884, y1=TOP):
    specs = [(x0, y0, z0, x1, y1, z1) for (x0, z0, x1, z1) in rects]
    x0, z0, x1, z1 = rects[0]
    return U.boxes(name, specs, [mat], zone=F.zone_at((x0 + x1) / 2, (z0 + z1) / 2), bevel=0.003, segs=2)


def sink_basin(name, x0, z0, x1, z1, depth=0.22, top=TOP, r=0.025, mat='steel'):
    """Undermount basin: walls and floor with normals facing inward."""
    bm = bmesh.new()
    cx, cz, w, d = (x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0
    outline = U.rounded_rect(cx, cz, w, d, r, n=4)
    ring_top = [bm.verts.new(U.B(x, top, z)) for (x, z) in outline]
    inset = [(cx + (x - cx) * 0.97, cz + (z - cz) * 0.95) for (x, z) in outline]
    ring_bot = [bm.verts.new(U.B(x, top - depth, z)) for (x, z) in inset]
    n = len(outline)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new([ring_top[j], ring_top[i], ring_bot[i], ring_bot[j]])
    bm.faces.new(list(reversed(ring_bot)))
    bm.normal_update()
    # make normals point toward the basin centre
    for f in bm.faces:
        c = Vector(U.T(f.calc_center_median()))
        nn = Vector((f.normal.x, f.normal.z, -f.normal.y))
        to_c = Vector((cx, top - depth * 0.3, cz)) - c
        if nn.dot(to_c) < 0:
            f.normal_flip()
    ob = U.finish(name, bm, mat, F.zone_at(cx, cz))
    drain = U.cyl(name + '_drain', cx, top - depth + 0.002, cz, 0.045, 0.004, 'chrome', zone=F.zone_at(cx, cz), segs=24)
    return [ob, drain]


def faucet(name, x, z, top=TOP, facing='+z', reach=0.2, height=0.36, mat='brass'):
    dx, dz = {'+z': (0, 1), '-z': (0, -1), '+x': (1, 0), '-x': (-1, 0)}[facing]
    zone = F.zone_at(x, z)
    out = [U.cyl(name + '_base', x, top + 0.025, z, 0.026, 0.05, mat, zone=zone, segs=24, bevel=0.004)]
    pts = [(x, top + 0.05, z), (x, top + height * 0.8, z)]
    for i in range(1, 9):
        a = math.pi * i / 8
        pts.append((x + dx * reach * (1 - math.cos(a)) / 2, top + height * 0.8 + math.sin(a) * height * 0.22, z + dz * reach * (1 - math.cos(a)) / 2))
    pts.append((x + dx * reach, top + height * 0.62, z + dz * reach))
    out.append(U.tube(name + '_neck', pts, 0.013, mat, zone=zone))
    out.append(U.cyl(name + '_head', x + dx * reach, top + height * 0.6, z + dz * reach, 0.017, 0.07, mat, zone=zone, segs=20))
    # side lever
    sx, sz = -dz, dx
    out.append(U.tube(name + '_lever', [(x + sx * 0.03, top + 0.08, z + sz * 0.03), (x + sx * 0.06, top + 0.1, z + sz * 0.06 - dz * 0.06)], 0.007, mat, zone=zone))
    return out


def tile_panel(name, rects, mat='tile_white', t=0.008):
    specs = [r for r in rects]
    return U.boxes(name, specs, [mat], zone=F.zone_at((specs[0][0] + specs[0][3]) / 2, (specs[0][2] + specs[0][5]) / 2), bevel=0.001, segs=1)


def jar(name, x, y, z, r=0.055, h=0.16, mat='canister', lid='oak'):
    zone = F.zone_at(x, z)
    prof = [(0.0, 0.0), (r, 0.0), (r, h * 0.92), (r * 0.9, h), (0.0, h)]
    a = U.lathe(name, prof, x, y, z, mat, zone=zone, segs=28)
    b = U.cyl(name + '_lid', x, y + h + 0.012, z, r * 0.92, 0.024, lid, zone=zone, segs=28, bevel=0.004)
    return [a, b]


def bottle(name, x, y, z, h=0.28, r=0.035, mat='black_glass'):
    prof = [(0.0, 0.0), (r, 0.0), (r, h * 0.62), (r * 0.4, h * 0.78), (r * 0.35, h * 0.95), (r * 0.38, h), (0.0, h)]
    return U.lathe(name, prof, x, y, z, mat, zone=F.zone_at(x, z), segs=20)


def plate_stack(name, x, y, z, n=6, r=0.135, mat='ceramic_matte'):
    out = []
    for i in range(n):
        prof = [(0.0, 0.0), (r * 0.55, 0.0), (r * 0.62, 0.006), (r, 0.018), (r * 0.97, 0.02), (r * 0.6, 0.01), (0.0, 0.01)]
        out.append(U.lathe(name + '_%d' % i, prof, x, y + i * 0.019, z, mat, zone=F.zone_at(x, z), segs=36))
    return out


def bowl(name, x, y, z, r=0.13, h=0.07, mat='ceramic_matte'):
    prof = [(0.0, 0.0), (r * 0.45, 0.0), (r * 0.8, h * 0.4), (r, h), (r * 0.94, h), (r * 0.74, h * 0.45), (0.0, h * 0.15)]
    return U.lathe(name, prof, x, y, z, mat, zone=F.zone_at(x, z), segs=36)


def vase(name, x, y, z, h=0.3, r=0.08, mat='ceramic_matte'):
    prof = [(0.0, 0.0), (r * 0.6, 0.0), (r, h * 0.35), (r * 0.85, h * 0.7), (r * 0.42, h * 0.88), (r * 0.48, h), (r * 0.4, h), (0.0, h * 0.3)]
    return U.lathe(name, prof, x, y, z, mat, zone=F.zone_at(x, z), segs=36)


def branches(name, x, y, z, n=5, h=0.7):
    out = []
    zone = F.zone_at(x, z)
    for i in range(n):
        a = RNG.uniform(0, 2 * math.pi)
        lean = RNG.uniform(0.05, 0.25)
        hh = h * RNG.uniform(0.7, 1.0)
        pts = [(x, y, z)]
        for k in range(1, 5):
            t = k / 4
            pts.append((x + math.cos(a) * lean * t * hh, y + hh * t, z + math.sin(a) * lean * t * hh))
        out.append(U.tube(name + '_%d' % i, pts, 0.004, 'cork', zone=zone))
        # a few leaves along the top
        for k in range(6):
            t = 0.45 + 0.09 * k
            px = x + math.cos(a) * lean * t * hh + RNG.uniform(-0.03, 0.03)
            pz = z + math.sin(a) * lean * t * hh + RNG.uniform(-0.03, 0.03)
            py = y + hh * t
            out.append(F.soft(name + '_l%d_%d' % (i, k), px, py, pz, 0.028, 0.003, 0.012, 0.003, 'plant_leaf', zone=zone, cuts=2,
                              rot=RNG.uniform(0, 180)))
    return out


def towel_hang(name, x0, x1, y, z, axis='x', mat='towel', drop=0.45, t=0.012):
    """Towel folded over a bar: two hanging layers and a rounded top."""
    zone = F.zone_at((x0 + x1) / 2, z) if axis == 'x' else F.zone_at(z, (x0 + x1) / 2)
    hw = (x1 - x0) / 2
    c = (x0 + x1) / 2
    if axis == 'x':
        a = F.soft(name + '_a', c, y - drop / 2, z - 0.016, hw, drop / 2, t, 0.01, mat, zone=zone, cuts=6, puff=0.004)
        b = F.soft(name + '_b', c, y - drop * 0.42, z + 0.016, hw, drop * 0.42, t, 0.01, mat, zone=zone, cuts=6, puff=0.004)
        top = U.cyl(name + '_top', c, y, z, 0.024, x1 - x0, mat, zone=zone, axis='x', segs=16)
    else:
        a = F.soft(name + '_a', z - 0.016, y - drop / 2, c, t, drop / 2, hw, 0.01, mat, zone=zone, cuts=6, puff=0.004)
        b = F.soft(name + '_b', z + 0.016, y - drop * 0.42, c, t, drop * 0.42, hw, 0.01, mat, zone=zone, cuts=6, puff=0.004)
        top = U.cyl(name + '_top', z, y, c, 0.024, x1 - x0, mat, zone=zone, axis='z', segs=16)
    return [a, b, top]


# ------------------------------------------------------------------ rooms

def kitchen():
    out = []
    zf = 0.735   # front plane of the north run carcass
    # north run (along the back wall at z = 0.125)
    out.append(base_cab('k_north_b', 8.785, 9.685, 0.125, zf, [(8.785, 9.685, 'doors2')]))
    out.append(base_cab('k_north_c', 10.285, 11.785, 0.125, zf, [(10.285, 11.185, 'drawers3', (1,)), (11.185, 11.785, 'door1')]))
    proxy('dish_drawer', 10.288, 0.303, zf, 11.182, 0.58, zf + 0.019)
    out.append(U.box('k_endpanel', 11.785, 0, 0.125, 11.805, TOP - 0.03, 0.775, 'cab_paint', zone='great', bevel=0.003))
    proxy('binbay', 7.755, 0.0, 0.125, 8.335, 0.884, 0.755)
    proxy('trash', 8.335, 0.0, 0.125, 8.785, 0.884, 0.755)
    proxy('dishwasher', 9.685, 0.0, 0.125, 10.285, 0.884, 0.755)
    proxy('sinkarm', 9.7, TOP, 0.125, 10.27, TOP + 0.46, 0.52)
    # counters with the sink cut out
    sx0, sx1, sz0, sz1 = 8.855, 9.615, 0.215, 0.645
    out.append(counter('k_counter_n', [(7.11, 0.125, sx0, 0.775), (sx1, 0.125, 11.805, 0.775),
                                        (sx0, 0.125, sx1, sz0), (sx0, sz1, sx1, 0.775)]))
    out += sink_basin('k_sink', sx0 + 0.005, sz0 + 0.005, sx1 - 0.005, sz1 - 0.005)
    out += faucet('k_faucet', 9.235, 0.19, facing='+z', reach=0.21, height=0.38)
    out.append(bottle('k_soap', 9.62, TOP, 0.2, h=0.2, r=0.03, mat='ceramic_dark'))
    # backsplash, counter to window sill
    out.append(tile_panel('k_splash_n', [(7.125, TOP, 0.125, 11.805, 1.4, 0.133)]))
    # west run (wall x = 7.125 / 7.1)
    xf = 7.735
    out.append(base_cab('k_west_a', 0.125, 1.435, 7.125, xf, [(0.755, 1.435, 'drawers3')], axis='z'))
    out.append(base_cab('k_west_b', 2.197, 3.55, 7.11, xf, [(2.197, 2.797, 'door1'), (2.797, 3.55, 'drawers3')], axis='z'))
    out.append(counter('k_counter_w', [(7.11, 0.775, 7.775, 1.435), (7.11, 2.197, 7.775, 3.55)]))
    out.append(tile_panel('k_splash_w', [(7.125, TOP, 0.775, 7.133, 1.48, 1.36), (7.125, TOP, 1.36, 7.133, 1.62, 2.27),
                                          (7.125, TOP, 2.27, 7.133, 1.48, 3.55)]))
    out += range_cooker(7.125, 1.435, 7.79, 2.197)
    out += hood(7.11, 1.36, 7.67, 2.27)
    # uppers between hood and fridge
    up = F.case('k_upper', 1.25, 0.35, 0.86, body='cab_paint', fronts='cab_paint', pulls='brass', rows=(1,), cols=2, shaker=True)
    F.place(up, 7.11 + 0.175, 2.9, rot_for('+x'), y=1.48)
    out.append(up)
    # fridge body (doors are drawn by the web app) and tall cabinet
    out.append(U.boxes('k_fridge', [(7.1, 0.0, 3.55, 7.76, 1.78, 3.565), (7.1, 0.0, 4.445, 7.76, 1.78, 4.46),
                                     (7.1, 1.765, 3.55, 7.76, 1.78, 4.46), (7.1, 0.0, 3.55, 7.12, 1.78, 4.46)],
                       ['steel'], zone='great', collide=1))
    proxy('fridge_front', 7.74, 0.02, 3.56, 7.83, 1.77, 4.45)
    above = F.case('k_above_fridge', 0.91, 0.62, 0.6, body='cab_paint', pulls='brass', rows=(1,), cols=2)
    F.place(above, 7.1 + 0.31, 4.005, rot_for('+x'), y=1.8)
    out.append(above)
    tall = F.case('k_tall', 0.6, 0.635, 2.4, body='cab_paint', pulls='brass', rows=(0.62, 0.38), cols=1)
    F.place(tall, 7.1 + 0.3175, 4.76, rot_for('+x'))
    tall['collide'] = 1
    out.append(tall)
    out.append(U.box('k_tall_side', 7.1, 0, 5.06, 7.755, 2.4, 5.08, 'cab_paint', zone='great', bevel=0.003))
    # open shelves left of the window
    for y in (1.62, 1.98):
        out.append(U.box('k_shelf', 7.125, y, 0.125, 7.86, y + 0.035, 0.38, 'oak', zone='great', bevel=0.004))
    out += plate_stack('k_plates', 7.4, 1.655, 0.25, n=7)
    out += jar('k_jar1', 7.68, 1.655, 0.24, r=0.05, h=0.14, mat='glass_jar')
    out.append(bowl('k_bowl_s', 7.45, 2.015, 0.25, r=0.1, h=0.06))
    out += jar('k_jar2', 7.72, 2.015, 0.24, r=0.045, h=0.18, mat='ceramic_dark', lid='cork')
    # island with waterfall ends, seating on the +z side
    isl = F.case('k_island', 2.34, 0.62, 0.884, body='oak', fronts='oak', pulls='brass', rows=(0.38, 0.62), cols=3)
    F.place(isl, 10.1, 1.95 + 0.31, rot_for('-z'))
    isl['collide'] = 1
    out.append(isl)
    out.append(U.boxes('k_island_top', [(8.9, 0.884, 1.95, 11.3, TOP, 2.95), (8.9, 0.0, 1.95, 8.93, 0.884, 2.95), (11.27, 0.0, 1.95, 11.3, 0.884, 2.95)],
                       ['quartz'], zone='great', bevel=0.003, segs=2, collide=1))
    for i, x in enumerate((9.5, 10.1, 10.7)):
        s = F.stool('k_stool%d' % i, h=0.66, wood='oak', seat='leather')
        F.place(s, x, 3.2)
        out.append(s)
    for x in (9.55, 10.65):
        out.append(F.pendant_globe('k_pend', x, 2.45, 1.62, r=0.15))
        lamp('point', x, 1.77, 2.45, 40, r=0.1)
    # island styling
    out.append(P.load('wooden_bowl_01', 10.35, 2.35, y=TOP, height=0.09))
    for i, (dx, dz) in enumerate([(-0.05, -0.03), (0.05, 0.02), (0.0, 0.06)]):
        out.append(P.load('food_apple_01', 10.35 + dx, 2.35 + dz, y=TOP + 0.03, height=0.075, rot=RNG.uniform(0, 360)))
    out.append(P.load('lemon', 10.3, 2.29, y=TOP + 0.035, height=0.06, rot=40))
    out.append(P.load('ceramic_vase_02', 9.55, 2.55, y=TOP, height=0.3))
    out += branches('k_branches', 9.55, TOP + 0.26, 2.55, n=4, h=0.55)
    out.append(F.book_stack('k_cookbooks', 7.45, TOP, 3.25, n=3, rot=90))
    out += jar('k_can1', 7.4, TOP, 1.0, r=0.06, h=0.2)
    out += jar('k_can2', 7.4, TOP, 1.18, r=0.055, h=0.16)
    out.append(P.load('wooden_cutting_board', 7.32, 2.6, y=TOP, height=0.03, rot=90))
    out.append(P.load('potted_plant_04', 11.55, 0.45, y=TOP, height=0.36, role='plant'))
    # tea towel over the oven handle
    out += towel_hang('k_towel', 1.64, 1.94, 0.712, 7.84, axis='z', mat='fabric_linen', drop=0.3, t=0.006)
    # ceiling lights
    for (x, z) in ((8.0, 1.2), (8.0, 3.3), (8.0, 5.0), (9.6, 0.9), (11.0, 0.9), (9.7, 4.4), (11.5, 4.4)):
        out.append(F.downlight('k_dl', x, z))
        lamp('spot', x, H - 0.02, z, 22)
    return out


def range_cooker(x0, z0, x1, z1):
    zone = 'great'
    out = []
    out.append(U.box('k_range', x0, 0.0, z0 + 0.003, x1 - 0.03, 0.9, z1 - 0.003, 'steel', zone=zone, bevel=0.004, collide=1))
    # oven door with window, handle bar, knobs
    out.append(U.box('k_oven_door', x1 - 0.03, 0.12, z0 + 0.02, x1, 0.74, z1 - 0.02, 'steel', zone=zone, bevel=0.004))
    out.append(U.box('k_oven_glass', x1 - 0.001, 0.3, z0 + 0.12, x1 + 0.001, 0.62, z1 - 0.12, 'black_glass', zone=zone))
    out.append(U.tube('k_oven_handle', [(x1 + 0.05, 0.7, z0 + 0.06), (x1 + 0.05, 0.7, z1 - 0.06)], 0.011, 'steel', zone=zone))
    for z in (z0 + 0.06, z1 - 0.06):
        out.append(U.tube('k_oh_post', [(x1, 0.7, z), (x1 + 0.05, 0.7, z)], 0.008, 'steel', zone=zone))
    for i in range(5):
        z = z0 + 0.1 + i * (z1 - z0 - 0.2) / 4
        out.append(U.cyl('k_knob', x1 + 0.012, 0.83, z, 0.022, 0.03, 'black_metal', zone=zone, axis='x', segs=20, bevel=0.004))
    # cooktop: grates and burners
    top = 0.9
    out.append(U.box('k_cooktop', x0, top - 0.004, z0 + 0.003, x1 - 0.03, top + 0.004, z1 - 0.003, 'black_metal', zone=zone))
    for (cx, cz) in ((x0 + 0.17, z0 + 0.19), (x0 + 0.17, z1 - 0.19), (x1 - 0.22, z0 + 0.19), (x1 - 0.22, z1 - 0.19)):
        out.append(U.cyl('k_burner', cx, top + 0.012, cz, 0.05, 0.02, 'black_metal', zone=zone, segs=24))
    specs = []
    for k in range(5):
        z = z0 + 0.03 + k * (z1 - z0 - 0.06) / 4
        specs.append((x0 + 0.02, top + 0.02, z - 0.006, x1 - 0.05, top + 0.035, z + 0.006))
    for k in range(4):
        x = x0 + 0.03 + k * (x1 - x0 - 0.09) / 3
        specs.append((x - 0.006, top + 0.02, z0 + 0.02, x + 0.006, top + 0.035, z1 - 0.02))
    out.append(U.boxes('k_grates', specs, ['black_metal'], zone=zone, bevel=0.002, segs=1))
    return out


def hood(x0, z0, x1, z1):
    """Plaster hood from 1.62 m to the ceiling, tapered toward the top."""
    bm = bmesh.new()
    y0, y1 = 1.62, H
    taper = 0.12
    bot = [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]
    topr = [(x0, z0 + 0.06), (x1 - taper, z0 + 0.06), (x1 - taper, z1 - 0.06), (x0, z1 - 0.06)]
    vb = [bm.verts.new(U.B(x, y0, z)) for (x, z) in bot]
    vt = [bm.verts.new(U.B(x, y1, z)) for (x, z) in topr]
    bm.faces.new(list(reversed(vb)))
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new([vb[i], vb[j], vt[j], vt[i]])
    bm.faces.new(vt)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    h = U.finish('k_hood', bm, 'plaster', 'great')
    band = U.box('k_hood_band', x0, y0, z0 - 0.005, x1 + 0.006, y0 + 0.05, z1 + 0.005, 'oak', zone='great', bevel=0.004)
    lamp('point', (x0 + x1) / 2, y0 - 0.05, (z0 + z1) / 2, 8, r=0.05)
    return [h, band]


def dining():
    out = []
    t = F.table('d_table', 0.95, 2.1, 0.75, top='oak_warm', legs='oak_warm', top_t=0.04, leg=0.055, inset=0.1)
    F.place(t, 14.2, 2.7)
    t['collide'] = 1
    out.append(t)
    for i, (x, z, r) in enumerate([(13.45, 2.2, 90), (13.45, 3.2, 90), (14.95, 2.2, -90), (14.95, 3.2, -90), (14.2, 1.42, 0), (14.2, 3.98, 180)]):
        c = F.dining_chair('d_chair%d' % i, wood='oak_warm', seat='fabric_linen')
        F.place(c, x, z, r)
        out.append(c)
    out.append(F.drum_pendant('d_pendant', 14.2, 2.7, 1.62, r=0.34, h=0.28))
    lamp('point', 14.2, 1.72, 2.7, 60, r=0.2)
    out.append(F.rug('d_rug', 12.8, 1.1, 15.6, 4.3, 'rug_jute'))
    out.append(P.load('ceramic_vase_04', 14.2, 2.55, y=0.75, height=0.26))
    out += branches('d_branches', 14.2, 0.98, 2.55, n=5, h=0.6)
    out.append(bowl('d_bowl', 14.25, 0.75, 3.2, r=0.15, h=0.07, mat='ceramic_dark'))
    out.append(P.load('potted_plant_01', 15.85, 0.55, height=1.5, role='plant'))
    out += F.curtains('d_curt', 'x', 0.0, 1, 12.9, 15.5, 2.55)
    for (x, z) in ((13.3, 1.4), (15.1, 1.4), (13.3, 4.3), (15.1, 4.3)):
        out.append(F.downlight('d_dl', x, z))
        lamp('spot', x, H - 0.02, z, 18)
    return out


def living():
    out = []
    s = F.sofa('l_sofa', length=2.3, depth=0.95, fabric='fabric_sofa', legs='walnut')
    F.place(s, 17.32, 3.05, rot_for('+x'))
    s['collide'] = 1
    out.append(s)
    for i, (z, m, sz) in enumerate([(2.36, 'fabric_linen', 0.46), (3.74, 'fabric_head', 0.46), (3.3, 'fabric_throw', 0.38)]):
        p = F.throw_pillow('l_pillow%d' % i, sz, sz, 0.15, m)
        # stand it up facing +x and lean it back against the back cushions
        p.data.transform(Matrix.Rotation(math.radians(74), 4, 'Y'))
        F.place(p, 17.36, z, 0, y=0.45 + sz * 0.47)
        out.append(p)
    ct = F.table('l_coffee', 0.66, 1.25, 0.38, top='oak', legs='oak', top_t=0.05, leg=0.06, inset=0.05)
    F.place(ct, 18.75, 3.05)
    ct['collide'] = 1
    out.append(ct)
    out.append(F.book_stack('l_books', 18.68, 0.38, 3.35, n=3, rot=90))
    out.append(P.load('ceramic_vase_01', 18.8, 2.75, y=0.38, height=0.2))
    out.append(bowl('l_tray_bowl', 18.62, 0.38, 2.6, r=0.11, h=0.05, mat='walnut'))
    out.append(P.load('mid_century_lounge_chair', 19.7, 1.25, rot=-35, collide=True))
    out.append(P.load('side_table_01', 20.55, 0.62))
    out.append(P.load('modern_arm_chair_01', 19.75, 4.95, rot=-150, collide=True))
    out.append(F.rug('l_rug', 17.0, 1.45, 20.4, 4.7, 'rug_wool'))
    fl = F.floor_lamp_globe('l_floorlamp', h=1.5)
    F.place(fl, 16.72, 4.6)
    out.append(fl)
    lamp('point', 16.72, 1.63, 4.6, 35, r=0.15)
    # lidded side cabinet the tidy unit lives in, at the sofa's end
    proxy('tidy', 17.0, 0.0, 1.17, 17.55, 0.62, 1.67)
    # media wall: console and frame TV
    cons = P.load('modern_wooden_cabinet', 20.875, 3.05, rot=-90, collide=True)
    out.append(cons)
    # a frame-style TV showing a print
    out += F.frame_art('l_tv', 21.14, 1.5, 3.05, 1.46, 0.84, -1, 0, 'tv_art', frame_mat='black_metal', depth=0.035, mat_border=0.0)
    # bookshelf right of the console
    out += bookcase('l_books', 20.78, 4.9, 21.14, 5.9, 2.1, facing='-x')
    out.append(P.load('potted_plant_01', 20.75, 0.55, height=1.6, role='plant'))
    out += F.curtains('l_curt', 'x', 0.0, 1, 16.7, 20.5, 2.55)
    out += F.frame_art('l_art', 18.6, 1.55, 5.94, 1.2, 0.8, 0, -1, 'art_2')
    for (x, z) in ((17.6, 1.5), (17.6, 4.6), (19.8, 1.5), (19.8, 4.6)):
        out.append(F.downlight('l_dl', x, z))
        lamp('spot', x, H - 0.02, z, 18)
    return out


def vacuum_dock(x, z):
    """Ordinary robot vacuum sitting in its dock, tucked under the console."""
    zone = F.zone_at(x, z)
    out = [U.box('l_vac_dock', x + 0.06, 0.0, z - 0.17, x + 0.2, 0.12, z + 0.17, 'plastic_white', zone=zone, bevel=0.02, segs=3)]
    out.append(U.cyl('l_vac', x - 0.1, 0.045, z, 0.17, 0.09, 'plastic_white', zone=zone, segs=40, bevel=0.012))
    out.append(U.cyl('l_vac_top', x - 0.1, 0.091, z, 0.05, 0.004, 'plastic_dark', zone=zone, segs=24))
    return out


def bookcase(name, x0, z0, x1, z1, h, facing='-x', mat='oak', shelves=5):
    out = []
    zone = F.zone_at((x0 + x1) / 2, (z0 + z1) / 2)
    t = 0.022
    specs = []
    if facing in ('-x', '+x'):
        back = x1 - 0.008 if facing == '-x' else x0
        specs.append((x0, 0, z0, x1, t, z1))
        specs.append((x0, h - t, z0, x1, h, z1))
        specs.append((x0, 0, z0, x1, h, z0 + t))
        specs.append((x0, 0, z1 - t, x1, h, z1))
        specs.append((back, 0, z0, back + 0.008, h, z1))
        ys = [h * k / shelves for k in range(1, shelves)]
        for y in ys:
            specs.append((x0, y - t / 2, z0, x1, y + t / 2, z1))
        out.append(U.boxes(name, specs, [mat], zone=zone, bevel=0.002, segs=1, collide=1))
        levels = [t] + [y + t / 2 for y in ys]
        for i, y in enumerate(levels):
            zc = (x0 + x1) / 2
            if i % 2 == 0:
                out.append(F.books(name + '_b%d' % i, z0 + 0.04, z1 - 0.3, y, zc, depth=(x1 - x0) * 0.85, axis='z'))
                out.append(vase(name + '_v%d' % i, zc, y, z1 - 0.16, h=0.18, r=0.06, mat=RNG.choice(['ceramic_matte', 'ceramic_dark'])))
            else:
                out.append(F.books(name + '_b%d' % i, z0 + 0.3, z1 - 0.04, y, zc, depth=(x1 - x0) * 0.85, axis='z'))
                out.append(F.book_stack(name + '_s%d' % i, zc, y, z0 + 0.16, n=2, rot=0))
    else:
        back = z1 - 0.008 if facing == '-z' else z0
        specs.append((x0, 0, z0, x1, t, z1))
        specs.append((x0, h - t, z0, x1, h, z1))
        specs.append((x0, 0, z0, x0 + t, h, z1))
        specs.append((x1 - t, 0, z0, x1, h, z1))
        specs.append((x0, 0, back, x1, h, back + 0.008))
        ys = [h * k / shelves for k in range(1, shelves)]
        for y in ys:
            specs.append((x0, y - t / 2, z0, x1, y + t / 2, z1))
        out.append(U.boxes(name, specs, [mat], zone=zone, bevel=0.002, segs=1, collide=1))
        levels = [t] + [y + t / 2 for y in ys]
        for i, y in enumerate(levels):
            zc = (z0 + z1) / 2
            if i % 2 == 0:
                out.append(F.books(name + '_b%d' % i, x0 + 0.04, x1 - 0.3, y, zc, depth=(z1 - z0) * 0.85, axis='x'))
                out.append(vase(name + '_v%d' % i, x1 - 0.16, y, zc, h=0.18, r=0.06))
            else:
                out.append(F.books(name + '_b%d' % i, x0 + 0.3, x1 - 0.04, y, zc, depth=(z1 - z0) * 0.85, axis='x'))
    return out


def entry():
    out = []
    # on legs, with room underneath for the robot vacuum's dock
    cons = F.case('e_console', 1.3, 0.4, 0.82, body='walnut', fronts='walnut', pulls='brass', rows=(1,), cols=3, legs_h=0.18)
    F.place(cons, 15.94 - 0.2, 8.2, rot_for('-x'))
    cons['collide'] = 1
    out.append(cons)
    # round mirror with a brass rim
    out.append(U.cyl('e_mirror', 15.934, 1.58, 8.2, 0.42, 0.012, 'mirror', zone='great', axis='x', segs=64))
    ring = [(15.926, 1.58 + 0.425 * math.sin(2 * math.pi * i / 64), 8.2 + 0.425 * math.cos(2 * math.pi * i / 64)) for i in range(65)]
    out.append(U.tube('e_mirror_rim', ring, 0.011, 'brass', zone='great', segs=12))
    tl = F.table_lamp('e_lamp')
    F.place(tl, 15.75, 8.65, y=0.8)
    out.append(tl)
    lamp('point', 15.75, 1.25, 8.65, 25, r=0.1)
    out.append(P.load('wooden_bowl_01', 15.76, 7.95, y=0.8, height=0.07))
    out.append(P.load('ceramic_vase_03', 15.76, 7.7, y=0.8, height=0.28))
    out.append(F.rug('e_runner', 13.55, 6.95, 14.65, 10.15, 'rug_wool'))
    out += F.frame_art('e_art', 12.46, 1.5, 7.4, 0.62, 0.82, 1, 0, 'art_8')
    out.append(F.flush_mount('e_flush', 14.2, 8.2))
    lamp('point', 14.2, H - 0.12, 8.2, 45, r=0.15)
    out.append(P.load('potted_plant_04', 15.62, 9.95, height=0.75, role='plant'))
    proxy('parcel_bench', 12.48, 0.0, 9.82, 13.52, 0.46, 10.275)
    return out


def pantry():
    out = []
    t = 0.025
    d = 0.4
    hs = [0.45, 0.85, 1.25, 1.65, 2.05]
    specs = []
    for y in hs:
        specs.append((10.46, y - t, 6.06, 10.46 + d, y, 7.94 + 0.4))      # west
        specs.append((12.34 - d, y - t, 6.06, 12.34, y, 7.94 + 0.4))      # east
        specs.append((10.46 + d, y - t, 8.34 - d, 12.34 - d, y, 8.34))    # south
    out.append(U.boxes('p_shelves', specs, ['oak'], zone='service', bevel=0.003, segs=1))
    # stuff on the shelves
    for y in hs:
        # west: jars and canisters
        z = 6.2
        while z < 8.2:
            k = RNG.random()
            if k < 0.45:
                out += jar('p_jar', 10.66, y, z, r=RNG.uniform(0.045, 0.065), h=RNG.uniform(0.12, 0.22), mat='glass_jar' if RNG.random() < 0.6 else 'canister')
                z += 0.16
            elif k < 0.75:
                out.append(U.box('p_box', 10.52, y, z, 10.52 + RNG.uniform(0.18, 0.26), y + RNG.uniform(0.2, 0.3), z + RNG.uniform(0.06, 0.09),
                                 RNG.choice(['food_a', 'food_b', 'food_c', 'books_e', 'books_c']), zone='service', bevel=0.003))
                z += 0.12
            else:
                for i in range(RNG.randint(2, 3)):
                    out.append(U.cyl('p_can', 10.62, y + 0.06 + i * 0.0, z + 0.04, 0.038, 0.11, RNG.choice(['steel', 'food_a', 'food_c']), zone='service', segs=20))
                    z += 0.085
            z += 0.03
        # east: bottles, baskets low
        z = 6.2
        while z < 8.2:
            if y < 0.5:
                break
            if RNG.random() < 0.5:
                out.append(bottle('p_bottle', 12.15, y, z, h=RNG.uniform(0.22, 0.32), r=0.033, mat=RNG.choice(['black_glass', 'glass_jar', 'food_a'])))
                z += 0.09
            else:
                out += jar('p_jar_e', 12.15, y, z, r=0.06, h=RNG.uniform(0.12, 0.2), mat='glass_jar')
                z += 0.15
            z += 0.03
    out.append(P.load('wicker_basket_01', 10.68, 6.45, y=0.0, height=0.3))
    out.append(P.load('wicker_basket_02', 10.68, 7.2, y=0.0, height=0.3))
    out.append(P.load('wicker_basket_01', 12.12, 6.6, y=0.0, height=0.3, rot=30))
    out.append(F.flush_mount('p_flush', 11.4, 7.2, r=0.15))
    lamp('point', 11.4, H - 0.12, 7.2, 25, r=0.12)
    # coat closet off the entry: coats on a rod and a ceiling light (it shows from above in the dollhouse)
    from .wing import hang_clothes
    out += hang_clothes('cc', 'z', 8.62, 10.2, 1.75, 10.78, garment_w=0.5, mats=('clothes_b', 'clothes_d', 'clothes_c', 'clothes_f'))
    out.append(F.flush_mount('cc_flush', 11.5, 9.4, r=0.12))
    lamp('point', 11.5, H - 0.12, 9.4, 15, r=0.1)
    return out


def mudroom():
    out = []
    # laundry: machine bodies (doors are drawn by the web app), counter, cabinet, uppers
    # (the machines are drawn by the web app so the drum shows through the door; these only shade the bake)
    for nm, z0, z1 in (('m_washer', 6.85, 7.53), ('m_dryer', 7.55, 8.23)):
        p = proxy(nm, 9.7, 0.0, z0 + 0.01, 10.33, 0.85, z1 - 0.01)
        p['collide'] = 1
    cab = F.case('m_cab', 0.95, 0.62, 0.884, body='cab_paint', pulls='brass', rows=(0.3, 0.7), cols=1)
    F.place(cab, 10.34 - 0.31, 8.725, rot_for('-x'))
    cab['collide'] = 1
    out.append(cab)
    out.append(counter('m_counter', [(9.66, 6.83, 10.34, 9.2)], mat='quartz', y0=0.885, y1=0.915))
    up = F.case('m_upper', 2.35, 0.35, 0.8, body='cab_paint', pulls='brass', rows=(1,), cols=4, shaker=True)
    F.place(up, 10.34 - 0.175, 8.025, rot_for('-x'), y=1.5)
    out.append(up)
    out.append(tile_panel('m_splash', [(10.332, 0.915, 6.85, 10.34, 1.5, 9.2)]))
    proxy('laundry_unit', 9.69, 0.0, 6.12, 10.34, 0.92, 6.8)
    # bench with cubbies, hooks, shelf and baskets on the west wall
    zb0, zb1 = 6.3, 8.6
    specs = [(7.1, 0.0, zb0, 7.55, 0.06, zb1), (7.1, 0.42, zb0, 7.55, 0.46, zb1), (7.1, 0.0, zb0, 7.55, 0.46, zb0 + 0.025),
             (7.1, 0.0, zb1 - 0.025, 7.55, 0.46, zb1)]
    for k in range(1, 4):
        z = zb0 + (zb1 - zb0) * k / 4
        specs.append((7.1, 0.06, z - 0.012, 7.55, 0.42, z + 0.012))
    specs.append((7.1, 0.46, zb0, 7.118, 1.95, zb1))   # back panel
    specs.append((7.1, 1.92, zb0, 7.42, 1.95, zb1))    # top shelf
    out.append(U.boxes('m_bench', specs, ['oak'], zone='service', bevel=0.003, segs=1, collide=1))
    out.append(F.soft('m_cushion', 7.33, 0.485, (zb0 + zb1) / 2, 0.21, 0.025, (zb1 - zb0) / 2 - 0.03, 0.02, 'fabric_head', zone='service', cuts=8, puff=0.008))
    for k in range(5):
        z = zb0 + 0.25 + k * (zb1 - zb0 - 0.5) / 4
        out.append(U.tube('m_hook', [(7.118, 1.6, z), (7.17, 1.6, z), (7.19, 1.64, z)], 0.008, 'brass', zone='service'))
        if k in (0, 2, 3):
            out.append(F.soft('m_coat%d' % k, 7.2, 1.25, z, 0.07, 0.34, 0.2, 0.06, RNG.choice(['clothes_a', 'clothes_c', 'clothes_d']),
                              zone='service', cuts=6, puff=0.02))
    out.append(P.load('wicker_basket_02', 7.27, 7.0, y=1.95, height=0.24))
    out.append(P.load('wicker_basket_02', 7.27, 7.9, y=1.95, height=0.24))
    out.append(P.load('rubber_boots', 7.35, 6.65, y=0.06, height=0.3, rot=90))
    out.append(P.load('wicker_basket_01', 7.4, 9.9, y=0.0, height=0.34))
    out.append(F.rug('m_mat', 7.15, 8.85, 7.95, 9.85, 'rug_jute'))
    out.append(F.flush_mount('m_flush', 8.7, 8.2, r=0.15))
    lamp('point', 8.7, H - 0.12, 8.2, 30, r=0.12)
    proxy('mud_door', 6.98, 0.0, 8.9, 7.02, 2.05, 9.8)
    return out


def garage():
    out = []
    out += car(5.55, 4.0)
    # steel shelving on the west wall, loaded with bins and boxes
    out.append(P.load('steel_frame_shelves_03', 0.49, 4.43, rot=90, collide=True))
    for (yy, items) in SHELF_LOAD:
        z = 3.4
        for (mid, w) in items:
            out.append(P.load(mid, 0.5, z + w / 2, y=yy, rot=90 if mid != 'wicker_basket_01' else 0))
            z += w + 0.06
    # workbench and pegboard under the side window
    zb0, zb1 = 5.75, 8.35
    out.append(U.boxes('g_bench', [(0.125, 0.86, zb0, 0.75, 0.9, zb1)], ['oak_warm'], zone='service', bevel=0.004, collide=1))
    legs = []
    for z in (zb0 + 0.05, zb1 - 0.05):
        for x in (0.17, 0.7):
            legs.append((x - 0.02, 0.0, z - 0.02, x + 0.02, 0.86, z + 0.02))
    legs.append((0.15, 0.18, zb0 + 0.02, 0.73, 0.2, zb1 - 0.02))
    out.append(U.boxes('g_bench_frame', legs, ['black_metal'], zone='service', bevel=0.003, segs=1))
    out.append(U.box('g_peg', 0.125, 1.0, zb0 + 0.05, 0.14, 1.95, 6.9, 'oak_warm', zone='service', bevel=0.002))
    tools = []
    for k in range(7):
        y = 1.15 + (k % 3) * 0.24
        z = zb0 + 0.15 + k * 0.14
        tools.append((0.14, y, z, 0.165, y + RNG.uniform(0.12, 0.22), z + RNG.uniform(0.03, 0.06), RNG.randrange(3)))
    out.append(U.boxes('g_tools', tools, ['black_metal', 'steel', 'food_a'], zone='service', bevel=0.003, segs=1))
    out.append(P.load('cardboard_box_01', 0.42, 7.9, y=0.2, rot=90))
    out.append(P.load('watering_can_metal_01', 0.45, 6.2, y=0.9, rot=60))
    out.append(P.load('metal_tool_chest', 0.33, 8.8, rot=90, collide=True))
    # water heater with its pipes
    out.append(U.cyl('g_heater', 4.35, 0.78, 3.55, 0.28, 1.56, 'appliance_white', zone='service', segs=40, bevel=0.03, collide=1))
    out.append(U.tube('g_pipe1', [(4.27, 1.56, 3.55), (4.27, 2.75, 3.55)], 0.012, 'brass', zone='service'))
    out.append(U.tube('g_pipe2', [(4.43, 1.56, 3.55), (4.43, 2.75, 3.55)], 0.012, 'brass', zone='service'))
    # bikes in the left bay
    out += bike('g_bike1', 1.55, 5.4)
    out += bike('g_bike2', 2.08, 5.62, frame='steel')
    # utility sink at the dock wall
    out.append(U.box('g_usink', 2.9, 0.0, 3.125, 3.55, 0.9, 3.68, 'plastic_white', zone='service', bevel=0.01, collide=1))
    out += sink_basin('g_usink_basin', 2.97, 3.2, 3.48, 3.6, depth=0.3, top=0.9, mat='plastic_white')
    out += faucet('g_ufaucet', 3.22, 3.18, top=0.9, facing='+z', reach=0.18, height=0.3, mat='steel')
    # door opener rail and motor
    out.append(U.box('g_rail', 3.47, 2.5, 5.2, 3.53, 2.55, 10.25, 'steel', zone='service'))
    out.append(U.box('g_motor', 3.28, 2.3, 4.9, 3.72, 2.55, 5.45, 'plastic_white', zone='service', bevel=0.02))
    for (x0, x1) in ((1.6, 3.0), (4.4, 5.8)):
        for z in (5.5, 8.2):
            out.append(U.box('g_led', x0, H - 0.04, z - 0.06, x1, H, z + 0.06, 'downlight', zone='service', bevel=0.005))
            lamp('area', (x0 + x1) / 2, H - 0.05, z, 60, sx=x1 - x0, sz=0.12)
    proxy('garage_door', 0.9, 0.0, 10.25, 6.1, 2.15, 10.32)
    proxy('ev_charger', 6.78, 0.62, 4.5, 6.9, 1.42, 5.0)
    proxy('dock_wall', 0.95, 0.0, 3.125, 2.8, 1.6, 3.32)
    proxy('bins', 0.42, 0.0, 9.2, 1.8, 1.05, 9.9)
    return out


# what sits on each level of the garage shelving: (height, [(model, width along the shelf)])
SHELF_LOAD = []


def bike(name, x, z, frame='bike_green'):
    out = []
    zone = 'service'
    R = 0.34
    w0, w1 = z - 0.52, z + 0.52
    for wz in (w0, w1):
        pts = [(x, R + R * math.sin(2 * math.pi * i / 48), wz + R * math.cos(2 * math.pi * i / 48)) for i in range(49)]
        out.append(U.tube(name + '_tire', pts, 0.022, 'rubber', zone=zone, segs=10))
        pts2 = [(x, R + (R - 0.03) * math.sin(2 * math.pi * i / 48), wz + (R - 0.03) * math.cos(2 * math.pi * i / 48)) for i in range(49)]
        out.append(U.tube(name + '_rim', pts2, 0.008, 'steel', zone=zone, segs=8))
        out.append(U.cyl(name + '_hub', x, R, wz, 0.025, 0.1, 'steel', zone=zone, axis='x', segs=16))
        # spokes laced from the two hub flanges to the rim
        for k in range(16):
            a = 2 * math.pi * (k + 0.5 * (k % 2)) / 16
            side = 0.022 if k % 2 else -0.022
            rim = (x, R + (R - 0.032) * math.sin(a), wz + (R - 0.032) * math.cos(a))
            out.append(U.tube(name + '_spoke', [(x + side, R, wz), rim], 0.0011, 'steel', zone=zone, segs=4))
    bb = (x, 0.3, z - 0.05)
    seat = (x, 0.82, z - 0.2)
    head = (x, 0.82, z + 0.38)
    rear = (x, R, w0)
    front = (x, R, w1)
    for a, b in ((bb, seat), (bb, head), (seat, head), (bb, rear), (seat, rear), (head, front)):
        out.append(U.tube(name + '_tube', [a, b], 0.017, frame, zone=zone, segs=10))
    out.append(U.tube(name + '_bar', [(x - 0.25, 1.0, z + 0.35), (x, 1.0, z + 0.4), (x + 0.25, 1.0, z + 0.35)], 0.012, 'black_metal', zone=zone))
    out.append(U.tube(name + '_stem', [head, (x, 1.0, z + 0.4)], 0.014, 'black_metal', zone=zone))
    out.append(F.soft(name + '_saddle', x, 0.9, z - 0.22, 0.07, 0.025, 0.13, 0.02, 'leather', zone=zone, cuts=6, puff=0.01))
    out.append(U.tube(name + '_post', [seat, (x, 0.88, z - 0.22)], 0.012, 'black_metal', zone=zone))
    out.append(U.tube(name + '_kick', [bb, (x + 0.18, 0.0, z - 0.25)], 0.008, 'black_metal', zone=zone))
    return out


def car(cx, front):
    """A compact electric hatchback, nose at z = front, built from lofted rounded sections with cut wheel arches."""
    L, W = 4.6, 1.86
    zone = 'service'
    z0 = front
    out = []
    # (z offset from nose, bottom, top, half width scale)
    prof = [(0.0, 0.32, 0.56, 0.8), (0.06, 0.26, 0.68, 0.9), (0.25, 0.22, 0.78, 0.96), (0.8, 0.2, 0.86, 1.0), (1.4, 0.2, 0.98, 1.0),
            (1.75, 0.2, 1.3, 0.97), (2.3, 0.2, 1.47, 0.95), (3.2, 0.2, 1.46, 0.95), (3.8, 0.2, 1.36, 0.96), (4.2, 0.22, 1.14, 0.98),
            (4.48, 0.27, 1.0, 0.96), (4.6, 0.36, 0.86, 0.88)]
    bm = bmesh.new()
    rings = []
    nseg = 32
    for (dz, yb, yt, ws) in prof:
        hw = W / 2 * ws
        ring = []
        for i in range(nseg):
            a = 2 * math.pi * i / nseg
            ca, sa = math.cos(a), math.sin(a)
            ex = 2.8
            x = hw * math.copysign(abs(ca) ** (2 / ex), ca)
            yc = (yb + yt) / 2
            hh = (yt - yb) / 2
            y = yc + hh * math.copysign(abs(sa) ** (2 / ex), sa)
            if y > 0.95:
                x *= 1 - 0.2 * min(1.0, (y - 0.95) / 0.5)
            ring.append(bm.verts.new(U.B(cx + x, y, z0 + dz)))
        rings.append(ring)
    for k in range(len(rings) - 1):
        for i in range(nseg):
            j = (i + 1) % nseg
            bm.faces.new([rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]])
    for ring in (rings[0], rings[-1]):
        bm.faces.new(ring)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    # more resolution along the length so the arches cut cleanly
    bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if abs(U.T(e.verts[0].co)[2] - U.T(e.verts[1].co)[2]) > 0.2],
                              cuts=3, use_grid_fill=True)
    body = U.finish('g_car_raw', bm, ['car_paint', 'car_glass', 'car_trim'], zone, coll_name='tmp')
    wz = (z0 + 0.82, z0 + 3.55)
    cutters = []
    for z in wz:
        cutters.append(U.cyl('g_arch', cx, 0.33, z, 0.39, W + 0.4, 'car_trim', zone=zone, axis='x', segs=48, coll_name='tmp'))
    for c in cutters:
        mod = body.modifiers.new('arch', 'BOOLEAN')
        mod.operation = 'DIFFERENCE'
        mod.solver = 'EXACT'
        mod.object = c
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(body.evaluated_get(dg))
    for c in cutters:
        bpy.data.objects.remove(c)
    bpy.data.objects.remove(body)
    bm = bmesh.new()
    bm.from_mesh(me)
    bpy.data.meshes.remove(me)
    for f in bm.faces:
        c = U.T(f.calc_center_median())
        dz = c[2] - z0
        arch = any(math.hypot(c[1] - 0.33, c[2] - z) < 0.395 for z in wz)
        if arch or c[1] < 0.36:
            f.material_index = 2
        elif c[1] > 1.02 and 1.6 < dz < 4.25:
            f.material_index = 1
        else:
            f.material_index = 0
        f.smooth = not arch
    bm.normal_update()
    body = U.finish('g_car', bm, ['car_paint', 'car_glass', 'car_trim'], zone, collide=1)
    body['smooth'] = 1
    out.append(body)
    for z in wz:
        for sx in (-1, 1):
            x = cx + sx * (W / 2 - 0.15)
            out.append(U.cyl('g_tyre', x, 0.33, z, 0.33, 0.24, 'rubber', zone=zone, axis='x', segs=48, bevel=0.05))
            out.append(U.cyl('g_wheel', x + sx * 0.115, 0.33, z, 0.23, 0.02, 'car_trim', zone=zone, axis='x', segs=48, bevel=0.008))
    out.append(U.box('g_car_head', cx - 0.72, 0.66, z0 + 0.04, cx + 0.72, 0.685, z0 + 0.1, 'opal', zone=zone, bevel=0.006))
    out.append(U.box('g_car_tail', cx - 0.78, 0.97, z0 + L - 0.11, cx + 0.78, 0.995, z0 + L - 0.03, 'books_a', zone=zone, bevel=0.006))
    out.append(U.box('g_car_port', cx + W / 2 - 0.035, 0.82, z0 + 0.72, cx + W / 2 - 0.012, 0.9, z0 + 0.84, 'car_trim', zone=zone, bevel=0.004))
    # door seams and handles
    for sx in (-1, 1):
        xs = cx + sx * (W / 2 - 0.006)
        for zz in (z0 + 1.62, z0 + 2.75, z0 + 3.72):
            out.append(U.box('g_seam', xs - 0.006, 0.42, zz - 0.003, xs + 0.006, 0.98, zz + 0.003, 'car_trim', zone=zone))
        for zz in (z0 + 2.45, z0 + 3.5):
            out.append(U.box('g_handle', xs - 0.012 * sx - 0.006, 0.9, zz - 0.09, xs + 0.006, 0.92, zz, 'car_trim', zone=zone, bevel=0.004))
    return out


def build_all():
    LAMPS.clear()
    out = []
    for f in (kitchen, dining, living, entry, pantry, mudroom, garage):
        out += f()
    return out

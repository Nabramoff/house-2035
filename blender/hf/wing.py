"""Bedroom wing: hallway, hall bath, office, primary bedroom, walk-in closet, primary bath.
Like interior.py, anything a robot moves or opens is drawn by the web app and only proxied here."""
import math

import bpy
import bmesh
from mathutils import Matrix

from . import util as U
from . import furniture as F
from . import ph as P
from .interior import (lamp, proxy, rot_for, sink_basin, faucet, tile_panel, jar, bottle, bowl, vase, branches,
                       towel_hang, bookcase, counter, RNG, H)


# ------------------------------------------------------------------ helpers

def counter_holes(name, x0, z0, x1, z1, holes, axis, y0, y1, mat='quartz'):
    """Counter slab with rectangular holes (x0, z0, x1, z1) for undermount basins."""
    rects = []
    if axis == 'x':
        s = x0
        for (hx0, hz0, hx1, hz1) in sorted(holes):
            rects += [(s, z0, hx0, z1), (hx0, z0, hx1, hz0), (hx0, hz1, hx1, z1)]
            s = hx1
        rects.append((s, z0, x1, z1))
    else:
        s = z0
        for (hx0, hz0, hx1, hz1) in sorted(holes, key=lambda h: h[1]):
            rects += [(x0, s, x1, hz0), (x0, hz0, hx0, hz1), (hx1, hz0, x1, hz1)]
            s = hz1
        rects.append((x0, s, x1, z1))
    rects = [r for r in rects if r[2] - r[0] > 1e-4 and r[3] - r[1] > 1e-4]
    return counter(name, rects, mat, y0, y1)


def local_box(name, x0, y0, z0, x1, y1, z1, mat, **kw):
    return U.box(name, x0, y0, z0, x1, y1, z1, mat, zone='tmp', **kw)


def placed_proxy(name, spec, x, z, rot):
    ob = U.box('BAKEONLY_' + name, *spec, 'bake_block', zone='tmp', bakeonly=1)
    F.place(ob, x, z, rot)
    ob['zone'] = ''
    return ob


def toilet(name, x, zwall, facing='-z'):
    """Two-piece toilet against a wall: bowl, tank body and supply line with the tee the arm draws from.
    The seat, lid, tank housing and flush handle belong to the web app."""
    parts = []
    parts.append(local_box(name + '_tank', -0.25, 0.42, 0.015, 0.25, 0.775, 0.215, 'porcelain', bevel=0.02, segs=3))
    bm = bmesh.new()
    rings = []

    def ring(y, rx, rz, cz, n=48):
        vs = []
        for i in range(n):
            a = 2 * math.pi * i / n
            ca, sa = math.cos(a), math.sin(a)
            px = rx * math.copysign(abs(ca) ** 0.85, ca)
            pz = cz + rz * math.copysign(abs(sa) ** 0.85, sa)
            # a little narrower toward the front
            if pz > cz:
                px *= 1 - 0.12 * (pz - cz) / rz
            vs.append(bm.verts.new(U.B(px, y, pz)))
        rings.append(vs)
    for (y, rx, rz, cz) in [(0.0, 0.11, 0.17, 0.40), (0.12, 0.115, 0.18, 0.41), (0.22, 0.14, 0.22, 0.44), (0.31, 0.17, 0.25, 0.465),
                            (0.375, 0.182, 0.262, 0.47), (0.398, 0.178, 0.258, 0.47), (0.402, 0.15, 0.225, 0.475),
                            (0.38, 0.137, 0.208, 0.476), (0.32, 0.108, 0.17, 0.47), (0.26, 0.08, 0.125, 0.462)]:
        ring(y, rx, rz, cz)
    n = len(rings[0])
    for k in range(len(rings) - 1):
        for i in range(n):
            j = (i + 1) % n
            f = bm.faces.new([rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]])
            f.smooth = True
    bm.faces.new(list(reversed(rings[0])))
    water = bm.faces.new(rings[-1])
    water.material_index = 1
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    bowl_ob = U.finish(name + '_bowl', bm, ['porcelain', 'water'], 'tmp')
    bowl_ob['smooth'] = 1
    parts.append(bowl_ob)
    parts.append(local_box(name + '_neck', -0.12, 0.24, 0.1, 0.12, 0.43, 0.235, 'porcelain', bevel=0.02, segs=2))
    # stop valve, braided supply line, tee and the thin line up to the tank housing
    parts.append(U.cyl(name + '_valve', -0.16, 0.2, 0.035, 0.018, 0.07, 'chrome', zone='tmp', axis='z', segs=16))
    parts.append(U.cyl(name + '_knob', -0.16, 0.2, 0.08, 0.022, 0.012, 'chrome', zone='tmp', axis='z', segs=16))
    parts.append(U.tube(name + '_line', [(-0.16, 0.2, 0.06), (-0.16, 0.26, 0.07), (-0.16, 0.36, 0.08), (-0.16, 0.42, 0.09)], 0.006, 'nickel', zone='tmp'))
    parts.append(U.cyl(name + '_tee', -0.16, 0.3, 0.075, 0.011, 0.04, 'chrome', zone='tmp', segs=12))
    parts.append(U.tube(name + '_feed', [(-0.16, 0.3, 0.075), (-0.215, 0.3, 0.012), (-0.215, 0.5, 0.008), (-0.215, 0.79, 0.008)], 0.0045,
                        'plastic_white', zone='tmp'))
    ob = U.join(parts, name)
    rot = rot_for(facing)
    F.place(ob, x, zwall, rot)
    ob['collide'] = 1
    placed_proxy(name + '_seatlid', (-0.19, 0.4, 0.2, 0.19, 0.47, 0.73), x, zwall, rot)
    placed_proxy(name + '_housing', (-0.265, 0.775, 0.0, 0.265, 0.87, 0.235), x, zwall, rot)
    return [ob]


def vanity(name, run0, run1, wall, facing, sinks, depth=0.55, h=0.86, body='walnut', legs=0.0, cols=None):
    """Vanity along a wall at x = wall (runs along z), facing +x or -x, with undermount basins at the given z centres."""
    sg = 1 if facing == '+x' else -1
    front = wall + sg * depth
    w = run1 - run0
    out = []
    c = F.case(name, w, depth, h - 0.03, body=body, pulls='brass', rows=(1,), cols=cols or max(2, 2 * len(sinks)), legs_h=legs)
    F.place(c, (wall + front) / 2, (run0 + run1) / 2, rot_for(facing))
    c['collide'] = 1
    out.append(c)
    holes = []
    for s in sinks:
        bx0, bx1 = sorted((wall + sg * 0.13, wall + sg * 0.47))
        holes.append((bx0, s - 0.22, bx1, s + 0.22))
    xa, xb = sorted((wall, front + sg * 0.015))
    out.append(counter_holes(name + '_top', xa, run0 - 0.005, xb, run1 + 0.005, holes, 'z', h - 0.03, h))
    for i, (hx0, hz0, hx1, hz1) in enumerate(holes):
        out += sink_basin(name + '_basin%d' % i, hx0 + 0.004, hz0 + 0.004, hx1 - 0.004, hz1 - 0.004, depth=0.15, top=h, r=0.06, mat='porcelain')
        out += faucet(name + '_tap%d' % i, wall + sg * 0.075, sinks[i], top=h, facing=facing, reach=0.13, height=0.26, mat='brass')
    return out


def wall_mirror(name, wall, nx, y0, y1, s0, s1, frame='brass'):
    """Rectangular mirror with a thin frame on a wall at x = wall, normal nx (+1/-1)."""
    out = []
    xa, xb = sorted((wall, wall + nx * 0.008))
    out.append(U.box(name, xa, y0, s0, xb, y1, s1, 'mirror', zone=F.zone_at(wall + nx * 0.2, (s0 + s1) / 2)))
    fw = 0.016
    xa, xb = sorted((wall, wall + nx * 0.022))
    specs = [(xa, y0 - fw, s0 - fw, xb, y0, s1 + fw), (xa, y1, s0 - fw, xb, y1 + fw, s1 + fw),
             (xa, y0, s0 - fw, xb, y1, s0), (xa, y0, s1, xb, y1, s1 + fw)]
    out.append(U.boxes(name + '_frame', specs, [frame], zone=F.zone_at(wall + nx * 0.2, (s0 + s1) / 2), bevel=0.003, segs=1))
    return out


def _shoulders(ob, top, axis):
    """Narrow a hanging garment toward the hanger hook so it has shoulders, not the outline of a board.
    top: the garment's top in metres; axis: the Blender axis its width runs along."""
    me = ob.data
    i = 0 if axis == 'x' else 1
    c = sum(v.co[i] for v in me.vertices) / max(len(me.vertices), 1)
    drop = 0.13
    for v in me.vertices:
        t = (v.co.z - (top - drop)) / drop
        if t > 0:
            k = 1.0 - 0.58 * min(t, 1.0) ** 1.6
            v.co[i] = c + (v.co[i] - c) * k
    me.update()


def hang_clothes(name, rod_axis, a0, a1, rod_y, rod_c, garment_w=0.46, mats=('clothes_a', 'clothes_b', 'clothes_c', 'clothes_d', 'clothes_e', 'clothes_f')):
    """Garments on hangers along a rod. rod_axis 'z': rod runs along z at x = rod_c (garments span x)."""
    out = []
    s = a0 + 0.04
    while s < a1 - 0.05:
        t = RNG.uniform(0.022, 0.05)
        ln = RNG.choice([0.62, 0.7, 0.75, 0.95, 1.05]) if rod_y > 1.4 else RNG.uniform(0.5, 0.6)
        m = RNG.choice(mats)
        cy = rod_y - 0.06 - ln / 2
        if rod_axis == 'z':
            g = F.soft(name + '_g', rod_c, cy, s, garment_w / 2, ln / 2, t / 2, min(0.02, t / 2 - 0.002), m, cuts=4, puff=0.0)
            hg = U.box(name + '_h', rod_c - 0.2, rod_y - 0.07, s - 0.006, rod_c + 0.2, rod_y - 0.05, s + 0.006, 'hanger',
                       zone=F.zone_at(rod_c, s), bevel=0.004, segs=1)
        else:
            g = F.soft(name + '_g', s, cy, rod_c, t / 2, ln / 2, garment_w / 2, min(0.02, t / 2 - 0.002), m, cuts=4, puff=0.0)
            hg = U.box(name + '_h', s - 0.006, rod_y - 0.07, rod_c - 0.2, s + 0.006, rod_y - 0.05, rod_c + 0.2, 'hanger',
                       zone=F.zone_at(s, rod_c), bevel=0.004, segs=1)
        _shoulders(g, rod_y - 0.06, 'x' if rod_axis == 'z' else 'y')
        out += [g, hg]
        s += t + RNG.uniform(0.02, 0.05)
    if rod_axis == 'z':
        out.append(U.tube(name + '_rod', [(rod_c, rod_y, a0), (rod_c, rod_y, a1)], 0.013, 'brass', zone=F.zone_at(rod_c, (a0 + a1) / 2)))
    else:
        out.append(U.tube(name + '_rod', [(a0, rod_y, rod_c), (a1, rod_y, rod_c)], 0.013, 'brass', zone=F.zone_at((a0 + a1) / 2, rod_c)))
    return out


def folded_stack(name, x, y, z, n=4, w=0.3, d=0.26, rot=0.0):
    out = []
    yy = y
    m = RNG.choice(['clothes_a', 'clothes_b', 'clothes_c', 'clothes_d', 'clothes_e', 'clothes_f'])
    for i in range(n):
        t = RNG.uniform(0.035, 0.05)
        if RNG.random() < 0.35:
            m = RNG.choice(['clothes_a', 'clothes_b', 'clothes_c', 'clothes_d', 'clothes_e', 'clothes_f'])
        out.append(F.soft(name + '_%d' % i, x + RNG.uniform(-0.01, 0.01), yy + t / 2, z + RNG.uniform(-0.01, 0.01), w / 2, t / 2, d / 2, 0.015,
                          m, cuts=5, puff=0.004, rot=rot + RNG.uniform(-3, 3)))
        yy += t
    return out


def shower_head(name, wall_z, x, nz, y=2.05):
    zone = F.zone_at(x, wall_z + nz * 0.3)
    out = [U.cyl(name + '_flange', x, y, wall_z + nz * 0.004, 0.035, 0.008, 'brass', zone=zone, axis='z', segs=24),
           U.tube(name + '_arm', [(x, y, wall_z), (x, y, wall_z + nz * 0.22), (x, y - 0.05, wall_z + nz * 0.3)], 0.011, 'brass', zone=zone),
           U.cyl(name + '_head', x, y - 0.065, wall_z + nz * 0.3, 0.1, 0.018, 'brass', zone=zone, segs=40, bevel=0.004)]
    # valve trim
    out.append(U.cyl(name + '_valve', x, 1.15, wall_z + nz * 0.006, 0.075, 0.012, 'brass', zone=zone, axis='z', segs=32, bevel=0.003))
    out.append(U.tube(name + '_lever', [(x, 1.15, wall_z + nz * 0.012), (x, 1.15, wall_z + nz * 0.06), (x + 0.09, 1.15, wall_z + nz * 0.065)],
                      0.008, 'brass', zone=zone))
    return out


def tub_alcove(name, x0, z0, x1, z1):
    """Alcove tub: apron toward +z... here toward -z (north), end panel at x1."""
    zone = F.zone_at((x0 + x1) / 2, (z0 + z1) / 2)
    out = [U.boxes(name + '_apron', [(x0, 0.0, z0, x1, 0.48, z0 + 0.06), (x1 - 0.06, 0.0, z0 + 0.06, x1, 0.48, z1)], ['porcelain'],
                   zone=zone, bevel=0.006, segs=2, collide=1)]
    hx0, hz0, hx1, hz1 = x0 + 0.08, z0 + 0.1, x1 - 0.12, z1 - 0.06
    out.append(counter_holes(name + '_deck', x0, z0, x1, z1, [(hx0, hz0, hx1, hz1)], 'x', 0.48, 0.5, mat='porcelain'))
    out += sink_basin(name + '_basin', hx0, hz0, hx1, hz1, depth=0.4, top=0.5, r=0.12, mat='porcelain')
    return out


def tub_free(name, cx, cz, L, W, h=0.58):
    """Freestanding oval tub, long axis along x."""
    a, b = L / 2, W / 2
    bm = bmesh.new()
    rings = []

    def ring(y, ra, rb, n=64, ex=2.4):
        vs = []
        for i in range(n):
            t = 2 * math.pi * i / n
            ct, st = math.cos(t), math.sin(t)
            px = ra * math.copysign(abs(ct) ** (2 / ex), ct)
            pz = rb * math.copysign(abs(st) ** (2 / ex), st)
            vs.append(bm.verts.new(U.B(cx + px, y, cz + pz)))
        rings.append(vs)
    spec = [(0.0, a * 0.8, b * 0.74), (0.03, a * 0.84, b * 0.8), (0.18, a * 0.92, b * 0.9), (0.38, a * 0.98, b * 0.97), (h - 0.02, a, b),
            (h, a - 0.012, b - 0.012), (h, a - 0.03, b - 0.03), (h - 0.03, a - 0.045, b - 0.045), (0.36, a - 0.08, b - 0.085),
            (0.16, a - 0.17, b - 0.15), (0.08, a - 0.26, b - 0.19)]
    for (y, ra, rb) in spec:
        ring(y, ra, rb)
    n = len(rings[0])
    for k in range(len(rings) - 1):
        for i in range(n):
            j = (i + 1) % n
            f = bm.faces.new([rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]])
            f.smooth = True
    bm.faces.new(list(reversed(rings[0])))
    fl = bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    ob = U.finish(name, bm, 'porcelain', F.zone_at(cx, cz), collide=1)
    ob['smooth'] = 1
    drain = U.cyl(name + '_drain', cx - a + 0.36, 0.082, cz, 0.035, 0.004, 'brass', zone=F.zone_at(cx, cz), segs=24)
    return [ob, drain]


def glass_panel(name, x0, y0, z0, x1, y1, z1):
    return U.box(name, x0, y0, z0, x1, y1, z1, 'glass', zone=None, role='glass')


def tp_holder(name, x, y, z, nx, nz):
    zone = F.zone_at(x + nx * 0.2, z + nz * 0.2)
    ax = 'x' if abs(nx) > 0.5 else 'z'
    out = [U.cyl(name + '_plate', x + nx * 0.004, y, z + nz * 0.004, 0.025, 0.008, 'brass', zone=zone, axis=ax, segs=20)]
    out.append(U.tube(name + '_arm', [(x + nx * 0.008, y, z + nz * 0.008), (x + nx * 0.07, y, z + nz * 0.07)], 0.006, 'brass', zone=zone))
    rx, rz = (x + nx * 0.07, z + nz * 0.07)
    along = 'z' if ax == 'x' else 'x'
    out.append(U.cyl(name + '_roll', rx, y - 0.02, rz, 0.055, 0.1, 'paper', zone=zone, axis=along, segs=24))
    return out


def daybed(name, x0, z0, x1, z1):
    """Low oak daybed along a wall at x = x0, mattress, bolster and a throw."""
    out = []
    zone = F.zone_at((x0 + x1) / 2, (z0 + z1) / 2)
    specs = [(x0, 0.08, z0, x1, 0.3, z0 + 0.04), (x0, 0.08, z1 - 0.04, x1, 0.3, z1), (x0, 0.18, z0, x1, 0.22, z1)]
    for (lx, lz) in ((x0 + 0.04, z0 + 0.04), (x1 - 0.04, z0 + 0.04), (x0 + 0.04, z1 - 0.04), (x1 - 0.04, z1 - 0.04)):
        specs.append((lx - 0.025, 0.0, lz - 0.025, lx + 0.025, 0.3, lz + 0.025))
    out.append(U.boxes(name + '_frame', specs, ['oak'], zone=zone, bevel=0.005, segs=2, collide=1))
    cx, cz = (x0 + x1) / 2, (z0 + z1) / 2
    out.append(F.soft(name + '_mattress', cx, 0.3, cz, (x1 - x0) / 2 - 0.02, 0.08, (z1 - z0) / 2 - 0.05, 0.05, 'fabric_dark', zone=zone,
                      cuts=10, puff=0.01))
    # back cushions against the wall
    for k, zz in enumerate((cz - 0.45, cz + 0.45)):
        out.append(F.soft(name + '_back%d' % k, x0 + 0.12, 0.6, zz, 0.08, 0.22, 0.42, 0.07, 'fabric_linen', zone=zone, cuts=10, puff=0.025))
    out.append(F.soft(name + '_throw', cx + 0.05, 0.39, z1 - 0.45, (x1 - x0) / 2 - 0.01, 0.018, 0.28, 0.016, 'fabric_throw', zone=zone,
                      cuts=10, puff=0.006))
    return out


# ------------------------------------------------------------------ rooms

def hallway():
    out = []
    out.append(F.rug('h_runner', 16.4, 6.33, 22.2, 6.9, 'rug_wool'))
    out += F.frame_art('h_art1', 18.3, 1.5, 6.06, 0.55, 0.7, 0, 1, 'art_1')
    out += F.frame_art('h_art2', 19.05, 1.5, 6.06, 0.55, 0.7, 0, 1, 'art_6')
    out += F.frame_art('h_art3', 20.6, 1.45, 7.14, 0.8, 0.6, 0, -1, 'art_4')
    out += F.frame_art('h_art4', 22.54, 1.5, 6.6, 0.6, 0.8, -1, 0, 'art_3')
    for x in (17.4, 20.0):
        out.append(F.flush_mount('h_flush', x, 6.6, r=0.17))
        lamp('point', x, H - 0.12, 6.6, 30, r=0.12)
    return out


def hallbath():
    out = []
    out += tub_alcove('hb_tub', 16.06, 9.5, 17.6, 10.275)
    out.append(glass_panel('hb_screen', 16.08, 0.5, 9.545, 16.88, 2.0, 9.555))
    out.append(U.box('hb_screen_clip', 16.06, 0.5, 9.54, 16.085, 2.0, 9.56, 'brass', zone='wing'))
    # tile around the tub, leaving the window clear
    out.append(tile_panel('hb_tile_w', [(16.06, 0.5, 9.5, 16.068, 2.1, 10.275)]))
    out.append(tile_panel('hb_tile_s', [(16.068, 0.5, 10.267, 16.5, 2.1, 10.275), (16.5, 0.5, 10.267, 17.6, 1.55, 10.275)]))
    # shower on the west wall: arm points +x
    zone = 'wing'
    out.append(U.cyl('hb_sh_flange', 16.068, 2.05, 9.9, 0.035, 0.008, 'brass', zone=zone, axis='x', segs=24))
    out.append(U.tube('hb_sh_arm', [(16.06, 2.05, 9.9), (16.28, 2.05, 9.9), (16.36, 2.0, 9.9)], 0.011, 'brass', zone=zone))
    out.append(U.cyl('hb_sh_head', 16.36, 1.985, 9.9, 0.09, 0.018, 'brass', zone=zone, segs=40, bevel=0.004))
    out.append(U.cyl('hb_valve', 16.074, 1.15, 9.9, 0.07, 0.012, 'brass', zone=zone, axis='x', segs=32, bevel=0.003))
    out.append(U.tube('hb_spout', [(16.068, 0.66, 9.9), (16.2, 0.66, 9.9), (16.22, 0.62, 9.9)], 0.014, 'brass', zone=zone))
    out += toilet('hb_toilet', 18.05, 10.275, '-z')
    out += vanity('hb_vanity', 7.8, 8.8, 18.54, '-x', [8.3], body='oak', legs=0.0)
    out += wall_mirror('hb_mirror', 18.54, -1, 1.2, 1.95, 8.0, 8.6)
    for z in (7.86, 8.74):
        out.append(F.sconce('hb_sconce', 18.54, 1.62, z, -1, 0))
        lamp('point', 18.54 - 0.12, 1.69, z, 10, r=0.05)
    out += towel_hang('hb_towel', 17.55, 18.15, 1.2, 7.3, axis='x', mat='towel', drop=0.5)
    out.append(U.tube('hb_towelbar', [(17.5, 1.2, 7.26), (17.5, 1.2, 7.3), (18.2, 1.2, 7.3), (18.2, 1.2, 7.26)], 0.008, 'brass', zone='wing'))
    out += tp_holder('hb_tp', 18.54, 0.68, 9.75, -1, 0)
    out.append(F.rug('hb_mat', 16.45, 9.0, 17.25, 9.45, 'towel'))
    out.append(P.load('potted_plant_04', 18.3, 7.95, y=0.86, role='plant'))
    out += jar('hb_jar', 18.38, 0.86, 8.68, r=0.04, h=0.1, mat='glass_jar', lid='brass')
    out.append(bottle('hb_soap', 18.44, 0.86, 8.58, h=0.17, r=0.03, mat='ceramic_dark'))
    out.append(F.flush_mount('hb_flush', 17.3, 8.6, r=0.16))
    lamp('point', 17.3, H - 0.12, 8.6, 30, r=0.12)
    return out


def office():
    out = []
    t = F.table('o_desk', 1.6, 0.65, 0.74, top='walnut', legs='black_metal', top_t=0.03, leg=0.03, inset=0.04)
    F.place(t, 20.7, 9.925)
    t['collide'] = 1
    out.append(t)
    c = F.dining_chair('o_chair', wood='walnut', seat='leather')
    F.place(c, 20.62, 9.28, 8)
    out.append(c)
    # monitor, keyboard, notebook
    out.append(U.box('o_monitor', 20.35, 0.95, 10.06, 20.99, 1.33, 10.085, 'black_metal', zone='wing', bevel=0.004))
    out.append(U.box('o_screen', 20.36, 0.96, 10.058, 20.98, 1.32, 10.06, 'screen', zone='wing'))
    out.append(U.box('o_stand', 20.64, 0.74, 10.1, 20.7, 0.98, 10.13, 'nickel', zone='wing', bevel=0.004))
    out.append(U.box('o_foot', 20.57, 0.74, 10.0, 20.77, 0.75, 10.2, 'nickel', zone='wing', bevel=0.003))
    out.append(U.box('o_keys', 20.45, 0.74, 9.72, 20.88, 0.752, 9.86, 'plastic_white', zone='wing', bevel=0.004))
    out.append(U.box('o_notebook', 21.0, 0.74, 9.7, 21.21, 0.755, 9.98, 'books_d', zone='wing', bevel=0.004))
    out.append(P.load('desk_lamp_arm_01', 21.32, 10.0, y=0.74, rot=150))
    lamp('point', 21.25, 1.2, 9.9, 12, r=0.05)
    out.append(F.book_stack('o_books', 20.05, 0.74, 10.05, n=4, rot=10))
    out += daybed('o_daybed', 18.66, 8.25, 19.56, 10.2)
    out += F.frame_art('o_art', 18.66, 1.5, 9.2, 0.9, 1.1, 1, 0, 'art_3')
    out.append(F.rug('o_rug', 19.75, 7.9, 22.2, 9.95, 'rug_wool'))
    shelves = P.load('wooden_display_shelves_01', 22.355, 8.55)
    shelves['collide'] = 1
    out.append(shelves)
    for k, y in enumerate((0.41, 0.79, 1.17)):
        out.append(F.books('o_shelf_b%d' % k, 8.06, 8.06 + RNG.uniform(0.4, 0.6), y + 0.002, 22.36, depth=0.22, axis='z'))
        out.append(vase('o_shelf_v%d' % k, 22.36, y + 0.002, 8.95, h=0.17, r=0.055, mat=RNG.choice(['ceramic_matte', 'ceramic_dark'])))
    out.append(P.load('ceramic_vase_03', 22.36, 8.3, y=1.54))
    out.append(P.load('wall_clock', 21.6, 7.26, y=1.75))
    out.append(P.load('potted_plant_01', 22.15, 9.85, role='plant'))
    out += F.curtains('o_curt', 'x', 10.4, -1, 19.6, 21.8, 2.48)
    out.append(F.flush_mount('o_flush', 20.6, 8.8, r=0.19))
    lamp('point', 20.6, H - 0.12, 8.8, 45, r=0.15)
    return out


def primary():
    out = []
    b = F.bed('pr_bed', w=1.93, l=2.03, frame='fabric_head', bedding='fabric_linen', throw='fabric_throw')
    F.place(b, 24.97, 3.5, rot_for('-x'))
    b['collide'] = 1
    out.append(b)
    for k, zc in enumerate((4.9, 2.1)):
        ns = F.case('pr_ns%d' % k, 0.5, 0.42, 0.58, body='walnut', pulls='brass', rows=(1, 1), cols=1, legs_h=0.14)
        F.place(ns, 26.075 - 0.21, zc, rot_for('-x'))
        out.append(ns)
        tl = F.table_lamp('pr_lamp%d' % k, base='ceramic_dark' if k else 'ceramic_matte')
        F.place(tl, 25.9, zc + (0.1 if k == 0 else -0.08), y=0.58)
        out.append(tl)
        lamp('point', 25.9, 0.58 + 0.45, zc + (0.1 if k == 0 else -0.08), 14, r=0.06)
    out.append(F.book_stack('pr_ns_books', 25.85, 0.58, 1.95, n=2, rot=80))
    dr = F.case('pr_dresser', 1.6, 0.5, 0.8, body='oak_warm', pulls='brass', rows=(1, 1, 1), cols=2, legs_h=0.12)
    F.place(dr, 21.26 + 0.25, 2.3, rot_for('+x'))
    dr['collide'] = 1
    out.append(dr)
    out += F.frame_art('pr_art1', 21.26, 1.62, 2.3, 0.95, 0.72, 1, 0, 'art_5')
    out.append(P.load('ceramic_vase_04', 21.5, 1.7, y=0.8))
    out += branches('pr_branches', 21.5, 1.12, 1.7, n=4, h=0.5)
    out.append(F.book_stack('pr_dr_books', 21.48, 0.8, 2.75, n=3, rot=95))
    out.append(bowl('pr_tray', 21.5, 0.8, 2.3, r=0.1, h=0.03, mat='brass'))
    out.append(P.load('standing_picture_frame_01', 21.45, 2.98, y=0.8 + 0.06, rot=100))
    # reading corner
    out.append(P.load('modern_arm_chair_01', 21.95, 0.95, rot=40, collide=True))
    fl = F.floor_lamp_globe('pr_floorlamp', h=1.45)
    F.place(fl, 21.55, 0.5)
    out.append(fl)
    lamp('point', 21.55, 1.58, 0.5, 28, r=0.15)
    # bench at the foot of the bed
    out.append(F.soft('pr_bench_top', 23.6, 0.45, 3.5, 0.2, 0.05, 0.6, 0.04, 'fabric_dark', cuts=8, puff=0.01))
    legs = []
    for (lx, lz) in ((23.45, 2.95), (23.75, 2.95), (23.45, 4.05), (23.75, 4.05)):
        legs.append((lx - 0.018, 0.0, lz - 0.018, lx + 0.018, 0.41, lz + 0.018))
    out.append(U.boxes('pr_bench_legs', legs, ['walnut'], zone='wing', bevel=0.004, segs=1))
    out.append(F.rug('pr_rug', 22.95, 1.75, 25.62, 5.25, 'rug_wool'))
    out += F.curtains('pr_curt_n', 'x', 0.0, 1, 22.4, 25.0, 2.55)
    out += F.curtains('pr_curt_e', 'z', 26.2, -1, 0.7, 1.8, 2.4, ext=0.15)
    out += F.frame_art('pr_art2', 26.075, 1.72, 3.5, 1.2, 0.6, -1, 0, 'art_7')
    out.append(P.load('potted_plant_02', 21.62, 3.75, role='plant'))
    out.append(F.flush_mount('pr_flush', 23.7, 3.1, r=0.21))
    lamp('point', 23.7, H - 0.12, 3.1, 45, r=0.16)
    return out


def closet():
    out = []
    # west wall: shelf above a rod
    out.append(U.box('c_shelf_w', 22.66, 1.86, 6.06, 23.26, 1.885, 7.54, 'oak', zone='wing', bevel=0.003))
    out += hang_clothes('c_w', 'z', 6.08, 7.52, 1.78, 22.96)
    out += folded_stack('c_w_top1', 22.95, 1.885, 6.4, n=4)
    out += folded_stack('c_w_top2', 22.95, 1.885, 7.0, n=3)
    # south wall: double hang
    out.append(U.box('c_shelf_s', 24.3, 1.86, 6.94, 26.075, 1.885, 7.54, 'oak', zone='wing', bevel=0.003))
    out += hang_clothes('c_s_hi', 'x', 24.32, 26.05, 1.78, 7.24, mats=('clothes_a', 'clothes_c', 'clothes_f', 'clothes_e'))
    out += hang_clothes('c_s_lo', 'x', 24.32, 25.2, 1.0, 7.24, mats=('clothes_b', 'clothes_d', 'clothes_c'))
    out.append(U.box('c_shelf_s2', 25.25, 1.02, 6.94, 26.075, 1.045, 7.54, 'oak', zone='wing', bevel=0.003))
    # north wall: open shelving with folded clothes and shoes
    hs = (0.12, 0.5, 0.9, 1.3, 1.7)
    specs = [(24.3, y, 6.06, 25.35, y + 0.025, 6.42) for y in hs]
    specs += [(24.3, 0.0, 6.06, 24.325, 2.0, 6.42), (25.325, 0.0, 6.06, 25.35, 2.0, 6.42)]
    out.append(U.boxes('c_shelves_n', specs, ['oak'], zone='wing', bevel=0.003, segs=1))
    for y in hs[1:]:
        for x in (24.56, 25.06):
            out += folded_stack('c_fold', x, y + 0.025, 6.24, n=RNG.randint(2, 5), w=0.3, d=0.28)
    for k in range(4):
        x = 24.4 + k * 0.23
        for s in (0, 1):
            out.append(F.soft('c_shoe', x + s * 0.09, 0.145 + 0.04, 6.24, 0.04, 0.04, 0.13, 0.03,
                              RNG.choice(['leather', 'fabric_dark', 'plastic_white']), cuts=4, puff=0.01))
    proxy('hamper', 25.5, 0.0, 6.12, 26.02, 0.62, 6.8)
    out.append(F.flush_mount('c_flush', 24.4, 6.8, r=0.15))
    lamp('point', 24.4, H - 0.12, 6.8, 30, r=0.12)
    return out


def primarybath():
    out = []
    # shower: curb, glass, tile, head, niche door (web app)
    out.append(U.boxes('pb_curb', [(24.86, 0.0, 7.66, 24.94, 0.06, 9.24), (24.86, 0.0, 9.16, 26.075, 0.06, 9.24)], ['quartz'],
                       zone='wing', bevel=0.004, segs=2))
    out.append(glass_panel('pb_glass_x', 24.895, 0.06, 7.68, 24.905, 2.0, 8.38))
    out.append(glass_panel('pb_glass_door', 24.895, 0.06, 8.42, 24.905, 2.0, 9.18))
    out.append(glass_panel('pb_glass_z', 24.92, 0.06, 9.195, 26.06, 2.0, 9.205))
    out.append(U.tube('pb_handle', [(24.88, 1.0, 9.05), (24.86, 1.0, 9.05), (24.86, 1.3, 9.05), (24.88, 1.3, 9.05)], 0.008, 'brass', zone='wing'))
    out.append(U.box('pb_glass_post', 24.89, 0.06, 9.18, 24.93, 2.0, 9.22, 'brass', zone='wing'))
    # tiles: east wall leaves the niche open (the niche itself is tiled by its door module)
    out.append(tile_panel('pb_tile_e', [(26.067, 0.06, 7.66, 26.075, 2.3, 8.4), (26.067, 0.06, 9.1, 26.075, 2.3, 9.2),
                                        (26.067, 0.06, 8.4, 26.075, 0.75, 9.1), (26.067, 1.25, 8.4, 26.075, 2.3, 9.1)]))
    out.append(tile_panel('pb_tile_n', [(24.9, 0.06, 7.66, 26.067, 2.3, 7.668)]))
    out.append(U.cyl('pb_sh_flange', 25.5, 2.05, 7.664, 0.035, 0.008, 'brass', zone='wing', axis='z', segs=24))
    out.append(U.tube('pb_sh_arm', [(25.5, 2.05, 7.66), (25.5, 2.05, 7.92), (25.5, 2.0, 8.0)], 0.011, 'brass', zone='wing'))
    out.append(U.cyl('pb_sh_head', 25.5, 1.985, 8.0, 0.11, 0.018, 'brass', zone='wing', segs=40, bevel=0.004))
    out.append(U.cyl('pb_valve', 25.5, 1.15, 7.674, 0.075, 0.012, 'brass', zone='wing', axis='z', segs=32, bevel=0.003))
    out.append(U.cyl('pb_drain', 25.5, 0.002, 8.6, 0.06, 0.004, 'brass', zone='wing', segs=24))
    proxy('niche_door', 26.0, 0.75, 8.4, 26.075, 1.25, 9.1)
    # double vanity on the west wall
    out += vanity('pb_vanity', 7.9, 9.7, 22.66, '+x', [8.35, 9.25], body='walnut', legs=0.18, cols=4)
    for zc in (8.35, 9.25):
        out += wall_mirror('pb_mirror', 22.66, 1, 1.2, 1.95, zc - 0.3, zc + 0.3)
    for z in (7.95, 8.8, 9.65):
        out.append(F.sconce('pb_sconce', 22.66, 1.68, z, 1, 0))
        lamp('point', 22.78, 1.75, z, 10, r=0.05)
    out.append(vase('pb_vase', 22.82, 0.86, 8.8, h=0.22, r=0.07, mat='ceramic_matte'))
    out += branches('pb_branches', 22.82, 1.05, 8.8, n=3, h=0.45)
    out.append(bottle('pb_soap1', 22.75, 0.86, 8.08, h=0.17, r=0.03, mat='ceramic_dark'))
    out.append(bottle('pb_soap2', 22.75, 0.86, 9.52, h=0.17, r=0.03, mat='ceramic_dark'))
    # freestanding tub under the window with a floor filler
    out += tub_free('pb_tub', 24.15, 9.83, 1.7, 0.76)
    out += faucet('pb_filler', 25.13, 9.83, top=0.0, facing='-x', reach=0.2, height=0.95, mat='brass')
    out.append(F.soft('pb_towel_fold', 23.62, 0.6, 9.38, 0.16, 0.03, 0.06, 0.02, 'towel', cuts=6, puff=0.01))
    # toilet and paper holder
    out += toilet('pb_toilet', 25.55, 10.275, '-z')
    out += tp_holder('pb_tp', 26.075, 0.68, 9.9, -1, 0)
    # towels on hooks by the shower
    out += towel_hang('pb_towel1', 24.35, 24.8, 1.45, 7.7, axis='x', mat='towel', drop=0.55)
    out.append(U.tube('pb_towelbar', [(24.3, 1.45, 7.66), (24.3, 1.45, 7.7), (24.85, 1.45, 7.7), (24.85, 1.45, 7.66)], 0.008, 'brass', zone='wing'))
    out.append(F.rug('pb_mat1', 23.3, 8.2, 23.95, 9.3, 'towel'))
    out.append(F.rug('pb_mat2', 24.2, 8.55, 24.82, 9.15, 'towel'))
    out.append(P.load('modern_ceiling_lamp_01', 24.15, 9.83, y=H - 0.952))
    lamp('point', 24.15, H - 0.75, 9.83, 30, r=0.1)
    out.append(F.downlight('pb_dl', 25.5, 8.4))
    lamp('spot', 25.5, H - 0.02, 8.4, 18)
    out.append(F.downlight('pb_dl', 23.6, 8.3))
    lamp('spot', 23.6, H - 0.02, 8.3, 18)
    return out


def build_all():
    out = []
    for f in (hallway, hallbath, office, primary, closet, primarybath):
        out += f()
    return out

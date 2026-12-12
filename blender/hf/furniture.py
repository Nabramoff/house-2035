"""Parametric furniture and fittings. All dimensions in metres, Three.js coordinates
(x east-on-plan, y up, z south-on-plan). Every builder returns the objects it made."""
import math
import random

import bpy
import bmesh
from mathutils import Vector, Matrix

from . import util as U

RNG = random.Random(2035)


def zone_at(x, z):
    from . import shell
    r = shell.room_at(x, z)
    return r['zone'] if r else 'exterior'


# ------------------------------------------------------------------ soft shapes

def _soft_bm(hx, hy, hz, r, cuts, puff=0.0, pinch=0.0, sag=0.0):
    """Rounded box centred at origin with half sizes (hx, hy, hz) in Three axes, radius r.
    puff bulges the top and bottom; pinch thins the corners (pillows); sag lowers the top middle."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2.0)
    bmesh.ops.subdivide_edges(bm, edges=list(bm.edges), cuts=cuts, use_grid_fill=True)
    r = min(r, hx * 0.98, hy * 0.98, hz * 0.98)
    for v in bm.verts:
        bx, by, bz = v.co.x, v.co.y, v.co.z          # blender cube coords in [-1, 1]
        tx, ty, tz = bx, bz, -by                       # three axes
        p = Vector((tx * hx, ty * hy, tz * hz))
        c = Vector((max(-(hx - r), min(hx - r, p.x)), max(-(hy - r), min(hy - r, p.y)), max(-(hz - r), min(hz - r, p.z))))
        d = p - c
        if d.length > 1e-9:
            p = c + d.normalized() * r
        if puff or pinch or sag:
            u, w = tx, tz
            fall = max(0.0, 1 - u * u) * max(0.0, 1 - w * w)
            if ty > 0:
                p.y += puff * fall - sag * fall
            elif ty < 0:
                p.y -= puff * fall * 0.6
            if pinch:
                k = 1 - pinch * (abs(u) ** 2.5) * (abs(w) ** 2.5)
                p.y *= k
        v.co = U.B(p.x, p.y, p.z)
    bm.normal_update()
    return bm


def soft(name, cx, cy, cz, hx, hy, hz, r, mat, zone=None, cuts=8, puff=0.0, pinch=0.0, sag=0.0, rot=0.0, **props):
    bm = _soft_bm(hx, hy, hz, r, cuts, puff, pinch, sag)
    M = Matrix.Translation(U.B(cx, cy, cz)) @ Matrix.Rotation(math.radians(rot), 4, 'Z')
    bmesh.ops.transform(bm, matrix=M, verts=bm.verts)
    for f in bm.faces:
        f.smooth = True
    ob = U.finish(name, bm, mat, zone or zone_at(cx, cz), **props)
    ob['smooth'] = 1
    return ob


def place(ob, x, z, rot_deg=0.0, y=0.0):
    """Rotate an object built around the origin and move it to (x, y, z)."""
    M = Matrix.Translation(U.B(x, y, z)) @ Matrix.Rotation(math.radians(rot_deg), 4, 'Z')
    ob.data.transform(M)
    ob.data.update()
    if ob.get('zone') in (None, '', 'tmp'):
        ob['zone'] = zone_at(x, z)
    return ob


def group(objs, name, x, z, rot_deg=0.0, y=0.0, **props):
    """Join pieces built around the origin, then place the result."""
    ob = U.join(objs, name)
    place(ob, x, z, rot_deg, y)
    ob['zone'] = zone_at(x, z)
    for k, v in props.items():
        ob[k] = v
    return ob


def bx(name, x0, y0, z0, x1, y1, z1, mat, bevel=0.004, segs=2, **props):
    return U.box(name, x0, y0, z0, x1, y1, z1, mat, zone='tmp', bevel=bevel, segs=segs, **props)


def cy(name, x, y, z, r, h, mat, segs=24, axis='y', r2=None, bevel=0.0, **props):
    return U.cyl(name, x, y, z, r, h, mat, zone='tmp', segs=segs, axis=axis, r2=r2, bevel=bevel, **props)


# ------------------------------------------------------------------ seating

def sofa(name, length=2.3, depth=0.95, fabric='fabric_sofa', legs='walnut'):
    """Built around the origin facing +z (seat front toward +z). Channel-tufted cushions."""
    L, D = length, depth
    parts = []
    arm_w, base_h, seat_top = 0.2, 0.18, 0.44
    back_h = 0.8
    # plinth / frame
    parts.append(soft(name + '_base', 0, 0.06 + base_h / 2, 0, L / 2, base_h / 2, D / 2, 0.05, fabric, zone='tmp', cuts=6))
    # arms
    for s in (-1, 1):
        parts.append(soft(name + '_arm', s * (L / 2 - arm_w / 2), 0.06 + 0.29, 0.0, arm_w / 2, 0.29, D / 2, 0.08, fabric,
                          zone='tmp', cuts=8, puff=0.01))
    # back
    parts.append(soft(name + '_back', 0, 0.06 + back_h / 2 + 0.02, -D / 2 + 0.11, L / 2 - 0.02, back_h / 2, 0.11, 0.08, fabric,
                      zone='tmp', cuts=8))
    # seat cushions (2) and back cushions (2), channel look via several rounded rolls
    inner = L - 2 * arm_w
    n = 2
    cw = inner / n
    for i in range(n):
        cx = -inner / 2 + cw * (i + 0.5)
        parts.append(soft(name + '_seat%d' % i, cx, seat_top - 0.07, 0.07, cw / 2 - 0.006, 0.08, D / 2 - 0.12, 0.06, fabric,
                          zone='tmp', cuts=10, puff=0.018))
        parts.append(soft(name + '_bc%d' % i, cx, seat_top + 0.21, -D / 2 + 0.28, cw / 2 - 0.01, 0.22, 0.1, 0.09, fabric,
                          zone='tmp', cuts=10, puff=0.025, rot=0))
    # legs
    for sx in (-1, 1):
        for sz in (-1, 1):
            parts.append(cy(name + '_leg', sx * (L / 2 - 0.08), 0.03, sz * (D / 2 - 0.08), 0.018, 0.06, legs, segs=12, r2=0.014))
    return U.join(parts, name)


def throw_pillow(name, w=0.45, h=0.45, t=0.14, mat='fabric_linen'):
    ob = soft(name, 0, 0, 0, w / 2, t / 2, h / 2, 0.06, mat, zone='tmp', cuts=10, puff=0.04, pinch=0.55)
    return ob


def dining_chair(name, wood='oak', seat='fabric_linen'):
    """Facing +z, origin at the centre of the seat footprint."""
    p = []
    sw, sd, sh = 0.46, 0.46, 0.45
    p.append(soft(name + '_seat', 0, sh - 0.015, 0, sw / 2, 0.025, sd / 2, 0.02, seat, zone='tmp', cuts=6, puff=0.008))
    p.append(bx(name + '_apron', -sw / 2 + 0.02, sh - 0.09, -sd / 2 + 0.02, sw / 2 - 0.02, sh - 0.04, sd / 2 - 0.02, wood, bevel=0.006))
    for sx in (-1, 1):
        for sz in (-1, 1):
            top = sh - 0.04 if sz > 0 else 0.86
            p.append(cy(name + '_leg', sx * (sw / 2 - 0.03), top / 2, sz * (sd / 2 - 0.03), 0.017, top, wood, segs=12, r2=0.013 if sz > 0 else 0.015))
    # curved back rail
    pts = []
    for i in range(9):
        a = -0.5 + i / 8
        pts.append((a * (sw - 0.04), 0.0, -0.035 * math.cos(a * math.pi)))
    rail = U.tube(name + '_rail', [(x, 0.8, z - sd / 2 + 0.03) for (x, _, z) in pts], 0.022, wood, zone='tmp')
    p.append(rail)
    p.append(bx(name + '_slat', -0.012, sh + 0.02, -sd / 2 + 0.02, 0.012, 0.78, -sd / 2 + 0.045, wood, bevel=0.004))
    return U.join(p, name)


def stool(name, h=0.66, wood='oak', seat='leather'):
    p = [soft(name + '_seat', 0, h - 0.02, 0, 0.19, 0.025, 0.19, 0.02, seat, zone='tmp', cuts=6, puff=0.006)]
    for i in range(4):
        a = math.radians(45 + 90 * i)
        x, z = math.cos(a) * 0.15, math.sin(a) * 0.15
        xb, zb = math.cos(a) * 0.2, math.sin(a) * 0.2
        p.append(U.tube(name + '_leg', [(xb, 0.0, zb), (x, h - 0.04, z)], 0.015, wood, zone='tmp'))
    ring = []
    for i in range(33):
        a = 2 * math.pi * i / 32
        ring.append((math.cos(a) * 0.178, 0.25, math.sin(a) * 0.178))
    p.append(U.tube(name + '_ring', ring, 0.009, 'brass', zone='tmp'))
    return U.join(p, name)


# ------------------------------------------------------------------ tables, case goods

def table(name, w, d, h, top='oak', legs='oak', top_t=0.035, leg=0.05, inset=0.08, round_top=False):
    p = []
    if round_top:
        p.append(cy(name + '_top', 0, h - top_t / 2, 0, w / 2, top_t, top, segs=48, bevel=0.006))
        p.append(cy(name + '_ped', 0, (h - top_t) / 2, 0, 0.09, h - top_t, legs, segs=24))
        p.append(cy(name + '_foot', 0, 0.02, 0, 0.26, 0.04, legs, segs=32, bevel=0.01))
    else:
        p.append(bx(name + '_top', -w / 2, h - top_t, -d / 2, w / 2, h, d / 2, top, bevel=0.006, segs=3))
        for sx in (-1, 1):
            for sz in (-1, 1):
                p.append(bx(name + '_leg', sx * (w / 2 - inset) - leg / 2, 0, sz * (d / 2 - inset) - leg / 2,
                            sx * (w / 2 - inset) + leg / 2, h - top_t, sz * (d / 2 - inset) + leg / 2, legs, bevel=0.006))
        p.append(bx(name + '_apron', -w / 2 + inset, h - top_t - 0.07, -d / 2 + inset, w / 2 - inset, h - top_t, d / 2 - inset, legs, bevel=0.004))
    return U.join(p, name)


def shaker_frame(a0, a1, y0, y1):
    """Stiles and rails of a Shaker front as (a0, a1, y0, y1) strips; none if the front is too small."""
    w, h = a1 - a0, y1 - y0
    f = 0.055 if min(w, h) > 0.3 else 0.04
    if w < 2.5 * f or h < 2.5 * f:
        return []
    return [(a0, a0 + f, y0, y1), (a1 - f, a1, y0, y1), (a0 + f, a1 - f, y0, y0 + f), (a0 + f, a1 - f, y1 - f, y1)]


def case(name, w, d, h, body='walnut', fronts=None, legs_h=0.0, leg_mat='black_metal', pulls='brass', rows=(1,), cols=1,
         top_mat=None, gap=0.003, plinth=0.0, shaker=False):
    """Cabinet / dresser built around the origin, front facing +z, sitting on the floor.
    rows: relative heights of drawer rows (bottom to top). cols: columns of fronts.
    shaker: frame each front (a recessed centre panel), like the kitchen base cabinets."""
    fronts = fronts or body
    p = []
    y0 = legs_h + plinth
    p.append(bx(name + '_body', -w / 2, y0, -d / 2, w / 2, h, d / 2 - 0.018, body, bevel=0.004))
    if top_mat:
        p.append(bx(name + '_top', -w / 2 - 0.005, h - 0.02, -d / 2, w / 2 + 0.005, h + 0.012, d / 2 + 0.004, top_mat, bevel=0.004))
    if plinth:
        p.append(bx(name + '_plinth', -w / 2 + 0.04, 0, -d / 2 + 0.04, w / 2 - 0.04, plinth, d / 2 - 0.06, 'black_metal', bevel=0.002))
    fh = h - y0 - 2 * gap
    tot = sum(rows)
    yb = y0 + gap
    for ri, rh in enumerate(rows):
        hh = fh * rh / tot
        for ci in range(cols):
            fw = (w - 2 * gap) / cols
            xa = -w / 2 + gap + ci * fw
            p.append(bx(name + '_f', xa + gap / 2, yb + gap / 2, d / 2 - 0.02, xa + fw - gap / 2, yb + hh - gap / 2, d / 2, fronts, bevel=0.002, segs=1))
            if shaker:
                for r in shaker_frame(xa + gap / 2, xa + fw - gap / 2, yb + gap / 2, yb + hh - gap / 2):
                    p.append(bx(name + '_sf', r[0], r[2], d / 2, r[1], r[3], d / 2 + 0.006, fronts, bevel=0.0015, segs=1))
            if pulls:
                pw = min(0.16, fw * 0.4)
                py = yb + hh - 0.05 if hh > 0.3 else yb + hh / 2
                p.append(bx(name + '_pull', xa + fw / 2 - pw / 2, py - 0.006, d / 2, xa + fw / 2 + pw / 2, py + 0.006, d / 2 + 0.018, pulls, bevel=0.004, segs=2))
        yb += hh
    if legs_h:
        for sx in (-1, 1):
            for sz in (-1, 1):
                p.append(cy(name + '_leg', sx * (w / 2 - 0.05), legs_h / 2, sz * (d / 2 - 0.06), 0.013, legs_h, leg_mat, segs=10))
    return U.join(p, name)


# ------------------------------------------------------------------ beds

def bed(name, w=1.93, l=2.03, frame='fabric_head', bedding='fabric_linen', throw='fabric_throw'):
    """King bed, headboard at -z, foot toward +z, centred at the origin."""
    p = []
    fh = 0.3
    p.append(soft(name + '_frame', 0, 0.17, 0.02, w / 2 + 0.06, 0.15, l / 2 + 0.06, 0.05, frame, zone='tmp', cuts=6))
    p.append(soft(name + '_head', 0, 0.62, -l / 2 - 0.02, w / 2 + 0.08, 0.42, 0.07, 0.06, frame, zone='tmp', cuts=10, puff=0.01))
    # mattress + duvet
    p.append(soft(name + '_matt', 0, fh + 0.13, 0.03, w / 2, 0.13, l / 2 - 0.02, 0.06, 'fabric_linen', zone='tmp', cuts=8))
    p.append(soft(name + '_duvet', 0, fh + 0.17, 0.2, w / 2 + 0.05, 0.12, l / 2 - 0.13, 0.08, bedding, zone='tmp', cuts=14, puff=0.035))
    # folded-back top edge of the duvet
    p.append(soft(name + '_fold', 0, fh + 0.31, -l / 2 + 0.62, w / 2 + 0.04, 0.035, 0.16, 0.035, bedding, zone='tmp', cuts=10, puff=0.02))
    # pillows: two sleeping + two euro
    for s in (-1, 1):
        p.append(soft(name + '_eu', s * w / 4, fh + 0.42, -l / 2 + 0.1, 0.32, 0.3, 0.07, 0.06, 'fabric_linen', zone='tmp', cuts=10, puff=0.03, pinch=0.4, rot=0))
        p.append(soft(name + '_pil', s * w / 4, fh + 0.33, -l / 2 + 0.3, 0.37, 0.07, 0.24, 0.06, bedding, zone='tmp', cuts=10, puff=0.04, pinch=0.5))
    # throw across the foot, hanging over both sides
    p.append(soft(name + '_throw', 0, fh + 0.31, l / 2 - 0.35, w / 2 + 0.09, 0.025, 0.25, 0.024, throw, zone='tmp', cuts=10, puff=0.01))
    for s in (-1, 1):
        p.append(soft(name + '_throwside', s * (w / 2 + 0.085), fh + 0.12, l / 2 - 0.35, 0.02, 0.19, 0.25, 0.018, throw, zone='tmp', cuts=6))
    return U.join(p, name)


# ------------------------------------------------------------------ textiles

def rug(name, x0, z0, x1, z1, mat='rug_wool', t=0.012, y=0.0):
    ob = U.box(name, x0, y, z0, x1, y + t, z1, mat, zone=zone_at((x0 + x1) / 2, (z0 + z1) / 2), bevel=0.005, segs=2, role='rug')
    return ob


def curtain_panel(name, s0, s1, top, bottom, wall_n, wall_c, along='x', mat='fabric_linen', amp=0.032, period=0.11, t=0.004):
    """Pleated curtain panel between s0..s1 along the wall direction, hanging from top to bottom.
    wall_n: plan offset of the curtain centre plane from the wall line (signed), wall_c: wall line coordinate."""
    n = max(8, int((s1 - s0) / period * 8))
    bm = bmesh.new()
    rows = [bottom, bottom + 0.05, top - 0.1, top]
    grid = []
    for k, y in enumerate(rows):
        ring = []
        for i in range(n + 1):
            s = s0 + (s1 - s0) * i / n
            ph = (s - s0) / period * 2 * math.pi
            off = amp * math.sin(ph) * (0.85 if k == 0 else 1.0)
            ring.append((s, off))
        grid.append((y, ring))
    # two skins
    verts = {}
    for side, so in ((0, -t / 2), (1, t / 2)):
        for k, (y, ring) in enumerate(grid):
            for i, (s, off) in enumerate(ring):
                nn = wall_c + wall_n + off + so
                p = (s, y, nn) if along == 'x' else (nn, y, s)
                verts[(side, k, i)] = bm.verts.new(U.B(*p))
    for side in (0, 1):
        for k in range(len(rows) - 1):
            for i in range(n):
                q = [verts[(side, k, i)], verts[(side, k, i + 1)], verts[(side, k + 1, i + 1)], verts[(side, k + 1, i)]]
                if side == 1:
                    q.reverse()
                f = bm.faces.new(q)
                f.smooth = True
    # close edges
    for k in range(len(rows) - 1):
        for i in (0, n):
            f = bm.faces.new([verts[(0, k, i)], verts[(0, k + 1, i)], verts[(1, k + 1, i)], verts[(1, k, i)]])
    for i in range(n):
        bm.faces.new([verts[(0, 0, i)], verts[(1, 0, i)], verts[(1, 0, i + 1)], verts[(0, 0, i + 1)]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    cxm = (s0 + s1) / 2
    zx = (cxm, wall_c + wall_n) if along == 'x' else (wall_c + wall_n, cxm)
    ob = U.finish(name, bm, mat, zone_at(*zx), role='curtain')
    ob['smooth'] = 1
    return ob


def curtains(name, w_axis, wall_c, inner_sign, s0, s1, top, mat='fabric_linen', stack=0.34, rod='brass', drop_to=0.012, ext=0.18):
    """Rod plus two stacked-open panels either side of a window span s0..s1 on a wall line.
    w_axis 'x' if the wall runs along x. inner_sign: +1 if the room is on the +n side."""
    out = []
    off = inner_sign * (0.125 + 0.09)
    a, b = s0 - ext, s1 + ext
    out.append(curtain_panel(name + '_l', a, a + stack, top - 0.03, drop_to, off, wall_c, w_axis, mat))
    out.append(curtain_panel(name + '_r', b - stack, b, top - 0.03, drop_to, off, wall_c, w_axis, mat))
    # rod with finials and brackets
    rod_n = wall_c + inner_sign * (0.125 + 0.09)
    if w_axis == 'x':
        pts = [(a - 0.06, top, rod_n), (b + 0.06, top, rod_n)]
        br = [(a + 0.05, rod_n), (b - 0.05, rod_n)]
    else:
        pts = [(rod_n, top, a - 0.06), (rod_n, top, b + 0.06)]
        br = [(rod_n, a + 0.05), (rod_n, b - 0.05)]
    out.append(U.tube(name + '_rod', pts, 0.012, rod, zone=zone_at(pts[0][0], pts[0][2])))
    for (px, pz) in br:
        wall_pt = (px, pz)
        if w_axis == 'x':
            q = [(px, top, pz), (px, top + 0.02, wall_c + inner_sign * 0.125)]
        else:
            q = [(px, top, pz), (wall_c + inner_sign * 0.125, top + 0.02, pz)]
        out.append(U.tube(name + '_br', q, 0.007, rod, zone=zone_at(px, pz)))
    for p in pts:
        out.append(U.cyl(name + '_fin', p[0], p[1], p[2], 0.02, 0.04, rod, zone=zone_at(p[0], p[2]),
                         axis='x' if w_axis == 'x' else 'z', segs=16, bevel=0.006))
    return out


# ------------------------------------------------------------------ lighting fixtures

def pleated_shade_bm(r_top, r_bot, h, pleats=28, depth=0.012, segs=None):
    segs = segs or pleats * 4
    bm = bmesh.new()
    rings = []
    for (r, y) in ((r_bot, 0.0), (r_top, h)):
        ring = []
        for i in range(segs):
            a = 2 * math.pi * i / segs
            rr = r + depth * abs(math.sin(a * pleats / 2))
            ring.append(bm.verts.new(Vector((rr * math.cos(a), rr * math.sin(a), y))))
        rings.append(ring)
    # inner skin (slightly smaller) for thickness
    inner = []
    for (r, y) in ((r_bot - 0.004, 0.0), (r_top - 0.004, h)):
        ring = []
        for i in range(segs):
            a = 2 * math.pi * i / segs
            rr = r + depth * abs(math.sin(a * pleats / 2))
            ring.append(bm.verts.new(Vector((rr * math.cos(a), rr * math.sin(a), y))))
        inner.append(ring)
    for i in range(segs):
        j = (i + 1) % segs
        bm.faces.new([rings[0][i], rings[0][j], rings[1][j], rings[1][i]])
        bm.faces.new([inner[0][j], inner[0][i], inner[1][i], inner[1][j]])
        bm.faces.new([rings[1][i], rings[1][j], inner[1][j], inner[1][i]])
        bm.faces.new([rings[0][j], rings[0][i], inner[0][i], inner[0][j]])
    bm.normal_update()
    return bm


def table_lamp(name, base='ceramic_matte', shade='lampshade', h=0.58):
    p = []
    prof = [(0.0, 0.0), (0.07, 0.0), (0.085, 0.02), (0.11, 0.1), (0.115, 0.17), (0.1, 0.25), (0.06, 0.31), (0.03, 0.33), (0.0, 0.33)]
    p.append(U.lathe(name + '_base', prof, 0, 0, 0, base, zone='tmp', segs=40))
    p.append(U.cyl(name + '_stem', 0, 0.36, 0, 0.008, 0.07, 'brass', zone='tmp', segs=12))
    bm = pleated_shade_bm(0.11, 0.19, 0.24)
    bmesh.ops.translate(bm, verts=bm.verts, vec=Vector((0, 0, 0.36)))
    for f in bm.faces:
        f.smooth = True
    sh = U.finish(name + '_shade', bm, shade, 'tmp', role='shade')
    p.append(sh)
    p.append(U.cyl(name + '_bulb', 0, 0.43, 0, 0.03, 0.06, 'bulb', zone='tmp', segs=16))
    return U.join(p, name)


def floor_lamp_globe(name, h=1.55):
    p = [U.cyl(name + '_foot', 0, 0.012, 0, 0.15, 0.024, 'brass', zone='tmp', segs=40, bevel=0.006),
         U.cyl(name + '_pole', 0, h / 2, 0, 0.009, h, 'brass', zone='tmp', segs=12)]
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=16, radius=0.15)
    bmesh.ops.translate(bm, verts=bm.verts, vec=Vector((0, 0, h + 0.13)))
    for f in bm.faces:
        f.smooth = True
    p.append(U.finish(name + '_globe', bm, 'opal', 'tmp', role='shade'))
    return U.join(p, name)


def pendant_globe(name, x, z, bottom_y, r=0.15, ceiling=2.75, mat='opal'):
    zone = zone_at(x, z)
    p = [U.cyl(name + '_canopy', x, ceiling - 0.01, z, 0.06, 0.02, 'brass', zone=zone, segs=32, bevel=0.004),
         U.cyl(name + '_rod', x, (ceiling + bottom_y + 2 * r) / 2, z, 0.005, ceiling - bottom_y - 2 * r, 'brass', zone=zone, segs=8),
         U.cyl(name + '_cap', x, bottom_y + 2 * r + 0.01, z, 0.04, 0.035, 'brass', zone=zone, segs=24, r2=0.025)]
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=40, v_segments=20, radius=r)
    bmesh.ops.translate(bm, verts=bm.verts, vec=U.B(x, bottom_y + r, z))
    for f in bm.faces:
        f.smooth = True
    p.append(U.finish(name + '_globe', bm, 'opal', zone, role='shade'))
    return U.join(p, name)


def drum_pendant(name, x, z, bottom_y, r=0.3, h=0.26, ceiling=2.75):
    zone = zone_at(x, z)
    p = [U.cyl(name + '_canopy', x, ceiling - 0.01, z, 0.06, 0.02, 'brass', zone=zone, segs=32, bevel=0.004),
         U.cyl(name + '_rod', x, (ceiling + bottom_y + h) / 2, z, 0.004, ceiling - bottom_y - h, 'black_metal', zone=zone, segs=8)]
    bm = pleated_shade_bm(r, r, h, pleats=60, depth=0.008)
    bmesh.ops.translate(bm, verts=bm.verts, vec=U.B(x, bottom_y, z))
    for f in bm.faces:
        f.smooth = True
    p.append(U.finish(name + '_shade', bm, 'lampshade', zone, role='shade'))
    p.append(U.cyl(name + '_diff', x, bottom_y + 0.02, z, r - 0.01, 0.004, 'opal', zone=zone, segs=48))
    return U.join(p, name)


def downlight(name, x, z, ceiling=2.75, r=0.05):
    zone = zone_at(x, z)
    p = [U.cyl(name + '_trim', x, ceiling - 0.002, z, r + 0.012, 0.004, 'trim', zone=zone, segs=32),
         U.cyl(name + '_lens', x, ceiling - 0.0045, z, r - 0.006, 0.002, 'downlight', zone=zone, segs=32)]
    return U.join(p, name)


def flush_mount(name, x, z, ceiling=2.75, r=0.19):
    zone = zone_at(x, z)
    p = [U.cyl(name + '_plate', x, ceiling - 0.012, z, r * 0.55, 0.024, 'brass', zone=zone, segs=40, bevel=0.004)]
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=40, v_segments=12, radius=r)
    for v in bm.verts:
        v.co.z = min(v.co.z, 0.0) * 0.5
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.translate(bm, verts=bm.verts, vec=U.B(x, ceiling - 0.02, z))
    for f in bm.faces:
        f.smooth = True
    p.append(U.finish(name + '_dome', bm, 'opal', zone, role='shade'))
    return U.join(p, name)


def sconce(name, x, y, z, nx, nz):
    """Wall sconce: brass back plate, short arm, opal globe."""
    zone = zone_at(x + nx * 0.2, z + nz * 0.2)
    p = [U.cyl(name + '_plate', x + nx * 0.006, y, z + nz * 0.006, 0.045, 0.012, 'brass', zone=zone, segs=24,
               axis='x' if abs(nx) > 0.5 else 'z', bevel=0.003)]
    end = (x + nx * 0.12, y + 0.02, z + nz * 0.12)
    p.append(U.tube(name + '_arm', [(x + nx * 0.01, y, z + nz * 0.01), end], 0.007, 'brass', zone=zone))
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=28, v_segments=14, radius=0.075)
    bmesh.ops.translate(bm, verts=bm.verts, vec=U.B(end[0], end[1] + 0.07, end[2]))
    for f in bm.faces:
        f.smooth = True
    p.append(U.finish(name + '_globe', bm, 'opal', zone, role='shade'))
    return U.join(p, name)


# ------------------------------------------------------------------ decor

BOOK_MATS = ['books_a', 'books_b', 'books_c', 'books_d', 'books_e', 'books_e', 'books_c']


def books(name, x0, x1, y, z, depth=0.22, axis='x', facing=1, lean_end=True, hmin=0.18, hmax=0.27):
    """A row of books standing on a shelf between x0..x1 (along axis) at height y; spines face `facing`."""
    specs = []
    mats = BOOK_MATS
    s = x0
    while s < x1 - 0.02:
        t = RNG.uniform(0.018, 0.045)
        if s + t > x1:
            break
        h = RNG.uniform(hmin, hmax)
        d = depth * RNG.uniform(0.75, 1.0)
        mi = RNG.randrange(len(mats))
        if axis == 'x':
            specs.append((s, y, z - d / 2, s + t - 0.001, y + h, z + d / 2, mi))
        else:
            specs.append((z - d / 2, y, s, z + d / 2, y + h, s + t - 0.001, mi))
        s += t
        if RNG.random() < 0.08:
            s += RNG.uniform(0.02, 0.06)
    zone = zone_at((x0 + x1) / 2, z) if axis == 'x' else zone_at(z, (x0 + x1) / 2)
    return U.boxes(name, specs, mats, zone=zone, bevel=0.002, segs=1)


def book_stack(name, x, y, z, n=3, rot=0.0):
    p = []
    yy = y
    for i in range(n):
        w = RNG.uniform(0.17, 0.25)
        d = RNG.uniform(0.22, 0.3)
        t = RNG.uniform(0.02, 0.04)
        b = U.box(name + '_%d' % i, -d / 2, yy, -w / 2, d / 2, yy + t, w / 2, RNG.choice(BOOK_MATS), zone='tmp', bevel=0.002, segs=1)
        U.rotate_y(b, rot + RNG.uniform(-8, 8), 0, 0)
        p.append(b)
        yy += t
    return place(U.join(p, name), x, z)


def frame_art(name, x, y, z, w, h, nx, nz, art_mat, frame_mat='oak', depth=0.03, mat_border=0.05):
    """Framed print hanging on a wall. (nx, nz) is the wall normal pointing into the room;
    (x, z) is on the wall surface, y the centre height."""
    zone = zone_at(x + nx * 0.2, z + nz * 0.2)
    tx, tz = -nz, nx  # along-wall direction
    fw = 0.022
    specs = []

    def rect(a0, a1, y0, y1, d0, d1, mi):
        pts = [(x + tx * a + nx * d, z + tz * a + nz * d) for a in (a0, a1) for d in (d0, d1)]
        xs = [p[0] for p in pts]
        zs = [p[1] for p in pts]
        specs.append((min(xs), y0, min(zs), max(xs), y1, max(zs), mi))
    hw, hh = w / 2, h / 2
    rect(-hw, hw, y + hh - fw, y + hh, 0.002, depth, 0)
    rect(-hw, hw, y - hh, y - hh + fw, 0.002, depth, 0)
    rect(-hw, -hw + fw, y - hh + fw, y + hh - fw, 0.002, depth, 0)
    rect(hw - fw, hw, y - hh + fw, y + hh - fw, 0.002, depth, 0)
    rect(-hw + fw, hw - fw, y - hh + fw, y + hh - fw, 0.004, depth - 0.012, 1)  # mat board
    out = [U.boxes(name + '_frame', specs, [frame_mat, 'paper'], zone=zone, bevel=0.002, segs=1)]
    # the print, slightly proud of the mat
    b = mat_border
    a0, a1 = -hw + fw + b, hw - fw - b
    y0, y1 = y - hh + fw + b, y + hh - fw - b
    bm = bmesh.new()
    d = depth - 0.0115
    corners = [(a0, y0), (a1, y0), (a1, y1), (a0, y1)]
    vs = [bm.verts.new(U.B(x + tx * a + nx * d, yy, z + tz * a + nz * d)) for (a, yy) in corners]
    f = bm.faces.new(vs)
    bm.normal_update()
    if Vector((f.normal.x, f.normal.z, -f.normal.y)).dot(Vector((nx, 0, nz))) < 0:
        f.normal_flip()
    uv = bm.loops.layers.uv.new('UVMap')
    for l, (u, v) in zip(f.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
        l[uv].uv = (u, v)
    ob = U.finish(name + '_print', bm, art_mat, zone, uvmode='keep', role='art')
    out.append(ob)
    return out


def shelf_items(name, x0, x1, y, z, depth, axis='x'):
    """Books plus the odd vase on one shelf."""
    out = []
    mid = x0 + (x1 - x0) * RNG.uniform(0.45, 0.7)
    out.append(books(name + '_b', x0 + 0.02, mid, y, z, depth=depth * 0.8, axis=axis))
    vx = (mid + x1) / 2
    if axis == 'x':
        out.append(U.lathe(name + '_v', [(0.0, 0.0), (0.05, 0.0), (0.06, 0.04), (0.05, 0.12), (0.03, 0.16), (0.032, 0.19), (0.0, 0.19)],
                           vx, y, z, RNG.choice(['ceramic_matte', 'ceramic_dark']), zone=zone_at(vx, z), segs=32))
    return out

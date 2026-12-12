"""Site: lawn, driveway, walks, porch, patio, street, fence, planting and exterior lights.

Ground inside NEAR is baked with the house's exterior atlas; ground beyond it is drawn unbaked
(role ground_far) and lit only by the real-time sun and sky in the web app."""
import math
import random

import bpy
import bmesh
from mathutils import Vector, Matrix

from . import util as U
from . import furniture as F
from . import ph as P
from .interior import lamp

RNG = random.Random(77)
NEAR = (-6.0, -10.0, 32.5, 24.0)     # x0, z0, x1, z1
FAR = 160.0
LAWN_Y = -0.15
STREET_Y = -0.3
SIDEWALK = (16.4, 17.85)             # z range
CURB_Z = 18.0
DRIVE_X = (0.6, 6.4)


def _inside_house(x, z):
    return (0.0 <= x <= 26.2 and 3.0 <= z <= 10.4) or (7.0 <= x <= 26.2 and 0.0 <= z <= 3.0)


def lawn_near(holes):
    """Lawn as a grid of cells inside NEAR, skipping cells covered by the house or by paving."""
    x0, z0, x1, z1 = NEAR
    step = 0.5
    bm = bmesh.new()
    verts = {}

    def v(i, k):
        key = (i, k)
        if key not in verts:
            verts[key] = bm.verts.new(U.B(x0 + i * step, LAWN_Y, z0 + k * step))
        return verts[key]
    ni = int(round((x1 - x0) / step))
    nk = int(round((CURB_Z - z0) / step))
    for i in range(ni):
        for k in range(nk):
            cx, cz = x0 + (i + 0.5) * step, z0 + (k + 0.5) * step
            corners = [(x0 + (i + a) * step, z0 + (k + b) * step) for a in (0.02, 0.98) for b in (0.02, 0.98)]
            if all(_inside_house(px, pz) for (px, pz) in corners):
                continue
            if any(all(h[0] <= px <= h[2] and h[1] <= pz <= h[3] for (px, pz) in corners) for h in holes):
                continue
            f = bm.faces.new([v(i, k), v(i, k + 1), v(i + 1, k + 1), v(i + 1, k)])
    bm.normal_update()
    for f in bm.faces:
        if f.normal.z < 0:
            f.normal_flip()
    return U.finish('lawn', bm, 'grass', 'exterior')


def flat(name, x0, z0, x1, z1, y, mat, zone='exterior', **props):
    ob = U.plane(name, x0, z0, x1, z1, y, mat, zone=zone, **props)
    return ob


def far_ground():
    """Unbaked ground beyond NEAR: lawn ring plus the street and sidewalk running off both ways."""
    x0, z0, x1, z1 = NEAR
    out = []
    # lawn ring (north part split around the street band)
    out.append(flat('far_lawn_s', -FAR, -FAR, FAR + 26, z0, LAWN_Y, 'grass', zone='', role='ground_far'))
    out.append(flat('far_lawn_w', -FAR, z0, x0, SIDEWALK[0], LAWN_Y, 'grass', zone='', role='ground_far'))
    out.append(flat('far_lawn_e', x1, z0, FAR + 26, SIDEWALK[0], LAWN_Y, 'grass', zone='', role='ground_far'))
    out.append(flat('far_lawn_n', -FAR, 28.0, FAR + 26, FAR, LAWN_Y, 'grass', zone='', role='ground_far'))
    for (a, b) in ((-FAR, x0), (x1, FAR + 26)):
        out.append(flat('far_walk', a, SIDEWALK[0], b, SIDEWALK[1], -0.12, 'concrete_ext', zone='', role='ground_far'))
        out.append(flat('far_street', a, CURB_Z, b, 26.0, STREET_Y, 'asphalt', zone='', role='ground_far'))
        out.append(U.box('far_curb', a, STREET_Y - 0.02, SIDEWALK[1], b, -0.12, CURB_Z, 'concrete_ext', zone='', role='ground_far'))
    # far side of the street: sidewalk and lawn
    out.append(flat('far_walk_n', -FAR, 26.15, FAR + 26, 27.6, -0.12, 'concrete_ext', zone='', role='ground_far'))
    out.append(U.box('far_curb_n', -FAR, STREET_Y - 0.02, 26.0, FAR + 26, -0.12, 26.15, 'concrete_ext', zone='', role='ground_far'))
    out.append(flat('far_lawn_n2', -FAR, 27.6, FAR + 26, 28.0, LAWN_Y, 'grass', zone='', role='ground_far'))
    out.append(flat('near_street', x0, CURB_Z, x1, 26.0, STREET_Y, 'asphalt', zone='', role='ground_far'))
    return out


def driveway():
    """Sloped slab from the garage to the street, crossing the sidewalk."""
    a, b = DRIVE_X
    prof = [(10.4, -0.03), (16.4, -0.12), (17.85, -0.14), (18.15, STREET_Y + 0.005)]
    bm = bmesh.new()
    rows = []
    for (z, y) in prof:
        flare = 0.35 if z > 17.0 else 0.0
        rows.append([bm.verts.new(U.B(a - flare, y, z)), bm.verts.new(U.B(b + flare, y, z))])
    for k in range(len(rows) - 1):
        bm.faces.new([rows[k][0], rows[k + 1][0], rows[k + 1][1], rows[k][1]])
    # thin skirt down to the lawn so the slab edge reads
    for k in range(len(rows) - 1):
        for side in (0, 1):
            p0, p1 = rows[k][side], rows[k + 1][side]
            q0 = bm.verts.new(p0.co + Vector((0, 0, -0.12)))
            q1 = bm.verts.new(p1.co + Vector((0, 0, -0.12)))
            bm.faces.new([p0, p1, q1, q0] if side == 0 else [p1, p0, q0, q1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    for f in bm.faces:
        if abs(f.normal.z) > 0.5 and f.normal.z < 0:
            f.normal_flip()
    ob = U.finish('driveway', bm, 'concrete_ext', 'exterior')
    # control joints
    joints = []
    for z in (12.4, 14.4):
        joints.append((a, -0.03 - 0.09 * (z - 10.4) / 6.0 + 0.0005, z - 0.006, b, -0.03 - 0.09 * (z - 10.4) / 6.0 + 0.0015, z + 0.006))
    jo = U.boxes('drive_joints', joints, ['asphalt'], zone='exterior')
    return [ob, jo]


def shrub(name, x, z, r, y=LAWN_Y):
    """Clipped shrub: a core and a ring of smaller lumps, each roughened at two scales (the lumps of
    the clipped outline and the clumps of leaves on them); the leaf texture does the rest."""
    from mathutils import noise
    parts = []
    n = RNG.randint(5, 7)
    for k in range(n):
        if k == 0:
            rr = r * RNG.uniform(0.7, 0.8)
            ox = oz = 0.0
            oy = rr * 0.75
        else:
            a = 2 * math.pi * k / (n - 1) + RNG.uniform(-0.4, 0.4)
            d = r * RNG.uniform(0.35, 0.55)
            rr = r * RNG.uniform(0.42, 0.58)
            ox, oz = math.cos(a) * d, math.sin(a) * d
            oy = rr * RNG.uniform(0.6, 1.25)
        seed = Vector((RNG.uniform(0, 50), RNG.uniform(0, 50), RNG.uniform(0, 50)))
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=3, radius=rr)
        for vv in bm.verts:
            nr = vv.co.normalized()
            lump = noise.noise(nr * 2.2 + seed) * 0.16
            clump = noise.noise(nr * 7.0 - seed) * 0.06
            vv.co += nr * rr * (lump + clump)
            vv.co.z *= 0.82
        bmesh.ops.translate(bm, verts=bm.verts, vec=U.B(x + ox, y + oy, z + oz))
        for f in bm.faces:
            f.smooth = True
        parts.append(U.finish(name + '_%d' % k, bm, 'plant_leaf', 'tmp'))
    ob = U.join(parts, name)
    ob['zone'] = 'exterior'
    ob['smooth'] = 1
    ob['role'] = 'plant'
    return ob


def fence_run(name, a, b, along, c, h=1.8, slat=0.14, gap=0.02, post_every=2.4):
    """Horizontal cedar slat fence from a to b along an axis at cross coordinate c."""
    specs = []
    y = LAWN_Y + 0.05
    while y + slat <= h:
        if along == 'x':
            specs.append((a, y, c - 0.01, b, y + slat, c + 0.01, 0))
        else:
            specs.append((c - 0.01, y, a, c + 0.01, y + slat, b, 0))
        y += slat + gap
    n = max(1, int(round((b - a) / post_every)))
    for i in range(n + 1):
        s = a + (b - a) * i / n
        if along == 'x':
            specs.append((s - 0.045, LAWN_Y, c - 0.1, s + 0.045, y, c - 0.01, 1))
        else:
            specs.append((c + 0.01, LAWN_Y, s - 0.045, c + 0.1, y, s + 0.045, 1))
    return U.boxes(name, specs, ['cedar', 'black_metal'], zone='exterior', bevel=0.003, segs=1)


def outdoor_lounger(name, x, z, rot):
    parts = []
    parts.append(U.box(name + '_frame', -0.33, 0.25, -0.95, 0.33, 0.3, 0.6, 'cedar', zone='tmp', bevel=0.01))
    for (lx, lz) in ((-0.3, -0.9), (0.3, -0.9), (-0.3, 0.55), (0.3, 0.55)):
        parts.append(U.box(name + '_leg', lx - 0.03, LAWN_Y + 0.1, lz - 0.03, lx + 0.03, 0.25, lz + 0.03, 'cedar', zone='tmp', bevel=0.005))
    parts.append(F.soft(name + '_pad', 0, 0.33, -0.37, 0.31, 0.035, 0.57, 0.03, 'fabric_linen', zone='tmp', cuts=8, puff=0.01))
    back = F.soft(name + '_back', 0, 0.0, 0.0, 0.31, 0.035, 0.36, 0.03, 'fabric_linen', zone='tmp', cuts=8, puff=0.01)
    back.data.transform(Matrix.Translation(U.B(0, 0.6, 0.43)) @ Matrix.Rotation(math.radians(-50), 4, 'X'))
    parts.append(back)
    ob = U.join(parts, name)
    F.place(ob, x, z, rot)
    ob['zone'] = 'exterior'
    return ob


def build_all():
    out = []
    # paving first: these rectangles are cut out of the near lawn
    porch = (12.4, 10.525, 15.8, 11.7)
    walk = (13.55, 11.7, 14.65, SIDEWALK[0])
    patio = (15.6, -3.8, 21.6, 0.0)
    beds = [(15.8, 10.525, 26.2, 11.5), (6.9, 10.525, 12.4, 11.3)]
    drive = (DRIVE_X[0], 10.4, DRIVE_X[1], CURB_Z)
    holes = [porch, walk, patio, drive] + beds + [(NEAR[0], SIDEWALK[0], NEAR[2], CURB_Z)]
    out.append(lawn_near(holes))
    out += far_ground()
    out += driveway()
    # sidewalk and curb inside NEAR, split around the driveway
    for (a, b) in ((NEAR[0], DRIVE_X[0] - 0.35), (DRIVE_X[1] + 0.35, NEAR[2])):
        out.append(U.box('sidewalk', a, LAWN_Y - 0.05, SIDEWALK[0], b, -0.12, SIDEWALK[1], 'concrete_ext', zone='exterior', bevel=0.004))
        out.append(U.box('curb', a, STREET_Y - 0.02, SIDEWALK[1], b, -0.12, CURB_Z, 'concrete_ext', zone='exterior', bevel=0.01))
        # sidewalk joints every 1.5 m
        j = []
        s = a + 1.5
        while s < b - 0.2:
            j.append((s - 0.005, -0.12, SIDEWALK[0], s + 0.005, -0.1195, SIDEWALK[1]))
            s += 1.5
        if j:
            out.append(U.boxes('walk_joints', j, ['asphalt'], zone='exterior'))
    out.append(U.box('porch', porch[0], LAWN_Y - 0.05, porch[1], porch[2], -0.02, porch[3], 'concrete_ext', zone='exterior', bevel=0.01))
    # front walk in large pavers
    pv = []
    z = walk[1] + 0.02
    while z < walk[3] - 0.1:
        pv.append((walk[0], LAWN_Y - 0.03, z, walk[2], -0.09, min(z + 0.58, walk[3]), 0))
        z += 0.62
    out.append(U.boxes('front_walk', pv, ['pavers'], zone='exterior', bevel=0.006, segs=2))
    # back patio
    pv = []
    for i in range(10):
        for k in range(6):
            x0 = patio[0] + i * 0.6
            z0 = patio[1] + k * 0.6 + (0.3 if i % 2 else 0.0)
            z1 = min(z0 + 0.585, patio[3])
            if z0 >= patio[3] - 0.05:
                continue
            pv.append((x0 + 0.008, LAWN_Y - 0.03, max(z0, patio[1]) + 0.008, x0 + 0.592, -0.05, z1 - 0.008))
    out.append(U.boxes('patio', pv, ['pavers'], zone='exterior', bevel=0.005, segs=1))
    out.append(outdoor_lounger('lounger1', 17.2, -2.3, -10))
    out.append(outdoor_lounger('lounger2', 18.45, -2.4, 12))
    st = F.table('patio_table', 0.45, 0.45, 0.42, top='cedar', legs='cedar', top_t=0.03, leg=0.04, inset=0.04)
    F.place(st, 17.8, -2.0, y=-0.05)
    st['zone'] = 'exterior'
    out.append(st)
    # planting beds with mulch and shrubs
    for k, (x0, z0, x1, z1) in enumerate(beds):
        out.append(U.box('bed%d' % k, x0, LAWN_Y - 0.05, z0, x1, LAWN_Y + 0.03, z1, 'soil', zone='exterior', bevel=0.01))
        x = x0 + 0.5
        while x < x1 - 0.4:
            if not (12.3 < x < 15.9):
                out.append(shrub('shrub', x, (z0 + z1) / 2 + RNG.uniform(-0.1, 0.1), RNG.uniform(0.35, 0.5), y=LAWN_Y + 0.03))
            x += RNG.uniform(0.9, 1.3)
    # backyard fence
    out.append(fence_run('fence_s', -0.5, 26.6, 'x', -9.0))
    out.append(fence_run('fence_w', -9.0, 3.1, 'z', -0.5))
    out.append(fence_run('fence_e', -9.0, 0.6, 'z', 26.6))
    out.append(fence_run('fence_ret', 26.33, 26.6, 'x', 0.6, post_every=10))
    # planters by the front door
    for x in (12.75, 15.45):
        out.append(U.cyl('planter', x, LAWN_Y + 0.05 + 0.2, 11.1, 0.24, 0.42, 'concrete_ext', zone='exterior', segs=32, r2=0.2, bevel=0.01))
        out.append(P.load('potted_plant_02', x, 11.1, y=0.27, height=0.75, role='plant', zone='exterior'))
    # hose reel on the kitchen's outside wall
    out.append(P.load('garden_hose_wall_mounted_01', 6.75, 1.4, rot=-90, y=0.45, zone='exterior'))
    # mailbox at the curb
    out.append(U.box('mail_post', 11.9, -0.12, 17.45, 11.98, 1.05, 17.53, 'cedar', zone='exterior', bevel=0.004))
    out.append(U.box('mailbox', 11.82, 1.05, 17.3, 12.06, 1.26, 17.75, 'black_metal', zone='exterior', bevel=0.02))
    # porch and garage lights
    for (x, y) in ((13.25, 1.95), (15.45, 1.95), (0.55, 2.3), (6.45, 2.3)):
        out.append(F.sconce('ext_sconce', x, y, 10.525, 0, 1))
        lamp('point', x, y + 0.09, 10.525 + 0.12, 12, r=0.05)
    out.append(U.box('house_number', 15.75, 1.55, 10.525, 15.98, 1.62, 10.535, 'brass', zone='exterior'))
    return out

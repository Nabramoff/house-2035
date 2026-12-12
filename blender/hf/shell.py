"""House shell from plan/house.json: walls with openings, floors, ceilings, baseboards,
windows, doors, foundation and roof."""
import math
import bpy
import bmesh
from mathutils import Vector

from . import util as U
from . import mats

PLAN = None
ROOMS = []
H = 2.75
COLLIDE = []  # plan boxes [x0, z0, x1, z1] the walker cannot enter


def init(plan):
    global PLAN, ROOMS, H
    PLAN = plan
    ROOMS = plan['rooms']
    H = plan['ceiling']
    U.H = H


def room_at(x, z, eps=0.0):
    for r in ROOMS:
        x0, z0, x1, z1 = r['rect']
        if x0 - eps <= x <= x1 + eps and z0 - eps <= z <= z1 + eps:
            return r
    return None


def wall_info(w):
    (ax, az), (bx, bz) = w['a'], w['b']
    horiz = abs(az - bz) < 1e-6
    if horiz:
        return dict(horiz=True, c=az, s0=min(ax, bx), s1=max(ax, bx))
    return dict(horiz=False, c=ax, s0=min(az, bz), s1=max(az, bz))


def interior_sign(w):
    """+1 if the interior side of an exterior wall is at +normal (+z for x-walls, +x for z-walls)."""
    wi = wall_info(w)
    mid = (wi['s0'] + wi['s1']) / 2
    for sgn in (1, -1):
        off = sgn * (w['t'] / 2 + 0.2)
        x, z = (mid, wi['c'] + off) if wi['horiz'] else (wi['c'] + off, mid)
        if room_at(x, z):
            return sgn
    return 1


def local_to_plan(w, s, n):
    """Wall-local (s along the wall, n offset from the centerline) -> plan (x, z)."""
    wi = wall_info(w)
    return (s, wi['c'] + n) if wi['horiz'] else (wi['c'] + n, s)


def lbox(w, s0, s1, y0, y1, n0, n1):
    """Wall-local box -> Three box tuple."""
    x0, z0 = local_to_plan(w, s0, n0)
    x1, z1 = local_to_plan(w, s1, n1)
    return (min(x0, x1), y0, min(z0, z1), max(x0, x1), y1, max(z0, z1))


# ---------------------------------------------------------------- walls

def build_walls():
    COLLIDE.clear()
    walls = PLAN['walls']
    ops = {}
    for o in PLAN['openings']:
        ops.setdefault(o['wall'], []).append(o)
    bm = bmesh.new()
    for w in walls:
        t = w['t']
        wi = wall_info(w)
        s0, s1 = wi['s0'] - t / 2, wi['s1'] + t / 2
        pieces = []
        cur = s0
        for o in sorted(ops.get(w['id'], []), key=lambda o: o['from']):
            f, to = o['from'], o['to']
            if f > cur + 1e-6:
                pieces.append((cur, f, 0, H, -t / 2, t / 2))
            sill, head = o.get('sill', 0.0), o.get('head', H)
            if sill > 1e-6:
                pieces.append((f, to, 0, sill, -t / 2, t / 2))
            if head < H - 1e-6:
                pieces.append((f, to, head, H, -t / 2, t / 2))
            if o['type'] == 'niche':
                si = interior_sign(w)
                d = o['depth']
                if si > 0:
                    pieces.append((f, to, sill, head, -t / 2, t / 2 - d))
                else:
                    pieces.append((f, to, sill, head, -t / 2 + d, t / 2))
            cur = to
        if cur < s1 - 1e-6:
            pieces.append((cur, s1, 0, H, -t / 2, t / 2))
        for (p0, p1, y0, y1, n0, n1) in pieces:
            bx = lbox(w, p0, p1, y0, y1, n0, n1)
            U._bm_box(bm, *bx)
            if y0 < 0.3 and y1 > 0.4:
                COLLIDE.append([round(bx[0], 3), round(bx[2], 3), round(bx[3], 3), round(bx[5], 3)])
        for o in ops.get(w['id'], []):
            if o['type'] in ('frontdoor', 'slider', 'garage', 'closet') and o.get('sill', 0.0) < 0.3:
                bx = lbox(w, o['from'], o['to'], 0, 1, -t / 2, t / 2)
                COLLIDE.append([round(bx[0], 3), round(bx[2], 3), round(bx[3], 3), round(bx[5], 3)])
    bm.normal_update()
    ob = U.finish('walls_raw', bm, None, None, coll_name='tmp')
    empty = bpy.data.collections.get('empty_operand') or bpy.data.collections.new('empty_operand')
    mod = ob.modifiers.new('union', 'BOOLEAN')
    mod.operation = 'UNION'
    mod.solver = 'EXACT'
    mod.operand_type = 'COLLECTION'
    mod.collection = empty
    mod.use_self = True
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    bpy.data.objects.remove(ob)
    bm = bmesh.new()
    bm.from_mesh(me)
    bpy.data.meshes.remove(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(0.5), use_dissolve_boundaries=False,
                             verts=list(bm.verts), edges=list(bm.edges), delimit={'NORMAL'})
    bm.normal_update()

    labels = []
    wall_mats = ['plaster'] + sorted({r['wall'] for r in ROOMS if r.get('wall')})
    for f in bm.faces:
        c = U.T(f.calc_center_median())
        n = Vector((f.normal.x, f.normal.z, -f.normal.y))
        if n.y < -0.9 and c[1] < 0.01:
            labels.append('drop')
            continue
        if n.y > 0.9 and c[1] > H - 0.01:
            labels.append('caps')
            continue
        p = Vector(c) + n * 0.03
        r = room_at(p.x, p.z)
        labels.append(r['zone'] if r else 'exterior')
        f.material_index = wall_mats.index(r['wall']) if (r and r.get('wall')) else 0
    out = {}
    for lab in sorted(set(labels)):
        if lab == 'drop':
            continue
        b2 = bm.copy()
        b2.faces.ensure_lookup_table()
        kill = [b2.faces[i] for i, l in enumerate(labels) if l != lab]
        bmesh.ops.delete(b2, geom=kill, context='FACES')
        mat = {'caps': 'wallcap', 'exterior': 'siding'}.get(lab, wall_mats)
        if lab in ('caps', 'exterior'):
            for f in b2.faces:
                f.material_index = 0
        role = {'caps': 'caps', 'exterior': 'walls_ext'}.get(lab, 'walls')
        zone = None if lab == 'caps' else lab
        out[lab] = U.finish('walls_' + lab, b2, mat, zone, role=role)
    bm.free()
    return out


def wall_local(w, x, z):
    wi = wall_info(w)
    return (x, z - wi['c']) if wi['horiz'] else (z, x - wi['c'])


def solid_at(x, z, y=0.05):
    """True if plan point (x, z) at height y is inside a wall body (openings excluded)."""
    for w in PLAN['walls']:
        wi = wall_info(w)
        s, n = wall_local(w, x, z)
        t = w['t']
        if abs(n) > t / 2 + 1e-4 or s < wi['s0'] - t / 2 - 1e-4 or s > wi['s1'] + t / 2 + 1e-4:
            continue
        hole = False
        for o in PLAN['openings']:
            if o['wall'] != w['id']:
                continue
            if o['from'] - 1e-4 < s < o['to'] + 1e-4 and o.get('sill', 0.0) <= y < o.get('head', H):
                if o['type'] == 'niche' and abs(n) > t / 2 - o['depth'] - 1e-4:
                    continue
                hole = True
        if not hole:
            return True
    return False


def jamb_at(x, z):
    """Opening (sill at floor) whose jamb passes through plan point (x, z), else None."""
    walls = {w['id']: w for w in PLAN['walls']}
    for o in PLAN['openings']:
        if o.get('sill', 0.0) > 0.01 or o['type'] == 'niche':
            continue
        w = walls[o['wall']]
        s, n = wall_local(w, x, z)
        if abs(n) <= w['t'] / 2 + 0.003 and (abs(s - o['from']) < 0.003 or abs(s - o['to']) < 0.003):
            return o
    return None


def build_baseboards(wall_objs):
    th, ht, casing_w = 0.013, 0.09, 0.07
    objs = []
    for lab, ob in wall_objs.items():
        if lab in ('caps', 'exterior'):
            continue
        me = ob.data
        specs = []
        for poly in me.polygons:
            n = Vector((poly.normal.x, poly.normal.z, -poly.normal.y))
            if abs(n.y) > 0.2:
                continue
            n.y = 0
            n.normalize()
            pts = [Vector(U.T(me.vertices[i].co)) for i in poly.vertices]
            c = sum(pts, Vector()) / len(pts)
            if jamb_at(c.x - n.x * 0.01, c.z - n.z * 0.01) and min(abs(n.x), abs(n.z)) < 0.1:
                # face inside a door opening (its normal runs along the wall)
                wid = max(max(p.x for p in pts) - min(p.x for p in pts), max(p.z for p in pts) - min(p.z for p in pts))
                if wid < 0.3:
                    continue
            k = len(pts)
            for i in range(k):
                a, b = pts[i], pts[(i + 1) % k]
                if a.y > 0.002 or b.y > 0.002 or (b - a).length < 0.03:
                    continue
                mid = (a + b) / 2 + n * 0.05
                r = room_at(mid.x, mid.z)
                if r is None or r['id'] == 'garage':
                    continue
                d = (b - a).normalized()
                ends = []
                for (p, sgn) in ((a, -1), (b, 1)):
                    ahead_front = p + d * sgn * 0.006 + n * 0.006
                    if solid_at(ahead_front.x, ahead_front.z):
                        ends.append(th - 0.0004)        # inside corner: run into the neighbour
                    elif jamb_at(p.x, p.z):
                        o = jamb_at(p.x, p.z)
                        ends.append(-casing_w if o['type'] in ('door', 'opening', 'closet', 'frontdoor') else 0.0)
                    else:
                        ends.append(th)                 # outside corner: wrap
                a2 = a - d * ends[0]
                b2 = b + d * ends[1]
                if (b2 - a2).dot(d) < 0.02:
                    continue
                q = [a2, b2, a2 + n * th, b2 + n * th]
                specs.append((min(v.x for v in q), 0.0, min(v.z for v in q), max(v.x for v in q), ht, max(v.z for v in q)))
        if specs:
            objs.append(U.boxes('baseboard_' + lab, specs, ['trim'], zone=lab, bevel=0.002, segs=1, role='trim'))
    return objs


# ---------------------------------------------------------------- floors, ceilings

def build_floors_ceilings():
    floor_mat = {'oak': 'oak_floor', 'terracotta': 'terracotta', 'stone': 'stone_floor', 'concrete': 'concrete'}
    floors, ceilings = {}, {}
    for r in ROOMS:
        x0, z0, x1, z1 = r['rect']
        f = U.plane('floor_' + r['id'], x0, z0, x1, z1, 0.0, floor_mat[r['floor']], zone=r['zone'], role='floor')
        floors.setdefault(r['zone'], []).append(f)
        c = U.plane('ceiling_' + r['id'], x0, z0, x1, z1, H, 'ceiling', zone=r['zone'], down=True, role='ceiling')
        ceilings.setdefault(r['zone'], []).append(c)
    return floors, ceilings


# ---------------------------------------------------------------- openings

def build_openings():
    walls = {w['id']: w for w in PLAN['walls']}
    made = []
    for o in PLAN['openings']:
        w = walls[o['wall']]
        typ = o['type']
        if typ in ('window', 'slider'):
            made += window(w, o)
        elif typ in ('door', 'opening', 'closet'):
            made += interior_door(w, o)
        elif typ == 'frontdoor':
            made += front_door(w, o)
        elif typ in ('garage', 'hatch'):
            made += blocker(w, o)
    return made


def zone_of_side(w, o, sgn):
    s = (o['from'] + o['to']) / 2
    x, z = local_to_plan(w, s, sgn * (w['t'] / 2 + 0.15))
    r = room_at(x, z)
    return (r['zone'] if r else 'exterior'), r


def window(w, o):
    t = w['t']
    si = interior_sign(w)
    f, to, sill, head = o['from'], o['to'], o.get('sill', 0.0), o['head']
    fw = 0.05
    # n coordinate: exterior face at -si*t/2. Use a helper mapping depth d (0 = exterior face, + toward interior).
    def N(d):
        return si * (-t / 2 + d)
    zone, room = zone_of_side(w, o, si)
    specs = []
    def frame_box(s0, s1, y0, y1, d0, d1):
        n0, n1 = N(d0), N(d1)
        specs.append(lbox(w, s0, s1, y0, y1, min(n0, n1), max(n0, n1)))
    panes = o.get('panes', 1)
    glass = []
    if o['type'] == 'slider':
        # outer frame
        frame_box(f, to, sill, sill + 0.035, 0.03, 0.13)
        frame_box(f, to, head - fw, head, 0.03, 0.13)
        frame_box(f, f + fw, sill, head, 0.03, 0.13)
        frame_box(to - fw, to, sill, head, 0.03, 0.13)
        mid = (f + to) / 2
        for k, (a, b, d0) in enumerate([(f + fw, mid + 0.025, 0.035), (mid - 0.025, to - fw, 0.085)]):
            frame_box(a, b, sill + 0.035, sill + 0.035 + 0.06, d0, d0 + 0.04)
            frame_box(a, b, head - fw - 0.06, head - fw, d0, d0 + 0.04)
            frame_box(a, a + 0.06, sill + 0.035, head - fw, d0, d0 + 0.04)
            frame_box(b - 0.06, b, sill + 0.035, head - fw, d0, d0 + 0.04)
            glass.append((a + 0.06, b - 0.06, sill + 0.095, head - fw - 0.06, d0 + 0.018, d0 + 0.026))
    else:
        frame_box(f, to, sill, sill + fw, 0.03, 0.1)
        frame_box(f, to, head - fw, head, 0.03, 0.1)
        frame_box(f, f + fw, sill, head, 0.03, 0.1)
        frame_box(to - fw, to, sill, head, 0.03, 0.1)
        step = (to - f) / panes
        edges = [f + fw] + [f + step * k for k in range(1, panes)] + [to - fw]
        for k in range(1, panes):
            m = f + step * k
            frame_box(m - 0.022, m + 0.022, sill + fw, head - fw, 0.035, 0.095)
        for k in range(panes):
            a = edges[k] + (0.022 if k > 0 else 0)
            b = edges[k + 1] - (0.022 if k < panes - 1 else 0)
            glass.append((a, b, sill + fw, head - fw, 0.061, 0.069))
    out = [U.boxes('winframe_' + o['id'], specs, ['frame'], zone=zone, bevel=0.003, segs=1, role='frame')]
    gspecs = []
    for (a, b, y0, y1, d0, d1) in glass:
        n0, n1 = N(d0), N(d1)
        gspecs.append(lbox(w, a, b, y0, y1, min(n0, n1), max(n0, n1)))
    gmat = 'glass_frosted' if o.get('frosted') else 'glass'
    out.append(U.boxes('glass_' + o['id'], gspecs, [gmat], zone=None, role='glass'))
    # interior stool board
    if sill > 0.3 and room is not None:
        n0, n1 = N(0.1), N(t + 0.03)
        out.append(U.box('stool_' + o['id'], *lbox(w, f - 0.04, to + 0.04, sill, sill + 0.025, min(n0, n1), max(n0, n1)),
                         'quartz' if room['id'] in ('hallbath', 'primarybath') else 'trim', zone=zone, bevel=0.004))
    if sill > 0.3:
        # exterior sill flashing
        n0, n1 = N(-0.035), N(0.03)
        out.append(U.box('extsill_' + o['id'], *lbox(w, f - 0.02, to + 0.02, sill - 0.02, sill + 0.005, min(n0, n1), max(n0, n1)),
                         'frame', zone='exterior', bevel=0.003))
    return out


def casing(w, o, sgn, zone, width=0.07, th=0.016):
    t = w['t']
    f, to, head = o['from'], o['to'], o['head']
    n0, n1 = sgn * t / 2, sgn * (t / 2 + th)
    lo, hi = min(n0, n1), max(n0, n1)
    specs = [lbox(w, f - width, f, 0, head + width, lo, hi),
             lbox(w, to, to + width, 0, head + width, lo, hi),
             lbox(w, f - width, to + width, head, head + width, lo, hi)]
    return U.boxes('casing_%s_%d' % (o['id'], sgn), specs, ['trim'], zone=zone, bevel=0.004, segs=2)


def door_slab(w, o, zone, mat='paint_door'):
    """Swing door, fixed open at o['open'] degrees into the swing side."""
    t = w['t']
    f, to, head = o['from'], o['to'], o['head']
    sgn = 1 if o.get('swing', '+') == '+' else -1
    hinge_s = f if o.get('hinge', 'from') == 'from' else to
    L = (to - f) - 0.008
    th = 0.04
    # closed slab, its swing-side face flush with the wall face
    n_face = sgn * t / 2
    s_a, s_b = (hinge_s + 0.004, hinge_s + 0.004 + L) if hinge_s == f else (hinge_s - 0.004 - L, hinge_s - 0.004)
    slab = U.box('door_' + o['id'], *lbox(w, s_a, s_b, 0.012, head - 0.004, min(n_face, n_face - sgn * th), max(n_face, n_face - sgn * th)),
                 mat, zone=zone, bevel=0.003, segs=1, role='door', collide=1)
    # handles (lever) on both faces, near the free end
    free_s = s_b - 0.065 if hinge_s == f else s_a + 0.065
    hs = []
    for side in (1, -1):
        nn = n_face - sgn * th / 2 + side * (th / 2 + 0.03)
        hs.append(lbox(w, free_s - 0.012, free_s + 0.012, 0.98, 1.02, min(nn, nn - side * 0.03), max(nn, nn - side * 0.03)))
        lever_s0, lever_s1 = (free_s - 0.12, free_s + 0.01) if hinge_s == f else (free_s - 0.01, free_s + 0.12)
        hs.append(lbox(w, lever_s0, lever_s1, 0.99, 1.012, min(nn, nn + side * 0.012) - side * 0.0, max(nn, nn + side * 0.012)))
    handle = U.boxes('handle_' + o['id'], hs, ['black_metal'], zone=zone, bevel=0.004, segs=1)
    slab = U.join([slab, handle], 'door_' + o['id'])
    ang = o.get('open', 0)
    if ang:
        hx, hz = local_to_plan(w, hinge_s, n_face)
        wi = wall_info(w)
        # direction from hinge to free end, and the swing-side normal, in plan coords
        d = Vector((1, 0)) if hinge_s == f else Vector((-1, 0))
        nrm = Vector((0, sgn))
        if not wi['horiz']:
            d = Vector((0, d.x))
            nrm = Vector((sgn, 0))
        d_open = d * math.cos(math.radians(ang)) + nrm * math.sin(math.radians(ang))
        def pa(v):
            return math.degrees(math.atan2(-v.y, v.x))
        U.rotate_y(slab, pa(d_open) - pa(d), hx, hz)
    return slab


def interior_door(w, o):
    out = []
    zp, _ = zone_of_side(w, o, 1)
    zn, _ = zone_of_side(w, o, -1)
    out.append(casing(w, o, 1, zp))
    out.append(casing(w, o, -1, zn))
    if o['type'] == 'door':
        sgn = 1 if o.get('swing', '+') == '+' else -1
        zone = zp if sgn > 0 else zn
        if o.get('slab') == 'dynamic':
            # the web app draws and animates this door; keep a closed slab for the bake only
            t = w['t']
            out.append(U.box('BAKEONLY_door_' + o['id'], *lbox(w, o['from'], o['to'], 0.01, o['head'], -0.02, 0.02),
                             'bake_block', zone=None, bakeonly=1))
        else:
            out.append(door_slab(w, o, zone))
    elif o['type'] == 'closet':
        # pair of flat panel doors, closed, flush with the entry-side face
        t = w['t']
        f, to, head = o['from'], o['to'], o['head']
        mid = (f + to) / 2
        n_face = t / 2  # entry is on the +x side of I_EW
        specs = [lbox(w, f + 0.003, mid - 0.002, 0.012, head - 0.004, n_face - 0.035, n_face),
                 lbox(w, mid + 0.002, to - 0.003, 0.012, head - 0.004, n_face - 0.035, n_face)]
        out.append(U.boxes('closetdoors_' + o['id'], specs, ['paint_door'], zone=zp, bevel=0.003, segs=1))
        pulls = [lbox(w, mid - 0.03, mid - 0.018, 0.85, 1.25, n_face, n_face + 0.025),
                 lbox(w, mid + 0.018, mid + 0.03, 0.85, 1.25, n_face, n_face + 0.025)]
        out.append(U.boxes('closetpulls_' + o['id'], pulls, ['brass'], zone=zp, bevel=0.004, segs=1))
    return out


def front_door(w, o):
    out = []
    t = w['t']
    si = interior_sign(w)
    zone_in, _ = zone_of_side(w, o, si)
    f, to, head = o['from'], o['to'], o['head']
    def N(d):
        return si * (-t / 2 + d)
    # two skins: the outer face is baked with the exterior and the inner face with the entry, so each
    # takes its own zone's light levels in the browser (one slab in the entry's atlas lit up like a lamp outdoors)
    n0, nm, n1 = N(0.035), N(0.0625), N(0.09)
    out.append(U.box('frontdoor_out', *lbox(w, f + 0.004, to - 0.004, 0.01, head - 0.004, min(n0, nm), max(n0, nm)),
                     'walnut', zone='exterior', bevel=0.004, segs=2, role='door'))
    out.append(U.box('frontdoor', *lbox(w, f + 0.004, to - 0.004, 0.01, head - 0.004, min(nm, n1), max(nm, n1)),
                     'walnut', zone=zone_in, bevel=0.004, segs=2, role='door'))
    # frame
    specs = [lbox(w, f - 0.0, f + 0.004, 0, head, min(N(0.03), N(0.1)), max(N(0.03), N(0.1))),
             lbox(w, to - 0.004, to, 0, head, min(N(0.03), N(0.1)), max(N(0.03), N(0.1)))]
    out.append(U.boxes('frontdoor_frame', specs, ['frame'], zone=zone_in))
    # long pull outside, short pull inside
    px = to - 0.12
    ext_n0, ext_n1 = N(0.035), N(-0.03)
    out.append(U.boxes('frontdoor_pull', [
        lbox(w, px - 0.012, px + 0.012, 0.55, 1.95, min(ext_n0, ext_n1), max(ext_n0, ext_n1)),
        lbox(w, px - 0.012, px + 0.012, 0.98, 1.10, min(N(0.09), N(0.13)), max(N(0.09), N(0.13))),
    ], ['black_metal'], zone='exterior', bevel=0.005, segs=2))
    out.append(casing(w, o, si, zone_in))
    return out


def blocker(w, o):
    """Openings the web app fills (garage door, parcel hatch). Closed slab for the bake only."""
    t = w['t']
    return [U.box('BAKEONLY_' + o['id'], *lbox(w, o['from'], o['to'], o.get('sill', 0.0), o['head'], -0.03, 0.03),
                  'bake_block', zone=None, bakeonly=1)]


# ---------------------------------------------------------------- outline helpers, roof, foundation

def offset_outline(pts, d):
    """Offset an orthogonal polygon outward by d (pts counter/clockwise in plan)."""
    n = len(pts)
    # signed area to know orientation (plan x right, z down)
    area = sum(pts[i][0] * pts[(i + 1) % n][1] - pts[(i + 1) % n][0] * pts[i][1] for i in range(n)) / 2
    sgn = 1 if area > 0 else -1
    lines = []
    for i in range(n):
        a, b = Vector(pts[i]), Vector(pts[(i + 1) % n])
        e = (b - a).normalized()
        nrm = Vector((e.y, -e.x)) * sgn  # outward
        lines.append((a + nrm * d, e))
    out = []
    for i in range(n):
        p1, e1 = lines[i - 1]
        p2, e2 = lines[i]
        # intersect p1 + t e1 with p2 + s e2
        den = e1.x * e2.y - e1.y * e2.x
        if abs(den) < 1e-9:
            out.append(tuple(p2))
            continue
        tt = ((p2.x - p1.x) * e2.y - (p2.y - p1.y) * e2.x) / den
        q = p1 + e1 * tt
        out.append((q.x, q.y))
    return out


def build_roof_and_foundation():
    outline = PLAN['outline']
    ext = 0.125
    inner = offset_outline(outline, ext)
    outer = offset_outline(outline, ext + 0.6)
    top = H + 0.34
    bm = bmesh.new()
    vi = [bm.verts.new(U.B(x, H, z)) for (x, z) in inner]
    vo = [bm.verts.new(U.B(x, H, z)) for (x, z) in outer]
    vt = [bm.verts.new(U.B(x, top, z)) for (x, z) in outer]
    n = len(outer)
    for i in range(n):
        j = (i + 1) % n
        f = bm.faces.new([vi[i], vi[j], vo[j], vo[i]])   # soffit ring
        f.material_index = 0
        f = bm.faces.new([vo[i], vo[j], vt[j], vt[i]])   # fascia
        f.material_index = 1
    f = bm.faces.new(vt)
    f.material_index = 2
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    # consistent orientation from recalc; make the top face up (then soffit faces down, fascia out)
    if f.normal.z < 0:
        for face in bm.faces:
            face.normal_flip()
    bm.normal_update()
    roof = U.finish('roof', bm, ['soffit', 'fascia', 'roof'], 'exterior', role='roof')
    # foundation band below the siding, 15 mm proud of the wall face
    fo = offset_outline(outline, ext + 0.015)
    bm = bmesh.new()
    vb = [bm.verts.new(U.B(x, -0.2, z)) for (x, z) in fo]
    vt2 = [bm.verts.new(U.B(x, 0.0, z)) for (x, z) in fo]
    vi2 = [bm.verts.new(U.B(x, 0.0, z)) for (x, z) in inner]
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new([vb[i], vb[j], vt2[j], vt2[i]])
        bm.faces.new([vt2[i], vt2[j], vi2[j], vi2[i]])
    bm.normal_update()
    for face in bm.faces:
        c = Vector(U.T(face.calc_center_median()))
        nn = Vector((face.normal.x, face.normal.z, -face.normal.y))
        if abs(nn.y) > 0.5:
            if nn.y < 0:
                face.normal_flip()
            continue
        p = c + nn * 0.2
        if room_at(p.x, p.z):
            face.normal_flip()
    found = U.finish('foundation', bm, 'concrete_ext', 'exterior', role='foundation')
    return [roof, found]

"""Geometry helpers. Every function takes Three.js coordinates (x east, y up, z south) and
converts to Blender's Z-up frame with B(). glTF export converts back, so the web app sees
the same numbers that are written here."""
import math
import bpy
import bmesh
from mathutils import Vector, Matrix

from . import mats

H = 2.75  # ceiling height, overwritten by build_house from plan/house.json


def B(x, y, z):
    """Three.js point -> Blender point."""
    return Vector((x, -z, y))


def T(v):
    """Blender point -> Three.js tuple."""
    return (v.x, v.z, -v.y)


_collections = {}


def coll(name):
    if name in _collections:
        return _collections[name]
    c = bpy.data.collections.get(name) or bpy.data.collections.new(name)
    if c.name not in bpy.context.scene.collection.children:
        bpy.context.scene.collection.children.link(c)
    _collections[name] = c
    return c


# Objects are tagged with custom properties:
#   zone     : lightmap atlas group (great, wing, service, exterior) or None (not baked)
#   uvmode   : 'box' (world-space texture UVs, meters) or 'keep' (imported model UVs)
#   collide  : 1 if the walker should collide with its footprint
#   bakeonly : 1 if it only exists to occlude light during the bake
#   role     : free text (ceiling, glass, roof, caps, ...)

def finish(name, bm, mat, zone, coll_name='house', **props):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    coll(coll_name).objects.link(ob)
    if isinstance(mat, (list, tuple)):
        for m in mat:
            me.materials.append(mats.get(m))
    elif mat is not None:
        me.materials.append(mats.get(mat))
    ob['zone'] = zone or ''
    ob['uvmode'] = props.pop('uvmode', 'box')
    for k, v in props.items():
        ob[k] = v
    return ob


def _bm_box(bm, x0, y0, z0, x1, y1, z1, mat_index=0):
    """Axis-aligned box in Three coords added to bm. Returns its faces."""
    xs, ys, zs = sorted((x0, x1)), sorted((y0, y1)), sorted((z0, z1))
    vs = []
    for (x, y, z) in [(xs[0], ys[0], zs[0]), (xs[1], ys[0], zs[0]), (xs[1], ys[0], zs[1]), (xs[0], ys[0], zs[1]),
                      (xs[0], ys[1], zs[0]), (xs[1], ys[1], zs[0]), (xs[1], ys[1], zs[1]), (xs[0], ys[1], zs[1])]:
        vs.append(bm.verts.new(B(x, y, z)))
    idx = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    faces = []
    for f in idx:
        face = bm.faces.new([vs[i] for i in f])
        face.material_index = mat_index
        faces.append(face)
    return faces


def box(name, x0, y0, z0, x1, y1, z1, mat, zone=None, bevel=0.0, segs=2, coll_name='house', **props):
    bm = bmesh.new()
    _bm_box(bm, x0, y0, z0, x1, y1, z1)
    bm.normal_update()
    if bevel > 0:
        bev = min(bevel, 0.49 * min(abs(x1 - x0), abs(y1 - y0), abs(z1 - z0)))
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bev, segments=segs, profile=0.5, affect='EDGES', clamp_overlap=True)
    return finish(name, bm, mat, zone, coll_name, **props)


def boxes(name, specs, mats_list, zone=None, coll_name='house', bevel=0.0, segs=2, **props):
    """Several boxes in one object. specs: list of (x0,y0,z0,x1,y1,z1, mat_index)."""
    bm = bmesh.new()
    for s in specs:
        x0, y0, z0, x1, y1, z1 = s[:6]
        mi = s[6] if len(s) > 6 else 0
        before = set(bm.edges)
        _bm_box(bm, x0, y0, z0, x1, y1, z1, mi)
        if bevel > 0:
            new_edges = [e for e in bm.edges if e not in before]
            bev = min(bevel, 0.49 * min(abs(x1 - x0), abs(y1 - y0), abs(z1 - z0)))
            bm.normal_update()
            bmesh.ops.bevel(bm, geom=new_edges, offset=bev, segments=segs, profile=0.5, affect='EDGES', clamp_overlap=True)
    bm.normal_update()
    return finish(name, bm, mats_list, zone, coll_name, **props)


def cyl(name, cx, cy, cz, r, h, mat, zone=None, axis='y', segs=24, r2=None, bevel=0.0, caps=True, coll_name='house', **props):
    """Cylinder (or cone when r2 is given) centered at (cx,cy,cz), height h along axis."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=caps, cap_tris=False, segments=segs, radius1=r, radius2=r if r2 is None else r2, depth=h)
    # created along Blender Z (= Three y). Rotate for other axes.
    if axis == 'x':
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, 'Y'))
    elif axis == 'z':
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, 'X'))
    bmesh.ops.translate(bm, verts=bm.verts, vec=B(cx, cy, cz))
    bm.normal_update()
    if bevel > 0 and caps:
        cap_edges = [e for e in bm.edges if _is_cap_edge(e)]
        bmesh.ops.bevel(bm, geom=cap_edges, offset=bevel, segments=2, profile=0.5, affect='EDGES', clamp_overlap=True)
    return finish(name, bm, mat, zone, coll_name, **props)


def _is_cap_edge(e):
    if len(e.link_faces) != 2:
        return False
    a, b = e.link_faces
    return abs(a.normal.dot(b.normal)) < 0.5


def lathe(name, profile, cx, cy, cz, mat, zone=None, segs=32, coll_name='house', smooth=True, **props):
    """Surface of revolution around the vertical axis through (cx, cz).
    profile: list of (radius, y) from bottom to top (y relative to cy)."""
    bm = bmesh.new()
    rings = []
    for (r, y) in profile:
        ring = []
        for i in range(segs):
            a = 2 * math.pi * i / segs
            if r < 1e-5:
                ring = [bm.verts.new(B(cx, cy + y, cz))]
                break
            ring.append(bm.verts.new(B(cx + r * math.cos(a), cy + y, cz + r * math.sin(a))))
        rings.append(ring)
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        if len(r0) == 1 and len(r1) == 1:
            continue
        for j in range(segs):
            j2 = (j + 1) % segs
            if len(r0) == 1:
                f = bm.faces.new([r0[0], r1[j2], r1[j]])
            elif len(r1) == 1:
                f = bm.faces.new([r0[j], r0[j2], r1[0]])
            else:
                f = bm.faces.new([r0[j], r0[j2], r1[j2], r1[j]])
            f.smooth = smooth
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    return finish(name, bm, mat, zone, coll_name, **props)


def prism(name, pts, y0, y1, mat, zone=None, bevel=0.0, segs=2, coll_name='house', **props):
    """Vertical prism from a plan polygon pts [(x,z),...] (any winding)."""
    bm = bmesh.new()
    bot = [bm.verts.new(B(x, y0, z)) for (x, z) in pts]
    top = [bm.verts.new(B(x, y1, z)) for (x, z) in pts]
    bm.faces.new(bot)
    bm.faces.new(top)
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new([bot[i], bot[j], top[j], top[i]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=segs, profile=0.5, affect='EDGES', clamp_overlap=True)
    return finish(name, bm, mat, zone, coll_name, **props)


def rounded_rect(cx, cz, w, d, r, n=6):
    """Plan outline of a rounded rectangle (w along x, d along z)."""
    r = min(r, w / 2 - 1e-4, d / 2 - 1e-4)
    pts = []
    corners = [(cx + w / 2 - r, cz + d / 2 - r, 0), (cx - w / 2 + r, cz + d / 2 - r, 90),
               (cx - w / 2 + r, cz - d / 2 + r, 180), (cx + w / 2 - r, cz - d / 2 + r, 270)]
    for (ox, oz, a0) in corners:
        for i in range(n + 1):
            a = math.radians(a0 + 90 * i / n)
            pts.append((ox + r * math.cos(a), oz + r * math.sin(a)))
    return pts


def plane(name, x0, z0, x1, z1, y, mat, zone=None, down=False, coll_name='house', subdiv=0, **props):
    bm = bmesh.new()
    vs = [bm.verts.new(B(x, y, z)) for (x, z) in [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]]
    f = bm.faces.new(vs)
    bm.normal_update()
    want_up = not down
    if (f.normal.z > 0) != want_up:
        f.normal_flip()
    if subdiv:
        bmesh.ops.subdivide_edges(bm, edges=list(bm.edges), cuts=subdiv, use_grid_fill=True)
    bm.normal_update()
    return finish(name, bm, mat, zone, coll_name, **props)


def tube(name, pts, radius, mat, zone=None, segs=12, coll_name='house', **props):
    """Swept circle along a polyline of Three points (uses a curve, converted to mesh)."""
    cu = bpy.data.curves.new(name + '_cu', 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = radius
    cu.bevel_resolution = max(1, segs // 4)
    cu.use_fill_caps = True
    sp = cu.splines.new('POLY')
    sp.points.add(len(pts) - 1)
    for i, p in enumerate(pts):
        v = B(*p)
        sp.points[i].co = (v.x, v.y, v.z, 1.0)
    tmp = bpy.data.objects.new(name + '_tmp', cu)
    coll('tmp').objects.link(tmp)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(dg))
    bpy.data.objects.remove(tmp)
    bpy.data.curves.remove(cu)
    bm = bmesh.new()
    bm.from_mesh(me)
    bpy.data.meshes.remove(me)
    return finish(name, bm, mat, zone, coll_name, **props)


def smooth_curve(points, n=8):
    """Catmull-Rom resample of a polyline (Three points) for gentle bends."""
    out = []
    P = [Vector(p) for p in points]
    for i in range(len(P) - 1):
        p0 = P[i - 1] if i > 0 else P[i]
        p1, p2 = P[i], P[i + 1]
        p3 = P[i + 2] if i + 2 < len(P) else P[i + 1]
        for k in range(n):
            t = k / n
            t2, t3 = t * t, t * t * t
            v = 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
            out.append(tuple(v))
    out.append(tuple(P[-1]))
    return out


def rotate_y(ob, angle_deg, px, pz):
    """Rotate an object about the vertical axis through plan point (px, pz).
    Positive angle turns +x toward -z (counter-clockwise seen from above)."""
    a = math.radians(angle_deg)
    piv = B(px, 0, pz)
    M = Matrix.Translation(piv) @ Matrix.Rotation(a, 4, 'Z') @ Matrix.Translation(-piv)
    ob.data.transform(M)
    ob.data.update()
    return ob


def translate(ob, dx, dy, dz):
    ob.data.transform(Matrix.Translation(Vector((dx, -dz, dy))))
    ob.data.update()
    return ob


def join(objs, name):
    objs = [o for o in objs if o is not None]
    if not objs:
        return None
    if len(objs) == 1:
        objs[0].name = name
        return objs[0]
    ctx = {'active_object': objs[0], 'selected_editable_objects': objs, 'selected_objects': objs, 'object': objs[0]}
    with bpy.context.temp_override(**ctx):
        bpy.ops.object.join()
    objs[0].name = name
    objs[0].data.name = name
    return objs[0]


def apply_transform(ob):
    if ob.matrix_world == Matrix.Identity(4):
        return
    ob.data.transform(ob.matrix_world)
    ob.matrix_world = Matrix.Identity(4)


def box_uv(ob, layer='UVMap'):
    """World-space box projection in meters: floors use (x, z), walls use (along-wall, y)."""
    me = ob.data
    if layer not in me.uv_layers:
        me.uv_layers.new(name=layer)
    bm = bmesh.new()
    bm.from_mesh(me)
    uv = bm.loops.layers.uv.get(layer) or bm.loops.layers.uv.new(layer)
    mw = ob.matrix_world
    for f in bm.faces:
        n = (mw.to_3x3() @ f.normal).normalized()
        ax = max(range(3), key=lambda i: abs(n[i]))
        for l in f.loops:
            p = mw @ l.vert.co
            x, y, z = p.x, p.z, -p.y  # three coords
            if ax == 2:      # blender z = three y: horizontal face
                l[uv].uv = (x, -z)
            elif ax == 0:    # normal along x: wall running along z
                l[uv].uv = (-z if n[0] > 0 else z, y)
            else:            # normal along blender y (= three -z): wall running along x
                l[uv].uv = (x if n[1] < 0 else -x, y)
    bm.to_mesh(me)
    bm.free()


def shade_smooth(ob, angle=35):
    me = ob.data
    for p in me.polygons:
        p.use_smooth = True
    try:
        me.set_sharp_from_angle(angle=math.radians(angle))
    except Exception:
        pass


def bounds_plan(ob):
    """Plan footprint (x0, z0, x1, z1) and height range in Three coords."""
    mw = ob.matrix_world
    xs, ys, zs = [], [], []
    for v in ob.data.vertices:
        p = mw @ v.co
        xs.append(p.x)
        ys.append(p.z)
        zs.append(-p.y)
    return (min(xs), min(zs), max(xs), max(zs)), (min(ys), max(ys))

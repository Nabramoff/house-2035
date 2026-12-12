"""Import Poly Haven glTF models (CC0) into the house. Their materials keep their textures and
get a PH_ prefix so the web app keeps them instead of rebuilding them from the table."""
import math
import os

import bpy
from mathutils import Matrix, Vector

from . import util as U

ROOT = None
_cache = {}


def init(root):
    global ROOT
    ROOT = root


def _import(model_id):
    """Import once; later calls copy the cached mesh so materials and images are shared."""
    if model_id in _cache:
        me = _cache[model_id].copy()
        ob = bpy.data.objects.new(model_id, me)
        U.coll('house').objects.link(ob)
        return ob
    d = os.path.join(ROOT, 'assets-src', 'polyhaven', 'models', model_id)
    f = [x for x in os.listdir(d) if x.endswith('.gltf')][0]
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(d, f))
    new = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new if o.type == 'MESH']
    for o in meshes:
        mw = o.matrix_world.copy()
        o.parent = None
        o.data = o.data.copy()
        o.data.transform(mw)
        o.matrix_world = Matrix.Identity(4)
    for o in new:
        if o.type != 'MESH':
            bpy.data.objects.remove(o)
    for o in meshes:
        for c in list(o.users_collection):
            c.objects.unlink(o)
        U.coll('house').objects.link(o)
    ob = U.join(meshes, model_id)
    for m in ob.data.materials:
        if m and not m.name.startswith('PH_'):
            m.name = 'PH_' + m.name
            m['src'] = 'ph'
    _cache[model_id] = ob.data.copy()
    _cache[model_id].use_fake_user = True
    return ob


def tri_count(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


def load(model_id, x, z, rot=0.0, y=0.0, height=None, scale=1.0, name=None, collide=False, max_tris=25000, zone=None,
         base='min', role='ph'):
    """Place a model so its footprint centre sits at (x, z) and its base at y.
    rot: degrees about the vertical axis (positive turns +x toward -z). height: scale to this height."""
    ob = _import(model_id)
    ob.name = name or model_id
    n = tri_count(ob)
    if n > max_tris:
        mod = ob.modifiers.new('dec', 'DECIMATE')
        mod.ratio = max_tris / n
        dg = bpy.context.evaluated_depsgraph_get()
        me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
        ob.modifiers.clear()
        old = ob.data
        ob.data = me
        bpy.data.meshes.remove(old)
    vs = [v.co for v in ob.data.vertices]
    xs = [v.x for v in vs]
    ys = [v.y for v in vs]
    zs = [v.z for v in vs]
    cxb, cyb = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
    zmin, zmax = min(zs), max(zs)
    s = scale
    if height:
        s = height / (zmax - zmin)
    M = (Matrix.Translation(U.B(x, y, z)) @ Matrix.Rotation(math.radians(rot), 4, 'Z') @ Matrix.Scale(s, 4) @
         Matrix.Translation(Vector((-cxb, -cyb, -zmin))))
    ob.data.transform(M)
    ob.data.update()
    from .furniture import zone_at
    ob['zone'] = zone or zone_at(x, z)
    ob['uvmode'] = 'keep'
    ob['role'] = role
    if collide:
        ob['collide'] = 1
    return ob

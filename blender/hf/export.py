"""Join static geometry per lightmap atlas, write collision data and export the GLB."""
import json
import os

import bpy

from . import util as U
from . import bake as B

KEEP_SEPARATE = ('ceiling', 'roof', 'glass', 'caps')


def collision_boxes():
    from . import shell
    boxes = list(shell.COLLIDE)
    for ob in bpy.data.objects:
        if ob.type == 'MESH' and ob.get('collide'):
            (x0, z0, x1, z1), (y0, y1) = U.bounds_plan(ob)
            if y0 < 1.2:
                boxes.append([round(x0, 3), round(z0, 3), round(x1, 3), round(z1, 3)])
    return boxes


def export_all(root, raw_path=None):
    meta = {'collide': collision_boxes()}
    # remove helpers
    for ob in list(bpy.data.objects):
        if ob.get('bakeonly') or ob.type in ('LIGHT', 'CAMERA', 'EMPTY') and not ob.get('keep'):
            bpy.data.objects.remove(ob)
    # group
    groups = {}
    for ob in list(bpy.data.objects):
        if ob.type != 'MESH':
            continue
        role = ob.get('role', '')
        atlas = B.atlas_of(ob)
        if role in KEEP_SEPARATE:
            key = '%s_%s' % (role, ob.get('zone') or 'all')
        elif atlas:
            key = 'static_' + atlas
        else:
            key = 'unbaked_' + (ob.get('zone') or 'exterior')
        groups.setdefault(key, []).append((ob, atlas))
    for key, items in groups.items():
        obs = [o for o, _ in items]
        atlas = items[0][1] or ''
        zone = obs[0].get('zone', '') or ''
        role = obs[0].get('role', '')
        if key.startswith('unbaked_'):
            zone = key[len('unbaked_'):]
        ob = U.join(obs, key)
        for k in list(ob.keys()):
            del ob[k]
        ob['zone'] = zone
        ob['atlas'] = atlas
        if role in KEEP_SEPARATE:
            ob['role'] = role
        else:
            ob['role'] = 'static' if atlas else 'unbaked'
    # helper scenes (the lightmap denoiser's) must not reach the file
    for sc in list(bpy.data.scenes):
        if sc != bpy.context.scene:
            bpy.data.scenes.remove(sc)
    raw_path = raw_path or os.path.join(root, 'assets-src', 'house-raw.glb')
    os.makedirs(os.path.dirname(raw_path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=raw_path, export_format='GLB', export_extras=True, export_apply=True,
        export_texcoords=True, export_normals=True, export_materials='EXPORT', export_image_format='WEBP',
        export_cameras=False, export_lights=False, export_yup=True, use_selection=False)
    gen = os.path.join(root, 'src', 'generated')
    os.makedirs(gen, exist_ok=True)
    with open(os.path.join(gen, 'house-meta.json'), 'w') as f:
        json.dump(meta, f, separators=(',', ':'))
    print('[export] wrote', raw_path, 'groups', sorted(groups.keys()), flush=True)

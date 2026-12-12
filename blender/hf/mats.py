"""Materials for the bake. The web app replaces them by name with textured PBR materials
built from the same plan/materials.json entries."""
import json
import os
import bpy

ROOT = None
TABLE = {}
# materials of light fittings that must not block their own bulbs in the bake
SHADOW_CLEAR = ('opal', 'lampshade', 'bulb')
_cache = {}
_avg_cache = {}


def init(root):
    global ROOT, TABLE
    ROOT = root
    with open(os.path.join(root, 'plan', 'materials.json')) as f:
        TABLE = json.load(f)['materials']


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_linear(h):
    h = h.lstrip('#')
    return [srgb_to_linear(int(h[i:i + 2], 16) / 255.0) for i in (0, 2, 4)]


def tex_average(tex_id):
    """Average linear albedo of a Poly Haven diffuse texture (sampled)."""
    if tex_id in _avg_cache:
        return _avg_cache[tex_id]
    d = os.path.join(ROOT, 'assets-src', 'polyhaven', 'textures', tex_id)
    files = [f for f in os.listdir(d) if '_diff_' in f] if os.path.isdir(d) else []
    if not files:
        _avg_cache[tex_id] = [0.5, 0.5, 0.5]
        return _avg_cache[tex_id]
    img = bpy.data.images.load(os.path.join(d, files[0]), check_existing=True)
    img.colorspace_settings.name = 'sRGB'
    import numpy as np
    px = np.empty(img.size[0] * img.size[1] * img.channels, dtype=np.float32)
    img.pixels.foreach_get(px)  # byte images give sRGB-encoded values in 0..1
    px = px.reshape(-1, img.channels)[::7, :3]
    lin = np.where(px <= 0.04045, px / 12.92, ((px + 0.055) / 1.055) ** 2.4)
    avg = [float(v) for v in lin.mean(axis=0)]
    bpy.data.images.remove(img)
    _avg_cache[tex_id] = avg
    return avg


def bake_color(name):
    e = TABLE[name]
    col = hex_linear(e.get('color', '#808080'))
    if e.get('tex') and e.get('map'):
        a = tex_average(e['tex'])
        col = [col[i] * a[i] for i in range(3)]
    return col


def get(name):
    if name in _cache:
        return _cache[name]
    if name not in TABLE:
        raise KeyError('unknown material ' + name)
    e = TABLE[name]
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    p = next(n for n in nt.nodes if n.bl_idname == 'ShaderNodeBsdfPrincipled')
    c = bake_color(name)
    p.inputs['Base Color'].default_value = (c[0], c[1], c[2], 1.0)
    p.inputs['Roughness'].default_value = min(1.0, e.get('rough', 0.6))
    p.inputs['Metallic'].default_value = e.get('metal', 0.0)
    if e.get('glass'):
        p.inputs['Transmission Weight'].default_value = 1.0
        p.inputs['Roughness'].default_value = 0.3 if e.get('frosted') else 0.0
    if name in SHADOW_CLEAR:
        # Shades, globes and bulbs are joined into their fittings, so they cannot be hidden from rays the
        # way separate shades are; they let shadow rays through instead, or they box in their own bulb.
        lp = nt.nodes.new('ShaderNodeLightPath')
        tr = nt.nodes.new('ShaderNodeBsdfTransparent')
        mix = nt.nodes.new('ShaderNodeMixShader')
        out = next(n for n in nt.nodes if n.bl_idname == 'ShaderNodeOutputMaterial')
        nt.links.new(lp.outputs['Is Shadow Ray'], mix.inputs['Fac'])
        nt.links.new(p.outputs['BSDF'], mix.inputs[1])
        nt.links.new(tr.outputs['BSDF'], mix.inputs[2])
        nt.links.new(mix.outputs['Shader'], out.inputs['Surface'])
    m['src'] = 'house'
    _cache[name] = m
    return m


def set_night_emission(on):
    """Lamp shades and bulbs glow in the lamp bake only through real lights; keep surfaces dark."""
    pass

"""Lightmap UVs and Cycles bakes.

Each atlas (zone) gets four irradiance passes baked from the same geometry:
  sky    sky dome only, direct + indirect
  sunam  morning sun, indirect only (the web app draws direct sun itself)
  sunpm  afternoon sun, indirect only
  lamps  interior lamps at night, direct + indirect
Values are irradiance / pi (Cycles diffuse lighting without colour). Each image is written as
8-bit sRGB PNG with its own scale; the manifest records the scale."""
import json
import math
import os
import random

import bpy
import bmesh
import numpy as np

from . import util as U
from . import scene

ATLAS = {
    # zone: base resolution
    'great': 2048,
    'wing': 2048,
    'service': 2048,
    'exterior': 2048,
    'ceil': 1024,
}

PASSES = {
    'sky': dict(world='sky', sun=None, lamps=False, filt={'DIRECT', 'INDIRECT'}),
    'sunam': dict(world='black', sun=9.5, lamps=False, filt={'INDIRECT'}),
    'sunpm': dict(world='black', sun=16.5, lamps=False, filt={'INDIRECT'}),
    'lamps': dict(world='black', sun=None, lamps=True, filt={'DIRECT', 'INDIRECT'}),
}

SUN_STRENGTH = 3.2
UNBAKED_ROLES = ('glass', 'shade', 'plant')
SKY_STRENGTH = 0.35


def setup_cycles(samples):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'METAL'
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == 'METAL'
    sc.cycles.device = 'GPU'
    sc.cycles.samples = samples
    sc.cycles.use_adaptive_sampling = False
    sc.cycles.use_denoising = False
    sc.cycles.max_bounces = 8
    sc.cycles.diffuse_bounces = 5
    sc.cycles.glossy_bounces = 2
    sc.cycles.transmission_bounces = 6
    sc.cycles.transparent_max_bounces = 8
    sc.cycles.sample_clamp_indirect = 8.0
    sc.cycles.caustics_reflective = False
    sc.cycles.caustics_refractive = False


def ray_invisible(ob):
    for k in ('visible_diffuse', 'visible_glossy', 'visible_transmission', 'visible_shadow', 'visible_volume_scatter'):
        if hasattr(ob, k):
            setattr(ob, k, False)


def atlas_of(ob):
    if ob.type != 'MESH' or ob.get('bakeonly') or not ob.get('zone'):
        return None
    if ob.get('role') in UNBAKED_ROLES:
        return None
    if ob.get('role') == 'ceiling':
        return 'ceil'
    return ob['zone']


def _uv_area_3d(me, polys):
    return sum(p.area for p in polys)


def _shelf_pack(rects, regions):
    """Place rectangles (key, w, h) in texels into regions [(x0, y0, w, h)], tallest first.
    Returns {key: (x, y)} or None when they do not fit."""
    out = {}
    order = sorted(rects, key=lambda r: -r[2])
    ri = 0
    if not regions:
        return None
    rx, ry, rw, rh = regions[0]
    x = rx
    y = ry
    shelf_h = 0
    for key, w, h in order:
        while True:
            if w <= rw and x + w <= rx + rw and y + h <= ry + rh:
                out[key] = (x, y)
                x += w
                shelf_h = max(shelf_h, h)
                break
            # next shelf in this region
            if x > rx and y + shelf_h + h <= ry + rh:
                y += shelf_h
                x = rx
                shelf_h = 0
                continue
            ri += 1
            if ri >= len(regions):
                return None
            rx, ry, rw, rh = regions[ri]
            x, y, shelf_h = rx, ry, 0
    return out


def unwrap_all(res_scale=1.0):
    """Lightmap UVs per atlas.
    Built geometry (walls, cabinets, fixtures) is unwrapped with Smart UV Project and packed by
    Blender into the lower-left square of the atlas. Downloaded models keep their own texture
    UVs: each (object, material) part becomes one block, shelf-packed into the rest of the atlas.
    Packing thousands of tiny Smart-UV islands from scanned models left almost no texels."""
    groups = {}
    for ob in bpy.data.objects:
        a = atlas_of(ob)
        if a:
            groups.setdefault(a, []).append(ob)
    for a, obs in groups.items():
        res = int(ATLAS[a] * res_scale)
        margin_px = 3
        for ob in obs:
            me = ob.data
            if 'Lightmap' not in me.uv_layers:
                me.uv_layers.new(name='Lightmap')
        built = [o for o in obs if o.get('uvmode') != 'keep' or len(o.data.uv_layers) < 2]
        models = [o for o in obs if o not in built]
        # ---- built geometry: smart project + Blender packing into [0,1] ----
        if built:
            for ob in obs:
                ob.select_set(False)
            bpy.ops.object.select_all(action='DESELECT')
            for ob in built:
                ob.data.uv_layers.active = ob.data.uv_layers['Lightmap']
                ob.select_set(True)
            bpy.context.view_layer.objects.active = built[0]
            bpy.ops.object.mode_set(mode='EDIT')
            bpy.ops.mesh.select_all(action='SELECT')
            bpy.ops.uv.smart_project(angle_limit=math.radians(72), island_margin=0.0, area_weight=0.0,
                                     correct_aspect=True, scale_to_bounds=False)
            bpy.ops.uv.select_all(action='SELECT')
            bpy.ops.uv.average_islands_scale()
            bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='FRACTION', margin=margin_px / res,
                                    shape_method='CONCAVE')
            bpy.ops.object.mode_set(mode='OBJECT')
        # ---- downloaded models: one block per (object, material) from the texture UVs ----
        parts = []  # (key, ob, polys, area, du, dv, umin, vmin)
        for ob in models:
            me = ob.data
            src = me.uv_layers[0].data
            by_mat = {}
            for p in me.polygons:
                by_mat.setdefault(p.material_index, []).append(p)
            for mi, polys in by_mat.items():
                us = [src[i].uv.x for p in polys for i in p.loop_indices]
                vs = [src[i].uv.y for p in polys for i in p.loop_indices]
                if not us:
                    continue
                umin, umax, vmin, vmax = min(us), max(us), min(vs), max(vs)
                du = max(umax - umin, 1e-4)
                dv = max(vmax - vmin, 1e-4)
                parts.append(((ob.name, mi), ob, polys, _uv_area_3d(me, polys), du, dv, umin, vmin))
        a_built = sum(_uv_area_3d(o.data, o.data.polygons) for o in built)
        a_models = sum(p[3] for p in parts)
        # share of the atlas side for built geometry; models get the L-shaped rest
        share = 1.0 if not parts else max(0.45, min(0.9, math.sqrt(a_built / max(a_built + 1.6 * a_models, 1e-6))))
        side = int(res * share)
        if built:
            for ob in built:
                lm = ob.data.uv_layers['Lightmap'].data
                for l in lm:
                    l.uv = l.uv * share
        if parts:
            regions = [(side, 0, res - side, res), (0, side, side, res - side)]
            if res - side < 8:
                regions = [(0, side, side, res - side)]
            lo, hi = 0.0, float(res)
            best = None
            for _ in range(28):
                k = (lo + hi) / 2
                rects = []
                for key, ob, polys, area, du, dv, umin, vmin in parts:
                    s = k * math.sqrt(area)
                    asp = math.sqrt(du / dv)
                    w = max(2, int(round(s * asp))) + 2 * margin_px
                    h = max(2, int(round(s / asp))) + 2 * margin_px
                    rects.append((key, w, h))
                placed = _shelf_pack(rects, regions)
                if placed is None:
                    hi = k
                else:
                    lo = k
                    best = (placed, {r[0]: (r[1], r[2]) for r in rects})
            placed, sizes = best
            for key, ob, polys, area, du, dv, umin, vmin in parts:
                me = ob.data
                src = me.uv_layers[0].data
                dst = me.uv_layers['Lightmap'].data
                x, y = placed[key]
                w, h = sizes[key]
                iw = w - 2 * margin_px
                ih = h - 2 * margin_px
                for p in polys:
                    for i in p.loop_indices:
                        u = (src[i].uv.x - umin) / du
                        v = (src[i].uv.y - vmin) / dv
                        dst[i].uv = ((x + margin_px + u * iw) / res, (y + margin_px + v * ih) / res)
        for ob in obs:
            me = ob.data
            me.uv_layers.active = me.uv_layers[0]
            for i, l in enumerate(me.uv_layers):
                l.active_render = (i == 0)
        print('[bake] unwrapped', a, len(built), 'built', len(models), 'models', len(parts), 'parts, share %.2f' % share,
              flush=True)


def _bake_node(mat):
    nt = mat.node_tree
    n = nt.nodes.get('BAKE_TARGET')
    if n is None:
        n = nt.nodes.new('ShaderNodeTexImage')
        n.name = 'BAKE_TARGET'
        n.label = 'BAKE_TARGET'
    for o in nt.nodes:
        o.select = False
    n.select = True
    nt.nodes.active = n
    return n


def _lamp_objects():
    return [o for o in bpy.data.objects if o.type == 'LIGHT' and o.get('lamp')]


def _set_pass(name):
    p = PASSES[name]
    for o in list(bpy.data.objects):
        if o.type == 'LIGHT' and o.get('bake_sun'):
            bpy.data.objects.remove(o)
    if p['world'] == 'sky':
        scene.world_sky(strength=SKY_STRENGTH, hour=16.0)
    else:
        scene.world_color((0, 0, 0), 0.0)
    if p['sun'] is not None:
        s = scene.add_sun(p['sun'], strength=SUN_STRENGTH, name='bake_sun')
        s['bake_sun'] = 1
    for o in _lamp_objects():
        o.hide_render = not p['lamps']


def encode_srgb(lin):
    a = 0.055
    return np.where(lin <= 0.0031308, lin * 12.92, (1 + a) * np.power(np.maximum(lin, 0), 1 / 2.4) - a)


def push_pull(px, mask):
    """Fill pixels outside mask with a smooth extension of the covered ones (mip pyramid)."""
    levels = []
    c = px * mask[..., None]
    m = mask.astype(np.float32)
    while min(c.shape[0], c.shape[1]) > 1:
        levels.append((c, m))
        h2, w2 = c.shape[0] // 2, c.shape[1] // 2
        c = c[:h2 * 2, :w2 * 2].reshape(h2, 2, w2, 2, 3).sum(axis=(1, 3))
        m = m[:h2 * 2, :w2 * 2].reshape(h2, 2, w2, 2).sum(axis=(1, 3))
    filled = c / np.maximum(m, 1e-6)[..., None]
    for (lc, lm) in reversed(levels):
        up = np.repeat(np.repeat(filled, 2, axis=0), 2, axis=1)[:lc.shape[0], :lc.shape[1]]
        avg = lc / np.maximum(lm, 1e-6)[..., None]
        w = np.clip(lm, 0, 1)[..., None]
        filled = avg * w + up * (1 - w)
    return filled


_denoise_scene = None


def denoise(px):
    """Run OIDN through the compositor on an HxWx3 float array; returns the denoised array."""
    import tempfile
    global _denoise_scene
    h, w = px.shape[:2]
    src = bpy.data.images.new('dn_src', w, h, alpha=False, float_buffer=True)
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = px
    src.pixels.foreach_set(rgba.ravel())
    main = bpy.context.window.scene if bpy.context.window else bpy.context.scene
    sc = _denoise_scene
    if sc is None:
        sc = bpy.data.scenes.new('denoise')
        cam = bpy.data.objects.new('dn_cam', bpy.data.cameras.new('dn_cam'))
        sc.collection.objects.link(cam)
        sc.camera = cam
        sc.render.engine = 'CYCLES'
        sc.cycles.samples = 1
        sc.cycles.device = 'CPU'
        sc.render.film_transparent = True
        sc.view_settings.view_transform = 'Standard'
        sc.render.image_settings.file_format = 'OPEN_EXR'
        sc.render.image_settings.color_depth = '32'
        ng = bpy.data.node_groups.new('lm_denoise', 'CompositorNodeTree')
        ng.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
        sc.compositing_node_group = ng
        sc.render.use_compositing = True
        _denoise_scene = sc
    ng = sc.compositing_node_group
    ng.nodes.clear()
    nimg = ng.nodes.new('CompositorNodeImage')
    nimg.image = src
    dn = ng.nodes.new('CompositorNodeDenoise')
    for k, v in (('HDR', True), ('Quality', 'High'), ('Prefilter', 'Accurate')):
        try:
            dn.inputs[k].default_value = v
        except Exception:
            pass
    out = ng.nodes.new('NodeGroupOutput')
    ng.links.new(nimg.outputs['Image'], dn.inputs['Image'])
    ng.links.new(dn.outputs['Image'], out.inputs[0])
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.render.resolution_percentage = 100
    path = os.path.join(tempfile.gettempdir(), 'hf_denoise_%d.exr' % os.getpid())
    sc.render.filepath = path
    with bpy.context.temp_override(scene=sc):
        bpy.ops.render.render(write_still=True, scene=sc.name)
    res = bpy.data.images.load(path)
    out_px = np.empty(w * h * 4, dtype=np.float32)
    res.pixels.foreach_get(out_px)
    bpy.data.images.remove(res)
    bpy.data.images.remove(src)
    os.remove(path)
    return out_px.reshape(h, w, 4)[:, :, :3]


def save_pass(img, path, coverage=None, use_denoise=True):
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)[:, :, :3].copy()
    lum = px.max(axis=2)
    mask = lum > 1e-6 if coverage is None else coverage
    if use_denoise:
        px = push_pull(px, mask)
        px = np.maximum(denoise(px), 0)
        # keep dark-but-covered texels from the fill: only the covered region matters for scale
    vals = lum[mask]
    scale = float(np.percentile(vals, 99.8)) if vals.size else 1.0
    scale = max(scale, 1e-4)
    enc = encode_srgb(np.clip(px / scale, 0, 1))
    rng = np.random.default_rng(7)
    enc = np.clip(enc * 255.0 + rng.uniform(-0.5, 0.5, enc.shape), 0, 255)
    out = bpy.data.images.new(os.path.basename(path), w, h, alpha=False)
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = enc / 255.0
    out.pixels.foreach_set(rgba.ravel())
    out.filepath_raw = path
    out.file_format = 'PNG'
    out.save()
    bpy.data.images.remove(out)
    return scale


def bake_all(samples, res_scale, outdir, passes=None):
    os.makedirs(outdir, exist_ok=True)
    setup_cycles(samples)
    sc = bpy.context.scene
    sc.render.bake.margin = 6
    sc.render.bake.margin_type = 'EXTEND'
    sc.render.bake.use_clear = True
    hidden = []
    for ob in bpy.data.objects:
        if ob.get('role') in ('glass', 'shade'):
            ray_invisible(ob)
    groups = {}
    for ob in bpy.data.objects:
        a = atlas_of(ob)
        if a:
            groups.setdefault(a, []).append(ob)
    manifest = {'passes': {}, 'atlases': {}}
    for pname in (passes or PASSES.keys()):
        _set_pass(pname)
        manifest['passes'][pname] = {}
        for a, obs in groups.items():
            res = int(ATLAS[a] * res_scale)
            img = bpy.data.images.new('lm_%s_%s' % (a, pname), res, res, alpha=False, float_buffer=True)
            mats_used = set()
            for ob in obs:
                for slot in ob.material_slots:
                    if slot.material:
                        mats_used.add(slot.material)
            for m in mats_used:
                _bake_node(m).image = img
            bpy.ops.object.select_all(action='DESELECT')
            for ob in obs:
                ob.select_set(True)
            bpy.context.view_layer.objects.active = obs[0]
            bpy.ops.object.bake(type='DIFFUSE', pass_filter=PASSES[pname]['filt'], margin=6,
                                margin_type='EXTEND', use_clear=True, target='IMAGE_TEXTURES', uv_layer='Lightmap')
            path = os.path.join(outdir, 'lm_%s_%s.png' % (a, pname))
            scale = save_pass(img, path)
            manifest['passes'][pname][a] = scale
            manifest['atlases'][a] = res
            bpy.data.images.remove(img)
            print('[bake] %s %s scale %.4f' % (pname, a, scale), flush=True)
    with open(os.path.join(outdir, 'lightmaps.json'), 'w') as f:
        json.dump(manifest, f, indent=1)
    # drop bake nodes so they do not reach the export
    for m in bpy.data.materials:
        if m.node_tree and m.node_tree.nodes.get('BAKE_TARGET'):
            m.node_tree.nodes.remove(m.node_tree.nodes['BAKE_TARGET'])
    return manifest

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


# Lightmap texel density relative to furniture. Large plain surfaces light smoothly and give up
# texels to the furniture and fittings, where contact shadows and small faces need them.
DENSITY_ROLE = {'walls': 0.7, 'walls_ext': 0.55, 'floor': 0.75, 'roof': 0.5, 'foundation': 0.5}
DENSITY_NAME = (('lawn', 0.4), ('driveway', 0.5), ('sidewalk', 0.5), ('curb', 0.5), ('patio', 0.6),
                ('porch', 0.6), ('front_walk', 0.6), ('bed0', 0.5), ('bed1', 0.5))
MIN_PX = 2.5  # an island narrower than this many texels borrows its light from a neighbour
PARK_PX = 4  # borrowing faces wait out the bake at this many texels from the atlas's top right corner
PENDING = []  # borrow mappings to apply once the bake is done
NO_BORROW_ROLES = ('curtain',)  # pleats face every way; the wall behind a curtain is in its shadow


def _density(ob):
    f = DENSITY_ROLE.get(ob.get('role'))
    if f:
        return f
    for prefix, k in DENSITY_NAME:
        if ob.name.startswith(prefix):
            return k
    return 1.0


def _uv_islands(bm, uvl):
    """Faces grouped into UV islands (connected through edges whose UVs match on both sides)."""
    parent = list(range(len(bm.faces)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for e in bm.edges:
        ls = e.link_loops
        if len(ls) != 2:
            continue
        l1, l2 = ls
        a1, b1 = l1[uvl].uv, l1.link_loop_next[uvl].uv
        a2, b2 = l2[uvl].uv, l2.link_loop_next[uvl].uv
        if (a1 - b2).length_squared < 1e-12 and (b1 - a2).length_squared < 1e-12:
            ra, rb = find(l1.face.index), find(l2.face.index)
            if ra != rb:
                parent[ra] = rb
    groups = {}
    for f in bm.faces:
        groups.setdefault(find(f.index), []).append(f)
    return list(groups.values())


def _bbox(faces, uvl):
    us = [l[uvl].uv.x for f in faces for l in f.loops]
    vs = [l[uvl].uv.y for f in faces for l in f.loops]
    return min(us), min(vs), max(us), max(vs)


def _unwrap_built(built, res, margin_px):
    """Smart UV Project, then pack only the islands that are wide enough to hold their own light.
    Thin islands (trim edges, bevels, cabinet frame strips) would get less than a texel and pick up
    their neighbours' light in the atlas; instead each of their faces is mapped onto the nearest
    large face that looks the same way, usually the surface it sits on. Returns those mappings,
    applied once the large faces have their final place in the atlas."""
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    bpy.ops.object.select_all(action='DESELECT')
    for ob in built:
        ob.data.uv_layers.active = ob.data.uv_layers['Lightmap']
        ob.select_set(True)
    bpy.context.view_layer.objects.active = built[0]
    ts = bpy.context.scene.tool_settings
    ts.use_uv_select_sync = True
    ts.mesh_select_mode = (False, False, True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(72), island_margin=0.0, area_weight=0.0,
                             correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.average_islands_scale()
    data = []  # (ob, bm, uvl, islands, bboxes)
    for ob in built:
        bm = bmesh.from_edit_mesh(ob.data)
        bm.faces.ensure_lookup_table()
        uvl = bm.loops.layers.uv['Lightmap']
        f = _density(ob)
        if f != 1.0:
            for face in bm.faces:
                for l in face.loops:
                    l[uvl].uv = l[uvl].uv * f
        isl = _uv_islands(bm, uvl)
        data.append((ob, bm, uvl, isl, [_bbox(g, uvl) for g in isl]))
    # how big a UV unit will be once packed: iterate, since dropping thin islands frees room
    eff = 0.7
    small = None
    px = 1.0
    for _ in range(4):
        tot = 0.0
        for ob, bm, uvl, isl, bbs in data:
            for i, (u0, v0, u1, v1) in enumerate(bbs):
                if small is not None and (ob.name, i) in small:
                    continue
                m = margin_px / max(px, 1e-9)
                tot += (u1 - u0 + 2 * m) * (v1 - v0 + 2 * m)
        px = res * math.sqrt(eff / max(tot, 1e-12))  # texels per UV unit before packing
        small = set()
        for ob, bm, uvl, isl, bbs in data:
            for i, (u0, v0, u1, v1) in enumerate(bbs):
                if min(u1 - u0, v1 - v0) * px < MIN_PX:
                    small.add((ob.name, i))
    # large faces as targets: per object, and for the whole atlas
    targets_all = []  # (ob, face index)
    verts_all, polys_all = [], []
    per_ob = {}
    for ob, bm, uvl, isl, bbs in data:
        mw = ob.matrix_world
        vs, ps, ids = [], [], []
        for i, g in enumerate(isl):
            if (ob.name, i) in small:
                continue
            for face in g:
                base = len(vs)
                vs.extend(mw @ v.co for v in face.verts)
                ps.append(list(range(base, base + len(face.verts))))
                ids.append(face.index)
                b2 = len(verts_all)
                verts_all.extend(vs[base:])
                polys_all.append(list(range(b2, b2 + len(face.verts))))
                targets_all.append((ob, face.index))
        if ps:
            per_ob[ob.name] = (BVHTree.FromPolygons(vs, ps), ids)
    tree_all = BVHTree.FromPolygons(verts_all, polys_all) if polys_all else None
    remaps = []  # (ob, face index, [(target ob, target face index, [(k, w)...]) per loop])
    kept = moved = 0
    for ob, bm, uvl, isl, bbs in data:
        mw = ob.matrix_world
        nmat = mw.to_3x3().inverted().transposed()
        for i, g in enumerate(isl):
            if (ob.name, i) not in small:
                continue
            plan = []
            ok = ob.get('role') not in NO_BORROW_ROLES
            for face in (g if ok else []):
                c = mw @ face.calc_center_median()
                n = (nmat @ face.normal).normalized()
                hit = None
                for tree, ids, R, owner in ((per_ob.get(ob.name, (None, None))[0], per_ob.get(ob.name, (None, None))[1], 0.12, ob), (tree_all, None, 0.3, None)):
                    if tree is None:
                        continue
                    best = None
                    for loc, tn, idx, d in tree.find_nearest_range(c, R):
                        if tn is not None and tn.dot(n) >= 0.5 and (best is None or d < best[3]):
                            best = (loc, tn, idx, d)
                    if best:
                        tob, tfi = (owner, ids[best[2]]) if owner is not None else targets_all[best[2]]
                        hit = (tob, tfi)
                        break
                if hit is None:
                    ok = False
                    break
                plan.append((face.index, hit))
            if not ok:
                # nothing nearby looks the same way: keep the island, wide enough to hold its own light
                u0, v0, u1, v1 = bbs[i]
                cu, cv = (u0 + u1) / 2, (v0 + v1) / 2
                need = (MIN_PX + 0.5) / px
                su = max(1.0, need / max(u1 - u0, 1e-9))
                sv = max(1.0, need / max(v1 - v0, 1e-9))
                for face in g:
                    for l in face.loops:
                        uv = l[uvl].uv
                        l[uvl].uv = (cu + (uv.x - cu) * su, cv + (uv.y - cv) * sv)
                kept += 1
                continue
            moved += 1
            for fi, (tob, tfi) in plan:
                face = bm.faces[fi]
                face.select = False
                remaps.append((ob, fi, [mw @ l.vert.co for l in face.loops], tob, tfi))
    for ob, bm, uvl, isl, bbs in data:
        bm.select_mode = {'FACE'}
        bm.select_flush_mode()
        bmesh.update_edit_mesh(ob.data)
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='FRACTION', margin=margin_px / res,
                            shape_method='CONCAVE')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.object.mode_set(mode='OBJECT')
    print('[bake] thin islands: %d borrow light from a neighbour, %d kept (%.1f texels per UV unit est.)'
          % (moved, kept, px), flush=True)
    return remaps


def apply_pending():
    """After the bake: give the borrowing faces their final lightmap UVs."""
    _apply_remaps(PENDING)
    bad = 0
    for ob, fi, cos, tob, tfi in PENDING:
        lm = ob.data.uv_layers['Lightmap'].data
        for li in ob.data.polygons[fi].loop_indices:
            if not (math.isfinite(lm[li].uv.x) and math.isfinite(lm[li].uv.y)):
                lm[li].uv = (0.0, 0.0)
                bad += 1
    print('[bake] %d borrowing faces mapped onto their neighbours%s' % (len(PENDING), (', %d bad UVs' % bad) if bad else ''),
          flush=True)
    PENDING.clear()


def _apply_remaps(remaps):
    """Give each borrowed face the lightmap UVs of the nearest points on its target face."""
    from mathutils import Vector
    from mathutils.geometry import closest_point_on_tri, barycentric_transform
    for ob, fi, cos, tob, tfi in remaps:
        tme = tob.data
        tlm = tme.uv_layers['Lightmap'].data
        tp = tme.polygons[tfi]
        mw = tob.matrix_world
        tv = [mw @ tme.vertices[v].co for v in tp.vertices]
        tuv = [Vector((tlm[li].uv.x, tlm[li].uv.y, 0.0)) for li in tp.loop_indices]
        me = ob.data
        lm = me.uv_layers['Lightmap'].data
        p = me.polygons[fi]
        for k, li in enumerate(p.loop_indices):
            co = cos[k]
            best = None
            for j in range(1, len(tv) - 1):
                q = closest_point_on_tri(co, tv[0], tv[j], tv[j + 1])
                d = (q - co).length_squared
                if best is None or d < best[0]:
                    best = (d, q, j)
            _, q, j = best
            uv = barycentric_transform(q, tv[0], tv[j], tv[j + 1], tuv[0], tuv[j], tuv[j + 1])
            if not (math.isfinite(uv.x) and math.isfinite(uv.y)):
                # sliver triangle: take the UV of the target corner nearest to the point
                c = min(range(len(tv)), key=lambda m: (tv[m] - co).length_squared)
                uv = tuv[c]
            lm[li].uv = (uv.x, uv.y)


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
        remaps = _unwrap_built(built, res, margin_px) if built else []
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
        if remaps:
            share = min(share, 0.97)  # keep the parking corner free
        side = int(res * share)
        if built:
            for ob in built:
                lm = ob.data.uv_layers['Lightmap'].data
                for l in lm:
                    l.uv = l.uv * share
            # Borrowing faces must not bake into the texels they will read: during the bake they sit,
            # with no area, on a free corner of the atlas, and take their final UVs after it.
            park = ((res - PARK_PX) / res, (res - PARK_PX) / res)
            for ob, fi, cos, tob, tfi in remaps:
                lm = ob.data.uv_layers['Lightmap'].data
                for li in ob.data.polygons[fi].loop_indices:
                    lm[li].uv = park
            PENDING.extend(remaps)
        if parts:
            regions = [(side, 0, res - side, res - 2 * PARK_PX), (0, side, side, res - side)]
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
        bad = 0
        for ob in obs:
            for l in ob.data.uv_layers['Lightmap'].data:
                if not (math.isfinite(l.uv.x) and math.isfinite(l.uv.y)):
                    l.uv = (0.0, 0.0)
                    bad += 1
        if bad:
            print('[bake] WARNING %d lightmap UVs were not finite in %s' % (bad, a), flush=True)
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
        up = np.repeat(np.repeat(filled, 2, axis=0), 2, axis=1)
        ph, pw = lc.shape[0] - up.shape[0], lc.shape[1] - up.shape[1]
        if ph > 0 or pw > 0:  # odd sizes (1536 halves to 3, then 1)
            up = np.pad(up, ((0, max(ph, 0)), (0, max(pw, 0)), (0, 0)), mode='edge')
        up = up[:lc.shape[0], :lc.shape[1]]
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


def masked_blur(px, mask):
    """3x3 binomial blur over covered texels only. Islands are packed three texels apart, so light
    never mixes between unrelated surfaces; inside an island it takes the edge off sampling noise
    that the denoiser, with no albedo or normal to guide it, reads as texture."""
    k = np.array([1.0, 2.0, 1.0], dtype=np.float32)
    m = mask.astype(np.float32)
    acc = px * m[..., None]

    def conv(a):
        a = np.pad(a, [(1, 1), (1, 1)] + [(0, 0)] * (a.ndim - 2))
        a = k[0] * a[:-2] + k[1] * a[1:-1] + k[2] * a[2:]
        return k[0] * a[:, :-2] + k[1] * a[:, 1:-1] + k[2] * a[:, 2:]

    num = conv(acc)
    den = conv(m)
    out = px.copy()
    sel = mask & (den > 0)
    out[sel] = num[sel] / den[sel][:, None]
    return out


def save_pass(img, path, coverage=None, use_denoise=True):
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)[:, :, :3].copy()
    lum = px.max(axis=2)
    mask = lum > 1e-6 if coverage is None else coverage
    if use_denoise:
        px = masked_blur(px, mask)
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


def _joined(obs, name):
    """Copy every object of an atlas into one temporary mesh for baking. Cycles syncs the whole
    scene again for each object in a multi-object bake, so baking one joined copy per atlas
    replaces dozens of syncs per pass with one. The copy shares the materials and both UV sets;
    the baked image lands in the same atlas space the originals use."""
    bm = bmesh.new()
    mats = []
    slot_of = {}
    for ob in obs:
        v0 = len(bm.verts)
        f0 = len(bm.faces)
        bm.from_mesh(ob.data)
        bm.verts.ensure_lookup_table()
        bm.faces.ensure_lookup_table()
        new_verts = bm.verts[v0:]
        new_faces = bm.faces[f0:]
        bmesh.ops.transform(bm, matrix=ob.matrix_world, verts=new_verts)
        if ob.matrix_world.determinant() < 0:
            bmesh.ops.reverse_faces(bm, faces=new_faces)
        remap = []
        for slot in ob.material_slots:
            m = slot.material
            if m not in slot_of:
                slot_of[m] = len(mats)
                mats.append(m)
            remap.append(slot_of[m])
        if not remap:
            if None not in slot_of:
                slot_of[None] = len(mats)
                mats.append(None)
            remap.append(slot_of[None])
        for f in new_faces:
            f.material_index = remap[min(f.material_index, len(remap) - 1)]
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    for i, l in enumerate(me.uv_layers):
        l.active_render = (i == 0)
    j = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(j)
    return j


def bake_all(samples, res_scale, outdir, passes=None, join=True, atlases=None):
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
        if a and (atlases is None or a in atlases):
            groups.setdefault(a, []).append(ob)
    manifest = {'passes': {}, 'atlases': {}}
    import time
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
            t0 = time.time()
            bpy.ops.object.select_all(action='DESELECT')
            if join:
                targets = [_joined(obs, 'BAKE_JOINED')]
                was_hidden = [ob.hide_render for ob in obs]
                for ob in obs:
                    ob.hide_render = True
            else:
                targets = obs
            for ob in targets:
                ob.select_set(True)
            bpy.context.view_layer.objects.active = targets[0]
            bpy.ops.object.bake(type='DIFFUSE', pass_filter=PASSES[pname]['filt'], margin=6,
                                margin_type='EXTEND', use_clear=True, target='IMAGE_TEXTURES', uv_layer='Lightmap')
            if join:
                for ob, h in zip(obs, was_hidden):
                    ob.hide_render = h
                me = targets[0].data
                bpy.data.objects.remove(targets[0])
                bpy.data.meshes.remove(me)
            path = os.path.join(outdir, 'lm_%s_%s.png' % (a, pname))
            scale = save_pass(img, path)
            manifest['passes'][pname][a] = scale
            manifest['atlases'][a] = res
            bpy.data.images.remove(img)
            print('[bake] %s %s scale %.4f (%d objects, %.0f s)' % (pname, a, scale, len(obs), time.time() - t0), flush=True)
    with open(os.path.join(outdir, 'lightmaps.json'), 'w') as f:
        json.dump(manifest, f, indent=1)
    # drop bake nodes so they do not reach the export
    for m in bpy.data.materials:
        if m.node_tree and m.node_tree.nodes.get('BAKE_TARGET'):
            m.node_tree.nodes.remove(m.node_tree.nodes['BAKE_TARGET'])
    return manifest

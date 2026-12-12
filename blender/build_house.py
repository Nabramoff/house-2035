"""Build the static house from plan/*.json, bake lightmaps and export the GLB.

Run from the repo root (or `npm run assets:blender`):
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python blender/build_house.py -- [options]

Options:
  --stage shell|full     what to build (default full)
  --bake N               bake lightmaps with N samples (0 = skip, default 0)
  --preview N            render preview images with N samples (0 = skip)
  --cams a,b             preview cameras (default all)
  --no-export            skip the GLB export
  --save                 save blender/cache/house.blend for inspection
  --atlases a,b          bake only these atlases (testing)
  --passes a,b           bake only these passes (testing)
  --lm-out DIR           write lightmaps here instead of assets-src/lightmaps (testing)
  --no-join              bake each object separately (slow; the old path)
"""
import os
import sys
import json
import time
import argparse

import bpy

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'blender'))

from hf import util as U  # noqa: E402
from hf import mats, shell, scene  # noqa: E402


def parse():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument('--stage', default='full')
    ap.add_argument('--bake', type=int, default=0)
    ap.add_argument('--preview', type=int, default=0)
    ap.add_argument('--cams', default='')
    ap.add_argument('--no-export', action='store_true')
    ap.add_argument('--save', action='store_true')
    ap.add_argument('--res', type=float, default=1.0, help='lightmap resolution scale')
    ap.add_argument('--hour', type=float, default=16.0, help='preview sun time')
    ap.add_argument('--night', action='store_true', help='preview with lamps on and no sun')
    ap.add_argument('--atlases', default='')
    ap.add_argument('--passes', default='')
    ap.add_argument('--lm-out', default='')
    ap.add_argument('--no-join', action='store_true')
    return ap.parse_args(argv)


T0 = time.time()


def log(*a):
    print('[house %6.1fs]' % (time.time() - T0), *a, flush=True)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    U._collections.clear()
    mats._cache.clear()
    from hf import ph
    ph._cache.clear()


def build(stage):
    with open(os.path.join(ROOT, 'plan', 'house.json')) as f:
        plan = json.load(f)
    shell.init(plan)
    walls = shell.build_walls()
    log('walls', {k: len(v.data.polygons) for k, v in walls.items()})
    shell.build_baseboards(walls)
    shell.build_floors_ceilings()
    shell.build_openings()
    shell.build_roof_and_foundation()
    log('shell done')
    if stage == 'full':
        from hf import interior, wing, exterior, ph
        ph.init(ROOT)
        interior.build_all()
        log('great room and service rooms done')
        wing.build_all()
        log('bedroom wing done')
        exterior.build_all()
        log('site done')
        make_lamps(interior.LAMPS)
        n = 0
        for ob in bpy.data.objects:
            if ob.type == 'MESH' and ob.get('smooth'):
                U.shade_smooth(ob)
                n += 1
        log('lamps', len(interior.LAMPS), 'smoothed', n)
    return plan


def make_lamps(lamps):
    """Light objects for the night bake. They stay hidden in every other render."""
    import math
    warm = (1.0, 0.78, 0.56)
    for i, L in enumerate(lamps):
        kind = L['kind']
        if kind == 'spot':
            ld = bpy.data.lights.new('lamp%d' % i, 'SPOT')
            ld.spot_size = math.radians(110)
            ld.spot_blend = 0.65
            ld.shadow_soft_size = 0.03
        elif kind == 'area':
            ld = bpy.data.lights.new('lamp%d' % i, 'AREA')
            ld.shape = 'RECTANGLE'
            ld.size = L.get('sx', 1.0)
            ld.size_y = L.get('sz', 0.1)
        else:
            ld = bpy.data.lights.new('lamp%d' % i, 'POINT')
            ld.shadow_soft_size = L.get('r', 0.05)
        ld.energy = L['w']
        ld.color = warm
        ob = bpy.data.objects.new('lamp%d' % i, ld)
        ob.location = U.B(L['x'], L['y'], L['z'])
        ob['lamp'] = 1
        ob.hide_render = True
        U.coll('lights').objects.link(ob)


def orient_outward():
    """Box-built parts come out of the builders with their faces pointing inward. Cycles bakes from
    the face normal and three.js culls by winding, so every closed part with negative volume is
    turned right way out. Open surfaces (walls, floors, downloaded models) are left alone."""
    import bmesh
    fixed = parts = 0
    for ob in bpy.data.objects:
        if ob.type != 'MESH' or ob.get('uvmode') == 'keep':
            continue
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        bm.faces.ensure_lookup_table()
        seen = set()
        flip = []
        for f in bm.faces:
            if f.index in seen:
                continue
            comp = [f]
            seen.add(f.index)
            i = 0
            while i < len(comp):
                for e in comp[i].edges:
                    for y in e.link_faces:
                        if y.index not in seen:
                            seen.add(y.index)
                            comp.append(y)
                i += 1
            if not all(e.is_manifold for x in comp for e in x.edges):
                continue
            vol = sum(x.calc_center_median().dot(x.normal) * x.calc_area() for x in comp)
            if vol < -1e-9:
                flip.extend(comp)
                parts += 1
        if flip:
            bmesh.ops.reverse_faces(bm, faces=flip)
            bm.to_mesh(ob.data)
            ob.data.update()
            fixed += len(flip)
        bm.free()
    log('turned %d closed parts (%d faces) right way out' % (parts, fixed))


def texture_uvs():
    for ob in bpy.data.objects:
        if ob.type == 'MESH' and ob.get('uvmode', 'box') == 'box':
            U.box_uv(ob)


def preview(samples, cams, hour=16.0, night=False):
    from hf import bake
    bake.setup_cycles(samples)
    sc = bpy.context.scene
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 1280, 800
    sc.render.resolution_percentage = 100
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'None'
    sc.view_settings.exposure = 0.0
    if night:
        scene.world_color((0.01, 0.012, 0.02), 1.0)
        sun = None
        for ob in bpy.data.objects:
            if ob.get('lamp'):
                ob.hide_render = False
        sc.view_settings.exposure = 1.0
    else:
        scene.world_sky(strength=0.35, hour=hour)
        sun = scene.add_sun(hour, strength=3.2)
        sc.view_settings.exposure = 0.8
    for ob in bpy.data.objects:
        if ob.get('bakeonly'):
            ob.hide_render = True
        if ob.get('role') == 'glass':
            bake.ray_invisible(ob)
    outdir = os.path.join(ROOT, 'shots', 'blender')
    os.makedirs(outdir, exist_ok=True)
    names = [c for c in (cams.split(',') if cams else scene.PREVIEW_CAMS.keys())]
    for name in names:
        pos, tgt = scene.PREVIEW_CAMS[name]
        cam = scene.add_camera('cam_' + name, pos, tgt, lens=30 if name in ('street', 'backyard', 'aerial') else 22)
        sc.camera = cam
        sc.render.filepath = os.path.join(outdir, name + '.png')
        bpy.ops.render.render(write_still=True)
        log('preview', name)
    if sun:
        bpy.data.objects.remove(sun)
    for ob in bpy.data.objects:
        if ob.get('lamp'):
            ob.hide_render = True


def main():
    args = parse()
    reset()
    mats.init(ROOT)
    build(args.stage)
    orient_outward()
    texture_uvs()
    if args.preview:
        preview(args.preview, args.cams, args.hour, args.night)
    if args.bake:
        from hf import bake
        bake.unwrap_all(args.res)
        bake.bake_all(args.bake, args.res, args.lm_out or os.path.join(ROOT, 'assets-src', 'lightmaps'),
                      passes=[p for p in args.passes.split(',') if p] or None,
                      atlases=[a for a in args.atlases.split(',') if a] or None,
                      join=not args.no_join)
        bake.apply_pending()
    if args.save:
        os.makedirs(os.path.join(ROOT, 'blender', 'cache'), exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'blender', 'cache', 'house.blend'))
    if not args.no_export:
        from hf import export
        export.export_all(ROOT)
    log('done')


main()

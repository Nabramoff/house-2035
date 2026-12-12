"""Convert the Poly Haven HDRI into an LDR equirectangular backdrop for the web app.
  Blender -b --factory-startup --python blender/hdri_backdrop.py -- <hdri_id> [exposure] [sun_hour]
The image is rotated so the photographed sun sits where the scene's sun is at sun_hour
(three.js equirect convention: u = atan2(z, x) / 2pi + 0.5). Writes public/env/backdrop.jpg."""
import math
import os
import sys

import bpy
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'blender'))
from hf import scene as S  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
hid = argv[0] if argv else 'je_gray_park'
exposure = float(argv[1]) if len(argv) > 1 else 0.0
sun_hour = float(argv[2]) if len(argv) > 2 else 17.5
d = os.path.join(ROOT, 'assets-src', 'polyhaven', 'hdris', hid)
src = [f for f in os.listdir(d) if f.endswith('.hdr') or f.endswith('.exr')][0]
img = bpy.data.images.load(os.path.join(d, src))
img.scale(2048, 1024)
w, h = img.size
px = np.empty(w * h * 4, dtype=np.float32)
img.pixels.foreach_get(px)
px = px.reshape(h, w, 4)
lum = px[:, :, :3].sum(axis=2)
sy, sx = np.unravel_index(np.argmax(lum[h // 2:, :]), lum[h // 2:, :].shape)  # upper hemisphere (rows from bottom)
u_sun = (sx + 0.5) / w
dvec = S.sun_dir(sun_hour)
u_target = math.atan2(dvec.z, dvec.x) / (2 * math.pi) + 0.5
shift = int(round((u_target - u_sun) * w))
px = np.roll(px, shift, axis=1)
img.pixels.foreach_set(px.ravel())
sc = bpy.context.scene
sc.view_settings.view_transform = 'AgX'
sc.view_settings.look = 'None'
sc.view_settings.exposure = exposure
sc.render.image_settings.file_format = 'JPEG'
sc.render.image_settings.quality = 88
out = os.path.join(ROOT, 'public', 'env')
os.makedirs(out, exist_ok=True)
img.save_render(os.path.join(out, 'backdrop.jpg'), scene=sc)
print('wrote backdrop', hid, 'sun u %.3f -> %.3f' % (u_sun, u_target))

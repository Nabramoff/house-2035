"""World, sun, lamps and preview cameras. The compass and sun model match src/world/sun.ts."""
import math
import bpy
from mathutils import Vector

from . import util as U

# Compass: north is +z (the street side), east is -x. Latitude and date give an early-autumn day.
LAT = 31.0
DECL = 2.0
SOLAR_NOON = 13.33  # clock time of solar noon


def sun_angles(hour):
    """(azimuth from north, clockwise, degrees; elevation degrees) for a clock time."""
    h = math.radians(15.0 * (hour - SOLAR_NOON))
    lat, dec = math.radians(LAT), math.radians(DECL)
    el = math.asin(math.sin(lat) * math.sin(dec) + math.cos(lat) * math.cos(dec) * math.cos(h))
    az = math.atan2(math.sin(h), math.cos(h) * math.sin(lat) - math.tan(dec) * math.cos(lat)) + math.pi
    return math.degrees(az), math.degrees(el)


def sun_dir(hour):
    """Unit vector toward the sun in Three coords."""
    az, el = sun_angles(hour)
    a, e = math.radians(az), math.radians(el)
    return Vector((-math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e)))


def world_sky(strength=1.0, hour=15.0):
    w = bpy.data.worlds.get('World') or bpy.data.worlds.new('World')
    bpy.context.scene.world = w
    nt = w.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputWorld')
    bg = nt.nodes.new('ShaderNodeBackground')
    sky = nt.nodes.new('ShaderNodeTexSky')
    for t in ('MULTIPLE_SCATTERING', 'SINGLE_SCATTERING', 'NISHITA', 'HOSEK_WILKIE'):
        try:
            sky.sky_type = t
            break
        except Exception:
            continue
    if hasattr(sky, 'sun_disc'):
        sky.sun_disc = False
    az, el = sun_angles(hour)
    if hasattr(sky, 'sun_elevation'):
        sky.sun_elevation = math.radians(max(el, 2.0))
    if hasattr(sky, 'sun_rotation'):
        # Cycles: sun direction (Blender) = (-cos(el) sin(rot), cos(el) cos(rot), sin(el))
        d = sun_dir(hour)
        sky.sun_rotation = math.atan2(-d.x, -d.z)
    nt.links.new(sky.outputs['Color'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = strength
    nt.links.new(bg.outputs['Background'], out.inputs['Surface'])
    return w


def world_color(rgb=(0, 0, 0), strength=1.0):
    w = bpy.data.worlds.get('World') or bpy.data.worlds.new('World')
    bpy.context.scene.world = w
    nt = w.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputWorld')
    bg = nt.nodes.new('ShaderNodeBackground')
    bg.inputs['Color'].default_value = (rgb[0], rgb[1], rgb[2], 1)
    bg.inputs['Strength'].default_value = strength
    nt.links.new(bg.outputs['Background'], out.inputs['Surface'])
    return w


def add_sun(hour, strength=3.0, angle_deg=0.53, name='Sun'):
    ld = bpy.data.lights.new(name, 'SUN')
    ld.energy = strength
    ld.angle = math.radians(angle_deg)
    ob = bpy.data.objects.new(name, ld)
    U.coll('lights').objects.link(ob)
    d = sun_dir(hour)
    bd = Vector((d.x, -d.z, d.y))  # Three -> Blender direction
    ob.rotation_euler = (-bd).to_track_quat('-Z', 'Y').to_euler()
    return ob


def add_camera(name, pos, target, lens=22.0):
    cd = bpy.data.cameras.new(name)
    cd.lens = lens
    cd.sensor_width = 36
    cd.clip_start = 0.05
    cd.clip_end = 400
    ob = bpy.data.objects.new(name, cd)
    U.coll('cameras').objects.link(ob)
    p = U.B(*pos)
    t = U.B(*target)
    ob.location = p
    ob.rotation_euler = (t - p).to_track_quat('-Z', 'Y').to_euler()
    return ob


PREVIEW_CAMS = {
    'entry': ((14.3, 1.65, 8.9), (18.0, 1.2, 2.2)),
    'kitchen': ((14.2, 1.65, 4.6), (8.6, 1.0, 1.0)),
    'living': ((20.7, 1.65, 5.5), (16.2, 1.0, 0.6)),
    'dining': ((9.5, 1.65, 4.8), (15.5, 1.0, 1.0)),
    'hall': ((16.6, 1.65, 6.6), (22.4, 1.2, 6.6)),
    'garage': ((6.4, 1.65, 9.8), (1.6, 1.0, 4.2)),
    'street': ((15.0, 1.7, 26.0), (12.5, 1.6, 9.0)),
    'backyard': ((18.0, 1.7, -10.0), (14.0, 1.4, 2.0)),
    'aerial': ((-6.0, 24.0, 28.0), (12.5, 0.0, 5.0)),
    'office': ((19.0, 1.65, 7.6), (21.8, 1.0, 10.0)),
    'primary': ((22.0, 1.65, 5.6), (25.6, 0.9, 2.0)),
    'pbath': ((23.6, 1.65, 7.8), (24.8, 0.9, 10.2)),
    'hbath': ((17.0, 1.65, 7.4), (17.6, 0.8, 10.2)),
    'closet': ((23.8, 1.65, 6.2), (23.0, 1.3, 7.4)),
    'mudroom': ((8.2, 1.65, 6.4), (9.6, 0.9, 9.4)),
    'pantry': ((11.4, 1.65, 6.2), (11.4, 1.0, 8.3)),
}

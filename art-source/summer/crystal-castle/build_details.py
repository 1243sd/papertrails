"""Install, check and photograph the six reusable details on the wedding castle."""

import argparse
import json
import math
from pathlib import Path
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from crystal import rgba
from detail_entrance import build_entrance
from detail_geometry import make_kit
from detail_lantern import build_lantern
from detail_overlook_drapery import COLUMN_Y, dress_overlook, resize_overlook_arcade
from detail_silk_dressing import dress_castle_silk
from detail_spires import build_finial, build_spire
from detail_wedding import build_balustrade, build_columns


SPECS = (
    ('01-crystal-spire', 'DETAIL_01_CRYSTAL_SPIRE', build_spire),
    ('02-gothic-entrance', 'DETAIL_02_GOTHIC_ENTRANCE', build_entrance),
    ('03-wedding-columns', 'DETAIL_03_WEDDING_COLUMNS', build_columns),
    ('04-crystal-finial', 'DETAIL_04_CRYSTAL_FINIAL', build_finial),
    ('05-wedding-balustrade', 'DETAIL_05_WEDDING_BALUSTRADE', build_balustrade),
    ('06-crystal-lantern', 'DETAIL_06_CRYSTAL_LANTERN', build_lantern),
)


def vertices_in_bounds(obj):
    return [obj.matrix_world @ Vector(v) for v in obj.bound_box]


def bounds(points):
    return tuple(Vector([f(p[i] for p in points) for i in range(3)]) for f in (min, max))


def points_for(group):
    return [p for obj in group.all_objects if obj.type == 'MESH' for p in vertices_in_bounds(obj)]


def add_collection(parent, name):
    group = bpy.data.collections.new(name)
    parent.children.link(group)
    return group


def scene_object(group, name, data, location):
    obj = bpy.data.objects.new(name, data)
    obj.location = location
    group.objects.link(obj)
    return obj


def aim(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat('-Z', 'Y').to_euler()


def gallery_chandelier(owner, original, number, y, bottom):
    placement = Matrix.Translation((0, y, bottom)) @ Matrix.Rotation(math.pi, 4, 'Z') @ Matrix.Scale(.57, 4)
    for source in original.all_objects:
        lamp = source.copy()
        lamp.name = f'Procession gallery chandelier {number} | {source.name}'
        owner.objects.link(lamp)
        lamp.matrix_world = placement @ source.matrix_world


def export_gallery(path):
    gallery = bpy.data.collections['WEDDING_COLONNADE']
    gallery.instance_offset = (0, 17.55 * 1.15, 5.047 * 1.34)
    bpy.ops.export_scene.gltf(filepath=str(path),
                              export_format='GLB', collection=gallery.name, collection_center_mode='INSTANCE_OFFSET',
                              use_active_scene=True, export_yup=True, export_apply=True, export_animations=False,
                              export_extras=True, export_cameras=False, export_lights=False, export_image_format='NONE')


def apply_assets(scene, groups, kit):
    objects = bpy.data.objects
    castle = bpy.data.collections['CRYSTAL_CASTLE']
    applied = add_collection(castle, 'INSTALLED_CRYSTAL_DETAILS')
    archive = add_collection(castle, 'PREVIOUS_DETAIL_GEOMETRY')
    archive.hide_render = archive.hide_viewport = True
    bpy.data.materials['Wedding • ivory silk veil'].user_remap(kit.materials['silk'])

    def retire(obj):
        for group in list(obj.users_collection):
            group.objects.unlink(obj)
        archive.objects.link(obj)

    def install(index, label, point, scale=(1, 1, 1), turn=0):
        obj = scene_object(applied, label, None, point)
        obj.instance_type = 'COLLECTION'
        obj.instance_collection = groups[index]
        obj.rotation_euler.z = turn
        obj.scale = scale
        obj.empty_display_size = .18
        return obj

    shape = [bounds(points_for(group)) for group in groups]

    def replace(index, label, pieces):
        old_min, old_max = bounds([p for obj in pieces for p in vertices_in_bounds(obj)])
        new_min, new_max = shape[index]
        scale = Vector([(old_max[i] - old_min[i]) / (new_max[i] - new_min[i]) for i in range(3)])
        middle = Vector([(old_min[i] + old_max[i] - scale[i] * (new_min[i] + new_max[i])) / 2 for i in range(3)])
        for obj in pieces:
            retire(obj)
        return install(index, label, middle, scale)

    hero_spire = None
    for obj in list(bpy.data.collections['CRYSTAL_CROWNS'].objects):
        name = obj.name.removesuffix(' faceted crown')
        spire = name == 'Central spire' or 'spire shoulder' in name or 'high flank' in name
        unit = replace(0 if spire else 3, name + ' detailed crown', [obj])
        if name == 'Central spire':
            hero_spire = unit
    ridge = list(bpy.data.collections['CRYSTAL_RIDGE_CLUSTERS'].objects)
    for seat in (obj for obj in ridge if obj.name.endswith(' stone seat')):
        name = seat.name.removesuffix(' stone seat')
        replace(3, name + ' detailed finial', [obj for obj in ridge if obj.name.startswith(name + ' ')])
    for obj in list(bpy.data.collections['OPEN_CRYSTAL_WINGS'].objects):
        if obj.name.endswith(' crystal pinnacle'):
            replace(3, obj.name + ' detailed', [obj])

    for obj in list(objects):
        if obj.name.startswith('Main portal '):
            retire(obj)
    hero_portal = install(1, 'Main gate fitted Gothic detail', (0, -21.63, 6.70), (1.134, 1.16, 1.50))

    hero_columns = None
    for side, tag in ((-1, 'West'), (1, 'East')):
        install(2, tag + ' entrance wedding columns', (side * 12.16, -18.04, 6.725), (.82, .82, .87))
        columns = install(2, tag + ' garden wedding columns', (side * 32.6, -36.8, .167), (1.10, 1, 1.17))
        if side == 1:
            hero_columns = columns
        slab = objects[tag + ' forecourt gallery slab']
        low, high = bounds(vertices_in_bounds(slab))
        install(4, tag + ' gallery balcony veil', (side * 27.75, low.y + .31, high.z - .02), (.95, .86, .85))
    hero_rails = install(4, 'East wedding bridge-side balustrade', (12.22, -49.22, .167), (1, .88, .87), .11)
    install(4, 'West wedding bridge-side balustrade', (-12.22, -49.22, .167), (1, .88, .87), -.11)
    x, y = 40.05, -36.75
    kit.finish(kit.loft(applied, 'Garden finial pearl pedestal', x, y,
                        ((.14, .87), (.235, .90), (.36, .80), (.43, .67), (.72, .65), (.84, .78), (.985, .74)), sides=8),
               kit.materials['pearl'])
    kit.finish(kit.loft(applied, 'Garden finial pedestal gold trim', x, y,
                        ((.813, .747), (.835, .794), (.873, .785), (.896, .759)), sides=8), kit.materials['gold'])
    hero_finial = install(3, 'East foreground garden finial', (x, y, .98), (.88, .88, .88))

    def light(name, point, energy):
        data = bpy.data.lights.new(name, 'POINT')
        data.color, data.energy, data.shadow_soft_size = (1, .61, .32), energy, .27
        scene_object(applied, name, data, point)

    z_lamp = shape[5][1].z
    corridor = bpy.data.collections['REAR_LAKE_OVERLOOK']
    colonnade = dress_overlook(kit, corridor)
    stonework = add_collection(colonnade, 'COLONNADE_ARCHES')
    columns = bpy.data.collections['COLONNADE_COLUMNS']
    for obj in list(corridor.objects):
        if 'procession colonnade' in obj.name:
            destination = columns
        elif obj.name.startswith(('Rear procession gallery ', 'Procession gallery rib', 'Procession gallery gilt arch',
                                   'Procession gallery crystal crown')) or 'perimeter gallery overhead moulding' in obj.name:
            destination = stonework
        else:
            continue
        destination.objects.link(obj)
        corridor.objects.unlink(obj)
    corridor_lights = add_collection(colonnade, 'COLONNADE_LIGHTING')
    for i in (1, 3, 5):
        prefix = f'Procession gallery small pendant {i} '
        for old in [o for o in objects if o.name.startswith(prefix)]:
            retire(old)
        y = COLUMN_Y[i - 1]
        bottom = (5.047 + 4.29) * 1.34 - .57 * z_lamp
        gallery_chandelier(corridor_lights, groups[5], i, y, bottom)
        light(f'Procession gallery candle light {i}', (0, y, bottom + .97), 29)
    hero_lantern = None
    for side, tag in ((-1, 'West'), (1, 'East')):
        x, y, z = side * 7.60, -23.77, 14.18
        bracket = [(x, -21.38, z + .48), (x, -21.84, z + .72), (x, -22.55, z + .68),
                   (x, -23.24, z + .52), (x, y, z - .025)]
        kit.finish(kit.tube(applied, tag + ' main gateway scroll bracket', bracket, .085, 12), kit.materials['gold'])
        kit.finish(kit.tube(applied, tag + ' main gateway bracket brace',
                            ((x, -21.48, z - .76), (x, -22.02, z - .67), (x, -22.63, z - .32), (x, -23.04, z + .43)),
                            .049, 10), kit.materials['gold_shadow'])
        lantern_base = z - z_lamp * 1.12
        fixture = install(5, tag + ' portal hanging lantern', (x, y, lantern_base), (1.12, 1.12, 1.12))
        light(tag + ' portal candle lighting', (x, y - .32, lantern_base + 1.84), 140)
        if side == 1:
            hero_lantern = fixture
        # Set the smaller lamps high inside two consecutive bays and leave the lower sightlines clear.
        for bay, raw_x in ((1, 33.16), (3, 39.40)):
            raw_y = -10.98 + side * .27 - 1.109
            wx = side * (1.425 * raw_x - 1.125)
            crown = (2.58 - .103 * (raw_x - 31) + 5.19) * 1.34
            floor = crown - z_lamp * .53
            install(5, f'{tag} crystal gallery lantern {bay}', (wx, 1.15 * raw_y, floor), (.53, .53, .53))
            light(f'{tag} gallery candle {bay}', (wx, 1.15 * raw_y - .17, floor + .98), 25)
    dress_castle_silk(kit, castle, add_collection, objects)
    bpy.context.view_layer.update()
    return (hero_spire, hero_portal, hero_columns, hero_finial, hero_rails, hero_lantern)


def camera(group, name, points, direction, aspect=1, margin=1.13, focus=None, span=None):
    lo, hi = bounds(points)
    center = (lo + hi) / 2
    target = Vector(focus) if focus is not None else center
    data = bpy.data.cameras.new(name)
    data.type, data.clip_end = 'ORTHO', 1600
    direction = Vector(direction).normalized()
    obj = scene_object(group, name, data, target + direction * max(11, (hi - lo).length * 1.53))
    aim(obj, target)
    basis = obj.rotation_euler.to_matrix()
    axis_x, axis_y = basis @ Vector((1, 0, 0)), basis @ Vector((0, 1, 0))
    if span is None:
        xx, yy = [[p.dot(axis) for p in points] for axis in (axis_x, axis_y)]
        obj.location += axis_x * ((min(xx) + max(xx)) / 2 - target.dot(axis_x))
        obj.location += axis_y * ((min(yy) + max(yy)) / 2 - target.dot(axis_y))
        span = max(max(xx) - min(xx), aspect * (max(yy) - min(yy))) * margin
    data.ortho_scale = span
    if direction.z > 0:
        lowest = obj.location.z - span * (abs(axis_x.z) + abs(axis_y.z) / aspect) / 2
        if lowest < .30:
            obj.location += direction * ((.30 - lowest) / direction.z)
    return obj


def sunset_sky(world, sun_direction):
    nodes, links = world.node_tree.nodes, world.node_tree.links
    background = next(node for node in nodes if node.type == 'BACKGROUND')
    incoming = nodes.new('ShaderNodeNewGeometry').outputs['Incoming']
    direction = nodes.new('ShaderNodeVectorMath')
    direction.operation = 'SCALE'
    direction.inputs['Scale'].default_value = -1
    links.new(incoming, direction.inputs[0])
    angles = nodes.new('ShaderNodeSeparateXYZ')
    links.new(direction.outputs['Vector'], angles.inputs[0])

    def remap(signal, low, high):
        ramp = nodes.new('ShaderNodeMapRange')
        ramp.interpolation_type = 'SMOOTHERSTEP'
        ramp.inputs['From Min'].default_value = low
        ramp.inputs['From Max'].default_value = high
        links.new(signal, ramp.inputs['Value'])
        return ramp.outputs['Result']

    def multiply(a, b):
        op = nodes.new('ShaderNodeMath')
        op.operation = 'MULTIPLY'
        links.new(a, op.inputs[0])
        links.new(b, op.inputs[1])
        return op.outputs[0]

    def tint(base, strength, color, operation):
        mix = nodes.new('ShaderNodeMixRGB')
        mix.blend_type = operation
        links.new(strength, mix.inputs[0])
        links.new(base, mix.inputs[1])
        mix.inputs[2].default_value = color
        return mix.outputs[0]

    gradient = nodes.new('ShaderNodeValToRGB')
    stops = ((0, '4E414F'), (.18, 'ED9864'), (.31, 'E99276'), (.55, 'A16E8B'), (.79, '6175A1'), (1, '405382'))
    gradient.color_ramp.elements[0].color = rgba(stops[0][1])
    gradient.color_ramp.elements[1].color = rgba(stops[-1][1])
    for pos, color in stops[1:-1]:
        gradient.color_ramp.elements.new(pos).color = rgba(color)
    gradient.color_ramp.interpolation = 'EASE'
    links.new(remap(angles.outputs['Z'], -.16, .62), gradient.inputs['Fac'])

    stretch = nodes.new('ShaderNodeVectorMath')
    stretch.operation = 'MULTIPLY'
    stretch.inputs[1].default_value = (1.6, 1.6, 6.4)
    links.new(direction.outputs[0], stretch.inputs[0])
    cloud = nodes.new('ShaderNodeTexNoise')
    cloud.inputs['Scale'].default_value = 3.35
    cloud.inputs['Detail'].default_value = 2.8
    cloud.inputs['Roughness'].default_value = .63
    links.new(stretch.outputs[0], cloud.inputs['Vector'])
    cloud_alpha = multiply(remap(cloud.outputs['Fac'], .55, .77), remap(angles.outputs['Z'], .045, .20))
    sky = tint(gradient.outputs['Color'], cloud_alpha, rgba('FBC3AC'), 'MIX')

    toward_sun = nodes.new('ShaderNodeVectorMath')
    toward_sun.operation = 'DOT_PRODUCT'
    toward_sun.inputs[1].default_value = sun_direction
    links.new(direction.outputs[0], toward_sun.inputs[0])
    sky = tint(sky, remap(toward_sun.outputs['Value'], .942, 1), (.84, .285, .047, 1), 'ADD')
    sky = tint(sky, remap(toward_sun.outputs['Value'], .99994, .99998), (9, 5.1, 1.35, 1), 'ADD')
    links.new(sky, background.inputs['Color'])
    background.inputs['Strength'].default_value = .68


def sunset_ridges(sunset):
    target = add_collection(sunset.collection, 'OVERLOOK_DISTANT_RIDGES')
    for source in bpy.data.collections['REVIEW_BACKGROUND_SUMMER_RIDGES'].objects:
        if source.name != 'summer-golden-peak':
            target.objects.link(source)
            continue
        peak = source.copy()
        peak.name = 'Overlook golden-lit snow peaks'
        peak.data = source.data.copy()
        peak.data.materials[0] = source.data.materials[0].copy()
        target.objects.link(peak)
        graph = peak.data.materials[0].node_tree
        light = next(n for n in graph.nodes if n.type == 'EMISSION')
        color = light.inputs['Color'].links[0].from_socket
        separate = graph.nodes.new('ShaderNodeSeparateColor')
        graph.links.new(color, separate.inputs[0])
        warmth = graph.nodes.new('ShaderNodeMath')
        warmth.operation = 'SUBTRACT'
        graph.links.new(separate.outputs['Red'], warmth.inputs[0])
        graph.links.new(separate.outputs['Blue'], warmth.inputs[1])
        mask = graph.nodes.new('ShaderNodeMapRange')
        mask.interpolation_type = 'SMOOTHERSTEP'
        mask.inputs['From Min'].default_value = .16
        mask.inputs['From Max'].default_value = .69
        graph.links.new(warmth.outputs[0], mask.inputs['Value'])
        brighten = graph.nodes.new('ShaderNodeMixRGB')
        brighten.blend_type = 'ADD'
        brighten.inputs[2].default_value = (1.46, .415, .021, 1)
        graph.links.new(mask.outputs['Result'], brighten.inputs[0])
        graph.links.new(color, brighten.inputs[1])
        graph.links.new(brighten.outputs[0], light.inputs['Color'])


def lookout_views(review):
    floor = 5.047 * 1.34
    terrace = bpy.data.collections['REAR_LAKE_OVERLOOK']
    points = points_for(terrace) + points_for(bpy.data.collections['DETACHED_LAKE_PAVILIONS'])
    exterior = points + [Vector((x, -15, z)) for x in (-36, 36) for z in (0, 31)]
    plan_points = points + [Vector((0, -20, 64))]
    plan = camera(review, 'Rear overlook plan', plan_points, (0, -.016, 1), aspect=1.48,
                  focus=(0, 32, 0), span=166)
    overview = camera(review, 'Rear garden and crystal pavilions', exterior, (.36, 1, .52),
                      aspect=1.48, focus=(0, 34, 15), span=171)
    island_focus = Vector((50, 56.9, 3.5))
    low_island = camera(review, 'Low island and stair bridge', [island_focus + Vector((x, 0, 0)) for x in (-18, 18)],
                        (.17, 1, .31), aspect=1.48, focus=island_focus, span=54)

    sunset = bpy.data.scenes.new('Sunset from the lake overlook')
    sunset.unit_settings.system = 'METRIC'
    sunset.collection.children.link(bpy.data.collections['CRYSTAL_CASTLE'])
    sunset_ridges(sunset)
    sunset.collection.objects.link(bpy.data.objects['Review lake surface'])
    stage = add_collection(sunset.collection, 'OVERLOOK_SUNSET_STUDIO')
    sunset.world = bpy.data.worlds.new('Overlook golden-hour sky')
    sunset_direction = Vector((.225, .967, .129)).normalized()
    sunset_sky(sunset.world, sunset_direction)
    sun = bpy.data.lights.new('Overlook late amber sun', 'SUN')
    sun.color, sun.energy, sun.angle = (1, .52, .24), 1.39, math.radians(2.0)
    aim(scene_object(stage, sun.name, sun, sunset_direction * 100), (0, 0, 0))
    for x in (-20.75, 20.75):
        bounce = bpy.data.lights.new('Pavilion warm reflected light', 'POINT')
        bounce.color, bounce.energy, bounce.shadow_soft_size = (1, .62, .31), 160, .27
        scene_object(stage, bounce.name, bounce, (x, 36.05, 10.15))

    def eye_view(name, position, target, lens, owner=stage):
        data = bpy.data.cameras.new(name)
        data.lens, data.clip_end = lens, 1450
        view = scene_object(owner, name, data, position)
        aim(view, target)
        return view

    panorama = eye_view('Rear overlook standing-height sunset', (0, 42.7, floor + 1.67),
                        (-22, 310, 25), 31)
    corridor = eye_view('From the chapel through the crystal gallery', (.20, 22.2, floor + 1.67),
                        (-.9, 50, floor + 2.53), 24)
    flowers = eye_view('Rear colonnade sheer fabric and flowers', (13.2, 34.7, 10.5),
                       (4.05, 36.2, 9.35), 43, review)
    complete_gallery = eye_view('Rear colonnade side bays', (12.7, 46.5, 11.7),
                                (3.0, 34.2, 9.12), 30, review)
    seating = eye_view('Lake pavilion seating', (59.85, 55.8, 2.41),
                       (59.7, 63.0, 2.68), 29, review)
    sunset.camera = panorama
    return (overview, plan, low_island, complete_gallery, flowers, seating), sunset, (panorama, corridor)


def configure_render(scene, size, samples=24, aspect=1):
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = samples
    scene.cycles.adaptive_threshold = .05
    scene.cycles.use_denoising = True
    scene.render.use_persistent_data = True
    scene.cycles.max_bounces = 8
    scene.cycles.transmission_bounces = 6
    scene.render.resolution_percentage = 100
    scene.render.resolution_x, scene.render.resolution_y = int(size * aspect), size
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGB'
    scene.render.film_transparent = False
    scene.view_settings.view_transform = 'AgX'


def castle_silk_views(review):
    aspect = 1.60
    front = camera(review, 'Castle main facade sheer ribbons',
                   [Vector((x, -18, z)) for x in (-75, 75) for z in (0, 63)], (0, -1, .22),
                   aspect=aspect, focus=(0, -6, 25), span=166)
    wings = []
    for side, tag in ((-1, 'West'), (1, 'East')):
        name = f'{tag} open wing ribbons'
        data = bpy.data.cameras.new(name)
        data.lens, data.clip_end = 233, 1100
        view = scene_object(review, name, data, bpy.data.objects['Opposite shore approach'].location)
        aim(view, (side * 52.8, -13.2, 7.62))
        wings.append(view)
    focus = Vector((59.8, 63.0, 4.0))
    pavilion = camera(review, 'Island pavilion garden ribbons', [focus + Vector((x, 0, 0)) for x in (-7, 7)],
                      (.44, -1, .19), aspect=aspect, focus=focus, span=21)
    return (front, *wings, pavilion)


def material_studio(scene):
    scene.world = bpy.data.worlds.new('Detail review dusk')
    bg = scene.world.node_tree.nodes.get('Background')
    bg.inputs['Color'].default_value = (.115, .143, .236, 1)
    bg.inputs['Strength'].default_value = .48
    stage = add_collection(scene.collection, 'DETAIL_ASSET_REVIEW_STUDIO')
    for label, color in (('soft warm key', (1, .77, .60)), ('cool sky fill', (.60, .72, 1)),
                         ('pale backlight', (1, .84, .95))):
        source = bpy.data.lights.new('Asset ' + label, 'AREA')
        source.color, source.shape = color, 'DISK'
        scene_object(stage, source.name, source, (0, 0, 0))
    return stage


def place_studio_lights(stage, points):
    lo, hi = bounds(points)
    target = (lo + hi) / 2
    size = max(hi - lo)
    for obj, direction, intensity, soft in zip((o for o in stage.objects if o.type == 'LIGHT'),
                                              ((-.67, -1, 1.30), (.87, -.30, .68), (.50, .92, 1.03)),
                                              (730, 330, 990), (1.16, .92, 1.21)):
        obj.location = target + Vector(direction) * size
        obj.data.energy, obj.data.size = size * size * intensity, size * soft
        aim(obj, target)


def render(scene, view, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    scene.camera = view
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True, scene=scene.name)


def sheet(paths, path, columns, cell):
    rows = math.ceil(len(paths) / columns)
    gutter = 14
    image = np.full((rows * (cell + gutter) + gutter, columns * (cell + gutter) + gutter, 4), .035, dtype=np.float32)
    image[:, :, 3] = 1
    for i, filename in enumerate(paths):
        tile = bpy.data.images.load(str(filename), check_existing=False)
        tile.scale(cell, cell)
        pixels = np.empty(cell * cell * 4, dtype=np.float32)
        tile.pixels.foreach_get(pixels)
        bpy.data.images.remove(tile)
        row, column = divmod(i, columns)
        x, y = gutter + column * (cell + gutter), gutter + (rows - 1 - row) * (cell + gutter)
        image[y:y + cell, x:x + cell] = pixels.reshape(cell, cell, 4)
    output = bpy.data.images.new(path.stem, width=image.shape[1], height=image.shape[0], alpha=False)
    output.pixels.foreach_set(image.ravel())
    output.filepath_raw = str(path)
    output.file_format = 'PNG'
    output.save()
    bpy.data.images.remove(output)


def export_and_check(library, groups, output, qa_path):
    sys.path.insert(0, str(qa_path))
    import qa_check

    report = {}
    bpy.context.window.scene = library
    bpy.context.view_layer.update()
    for (slug, _, _), group in zip(SPECS, groups):
        objects = [o for o in group.all_objects if o.type == 'MESH']
        result = qa_check.run(objects=[o.name for o in objects], profile='game', eps=.0002, uv=False)
        report[slug] = {'triangles': sum(o['tris'] for o in result['objects'].values()), **result}
        print(slug, len(objects), report[slug]['triangles'], 'tris', 'errors:', result['errors'], flush=True)
    (output / 'details-qa.json').write_text(json.dumps(report, indent=2), encoding='utf8')
    if any(not result['pass'] for result in report.values()):
        raise RuntimeError('Detail geometry failed QA. See details-qa.json.')
    destination = output / 'glb'
    destination.mkdir(exist_ok=True)
    for (slug, _, _), group in zip(SPECS, groups):
        bpy.ops.object.select_all(action='DESELECT')
        for obj in group.all_objects:
            obj.select_set(True)
        bpy.ops.export_scene.gltf(filepath=str(destination / (slug + '.glb')), export_format='GLB',
                                  use_selection=True, use_active_scene=True, export_yup=True, export_apply=True, export_animations=False,
                                  export_cameras=False, export_lights=False, export_image_format='NONE')
    bpy.ops.object.select_all(action='DESELECT')


ANGLES = (
    (('front', (0, -1, .08), None, None), ('three-quarter', (.62, -1, .24), None, None),
     ('side', (1, 0, .12), None, None), ('top', (.37, -.46, 1), (0, 0, 12), 10)),
    (('front', (0, -1, .04), None, None), ('three-quarter', (.66, -1, .09), None, None),
     ('arch-crown', (.18, -1, .03), (0, -1.04, 11.13), 5.6), ('rose-glazing', (.32, -1, .09), (0, -1.0, 13.65), 3.5)),
    (('front', (0, -1, .09), None, None), ('three-quarter', (.45, -1, .12), None, None),
     ('silk-folds', (.34, -1, .10), (0, -.25, 3.25), 3.1), ('rose-petals', (-.23, -1, .23), (-2.06, -.48, 3.79), .86)),
    (('front', (0, -1, .09), None, None), ('side', (1, 0, .08), None, None),
     ('three-quarter', (.55, -1, .15), None, None), ('facets', (.42, -1, .07), (0, 0, 1.85), 1.48)),
    (('front', (0, -1, .10), None, None), ('side', (1, -.08, .15), None, None),
     ('three-quarter', (.61, -1, .24), None, None), ('stone-balusters', (.35, -1, .08), (.90, 0, .65), 1.26),
     ('silk-folds', (.38, -1, .15), (-.66, -.37, 1.0), 1.8)),
    (('front', (0, -1, .08), None, None), ('side', (1, 0, .08), None, None),
     ('three-quarter', (.52, -1, .14), None, None), ('glass-joints', (.80, -1, .07), (-.32, -.42, 1.95), .72),
     ('warm-core', (.35, -1, 0), (0, 0, 1.69), 1.17), ('crystal-drops', (.40, -1, -.12), (0, 0, .52), .97)),
)


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument('output', type=Path)
    cli.add_argument('--qa-scripts', type=Path, required=True)
    cli.add_argument('--only', nargs='+', choices=('hero', 'angles', 'castle', 'plants', 'shoreline', 'overlook', 'silk', 'low-islands', 'export'),
                     default=('hero', 'angles', 'castle', 'plants', 'shoreline', 'overlook', 'silk'))
    cli.add_argument('--hero-modules', nargs='+', choices=[slug for slug, _, _ in SPECS])
    cli.add_argument('--angle-modules', nargs='+', choices=[slug for slug, _, _ in SPECS])
    args = cli.parse_args(sys.argv[sys.argv.index('--') + 1:])
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    pictures = output / 'render' / 'details'
    scene = bpy.context.scene
    library = bpy.data.scenes.new('Editable detail assets')
    library.unit_settings.system = 'METRIC'
    kit = make_kit()
    groups = []
    for slug, name, builder in SPECS:
        group = add_collection(library.collection, name)
        builder(kit, group)
        group.asset_mark()
        groups.append(group)
    bpy.context.window.scene = library
    bpy.context.view_layer.update()
    source_points = [points_for(group) for group in groups]
    export_and_check(library, groups, output, args.qa_scripts)
    if args.only == ['export']:
        return

    bpy.context.window.scene = scene
    heroes = apply_assets(scene, groups, kit)
    resize_overlook_arcade()
    if 'overlook' in args.only:
        export_gallery(output / 'glb' / 'wedding-colonnade.glb')
    review = add_collection(scene.collection, 'DETAIL_REVIEW_CAMERAS')
    directions = ((.48, -1, .10), (.11, -1, .08), (.40, -1, .11), (.46, -1, .16), (.45, -1, .25), (.30, -1, .07))
    views = []
    for (slug, _, _), instance, points, direction in zip(SPECS, heroes, source_points, directions):
        transform = instance.matrix_world
        views.append(camera(review, slug, [transform @ p for p in points], direction))

    plant_views = []
    for label, focus, vector, span in (
        ('lawn-flower-petals', (34.215, -35.075, .56), (-.30, -1, .88), 3.10),
        ('lawn-curved-grass', (14.3, -37.05, .59), (.20, -1, .47), .92),
    ):
        plant_views.append(camera(review, label, [Vector(focus)], vector, focus=focus, span=span))

    scene_objects = list(bpy.data.collections['CRYSTAL_CASTLE'].all_objects)
    visible = [p for obj in scene_objects if obj.type == 'MESH'
               and not any(g.name == 'PREVIOUS_DETAIL_GEOMETRY' for g in obj.users_collection)
               and not obj.name.startswith(('Opposite shore', 'Bridge deck', 'West bridge', 'East bridge', 'West receiving', 'East receiving', 'West lake arrival', 'East lake arrival'))
               for p in vertices_in_bounds(obj)]
    castle_cameras = [camera(review, 'Castle ' + label, visible, vector, aspect=1.41, margin=1.09)
                      for label, vector in (('front', (0, -1, .12)), ('back', (0, 1, .14)), ('left', (-1, 0, .13)),
                                            ('right', (1, 0, .13)), ('top', (0, -.001, 1)))]
    shoreline = [
        camera(review, 'shoreline-plan', [Vector((0, -18, z)) for z in (0, 70)], (0, -.006, 1),
               aspect=1.41, focus=(0, -18, 0), span=158),
        camera(review, 'shoreline-east-bank', [Vector((44.5, -42.5, .25))], (.46, -1, .38),
               aspect=1.41, focus=(44.5, -42.5, .25), span=14.8),
    ]
    overlook, sunset, sunset_views = lookout_views(review)
    silk_views = castle_silk_views(review)
    library_stage = material_studio(library)
    angle_views = [[camera(library_stage, f'{slug} {name}', points, vector, focus=focus, span=span)
                    for name, vector, focus, span in variants]
                   for (slug, _, _), points, variants in zip(SPECS, source_points, ANGLES)]
    library.camera = angle_views[0][0]
    scene.camera = bpy.data.objects['Castle and bridge overview']
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(HERE / 'summer-crystal-castle-details.blend'), compress=True)

    if 'silk' in args.only:
        configure_render(scene, 780, samples=22, aspect=1.60)
        for view, slug in zip(silk_views, ('castle-front-ribbons', 'west-arches-ribbons', 'east-arches-ribbons', 'island-pavilion-ribbons')):
            render(scene, view, output / 'render' / 'silk' / (slug + '.png'))
    if 'overlook' in args.only or 'low-islands' in args.only:
        glance = output / 'render' / 'overlook'
        configure_render(scene, 768, samples=22, aspect=1.48)
        for view, slug in zip(overlook, ('crystal-pavilions', 'rear-terrace-plan', 'low-island-and-steps',
                                        'decorated-colonnade', 'colonnade-sheer-and-flowers', 'pavilion-seating')):
            if 'overlook' not in args.only and slug.startswith(('decorated-colonnade', 'colonnade-sheer')):
                continue
            render(scene, view, glance / (slug + '.png'))
    if 'low-islands' in args.only and 'silk' not in args.only:
        configure_render(scene, 780, samples=22, aspect=1.60)
        render(scene, silk_views[0], glance / 'castle-and-low-pavilion-islands.png')
    if 'overlook' in args.only:
        configure_render(sunset, 782, samples=24, aspect=1.60)
        for view, slug in zip(sunset_views, ('sunset-eye-level', 'procession-gallery')):
            render(sunset, view, glance / (slug + '.png'))
    if 'shoreline' in args.only:
        configure_render(scene, 768, samples=20, aspect=1.41)
        for view in shoreline:
            render(scene, view, output / 'render' / 'castle' / (view.name + '.png'))
    if 'plants' in args.only:
        configure_render(scene, 1024)
        for view in plant_views:
            render(scene, view, pictures / (view.name + '.png'))
    if 'hero' in args.only:
        configure_render(scene, 1024)
        files = []
        for (slug, _, _), view in zip(SPECS, views):
            path = pictures / f'{slug}.png'
            if not args.hero_modules or slug in args.hero_modules:
                render(scene, view, path)
            files.append(path)
        if all(file.exists() for file in files):
            sheet(files, pictures / 'detail-overview.png', 2, 630)
    if 'castle' in args.only:
        configure_render(scene, 660, samples=18, aspect=1.41)
        for view in castle_cameras:
            render(scene, view, output / 'render' / 'castle' / (view.name.removeprefix('Castle ') + '.png'))
    if 'angles' in args.only:
        configure_render(library, 544, samples=16)
        for (slug, _, _), group, points, variants in zip(SPECS, groups, source_points, angle_views):
            if args.angle_modules and slug not in args.angle_modules:
                continue
            for other in groups:
                other.hide_render = other != group
            place_studio_lights(library_stage, points)
            for view in variants:
                label = view.name.removeprefix(slug + ' ')
                render(library, view, pictures / 'angles' / slug / (label + '.png'))


if __name__ == '__main__':
    main()

"""Check each Blender collection and render contact sheets for the summer core assets."""

import argparse
import json
from pathlib import Path
import sys

import bpy
import numpy as np
from mathutils import Vector


parser = argparse.ArgumentParser()
parser.add_argument('output', type=Path)
parser.add_argument('--qa-scripts', type=Path)
parser.add_argument('--skip-renders', action='store_true')
args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
args.output.mkdir(parents=True, exist_ok=True)

scene = bpy.context.scene
modules = {
    'castle': ['Castle Sanctuary'], 'bridge': ['Ceremony Bridge'], 'courtyard': ['Front Courtyard'],
    'stage': ['Main Stage'], 'arches': ['Wedding Arch'], 'vows': ['Vow Arch'], 'shore': ['Lake Shore'],
    'mountains': ['Mountain Range', 'Golden Snow Peak'], 'water': ['Lake Surface'],
}
mesh_groups = {name: [obj for label in labels for obj in bpy.data.collections[label].objects if obj.type == 'MESH']
               for name, labels in modules.items()}

if args.qa_scripts:
    sys.path.insert(0, str(args.qa_scripts))
    import qa_check

    report = {}
    for name, objects in mesh_groups.items():
        results = qa_check.run(objects=[obj.name for obj in objects], profile='render', uv=False)
        report[name] = results
        print(f"{name}: {len(results['errors'])} geometry findings, {len(results['warnings'])} notes", flush=True)
    (args.output / 'mesh-qa.json').write_text(json.dumps(report, indent=2), encoding='utf-8')

if args.skip_renders:
    sys.exit(0)


def stage_object(name, data):
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    return obj


def view(camera, loc, target):
    camera.location = loc
    camera.rotation_euler = (Vector(target) - camera.location).to_track_quat('-Z', 'Y').to_euler()


def bounds(objects):
    points = [obj.matrix_world @ Vector(point) for obj in objects for point in obj.bound_box]
    minimum = Vector(tuple(min(p[i] for p in points) for i in range(3)))
    maximum = Vector(tuple(max(p[i] for p in points) for i in range(3)))
    return (minimum + maximum) * .5, max(maximum - minimum)


scene.render.engine = 'CYCLES'
scene.cycles.samples = 8
scene.cycles.use_denoising = True
scene.render.resolution_x, scene.render.resolution_y = width, height = 420, 315
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.film_transparent = True
scene.view_settings.view_transform = 'Standard'
scene.world = bpy.data.worlds.new('Pale dawn')
scene.world.use_nodes = True
background = scene.world.node_tree.nodes.get('Background')
background.inputs['Color'].default_value = (.47, .61, .84, 1)
background.inputs['Strength'].default_value = .64
sun = stage_object('QA dawn', bpy.data.lights.new('QA dawn', type='SUN'))
sun.data.energy, sun.data.color, sun.data.angle = 2.15, (1, .77, .50), .065
view(sun, (-21, -15, 18), (0, 0, 0))
chandelier = stage_object('QA chandelier', bpy.data.lights.new('QA chandelier', type='POINT'))
chandelier.location = (0, 34.18, 4.4)
chandelier.data.energy, chandelier.data.color, chandelier.data.shadow_soft_size = 165, (1, .72, .42), .45
camera = stage_object('QA camera', bpy.data.cameras.new('QA camera'))
camera.data.clip_end = 3000
scene.camera = camera

directions = {'front': (0, -1, .25), 'three-quarter': (.83, -1, .61), 'left': (-1, 0, .29),
              'back': (0, 1, .28), 'detail': (.65, -1, .65)}
detail_centers = {'castle': ((0, 28.15, 5.5), 5.9), 'bridge': ((1.62, -1, .38), 4.3),
                  'courtyard': ((10.14, 24.5, .30), 6.6), 'stage': ((0, 34.15, .095), 5.5),
                  'arches': ((2.76, -12.12, 4.34), 3.4), 'vows': ((0, 34.45, 2.85), 2.9),
                  'shore': ((-9, 18.1, -.37), 16),
                  'mountains': ((-57, 325, 28), 133)}


def contact_sheet(group, frames):
    images = []
    for frame in frames:
        image = bpy.data.images.load(str(frame), check_existing=False)
        pixels = np.empty(width * height * 4, dtype=np.float32)
        image.pixels.foreach_get(pixels)
        bpy.data.images.remove(image)
        rgba = pixels.reshape(height, width, 4)
        rgba[:, :, :3] = rgba[:, :, :3] * rgba[:, :, 3:] + np.array((.17, .215, .27)) * (1 - rgba[:, :, 3:])
        rgba[:, :, 3] = 1
        images.append(rgba)
    sheet_width = width * len(images) + 8 * (len(images) - 1)
    sheet = np.ones((height, sheet_width, 4), dtype=np.float32)
    sheet[:, :, :3] = (.073, .086, .10)
    for i, rgba in enumerate(images):
        start = i * (width + 8)
        sheet[:, start:start + width, :] = rgba
    image = bpy.data.images.new(group, width=sheet_width, height=height, alpha=True)
    image.pixels.foreach_set(sheet.ravel())
    image.filepath_raw = str(args.output / f'{group}-blender-review.png')
    image.file_format = 'PNG'
    image.save()
    bpy.data.images.remove(image)


for name, objects in mesh_groups.items():
    if name == 'water':
        continue
    chandelier.hide_render = name != 'castle'
    visible = objects + mesh_groups['water'] if name == 'shore' else objects
    for obj in scene.objects:
        if obj.type == 'MESH':
            obj.hide_render = obj not in visible
    midpoint, span = bounds(objects)
    frames = []
    for label, direction in directions.items():
        target, scale = (Vector(detail_centers[name][0]), detail_centers[name][1]) if label == 'detail' else (midpoint, span * 1.28)
        camera.data.type = 'ORTHO'
        camera.data.ortho_scale = scale
        view(camera, target + Vector(direction).normalized() * (scale * 1.75 + 4), target)
        frame = args.output / f'{name}-{label}.png'
        scene.render.filepath = str(frame)
        bpy.ops.render.render(write_still=True)
        frames.append(frame)
    contact_sheet(name, frames)

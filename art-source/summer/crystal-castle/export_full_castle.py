"""Export the approved, dressed castle as spatial batches for Three.js."""

import collections
import gzip
import json
import math
import shutil
import sys
from pathlib import Path

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from detail_overlook_drapery import resize_overlook_arcade

resize_overlook_arcade()
out = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
out.parent.mkdir(parents=True, exist_ok=True)
castle = bpy.data.collections['CRYSTAL_CASTLE']
sources = {obj.name for obj in castle.all_objects}
groups = collections.defaultdict(list)
lights = [(obj.name, tuple(obj.matrix_world.translation)) for obj in castle.all_objects if obj.type == 'LIGHT']
graph = bpy.context.evaluated_depsgraph_get()

def finish(name, obj_name):
    key = name.lower()
    if 'organza' in key or key.endswith(' • silk'):
        return 'silk'
    if 'gold' in key or 'champagne gold' in key:
        return 'gold'
    if ('lantern core' in key or key.endswith(' • warm')):
        return 'lamp'
    if 'lantern' in obj_name.lower() and ('glaz' in obj_name.lower() or 'glass' in key):
        return 'lantern-glass'
    if key.startswith('mat_window') or 'stained' in obj_name.lower() or (
            'window' in obj_name.lower() and key.endswith((' • ice', ' • rose', ' • lavender', ' • clear'))):
        return 'window'
    if key.startswith('mat_crystal') or key.endswith((' • clear', ' • lavender', ' • ice', ' • rose', 'luminous crystal')):
        return 'crystal'
    if 'limestone' in key or key.endswith((' • pearl', ' • ivory', ' • warm ivory stone')):
        return 'wall'
    if 'dressed plinth' in key or 'coping' in key or 'pearl paving' in key:
        return 'trim'
    if 'slate roof' in key or 'crystal pavement' in key or key.startswith('wedding aisle'):
        return 'roof'
    return 'other'

def mesh_contents(data):
    coordinates = np.empty(len(data.vertices) * 3, np.float32)
    data.vertices.foreach_get('co', coordinates)
    faces = collections.defaultdict(list)
    for poly in data.polygons:
        faces[poly.material_index].append((tuple(poly.vertices), poly.use_smooth))
    slots = tuple(data.materials)
    return coordinates.reshape(-1, 3), slots, faces

instances = []
for instance in graph.object_instances:
    obj = instance.object
    owner = instance.parent.original.name if instance.parent else ''
    if obj.type != 'MESH' or (obj.original.name not in sources and owner not in sources):
        continue
    original = obj.original
    data = obj.data.copy() if original.modifiers else original.data
    if not data.polygons:
        continue
    instances.append((original.name, owner, data, instance.matrix_world.copy()))

def render_mesh(data):
    names = [m.name.lower() for m in data.materials if m]
    floral = any('wedding flora' in name or name.endswith((' • petal_white', ' • petal_pink')) for name in names)
    ratio = .22 if floral and len(data.polygons) > 1200 else 1
    if len(data.polygons) > 5500 and ('gold locking ring' in data.name.lower() or 'silk swag' in data.name.lower()):
        ratio = .25
    if ratio == 1:
        return mesh_contents(data)
    proxy = bpy.data.objects.new('Temporary decorative LOD', data)
    bpy.context.scene.collection.objects.link(proxy)
    simplify = proxy.modifiers.new('Subpixel decorative detail', 'DECIMATE')
    simplify.ratio = ratio
    evaluated = proxy.evaluated_get(bpy.context.evaluated_depsgraph_get())
    processed = evaluated.to_mesh()
    try:
        return mesh_contents(processed)
    finally:
        evaluated.to_mesh_clear()
        bpy.data.objects.remove(proxy, do_unlink=True)

cache = {}
counts = collections.Counter()
total_triangles = 0
for name, owner, data, matrix in instances:
    if data.name not in cache:
        cache[data.name] = render_mesh(data)
    positions, slots, by_material = cache[data.name]
    transform = np.asarray(matrix, dtype=np.float32)
    points = positions @ transform[:3, :3].T + transform[:3, 3]
    x, y, z = points.mean(axis=0)
    cell = math.floor((x + 12) / 25), math.floor((y + 10) / 25)
    hero = (name.startswith('Finial elongated center crystal') and
            'open gallery row 1 pier 1' in owner)
    hero |= 'pavilion small crown crystal' in name and 'island' in name.lower()
    hero |= 'faceted crystal' in name and 'aisle crystal beacon' in name and (' 1 ' in name or ' 2 ' in name)
    for index, faces in by_material.items():
        material = slots[index]
        role = finish(material.name, name)
        tag = (owner + ' ' + name).strip() if role == 'crystal' and hero else ''
        key = (role, material.name, cell, tag)
        if len(by_material) > 1:
            used = sorted({vertex for face, _ in faces for vertex in face})
            indices = {vertex: local for local, vertex in enumerate(used)}
            groups[key].append((points[used], [(tuple(indices[v] for v in face), smooth) for face, smooth in faces]))
        else:
            groups[key].append((points, faces))
        counts[role] += len(faces)
        total_triangles += sum(len(face)-2 for face, _ in faces)

scene = bpy.data.scenes.new('Three.js castle export')
bpy.context.window.scene = scene
for (role, material, cell, tag), parts in groups.items():
    verts, faces, smoothing = [], [], []
    for coordinates, polygons in parts:
        start = len(verts)
        verts.extend(coordinates.tolist())
        for face, smooth in polygons:
            faces.append(tuple(start + index for index in face))
            smoothing.append(smooth)
    name = tag or f'{role} {cell[0]} {cell[1]} {material}'
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.polygons.foreach_set('use_smooth', smoothing)
    mesh.materials.append(bpy.data.materials[material])
    obj = bpy.data.objects.new(name, mesh)
    obj['opticalRole'] = role
    if tag:
        obj['opticalPrism'] = True
    scene.collection.objects.link(obj)
for index, (name, position) in enumerate(lights):
    obj = bpy.data.objects.new('Castle lamp ' + str(index + 1), None)
    obj.location = position
    obj['weddingLamp'] = name
    scene.collection.objects.link(obj)

assert counts['wall'] and counts['window'] and counts['crystal'] and counts['silk']
assert 180_000 < total_triangles < 2_650_000, total_triangles
# Use .bin for the gzip payload so HTTP servers leave decompression to the loader.
glb = out.with_suffix('') if out.suffix == '.bin' else out
bpy.ops.export_scene.gltf(filepath=str(glb), export_format='GLB', use_active_scene=True,
                         export_yup=True, export_extras=True, export_animations=False,
                         export_cameras=False, export_lights=False, export_image_format='NONE')
if glb != out:
    with glb.open('rb') as source, gzip.open(out, 'wb', compresslevel=6) as result:
        shutil.copyfileobj(source, result)
    glb.unlink()
print('CASTLE_WEB', json.dumps({'batches': len(groups), 'triangles': total_triangles,
                               'roles': counts, 'size': out.stat().st_size}))

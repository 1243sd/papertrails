"""Bake walking surfaces and walls from the detailed Blender castle."""

import json
import sys
from pathlib import Path

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
from detail_overlook_drapery import resize_overlook_arcade

resize_overlook_arcade()
out = Path(sys.argv[sys.argv.index('--') + 1])
root = bpy.data.collections['CRYSTAL_CASTLE']
floor_patterns = (
    'opposite shore arrival terrace', 'bridge deck and three open vaults',
    'continuous lakefront plaza lawn', 'lakefront plaza shallow limestone foundation',
    'crystal aisle pearl bedding', 'flights of entrance stairs', 'main entrance stair',
    'continuous staircase lawn', '03 stepped upper terrace', '04 upper castle platform',
    'sloping terrace walk', 'terminal stair', 'walkable terrace', 'walkable deck',
    'stepped pedestrian bridge deck', 'pavilion shallow octagonal floor', 'pavilion approach path',
    'procession gallery pearl pavement', 'chapel threshold'
)
wall_patterns = ('nave wall', 'transept mass', 'wing volume', 'gable wall', 'rear wall',
                 'wall return', 'open wing wall', 'chapel side', 'roof gable')
floors, walls, names = [], [], []
bpy.context.view_layer.update()
def save_triangle(target, points):
    for co in points:
        target.extend(round(value,4) for value in (co.x,co.z,-co.y))

for obj in root.all_objects:
    if obj.type != 'MESH' or any(c.name=='PREVIOUS_DETAIL_GEOMETRY' for c in obj.users_collection):
        continue
    name = obj.name.lower()
    is_floor = any(part in name for part in floor_patterns)
    is_wall = any(part in name for part in wall_patterns)
    if not is_floor and not is_wall:
        continue
    mesh = obj.data
    mesh.calc_loop_triangles()
    normals = obj.matrix_world.to_3x3().inverted().transposed()
    if is_floor:
        names.append(obj.name)
    for triangle in mesh.loop_triangles:
        normal = (normals @ triangle.normal).normalized()
        if is_floor and normal.z > .54:
            save_triangle(floors,[obj.matrix_world @ mesh.vertices[index].co for index in triangle.vertices])
        if is_wall and abs(normal.z) < .35:
            save_triangle(walls,[obj.matrix_world @ mesh.vertices[index].co for index in triangle.vertices])

assert len(floors)>2700 and len(walls)>0
out.write_text(json.dumps({'floors':floors,'walls':walls},separators=(',',':')),encoding='utf-8')
print('CASTLE_WALK',len(floors)//9,len(walls)//9,names)

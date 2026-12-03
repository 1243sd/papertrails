"""Prepare the approved bride and groom GLBs for the summer wedding scene.

Run in Blender background mode with -- BRIDE_GLB GROOM_GLB OUTPUT_DIRECTORY.
"""
from collections import defaultdict
import math
from pathlib import Path
import sys

import bpy
from mathutils import Matrix, Vector

bride_file, groom_file, output = map(Path, sys.argv[sys.argv.index('--') + 1:])
output.mkdir(parents=True, exist_ok=True)


def load(source):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(source))
    bpy.context.view_layer.update()
    for obj in list(bpy.context.scene.objects):
        if obj.type == 'MESH':
            world = obj.matrix_world.copy()
            obj.parent = None
            obj.data.transform(world)
            obj.matrix_world = Matrix.Identity(4)
    for obj in list(bpy.context.scene.objects):
        if obj.type != 'MESH' or obj.name == 'traveller__base_tab':
            bpy.data.objects.remove(obj, do_unlink=True)


def deform_arm(objects, rest, pose):
    rest = list(map(Vector, rest))
    pose = list(map(Vector, pose))
    source = [b - a for a, b in zip(rest, rest[1:])]
    target = [b - a for a, b in zip(pose, pose[1:])]
    rotations = [a.rotation_difference(b) for a, b in zip(source, target)]

    def locate(vertex):
        best = None
        for i, vector in enumerate(source):
            t = (vertex - rest[i]).dot(vector) / vector.length_squared
            t = min(1, max(0, t))
            center = rest[i] + t * vector
            distance = (vertex - center).length_squared
            if best is None or distance < best[0]:
                best = (distance, i, t, center)
        return best[1:]

    for obj in objects:
        obj.shape_key_add(name='Basis')
        key = obj.shape_key_add(name='Arm in arm')
        for vertex in obj.data.vertices:
            i, t, center = locate(vertex.co)
            # Blend at bends so the original paper cuff and the arm keep their thickness.
            start = rotations[i-1].slerp(rotations[i], .5) if i else rotations[0]
            end = rotations[i].slerp(rotations[i+1], .5) if i+1 < len(rotations) else rotations[i]
            rot = start.slerp(end, t)
            key.data[vertex.index].co = pose[i] + t * target[i] + rot @ (vertex.co - center)
        key.value = 0


def fit_groom(point):
    x, y, z = point
    def smooth(t):
        t = min(1, max(0, t))
        return t*t*(3-2*t)
    torso = smooth((z-.12)/.053) * (1-smooth((z-.354)/.04))
    waist = math.exp(-((z-.237)/.066)**2)
    width = .942 - torso*(.059+.039*waist) + .018*smooth((z-.385)/.045)
    rise = .037 * min(1, max(0, (z-.039)/.145))
    trim = .014 * min(1, max(0, (z-.184)/.191))
    scale = .69 / (.498 + .103*math.cos(.042) + .023)
    return (x*width*scale, y*(.976-.100*torso)*scale, (z+rise-trim)*scale)


def pose_groom():
    names = ['R tailored jacket sleeve', 'R ivory French cuff',
             'R folded paper hand', 'R thumb', 'R silver cufflink']
    rest = [fit_groom(p) for p in [
        (-.078,.011,.323), (-.103,.013,.311), (-.128,.011,.263),
        (-.137,.003,.229), (-.139,-.012,.202), (-.139,-.018,.181),
    ]]
    posed = [rest[0], rest[1], (-.122,.013,.352), (-.137,.006,.322),
             (-.119,-.049,.332), (-.103,-.070,.347)]
    deform_arm([bpy.data.objects[name] for name in names], rest, posed)


def pose_bride():
    rest = [(.100,-.007,.321), (.112,-.007,.301), (.127,-.006,.280),
            (.103,-.018,.250), (.087,-.019,.238)]
    posed = [rest[0], rest[1], (.124,.002,.272), (.139,-.022,.307),
             (.120,-.047,.338)]
    deform_arm([bpy.data.objects['Original limb | Puff sleeve L']], rest, posed)
    # The preview's display stand is removed, so put the slippers on the game floor.
    bottom = min(v.co.z for o in bpy.context.scene.objects for v in o.data.vertices)
    for obj in bpy.context.scene.objects:
        if obj.data.shape_keys:
            for key in obj.data.shape_keys.key_blocks:
                for point in key.data:
                    point.co.z -= bottom
        else:
            for vertex in obj.data.vertices:
                vertex.co.z -= bottom


def rig_legs(role):
    groom = role == 'groom'
    leg_x, leg_y = (.046, .006) if groom else (.031, 0)
    hip, knee, ankle = (.240, .136, .045) if groom else (.175, .100, .028)
    leg_parts = {}
    for side in ('L', 'R'):
        if groom:
            leg_parts[side] = [obj for obj in bpy.context.scene.objects
                if obj.name.startswith(tuple(f'{side} {name}' for name in (
                    'straight trouser leg', 'paper welt', 'polished Oxford',
                    'stitched Oxford', 'Oxford lace',
                )))]
        else:
            leg_parts[side] = [bpy.data.objects[name] for name in (
                f'Original limb | Socks and ribbon slippers {side}',
                f'Socks and ribbon slippers {side}',
            )]
    armature = bpy.data.armatures.new(role + ' walking skeleton')
    rig = bpy.data.objects.new(role + ' walking skeleton', armature)
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    for side, sign in (('L', 1), ('R', -1)):
        x = sign * leg_x
        points = [(x, leg_y, z) for z in (hip, knee, ankle)]
        points.append((x, leg_y, ankle - .022))
        parent = None
        for name, head, tail in zip(('thigh', 'shin', 'foot'), points, points[1:]):
            bone = armature.edit_bones.new(f'{role}_{side}_{name}')
            bone.head, bone.tail, bone.roll = head, tail, 0
            if parent:
                bone.parent = parent
                bone.use_connect = True
            parent = bone
    bpy.ops.object.mode_set(mode='OBJECT')

    def transition(z, center, width):
        t = min(1, max(0, .5 + (z - center) / width))
        return t*t*(3-2*t)

    for side, pieces in leg_parts.items():
        for obj in pieces:
            groups = [obj.vertex_groups.new(name=f'{role}_{side}_{name}')
                      for name in ('thigh', 'shin', 'foot')]
            shoe = groom and 'trouser' not in obj.name
            for vertex in obj.data.vertices:
                z = vertex.co.z
                top = 0 if shoe else transition(z, knee, .052 if groom else .037)
                foot = 1 if shoe else 0 if groom else 1 - transition(z, ankle+.004, .021)
                for group, weight in zip(groups, (top, 1 - top - foot, foot)):
                    if weight > 0:
                        group.add([vertex.index], weight, 'REPLACE')
            obj.parent = rig
            modifier = obj.modifiers.new('Walking skin', 'ARMATURE')
            modifier.object = rig


def export(role):
    batches = defaultdict(list)
    for obj in bpy.context.scene.objects:
        if obj.type != 'MESH' or obj.data.shape_keys or obj.parent:
            continue
        mobile_veil = bool(obj.get('veil_motion'))
        # Preserve each layer's transparent render order and its flutter strength.
        key = (tuple(obj.data.materials), mobile_veil, obj.get('veil_order'), obj.get('veil_strength'))
        batches[key].append(obj)
    bpy.ops.object.select_all(action='DESELECT')
    for (materials, _, _, _), pieces in batches.items():
        if len(pieces) < 2:
            continue
        for obj in pieces:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = pieces[0]
        bpy.ops.object.join()
        batch = bpy.context.view_layer.objects.active
        batch.name = f'{role} | {materials[0].name}'
        batch.select_set(False)
    bpy.ops.export_scene.gltf(filepath=str(output / f'summer-paper-{role}.glb'), export_format='GLB',
                             export_yup=True, export_extras=True, export_animations=False,
                             export_morph=True, export_morph_normal=True)
    print('WEDDING', role, len(bpy.context.scene.objects),
          sum(len(o.data.polygons) for o in bpy.context.scene.objects if o.type == 'MESH'))


load(groom_file)
pose_groom()
rig_legs('groom')
export('groom')
load(bride_file)
pose_bride()
rig_legs('bride')
export('bride')


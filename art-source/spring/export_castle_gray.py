"""Export the active gray-model assembly, its interaction anchors and navigation."""

from collections import defaultdict
import json

import bpy

from castle_house_moss import export_material


def branches(collection, branch=None):
    if collection.hide_render:
        return
    yield from ((obj, branch) for obj in collection.objects if not obj.hide_render)
    for child in collection.children:
        yield from branches(child, branch or child.name)


def export_castle(output, *, preserve_assemblies=()):
    source = bpy.context.scene
    model = source.collection.children['SKY_CASTLE']
    source.frame_set(source.frame_start)
    pivots = {obj.name.removeprefix('EditPivot_'): obj for obj in model.all_objects
              if obj.name.startswith('EditPivot_')}
    for obj in pivots.values():
        obj.animation_data_clear()
        if 'wind_axis' in obj:
            obj.rotation_mode = 'XYZ'
        obj.rotation_euler.zero()
    bpy.context.view_layer.update()
    pivot_positions = {name: obj.matrix_world.translation.copy() for name,obj in pivots.items()}
    graph = bpy.context.evaluated_depsgraph_get()
    export = bpy.data.scenes.new('Castle game export')
    output_objects = export.collection.objects
    nodes = {}
    batches = defaultdict(lambda: ([], [], [], [], []))
    moss = export_material()

    def group(name, parent=None):
        if not name:
            return None
        if name not in nodes:
            obj = bpy.data.objects.new(name,None)
            output_objects.link(obj)
            obj.parent = group(parent)
            if name in pivot_positions:
                obj.location = pivot_positions[name]
                for prop in ('wind_axis','wind_phase','wind_span','wind_rate'):
                    if prop in pivots[name]:
                        obj[prop] = pivots[name][prop]
            nodes[name] = obj
        return nodes[name]

    for obj, branch in branches(model):
        if branch in preserve_assemblies:
            output_objects.link(obj)
            continue
        if obj.type not in ('MESH','CURVE'):
            continue
        module = obj.get('art_module',branch)
        motion = obj.get('art_motion')
        parent = obj.get('art_parent')
        world = obj.matrix_world.copy()
        if obj.type == 'MESH' and len(obj.data.polygons) == 0 and obj.modifiers:
            # Keep the authored ivy leaf instances and template meshes in glTF.
            instance = obj.copy()
            output_objects.link(instance)
            instance.parent = group(module,parent)
            instance.matrix_world = world
            continue
        evaluated = obj.evaluated_get(graph)
        mesh = evaluated.to_mesh()
        if not mesh:
            continue
        try:
            per_material = defaultdict(list)
            tinted = obj.get('moss_vertex_bake',False)
            for poly in mesh.polygons:
                if tinted:
                    surface = moss
                elif poly.material_index<len(evaluated.material_slots):
                    surface = evaluated.material_slots[poly.material_index].material
                else:
                    surface = mesh.materials[poly.material_index] if mesh.materials else None
                per_material[surface].append(poly)
            pivot = pivot_positions.get(motion)
            reverse = world.to_3x3().determinant() < 0
            uv_layer = mesh.uv_layers.active if obj.get('art_keep_uv') else None
            for surface, polygons in per_material.items():
                points,faces,smooth,colors,uvs = batches[surface,motion,module,parent,uv_layer is not None]
                seen = {}
                for poly in polygons:
                    face = []
                    for index in poly.vertices:
                        if index not in seen:
                            point = world @ mesh.vertices[index].co
                            seen[index] = len(points)
                            points.append(point-pivot if pivot is not None else point)
                        face.append(seen[index])
                    faces.append(tuple(reversed(face)) if reverse else tuple(face))
                    smooth.append(poly.use_smooth)
                    if uv_layer is not None:
                        loops = reversed(poly.loop_indices) if reverse else poly.loop_indices
                        uvs.extend(float(component) for index in loops for component in uv_layer.data[index].uv)
                    if tinted:
                        colors.append(tuple(mesh.materials[poly.material_index].diffuse_color))
        finally:
            evaluated.to_mesh_clear()

    for (material,motion,module,parent,_),(points,faces,shaded,colors,uvs) in batches.items():
        label = ' '.join(part for part in (motion or module,material.name if material else 'Clay') if part)
        mesh = bpy.data.meshes.new(label)
        mesh.from_pydata(points,[],faces)
        if material:
            mesh.materials.append(material)
        for poly, smooth in zip(mesh.polygons,shaded,strict=True):
            poly.use_smooth = smooth
        if colors:
            attr = mesh.color_attributes.new(name='MossTint',type='FLOAT_COLOR',domain='CORNER')
            attr.data.foreach_set('color',[channel for poly,color in zip(mesh.polygons,colors,strict=True)
                                         for _ in poly.loop_indices for channel in color])
        if uvs:
            mesh.uv_layers.new(name='Bark UV').data.foreach_set('uv',uvs)
        obj = bpy.data.objects.new(label,mesh)
        output_objects.link(obj)
        module_node = group(module,parent)
        if motion:
            node = group(motion)
            node.parent = module_node
            obj.parent = node
        else:
            obj.parent = module_node

    for name in ('INTERACTION_ANCHORS','FLIGHT_PATH_ANCHORS'):
        for anchor in source.collection.children[name].all_objects:
            label = anchor.name
            anchor.name = label + ' source'
            obj = bpy.data.objects.new(label,None)
            output_objects.link(obj)
            obj.location = anchor.location.copy()

    nav = {}
    for key in ('floors','walls'):
        vertices = []
        for obj in source.collection.children['NAV_'+key.upper()].all_objects:
            obj.data.calc_loop_triangles()
            for tri in obj.data.loop_triangles:
                for index in tri.vertices:
                    x,y,z = obj.data.vertices[index].co
                    vertices.extend(round(n,5) for n in (x,z,-y))
        nav[key] = vertices
    output.with_suffix('.json').write_text(json.dumps(nav,separators=(',',':')),encoding='utf-8')
    bpy.context.window.scene = export
    bpy.context.view_layer.update()
    bpy.ops.export_scene.gltf(filepath=str(output),export_format='GLB',use_active_scene=True,export_gn_mesh=True,
                             export_gpu_instances=True,export_animations=False,
                             export_cameras=False,export_lights=False,export_extras=True)


def export_trees(output):
    bpy.ops.object.select_all(action='DESELECT')
    nodes = [obj for obj in bpy.context.scene.objects if obj.type=='EMPTY' and obj.name.startswith('TREE_')
             and any(child.type=='MESH' and child.data.uv_layers.get('Bark UV') for child in obj.children)]
    assert len(nodes)==5
    for tree in nodes:
        tree.select_set(True)
        for part in tree.children_recursive:
            part.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(output),export_format='GLB',use_selection=True,
                             export_gn_mesh=True,export_gpu_instances=True,
                             export_animations=False,export_cameras=False,export_lights=False)

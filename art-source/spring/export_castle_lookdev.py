"""Bake the approval materials to PBR maps and export a separate spring preview."""

import argparse
from pathlib import Path
import sys

import bpy
import numpy as np
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0,str(Path(__file__).resolve().parent))
from export_castle_gray import export_castle
from review_castle_lookdev import linear_color


TILES = {
    'Warm iron hull': (3.6,True),
    'Weathered red brown facing': (3.1,True),
    'Rolled bow shoulder iron': (3.8,True),
    'Blackened keel iron': (4.4,True),
    'Rust brown boiler plating': (3.6,True),
    'Charcoal boiler iron': (4.2,True),
    'Warm gray formed collar': (4.2,False),
    'Oxidized copper': (3.3,True),
    'Weathered ochre sailcloth': (4.8,False),
    'Soft terracotta tiles': (2.8,False),
    'Weathered warm gray plaster': (3.7,False),
}
WALL_SIDES = {'front': (0,1,-1,0,0),'back': (0,1,1,1,0),'side': (1,0,1,0,1)}
INK = linear_color('918474')[:3]


def shader(material):
    return next(node for node in material.node_tree.nodes if node.type=='BSDF_PRINCIPLED')


def write_image(name,pixels,srgb):
    height,width,channels = pixels.shape
    assert channels==4
    image = bpy.data.images.new(name,width=width,height=height,alpha=False)
    image.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'
    image.pixels.foreach_set(np.asarray(pixels,dtype=np.float32).ravel())
    image.update()
    image.pack()
    return image


def seamless(image):
    width,height = image.size
    data = np.empty(width*height*4,dtype=np.float32)
    image.pixels.foreach_get(data)
    pixels = data.reshape(height,width,4)
    # Blend the opposite borders without softening the interior of the texture.
    for plane in (pixels,pixels.transpose(1,0,2)):
        span = min(len(plane)//12,32)
        edge = (plane[0]+plane[-1])*.5
        for j in range(span):
            weight = (1-j/span)**2
            plane[j] = plane[j]*(1-weight)+edge*weight
            plane[-j-1] = plane[-j-1]*(1-weight)+edge*weight
    return write_image(image.name+' packed',pixels,image.colorspace_settings.name=='sRGB')


def bake_maps(materials):
    original = bpy.context.window.scene
    scene = bpy.data.scenes.new('Bake spring material swatches')
    bpy.context.window.scene = scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 1
    scene.render.bake.margin = 2
    mesh = bpy.data.meshes.new('Six foot swatch mesh')
    mesh.from_pydata(((0,0,0),(1,0,0),(1,0,1),(0,0,1)),[],((0,1,2,3),))
    mesh.uv_layers.new(name='Swatch UV').data.foreach_set('uv',(0,0,1,0,1,1,0,1))
    swatch = bpy.data.objects.new('Swatch for authored material maps',mesh)
    scene.collection.objects.link(swatch)
    swatch.select_set(True)
    bpy.context.view_layer.objects.active = swatch
    results = {}
    for material,(meters,normal) in materials.items():
        aspect = material.get('fresco_aspect')
        clone = material.copy()
        mesh.materials.clear()
        mesh.materials.append(clone)
        for vertex,(u,v) in zip(mesh.vertices,((0,0),(1,0),(1,1),(0,1)),strict=True):
            vertex.co = (u*meters*(aspect or 1),0,v*meters)
        mesh.update()
        tree = clone.node_tree
        pbr = shader(clone)
        output = next(node for node in tree.nodes if node.type=='OUTPUT_MATERIAL')
        emit = tree.nodes.new('ShaderNodeEmission')
        channels = tree.nodes.new('ShaderNodeCombineColor')
        channels.inputs['Red'].default_value = 1
        for socket,name in (('Green','Roughness'),('Blue','Metallic')):
            entry = pbr.inputs[name]
            if entry.is_linked:
                tree.links.new(entry.links[0].from_socket,channels.inputs[socket])
            else:
                channels.inputs[socket].default_value = entry.default_value
        maps = []
        for name,source,kind in (
            ('base',pbr.inputs['Base Color'].links[0].from_socket,'EMIT'),
            ('packed',channels.outputs['Color'],'EMIT'),
            *((('normal',None,'NORMAL'),) if normal else ()),
        ):
            if aspect and name!='base':
                continue
            width = round(640*aspect) if aspect else 512
            data = bpy.data.images.new(material.name+' '+name,width=width,height=640 if aspect else 512,alpha=False)
            data.colorspace_settings.name = 'sRGB' if name=='base' else 'Non-Color'
            target = tree.nodes.new('ShaderNodeTexImage')
            target.image = data
            tree.nodes.active = target
            if source is not None:
                tree.links.new(source,emit.inputs['Color'])
                tree.links.new(emit.outputs[0],output.inputs['Surface'])
            else:
                tree.links.new(pbr.outputs[0],output.inputs['Surface'])
            bpy.context.view_layer.update()
            if bpy.ops.object.bake(type=kind) != {'FINISHED'}:
                raise RuntimeError(f'Unable to bake {material.name} {name}')
            # Murals span one facade. Wrapping the borders would repeat the
            # eaves along the sill and mirror the pigment at the corners.
            if aspect:
                data.pack()
                maps.append(data)
            else:
                maps.append(seamless(data))
            tree.nodes.remove(target)
            if not aspect:
                bpy.data.images.remove(data)
        results[material] = maps
        bpy.data.materials.remove(clone)
        print('BAKED',material.name,len(maps),'maps',flush=True)
    bpy.context.window.scene = original
    bpy.data.objects.remove(swatch,do_unlink=True)
    bpy.data.scenes.remove(scene)
    return results


def wall_atlas(material):
    tree = material.node_tree
    images = {node.label.split()[3]:node.image for node in tree.nodes if node.type=='TEX_IMAGE'}
    size = next(iter(images.values())).size[0]
    color = np.array(material.diffuse_color[:3],dtype=np.float32)
    rgba = np.ones((2*size,2*size,4),dtype=np.float32)
    rgba[:,:,:3] = color
    for side,image in images.items():
        _,_,_,u,v = WALL_SIDES[side]
        mask = np.empty(size*size*4,dtype=np.float32)
        image.pixels.foreach_get(mask)
        influence = mask.reshape(size,size,4)[:,:,:1]
        rgba[v*size:(v+1)*size,u*size:(u+1)*size,:3] = color*(1-influence)+np.array(INK)*influence
    # Generated 8-bit image storage takes encoded sample values for the sRGB map.
    linear = rgba[:,:,:3]
    rgba[:,:,:3] = np.where(linear<=.0031308,linear*12.92,1.055*linear**(1/2.4)-.055)
    return write_image(material.name+' atlas',rgba,True)


def prepare_uv(obj, tiled, walls):
    world = obj.matrix_world
    mesh = obj.data
    if mesh.users>1:
        obj.data = mesh = mesh.copy()
    # Start with the artist's UVs so painted faces retain their orientation.
    uv = mesh.uv_layers.new(name='Spring weathering UV',do_init=True)
    mesh.uv_layers.active = uv
    uv.active_render = True
    obj['art_keep_uv'] = True
    points = [world@v.co for v in mesh.vertices]
    directions = world.to_3x3().inverted().transposed()
    wall_slots = {i for i,s in enumerate(obj.material_slots) if s.material in walls}
    tile_slots = {i:tiled[s.material][0] for i,s in enumerate(obj.material_slots) if s.material in tiled}
    if wall_slots:
        low,high = (Vector([f(p[i] for p in points) for i in range(3)]) for f in (min,max))
        spans = high-low
    for poly in mesh.polygons:
        n = directions@poly.normal
        # Follow the largest projected local plane to keep hard-surface texture density stable.
        omit = max(range(3),key=lambda i:abs(n[i]))
        axes = [(0,1),(0,2),(1,2)][2-omit]
        if poly.material_index in wall_slots:
            mode = 'side' if omit==0 and n.x>0 else 'back' if omit==1 and n.y>0 else 'front' if omit==1 else None
            if mode is None:
                for index in poly.loop_indices:
                    uv.data[index].uv = (.75,.75)
                continue
            horizontal,_,_,u0,v0 = WALL_SIDES[mode]
            for index in poly.loop_indices:
                point = points[mesh.loops[index].vertex_index]
                u = (point[horizontal]-low[horizontal])/max(.001,spans[horizontal])
                v = (point.z-low.z)/max(.001,spans.z)
                uv.data[index].uv = ((u0+.008+min(1,max(0,u))*.984)*.5,(v0+.008+min(1,max(0,v))*.984)*.5)
        elif poly.material_index in tile_slots:
            meters = tile_slots[poly.material_index]
            for index in poly.loop_indices:
                point = points[mesh.loops[index].vertex_index]
                uv.data[index].uv = tuple(point[i]/meters for i in axes)


def simplify_material(material,maps):
    tree = material.node_tree
    node = shader(material)
    for name in ('Base Color','Normal','Roughness','Metallic'):
        slot = node.inputs[name]
        for link in list(slot.links):
            tree.links.remove(link)
    node.inputs['Base Color'].default_value = material.diffuse_color
    if not maps:
        return
    base = tree.nodes.new('ShaderNodeTexImage')
    base.image = maps[0]
    node.inputs['Base Color'].default_value = (1,1,1,1)
    tree.links.new(base.outputs['Color'],node.inputs['Base Color'])
    if len(maps)>=2:
        pbr = tree.nodes.new('ShaderNodeTexImage')
        pbr.image = maps[1]
        channels = tree.nodes.new('ShaderNodeSeparateColor')
        tree.links.new(pbr.outputs['Color'],channels.inputs[0])
        tree.links.new(channels.outputs['Green'],node.inputs['Roughness'])
        tree.links.new(channels.outputs['Blue'],node.inputs['Metallic'])
    if len(maps)==3:
        texture = tree.nodes.new('ShaderNodeTexImage')
        texture.image = maps[2]
        tangent = tree.nodes.new('ShaderNodeNormalMap')
        tree.links.new(texture.outputs['Color'],tangent.inputs['Color'])
        tree.links.new(tangent.outputs['Normal'],node.inputs['Normal'])


def main():
    args = argparse.ArgumentParser()
    args.add_argument('output',type=Path)
    options = args.parse_args(sys.argv[sys.argv.index('--')+1:])
    scene = bpy.context.scene
    scene.frame_set(1)
    materials = [m for m in bpy.data.materials if m.name.startswith('Spring sample | ') and m.users]
    tiles = {m:TILES[m.name.split(' | ')[1]] for m in materials if m.name.split(' | ')[1] in TILES}
    frescoes = [m for m in bpy.data.materials if m.users and m.get('fresco_aspect')]
    tiles_to_bake = {**tiles, **{m:(3,False) for m in frescoes}}
    walls = {m:wall_atlas(m) for m in materials if m.name.startswith('Spring sample | Rain streaks |')}
    maps = bake_maps(tiles_to_bake)
    model = scene.collection.children['SKY_CASTLE']
    for obj in model.all_objects:
        # Share normals around the fine runners, avoiding a duplicate vertex
        # for every facet of every stem in the game mesh.
        if obj.get('art_module') in ('HULL_IVY','COTTAGE_JOINERY','GALLERY_IVY','STERN_TERRACES') and (
                obj.type=='MESH' and obj.data.polygons and
                obj.active_material.name=='Refined vine stems | gray'):
            obj.data.polygons.foreach_set('use_smooth',np.ones(len(obj.data.polygons),dtype=bool))
        if obj.type=='MESH' and not obj.hide_render and obj.data.polygons and any(
            slot.material in tiles or slot.material in walls for slot in obj.material_slots
        ):
            prepare_uv(obj,tiles,walls)
    for material in materials+frescoes:
        simplify_material(material,maps.get(material) or ([walls[material]] if material in walls else None))
    print('PBR TEXTURE MATERIALS',len(maps),'WALL ATLASES',len(walls),flush=True)
    export_castle(options.output.resolve(),preserve_assemblies=('Bow_Assembly',))


if __name__=='__main__':
    main()

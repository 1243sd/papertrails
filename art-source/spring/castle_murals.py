"""Pigment on the castle cottages. Keep the original artwork packed in Blender."""
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

from review_castle_lookdev import noise


# Image, horizontal centre on the wall, fraction of the wall height.
MURALS = {
    'West dock house': ('balcony.png', .5, .91),
    'Front hanging port cottage': ('meadow.png', .737, .91),
    'Outboard port cottage': ('sky-walk.png', .704, .95),
    'Starboard stair cottage': ('sunset.jpg', .594, .94),
    'Starboard stepped upper bearing wall': ('night.jpg', .361, .856),
    'East stepped gallery house under garden': ('heart.jpg', .689, .903),
}


def clear_starboard(wall, name, along):
    # Keep the gable windows. Stow the side lights on the two painted bays.
    prefix = wall.name.removesuffix(' chamfered stone walls')
    for part in bpy.data.objects:
        if part.name.startswith(prefix+' side light '):
            part.hide_render = part.hide_viewport = True
        if name=='Starboard stair cottage' and part.name.startswith('Starboard bow side sill '):
            part.matrix_world.translation -= along*.92 + Vector((0,0,.28))
    if name=='East stepped gallery house under garden':
        # Train the existing corner vine along the left jamb, with its leaves.
        delta = along * -1.93
        vine = bpy.data.objects['Primary | Ivy following the new house corner.006']
        vine.matrix_world.translation += delta
        leaves = bpy.data.objects['Attached ivy leaves on the new houses and cherry']
        local = leaves.matrix_world.inverted().to_3x3() @ delta
        for vertex in leaves.data.vertices:
            p = leaves.matrix_world @ vertex.co
            if 17<p.y<19.6 and p.x>4.12 and 4<p.z<7.2:
                vertex.co += local


def paint_wall(wall, name):
    source, center, height = MURALS[name]
    # The same mesh is also used by smaller houses underneath the garden.
    wall.data = mesh = wall.data.copy()
    sign = 1 if (wall.matrix_world @ mesh.vertices[0].co).x > 0 else -1
    face = max((p for p in mesh.polygons if p.normal.x*sign > .9), key=lambda p:p.area)
    a,b,c,d = [wall.matrix_world @ mesh.vertices[i].co for i in face.vertices]
    assert (b.y-a.y)*sign > 0 and c.z > b.z and d.z > a.z
    wall['art_keep_uv'] = True
    uv = mesh.uv_layers.new(name='Painted plaster')
    for i,xy in zip(face.loop_indices, ((0,0),(1,0),(1,1),(0,1)), strict=True):
        uv.data[i].uv = xy

    material = pigment(source,(b-a).length/(c-b).length,center,height)
    mesh.materials.append(material)
    face.material_index = len(mesh.materials)-1
    clear_painted_face(wall,name,sign,a,b,d)


def pigment(source,aspect,center,height,middle=None,cedar=False):
    filename = Path(source).stem
    material = bpy.data.materials['Spring sample | Weathered warm gray plaster'].copy()
    material.name = 'Cottage fresco | '+filename
    tree = material.node_tree
    shader = next(n for n in tree.nodes if n.type=='BSDF_PRINCIPLED')
    base = shader.inputs['Base Color']
    plaster = base.links[0].from_socket
    image = bpy.data.images.load(str(Path(__file__).parent/'murals'/source))
    image.pack()
    width = height/aspect*image.size[0]/image.size[1]
    coords = tree.nodes.new('ShaderNodeTexCoord').outputs['UV']
    mapping = tree.nodes.new('ShaderNodeMapping')
    wrapped = middle is not None
    if not wrapped:
        middle = {'meadow':.542,'night':.555,'heart':.554}.get(filename,.5)
    mapping.inputs['Location'].default_value = (.5-center/width,.5-middle/height,0)
    mapping.inputs['Scale'].default_value = (1/width,1/height,1)
    tree.links.new(coords,mapping.inputs['Vector'])
    sample = tree.nodes.new('ShaderNodeTexImage')
    sample.image = image
    sample.extension = 'EXTEND'
    tree.links.new(mapping.outputs[0],sample.inputs[0])

    def math(op, left, right):
        node = tree.nodes.new('ShaderNodeMath')
        node.operation = op
        for socket,value in zip(node.inputs,(left,right)):
            if isinstance(value,bpy.types.NodeSocket):
                tree.links.new(value,socket)
            else:
                socket.default_value = value
        return node.outputs[0]

    # Taper the brushwork into the limewash. The top of the balcony image
    # runs right up to the hair, so let that edge reach almost to the eaves.
    split = tree.nodes.new('ShaderNodeSeparateXYZ')
    tree.links.new(mapping.outputs[0],split.inputs[0])
    u,v = split.outputs[:2]
    edge = math('MINIMUM',math('MINIMUM',u,math('SUBTRACT',1,u)),
                math('MINIMUM',v,math('MULTIPLY',3,math('SUBTRACT',1,v))))
    if wrapped:
        # Feather the paint before the return meets the next unpainted face.
        wall_uv = tree.nodes.new('ShaderNodeSeparateXYZ')
        tree.links.new(coords,wall_uv.inputs[0])
        s = wall_uv.outputs[0]
        margin = math('MULTIPLY',1.7,math('MINIMUM',s,math('SUBTRACT',1,s)))
        edge = math('MINIMUM',edge,margin)
    grain = noise(tree,coords,115,3)
    wash = noise(tree,coords,9,5)
    wear = math('MULTIPLY',math('SUBTRACT',wash,.55),.27)
    mask = math('MULTIPLY',math('ADD',edge,wear),12)
    mask.node.use_clamp = True
    coverage = math('MULTIPLY',mask,math('ADD',.81,math('MULTIPLY',grain,.20)))
    if cedar:
        # Keep the wood grain running vertically across the painted planks.
        wood = tree.nodes.new('ShaderNodeTexImage')
        wood.image = next(n.image for n in bpy.data.materials['Weathered cedar siding'].node_tree.nodes
                          if n.type=='TEX_IMAGE')
        rotate = tree.nodes.new('ShaderNodeMapping')
        rotate.inputs['Rotation'].default_value[2] = -1.5707963
        rotate.inputs['Scale'].default_value = (aspect*.84,.74,1)
        tree.links.new(coords,rotate.inputs[0])
        tree.links.new(rotate.outputs[0],wood.inputs[0])
        # A translucent pale ground keeps the blue sky legible over warm cedar.
        primer = tree.nodes.new('ShaderNodeMixRGB')
        tree.links.new(coverage,primer.inputs[0])
        tree.links.new(wood.outputs[0],primer.inputs[1])
        primer.inputs[2].default_value = (.94,.88,.79,1)
        plaster = primer.outputs[0]
    mix = tree.nodes.new('ShaderNodeMixRGB')
    mix.blend_type = 'MULTIPLY'
    tree.links.new(coverage,mix.inputs[0])
    tree.links.new(plaster,mix.inputs[1])
    tree.links.new(sample.outputs[0],mix.inputs[2])
    tree.links.new(mix.outputs[0],base)
    material['fresco_aspect'] = aspect
    return material


def clear_painted_face(wall,name,sign,a,b,d):
    if sign>0:
        clear_starboard(wall,name,(b-a).normalized())
        return

    # Lift only the old moss patch on this face. Roof and ledge moss stay.
    moss = bpy.data.objects['MOSS_HOUSE_'+name.upper().replace(' ','_')+' | MOSS_CARPETS']
    bm = bmesh.new()
    bm.from_mesh(moss.data)
    patch = set()
    for vert in bm.verts:
        p = moss.matrix_world @ vert.co
        if abs(p.x-a.x)<.04 and b.y<p.y<a.y and a.z+.35<p.z<d.z-.35:
            patch.add(vert)
    todo = list(patch)
    while todo:
        vert = todo.pop()
        for link in vert.link_edges:
            other = link.other_vert(vert)
            if other not in patch:
                patch.add(other)
                todo.append(other)
    assert 0 < len(patch) < len(bm.verts)
    bmesh.ops.delete(bm,geom=list(patch),context='VERTS')
    bm.to_mesh(moss.data)
    bm.free()


# Source, painted substrate, horizontal and vertical centre, height on the main face.
STERN_ART = {
    'West raised roof house': ('ensemble.png', True, .472, .471, .978),
    'Outboard port cottage': ('hilltop.png', False, .314, .50, .982),
    'East rear dock house': ('mountains.png', True, .242, .512, .912),
    'Starboard stair cottage': ('ribbon.png', False, .254, .271, .479),
}

STERN_PHOTOS = {
    'Front hanging port cottage': ('spring-together.jpg', False, .438, .51, .91),
    'Port side workshop on stepped terrace': ('red-ribbons.jpg', False, .512, .51, .87),
    'East cantilevered front residence': ('snow-trip.jpg', True, .684, .527, .97),
}


def paint_stern(tiers, artwork=None):
    """Unroll each run of wall and its bevels in metres, including the individual boards."""
    if artwork is None:
        artwork = {**STERN_ART, **STERN_PHOTOS}
    for name,(source,wood,x,y,h) in artwork.items():
        wall, = [o for o in tiers.objects if o.name.startswith(name+' under garden | ')
                 and o.name.endswith('chamfered stone walls')]
        corners = [wall.matrix_world@v.co for v in wall.data.vertices]
        up = corners[8]-corners[0]
        height = up.length
        up.normalize()
        side = 2 if corners[0].x>0 else 6
        edges = []
        length = 0
        for i in (side-1,side,side+1):
            a,b = corners[i],corners[(i+1)%8]
            edges.append((i,a,(b-a).normalized(),length,(b-a).length))
            length += (b-a).length
        center = (edges[1][3]+x*edges[1][4])/length
        material = pigment(source,length/height,center,h,y,wood)
        obj = bpy.data.objects['Vertical cedar boards'] if wood else wall
        if not wood:
            obj.data = obj.data.copy()
        mesh = obj.data
        mesh.materials.append(material)
        obj['art_keep_uv'] = True
        uv = mesh.uv_layers.active if wood else mesh.uv_layers.new(name='Unrolled limewash')
        count = 0
        for face in mesh.polygons:
            # Planks have two six-vertex rings. Use the centre of the back edge
            # to pick a wall segment once, even on either side of a bevel.
            if wood:
                start = min(face.vertices)//12*12
                point = (mesh.vertices[start].co+mesh.vertices[start+1].co)*.5
            else:
                point = None
            for i,a,axis,offset,width in edges:
                if wood:
                    delta = point-a
                    if not (-.005<=delta.dot(axis)<=width+.005 and -.006<=delta.dot(up)<=height
                            and abs(delta.dot(axis.cross(up)))<.02):
                        continue
                elif tuple(face.vertices)!=(i,(i+1)%8,(i+1)%8+8,i+8):
                    continue
                face.material_index = len(mesh.materials)-1
                for loop in face.loop_indices:
                    p = obj.matrix_world@mesh.vertices[mesh.loops[loop].vertex_index].co-a
                    u = (offset+max(0,min(width,p.dot(axis))))/length
                    uv.data[loop].uv = (u,max(0,min(1,p.dot(up)/height)))
                count += 1
                break
        assert count>=24 if wood else count==3, (name,count)
        print('STERN ART',source,count,'faces',flush=True)


def paint_service_core(core):
    """Paint the two broad masonry faces below the garden ledge."""
    mesh = core.data = core.data.copy()
    uv = mesh.uv_layers.new(name='Painted masonry')
    core['art_keep_uv'] = True
    for sign, image, label, center, height in (
        (-1, 'sky-walk.png', 'masonry-flight', .80, .34),
        (1, 'balcony.png', 'masonry-balcony', .20, .29),
    ):
        face = max((p for p in mesh.polygons if p.normal.x * sign > .95), key=lambda p:p.area)
        a,b,c,_ = [core.matrix_world @ mesh.vertices[i].co for i in face.vertices]
        material = pigment(image,(b-a).length/(c-b).length,center,height,.758)
        material.name = 'Cottage fresco | ' + label
        mesh.materials.append(material)
        face.material_index = len(mesh.materials) - 1
        for index,xy in zip(face.loop_indices,((0,0),(1,0),(1,1),(0,1)),strict=True):
            uv.data[index].uv = xy

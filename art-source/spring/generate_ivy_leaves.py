"""Reusable lobed ivy leaf meshes and Blender Geometry Nodes instancing."""

from dataclasses import dataclass
from math import cos, sin, tau

import bpy
from mathutils import Matrix, Vector


# Each outline starts at the petiole and goes around the broad side to the tip.
PROFILES = (
    ((.14,.26),(.32,.34),(.42,.53),(.246,.58),(.22,.69),(.12,.85)),
    ((.18,.22),(.36,.33),(.49,.60),(.252,.56),(.26,.72),(.14,.89)),
    ((.12,.27),(.24,.36),(.33,.52),(.173,.56),(.183,.68),(.091,.88)),
    ((.22,.23),(.36,.29),(.39,.43),(.267,.46),(.48,.64),(.249,.64),(.142,.853)),
    ((.14,.23),(.31,.35),(.40,.57),(.204,.56),(.239,.69),(.117,.90)),
)


@dataclass
class LeafInstance:
    position: Vector
    rotation: Matrix
    size: float
    variant: int

    def transform(self, point):
        return self.position + self.rotation @ (point*self.size)


def leaf_frame(forward, normal):
    y = forward.normalized()
    x = y.cross(normal).normalized()
    z = x.cross(y).normalized()
    return Matrix((x,y,z)).transposed()


def tube(vertices, faces, path, radii):
    """Append a closed pentagonal petiole or leaf vein."""
    start = len(vertices)
    for i,center in enumerate(path):
        previous = path[max(0,i-1)]
        following = path[min(i+1,len(path)-1)]
        tangent = (following-previous).normalized()
        side = tangent.cross(Vector((0,0,1))).normalized()
        up = tangent.cross(side).normalized()
        vertices.extend(center+radii[i]*(side*cos(j*tau/5)+up*sin(j*tau/5)) for j in range(5))
    faces.append(tuple(start+i for i in reversed(range(5))))
    for k in range(len(path)-1):
        a,b = start+k*5,start+(k+1)*5
        faces.extend((a+i,a+(i+1)%5,b+(i+1)%5,b+i) for i in range(5))
    faces.append(tuple(start+(len(path)-1)*5+i for i in range(5)))


def leaf_mesh(index, compact=False):
    profile = PROFILES[index]
    asymmetry = (-.08,.06,.03,-.04,.10)[index]
    curl = (.093,.13,-.051,.158,.070)[index]
    tip_x = (.021,-.049,.060,-.022,.071)[index]
    outline = [(0,.32),*profile,(tip_x,1),
               *((-x*(1+asymmetry),y+.02*sin(i*1.73+index)) for i,(x,y) in reversed(list(enumerate(profile))))]
    if compact:
        outline = [p for i,p in enumerate(outline) if i not in (2,len(outline)-2)]
    count = len(outline)

    def surface(x,y):
        arc = curl*(y-.25)**2/.56
        ridge = .073*max(0,1-abs(x)*2.32)*sin(max(0,min(1,(y-.23)/.77))*tau*.5)
        ripple = .022*sin(18*y+index*.61)*min(1,abs(x)*2.5)
        return arc+ridge+ripple+asymmetry*x

    center = Vector((tip_x*.26,.591,0))
    outer = [Vector((x,y,surface(x,y))) for x,y in outline]
    inner = []
    for x,y in outline:
        position = center.lerp(Vector((x,y,0)),.47)
        position.z = surface(position.x,position.y)
        inner.append(position)
    center.z = surface(center.x,center.y)
    upper = [*outer,*inner,center]
    bottom = [p-Vector((0,0,.010 if i<count else .018)) for i,p in enumerate(upper)]
    vertices = [*upper,*bottom]
    faces = []
    for i in range(count):
        j = (i+1)%count
        faces.extend(((i,j,count+j,count+i),(2*count,count+i,count+j)))
    offset = len(upper)
    faces.extend(tuple(offset+i for i in reversed(face)) for face in list(faces))
    for i in range(count):
        j = (i+1)%count
        faces.append((j,i,i+offset,j+offset))
    blade_faces = len(faces)

    petiole = [Vector((0,0,0)),Vector((tip_x*.10,.136,-.038)),Vector((0,.327,surface(0,.327)+.005))]
    tube(vertices,faces,petiole,[.024,.018,.014])
    vein_y = (.32,.51,.72,.93) if not compact else (.33,.61,.89)
    vein = [Vector((tip_x*(y-.32),y,surface(tip_x*(y-.32),y)+.009)) for y in vein_y]
    tube(vertices,faces,vein,[.016,.012,.007,.002] if not compact else [.016,.009,.003])
    if not compact:
        for sign in (-1,1):
            for x,y,root_y in ((.21,.425,.40),(.30,.58,.49),(.134,.734,.59)):
                x *= sign*(.86 if index==2 else 1)
                fork = Vector((0,root_y,surface(0,root_y)+.008))
                bend = Vector((x*.57,(y+root_y)*.5+.019,surface(x*.57,(y+root_y)*.5+.019)+.009))
                tip = Vector((x,y,surface(x,y)+.008))
                tube(vertices,faces,[fork,bend,tip],[.009,.006,.0023])
    return vertices,faces,blade_faces


def gray(name, value):
    material = bpy.data.materials.new(name)
    material.diffuse_color = (value,)*3+(1,)
    return material


class IvyLibrary:
    def __init__(self, *, reuse=False):
        self.points = {}
        self.groups = {}
        if reuse:
            for detail in ('Close','Distant'):
                self.groups[detail] = bpy.data.node_groups['Vine leaf masters | '+detail+' instancing']
                self.points[detail] = []
                for i in range(len(PROFILES)):
                    mesh = bpy.data.meshes[f'{detail} ivy {i+1:02d}']
                    mesh.calc_loop_triangles()
                    self.points[detail].append(([v.co.copy() for v in mesh.vertices],
                                                [tuple(t.vertices) for t in mesh.loop_triangles]))
            return
        tones = [gray(f'Ivy clay | blade {i+1}',v) for i,v in enumerate((.46,.52,.412,.558,.475))]
        vein = gray('Ivy clay | raised veins and petioles',.58)
        for detail in ('Close','Distant'):
            # Referenced by the node tree, outside the scene hierarchy.
            library = bpy.data.collections.new('Vine leaf masters | '+detail)
            self.points[detail] = []
            for i,material in enumerate(tones):
                name = f'{detail} ivy {i+1:02d}'
                verts,faces,blade_faces = leaf_mesh(i,compact=detail=='Distant')
                mesh = bpy.data.meshes.new(name)
                mesh.from_pydata(verts,[],faces)
                mesh.materials.append(material)
                mesh.materials.append(vein)
                for polygon in mesh.polygons:
                    polygon.material_index = int(polygon.index>=blade_faces)
                    polygon.use_smooth = True
                mesh.update()
                library.objects.link(bpy.data.objects.new(name,mesh))
                mesh.calc_loop_triangles()
                self.points[detail].append((verts,[tuple(t.vertices) for t in mesh.loop_triangles]))
            self.groups[detail] = instance_graph(library)

    def plant(self, collection, detail, instances):
        name = 'Ivy leaf instances | '+collection.name.partition(' ')[0]
        obj = plant_instances(collection,name,instances,self.groups[detail])
        obj['structure'] = 'ivy foliage'
        obj['leaf_count'] = len(instances)
        obj['leaf_variants'] = len(PROFILES)
        obj['detail'] = detail
        return obj


def plant_instances(collection,name,instances,graph):
    mesh = bpy.data.meshes.new(name+' points')
    mesh.from_pydata([plant.position for plant in instances],[],[])
    variant = mesh.attributes.new('ivy_variant','INT','POINT')
    variant.data.foreach_set('value',[plant.variant for plant in instances])
    rotation = mesh.attributes.new('ivy_rotation','FLOAT_VECTOR','POINT')
    rotation.data.foreach_set('vector',[v for plant in instances for v in plant.rotation.to_euler()])
    scale = mesh.attributes.new('ivy_scale','FLOAT_VECTOR','POINT')
    scale.data.foreach_set('vector',[plant.size for plant in instances for _ in range(3)])
    obj = bpy.data.objects.new(name,mesh)
    collection.objects.link(obj)
    obj.modifiers.new('Linked plant meshes','NODES').node_group = graph
    return obj


def instance_graph(library):
    graph = bpy.data.node_groups.new(library.name+' instancing','GeometryNodeTree')
    graph.interface.new_socket(name='Geometry',in_out='INPUT',socket_type='NodeSocketGeometry')
    graph.interface.new_socket(name='Geometry',in_out='OUTPUT',socket_type='NodeSocketGeometry')
    nodes,links = graph.nodes,graph.links

    def node(kind,label,x,y):
        result = nodes.new(kind)
        result.label = label
        result.location = (x,y)
        return result

    base = node('NodeGroupInput','Stem attachment points',-590,180)
    source = node('GeometryNodeCollectionInfo','Five ivy silhouettes',-590,-10)
    source.inputs['Collection'].default_value = library
    source.inputs['Separate Children'].default_value = True
    source.inputs['Reset Children'].default_value = True
    instance = node('GeometryNodeInstanceOnPoints','Keep the leaves instanced',50,165)
    instance.inputs['Pick Instance'].default_value = True
    links.new(base.outputs['Geometry'],instance.inputs['Points'])
    links.new(source.outputs['Instances'],instance.inputs['Instance'])
    for i,(attribute,data_type,target) in enumerate((('ivy_variant','INT','Instance Index'),
                                                     ('ivy_rotation','FLOAT_VECTOR','Rotation'),
                                                     ('ivy_scale','FLOAT_VECTOR','Scale'))):
        reader = node('GeometryNodeInputNamedAttribute',attribute,-590,-230-i*175)
        reader.data_type = data_type
        reader.inputs['Name'].default_value = attribute
        value = reader.outputs['Attribute']
        if target=='Rotation':
            rotation = node('FunctionNodeEulerToRotation','Leaf orientation',-310,-320)
            links.new(value,rotation.inputs['Euler'])
            value = rotation.outputs['Rotation']
        links.new(value,instance.inputs[target])
    output = node('NodeGroupOutput','Editable foliage',290,165)
    links.new(instance.outputs['Instances'],output.inputs['Geometry'])
    return graph

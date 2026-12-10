"""Build residential moss on the existing roofs, ledges, masonry and chimney feet."""

from collections import defaultdict
from math import cos, sin, tau
from random import Random
import re
from zlib import crc32

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree


CLAY_SHADES = (.22,.26,.30,.34,.38,.46)
ROOF_SUFFIX = (' hipped roof',' uneven roof strip',' bell-shaped bonnet')
UP = Vector((0,0,1))
SIDES = (Vector((0,-1,0)),Vector((1,0,0)),Vector((0,1,0)),Vector((-1,0,0)))


def clay_materials():
    materials = []
    for index,shade in enumerate(CLAY_SHADES):
        material = bpy.data.materials.new(f'Moss clay {index+1}')
        material.diffuse_color = (shade,shade,shade,1)
        shader = next(node for node in material.node_tree.nodes if node.type=='BSDF_PRINCIPLED')
        shader.inputs['Base Color'].default_value = material.diffuse_color
        shader.inputs['Roughness'].default_value = .94
        shader.inputs['Metallic'].default_value = 0
        shader.inputs['Specular IOR Level'].default_value = .25
        materials.append(material)
    return materials


def export_material():
    material = bpy.data.materials.new('Residential moss | clay shades')
    shader = next(node for node in material.node_tree.nodes if node.type=='BSDF_PRINCIPLED')
    shader.inputs['Roughness'].default_value = .94
    shader.inputs['Metallic'].default_value = 0
    shader.inputs['Specular IOR Level'].default_value = .25
    color = material.node_tree.nodes.new('ShaderNodeVertexColor')
    color.layer_name = 'MossTint'
    material.node_tree.links.new(color.outputs['Color'],shader.inputs['Base Color'])
    return material


def append_leaf(batch, base, axis, across, length, width, color):
    tip = base + axis*length*.91 + UP*length*.23
    ridge = base.lerp(tip,.44) + UP*width*.28
    batch.append((base,ridge+across*width,tip,ridge-across*width*.72,ridge,ridge-UP*.0025),
                 ((0,1,4),(1,2,4),(2,3,4),(3,0,4),(1,0,5),(2,1,5),(3,2,5),(0,3,5)),color)


def bend(batch, points, tip_width, base_width, turn, color):
    vertices = []
    sides = 5
    for i,p in enumerate(points):
        tangent = (points[min(i+1,len(points)-1)]-points[max(0,i-1)]).normalized()
        radial = tangent.cross(Vector((1,0,0)) if abs(tangent.x)<.88 else Vector((0,1,0))).normalized()
        across = tangent.cross(radial)
        r = base_width+(tip_width-base_width)*i/(len(points)-1)
        vertices.extend(p+r*(radial*cos(k*tau/sides+turn)+across*sin(k*tau/sides+turn)) for k in range(sides))
    faces = [tuple(reversed(range(sides))),tuple(range(len(vertices)-sides,len(vertices)))]
    for start in range(0,len(vertices)-sides,sides):
        for j in range(sides):
            a,b = start+j,start+(j+1)%sides
            faces.append((a,b,b+sides,a+sides))
    batch.append(vertices,faces,color)


def normalize_name(name):
    return re.sub(r'[^A-Za-z0-9]+','_',name).strip('_').upper()


def inventory(meshes):
    houses = defaultdict(list)
    structural = ('Main hall load-bearing masonry','Central entry projecting limestone frame',
                  'Port cottages shared masonry shoulder','Condenser cottages shared masonry shoulder',
                  'Port stepped service terrace against the hull','Crown perimeter walk support slab')
    specials = (('MAIN_HALL',structural[:2]),('LOWER_TERRACES',structural[2:]),
                ('BOW_ARCH',('Bow transmission arch stone','Bow transmission side pier')),
                ('CROWN_WALL',('Crown stone merlon',)),
                ('CONSERVATORY',('Conservatory shaped terrace footing','Outboard glazed salon shaped terrace footing',
                                 'Glazed salon harbor deck rim beam')))
    for obj in meshes:
        core = re.sub(r'\.\d{3}$','',obj.name)
        for suffix in ROOF_SUFFIX:
            if core.endswith(suffix):
                houses[core[:-len(suffix)]]
                break
    for obj in meshes:
        for house in houses:
            if obj.name.startswith(house+' '):
                houses[house].append(obj)
                break
    for name,prefixes in specials:
        houses[name].extend(obj for obj in meshes if obj.name.startswith(prefixes))
    # Attribute each chimney foot to the nearest roof; grow on the stone only.
    footprints = [(name,obj) for name,parts in houses.items() for obj in parts
                  if obj.name.endswith(ROOF_SUFFIX)]
    def center(obj):
        return sum((obj.matrix_world@Vector(p) for p in obj.bound_box),Vector())*.125
    locations = [(name,center(obj)) for name,obj in footprints]
    for foot in (obj for obj in meshes if 'tall stack masonry foot' in obj.name):
        point = center(foot)
        name,_ = min(locations,key=lambda item:(item[1]-point).length_squared)
        houses[name].append(foot)
    return houses


def add_house_moss(model, meshes, gears, moving, *, detailed, layout):
    from add_castle_moss import Host, Moss, group
    from refine_castle_vines import mesh_tree

    class LeafMoss(Moss):
        def cushion(self, point, normal, tangent, radius, height):
            # A single cushion has a fan of short, bent blades with varied widths.
            side = normal.cross(tangent)
            phase = self.rng.uniform(0,tau)
            super().cushion(point,normal,tangent,radius*.79,height*.76)
            for i in range(self.rng.randint(3,7) if detailed else 3):
                angle = phase+i*2.399963
                radial = tangent*cos(angle)+side*sin(angle)
                axis = (normal*.57+radial*.74).normalized()
                across = normal.cross(radial).normalized()
                root = point+radial*(radius*.12)+normal*.007
                append_leaf(self,root,axis,across,self.rng.uniform(.014,.039),
                            self.rng.uniform(.0029,.0061),self.rng.choice((1,2,2,3,4)))

    root = group(model,'MOSS_ROOT')
    materials = clay_materials()
    dry = mesh_tree([obj for obj in meshes if not obj.get('art_module','').startswith('TERRACE')
                     and 'overlapping tile course' not in obj.name])[0]
    tree = mesh_tree([obj for obj in meshes if 'glass' in obj.name.lower() or 'door' in obj.name.lower()])[0]
    placements = []
    for house,parts in sorted(inventory(meshes).items()):
        if not parts:
            continue
        label = 'MOSS_HOUSE_'+normalize_name(house)
        objects = {}
        child = group(root,label)
        rng = Random(crc32(house.encode()))
        occupied = []

        def feature(kind):
            if kind not in objects:
                collection = group(child,label+' | '+kind)
                batch = LeafMoss(collection,materials,0,gears,moving,True,
                                 density=0 if layout else 760 if detailed else 155,mottled=not layout)
                batch.patches = occupied
                objects[kind] = batch
            return objects[kind]

        def spot(kind, host, point, normal, radius, depth, angle):
            batch = feature(kind)
            seed = rng.randrange(2**32)
            batch.rng = Random(seed)
            planted = batch.patch(host,point,normal,radius,depth,angle)
            if planted:
                placements.append((label,kind,tuple(round(v,3) for v in point)))
            return planted

        def drip(host, point, normal, fall, seed):
            batch = feature('MOSS_EAVE_FRINGE')
            local = Random(seed)
            edge = UP.cross(normal).normalized()
            if edge.length_squared<.5:
                return
            foliage = []
            for i in range(local.randint(2,4)):
                root = point + edge*(i*local.uniform(.020,.035)-.035)
                attached,initial,_,_ = host.tree.find_nearest(root)
                if (attached-root).length>.041:
                    continue
                start = attached-initial*.006
                tail = fall*local.uniform(.41,1)
                tip = attached-UP*tail+normal*local.uniform(.018,.069)+edge*local.uniform(-.061,.061)
                curve = [start,attached+normal*.027-UP*tail*.15,start.lerp(tip,.55)+normal*.033,tip]
                foliage.append((curve,local.uniform(.008,.015),local.uniform(0,tau)))
            if not foliage:
                return
            first,first_face = len(batch.vertices),len(batch.faces)
            for curve,radius,turn in foliage:
                bend(batch,curve,.0025,radius,turn,1)
            verts = batch.vertices[first:]
            candidate = BVHTree.FromPolygons(verts,[tuple(i-first for i in face) for face in batch.faces[first_face:]])
            if not gears.permits_mesh(verts,candidate) or candidate.overlap(moving) or candidate.overlap(tree):
                del batch.vertices[first:]
                del batch.faces[first_face:]
                del batch.colors[first_face:]
                return
            batch.supports.add(host.name)
            placements.append((label,'MOSS_EAVE_FRINGE',tuple(round(v,3) for v in point)))
            if layout:
                return
            for curve,_,turn in foliage:
                for index in range(2 if detailed else 1):
                    start,end = curve[1+index:3+index]
                    stem_axis = (end-start).normalized()
                    base = start.lerp(end,local.uniform(.23,.77))
                    skew = edge*cos(turn+index)+normal*sin(turn+index)
                    out = skew-stem_axis*skew.dot(stem_axis)
                    if out.length_squared<.04:
                        out = stem_axis.orthogonal()
                    leaf_axis = (out.normalized()+stem_axis*.28).normalized()
                    leaf_start, leaf_face = len(batch.vertices),len(batch.faces)
                    append_leaf(batch,base,leaf_axis,stem_axis.cross(leaf_axis).normalized(),
                                local.uniform(.016,.029),.006,2+index%2)
                    leaf = BVHTree.FromPolygons(batch.vertices[leaf_start:],
                                               [tuple(i-leaf_start for i in f) for f in batch.faces[leaf_face:]])
                    if not candidate.overlap(leaf):
                        del batch.vertices[leaf_start:]
                        del batch.faces[leaf_face:]
                        del batch.colors[leaf_face:]

        def micro(host, spot_position, normal, seed):
            if layout or normal.z<.7:
                return
            batch = feature('MOSS_MICRO_PLANTS')
            local = Random(seed)
            if local.random()>.19:
                return
            for i in range(local.randint(2,3)):
                angle = local.uniform(0,tau)
                direction = Vector((cos(angle),sin(angle),0))
                base = spot_position+direction*.019 + normal*.005
                height = local.uniform(.028,.078)
                tip = base+UP*height+direction*height*.25
                knee = base.lerp(tip,.43)+direction*.006
                bend(batch,(base,knee,tip),.001,.002,angle,2)
                for j in range(1,4):
                    contact = knee.lerp(tip,(j-1)/3)
                    axis = direction if j%2 else -direction
                    append_leaf(batch,contact,(axis+UP*.24).normalized(),UP.cross(axis),
                                height*(.34-.055*j),.0045,local.randrange(2,5))
                if local.random()<.15:
                    for k in range(5):
                        a = angle+k*tau/5
                        petal = Vector((cos(a),sin(a),0))
                        append_leaf(batch,tip,petal,UP.cross(petal),.009,.004,5)
            batch.supports.add(host.name)

        for obj in parts:
            name = re.sub(r'\.\d{3}$','',obj.name)
            if name.endswith(ROOF_SUFFIX):
                host = Host(obj,dry)
                is_hip = name.endswith(' hipped roof')
                is_timber = name.endswith(' uneven roof strip')
                gx,gy = (6,10) if is_hip else (3,5)
                for row in range(gy):
                    for col in range(gx):
                        x = (col+rng.uniform(.23,.77))/gx-.5
                        y = (row+rng.uniform(.23,.77))/gy-.5
                        origin = host.center+Vector((x*host.extent.x,y*host.extent.y,host.extent.z+1))
                        point,normal,_,_ = host.tree.ray_cast(origin,-UP)
                        if point is None or normal.z<.31 or not host.exposed(point,normal):
                            continue
                        elevation = (point.z-host.center.z)/max(.1,host.extent.z)+.5
                        if elevation>.68 and rng.random()<.88:
                            kind,length,width = 'MOSS_ROOF_RIDGE',rng.uniform(.15,.33),rng.uniform(.065,.135)
                        elif elevation<.36 and rng.random()<.51:
                            kind,length,width = 'MOSS_ROOF_CUSHION',rng.uniform(.062,.142),rng.uniform(.045,.091)
                        elif rng.random()<(.34 if is_timber else .24):
                            kind,length,width = 'MOSS_ROOF_CARPET',rng.uniform(.087,.258),rng.uniform(.055,.116)
                        else:
                            continue
                        accepted = spot(kind,host,point,normal,length,width,rng.uniform(-.55,.55))
                        micro_seed = rng.randrange(2**32)
                        if accepted:
                            micro(host,point,normal,micro_seed)
                if is_hip and len(obj.data.vertices)>=16:
                    # The second authored perimeter is the outward drip edge.
                    eaves = [obj.matrix_world@v.co for v in obj.data.vertices[8:16]]
                    for a,b in zip(eaves,eaves[1:]+eaves[:1]):
                        if (b-a).length<.46:
                            continue
                        for fraction in sorted(rng.sample((.18,.34,.57,.79,.9),rng.randint(1,3))):
                            p = a.lerp(b,fraction)
                            direction = p-host.center
                            direction.z = 0
                            direction.normalize()
                            if host.exposed(p,direction):
                                fall = rng.uniform(.15,.24) if rng.random()<.14 else rng.uniform(.042,.132)
                                drip(host,p,direction,fall,rng.randrange(2**32))
            elif name.endswith(('stone walls','masonry bearing course','timber cornice','masonry foot',
                                'bearing floor','projecting timber gallery','sill','tapered stair masonry')) or house.isupper():
                host = Host(obj,dry)
                sill = name.endswith('sill')
                chimney = 'tall stack masonry foot' in name
                surface = 'MOSS_CHIMNEY_BASE' if chimney else 'MOSS_WINDOW_SILL' if sill else 'MOSS_WALL_CRACK'
                if name.endswith(('timber cornice','projecting timber gallery','bearing floor')):
                    surface = 'MOSS_LEDGE'
                distance = min(.103,host.extent.z*.24)
                for side in SIDES:
                    for u,v in ((-.31,-.32),(.19,-.37),(.34,.23)) if 'stone walls' in name else ((-.21,-.12),(.24,.23)):
                        hit = host.sample(side,u+rng.uniform(-.07,.07),v)
                        if hit:
                            point,normal = hit
                            radius = rng.uniform(.072,.184) if not sill else rng.uniform(.045,.108)
                            spot(surface,host,point,normal,radius,distance*rng.uniform(.66,1),rng.uniform(-.22,.28))
                            if surface=='MOSS_LEDGE' and rng.random()<.32:
                                drip(host,point,side,rng.uniform(.064,.138),rng.randrange(2**32))

        for kind,batch in objects.items():
            if not batch.faces:
                continue
            result = batch.finish()
            result.name = label+' | '+kind
            result['art_module'] = label
            result['art_parent'] = 'MOSS_ROOT'
            result['moss_vertex_bake'] = not layout
    root['layout_positions'] = len(placements)
    root['layout_signature'] = str(crc32(repr(placements).encode()))
    print('MOSS HOUSE ASSEMBLY',len(root.children),'groups',len(placements),'locations',root['layout_signature'],flush=True)

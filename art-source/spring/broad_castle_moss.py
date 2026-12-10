"""Drape connected mats over the assembled castle's exposed stone, roof and hull."""

from math import cos, sin, tau
from zlib import crc32

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from add_castle_moss import Host, Moss, group
from castle_house_moss import ROOF_SUFFIX, clay_materials, inventory, normalize_name
from finish_castle_vines import GearClearance, motion_obstacles
from refine_castle_vines import mesh_tree


UP = Vector((0,0,1))
SIDES = tuple(Vector((x,y,0)) for x,y in ((1,0),(-1,0),(0,1),(0,-1)))


def world_center(obj):
    return sum((obj.matrix_world@Vector(v) for v in obj.bound_box),Vector())/8


def clear_patches(root):
    for collection in tuple(root.children):
        clear_patches(collection)
        bpy.data.collections.remove(collection)
    for obj in tuple(root.objects):
        bpy.data.objects.remove(obj,do_unlink=True)


class Carpet:
    def __init__(self, mesh, clear, openings):
        self.mesh = mesh
        self.clear = clear
        self.openings = openings
        self.rng = mesh.rng

    def projection(self, target, guide):
        point,normal,_,_ = target.ray_cast(guide+self.normal*self.reach,-self.normal,2*self.reach)
        if point is None or normal.dot(self.normal)<self.minimum:
            return None
        visible,_,_,_ = self.clear.ray_cast(point+normal*.105,-normal,.109)
        if visible is None or (visible-point).length > .016:
            return None
        return point,normal

    def drape(self, target, seed, normal, along, width, length, depth, *, reach=.38, minimum=.44):
        self.normal,self.reach,self.minimum = normal,reach,minimum
        center = self.projection(target,seed)
        if center is None:
            return False
        p,n = center
        for origin,taken in self.mesh.patches:
            if (p-origin).length < (length+taken)*.56:
                return False
        phase = self.rng.uniform(0,tau)
        count = 32
        rings = (.20,.37,.54,.70,.86,1)
        borders = []
        for index in range(count):
            angle = index*tau/count
            scallop = 1+.15*sin(3*angle+phase)+.094*cos(6*angle-phase)+self.rng.uniform(-.105,.12)
            spread = (along*(length*cos(angle))+width*(depth*sin(angle)))*scallop
            scale = 0
            for trial in (.18,.31,.43,.54,.67,.78,.89,1):
                if self.projection(target,p+spread*trial) is None:
                    break
                scale = trial
            if scale < .18:
                return False
            borders.append(spread*scale)
        # A patch that can only hang on a slim strip reads as a fleck. Use broader
        # seeds and reject that patch instead of shrinking the entire silhouette.
        if sum(b.length for b in borders)/count < max(.22,length*.36):
            return False
        station = [self.projection(target,p+spread*ring) for ring in rings for spread in borders]
        if any(hit is None for hit in station):
            return False
        heights = [self.rng.uniform(.008,.026) if index<count*(len(rings)-1) else self.rng.uniform(.003,.008)
                   for index in range(len(station))]
        vertices = [p+n*.021]+[q+direction*h for (q,direction),h in zip(station,heights,strict=True)]
        if max(max(v[i] for v in vertices)-min(v[i] for v in vertices) for i in range(3)) < .53:
            return False
        bottom = len(vertices)
        vertices.append(p-n*.027)
        vertices.extend(q-direction*.018 for q,direction in station[-count:])
        edge = (len(rings)-1)*count
        faces = []
        for i in range(count):
            a,b = i+1,(i+1)%count+1
            faces.append((0,a,b))
            for ring in range(len(rings)-1):
                c,d = a+ring*count,b+ring*count
                faces.append((c,c+count,d+count,d))
            faces.extend(((edge+a,bottom+a,bottom+b,edge+b),(bottom,bottom+b,bottom+a)))
        candidate = BVHTree.FromPolygons(vertices,faces)
        if candidate.overlap(self.openings) or candidate.overlap(self.mesh.motion) or not self.mesh.gears.permits_mesh(vertices,candidate):
            return False
        self.mesh.append(vertices,faces,0)
        for index,face in enumerate(faces):
            if max(face)<bottom:
                value = .29*cos(index*.84+phase)+.34*sin(index*1.83+phase*.62)+.21*self.rng.random()
                self.mesh.colors[-len(faces)+index] = 3 if value>.64 else 2 if value>.16 else 1
        self.mesh.patches.append((p,length))
        return True

    def wall(self, obj, sides, u_values, v, length, depth, target=None):
        host = Host(obj,self.clear)
        for side in sides:
            h = host.extent.z
            cross = UP.cross(side)
            w = sum(abs(cross[i])*host.extent[i] for i in (0,1))
            span = sum(abs(side[i])*host.extent[i] for i in (0,1))
            if w<.40 or h<.16:
                continue
            for u in u_values:
                seed = host.center+cross*(u*w)+UP*(v*h)+side*span*.45
                field = target if target is not None else host.tree
                for shift in (0,-.14,.14):
                    if self.drape(field,seed+UP*shift,side,cross,UP,min(length,w*.46),min(depth,h*.41),
                                  reach=max(.45,span*.54),minimum=.36):
                        self.mesh.supports.add(obj.name)
                        break

    def roof(self, roof, attached):
        tree,_ = mesh_tree(attached)
        points = [roof.matrix_world@Vector(v) for v in roof.bound_box]
        center = world_center(roof)
        span_x = max(v.x for v in points)-min(v.x for v in points)
        span_y = max(v.y for v in points)-min(v.y for v in points)
        for u,v,sx,sy in ((-.23,.12,.29,.43),(.23,-.20,.23,.34)):
            for offset in (v,v*.5,v-.14):
                origin = center+Vector((u*span_x,offset*span_y,0))
                if self.drape(tree,origin,UP,Vector((0,1,0)),Vector((1,0,0)),
                              min(2.5,max(.48,sy*span_y)),min(1.08,max(.31,sx*span_x)),reach=3.2,minimum=.30):
                    self.mesh.supports.add(roof.name)
                    break

    def finish(self, label):
        if not self.mesh.faces:
            return 0
        obj = self.mesh.finish()
        obj.name = label+' | MOSS_CARPETS'
        obj['art_module'] = label
        obj['art_parent'] = 'MOSS_ROOT'
        obj['moss_vertex_bake'] = True
        obj['continuous_moss_mats'] = len(self.mesh.patches)
        return len(self.mesh.patches)


def build_broad_moss(model):
    root = model.children['MOSS_ROOT']
    clear_patches(root)
    clear_patches(model.children['CASTLE_MOSS'])
    meshes = sorted((o for o in model.all_objects if o.type=='MESH' and not o.hide_render and len(o.data.polygons)),
                    key=lambda o:o.name)
    structure = [o for o in meshes if o.get('art_module') not in ('TERRACE_TREES','TERRACE_OVERGROWTH',
                                                                'TERRACE_PLANTING','STACKED_GARDEN_VINES')]
    solid = mesh_tree(structure)[0]
    openings = mesh_tree([o for o in structure if ' glass' in o.name.lower() or ' door' in o.name.lower()])[0]
    materials = clay_materials()
    gears = GearClearance(model)
    moving = motion_obstacles(model,tuple(i*.06 for i in range(-6,7)))

    def carpet(label):
        return Carpet(Moss(group(root,label),materials,crc32(label.encode()),gears,moving,True),solid,openings)

    total = 0
    for name,parts in sorted(inventory(structure).items()):
        label = 'MOSS_HOUSE_'+normalize_name(name)
        moss = carpet(label)
        for obj in parts:
            if obj.name.endswith(ROOF_SUFFIX):
                moss.roof(obj,[o for o in parts if o==obj or o.name.startswith(obj.name+' overlapping tile')])
            elif obj.name.endswith(('stone walls','bearing floor','masonry bearing course','timber cornice','masonry foot',
                                    'tapered stair masonry','projecting timber gallery')) or name.isupper():
                moss.wall(obj,SIDES,(.06,),-.28,1.10,.27)
        total += moss.finish(label)

    hull = carpet('MOSS_HULL')
    shell_names = ('Forward main boiler closed shell','Aft high boiler closed shell',
                   'Port auxiliary boiler closed shell','Starboard interlocking service drum')
    steel = [o for o in structure if o.name in shell_names or 'warped steel plate' in o.name]
    panels = mesh_tree(steel)[0]
    for name in shell_names:
        shell = bpy.data.objects[name]
        for i in range(8):
            angle = i*tau/8
            side = Vector((cos(angle),sin(angle),0))
            hull.wall(shell,(side,),(-.12,.18),-.22,1.24,.43,panels)
    total += hull.finish('MOSS_HULL')

    details = {
        'MOSS_GARDEN_MASONRY': ('Garden rim','Tree atrium rib','Rear bay abutting','Enclosed timber link'),
        'MOSS_GARDEN_ROOTS': ('Root chamber rim','Main cherry trunk','Suspended root chamber'),
        'MOSS_STERN_LANDINGS': ('Weathered stern planter','Tree root overlook balcony','Conservatory raised foundation'),
    }
    for label,prefixes in details.items():
        moss = carpet(label)
        for obj in structure:
            if obj.name.startswith(prefixes):
                moss.wall(obj,SIDES,(.08,),-.08,.93,.29)
        total += moss.finish(label)
    root['continuous_moss_mats'] = total
    print('CONTINUOUS CASTLE MOSS',total,'mats',flush=True)

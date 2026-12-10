"""Add surface-fitted moss to the studio castle and assemble the review Blend."""

import argparse
import json
from math import cos, sin, sqrt, tau
from pathlib import Path
from random import Random
import sys

import bmesh
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import area_tri

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from animate_castle_gears import WING_CYCLE, animate_rotors, animate_wings
from finish_castle_vines import GearClearance, motion_obstacles
from refine_castle_vines import mesh_tree, world
from wrap_castle_hull_vines import add_hull_vines


UP = world(0, 1, 0)
FRONT = world(0, 0, 1)
RIGHT = world(1, 0, 0)
SIDES = (FRONT, RIGHT, -FRONT, -RIGHT)
ROOT_NAME = 'CASTLE_MOSS'


def group(parent, name):
    collection = bpy.data.collections.new(name)
    parent.children.link(collection)
    return collection


def clay(name, value):
    material = bpy.data.materials.new(name)
    material.diffuse_color = (value, value, value, 1)
    shader = next(node for node in material.node_tree.nodes if node.type == 'BSDF_PRINCIPLED')
    shader.inputs['Base Color'].default_value = material.diffuse_color
    shader.inputs['Roughness'].default_value = .94
    return material


class Host:
    def __init__(self, obj, solid):
        self.name = obj.name
        corners = [obj.matrix_world @ Vector(p) for p in obj.bound_box]
        self.center = sum(corners, Vector()) / len(corners)
        self.extent = Vector(tuple(max(p[i] for p in corners) - min(p[i] for p in corners) for i in range(3)))
        self.tree = mesh_tree((obj,))[0]
        self.solid = solid

    def sample(self, normal, u, v):
        side = UP.cross(normal)
        depth = sum(abs(normal[i]) * self.extent[i] for i in range(3)) / 2 + 1
        span = sum(abs(side[i]) * self.extent[i] for i in range(3))
        start = self.center + normal * depth + side * (u * span) + UP * (v * self.extent.z)
        point, face, _, _ = self.tree.ray_cast(start, -normal)
        if point is not None and face.dot(normal) > .48 and self.exposed(point, face):
            return point, face
        return None

    def exposed(self, point, normal):
        nearest, _, _, _ = self.solid.ray_cast(point + normal*.09, -normal, .092)
        return nearest is not None and (nearest-point).length < .008

    def project(self, point, normal):
        hit, hit_normal, _, _ = self.tree.ray_cast(point + normal*.13, -normal, .26)
        if hit is not None and hit_normal.dot(normal) > .70 and self.exposed(hit, hit_normal):
            return hit, hit_normal
        return None


class Moss:
    def __init__(self, collection, materials, seed, gears, motion, detailed, *, density=None, mottled=False):
        self.collection = collection
        self.materials = materials
        self.rng = Random(seed)
        self.gears, self.motion = gears, motion
        self.detailed = detailed
        self.density = (720 if detailed else 54) if density is None else density
        self.mottled = mottled
        self.patches = []
        self.supports = set()
        self.vertices, self.faces, self.colors = [], [], []
        self.tufts = 0

    def append(self, vertices, faces, color):
        offset = len(self.vertices)
        self.vertices.extend(vertices)
        self.faces.extend(tuple(offset+i for i in face) for face in faces)
        self.colors.extend([color] * len(faces))

    def cushion(self, point, normal, tangent, radius, height):
        side = normal.cross(tangent)
        phase = self.rng.uniform(0,tau)
        steps = 5
        base = point-normal*.004
        vertices = [base,point+normal*height+tangent*radius*.12]
        for lift, scale in ((.05,1),(.56,.71)):
            for i in range(steps):
                angle = i*tau/steps+phase
                width = radius*scale*self.rng.uniform(.79,1.16)
                vertices.append(base+normal*(height*lift)+(tangent*cos(angle)+side*sin(angle))*width)
        faces = []
        for i in range(steps):
            a,b = 2+i, 2+(i+1)%steps
            faces.extend([(0,b,a),(a,b,b+steps,a+steps),(a+steps,b+steps,1)])
        self.append(vertices,faces,self.rng.choice((1,2,2,3)))
        self.tufts += 1

    def patch(self, host, point, normal, length, width, turn):
        side0 = (RIGHT if abs(normal.z)>.96 else UP).cross(normal).normalized()
        up0 = normal.cross(side0)
        tangent = side0*cos(turn)+up0*sin(turn)
        side = normal.cross(tangent)
        for previous,along,across,length0,width0 in self.patches:
            delta = point-previous
            distance = delta.length
            if distance >= 1.50*(length+length0):
                continue
            if distance < .005:
                return
            direction = delta/distance
            a = sqrt((length*tangent.dot(direction))**2+(width*side.dot(direction))**2)
            b = sqrt((length0*along.dot(direction))**2+(width0*across.dot(direction))**2)
            if distance < 1.48*(a+b)+.004:
                return
        rng = self.rng
        phase = rng.uniform(0,tau)
        steps = 20 if length>.12 else 10
        height = rng.uniform(.007,.015)
        rim = []
        for i in range(steps):
            angle = i*tau/steps
            scallop = 1+.18*sin(3*angle+phase)+.13*cos(7*angle-phase)+rng.uniform(-.16,.13)
            shift = tangent*(length*cos(angle))+side*(width*sin(angle))
            rim.append(shift*scallop)
        layers = (.36,.68,1) if self.detailed and length>.12 else (.57,1)
        hits = [host.project(point+shift*ring,normal) for ring in layers for shift in rim]
        if any(hit is None for hit in hits):
            return
        vertices = [point+normal*height]
        edge = steps*(len(layers)-1)
        vertices.extend(p+n*(height*rng.uniform(.22,1.26) if i<edge else rng.uniform(.0018,.0035))
                        for i,(p,n) in enumerate(hits))
        bottom = len(vertices)
        vertices.append(point-normal*.006)
        vertices.extend(p-n*.006 for p,n in hits[-steps:])
        faces = []
        for i in range(steps):
            a,b = i+1,(i+1)%steps+1
            faces.append((0,a,b))
            for layer in range(len(layers)-1):
                c,d = a+steps*layer,b+steps*layer
                faces.append((c,c+steps,d+steps,d))
            e,f = bottom+a,bottom+b
            faces.extend([(edge+a,e,f,edge+b),(bottom,f,e)])
        if any(sum(area_tri(vertices[f[0]],vertices[f[j]],vertices[f[j+1]])
                   for j in range(1,len(f)-1)) <= 1e-8 for f in faces):
            return

        cuticle = BVHTree.FromPolygons(vertices,faces)
        if cuticle.overlap(self.motion) or not self.gears.permits_mesh(vertices,cuticle):
            return
        self.append(vertices,faces,rng.choice((0,0,1)))
        if self.mottled:
            for index,face in enumerate(faces):
                # Keep the rim dark and vary the gray shade across the exposed bed.
                if max(face)<bottom:
                    around,band = divmod(index,len(layers)+2)
                    highlight = sin(around*1.19+phase)+.45*cos(around*2.7-phase)
                    self.colors[-len(faces)+index] = 2 if band<2 and highlight>1.03 else 1 if highlight>-.37 else 0
        detail_start, detail_face = len(self.vertices),len(self.faces)
        tuft_start = self.tufts
        bunches = max(3,round(length*width*self.density)) if length>.115 and self.density else 0
        angle_origin = rng.uniform(0,tau)
        occupied = []
        for _ in range(bunches):
            angle = rng.uniform(0,tau)
            rad = sqrt(rng.random())*rng.uniform(.75,1.02)
            if self.detailed and sin(angle*3+angle_origin)<-.53:
                rad *= .73
            offset = tangent*(length*rad*cos(angle))+side*(width*rad*sin(angle))
            hit = host.project(point+offset,normal)
            if hit:
                p,n = hit
                root,_,_,_ = cuticle.ray_cast(p+n*.07,-n,.07)
                radius = rng.uniform(.011,.021) if self.mottled else rng.uniform(.006,.015)
                if root is None or any((root-q).length < .91*(radius+previous) for q,previous in occupied):
                    continue
                occupied.append((root,radius))
                tuft_tangent = (RIGHT if abs(n.z)>.96 else UP).cross(n).normalized()
                height = rng.uniform(.017,.031) if self.mottled else rng.uniform(.011,.024)
                self.cushion(root,n,tuft_tangent,radius,height)
        if self.tufts>tuft_start:
            detail = self.vertices[detail_start:]
            tree = BVHTree.FromPolygons(detail,[tuple(i-detail_start for i in f) for f in self.faces[detail_face:]])
            if tree.overlap(self.motion) or not self.gears.permits_mesh(detail,tree):
                del self.vertices[detail_start:]
                del self.faces[detail_face:]
                del self.colors[detail_face:]
                self.tufts = tuft_start
        self.patches.append((point,tangent,side,length,width))
        self.supports.add(host.name)
        return True

    def grow(self, host, normal, u, v, length, width, turn):
        hit = host.sample(normal,u,v)
        if hit is None:
            return
        p,n = hit
        self.patch(host,p,n,length,width,turn)
        side = UP.cross(n).normalized()
        up = n.cross(side)
        # The wet edge breaks into isolated flecks across the dry surrounding surface.
        for _ in range(3 if self.detailed else 1):
            angle = self.rng.uniform(0,tau)
            x = length*cos(angle)*self.rng.uniform(.95,1.53)
            y = width*sin(angle)*self.rng.uniform(1.12,1.85)
            offset = side*(x*cos(turn)-y*sin(turn))+up*(x*sin(turn)+y*cos(turn))
            speck = host.project(p+offset,n)
            if speck:
                a,b = speck
                radius = self.rng.uniform(.025,.073)
                self.patch(host,a,b,radius,radius*self.rng.uniform(.44,.84),angle)

    def finish(self):
        if not self.faces:
            raise ValueError(f'No moss on {self.collection.name}')
        mesh = bpy.data.meshes.new(self.collection.name+' mesh')
        mesh.from_pydata(self.vertices,[],self.faces)
        for material in self.materials:
            mesh.materials.append(material)
        for color,face in zip(self.colors,mesh.polygons,strict=True):
            face.material_index = min(color,len(self.materials)-1)
            face.use_smooth = True
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
        assert all(e.is_manifold and e.is_contiguous for e in bm.edges)
        invalid = [face.index for face in bm.faces if face.calc_area()<=1e-8]
        assert not invalid,(self.collection.name,invalid[:8])
        bm.to_mesh(mesh)
        bm.free()
        mesh.update()
        obj = bpy.data.objects.new(self.collection.name,mesh)
        self.collection.objects.link(obj)
        obj['art_module'] = ROOT_NAME
        obj['moss_supports'] = sorted(self.supports)
        mesh.calc_loop_triangles()
        print('MOSS',obj.name,'patches',len(self.patches),'tufts',self.tufts,
              'triangles',len(mesh.loop_triangles),flush=True)
        return obj


def clad_hull(meshes, solid, moss):
    plate_series = (
        'Front main boiler reapplied cladding','Aft vessel new armour courses','Lower port machinery apron',
        'Port shoulder casing behind the houses','Starboard shoulder casing behind the houses',
    )
    for obj in meshes:
        name = obj.name
        if 'warped steel plate ' not in name or not name.startswith(plate_series):
            continue
        host = Host(obj,solid)
        for direction in SIDES:
            for u,v,length,width,turn in ((-.22,-.35,.32,.098,.2),(.25,.19,.19,.063,.94)):
                moss.grow(host,direction,u,v,length,width,turn+moss.rng.uniform(-.38,.38))
    for obj in meshes:
        if obj.name not in ('Forward main boiler closed shell','Aft high boiler closed shell',
                            'Port auxiliary boiler closed shell','Starboard interlocking service drum'):
            continue
        host = Host(obj,solid)
        for i in range(12):
            angle = i*tau/12
            direction = RIGHT*cos(angle)+FRONT*sin(angle)
            for u,v,length,width,turn in ((-.12,-.14,.38,.14,1.02),(.09,-.32,.26,.092,.54),(.13,.20,.25,.089,1.24)):
                moss.grow(host,direction,u,v,length,width,turn+moss.rng.uniform(-.4,.4))


def transfer_chimneys(source):
    """Use the exact smoke-stack meshes generated for the game on the finished Blend."""
    collection = bpy.data.collections['STACKS_AND_PRESSURE_VENTS']
    originals = {o.name:o for o in collection.objects if o.type=='MESH'}
    anchors = bpy.data.collections['INTERACTION_ANCHORS']
    with bpy.data.libraries.load(str(source),link=False) as (available, imported):
        names = [name for name in available.objects if name in originals or
                 (name.startswith('STEAM_VENT_') and name not in anchors.objects)]
        imported.objects = list(names)
    assert len(originals) == 30 and all(name in names for name in originals)
    for name,obj in zip(names,imported.objects,strict=True):
        if name not in originals:
            anchors.objects.link(obj)
            continue
        original = originals[name]
        original.data = obj.data
        original.matrix_world = obj.matrix_world
        bpy.data.objects.remove(obj,do_unlink=True)


def profile():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('output',type=Path)
    args.add_argument('--chimneys',required=True,type=Path)
    args.add_argument('--layout',action='store_true')
    return args.parse_args(sys.argv[sys.argv.index('--')+1:])


def build_moss(model, *, detailed, layout=False):
    from castle_house_moss import add_house_moss

    meshes = sorted((obj for obj in model.all_objects if obj.type=='MESH' and not obj.hide_render),
                    key=lambda obj:obj.name)
    solid = mesh_tree([obj for obj in meshes if not obj.get('art_module','').startswith('TERRACE')])[0]
    cycle = json.loads(WING_CYCLE.read_text(encoding='utf-8'))
    maximum = max(abs(angle) for _,angle in cycle['poses'])
    poses = tuple(maximum*i/12 for i in range(-12,13))
    moving = motion_obstacles(model,poses)
    gears = GearClearance(model)
    root = group(model,ROOT_NAME)
    materials = [clay('Moss | '+name,value) for name,value in (
        ('flat felt',.209),('coarse crust',.245),('soft cushion',.297),('dry tips',.329),
    )[:4 if detailed else 1]]
    hull = Moss(group(root,'Moss on hull seams and boiler armour'),materials,205,gears,moving,detailed)
    clad_hull(meshes,solid,hull)
    obj = hull.finish()
    obj['art_module'] = 'MOSS_HULL'
    obj['art_parent'] = 'MOSS_ROOT'
    add_house_moss(model,meshes,gears,moving,detailed=detailed,layout=layout)
    add_hull_vines(model,gears,moving,detailed=detailed)


def main():
    args = profile()
    if args.output.resolve() == Path(bpy.data.filepath).resolve() or bpy.data.collections.get(ROOT_NAME):
        raise ValueError('Open the original animated castle and use a different output file')
    transfer_chimneys(args.chimneys.resolve())
    scene = bpy.context.scene
    scene.frame_set(scene.frame_start)
    build_moss(bpy.data.collections['SKY_CASTLE'],detailed=True,layout=args.layout)
    animate_wings(scene)
    animate_rotors(scene)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(args.output.resolve()),compress=True)


if __name__ == '__main__':
    main()

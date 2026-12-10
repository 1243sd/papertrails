"""Grow branches, tendrils and instanced ivy on the approved primary-vine review."""

import argparse
from bisect import bisect_right
from collections import defaultdict
from dataclasses import dataclass
from math import ceil, cos, floor, pi, sin, tau
from pathlib import Path
from random import Random
import sys
from types import SimpleNamespace
from zlib import crc32

import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import interpolate_bezier

sys.path.insert(0,str(Path(__file__).resolve().parent))
from generate_ivy_leaves import IvyLibrary, LeafInstance, leaf_frame
from refine_castle_vines import COLLECTION_NAME, REGIONS, legacy_vines, make_primary, mesh_tree, render_views


UP = Vector((0,0,1))


@dataclass(frozen=True)
class Growth:
    branches_per_m: float
    leaves_per_m: float
    spread: float
    tendrils_per_m: float
    detail: str
    leaf_scale: float = 1.0


GROWTH = (
    Growth(2.05,12.8,.77,.30,'Close'),
    Growth(2.43,14.9,.79,.34,'Close'),
    Growth(1.66,10.4,.61,.28,'Close'),
    Growth(2.20,13.5,.73,.36,'Close'),
    Growth(1.36,8.0,.46,.21,'Distant'),
    Growth(1.25,5.5,.26,.30,'Distant'),
)


class VinePath:
    def __init__(self, curve):
        knots = curve.data.splines[0].bezier_points
        points,radii = [],[]
        for a,b in zip(knots,knots[1:]):
            samples = interpolate_bezier(a.co,a.handle_right,b.handle_left,b.co,9)
            points.extend(samples[:-1])
            radii.extend(curve.data.bevel_depth*(a.radius+(b.radius-a.radius)*i/8) for i in range(8))
        points.append(knots[-1].co.copy())
        radii.append(knots[-1].radius*curve.data.bevel_depth)
        self.points,self.radii = points,radii
        self.distances = [0.0]
        for a,b in zip(points,points[1:]):
            self.distances.append(self.distances[-1]+(b-a).length)
        self.length = self.distances[-1]

    def at(self,fraction):
        distance = self.length*fraction
        j = min(len(self.points)-1,max(1,bisect_right(self.distances,distance)))
        a,b = self.points[j-1:j+1]
        weight = (distance-self.distances[j-1])/(self.distances[j]-self.distances[j-1])
        radius = self.radii[j-1]+(self.radii[j]-self.radii[j-1])*weight
        return a.lerp(b,weight),(b-a).normalized(),radius


def motion_obstacles(model, wing_angles=(-.16,-.08,0,.08,.16)):
    pieces = []
    for pivot in model.all_objects:
        name = pivot.name.removeprefix('EditPivot_')
        if not pivot.name.startswith('EditPivot_'):
            continue
        if name.startswith('WING_'):
            axis,angles = 'Y',wing_angles
        elif name in ('HIGH_WINDMILL','CORE_GIMBAL') or name.startswith(('ROTOR_','GEAR_')):
            # Game glTF Z maps to Blender Y, and glTF Y maps to Blender Z.
            axis = 'X' if name.startswith('ROTOR_') else ('Z' if name=='CORE_GIMBAL' else 'Y')
            angles = [i*tau/16 for i in range(16)]
        else:
            continue
        frame = pivot.matrix_world
        for angle in angles:
            delta = frame @ Matrix.Rotation(angle,4,axis) @ frame.inverted()
            pieces.extend(SimpleNamespace(name=obj.name,data=obj.data,matrix_world=delta @ obj.matrix_world)
                          for obj in pivot.children if obj.type=='MESH')
    return mesh_tree(pieces)[0]


class GearClearance:
    """Reserve the full tooth sweep around each shaft, with extra space for plant tips."""

    def __init__(self,model,padding=.35):
        self.envelopes = []
        vertices,faces = [],[]
        sides = 64
        for pivot in model.all_objects:
            if not pivot.name.startswith('EditPivot_GEAR_'):
                continue
            inverse = pivot.matrix_world.inverted()
            points = [inverse @ child.matrix_world @ v.co for child in pivot.children
                      if child.type=='MESH' for v in child.data.vertices]
            radius = max((p.x*p.x+p.z*p.z)**.5 for p in points)+padding
            low,high = min(p.y for p in points)-padding,max(p.y for p in points)+padding
            self.envelopes.append((pivot.name,inverse,low,high,radius))
            radius /= cos(pi/sides)
            start = len(vertices)
            for y in (low,high):
                vertices.extend(pivot.matrix_world @ Vector((radius*cos(tau*i/sides),y,radius*sin(tau*i/sides)))
                                for i in range(sides))
            for i in range(sides):
                j = (i+1)%sides
                faces.append((start+i,start+j,start+sides+j,start+sides+i))
            faces.extend((tuple(start+i for i in range(sides)),
                          tuple(start+sides+i for i in reversed(range(sides)))))
        self.boundary = BVHTree.FromPolygons(vertices,faces)

    def contains(self,point):
        for _,inverse,low,high,radius in self.envelopes:
            local = inverse @ point
            if low<=local.y<=high and local.x*local.x+local.z*local.z<=radius*radius:
                return True
        return False

    def permits_mesh(self,vertices,candidate):
        return not (candidate.overlap(self.boundary) or any(self.contains(v) for v in vertices))


class Clearance:
    def __init__(self,model):
        meshes = [obj for obj in model.all_objects if obj.type=='MESH' and not obj.hide_render]
        architecture = [obj for obj in meshes if not obj.get('art_module','').startswith('TERRACE')]
        self.support = mesh_tree(architecture)[0]
        obstruction = architecture+[obj for obj in meshes if obj.get('art_module')=='TERRACE_TREES']
        self.solid = mesh_tree(obstruction)[0]
        self.motion = motion_obstacles(model)
        self.gears = GearClearance(model)
        floors = list(bpy.data.collections['NAV_FLOORS'].objects)
        stairs = bpy.data.collections.get('TREE_ACCESS_STAIRS')
        floors.extend(obj for obj in stairs.objects if 'tread' in obj.name or 'landing' in obj.name)
        self.walk = mesh_tree(floors)[0]
        self.openings = defaultdict(list)
        windows = [obj for obj in architecture if ' glass' in obj.name or obj.name.endswith('solid dark face')]
        for obj in windows:
            corners = [obj.matrix_world @ Vector(p) for p in obj.bound_box]
            mins,maxs = [min(p[i] for p in corners) for i in range(3)],[max(p[i] for p in corners) for i in range(3)]
            narrow = min((0,1),key=lambda i:maxs[i]-mins[i])
            pad = [.07,.07,.07]
            pad[narrow] = .44
            lo,hi = tuple(v-p for v,p in zip(mins,pad)),tuple(v+p for v,p in zip(maxs,pad))
            for x in range(floor(lo[0]),floor(hi[0])+1):
                self.openings[x].append((lo,hi))

    def frame(self,point,tangent):
        nearest,normal,_,dist = self.support.find_nearest(point)
        delta = point-nearest
        outward = (normal+delta.normalized()*.75).normalized() if delta.dot(normal)>0 else normal
        if dist>.40:
            outward = (outward*.62+delta.normalized()*.38).normalized()
        side = tangent.cross(outward)
        if side.length_squared<.035:
            side = tangent.cross(Vector((1,0,0)))
        return outward,side.normalized()

    def in_clear_space(self,point):
        for lo,hi in self.openings.get(floor(point.x),()):
            if all(lo[i]<point[i]<hi[i] for i in range(3)):
                return False
        hit,_,_,_ = self.walk.ray_cast(point+UP*.02,-UP,1.70)
        return hit is None

    def outside(self,point):
        nearest,normal,_,dist = self.solid.find_nearest(point)
        return dist>.010 and ((point-nearest).dot(normal)>-.006 or dist>.46)

    def permits_mesh(self,vertices,triangles):
        candidate = BVHTree.FromPolygons(vertices,triangles,all_triangles=True)
        return (not candidate.overlap(self.solid) and not candidate.overlap(self.motion)
                and self.gears.permits_mesh(vertices,candidate))

    def permits_stem(self,curve):
        path = VinePath(curve)
        if any(not (self.in_clear_space(p) and self.outside(p)) for p in path.points[5:]):
            return False
        evaluated = curve.evaluated_get(bpy.context.evaluated_depsgraph_get())
        mesh = evaluated.to_mesh()
        try:
            mesh.calc_loop_triangles()
            return self.permits_mesh([v.co for v in mesh.vertices],[tuple(t.vertices) for t in mesh.loop_triangles])
        finally:
            evaluated.to_mesh_clear()


class LeafSpacing:
    def __init__(self):
        self.cells = defaultdict(list)

    @staticmethod
    def cell(center):
        return tuple(floor(v/.18) for v in center)

    def fits(self,center,normal,size):
        cell = self.cell(center)
        for x in (-1,0,1):
            for y in (-1,0,1):
                for z in (-1,0,1):
                    for previous,direction,scale in self.cells.get((cell[0]+x,cell[1]+y,cell[2]+z),()):
                        if (previous-center).length < (scale+size)*(.19 if abs(normal.dot(direction))>.84 else .12):
                            return False
        return True

    def add(self,center,normal,size):
        self.cells[self.cell(center)].append((center,normal,size))


def grow_branch(parent,fraction,sign,rng,style,clearance,collection,bark,label):
    root,tangent,radius = parent.at(fraction)
    outward,side = clearance.frame(root,tangent)
    maturity = 1-.54*fraction
    reach = style.spread*maturity*rng.uniform(.60,1.29)
    diameter = 2*radius*rng.uniform(.39,.59)
    if diameter<.0045:
        return None
    for bend,scale in ((sign,1),(sign,.70),(-sign,.76)):
        width = side*(bend*reach*scale)
        run = tangent*rng.uniform(.15,.44)*reach
        lift = outward*rng.uniform(.11,.43)*reach
        drape = -UP*reach*rng.uniform(.08,.34)
        points = [root,root+width*.29+run*.27+lift*.59,
                  root+width*.69+run*.68+lift+drape*.27,
                  root+width+run+lift*.82+drape]
        stem = make_primary(collection,bark,label,diameter,points,kind='Secondary',resolution=5,profile=0)
        if clearance.permits_stem(stem):
            return stem
        data = stem.data
        bpy.data.objects.remove(stem,do_unlink=True)
        bpy.data.curves.remove(data)
    return None


def grow_tendril(parent,fraction,sign,rng,style,clearance,collection,bark,label):
    root,tangent,radius = parent.at(fraction)
    outward,side = clearance.frame(root,tangent)
    side *= sign
    arc_radius = min(.12,style.spread*.20)*rng.uniform(.65,1.05)
    reach = arc_radius*rng.uniform(1.5,2.1)
    together = (side*.73+tangent*.38-UP*.25).normalized()
    face = (outward*.92+UP*.32).normalized()
    base = root+together*reach+outward*reach*.51
    points = [root,root.lerp(base,.50)+outward*arc_radius*.24]
    for i in range(8):
        angle = i*rng.uniform(.64,.77)
        shrinking = 1-i*.082
        points.append(base+together*(arc_radius*sin(angle)*shrinking)
                      +face*(arc_radius*(1-cos(angle))*shrinking)+tangent*(i*.006))
    stem = make_primary(collection,bark,label,2*radius*.22,points,kind='Tendril',resolution=4,profile=0)
    if clearance.permits_stem(stem):
        return stem
    data = stem.data
    bpy.data.objects.remove(stem,do_unlink=True)
    bpy.data.curves.remove(data)
    return None


def propose_leaf(path,fraction,sign,rng,style,library,clearance,spacing,*,terminal=False):
    root,tangent,_ = path.at(fraction)
    outward,side = clearance.frame(root,tangent)
    variant = rng.randrange(len(library.points[style.detail]))
    level = rng.choices((.121,.210,.300),weights=(.25+fraction*.28,.52,.23-fraction*.18))[0]
    size = level*rng.uniform(.78,1.22)*style.leaf_scale
    if style.spread<.32:
        size *= .65
    if terminal:
        size *= .78+.20*(1-fraction)
    verts,faces = library.points[style.detail][variant]

    for turn,distance in ((sign,1),(sign,.81),(-sign,.82)):
        forward = (side*(turn*rng.uniform(.52,.97))+tangent*rng.uniform(.11,.83)
                   +outward*rng.uniform(.18,.79)-UP*rng.uniform(.04,.45))
        facing = outward+side*rng.uniform(-.94,.94)+tangent*rng.uniform(-.37,.62)+UP*rng.uniform(-.21,.45)
        if forward.cross(facing).length_squared<.015:
            continue
        rotation = leaf_frame(forward,facing)
        instance = LeafInstance(root,rotation,size*distance,variant)
        center = instance.transform(Vector((0,.62,.035)))
        normal = rotation.col[2]
        checks = [(0,.60,.0),(.29,.51,.0),(-.29,.51,.0),(0,.96,.0)]
        if not spacing.fits(center,normal,instance.size) or not clearance.outside(center):
            continue
        if any(not clearance.in_clear_space(instance.transform(Vector(p))) for p in checks):
            continue
        if clearance.permits_mesh([instance.transform(p) for p in verts],faces):
            spacing.add(center,normal,instance.size)
            return instance
    return None


def fractions(length,density,rng,*,start=.03,stop=.96):
    count = max(1,ceil(length*density))
    for i in range(count):
        fraction = (i+rng.uniform(.11,.89))/count
        yield start+(stop-start)*fraction**1.39


def subcollection(zone,label):
    collection = bpy.data.collections.new(f'{zone.name.partition(" ")[0]} {label}')
    zone.children.link(collection)
    return collection


def grow_zone(zone,style,library,clearance,spacing,bark):
    secondary = subcollection(zone,'Secondary vines')
    tendrils = subcollection(zone,'Tendrils')
    leaf_collection = subcollection(zone,'Leaf instances')
    leaves = []
    totals = dict(primary=len(zone.objects),secondary=0,tendrils=0,leaves=0)
    for trunk in sorted(zone.objects,key=lambda obj:obj.name):
        path = VinePath(trunk)
        label = trunk.name.removeprefix('Primary | ')
        rng = Random(crc32(trunk.name.encode()))
        phase = rng.choice((-1,1))
        for i,fraction in enumerate(fractions(path.length,style.leaves_per_m,rng)):
            leaf = propose_leaf(path,fraction,phase*(-1)**i,rng,style,library,clearance,spacing)
            if leaf:
                leaves.append(leaf)
        for i,fraction in enumerate(fractions(path.length,style.branches_per_m,rng,start=.048,stop=.86)):
            sign = phase*(-1)**i
            branch = grow_branch(path,fraction,sign,rng,style,clearance,secondary,bark,f'{label} {i+1:02d}')
            if branch:
                branch['parent_stem'] = trunk.name
                totals['secondary'] += 1
                twig = VinePath(branch)
                density = style.leaves_per_m*rng.uniform(1.12,1.65)
                for j,position in enumerate(fractions(twig.length,density,rng,start=.12,stop=.98)):
                    leaf = propose_leaf(twig,position,sign*(-1)**j,rng,style,library,clearance,spacing,terminal=True)
                    if leaf:
                        leaves.append(leaf)
        for i in range(ceil(path.length*style.tendrils_per_m)):
            fraction = rng.uniform(.22,.78)
            tendril = grow_tendril(path,fraction,phase*(-1)**i,rng,style,clearance,tendrils,bark,f'{label} {i+1:02d}')
            if tendril:
                tendril['parent_stem'] = trunk.name
                totals['tendrils'] += 1
    library.plant(leaf_collection,style.detail,leaves)
    totals['leaves'] = len(leaves)
    return totals


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('blend',type=Path)
    parser.add_argument('review',type=Path)
    parser.add_argument('--no-render',action='store_true')
    args = parser.parse_args(sys.argv[sys.argv.index('--')+1:])
    source,output = Path(bpy.data.filepath).resolve(),args.blend.resolve()
    if not source.is_file() or source==output:
        raise ValueError('Choose a separate output from the approved primary blend')
    scene = bpy.context.scene
    model = bpy.data.collections['SKY_CASTLE']
    refined = bpy.data.collections[COLLECTION_NAME]
    if any(obj['structure']!='primary' for obj in refined.all_objects):
        raise ValueError('Use the approved primary review as input')
    clearance = Clearance(model)
    spacing = LeafSpacing()
    library = IvyLibrary()
    bark = bpy.data.materials['Refined vine stems | gray']
    for name,style in zip(REGIONS,GROWTH,strict=True):
        zone = refined.children[name]
        print('VEGETATION',name,grow_zone(zone,style,library,clearance,spacing,bark),flush=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(output))
    if not args.no_render:
        review = args.review.resolve()
        review.mkdir(parents=True,exist_ok=True)
        render_views(scene,review,legacy_vines(scene),refined,final=True)


if __name__=='__main__':
    main()

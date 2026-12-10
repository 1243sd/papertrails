"""Restage the approved castle gray model on its existing mechanical hull."""

from bisect import bisect_left
from math import cos, radians, sin, tau
from pathlib import Path
from random import Random
import sys

import bpy
from mathutils import Matrix, Vector
from mathutils.geometry import interpolate_bezier
from mathutils.kdtree import KDTree

sys.dont_write_bytecode = True
sys.path.insert(0,str(Path(__file__).resolve().parent))
from add_castle_moss import Host, clay
from broad_castle_moss import build_broad_moss
from export_castle_gray import export_castle
from finish_castle_vines import GearClearance, motion_obstacles
from refine_castle_vines import make_primary, mesh_tree
from wrap_castle_hull_vines import beam_surface, bladed_leaves


MAIN = Vector((0,-27,1.0))
ORIGIN = Vector((0,0,0))
GARDEN_LEVEL = 9
GARDEN_RISE = GARDEN_LEVEL-1
TREE_CENTER = Vector((0,10.85))
TREE_OPENING = 1.39
STAIR_BOTTOM = 1.48
ENGINEERING = {'UNDERCARRIAGE_STUDY','RECESSED_TRANSMISSION_BAY','EXPOSED_DRIVE_TRAIN','OUTBOARD_WINGS'}
CROWN = {'CENTRAL_BOILER_HALL','CROWN_WATCH_BOILER','STACKS_AND_PRESSURE_VENTS',
         'EXPOSED_STEAM_GANTRIES','CROWN_SIGNALS','HIGH_MILL_MEZZANINE'}
# Each row is a translation applied to the house, its roof, windows and joinery.
HOUSE_SHIFTS = {
    'Outboard port cottage': (1.6,-11.1,1.6),
    'Front hanging port cottage': (.8,9.6,2.35),
    'Port hill cottage behind street': (.7,14.65,4.55),
    'Port lower service bay': (-.25,12.0,2.25),
    'Port side workshop on stepped terrace': (1.9,7.15,-.60),
    'Port pressure shed between the two decks': (1.2,6.1,-.86),
    'Front starboard hanging house': (.1,11.0,1.95),
    'Starboard stair cottage': (.1,15.4,4.35),
    'Starboard inboard furnace lodging': (-.4,9.7,-.75),
    'Dockside infill between the two port houses': (1.6,-14.6,1.1),
    'Midship port stair cottage': (1.2,-3.75,2.4),
    'Port workshop joining bay': (1.45,7.55,.15),
    'Low port tree stair room': (1.35,10.7,1.95),
    'Starboard furnace lodging infill': (-.3,7.75,.9),
}
SITES = {
    'LANDING_POINT': (0,6.35,1),'PLAZA_CENTER': (0,8.55,1),
    'FOUNTAIN': (4.55,6.15,1),'BENCH_01': (-4.25,11.5,1),'BENCH_02': (5.40,9.05,1),
    'FLOWER_BED_01': (-4.85,4.95,1),'GREENHOUSE_ENTRY': (4.0,12.35,1),
    'OBSERVATION_DECK': (-2.8,16.5,1),'TELESCOPE': (-4.7,15.85,1.15),
    'PHOTO_FRAME': (-1.15,16.98,1),'MESSAGE_TAG': (-3.65,9.3,1),
    'CAT_LEFT': (-2.65,14.15,1),'CAT_RIGHT': (3.05,8.55,1),'EXIT': (0,1.5,1),
}
SITES = {name:(x,y,z+GARDEN_RISE) for name,(x,y,z) in SITES.items()}
SITES['CAMERA_LOOK_AT'] = (0,-2.0,4.5)


def center(obj):
    return sum((obj.matrix_world@Vector(p) for p in obj.bound_box),Vector())/8


def assembly(name, parent):
    group = bpy.data.collections.new(name)
    parent.children.link(group)
    return group


def mesh(name, points, faces, collection, material=None):
    shape = bpy.data.meshes.new(name)
    shape.from_pydata(points,[],faces)
    shape.update()
    if material:
        shape.materials.append(material)
    obj = bpy.data.objects.new(name,shape)
    collection.objects.link(obj)
    return obj


def slab(name, outline, bottom, top, collection, material):
    count = len(outline)
    return mesh(name,[(x,y,z) for z in (bottom,top) for x,y in outline],
                [tuple(reversed(range(count))),tuple(range(count,count*2)),
                 *((i,(i+1)%count,(i+1)%count+count,i+count) for i in range(count))],collection,material)


def ring(outline, radius, center=TREE_CENTER):
    return [tuple(center+(Vector(p)-center).normalized()*radius) for p in outline]


def slab_with_opening(name, outline, radius, bottom, top, collection, material, center=TREE_CENTER):
    count = len(outline)
    loops = outline+ring(outline,radius,center)
    points = [(x,y,z) for z in (bottom,top) for x,y in loops]
    faces = []
    for i in range(count):
        j = (i+1)%count
        a,b,c,d = i,j,j+count,i+count
        faces += [(d,c,b,a),(a+2*count,b+2*count,c+2*count,d+2*count),
                  (a,b,b+2*count,a+2*count),(c,d,d+2*count,c+2*count)]
    return mesh(name,points,faces,collection,material)


def rectangle(x0,x1,y0,y1,clip=0):
    if not clip:
        return [(x0,y0),(x1,y0),(x1,y1),(x0,y1)]
    return [(x0+clip,y0),(x1-clip,y0),(x1,y0+clip),(x1,y1-clip),
            (x1-clip,y1),(x0+clip,y1),(x0,y1-clip),(x0,y0+clip)]


def along(a,b,width):
    side = Vector((b[1]-a[1],a[0]-b[0])).normalized()*(width/2)
    return [(a[0]+side.x,a[1]+side.y),(b[0]+side.x,b[1]+side.y),
            (b[0]-side.x,b[1]-side.y),(a[0]-side.x,a[1]-side.y)]


def cut_landing(outline, steps):
    def clip(poly,a,b,sign):
        edge = b-a

        def distance(point):
            d = point-a
            return sign*(edge.x*d.y-edge.y*d.x)

        result = []
        for p,q in zip(poly,poly[1:]+poly[:1]):
            x,y = distance(p),distance(q)
            if x*y < -1e-13:
                result.append(p.lerp(q,x/(x-y)))
            if y>=-1e-6:
                result.append(q)
        if len(result)<3:
            return []
        area = sum(a.x*b.y-a.y*b.x for a,b in zip(result,result[1:]+result[:1]))
        return result if abs(area)>1e-6 else []

    pieces = [[Vector(point) for point in outline]]
    for stair in steps:
        left = []
        for piece in pieces:
            for a,b in zip(stair,stair[1:]+stair[:1]):
                outside = clip(piece,a,b,-1)
                if outside:
                    left.append(outside)
                piece = clip(piece,a,b,1)
                if not piece:
                    break
        pieces = left
    return pieces


def beam(name, a, b, width, collection, material):
    start,end = Vector(a),Vector(b)
    axis = (end-start).normalized()
    side = axis.cross(Vector((0,1,0))) * width/2
    if side.length < width*.1:
        side = axis.cross(Vector((1,0,0))) * width/2
    up = axis.cross(side).normalized()*width/2
    points = [point+side*x+up*y for point in (start,end) for x,y in ((-1,-1),(1,-1),(1,1),(-1,1))]
    return mesh(name,points,[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),
                             (2,3,7,6),(3,0,4,7)],collection,material)


def copy_building(objects, anchor, label, location, scale, yaw, collection):
    bounds = [anchor.matrix_world@Vector(v) for v in anchor.bound_box]
    origin = center(anchor)
    origin.z = min(v.z for v in bounds)
    transform = (Matrix.Translation(location) @ Matrix.Rotation(radians(yaw),4,'Z')
                 @ Matrix.Diagonal((*scale,1)) @ Matrix.Translation(-origin))
    for obj in objects:
        part = obj.copy()
        part.name = label+' | '+obj.name
        part.parent = None
        part.matrix_world = transform@obj.matrix_world
        part['art_module'] = collection.name
        if 'art_parent' in part:
            del part['art_parent']
        collection.objects.link(part)


def under_garden(model):
    tiers = assembly('GARDEN_HOUSE_TIERS',model)
    existing = [o for o in model.all_objects if o.type=='MESH' and not o.hide_render and o.data.polygons]
    stone = clay('Garden housing masonry',.36)
    iron = clay('Garden housing braced galleries',.235)
    trim = clay('Garden housing stone sills',.49)
    rows = {(side,upper): [] for side in (-1,1) for upper in (False,True)}
    nurseries = (('Lower port nursery',-4.57,7.45,.56,7),
                 ('Upper starboard nursery',5.07,10.85,4.63,-9))
    for label,x,y,z,yaw in nurseries:
        shapes = [o for o in existing if o.name.startswith(('Outboard glazed salon','Glazed salon harbor deck'))
                  and 'angle brace' not in o.name]
        copy_building(shapes,bpy.data.objects['Outboard glazed salon shaped terrace footing'],
                      label,(x,y,z),(.98,1.22,.94),yaw,tiers)
        rows[(1 if x>0 else -1,z>3)].append((x,y,z,z+3.75))
        for row in (-1,1):
            for station in (-1.15,.02,1.22):
                px = x+row*.72
                py = y+station
                slab(f'{label} cultivation bench',rectangle(px-.31,px+.31,py-.46,py+.46,.05),z+.54,z+.74,tiers,trim)
                for along_row in (-.26,.26):
                    slab(f'{label} bench foot',rectangle(px-.27,px+.27,py+along_row-.06,py+along_row+.06),
                         z+.065,z+.56,tiers,iron)

    cottages = (
        ('Front hanging port cottage',-4.72,1.45,.55,-10,4.50),
        ('West raised roof house',-4.28,14.65,.67,12,4.30),
        ('Starboard inboard furnace lodging',4.25,.65,.55,8,3.87),
        ('East cantilevered front residence',5.24,7.15,1.0,-11,5.02),
        ('Starboard stair cottage',4.04,16.15,.59,-6,4.28),
        ('Outboard port cottage',-3.98,2.80,4.22,-6,8.45),
        ('Port side workshop on stepped terrace',-5.19,9.25,4.62,11,8.10),
        ('Aft terrace galley',-3.46,16.62,4.67,-12,8.72),
        ('East rear dock house',4.67,4.05,4.61,5,8.62),
        ('East stepped gallery house',3.76,17.12,4.35,15,8.15),
    )
    for name,x,y,z,yaw,top in cottages:
        source = [o for o in existing if o.name.startswith(name+' ')]
        footing = bpy.data.objects[name+' chamfered stone walls']
        highest = max((o.matrix_world@Vector(v)).z for o in source for v in o.bound_box)
        bottom = min((footing.matrix_world@Vector(v)).z for v in footing.bound_box)
        copy_building(source,footing,f'{name} under garden',(x,y,z),(.97,.82,(top-z)/(highest-bottom)),yaw,tiers)
        rows[(1 if x>0 else -1,z>3)].append((x,y,z,top))

    def attached_gallery(a,b,side,index):
        delta = (Vector(b[:2])-Vector(a[:2])).normalized()
        start = Vector(a[:2])+delta*1.03-Vector((side*.28,0))
        end = Vector(b[:2])-delta*1.04-Vector((side*.28,0))
        outline = along(start,end,1.57+index*.31)
        low = min(a[2],b[2])-.065
        high = min(a[3],b[3])-.96-index*.2
        slab('Enclosed timber link between adjoining rooms',outline,low,high,tiers,stone)
        eaves = along(start,end,1.82+index*.31)
        count = len(eaves)
        points = [(x,y,high+.013*i+(index%2)*.095*(i//2)) for i,(x,y) in enumerate(eaves)]
        mesh('Sloped roof on a shared passage',points+[(x,y,z+.18+.15*(i//2)) for i,(x,y,z) in enumerate(points)],
             [tuple(reversed(range(count))),tuple(range(count,count*2)),
              *((i,(i+1)%count,(i+1)%count+count,i+count) for i in range(count))],tiers,trim)

    for (side,upper),row in rows.items():
        row.sort(key=lambda bounds:bounds[1])
        for index,(a,b) in enumerate(zip(row,row[1:])):
            attached_gallery(a,b,side,index)
        # Bind the back rooms to the portal piers. Their faces stop at the
        # tree opening, with a longer gallery on starboard and a half-bay on port.
        x,y,z,top = row[-1]
        end = (side*(1.60 if upper else 1.75),18.14 if side==1 else 17.14)
        start = (x,y+.18 if side==-1 else y-.30)
        shape = along(start,end,1.63 if side==-1 else 2.21)
        slab('Rear bay abutting the tree atrium',shape,z-.08,top-.61,tiers,stone)
        beam('Lintel at adjoining rear house',(start[0],start[1],top-.53),
             (end[0],end[1],top-.53),.16,tiers,trim)

    for name,bottom,top in (('Lower reinforced house gallery',.16,.57),('Upper reinforced house gallery',4.13,4.64),
                            ('Rear terrace carrying beam',8.30,8.80)):
        fore = [(-5.8,-1.05),(4.5,-1.26),(6.52,2.15),(6.57,8.6),(-6.57,8.6),(-6.48,.95)]
        port = [(-6.57,8.6),(-2.2,8.6),(-2.22,15.10),(-2.55,18.53),(-3.65,18.7),(-5.17,17.2),(-6.32,14.36)]
        starboard = [(2.2,8.6),(6.57,8.6),(6.78,11.54),(6.25,15.73),(5.12,18.46),(3.2,19.25),
                     (2.38,19.22),(2.15,14.97)]
        slab(name+' forward',fore,bottom,top,tiers,stone)
        slab(name+' port',port,bottom,top,tiers,stone)
        slab(name+' starboard',starboard,bottom,top,tiers,stone)
    for sign in (-1,1):
        for station in (1.1,6.22,11.8,16.85):
            x = sign*(6.24 if station<16 else 5.45)
            for z in (.54,4.57):
                beam('Gallery timber and iron column',(x,station,z),(x*.95,station,z+3.98),.31,tiers,iron)
                beam('Gallery diagonal brace',(x,station+.82,z+2.9),(x*.95,station,z+3.94),.19,tiers,iron)
    for y0,y1 in ((-.8,6.5),(6.55,8.65)):
        slab('Continuous masonry service core',rectangle(-2.25,2.25,y0,y1,.5),.51,8.36,tiers,stone)
    for y in (11.85,15.75,18.11):
        for side in (-1,1):
            outer = 2.77 if side==-1 else 2.45
            arch = [(side*outer,y,-.28),(side*outer,y,5.16),(side*(outer-.07),y,6.78),
                    (side*1.88,y,7.90),(side*.87,y,8.51),(0,y,8.66)]
            for index,(start,end) in enumerate(zip(arch,arch[1:])):
                beam('Tree atrium rib',start,end,.33 if index==0 else .27,tiers,iron)
            for z in (1.1,4.93):
                beam('Side lattice of the tree atrium',(side*2.55,y-.10,z),
                     (side*3.88,y-.60,z+.86),.13,tiers,iron)
    return tiers


def rear_cherry(model, bounds):
    tree = assembly('REAR_DECK_CHERRY',model)
    bark = clay('Cherry trunk gray',.245)
    wood = clay('Cherry branch gray',.295)
    soil = clay('Root bed gray',.355)
    rng = Random(264)
    center_y = TREE_CENTER.y
    root_y = 14.25
    roots = [(2.17*cos(i*tau/16),root_y+2.17*sin(i*tau/16)) for i in range(16)]
    slab('Suspended root chamber soil bed',roots,-2.77,-2.17,tree,soil)
    collar = [(2.26*cos(i*tau/16),root_y+2.26*sin(i*tau/16)) for i in range(16)]
    slab_with_opening('Root chamber rim',collar,1.89,-2.39,-1.89,tree,wood,Vector((0,root_y)))
    for side in (-1,1):
        for y in (root_y-1.30,root_y+1.30):
            beam('Root bed suspension knee',(side*1.61,y,-2.64),(side*2.48,y,.3),.24,tree,wood)

    def taper(name, stations, radii, material, count=10):
        vertices = []
        for index,(point,radius) in enumerate(zip(stations,radii,strict=True)):
            p = Vector(point)
            axis = (Vector(stations[min(len(stations)-1,index+1)])-Vector(stations[max(0,index-1)])).normalized()
            across = axis.cross(Vector((0,1,0))).normalized()
            around = axis.cross(across).normalized()
            for i in range(count):
                angle = i*tau/count
                ridged = radius*(1+.115*cos(angle*4+index*.38)+.060*sin(angle*3))
                vertices.append(p+(across*cos(angle)+around*sin(angle))*ridged)
        faces = [tuple(reversed(range(count))),tuple(range(len(vertices)-count,len(vertices)))]
        for row in range(0,len(vertices)-count,count):
            faces.extend((row+i,row+(i+1)%count,row+(i+1)%count+count,row+i+count) for i in range(count))
        result = mesh(name,vertices,faces,tree,material)
        for poly in result.data.polygons:
            poly.use_smooth = True
        return result

    trunk = [(0,root_y-.12,-2.28),(-.30,root_y-.42,-.12),(-.46,12.70,2.8),
             (-.26,11.62,5.25),(.14,center_y-.16,8.6),(.26,center_y+.01,10.35),
             (.02,center_y+.35,12.8),(-.46,center_y+.37,14.5),(-.88,center_y+.29,16.23)]
    taper('Main cherry trunk through the deck',trunk,[1.22,1.04,.93,.88,.74,.64,.47,.33,.15],bark,14)
    for index in range(6):
        angle = index*tau/6+.29
        d = Vector((cos(angle),sin(angle),0))
        p = Vector(trunk[0])
        endpoint = p+d*rng.uniform(1.65,2.03)
        endpoint.z = -2.19
        taper('Exposed root across the planting bed',[p+Vector((0,0,.95)),p+d*.76+Vector((0,0,.26)),endpoint],
              [rng.uniform(.39,.56),.24,.035],bark,8)

    masters = [o for o in model.children['TERRACE_TREES'].objects if 'flowering lobe' in o.name][:17]
    volumes = [(o,center(o),o.dimensions.copy()) for o in masters]

    def clump(point, radius):
        sample,origin,dimensions = rng.choice(volumes)
        target = (radius*2,radius*rng.uniform(1.5,2.25),radius*rng.uniform(.76,1.12))
        scale = tuple(length/max(.05,current) for length,current in zip(target,dimensions))
        obj = sample.copy()
        obj.name = 'Broad rear cherry blossom cluster'
        obj['art_module'] = tree.name
        tree.objects.link(obj)
        obj.matrix_world = (Matrix.Translation(point)@Matrix.Rotation(rng.uniform(-.4,.4),4,'Z')
                            @Matrix.Diagonal((*scale,1))@Matrix.Translation(-origin)@sample.matrix_world)

    for index,(angle, reach, lift) in enumerate(((.21,6.2,3.35),(1.07,5.65,4.0),(1.97,6.15,3.05),
                                               (2.81,6.59,2.95),(3.71,6.58,3.5),(4.61,5.65,3.7),
                                               (5.49,6.38,3.23),(2.58,4.15,4.95),(5.94,3.25,4.2))):
        direction = Vector((cos(angle),sin(angle),0))
        tangent = Vector((-direction.y,direction.x,0))
        start = Vector(trunk[5]).lerp(Vector(trunk[6]),.39+index%3*.16)
        if index > 6:
            start = Vector(trunk[7])
        joint = start+direction*reach*.49+tangent*.32+Vector((0,0,lift*.64))
        end = start+direction*reach+Vector((0,0,lift))
        taper(f'Wide canopy bough {index+1}',[start,start.lerp(joint,.53)-Vector((0,0,.19)),joint,end],
              [.415,.30,.19,.046],bark)
        for position, facing in ((.44,-1),(.72,1)):
            base = start.lerp(joint,position)-Vector((0,0,.08))
            tip = base+tangent*facing*rng.uniform(.75,1.20)+Vector((0,0,rng.uniform(1.0,1.65)))
            taper('Inner canopy fork',[base,base.lerp(tip,.61),tip],[.104,.066,.019],wood,7)
            for j in range(4):
                p = tip+direction*rng.uniform(-.64,.74)+tangent*rng.uniform(-.64,.64)
                p.z += rng.uniform(.04,.62)
                clump(p,rng.uniform(.76,1.30))
        for spur,spread in enumerate((-.99,-.45,.43,1.05)):
            base = joint.lerp(end,.19+spur*.188)
            tip = base+tangent*spread*1.73+direction*rng.uniform(.45,1.17)+Vector((0,0,rng.uniform(.48,1.3)))
            taper(f'Canopy flowering branch {index+1}.{spur+1}',[base,base.lerp(tip,.62),tip],[.103,.063,.017],wood,7)
            for j in range(5):
                p = base.lerp(tip,rng.uniform(.53,1.15))+Vector((rng.uniform(-.53,.53),rng.uniform(-.58,.58),rng.uniform(.1,.60)))
                clump(p,rng.uniform(.63,1.19))
        for j in range(4):
            clump(end+tangent*(j-1.5)*.44+Vector((0,0,rng.uniform(.25,.74))),rng.uniform(.77,1.17))
    stem = Vector(trunk[-1])
    for index in range(6):
        angle = index*tau/6
        tip = stem+Vector((1.53*cos(angle),1.35*sin(angle),rng.uniform(.77,1.64)))
        taper('Crown stem fork',[stem,stem.lerp(tip,.49),tip],[.118,.082,.02],wood,7)
        clump(tip+Vector((0,0,.31)),rng.uniform(1.02,1.37))
    canopy = bpy.data.objects.new('BLOSSOM_CANOPY_4',None)
    bounds.objects.link(canopy)
    canopy.location = (0,center_y,15)
    return tree,trunk


def settle_planting(model, tiers, tree, trunk):
    rng = Random(632)
    galleries = model.children['REAR_GARDEN_DECK']
    masonry = [obj for obj in tiers.objects if obj.name.endswith('chamfered stone walls')]
    bark_mesh = tree.objects['Main cherry trunk through the deck']
    stairs = model.children['STERN_SPIRAL_STAIR']
    decor = model.children['STERN_CRAFT_DETAILS']
    surfaces = [obj for col in (tiers,galleries,tree,stairs,decor) for obj in col.objects
                if obj.type=='MESH' and not obj.name.startswith(('Broad rear', 'Low grass'))]
    solid = mesh_tree(surfaces)[0]
    gears = GearClearance(model)
    moving = motion_obstacles(model,tuple(i*.06 for i in range(-6,7)))
    vine_root = assembly('STACKED_GARDEN_VINES',model)
    vine_bark = clay('Aged vine stems, neutral gray',.315)
    vine_leaf = clay('New atrium ivy leaves, neutral gray',.40)
    vine_routes = []

    def stem(label, route, radius, support):
        coords = [p+n*.021 for p,n in route]
        coords[0] = route[0][0]-route[0][1]*(radius*.54)
        obj = make_primary(vine_root,vine_bark,label,radius,coords,resolution=5,profile=1)
        obj['support_mesh'] = support.name
        for i,control in enumerate(obj.data.splines[0].bezier_points):
            control.radius = 1-.71*i/(len(coords)-1)
        vine_routes.append((obj,route))

    for index,obj in enumerate(masonry):
        host = Host(obj,solid)
        p = center(obj)
        side = Vector((1 if p.x>0 else -1,0,0))
        route = []
        for step in range(41):
            t = step/40
            hit = host.sample(side,(.27 if index%2 else -.27)+.07*sin(t*tau+index),-.45+t*.88)
            if hit:
                route.append(hit)
            elif route:
                break
        if len(route)>12:
            stem('Ivy following the new house corner',route,.042,obj)

    columns = [obj for obj in tiers.objects if obj.name.startswith(('Gallery timber and iron column','Tree atrium rib'))
               and obj.dimensions.z>2.45 and abs(center(obj).y)>2]
    for index,obj in enumerate(columns[::2]):
        if index%3==2:
            continue
        outer = mesh_tree((obj,))[0]
        route = list(beam_surface(obj,outer,.08,.88,1.27 if index%2 else -1.5,.16+index*.23))
        stem('Ivy wrapped around gallery and atrium metalwork',route,.045,obj)

    bark = mesh_tree((bark_mesh,))[0]
    for first,last,phase in ((0,4,.4),(1,6,2.4),(4,7,4.3),(5,8,.36)):
        route = []
        for section in range(first,last):
            a,b = Vector(trunk[section]),Vector(trunk[section+1])
            for index in range(28):
                u = (section-first+index/28)/(last-first)
                p = a.lerp(b,index/28)
                angle = phase+u*tau*1.46
                normal = Vector((cos(angle),sin(angle),0))
                hit,normal,_,_ = bark.ray_cast(p+normal*2.0,-normal,2.1)
                if hit is not None:
                    route.append((hit,normal))
        if len(route)>15:
            stem('Vine in contact with the cherry bark',route,.078,bark_mesh)

    boughs = [o for o in tree.objects if o.name.startswith('Wide canopy bough')]
    for index,bough in enumerate(boughs):
        outer = mesh_tree((bough,))[0]
        bends = [sum((v.co for v in bough.data.vertices[row:row+10]),Vector())/10 for row in (20,30)]
        for i in range(1+index%3):
            p = bends[0].lerp(bends[1],.27+i*.27)
            root,normal,_,_ = outer.ray_cast(p-Vector((0,0,.62)),Vector((0,0,1)),.72)
            if root is None:
                continue
            length = min(rng.uniform(.62,2.04),root.z-11.26)
            route = [(root,normal)]
            for row in range(1,41):
                u = row/40
                point = root+Vector((.12*sin(u*tau+.2*i)*u,.15*sin(u*tau*.72)*u,-length*u))
                route.append((point,Vector((1 if i%2 else -1,.25,0)).normalized()))
            stem('Pendant ivy suspended from a cherry branch',route,.042,bough)

    leaves = bladed_leaves(vine_root,vine_routes,vine_leaf,gears,moving,stride=4,leaf_scale=1.55)
    leaves.name = 'Attached ivy leaves on the new houses and cherry'
    leaves['art_module'] = vine_root.name


def attach_vines(vines, support):
    # Retarget each existing vine as a unit. Use its sampled stem to move the
    # leaf attachment points with the same house even along a hanging tip.
    stems = []
    foliage = [obj for zone in vines.children if not zone.name.startswith('07 ')
               for obj in zone.all_objects if not obj.hide_render]
    for obj in foliage:
        if obj.type!='CURVE' or obj.hide_render:
            continue
        points = obj.data.splines[0].bezier_points
        if not points:
            continue
        world = obj.matrix_world.copy()
        shift = support(world@points[0].co)
        for a,b in zip(points,points[1:]):
            samples = interpolate_bezier(a.co,a.handle_right,b.handle_left,b.co,8)
            stems.extend((world@p,shift) for p in samples)
        obj.location += shift
    if not stems:
        return
    paths = KDTree(len(stems))
    for i,(point,_) in enumerate(stems):
        paths.insert(point,i)
    paths.balance()
    for obj in foliage:
        if obj.type=='MESH' and not obj.hide_render and obj.modifiers and not obj.data.polygons:
            inverse = obj.matrix_world.inverted_safe().to_3x3()
            for v in obj.data.vertices:
                _,i,_ = paths.find(obj.matrix_world@v.co)
                v.co += inverse@stems[i][1]
            obj.data.update()


def move_assembly(scene, model):
    points = scene.collection.children['INTERACTION_ANCHORS'].objects
    sites = {key: Vector(value)-points['ANCHOR_'+key].location for key,value in SITES.items()}
    garden_props = {
        'Fountain ': sites['FOUNTAIN'], 'Bench seat 0': sites['BENCH_01'], 'Bench back 0': sites['BENCH_01'],
        'Bench support 0': sites['BENCH_01'], 'Bench seat 1': sites['BENCH_02'], 'Bench back 1': sites['BENCH_02'],
        'Bench support 1': sites['BENCH_02'], 'Conservatory terrace flower bed': sites['FLOWER_BED_01'],
        'Conservatory ': sites['GREENHOUSE_ENTRY'], 'Telescope ': sites['TELESCOPE'],
        'Court edge planter 0': Vector((-3.5,6.9,GARDEN_LEVEL)),
        'Court edge planter 1': Vector((3,6.5,GARDEN_LEVEL)),
        'Outboard glazed salon': Vector((-1.35,-2.6,0)), 'Outboard glass room': Vector((-1.35,-2.6,0)),
        'Glazed salon harbor deck': Vector((-1.35,-2.6,0)),
    }
    tree_roots = [o for o in model.children['TERRACE_TREES'].objects if o.name.endswith(' trunk')]
    garden_trees = {}
    tree_footings = []
    for tree in tree_roots:
        base = center(tree)
        base.z = min((tree.matrix_world@Vector(v)).z for v in tree.bound_box)
        if base.y > 6:
            shift = MAIN
        else:
            footing = Vector((-5.3,7.7,GARDEN_LEVEL)) if base.y > -10 else Vector((-4.4,14.75,GARDEN_LEVEL))
            shift = footing-base
            tree_footings.append(footing)
        garden_trees[tree.name.removesuffix(' trunk')] = shift
    old_deck = ('Pocket courtyard','Courtyard ', 'Continuous courtyard lawn','Port open ramp','Starboard open ramp',
                'Raised port lookout','Raised starboard garden','Aft hall entry stair spine','Terrace front edge',
                'Terrace outer edge','Covered link from greenhouse to salon','Midship bridge rail','Rear hall masonry bed',
                'Port cottage load transfer')
    move = {}
    structure = []
    hidden = []
    for obj in model.all_objects:
        if obj.hide_render or obj.type not in ('MESH','EMPTY'):
            continue
        name = obj.name
        module = obj.get('art_module','')
        if module in ENGINEERING or name.removeprefix('EditPivot_').startswith(('GEAR_','WING_','ROTOR_','CORE_')):
            continue
        if module.startswith('MOSS_') or 'VEGETATION_VINES_REFINED' in (c.name for c in obj.users_collection):
            continue
        if obj.type=='MESH' and not obj.data.polygons:
            continue
        p = center(obj) if obj.type=='MESH' else obj.matrix_world.translation
        special = next((d for prefix,d in garden_props.items() if name.startswith(prefix)),None)
        house = next((d for prefix,d in HOUSE_SHIFTS.items() if name.startswith(prefix)),None)
        cherry = next((d for prefix,d in garden_trees.items() if name.startswith(prefix)),None)
        if special is not None:
            shift = special
        elif house is not None:
            shift = Vector(house)
        elif cherry is not None:
            shift = cherry
        elif name.startswith(old_deck):
            hidden.append(obj)
            continue
        elif module in CROWN or name.startswith(('Gate front step','EditPivot_HIGH_WINDMILL')):
            shift = MAIN
        elif p.y > 6 and p.z > -.28 and module in {
            'WEST_AUXILIARY_BOILERS','EAST_CONDENSER_HOUSE','ATTACHED_TIMBER_HOUSES','TERRACE_PLANTING',
            'TERRACE_OVERGROWTH','TREE_ACCESS_STAIRS','PATCHED_HULL_SHEETING',
        }:
            shift = MAIN
        elif module in ('TERRACE_PLANTING','TREE_ACCESS_STAIRS') and p.z > -.15:
            # Earlier free-standing walkways, planter islands and stairs are superseded by the common deck.
            hidden.append(obj)
            continue
        else:
            continue
        move[name] = shift
        if obj.type=='MESH' and not module.startswith('TERRACE_OVERGROWTH'):
            structure.append(obj)

    tree,owners = mesh_tree(structure)

    def support(point):
        _,_,face,distance = tree.find_nearest(point)
        return move[owners[face]] if distance < 1.25 else ORIGIN

    attach_vines(model.children['VEGETATION_VINES_REFINED'],support)
    for obj in model.children['TERRACE_OVERGROWTH'].all_objects:
        if not obj.hide_render and obj.name not in move:
            p = center(obj)
            shift = support(p)
            if shift.length:
                move[obj.name] = shift
    shifted = set(move)
    for name, shift in move.items():
        obj = bpy.data.objects[name]
        if not obj.parent or obj.parent.name not in shifted:
            obj.location += shift
    for obj in hidden:
        obj.hide_render = obj.hide_viewport = True
    for key, value in SITES.items():
        points['ANCHOR_'+key].location = value
    for obj in points:
        if obj.name.startswith('STEAM_VENT_'):
            obj.location += MAIN
        elif obj.name.startswith('BLOSSOM_CANOPY_'):
            tree = min(tree_roots,key=lambda o: (center(o)-obj.location).length)
            obj.location += garden_trees[tree.name.removesuffix(' trunk')]
    return tree_footings


def build_deck(scene, model, tree_footings):
    structure = assembly('STACKED_HOUSE_FOUNDATIONS',model)
    garden = assembly('REAR_GARDEN_DECK',model)
    stone = clay('Gray stepped masonry',.37)
    flange = clay('Gray deck edge',.44)
    turf = clay('Gray garden ground',.30)
    timber = clay('Gray rail and framework',.24)
    floors = scene.collection.children['NAV_FLOORS']
    walls = scene.collection.children['NAV_WALLS']
    for obj in list(floors.objects):
        if not obj.name.startswith('Separate bow landing pad'):
            floors.objects.unlink(obj)
    for obj in list(walls.objects):
        if not obj.name.startswith(('Landing pad','Bow footbridge')):
            walls.objects.unlink(obj)
    original_nav = set(floors.objects)|set(walls.objects)

    for name,outline,bottom,top in (
        ('Forward machinery saddle',[(-3.2,-21.25),(3.2,-21.25),(6.8,-18.45),(7.15,-16.65),
                                     (7.15,-7),(6.2,-6),(-6.2,-6),(-7.15,-7),
                                     (-7.15,-16.65),(-6.8,-18.45)],-.87,.48),
        ('Middle shared foundation',rectangle(-8.55,7.2,-11.5,-.20,.7),-.22,1.0),
        ('Port stepped upper bearing wall',rectangle(-7.65,-4.35,-8.4,-2.2,.38),.98,4.45),
        ('Starboard stepped upper bearing wall',rectangle(4.7,7,-6,-1.35,.28),.95,4.08),
        ('Crown gallery links the main hall to the rear garden',rectangle(-1.55,1.55,-7.3,-.78,.2),8.59,9.0),
    ):
        slab(name,outline,bottom,top,structure,stone)

    # Tapered end caps on a wide, longitudinal garden. The same outline is its navigation mesh.
    outline = [(-2.2,-.8),(2.2,-.8),(4.7,.05),(6.3,2.1),(7,4.7),(7,14.9),(6.1,17.5),
               (4.5,19.25),(2.25,20.4),(-2.25,20.4),(-4.5,19.25),(-6.1,17.5),(-7,14.9),
               (-7,4.7),(-6.3,2.1),(-4.7,.05)]
    slab_with_opening('Raised rear garden deck',outline,TREE_OPENING,-.22,.97,garden,stone)
    slab_with_opening('Continuous rear garden walk surface',outline,TREE_OPENING,.97,1,garden,flange)
    count = len(outline)
    inner = ring(outline,1.57)
    mesh('Rear garden walkable top',[(x,y,1) for x,y in outline+inner],
         [(i,(i+1)%count,(i+1)%count+count,i+count) for i in range(count)],floors)
    lawn = [(x*.58,(y-9.4)*.65+8.15) for x,y in outline]
    slab_with_opening('Inset open lawn, flush with the paths',lawn,TREE_OPENING,.995,1.008,garden,turf)
    collar = [(1.73*cos(i*tau/24),TREE_CENTER.y+1.73*sin(i*tau/24)) for i in range(24)]
    slab_with_opening('Walkway curb surrounding the trunk',collar,TREE_OPENING,.97,1.26,garden,stone)
    slab('Tree opening boundary',collar,.97,2.12,walls,None)
    verts,faces = [],[]
    rng = Random(503)
    for a,b in zip(lawn,lawn[1:]+lawn[:1]):
        length = (Vector(a)-Vector(b)).length
        for _ in range(int(4.3*length)):
            t = rng.random()
            x = (a[0]+(b[0]-a[0])*t)*rng.uniform(.91,.98)
            y = 8.15+(a[1]+(b[1]-a[1])*t-8.15)*rng.uniform(.91,.98)
            for _ in range(3):
                angle = rng.random()*tau
                dx,dy = cos(angle),sin(angle)
                base = len(verts)
                height = rng.uniform(.025,.115)
                verts.extend([(x+dx*.011,y+dy*.011,1.008),(x-dx*.011,y-dy*.011,1.008),
                              (x+dy*height*.43,y-dx*height*.43,1.008+height)])
                faces.append((base,base+1,base+2))
    mesh('Low grass along the lawn edge',verts,faces,garden,turf)
    edges = []
    for a,b in zip(outline,outline[1:]+outline[:1]):
        if a[0]==b[0]==-7:
            edges.extend(((a,(-7,14.84)),((-7,13.29),b)))
        else:
            edges.append((a,b))
    for index,(a,b) in enumerate(edges):
        rail = along(a,b,.19)
        slab(f'Garden rim {index:02}',along(a,b,.35),.66,1.14,garden,stone)
        if index==0:
            continue
        slab(f'Garden guardrail {index:02}',rail,1.76,1.9,garden,timber)
        slab(f'Garden guardrail collision {index:02}',rail,1,1.96,walls,None)
        stations = max(1,int((Vector(a)-Vector(b)).length/.73))
        for station in range(stations):
            t = station/stations
            x,y = (a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t)
            slab(f'Garden guardrail post {index:02}-{station}',rectangle(x-.055,x+.055,y-.055,y+.055),1.10,1.77,garden,timber)
    for i, (x,y,_) in enumerate(tree_footings):
        shape = [(x+.56*cos(k*tau/12),y+.56*sin(k*tau/12)) for k in range(12)]
        slab(f'Garden tree footing {i}',shape,1,1.23,garden,turf)
        slab(f'Tree trunk collision {i}',shape,1,4,walls,None)
    for name, dx, dy, height in (
        ('FOUNTAIN',.64,1.03,1.36),('BENCH_01',.61,.34,.94),('BENCH_02',.61,.34,.94),
        ('FLOWER_BED_01',.72,.93,.7),('TELESCOPE',.30,.3,1.45),('PHOTO_FRAME',.16,.17,1.65),
        ('MESSAGE_TAG',.14,.14,1.1),
    ):
        x,y,_ = SITES[name]
        slab(name+' collision',rectangle(x-dx,x+dx,y-dy,y+dy),.96,1+height,walls,None)
    x,y,_ = SITES['GREENHOUSE_ENTRY']
    slab('Closed garden conservatory',rectangle(x-1.83,x+1.87,y+.22,y+7.6),.97,5.6,walls,None)
    # The rear edge of the house group is closed to exploration in this pass.
    slab('Castle frontage boundary',rectangle(-2.3,2.3,-1.0,-.8),.97,3.35,walls,None)
    for obj in garden.all_objects:
        obj.location.z += GARDEN_RISE
    for obj in set(floors.objects)|set(walls.objects):
        if obj not in original_nav:
            for vertex in obj.data.vertices:
                vertex.co.z += GARDEN_RISE
            obj.data.update()


def stern_stair(scene, model):
    stair = assembly('STERN_SPIRAL_STAIR',model)
    floors = scene.collection.children['NAV_FLOORS']
    walls = scene.collection.children['NAV_WALLS']
    iron = clay('Spiral stair gray iron',.26)
    tread = clay('Spiral stair weathered treads',.43)
    rim = clay('Spiral stair worn nosing',.49)
    curves = (((-6.88,14.11),(-8.99,14.11),(-9.12,17.61),(-6.37,19.36)),
              ((-6.37,19.36),(-3.62,21.11),(1.93,22.25),(5.30,19.91)))
    guide = [v.to_2d() for index,curve in enumerate(curves)
             for v in interpolate_bezier(*(Vector((*p,0)) for p in curve),90)[int(index>0):]]
    distance = [0]
    for a,b in zip(guide,guide[1:]):
        distance.append(distance[-1]+(b-a).length)
    steps = 48
    points = [guide[0]]
    for i in range(1,steps):
        at = distance[-1]*i/steps
        j = bisect_left(distance,at)
        points.append(guide[j-1].lerp(guide[j],(at-distance[j-1])/(distance[j]-distance[j-1])))
    points.append(guide[-1])
    side = []
    for i in range(len(points)):
        tangent = (points[min(i+1,steps)]-points[max(i-1,0)]).normalized()
        side.append(Vector((-tangent.y,tangent.x))*.79)
    rise = (GARDEN_LEVEL-STAIR_BOTTOM)/(steps-1)
    structure = [o for name in ('STACKED_HOUSE_FOUNDATIONS','GARDEN_HOUSE_TIERS','REAR_GARDEN_DECK')
                 for o in model.children[name].objects if o.type=='MESH' and len(o.data.polygons)]
    support = mesh_tree(structure)[0]
    footprints = []
    for i,(a,b) in enumerate(zip(points,points[1:])):
        height = round(GARDEN_LEVEL-i*rise,2)
        aa,ab = a-side[i],a+side[i]
        ba,bb = b-side[i+1],b+side[i+1]
        corners = [aa,ba,bb,ab]
        if b.x > -2.0:
            footprints.append(corners)
        slab(f'Stern arcing stair tread {i+1:02}',corners,height-.195,height-.006 if i==0 else height,stair,tread)
        mesh(f'Stern stair walk surface {i+1:02}',[(x,y,height) for x,y in corners],[(0,1,2,3)],floors)
        slab(f'Stern stair rounded nosing {i+1:02}',along(ba,bb,.041),height-.06,height-.013,stair,rim)
        for ar,br in ((aa,ba),(ab,bb)):
            beam('Stern stair continuous rim',(*ar,height-.13),(*br,height-.13-rise),.12,stair,iron)
            beam('Stern stair curved handrail',(*ar,height+.92),(*br,height+.92-rise),.063,stair,iron)
            if i%2==0:
                beam('Stern stair railing post',(*ar,height-.115),(*ar,height+.92),.053,stair,iron)
            slab('Stern stair handrail collision',along(ar,br,.032),height-.23,height+1.02,walls,None)
        if i%7==3:
            brace = Vector((*a,height-.25))
            anchor,normal,_,_ = support.find_nearest(brace+Vector((0,-.45,-1.38)))
            beam('Stern arc load-bearing bracket',anchor-normal*.06,brace,.215,stair,iron)

    upper = rectangle(-7.29,-6.79,13.35,14.78)
    lower = [(0,18.60),(4.80,18.60),(6.81,18.77),(7.05,19.42),(7.0,20.50),(6.18,21.20),
             (.71,21.26),(-.31,20.81),(-.40,19.59)]
    slab('Upper connection from the garden path',upper,8.65,8.99,stair,tread)
    slab('Tree root overlook balcony',lower,1.14,STAIR_BOTTOM,stair,tread)
    for piece in cut_landing(lower,footprints):
        mesh('Tree root overlook navigation',[(x,y,STAIR_BOTTOM) for x,y in piece],
             [tuple(range(len(piece)))],floors)
    for i,(a,b) in enumerate(zip(lower,lower[1:]+lower[:1])):
        if i==5:
            continue
        slab('Tree root overlook handrail',along(a,b,.078),2.25,2.35,stair,iron)
        slab('Tree root overlook guard collision',along(a,b,.062),1.43,2.36,walls,None)
        for j in range(max(1,round((Vector(a)-Vector(b)).length/.64))):
            t = j/max(1,round((Vector(a)-Vector(b)).length/.64))
            x,y = Vector(a).lerp(Vector(b),t)
            slab('Tree root overlook rail post',rectangle(x-.043,x+.043,y-.043,y+.043),STAIR_BOTTOM,2.33,stair,iron)
    for x in (.54,2.76,5.14):
        brace = Vector((x,20.55,1.17))
        anchor,normal,_,_ = support.find_nearest(Vector((x,18.6,.03)))
        beam('Tree root overlook suspension strut',anchor-normal*.06,brace,.211,stair,iron)

    points = scene.collection.children['INTERACTION_ANCHORS']
    landing = bpy.data.objects.new('ANCHOR_STERN_STAIR_LANDING',None)
    points.objects.link(landing)
    landing.location = (.54,19.30,STAIR_BOTTOM)
    return stair


def stern_decoration(scene, model):
    decor = assembly('STERN_CRAFT_DETAILS',model)
    iron = clay('Stern fittings | dark gray',.255)
    stone = clay('Stern planters | gray terracotta study',.41)
    glass = clay('Lamp panes | light gray',.63)
    foliage = clay('Stern foliage | gray',.31)
    petals = (clay('Stern flower petals | porcelain gray',.63),clay('Stern flower petals | soft gray',.49))
    cloth = (clay('Stern cloth | pale gray',.53),clay('Stern cloth | smoky gray',.42),
             clay('Stern cloth | mid gray',.47))
    rng = Random(5017)
    walls = scene.collection.children['NAV_WALLS']
    structure = [obj for name in ('REAR_GARDEN_DECK','GARDEN_HOUSE_TIERS','STERN_SPIRAL_STAIR')
                 for obj in model.children[name].objects if obj.type=='MESH' and obj.data.polygons]
    mounts = mesh_tree(structure)[0]

    def pivot(name,point):
        obj = bpy.data.objects.new('EditPivot_'+name,None)
        obj.location = point
        decor.objects.link(obj)
        return obj

    def reached(obj, hinge):
        obj['art_motion'] = hinge.name.removeprefix('EditPivot_')
        obj.parent = hinge
        obj.matrix_parent_inverse = Matrix.Translation(-hinge.location)
        return obj

    def end_ring(point,radius):
        return [(point.x+radius*cos(i*tau/10),point.y+radius*sin(i*tau/10)) for i in range(10)]

    for index,(x,y,z) in enumerate(((-7,14.90,9.57),(-2.79,18.12,7.8),(2.76,15.76,8.16))):
        mount,normal,_,_ = mounts.find_nearest(Vector((x,y,z)))
        elbow = mount+Vector((.08,.27,.38))
        hook = mount+Vector((.03,.49,.24))
        beam('Curved wind-chime bracket',mount-normal*.02,elbow,.047,decor,iron)
        beam('Wind-chime hook',elbow,hook,.046,decor,iron)
        hinge = pivot(f'CHIME_STERN_{index+1:02}',hook)
        plate = hook-Vector((0,0,.25))
        reached(beam('Chime suspension cord',hook,plate,.014,decor,iron),hinge)
        reached(slab('Wind chime wooden crown',end_ring(plate,.155),plate.z-.044,plate.z,decor,stone),hinge)
        for tube in range(6):
            a = tube*tau/6
            top = plate+Vector((.127*cos(a),.127*sin(a),-.165))
            length = .24+.084*(tube%4)+rng.uniform(0,.09)
            reached(beam('Wind chime wire',plate+Vector((top.x-plate.x,top.y-plate.y,0)),top,.007,decor,iron),hinge)
            reached(slab_with_opening('Hollow wind chime pipe',end_ring(top,.033),.024,top.z-length,top.z,
                                      decor,glass,Vector((top.x,top.y))),hinge)
        end = plate-Vector((0,0,.65))
        reached(beam('Chime clapper cord',plate,end,.010,decor,iron),hinge)
        reached(slab('Chime wind catcher',end_ring(end,.050),end.z-.17,end.z,decor,stone),hinge)

    guides = (((-5.79,17.54,10.14),(-1.85,19.91,10.74),.37),
              ((2.92,19.39,10.64),(6.09,16.89,10.17),.31),
              ((-8.05,15.16,9.05),(-6.48,19.01,7.82),.24))
    for line,(a,b,dip) in enumerate(guides):
        start,end = Vector(a),Vector(b)
        for p in (start,end):
            foot,normal,_,_ = mounts.find_nearest(p-Vector((0,0,.95)))
            beam('Pennant rope mounting pole',foot-normal*.02,p,.071,decor,iron)

        def cord(t):
            return start.lerp(end,t)-Vector((0,0,dip*sin(t*tau/2)))

        for i in range(16):
            beam('Sagging pennant rope',cord(i/16),cord((i+1)/16),.018,decor,iron)
        for i in range(7 if line<2 else 5):
            t = .11+i*(.13 if line<2 else .19)
            p = cord(t)
            across = (end-start).normalized()
            outside = Vector((-across.y,across.x,0)).normalized()
            w,h = rng.uniform(.105,.172),rng.uniform(.27,.47)
            vertices = [p-across*w,p+across*w,p+outside*.057-Vector((0,0,h*.53)),
                        p+across*.021+outside*.092-Vector((0,0,h))]
            vertices += [v-outside*.008 for v in vertices]
            piece = mesh('Canvas pennant',vertices,[(0,2,1),(0,3,2),(2,3,1),(4,5,6),(4,6,7),(6,5,7),
                                                (0,1,5,4),(1,3,7,5),(3,0,4,7)],decor,cloth[i%3])
            reached(piece,pivot(f'PENNANT_STERN_{line+1:02}_{i+1:02}',p))

    planter_layout = ((-6.23,15.63,9,.81,.49),(-5.90,17.12,9,.70,.52),(-3.87,18.82,9,.91,.52),
                      (2.32,19.53,9,.82,.53),(5.50,16.12,9,.68,.50),(6.31,12.05,9,.68,.41),
                      (.42,20.82,STAIR_BOTTOM,.62,.39),(3.10,20.84,STAIR_BOTTOM,.55,.39),
                      (-4.43,17.56,4.64,.63,.33),(4.28,16.79,4.65,.63,.36))
    for index,(x,y,z,w,d) in enumerate(planter_layout):
        slab('Weathered stern planter',rectangle(x-w/2,x+w/2,y-d/2,y+d/2,.065),z,z+.27,decor,stone)
        if z in (9,STAIR_BOTTOM):
            slab('Stern planter collision',rectangle(x-w*.48,x+w*.48,y-d*.48,y+d*.48,.055),
                 z-.03,z+.47,walls,None)
        inner = rectangle(x-w*.45,x+w*.45,y-d*.39,y+d*.39,.046)
        slab('Planter earth visible below the rim',inner,z+.27,z+.30,decor,foliage)
        for a,b in zip(inner,inner[1:]+inner[:1]):
            slab('Raised planter edge',along(a,b,.045),z+.286,z+.355,decor,iron)
        for station in range(11):
            base = Vector((x+rng.uniform(-w*.38,w*.38),y+rng.uniform(-d*.30,d*.30),z+.30))
            height = rng.uniform(.15,.48)
            tip = base+Vector((rng.uniform(-.08,.08),rng.uniform(-.06,.08),height))
            beam('Flower stem anchored in the planter',base,tip,.011,decor,foliage)
            if (station+index)%4==0:
                continue
            petals_points,faces = [],[]
            for petal in range(5):
                angle = petal*tau/5+index
                axis = Vector((cos(angle),sin(angle),.21))
                wing = Vector((-sin(angle),cos(angle),0))
                p = tip+axis*.048
                ix = len(petals_points)
                petals_points += [tip,p-wing*.025,p+axis*.023,p+wing*.025,p+Vector((0,0,.012))]
                faces += [(ix,ix+1,ix+4),(ix+1,ix+2,ix+4),(ix+2,ix+3,ix+4),(ix+3,ix,ix+4),
                          (ix+3,ix+2,ix+1,ix)]
            mesh('Paired gray flower heads',petals_points,faces,decor,petals[(station+index)%2])

    points,faces = [],[]
    for x,y,z in ((-6.49,13.32,9),(-6.55,14.99,9),(-6.05,16.72,9),(-5.12,17.97,9),
                  (5.7,16.55,9),(4.72,18.03,9),(3.38,18.8,9),(.89,19.4,STAIR_BOTTOM),(2.78,19.42,STAIR_BOTTOM)):
        for blade in range(15):
            base = Vector((x+rng.uniform(-.16,.16),y+rng.uniform(-.21,.21),z))
            angle = rng.random()*tau
            a = Vector((cos(angle),sin(angle),0))
            swung = Vector((-a.y,a.x,0))
            height = rng.uniform(.045,.19)
            w = rng.uniform(.006,.014)
            i = len(points)
            bend = base+swung*height*.22+Vector((0,0,height*.66))
            tip = base+swung*height*.51+Vector((0,0,height))
            points += [base-a*w,base+a*w,bend+a*w*.55,bend-a*w*.55,tip]
            faces += [(i,i+1,i+2,i+3),(i+3,i+2,i+4)]
    mesh('Wild grass in stern seams',points,faces,decor,foliage)

    for x,y,z in ((-6.53,15.18,7.09),(6.46,14.65,7.74),(-4.31,18.84,8.02),(3.15,18.65,4.07),(-3.18,17.28,3.90)):
        mount,normal,_,_ = mounts.find_nearest(Vector((x,y,z+.09)))
        hook = mount+Vector((0,.36,.09))
        x,z = hook.x,hook.z-.18
        beam('Lantern wall hook',mount-normal*.02,hook,.067,decor,iron)
        shell = rectangle(x-.114,x+.114,hook.y-.10,hook.y+.10,.028)
        slab('Gray lantern glazing',shell,z-.29,z+.20,decor,glass)
        slab('Lantern cap and floor',rectangle(x-.175,x+.175,hook.y-.166,hook.y+.166,.047),z+.17,z+.249,decor,iron)
        slab('Lantern bottom trim',rectangle(x-.145,x+.145,hook.y-.136,hook.y+.136,.029),z-.34,z-.286,decor,iron)
        for px,py in shell[::2]:
            beam('Lantern outside frame',(px,py,z-.29),(px,py,z+.18),.027,decor,iron)
    return decor


def position_descent(scene):
    nodes = scene.collection.children['FLIGHT_PATH_ANCHORS'].objects
    locations = ((18,29,26),(14,17,24),(12,.1,19),(8,1.4,14),(5,3.25,11.75),
                 (2.3,5.1,10.55),(0,6.45,9.65))
    # Preserve the point shared with the end of the existing complete orbit.
    for index,point in enumerate(locations[1:],1):
        nodes[f'FLIGHT_DESCENT_{index:02}'].location = point


def main():
    blend,glb = (Path(p).resolve() for p in sys.argv[sys.argv.index('--')+1:])
    if blend == Path(bpy.data.filepath).resolve():
        raise ValueError('Save the rearranged gray model as a separate review version')
    scene = bpy.context.scene
    scene.frame_set(scene.frame_start)
    model = scene.collection.children['SKY_CASTLE']
    footings = move_assembly(scene,model)
    bpy.context.view_layer.update()
    tiers = under_garden(model)
    build_deck(scene,model,footings)
    tree,trunk = rear_cherry(model,scene.collection.children['INTERACTION_ANCHORS'])
    bpy.context.view_layer.update()
    stern_stair(scene,model)
    bpy.context.view_layer.update()
    stern_decoration(scene,model)
    bpy.context.view_layer.update()
    settle_planting(model,tiers,tree,trunk)
    position_descent(scene)
    bpy.context.view_layer.update()
    build_broad_moss(model)
    bpy.context.view_layer.update()
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(blend),compress=True)
    export_castle(glb)


if __name__=='__main__':
    main()

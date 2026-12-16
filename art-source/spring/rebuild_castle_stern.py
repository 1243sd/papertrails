"""Set the rear cottages on separate cantilevers around the tree atrium."""
from collections import defaultdict
from math import sin, cos, radians, tau
from random import Random
from types import SimpleNamespace

import bmesh
import bpy
from mathutils import Matrix, Vector

from dress_castle_houses import dress_houses
from castle_murals import STERN_PHOTOS, paint_service_core, paint_stern
from generate_ivy_leaves import IvyLibrary, plant_instances
from grow_hull_ivy import Runners
from refine_cherry_geometry import Batch, bark_detail, pipe, plant_rotation, replace_wood

MODULE = 'STERN_TERRACES'
MANOR = 'Starboard stair cottage'
UP = Vector((0,0,1))

# Original foot, new foot, relative heading, outward lean, uniform size.
# +Y points aft. Leave the port return of the garden stair clear.
BERTHS = (
    ('Front hanging port cottage', (-4.72,1.45,.55), (-7.62,2.25,.86), -2, 3, .90),
    ('Lower port nursery', (-4.57,7.45,.56), (-9.16,7.72,.75), 0, 0, .88),
    ('West raised roof house', (-4.28,14.65,.67), (-10.12,14.22,.72), -19, 5, .99),
    ('Outboard port cottage', (-3.98,2.80,4.22), (-5.35,3.12,4.02), 12, 3, .82),
    ('Port side workshop on stepped terrace', (-5.19,9.25,4.62), (-8.54,10.32,4.91), -18, -3, .93),
    ('Aft terrace galley', (-3.46,16.62,4.67), (-5.05,15.87,4.41), 13, 2, .78),
    ('Starboard inboard furnace lodging', (4.25,.65,.55), (8.25,1.67,.78), -2, -4, .92),
    ('East cantilevered front residence', (5.24,7.15,1.), (9.79,6.46,.60), 4, 3, .90),
    (MANOR, (4.04,16.15,.59), (10.55,13.95,.99), -7, 0, (2.45,1.42,2.04)),
    ('East rear dock house', (4.67,4.05,4.61), (6.64,3.53,4.28), -10, 2, .84),
    ('Upper starboard nursery', (5.07,10.85,4.63), (6.87,8.89,4.69), 3, 0, .738),
    ('East stepped gallery house', (3.76,17.12,4.35), (7.24,18.41,4.12), 12, -4, .98),
)


def reposition_patches(obj, action):
    """Keep complete moss patches and leaf instances together on shared meshes."""
    mesh = bmesh.new()
    mesh.from_mesh(obj.data)
    discard = []
    for v in mesh.verts:
        if v.tag:
            continue
        v.tag = True
        piece = [v]
        for a in piece:
            for edge in a.link_edges:
                b = edge.other_vert(a)
                if not b.tag:
                    piece.append(b)
                    b.tag = True
        op = action(sum((a.co for a in piece), Vector()) / len(piece))
        if op is False:
            discard.extend(piece)
        elif op is not None:
            for a in piece:
                a.co = op @ a.co
    if discard:
        bmesh.ops.delete(mesh, geom=discard, context='VERTS')
    mesh.to_mesh(obj.data)
    mesh.free()


def trim_old_growth(model, moves):
    # Forward gallery plants and after gallery plants share the same draw batches.
    for obj in model.children['GALLERY_IVY'].objects:
        if obj.name.startswith(('Port ', 'Starboard ')):
            reposition_patches(obj, lambda p: False if p.y > -5 else None)
    for name, move in moves.items():
        moss = bpy.data.objects.get('MOSS_HOUSE_'+name.upper().replace(' ','_')+' | MOSS_CARPETS')
        if moss:
            # Leave the meadow painting clear underneath the casement.
            action = False if name=='Outboard port cottage' or name in STERN_PHOTOS else move
            reposition_patches(moss, lambda p: action if p.y > 0 else None)
    reposition_patches(bpy.data.objects['MOSS_GARDEN_MASONRY | MOSS_CARPETS'],
                       lambda p: False if .6 < p.z < 7.6 else None)
    for obj in list(model.children['STACKED_GARDEN_VINES'].objects):
        if obj.name.startswith(('Primary | Ivy following the new house corner',
                                'Primary | Ivy wrapped around gallery and atrium metalwork')):
            if abs((obj.matrix_world @ Vector(obj.bound_box[0])).x) > 3.45:
                obj.hide_render = obj.hide_viewport = True
        elif obj.name.startswith('Attached ivy leaves on the new houses'):
            reposition_patches(obj, lambda p: False if abs(p.x)>3.45 and p.z<8.8 else None)


def slab(batch, outline, thickness):
    n = len(outline)
    batch.add([p-UP*thickness for p in outline]+outline,
              [tuple(reversed(range(n))),tuple(range(n,2*n))]+
              [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)])


def beam(batch, a, b, width, depth):
    a,b = Vector(a),Vector(b)
    axis = (b-a).normalized()
    side = axis.cross(Vector((0,1,0))).normalized()
    across = axis.cross(side)
    batch.add([p+side*(s*depth/2)+across*(t*width/2) for p in (a,b)
               for s,t in ((-1,-1),(1,-1),(1,1),(-1,1))],
              [(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)])


def slender_vine(batch, points, radius, phase):
    # Slim, low-poly stems with independent cross sections on adjacent shoots.
    radii = [max(.004, radius*.66*(1-.82*i/(len(points)-1))) for i in range(len(points))]
    batch.add(*pipe(points,radii,4,phase+points[0].dot(Vector((7,13,17)))))


def terrace(parts, ivy, footing, target, rng):
    x,y,z = target
    sign = -1 if x<0 else 1
    upper = z>4
    poly = [footing.matrix_world@v.co for v in footing.data.vertices]
    base = poly[:len(poly)//2]
    center = sum(base,Vector())/len(base)
    rim = [center+(p-center)*1.13+UP*.055 for p in base]
    slab(parts['Old oak joinery'],rim,.22)
    slab(parts['Dark turned iron'],[center+(p-center)*.99-UP*.17 for p in rim],.085)
    reach = max(abs(p.x-x) for p in rim)*.68
    length = max(abs(p.y-y) for p in rim)*.52
    for dy in (-length,length):
        foot = Vector((sign*3.05, y+dy, 4.31 if upper else .34))
        end = Vector((x+sign*reach,y+dy,center.z-.19))
        beam(parts['Old oak joinery'],foot,end,.32,.29)
        root = Vector((sign*(3.03 if upper else 4.32),y+dy,1.12 if upper else -1.88))
        beam(parts['Old oak joinery'],root,end.lerp(foot,.08),.28,.34)
        beam(parts['Dark turned iron'],end.lerp(foot,.15),end.lerp(foot,.21),.37,.34)
    for p,q in zip(rim,rim[1:]+rim[:1]):
        if sign*(p.x-x)>.15:
            n = (q-p).cross(UP).normalized()
            for j in range(3):
                ivy.pendant(p.lerp(q,.12+j*.36),n,rng.uniform(.72,2.46))
    # Let the corner growth climb from the ledge without covering the painted wall.
    house = footing.name.split(' under garden')[0]
    if 'nursery' not in footing.name and 'East stepped gallery' not in footing.name and house not in STERN_PHOTOS:
        corner = max(base,key=lambda p:p.x*sign+.04*p.y)
        n = Vector((sign,0,0))
        for j in (-1,1):
            path = [corner+UP*(i*.135)+Vector((0,j*(.1+.065*sin(i*.6)),0)) for i in range(13)]
            ivy.cascade(path,[n]*len(path),.29,.07)


def balcony(tiers, collection, parts, ivy, rng):
    """A full-width planted balcony marks the second storey below one roof."""
    from cottage_windows import Windows
    wall, = [o for o in tiers.objects if o.name.startswith(MANOR+' ') and
             o.name.endswith('chamfered stone walls')]
    outline = [wall.matrix_world@v.co for v in wall.data.vertices[:8]]
    center = sum(outline,Vector())/8
    oak, iron = parts['Old oak joinery'],parts['Dark turned iron']
    slab(oak,[center+(p-center)*1.054+UP*2.93 for p in outline],.14)
    a,b = outline[2:4]
    right = (b-a).normalized()
    normal = right.cross(UP)
    mid = (a+b)/2
    deck = mid+UP*2.95
    slab(oak,[deck+right*s+normal*t for s,t in ((-1.96,-.14),(-1.96,.83),(-1.8,1),
                                                  (1.8,1),(1.96,.83),(1.96,-.14))],.18)
    decor = Windows()
    for sign in (-1,1):
        decor.window(deck+right*(sign*.92)+UP*.51,right,.89,1.59,inset=True)
        decor.pot(deck+normal*.52+right*(sign*1.58),1.62,'rose')
        foot = deck+right*(sign*1.54)
        beam(oak,foot-UP*1.05,foot+normal*.88-UP*.095,.15,.19)
        side = deck+right*(sign*1.85)+UP*.78
        beam(iron,side,side+normal*.97,.066,.066)
        for i in range(4):
            ivy.pendant(side+normal*(.86-.21*i),right*sign,rng.uniform(.9,2.26))
    front = deck+normal*.948
    beam(oak,front-right*1.9+UP*.78,front+right*1.9+UP*.78,.095,.09)
    beam(iron,front-right*1.87+UP*.23,front+right*1.87+UP*.23,.041,.048)
    for i in range(15):
        p = front+right*((i-7)*1.85/7)
        w = .076 if i%7==0 else .036
        beam(iron,p,p+UP*.8,w,w)
    for key,part in decor.parts.items():
        part.object('Balcony | '+key,bpy.data.objects['Cottage window '+key].active_material,
                    collection,MODULE)
    for i in (0,2,3,5):
        p = outline[i]
        axis = (p-center).normalized()
        for j in range(3):
            ivy.pendant(p+axis*.11+UP*(5.63-j*.13),axis,rng.uniform(.86,2.91))


def rebuild_stern(model):
    if MODULE in model.children:
        raise ValueError('Start with the original stacked garden')
    tiers = model.children['GARDEN_HOUSE_TIERS']
    collection = bpy.data.collections.new(MODULE)
    model.children.link(collection)
    moves = {}
    for name,origin,target,yaw,lean,scale in BERTHS:
        size = Matrix.Diagonal((*scale,1)) if isinstance(scale,tuple) else Matrix.Scale(scale,4)
        moves[name] = (Matrix.Translation(target) @ Matrix.Rotation(radians(yaw),4,'Z') @
                       Matrix.Rotation(radians(lean),4,'Y') @ size @
                       Matrix.Translation(-Vector(origin)))
    dress_houses(model,{name+' under garden':move for name,move in moves.items()})
    trim_old_growth(model,moves)
    for obj in list(model.all_objects):
        if obj.name.startswith('Conservatory underside wisteria'):
            # The former shelf outlived its conservatory. Seat it on the central ledge.
            obj.matrix_world.translation += Vector((-2.98,4.91,-5.72))
        if obj.name.startswith('Outboard port deck '):
            obj.hide_render = obj.hide_viewport = True
    for obj in list(tiers.objects):
        if obj.name.startswith(('Enclosed timber link','Sloped roof on a shared passage',
                                'Rear bay abutting','Lintel at adjoining','Gallery timber and iron',
                                'Gallery diagonal brace','Side lattice of the tree atrium')):
            obj.hide_render = obj.hide_viewport = True
        elif obj.name.startswith('Upper reinforced house gallery'):
            for v in obj.data.vertices:
                x = abs(v.co.x)
                if x > 2.6:
                    v.co.x *= (2.6+.265*(x-2.6))/x
        else:
            for name,move in moves.items():
                if obj.name.startswith(name+' '):
                    if name==MANOR:
                        if 'side light' in obj.name and obj.name.endswith('.001'):
                            obj.hide_render = obj.hide_viewport = True
                        # Bake the unequal width and height in world axes without losing shear.
                        obj.data = obj.data.copy()
                        obj.data.transform(move @ obj.matrix_world)
                        obj.matrix_world = Matrix.Identity(4)
                    else:
                        obj.matrix_world = move @ obj.matrix_world
                    break
    bpy.context.view_layer.update()
    paint_stern(tiers)
    paint_service_core(tiers.objects['Continuous masonry service core'])
    parts = defaultdict(Batch)
    rng = Random(3157)
    ivy = Runners('Cherry terrace ivy',slender_vine)
    for name,_,target,*_ in BERTHS:
        footing, = [o for o in tiers.objects if o.name.startswith(name+' ') and
                    o.name.endswith(('masonry bearing course','salon harbor deck rim beam'))]
        terrace(parts,ivy,footing,target,rng)
    for sign in (-1,1):
        for y in (2.5,7.7,11.84,15.78,18.05):
            x = sign*3.02
            beam(parts['Old oak joinery'],(x,y,.44),(x,y,8.32),.38,.37)
            beam(parts['Old oak joinery'],(x,y,6.05),(x*1.58,y,8.25),.3,.32)
            for z in (.54,4.55,7.86):
                beam(parts['Gray limestone'],(x,y,z-.22),(x,y,z+.3),.69,.72)
        beam(parts['Old oak joinery'],(sign*2.41,17.28,4.48),(sign*4.89,17.28,4.48),1.87,.32)
    balcony(tiers,collection,parts,ivy,rng)
    grow_terrace_trees(collection)
    trail_gallery_ivy(ivy,rng)
    ivy.plant(collection,IvyLibrary(reuse=True),'Terrace',MODULE)
    for key,part in parts.items():
        part.object('Stern | '+key,bpy.data.materials['Spring sample | '+key],collection,MODULE)
    bpy.context.view_layer.update()
    for o in tiers.objects:
        if 'hipped roof' in o.name:
            assert max((o.matrix_world@v.co).z for v in o.data.vertices)<8.97, o.name


def trail_gallery_ivy(ivy,rng):
    for sign in (-1,1):
        # Soft trails hanging from the existing garden edge, following its taper.
        path = [(4.7,.05),(6.3,2.1),(7,4.7),(7,14.9),(6.1,17.5),(4.5,19.25),(2.25,20.4),(0,20.4)]
        for (x,y),(u,v) in zip(path,path[1:]):
            a,b = Vector((sign*x,y,8.86)),Vector((sign*u,v,8.86))
            n = (b-a).cross(UP).normalized()*sign
            steps = max(1,round((b-a).length/.29))
            for j in range(steps):
                p = a.lerp(b,j/steps)
                density = .56+.28*sin(p.y*1.27+sign*p.x*.62)+.24*cos(p.x*2.2+p.y*.65)
                if density<.28 or (sign<0 and 13<p.y<18):
                    continue
                ivy.pendant(p-n*.045,n,density*rng.uniform(1.03,2.65))
        for x,y,z,normal in ((3.57,18.28,4.57,(0,1,0)),(2.55,18.38,4.54,(0,1,0)),
                             (2.83,18.22,7.93,(0,1,0)),(6.37,17.82,.49,(0,1,0)),
                             (6.45,10.93,.52,(sign,0,0)),(6.39,4.1,.52,(sign,0,0))):
            for i in range(7):
                p = Vector((sign*x,y,z))+Vector(normal).cross(UP)*((i-3)*.239)
                ivy.pendant(p,Vector(normal),rng.uniform(1.14,3.85))
        for y in (2.5,7.7,11.84,15.78,18.05):
            path,normals = [],[]
            for i in range(58):
                angle = y+i*.34
                n = Vector((cos(angle),sin(angle),0))
                path.append(Vector((sign*3.02,y,.55+i*.128))+n*.244)
                normals.append(n)
            ivy.cascade(path,normals,.44,.11)


# Root centres lie inside the tapered lower terraces. Bends and blossom
# clusters are in castle coordinates so each crown can follow a different gap.
ORCHARD = (
    ('forward', (-5.37,6.20), .29,
     [(-5.31,6.24,1.46),(-5.81,6.63,2.46),(-6.38,6.21,3.41),
      (-6.66,6.03,4.68),(-7.64,6.27,5.74),(-8.05,6.20,6.98)],
     [(-8.50,6.08,7.72,1.38),(-7.81,5.15,7.16,1.04),
      (-8.89,7.17,7.24,1.17),(-7.79,6.38,6.35,1.24),
      (-8.91,5.72,6.22,.94),(-7.41,7.09,5.44,.85),
      (-8.61,7.76,8.07,1.31),(-8.81,8.87,8.53,1.02)]),
    ('port', (-4.30,16.58), .235,
     [(-4.57,16.45,1.23),(-5.28,16.87,1.85),(-5.78,17.61,2.36),
      (-6.64,17.89,3.07),(-6.86,18.02,3.94)],
     [(-7.53,17.85,4.44,1.19),(-8.46,17.92,4.11,1.06),
      (-7.12,18.26,3.52,.78),(-5.66,18.49,2.72,.86),
      (-7.47,18.52,3.18,.86),(-8.9,17.58,4.72,.99)]),
    ('starboard', (5.48,10.54), .34,
     [(5.75,10.61,1.51),(6.68,10.86,2.16),(7.95,10.59,2.71),
      (8.99,10.17,3.88),(9.44,10.51,5.13),(10.12,10.61,6.05),
      (10.54,10.18,7.56),(10.32,10.49,8.29)],
     [(10.36,10.64,9.16,1.58),(11.61,11.62,8.82,1.35),
      (9.34,10.32,8.41,1.21),(10.55,9.41,7.95,1.38),
      (11.91,10.85,7.65,1.03),(10.76,9.91,7.03,1.06),
      (10.01,9.41,6.12,.96),(9.65,10.55,5.33,.81),
      (11.83,12.82,9.39,1.45),(11.43,14.12,9.21,1.24),
      (10.19,12.02,9.92,1.2),(12.53,11.88,8.46,1.16)]),
)


def grow_terrace_trees(collection):
    twigs,soil,stone = Batch(),Batch(),Batch()
    leaves = []
    graph = bpy.data.objects['REAR_DECK_CHERRY | linked leaves and flowers'].modifiers[0].node_group
    cherry = bpy.data.objects['Main cherry trunk through the deck']
    bark = (cherry.active_material,bpy.data.objects['Wide canopy bough 1'].active_material)
    settings = dict(mode='painted',bark_strength=1)

    def shoot(p,d,size,variant):
        leaves.append(SimpleNamespace(position=p,rotation=plant_rotation(d),size=size,variant=variant))

    def wood(kind,path,radii):
        # Use the main cherry's modelling pass, cylindrical UVs and both PBR
        # materials. Isolate its sampling from the positions of the flowers.
        detail_rng = Random(rng.random())
        name = 'Terrace cherry '+terrace+' '+kind
        obj = bpy.data.objects.new(name,bpy.data.meshes.new(name))
        collection.objects.link(obj)
        obj['art_module'] = MODULE
        axes = replace_wood(obj,(path,radii),bark,detail_rng,settings)
        if kind=='trunk':
            bpy.context.view_layer.update()
            bark_detail(obj,collection,MODULE,'B',detail_rng,1,painted=True)
            for suffix in (' | lifted bark flakes',' | root and fork moss'):
                patch = collection.objects.get(obj.name+suffix)
                if patch:
                    del patch['art_parent']
                    patch.data.materials[0] = bpy.data.objects[cherry.name+suffix].active_material
        return axes

    for terrace,(x,y),girth,bends,clouds in ORCHARD:
        deck = bpy.data.objects['Lower reinforced house gallery '+terrace]
        rng = Random('Terrace cherry '+terrace)
        # Ray-test the whole bed, not just the trunk centre. A trimmed gallery
        # can otherwise leave the roots hanging beyond the stern.
        def surface(dx,dy):
            hit,point,normal,_ = deck.ray_cast(deck.matrix_world.inverted()@Vector((x+dx,y+dy,2)), -UP)
            assert hit and normal.z>.95, (terrace,dx,dy)
            return deck.matrix_world@point

        foot = surface(0,0)
        radius = girth*2.33
        rim = [surface(radius*cos(i*tau/16),radius*sin(i*tau/16)) for i in range(16)]
        slab(stone,[p+UP*.14 for p in rim],.18)
        slab(soil,[foot+(p-foot)*.88+UP*.177 for p in rim],.064)
        spine = [foot-UP*.045,foot+UP*.24]+list(map(Vector,bends))
        n = len(spine)
        axis_points = wood('trunk',spine,[girth*1.46,girth*1.18]+[girth*(1-.82*i/(n-3)) for i in range(n-2)])
        for j in range(7):
            angle = j*tau/7+rng.uniform(-.28,.28)
            out = Vector((cos(angle),sin(angle),0))
            origin = foot+out*(girth*.45)+UP*(.38+.052*sin(angle*3))
            wood('root '+str(j),[origin,foot+out*radius*.52+UP*.226,
                                foot+out*radius*.81+UP*.166],[girth*.39,girth*.29,.028])

        # Unequal, overlapping fans of twigs, with blossom-heavy outer sprays.
        for cx,cy,cz,span in clouds:
            center = Vector((cx,cy,cz))
            k = min(n-2,max(2,sum(p.z<cz-1.34 for p in spine)-1))
            if terrace=='starboard' and cy>11.8:
                k = n-2
            anchor = spine[k].lerp(spine[k+1],rng.uniform(.08,.67))
            socket = min(axis_points,key=lambda p:(p-anchor).length_squared)
            delta = center-anchor
            cross = delta.cross(UP).normalized()
            elbow = anchor+delta*.46+cross*rng.uniform(-.36,.36)-UP*.17
            if terrace=='starboard' and cy>11.8:
                elbow.z = max(elbow.z,8.94)
            joint = elbow.lerp(center,.67)+UP*.09
            r = min(girth*.56,span*.117)
            wood('bough crown',[socket,elbow,joint,center],[r,r*.77,r*.44,.023])
            phase = rng.random()*tau
            for j in range(12):
                u = phase+2.39996*j
                side = Vector((cos(u),sin(u),0))
                axis = side*rng.uniform(.45,.82)+UP*rng.uniform(-.32,.48)
                base = joint.lerp(center,rng.uniform(.1,.95))
                end = center+axis*span
                knee = base.lerp(end,.53)-UP*rng.uniform(.05,.19)
                twigs.add(*pipe([base,knee,end],[.038,.023,.009],5,rng.random()*tau))
                bloom = rng.random()<(.49 if terrace!='forward' else .33)
                for m in range(6):
                    v = u+2.39996*m
                    twig = Vector((cos(v),sin(v),rng.uniform(.08,.86)))
                    p = knee.lerp(end,(m+.6)/6)
                    tip = p+twig*rng.uniform(.21,.42)
                    twigs.add(*pipe([p,tip],[.011,.004],4,rng.random()*tau))
                    for l in range(6):
                        a = v+l*2.39996
                        d = Vector((cos(a),sin(a),rng.uniform(-.66,.66)))+twig*.46
                        seat = p.lerp(tip,(l+1)/6)
                        size = rng.uniform(.25,.42)
                        shoot(seat,d,size,rng.choice((0,1,1,2,2)))
                        if bloom and l in (1,4,5):
                            shoot(seat,d+UP*.63,size*1.04,rng.choice((3,4,5,5,5)))

    twigs.object('Stern | orchard twigs',bpy.data.objects['REAR_DECK_CHERRY | tertiary attachment twigs'].active_material,
                 collection,MODULE)
    stone.object('Stern | tree beds',bpy.data.materials['Spring sample | Gray limestone'],collection,MODULE)
    soil.object('Stern | root soil',bpy.data.materials['Spring sample | Terrace soil'],collection,MODULE)
    plants = plant_instances(collection,'Stern | terrace blossoms',leaves,graph)
    plants['art_module'] = MODULE
    plants['plant_instance_count'] = len(leaves)

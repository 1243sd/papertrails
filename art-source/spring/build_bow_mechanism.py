"""Build a split, articulated gray bow on the current spring castle assembly."""

import argparse
from math import cos, exp, radians, sin, tau
from pathlib import Path
import sys

import bmesh
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))

from add_castle_moss import clay
from blockout_castle_bow import BOW_GROUP, build, cut, forged_tube, group, hull_point, loft, review, riveted_mesh


AXLE = Vector((-.95,-18.09,-.78))
OPEN_SIGN = 1
SIDES = (('Left',-4.47),('Right',2.57))
PORT_FORMS = ('Port cottages shared masonry shoulder','Port nose masonry ledge','Port hanging cottage twin cantilever.001')
STARBOARD_FORMS = ('Condenser cottages shared masonry shoulder','Starboard nose masonry ledge')
LOWER_CLEARANCE_FORMS = ('Tapered central hull casing','MOSS_HOUSE_LOWER_TERRACES | MOSS_CARPETS',
                         'Bow transmission arch stone 10','MOSS_HOUSE_BOW_ARCH | MOSS_CARPETS')
JAW_CLEARANCE_FORMS = ('Port cottages shared masonry shoulder','Condenser cottages shared masonry shoulder',
                       'Port nose masonry ledge',*LOWER_CLEARANCE_FORMS)
FLANK_FORMS = (*PORT_FORMS,*STARBOARD_FORMS,'Forward machinery saddle',*LOWER_CLEARANCE_FORMS)


def empty(collection, label, parent=None, position=(0,0,0)):
    obj = bpy.data.objects.new(label,None)
    collection.objects.link(obj)
    obj.parent, obj.location = parent, position
    obj.empty_display_size = .16
    return obj


def attach(obj,parent):
    world = obj.matrix_world.copy()
    obj.parent = parent
    obj.matrix_basis = parent.matrix_world.inverted()@world
    return obj


def stock(collection,label,from_point,to_point,width,depth,material):
    a, b = Vector(from_point), Vector(to_point)
    along = (b-a).normalized()
    x = along.cross(Vector((0,0,1))).normalized()*width*.5
    z = x.normalized().cross(along)*depth*.5
    return loft(collection,label,[[p-x-z,p+x-z,p+x+z,p-x+z] for p in (a,b)],material)


def lathe(collection,label,length,profile,material):
    # Axial Z part in local space. glTF maps this axis to local Three.js +Y.
    loops = [[(r*cos(i*tau/32),r*sin(i*tau/32),z*length) for i in range(32)] for z,r in profile]
    return loft(collection,label,loops,material,cyclic=True,smooth=True)


def upper_panel_point(z, angle, relief=0):
    x,y,z = hull_point(z,angle,relief)
    forward = max(0,cos(angle))
    dent = .80 * exp(-((z-2.78)/.98)**2) * forward**5
    fold = .17 * exp(-((z-1.52)/.38)**2) * forward**3
    return x,y+dent-fold,z


def panel_rivet_seats(panels, layout, radius):
    bpy.context.view_layer.update()
    seats = []
    for i,panel in enumerate(panels):
        points = [panel.matrix_world@Vector(v) for v in panel.bound_box]
        lo_x,hi_x = min(v.x for v in points),max(v.x for v in points)
        lo_z,hi_z = min(v.z for v in points),max(v.z for v in points)
        tree = triangles([panel])
        for u,v in layout[i%len(layout)]:
            origin = Vector((lo_x+(hi_x-lo_x)*u,-28,lo_z+(hi_z-lo_z)*v))
            point,normal,_,_ = tree.ray_cast(origin,Vector((0,1,0)))
            if point is not None and normal.y < -.20:
                seats.append((point-normal*.006,normal,radius))
    return seats


def upper_ship(collection, upper, inside, lower, metal, liner):
    angles = (-1.8,-1.51,-1.25,-1.03,-.83,-.65,-.44,-.25,-.03,.19,.39,.61,.81,1.02,1.25,1.53,1.80,
              2.08,2.36,2.65,2.94,3.25,3.54,3.82,4.1,4.32)
    levels = (-.69,-.62,.19,.90,1.53,2.18,2.78,3.23,3.64,4.14,4.67)
    upper_shell = loft(collection,'Upper_Hull',
                       [[upper_panel_point(z,a) for a in angles] for z in levels],metal)
    upper_shell.parent = upper
    plates = next(child for child in upper.children if child.name=='Upper_WoodPanels')
    fitted = []
    # Broad sheets wrap successive parts of the shell, with stepped leading edges.
    for i,rows in enumerate((
        ((2.76,-.91,-.32,.18),(3.23,-.92,-.28,.14),(3.64,-.85,-.23,.09),(4.56,-.68,-.28,.11)),
        ((3.15,-.34,.55,.14),(3.28,-.36,.62,.18),(3.64,-.33,.60,.11),(4.2,-.23,.53,.085),(4.58,-.21,.34,.10)),
        ((1.23,-.76,-.19,.18),(1.50,-.84,-.12,.23),(2.18,-.83,-.11,.16),(2.78,-.78,-.15,.15),(2.98,-.66,-.19,.13)),
        ((1.25,-.15,.46,.16),(1.53,-.20,.53,.22),(2.18,-.14,.59,.16),(2.78,-.20,.50,.145),(3.36,-.25,.42,.13)),
        ((.12,.36,.83,.12),(.25,.33,.95,.20),(.90,.44,.97,.14),(1.53,.46,.96,.17),(2.18,.50,.91,.10),(2.68,.58,.85,.14)),
    ),1):
        loops = []
        for z,start,end,proud in rows:
            stations = [(z+(j-2)*.033*sin(i*1.1),start+(end-start)*j/4) for j in range(5)]
            loops.append([upper_panel_point(height,a,proud) for height,a in stations]+
                         [upper_panel_point(height,a,-.145) for height,a in reversed(stations)])
        panel = loft(collection,f'Formed upper plate {i:02d}',loops,metal)
        mesh = bmesh.new()
        mesh.from_mesh(panel.data)
        bmesh.ops.triangulate(mesh,faces=[face for face in mesh.faces if len(face.verts)>4])
        if mesh.calc_volume(signed=True)<0:
            bmesh.ops.reverse_faces(mesh,faces=list(mesh.faces))
        mesh.to_mesh(panel.data)
        mesh.free()
        panel.parent = plates
        fitted.append(panel)
        bevel = panel.modifiers.new('Rolled sheet edges','BEVEL')
        bevel.width,bevel.segments,bevel.angle_limit = .018,1,.48
    upper_rivets = panel_rivet_seats(fitted,(
        ((.23,.17),(.46,.15),(.71,.14),(.27,.53),(.33,.78)),
        ((.24,.14),(.45,.12),(.67,.14),(.80,.28),(.74,.71)),
    ),.075)
    riveted_mesh(collection,'Upper rolled plate rivets',upper_rivets,metal).parent = plates
    # The sill is a genuine notch in the edge of the fixed shell.
    opening = [(-4.12,-1.08),(-3.67,-.08),(-3.14,.29),(-.76,.52),(.70,.38),(1.56,.12),(2.11,-1.08)]
    cut(upper_shell,loft(collection,'Temporary fixed mouth opening',
                        [[(x,y,z) for x,z in opening] for y in (-22.1,-18.92)]))
    # These surfaces sit behind the swept arc, allowing the mouth to stay open to the front.
    for label,rings in (
        ('Mouth_BackWall',[[(-4.45,y,-3.10),(2.47,y,-3.10),(2.47,y,.36),(-4.45,y,.36)] for y in (-17.18,-16.94)]),
        ('Mouth_LeftInnerWall',[[(-4.86,-17.48,z),(-4.67,-17.47,z),(-4.33,-17.02,z),(-4.57,-17.04,z)]
                                 for z in (-2.77,.15)]),
        ('Mouth_RightInnerWall',[[(2.94,-17.46,z),(3.12,-17.49,z),(2.99,-17.02,z),(2.80,-17.04,z)]
                                  for z in (-2.77,.15)]),
    ):
        loft(collection,label,rings,liner).parent = inside

    # Keep the fixed crossmember aft of the hinge so the entire visible nose cup can swing.
    loops = [[(-.71+rx*sin(i*tau/36),-15.77-ry*cos(i*tau/36),z) for i in range(36)]
             for z,rx,ry in ((-3.83,1.37,.48),(-3.58,1.74,.57),(-2.79,1.91,.57),(-2.57,1.77,.48))]
    loft(collection,'Lower_Belly',loops,liner).parent = lower


def jaw_shell(collection,jaw,metal,hoop,plate):
    sections = ((-3.36,1.13),(-3.25,1.50),(-3.03,1.98),(-2.60,2.43),(-2.02,2.81),
                (-1.35,3.03),(-.61,3.19),(.05,3.20),(.66,3.12),(1.35,2.94),
                (1.94,2.68),(2.49,2.28),(2.90,1.83),(3.22,1.34),(3.30,1.02))

    def part(label,profile,material,stations=sections,smooth=True):
        loops = []
        for x,outer in stations:
            loop = []
            for angle,dr in profile:
                turn = radians(angle+max(0,1-abs(angle-54)/25)*(1.9*sin(x*.76)-.8*x))
                radius = outer+dr*(.42+.58*outer/3.2)
                loop.append((AXLE.x+x, AXLE.y-radius*cos(turn),AXLE.z-radius*sin(turn)))
            loops.append(loop)
        return attach(loft(collection,label,loops,material,smooth=smooth),jaw)

    face = [(10,.015),(16,.035),(24,.038),(32,.07),(38,.10),(41,.26),(44,.38),(55,.55),
            (61,.74),(66,.77),(72,.53),(76,.36)]
    cradle = part('Bow_LowerJaw_MainShell',[(8,-.39),(8,-.15),*face,
                  (76,.09),(71,-.38),(59,-.52),(42,-.59),(23,-.54),(12,-.46)],metal,smooth=False)
    bevel = cradle.modifiers.new('Folded hull edge breaks','BEVEL')
    bevel.width,bevel.segments,bevel.angle_limit = .025,1,.42
    part('Bow_LowerJaw_FrontRim',[(7.9,-.03),(7.3,.045),(8.8,.13),(11.3,.12),(12,.035),(10.5,-.041)],hoop,smooth=False)
    part('Bow_LowerJaw_UpperBand',[(14,.014),(14,.092),(15.6,.137),(18.6,.135),(19.8,.071),(19.8,.014)],hoop,smooth=False)
    part('Bow_LowerJaw_LowerBand',[(24.4,.013),(24.7,.112),(26.4,.149),(28.6,.142),(29.8,.107),(30.2,.063)],hoop,smooth=False)
    battens = empty(collection,'Bow_LowerJaw_WoodPanels',jaw)
    bpy.context.view_layer.update()
    fitted = []
    for index in (3,5,7,9,11):
        x,r = sections[index]
        panel = part(f'Jaw inset panel {index:02d}',[(11.8,-.015),(11.8,.054),(26,.041),(28,-.02),(26,-.07)],
                     plate,[(x-.19,r-.024),(x+.13,r+.012),(x+.19,r-.028)])
        attach(panel,battens)
    for i,(first,last) in enumerate(((1,4),(4,6),(6,8),(8,10),(10,13)),1):
        skin = face[3:11]
        lip = (.11,.064,.14,.084,.117)[i-1]
        outline = [(angle,dr+lip*(.7+.3*cos((angle-43)*.12))) for angle,dr in skin]+[
                   (angle,dr-.04) for angle,dr in reversed(skin)]
        stations = list(sections[first:last+1])
        for end,neighbor in ((0,1),(-1,-2)):
            x,r = stations[end]
            next_x,next_r = stations[neighbor]
            t = (.026+.016*(i%3))/abs(next_x-x)
            stations[end] = (x+(next_x-x)*t,r+(next_r-r)*t)
        panel = part(f'Jaw bent belly plate {i:02d}',outline,metal,stations,smooth=False)
        attach(panel,battens)
        fitted.append(panel)
    seats = panel_rivet_seats(fitted,(
        ((.24,.64),(.66,.65),(.34,.25),(.71,.26)),
        ((.20,.72),(.65,.70),(.24,.28),(.70,.35)),
    ),.068)
    attach(riveted_mesh(collection,'Jaw folded plate rivets',seats,hoop),battens)
    empty(collection,'Bow_LowerJaw_MovingParts',jaw)
    for label,x in SIDES:
        side = -1 if label=='Left' else 1
        hub = (x+side*.46,AXLE.y+.03,AXLE.z-.105)
        elbow = (x+side*.46,AXLE.y-.69,AXLE.z-.23)
        jaw_end = (x-side*.42,AXLE.y-1.72,AXLE.z-.53)
        attach(stock(collection,'Bow_LowerJaw_'+label+'Bracket',hub,elbow,.27,.28,hoop),jaw)
        attach(stock(collection,f'Jaw_{label}_BearingLink',elbow,jaw_end,.29,.31,hoop),jaw)
        attach(stock(collection,f'Jaw_{label}_ActuatorTab',
                     (x+side*.10,AXLE.y-1.27,AXLE.z-.38),
                     (x+side*.38,AXLE.y-1.19,AXLE.z-.39),.22,.27,hoop),jaw)


def hinge_and_actuators(collection, jaw, hinges, actuators, metal, trim):
    for label,x in SIDES:
        sign = -1 if label=='Left' else 1
        axis = Vector((x,AXLE.y,AXLE.z))
        from_end, to_end = axis+Vector((-.29,0,0)), axis+Vector((.29,0,0))
        housing = forged_tube(collection,f'Hinge_{label}_FixedHousing',from_end,to_end,
                              [(0,.44),(.19,.49),(.81,.49),(1,.44),(1,.266),(0,.266)],metal)
        housing.parent = hinges
        pin = empty(collection,f'Hinge_{label}_RotatingPin',hinges,axis)
        cap = forged_tube(collection,f'Hinge_{label}_KeyedSleeve',axis+Vector((-.42,0,0)),axis+Vector((.42,0,0)),
                          [(0,.25),(.15,.235),(.85,.235),(1,.25),(1,.06),(0,.06)],trim)
        bpy.context.view_layer.update()
        attach(cap,pin)
        key = stock(collection,f'Hinge_{label}_WitnessKey',axis+Vector((sign*.44,-.18,0)),
                    axis+Vector((sign*.44,.18,0)),.074,.073,metal)
        attach(key,pin)
        stock(collection,f'Hinge_{label}_FixedBracket',axis+Vector((sign*.18,.03,.14)),
              axis+Vector((-sign*.23,.94,.63)),.44,.64,metal).parent = hinges

        fixed = Vector((x+sign*.38,AXLE.y-.12,AXLE.z+1.02))
        moving = Vector((x+sign*.38,AXLE.y-1.19,AXLE.z-.39))
        empty(collection,f'Actuator_{label}_FixedEnd',actuators,fixed)
        empty(collection,f'Actuator_{label}_MovingEnd',jaw,moving-AXLE)
        cylinder = empty(collection,f'Actuator_{label}_Body',actuators,fixed)
        rod = empty(collection,f'Actuator_{label}_Rod',actuators,moving)
        lathe(collection,f'Actuator_{label}_Cylinder',1.37,[(0,.14),(.10,.217),(.21,.214),(.86,.194),
              (.92,.219),(1.,.202),(1.,.114),(.12,.117),(0,.095)],metal).parent = cylinder
        lathe(collection,f'Actuator_{label}_Piston',1.26,[(-1,.093),(-.20,.093),(-.07,.135),
              (0,.136),(0,.025),(-1,.025)],trim).parent = rod
        for title,node in (('FixedClevis',cylinder),('MovingClevis',rod)):
            forged_tube(collection,f'Actuator_{label}_{title}',(-.205,0,0),(.205,0,0),
                        [(0,.136),(.22,.167),(.78,.167),(1,.136),(1,.050),(0,.050)],metal).parent = node
        stock(collection,f'Actuator_{label}_ShipMount',fixed,
              fixed+Vector((-sign*.28,.81,.22)),.30,.34,metal).parent = actuators


def pose(root, degrees):
    get = lambda name: next(o for o in root.children_recursive if o.name==name)
    jaw = get('Bow_JawPivot')
    angle = radians(degrees)*jaw['jawOpenSign']
    jaw.rotation_euler.x = angle
    bpy.context.view_layer.update()
    for label,_ in SIDES:
        get(f'Hinge_{label}_RotatingPin').rotation_euler.x = angle
        straight = get(f'Actuator_{label}_FixedEnd').location
        target = get(f'Actuator_{label}_MovingEnd').matrix_world.translation
        direction = target-straight
        rotation = direction.to_track_quat('Z','Y')
        for role,point in (('Body',straight),('Rod',target)):
            obj = get(f'Actuator_{label}_{role}')
            obj.location = point
            obj.rotation_mode = 'QUATERNION'
            obj.rotation_quaternion = rotation
    bpy.context.view_layer.update()


def build_motion(scene):
    old_collection = scene.collection.children['SKY_CASTLE'].children[BOW_GROUP]
    model = scene.collection.children['SKY_CASTLE']
    collection = group(model,'Bow_Assembly')
    root = empty(collection,'Bow_Assembly')
    upper = empty(collection,'Bow_UpperFixed',root)
    inside = empty(collection,'Bow_Mouth_Interior',root)
    jaw = empty(collection,'Bow_JawPivot',root,AXLE)
    jaw['jawOpenSign'] = OPEN_SIGN
    hinges = empty(collection,'Bow_HingeSystem',root)
    actuators = empty(collection,'Bow_Actuators',root)
    lower = empty(collection,'Bow_LowerFixed',root)
    frames = empty(collection,'Upper_MouthFrame',upper)
    slats = empty(collection,'Upper_HangingSlats',upper)
    upper_parts = empty(collection,'Upper_MechanicalParts',upper)
    plates = empty(collection,'Upper_WoodPanels',upper)
    cottage = empty(collection,'Mini_House',lower)
    pods = empty(collection,'Side_MechanicalPod',lower)
    pipes = empty(collection,'Fixed_Pipes',lower)
    inner = empty(collection,'Mouth_InnerMechanism',inside,(-.95,-18.13,-1.69))
    m, ring, shade = (clay('Mechanical gray '+name,value) for name,value in [('shell',.42),('strap',.49),('inner',.21)])
    bpy.context.view_layer.update()
    for obj in list(old_collection.objects):
        label = obj.name
        if label in ('Bow continuous pressure hull','Lower belly return strap','Underbody armor return','Intake lower turned rim'):
            bpy.data.objects.remove(obj,do_unlink=True)
            continue
        collection.objects.link(obj)
        old_collection.objects.unlink(obj)
        if label.startswith('Bow keeper cottage'):
            attach(obj,cottage)
            obj.location += Vector((1.98,-.56,0))
        elif label.startswith('Keeper cottage load bracket'):
            attach(obj,lower)
            obj.location += Vector((1.98,-.56,0))
        elif label.startswith('Starboard belly patch'):
            bpy.data.objects.remove(obj,do_unlink=True)
        elif label.startswith('Intake hanging plate'):
            attach(obj,slats)
        elif label.startswith(('Port intake','Starboard intake')):
            attach(obj,upper_parts)
        elif label.endswith('overlapping cheek'):
            # The old armor extended across the seam. Keep its fixed upper end.
            footprint = [(-5.85,-22),(4.8,-22),(4.8,-15.1),(-5.85,-15.1)]
            for modifier in list(obj.modifiers):
                obj.modifiers.remove(modifier)
            cut(obj,loft(collection,'Temporary cheek lower margin',
                         [[(x,y,z) for x,y in footprint] for z in (-3.7,-.54)]))
            bevel = obj.modifiers.new('Soft plate margins','BEVEL')
            bevel.width,bevel.segments,bevel.angle_limit = .038,2,.47
            attach(obj,plates)
        else:
            attach(obj,frames)
    bpy.data.collections.remove(old_collection)
    upper_ship(collection,upper,inside,lower,m,shade)
    bpy.context.view_layer.update()
    jaw_shell(collection,jaw,m,ring,shade)
    hinge_and_actuators(collection,jaw,hinges,actuators,m,ring)

    # Low-profile fixed tanks flank the tracking assembly and stay behind the face.
    for label,x in SIDES:
        sign = -1 if label=='Left' else 1
        tank = forged_tube(collection,f'{label} fixed side casing',(x+sign*.21,-17.85,-3.43),
                           (x+sign*.21,-16.20,-3.42),[(0,.13),(.18,.29),(.71,.29),(1,.18),
                           (1,.05),(0,.04)],m)
        tank.parent = pods
        feed = forged_tube(collection,f'{label} fixed connecting pipe',(x+sign*.21,-16.45,-3.43),
                           (x+sign*.37,-16.12,-2.33),[(0,.127),(.9,.127),(1,.155),
                           (1,.09),(0,.09)],ring)
        feed.parent = pipes

    bpy.context.view_layer.update()
    drum = empty(collection,'Mouth_InnerRotor',inner)
    forged_tube(collection,'Recessed toothed chamber rotor',(-1.33,0,0),(1.33,0,0),
                [(0,.43),(.07,.48),(.93,.48),(1,.43),(1,.22),(0,.22)],ring).parent = drum
    for i in range(9):
        angle = i*tau/9
        loc = Vector((0,.48*cos(angle),.48*sin(angle)))
        stock(collection,f'Mouth rotor paddle {i+1}',loc+Vector((-1.18,0,0)),loc+Vector((1.18,0,0)),
              .23,.15,ring).parent = drum
    trigger = empty(collection,'Mouth_BiteTrigger',root,(-.95,-22.0,-1.07))
    trigger['triggerRadius'] = 2.85
    empty(collection,'Bite_Target',root,(-.95,-21.42,-.82))
    empty(collection,'Bite_ContactPoint',jaw,(0,-2.76,-.40))
    pose(root,0)
    return collection,root


def triangles(objects):
    graph = bpy.context.evaluated_depsgraph_get()
    points,faces = [],[]
    for obj in objects:
        computed = obj.evaluated_get(graph)
        mesh = computed.to_mesh()
        try:
            base = len(points)
            points.extend(obj.matrix_world@v.co for v in mesh.vertices)
            mesh.calc_loop_triangles()
            faces.extend(tuple(base+i for i in tri.vertices) for tri in mesh.loop_triangles)
        finally:
            computed.to_mesh_clear()
    return BVHTree.FromPolygons(points,faces,all_triangles=True)


def operating_parts(root):
    nodes = {node.name:node for node in root.children_recursive}
    jaw = [node for node in nodes['Bow_JawPivot'].children_recursive if node.type=='MESH']
    sides = {}
    for label,_ in SIDES:
        sides[label] = [node for node in jaw if f'Jaw_{label}_' in node.name or f'{label}Bracket' in node.name]
        for role in ('Body','Rod'):
            sides[label].extend(node for node in nodes[f'Actuator_{label}_{role}'].children_recursive if node.type=='MESH')
    return [node for node in jaw if all(node not in flank for flank in sides.values())],sides


def make_clearance(collection,root):
    jaw,sides = operating_parts(root)
    data = ((jaw,JAW_CLEARANCE_FORMS),
            (sides['Left'],(*PORT_FORMS,'Forward machinery saddle')),
            (sides['Right'],(*STARBOARD_FORMS,'Forward machinery saddle')))
    points = [[],[],[]]
    for angle in range(0,31,3):
        pose(root,angle)
        for buffer,(objects,_) in zip(points,data,strict=True):
            buffer.extend(obj.matrix_world@v.co for obj in objects for v in obj.data.vertices)
    for samples,(_,targets) in zip(points,data,strict=True):
        low,high = (Vector([bound(v[i] for v in samples) for i in range(3)]) for bound in (min,max))
        mid = (low+high)*.5
        scale = Vector([1+.19/value for value in high-low])
        hull = bmesh.new()
        for vertex in samples:
            hull.verts.new(mid+(vertex-mid)*scale)
        result = bmesh.ops.convex_hull(hull,input=list(hull.verts),use_existing_faces=False)
        interior = set(result['geom_interior'])|set(result['geom_unused'])
        bmesh.ops.delete(hull,geom=[v for v in interior if isinstance(v,bmesh.types.BMVert)],context='VERTS')
        bmesh.ops.recalc_face_normals(hull,faces=list(hull.faces))
        shape = bpy.data.meshes.new('Jaw mechanical clearance')
        hull.to_mesh(shape)
        hull.free()
        for name in targets:
            cutter = bpy.data.objects.new('Temporary swept relief',shape)
            collection.objects.link(cutter)
            cut(bpy.data.objects[name],cutter)
        bpy.data.meshes.remove(shape)
    pose(root,0)


def verify(root):
    nodes = {o.name:o for o in root.children_recursive}
    jaw = nodes['Bow_JawPivot']
    moving = [o for o in jaw.children_recursive if o.type=='MESH']
    fixed = [o for n in ('Bow_UpperFixed','Bow_LowerFixed','Bow_Mouth_Interior')
             for o in nodes[n].children_recursive if o.type=='MESH']
    stationary = triangles(fixed)
    outside = triangles([bpy.data.objects[name] for name in (*FLANK_FORMS,'Port hanging cottage twin cantilever')])
    jaw_mesh,sides = operating_parts(root)
    operated = jaw_mesh+[part for side in sides.values() for part in side]
    lengths = {label:[] for label,_ in SIDES}
    hits = []
    for i in range(61):
        angle = i/2
        pose(root,angle)
        count = len(triangles(moving).overlap(stationary))
        count += len(triangles(operated).overlap(outside))
        if count:
            hits.append((angle,count))
        for label,_ in SIDES:
            fixed_tip = nodes[f'Actuator_{label}_FixedEnd'].matrix_world.translation
            jaw_tip = nodes[f'Actuator_{label}_MovingEnd'].matrix_world.translation
            rod_tip = nodes[f'Actuator_{label}_Rod'].matrix_world.translation
            assert (rod_tip-jaw_tip).length < 1e-5
            lengths[label].append((jaw_tip-fixed_tip).length)
    assert not hits, ('Jaw sweep intersections at 0.5 degree steps',hits)
    for label,samples in lengths.items():
        assert min(samples)>1.45 and max(samples)<2.52 and samples[-1]>samples[0]+.25, (label,samples)
        print('ACTUATOR',label,round(samples[0],3),round(samples[-1],3),flush=True)
    pose(root,0)
    print('JAW SWEEP PASSED',len(moving),'moving meshes; 61 steps 0 to 30°',flush=True)


def blend_cycle(scene,root):
    nodes = {node.name:node for node in root.children_recursive}
    tracks = [(nodes['Bow_JawPivot'],('rotation_euler',)),(nodes['Mouth_InnerRotor'],('rotation_euler',))]
    for label,_ in SIDES:
        tracks.append((nodes[f'Hinge_{label}_RotatingPin'],('rotation_euler',)))
        tracks.extend((nodes[f'Actuator_{label}_{role}'],('location','rotation_quaternion')) for role in ('Body','Rod'))

    def ease(t):
        t = max(0,min(t,1))
        return t*t*(3-2*t)

    for f in range(31):
        at = f/30
        if at < .4:
            angle = 25*ease(at/.4)
        elif at < .6:
            angle = 25
        elif at < .88:
            angle = 25*(1-ease((at-.6)/.28))
        else:
            angle = 1.5*sin((at-.88)/.12*3.141592653589793)**2
        pose(root,angle)
        nodes['Mouth_InnerRotor'].rotation_euler.x = tau*ease(at/.88)
        for obj,properties in tracks:
            for prop in properties:
                obj.keyframe_insert(data_path=prop,frame=f+1)

    for obj,_ in tracks:
        animation = obj.animation_data
        action = animation.action
        action.name = 'Bow bite | '+obj.name
        track = animation.nla_tracks.new()
        track.name = 'Ten bite cycles'
        strip = track.strips.new(action.name,1,action)
        strip.repeat = 10
        animation.action = None
    scene.render.fps = 30
    scene.frame_end = 301
    scene.frame_set(scene.frame_start)
    pose(root,0)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('blend',type=Path)
    parser.add_argument('folder',type=Path)
    parser.add_argument('--glb',type=Path)
    parser.add_argument('--castle-glb',type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index('--')+1:])
    args.folder.mkdir(parents=True,exist_ok=True)
    scene = bpy.context.scene
    scene.frame_set(scene.frame_start)
    build(scene)
    collection,root = build_motion(scene)
    make_clearance(collection,root)
    verify(root)
    camera = bpy.data.objects.new('Bow mechanism review',bpy.data.cameras.new('Bow mechanism review'))
    scene.collection.objects.link(camera)
    scene.camera = camera
    camera.data.type = 'ORTHO'
    for label,angle,direction in (('closed',0,(.09,-1,.01)),('open-25',25,(.09,-1,.01)),
                                  ('side-45',25,(.92,-1,.07)),('max-30',30,(.31,-1,-.12))):
        pose(root,angle)
        review(scene,args.folder,camera,[(label,(-.65,-18.8,-.50),direction,15.6)])
    pose(root,0)
    review(scene,args.folder,camera,[
        ('upper-recess',(-.91,-19.72,2.43),(.55,-1,.12),9.4),
        ('fore-armor-collar',(-.95,-20.07,5.60),(.18,-1,.05),9.35),
        ('three-boilers',(.05,-16.25,9.59),(.42,-1,.14),18.1),
        ('bow-intakes',(-.90,-20.63,.06),(.24,-1,.09),9.30),
    ])
    blend_cycle(scene,root)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(args.blend.resolve()),compress=True)
    if args.glb:
        bpy.ops.object.select_all(action='DESELECT')
        for obj in collection.all_objects:
            obj.select_set(True)
        bpy.ops.export_scene.gltf(filepath=str(args.glb.resolve()),use_selection=True,
                                  export_extras=True,export_animations=False,export_cameras=False,export_lights=False)
    if args.castle_glb:
        from export_castle_gray import export_castle
        export_castle(args.castle_glb.resolve(),preserve_assemblies=('Bow_Assembly',))


if __name__=='__main__':
    main()

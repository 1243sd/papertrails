"""Build and review the spring castle's three boiler tiers and bow in a copy."""

import argparse
from math import cos, pi, sin, tau
from pathlib import Path
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))

from add_castle_moss import clay
from refine_castle_vines import review_renderer
from stack_castle_gray import mesh


BOW_GROUP = 'BOW_PRESSURE_HULL_BLOCKOUT'
TIER_GROUP = 'FORE_BOILER_TIERS_BLOCKOUT'
SHELL_RINGS = (
    # Height, center X, half width, foremost and aftmost Y.
    (-5.46, -.31, 1.56, -18.42, -17.22),
    (-5.10, -.44, 2.49, -19.24, -16.68),
    (-4.54, -.57, 3.21, -19.74, -16.30),
    (-3.68, -.72, 3.93, -20.39, -15.83),
    (-2.73, -.83, 4.36, -20.88, -15.64),
    (-1.93, -.91, 4.46, -21.18, -15.59),
    (-1.28, -.93, 4.43, -21.20, -15.58),
    (-.62, -.96, 4.27, -21.12, -15.61),
    (.19, -1.00, 4.03, -20.89, -15.67),
    (.90, -1.02, 3.86, -20.67, -15.75),
    (1.65, -1.00, 3.56, -20.42, -15.89),
    (2.36, -.96, 3.34, -20.19, -15.99),
    (3.11, -.93, 3.03, -19.99, -16.13),
    (4.13, -.88, 2.70, -19.85, -16.18),
    (4.67, -.84, 2.52, -19.77, -16.26),
)


def group(parent, name):
    collection = bpy.data.collections.new(name)
    parent.children.link(collection)
    return collection


def solid(collection, name, points, faces, material=None, smooth=False):
    obj = mesh(name, points, faces, collection, material)
    edit = bmesh.new()
    edit.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(edit, faces=list(edit.faces))
    edit.to_mesh(obj.data)
    edit.free()
    if smooth:
        for face in obj.data.polygons:
            face.use_smooth = len(face.vertices) == 4
    obj['art_module'] = collection.name
    return obj


def loft(collection, name, loops, material=None, *, cyclic=False, smooth=False):
    size = len(loops[0])
    faces = [] if cyclic else [tuple(reversed(range(size))), tuple(range((len(loops)-1)*size, len(loops)*size))]
    for j in range(len(loops) if cyclic else len(loops)-1):
        current, following = j*size, (j+1)%len(loops)*size
        faces.extend((current+i, current+(i+1)%size, following+(i+1)%size, following+i) for i in range(size))
    return solid(collection, name, [v for loop in loops for v in loop], faces, material, smooth)


def section(z):
    j = next(i for i in range(1,len(SHELL_RINGS)) if SHELL_RINGS[i][0]>=z)
    lower, upper = SHELL_RINGS[j-1:j+1]
    t = (z-lower[0])/(upper[0]-lower[0])
    return tuple(a+(b-a)*t for a,b in zip(lower[1:],upper[1:],strict=True))


def hull_point(z, angle, extra=0):
    x, width, front, back = section(z)
    # The fuller left shoulder rolls to a slightly tighter right-hand quarter.
    asymmetry = 1-.045*sin(angle)
    x += sin(angle)*(width+extra)*asymmetry
    y = (front+back)*.5-cos(angle)*((back-front)*.5+extra)
    return x, y, z


def cut(target, cutter):
    bpy.context.view_layer.objects.active = target
    mod = target.modifiers.new('Machined opening', 'BOOLEAN')
    mod.operation, mod.solver, mod.object = 'DIFFERENCE', 'EXACT', cutter
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(cutter, do_unlink=True)


def forged_tube(collection, name, start, end, profile, material):
    start, end = Vector(start), Vector(end)
    axis = (end-start).normalized()
    side = axis.cross(Vector((0,0,1))).normalized()
    up = axis.cross(side)
    loops = [[start.lerp(end,t)+(side*cos(a*tau/40)+up*sin(a*tau/40))*r for a in range(40)] for t,r in profile]
    return loft(collection, name, loops, material, cyclic=True, smooth=True)


def reposition_mesh(collection, source, label, transform):
    data = source.data.copy()
    data.transform(transform@source.matrix_world)
    edit = bmesh.new()
    edit.from_mesh(data)
    bmesh.ops.recalc_face_normals(edit,faces=list(edit.faces))
    edit.to_mesh(data)
    edit.free()
    obj = bpy.data.objects.new(label,data)
    collection.objects.link(obj)
    obj['art_module'] = collection.name
    return obj


def boiler(collection, crown, name, location, scale, heading, rim):
    source_shell = crown.objects['Continuous domed crown shell']
    corners = [source_shell.matrix_world@Vector(v) for v in source_shell.bound_box]
    center = (sum(corners,Vector())/len(corners))
    center.z = min(v.z for v in corners)
    facing = Matrix.Rotation(heading,4,'Z')
    ring_prefixes = ('Crown perimeter walk support slab','Stone parapet course','Crown stone merlon')
    for source in crown.objects:
        label = source.name
        ring = label.startswith(ring_prefixes)
        window = (' crown eye ' in label and label.endswith(('rounded socket','dark face')))
        patch = label in ('Crown fitted repair plate 01','Crown fitted repair plate 03','Crown fitted repair plate 22')
        if source != source_shell and not (ring or window or patch):
            continue
        factor = Matrix.Diagonal(Vector((*scale,1)))
        if ring:
            factor[0][0] *= .86
            factor[1][1] *= .86
        transform = Matrix.Translation(location) @ facing @ factor @ Matrix.Translation(-center)
        obj = reposition_mesh(collection,source,name+' | '+label,transform)
        if ring:
            obj.data.materials.clear()
            obj.data.materials.append(rim)


def bow_shell(collection, metal, rim, inside):
    face_drop = 2.38
    levels = [a[0] for a in SHELL_RINGS]
    shell = loft(collection, 'Bow continuous pressure hull',
                 [[hull_point(z, a*tau/88) for a in range(88)] for z in levels], metal, smooth=True)
    mouth = [(-3.04,1.37),(-2.84,1.24),(-2.00,1.14),(-.87,1.06),(.77,1.07),
             (1.82,1.13),(2.59,1.26),(2.81,1.39),(2.64,1.68),(1.65,1.85),
             (.46,2.00),(-.71,2.03),(-1.97,1.88),(-2.75,1.67)]
    shell_origin = -.97
    cutter = loft(collection, 'Temporary mouth former',
                  [[(shell_origin+x*s,y,z+dz-face_drop) for x,z in mouth]
                   for y,s,dz in ((-22.0,1.,0),(-20.77,1.,0),(-18.68,.89,.03))])
    cut(shell,cutter)
    shell.data.materials.append(inside)
    for face in shell.data.polygons:
        if abs(face.center.y+18.68)<.025 and .81<face.center.z+face_drop<2.08 and face.normal.y<-.95:
            face.material_index = len(shell.data.materials)-1
    for label,z,start,finish,width,lip in (('Lower belly return strap',-1.88,-1.89,1.78,.48,.22),
                                         ('Underbody armor return',-2.69,-2.03,2.13,.44,.16)):
        loops = []
        for angle in [start+(finish-start)*i/58 for i in range(59)]:
            rise = .27*abs(sin(angle*.72))
            bump = lip*(.58+.42*cos(angle*.61))
            loops.append([hull_point(z+rise+dz,angle,inset) for dz,inset in
                          ((-width*.5,-.09),(-width*.5,bump*.54),(-width*.35,bump),
                           (width*.29,bump),(width*.46,bump*.86),(width*.5,-.10))])
        band = loft(collection,label,loops,rim)
        bevel = band.modifiers.new('Rolled margins','BEVEL')
        bevel.width, bevel.segments, bevel.angle_limit = .055, 2, .43

    # The side cheeks carry the tube collars, with offset rim heights at each end.
    for name,start,end,r in (
        ('Port intake',(-3.50,-20.23,2.74),(-4.36,-21.19,3.35),.49),
        ('Starboard intake',(1.35,-20.27,2.64),(2.26,-21.37,3.83),.61),
    ):
        start, end = (Vector(p)-Vector((0,0,face_drop)) for p in (start,end))
        forged_tube(collection,name+' mounting flange', start, end,
                    [(-.25,r*1.19),(.12,r*1.34),(.19,r*1.34),(.27,r*1.08),
                     (.27,r*.79),(-.24,r*.79)],rim)
        forged_tube(collection,name+' hollow tube',start,end,
                    [(.17,r*.93),(.43,r*.88),(.72,r*.84),(.86,r*.89),(.90,r*1.02),
                     (1.,r*1.02),(1.,r*.72),(.86,r*.70),(.29,r*.72),(.17,r*.74)],metal)
        axis = (end-start).normalized()
        forged_tube(collection,name+' recessed chamber',start-axis*.15,start+axis*.10,
                    [(0,r*.79),(1,r*.79),(1,.01),(0,.01)],inside)

    # Folded sheet above the opening. The center stands forward of the shoulders.
    cross_sections = ((-3.62,-19.98,2.27,1.84),(-2.36,-20.57,2.93,1.90),
                      (-1.10,-21.03,3.53,2.03),(.11,-21.00,3.12,1.99),(1.70,-20.21,2.56,1.79))
    cross_sections = [(x,y+.005,top-face_drop,bottom-face_drop) for x,y,top,bottom in cross_sections]
    loft(collection,'Folded intake brow',[[(x,y+.74,top-.32),(x,y+.09,top),
                (x,y,top-.24),(x,y-.19,bottom+.17),(x,y-.02,bottom-.07),
                (x,y+.74,bottom-.05)] for x,y,top,bottom in cross_sections],rim)
    for i,(x,y,z,r) in enumerate(((-1.66,-20.90,2.46,.13),(-.29,-21.03,2.39,.16))):
        z -= face_drop
        start, end = Vector((x,y+.16,z-.015)), Vector((x,y-.15,z+.015))
        # Read as recessed fastener collars under the folded sheet's ridge line.
        forged_tube(collection,f'Brow collar {i+1}',start,end,
                    [(0,r*.98),(.77,r*1.04),(1,r),(1,r*.64),(.78,r*.58),(0,r*.59)],rim)
        forged_tube(collection,f'Brow collar seat {i+1}',start,start.lerp(end,.62),
                    [(0,r*.79),(1,r*.80),(1,.004),(0,.004)],inside)
    for i,(x,top,bottom) in enumerate(((-2.99,1.94,1.52),(-2.37,2.12,1.37),(-1.69,2.17,1.48),
                                      (-.84,2.15,1.31),(-.07,2.12,1.42),(.77,2.00,1.33),(1.29,1.88,1.51))):
        y = -20.76+.12*abs(x+.95)
        loft(collection,f'Intake hanging plate {i+1}', [[(x+w,y+d,z-face_drop) for w,d in
                ((-rx,-.12),(rx,-.12),(rx,.14),(-rx,.14))] for z,rx in ((bottom,.11),(top,.18))],metal)
    lip = []
    for i in range(19):
        t = i/18
        x = -4.02+5.90*t
        y = -20.01-1.23*sin(t*pi)
        z = 1.17+.14*abs(2*t-1)-face_drop
        lip.append([(x,y+.28,z-.16),(x,y-.08,z-.10),(x,y-.08,z+.093),
                    (x,y+.14,z+.18),(x,y+.38,z+.12)])
    loft(collection,'Intake lower turned rim',lip,rim)
    # Broad side plates give the oval shell a forged shoulder that carries each intake.
    for label,angles,rows in (
        ('Port overlapping cheek',(-1.45,-.66),((-2.18,.56),(-.53,1.),(1.32,1.),(2.91,.70))),
        ('Starboard overlapping cheek',(.72,1.47),((-2.02,.61),(-.42,1.),(1.26,.92),(2.47,.67))),
    ):
        loops = []
        for z,width in rows:
            middle = sum(angles)/2
            half = (angles[1]-angles[0])*width/2
            strip = [middle-half+2*half*i/18 for i in range(19)]
            outside = [hull_point(z+.19*sin(i*pi/18),a,.135) for i,a in enumerate(strip)]
            underside = [hull_point(z+.19*sin(i*pi/18),a,-.06) for i,a in enumerate(strip)]
            loops.append(outside+underside[::-1])
        cheek = loft(collection,label,loops,metal)
        bevel = cheek.modifiers.new('Soft plate margins','BEVEL')
        bevel.width, bevel.segments, bevel.angle_limit = .045, 2, .47
    lower_panel = []
    for z,start,finish in ((-4.71,.29,.52),(-4.13,.23,.74),(-3.23,.16,.80),(-2.81,.27,.65)):
        angles = [start+(finish-start)*i/13 for i in range(14)]
        lower_panel.append([hull_point(z,a,.13) for a in angles]+[hull_point(z,a,-.11) for a in reversed(angles)])
    loft(collection,'Starboard belly patch behind keeper cottage',lower_panel,metal)


def seat_boiler_on_house(model, tiers, rim):
    prefix = 'East cantilevered front residence'
    residence = [obj for obj in model.children['EAST_CONDENSER_HOUSE'].objects
                 if obj.type == 'MESH' and obj.name.startswith(prefix)]
    for obj in residence:
        if obj.data.users > 1:
            obj.data = obj.data.copy()
        space = obj.matrix_world
        inverse = space.inverted()
        for vertex in obj.data.vertices:
            world = space@vertex.co
            world.y -= .97*max(0,min(1,(-world.y-14.60)/2.30))
            vertex.co = inverse@world
        obj.data.update()
        if obj.name.startswith(prefix+' hipped roof'):
            rear = max((space@v.co).y for v in obj.data.vertices)
            if rear <= -16.90:
                obj.hide_render = True
                obj.hide_set(True)
            else:
                footprint = [(1.23,-20.10),(4.62,-20.10),(4.62,-16.90),(1.23,-16.90)]
                cut(obj,loft(tiers,'Temporary residence roof seat former',
                             [[(x,y,z) for x,y in footprint] for z in (7.59,9.42)]))

    footprint = [(1.55,-18.68),(1.94,-19.35),(3.70,-19.37),(4.38,-18.83),
                 (4.37,-17.38),(3.88,-16.77),(1.60,-16.87)]
    center = Vector((2.83,-18.04,0))
    loft(tiers,'Residence roof carrying the right boiler',
         [[(center.x+(x-center.x)*scale,center.y+(y-center.y)*scale,z) for x,y in footprint]
          for z,scale in ((7.52,.95),(7.65,1.03),(7.85,1.03),(7.89,.97))],rim)


def hang_keeper_house(model, bow, metal):
    collection = model.children['ATTACHED_TIMBER_HOUSES']
    prefix = 'Port lean-to tucked under the crown'
    origin = Vector((-2.42,-15.42,5.85))
    anchor = Vector((1.28,-20.28,-4.62))
    transform = Matrix.Translation(anchor)@Matrix.Rotation(.19,4,'Z')@Matrix.Scale(.51,4)@Matrix.Translation(-origin)
    for obj in collection.objects:
        if obj.name.startswith(prefix) and obj.type == 'MESH':
            reposition_mesh(bow,obj,obj.name.replace(prefix,'Bow keeper cottage'),transform)
    for i,x in enumerate((.91,1.53)):
        loft(bow,f'Keeper cottage load bracket {i+1}',[[(x+dx,y,z) for y,z in
             ((-20.71,-4.55),(-19.29,-4.46),(-19.23,-4.98),(-19.86,-4.91))] for dx in (-.075,.075)],metal)


def hide_removed_bridge_growth():
    braces = bpy.data.collections['07 Fixed undercarriage braces']
    samples = []
    for obj in braces.objects:
        if obj.type != 'CURVE':
            continue
        removed = 'launch bridge support beam' in obj.name
        samples.extend((obj.matrix_world@p.co,removed) for s in obj.data.splines for p in s.bezier_points)
        if removed:
            obj.hide_render = True
    index = KDTree(len(samples))
    for i,(point,_) in enumerate(samples):
        index.insert(point,i)
    index.balance()
    leaves = braces.all_objects['Ivy leaf instances | 07']
    if leaves.data.users > 1:
        leaves.data = leaves.data.copy()
    scale = leaves.data.attributes['ivy_scale']
    for v in leaves.data.vertices:
        _,i,_ = index.find(leaves.matrix_world@v.co)
        if samples[i][1]:
            scale.data[v.index].vector = (0,0,0)
    leaves.data.update()


def build(scene):
    model = scene.collection.children['SKY_CASTLE']
    tiers = group(model,TIER_GROUP)
    bow = group(model,BOW_GROUP)
    metal, rim, inside = (clay('Bow blockout '+name,value) for name,value in
                         (('pressure plate',.39),('formed rim',.49),('recess',.22)))
    crown = model.children['CROWN_WATCH_BOILER']
    seat_boiler_on_house(model,tiers,rim)
    boiler(tiers,crown,'Offset intermediate boiler',(2.69,-18.30,8.03),(.545,.43,.50),.15,rim)
    boiler(tiers,crown,'Fore low boiler',(-.88,-18.23,4.92),(.79,.534,.60),-.08,rim)
    bow_shell(bow,metal,rim,inside)
    hang_keeper_house(model,bow,metal)
    # Pull the apron back to the side brackets so the shell supplies the forward silhouette.
    notch = [(-5.26,-22.8),(4.47,-22.8),(4.42,-19.41),(3.68,-18.00),
             (-.53,-17.36),(-4.67,-17.90),(-5.26,-19.36)]
    cut(bpy.data.objects['Forward machinery saddle'],loft(bow,'Temporary apron former',
            [[(x,y,z) for x,y in notch] for z in (-1.08,.72)]))
    for name in ('Continuous keel spine','Tapered central hull casing'):
        cut(bpy.data.objects[name],loft(bow,'Temporary keel nose former',
                [[(x,y,z) for x,z in ((-3.02,-4.01),(3.02,-4.01),(3.02,-1.04),(-3.02,-1.04))]
                 for y in (-26.,-18.22)]))
    fixtures = ('Separate bow landing pad','Lower bow gangway','Bow footbridge side',
                'Landing pad outer edge','Landing pad end rail',
                'Port launch bridge support beam','Starboard launch bridge support beam',
                'Port hanging cottage apron','Starboard gallery rim')
    docking = [obj for obj in model.all_objects if obj.name.startswith(fixtures)]
    for obj in docking:
        obj.hide_render = True
        obj.hide_set(True)
    hide_removed_bridge_growth()


def review(scene, folder, camera, views):
    shot = review_renderer(scene,folder)
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.exposure = .22
    style = scene.display.shading
    # Keep the comparison in neutral clay while allowing the recessed backing to read.
    colors = [(mat,mat.diffuse_color[:]) for mat in bpy.data.materials]
    for mat,_ in colors:
        gray = .16 if mat.name == 'Bow blockout recess' else .59
        mat.diffuse_color = (gray,gray,gray,1)
    style.cavity_ridge_factor = 1.1
    style.cavity_valley_factor = 1.45
    try:
        for name,target,direction,width in views:
            camera.location = Vector(target)+Vector(direction).normalized()*52
            camera.rotation_euler = (Vector(target)-camera.location).to_track_quat('-Z','Y').to_euler()
            camera.data.ortho_scale = width
            shot(name)
    finally:
        for mat,color in colors:
            mat.diffuse_color = color


def review_isolated_bow(scene, folder, camera):
    bow = set(scene.collection.children['SKY_CASTLE'].children[BOW_GROUP].all_objects)
    visibility = [(obj,obj.hide_render) for obj in scene.objects if obj not in bow and obj != camera]
    try:
        for obj,_ in visibility:
            obj.hide_render = True
        review(scene,folder,camera,[('08-isolated-bow',(-.6,-19.2,-1.0),(.33,-1,-.06),20.6)])
    finally:
        for obj,hidden in visibility:
            obj.hide_render = hidden


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('blend',type=Path)
    parser.add_argument('screenshots',type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index('--')+1:])
    args.blend.parent.mkdir(parents=True,exist_ok=True)
    args.screenshots.mkdir(parents=True,exist_ok=True)
    scene = bpy.context.scene
    scene.frame_set(scene.frame_start)
    camera = bpy.data.objects.new('Bow blockout review camera',bpy.data.cameras.new('Bow blockout review camera'))
    camera.data.type = 'ORTHO'
    scene.collection.objects.link(camera)
    scene.camera = camera
    front = ((-.2,-12.4,4.8),(0,-1,.072),45.8)
    review(scene,args.screenshots,camera,[('01-front-before',*front)])
    build(scene)
    review(scene,args.screenshots,camera,[
        ('02-front',*front),
        ('03-front-three-quarter',(-.05,-15,4.6),(.65,-1,.13),41),
        ('04-port-profile',(-.55,-5.25,4.4),(-1,-.025,.055),53),
        ('05-bow-low',(-.45,-17.6,-2.30),(-.78,-1,-.43),18.1),
        ('06-intake-detail',(-.72,-19.70,-1.45),(.44,-1,-.12),13.4),
        ('07-front-close',(-.16,-14.1,4.5),(-.10,-1,.12),33),
        ('09-boiler-seat',(2.51,-17.77,7.03),(.49,-1,.06),8.8),
    ])
    review_isolated_bow(scene,args.screenshots,camera)
    camera.location = Vector(front[0])+Vector(front[1]).normalized()*52
    camera.rotation_euler = (Vector(front[0])-camera.location).to_track_quat('-Z','Y').to_euler()
    camera.data.ortho_scale = front[2]
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(args.blend.resolve()),compress=True)


if __name__=='__main__':
    main()

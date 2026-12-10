"""Route stern bunting and ivy along the exterior of the authored staircase."""

from math import sin, tau
from random import Random

import bpy
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

from add_castle_moss import clay
from generate_ivy_leaves import PROFILES, leaf_frame, leaf_mesh
from refine_castle_vines import make_primary, mesh_tree
from stack_castle_gray import GearClearance, beam, mesh, motion_obstacles


UP = Vector((0,0,1))


def wood_attachments(model):
    vines=model.children['STACKED_GARDEN_VINES']
    wood=model.children['REAR_DECK_CHERRY'].objects
    stems=[(obj,wood[obj['support_mesh']]) for obj in vines.objects
           if obj.type=='CURVE' and obj.get('support_mesh') in wood]
    source={host.name:mesh_tree((host,))[0] for _,host in stems}
    foliage=vines.objects['Attached ivy leaves on the new houses and cherry']

    def update():
        targets={host.name:mesh_tree((host,))[0] for _,host in stems}
        shifts=[]
        for stem,host in stems:
            def shift(point):
                old=source[host.name].find_nearest(point)[0]
                new=targets[host.name].find_nearest(old)[0]
                return new-old

            controls=stem.data.splines[0].bezier_points
            common=shift(controls[0].co) if host.name.startswith('Wide canopy') else None
            for point in controls:
                delta=common if common is not None else shift(point.co)
                shifts.append((point.co.copy(),delta))
                point.co+=delta
                point.handle_left+=delta
                point.handle_right+=delta
        kd=KDTree(len(shifts))
        for i,(point,_) in enumerate(shifts):
            kd.insert(point,i)
        kd.balance()
        for i in range(0,len(foliage.data.vertices),5):
            blade=foliage.data.vertices[i:i+5]
            _,index,distance=kd.find(blade[0].co)
            if distance<.14:
                for vertex in blade:
                    vertex.co+=shifts[index][1]
        foliage.data.update()
        bpy.context.view_layer.update()
    return update


def hinge(collection,name,anchor,axis,phase,ivy=False):
    pivot=bpy.data.objects.new('EditPivot_'+name,None)
    collection.objects.link(pivot)
    pivot.location=anchor
    pivot.empty_display_size=.035
    pivot.rotation_mode='AXIS_ANGLE'
    pivot.rotation_axis_angle=(0,*axis)
    pivot['wind_axis']=(axis.x,axis.z,-axis.y)
    pivot['wind_phase']=phase
    pivot['wind_span']=.135 if ivy else .205
    pivot['wind_rate']=1.20 if ivy else 2.28
    driver=pivot.driver_add('rotation_axis_angle',0).driver
    driver.expression=f'{pivot["wind_span"]}*(.75*sin(frame/24*{pivot["wind_rate"]}+{phase})+.25*sin(frame/24*.92+{phase*.75}))'
    return pivot


def hang(obj,pivot):
    obj['art_motion']=pivot.name.removeprefix('EditPivot_')
    obj.parent=pivot
    obj.matrix_parent_inverse=Matrix.Translation(-pivot.location)


def clearance(scene):
    scene_floors=scene.collection.children['NAV_FLOORS']
    stairs=[o for o in scene_floors.all_objects if o.name.startswith(('Stern stair walk surface',
            'Upper connection from the garden','Tree root overlook navigation'))]
    floors=mesh_tree(stairs)[0]

    def hits(point):
        _,_,_,down=floors.ray_cast(point+UP*.025,-UP,2.125)
        return down is not None and down>.055
    return hits


def safe_sway(parts,anchor,axis,limit,hits):
    # Use evaluated stem and cloth geometry, and sample both gust extremes.
    graph=bpy.context.evaluated_depsgraph_get()
    poses=[Quaternion(axis,limit*i/4) for i in range(-4,5)]
    for obj in parts:
        evaluated=obj.evaluated_get(graph)
        shape=evaluated.to_mesh()
        try:
            points=[obj.matrix_world@vertex.co-anchor for vertex in shape.vertices]
            if any(hits(anchor+pose@point) for pose in poses for point in points):
                return False
        finally:
            evaluated.to_mesh_clear()
    return True


def install_flags(model, decor, hits):
    rng=Random(9004)
    for obj in tuple(decor.objects):
        if obj.name.startswith(('Canvas pennant','Sagging pennant rope','Pennant rope mounting pole','EditPivot_PENNANT_STERN_')):
            bpy.data.objects.remove(obj,do_unlink=True)
        elif obj.type=='EMPTY':
            obj.empty_display_size=.05
    deck=model.children['REAR_GARDEN_DECK']
    mounts=mesh_tree([o for o in deck.objects if o.type=='MESH' and o.data.polygons and
                     ('rail' in o.name.lower() or 'platform' in o.name.lower())])[0]
    rope=clay('Outer garden flag cord | gray',.28)
    textiles=[clay('Stern pennant cloth | '+name,value)
              for name,value in (('light',.61),('medium',.49),('dark',.38))]
    lines=(((-5.69,17.59,10.41),(-2.27,19.42,10.53)),
           ((2.63,19.16,10.52),(5.59,17.28,10.39)))
    flags=[]
    for line,(start,end) in enumerate(lines,1):
        a,b=Vector(start),Vector(end)
        for tip in (a,b):
            foot,normal,_,distance=mounts.find_nearest(tip-UP*.93)
            assert distance<.88,(tip,distance)
            beam('Flag stanchion bolted to the garden rim',foot-normal*.028,tip,.056,decor,rope)
        def cord(t):
            return a.lerp(b,t)-UP*(.21*sin(t*tau*.5))
        for i in range(16):
            beam('Exterior stern bunting cord',cord(i/16),cord((i+1)/16),.017,decor,rope)
        for i in range(7):
            t=.10+i*.133
            p=cord(t)
            axis=(cord(t+.01)-cord(t-.01)).normalized()
            normal=axis.cross(UP).normalized()
            if normal.y<0:
                normal.negate()
            w,h=rng.uniform(.14,.20),rng.uniform(.32,.48)
            # A closed cloth with several cross sections narrows down to its tip.
            top=[]
            for j in range(6):
                u=j/5
                for k in range(3):
                    s=k-1
                    top.append(p+axis*(s*w*(1-.93*u)+.085*u**2)-UP*(u*h)
                               +normal*(.047*u+.031*sin(u*4.3)+s*.038*u))
            n=len(top)
            faces=[(j*3+k,j*3+k+1,(j+1)*3+k+1,(j+1)*3+k)
                   for j in range(5) for k in range(2)]
            border=[0,1,2,5,8,11,14,17,16,15,12,9,6,3]
            back=[tuple(index+n for index in reversed(face)) for face in faces]
            rim=[(q,r,r+n,q+n) for r,q in zip(border,border[1:]+border[:1])]
            piece=mesh('Scalloped pennant on the outer garden railing',top+[v+normal*.008 for v in top],
                       [tuple(reversed(face)) for face in faces+back+rim],decor,textiles[(i+line)%3])
            flags.append((piece,decor,f'PENNANT_STERN_{line:02}_{i+1:02}',p,axis))
    crown=model.children['CROWN_SIGNALS']
    for i,piece in enumerate(o for o in crown.objects if o.name.startswith('Tapered signal pennant')):
        a,b=[piece.matrix_world@v.co for v in piece.data.vertices[:2]]
        flags.append((piece,crown,f'PENNANT_CROWN_{i+1:02}',a.lerp(b,.5),(b-a).normalized()))
    bpy.context.view_layer.update()
    for index,(piece,collection,name,p,axis) in enumerate(flags):
        assert safe_sway((piece,),p,axis,.205,hits),name
        hang(piece,hinge(collection,name,p,axis,index*.87))
    print('STERN WIND flags',len(flags),flush=True)


def refine_legacy_ivy(model):
    batches=[obj for obj in model.all_objects if obj.type=='MESH' and not obj.hide_render and
             obj.name.startswith(('Attached ivy leaves on the new houses and cherry','Hull wrap leaves')) and
             obj.get('ivy_leaf_count') is None]
    templates=[leaf_mesh(i,compact=True)[:2] for i in range(len(PROFILES))]
    rng=Random(8844)
    gears=GearClearance(model)
    moving=motion_obstacles(model,tuple(i*.08 for i in range(-4,5)))
    graph=bpy.context.evaluated_depsgraph_get()
    for old in batches:
        collection=old.users_collection[0]
        stems=[obj for obj in collection.objects if obj.type=='CURVE' and not obj.hide_render]
        # Use evaluated curve points because Blender and exported leaves should
        # share a physical attachment, including along the moving tree silhouette.
        points=[]
        for stem in stems:
            shape=stem.evaluated_get(graph).data
            for spline in shape.splines:
                points.extend(stem.matrix_world@p.co for p in spline.bezier_points)
        tree=KDTree(len(points))
        for i,point in enumerate(points):
            tree.insert(point,i)
        tree.balance()
        vertices,faces,count=[],[],0
        assert len(old.data.vertices)%5==0,old.name
        for i in range(0,len(old.data.vertices),5):
            base,_,tip,_,ridge=[old.matrix_world@v.co for v in old.data.vertices[i:i+5]]
            near,_,distance=tree.find(base)
            if near is None or distance>.22:
                continue
            forward=tip-base
            normal=ridge-base.lerp(tip,.5)
            orientation=leaf_frame(forward,normal)
            blade,polygons=templates[rng.randrange(len(templates))]
            length=forward.length*rng.uniform(.94,1.38)
            leaf=[near+orientation@(p*length) for p in blade]
            bounds=BVHTree.FromPolygons(leaf,polygons)
            if not gears.permits_mesh(leaf,bounds) or bounds.overlap(moving):
                continue
            next_vertex=len(vertices)
            vertices.extend(leaf)
            faces.extend(tuple(next_vertex+j for j in polygon) for polygon in polygons)
            count+=1
        material=old.data.materials[0]
        label=old.name
        module=old.get('art_module',collection.name)
        bpy.data.objects.remove(old,do_unlink=True)
        new=mesh(label,vertices,faces,collection,material)
        for polygon in new.data.polygons:
            polygon.use_smooth=True
        new['art_module']=module
        new['ivy_leaf_count']=count
        print('REBUILT IVY FOLIAGE',label,count,flush=True)


def replace_stair_ivy(scene,model):
    from stair_ivy_clusters import install_clusters
    install_clusters(model,clearance(scene))


def add_stern_wind(scene,model):
    hits=clearance(scene)
    install_flags(model,model.children['STERN_CRAFT_DETAILS'],hits)
    replace_stair_ivy(scene,model)
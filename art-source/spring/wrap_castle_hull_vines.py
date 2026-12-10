"""Grow the undercarriage ivy around the cross sections of the fixed frame."""

from math import ceil, floor

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from finish_castle_vines import Clearance, Growth, LeafSpacing, grow_zone
from generate_ivy_leaves import IvyLibrary
from refine_castle_vines import COLLECTION_NAME, make_primary, mesh_tree


ROUTES = (
    ('Port launch bridge support beam', .87, .33, 1.34, .19),
    ('Starboard launch bridge support beam', .88, .30, -1.55, .58),
    ('Port hanging cottage twin cantilever', .92, .34, 1.70, .44),
    ('Main boiler suspension knee', .06, .81, 1.79, .34),
    ('Main boiler suspension knee.001', .13, .79, -1.61, .44),
    ('Main boiler suspension knee.002', .08, .86, -1.47, .63),
    ('Main boiler suspension knee.003', .15, .85, 1.87, .18),
    ('Aft masonry port shoulder', .92, .13, 2.10, .49),
    ('Aft masonry starboard shoulder', .94, .16, -1.84, .08),
    ('Conservatory radial seat beam.001', .89, .21, 1.68, .56),
    ('Port lookout diagonal', .91, .22, -1.43, .39),
    ('Starboard garden fine stay', .91, .16, 1.92, .62),
)


def beam_surface(beam, surface, start, end, turns, phase):
    # Girders have four vertices per cross section. Follow their actual exterior
    # faces so a wrap stays against the flat sides as well as the corners.
    vertices = [beam.matrix_world @ v.co for v in beam.data.vertices]
    assert len(vertices) >= 8 and not len(vertices)%4, beam.name
    sections = [vertices[i:i+4] for i in range(0,len(vertices),4)]
    centers = [sum(section,Vector())*.25 for section in sections]
    distance = [0]
    for a,b in zip(centers,centers[1:]):
        distance.append(distance[-1]+(a-b).length)
    count = max(ceil(abs(end-start)*distance[-1]/.064),ceil(abs(turns)*42))
    samples = {i/count for i in range(count+1)}
    for segment in range(len(sections)-1):
        u = (distance[segment]/distance[-1]-start)/(end-start)
        if 0 < u < 1:
            samples.add(u)
    low,high = sorted((phase,phase+turns))
    for corner in range(ceil(low*4),ceil(high*4)):
        u = (corner/4-phase)/turns
        if 0 < u < 1:
            samples.add(u)
    for u in sorted(samples):
        along = (start+(end-start)*u)*distance[-1]
        i = next(i for i,end_distance in enumerate(distance[1:]) if end_distance>=along)
        local = (along-distance[i])/(distance[i+1]-distance[i])
        side = ((phase+turns*u)%1)*4
        corner = floor(side)
        a,b = corner%4,(corner+1)%4
        p = sections[i][a].lerp(sections[i+1][a],local)
        q = sections[i][b].lerp(sections[i+1][b],local)
        center = centers[i].lerp(centers[i+1],local)
        contact = p.lerp(q,side-corner)
        normal = (contact-center).normalized()
        # Bent girders have non-planar faces. Project the ruled guide onto the
        # actual triangulated beam before applying the stem's contact offset.
        hit,_,_,_ = surface.ray_cast(contact+normal*.40,-normal,.80)
        if hit is None:
            hit,_,_,distance = surface.find_nearest(contact)
            assert distance < .10, beam.name
        yield hit,normal


def build_stems(collection, bark, gears, motion):
    stems = []
    for name,start,end,turns,phase in ROUTES:
        beam = bpy.data.objects[name]
        surface = mesh_tree((beam,))[0]
        route = list(beam_surface(beam,surface,start,end,turns,phase))
        # A few millimeters of embed leave the centerline visibly supported.
        points = [p+n*(.016+.009*(1-i/(len(route)-1))) for i,(p,n) in enumerate(route)]
        points[0] = route[0][0]-route[0][1]*.018
        assert all(surface.find_nearest(p)[3]<.043 for p in points), name
        stem = make_primary(collection,bark,'Wrap around '+name,.078,points,resolution=4,profile=1)
        stem['support_mesh'] = name
        stem['wrap_turns'] = round(abs(turns),2)
        for i,point in enumerate(stem.data.splines[0].bezier_points):
            point.handle_left_type = point.handle_right_type = 'VECTOR'
            point.radius = .96-.26*i/(len(points)-1)
        bpy.context.view_layer.update()
        evaluated = stem.evaluated_get(bpy.context.evaluated_depsgraph_get())
        mesh = evaluated.to_mesh()
        try:
            verts = [v.co.copy() for v in mesh.vertices]
            if not verts:
                raise ValueError(f'No evaluated wrap for {name}')
            candidate = BVHTree.FromPolygons(verts,[tuple(f.vertices) for f in mesh.polygons])
            safe = gears.permits_mesh(verts,candidate) and not candidate.overlap(motion)
        finally:
            evaluated.to_mesh_clear()
        if not safe:
            bpy.data.objects.remove(stem,do_unlink=True)
            print('HULL VINE SKIP',name,'moving-part clearance')
            continue
        stems.append((stem,route))
        print('HULL VINE',name,'contacts',len(points),'wrap turns',round(abs(turns),2))
    if len(stems)<7:
        raise ValueError('Too few structurally attached hull vines')
    return stems


def remove_old_shell_vines(collection):
    for child in tuple(collection.children):
        remove_old_shell_vines(child)
    for obj in tuple(collection.objects):
        bpy.data.objects.remove(obj,do_unlink=True)
    bpy.data.collections.remove(collection)


def bladed_leaves(collection, stems, material, gears, motion, *, stride=7, leaf_scale=1):
    vertices, faces = [], []
    blade = ((0,1,4),(1,2,4),(2,3,4),(3,0,4),(3,2,1,0))
    for _,route in stems:
        for i in range(stride-1,len(route)-stride+1,stride):
            point,normal = route[i]
            forward = (route[i+1][0]-route[i-1][0]).normalized()
            across = normal.cross(forward).normalized()
            if (i//stride)%2:
                across.negate()
            base = point+normal*.038
            tip = base+(across*.12+forward*.044+normal*.045)*leaf_scale
            width = forward*(.045*leaf_scale)
            ridge = base.lerp(tip,.5)+normal*.018
            leaf = (base,ridge-width,tip,ridge+width,ridge)
            tree = BVHTree.FromPolygons(leaf,blade)
            if gears.permits_mesh(leaf,tree) and not tree.overlap(motion):
                offset = len(vertices)
                vertices.extend(leaf)
                faces.extend(tuple(offset+j for j in face) for face in blade)
    mesh = bpy.data.meshes.new('Hull wrap leaves mesh')
    mesh.from_pydata(vertices,[],faces)
    mesh.materials.append(material)
    mesh.update()
    obj = bpy.data.objects.new('Hull wrap leaves',mesh)
    collection.objects.link(obj)
    obj['art_module'] = 'HULL_VINE_WRAPS'
    return obj


def add_hull_vines(model, gears, motion, *, detailed):
    if detailed:
        parent = bpy.data.collections[COLLECTION_NAME]
        previous = parent.children.get('07 Fixed undercarriage braces')
        if previous:
            remove_old_shell_vines(previous)
        collection = bpy.data.collections.new('07 Fixed undercarriage braces')
        parent.children.link(collection)
        bark = bpy.data.materials['Refined vine stems | gray']
    else:
        collection = bpy.data.collections.new('HULL_VINE_WRAPS')
        model.children.link(collection)
        bark = bpy.data.materials['Moss | flat felt']
    stems = build_stems(collection,bark,gears,motion)
    if detailed:
        clearance = Clearance(model)
        clearance.motion = motion
        style = Growth(.90,6.9,.34,.22,'Close',.84)
        print('HULL VINE GROWTH',grow_zone(collection,style,IvyLibrary(reuse=True),clearance,LeafSpacing(),bark))
    else:
        bpy.context.view_layer.update()
        for curve,_ in stems:
            mesh = bpy.data.meshes.new_from_object(curve.evaluated_get(bpy.context.evaluated_depsgraph_get()))
            obj = bpy.data.objects.new(curve.name.removeprefix('Primary | '),mesh)
            obj['art_module'] = 'HULL_VINE_WRAPS'
            obj['support_mesh'] = curve['support_mesh']
            collection.objects.link(obj)
            bpy.data.objects.remove(curve,do_unlink=True)
        bladed_leaves(collection,stems,bark,gears,motion)

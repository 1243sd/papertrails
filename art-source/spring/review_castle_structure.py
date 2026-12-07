"""Render fixed views and structural diagrams from a saved terraced blockout."""

import base64
import html
import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree


WIDTH, HEIGHT, SPAN = 1120, 840, 63
PLAN_SPAN, PLAN_Z = 72, 1.8
BOTTOM_SPAN, BOTTOM_Z = 65, 1.5
OUTPUT = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
OUTPUT.mkdir(parents=True, exist_ok=True)
scene = bpy.context.scene
model = bpy.data.collections['SKY_CASTLE']
structure = bpy.data.collections['UNDERCARRIAGE_STUDY']
review = bpy.data.collections['REVIEW_CAMERAS']


def point(x, y, z):
    return Vector((x, -z, y))


def frame(eye, target, orthographic=True):
    camera.location = point(*eye)
    camera.rotation_euler = (point(*target) - camera.location).to_track_quat('-Z', 'Y').to_euler()
    camera.data.type = 'ORTHO' if orthographic else 'PERSP'


def render(name, eye, target=(0, 3, 1), orthographic=True, span=SPAN):
    frame(eye, target, orthographic)
    camera.data.ortho_scale = span
    if name == 'plan':
        camera.rotation_euler = (0, 0, 0)
    elif name == 'hull-bottom':
        camera.rotation_euler = (0, math.pi, 0)
    scene.render.filepath = str(OUTPUT / f'{name}.png')
    bpy.ops.render.render(write_still=True)


def cherry_comparison(trees):
    names = ('Large crown wall cherry','Upper starboard cherry','Midship port cherry','Low port cottage cherry')
    bounds = []
    for name in names:
        parts = [obj for obj in trees.objects if obj.name.startswith(name)]
        points = [obj.matrix_world @ Vector(corner) for obj in parts for corner in obj.bound_box]
        left,right = min(p.x for p in points),max(p.x for p in points)
        trunk = bpy.data.objects[name+' trunk']
        z = min(p.z for p in points)
        depth = sum((trunk.matrix_world @ Vector(corner)).y for corner in trunk.bound_box)/8
        bounds.append((parts,left,right,z,depth))
        print('CHERRY_SIZE', name, *(round(max(p[i] for p in points)-min(p[i] for p in points),2) for i in (0,2,1)))

    span = sum(right-left for _,left,right,_,_ in bounds)+5.4
    cursor = -span*.5+1.05
    copies = []
    for parts,left,right,base,depth in bounds:
        shift = Matrix.Translation((cursor-left,-depth,-base))
        for obj in parts:
            copy = obj.copy()
            review.objects.link(copy)
            copy.matrix_world = shift @ obj.matrix_world
            copies.append(copy)
        cursor += right-left+1.1

    model.hide_render = True
    scene.render.resolution_y = 460
    try:
        render('cherry-comparison',(0,4.78,45),(0,3.38,0),span=span)
    finally:
        for obj in copies:
            bpy.data.objects.remove(obj,do_unlink=True)
        scene.render.resolution_y = HEIGHT
        model.hide_render = False


def diagram(name, content):
    image = base64.b64encode((OUTPUT / f'{name}.png').read_bytes()).decode('ascii')
    (OUTPUT / f'{name}.svg').write_text(
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{WIDTH}" height="{HEIGHT}">'
        f'<image href="data:image/png;base64,{image}" width="{WIDTH}" height="{HEIGHT}"/>'
        f'<g font-family="system-ui, sans-serif">{"".join(content)}</g></svg>', encoding='utf-8')


def line(x, y, a, b, color, opacity=1, width=1):
    return (f'<path d="M{x:.2f} {y:.2f}L{a:.2f} {b:.2f}" fill="none" '
            f'stroke="{color}" stroke-opacity="{opacity}" stroke-width="{width}"/>')


def label(x, y, value, color='#fff', size=14):
    return (f'<text x="{x:.2f}" y="{y:.2f}" fill="{color}" font-size="{size}" '
            f'paint-order="stroke" stroke="#17202a" stroke-width="3">{html.escape(value)}</text>')


def plan_diagram():
    scale = WIDTH / PLAN_SPAN

    def xy(x, z):
        return WIDTH / 2 + x * scale, HEIGHT / 2 + (z - PLAN_Z) * scale

    ink = []
    for meter in range(-26, 27):
        alpha = .35 if meter % 5 == 0 else .14
        ink.append(line(*xy(meter, -23), *xy(meter, 26), '#fff', alpha))
        if -23 <= meter <= 26:
            ink.append(line(*xy(-26, meter), *xy(26, meter), '#fff', alpha))
        if meter % 5 == 0:
            ink.append(label(*xy(meter, -22.6), str(meter), size=11))
    for rib in transverse_ribs():
        a, b, c, d = plan_bounds(rib)
        station = (c+d)*.5
        ink.append(line(*xy(a, station), *xy(b, station), '#f6bf70', .81))
    for name, title in [
        ('Pocket courtyard', 'Courtyard · Y 0'), ('Lower bow gangway', 'Bridge · Y -1'),
        ('Separate bow landing pad', 'Bow · Y -1'), ('Raised port lookout', 'Y +0.9'),
        ('Raised starboard garden', 'Y +0.75'), ('Aft hall entry stair spine', 'Hall ramp'),
    ]:
        obj = bpy.data.objects.get(name)
        if obj is None:
            continue
        a, b, c, d = plan_bounds(obj)
        color = '#a8e2c9'
        x, y = xy(a, c)
        ink.append(f'<rect x="{x}" y="{y}" width="{(b-a)*scale}" height="{(d-c)*scale}" '
                   f'fill="none" stroke="{color}" stroke-dasharray="5 3"/>')
        ink.append(label(x + 4, y + 14, title, color, 11))
    footprint_suffixes = ('masonry bearing course', 'load-bearing masonry', 'shaped terrace footing')
    for obj in model.all_objects:
        if not obj.name.endswith(footprint_suffixes):
            continue
        size = len(obj.data.vertices) // len({round(v.co.z, 4) for v in obj.data.vertices})
        vertices = [obj.matrix_world @ v.co for v in obj.data.vertices[:size]]
        outline = ' '.join(f'{a:.2f},{b:.2f}' for v in vertices for a,b in [xy(v.x, -v.y)])
        ink.append(f'<polygon points="{outline}" stroke="#bca9da" stroke-width="1.4" fill="none"/>')
    if bpy.data.objects.get('Continuous courtyard lawn'):
        for route in [
            [(0,23.707),(0,1.585),(0,-.30)], [(0,0),(-3.5,0),(-6.29,0)],
            [(0,0),(4.97,-.31),(7.23,-.725)],
        ]:
            for a,b in zip(route,route[1:]):
                ink.append(line(*xy(*a),*xy(*b),'#8ed1f0',.85,2.4))
    for name, title in [
        ('ENTRY_START', 'Approach'), ('LANDING_POINT', 'Landing'), ('PLAZA_CENTER', 'Court'),
        ('GREENHOUSE_ENTRY', 'Conservatory'), ('OBSERVATION_DECK', 'Lookout'),
        ('TELESCOPE', 'Telescope'), ('FOUNTAIN', 'Fountain'), ('BENCH_01', 'Bench L'),
        ('BENCH_02', 'Bench R'), ('EXIT', 'Exit'),
    ]:
        anchor = bpy.data.objects['ANCHOR_' + name].location
        x, y = xy(anchor.x, -anchor.y)
        ink += [f'<circle cx="{x}" cy="{y}" r="3" fill="#a8e2c9"/>', label(x + 5, y - 4, title, size=12)]
    for side in ('PORT', 'STARBOARD'):
        anchor = bpy.data.objects['EditPivot_WING_' + side].location
        x, y = xy(anchor.x, -anchor.y)
        ink += [f'<circle cx="{x}" cy="{y}" r="4" fill="#8ed1f0"/>', label(x + 6, y - 4, side, '#8ed1f0', 12)]
    diagram('plan', [label(25, 33, '1 m grid · GLB X → / Z ↓ · blue: paths · orange: ribs · violet: buildings', size=18)] + ink)


def plan_bounds(obj):
    corners = [obj.matrix_world @ Vector(bound) for bound in obj.bound_box]
    return min(v.x for v in corners), max(v.x for v in corners), -max(v.y for v in corners), -min(v.y for v in corners)


def transverse_ribs():
    return [obj for obj in structure.all_objects if obj.name.startswith('Transverse rib')]


def cut_along_center():
    for obj in model.all_objects:
        if obj.type != 'MESH':
            continue
        mesh = bmesh.new()
        mesh.from_mesh(obj.data)
        to_local = obj.matrix_world.inverted()
        bmesh.ops.bisect_plane(mesh, geom=list(mesh.verts) + list(mesh.edges) + list(mesh.faces),
                              dist=.00001, plane_co=to_local @ point(0, 0, 0),
                              plane_no=obj.matrix_world.to_3x3().transposed() @ Vector((1, 0, 0)),
                              clear_inner=True)
        mesh.to_mesh(obj.data)
        mesh.free()
        obj.data.update()


def section_diagram():
    cut_along_center()
    render('section', (-80, 3, 0), (0, 3, 0))
    scale = WIDTH / SPAN
    ink = [label(25, 33, 'Longitudinal cut at X = 0 · GLB Z → / Y ↑', size=18)]
    for y, title, color in [(0, 'Y 0 · courtyard', '#a8e2c9'), (.9, 'Y +0.90 · lookout (off section)', '#a8e2c9'),
                            (-1, 'Y −1.00 · bow', '#a8e2c9'),
                            (-9.84, 'Y −9.84 · core axis', '#f6bf70')]:
        py = HEIGHT / 2 - (y - 3) * scale
        ink += [line(100, py, WIDTH - 94, py, color, .64), label(24, py - 4, title, color, 12)]
    for _, _, a, b in map(plan_bounds, transverse_ribs()):
        z = (a+b)*.5
        px = WIDTH / 2 + z * scale
        ink += [line(px, 130, px, 730, '#f6bf70', .25), label(px + 4, 738, f'Z {z:+.1f}', '#f6bf70', 12)]
    ink += [label(108, 400, 'Aft hall and dome', '#fff', 13),
            label(278, 628, 'Aft shell → three ribs → hall', '#f6bf70', 13),
            label(584, 664, 'Main boiler → knees → forward ribs', '#f6bf70', 13)]
    diagram('section', ink)


def lawn_section():
    grass = bpy.data.objects['Continuous courtyard lawn']
    floor = bpy.data.objects['Pocket courtyard navigation']
    grass_y = max((grass.matrix_world @ v.co).z for v in grass.data.vertices)
    floor_y = max((floor.matrix_world @ v.co).z for v in floor.data.vertices)
    assert 0 <= grass_y - floor_y <= .05
    floors_only = ('Continuous courtyard lawn','Pocket courtyard','Bow incline','Aft hall entry stair')
    for obj in list(model.all_objects):
        obj.hide_render = not obj.name.startswith(floors_only)
    cut_along_center()
    render('lawn-section', (-42,.25,.7), (0,.25,.7), span=12.5)
    difference = round(1000*(grass_y-floor_y))
    ink = [label(25,33,'Courtyard · longitudinal cut at X = 0',size=18),
           label(25,58,f'Turf Y +{grass_y:.3f} m · navigation Y {floor_y:.3f} m · edge rise {difference} mm',size=15)]
    y = HEIGHT/2 + .25*(WIDTH/12.5)
    ink += [line(218,y,880,y,'#a8e2c9',.6)]
    diagram('lawn-section',ink)


def bottom_diagram():
    scale = WIDTH / BOTTOM_SPAN

    def xy(x, z):
        return WIDTH / 2 - x * scale, HEIGHT / 2 + (z - BOTTOM_Z) * scale

    ink = [label(25, 33, 'Underside · GLB X ← / Z ↓ · mounting points', size=18)]
    for name, object_names, b in [
        ('Keel spine', ('Tapered central hull casing', 'Continuous keel spine'), (9,-14)),
        ('Aft boiler hanger', ('Aft shell hanger',), (11,-8)),
        ('Main boiler knees', ('Main boiler suspension knee',), (12,10)),
        ('Auxiliary saddle', ('Port auxiliary suspension saddle',), (-12,6)),
        ('Outboard bearing beam', ('Port auxiliary split drive bearing beam',), (-12,16)),
        ('Fixed core ring', ('Core fixed mounting ring',), (12,3.6)),
    ]:
        obj = next((bpy.data.objects.get(key) for key in object_names if key in bpy.data.objects), None)
        if obj is None:
            continue
        l, r, a, d = plan_bounds(obj)
        u, v = xy((l+r)*.5, (a+d)*.5)
        x, y = xy(*b)
        ink += [line(u, v, x, y, '#f6bf70', .88),
                f'<circle cx="{u}" cy="{v}" r="3" fill="#f6bf70"/>', label(x + 3, y - 4, name, '#f6bf70', 12)]
    diagram('hull-bottom', ink)


def validate_meshes(parts):
    for obj in parts:
        assert not obj.data.validate(verbose=True), f'Invalid mesh: {obj.name}'
        mesh = bmesh.new()
        mesh.from_mesh(obj.data)
        try:
            assert all(edge.is_manifold for edge in mesh.edges), f'Open mesh: {obj.name}'
            assert all(face.calc_area() > 1e-7 for face in mesh.faces), f'Degenerate face: {obj.name}'
            assert mesh.calc_volume(signed=True) > 0, f'Inverted mesh: {obj.name}'
        finally:
            mesh.free()
        if obj.name.endswith('closed shell'):
            bounds = [obj.matrix_world @ v.co for v in obj.data.vertices]
            dims = [round(max(v[i] for v in bounds) - min(v[i] for v in bounds), 2) for i in (0, 1, 2)]
            print('SHELL_WIDTH_DEPTH_HEIGHT', obj.name, *dims)


def object_bvh(objects, transform=None):
    vertices, faces, owners = [], [], []
    for obj in objects:
        if obj.type != 'MESH':
            continue
        world = transform @ obj.matrix_world if transform is not None else obj.matrix_world
        offset = len(vertices)
        vertices.extend(world @ v.co for v in obj.data.vertices)
        obj.data.calc_loop_triangles()
        faces.extend(tuple(offset+i for i in tri.vertices) for tri in obj.data.loop_triangles)
        owners.extend([obj.name]*len(obj.data.loop_triangles))
    return BVHTree.FromPolygons(vertices,faces,all_triangles=True), owners


def validate_planting():
    names = ('TERRACE_TREES','TERRACE_PLANTING','CROWN_WATCH_BOILER','CROWN_SIGNALS')
    names += tuple(name for name in ('ATTACHED_TIMBER_HOUSES','TREE_ACCESS_STAIRS','PATCHED_HULL_SHEETING','TERRACE_OVERGROWTH')
                   if name in bpy.data.collections)
    pieces = [obj for name in names for obj in bpy.data.collections[name].objects]
    validate_meshes(pieces)
    obstacles, owners = object_bvh(pieces)
    crown_tree = [obj for obj in pieces if obj.name.startswith('Large crown wall cherry')]
    if crown_tree:
        tree_mesh, tree_owners = object_bvh(crown_tree)
        crown_shell = [obj for obj in bpy.data.collections['CROWN_WATCH_BOILER'].objects
                       if obj.name.startswith(('Continuous domed crown shell','Left crown eye','Right crown eye'))]
        crown_mesh, crown_owners = object_bvh(crown_shell)
        contacts = tree_mesh.overlap(crown_mesh)
        if contacts:
            a,b = contacts[0]
            raise AssertionError(f'{tree_owners[a]} intersects {crown_owners[b]}')
    samples = 0
    for node in model.children:
        for pivot in node.objects:
            if not pivot.name.startswith('EditPivot_'):
                continue
            name = pivot.name.removeprefix('EditPivot_')
            if name.startswith('WING_'):
                axis, angles = 'Y', (-.16,-.08,0,.08,.16)
            elif name.startswith(('ROTOR_','GEAR_')) or name == 'HIGH_WINDMILL':
                axis = 'X' if name.startswith('ROTOR_') else 'Y'
                angles = [i*math.tau/16 for i in range(16)]
            else:
                continue
            for angle in angles:
                delta = pivot.matrix_world @ Matrix.Rotation(angle,4,axis) @ pivot.matrix_world.inverted()
                moving, moving_owners = object_bvh(pivot.children,delta)
                contacts = obstacles.overlap(moving)
                if contacts:
                    a,b = contacts[0]
                    raise AssertionError(f'{name} at {angle:.3f}: {owners[a]} intersects {moving_owners[b]}')
                samples += 1
    print('ADDED_CLOSED_MESHES', len(pieces), 'MOTION_CLEARANCE_SAMPLES', samples)


camera = bpy.data.objects.new('Structure review', bpy.data.cameras.new('Structure review'))
review.objects.link(camera)
camera.data.lens = 46
scene.camera = camera
scene.render.engine = 'BLENDER_WORKBENCH'
scene.render.resolution_x = WIDTH
scene.render.resolution_y = HEIGHT
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.compression = 80
shading = scene.display.shading
shading.light = 'STUDIO'
shading.color_type = 'MATERIAL'
shading.single_color = (.62, .62, .62)
shading.show_shadows = True
shading.show_cavity = True
shading.cavity_type = 'BOTH'
shading.background_type = 'WORLD'
if scene.world is None:
    scene.world = bpy.data.worlds.new('Review background')
scene.world.color = (.075, .085, .10)

planting_mode = '--planting' in sys.argv
parts = [obj for obj in structure.all_objects if obj.get('art_world_space')]
validate_meshes(parts)
if parts:
    print('CLOSED_STRUCTURE_MESHES', len(parts))
if planting_mode:
    validate_planting()
shading.show_shadows = False
render('plan', (0, 80, PLAN_Z), (0, 0, PLAN_Z), span=PLAN_SPAN)
shading.show_shadows = True
plan_diagram()
if planting_mode:
    garden_eye, garden_target = (-33,34,38), (0,3.2,1)
    render('garden',garden_eye,garden_target,span=59)
    trees = bpy.data.collections['TERRACE_TREES']
    trees.hide_render = True
    render('garden-no-trees',garden_eye,garden_target,span=59)
    trees.hide_render = False
    cherry_comparison(trees)
    render('crown-furnace',(-5.8,12.65,.9),(-.15,11.25,-14.0),span=16.5)
    render('crown-wall-gap',(-10.6,20.5,-1.8),(-.15,10.1,-14.0),span=16.2)
    render('style-hero',(-27,1.0,56),(0,3.8,1),span=53)
    render('main-cherry',(17,10.3,-2.8),(7.0,6.9,-13.0),span=11.5)
    render('port-cherries',(-27,8.7,10),(-7.4,2.17,9.8),span=19.6)
    render('courtyard-planting',(-10,11,13),(0,0,0),span=13.6)
    render('conservatory-planting',(17,4.7,17),(8.6,1.9,7.1),span=9.8)
    render('bow-vines',(-13,3.04,31),(-5.8,.06,21.9),span=10.2)
    render('arch-wisteria',(-3.5,-5.4,27),(3.14,-4.45,16.7),span=8.5)
    render('planting-underside',(-42,-14,52),(0,.8,2.4),False)
    if 'TREE_ACCESS_STAIRS' in bpy.data.collections:
        render('crown-assembly',(-19,10.5,5),(-.9,8.6,-13.2),span=22)
        render('crown-tree',(.65,14.0,2.9),(2.43,11.0,-11.5),span=15.7)
        render('hull-sheeting',(-27,-6.7,24),(-2,-4.35,4),span=28)
        render('stair-right',(15,7,-5.7),(5.56,3.34,-12.27),span=8.0)
        render('stair-port',(-15,4.8,7.0),(-7.70,1.44,3.12),span=7.8)
        render('stair-bow',(-15,3.5,13.1),(-7.88,.04,16.16),span=8.1)
    if 'TERRACE_OVERGROWTH' in bpy.data.collections:
        render('overgrowth-hall',(-14,8.25,.35),(-.9,6.3,-10.81),span=16.5)
        render('overgrowth-port',(-20,5.8,15.3),(-6.8,1.55,7.24),span=17)
        render('overgrowth-bow',(-4.6,6.4,33.5),(-.5,1.05,20.4),span=16.9)
        render('overgrowth-starboard-exterior',(49,15,4),(3,3,1),span=53)
        render('overgrowth-port-exterior',(-49,11,2),(-3,3,1),span=53)
        render('overgrowth-stern-exterior',(11,13,-48),(0,4.6,-12),span=35)
        render('roof-overgrowth-port',(-26,20,5),(-6.6,5.6,-8.9),span=18.8)
        render('roof-overgrowth-bow',(15.9,15.3,30.1),(1,3.4,17.2),span=23.7)
    lawn_section()
elif '--diagrams-only' not in sys.argv:
    target = (0, 2.7, 1)
    render('low-front', (-42, -16, 52), (0, .7, 1.8), False)
    for name, eye in [('front', (0, 2.7, 80)), ('rear', (0, 2.7, -78)),
                      ('port', (-80, 2.7, 1)), ('starboard', (80, 2.7, 1)),
                      ('oblique', (-52, 48, 52))]:
        render(name, eye, target)
    render('underside', (0, -77, PLAN_Z), (0, 0, PLAN_Z), span=PLAN_SPAN)
    structural_objects = set(structure.all_objects)
    outside_structure = [obj for obj in model.all_objects if obj not in structural_objects]
    for obj in outside_structure:
        obj.hide_render = True
    for name, eye in [('hull-side', (-72, -4.6, 1)), ('hull-low-front', (-35, -18, 43))]:
        render(name, eye, (0, -4.6, 1), span=46)
    render('hull-bottom', (0, -72, BOTTOM_Z), (0, 0, BOTTOM_Z), span=BOTTOM_SPAN)
    if any(obj.get('art_world_space') for obj in structural_objects):
        bottom_diagram()
    for obj in outside_structure:
        obj.hide_render = False
    render('interfaces', (28, -15, 33), (4, -2.4, 5.8), span=27)
if not planting_mode:
    section_diagram()

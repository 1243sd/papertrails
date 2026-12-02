"""Build the editable first-pass silhouette of the summer crystal wedding castle."""

import argparse
import json
import math
from pathlib import Path
import sys
from types import SimpleNamespace

import bmesh
import bpy
import numpy as np
from mathutils import Vector


HERE = Path(__file__).resolve().parent
PLINTH_LIFT = 3.78
parser = argparse.ArgumentParser()
parser.add_argument('review', type=Path)
parser.add_argument('--qa-scripts', type=Path, required=True)
parser.add_argument('--compare-to', type=Path)
parser.add_argument('--architecture', action='store_true')
parser.add_argument('--crystal', action='store_true')
parser.add_argument('--wedding', action='store_true')
parser.add_argument('--skip-render', action='store_true')
parser.add_argument('--wedding-views', nargs='+', choices=('overview', 'from-shore', 'entrance', 'garden-detail',
                                                          'island-detail', 'open-crystal-wings', 'stair-lawns',
                                                          'plaza-plan', 'crystal-aisle'))
args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
args.crystal |= args.wedding
args.architecture |= args.crystal
args.review.mkdir(parents=True, exist_ok=True)
sys.path.insert(0, str(args.qa_scripts))
import qa_check

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.unit_settings.scale_length = 1


def collection(name, parent):
    result = bpy.data.collections.new(name)
    parent.children.link(result)
    return result


castle = collection('CRYSTAL_CASTLE', scene.collection)
foundation, hall, tower, wings_l, wings_r, towers, roofs, portal = (
    collection(name, castle) for name in ('FOUNDATION', 'MAIN_BUILDING', 'CENTRAL_TOWER', 'LEFT_WING',
                                          'RIGHT_WING', 'SECONDARY_TOWERS', 'ROOFS', 'ENTRY_BLOCKOUT')
)
approach = collection('LAKE_APPROACH', castle)
studio = collection('REVIEW_STUDIO', scene.collection)
gray = bpy.data.materials.new('Neutral gray blockout')
gray.diffuse_color = (.42, .42, .42, 1)
gray.use_nodes = True
surface = next(node for node in gray.node_tree.nodes if node.type == 'BSDF_PRINCIPLED')
surface.inputs['Base Color'].default_value = gray.diffuse_color
surface.inputs['Roughness'].default_value = .68


def object_mesh(group, name, vertices, faces):
    # Broaden the wings beyond the nave, and give the inhabited lower levels more headroom than the spire tips.
    lift = 0 if group in (foundation, approach) or group.get('lake_level') else PLINTH_LIFT * 1.34
    vertices = [(1.30 * x + math.copysign(.125 * max(0, abs(x) - 9), x),
                 1.15 * y, 1.18 * z + .16 * min(z, 16) + lift) for x, y, z in vertices]
    center = sum((Vector(p) for p in vertices), Vector()) / len(vertices)
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([Vector(p) - center for p in vertices], [], faces)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(gray)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = center
    group.objects.link(obj)
    return obj


def shell(group, name, rings, tip=None):
    """Closed loft with equally sized cross sections and an optional single apex."""
    n = len(rings[0])
    vertices = [point for ring in rings for point in ring]
    faces = [tuple(reversed(range(n)))]
    for i in range(1, len(rings)):
        a, b = (i - 1) * n, i * n
        for j in range(n):
            k = (j + 1) % n
            faces.append((a + j, a + k, b + k, b + j))
    last = len(vertices) - n
    if tip is None:
        faces.append(tuple(range(last, last + n)))
    else:
        faces.extend((last + j, last + (j + 1) % n, len(vertices)) for j in range(n))
        vertices.append(tip)
    return object_mesh(group, name, vertices, faces)


def box(group, name, x, y, w, d, base, top):
    outline = [(x - w / 2, y - d / 2), (x + w / 2, y - d / 2),
               (x + w / 2, y + d / 2), (x - w / 2, y + d / 2)]
    return shell(group, name, [[(u, v, z) for u, v in outline] for z in (base, top)])


def loft(group, name, x, y, levels, tip=None, sides=8, rotation=math.pi / 8, squash=1):
    angles = [rotation + math.tau * i / sides for i in range(sides)]
    rings = [[(x + r * math.cos(a), y + r * math.sin(a) * squash, z) for a in angles] for z, r in levels]
    return shell(group, name, rings, (x, y, tip) if tip is not None else None)


spire_specs = []


def spire(group, name, x, y, levels, tip, sides=8, rotation=math.pi / 8):
    obj = loft(group, name, x, y, levels, tip, sides, rotation)
    if args.crystal:
        spire_specs.append(SimpleNamespace(obj=obj, x=x, y=y, levels=levels, tip=tip, sides=sides, angle=rotation))


def rounded_outline(outline):
    points = [Vector(p) for p in outline]
    rounded = []
    for i, point in enumerate(points):
        start = point.lerp(points[i - 1], .23)
        end = point.lerp(points[(i + 1) % len(points)], .23)
        for t in (0, .25, .5, .75, 1):
            rounded.append(start.lerp(point, t).lerp(point.lerp(end, t), t))
    return rounded


footprint = rounded_outline([(0, -19.5), (9, -19.2), (16.4, -15.0), (23.0, -15.8), (30.2, -10.5),
                             (32.18, -3.9), (32.18, 3.6), (30.3, 10.3), (23.0, 15.7), (16.5, 15.0),
                             (8, 19.1), (0, 20.13), (-8, 19.1), (-16.5, 15.0), (-23.0, 15.7),
                             (-30.3, 10.3), (-32.18, 3.6), (-32.18, -3.9), (-30.2, -10.5),
                             (-23.0, -15.8), (-16.4, -15.0), (-9, -19.2)])
for name, levels in (
    ('01 lower shoreline plinth', [(0, .989), (.17, 1), (.42, 1), (.53, .989)]),
    ('02 tall retaining plinth', [(.46, .977), (.69, .994), (3.24, .994), (3.36, .986)]),
    ('03 stepped upper terrace', [(3.27, .974), (3.41, .981), (3.83, .981), (3.94, .972)]),
    ('04 upper castle platform', [(3.85, .962), (4.02, .973), (4.91, .973), (1.24 + PLINTH_LIFT, .963)]),
):
    shell(foundation, name, [[(x * scale, y * scale, z) for x, y in footprint] for z, scale in levels])

stair_start = -33.84
stair_run, halfway_landing = .435, 1.38
lower_landing_height, upper_landing_height = .132, 1.224 + PLINTH_LIFT
flights = (9, 10, 9)
rise = (upper_landing_height - lower_landing_height) / sum(flights)
y, z = stair_start, lower_landing_height
steps = [(y, .05)]
stair_rail_profile = [(y + .16, z + rise * .5)]
for index, count in enumerate(flights):
    for _ in range(count):
        z += rise
        steps += [(y, z), (y + stair_run, z)]
        y += stair_run
    stair_rail_profile.append((y, z))
    if index < len(flights) - 1:
        y += halfway_landing
        steps.append((y, z))
        stair_rail_profile.append((y, z))
steps += [(-16.85, upper_landing_height), (-16.85, .05)]
stair_rail_profile.append((y + .10, upper_landing_height))


def stair_edge(y):
    return 8.86 - .125 * (y - stair_start)


def stair_height(y):
    return max((z for position, z in steps if position <= y), default=lower_landing_height)


shell(foundation, '05 three flights of entrance stairs',
      [[(side * stair_edge(y), y, z) for y, z in steps] for side in (-1, 1)])


def gable(group, name, x, y0, y1, w, z, spring, ridge):
    section = [(-w / 2, z), (w / 2, z), (w / 2, spring), (0, ridge), (-w / 2, spring)]
    return shell(group, name, [[(x + u, y, h) for u, h in section] for y in (y0, y1)])


def pointed_outline(width, origin, spring, tip):
    shift = width * .66
    radius = width + shift
    end = math.acos(shift / radius)
    curve = [(radius * math.cos(t) - shift, spring + (tip - spring) * math.sin(t) / math.sin(end))
             for t in (end * i / 9 for i in range(9))]
    return [(width, origin), *curve, (0, tip), *((-x, z) for x, z in reversed(curve)), (-width, origin)]


def gateway(name, x, y0, y1, inner, outer, peaked=False):
    inner_edge, outer_edge = pointed_outline(*inner), pointed_outline(*outer)
    if peaked:
        width, _, spring, peak = outer
        outer_edge[1:-1] = [(u, spring + (peak - spring) * max(0, 1 - abs(u) / width) ** 1.07)
                            for u, _ in outer_edge[1:-1]]
    n = len(inner_edge)
    vertices = [(x + u, y, z) for y in (y0, y1) for edge in (inner_edge, outer_edge) for u, z in edge]
    faces = []
    for i in range(n - 1):
        j = i + 1
        faces.extend(((i, j, n + j, n + i), (2 * n + i, 3 * n + i, 3 * n + j, 2 * n + j),
                      (i, 2 * n + i, 2 * n + j, j), (n + i, n + j, 3 * n + j, 3 * n + i)))
    for end in (0, n - 1):
        faces.append((end, n + end, 3 * n + end, 2 * n + end))
    return object_mesh(portal, name, vertices, faces)


gateway('Main entrance volume', 0, -18.58, -13.23, (4.55, 1.23, 8.08, 13.82), (7.13, 1.12, 11.55, 19.4), peaked=True)
gateway('Rear chapel entrance volume', 0, 10.45, 15.20, (2.72, 1.23, 5.32, 9.27), (4.70, 1.14, 9.00, 13.42))
box(hall, 'Rear nave upper wall', 0, 11.61, 11.2, 1.30, 9.39, 13.03)
for side, group in ((-1, wings_l), (1, wings_r)):
    tag = 'West' if side == -1 else 'East'
    box(hall, tag + ' nave wall', side * 5.94, -.67, 2.50, 26.2, 1.15, 13.36)
    box(hall, tag + ' transept mass', side * 7.58, 2.08, 4.7, 12.4, 1.14, 12.45)
    box(group, tag + ' upper gallery mass', side * 12.98, .03, 11.65, 18.52, 1.13, 10.50)
    box(group, tag + ' lower wing mass', side * 21.57, .10, 11.84, 12.55, 1.14, 7.31)
    loft(group, tag + ' outer pavilion', side * 26.43, 0, [(1.11, 3.94), (6.7, 3.94), (8.4, 2.8)],
         tip=9.9, sides=8, squash=1.56)
    gable(roofs, tag + ' upper gallery roof', side * 13.06, -9.59, 9.64, 11.70, 10.34, 10.97, 13.13)
    gable(roofs, tag + ' lower gallery roof', side * 22.3, -6.40, 6.53, 11.55, 7.14, 7.65, 9.42)
    # Leave the gallery bay volumes legible from the front and rear in the clay pass.
    for direction in (-1, 1):
        y = direction * 8.54
        label = 'forecourt' if direction == -1 else 'garden'
        box(group, f'{tag} {label} gallery slab', side * 19.86, y, 14.30, 4.61, 6.77, 7.42)
        if not args.architecture:
            for i, x in enumerate((13.18, 17.54, 22.28, 26.22), 1):
                box(group, f'{tag} {label} pier mass {i:02}', side * x, direction * 9.94, 1.26, 1.45,
                    1.10 + i * .006, 6.91)

gable(roofs, 'Nave pitched roof', 0, -15.6, 13.14, 15.05, 12.84, 13.64, 19.45)
gable(roofs, 'Rear chapel roof', 0, 10.55, 15.45, 9.7, 9.18, 9.80, 13.75)
loft(tower, 'Central crossing drum', 0, .14, [(12.70, 5.91), (15.77, 5.91), (16.26, 6.09),
                                           (17.02, 5.83), (19.07, 4.78), (20.10, 4.12)], sides=12)
spire(tower, 'Central spire', 0, .14, [(19.82, 4.25), (23.12, 4.1), (26.5, 3.53), (30, 3.38),
                                    (33.64, 2.76), (37.80, 2.10), (41.26, 1.23), (44.7, .66)], tip=48)
for side in (-1, 1):
    tag = 'West' if side == -1 else 'East'
    for i, (x, y, tip, r) in enumerate(((2.72, -2.2, 36.3, 1.58), (2.83, 2.24, 37.7, 1.53),
                                        (3.94, .0, 32.75, 1.44)), 1):
        spire(tower, f'{tag} spire shoulder {i}', x * side, y,
             [(17.10 + i * .018, r), (23.2, r * .98), (26.39, r * .83), (tip - 3.35, r * .31)], tip=tip,
             sides=6, rotation=.18)


def secondary(name, x, y, top, r, phase):
    spring = top * .59
    spire(towers, name, x, y, [(1.065 + phase * .008, r * 1.049), (2.52, r), (spring - 1.72, r * .86),
                              (spring - .95, r * .945), (spring, r * .88),
                              (spring + (top - spring) * .45, r * .61), (top - 2.5, r * .25)], tip=top)


for side in (-1, 1):
    tag = 'West' if side == -1 else 'East'
    for i, (label, x, y, height, radius) in enumerate((
        ('high flank', 7.17, 1.56, 34.0, 2.50), ('nave front', 6.25, -11.80, 25.35, 1.65),
        ('front shoulder', 10.85, -8.23, 28.65, 2.10), ('rear shoulder', 10.6, 8.1, 30.85, 2.17),
        ('mid gallery', 15.45, -2.16, 22.5, 1.65), ('rear gallery', 17.05, 6.86, 23.85, 1.66),
        ('wing forecourt', 20.31, -9.47, 18.15, 1.72), ('wing garden', 21.98, 8.15, 18.8, 1.72),
        ('outer forecourt', 28.11, -7.63, 16.15, 1.93), ('outer garden', 27.22, 6.12, 14.45, 1.75),
        ('rear chapel', 4.35, 13.11, 20.45, 1.58), ('wing joint', 24.52, -2.24, 12.3, 1.23),
    ), 1):
        secondary(f'{tag} {label} tower', x * side, y, height, radius, i)

approach_shift = stair_start - (-23.9)
if not args.wedding:
    box(approach, 'Castle shore stair landing', 0, -25.749 + approach_shift, 17.95, 4.88, .004, lower_landing_height)
shoreline = rounded_outline([(-16.3, -96.5), (16.3, -96.5), (15.2, -88.3), (9.1, -83.45),
                             (5.6, -81.7), (-5.6, -81.7), (-9.1, -83.45), (-15.2, -88.3)])
shell(approach, 'Opposite shore arrival terrace', [[(x, y + approach_shift, z) for x, y in shoreline] for z in (.008, .149)])

bridge_shore, bridge_castle = -82.6 + approach_shift, -27.83 + approach_shift
if args.wedding:
    bridge_castle = -44.48


def bridge_y(t):
    return bridge_shore + t * (bridge_castle - bridge_shore)


def bridge_deck(t):
    return .155 + 4.62 * math.sin(math.pi * t) ** 1.72


stations = [i / 88 for i in range(89)]
invert = [(0, .002)]
for middle, half_span, spring, crown in ((.187, .073, .20, 1.01), (.50, .208, .48, 3.78), (.813, .073, .20, 1.01)):
    invert.append((middle - half_span, .002))
    for i in range(25):
        a = math.pi * i / 24
        invert.append((middle - half_span * math.cos(a), spring + (crown - spring) * math.sin(a)))
    invert.append((middle + half_span, .002))
invert.append((1, .002))
if any(z >= bridge_deck(t) - .30 for t, z in invert if z > .002):
    raise ValueError('Bridge vault openings must leave a continuous deck above them')

bridge_profile = [(t, bridge_deck(t)) for t in stations] + list(reversed(invert))
shell(approach, 'Bridge deck and three open vaults', [[(x, bridge_y(t), z) for t, z in bridge_profile]
                                                   for x in (-4.88, 4.88)])
parapet = [(t, bridge_deck(t) - .045) for t in stations]
parapet += [(t, bridge_deck(t) + .73) for t in reversed(stations)]
for side, label in ((-1, 'West'), (1, 'East')):
    shell(approach, label + ' bridge parapet', [[(side * x, bridge_y(t), z) for t, z in parapet]
                                              for x in (4.51, 4.93)])


window_specs = []
bpy.context.view_layer.update()
if args.architecture:
    sys.path.insert(0, str(HERE))
    from architecture import build_architecture

    build_architecture(SimpleNamespace(castle=castle, approach=approach, collection=collection,
                        mesh=object_mesh, shell=shell, box=box, loft=loft, pointed=pointed_outline,
                        footprint=footprint, bridge_y=bridge_y, bridge_deck=bridge_deck, stations=stations,
                        window_specs=window_specs))
    if args.crystal:
        from crystal import build_crystals

        build_crystals(SimpleNamespace(castle=castle, collection=collection, mesh=object_mesh, shell=shell,
                       loft=loft, spires=spire_specs, windows=window_specs,
                       world_height=lambda z: 1.18 * z + .16 * min(z, 16) + PLINTH_LIFT * 1.34))
    if args.wedding:
        from wedding import build_wedding_gardens

        wedding = build_wedding_gardens(SimpleNamespace(castle=castle, approach=approach, collection=collection,
                  mesh=object_mesh, shell=shell, loft=loft, box=box, pointed=pointed_outline,
                  rounded_outline=rounded_outline, bridge_y=bridge_y, bridge_deck=bridge_deck,
                  stair_start=stair_start, stair_edge=stair_edge, stair_height=stair_height,
                  stair_rail_profile=stair_rail_profile))
    bpy.context.view_layer.update()

meshes = [obj for obj in castle.all_objects if obj.type == 'MESH']
castle_meshes = [obj for obj in meshes if approach not in obj.users_collection[:]]
plant_meshes = set(wedding.plants.objects) if args.wedding else set()
island_meshes = set(wedding.islands.objects) if args.wedding else set()
report = qa_check.run(objects=[obj.name for obj in meshes if obj not in plant_meshes], profile='game', uv=False)
if island_meshes:
    # Check every shoreline as well as its contacts with the adjoining terrace.
    report['natural_islands'] = []
    for terrain in sorted(island_meshes, key=lambda obj: obj.name):
        result = qa_check.run(objects=[terrain.name], profile='game', uv=False)
        report['natural_islands'].append({'name': terrain.name, 'pass': result['pass'], 'warnings': result['warnings']})
        report['errors'].extend(result['errors'])
        report['pass'] &= result['pass']
triangle_count = sum(item['tris'] for item in report['objects'].values())
report['mesh_count'] = len(meshes)
report['triangle_count'] = triangle_count
points = [obj.matrix_world @ Vector(co) for obj in castle_meshes for co in obj.bound_box]
approach_points = [obj.matrix_world @ Vector(co) for obj in meshes for co in obj.bound_box]
report['bounds_m'] = [round(max(p[i] for p in points) - min(p[i] for p in points), 3) for i in range(3)]
report['bridge_span_m'] = round((bridge_castle - bridge_shore) * 1.15, 3)
report['plinth_height_m'] = round((1.24 + PLINTH_LIFT) * 1.34, 3)
report['stairs'] = list(flights)
stage = 'wedding' if args.wedding else 'crystal' if args.crystal else 'architecture' if args.architecture else 'blockout'
if args.wedding:
    report['plant_batches'] = len(plant_meshes)
    report['plant_triangles'] = sum(sum(len(p.vertices) - 2 for p in obj.data.polygons) for obj in plant_meshes)
    report['lighting_fixtures'] = len(wedding.lamps)
(args.review / f'{stage}-qa.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
print(f"{stage}: {len(meshes)} meshes, {triangle_count} triangles, {report['bounds_m']} m, "
      f"{len(report['errors'])} errors, {len(report['warnings'])} notes", flush=True)
if not report['pass']:
    raise RuntimeError('\n'.join(report['errors']))


def studio_object(name, data, location):
    obj = bpy.data.objects.new(name, data)
    obj.location = location
    studio.objects.link(obj)
    return obj


def aim(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat('-Z', 'Y').to_euler()


scene.render.engine = 'CYCLES'
scene.cycles.samples = 30 if args.crystal else 10
scene.cycles.use_denoising = True
scene.render.resolution_x, scene.render.resolution_y = width, height = (1020, 780) if args.crystal else (900, 690)
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.film_transparent = True
scene.view_settings.view_transform = 'AgX'
scene.world = bpy.data.worlds.new('Neutral studio ambient')
scene.world.use_nodes = True
background = next(node for node in scene.world.node_tree.nodes if node.type == 'BACKGROUND')
background.inputs['Color'].default_value = (.52, .52, .52, 1)
background.inputs['Strength'].default_value = .38
lights = (
    ('Large neutral key', (-39, -63, 83), 85000, 78), ('Soft fill', (53, -16, 52), 24500, 54),
    ('Roof separation', (16, 58, 80), 72000, 66),
)
for i, (name, location, energy, size) in enumerate(lights):
    data = bpy.data.lights.new(name, 'AREA')
    data.energy, data.shape, data.size = energy, 'DISK', size
    if args.crystal:
        data.color = ((1, .85, .71), (.51, .67, 1), (1, .74, .60))[i]
        data.energy, data.size = ((66500, 36), (27400, 46), (81400, 32))[i]
    aim(studio_object(name, data, location), (0, 0, 16))

if args.crystal:
    scene.cycles.max_bounces = 14
    scene.cycles.transmission_bounces = 10
    scene.cycles.sample_clamp_indirect = 8
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = .034
    sky = scene.world.node_tree.nodes.new('ShaderNodeTexSky')
    sky.sky_type = 'MULTIPLE_SCATTERING'
    sky.sun_elevation, sky.sun_rotation = math.radians(17), math.radians(213)
    sky.sun_disc = False
    scene.world.node_tree.links.new(sky.outputs['Color'], background.inputs['Color'])
    background.inputs['Strength'].default_value = .131
    daybreak = bpy.data.lights.new('Low amber preview sun', 'SUN')
    daybreak.color, daybreak.energy, daybreak.angle = (1, .72, .50), 1.40, math.radians(5)
    aim(studio_object('Low amber preview sun', daybreak, (-72, -41, 34)), (0, 0, 13))
    for i, (y, energy) in enumerate(((-12, 2280), (-1, 1620), (10, 1460)), 1):
        warm = bpy.data.lights.new(f'Nave preview bounce {i}', 'POINT')
        warm.color, warm.energy, warm.shadow_soft_size = (1, .68, .46), energy, 2.4
        studio_object(warm.name, warm, (0, y, 11.5))

if args.wedding:
    for i, (x, y, z) in enumerate(wedding.lights, 1):
        light = bpy.data.lights.new(f'Garden lantern glow {i}', 'POINT')
        light.color, light.energy, light.shadow_soft_size = (1, .63, .34), 270, .38
        studio_object(light.name, light, (x, y, z))
    backdrop = collection('REVIEW_BACKGROUND_SUMMER_RIDGES', studio)
    models = HERE.parents[2] / 'public' / 'models' / 'summer'
    for name in ('summer-mountain-range.glb', 'summer-golden-snow-peak.glb'):
        current = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=str(models / name))
        for obj in set(bpy.data.objects) - current:
            for owner in list(obj.users_collection):
                owner.objects.unlink(obj)
            backdrop.objects.link(obj)
            if obj.parent is None:
                obj.location.y += 22


def camera(name, direction, frame_points):
    data = bpy.data.cameras.new(name)
    data.type = 'ORTHO'
    data.clip_end = 2800
    obj = studio_object(name, data, Vector(direction).normalized() * 135)
    aim(obj, (0, 0, 0))
    right, up = (obj.rotation_euler.to_matrix() @ Vector(v) for v in ((1, 0, 0), (0, 1, 0)))
    xs, ys = [v.dot(right) for v in frame_points], [v.dot(up) for v in frame_points]
    offset = right * ((max(xs) + min(xs)) / 2) + up * ((max(ys) + min(ys)) / 2)
    obj.location += offset
    data.ortho_scale = 1.14 * max(max(xs) - min(xs), (max(ys) - min(ys)) * width / height)
    return obj


def perspective(name, focal_length, location, target):
    data = bpy.data.cameras.new(name)
    data.lens, data.clip_end = focal_length, 550
    view = studio_object(name, data, location)
    aim(view, target)
    return view


views = {name: camera(name, direction, points) for name, direction in (
    ('front', (0, -1, 0)), ('three-quarter', (1, -1, .48)), ('right', (1, 0, 0)),
    ('back', (0, 1, 0)), ('left', (-1, 0, 0)), ('top', (0, 0, 1)),
)}
arrival = perspective('Low approach', 37, (18, -116, 6.8), (0, -.5, 28))
bridge_overview = camera('Castle and bridge overview', (1, -1.18, .66), approach_points)
bridge_side = camera('Bridge arches side view', (1, -.23, .16), approach_points)
if args.wedding:
    shore_view = perspective('Opposite shore approach', 34, (5, -168, 8.9), (0, -21.5, 24.5))
    shore_view.data.clip_end = 1100
else:
    shore_view = perspective('Opposite shore approach', 38, (19, -146, 8.3), (0, -30, 23.7))
detail_views = {}
if args.architecture:
    for name, lens, position, target in (
        ('portal', 39, (11, -52, 19.6), (0, -22, 19.55)),
        ('arcade', 61, (55, -41, 20), (26.7, -10, 13.4)),
        ('buttresses', 60, (-43, 46, 25), (-14, 13.7, 16.1)),
        ('roof', 55, (35, -42, 52), (0, -.9, 36)),
    ):
        detail_views[name] = perspective(name.title() + ' detail', lens, position, target)
    wedding_detail = perspective('Wedding ring relief detail', 75, (2, -39, 28.8), (0, -21.7, 27.55))
if args.wedding:
    garden_views = (
        ('wedding-entrance', perspective('Wedding gardens from the bridge', 32, (6.4, -65, 13.2), (0, -17.1, 15.3))),
        ('wedding-garden-detail', perspective('Flower terrace and wedding arbour', 48, (33, -44, 14.6), (21.0, -17.9, 8.45))),
        ('wedding-island-detail', perspective('Flowering lake island detail', 48, (79, -39, 11.8), (61.1, -11.45, 3.75))),
        ('wedding-open-crystal-wings', perspective('Open crystal gallery and distant view', 49, (60, -57, 9.7), (53.4, -12.0, 9.1))),
        ('wedding-stair-lawns', perspective('Flowering lawns along the staircase', 31, (11.9, -64, 17.2), (0, -30.7, 8.35))),
        ('wedding-plaza-plan', camera('Lakefront plaza plan', (0, -.16, 1), points)),
        ('wedding-crystal-aisle', perspective('Crystal aisle between the lawns', 35, (4.6, -64.5, 12.2), (0, -42.3, 2.6))),
    )
    for _, view in garden_views:
        view.data.clip_end = 1100
water_mesh = bpy.data.meshes.new('Review lake surface')
water_mesh.from_pydata([(-1400, -1400, .016), (1400, -1400, .016), (1400, 1400, .016), (-1400, 1400, .016)], [], [(0, 1, 2, 3)])
water_material = bpy.data.materials.new('Neutral review lake')
water_material.use_nodes = True
water_surface = next(node for node in water_material.node_tree.nodes if node.type == 'BSDF_PRINCIPLED')
water_surface.inputs['Base Color'].default_value = (.105, .105, .105, 1)
water_surface.inputs['Roughness'].default_value = .245
if args.crystal:
    water_surface.inputs['Base Color'].default_value = (.029, .064, .122, 1)
    water_surface.inputs['Roughness'].default_value = .175
    water_surface.inputs['IOR'].default_value = 1.333
water_mesh.materials.append(water_material)
lake_review = studio_object('Review lake surface', water_mesh, (0, 0, 0))
scene.camera = bridge_overview
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type == 'VIEW_3D':
            space = area.spaces.active
            space.region_3d.view_perspective = 'CAMERA'
            space.overlay.show_extras = False
            if args.wedding:
                space.shading.color_type = 'MATERIAL'
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(HERE / f'summer-crystal-castle-{stage}.blend'), compress=True)
if args.skip_render:
    sys.exit(0)


def save_image(name, pixels):
    h, w = pixels.shape[:2]
    img = bpy.data.images.new(name, width=w, height=h, alpha=True)
    img.pixels.foreach_set(pixels.ravel())
    img.filepath_raw = str(args.review / (name + '.png'))
    img.file_format = 'PNG'
    img.save()
    bpy.data.images.remove(img)


def render_frame(name, view):
    scene.camera = view
    scene.render.filepath = str(args.review / (name + '-alpha.png'))
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(scene.render.filepath, check_existing=False)
    pixels = np.empty(width * height * 4, dtype=np.float32)
    img.pixels.foreach_get(pixels)
    bpy.data.images.remove(img)
    rgba = pixels.reshape(height, width, 4)
    fill = (np.linspace((.36, .24, .25), (.062, .107, .230), height, dtype=np.float32).reshape(height, 1, 3)
            if args.crystal else np.linspace(.042, .080, height, dtype=np.float32).reshape(height, 1, 1))
    rgba[:, :, :3] = rgba[:, :, :3] * rgba[:, :, 3:] + fill * (1 - rgba[:, :, 3:])
    rgba[:, :, 3] = 1
    save_image(name, rgba)
    return rgba


def save_sheet(name, frames, columns):
    cell_h, cell_w = height // 2, width // 2
    rows = len(frames) // columns
    gap = 10
    sheet = np.ones((cell_h * rows + gap * (rows - 1), cell_w * columns + gap * (columns - 1), 4), dtype=np.float32)
    sheet[:, :, :3] = .023
    for i, frame in enumerate(frames):
        x = i % columns * (cell_w + gap)
        y = (rows - 1 - i // columns) * (cell_h + gap)
        sheet[y:y + cell_h, x:x + cell_w, :] = frame[::2, ::2]
    save_image(name, sheet)


if args.wedding:
    for name, view in (('wedding-overview', bridge_overview), ('wedding-from-shore', shore_view), *garden_views):
        if args.wedding_views is None or name.removeprefix('wedding-') in args.wedding_views:
            render_frame('crystal-castle-' + name, view)
    sys.exit(0)

if args.crystal:
    render_frame('crystal-castle-material-overview', bridge_overview)
    render_frame('crystal-castle-material-from-shore', shore_view)
    approach.hide_render = True
    lake_review.hide_render = True
    front_frame = render_frame('crystal-castle-material-front', views['front'])
    samples = [render_frame('crystal-castle-material-crown', detail_views['roof']),
               render_frame('crystal-castle-material-windows', detail_views['arcade']),
               render_frame('crystal-castle-material-diamond', wedding_detail)]
    save_sheet('crystal-castle-material-details', [front_frame, *samples], 2)
    sys.exit(0)

approach.hide_render = True
lake_review.hide_render = True
frames = {label: render_frame('crystal-castle-' + label, view) for label, view in views.items()}
save_sheet('crystal-castle-six-views', list(frames.values()), 3)
arrival_frame = render_frame('crystal-castle-low-approach', arrival)
if detail_views:
    detail_frames = [render_frame('crystal-castle-detail-' + name, view) for name, view in detail_views.items()]
    save_sheet('crystal-castle-architecture-details', detail_frames, 2)
    render_frame('crystal-castle-detail-wedding-rings', wedding_detail)

if args.compare_to:
    with bpy.data.libraries.load(str(args.compare_to), link=False) as (available, loaded):
        if 'CRYSTAL_CASTLE' not in available.collections:
            raise ValueError('Comparison scene must include the CRYSTAL_CASTLE collection')
        loaded.collections = ['CRYSTAL_CASTLE']
    scene.collection.children.link(loaded.collections[0])
    castle.hide_render = True
    old_front = render_frame('crystal-castle-previous-front', views['front'])
    old_arrival = render_frame('crystal-castle-previous-low-approach', arrival)
    save_sheet('crystal-castle-size-comparison', [old_front, frames['front'], old_arrival, arrival_frame], 2)
    loaded.collections[0].hide_render = True

castle.hide_render = False
approach.hide_render = False
lake_review.hide_render = False
bridge_frames = [render_frame('crystal-castle-bridge-overview', bridge_overview),
                 render_frame('crystal-castle-bridge-side', bridge_side),
                 render_frame('crystal-castle-from-shore', shore_view)]
save_sheet('crystal-castle-lake-approach', bridge_frames, 3)

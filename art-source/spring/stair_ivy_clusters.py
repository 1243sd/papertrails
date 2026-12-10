"""Place the existing ivy meshes on connected shoots along the stair handrail."""

from itertools import combinations
from math import cos, pi, radians, sin, tau
from random import Random

import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

from add_castle_moss import clay
from generate_ivy_leaves import leaf_frame
from refine_castle_vines import make_primary, mesh_tree
from wrap_castle_hull_vines import beam_surface


UP = Vector((0, 0, 1))
MODULE = 'STERN_STAIR_IVY'
CURTAIN = 'STERN_STAIR_IVY_CURTAIN'
SAMPLES = ((10.1, 'SMALL', False), (13.5, 'MEDIUM', False), (17.6, 'LARGE', True))
UPPER_LAYOUT = (
    (1.2, 'SMALL', False), (3.0, 'MEDIUM', False), (5.35, 'LARGE', True), (7.0, 'SMALL', False),
    (9.2, 'MEDIUM', False), (11.6, 'LARGE', True), (13.45, 'MEDIUM', False), (15.55, 'LARGE', False),
    (18.9, 'SMALL', False), (21.1, 'MEDIUM', True), (23.45, 'LARGE', False), (25.9, 'MEDIUM', False),
    (28.1, 'LARGE', True), (30.2, 'MEDIUM', False), (32.25, 'SMALL', False), (34.65, 'MEDIUM', True),
    (37.15, 'LARGE', False), (39.3, 'SMALL', False), (41.4, 'MEDIUM', False), (43.55, 'LARGE', True),
    (45.6, 'MEDIUM', False), (47.0, 'SMALL', False),
)
LOWER_LAYOUT = (
    (1.7, 'MEDIUM', False), (4.2, 'LARGE', True), (6.8, 'MEDIUM', True), (9.6, 'SMALL', False),
    (12.0, 'LARGE', False), (14.45, 'MEDIUM', True), (16.3, 'SMALL', False), (19.2, 'LARGE', True),
    (22.0, 'MEDIUM', False), (24.45, 'LARGE', True), (26.9, 'SMALL', False), (29.3, 'LARGE', True),
    (31.9, 'MEDIUM', False), (34.8, 'SMALL', False), (37.1, 'LARGE', True), (39.7, 'MEDIUM', False),
    (42.1, 'LARGE', False), (44.9, 'MEDIUM', True), (47.0, 'SMALL', False),
)
POST_LAYOUT = ((4, 'SMALL', False), (12, 'MEDIUM', False), (16, 'SMALL', False),
               (24, 'MEDIUM', False), (28, 'SMALL', False), (36, 'MEDIUM', False), (44, 'MEDIUM', False))
MIDDLE_LAYOUT = (
    (5.4, 'MEDIUM', False), (7.95, 'SMALL', False), (10.2, 'LARGE', False), (13.7, 'MEDIUM', False),
    (17.7, 'LARGE', True), (20.5, 'MEDIUM', False), (22.6, 'SMALL', False), (25.9, 'LARGE', True),
    (29.9, 'MEDIUM', False), (32.45, 'LARGE', False), (34.55, 'SMALL', False), (37.9, 'MEDIUM', False),
    (40.55, 'LARGE', False), (43.0, 'SMALL', False), (45.0, 'MEDIUM', True),
)
# A path is sampled at these attachment nodes. T is along the rail, N faces
# the exterior and U is world up. Side branches start at a main-path node.
PATTERNS = {
    'SMALL': (
        (None, ((0, .045, -.09), (.085, .080, -.11), (.185, .092, -.128), (.325, .070, -.15)), (1, 2, 3)),
        (1, ((.014, .045, -.10), (.053, .094, -.075), (.096, .137, -.062), (.158, .148, -.072)), (1, 2, 3, 4)),
    ),
    'MEDIUM': (
        (None, ((0, .045, -.09), (.07, .067, -.146), (.16, .071, -.125), (.255, .086, -.144),
                (.35, .060, -.142), (.445, .078, -.164), (.545, .060, -.178)), (1, 2, 3, 4, 5, 6)),
        (2, ((.017, .083, .096), (.103, .110, .130), (.214, .109, .116)), (1, 2, 3)),
        (4, ((.037, .105, -.074), (.146, .102, -.115)), (1, 2)),
        (6, ((.109, .090, .062),), (1,)),
    ),
    'LARGE': (
        (None, ((0, .045, -.08), (.07, .069, -.13), (.158, .070, -.139), (.245, .083, -.151),
                (.334, .082, -.167), (.422, .076, -.151), (.51, .075, -.172), (.601, .067, -.181),
                (.693, .068, -.174)), (1, 2, 3, 4, 5, 6, 7, 8)),
        (2, ((.020, .072, .102), (.125, .092, .139), (.241, .106, .134), (.354, .105, .128)), (1, 2, 3, 4)),
        (4, ((.020, .112, -.079), (.130, .127, -.100), (.238, .139, -.115), (.348, .133, -.119)), (1, 2, 3, 4)),
        (6, ((.076, .130, -.174), (.119, .140, -.309)), (1, 2)),
    ),
}
PATH_NAMES = ('MainStem', 'SideStem_A', 'SideStem_B', 'HangingStem')
UP_LEAVES = {'SMALL': (2, 4), 'MEDIUM': (2, 7), 'LARGE': (2, 7, 12, 15)}
DOWN_LEAVES = {'SMALL': (6,), 'MEDIUM': (12,), 'LARGE': (17, 18)}


def empty(collection, name, parent=None):
    node = bpy.data.objects.new(name, None)
    collection.objects.link(node)
    node.empty_display_size = .042
    node.parent = parent
    return node


def position_bounds(points):
    return tuple(Vector([bound(p[i] for p in points) for i in range(3)]) for bound in (min, max))


def box_overlap(a, b):
    return all(min(hi1, hi2) > max(lo1, lo2) for lo1, hi1, lo2, hi2 in zip(*a, *b, strict=True))


def leaf_templates(leaf_material):
    result = []
    for index in range(1, 6):
        source = bpy.data.meshes[f'Distant ivy {index:02d}']
        mesh = source.copy()
        mesh.name = f'Stair ivy placement leaf {index:02d}'
        for i in range(len(mesh.materials)):
            mesh.materials[i] = leaf_material
        assert all(v.co == reference.co for v, reference in zip(mesh.vertices, source.vertices, strict=True))
        assert all(tuple(f.vertices) == tuple(reference.vertices)
                   for f, reference in zip(mesh.polygons, source.polygons, strict=True))
        mesh.calc_loop_triangles()
        blade_end = len(mesh.vertices)-30
        triangles = [tuple(f.vertices) for f in mesh.loop_triangles]
        result.append((mesh, [v.co.copy() for v in mesh.vertices], triangles,
                       [f for f in triangles if max(f) < blade_end]))
    return result


def mesh_center(obj):
    return sum((obj.matrix_world @ v.co for v in obj.data.vertices), Vector()) / len(obj.data.vertices)


def stair_rails(stair, prefix='Stern stair curved handrail'):
    parts = [obj for obj in stair.objects if obj.name.startswith(prefix)]
    assert len(parts) == 96
    centers = [mesh_center(obj) for obj in parts]
    return centers[1::2], centers[::2], parts[1::2]


def rail_frame(outer, inner, station):
    i = int(station)
    fraction = station-i
    j = min(i+1, len(outer)-1)
    anchor = outer[i].lerp(outer[j], fraction)
    across = anchor-inner[i].lerp(inner[j], fraction)
    across.z = 0
    across.normalize()
    tangent = (outer[j]-outer[max(0, i-1)]).normalized()
    return anchor, tangent, across


def rooted_runners(model, collection, stair, upper, material):
    lower = stair_rails(stair, 'Stern stair continuous rim')

    def shoot(label, points, width, host=''):
        vine = make_primary(collection, material, label, width, points, resolution=4, profile=1)
        vine['art_module'] = MODULE
        vine['attached_to'] = host
        # Keep the long woody runner legible to the ends of its support.
        for point in vine.data.splines[0].bezier_points:
            point.radius = max(.52, point.radius)
        return vine

    def wrap(rail, period):
        outer, inner, beams = rail
        surface = mesh_tree(beams)[0]
        result = []
        for step in range(47*10+1):
            s = step/10
            center, tangent, out = rail_frame(outer, inner, s)
            up = tangent.cross(out).normalized()
            angle = tau*s/period + .29*sin(s*.78)
            radial = out*cos(angle)+up*sin(angle)
            contact, _, _, _ = surface.ray_cast(center+radial*.19, -radial, .23)
            if contact is None:
                contact = surface.find_nearest(center+radial*.045)[0]
            result.append((s, contact+radial*.014, tangent, out, radial.dot(out)))
        return result

    bottom_steps = wrap(lower, 3.6)
    top_steps = wrap(upper, 4.4)
    soil_parts = [o for o in model.children['STERN_CRAFT_DETAILS'].objects
                  if o.name.startswith('Planter earth visible below the rim')]
    tip = bottom_steps[-1][1]
    planter = min(soil_parts, key=lambda obj: (mesh_center(obj)-tip).length)
    root = mesh_center(planter)
    far_edge = max((planter.matrix_world@v.co).y for v in planter.data.vertices)
    balcony = next(o for o in stair.objects if o.name=='Tree root overlook balcony')
    deck_points = [balcony.matrix_world@v.co for v in balcony.data.vertices]
    edge = max(p.y for p in deck_points)+.070
    deck = max(p.z for p in deck_points)
    approach = [
        root, Vector((root.x+.055, far_edge-.046, root.z+.088)),
        Vector((root.x+.15, far_edge+.078, root.z+.065)),
        Vector((root.x+.24, edge-.07, deck+.026)),
        Vector((root.x+.57, edge, deck-.075)),
        Vector((tip.x-.67, edge+.015, deck-.14)),
        Vector((tip.x-.20, edge-.022, tip.z-.047)), tip,
    ]
    bottom = shoot('Ivy from planter soil winding around the outside stringer',
                   approach+[p for _, p, _, _, _ in reversed(bottom_steps[:-1])], .035, planter.name)
    posts = [o for o in stair.objects if o.name.startswith('Stern stair railing post')][1::2]
    branches = {}
    for station in (4, 12, 16, 24, 28, 36, 44, 46):
        post = posts[station//2]
        surface = mesh_tree((post,))[0]
        turns = 2.14 if station%4 == 0 else -2.43
        coil = [point+normal*.013 for point, normal in beam_surface(post, surface, .05, .96, turns, .19)]
        low = min(bottom_steps, key=lambda step: (step[1]-coil[0]).length)[1]
        high = min(top_steps, key=lambda step: (step[1]-coil[-1]).length)[1]
        path = [low, *coil, high]
        branch = shoot('Ivy coiling up a stair post', path, .027, bottom.name)
        members = coil[len(coil)//3:len(coil)*2//3]
        _, tangent, out = rail_frame(*upper[:2], station)
        center_on_post = mesh_center(post)
        attach = max(members, key=lambda p: (p-center_on_post).dot(out))
        branches[station] = ((attach, tangent, out), branch)
    top = shoot('Ivy winding around the handrail', [p for _, p, _, _, _ in reversed(top_steps)], .034,
                branches[46][1].name)
    middle_steps = []
    for first, last in zip(branches, list(branches)[1:]):
        p = branches[first][0][0]
        q = branches[last][0][0]
        upper_first = upper[0][first]
        upper_last = upper[0][last]
        samples = (last-first)*8
        for i in range(1 if middle_steps else 0, samples+1):
            t = i/samples
            station = first+(last-first)*t
            at, tangent, normal = rail_frame(*upper[:2], station)
            point = at+(p-upper_first).lerp(q-upper_last,t)
            point += (normal*.14-UP*.085)*sin(t*tau*.5)
            middle_steps.append((station, point, tangent, normal, 1))
    middle = shoot('Ivy bridging the railing from one wrapped post to the next',
                   [step[1] for step in middle_steps], .028, branches[4][1].name)
    return (top_steps, top), (bottom_steps, bottom), (middle_steps, middle), branches


def build_cluster(parent, number, kind, hanging, frame, templates, stem_material, rail_bvh, hits, rng, *,
                  feeder=None, growing_down=False, adjacent=()):
    from stern_wind_detail import hang, hinge, safe_sway

    position, tangent, normal = frame
    horizontal_tangent = Vector((tangent.x, tangent.y, 0)).normalized()
    name = f'IvyCluster_{number:03d}'
    collection = bpy.data.collections.new(name)
    parent.children.link(collection)
    anchor = empty(collection, 'Anchor | '+name)
    anchor.location = position
    leaves = empty(collection, 'Leaves | '+name, anchor)
    meta = empty(collection, 'Metadata | '+name, anchor)
    meta['type'] = kind
    meta['T'] = tangent
    meta['N'] = normal
    meta['U'] = UP
    paths = []
    occupied = []
    all_points = []
    sign = -1 if feeder else rng.choice((-1, 1))
    serial = 0
    hanging_parts = []
    hanging_root = None

    specs = PATTERNS[kind]
    if hanging and kind == 'MEDIUM':
        specs = (*specs[:-1], (5, ((.083, .145, -.205),), (1,)))
    for path_index, (fork, offsets, placements) in enumerate(specs):
        base = position if fork is None else paths[0][fork]
        drop = 1.54 if growing_down else 1.38 if feeder else 1
        points = [base+tangent*(x*sign)+normal*y+UP*(z*drop if z<0 else z) for x, y, z in offsets]
        if fork is not None:
            points.insert(0, base)
        else:
            points.insert(0, position if feeder else position+normal*.020)
            placements = tuple(i+1 for i in placements)
        paths.append(points)
        is_hanging = hanging and path_index == 3
        path_name = PATH_NAMES[path_index] if path_index != 3 or is_hanging else 'TerminalStem'
        if is_hanging:
            hanging_root = base
        for point_index in placements:
            planned = points[point_index]
            serial += 1
            role = 'up' if serial in UP_LEAVES[kind] else 'down' if serial in DOWN_LEAVES[kind] else 'out'
            pitch = {'up': 25, 'down': -24, 'out': -14}[role]
            pitch_range = {'up': (16, 30), 'down': (-25, -21), 'out': (-20, -6)}[role]
            if feeder and role != 'up':
                pitch = -49 if role == 'down' else -33
                pitch_range = (-57, -42) if role == 'down' else (-43, -23)
            hero = serial in ({1, 2, 3} if kind == 'SMALL' else {1, 3, 5, 7} if kind == 'MEDIUM' else {1, 3, 6, 9, 13})
            yaw = rng.choice((-1, 1))*rng.uniform(21, 32)
            template, vertices, triangles, blade_faces = templates[rng.randrange(len(templates))]
            desired_size = rng.uniform(.225, .275) if hero else rng.uniform(.166, .214)
            if feeder:
                desired_size *= 1.19
            best = None
            # Direction stays in the local leaf role. The tests choose a pose
            # that clears the ironwork and minimizes leaf-surface crossings.
            roll = Matrix.Rotation(radians(rng.uniform(-18, 18)), 3, 'Y')
            for forward_shift,up_shift,factor in ((0,0,1), (0,0,.86), (.04,.035,.94), (.025,-.044,.94),
                                                   (.065,0,.85), (.065,.066,.86), (.045,-.073,.86),
                                                   (.095,-.018,.78), (.065,.098,.75), (.055,-.107,.75)):
                base = planned+normal*forward_shift+UP*up_shift
                scale = desired_size*factor
                for delta_pitch in (0, 8, -9, 14, -14):
                    for azimuth in (yaw, yaw*.74, -yaw, yaw*.52, -yaw*.66):
                        tilt = radians(max(pitch_range[0], min(pitch_range[1], pitch+delta_pitch)))
                        angle = radians(azimuth)
                        forward = (normal*cos(angle)+horizontal_tangent*sin(angle))*cos(tilt)+UP*sin(tilt)
                        rotation = leaf_frame(forward, UP+normal*.44) @ roll
                        points_world = [base+rotation@(v*scale) for v in vertices]
                        if any(hits(p) for p in points_world):
                            continue
                        full = BVHTree.FromPolygons(points_world, triangles, all_triangles=True)
                        if full.overlap(rail_bvh):
                            continue
                        tree = BVHTree.FromPolygons(points_world, blade_faces, all_triangles=True)
                        bounds = position_bounds(points_world)
                        if any(tree.overlap(other) for other, box in adjacent if box_overlap(bounds, box)):
                            continue
                        crossings = sum(len(tree.overlap(other)) for other, other_box in occupied
                                        if box_overlap(bounds, other_box))
                        if best is None or crossings < best[0]:
                            best = crossings, rotation, points_world, tree, bounds, scale, base
                        if crossings == 0:
                            break
                    if best is not None and best[0] == 0:
                        break
                if best is not None and best[0] == 0:
                    break
            assert best is not None, (name, path_name, serial, tuple(base))
            crossings, rotation, points_world, tree, bounds, scale, base = best
            assert crossings <= 14, (name, serial, crossings)
            points[point_index] = base
            occupied.append((tree, bounds))
            all_points.extend(points_world)
            obj = bpy.data.objects.new(f'Leaf_{serial:03d} | {name}', template)
            collection.objects.link(obj)
            obj['art_module'] = name
            obj['art_parent'] = MODULE
            obj['direction'] = role
            obj['main_leaf'] = hero
            obj['attached_to'] = path_name
            if is_hanging:
                obj.matrix_world = Matrix.Translation(base) @ rotation.to_4x4() @ Matrix.Scale(scale, 4)
                hanging_parts.append(obj)
            else:
                obj.parent = leaves
                obj.matrix_basis = Matrix.Translation(base-position) @ rotation.to_4x4() @ Matrix.Scale(scale, 4)
        stem = make_primary(collection, stem_material, path_name+' | '+name, .019 if fork is None else .012,
                            points, resolution=4, profile=1)
        stem['art_module'] = name
        stem['art_parent'] = MODULE
        stem['attached_to'] = (feeder.name if feeder else 'handrail') if fork is None else 'MainStem'
        if is_hanging:
            hanging_parts.append(stem)
        else:
            stem.parent = anchor
            stem.matrix_parent_inverse = Matrix.Translation(-position)
    assert serial == {'SMALL': 7, 'MEDIUM': 12, 'LARGE': 18}[kind]
    if hanging_parts:
        bpy.context.view_layer.update()
        assert safe_sway(hanging_parts, hanging_root, horizontal_tangent, .135, hits), name
        pivot = hinge(collection, f'WIND_IVY_STAIR_{number:02d}', hanging_root, horizontal_tangent, number*1.37, ivy=True)
        for part in hanging_parts:
            world = part.matrix_world.copy()
            hang(part, pivot)
            part.matrix_basis = world
    bounds = position_bounds([*all_points, *(p for path in paths for p in path)])
    meta['bounds_min'], meta['bounds_max'] = bounds
    meta['leaf_count'] = serial
    meta['leaf_ids'] = ', '.join(f'Leaf_{i+1:03d}' for i in range(serial))
    meta['path_count'] = len(paths)
    return collection, bounds, occupied


def place_rail_leaves(collection, stem, sites, along, normal, templates, material, rail_bvh, hits, neighbors, rng):
    occupied = []
    parts = []
    for j, (point, lean, fall, size_factor) in enumerate(sites):
        template, vertices, faces, blade_faces = templates[rng.randrange(len(templates))]
        forward = UP*fall+along*lean+normal*rng.uniform(-.09, .16)
        rotation = leaf_frame(forward, normal) @ Matrix.Rotation(radians(rng.uniform(-14, 14)), 3, 'Y')
        size = rng.uniform(.31, .43)*size_factor
        for offset, scale in ((0, 1), (.040, 1), (.082, .96), (.128, .95), (.175, .93),
                              (.225, .9), (.270, .88), (.315, .83)):
            anchor = point+normal*offset
            length = size*scale
            world = [anchor+rotation@(v*length) for v in vertices]
            if any(hits(v) for v in world):
                continue
            if BVHTree.FromPolygons(world, faces, all_triangles=True).overlap(rail_bvh):
                continue
            blade = BVHTree.FromPolygons(world, blade_faces, all_triangles=True)
            bounds = position_bounds(world)
            if any(blade.overlap(other) for other, box in neighbors if box_overlap(bounds, box)):
                continue
            break
        else:
            continue
        host = stem
        label = stem.name.removeprefix('Primary | ')+f'.{j:02d}'
        if offset:
            host = make_primary(collection, material, label+' petiole', .011,
                                (point, point.lerp(anchor, .48)+UP*.022, anchor), resolution=3, profile=0)
            host['attached_to'] = stem.name
            host['art_module'], host['art_parent'] = CURTAIN, MODULE
            parts.append(host)
        leaf = bpy.data.objects.new(label+' blade', template)
        collection.objects.link(leaf)
        leaf.matrix_world = Matrix.Translation(anchor) @ rotation.to_4x4() @ Matrix.Scale(length, 4)
        leaf['attached_to'] = host.name
        leaf['art_module'], leaf['art_parent'] = CURTAIN, MODULE
        neighbors.append((blade, bounds))
        occupied.append((blade, bounds))
        parts.append(leaf)
    return occupied, parts


def cover_middle_rail(parent, upper, templates, stem_material, rail_bvh, hits, existing):
    """Grow overlapping, downward-facing leaves over one stretch of the outer rail."""
    from stern_wind_detail import hang, hinge, safe_sway

    collection = bpy.data.collections.new(CURTAIN)
    parent.children.link(collection)
    stations, runner = upper
    rng = Random(19247)
    placed = []
    tips = []
    first, last = 120, 340
    i = first
    while i <= last:
        station, root, tangent, normal, _ = stations[i]
        along = Vector((tangent.x, tangent.y, 0)).normalized()
        edge = min(1, (station-11.6)*1.5, (34.4-station)*1.5)
        reach = rng.uniform(.83, 1.31)*edge
        if rng.random() < .18:
            reach += rng.uniform(.15, .35)*edge
        bulge = rng.uniform(.28, .46)
        drift = rng.uniform(-.21, .19)
        crown = root+normal*(bulge*.52)+UP*rng.uniform(.11, .23)
        stem_points = [root, crown]
        leaf_sites = [(crown, rng.uniform(-.59, .59), .69),
                      (crown, rng.uniform(.71, 1.05), rng.uniform(-.16, .40)),
                      (crown, -rng.uniform(.76, 1.05), rng.uniform(-.40, .18))]
        count = max(5, round(10*edge))
        for j in range(count):
            t = (j+rng.uniform(.26, .68))/count
            point = (root+normal*(bulge*(.70+.30*sin(t*pi)))+along*(drift*t+.04*sin(t*7+i))
                     +UP*(.13-reach*t))
            stem_points.append(point)
            leaf_sites.append((point, (-1)**j*rng.uniform(.46, .85), -1))
        stem_points.append(root+normal*bulge*.65+along*drift+UP*(.13-reach))
        stem = make_primary(collection, stem_material, f'Middle rail drape {i:03d}', .027,
                            stem_points, resolution=4, profile=1)
        stem['attached_to'] = runner.name
        stem['art_module'], stem['art_parent'] = CURTAIN, MODULE

        window = root-Vector((1.25, 1.25, 1.75)), root+Vector((1.25, 1.25, .90))
        neighbors = [leaf for _, bounds, leaves in existing if box_overlap(bounds, window) for leaf in leaves]
        neighbors.extend(leaf for leaf in placed if box_overlap(leaf[1], window))
        sites = [(point, lean, fall, .82+.18*edge) for point, lean, fall in leaf_sites]
        leaves, _ = place_rail_leaves(collection, stem, sites, along, normal, templates, stem_material,
                                      rail_bvh, hits, neighbors, rng)
        placed.extend(leaves)
        tips.append((i, stem, stem_points[-2], along, normal))
        i += rng.choice((3, 4, 4, 5))

    # Extend selected stems below the leaf band, with different lengths and gaps between groups.
    tails = ((132, .72), (144, 1.43), (153, 1.08), (167, 1.65), (193, 1.19), (208, 1.58),
             (222, .79), (247, 1.72), (256, 1.30), (270, .91), (288, 1.53), (308, 1.12), (324, .84))
    wind_count = 0
    for index, (station, length) in enumerate(tails, 1):
        _, host, root, along, normal = min(tips, key=lambda tip: abs(tip[0]-station))
        drift = rng.uniform(-.32, .31)
        curve = rng.uniform(.16, .32)
        sway = rng.uniform(-.11, .11)
        count = round(length/.15)
        points = [root]
        sites = []
        for j in range(1, count+1):
            t = (j+rng.uniform(-.31, .20))/(count+1)
            point = (root+along*(drift*t+.077*sin(t*tau))+normal*(curve*sin(t*pi*.78)+sway*t)
                     -UP*(length*t))
            points.append(point)
            sites.append((point, (-1)**j*rng.uniform(.38, .79), -1, .78-.33*t))
        points.append(root+along*drift+normal*(curve*sin(pi*.78)+sway)-UP*length)
        stem = make_primary(collection, stem_material, f'Trailing ivy stem {index:02d}', .019,
                            points, resolution=4, profile=1)
        stem['attached_to'] = host.name
        stem['art_module'], stem['art_parent'] = CURTAIN, MODULE
        window = root-Vector((1.15, 1.15, length+.35)), root+Vector((1.15, 1.15, .40))
        neighbors = [leaf for leaf in placed if box_overlap(leaf[1], window)]
        neighbors.extend(leaf for _, bounds, leaves in existing if box_overlap(bounds, window) for leaf in leaves)
        leaves, parts = place_rail_leaves(collection, stem, sites, along, normal, templates, stem_material,
                                          rail_bvh, hits, neighbors, rng)
        placed.extend(leaves)
        bpy.context.view_layer.update()
        if safe_sway([stem, *parts], root, along, .135, hits):
            pivot = hinge(collection, f'WIND_IVY_STAIR_TAIL_{index:02d}', root, along, index*.86, ivy=True)
            for part in (stem, *parts):
                world = part.matrix_world.copy()
                hang(part, pivot)
                part.matrix_basis = world
            wind_count += 1
    collection['leaf_count'] = len(placed)
    print('IVY CURTAIN', len(placed), 'LEAVES', len(tails), 'LONG TAILS', wind_count, 'WIND PIVOTS', flush=True)


def install_clusters(model, hits, layout=None):
    old = model.children.get(MODULE)
    foliage = next((o for o in old.all_objects if o.get('ivy_leaf_count') or o.name.startswith('Leaf_')), None) if old else None
    stem = next((o for o in old.all_objects if o.type == 'CURVE'), None) if old else None
    leaf_material = foliage.data.materials[0] if foliage else clay('Stair ivy leaves | gray', .36)
    stem_material = stem.data.materials[0] if stem else clay('Stair ivy stem | gray', .30)
    if old:
        for obj in list(old.all_objects):
            bpy.data.objects.remove(obj, do_unlink=True)
        for group in list(old.children):
            bpy.data.collections.remove(group)
        bpy.data.collections.remove(old)
    main = bpy.data.collections.new(MODULE)
    model.children.link(main)
    stair = model.children['STERN_SPIRAL_STAIR']
    upper = stair_rails(stair)
    outer, inner, rails = upper
    obstruction = mesh_tree([o for o in stair.objects if o.name.startswith(
        ('Stern stair curved handrail', 'Stern stair railing post', 'Stern stair continuous rim'))])[0]
    templates = leaf_templates(leaf_material)
    configs = []
    if layout is not None:
        configs = [(kind, hanging, rail_frame(outer, inner, station), None, False) for station, kind, hanging in layout]
    else:
        top, bottom, middle, posts = rooted_runners(model, main, stair, upper, stem_material)
        for (stations, runner), specs, down in ((top, UPPER_LAYOUT, False), (bottom, LOWER_LAYOUT, True),
                                                (middle, MIDDLE_LAYOUT, True)):
            outside = [step for step in stations if step[4]>.20]
            for station, kind, hanging in specs:
                _, point, tangent, normal, _ = min(outside, key=lambda step: abs(step[0]-station))
                configs.append((kind, hanging, (point, tangent, normal), runner, down))
        for station, kind, hanging in POST_LAYOUT:
            frame, post = posts[station]
            configs.append((kind, hanging, frame, post, True))
    results = []
    for i, (kind, hanging, frame, feeder, down) in enumerate(configs):
        neighbor_range = frame[0]-Vector((1.5, 1.5, 1.5)), frame[0]+Vector((1.5, 1.5, 1.5))
        adjacent = [part for _, box, parts in results if box_overlap(box, neighbor_range) for part in parts]
        results.append(build_cluster(main, i+1, kind, hanging, frame, templates, stem_material,
                                     obstruction, hits, Random(20971+i), feeder=feeder,
                                     growing_down=down, adjacent=adjacent))
    for left, right in combinations(results, 2):
        _, left_box, left_leaves = left
        _, right_box, right_leaves = right
        assert not box_overlap(left_box, right_box) or not any(
            a.overlap(b) for a, box_a in left_leaves for b, box_b in right_leaves if box_overlap(box_a, box_b)
        ), (left[0].name, right[0].name, 'cluster boundaries intersect')
    count = sum(o['leaf_count'] for c, _, _ in results for o in c.objects if 'leaf_count' in o)
    print('IVY CLUSTERS', len(results), 'LEAVES', count, flush=True)
    if layout is None:
        cover_middle_rail(main, top, templates, stem_material, obstruction, hits, results)
    return main, rails, results

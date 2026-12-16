"""Grow rooted ivy across the outside masonry of the spring castle galleries."""

from math import ceil, cos, pi, sin
from random import Random

import bpy
from mathutils import Vector

from generate_ivy_leaves import IvyLibrary, LeafInstance, leaf_frame
from refine_castle_vines import mesh_tree
from refine_cherry_geometry import Batch, pipe


UP = Vector((0, 0, 1))
ALONG = Vector((0, 1, 0))

# Bow to stern. A hand-drawn drop profile along each runner breaks up the
# gallery grid. The two sides have different masonry, columns and glazed bays.
GALLERIES = (
    ('Raised rear garden deck', 8.60, 8.97, (
        ((.61, 2.2, (.4, 1.32, .27)), (5.3, 12.76, (.2, .64, 2.3, 3.94, 2.4, .38, .9, .43, 1.58, .2)),
         (16.92, 18.6, (1.65, .34, .21))),
        ((1.6, 7.8, (.12, 1.6, .68, 1.45, 3.9, 3.16, 1.02, .45)),
         (12.87, 13.84, (.85, .25)), (14.76, 18.74, (.18, 1.34, .44, 2.4, 1.96))),
    )),
    ('Upper reinforced house gallery', 4.49, 4.64, (
        ((1.1, 5.05, (.3, 1.0, 2.43, .4, 1.03)), (10.26, 11.53, (.15, .76, .53)),
         (11.95, 16.4, (3.65, 2.43, .56, .85, .18))),
        ((.48, 1.71, (.21, 1.46, 1.04)), (6.25, 8.0, (.37, .93, .16)),
         (8.55, 14.42, (.22, 1.48, .34, .73, 1.9, 3.48, 2.74, .92))),
    )),
    ('Lower reinforced house gallery', .46, .57, (
        ((.55, 4.72, (.25, 1.2, .22, 2.12, .68)), (6.1, 7.45, (.88, .22))),
        ((2.65, 4.17, (.14, 1.55, .85)), (7.35, 9.75, (1.75, .54, .18, .69))),
    )),
)

# Routes on the facade, in (station, height) metres. Start in a lower
# masonry joint, climb obliquely and turn at sills or the nursery glass.
CLIMBERS = {
    'Port': (
        (1.16, ((.31,.65), (.68,1.38), (1.88,1.7), (2.3,2.66), (3.47,3.18))),
        (.53, ((4.36,.71), (4.21,1.65), (3.57,2.01))),
        (1.37, ((11.59,.65), (11.95,1.36), (13.52,1.8), (14.6,2.62), (16.55,2.82))),
        (.92, ((13.71,.73), (14.05,1.46), (15.65,1.98), (15.98,2.68))),
        (.65, ((16.91,.72), (16.38,1.55), (16.56,2.32))),
        (.86, ((4.45,4.75), (3.59,5.4), (3.22,6.35), (1.43,6.84))),
        (1.42, ((6.18,4.72), (6.85,5.71), (8.37,6.13), (8.83,7.27), (10.53,7.32))),
        (.6, ((10.9,4.71), (10.48,5.47), (9.7,5.74))),
        (1.06, ((13.66,4.72), (13.09,5.2), (13.74,6.3), (15.66,6.61), (16.47,7.4))),
    ),
    'Starboard': (
        (.59, ((.87,.64), (1.03,1.63), (2.21,2.02))),
        (1.35, ((4.64,.72), (5.21,1.43), (5.66,2.65), (6.92,3.12), (8.88,3.3))),
        (.84, ((9.85,.64), (9.64,1.26), (8.56,2.18))),
        (1.32, ((13.61,.72), (13.06,1.74), (11.78,2.28), (11.4,3.08), (10.01,3.28))),
        (.74, ((17.85,.65), (16.82,1.39), (16.55,2.85))),
        (1.11, ((1.93,4.71), (2.67,5.32), (3.16,6.46), (4.96,6.71), (5.96,7.86))),
        (.8, ((7.59,4.71), (7.74,5.39), (6.89,6.05))),
        (1.14, ((16.27,4.71), (15.21,5.42), (14.79,6.59), (13.63,7.13))),
    ),
}


def root_bed(batch, point, outward):
    """A shallow patch of soil caught in the ledge where the runner takes root."""
    across = UP.cross(outward)
    ring = [outward * (.13 * cos(i * pi / 4)) + across * (.28 * sin(i * pi / 4))
            for i in range(8)]
    verts = [point + p + UP * rise for rise in (-.055, .055) for p in ring]
    faces = [tuple(reversed(range(8))), tuple(range(8, 16))]
    faces.extend((i, (i + 1) % 8, (i + 1) % 8 + 8, i + 8) for i in range(8))
    batch.add(verts, faces)


def stem(batch, points, radius, seed):
    radii = [max(.006, radius * (1 - .82 * i / (len(points) - 1)))
             for i in range(len(points))]
    batch.add(*pipe(points, radii, 5, seed))


def fill_walls(module, label, outward, along, galleries, surface, library, planter_centers, materials):
    rng = Random(label)
    roots, branches, leaves = Batch(), Batch(), []
    mats = 0
    skin, owners = surface
    # Leave pruning gaps at the new window gardens (station and elevation).
    windows = {
        'Port': ((14.25,15.65,1.02,2.4),(3.0,4.4,4.98,6.48),(9.05,10.45,5.09,6.56)),
        'Starboard': ((3.12,4.96,4.85,7.21),(5.99,7.75,1.18,3.63),
                      (15.91,17.1,.79,2.31),(16.94,19.4,4.51,6.66)),
    }.get(label,())

    def over_window(y,z):
        return any(l<y<r and low<z<high for l,r,low,high in windows)

    def face_hit(tree, station, height):
        origin = outward * 27 + along * station + UP * height
        return tree.ray_cast(origin, -outward, 26)

    def leaf(root, turn, droop, size):
        if over_window(root.dot(along),root.z-.16):
            return
        hit, _, polygon, _ = face_hit(skin, root.dot(along), root.z)
        if hit is not None:
            face = owners[polygon].lower()
            glass = 'glaz' in face or ' glass' in face
            if (root - hit).dot(outward) < .045 or (glass and rng.random() < .88):
                return
        direction = along * (turn * rng.uniform(.40, 1.05)) - UP * droop + outward * rng.uniform(.12, .46)
        normal = outward + UP * rng.uniform(-.32, .54) + along * rng.uniform(-.55, .55)
        leaves.append(LeafInstance(root.copy(), leaf_frame(direction, normal), size, rng.randrange(5)))

    # Root stems directly against the building skin. Trace every branch
    # separately so it follows steps in the wall and stops at open bays.
    def climb(route, thickness, parent=None):
        points = [] if parent is None else [parent]
        phase = rng.uniform(-pi, pi)
        for a, b in zip(route,route[1:]):
            steps = ceil((Vector(b)-Vector(a)).length/.093)
            for j in range(steps):
                t = j/steps
                y,z = Vector(a).lerp(Vector(b),t)
                y += .069*sin(pi*t)*sin(6*t+phase)
                z += .054*sin(pi*t)*cos(5*t+phase)
                if over_window(y,z):
                    return points
                p,_,index,_ = face_hit(skin,y,z)
                if p is None or p.dot(outward)<2.55 or 'glass panels' in owners[index]:
                    return points
                p += outward*(.105+.038*sin(4*t+phase)+thickness)
                if points and (points[-1]-p).length>.78:
                    return points
                if not points:
                    points.append(p-outward*.21)
                points.append(p)
        return points

    for width, route in CLIMBERS.get(label, ()):
        main = climb(route,.02)
        if len(main)<3:
            raise ValueError(f'Missing {label} ivy support near {route[0]}')
        stem(branches,main,.041,main[0].y)
        for i,p in enumerate(main[1:],1):
            sign = (-1)**i
            leaf(p,sign,.86,rng.uniform(.29,.47))
            if i%2 or i==len(main)-1:
                continue
            # Side shoots grow across the slope, with leafy tips hanging down.
            tangent = main[min(i+2,len(main)-1)]-main[max(i-2,1)]
            side = outward.cross(tangent).normalized()*(-1)**(i//2)
            reach = width*rng.uniform(.54,1.28)*(.49+.51*sin(pi*i/len(main)))
            elbow = p+(side+UP*.32)*reach*.73
            end = elbow+(side*.43-UP*.62)*reach
            branch = climb([(q.dot(along),q.z) for q in (p,elbow,end)],rng.uniform(.03,.14),p)
            if len(branch)<3:
                continue
            stem(branches,branch,.017,p.z)
            for j,q in enumerate(branch[1:]):
                leaf(q,(-1)**j,rng.uniform(.51,1.27),rng.uniform(.24,.42))

    for tree, elevation, top, spans in galleries:
        for start, end, height in spans:
            profile = height if isinstance(height,tuple) else (height*.4,height,height*.46)
            reverse = rng.choice((False, True))
            stations = [start + (end - start) * i / ceil((end - start) * 7)
                        for i in range(ceil((end - start) * 7) + 1)]
            if reverse:
                stations.reverse()
                profile = profile[::-1]
            runner = []
            for i, station in enumerate(stations):
                z = elevation + sin(i * .63) * .039
                point, _, _, _ = face_hit(tree, station, z)
                if point is None:
                    raise ValueError(f'Missing {label} ledge at {station:.2f}, {z:.2f}')
                runner.append(point + outward * (.09 + .025 * cos(i * .89)))
            first = runner[0]
            soil = min(planter_centers, key=lambda point: (point - first).length, default=None)
            if soil is not None and (soil - first).length < 1.12 and top > 8:
                root = soil.copy()
                over_edge = Vector((first.x, first.y, max(root.z + .09, top + .09)))
            else:
                root = first - outward * .22
                root.z = top + .021
                root_bed(roots, root, outward)
                over_edge = first + UP * (top - first.z + .066)
            stem(branches, [root, root.lerp(over_edge, .52) + UP * .07, over_edge, *runner], .032, mats)
            for i, anchor in enumerate(runner):
                leaf(anchor, (-1) ** i, .65, rng.uniform(.25, .41))
                if i == 0 or rng.random() < .13:
                    continue
                position = i / (len(runner) - 1) * (len(profile)-1)
                k = min(int(position),len(profile)-2)
                length = (profile[k]+(profile[k+1]-profile[k])*(position-k))*rng.uniform(.68,1.11)
                drift = rng.uniform(-.52, .52)
                depth = rng.uniform(.12, .47)
                phase = rng.uniform(-pi, pi)
                steps = max(4, ceil(length * 7))
                points = [anchor]
                for j in range(1, steps + 1):
                    t = j / steps
                    station = anchor.dot(along) + drift * t + sin(pi * t) * sin(t * 4 + phase) * .14
                    z = anchor.z - length * t
                    if over_window(station,z-.14):
                        break
                    offset = anchor.dot(outward) + depth * sin(pi * t * .86) + .09 * t
                    front, _, _, _ = face_hit(skin, station, z)
                    if front is not None and front.dot(outward) < offset + 1.1:
                        offset = max(offset, front.dot(outward) + .16)
                    points.append(outward * offset + along * station + UP * z)
                if len(points)<2:
                    continue
                stem(branches, points, rng.uniform(.014, .023), phase)
                for j, p in enumerate(points[1:], 1):
                    progress = j / steps
                    turn = (-1) ** (j+i)
                    size = rng.uniform(.20, .40) * (1 - progress * .35)
                    leaf(p, turn, rng.uniform(.56, 1.4), size)
                    if j % 3 == 1 and progress < .85:
                        tip = p + along * (turn * rng.uniform(.16, .31)) + outward * rng.uniform(.10, .23) - UP * rng.uniform(.18, .34)
                        stem(branches, [p, p.lerp(tip, .53) + outward * .03, tip], .012, phase)
                        leaf(tip, -turn, 1.35, size * 1.19)
                        leaf(p.lerp(tip, .6) + outward * .015, turn, .76, size * .87)
            mats += 1

    branches.object(label+' rooted gallery runners and hanging stems', materials['stem'], module, 'GALLERY_IVY')
    roots.object(label+' gallery crevice soil', materials['soil'], module, 'GALLERY_IVY')
    foliage = library.plant(module, 'Distant', leaves)
    foliage.name = label+' gallery ivy leaves'
    foliage['art_module'] = 'GALLERY_IVY'
    print('GALLERY IVY', label, mats, 'rooted mats;', len(leaves), 'instanced leaves', flush=True)


def grow_gallery_ivy(model):
    module = bpy.data.collections.new('GALLERY_IVY')
    model.children.link(module)
    supports = [obj for name in ('GARDEN_HOUSE_TIERS', 'REAR_GARDEN_DECK')
                for obj in model.children[name].all_objects
                if obj.type == 'MESH' and obj.data.polygons and not obj.hide_render]
    surface = mesh_tree(supports)
    library = IvyLibrary(reuse=True)
    materials = {
        'stem': bpy.data.materials['Refined vine stems | gray'],
        'soil': bpy.data.materials['Spring sample | Terrace soil'],
    }
    planters = [sum((obj.matrix_world @ Vector(v) for v in obj.bound_box), Vector()) / 8
                for obj in model.all_objects
                if not obj.hide_render and (obj.name.endswith(' recessed soil') or obj.name.startswith('Planter earth'))]
    port_nose, starboard_nose, house_deck, gallery_rim = (
        bpy.data.objects[name] for name in ('Port nose masonry ledge', 'Starboard nose masonry ledge',
                                            'East cantilevered front residence projecting timber gallery',
                                            'Residence timber gallery rim beam'))
    port_edge, starboard_edge, upper_bow, rim = (
        mesh_tree([obj])[0] for obj in (port_nose, starboard_nose, house_deck, gallery_rim))
    bow_surface = mesh_tree([port_nose, starboard_nose, house_deck, gallery_rim])
    for index, sign in enumerate((-1, 1)):
        galleries = []
        for name, elevation, top, layouts in GALLERIES:
            tree = mesh_tree([obj for obj in supports if obj.name.startswith(name)])[0]
            galleries.append((tree, elevation, top, layouts[index]))
        label = 'Starboard' if sign > 0 else 'Port'
        outer_nose = starboard_edge if sign > 0 else port_edge
        galleries.append((outer_nose, -.88, -.70, ((-20.45, -18.32, 2.9 if sign > 0 else 1.55),)))
        if sign > 0:
            galleries.append((rim, 3.91, 4.04, ((-18.15, -14.28, 1.55),)))
        fill_walls(module, label, Vector((sign, 0, 0)), ALONG, galleries, surface, library, planters, materials)
    bow = (
        (port_edge, -.89, -.70, ((-6.95, -5.20, 1.30),)),
        (starboard_edge, -.89, -.70, ((4.85, 7.02, 2.75),)),
        (upper_bow, 4.32, 4.40, ((2.0, 3.61, 1.44),)),
    )
    fill_walls(module, 'Bow', Vector((0, -1, 0)), Vector((1, 0, 0)), bow,
               bow_surface, library, planters, materials)

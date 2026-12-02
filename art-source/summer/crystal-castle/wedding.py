"""Wedding grounds and exterior dressing for the crystal castle."""

from bisect import bisect_right
import math
import random
from types import SimpleNamespace

import bmesh
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from crystal import surface


class PlantMesh:
    def __init__(self):
        self.vertices, self.faces, self.slots = [], [], []

    def piece(self, pos, faces, slot):
        first = len(self.vertices)
        self.vertices.extend(pos)
        self.faces.extend(tuple(first + i for i in face) for face in faces)
        self.slots.extend([slot] * len(faces))

    def oval(self, x, y, z, rx, ry, rz, slot, sides=7, yaw=0):
        points = [(x, y, z - rz)]
        for latitude in (-.50, 0, .50):
            r, h = math.sqrt(1 - latitude * latitude), z + rz * latitude
            for i in range(sides):
                a = math.tau * i / sides
                u, v = math.cos(a) * rx * r, math.sin(a) * ry * r
                points.append((x + u * math.cos(yaw) - v * math.sin(yaw),
                               y + u * math.sin(yaw) + v * math.cos(yaw), h))
        top = len(points)
        points.append((x, y, z + rz))
        faces = []
        for i in range(sides):
            j = (i + 1) % sides
            faces += [(0, j + 1, i + 1), (i + 1, j + 1, j + 1 + sides, i + 1 + sides),
                      (i + 1 + sides, j + 1 + sides, j + 1 + sides * 2, i + 1 + sides * 2),
                      (i + 1 + sides * 2, j + 1 + sides * 2, top)]
        self.piece(points, faces, slot)

    def branch(self, a, b, r0, r1, slot, sides=6):
        a, b = Vector(a), Vector(b)
        axis = (b - a).normalized()
        u = axis.cross(Vector((1, 0, 0))).normalized()
        v = axis.cross(u)
        rings = [p + r * (u * math.cos(i * math.tau / sides) + v * math.sin(i * math.tau / sides))
                 for p, r in ((a, r0), (b, r1)) for i in range(sides)]
        faces = [tuple(reversed(range(sides))), tuple(range(sides, 2 * sides))]
        faces.extend((i, (i + 1) % sides, (i + 1) % sides + sides, i + sides) for i in range(sides))
        self.piece(rings, faces, slot)

    def grass(self, x, y, z, h, yaw, slot):
        dx, dy = math.cos(yaw), math.sin(yaw)
        w = .022 * (h / .28) ** .55
        reach = h * (.48 + .27 * math.sin(yaw * 2.4 + x * .72))
        rise = h * (.58 + .10 * math.cos(yaw * 1.7 + y))
        sections = []
        for t, width in ((0, .54), (.37, 1), (.76, .61), (1, .11)):
            bend = reach * t ** 1.8
            sections.append(((x + dx * bend - dy * t * t * w, y + dy * bend + dx * t * t * w,
                              z + rise * math.sin(t * 1.65)), w * width, -.17 * w * width, .065 * w * width))
        self.ribbon(sections, (-dy, dx, 0), (dx, dy, 0), slot)

    def ribbon(self, sections, across, above, slot):
        """Close a thin leaf or petal with two curled edges and a raised midrib."""
        vertices = []
        for position, width, edge_lift, thickness in sections:
            for flank, height in ((-width, edge_lift), (0, thickness), (width, edge_lift), (0, -thickness)):
                vertices.append(tuple(p + flank * u + height * v for p, u, v in zip(position, across, above)))
        faces = [(3, 2, 1, 0)]
        for i in range(0, len(vertices) - 4, 4):
            faces.extend((i + j, i + (j + 1) % 4, i + (j + 1) % 4 + 4, i + j + 4) for j in range(4))
        faces.append(tuple(range(len(vertices) - 4, len(vertices))))
        self.piece(vertices, faces, slot)

    def leaf(self, x, y, z, length, width, rise, yaw, slot):
        dx, dy = math.cos(yaw), math.sin(yaw)
        sections = []
        for t, breadth in ((0, .26), (.39, 1), (.76, .68), (1, .09)):
            sections.append(((x + dx * length * t, y + dy * length * t, z + rise * math.sin(2.04 * t)),
                             width * breadth, -.24 * width * breadth, .074 * width * breadth))
        self.ribbon(sections, (-dy, dx, 0), (0, 0, 1), slot)

    def petal(self, x, y, z, radius, yaw, slot, inner=False):
        dx, dy = math.cos(yaw), math.sin(yaw)
        centerline = ((.07, .12, 0), (.37, .28, .02), (.73, .36, .14), (1, .12, .28))
        sections = []
        for reach, width, lip in centerline:
            height = radius * (lip * (1.47 if inner else 1) + .035 * math.sin(yaw * 3 + reach))
            sections.append(((x + dx * radius * reach, y + dy * radius * reach, z + height),
                             radius * width, radius * (.045 + .09 * reach) * min(1, width * 4), radius * .032 * width))
        self.ribbon(sections, (-dy, dx, 0), (0, 0, 1), slot)

    def finish(self, kit, collection, name, materials):
        obj = kit.mesh(collection, name, self.vertices, self.faces)
        obj.data.materials.clear()
        actual = sorted(set(self.slots))
        for i in actual:
            obj.data.materials.append(materials[i])
        slots = {value: i for i, value in enumerate(actual)}
        for face, material in zip(obj.data.polygons, self.slots):
            face.material_index = slots[material]
            face.use_smooth = 0 < material < 9
        model = bmesh.new()
        model.from_mesh(obj.data)
        valid = all(edge.is_manifold for edge in model.edges) and all(face.calc_area() > 1e-8 for face in model.faces)
        model.free()
        if not valid:
            raise ValueError('Invalid planted mesh ' + name)
        return obj


def build_wedding_gardens(kit):
    wedding = kit.collection('WEDDING_GROUNDS', kit.castle)

    def collection(name):
        value = kit.collection(name, wedding)
        value['lake_level'] = True
        return value

    terraces, plants, arches, fabric, lighting = (collection(name) for name in (
        'GARDEN_TERRACES', 'FLOWER_TREES_AND_GRASS', 'WEDDING_GARDEN_ARCHES', 'WEDDING_DRAPES', 'WEDDING_LANTERNS'))
    islands = collection('FLOWERING_LAKE_ISLANDS')
    arcades = collection('OPEN_CRYSTAL_WINGS')
    plaza = collection('LAKEFRONT_PLAZA')
    overlook = collection('REAR_LAKE_OVERLOOK')
    rng = random.Random(28034)
    overlook_floor = 5.047

    def mat(name, color, rough=.56, light=0):
        return surface(bpy.data.materials.new(name), color, rough, emission=light)

    stone = mat('Wedding • warm ivory stone', 'E8D8CD', .43)
    coping = mat('Wedding • polished terrace coping', 'FAECDD', .36)
    earth = mat('Wedding • meadow soil and moss', '45583B', .86)
    sod = mat('Wedding • meadow grass', '58794B', .82)
    champagne = mat('Wedding • champagne gold', 'B9935B', .29)
    next(n for n in champagne.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Metallic'].default_value = 1
    silk = surface(bpy.data.materials.new('Wedding • ivory silk veil'), 'FFF0EE', .43, .18, 1.44)
    bulb = mat('Wedding • warm lantern core', 'FFE5A8', .25, 3.4)
    lamp_glass = surface(bpy.data.materials.new('Wedding • champagne crystal lantern glass'), 'FFF1CF', .12, .79, 1.49)
    leaf_mats = [mat('Wedding flora • ' + name, color, .75) for name, color in (
        ('bark', '665044'), ('shadow leaves', '344B38'), ('olive foliage', '64834B'), ('new shoots', '85A15C'),
        ('almond pink', 'E68DB2'), ('blush pink', 'FAC1D8'), ('petal ivory', 'FFF0DF'),
        ('mauve flowers', 'AF8DC8'), ('warm flower centers', 'F0C16D'))]
    island_mats = [earth, sod, mat('Island • grass on the knoll', '779554', .86),
                   mat('Island • lake gravel', 'AD9B77', .87), mat('Island • slate shore', '726E62', .87),
                   mat('Island • wet slate at the waterline', '555B56', .62)]
    rock_mats = [mat('Island rocks • ' + name, color, .82) for name, color in
                 (('sandstone', 'B2A488'), ('wet shale', '666962'), ('lichen', '878B70'))]
    gallery_piers = (31.60, 34.72, 37.84, 40.96, 44.08)
    outer_bay = (gallery_piers[-2] + gallery_piers[-1]) / 2

    def gallery_center(side):
        return -10.98 + .27 * side

    def gallery_grade(x):
        return 2.58 - .103 * (x - 31)

    def finish(obj, material):
        obj.data.materials[0] = material
        return obj

    def ellipse(owner, name, x, y, rx, ry, levels, material, rotation=0):
        cos, sin = math.cos(rotation), math.sin(rotation)
        rings = [[(x + scale * (rx * math.cos(a) * cos - ry * math.sin(a) * sin),
                   y + scale * (rx * math.cos(a) * sin + ry * math.sin(a) * cos), z)
                  for a in (math.tau * i / 48 for i in range(48))] for z, scale in levels]
        return finish(kit.shell(owner, name, rings), material)

    def stem(owner, name, a, b, r0, r1, material, sides=8):
        data = PlantMesh()
        data.branch(a, b, r0, r1, 0, sides)
        return finish(kit.mesh(owner, name, data.vertices, data.faces), material)

    def arch_band(owner, name, x, y, inner, outer, depths, material):
        n = len(inner)
        vertices = [(x + u, y + d, z) for d in depths for outline in (inner, outer) for u, z in outline]
        faces = []
        for i in range(n - 1):
            j = i + 1
            faces.extend(((i, j, n + j, n + i), (2 * n + i, 3 * n + i, 3 * n + j, 2 * n + j),
                          (i, 2 * n + i, 2 * n + j, j), (n + i, n + j, 3 * n + j, 3 * n + i)))
        faces.extend((i, n + i, 3 * n + i, 2 * n + i) for i in (0, n - 1))
        return finish(kit.mesh(owner, name, vertices, faces), material)

    elevations = []

    def bank(name, x, y, rx, ry, height, below, lawn=True):
        bevel = min(.14, (height - below) * .22)
        ellipse(terraces, name + ' masonry wall', x, y, rx, ry,
                [(below, .95), (below + bevel, .99), (height - 1.10 * bevel, .99), (height - .48 * bevel, .96)], stone)
        ellipse(terraces, name + ' dressing lip', x, y, rx, ry,
                [(height - .129, .969), (height - .079, .998), (height + .012, .985)], coping)
        if lawn:
            ellipse(terraces, name + ' grass bed', x, y, rx, ry,
                    [(height - .055, .95), (height + .052, .922)], sod)
        elevations.append((x, y, rx, ry, height + .052 if lawn else height + .012))

    def ground(x, y):
        return max(h for cx, cy, rx, ry, h in elevations if ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < .913 ** 2)

    def bloom(data, x, y, z, r, primary):
        angles = []
        for i in range(5):
            a = (rng.random() * .18 + i) * math.tau / 5
            angles.append(a)
            data.petal(x, y, z, r * (1 + .075 * math.sin(3 * a)), a, primary)
        inner = 5 if primary in (4, 7) else primary
        for i in (0, 2, 4):
            data.petal(x, y, z + r * .059, r * .59, angles[i] + .52, inner, inner=True)
        data.oval(x, y, z + r * .112, r * .127, r * .116, r * .103, 8, sides=5)

    def bedding(data, x, y, z, rx, ry, flowers, hue):
        for i in range(13):
            a = math.tau * i / 13
            spread = rng.uniform(.36, .90)
            stem_height = rng.uniform(.26, .47)
            length = min(.45, rx * rng.uniform(.20, .35))
            width = min(.12, ry * rng.uniform(.23, .40) * .49)
            lift = rng.uniform(.23, .37)
            tone = rng.choice((1, 2, 2, 3))
            xx, yy = x + math.cos(a) * rx * spread, y + math.sin(a) * ry * spread
            for j in range(5):
                direction = a + j * math.tau / 5
                data.leaf(xx, yy, z - .023, length * (.84 + .15 * math.sin(direction)), width,
                          lift * (.72 + .42 * stem_height), direction, tone)
        for i in range(flowers):
            a, d = rng.uniform(0, math.tau), math.sqrt(rng.random()) * .92
            xx, yy = x + math.cos(a) * rx * d, y + math.sin(a) * ry * d
            h = z + .67 - .25 * d + rng.uniform(-.015, .131)
            r = rng.uniform(.145, .245)
            stem_x, stem_y = .059 * math.cos(a), .059 * math.sin(a)
            data.branch((xx, yy, z - .037), (xx + stem_x, yy + stem_y, h), .016, .010, 2, 4)
            for height, direction in ((.22, a + .93), (.43, a + 3.61), (.68, a + 5.22)):
                data.leaf(xx + stem_x * height, yy + stem_y * height, z + (h - z) * height,
                          r * (1.48 - .36 * height), r * .34, r * (.55 - .27 * height), direction, 2 if height < .6 else 3)
            bloom(data, xx + stem_x, yy + stem_y, h, r, rng.choice((hue, hue, 5, 6, 7)))

    def tree(data, x, y, z, h, spread, pink=True):
        lean = rng.uniform(-.32, .32)
        low = (x, y, z - .084)
        fork = (x + lean, y - .08, z + h * .48)
        data.branch(low, fork, .17 + h * .033, .128 + h * .018, 0, 9)
        data.branch(fork, (x + lean * .88, y + .17, z + h * .91), .14, .044, 0)
        for i in range(8):
            a = math.tau * i / 8 + rng.uniform(-.20, .20)
            d, dz = spread * rng.uniform(.44, .81), rng.uniform(.62, .91)
            center = (x + lean + math.cos(a) * d, y + math.sin(a) * d, z + h * dz)
            data.branch(fork, center, .084, .031, 0)
            leaf = rng.choice((4, 4, 5, 6)) if pink else rng.choice((1, 2, 2, 3))
            data.oval(*center, spread * .50, spread * .44, spread * rng.uniform(.28, .40), leaf, sides=9, yaw=a)
            for j in range(6):
                ang, s = rng.uniform(0, math.tau), spread * rng.uniform(.19, .43)
                data.oval(center[0] + s * math.cos(ang), center[1] + s * math.sin(ang),
                          center[2] + rng.uniform(-.11, .39) * spread, spread * rng.uniform(.16, .26),
                          spread * rng.uniform(.16, .27), spread * rng.uniform(.11, .21),
                          rng.choice((4, 5, 5, 6, 7)) if pink else rng.choice((1, 2, 3)), sides=7)
            if pink:
                for j in range(10):
                    ang = rng.uniform(0, math.tau)
                    d = spread * rng.uniform(.23, .50)
                    r = spread * rng.uniform(.071, .137)
                    data.oval(center[0] + math.cos(ang) * d, center[1] + math.sin(ang) * d,
                              center[2] + spread * rng.uniform(.08, .42), r, r * .84, r * .71,
                              rng.choice((4, 5, 6, 6)), sides=5)
        data.oval(x + lean * .88, y + .17, z + h * .91, spread * .52, spread * .48, spread * .39, 5 if pink else 3, sides=9)

    def scatter_grass(data, cx, cy, rx, ry, count):
        for i in range(count):
            a, q = rng.uniform(0, math.tau), math.sqrt(rng.random())
            x, y = cx + rx * q * math.cos(a), cy + ry * q * math.sin(a)
            z = ground(x, y) - .008
            for j in range(rng.randint(3, 5)):
                data.grass(x + rng.uniform(-.15, .15), y + rng.uniform(-.15, .15), z,
                           rng.uniform(.15, .40), rng.uniform(0, math.tau), rng.choice((1, 2, 2, 3)))

    def flower_island(tag, side, cx, cy, rx, ry, phase):
        """Build a low, irregular shore and plant on the actual sloping mesh."""
        count = 64
        rings = (1.012, 1, .912, .766, .535, .276, .102)
        heights = (0, .057, .173, .375, .648, .920, 1.02)
        outline = [math.tau * i / count for i in range(count)]

        def location(a, distance):
            coast = 1 + .095 * math.sin(3 * a + phase) + .068 * math.sin(5 * a - phase) + .026 * math.cos(9 * a + phase)
            return (cx + side * rx * coast * distance * math.cos(a),
                    cy + ry * coast * distance * math.sin(a) + distance * .48 * math.cos(2 * a - phase))

        vertices, faces, slots = [], [], []
        for step, (distance, height) in enumerate(zip(rings, heights)):
            for a in outline:
                x, y = location(a, distance)
                texture = .046 * math.sin(3 * a + phase) + .021 * math.cos(7 * a + phase)
                shape = .22 * math.cos(a - phase) + .088 * math.sin(2.5 * a + phase)
                z = height + (0 if not step else texture * (.45 + .06 * step) + shape * (1 - distance) * .88)
                vertices.append((x, y, z))
        faces.append(tuple(reversed(range(count))))
        slots.append(5)
        for step in range(len(rings) - 1):
            lo = step * count
            hi = lo + count
            for i, a in enumerate(outline):
                j = (i + 1) % count
                faces.extend(((lo + i, lo + j, hi + i), (lo + j, hi + j, hi + i)))
                tide = math.sin(a * 5 + phase) + .52 * math.cos(a * 9 - phase)
                if step <= 1:
                    tone = 5 if not step and tide < .28 else 4 if tide > .08 else 3
                elif step == 2:
                    tone = 3 if tide > .21 else 4 if tide < -.84 else 0
                else:
                    tone = 2 if tide > .54 else 1 if tide > -.78 else 0
                slots.extend((tone, tone))
        apex = len(vertices)
        vertices.append((cx + side * .14, cy + .06, 1.066))
        last = apex - count
        for i in range(count):
            faces.append((last + i, last + (i + 1) % count, apex))
            slots.append(2 if i % 6 < 2 else 1)

        terrain = kit.mesh(islands, tag + ' flowering island terrain', vertices, faces)
        terrain.data.materials.clear()
        for material in island_mats:
            terrain.data.materials.append(material)
        for face, slot in zip(terrain.data.polygons, slots):
            face.material_index = slot
            face.use_smooth = slot < 3

        surface = BVHTree.FromPolygons(vertices, faces)

        def height(x, y):
            hit, _, _, _ = surface.ray_cast((x, y, 8), (0, 0, -1), 9)
            return hit.z if hit is not None else None

        flora = PlantMesh()
        # Put the tallest tree beyond the outermost arch sightline.
        crown_angle, crown_distance = (.36, .20) if side < 0 else (-.52, .52)
        for a, d, h, spread, pink in ((crown_angle, crown_distance, 5.03, 2.08, True), (4.92, .63, 3.76, 1.49, True),
                                       (5.78, .54, 3.21, 1.31, True), (1.94, .60, 2.76, 1.13, False)):
            x, y = location(a + phase * .37, d)
            tree(flora, x, y, height(x, y), h * (1.04 if side == -1 else 1), spread, pink)

        for i in range(20):
            a = (i + rng.uniform(-.36, .36)) * math.tau / 20
            x, y = location(a, rng.uniform(.48, .797))
            z = height(x, y)
            bedding(flora, x, y, z - .045, rng.uniform(.49, .83), rng.uniform(.37, .60),
                    rng.randint(10, 18), rng.choice((4, 5, 6, 7)))

        for _ in range(420):
            a, d = rng.uniform(0, math.tau), math.sqrt(rng.random()) * .87
            x, y = location(a, d)
            for _ in range(rng.randint(2, 4)):
                u, v = x + rng.uniform(-.13, .13), y + rng.uniform(-.13, .13)
                z = height(u, v)
                if z is not None and z > .12:
                    flora.grass(u, v, z - .012, rng.uniform(.16, .43), rng.uniform(0, math.tau), rng.choice((1, 2, 2, 3)))

        for i in range(36):
            a = (i + rng.uniform(-.42, .42)) * math.tau / 36
            x, y = location(a, rng.uniform(.872, 1.029))
            z = height(x, y) or .029
            s = rng.uniform(.19, .66)
            if i % 7 == 0:
                s *= 1.44
            flora.oval(x, y, max(.036, z), s * rng.uniform(.87, 1.34), s * rng.uniform(.53, .97),
                       s * rng.uniform(.40, .66), rng.choice((9, 10, 10, 11)), sides=6, yaw=a + phase)
        flora.finish(kit, plants, tag + ' island flowering trees, meadow and shore rocks', leaf_mats + rock_mats)

    def palace_wing(tag, side):
        center_y = gallery_center(side)

        stations = (29.65, 31.72, 34.88, 38.10, 41.27, 44.56, 46.14)
        widths = (3.80, 4.45, 4.5, 3.99, 4.12, 3.91, 2.57)
        sections = (-1, -.84, -.59, -.37, 0, .36, .62, .83, 1)
        vertices, faces, shades = [], [], []
        for ix, (x, width) in enumerate(zip(stations, widths)):
            for j, t in enumerate(sections):
                coast_z = .095 + .073 * math.sin(ix * 1.54 + side * .7 + .4 * j)
                hill = min(1, (1 - abs(t)) / .41) ** 1.34
                variation = .18 * math.sin(ix * 1.4 + j) * (abs(t) if abs(t) > .37 else 0)
                vertices.append((side * x, center_y + width * t + .29 * math.sin(ix * 1.73 + .82 * j),
                                 max(.061, coast_z + hill * (gallery_grade(x) - .20 - coast_z) + variation)))
        per_row = len(sections)
        for i in range(len(stations) - 1):
            for j in range(per_row - 1):
                a, b = i * per_row + j, (i + 1) * per_row + j
                faces.extend(((a, b, a + 1), (a + 1, b, b + 1)))
                tone = 4 if j in (0, 7) and (i + j) % 3 else 3 if j in (0, 7) else (i + j) % 3
                shades.extend((tone, tone))
        boundary = list(range(per_row)) + [i * per_row + per_row - 1 for i in range(1, len(stations))]
        boundary += [len(vertices) - 1 - j for j in range(1, per_row)]
        boundary += [i * per_row for i in range(len(stations) - 2, 0, -1)]
        floor_start = len(vertices)
        vertices.extend((vertices[i][0], vertices[i][1], .006) for i in boundary)
        faces.append(tuple(range(floor_start, len(vertices))))
        shades.append(5)
        for i, a in enumerate(boundary):
            j = (i + 1) % len(boundary)
            faces.append((a, boundary[j], floor_start + j, floor_start + i))
            shades.append(5)
        neck = kit.mesh(islands, tag + ' continuous grassy island shore', vertices, faces)
        neck.data.materials.clear()
        for material in island_mats:
            neck.data.materials.append(material)
        for face, index in zip(neck.data.polygons, shades):
            face.material_index = index
            face.use_smooth = index < 3

        # The lawn and rock contours carry through beneath the open gallery floor.
        runway = (30.70, 31.60, 34.72, 37.84, 40.96, 44.08, 44.86)
        slab = [[(side * x, center_y + off, z) for off, z in
                 ((-1.78, .55), (1.78, .55), (1.74, gallery_grade(x) - .16), (.0, gallery_grade(x)), (-1.74, gallery_grade(x) - .16))]
                for x in runway]
        finish(kit.shell(arcades, tag + ' sloping terrace walk', slab), stone)

        palette = [bpy.data.materials['MAT_Crystal_' + name] for name in ('IceBlue', 'Lavender', 'Rose', 'Clear')]
        def cap(x):
            return gallery_grade(x) + 6.10

        for row, depth in enumerate((-1.109, 1.120), 1):
            y = center_y + depth
            for i, (a, b) in enumerate(zip(gallery_piers, gallery_piers[1:]), 1):
                x = (a + b) / 2
                z = gallery_grade(x)
                inner = kit.pointed(1.215, z - .10, z + 3.39, z + 5.15)
                outer = [(1.542 * t / 1.215, z - .23 if j in (0, len(inner) - 1) else cap(x) - .029 * side * t)
                         for j, (t, _) in enumerate(inner)]
                name = f'{tag} open gallery row {row} bay {i}'
                arch_band(arcades, name + ' limestone vault', side * x, y, inner, outer, (-.327, .327), stone)
                rim0 = kit.pointed(1.141, z + .028, z + 3.31, z + 5.041)
                rim1 = kit.pointed(1.309, z - .021, z + 3.48, z + 5.305)
                arch_band(arcades, name + ' pearl archivolt', side * x, y, rim0, rim1, (-.424, -.310), coping)
                rim2 = kit.pointed(1.267, z + .065, z + 3.447, z + 5.259)
                rim3 = kit.pointed(1.324, z + .037, z + 3.49, z + 5.324)
                arch_band(arcades, name + ' champagne edging', side * x, y, rim2, rim3, (-.458, -.397), champagne)
            for i, x in enumerate(gallery_piers, 1):
                z = gallery_grade(x)
                outer = i in (1, len(gallery_piers))
                r = .54 if outer else .405
                name = f'{tag} open gallery row {row} pier {i}'
                finish(kit.loft(arcades, name + ' bundled limestone column', side * x, y,
                               [(z - .17, r * 1.33), (z + .23, r * 1.35), (z + .43, r), (z + 5.62, r * .91),
                                (z + 5.91, r * 1.34), (z + 6.24, r * 1.22)], sides=8), coping)
                finish(kit.loft(arcades, name + ' capital neck', side * x, y,
                               [(z + 5.68, r * 1.12), (z + 5.82, r * 1.41), (z + 6.003, r * 1.28)], sides=8), champagne)
                if outer or i == 3:
                    crown = z + (10.24 if outer and row == 1 else 8.12 if outer else 7.92)
                    finish(kit.loft(arcades, name + ' crystal pinnacle', side * x, y,
                                   [(z + 6.12, r * .99), (z + 6.54, r * .83),
                                    (z + 7.03, r * .63), (crown - .67, r * .33)], tip=crown, sides=6), palette[(i + row + (side == 1)) % 4])

        landscape = PlantMesh()
        hills = BVHTree.FromPolygons(vertices, faces)
        for i in range(170):
            x = rng.uniform(35.1, 44.84)
            y = center_y + rng.choice((-1, 1)) * rng.uniform(1.97, 3.79)
            if y < center_y and abs(x - outer_bay) < 1.23:
                continue
            hit, _, _, _ = hills.ray_cast((side * x, y, 9), (0, 0, -1), 10)
            if hit is None or hit.z < .18:
                continue
            for j in range(3):
                u, v = side * x + rng.uniform(-.11, .11), y + rng.uniform(-.11, .11)
                at, _, _, _ = hills.ray_cast((u, v, 9), (0, 0, -1), 10)
                if at is not None:
                    landscape.grass(u, v, at.z - .012, rng.uniform(.16, .38), rng.random() * math.tau, rng.choice((1, 2, 3)))
            if i % 11 == 0:
                bloom(landscape, side * x, y, hit.z + .09, rng.uniform(.14, .22), rng.choice((4, 5, 6)))
        landscape.finish(kit, plants, tag + ' flowering shore beneath crystal gallery', leaf_mats)

    lamps, lights = [], []

    def lantern(name, x, y, mid, size, hang=None, light=False):
        z = mid
        r = size * .37
        if hang is not None:
            stem(lighting, name + ' suspension', (x, y, z + .62 * size), (x, y, hang), .029, .021, champagne, 6)
        finish(kit.loft(lighting, name + ' housing glass', x, y,
                       [(z - .50 * size, .47 * r), (z - .34 * size, r), (z + .25 * size, r),
                        (z + .42 * size, .56 * r)], sides=6), lamp_glass)
        lamps.append(finish(kit.loft(lighting, name + ' warm source', x, y,
                                   [(z - .28 * size, r * .23), (z + .23 * size, r * .24)], sides=6), bulb))
        for i in range(6):
            a = math.pi / 8 + i * math.tau / 6
            u, v = x + r * math.cos(a), y + r * math.sin(a)
            stem(lighting, f'{name} cage bar {i + 1}', (u, v, z - .35 * size), (u, v, z + .26 * size),
                 .037 * size, .037 * size, champagne, 6)
        for suffix, dz, rr in (('foot', -.39, 1.01), ('crown', .275, 1.04)):
            finish(kit.loft(lighting, name + ' ' + suffix, x, y,
                           [(z + (dz - .055) * size, r * rr * .79), (z + dz * size, r * rr),
                            (z + (dz + .057) * size, r * rr * .88)], sides=6), champagne)
        finish(kit.loft(lighting, name + ' roof', x, y,
                       [(z + .309 * size, r * 1.009), (z + .36 * size, r * 1.067),
                        (z + .60 * size, r * .33), (z + .66 * size, r * .26)], sides=6), champagne)
        if light:
            wx = 1.30 * x + math.copysign(.125 * max(abs(x) - 9, 0), x)
            lights.append((wx, y * 1.15 - .23, z * 1.34))

    def standing_lamp(name, x, y, base):
        finish(kit.loft(lighting, name + ' stone and brass standard', x, y,
                       [(base - .04, .32), (base + .16, .37), (base + .35, .23), (base + 1.51, .104),
                        (base + 1.68, .15), (base + 1.87, .22)], sides=9), champagne)
        lantern(name, x, y, base + 2.16, .75, light=True)

    def dress_entrance_stairs():
        rails = collection('MAIN_STAIR_BALUSTRADES')
        profile = kit.stair_rail_profile
        start, end = profile[0][0], profile[-1][0]
        newels = (start, (profile[1][0] + profile[2][0]) / 2, (profile[3][0] + profile[4][0]) / 2, end)

        def slope_height(y):
            (a, lower), (b, upper) = next((l, r) for l, r in zip(profile, profile[1:]) if l[0] <= y <= r[0])
            return lower + (upper - lower) * (y - a) / (b - a)

        for side, tag in ((-1, 'West'), (1, 'East')):
            def rail_x(y):
                return side * (kit.stair_edge(y) - .39)

            for name, height, radius in (('handrail', .95, .071), ('lower brass rail', .325, .045)):
                points = [Vector((rail_x(y), y, z + height)) for y, z in profile]
                rings = []
                for i, p in enumerate(points):
                    axis = (points[min(len(points) - 1, i + 1)] - points[max(0, i - 1)]).normalized()
                    side_axis = axis.cross(Vector((0, 0, 1))).normalized()
                    up = side_axis.cross(axis)
                    rings.append([p + radius * (side_axis * math.cos(a) + up * math.sin(a))
                                  for a in (math.tau * j / 10 for j in range(10))])
                finish(kit.shell(rails, f'{tag} main stair {name}', rings), champagne)

            for i in range(1, 25):
                y = start + (end - start) * i / 25
                if min(abs(y - position) for position in newels) < .43:
                    continue
                x, base, cap = rail_x(y), kit.stair_height(y), slope_height(y) + .92
                name = f'{tag} main stair baluster {i}'
                finish(kit.loft(rails, name, x, y,
                               [(base - .026, .124), (base + .06, .132), (base + .16, .086), (base + .30, .114),
                                (base + .47, .071), (cap - .075, .084), (cap, .102)], sides=8), coping)
                finish(kit.loft(rails, name + ' gold collar', x, y,
                               [(cap - .096, .080), (cap - .071, .108), (cap - .021, .112)], sides=8), champagne)

            for i, y in enumerate(newels, 1):
                x, base, cap = rail_x(y), kit.stair_height(y), slope_height(y) + .95
                name = f'{tag} main stair crystal lantern {i}'
                finish(kit.loft(rails, name + ' pearl newel', x, y,
                               [(base - .044, .199), (base + .105, .225), (base + .20, .167),
                                (cap - .22, .129), (cap - .055, .173), (cap + .16, .218)], sides=8), coping)
                finish(kit.loft(rails, name + ' gilt crown', x, y,
                               [(cap + .10, .185), (cap + .132, .246), (cap + .225, .196)], sides=8), champagne)
                lantern(name, x, y, cap + .50, .79, light=True)

    def lakefront_plaza():
        # A single low apron runs beneath the aisle and reaches both wing gardens.
        outline = [
            (0, -44.59), (5.6, -44.59), (10.0, -44.82), (12.9, -45.86), (16.0, -45.21),
            (18.8, -43.37), (21.7, -42.34), (25.6, -43.03), (28.8, -41.06), (30.7, -38.36),
            (33.2, -37.18), (36.1, -36.91), (38.8, -33.95), (40.8, -31.15), (43.8, -30.09),
            (46.7, -27.25), (47.3, -23.32), (49.55, -19.6), (49.10, -15.83), (49.0, -11.45),
            (45.1, -9.45), (36.4, -8.8), (27.4, -10.3), (15.3, -11.95), (0, -12.24),
            (-15.3, -11.95), (-27.4, -10.3), (-36.4, -8.8), (-45.1, -9.45), (-48.9, -11.2),
            (-49.62, -16.2), (-47.64, -18.8), (-47.12, -21.14), (-46.62, -24.68), (-43.65, -27.84),
            (-40.8, -29.73), (-39.84, -32.72), (-36.92, -35.57), (-33.10, -36.88), (-30.15, -36.96),
            (-27.04, -38.14), (-24.83, -41.0), (-21.26, -42.60), (-17.71, -43.15), (-14.10, -42.99),
            (-11.25, -44.09), (-8.6, -45.2), (-5.6, -44.59),
        ]
        outline = kit.rounded_outline(outline)

        def rim(scale, z, uneven=0):
            result = []
            for x, y in outline:
                drift = .52 * math.sin(x * .47 + y * .53) + .48 * math.sin(y * .94 - x * .27)
                taper = min(1, max(0, (abs(x) - 5.7) / 6.4))
                width = scale + uneven * drift * taper
                result.append((x * width, -23 + (y + 23) * width, z))
            return result

        lawn_height = .129
        bank_mesh = kit.shell(plaza, 'Lakefront plaza shallow limestone foundation',
                              [rim(scale, z, .003) for scale, z in ((1.012, .004), (1.009, .039), (1.001, .079), (.995, .108))])
        bank_mesh.data.materials.clear()
        for material in (island_mats[3], island_mats[4], island_mats[5], island_mats[0]):
            bank_mesh.data.materials.append(material)
        for face in bank_mesh.data.polygons:
            center = bank_mesh.location + face.center
            dapple = math.sin(center.x * .31 + center.y * .82) + .63 * math.cos(center.x * .73 - center.y * .35)
            if len(face.vertices) > 4:
                face.material_index = 3 if face.normal.z > 0 else 2
            elif center.z < .077:
                face.material_index = 2 if dapple < .22 else 1
            else:
                face.material_index = 0 if dapple > .45 else 1 if dapple < -.63 else 3
        grassy_rim = rim(.982, lawn_height, .007)
        finish(kit.shell(islands, 'Continuous lakefront plaza lawn', [rim(.986, .100, .006), grassy_rim]), sod)

        # Scattered low stones break up the wet edge without a continuous masonry border.
        stones = PlantMesh()
        for i, (x, y, _) in enumerate(rim(1.004, .067, .004)):
            if abs(x) < 6.7 or y > -14.8 or i % 6 not in (0, 1):
                continue
            seed = (math.sin(i * 14.7) + 1) / 2
            radius = .085 + .195 * seed
            stones.oval(x, y, .046 + .034 * seed, radius * (1.18 + seed * .45), radius * .87,
                        radius * (.27 + seed * .27), (0, 1, 1, 2)[i % 4], sides=7, yaw=i * .61)
        stones.finish(kit, plants, 'Natural lake edge shingle and small rocks', rock_mats)

        first, last = kit.bridge_y(1) - .17, kit.stair_start + .24

        def aisle_half(y):
            return 4.48 + 2.38 * (y - first) / (last - first)

        def aisle_section(a, b, front, back, z):
            return [(u * aisle_half(y), y, z) for u, y in ((a, front), (b, front), (b, back), (a, back))]

        finish(kit.shell(plaza, 'Crystal aisle pearl bedding',
                         [aisle_section(-1, 1, first, last, z) for z in (.102, .145)]), coping)
        tile_mats = [surface(bpy.data.materials.new('Wedding aisle • ' + name), color, .19, .22, 1.46)
                     for name, color in (('moonstone', 'D5E5F5'), ('blue crystal', '93CBE6'),
                                         ('lavender crystal', 'BAACDD'), ('pearl crystal', 'EEE7F2'))]
        beacon_crystal = surface(bpy.data.materials.new('Wedding aisle • luminous crystal'), 'C3D9FF', .17, .40, 1.46, .30)
        tile_rows = 8
        for row in range(tile_rows):
            front = first + (last - first) * row / tile_rows + .012
            back = first + (last - first) * (row + 1) / tile_rows - .012
            columns = (-.945, -.76, -.48, 0, .48, .76, .945) if row % 2 == 0 else (-.945, -.76, -.29, .29, .76, .945)
            for column, (a, b) in enumerate(zip(columns, columns[1:])):
                stripe = column in (0, len(columns) - 2)
                tile = tile_mats[1 + row % 2] if stripe else tile_mats[0 if (row + column) % 3 else 3]
                finish(kit.shell(plaza, f'Crystal aisle tile {row + 1}-{column + 1}',
                                 [aisle_section(a + .004, b - .004, front, back, z) for z in (.143, .167)]), tile)

        for a, b, tag in ((-.975, -.95, 'West'), (.95, .975, 'East')):
            finish(kit.shell(plaza, tag + ' crystal aisle champagne inlay',
                             [aisle_section(a, b, first + .03, last - .07, z) for z in (.140, .172)]), champagne)

        # The ring inlay shares the entrance's wedding-ring motif.
        center_y = (first + last) / 2
        for side in (-1, 1):
            segments = 48
            lift = .006 if side == 1 else 0
            rings = [[(side * .66 + r * math.cos(i * math.tau / segments), center_y + r * math.sin(i * math.tau / segments), z)
                      for i in range(segments)] for z in (.157 + lift, .177 + lift) for r in (.93, 1.027)]
            faces = []
            for i in range(segments):
                j = (i + 1) % segments
                n = segments
                faces.extend(((i, j, n + j, n + i), (2 * n + i, 3 * n + i, 3 * n + j, 2 * n + j),
                              (i, 2 * n + i, 2 * n + j, j), (n + i, n + j, 3 * n + j, 3 * n + i)))
            finish(kit.mesh(plaza, f'Wedding aisle ring inlay {side}', sum(rings, []), faces), champagne)
        for y in (first + 1.15, first + 2.85, last - 2.57, last - .91):
            finish(kit.loft(plaza, f'Crystal aisle rhombus {y:.2f}', 0, y,
                            [(.164, .245), (.179, .245)], sides=4, rotation=0, squash=1.55), champagne)

        turf = BVHTree.FromPolygons(grassy_rim, [tuple(range(len(outline)))])
        for side, tag in ((-1, 'West'), (1, 'East')):
            center_y = gallery_center(side)
            steps, run = 6, .405
            stair_foot = center_y - 4.35 - steps * run
            stair_back = center_y - 1.53
            profile = [(stair_foot, 0)]
            for i in range(steps):
                y = stair_foot + i * run
                fraction = (i + 1) / steps
                profile.extend(((y, fraction), (y + run, fraction)))
            profile.extend(((stair_back, 1), (stair_back, 0)))
            finish(kit.shell(plaza, tag + ' outer gallery stairs',
                             [[(side * x, y, lawn_height + (gallery_grade(x) - .140 - lawn_height) * t if t else .005)
                               for y, t in profile] for x in (outer_bay - 1.08, outer_bay + 1.08)]), stone)

            path_start, path_front = 6.10, -40.34
            def walk(t):
                return (side * (path_start + (outer_bay - path_start) * t),
                        path_front + (stair_foot - .59 - path_front) * t + .83 * math.sin(math.pi * t))

            for i in range(28):
                x, y = walk(i / 27)
                ellipse(plaza, f'{tag} wing path stone {i + 1}', x, y, .68, .51,
                        [(lawn_height - .026, .91), (lawn_height + .024, 1), (lawn_height + .047, .93)], coping)

            flora = PlantMesh()
            for i in range(820):
                x, y = side * rng.uniform(6.5, 48.9), rng.uniform(-43.95, -16.2)
                t = min(max((abs(x) - path_start) / (outer_bay - path_start), 0), 1)
                near_wing_path = abs(y - walk(t)[1]) < .64 and abs(x) < outer_bay + .64
                if abs(x) < aisle_half(y) + .58 or near_wing_path:
                    continue
                for _ in range(3):
                    u, v = x + rng.uniform(-.18, .18), y + rng.uniform(-.18, .18)
                    if turf.ray_cast((u, v, 1), (0, 0, -1), 2)[0] is not None:
                        flora.grass(u, v, lawn_height - .018, rng.uniform(.09, .29), rng.uniform(0, math.tau), rng.choice((1, 2, 2, 3)))
            for x, y, size, spread, pink in ((10.35, -42.04, 2.31, 1.30, True), (17.1, -37.95, 2.92, 1.44, True),
                                             (27.3, -35.11, 2.59, 1.32, False), (33.8, -31.19, 3.28, 1.59, True),
                                             (39.05, -25.1, 2.92, 1.45, True)):
                y += side * .26
                tree(flora, side * x, y, lawn_height, size, spread, pink)
            for i, (x, y, rx, ry) in enumerate(((7.25, -42.64, .88, .65), (11.6, -41.5, 1.39, .73), (16.3, -38.95, 1.42, .77),
                                                (20.15, -33.4, 1.41, .77), (24.8, -30.5, 1.05, .82), (25, -35.33, 1.70, .84),
                                                (30.0, -32.63, 1.79, .83), (32.55, -27.75, 1.12, .76), (36.45, -28.19, 1.55, .88),
                                                (40.8, -25.61, 1.18, .80), (45.3, -20.22, 1.13, .64), (47.02, -16.9, .90, .63))):
                bedding(flora, side * x, y, lawn_height, rx, ry, 22, (5, 6, 4, 7)[i % 4])
            flora.finish(kit, plants, tag + ' plaza garden grasses and flowers', leaf_mats)

            for i, y in enumerate((first + 1.65, first + 7.38, last - 1.21), 1):
                x = side * (aisle_half(y) + .75)
                name = f'{tag} aisle crystal beacon {i}'
                finish(kit.loft(plaza, name + ' gilt plinth', x, y,
                               [(.11, .32), (.19, .34), (.29, .28), (.44, .24)], sides=8), champagne)
                finish(kit.loft(plaza, name + ' faceted crystal', x, y,
                               [(.38, .14), (.55, .24), (.93, .184)], tip=1.34, sides=6), beacon_crystal)
            standing_lamp(tag + ' outer gallery stair lantern', (outer_bay + 1.56) * side, stair_foot - .43, lawn_height)

    def stair_meadow(tag, side):
        start, end = -35.75, -15.90
        stations = 46
        sections = (0, .08, .18, .30, .43, .55, .66, .77, .86, .94, 1)

        def width(y):
            t = (y - start) / (end - start)
            return 2.48 + 6.05 * math.sin(math.pi * t) ** .85 + 3.98 * t + .36 * math.sin(y * .73 + side)

        vertices, faces, shades = [], [], []
        for i in range(stations):
            y = start + (end - start) * i / (stations - 1)
            treads = [kit.stair_height(y + d) for d in (-.88, -.44, 0, .44, .88)]
            crest = max(.089, min(treads[2] - .15, sum(treads) / len(treads) - .40))
            tide = .038 + .011 * math.sin(y * 1.1 + side)
            for q in sections:
                falloff = min(1, max(0, (q - .43) / .57))
                roll = 1 - falloff * falloff * (3 - 2 * falloff)
                texture = .082 * math.sin(y * .75 + 8 * q + side) * math.sin(math.pi * q) * min(1, crest)
                x = side * (kit.stair_edge(y) - .22 + width(y) * q)
                vertices.append((x, y, tide + (crest - tide) * roll + texture * roll))

        per_row = len(sections)
        for i in range(stations - 1):
            for j in range(per_row - 1):
                a, b = i * per_row + j, (i + 1) * per_row + j
                faces.extend(((a, b, a + 1), (a + 1, b, b + 1)))
                patch = math.sin(i * .26 + j * .53 + side) + .46 * math.sin(i * .51 - j * .7)
                tone = 2 if patch > .24 else 1
                shades.extend((tone, tone))
        boundary = list(range(per_row)) + [i * per_row + per_row - 1 for i in range(1, stations)]
        boundary += [len(vertices) - 1 - j for j in range(1, per_row)]
        boundary += [i * per_row for i in range(stations - 2, 0, -1)]
        floor = len(vertices)
        vertices.extend((vertices[i][0], vertices[i][1], .008) for i in boundary)
        faces.append(tuple(range(floor, len(vertices))))
        shades.append(5)
        for i, a in enumerate(boundary):
            j = (i + 1) % len(boundary)
            faces.append((a, boundary[j], floor + j, floor + i))
            shades.append(5)

        lawn = kit.mesh(islands, tag + ' continuous staircase lawn', vertices, faces)
        lawn.data.materials.clear()
        for material in island_mats:
            lawn.data.materials.append(material)
        for face, shade in zip(lawn.data.polygons, shades):
            face.material_index = shade
            face.use_smooth = shade < 3
        surface_tree = BVHTree.FromPolygons(vertices, faces)

        def grade(x, y):
            hit, _, _, _ = surface_tree.ray_cast((x, y, 8), (0, 0, -1), 9)
            return None if hit is None else hit.z

        meadow = PlantMesh()
        for i in range(545):
            y = rng.uniform(start + .12, end - .20)
            x = side * (kit.stair_edge(y) - .22 + width(y) * rng.uniform(.05, .92))
            for _ in range(3):
                u, v = x + rng.uniform(-.16, .16), y + rng.uniform(-.16, .16)
                z = grade(u, v)
                if z is not None and z > .064:
                    meadow.grass(u, v, z - .016, rng.uniform(.11, .31), rng.uniform(0, math.tau), rng.choice((1, 2, 2, 3)))

        drifts = [(y, 1.05 + .22 * math.sin(i * 1.2 + side), .70, .65, 15, (5, 6, 4, 7)[i % 4])
                  for i, y in enumerate(-34.84 + 1.16 * j for j in range(15))]
        drifts += [(-32.45, 2.65, 1.06, .87, 28, 6), (-28.78, 4.55, 1.62, .99, 43, 4),
                   (-25.15, 4.40, 1.54, 1.13, 39, 7), (-21.85, 3.97, 1.38, .84, 34, 6),
                   (-19.02, 2.67, 1.16, .89, 31, 5), (-16.94, 1.10, .66, .54, 16, 4)]
        for y, offset, rx, ry, count, hue in drifts:
            for i in range(count):
                a, d = rng.uniform(0, math.tau), math.sqrt(rng.random())
                v = y + math.sin(a) * d * ry
                u = side * (kit.stair_edge(v) + offset + math.cos(a) * d * rx)
                z = grade(u, v)
                if z is not None:
                    h = rng.uniform(.18, .49)
                    meadow.branch((u, v, z - .033), (u + .024, v + .018, z + h), .029, .014, 3, 4)
                    leaf_tone = rng.choice((1, 2, 3))
                    meadow.leaf(u + .010, v + .007, z + h * .34, .224, .058, .102, a, leaf_tone)
                    meadow.leaf(u + .015, v + .012, z + h * .51, .173, .044, .065, a + 2.24, leaf_tone)
                    bloom(meadow, u + .024, v + .018, z + h, rng.uniform(.113, .197), hue if i % 4 else 6)

        for y, margin, size, spread, pink in ((-30.33, 3.22, 2.62, 1.35, True),
                                             (-25.91, 4.86, 3.28, 1.43, False),
                                             (-18.77, 3.60, 3.37, 1.48, True)):
            y += .37 * side
            x = side * (kit.stair_edge(y) + margin + .20 * side)
            tree(meadow, x, y, grade(x, y), size, spread, pink)
        meadow.finish(kit, plants, tag + ' grass wildflowers and trees along staircase', leaf_mats)

    def arch_ring(name, x, y, half, base, variant):
        inner = kit.pointed(half, base, base + 2.81, base + 4.14)
        outer = kit.pointed(half + .34, base - .095, base + 3.01, base + 4.56)
        count = len(inner)
        faces = []
        for i in range(count - 1):
            j = i + 1
            faces.extend(((i, j, count + j, count + i), (2 * count + i, 3 * count + i, 3 * count + j, 2 * count + j),
                          (i, 2 * count + i, 2 * count + j, j), (count + i, count + j, 3 * count + j, 3 * count + i)))
        faces.extend((i, count + i, 3 * count + i, 2 * count + i) for i in (0, count - 1))
        vertices = [(x + u, y + d, z) for d in (-.285, .292) for edge in (inner, outer) for u, z in edge]
        finish(kit.mesh(arches, name + ' open pointed arch', vertices, faces), stone)
        outlines = [[(a + (b - a) * t, z0 + (z1 - z0) * t + (.024 if i in (0, count - 1) else 0))
                     for i, ((a, z0), (b, z1)) in enumerate(zip(inner, outer))]
                    for t in (.61, .88)]
        edge_vertices = [(x + u, y + d, z) for d in (-.338, -.266) for outline in outlines for u, z in outline]
        finish(kit.mesh(arches, name + ' champagne arch piping', edge_vertices, faces), champagne)
        for side in (-1, 1):
            px = x + side * (half + .166)
            for j, (a, r, material) in enumerate(((.05, .38, coping), (.29, .292, champagne), (2.72, .29, champagne))):
                finish(kit.loft(arches, f'{name} pier moulding {side} {j}', px, y,
                               [(base + a - .10, r * .92), (base + a, r), (base + a + .10, r * .92)], sides=10), material)
        lantern(name + ' crystal pendant', x, y - .030, base + 3.10, .89, base + 4.35, light=variant == 0)

    def drape(name, x, y, span, z, sag, rotation=0):
        n = 32
        width_steps = 6
        points = []
        c, s = math.cos(rotation), math.sin(rotation)
        for layer, depth in enumerate((-.023, .023)):
            for i in range(n + 1):
                t = i / n
                for j in range(width_steps + 1):
                    v = j / width_steps
                    valley = math.sin(math.pi * t) ** 1.14
                    fold = math.sin(math.tau * v * 2.95 + .66 * t)
                    u, d = span * (t - .5), depth - .12 * valley + .08 * fold
                    points.append((x + u * c - d * s, y + u * s + d * c,
                                   z - sag * valley - (.15 + .48 * valley) * v + .034 * fold))
        w = width_steps + 1
        amount = len(points) // 2
        faces = []
        for i in range(n):
            for j in range(width_steps):
                a = i * w + j
                f = (a, a + 1, a + w + 1, a + w)
                faces.extend((f, tuple(amount + p for p in reversed(f))))
        perimeter = list(range(w)) + [i * w + width_steps for i in range(1, n + 1)]
        perimeter += [n * w + j for j in range(width_steps - 1, -1, -1)] + [i * w for i in range(n - 1, 0, -1)]
        faces.extend((a, b, b + amount, a + amount) for a, b in zip(perimeter, perimeter[1:] + perimeter[:1]))
        result = finish(kit.mesh(fabric, name, points, faces), silk)
        for poly in result.data.polygons:
            poly.use_smooth = True

    def build_lake_overlook():
        z = overlook_floor
        # Both ends tuck into the existing upper plinth. The exposed arc faces the lake.
        shore = [
            (-16.7, 16.9), (-23.1, 15.8), (-27.1, 17.7), (-28.5, 24.0), (-28.1, 30.0),
            (-25.5, 35.5), (-21.2, 39.1), (-14.6, 41.2), (-7.3, 42.1), (0, 42.5),
            (8.5, 42.04), (15.9, 40.6), (22.1, 38.4), (26.0, 34.9), (28.35, 29.0),
            (28.6, 23.1), (26.8, 17.3), (23.1, 15.75), (16.7, 16.9),
        ]
        outline = kit.rounded_outline(shore + [(0, 16.4)])

        def rim(scale, height):
            return [(p.x * scale, 25 + (p.y - 25) * scale, height) for p in outline]

        wall = mat('Overlook • warm limestone ashlar', 'C7B4AE', .69)
        tile = mat('Overlook • satin pearl paving', 'E3DBD0', .50)
        pearl_blue = surface(bpy.data.materials.new('Overlook • pale blue crystal pavement'), 'B6CADA', .28, .19, 1.48)
        ice, lilac, rose, clear = [bpy.data.materials['MAT_Crystal_' + name] for name in ('IceBlue', 'Lavender', 'Rose', 'Clear')]
        finish(kit.shell(overlook, 'Lake overlook continuous retaining foundation',
                         [rim(scale, level) for scale, level in ((1.018, .028), (1.018, .27), (1.002, .468),
                                                                 (.986, .67), (.986, 4.50), (1.000, 4.77), (.998, 4.956))]), wall)
        finish(kit.shell(overlook, 'Lake overlook lower stone stringcourse',
                         [rim(scale, level) for scale, level in ((.981, .94), (.994, .975), (.994, 1.10), (.981, 1.137))]), stone)
        finish(kit.shell(overlook, 'Lake overlook walkable terrace',
                         [rim(scale, level) for scale, level in ((.997, 4.908), (1.007, 4.991), (.999, z))]), tile)

        edge = [Vector((p.x * .977, 25 + (p.y - 25) * .977)) for p in outline[2:len(shore)*5 - 2]]
        # Continue the end returns across the overlap at each old coping wall.
        edge.insert(0, Vector((-12.35, 16.86)))
        edge.append(Vector((12.35, 16.86)))

        def edging(owner, name, edge, level, width, height, material, trim=0):
            path = [edge[0].lerp(edge[1], trim), *edge[1:-1], edge[-1].lerp(edge[-2], trim)]
            rings = []
            for i, p in enumerate(path):
                change = path[min(i + 1, len(path) - 1)] - path[max(0, i - 1)]
                n = Vector((-change.y, change.x)).normalized()
                rings.append([(p.x + n.x * offset * width, p.y + n.y * offset * width, p.z + level + lift * height)
                              for offset, lift in ((-.76, 0), (-1, .21), (-1, .76), (-.69, 1),
                                                   (.69, 1), (1, .76), (1, .21), (.76, 0))])
            finish(kit.shell(owner, name, rings), material)

        def chain(points):
            distances = [0.]
            for left, right in zip(points, points[1:]):
                distances.append(distances[-1] + (right - left).length)

            def at(length):
                segment = min(bisect_right(distances, length) - 1, len(points) - 2)
                a, b = distances[segment:segment + 2]
                return points[segment].lerp(points[segment + 1], (length - a) / (b - a))

            def section(start, end):
                return [at(start), *(p for d, p in zip(distances, points) if start + 1e-6 < d < end - 1e-6), at(end)]

            return distances, at, section

        def fence(owner, prefix, path, suffix='', height=1., tread_height=None):
            if tread_height is None:
                edging(owner, prefix + ' continuous pearly rail foot' + suffix, path, -.029, .175, .136, coping)
            edging(owner, prefix + ' continuous stone handrail' + suffix, path, .730 * height, .181, .139, coping)
            edging(owner, prefix + ' continuous champagne handrail bead' + suffix, path,
                   .856 * height, .112, .051, champagne, .065)
            distances, at, _ = chain(path)
            count = math.ceil(distances[-1] / .97)
            for i in range(count + 1):
                p = at(i * distances[-1] / count)
                head = .19 if i % 9 == 0 or i == count else .106
                foot = p.z + .083 if tread_height is None else tread_height(p) - .022
                top = p.z + .758 * height
                finish(kit.loft(owner, f'{prefix} carved railing baluster {i + 1}{suffix}', p.x, p.y,
                                [(foot + (top - foot) * ((a - .083) / .675), head * r)
                                 for a, r in ((.083, 1.21), (.17, 1.13), (.22, .74),
                                  (.35, .99), (.48, .72), (.66, .72), (.758, 1.02))], sides=10), stone)

        satellites = collection('DETACHED_LAKE_PAVILIONS')
        links = collection('PAVILION_LAKE_FOOTBRIDGES')
        distances, _, terrace_section = chain(edge)
        bridge_half = 1.29
        connections = []
        for tag, near, center in (
            ('West island', Vector((-20.67, 38.76)), Vector((-41.6, 54.6))),
            ('East island', Vector((21.58, 38.1)), Vector((42.75, 54.8))),
        ):
            closest = min(range(1, len(edge) - 1), key=lambda i: (edge[i] - near).length_squared)
            mouth = edge[closest]
            axis = (center - mouth).normalized()
            tangent = (edge[closest + 1] - edge[closest - 1]).normalized()
            cut = (bridge_half + .145) / abs(axis.cross(tangent))
            connections.append((tag, mouth, center, axis, distances[closest] - cut, distances[closest] + cut))
        openings = [(a, b) for _, _, _, _, a, b in connections]
        for i, (a, b) in enumerate(zip((0, *(end for _, end in openings)), (*(start for start, _ in openings), distances[-1]))):
            fence(overlook, 'Overlook', [Vector((p.x, p.y, z)) for p in terrace_section(a, b)], '' if i == 0 else f' segment {i + 1}')

        # A level connection leads from the chapel to the open viewing apron.
        first, last = 17.55, 37.91
        finish(kit.box(overlook, 'Rear procession gallery pearl pavement', 0, (first + last) / 2, 5.49, last - first,
                       z - .018, z + .024), coping)
        for i in range(12):
            y = first + (i + .5) * (last - first) / 12
            finish(kit.box(overlook, f'Rear procession gallery crystal inset {i + 1}', 0, y, 4.73, 1.664,
                           z + .012, z + .038), pearl_blue if i % 3 != 1 else tile)
        for side, tag in ((-1, 'West'), (1, 'East')):
            finish(kit.box(overlook, tag + ' promenade narrow champagne inlay', side * 2.545, (first + last) / 2, .059,
                           last - first - .125, z + .020, z + .035), champagne)
            for i, y in enumerate((22.38, 25.88, 29.36, 33.53, 36.81), 1):
                x = side * 2.98
                finish(kit.loft(overlook, f'{tag} procession colonnade {i}', x, y,
                                [(z-.014,.40),(z+.15,.42),(z+.24,.30),(z+.42,.23),(z+2.58,.175),
                                 (z+2.80,.255),(z+2.95,.36),(z+3.10,.34)], sides=12), coping)
                finish(kit.loft(overlook, f'{tag} procession gold capital collar {i}', x, y,
                                [(z+2.84,.30),(z+2.87,.374),(z+2.93,.35)], sides=12), champagne)
            finish(kit.box(overlook, tag + ' perimeter gallery overhead moulding', side * 2.98, 29.60, .34, 15.12,
                           z + 3.03, z + 3.20), coping)

        for i, y in enumerate((22.38, 25.88, 29.36, 33.53, 36.81), 1):
            inner = kit.pointed(2.74, z+2.84, z+3.14, z+4.27)
            outer = kit.pointed(3.12, z+2.79, z+3.26, z+4.55)
            arch_band(overlook, f'Procession gallery rib {i}', 0, y, inner, outer, (-.16,.16), coping)
            arch_band(overlook, f'Procession gallery gilt arch {i}', 0, y,
                      kit.pointed(2.87,z+2.84,z+3.175,z+4.36), kit.pointed(2.94,z+2.83,z+3.205,z+4.425),
                      (-.187,-.128), champagne)
            finish(kit.loft(overlook, f'Procession gallery crystal crown {i}', 0, y,
                            [(z+4.42,.19),(z+4.58,.23),(z+4.80,.15)], tip=z+5.10, sides=6), ice if i % 2 else lilac)
            if i in (1, 3, 5):
                lantern(f'Procession gallery small pendant {i}', 0, y, z+3.36, .64, z+4.29)

        cushion = mat('Overlook • dusky rose seat upholstery', 'B798AF', .72)

        def pavilion(owner, tag, x, y, z, side=1, yaw=0, width=1., height=1.):
            cos, sin = math.cos(yaw), math.sin(yaw)

            def local(dx, dy):
                return (x + width * (dx * cos - dy * sin), y + width * (dx * sin + dy * cos))

            ellipse(owner, tag + ' pavilion planted garden', x, y, 7.55 * width, 7.11 * width,
                    [(z - .020,.985),(z+.025,1),(z+.093,.996)], sod, yaw)
            podium = z + .203

            def raised(h):
                return podium + h * height

            finish(kit.loft(owner, tag + ' pavilion shallow octagonal floor', x, y,
                            [(h, r * width) for h, r in ((z+.05,4.09),(z+.121,4.12),(z+.169,3.91),(podium,3.85))], sides=8,
                            rotation=yaw+math.pi/8), coping)
            headings = [yaw + math.pi / 8 + i * math.tau / 8 for i in range(8)]
            for i, a in enumerate(headings, 1):
                u, v = x + 3.30 * width * math.cos(a), y + 3.30 * width * math.sin(a)
                name = f'{tag} crystal pavilion column {i}'
                finish(kit.loft(owner, name, u, v,
                                [(raised(h), r * width) for h, r in ((-.028,.315),(.13,.331),(.24,.235),(.36,.180),
                                 (2.63,.149),(2.83,.214),(3.04,.326),(3.19,.29))], sides=12), coping)
                finish(kit.loft(owner, name + ' gilded capital', u, v,
                                [(raised(h), r * width) for h, r in ((2.90,.229),(2.94,.314),(3.00,.308))], sides=12), champagne)

            def roof_ring(radius, h):
                return [(x + radius * width * math.cos(a), y + radius * width * math.sin(a), raised(h)) for a in headings]

            finish(kit.shell(owner, tag + ' pavilion octagonal eave cornice',
                             [roof_ring(r, h) for r,h in ((3.59,3.10),(3.86,3.16),(3.88,3.25),(3.64,3.38))]), coping)
            roof = kit.shell(owner, tag + ' pavilion multicolour faceted crystal roof',
                             [roof_ring(r,h) for r,h in ((3.62,3.346),(3.62,3.44),(2.43,3.92),(1.53,4.80),(.60,5.31))],
                             tip=(x, y, raised(5.84)))
            roof.data.materials.clear()
            for m in (ice, lilac, rose, clear):
                roof.data.materials.append(m)
            for f in roof.data.polygons:
                offset = math.atan2(roof.location.y + f.center.y - 1.15 * y,
                                    roof.location.x + f.center.x - 1.425 * x + math.copysign(1.125, x))
                f.material_index = (0, 3, 1, 0, 2, 3, 1, 0)[round(offset / (math.tau / 8)) % 8]
            for i, a in enumerate(headings, 1):
                ridge = [(x + r*width*math.cos(a), y + r*width*math.sin(a), raised(h))
                         for r,h in ((3.73,3.40),(2.47,3.99),(1.56,4.86),(.62,5.39),(.09,5.80))]
                for j, (l, r) in enumerate(zip(ridge, ridge[1:]),1):
                    stem(owner, f'{tag} pavilion gilt roof rib {i}.{j}', l,r,.046,.038,champagne)
            finish(kit.loft(owner, tag + ' pavilion small crown crystal', x,y,
                            [(raised(h), r * width) for h, r in ((5.72,.123),(5.88,.195),(6.11,.111))],
                            tip=raised(6.41), sides=6), clear)
            lantern(tag + ' pavilion floating crystal pendant', x, y, raised(2.42), .86 * height, raised(3.16), light=True)
            dx, dy = local(0, 3.07)
            drape(tag + ' pavilion lake-facing silk', dx, dy, 2.52 * width, raised(2.76), .44 * height, yaw)

            def seat_piece(name, dx, dy, width, depth, levels, material):
                corners = ((-.5,-.40), (-.47,-.5), (.47,-.5), (.5,-.40),
                           (.5,.40), (.47,.5), (-.47,.5), (-.5,.40))
                rings = [[(*local(dx + u * width * s, dy + v * depth * s), podium + h) for u,v in corners]
                         for h,s in levels]
                finish(kit.shell(owner, tag + ' pavilion ' + name, rings), material)

            face = 1 if math.cos(yaw) >= 0 else -1
            for i, bx in enumerate((-1.32, 1.32), 1):
                by = 1.98 * face
                for j, foot in enumerate((-.61, .61), 1):
                    seat_piece(f'bench {i} foot {j}', bx + foot, by, .21, .48,
                               ((-.012,1),(.028,1),(.33,.89)), stone)
                    seat_piece(f'bench {i} back upright {j}', bx + foot, by - .254 * face, .088, .086,
                               ((.24,1),(.69,1)), champagne)
                seat_piece(f'bench {i} seat', bx, by, 1.72, .58,
                           ((.30,.91),(.335,1),(.376,.96)), coping)
                seat_piece(f'bench {i} cushion', bx, by + .012 * face, 1.56, .50,
                           ((.369,.94),(.39,1),(.435,.95),(.446,.88)), cushion)
                seat_piece(f'bench {i} curved-back rail', bx, by - .25 * face, 1.63, .113,
                           ((.55,.93),(.58,1),(.665,1),(.696,.90)), coping)

            garden = PlantMesh()
            ground_z = z+.093
            for dx, dy, h, spread, pink in ((-4.45,4.48,2.86,1.32,True),(4.56,4.1,3.09,1.47,True)):
                u, v = local(dx*side, dy)
                tree(garden,u,v,ground_z,h,spread,pink)
            for i,(dx,dy,rx,ry) in enumerate(((-4.9,3.1,1.17,.64),(-4.9,-2.93,1.48,.83),(-2.8,-4.72,1.25,.76),
                                              (2.66,-4.9,1.28,.80),(5.15,-2.15,1.02,.70),(5.1,2.44,1.20,.67),
                                              (2.8,4.89,1.36,.75),(-.28,5.23,1.53,.78))):
                u, v = local(dx*side, dy)
                bedding(garden,u,v,ground_z,rx,ry,23,(4,5,6,7)[i%4])
            for i in range(315):
                a = rng.uniform(0,math.tau)
                r = rng.uniform(.75,.99)
                u, v = 7.22*r*math.cos(a), 6.78*r*math.sin(a)
                if abs(v) < 1.30 and u * side < 0:
                    continue
                u, v = local(u, v)
                for _ in range(3):
                    garden.grass(u+rng.uniform(-.09,.09),v+rng.uniform(-.09,.09),ground_z-.012,rng.uniform(.10,.24),
                                 rng.uniform(0,math.tau),rng.choice((1,2,3)))
            garden.finish(kit,plants,tag + ' pavilion garden blossoms bent grass and trees',leaf_mats)

        for side, tag in ((-1, 'West'), (1, 'East')):
            pavilion(overlook, tag, side * 15.9, 31.35, z, side)
            finish(kit.box(overlook, tag + ' pavilion approach path', side * 7.88, 31.35, 10.26, 2.30,
                           z - .015, z + .105), tile)
            for k in (-1, 1):
                bx, by = side * 8.45 + k * 1.18, 39.69
                finish(kit.box(overlook, f'{tag} scenic bench foot {k}', bx,by,.32,.62,z-.02,z+.373), wall)
            finish(kit.box(overlook, tag + ' lake-view stone bench', side*8.45,39.69,3.12,.71,z+.345,z+.476),coping)

        island_z = .55
        for i, (tag, mouth, center, axis, _, _) in enumerate(connections):
            yaw = math.atan2(axis.y, axis.x)
            ring = []
            for station in range(22):
                a = yaw + math.pi + station * math.tau / 22
                bevel = 1 + .058 * math.sin(3 * a + 1.3 * i) + .039 * math.cos(5 * a + .57 * i)
                ring.append(tuple(center + bevel * Vector((10.68 * math.cos(a), 10.42 * math.sin(a)))))
            island_edge = kit.rounded_outline(ring)

            def island_rim(scale, level):
                return [(*(center + (p - center) * scale), level) for p in island_edge]

            bank_levels = ((.989,-.046), (1.057,.028), (1.065,.082), (1.037,.185),
                           (1.009,.324), (.994,.483))
            bank = finish(kit.shell(satellites, tag + ' independent pavilion island foundation',
                                    [island_rim(s, h) for s, h in bank_levels]), island_mats[5])
            for material in (island_mats[4], island_mats[3], sod):
                bank.data.materials.append(material)
            count = len(island_edge)
            for face in bank.data.polygons[1:-1]:
                segment, station = divmod(face.index - 1, count)
                face.material_index = (0, 0, 1, 2, 3)[segment]
                if segment in (3, 4) and math.sin(station * .26 + i) > .65:
                    face.material_index = 1
            bank.data.polygons[-1].material_index = 3
            finish(kit.shell(satellites, tag + ' pavilion island walkable deck',
                             [island_rim(s,h) for s,h in ((.987,.439),(.993,.498),(.984,island_z))]), sod)

            rail = [center + (p - center) * .954 for p in island_edge]
            # Rotate the shore chain to put its existing bridge entry at the first sample.
            center_index = min(range(len(rail)), key=lambda k: abs((rail[k] - center).cross(axis))
                               + (100 if (rail[k] - center).dot(axis) > 0 else 0))
            rail = rail[center_index:] + rail[:center_index + 1]
            exit_mouth = rail[0]
            ra_dist, _, island_section = chain(rail)
            fence(satellites, tag, [Vector((*p, island_z)) for p in island_section(1.56, ra_dist[-1] - 1.56)],
                  height=.83)

            # Project onto the same centreline so the upper and lower bridge mouths share a straight run.
            exit_mouth = mouth + axis * (exit_mouth - mouth).dot(axis)
            start, end = mouth - axis * .52, exit_mouth + axis * 1.03
            fall = Vector((-axis.y, axis.x))
            length = (end - start).length
            upper, lower = z + .016, island_z + .070
            first, landing, last = 1.03, 1.38, 1.04
            risers = 28
            going = (length - first - landing - last) / risers
            top = [(0., upper), (first, upper)]
            station, level = first, upper
            for step in range(1, risers + 1):
                station += going
                next_level = upper + (lower - upper) * step / risers
                top.extend(((station, level), (station, next_level)))
                level = next_level
                if step == risers // 2:
                    landing_start, landing_z = station, level
                    station += landing
                    top.append((station, level))
            top.append((length, lower))
            grade = [(0., upper), (first, upper), (landing_start, landing_z),
                     (landing_start + landing, landing_z), (length - last, lower), (length, lower)]
            underside = [(d, h - (.28 + .31 * (1 - math.sin(math.pi * d / length)) ** 2)) for d, h in grade]
            profile = top + list(reversed(underside))
            finish(kit.shell(links, tag + ' stepped pedestrian bridge deck',
                             [[(*(start + axis * d + fall * width), h) for d, h in profile]
                              for width in (-bridge_half, bridge_half)]), stone)
            stations = [d for d, _ in top]

            def tread_height(p):
                distance = (p.xy - start).dot(axis)
                return top[bisect_right(stations, distance) - 1][1]

            for sign, handed in ((-1, 'left'), (1, 'right')):
                guard = [Vector((*(start + axis * d + fall * sign * (bridge_half - .084)), h))
                         for d, h in grade]
                guard_dist, _, guard_section = chain(guard)
                fence(links, f'{tag} bridge {handed}', guard_section(.43, guard_dist[-1] - .27),
                      tread_height=tread_height)

            threshold = center - axis * 2.81
            entrance = end - axis * .26
            paving = [entrance - fall * 1.09, entrance + fall * 1.09, threshold + fall * 1.09, threshold - fall * 1.09]
            finish(kit.shell(satellites, tag + ' pavilion approach path',
                             [[(*p, h) for p in paving] for h in (island_z - .018, island_z + .108)]), coping)

            gardens, rocks = PlantMesh(), PlantMesh()
            for j, p in enumerate(island_edge[::5]):
                ray = p - center
                if ray.dot(axis) < 0 and abs(ray.cross(axis)) < 1.85:
                    continue
                if j % 2 == 0:
                    u, v = center + ray * .858
                    bedding(gardens, u, v, island_z - .018, .70, .44, 11, (4, 5, 6)[j % 3])
                if j % 3 != 0:
                    u, v = center + ray * 1.023
                    rocks.oval(u, v, .148, rng.uniform(.24, .53), rng.uniform(.26, .53), rng.uniform(.15, .35), j % 3)
            gardens.finish(kit, plants, tag + ' flowers along the shore meadow', leaf_mats)
            rocks.finish(kit, satellites, tag + ' scattered shoreline rocks', rock_mats)
            pavilion(satellites, tag, center.x, center.y, island_z, yaw=yaw, width=1.24, height=1.17)

    for side, tag in ((-1, 'West'), (1, 'East')):
        bank(tag + ' front garden terrace', side * 19.45, -15.43, 10.10, 5.21, 3.22, .019 if side < 0 else .031)
        bank(tag + ' outer flowering terrace', side * 28.64, -8.40, 7.86, 7.36, 2.64, .018 if side < 0 else .035)
        bank(tag + ' side garden walk', side * 29.92, 4.30, 7.63, 8.03, 2.32, .027 if side < 0 else .048)
        bank(tag + ' rear wedding garden', side * 19.73, 13.95, 9.18, 5.16, 2.42, .023 if side < 0 else .044)
        bank(tag + ' lake arrival parterre', side * 10.10, -102.90, 6.37, 3.36, .148 + .015 * (side + 1), .015)

        front = PlantMesh()
        for x, y, fx, fy, count in ((12.65, -17.48, 1.08, .68, 24), (17.2, -19.38, 2.20, .81, 49),
                                    (22.15, -19.16, 2.75, .91, 63), (26.45, -17.43, 1.57, .93, 42),
                                    (31.73, -12.08, 1.78, .93, 40), (32.84, -6.06, 1.57, .79, 29)):
            px = side * x
            bedding(front, px, y, ground(px, y), fx, fy, count, 4 if x < 26 else 6)
        scatter_grass(front, side * 20.2, -15.8, 7.26, 3.53, 238)
        scatter_grass(front, side * 30.0, -7.28, 4.76, 4.2, 126)
        for i, (x, y, h, r) in enumerate(((18.63, -16.95, 3.8, 1.57), (25.20, -16.45, 4.22, 1.8),
                                          (30.94, -13.60, 4.60, 1.90), (31.60, -4.03, 3.39, 1.38))):
            px = side * x
            tree(front, px, y, ground(px, y), h * rng.uniform(1.04, 1.15), r * 1.09, pink=i != 3)
        front.finish(kit, plants, tag + ' island trees flowerbeds and grass', leaf_mats)

        for i in range(12):
            x, y = side * (14.3 + i * 1.09), -18.25 + .59 * math.sin(i * .31)
            z = ground(x, y)
            ellipse(terraces, f'{tag} garden path stone {i + 1}', x, y, .49, .57,
                    [(z - .04, .88), (z + .018, 1), (z + .065, .94)], coping)

        back = PlantMesh()
        for x, y, width in ((17.53, 16.76, 1.92), (23.47, 15.61, 1.89), (31.19, 7.98, 1.76), (33.11, 2.45, 1.20)):
            px = side * x
            bedding(back, px, y, ground(px, y), width, .77, 26, 5 if x < 24 else 6)
        scatter_grass(back, side * 19.4, 14.45, 6.52, 3.24, 105)
        scatter_grass(back, side * 30.3, 4.35, 5.12, 5.87, 124)
        for i, (x, y, h, r) in enumerate(((20.42, 16.09, 3.87, 1.56), (31.95, 5.91, 4.37, 1.77),
                                          (31.91, -.86, 3.18, 1.27))):
            px = side * x
            if i == 0:
                tree(back, px, 27.34, overlook_floor + .093, h * .71, r * .88)
            else:
                tree(back, px, y, ground(px, y), h, r, pink=i != 2)
        back.finish(kit, plants, tag + ' side and rear wedding gardens', leaf_mats)

        for i, (x, y, opening) in enumerate(((14.73, -15.95, 1.85), (28.82, -12.66, 1.58))):
            px = side * x
            name = f'{tag} garden arbour {i + 1}'
            # Use a shallow paved footing under both piers on the same terrace.
            base = ground(px, y)
            finish(kit.box(arches, name + ' foundation', px, y, opening * 2 + 1.3, 1.61,
                           base - .12, base + .061), coping)
            arch_ring(name, px, y, opening, base + .033, i)
            drape(name + ' folded silk swag', px, y - .173, 2 * (opening + .17), base + 2.96, .58)
            wreath = PlantMesh()
            for s in (-1, 1):
                for j in range(17):
                    a = rng.uniform(0, math.tau)
                    xx, yy = px + s * (opening + .172) + math.cos(a) * rng.uniform(.10, .24), y - .31 + math.sin(a) * .14
                    h = base + 2.92 + rng.uniform(-.43, .29)
                    wreath.oval(xx, yy, h, .14, .115, .11, rng.choice((1, 2, 3)))
                    if j < 11:
                        bloom(wreath, xx, yy - .045, h + .06, rng.uniform(.115, .175), rng.choice((4, 5, 6)))
            wreath.finish(kit, plants, name + ' silk tie flowers', leaf_mats)

        for i, x in enumerate((16.35, 24.51), 1):
            drape(f'{tag} arcade silk canopy {i}', side * x, -10.96, 4.04, 3.78 + 6.42, .51)

        near = PlantMesh()
        for x, y, fx, fy in ((6.72, -103.6, 1.39, .77), (11.9, -104.7, 2.02, .65), (13.87, -102.4, 1.55, .79)):
            px = side * x
            bedding(near, px, y, ground(px, y), fx, fy, 31, 5)
        scatter_grass(near, side * 10.1, -102.9, 5.29, 2.68, 137)
        px, py = side * 13.05, -102.12
        tree(near, px, py, ground(px, py), 3.02, 1.39)
        near.finish(kit, plants, tag + ' receiving shore garden', leaf_mats)
        standing_lamp(tag + ' shore bridge lantern', side * 5.87, -101.49, ground(side * 5.87, -101.49))
        for i, t in enumerate((.29, .71), 1):
            standing_lamp(f'{tag} bridge procession lantern {i}', side * 4.66, kit.bridge_y(t), kit.bridge_deck(t))

    flower_island('West', -1, -44.74, -11.5, 6.32, 5.32, .82)
    flower_island('East', 1, 44.62, -10.36, 6.48, 5.13, 1.89)
    palace_wing('West', -1)
    palace_wing('East', 1)
    stair_meadow('West', -1)
    stair_meadow('East', 1)
    lakefront_plaza()
    dress_entrance_stairs()
    for obj in list(kit.castle.all_objects):
        if obj.name.startswith(('Rear terrace continuous stone rail', 'Rear terrace stone baluster')):
            bpy.data.objects.remove(obj, do_unlink=True)
    build_lake_overlook()

    for obj in kit.castle.all_objects:
        name = obj.name
        if name.endswith((' wedding band', ' wedding ring')) or name == 'Main portal carved edge roll':
            finish(obj, champagne)
        elif name.startswith('Main portal carved archivolt lozenge') and not obj.data.materials[0].name.startswith('MAT_Crystal'):
            finish(obj, champagne)

    return SimpleNamespace(plants=plants, islands=islands, lamps=lamps, lights=lights)

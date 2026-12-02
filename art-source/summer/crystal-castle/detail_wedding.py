"""Architectural wedding dressings with modeled flowers and tailored cloth."""

import math

from mathutils import Vector


def _mesh(kit, group, name, vertices, faces, material, smooth=True):
    obj = kit.finish(kit.mesh(group, name, vertices, faces), kit.materials[material])
    if smooth:
        for face in obj.data.polygons:
            face.use_smooth = True
    return obj


def _panel(vertices, faces, rows, thickness):
    """Close both sides and the perimeter of a sampled sheet."""
    first = len(vertices)
    height, width = len(rows), len(rows[0])
    length = height * width
    for offset in (-.5, .5):
        vertices.extend(tuple(Vector(p) + offset * thickness) for row in rows for p in row)
    for i in range(height - 1):
        for j in range(width - 1):
            a = first + i * width + j
            face = (a, a + 1, a + width + 1, a + width)
            faces.append(face)
            faces.append(tuple(v + length for v in reversed(face)))
    edge = [first + j for j in range(width - 1)]
    edge += [first + i * width + width - 1 for i in range(height - 1)]
    edge += [first + (height - 1) * width + j for j in range(width - 1, 0, -1)]
    edge += [first + i * width for i in range(height - 1, 0, -1)]
    faces.extend((a, b, b + length, a + length) for a, b in zip(edge, edge[1:] + edge[:1]))


def _fillet(kit, group, name, point, width, depth, z0, z1, material, bevel=.018):
    x, y = point
    radius = min(.047, width / 8, depth / 8)
    outline = [(-width / 2 + radius, -depth / 2), (width / 2 - radius, -depth / 2),
               (width / 2, -depth / 2 + radius), (width / 2, depth / 2 - radius),
               (width / 2 - radius, depth / 2), (-width / 2 + radius, depth / 2),
               (-width / 2, depth / 2 - radius), (-width / 2, -depth / 2 + radius)]
    bevel = min(bevel, (z1 - z0) * .32)
    rings = []
    for z, offset in ((z0, bevel), (z0 + bevel, 0), (z1 - bevel, 0), (z1, bevel)):
        rings.append([(x + px - math.copysign(offset, px), y + py - math.copysign(offset, py), z)
                      for px, py in outline])
    return kit.finish(kit.shell(group, name, rings), kit.materials[material])


def _tube(kit, group, name, points, radius, material, sides=8, closed=False):
    return kit.finish(kit.tube(group, name, points, radius, sides=sides, closed=closed), kit.materials[material])


def _turned(kit, group, name, x, levels, material, sides=16):
    return kit.finish(kit.loft(group, name, x, 0, levels, sides=sides), kit.materials[material])


def _leaf_mesh(vertices, faces, start, tip, width, normal, serrated=True):
    p, q, n = Vector(start), Vector(tip), Vector(normal).normalized()
    long = (q - p).normalized()
    across = n.cross(long).normalized()
    crown = long.cross(across).normalized()
    rows = []
    for i in range(9):
        t = i / 8
        section = width * (.045 + .955 * math.sin(math.pi * t) ** .92)
        if serrated:
            section *= 1 - .12 * (i % 2)
        row = []
        for j in (-1, 0, 1):
            curve = width * (.24 * (1 - j * j) - .31 * t * t) * math.sin(math.pi * .85 * t)
            row.append(p.lerp(q, t) + across * (j * section) + crown * curve)
        rows.append(row)
    _panel(vertices, faces, rows, crown * max(.001, width * .082))


def _petal(vertices, faces, center, radial, across, up, inner, outer, width, lip, curve, rows, columns, phase=0):
    grid = []
    for i in range(rows):
        t = i / (rows - 1)
        section = width * (.10 + .9 * math.sin(math.pi * (.05 + .62 * t)) ** .78)
        row = []
        for j in range(columns):
            v = 2 * j / (columns - 1) - 1
            # The edge curls away from a cupped center and turns back at the lip.
            r = inner + (outer - inner) * t - .24 * width * v * v * t * t + .11 * width * math.sin(3 * v + phase) * t ** 3
            h = lip * t ** .87 + curve * (v * v * math.sin(math.pi * t * .83) - .62 * t ** 4)
            h += curve * .21 * math.sin(6.0 * v + phase) * t ** 3
            row.append(center + radial * r + across * (v * section) + up * h)
        grid.append(row)
    _panel(vertices, faces, grid, up * max(.0006, width * .042))


def _flower_basis(direction):
    up = Vector(direction).normalized()
    right = up.cross(Vector((0, 0, 1))).normalized()
    if right.length < .1:
        right = Vector((1, 0, 0))
    return up, right, up.cross(right)


def _rose(kit, group, name, location, radius, direction, material, phase):
    center = Vector(location)
    up, a, b = _flower_basis(direction)
    vertices, faces = [], []
    for layer, (count, inner, outer, width, rise, cup, level) in enumerate((
        (8, .23, 1, .365, .53, .23, 0),
        (7, .15, .82, .32, .63, .21, .085),
        (6, .05, .62, .25, .66, .17, .125),
        (4, .025, .40, .182, .62, .12, .20),
        (3, .009, .25, .122, .49, .078, .25),
    )):
        for i in range(count):
            angle = phase + math.tau * i / count + .77 * layer + .033 * math.sin(2.6 * i + layer)
            u, v = a * math.cos(angle) + b * math.sin(angle), -a * math.sin(angle) + b * math.cos(angle)
            variant = 1 + .065 * math.sin(2.6 * i + layer)
            stagger = (0, .037, .078, .114, .075, .034)[i] if layer == 2 else .013 * i / count
            _petal(vertices, faces, center + up * ((level + stagger) * radius), u, v, up,
                   inner * radius, outer * radius * variant, width * radius, rise * radius * variant,
                   cup * radius, 5 if layer < 2 else 4, 4, angle)
    return _mesh(kit, group, name, vertices, faces, material)


def _hydrangea(kit, group, name, location, radius, direction, pink=False):
    up, a, b = _flower_basis(direction)
    vertices, faces = [], []
    center = Vector(location)
    for i in range(11):
        q = i / 10
        angle = 2.399963 * i
        u = a * math.cos(angle) + b * math.sin(angle)
        floret = center + radius * (.77 * math.sqrt(q) * u + .64 * math.sqrt(1 - q) * up)
        n, x, y = _flower_basis(up + .68 * q * u)
        for j in range(4):
            p = angle + math.tau * j / 4
            across = -x * math.sin(p) + y * math.cos(p)
            _petal(vertices, faces, floret, x * math.cos(p) + y * math.sin(p), across, n,
                   .012 * radius, .34 * radius, .171 * radius, .12 * radius, .11 * radius, 3, 4, p)
    return _mesh(kit, group, name, vertices, faces, 'petal_pink' if pink else 'petal_white')


def _flowers(kit, group, name, anchor, handedness, size, full=True):
    x, y, z = anchor
    direction = (.14 * handedness, -1, .33)
    sprigs = [(-.11, -.056, -.27), (-.32, -.018, -.13), (-.37, .018, .09),
              (-.13, .052, .32), (.13, .068, .28), (.29, .044, .13), (.25, -.03, -.16), (.04, .005, -.39)]
    branch = (x, y + size * .046, z)
    _tube(kit, group, f'{name} | bouquet tie and stems',
          [(x, y + size * .166, z - .014), branch, (x, y - size * .04, z + .016)],
          .023 * size, 'leaf_dark', sides=8)
    vertices, faces = [], []
    for i, (dx, dy, dz) in enumerate(sprigs):
        span = 1 if full else .79
        p = (branch[0] + .005 * size * math.cos(i), branch[1], branch[2] + .005 * size * math.sin(i))
        tip = (x + size * span * dx * handedness, y + size * dy, z + size * span * dz)
        _leaf_mesh(vertices, faces, p, tip, size * (.047 if i % 2 else .061), (.1, -1, .4))
    _mesh(kit, group, f'{name} | serrated foliage', vertices, faces, 'leaf')
    for i, (dx, dy, dz, r) in enumerate(((-.13, -.05, .043, .156), (.094, -.095, .11, .131), (.054, -.068, -.114, .117))):
        _rose(kit, group, f'{name} | {"ivory" if i % 2 == 0 else "blush"} garden rose {i + 1}',
              (x + dx * size * handedness, y + dy * size, z + dz * size),
              size * r, direction, 'petal_white' if i % 2 == 0 else 'petal_pink', .74 * i + x)
    if full:
        _hydrangea(kit, group, f'{name} | white hydrangea', (x + .223 * size * handedness, y - .021 * size, z - .051 * size),
                   .136 * size, (.44 * handedness, -1, .16))
        _hydrangea(kit, group, f'{name} | blush filler flowers', (x - .223 * size * handedness, y + .028 * size, z + .168 * size),
                   .095 * size, (-.26 * handedness, -.96, .34), pink=True)


def _swag(kit, group, name, span, y, z, fall, width, sections=(80, 18)):
    across, folds = sections
    rows = []
    for i in range(across + 1):
        u = i / across
        sag = math.sin(math.pi * u) ** .94
        fullness = .12 + .88 * sag
        row = []
        for j in range(folds + 1):
            v = j / folds
            rhythm = math.tau * (v * (3.63 + .46 * math.sin(math.pi * u)) + .31 * u + .17 * math.sin(math.tau * u))
            fold = math.sin(rhythm) + .29 * math.sin(2.1 * rhythm + 1.13)
            scallop = (math.sin(5 * math.tau * u + 2 * v) + .35 * math.sin(8 * math.tau * u + v)) * sag
            row.append(((u - .5) * span + .035 * math.sin(math.tau * u) * v * sag,
                        y - .085 * sag - .095 * fullness * v + .104 * width * fullness * fold,
                        z - fall * sag - width * fullness * v + .095 * width * scallop * v * v))
        rows.append(row)
    vertices, faces = [], []
    _panel(vertices, faces, rows, Vector((0, .009, 0)))
    _mesh(kit, group, name, vertices, faces, 'silk')
    _tube(kit, group, f'{name} | gilded hem', [(x, d, h - .004) for x, d, h in (row[-1] for row in rows)],
          .011, 'gold', sides=8)


def _tail(kit, group, name, anchor, handedness, length):
    x, y, z = anchor
    rows = []
    for i in range(28):
        t = i / 27
        row = []
        for j in range(11):
            v = j / 5 - 1
            fold = .033 * math.sin(8.8 * v + 3.2 * t) * (.40 + .60 * t)
            row.append((x + handedness * (.16 * t + .107 * v * (.36 + t)), y + fold + .032 * t,
                        z - length * t + (.074 * v + .027 * math.cos(8.8 * v)) * t ** 3))
        rows.append(row)
    vertices, faces = [], []
    _panel(vertices, faces, rows, Vector((0, .008, 0)))
    _mesh(kit, group, name, vertices, faces, 'silk')
    _tube(kit, group, f'{name} | gilded edge', [(px, py - .004, h) for px, py, h in rows[-1]], .006, 'gold', sides=6)


def _capital_leaves(kit, group, name, x, z):
    vertices, faces = [], []
    for i in range(12):
        a = math.tau * i / 12 + math.pi / 12
        normal = Vector((math.cos(a), math.sin(a), 0))
        p = Vector((x, 0, z)) + normal * .238
        q = p + Vector((0, 0, .32)) + normal * .139
        _leaf_mesh(vertices, faces, p, q, .049, normal, serrated=False)
    _mesh(kit, group, name, vertices, faces, 'gold')


def build_columns(kit, group):
    for side, name in ((-1, 'Left'), (1, 'Right')):
        x = side * 2.12
        _fillet(kit, group, f'{name} column | octagonal stone plinth', (x, 0), .91, .86, 0, .148, 'pearl')
        _turned(kit, group, f'{name} column | layered base molding', x,
                ((.136, .322), (.166, .393), (.203, .410), (.240, .381), (.271, .345), (.318, .344),
                 (.344, .294), (.383, .278), (.425, .271)), 'ivory', sides=24)
        _turned(kit, group, f'{name} column | gilded plinth bead', x, ((.24, .374), (.249, .384), (.265, .381), (.274, .345)), 'gold', sides=24)

        rings = []
        for z, radius in ((.394, .280), (.46, .277), (.62, .256), (1.49, .251), (2.66, .242), (3.45, .225), (3.61, .235)):
            ring = []
            for i in range(64):
                a = math.tau * i / 64
                r = radius - (.010 if i % 8 in (2, 6) else .025 if i % 8 in (3, 4, 5) else 0)
                ring.append((x + r * math.cos(a), r * math.sin(a), z))
            rings.append(ring)
        shaft = kit.finish(kit.shell(group, f'{name} column | eight carved flutes', rings), kit.materials['pearl'])
        for p in shaft.data.polygons:
            p.use_smooth = len(p.vertices) == 4
        _turned(kit, group, f'{name} column | capital seat', x,
                ((3.49, .227), (3.54, .255), (3.57, .268), (3.66, .257), (3.78, .276),
                 (3.93, .347), (4.025, .397), (4.101, .391)), 'ivory', sides=24)
        _turned(kit, group, f'{name} column | bell crown rim', x,
                ((3.959, .356), (3.982, .395), (4.015, .400), (4.044, .385)), 'gold', sides=24)
        _capital_leaves(kit, group, f'{name} column | acanthus crown carving', x, 3.61)
        _fillet(kit, group, f'{name} column | layered abacus', (x, 0), .87, .70, 4.04, 4.215, 'pearl')
        _fillet(kit, group, f'{name} column | abacus gold key', (x, 0), .898, .722, 4.104, 4.136, 'gold')
        _flowers(kit, group, f'{name} drape tie bouquet', (x - .087 * side, -.31, 3.77), side, 1.31)
        _flowers(kit, group, f'{name} foot posy', (x + .137 * side, -.345, .33), side, .68, full=False)
        _tail(kit, group, f'{name} falling column ribbon', (x + .027 * side, -.322, 3.70), side, .92)
    _fillet(kit, group, 'Canopy lintel | lower chamfered molding', (0, 0), 5.04, .56, 4.184, 4.342, 'pearl')
    _fillet(kit, group, 'Canopy lintel | inlaid gold collar', (0, 0), 5.13, .61, 4.31, 4.358, 'gold')
    _fillet(kit, group, 'Canopy lintel | carved entablature', (0, 0), 4.94, .493, 4.348, 4.525, 'ivory')
    _fillet(kit, group, 'Canopy lintel | cap', (0, 0), 5.15, .632, 4.486, 4.566, 'pearl')
    for i in range(-13, 14):
        x = i * .179
        jewel = [(x, -.246, 4.379), (x - .055, -.246, 4.417), (x, -.246, 4.46), (x + .055, -.246, 4.417)]
        _tube(kit, group, f'Canopy | gilded inlay diamond {i + 14}', jewel, .008, 'gold', sides=6, closed=True)
    _swag(kit, group, 'Column canopy | folded silk swag', 4.07, -.328, 3.77, .94, .52)


def build_balustrade(kit, group):
    _fillet(kit, group, 'Terrace | double limestone shoe', (0, 0), 5.25, .572, 0, .128, 'pearl')
    _fillet(kit, group, 'Terrace | lower gilded footing trim', (0, 0), 5.275, .586, .065, .090, 'gold')
    _fillet(kit, group, 'Terrace | chamfered toe rail', (0, 0), 4.99, .421, .123, .206, 'ivory')
    _fillet(kit, group, 'Terrace | molded handrail', (0, 0), 5.255, .432, 1.090, 1.298, 'pearl')
    _fillet(kit, group, 'Terrace | upper pearl handrest', (0, 0), 5.293, .358, 1.274, 1.350, 'ivory')
    _fillet(kit, group, 'Terrace | champagne handrail ribbon', (0, 0), 5.270, .445, 1.204, 1.230, 'gold')

    for i in range(-5, 6):
        x = i * .383
        name = f'Terrace baluster {i + 6}'
        _turned(kit, group, f'{name} | hewn stone spindle', x,
                ((.185, .103), (.243, .104), (.275, .074), (.340, .079), (.387, .125), (.442, .132),
                 (.498, .116), (.565, .083), (.692, .051), (.844, .058), (.949, .089), (.989, .110),
                 (1.072, .101), (1.108, .092)), 'pearl', sides=12)
        _turned(kit, group, f'{name} | gold bead', x, ((.935, .082), (.959, .100), (.975, .096)), 'gold', sides=12)

    for side, name in ((-1, 'West'), (1, 'East')):
        x = side * 2.359
        _fillet(kit, group, f'{name} newel | stepped foot', (x, 0), .47, .465, .116, .283, 'pearl')
        _fillet(kit, group, f'{name} newel | pearl shaft', (x, 0), .357, .351, .261, 1.211, 'ivory')
        _fillet(kit, group, f'{name} newel | chamfered crown', (x, 0), .445, .448, 1.165, 1.355, 'pearl')
        _fillet(kit, group, f'{name} newel | champagne crown bead', (x, 0), .472, .466, 1.305, 1.330, 'gold')
        jewel = [(x, -.185, .650), (x - .108, -.185, .742), (x, -.185, .879), (x + .108, -.185, .742)]
        _tube(kit, group, f'{name} newel | gilded lozenge', jewel, .014, 'gold', sides=8, closed=True)
        jewel_outline = [(x + (px - x) * .72, -.185, .754 + (h - .754) * .65) for px, _, h in jewel]
        rings = [[(px, depth, h) for px, _, h in jewel_outline] for depth in (-.173, -.217)]
        kit.finish(kit.shell(group, f'{name} newel | hand-faceted icy jewel', rings, tip=(x, -.261, .754)), kit.materials['ice'])
        _flowers(kit, group, f'{name} balustrade rose tie', (x - .230 * side, -.246, 1.245), side, .81)
        _tail(kit, group, f'{name} balustrade ribbon', (x - .28 * side, -.277, 1.232), side, .57)

    _swag(kit, group, 'Terrace rail | folded wedding veil', 4.15, -.254, 1.238, .404, .325)

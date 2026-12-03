"""Gold filigree, flowers and two layers of organza on the rear gallery."""

import math
from types import SimpleNamespace

import bpy
from mathutils import Matrix, Vector

from crystal import rgba
from detail_wedding import _flowers, _leaf_mesh, _mesh, _panel, _tail, _tube


COLUMN_X = 3.874
COLUMN_Y = (25.737, 29.762, 33.764, 38.5595, 42.3315)
FLOOR = 5.047 * 1.34
GALLERY_LIFT = 7.45
GALLERY_WIDTH = 1.55


def resize_overlook_arcade():
    """Widen the span and paving while preserving the proportions of the fittings."""
    arcade = bpy.data.collections['WEDDING_COLONNADE']
    if arcade.get('arcade_lift'):
        return
    castle = bpy.data.collections['CRYSTAL_CASTLE']
    members = set(arcade.all_objects)
    shaft_bottom = FLOOR + .41 * 1.34
    shaft_top = FLOOR + 2.61 * 1.34
    widen = Matrix.Diagonal((GALLERY_WIDTH, 1, 1, 1))
    for obj in castle.all_objects:
        name = obj.name
        inlay = 'promenade narrow champagne inlay' in name
        external_fitting = inlay or 'procession gold capital collar' in name or name.startswith('Procession gallery candle light ')
        if obj not in members and not external_fitting:
            continue
        world = obj.matrix_world.copy()
        if name.startswith(('Rear procession gallery ', 'Procession gallery rib ', 'Procession gallery gilt arch ')):
            obj.data = obj.data.copy()
            obj.data.transform(world.inverted() @ widen @ world)
        elif inlay:
            world.translation.x *= GALLERY_WIDTH
        elif name.startswith(('West ', 'East ')):
            side = -1 if name.startswith('West ') else 1
            world.translation.x += side * COLUMN_X * (GALLERY_WIDTH - 1)
        if 'procession colonnade' in name or name.endswith(' | fluted stone veneer'):
            original = obj.matrix_world.copy()
            obj.data = obj.data.copy()
            local = original.inverted()
            for vertex in obj.data.vertices:
                point = original @ vertex.co
                weight = min(1.0, max(0.0, (point.z - shaft_bottom) / (shaft_top - shaft_bottom)))
                point.z += GALLERY_LIFT * weight
                vertex.co = local @ point
            obj.data.update()
        elif not (inlay or name.startswith('Rear procession gallery ') or name.endswith(' | foot bead')):
            world.translation.z += GALLERY_LIFT
        obj.matrix_world = world
    arcade['arcade_lift'] = GALLERY_LIFT
    bpy.context.view_layer.update()


def _child(parent, name):
    collection = bpy.data.collections.new(name)
    parent.children.link(collection)
    return collection


def _fabric(kit, name, color, opacity, transmission, roughness):
    material = kit.materials['silk'].copy()
    material.name = name
    material.diffuse_color = (*rgba(color)[:3], opacity)
    shader = next(n for n in material.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    shader.inputs['Base Color'].default_value = rgba(color)
    shader.inputs['Alpha'].default_value = opacity
    shader.inputs['Transmission Weight'].default_value = transmission
    shader.inputs['Roughness'].default_value = roughness
    shader.inputs['Sheen Weight'].default_value = .32
    material.use_backface_culling = False
    return material


def _frame(kit, side, center_y, depth=COLUMN_X, silk=None):
    """Place a local moulding, botanical or cloth facing the lake outside the arcade."""
    def world(point):
        x, y, z = point
        return (side * (depth - y), center_y + side * x, z)

    def mesh(group, name, vertices, faces):
        return kit.mesh(group, name, [world(p) for p in vertices], faces)

    def tube(group, name, points, radius, **options):
        return kit.tube(group, name, [world(p) for p in points], radius, **options)

    materials = dict(kit.materials)
    if silk is not None:
        materials['silk'] = silk
    return SimpleNamespace(mesh=mesh, tube=tube, finish=kit.finish, materials=materials)


def _fluted_shaft(kit, group, name, x, y):
    rings = []
    # The cladding starts and ends inside the original mouldings on the shaft.
    for raw_height, inner, flute in ((.396, .232, 0), (.444, .235, .38), (.54, .235, 1),
                                     (1.00, .221, 1), (1.89, .199, 1), (2.42, .185, 1),
                                     (2.58, .180, .86), (2.64, .194, .48), (2.69, .213, 0)):
        ring = []
        for i in range(64):
            a = math.tau * i / 64
            hollow = .5 + .5 * math.cos(8 * a)
            radius = inner + .014 * flute * hollow ** 1.42
            ring.append((x + 1.30 * radius * math.cos(a), y + 1.15 * radius * math.sin(a), FLOOR + 1.34 * raw_height))
        rings.append(ring)
    shaft = kit.finish(kit.shell(group, name, rings), kit.materials['pearl'])
    for face in shaft.data.polygons:
        face.use_smooth = len(face.vertices) == 4


def _bead(kit, group, name, x, y, rows):
    rings = [[(x + 1.30 * r * math.cos(a), y + 1.15 * r * math.sin(a), FLOOR + h * 1.34)
              for a in (math.pi / 8 + i * math.tau / 24 for i in range(24))] for h, r in rows]
    return kit.finish(kit.shell(group, name, rings), kit.materials['gold'])


def _capital(kit, group, name, x, y):
    _bead(kit, group, f'{name} | foot bead', x, y, ((.242, .304), (.252, .307), (.263, .298)))
    _bead(kit, group, f'{name} | principal neck bead', x, y, ((2.621, .199), (2.638, .211), (2.657, .211), (2.668, .204)))
    _bead(kit, group, f'{name} | abacus edge', x, y, ((3.063, .350), (3.077, .363), (3.093, .356)))
    center = Vector((x, y, 0))
    for row, phase, slot in ((0, 0, 'gold'), (1, .39, 'ivory')):
        vertices, faces = [], []
        for i in range(8):
            angle = i * math.tau / 8 + phase
            direction = Vector((math.cos(angle), math.sin(angle), 0))
            root = center + direction * (.219 + .056 * row) + Vector((0, 0, 10.284 + .21 * row))
            tip = center + direction * (.402 + .040 * row) + Vector((0, 0, 10.668 + .030 * row))
            _leaf_mesh(vertices, faces, root, tip, .057 - .013 * row, direction, serrated=True)
        _mesh(kit, group, f'{name} | {slot} acanthus leaves', vertices, faces, slot)
    for quadrant in range(4):
        a = quadrant * math.pi / 2
        normal = Vector((math.cos(a), math.sin(a), 0))
        tangent = Vector((-math.sin(a), math.cos(a), 0))
        for side in (-1, 1):
            base = center + normal * .328 + tangent * (.085 * side) + Vector((0, 0, 10.526))
            point = center + normal * .399 + tangent * (.180 * side) + Vector((0, 0, 10.719))
            path = [base]
            for i in range(27):
                t = i / 26
                angle = -1.83 + t * 1.82 * math.tau
                r = .110 * (1 - .79 * t)
                path.append(point + tangent * (side * r * math.cos(angle)) + Vector((0, 0, r * math.sin(angle))))
            _tube(kit, group, f'{name} | volute {quadrant + 1}.{side:+d}', path, .017, 'gold', sides=7)


def _folded_swag(kit, group, name, span, main, skew):
    # Ends are gathered under the bouquets. The longer face has wider uneven folds.
    depth = -.356 if main else -.213
    height = 10.646 if main else 10.698
    drop = span * (.179 if main else .131)
    width = .440 if main else .318
    rows = []
    spans, pleats = (60, 18) if main else (52, 16)
    for i in range(spans + 1):
        u = i / spans
        belly = math.sin(math.pi * u)
        sag = belly ** (1.19 + .13 * skew)
        gather = .081 + .919 * belly ** .86
        row = []
        for j in range(pleats + 1):
            v = j / pleats
            fold = math.tau * ((3.4 if main else 4.6) * v ** (1 + .31 * belly)
                              + .17 * math.sin(math.tau * u) + .28 * u + .19 * skew)
            y = depth - .038 * belly - .054 * gather * v
            y += gather * ((.066 if main else .039) * math.cos(fold) + .014 * math.sin(2.2 * fold + u))
            h = height - drop * sag - width * gather * v
            h += belly * (.028 * math.sin(3 * math.tau * u + v) + .012 * math.sin(6 * math.tau * u + 3 * v)) * v
            x = (u - .5) * span + .063 * skew * belly ** 2 + .041 * belly * math.sin(3 * u + v) * v
            row.append((x, y, h))
        rows.append(row)
    vertices, faces = [], []
    _panel(vertices, faces, rows, Vector((0, .007 if main else .006, 0)))
    fabric = _mesh(kit, group, name, vertices, faces, 'silk')
    fabric['wind_anchor_axis'] = 'local span, retain endpoints'
    if main:
        edge = [(x, y, h - .004) for x, y, h in (row[-1] for row in rows)]
        _tube(kit, group, f'{name} | fine hem', edge, .008, 'gold', sides=8)
    else:
        fabric.data.materials.append(kit.materials['pearl'])
        edge_start = 2 * spans * pleats + pleats
        for face in fabric.data.polygons[edge_start:edge_start + spans]:
            face.material_index = 1


def _trailing_sprigs(kit, group, name, x, direction):
    foliage, faces = [], []
    y, z = -.370, 10.613
    trail = [(x, y + .07, z), (x + direction * .122, y - .045, z - .159),
             (x + direction * .190, y - .074, z - .309),
             (x + direction * .237, y - .096, z - .457),
             (x + direction * .145, y - .113, z - .562)]
    _tube(kit, group, f'{name} | pendant vine stem', trail, .012, 'leaf_dark', sides=7)
    for i, p in enumerate(trail[1:]):
        q = (p[0] + direction * (.120 if i % 2 == 0 else -.126), p[1] - .037, p[2] - .102)
        _leaf_mesh(foliage, faces, p, q, .034 - i * .003, (0, -1, .14))
    _mesh(kit, group, f'{name} | pendant vine leaves', foliage, faces, 'leaf')


def dress_overlook(kit, parent):
    """Dress the extant five-frame arcade without narrowing its route at floor level."""
    root = _child(parent, 'WEDDING_COLONNADE')
    root['assembly'] = 'Rear procession arches, supporting colonnade, and overlook railing'
    columns = _child(root, 'COLONNADE_COLUMNS')
    gold = _child(root, 'COLONNADE_GOLD_DETAILS')
    floral = _child(root, 'COLONNADE_FLORAL')
    drapery = _child(root, 'COLONNADE_DRAPERY')
    fore = _child(drapery, 'DRAPE_MAIN')
    lining = _child(drapery, 'DRAPE_INNER')
    tails = _child(drapery, 'DRAPE_TAILS')
    ivory = _fabric(kit, 'Overlook • ivory organza', 'FFF4EB', .52, .48, .48)
    blush = _fabric(kit, 'Overlook • blush organza lining', 'F4DDEB', .39, .52, .52)

    for side, tag in ((-1, 'West'), (1, 'East')):
        garden = _child(floral, 'FLORAL_' + tag.upper())
        for i, yc in enumerate(COLUMN_Y):
            name = f'{tag} overlook pier {i + 1}'
            _fluted_shaft(kit, columns, name + ' | fluted stone veneer', side * COLUMN_X, yc)
            _capital(kit, gold, name, side * COLUMN_X, yc)
            local = _frame(kit, side, yc, silk=ivory)
            handedness = 1 if i % 2 == 0 else -1
            offset = (.034, -.026, .125, -.082, .017)[i] * side
            size = (1.025, .84, .98, .90, 1.06)[i]
            _flowers(local, garden, name, (offset, -.409, 10.675), handedness, size, full=True)
            _trailing_sprigs(local, garden, name, offset, handedness)
            _tail(local, tails, name + ' | hanging organza tail', (offset, -.318, 10.634), handedness, .90 + .07 * (i % 3))

        for i, (a, b) in enumerate(zip(COLUMN_Y, COLUMN_Y[1:])):
            center = .5 * (a + b)
            name = f'{tag} overlook bay {i + 1}'
            skew = (.28, -.35, .46, -.19)[i] * side
            _folded_swag(_frame(kit, side, center, silk=ivory), fore, name + ' | ivory organza swag', b - a, True, skew)
            _folded_swag(_frame(kit, side, center, silk=blush), lining, name + ' | blush organza lining', b - a, False, skew)

    return root

"""Refine the approved summer blockout in Blender and export the in-game modules."""

import math
from array import array
from pathlib import Path
import sys

import bmesh
import bpy
from mathutils import Quaternion, Vector


HERE = Path(__file__).resolve().parent
INPUT = sys.argv[sys.argv.index('--') + 1]
PUBLIC = HERE.parent.parent / 'public' / 'models' / 'summer'
ASSETS = (
    'castle-sanctuary', 'ceremony-bridge', 'front-courtyard', 'main-stage',
    'wedding-arch', 'vow-arch', 'lake-shore', 'mountain-range',
    'golden-snow-peak', 'lake-surface',
)
OFFSETS = {'castle-sanctuary': -34.8, 'ceremony-bridge': -5, 'main-stage': -34.8,
           'wedding-arch': 11.95, 'vow-arch': -33.7, 'lake-surface': -42}


def linear(value):
    return value / 12.92 if value < .04045 else ((value + .055) / 1.055) ** 2.4


def material(name, hex_color, metallic=0, roughness=.62):
    rgba = tuple(linear(int(hex_color[i:i + 2], 16) / 255) for i in (0, 2, 4)) + (1,)
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = rgba
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = rgba
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Roughness'].default_value = roughness
    return mat


def position(x, y, z):
    return Vector((x, -z, y))


def place_mesh(name, mesh, mat, cast=True):
    obj = bpy.data.objects.new(name, mesh)
    collection.objects.link(obj)
    mesh.materials.append(mat)
    obj['cast'] = cast
    obj['receive'] = True
    obj['authored'] = True
    return obj


def stone(name, xyz, size, mat, bevel=.025, angle=0, cast=True):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    w, h, d = size
    rotation = Quaternion((0, -1, 0), angle)
    for vert in bm.verts:
        x, z, y = vert.co
        vert.co = (x * w, z * d, y * h)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    if bevel:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(bevel, w * .2, h * .2, d * .2),
                        segments=2, affect='EDGES')
    center = position(*xyz)
    for vert in bm.verts:
        vert.co = center + rotation @ vert.co
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    return place_mesh(name, mesh, mat, cast)


def tube(name, points, radius, mat, loop=False, cast=False, sides=6):
    points = [position(*point) for point in points]
    vertices, faces = [], []
    for i, point in enumerate(points):
        before = points[i - 1] if i or loop else point
        after = points[(i + 1) % len(points)] if i + 1 < len(points) or loop else point
        direction = (after - before).normalized()
        guide = Vector((0, 0, 1)) if abs(direction.z) < .92 else Vector((1, 0, 0))
        u = direction.cross(guide).normalized()
        v = direction.cross(u)
        vertices.extend(point + radius * (math.cos(a) * u + math.sin(a) * v)
                        for a in (math.tau * j / sides for j in range(sides)))
    for i in range(len(points) if loop else len(points) - 1):
        for j in range(sides):
            a, b = i * sides, ((i + 1) % len(points)) * sides
            k = (j + 1) % sides
            faces.append((a + j, a + k, b + k, b + j))
    if not loop:
        faces.extend((tuple(reversed(range(sides))), tuple(range(len(vertices) - sides, len(vertices)))))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    for polygon in mesh.polygons:
        polygon.use_smooth = len(polygon.vertices) == 4
    return place_mesh(name, mesh, mat, cast)


def hoop(name, center, radius, section, mat, rise=0):
    x, y, z = center
    points = [(x + math.cos(a) * radius, y + rise * math.sin(a), z + math.sin(a) * radius)
              for a in (math.tau * i / 60 for i in range(60))]
    return tube(name, points, section, mat, loop=True)


def window_ring(name, center, radius, width, mat):
    x, y, z = center
    points = [(x + radius * math.cos(a), y + radius * math.sin(a), z)
              for a in (math.tau * i / 48 for i in range(48))]
    return tube(name, points, width, mat, loop=True)


def sanctuary_interior():
    y, z = 4.24, -4.90
    radius = .77
    mesh = bpy.data.meshes.new('Apse stained-glass rosette')
    vertices, faces = [], []
    for i in range(12):
        a = i * math.tau / 12
        petals = ((.15, a), (.46, a - .19), (radius, a), (.46, a + .19))
        vertices.extend(position(r * math.cos(t), y + r * math.sin(t), z) for r, t in petals)
        faces.append(tuple(range(i * 4, i * 4 + 4)))
    mesh.from_pydata(vertices, [], faces)
    rosette = place_mesh('Apse stained-glass rosette', mesh, amber_glass, False)
    rosette.data.materials.append(rose_glass)
    for i, face in enumerate(rosette.data.polygons):
        face.material_index = i % 2
        polygon = [vertices[k] for k in face.vertices]
        tube('Apse rosette leadwork', [(p.x, p.z, -p.y + .009) for p in polygon], .019, brass, loop=True)
    window_ring('Apse rosette carved frame', (0, y, z), .82, .070, ivory)
    window_ring('Apse rosette gilt rim', (0, y, z + .047), .785, .018, brass)
    for x in (-4.18, -2.03, 2.03, 4.18):
        stone('Apse limestone panel', (x, 1.78, -4.90), (1.16, 2.46, .12), ivory, .05, cast=False)
        stone('Apse panel recess', (x, 1.78, -4.831), (.96, 2.18, .071), honey, .039, cast=False)
        stone('Apse panel trim', (x, 2.94, -4.81), (1.21, .065, .17), brass, cast=False)
        stone('Apse panel trim', (x, .59, -4.81), (1.21, .065, .17), brass, cast=False)
        window_ring('Apse wall medallion', (x, 2.04, -4.79), .31, .024, brass)
    for x in (-3.11, 3.11):
        stone('Apse sconce wall plate', (x, 2.37, -4.899), (.17, .39, .10), brass, .031, cast=False)
        tube('Apse sconce curved arm', [(x, 2.29, -4.84), (x, 2.21, -4.70),
             (x, 2.26, -4.56), (x, 2.48, -4.52)], .032, brass)
        stone('Apse sconce candle cup', (x, 2.49, -4.52), (.21, .065, .21), brass, .025, cast=False)
        stone('Apse sconce candle', (x, 2.61, -4.52), (.088, .19, .088), opal, .017, cast=False)


def castle_details():
    # Brass crest and incised petals sit on the gable. Flanking niches stay clear of the lancets.
    for side in (-1, 1):
        for row, y in enumerate((.86, 1.37, 1.88, 2.39, 2.90, 3.41, 3.92)):
            for sign in (-1, 1):
                x = side * 7.65 + sign * (1.44 if row % 2 else 1.53)
                stone('Tower rustication', (x, y, 4.655), (.25, .13, .12), ivory, .028, cast=False)
        for z in (-4.8, .0, 4.8):
            stone('Side wall pilaster', (side * 6.62, 1.70, z), (.18, 2.62, .24), ivory)
            stone('Side wall abacus', (side * 6.64, 3.06, z), (.32, .12, .36), brass, cast=False)
        for index in range(7):
            x = side * (1.02 + index * .35)
            y = 6.30 + .12 * math.sin(index * .58) - .018 * index
            petals = [(x - side * .15, y, 6.677), (x, y + .14, 6.683),
                      (x + side * .15, y + .105, 6.677), (x, y + .044, 6.683)]
            tube('Pediment laurel', petals, .019, brass, loop=True)
    for index in range(10):
        angle = (index + .32) * math.pi / 10
        stone('Portal carved archivolt', (math.cos(angle) * 2.58, 3.19 + math.sin(angle) * 2.58, 6.459),
              (.19, .115, .12), ivory, .024, angle - math.pi / 2, False)

    central_z = -.38
    profile = ((0, 3.36), (.52, 3.31), (1.34, 2.98), (2, 2.37), (2.58, 1.6), (2.94, .82), (3.05, .44))
    for row, height in enumerate((.42, .80, 1.17, 1.52, 1.85, 2.15, 2.43, 2.72)):
        y = 8.48 + height
        lo, hi = next((lo, hi) for lo, hi in zip(profile, profile[1:]) if lo[0] <= height <= hi[0])
        r = lo[1] + (hi[1] - lo[1]) * (height - lo[0]) / (hi[0] - lo[0])
        for segment in range(24):
            a = (segment + .29 * (row % 2)) * math.tau / 24
            b = a + .20
            points = [(r * math.cos(t), y, central_z + r * math.sin(t)) for t in (a, (a + b) / 2, b)]
            tube('Dome standing seams', points, .016, patina)

    chandelier = (0, 4.84, .62)
    hoop('Nave chandelier frame', chandelier, .87, .036, brass)
    hoop('Nave chandelier crown', (0, 5.78, .62), .25, .031, brass)
    for i in range(8):
        a = math.tau * i / 8
        x, z = math.cos(a), math.sin(a)
        tube('Chandelier stays', [(x * .26, 5.78, .62 + z * .26), (x * .40, 5.58, .62 + z * .40),
                                  (x * .86, 4.84, .62 + z * .86)], .018, brass)
        stone('Chandelier candle cup', (x * .85, 4.87, .62 + z * .85), (.11, .07, .11), brass, cast=False)
        stone('Chandelier candle', (x * .85, 4.97, .62 + z * .85), (.048, .13, .048), opal, cast=False)
    tube('Chandelier suspension', [(0, 5.78, .62), (0, 6.44, .62)], .036, brass)
    sanctuary_interior()


def bridge_details():
    for obj in list(collection.objects):
        if obj.type == 'MESH' and abs(obj.location.x) > 2.7 and obj.dimensions.y > 25.9:
            bpy.data.objects.remove(obj, do_unlink=True)
    for side in (-1, 1):
        x = side * 2.8
        stone('Chamfered limestone curb', (x, .105, 0), (.30, .19, 26.0), ivory)
        stone('Molded bridge handrail', (x, .765, 0), (.26, .17, 26.04), ivory)
        stone('Brushed cap strip', (x, .858, 0), (.182, .049, 25.94), brass, cast=False)
        for bay in range(5):
            for i in range(7):
                z = -12.5 + bay * 5 + .62 + i * .62
                stone('Beveled baluster foot', (x, .226, z), (.19, .087, .21), ivory, cast=False)
                stone('Bridge baluster', (x, .466, z), (.12, .49, .14), ivory, .026)
                stone('Beveled baluster neck', (x, .666, z), (.18, .075, .18), ivory, cast=False)
            z = -10 + bay * 5
            stone('Bridge fascia panel', (side * 2.896, -.126, z), (.085, .21, 3.95), honey, cast=False)
        for z in range(-12, 13):
            for dx in (0, .24):
                stone('Deck border tessera', (side * (1.96 + dx), .038, z + dx),
                      (.113, .017, .17), brass if z % 4 == 0 else honey, .005, angle=.25, cast=False)


def courtyard_details():
    for side in (-1, 1):
        for x in (4.0, 7.88, 10.53):
            for z in (-25.44, -24.28, -22.87, -21.53, -20.19, -18.89):
                stone('Courtyard dressed limestone slab', (x * side, .049, z),
                      (2.80 if x < 10 else 2.20, .024, 1.05), ivory_tile, .008, cast=False)
        for x in (2.9, 6.6, 10.2):
            for z in (-46.13, -44.86, -43.52, -42.21):
                stone('Terrace stone slab', (x * side, .049, z), (2.86, .024, 1.14), ivory_tile, .008, cast=False)
        stone('Courtyard walkway border', (side * 2.52, .066, -22.94), (.038, .016, 9.7), brass, cast=False)
        stone('Terrace walkway border', (side * 1.84, .066, -44.03), (.038, .016, 5.7), brass, cast=False)


def stage_details():
    center = .62
    for r, mat in ((2.46, brass), (2.28, honey), (1.08, honey), (.91, brass)):
        hoop('Ceremony floor inlay', (0, .092, center), r, .018, mat)
    for i in range(16):
        a = math.tau * i / 16
        radius = 1.93 if i % 2 else 2.14
        points = [(r * math.cos(t), .097, center + r * math.sin(t))
                  for r, t in ((1.12, a), (1.50, a - .13), (radius, a), (1.50, a + .13))]
        tube('Inlaid rosette petal', points, .024 if i % 2 else .031, brass, loop=True)
    for side in (-1, 1):
        stone('Ceremony daïs bevel', (side * 2.86, .052, center), (.082, .063, .22), honey, cast=False)


def gate_details(vows=False):
    for side in (-1, 1):
        x, base_y, z = (side * 1.25, .14, -.76) if vows else (side * 3.66, .14, 0)
        size = .68 if vows else .83
        stone('Carved arch foot', (x, base_y, z), (size, .18, size), ivory)
        stone('Arch foot gilded fascia', (x, base_y + .12, z), (size * .84, .065, size * .84), brass)
        y = 1.16 if vows else 2.79
        width = .19 if vows else .14
        for angle in (-.55, .55, math.pi):
            px, pz = x + width * math.sin(angle), z + width * math.cos(angle)
            if vows:
                pz = z + (.329 if angle != math.pi else -.329)
            tube('Fluted arch stanchion', [(px, base_y + .25, pz), (px, y, pz)], .021, brass)
        if vows:
            for index in range(4):
                a = .20 + index * .29
                tube('Vow arch gilt relief', [(side * math.cos(t) * r, 2.1 + math.sin(t) * r,
                    -.763 + math.sqrt(.25 ** 2 - (r - 1.25) ** 2))
                    for t, r in ((a - .08, 1.30), (a, 1.43), (a + .08, 1.30), (a, 1.18))],
                    .019, brass, loop=True)
    if not vows:
        for i in range(11):
            a = math.pi * (i + 1) / 12
            x, y = math.cos(a) * 3.64, 3.62 + math.sin(a) * 2.56
            stone('Arch forged cross-tie', (x, y, .024), (.25, .078, .52), brass, .02, angle=a, cast=False)


def shore_details():
    shores = [obj for obj in collection.objects if obj.type == 'MESH']
    materials = {mat for obj in shores for mat in obj.data.materials}
    colors = {mat: tuple(mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value)
              for mat in materials}
    layer = 'Shore tint'
    for obj in shores:
        # The water darkens the exposed rock below the grassy cap. Paint per face corner to keep the edge crisp.
        mesh = obj.data
        palette = mesh.color_attributes.new(name=layer, type='FLOAT_COLOR', domain='CORNER')
        mesh.color_attributes.active_color_name = palette.name
        matrix = obj.matrix_world.copy()
        orientation = matrix.to_3x3()
        for polygon in mesh.polygons:
            grassy = (orientation @ polygon.normal).normalized().z > .9
            red, green, blue, _ = colors[mesh.materials[polygon.material_index]]
            for i in polygon.loop_indices:
                x, y, z = matrix @ mesh.vertices[mesh.loops[i].vertex_index].co
                grain = .5 + .5 * math.sin(x * .76 + math.sin(y * .72))
                shade = .89 + .11 * grain if grassy else .60 + .32 * max(0, min(1, (z + .9) / .9)) + .07 * grain
                blue_tint = min(1, shade * 1.06) if not grassy else shade
                palette.data[i].color = (red * shade, green * shade, blue * blue_tint, 1)
    for mat in materials:
        nodes = mat.node_tree.nodes
        color = nodes.get('Principled BSDF').inputs['Base Color']
        mask = nodes.new('ShaderNodeVertexColor')
        mask.layer_name = layer
        color.default_value = (1, 1, 1, 1)
        mat.node_tree.links.new(mask.outputs['Color'], color)


def ridge_details():
    for obj in collection.objects:
        if obj.type != 'MESH':
            continue
        colors = obj.data.color_attributes.active_color
        if not colors:
            raise ValueError('Ridge has no baked sunrise palette: ' + obj.name)
        # Burn subtle strata into the existing light and shadow colors, retaining the approved silhouettes.
        matrix = obj.matrix_world.copy()
        shades = []
        for vertex in obj.data.vertices:
            x, y, z = matrix @ vertex.co
            strata = math.sin(.26 * x + .72 * y - 1.1 * z + .5 * math.sin(x * .47))
            slope = max(0, 1 - abs(vertex.normal.z))
            shades.append(1 + .051 * strata * slope)
        if colors.domain == 'CORNER':
            shades = [shades[loop.vertex_index] for loop in obj.data.loops]
        rgba = array('f', [0]) * (len(colors.data) * 4)
        colors.data.foreach_get('color', rgba)
        for index, shade in enumerate(shades):
            for channel in range(index * 4, index * 4 + 3):
                rgba[channel] = min(1, rgba[channel] * shade)
        colors.data.foreach_set('color', rgba)
        # The waterline is at -.8. Remove the overlapping, invisible sheets underneath it.
        color_name = colors.name
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces], dist=.00001,
                              plane_co=(0, 0, -.81), plane_no=(0, 0, 1), clear_inner=True)
        bm.to_mesh(obj.data)
        bm.free()
        obj.data.color_attributes.active_color_name = color_name


def import_module(name):
    global collection
    bpy.ops.import_scene.gltf(filepath=str(Path(INPUT) / f'summer-{name}.glb'))
    imported = list(bpy.context.selected_objects)
    if not imported:
        raise ValueError('No imported objects for ' + name)
    collection = bpy.data.collections.new(name.replace('-', ' ').title())
    bpy.context.scene.collection.children.link(collection)
    for obj in imported:
        for owner in list(obj.users_collection):
            owner.objects.unlink(obj)
        collection.objects.link(obj)
    bpy.context.view_layer.update()


def export_module(name, collection):
    # Batch opaque pieces with identical material and shadow behavior. Preserve terrain names and instanced railing.
    meshes = {}
    for obj in collection.objects:
        if (obj.type != 'MESH' or obj.name.startswith('summer-') or len(obj.data.materials) != 1
                or name in {'lake-shore', 'mountain-range', 'golden-snow-peak'} or obj.data.users > 1):
            continue
        key = (obj.data.materials[0], bool(obj.get('cast')), bool(obj.get('receive')), bool(obj.get('authored')))
        meshes.setdefault(key, []).append(obj)
    for (mat, _, _, authored), objects in meshes.items():
        if len(objects) < 2:
            continue
        bpy.ops.object.select_all(action='DESELECT')
        for obj in objects:
            obj.select_set(True)
        active = objects[0]
        bpy.context.view_layer.objects.active = active
        bpy.ops.object.join()
        if authored:
            active.name = name + ' · ' + mat.name

    bpy.ops.object.select_all(action='DESELECT')
    for obj in collection.objects:
        obj.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(PUBLIC / f'summer-{name}.glb'), export_format='GLB', use_selection=True,
                              export_extras=True, export_gpu_instances=True, export_vertex_color='ACTIVE',
                              export_all_vertex_colors=False)


def asset_collections():
    return {asset: bpy.data.collections[asset.replace('-', ' ').title()] for asset in ASSETS}


def place_collections(collections, direction):
    # Runtime modules attach at local anchors; the authoring scene shows the assembled environment.
    for asset, group in collections.items():
        water = asset == 'lake-surface'
        offset = position(0, -.8 if water else 0, OFFSETS.get(asset, 0))
        for obj in group.objects:
            if obj.parent is None:
                obj.location += offset * direction
            if water and obj.type == 'MESH':
                obj.rotation_euler.x += direction * math.pi / 2
    bpy.context.view_layer.update()


def export_assembly(collections):
    place_collections(collections, -1)
    for asset, group in collections.items():
        export_module(asset, group)


PUBLIC.mkdir(parents=True, exist_ok=True)
if INPUT == '--export-current':
    export_assembly(asset_collections())
    sys.exit(0)

bpy.ops.wm.read_factory_settings(use_empty=True)
ivory = material('Chiseled ivory limestone', 'ebddc0')
ivory_tile = material('Honed limestone pavers', 'c6bca9', roughness=.88)
brass = material('Warm satin brass', 'cc9954', .39, .42)
honey = material('Honey limestone', 'b29b79', roughness=.82)
patina = material('Patinated blue copper', '799393', .28, .55)
opal = material('Candle ivory', 'fff0c8')
amber_glass = material('Apse amber glass', 'e6bb79', roughness=.29)
rose_glass = material('Apse rose glass', 'ca898b', roughness=.34)
for mat, strength in ((opal, .34), (amber_glass, .45), (rose_glass, .38)):
    inputs = mat.node_tree.nodes.get('Principled BSDF').inputs
    inputs['Emission Color'].default_value = mat.diffuse_color
    inputs['Emission Strength'].default_value = strength

details = {
    'castle-sanctuary': castle_details, 'ceremony-bridge': bridge_details, 'front-courtyard': courtyard_details,
    'main-stage': stage_details, 'wedding-arch': gate_details, 'vow-arch': lambda: gate_details(True),
    'lake-shore': shore_details, 'mountain-range': ridge_details, 'golden-snow-peak': ridge_details,
}
for asset in ASSETS:
    import_module(asset)
    if asset in details:
        details[asset]()

collections = asset_collections()
place_collections(collections, 1)
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type == 'VIEW_3D':
            space = area.spaces.active
            space.shading.color_type = 'MATERIAL'
            view = space.region_3d
            view.view_location = (0, 18, 4.5)
            view.view_rotation = Vector((-.15, 1, -.27)).to_track_quat('-Z', 'Y')
            view.view_distance = 57
bpy.ops.file.pack_all()
bpy.ops.object.select_all(action='DESELECT')
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(HERE / 'summer-core.blend'), compress=True)

export_assembly(collections)

"""Third-round crystal crowns, stained panes and material presets."""

import math

import bmesh
import bpy


def rgba(hex_color):
    rgb = [int(hex_color[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4 for v in rgb) + (1,)


def surface(material, color, roughness, transmission=0, index=1.5, emission=0, abbe=None):
    shader = next(node for node in material.node_tree.nodes if node.type == 'BSDF_PRINCIPLED')
    values = shader.inputs
    material.diffuse_color = rgba(color)
    values['Base Color'].default_value = material.diffuse_color
    values['Roughness'].default_value = roughness
    values['IOR'].default_value = index
    values['Transmission Weight'].default_value = transmission
    values['Coat Weight'].default_value = .19 if transmission else .09
    values['Coat Roughness'].default_value = roughness * .71
    values['Emission Color'].default_value = material.diffuse_color
    values['Emission Strength'].default_value = emission
    if abbe is not None:
        values['Transmission Dispersion Scale'].default_value = .65
        values['Transmission Dispersion Abbe Number'].default_value = abbe
    return material


def seal_stone_base(obj, height):
    mesh = bmesh.new()
    mesh.from_mesh(obj.data)
    plane = bmesh.ops.bisect_plane(mesh, geom=[*mesh.verts, *mesh.edges, *mesh.faces], dist=.00001,
                                   plane_co=(0, 0, height - obj.location.z), plane_no=(0, 0, 1), clear_outer=True)
    edges = [part for part in plane['geom_cut'] if isinstance(part, bmesh.types.BMEdge) and part.is_boundary]
    if not edges:
        raise ValueError(f'Missing crown seat edges on {obj.name}')
    bmesh.ops.holes_fill(mesh, edges=edges)
    bmesh.ops.recalc_face_normals(mesh, faces=list(mesh.faces))
    mesh.to_mesh(obj.data)
    mesh.free()
    obj.data.update()


def build_crystals(kit):
    crowns = kit.collection('CRYSTAL_CROWNS', kit.castle)
    clusters = kit.collection('CRYSTAL_RIDGE_CLUSTERS', kit.castle)
    glazing = kit.collection('STAINED_CRYSTAL_GLAZING', kit.castle)
    work = kit.collection('GLAZING_WORK', kit.castle)

    blue, lavender, rose, clear, opal = glass = [
        surface(bpy.data.materials.new('MAT_Crystal_' + name), color, rough, transmit, ior, glow, abbe)
        for name, color, rough, transmit, ior, glow, abbe in (
            ('IceBlue', '68B9EC', .079, .73, 1.51, .038, 43),
            ('Lavender', 'A18CEE', .099, .70, 1.55, .042, 38),
            ('Rose', 'E5A0CD', .084, .68, 1.52, .040, 43),
            ('Clear', 'E8F2FA', .029, .94, 1.53, .016, 39),
            ('Opal', 'C7B7EB', .168, .44, 1.48, .076, 43),
        )
    ]
    diamond = surface(bpy.data.materials.new('MAT_Engagement_Diamond'), 'F4F9FF', .043, .93, 2.42, .024, 55)
    window_glass = [surface(bpy.data.materials.new('MAT_Window_' + name), color, .155, .52, 1.49, .19)
                    for name, color in (('IceBlue', '86BDEB'), ('Lavender', 'B29AE3'), ('Rose', 'E8A1C9'))]
    stone = surface(bpy.data.materials['Architectural clay • limestone'], 'EEDFD9', .56)
    surface(bpy.data.materials['Architectural clay • carved limestone'], 'FAEADD', .44)
    surface(bpy.data.materials['Architectural clay • slate roof'], '8B9DBB', .38)
    surface(bpy.data.materials['Architectural clay • dressed plinth stone'], 'DBCACC', .55)

    def coat(obj, materials, indices=None):
        used = range(len(materials)) if indices is None else sorted(set(indices))
        obj.data.materials.clear()
        for index in used:
            obj.data.materials.append(materials[index])
        if indices is not None:
            slots = {index: slot for slot, index in enumerate(used)}
            for polygon, index in zip(obj.data.polygons, indices):
                polygon.material_index = slots[index]
        return obj

    def crystal(owner, name, x, y, sections, height, sides, angle, palette, lean=(0, 0), distortion=.165):
        vertices, faces, pigments = [], [], []
        bottom = sections[0][0]
        for level, (z, radius) in enumerate(sections):
            t = (z - bottom) / (height - bottom)
            corners = []
            for i in range(sides):
                a = angle + math.tau * i / sides
                rng = math.sin(2.4 * i + .99)
                turn = 0 if not level else distortion * (.39 * math.sin(1.7 * level) + .56 * rng)
                r = radius * (1 + distortion * rng * (.06 if not level else .52))
                h = z + (distortion * radius * .47 * math.sin(2 * i + 1.6 * level) if level else 0)
                corners.append((x + t * lean[0] + r * math.cos(a + turn),
                                y + t * lean[1] + r * math.sin(a + turn), h))
            for i, point in enumerate(corners):
                # Cut back each corner to expose a narrow polished bevel between the broad faces.
                for neighbor in (corners[i - 1], corners[(i + 1) % sides]):
                    vertices.append(tuple(p + .091 * (q - p) for p, q in zip(point, neighbor)))
        segments = sides * 2
        faces.append(tuple(reversed(range(segments))))
        pigments.append(palette[0])
        for level in range(len(sections) - 1):
            for i in range(segments):
                j = (i + 1) % segments
                a, b = level * segments, (level + 1) * segments
                if (level + i) % 2:
                    faces.extend(((a + i, a + j, b + j), (a + i, b + j, b + i)))
                else:
                    faces.extend(((a + i, a + j, b + i), (a + j, b + j, b + i)))
                facet = i // 2
                if i % 2 == 0:
                    tint = 4 if (facet + level) % 6 == 0 else 3
                    pigments.extend((tint, tint))
                else:
                    tint = palette[facet % len(palette)]
                    pigments.extend((tint, 3 if (facet * 3 + level) % 11 == 4 else tint))
        apex = len(vertices)
        vertices.append((x + lean[0], y + lean[1], height))
        last = apex - segments
        for i in range(segments):
            faces.append((last + i, last + (i + 1) % segments, apex))
            pigments.append(3 if i % 4 != 3 else palette[i // 2 % len(palette)])
        return coat(kit.mesh(owner, name, vertices, faces), glass, pigments)

    def radius_at(z, levels):
        lo, hi = next((lo, hi) for lo, hi in zip(levels, levels[1:]) if lo[0] <= z <= hi[0])
        return lo[1] + (hi[1] - lo[1]) * (z - lo[0]) / (hi[0] - lo[0])

    for i in range(1, 9):
        bpy.data.objects.remove(bpy.data.objects[f'Central spire seam {i}'], do_unlink=True)

    for i, spec in enumerate(kit.spires):
        name = spec.obj.name
        if name == 'Central spire':
            base, palette, tilt = 23.31, (0, 3, 1, 4, 0, 2), (.07, -.03)
        elif 'spire shoulder' in name:
            base = 20.85 + .091 * (i % 3)
            palette, tilt = (1, 3, 0, 4, 2), (math.copysign(.10, spec.x), -.06)
        else:
            base = spec.levels[3][0] + .09
            choice = i % 3
            palette, tilt = (choice, 3, (choice + 1) % 3, 4, choice), (math.copysign(.12, spec.x), .045 * (i % 3 - 1))
        seal_stone_base(spec.obj, kit.world_height(base))
        seats = base - .082
        levels = [(seats, radius_at(seats, spec.levels) * .929)] + [(z, r) for z, r in spec.levels if z > base + .41]
        sections = []
        for (z0, r0), (z1, r1) in zip(levels, levels[1:]):
            sections.append((z0, r0))
            if z1 - z0 > 4.2:
                sections.append(((z0 + z1) / 2, (r0 + r1) * .503))
        sections.append(levels[-1])
        crystal(crowns, name + ' faceted crown', spec.x, spec.y, sections, spec.tip, spec.sides, spec.angle, palette, tilt)

    def cluster(name, x, y, ridge, scale, shade):
        socket = [(ridge - .10, .51 * scale), (ridge + .05, .59 * scale), (ridge + .215, .50 * scale)]
        coat(kit.loft(clusters, name + ' stone seat', x, y, socket, sides=8), [stone])
        for i, (ox, oy, r, h, sides, dx, dy) in enumerate((
            (0, 0, .28, 1.94, 6, .025, .065), (-.335, -.093, .148, 1.31, 5, -.40, -.17),
            (.329, .118, .151, 1.12, 3, .32, .22), (.031, -.316, .126, .84, 4, .065, -.27),
        ), 1):
            z = ridge + .104 + i * .020
            levels = [(z, r * scale * .82), (z + h * scale * .29, r * scale), (z + h * scale * .66, r * scale * .78)]
            crystal(clusters, f'{name} shard {i}', x + ox * scale, y + oy * scale, levels, z + h * scale,
                    sides, .11 + i * .29, ((shade + i) % 3, 3, shade, 4), (dx * scale, dy * scale), distortion=.132)

    for i, y in enumerate((-12.6, -8.4, 7.2, 10.7), 1):
        cluster(f'Nave ridge crystal cluster {i}', 0, y, 19.55, .84 if i == 1 else .73, (i + 1) % 3)
    for side, tag in ((-1, 'West'), (1, 'East')):
        for i, y in enumerate((-5.8, -.7, 5.0), 1):
            cluster(f'{tag} gallery ridge cluster {i}', side * 13.06, y, 13.23, .71 if i == 1 else .60, i % 3)

    def reach_through(spec):
        opening = [(u * .965, spec.sill + (z - spec.sill) * .970 + .038) for u, z in spec.opening]
        cutter = kit.shell(work, spec.name + ' through-light cutter',
                           [[spec.frame(u, d, z) for u, z in opening] for d in (-2.72, -.28)])
        mod = spec.wall.modifiers.new('Masonry through-opening', 'BOOLEAN')
        mod.operation, mod.solver, mod.object = 'DIFFERENCE', 'EXACT', cutter
        with bpy.context.temp_override(object=spec.wall, active_object=spec.wall):
            bpy.ops.object.modifier_apply(modifier=mod.name)
        bpy.data.objects.remove(cutter, do_unlink=True)
        bpy.data.objects.remove(spec.panel, do_unlink=True)

    for i, spec in enumerate(kit.windows):
        if spec.name.endswith(('nave lancet 1', 'nave lancet 7')):
            reach_through(spec)
        outline = [(u * 1.020, spec.sill + (z - spec.sill) * 1.016 - .021) for u, z in spec.opening]
        center = spec.sill + (max(z for u, z in outline) - spec.sill) * .45
        n = len(outline)
        vertices = [spec.frame(u, d, z) for d in (-.319, -.208) for u, z in outline]
        vertices.extend((spec.frame(0, -.319, center), spec.frame(0, -.208, center)))
        faces, colors = [], []
        for j in range(n):
            other = (j + 1) % n
            angle = math.atan2(outline[j][1] - center, outline[j][0])
            sector = round(angle * 3 / math.pi)
            color = (i + sector + 1) % len(window_glass)
            faces.extend(((j, other, 2 * n), (n + other, n + j, 2 * n + 1), (j, n + j, n + other, other)))
            colors.extend((color, color, color))
        coat(kit.mesh(glazing, spec.name + ' faceted stained pane', vertices, faces), window_glass, colors)

    bpy.data.collections.remove(work)
    gem = bpy.data.objects['Main portal faceted engagement stone']
    coat(gem, [diamond, clear], [p.material_index for p in gem.data.polygons])
    for i in (3, 6, 9, 12, 15):
        stone_inset = bpy.data.objects.get(f'Main portal carved archivolt lozenge {i}')
        if stone_inset:
            coat(stone_inset, [opal])

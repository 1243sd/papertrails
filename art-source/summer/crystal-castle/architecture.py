"""Second pass masonry, vaults, openings and roof structure for the approved castle."""

import math
from types import SimpleNamespace

import bpy
from mathutils import Vector


def build_architecture(kit):
    def group(name, parent=kit.castle):
        return kit.collection(name, parent)

    entries = group('PORTAL_MASONRY')
    galleries = group('GOTHIC_ARCADES')
    windows = group('LANCETS_AND_TRACERY')
    columns = group('CARVED_COLUMNS')
    buttresses = group('FLYING_BUTTRESSES')
    roofing = group('ROOF_MASONRY')
    rails = group('TERRACE_BALUSTRADE')
    cutters = group('WINDOW_CUTTERS')
    cutters.hide_render = True

    def material(name, value, tint=1):
        result = bpy.data.materials.new(name)
        result.use_nodes = True
        result.diffuse_color = (value, value * tint, value * tint ** 2, 1)
        shader = next(n for n in result.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        shader.inputs['Base Color'].default_value = result.diffuse_color
        shader.inputs['Roughness'].default_value = .76
        return result

    limestone = material('Architectural clay • limestone', .56, .981)
    carved = material('Architectural clay • carved limestone', .68, .987)
    slate = material('Architectural clay • slate roof', .285, 1.054)
    soffit = material('Architectural clay • window recess', .133, 1.052)
    cornice = material('Architectural clay • dressed plinth stone', .48, .985)
    ring_stone = material('Architectural clay • warm wedding relief', .77, .958)
    for obj in kit.castle.all_objects:
        if obj.type == 'MESH':
            obj.data.materials[0] = slate if obj.name.endswith(('pitched roof', 'chapel roof', 'gallery roof')) else limestone

    def finish(obj, mat=carved):
        obj.data.materials[0] = mat
        return obj

    def frontal(x, y, direction):
        return lambda u, d, z: (x + u, y + direction * d, z)

    def lateral(x, y, direction):
        return lambda u, d, z: (x + direction * d, y + u, z)

    def prism(owner, name, frame, contour, depths, mat=carved):
        return finish(kit.shell(owner, name, [[frame(u, d, z) for u, z in contour] for d in depths]), mat)

    def slab(owner, name, frame, u0, u1, z0, z1, d0, d1, mat=carved):
        return prism(owner, name, frame, [(u0, z0), (u1, z0), (u1, z1), (u0, z1)], (d0, d1), mat)

    def arch(owner, name, frame, inner, outer, depths, mat=carved):
        size = len(inner)
        points = [frame(u, d, z) for d in depths for outline in (inner, outer) for u, z in outline]
        faces = []
        for i in range(size - 1):
            j = i + 1
            faces.extend(((i, j, size + j, size + i), (2 * size + i, 3 * size + i, 3 * size + j, 2 * size + j),
                          (i, 2 * size + i, 2 * size + j, j), (size + i, size + j, 3 * size + j, 3 * size + i)))
        for i in (0, size - 1):
            faces.append((i, size + i, 3 * size + i, 2 * size + i))
        return finish(kit.mesh(owner, name, points, faces), mat)

    def pointed_arch(owner, name, frame, inner, outer, depths, mat=carved):
        return arch(owner, name, frame, kit.pointed(*inner), kit.pointed(*outer), depths, mat)

    def sweep(owner, name, path, half_width, half_height, mat=carved):
        rings = []
        for i, p in enumerate(path):
            before = path[max(0, i - 1)]
            after = path[min(len(path) - 1, i + 1)]
            dx, dy = after[0] - before[0], after[1] - before[1]
            length = math.hypot(dx, dy)
            nx, ny = -dy / length * half_width, dx / length * half_width
            x, y, z = p
            rings.append([(x + side * nx, y + side * ny, z + height * half_height)
                          for side, height in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
        return finish(kit.shell(owner, name, rings), mat)

    def column(owner, name, x, y, base, crown, radius, mat=carved):
        return finish(kit.loft(owner, name, x, y, [(base, radius * 1.48), (base + .16, radius * 1.51),
                      (base + .28, radius * 1.20), (base + .46, radius), (crown - .50, radius * .92),
                      (crown - .30, radius * 1.35), (crown - .14, radius * 1.53), (crown, radius * 1.49)],
                      sides=12), mat)

    def wedding_relief(frame, height):
        band = ((-.102, -.104), (.102, -.104), (.124, -.075), (.124, .05),
                (.091, .091), (-.091, .091), (-.124, .05), (-.124, -.075))
        count, sections = len(band), 72
        radius, center = .74, .55
        crossing = math.acos(center / radius)
        for side, name, over in ((-1, 'left wedding band', crossing), (1, 'right wedding ring', math.pi + crossing)):
            vertices, faces = [], []
            for i in range(sections):
                angle = math.tau * i / sections
                offset = abs(math.remainder(angle - over, math.tau))
                t = min(1, max(0, (offset - .34) / .25))
                lift = .25 * (1 - t * t * (3 - 2 * t))
                for r, d in band:
                    vertices.append(frame(side * center + (radius + r) * math.cos(angle), .073 + lift + d,
                                          height + (radius + r) * math.sin(angle)))
                for j in range(count):
                    a, b, k = i * count, (i + 1) % sections * count, (j + 1) % count
                    faces.append((a + j, a + k, b + k, b + j))
            finish(kit.mesh(entries, 'Main portal ' + name, vertices, faces), ring_stone)

        outline = [(center - .33, height + .99), (center - .205, height + 1.175),
                   (center + .205, height + 1.175), (center + .33, height + .99), (center, height + .772)]
        n = len(outline)
        vertices = [frame(u, d, z) for d in (-.035, .173) for u, z in outline]
        vertices.append(frame(center, .273, height + 1.018))
        faces = [tuple(reversed(range(n)))]
        for i in range(n):
            j = (i + 1) % n
            faces.extend(((i, j, n + j, n + i), (n + i, n + j, 2 * n)))
        gem = finish(kit.mesh(entries, 'Main portal faceted engagement stone', vertices, faces), carved)
        gem.data.materials.append(ring_stone)
        for polygon in gem.data.polygons[1:]:
            if len(polygon.vertices) == 3 and polygon.index % 4 == 2:
                polygon.material_index = 1

    def portal(name, y, direction, factor, base):
        frame = frontal(0, y, direction)
        def profile(w, spring, high, foot=0):
            return (w * factor, base + foot, base + spring * factor, base + high * factor)

        for label, inner, outer, depths, mat in (
            ('inner jamb and arch', (4.32, 6.71, 12.19), (4.93, 7.06, 12.75), (-.78, .47), limestone),
            ('middle archivolt', (4.89, 7.02, 12.71), (5.50, 7.33, 13.30), (-.19, .79), carved),
            ('outer archivolt', (5.46, 7.31, 13.24), (6.07, 7.65, 13.91), (-.14, 1.12), cornice),
            ('carved edge roll', (5.89, 7.57, 13.72), (6.08, 7.71, 13.97), (.93, 1.21), carved),
        ):
            pointed_arch(entries, f'{name} {label}', frame, profile(*inner), profile(*outer, foot=-.025),
                         tuple(d * factor for d in depths), mat)
        for side in (-1, 1):
            for j, x in enumerate((5.65, 5.24, 4.79)):
                column(columns, f'{name} clustered jamb {side} {j + 1}', side * x * factor,
                       y + direction * (.83 - j * .19) * factor, base + .03 * j,
                       base + (7.32 - j * .20) * factor, (.28 - j * .025) * factor)
        if factor > .9:
            wedding_relief(frame, base + 15.81)
            inside = kit.pointed(*profile(5.46, 7.31, 13.24))
            outside = kit.pointed(*profile(6.07, 7.65, 13.91, foot=-.025))
            for i in range(2, len(inside) - 2):
                u, z = (Vector(inside[i]) + Vector(outside[i])) * .5
                tangent = (Vector(inside[i + 1]) - Vector(inside[i - 1])).normalized()
                normal = Vector((-tangent.y, tangent.x))
                center = Vector((u, z))
                lengths = (.105, .215) if i != len(inside) // 2 else (.16, .275)
                diamond = [(center + v)[:] for v in (-tangent * lengths[0], normal * lengths[1],
                            tangent * lengths[0], -normal * lengths[1])]
                prism(entries, f'{name} carved archivolt lozenge {i - 1}', frame, diamond, (1.084, 1.177))

    portal('Main portal', -18.58, -1, 1, 1.22)
    portal('Chapel portal', 15.20, 1, .613, 1.229)
    for side in (-1, 1):
        finish(kit.box(entries, f'Main portal bearing plinth {side}', side * 5.32, -19.29,
                       2.26, 1.39, .76, 1.30), cornice)
        finish(kit.box(entries, f'Main portal plinth top {side}', side * 5.33, -19.27,
                       2.33, 1.44, 1.26, 1.37))

    for i, y in enumerate((-7.22, .26, 8.04)):
        pointed_arch(entries, f'Nave interior transverse rib {i + 1}', frontal(0, y, 1),
                     (4.54, 1.252, 8.1, 12.10), (4.87, 1.19, 8.44, 12.91), (-.23, .24), limestone)

    for side, side_name in ((-1, 'West'), (1, 'East')):
        for direction, front_name in ((-1, 'forecourt'), (1, 'garden')):
            name = f'{side_name} {front_name}'
            for i, x in enumerate((14.32, 18.40, 22.48, 26.56), 1):
                frame = frontal(side * x, direction * 10.46, direction)
                opening = kit.pointed(1.55, 1.24, 4.67, 6.33)
                outer = [(u * 2.02 / 1.55, 1.18 if j in (0, len(opening) - 1) else 6.96)
                         for j, (u, z) in enumerate(opening)]
                arch(galleries, f'{name} arcade bay {i}', frame, opening, outer, (-.66, .35), limestone)
                pointed_arch(galleries, f'{name} carved arch {i}', frame, (1.47, 1.25, 4.65, 6.21),
                             (1.79, 1.20, 4.88, 6.58), (.20, .61))
            for i, x in enumerate((12.29, 16.36, 20.44, 24.52, 28.57), 1):
                column(columns, f'{name} arcade column {i}', side * x, direction * 11.04,
                       1.19 + i * .004, 6.96 + .016 * i, .31)
            span = side * 20.46
            for i, (z, h, d) in enumerate(((6.91, .35, .65), (7.22, .19, .46), (7.49, .13, .35))):
                finish(kit.box(galleries, f'{name} gallery cornice {i + 1}', span, direction * (10.67 + .045 * i),
                               17.02 - .12 * i, d, z - h / 2, z + h / 2), (carved, cornice, carved)[i])

    def recess(name, target, frame, z, width, height):
        outline = kit.pointed(width, z, z + height * .55, z + height)
        hole = prism(cutters, name + ' void', frame, outline, (-.46, .32), limestone)
        hole.display_type = 'WIRE'
        mod = target.modifiers.new(name + ' recessed opening', 'BOOLEAN')
        mod.operation, mod.solver, mod.object = 'DIFFERENCE', 'EXACT', hole
        with bpy.context.temp_override(object=target, active_object=target):
            bpy.ops.object.modifier_apply(modifier=mod.name)
        bpy.data.objects.remove(hole, do_unlink=True)
        backing = [(u * 1.04, z + (h - z) * 1.019 - .02) for u, h in outline]
        backing_obj = prism(windows, name + ' recessed stone panel', frame, backing, (-.50, -.345), soffit)
        kit.window_specs.append(SimpleNamespace(name=name, frame=frame, opening=outline, panel=backing_obj,
                                                wall=target, sill=z, width=width))
        pointed_arch(windows, name + ' dressed stone surround', frame, (width * .92, z + .025, z + height * .54, z + height * .965),
                     (width * 1.22, z - .12, z + height * .59, z + height + .19), (-.055, .19))
        slab(windows, name + ' stone sill', frame, -width * 1.27, width * 1.27, z - .17, z + .018, -.13, .28, cornice)
        slab(windows, name + ' central mullion', frame, -.067, .067, z - .05, z + height * .88, -.39, .055)
        for side in (-1, 1):
            prism(windows, f'{name} angled tracery {side}', frame,
                  [(side * .035, z + height * .54), (side * width * .77, z + height * .67),
                   (side * width * .69, z + height * .73), (side * .035, z + height * .64)], (-.36, -.075))

    for side, side_name in ((-1, 'West'), (1, 'East')):
        wall = bpy.data.objects[f'{side_name} nave wall']
        for i, y in enumerate((-11.20, -7.74, -3.66, .01, 4.04, 8.30, 11.16), 1):
            recess(f'{side_name} nave lancet {i}', wall, lateral(side * 7.19, y, side), 7.89, .68, 3.55)
        facade = bpy.data.objects[f'{side_name} upper gallery mass']
        for direction, face, axis in ((-1, 'forecourt', -9.23), (1, 'garden', 9.29)):
            for i, x in enumerate((12.98, 15.33, 17.46), 1):
                recess(f'{side_name} {face} gallery lancet {i}', facade, frontal(side * x, axis, direction), 7.62, .59, 2.45)
        end_wall = bpy.data.objects[f'{side_name} outer pavilion']
        for i, y in enumerate((-1.48, 0, 1.48), 1):
            frame = lateral(side * (26.43 + 3.94 * math.cos(math.pi / 8)), y, side)
            recess(f'{side_name} end pavilion lancet {i}', end_wall, frame, 2.73, .42, 3.26)
        for label, x, y, peak, radius, direction in (
            ('nave front', 6.25, -11.8, 25.35, 1.65, -1), ('front shoulder', 10.85, -8.23, 28.65, 2.1, -1),
            ('rear shoulder', 10.6, 8.1, 30.85, 2.17, 1), ('outer forecourt', 28.11, -7.63, 16.15, 1.93, -1),
            ('outer garden', 27.22, 6.12, 14.45, 1.75, 1), ('high flank', 7.17, 1.56, 34.0, 2.5, -1),
        ):
            shaft = bpy.data.objects[f'{side_name} {label} tower']
            spring = peak * .59
            z = spring - 5.33
            span = min(2.75, spring * .26)
            r = radius * (1 - .14 * ((z + span / 2 - 2.52) / (spring - 1.72 - 2.52)))
            frame = frontal(side * x, y + direction * r * math.cos(math.pi / 8), direction)
            recess(f'{side_name} {label} tower lancet', shaft, frame, z, .244 * radius, span)
            for flank in (-1, 1):
                u = flank * radius * .334
                slab(columns, f'{side_name} {label} fluted jamb {flank}', frame, u - .062, u + .062,
                     z - .55, z + span + .26, -.15, .153)
                slab(columns, f'{side_name} {label} jamb capital {flank}', frame, u - .105, u + .105,
                     z + span + .20, z + span + .34, -.133, .186, cornice)
            finish(kit.loft(roofing, f'{side_name} {label} tower cornice', side * x, y,
                            [(spring - 1.38, radius * .933), (spring - 1.18, radius * .99),
                             (spring - 1.04, radius * .982), (spring - .90, radius * .927)], sides=8), cornice)

        for i, y in enumerate((-11.74, 11.61), 1):
            name = f'{side_name} flying buttress {i}'
            finish(kit.loft(buttresses, name + ' outer pier', side * 13.76, y,
                            [(1.20 + i * .013, 1.03), (1.59, 1.05), (2.01, .83), (7.64, .77),
                             (8.24, .63), (10.15, .55), (10.46, .50)], tip=12.13), limestone)
            for j, (offset, width, thickness, mat) in enumerate(((0, .44, .47, limestone), (.53, .47, .11, carved))):
                path = [(side * (6.94 + 6.85 * t), y, 12.41 - .73 * t - 2.45 * t * t + offset)
                        for t in (.009 * j + (1 - .018 * j) * k / 16 for k in range(17))]
                sweep(buttresses, f'{name} structural rib {j + 1}', path, width, thickness, mat)

    def roof(name, x, y0, y1, width, eave, ridge):
        for side in (-1, 1):
            for i in range(5):
                # Raised laid courses across the slope, with separate dressed eaves.
                t = i / 5
                xx = x + side * width * (.995 - t)
                zz = eave + (ridge - eave) * t
                sweep(roofing, f'{name} roof course {side} {i + 1}', [(xx, y0 + .026, zz), (xx, y1 - .024, zz)],
                      .082 if i else .17, .068 if i else .14, carved if not i else slate)
            for direction, y in ((-1, y0), (1, y1)):
                path = [(x + side * width * t, y - direction * .045, ridge + .025 - (ridge - eave) * t)
                        for t in (.008, .27, .55, .82, 1.005)]
                sweep(roofing, f'{name} gable verge {side} {direction}', path, .135, .138)
        sweep(roofing, name + ' raised ridge cap', [(x, y0 + .01, ridge), (x, y1 - .01, ridge)], .205, .175)

    roof('Nave', 0, -15.6, 13.14, 7.525, 13.64, 19.45)
    roof('Chapel', 0, 10.55, 15.45, 4.85, 9.8, 13.75)
    for side, name in ((-1, 'West'), (1, 'East')):
        roof(name + ' upper gallery', side * 13.06, -9.59, 9.64, 5.85, 10.97, 13.13)
        roof(name + ' lower gallery', side * 22.3, -6.40, 6.53, 5.775, 7.65, 9.42)

    spire_shape = ((22.82, 4.11), (26.5, 3.53), (30, 3.38), (33.64, 2.76), (37.80, 2.10), (41.26, 1.23), (44.7, .66))
    for i in range(8):
        a = math.pi / 8 + math.tau * i / 8
        path = [(r * math.cos(a), .14 + r * math.sin(a), z) for z, r in spire_shape]
        # Sweep takes a plan tangent. The faceted taper gives it a stable radial direction.
        sweep(roofing, f'Central spire seam {i + 1}', path, .109, .19)

    # Rebuild the two approved bridge sides as open stone balustrades on the original deck curve.
    for side, name in ((-1, 'West'), (1, 'East')):
        bpy.data.objects.remove(bpy.data.objects[f'{name} bridge parapet'], do_unlink=True)
        x = side * 4.68
        for label, height, width, depth, mat in (('curb', .028, .238, .063, cornice), ('cap', .712, .216, .059, carved)):
            path = [(x, kit.bridge_y(t), kit.bridge_deck(t) + height) for t in (.002 + .996 * s for s in kit.stations)]
            sweep(kit.approach, f'{name} bridge {label}', path, width, depth, mat)
        for i in range(39):
            t = .012 + .976 * i / 38
            y, z = kit.bridge_y(t), kit.bridge_deck(t)
            r = .205 if i % 6 == 0 or i == 38 else .102
            finish(kit.loft(kit.approach, f'{name} bridge baluster {i + 1}', x, y,
                            [(z + .057, r * 1.10), (z + .16, r), (z + .27, r * .75), (z + .40, r),
                             (z + .53, r * .74), (z + .68, r * 1.12)], sides=8), carved)

    # A terrace rail along the rear arc of the high podium leaves the first-pass stairs fully open.
    rear = [(x * .937, y * .937) for x, y in kit.footprint if y > 13.8]
    path = [(x, y, 1.97) for x, y in rear]
    sweep(rails, 'Rear terrace continuous stone rail', path, .137, .087)
    count = 0
    for (x0, y0), (x1, y1) in zip(rear, rear[1:]):
        if math.hypot(x1 - x0, y1 - y0) < .80:
            continue
        count += 1
        x, y = (x0 + x1) * .5, (y0 + y1) * .5
        finish(kit.loft(rails, f'Rear terrace stone baluster {count}', x, y,
                        [(1.20, .154), (1.36, .112), (1.54, .138), (1.72, .092), (1.92, .134)], sides=8))
    bpy.data.collections.remove(cutters)

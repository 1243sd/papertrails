"""The wedding entrance archivolts, carved stone jambs and rose window."""

import math

from mathutils import Vector


def build_entrance(kit, group):
    materials = kit.materials

    def pointed(width, spring, tip, foot):
        shift = .66 * width
        radius = width + shift
        end = math.acos(shift / radius)
        angles = (end * i / 32 for i in range(32))
        arc = [(radius * math.cos(a) - shift, spring + (tip - spring) * math.sin(a) / math.sin(end)) for a in angles]
        return [Vector(p) for p in [(width, foot), *arc, (0, tip), *((-x, z) for x, z in reversed(arc)), (-width, foot)]]

    def relief(name, points, rear, front, material):
        rings = [[(x, y, z) for x, z in points] for y in (rear, front)]
        return kit.finish(kit.shell(group, name, rings), materials[material])

    def pipe(name, path, y, radius, material='gold', closed=False):
        points = [(x, y, z) for x, z in path]
        return kit.finish(kit.tube(group, name, points, radius, 8, closed), materials[material])

    def moulding(name, inside, outside, cross_section, material):
        rings = []
        for a, b in zip(inside, outside):
            rings.append([(a.lerp(b, t).x, y, a.lerp(b, t).y) for t, y in cross_section])
        return kit.finish(kit.shell(group, name, rings), materials[material])

    def lens(name, contour, center, y, material, crown=.065, depth=.090):
        count = len(contour)
        points = [(x, y + depth, z) for x, z in contour] + [(x, y, z) for x, z in contour]
        points.append((center.x, y - crown, center.y))
        faces = [tuple(range(count))]
        for i in range(count):
            j = (i + 1) % count
            faces.extend(((i, j, count + j, count + i), (count + i, count + j, 2 * count)))
        return kit.finish(kit.mesh(group, name, points, faces), materials[material])
    leaf_vertices, leaf_faces = [], []

    def leaf(root, tip, y, width):
        direction = tip - root
        transverse = Vector((-direction.y, direction.x)).normalized()
        outlines = [root, root + direction * .32 + transverse * width,
                    root + direction * .70 + transverse * width * .64, tip,
                    root + direction * .70 - transverse * width * .60, root + direction * .31 - transverse * width]
        center = root + direction * .52
        begin = len(leaf_vertices)
        leaf_vertices.extend((x, y + .03, z) for x, z in outlines)
        leaf_vertices.extend((p.x, h, p.y) for p, h in ((center, y - width * .70), (center, y + .062)))
        for i in range(6):
            a, b = begin + i, begin + (i + 1) % 6
            leaf_faces.extend(((a, b, begin + 6), (b, a, begin + 7)))

    inner = pointed(4.90, 5.94, 10.80, -.007)
    inner_rim = pointed(5.37, 6.23, 11.32, -.007)
    middle_in = pointed(5.30, 6.18, 11.25, -.028)
    middle_rim = pointed(5.90, 6.60, 11.78, -.028)
    outer_in = pointed(5.82, 6.55, 11.72, -.061)
    outer_rim = pointed(6.42, 6.99, 12.24, -.061)
    for name, a, b, front, rear, material in (
        ('inner pearl return', inner, inner_rim, -.54, 1.12, 'ivory'),
        ('recessed stone archivolt', middle_in, middle_rim, -.92, .63, 'pearl'),
        ('outer beveled archivolt', outer_in, outer_rim, -1.22, .35, 'ivory'),
    ):
        section = ((0, front + .13), (.17, front), (.82, front), (1, front + .17), (1, rear - .13),
                   (.88, rear), (.12, rear), (0, rear - .09))
        moulding('Portal ' + name, a, b, section, material)

    for name, a, b, t, y, radius in (
        ('beaded inner gold edge', inner, inner_rim, .23, -.562, .054),
        ('gold ogee trace', middle_in, middle_rim, .18, -.953, .054),
        ('fine gold ogee border', middle_in, middle_rim, .81, -.970, .032),
        ('outer champagne crest', outer_in, outer_rim, .91, -1.234, .061),
        ('outer inner gold line', outer_in, outer_rim, .156, -1.235, .038),
    ):
        path = [p.lerp(q, t) for p, q in zip(a, b)]
        path[0].y, path[-1].y = .13 + 1.5 * radius, .13 + 1.5 * radius
        pipe('Portal ' + name, path, y, radius)

    for index in range(4, len(middle_in) - 4, 4):
        p = middle_in[index].lerp(middle_rim[index], .51)
        tangent = (middle_in[index + 1] - middle_in[index - 1]).normalized()
        normal = Vector((-tangent.y, tangent.x))
        for side in (-1, 1):
            root = p - tangent * .07
            leaf(root, p + tangent * .13 + normal * .127 * side, -1.02, .040)
        plate = [p + d for d in (tangent * .063, normal * .059, -tangent * .063, -normal * .059)]
        lens(f'Portal ogee lozenge {index}', plate, p, -1.067,
             ('ice', 'lavender', 'rose', 'clear')[index // 4 % 4], .036, .085)

    for side in (-1, 1):
        left = side < 0
        for i, (x, y, radius, height) in enumerate(((5.25, -.55, .15, 5.93), (5.68, -.96, .18, 6.27),
                                                    (6.19, -1.14, .21, 6.65)), 1):
            x *= side
            name = f'Portal {"west" if left else "east"} jamb {i}'
            profile = ((-.011 - .012 * i, 1.67), (.095, 1.67), (.15, 1.47), (.24, 1.47), (.292, 1.28),
                       (.39, 1.08), (height - .63, .94), (height - .52, 1.12), (height - .37, 1.19),
                       (height - .25, 1.47), (height - .12, 1.54), (height, 1.32))
            rings = [[(x + radius * scale * (1 if n % 2 == 0 else .86) * math.cos(a),
                       y + radius * scale * (1 if n % 2 == 0 else .86) * math.sin(a), z)
                      for n, a in enumerate(math.tau * j / 24 for j in range(24))] for z, scale in profile]
            kit.finish(kit.shell(group, name + ' carved stone column', rings), materials['pearl'])
            for collar, z, scale in (('foot', .225 + .011 * i, 1.48), ('neck', height - .526, 1.18),
                                     ('capital', height - .164, 1.55)):
                kit.finish(kit.loft(group, name + ' gilded ' + collar, x, y,
                                    [(z - .032, radius * scale * .93), (z - .015, radius * scale),
                                     (z + .025, radius * scale), (z + .039, radius * scale * .95)], sides=24), materials['gold'])
            for direction in (-1, 1):
                root = Vector((x, height - .49))
                leaf(root, root + Vector((radius * direction * 1.01, .35)), y - radius * 1.07, .056)
            for z in (1.17, 2.24, 3.51, 4.68):
                root = Vector((x, z))
                leaf(root - Vector((0, .13)), root + Vector((side * .066, .14)), y - radius, .031)

        # Tall stained-glass bands read on both sides of the opening while keeping it clear.
        jamb_sleeve = [Vector((side * (6.39 + x), z)) for x, z in ((-.195, .78), (.195, .78), (.195, 5.78),
                                                                  (.13, 6.04), (0, 6.28), (-.13, 6.04), (-.195, 5.78))]
        relief(f'Portal jamb panel stone sleeve {side}', jamb_sleeve, -.82, -1.24, 'pearl')
        pipe(f'Portal jamb gold lancet perimeter {side}', jamb_sleeve, -1.256, .035, closed=True)
        for index, z in enumerate((1.31, 2.15, 2.99, 3.83, 4.67, 5.51)):
            center = Vector((side * 6.39, z))
            pane = [center + Vector(p) for p in ((0, -.34), (.115, -.18), (.115, .16), (0, .36), (-.115, .16), (-.115, -.18))]
            lens(f'Portal jamb glass {side} {index + 1}', pane, center, -1.282,
                 ('ice', 'rose', 'lavender', 'clear', 'lavender', 'ice')[index], .037)
            pipe(f'Portal jamb leading {side} {index + 1}', pane, -1.275, .022, closed=True)

    crown = Vector((0, 11.55))
    crown_outline = [crown + Vector(p) for p in ((0, -.31), (.24, -.08), (.19, .24), (0, .52), (-.19, .24), (-.24, -.08))]
    lens('Portal keystone crystal', crown_outline, crown + Vector((0, .08)), -1.36, 'ice', .23, .28)
    pipe('Portal keystone gold fillet', crown_outline, -1.34, .038, closed=True)
    for side in (-1, 1):
        for i in range(3):
            root = crown + Vector((side * (.19 + .13 * i), -.19 + .06 * i))
            leaf(root, root + Vector((side * (.21 + i * .025), .32 + i * .03)), -1.28, .068)

    rose = Vector((0, 13.70))

    def polar(r, a):
        return rose + Vector((r * math.cos(a), r * math.sin(a)))

    def circle(r):
        return [polar(r, math.tau * i / 80) for i in range(80)]

    plinth = ((-.55, 12.14), (.55, 12.14), (.66, 12.48), (.50, 12.82), (-.50, 12.82), (-.66, 12.48))
    relief('Portal rose window stone heel', plinth, .17, -.75, 'pearl')
    cross = ((1.035, -.59), (1.065, -.88), (1.14, -1.036), (1.245, -1.036), (1.32, -.90), (1.345, -.67),
             (1.31, .13), (1.08, .13))
    rings = []
    for i in range(80):
        a = math.tau * i / 80
        rings.append([(p.x, y, p.y) for r, y in cross for p in (polar(r, a),)])
    faces = []
    for i in range(len(rings)):
        n = len(cross)
        a, b = i * n, (i + 1) % len(rings) * n
        faces.extend((a + j, a + (j + 1) % n, b + (j + 1) % n, b + j) for j in range(n))
    kit.finish(kit.mesh(group, 'Portal circular beveled rose window frame', sum(rings, []), faces), materials['pearl'])
    pipe('Portal rose outer gold border', circle(1.247), -1.034, .040, closed=True)
    pipe('Portal rose inner gold border', circle(1.083), -.908, .029, closed=True)

    for i in range(10):
        a = math.pi / 2 + math.tau * i / 10
        fan = math.pi / 10
        petal = [polar(.47, a - .80 * fan)]
        petal.extend(polar(.60 + .433 * math.sin(math.pi * u) ** .67, a + (2 * u - 1) * .94 * fan)
                     for u in (j / 12 for j in range(13)))
        petal.append(polar(.47, a + .80 * fan))
        lens(f'Portal rose sculpted glass petal {i + 1}', petal, polar(.70, a), -.852,
             ('ice', 'lavender', 'rose', 'ice', 'clear')[i % 5], .085, .115)
        pipe(f'Portal rose gold petal tracery {i + 1}', petal, -.871, .026, closed=True)
        pipe(f'Portal rose petal setting {i + 1}', [polar(.395, a), polar(1.085, a)], -.758, .033, 'gold_shadow')
        root = polar(.49, a + fan)
        leaf(root, polar(.84, a + fan), -.920, .057)

    lens('Portal rose window central warm opal', circle(.423), rose, -.845, 'warm', .074, .083)
    pipe('Portal rose central wedding medallion bezel', circle(.448), -.868, .038, closed=True)
    for side in (-1, 1):
        center = rose + Vector((.142 * side, 0))
        crossing = math.acos(.142 / .222)
        lift_at = crossing if side == -1 else math.pi + crossing
        angles = [math.tau * i / 64 for i in range(64)]
        paths = [(center.x + .222 * math.cos(a), -.921 - .081 * max(0, 1 - abs(math.remainder(a - lift_at, math.tau)) / .47) ** 2,
                  center.y + .222 * math.sin(a)) for a in angles]
        kit.finish(kit.tube(group, f'Portal rose interwoven wedding band {side}', paths, .047, 10, True), materials['gold'])

    solitaire = rose + Vector((.14, .248))
    diamond = [solitaire + Vector(p) for p in ((0, -.050), (.078, .034), (.044, .089), (-.044, .089), (-.078, .034))]
    lens('Portal rose engagement solitaire', diamond, solitaire + Vector((0, .034)), -1.011, 'clear', .057, .095)

    kit.finish(kit.mesh(group, 'Portal carved acanthus and rose leaves', leaf_vertices, leaf_faces), materials['gold'])

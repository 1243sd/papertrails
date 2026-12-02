"""Six-sided palace lantern with framed glass and suspended crystal drops."""

import math

from mathutils import Vector


def build_lantern(kit, group):
    palette = kit.materials
    gold, dark = palette['gold'], palette['gold_shadow']
    angles = [i * math.tau / 6 - math.pi / 6 for i in range(6)]

    def radial(radius, a, z):
        return Vector((radius * math.cos(a), radius * math.sin(a), z))

    def moulding(name, levels, material=gold):
        return kit.finish(kit.loft(group, name, 0, 0, levels, sides=6, rotation=angles[0]), material)

    def rail(name, points, radius=.032, material=gold, closed=False):
        return kit.finish(kit.tube(group, name, points, radius, 8, closed), material)

    def drop(name, x, y, z, radius, height, shade):
        levels = ((z + height * .29, radius * .61), (z + height * .57, radius), (z + height * .85, radius * .39))
        rings = [[(x + math.cos(a + j * .16) * r, y + math.sin(a + j * .16) * r, h)
                  for a in angles] for j, (h, r) in enumerate(levels)]
        vertices = [p for ring in rings for p in ring] + [(x, y, z), (x, y, z + height)]
        faces = []
        for i in range(6):
            j = (i + 1) % 6
            faces.extend(((18, j, i), (i, j, 6 + i), (j, 6 + j, 6 + i),
                          (6 + i, 6 + j, 12 + j), (6 + i, 12 + j, 12 + i), (12 + i, 12 + j, 19)))
        obj = kit.finish(kit.mesh(group, name, vertices, faces), palette[shade])
        if shade != 'clear':
            obj.data.materials.append(palette['clear'])
            for i in range(0, len(faces), 6):
                obj.data.polygons[i].material_index = 1

    moulding('Lantern lower gilt corolla', ((.76, .17), (.80, .22), (.87, .31), (.94, .36), (1.00, .48), (1.06, .46)))
    moulding('Lantern lower rim bevel', ((1.02, .459), (1.075, .519), (1.10, .518), (1.12, .490)), dark)
    moulding('Lantern roof and gilded cupola', ((2.33, .458), (2.41, .50), (2.47, .535), (2.51, .496),
                                             (2.64, .37), (2.70, .29), (2.78, .24), (2.82, .17)))
    moulding('Lantern turned suspension crown', ((2.79, .169), (2.85, .21), (2.92, .206), (2.945, .14),
                                                  (3.09, .106), (3.16, .15), (3.205, .117)))
    rail('Lantern upper suspension ring', [(0, .147 * math.cos(a), 3.31 + .151 * math.sin(a))
                                          for a in (math.tau * j / 40 for j in range(40))], .029, closed=True)
    rail('Lantern turned hanging hook', [(.172 * math.sin(a), 0, 3.46 + .178 * math.cos(a))
                                        for a in (.23 + 5.4 * j / 37 for j in range(38))], .041)
    moulding('Lantern light socket', ((1.095, .244), (1.147, .205), (1.21, .151), (1.323, .135), (1.35, .109)))
    moulding('Lantern luminous core', ((1.31, .074), (1.40, .132), (1.58, .145), (1.81, .122),
                                     (2.01, .071), (2.11, .036)), palette['warm'])

    # Every panel is a beveled solid set into the edge between two frame ribs.
    ribs = ((.46, 1.083), (.63, 1.37), (.63, 2.10), (.461, 2.413))
    for i, a in enumerate(angles):
        b = angles[(i + 1) % 6]
        prefix = f'Lantern face {i + 1}'
        rail(prefix + ' corner rib', [radial(r, a, z) for r, z in ribs], .043)
        normal = radial(1, a + math.pi / 6, 0)
        left = [radial(r, a, z).lerp(radial(r, b, z), .062) for r, z in ribs]
        right = [radial(r, b, z).lerp(radial(r, a, z), .062) for r, z in ribs]
        outline = left + right[::-1]
        center = sum(outline, Vector()) / len(outline)
        rings = [[center + (v - center) * scale + normal * depth for v in outline]
                 for scale, depth in ((.971, -.057), (1, -.046), (1, -.018), (.964, -.009))]
        kit.finish(kit.shell(group, prefix + ' solid crystal glazing', rings),
                   palette[('clear', 'ice', 'clear', 'lavender', 'ice', 'clear')[i]])
        for _, (r, z) in enumerate(ribs):
            rail(prefix + f' crossbar {z:.3f}', (radial(r, a, z), radial(r, b, z)), .030)
        for tier, z0, curve_sign in (('base', 1.404, 1), ('roof', 2.062, -1)):
            for half in (-1, 1):
                curve = []
                for j in range(15):
                    t = j / 14
                    angle_shift = half * (.37 * (1 - t))
                    point = normal * (.563 + .014 * math.sin(math.pi * t))
                    point += radial(.62 * angle_shift, a + math.pi / 6 + math.pi / 2, 0)
                    point.z = z0 + curve_sign * .25 * t ** .79
                    curve.append(point)
                rail(prefix + f' {tier} gold tracery {half}', curve, .020)
        roof_gem = radial(.267, a, 2.62)
        drop(prefix + ' roof jewel', roof_gem.x, roof_gem.y, roof_gem.z, .079, .245, 'ice' if i % 2 else 'lavender')

    for i, a in enumerate(angles):
        at = radial(.27, a, .54)
        at_top = radial(.32, a, .92)
        rail(f'Lantern drop chain {i + 1}', [at_top, at], .019)
        drop(f'Lantern pendant {i + 1}', at.x, at.y, .26 + .035 * (i % 2), .099, .32 - .035 * (i % 2),
             ('clear', 'lavender', 'ice')[i % 3])
    rail('Lantern central drop chain', ((0, 0, .84), (0, 0, .59)), .031)
    drop('Lantern central pendant', 0, 0, 0, .151, .62, 'clear')

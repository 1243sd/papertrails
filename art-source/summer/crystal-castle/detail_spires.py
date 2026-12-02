"""Faceted crystal towers and their gilded architectural settings."""

import math
import random

from mathutils import Vector


def _crystal(kit, group, name, foot, length, radius, tint, seed, lean=(0, 0), sides=6, profile=None):
    """Cut an asymmetric crown with a broad girdle and long triangular facets."""
    rng = random.Random(seed)
    phase = -math.pi / 2 - math.pi / sides
    angles = [phase + i * math.tau / sides for i in range(sides)]
    asymmetry = [rng.uniform(.86, 1.09) for _ in angles]
    levels = profile or ((0, .54), (.14, .93), (.34, 1), (.56, .77), (.79, .43))
    rings = []
    for row, (t, width) in enumerate(levels):
        ring = []
        for i, angle in enumerate(angles):
            r = radius * width * asymmetry[i] * (1 if profile else rng.uniform(.95, 1.055))
            twist = 0 if profile else math.radians(rng.uniform(-4.2, 4.2)) * (row != 0)
            dz = 0 if row == 0 or profile else rng.uniform(-.035, .035) * length
            ring.append(Vector((foot[0] + t * lean[0] + r * math.cos(angle + twist),
                                foot[1] + t * lean[1] + r * math.sin(angle + twist),
                                foot[2] + t * length + dz)))
        rings.append(ring)

    points = [point for ring in rings for point in ring]
    tip = len(points)
    points.append(Vector((foot[0] + lean[0], foot[1] + lean[1], foot[2] + length)))
    faces = [tuple(reversed(range(sides)))]
    shades = [0]
    for row in range(len(rings) - 1):
        for i in range(sides):
            a, b = row * sides + i, row * sides + (i + 1) % sides
            faces.extend(((a, b, b + sides), (a, b + sides, a + sides)))
            shades.extend((0 if (i + row) % 4 else 1, 0 if (i + row) % 3 else 2))
    for i in range(sides):
        a = (len(rings) - 1) * sides
        faces.append((a + i, a + (i + 1) % sides, tip))
        shades.append(0 if i % 3 else 2)
    obj = kit.finish(kit.mesh(group, name, points, faces), kit.materials[tint])
    secondary = "lavender" if tint in ("ice", "clear") else "ice"
    obj.data.materials.append(kit.materials[secondary])
    obj.data.materials.append(kit.materials["clear" if tint != "clear" else "ice"])
    for face, shade in zip(obj.data.polygons, shades):
        face.material_index = shade
    return rings


def _plinth(kit, group, name, size, height):
    stone = [(0, .90), (.045, .965), (.105, 1), (.24, 1), (.31, .91),
             (.37, .90), (.52, .78), (.61, .78), (.71, .68), (.83, .65), (1, .61)]
    kit.finish(kit.loft(group, name + " beveled pearl stone", 0, 0,
                        [(z * height, r * size) for z, r in stone]), kit.materials["pearl"])
    for i, (z, r, h) in enumerate(((.225, .996, .060), (.58, .789, .065), (.795, .658, .073), (.924, .640, .048)), 1):
        kit.finish(kit.loft(group, f"{name} gilded molding {i}", 0, 0,
                            [(height * (z - h * .5), r * size * .987), (height * z, r * size * 1.021),
                             (height * (z + h * .5), r * size)], sides=8), kit.materials["gold"])

    # Folded fleur ornaments follow the faces of the octagon above the lower course.
    for i in range(8):
        angle = i * math.tau / 8
        outward = Vector((math.cos(angle), math.sin(angle), 0))
        across = Vector((-outward.y, outward.x, 0))
        for side in (-1, 1):
            pattern = ((0, .31, .838), (.072, .34, .831), (.115, .40, .787),
                       (.116, .46, .743), (.073, .49, .740), (.034, .465, .759), (0, .415, .798))
            points = [outward * (r * size) + across * (side * x * size) + Vector((0, 0, z * height))
                      for x, z, r in pattern]
            kit.finish(kit.tube(group, f"{name} petal carving {i}-{side}", points, .0115 * size, sides=6),
                       kit.materials["gold_shadow"])
        points = [outward * (r * size) + Vector((0, 0, z * height)) for z, r in ((.31, .845), (.40, .799), (.50, .74))]
        kit.finish(kit.tube(group, f"{name} fleur stem {i}", points, .014 * size, sides=6), kit.materials["gold"])


def _mount(kit, group, name, x, y, z, radius):
    levels = ((z, radius * .87), (z + radius * .15, radius), (z + radius * .33, radius * .79),
              (z + radius * .46, radius * .67))
    kit.finish(kit.loft(group, name, x, y, levels, sides=8), kit.materials["gold"])


def _gold_tracery(kit, group, rings):
    for side in (0, 2, 4, 6):
        other = (side + 1) % 8
        outward = Vector(((rings[0][side].x + rings[0][other].x) / 2,
                          (rings[0][side].y + rings[0][other].y) / 2, 0)).normalized()
        for tier, (lower, upper) in enumerate(zip(rings, rings[1:]), 1):
            a, b, c, d = lower[side], lower[other], upper[side], upper[other]

            def at(u, t):
                # Sample the exact triangles of the crystal, then offset each wire by its facing normal.
                if u > t:
                    point = a * (1 - u) + b * (u - t) + d * t
                else:
                    point = a * (1 - t) + c * (t - u) + d * u
                return point + outward * .008

            motifs = (((.08, .04), (.50, .48), (.92, .04)), ((.18, .64), (.50, .94), (.82, .64)),
                      ((.19, .28), (.50, .70), (.81, .28)))
            for i, marks in enumerate(motifs, 1):
                points = []
                for (u, h), (v, k) in zip(marks, marks[1:]):
                    points.append(at(u, h))
                    if (u - h) * (v - k) < 0:
                        crossing = (u - h) / (u - h - v + k)
                        points.append(at(u + (v - u) * crossing, h + (k - h) * crossing))
                points.append(at(*marks[-1]))
                kit.finish(kit.tube(group, f"Spire gilded chevron {side}-{tier}-{i}", points, .024 if i == 1 else .016,
                                    sides=6), kit.materials["gold"])
        for i in (side, other):
            kit.finish(kit.tube(group, f"Spire fine gold rib {i}", [ring[i] for ring in rings[:-1]], .029,
                                sides=8), kit.materials["gold"])


def build_spire(kit, group):
    """Crystal tower from molded octagonal base to a clear ice-blue needle."""
    _plinth(kit, group, "Spire tower base", 2.54, 1.44)
    core = _crystal(kit, group, "Spire layered axial crystal", (0, 0, 1.255), 13.39, 1.62, "ice", 51, sides=8,
                    profile=((0, .86), (.20, 1), (.43, .90), (.60, .70), (.76, .53), (.89, .33), (.96, .20)))
    _gold_tracery(kit, group, core)
    palette = ("ice", "lavender", "clear", "rose", "ice", "clear", "lavender", "rose")

    # The buttress crystals start on the broad base and step back towards the main axis.
    lengths = (7.46, 9.95, 8.51, 10.24, 8.80, 5.15, 4.41, 10.07)
    for i, length in enumerate(lengths):
        angle = math.pi / 8 + i * math.tau / len(lengths)
        u, v = math.cos(angle), math.sin(angle)
        x, y = 1.60 * u, 1.60 * v
        seat = .83 if i % 2 else .92
        _mount(kit, group, f"Lower crystal gilded socket {i + 1}", x, y, seat, .51)
        radius = .46 if i in (5, 6) else .54 + .060 * (i % 3)
        _crystal(kit, group, f"Lower buttress crystal {i + 1}", (x, y, seat + .095), length,
                 radius, palette[i], 73 + i, (.57 * u, .57 * v), 5 + i % 3)
        for side in (-1, 1):
            across = Vector((-v, u, 0)) * side
            points = [Vector((x + out * u, y + out * v, z)) + across * s
                      for z, out, s in ((seat, .23, .16), (seat + .88, .49, .215),
                                        (seat + 1.69, .51, .165), (seat + 2.72, .52, .028))]
            kit.finish(kit.tube(group, f"Lower crystal gilded prong {i + 1}-{side}", points, .034, sides=7),
                       kit.materials["gold"])

    for i, (z, length, radius, reach) in enumerate(((4.72, 7.40, .51, .45), (5.12, 6.98, .47, .49),
                                                    (5.32, 8.23, .56, .58), (4.99, 7.71, .46, .43),
                                                    (5.23, 8.00, .48, .60), (4.79, 7.22, .46, .47))):
        angle = (-.12, .98, 2.10, 3.12, 3.92, 5.50)[i]
        u, v = math.cos(angle), math.sin(angle)
        _crystal(kit, group, f"Middle interleaved beryl {i + 1}", (1.23 * u, 1.23 * v, z), length,
                 radius, palette[1 + i], 117 + i, (reach * u, reach * v), 6 + i % 2)

    for i, (z, length) in enumerate(((9.97, 5.06), (10.24, 5.53), (9.65, 4.77), (10.05, 5.18), (10.33, 4.60))):
        angle = .45 + i * math.tau / 5
        u, v = math.cos(angle), math.sin(angle)
        _crystal(kit, group, f"Upper forked needle {i + 1}", (.66 * u, .66 * v, z), length,
                 .28 + .033 * (i % 3), palette[i], 141 + i, (.43 * u, .43 * v), 5 + i % 2)

    _mount(kit, group, "Summit champagne crown clasp", 0, 0, 13.255, .37)
    _crystal(kit, group, "Summit clear ice-blue needle", (0, 0, 13.25), 3.75, .32, "clear", 161, (.019, -.025), 6)
    for i, z in enumerate((13.46, 13.55, 13.29)):
        angle = -.55 + i * math.tau / 3
        u, v = math.cos(angle), math.sin(angle)
        _crystal(kit, group, f"Summit branching crystal {i + 1}", (.13 * u, .13 * v, z), 1.67 + .27 * i,
                 .14, palette[i], 170 + i, (.44 * u, .44 * v), 5 + i % 2)


def build_finial(kit, group):
    """A small freestanding architectural jewel with rings, leaves and pendants."""
    _plinth(kit, group, "Finial octagonal pearl pedestal", .91, .465)
    _mount(kit, group, "Finial lotus retaining collar", 0, 0, .437, .56)
    for i, (z, radius) in enumerate(((.488, .504), (.566, .439), (.650, .365)), 1):
        points = [(radius * math.cos(a), radius * math.sin(a), z) for a in (j * math.tau / 48 for j in range(48))]
        kit.finish(kit.tube(group, f"Finial gold locking ring {i}", points, .024, sides=8, closed=True),
                   kit.materials["gold"])

    center_rings = _crystal(kit, group, "Finial elongated center crystal", (0, 0, .478), 2.42, .422, "ice", 202,
                            (.017, .008), 8)
    for i, angle in enumerate((math.pi * -.52, math.pi * .25, math.pi * .95)):
        u, v = math.cos(angle), math.sin(angle)
        points = [(r * u, r * v, z) for r, z in ((.46, .435), (.43, .64), (.43, .85), (.375, 1.095), (.334, 1.24))]
        kit.finish(kit.tube(group, f"Finial curled gold claw {i + 1}", points, .028, sides=8), kit.materials["gold"])
    for ring in center_rings[1:3]:
        for i in (0, 4):
            p = ring[i]
            q = p * .13 + ring[i - 1] * .87
            kit.finish(kit.tube(group, f"Finial shoulder facet edge {i} {p.z:.2f}", (p, q), .009, sides=6),
                       kit.materials["gold"])

    palette = ("ice", "rose", "lavender", "ice", "clear", "lavender", "rose")
    leaf_lengths = (1.13, 1.49, 1.24, 1.66, 1.08, 1.56, .98)
    for i, length in enumerate(leaf_lengths):
        angle = math.pi * -.56 + i * math.tau / len(leaf_lengths)
        u, v = math.cos(angle), math.sin(angle)
        reach = .39 + .046 * ((i + 1) % 3)
        _mount(kit, group, f"Finial petal setting {i + 1}", .38 * u, .38 * v, .422, .191)
        _crystal(kit, group, f"Finial splayed lotus crystal {i + 1}", (.34 * u, .34 * v, .478 + .035 * (i % 3)),
                 length, .19 + .018 * (i % 3), palette[i], 221 + i, (reach * u, reach * v), 5 + i % 3)

    # The short central drop is supported at the outer molding so that its facets stay visible.
    for i, (angle, size) in enumerate(((-math.pi / 2, .162), (-math.pi * .20, .121), (-math.pi * .80, .121),
                                      (math.pi * .48, .139))):
        u, v = math.cos(angle), math.sin(angle)
        points = [(r * u, r * v, z) for r, z in ((.641, .326), (.748, .302), (.846, .275), (.867, .195))]
        kit.finish(kit.tube(group, f"Finial pendant bracket {i + 1}", points, .021, sides=8), kit.materials["gold"])
        center = Vector((u * .868, v * .868, .192))
        across = Vector((-v, u, 0))
        segments, sides = 20, 6
        vertices = []
        for j in range(segments):
            a = j * math.tau / segments
            normal = Vector((u * math.cos(a), v * math.cos(a), math.sin(a)))
            for k in range(sides):
                b = k * math.tau / sides
                vertices.append(center + normal * (size * .23 + .009 * math.cos(b)) + across * (.009 * math.sin(b)))
        faces = []
        for j in range(segments):
            a, b = j * sides, ((j + 1) % segments) * sides
            faces.extend((a + k, a + (k + 1) % sides, b + (k + 1) % sides, b + k) for k in range(sides))
        kit.finish(kit.mesh(group, f"Finial pendant ring {i + 1}", vertices, faces), kit.materials["gold"])
        _crystal(kit, group, f"Finial clear-cut teardrop pendant {i + 1}", (.87 * u, .87 * v, .163),
                 -size, size * .31, "clear" if i == 0 else "lavender", 241 + i, sides=6)

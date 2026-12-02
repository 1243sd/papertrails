"""Closed mesh primitives and the shared material palette for castle details."""

import math
from types import SimpleNamespace

import bmesh
import bpy
from mathutils import Vector

from crystal import surface


def make_kit():
    materials = {}
    for name, color, roughness, transmission, ior, emission in (
        ('pearl', 'F5E8DB', .35, 0, 1.5, 0),
        ('ivory', 'E1CCD4', .43, 0, 1.5, 0),
        ('gold', 'D9AE72', .24, 0, 1.5, 0),
        ('gold_shadow', 'A97B47', .29, 0, 1.5, 0),
        ('ice', '80C9F6', .077, .68, 1.51, .065),
        ('lavender', 'B49DEC', .102, .65, 1.52, .068),
        ('rose', 'F1ADDC', .105, .64, 1.52, .05),
        ('clear', 'F1F9FF', .038, .91, 1.50, .024),
        ('silk', 'FFF2EA', .42, .42, 1.46, 0),
        ('warm', 'FFC275', .23, 0, 1.50, 3.2),
        ('leaf', '6D8B57', .54, 0, 1.50, 0),
        ('leaf_dark', '3F624D', .55, 0, 1.50, 0),
        ('petal_white', 'FFF2E8', .49, 0, 1.50, 0),
        ('petal_pink', 'EAA7BA', .50, 0, 1.50, 0),
    ):
        mat = surface(bpy.data.materials.new('Castle detail • ' + name), color, roughness, transmission, ior, emission)
        shader = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        if name.startswith('gold'):
            shader.inputs['Metallic'].default_value = 1
        elif name.startswith('petal'):
            shader.inputs['Subsurface Weight'].default_value = .09
        elif name == 'silk':
            shader.inputs['Sheen Weight'].default_value = .32
            shader.inputs['Alpha'].default_value = .58
            mat.surface_render_method = 'BLENDED'
        materials[name] = mat

    def mesh(group, name, vertices, faces):
        center = sum((Vector(p) for p in vertices), Vector()) / len(vertices)
        data = bpy.data.meshes.new(name)
        data.from_pydata([Vector(p) - center for p in vertices], [], faces)
        bm = bmesh.new()
        bm.from_mesh(data)
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        bm.to_mesh(data)
        bm.free()
        data.materials.append(materials['pearl'])
        obj = bpy.data.objects.new(name, data)
        obj.location = center
        group.objects.link(obj)
        return obj

    def finish(obj, material):
        obj.data.materials[0] = material
        return obj

    def shell(group, name, rings, tip=None):
        n = len(rings[0])
        vertices = [p for ring in rings for p in ring]
        faces = [tuple(reversed(range(n)))]
        for i in range(1, len(rings)):
            a, b = (i - 1) * n, i * n
            for j in range(n):
                k = (j + 1) % n
                faces.append((a + j, a + k, b + k, b + j))
        last = len(vertices) - n
        if tip is None:
            faces.append(tuple(range(last, last + n)))
        else:
            faces.extend((last + j, last + (j + 1) % n, len(vertices)) for j in range(n))
            vertices.append(tip)
        return mesh(group, name, vertices, faces)

    def box(group, name, x, y, w, d, base, top):
        outline = ((-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2))
        return shell(group, name, [[(x + u, y + v, z) for u, v in outline] for z in (base, top)])

    def loft(group, name, x, y, levels, tip=None, sides=8, rotation=math.pi / 8, squash=1):
        directions = [(math.cos(rotation + i * math.tau / sides), math.sin(rotation + i * math.tau / sides)) for i in range(sides)]
        rings = [[(x + r * u, y + r * v * squash, z) for u, v in directions] for z, r in levels]
        return shell(group, name, rings, (x, y, tip) if tip is not None else None)

    def tube(group, name, points, radius, sides=8, closed=False):
        points = [Vector(p) for p in points]
        if closed and (points[0] - points[-1]).length < 1e-7:
            points.pop()
        n = len(points)
        tangents = [(points[(i + 1) % n if closed else min(n - 1, i + 1)] -
                     points[(i - 1) % n if closed else max(0, i - 1)]).normalized() for i in range(n)]
        # Parallel transport avoids sudden half twists through a vertical tangent.
        reference = min((Vector(v) for v in ((1, 0, 0), (0, 1, 0), (0, 0, 1))),
                        key=lambda v: abs(v.dot(tangents[0])))
        along = tangents[0]
        across = along.cross(reference).normalized()
        rings = []
        for p, tangent in zip(points, tangents):
            across = (along.rotation_difference(tangent) @ across).normalized()
            up = tangent.cross(across).normalized()
            rings.append([p + radius * (math.cos(a) * across + math.sin(a) * up)
                          for a in (i * math.tau / sides for i in range(sides))])
            along = tangent
        if not closed:
            return shell(group, name, rings)
        vertices = sum(rings, [])
        faces = []
        for i in range(n):
            other = (i + 1) % n
            for j in range(sides):
                k = (j + 1) % sides
                faces.append((i * sides + j, i * sides + k, other * sides + k, other * sides + j))
        return mesh(group, name, vertices, faces)

    def pointed(width, origin, spring, tip):
        # The center apex is shared by both curves.
        edge = [(width, origin), (width, spring)]
        for i in range(1, 17):
            t = i / 16
            edge.append((width * (1 - t * t), spring + (tip - spring) * t))
        return [(-x, z) for x, z in edge] + list(reversed(edge[:-1]))

    return SimpleNamespace(mesh=mesh, finish=finish, shell=shell, box=box, loft=loft, tube=tube, pointed=pointed, materials=materials)

"""Scene-wide wedding textile accents mounted on the existing stonework."""

import math
from types import SimpleNamespace

from mathutils import Vector

from detail_overlook_drapery import _fabric
from detail_wedding import _flowers, _swag, _tail


def dress_castle_silk(kit, parent, make_collection, objects):
    root = make_collection(parent, 'CASTLE_SHEER_WEDDING_ACCENTS')
    ivory = _fabric(kit, 'Castle accent • candlelight ivory organza', 'FFF1E9', .51, .48, .49)
    blush = _fabric(kit, 'Castle accent • dawn rose organza', 'EFD6E9', .40, .51, .53)

    def local(center, along, outward, silk, slope=0):
        def world(point):
            x, y, z = point
            return center + x * along - y * outward + Vector((0, 0, z + slope * x))

        def mesh(group, name, vertices, faces):
            return kit.mesh(group, name, [world(p) for p in vertices], faces)

        def tube(group, name, points, radius, **options):
            return kit.tube(group, name, [world(p) for p in points], radius, **options)

        return SimpleNamespace(mesh=mesh, tube=tube, finish=kit.finish, materials={**kit.materials, 'silk': silk})

    def swag_run(owner, label, mounts, outward, alternate=False, compact=False):
        fabric = make_collection(owner, label + ' • organza')
        ties = make_collection(owner, label + ' • floral pins and tails')
        outward = Vector(outward)
        for i, (start, end) in enumerate(zip(mounts, mounts[1:])):
            delta = end - start
            flat = Vector((delta.x, delta.y, 0))
            span = flat.length
            center = (start + end) / 2
            frame = local(center, flat.normalized(), outward, ivory if i % 2 == 0 else blush, delta.z / span)
            fall = min(.80, span * (.138 if i % 2 == 0 else .150))
            _swag(frame, fabric, f'{label} swag {i + 1}', span, -.021, 0,
                  fall, .33 if compact else .405, sections=(48, 13))
            if alternate and i % 2 == 0:
                inset = local(center + Vector((0, 0, .047)), flat.normalized(), outward, blush, delta.z / span)
                _swag(inset, fabric, f'{label} lining {i + 1}', span * .997, .107, .012,
                      fall * .70, .245, sections=(42, 11))
        along = (mounts[-1] - mounts[0]).xy.normalized().to_3d()
        for i, mount in enumerate(mounts):
            frame = local(mount, along, outward, ivory if i % 2 == 0 else blush)
            name = f'{label} tie {i + 1}'
            direction = 1 if i % 2 == 0 else -1
            _flowers(frame, ties, name, (0, -.061, .018 + .021 * (i % 2)),
                     direction, (.72, .66, .78)[i % 3] * (.84 if compact else 1), full=i % 2 == 0)
            _tail(frame, ties, name + ' trailing ribbon', (.026 * direction, -.077, .013),
                  direction, (.58 if compact else .73) + .078 * (i % 3))

    def world_x(x):
        return 1.30 * x + math.copysign(.125 * max(abs(x) - 9, 0), x)

    for side, tag in ((-1, 'West'), (1, 'East')):
        wing = make_collection(root, tag + ' open crystal wing silks')
        raw_y = -10.98 + .27 * side - 1.109
        mounts = [Vector((world_x(side * x), raw_y * 1.15 - .382,
                          (2.58 - .103 * (x - 31) + 4.65 + .042 * math.sin(i)) * 1.34))
                  for i, x in enumerate((31.60, 34.72, 37.84, 40.96, 44.08))]
        swag_run(wing, tag + ' open arcades', mounts, (0, -1, 0), alternate=True)

        galleries = make_collection(root, tag + ' castle gallery silks')
        for face, direction, count in (('forecourt', -1, 5), ('garden', 1, 3)):
            bays = (12.29, 16.36, 20.44, 24.52, 28.57)[:count]
            slots = [Vector((world_x(side * x), direction * (11.04 * 1.15 + .289),
                             (3.78 + 5.65 + .055 * math.sin(i + side)) * 1.34))
                     for i, x in enumerate(bays)]
            swag_run(galleries, f'{tag} {face} gallery', slots, (0, direction, 0), alternate=face == 'forecourt')

        pins = make_collection(root, tag + ' entrance stair silk knots')
        for i in (1, 3, 4):
            support = objects[f'{tag} main stair crystal lantern {i} pearl newel']
            bounds = [support.matrix_world @ Vector(p) for p in support.bound_box]
            z = min(p.z for p in bounds) * .28 + max(p.z for p in bounds) * .72
            point = Vector((support.location.x + side * .236, support.location.y - .032, z))
            frame = local(point, Vector((0, side, 0)), Vector((side, 0, 0)), ivory if i % 2 else blush)
            name = f'{tag} altar stair rosette {i}'
            _flowers(frame, pins, name, (0, -.021, .005), side, .53, full=False)
            _tail(frame, pins, name + ' ribbon tail', (.022, -.032, .016), 1, .46 + .035 * i)

    for label in ('West', 'East', 'West island', 'East island'):
        terrace = make_collection(root, label + ' pavilion side and garden ribbons')
        origin = objects[f'{label} pavilion shallow octagonal floor'].location
        for bay, (a, b) in enumerate(((8, 1), (5, 6)), 1):
            members = [objects[f'{label} crystal pavilion column {i}'] for i in (a, b)]
            center = (members[0].location + members[1].location) / 2
            outward = Vector((center.x - origin.x, center.y - origin.y, 0)).normalized()
            mounts = []
            for p in members:
                top = max((p.matrix_world @ Vector(v)).z for v in p.bound_box)
                anchor = Vector((p.location.x, p.location.y, top - .57)) + outward * .186
                mounts.append(anchor)
            swag_run(terrace, f'{label} pavilion bay {bay}', mounts, outward, compact=True)
    return root

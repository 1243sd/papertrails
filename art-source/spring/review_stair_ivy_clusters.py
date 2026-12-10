"""Audit the backed-up ivy or render the three cluster sizes on the real stair rails."""

import json
from pathlib import Path
import sys

import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))

from refine_castle_vines import review_renderer
from stair_ivy_clusters import MODULE, SAMPLES, install_clusters, rail_frame, stair_rails
from stern_wind_detail import clearance


def audit(scene, model, output):
    existing = model.children[MODULE]
    plants = []
    # The former foliage batches contain a blade, a petiole, and a midrib
    # component for each leaf. Their order is the order of source placements.
    for obj in existing.all_objects:
        if obj.type != 'MESH' or not obj.get('ivy_leaf_count'):
            continue
        adjacency = [[] for _ in obj.data.vertices]
        for edge in obj.data.edges:
            a, b = edge.vertices
            adjacency[a].append(b)
            adjacency[b].append(a)
        unseen = set(range(len(adjacency)))
        components = []
        while unseen:
            pending = [unseen.pop()]
            component = []
            while pending:
                index = pending.pop()
                component.append(index)
                for neighbor in adjacency[index]:
                    if neighbor in unseen:
                        unseen.remove(neighbor)
                        pending.append(neighbor)
            components.append(sorted(component))
        components.sort(key=lambda indices: indices[0])
        assert len(components) == 3*obj['ivy_leaf_count'], obj.name
        for idx in range(0, len(components), 3):
            petiole = components[idx+1]
            assert len(petiole) == 15
            root = sum((obj.matrix_world@obj.data.vertices[i].co for i in petiole[:5]), Vector())/5
            plants.append({'batch': obj.name, 'anchor': list(root)})
    outer, inner, _ = stair_rails(model.children['STERN_SPIRAL_STAIR'])
    data = {'units': scene.unit_settings.system, 'metres_per_unit': scene.unit_settings.scale_length,
            'leaf_count': len(plants), 'leaves': plants,
            'rail': [[list(v) for v in rail_frame(outer, inner, i)] for i in range(len(outer))],
            'source_leaves': {o.name: list(o.dimensions) for o in bpy.data.objects if o.name.startswith('Distant ivy ')}}
    (output/'prior-layout.json').write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding='utf8')
    print('BASELINE', len(plants), 'leaves on', len(outer), 'rail segments')


def render_samples(scene, model, output, phase):
    section, rails, clusters = install_clusters(model, clearance(scene), SAMPLES)
    for child in model.children:
        child.hide_render = child not in (section, model.children['STERN_SPIRAL_STAIR'])
    stair = model.children['STERN_SPIRAL_STAIR']
    for obj in stair.objects:
        obj.hide_render = obj not in rails[8:22]
    render = review_renderer(scene, output)
    scene.render.resolution_x, scene.render.resolution_y = 1000, 680
    scene.view_settings.exposure = .48
    camera = bpy.data.objects.new('Ivy sample camera', bpy.data.cameras.new('Ivy sample camera'))
    scene.collection.objects.link(camera)
    scene.camera = camera
    camera.data.type = 'ORTHO'

    def capture(name, target, direction, width):
        camera.location = target+direction.normalized()*6
        camera.rotation_euler = (target-camera.location).to_track_quat('-Z', 'Y').to_euler()
        camera.data.ortho_scale = width
        render(name)

    if phase == 'samples':
        for collection, bounds, _ in clusters:
            for other in section.children:
                other.hide_render = other != collection
            meta = next(o for o in collection.objects if o.name.startswith('Metadata'))
            t, n = Vector(meta['T']), Vector(meta['N'])
            heading = meta['type'].lower()
            target = (bounds[0]+bounds[1])*.5
            width = max(1.04, (bounds[1]-bounds[0]).length*1.65)
            for label, direction in (('front', n+.07*Vector((0, 0, 1))), ('top', Vector((0, 0, 1))+n*.02),
                                     ('side', t+n*.04), ('45', n+t*.54+Vector((0, 0, .54)))):
                capture(f'{heading}-{label}', target, direction, width)
    else:
        meta = next(o for o in clusters[1][0].objects if o.name.startswith('Metadata'))
        n = Vector(meta['N'])
        points = [point for _, box, _ in clusters for point in box]
        center = Vector([(min(p[i] for p in points)+max(p[i] for p in points))*.5 for i in range(3)])
        width = max(3.9, (clusters[-1][1][0]-clusters[0][1][1]).length*1.35)
        capture('shared-rail', center, n+Vector((0, 0, .68)), width)


def main():
    output, phase = sys.argv[sys.argv.index('--')+1:]
    output = Path(output).resolve()
    output.mkdir(parents=True, exist_ok=True)
    scene = bpy.context.scene
    model = scene.collection.children['SKY_CASTLE']
    if phase == 'audit':
        audit(scene, model, output)
    else:
        render_samples(scene, model, output, phase)


if __name__ == '__main__':
    main()

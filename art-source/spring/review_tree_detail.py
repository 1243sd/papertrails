"""Render the existing castle trees or a detail review without saving scene edits."""

import json
from pathlib import Path
import sys

import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0,str(Path(__file__).resolve().parent))
from refine_castle_vines import review_renderer


def bounds(objects):
    points = [obj.matrix_world@Vector(corner) for obj in objects for corner in obj.bound_box]
    return [Vector([op(p[i] for p in points) for i in range(3)]) for op in (min,max)]


def inventory(model):
    regular = model.children['TERRACE_TREES']
    names = [obj.name.removesuffix(' trunk') for obj in regular.objects if obj.name.endswith(' trunk')]
    groups = [(name,bpy.data.objects[name+' trunk'],[o for o in regular.objects if o.name.startswith(name+' ')]) for name in names]
    main = model.children['REAR_DECK_CHERRY']
    groups.append((main.name,bpy.data.objects['Main cherry trunk through the deck'],
                   [o for o in main.objects if o.type=='MESH']))
    result = []
    for name,trunk,objects in groups:
        base,top = bounds([trunk])
        refined = [o for col in trunk.users_collection for sub in col.children
                   if sub.name.startswith(name+' | ') for o in sub.objects]
        objects = [o for o in objects if not o.hide_render]+refined
        low,high = bounds(objects)
        result.append({'tree': name,'object_count':len(objects),'trunk_object':trunk.name,
                       'position':list(trunk.matrix_world.translation),'rotation':list(trunk.matrix_world.to_euler()),
                       'scale':list(trunk.matrix_world.to_scale()),'trunk_bounds':[list(base),list(top)],
                       'crown_width':[high.x-low.x,high.y-low.y],
                       'trunk_height':top.z-base.z,
                       'authored_mesh_triangles':sum(sum(len(p.vertices)-2 for p in o.data.polygons) for o in objects if o.type=='MESH'),
                       'foliage_instances':sum(o.get('plant_instance_count',0) for o in objects),
                       'materials':sorted({m.name for o in objects if o.type=='MESH' for m in o.data.materials}),
                       'animated_objects':[o.name for o in objects if o.animation_data or o.get('art_motion')]})
    return result


def main():
    out,phase = sys.argv[sys.argv.index('--')+1:]
    out = Path(out).resolve()
    out.mkdir(parents=True,exist_ok=True)
    scene = bpy.context.scene
    scene.frame_set(scene.frame_start)
    model = scene.collection.children.get('SKY_CASTLE')
    if model:
        (out/'inventory.json').write_text(json.dumps(inventory(model),ensure_ascii=False,indent=2),encoding='utf-8')
    render = review_renderer(scene,out)
    scene.render.resolution_x,scene.render.resolution_y = 1150,820
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.exposure = .48
    if phase=='bark-material':
        scene.render.engine='CYCLES'
        scene.cycles.samples=12
        scene.cycles.use_denoising=True
        for collection in model.children:
            collection.hide_render=collection.name!='REAR_DECK_CHERRY'
        for obj in model.children['REAR_DECK_CHERRY'].objects:
            if not obj.get('art_keep_uv') and not obj.name.endswith(('lifted bark flakes','root and fork moss')):
                obj.hide_render=True
        scene.world.use_nodes=True
        background=next(n for n in scene.world.node_tree.nodes if n.type=='BACKGROUND')
        background.inputs['Color'].default_value=(.22,.23,.255,1)
        background.inputs['Strength'].default_value=.48
        for name,at,target,power,size in (('Key',(9,24,19),(0,13,7),5900,14),
                                          ('Fill',(-12,18,9),(0,14,5),3000,12),
                                          ('Top',(2,2,22),(0,12,9),4700,11)):
            light=bpy.data.lights.new(name,'AREA')
            light.energy,light.shape,light.size=power,'DISK',size
            obj=bpy.data.objects.new(name,light)
            scene.collection.objects.link(obj)
            obj.location=at
            obj.rotation_euler=(Vector(target)-obj.location).to_track_quat('-Z','Y').to_euler()
    camera = bpy.data.objects.new('Tree review camera',bpy.data.cameras.new('Tree review camera'))
    scene.collection.objects.link(camera)
    scene.camera = camera
    camera.data.type='ORTHO'
    if phase in ('leaves','flowers'):
        scene.collection.children['FLOWERS' if phase=='leaves' else 'LEAVES'].hide_render=True
        views = [('front',(0,0,.1),(0,-1,.60),5.2),('reverse',(0,0,.1),(0,1,.70),5.2),
                 ('three-quarter',(0,0,.1),(.72,-.8,.70),5.6),
                 ('underside',(0,0,.1),(.15,-.8,-.70),5.3)]
    elif phase=='stair-ivy':
        views=[('stairs',(-4.9,18.6,6.5),(-.34,1,.16),13),
               ('close',(-7.35,17.25,6.25),(-.56,1,.11),5.8),
               ('planter',(-9.03,14.34,8.53),(-.79,.47,.32),4.4),
               ('garden-tree-base',(-4.4,14.73,9.57),(.56,.72,.61),3.8)]
    elif phase=='wrapped-ivy':
        views=[('stairs',(-4.9,18.6,6.5),(-.34,1,.25),15.0),
               ('lap',(-3.85,21.36,5.50),(-.29,1,.36),3.8),
               ('soil-origin',(3.67,20.98,1.80),(-.53,1,.76),3.3)]
    elif phase=='dense-ivy':
        views=[('stairs',(-4.2,19.3,6.3),(-.32,1,.21),15.7),
               ('covered-rail',(-4.3,21,5.9),(-.37,1,.12),10.8),
               ('treads',(-5.1,20.3,6.5),(-.38,.85,1),8.8)]
    elif phase=='long-ivy':
        views=[('stairs',(-4.6,19.4,5.7),(-.32,1,.19),15.7),
               ('hanging-tips',(-4.3,20.8,4.85),(-.29,1,.04),11.25)]
    elif phase=='crown-shape':
        views=[('canopy',(0,10.7,13),(.48,.91,.32),23.5),
               ('side',(0,10.7,13),(-1,.20,.24),23.5),
               ('top',(0,10.7,10),(.02,.04,1),23.5)]
    elif phase in ('structure','plates','bark-material'):
        views=[('front',(0,10.8,10),(.01,1,.16),25),('three-quarter',(0,11,9),(.78,.82,.34),28),
               ('trunk',(0,13.7,5.1),(.13,1,.12),8.4),
               ('fork',(0,11.2,11.2),(.34,1,.18),7.5),
               ('roots',(0,15.8,.2),(.12,1,.07),8.4)]
        if phase=='bark-material':
            views=views[2:]
    else:
        views = [('front',(0,10.8,10),(.01,-1,.18),32),('side',(0,10.2,9),(-1,.19,.11),32),
                 ('rear',(0,10.8,10),(.01,1,.18),32),('three-quarter',(0,10,9),(.77,.88,.44),34),
                 ('trunk',(0,13.05,4.8),(.16,1,.14),13.7)]
        if phase!='original':
            views += [('top',(0,10.8,9),(.01,.02,1),23),('crown',(0,10.8,14.6),(.61,1,.44),19)]
        if phase=='final':
            views += [('stair-vines',(-4.9,18.6,6.5),(-.34,1,.16),13),
                      ('stair-and-flags',(0,16,10),(.16,1,.32),25)]
    for name,target,angle,width in views:
        target=Vector(target)
        camera.location=target+Vector(angle).normalized()*53
        camera.rotation_euler=(target-camera.location).to_track_quat('-Z','Y').to_euler()
        camera.data.ortho_scale=width
        render(name)


if __name__=='__main__':
    main()

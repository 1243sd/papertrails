"""Apply the approved spring palette and fill out the existing cherry crowns."""

import argparse
from math import cos, sin
from pathlib import Path
from random import Random
import sys
from types import SimpleNamespace
from zlib import crc32

import bpy
import numpy as np
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0,str(Path(__file__).resolve().parent))
from generate_ivy_leaves import plant_instances
from grow_castle_gallery_ivy import grow_gallery_ivy
from grow_hull_ivy import grow_hull_ivy
from rebuild_castle_stern import rebuild_stern
from refine_cherry_geometry import Batch, pipe, plant_rotation, tangent_frame
from blockout_castle_bow import loft, riveted_mesh
from review_castle_lookdev import BOW_SHOULDERS, apply_samples, light_rig, render


def fit_shoulder_straps():
    """Follow the three changes in slope on the exposed faces, clear of the jaw cutouts."""
    strap = bpy.data.materials['Spring sample | Rust brown boiler plating']
    brass = bpy.data.materials['Spring sample | Exposed steel or bronze fastener']
    for name in BOW_SHOULDERS:
        shell = bpy.data.objects[name]
        collection = shell.users_collection[0]
        seats = []
        count = 0
        for face in shell.data.polygons:
            if len(face.vertices)!=4 or face.area<1 or abs(face.normal.z)>.8:
                continue
            points = [shell.matrix_world @ shell.data.vertices[i].co for i in face.vertices]
            normal = (shell.matrix_world.to_3x3().inverted().transposed() @ face.normal).normalized()
            if normal.y>.30 or normal.x*points[0].x<=0:
                continue
            # Pair the two horizontal edges on the tapered plate by proximity.
            a,b,c,d = sorted(points,key=lambda p:-p.z)
            if (a-d).length < (a-c).length:
                c,d = d,c
            width = (a-b).length
            def edge(drop, lift):
                t = drop / (a.z-c.z)
                p,q = a.lerp(c,t),b.lerp(d,t)
                return [p.lerp(q,u)+normal*lift for u in (.012,.988)]
            inner = edge(.07,-.012)+edge(.28,-.012)[::-1]
            outer = edge(.07,.048)+edge(.28,.048)[::-1]
            lip = edge(.095,.071)+edge(.255,.071)[::-1]
            loft(collection,name+' folded seam',[inner,outer,lip],strap)
            p,q = edge(.175,.071)
            bolts = max(2,round(width/.54))
            seats.extend((p.lerp(q,(i+.5)/bolts),normal,.062) for i in range(bolts))
            count += 1
        assert count==9, (name,count)
        riveted_mesh(collection,name+' seam fixings',seats,brass)


def enrich_canopies(model):
    """Grow leaves and clusters of blossoms from the authored twig centerlines."""
    up = Vector((0,0,1))
    plants = [obj for obj in model.all_objects if obj.name.endswith(' | linked leaves and flowers')]
    assert len(plants)==5
    for base in plants:
        name = base.name.split(' | ')[0]
        hero = name == 'REAR_DECK_CHERRY'
        twigs = bpy.data.objects[name+' | tertiary attachment twigs']
        points = [v.co.copy() for v in twigs.data.vertices]
        # crown() builds each tertiary twig as base, knee and tip; each ring has five points.
        if len(points)%15:
            raise ValueError(f'{twigs.name} does not use the expected three twig rings')
        rng = Random(crc32(name.encode())+207)
        bloom_rng = Random(crc32(name.encode())+519)
        variants = base.data.attributes['ivy_variant'].data
        scales = base.data.attributes['ivy_scale'].data
        size = float(np.median([s.vector.x for s,v in zip(scales,variants,strict=True) if v.value<3]))
        new_twigs = Batch()
        leaves = []
        blossoms = []
        for i in range(0,len(points),15):
            a,b,c = (sum(points[j:j+5],Vector())/5 for j in (i,i+5,i+10))
            if (c-b).length<.065:
                continue
            axis = (c-b).normalized()
            side,above = tangent_frame(axis)
            flowering = bloom_rng.random() < .49+.22*sin(c.x*1.27+c.y*.83+c.z*.71)
            for j in range(1 if hero else 3):
                root = b.lerp(c,rng.uniform(.32,.78))
                angle = j*2.39996+rng.uniform(-.5,.5)
                outward = axis*.34+side*cos(angle)+above*sin(angle)*.58+up*.16
                length = min((c-a).length*.54,size*rng.uniform(1.45,2.25))
                end = root+outward.normalized()*length
                middle = root.lerp(end,.56)+up*length*.13
                new_twigs.add(*pipe([root,middle,end],[size*.066,size*.036,size*.016],5,angle))
                for k in range(3 if hero else 5):
                    foot = middle.lerp(end,.12+.80*k/(2 if hero else 4))
                    turn = angle+k*2.39996
                    direction = outward*.37+side*cos(turn)*.57+above*sin(turn)*.38-up*.17
                    leaves.append(SimpleNamespace(position=foot,rotation=plant_rotation(direction),
                                                   size=size*rng.uniform(.94,1.23 if hero else 1.39),
                                                   variant=rng.choices((0,1,2),(2,5,3))[0]))
                    if flowering and k % 2 == 0:
                        bloom_axis = direction*.66+up*.62
                        blossoms.append(SimpleNamespace(position=foot+axis*size*.06,
                                                        rotation=plant_rotation(bloom_axis),
                                                        size=size*bloom_rng.uniform(.93,1.32),
                                                        variant=bloom_rng.choices((3,4,5),(1,3,8))[0]))
        collection = base.users_collection[0]
        extra = plant_instances(collection,name+' | dense crown leaves',leaves,base.modifiers[0].node_group)
        extra['plant_instance_count'] = len(leaves)
        flowers = plant_instances(collection,name+' | spring blossom sprays',blossoms,base.modifiers[0].node_group)
        flowers['plant_instance_count'] = len(blossoms)
        branch = new_twigs.object(name+' | leafy side shoots',twigs.data.materials[0],collection,base['art_module'])
        for part in (extra,flowers,branch):
            part['art_module'] = base['art_module']
            part['art_parent'] = base['art_parent']
        print('CROWN',name,'additional leaves',len(leaves),'blossoms',len(blossoms),flush=True)
        assert leaves and blossoms


def frame_camera(camera,target,direction,width):
    focus = Vector(target)
    camera.location = focus+Vector(direction).normalized()*65
    camera.rotation_euler = (focus-camera.location).to_track_quat('-Z','Y').to_euler()
    camera.data.ortho_scale = width


def detail_views(scene):
    setup = scene.collection.children['Spring sample lights and cameras']
    views = {}
    for name,focus,direction,width in (
        ('05-crown-pennants',(5.90,-13.66,14.92),(.80,-.66,.09),11.6),
        ('06-stern-pennants',(-.20,17.90,10.17),(.18,1,.26),14.5),
        ('09-bow-iron',(-.4,-18,-1.3),(-.07,-1,-.14),18),
        ('10-keel-iron',(0,-4,-4),(.62,-.67,-.6),43),
        ('11-port-walls',(-5,9,4.05),(-1,.05,.04),23.8),
        ('12-starboard-walls',(5,9,4.05),(1,.05,.04),23.8),
        ('13-dock-cottages',(-6,-10.8,4.15),(-1,-.28,.14),22.8),
        ('14-stair-cottages',(5,-10.4,5.9),(1,-.45,.17),21),
    ):
        camera = bpy.data.objects.get(name)
        if camera is None:
            camera = bpy.data.objects.new(name,bpy.data.cameras.new(name))
            camera.data.type = 'ORTHO'
            setup.objects.link(camera)
        frame_camera(camera,focus,direction,width)
        views[name] = camera
    return views


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('blend',type=Path)
    parser.add_argument('folder',type=Path)
    parser.add_argument('--draft',action='store_true')
    args = parser.parse_args(sys.argv[sys.argv.index('--')+1:])
    args.folder.mkdir(parents=True,exist_ok=True)
    scene = bpy.context.scene
    scene.frame_set(1)
    model = scene.collection.children['SKY_CASTLE']
    enrich_canopies(model)
    apply_samples(model,full=True)
    fit_shoulder_straps()
    grow_gallery_ivy(model)
    grow_hull_ivy(model)
    rebuild_stern(model)
    cameras = light_rig(scene)
    hero,terrace = cameras['Sample composition'],cameras['Three boiler tiers']
    frame_camera(hero,(-.5,-5.2,4.65),(.59,-1,.23),50.4)
    frame_camera(terrace,(.45,-15.85,9.55),(-.18,-1,.09),20.45)
    garden = cameras['Boiler and ivy']
    plaza = bpy.data.objects['ANCHOR_PLAZA_CENTER'].location
    frame_camera(garden,plaza+Vector((0,0,2.3)),(.73,1,.50),26.8)
    details = detail_views(scene)
    scene.camera = hero
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 10 if args.draft else 20
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 6
    scene.render.use_persistent_data = True
    scene.render.resolution_x,scene.render.resolution_y = 1440,1080
    scene.render.resolution_percentage = 60 if args.draft else 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.film_transparent = False
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'None'
    scene.view_settings.exposure = .42
    scene.render.filepath = '//spring-castle-color.png'
    if not args.draft:
        bpy.context.preferences.filepaths.save_version = 0
        bpy.ops.wm.save_as_mainfile(filepath=str(args.blend.resolve()),compress=True)
    render(scene,args.folder,'01-approach',hero)
    render(scene,args.folder,'02-terrace-canopies',terrace)
    render(scene,args.folder,'03-garden',garden)
    if not args.draft:
        scene.frame_set(13)
        render(scene,args.folder,'04-bow-open',cameras['Bow profile'])
        scene.frame_set(1)
        for label,camera in details.items():
            render(scene,args.folder,label,camera)


if __name__=='__main__':
    main()

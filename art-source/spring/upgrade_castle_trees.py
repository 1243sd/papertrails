"""Create a gray tree study or update the active stacked castle with it."""

import argparse
from pathlib import Path
import sys

import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))

from refine_cherry_geometry import Batch, bury_terrace_roots, crown, pipe, templates, wood_stage


def part_scene(parts):
    leaves, flowers, leaf_mats, flower_mats, vein_mat, center_mat = parts
    for category, specimens, materials, shared in (
        ('LEAVES', leaves, leaf_mats, vein_mat), ('FLOWERS', flowers, flower_mats, center_mat),
    ):
        collection = bpy.data.collections.new(category)
        bpy.context.scene.collection.children.link(collection)
        for index, (specimen, material) in enumerate(zip(specimens, materials, strict=True)):
            p = Vector((1.16*(index-1), .43, .04))
            for k, shape in enumerate(specimen):
                sample = Batch()
                sample.place(shape, p, Vector((.07,.81,.58)), .92 if category=='LEAVES' else .46)
                sample.object(material.name.split(' | ')[0]+(' detail' if k else ''), shared if k else material,
                              collection, category)
        shoot = Batch()
        p, q = Vector((-1.13,-1.12,.01)), Vector((1.05,-.61,.19))
        shoot.add(*pipe([p,p.lerp(q,.49)+Vector((0,.10,.04)),q],[.028,.020,.009],8,.2))
        shoot.object(category+' cluster twig', shared, collection, category)
        for index in range(9):
            t = .12+.10*index
            point = p.lerp(q,t)+Vector((0,.10*(1-abs(2*t-1)),.018))
            axis = Vector((.1+index*.035,(-1)**index*.73,.35+index*.075))
            state = index%3
            for k, shape in enumerate(specimens[state]):
                sample = Batch()
                sample.place(shape, point, axis, .51 if category=='LEAVES' else .25)
                sample.object(category+' cluster '+str(index+1)+(' detail' if k else ''),
                              shared if k else materials[state],collection,category)


def save(output):
    output.parent.mkdir(parents=True, exist_ok=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(output), compress=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('output',type=Path)
    parser.add_argument('--mode',choices=('structure','plates','bark','parts','stair-ivy','final'),default='final')
    parser.add_argument('--textures',type=Path,default=Path(__file__).parent/'tree-detail-textures')
    parser.add_argument('--glb',type=Path)
    parser.add_argument('--tree-glb',type=Path)
    parser.add_argument('--seed',type=int,default=6401)
    for name in ('crown-density','leaf-density','leaf-size','blossom-density','bark-strength','bark-cracks','moss-coverage'):
        parser.add_argument('--'+name,type=float,default=1)
    args = parser.parse_args(sys.argv[sys.argv.index('--')+1:])
    output = args.output.resolve()
    if args.mode=='parts':
        bpy.ops.wm.read_factory_settings(use_empty=True)
        part_scene(templates())
        save(output)
        return
    scene = bpy.context.scene
    model = scene.collection.children['SKY_CASTLE']
    settings = vars(args)
    if args.mode=='final':
        from stern_wind_detail import add_stern_wind, refine_legacy_ivy, wood_attachments
        reattach = wood_attachments(model)
    if args.mode=='stair-ivy':
        from stern_wind_detail import refine_legacy_ivy, replace_stair_ivy
        replace_stair_ivy(scene,model)
        refine_legacy_ivy(model)
        bury_terrace_roots(model)
    else:
        trees = wood_stage(model,args.textures.resolve(),settings)
        if args.mode=='final':
            reattach()
            crown(model,trees,templates(),settings)
            add_stern_wind(scene,model)
            refine_legacy_ivy(model)
    save(output)
    if args.glb:
        from export_castle_gray import export_castle, export_trees
        export_castle(args.glb.resolve())
        if args.tree_glb:
            export_trees(args.tree_glb.resolve())


if __name__=='__main__':
    main()

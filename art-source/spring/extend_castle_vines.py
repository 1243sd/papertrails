"""Add ivy to the conservatory ledges and fixed undercarriage braces."""

import argparse
from math import ceil, cos, sin
from pathlib import Path
import sys

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0,str(Path(__file__).resolve().parent))
from finish_castle_vines import Clearance, Growth, LeafSpacing, grow_zone
from generate_ivy_leaves import IvyLibrary
from refine_castle_vines import COLLECTION_NAME, REGIONS, CastleSurfaces, make_primary, review_renderer, spaced_stations, world


CONSERVATORIES = '06A Conservatory exterior'
UNDERCARRIAGE = '07 Fixed undercarriage braces'


def wrap_beam(surfaces,name,a,b,angle_start,angle_end):
    """Fit a varying wrap onto the exterior of an existing beam."""
    axis = (b-a).normalized()
    outward = Vector((1,0,0))
    outward = (outward-axis*axis.dot(outward)).normalized()
    turn = axis.cross(outward).normalized()
    count = max(ceil((b-a).length/.15),ceil(abs(angle_end-angle_start)/.18))
    points = []
    for i in range(count+1):
        t = i/count
        angle = angle_start+(angle_end-angle_start)*(t+.036*sin(t*5.4))
        radial = outward*cos(angle)+turn*sin(angle)
        center = a.lerp(b,t)
        contact = surfaces.ray((name,),center+radial*1.54,-radial)
        offset = .017 if i==0 else .073+.016*sin(i*.57)
        points.append(contact+radial*offset)
    return points


def routes(surfaces):
    def points(coords):
        return [world(*p) for p in coords]

    def knee(name,z,a,b,start,end):
        return wrap_beam(surfaces,name,world(a[0],a[1],z),world(b[0],b[1],z),start,end)

    def brace(name,a,b,low,high,azimuth,sweep):
        left,right = (world(x*.52/.73,y,z*1.51/1.23) for x,y,z in (a,b))
        return wrap_beam(surfaces,name,left.lerp(right,low),left.lerp(right,high),azimuth,azimuth+sweep)

    def casing(boiler,cladding,side,stations):
        outside = world(side,0,0)
        points = []
        for i,(y,z,pad) in enumerate(spaced_stations(stations,.15)):
            support = surfaces.ray((boiler,cladding),world(side*13,y,z),-outside)
            points.append(support+outside*pad)
        return points

    conservatories = (
        ('Salon top rim across the front posts',.042,points([
            (10.712,2.245,6.40),(10.77,2.29,6.87),(10.80,2.26,7.35),(10.78,2.17,7.90),
            (10.82,2.07,8.38),(10.79,1.91,8.85),(10.77,1.74,9.22)])),
        ('Salon bow post cascading from the platform',.048,points([
            (10.714,2.223,8.67),(10.82,2.14,8.76),(10.77,1.80,8.85),(10.68,1.34,8.98),
            (10.56,.79,8.84),(10.47,.20,8.92),(10.39,-.42,8.78)])),
        ('Salon middle ledge short curtain',.037,points([
            (10.712,2.199,7.41),(10.81,2.14,7.55),(10.82,1.78,7.59),(10.75,1.38,7.81),
            (10.77,.95,7.69),(10.69,.58,7.92)])),
        ('Salon stern end spreading over the eave',.042,points([
            (10.713,2.228,4.64),(10.80,2.24,4.91),(10.80,2.10,5.31),(10.75,2.01,5.76),
            (10.73,1.84,5.94),(10.69,1.55,5.99),(10.75,1.23,5.82)])),
        ('Salon front timber knee twisted ivy',.047,knee('Outboard glass room timber knee.001',8.834,
            (10.261,1.99),(9.944,-1.12),-.94,1.24)),
        ('Salon aft timber knee short climbing vine',.039,knee('Outboard glass room timber knee',5.089,
            (10.023,-.73),(10.239,1.66),-1.43,1.11)),
        ('Low greenhouse aft rim plants fall around the corner',.041,points([
            (9.297,.63,-7.96),(9.36,.69,-7.70),(9.38,.61,-7.29),(9.36,.39,-7.04),
            (9.27,.10,-6.91),(9.14,-.16,-7.03),(9.18,-.43,-7.09)])),
        ('Low greenhouse long outer stone course',.038,points([
            (9.297,.57,-5.63),(9.36,.62,-5.92),(9.36,.51,-6.25),(9.38,.38,-6.68),
            (9.34,.19,-6.94),(9.29,-.12,-7.11)])),
        ('Low greenhouse leaves hang below the aft sill',.036,points([
            (8.41,.58,-8.663),(8.22,.62,-8.722),(7.94,.51,-8.735),(7.71,.30,-8.754),
            (7.61,.04,-8.79),(7.69,-.13,-8.84)])),
        ('Mid gallery stone rim above the machinery',.034,points([
            (8.772,.56,2.75),(8.84,.54,2.55),(8.86,.40,2.28),(8.83,.22,2.03),
            (8.81,-.10,1.96),(8.78,-.29,1.82)])),
    )
    undercarriage = (
        ('Starboard nose fixed beam wrap',.051,brace('Starboard launch bridge support beam',
            (1.52,-1.67,15.3),(1.43,-1.43,19.4),.32,.88,-.10,-3.0)),
        ('Port nose fixed beam return wrap',.043,brace('Port launch bridge support beam',
            (-1.52,-1.67,15.3),(-1.43,-1.43,19.4),.27,.80,3.35,2.62)),
        ('Port aft masonry shoulder winding along the fixed flange',.051,brace('Aft masonry port shoulder',
            (-8.8,-1.34,-15.5),(-10.18,-1.10,-10.75),.09,.87,3.30,4.22)),
        ('Starboard aft masonry shoulder drops around the beam',.049,brace('Aft masonry starboard shoulder',
            (7.3,-1.43,-15.16),(9.50,-1.02,-10.90),.16,.74,.12,-3.87)),
        ('Starboard boiler cradle ivy over the fixed knee',.045,brace('Main boiler suspension knee.002',
            (3.9,-2.15,.03),(3.0,-4.26,2.38),.25,.88,.25,3.12)),
        ('Port boiler cradle ivy over the fixed knee',.038,brace('Main boiler suspension knee',
            (-3.9,-2.15,.03),(-3.0,-4.26,2.38),.25,.85,3.12,-2.62)),
        ('Salon seat stay trails to the hull side',.040,brace('Conservatory radial seat beam.001',
            (14.42,1.42,5.69),(13.72,-.46,5.69),.08,.68,.25,1.90)),
        ('Forward boiler fixed casing long fall',.060,casing('Forward main boiler','Front main boiler reapplied cladding',1,[
            (-4.24,7.67,.020),(-4.87,7.49,.108),(-5.47,7.84,.15),(-6.14,7.93,.115),
            (-6.91,7.59,.14),(-7.44,7.76,.11),(-8.10,7.33,.091)])),
        ('Forward fixed casing diagonal above the keel',.041,casing('Forward main boiler','Front main boiler reapplied cladding',1,[
            (-5.44,8.05,.016),(-5.65,8.37,.109),(-6.05,8.82,.13),(-6.63,8.99,.105),
            (-7.12,9.14,.096)])),
        ('Aft port lower wrap along the fixed boiler seam',.053,casing('Aft high boiler','Aft vessel new armour courses',-1,[
            (-2.16,-11.38,.018),(-2.65,-11.20,.112),(-3.19,-11.02,.13),(-3.66,-11.37,.128),
            (-4.34,-11.77,.136),(-4.94,-11.65,.13),(-5.57,-11.84,.112),(-6.13,-11.56,.094)])),
        ('Aft port cladding short lateral sweep',.042,casing('Aft high boiler','Aft vessel new armour courses',-1,[
            (-3.63,-11.42,.016),(-3.92,-10.98,.12),(-4.17,-10.47,.14),(-4.25,-10.01,.14),
            (-4.71,-9.64,.112)])),
        ('Aft starboard collar across the fixed hull',.050,casing('Aft high boiler','Aft vessel new armour courses',1,[
            (-2.23,-12.52,.019),(-2.76,-12.29,.132),(-3.26,-12.46,.152),(-3.88,-12.91,.129),
            (-4.43,-12.99,.113),(-4.92,-13.22,.12),(-5.42,-13.13,.096)])),
        ('Forward shell second long cascade on the fixed flank',.061,casing('Forward main boiler','Front main boiler reapplied cladding',1,[
            (-4.05,9.04,.020),(-4.59,8.86,.109),(-5.15,9.22,.135),(-5.82,9.47,.145),
            (-6.52,9.31,.13),(-7.18,9.49,.128),(-7.92,9.38,.109),(-8.45,9.24,.112)])+points([
            (1.93,-8.96,9.22),(1.97,-9.40,9.34),(1.81,-9.61,9.56)])),
        ('Forward shell under the side pipes',.048,casing('Forward main boiler','Front main boiler reapplied cladding',1,[
            (-6.60,6.21,.017),(-6.77,6.35,.118),(-6.94,6.50,.15),(-7.28,6.62,.145),
            (-7.82,6.54,.148),(-8.43,6.30,.12)])),
        ('Forward boiler port armour line',.053,casing('Forward main boiler','Front main boiler reapplied cladding',-1,[
            (-4.81,5.38,.017),(-5.33,5.65,.137),(-5.98,5.79,.133),(-6.65,5.43,.154),
            (-7.27,5.42,.133),(-7.84,5.70,.102),(-8.38,5.89,.121)])),
        ('Forward boiler port seam runs out past the plates',.046,casing('Forward main boiler','Front main boiler reapplied cladding',-1,[
            (-5.89,8.39,.016),(-6.22,8.53,.134),(-6.55,8.93,.147),(-6.93,9.24,.131),
            (-7.47,9.14,.128),(-8.03,8.98,.114)])),
        ('Port auxiliary boiler ivy from the upper collar',.057,casing('Port auxiliary boiler','Lower port machinery apron',-1,[
            (-2.32,5.86,.019),(-2.75,5.91,.133),(-3.27,5.58,.14),(-3.82,5.83,.15),
            (-4.54,6.05,.126),(-5.10,6.23,.127),(-5.68,6.36,.112),(-6.03,6.53,.106)])+points([
            (-6.89,-6.46,6.67),(-6.81,-6.76,6.78)])),
        ('Port auxiliary boiler short spreading seam',.045,casing('Port auxiliary boiler','Lower port machinery apron',-1,[
            (-3.48,7.15,.016),(-3.58,7.46,.122),(-3.75,7.95,.137),(-4.02,8.39,.138),
            (-4.28,8.76,.15),(-4.77,8.63,.128),(-5.04,8.86,.114)])),
        ('Port auxiliary belly drape near the stern edge',.049,casing('Port auxiliary boiler','Lower port machinery apron',-1,[
            (-3.03,9.17,.017),(-3.39,9.30,.106),(-3.86,9.57,.142),(-4.40,9.81,.136),
            (-4.92,9.64,.132),(-5.51,9.53,.121),(-5.87,9.35,.109)])),
        ('Aft port boiler long hanging seam below the platform',.062,casing('Aft high boiler','Aft vessel new armour courses',-1,[
            (-2.06,-12.29,.019),(-2.63,-12.18,.129),(-3.31,-12.45,.155),(-4.07,-12.54,.165),
            (-4.79,-12.63,.146),(-5.37,-12.48,.151),(-5.93,-12.22,.136),(-6.42,-11.97,.129)])+points([
            (-2.81,-6.86,-11.87),(-2.93,-7.14,-11.91),(-2.86,-7.41,-11.76)])),
        ('Aft starboard boiler side cascade beside the fixed bands',.056,casing('Aft high boiler','Aft vessel new armour courses',1,[
            (-2.05,-9.73,.018),(-2.52,-9.54,.136),(-3.12,-9.59,.162),(-3.66,-9.94,.144),
            (-4.41,-10.15,.143),(-5.12,-9.96,.153),(-5.82,-10.18,.119),(-6.39,-10.27,.117)])),
        ('Right service drum staggered trailing curtain',.052,casing('Starboard interlocking service drum','Starboard service drum seam',1,[
            (-2.17,-3.53,.017),(-2.58,-3.71,.136),(-3.07,-3.46,.152),(-3.66,-3.48,.167),
            (-4.31,-3.71,.13),(-4.82,-3.45,.123),(-5.24,-3.20,.101)])),
        ('Right service drum second arc on the stationary rim',.044,casing('Starboard interlocking service drum','Starboard service drum seam',1,[
            (-2.51,-1.88,.016),(-2.85,-1.55,.107),(-3.09,-1.17,.13),(-3.38,-.80,.136),
            (-3.87,-.66,.117),(-4.48,-.99,.114),(-4.88,-1.07,.108)])),
    )
    return conservatories,undercarriage


def safe_main_stem(stem,clearance):
    ev = stem.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh = ev.to_mesh()
    try:
        mesh.calc_loop_triangles()
        verts = [v.co.copy() for v in mesh.vertices]
        bvh = BVHTree.FromPolygons(verts,[tuple(t.vertices) for t in mesh.loop_triangles],all_triangles=True)
        return not bvh.overlap(clearance.motion) and clearance.gears.permits_mesh(verts,bvh)
    finally:
        ev.to_mesh_clear()


def render(scene,output,extra):
    camera = bpy.data.objects.new('Temporary hull ivy preview',bpy.data.cameras.new('Temporary hull ivy preview'))
    scene.collection.objects.link(camera)
    scene.camera = camera
    camera.data.type = 'ORTHO'
    shot = review_renderer(scene,output)
    for label,eye,target,span in (
        ('conservatories',(22,7.75,13.8),(8.9,0,1.4),21.0),
        ('conservatory-braces',(21,2.81,12.9),(9.8,.55,6.43),10.5),
        ('hull-bow',(20,-11,31),(1.23,-2.96,14.3),25.0),
        ('hull-stern',(-24,-8.2,-27),(-1.82,-2.9,-14.4),31.0),
        ('hull-port',(-28,-9.8,15.4),(-3.48,-4.63,5.25),21.3),
        ('hull-starboard',(22,-9.5,12),(3.77,-4.61,3.04),21.3),
    ):
        camera.location = world(*eye)
        camera.rotation_euler = (world(*target)-camera.location).to_track_quat('-Z','Y').to_euler()
        camera.data.ortho_scale = span
        if label=='conservatories':
            for col in extra:
                col.hide_render = True
            shot('conservatories-before')
            for col in extra:
                col.hide_render = False
        shot(label)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('blend',type=Path)
    parser.add_argument('review',type=Path)
    parser.add_argument('--bones-only',action='store_true')
    args = parser.parse_args(sys.argv[sys.argv.index('--')+1:])
    source,output = Path(bpy.data.filepath).resolve(),args.blend.resolve()
    if not source.is_file() or source==output or bpy.data.collections.get(CONSERVATORIES):
        raise ValueError('Open the refined castle and choose a different output path')

    scene = bpy.context.scene
    model = bpy.data.collections['SKY_CASTLE']
    refined = bpy.data.collections[COLLECTION_NAME]
    survivors = [obj for obj in model.all_objects if obj.type=='MESH' and not obj.hide_render]
    surface = CastleSurfaces(survivors)
    clearance = Clearance(model)
    library = IvyLibrary(reuse=True)
    spacing = LeafSpacing()
    bark = bpy.data.materials['Refined vine stems | gray']
    extra = []
    extras = (CONSERVATORIES,UNDERCARRIAGE)
    parents = (refined.children[REGIONS[5]],refined)
    styles = (Growth(2.20,13.4,.62,.34,'Close'),Growth(2.41,13.2,.67,.29,'Close',1.15))
    for region,parent,style,guides in zip(extras,parents,styles,routes(surface),strict=True):
        collection = bpy.data.collections.new(region)
        parent.children.link(collection)
        extra.append(collection)
        for guide in guides:
            stem = make_primary(collection,bark,*guide)
            if not safe_main_stem(stem,clearance):
                raise ValueError(f'{stem.name} falls inside the moving-part clearance')
        if not args.bones_only:
            print('VEGETATION',region,grow_zone(collection,style,library,clearance,spacing,bark),flush=True)

    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(output))
    if not args.bones_only:
        output_dir = args.review.resolve()
        output_dir.mkdir(parents=True,exist_ok=True)
        render(scene,output_dir,extra)


if __name__=='__main__':
    main()

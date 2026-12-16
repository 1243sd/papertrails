"""Blender background check on the finished lookdev scene. Run with --python-exit-code 1."""
import sys
from pathlib import Path

import bpy
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parent))
from mathutils import Vector,Euler
from mathutils.bvhtree import BVHTree
from generate_ivy_leaves import IvyLibrary
from grow_hull_ivy import BOW_SHOULDERS,VESSELS
from build_bow_mechanism import triangles,pose,operating_parts
from refine_castle_vines import mesh_tree
library=IvyLibrary(reuse=True)
col=bpy.data.collections['HULL_IVY']

# The ivy masters have two layers of blade vertices followed by
# the petiole and veins in the second material slot.
blade_sizes = []
for i in range(len(library.points['Distant'])):
    mesh = bpy.data.meshes[f'Distant ivy {i+1:02d}']
    first_stalk = min(v for p in mesh.polygons if p.material_index for v in p.vertices)
    blade_sizes.append(first_stalk//2)


def blades(obs):
    verts,faces=[],[]
    for o in obs:
        data=o.data
        if 'ivy_rotation' not in data.attributes:continue
        a=data.attributes
        for v in data.vertices:
            i=v.index
            points,tris=library.points['Distant'][a['ivy_variant'].data[i].value]
            M=Euler(a['ivy_rotation'].data[i].vector).to_matrix()*a['ivy_scale'].data[i].vector.x
            k=len(verts)
            # Only the upper blade, excluding the stalk, veins and sides.
            size=blade_sizes[a['ivy_variant'].data[i].value]
            verts.extend(v.co+M@p for p in points[:size])
            faces.extend(tuple(k+j for j in f) for f in tris if max(f)<size)
    return BVHTree.FromPolygons(verts,faces,all_triangles=True)

def coverage(source,mat,view):
    surface=mesh_tree([source])[0]
    axis=Vector(view).normalized()
    h=Vector((0,0,1)).cross(axis).normalized()
    v=axis.cross(h)
    corners=[source.matrix_world@Vector(p) for p in source.bound_box]
    def span(direction):
        coords=[p.dot(direction) for p in corners]
        return min(coords),(max(coords)-min(coords))/200
    x,dx=span(h)
    y,dy=span(v)
    hit=total=0
    for i in range(200):
        for j in range(200):
            origin=h*(x+dx*(i+.5))+v*(y+dy*(j+.5))+axis*60
            p,_,_,dist=surface.ray_cast(origin,-axis)
            if p is None:continue
            total+=1
            if mat.ray_cast(origin,-axis,dist)[0] is not None:hit+=1
    print(source.name,view,hit,total,round(hit*100/total,2),'%',flush=True)

    return hit/total


for label,name in zip(('Port shoulder','Starboard shoulder',*VESSELS),(*BOW_SHOULDERS,*VESSELS)):
    leaves=blades([o for o in col.objects if o.name.startswith(label)])
    if label.endswith('shoulder'):
        assert coverage(bpy.data.objects[name],leaves,(0,-1,0)) >= .70, name
        assert coverage(bpy.data.objects[name],leaves,(-.07,-1,-.14)) >= .70, name
    else:
        assert .05 <= coverage(bpy.data.objects[name],leaves,(.62,-.67,-.60)) <= .45, name
root=bpy.data.objects['Bow_Assembly']
jaw,sides=operating_parts(root)
moving=jaw+[o for group in sides.values() for o in group]
shoulders=[o for o in col.objects if 'shoulder' in o.name]
wood=triangles([o for o in shoulders if o.data.polygons])
leaves=blades(shoulders)
for step in range(0,61,5):
    pose(root,step*.5)
    parts=triangles(moving)
    assert not parts.overlap(wood), f'Stem in jaw at {step*.5} degrees'
    assert not parts.overlap(leaves), f'Leaf in jaw at {step*.5} degrees'
pose(root,0)
print('Jaw sweep clear at 13 sampled angles')

"""Fit vertical cedar, painted plaster and window gardens to the castle cottages."""
from math import ceil, sin, pi
from random import Random

import bpy
import numpy as np
from mathutils import Vector

from castle_murals import MURALS, paint_wall
from cottage_windows import BAYS, Windows
from generate_ivy_leaves import IvyLibrary
from grow_castle_gallery_ivy import UP, stem
from grow_hull_ivy import Runners
from refine_cherry_geometry import Batch
from review_castle_lookdev import principled


TIMBER = {
    'West raised roof house', 'Port side workshop on stepped terrace',
    'Port hill cottage behind street', 'East stepped gallery house',
    'East cantilevered front residence', 'Boiler hall front keeper lodgings',
    'West raised roof house under garden', 'East rear dock house under garden',
    'Aft terrace galley under garden', 'East cantilevered front residence under garden',
}
MODULE = 'COTTAGE_JOINERY'
SNOW_PHOTO_HOUSE = 'East cantilevered front residence under garden'


def cedar():
    # One repeating grain map, sampled along each board's own long axis.
    material,shader,_ = principled('Weathered cedar','AC7854',rough=.82,
                                    material=bpy.data.materials.new('Weathered cedar siding'))
    n = 512
    y,x = np.mgrid[0:n,0:n]/n
    rng = np.random.default_rng(271)
    grain = y+.004*np.sin(2*pi*x+np.sin(y*18*pi))+.002*np.sin(8*pi*x+32*pi*y)
    for u,v in ((.22,.36),(.72,.54),(.53,.88),(.84,.15)):
        grain += (y-v)*.95*np.exp(-((x-u)**2*220+(y-v)**2*740))
    tone = .96+.091*np.cos(14*pi*y)+.052*np.sin(24*pi*y+2*pi*x)
    tone += .05*np.sin(136*pi*grain)-.17*np.maximum(0,np.sin(284*pi*grain))**6
    tone += rng.normal(0,.027,(n,n))
    rgba = np.ones((n,n,4),dtype=np.float32)
    rgba[:,:,:3] = np.clip(tone[:,:,None]*[.69,.48,.34],0,1)
    image = bpy.data.images.new('Cedar | quarter sawn',width=n,height=n,alpha=False)
    image.pixels.foreach_set(rgba.ravel())
    image.update()
    image.pack()
    texture = material.node_tree.nodes.new('ShaderNodeTexImage')
    texture.image = image
    material.node_tree.links.new(texture.outputs['Color'],shader.inputs['Base Color'])
    return material


class Boards(Batch):
    def __init__(self):
        super().__init__()
        self.uv = []

    def plank(self, a, b, out, width, depth, rng):
        axis = (b-a).normalized()
        across = out.cross(axis)
        # Chamfer the long edges so the joints catch the afternoon light.
        profile = [(-.5,0),(.5,0),(.5,.72),(.45,1),(-.45,1),(-.5,.72)]
        points = [end+across*(s*width)+out*(d*depth) for end in (a,b) for s,d in profile]
        n = len(profile)
        faces = [tuple(reversed(range(n))),tuple(range(n,n*2))]
        faces.extend((i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n))
        self.add(points,faces)
        u,v = rng.random(),rng.random()
        for face in faces:
            for i in face:
                delta = points[i]-a
                self.uv.append((u+delta.dot(axis)/3.2,v+delta.dot(across)/2.7))


def openings(objects,origin,tangent,normal,width):
    result = []
    for window in objects:
        corners = [window.matrix_world@Vector(p)-origin for p in window.bound_box]
        offsets = [p.dot(normal) for p in corners]
        if min(offsets) < -.09 or max(offsets) > .22:
            continue
        xs = [p.dot(tangent) for p in corners]
        if min(xs)<width and max(xs)>0:
            result.append((min(xs)-.072,max(xs)+.072,min(p.z for p in corners)-.08,
                           max(p.z for p in corners)+.09))
    return result


def dress_face(a,b,h,windows,clad,planks,decor,ivy,rng,side):
    width = (b-a).length
    along = (b-a).normalized()
    normal = along.cross(UP)
    def point(x,z,offset=0):
        return a+along*x+UP*z+normal*offset
    holes = openings(windows,a,along,normal,width)
    reserved_window = {
        'West raised roof house under garden': (1.04,.51,.79,1.12),
        'Port side workshop on stepped terrace under garden': (1.47,.52,1.02,1.16),
    }.get(side)
    if reserved_window:
        # Reserve the old casement's random choices so removing it for the
        # group painting leaves every later shutter and flower pot unchanged.
        unused = Windows()
        unused.rng = decor.rng
        x,z,w,wh = reserved_window
        unused.window(point(x,z),along,w,wh)
    for x,z,w,wh in BAYS.get(side,()):
        assert 0 < x-w/2 < x+w/2 < width and z+wh < h
        decor.window(point(x,z),along,w,wh)
        holes.append((x-w/2,x+w/2,z,z+wh))
    if side in MURALS:
        # Keep the painting clear; the existing roof vines frame the top.
        return
    if holes and side and side.startswith(('Starboard stair cottage','East cantilevered front residence',
                                           'East rear dock house under garden','East stepped gallery house',
                                           'Front starboard hanging house')):
        l,r,bottom,_ = min(holes,key=lambda hole:hole[2])
        sill_decor = decor
        if side == SNOW_PHOTO_HOUSE:
            sill_decor = Windows()
            sill_decor.rng = decor.rng
        sill_decor.dress_sill(point((l+r)/2,bottom-.055),along,r-l+.30)
    if side == SNOW_PHOTO_HOUSE:
        holes = []
    if clad:
        columns = max(1,round(width/.265))
        pitch = width/columns
        for j in range(columns):
            x = (j+.5)*pitch
            depth = rng.uniform(.045,.067)
            # The original arched glass sits very close to its wall. Recess
            # the boards behind each frame rather than painting over it.
            spans = [(0,h)]
            for left,right,low,high in holes:
                if left-pitch*.5<x<right+pitch*.5:
                    spans = [(u,v) for s,e in spans for u,v in
                             ((s,min(e,low)),(max(s,high),e)) if v-u>.025]
            for s,e in spans:
                planks.plank(point(x,s,-.008),point(x,e,-.008),normal,pitch*.986,depth,rng)
    # Rear bays have hand-directed routes spanning several houses.
    if ivy is None or width<1.1:
        return
    def clear(x,z):
        return .025<x<width-.025 and .04<z<h and not any(
            l-.08<x<r+.08 and low-.05<z<high+.14 for l,r,low,high in holes)
    origin = rng.choice((.16,width-.16))
    direction = 1 if origin<width*.5 else -1
    spread = rng.uniform(.31,.86)*width
    reach = rng.uniform(.55,1)*h
    count = ceil((reach+spread*.65)/.11)
    phase = rng.random()*pi*2
    main = []
    last = origin
    for i in range(count+1):
        t = i/count
        z = .075+(reach-.09)*t
        x = origin+direction*(spread*t*t+.099*sin(t*11+phase))
        x = min(last+.18,max(last-.18,x))
        for left,right,low,high in holes:
            if low-.12<z<high+.15 and left-.08<x<right+.08:
                x = left-.09 if last<(left+right)*.5 else right+.09
        x = min(width-.05,max(.05,x))
        last = x
        if not main:
            main.append(point(x,z,-.01))
        p = point(x,z,.154+.029*sin(9*t+phase))
        main.append(p)
        if clear(x,z):
            ivy.leaf(p,normal,(-1)**i,rng.uniform(.25,.435))
        if i%3 or i==0:
            continue
        branch = [p]
        extent = rng.uniform(.43,1.32)
        steps = ceil(extent/.117)
        turn = direction if i%9 else -direction
        for j in range(1,steps+1):
            f = j/steps
            sx = x+turn*extent*f
            sz = z+.165*sin(f*pi)-.30*f*f
            if not clear(sx,sz):
                break
            q = point(sx,sz,.202+.05*sin(pi*f))
            branch.append(q)
            ivy.leaf(q,normal,(-1)**j,rng.uniform(.25,.41))
        if len(branch)>1:
            stem(ivy.wood,branch,.015,phase)
    stem(ivy.wood,main,.026,phase)


def dress_houses(model, placements=None):
    collection = bpy.data.collections.new(MODULE)
    model.children.link(collection)
    planks,decor = Boards(),Windows()
    ivy = Runners('Cottage climbers')
    oak = bpy.data.materials['Spring sample | Old oak joinery']
    walls = [o for o in model.all_objects if not o.hide_render and
             o.name.endswith((' chamfered stone walls',' stepped upper bearing wall'))]
    glass = [o for o in model.all_objects if not o.hide_render and ' glass' in o.name]
    for wall in walls:
        start = {k:len(v.vertices) for k,v in decor.parts.items()}
        first_board = len(planks.vertices)
        prefix = wall.name.removesuffix(' chamfered stone walls')
        name = prefix.split(' | ')[0]
        assert len(wall.data.vertices) in (16,24), wall.name
        windows = [o for o in glass if o.name.startswith(prefix+' ')]
        if name == SNOW_PHOTO_HOUSE:
            for part in list(model.all_objects):
                if part.name.startswith(prefix+' side light '):
                    part.hide_render = True
                    part.hide_viewport = True
        clad = name in TIMBER
        if name in MURALS:
            paint_wall(wall,name)
        if clad:
            print('CEDAR',name,flush=True)
            wall.material_slots[0].link = 'OBJECT'
            wall.material_slots[0].material = oak
        base = [wall.matrix_world@v.co for v in wall.data.vertices[:8]]
        height = (wall.matrix_world@wall.data.vertices[8].co).z-base[0].z
        rng = Random(name)
        for i,(a,b) in enumerate(zip(base,base[1:]+base[:1])):
            outward = (b-a).cross(UP).normalized()
            exposed = abs(outward.y)>.8 or outward.x*a.x>0
            grow = exposed and 'under garden' not in name
            side = name if i in (2,6) and outward.x*a.x>0 else None
            dress_face(a,b,height,windows,clad,planks,decor,ivy if grow else None,rng,side)
        # Move complete fittings with their wall before batching by material.
        transform = (placements or {}).get(name)
        if transform is not None:
            planks.vertices[first_board:] = [transform@Vector(p) for p in planks.vertices[first_board:]]
            for key,part in decor.parts.items():
                i = start.get(key,0)
                part.vertices[i:] = [transform@Vector(p) for p in part.vertices[i:]]
    for name in ('West dock house facade 1 level 0 opening 0 sill',
                 'West dock house facade 1 level 1 opening 1 sill',
                 'West main shoulder facade 1 level 1 opening 0 sill'):
        sill = bpy.data.objects[name]
        corners = [sill.matrix_world@Vector(p) for p in sill.bound_box]
        center = sum(corners,Vector())/8
        center.z = max(p.z for p in corners)
        decor.pot(center,.75,'rose')
    skin = planks.object('Vertical cedar boards',cedar(),collection,MODULE)
    uv = skin.data.uv_layers.new(name='Along the grain')
    uv.data.foreach_set('uv',np.asarray(planks.uv,dtype=np.float32).ravel())
    skin['art_keep_uv'] = True
    decor.deck_pots(model)
    decor.finish(collection,MODULE)
    ivy.plant(collection,IvyLibrary(reuse=True),'Cottage walls',MODULE)
    print('COTTAGES',len(walls),'walls,',len(planks.vertices)//12,'boards',flush=True)

"""Massing study for the layered spring steam castle, in Three.js meter coordinates."""
import math
from contextlib import contextmanager
from pathlib import Path
from runpy import run_path

import bpy
from mathutils import Matrix, Vector


pivots = {}
world_space_pivots = set()
cream = material('Warm plaster over rubble', (.87,.76,.55))
stone_dark = material('Weathered stone footing', (.53,.48,.34))
ceramic = material('Kiln red clay roof', (.66,.28,.16))
tile_pink = material('Oxide red clay roof', (.78,.38,.22))
tile_edge = material('Deep terracotta laps', (.46,.19,.12))
cedar = material('Smoked oak frame', (.30,.21,.13))
bronze = material('Riveted brass and bronze', (.61,.49,.27), .59, .33)
copper = material('Copper boiler skin', (.59,.34,.19), .66, .40)
oxidized = material('Oxidized copper and shutters', (.31,.49,.41), .65, .31)
iron = material('Dark blue-green cast iron', (.24,.30,.27), .73, .32)
fabric = material('Weathered ochre sailcloth', (.59,.54,.29), .92)
fabric_seam = material('Faded moss and hemp sail seams', (.44,.47,.29), .94)
window = material('Workshop blue glass', (.24,.40,.42), .38, 0, .11)


def discard(*prefixes):
    for obj in list(model.objects):
        if any(obj.name.startswith(prefix) for prefix in prefixes):
            bpy.data.objects.remove(obj, do_unlink=True)


discard('Main palace','Recessed entrance','Gate stone silhouette','Gate side lancet','High keep',
        'Left gate tower','Right gate tower','West pavilion tower','West bridge turret','East rear turret',
        'Rear gallery turret','West connecting arcade','East connecting arcade','Floating hull',
        'Conservatory massing','Conservatory rib','Canopy placeholder','Cherry trunk',
        'Hull upper belt','port sail silhouette','starboard sail silhouette','Energy core massing','Core top frame',
        'Core lower frame','Engine pod','Engine bracket','Engine light','Deck parapet')


@contextmanager
def module(name, *, world_space=False, export_meters=False):
    before=set(model.objects)
    yield
    for obj in set(model.objects)-before:
        obj['art_module']=name
        if world_space:
            obj['art_world_space']=True
        if export_meters:
            obj['art_export_meters']=True


def sweep(name, nodes, radii, surface, sides=8, loop=False):
    line=[Vector(p) for p in nodes]
    points=[]
    normal=None
    for i,p in enumerate(line):
        before=line[i-1] if i or loop else p
        after=line[(i+1)%len(line)] if i+1<len(line) or loop else p
        tangent=(after-before).normalized()
        projected=normal-tangent*normal.dot(tangent) if normal is not None else Vector((0,0,0))
        if projected.length_squared < .01:
            projected=tangent.cross(Vector((0,1,0) if abs(tangent.y)<.9 else (0,0,1)))
        normal=projected.normalized()
        bitangent=tangent.cross(normal)
        radius=radii if isinstance(radii,(int,float)) else radii[i]
        points.extend(tuple(p+radius*(normal*math.cos(a*math.tau/sides)+bitangent*math.sin(a*math.tau/sides))) for a in range(sides))
    faces=[]
    for i in range(len(line) if loop else len(line)-1):
        a,b=i*sides,((i+1)%len(line))*sides
        faces.extend((a+j,a+(j+1)%sides,b+(j+1)%sides,b+j) for j in range(sides))
    if not loop:
        faces.extend((tuple(reversed(range(sides))),tuple(range(len(points)-sides,len(points)))))
    return geometry(name,points,faces,surface)


def elbow(name,path,r,surface=copper):
    v=[Vector(p) for p in path]
    points=[tuple(v[0])]
    for a,b,c in zip(v,v[1:],v[2:]):
        u,w=b.lerp(a,.19),b.lerp(c,.19)
        points.extend(tuple(u*(1-t)**2+b*(2*t*(1-t))+w*t*t) for t in (0,.25,.5,.75,1))
    return sweep(name,points+[tuple(v[-1])],r,surface,10)


def hoop(name,x,y,z,rx,rz,thickness,surface,n=30):
    return sweep(name,[(x+rx*math.cos(i*math.tau/n),y,z+rz*math.sin(i*math.tau/n)) for i in range(n)],
                 thickness,surface,8,True)


def clipped_plan(x,z,w,d,cut):
    a,b=w/2,d/2
    return [(x+u,z+v) for u,v in [
        (-a+cut,b),(a-cut,b),(a,b-cut),(a,-b+cut),
        (a-cut,-b),(-a+cut,-b),(-a,-b+cut),(-a,b-cut)]]


def hip_roof(name,x,z,y,w,d,h,surface,ridge):
    # Steeper lower slopes and an offset ridge let the different roof volumes interlock.
    plan=clipped_plan(0,0,w,d,min(w,d)*.118)
    points=[]
    for level,sx,sz,shift in [(-.095,.985,.965,0),(0,1,1,0),(.44,.86,.62,.04),(1,ridge,.042,.12)]:
        points.extend((x+a*sx+shift,y+h*level,z+b*sz-shift*.7) for a,b in plan)
    n=len(plan)
    faces=[tuple(reversed(range(n))),tuple(range(3*n,4*n))]
    for row in range(3):
        for i in range(n):
            a,b=row*n+i,row*n+(i+1)%n
            faces.append((a,b,b+n,a+n))
    geometry(name,points,faces,surface)
    for lower, upper, offsets in [(1,2,(.35,.72)), (2,3,(.23,.48,.74))]:
        for portion in offsets:
            course = [Vector(points[lower*n+i]).lerp(Vector(points[upper*n+i]),portion) for i in range(n)]
            sweep(name+' overlapping tile course',[(a,b+.017,c) for a,b,c in course],.021,tile_edge,6,True)


def window_arch(name,x,z,low,w,h,side=1):
    v=[(x-w/2,low),(x+w/2,low),(x+w/2,low+h-w*.51),
       (x+w*.37,low+h-w*.15),(x,low+h),(x-w*.37,low+h-w*.15),(x-w/2,low+h-w*.51)]
    inset=[(x+(a-x)*.76,low+.08+(b-low)*(1-.17/h)) for a,b in v]
    n=len(v)
    points=[(a,b,z+side*d) for outline,d in [(v,-.102),(v,0),(inset,0),(inset,-.102)] for a,b in outline]
    faces=[]
    for row in range(4):
        a,b=row*n,((row+1)%4)*n
        faces.extend((a+i,a+(i+1)%n,b+(i+1)%n,b+i) for i in range(n))
    geometry(name+' deep arch surround',points,faces,stone_dark)
    pane=[(a,b,z-side*.033) for a,b in inset]
    geometry(name+' glass',pane,[tuple(range(n))],window)
    block(name+' center sash',x,z-side*.025,.053,.034,low+.08,low+h*.86,cedar)
    block(name+' sill',x,z+side*.055,w+.10,.17,low-.09,low+.01,cream)
    for sign in (-1,1):
        block(name+' copper shutter '+str(sign),x+sign*w*.675,z-side*.044,w*.22,.062,low+.10,low+h*.78,oxidized)


def house(name,x,z,y,w,d,h,roof,shape=.58,*,yaw=0,upper_spans=(-.215,.215)):
    before=set(model.objects) if yaw else None
    corner=min(w,d)*.11
    outline=clipped_plan(x,z,w,d,corner)
    loft(name+' masonry bearing course',outline,[(1.018,y), (1.018,y+.22)],stone_dark,center=(x,z))
    loft(name+' chamfered stone walls',outline,[(1,y+.19),(1,y+h-.12),(.977,y+h)],cream,center=(x,z))
    loft(name+' timber cornice',outline,[(1.025,y+h-.14),(1.064,y+h-.046),(1.064,y+h+.036)],cedar,center=(x,z))
    hip_roof(name+' hipped roof',x,z,y+h+.044,w+.54,d+.48,min(w*(.52-shape*.23),1.8),roof,shape)
    for side in (-1,1):
        zz=z+side*(d/2+.06)
        facade=(-.215,.215) if w>=3.3 else (0,)
        floors=[(.62,min(h-.85,1.29),facade)]
        if h >= 3.5:
            floors=[(.43,1.19,facade),(h-1.47,1.13,upper_spans if side==1 else facade)]
            for i in (-1,1):
                xx=x+i*(w/2-corner)
                sweep(name+' quoin timber '+str(side)+str(i),
                      [(xx,y+.21,zz-side*.09),(xx,y+h-.05,zz-side*.09)],.072,cedar,8)
        for level,(low,height,spans) in enumerate(floors):
            for i,span in enumerate(spans):
                window_arch(f'{name} facade {side} level {level} opening {i}',
                            x+w*span,zz,y+low,min(.97,w*.23),height,side)
    xx=x+w/2+.065
    for level in (.74,h-1.28) if h>=3.5 else (.63,):
        # Side light is authored in the facade plane before turning around the building corner.
        before_side=set(model.objects)
        window_arch(name+' side light',xx,z,y+level,.64,1.02)
        pivot=Vector(xyz(xx,0,z))
        turn=Matrix.Translation(pivot) @ Matrix.Rotation(math.pi/2,4,'Z') @ Matrix.Translation(-pivot)
        for obj in set(model.objects)-before_side:
            obj.data.transform(turn)
    if y>1.9:
        block(name+' projecting timber gallery',x,z+d/2+.24,w*.86,.62,y+.128,y+.293,cedar)
        for a in (-1,1):
            px=x+a*w*.34
            sweep(name+' gallery knee '+str(a),[(px,y-.61,z+d/2-.38),(px,y+.11,z+d/2+.40)],.114,cedar)
    if yaw:
        pivot=Vector(xyz(x,0,z))
        turn=Matrix.Translation(pivot) @ Matrix.Rotation(math.radians(yaw),4,'Z') @ Matrix.Translation(-pivot)
        for obj in set(model.objects)-before:
            obj.data.transform(turn)


def terrace(name,x,z,y,w,d):
    block(name+' rim beam',x,z,w,d,y-.22,y+.04,cedar)
    for a in (-1,1):
        xx=x+a*w*.36
        sweep(name+' steel angle brace '+str(a),[(xx,y-.19,z+d*.40),(xx,y-1.19,z-d*.43)],.106,iron)
    for i in range(6):
        xx=x+(i/5-.5)*(w-.22)
        block(name+' baluster '+str(i),xx,z+d/2-.061,.078,.080,y+.019,y+.60,bronze)
    block(name+' top rail',x,z+d/2-.061,w-.16,.114,y+.56,y+.655,cedar)


def stair_tower(name,x,z,y,r,h,roof):
    drum(name+' bedding',x,z,r,[(1.08,y),(1.08,y+.27),(1,y+.42)],stone_dark,18)
    drum(name+' tapered stair masonry',x,z,r,[(1,y+.30),(.94,y+h-.17),(1,y+h+.03)],cream,22)
    drum(name+' bell-shaped bonnet',x,z,r,[(1.17,y+h-.012),(1.18,y+h+.10),(.83,y+h+.63),
         (.38,y+h+1.17),(.10,y+h+1.34)],roof,22)
    for side in (-1,1):
        for level in (.91,2.23):
            window_arch(name+' stair light',x,z+side*(r*.962+.081),y+level,.58,.91,side)


def flue(name,x,z,y,top,r):
    drum(name+' masonry foot',x,z,r*1.27,[(1,y),(1,y+.21),(.86,y+.36)],stone_dark,36)
    ring_points=ring(x,z,r,r,36)
    # The bell is bored through its lip. A dark floor inside replaces a solid cap at the rim.
    loft(name+' open tapered copper flue',ring_points,
         [(1.01,y+.24),(.92,y+.78),(.85,top-.52),(1.13,top-.28),(1.13,top),
          (.75,top),(.75,top-.68)],copper,center=(x,z))
    for height,fac in [(y+.53,.99),((y+top)*.52,.91),(top-.32,1.15),(top-.046,1.16)]:
        hoop(name+' flange',x,height,z,r*fac,r*fac,.064,bronze,36)


with module('CENTRAL_BOILER_HALL'):
    loft('Main hall load-bearing masonry',clipped_plan(0,-10.60,11.1,5.46,.59),
         [(1.025,-.046),(1.025,.52),(1,4.58),(.958,5.43)],cream,center=(0,-10.60))
    loft('Central entry projecting limestone frame',clipped_plan(0,-7.60,4.25,1.07,.20),
         [(1.06,.04),(1.06,.47),(1,4.85)],cream,center=(0,-7.60))
    loft('Second tier of the central house',clipped_plan(.29,-10.56,8.52,6.20,.83),
         [(1,4.97),(1,6.25),(.921,8.57)],cream,center=(.29,-10.56))
    house('Boiler hall front keeper lodgings',-.83,-8.08,5.30,4.13,2.43,2.66,ceramic,.34,yaw=7)
    for side in (-1,1):
        x=side*4.43
        loft('Buttress between central hall and shoulder',clipped_plan(x,-8.16,2.43,2.54,.36),
             [(.98,-.06),(1,.51),(.84,3.66),(.71,5.25)],stone_dark,center=(x,-8.16))
    loft('Aft pressure chamber',ring(3.61,-11.62,2.42,1.33,26),
         [(.64,7.34),(1,8.37),(1,10.76),(.82,12.1),(.42,12.69)],oxidized,center=(3.61,-11.62))
    for y,factor in [(8.56,1.02),(10.42,1.02),(11.55,.92)]:
        hoop('Aft chamber steel binding',3.61,y,-11.62,2.42*factor,1.33*factor,.074,bronze,32)
    window_arch('Central entry pressure door',0,-6.99,.39,3.52,4.20)
    sweep('Central entry turnwheel',[(.36*math.cos(j*math.tau/24),2.37+.36*math.sin(j*math.tau/24),-6.88)
          for j in range(24)],.039,bronze,7,True)
    sweep('Central entry turnwheel crossbar',[(-.357,2.37,-6.88),(.357,2.37,-6.88)],.033,bronze)
    sweep('Central entry turnwheel spindle',[(0,2.37,-7.043),(0,2.37,-6.856)],.078,iron,14)
    for i in (-1,1):
        window_arch('Lower hall stone window '+str(i), i*3.71,-7.77,1.44,1.35,2.14)
        elbow('Roof manifold copper feed '+str(i),[(i*2.85,10.28,-7.64),(i*4.68,10.12,-7.65),(i*4.68,8.62,-7.26),
              (i*4.79,5.75,-7.28),(i*4.05,4.67,-7.49)],.228)
        elbow('Rear manifold '+str(i),[(i*2.85,9.81,-13.66),(i*4.04,8.64,-13.65),(i*4.04,4.33,-13.58),
              (i*2.15,2.31,-13.58),(i*2.15,-1.03,-13.46)],.197,oxidized)


with module('WEST_AUXILIARY_BOILERS'):
    house('West dock house',-13.19,-6.91,0,5.91,4.54,3.95,ceramic)
    house('West raised roof house',-12.50,-8.24,3.97,4.42,3.92,2.79,tile_pink,.79,yaw=9)
    house('West main shoulder',-7.77,-9.59,3.84,4.34,4.41,4.12,ceramic,.36,upper_spans=(0,))
    house('Front port bay',-8.11,-6.20,2.95,3.67,2.65,2.43,ceramic,.75)
    terrace('Front port bay platform',-8.11,-5.6,2.75,3.95,2.52)
    house('Outboard port cottage',-17.34,-2.57,2.67,4.05,3.82,3.06,tile_pink)
    terrace('Outboard port deck',-17.52,-2.37,2.62,4.77,3.97)
    for z in (-4.06,-2.00):
        sweep('Port cottage load transfer', [(-19.58,-1.05,z),(-18.94,1.48,z),(-17.95,2.58,z)],.15,cedar)
    loft('Port cottages shared masonry shoulder',
         [(-15.07,12.34),(-13.48,13.56),(-8.91,14.35),(-5.95,12.49),
          (-6.83,11.07),(-13.83,10.70)],
         [(.54,-4.40),(.76,-2.84),(.95,-1.34),(1,-.36)],stone_dark,center=(-10.7,10.9))
    house('Front hanging port cottage',-9.78,13.02,-1.40,4.35,3.40,3.80,ceramic,.46)
    house('Port hill cottage behind street',-12.77,13.07,-.41,3.62,2.92,4.21,tile_pink,.72,yaw=-11,upper_spans=(-.24,))
    house('Port lower service bay',-6.83,12.57,-1.96,2.51,2.40,2.66,ceramic,.35)
    terrace('Port hanging cottage apron',-9.80,13.68,-1.50,4.61,3.14)
    for x,z,y in [(-13.39,13.40,-.56),(-10.84,14.78,-1.61),(-8.72,14.87,-1.61)]:
        sweep('Port cottage timber corbel',[(x,y,z),(x+.09,y-.76,z-.60),
              (x+.24,y-1.73,z-2.30)],.144,cedar,10)
    loft('Port stepped service terrace against the hull',
          [(-20.13,9.94),(-18.42,10.57),(-16.88,9.36),(-17.31,6.79),
           (-19.36,5.60),(-20.71,7.22)],
          [(.56,-2.23),(.78,-1.13),(.97,-.22),(1,.61),(1,.95)],stone_dark,center=(-18.64,7.79))
    house('Port side workshop on stepped terrace',-18.31,8.21,.86,3.18,3.04,2.37,ceramic,.77,yaw=-19)
    house('Port pressure shed between the two decks',-12.55,5.85,1.08,3.11,2.37,2.17,tile_pink,.67,yaw=13)
    terrace('Port pressure shed staggered support',-12.51,5.91,.99,3.65,2.76)
    for x in (-13.54,-11.75):
        sweep('Pressure shed cantilever',[(x,.89,6.59),(x+.31,-.48,5.91),(x+.52,-1.61,4.72)],.132,cedar,9)
    sweep('Port outer stepped catwalk beam',[(-20.33,.90,5.76),(-19.84,1.06,7.02),(-19.65,1.08,9.14),
          (-17.12,.13,11.35),(-14.28,-.24,12.58)],.16,cedar,9)
    for x,y,z in [(-19.84,1.06,7.02),(-19.65,1.08,9.14)]:
        sweep('Port catwalk knee',[(x,y,z),(x+.88,-.22,z-.24),(x+1.48,-1.69,z-.67)],
              .113,iron,8)
    sweep('Lower port catwalk knee outside the stairs',[(-17.12,.13,11.35),(-16.88,-.22,11.11),
          (-16.74,-1.69,10.68)],.113,iron,8)


with module('EAST_CONDENSER_HOUSE'):
    house('East rear dock house',8.49,-11.55,0,4.28,3.90,4.17,ceramic)
    house('East stepped gallery house',8.01,-10.85,4.16,4.08,3.48,2.94,tile_pink,.40)
    house('East cantilevered front residence',5.66,-7.81,3.11,4.33,3.18,3.50,ceramic,.77,yaw=-8,upper_spans=(0,))
    terrace('Residence timber gallery',5.66,-7.14,3.00,4.66,2.99)
    stair_tower('East narrow stair tower',7.55,-11.87,6.23,1.47,4.61,oxidized)
    stair_tower('West narrow stair tower',-7.98,-11.52,6.24,1.41,3.28,tile_pink)
    house('Aft terrace galley',-2.28,-12.78,4.07,2.94,2.50,2.92,ceramic)
    loft('Condenser cottages shared masonry shoulder',
         [(5.27,12.85),(6.68,13.91),(11.49,13.70),(13.17,12.45),
          (12.92,10.62),(6.48,10.34)],
         [(.55,-4.11),(.82,-2.57),(1,-.94),(1,-.21)],stone_dark,center=(9.24,10.18))
    house('Front starboard hanging house',8.92,12.92,-.90,4.35,3.19,3.57,tile_pink,.54)
    house('Starboard stair cottage',11.40,12.96,-.52,2.85,2.67,4.48,ceramic,.31,yaw=14,upper_spans=(0,))
    terrace('Starboard gallery rim',8.82,13.72,-1.00,4.69,2.06)
    for x in [6.54,9.28]:
        sweep('Starboard house bearing bracket',[(x,-1.14,14.30),(x,-2.75,11.09),(x,-2.9,10.52)],.146,cedar)
    house('Starboard inboard furnace lodging',9.83,8.13,1.44,3.97,2.55,2.48,ceramic,.59,yaw=-12)
    terrace('Inboard furnace lodging stone step',9.88,8.26,1.34,4.29,2.88)
    for x in (8.52,10.91):
        sweep('Furnace lodging load stay',[(x,1.14,8.76),(x-.28,-.17,8.04),(x-.47,-1.89,6.86)],.164,iron)


with module('STACKS_AND_PRESSURE_VENTS', export_meters=True):
    for i,(label,x,z,low,top,r) in enumerate([
        ('Central',-5.82,-12.15,9.32,15.49,.52),('West',-11.79,-8.15,4.72,13.72,.62),
        ('East',8.05,-10.77,6.05,17.94,.96),('Northwest',-.70,-12.90,8.14,15.30,.43),
        ('South service',9.29,-10.1,5.89,10.27,.39),
    ]):
        cx,_,cz=hull_layout(x,low,z)
        # Keep the revised hull alignment while making every cross section circular.
        flue(label+' tall stack',cx,cz,low,top,r*.86)
        anchor('STEAM_VENT_'+str(i),x,top+.12,z)


with module('EXPOSED_STEAM_GANTRIES'):
    for i,(x1,x2,z,top,pier) in enumerate([(-13.0,-5.25,-8.19,4.80,-8.64),(4.35,9.86,-8.34,4.57,9.10)]):
        block('Covered bridge deck '+str(i),(x1+x2)/2,z,x2-x1,.98,top-.17,top+.02,cedar)
        block('Bridge beam under deck '+str(i),(x1+x2)/2,z,x2-x1,.61,top-.48,top-.15,iron)
        for d in (-1,1):
            sweep('Bridge rail '+str(i),[(x1,top+.58,z+d*.50),(x2,top+.58,z+d*.50)],.050,bronze)
            for j in range(5):
                a=x1+(x2-x1)*j/5
                b=x1+(x2-x1)*(j+1)/5
                sweep('Triangular bridge brace',[(a,top-.20,z+d*.409),(b,top-1.62,z+d*.409)],.065,cedar)
                sweep('Counterbrace',[(a,top-1.64,z+d*.43),(b,top-.27,z+d*.43)],.055,iron)
                sweep('Bridge rail upright',[(b,top+.02,z+d*.49),(b,top+.54,z+d*.49)],.038,iron)
        block('Main bridge pier '+str(i),pier,z,.54,.90,-.03,top-.43,stone_dark)
        elbow('Bridge copper service pipe '+str(i),[(x1,top-.70,z+.59),(x1,top+.85,z+.59),
              (x2,top+.85,z+.59),(x2,top+.17,z+.59)],.104)


def conservatory(name,cx,cz,y,rx,rz,h=1):
    n=20
    profile=[(r,y+up*h) for r,up in [(1,.28),(1,1.22),(1,2.07),(.93,2.94),(.74,3.75),(.51,4.28),(.25,4.56),(.052,4.65)]]
    section=ring(cx,cz,rx,rz,n)
    loft(name+' shaped terrace footing',section,[(.81,y+.007),(1,y+.17),(1.022,y+.264)],cream,center=(cx,cz))
    v=[(cx+(x-cx)*r,up,cz+(z-cz)*r) for r,up in profile for x,z in section]
    cells=[]
    for j in range(len(profile)-1):
        cells.extend((n*j+i,n*j+(i+1)%n,n*(j+1)+(i+1)%n,n*(j+1)+i) for i in range(n))
    cells.append(tuple(range(len(v)-n,len(v))))
    geometry(name+' bell glass panels',v,cells,glass)
    for i in range(n):
        x,z=section[i]
        sweep(name+' glazed panel rib '+str(i),[(cx+(x-cx)*(r+.011),up,cz+(z-cz)*(r+.012)) for r,up in profile],.035,bronze,8)
    for r,up in profile[1:-1]:
        hoop(name+' circular frame',cx,up,cz,rx*r+.035,rz*r+.046,.039,bronze,40)
    drum(name+' roof collar',cx,cz,.21,[(1,y+4.60*h),(.73,y+4.75*h),(.065,y+4.94*h)],bronze,14)


conservatory('Conservatory',13.9,-3.25,.75,3.80,2.31,.76)
conservatory('Outboard glazed salon',17.37,4.62,2.30,3.18,1.53,.87)
terrace('Glazed salon harbor deck',17.37,4.62,2.26,6.42,3.48)
for z in (3.37,5.85):
    sweep('Outboard glass room timber knee',[(18.33,-2.48,z),(19.35,-.57,z),(19.77,2.16,z)],.172,cedar)
sweep('Covered link from greenhouse to salon',[(16.07,2.95,-2.52),(17.75,2.95,2.29)],.262,bronze,14)
discard('Conservatory foundation')


def girder(name, path, width, depth, surface):
    """A box section follows a stepped load path, with vertical side plates."""
    points = []
    faces = [(3, 2, 1, 0)]
    for i, (x, y, z) in enumerate(path):
        xa, _, za = path[max(0, i-1)]
        xb, _, zb = path[min(i+1, len(path)-1)]
        length = math.hypot(xb-xa, zb-za)
        dx, dz = (zb-za) * width/(2*length), (xa-xb) * width/(2*length)
        points.extend([(x+dx, y-depth/2, z+dz), (x-dx, y-depth/2, z-dz),
                       (x-dx, y+depth/2, z-dz), (x+dx, y+depth/2, z+dz)])
        if i:
            a, b = 4*(i-1), 4*i
            faces.extend((a+k, a+(k+1)%4, b+(k+1)%4, b+k) for k in range(4))
    faces.append(tuple(range(len(points)-4, len(points))))
    geometry(name, points, faces, surface)


with module('UNDERCARRIAGE_STUDY', world_space=True):
    # The longitudinal frame carries discrete landings and buildings at different elevations.
    girder('Continuous keel spine', [(0,-1.65,-16.1),(0,-1.95,-13),(0,-2.30,-7),
           (0,-2.53,0),(0,-3.15,6),(0,-2.78,11),(0,-1.94,16.7),(0,-1.96,20.7)], 1.21, .86, iron)
    loft('Tapered central hull casing', [(-.52,19.8),(.52,19.8),(1.78,14.8),(2.35,9.9),
         (3.18,3.5),(3.6,-3.7),(3.2,-10.3),(1.63,-15.88),(-1.63,-15.88),
         (-3.2,-10.3),(-3.6,-3.7),(-3.18,3.5),(-2.35,9.9),(-1.78,14.8)],
         [(.62,-3.78),(.89,-3.05),(1,-2.25),(.90,-1.59)], iron, center=(0,2.0))
    ribs = [
        (-13, -10.2, 9.8, -2.50, -1.56, -.79),
        (-7, -12.7, 12.3, -2.36, -1.44, -.64),
        (0, -11.7, 12.7, -2.64, -1.77, -.75),
        (6, -9.8, 8.6, -3.02, -2.36, -.69),
        (11, -10.3, 8.1, -2.82, -2.72, -.86),
    ]
    for station, left, right, keel, port, starboard in ribs:
        girder(f'Transverse rib Z {station:+g}', [(left,-.52,station),(left*.72,port,station),
               (0,keel,station),(right*.65,keel+.16,station),(right*.83,starboard,station),
               (right,-.40,station)], .82, .63, iron)
        block(f'Keel saddle Z {station:+g}', 0, station, 1.74, 1.28, keel-.42, keel+.39, bronze)

    for label, path in [
        ('Port lookout diagonal', [(-3.5,-2.55,0),(-6.1,-1.18,.10),(-9.4,.61,.23)]),
        ('Port lookout rear diagonal', [(-6.2,-1.70,-6.8),(-8.28,-.79,-3.35),(-10.51,.59,-1.40)]),
        ('Starboard garden diagonal', [(3.8,-2.33,0),(6.12,-1.07,.32),(10.5,.47,.67)]),
        ('Starboard garden fine stay', [(3.95,-2.66,5.83),(7.55,-1.07,3.64),(10.55,.47,2.49)]),
        ('Aft masonry port shoulder', [(-8.8,-1.34,-15.5),(-10.18,-1.10,-10.75),(-9.05,-.36,-6.71)]),
        ('Aft masonry starboard shoulder', [(7.3,-1.43,-15.16),(9.50,-1.02,-10.90),(8.40,-.48,-6.76)]),
    ]:
        girder(label, path, .64, .58, cedar)
    for side in (-1,1):
        girder('Pocket court cradle', [(side*3.8,-1.46,-4.25),(side*4.12,-.59,-2.84),
               (side*4.12,-.59,3.15),(side*3.26,-1.68,5.68)], .72, .58, stone_dark)
    block('Aft inspection platform', 0, -16.78, 7.4, 1.62, -.48, -.09, cedar)
    for x in (-2.68, 2.68):
        girder('Aft inspection platform outrigger', [(x,-2.24,-12.85),(x,-1.08,-15.49),
               (x,-.40,-17.56)], .40, .47, iron)
    for side, prefix in [(-1,'Port'),(1,'Starboard')]:
        girder(prefix+' nose masonry ledge', [(side*3.10,-1.68,12.60),(side*5.90,-1.46,14.28),
               (side*7.6,-1.28,15.68),(side*9.86,-1.36,16.51)], .92, 1.15, stone_dark)
        girder(prefix+' launch bridge support beam', [(side*2.4,-2.2,10.87),(side*1.52,-1.67,15.3),
               (side*1.43,-1.43,19.4)], .46, .56, cedar)
        arch_foot = .7665 + side*2.51
        girder(prefix+' bow arch bearing frame', [(side*4.08,-2.49,10.96),(arch_foot+side*.67,-4.3,12.55),
               (arch_foot,-5.98,13.17)], .67, .57, iron)
        block(prefix+' bow arch masonry foot', arch_foot, 13.19, 1.43, 1.36, -6.30, -5.77, stone_dark)
    for x in (-8.16, -6.45):
        girder('Port hanging cottage twin cantilever', [(x,-2.56,10.93),(x-.23,-2.40,13.9),
               (x-.24,-1.75,16.86),(x-.26,-1.71,18.18)], .48, .64, cedar)

    for label, x, z, rx, rz, profile, flange, surface in [
        ('Forward main boiler',0,5.2,3.4,4.5,
         [(.26,-10.8),(.34,-10.42),(.38,-9.71),(.82,-8.62),(1,-6.44),(.94,-4.68),(.73,-3.87),(.71,-3.6)],
         (.76,-3.78), copper),
        ('Aft high boiler',-.8,-6.8,5.75,5.25,
         [(.34,-7.2),(.60,-6.92),(.86,-5.96),(1,-3.54),(.98,-2.38),(.88,-1.72),(.81,-1.4)],
         (.92,-1.96), oxidized),
        ('Port auxiliary boiler',-7.8,6.8,2.60,3.10,
         [(.28,-6.6),(.55,-6.35),(.81,-5.69),(1,-4.01),(.96,-2.73),(.83,-2.01),(.77,-1.7)],
         (.89,-2.2), copper),
    ]:
        loft(label+' closed shell', ring(x,z,rx,rz,36), profile, surface, center=(x,z))
        factor, height = flange
        hoop(label+' upper flange', x, height, z, rx*factor, rz*factor, .15, bronze, 38)
        factor, height = profile[3]
        hoop(label+' lower seam', x, height, z, rx*factor, rz*factor, .073, bronze, 38)
        for i in range(7):
            angle = (i+.32)*math.tau/7
            nodes = [(x+rx*(r+.013)*math.cos(angle),level,z+rz*(r+.013)*math.sin(angle))
                     for r,level in profile[1:-1]]
            sweep(label+' caulked plate joint '+str(i),nodes,.045,iron,7)
            for r,level in profile[2:5]:
                px,pz = x+rx*(r+.028)*math.cos(angle+.032),z+rz*(r+.028)*math.sin(angle+.032)
                sweep(label+' plate stud',[(px,level-.041,pz),(px,level+.049,pz)],.07,bronze,8)

    for side in (-1,1):
        for z, root_z in [(2.38, .03), (7.91, 6.0)]:
            girder('Main boiler suspension knee', [(side*3.9,-2.15,root_z),(side*3.0,-4.26,z),
                   (side*2.08,-6.17,z+.25)], .51, .54, cedar)
        for station in (-13,-7,0):
            x = -.8 + side*(4.8 if station == -7 else 3.95)
            z = max(-11.55, min(-2.45, station+.28))
            girder('Aft shell hanger', [(x,-.58,station),(x-side*.41,-1.73,z),
                   (x-side*.64,-3.44,z+math.copysign(.17,z-station))], .43, .49, iron)
    for x in (-9.48,-6.17):
        girder('Port auxiliary suspension saddle', [(x,-.79,4.89),(x,-2.39,6.35),
               (x,-4.10,7.76),(x,-2.57,9.03),(x,-1.08,10.29)], .42, .48, iron)
    girder('Port auxiliary split drive bearing beam', [(-9.0,-2.51,6),(-8.53,-3.32,8.62),
           (-7.65,-4.07,10.14),(-5.23,-4.91,10.70),(-3.4,-2.83,11)], .72, .60, iron)
    for x, y in [(-7.96,-4.20),(-5.14,-4.98)]:
        block('Outboard drive fixed mounting plate', x, 10.68, .81, .35, y-.46, y+.45, bronze)
    girder('Forward external drive return stay', [(-5.28,-4.88,10.58),(-4.52,-4.07,8.81),
           (-3.07,-3.28,6.13)], .47, .43, cedar)
    elbow('Port auxiliary discrete crossover', [(-3.19,-5.66,7.2),(-4.10,-5.84,8.63),
          (-5.36,-5.43,8.62),(-6.30,-4.53,8.26)], .23)

    # Deep return pipes and segmented cladding join the exposed boilers into the hull.
    for i, offset in enumerate((0,.63,1.26)):
        elbow('Port boiler return header '+str(i), [(-2.58,-8.70+offset,3.0),(-4.42,-8.14+offset,4.7),
              (-5.29,-7.44+offset,6.55),(-5.19,-7.12+offset,8.17),(-6.01,-5.81+offset,8.98)], .23+.025*i)
    for i, offset in enumerate((0,.71)):
        elbow('Starboard rising condenser line '+str(i),[(2.88,-6.20+offset,5.41),(5.51,-5.92+offset,4.01),
              (6.72,-4.93+offset,1.01),(6.26,-4.60+offset,-2.28),(5.12,-3.44+offset,-5.1)], .28)
    for side, name, offset in [(-1,'Port',.88),(1,'Starboard',-.86)]:
        x = side*6.18
        z = -1.28+offset
        loft(name+' interlocking service drum',ring(x,z,2.43,3.32,22),
             [(.49,-5.65),(.86,-4.98),(1,-3.53),(.94,-2.34),(.71,-1.85)],
             iron if side<0 else copper,center=(x,z))
        for factor, height in [(.88,-5.02),(1.01,-3.49),(.96,-2.33)]:
            hoop(name+' service drum seam',x,height,z,2.43*factor,3.32*factor,.088,bronze,27)

    for sign, station in [(-1,3.57),(1,-1.05)]:
        name = 'Port' if sign < 0 else 'Starboard'
        block(name+' wing bearing backplate', sign*12.15, station, .49, 1.73, -2.98, -1.27, iron)
        for offset in (-.55,.55):
            girder(name+' wing root return to central rib', [(sign*9.75,-2.55,0),
                   (sign*11.02,-3.20,station+offset*.7),(sign*12.31,-2.40,station+offset)], .32, .41, iron)
        girder(name+' rotor fixed mount to aft rib', [(sign*10.8,-2.14,-7),(sign*11.72,-2.37,-7.73),
               (sign*12.26,-2.37,-8.39)], .49, .48, cedar)
    block('Raised conservatory mounting socket', 12.48, 5.69, 3.51, 3.46, -.51, -.072, stone_dark)
    for z in (4.33, 5.69, 7.15):
        girder('Conservatory radial seat beam', [(9.38,-2.23,6),(11.49,-1.8,z),
               (13.72,-.46,z),(14.42,1.42,z),(14.66,2.07,z)], .35, .49, cedar)
    for x in (8.42, 10.31):
        block('Upper tree platform root socket', x, -10.52, .58, .84, -.73, -.07, iron)
        girder('Upper tree platform root stay', [(x-.54,-1.67,-13),(x-.28,-1.21,-11.65),
               (x,-.52,-10.52)], .50, .39, cedar)
        girder('Upper tree platform diagonal bracket', [(x-.54,-.49,-12.87),(x-.26,1.65,-12.21),
               (x,3.69,-11.45)], .34, .38, iron)

    core_z = 5.15
    pivots['CORE_GIMBAL'] = (0, -9.84, core_z)
    world_space_pivots.add('CORE_GIMBAL')
    hoop('Core fixed mounting ring', 0, -9.84, core_z, 2.80, 2.80, .13, iron, 48)
    gimbal = hoop('Core independent rotating ring', 0, -9.84, core_z, 2.39, 2.39, .13, bronze, 48)
    gimbal['art_motion'] = 'CORE_GIMBAL'
    drum('Core center body', 0, core_z, 1.13, [(.10,-11.34),(.74,-11.12),(1,-10.79),(.46,-10.51)], blue, 16)
    for angle in (math.pi/3, math.pi, 5*math.pi/3):
        dx, dz = math.cos(angle), math.sin(angle)
        girder('Core fixed ring support', [(dx*2.80,-9.84,core_z+dz*2.80),
               (dx*2.70,-9.14,core_z+dz*2.70),(dx*2.18,-8.19,core_z+dz*2.18)], .27, .37, iron)

with module('UNDERCARRIAGE_STUDY'):
    for sign,side in [(-1,'port'),(1,'starboard')]:
        pivot='ROTOR_'+side.upper()
        station=-6.82
        pivots[pivot]=(sign*20.32,-2.3,station)
        for obj in model.objects:
            if obj.name.startswith(side+' propeller blade') or obj.name==side+' propeller hub':
                obj['art_module']='UNDERCARRIAGE_STUDY'
                obj['art_motion']=pivot
                obj.location.y -= station-.06
            elif obj.name==side+' propeller attachment':
                obj['art_module']='UNDERCARRIAGE_STUDY'
                obj.location.y -= station-.10


GEAR_MODULE = .18
BOW_GEAR_CENTER = (1.05,-4.50,9.73)


def extrude_section(name,outline,back,front,surface):
    n=len(outline)
    points=[(x,y,z) for z in (back,front) for x,y in outline]
    faces=[tuple(reversed(range(n))),tuple(range(n,2*n))]
    faces.extend((i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n))
    geometry(name,points,faces,surface)


with module('RECESSED_TRANSMISSION_BAY'):
    # The front wall is a load-bearing arch with a real opening. Both gear
    # axes sit behind its inner face, leaving clearance for the whole tooth profile.
    x,_,_=BOW_GEAR_CENTER
    spring=-4.62
    opening=2.04
    outer=2.48
    back,front=10.21,11.34
    for i in range(11):
        a,b=(i*math.pi/11+.004,(i+1)*math.pi/11-.004)
        span=(a,(a+b)/2,b)
        outline=[(x+r*math.cos(t),spring+r*math.sin(t))
                 for r,angles in [(outer,span),(opening,reversed(span))]
                 for t in angles]
        extrude_section('Bow transmission arch stone %02d' % i,outline,back,front,cream)
    sweep('Inner arch iron liner',
          [(x+(opening+.012)*math.cos(i*math.pi/28),spring+(opening+.012)*math.sin(i*math.pi/28),back+.055)
           for i in range(29)],.057,iron,8)
    for side in (-1,1):
        outline=[(x+side*d,y) for d,y in [(opening+.02,-6.18),(outer+.22,-6.13),
                 (outer+.40,-4.96),(outer+.27,-4.43),(opening+.02,-4.61)]]
        extrude_section('Bow transmission side pier '+str(side),outline,back-.45,front-.10,stone_dark)
        sweep('Bow bay side stay '+str(side),
              [(x+side*2.5,-5.73,10.97),(x+side*2.79,-4.23,9.2),
               (x+side*3.06,-2.31,8.78)],.185,iron,10)
    extrude_section('Bow transmission curved lower sill',
          [(x-2.55,-6.6),(x+2.55,-6.6),(x+2.55,-6.13),
           (x+1.63,-5.88),(x-.48,-5.79),(x-2.55,-5.96)],10.06,11.41,stone_dark)
    for side,wide in [(-1,5.8),(1,6.5)]:
        # Sloped springers run from the rim of the cavity into the terrace structure.
        outline=[(x+side*d,y) for d,y in [(2.28,-5.39),(3.29,-5.04),
                 (wide,-3.10),(wide+.15,-1.13),(3.44,-1.58),(1.42,-2.38),(2.23,-3.30)]]
        extrude_section('Bow retaining wall springer '+str(side),outline,10.23,10.79,stone_dark)
        sweep('Recessed bay structural belt '+str(side),[(x+side*2.44,-5.08,10.81),
              (x+side*3.15,-4.79,10.81),(x+side*(wide-.16),-3.13,10.81)],.096,iron)
    sweep('Bay lower cast saddle',[(x-2.56,-6.10,11.05),(x-2.02,-6.72,9.48),
          (x-1.05,-6.91,8.23),(x+.62,-6.91,8.23),(x+2.03,-6.67,9.50),(x+2.53,-6.10,11.05)],
          .176,iron,12)
    for side in (-1,1):
        elbow('Bay to pressure vessel pipe '+str(side),[(x+side*2.36,-6.32,10.29),
              (x+side*2.84,-6.78,9.09),(x+side*3.05,-6.79,7.52),(x+side*2.24,-6.92,6.94)],.192)


def tooth_outline(teeth):
    pitch = teeth * GEAR_MODULE / 2
    base_radius = pitch * math.cos(math.radians(20))
    root = pitch - GEAR_MODULE * 1.23
    outer = pitch + GEAR_MODULE
    half = math.pi / (2 * teeth) * .87

    def involute(r):
        t = math.sqrt(max(0, (r / base_radius) ** 2 - 1))
        return t - math.atan(t)

    def flank(r):
        return half + involute(pitch) - involute(r)

    first_radius = max(base_radius, root + .006)
    radii = [first_radius + (outer - first_radius) * j / 4 for j in range(5)]
    flank_points = [(r, flank(r)) for r in radii]
    base_angle = flank_points[0][1]
    points = [
        (root, -math.pi / teeth), (root, -base_angle-.016),
        *((r,-a) for r,a in flank_points),
        (outer,0),
        *reversed(flank_points),
        (root,base_angle+.016),
    ]
    return [(r, angle + i * math.tau / teeth) for i in range(teeth) for r, angle in points]


def meshing_clearance(a,b,theta,teeth_a,teeth_b,spacing):
    """Sample the complete tooth cycle. Both flanks must clear at the same ratio used in Three.js."""
    def cross(p,q,r):
        return (q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0])
    def segments(profile, pivot, phase, lo, hi):
        xy=[(pivot+r*math.cos(angle+phase),r*math.sin(angle+phase)) for r,angle in profile]
        result=[]
        for u,v in zip(xy,xy[1:]+xy[:1]):
            x0,x1=sorted((u[0],v[0]))
            if x1>=lo and x0<=hi:
                result.append((u,v,x0,x1,min(u[1],v[1]),max(u[1],v[1])))
        return result
    lo=spacing-max(r for r,_ in b)
    hi=max(r for r,_ in a)
    for i in range(90):
        phase=i/90*math.tau/teeth_a
        first=segments(a,0,phase,lo,hi)
        second=segments(b,spacing,math.pi-math.pi/teeth_b-phase*teeth_a/teeth_b,lo,hi)
        for p,q,x0,x1,y0,y1 in first:
            for u,v,bx0,bx1,by0,by1 in second:
                if x1<bx0 or x0>bx1 or y1<by0 or y0>by1:
                    continue
                if cross(p,q,u)*cross(p,q,v)<-1e-10 and cross(u,v,p)*cross(u,v,q)<-1e-10:
                    raise ValueError('Repeated gear tooth flank overlap at phase %.5f near angle %.3f' % (phase,theta))


def gear(name,pivot,teeth,phase,profile):
    x,y,z=pivot
    bore=GEAR_MODULE*teeth*.33
    thickness=.29 if teeth>=20 else .235
    points=[]
    for depth,bevel,inside in [
        (-thickness*.5,.048,False),(-thickness*.26,0,False),
        (thickness*.26,0,False),(thickness*.5,.048,False),
        (thickness*.5,0,True),(-thickness*.5,0,True),
    ]:
        for r,a in profile:
            r=bore if inside else r-bevel
            a+=phase
            points.append((x+r*math.cos(a),y+r*math.sin(a),z+depth))
    n=len(profile)
    faces=[]
    for j in range(6):
        a,b=j*n,((j+1)%6)*n
        faces.extend((a+i,a+(i+1)%n,b+(i+1)%n,b+i) for i in range(n))
    geometry(name+' machined involute tooth rim',points,faces,bronze)['art_motion']=name
    for i in range(6 if teeth>=20 else 5):
        a=math.tau*i/(6 if teeth>=20 else 5)+phase
        end=(x+(bore+.035)*math.cos(a),y+(bore+.035)*math.sin(a),z-.026)
        sweep(name+' relieved cast spoke',[(x,y,z-.025),end],.119 if teeth>=20 else .093,copper,10)['art_motion']=name
    for a,b,r,surface in [(-.25,.29,.29 if teeth>=20 else .217,iron),(.275,.35,.20 if teeth>=20 else .146,bronze)]:
        sweep(name+' bronze axle boss',[(x,y,z+a),(x,y,z+b)],r,surface,18)['art_motion']=name
    # Each driven rim spins around the center of a stationary bearing at the end of a truss.
    sweep(name+' fixed bearing axle',[(x,y,z-1.21),(x,y,z-.217)],.144,iron,16)
    sweep(name+' static collar',[(x,y,z-.77),(x,y,z-.43)],.325 if teeth>=20 else .242,bronze,20)
    for offset in (-1,1):
        sweep(name+' load-bearing bracket',[(x+offset*.85,y+2.55,z-1.73),
              (x+offset*.54,y+1.31,z-1.04),(x+offset*.16,y+.15,z-.85)],.131,iron,9)
    pivots[name]=pivot


with module('EXPOSED_DRIVE_TRAIN'):
    for label,center,theta,a,b in [
        ('BOW',BOW_GEAR_CENTER,.31,24,14),
        ('PORT',(-7.04,-4.98,9.83),math.pi-.27,20,12),
    ]:
        # The two pitch circles use a common module and slight backlash at working center distance.
        a_outline,b_outline=tooth_outline(a),tooth_outline(b)
        spacing=GEAR_MODULE*(a+b)/2+.042
        meshing_clearance(a_outline,b_outline,theta,a,b,spacing)
        x,y,z=center
        pinion=(x+spacing*math.cos(theta),y+spacing*math.sin(theta),z)
        gear('GEAR_'+label+'_MAIN',center,a,theta,a_outline)
        gear('GEAR_'+label+'_PINION',pinion,b,theta+math.pi-math.pi/b,b_outline)
        print('SPRING_GEAR_MESH',label,a,b,'m',GEAR_MODULE,'center_distance',round(spacing,3),'phase_samples',90)


def fan_sail(name,sign,root,ribs,camber,node):
    """Form a sail between several bowed cantilevers sharing the wing hub."""
    x,y,z=root
    directions=[Vector(rib) for rib in ribs]
    depth=11
    across=6
    cols=across*(len(ribs)-1)+1
    points=[]
    for j in range(depth):
        u=.071+.929*j/(depth-1)
        bow=math.sin(u*math.pi)
        for i in range(cols):
            bay=min(i//across,len(ribs)-2)
            v=i/across-bay
            scallop=math.sin(math.pi*v)
            ray=directions[bay].lerp(directions[bay+1],v)
            setback=1-.094*scallop*u*u
            a,b,c=ray*(u*setback)
            points.append((x+sign*(a+camber*.20*bow),
                           y+b+camber*bow,
                           z+c+.44*camber*bow+scallop*camber*.7*bow))
    skin=[(a,a+1,a+cols+1,a+cols) for a in range((depth-1)*cols) if a%cols!=cols-1]
    boundary=(list(range(cols)) + [j*cols-1 for j in range(2,depth+1)]
              + list(range(len(points)-2,len(points)-cols-1,-1))
              + [j*cols for j in range(depth-2,0,-1)])
    n=len(points)
    rim=[(a,a+n,b+n,b) for a,b in zip(boundary,boundary[1:]+boundary[:1])]
    reverse=[tuple(n+i for i in reversed(face)) for face in skin]
    sail=geometry(name+' scalloped curved canvas',points+[(a,b,c-.042) for a,b,c in points],
                  skin+reverse+rim,fabric)
    sail['art_motion']=node
    for poly in list(sail.data.polygons)[:len(skin)*2]:
        poly.use_smooth=True
    for i in range(0,cols,across):
        rib=points[i::cols]
        radius=.073 if i in (0,cols-1) else .056
        origin=(x+sign*.06,y+.012*(i/across-1),z-.03)
        sweep(name+' swept spar '+str(i//across),[origin,*rib],radius,bronze,9)['art_motion']=node
    sweep(name+' laced trailing seam',points[-cols:],.045,fabric_seam,8)['art_motion']=node
    for row in (3,6):
        section=points[row*cols:(row+1)*cols]
        sweep(name+' batten '+str(row),[(a,b,c-.075) for a,b,c in section],.034,cedar,8)['art_motion']=node


with module('OUTBOARD_WINGS', world_space=True):
    for sign,side,station in [(-1,'PORT',2.90),(1,'STARBOARD',-.85)]:
        x,y,z=hull_layout(sign*19.84,-1.97,station)
        root=(x,y,z)
        node='WING_'+side
        pivots[node]=root
        world_space_pivots.add(node)
        sweep(side+' wing root bearing',[(x-sign*2.67,y-.44,z),(x-sign*.18,y,z)],.33,iron,18)
        sweep(side+' inboard flange',[(x-sign*1.59,y-.26,z),(x-sign*1.43,y-.24,z)],.49,bronze,20)
        sweep(side+' outboard bearing housing',[(x,y,z-.44),(x,y,z+.44)],.47,bronze,24)
        sweep(side+' wing hinge pin',[(x,y,z-.69),(x,y,z+.62)],.177,iron,18)
        for j,offset in enumerate((-.32,.28)):
            sweep(side+' hinge load stay '+str(j),[(x-sign*2.50,y-1.67,z+offset),
                  (x-sign*1.13,y-.89,z+offset),(x-sign*.22,y-.34,z+offset)],.137,iron,10)
        sweep(side+' moving hub cap',[(x,y,z+.34),(x,y,z+.67)],.295,copper,18)['art_motion']=node
        sweep(side+' moving wing fork',[(x-sign*.28,y,z-.18),(x+sign*.16,y,z-.08),
              (x+sign*.73,y+.18,z+.05)],.185,iron,12)['art_motion']=node
        tip_lift=0 if sign>0 else -.74
        fan_sail(side+' upper fan wing',sign,(x+sign*.19,y+.13,z-.17),
                 [(8.82,6.03+tip_lift,-5.1),(7.41,3.08+tip_lift,-1.64),(5.81,1.37+tip_lift,2.06)],
                 1.24,node)
        fan_sail(side+' lower fan wing',sign,(x+sign*.14,y-.19,z+.14),
                 [(5.42,-1.43,3.30),(3.84,-3.16,2.87),(1.66,-4.61,.51)],-.60,node)
        fan_sail(side+' narrow counterfoil',sign,(x-sign*.09,y+.24,z+.08),
                 [(.61,3.29,1.66),(.21,2.68,2.21)],.22,node)


with module('HIGH_MILL_MEZZANINE'):
    x,y,z=-15.56,8.36,-6.76
    pivots['HIGH_WINDMILL']=(x,y,z)
    for sign in (-1,1):
        sweep('Windmill angled timber mast '+str(sign),[(x+sign*.88,5.49,z-.44),(x+sign*.20,y+.46,z-.28)],.147,cedar)
        sweep('Windmill diagonal brace '+str(sign),[(x+sign*.85,5.53,z-.37),(x-sign*.46,7.51,z-.38)],.086,iron)
    terrace('Windmill maintenance platform',x,z-.35,5.52,2.87,1.53)
    sweep('Windmill shaft',( (x,y,z-.47),(x,y,z+.16) ),.165,iron,16)
    sweep('Windmill rotating hub',[(x,y,z-.08),(x,y,z+.34)],.26,bronze,16)['art_motion']='HIGH_WINDMILL'
    for i in range(4):
        a=i*math.tau/4+.33
        def point(r,side,w=.24):
            return (x+r*math.cos(a)-side*math.sin(a),y+r*math.sin(a)+side*math.cos(a),z+w)
        profile=[point(.36,-.09),point(2.34,-.34),point(2.23,.43),point(.54,.21)]
        geometry('Windmill linen vane '+str(i),profile,[(0,1,2,3)],fabric)['art_motion']='HIGH_WINDMILL'
        sweep('Windmill leading sail spar '+str(i),profile[:2],.051,bronze)['art_motion']='HIGH_WINDMILL'


with module('CROWN_SIGNALS', export_meters=True):
    bunting = [ceramic, fabric, window, cream, tile_pink]
    line = [(4.13,17.05,-16.26),(4.96,16.05,-15.42),(5.57,14.94,-14.12),
            (6.01,13.95,-12.82),(6.72,12.15,-11.15),(7.22,10.81,-10.0)]
    sweep('Upper lookout signal line',line,.021,cedar,7)
    for i,(a,b) in enumerate(zip(line,line[1:])):
        a,b = Vector(a),Vector(b)
        start,end = a.lerp(b,.23),a.lerp(b,.76)
        outer = Vector((.70,-.11,.15))
        points = [tuple(p) for p in (start,end,end+outer*.73,(start+end)*.5+outer+Vector((0,.07,0)),start+outer*.82)]
        n = len(points)
        geometry('Tapered signal pennant '+str(i),points+[(x,y,z+.018) for x,y,z in points],
                 [tuple(range(n)),tuple(reversed(range(n,2*n))),
                  *((j,(j+1)%n,(j+1)%n+n,j+n) for j in range(n))],bunting[i])


planting = run_path(str(Path(__file__).with_name('castle_terrace_planting.py')), init_globals={
    name: globals()[name] for name in (
        'module', 'geometry', 'loft', 'block', 'drum', 'ring', 'material', 'sweep', 'hoop', 'girder',
        'anchor', 'hull_layout', 'COURT_PLANTERS', 'LEFT_TREE_POD', 'CROWN_TREE_POD', 'FLOWER_BED', 'FLOWER_BED_SIZE',
        'limestone', 'cedar', 'iron', 'bronze', 'stone_dark',
    )
})
crown = run_path(str(Path(__file__).with_name('castle_crown_furnace.py')), init_globals={
    name: globals()[name] for name in ('module', 'geometry', 'block', 'material', 'girder', 'sweep',
                                      'iron', 'bronze', 'limestone', 'loft', 'drum', 'ring', 'oxidized')
})
joinery = run_path(str(Path(__file__).with_name('castle_joinery.py')), init_globals={
    name: globals()[name] for name in ('module', 'geometry', 'block', 'material', 'girder', 'sweep',
                                      'iron', 'cedar', 'loft', 'CROWN_TREE_POD')
})
clay_shades = {**planting['shades'], **crown['shades'], **joinery['shades']}

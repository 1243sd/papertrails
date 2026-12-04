"""Massing study for the layered spring steam castle, in Three.js meter coordinates."""
import math
from contextlib import contextmanager

import bpy
from mathutils import Matrix, Vector


pivots = {}
cream = material('Blockout ivory walls', (.91,.82,.68))
stone_dark = material('Blockout dark foundation stone', (.57,.51,.43))
ceramic = material('Blockout aged terracotta', (.68,.34,.25))
tile_pink = material('Blockout rose terracotta', (.73,.42,.37))
cedar = material('Blockout timber frame', (.48,.31,.22))
bronze = material('Blockout riveted bronze', (.70,.51,.34), .52, .28)
copper = material('Blockout weathered copper', (.72,.40,.29), .51, .28)
oxidized = material('Blockout oxidized copper roof', (.34,.51,.45), .56, .28)
iron = material('Blockout dark cast iron', (.32,.34,.33), .61, .31)
fabric = material('Blockout cream sailcloth', (.95,.86,.71), .79)
window = material('Blockout workshop window', (.45,.64,.67), .31, 0, .08)
leaf = material('Blockout spring foliage', (.47,.59,.32))
cherry = [material('Blockout blossom '+str(i), c) for i,c in enumerate(
    [(.83,.48,.61),(.90,.58,.68),(.96,.70,.76)])]


def discard(*prefixes):
    for obj in list(model.objects):
        if any(obj.name.startswith(prefix) for prefix in prefixes):
            bpy.data.objects.remove(obj, do_unlink=True)


discard('Main palace','Recessed entrance','Gate stone silhouette','Gate side lancet','High keep',
        'Left gate tower','Right gate tower','West pavilion tower','West bridge turret','East rear turret',
        'Rear gallery turret','West connecting arcade','East connecting arcade','Floating hull',
        'Conservatory massing','Conservatory rib','Canopy placeholder','Cherry trunk',
        'Hull upper belt','port sail silhouette','starboard sail silhouette','Energy core massing','Core top frame',
        'Core lower frame','Engine pod','Engine bracket','Engine light')


@contextmanager
def module(name):
    before=set(model.objects)
    yield
    for obj in set(model.objects)-before:
        obj['art_module']=name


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
    drum(name+' masonry foot',x,z,r*1.27,[(1,y),(1,y+.21),(.86,y+.36)],stone_dark,22)
    ring_points=[(x+r*math.cos(i*math.tau/24),z+r*math.sin(i*math.tau/24)) for i in range(24)]
    # The bell is bored through its lip. A dark floor inside replaces a solid cap at the rim.
    loft(name+' open tapered copper flue',ring_points,
         [(1.01,y+.24),(.92,y+.78),(.85,top-.52),(1.13,top-.28),(1.13,top),
          (.75,top),(.75,top-.68)],copper,center=(x,z))
    for height,fac in [(y+.53,.99),((y+top)*.52,.91),(top-.32,1.15),(top-.046,1.16)]:
        hoop(name+' flange',x,height,z,r*fac,r*fac,.064,bronze,26)
    return (x,top+.12,z)


with module('CENTRAL_BOILER_HALL'):
    # Main house and shared dome are back from the landing lawn. The dome is wider than it is tall.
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
    drum('Wide circular dome bearing drum',0,-10.46,4.59,
         [(.93,8.29),(1,8.66),(1,10.47),(.964,10.61)],stone_dark,38)
    drum('Low broad oxidized copper dome',0,-10.46,4.76,
         [(1,10.50),(.975,11.26),(.91,12.22),(.81,13.10),(.62,14.06),(.37,14.79),(.07,15.08)],oxidized,40)
    for y,r in [(9.04,4.60),(10.50,4.73),(11.18,4.68)]:
        hoop('Dome bronze foundation ring',0,y,-10.46,r,r,.085,bronze,46)
    for i in range(10):
        a=i*math.tau/10
        nodes=[(r*math.cos(a),y,-10.46+r*math.sin(a)) for (y,r) in [
               (10.59,4.78),(11.27,4.66),(12.25,4.34),(13.12,3.87),(14.04,3.01),(14.80,1.79),(15.06,.43)]]
        sweep('Dome primary copper rib',nodes,.071,bronze)
    drum('Dome cap vent',0,-10.46,.49,[(1,15.08),(1,15.55),(.71,15.71)],bronze,20)
    for i,x in enumerate((-2.55,0,2.55)):
        z=-10.46+math.sqrt(4.37**2-x**2)
        sweep('Dome framed porthole '+str(i),[(x+.43*math.cos(j*math.tau/26),11.43+.43*math.sin(j*math.tau/26),z+.13)
              for j in range(26)],.077,bronze,8,True)
        sweep('Dome porthole pane '+str(i),[(x,11.43,z+.115),(x,11.43,z+.063)],.375,window,22)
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
    house('Port side workshop on stepped terrace',-18.81,8.49,.86,3.18,3.04,2.37,ceramic,.77,yaw=-19)
    sweep('Port outer stepped catwalk beam',[(-20.33,.90,5.76),(-19.84,1.06,7.02),(-19.65,1.08,9.14),
          (-17.12,.13,11.35),(-14.28,-.24,12.58)],.16,cedar,9)
    for x,y,z in [(-19.84,1.06,7.02),(-19.65,1.08,9.14),(-17.12,.13,11.35)]:
        sweep('Port catwalk knee',[(x,y,z),(x+.88,-.22,z-.24),(x+1.48,-1.69,z-.67)],
              .113,iron,8)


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


with module('STACKS_AND_PRESSURE_VENTS'):
    for i,(label,x,z,low,top,r) in enumerate([
        ('Central',-3.49,-10.85,9.32,17.03,.71),('West',-9.99,-7.54,4.72,15.35,.75),
        ('East',5.24,-11.02,9.06,17.94,.74),('Northwest',-1.87,-12.87,12.79,16.71,.50),
        ('South service',9.29,-10.1,5.89,10.27,.39),
    ]):
        location=flue(label+' tall stack',x,z,low,top,r)
        if i<3:
            anchor('STEAM_VENT_'+str(i),*location)


with module('EXPOSED_STEAM_GANTRIES'):
    for i,(x1,x2,z,top,pier) in enumerate([(-13.0,-5.25,-8.19,4.80,-8.64),(4.35,12.17,-8.34,4.57,9.10)]):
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


conservatory('Conservatory',13.9,-4.27,0,2.92,3.33,.76)
conservatory('Outboard glazed salon',17.37,4.62,2.30,3.18,2.31,.87)
terrace('Glazed salon harbor deck',17.37,4.62,2.26,6.42,4.81)
for z in (3.37,5.85):
    sweep('Outboard glass room timber knee',[(18.33,-2.48,z),(19.35,-.57,z),(19.77,2.16,z)],.172,cedar)
sweep('Covered link from greenhouse to salon',[(16.07,2.95,-2.52),(17.75,2.95,2.29)],.262,bronze,14)
discard('Conservatory foundation')


def tree(name,x,z,y,scale):
    def at(dx,dy,dz):
        return (x+dx*scale,y+dy*scale,z+dz*scale)
    sweep(name+' spreading trunk',[at(0,0,0),at(.08,.92,.02),at(.19,1.78,-.05),at(.03,2.64,0)],
          [.25*scale,.18*scale,.12*scale,.065*scale],cedar,10)
    for i,(dx,dy,dz,w) in enumerate([
        (-.96,2.84,.17,.77),(.95,3.02,.35,.85),(.1,3.53,-.58,.96),(.32,3.11,-.98,.74),
        (-.55,3.11,.86,.73),(.76,2.84,-.61,.69),(-.61,3.47,-.28,.69),(.03,3.78,.29,.72),
    ]):
        sweep(name+' crown branch '+str(i),[at(.10,1.55+i%3*.21,0),at(dx*.56,dy-.49,dz*.42),at(dx,dy-.11,dz)],.077*scale,cedar,7)
        xx,_,zz=at(dx,0,dz)
        drum(name+' irregular blossom mass '+str(i),xx,zz,w*scale,
             [(.40,y+(dy-.40)*scale),(.87,y+(dy-.24)*scale),(1,y+dy*scale),
              (.82,y+(dy+.32)*scale),(.39,y+(dy+.52)*scale)],cherry[i%3],12)


with module('TERRACE_PLANTING'):
    for i,(x,z,y,s) in enumerate([(-10.6,6.45,0,.86),(10.4,5.8,0,.80),(-9,-4.75,0,.94),(16.05,2.75,0,.68),
                                  (12.62,-8.70,3.90,1.21),(-17.89,-7.30,2.47,1.04)]):
        if y:
            terrace('Upper cherry lookout '+str(i),x,z,y,3.5,2.68)
            block('Upper cherry soil bed '+str(i),x,z,2.18,1.6,y-.01,y+.20,leaf)
        tree('Terraced cherry '+str(i),x,z,y,s)
        if i<4:
            anchor('BLOSSOM_CANOPY_'+str(i),x,y+3.84*s,z)


with module('UNDERCARRIAGE_STUDY'):
    # Taper the solid ring under the deck and hang the heavy volumes from its structural ribs.
    loft('Floating perimeter shallow structure',deck,
         [(.789,-2.47),(.886,-1.49),(.982,-.77),(1,-.17)],stone_dark)
    loft('Main keel spine',ring(0,1.21,13.83,8.25,24),
         [(.45,-7.06),(.68,-6.33),(.92,-4.87),(1,-3.05),(.94,-2.24)],iron,center=(0,1.21))
    for i,(x,z) in enumerate(deck):
        sweep('Rib from parapet to keel '+str(i),[(x*.981,-.69,z*.981),(x*.924,-1.21,z*.924),
              (x*.819,-3.82,z*.819),(x*.686,-5.36,z*.686),(x*.495,-6.22,z*.495)],.15,cedar,10)
    for i in range(len(deck)):
        x,z=deck[i]
        a,b=deck[(i+1)%len(deck)]
        for f in (.17,.52,.83):
            px,pz=x+(a-x)*f,z+(b-z)*f
            sweep('Deck overhang angle stay',[(px*1.003,-.31,pz*1.003),(px*.948,-1.34,pz*.948),
                  (px*.895,-2.41,pz*.895)],.105,bronze,8)
    for scale,y in [(.994,-.64),(.914,-1.38)]:
        sweep('Deck and join copper hoop',[(x*scale,y,z*scale) for x,z in deck],.097,bronze,8,True)

    # The copper main vessel projects below the stone shoulders. Side pressure vessels flank it.
    for i,(x,z,rx,rz,h,foot,surface) in enumerate([
        (0,4.19,4.55,4.15,-4.08,-10.76,copper),
        (-8.33,4.64,3.44,3.51,-3.90,-8.61,oxidized),
        (8.67,-2.36,3.26,3.81,-3.55,-8.19,copper),
        (-7.59,-5.71,3.15,3.79,-3.61,-7.52,stone_dark),
    ]):
        gap=h-foot
        outline=ring(x,z,rx,rz,28)
        loft('Hanging vessel shell '+str(i),outline,[(.27,foot),(.65,foot+gap*.10),(.88,foot+gap*.29),
           (1,foot+gap*.62),(.93,h-.22),(.82,h)],surface,center=(x,z))
        for r,y in [(1.014,foot+gap*.64),(.73,foot+gap*.159)]:
            hoop('Vessel collar '+str(i),x,y,z,rx*r,rz*r,.111,bronze,34)
        for j in range(6):
            a=math.tau*j/6
            coords=[(x+rx*r*math.cos(a),y,z+rz*r*math.sin(a)) for r,y in [
                (.60,h+.95),(.94,h-.25),(1.01,foot+gap*.64),(.92,foot+gap*.322),(.66,foot+gap*.127)
            ]]
            sweep('Vessel suspender '+str(i),coords,.103,iron,9)
    pivots['CORE_GIMBAL']=(0,-9.84,4.19)
    gimbal=hoop('Keel core outer rotating ring',0,-9.84,4.19,2.91,2.60,.13,bronze,42)
    gimbal['art_motion']='CORE_GIMBAL'
    drum('Core bottom glass plug',0,4.19,1.34,[(.10,-11.34),(.78,-10.98),(1,-10.43),(.74,-10.23)],blue,12)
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
    sweep(name+' laced trailing seam',points[-cols:],.032,cedar,8)['art_motion']=node
    for row in (3,6):
        section=points[row*cols:(row+1)*cols]
        sweep(name+' batten '+str(row),[(a,b,c-.075) for a,b,c in section],.034,cedar,8)['art_motion']=node


with module('OUTBOARD_WINGS'):
    for sign,side,station in [(-1,'PORT',2.90),(1,'STARBOARD',-.85)]:
        x,y,z=hull_layout(sign*19.84,-1.97,station)
        root=(x,y,z)
        node='WING_'+side
        pivots[node]=root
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

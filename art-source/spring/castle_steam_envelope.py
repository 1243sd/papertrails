"""Steam architecture pass. The machinery carries through the buildings and the floating deck."""
import math
from contextlib import contextmanager

import bpy
from mathutils import Vector


iron = material('Steam charcoal iron', (.28, .33, .35), .57, .40)
blue_iron = material('Steam blued iron', (.22, .35, .42), .47, .48)
patina = material('Steam weathered verdigris', (.33, .53, .51), .63, .22)
copper = material('Steam burnished copper', (.76, .42, .27), .48, .43)
brass = material('Steam gasket brass', (.91, .67, .41), .39, .42)
pale = material('Steam ceramic casing', (.94, .86, .73), .75)
enamel = material('Steam case porcelain inlay', (.97, .89, .75), .65)
window = material('Steam workshop blue glass', (.33, .63, .70), .29, 0, .10)
inset = material('Steam workshop dark glass', (.19, .36, .44), .38)
lamp = material('Steam amber lighting', (.96, .70, .32), .36, 0, .43)
red = material('Steam oxide-painted panels', (.55, .29, .24), .64, .23)
pivots = {}


def discard(prefixes):
    for obj in list(model.objects):
        if any(obj.name.startswith(prefix) for prefix in prefixes):
            bpy.data.objects.remove(obj, do_unlink=True)


discard(('Main palace', 'Recessed entrance', 'Gate stone silhouette', 'Gate side lancet', 'High keep',
         'Left gate tower', 'Right gate tower', 'West pavilion tower', 'West bridge turret',
         'East rear turret', 'Rear gallery turret', 'West connecting arcade', 'East connecting arcade'))


@contextmanager
def module(name):
    existing = set(model.objects)
    yield
    for obj in set(model.objects) - existing:
        obj['art_module'] = name


def sweep(name, points, radius, surface, sides=10, closed=False):
    line = [Vector(p) for p in points]
    vertices = []
    perpendicular = None
    for i, point in enumerate(line):
        before = line[i-1] if i or closed else line[i]
        after = line[(i+1) % len(line)] if closed or i < len(line)-1 else line[i]
        axis = (after-before).normalized()
        frame = perpendicular - axis * perpendicular.dot(axis) if perpendicular is not None else Vector((0,0,0))
        if frame.length_squared < .001:
            ref = Vector((0,1,0)) if abs(axis.y) < .9 else Vector((0,0,1))
            frame = axis.cross(ref)
        perpendicular = frame.normalized()
        up = axis.cross(perpendicular)
        r = radius if isinstance(radius, (int,float)) else radius[i]
        vertices.extend(tuple(point+r*(perpendicular*math.cos(j*math.tau/sides)+up*math.sin(j*math.tau/sides))) for j in range(sides))
    faces = []
    for i in range(len(line) if closed else len(line)-1):
        k,j = i*sides, ((i+1)%len(line))*sides
        faces.extend((k+n,k+(n+1)%sides,j+(n+1)%sides,j+n) for n in range(sides))
    if not closed:
        faces.extend((tuple(reversed(range(sides))),tuple(range(len(vertices)-sides,len(vertices)))))
    return geometry(name,vertices,faces,surface)


def bend(points, fraction=.23):
    nodes=[Vector(p) for p in points]
    output=[tuple(nodes[0])]
    for a,b,c in zip(nodes,nodes[1:],nodes[2:]):
        lo,hi=b.lerp(a,fraction),b.lerp(c,fraction)
        output.extend(tuple(lo*(1-t)**2+b*(2*t*(1-t))+hi*t*t) for t in (0,.2,.4,.6,.8,1))
    return output+[tuple(nodes[-1])]


def pipe(name, points, radius, surface=copper):
    return sweep(name,bend(points),radius,surface,12)


def axial(name, start, end, r, surface, sides=20):
    return sweep(name, [start,end], r, surface, sides)


def hollow_ring(name, center, inner, outer, depth, surface, plane='xz', n=32):
    x,y,z=center
    def vertex(r,a,t):
        u,v=math.cos(a)*r,math.sin(a)*r
        return (x+u,y+t,z+v) if plane=='xz' else (x+u,y+v,z+t)
    rows=[(inner,-depth/2),(outer,-depth/2),(outer,depth/2),(inner,depth/2)]
    points=[vertex(r,math.tau*i/n,t) for r,t in rows for i in range(n)]
    faces=[]
    for j in range(4):
        a,b=j*n,((j+1)%4)*n
        faces.extend((a+i,a+(i+1)%n,b+(i+1)%n,b+i) for i in range(n))
    return geometry(name,points,faces,surface)


def cut_shell(name, profile, z, depth, surface):
    n=len(profile)
    v=[(x,y,w) for w in (z-depth,z) for x,y in profile]
    f=[tuple(reversed(range(n))),tuple(range(n,2*n))]
    f.extend((i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n))
    return geometry(name,v,f,surface)


def transom(name, x, z, low, width, height, front=True):
    d=1 if front else -1
    block(name+' inset iron frame',x,z,width,.18,low,low+height,iron)
    block(name+' glass skin',x,z+.104*d,width-.13,.032,low+.061,low+height-.061,window)
    for i in (-1,0,1):
        block(name+' upright '+str(i),x+i*width*.246,z+.130*d,.037,.032,low+.09,low+height-.085,brass)
    block(name+' cross brace',x,z+.136*d,width-.14,.031,low+height*.53,low+height*.53+.048,brass)


def recessed_gate():
    # A pressure-door housing built into the face of the boiler hall.
    z=-7.02
    w,h=2.12,5.05
    profile=[(-w,.46),(w,.46),(w,3.67),(1.71,4.36),(.98,h),(0,h+.25),(-.98,h),(-1.71,4.36),(-w,3.67)]
    cut_shell('Ceramic pressure-gate jamb',profile,z,1.59,pale)
    door=[(a*.85,.50+(b-.46)*.92) for a,b in profile]
    cut_shell('Recessed pressure gate',door,z+.048,.040,blue_iron)
    perimeter=[(a,b,z+.10) for a,b in door]
    sweep('Pressure gate brass seal',perimeter,.051,brass,9,True)
    for s in (-1,1):
        outline=[(s*.22,.78),(s*1.53,.78),(s*1.53,3.49),(s*1.12,4.11),(s*.22,4.37)]
        cut_shell('Gate enamel panel '+str(s),outline,z+.078,.021,patina)
        for y in (1.19,3.16):
            axial('Pressure gate hinge '+str(s)+str(y),(s*1.50,y,z+.125),(s*1.76,y,z+.125),.061,brass,12)
    axial('Gate longitudinal seam',(0,.57,z+.091),(0,4.63,z+.091),.039,brass,10)
    hollow_ring('Gate handwheel',(0,2.18,z+.197),.39,.47,.069,brass,'xy')
    for i in range(5):
        a=i*math.tau/5
        axial('Gate handwheel spoke '+str(i),(0,2.18,z+.187),(.405*math.cos(a),2.18+.405*math.sin(a),z+.187),.032,brass,8)
    axial('Gate handwheel stem',(0,2.18,z+.088),(0,2.18,z+.225),.089,iron,16)


def stack(name,x,z,base_y,top,r):
    drum(name+' pedestal',x,z,r*1.45,[(1,base_y),(.94,base_y+.25),(.72,base_y+.51)],iron,24)
    a=(base_y+.43,top-.604)
    drum(name+' tapered neck',x,z,r,[(1.12,a[0]),(.90,a[0]+.83),(.86,a[1]-.47),(1.12,a[1])],red,26)
    for i,y in enumerate((a[0]+.16,a[0]+.70,a[1]-.41)):
        hollow_ring(name+' clamp '+str(i),(x,y,z),r*.82,r*(1.11 if i else 1.16),.118,brass,n=26)
    drum(name+' soot well',x,z,r*.79,[(1,top-.74),(1,top-.58)],iron,26)
    hollow_ring(name+' open exhaust bell',(x,top-.32,z),r*.79,r*1.17,.62,blue_iron,n=30)
    hollow_ring(name+' polished exhaust lip',(x,top+.015,z),r*.78,r*1.25,.11,brass,n=30)
    for i in range(6):
        angle=i*math.tau/6
        xx,zz=x+math.cos(angle)*r*1.12,z+math.sin(angle)*r*1.12
        axial(name+' heatshield rivet '+str(i),(xx,top-.575,zz),(xx,top-.536,zz),.047,copper,8)
    return (x,top+.13,z)


with module('CENTRAL_BOILER_HALL'):
    # No broad stone keep: the hall wraps a riveted vertical pressure vessel.
    block('Central turbine hall cast plinth',0,-10.76,12.72,4.46,-.02,1.09,iron)
    block('Central turbine hall ceramic base',0,-10.83,12.32,4.53,.99,6.72,pale)
    block('Hall continuous bronze cornice',0,-10.83,12.48,4.56,6.63,6.92,brass)
    drum('Central pressure vessel foot',0,-10.20,3.36,[(1,5.36),(1.008,5.83),(.92,6.47)],blue_iron,34)
    drum('Central pressure vessel copper shell',0,-10.20,3.06,
         [(1,6.31),(1,6.89),(1,12.97),(.97,13.51),(.76,14.18),(.36,14.67)],copper,40)
    drum('Central pressure crown verdigris dome',0,-10.20,2.32,
         [(1,14.087),(.94,14.58),(.78,15.19),(.55,15.72),(.23,16.11)],patina,40)
    for y,r,w in [(6.64,3.18,.22),(8.27,3.13,.23),(10.85,3.14,.22),(13.07,3.14,.20),
                  (14.32,2.30,.17),(15.72,1.28,.125)]:
        hollow_ring('Central pressure shell bolted belt %.2f' % y,(0,y,-10.2),r-.19,r,w,brass,n=42)
        for i in range(12):
            a=i*math.tau/12
            xx,zz=(r-.034)*math.cos(a),-10.2+(r-.034)*math.sin(a)
            axial('Pressure belt rivet', (xx,y+w*.45,zz),(xx,y+w*.5+.055,zz),.048,iron,8)
    for i in range(8):
        a=i*math.tau/8
        rim=[(r*math.cos(a),y,-10.2+r*math.sin(a)) for y,r in [(13.37,3.03),(14.1,2.32),(14.55,2.20),
                       (15.19,1.83),(15.73,1.27),(16.09,.55)]]
        sweep('Pressure dome structural rib '+str(i),rim,.070,brass,9)
    recess_z=-7.06
    for y,r in [(9.42,1.14),(12.03,.89)]:
        axial('Gauge cast casing', (0,y,recess_z-.20),(0,y,recess_z+.111),r,iron,30)
        axial('Gauge porcelain dial',(0,y,recess_z+.12),(0,y,recess_z+.155),r*.83,enamel,32)
        hollow_ring('Gauge retaining bronze seal',(0,y,recess_z+.181),r*.79,r*.94,.119,brass,'xy')
        for j in range(11):
            a=j*.23+math.pi*.22
            axial('Stamped pressure graduation',(r*.71*math.cos(a),y+r*.71*math.sin(a),recess_z+.171),
                  (r*.61*math.cos(a),y+r*.61*math.sin(a),recess_z+.171),.025,iron,7)
        axial('Pressure needle',(r*.18,y-r*.28,recess_z+.218),
              (-r*.40,y+r*.48,recess_z+.218),.031,red,8)
    recessed_gate()
    for s in (-1,1):
        x=s*3.35
        for z,front in [(-8.52,True),(-13.13,False)]:
            for i in range(1 if not front and s==1 else 2):
                transom('Boiler hall workshop window '+str(s)+str(z)+str(i),x+s*i*1.29,z,2.07+i*.34,1.10,2.34,front)
        block('Hall ceramic jamb '+str(s),s*2.62,-8.24,.30,.79,.34,6.64,pale)
        pipe('Copper riser from pressure hall '+str(s),
             [(s*3.18,2.28,-7.62),(s*3.18,4.20,-7.48),(s*3.75,6.3,-7.48),
              (s*3.87,8.46,-7.50),(s*2.77,8.46,-7.88)],.22)
        for y,offset in [(2.57,3.18),(3.95,3.18),(6.14,3.70),(8.31,3.86)]:
            xx=s*offset
            hollow_ring('Copper riser union '+str(s)+str(y),(xx,y,-7.48),.197,.31,.13,brass,n=20)
        pipe('Pressure bypass return '+str(s),[(s*2.74,10.67,-9.0),(s*4.43,10.67,-9.0),(s*4.75,9.47,-8.36),
             (s*4.75,7.62,-8.36),(s*5.38,6.34,-8.36)],.176,patina)

    block('Aft manifold faceplate',0,-13.25,2.25,.48,2.54,5.28,blue_iron)
    hollow_ring('Aft pressure chest port',(0,4.0,-13.57),.59,.83,.15,brass,'xy',30)
    axial('Aft pressure chest cap',(0,4.0,-13.47),(0,4.0,-13.63),.59,patina,26)
    for s in (-1,1):
        pipe('Aft condensation return '+str(s),[(s*.79,4.,-13.53),(s*2.01,4.,-13.53),
             (s*2.35,5.24,-13.53),(s*2.35,6.99,-13.53),(s*3.11,7.45,-12.76),
             (s*3.95,7.45,-11.30)],.20,patina)
        pipe('Aft pressure-carriage feed '+str(s),[(s*.54,3.45,-13.56),(s*.54,1.82,-13.56),
             (s*1.19,.97,-13.52),(s*1.19,-.47,-13.46)],.16,copper)
        for y in (1.46,2.72):
            xx=s*(1.04 if y<2 else .54)
            hollow_ring('Aft pressure union',(xx,y,-13.53),.147,.238,.115,brass,n=22)


with module('STACKS_AND_PRESSURE_VENTS'):
    for name,x,z,y0,top,r in [
        ('Central stack',0,-10.2,15.96,18.50,.60),
        ('West primary stack',-4.78,-11.26,6.90,14.70,.79),
        ('West secondary stack',-6.61,-11.31,5.16,11.64,.55),
        ('East pressure stack',4.83,-11.2,6.84,13.95,.75),
        ('East recovery stack',6.45,-11.6,5.66,11.33,.54),
    ]:
        pos=stack(name,x,z,y0,top,r)
        if 'secondary' not in name and 'recovery' not in name:
            anchor('STEAM_VENT_'+str(len([o for o in bpy.data.objects if o.name.startswith('STEAM_VENT_')])),*pos)


with module('WEST_AUXILIARY_BOILERS'):
    block('West machine shop gunmetal sill',-13.21,-6.88,6.15,5.12,-.015,.63,iron)
    block('West machine shop ivory shell',-13.21,-6.93,5.95,4.88,.57,4.65,pale)
    cut_shell('West barrel roof cross section',
              [(-16.32,4.66),(-16.19,5.36),(-15.37,6.18),(-14.29,6.46),(-12.26,6.46),
               (-11.11,6.03),(-10.22,5.29),(-10.11,4.64)],-4.49,4.93,patina)
    for z in (-4.45,-6.04,-7.68,-9.37):
        roofline=[(-16.37,4.69,z),(-16.23,5.38,z),(-15.40,6.20,z),(-14.29,6.49,z),
                  (-12.26,6.49,z),(-11.10,6.06,z),(-10.20,5.32,z),(-10.09,4.66,z)]
        sweep('West machine shop roof strap',roofline,.056,brass)
    for i in range(4):
        transom('West machine shop square pane '+str(i),-15.46+i*1.48,-4.437,1.29,1.19,2.64)
    for x,r,h in [(-14.62,1.0,9.75),(-11.64,.76,8.76)]:
        drum('Auxiliary pressurized cylinder',x,-7.16,r,[(1.03,5.50),(1,6.14),(1,h-.84),(.82,h-.21),(.44,h)],copper,26)
        for y in [6.19,h-1.18]:
            hollow_ring('Auxiliary vessel collar',(x,y,-7.16),r*.95,r*1.1,.15,brass)
        pipe('Branch pipe from west cylinder',[(x,6.95,-6.12),(x,6.8,-5.18),(x+.31,5.39,-5.06),
             (x+.31,4.63,-4.57)],.174,copper)
    stack('West shop low flue',-14.8,-8.71,5.88,10.57,.40)


with module('EAST_CONDENSER_HOUSE'):
    block('East condenser frame',7.19,-11.05,5.38,4.33,-.01,.62,iron)
    block('East compressor house',7.18,-11.05,5.29,4.22,.57,4.75,pale)
    cut_shell('Condenser upper stepped iron roof',[(4.48,4.76),(4.88,5.59),(5.55,5.59),(6.08,6.26),
              (8.96,6.26),(9.78,5.45),(9.94,4.74)],-8.92,4.26,blue_iron)
    for y,w in [(3.79,5.37),(4.73,5.44)]:
        block('Condenser bronze trim',7.19,-11.05,w,4.37,y,y+.071,brass)
    for i in range(3):
        transom('Condenser daylight window '+str(i),5.53+i*1.6,-8.9,1.25,1.3,2.19)
        transom('Condenser rear window '+str(i),5.51+i*1.6,-13.24,1.18,1.26,2.1,False)
    for x in [6.1,8.38]:
        drum('Condenser recovery drum',x,-11.12,.72,[(1.00,5.73),(1.02,6.01),(.94,8.42),(.68,8.83)],patina,24)
        hollow_ring('Condenser drum flange',(x,8.24,-11.12),.66,.80,.147,brass,n=24)
        pipe('Branch from condenser roof',[(x,8.40,-11.12),(x,8.4,-9.78),(x-.29,7.59,-9.39),
             (x-.29,6.18,-9.39)],.139,copper)


with module('EXPOSED_STEAM_GANTRIES'):
    for label,x1,x2,z,top,n in [
        ('West',-12.15,-4.64,-8.19,5.14,4),('East',4.31,12.24,-8.34,4.82,4),
    ]:
        mid=(x1+x2)/2
        block(label+' catwalk beam',mid,z,x2-x1,1.05,top-.31,top+.03,iron)
        for offset in (-.56,.56):
            axial(label+' catwalk main rod',(x1,top-.43,z+offset),(x2,top-.43,z+offset),.108,brass,12)
            axial(label+' catwalk handrail',(x1,top+.69,z+offset),(x2,top+.69,z+offset),.042,brass,10)
        for i in range(n+1):
            x=x1+(x2-x1)*i/n
            for offset in (-.47,.47):
                axial(label+' handrail upright',(x,top+.035,z+offset),(x,top+.691,z+offset),.043,iron,9)
        for i in range(n):
            x=x1+(x2-x1)*i/n
            next_x=x1+(x2-x1)*(i+1)/n
            for off in (-.472,.472):
                axial(label+' underframe truss',(x,top-.39,z+off),(next_x,top-1.73,z+off),.105,blue_iron,8)
                axial(label+' underframe counterbrace',(x,top-1.72,z+off),(next_x,top-.39,z+off),.071,copper,8)
            if i in (1,2):
                block(label+' power corridor panel '+str(i),(x+next_x)/2,z,next_x-x-.10,.23,top+.014,top+.51,window)
        for i,x in enumerate([-8.64] if label=='West' else [9.1]):
            block(label+' primary arch support',x,z,.53,.91,-.02,top-.35,blue_iron)
            block(label+' primary arch foot',x,z,.60,.98,.018,.17,brass)
        pipe(label+' overhead copper feed',[(x1,top+.22,z-.27),(x1,top+1.08,z-.27),
             (x2,top+1.08,z-.27),(x2,top+.22,z-.27)],.14,copper)
        for i in range(n):
            xx=x1+(x2-x1)*(i+.5)/n
            axial(label+' feed mount',(xx,top+.22,z-.27),(xx,top+1.08,z-.27),.087,patina)
        for i,x in enumerate([x1+.42,x2-.51]):
            axial(label+' service lantern '+str(i),(x,top-.48,z+.61),(x,top-.21,z+.61),.091,lamp,10)


with module('UNDERCARRIAGE_STUDY'):
    for scale,y,r in [(1.012,-.84,.105),(.942,-2.40,.10),(.812,-4.42,.093)]:
        route=[(x*scale,y,z*scale) for x,z in deck]
        sweep('Airframe continuous band %.2f' % y,route,r,brass,9,True)
    for i,(x,z) in enumerate(deck):
        sweep('Load path rib '+str(i),[(x*1.010,-.81,z*1.010),(x*.955,-2.20,z*.955),
              (x*.857,-3.81,z*.857),(x*.688,-5.55,z*.688),(x*.524,-6.53,z*.524)],.15,iron)
    for s in (-1,1):
        x=s*7.05
        start = [(-10.42,5.14,-8.95),(x,5.14,-9.85)] if s<0 else [(x,6.04,-9.85)]
        pipe('Pressure feed to undercarriage '+str(s),[*start,(x,-2.39,-9.85),(x,-3.35,-7.89),
             (s*10.5,-3.92,-6.6),(s*11.4,-5.11,-6.5)],.25,copper)
        pipe('Lower return line '+str(s),[(s*11.4,-5.09,-5.6),(s*9.51,-4.72,-4.3),
             (s*5.41,-4.83,-.64),(s*3.33,-5.86,2.25)],.207,patina)
        for y in [-.95,-1.48,-2.01]:
            hollow_ring('Visible feed flange',(x,y,-9.85),.235,.341,.117,brass,n=24)
    # Open suspension collar. The original blue core remains a massing reference.
    pivots['CORE_GIMBAL']=(0,-8.36,2.25)
    hollow_ring('Bearing cage outer copper track',(0,-8.36,2.25),2.93,3.35,.12,brass,n=44)['art_motion']='CORE_GIMBAL'
    for i in range(6):
        a=i*math.tau/6
        route=[(r*math.cos(a),y,2.25+r*math.sin(a)) for y,r in [(-5.92,3.63),(-7.04,3.40),(-8.18,3.20),(-9.65,2.23)]]
        sweep('Core overhead suspension strut '+str(i),route,.112,blue_iron)


for side,sign in [('port',-1),('starboard',1)]:
    pivot='ROTOR_'+side.upper()
    pivots[pivot]=(sign*20.32,-2.3,.06)
    for obj in model.objects:
        if obj.name.startswith(side+' propeller blade') or obj.name == side+' propeller hub':
            obj['art_module']='UNDERCARRIAGE_STUDY'
            obj['art_motion']=pivot

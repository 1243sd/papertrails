"""Four individually shaped cherries, authored in final GLB metres."""

from math import cos, sin, tau
from random import Random

from mathutils import Vector


def lobe(name, center, scale, surface, rng):
    """Irregular closed foliage volume with staggered vertices between courses."""
    sides = 10
    phase = rng.uniform(0, tau)
    rings = ((-.86,.25),(-.60,.72),(-.19,.94),(.24,1),(.61,.74),(.90,.32))
    points = []
    for row,(height,radius) in enumerate(rings):
        for i in range(sides):
            azimuth = tau*(i + .44*(row%2))/sides + phase
            scallop = radius*rng.uniform(.88,1.12)
            point = (scallop*cos(azimuth)+.11*height,
                     height+rng.uniform(-.082,.081),scallop*sin(azimuth)-.09*height)
            points.append(tuple(c+v*s for c,v,s in zip(center,point,scale)))
    faces = [tuple(reversed(range(sides)))]
    for row in range(len(rings)-1):
        lower,upper = row*sides,(row+1)*sides
        for i in range(sides):
            j = (i+1)%sides
            if row%2:
                faces.extend(((lower+i,lower+j,upper+j),(lower+i,upper+j,upper+i)))
            else:
                faces.extend(((lower+i,lower+j,upper+i),(lower+j,upper+j,upper+i)))
    faces.append(tuple(range(len(points)-sides,len(points))))
    geometry(name,points,faces,surface)


def flowering_bough(name, tip, crown, size, count, rng):
    """Support an irregular cluster with smaller flower-bearing twigs."""
    lobe(name+' inner crown',crown,tuple(s*.74 for s in size),blossoms[1],rng)
    phase = rng.uniform(0,tau)
    for i in range(count):
        angle = phase + i*2.39996 + rng.uniform(-.24,.24)
        rail = rng.uniform(.43,.75)
        offset = Vector((size[0]*rail*cos(angle),
                         size[1]*rng.uniform(-.56,.65),size[2]*rail*sin(angle)))
        center = crown+offset
        scale = tuple(s*rng.uniform(.32,.54) for s in size)
        low = center-Vector((0,scale[1]*.64,0))
        elbow = tip.lerp(low,.48)-Vector((0,.067,0))
        sweep(name+' fine branch',[tip,elbow,low],[.042,.027,.013],cedar,6)
        lobe(name+' flowering lobe',center,scale,blossoms[i%3],rng)


def tree(name, origin, trunk, roots, limbs, seed, petal_limb, *, crown_shift=(0,0)):
    root = Vector(origin)

    def at(point):
        x,y,z = point
        lean = min(1,max(0,(y-.40)/3.25))
        return root+Vector((x+crown_shift[0]*lean,y,z+crown_shift[1]*lean))

    nodes = [at(point[:3]) for point in trunk]
    sweep(name+' trunk',nodes,[point[3] for point in trunk],cedar,12)
    for i,(dx,dz,radius) in enumerate(roots):
        sweep(name+f' root {i+1}',[root+Vector((-.02,.18,.015)),
              root+Vector((dx*.56,.058,dz*.55)),root+Vector((dx,-.032,dz))],
              [radius,radius*.64,radius*.29],cedar,8)

    rng = Random(seed)
    petal_source = limbs[petal_limb][3]
    for i,(fork,elbow,tip,center,size,radius,lobes) in enumerate(limbs):
        tag = name+f' bough {i+1}'
        tip,crown = at(tip),at(center)
        bent_elbow = at(elbow)
        shoulder = nodes[fork].lerp(bent_elbow,.35)+Vector((0,-.09,0))
        sweep(tag,[nodes[fork],shoulder,bent_elbow,tip],[radius,radius*.82,radius*.62,.04],cedar,9)
        flowering_bough(tag,tip,crown,size,lobes,rng)
    return at(petal_source)


with module('TERRACE_TREES', export_meters=True):
    upper = tree('Upper starboard cherry',(main_x,4.21,main_z),
        [(0,-.052,0,.29),(.13,.60,.04,.24),(.41,1.38,.24,.19),(.31,2.19,.57,.15),
         (.53,3.02,.81,.108),(.98,3.79,1.11,.075),(.88,4.47,1.18,.045),(.93,5.24,1.02,.026)],
        [(.61,.18,.15),(-.30,.54,.13),(-.55,-.24,.16),(.18,-.46,.10)],
        [(2,(.90,2.15,-.34),(1.41,3.11,-.78),(1.49,3.56,-.79),(.81,.62,.63),.137,5),
         (3,(.39,2.78,1.38),(-.17,3.35,1.86),(-.22,3.77,1.96),(.78,.62,.75),.124,6),
         (4,(1.21,3.43,.82),(1.83,4.10,.56),(1.88,4.44,.85),(.82,.69,.78),.100,5),
         (5,(.65,4.18,1.47),(.18,4.71,1.50),(.15,4.99,1.55),(.64,.66,.78),.083,5),
         (6,(1.04,4.83,.93),(1.14,5.19,.78),(1.06,5.55,.84),(.70,.80,.66),.071,6)],
        2201,4)

    midship = tree('Midship port cherry',(mid_x,mid_y+.30,mid_z),
        [(0,-.052,0,.255),(-.07,.63,.12,.206),(-.20,1.21,.22,.176),
         (-.39,2.25,.38,.13),(-1.49,2.72,.53,.095),(-2.20,3.01,.48,.040)],
        [(.47,.19,.11),(.25,-.51,.103),(-.52,-.28,.15),(-.24,.56,.125)],
        [(3,(-1.50,2.60,-.10),(-2.30,3.23,-.43),(-2.39,3.44,-.44),(1.22,.50,.87),.12,7),
         (4,(-2.21,2.95,.80),(-3.05,3.07,.99),(-3.16,3.28,1.09),(1.18,.50,.81),.106,6),
         (3,(-.88,2.60,.96),(-1.37,3.09,1.52),(-1.37,3.31,1.62),(1.02,.54,.79),.099,5),
         (2,(-.45,1.89,-.29),(-.57,2.72,-.45),(-.58,2.91,-.48),(.69,.46,.77),.11,4)],
        1571,0)

    bow = tree('Low port cottage cherry',(-7.00,.07,16.60),
        [(0,-.04,0,.146),(.035,.49,.015,.118),(.20,.95,.11,.085),(.22,1.52,.26,.06),
         (.03,2.18,.34,.023)],
        [(-.27,.18,.064),(.16,-.29,.064),(.27,.22,.047)],
        [(1,(-.15,.80,.32),(-.50,1.41,.62),(-.53,1.61,.70),(.44,.35,.38),.081,3),
         (2,(.49,1.27,.04),(.73,1.65,.03),(.80,1.83,.05),(.52,.42,.38),.064,4),
         (3,(.03,1.77,.38),(-.09,2.12,.52),(-.13,2.40,.52),(.44,.53,.43),.054,4),
         (3,(.41,1.72,.66),(.48,1.98,.91),(.48,2.17,.98),(.35,.34,.46),.054,3)],
        3308,2)

    crown = tree('Large crown wall cherry',(crown_x,crown_y+.30,crown_z),
        [(0,-.05,0,.39),(.06,.56,.08,.33),(.09,1.13,.25,.28),(-.13,1.92,.52,.23),
         (-.69,2.77,.66,.174),(-.47,3.61,.78,.123),(-.89,4.33,.97,.079),(-.77,5.09,1.05,.035)],
        [(-.68,-.13,.198),(-.29,.57,.186),(.40,.55,.17),(.57,-.22,.155),(.14,-.52,.113)],
        [(2,(-.47,1.96,.91),(-2.29,3.02,1.29),(-2.60,3.47,1.58),(1.26,.69,.83),.190,7),
         (3,(.22,2.50,.66),(1.38,3.28,.37),(1.70,3.62,.50),(1.32,.80,1.02),.166,7),
         (4,(-1.05,3.42,1.47),(-1.65,4.04,1.96),(-1.76,4.51,2.10),(1.30,1.04,1.01),.142,7),
         (4,(-.45,3.36,-.04),(-.22,4.14,-.62),(-.27,4.57,-.53),(1.18,.94,.87),.129,6),
         (5,(.25,3.94,1.27),(.89,4.60,1.43),(.97,4.93,1.58),(1.22,1.03,1.02),.112,7),
         (6,(-1.52,4.75,.86),(-1.94,5.28,.65),(-2.19,5.68,.90),(1.35,.97,1.03),.102,7),
         (6,(-.63,4.80,1.16),(-.55,5.49,1.35),(-.42,5.83,1.43),(1.17,1.05,.94),.090,6)],
        4096,5,crown_shift=(-.48,-.31))

for i,position in enumerate((upper,midship,bow,crown)):
    anchor(f'BLOSSOM_CANOPY_{i}',*position)['art_export_meters'] = True

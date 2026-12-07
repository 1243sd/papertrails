"""Potted plants and wild growth on the castle exterior, in GLB metres."""

from math import cos, sin, tau
from random import Random

from mathutils import Vector


up = Vector((0,1,0))


def blade(parts, root, tip, width, surface, facing=up):
    """A pointed leaf folded along its midrib, with a closed back."""
    direction = (tip-root).normalized()
    side = direction.cross(facing)
    if side.length_squared < .02:
        side = direction.cross(Vector((1,0,0)))
    side.normalize()
    normal = side.cross(direction)
    middle = root.lerp(tip,.48)
    points,faces = parts.setdefault(surface,([],[]))
    start = len(points)
    points.extend(tuple(p) for p in (root,middle+side*width,tip,middle-side*width,
                  middle+normal*width*.22,middle-normal*width*.16))
    faces.extend(tuple(start+i for i in face) for face in [(0,1,4),(1,2,4),(2,3,4),(3,0,4),
                 (1,0,5),(2,1,5),(3,2,5),(0,3,5)])


def flush(name, parts):
    for surface,(points,faces) in parts.items():
        geometry(name+' '+surface.name,points,faces,surface)


def flower(parts, center, radius, seed):
    for i in range(5):
        angle = i*tau/5+seed
        tip = center+Vector((cos(angle)*radius,radius*.14,sin(angle)*radius))
        blade(parts,center,tip,radius*.32,blossoms[(i+seed)%3])


def weeds(name, origin, spread, tallest, seed, bloom_count=0, *, slope=(0,0)):
    """Short, uneven grass with occasional flowers in a joint or a pot."""
    rng,parts = Random(seed),{}
    base = Vector(origin)

    def root_on_surface(dx,dz,lift=0):
        return base+Vector((dx,dx*slope[0]+dz*slope[1]+lift,dz))

    for i in range(20):
        a = rng.uniform(0,tau)
        root = root_on_surface(rng.uniform(-spread,spread),rng.uniform(-spread*.57,spread*.57),.002)
        reach = rng.uniform(.09,.38)*tallest
        tip = root+Vector((reach*cos(a),rng.uniform(.28,1)*tallest,reach*sin(a)))
        blade(parts,root,tip,rng.uniform(.013,.035),foliage[i%3])
        if i%3 == 0:
            bud = root.lerp(tip,.28)
            leaf = bud+Vector((cos(a)*tallest*.57,tallest*.21,sin(a)*tallest*.57))
            blade(parts,bud,leaf,tallest*.12,foliage[(i+1)%3])
    for i in range(bloom_count):
        root = root_on_surface(rng.uniform(-spread*.7,spread*.7),rng.uniform(-spread*.43,spread*.43))
        elbow = root+Vector((rng.uniform(-.047,.047),tallest*.46,.02))
        top = elbow+Vector((rng.uniform(-.085,.085),tallest*rng.uniform(.49,.91),.016))
        sweep(name+' wildflower stem',[root,elbow,top],.013,foliage[0],6)
        flower(parts,top,rng.uniform(.069,.112),i+seed)
    flush(name,parts)


def pot(name, origin, radius, height, seed):
    x,y,z = origin
    # The inner return leaves a real lip above the soil.
    drum(name+' worn pot',x,z,radius,[(.68,y-.012),(.78,y+.056),(.95,y+height*.73),
         (1.05,y+height*.86),(1.04,y+height),(.83,y+height),(.79,y+height-.092)],limestone if seed%3 else cedar,12)
    drum(name+' pot soil',x,z,radius*.80,[(1,y+height-.108),(1,y+height-.044)],soil,11)
    weeds(name,(x,y+height-.043,z),radius*.65,.24+.053*(seed%5),seed,2+seed%3)


def ivy(name, nodes, width, seed, stems, flowering=False, facing=(0,0,1)):
    """A lopsided wall patch following a hand-placed root and surface line."""
    rng,parts = Random(seed),{}
    guide = [Vector(node) for node in nodes]
    outward = Vector(facing).normalized()
    side = up.cross(outward)
    middle = (stems-1)*.5
    for i in range(stems):
        shift = (i-middle)/max(1,middle)
        tail = rng.uniform(.52,1.08) if i%3 else 1.09
        root = guide[0]+side*shift*width*.40
        line = [root]
        for j,point in enumerate(guide[1:],1):
            fraction = j/(len(guide)-1)
            spread = (shift*.57+rng.uniform(-.29,.29))*width*sin(fraction*1.87)
            line.append(root.lerp(point,tail)+side*spread+up*rng.uniform(-.091,.071))
        sweep(name+' tangled stems',line,[.023,.018,.013,.008],foliage[0],6)
        for j,(a,b) in enumerate(zip(line,line[1:])):
            leaf_count = (9,7,5)[j]
            for k in range(leaf_count):
                leaf_root = a.lerp(b,(k+.32)/leaf_count)
                length = rng.uniform(.15,.38)*(1-j*.20)
                sign = -1 if (i+k)%2 else 1
                tip = leaf_root+side*(sign*length)+up*rng.uniform(-.28,.13)+outward*rng.uniform(.045,.24)
                blade(parts,leaf_root,tip,length*.49,foliage[(i+k+j)%3],outward)
                if j<2 and (i+2*k)%3 == 0:
                    shoot = leaf_root.lerp(tip,.62)
                    for turn in (-1,1):
                        leaflet = shoot+side*(turn*length*.54)+up*(turn*length*.39)+outward*.055
                        blade(parts,shoot,leaflet,length*.26,foliage[(i+k+turn)%3],outward)
                    if flowering and (i+k)%3 == 0:
                        flower(parts,shoot+outward*.045+up*.072,length*.30,i+k+j)
    flush(name,parts)


with module('TERRACE_OVERGROWTH', export_meters=True):
    for i,(x,y,z,count) in enumerate([
        (-1.02,5.59,-9.49,2),(.38,5.59,-9.47,1),(-4.67,4.13,-10.56,2),
        (-7.01,4.26,-8.65,3),(-4.78,3.24,-6.92,2),(-9.55,2.96,-.44,2),
        (2.13,3.40,-8.71,2),(3.55,3.40,-8.59,1),(4.41,4.45,-13.24,2),
        (-1.46,4.36,-16.87,2),(4.83,1.38,14.20,3),(5.14,-.96,21.73,2),
        (-5.57,-1.46,22.68,3),(-6.90,1.03,10.62,2),(9.71,2.30,9.14,2),
        (-10.03,1.49,14.62,1),(-9.46,1.49,10.02,1),(-5.85,-1.46,22.63,1),
    ]):
        label = f'Exterior ledge potted flowers {i:02d}'
        for j in range(count):
            pot(label,(x+j*.34,y,z+.056*sin(i+j*2)),.138+.023*((i+2*j)%4),.21+.046*((i+j)%4),i*3+j)

    for i,(x,y,z,w,h) in enumerate([
        (-.93,9.22,-9.19,.21,.27),(1.15,9.83,-9.64,.24,.30),(-2.34,9.84,-9.64,.30,.31),
        (-4.25,9.83,-11.59,.21,.22),(-4.79,9.81,-13.04,.24,.31),(2.31,9.82,-18.66,.26,.35),
        (-2.96,8.55,-14.5,.25,.28),(4.17,7.1,-14.55,.28,.36),(-5.0,5.22,-10.90,.25,.29),
        (-5.08,2.79,-7.13,.18,.24),(-4.04,3.03,-8.80,.16,.24),(-8.93,2.66,-.77,.24,.32),
        (-9.97,.95,12.33,.22,.26),(-7.98,.73,12.32,.21,.26),(6.10,1.38,12.31,.26,.31),
        (-5.79,-1.46,22.90,.20,.26),(4.03,-.96,22.02,.21,.27),(7.56,2.30,9.11,.24,.31),
        (-2.85,.29,-3.67,.09,.20),(2.82,.30,4.12,.12,.23),(8.27,.75,3.81,.15,.26),
        (-7.94,.90,-2.26,.09,.24),(4.28,8.48,-10.44,.15,.28),
        (-10.10,.95,13.25,.29,.44),(-10.29,.95,11.87,.20,.40),(-8.89,.95,15.65,.16,.33),
        (-5.03,2.79,-6.73,.17,.38),(-3.50,2.79,-6.78,.18,.34),(-5.22,-1.46,22.77,.20,.38),
        (4.84,-.96,21.92,.23,.36),(-2.48,9.83,-9.89,.24,.42),
        (-4.98,6.39,-10.10,.18,.43),(-4.85,5.73,-7.55,.20,.39),
        (-9.94,4.20,12.38,.14,.36),(-10.05,3.75,13.50,.18,.43),
        (-5.88,4.25,21.78,.18,.39),(4.97,3.12,21.65,.19,.40),(-8.75,3.58,5.09,.15,.30),
    ]):
        weeds(f'Grass in mortar, timber or roof tiles {i:02d}',(x,y,z),w,h,80+i,i%3)

    walls = [
        ('Front parapet rooted ivy', [(-2.24,9.89,-9.51),(-2.63,9.10,-9.34),(-3.00,8.12,-9.52),(-3.52,7.08,-10.06)],1.34,10,True),
        ('Broken parapet east seam', [(1.34,9.83,-9.62),(1.29,9.06,-9.57),(1.91,8.18,-9.60),(2.64,7.22,-9.84)],1.13,9,False),
        ('Back of the crown retaining wall', [(-2.43,9.80,-19.33),(-2.66,8.97,-19.67),(-2.99,8.10,-19.72),(-3.20,7.40,-19.55)],1.34,9,True),
        ('Port old casing to roof', [(-5.48,7.65,-11.24),(-5.66,6.72,-10.76),(-6.22,5.60,-9.94),(-6.55,4.49,-9.90)],1.51,10,True),
        ('Hanging foliage at the keeper rooms', [(-1.50,7.44,-10.38),(-1.49,6.68,-10.07),(-1.77,5.73,-9.86),(-1.98,4.91,-10.07)],.88,7,False),
        ('East bay vines from the upper sill', [(3.79,6.32,-8.97),(3.65,5.38,-8.93),(3.29,4.11,-8.82),(3.71,2.91,-8.70)],1.34,10,True),
        ('Port bay spilling over the balcony', [(-4.93,3.36,-6.93),(-4.84,2.72,-6.36),(-4.65,1.74,-6.39),(-4.29,.70,-6.52)],1.27,9,True),
        ('Starboard seam by the greenhouse deck', [(9.70,2.31,9.40),(9.63,1.57,9.66),(9.44,.72,9.89),(9.01,-.36,9.96)],1.22,9,False),
        ('Port workshop board siding', [(-9.24,2.66,14.90),(-9.22,1.87,15.02),(-9.25,.95,15.20),(-9.33,.02,15.18)],1.05,8,True),
        ('Port fore window and timber ledge', [(-6.70,2.14,22.41),(-6.36,1.36,22.42),(-6.06,.06,22.47),(-6.23,-1.26,22.53)],1.38,10,True),
        ('Fore lodge upper wall and gallery', [(6.40,3.44,21.33),(6.53,2.48,21.59),(6.44,1.28,21.86),(6.20,.16,22.19)],1.42,9,False),
        ('Front starboard balcony over the ribs', [(4.94,-.92,22.06),(4.79,-1.87,22.29),(4.18,-2.70,22.19),(3.91,-3.39,21.95)],1.23,8,True),
    ]
    for index,(name,path,width,count,flowers) in enumerate(walls):
        ivy(name,path,width,140+index,count,flowers)

    ivy('Outboard cottage ivy from the eaves to the brace',
        [(-10.14,5.67,-3.48),(-10.22,4.91,-3.61),(-10.23,3.74,-4.02),(-10.20,2.54,-4.58)],
        2.16,164,12,True,facing=(-1,0,0))
    ivy('Workshop eaves sprawling down the port wall',
        [(-10.18,3.25,11.24),(-10.33,2.65,11.48),(-10.36,1.68,11.77),(-10.42,.92,12.12)],
        1.94,160,11,True,facing=(-1,0,.21))
    ivy('Old port retaining wall trailing below the planted ledge',
        [(-10.20,.95,13.25),(-10.54,.56,13.63),(-10.62,-.04,14.07),(-10.36,-.90,14.32)],
        1.73,161,9,True,facing=(-1,0,0))
    ivy('West cottage side wall below the eave',
        [(-5.29,5.53,-7.88),(-5.38,4.93,-8.13),(-5.34,3.86,-8.62),(-5.33,2.87,-9.19)],
        1.74,162,10,True,facing=(-1,0,0))
    ivy('Bow port side climbing growth around the roof beam',
        [(-6.28,2.38,20.37),(-6.29,1.82,20.64),(-6.30,.93,21.12),(-6.33,-.23,21.45)],
        1.68,163,10,True,facing=(-1,0,0))

    perimeter_vines = [
        ('Starboard bow cottage facing outboard', (1,0,-.09), 2.05, 11,
         [(6.66,3.85,18.40),(6.68,3.06,18.06),(6.66,1.80,17.86),(6.55,.40,17.81)]),
        ('Furnace lodging above the starboard frame', (1,0,.09), 1.48, 9,
         [(6.28,3.83,12.34),(6.28,3.10,12.18),(6.34,2.21,11.68),(6.39,1.50,11.46)]),
        ('Outboard cottage high wall facing the salon', (1,0,0), 2.34, 11,
         [(-7.92,5.65,-2.22),(-7.84,4.88,-2.58),(-7.87,3.66,-3.08),(-7.82,2.76,-3.55)]),
        ('East residence down the exposed side', (1,0,0), 1.15, 8,
         [(4.05,6.57,-10.26),(4.14,5.69,-10.55),(4.17,4.62,-10.67),(4.14,3.30,-10.52)]),
        ('East dock corner down from the eave', (1,0,0), 2.13, 11,
         [(5.59,4.05,-18.96),(5.59,3.40,-19.18),(5.64,2.22,-19.45),(5.65,.49,-19.67)]),
        ('Outboard salon low vine at the bow end', (1,0,.20), 1.58, 8,
         [(10.48,2.38,8.99),(10.77,2.00,8.80),(10.85,1.57,8.56),(10.74,1.03,8.36)]),
        ('Outboard salon low vine at the stern end', (1,0,-.20), 1.54, 8,
         [(10.44,2.37,4.99),(10.75,2.11,5.13),(10.80,1.73,5.39),(10.71,1.21,5.67)]),
        ('Conservatory rear stone lip', (0,0,-1), 1.59, 8,
         [(7.03,.78,-8.54),(6.99,.53,-8.67),(6.65,.17,-8.69),(6.43,-.40,-8.64)]),
        ('Port dock west facade', (-1,0,0), 2.25, 11,
         [(-8.46,3.86,-12.60),(-8.47,2.98,-12.40),(-8.52,1.93,-11.94),(-8.45,.49,-12.17)]),
        ('Port raised house below the roof detail', (-1,0,0), 1.55, 8,
         [(-7.80,6.60,-13.71),(-7.82,5.87,-13.47),(-7.84,4.96,-13.24),(-7.85,4.15,-12.97)]),
        ('Port shed outer wall above the step', (-1,0,0), 1.58, 9,
         [(-7.50,3.20,8.19),(-7.50,2.51,8.45),(-7.47,1.60,8.75),(-7.44,1.09,9.14)]),
        ('Port hill cottage on the outside curve', (-1,0,.07), 1.65, 9,
         [(-7.65,3.76,19.34),(-7.68,2.93,19.54),(-7.71,1.97,19.83),(-7.70,.84,19.58)]),
        ('Aft galley growth over the back wall', (0,0,-1), 1.17, 8,
         [(-1.50,6.91,-21.25),(-1.64,6.15,-21.26),(-1.73,5.44,-21.30),(-1.76,4.66,-21.32)]),
        ('Stern masonry ivy climbing from the floor to the pipe', (0,0,-1), 2.03, 10,
         [(1.95,-.034,-20.31),(1.84,1.09,-20.34),(1.50,2.42,-20.28),(1.10,3.98,-20.21)]),
        ('Stern upper wall spreading from the stone ring', (0,0,-1), 1.75, 9,
         [(.94,9.22,-20.07),(1.05,8.63,-20.34),(1.06,7.63,-20.48),(.35,6.28,-20.71)]),
        ('Aft side of the east dock house', (0,0,-1), 1.63, 9,
         [(4.51,4.03,-20.42),(4.40,3.05,-20.49),(4.22,2.09,-20.48),(3.97,.56,-20.43)]),
    ]
    for i,(name,facing,width,count,path) in enumerate(perimeter_vines):
        ivy(name,path,width,240+i,count,i%3!=1,facing=facing)

    pot_groups = [
        ('Glazed salon fore corner',10.28,2.30,9.13,(0,-1),2),
        ('Glazed salon aft rim',9.12,2.30,4.59,(1,0),3),
        ('Conservatory outer rear platform',6.42,.75,-8.39,(1,0),3),
        ('Outer starboard garden lip',8.47,.75,1.35,(0,1),2),
        ('Port cottage outside corner',-10.08,2.66,-.97,(1,0),3),
        ('Port cottage foot below the workshop wall',-10.10,.95,13.19,(0,1),2),
        ('Stern workshop across the machinery wall',-.23,-.035,-21.29,(1,0),3),
        ('Stern port end of the masonry platform',-3.23,-.035,-21.16,(0,1),2),
    ]
    for i,(name,x,y,z,(dx,dz),count) in enumerate(pot_groups):
        for j in range(count):
            seed=300+i*3+j
            pot(name,(x+j*dx*.42,y,z+j*dz*.42),.17+(seed%3)*.025,.25+(seed%4)*.049,seed)

    for i,(name,x,y,z) in enumerate([
        ('Starboard bow side sill',6.74,.10,19.02),
        ('Furnace lodging side sill',6.25,1.94,12.91),
        ('East residence upper wall flowerbox',4.12,5.10,-12.17),
        ('East dock outer side sill',5.64,.61,-17.45),
    ]):
        trough(name,x,z,.35,1.06,y,.24)
        for end in (-.35,.35):
            sweep(name+' timber brace',[(x-.20,y-.26,z+end),(x-.13,y-.14,z+end),
                  (x+.12,y+.039,z+end)],.04,cedar,6)
        for j in (-1,0,1):
            weeds(name,(x,y+.196,z+j*.27),.095,.29+.046*(1+j),340+3*i+j,2)

    for i,(x,y,z,w,h) in enumerate([
        (10.38,2.30,8.91,.17,.43),(10.43,2.30,9.29,.19,.39),(8.10,2.30,9.11,.27,.52),
        (7.70,2.30,9.22,.21,.36),(9.64,2.30,4.52,.24,.44),(8.19,2.30,4.58,.18,.32),
        (8.86,.75,-7.81,.17,.42),(7.79,.75,-8.43,.32,.57),(5.91,.75,-8.38,.16,.39),
        (8.56,.75,2.30,.18,.37),(8.57,.75,2.74,.17,.45),(8.42,.75,.82,.24,.50),
        (-10.12,2.66,-1.55,.17,.38),(-9.76,2.66,-.92,.31,.46),(-10.05,2.66,-1.23,.15,.30),
        (-10.16,.95,12.32,.15,.32),(-10.11,.95,13.89,.21,.44),(-9.82,.95,14.26,.28,.57),
        (-3.29,-.035,-21.54,.18,.48),(-1.76,-.035,-21.49,.32,.60),(.82,-.035,-21.49,.25,.53),
        (1.83,-.035,-20.40,.22,.45),(2.24,-.035,-20.48,.18,.35),(3.13,-.035,-20.12,.23,.44),
        (-1.35,7.18,-21.23,.18,.36),(5.57,4.49,-19.64,.17,.40),(3.41,4.36,-20.33,.15,.32),
        (-8.20,4.56,-12.90,.18,.43),(-7.02,3.38,11.18,.16,.37),
    ]):
        weeds(f'Wildflowers around the outer edge {i:02d}',(x,y,z),w,h,370+i,2+i%3)

    # Each patch follows the slope of a measured tile course or timber seam.
    for i,(x,y,z,dx,dz,w,h,flowers) in enumerate([
        (-9.06,6.71,-5.44,0,.49,.47,.48,3),(-8.49,6.59,-2.19,0,-.45,.39,.41,2),
        (-9.06,7.15,-3.36,0,0,.42,.57,3),(-9.69,6.59,-2.19,0,-.45,.32,.39,1),
        (-4.83,6.08,-8.13,0,-.49,.34,.47,1),(-3.74,6.19,-10.50,0,.56,.37,.52,3),
        (-8.11,4.91,-8.30,.24,-.01,.33,.47,2),(-7.80,5.06,-12.25,0,.48,.38,.48,2),
        (-7.80,4.94,-8.46,0,-.44,.31,.39,0),(-7.29,7.44,-14.24,.24,.53,.32,.46,2),
        (-6.56,7.51,-10.50,-.19,-.41,.38,.50,2),(-4.09,9.58,-13.89,0,0,.30,.42,2),
        (2.89,7.32,-10.15,.20,-.49,.28,.46,2),(5.42,5.03,-19.03,-.84,.40,.22,.44,1),
        (-1.31,7.43,-20.95,0,-.57,.33,.47,3),(-1.37,7.16,-21.35,0,-.58,.27,.39,1),
        (-7.81,3.81,3.71,.23,-.01,.22,.33,1),(-7.34,3.92,3.71,.23,-.01,.24,.45,2),
        (-6.57,4.23,9.25,-.31,-.47,.41,.51,3),(-6.06,3.60,10.19,-.38,-.57,.33,.39,1),
        (-9.57,3.87,10.85,-.40,.40,.35,.49,2),(-9.57,3.74,14.07,.43,-.43,.40,.45,2),
        (-7.53,3.07,11.83,.21,-.01,.31,.46,2),(-8.86,1.01,16.54,.24,-.02,.22,.37,0),
        (-7.31,4.68,18.29,.74,.55,.29,.53,2),(-6.69,4.40,21.30,.31,-.54,.35,.46,1),
        (-5.14,4.02,20.13,0,0,.36,.38,2),(-4.53,3.52,18.25,0,.63,.31,.52,3),
        (-3.20,1.67,19.33,0,-.46,.23,.36,1),(4.59,4.22,19.95,0,0,.34,.54,3),
        (3.93,3.61,20.95,0,-.57,.30,.39,1),(5.89,4.67,18.23,.39,.54,.27,.41,1),
        (5.89,4.59,21.02,-.34,-.48,.30,.47,3),(5.06,4.75,10.92,-.42,.68,.32,.40,1),
        (5.67,4.80,13.75,.37,-.59,.34,.52,3),(4.91,2.48,14.53,.22,-.01,.22,.34,2),
    ]):
        weeds(f'Overgrown tile or timber joint {i:02d}',(x,y-.028,z),w,h,440+i,flowers,slope=(dx,dz))

    roof_vines = [
        ('Outboard cottage over the west eave',(-1,.84,0),1.58,10,
         [(-9.29,7.18,-3.35),(-9.68,7.16,-3.52),(-10.02,6.58,-3.62),(-10.28,5.76,-3.79)]),
        ('Front port bay between tile courses',(0,.8,1),1.35,9,
         [(-4.42,6.61,-9.12),(-4.37,6.24,-8.38),(-4.50,5.84,-7.64),(-4.56,5.43,-7.06)]),
        ('Bow starboard cottage tiles',(1,1,.6),1.12,9,
         [(6.09,5.08,19.94),(6.36,4.80,20.36),(6.67,4.51,20.71),(6.93,3.92,21.02)]),
        ('Port hill roof toward the hanging houses',(0,.7,1),1.45,10,
         [(-6.51,4.82,20.63),(-6.80,4.37,21.36),(-7.06,3.91,22.08),(-7.19,3.36,22.43)]),
        ('Furnace lodging up onto the roof',(1,.72,.16),1.40,10,
         [(5.43,5.52,12.32),(5.77,5.54,12.59),(6.08,4.80,12.96),(6.34,3.88,13.18)]),
        ('Port workshop roof and eave',(-1,.8,.92),1.54,10,
         [(-9.35,4.37,12.62),(-9.72,4.06,13.16),(-10.04,3.76,13.66),(-10.49,3.26,14.13)]),
        ('Stern galley ivy creeping down the tiles',(0,.75,-1),1.06,8,
         [(-1.27,7.57,-20.69),(-1.31,7.47,-20.95),(-1.37,7.19,-21.35),(-1.32,6.88,-21.56)]),
        ('West upper house at the broken roof edge',(-1,.83,0),1.19,8,
         [(-7.17,8.20,-11.70),(-7.35,8.16,-11.91),(-7.59,7.50,-12.18),(-7.83,6.72,-12.54)]),
    ]
    for i,(name,facing,width,count,path) in enumerate(roof_vines):
        ivy(name,path,width,490+i,count,i%3==0,facing=facing)

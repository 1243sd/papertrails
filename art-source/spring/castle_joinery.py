"""Attached timber rooms, exterior stair flights and fitted steel skin in GLB metres."""

from math import ceil, cos, pi, sin, tau

from mathutils import Vector


oak = material('Lean-to timber cladding', (.45,.45,.45))
patched_wood = material('Replacement timber boards', (.51,.51,.51))
scuffed_wood = material('Split and worn timber boards', (.39,.39,.39))
gap = material('Deep shadow inside service doorway', (.20,.20,.20))
sheet = material('Dented hull sheet steel', (.41,.41,.41))
old_sheet = material('Old folded sheet steel', (.35,.35,.35))
replacement = material('Replacement hull patches', (.51,.51,.51))
stitch = material('Raised weld repairs and rivets', (.56,.56,.56))
shades = dict(zip([oak,patched_wood,scuffed_wood,gap,sheet,old_sheet,replacement,stitch],
                  [.42,.49,.35,.22,.39,.32,.48,.56]))


def board(name, x, z, width, depth, y, top, surface):
    """A slightly skewed sawn board with one bent corner."""
    u,v = width*.5,depth*.5
    outline = [(x-u,z+v*.91),(x+u*.91,z+v),(x+u,z-v*.93),(x-u*.96,z-v)]
    loft(name,outline,[(1,y),(.994,top)],surface,center=(x,z))


def lean_to(name, x, z, y, width, depth, height, entry=0):
    """Lean the room against a neighbour, with the door cut into its plank end."""
    a,b = x-width*.5,z-depth*.5
    far = z+depth*.5
    panel = .084
    floor = y+.075
    eave = floor+height
    board(name+' bearing floor',x,z,width+.20,depth+.2,y-.091,floor,cedar)
    for side in (-1,1):
        px = x+side*width*.5
        for i in range(8):
            z_mid = b+depth*(i+.5)/8
            surface = (oak,oak,patched_wood,scuffed_wood)[(i+3*side)%4]
            lean = .025*sin(i*4.28+side)
            board(name+' weathered side plank',px+lean,z_mid,panel,depth/8+.014,floor,
                  eave+.19*side+.028*sin(i*1.22),surface)
    for end in (-1,1):
        pz = z+end*depth*.5
        for i in range(9):
            px = a+width*(i+.5)/9
            if end == entry and 2 <= i <= 6:
                low = floor+1.69
            else:
                low = floor
            top = eave+.38*(px-x)/width
            board(name+' staggered end plank',px,pz,width/9+.009,panel,low,top,
                  (oak,scuffed_wood,oak,patched_wood)[(i+2*end)%4])
    if entry:
        pz = z+entry*depth*.5
        for side in (-1,1):
            block(name+' door jamb',x+side*width*.301,pz,.082,.173,floor,floor+1.77,cedar)
        block(name+' door lintel',x,pz,width*.65,.17,floor+1.66,floor+1.78,cedar)
        block(name+' recessed back of entrance',x,pz-entry*.33,width*.56,.072,floor+.01,floor+1.68,gap)
    for side in (-1,1):
        px = x+side*(width*.50+.055)
        block(name+' corner upright',px,b,.12,.135,y-.08,eave+side*.21,cedar)
        block(name+' corner upright',px,far,.12,.135,y-.08,eave+side*.21,cedar)
        sweep(name+' side brace',[(px,floor+.16,b+.07),(px,eave+side*.19-.20,far-.09)],.057,cedar,7)
    roof = [Vector((a-.19,eave-.14,b-.18)), Vector((x+width*.50+.21,eave+.30,b-.20)),
            Vector((x+width*.50+.17,eave+.26,far+.21)), Vector((a-.22,eave-.18,far+.17))]
    n = 11
    for i in range(n):
        t = i/n
        s = min(1,(i+1.12)/n)
        warp = .024*sin(i*2.86)
        top = [roof[0].lerp(roof[3],t),roof[1].lerp(roof[2],t),roof[1].lerp(roof[2],s),roof[0].lerp(roof[3],s)]
        if i in (2,7):
            top[0].x += .15
            top[3].x += .068
        points = [(p.x,p.y+warp,p.z) for p in top]+[(p.x,p.y+warp-.068,p.z) for p in top]
        geometry(name+' uneven roof strip',points,[(0,1,2,3),(7,6,5,4),(0,4,5,1),
                 (1,5,6,2),(2,6,7,3),(3,7,4,0)],(sheet,oak,patched_wood,old_sheet)[i%4])


def landing(name, start, end, width=.91):
    a,b = Vector(start),Vector(end)
    for i in range(3):
        lo,hi = a.lerp(b,i/3),a.lerp(b,(i+1.012)/3)
        lo.y -= .11
        hi.y -= .11
        girder(name+' floor board',[tuple(lo),tuple(hi)],width,.22,cedar if i != 1 else patched_wood)


def staircase(name, start, end, width=.94):
    a,b = Vector(start),Vector(end)
    delta = b-a
    forward = Vector((delta.x,0,delta.z)).normalized()
    across = Vector((-forward.z,0,forward.x))
    steps = max(2,ceil(abs(delta.y)/.179))
    for i in range(steps):
        p,q = a.lerp(b,i/steps),a.lerp(b,(i+1)/steps)
        p.y = q.y = (q.y if delta.y > 0 else p.y)-.041
        girder(name+f' tread {i+1:02d}',[tuple(p-forward*.014),tuple(q)],width,.082,
               cedar if i%4 else patched_wood)
    for side in (-1,1):
        foot = a+across*(side*width*.39)
        head = b+across*(side*width*.39)
        girder(name+' stepped stringer',[tuple(foot-Vector((0,.136,0))),
               tuple(head-Vector((0,.136,0)))],.13,.24,cedar)
    # Keep one edge open at the landings for a turn onto the next balcony.
    inner = across*(width*.46)
    for i in range(0,steps+1,2):
        p = a.lerp(b,i/steps)+inner
        block(name+' railing post',p.x,p.z,.067,.067,p.y-.048,p.y+.83,iron)
    sweep(name+' continuous handrail',[a+inner+Vector((0,.86,0)),b+inner+Vector((0,.86,0))],.044,cedar,8)


def dented_sheets(name,x,z,rx,rz,profile,repair_bands,volume=True):
    """Make convex casing courses and wrap bent plates to their section radii."""
    def fitted(a,y,offset):
        for (scale,low),(next_scale,high) in zip(profile,profile[1:]):
            if y <= high:
                radius = scale+(next_scale-scale)*(y-low)/(high-low)
                break
        dent = .067*sin(a*9+y*1.34)+.028*cos(a*13-y*2.15)
        return (x+(rx*radius+offset+dent)*sin(a),y,z+(rz*radius+offset+dent)*cos(a))

    if volume:
        n = 38
        points = [fitted(i*tau/n,y,0) for _,y in profile for i in range(n)]
        faces = [tuple(reversed(range(n))),tuple(range(len(points)-n,len(points)))]
        for row in range(len(profile)-1):
            a,b = row*n,(row+1)*n
            faces.extend((a+i,a+(i+1)%n,b+(i+1)%n,b+i) for i in range(n))
        geometry(name+' uneven backing shell',points,faces,sheet)

    for band_i,(lower,upper,first,last,count) in enumerate(repair_bands):
        step = (last-first)/count
        for i in range(count):
            angle = first+(i+.49)*step
            w = step*(.454+.047*sin((i+2)*2.09+band_i))
            low,high = lower+.093*sin(i*2.29),upper+.12*cos(i*2.17+band_i)
            middle = (low+high)*.5
            cut = [(-1,.08),(-.79,-1),(.52,-.94),(1,-.58),(.96,.42),(.70,1),(-.55,.86),(-.96,.56)]
            if (i+2*band_i)%5 == 2:
                cut[4:6] = [(.97,.10),(.45,.26),(.56,.65),(.28,.53),(.24,.94)]
            coords = [(angle+w*u,middle+(high-low)*v*.50) for u,v in cut]
            n = len(coords)
            points = [fitted(a,y,d+.073*sin(j*2.38+i)) for d in (-.052,.078) for j,(a,y) in enumerate(coords)]
            facing = [tuple(range(n)),tuple(reversed(range(n,2*n)))]
            edges = [(j,(j+1)%n,(j+1)%n+n,j+n) for j in range(n)]
            surface = (old_sheet,sheet,replacement,sheet)[(i+band_i)%4]
            geometry(name+f' warped steel plate {band_i}-{i}',points,facing+edges,surface)
            if i%4 != 3:
                seam = [fitted(a,y,.087+.073*sin(j*2.38+i)) for j,(a,y) in enumerate(coords[:5])]
                sweep(name+' uneven stitch weld',seam,.029,stitch,7)
            for sign in (-1,1):
                a,y = angle+sign*w*.62,middle+(high-low)*(.23-.10*sign)
                sweep(name+' surviving plate rivet',[fitted(a,y,.056),fitted(a,y,.125)],.040,stitch,8)


with module('ATTACHED_TIMBER_HOUSES', export_meters=True):
    for name,x,z,y,w,d,h,entry in [
        ('Port lean-to tucked under the crown',-2.39,-11.68,4.92,1.52,2.09,2.17,1),
        ('Starboard lean-to between keeper rooms',1.09,-12.09,5.14,1.34,2.2,2.24,1),
        ('Dockside infill between the two port houses',-8.08,-7.18,2.63,1.45,2.09,2.14,1),
        ('Starboard tree stair room',4.55,-12.45,2.55,1.45,1.94,2.17,1),
        ('Midship port stair cottage',-7.78,5.03,1.59,1.54,2.55,2.08,-1),
        ('Port workshop joining bay',-7.99,13.28,.65,1.67,2.82,2.17,-1),
        ('Low port tree stair room',-8.36,17.46,-1.14,1.42,1.65,2.12,-1),
        ('Starboard furnace lodging infill',5.47,15.94,.37,1.64,2.74,2.08,1),
    ]:
        lean_to(name,x,z,y,w,d,h,entry)
        for side in (-1,1):
            px = x+side*w*.36
            girder(name+' underfloor corbel',[(px,y-.14,z+d*.24),(px-side*.17,y-.83,z-d*.05),
                   (px-side*.29,y-1.31,z-d*.40)],.16,.21,iron)

    landing('West crown row linking balcony',(-4.79,5.01,-10.76),(-.31,5.01,-10.89),.72)
    landing('Starboard crown row linking balcony',(.78,5.23,-10.98),(3.03,5.23,-10.87),.75)
    landing('Inboard pair of bow houses shared catwalk',(4.49,.38,16.94),(5.99,.38,17.51),.76)


with module('TREE_ACCESS_STAIRS', export_meters=True):
    tree_x,tree_z,tree_y = CROWN_TREE_POD
    landing('Stone wall gate landing',(2.94,9.22,-11.68),(3.43,9.22,-11.17),.79)
    staircase('Crown wall tree steps',(3.43,9.22,-11.17),(tree_x-1.14,tree_y+.024,tree_z+.40),.77)
    landing('Crown wall tree platform threshold',(tree_x-1.14,tree_y+.024,tree_z+.40),
            (tree_x-1.08,tree_y+.024,tree_z+.35),.74)

    landing('Upper right tree stair door porch',(4.55,2.625,-11.47),(4.55,2.625,-11.03),.89)
    landing('Upper right tree stair turning landing',(4.55,2.625,-11.05),(5.96,2.625,-10.74),.91)
    staircase('Upper right tree stair',(5.96,2.625,-10.74),(5.96,3.934,-12.38))
    landing('Upper right tree deck threshold',(5.96,3.934,-12.38),(5.96,3.934,-12.96),.92)

    landing('Midship tree cottage threshold',(-7.78,1.665,3.76),(-7.78,1.665,3.22),.88)
    landing('Midship tree cottage turning porch',(-7.78,1.665,3.22),(-8.69,1.665,3.22),.81)
    staircase('Midship tree stair',(-8.69,1.665,3.22),(-7.88,.924,3.03),.81)
    landing('Midship tree walk around the pit',(-7.88,.924,3.03),(-7.80,.924,2.88),.81)

    landing('Lower tree room threshold',(-8.36,-1.065,16.62),(-8.36,-1.065,16.39),.84)
    staircase('Lower port tree stair',(-8.36,-1.065,16.39),(-8.14,-.206,15.24),.84)
    landing('Lower tree stair elbow landing',(-8.14,-.206,15.24),(-7.69,-.206,15.55),.88)
    landing('Lower tree pit walk',(-7.69,-.206,15.55),(-7.76,-.206,16.23),.81)


with module('PATCHED_HULL_SHEETING', export_meters=True):
    dented_sheets('Port shoulder casing behind the houses',-4.67,-13.58,1.92,2.73,
                  [(.58,5.52),(.95,6.34),(1,7.92),(.93,8.96),(.66,9.53)],
                  [(6.73,7.65,-2.82,1.75,9),(7.76,8.85,-2.77,1.84,9)])
    dented_sheets('Starboard shoulder casing behind the houses',4.34,-15.37,2.07,3.21,
                  [(.61,4.91),(.96,5.69),(1,7.39),(.96,8.24),(.70,9.22)],
                  [(5.99,7.15,-1.20,2.9,9),(7.27,8.46,-1.24,2.9,9)])
    dented_sheets('Lower port machinery apron',-5.31,7.15,1.70,2.83,
                  [(.60,-5.69),(.89,-5.18),(1,-3.98),(.94,-2.97),(.67,-2.41)],
                  [(-4.96,-4.05,-2.80,-.13,7),(-4.03,-3.05,-2.58,.45,7)])
    dented_sheets('Front main boiler reapplied cladding',0,6.38,2.42,5.52,
                  [(.26,-10.8),(.34,-10.42),(.38,-9.71),(.82,-8.62),(1,-6.44),(.94,-4.68),(.73,-3.87),(.71,-3.6)],
                  [(-8.36,-7.29,-2.06,1.74,9),(-7.24,-6.02,-2.08,1.89,10)],volume=False)
    dented_sheets('Aft vessel new armour courses',-.57,-8.35,4.10,6.45,
                  [(.34,-7.2),(.60,-6.92),(.86,-5.96),(1,-3.54),(.98,-2.38),(.88,-1.72),(.81,-1.4)],
                  [(-5.92,-4.68,-2.90,-.13,7),(-4.68,-3.32,-2.93,.35,8)],volume=False)

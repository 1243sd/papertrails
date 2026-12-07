"""Terrace planting in final GLB metres, with editable structure and foliage groups."""

from math import cos, sin, tau
from pathlib import Path
from runpy import run_path


soil = material('Planting soil', (.39, .32, .27))
foliage = [material('Planting foliage ' + str(i), color) for i, color in enumerate([
    (.25,.39,.17), (.37,.53,.22), (.48,.60,.27),
])]
blossoms = [material('Planting blossom ' + str(i), color) for i, color in enumerate([
    (.79,.46,.56), (.91,.63,.71), (.98,.79,.79),
])]
shades = dict(zip([soil,*foliage,*blossoms], [.26,.32,.38,.42,.54,.60,.68]))


def mass(name, center, size, surface, phase):
    """A closed uneven crown or leaf mass from offset, irregular rings."""
    x,y,z = center
    rx,ry,rz = size
    sides = 11
    points = []
    profile = [(-.88,.25,-.16),(-.52,.75,-.09),(.06,1,0),(.55,.83,.14),(.92,.42,.23)]
    for level, radius, drift in profile:
        for i in range(sides):
            angle = tau*i/sides
            uneven = 1 + .095*sin(3*angle+phase+level) + .042*cos(5*angle-phase)
            points.append((x + rx*(drift + radius*uneven*cos(angle)),
                           y + ry*(level + .076*sin(angle*2+phase)),
                           z + rz*(radius*uneven*sin(angle) - drift*.19)))
    faces = [tuple(reversed(range(sides)))]
    for j in range(len(profile)-1):
        a,b = j*sides,(j+1)*sides
        faces.extend((a+i,a+(i+1)%sides,b+(i+1)%sides,b+i) for i in range(sides))
    faces.append(tuple(range(len(points)-sides, len(points))))
    return geometry(name, points, faces, surface)


def tree_pit(name, x, z, y, radius, platform_radius, platform_y, *, deck_center=None):
    drum(name+' rim and wall',x,z,radius,
         [(.94,y-.025),(1,y+.08),(1,y+.34),(1.02,y+.39),(.84,y+.39),(.84,y+.15)], limestone, 22)
    drum(name+' soil surface',x,z,radius*.85,[(1,y+.18),(1,y+.30)],soil,22)
    deck_x,deck_z = deck_center if deck_center is not None else (x,z)
    drum(name+' cantilevered deck',deck_x,deck_z,platform_radius,
         [(.84,platform_y-.28),(1,platform_y-.15),(1,platform_y+.024)],cedar,24)


def trough(name, x, z, w, d, y, height):
    edge = .078 if w < 1 else .105
    block(name+' base', x,z,w,d,y,y+.075,cedar)
    for side in (-1,1):
        block(name+' long rim', x,z+side*(d-edge)*.5,w,edge,y+.05,y+height,limestone)
        block(name+' end rim', x+side*(w-edge)*.5,z,edge,d-2*edge,y+.05,y+height,limestone)
    block(name+' recessed soil', x,z,w-2*edge,d-2*edge,y+.06,y+height-.057,soil)
    for j in range(5):
        side = (j%2)*2-1
        px,pz = x+(j-2)*w*.14,z+side*d*.15
        mass(name+' low leaves', (px,y+height-.028,pz), (w*.17,.09,d*.22), foliage[j%3],j)
        if j != 3:
            mass(name+' flower layer', (px,y+height+.075,pz), (w*.094,.074,d*.13), blossoms[(j+1)%3],j+.5)


def trailing(name, x, y, z, w, lengths, plant_sign=1):
    trough(name+' feeder', x,z,w,.29,y-.14,.195)
    for end in (-1,1):
        px = x+end*w*.34
        sweep(name+' fixed hook', [(px,y-.21,z-.22),(px,y-.23,z+.06),(px,y-.11,z+.15)],.034,iron,8)
    for i,length in enumerate(lengths):
        px = x + (i/(len(lengths)-1)-.5)*w*.74
        nodes = [(px + .077*sin(j*1.32+i)*j/5, y-length*j/5,
                  z+plant_sign*(.133+j*.033 + .038*sin(i+j))) for j in range(6)]
        sweep(name+' hanging stem '+str(i),nodes,[.025-.0034*j for j in range(6)],foliage[0],7)
        for j,(vx,vy,vz) in enumerate(nodes[1:-1],1):
            spread = (1-.1*j)*(.13 if i%2 else .10)
            mass(name+' leaf drop',(vx+spread*(-1)**j,vy+.014,vz),(.104,.084,.057),foliage[(j+i)%3],i+j)
            if j <= (3 if i%2 else 2):
                mass(name+' pendent flowers',(vx,vy-.043,vz+plant_sign*.055),(.085,.112,.071),blossoms[(i+j)%3],i-j)


with module('TERRACE_PLANTING', export_meters=True):
    main_x,main_z = 6.78,-13.80
    tree_pit('Starboard crown terrace',main_x,main_z,3.91,.95,1.48,3.91)
    for i in range(9):
        angle = (-.71+i*.24)
        x,z = main_x+1.36*cos(angle),main_z+1.36*sin(angle)
        block('Crown terrace rail baluster',x,z,.083,.083,3.92,4.51,iron)
    sweep('Crown terrace curved rail',[(main_x+1.36*cos(-.71+i*.12),4.53,main_z+1.36*sin(-.71+i*.12))
          for i in range(17)],.049,cedar,8)
    mid_x,mid_z,mid_y,mid_r = LEFT_TREE_POD
    tree_pit('Port midship tree terrace',mid_x,mid_z,mid_y,mid_r,1.12,mid_y)
    tree_pit('Low port cottage tree terrace',-7.00,16.60,-.23,.62,.96,-.23)
    deck_x,deck_z,crown_y = CROWN_TREE_POD
    crown_x,crown_z = deck_x-.10,deck_z-.43
    tree_pit('Crown wall lookout tree terrace',crown_x,crown_z,crown_y,.91,1.45,crown_y,
             deck_center=(deck_x,deck_z))
    for x in (3.96,4.93):
        girder('Crown wall tree terrace bracket',[(x-.61,6.02,-12.59),(x-.23,7.17,-11.36),
               (x,7.99,-10.21)],.22,.31,iron)
    for x in (-7.57,-6.44):
        girder('Midship tree platform knee', [(x,-1.03,.39),(x,-.17,2.27),(x,.70,3.41)], .19,.24,cedar)
    for x in (-7.49,-6.52):
        girder('Cottage tree platform corbel', [(x+.89,-2.63,14.16),(x+.46,-1.33,15.57),
              (x,-.43,16.58)], .19,.24,cedar)

    for i,(x,z,w,d) in enumerate(COURT_PLANTERS):
        trough(f'Court edge planter {i}',x,z,w,d,-.02,.34)
    for i,(x,y,z,w) in enumerate([(-3.26,5.4,-12.68,1.45),(3.19,7.01,-14.16,1.41),
                                  (4.10,4.42,-10.26,1.38),(-8.18,2.76,-4.26,1.34)]):
        trough(f'Stepped roof terrace greenery {i}',x,z,w,.79,y-.16,.29)
        for j in range(4):
            mass('Full low gallery shrub',(x+(j-1.5)*.31,y+.31+j%2*.12,z+.09),
                 (.29,.46,.37),foliage[j%3], i+j*.72)
    for i,(x,y,z,w) in enumerate([(5.48,5.19,-14.57,.75),(7.12,4.51,-12.85,.70),
                                  (7.61,4.62,-13.93,.61),(3.03,8.29,-13.02,.65),
                                  (-3.44,7.89,-13.53,.71),(-4.97,4.97,-11.28,.69),
                                  (-6.77,3.18,-5.73,.62),(-8.26,2.99,-4.4,.69)]):
        for j in range(3):
            mass('Terrace leafy cushion',(x+(j-1)*w*.58,y+j%2*.33,z+(j%2-.5)*w*.58),
                 (w*.69,w*.82,w*.73),foliage[(i+j)%3], j*1.4+i)
    flower_x,flower_y,flower_z = hull_layout(*FLOWER_BED)
    trough('Conservatory terrace flower bed',flower_x,flower_z,*FLOWER_BED_SIZE,flower_y-.019,.445)
    for i,(x,y,z,w) in enumerate([(-4.71,.48,22.26,.80),(4.99,.72,21.95,.83),
                                  (-8.83,2.02,13.15,.74),(7.84,1.05,-2.05,.94)]):
        trough(f'Local window or sill flowerbox {i}',x,z,w,.30,y,.25)

    trailing('Bow arch shoulder wisteria',3.14,-4.12,17.09,.72,(.54,1.01,.83,.56))
    trailing('Conservatory underside wisteria',8.84,2.23,9.61,1.41,(.46,.58,.49,.72,.54))
    trailing('Port cottage corner wisteria',-5.94,.50,22.24,.76,(.72,1.57,1.18,.60))

    bx,bz = 9.54,8.83
    sweep('Basket fixed pendant and mount',[(bx-.19,2.20,bz-.53),(bx-.13,2.10,bz+.015),
          (bx,1.92,bz+.18),(bx,1.68,bz+.18)],.043,iron,10)
    bz += .18
    drum('Hanging basket body',bx,bz,.40,[(.49,.59),(.77,.66),(1,.89),(1.02,.968),
         (.82,.968),(.82,.73)],cedar,16)
    hoop('Hanging basket rim',bx,.945,bz,.415,.415,.036,bronze,24)
    drum('Hanging basket soil',bx,bz,.33,[(1,.83),(1,.917)],soil,16)
    for i in range(3):
        angle=i*tau/3
        x,z=bx+.37*cos(angle),bz+.37*sin(angle)
        sweep('Basket hanging line',[(x,.96,z),(bx,1.68,bz)],.016,iron,6)
        sweep('Basket rim loop',[(x-.04,.91,z),(x,.995,z),(x+.04,.93,z)],.024,bronze,7)
        mass('Basket spill',(x,1.00,z),(.18,.14,.16),foliage[i],i)
        mass('Basket blossom',(x,1.15,z),(.12,.082,.11),blossoms[i],i)


run_path(str(Path(__file__).with_name('castle_terrace_cherries.py')), init_globals={
    key: globals()[key] for key in ('module','geometry','sweep','cedar','blossoms','anchor',
        'main_x','main_z','mid_x','mid_y','mid_z','crown_x','crown_y','crown_z')
})


run_path(str(Path(__file__).with_name('castle_overgrowth.py')), init_globals={
    key: globals()[key] for key in ('module','geometry','sweep','drum','trough','foliage','blossoms','soil','limestone','cedar')
})

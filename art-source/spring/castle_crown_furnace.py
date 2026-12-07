"""A vaulted metal crown inside a separate masonry ring, in GLB metres."""

from math import cos, pi, sin, sqrt, tau

from mathutils import Vector


iron_shell = material('Crown vaulted shell', (.38,.38,.38))
patches = [material(f'Crown repair plate {i}', (tone,)*3) for i,tone in enumerate((.45,.51,.41))]
weld = material('Crown welds and rivets', (.55,.55,.55))
rim = material('Crown formed round sight housing', (.57,.57,.57))
cavity = material('Crown dark sight glass', (.16,.16,.16))
stones = [material(f'Crown masonry course {i}', (tone,)*3) for i,tone in enumerate((.52,.57,.61))]
shades = dict(zip([iron_shell,*patches,weld,rim,cavity,*stones], [.34,.43,.48,.39,.54,.51,.16,.44,.49,.54]))

center = Vector((-.42,9.48,-14.65))
radii = Vector((3.68,4.69,4.37))


def surface(azimuth, elevation, offset=0):
    direction = Vector((sin(azimuth)*cos(elevation),sin(elevation),cos(azimuth)*cos(elevation)))
    normal = Vector(tuple(value/radius for value,radius in zip(direction,radii))).normalized()
    return center + Vector(tuple(value*radius for value,radius in zip(direction,radii))) + normal*offset, normal


def crown_shell():
    width, rows = 72, 23
    points = [tuple(surface(i*tau/width,j*(pi*.5-.018)/(rows-1))[0]) for j in range(rows) for i in range(width)]
    faces = [tuple(reversed(range(width)))]
    for row in range(rows-1):
        a,b = row*width,(row+1)*width
        faces.extend((a+i,a+(i+1)%width,b+(i+1)%width,b+i) for i in range(width))
    faces.append(tuple(range(len(points)-width,len(points))))
    obj = geometry('Continuous domed crown shell',points,faces,iron_shell)
    for face in obj.data.polygons:
        face.use_smooth = len(face.vertices) == 4
    return obj


def raised_port(name, azimuth, elevation, aperture, rise):
    middle, normal = surface(azimuth,elevation)
    right = Vector((0,1,0)).cross(normal).normalized()
    up = normal.cross(right)
    sides = 42
    directions = [right*cos(i*tau/sides)+up*sin(i*tau/sides) for i in range(sides)]

    def point(direction, radius, depth, conform):
        p = middle + direction*radius
        if conform:
            q = Vector(tuple((p[i]-center[i])/radii[i] for i in range(3)))
            n = Vector(tuple(normal[i]/radii[i] for i in range(3)))
            b = q.dot(n)
            depth += (-b + sqrt(b*b - n.length_squared*(q.length_squared-1))) / n.length_squared
        return tuple(p+normal*depth)

    def ring_mesh(label, profile, material):
        points = [point(direction,aperture+width,depth,conform)
                  for width,depth,conform in profile for direction in directions]
        faces = []
        for j in range(len(profile)):
            a,b = j*sides,((j+1)%len(profile))*sides
            faces.extend((a+i,a+(i+1)%sides,b+(i+1)%sides,b+i) for i in range(sides))
        obj = geometry(label,points,faces,material)
        for face in obj.data.polygons:
            face.use_smooth = True

    ring_mesh(name+' raised rounded socket',[(.164,-.040,True),(.152,.055,True),(.115,rise-.073,False),
              (.056,rise,False),(-.025,rise-.018,False),(-.049,rise-.113,False),
              (-.045,.045,True),(.092,-.040,True)],rim)
    sweep(name+' solid dark face',[middle+normal*.051,middle+normal*(rise-.105)],aperture-.043,cavity,sides)
    for i in range(8):
        d = directions[i*sides//8]
        sweep(name+' flange pin',[point(d,aperture+.134,.024,True),point(d,aperture+.134,.079,True)],.032,weld,8)


def repair_plate(i, azimuth, height, w, h):
    corners = [(-1,-.9),(-.34,-1.05),(.48,-.94),(1,-.72),(.93,.62),(.34,.93),(-.48,1.0),(-.95,.64)]
    layout = [(azimuth+a*w,height+b*h+.012*sin(i+k)) for k,(a,b) in enumerate(corners)]
    n = len(layout)
    points = [tuple(surface(a,e,offset)[0]) for offset in (-.023,.037) for a,e in layout]
    sides = [(k,(k+1)%n,(k+1)%n+n,k+n) for k in range(n)]
    geometry(f'Crown fitted repair plate {i:02d}',points,[tuple(range(n)),tuple(reversed(range(n,2*n))),*sides],patches[i%3])
    seam = [surface(a,e,.041)[0] for a,e in layout[:5]]
    sweep(f'Crown short weld {i:02d}',seam,.025,weld,7)
    for sign in (-1,1):
        a,e = azimuth+sign*w*.60,height+h*.38
        spot,norm = surface(a,e,.029)
        sweep(f'Crown patch rivet {i:02d}',[spot,spot+norm*.045],.037,weld,8)


def parapet_segment(name, start, end, low, top, material, inset=0):
    x,y,z = center
    angles = [start + (end-start)*n/3 for n in range(4)]
    ellipse = [(r,a) for r, row in [(1-inset,angles),(.91+inset,reversed(angles))] for a in row]
    n = len(ellipse)
    points = [(x+4.79*r*sin(a),level,z+5.59*r*cos(a)) for level in (low,top) for r,a in ellipse]
    faces = [(k,(k+1)%n,(k+1)%n+n,k+n) for k in range(n)]
    geometry(name,points,[tuple(range(n)),tuple(reversed(range(n,2*n))),*faces],material)


with module('CROWN_WATCH_BOILER', export_meters=True):
    crown_shell()
    raised_port('Left crown eye',-.424,.454,.62,.32)
    raised_port('Right crown eye',.302,.525,.72,.38)
    x,y,z = center
    loft('Separate crown mounting stone',ring(x,z,3.63,4.32,51),
         [(.82,8.20),(.87,8.47),(1,9.42),(.98,9.50)],limestone,center=(x,z))
    loft('Crown perimeter walk support slab',ring(x,z,4.83,5.63,53),
         [(.82,8.77),(.92,8.96),(.99,9.14),(1,9.22)],stones[0],center=(x,z))
    for row in range(2):
        for i in range(27):
            step = tau/27
            azimuth = (i+.5+.44*row)*step
            if .77 < azimuth < 1.09:
                continue
            low = 9.19+row*.32
            parapet_segment(f'Stone parapet course {row}-{i}',azimuth-step*.48,azimuth+step*.475,
                            low,low+.32,stones[(i+row)%3])
    for i in range(18):
        azimuth = (i+.21)*tau/18
        if not .69 < azimuth < 1.20:
            parapet_segment(f'Crown stone merlon {i:02d}',azimuth-.102,azimuth+.083+(i%3)*.012,
                            9.79,10.09+(i%3)*.073,stones[(i+1)%3],.007)
        repair_plate(i,azimuth+.076,.206+(i%3)*.021,.100+i%3*.018,.057)
    for i,(a,e) in enumerate([(-1.35,.44),(-.92,.35),(-.77,.78),(-.31,.83),(.34,.84),(.81,.62),(1.32,.40)],18):
        repair_plate(i,a,e,.104,.058+(i%3)*.01)
    for i in range(3):
        sweep('Aft crown seam', [surface(1.59 + i*.62 + n*.054,.62+i*.061,.015)[0] for n in range(13)],.030,weld,8)

    mast,_ = surface(-2.02,.78)
    mx,my,mz = mast
    drum('Offset lookout mast seat',mx,mz,.28,[(.97,my-.14),(1,my+.14),(.73,my+.22)],iron,15)
    sweep('Offset lookout mast',[(mx,my+.16,mz),(mx-.33,my+1.62,mz+.17),(mx-.24,my+2.42,mz+.12)],
          [.115,.096,.078],iron,10)
    mx,mz = mx-.24,mz+.12
    drum('Raised lookout cabin',mx,mz,.66,[(.72,my+2.20),(1,my+2.47),(1,my+3.36),(.83,my+3.52)],limestone,12)
    drum('Lookout roof',mx,mz,.70,[(.98,my+3.41),(1,my+3.55),(.59,my+3.78),(.11,my+3.9)],iron,12)
    for x_offset in (-.30,.025,.32):
        block('Recessed lookout window',mx+x_offset,mz+.58,.16,.08,my+2.7,my+3.26,cavity)

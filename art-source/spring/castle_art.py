"""Visual finish run by build_sky_castle.py after the walkable shell is built."""
import math
import random

import bpy
import numpy as np
from mathutils import Vector


def amend(surface, color, roughness=.75, metallic=0):
    shader = surface.node_tree.nodes.get('Principled BSDF')
    rgba = tuple(((v + .055) / 1.055) ** 2.4 for v in color) + (1,)
    shader.inputs['Base Color'].default_value = surface.diffuse_color = rgba
    shader.inputs['Roughness'].default_value = roughness
    shader.inputs['Metallic'].default_value = metallic


amend(limestone, (.96, .89, .79))
amend(plaster, (.97, .93, .86))
amend(trim, (.85, .73, .60))
amend(stone, (.89, .84, .75))
amend(roof, (.65, .30, .42))
amend(metal, (.91, .71, .43), .39, .38)
amend(base, (.52, .34, .28))
amend(dark, (.29, .26, .29))
amend(glass, (.64, .84, .84), .28)
amend(blue, (.34, .68, .75), .36)
ivory = material('Pearl highlights', (.98, .94, .84), .66)
bronze = material('Antique gold', (.65, .39, .19), .46, .34)
glass_deep = material('Stained glass deep teal', (.19, .43, .53), .32, 0, .13)
glass_light = material('Stained glass honey blue', (.46, .77, .84), .25, 0, .22)
glass_lilac = material('Stained glass lavender', (.69, .58, .78), .28, 0, .15)
fabric = material('Ivory sailcloth', (.96, .86, .70), .81)
banner = material('Rose silk', (.79, .31, .48), .70)
banner_back = material('Rose silk shadow', (.62, .22, .35), .72)
wood = material('Warm walnut', (.50, .32, .26), .83)
soil = material('Plant bed loam', (.33, .29, .23), .95)
leaf = material('Spring foliage', (.43, .58, .31), .82)
leaf_dark = material('Ivy green', (.26, .44, .30), .79)
petals = [material('Cherry blossom %d' % i, color, .76) for i, color in enumerate(
    [(.78, .43, .57), (.88, .53, .67), (.96, .66, .76), (1, .79, .85), (1, .89, .88)]
)]
roof_tiles = [material('Glazed rose tile %d' % i, color, .48) for i, color in enumerate(
    [(.69, .33, .44), (.75, .38, .49), (.79, .43, .54), (.84, .49, .58)]
)]
core_blue = material('Aether crystal cyan', (.23, .78, .92), .27, 0, .63)
core_light = material('Aether crystal bright facets', (.49, .93, 1), .20, 0, 1.16)
core_dark = material('Aether crystal shade', (.17, .48, .73), .29, 0, .31)
lamp = material('Lantern honey light', (1, .82, .44), .38, 0, .42)
pivots = {}
rng = random.Random(38422)


def discard(*names):
    for name in names:
        obj = model.objects.get(name)
        if obj:
            bpy.data.objects.remove(obj, do_unlink=True)


def sweep(name, points, radius, surface, sides=8, closed=False):
    line = [Vector(p) for p in points]
    vertices = []
    for i, vector in enumerate(line):
        previous = line[i - 1] if closed or i else line[i]
        following = line[(i + 1) % len(line)] if closed or i + 1 < len(line) else line[i]
        tangent = (following - previous).normalized()
        axis = Vector((0, 1, 0)) if abs(tangent.y) < .9 else Vector((0, 0, 1))
        perpendicular = tangent.cross(axis).normalized()
        up = tangent.cross(perpendicular).normalized()
        r = radius if isinstance(radius, (int, float)) else radius[i]
        for j in range(sides):
            theta = math.tau * j / sides
            vertices.append(tuple(vector + r * (perpendicular * math.cos(theta) + up * math.sin(theta))))
    faces = []
    for i in range(len(line) if closed else len(line) - 1):
        a, b = i * sides, ((i + 1) % len(line)) * sides
        faces.extend((a + j, a + (j+1) % sides, b + (j+1) % sides, b + j) for j in range(sides))
    if not closed:
        faces.extend((tuple(reversed(range(sides))), tuple(range(len(vertices)-sides, len(vertices)))))
    return geometry(name, vertices, faces, surface)


def torus(name, x, y, z, radius, thickness, surface, segments=40):
    points = [(x+radius*math.cos(i*math.tau/segments), y, z+radius*math.sin(i*math.tau/segments))
              for i in range(segments)]
    return sweep(name, points, thickness, surface, 7, True)


def wall_point(origin, yaw, u, v, depth=0):
    x, y, z = origin
    return (x+u*math.cos(yaw)+depth*math.sin(yaw), y+v, z-u*math.sin(yaw)+depth*math.cos(yaw))


def arch_profile(width, height):
    w = width / 2
    spring = height - width * .49
    return [(-w, 0)] + [
        (w * math.sin(t * math.pi / 2), spring + (height - spring) * (1 - abs(t)**1.62))
        for t in (i / 8 for i in range(-8, 9))
    ] + [(w, 0)]


def panel(name, origin, yaw, profile, depth, surface):
    n = len(profile)
    points = [wall_point(origin, yaw, u, v, level) for level in (-depth, 0) for u, v in profile]
    faces = [tuple(range(n)), tuple(reversed(range(n, n * 2)))]
    faces.extend((i, i+n, (i+1)%n+n, (i+1)%n) for i in range(n))
    return geometry(name, points, faces, surface)


def tracing(name, origin, yaw, line, radius, surface, depth=.074, closed=False):
    return sweep(name, [wall_point(origin, yaw, u, v, depth) for u, v in line], radius, surface, 7, closed)


def rose_window(name, origin, yaw, radius):
    circle = [(radius*math.cos(i*math.tau/30), radius*math.sin(i*math.tau/30)) for i in range(30)]
    panel(name + ' glass', origin, yaw, circle, .07, glass_deep)
    tracing(name + ' carved rim', origin, yaw, circle, .085, ivory, .033, True)
    tracing(name + ' gilt inner circle', origin, yaw, [(u*.81, v*.81) for u, v in circle], .026, metal, .045, True)
    for i in range(6):
        a = i * math.tau/6
        local = [(math.cos(t*math.tau/15) * radius*.28 + radius*.44, math.sin(t*math.tau/15) * radius*.18) for t in range(15)]
        local = [(u*math.cos(a)-v*math.sin(a), u*math.sin(a)+v*math.cos(a)) for u, v in local]
        pane = tuple(wall_point(origin, yaw, u, v, .015) for u, v in local)
        geometry(name + ' coloured petal %d' % i, pane, [tuple(range(len(pane)))], glass_lilac if i%3==0 else glass_light)
        tracing(name + ' petal tracery %d' % i, origin, yaw, local, .021, metal, .067, True)


def lancet(name, origin, yaw, width, height, deep=False):
    frame = arch_profile(width, height)
    pane_width = width * .81
    pane_height = height * .9
    panel(name + ' jamb', origin, yaw, frame, .15, limestone)
    u, v, w = wall_point(origin, yaw, 0, .045, .032)
    inner = (u, v, w)
    panel(name + ' coloured glass', inner, yaw, arch_profile(pane_width, pane_height), .025, glass_deep)
    tracing(name + ' inner fillet', inner, yaw, arch_profile(pane_width, pane_height), .033, metal, .012, True)
    inner_h, inner_w = pane_height, pane_width
    for side in (-1, 1):
        x = side * inner_w *.23
        line = [(x-inner_w*.13, .12), (x+inner_w*.13, .12), (x+inner_w*.13, inner_h*.59),
                (x, inner_h*.78), (x-inner_w*.13, inner_h*.59)]
        v = tuple(wall_point(inner, yaw, u, y, .014) for u, y in reversed(line))
        geometry(name + ' luminous inset %d' % side, v, [tuple(range(len(v)))], glass_light)
        tracing(name + ' ribs %d' % side, inner, yaw, line, .017 if not deep else .043, metal, .063, True)
    tracing(name + ' central mullion', inner, yaw, [(0, .12), (0, inner_h*.94)], max(.021, width*.015), metal)
    for y in (inner_h*.29, inner_h*.58):
        tracing(name + ' crosspiece %.2f' % y, inner, yaw, [(-inner_w*.47, y), (inner_w*.47, y)], max(.016, width*.011), metal)


def ribbon(name, x, bottom, z, width, height, phase=0):
    raw = [(-width*.5, height), (width*.5, height), (width*.47, .37*height),
           (width*.49, height*.13), (0, 0), (-width*.49, height*.13), (-width*.47, .37*height)]
    pts = [(x+u, bottom+v, z+.035*math.cos(v*6+phase)) for u, v in raw]
    outline = pts + [(u, v, w-.022) for u, v, w in pts]
    n = len(pts)
    geometry(name, outline, [tuple(reversed(range(n))), tuple(range(n,n*2)), *[
        (i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)
    ]], banner)
    for s in (-1, 1):
        sweep(name + ' gold hem ' + str(s), [(x+s*width*.43,bottom+height*.15,z+.04),
             (x+s*width*.45,bottom+height*.38,z+.048), (x+s*width*.45,bottom+height*.94,z+.04)], .018, metal)
    stem = (x, bottom+height*.58, z+.08)
    for i in range(5):
        a = i*math.tau/5
        p = [(math.cos(t*math.tau/12)*width*.076+width*.12, math.sin(t*math.tau/12)*width*.042) for t in range(12)]
        rotated = [(x+math.cos(a)*u-math.sin(a)*v, stem[1]+math.sin(a)*u+math.cos(a)*v,z+.085) for u,v in p]
        geometry(name + ' blossom embroidery %d' % i, rotated, [tuple(range(len(rotated)))], ivory)
    sweep(name + ' crossbar', [(x-width*.68,bottom+height+.02,z), (x+width*.68,bottom+height+.02,z)], .036, metal)


def dressed_roof(name, x, z, r, shoulder, top):
    layers = [(1.105, shoulder+.285), (1.035, shoulder+.47), (.84, shoulder+.82),
              (.65, shoulder+(top-shoulder)*.40), (.43, shoulder+(top-shoulder)*.67),
              (.24, top-.36), (.06, top)]
    drum(name+' curved roof', x, z, r, layers, roof, 32)
    def radius_at(y):
        for (a, lo), (b, hi) in zip(layers, layers[1:]):
            if y <= hi:
                return r * (a + (b-a)*(y-lo)/(hi-lo))
        return layers[-1][0] * r

    first = shoulder+.43
    courses = max(5, round((top-first)/.59))
    columns = 20 if r > 2.3 else 16
    for group, surface in enumerate(roof_tiles):
        points, faces = [], []
        for row in range(courses):
            rise = (top-first-.10)/courses
            y = first + rise * row
            for col in range(columns):
                if (col*11 + row*5 + (col*row)%3) % len(roof_tiles) != group:
                    continue
                a = math.tau * (col + .5*(row%2)) / columns
                half = math.pi / columns * .94
                profile = [(a-half,y+.09), (a,y-.003), (a+half,y+.09), (a+half,y+rise*.92),
                           (a,y+rise*.92), (a-half,y+rise*.92)]
                top_radius = .027
                k = len(points)
                for angle, level in profile:
                    radius = radius_at(level) + top_radius
                    points.append((x+math.cos(angle)*radius, level, z+math.sin(angle)*radius))
                faces.extend([(k,k+5,k+4,k+1), (k+1,k+4,k+3,k+2)])
        obj = geometry(name+' scale shingles '+str(group), points, faces, surface)
        obj['open_surface'] = True
    torus(name+' bronze eave edge', x, shoulder+.34, z, r*1.108, .066 if r>2.3 else .044, metal, 40)
    drum(name+' crown finial', x, z, r*.115, [(1.1,top-.04), (.63,top+.25), (1,top+.37), (.51,top+.59), (.12,top+.77)], metal, 12)


TOWERS = [
    ('High keep', 0, -10.4, 3.18, 12.3, 18.1),
    ('Left gate tower', -5.25, -6.52, 1.52, 6.6, 10.5),
    ('Right gate tower', 5.25, -6.52, 1.52, 6.6, 10.5),
    ('West pavilion tower', -14.7, -7.35, 2.05, 5.4, 8.3),
    ('West bridge turret', -10.2, -9.8, 1.52, 7.1, 10),
    ('East rear turret', 9.1, -10.9, 1.7, 6.9, 10.6),
    ('Rear gallery turret', -6.8, -11.9, 1.38, 7.3, 10.5),
]
for i, (name, x, z, r, shoulder, top) in enumerate(TOWERS):
    discard(name+' roof', name+' finial')
    dressed_roof(name, x, z, r, shoulder, top)
    for y in (.36, shoulder*.41, shoulder-.45):
        drum(name+' limestone belt %.2f' % y, x, z, r,
             [(1.004,y-.095), (1.064,y-.05), (1.064,y+.04), (1.006,y+.08)], ivory, 20)
    for az in (0, math.pi/2, math.pi, -math.pi/2):
        normal = (.94 if i == 0 else .997) * r
        wx = x + math.sin(az)*normal
        wz = z + math.cos(az)*normal
        lancet(name+' upper lantern '+str(az), (wx, shoulder-.45-(2.46 if i==0 else 2.04), wz),
               az, r*.58, 2.23 if i==0 else 1.83)
        if i and az in (0, math.pi):
            lancet(name+' lower window '+str(az), (wx, .67, wz), az, r*.46, 1.44)
    for j in range(14):
        a = j*math.tau/14
        px, pz = x+math.cos(a)*r*1.034, z+math.sin(a)*r*1.034
        drum(name+' eave bracket %02d' % j, px, pz, r*.062,
             [(.55,shoulder-.31), (1,shoulder-.15), (.9,shoulder+.02)], ivory, 7)

discard('Recessed entrance', 'Gate side lancet -2.92', 'Gate side lancet 2.92')
lancet('Grand gate', (0,.42,-7.047), 0, 3.92, 5.69, True)
tracing('Grand gate outer moulding', (0,.26,-7.11), 0, arch_profile(4.43,6.14), .103, ivory, .071)
rose_window('Grand gate rosette', (0,6.86,-7.205), 0, .64)
for sign in (-1, 1):
    side = 'east' if sign > 0 else 'west'
    x = sign*2.75
    block(side+' gate pilaster', x, -8.26, .37, .65, .28, 7.3, limestone)
    block(side+' pilaster front capital', x, -8.26, .55, .80, 7.1, 7.38, ivory)
    lancet(side+' palace lancet', (sign*3.04,4.35,-8.63), 0, .79, 2.17)
    ribbon(side+' entry standard', sign*3.22, 2.18, -7.88, .65, 2.72)
    for i in range(8):
        z = -8.65 - i*.54
        block(side+' palace side cornice tooth '+str(i), sign*6.46, z, .29,.22,8.16,8.61,ivory)
for i, x in enumerate([-4.52,-2.75,-.95,.95,2.75,4.52]):
    lancet('Back gallery window '+str(i),(x,4.8,-13.31), math.pi, .93, 2.4)
    block('Back gallery sill '+str(i),x,-13.3,1.21,.23,4.74,4.89,ivory)
for sign in (-1,1):
    block('Palace paired roof apron '+str(sign), sign*3.62,-10.95,4.62,4.1,8.89,9.05,stone)
    block('Crest rail '+str(sign), sign*6.19,-10.98,.23,4.05,9.03,9.38,limestone)


def rail(name, start, end, y=0, height=.82):
    length = math.dist(start, end)
    uv = ((end[0]-start[0])/length, (end[1]-start[1])/length)
    x1, z1 = start[0]+uv[0]*.16, start[1]+uv[1]*.16
    x2, z2 = end[0]-uv[0]*.16, end[1]-uv[1]*.16
    def point(t, dy):
        return (x1+(x2-x1)*t, y+dy, z1+(z2-z1)*t)
    def beam(label, width, lo, hi, surface):
        dx, dz = -uv[1]*width/2, uv[0]*width/2
        outline = [(x1+dx,z1+dz), (x2+dx,z2+dz), (x2-dx,z2-dz), (x1-dx,z1-dz)]
        loft(name + label, outline, [(1,y+lo),(1,y+hi)], surface)
    beam(' plinth', .28, -.02, .17, trim)
    beam(' upper coping', .26, height-.12, height, limestone)
    beam(' gilt coping', .17, height+.006, height+.029, metal)
    count = max(2, round(length/.62))
    for i in range(count):
        x, _, z = point((i+.5)/count, 0)
        h = height-.247
        drum(name+' turned baluster '+str(i), x, z, .113,
             [(1.26,y+.162), (.61,y+.162+h*.19), (.86,y+.162+h*.42), (1.02,y+.162+h*.58),
              (.61,y+.162+h*.79), (1.16,y+height-.085)], ivory, 8)


def rail_post(name, x, z, y=0, cap=.95):
    block(name+' plinth', x,z,.34,.34,y-.012,y+.17,trim)
    block(name+' shaft', x,z,.23,.23,y+.145,y+cap-.11,limestone)
    drum(name+' brass cap', x,z,.205,[(1,y+cap-.15),(1,y+cap-.075),(.57,y+cap+.02),(.08,y+cap+.08)],metal,8)


for i, a in enumerate(deck):
    b = deck[(i+1) % len(deck)]
    discard('Deck parapet %02d' % i)
    if i == 0:
        discard('Forecourt rail left', 'Forecourt rail right')
        rail('Landing approach rail west', a, (-2.63,12.5))
        rail('Landing approach rail east', (2.63,12.5), b)
        for x in (-2.62, 2.62):
            rail_post('Apron entry post '+str(x), x,12.5)
    else:
        discard('West overlook surround' if i == 10 else '')
        rail('Island perimeter %02d' % i, a, b, height=.77)
    rail_post('Perimeter corner %02d' % i, *a)
for j in (0, 1):
    z = -.95 if j == 0 else 4.6
    discard('Terrace parapet %s' % z)
    rail('Terrace side '+str(j), (-19.17,z), (-16.24,z), y=.9, height=.64)
rail('Terrace west viewing rail', (-19.17,-.95), (-19.17,4.6), y=.9, height=.61)
for j, z in enumerate([-.95,4.6]):
    rail_post('Terrace corner pillar '+str(j),-19.17,z,.9,.75)

for i, a in enumerate(ring(0,15.6,3.43,3.43,16)):
    if i in (2,3,4,5):
        continue
    p = ring(0,15.6,3.43,3.43,16)
    discard('Launch rim %02d' % i)
    rail('Bow dock rail '+str(i), a,p[(i+1)%16], height=.62)
    rail_post('Bow dock post '+str(i), *a, cap=.72)
for radius in (1.73, 2.88, 3.08):
    torus('Bow dock compass ring %.2f' % radius, 0,.009,15.6,radius,.023 if radius < 2 else .013,metal,64)
for i in range(8):
    a=i*math.tau/8
    center=(0,.019,15.6)
    def tick(distance, angle):
        return (center[0]+distance*math.cos(angle),center[1],center[2]+distance*math.sin(angle))
    geometry('Dock compass petal %d' % i, [tick(.18,a),tick(.73,a-.16),tick(1.55,a),tick(.73,a+.16)],
             [(0,3,2,1)], banner if i%2 else metal)


for name, x1, x2, z, top, n in [
    ('West',-13.9,-6,-8.2,5.2,3), ('East',6,12.2,-8.35,4.8,2),
]:
    rail(name+' arcade balcony', (x1,z+.5),(x2,z+.5), y=top+.29, height=.49)
    for i in range(n):
        span=(x2-x1)/n
        x=x1+(i+.5)*span
        for off in (-1,1):
            line = [(x+math.cos(math.pi*j/12)*span*.468,
                     top-1.63+math.sin(math.pi*j/12)*1.36, z+off*.393) for j in range(13)]
            sweep(name+' open vault bead %d-%d' % (i,off), line,.068,ivory)
        block(name+' arch keystone '+str(i), x,z+.395,.24,.14,top-.35,top+.03,metal)
    ribbon(name+' arcade rose banner',(x1+x2)/2,top-2.25,z+.61,.67,1.61,1)


# Narrow bronze glazing bars reference the real shell, so the interactive panes still use one material.
section = [(-2.95,.285),(-2.95,2.25),(-2.55,3.35),(-1.47,4.27),(0,4.65),
           (1.47,4.27),(2.55,3.35),(2.95,2.25),(2.95,.285)]
for i in range(4):
    z=-1.775-i*1.65
    curve=[(13.9+x,y,z) for x,y in section]
    sweep('Conservatory intermediate mullion '+str(i),curve,.032,metal)
for i, (x,y) in enumerate(section[1:-1]):
    sweep('Conservatory longitudinal glazing bar '+str(i),[(13.9+x,y,-.881),(13.9+x,y,-7.65)],.040,metal)
for i, x in enumerate([-2.4,-1.62,-.79,.79,1.62,2.4]):
    roof_line=2.22+(4.65-2.22)*math.sqrt(1-(x/2.96)**2)
    for z in (-.877,-7.659):
        sweep('Conservatory face upright %d %.3f' % (i,z),[(13.9+x,.27,z),(13.9+x,roof_line,z)],.027,metal)
for z in (-.884,-7.673):
    sweep('Conservatory glazing transom %.3f' % z,[(10.97,1.56,z),(16.83,1.56,z)],.033,metal)
for side in (-1,1):
    x = 13.9+side*2.96
    sweep('Conservatory stone plinth bead '+str(side), [(x,.305,-.93),(x,.305,-7.61)],.063,ivory)
    sweep('Conservatory panel waist '+str(side), [(x,1.56,-.94),(x,1.56,-7.62)],.035,metal)


def ellipsoid_bundle(name, ellipsoids, surface, meridians=9, latitude=5):
    points, faces = [], []
    for x,y,z,sx,sy,sz,a in ellipsoids:
        k=len(points)
        points.append((x,y+sy,z))
        for j in range(1,latitude):
            ang=math.pi*j/latitude
            for i in range(meridians):
                az=i*math.tau/meridians
                px=sx*math.sin(ang)*math.cos(az)
                pz=sz*math.sin(ang)*math.sin(az)
                points.append((x+px*math.cos(a)-pz*math.sin(a),y+sy*math.cos(ang),z+px*math.sin(a)+pz*math.cos(a)))
        end=len(points)
        points.append((x,y-sy,z))
        for i in range(meridians):
            q=(i+1)%meridians
            faces.append((k,k+1+q,k+1+i))
            for j in range(latitude-2):
                k1=k+1+j*meridians
                k2=k1+meridians
                faces.append((k1+i,k1+q,k2+q,k2+i))
            k1=end-meridians
            faces.append((k1+i,k1+q,end))
    obj=geometry(name,points,faces,surface)
    for face in obj.data.polygons:
        face.use_smooth = True
    return obj


def blossom_clusters(name, placements, surfaces):
    for m, surface in enumerate(surfaces):
        points, faces = [], []
        for x, y, z, scale, rot, color in placements:
            if color != m:
                continue
            # A folded five-lobed paper flower. Two face slopes catch sunlight separately.
            k = len(points)
            points.append((x,y-scale*.19,z))
            for j in range(10):
                phase=j*math.tau/10+rot
                distance=scale*(1 if j%2==0 else .57)
                points.append((x+math.cos(phase)*distance,y+(.13 if j%2==0 else -.09)*scale,z+math.sin(phase)*distance))
            faces.extend((k,k+1+(j+1)%10,k+1+j) for j in range(10))
        if faces:
            obj = geometry(name+' tint '+str(m),points,faces,surface)
            obj['open_surface'] = True


for i,(x,z) in enumerate([(-10.6,6.45),(10.4,5.8),(-9,-4.75),(16.05,2.75)]):
    discard('Cherry trunk %d' % i,'Canopy placeholder %d' % i)
    bend=rng.choice((-1,1))
    name='Sakura %02d' % i
    sweep(name+' bark trunk',[(x,0,z),(x+.08*bend,.91,z+.055),(x+.22*bend,1.61,z-.02),(x+.09*bend,2.68,z+.13)],
          [.24,.165,.126,.06],wood,10)
    clusters=[]
    for j in range(10):
        a=j*2.399963+i*.9
        spread=1.02+rng.uniform(-.1,.48)
        y=2.83+(j%3)*.33+rng.uniform(-.1,.1)
        if j == 9:
            spread=.34
            y=3.70
        dx=math.cos(a)*spread
        dz=math.sin(a)*spread
        cx,cz=x+dx,z+dz
        sweep(name+' branch '+str(j),[(x+.14*bend,1.5+(j%3)*.27,z), (x+dx*.52,y-.57,z+dz*.44), (cx,y-.16,cz)],
              [.085,.052,.024],wood,7)
        clusters.append((cx,y,cz,rng.uniform(.45,.69),rng.uniform(.29,.44),rng.uniform(.47,.67),a))
    for color in range(3):
        ellipsoid_bundle(name+' blossom masses '+str(color), [p for j,p in enumerate(clusters) if j%3==color], petals[color], 10,5)
    buds=[]
    for cx,y,cz,sx,sy,sz,a in clusters:
        for j in range(38):
            ang=j*2.399963+a
            direction=1-2*(j+.5)/38
            r=math.sqrt(1-direction**2)
            buds.append((cx+math.cos(ang)*sx*r*.99,y+direction*sy*1.06,cz+math.sin(ang)*sz*r*.99,
                         rng.uniform(.094,.173),rng.random()*math.tau,rng.choices(range(5),[1,2,3,4,2])[0]))
    blossom_clusters(name+' individual blossom clusters',buds,petals)


for i, (x,y,z) in enumerate([(-13.7,5.7,-7.62),(-10.8,5.6,-7.63),(-7.85,5.57,-7.63),
                              (7.1,5.24,-7.76),(10.4,5.24,-7.77),(-2.4,7.2,-7.88),
                              (3.39,7.2,-8.42),(12.95,2.4,-.81),(15.02,2.29,-.84)]):
    wisteria=[]
    ivy=[]
    for j in range(4):
        height=.67 + j%3*.24 + rng.random()*.16
        xx=x+(j-1.5)*.26
        stem=[(xx+.14*math.sin(t*.87+i+j),y-t*height/8,z+.07*math.sin(t*.54+j)) for t in range(9)]
        sweep('Hanging vine %d-%d' % (i,j),stem,.026,leaf_dark,6)
        for n, (u,v,w) in enumerate(stem):
            s=.105-n*.006
            ivy.append((u+(.085 if n%2==0 else -.081),v+.025,w,s,.052,s*.83,(n+j)*.45))
            if n>1:
                wisteria.append((u,v-.025,w+.064,s*.62,s*.8,s*.56,(n+j)*.72))
    if ivy:
        ellipsoid_bundle('Ivy spiral %d' % i,ivy,leaf,6,4)
        ellipsoid_bundle('Wisteria racemes %d' % i,wisteria,glass_lilac if i%3 else petals[1],6,4)


for i, (x,z) in enumerate([(8.225,-4.125),(-8.475,5.525)]):
    discard('Raised flower bed %d' % i,'Flower bed planting %d' % i)
    block('Planter sculpted stone base '+str(i),x,z,2.75,1.34,-.01,.19,trim)
    block('Planter sculpted body '+str(i),x,z,2.62,1.21,.16,.54,limestone)
    block('Planter dark soil '+str(i),x,z,2.44,1.04,.52,.65,soil)
    for sign in (-1,1):
        sweep('Planter carved rim %d %d' % (i,sign),[(x-1.29,.57,z+sign*.627),(x+1.29,.57,z+sign*.627)],.052,ivory,7)
    greens=[]
    decorations=[]
    for j in range(27):
        px=x+rng.uniform(-1.18,1.18)
        pz=z+rng.uniform(-.47,.47)
        greens.append((px,.64,pz,.19,.11,.135,rng.random()*math.tau))
        if i == 1 or j%3 != 0:
            high=.71+rng.uniform(0,.19)
            decorations.append((px,high,pz,.09+rng.random()*.044,rng.random()*math.tau,j%5))
    ellipsoid_bundle('Planter soft leaves '+str(i),greens,leaf,7,4)
    blossom_clusters('Planter seasonal blossom '+str(i),decorations,petals)
for i, (x,z) in enumerate([(-8.65,3.725),(7.95,6.225)]):
    discard('Bench seat %d' % i, 'Bench back %d' % i)
    for j in range(4):
        block('Walnut seat lath %d %d' % (i,j), x,z+(.11*j-.167),2.28,.094,.43,.52,wood)
    for j in range(3):
        block('Walnut back lath %d %d' % (i,j),x,z-.25,2.24,.091,.664+.103*j,.739+.103*j,wood)
    for a in (-.94,.94):
        sweep('Bronze seat arm %d %.2f' % (i,a), [(x+a,.42,z+.18),(x+a,.69,z+.18),
              (x+a,.79,z+.073),(x+a,.82,z-.26),(x+a,.47,z-.26)],.045,bronze,8)
for i in range(6):
    y=.27+i*.06
    r=1.101+(i%2)*.015
    torus('Fountain carved belt '+str(i),9.5,y,2,r,.022,ivory if i%3 else metal,36)
for y,r in [(.576,.982),(.64,.923),(1.25,.253),(1.356,.327)]:
    torus('Fountain bead %.3f' % y,9.5,y,2,r,.026,metal,32)
for i in range(12):
    a=i*math.tau/12
    x=9.5+1.12*math.cos(a)
    z=2+1.12*math.sin(a)
    ellipsoid_bundle('Fountain seal '+str(i),[(x,.425,z,.049,.086,.048,a)],metal,8,5)


def lantern(name, point):
    x,y,z=point
    drum(name+' lower collar',x,z,.188,[(.66,y),(1,y+.06),(.94,y+.14)],bronze,8)
    drum(name+' warm pane',x,z,.132,[(.88,y+.125),(1,y+.21),(.94,y+.43)],lamp,6)
    drum(name+' plated cap',x,z,.19,[(.94,y+.422),(1,y+.49),(.24,y+.63)],metal,8)
    for i in range(6):
        a=i*math.tau/6
        px,pz=x+.131*math.cos(a),z+.131*math.sin(a)
        sweep(name+' upright '+str(i),[(px,y+.13,pz),(px,y+.455,pz)],.018,bronze,6)


for x,z in [(-14.93,12.45),(14.93,12.45),(-18.95,-9.6),(17.15,-11.9),(-18.95,4.60),(2.63,12.50),(-2.63,12.50)]:
    lantern('Perimeter lantern %.2f %.2f' % (x,z),(x,.96 if z==12.5 else .81,z))
for s in (-1,1):
    x=s*2.25
    sweep('Gate lantern wall arm '+str(s), [(x,2.53,-7.20),(x,2.49,-6.98),(x,2.28,-6.86)],.049,bronze)
    lantern('Gate hanging lantern '+str(s),(x,1.66,-6.86))

# The deck keeps an unobstructed lawn. Detail is confined to its narrow planted edges.
patches=[]
for i in range(146):
    side=rng.randrange(4)
    if side<2:
        x=rng.uniform(-5.96,5.96)
        z=(-3.5+rng.uniform(.03,.28)) if side==0 else (5.5-rng.uniform(.04,.23))
        if abs(x)<2.25 and z>4.7:
            continue
    else:
        x=(-6+rng.uniform(.02,.34)) if side==2 else (6-rng.uniform(.02,.31))
        z=rng.uniform(-3.43,5.42)
    patches.append((x,rng.uniform(.013,.042),z,rng.uniform(.043,.086),rng.random()*math.tau,rng.randrange(5)))
blossom_clusters('Lawn edge wildflowers',patches,(leaf,leaf_dark,ivory,petals[2],petals[4]))


for scale, y, label in [(1.017,-.65,'Crown line'),(.976,-1.59,'Copper ribbon'),(.912,-3.04,'Belly ribbon'),(.751,-5.12,'Lower rib landing')]:
    route=[(x*scale, y, z*scale) for x,z in deck]
    sweep('Hull molding '+label,route,.081,metal if y>-4 else bronze,8,True)
for i, (x,z) in enumerate(deck):
    sweep('Cast hull vertical rib %d' % i,[(x*1.012,-.65,z*1.012),(x*.969,-1.85,z*.969),
          (x*.902,-3.18,z*.902),(x*.779,-4.55,z*.779),(x*.638,-5.83,z*.638)],
          [.14,.135,.15,.115,.086],bronze,9)
    drum('Hull stud '+str(i),x*.945,z*.945,.16,[(1,-2.42),(.64,-2.1)],metal,8)
for x,z in [(-11.4,5),(11.4,5),(-11.4,-6.5),(11.4,-6.5)]:
    for y,r in [(-7.18,1.70),(-6.16,2.063),(-5.77,2.018),(-4.6,1.5)]:
        torus('Suspended engine band %.1f %.1f %.2f' % (x,z,y),x,y,z,r,.066,metal,32)
    for i in range(8):
        a=i*math.tau/8
        def at(r,y):
            return (x+r*math.cos(a),y,z+r*math.sin(a))
        sweep('Gondola safety rib', [at(.89,-4.45),at(1.59,-4.78),at(2.09,-5.83),
              at(1.99,-6.34),at(1.51,-7.14),at(.63,-7.73)],.068,bronze,8)
    drum('Engine crystal nozzle',x,z,.69,[(.30,-8.12),(.88,-7.84),(1,-7.63)],core_blue,12)

discard('Core top frame','Energy core massing','Core lower frame')
drum('Crystal crown engineering mount',0,2.25,3.9,[(.67,-6.32),(1,-6.05),(1,-5.39)],bronze,36)
for y,r in [(-6.04,4.15),(-6.56,3.81),(-9.73,2.23),(-10.41,1.21)]:
    torus('Core cage fixed ring %.2f' % y,0,y,2.25,r,.124,metal,52)
for i in range(8):
    a=i*math.tau/8+.14
    points=[(r*math.cos(a),y,2.25+r*math.sin(a)) for r,y in [(3.7,-5.84),(3.82,-6.60),(3.41,-8.46),
             (2.17,-9.83),(1.14,-10.43),(.51,-11.03)]]
    sweep('Core cage arm '+str(i),points,[.16,.15,.13,.12,.105,.095],metal)
for i,(x,z,r,bottom,top,surface) in enumerate([
    (0,2.25,1.79,-11.24,-6.51,core_blue),(-1.36,2.04,.93,-9.66,-6.97,core_light),
    (1.36,2.54,.98,-9.78,-6.91,core_light),(.55,3.74,1.02,-9.32,-6.85,core_dark),
    (-.34,.62,.96,-9.47,-7.21,core_dark),
]):
    middle=(bottom+top)*.51
    outline=ring(x,z,r,r,7)
    loft('Aether prism '+str(i),outline,[(.025,bottom),(1,middle),(.68,top-.59),(.035,top)],surface,center=(x,z))
drum('Core bronze keel point',0,2.25,.61,[(.05,-11.37),(.45,-11.29),(1,-11.05),(.65,-10.85)],bronze,12)
pivots['CORE_GIMBAL'] = (0,-8.38,2.25)
for y,r in [(-8.58,3.48),(-8.29,3.60),(-8.15,3.58)]:
    ring_part=torus('Aether rotating engraved band %.2f' % y,0,y,2.25,r,.077,metal,56)
    ring_part['art_motion']='CORE_GIMBAL'
for i in range(12):
    a=i*math.tau/12
    x,z=3.58*math.cos(a),2.25+3.58*math.sin(a)
    shard=drum('Gimbal inset bead '+str(i),x,z,.13,[(.4,-8.53),(1,-8.41),(.55,-8.24)],core_light,8)
    shard['art_motion']='CORE_GIMBAL'


def sail_mesh(side, sign):
    sail_points=[]
    sail_faces=[]
    wide, deep = 6, 9
    for j in range(deep):
        v=j/(deep-1)
        for i in range(wide):
            u=i/(wide-1)
            x=sign*(11.10+6.8*u+1.12*math.sin(math.pi*v)*u)
            z=-4.4+8.44*v-(1.31+1.24*v)*u
            y=-3.57-1.8*v+.17*u-1.06*math.sin(math.pi*u)*math.sin(math.pi*v)
            sail_points.append((x,y,z))
    for j in range(deep-1):
        for i in range(wide-1):
            k=j*wide+i
            sail_faces.append((k,k+wide,k+wide+1,k+1))
    geometry(side+' rigged underwing fabric',sail_points,sail_faces,fabric)
    for row in (0,deep-1):
        sweep(side+' sail horizontal spar '+str(row),sail_points[row*wide:(row+1)*wide],.059,metal)
    for i in (0,wide-1):
        sweep(side+' sail edge cord '+str(i),sail_points[i::wide],.045,metal)
    for i,j in [(1,4),(2,3),(2,4),(2,5),(3,4)]:
        x,y,z=sail_points[j*wide+i]
        petal=[(x+math.cos(a*math.tau/14)*.27,y-.025+math.sin(a*math.tau/14)*.038,z+math.sin(a*math.tau/14)*.16)
               for a in range(14)]
        geometry(side+' sail embroidered floret '+str(i)+' '+str(j),petal,[tuple(range(len(petal)))],banner_back)


for sign,side in [(-1,'port'),(1,'starboard')]:
    group='ROTOR_'+side.upper()
    discard(side+' propeller hub',side+' sail silhouette',*[side+' propeller blade %d'%j for j in range(5)])
    pivot=(sign*20.32,-2.3,.06)
    pivots[group]=pivot
    x,y,z=pivot
    shaft=drum(side+' balanced hub',0,0,.53,[(.59,-.61),(1,-.43),(1,.41),(.52,.60)],bronze,16)
    shaft.location=xyz(*pivot)
    shaft.rotation_euler.y=math.pi/2
    shaft['art_motion']=group
    for j in range(5):
        a=j*math.tau/5
        def blade_point(rad, w, ax):
            return (x+sign*ax, y+rad*math.cos(a)-w*math.sin(a), z+rad*math.sin(a)+w*math.cos(a))
        rows=[(.39,-.11,.12,-.04),(.73,-.18,.27,.03),(1.35,-.26,.47,.16),
              (1.91,-.26,.44,.21),(2.44,-.32,.15,.16),(2.61,-.33,-.22,.08)]
        points=[blade_point(rad,w,ax+lift) for lift in (-.026,.026) for rad,left,right,ax in rows for w in (left,right)]
        n=len(rows)*2
        f=[]
        for k in range(0,n-2,2):
            f.extend([(k,k+2,k+3,k+1),(k+n,k+n+1,k+n+3,k+n+2)])
        perimeter=[0,*range(2,n,2),*range(n-1,0,-2)]
        f.extend((i,i+n,j+n,j) for i,j in zip(perimeter,perimeter[1:]+perimeter[:1]))
        geometry(side+' sail propeller blade '+str(j),points,f,fabric)['art_motion']=group
        for k in (0,1):
            frame=[blade_point(rad,(left,right)[k],ax) for rad,left,right,ax in rows]
            sweep(side+' propeller frame '+str(j)+' '+str(k),frame,.038,metal,7)['art_motion']=group
    sail_mesh(side,sign)

# The weathervane and tower pennants stay within the approved flight envelope.
sweep('High keep weather vane arm',[(-.70,18.68,-10.4),(.74,18.68,-10.4)],.035,metal,7)
panel('Weather vane arrow',(.46,18.68,-10.346),0,[(0,-.12),(.39,0),(0,.121)],.052,metal)
for i,(x,z,top,span) in enumerate([(-5.25,-6.52,10.5,1.7),(5.25,-6.52,10.5,1.77),
                                  (9.1,-10.9,10.6,1.41),(0,-10.4,18.1,2.66)]):
    edge=[(x+span*t,top+.51-.44*t-.105*math.sin(t*math.tau),z+.32*t+.14*math.sin(t*math.tau))
          for t in (j/12 for j in range(13))]
    points=edge+[(u,v-.41*(1-j/12)-.07,w) for j,(u,v,w) in enumerate(edge)]
    faces=[(j,j+1,j+14,j+13) for j in range(12)]
    geometry('Windblown rose pennant '+str(i),points,faces,banner)
    sweep('Rose pennant hem '+str(i),edge,.014,metal,6)


uv_spacing={}


def tiled_surface(surface, color, mode, spacing):
    size = 256
    axis = np.arange(size, dtype='float32') / size
    u,v = np.meshgrid(axis,axis)
    prng = np.random.default_rng(6197)
    grain = prng.uniform(-1,1,size=(size,size))
    grain = grain*.019 + np.sin(u*math.tau*5+np.cos(v*math.tau*3))*.009
    grain += np.cos(v*math.tau*7+np.sin(u*math.tau*3))*.011
    if mode == 'stone':
        cell_u = u * 3 + np.floor(v*5)%2*.5
        cell_v = v * 5
        tile = (np.floor(cell_u)*13+np.floor(cell_v)*31)%7
        gap = np.minimum(np.minimum(cell_u%1,1-cell_u%1),np.minimum(cell_v%1,1-cell_v%1))
        grain += (tile-3)*.008 - np.maximum(0,1-gap/.032)*.16
    elif mode == 'grass':
        grain += .027*np.sin(u*math.tau*24+np.sin(v*math.tau*5)*2)*np.cos(v*math.tau*15)
    pixels=np.ones((size,size,4),dtype=np.float32)
    for c in range(3):
        pixels[:,:,c] = np.clip(color[c]+grain*(1 if c!=1 else .86),0,1)
    image=bpy.data.images.new(surface.name+' repeating texture',width=size,height=size,alpha=False)
    image.pixels.foreach_set(pixels.ravel())
    image.pack()
    nodes=surface.node_tree.nodes
    texture=nodes.new('ShaderNodeTexImage')
    texture.image=image
    texture.extension='REPEAT'
    surface.node_tree.links.new(texture.outputs['Color'], nodes.get('Principled BSDF').inputs['Base Color'])
    uv_spacing[surface.name]=spacing


def apply_surface_uv(obj, surface):
    scale=uv_spacing.get(surface.name)
    if scale is None:
        return
    uv=obj.data.uv_layers.new(name='Surface')
    world=obj.matrix_world
    points=[world@v.co for v in obj.data.vertices]
    for face in obj.data.polygons:
        if abs(face.normal.z) > .70:
            a, b = 0, 1
        else:
            a, b = (1,2) if abs(face.normal.x) > abs(face.normal.y) else (0,2)
        for k in face.loop_indices:
            p=points[obj.data.loops[k].vertex_index]
            uv.uv[k].vector=(p[a]/scale, p[b]/scale)


tiled_surface(stone,(.89,.84,.75),'stone',2.48)
tiled_surface(plaster,(.961,.922,.851),'grain',2.1)
tiled_surface(base,(.53,.37,.31),'grain',1.7)
for i, color in enumerate([(.47,.61,.31),(.49,.625,.32),(.485,.618,.315),(.50,.632,.323)]):
    meadow=bpy.data.materials['Meadow %d' % i]
    amend(meadow,color,.95)
    tiled_surface(meadow,color,'grass',1.7)

bpy.context.view_layer.update()
for piece in model.objects:
    apply_surface_uv(piece, piece.data.materials[0])

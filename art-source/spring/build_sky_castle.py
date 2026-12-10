"""Generate the steam-castle massing, or pass -- --blockout for the original study."""
import json
import math
import sys
from pathlib import Path
from runpy import run_path

import bpy
import bmesh
from mathutils import Matrix, Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
SOURCE = Path(__file__).resolve().parent
PUBLIC = SOURCE.parents[1] / 'public' / 'models' / 'spring'
PUBLIC.mkdir(parents=True, exist_ok=True)
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
full_draft = '--full-draft' in args
blockout_only = '--blockout' in args
boilerplate = 'spring-sky-castle'
asset_name = boilerplate + ('-blockout' if blockout_only else '-draft' if full_draft else '-terraced-blockout')
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'


def collection(name):
    result = bpy.data.collections.new(name)
    scene.collection.children.link(result)
    return result


model = collection('SKY_CASTLE')
floors = collection('NAV_FLOORS')
walls = collection('NAV_WALLS')
anchors = collection('INTERACTION_ANCHORS')
flight = collection('FLIGHT_PATH_ANCHORS')
review = collection('REVIEW_CAMERAS')


def xyz(x, y, z):
    return (x, -z, y)


# The narrower hull keeps a longer approach to the bow. Geometry and its
# collision and interaction anchors are laid out in the same coordinate space.
HULL_WIDTH = .52
HULL_LENGTH = 1.51
# The undercarriage study uses its original metre-space proportions below the deck.
CARRIAGE_SCALE_X = HULL_WIDTH / .73
CARRIAGE_SCALE_Z = HULL_LENGTH / 1.23
LAWN_BOUNDS = (-2.60, 2.60, -2.82, 3.83)
LAWN_HEIGHT = .024
COURT_PLANTERS = [(-2.64, -3.63, .69, .42), (2.61, 4.12, .72, .43)]
LEFT_TREE_POD = (-6.85, 3.27, .9, .78)
CROWN_TREE_POD = (4.58, -10.15, 8.18)
FLOWER_BED = (14.82, .75, 1.38)
FLOWER_BED_SIZE = (1.41, 1.98)


def hull_layout(x, y, z):
    return (x * HULL_WIDTH, y, z * HULL_LENGTH)


def material(name, color, roughness=.87, metallic=0, emission=0):
    result = bpy.data.materials.new(name)
    rgba = tuple(((v + .055) / 1.055) ** 2.4 if v > .04045 else v / 12.92 for v in color) + (1,)
    result.diffuse_color = rgba
    shader = result.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = rgba
    shader.inputs['Roughness'].default_value = roughness
    shader.inputs['Metallic'].default_value = metallic
    if emission:
        shader.inputs['Emission Color'].default_value = rgba
        shader.inputs['Emission Strength'].default_value = emission
    return result


limestone = material('Ivory massing', (.87, .82, .73))
trim = material('Warm stone edges', (.72, .62, .49))
stone = material('Paving', (.78, .73, .64))
plaster = material('Wall faces', (.94, .89, .80))
roof = material('Rose roof massing', (.68, .39, .43))
base = material('Hull', (.46, .40, .37))
dark = material('Hull framework', (.34, .30, .31))
metal = material('Muted brass', (.65, .51, .33))
blue = material('Glass and core massing', (.52, .74, .77))
glass = material('Conservatory glass', (.59, .79, .79))
pink = material('Canopy massing', (.82, .56, .65))
leaves = material('Planter massing', (.56, .65, .38))
greens = [material('Meadow %d' % i, color) for i, color in enumerate((
    (.55, .68, .40), (.57, .69, .42), (.56, .69, .41), (.58, .70, .43),
))]


def geometry(name, points, polygons, surface=None, target=model):
    data = bpy.data.meshes.new(name)
    data.from_pydata([xyz(*point) for point in points], [], polygons)
    if len(polygons) > 1 and target in (model, walls):
        mesh = bmesh.new()
        mesh.from_mesh(data)
        bmesh.ops.recalc_face_normals(mesh, faces=list(mesh.faces))
        mesh.to_mesh(data)
        mesh.free()
    data.update()
    obj = bpy.data.objects.new(name, data)
    target.objects.link(obj)
    if surface:
        data.materials.append(surface)
    return obj


def block(name, x, z, w, d, low, high, surface, target=model):
    outline = [(x-w/2, z+d/2), (x+w/2, z+d/2), (x+w/2, z-d/2), (x-w/2, z-d/2)]
    return loft(name, outline, [(1, low), (1, high)], surface, target, center=(x, z))


def loft(name, outline, layers, surface, target=model, center=(0, 0)):
    cx, cz = center
    n = len(outline)
    points = [(cx+(x-cx)*scale, y, cz+(z-cz)*scale) for scale, y in layers for x, z in outline]
    faces = [tuple(reversed(range(n)))]
    for row in range(len(layers)-1):
        a, b = row*n, (row+1)*n
        faces.extend((a+i, a+(i+1)%n, b+(i+1)%n, b+i) for i in range(n))
    faces.append(tuple(range(len(points)-n, len(points))))
    return geometry(name, points, faces, surface, target)


def ring(x, z, rx, rz, n=16):
    return [(x+math.cos(i*math.tau/n)*rx, z-math.sin(i*math.tau/n)*rz) for i in range(n)]


def drum(name, x, z, radius, layers, surface, n=16):
    return loft(name, ring(x, z, radius, radius, n), layers, surface, center=(x, z))


def tile(name, x1, x2, z1, z2, left=0, right=None, surface=None, target=floors):
    right = left if right is None else right
    return geometry(name, [(x1, left, z2), (x2, right, z2), (x2, right, z1), (x1, left, z1)],
                    [(0, 1, 2, 3)], surface, target)


deck = [(-15, 12.5), (15, 12.5), (19, 8.5), (20.7, 4.5), (20.4, -6.8),
        (17, -12.7), (11.5, -14.4), (-11.5, -14.4), (-17, -12.7), (-20.4, -6.8),
        (-20.7, 4.5), (-19, 8.5)]
loft('Floating hull', deck, [(.38, -7.4), (.64, -5.9), (.91, -3.1), (1, -.9), (1, -.15)], base)
loft('Hull upper belt', deck, [(1.005, -.89), (1.014, -.62), (1.007, -.24), (.997, -.055)], trim)
loft('Deck foundation', deck, [(.994, -.19), (.994, -.034)], limestone)
loft('Lawn retaining cut', [(-9, 8), (9, 8), (9, -6), (-9, -6)],
     [(1, -.055), (1, -.019)], stone)
grass = []
for j in range(7):
    for i in range(9):
        dx = .32 * math.sin(i*2.3+j*3.8) if 0 < i < 8 else 0
        dz = .29 * math.sin(i*4.2-j*2.2) if 0 < j < 6 else 0
        grass.append((-6+i*1.5+dx, 0, -3.5+j*1.5+dz))
for i, surface in enumerate(greens):
    faces = []
    for j in range(6):
        for k in range(8):
            if (k//3 + j//2 + (k*j)%3) % len(greens) != i:
                continue
            p = j*9+k
            faces.extend([(p+9,p+10,p), (p+10,p+1,p)])
    used = sorted({v for tri in faces for v in tri})
    remap = {old: new for new, old in enumerate(used)}
    geometry('Open lawn tint %d' % i, [grass[v] for v in used],
             [tuple(remap[v] for v in tri) for tri in faces], surface)
tile('Plaza south walk', -9, 9, 5.5, 8, surface=stone, target=model)
tile('Plaza north walk', -9, 9, -6, -3.5, surface=stone, target=model)
tile('Plaza west walk', -9, -6, -3.5, 5.5, surface=stone, target=model)
tile('Plaza east walk', 6, 9, -3.5, 5.5, surface=stone, target=model)
for x1, x2, z1, z2, name in [
    (-13.2, -9, .3, 2.5, 'Terrace approach'), (9, 16.2, -.85, 1, 'Conservatory approach'),
    (-2.5, 2.5, 8, 12.8, 'Launch gangway'), (-3.1, 3.1, -6.65, -6, 'Main gate approach'),
]:
    tile(name, x1, x2, z1, z2, surface=stone, target=model)

# Keep navigation surfaces out of solid footprints. Both deck and wall coordinates
# are authored in the same place, then converted to the glTF axes at export.
footprints = []


def obstacle(name, x1, x2, z1, z2, height, low=-.2):
    footprints.append((x1, x2, z1, z2))
    block(name, (x1+x2)/2, (z1+z2)/2, x2-x1, z2-z1, low, height, None, walls)


obstacle('Main hall wall', -7.3, 7.3, -13, -7.9, 11)
obstacle('Left entrance tower', -6.9, -3.7, -7.9, -5.1, 10)
obstacle('Right entrance tower', 3.7, 6.9, -7.9, -5.1, 10)
obstacle('Closed entrance stair', -2.46, 2.46, -8.52, -6.77, .8)
obstacle('Greenhouse walls', 10.9, 16.9, -7.7, -.85, 4.6)
obstacle('West pavilion', -16.3, -10, -9.3, -4.1, 7)
for i, x in enumerate([-8.64, 9.1]):
    z = -8.2 if i == 0 else -8.35
    obstacle('Arcade pier collision %d' % i, x-.28, x+.28, z-.48, z+.48, 4.8)
obstacle('Fountain basin', 8.35, 10.65, .85, 3.15, 1.3)
obstacle('North flower bed', 6.85, 9.6, -4.8, -3.45, .8)
obstacle('West flower bed', -9.85, -7.1, 4.85, 6.2, .8)
obstacle('West bench', -9.8, -7.5, 3.35, 4.1, 1.2)
obstacle('East bench', 6.8, 9.1, 5.85, 6.6, 1.2)
obstacle('Memory frame stand', -8.34, -8.06, -2.33, -2.03, 1.35)
obstacle('Memory tag post', 7.25, 7.45, -1.92, -1.68, .92)
obstacle('Telescope stand', -18.93, -18.37, 2.77, 3.33, 2.32, .9)
for i, (x, z) in enumerate([(-10.6, 6.45), (10.4, 5.8), (-9, -4.75), (16.05, 2.75)]):
    obstacle('Cherry tree trunk %d' % i, x-.31, x+.31, z-.31, z+.31, 2.15)
    drum('Cherry trunk %d' % i, x, z, .31, [(1, -.025), (.63, 2.7)], trim, 8)
    drum('Canopy placeholder %d' % i, x, z, 1.7, [(.32, 1.88), (1, 2.66), (.84, 3.55), (.34, 4.05)], pink, 12)

terrace = (-19.2, -13.2, -.95, 4.6)
nav_sections = [(-16.7, 16.7, -9.1, 8), (-14.2, 14.2, 8, 11.3), (-2.35, 2.35, 11.3, 15.7)]
for index, (x1, x2, z1, z2) in enumerate(nav_sections):
    cuts = footprints + [terrace]
    xs = sorted({x1, x2, *(v for a, b, _, _ in cuts for v in (a, b) if x1 < v < x2)})
    zs = sorted({z1, z2, *(v for _, _, a, b in cuts for v in (a, b) if z1 < v < z2)})
    points = [(x, 0, z) for z in zs for x in xs]
    faces = []
    for j, (c, d) in enumerate(zip(zs, zs[1:])):
        for i, (a, b) in enumerate(zip(xs, xs[1:])):
            if any(l < (a+b)/2 < r and f < (c+d)/2 < k for l, r, f, k in cuts):
                continue
            p = j*len(xs)+i
            faces.append((p+len(xs), p+len(xs)+1, p+1, p))
    geometry('Deck navigation %d' % index, points, faces, target=floors)

for name, x1, x2, z1, z2, low, high in [
    ('Raised observation deck', -19.2, -16.2, -.95, 4.6, .9, .9),
    ('Accessible terrace ramp', -16.2, -13.2, -.95, 4.6, .9, 0),
]:
    tile(name + ' nav', x1, x2, z1, z2, low, high)
    outline = [(x1, z2), (x2, z2), (x2, z1), (x1, z1)]
    geometry(name, [(x, -.06, z) for x,z in outline] + [
        (x1,low,z2), (x2,high,z2), (x2,high,z1), (x1,low,z1)],
        [(3,2,1,0), (0,1,5,4), (1,2,6,5), (2,3,7,6), (3,0,4,7), (4,5,6,7)], stone)
for z in (-.95, 4.6):
    # Rail collision spans both sides of the ramp so level changes happen only at its entrance.
    block('Terrace edge collision %s' % z, -16.2, z, 6, .14, -.15, 1.95, None, walls)
    block('Terrace parapet %s' % z, -17.72, z, 2.95, .19, .9, 1.52, limestone)


def barrier(name, a, b, height, low=0, width=.23, target=model):
    x1, z1 = a
    x2, z2 = b
    length = math.hypot(x2-x1, z2-z1)
    dx, dz = -(z2-z1)*width/(2*length), (x2-x1)*width/(2*length)
    outline = [(x1+dx, z1+dz), (x2+dx, z2+dz), (x2-dx, z2-dz), (x1-dx, z1-dz)]
    loft(name, outline, [(1, low), (1, height)], limestone if target == model else None, target)


for i, a in enumerate(deck):
    b = deck[(i+1) % len(deck)]
    if i == 0:
        barrier('Forecourt rail left', a, (-2.63, 12.5), .86)
        barrier('Forecourt rail right', (2.63, 12.5), b, .86)
    elif i == 10:
        barrier('West overlook surround', a, b, .7)
    else:
        barrier('Deck parapet %02d' % i, a, b, .74)
block('Launch bridge support', 0, 13.3, 5.2, 3.2, -1.42, -.018, trim)
drum('Launch platform', 0, 15.6, 3.65, [(.5, -2.25), (.96, -.55), (1, -.22), (1, -.025)], limestone)
drum('Launch ring', 0, 15.6, 1.78, [(1, -.025), (1, -.012)], stone)
p = ring(0, 15.6, 3.43, 3.43, 16)
for i in range(16):
    if i not in (2, 3, 4, 5):
        barrier('Launch rim %02d' % i, p[i], p[(i+1)%16], .63)

# Main entrance volume and towers leave the court side open.
block('Main palace', 0, -10.97, 12.8, 4.55, -.02, 8.8, plaster)
block('Main palace cornice', 0, -10.97, 13.1, 4.9, 8.62, 9.04, trim)


def arch_panel(name, x, y, z, w, h, d, surface):
    profile = [(x-w/2, y), (x+w/2, y)]
    profile.extend((x+math.cos(a*math.pi/8)*w/2, y+h-w/2+math.sin(a*math.pi/8)*w/2) for a in range(9))
    n = len(profile)
    pts = [(u,v,depth) for depth in (z-d/2, z+d/2) for u,v in profile]
    geometry(name, pts, [tuple(reversed(range(n))), tuple(range(n,n*2)),
                        *((k,(k+1)%n,(k+1)%n+n,k+n) for k in range(n))], surface)


arch_panel('Gate stone silhouette', 0, .22, -7.89, 4.46, 6.2, 1.55, limestone)
arch_panel('Recessed entrance', 0, .35, -7.105, 3.41, 5.67, .13, blue)
for x in (-2.92, 2.92):
    arch_panel('Gate side lancet %.2f' % x, x, 2.9, -8.66, .85, 3.22, .2, blue)
for i in range(4):
    w = 4.9 - .34*i
    top = .105 + i*.112
    block('Gate front step %d' % i, 0, -7.64-.13*i, w, 1.73-.29*i, -.025+i*.112, top, stone)


def tower(name, x, z, radius, shoulder, top):
    drum(name+' walls', x, z, radius, [(1.06, -.03), (1, .37), (1, shoulder)], plaster, 12)
    drum(name+' crown', x, z, radius, [(1.01, shoulder-.19), (1.13, shoulder+.05), (1.07, shoulder+.34)], trim, 12)
    drum(name+' roof', x, z, radius, [(1.11, shoulder+.29), (.87, shoulder+.68), (.34, top-.65), (.05, top)], roof, 12)
    drum(name+' finial', x, z, .11, [(1, top-.05), (.78, top+.42), (.08, top+.62)], metal, 8)


tower('High keep', 0, -10.4, 3.18, 12.3, 18.1)
for data in [('Left gate tower', -5.25, -6.52, 1.52, 6.6, 10.5),
             ('Right gate tower', 5.25, -6.52, 1.52, 6.6, 10.5),
             ('West pavilion tower', -14.7, -7.35, 2.05, 5.4, 8.3),
             ('West bridge turret', -10.2, -9.8, 1.52, 7.1, 10),
             ('East rear turret', 9.1, -10.9, 1.7, 6.9, 10.6),
             ('Rear gallery turret', -6.8, -11.9, 1.38, 7.3, 10.5)]:
    tower(*data)


def arch_bridge(name, x1, x2, z, top, n):
    span = (x2-x1)/n
    block(name+' deck', (x1+x2)/2, z, x2-x1+.12, 1.14, top-.40, top+.31, limestone)
    for i in range(n+1):
        x = x1+i*span
        block(name+' pier '+str(i), x, z, .56, .95, -.035, top-.15, trim)
    for i in range(n):
        x = x1+(i+.5)*span
        radius = span*.49
        profile = [(x+math.cos(math.pi*j/8)*radius, top-1.61+math.sin(math.pi*j/8)*1.42) for j in range(9)]
        profile += [(x-radius, top-.21), (x+radius, top-.21)]
        size = len(profile)
        pts = [(u, y, z+offset) for offset in (.36, -.36) for u,y in profile]
        sides = [(i, (i+1)%size, (i+1)%size+size, i+size) for i in range(size)]
        geometry(name+' vault '+str(i), pts, [tuple(reversed(range(size))), tuple(range(size, 2*size)), *sides], plaster)


arch_bridge('West connecting arcade', -13.9, -6, -8.2, 5.2, 3)
arch_bridge('East connecting arcade', 6, 12.2, -8.35, 4.8, 2)

block('Conservatory foundation', 13.9, -4.27, 5.94, 6.8, -.025, .273, trim)
cross_section = [(-2.95, .253), (-2.95, 2.25), (-2.55, 3.35), (-1.47, 4.27), (0, 4.65),
                 (1.47, 4.27), (2.55, 3.35), (2.95, 2.25), (2.95, .253)]
points = [(13.9+x, y, z) for z in (-.92, -7.62) for x,y in cross_section]
n = len(cross_section)
geometry('Conservatory massing', points, [tuple(range(n)), tuple(reversed(range(n, n*2))),
         *((i, i+n, (i+1)%n+n, (i+1)%n) for i in range(n))], glass)
for i in range(5):
    z = -.95-i*1.65
    for k, ((a, y1), (b, y2)) in enumerate(zip(cross_section, cross_section[1:])):
        obj = block('Conservatory rib %d-%d' % (i, k), 0, 0, .105, .13, 0,
                    math.hypot(b-a, y2-y1)+.045, metal)
        obj.location = xyz(13.9+a, y1 + (.015 if k == 0 else 0), z)
        obj.rotation_euler.y = math.atan2(b-a, y2-y1)
for x in (13.22, 14.58):
    block('Conservatory door jamb %.2f' % x, x, -.86, .12, .18, .261, 2.28, trim)
block('Conservatory door lintel', 13.9, -.86, 1.48, .21, 2.28, 2.42, trim)

drum('Fountain basin', 9.5, 2, 1.13, [(.9, -.025), (1, .15), (1, .55), (.93, .63)], limestone, 16)
drum('Fountain water placeholder', 9.5, 2, .84, [(1, .63), (1, .655)], blue)
drum('Fountain stem', 9.5, 2, .29, [(1, .64), (.56, 1.12), (1.15, 1.36)], trim)
for i, (x, z) in enumerate([(8.225, -4.125), (-8.475, 5.525)]):
    block('Raised flower bed %d' % i, x, z, 2.75, 1.35, -.025, .39, trim)
    block('Flower bed planting %d' % i, x, z, 2.64, 1.24, .38, .66, leaves)
for i, (x, z) in enumerate([(-8.65, 3.725), (7.95, 6.225)]):
    block('Bench seat %d' % i, x, z, 2.28, .62, .39, .52, trim)
    block('Bench back %d' % i, x, z-.23, 2.21, .1, .50, .94, limestone)
    for dx in (-.87, .87):
        block('Bench support %d %.2f' % (i, dx), x+dx, z, .22, .5, -.015, .41, limestone)

drum('Core top frame', 0, 2.25, 4.1, [(.85, -6.23), (1, -5.89), (1, -5.39)], metal)
drum('Energy core massing', 0, 2.25, 2.57, [(.03, -11.35), (1, -8.31), (.67, -6.12)], blue, 8)
drum('Core lower frame', 0, 2.25, 2.72, [(.83, -9.52), (1, -9.35), (1, -9.07), (.83, -8.91)], metal)
for i, (x, z) in enumerate([(-11.4, 5), (11.4, 5), (-11.4, -6.5), (11.4, -6.5)]):
    drum('Engine bracket %d' % i, x, z, 1.18, [(1, -4.9), (1, -2.15)], dark)
    drum('Engine pod %d' % i, x, z, 2.05, [(.3, -7.95), (.82, -7.14), (1, -5.85), (.75, -4.67), (.49, -4.38)], metal, 12)
    drum('Engine light %d' % i, x, z, 2.067, [(1, -6.12), (1, -5.85)], blue, 12)
for sign, side in [(-1, 'port'), (1, 'starboard')]:
    block(side+' propeller attachment', sign*18, .1, 5.6, 1.15, -2.92, -1.75, dark)
    hub = drum(side+' propeller hub', 0, 0, .64, [(.75, -.68), (1, -.46), (1, .45), (.68, .68)], metal)
    hub.location = xyz(sign*20.32, -2.3, .06)
    hub.rotation_euler.y = math.pi/2
    for j in range(5):
        angle = j*math.tau/5
        blade = loft(side+' propeller blade %d' % j, [(-.22, -.14), (.31, -.14), (.45, .14), (-.15, .14)],
                     [(1, .43), (1.28, 1.42), (.65, 2.26), (.09, 2.53)], limestone)
        blade.location = xyz(sign*20.32, -2.3, .06)
        blade.rotation_euler.x = angle
    sail = [(sign*11.2, -3.6, -3.6), (sign*17.8, -3.25, -6.8),
            (sign*17.6, -4.7, 1.5), (sign*13.3, -5.6, 3.68)]
    geometry(side+' sail silhouette', sail + [(x,y-.12,z) for x,y,z in sail],
             [(0,2,1), (0,3,2), (4,5,6), (4,6,7), (0,1,5,4), (1,2,6,5), (2,3,7,6), (3,0,4,7)], limestone)


def anchor(name, x, y, z, target=anchors):
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_type = 'PLAIN_AXES'
    obj.empty_display_size = .5
    obj.location = xyz(x, y, z)
    target.objects.link(obj)
    return obj


for args in [
    ('ENTRY_START', 0, 0, 15.25), ('LANDING_POINT', 0, 0, 3.4), ('PLAZA_CENTER', 0, 0, 1),
    ('PHOTO_FRAME', -8.2, 1.36, -2.6), ('MESSAGE_TAG', 7.35, 0, -1.8), ('FOUNTAIN', 9.5, 0, 2),
    ('BENCH_01', -8.65, 0, 3.725), ('BENCH_02', 7.95, 0, 6.225), ('FLOWER_BED_01', 8.225, 0, -4.125),
    ('GREENHOUSE_ENTRY', 13.9, 0, -.2), ('OBSERVATION_DECK', -18, .9, 1),
    ('TELESCOPE', -18.65, 1.05, 3.05), ('CAT_LEFT', -10.25, 0, 4.3), ('CAT_RIGHT', 12.1, 0, 3.75),
    ('EXIT', -.7, 0, 10.3), ('CAMERA_LOOK_AT', 0, 3.6, 0),
]:
    anchor('ANCHOR_'+args[0], *args[1:])

for i, point in enumerate([(0,1.0,17.25), (-2,3,23), (-9,1,29), (-16,-6.5,32), (-22,-8.5,34),
                           (-19,1,40), (-10,11,41), (0,24,31.5)]):
    anchor('FLIGHT_ASCENT_%02d' % i, *point, flight)
for i in range(13):
    angle = i*math.tau/12
    radius = 31.5 + 2.4*math.sin(2*angle) + 1.4*math.sin(3*angle)
    anchor('FLIGHT_ORBIT_%02d' % i, -math.sin(angle)*radius,
           24 + 2.5*math.sin(angle) + 1.35*math.sin(2*angle), math.cos(angle)*radius, flight)
for i, point in enumerate([(0,24,31.5), (7,20.8,29), (10,16.3,22), (6.2,12.5,15),
                           (2.5,7.7,10.7), (.65,2.6,7.2), (0,.48,4.73)]):
    anchor('FLIGHT_DESCENT_%02d' % i, *point, flight)

for name, eye, target in [
    ('01 Front three-quarter', (35, 30, 58), (0, 2.6, 0)),
    ('02 Plaza plan', (0, 63, 4), (0, 0, 1)),
    ('03 Landing approach', (9, 8, 19), (0, 3.4, 0)),
    ('04 Under the hull', (-37, -19, 34), (0, -3.5, 0)),
]:
    data = bpy.data.cameras.new(name)
    camera = bpy.data.objects.new(name, data)
    review.objects.link(camera)
    camera.location = xyz(*eye)
    camera.rotation_euler = (Vector(xyz(*target))-camera.location).to_track_quat('-Z', 'Y').to_euler()
    if name.startswith('01'):
        scene.camera = camera


def stacked_decks():
    # Retire the continuous plate and rebuild both the visible decks and their
    # navigation from the same pieces. Coordinates here use hull_layout at export.
    retired = ('Deck foundation', 'Lawn retaining cut', 'Open lawn tint', 'Plaza ',
               'Terrace approach', 'Conservatory approach', 'Launch gangway', 'Main gate approach',
               'Raised observation deck', 'Accessible terrace ramp', 'Terrace parapet',
               'Forecourt rail', 'West overlook surround', 'Deck parapet', 'Launch bridge support',
               'Launch platform', 'Launch ring', 'Launch rim')
    for obj in list(floors.objects) + list(walls.objects) + [o for o in model.objects if o.name.startswith(retired)]:
        bpy.data.objects.remove(obj, do_unlink=True)
    footprints.clear()

    sites = {
        'ENTRY_START': (0, -1, 15.7), 'LANDING_POINT': (0, 0, 1.05),
        'PLAZA_CENTER': (0, 0, -.2), 'EXIT': (0, -1, 10.55),
        'PHOTO_FRAME': (-2.7, 1.36, -2.06), 'MESSAGE_TAG': (2.7, 0, -2.06),
        'FOUNTAIN': (11.72, .75, 1.20), 'BENCH_01': (-4.32, 0, -1.27),
        'BENCH_02': (4.32, 0, -1.24), 'FLOWER_BED_01': FLOWER_BED,
        'GREENHOUSE_ENTRY': (13.90, .75, -.48), 'OBSERVATION_DECK': (-12.1, .9, 0),
        'TELESCOPE': (-13.85, 1.05, -.73), 'CAT_LEFT': (-12.70, .9, .95),
        'CAT_RIGHT': (10.92, .75, -.54),
    }
    for name, location in sites.items():
        anchors.objects['ANCHOR_' + name].location = xyz(*location)

    for prefixes, site, old in [
        (('Fountain ',), 'FOUNTAIN', (9.5, 0, 2)),
        (('Bench seat 0', 'Bench back 0', 'Bench support 0'), 'BENCH_01', (-8.65, 0, 3.725)),
        (('Bench seat 1', 'Bench back 1', 'Bench support 1'), 'BENCH_02', (7.95, 0, 6.225)),
        (('Conservatory door',), 'GREENHOUSE_ENTRY', (13.9, 0, -.48)),
    ]:
        delta = Vector(xyz(*(new-before for new, before in zip(sites[site], old))))
        for obj in model.objects:
            if obj.name.startswith(prefixes):
                if site == 'FOUNTAIN':
                    for vertex in obj.data.vertices:
                        vertex.co.y = (vertex.co.y + old[2])*.61 - old[2]
                obj.location += delta
    for obj in list(model.objects):
        if obj.name.startswith(('Raised flower bed', 'Flower bed planting')):
            bpy.data.objects.remove(obj, do_unlink=True)

    for site, dx, dz, height, base_y in [
        ('FOUNTAIN', 1.13, .69, 1.32, .75),
        ('FLOWER_BED_01', FLOWER_BED_SIZE[0]/(2*HULL_WIDTH), FLOWER_BED_SIZE[1]/(2*HULL_LENGTH), .76, .75),
        ('BENCH_01', 1.14, .32, 1.03, 0), ('BENCH_02', 1.14, .32, 1.03, 0),
        ('PHOTO_FRAME', .15, .16, 1.38, 0), ('MESSAGE_TAG', .12, .14, .92, 0),
        ('TELESCOPE', .32, .24, 1.4, .9),
    ]:
        x, _, z = sites[site]
        obstacle(site + ' footing', x-dx, x+dx, z-dz, z+dz, base_y+height, base_y-.06)
    for i, (x, z, w, d) in enumerate(COURT_PLANTERS):
        obstacle(f'Court edge planter {i} collision', (x-w/2)/HULL_WIDTH, (x+w/2)/HULL_WIDTH,
                 (z-d/2)/HULL_LENGTH, (z+d/2)/HULL_LENGTH, .49)
    x, z, y, r = LEFT_TREE_POD
    obstacle('Port tree pit collision', (x-r)/HULL_WIDTH, (x+r)/HULL_WIDTH,
             (z-r)/HULL_LENGTH, (z+r)/HULL_LENGTH, y+.57, y-.05)
    obstacle('Closed conservatory dome', 10.10, 17.70, -5.56, -.94, 5.3, .70)
    obstacle('Closed rear hall', -3.0, 3.0, -7.44, -7.06, 3.8, -.1)

    def slab(name, x1, x2, z1, z2, from_y, to_y=None, *, along='z', thickness=.36, walkable=True):
        to_y = from_y if to_y is None else to_y

        def elevation(x, z):
            ratio = (x-x1)/(x2-x1) if along == 'x' else (z-z1)/(z2-z1)
            return from_y + (to_y-from_y)*ratio

        outline = [(x1,z2), (x2,z2), (x2,z1), (x1,z1)]
        lower = [(x, elevation(x,z)-thickness, z) for x,z in outline]
        upper = [(x, elevation(x,z), z) for x,z in outline]
        geometry(name, lower+upper, [(3,2,1,0), (0,1,5,4), (1,2,6,5), (2,3,7,6), (3,0,4,7), (4,5,6,7)], stone)
        if not walkable:
            return
        xs = sorted({x1, x2, *(x for a,b,_,_ in footprints for x in (a,b) if x1 < x < x2)})
        zs = sorted({z1, z2, *(z for _,_,a,b in footprints for z in (a,b) if z1 < z < z2)})
        points = [(x, elevation(x,z), z) for z in zs for x in xs]
        faces = []
        for j, (c,d) in enumerate(zip(zs,zs[1:])):
            for i, (a,b) in enumerate(zip(xs,xs[1:])):
                if any(l < (a+b)/2 < r and f < (c+d)/2 < k for l,r,f,k in footprints):
                    continue
                p = j*len(xs)+i
                faces.append((p+len(xs), p+len(xs)+1, p+1, p))
        geometry(name + ' navigation', points, faces, target=floors)

    slab('Pocket courtyard', -5.95, 5.95, -2.58, 2.95, 0, thickness=.68)
    lawn_x1, lawn_x2, lawn_z1, lawn_z2 = LAWN_BOUNDS
    edge = [(x/HULL_WIDTH,z/HULL_LENGTH) for x,z in [(lawn_x1,lawn_z2),(lawn_x2,lawn_z2),
            (lawn_x2,lawn_z1),(lawn_x1,lawn_z1)]]
    loft('Continuous courtyard lawn',edge,[(1,-.020),(1,.012),(.996,LAWN_HEIGHT)],greens[0],
         center=(0,(lawn_z1+lawn_z2)/(2*HULL_LENGTH)))
    slab('Bow incline from lower deck', -2.25, 2.25, 2.95, 7.6, 0, -1, thickness=.34)
    slab('Lower bow gangway', -2.25, 2.25, 7.6, 14.3, -1, thickness=.42)
    slab('Separate bow landing pad', -3.1, 3.1, 14.3, 16.75, -1, thickness=.56)
    slab('Port open ramp', -10.0, -5.95, -.94, 1.05, .9, 0, along='x')
    slab('Raised port lookout', -15.55, -10.0, -1.65, 1.68, .9, thickness=.60)
    slab('Starboard open ramp', 5.95, 9.45, -.77, 1.01, 0, .75, along='x')
    slab('Raised starboard garden', 9.45, 16.85, -1.08, 2.67, .75, thickness=.64)
    slab('Aft hall entry stair spine', -2.4, 2.4, -7.14, -2.58, .64, 0)
    slab('Rear hall masonry bed', -7.2, 7.2, -14.35, -7.14, -.035, thickness=1.0, walkable=False)
    slab('Conservatory raised foundation', 9.94, 17.86, -5.73, -1.08, .75, thickness=.52, walkable=False)

    def rail(name, a, b, y):
        for target in (model, walls):
            barrier(name, a, b, y+.56, y-.04, width=.14, target=target)

    # Stop each rail at the opening to its own ramp or bridge.
    for side in (-1,1):
        rail('Courtyard bow return', (side*2.25,2.95), (side*5.95,2.95), 0)
        rail('Courtyard aft return', (side*2.4,-2.58), (side*5.95,-2.58), 0)
        z1,z2 = (-.94,1.05) if side < 0 else (-.77,1.01)
        rail('Courtyard side rear', (side*5.95,-2.58), (side*5.95,z1), 0)
        rail('Courtyard side front', (side*5.95,z2), (side*5.95,2.95), 0)
        rail('Bow footbridge side', (side*2.25,7.6), (side*2.25,14.3), -1)
        rail('Landing pad outer edge', (side*3.1,14.3), (side*3.1,16.75), -1)
    rail('Landing pad end rail', (-3.1,16.75), (3.1,16.75), -1)
    for x1,x2,z1,z2,y in [(-15.55,-10,-1.65,1.68,.9), (9.45,16.85,-1.08,2.67,.75)]:
        rail('Terrace front edge', (x1,z2), (x2,z2), y)
        outer = x1 if x2 < 0 else x2
        rail('Terrace outer edge', (outer,z1), (outer,z2), y)

    ascent = [(0,.35,26.0),(-2,3,29),(-9,1,34),(-16,-6.5,38),(-22,-8.5,41),
              (-19,1,44),(-10,11,43),(0,24,34)]
    descent = [(0,24,34),(7,20.8,31),(9,16.3,23),(5.9,12.5,16),
               (1.9,7.7,11),(.45,2.6,5.8),(0,.48,2.19)]
    for label, points in [('ASCENT', ascent), ('DESCENT', descent)]:
        for i, (x,y,z) in enumerate(points):
            flight.objects[f'FLIGHT_{label}_{i:02d}'].location = xyz(x,y,z)
    for obj in flight.objects:
        if obj.name.startswith('FLIGHT_ORBIT_'):
            obj.location.y *= 34/31.5


terraced = not blockout_only and not full_draft
if terraced:
    stacked_decks()

if not blockout_only:
    finish = run_path(str(SOURCE / ('castle_art.py' if full_draft else 'castle_terraced_blockout.py')), init_globals={
        key: globals()[key] for key in (
            'geometry', 'loft', 'block', 'drum', 'ring', 'material', 'xyz', 'model', 'deck',
            'limestone', 'trim', 'stone', 'plaster', 'roof', 'base', 'dark', 'metal', 'blue', 'glass',
            'anchor', 'hull_layout', 'greens', 'LAWN_BOUNDS', 'LAWN_HEIGHT', 'COURT_PLANTERS',
            'LEFT_TREE_POD', 'CROWN_TREE_POD', 'FLOWER_BED', 'FLOWER_BED_SIZE',
        )
    })
    pivots = finish['pivots']
else:
    pivots = {}

bpy.context.view_layer.update()
if terraced:
    gear_origins = {side: pivots['GEAR_'+side+'_MAIN'][0] for side in ('BOW', 'PORT')}
    for obj in model.objects:
        if obj.get('art_module') == 'OUTBOARD_WINGS' or obj.get('art_export_meters'):
            continue
        module = obj.get('art_module')
        shift = None
        if module == 'RECESSED_TRANSMISSION_BAY' or obj.name.startswith('GEAR_BOW_'):
            shift = gear_origins['BOW'] * (HULL_WIDTH - 1)
        elif obj.name.startswith('GEAR_PORT_'):
            shift = gear_origins['PORT'] * (HULL_WIDTH - 1)
        # Bake the layout into the mesh so moving nodes retain unit scale.
        # The gear bays translate across the hull as complete assemblies.
        world = obj.matrix_world.copy()
        if obj.get('art_world_space'):
            for vertex in obj.data.vertices:
                p = world @ vertex.co
                if obj.name.startswith('Core '):
                    vertex.co = (p.x, p.y-1.17, p.z)
                else:
                    vertex.co = (p.x * CARRIAGE_SCALE_X, p.y * CARRIAGE_SCALE_Z, p.z)
            obj.matrix_world = Matrix.Identity(4)
            obj.data.update()
            continue
        for vertex in obj.data.vertices:
            p = world @ vertex.co
            vertex.co = (p.x * HULL_WIDTH if shift is None else p.x + shift, p.y * HULL_LENGTH, p.z)
        obj.matrix_world = Matrix.Identity(4)
        obj.data.update()

    for group in (floors, walls):
        for obj in group.objects:
            for vertex in obj.data.vertices:
                vertex.co.x *= HULL_WIDTH
                vertex.co.y *= HULL_LENGTH
            obj.data.update()

    for obj in anchors.objects:
        if obj.get('art_export_meters'):
            continue
        obj.location.x *= HULL_WIDTH
        obj.location.y *= HULL_LENGTH
    for name, (x, y, z) in list(pivots.items()):
        if name.startswith('GEAR_'):
            side = name.split('_')[1]
            pivots[name] = (x + gear_origins[side] * (HULL_WIDTH - 1), y, z * HULL_LENGTH)
        elif name == 'CORE_GIMBAL':
            pivots[name] = (x, y, z+1.17)
        elif name not in finish['world_space_pivots']:
            pivots[name] = hull_layout(x, y, z)

bpy.context.view_layer.update()
output = {}
for key, group in [('floors', floors), ('walls', walls)]:
    values = []
    for obj in group.objects:
        obj.data.calc_loop_triangles()
        for tri in obj.data.loop_triangles:
            if key == 'walls' and abs(tri.normal.z) > .35:
                continue
            for index in tri.vertices:
                v = obj.matrix_world @ obj.data.vertices[index].co
                values.extend(round(value, 5) for value in (v.x, v.z, -v.y))
    output[key] = values
    assert values, key
if not full_draft:
    nav_name = 'spring-sky-castle-blockout-walk.json' if blockout_only else 'spring-sky-castle-walk.json'
    (PUBLIC / nav_name).write_text(json.dumps(output, separators=(',', ':')), encoding='utf-8')

for group in (floors, walls, flight, anchors):
    group.hide_render = True
    group.hide_viewport = True

# The editable file mirrors the assembly and exposes the pivot of each moving part.
if terraced:
    surfaces = {slot.material for obj in model.objects for slot in obj.material_slots if slot.material}
    for surface in surfaces:
        shader = surface.node_tree.nodes.get('Principled BSDF')
        value = finish['clay_shades'].get(surface, .35 if surface in greens else .47)
        rgb = (value, value, value, 1)
        surface.diffuse_color = rgb
        shader.inputs['Base Color'].default_value = rgb
        shader.inputs['Metallic'].default_value = 0
        shader.inputs['Roughness'].default_value = .78
        shader.inputs['Emission Strength'].default_value = 0
    bpy.context.view_layer.update()
    parts = [(obj, obj.matrix_world.copy()) for obj in model.objects if obj.get('art_module')]
    for obj, world in parts:
        label = obj['art_module']
        made = model.children.get(label)
        if made is None:
            made = bpy.data.collections.new(label)
            model.children.link(made)
        made.objects.link(obj)
        model.objects.unlink(obj)
        motion = obj.get('art_motion')
        if motion:
            name = 'EditPivot_' + motion
            pivot = made.objects.get(name)
            if pivot is None:
                pivot = bpy.data.objects.new(name, None)
                pivot.empty_display_type = 'ARROWS'
                pivot.empty_display_size = .85
                pivot.location = xyz(*pivots[motion])
                made.objects.link(pivot)
                bpy.context.view_layer.update()
            obj.parent = pivot
            obj.matrix_world = world
bpy.context.view_layer.update()
if terraced:
    sys.dont_write_bytecode = True
    sys.path.insert(0,str(SOURCE))
    from add_castle_moss import build_moss
    build_moss(model,detailed=False)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE / (asset_name + '.blend')), compress=True)

# Keep the editable parts in the Blend file and batch the static surfaces for the browser.
batches = collection('GLTF_BATCHES')
groups = {}
house_moss_surface = None
for obj in model.all_objects:
    if obj.type != 'MESH':
        continue
    surface = obj.data.materials[0]
    if obj.get('moss_vertex_bake'):
        if house_moss_surface is None:
            from castle_house_moss import export_material
            house_moss_surface = export_material()
        surface = house_moss_surface
    key = (surface, obj.get('art_motion'), obj.get('art_module'), obj.get('art_parent'))
    groups.setdefault(key, []).append(obj)


def batch_parent(name, module=None):
    node = batches.objects.get(name)
    if node is None:
        node = bpy.data.objects.new(name, None)
        node.location = xyz(*pivots.get(name, (0, 0, 0)))
        batches.objects.link(node)
        if module:
            node.parent = batch_parent(module)
        node.select_set(True)
    return node


for (surface, name, module, parent), pieces in groups.items():
    points, faces, smooth = [], [], []
    colors = []
    pivot = pivots.get(name, (0, 0, 0))
    for obj in pieces:
        offset = len(points)
        for vertex in obj.data.vertices:
            p = obj.matrix_world @ vertex.co
            points.append((p.x - pivot[0], p.z - pivot[1], -p.y - pivot[2]))
        faces.extend(tuple(offset + i for i in poly.vertices) for poly in obj.data.polygons)
        smooth.extend(poly.use_smooth for poly in obj.data.polygons)
        if surface == house_moss_surface:
            colors.extend(tuple(obj.data.materials[poly.material_index].diffuse_color)
                          for poly in obj.data.polygons)
    batch = geometry(((name or module) + ' ' if name or module else '') + surface.name, points, faces, surface, batches)
    batch.location = xyz(*pivot)
    if name or module:
        batch.parent = batch_parent(name or module, module if name else parent)
        batch.location = (0, 0, 0)
    if colors:
        attr = batch.data.color_attributes.new(name='MossTint',type='FLOAT_COLOR',domain='CORNER')
        for face,color in zip(batch.data.polygons,colors,strict=True):
            for i in face.loop_indices:
                attr.data[i].color = color
    if not blockout_only:
        for poly, use_smooth in zip(batch.data.polygons, smooth):
            poly.use_smooth = use_smooth
        if full_draft:
            finish['apply_surface_uv'](batch, surface)
    batch.select_set(True)
for group in (anchors, flight):
    group.hide_viewport = False
    bpy.context.view_layer.update()
    for obj in group.objects:
        obj.select_set(True)
export_dir = SOURCE if full_draft else PUBLIC
bpy.ops.export_scene.gltf(filepath=str(export_dir / (asset_name + '.glb')), export_format='GLB',
                         use_selection=True, export_yup=True, export_cameras=False, export_lights=False)
print('SPRING_CASTLE', sum(obj.type == 'MESH' for obj in model.all_objects), len(output['floors'])//9, len(output['walls'])//9)

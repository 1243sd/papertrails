"""Build and review the five-metre crystal portal independently of the castle."""

import argparse
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from crystal import rgba, surface
from detail_geometry import make_kit

parser = argparse.ArgumentParser()
parser.add_argument('output', type=Path)
parser.add_argument('--qa-scripts', type=Path, required=True)
parser.add_argument('--skip-render', action='store_true')
args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
sys.path.insert(0, str(args.qa_scripts))
import qa_check

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
output = args.output.resolve()
output.mkdir(parents=True, exist_ok=True)
kit = make_kit()
asset = bpy.data.collections.new('CASTLE_GOTHIC_PORTAL_OPTICS')
scene.collection.children.link(asset)
studio = bpy.data.collections.new('LIGHTING_REVIEW')
scene.collection.children.link(studio)


def material(name, hex_color, roughness, transmission=0, **settings):
    mat = surface(bpy.data.materials.new(name), hex_color, roughness, transmission)
    shader = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    for key, value in settings.items():
        shader.inputs[key.replace('_', ' ')].default_value = value
    return mat


wall = material('MAT_OPAL_CRYSTAL_WALL', 'E0D5E3', .29, .15,
                Subsurface_Weight=.07, Coat_Weight=.28, Coat_Roughness=.21)
pearl = material('MAT_PEARL_WALL', 'E8DEDA', .43, Coat_Weight=.14)
mist = material('MAT_MIST_CRYSTAL_WALL', 'ADA2D0', .24, .45, Coat_Weight=.31)
trim = material('MAT_IVORY_TRIM', 'E9DBD7', .32, Coat_Weight=.22)
gold = material('MAT_CHAMPAGNE_GOLD', 'CDB18B', .26, Metallic=.83)
floor = material('MAT_PROJECTION_STONE', 'B8ADBB', .36, Coat_Weight=.23)
inside = material('MAT_INNER_REVEAL', 'CBC1CE', .32, Coat_Weight=.19)
halo = material('MAT_LANTERN_CORE', 'FFCA88', .33,
                Emission_Color=rgba('FFC285'), Emission_Strength=.45)
palette = ('8BCBF4', 'AC9BE8', 'E9A9D0', 'F7D599', '9CBDF1', '9E8CE0', 'EFB5D9', 'A7D8F4')
glass = [material(f'MAT_STAINED_CRYSTAL_GLASS_{i + 1}', c, .095, .76) for i, c in enumerate(palette)]
crystal = [material(f'MAT_FACETED_CRYSTAL_{i + 1}', c, r, t)
           for i, (c, r, t) in enumerate((('A2D7FB', .075, .82), ('C1ACEA', .10, .69), ('F0B7DD', .11, .71)))]


def assign(obj, mat):
    return kit.finish(obj, mat)


def plate(name, points, front, back, mat):
    return assign(kit.shell(asset, name, [[(x, y, z) for x, z in points] for y in (front, back)]), mat)


def arch(name, outer, inner, front, back, mat):
    outlines = kit.pointed(*outer), kit.pointed(*inner)
    n = len(outlines[0])
    vertices = [(x, y, z) for y in (front, back) for edge in outlines for x, z in edge]
    faces = []
    for j in range(n - 1):
        j1 = j + 1
        faces.extend(((j, j1, n + j1, n + j), (2*n+j, 3*n+j, 3*n+j1, 2*n+j1),
                      (j, 2*n+j, 2*n+j1, j1), (n+j, n+j1, 3*n+j1, 3*n+j)))
    faces.extend((j, n+j, 3*n+j, 2*n+j) for j in (0, n-1))
    return assign(kit.mesh(asset, name, vertices, faces), mat)


def arch_line(name, dims, depth, radius, mat):
    points = [(x, depth, z) for x, z in kit.pointed(*dims)]
    return assign(kit.tube(asset, name, points, radius), mat)


def ring(name, x, y, z, radius, section, mat):
    points = [(x + radius*math.cos(a), y, z + radius*math.sin(a))
              for a in (i * math.tau / 64 for i in range(64))]
    return assign(kit.tube(asset, name, points, section, closed=True), mat)


def stone(name, x, y, width, depth, lower, upper, mat):
    chamfer = min(width, depth) * .048
    profile = [(u, v) for u, v in ((-1, -.82), (-.82, -1), (.82, -1), (1, -.82),
                                   (1, .82), (.82, 1), (-.82, 1), (-1, .82))]
    levels = ((lower, chamfer), (lower + .035, 0), (upper - .035, 0), (upper, chamfer))
    rings = [[(x + u*(width/2-inset), y + v*(depth/2-inset), z)
              for u, v in profile] for z, inset in levels]
    return assign(kit.shell(asset, name, rings), mat)


def gem(name, x, y, z, width, depth, height, rotation, mat):
    rings = []
    for level, ratio, twist in ((0, .38, 0), (.20, 1, 0), (.51, .82, .19), (.74, .49, -.14)):
        rings.append([(x + width*ratio*math.cos(a), y + depth*ratio*math.sin(a), z + height*level)
                      for a in (rotation + twist + i*math.tau/6 for i in range(6))])
    vertices = sum(rings, []) + [(x + .11*width, y, z + height)]
    faces = [tuple(range(6))]
    for row in range(3):
        for i in range(6):
            a, b = row*6+i, row*6+(i+1)%6
            faces.extend(((a,b,b+6), (a,b+6,a+6)))
    faces.extend((18+i, 18+(i+1)%6, 24) for i in range(6))
    return assign(kit.mesh(asset, name, vertices, faces), mat)


main = arch('Outer load-bearing opal arch', (2.06,.20,2.56,4.72), (1.65,.20,2.37,4.32), -.63, .99, wall)
arch('Interior splayed reveal', (1.71,.225,2.39,4.37), (1.55,.225,2.31,4.18), .07, 1.09, inside)
arch('Front carved archivolt', (2.015,.22,2.54,4.65), (1.78,.22,2.42,4.44), -.769, -.58, trim)
arch_line('Outer champagne astragal', (1.911,.24,2.487,4.544), -.789, .014, gold)
arch('Inner portal surround', (1.70,.21,2.33,3.49), (1.48,.21,2.21,3.22), -.52, .91, wall)
arch('Recessed inner ribbon moulding', (1.562,.23,2.254,3.331), (1.488,.23,2.221,3.228), -.579, -.48, trim)
arch_line('Raised gold edge on the door', (1.51,.245,2.237,3.275), -.604, .012, gold)
arch_line('Rear gilded moulding', (1.532,.238,2.249,3.285), .935, .016, gold)
stone('Gallery floor and front apron', 0, -.78, 4.94, 4.90, 0, .211, floor)
stone('Front threshold step', 0, -3.29, 4.28, .43, 0, .109, trim)
for side in (-1, 1):
    x = 1.86 * side
    label = 'West' if side < 0 else 'East'
    stone(label + ' bevelled plinth', x, .04, .73, 1.93, .188, .37, wall)
    stone(label + ' plinth collar', x, .04, .64, 1.77, .35, .47, trim)
    for j, retreat in enumerate((-.83, -.70, -.53)):
        px = side * (1.89 - .15 * j)
        profile = ((.41,.122),(.48,.14),(.58,.079),(2.21,.061),(2.28,.103),(2.35,.127),(2.413,.113))
        offset, rotation = j * .012, math.pi / 8 + j * .073
        assign(kit.loft(asset, f'{label} engaged shaft {j+1}', px, retreat,
                        [(z+offset, r) for z,r in profile], sides=12, rotation=rotation), trim if j == 1 else wall)
        assign(kit.loft(asset, f'{label} gold capital band {j+1}', px, retreat,
                        [(z+offset, r) for z,r in ((2.299,.112),(2.316,.133),(2.334,.124))],
                        sides=12, rotation=rotation), gold)
    stone(label + ' wing buttress', side*2.10, .52, .35, 1.13, .21, 2.80, wall)
    stone(label + ' buttress cornice', side*2.10, .52, .45, 1.17, 2.74, 2.87, trim)
    gem(label + ' tall buttress crystal', side*2.10, .52, 2.77, .20,.17,.82, .13*side, crystal[0])
    gem(label + ' flanking crystal', side*2.26, .58, 2.77, .128,.12,.48, .31*side, crystal[1])
    for i, (u, h) in enumerate(((1.77,2.72),(1.61,3.07),(1.38,3.48),(1.09,3.85),(.71,4.16),(.34,4.43))):
        px = side*u
        gem(f'{label} archivolt inlay {i+1}', px, -.755, h-.078, .062,.045,.163, i*.28, crystal[i%3])
        tendril = [(px+side*(delta+.042), -.769, h+lift)
                   for delta, lift in ((-.13,-.08),(-.09,-.009),(-.03,.024),(.032,.002),(.061,-.058))]
        assign(kit.tube(asset, f'{label} gilt leaf curl {i+1}', tendril, .013), gold)

rose_z, rose_y, rose_radius = 3.89, -.34, .356
rose = (0., rose_y, rose_z)
for radius, section, y, mat in ((.377,.050,rose_y+.015,trim),(.363,.014,rose_y-.043,gold),
                               (.107,.012,rose_y-.036,gold)):
    ring('Rose window circular moulding', 0, y, rose_z, radius, section, mat)
for i, mat in enumerate(glass):
    start, end = i*math.tau/8, (i+1)*math.tau/8
    edge = [start + .023 + j*(end-start-.046)/9 for j in range(10)]
    outline = [(r*math.cos(a), rose_z+r*math.sin(a))
               for r, angles in ((rose_radius, edge), (.108, reversed(edge))) for a in angles]
    plate(f'Rose window cut glass petal {i+1}', outline, rose_y-.011, rose_y+.022, mat)
    x, z = math.cos(start), math.sin(start)
    assign(kit.tube(asset, f'Rose window gold tracer {i+1}',
                    [(r*x, rose_y-.027, rose_z+r*z) for r in (.10,.18,.28,.36)], .017), gold)
plate('Rose window centre rose quartz', [(.099*math.cos(a), rose_z+.099*math.sin(a))
     for a in (i*math.tau/16 for i in range(16))], rose_y-.021, rose_y+.026, glass[2])
for label, z, width, height in (('upper',4.285,.126,.202),('lower',3.44,.166,.120)):
    stone('Rose window ' + label + ' stone mullion', 0, -.33, width, .26, z, z+height, trim)
for i, size in enumerate((.292, .495, .308)):
    x = (i-1)*.134
    gem(f'Crest cut crystal {i+1}', x, -.49 + .05*i, 4.59, .097,.074,size,.18*i,crystal[i])
    assign(kit.loft(asset, f'Crest gilt socket {i+1}', x,-.49+.05*i,
                    [(4.58,.058),(4.62,.086),(4.65,.069)], sides=8), gold)

assign(kit.loft(asset, 'Amber lantern frame', 0,.64,
                [(2.61,.049),(2.67,.117),(2.92,.148),(2.97,.105),(3.05,.039)], sides=8), gold)
assign(kit.loft(asset, 'Amber lantern glass diffuser', 0,.64,
                [(2.699,.122),(2.736,.142),(2.864,.157),(2.904,.149)], sides=8), halo)
assign(kit.loft(asset, 'Amber lantern hanging rod', 0,.64, [(3.014,.018),(3.397,.018)], sides=8), gold)

bpy.context.view_layer.update()
names = list(asset.objects.keys())
check = qa_check.run(objects=names, profile='game', eps=.0002, uv=False)
(output / 'blender-geometry-qa.json').write_text(json.dumps(check, indent=2), encoding='utf-8')
errors = check.get('errors', [])
if isinstance(errors, int):
    error_count = errors
else:
    error_count = len(errors)
assert check['pass'], f'Portal geometry did not pass QA ({error_count} errors)'

preview = HERE / 'optics-review'
preview.mkdir(exist_ok=True)
for obj in asset.objects:
    obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(preview / 'crystal-portal.glb'), export_format='GLB',
                         use_selection=True, export_yup=True, export_apply=True, export_animations=False)
bpy.ops.object.select_all(action='DESELECT')


def stage_object(kind, name, location, target, energy=0, color=(1, 1, 1), size=0):
    data = bpy.data.cameras.new(name) if kind == 'CAMERA' else bpy.data.lights.new(name, kind)
    obj = bpy.data.objects.new(name, data)
    studio.objects.link(obj)
    obj.location = location
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat('-Z', 'Y').to_euler()
    if kind != 'CAMERA':
        data.energy, data.color = energy, color
        if kind == 'AREA':
            data.size = size
        elif kind == 'SUN':
            data.angle = size
    return obj


world = bpy.data.worlds.new('Cool twilight studio')
scene.world = world
world.use_nodes = True
bg = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
bg.inputs['Color'].default_value = (.18, .225, .36, 1)
bg.inputs['Strength'].default_value = .54
sun = stage_object('SUN', 'Warm gold key', (4,-3,6), (0,0,1), 2.05, (1,.69,.42), .049)
stage_object('AREA', 'Cool sky fill', (-4,-4,5), (0,0,2), 440, (.62,.76,1), 5)
stage_object('AREA', 'Back rim softbox', (-3,3,4), (0,0,2), 510, (.71,.77,1), 3)
stage_object('POINT', 'Wedding lantern bounce', (0,.69,2.55), (0,0,0), 29, (1,.45,.17))
views = (
    ('front', (0,-13.4,3.25), (0,0,2.48), 66),
    ('three-quarter', (7.4,-10.8,4.3), (0,-.50,2.27), 54),
    ('side-depth', (11.2,-4.4,3.8), (0,-.37,2.49), 58),
    ('interior', (.38,-2.19,1.64), (0,.68,2.50), 25),
    ('rose-window', (1.60,-4.5,4.45), rose, 73),
)
cameras = {}
for name, position, target, lens in views:
    camera = stage_object('CAMERA', 'Portal ' + name, position, target)
    camera.data.lens = lens
    cameras[name] = camera
scene.camera = cameras['three-quarter']
scene.render.engine = 'CYCLES'
scene.cycles.samples = 20
scene.cycles.use_denoising = True
scene.render.resolution_x, scene.render.resolution_y = 960, 880
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.view_settings.view_transform = 'AgX'
for mat in (pearl, mist):
    mat.use_fake_user = True
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(output / 'crystal-portal.blend'), compress=True)


def render(name, camera):
    scene.camera = camera
    scene.render.filepath = str(output / ('blender-' + name + '.png'))
    bpy.ops.render.render(write_still=True)


if not args.skip_render:
    for name, camera in cameras.items():
        render(name, camera)
    opal_parts = [o for o in asset.objects if o.active_material == wall]
    for name, mat in (('pearl', pearl), ('mist-crystal', mist)):
        for obj in opal_parts:
            obj.data.materials[0] = mat
        render(name, cameras['three-quarter'])

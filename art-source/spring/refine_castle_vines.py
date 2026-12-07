"""Author the primary vine pass on a saved castle and render the review views.

blender -b SOURCE.blend --python-exit-code 7 --python refine_castle_vines.py -- OUTPUT.blend REVIEW_DIRECTORY
"""

import argparse
from math import ceil, cos, sin
from pathlib import Path
import sys

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree


COLLECTION_NAME = 'VEGETATION_VINES_REFINED'
REGIONS = (
    '01 Port roof and platform',
    '02 Central roofs and connecting house',
    '03 Tall starboard houses',
    '04 Foreground cottages',
    '05 Column and crown ring',
    '06 Starboard link bridge',
)


def world(x, y, z):
    return Vector((x, -z, y))


def spaced_stations(stations, interval):
    yield stations[0]
    for left,right in zip(stations,stations[1:]):
        count = ceil((Vector(left[:2])-Vector(right[:2])).length/interval)
        for i in range(1,count+1):
            yield tuple(a+(b-a)*i/count for a,b in zip(left,right,strict=True))


def mesh_tree(objects):
    vertices, faces, owners = [], [], []
    for obj in objects:
        offset = len(vertices)
        vertices.extend(obj.matrix_world @ v.co for v in obj.data.vertices)
        obj.data.calc_loop_triangles()
        faces.extend(tuple(offset+i for i in tri.vertices) for tri in obj.data.loop_triangles)
        owners.extend([obj.name]*len(obj.data.loop_triangles))
    return BVHTree.FromPolygons(vertices, faces, all_triangles=True), owners


class CastleSurfaces:
    def __init__(self, meshes):
        self.meshes = meshes
        self.surfaces = {}

    def ray(self, prefixes, origin, direction):
        if prefixes not in self.surfaces:
            subset = [obj for obj in self.meshes if obj.name.startswith(prefixes)]
            if not subset:
                raise ValueError(f'Missing support mesh {prefixes}')
            self.surfaces[prefixes] = mesh_tree(subset)[0]
        point, _, _, _ = self.surfaces[prefixes].ray_cast(origin, direction)
        if point is None:
            raise ValueError(f'No hit on {prefixes} from {tuple(origin)}')
        return point

    def roof(self, name, stations):
        points = []
        for i,(x,z,lift) in enumerate(spaced_stations(stations,.19)):
            hit = self.ray((name+' hipped roof',),world(x,28,z),Vector((0,0,-1)))
            points.append(hit+Vector((0,0,max(lift,.065) if i else lift)))
        return points

    def column(self, name, center, angles, heights):
        result = []
        for i,(angle,height) in enumerate(spaced_stations(list(zip(angles,heights,strict=True)),.24)):
            outward = world(cos(angle),0,sin(angle))
            center_at_height = world(center[0],height,center[1])
            point = self.ray((name+' open tapered copper flue',name+' flange'),
                             center_at_height+outward*2,-outward)
            gap = .016 if i==0 else .063+.015*sin(angle*1.5+.3)
            result.append(point+outward*gap)
        return result

    def parapet(self, stations):
        points = []
        for i,(x,y,pad) in enumerate(spaced_stations(stations,.22)):
            point = self.ray(('Stone parapet course ',),world(x,y,4),world(0,0,-1))
            points.append(point+world(0,0,max(pad,.043) if i else pad))
        return points


def make_primary(collection, material, label, diameter, points, *, kind='Primary', resolution=None, profile=2):
    name = kind+' | '+label
    curve = bpy.data.curves.new(name, 'CURVE')
    curve.dimensions = '3D'
    length = sum((b-a).length for a,b in zip(points,points[1:]))
    curve.resolution_u = resolution or (10 if length >= 1.1 else 7)
    curve.bevel_depth = diameter*.5
    curve.bevel_resolution = profile
    curve.use_fill_caps = True
    curve.materials.append(material)
    spline = curve.splines.new('BEZIER')
    spline.bezier_points.add(len(points)-1)
    distance = 0.0
    for i,(point,position) in enumerate(zip(spline.bezier_points,points,strict=True)):
        first,last = i==0,i==len(points)-1
        previous = points[i-1] if not first else position
        following = points[i+1] if not last else position
        distance += (position-previous).length
        direction = (following-previous).normalized()
        point.co = position
        point.handle_left_type = point.handle_right_type = 'FREE'
        point.handle_left = position-direction*.27*(position-previous).length
        point.handle_right = position+direction*.27*(following-position).length
        fraction = min(1,distance/length)
        point.radius = max(.045,(1-fraction)**.64*(1-.053*sin(i*1.82)))
    obj = bpy.data.objects.new(name,curve)
    collection.objects.link(obj)
    obj['structure'] = kind.lower()
    obj['diameter_mm'] = round(diameter*1000)
    obj['length_m'] = round(spline.calc_length(resolution=16),2)
    return obj


def primary_routes(surface):
    def coords(points):
        return [world(*point) for point in points]

    def roof_tail(name, stations, tail=()):
        return surface.roof(name,stations)+coords(tail)

    # Guides are authored individually in metres. Roof points are projected onto the existing tiles.
    return (
        (
            ('Cottage eave along the tile courses',.048,roof_tail('Outboard port cottage',
                [(-9.70,-5.15,.018),(-9.85,-4.62,.08),(-9.91,-4.03,.11),(-9.91,-3.42,.07),
                 (-9.82,-2.84,.09),(-9.97,-2.45,.065)])),
            ('West eave fall by the masonry corner',.046,roof_tail('Outboard port cottage',
                [(-9.93,-4.82,.016),(-10.10,-4.65,.08)],
                [(-10.24,5.92,-4.65),(-10.28,5.27,-4.72),(-10.24,4.55,-4.56),
                 (-10.16,3.81,-4.66),(-10.23,3.02,-4.38)])),
            ('Long fall past the port platform',.042,roof_tail('Outboard port cottage',
                [(-9.91,-3.40,.02),(-10.11,-3.56,.095)],
                [(-10.29,5.67,-3.59),(-10.34,4.70,-3.43),(-10.40,3.92,-3.58),
                 (-10.49,2.71,-3.69),(-10.61,1.83,-3.46)])),
            ('Short loop at the near eave',.032,roof_tail('Outboard port cottage',
                [(-9.74,-2.50,.016),(-10.03,-2.36,.082)],
                [(-10.23,5.75,-2.29),(-10.22,5.26,-2.32),(-10.17,4.72,-2.16)])),
            ('Port house upper ridge runner',.044,roof_tail('Outboard port cottage',
                [(-9.00,-5.37,.016),(-8.83,-4.88,.076),(-8.95,-4.24,.125),(-8.72,-3.65,.082),
                 (-8.69,-2.88,.11),(-8.83,-2.10,.072)])),
            ('Port front edge turns around the sill wall',.038,roof_tail('Outboard port cottage',
                [(-9.67,-2.09,.014),(-9.80,-1.58,.074),(-9.87,-1.05,.095)],
                [(-9.92,5.69,-.62),(-10.12,5.35,-.79),(-10.23,4.76,-.91),(-10.24,4.06,-1.20)])),
            ('Port wall sweep below the middle eave',.042,roof_tail('Outboard port cottage',
                [(-9.86,-4.10,.016),(-10.12,-4.09,.10)],
                [(-10.33,5.84,-4.09),(-10.37,5.43,-4.23),(-10.20,5.02,-4.73),(-10.21,4.73,-5.37),(-10.29,4.02,-5.84)])),
            ('Port cottage inner eave fall',.037,roof_tail('Outboard port cottage',
                [(-8.57,-2.79,.014),(-8.19,-2.71,.099),(-8.00,-2.43,.095)],
                [(-7.76,5.70,-2.41),(-7.75,5.16,-2.35),(-7.79,4.55,-2.10),(-7.82,3.97,-2.04),(-7.79,3.23,-2.45)])),
            ('Workshop sloping tiles fall across the outer wall',.042,roof_tail('Port side workshop on stepped terrace',
                [(-9.56,12.47,.016),(-9.84,12.99,.095),(-10.16,13.46,.096),(-10.39,13.85,.10)],
                [(-10.62,3.16,14.04),(-10.62,2.67,13.92),(-10.69,2.14,13.54),(-10.64,1.48,13.39)])),
            ('Workshop far edge curls toward the side wall',.034,roof_tail('Port side workshop on stepped terrace',
                [(-9.74,12.02,.013),(-10.02,12.37,.092),(-10.40,12.67,.087)],
                [(-10.65,3.19,12.66),(-10.66,2.68,12.93),(-10.60,2.43,13.26)])),
        ),
        (
            ('Central roof along the broken ridge',.039,roof_tail('Front port bay',
                [(-4.88,-9.35,.018),(-4.49,-9.26,.10),(-4.05,-9.26,.083),(-3.67,-9.39,.12),(-3.52,-9.7,.061)])),
            ('Central sloping course and long drop',.038,roof_tail('Front port bay',
                [(-4.60,-9.23,.017),(-4.76,-8.67,.088),(-4.67,-8.11,.07),(-4.56,-7.56,.095)],
                [(-4.48,5.61,-7.18),(-4.53,5.31,-6.96),(-4.62,4.79,-6.95),(-4.48,4.06,-6.88)])),
            ('Crossing fall toward the port corner',.033,roof_tail('Front port bay',
                [(-4.96,-9.13,.015),(-4.82,-8.47,.124),(-5.05,-7.90,.078)],
                [(-5.21,5.47,-7.38),(-5.25,4.95,-7.24),(-5.35,4.33,-7.15),(-5.29,3.65,-7.05)])),
            ('Short drop from the connecting cottage roof',.028,roof_tail('West dock house',
                [(-7.91,-8.91,.014),(-8.17,-8.82,.066),(-8.42,-8.65,.081)],
                [(-8.57,3.84,-8.60),(-8.51,3.25,-8.61),(-8.53,2.87,-8.44)])),
            ('Central bay outer face from the ridge',.042,roof_tail('Front port bay',
                [(-4.58,-9.60,.015),(-4.70,-9.47,.104),(-4.99,-9.40,.14),(-5.19,-9.26,.092)],
                [(-5.45,5.67,-9.21),(-5.48,5.44,-9.05),(-5.41,5.16,-8.91),(-5.37,5.10,-8.63)])),
            ('Central bay lateral run between tile courses',.034,roof_tail('Front port bay',
                [(-3.78,-9.21,.012),(-4.02,-8.83,.085),(-4.30,-8.56,.12),(-4.63,-8.54,.102),
                 (-4.90,-8.30,.115),(-5.08,-8.47,.074)])),
            ('Central bay shorter forward fall',.033,roof_tail('Front port bay',
                [(-3.88,-8.87,.012),(-3.79,-8.38,.081),(-3.86,-7.88,.092),(-3.75,-7.31,.082)],
                [(-3.65,5.33,-6.98),(-3.62,4.87,-6.96),(-3.80,4.51,-7.04)])),
            ('Central joining roof toward the western wall',.047,roof_tail('West dock house',
                [(-7.73,-12.09,.017),(-8.02,-12.38,.098),(-8.33,-12.38,.107)],
                [(-8.66,3.90,-12.41),(-8.67,3.29,-12.56),(-8.58,2.78,-12.28),(-8.52,2.08,-11.91),(-8.56,1.24,-12.13)])),
            ('Upper central roof long swept eave',.041,roof_tail('West raised roof house',
                [(-7.02,-12.22,.016),(-7.34,-12.33,.091),(-7.60,-12.48,.11),(-7.76,-12.57,.098)],
                [(-8.05,6.66,-12.62),(-8.11,6.23,-12.62),(-8.14,5.85,-12.81),(-8.22,5.47,-12.98)])),
            ('Upper central roof drapes down by the frame',.033,roof_tail('West raised roof house',
                [(-7.28,-13.76,.013),(-7.45,-13.45,.082),(-7.70,-13.53,.103)],
                [(-7.95,6.69,-13.61),(-7.99,6.12,-13.48),(-7.92,5.67,-13.13),(-7.91,5.11,-12.98)])),
        ),
        (
            ('East dock corner between the window and quoin',.046,roof_tail('East rear dock house',
                [(5.24,-19.54,.02),(5.52,-19.45,.08)],
                [(5.72,4.14,-19.37),(5.72,3.51,-19.73),(5.68,2.74,-19.65),
                 (5.73,1.66,-19.88),(5.62,.69,-19.77)])),
            ('East dock short sweep across the upper window edge',.031,roof_tail('East rear dock house',
                [(5.34,-18.89,.014),(5.58,-18.86,.063)],
                [(5.73,4.13,-18.90),(5.71,3.72,-18.78),(5.68,3.54,-18.39),(5.71,3.58,-18.08)])),
            ('Residence climbing from the timber gallery',.036,coords([
                (3.94,3.053,-9.95),(4.05,3.35,-9.90),(4.11,3.83,-9.84),(4.10,4.39,-9.96),
                (4.08,5.11,-10.09),(4.10,5.75,-10.28),(4.075,6.22,-10.52)])),
            ('Gallery end hanging clear of the balusters',.030,coords([
                (3.83,3.048,-8.79),(4.06,3.13,-8.59),(4.15,2.97,-8.41),
                (4.18,2.47,-8.40),(4.30,1.99,-8.45),(4.22,1.52,-8.23)])),
            ('Rear gallery along the window-side stone corner',.033,roof_tail('East stepped gallery house',
                [(4.80,-18.87,.012),(5.04,-19.05,.076)],
                [(5.18,7.03,-19.37),(5.20,6.51,-19.34),(5.19,6.10,-19.24),
                 (5.17,5.55,-19.19),(5.04,5.25,-19.20)])),
            ('East dock higher runner along the tiles',.040,roof_tail('East rear dock house',
                [(4.50,-19.36,.015),(4.72,-19.74,.095),(4.63,-20.06,.099),(4.85,-20.35,.086)])),
            ('East dock aft corner down to the plinth',.044,roof_tail('East rear dock house',
                [(5.01,-19.96,.017),(5.09,-20.24,.104),(5.15,-20.54,.106)],
                [(5.20,4.12,-20.77),(5.17,3.55,-20.64),(5.19,2.69,-20.57),(5.31,1.81,-20.53),(5.30,.68,-20.55)])),
            ('East dock shorter fall wraps the quoin',.034,roof_tail('East rear dock house',
                [(5.31,-19.66,.013),(5.56,-19.80,.098)],
                [(5.76,4.21,-19.91),(5.73,3.50,-19.86),(5.58,3.18,-20.17),(5.35,2.79,-20.41)])),
            ('High residence vine from the roof to the side',.043,roof_tail('East cantilevered front residence',
                [(3.52,-10.45,.014),(3.86,-10.71,.093),(4.16,-10.78,.109)],
                [(4.32,6.55,-10.81),(4.25,5.94,-10.75),(4.16,5.34,-10.59),(4.19,4.83,-10.56),(4.18,4.07,-10.34)])),
            ('High residence upper wall sweep beyond the window head',.034,roof_tail('East cantilevered front residence',
                [(3.56,-11.39,.012),(3.85,-11.43,.083),(4.05,-11.48,.100)],
                [(4.31,6.62,-11.53),(4.27,6.08,-11.62),(4.23,5.67,-11.71),(4.20,5.43,-11.27)])),
            ('Rear dock short fall at the opposite corner',.039,roof_tail('East rear dock house',
                [(3.92,-19.86,.014),(3.78,-20.10,.101),(3.62,-20.35,.09)],
                [(3.45,4.06,-20.70),(3.41,3.63,-20.69),(3.40,3.14,-20.67),(3.44,2.68,-20.58)])),
        ),
        (
            ('Foreground port tiles near the ridge',.037,roof_tail('Front hanging port cottage',
                [(-5.15,19.68,.016),(-5.26,20.31,.09),(-5.38,20.92,.08),(-5.22,21.64,.072),(-5.16,22.22,.09)],
                [(-5.11,2.38,22.57),(-5.13,1.78,22.41),(-5.04,.89,22.39),(-5.09,-.16,22.47)])),
            ('Foreground port outer corner fall',.036,roof_tail('Port hill cottage behind street',
                [(-7.01,19.36,.018),(-7.34,19.64,.092),(-7.64,19.91,.078)],
                [(-7.88,3.78,20.02),(-7.84,3.05,20.29),(-7.82,2.32,20.22),(-7.74,1.31,20.52)])),
            ('Foreground starboard stair cottage outside the glazing',.043,roof_tail('Starboard stair cottage',
                [(6.09,19.94,.02),(6.36,20.36,.086),(6.67,20.71,.081)],
                [(6.97,3.92,21.01),(6.94,3.15,21.16),(6.98,2.36,21.16),
                 (7.03,1.50,20.97),(6.97,.33,21.13)])),
            ('Foreground starboard short fall past the roof lip',.031,roof_tail('Front starboard hanging house',
                [(4.06,20.28,.014),(3.96,21.13,.083),(3.86,21.97,.075)],
                [(3.77,2.58,22.29),(3.76,2.07,22.20),(3.79,1.38,22.19)])),
            ('Foreground furnace lodging eave',.037,roof_tail('Starboard inboard furnace lodging',
                [(5.43,12.32,.017),(5.77,12.59,.088),(6.08,12.96,.079)],
                [(6.39,3.88,13.17),(6.40,3.19,13.13),(6.45,2.59,13.34),(6.48,1.88,13.48)])),
            ('Foreground port roof wraps the inner corner',.044,roof_tail('Front hanging port cottage',
                [(-4.71,19.98,.015),(-4.43,20.19,.091),(-4.16,20.18,.088),(-3.91,20.49,.11)],
                [(-3.76,2.39,20.71),(-3.73,1.67,20.75),(-3.82,.88,21.20),(-3.78,.06,21.15)])),
            ('Foreground port twin roof short drop by the far jamb',.033,roof_tail('Front hanging port cottage',
                [(-4.51,20.62,.012),(-4.44,21.16,.082),(-4.41,21.77,.095),(-4.40,22.09,.10)],
                [(-4.22,2.40,22.56),(-4.20,1.78,22.48),(-4.27,1.11,22.41)])),
            ('Foreground port hill roof ties across the upper tiles',.040,roof_tail('Port hill cottage behind street',
                [(-6.77,18.91,.016),(-6.46,19.27,.088),(-6.67,19.76,.113),(-6.53,20.09,.11),
                 (-6.23,20.48,.093),(-6.28,21.18,.08)])),
            ('Foreground starboard roof falls between the paired windows',.038,roof_tail('Front starboard hanging house',
                [(4.72,19.66,.017),(4.76,20.31,.085),(4.61,20.91,.116),(4.67,21.63,.099)],
                [(4.64,2.64,22.30),(4.65,2.05,22.18),(4.57,1.43,22.17),(4.65,.67,22.22),(4.62,-.17,22.19)])),
            ('Foreground starboard cottage eave curled past the gable',.034,roof_tail('Starboard stair cottage',
                [(5.99,18.74,.013),(6.36,18.95,.088),(6.61,19.25,.088),(6.72,19.31,.113)],
                [(6.98,3.89,19.56),(7.03,3.30,19.71),(6.99,2.71,19.99),(7.01,2.17,20.14)])),
            ('Furnace lodging forward corner below the roof lip',.037,roof_tail('Starboard inboard furnace lodging',
                [(5.32,13.02,.014),(5.43,13.58,.096),(5.72,14.13,.103),(5.85,14.58,.10)],
                [(5.87,3.90,15.02),(5.97,3.19,15.19),(6.11,2.64,15.18),(6.13,1.81,15.22)])),
        ),
        (
            ('West column irregular spiral',.061,surface.column('West tall stack',(-6.13,-12.30),
                [-.04,.64,1.52,2.35,3.15,3.99,4.91,5.81,6.66,7.48,8.29],
                [9.63,9.92,10.19,10.40,10.72,11.06,11.36,11.72,11.95,12.24,12.51])),
            ('West column interrupted second spiral',.044,surface.column('West tall stack',(-6.13,-12.30),
                [1.77,2.45,3.14,3.78,4.39,5.12,5.84,6.55,7.33],
                [9.71,9.99,10.33,10.64,10.96,11.28,11.58,11.84,12.11])),
            ('Stone ring along the forward parapet',.048,surface.parapet([
                (-2.38,9.65,.017),(-2.15,9.57,.08),(-1.73,9.67,.085),(-1.32,9.61,.047),
                (-.89,9.68,.079),(-.42,9.63,.075),(.01,9.68,.063)])),
            ('Stone ring uneven fall at port',.044,surface.parapet([(-2.38,9.63,.015),(-2.52,9.32,.054)])+coords([
                (-2.68,9.12,-9.56),(-2.76,8.83,-9.42),(-2.97,8.47,-9.46),(-3.16,7.91,-9.60)])),
            ('Stone ring short fall at center',.031,surface.parapet([(-.88,9.64,.013),(-.92,9.28,.055)])+coords([
                (-.85,9.07,-8.94),(-.97,8.77,-9.02),(-.88,8.35,-9.05)])),
        ),
        (
            ('Right bridge outboard stringer',.024,coords([
                (4.83,.51,1.533),(4.60,.46,1.572),(4.31,.30,1.589),
                (4.07,.20,1.587),(3.97,.08,1.58),(3.92,-.14,1.607)])),
            ('Right bridge rear stringer',.022,coords([
                (4.48,.40,-1.17),(4.25,.30,-1.199),(4.07,.23,-1.2),
                (3.81,.11,-1.22),(3.79,-.09,-1.23)])),
            ('Right bridge short hanging tip',.019,coords([
                (4.72,.55,1.532),(4.66,.46,1.568),(4.65,.21,1.634),
                (4.72,.02,1.68),(4.66,-.14,1.709)])),
        ),
    )


def legacy_vines(scene):
    overgrowth = bpy.data.collections['TERRACE_OVERGROWTH']
    trunks = tuple(sorted({obj.name.split(' tangled stems')[0]+' '
                           for obj in overgrowth.objects if ' tangled stems' in obj.name}))
    trailing = ('Bow arch shoulder wisteria','Conservatory underside wisteria','Port cottage corner wisteria')
    selected = [obj for obj in overgrowth.objects if obj.name.startswith(trunks)]
    selected.extend(obj for obj in bpy.data.collections['TERRACE_PLANTING'].objects
                    if obj.name.startswith(trailing) and any(stem in obj.name for stem in
                       (' hanging stem ',' leaf drop',' pendent flowers')))
    for obj in selected:
        assert obj.name in scene.objects
    return selected


def review_renderer(scene, output):
    scene.render.engine = 'BLENDER_WORKBENCH'
    scene.render.resolution_x,scene.render.resolution_y = 1480,1060
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = 'PNG'
    style = scene.display.shading
    style.light = 'STUDIO'
    style.color_type = 'MATERIAL'
    style.show_shadows = True
    style.show_cavity = True
    style.cavity_type = 'BOTH'
    style.background_type = 'WORLD'
    if scene.world is None:
        scene.world = bpy.data.worlds.new('Vine review background')
    scene.world.color = (.075,.083,.095)

    def shot(name):
        scene.render.filepath = str(output/(name+'.png'))
        bpy.ops.render.render(write_still=True)

    return shot


def render_views(scene, output, legacy, refined, *, final=False):
    original_camera = scene.camera
    shot = review_renderer(scene, output)
    for obj in legacy:
        obj.hide_render = False
    refined.hide_render = True
    shot('main-before')
    refined.hide_render = False
    for obj in legacy:
        obj.hide_render = True
    shot('main-refined' if final else 'main-primary')

    camera = bpy.data.objects.new('Temporary vine preview',bpy.data.cameras.new('Temporary vine preview'))
    scene.collection.objects.link(camera)
    scene.camera = camera
    camera.data.type = 'ORTHO'
    views = (
        ('01-port-roof',(-19,10.2,.6),(-8.4,4.75,-3.75),11.2),
        ('02-central-roofs',(-14.2,11.2,1.1),(-4.75,5.15,-9.2),11.8),
        ('03-starboard-houses',(19,9.8,-20),(4.7,3.65,-15.2),14.5),
        ('04-foreground',(1.4,10.4,33.5),(0,1.78,20),19),
        ('05-column-and-ring',(-14,14,-1),(-3.80,9.75,-13),14.8),
        ('06-starboard-bridge',(4.36,2.68,7.73),(4.10,.30,.76),6.5),
        ('starboard-profile',(49,15,4),(3,3,1),53),
    )
    if final:
        views += (
            ('ivy-leaves-detail',(-14.6,7.9,-.55),(-10.11,5.7,-3.93),5.3),
            ('ivy-branch-detail',(-8.0,8.3,-5.4),(-4.65,5.65,-8.1),4.6),
        )
    for label,eye,target,span in views:
        camera.location = world(*eye)
        camera.rotation_euler = (world(*target)-camera.location).to_track_quat('-Z','Y').to_euler()
        camera.data.ortho_scale = span
        shot(label)
    scene.camera = original_camera


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('blend',type=Path)
    args.add_argument('review',type=Path)
    args.add_argument('--no-render',action='store_true')
    options = args.parse_args(sys.argv[sys.argv.index('--')+1:])
    blend,review = options.blend.resolve(),options.review.resolve()
    source = Path(bpy.data.filepath).resolve()
    if not source.is_file() or blend==source or bpy.data.collections.get(COLLECTION_NAME):
        raise ValueError('Open the unmodified source and choose a different output .blend path')

    scene = bpy.context.scene
    model = bpy.data.collections['SKY_CASTLE']
    original = [obj for obj in model.all_objects if obj.type=='MESH']
    legacy = legacy_vines(scene)
    refined = bpy.data.collections.new(COLLECTION_NAME)
    model.children.link(refined)
    bark = bpy.data.materials.new('Refined vine stems | gray')
    bark.diffuse_color = (.34,.34,.34,1)
    for name,routes in zip(REGIONS,primary_routes(CastleSurfaces(original)),strict=True):
        zone = bpy.data.collections.new(name)
        refined.children.link(zone)
        stems = [make_primary(zone,bark,*route) for route in routes]
        length = sum(stem['length_m'] for stem in stems)
        print(f'VEGETATION {name}: {len(stems)} stems, {length:.2f} m')
    for obj in legacy:
        obj.hide_render = obj.hide_viewport = True
    print('VEGETATION',len(refined.all_objects),'new primaries,',len(legacy),'legacy meshes hidden')
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(blend))
    if not options.no_render:
        review.mkdir(parents=True,exist_ok=True)
        render_views(scene,review,legacy,refined)


if __name__=='__main__':
    main()

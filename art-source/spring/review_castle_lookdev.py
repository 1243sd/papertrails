"""Render the first material study from the articulated spring castle .blend."""

import argparse
import sys
from pathlib import Path
from zlib import crc32

import bpy
import numpy as np
from mathutils import Vector


CROWN_REPAIR_EDGES = ('Crown short weld ','Crown patch rivet ','Aft crown seam')
BOW_SHOULDERS = ('Port cottages shared masonry shoulder','Condenser cottages shared masonry shoulder')
BOW_FLANKS = (*BOW_SHOULDERS,'Port nose masonry ledge','Starboard nose masonry ledge')
LOWER_SHEETS = ('Lower port machinery apron','Front main boiler reapplied cladding','Aft vessel new armour courses')


def linear_color(hex_color):
    channels = [int(hex_color[i:i+2], 16)/255 for i in (0,2,4)]
    return (*[n/12.92 if n<=.04045 else ((n+.055)/1.055)**2.4 for n in channels],1)


def principled(name, color, metal=0, rough=.65, material=None):
    material = material or bpy.data.materials.new('Spring sample | '+name)
    material.diffuse_color = linear_color(color)
    tree = material.node_tree
    tree.nodes.clear()
    shader = tree.nodes.new('ShaderNodeBsdfPrincipled')
    out = tree.nodes.new('ShaderNodeOutputMaterial')
    shader.location,out.location = (420,180),(760,180)
    tree.links.new(shader.outputs['BSDF'],out.inputs['Surface'])
    for key,value in (('Base Color',linear_color(color)),('Metallic',metal),('Roughness',rough)):
        shader.inputs[key].default_value = value
    return material,shader,out


def noise(tree, vector, scale, detail=2):
    node = tree.nodes.new('ShaderNodeTexNoise')
    node.inputs['Scale'].default_value = scale
    node.inputs['Detail'].default_value = detail
    tree.links.new(vector,node.inputs['Vector'])
    return node.outputs['Fac']


def ramp(tree, factor, points):
    node = tree.nodes.new('ShaderNodeValToRGB')
    node.color_ramp.interpolation = 'EASE'
    for i,(stage,hex_color) in enumerate(points):
        entry = node.color_ramp.elements[i] if i<2 else node.color_ramp.elements.new(stage)
        entry.position,entry.color = stage,linear_color(hex_color)
    tree.links.new(factor,node.inputs['Fac'])
    return node.outputs['Color']


def worn_surface(name, mid, shades, *, metal=0, rough=.65, scale=1.6, grain=(1,1,1),
                 accent=None, grooves=.015, flecks=12, corrosion=0):
    material,shader,out = principled(name,mid,metal,rough)
    tree = material.node_tree
    coordinates = tree.nodes.new('ShaderNodeTexCoord').outputs['Object']
    coordinates.node.location = (-950,70)
    stretch = tree.nodes.new('ShaderNodeVectorMath')
    stretch.location = (-735,70)
    stretch.operation = 'MULTIPLY'
    stretch.inputs[1].default_value = grain
    tree.links.new(coordinates,stretch.inputs[0])
    coords = stretch.outputs['Vector']
    coarse = noise(tree,coords,scale,3)
    coarse.node.location = (-520,340)
    base = ramp(tree,coarse,((.24,shades[0]),(.80,shades[1])))
    base.node.location = (-290,370)
    if accent:
        tint,threshold = accent
        spot = noise(tree,coords,scale*2.8,3)
        spot.node.location = (-520,40)
        mask = ramp(tree,spot,((threshold-.11,'000000'),(threshold,'FFFFFF')))
        mask.node.location = (-290,40)
        mix = tree.nodes.new('ShaderNodeMixRGB')
        mix.location = (170,340)
        tree.links.new(mask,mix.inputs[0])
        tree.links.new(base,mix.inputs[1])
        mix.inputs[2].default_value = linear_color(tint)
        base = mix.outputs['Color']
        bare = tree.nodes.new('ShaderNodeMath')
        bare.location = (10,-140)
        bare.operation = 'MULTIPLY_ADD'
        bare.inputs[1].default_value = -metal
        bare.inputs[2].default_value = metal
        tree.links.new(mask,bare.inputs[0])
        tree.links.new(bare.outputs[0],shader.inputs['Metallic'])
    tree.links.new(base,shader.inputs['Base Color'])
    texture = noise(tree,coords,flecks,2)
    texture.node.location = (-520,-295)
    bump = tree.nodes.new('ShaderNodeBump')
    bump.location = (170,-370)
    bump.inputs['Strength'].default_value = .26
    bump.inputs['Distance'].default_value = grooves
    tree.links.new(texture,bump.inputs['Height'])
    tree.links.new(bump.outputs['Normal'],shader.inputs['Normal'])
    variation = tree.nodes.new('ShaderNodeMath')
    variation.location = (170,110)
    variation.operation = 'MULTIPLY_ADD'
    variation.inputs[1].default_value = .24
    variation.inputs[2].default_value = rough-.12
    tree.links.new(coarse,variation.inputs[0])
    tree.links.new(variation.outputs[0],shader.inputs['Roughness'])
    if corrosion and accent:
        # Broken oxide hides bare metal and forms clusters of pits around coarser flakes.
        pits = tree.nodes.new('ShaderNodeTexVoronoi')
        pits.feature = 'F1'
        pits.inputs['Scale'].default_value = 23
        tree.links.new(coordinates,pits.inputs['Vector'])
        hollows = ramp(tree,pits.outputs['Distance'],((.16,'FFFFFF'),(.53,'000000')))
        affected = tree.nodes.new('ShaderNodeMath')
        affected.operation = 'MULTIPLY'
        tree.links.new(mask,affected.inputs[0])
        tree.links.new(hollows,affected.inputs[1])
        hole_normal = tree.nodes.new('ShaderNodeBump')
        hole_normal.invert = True
        hole_normal.inputs['Strength'].default_value = .78
        hole_normal.inputs['Distance'].default_value = corrosion
        tree.links.new(bump.outputs[0],hole_normal.inputs['Normal'])
        tree.links.new(affected.outputs[0],hole_normal.inputs['Height'])
        tree.links.new(hole_normal.outputs[0],shader.inputs['Normal'])

        cavity = tree.nodes.new('ShaderNodeMixRGB')
        tree.links.new(affected.outputs[0],cavity.inputs[0])
        tree.links.new(base,cavity.inputs[1])
        cavity.inputs[2].default_value = linear_color('352520')
        tree.links.new(cavity.outputs[0],shader.inputs['Base Color'])

        oxidized = tree.nodes.new('ShaderNodeMath')
        oxidized.operation = 'MULTIPLY_ADD'
        tree.links.new(mask,oxidized.inputs[0])
        oxidized.inputs[1].default_value = .19
        tree.links.new(variation.outputs[0],oxidized.inputs[2])
        tree.links.new(oxidized.outputs[0],shader.inputs['Roughness'])
        bpy_nodes = (pits,hollows.node,affected,hole_normal,cavity,oxidized)
        for node,location in zip(bpy_nodes,((-730,-480),(-510,-580),(-250,-650),(160,-690),(168,590),(175,-120)),strict=True):
            node.location = location
    return material,shader,out


def plant_materials():
    prefix_palettes = {
        'LEAF_YOUNG': '92B569', 'LEAF_FRESH': '70A35D', 'LEAF_MATURE': '547C50',
        'CHERRY_BUD': 'C85C88', 'CHERRY_HALF_OPEN': 'E989AA', 'CHERRY_OPEN': 'F8BDCE',
        'Cherry stamens': 'D99D69', 'Leaf vein': '8CA864',
        'Cherry root and fork moss': '596841', 'Refined vine stems': '55543C',
        'Ivy clay | raised': '7A8B55',
        **{f'Ivy clay | blade {i}': c for i,c in enumerate(
            ('516F3D','618049','3C593A','729154','4C683F'),1)},
        **{f'Planting foliage {i}': c for i,c in enumerate(('4A693D','65854A','456441'))},
        **{f'Planting blossom {i}': c for i,c in enumerate(('B66F87','D5A4B2','E7C1C9'))},
        **{f'Moss clay {i}': c for i,c in enumerate(
            ('3F5031','52623B','56653E','5A6F40','657546','73834F'),1)},
    }
    result = []
    for material in bpy.data.materials:
        color = next((value for key,value in prefix_palettes.items() if material.name.startswith(key)),None)
        if color:
            result.append(principled(material.name,color,rough=.78,material=material))
    return result


def apply_pennant_palette(model):
    cloth = [principled('Signal cloth '+name,color,rough=.78) for name,color in (
        ('white','FFF6E6'),('red','DD3544'),('yellow','F3C02C'),('green','39A65A'),('blue','2E83D1'),
    )]
    for obj in model.all_objects:
        animation = obj.get('art_motion','')
        if obj.type!='MESH' or obj.hide_render or not animation.startswith(('PENNANT_CROWN_','PENNANT_STERN_')):
            continue
        parts = animation.split('_')
        start = int(parts[-2])-1 if parts[1]=='STERN' else 0
        material = cloth[(start+int(parts[-1])-1)%len(cloth)][0]
        for slot in obj.material_slots:
            slot.link = 'OBJECT'
            slot.material = material
    return cloth


def world_bounds(obj):
    points = [obj.matrix_world@Vector(corner) for corner in obj.bound_box]
    return tuple((min(p[i] for p in points),max(p[i] for p in points)) for i in range(3))


def runoff_surface(wall, components, plaster):
    """Pack a gravity-aligned stain mask for each sill-bearing facade."""
    bounds = world_bounds(wall)
    rng = np.random.default_rng(crc32(wall.name.encode()))
    size = 384
    material = plaster.copy()
    material.name = 'Spring sample | Rain streaks | '+wall.name.split(' chamfered')[0]
    tree = material.node_tree
    shader = next(n for n in tree.nodes if n.type=='BSDF_PRINCIPLED')
    out = next(n for n in tree.nodes if n.type=='OUTPUT_MATERIAL')
    position = tree.nodes.new('ShaderNodeNewGeometry')
    axes, normals = (tree.nodes.new('ShaderNodeSeparateXYZ') for _ in range(2))
    tree.links.new(position.outputs['Position'],axes.inputs[0])
    tree.links.new(position.outputs['True Normal'],normals.inputs[0])

    def operation(name, first, second, third=None):
        node = tree.nodes.new('ShaderNodeMath')
        node.operation = name
        for i,value in enumerate((first,second,third)):
            if value is not None:
                if isinstance(value,(int,float)):
                    node.inputs[i].default_value = value
                else:
                    tree.links.new(value,node.inputs[i])
        return node.outputs[0]

    total = None
    for side,label,horizontal,depth,sign in (
        ('front','facade 1 ',0,1,-1),('back','facade -1 ',0,1,1),('side','side light',1,0,1),
    ):
        sills = [obj for obj in components if label in obj.name]
        if not sills:
            continue
        left,right = bounds[horizontal]
        bottom,top = bounds[2]
        span,height = right-left,top-bottom
        x,z = np.meshgrid(np.linspace(left,right,size),np.linspace(bottom,top,size))
        mask = np.zeros((size,size),dtype=np.float32)

        def trail(center,start,length,width,opacity):
            at = np.clip((start-z)/length,0,1)
            wandering = width*(.48*np.sin(17*at+center)+.25*np.sin(39*at+center))
            seam = center+wandering*at
            tapered = width*(.20+.80*(1-at)**.7)
            course = np.exp(-((x-seam)/tapered)**2)
            flow = (start>=z)*np.clip((1-at)*1.45,0,1)
            breaks = .88+.09*np.sin(43*z+41*x)+.09*np.sin(133*x+69*z)
            np.maximum(mask,opacity*course*flow*breaks,out=mask)

        for sill in sills:
            extent = world_bounds(sill)
            a,b = extent[horizontal]
            start = extent[2][0]+.015
            for position_fraction in (.23,.72):
                trail(a+(b-a)*position_fraction,start,
                      rng.uniform(.53,1.18),rng.uniform(.056,.120),rng.uniform(.65,.91))
        for position_fraction in (.19,.78):
            center = left+span*(position_fraction+rng.uniform(-.075,.075))
            trail(center,top-.08,rng.uniform(.50,1.18),rng.uniform(.068,.17),rng.uniform(.34,.65))

        image = bpy.data.images.new(material.name+' | '+side,width=size,height=size)
        image.colorspace_settings.name = 'Non-Color'
        pixels = np.ones((size,size,4),dtype=np.float32)
        pixels[:,:,:3] = np.clip(mask,0,1)[:,:,None]
        image.pixels.foreach_set(pixels.ravel())
        image.update()
        image.pack()
        texture = tree.nodes.new('ShaderNodeTexImage')
        texture.label = 'Runoff under the '+side+' window sills'
        texture.image,texture.extension = image,'CLIP'
        uv = tree.nodes.new('ShaderNodeCombineXYZ')
        tree.links.new(operation('MULTIPLY_ADD',axes.outputs[horizontal],1/span,-left/span),uv.inputs[0])
        tree.links.new(operation('MULTIPLY_ADD',axes.outputs[2],1/height,-bottom/height),uv.inputs[1])
        tree.links.new(uv.outputs[0],texture.inputs['Vector'])
        facing = operation('GREATER_THAN',operation('MULTIPLY',normals.outputs[depth],sign),.56)
        projected = operation('MULTIPLY',texture.outputs['Color'],facing)
        total = projected if total is None else operation('MAXIMUM',total,projected)

    if total is not None:
        mix = tree.nodes.new('ShaderNodeMixRGB')
        mix.label = 'Dark mineral and soot runoff over plaster'
        tree.links.new(total,mix.inputs[0])
        tree.links.new(shader.inputs['Base Color'].links[0].from_socket,mix.inputs[1])
        mix.inputs[2].default_value = linear_color('918474')
        tree.links.new(mix.outputs[0],shader.inputs['Base Color'])
    return material,shader,out


def apply_samples(model, *, full=False):
    presets = {
        'steel': worn_surface('Blue gray boiler steel','7A959F',('59717C','9EB8BF'),
                              metal=.61,rough=.55,grain=(1.4,1.4,.4),accent=('9C7962',.74)),
        'boiler': worn_surface('Charcoal boiler iron','30353C',('1E2228','414952'),
                               metal=.72,rough=.48,scale=.95,grain=(1.2,1.2,.63),
                               accent=('67574C',.76),grooves=.014,corrosion=.034),
        'bezel': worn_surface('Dark turned iron','697277',('485052','838F93'),
                              metal=.72,rough=.46,scale=3.7,grooves=.009),
        'socket': principled('Worn pewter sight rim','ACA99C',metal=.68,rough=.39),
        'lens': principled('Dark round sight glass','09131B',metal=.88,rough=.28),
        'collar': worn_surface('Warm gray formed collar','898985',('646565','A7A9A3'),
                               metal=.46,rough=.61,grain=(1.6,1.6,.38),accent=('756457',.75)),
        'case': worn_surface('Warm iron hull','895F49',('684332','A57B60'),
                             metal=.39,rough=.63,grain=(1.4,1.4,.59),accent=('5D372B',.78),
                             grooves=.026,flecks=31,corrosion=.061),
        'plates': worn_surface('Weathered red brown facing','A77957',('80533D','C49669'),
                               metal=.42,rough=.63,grain=(1.6,1.6,.58),accent=('744635',.78),
                               grooves=.023,flecks=28,corrosion=.057),
        'flank': worn_surface('Rolled bow shoulder iron','76503B',('503024','966A4C'),
                              metal=.63,rough=.51,grain=(1.55,1.55,.46),accent=('543223',.76),
                              grooves=.021,flecks=27,corrosion=.049),
        'keel': worn_surface('Blackened keel iron','352F2B',('211E1C','494039'),
                             metal=.69,rough=.55,grain=(1.1,1.1,.43),accent=('774932',.71),
                             grooves=.018,flecks=22,corrosion=.04),
        'oxide': worn_surface('Rust brown boiler plating','644030',('42291E','81533A'),
                              metal=.54,rough=.62,grain=(1.25,1.25,.56),accent=('905532',.73),
                              grooves=.023,flecks=26,corrosion=.047),
        'copper': worn_surface('Oxidized copper','B29773',('8D755A','CEAE82'),
                               metal=.77,rough=.58,grain=(1.2,1.2,.65),accent=('729487',.75)),
        'dark': worn_surface('Dark engine iron','647A88',('4A5E70','8398A4'),metal=.28,rough=.67),
        'fastener': principled('Exposed steel or bronze fastener','C2A379',metal=.83,rough=.42),
        'windows': principled('Slate blue dark glass','658C96',metal=.10,rough=.31),
        'plaster': worn_surface('Weathered warm gray plaster','CEC5B4',('B5A58F','E1D7C4'),
                                rough=.89,scale=2,accent=('A69A86',.74),grooves=.011),
        'stone': worn_surface('Gray limestone','A5A394',('807E73','BCB5A6'),
                              rough=.84,scale=2,grooves=.021),
        'brick': worn_surface('Soft terracotta tiles','C38380',('A86366','D89C91'),
                              rough=.76,scale=5,grooves=.014),
        'wood': worn_surface('Old oak joinery','5D4739',('48382F','755D48'),
                             rough=.77,scale=4,grain=(3,3,.37),grooves=.012),
        'shutters': worn_surface('Old green shutters','6B7F68',('4C654F','849175'),
                                 rough=.71,scale=3,grain=(1,1,.31)),
        'canvas': worn_surface('Weathered ochre sailcloth','D3BD9C',('AC9579','E8D5B4'),rough=.88,scale=3),
        'lawn': worn_surface('Spring lawn','7DA668',('5E834D','9BBC7E'),rough=.88,scale=1.5),
        'soil': principled('Terrace soil','554936',rough=.92),
        'paving': worn_surface('Weathered paving','AAA494',('817F72','BDB5A3'),rough=.88,scale=2),
        'pink': principled('Faded spring cloth','AF7684',rough=.88),
        'pink_light': principled('Pale spring petals','E6B6C5',rough=.78),
        'lamp': principled('Warm lamp glass','D5AC6F',rough=.34),
        'garden_glass': principled('Greenhouse glazing','B7D9D6',rough=.20),
    }
    house_prefixes = ('Boiler hall front keeper lodgings','East cantilevered front residence',
                      'West raised roof house','West dock house','Bow keeper cottage',
                      'Residence timber gallery','Front port bay platform')
    # These modules reuse house materials in the blockout, including the shutters
    # on the aft boiler. Keep the warm metal conversion local to the machinery.
    engineering = {obj for module in ('UNDERCARRIAGE_STUDY','RECESSED_TRANSMISSION_BAY',
                                      'EXPOSED_DRIVE_TRAIN','OUTBOARD_WINGS','Bow_Assembly')
                   for obj in model.children[module].all_objects}
    lower_finishes = {
        'Dark blue-green cast iron':'keel','Hull framework':'keel','Copper boiler skin':'oxide',
        'Oxidized copper and shutters':'keel','Weathered stone footing':'keel',
        'Glass and core massing':'oxide','Warm plaster over rubble':'oxide',
        'Mechanical gray inner':'keel','Mechanical gray strap':'keel','Mechanical gray shell':'oxide',
        'Dented hull sheet steel':'keel','Old folded sheet steel':'oxide',
        'Replacement hull patches':'oxide','Raised weld repairs and rivets':'fastener',
    }
    boiler_prefixes = ('Fore low boiler |','Offset intermediate boiler |','Crown |',
                       'Continuous domed crown shell','Left crown eye','Right crown eye',
                       'Crown fitted repair plate','Crown perimeter walk support slab',*CROWN_REPAIR_EDGES)
    house_materials = {
        'Warm plaster over rubble':'plaster','Weathered stone footing':'stone','Smoked oak frame':'wood',
        'Kiln red clay roof':'brick','Oxide red clay roof':'brick','Deep terracotta laps':'brick',
        'Workshop blue glass':'windows','Oxidized copper and shutters':'shutters',
        'Dark blue-green cast iron':'dark','Riveted brass and bronze':'fastener','Lean-to timber cladding':'wood',
        'Replacement timber boards':'wood','Split and worn timber boards':'wood',
        'Deep shadow inside service doorway':'dark','Dented hull sheet steel':'dark','Old folded sheet steel':'steel',
    }
    if full:
        house_materials.update({
            'Copper boiler skin':'steel','Crown masonry course 0':'stone','Crown masonry course 1':'stone',
            'Crown masonry course 2':'stone','Replacement hull patches':'bezel','Raised weld repairs and rivets':'bezel',
            'Gray stepped masonry':'stone','Warm stone edges':'stone','Gray deck edge':'stone','Ivory massing':'plaster',
            'Hull framework':'dark','Gray rail and framework':'dark','Muted brass':'fastener',
            'Garden housing masonry':'plaster','Garden housing stone sills':'stone','Garden housing braced galleries':'wood',
            'Gray garden ground':'lawn','Paving':'paving','Planting soil':'soil','Conservatory glass':'garden_glass',
            'Glass and core massing':'windows','Weathered ochre sailcloth':'canvas','Faded moss and hemp sail seams':'wood',
            'Spiral stair gray iron':'dark','Spiral stair weathered treads':'wood','Spiral stair worn nosing':'bezel',
            'Outer garden flag cord | gray':'wood','Stern fittings | dark gray':'dark',
            'Stern flower petals | porcelain gray':'pink_light','Stern flower petals | soft gray':'pink',
            'Stern foliage | gray':'lawn','Stern pennant cloth | dark':'shutters',
            'Stern pennant cloth | medium':'pink','Stern pennant cloth | light':'canvas',
            'Stern planters | gray terracotta study':'brick','Lamp panes | light gray':'lamp',
            'Aged vine stems, neutral gray':'wood','Stair ivy stem | gray':'wood','Stair ivy leaves | gray':'shutters',
            'Cherry tertiary twigs | gray':'wood','Cherry branch gray':'wood',
        })
        _,glass,_ = presets['garden_glass']
        glass.inputs['Alpha'].default_value = .27
        glass.inputs['Transmission Weight'].default_value = .42
    walls = {obj.name.removesuffix(' chamfered stone walls'):obj for obj in model.all_objects
             if obj.name.endswith(' chamfered stone walls') and not obj.hide_render and
             (full or obj.name.startswith(house_prefixes[:4]) and 'under garden |' not in obj.name)}
    by_house = {name:[] for name in walls}
    for obj in model.all_objects:
        if not obj.hide_render and obj.name.endswith(' sill'):
            for name,sills in by_house.items():
                if obj.name.startswith(name+' '):
                    sills.append(obj)
    wall_finishes = {walls[house].name:runoff_surface(walls[house],sills,presets['plaster'][0])
                     for house,sills in by_house.items() if sills}
    # Hull sheet materials also occur on roofs and side boilers. Only the articulated
    # bow may use the two copper-brown finishes, including on the original cheek plates.
    bow = set(model.children['Bow_Assembly'].all_objects)
    counts = {}
    for obj in model.all_objects:
        if obj.type not in ('MESH','CURVE') or obj.hide_render:
            continue
        name = obj.name
        kind = None
        if name.startswith(boiler_prefixes):
            kind = ('collar' if 'collar' in name else
                    'boiler' if 'support slab' in name else
                    'lens' if 'dark face' in name else
                    'socket' if 'rounded socket' in name else
                    'bezel' if name.startswith(CROWN_REPAIR_EDGES) or any(
                        part in name for part in ('crown eye','Dome lap','rivets','repair plate')) else
                    'boiler')
        elif full and ' tall stack ' in name and not name.endswith(' masonry foot'):
            kind = 'boiler'
        elif name.startswith(('Port intake','Starboard intake')):
            kind = 'keel' if 'recessed' in name else 'fastener' if 'fastener' in name else 'case'
        elif name in BOW_FLANKS:
            kind = 'flank'
        elif name == 'Forward machinery saddle':
            kind = 'oxide'
        elif name.startswith((
            'Upper_Hull','Bow_LowerJaw_MainShell','Port overlapping cheek','Starboard overlapping cheek',
        )):
            kind = 'case'
        elif name.startswith(('Formed upper plate','Jaw bent belly plate','Folded intake brow','Intake hanging plate','Jaw inset panel')):
            kind = 'plates'
        elif name.startswith(('Bow_LowerJaw_FrontRim','Bow_LowerJaw_LowerBand','Bow_LowerJaw_UpperBand')):
            kind = 'copper'
        elif name.startswith(('Upper rolled plate rivets','Jaw folded plate rivets','Brow collar')):
            kind = 'fastener'
        elif name.startswith(('Mouth_','Recessed toothed','Mouth rotor','Actuator_','Hinge_','Jaw_Left_','Jaw_Right_')):
            kind = 'fastener' if 'Piston' in name or 'paddle' in name or 'rotor' in name else 'keel'
        elif name.startswith(('GEAR_BOW_MAIN','GEAR_BOW_REAR','GEAR_STARBOARD')):
            kind = 'copper' if 'bronze' in name or 'gear' in name.lower() else 'keel'
        for slot in obj.material_slots:
            key = kind
            if not key and slot.material and (full or name.startswith(house_prefixes)):
                source = slot.material.name.split('.')[0]
                if obj in engineering or name.startswith(LOWER_SHEETS):
                    key = lower_finishes.get(source)
                key = key or house_materials.get(source)
            if key:
                if key in ('case','plates') and obj not in bow:
                    raise ValueError(f'Bow finish outside Bow_Assembly: {name}')
                slot.link = 'OBJECT'
                slot.material = wall_finishes.get(name,presets[key])[0] if key=='plaster' else presets[key][0]
                counts[key] = counts.get(key,0)+1
    assert all(counts.get(k,0)>0 for k in ('collar','case','plates','plaster','brick','fastener','oxide','keel'))
    for name in BOW_FLANKS:
        assert model.all_objects[name].active_material == presets['flank'][0], name
    print('SAMPLE MATERIAL SLOTS',counts,flush=True)
    pennants = apply_pennant_palette(model) if full else []
    return list(presets.values())+list(wall_finishes.values())+plant_materials()+pennants


def light_rig(scene):
    setup = bpy.data.collections.new('Spring sample lights and cameras')
    scene.collection.children.link(setup)
    center = Vector((-.6,-18.9,3))
    for name,kind,offset,color,energy,size in (
        ('Soft warm front sun','SUN',(.57,-.73,.69),'FFF3E6',2.35,.19),
        ('Blue sky reflection from the side','AREA',(-12,-8,13),'E5F2FF',3150,19),
        ('Warm bounce below the bow','AREA',(4,-12,-8),'FFE5CD',1550,18),
        ('Open sky rim','AREA',(7,9,9),'E6F5FF',3000,20),
    ):
        data = bpy.data.lights.new(name,kind)
        obj = bpy.data.objects.new(name,data)
        setup.objects.link(obj)
        obj.location = center+Vector(offset)
        obj.rotation_euler = (center-obj.location).to_track_quat('-Z','Y').to_euler()
        data.color = linear_color(color)[:3]
        data.energy = energy
        if kind=='SUN':
            data.angle = size
        else:
            data.shape = 'DISK'
            data.size = size
    world = bpy.data.worlds.new('Spring sample sky')
    if world.node_tree is None:
        world.use_nodes = True
    nodes = world.node_tree.nodes
    nodes.clear()
    output,background = (nodes.new(typ) for typ in ('ShaderNodeOutputWorld','ShaderNodeBackground'))
    sky = nodes.new('ShaderNodeTexCoord')
    axis = nodes.new('ShaderNodeSeparateXYZ')
    world.node_tree.links.new(sky.outputs['Normal'],axis.inputs[0])
    color = ramp(world.node_tree,axis.outputs['Z'],((0,'AFD5F2'),(.38,'67AFE5')))
    # Preserve the visible sky. Only reflected and indirect light below the
    # horizon should pick up the warm bounce from the engine room.
    bounce = ramp(world.node_tree,axis.outputs['Z'],((0,'CCD3D7'),(.38,'AB9482')))
    rays = nodes.new('ShaderNodeLightPath')
    mix = nodes.new('ShaderNodeMixRGB')
    world.node_tree.links.new(rays.outputs['Is Camera Ray'],mix.inputs[0])
    world.node_tree.links.new(bounce,mix.inputs[1])
    world.node_tree.links.new(color,mix.inputs[2])
    world.node_tree.links.new(mix.outputs['Color'],background.inputs['Color'])
    background.inputs['Strength'].default_value = .95
    world.node_tree.links.new(background.outputs[0],output.inputs['Surface'])
    scene.world = world

    cameras = {}
    for name,target,direction,width in (
        ('Sample composition',(-.88,-18.80,2.36),(.38,-1,.075),20.5),
        ('Bow profile',(-.66,-19.06,-.03),(.72,-1,.06),13.3),
        ('Boiler and ivy',(-.59,-18.9,5.85),(.35,-1,.19),13.1),
        ('Three boiler tiers',(.10,-16.8,10.25),(.36,-1,.11),18.75),
    ):
        camera = bpy.data.objects.new(name,bpy.data.cameras.new(name))
        setup.objects.link(camera)
        focus = Vector(target)
        camera.location = focus+Vector(direction).normalized()*52
        camera.rotation_euler = (focus-camera.location).to_track_quat('-Z','Y').to_euler()
        camera.data.type = 'ORTHO'
        camera.data.ortho_scale = width
        cameras[name] = camera
    return cameras


def render(scene, folder, name, camera):
    scene.camera = camera
    scene.render.filepath = str(folder/(name+'.png'))
    bpy.ops.render.render(write_still=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('blend',type=Path)
    parser.add_argument('folder',type=Path)
    parser.add_argument('--draft',action='store_true')
    options = parser.parse_args(sys.argv[sys.argv.index('--')+1:])
    options.folder.mkdir(parents=True,exist_ok=True)
    scene = bpy.context.scene
    scene.frame_set(1)
    model = scene.collection.children['SKY_CASTLE']
    cameras = light_rig(scene)
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 10 if options.draft else 24
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 5
    scene.render.use_persistent_data = True
    scene.render.resolution_x,scene.render.resolution_y = 1440,1080
    scene.render.resolution_percentage = 62 if options.draft else 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.film_transparent = False
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'None'
    scene.view_settings.exposure = .35
    main_camera = cameras['Sample composition']
    materials = apply_samples(model)
    if not options.draft:
        neutral,_,_ = principled('Gray comparison override','989898',rough=.8)
        bpy.context.view_layer.material_override = neutral
        render(scene,options.folder,'01-gray',main_camera)
        bpy.context.view_layer.material_override = None
        for material,_,out in materials:
            tree = material.node_tree
            flat = tree.nodes.new('ShaderNodeEmission')
            flat.inputs['Color'].default_value = material.diffuse_color
            tree.links.new(flat.outputs[0],out.inputs[0])
        scene.view_settings.view_transform = 'Standard'
        scene.view_settings.exposure = 0
        render(scene,options.folder,'02-base-colors',main_camera)
        for material,shader,out in materials:
            tree = material.node_tree
            tree.nodes.remove(out.inputs[0].links[0].from_node)
            tree.links.new(shader.outputs[0],out.inputs[0])
        scene.view_settings.view_transform = 'AgX'
        scene.view_settings.exposure = .35
    render(scene,options.folder,'03-spring-light',main_camera)
    if options.draft:
        return
    render(scene,options.folder,'04-boiler-and-ivy',cameras['Boiler and ivy'])
    render(scene,options.folder,'05-bow-closed',cameras['Bow profile'])
    scene.frame_set(13)
    render(scene,options.folder,'06-bow-open',cameras['Bow profile'])
    scene.frame_set(1)
    render(scene,options.folder,'07-three-boiler-tiers',cameras['Three boiler tiers'])
    scene.camera = main_camera
    scene.render.filepath = '//spring-lookdev.png'
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(options.blend.resolve()),compress=True)


if __name__=='__main__':
    main()

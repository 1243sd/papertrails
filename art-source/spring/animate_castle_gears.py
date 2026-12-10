"""Save the clay castle with looping drivetrain and intermittent wing strokes."""

import argparse
import json
from math import cos, isclose, pi, tau
from pathlib import Path
import sys

import bpy

sys.dont_write_bytecode = True
sys.path.insert(0,str(Path(__file__).resolve().parent))
from refine_castle_vines import review_renderer, world


GEAR_PAIRS = (
    ('BOW',24,14,-7),
    ('PORT',20,12,6),
)
LOOP_SECONDS = 45
SHAFT_AXIS = 1  # The game uses glTF Z, which corresponds to Blender -Y.
WING_CYCLE = (Path(__file__).resolve().parents[2] / 'src/game/seasons/spring/wing-cycle.json')


def wing_pitch(time, cycle):
    phase = time % cycle['period']
    for (start, low), (end, high) in zip(cycle['poses'], cycle['poses'][1:]):
        if start <= phase < end:
            u = (phase - start) / (end - start)
            return low + (high - low) * (1 - cos(pi*u)) / 2
    return 0


def animate_wings(scene):
    cycle = json.loads(WING_CYCLE.read_text(encoding='utf-8'))
    fps = scene.render.fps / scene.render.fps_base
    active = round(cycle['poses'][-1][0] * fps)
    stop = round(cycle['period'] * fps)
    for side, sign in (('PORT', 1), ('STARBOARD', -1)):
        pivot = bpy.data.objects['EditPivot_WING_' + side]
        if pivot.animation_data:
            raise ValueError(f'{pivot.name} already has wing animation')
        rest = pivot.rotation_euler[SHAFT_AXIS]
        for frame in (*range(active + 1), active + 1, stop):
            pivot.rotation_euler[SHAFT_AXIS] = rest + sign * wing_pitch(frame / fps, cycle)
            pivot.keyframe_insert(data_path='rotation_euler',index=SHAFT_AXIS,
                                  frame=scene.frame_start+frame,group='Flap and glide')
        anim = pivot.animation_data
        anim.action.name = 'WING_'+side+' flap and glide'
        curve = anim.action.layers[0].strips[0].channelbag(anim.action_slot).fcurves.find(
            'rotation_euler',index=SHAFT_AXIS)
        for key in curve.keyframe_points:
            key.interpolation = 'LINEAR'
        curve.modifiers.new(type='CYCLES')
    scene.frame_set(scene.frame_start)


def animate(pivot,turns,start,period,*,axis=SHAFT_AXIS):
    if pivot.animation_data:
        raise ValueError(f'{pivot.name} already has animation')
    rest = pivot.rotation_euler[axis]
    for offset,angle in ((0,rest),(period,rest+tau*turns)):
        pivot.rotation_euler[axis] = angle
        pivot.keyframe_insert(data_path='rotation_euler',index=axis,frame=start+offset,group='Drivetrain rotation')
    animation = pivot.animation_data
    animation.action.name = pivot.name.removeprefix('EditPivot_')+' cyclic drive'
    strip = animation.action.layers[0].strips[0]
    channel = strip.channelbag(animation.action_slot).fcurves.find('rotation_euler',index=axis)
    for key in channel.keyframe_points:
        key.interpolation = 'LINEAR'
    cycle = channel.modifiers.new(type='CYCLES')
    cycle.mode_before = cycle.mode_after = 'REPEAT_OFFSET'
    return rest


def animate_rotors(scene):
    start = scene.frame_start
    period = round(LOOP_SECONDS*scene.render.fps/scene.render.fps_base)
    scene.frame_set(start)
    # Port uses two thirds of the 6-turn port gear. Starboard uses four
    # sevenths of the oppositely turning 7-turn bow gear.
    for side,rest,turns in (('PORT',.27,4),('STARBOARD',-.32,-4)):
        pivot = bpy.data.objects['EditPivot_ROTOR_'+side]
        pivot.rotation_euler.x = rest
        animate(pivot,turns,start,period,axis=0)
    scene.frame_set(start)


def validate(scene,pairs,start,period):
    initial,previous,final = {},{},{}
    for frame,store in ((start,initial),(start+period-1,previous),(start+period,final)):
        scene.frame_set(frame)
        for main,minor,*_ in pairs:
            for obj in (main,minor):
                store[obj.name] = obj.matrix_world.to_quaternion()
    for main,minor,large,small,main_rest,minor_rest,turns in pairs:
        for obj in (main,minor):
            name = obj.name
            assert abs(initial[name].dot(final[name]))>1-1e-6, name+' fails to loop'
            assert abs(abs(previous[name].dot(initial[name]))-abs(previous[name].dot(final[name])))<1e-6
        for offset in (1,23,period//3,period-1,period+17,period*2+3):
            scene.frame_set(start+offset)
            a = main.rotation_euler[SHAFT_AXIS]-main_rest
            b = minor.rotation_euler[SHAFT_AXIS]-minor_rest
            assert isclose(a,tau*turns*offset/period,abs_tol=.00012), main.name+' is not linear'
            assert abs(large*a+small*b)<.004, main.name+' and '+minor.name+' lose their tooth ratio'
        print('GEAR LOOP',main.name,minor.name,f'{large}:{small}',turns,-turns*large//small,'turns per loop')
    scene.frame_set(start)


def preview(scene,folder,*,still_only=False):
    folder.mkdir(parents=True,exist_ok=True)
    camera = bpy.data.objects.new('Temporary gear preview',bpy.data.cameras.new('Temporary gear preview'))
    scene.collection.objects.link(camera)
    scene.camera = camera
    camera.location = world(4.4,-15.1,31.5)
    camera.rotation_euler = (world(-1.48,-4.56,14.70)-camera.location).to_track_quat('-Z','Y').to_euler()
    camera.data.type = 'ORTHO'
    camera.data.ortho_scale = 16.05
    shot = review_renderer(scene,folder)
    scene.display.shading.show_shadows = False
    scene.render.resolution_x,scene.render.resolution_y = 1100,590
    shot('gear-loop')
    if still_only:
        return

    render = scene.render
    render.resolution_x,render.resolution_y = 900,480
    render.fps = round(render.fps*.5)
    scene.frame_end = scene.frame_start+95
    scene.frame_step = 2
    render.image_settings.media_type = 'VIDEO'
    render.image_settings.file_format = 'FFMPEG'
    render.ffmpeg.format = 'MPEG4'
    render.ffmpeg.codec = 'H264'
    render.ffmpeg.constant_rate_factor = 'HIGH'
    if hasattr(render,'use_file_extension'):
        render.use_file_extension = False
    render.filepath = str(folder/'gear-loop.mp4')
    bpy.ops.render.render(animation=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output',type=Path)
    parser.add_argument('--preview',type=Path)
    parser.add_argument('--still-only',action='store_true')
    args = parser.parse_args(sys.argv[sys.argv.index('--')+1:])
    output = args.output.resolve()
    if not bpy.data.filepath or output==Path(bpy.data.filepath).resolve():
        raise ValueError('Open the exterior castle and use a different output file')

    scene = bpy.context.scene
    start = scene.frame_start
    period = round(LOOP_SECONDS*scene.render.fps/scene.render.fps_base)
    scene.frame_end = start+period-1
    pairs = []
    for name,large,small,turns in GEAR_PAIRS:
        main_gear = bpy.data.objects[f'EditPivot_GEAR_{name}_MAIN']
        pinion = bpy.data.objects[f'EditPivot_GEAR_{name}_PINION']
        assert turns*large%small==0
        rest = animate(main_gear,turns,start,period)
        pinion_rest = animate(pinion,-turns*large//small,start,period)
        pairs.append((main_gear,pinion,large,small,rest,pinion_rest,turns))
    validate(scene,pairs,start,period)
    animate_wings(scene)
    animate_rotors(scene)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(output))
    if args.preview:
        preview(scene,args.preview.resolve(),still_only=args.still_only)


if __name__=='__main__':
    main()

"""Refine the authored cherry skeleton and replace its canopy proxies with sprigs."""

from math import cos, exp, hypot, pi, sin, sqrt, tau
from random import Random
import re
from zlib import crc32

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree
from mathutils.bvhtree import BVHTree
from types import SimpleNamespace

from add_castle_moss import clay
from generate_ivy_leaves import instance_graph, plant_instances


TREE_DENSITY = {'A': (5, .67, 1.0), 'B': (4, .50, .91), 'C': (3, .38, .85)}
UP = Vector((0,0,1))


def trees(model):
    small = model.children['TERRACE_TREES']
    for obj in small.objects:
        if obj.name.endswith(' trunk'):
            name = obj.name.removesuffix(' trunk')
            level = 'C' if 'Low port' in name else 'B'
            yield name,level,small,[part for part in small.objects if part.name.startswith(name+' ')]
    main = model.children['REAR_DECK_CHERRY']
    yield main.name,'A',main,[o for o in main.objects if o.type=='MESH' and not o.name.startswith(('Root chamber','Suspended root','Root bed'))]


def bark_noise(u,v,columns,rows,seed):
    def pick(x,y):
        raw=np.sin((x%columns)*127.1+(y%rows)*311.7+seed*87.4)*43758.5453
        return raw-np.floor(raw)

    x,y=u*columns,v*rows
    ix,iy=np.floor(x),np.floor(y)
    fx,fy=x-ix,y-iy
    fx,fy=fx*fx*(3-2*fx),fy*fy*(3-2*fy)
    low=pick(ix,iy)*(1-fx)+pick(ix+1,iy)*fx
    high=pick(ix,iy+1)*(1-fx)+pick(ix+1,iy+1)*fx
    return low*(1-fy)+high*fy


def bark_cells(u,v,columns,rows,seed):
    # Staggered, irregular plates with a longitudinal aspect ratio.
    x=u*columns+.32*(bark_noise(u,v,columns*2,rows*2,seed)-.5)
    y=v*rows+.43*(bark_noise(u,v,columns,rows*2,seed+17)-.5)
    ix,iy=np.floor(x),np.floor(y)
    closest=np.full_like(x,10.)
    next_closest=closest.copy()
    shade=np.zeros_like(x)
    for dy in (-1,0,1):
        for dx in (-1,0,1):
            cx,cy=ix+dx,iy+dy
            su,sv=(cx%columns+.5)/columns,(cy%rows+.5)/rows
            jitter_x=bark_noise(su,sv,columns*2,rows*2,seed+4)
            jitter_y=bark_noise(su,sv,columns*2,rows*2,seed+29)
            distance=(x-cx-.23-.54*jitter_x)**2+(y-cy-.06-.88*jitter_y)**2
            shade=np.where(distance<closest,.21+.79*jitter_y,shade)
            next_closest=np.minimum(next_closest,np.maximum(closest,distance))
            closest=np.minimum(closest,distance)
    gap=(next_closest-closest)/(np.sqrt(next_closest)+np.sqrt(closest)+.01)
    return gap,shade


def bark_maps(output,cracks):
    output.mkdir(parents=True,exist_ok=True)
    size = 768
    u,v = np.meshgrid(np.arange(size)/size,np.arange(size)/size)
    gap,plate=bark_cells(u,v,16,5,26)
    fine,_=bark_cells(u,v,max(10,round(58*cracks)),max(8,round(21*cracks)),81)
    flecks=bark_noise(u,v,103,86,62)
    weather=bark_noise(u,v,12,15,68)
    fissure=np.clip((.087-gap)/.087,0,1)**1.3
    fibers=bark_noise(u,v,167,31,53)
    hairline=np.clip((.063-fine)/.063,0,1)*np.clip((weather-.22)*1.6,0,1)
    fiber_break=np.maximum(0,.38-fibers)*np.clip((flecks-.28)*2.7,0,1)
    height=.42*np.clip(gap/.28,0,1)**.60+.08*plate-.18*hairline+.09*flecks-.58*fiber_break
    shade=np.clip(.24+.082*plate+.097*weather+.066*flecks-.097*fissure-.050*hairline-.14*fiber_break,.16,.54)
    warmth=.42+.58*weather
    base=np.stack((shade*(1+.115*warmth),shade*(1-.034*warmth),shade*(1-.165*warmth)),axis=-1)
    rough=np.clip(.82+.091*flecks+.05*fissure-.027*weather,.75,.95)
    du=(np.roll(height,-1,axis=1)-np.roll(height,1,axis=1))*1.36
    dv=(np.roll(height,-1,axis=0)-np.roll(height,1,axis=0))*1.38
    normal = np.stack((-du,-dv,np.ones_like(height)),axis=-1)
    normal /= np.linalg.norm(normal,axis=-1)[...,None]
    images=[]
    for name,rgb,data in (('cherry-bark-base',base,False),
                          ('cherry-bark-roughness',np.stack((rough,)*3,axis=-1),True),
                          ('cherry-bark-normal',normal*.5+.5,True)):
        image=bpy.data.images.new(name,width=size,height=size,alpha=False)
        if data:
            image.colorspace_settings.name='Non-Color'
        rgba=np.concatenate((rgb,np.ones((size,size,1))),axis=-1).astype(np.float32)
        image.pixels.foreach_set(rgba.ravel())
        image.filepath_raw=str(output/(name+'.png'))
        image.file_format='PNG'
        image.save()
        image.pack()
        images.append(image)
    material=clay('Cherry bark | weathered gray-brown plates',.39)
    material.roughness=.87
    nodes,links=material.node_tree.nodes,material.node_tree.links
    shader=next(node for node in nodes if node.type=='BSDF_PRINCIPLED')
    shader.inputs['Metallic'].default_value=0
    shader.inputs['Roughness'].default_value=.87
    tex=[]
    for i,image in enumerate(images):
        node=nodes.new('ShaderNodeTexImage')
        node.image=image
        node.location=(-570,290-i*275)
        tex.append(node)
    links.new(tex[0].outputs['Color'],shader.inputs['Base Color'])
    channel=nodes.new('ShaderNodeSeparateColor')
    links.new(tex[1].outputs['Color'],channel.inputs[0])
    links.new(channel.outputs['Green'],shader.inputs['Roughness'])
    normal_map=nodes.new('ShaderNodeNormalMap')
    normal_map.inputs['Strength'].default_value=.47
    links.new(tex[2].outputs['Color'],normal_map.inputs['Color'])
    links.new(normal_map.outputs['Normal'],shader.inputs['Normal'])
    branch=material.copy()
    branch.name='Cherry bark | fine-grain branches'
    next(node for node in branch.node_tree.nodes if node.type=='NORMAL_MAP').inputs['Strength'].default_value=.25
    return material,branch


def authored_courses(obj, main):
    name=obj.name.lower()
    if main:
        if 'trunk through' in name:
            sides=14
        elif 'exposed root' in name:
            sides=8
        elif 'flowering branch' in name or 'crown stem fork' in name or 'canopy fork' in name:
            sides=7
        elif 'canopy bough' in name:
            sides=10
        else:
            return None
    elif name.endswith(' trunk'):
        sides=12
    elif ' fine branch' in name:
        sides=6
    elif ' root ' in name:
        sides=8
    elif re.search(r' bough \d+(\.\d{3})?$',name):
        sides=9
    else:
        return None
    verts=[obj.matrix_world@v.co for v in obj.data.vertices]
    assert len(verts)%sides==0,(obj.name,len(verts),sides)
    clusters=[verts[i:i+sides] for i in range(0,len(verts),sides)]
    centers=[sum(course,Vector())/sides for course in clusters]
    radii=[sum((v-p).length for v in c)/sides for c,p in zip(clusters,centers,strict=True)]
    return centers,radii


def tangent_frame(direction):
    across=direction.cross(UP if abs(direction.z)<.90 else Vector((0,1,0))).normalized()
    return across,direction.cross(across).normalized()


def pipe(points,radii,sides,phase,quality=0,knots=(),bark_strength=1,shoulder=0,root_flare=0,surface=None):
    verts=[]
    distance=0
    length=sum((b-a).length for a,b in zip(points,points[1:]))
    frame=None
    for i,(p,radius) in enumerate(zip(points,radii,strict=True)):
        before=points[max(i-1,0)]
        after=points[min(i+1,len(points)-1)]
        direction=(after-before).normalized()
        across,around=tangent_frame(direction)
        if frame is not None:
            projected=frame-direction*direction.dot(frame)
            if projected.length_squared>.08:
                across=projected.normalized()
                around=direction.cross(across).normalized()
        frame=across
        distance+=(p-before).length
        t=distance/max(length,.001)
        for ring in range(sides):
            angle=ring*tau/sides
            twist=angle+.085*sin(t*5+phase)+t*.11
            ripple=.085*sin(3*twist+phase+t*2)+.061*cos(5*twist-phase-t*3)
            ripple+=root_flare*max(0,1-t/.26)**1.6*(.40+.48*cos(5*twist+phase)+.19*sin(3*twist))
            saddle=.115+.058*sin(angle+phase)+.033*cos(2*angle-phase)
            fold=t-saddle
            ripple+=shoulder*(.18*exp(-(fold/.064)**2)+.10*exp(-((fold-.12)/.049)**2)
                             -.077*exp(-((fold-.060)/.030)**2))*(.72+.28*cos(angle-phase))
            for at,side,width in knots:
                dangle=np.arctan2(sin(angle-side),cos(angle-side))
                d=((t-at)/width)**2+(dangle/.42)**2
                ripple+=.17*exp(-d*.70)+.10*exp(-((d-.96)/.47)**2)-.27*exp(-d*3.4)
            plate=surface(i,ring) if surface else 0
            r=radius*(1+(ripple+plate)*bark_strength*quality)
            verts.append(p+across*(r*cos(twist))+around*(r*sin(twist)))
    faces=[tuple(reversed(range(sides)))]
    for start in range(0,len(verts)-sides,sides):
        faces.extend((start+j,start+(j+1)%sides,start+(j+1)%sides+sides,start+j+sides) for j in range(sides))
    faces.append(tuple(range(len(verts)-sides,len(verts))))
    return verts,faces


def rear_crown_height(x,y):
    radius=hypot((x+.15)/7.8,(y-10.9)/7.1)
    shoulder=sqrt(max(0,1-radius**2))
    variation=.19*sin(x*.77+y*.93)+.13*sin(y*1.91-x*.29)
    return 13.9+5.05*shoulder+variation


def rear_crown_guides(rng):
    # The outer guides follow a rounded shoulder. Lower groups give the
    # crown depth and leave broken openings over the main branch forks.
    rings=((.10,5),(.27,12),(.45,18),(.62,23),(.78,28),(.91,31))
    for band,(radius,count) in enumerate(rings):
        phase=rng.uniform(0,tau)
        for i in range(count):
            angle=phase+tau*(i+rng.uniform(-.30,.30))/count
            r=radius+rng.uniform(-.042,.042)
            asymmetry=1+.042*sin(3*angle+.6)+.033*cos(5*angle)
            x=-.15+7.4*r*asymmetry*cos(angle)
            y=10.9+6.75*r*asymmetry*sin(angle)
            z=rear_crown_height(x,y)-rng.uniform(.48,.86)
            yield Vector((x,y,z)),Vector((rng.uniform(.78,1.14),rng.uniform(.72,1.04),rng.uniform(.56,.76)))
            if band>=2 and i%3==band%3:
                lower=z-rng.uniform(1.35,2.15)
                yield Vector((x*.93,10.9+(y-10.9)*.93,lower)),Vector((1.00,.88,.64))


def replace_wood(obj,courses,bark,rng,settings,*,rear=False):
    nodes,width=courses
    main_trunk='through the deck' in obj.name
    trunk=' trunk' in obj.name
    root=' root ' in obj.name.lower()
    primary=obj.name.startswith('Wide canopy bough') or ' bough ' in obj.name and 'fine branch' not in obj.name
    pts,diameters=[],[]
    for index,(a,b) in enumerate(zip(nodes,nodes[1:])):
        before=nodes[max(0,index-1)]
        after=nodes[min(index+2,len(nodes)-1)]
        t0=(b-before)*.5
        t1=(after-a)*.5
        orient=(b-a).normalized()
        cross,up=tangent_frame(orient)
        count=16 if main_trunk else 11 if primary else 8 if trunk or root else 4 if max(width)>.09 else 3
        phase=rng.uniform(0,tau)
        # Keep all authored sockets at the original endpoints; bend and twist in between.
        for i in range(count):
            u=i/count
            p=a*(2*u**3-3*u*u+1)+t0*(u**3-2*u*u+u)+b*(-2*u**3+3*u*u)+t1*(u**3-u*u)
            bulge=sin(pi*u)**2
            bias=min((b-a).length*.10,max(width)*.28 if main_trunk else max(width)*.42)
            p+=cross*(bias*bulge*sin(phase+u*3))+up*(bias*.55*bulge*cos(u*2.5+phase))
            if root:
                p.z=max(p.z,min(a.z,b.z))
            pts.append(p)
            shaft=width[index]*(1-u)+width[index+1]*u
            if index==0 and (main_trunk or root):
                shaft*=1+.12*(1-u)**2*(.71+.29*sin(phase+u*4))
            diameters.append(shaft*(1+sin(u*tau+phase)*bulge*.11))
    pts.append(nodes[-1])
    diameters.append(width[-1])
    if rear and not (trunk or root):
        # Let the taller stems follow the new canopy without moving their
        # attachment sockets below the crown.
        for p in pts:
            p.z=min(p.z,rear_crown_height(p.x,p.y)-.54)
    sides=96 if main_trunk else 38 if primary or trunk else 24 if root else 13 if max(width)>.16 else 8
    knots=((.29,-1.36,.038),(.68,-1.37,.037),(.48,2.8,.042)) if main_trunk else (
           ((.55,1.6,.09),) if primary or trunk else ())
    distances=np.cumsum([0]+[(b-a).length for a,b in zip(pts,pts[1:])])
    strength=.166 if main_trunk else .126 if trunk or root else .089 if primary else .037
    tile=distances/max(1.1,4.6*max(width)**.55)
    if settings['mode']=='structure':
        relief=None
    else:
        u,v=np.meshgrid(np.arange(sides)/sides,tile)
        gap,plate=bark_cells(u,v,16,5,26)
        disposition=np.clip(gap/.24,0,1)**.63
        depth=.11+.26*bark_noise(u,v,9,9,44)
        relief_grid=strength*((.50+.58*plate)*disposition-depth*np.maximum(0,1-gap/.18)-.30)
        relief=lambda i,ring:float(relief_grid[i,ring])
    verts,faces=pipe(pts,diameters,sides,rng.uniform(0,tau),1,knots,settings['bark_strength'],
                    shoulder=float(primary),root_flare=.31 if main_trunk else .17 if trunk else .10 if root else 0,
                    surface=relief)
    previous=obj.data
    data=bpy.data.meshes.new(obj.name+' | refined wood')
    inv=obj.matrix_world.inverted_safe()
    data.from_pydata([inv@v for v in verts],[],faces)
    data.materials.append(bark[0] if trunk or root else bark[1])
    uv=data.uv_layers.new(name='Bark along the grain')
    for poly in data.polygons:
        poly.use_smooth=poly.index not in (0,len(data.polygons)-1)
        cols=[j%sides for j in poly.vertices]
        at_seam=0 in cols and sides-1 in cols and len(cols)==4
        for loop,index in zip(poly.loop_indices,poly.vertices,strict=True):
            row,col=divmod(index,sides)
            if len(cols)==sides and len(set(cols))==sides:
                angle=col*tau/sides
                uv.data[loop].uv=(.50+.10*cos(angle),.50+.10*sin(angle))
            else:
                uv.data[loop].uv=((sides if at_seam and col==0 else col)/sides,float(tile[row]))
    data.update()
    obj.data=data
    obj['art_keep_uv']=True
    obj['tree_authored_centerline']=list(nodes[0])
    if previous.users==0:
        bpy.data.meshes.remove(previous)
    return pts


def wood_stage(model,output,settings):
    if settings['mode'] in ('structure','plates'):
        bark=(clay('Gray wood structure study',.40),)*2
    else:
        bark=bark_maps(output,settings['bark_cracks'])
    tree_sets=[]
    for name,level,collection,objects in trees(model):
        axes,proxies=[],[]
        module='TREE_'+name.upper().replace(' ','_')
        rng=Random(crc32(name.encode())+settings['seed'])
        for obj in objects:
            courses=authored_courses(obj,level=='A')
            if courses:
                axes.extend(replace_wood(obj,courses,bark,rng,settings,rear=level=='A'))
                obj['art_module']=module
                obj['art_parent']=collection.name
            elif any(s in obj.name for s in ('flowering lobe','inner crown','blossom cluster')):
                w=obj.matrix_world
                box=[w@Vector(p) for p in obj.bound_box]
                center=sum(box,Vector())/8
                spread=Vector([(max(v[i] for v in box)-min(v[i] for v in box))/2 for i in range(3)])
                proxies.append((center,spread))
                obj.hide_render=obj.hide_viewport=True
        trunk=next(obj for obj in objects if ' trunk' in obj.name and obj.get('art_keep_uv'))
        if settings['mode']!='structure':
            bark_detail(trunk,collection,module,level,rng,0 if settings['mode']=='plates' else settings['moss_coverage'],
                        painted=settings['mode']!='plates')
        tree_sets.append((name,level,collection,module,axes,proxies))
    bury_terrace_roots(model)
    bpy.context.view_layer.update()
    return tree_sets


def bury_terrace_roots(model):
    # Decorative trees grow from the deck or a small planter. The exposed
    # roots of the main tree belong to the separate chamber under the hull.
    for root in model.children['TERRACE_TREES'].objects:
        if re.search(r' cherry root \d+(?:\.\d{3})?$',root.name):
            root.hide_viewport=root.hide_render=True


class Batch:
    def __init__(self):
        self.vertices,self.faces=[],[]

    def add(self,verts,faces):
        first=len(self.vertices)
        self.vertices.extend(verts)
        self.faces.extend(tuple(first+i for i in face) for face in faces)

    def place(self,template,point,axis,scale):
        axis=axis.normalized()
        x,z=tangent_frame(axis)
        verts,faces=template
        self.add([point+(x*p.x+axis*p.y-z*p.z)*scale for p in verts],faces)

    def object(self,name,material,collection,module):
        if not self.faces:
            return None
        mesh=bpy.data.meshes.new(name)
        mesh.from_pydata(self.vertices,[],self.faces)
        mesh.materials.append(material)
        mesh.update()
        obj=bpy.data.objects.new(name,mesh)
        collection.objects.link(obj)
        obj['art_module']=module
        return obj


def bark_detail(host,collection,module,level,rng,moss_coverage,*,painted):
    verts=[host.matrix_world@v.co for v in host.data.vertices]
    surface=BVHTree.FromPolygons(verts,[tuple(p.vertices) for p in host.data.polygons])
    bottom,top=min(p.z for p in verts),max(p.z for p in verts)
    height=top-bottom
    mean=sum(verts,Vector())/len(verts)
    peel,moss=Batch(),Batch()
    for kind,count in ((peel,5 if level=='A' else 2),(moss,max(0,round(moss_coverage*(4 if level=='A' else 2))))):
        for i in range(count):
            if kind is peel:
                angle=.92+i*2.18
                z=bottom+height*rng.uniform(.32,.78)
                d=rng.uniform(.23,.56)*min(1,height/5)
                width=rng.uniform(.055,.14)*min(1,height/5)
            else:
                angle=1.41+i*1.75+rng.uniform(-.24,.24)
                z=bottom+height*rng.uniform(.12,.23)
                if level=='A' and i==count-1:
                    z=bottom+height*.69
                d=rng.uniform(.24,.55)*min(1,height/4)
                width=rng.uniform(.11,.21)*min(1,height/4)
            out=Vector((cos(angle),sin(angle),0))
            side=UP.cross(out)
            upper,lower=[],[]
            for j in range(7):
                u=j/6
                middle=Vector((mean.x,mean.y,z+d*(u-.5)))
                taper=.50+.50*sin(u*pi)
                for k in range(4):
                    v=k/3
                    origin=middle+out*(max(3,host.dimensions.x+host.dimensions.y))+side*((v-.5)*width*taper+.026*sin(u*8+i))
                    point,normal,_,_=surface.ray_cast(origin,-out)
                    if point is None:
                        break
                    relief=(.008+.037*v*v*taper) if kind is peel else (.013+.028*sin(u*pi)*sin(v*pi)+rng.uniform(.005,.018))
                    upper.append(point+normal*relief)
                    lower.append(point-normal*.004)
            n=len(upper)
            if n!=28:
                continue
            faces=[(j*4+k,j*4+k+1,(j+1)*4+k+1,(j+1)*4+k)
                   for j in range(6) for k in range(3)]
            border=[0,1,2,3,7,11,15,19,23,27,26,25,24,20,16,12,8,4]
            kind.add(upper+lower,faces+[tuple(n+p for p in reversed(face)) for face in faces]+
                     [(a+n,b+n,b,a) for a,b in zip(border,border[1:]+border[:1])])
    for batch,name,tone in ((peel,'lifted bark flakes',.31),(moss,'root and fork moss',.26)):
        if batch.faces:
            material=clay('Cherry '+name,tone)
            if painted:
                rgb=(.215,.178,.146) if batch is peel else (.091,.116,.074)
                material.diffuse_color=(*rgb,1)
                shader=next(node for node in material.node_tree.nodes if node.type=='BSDF_PRINCIPLED')
                shader.inputs['Base Color'].default_value=(*rgb,1)
                shader.inputs['Roughness'].default_value=.90
            obj=batch.object(host.name+' | '+name,material,collection,module)
            obj['art_parent']=collection.name


def solid_surface(points,faces,depth):
    vertices=[Vector(p) for p in points]
    count=len(vertices)
    vertices += [p-Vector((0,0,depth)) for p in vertices]
    result=list(faces)+[tuple(i+count for i in reversed(face)) for face in faces]
    border={}
    for face in faces:
        for a,b in zip(face,face[1:]+face[:1]):
            key=tuple(sorted((a,b)))
            if key in border:
                del border[key]
            else:
                border[key]=(a,b)
    result.extend((b,a,a+count,b+count) for a,b in border.values())
    return vertices,result


def leaf_template(age, close=True):
    proportions=(.21,.25,.27)[age]
    points=[(0,.075,0)]
    rows=((.20,.63),(.32,.94),(.45,1),(.59,.96),(.72,.73),(.84,.47))
    if not close:
        rows=(rows[0],rows[2],rows[4],rows[-1])
    for j,(y,w) in enumerate(rows):
        radius=proportions*w*(1-.09*(j%2))
        bend=-.165*y*y+.062*sin(y*pi)
        shift=(age-1)*.040*y+.028*sin(y*pi)
        points.extend(((shift-radius,y+.024,bend-.058*w),(shift,y,bend+.026*w),
                       (shift+radius*.88,y-.021,bend-.065*w)))
    points.append(((age-1)*.040+.018,1,-.165))
    faces=[(0,2,1),(0,3,2)]
    for j in range(len(rows)-1):
        i=1+j*3
        faces.extend(((i,i+1,i+4,i+3),(i+1,i+2,i+5,i+4)))
    first,tip=len(points)-4,len(points)-1
    faces.extend(((first,first+1,tip),(first+1,first+2,tip)))
    body=solid_surface(points,faces,.018)
    stem=pipe([Vector((0,0,0)),Vector((0,.13,.012))],[.022,.015],4,0)
    veins=Batch()
    attached=Batch()
    attached.add(*body)
    attached.add(*stem)
    if not close:
        return (attached.vertices,attached.faces),([],[])
    middle=[Vector((x,y,z+.005)) for x,y,z in points[2:-1:3]]
    veins.add(*pipe([Vector((0,.095,.014)),*middle,Vector((points[-1][0],.980,-.152))],
                    [.010,.009,.008,.007,.006,.005,.004,.0025],4,0))
    for i in (1,2,3,4):
        start=middle[i-1]
        row=1+i*3
        for j in (0,2):
            end=Vector(points[row+j])+Vector((0,0,.003))
            veins.add(*pipe([start,start.lerp(end,.55)+Vector((0,.015,.006)),end],[.0054,.0037,.0015],3,.2))
    return (attached.vertices,attached.faces),(veins.vertices,veins.faces)


def flower_template(state, close=True):
    flower=Batch()
    core=Batch()
    opening=(.21,.62,1.0)[state]
    for i in range(5):
        a=i*tau/5
        axis=Vector((cos(a),sin(a),0))
        wing=Vector((-sin(a),cos(a),0))
        r=.86+.095*sin(i*2.8)
        form=[]
        for side,reach,rise in ((0,.10,.10),(-.26,.60,.21),(-.245,.93,.35),(-.072,1.06,.44),
                                (0,.98,.45),(.13,1.07,.43),(.275,.88,.36),(.27,.56,.22),(0,.66,.33)):
            form.append(axis*(reach*r*opening)+wing*(side*max(.43,opening))+UP*(rise*(1+.84*(1-opening))*r))
        if not close:
            form=[form[j] for j in (0,2,3,5,6,8)]
        n=len(form)-1
        faces=[(j,(j+1)%n,n) for j in range(n)]
        flower.add(*solid_surface(form,faces,.021))
    core.add(*pipe([Vector((0,0,-.30)),Vector((0,0,0)),Vector((0,0,.22))],[.037,.107,.155],7 if close else 4,.1))
    if state:
        for i in range((7 if state==2 else 5) if close else 2):
            a=i*2.39996
            p=Vector((cos(a),sin(a),0))*(.062+i*.015)
            base=p+Vector((0,0,.175))
            tip=p*1.60+Vector((0,0,.44+.057*sin(i)))
            core.add(*pipe([base,tip],[.011,.009],4 if close else 3,.29))
            core.add(*pipe([tip,tip+Vector((0,0,.039))],[.036,.027],5 if close else 3,.19))
    # Flower geometry opens along the template's +Y axis, like the leaf template.
    rotate=lambda p:Vector((p.x,p.z,-p.y))
    return (([rotate(v) for v in flower.vertices],flower.faces),([rotate(v) for v in core.vertices],core.faces))


def templates():
    leaves=[leaf_template(age) for age in range(3)]
    flowers=[flower_template(state) for state in range(3)]
    leaf_names=('LEAF_YOUNG','LEAF_FRESH','LEAF_MATURE')
    flower_names=('CHERRY_BUD','CHERRY_HALF_OPEN','CHERRY_OPEN')
    leaf_mats=[clay(name+' | clay',shade) for name,shade in zip(leaf_names,(.42,.35,.28),strict=True)]
    flower_mats=[clay(name+' | clay',shade) for name,shade in zip(flower_names,(.53,.63,.74),strict=True)]
    for mat in leaf_mats:
        mat.use_backface_culling=False
        mat.roughness=.76
        shader=next(node for node in mat.node_tree.nodes if node.type=='BSDF_PRINCIPLED')
        shader.inputs['Roughness'].default_value=.76
    return leaves,flowers,leaf_mats,flower_mats,clay('Leaf vein and petiole | gray',.53),clay('Cherry stamens and calyx | gray',.47)


def plant_rotation(axis):
    axis=axis.normalized()
    x,z=tangent_frame(axis)
    return Matrix((x,axis,-z)).transposed().to_quaternion()


def foliage_graph(leaves,flowers,leaf_mats,flower_mats,center_mat):
    library=bpy.data.collections.new('Shared cherry leaf and flower meshes')
    for i,(specimen,material) in enumerate(zip(leaves+flowers,leaf_mats+flower_mats,strict=True)):
        body,core=specimen
        combined=Batch()
        combined.add(*body)
        combined.add(*core)
        master=combined.object(f'{i:02} {material.name}',material,library,'CHERRY_MASTERS')
        if core[1]:
            master.data.materials.append(center_mat)
            for poly in master.data.polygons[len(body[1]):]:
                poly.material_index=1
    return instance_graph(library)


def crown(model,tree_sets,parts,settings):
    leaves,flowers,leaf_mats,flower_mats,vein_mat,center_mat=parts
    simpler_leaves=[leaf_template(age,False) for age in range(3)]
    simpler_flowers=[flower_template(state,False) for state in range(3)]
    graph=foliage_graph(simpler_leaves,simpler_flowers,leaf_mats,flower_mats,center_mat)
    twig_mat=clay('Cherry tertiary twigs | gray',.29)
    for name,level,parent,module,axes,guides in tree_sets:
        rng=Random(settings['seed']+crc32(name.encode())+6240)
        collection=bpy.data.collections.new(name+' | fine foliage')
        parent.children.link(collection)
        tree=KDTree(len(axes))
        for i,p in enumerate(axes):
            tree.insert(p,i)
        tree.balance()
        twig=Batch()
        positions=[]
        leaf_batches=[Batch() for _ in range(3)]
        blooms=[Batch() for _ in range(3)]
        veins,centers=Batch(),Batch()
        density,bloom,scale=TREE_DENSITY[level]
        hero=level=='A'
        if hero:
            guides=list(rear_crown_guides(rng))
        for guide_index,(center,radii) in enumerate(guides):
            sprigs=9+int(guide_index%3==0) if hero else density
            for i in range(max(2,round(settings['crown_density']*sprigs))):
                angle=i*2.39996+rng.uniform(-.62,.62)
                reach=rng.uniform(.35,1.03) if hero else rng.uniform(.34,.88)
                lift=rng.uniform(-.67,.70) if hero else rng.uniform(-.61,.75)
                tip=center+Vector((cos(angle)*radii.x*reach,sin(angle)*radii.y*reach,radii.z*lift))
                if hero:
                    tip.z=min(tip.z,rear_crown_height(tip.x,tip.y)-.22)
                base=tree.find(tip)[0]
                d=tip-base
                if d.length<.045:
                    continue
                tangent=d.normalized()
                across,up=tangent_frame(tangent)
                knee=base.lerp(tip,rng.uniform(.38,.69))+across*rng.uniform(-.18,.18)*min(1,d.length)
                twig.add(*pipe([base,knee,tip],[.026*scale,.013*scale,.0058*scale],5,angle))
                leaf_range=(7,9) if hero else (5,8)
                leaf_count=max(5,min(10,round(settings['leaf_density']*rng.uniform(*leaf_range))))
                size=min(.35,max(.112,max(radii)*.42))*scale*settings['leaf_size']
                if hero:
                    size*=rng.uniform(1.12,1.29)
                for j in range(leaf_count):
                    t=.28+.69*(j+.32)/leaf_count
                    attach=knee.lerp(tip,t)
                    turn=j*2.39996+rng.random()*.7
                    spread=across*cos(turn)+up*sin(turn)
                    direction=tangent*rng.uniform(.23,.56)+spread*rng.uniform(.57,.92)-UP*.10
                    if hero:
                        # Leaves dip away from the shoot in broad, overlapping fans.
                        across_direction=Vector((direction.x,direction.y,0))
                        direction=across_direction+UP*max(-.58,min(.38,direction.z*.55-.12))
                    age=rng.choices((0,1,2),(2,5,3))[0]
                    length=size*rng.uniform(.74,1.25)
                    detailed=hero and guide_index%5==0 and i==0 and j%2==0
                    if detailed:
                        leaf_batches[age].place(leaves[age][0],attach,direction,length)
                        veins.place(leaves[age][1],attach,direction,length)
                    else:
                        positions.append(SimpleNamespace(position=attach,rotation=plant_rotation(direction),
                                                         size=length,variant=age))
                if rng.random()<bloom*settings['blossom_density']:
                    number=rng.randint(3,6)
                    for j in range(number):
                        attachment=knee.lerp(tip,.49+.49*(j+.4)/number)
                        turn=angle+j*2.39996
                        arm=(across*cos(turn)+up*sin(turn))*.60+UP*.37+tangent*.32
                        width=rng.uniform(.090,.150)*scale*(1 if level!='A' else min(1.68,.93+max(radii)*.42))
                        foot=attachment+arm.normalized()*width*.15
                        opening=rng.choices((0,1,2),(2,3,7))[0]
                        if level=='A' and guide_index%4==0 and j==0:
                            blooms[opening].place(flowers[opening][0],foot,arm,width)
                            centers.place(flowers[opening][1],foot,arm,width)
                        else:
                            positions.append(SimpleNamespace(position=foot,rotation=plant_rotation(arm),
                                                             size=width,variant=3+opening))
        foliage=plant_instances(collection,name+' | linked leaves and flowers',positions,graph)
        foliage['art_module']=module
        foliage['plant_instance_count']=len(positions)
        twig.object(name+' | tertiary attachment twigs',twig_mat,collection,module)
        for index,material in enumerate(leaf_mats):
            leaf_batches[index].object(name+' | '+material.name.split(' | ')[0],material,collection,module)
        for index,material in enumerate(flower_mats):
            blooms[index].object(name+' | '+material.name.split(' | ')[0],material,collection,module)
        veins.object(name+' | leaf veins',vein_mat,collection,module)
        centers.object(name+' | cherry stamens',center_mat,collection,module)
        for part in collection.objects:
            part['art_parent']=parent.name

"""Evergreen runners on the fixed ironwork, using the castle's five ivy masters."""

from math import ceil, cos, pi, sin, tau
from random import Random

import bpy
from mathutils import Vector

from generate_ivy_leaves import IvyLibrary, LeafInstance, leaf_frame
from grow_castle_gallery_ivy import UP, stem
from refine_castle_vines import mesh_tree
from refine_cherry_geometry import Batch
from review_castle_lookdev import BOW_SHOULDERS


X = Vector((1, 0, 0))
FRONT = Vector((0, -1, 0))
MODULE = 'HULL_IVY'
VESSELS = (
    'Forward main boiler closed shell', 'Port auxiliary boiler closed shell',
    'Starboard interlocking service drum', 'Port interlocking service drum',
    'Aft high boiler closed shell',
)


class Runners:
    def __init__(self, label, stem_builder=stem):
        self.rng = Random(label)
        self.stem_builder = stem_builder
        self.leaves = []
        self.wood = Batch()

    def leaf(self, point, normal, sign, length):
        # Alternate across the stem. Follow the slope of the iron as it rolls
        # under the vessel, keeping the tips lower than the petioles.
        rng = self.rng
        side = UP.cross(normal).normalized()
        forward = normal.cross(side).normalized()
        direction = -forward + side * sign * rng.uniform(.38, .96) + normal * rng.uniform(.17, .52)
        direction.z = min(-.25, direction.z)
        frame = leaf_frame(direction, normal + side * rng.uniform(-.26, .26))
        self.leaves.append(LeafInstance(point.copy(), frame, length, rng.randrange(5)))

    def cascade(self, path, normals, size, depth):
        rng = self.rng
        self.stem_builder(self.wood, path, .023, rng.random()*tau)
        for j, (p, normal) in enumerate(zip(path[1:], normals[1:]), 1):
            t = j / len(path)
            sign = (-1)**j
            scale = size * rng.uniform(.84, 1.15) * (1 - .30*t**3)
            self.leaf(p, normal, sign, scale)
            if j % 3 == 1 and t < .91:
                elbow = p + normal*depth - UP*.055
                tip = elbow - UP*.12 - UP.cross(normal)*(.14*sign)
                self.stem_builder(self.wood, [p, elbow, tip], .013, j)
                self.leaf(elbow, normal, -sign, scale*.86)
                self.leaf(tip, normal, sign, scale*.91)

    def pendant(self, root, normal, length):
        rng = self.rng
        count = ceil(length/.18)
        drift = UP.cross(normal)*rng.uniform(-.48, .48)
        path = [root]
        for i in range(1, count+1):
            t = i/count
            path.append(root - UP*(length*t) + drift*t + normal*(.13*sin(t*5) + .18*t))
        self.cascade(path, [normal]*len(path), .37, .075)

    def shell(self, name, sign, start, end, spacing, size):
        """Run around a seam, then descend on individual meridians of the actual shell."""
        obj = bpy.data.objects[name]
        tree = mesh_tree([obj])[0]
        verts = [obj.matrix_world @ Vector(v) for v in obj.bound_box]
        center = sum(verts, Vector())/8
        rx, ry, rz = (max(p[k] for p in verts)-center[k] for k in range(3))
        bow = name in BOW_SHOULDERS
        rng = self.rng
        phase = rng.random()*tau

        def contact(angle, t, offset):
            outward = Vector((sign*rx*sin(angle), -ry*cos(angle), 0)).normalized()
            level = center + UP*(rz*(1-2*t))
            hit, normal, _, _ = tree.ray_cast(level+outward*14, -outward, 14)
            if hit is None:
                raise ValueError(f'Lost ivy support on {name}: {angle}, {t}')
            if normal.dot(outward)<0:
                normal.negate()
            return hit + outward*offset, normal

        # Measure distance on the surface, not the angle around the boiler.
        runner, origins = [], []
        steps = ceil((end-start)*max(rx, ry)*12)
        travel = 0
        for i in range(steps+1):
            a = start+(end-start)*i/steps
            t = .071 + .042*sin(3*a+phase) + .017*sin(7*a)
            p, n = contact(a, t, .105+.024*cos(11*a))
            if runner:
                travel += (p-runner[-1]).length
            else:
                runner.append(contact(a,t,-.03)[0])
            runner.append(p)
            if travel >= spacing or i==0:
                origins.append((a,t,p,n))
                travel = rng.uniform(-.03,.045)
        stem(self.wood, runner, .044, phase)

        for i,(angle,top,root,normal) in enumerate(origins):
            self.leaf(root, normal, (-1)**i, size)
            reach = .91 + .08*cos(angle*4+phase) + .07*sin(7*angle+phase)
            if not bow:
                # Broken drapes leave wide stretches of plating between the
                # long runners. Only the longest tendrils reach the lower lip.
                reach = .27 + .55 * max(0, sin(2*angle+phase))**1.65
            bottom = min(.986, reach+rng.uniform(-.09,.09))
            count = ceil((bottom-top)*2*rz/(.145 if bow else .19))
            path, normals = [root], [normal]
            wave = rng.random()*tau
            drift = rng.uniform(-.10,.10)
            for j in range(1,count+1):
                f = j/count
                a = angle + f*drift + .074*sin(f*5+wave)*sin(f*pi)
                depth = .16+.055*sin(8*f+wave)+.09*sin(f*pi)
                p,n = contact(a, top+f*(bottom-top), depth)
                path.append(p)
                normals.append(n)
            if not bow and bottom > .67 and i % 3 == 0:
                # Carry the runner around the bottom. Horizontal casts alone
                # skip the underside where the casing curves back inward.
                lip = contact(a,bottom,0)[0]
                inward = Vector((*((center-lip).xy),0))
                fraction = .29+.10*sin(3*a+phase)+rng.uniform(-.06,.06)
                steps = ceil(inward.length*fraction/.17)
                for k in range(1,steps+1):
                    t = k/steps
                    q = lip + inward*(fraction*t) + UP.cross(inward)*(.048*sin(pi*t+wave)*t)
                    q.z = center.z-rz-1
                    hit,n,_,_ = tree.ray_cast(q,UP)
                    if hit is None:
                        break
                    if n.z > 0:
                        n.negate()
                    n = (n-inward.normalized()*.24).normalized()
                    path.append(hit+n*(.14+.045*sin(6*t+wave)))
                    normals.append(n)
            self.cascade(path,normals,size,rng.uniform(.08,.19))
            if rng.random() < (.31 if bow else .095):
                # Free tips leave the casing before it rolls inward.
                j = round(count*rng.uniform(.46,.82))
                horizontal = Vector((*normals[j].xy,0)).normalized()
                self.pendant(path[j], horizontal, rng.uniform(1.35,3.05))

    def ledge(self, name, sign, start, end, z, drop):
        tree = mesh_tree([bpy.data.objects[name]])[0]
        n = X*sign
        vine = []
        steps = ceil((end-start)/.18)
        phase = self.rng.random()*tau
        for i in range(steps+1):
            t = i/steps
            y = start+(end-start)*t
            p = tree.ray_cast(Vector((18*sign,y,z+.09*sin(11*t+phase))),-n)[0]
            if p is None:
                raise ValueError(f'Lost ivy support on {name} at {y}')
            if not vine:
                vine.append(p-n*.05)
            vine.append(p+n*(.09+.04*cos(17*t)))
            self.leaf(vine[-1],n,(-1)**i,.43)
            length = drop*(.35+.48*sin(pi*t)+.25*sin(12*t+phase))
            if i%7 == 1:
                length += self.rng.uniform(.38,1.14)
            self.pendant(vine[-1],n,max(.24,length))
        stem(self.wood,vine,.039,phase)

    def rib(self, obj, sign, turns):
        """Wind a helical shoot around the beam section, anchored inside its outer joint."""
        tree = mesh_tree([obj])[0]
        corners = [obj.matrix_world @ Vector(v) for v in obj.bound_box]
        y = sum(p.y for p in corners)/8
        reach = min(7.2, max(sign*p.x for p in corners)-.22)
        path = []
        for i in range(turns*24+1):
            f = i/(turns*24)
            x = sign*(reach - (reach-2.25)*f)
            axis = Vector((x,y,0))
            high = tree.ray_cast(axis+UP*6,-UP)[0]
            low = tree.ray_cast(axis-UP*6,UP)[0]
            if high is None or low is None:
                break
            center = (high+low)*.5
            a = f*tau*turns
            n = FRONT*cos(a)+UP*sin(a)
            p = tree.ray_cast(center+n*3,-n,3)[0]
            if p is None:
                break
            if not path:
                path.append(p-n*.05)
            path.append(p+n*.06)
            if i%2==0:
                self.leaf(path[-1],(n+X*sign*.38).normalized(),(-1)**(i//2),.41)
            if i%24 in (14,17,20):
                self.pendant(path[-1],(FRONT*cos(a)+X*sign*.65).normalized(),self.rng.uniform(.8,2.28))
        if len(path)>2:
            stem(self.wood,path,.037,turns)

    def plant(self, collection, library, label, module=MODULE):
        self.wood.object(label+' climbing stems',bpy.data.materials['Refined vine stems | gray'],collection,module)
        leaves = library.plant(collection,'Distant',self.leaves)
        leaves.name = label+' cascading ivy'
        leaves['art_module'] = module
        print('HULL IVY', label, len(self.leaves), flush=True)


def plant_boiler_ivy(collection, library):
    for name in VESSELS:
        ivy = Runners(name)
        ivy.shell(name,1,0,tau,.40,.50)
        ivy.plant(collection,library,name)


def grow_hull_ivy(model):
    collection = bpy.data.collections.new(MODULE)
    model.children.link(collection)
    library = IvyLibrary(reuse=True)
    for sign, name in zip((-1,1),BOW_SHOULDERS):
        ivy = Runners(name)
        ivy.shell(name,sign,-.64,2.92,.17,.49)
        ivy.plant(collection,library,'Port shoulder' if sign<0 else 'Starboard shoulder')
    plant_boiler_ivy(collection,library)
    ivy = Runners('Keel frame')
    for section in ('+6','+0','-7','-13'):
        for sign in (-1,1):
            ivy.rib(bpy.data.objects['Transverse rib Z '+section],sign,ivy.rng.randint(3,5))
    ivy.plant(collection,library,'Keel frame')
    ivy = Runners('Lower galleries')
    for sign in (-1,1):
        ivy.ledge('Forward machinery saddle',sign,-17.9,-10.2,-.11,2.23)
        ivy.ledge('Middle shared foundation',sign,-10,-6.2,.39,1.65)
        ivy.ledge('Middle shared foundation',sign,-3,-.91,.39,1.38)
    ivy.ledge('Lower reinforced house gallery port',-1,9.1,11.1,.36,.81)
    ivy.ledge('Lower reinforced house gallery port',-1,12.3,17.2,.36,2.39)
    ivy.ledge('Lower reinforced house gallery starboard',1,9.6,14.1,.36,1.38)
    ivy.ledge('Port stepped service terrace against the hull',-1,-15.1,-11.83,.62,2.82)
    ivy.ledge('Port stepped service terrace against the hull',-1,-10.25,-9.13,.62,1.07)
    ivy.plant(collection,library,'Lower galleries')
    return collection

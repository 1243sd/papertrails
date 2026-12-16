"""Casements, folding shutters and flowering pots for the sky castle."""
from collections import defaultdict
from math import cos, sin, tau
from random import Random

import bpy
from mathutils import Vector

from grow_castle_gallery_ivy import UP
from refine_cherry_geometry import Batch, pipe
from review_castle_lookdev import principled


# Station along each exposed wall, sill height, window width, window height.
BAYS = {
    'Outboard port cottage': [(.96,.68,.88,1.22)],
    'Front hanging port cottage': [(.66,.60,.68,1.00)],
    'West raised roof house': [(1.06,.64,.92,1.18),(3.47,.64,.84,1.18)],
    'Port hill cottage behind street': [(1.01,1.55,.94,1.42)],
    'Port side workshop on stepped terrace': [(1.73,.59,1.12,1.02)],
    'Starboard stepped upper bearing wall': [(3.31,.91,.75,1.32)],
    'Outboard port cottage under garden': [(2.75,.86,.78,1.06)],
    'Aft terrace galley under garden': [(1.88,.65,.73,1.35)],
}


class Windows:
    def __init__(self):
        self.parts = defaultdict(Batch)
        self.rng = Random(415)
        self.colors = {
            'recess':'263B40', 'glass':'628992', 'trim':'F1D9AC',
            'sage':'679885', 'blue':'567F92', 'pot':'C56D48', 'leaf':'417442',
            'tips':'88AC47', 'rose':'EF646D', 'cream':'FFF0CC', 'pollen':'FFB63A',
        }

    def finish(self, collection, module):
        for key,part in self.parts.items():
            material = principled('Window '+key,self.colors[key],rough=.32 if key=='glass' else .81)[0]
            part.object('Cottage window '+key,material,collection,module)

    def box(self, key, center, right, width, height, depth):
        out = right.cross(UP)
        points = [center+right*(x*width)+UP*(z*height)+out*(y*depth)
                  for y in (-.5,.5) for x,z in ((-.5,-.5),(.5,-.5),(.5,.5),(-.5,.5))]
        self.parts[key].add(points,[(3,2,1,0),(4,5,6,7),(0,1,5,4),
                                    (1,2,6,5),(2,3,7,6),(3,0,4,7)])

    def pot(self, base, size, flower):
        rng = self.rng
        def stem(key,a,b,r1,r2,sides=5):
            self.parts[key].add(*pipe([a,b],[r1*size,r2*size],sides,0))
        top = base+UP*(.24*size)
        stem('pot',base,top,.092,.145,9)
        stem('pot',top-UP*.046*size,top+UP*.006*size,.16,.16,9)
        stem('recess',top,top+UP*.012*size,.128,.128,9)
        if flower is None:
            return top
        for i in range(9):
            theta = 2.4*i
            axis = Vector((cos(theta),sin(theta),0))*size
            start = top+axis*.032
            knee = start+axis*.115+UP*(size*rng.uniform(.12,.24))
            tip = knee+axis*.104-UP*(.076*size)
            across = axis.cross(UP)*.068
            self.parts['tips' if i%3 else 'leaf'].add(
                (start,knee+across,tip,knee-across,knee+UP*(.035*size)),
                [(j,(j+1)%4,4) for j in range(4)])
        for i in range(3):
            normal = Vector((cos(i*2.1),sin(i*2.1),.57)).normalized()
            head = top+(normal*.14+UP*rng.uniform(.15,.38))*size
            stem('leaf',top,head,.014,.009)
            x = normal.cross(UP).normalized()*.088*size
            y = normal.cross(x)
            for j in range(5):
                angle = tau*j/5
                petal = x*cos(angle)+y*sin(angle)
                rim = head+petal*.68
                side = normal.cross(petal)*.41
                self.parts[flower].add((head,rim-side,head+petal,rim+side),[(0,1,2,3)])
            stem('pollen',head-normal*.015*size,head+normal*.035*size,.042,.032)

    def deck_pots(self, model):
        # The old starboard planter was removed with the bow. Seat its three
        # intact flower clusters in pots on the forward machinery saddle.
        sites = ((6.35,-17.85,1.95),(6.48,-17.08,2.29),(5.63,-18.04,1.73))
        for i,(x,y,size) in enumerate(sites,6):
            group = [o for o in model.all_objects if not o.hide_render and
                     o.name.startswith(f'Wildflowers around the outer edge {i:02d} ')]
            roots = [min((o.matrix_world@v.co for v in o.data.vertices),key=lambda p:p.z)
                     for o in group if 'wildflower stem' in o.name]
            center = sum(roots,Vector())/len(roots)
            soil = self.pot(Vector((x,y,.48)),size,None)
            for obj in group:
                obj.matrix_world.translation += soil-center

    def window(self, sill, right, width, height, *, inset=False):
        rng = self.rng
        out = right.cross(UP)
        center = sill+UP*(height/2)
        color = rng.choice(('sage','sage','blue'))
        self.box('recess',center+out*.055,right,width+.16,height+.13,.12)
        self.box('glass',center+out*.121,right,width,height,.024)
        for sign in (-1,1):
            jamb = center+right*(sign*width/2)
            self.box('trim',jamb+out*.15,right,.068,height+(-.078 if inset else .08),.105)
            self.box('trim',center+UP*(sign*height/2)+out*.15,right,width+.14,.078,.12)
            # Vary the opening angle on each hinge. Slats turn with the panel.
            angle = rng.uniform(.28,1.25)
            axis = right*cos(angle)+out*(sign*sin(angle))
            panel = jamb+out*.185+axis*(sign*width*.24)
            self.box(color,panel,axis,width*.46,height*.96,.059)
            for j in range(6):
                self.box(color,panel+axis.cross(UP)*.039+UP*((j-2.5)*height*.13),
                         axis,width*.36,.046,.034)
        self.box('trim',center+out*.151,right,.041,height,.048)
        self.box('trim',center+UP*(height*.18)+out*(.16 if inset else .151),right,width,.043,.048)
        self.box('trim',sill+out*.20-UP*.068,right,width+.38,.112,.46)
        self.plants(sill+out*.287-UP*.012,right,width)

    def plants(self, base, right, width):
        rng = self.rng
        count = rng.choice((1,2,2,3)) if width>1.02 else rng.choice((1,2))
        spots = [rng.uniform(-.2,.2)] if count==1 else [-.27,.27] if count==2 else [-.32,0,.32]
        for t in spots:
            self.pot(base+right*(width*t),rng.uniform(.74,1.05),rng.choice(('rose','cream','rose')))

    def dress_sill(self, sill, right, width):
        out = right.cross(UP)
        self.box('trim',sill+out*.183-UP*.043,right,width,.086,.405)
        self.plants(sill+out*.24,right,width)

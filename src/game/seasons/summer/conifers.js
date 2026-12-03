import * as THREE from 'three';
import { ridgeHeightAt } from './mountains.js';

const bark = new THREE.Color('#645148');
const needleShade = new THREE.Color('#23453c');
const needleLight = new THREE.Color('#77966e');
const snowShade = new THREE.Color('#93adc4');
const snowLight = new THREE.Color('#eef7ff');
const distanceHaze = new THREE.Color('#899e91');
const mix = new THREE.Color();
const tau = Math.PI * 2;
const turn = Math.PI * (3 - Math.sqrt(5));

function pineGeometry(snowy, detailed, mature, haze) {
  const vertices = [], colors = [], snowCover = [];
  function triangle(a,b,c,color,tip = color, snow = 0) {
    vertices.push(...a,...b,...c);
    colors.push(color.r,color.g,color.b,color.r,color.g,color.b,tip.r,tip.g,tip.b);
    if (snowy) snowCover.push(snow,snow,snow);
  }
  for (let i = 0; i < 7; i++) {
    const p = i * Math.PI * 2 / 7, q = (i + 1) * Math.PI * 2 / 7;
    const girth = mature ? .034 : .025;
    const base = a => [Math.cos(a) * girth, 0, Math.sin(a) * girth];
    const top = a => [Math.cos(a) * .006, .96, Math.sin(a) * .006];
    triangle(base(p),base(q),top(p),bark);
    triangle(base(q),top(q),top(p),bark);
  }
  const whorls = mature ? 12 : detailed ? 8 : 5;
  for (let layer = 0; layer < whorls; layer++) {
    const level = (mature ? .22 : .26) + layer * (mature ? .71 : .65) / (whorls - 1);
    const branches = mature ? 9 - Math.floor(layer / 3) : detailed ? 6 - Math.floor(layer / 3) : 3;
    const length = (mature ? .285 : snowy ? .257 : .236) * (1.07 - level) ** .91 * (1 + .10 * Math.sin(layer * 2));
    if (mature) {
      const center = [0,level+.102,0];
      const needle = a => [Math.cos(a)*length*.50,level-.052+Math.sin(a*3)*.012,Math.sin(a)*length*.50];
      for (let i=0;i<11;i++) triangle(needle(i*tau/11),needle((i+1)*tau/11),center,needleShade,needleLight);
    }
    for (let i = 0; i < branches; i++) {
      const angle = i * Math.PI * 2 / branches + layer * turn;
      const width = length * ((mature ? .48 : snowy ? .38 : .33) + .09 * Math.sin(angle * 3));
      const reach = length * (1.07 + .14 * Math.cos(angle + layer));
      function point(along, across, y) {
        return [Math.cos(angle)*along - Math.sin(angle)*across, level + y, Math.sin(angle)*along + Math.cos(angle)*across];
      }
      const rim = [
        point(.02,0,.05), point(reach*.40,-width,.016),
        point(reach*.55,-width*.73,.007), point(reach*.74,-width*.53,-.014),
        point(reach,0,-.041 + layer*.002), point(reach*.72,width*.61,-.015),
        point(reach*.55,width*.54,.008), point(reach*.37,width,.018),
      ];
      const crest = point(reach*.43,0,.041), bottom = point(reach*.34,0,-.016);
      for (let side = 0; side < rim.length; side++) {
        const a = rim[side], b = rim[(side+1)%rim.length];
        const shade = mix.copy(needleShade).lerp(needleLight,.18 + .58*level + .17*Math.sin(angle + side*.37)).clone();
        triangle(a,b,crest,shade,needleLight);
        triangle(b,a,bottom,needleShade,shade);
      }
      if (snowy && (layer > 2 || (layer + i) % 3 !== 1)) {
        const snow = rim.map(([x,y,z], side) => [
          THREE.MathUtils.lerp(crest[0],x,side === 4 ? .73 : .85),
          y + .012 + .008*Math.sin(side*1.7 + layer),
          THREE.MathUtils.lerp(crest[2],z,side === 4 ? .73 : .85),
        ]);
        const cap = [crest[0],crest[1]+.018,crest[2]];
        for (let side=0;side<snow.length;side++) {
          triangle(snow[side],snow[(side+1)%snow.length],cap,snowShade,snowLight,1);
        }
      }
    }
  }
  triangle([-.035,.86,0],[.035,.86,0],[0,1.015,0],needleShade,needleLight);
  triangle([0,.86,-.035],[0,.86,.035],[0,1.015,0],needleShade,needleLight);
  const geometry = new THREE.BufferGeometry();
  if (haze) {
    for (let i=0;i<colors.length;i+=3) {
      mix.setRGB(colors[i],colors[i+1],colors[i+2]).lerp(distanceHaze,haze);
      colors[i]=mix.r; colors[i+1]=mix.g; colors[i+2]=mix.b;
    }
  }
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  if (snowy) geometry.setAttribute('snowCover',new THREE.Float32BufferAttribute(snowCover,1));
  return geometry;
}

export function plantConifers(parent, name, trees, { snowy = false, detailed = false, mature = false, haze = 0 } = {}) {
  const material = new THREE.MeshBasicMaterial({ vertexColors:true, side:THREE.DoubleSide, toneMapped:false, fog:!snowy });
  if (snowy) {
    const frost = { value:false };
    material.userData.frost = frost;
    material.customProgramCacheKey = () => 'summer-night-snow-cover';
    material.onBeforeCompile = shader => {
      shader.uniforms.frost = frost;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>','#include <common>\nattribute float snowCover;\nvarying float cover;')
        .replace('#include <begin_vertex>','#include <begin_vertex>\ncover = snowCover;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>','#include <common>\nuniform bool frost;\nvarying float cover;')
        .replace('#include <color_fragment>','#include <color_fragment>\nif (!frost && cover > .5) discard;');
    };
  }
  const grove = new THREE.InstancedMesh(pineGeometry(snowy,detailed,mature,haze),material,trees.length);
  grove.name = name;
  const form = new THREE.Object3D(), shade = new THREE.Color();
  for (const [i,[x,y,z,height]] of trees.entries()) {
    form.position.set(x,y,z);
    form.rotation.set(.025*Math.sin(i*1.1),i*turn,.035*Math.cos(i*.9));
    form.scale.set(height * (.82 + .26*(i%7)/6),height,height);
    form.updateMatrix();
    grove.setMatrixAt(i,form.matrix);
    grove.setColorAt(i,shade.setScalar(.78 + .22*(i%8)/7));
  }
  grove.computeBoundingSphere();
  parent.add(grove);
  return grove;
}

export function addMountainConifers(scene) {
  // Anchor the grove to the lake-facing slopes, beneath the continuous snowline.
  const slopes = ['summer-lakeside-hills','summer-green-foothill','summer-blue-ridge']
    .map(name => scene.getObjectByName(name)).filter(Boolean);
  const bands = [
    ['summer-snow-pines', -185.5, 6, 5.4, 6.6, 13.4, .0],
    ['summer-snow-pines-middle', -215, 8, 4.6, 4.4, 8.7, .10],
    ['summer-snow-pines-distance', -254, 8, 4.75, 2.7, 6.5, .23],
  ];
  return bands.map(([name,start,rows,separation,height,variation,haze], band) => {
    const trees = [];
    for (let row=0;row<rows;row++) for (let i=0;i<116;i++) {
      const phase = (band*1381+row*116+i)*turn;
      const x = -271 + (i+.5*(row%2))*4.71 + 3.4*Math.sin(phase*1.49);
      const ledge = 8.0*Math.sin(x*.030 + band*1.53) + 4.2*Math.cos(x*.071 + band);
      const z = start-row*separation+ledge+4.4*Math.cos(phase*.71);
      const groveGrowth = .5 + .29*Math.sin(x*.063-z*.11) + .21*Math.cos(x*.025+z*.074+band);
      const scatter = .5+.5*Math.sin(phase*1.14+row);
      if (scatter > .84 + .14*groveGrowth) continue;
      const surface = Math.max(...slopes.map(slope=>ridgeHeightAt(slope,x,z)));
      if (surface < .94 || surface > 29) continue;
      const treeGrowth = .5+.5*Math.sin(phase*1.27);
      const size = height+variation*(.61*treeGrowth+.39*groveGrowth);
      trees.push([x,surface-.16,z,size]);
    }
    return plantConifers(scene,name,trees,{snowy:true,detailed:band===0,haze});
  });
}

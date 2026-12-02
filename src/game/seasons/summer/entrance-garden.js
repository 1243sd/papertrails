import * as THREE from 'three';
import { plantConifers } from './conifers.js';
import { shoreline } from './shoreline.js';

function withinBank(x,z) {
  let inside = false;
  for (let i=0,j=shoreline.length-1;i<shoreline.length;j=i++) {
    const [ax,az] = shoreline[i], [bx,bz] = shoreline[j];
    if ((az>z)!==(bz>z) && x < ax+(bx-ax)*(z-az)/(bz-az)) inside=!inside;
  }
  return inside;
}

export function addEntranceGarden(scene, quality) {
  const garden = new THREE.Group();
  garden.name = 'summer-entrance-garden';
  scene.add(garden);
  const standard = (color, roughness = .82) => new THREE.MeshStandardMaterial({color,roughness});
  const turf = standard('#66866d'), soil = standard('#787568'), paving = standard('#c9bdb0');
  turf.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 meadow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nmeadow = position.xy;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 meadow;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float variation = sin(meadow.x*.103 + sin(meadow.y*.14))
          * cos(meadow.y*.087 + cos(meadow.x*.092));
        float flecks = sin(meadow.x*9.1)*cos(meadow.y*8.7);
        diffuseColor.rgb *= .94 + .15*variation + .035*flecks;`);
  };
  const pearl = standard('#e6d7bd'), brass = standard('#c69d5f',.36);
  const lamp = new THREE.MeshStandardMaterial({color:0xffe9b9,emissive:0xffb867,emissiveIntensity:.28});
  const lawn = new THREE.Shape(shoreline.map(([x,z])=>new THREE.Vector2(x,-z)));
  const terrain = new THREE.Mesh(new THREE.ExtrudeGeometry(lawn,{depth:.94,bevelEnabled:false}),[turf,soil]);
  terrain.name = 'summer-shoreline';
  terrain.rotation.x = -Math.PI/2;
  terrain.position.y = -.94;
  terrain.receiveShadow = true;
  garden.add(terrain);

  const cube = new THREE.BoxGeometry(), pillar = new THREE.CylinderGeometry(1,1,1,12);
  const roundPaving = new THREE.CylinderGeometry(1,1,1,56);
  function piece(geometry,material,x,y,z,sx=1,sy=1,sz=1) {
    const mesh = new THREE.Mesh(geometry,material);
    mesh.position.set(x,y,z);
    mesh.scale.set(sx,sy,sz);
    mesh.receiveShadow = true;
    mesh.castShadow = sy > .5 && geometry !== cube;
    garden.add(mesh);
    return mesh;
  }
  function disk(x,z,rx,rz,y,material) {
    return piece(roundPaving,material,x,y,z,rx,.036,rz);
  }
  function oval(x,z,rx,rz,width,y,material) {
    const points = new THREE.RingGeometry(1-width,1,64).rotateX(-Math.PI/2);
    const mesh = piece(points,material,x,y,z,rx,1,rz);
    mesh.castShadow = false;
    return mesh;
  }
  piece(cube,paving,0,.018,17.5,5.6,.035,19);
  piece(cube,paving,0,.013,14,23.6,.029,3.2);
  for (const side of [-1,1]) {
    disk(side*11.75,14,1.2,1.59,.009,paving);
    piece(cube,pearl,side*2.66,.023,17.5,.15,.039,19);
    piece(cube,brass,side*2.42,.024,17.5,.052,.035,19);
  }
  disk(0,16.72,3.35,3.35,.033,pearl);
  oval(0,16.72,3.10,3.10,.023,.054,brass);
  oval(0,16.72,2.85,2.85,.013,.055,brass);

  const flowerBeds = [], shrubs = [], flowers = [], obstacles = [];
  const blossomColors = ['#e99eaf','#fff3d7','#c1a0d0','#dfbadb','#f5ceba'];
  const leaves = ['#416850','#597a5c','#709168','#41705d'];
  function flowerBed(x,z,rx,rz,phase) {
    flowerBeds.push([x,.073,z,rx,.13,rz,'#d9cdb5'],[x,.146,z,rx*.94,.029,rz*.93,'#637a55']);
    obstacles.push([x,z,rx+.15,rz+.15]);
    const clusters = quality === 'low' ? 16 : 23;
    for (let i=0;i<clusters;i++) {
      const angle = i*2.39996+phase, r = Math.sqrt((i+.5)/clusters)*.86;
      const px = x+Math.cos(angle)*r*rx, pz = z+Math.sin(angle)*r*rz;
      const scale = .20+(i%5)*.052;
      shrubs.push([px,.24+scale*.35,pz,scale*1.26,scale*.74,scale,leaves[(i+phase)%4]]);
      for(let j=0;j<4;j++) {
        const turn = angle+j*Math.PI/2;
        flowers.push([px+Math.cos(turn)*scale*.47,.34+scale*.68,pz+Math.sin(turn)*scale*.47,
          scale*.55,scale*.34,scale*.50,blossomColors[(i+j+phase)%5]]);
      }
      flowers.push([px,.41+scale*.68,pz,scale*.20,scale*.18,scale*.20,'#e9c37f']);
    }
  }
  function lantern(x,z) {
    piece(pillar,pearl,x,.10,z,.29,.19,.29);
    piece(pillar,brass,x,.73,z,.055,1.31,.055);
    piece(cube,lamp,x,1.48,z,.23,.30,.23);
    piece(new THREE.ConeGeometry(.26,.19,4),brass,x,1.73,z).rotation.y=Math.PI/4;
  }
  function bench(x,z,angle) {
    const support = piece(cube,pearl,x,.22,z,2.00,.42,.54);
    support.rotation.y = angle;
    piece(cube,brass,x,.46,z,2.34,.12,.62).rotation.y=angle;
    obstacles.push([x,z,1.15,.49]);
  }
  for (const side of [-1,1]) {
    disk(side*6.1,16.9,2.4,1.46,.018,paving);
    for (const [i,[x,z,rx,rz]] of [
      [4.9,12.0,1.07,.58], [4.9,17.0,1.03,.63], [8.7,9.3,.78,.55], [9.52,21.0,1.29,.96],
    ].entries()) flowerBed(side*x,z,rx,rz,i);
    for (const [x,z] of [[2.95,11.0],[3.5,16.1],[3.15,21.85],[8.3,14.95]]) lantern(side*x,z);
    bench(side*8.05,16.32,side*.12);
  }

  const matrix = new THREE.Object3D(), color = new THREE.Color(), foliage = new THREE.IcosahedronGeometry(1,1);
  function batch(geometry,entries,material) {
    const mesh = new THREE.InstancedMesh(geometry,material,entries.length);
    for (const [i,[x,y,z,w,h,d,tint]] of entries.entries()) {
      matrix.position.set(x,y,z);
      matrix.scale.set(w,h,d);
      matrix.rotation.y = i*2.39996;
      matrix.updateMatrix();
      mesh.setMatrixAt(i,matrix.matrix);
      mesh.setColorAt(i,color.set(tint));
    }
    mesh.computeBoundingSphere();
    mesh.receiveShadow = true;
    garden.add(mesh);
  }
  batch(new THREE.CylinderGeometry(1,1,1,28),flowerBeds,standard('#ffffff'));
  batch(foliage,shrubs,standard('#ffffff'));
  batch(foliage,flowers,standard('#ffffff'));

  const edgePines = [], forest = [];
  for (const side of [-1,1]) {
    for (let row=0;row<6;row++) for (let i=0;i<8;i++) {
      const phase=(row*8+i)*2.39996+side;
      edgePines.push([side*(34+i*4.3+1.7*Math.sin(phase)),0,26+row*6.6+2.6*Math.cos(phase),
        5+2.3*Math.sin(phase)**2]);
    }
  }
  const spacing = quality === 'low' ? 5.1 : 4.65;
  for (let row=0;row<71;row++) for (let i=-37;i<=37;i++) {
    const phase=(row*75+i)*2.39996;
    const x=i*spacing+2.30*Math.sin(phase)+2.1*Math.sin(row*.53);
    const z=-143+row*spacing+2.4*Math.cos(phase*1.29);
    if (!withinBank(x,z) || !withinBank(x*.95,z-2)) continue;
    if (z>=6 && z<32 && Math.abs(x)<34) continue;
    if (z<6 && !withinBank(x*.85,z)) continue;
    if (Math.sin(phase*1.27)<-.82) continue;
    const height = 6.2 + (Math.sin(phase*.83)*.5+.5)*6.5;
    forest.push([x,0,z,height*(z<34?.81:1)]);
  }
  const lowerPines = plantConifers(garden,'summer-garden-pines',edgePines,{detailed:true});
  const upperPines = plantConifers(garden,'summer-entrance-forest',forest);
  const entrancePines = [
    [-6.8,0,23.0,23.8], [9.5,0,23.4,25.2], [-12.7,0,21.2,22.8], [13.8,0,23.2,22.1],
    [-15.3,0,17.6,24.1], [16.1,0,18.1,25.5], [-16.8,0,10.7,20.1], [16.7,0,10.5,21.2],
  ];
  const canopy = plantConifers(garden,'summer-entrance-canopy',entrancePines,{mature:true});
  canopy.castShadow = true;
  for (const [x,,z,height] of entrancePines) {
    const radius = height*.037+.28;
    obstacles.push([x,z,radius,radius]);
  }
  return {
    obstacles,
    setNight(night) {
      for(const grove of [lowerPines,upperPines,canopy]) grove.material.color.set(night ? '#657da2' : '#ffffff');
      lamp.emissiveIntensity = night ? 1.7 : .28;
    },
  };
}

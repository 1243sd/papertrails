import * as THREE from 'three';
import { findWalkPath } from '../walk-path.js';

export const castleScale = .36;
export const castleDepth = -35.55;
export const castleBase = -.045;

export function createCastleWalk({floors,walls}, onShore, unobstructed) {
  const points = new Float32Array(floors.length);
  const blocks = new Float32Array(walls.length);
  function relocate(values,result) {
    for (let i=0;i<values.length;i+=3) {
      result[i]=values[i]*castleScale;
      result[i+1]=values[i+1]*castleScale+castleBase;
      result[i+2]=values[i+2]*castleScale+castleDepth;
    }
  }
  relocate(floors,points);
  relocate(walls,blocks);
  const floorGeometry = new THREE.BufferGeometry();
  floorGeometry.setAttribute('position',new THREE.BufferAttribute(points,3));
  const wallGeometry = new THREE.BufferGeometry();
  wallGeometry.setAttribute('position',new THREE.BufferAttribute(blocks,3));
  const queryMaterial = new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
  const floorMesh = new THREE.Mesh(floorGeometry,queryMaterial);
  const wallMesh = new THREE.Mesh(wallGeometry,queryMaterial);
  const lookup = new Map(), cell = 2;
  for (let i=0;i<points.length;i+=9) {
    const x=[points[i],points[i+3],points[i+6]];
    const z=[points[i+2],points[i+5],points[i+8]];
    const left=Math.floor(Math.min(...x)/cell),right=Math.floor(Math.max(...x)/cell);
    const front=Math.floor(Math.min(...z)/cell),back=Math.floor(Math.max(...z)/cell);
    for (let u=left;u<=right;u++) for(let v=front;v<=back;v++) {
      const key=u+','+v;
      if(!lookup.has(key)) lookup.set(key,[]);
      lookup.get(key).push(i);
    }
  }
  const ray = new THREE.Raycaster(), origin = new THREE.Vector3(), delta = new THREE.Vector3();
  const flat = new THREE.Plane(new THREE.Vector3(0,1,0),0);
  function height(x,z,fromY=null) {
    let best = onShore(x,z) && (fromY === null || Math.abs(fromY)<.29) ? 0 : -Infinity;
    const items = lookup.get(Math.floor(x/cell)+','+Math.floor(z/cell)) ?? [];
    for(const i of items) {
      const ux=points[i+3]-points[i], uz=points[i+5]-points[i+2];
      const vx=points[i+6]-points[i], vz=points[i+8]-points[i+2];
      const px=x-points[i], pz=z-points[i+2];
      const area=ux*vz-uz*vx;
      if(Math.abs(area)<1e-7)continue;
      const u=(px*vz-pz*vx)/area, v=(ux*pz-uz*px)/area;
      if(u<-.0005||v<-.0005||u+v>1.0005)continue;
      const y=points[i+1]+u*(points[i+4]-points[i+1])+v*(points[i+7]-points[i+1]);
      if(fromY!==null && (y>fromY+.26||y<fromY-.28))continue;
      best=Math.max(best,y);
    }
    return Number.isFinite(best) ? best : null;
  }
  function blocked(from,x,z,y) {
    delta.set(x-from.x,y-from.y,z-from.z);
    const distance=delta.length();
    if(distance<1e-6 || (z>3 && from.z>3))return false;
    origin.set(from.x,from.y+.52,from.z);
    ray.set(origin,delta.multiplyScalar(1/distance));
    ray.near=0;
    ray.far=distance+.22;
    return ray.intersectObject(wallMesh,false).length>0;
  }
  function resolve(from,x,z) {
    if (!unobstructed(x,z)) return null;
    const y=height(x,z,from.y);
    return y===null || blocked(from,x,z,y) ? null : y;
  }
  function pick(source) {
    ray.ray.copy(source);
    ray.near=0;
    ray.far=160;
    const [floor]=ray.intersectObject(floorMesh,false);
    const shore=source.intersectPlane(flat,new THREE.Vector3());
    if(shore && onShore(shore.x,shore.z) && (!floor||shore.distanceTo(source.origin)<floor.distance)) return shore;
    return floor?.point ?? null;
  }
  function route(start, goal) {
    if (!unobstructed(goal.x, goal.z)) return [];
    return findWalkPath(start, goal, resolve, (point) => resolve(point, goal.x, goal.z) !== null);
  }
  return {height,resolve,pick,route,dispose() { floorGeometry.dispose();wallGeometry.dispose();queryMaterial.dispose(); }};
}

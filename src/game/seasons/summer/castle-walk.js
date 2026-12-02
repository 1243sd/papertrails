import * as THREE from 'three';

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
  function route(start,goal) {
    if (!unobstructed(goal.x,goal.z)) return [];
    const stride=.43;
    const directions=[[1,0],[0,1],[-1,0],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]];
    const queue=[];
    function push(node) {
      let i=queue.length;
      queue.push(node);
      while(i>0) {
        const parent=(i-1)>>1;
        if(queue[parent].score<=node.score)break;
        queue[i]=queue[parent]; i=parent;
      }
      queue[i]=node;
    }
    function pop() {
      const result=queue[0],tail=queue.pop();
      if(!queue.length)return result;
      let i=0;
      while(i*2+1<queue.length){
        let child=i*2+1;
        if(child+1<queue.length&&queue[child+1].score<queue[child].score)child++;
        if(queue[child].score>=tail.score)break;
        queue[i]=queue[child]; i=child;
      }
      queue[i]=tail;
      return result;
    }
    const scores=new Map();
    const estimate=(x,z)=>Math.hypot(goal.x-x,goal.z-z);
    const initial={point:start.clone(),u:0,v:0,spent:0,score:estimate(start.x,start.z),parent:null};
    push(initial);
    for(let iterations=0;queue.length&&iterations<9500;iterations++){
      const node=pop();
      const {point}=node;
      if(estimate(point.x,point.z)<stride*1.55 && resolve(point,goal.x,goal.z)!==null) {
        const chain=[[goal.x,goal.z]];
        for(let previous=node;previous.parent;previous=previous.parent)chain.push([previous.point.x,previous.point.z]);
        return chain.reverse();
      }
      for(const [du,dv] of directions) {
        const u=node.u+du,v=node.v+dv,x=start.x+u*stride,z=start.z+v*stride;
        const y=resolve(point,x,z);
        if(y===null)continue;
        const id=u+','+v+','+Math.round(y/.24);
        const spent=node.spent+Math.hypot(du,dv)*stride;
        if((scores.get(id)??Infinity)<=spent)continue;
        scores.set(id,spent);
        push({point:new THREE.Vector3(x,y,z),u,v,spent,score:spent+estimate(x,z)*1.12,parent:node});
      }
    }
    return [];
  }
  return {height,resolve,pick,route,dispose() { floorGeometry.dispose();wallGeometry.dispose();queryMaterial.dispose(); }};
}

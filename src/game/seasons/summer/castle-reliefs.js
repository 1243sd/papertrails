import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function shaped(start, curves, depth, z) {
  const shape = new THREE.Shape();
  shape.moveTo(...start);
  for (const segment of curves) shape.bezierCurveTo(...segment);
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: .009,
    bevelSize: .012, bevelSegments: 2, curveSegments: 10, steps: 1 }).translate(0, 0, z);
}

function ornament(kind) {
  const stone = new THREE.MeshPhysicalMaterial({ color: 0xe1d4d5, roughness: .34, clearcoat: .32 });
  const carving = new THREE.MeshPhysicalMaterial({ color: kind === 'cupid' ? 0xd6b395 : 0xf2e8df,
    roughness: .37, clearcoat: .19 });
  const metal = new THREE.MeshPhysicalMaterial({ color: 0xb18964, roughness: .35, metalness: .45 });
  const model = new THREE.Group();
  const curves = [];
  const veins = [];
  function oval(x, y, z, width, height, depth, angle = 0) {
    return new THREE.SphereGeometry(1, 13, 8).scale(width, height, depth).rotateZ(angle).translate(x, y, z);
  }
  function line(to, radius, owner = curves) {
    owner.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(to.map(([x,y,z]) => new THREE.Vector3(x,y,z))),
      18, radius, 6, false));
  }
  if (kind === 'cupid') {
    curves.push(shaped([-.073,.052],[
      [-.18,.043,-.28,.100,-.33,.163],[-.37,.206,-.327,.204,-.278,.189],
      [-.373,.233,-.438,.319,-.410,.329],[-.387,.330,-.333,.275,-.280,.266],
      [-.323,.311,-.386,.378,-.359,.386],[-.339,.389,-.302,.344,-.265,.323],
      [-.298,.375,-.338,.443,-.310,.450],[-.294,.454,-.270,.400,-.242,.385],
      [-.268,.435,-.279,.508,-.251,.505],[-.232,.499,-.227,.437,-.197,.413],
      [-.211,.462,-.215,.550,-.188,.543],[-.171,.538,-.156,.479,-.123,.428],
      [-.074,.349,-.008,.294,.025,.233],[.053,.184,.026,.151,.010,.116],
      [-.003,.089,-.020,.053,-.073,.052],
    ],.039,.026));
    curves.push(shaped([-.015,.079],[
      [.018,.095,.039,.111,.076,.119],[.065,.141,.061,.168,.070,.193],
      [.062,.207,.075,.227,.093,.230],[.094,.250,.113,.265,.134,.263],
      [.143,.286,.162,.290,.180,.278],[.198,.294,.222,.285,.230,.269],
      [.253,.275,.277,.258,.276,.240],[.295,.235,.300,.211,.290,.190],
      [.289,.172,.300,.163,.310,.153],[.318,.142,.302,.137,.288,.139],
      [.299,.125,.286,.123,.279,.119],[.292,.113,.282,.100,.264,.100],
      [.259,.081,.236,.076,.213,.079],[.201,.068,.192,.050,.192,.037],
      [.230,.008,.260,-.044,.304,-.075],[.347,-.106,.385,-.125,.410,-.124],
      [.446,-.115,.465,-.138,.447,-.162],[.433,-.180,.402,-.181,.387,-.167],
      [.336,-.161,.272,-.134,.222,-.106],[.194,-.093,.159,-.065,.140,-.048],
      [.122,-.101,.102,-.140,.055,-.165],[.098,-.186,.156,-.218,.168,-.253],
      [.198,-.306,.185,-.328,.148,-.341],[.097,-.364,.030,-.353,-.025,-.377],
      [-.050,-.388,-.063,-.432,-.086,-.449],[-.105,-.474,-.125,-.493,-.149,-.476],
      [-.171,-.457,-.124,-.410,-.122,-.383],[-.129,-.354,-.104,-.336,-.077,-.338],
      [-.035,-.328,.004,-.307,.046,-.288],[-.010,-.281,-.041,-.251,-.083,-.257],
      [-.137,-.290,-.192,-.324,-.255,-.329],[-.306,-.333,-.330,-.308,-.350,-.258],
      [-.371,-.208,-.386,-.146,-.426,-.119],[-.453,-.098,-.475,-.078,-.469,-.059],
      [-.469,-.042,-.440,-.039,-.421,-.050],[-.387,-.052,-.378,-.077,-.356,-.079],
      [-.329,-.080,-.308,-.099,-.311,-.128],[-.303,-.167,-.267,-.192,-.246,-.226],
      [-.198,-.169,-.158,-.115,-.085,-.093],[-.049,-.080,-.052,-.014,-.015,.079],
    ],.045,.042));
    for (const [x,y] of [[.132,.237],[.174,.257],[.215,.252],[.244,.230]]) {
      line([[x-.015,y-.019,.090],[x-.022,y+.009,.10],[x+.005,y+.020,.104],[x+.023,y+.004,.098]],.0065,veins);
    }
    for (const [x,y] of [[-.242,.244],[-.194,.304],[-.150,.352],[-.107,.389]]) {
      line([[-.021,.111,.070],[x*.58,.189+y*.12,.072],[x,y,.069]],.0055,veins);
    }
    line([[.390,.126,.103],[.433,.052,.107],[.469,-.056,.107],[.448,-.149,.107],
      [.404,-.226,.107],[.337,-.274,.107],[.209,-.271,.101]],.015,veins);
    line([[.390,.126,.100],[.199,-.040,.100],[.209,-.271,.100]],.005,veins);
    line([[.205,-.044,.117],[.485,-.188,.116]],.0065,veins);
    curves.push(shaped([.494,-.195],[[.479,-.181,.467,-.150,.470,-.143],
      [.472,-.143,.493,-.180,.494,-.195],[.468,-.195,.449,-.194,.444,-.185],[.453,-.178,.477,-.186,.494,-.195]],.012,.104));
    for (const [x,y,size] of [[.38,.259,.037],[.47,.331,.028]]) {
      const heart=shaped([0,-.65],[
        [-.46,-.26,-1.02,-.02,-.78,.43],[-.56,.81,-.16,.70,0,.33],
        [.20,.70,.58,.81,.77,.43],[1.00,-.02,.43,-.26,0,-.65],
      ],.017,0);
      heart.scale(size,size,1).rotateZ(-.26).translate(x,y,.026);
      curves.push(heart);
    }
  } else {
    const frame = new THREE.TorusGeometry(1, .022, 6, 64).scale(.45, .57, .55).translate(0, 0, .05);
    model.add(new THREE.Mesh(oval(0,0,.014,.462,.59,.045), stone), new THREE.Mesh(frame, metal));
    for (const side of [-1,1]) {
      line([[0,-.39,.067],[side*.13,-.23,.09],[side*.28,-.08,.081],[side*.29,.12,.072],
        [side*.16,.16,.078],[side*.13,.08,.085],[side*.20,.07,.085]], .023);
      for (const [x,y,tilt] of [[.12,-.25,-.48],[.23,-.17,-.8],[.29,-.03,-1.04],[.23,.19,.72],[.11,.27,.51]]) {
        curves.push(oval(side*x,y,.085,.037,.106,.029,side*tilt));
      }
    }
    for(let i=0;i<6;i++) {
      const a=i*Math.PI/3;
      curves.push(oval(.09*Math.sin(a),.13+.09*Math.cos(a),.102,.048,.092,.023,-a));
    }
    curves.push(oval(0,.13,.138,.046,.046,.029));
    line([[0,-.42,.076],[0,-.19,.085],[0,.07,.095]], .013, veins);
  }
  const merged = mergeGeometries(curves.map(geometry => {
    if (!geometry.index) return geometry;
    const triangles=geometry.toNonIndexed();
    geometry.dispose();
    return triangles;
  }));
  if (merged) model.add(new THREE.Mesh(merged, carving));
  for (const geo of veins) model.add(new THREE.Mesh(geo, metal));
  model.traverse(obj => {
    if (obj.isMesh) obj.castShadow = obj.receiveShadow = true;
  });
  return model;
}

export function addCastleReliefs(model, stone, detailed) {
  model.updateWorldMatrix(true, true);
  const origin = model.getWorldPosition(new THREE.Vector3());
  const placement = Math.abs(model.getWorldScale(new THREE.Vector3()).x);
  const ray = new THREE.Raycaster();
  const offset = new THREE.Vector3();
  const plaques = [];
  function mount(name, kind, direction, spatial, size) {
    const normal = new THREE.Vector3(...direction);
    const tangent = new THREE.Vector3(normal.z, 0, -normal.x);
    const aim = normal.clone().negate();
    for (const location of spatial) {
      const sample = new THREE.Vector3(...location).multiplyScalar(placement).add(origin);
      const extent = size * placement;
      const hits = [[0,0],[-.35,-.44],[.35,-.44],[-.35,.44],[.35,.44]].map(([u,v]) => {
        offset.copy(sample).addScaledVector(normal,120).addScaledVector(tangent,u*extent);
        offset.y += v*extent;
        ray.set(offset,aim);
        const [hit] = ray.intersectObjects(stone,false);
        return hit;
      });
      const center = hits[0];
      if (!center || hits.some(hit => !hit || Math.abs(hit.distance-center.distance) > .095*extent ||
            hit.face.normal.clone().transformDirection(hit.object.matrixWorld).dot(normal)<.95)) continue;
      const plaque = ornament(kind);
      plaque.name = name;
      plaque.scale.setScalar(size);
      plaque.position.copy(model.worldToLocal(center.point.clone().addScaledVector(normal,.014*extent)));
      plaque.rotation.y = Math.atan2(normal.x, normal.z);
      if (kind === 'cupid' && normal.z > .9 && location[0] > 0) plaque.scale.x *= -1;
      model.add(plaque);
      plaques.push(plaque);
      break;
    }
  }
  for (const side of [-1,1]) {
    const front = detailed
      ? [[side*14.5,12.6,15],[side*24.25,10.35,15]]
      : [[side*3.57,4.09,5],[side*5.25,4.09,5]];
    mount(side < 0 ? 'West cupid carving' : 'East cupid carving','cupid',[0,0,1],front, detailed ? 2.10 : .87);
    const flank = detailed
      ? [[side*30,10.35,0],[side*30,9.6,0]]
      : [[side*7,5.21,-2.28],[side*7,5.21,.24]];
    mount(side < 0 ? 'West floral scroll carving' : 'East floral scroll carving','floral',[side,0,0],flank,detailed ? 1.75 : .78);
  }
  return plaques;
}

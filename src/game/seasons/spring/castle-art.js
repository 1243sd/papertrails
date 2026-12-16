import * as THREE from 'three';
import { createCastleGlow } from './castle-glow.js';
import wingCycle from './wing-cycle.json';

function wingPitch(time) {
  const phase = time % wingCycle.period;
  const next = wingCycle.poses.findIndex(([at]) => at > phase);
  if (next === -1) return 0;
  const [start, from] = wingCycle.poses[next - 1];
  const [end, to] = wingCycle.poses[next];
  const progress = (phase - start) / (end - start);
  return THREE.MathUtils.lerp(from, to, (1 - Math.cos(progress * Math.PI)) / 2);
}

function createChimneySmoke(stage, castle) {
  const vents = [];
  castle.traverse((node) => {
    if (node.name.startsWith('STEAM_VENT_')) vents.push(node);
  });
  if (vents.length < 3) throw new Error('蒸汽城堡缺少烟囱排烟锚点');
  vents.sort((a, b) => a.name.localeCompare(b.name));
  const canvas = stage.makeCanvas(96, 96);
  const brush = canvas.getContext('2d');
  for (const [x, y, radius, strength] of [
    [43, 55, 33, .56], [57, 46, 31, .48], [34, 37, 25, .37], [49, 26, 21, .33], [65, 65, 21, .36],
  ]) {
    const wash = brush.createRadialGradient(x, y, 1, x, y, radius);
    wash.addColorStop(0, 'rgba(255,255,255,' + strength + ')');
    wash.addColorStop(.54, 'rgba(255,255,255,' + strength * .84 + ')');
    wash.addColorStop(1, 'rgba(255,255,255,0)');
    brush.fillStyle = wash;
    brush.fillRect(0, 0, 96, 96);
  }
  const map = stage.texture(canvas);
  const soot = new THREE.Color('#111217');
  const ash = new THREE.Color('#494B53');
  const puffs = vents.map((vent, j) => {
    const origin = vent.getWorldPosition(new THREE.Vector3());
    return Array.from({ length: 7 }, (_, i) => {
      const material = stage.own(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false }));
      const sprite = new THREE.Sprite(material);
      sprite.name = 'spring-steam-' + j + '-' + i;
      stage.scene.add(sprite);
      return { sprite, origin };
    });
  });
  return (time) => {
    puffs.forEach((stream, j) => stream.forEach(({ sprite, origin }, i) => {
      const period = 7.3 + j * .61;
      const lifetime = 2.75 + j % 3 * .22;
      const age = (time + period + j * 1.43 + .42 - i * .27) % period;
      sprite.visible = age < lifetime;
      if (!sprite.visible) return;
      const life = age / lifetime;
      sprite.position.set(origin.x + life ** 1.5 * (2.85 + j * .20) + Math.sin(i * 2.4 + life * 5) * life * .33,
        origin.y + life * (3.55 + j * .32), origin.z + life * .78 + Math.sin(i * 1.2 + life * 2) * life * .36);
      const span = 1.12 + life * 3.1;
      sprite.scale.set(span * (1 + life * .21), span, 1);
      sprite.material.color.lerpColors(soot, ash, life * life);
      sprite.material.opacity = THREE.MathUtils.smoothstep(life, 0, .08) *
        (1 - THREE.MathUtils.smoothstep(life, .24, 1));
      sprite.material.rotation = j + i * .29 + life * .49;
    }));
  };
}

export function createCastleArtMotion(stage, castle, lookdev) {
  const port = castle.getObjectByName('ROTOR_PORT');
  const starboard = castle.getObjectByName('ROTOR_STARBOARD');
  const gimbal = castle.getObjectByName('CORE_GIMBAL');
  const portWing = castle.getObjectByName('WING_PORT');
  const starboardWing = castle.getObjectByName('WING_STARBOARD');
  const windmill = castle.getObjectByName('HIGH_WINDMILL');
  const gears = [
    { main: castle.getObjectByName('GEAR_BOW_MAIN'), pinion: castle.getObjectByName('GEAR_BOW_PINION'), ratio: 24 / 14, speed: .98 },
    { main: castle.getObjectByName('GEAR_PORT_MAIN'), pinion: castle.getObjectByName('GEAR_PORT_PINION'), ratio: 20 / 12, speed: -.82 },
  ];
  if (![port, starboard, gimbal, portWing, starboardWing, windmill].every(Boolean)) {
    throw new Error('城堡美术资源缺少机械转轴');
  }
  if (!gears.every(({ main, pinion }) => main && pinion)) throw new Error('城堡美术资源缺少传动齿轮');
  const smoke = createChimneySmoke(stage, castle);
  const shape = new THREE.Shape();
  shape.moveTo(0, -.065);
  shape.bezierCurveTo(-.09, -.02, -.076, .080, -.014, .075);
  shape.lineTo(.011, .059);
  shape.bezierCurveTo(.052, .113, .115, .009, 0, -.065);
  const geometry = stage.own(new THREE.ShapeGeometry(shape, 6));
  const positions = geometry.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    positions.setZ(i, positions.getY(i) ** 2 * 4.5 - positions.getX(i) ** 2 * 3);
  }
  geometry.computeVertexNormals();
  const material = stage.own(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, color: '#eeeeee' }));
  const count = lookdev ? 94 : 42;
  const petals = new THREE.InstancedMesh(geometry, material, count);
  petals.name = 'spring-castle-petals';
  petals.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  petals.frustumCulled = false;
  const tones = (lookdev ? ['#ffdcea', '#f0a1bc', '#fbc4d5', '#fff0e9']
    : ['#ababab', '#999999', '#c4c4c4', '#dddddd']).map((value) => new THREE.Color(value));
  for (let i = 0; i < count; i++) petals.setColorAt(i, tones[i % tones.length]);
  stage.scene.add(petals);
  const transform = new THREE.Object3D();
  const bands = [];
  const chimes = [], wind = [];
  castle.traverse((node) => {
    if (node.name.startsWith('BLOSSOM_CANOPY_')) bands.push(node.getWorldPosition(new THREE.Vector3()));
    if (/^CHIME_STERN_\d+$/.test(node.name)) chimes.push(node);
    const { wind_axis: axis, wind_phase: phase, wind_span: span, wind_rate: rate } = node.userData;
    if (axis) wind.push({ node, axis: new THREE.Vector3(...axis), phase, span, rate });
  });

  const glow = lookdev ? createCastleGlow(stage, bands, stage.swing) : null;

  function update(time) {
    glow?.(time);
    smoke(time);
    gimbal.rotation.y = .16 + time * .28;
    const pitch = wingPitch(time);
    portWing.rotation.z = -pitch;
    starboardWing.rotation.z = pitch;
    windmill.rotation.z = time * -.37;
    for (const { main, pinion, ratio, speed } of gears) {
      main.rotation.z = time * speed;
      pinion.rotation.z = -main.rotation.z * ratio;
    }
    port.rotation.x = .27 - gears[1].main.rotation.z * 2 / 3;
    starboard.rotation.x = -.32 - gears[0].main.rotation.z * 4 / 7;
    chimes.forEach((hinge, i) => {
      hinge.rotation.x = Math.sin(time * 1.21 + i * 1.3) * .10;
      hinge.rotation.z = Math.sin(time * .95 + i * .72) * .07;
    });
    for (const { node, axis, phase, span, rate } of wind) {
      const gust = .75 * Math.sin(time * rate + phase) + .25 * Math.sin(time * .92 + phase * .75);
      node.quaternion.setFromAxisAngle(axis, span * gust);
    }
    for (let i = 0; i < count; i++) {
      const { x, y, z } = bands[i % bands.length];
      const flow = (i * .618034 + time * (.095 + i % 5 * .01)) % 1;
      const sway = Math.sin(flow * 8 + i);
      transform.position.set(x + (i % 7 - 3) * .36 + flow * 4.1 + sway * .36,
        y + .55 - flow * (3.65 + i % 5 * .22), z + ((i * 7) % 9 - 4) * .41 - flow * 1.82);
      transform.rotation.set(i * 2.17 + flow * 4, i + flow * 8, sway * 1.4 + flow * 3);
      transform.scale.setScalar(Math.sin(flow * Math.PI) * (.48 + i % 6 * .16));
      transform.updateMatrix();
      petals.setMatrixAt(i, transform.matrix);
    }
    petals.instanceMatrix.needsUpdate = true;
  }

  update(0);
  return update;
}

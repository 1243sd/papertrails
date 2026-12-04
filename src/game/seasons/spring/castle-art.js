import * as THREE from 'three';

function createSteam(stage, castle) {
  const anchors = [];
  castle.traverse((node) => {
    if (node.name.startsWith('STEAM_VENT_')) anchors.push(node.getWorldPosition(new THREE.Vector3()));
  });
  if (anchors.length !== 3) throw new Error('蒸汽城堡缺少烟囱排汽锚点');
  const canvas = stage.makeCanvas(96, 96);
  const brush = canvas.getContext('2d');
  for (const [x, y, radius, strength] of [
    [43, 55, 33, .56], [57, 46, 31, .48], [34, 37, 25, .37], [49, 26, 21, .33], [65, 65, 21, .36],
  ]) {
    const wash = brush.createRadialGradient(x, y, 1, x, y, radius);
    wash.addColorStop(0, 'rgba(248,252,255,' + strength + ')');
    wash.addColorStop(.42, 'rgba(248,252,255,' + strength * .76 + ')');
    wash.addColorStop(1, 'rgba(248,252,255,0)');
    brush.fillStyle = wash;
    brush.fillRect(0, 0, 96, 96);
  }
  const map = stage.texture(canvas);
  const puffs = anchors.map((origin, j) => Array.from({ length: 8 }, (_, i) => {
    const material = stage.own(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false }));
    const sprite = new THREE.Sprite(material);
    sprite.name = 'spring-steam-' + j + '-' + i;
    stage.scene.add(sprite);
    return { sprite, origin };
  }));
  return (time) => {
    puffs.forEach((stream, j) => stream.forEach(({ sprite, origin }, i) => {
      const life = (i / stream.length + .12 * j + time * (.42 + j * .038)) % 1;
      sprite.position.set(origin.x + life ** 1.5 * (2.85 + j * .20) + Math.sin(i * 2.4 + life * 5) * life * .33,
        origin.y + life * (3.55 + j * .32), origin.z + life * .78 + Math.sin(i * 1.2 + life * 2) * life * .36);
      const span = .67 + life * 2.35;
      sprite.scale.set(span * (1 + life * .21), span, 1);
      sprite.material.opacity = (1 - life) ** 1.25 * THREE.MathUtils.smoothstep(life, 0, .12) * .92;
      sprite.material.rotation = j + i * .29 + life * .49;
    }));
  };
}

export function createCastleArtMotion(stage, castle) {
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
  const steam = createSteam(stage, castle);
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
  const count = 42;
  const petals = new THREE.InstancedMesh(geometry, material, count);
  petals.name = 'spring-castle-petals';
  petals.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  petals.frustumCulled = false;
  const tones = ['#ababab', '#999999', '#c4c4c4', '#dddddd'].map((value) => new THREE.Color(value));
  for (let i = 0; i < count; i++) petals.setColorAt(i, tones[i % tones.length]);
  stage.scene.add(petals);
  const transform = new THREE.Object3D();
  const bands = Array.from({ length: 4 }, (_, i) =>
    castle.getObjectByName('BLOSSOM_CANOPY_' + i).getWorldPosition(new THREE.Vector3()));

  function update(time) {
    steam(time);
    port.rotation.x = .27 + time * .56;
    starboard.rotation.x = -.32 - time * .51;
    gimbal.rotation.y = .16 + time * .28;
    portWing.rotation.z = Math.sin(time * 1.55) * .16;
    starboardWing.rotation.z = Math.sin(time * 1.55 + .68) * -.16;
    windmill.rotation.z = time * -.37;
    for (const { main, pinion, ratio, speed } of gears) {
      main.rotation.z = time * speed;
      pinion.rotation.z = -main.rotation.z * ratio;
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

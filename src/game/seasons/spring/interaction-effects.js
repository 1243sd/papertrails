import * as THREE from 'three';
import { addSpringVapor } from './vapor.js';

function fountain(stage, point) {
  const root = stage.group(stage.garden, 'spring-fountain-effects', point.x, point.y, point.z);
  root.visible = false;
  const mist = stage.own(new THREE.MeshBasicMaterial({
    color: '#defbff', opacity: .22, transparent: true, depthWrite: false,
  }));
  const water = stage.own(new THREE.MeshBasicMaterial({ color: '#bdeff8', transparent: true, opacity: .79 }));
  const bead = new THREE.SphereGeometry(.034, 6, 4);
  const fog = new THREE.SphereGeometry(1, 9, 6);
  const drops = Array.from({ length: 38 }, (_, i) => {
    const drop = stage.mesh(root, bead, water);
    if (i === 0) drop.name = 'spring-fountain-spray';
    drop.castShadow = drop.receiveShadow = false;
    return drop;
  });
  const ripples = Array.from({ length: 3 }, (_, i) => {
    const mat = stage.own(new THREE.MeshBasicMaterial({
      color: '#e4ffff', transparent: true, opacity: .48, depthWrite: false, side: THREE.DoubleSide,
    }));
    const ripple = stage.mesh(root, new THREE.RingGeometry(.959, 1, 44), mat, 0, .662 + .003 * i);
    if (i === 0) ripple.name = 'spring-fountain-ripple';
    ripple.castShadow = ripple.receiveShadow = false;
    ripple.rotation.x = -Math.PI / 2;
    return ripple;
  });
  const vapor = Array.from({ length: 8 }, () => {
    const puff = stage.mesh(root, fog, mist);
    puff.castShadow = puff.receiveShadow = false;
    return puff;
  });
  return {
    root,
    update(t) {
      drops.forEach((drop, i) => {
        const a = i * 2.399963;
        const life = (t * (1.1 + i % 4 * .075) + i * .618) % 1;
        const radius = .08 + life * (.47 + i % 5 * .052);
        drop.position.set(Math.cos(a) * radius, 1.28 - .60 * life + 3.8 * life * (1 - life), Math.sin(a) * radius);
        drop.scale.setScalar(.7 + i % 6 * .12);
      });
      ripples.forEach((ring, i) => {
        const life = (t * .76 + i / 3) % 1;
        ring.scale.setScalar(.18 + life * .63);
        ring.material.opacity = .70 * (1 - life);
      });
      vapor.forEach((puff, i) => {
        const a = i * Math.PI / 4;
        const life = (t * .53 + i * .34) % 1;
        puff.position.set(Math.cos(a) * .65, .70 + life * .19, Math.sin(a) * .65);
        puff.scale.set(.12 + .15 * life, .03 + .07 * life, .10 + .13 * life);
      });
    },
  };
}

function flowers(stage, point) {
  const root = stage.group(stage.garden, 'spring-flower-bed-live', point.x, point.y, point.z);
  const stem = new THREE.CylinderGeometry(.013, .025, 1, 6);
  const head = new THREE.IcosahedronGeometry(1, 0);
  const palette = ['#e694b1', '#f1c3d6', '#f3d09a', '#c4819d'].map(stage.paper);
  const blooms = Array.from({ length: 14 }, (_, i) => {
    const item = stage.group(root, '', (i % 7 - 3) * .16, .39, (i < 7 ? .34 : -.39) + Math.sin(i * 2.03) * .12);
    const height = .18 + i % 4 * .045;
    stage.mesh(item, stem, stage.paper('#70854a'), 0, height * .5, 0).scale.y = height;
    stage.mesh(item, head, palette[i % palette.length], .018, height, 0).scale.set(.103, .071, .096);
    return item;
  });
  const petals = stage.group(root, 'spring-flower-petals');
  petals.visible = false;
  const pieces = Array.from({ length: 15 }, (_, i) => {
    const piece = stage.mesh(petals, head, palette[i % palette.length]);
    piece.castShadow = piece.receiveShadow = false;
    piece.scale.set(.049, .021, .073);
    return piece;
  });
  return {
    petals,
    update(t) {
      blooms.forEach((bloom, i) => { bloom.rotation.z = Math.sin(t * 3.7 + i * 1.1) * .24; });
      pieces.forEach((piece, i) => {
        const life = (t * .63 + i * .61) % 1;
        piece.position.set((i % 7 - 3) * .31 + life * .95, .77 + Math.sin(life * Math.PI) * .76, (i % 5 - 2) * .14 + life * .41);
        piece.rotation.set(life * 7.2, i + life * 4.6, i * .7);
      });
    },
    reset() { blooms.forEach((bloom) => { bloom.rotation.z = 0; }); },
  };
}

function greenhouse(stage, point, castle) {
  const root = stage.group(stage.garden, 'spring-greenhouse-plants', point.x, point.y, point.z);
  const leaf = new THREE.SphereGeometry(1, 8, 5);
  const pot = new THREE.CylinderGeometry(.23, .16, .34, 9);
  const trunk = new THREE.CylinderGeometry(.032, .051, 1, 7);
  const pots = Array.from({ length: 10 }, (_, i) => {
    const plant = stage.group(root, '', (i % 2 ? 1 : -1) * (1.16 + i % 3 * .27), .27, -1.76 - Math.floor(i / 2) * .97);
    stage.mesh(plant, pot, stage.paper(i % 2 ? '#bd8a69' : '#c49b72'), 0, .17, 0);
    const crown = stage.group(plant, '', 0, .33, 0);
    const h = .65 + i % 4 * .21;
    stage.mesh(crown, trunk, stage.paper('#6b7048'), 0, h / 2, 0).scale.y = h;
    for (let j = 0; j < 7; j++) {
      const azimuth = j * 2.39996 + i * .76;
      const branch = stage.group(crown, '', 0, h * (.29 + j * .078), 0);
      branch.rotation.y = azimuth;
      const foliage = stage.mesh(branch, leaf, stage.paper(j % 2 ? '#53836a' : '#86a65f'), .18, .09, 0);
      foliage.scale.set(.27, .071, .115);
      foliage.rotation.z = .42;
    }
    return crown;
  });
  const glazing = new Map();
  castle.traverse((node) => {
    const material = node.material;
    if (!node.isMesh || !['Conservatory glass', 'Spring sample | Greenhouse glazing'].includes(material?.name)) return;
    node.castShadow = false;
    if (glazing.has(material)) return;
    const idle = material.transparent ? material.opacity : .72;
    glazing.set(material, { idle, open: Math.min(.27, idle * .5) });
    material.transparent = true;
    material.depthWrite = false;
    material.opacity = idle;
  });
  return {
    update(t, active) {
      for (const [material, { idle, open }] of glazing) {
        material.opacity = active ? open + .025 * Math.sin(t * 1.6) : idle;
      }
      pots.forEach((crown, i) => {
        crown.rotation.set(Math.sin(t * 1.7 + i) * .041, 0, Math.cos(t * 1.3 + i * .7) * .048);
      });
    },
  };
}

function telescope(stage, point) {
  const root = stage.group(stage.garden, 'spring-telescope', point.x, point.y - .15, point.z);
  const brass = stage.paper('#a47d43');
  const dark = stage.paper('#4d5557');
  stage.mesh(root, new THREE.CylinderGeometry(.22, .34, .22, 10), brass, 0, .11);
  stage.mesh(root, new THREE.CylinderGeometry(.08, .15, .86, 10), brass, 0, .6);
  const tube = stage.group(root, '', 0, 1.07);
  tube.rotation.z = -.14;
  for (const [x, r, width, material] of [
    [0, .095, .71, brass], [-.38, .163, .21, brass], [.37, .09, .15, dark], [-.493, .118, .025, stage.paper('#79bdd2')],
  ]) {
    const piece = stage.mesh(tube, new THREE.CylinderGeometry(r, r, width, 12), material, x, 0, 0);
    piece.rotation.z = Math.PI / 2;
  }
  const ranges = stage.group(stage.scene, 'spring-telescope-ranges');
  ranges.visible = false;
  for (let layer = 0; layer < 4; layer++) {
    const band = new THREE.Shape();
    band.moveTo(-62, -34);
    for (let i = 0; i < 23; i++) {
      const x = -62 + i * 5.9;
      const y = Math.abs(Math.sin(i * 1.13 + layer * .91)) * (8 + layer * 1.8) - layer * 5.2 - 1;
      band.lineTo(x, y);
    }
    band.lineTo(67.8, -34);
    band.closePath();
    const material = stage.own(new THREE.MeshBasicMaterial({
      color: ['#819bbd', '#8ca9c6', '#a0bcce', '#b7d1dd'][layer], side: THREE.DoubleSide,
    }));
    const range = stage.mesh(ranges, new THREE.ShapeGeometry(band), material, -144 + 15 * layer, -7, 2 + 4 * layer);
    range.rotation.y = Math.PI / 2;
    range.castShadow = range.receiveShadow = false;
  }
  const drift = addSpringVapor(stage, ranges, Array.from({ length: 10 }, (_, i) => [
    -79 - i % 4 * 11, -9.5 - i % 3 * 2.7, (i - 4.5) * 7.4, 19 + i % 4 * 5, 4.2 + i % 3 * 1.7, .79, i % 3,
  ]));
  return { ranges, drift };
}

function catHearts(stage) {
  const root = stage.group(stage.garden, 'spring-cat-hearts');
  root.visible = false;
  const shape = new THREE.Shape();
  shape.moveTo(0, -.12);
  shape.bezierCurveTo(-.29, .05, -.15, .23, 0, .12);
  shape.bezierCurveTo(.15, .23, .29, .05, 0, -.12);
  const geometry = new THREE.ShapeGeometry(shape, 9);
  const hearts = Array.from({ length: 6 }, () => {
    const material = stage.own(new THREE.MeshBasicMaterial({
      color: '#ee7eaa', transparent: true, opacity: .86, side: THREE.DoubleSide, depthWrite: false,
    }));
    const heart = stage.mesh(root, geometry, material);
    heart.castShadow = heart.receiveShadow = false;
    return heart;
  });
  return {
    root,
    update(t, point) {
      root.position.copy(point);
      root.rotation.y = Math.atan2(stage.camera.position.x - point.x, stage.camera.position.z - point.z);
      hearts.forEach((heart, i) => {
        const life = (t * .76 + i * .19) % 1;
        heart.position.set((i % 3 - 1) * .23 + Math.sin(i + life * 3.8) * .10, .59 + life * .88, 0);
        heart.rotation.z = Math.sin(i * 2.1 + life) * .32;
        heart.scale.setScalar(.47 + life * .53);
        heart.material.opacity = Math.sin(life * Math.PI) * .89;
      });
    },
  };
}

export function createSpringInteractionEffects(stage) {
  const { points, castle } = stage.data;
  const water = fountain(stage, points.FOUNTAIN);
  const blooms = flowers(stage, points.FLOWER_BED_01);
  const glasshouse = greenhouse(stage, points.GREENHOUSE_ENTRY, castle);
  const scope = telescope(stage, points.TELESCOPE);
  const hearts = catHearts(stage);
  return {
    update(kind, t, point, ambient) {
      water.root.visible = kind === 'fountain';
      blooms.petals.visible = kind === 'flowers';
      scope.ranges.visible = kind === 'telescope';
      hearts.root.visible = kind === 'cat';
      if (water.root.visible) water.update(t);
      if (blooms.petals.visible) blooms.update(t);
      else blooms.reset();
      glasshouse.update(ambient, kind === 'greenhouse');
      if (scope.ranges.visible) scope.drift(t);
      if (hearts.root.visible) hearts.update(t, point);
    },
  };
}

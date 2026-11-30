import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { createSummerStage } from '../../src/game/seasons/summer/stage.js';
import { summerModelSlots } from '../../src/game/seasons/summer/models.js';

async function capture() {
  const stage = createSummerStage('low', { loadModels: false });
  const { scene } = stage;
  const water = scene.getObjectByName('summer-water');
  const lakeSurface = new THREE.Mesh(water.geometry, new THREE.MeshStandardMaterial({
    color: '#51738b', roughness: .22, metalness: .35,
  }));
  lakeSurface.name = 'summer-water-plane';
  const jobs = [...summerModelSlots(scene), ['lake-surface', scene, [lakeSurface]]];
  scene.updateMatrixWorld(true);
  const exporter = new GLTFExporter();
  const matrix = new THREE.Matrix4(), instanceMatrix = new THREE.Matrix4();
  for (const [name, relativeTo, objects] of jobs) {
    const root = new THREE.Group();
    root.name = 'summer-' + name;
    const inverse = relativeTo.matrixWorld.clone().invert();
    for (const [index, object] of objects.entries()) {
      const count = object.isInstancedMesh ? object.count : 1;
      for (let instance = 0; instance < count; instance++) {
        const clone = new THREE.Mesh(object.geometry, object.material);
        clone.name = object.name || `${name}-${index}`;
        clone.userData = { cast: object.castShadow, receive: object.receiveShadow };
        matrix.multiplyMatrices(inverse, object.matrixWorld);
        if (object.isInstancedMesh) {
          object.getMatrixAt(instance, instanceMatrix);
          matrix.multiply(instanceMatrix);
          clone.name += `-instance-${instance}`;
        }
        matrix.decompose(clone.position, clone.quaternion, clone.scale);
        clone.updateMatrix();
        if (name === 'golden-snow-peak') {
          clone.geometry = clone.geometry.clone();
          clone.geometry.deleteAttribute('sunlight');
        }
        root.add(clone);
      }
    }
    const glb = await exporter.parseAsync(root, { binary: true });
    const response = await fetch(`/__summer_capture/summer-${name}.glb`, { method: 'POST', body: glb });
    if (!response.ok) throw new Error(await response.text());
  }
  stage.dispose();
  await fetch('/__summer_capture/done', { method: 'POST' });
}

capture().catch((error) => fetch('/__summer_capture/error', { method: 'POST', body: error.stack }));

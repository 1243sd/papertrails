import * as THREE from 'three';
import { createCutCrystal, createOpal, createWindowGlass, setWallFinish } from './crystal-materials.js';
import { CAUSTIC_COUNT, createCrystalCaustics } from './crystal-caustics.js';
import { addCastleReliefs } from './castle-reliefs.js';
import { addCastleCrystalGlints } from './crystal-glints.js';
import { createCastleNightLights } from './castle-night-lights.js';
import { animateSilkMaterial, pinSilkPanels } from './silk-wind.js';

const gameplayRoles = {
  'Chiseled ivory limestone': 'wall', 'Honey limestone': 'trim',
  'Candle ivory': 'lamp', 'Patinated blue copper': 'roof', 'Warm satin brass': 'gold',
  'Apse amber glass': 'window', 'Apse rose glass': 'window',
  Material_0: 'wall', Material_1: 'trim', Material_2: 'wall', Material_3: 'gold',
  Material_4: 'crystal', Material_5: 'roof', Material_6: 'window', Material_7: 'window',
  Material_8: 'wall', Material_9: 'gold',
};

function tint(name) {
  return /rose|pink/i.test(name) ? 2 : /lavender|purple/i.test(name) ? 1 : 0;
}
function applySolarFacets(material, tone) {
  material.customProgramCacheKey = () => 'castle-faceted-crystal';
  material.onBeforeCompile = shader => {
    shader.uniforms.castleSpectralLight = tone;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 castleSpectralLight;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec3 face = inverseTransformDirection(normal, viewMatrix);
        float side = smoothstep(-.58,.62, dot(face, vec3(.83,.24,.49)));
        vec3 color = mix(vec3(.72,.96,1.12),vec3(1.12,.78,1.03),side);
        diffuseColor.rgb *= mix(vec3(1.), color, .54);
      `)
      .replace('#include <opaque_fragment>', `
        float edge = pow(1.-abs(dot(normalize(vViewPosition),normal)),2.4);
        outgoingLight += totalSpecular * (castleSpectralLight-1.) * (.12+.36*edge);
        #include <opaque_fragment>`);
  };
}

function receiveCrystalLight(material, uniforms, strength) {
  material.customProgramCacheKey = () => 'castle-crystal-receiver';
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms, { castleCausticStrength: strength });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 castleWorld;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ncastleWorld=(modelMatrix*vec4(transformed,1.)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 castleWorld;
        uniform float castleCausticStrength;
        uniform int uCausticCount;
        uniform vec3 uCausticMinimum, uCausticMaximum;
        uniform vec4 uCausticSpots[${CAUSTIC_COUNT}], uCausticDirections[${CAUSTIC_COUNT}];
        uniform vec3 uCausticColors[${CAUSTIC_COUNT}];
        vec3 castleCaustics(vec3 n) {
          if (castleCausticStrength <= .001 || any(lessThan(castleWorld,uCausticMinimum)) ||
              any(greaterThan(castleWorld,uCausticMaximum))) return vec3(0.);
          vec3 sum = vec3(0.);
          for (int i=0; i<${CAUSTIC_COUNT}; i++) {
            if (i >= uCausticCount) break;
            vec4 spot=uCausticSpots[i], path=uCausticDirections[i];
            vec3 delta=castleWorld-spot.xyz;
            float r2=dot(delta,delta)/(spot.w*spot.w);
            if (r2>3.2) continue;
            vec3 tangent=path.xyz-n*dot(n,path.xyz);
            float u=dot(delta,tangent)*inversesqrt(max(.025,dot(tangent,tangent)))/spot.w;
            float width=mix(.26,.73,smoothstep(-.8,.7,u));
            float radius=.54*u*u+max(0.,r2-u*u)/(width*width);
            float energy=exp(-2.5*radius)*(1.-smoothstep(.73,1.38,radius));
            sum+=energy*path.w*uCausticColors[i]*max(0.,-dot(n,path.xyz));
          }
          return sum*castleCausticStrength;
        }`)
      .replace('#include <opaque_fragment>', `
        vec3 dispersed=castleCaustics(inverseTransformDirection(normal,viewMatrix));
        float peak=max(max(dispersed.r,dispersed.g),dispersed.b);
        vec3 spectrum=pow(dispersed/max(.001,peak),vec3(2.4));
        outgoingLight=mix(outgoingLight,.21*outgoingLight+1.2*spectrum,.89*smoothstep(.026,.48,peak));
        #include <opaque_fragment>`);
  };
}

export function finishSummerCastle(model, { detailed = false, lightQuality = 'high' } = {}) {
  const wall = createOpal();
  const trim = new THREE.MeshPhysicalMaterial({ color: 0xe1deed, roughness: .29, clearcoat: .59,
    clearcoatRoughness: .15, iridescence: .14 });
  const roof = new THREE.MeshPhysicalMaterial({ color: 0x9eb5db, roughness: .22, metalness: .08, clearcoat: .62,
    clearcoatRoughness: .13, iridescence: .28 });
  const crystalRoof = roof.clone();
  crystalRoof.emissive.setHex(0xa9b9fb);
  crystalRoof.emissiveIntensity = 0;
  const gold = new THREE.MeshPhysicalMaterial({ color: 0xcfb38f, roughness: .27, metalness: .77 });
  const spectral = { value: new THREE.Vector3(1,1,1) };
  const windTime = { value: 0 }, silkMaterials = new Set();
  const colored = new Map(), retired = new Set(), lampMaterials = new Set(), anchors = [];
  const geometry = { wall: [], trim: [], crystal: [], window: [] };
  const prisms = [];
  model.traverse(object => {
    const extras = object.userData.opticalRole ? object.userData : object.parent?.userData ?? {};
    if (object.userData.weddingLamp) anchors.push(object);
    if (!object.isMesh) return;
    object.receiveShadow = true;
    function replace(source) {
      const role = extras.opticalRole ?? gameplayRoles[source.name];
      const index = tint(source.name);
      geometry[role]?.push(object);
      let material = { wall, trim, roof, gold }[role];
      if (role === 'silk') {
        pinSilkPanels(object.geometry);
        if (!silkMaterials.has(source)) {
          animateSilkMaterial(source, windTime);
          silkMaterials.add(source);
        }
      }
      if (role === 'roof' && /slate roof/i.test(source.name)) material = crystalRoof;
      if (role === 'crystal' || role === 'window') {
        const key = role + ':' + source.uuid;
        if (!colored.has(key)) {
          material = role === 'crystal' ? createCutCrystal(object,index) : createWindowGlass(index);
          if (role === 'crystal') {
            // Pale central ice, with denser lavender and rose facets on the accents.
            material.transmission = index === 0 ? .89 : index === 1 ? .57 : .66;
            material.thickness = detailed ? Math.min(1.7, material.thickness*2.3) : material.thickness;
            applySolarFacets(material,spectral);
          } else if (source.map) {
            material.map = source.map;
          }
          const litTints = role === 'crystal' ? [0x90c8ff, 0xb6a5ff, 0xff9ccb] : [0xffc076, 0xdcc2ff, 0xffa0c7];
          material.emissive.setHex(litTints[index]);
          material.emissiveIntensity = 0;
          colored.set(key,material);
        }
        material = colored.get(key);
        object.castShadow = !!extras.opticalPrism;
        if (role === 'crystal' && (extras.opticalPrism || (!detailed && object.geometry.index?.count < 100))) {
          prisms.push(object);
        }
      }
      if (role === 'lamp') {
        material = source.clone();
        material.emissive.setHex(0xffc58e);
        material.emissiveIntensity = .10;
        lampMaterials.add(material);
      }
      if (material && material !== source) retired.add(source);
      return material ?? source;
    }
    object.material = Array.isArray(object.material) ? object.material.map(replace) : replace(object.material);
    if (detailed && !['silk','window','crystal','lamp','lantern-glass'].includes(extras.opticalRole)) {
      object.castShadow = lightQuality !== 'low' || extras.opticalRole === 'wall';
    }
  });
  const active = new Set();
  model.traverse(object => { if (object.isMesh) [object.material].flat().forEach(material => active.add(material)); });
  for (const material of retired) if (!active.has(material)) material.dispose();
  const stone = [...geometry.wall,...geometry.trim];
  const reliefs = addCastleReliefs(model, stone, detailed);
  const box = new THREE.Box3(), prismBox = new THREE.Box3();
  model.updateWorldMatrix(true,true);
  const placement = Math.abs(model.getWorldScale(new THREE.Vector3()).x);
  const nightLights = detailed ? createCastleNightLights(model, anchors, placement) : null;
  const glints = detailed ? addCastleCrystalGlints(model, geometry.crystal, lightQuality) : null;
  const gemFixtures = [];
  for (const prism of prisms.slice(0,8)) {
    box.setFromObject(prism);
    const center=box.getCenter(new THREE.Vector3());
    const size=box.getSize(new THREE.Vector3());
    const unit=detailed ? THREE.MathUtils.clamp(size.y / (.7*placement), 1.1, 4.2)*placement : 1;
    const position = center.clone().add(new THREE.Vector3(Math.sign(center.x || 1)*.13*unit,.54*unit,-.47*unit));
    const receiver = stone.filter(mesh => prismBox.setFromObject(mesh).intersectsBox(box.clone().expandByScalar(unit*3)));
    if (receiver.length) {
      gemFixtures.push({ prism, position, unit, receiver });
    }
  }
  const caustics = createCrystalCaustics(gemFixtures.map(fixture=>fixture.prism),
    [...new Set(gemFixtures.flatMap(fixture=>fixture.receiver))], detailed ? 2.65*placement : 1);
  const strength = { value: 0 };
  for (const material of [wall,trim]) receiveCrystalLight(material,caustics.uniforms,strength);
  const nightSources = gemFixtures.map(({position,unit})=>({position,range:unit*1.72,strength:1.85}));
  const focusPrism = gemFixtures.find(({ prism }) => /east.*gallery/i.test(prism.name)) ?? gemFixtures[0];
  const prismFocus = focusPrism ? box.setFromObject(focusPrism.prism).getCenter(new THREE.Vector3()) : null;
  let cacheTime=-Infinity, night=false, lastPhase;
  return {
    reliefs, prismFocus, prismCount: prisms.length, wall, glass: geometry.window.length, crystals: geometry.crystal.length,
    setWall(preset) { setWallFinish(wall,preset); },
    setNight(value) {
      night=value;
      lastPhase=undefined;
      nightLights?.setNight(night);
      glints?.setNight(night);
      crystalRoof.emissiveIntensity = night ? .32 : 0;
      for (const [key, material] of colored) {
        material.emissiveIntensity = night ? (key.startsWith('crystal:') ? .56 : 2.32) : 0;
      }
    },
    update(time, direction) {
      windTime.value = time;
      glints?.update(time);
      const frozen = night && lastPhase === night;
      const pulse=1+.024*Math.sin(time*.73);
      nightLights?.update(pulse);
      for (const lamp of lampMaterials) lamp.emissiveIntensity=night ? 2.5*pulse : .10;
      spectral.value.set(.94+.09*Math.sin(time*.12),.94+.07*Math.cos(time*.105),1.12);
      strength.value=night ? 1.42*pulse : 1.72;
      if (!frozen && (lastPhase !== night || Math.abs(time-cacheTime) > .23)) {
        caustics.update(direction,'rainbow',night ? nightSources : null);
        lastPhase=night;
        cacheTime=time;
      }
    },
    inspect: caustics.inspect,
  };
}
